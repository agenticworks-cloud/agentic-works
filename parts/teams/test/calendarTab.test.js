'use strict';
// The Calendar tab's host side (note 313, "The Calendar tab"): createCalendarTab with a fake read and fake timers, and
// its wiring in the extension against a fake vscode and a small fake Graph. Made-up meetings; the machine's zone.
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { install, memento, secrets } = require('./vscodeStub');
const { ui, vscode } = install();
const { createCalendarTab, VIEW_TYPE } = require('../src/calendarTab');
const ext = require('../src/extension');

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
  const reads = [], opened = [], joined = [], timers = fakeTimers();
  const h = { reads, opened, joined, timers, signedIn: o.signedIn !== false, answer: o.answer || (() => [full()]) };
  h.tab = createCalendarTab({
    vscode, context: { extensionUri: { fsPath: path.join(__dirname, '..') } },
    read: async (from, to) => { reads.push([from.getTime(), to.getTime()]); return h.answer(from, to); },
    openMeeting: async (id) => { opened.push(id); }, joinMeeting: async (id) => { joined.push(id); },
    now: () => NOW, signedIn: () => h.signedIn, timers,
  });
  made.push(h.tab);
  return h;
}
const show = async (panel, view, start) => { panel.webview._receive({ type: 'show', view, start }); await settle(); };

test.afterEach(() => { for (const p of ui.panels) p.dispose(); for (const t of made.splice(0)) t.dispose(); for (const h of running.splice(0)) h.api.dispose(); });

test('open twice gives one panel; Week ↗ reveals it', async () => {
  const { tab } = tabWith();
  tab.open();
  const [panel] = calendarPanels();
  assert.deepStrictEqual([panel.viewType, panel.title], ['chirp.calendar', 'Calendar']);
  assert.deepStrictEqual([panel.options.enableScripts, panel.options.retainContextWhenHidden], [true, true]);
  assert.match(panel.webview.html, /Content-Security-Policy[^>]*script-src 'nonce-[^']+'/);
  assert.match(panel.webview.html, /calendar\.js/); assert.match(panel.webview.html, /calendar\.css/); assert.match(panel.webview.html, /bell\.js[^]*calendar\.js/);
  tab.open();
  assert.strictEqual(calendarPanels().length, 1, 'one Calendar tab');
  assert.strictEqual(panel.revealed, 1, 'the second open brings it forward');
  panel.dispose();
  tab.open();
  assert.strictEqual(calendarPanels().length, 1, 'closed, a new one');
  // through the host: the sidebar's Week ↗ and Teams: Open Calendar
  host(); const view = ui.resolveSidebar(); await settle();
  for (const p of ui.panels) p.dispose();
  view.webview._receive({ type: 'openCalendar' }); await settle();
  assert.strictEqual(calendarPanels().length, 1, 'Week ↗ opens it');
  await ui.commands['chirp.openCalendar'](); await settle();
  assert.deepStrictEqual([calendarPanels().length, calendarPanels()[0].revealed], [1, 1], 'Teams: Open Calendar brings it forward');
  view.webview._receive({ type: 'openCalendar' }); await settle();
  assert.deepStrictEqual([calendarPanels().length, calendarPanels()[0].revealed], [1, 2], 'and so does Week ↗ again');
});

test('show reads its range: a week Mon–Sun, a month its Sunday-started weeks', async () => {
  const h = tabWith(); h.tab.open(); const [panel] = calendarPanels();
  panel.webview._receive({ type: 'ready' }); await settle();
  assert.deepStrictEqual(h.reads, [], 'ready alone reads nothing: the page says what it shows');
  await show(panel, 'week', '2026-12-14');
  assert.deepStrictEqual(h.reads.at(-1), [local(14).getTime(), local(21).getTime()], 'Monday to the next Monday');
  assert.deepStrictEqual(lastMeetings(panel), { type: 'meetings', view: 'week', start: '2026-12-14', now: NOW, error: null, signedIn: true,
    meetings: [{ id: 'okr', title: 'OKR weekly review', start: local(17, 10).getTime(), end: local(17, 10, 30).getTime(), allDay: false, day: null,
      place: 'Room 4B', online: true, organizer: 'Bo Example', response: 'accepted', joinable: true, bell: null }] }, 'no joinUrl or webLink: the host keeps them');
  await show(panel, 'week', '2026-12-20');
  assert.deepStrictEqual(h.reads.at(-1), [local(14).getTime(), local(21).getTime()], "a Sunday's week is the Monday before");
  await show(panel, 'month', '2026-12-01');
  assert.deepStrictEqual(h.reads.at(-1), [local(29, 0, 0, 10).getTime(), local(3, 0, 0, 0, 2027).getTime()], 'Sun Nov 29 to the Sunday after Sat Jan 2');
  await show(panel, 'month', '2026-02-01');
  assert.deepStrictEqual(h.reads.at(-1), [local(1, 0, 0, 1).getTime(), local(1, 0, 0, 2).getTime()], 'February 2026 is four whole weeks');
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
  u.tab.restore(back, { view: 'month', start: '2026-12-01' });
  await show(back, 'month', '2026-12-01');
  assert.deepStrictEqual(u.reads, []);
  assert.deepStrictEqual([lastMeetings(back).signedIn, lastMeetings(back).meetings], [false, []]);
  u.signedIn = true; await u.tab.refresh();
  assert.deepStrictEqual([u.reads.length, lastMeetings(back).signedIn], [1, true], 'signed in again: it reads');
  const twice = vscode.window.createWebviewPanel(VIEW_TYPE, 'Calendar', 1, {});
  u.tab.restore(twice, { view: 'week', start: '2026-12-14' });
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
  assert.deepStrictEqual([lastMeetings(restored).signedIn, lastMeetings(restored).meetings], [false, []]);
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

test("a meeting in the tab's week, not today, opens and joins as a sidebar row's does", async () => {
  host(); ui.resolveSidebar(); await settle();
  await ui.commands['chirp.openCalendar']();
  const [panel] = calendarPanels();
  await show(panel, 'week', '2026-12-14');
  ui.opened.length = 0;
  panel.webview._receive({ type: 'joinMeeting', id: 'sat' }); await settle();
  panel.webview._receive({ type: 'openMeeting', id: 'sat' }); await settle();
  assert.deepStrictEqual(ui.opened, [JOIN, 'https://outlook.office365.com/owa/?itemid=sat'], 'its join link; no meeting chat found: Outlook on the web');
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
  await show(panel, 'week', '2026-12-14');
  assert.strictEqual(h.api.calendar.now(), 'noAccess');
  const weekReads = () => calReads(h).filter((c) => c.path.includes('startDateTime=' + local(14).toISOString())).length;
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
    calls.push({ method: init.method, path: p });
    if (p === '/me') return ok(ME);
    if (p.startsWith('/me/calendarView?')) {
      if (h.refuse) return new Response('{}', { status: 403 });
      const q = new URLSearchParams(u.search), from = Date.parse(q.get('startDateTime')), to = Date.parse(q.get('endDateTime'));
      return ok({ value: EVENTS.filter((ev) => Date.parse(ev.start.dateTime + 'Z') < to && Date.parse(ev.end.dateTime + 'Z') > from) });
    }
    if (p.startsWith('/me/chats') || p === '/me/joinedTeams') return ok({ value: [] });
    return new Response('{}', { status: 404 });
  };
  fetch.calls = calls;
  return fetch;
}
const running = [];
const calReads = (h) => h.fetch.calls.filter((c) => c.path.startsWith('/me/calendarView?'));
/** o.accessToken: the token file's token ('a', which lists no scopes, counts as holding the calendar). */
function host(o = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chirp-cal-'));
  const tokenFile = path.join(dir, 'token.json');
  const writeToken = (t) => fs.writeFileSync(tokenFile, JSON.stringify({ access_token: t, refresh_token: 'r', client_id: 'c', tenant_id: 'tid', expires_at: Date.now() / 1000 + 3600 }));
  writeToken(o.accessToken || 'a');
  Object.assign(ui.config, { 'teams.signIn.method': 'auto', 'teams.signIn.tokenFile': tokenFile, 'teams.agentFiles': true, 'teams.signIn.clientId': '', 'teams.signIn.tenant': '' });
  ui.focused = true;
  const h = { refuse: false, writeToken };
  const fetch = graph(h), timers = fakeTimers();
  const context = { extensionUri: { fsPath: path.join(__dirname, '..') }, globalState: memento(), workspaceState: memento(), subscriptions: [] };
  const api = ext.activate(context, { fetch, cacheDir: path.join(dir, 'cache'), downloadsDir: path.join(dir, 'Downloads'), tempDir: path.join(dir, 'tmp'),
    watchFile: () => {}, unwatchFile: () => {}, secrets: secrets(), sleep: async () => {}, clientId: 'cid', configDir: path.join(dir, 'config'),
    now: () => NOW, setTimeout: timers.set, clearTimeout: timers.clear });
  Object.assign(h, { api, fetch, timers });
  running.push(h);
  return h;
}
