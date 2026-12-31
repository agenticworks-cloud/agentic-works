'use strict';
// One VS Code window in the test's own process, with a stand-in for its connection to the user's others (note 225):
// what another window says, and when, is the test's. For what takes two windows there is twoWindows.js.
// A test sets its HOME, and the other folders that a window goes by, before it requires this.
const sharedTabs = require('../src/sharedTabs');
const windowLink = require('../src/windowLink');
// otherWindows.js takes the connection from windowLink.js as it is loaded: in this process it gets `link`, a stand-in's
const NO_LINK = () => { throw new Error('a window joins the others only where a test switches that on (stubs.js)'); };
let link = NO_LINK;
windowLink.createWindowLink = (o) => link(o);
// and its tabs look how things stand every few ms, for a test to wait for one look, whatever its clock says
const { createSharedTabs } = sharedTabs, TIMES = { look: 2, box: 40 };
sharedTabs.createSharedTabs = (view, o) => createSharedTabs(view, { ...o, times: { ...o.times, ...TIMES } });
// a timer that goes off as the test says so, not as time passes, with what it does; the window can clear it as any
const held = new Map(), { clearTimeout: clears } = global;
global.clearTimeout = (timer) => { held.delete(timer); clears(timer); };
const { install, flush } = require('./stubs');

const copy = (x) => JSON.parse(JSON.stringify(x));
const row = (x) => ({ kind: 'claude', title: 'Release notes', state: '', doneAt: 0, waits: '', conversations: [], item: '', blank: false, ...x });
const PAGE = { t: 'page', same: false, stamp: 'a1', html: '<p>one</p>', title: 'Release notes', icon: { file: '/ext/a b/splash.svg' }, roots: ['/ext/a b', '/icons'], folder: '/work/app',
  known: false, taken: 0, waits: [], added: 0, missed: [] };
/** What an office posts to the page of chat s1 for its box: words, and its list of the files there. */
const WORDS = (text) => ({ type: 'event', sid: 's1', ev: { kind: 'append', text } }), TABS = { type: 'tabs' };

/**
 * This window alone, its clock standing at `at` where that is given: later(ms) moves it, and waits until the tabs have
 * looked again. `state` is what its workspace had kept, and `waits` the names of the tabs on other windows' chats that
 * VS Code has brought back, each without a page until it is shown; as restored() is called, it has had its time for
 * that. The window has met the others as soon as it starts, or, with `joins`, once the promise that this gives is kept.
 * `office(pid, x)` is another that has said hello, with the chats s1 and s2, or those of `x.list`, null for one that
 * hasn't said yet: its end of the connection, whose `sent` is what it was sent, `asked` the last ask for a page of each
 * chat, and `watched` whether it is asked for signs of life; `says(o, msg)` is what that one sends, `quiet(o, yes)`
 * whether it answers, and `goes(o)` its end; `dead` says that its process has gone, then or later.
 * `opens(o, sid)` opens a chat of its, whose page comes and gets ready; `page` is the panel's stand-in, `sent()` what
 * the office was sent since, and `told()` what the page was. `pageCame(o, sid, x)` is its answer to the ask for a page:
 * PAGE, changed by `x`, under the key that such a one goes by, that of the page that was there where it is the `same`.
 * `starts(o, sid)`: the script of that page starts, and the office shows the chat in it, by the `tabs` that each page
 * has before all else (left out of what the panel's stand-in `got`).
 */
async function alone({ config, at, state, waits = [], joins, ...options } = {}) {
  const ends = [], timers = new Map(), { now } = Date, { setTimeout: sets } = global; let on = null, clock = at;
  const own = (o) => { on = o.on; return { start: async () => { await joins?.(); return ''; }, offices: () => [...ends], guests: () => [], close() { for (const o1 of ends.splice(0)) on.officeGone(o1, { dead: false }); } }; };
  const joining = (does) => (...x) => { link = own; if (at !== undefined) Date.now = () => clock; try { return does(...x); } finally { link = NO_LINK; Date.now = now; } };
  global.setTimeout = (does, ...x) => { const timer = sets(does, ...x); timers.set(timer, does); return timer; };
  let m; try { m = joining(install)(state, { config: { newTabs: 'editor', 'otherWindows.enabled': true, ...config }, ...options }); } finally { global.setTimeout = sets; }
  const { graceTimer } = m.perch; clears(graceTimer); held.set(graceTimer, timers.get(graceTimer)); for (const label of waits) m.waitingTab(label, { type: 'perch.shared' });
  await flush();
  m.changeConfig = joining(m.changeConfig);   // which can switch it off, and on again
  const restored = () => { const does = held.get(graceTimer); if (held.delete(graceTimer)) does(); };
  const { perch, ui } = m, { others } = perch, { tabs } = others, says = (o, msg) => on.officeSaid(o, copy(msg));
  if (at !== undefined) perch.now = () => clock;
  const later = async (ms = 0) => { clock += ms; await new Promise((r) => { setTimeout(r, 4 * TIMES.look); }); };
  function office(pid = 4711, x = {}) {
    const { list = [row({ sid: 's1' }), row({ sid: 's2', title: 'Fix the login page' })], ...is } = x;
    const o = { pid, version: '1.2.0', number: 1, window: 'works', how: 'desktop', same: true, sent: [], asked: new Map(), here: true, watched: false, watch(yes) { o.watched = yes; },
      send(msg) { if (!o.here) return false; o.sent.push(msg); if (msg.t === 'open') o.asked.set(msg.chat, msg); return true; }, ...is };
    ends.push(o); on.office(o); if (o.same && list) says(o, { t: 'chats', list });
    return o;
  }
  const quiet = (o, yes) => { on.officeQuiet(o, yes); };
  const goes = (o, { dead = false } = {}) => { o.here = false; if (ends.includes(o)) ends.splice(ends.indexOf(o), 1); on.officeGone(o, { dead }); };
  function pageCame(o, sid, x = {}) {
    const { page, next } = o.asked.get(sid), { html, ...rest } = PAGE, key = x.same ? page : next;
    says(o, { ...rest, ...(x.same ? {} : { html }), page: key, ...x });
    return key;
  }
  function starts(o, sid = 's1') {
    const { key, panel } = tabs.get(sid);
    panel.fire({ type: 'ready' }); says(o, { t: 'post', page: key, msg: TABS });
    panel.got.splice(panel.got.findIndex((msg) => msg.type === 'tabs'), 1);
  }
  function opens(o, sid = 's1', { ready = true, ...x } = {}) {
    others.open(o.pid, sid); const key = pageCame(o, sid, x), { panel } = tabs.get(sid);
    if (ready) starts(o, sid);
    o.sent.length = 0; panel.got.length = 0;
    return { key, page: panel, sent: () => o.sent.splice(0), told: () => panel.got.splice(0) };
  }
  /** What the log has had on the other windows since. */
  const logged = () => { const l = ui.traces.filter((x) => x.includes('other windows: ')).map((x) => x.slice(x.indexOf('other windows: ') + 15)); ui.traces.length = 0; return l; };
  return { m, perch, ui, others, tabs, on, restored, office, says, quiet, goes, later, pageCame, starts, opens, logged };
}

module.exports = { alone, row, PAGE, WORDS, TABS, TIMES };
