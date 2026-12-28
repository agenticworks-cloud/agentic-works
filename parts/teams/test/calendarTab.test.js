'use strict';
// The Calendar tab's host side (note 313, "The Calendar tab"): createCalendarTab with a fake read and fake timers, and
// its wiring in the extension against a fake vscode and a small fake Graph. Made-up meetings; the machine's zone.
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { install, memento, secrets } = require('./vscodeStub');
const { inTabs } = require('../../../test/oneTabPerKind');
const { ui, vscode } = install();
const { createCalendarTab, VIEW_TYPE } = require('../src/calendarTab');
const { createTimeOffNews } = require('../src/timeOffNews');
const ext = require('../src/extension');

const TITLE = 'Calendar\u2064';   // the kind, and a character that shows as nothing: a title of its own (savedTabs.js)

const local = (day, h = 0, min = 0, month = 11, year = 2026) => new Date(year, month, day, h, min);
const NOW = local(17, 10, 15).getTime();   // Thursday, December 17, 2026
const JOIN = 'https://teams.microsoft.com/meet/2345678901?p=AcmeSync';
const full = (o) => Object.assign({ id: 'okr', title: 'OKR weekly review', start: local(17, 10).getTime(), end: local(17, 10, 30).getTime(), allDay: false, day: null,
  place: 'Room 4B', online: true, joinUrl: JOIN, webLink: 'https://outlook.office365.com/owa/?itemid=okr', organizer: 'Bo Example', response: 'accepted' }, o);
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const calendarPanels = () => ui.panels.filter((p) => p.viewType === VIEW_TYPE && !p.disposed);
const lastMeetings = (panel) => panel.webview.posted.filter((m) => m.type === 'meetings').at(-1);

/** The timers a tab arms, run only when a test says. */
function fakeTimers() {
  const pending = new Map(); let n = 0;
  return {
    set: (fn, ms) => { pending.set(++n, { fn, ms }); return n; },
    clear: (id) => { pending.delete(id); },
    count: (ms) => [...pending.values()].filter((t) => t.ms === ms).length,
    fire(ms) { for (const [id, t] of [...pending]) if (t.ms === ms) { pending.delete(id); t.fn(); } },
  };
}

const made = [];
/** A tab with a fake read: o.answer(from, to) gives the meetings or throws; o.signedIn says whether Teams is signed in. */
function tabWith(o = {}) {
  const reads = [], opened = [], joined = [], outlook = [], links = [], logged = [], timers = fakeTimers();
  const h = { reads, opened, joined, outlook, links, logged, timers, signedIn: o.signedIn !== false, answer: o.answer || (() => [full()]) };
  h.tab = createCalendarTab({
    vscode, context: { extensionUri: { fsPath: path.join(__dirname, '..') } },
    read: async (from, to) => { reads.push([from.getTime(), to.getTime()]); return h.answer(from, to); },
    openMeeting: async (id) => { opened.push(id); return o.chat && o.chat(id); }, joinMeeting: async (id) => { joined.push(id); },
    openOutlook: async (id) => { outlook.push(id); }, invitation: (id) => o.invitation(id), openJiraLink: async (m) => { links.push(m); }, log: (e) => { logged.push(e); },
    now: () => NOW, signedIn: () => h.signedIn, timers, handOverMs: o.handOverMs,
  });
  made.push(h.tab);
  return h;
}
const show = async (panel, view, start) => { panel.webview._receive({ type: 'show', view, start }); await settle(); };

test.afterEach(() => { delete ui.config['teams.calendar.remind']; for (const p of ui.panels) p.dispose(); for (const t of made.splice(0)) t.dispose(); for (const h of running.splice(0)) h.api.dispose(); });

test('open twice gives one panel; Calendar ↗ reveals it', async () => {
  const { tab } = tabWith();
  tab.open();
  const [panel] = calendarPanels();
  assert.deepStrictEqual([panel.viewType, panel.title, path.basename(panel.iconPath.fsPath)], ['chirp.calendar', TITLE, 'meeting.svg']);
  assert.deepStrictEqual([panel.options.enableScripts, panel.options.retainContextWhenHidden], [true, true]);
  const { html } = panel.webview, [, nonce] = /Content-Security-Policy[^>]*script-src 'nonce-([^']+)'/.exec(html);
  assert.match(html, /calendar\.css/);
  // keptPage.js, which the page's own script asks what the tab held, before that one
  assert.deepStrictEqual([...html.matchAll(/<script nonce="([^"]+)" src="([^"]+)"><\/script>/g)].map((s) => [s[1], path.basename(s[2])]),
    ['bell.js', 'keptPage.js', 'newMeeting.js', 'timeOff.js', 'calendar.js'].map((f) => [nonce, f]));
  const rules = fs.readFileSync(path.join(__dirname, '..', 'src', 'jiraLinks.js'), 'utf8');
  assert.ok(html.includes(`<script nonce="${nonce}">${rules}</script><script nonce="${nonce}" src=`), "the Jira part's link rules, before them (note 411)");
  assert.ok(html.includes(`<body data-kind="chirp.calendar" data-tab="${TITLE}"`), 'and its page writes down under its title');
  tab.open();
  assert.strictEqual(calendarPanels().length, 1, 'one Calendar tab');
  assert.strictEqual(panel.revealed, 1, 'the second open brings it forward');
  panel.dispose();
  tab.open();
  assert.strictEqual(calendarPanels().length, 1, 'closed, a new one');
  // through the host: the sidebar's Calendar ↗ and Teams: Open Calendar
  host(); const view = ui.resolveSidebar(); await settle();
  for (const p of ui.panels) p.dispose();
  view.webview._receive({ type: 'openCalendar' }); await settle();
  assert.strictEqual(calendarPanels().length, 1, 'Calendar ↗ opens it');
  await ui.commands['chirp.openCalendar'](); await settle();
  assert.deepStrictEqual([calendarPanels().length, calendarPanels()[0].revealed], [1, 1], 'Teams: Open Calendar brings it forward');
  view.webview._receive({ type: 'openCalendar' }); await settle();
  assert.deepStrictEqual([calendarPanels().length, calendarPanels()[0].revealed], [1, 2], 'and so does Calendar ↗ again');
});

test('show reads its range: a week from its Sunday to its Saturday, a month the weeks that cover it', async () => {
  const h = tabWith(); h.tab.open(); const [panel] = calendarPanels();
  panel.webview._receive({ type: 'ready' }); await settle();
  assert.deepStrictEqual(h.reads, [], 'ready alone reads nothing: the page says what it shows');
  await show(panel, 'week', '2026-12-13');
  assert.deepStrictEqual(h.reads.at(-1), [local(13).getTime(), local(20).getTime()], 'Sunday to the next Sunday');
  assert.deepStrictEqual(lastMeetings(panel), { type: 'meetings', view: 'week', start: '2026-12-13', now: NOW, error: null, signedIn: true, create: null,
    meetings: [{ id: 'okr', title: 'OKR weekly review', start: local(17, 10).getTime(), end: local(17, 10, 30).getTime(), allDay: false, day: null,
      place: 'Room 4B', online: true, organizer: 'Bo Example', response: 'accepted', joinable: true, chat: true, bell: null }] }, 'no joinUrl or webLink: the host keeps them');
  await show(panel, 'week', '2026-12-26');
  assert.deepStrictEqual(h.reads.at(-1), [local(20).getTime(), local(27).getTime()], "a Saturday's week is the one it ends");
  await show(panel, 'month', '2026-12-01');
  assert.deepStrictEqual(h.reads.at(-1), [local(29, 0, 0, 10).getTime(), local(3, 0, 0, 0, 2027).getTime()], 'Sun Nov 29 to the Sunday after Sat Jan 2');
  await show(panel, 'month', '2026-02-01');
  assert.deepStrictEqual(h.reads.at(-1), [local(1, 0, 0, 1).getTime(), local(1, 0, 0, 2).getTime()], 'February 2026 is four whole weeks');
  await show(panel, 'month', '2026-08-20');
  assert.deepStrictEqual(h.reads.at(-1), [local(26, 0, 0, 6).getTime(), local(6, 0, 0, 8).getTime()], 'by any day of it: August 2026, from the Sunday before its 1st, a Saturday');
  const n = h.reads.length;
  await show(panel, 'day', '2026-12-17'); await show(panel, 'week', 'soon');
  assert.strictEqual(h.reads.length, n, 'nothing read for a view or a date it does not know');
});

test('refresh and the 5-minute read only while visible', async () => {
  const h = tabWith(); h.tab.open(); const [panel] = calendarPanels();
  await h.tab.refresh(); h.timers.fire(300000); await settle();
  assert.strictEqual(h.reads.length, 0, 'nothing before the page says what it shows');
  await show(panel, 'week', '2026-12-14');
  assert.strictEqual(h.reads.length, 1);
  panel.webview._receive({ type: 'refresh' }); await settle();
  assert.strictEqual(h.reads.length, 2, "the tab's Refresh");
  await h.tab.refresh();
  assert.strictEqual(h.reads.length, 3, 'the host asks');
  h.timers.fire(300000); await settle();
  assert.strictEqual(h.reads.length, 4, 'five minutes on, visible');
  assert.strictEqual(h.timers.count(300000), 1, 'and again in five');
  panel._setView(false, false);
  h.timers.fire(300000); await settle();
  assert.strictEqual(h.reads.length, 4, 'hidden: no read');
  panel._setView(true, true); await settle();
  assert.strictEqual(h.reads.length, 5, 'shown again after a read was missed: read then');
  panel._setView(false, false); panel._setView(true, true); await settle();
  assert.strictEqual(h.reads.length, 5, 'none missed: no extra read');
  panel.dispose();
  assert.strictEqual(h.timers.count(300000), 0, 'closed: no timer left');
});

test('as Teams stops the tab stays, with no timer left and nothing more read for its page', async () => {
  const h = tabWith(); h.tab.open(); const [panel] = calendarPanels();
  await show(panel, 'week', '2026-12-14');
  h.tab.dispose();
  assert.deepStrictEqual([panel.disposed, h.timers.count(300000)], [false, 0]);
  await show(panel, 'week', '2026-12-21');
  assert.strictEqual(h.reads.length, 1);
});

test('a failed read sends the meetings kept and the error', async () => {
  const h = tabWith(); h.tab.open(); const [panel] = calendarPanels();
  await show(panel, 'week', '2026-12-14');
  h.answer = () => { throw Object.assign(new Error('busy'), { status: 503 }); };
  panel.webview._receive({ type: 'refresh' }); await settle();
  const sent = lastMeetings(panel);
  assert.deepStrictEqual([sent.error, sent.meetings.map((m) => m.id), sent.signedIn], ["Couldn't refresh the calendar", ['okr'], true]);
  h.answer = () => [full(), full({ id: 'sync', title: 'Acme sync' })];
  panel.webview._receive({ type: 'refresh' }); await settle();
  assert.deepStrictEqual([lastMeetings(panel).error, lastMeetings(panel).meetings.map((m) => m.id)], [null, ['okr', 'sync']], 'the next good read clears it');
  // an answer overtaken by a newer show is dropped
  let release; h.answer = () => new Promise((r) => { release = () => r([full({ id: 'old' })]); });
  panel.webview._receive({ type: 'show', view: 'week', start: '2026-12-07' }); await settle();
  const slow = release; h.answer = () => [full({ id: 'new' })];
  await show(panel, 'week', '2026-12-21');
  slow(); await settle();
  assert.deepStrictEqual([lastMeetings(panel).start, lastMeetings(panel).meetings.map((m) => m.id)], ['2026-12-21', ['new']]);
  // the clicks: the host's, by id
  panel.webview._receive({ type: 'openMeeting', id: 'new' }); panel.webview._receive({ type: 'joinMeeting', id: 'new' }); await settle();
  assert.deepStrictEqual([h.opened, h.joined], [['new'], ['new']]);
});

test('sign out closes it; restored while signed out it reads nothing', async () => {
  // the tab alone: signed out, a show reads nothing and says so
  const u = tabWith({ signedIn: false });
  const back = vscode.window.createWebviewPanel(VIEW_TYPE, 'Calendar', 1, {});
  u.tab.restore(back);
  await show(back, 'month', '2026-12-01');
  assert.deepStrictEqual(u.reads, []);
  assert.deepStrictEqual([lastMeetings(back).signedIn, lastMeetings(back).meetings], [false, []]);
  u.signedIn = true; await u.tab.refresh();
  assert.deepStrictEqual([u.reads.length, lastMeetings(back).signedIn], [1, true], 'signed in again: it reads');
  const twice = vscode.window.createWebviewPanel(VIEW_TYPE, 'Calendar', 1, {});
  u.tab.restore(twice);
  assert.strictEqual(twice.disposed, true, 'one Calendar tab: a second restored is closed');
  back.dispose();
  // through the host
  const h = host(); ui.resolveSidebar(); await settle();
  await ui.commands['chirp.openCalendar']();
  const [panel] = calendarPanels();
  const before = calReads(h).length;
  await show(panel, 'week', '2026-12-14');
  assert.strictEqual(calReads(h).length, before + 1, "the tab's read");
  assert.deepStrictEqual(lastMeetings(panel).meetings.map((m) => m.id), ['okr', 'sat']);
  await ui.commands['chirp.signOut'](); await settle();
  assert.strictEqual(panel.disposed, true, 'Sign Out closes it, so VS Code has nothing to bring back');
  const out = calReads(h).length;
  const restored = vscode.window.createWebviewPanel(VIEW_TYPE, 'Calendar', 1, {});
  await ui.serializers[VIEW_TYPE].deserializeWebviewPanel(restored, { view: 'week', start: '2026-12-14' });
  restored.webview._receive({ type: 'ready' }); await show(restored, 'week', '2026-12-14');
  assert.strictEqual(calReads(h).length, out, 'nothing read');
  assert.deepStrictEqual([lastMeetings(restored).signedIn, lastMeetings(restored).meetings, lastMeetings(restored).create], [false, [], null]);
});

// ---- the tab among VS Code's own: one at a time, and back by itself after the extensions restart (note 320)
{
  const THIS_WEEK = { view: 'week', start: '2026-12-13' }, NOVEMBER = { view: 'month', start: '2026-11-01' };
  const READ_THIS_WEEK = [local(13).getTime(), local(20).getTime()], READ_NOVEMBER = [local(1, 0, 0, 10).getTime(), local(6).getTime()];
  const inWindow = new Map();   // what its pages wrote down there, by their tabs' titles
  const attribute = (panel, name) => (new RegExp(`<body[^>]* data-${name}="([^"]*)"`).exec(panel.webview.html) || [])[1];
  /** What calendar.js and keptPage.js do as the page goes to a range: keep it in its tab, write it down, and tell the host. */
  const goes = (panel, to) => { panel.holds = to; inWindow.set(attribute(panel, 'tab'), to); panel.webview._receive({ type: 'show', ...to }); };
  let h, signedIn;
  const begin = (wait) => { for (const p of ui.panels) p.dispose(); ui.panels.length = 0; h = tabWith({ handOverMs: wait, signedIn }); h.tab.start(); };
  const k = {
    what: 'the Calendar', label: 'Calendar', viewType: VIEW_TYPE, vscode, ui,
    labelBeside: (labels) => 'Calendar' + '\u2064'.repeat(labels.length + 1),
    start: async (wait) => { inWindow.clear(); signedIn = true; begin(wait); },
    stop: async () => { h.tab.dispose(); },
    reload: async (wait) => { h.tab.dispose(); begin(wait); },
    open: async () => { h.tab.open(); },
    restore: async (_, panel) => { panel.holds = NOVEMBER; h.tab.restore(panel); },
    loads(panel) {
      const was = attribute(panel, 'was');
      if (was === undefined) { panel.webview._receive({ type: 'ready' }); goes(panel, panel.holds || THIS_WEEK); return; }
      panel.holds = inWindow.get(was);
      panel.webview._receive({ type: 'was', state: panel.holds || null });
    },
    hears() {},
  };
  const each = inTabs(test, k);
  const goesToNovember = async (t) => { goes(ui.panels.at(-1), NOVEMBER); await t.told(); };

  each('open as the extensions restart comes back by itself, in its place, with the range it showed', 0,
    [['opened 2*'], ['another view*']], async (t) => {
      t.tabs.put(2, 'another view'); await t.opened(); await goesToNovember(t);
      await t.restarts(); await t.waited();
      assert.deepStrictEqual([t.tabs.list(), h.reads, t.tabs.took], [[['opened 2*'], ['another view*']], [READ_NOVEMBER], false], 'read once, and the cursor stays');
      await t.click();   // Calendar ↗: it is the one Calendar
    });

  each('behind a file as the extensions restart comes back once he turns to it', 0,
    [['file', 'opened 2*'], []], async (t) => {
      await t.opened(); t.tabs.put(1, 'file');
      await t.restarts(); await t.waited();
      assert.deepStrictEqual(t.tabs.list(), [['opened 1', 'file*'], []]);
      t.tabs.turnsTo('opened 1'); await t.waited();
    });

  each('open as the extensions restart, the sign-in lost: it is left as it is, its meetings to be read, until there is one', 0,
    [['opened 2*'], []], async (t) => {
      await t.opened(); await goesToNovember(t); signedIn = false;
      await t.restarts(); await t.waited(); await t.waited();
      assert.deepStrictEqual([t.tabs.list(), ui.panels.length], [[['opened 1*'], []], 0], 'and no new one was tried');
      h.signedIn = true; await t.waited();
      assert.deepStrictEqual(h.reads, [READ_NOVEMBER]);
    });

  each('open as the extensions restart from a version whose page wrote nothing down comes back with this week', 0,
    [['opened 2*'], []], async (t) => {
      await t.opened(); await goesToNovember(t); t.tabs.labelled('opened 1'); inWindow.clear();
      await t.restarts(); await t.waited();
      assert.deepStrictEqual(h.reads, [READ_THIS_WEEK]);
    });

  each('open as the extensions restart, and opened again at once: the one left goes', 3,
    [['opened 2*'], []], async (t) => { await t.opened(); await t.restarts(); await t.click(); });

  each('waiting to be shown since a reload, and opened again: the one that waits goes', 3,
    [['file', 'opened 2*'], []], async (t) => { await t.opened(); t.tabs.put(1, 'file'); await t.reloads(); await t.click(); });

  each('in front, opened again, stays, and one that waits beside it goes', 2,
    [['opened 1*'], []], async (t) => { await t.opened(); t.tabs.put(2, 'waiting', k); await t.click(); });

  each('waiting to be shown since a reload, shown, is as it was', 0,
    [['opened 1*'], []], async (t) => {
      await t.opened(); await t.reloads(); await t.shows('opened 1');
      assert.deepStrictEqual([ui.panels.at(-1).title, h.reads], [TITLE, [READ_NOVEMBER]]);
    });

  for (const [what, how] of [['left as the extensions restarted', 'restarts'], ['waiting to be shown since a reload', 'reloads']]) {
    each(`${what}, goes as he signs out or switches the calendar off`, 0,
      [['file*'], []], async (t) => { await t.opened(); t.tabs.put(1, 'file'); await t[how](); h.tab.close(); await t.told(); });
  }

  each('stopping as a new one is on its way to its place: that one goes, and the one left stays for the next start', 0,
    [['opened 1*'], []], async (t) => { await t.opened(); await t.restarts(); await t.passes(); h.tab.dispose(); await t.told(); });
}

test('as Teams starts, a Calendar tab left as the extensions restarted comes back; with the setting off none does', async () => {
  try {
    for (const on of [true, false]) {
      ui.panels.length = 0; ui.resetTabs();
      Object.assign(ui.openTab({ label: TITLE, viewType: VIEW_TYPE }), { isActive: true });
      ui.config['teams.calendar.show'] = on;
      const h = host({ handOverMs: 10 }); ui.resolveSidebar(); await settle(60);
      const [panel, ...more] = calendarPanels();
      assert.deepStrictEqual([!!panel, more], [on, []]);
      if (on) {
        assert.strictEqual(path.basename((panel.iconPath || {}).fsPath || ''), 'meeting.svg', 'with its icon from the start');
        panel.webview._receive({ type: 'was', state: { view: 'month', start: '2026-12-01' } }); await settle();
        assert.match(panel.webview.html, /calendar\.js/);
        assert.deepStrictEqual(vscode.window.tabGroups.all[0].tabs, [], 'and the one left closes');
      }
      h.api.dispose(); running.splice(running.indexOf(h), 1);
    }
  } finally { delete ui.config['teams.calendar.show']; ui.resetTabs(); }
});

test('the setting off closes it', async () => {
  host(); ui.resolveSidebar(); await settle();
  try {
    await ui.commands['chirp.openCalendar']();
    const [panel] = calendarPanels();
    ui.setConfig('teams.calendar.show', false); await settle();
    assert.strictEqual(panel.disposed, true);
    await ui.commands['chirp.openCalendar']();
    assert.strictEqual(calendarPanels().length, 0, 'off: Teams: Open Calendar opens nothing');
    const restored = vscode.window.createWebviewPanel(VIEW_TYPE, 'Calendar', 1, {});
    await ui.serializers[VIEW_TYPE].deserializeWebviewPanel(restored, { view: 'week', start: '2026-12-14' });
    assert.strictEqual(restored.disposed, true, 'nor brings one back');
    ui.setConfig('teams.calendar.show', true); await settle();
    await ui.commands['chirp.openCalendar']();
    assert.strictEqual(calendarPanels().length, 1, 'on again: it opens');
  } finally { delete ui.config['teams.calendar.show']; }
});

test("a meeting in the tab's week, not today, joins as a sidebar row's does; with no chat found its card stays, and only that opens Outlook", async () => {
  host(); ui.resolveSidebar(); await settle();
  await ui.commands['chirp.openCalendar']();
  const [panel] = calendarPanels(), { posted } = panel.webview, held = () => posted.filter((m) => m.type === 'hold').map((m) => m.id);
  const chats = (before = posted.length) => posted.slice(0, before).filter((m) => m.type === 'meetings').at(-1).meetings.map((m) => [m.id, m.chat]);
  await show(panel, 'week', '2026-12-14');
  ui.opened.length = 0;
  panel.webview._receive({ type: 'joinMeeting', id: 'sat' }); await settle();
  assert.deepStrictEqual([ui.opened, chats()], [[JOIN], [['okr', false], ['sat', true]]], 'its join link');
  panel.webview._receive({ type: 'openMeeting', id: 'sat' }); await settle();
  assert.deepStrictEqual([held(), ui.opened], [['sat'], [JOIN]]);
  assert.deepStrictEqual(chats(posted.findIndex((m) => m.type === 'hold')), [['okr', false], ['sat', false]], 'drawn again before that, as it has no chat to open now');
  panel.webview._receive({ type: 'openMeeting', id: 'okr' }); await settle();
  assert.deepStrictEqual([held(), ui.opened], [['sat', 'okr'], [JOIN]], 'one that is not online');
  panel.webview._receive({ type: 'openOutlook', id: 'okr' }); await settle();
  assert.deepStrictEqual(ui.opened, [JOIN, 'https://outlook.office365.com/owa/?itemid=okr']);
  const lines = logged(); panel.webview._receive({ type: 'openOutlook', id: 'gone' }); await settle();
  assert.deepStrictEqual([ui.opened.length, logged()], [2, lines], 'one no longer there: nothing');
});

test("a meeting's invitation, for its card: read from Graph as text, with the Jira part's link rules; a ticket clicked in it opens there", async (t) => {
  const rules = { site: 'https://example.atlassian.net', pages: true, projects: ['PLAT'] }, tickets = [];
  t.after(() => { delete ui.commands['jay.linkRules']; delete ui.commands['jay.openTicket']; });
  Object.assign(ui.commands, { 'jay.linkRules': async () => rules, 'jay.openTicket': async (key) => { tickets.push(key); return true; } });
  const h = host(); ui.resolveSidebar(); await settle(); ui.opened.length = 0;
  await ui.commands['chirp.openCalendar'](); const [panel] = calendarPanels();
  await show(panel, 'week', '2026-12-14');
  panel.webview._receive({ type: 'invitation', id: 'okr' }); await settle();
  assert.deepStrictEqual(panel.webview.posted.filter((m) => m.type === 'invitation'), [{ type: 'invitation', id: 'okr', invited: 'Ben Doe', words: ['Bring the plan'], rules }]);
  assert.deepStrictEqual(h.fetch.calls.map((c) => c.path).filter((x) => x.startsWith('/me/events/okr')), ['/me/events/okr?$select=body,attendees,organizer']);
  panel.webview._receive({ type: 'openTicket', key: 'PLAT-12', url: 'https://example.atlassian.net/browse/PLAT-12' }); await settle();
  assert.deepStrictEqual([tickets, ui.opened], [['PLAT-12'], []]);
});

const logged = () => ui.out.length;   // the host's log lines (its output channel)

test('a 403 in the tab: no further calendarView reads on the 5-minute tick; Refresh reads again', async () => {
  const h = host(); const view = ui.resolveSidebar(); await settle();
  await ui.commands['chirp.openCalendar']();
  const [panel] = calendarPanels();
  await show(panel, 'week', '2026-12-14');
  assert.deepStrictEqual(lastMeetings(panel).meetings.map((m) => m.id), ['okr', 'sat']);
  h.refuse = true;
  const lines = logged();
  panel.webview._receive({ type: 'refresh' }); await settle();
  assert.deepStrictEqual([lastMeetings(panel).meetings, lastMeetings(panel).error], [[], null], 'nothing to show, and no error line');
  const c = view.webview.posted.filter((m) => m.type === 'state').at(-1).calendar;
  assert.deepStrictEqual([c.access, c.noAccess], ['noAccess', "The token file's sign-in doesn't include calendar access."], 'the sidebar says why, as for its own 403');
  const reads = calReads(h).length;
  h.timers.fire(300000); await settle();
  h.timers.fire(300000); await settle();
  assert.strictEqual(calReads(h).length, reads, 'no Graph call on the 5-minute ticks, from the tab or Today');
  assert.strictEqual(logged(), lines, 'nothing logged');
  h.refuse = false;
  await h.api.refresh(); await settle();
  assert.ok(calReads(h).length > reads, 'Refresh reads again');
  assert.deepStrictEqual(lastMeetings(panel).meetings.map((m) => m.id), ['okr', 'sat'], 'the tab too');
});

test('opened before access is allowed: no calendarView read, no error logged; allowed → it reads', async () => {
  const h = host({ accessToken: JWT({ oid: 'me', tid: 'tid', scp: 'Chat.ReadWrite User.Read' }) }); ui.resolveSidebar(); await settle();
  assert.strictEqual(h.api.calendar.now(), 'noAccess');
  const lines = logged();
  await ui.commands['chirp.openCalendar']();
  const [panel] = calendarPanels();
  await show(panel, 'week', '2026-12-14');
  h.timers.fire(300000); await settle();
  assert.strictEqual(calReads(h).length, 0, 'no Graph call');
  assert.deepStrictEqual([lastMeetings(panel).meetings, lastMeetings(panel).error, lastMeetings(panel).signedIn], [[], null, true], 'an empty grid, no error');
  assert.strictEqual(logged(), lines, 'nothing logged');
  h.writeToken(JWT({ oid: 'me', tid: 'tid', scp: 'Chat.ReadWrite User.Read Calendars.Read' }));
  await h.api.refresh(); await settle();   // the next token read learns the calendar is held
  assert.strictEqual(h.api.calendar.now(), 'allowed');
  assert.deepStrictEqual(lastMeetings(panel).meetings.map((m) => m.id), ['okr', 'sat'], 'allowed: the tab reads');
});

test('Agentic Works switching Teams off closes it, as it closes the conversation tabs; on again gives one', async () => {
  const h = host(); ui.resolveSidebar(); await settle();
  await ui.commands['chirp.openCalendar']();
  const [panel] = calendarPanels();
  await show(panel, 'week', '2026-12-14');
  assert.strictEqual(await ext.confirmStop(), true);
  ext.deactivate(); running.splice(running.indexOf(h), 1);
  assert.strictEqual(panel.disposed, true, "switched off: the tab with this account's meetings goes");
  host(); ui.resolveSidebar(); await settle();
  await ui.commands['chirp.openCalendar']();
  assert.strictEqual(calendarPanels().length, 1, 'on again: one Calendar tab');
});

test('a sign-in reads the tab once, also when it changes the calendar access', async () => {
  const h = host({ accessToken: JWT({ oid: 'me', tid: 'tid', scp: 'Chat.ReadWrite User.Read' }) }); ui.resolveSidebar(); await settle();
  await ui.commands['chirp.openCalendar']();
  const [panel] = calendarPanels();
  await show(panel, 'week', '2026-12-13');
  assert.strictEqual(h.api.calendar.now(), 'noAccess');
  const weekReads = () => calReads(h).filter((c) => c.path.includes('startDateTime=' + local(13).toISOString())).length;
  const posts = () => panel.webview.posted.filter((m) => m.type === 'meetings').length;
  const [reads, posted] = [weekReads(), posts()];
  // a sign-in again (the sign-in settings changed: another token file), now holding the calendar
  const other = path.join(path.dirname(ui.config['teams.signIn.tokenFile']), 'other.json');
  fs.writeFileSync(other, JSON.stringify({ access_token: JWT({ oid: 'me', tid: 'tid', scp: 'Chat.ReadWrite User.Read Calendars.Read' }), refresh_token: 'r', client_id: 'c', tenant_id: 'tid', expires_at: Date.now() / 1000 + 3600 }));
  ui.setConfig('teams.signIn.tokenFile', other); await settle(60);
  assert.strictEqual(h.api.calendar.now(), 'allowed');
  assert.deepStrictEqual([weekReads() - reads, posts() - posted], [1, 1], "one read of the tab's week, one answer to the page");
  assert.deepStrictEqual(lastMeetings(panel).meetings.map((m) => m.id), ['okr', 'sat']);
});

test('New meeting: made by a sign-in that may, read back with its room\'s answer, and a room that declines is told', async () => {
  const h = host({ accessToken: JWT({ oid: 'me', tid: 'tid', scp: 'Chat.ReadWrite User.Read Calendars.ReadWrite' }) }); ui.resolveSidebar(); await settle();
  const inRoom = (id, day, response) => event(id, local(day, 9), 30, { location: { displayName: 'Room-2 Elm' }, responseStatus: { response } }); h.made = [inRoom('theirs', 18, 'accepted'), inRoom('over', 15, 'organizer')];
  await ui.commands['chirp.openCalendar'](); const [panel] = calendarPanels(); await show(panel, 'week', '2026-12-14');
  const last = (type) => panel.webview.posted.filter((m) => m.type === type).at(-1), say = async (m) => { panel.webview._receive(m); await settle(); };
  assert.strictEqual(lastMeetings(panel).create, 'here');
  assert.strictEqual(calReads(h).filter((c) => c.path.includes('isOrganizer')).length, 0, 'he organizes none still to come: no answers read');
  await say({ type: 'rooms' }); assert.strictEqual(last('rooms').rooms, null, 'no setting, no rooms');
  ui.setConfig('teams.calendar.rooms', ' Room- '); await say({ type: 'rooms' }); assert.deepStrictEqual([last('rooms').rooms, last('rooms').prefix], [[{ name: 'Room-2 Elm', mail: 'elm@example.com' }], 'Room-']);
  await say({ type: 'findPeople', query: 'be' }); assert.deepStrictEqual(last('people').people.map((x) => x.name), ['Ben Doe'], 'not himself');
  const meeting = { title: 'Plan', start: local(18, 9).getTime(), end: local(18, 9, 30).getTime(), zone: 'UTC', people: [], room: { name: 'Room-2 Elm', mail: 'elm@example.com' }, online: true, key: 'k' };
  const today = () => calReads(h).filter((c) => c.path.includes('startDateTime=' + local(17).toISOString())).length, before = today();
  await say({ type: 'send', meeting }); assert.strictEqual(today(), before + 1, 'Today too'); assert.deepStrictEqual(last('sent'), { type: 'sent', key: 'k', error: null });
  assert.strictEqual(h.fetch.calls.find((c) => c.path === '/me/events').body.subject, 'Plan');
  const mine = () => lastMeetings(panel).meetings.find((m) => m.id === 'mine');
  assert.deepStrictEqual(mine().rooms, [{ name: 'Room-2 Elm', answer: 'waiting' }], 'on the calendar at once');
  h.roomSays = 'declined'; h.timers.fire(5000); await settle(40);
  assert.deepStrictEqual([mine().rooms[0].answer, ui.out.filter((l) => l.startsWith('warning: Room-2 Elm declined')).length], ['declined', 1]);
  h.noAnswers = true; await say({ type: 'refresh' }); assert.deepStrictEqual([mine().title, mine().rooms, lastMeetings(panel).error], ['Plan', undefined, null], 'the answers out of reach cost only themselves');
  h.refuseNew = true; await say({ type: 'send', meeting: { ...meeting, key: 'k2' } });
  assert.deepStrictEqual([last('sent').error, lastMeetings(panel).create], ["This sign-in can't create meetings.", 'outlook'], 'refused, whatever its token says: Outlook from then on');
  ui.setConfig('teams.calendar.rooms', '');
});

test('New meeting: another account\'s rooms are read for it; the first one\'s aren\'t offered', async () => {
  const token = (oid) => JWT({ oid, tid: 'tid', scp: 'Chat.ReadWrite User.Read Calendars.ReadWrite' });
  const h = host({ accessToken: token('me') }); ui.setConfig('teams.calendar.rooms', 'Room-'); ui.resolveSidebar(); await settle();
  /** The Calendar opened, the form's rooms asked for: how often they have been read. */
  const reads = async () => {
    await ui.commands['chirp.openCalendar'](); const panel = calendarPanels().at(-1); await show(panel, 'week', '2026-12-14'); panel.webview._receive({ type: 'rooms' }); await settle();
    assert.ok(panel.webview.posted.some((m) => m.type === 'rooms' && m.rooms.length)); return h.fetch.calls.filter((c) => c.path.startsWith('/users?')).length;
  };
  assert.deepStrictEqual([await reads(), await reads()], [1, 1], 'kept for the same one');
  const other = path.join(path.dirname(ui.config['teams.signIn.tokenFile']), 'other.json');
  fs.writeFileSync(other, JSON.stringify({ access_token: token('other'), refresh_token: 'r', client_id: 'c', tenant_id: 'tid', expires_at: Date.now() / 1000 + 3600 }));
  ui.setConfig('teams.signIn.tokenFile', other); await settle(60);
  assert.strictEqual(await reads(), 2); ui.setConfig('teams.calendar.rooms', '');
});

test('New meeting: as Teams stops, no look at a room\'s answer is left', async () => {
  const h = host({ accessToken: JWT({ oid: 'me', tid: 'tid', scp: 'Chat.ReadWrite User.Read Calendars.ReadWrite' }) }); ui.resolveSidebar(); await settle();
  await ui.commands['chirp.openCalendar'](); const [panel] = calendarPanels(); await show(panel, 'week', '2026-12-14');
  const polls = h.timers.count(5000);
  panel.webview._receive({ type: 'send', meeting: { title: 'Plan', start: local(18, 9).getTime(), end: local(18, 10).getTime(), zone: 'UTC', people: [], room: { name: 'Room-2 Elm', mail: 'elm@example.com' }, online: true, key: 'k' } }); await settle();
  assert.strictEqual(h.timers.count(5000), polls + 1); h.api.dispose(); running.splice(running.indexOf(h), 1); assert.strictEqual(h.timers.count(5000), 0);
});

test('New meeting: Outlook\'s form for a sign-in that only reads; nothing without access or signed out', async () => {
  const h = host({ accessToken: JWT({ oid: 'me', tid: 'tid', scp: 'Chat.ReadWrite User.Read Calendars.Read' }) }); ui.resolveSidebar(); await settle();
  await ui.commands['chirp.openCalendar'](); const [panel] = calendarPanels(); await show(panel, 'week', '2026-12-14');
  assert.strictEqual(lastMeetings(panel).create, 'outlook');
  panel.webview._receive({ type: 'newInOutlook', start: NOW, end: NOW + 1800000 }); await settle(); assert.match(ui.opened.at(-1), /^https:\/\/outlook\.office\.com\/calendar\//);
  h.refuse = true; panel.webview._receive({ type: 'refresh' }); await settle(); assert.strictEqual(lastMeetings(panel).create, null);
  const out = tabWith({ signedIn: false }); out.tab.open(); const p = calendarPanels().at(-1); await show(p, 'week', '2026-12-14'); assert.strictEqual(lastMeetings(p).create, null);
});

// Time off (note 314): the company's program, as Agentic Works offers it, and what the tab makes of it
test('Time off: none without a program; one offered later shows; asked for, his day is drawn for its Outlook entry, and both go again', async () => {
  let heard = null; const service = { value: undefined, onDidChange: (fn) => { heard = fn; return { dispose() {} }; }, dispose() {} }, asked = [];
  const h = host({ accessToken: JWT({ oid: 'me', tid: 'tid', scp: 'Chat.ReadWrite User.Read Calendars.ReadWrite' }), services: { use: (n) => (n === 'timeOff' ? service : { value: undefined, onDidChange: () => ({ dispose() {} }), dispose() {} }), offer: () => ({ dispose() {} }) } });
  ui.resolveSidebar(); await settle();
  await ui.commands['chirp.openCalendar'](); const [panel] = calendarPanels(); panel.webview._receive({ type: 'ready' }); await show(panel, 'week', '2026-12-14');
  const last = (type) => panel.webview.posted.filter((m) => m.type === type).at(-1), say = async (m) => { panel.webview._receive(m); await settle(40); };
  assert.deepStrictEqual(last('timeOff'), { type: 'timeOff', name: null });
  let mine = []; const day = { id: '7', type: 'Vacation', from: '2026-12-18', to: '2026-12-18', status: 'pending', said: '' };
  const answers = { kept: () => ({ ok: true, holidays: [], fresh: true, signedIn: true }), list: () => ({ ok: true, requests: mine }),
    request: (q) => { if (!q.confirm) return { ok: true, line: 'One day.' }; mine = [day]; return { ok: true, id: '7', done: 'Filed.' }; }, cancel: (q) => { if (!q.confirm) return { ok: true, line: 'Cancel it.' }; mine = []; return { ok: true, done: 'Cancelled.' }; } };
  service.value = { name: 'Acme HR', ask: async (q) => { asked.push(q.ask); return answers[q.ask](q); } }; heard(service.value);
  assert.strictEqual(last('timeOff').name, 'Acme HR');
  await say({ type: 'refresh' }); assert.deepStrictEqual([asked, last('timeOff').canBlock], [['kept', 'list'], true]);
  await say({ type: 'refresh' }); assert.strictEqual(asked.length, 4, 'Refresh reads it again');
  const request = { from: '2026-12-18', to: '2026-12-18', kind: 'Vacation', message: '', hours: null };
  await say({ type: 'timeOffReview', n: 1, request }); assert.strictEqual(last('timeOffLine').line, 'One day.');
  await say({ type: 'timeOffSubmit', n: 2, request, confirm: 'One day.', block: { zone: 'UTC' } });
  assert.deepStrictEqual(last('timeOff').requests.map((r) => r.id), ['7']);
  assert.strictEqual(h.made.length, 1, 'in Outlook'); assert.ok(!lastMeetings(panel).meetings.some((m) => m.id === 'away'), 'not drawn twice');
  const was = vscode.window.showWarningMessage; vscode.window.showWarningMessage = async (text, o, yes) => { assert.deepStrictEqual([text, o, yes], ['Cancel this request?', { modal: true, detail: 'Cancel it.' }, 'Yes, Cancel It']); return yes; };
  try { await say({ type: 'timeOffCancel', id: '7' }); } finally { vscode.window.showWarningMessage = was; }
  assert.deepStrictEqual([h.made, last('timeOff').requests], [[], []]);
  panel.dispose(); const n = panel.webview.posted.length; heard(service.value); assert.strictEqual(panel.webview.posted.length, n, 'a closed tab hears nothing');
});

test("Time off: looked at as the tab opens, and the meetings don't wait for it; signed out of Teams, Refresh asks nothing", async () => {
  const looks = []; let signedIn = true;
  const timeOff = { attach() {}, detach() {}, receive: () => false, covers: () => false, look: (...a) => { looks.push(a); return new Promise(() => {}); } };
  const tab = createCalendarTab({ vscode, context: { extensionUri: { fsPath: path.join(__dirname, '..') } }, read: async () => [full()], openMeeting: async () => {}, joinMeeting: async () => {}, now: () => NOW, signedIn: () => signedIn, timers: fakeTimers(), timeOff }); made.push(tab);
  tab.open(); const [panel] = calendarPanels(); await show(panel, 'week', '2026-12-14');
  assert.deepStrictEqual([looks, panel.webview.posted.filter((m) => m.type === 'meetings').map((m) => m.meetings.length)], [[[]], [1]]);
  signedIn = false; panel.webview._receive({ type: 'refresh' }); await settle(); assert.deepStrictEqual(looks, [[]]);
});

const iconBadge = () => ui.treeViews['chirp.badge'].badge;
const DAY_OFF = { id: '7', type: 'Vacation', from: '2026-12-18', to: '2026-12-18', status: 'approved', said: '' };
/** The tab over a company's program that has DAY_OFF, its entry in the calendar of `who`; scp: what the sign-in may do;
 *  page: the company's own page for asking. */
async function timeOffTab({ who = 'me', scp = 'Calendars.ReadWrite', page } = {}) {
  const asked = [], state = memento(); await state.update('chirp.timeOff.blocks', { 7: { event: 'away', who, from: DAY_OFF.from, to: DAY_OFF.to, allDay: true, at: 0 } });
  const answers = { kept: () => ({ ok: true, holidays: [{ year: 2026, url: 'https://hr.example.com/2026', locations: [] }], fresh: true, signedIn: true }), list: () => ({ ok: true, requests: [DAY_OFF] }),
    request: () => ({ ok: true, id: '8', done: 'Filed: 8.' }), cancel: () => ({ ok: true, line: 'Cancel it.', done: 'Cancelled.' }) };
  const none = { value: undefined, onDidChange: () => ({ dispose() {} }), dispose() {} }, program = { name: 'Acme HR', page, ask: async (q) => { asked.push(q.confirm ? `${q.ask}: ${q.confirm}` : q.ask); return answers[q.ask](q); } };
  let heard = null; const service = { ...none, value: program, onDidChange: (fn) => { heard = fn; return { dispose() {} }; } };
  const h = host({ accessToken: JWT({ oid: 'me', tid: 'tid', scp: `Chat.ReadWrite User.Read ${scp}` }), state, services: { use: (n) => (n === 'timeOff' ? service : none), offer: () => ({ dispose() {} }) } });
  ui.resolveSidebar(); await settle(); await ui.commands['chirp.openCalendar'](); const [panel] = calendarPanels(); panel.webview._receive({ type: 'ready' }); await show(panel, 'week', '2026-12-13'); await settle(40);
  const answering = async (yes, m) => { const was = vscode.window.showWarningMessage; vscode.window.showWarningMessage = async (text, ...more) => { was(text); return yes ? more.at(-1) : undefined; }; try { panel.webview._receive(m); await settle(40); } finally { vscode.window.showWarningMessage = was; } };
  return { h, asked, answers, answering, last: (type) => panel.webview.posted.filter((m) => m.type === type).at(-1), deleted: () => h.fetch.calls.filter((c) => c.method === 'DELETE').map((c) => c.path),
    withdraw: () => { service.value = undefined; heard(); } };   // the company file names a program no more
}

test("Time off: no box for Outlook in a sign-in that only reads; a year's document opens in the browser", async () => {
  const { last, answering } = await timeOffTab({ scp: 'Calendars.Read' }); assert.deepStrictEqual([last('timeOff').requests.length, last('timeOff').canBlock], [1, false]);
  await answering(true, { type: 'holidayDocument', year: 2026 }); assert.strictEqual(ui.opened.at(-1), 'https://hr.example.com/2026');
});

test("Time off: the company's own page, where the program comes with one, opens in the browser, and his days off show as ever", async () => {
  const page = 'https://hr.example.com/time-off?form=1&new=2', { last, answering } = await timeOffTab({ page });
  assert.deepStrictEqual([last('timeOff').page, last('timeOff').requests.length], [true, 1]);
  await answering(true, { type: 'timeOffPage' }); assert.strictEqual(ui.opened.at(-1), page);
});

test('Time off: with his entry made, the tab and Today are read again, and he is told what was filed', async () => {
  const { h, answering } = await timeOffTab(), reads = () => [13, 17].map((day) => calReads(h).filter((c) => c.path.includes('startDateTime=' + local(day).toISOString())).length), before = reads();
  await answering(true, { type: 'timeOffSubmit', n: 1, request: { from: '2026-12-16', to: '2026-12-16', kind: 'Vacation', message: '', hours: null }, confirm: 'One day.', block: { zone: 'UTC' } });
  assert.deepStrictEqual([h.made.length, reads(), ui.infos.at(-1)], [1, before.map((n) => n + 1), "Filed, waiting for approval. You'll be told."]);
});

test("Time off: an entry in this account's calendar goes with its request; one in another's is left, and he is told", async () => {
  for (const [who, gone] of [['me', ['/me/events/away']], ['else', []]]) {
    const { asked, answering, deleted } = await timeOffTab({ who }); const said = ui.out.length;
    await answering(true, { type: 'timeOffCancel', id: '7' }); assert.ok(asked.includes('cancel: Cancel it.'));
    assert.deepStrictEqual([deleted(), ui.out.slice(said).some((l) => /^warning: .*the account you filed it with/.test(l))], [gone, !gone.length], who);
    for (const p of ui.panels) p.dispose();
  }
});

test('Time off: a question or a notice he closes changes nothing; what went wrong is said', async () => {
  const { asked, answers, answering, deleted } = await timeOffTab();
  await answering(false, { type: 'timeOffCancel', id: '7' }); assert.deepStrictEqual([asked.filter((q) => q.startsWith('cancel')), deleted()], [['cancel'], []]);
  answers.cancel = () => ({ ok: false, error: 'locked' }); await answering(true, { type: 'timeOffCancel', id: '7' }); assert.strictEqual(ui.out.filter((l) => l.startsWith('warning: ')).at(-1), 'warning: locked');
  answers.list = () => ({ ok: true, requests: [] }); await answering(false, { type: 'refresh' });
  assert.match(ui.out.filter((l) => l.startsWith('warning: ')).at(-1), /^warning: Your request for Dec 18 was rejected or cancelled/); assert.deepStrictEqual(deleted(), []);
});

test('an answer for a form whose tab has closed goes nowhere', async () => {
  let answer; const tab = createCalendarTab({ vscode, context: { extensionUri: { fsPath: path.join(__dirname, '..') } }, read: async () => [], openMeeting: async () => {}, joinMeeting: async () => {}, now: () => NOW, signedIn: () => true, timers: fakeTimers(),
    newMeeting: { mode: () => 'here', receive: (m, post) => { answer = post; } } }); made.push(tab);
  tab.open(); const panel = calendarPanels().at(-1); panel.webview._receive({ type: 'rooms' }); answer({ type: 'rooms', rooms: null }); const n = panel.webview.posted.length;
  assert.strictEqual(panel.webview.posted.at(-1).type, 'rooms'); panel.dispose(); answer({ type: 'rooms', rooms: null }); assert.strictEqual(panel.webview.posted.length, n);
});

// ---- a small host: the token-file sign-in and a Graph that answers the calls the host makes at start, and the calendar
const JWT = (payload) => ['{"alg":"none"}', JSON.stringify(payload), 's'].map((x, i) => (i < 2 ? Buffer.from(x).toString('base64url') : x)).join('.');
const ME = { id: 'me', displayName: 'Ann Sample' };
const graphTime = (d) => d.toISOString().slice(0, -1);
function event(id, start, mins, o = {}) {
  return Object.assign({ id, subject: 'Meeting ' + id, start: { dateTime: graphTime(start), timeZone: 'UTC' }, end: { dateTime: graphTime(new Date(start.getTime() + mins * 60000)), timeZone: 'UTC' },
    isAllDay: false, isCancelled: false, isOnlineMeeting: false, onlineMeeting: null, location: { displayName: '' },
    organizer: { emailAddress: { name: 'Ann Sample', address: 'ann@example.com' } }, responseStatus: { response: 'accepted' }, webLink: 'https://outlook.office365.com/owa/?itemid=' + id }, o);
}
const EVENTS = [
  event('okr', local(17, 10), 30, { subject: 'OKR weekly review' }),
  event('sat', local(19, 11), 60, { subject: 'Acme offsite planning', isOnlineMeeting: true, onlineMeeting: { joinUrl: JOIN } }),
  event('next', local(22, 9), 30, { subject: 'Next week' }),
];
/** h.refuse: calendarView answers 403. */
function graph(h) {
  const calls = [];
  const ok = (b) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
  const fetch = async (url, init) => {
    const u = new URL(url), p = decodeURIComponent(u.pathname.replace('/v1.0', '')) + u.search;
    calls.push({ method: init.method, path: p, body: init.body && JSON.parse(init.body) });
    if (p === '/me') return ok(ME);
    if (p.startsWith('/me/calendarView?')) {
      if (h.refuse) return new Response('{}', { status: 403 });
      if (u.search.includes('isOrganizer')) return h.noAnswers ? new Response('{}', { status: 500 }) : ok({ value: [{ id: 'mine', attendees: [{ type: 'resource', emailAddress: { name: 'Room-2 Elm' }, status: { response: h.roomSays || 'none' } }] }] });
      const q = new URLSearchParams(u.search), from = Date.parse(q.get('startDateTime')), to = Date.parse(q.get('endDateTime'));
      return ok({ value: [...EVENTS, ...(h.made || [])].filter((ev) => Date.parse(ev.start.dateTime + 'Z') < to && Date.parse(ev.end.dateTime + 'Z') > from) });
    }
    if (p === '/me/events' && init.method === 'POST' && JSON.parse(init.body).showAs === 'oof') { h.made = [event('away', new Date(Date.UTC(2026, 11, 18)), 1440, { subject: 'Out of office', isAllDay: true })]; return ok({ id: 'away' }); }
    if (p === '/me/events/away' && init.method === 'DELETE') { h.made = []; return new Response(null, { status: 204 }); }
    if (p === '/me/events' && init.method === 'POST') {
      if (h.refuseNew) return new Response('{}', { status: 403 });
      h.made = [event('mine', local(18, 9), 30, { subject: 'Plan', location: { displayName: 'Room-2 Elm' }, responseStatus: { response: 'organizer' } })];
      return ok({ id: 'mine' });
    }
    if (p.startsWith('/me/events/okr?')) return ok({ body: { content: init.headers.Prefer === 'outlook.body-content-type="text"' ? 'Bring the plan' : '<p>Bring the plan</p>' }, attendees: [{ type: 'required', emailAddress: { name: 'Ben Doe', address: 'ben@example.com' } }] });
    if (p.startsWith('/me/events/mine')) return ok({ attendees: [{ type: 'resource', emailAddress: { name: 'Room-2 Elm' }, status: { response: h.roomSays || 'none' } }] });
    if (p.startsWith('/users?') && p.includes('givenName')) return ok({ value: [{ ...ME, mail: 'ann@example.com' }, { id: 'b', displayName: 'Ben Doe', mail: 'ben@example.com' }] });
    if (p.startsWith('/users?')) return ok({ value: [{ id: 'r', displayName: 'Room-2 Elm', mail: 'elm@example.com' }] });
    if (p.startsWith('/me/chats') || p === '/me/joinedTeams') return ok({ value: [] });
    return new Response('{}', { status: 404 });
  };
  fetch.calls = calls;
  return fetch;
}
const running = [];
const calReads = (h) => h.fetch.calls.filter((c) => c.path.startsWith('/me/calendarView?'));
/** o.accessToken: the token file's token ('a', which lists no scopes, counts as holding the calendar). o.handOverMs: the
 *  wait for VS Code to give a tab in front its page. o.state: what was kept before. */
function host(o = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chirp-cal-'));
  const tokenFile = path.join(dir, 'token.json');
  const writeToken = (t) => fs.writeFileSync(tokenFile, JSON.stringify({ access_token: t, refresh_token: 'r', client_id: 'c', tenant_id: 'tid', expires_at: Date.now() / 1000 + 3600 }));
  writeToken(o.accessToken || 'a');
  Object.assign(ui.config, { 'teams.signIn.method': 'auto', 'teams.signIn.tokenFile': tokenFile, 'teams.agentFiles': true, 'teams.signIn.clientId': '', 'teams.signIn.tenant': '' });
  ui.focused = true;
  const h = { refuse: false, writeToken, now: NOW };
  const fetch = graph(h), timers = fakeTimers();
  const context = { extensionUri: { fsPath: path.join(__dirname, '..') }, globalState: o.state || memento(), workspaceState: memento(), subscriptions: [], ...(o.services ? { services: o.services } : {}) };
  const api = ext.activate(context, { fetch, cacheDir: path.join(dir, 'cache'), downloadsDir: path.join(dir, 'Downloads'), tempDir: path.join(dir, 'tmp'),
    watchFile: () => {}, unwatchFile: () => {}, secrets: secrets(), sleep: async () => {}, clientId: 'cid', configDir: path.join(dir, 'config'),
    now: () => h.now, setTimeout: timers.set, clearTimeout: timers.clear, handOverMs: o.handOverMs });
  Object.assign(h, { api, fetch, timers, dir });
  running.push(h);
  return h;
}

test('opened at a day: the page is sent there once it is up, and again only until it shows that day', async () => {
  const { tab } = tabWith(), sent = (p) => p.webview.posted.filter((m) => m.type === 'goTo').map((m) => m.day);
  tab.open('2026-12-30'); const [panel] = calendarPanels();
  panel.webview._receive({ type: 'ready' }); assert.deepStrictEqual(sent(panel), ['2026-12-30', '2026-12-30'], 'a page still loading heard nothing of the first');
  await show(panel, 'week', '2027-01-10'); panel.webview._receive({ type: 'ready' }); assert.strictEqual(sent(panel).length, 3, 'it shows a later week still');
  await show(panel, 'week', '2026-12-13'); panel.webview._receive({ type: 'ready' }); assert.strictEqual(sent(panel).length, 4, 'or an earlier one');
  await show(panel, 'week', '2026-12-27'); const n = sent(panel).length; panel.webview._receive({ type: 'ready' }); await settle(); assert.strictEqual(sent(panel).length, n, 'there: a reload of the page stays where he goes next');
  tab.open('2027-01-15'); assert.deepStrictEqual([sent(panel).slice(n), calendarPanels().length], [['2027-01-15'], 1]);
  tab.open(); panel.webview._receive({ type: 'ready' }); await settle(); assert.strictEqual(sent(panel).length, n + 1, 'opened with no day: left where it is');
});

test("opened for a meeting: the page is told its day and the meeting, until it shows that day", async () => {
  const { tab } = tabWith(), sent = (p) => p.webview.posted.filter((m) => m.type === 'goTo'), one = { type: 'goTo', day: '2026-12-17', meeting: 'okr' };
  tab.open('2026-12-17', 'okr'); const [panel] = calendarPanels();
  panel.webview._receive({ type: 'ready' }); assert.deepStrictEqual(sent(panel), [one, one]);
  await show(panel, 'week', '2026-12-13'); panel.webview._receive({ type: 'ready' }); assert.strictEqual(sent(panel).length, 2);
  tab.open('2026-12-18'); assert.deepStrictEqual(sent(panel).at(-1), { type: 'goTo', day: '2026-12-18' }, 'a day alone, after it: no meeting');
});

test('a meeting clicked in the tab: the page is told to keep its card when it has no chat, not when the chat opened, nor when it is gone', async () => {
  const chats = { room: false, okr: true, gone: undefined };
  const h = tabWith({ chat: (id) => chats[id] }); h.tab.open(); const [panel] = calendarPanels();
  for (const id of Object.keys(chats)) panel.webview._receive({ type: 'openMeeting', id });
  await settle();
  assert.deepStrictEqual([h.opened, panel.webview.posted], [['room', 'okr', 'gone'], [{ type: 'hold', id: 'room' }]]);
  panel.webview._receive({ type: 'openMeeting', id: 'room' }); panel.dispose(); await settle();
  assert.strictEqual(panel.webview.posted.length, 1, 'the tab closed meanwhile');
});

test("a card's invitation: the page gets what was read, or that it couldn't be; Open in Outlook goes to the host", async () => {
  const h = tabWith({ invitation: async (id) => { if (id === 'bad') throw new Error('offline'); return { invited: 'Ana Silva', words: ['Hello'] }; } });
  h.tab.open(); const [panel] = calendarPanels();
  for (const id of ['okr', 'bad']) { panel.webview._receive({ type: 'invitation', id }); await settle(); }
  assert.deepStrictEqual(panel.webview.posted, [{ type: 'invitation', id: 'okr', invited: 'Ana Silva', words: ['Hello'] }, { type: 'invitation', id: 'bad', error: "Couldn't read the invitation" }]);
  assert.deepStrictEqual(h.logged.map((e) => e.message), ['offline']);
  panel.webview._receive({ type: 'openOutlook', id: 'okr' }); await settle();
  assert.deepStrictEqual(h.outlook, ['okr']);
  const links = [{ type: 'openTicket', key: 'PLAT-7' }, { type: 'openPage', url: 'https://example.atlassian.net/wiki/x/abc' }];
  for (const m of links) panel.webview._receive(m);
  assert.deepStrictEqual(h.links, links, "as do its links of the Jira part's");
  panel.webview._receive({ type: 'invitation', id: 'okr' }); panel.dispose(); await settle();
  assert.strictEqual(panel.webview.posted.length, 2, 'the tab closed meanwhile');
});

test('Time off, told what came of it: Submit, then approved with the calendar closed; the line opens its day and is gone', async () => {
  ui.config['teams.calendar.remind'] = false;   // only the meetings' reminders: this isn't one
  const { h, answers, answering, asked } = await timeOffTab(), day = { ...DAY_OFF, id: '8', from: '2026-12-30', to: '2026-12-30', status: 'pending' };
  const view = ui.resolveSidebar(); await settle();
  const lines = () => { const c = view.webview.posted.filter((m) => m.type === 'state').at(-1).calendar; return c.timeOff.map((r) => [r.id, r.state, r.text]); };
  answers.list = () => ({ ok: true, requests: [DAY_OFF, day] });
  await answering(true, { type: 'timeOffSubmit', n: 1, request: { from: day.from, to: day.to, kind: 'Vacation', message: '', hours: null }, confirm: 'One day.', block: null }); await settle(150);
  assert.deepStrictEqual(lines(), [['8', 'waiting', 'Time off Dec 30']]);
  for (const p of ui.panels) p.dispose();
  answers.list = () => ({ ok: true, requests: [DAY_OFF, { ...day, status: 'approved' }] }); const n = asked.length;
  await h.api.timeOff.check(); await settle(150);
  assert.deepStrictEqual([asked.slice(n), lines(), iconBadge()], [['kept', 'list'], [['8', 'approved', 'Time off Dec 30']], { value: 1, tooltip: 'Time off Dec 30 approved' }]);
  view.webview._receive({ type: 'openTimeOff', id: '8' }); await settle(150); const [panel] = calendarPanels();
  assert.deepStrictEqual([panel.webview.posted.filter((m) => m.type === 'goTo').map((m) => m.day), lines(), iconBadge().value], [['2026-12-30'], [], 0]);
  await ui.commands['chirp.signOut'](); await settle(); assert.deepStrictEqual(lines(), []);
});

test('Time off, not approved: × takes the line and the badge, and the day stays in the calendar until dropped there', async () => {
  ui.config['teams.calendar.remind'] = false;   // only the meetings' reminders: this isn't one
  const { h, answers, last, answering } = await timeOffTab(), day = { ...DAY_OFF, id: '8', from: '2026-12-16', to: '2026-12-16', status: 'pending' };
  const later = h.api.timeOff.news, view = ui.resolveSidebar(); await settle();
  answers.list = () => ({ ok: true, requests: [DAY_OFF, { ...day, from: '2026-12-30', to: '2026-12-30' }] }); await answering(true, { type: 'refresh' });
  h.now += 11 * 60000; answers.list = () => ({ ok: true, requests: [DAY_OFF] }); await answering(true, { type: 'refresh' }); await settle(150);
  assert.deepStrictEqual([later.rows().map((r) => r.state), last('timeOff').requests.map((r) => r.status), iconBadge().value], [['refused'], ['approved', 'refused'], 1]);
  view.webview._receive({ type: 'seeTimeOff', id: '8' }); await settle(150);
  assert.deepStrictEqual([later.rows(), last('timeOff').requests.map((r) => r.status), iconBadge().value], [[], ['approved', 'refused'], 0]);
  await answering(true, { type: 'timeOffDrop', id: '8' }); await settle(150); assert.deepStrictEqual(last('timeOff').requests.map((r) => r.status), ['approved']);
});

const WAITS = { ...DAY_OFF, id: '8', from: '2026-12-30', to: '2026-12-30', status: 'pending' };
test("Time off: with the company's program gone, no access to the calendar or Teams signed out, nothing is told", async () => {
  ui.config['teams.calendar.remind'] = false;   // only the meetings' reminders: this isn't one
  for (const [what, end] of [['program', (t) => t.withdraw()], ['access', (t) => { t.h.refuse = true; return t.h.api.refresh(); }], ['signed out', () => ui.commands['chirp.signOut']()]]) {
    const t = await timeOffTab(), view = ui.resolveSidebar(); await settle();
    const told = () => [view.webview.posted.filter((m) => m.type === 'state').at(-1).calendar.timeOff.map((r) => r.state), iconBadge().value];
    for (const r of [WAITS, { ...WAITS, status: 'approved' }]) { t.answers.list = () => ({ ok: true, requests: [DAY_OFF, r] }); await t.answering(true, { type: 'refresh' }); }
    await settle(150); assert.deepStrictEqual(told(), [['approved'], 1], what);
    await end(t); await settle(); assert.deepStrictEqual(told(), [[], 0], what);
    for (const p of ui.panels) p.dispose(); t.h.api.dispose(); running.splice(running.indexOf(t.h), 1);
  }
});

test('Time off: what another window reads shows in the calendar open in this one, which asks nothing', async () => {
  const { h, asked, answers, last, answering } = await timeOffTab(); answers.list = () => ({ ok: true, requests: [DAY_OFF, WAITS] }); await answering(true, { type: 'refresh' }); await settle(150);
  const other = createTimeOffNews({ dir: path.join(h.dir, 'config', 'teams', 'timeOff'), now: () => h.now, on: () => true, name: () => 'Acme HR', timers: { setInterval() {}, clearInterval() {} },
    check: async () => {}, companion: { has: async () => false }, onBadge() {}, changed() {} }), n = asked.length;
  try {
    assert.strictEqual(last('timeOff').requests.at(-1).status, 'pending'); other.took([{ ...WAITS, status: 'approved' }]); await settle(200);
    assert.deepStrictEqual([last('timeOff').requests.map((r) => [r.id, r.status]), asked.length], [[['7', 'approved'], ['8', 'approved']], n]);
  } finally { other.stop(); }
});

test('Time off: the program is asked while a request waits, and no more once Teams is switched off', async () => {
  const { h, asked, answers, answering } = await timeOffTab(); answers.list = () => ({ ok: true, requests: [DAY_OFF, WAITS] }); await answering(true, { type: 'refresh' }); const n = asked.length;
  h.now += 61 * 60000; await h.api.timeOff.news.tick(); assert.deepStrictEqual(asked.slice(n), ['kept', 'list']);
  h.api.dispose(); running.splice(running.indexOf(h), 1); h.now += 61 * 60000; await h.api.timeOff.news.tick(); assert.strictEqual(asked.length, n + 2);
});

test("Time off: the notice after Submit has Open Calendar, which shows the request's day", async () => {
  const { answering } = await timeOffTab(), buttons = []; for (const p of ui.panels) p.webview.posted.length = 0;
  ui.answerInfo = (m, items) => { buttons.push(items); return items[0]; };
  try { await answering(true, { type: 'timeOffSubmit', n: 1, request: { from: '2026-12-30', to: '2026-12-31', kind: 'Vacation', message: '', hours: null }, confirm: 'Two days.', block: null }); } finally { ui.answerInfo = null; }
  assert.deepStrictEqual([buttons, calendarPanels().at(-1).webview.posted.filter((m) => m.type === 'goTo').map((m) => m.day)], [[['Open Calendar']], ['2026-12-30']]);
  await answering(true, { type: 'timeOffSubmit', n: 2, request: { from: '2027-01-14', to: '2027-01-14', kind: 'Vacation', message: '', hours: null }, confirm: 'One day.', block: null });
  assert.strictEqual(calendarPanels().at(-1).webview.posted.filter((m) => m.type === 'goTo').length, 1, 'closed, the calendar stays where it is');
});

test("Time off: a cancelled request's notice has no button; Open Calendar pressed with the calendar switched off meanwhile opens none", async () => {
  const { answering } = await timeOffTab(), buttons = []; let press;
  ui.answerInfo = (m, items) => { buttons.push(items); return items.length ? new Promise((r) => { press = () => r(items[0]); }) : undefined; };
  try {
    await answering(true, { type: 'timeOffSubmit', n: 1, request: { from: '2026-12-30', to: '2026-12-30', kind: 'Vacation', message: '', hours: null }, confirm: 'One day.', block: null });
    await answering(true, { type: 'timeOffCancel', id: '7' }); assert.deepStrictEqual(buttons, [['Open Calendar'], []]);
    ui.setConfig('teams.calendar.show', false); await settle(); press(); await settle(40); assert.strictEqual(calendarPanels().length, 0);
  } finally { ui.answerInfo = null; delete ui.config['teams.calendar.show']; }
});
