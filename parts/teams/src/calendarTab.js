'use strict';
// The Calendar tab (note 128, "The Calendar tab"): one editor tab with the week or the month. The page says which range
// it shows; the host reads that range on each show, on the tab's Refresh, and every 5 minutes while the tab is visible.
// The page gets meetings without their links (meetingView); the host keeps them whole for the clicks.
const crypto = require('crypto');
const { meetingView, CALENDAR_MS } = require('./calendar');

const VIEW_TYPE = 'chirp.calendar';
const TITLE = 'Calendar';
const COULDNT_REFRESH = "Couldn't refresh the calendar";
const VIEWS = new Set(['week', 'month']);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const shown = (view, start) => VIEWS.has(view) && DATE.test(String(start));
const dayOf = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const plus = (d, days) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);

/** What a view reads, in local days: a week is Monday to Sunday of `start`'s week; a month, the Sunday-started weeks
 *  covering it. `to` is the midnight after the last day. */
function rangeOf(view, start) {
  const s = dayOf(start);
  if (view === 'month') {
    const first = new Date(s.getFullYear(), s.getMonth(), 1), last = new Date(s.getFullYear(), s.getMonth() + 1, 0);
    return { from: plus(first, -first.getDay()), to: plus(last, 7 - last.getDay()) };
  }
  const monday = plus(s, -((s.getDay() + 6) % 7));
  return { from: monday, to: plus(monday, 7) };
}

/**
 * `read` answers null when there is no calendar access: nothing read, nothing shown, no error.
 * @param {{ vscode, context, read: (from: Date, to: Date) => Promise<object[]|null>, openMeeting: (id: string) => Promise<void>,
 *   joinMeeting: (id: string) => Promise<void>, bell?: (id: string) => Promise<void>, views?: (meetings: object[]) => object[], now?: () => number, signedIn: () => boolean,
 *   timers?: { set: Function, clear: Function }, log?: (e) => void }} o
 */
function createCalendarTab({ vscode, context, read, openMeeting, joinMeeting, bell, views = (list) => list.map((m) => meetingView(m)), now = Date.now, signedIn, timers = { set: setTimeout, clear: clearTimeout }, log = () => {} }) {
  let tab = null;   // the one tab: { panel, view, start, meetings (whole), error, signedIn, seq, timer, missed }
  const media = vscode.Uri.joinPath(context.extensionUri, 'media');

  function html(webview) {
    const nonce = crypto.randomBytes(16).toString('base64');
    const css = webview.asWebviewUri(vscode.Uri.joinPath(media, 'calendar.css'));
    const bell = webview.asWebviewUri(vscode.Uri.joinPath(media, 'bell.js'));
    const js = webview.asWebviewUri(vscode.Uri.joinPath(media, 'calendar.js'));
    const csp = webview.cspSource;
    return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${csp}; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${css}"></head><body><script nonce="${nonce}" src="${bell}"></script><script nonce="${nonce}" src="${js}"></script></body></html>`;
  }

  function post(t) {
    t.panel.webview.postMessage({ type: 'meetings', view: t.view, start: t.start, meetings: views(t.meetings), now: now(), error: t.error, signedIn: t.signedIn });
  }

  /** Reads the range the page shows; an answer overtaken by a newer read is dropped. Signed out: reads nothing. */
  async function load(t) {
    if (t !== tab || !t.start) return;
    const n = ++t.seq;
    if (!signedIn()) { Object.assign(t, { meetings: [], error: null, signedIn: false }); post(t); return; }
    const { from, to } = rangeOf(t.view, t.start);
    let meetings;
    try { meetings = await read(from, to); } catch (e) {
      if (t !== tab || n !== t.seq) return;
      log(e);
      Object.assign(t, { error: COULDNT_REFRESH, signedIn: true }); post(t);   // what was shown stays
      return;
    }
    if (t !== tab || n !== t.seq) return;
    // null: no calendar access, so nothing was read; an empty grid, with no error, until a grant or Refresh
    Object.assign(t, { meetings: meetings || [], error: null, signedIn: true }); post(t);
  }

  /** Every 5 minutes: a read while the tab is visible, else one when it is shown again. */
  function arm(t) {
    t.timer = timers.set(() => {
      t.timer = null;
      if (t !== tab) return;
      if (t.panel.visible) load(t).catch(log); else t.missed = true;
      arm(t);
    }, CALENDAR_MS);
  }

  function receive(t, m) {
    if (!m) return;
    if (m.type === 'show' && shown(m.view, m.start)) { t.view = m.view; t.start = m.start; return load(t); }
    if (m.type === 'refresh') return load(t);
    if (m.type === 'openMeeting' && m.id != null) return openMeeting(String(m.id));
    if (m.type === 'joinMeeting' && m.id != null) return joinMeeting(String(m.id));
    if (m.type === 'bell' && m.id != null && bell) return bell(String(m.id));
    // 'ready': the page's show follows it, with the range it keeps
  }

  function attach(panel, state) {
    const ok = state && shown(state.view, state.start);
    const t = { panel, view: ok ? state.view : 'week', start: ok ? state.start : null, meetings: [], error: null, signedIn: true, seq: 0, timer: null, missed: false };
    tab = t;
    panel.title = TITLE;
    panel.iconPath = vscode.Uri.joinPath(media, 'meeting.svg');
    panel.webview.options = { enableScripts: true, localResourceRoots: [media] };
    panel.webview.html = html(panel.webview);
    panel.webview.onDidReceiveMessage((m) => { Promise.resolve(receive(t, m)).catch(log); });
    panel.onDidChangeViewState(() => { if (panel.visible && t.missed) { t.missed = false; load(t).catch(log); } });
    panel.onDidDispose(() => { if (t.timer !== null) timers.clear(t.timer); t.timer = null; if (tab === t) tab = null; });
    arm(t);
  }

  return {
    /** Week ↗ and Teams: Open Calendar: the tab, made or brought forward. */
    open() {
      if (tab) { tab.panel.reveal(); return; }
      const panel = vscode.window.createWebviewPanel(VIEW_TYPE, TITLE, vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media] });
      attach(panel, null);
    },
    /** A tab VS Code brought back at a reload, with the page's saved { view, start }. */
    restore(panel, state) { if (tab) { panel.dispose(); return; } attach(panel, state); },
    /** Sign Out, another account, the setting off: the tab goes, and isn't brought back at the next reload. */
    close() { if (tab) tab.panel.dispose(); },
    /** The range shown, read again (a sign-in, a grant). */
    refresh() { return tab ? load(tab).catch(log) : Promise.resolve(); },
    /** The meetings drawn again as they are (a bell changed), without a read. */
    redraw() { if (tab && tab.start) post(tab); },
    /** The meetings last read, whole: the clicks look a meeting up here too. */
    meetings() { return tab ? tab.meetings : []; },
    /** The extension stopping: its timer goes; the tab stays, for VS Code to bring back. */
    dispose() { if (tab && tab.timer !== null) { timers.clear(tab.timer); tab.timer = null; } tab = null; },
  };
}

module.exports = { createCalendarTab, rangeOf, VIEW_TYPE, COULDNT_REFRESH };
