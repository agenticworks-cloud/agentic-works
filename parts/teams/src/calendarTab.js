'use strict';
// The Calendar tab (note 313, "The Calendar tab"): one editor tab with the week or the month. The page says which range
// it shows; the host reads that range on each show, on the tab's Refresh, and every 5 minutes while the tab is visible.
// The page gets meetings without their links (meetingView); the host keeps them whole for the clicks. How the tab opens,
// and comes back after a reload or a restart of the extensions, is itemTabs.js's, as a chat tab's is.
const crypto = require('crypto'); const fs = require('fs'); const path = require('path');
const { meetingView, CALENDAR_MS } = require('./calendar');
const { createSavedTabs } = require('./savedTabs');
const { createItemTabs } = require('./itemTabs');

// the rules of which links are the Jira part's (note 411), written into the page for those in an invitation
const LINKS_SOURCE = fs.readFileSync(path.join(__dirname, 'jiraLinks.js'), 'utf8');
const VIEW_TYPE = 'chirp.calendar';
const TITLE = 'Calendar';
const ITEM = 'calendar';   // the one item a tab of this kind has
const COULDNT_REFRESH = "Couldn't refresh the calendar";
const COULDNT_READ = "Couldn't read the invitation";
const VIEWS = new Set(['week', 'month']);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const shown = (view, start) => VIEWS.has(view) && DATE.test(String(start));
const dayOf = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const plus = (d, days) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);

/** What a view reads, in local days: whole weeks, Sunday to Saturday; `start`'s week, or those covering its month. `to` is
 *  the midnight after the last day. */
function rangeOf(view, start) {
  const s = dayOf(start), month = view === 'month';
  const first = month ? new Date(s.getFullYear(), s.getMonth(), 1) : s, last = month ? new Date(s.getFullYear(), s.getMonth() + 1, 0) : s;
  return { from: plus(first, -first.getDay()), to: plus(last, 7 - last.getDay()) };
}

/**
 * `read` answers null when there is no calendar access: nothing read, nothing shown, no error.
 * `openMeeting` opens a meeting's chat, and answers false when it has none to open: the page then keeps the meeting's card.
 * @param {{ vscode, context, read: (from: Date, to: Date) => Promise<object[]|null>, openMeeting: (id: string) => Promise<boolean|undefined>,
 *   joinMeeting: (id: string) => Promise<void>, openOutlook: (id: string) => Promise<void>, invitation: (id: string) => Promise<{ invited, words (invitation.js's), rules (the Jira part's) }>,
 *   openJiraLink: (m: { type, key?, url? }) => Promise<any> (conversation.js's), newMeeting?: object (newMeeting.js's, the form's host side), timeOff?: object (timeOff.js's), bell?: (id: string, does: string) => Promise<void>, views?: (meetings: object[]) => object[], now?: () => number, signedIn: () => boolean,
 *   timers?: { set: Function, clear: Function }, log?: (e) => void, handOverMs?: number }} o   handOverMs: savedTabs.js's
 */
function createCalendarTab({ vscode, context, read, openMeeting, joinMeeting, openOutlook, invitation, openJiraLink, newMeeting = null, timeOff = null, bell, views = (list) => list.map((m) => meetingView(m)), now = Date.now, signedIn, timers = { set: setTimeout, clear: clearTimeout }, log = () => {}, handOverMs }) {
  // the one tab, by ITEM: { id, panel, title, view, start, meetings (whole), error, signedIn, seq, timer, missed }
  const tabs = new Map();
  const isOpen = (t) => tabs.get(ITEM) === t;
  const tell = (t, m) => { if (t && isOpen(t)) t.panel.webview.postMessage(m); };
  // the day the page is to show, with the meeting whose card it is to open there, if any, until it shows that day: one
  // still loading hears nothing
  let goTo = null;
  const sendTo = () => { if (goTo) tell(tabs.get(ITEM), { type: 'goTo', ...goTo }); };
  const media = vscode.Uri.joinPath(context.extensionUri, 'media');
  // Its page keeps the range it shows, and says it as it loads; nothing is typed there. No list of it is kept: one closed
  // as Teams is switched off isn't opened again.
  const saved = createSavedTabs({ key: VIEW_TYPE, viewType: VIEW_TYPE, tabGroups: vscode.window.tabGroups, handOverMs });
  const items = createItemTabs({
    vscode, viewType: VIEW_TYPE, kind: TITLE, icon: () => vscode.Uri.joinPath(media, 'meeting.svg'), media: () => media, roots: () => [media], tabs, saved,
    attach: (panel, _, title) => attach(panel, title),
    itemIn: () => ({ id: ITEM, data: null }), draftIn: () => false, stateOf: () => null, canRead: signedIn,
  });

  function html(webview, title) {
    const nonce = crypto.randomBytes(16).toString('base64');
    const src = (f) => webview.asWebviewUri(vscode.Uri.joinPath(media, f));
    const csp = webview.cspSource;
    const scripts = ['bell.js', 'keptPage.js', 'newMeeting.js', 'timeOff.js', 'calendar.js'].map((f) => `<script nonce="${nonce}" src="${src(f)}"></script>`).join('');
    return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${csp}; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${src('calendar.css')}"></head><body ${items.attributes(title)}><script nonce="${nonce}">${LINKS_SOURCE}</script>${scripts}</body></html>`;
  }

  function post(t) {
    const meetings = timeOff ? t.meetings.filter((m) => !timeOff.covers(m.id)) : t.meetings;   // his day off is drawn in its place
    t.panel.webview.postMessage({ type: 'meetings', view: t.view, start: t.start, meetings: views(meetings), now: now(), error: t.error, signedIn: t.signedIn, create: newMeeting ? newMeeting.mode() : null });
  }

  /** Reads the range the page shows; an answer overtaken by a newer read is dropped. Signed out: reads nothing. */
  async function load(t) {
    if (!isOpen(t) || !t.start) return;
    const n = ++t.seq;
    if (!signedIn()) { Object.assign(t, { meetings: [], error: null, signedIn: false }); post(t); return; }
    if (timeOff) timeOff.look().catch(log);   // not waited for: it takes some seconds
    const { from, to } = rangeOf(t.view, t.start);
    let meetings;
    try { meetings = await read(from, to); } catch (e) {
      if (!isOpen(t) || n !== t.seq) return;
      log(e);
      Object.assign(t, { error: COULDNT_REFRESH, signedIn: true }); post(t);   // what was shown stays
      return;
    }
    if (!isOpen(t) || n !== t.seq) return;
    // null: no calendar access, so nothing was read; an empty grid, with no error, until a grant or Refresh
    Object.assign(t, { meetings: meetings || [], error: null, signedIn: true }); post(t);
  }

  /** Every 5 minutes: a read while the tab is visible, else one when it is shown again. */
  function arm(t) {
    t.timer = timers.set(() => {
      t.timer = null;
      if (!isOpen(t)) return;
      if (t.panel.visible) load(t).catch(log); else t.missed = true;
      arm(t);
    }, CALENDAR_MS);
  }
  function disarm(t) { if (t.timer !== null) timers.clear(t.timer); t.timer = null; }

  function receive(t, m) {
    if (!m) return;
    if (m.type === 'show' && shown(m.view, m.start)) {
      t.view = m.view; t.start = m.start;
      const day = goTo && new Date(`${goTo.day}T12:00:00`), r = day && rangeOf(t.view, t.start);
      if (day && day >= r.from && day < r.to) goTo = null;
      return load(t);
    }
    if (m.type === 'ready') sendTo();
    if (m.type === 'ready' && timeOff) return timeOff.attach((x) => tell(t, x));
    if (m.type === 'refresh') { if (timeOff && signedIn()) timeOff.look(true).catch(log); return load(t); }
    if (m.type === 'openMeeting' && m.id != null) return openMeeting(String(m.id)).then((opened) => { if (opened === false) tell(t, { type: 'hold', id: String(m.id) }); });
    if (m.type === 'openOutlook' && m.id != null) return openOutlook(String(m.id));
    if (m.type === 'invitation' && m.id != null) {
      const say = (x) => tell(t, { type: 'invitation', id: String(m.id), ...x });
      return invitation(String(m.id)).then(say, (e) => { log(e); say({ error: COULDNT_READ }); });
    }
    if (m.type === 'openTicket' || m.type === 'openPage') return openJiraLink(m);
    if (m.type === 'joinMeeting' && m.id != null) return joinMeeting(String(m.id));
    if (m.type === 'bell' && m.id != null && bell) return bell(String(m.id), m.does);
    if (timeOff) { const done = timeOff.receive(m); if (done !== false) return done; }
    if (newMeeting) return newMeeting.receive(m, (answer) => tell(t, answer));
    // 'ready': the page's show follows it, with the range it keeps
  }

  /** A panel becomes the Calendar tab, by its own title. */
  function attach(panel, title) {
    const t = { id: ITEM, panel, title, view: 'week', start: null, meetings: [], error: null, signedIn: true, seq: 0, timer: null, missed: false };
    tabs.set(ITEM, t);
    panel.webview.options = { enableScripts: true, localResourceRoots: [media] };
    panel.webview.html = html(panel.webview, title);
    panel.webview.onDidReceiveMessage((m) => { Promise.resolve(receive(t, m)).catch(log); });
    panel.onDidChangeViewState(() => { if (panel.visible && t.missed) { t.missed = false; load(t).catch(log); } });
    panel.onDidDispose(() => { disarm(t); tabs.delete(ITEM); if (timeOff) timeOff.detach(); });
    arm(t);
    return t;
  }

  const tab = () => tabs.get(ITEM);
  return {
    /** Calendar ↗ and Teams: Open Calendar: the tab, made or brought forward. One that waits since a reload, or was left as
     *  the extensions restarted, closes at once: no page need say what is typed in it. `day`: the one it shows, in its
     *  week and with that meeting's card when there is a `meeting` (its id). */
    open(day = null, meeting) { goTo = day && (meeting ? { day, meeting } : { day }); items.open(ITEM, null); items.typed([]); sendTo(); },
    /** A tab VS Code brought back at a reload; its page has the { view, start } it kept. */
    restore(panel) { items.restore(panel, null); },
    /** As Teams starts: a tab left as the extensions restarted comes back. */
    start() { items.start(); },
    /** Sign Out, another account, the setting off: the tab goes, one with no page here too, and isn't brought back at the
     *  next reload. */
    close() { items.dropAll(); },
    /** The range shown, read again (a sign-in, a grant). */
    refresh() { return tab() ? load(tab()).catch(log) : Promise.resolve(); },
    /** The meetings drawn again as they are (a bell changed), without a read. */
    redraw() { if (tab() && tab().start) post(tab()); },
    /** The meetings last read, whole: the clicks look a meeting up here too. */
    meetings() { return tab() ? tab().meetings : []; },
    /** The extension stopping: its timer goes; the tab stays, for VS Code to bring back. */
    dispose() { items.callOff(); saved.dispose(); if (tab()) disarm(tab()); tabs.clear(); },
  };
}

module.exports = { createCalendarTab, rangeOf, VIEW_TYPE, COULDNT_REFRESH };
