'use strict';
// The side bar's Sessions list keeps up by itself (note 211, `sessions`): a chat is in it once its agent has a record of
// it, a tab that closes leaves a plain row, a name shows there wherever it was given, and what he does in the list
// meanwhile is not lost. The window and the page of its side bar are the real ones, in this process (aloneWindow.js,
// shownPage.js). No model calls: the agents and their records are fakes.
// a run that stops before it prints 'SESSIONS LIST OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { shortTmp } = require('./shortTmp');
// a HOME of its own before anything is required, no folder of a developer's, and never the real windows' sockets
process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-sessions-list-'));
for (const k of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'AGENTIC_WORKS_USAGE_DIR', 'AGENTIC_WORKS_LIMITS_DIR', 'AWS_PROFILE', 'AWS_REGION']) delete process.env[k];
const SOCKETS = shortTmp('aw-sl-');
process.env.AW_WINDOWS_DIR = path.join(SOCKETS, 'w');
process.on('exit', () => fs.rmSync(SOCKETS, { recursive: true, force: true }));
const { alone, row } = require('./aloneWindow');
const { shown } = require('./shownPage');
const { fakeView, flush, created, knobs } = require('./stubs');

const same = assert.deepStrictEqual;

const ends = [];   // what ends the windows and the pages of a check: one left open would keep this process running
/** One check, by its name, which a failure is told with. */
async function check(name, run) {
  try { await run(); } catch (e) { throw Object.assign(e, { check: name }); } finally {
    for (const end of ends.splice(0)) end();
    for (const k of ['keepDone', 'noSession']) delete knobs[k];
  }
}
/** Waits for what `is` says, where settled() would wait for a reading that the check holds back. */
async function until(is) {
  for (let i = 0; i < 400; i++) { if (is()) return; await new Promise((r) => { setTimeout(r, 5); }); }
  throw new Error(`it never came: ${is}`);
}
/** A /clear sent in the box: a turn of its own, in which Claude Code goes on in another conversation. */
const clears = (agent, id) => { agent.emit({ kind: 'busy', busy: true }); agent.cleared(id); agent.emit({ kind: 'busy', busy: false }); };
/** A promise, and what keeps it. */
const held = () => { let go; const wait = new Promise((r) => { go = r; }); return { wait, go }; };
/** What an agent says first as it begins to answer: Claude Code's alone says it as such. */
const RESPONDS = { kind: 'responded', at: Date.now() }, THINKS = { kind: 'thinking', text: 'The tests first.' }, LOOKS = { kind: 'tool_use', id: 'c1', name: 'shell', input: { command: 'ls' } }, SAYS = { kind: 'text', text: 'There are three.' };

const HOUR = 60 * 60 * 1000, AT = Date.now(), EMPTY = 'No past sessions in this folder.';
/** A session of this folder, as its agent's records have it: last written to so many hours ago. */
const past = (id, title, hours, x) => ({ kind: 'claude', id, title, updatedAt: AT - hours * HOUR, ...x });
const PAST = [past('t1', 'Release notes', 3.5), past('t2', 'Tidy the tests', 60, { kind: 'codex' }), past('t3', 'Look at the logs', 100)];
/** One as the window tells the page of it, and those of PAST so. */
const told = (id, title, when, x) => ({ key: `claude:${id}`, kind: 'claude', title, when, open: false, file: '', size: '', ...x });
const [T1, T2, T3] = [told('t1', 'Release notes', '3h'), told('t2', 'Tidy the tests', '2d', { key: 'codex:t2', kind: 'codex' }), told('t3', 'Look at the logs', '4d')];

/**
 * A window on a folder with these past sessions, and its side bar:
 * - list(): what shows of the list from its top, a session as [its name, what its row says at the end], any other line
 *   by its words; count(): the words of its tab; rowNamed(title): a session's row; tab(name): another list, or this;
 * - settled(): a promise, kept once nothing is on its way, a reading put off for a moment included;
 * - reads(): how often the records were read since it was last asked;
 * - writes(id, title): the program of a session writes its record, from then on the newest;
 * - begins({ kind, text, title, ...o }): a new tab, opened with `o`, and its first turn under way: { s, agent, id }. Its
 *   record is there, named by that message or by `title`, unless this is '';
 * - anew(): ↻ leaves the list as it is, in all that it says;
 * - finds(words): he types them in the search;
 * - tells(rows, x): the page alone, told of these sessions (`told`).
 */
async function sideBar(sessions = [], options) {
  const a = await alone({ past: { sessions }, ...options }), { m, perch } = a, { store } = m;
  const v = fakeView(), page = shown({ webview: v.view.webview, fire: (msg) => v.fire(msg), onDidDispose: (end) => { ends.push(end); } }), { $, $$ } = page;
  ends.push(() => perch.dispose());
  m.registered['perch.main'].resolveWebviewView(v.view);
  const soon = () => !!perch.timers && !!(perch.sessionsSoon || perch.reposSoon);
  async function settled() {
    for (let more = true; more;) { more = soon(); await page.settled(); await m.listed(); await page.settled(); more = more || soon(); }
  }
  await settled();
  const line = (n) => (n.matches('.row') ? [n.querySelector('.t').textContent, n.querySelector('.w').textContent] : n.matches('.win') ? n.firstChild.textContent : n.textContent);
  const list = () => [...$('#past .rows').children].filter((n) => !n.hidden).map(line), count = () => $('#past .etab').title;
  let seen = store.lists.length; const reads = () => { const n = store.lists.length - seen; seen = store.lists.length; return n; };
  const writes = (id, title, x) => { store.sessions = [past(id, title, 0, { updatedAt: Date.now(), ...x }), ...store.sessions.filter((r) => r.id !== id)]; };
  async function begins({ kind = 'claude', text = 'Tidy the tests', title = text, ...o } = {}) {
    const s = perch.addSession(kind, o); s.send(`hold ${text}`); await flush();
    const agent = created.at(-1), id = agent.session; if (title) writes(id, title, { kind });
    return { s, agent, id };
  }
  async function anew() { const now = $('#past .rows').innerHTML; v.fire({ type: 'pastRefresh' }); await settled(); same([$('#past .rows').innerHTML, reads() > 0], [now, true]); }
  const tells = async (rows, x) => { v.view.webview.postMessage({ type: 'sessions', sessions: rows, waits: {}, failed: [], ...x }); await page.settled(); };
  const rowNamed = (title) => $$('#past .row').find((r) => r.querySelector('.t').textContent === title), tab = (name) => $$('#past .etab').find((b) => b.textContent.startsWith(name)).click();
  const finds = (words) => { const box = $('#past input'); box.focus(); box.value = words; box.dispatchEvent(new (box.ownerDocument.defaultView.Event)('input')); return box; };
  return { ...a, v, $, $$, page, settled, list, count, reads, writes, begins, anew, finds, tells, rowNamed, tab };
}

// ---- a chat's own record

async function aNewChat() {
  for (const [kind, first] of [['claude', RESPONDS], ['codex', THINKS], ['codex', LOOKS], ['codex', SAYS]]) {
    await check(`a new chat is in it as its first answer begins (${kind}, ${first.kind})`, async () => {
      const { perch, list, count, reads, begins, settled, anew, rowNamed } = await sideBar(), { s, agent } = await begins({ kind }); await settled(); same([list(), count(), reads()], [[EMPTY], '0 sessions', 0]);
      agent.emit(first); await settled(); same([list(), count(), reads(), s.busy], [[['Tidy the tests', 'open · now']], '1 session', 1, true]); await anew();
      agent.finish(); await settled(); reads(); s.send('and the docs'); await settled(); same(reads(), 0, 'one that it has is not looked for again');
      // and it is there to go back to, as any other
      perch.closeSession(s.id); await settled(); same(list(), [['Tidy the tests', 'now']]); rowNamed('Tidy the tests').click(); await settled(); same(list(), [['Tidy the tests', 'open · now']]);
    });
  }

  await check('also where its first turn is stopped, or fails', async () => {
    const { list, begins, settled } = await sideBar(), stop = ({ s }) => s.interrupt();
    for (const [text, kind, over] of [['One stopped', 'claude', stop], ['One of Codex stopped', 'codex', stop], ['One that fails', 'claude', ({ agent }) => agent.refuse(null, 'API Error: 500')]]) {
      over(await begins({ kind, text })); await settled(); same(list()[0], [text, 'open · now']);
    }
  });

  // Claude Code goes on in another conversation, which has no record before the next message
  await check('after /clear, the new conversation has a row of its own', async () => {
    const { list, reads, writes, begins, settled } = await sideBar(), { s, agent } = await begins(); agent.finish(); await settled();
    clears(agent, 'second'); await settled(); same(list(), [['Tidy the tests', 'now']], "the one before is no tab's now"); reads();
    s.send('hold start over'); await settled(); same(reads(), 0, 'not as a turn begins');
    writes('second', 'start over'); agent.finish(); await settled(); same([list(), reads()], [[['start over', 'open · now'], ['Tidy the tests', 'now']], 1]);
  });

  // the list is this folder's: of another it has at most Claude Code's chats in a worktree of the same repository
  await check('one that never comes into it is looked for ever more seldom, and the next in that tab from the start', async () => {
    const { list, reads, writes, begins, settled } = await sideBar(), { agent } = await begins({ dir: '/elsewhere', title: '' }), at = [];
    for (let i = 1; i <= 17; i++) { agent.emit(RESPONDS); await settled(); if (reads()) at.push(i); } same(at, [1, 2, 4, 8, 16]);
    clears(agent, 'second'); await settled(); same(reads(), 1);
    writes('second', 'in a worktree'); agent.emit(RESPONDS); await settled(); same(list(), [['in a worktree', 'open · now']]);
  });

  await check('of two such, each by its own count', async () => {
    const { reads, begins, settled } = await sideBar(), two = [], at = []; for (const text of ['One', 'Another']) two.push(await begins({ dir: '/elsewhere', text, title: '' }));
    for (let i = 1; i <= 5; i++) { for (const { agent } of two) agent.emit(RESPONDS); await settled(); if (reads()) at.push(i); } same(at, [1, 2, 4]);
  });
}

async function aTabThatCloses() {
  // Claude Code writes the record again as it ends: its time is now, and a chat with no name has its last message's
  await check('its row is a plain one at once, and has its last once its program is gone', async () => {
    const { wait, go } = held(); knobs.keepDone = wait;
    const { perch, list, writes, settled, anew } = await sideBar([PAST[0]]), s = perch.addSession('claude', { resume: 't1' }); s.send('and the docs'); await settled(); same(list(), [['Release notes', 'open · 3h']]);
    perch.closeSession(s.id); await settled(); same(list(), [['Release notes', '3h']]); writes('t1', 'and the docs'); go(); await settled(); same(list(), [['and the docs', 'now']]); await anew();
  });

  // with nothing said to that one yet the tab has no conversation there: it is found by the one before
  await check('also where it has gone over to the other agent', async () => {
    const { perch, list, settled } = await sideBar([PAST[0]]), s = perch.addSession('claude', { resume: 't1' }); same([s.switchVendor('codex', {}), s.agentSessionId], [true, null]);
    perch.sendSessions(); await settled(); same(list(), [['Release notes', 'open · 3h']]); perch.closeSession(s.id); await settled(); same(list(), [['Release notes', '3h']]);
  });

  await check('with nothing said in it, or no answer begun, it is no matter for the list', async () => {
    const { perch, reads, begins, settled } = await sideBar(PAST), s = perch.addSession('claude', {}); reads(); await settled(); perch.closeSession(s.id); await settled(); same(reads(), 0);
    knobs.noSession = true; const { s: silent, agent } = await begins({ title: '' }); agent.finish(); await settled(); perch.closeSession(silent.id); await settled(); same(reads(), 0);
  });

  await check('several at once are one reading', async () => {
    const { perch, list, reads, settled } = await sideBar(PAST), all = PAST.map(({ kind, id }) => perch.addSession(kind, { resume: id })); await settled(); same([list().map((r) => r[1]), reads()], [['open · 3h', 'open · 2d', 'open · 4d'], 1]);
    for (const s of all) perch.closeSession(s.id); await settled(); same([list().map((r) => r[1]), reads()], [['3h', '2d', '4d'], 1]);
  });
}

async function itsName() {
  await check('a name given in the tab, where its process takes it', async () => {
    const { perch, list, writes, begins, settled } = await sideBar(), { s, agent, id } = await begins(); agent.finish(); await settled();
    agent.rename = async (title) => { writes(id, title); return true; }; await perch.setTitle(s, 'Notes of 1.2'); await settled(); same(list(), [['Notes of 1.2', 'open · now']]);
  });

  await check('a name given in the tab, and given to its record again', async () => {
    const { perch, list, writes, begins, settled, anew } = await sideBar(), { s, agent, id } = await begins(); agent.finish(); await settled();
    await perch.setTitle(s, 'Notes of 1.2'); await settled(); same(list(), [['Notes of 1.2', 'open · now']]); await anew();
    // the record has lost it, as it does in a long chat, and the list was read since
    writes(id, 'and the docs'); perch.sendPast(); await settled(); same(list(), [['and the docs', 'open · now']]); s.send('and the docs'); await settled(); same(list(), [['Notes of 1.2', 'open · now']]);
  });

  // its process takes the name as the first turn ends, and may take a while to
  await check('a name from before the first message is the only one it ever has there', async () => {
    const { v, perch, list, writes, begins, settled } = await sideBar(), { agent, id } = await begins({ name: 'Release notes', text: 'what is new?' }), { wait, go } = held(); agent.rename = () => wait;
    agent.finish(); await settled(); same(list(), [['Release notes', 'open · now']]); writes(id, 'Release notes', { named: true }); go(true); await settled();
    same([list(), [...new Set(v.got.filter((x) => x.type === 'sessions').flatMap((x) => x.sessions.map((r) => r.title)))]], [[['Release notes', 'open · now']], ['Release notes']]);
    await begins({ name: 'Notes of 1.2', text: 'and the docs?' }); perch.sendSessions(); await settled(); same(list()[0], ['Notes of 1.2', 'open · now'], 'also where the list is read as that turn goes on');
  });

  await check('of two names given one after the other, the later one is there while its process still takes them', async () => {
    const { perch, list, writes, begins, settled } = await sideBar(), { s, agent, id } = await begins(), takes = []; agent.finish(); await settled();
    agent.rename = (title) => new Promise((r) => { takes.push(() => { writes(id, title); r(true); }); }); const names = ['Notes', 'Notes of 1.2'].map((name) => perch.setTitle(s, name)); await until(() => takes.length === 2);
    for (const [i, take] of takes.entries()) { take(); await names[i]; await settled(); same(list(), [['Notes of 1.2', 'open · now']]); }
  });

  await check('a name that Claude Code gives the conversation', async () => {
    const { list, writes, begins, settled } = await sideBar(), { s, agent, id } = await begins(); agent.finish(); await settled();
    writes(id, 'Tests, tidied'); s.send('and the docs'); await settled(); same([list(), s.title], [[['Tests, tidied', 'open · now']], 'Tests, tidied']);
  });
}

// ---- what is done elsewhere, and in the list itself

async function otherWays() {
  await check("a session opened, renamed and deleted in VS Code's own box", async () => {
    const { m: { ui }, perch, list, settled } = await sideBar(PAST), box = () => perch.pickSession(), is = (id) => (x) => x.past?.id === id;
    ui.inputs.push('Notes of 1.2'); await (await box()).press(is('t1'), 0); await settled(); same(list()[0], ['Notes of 1.2', '3h']);
    (await box()).choose(is('t1')); await settled(); same(list()[0], ['Notes of 1.2', 'open · 3h']);
    ui.answers.push('Delete'); await (await box()).press(is('t3'), 1); await settled(); same(list().map((r) => r[0]), ['Notes of 1.2', 'Tidy the tests']);
  });

  await check("one that an item's own list opens, and one that comes with no click here", async () => {
    const { perch, list, settled } = await sideBar(PAST); perch.sessionTab('claude', 't3', {}); await settled(); same(list()[2], ['Look at the logs', 'open · 4d']);
    perch.addSession('codex', { resume: 't2', quiet: true }); await settled(); same(list()[1], ['Tidy the tests', 'open · 2d']);
  });

  await check('what he does in the list itself is read once', async () => {
    const { v, m: { ui }, list, reads, settled } = await sideBar(PAST); ui.inputs.push('The logs');
    for (const [msg, row] of [
      [{ type: 'openPast', key: 'claude:t1' }, ['Release notes', 'open · 3h']], [{ type: 'forkPast', key: 'claude:t1', title: 'A copy' }, ['A copy', 'open · now']],
      [{ type: 'renamePast', key: 'claude:t3' }, ['The logs', '4d']],
    ]) { v.fire(msg); await settled(); same([list().filter((r) => r[0] === row[0]), reads()], [[row], 1], msg.type); }
  });

  // the group of a window on the same desktop has no chat at rest that is in the list (note 225): one that began there
  // after this was read would stay in it
  await check('a chat that began in another window on this desktop is in it as its turn ends', async () => {
    const { office, says, list, reads, writes, settled, anew } = await sideBar([PAST[0]]), o = office(11, { list: [] }), OLD = ['Release notes', '3h'], ITS = ['Tidy the tests', 'open in works (desktop)'], HEAD = 'works (desktop) · 1 chat';
    const shows = async (x) => { says(o, { t: 'chats', list: [row({ sid: 'a1', title: 'Tidy the tests', conversations: ['claude:n1'], ...x })] }); await settled(); return [list(), reads()]; };
    same(await shows({ state: 'working' }), [[HEAD, OLD], 0]); setTimeout(() => { writes('n1', 'Tidy the tests'); }, 150);   // its record is written a moment later
    same(await shows({ state: 'done', doneAt: AT }), [[ITS, OLD], 1]); await anew();
    same(await shows({ state: 'working', doneAt: AT }), [[HEAD, ITS, OLD], 0]); same(await shows({ state: 'done', doneAt: AT }), [[ITS, OLD], 0], 'one that it has is not looked for again');
  });

  await check('one that never comes into it, as of another folder, is looked for ever more seldom, each by its own count', async () => {
    const { office, says, list, reads, settled } = await sideBar([PAST[0]]), o = office(11, { list: [] }), at = [], one = (sid, doneAt) => row({ sid, state: 'done', doneAt, conversations: [`claude:${sid}`] });
    for (let i = 1; i <= 17; i++) { says(o, { t: 'chats', list: [one('a1', AT - i)] }); await settled(); if (reads()) at.push(i); } same([at, list()[0]], [[1, 2, 4, 8, 16], 'works (desktop) · 1 chat']);
    says(o, { t: 'chats', list: [one('a1', AT), one('a2', AT)] }); await settled(); same(reads(), 1);
  });

  await check('none of a window in a browser, which has all its chats in its group', async () => {
    const { office, list, reads, settled } = await sideBar([PAST[0]]); reads(); office(11, { how: 'browser', list: [row({ sid: 'a1', state: 'done', doneAt: AT, conversations: ['claude:n1'] })] });
    await settled(); same([list()[0], reads()], ['works (browser) · 1 chat', 0]);
  });
}

// ---- when the records are read, and what comes of it

async function theReadings() {
  await check('a side bar that is hidden reads nothing, and has all when it is shown', async () => {
    const { v, m: { store }, perch, list, reads, begins, settled } = await sideBar(), shows = (yes) => { v.view.visible = yes; v.reveal(); };
    shows(false); const { s, agent } = await begins(); agent.finish(); await settled(); same([list(), reads()], [[EMPTY], 0]); shows(true); await settled(); same([list(), reads()], [[['Tidy the tests', 'open · now']], 1]);
    // hidden while they are read: what comes of it is not told
    const { wait, go } = held(); store.holdList = wait; v.got.length = 0; perch.closeSession(s.id); await until(() => reads()); shows(false); store.holdList = null; go(); await settled(); same(v.got.filter((x) => x.type === 'sessions'), []);
  });

  await check('nor does one whose page is not there yet, or a window that closes', async () => {
    const { m, perch } = await alone({ past: { sessions: PAST } }), v = fakeView(), { store } = m; ends.push(() => perch.dispose()); const opens = async (kind, id) => { const s = perch.addSession(kind, { resume: id }); await m.listed(); return s; };
    await opens('claude', 't1'); m.registered['perch.main'].resolveWebviewView(v.view); await opens('codex', 't2'); same(store.lists.length, 0);
    v.fire({ type: 'ready' }); await m.listed(); const s = await opens('claude', 't3'), was = store.lists.length; perch.closeSession(s.id); perch.dispose(); await new Promise((r) => { setTimeout(r, 80); }); same(store.lists.length, was);
  });

  // the whole list waits for a live chat's MCP servers, up to a second and a half
  await check('a whole list on its way has the sessions as they are when it comes', async () => {
    const { v, perch, list, settled } = await sideBar(PAST), other = perch.addSession('claude', { resume: 't3' }), s = perch.addSession('claude', { resume: 't1' }); s.send('and the docs'); await settled();
    const agent = created.at(-1); let go; agent.mcpStatus = () => new Promise((r) => { go = r; }); v.got.length = 0; v.fire({ type: 'pastRefresh' }); await until(() => go);
    perch.closeSession(other.id); const came = () => v.got.map((x) => x.type).filter((x) => x === 'past' || x === 'sessions'); await until(() => came().length); go([]); await settled();
    same([came(), list()], [['sessions', 'past'], [['Release notes', 'open · 3h'], ['Tidy the tests', '2d'], ['Look at the logs', '4d']]]);
  });

  await check('a whole list waits for them, and what is asked for meanwhile is read after it', async () => {
    const { m: { store }, perch, page, list, reads, settled } = await sideBar([PAST[0]]), { wait, go } = held(), due = [], named = (title) => { store.sessions = [past('t1', title, 0)]; };
    store.holdList = wait; const whole = perch.sendPast(); await until(() => reads()); perch.later = (ms, what) => { due.push(what); }; perch.sendSessions(); delete perch.later;
    await new Promise((r) => { setTimeout(r, 30); });   // all else that it has is there by then
    store.holdList = null; named('Notes'); go(); await whole; await page.settled(); same(list(), [['Notes', 'now']]);
    named('Notes of 1.2'); same(due.length, 1); due[0](); await settled(); same(list(), [['Notes of 1.2', 'now']]);
  });

  // Claude Code writes the record of a turn up to some 15 ms after it has ended
  await check('they are read a moment after the last of several asks', async () => {
    const { m: { store }, perch, reads, settled } = await sideBar(PAST), due = []; perch.later = (ms, what) => { due.push([ms, what]); }; perch.sendSessions(); perch.sendSessions(); same(due.map(([ms]) => ms), [50, 50]);
    due[0][1](); await flush(); same(reads(), 0); due[1][1](); await settled(); same([reads(), store.lists.at(-1)], [1, { dir: process.cwd(), limit: 200 }]);
  });

  // Claude Code writes what was said only a tenth of a second later
  await check('a new chat is there also where its answer begins before its record is written, whatever is read meanwhile', async () => {
    for (const meanwhile of [() => {}, (perch) => perch.sendPast(), (perch) => { perch.sendSessions(); perch.sendPast(); }]) {
      const { perch, list, writes, begins, settled } = await sideBar(), { agent, id } = await begins({ title: '' });
      agent.emit(RESPONDS); setTimeout(() => { writes(id, 'Tidy the tests'); }, 150); meanwhile(perch); await settled(); same(list(), [['Tidy the tests', 'open · now']]);
    }
  });

  await check('of two readings, the later one counts, whichever ends first', async () => {
    for (const [first, then] of [['tellSessions', 'tellSessions'], ['sendPast', 'tellSessions'], ['tellSessions', 'sendPast'], ['sendPast', 'sendPast']]) {
      const { v, m: { store }, perch, page, list } = await sideBar([PAST[0]]), { wait, go } = held(), was = store.sessions, now = [past('t1', 'Notes of 1.2', 0), PAST[2]];
      v.got.length = 0; store.holdList = wait; const slow = perch[first](); store.holdList = null; store.sessions = now; await perch[then](); await page.settled(); const rows = [['Notes of 1.2', 'now'], ['Look at the logs', '4d']]; same(list(), rows);
      store.sessions = was; go(); await flush(); store.sessions = now; await slow; await page.settled(); same(list(), rows, `${first}, then ${then}`);
      // and what the window knows of them is the later one's too: a click opens what the row says
      same([...perch.pastByKey.keys()], ['claude:t1', 'claude:t3']);
      same(v.got.filter((x) => x.type === 'past').length, [first, then].includes('sendPast') ? 1 : 0, 'of two whole lists the later one alone is told');
    }
  });

  await check('where they could not be read it says so, until they can be', async () => {
    const { m: { store }, perch, list, settled } = await sideBar([PAST[0]]), again = async (x) => { Object.assign(store, { failed: [], failList: '' }, x); perch.sendSessions(); await settled(); return list(); };
    same([await again({ sessions: [], failed: ['codex'] }), await again({ failList: 'no such folder' }), await again({ sessions: [PAST[0]] })],
      [['The sessions of Codex could not be read.'], ['The sessions of Claude Code and Codex could not be read.'], [['Release notes', '3h']]]);
  });

  // what waits is told by a message of its own too, as it changes from what the page was told last (sendWaits)
  await check('a chat that waits for an account says so, and no more once it is over', async () => {
    const { v, perch, page, list, settled } = await sideBar([PAST[0]]), s = perch.addSession('claude', { resume: 't1' }), told = async () => { v.got.length = 0; perch.sendTabs(); await page.settled(); return v.got.filter((x) => x.type === 'waits').length; };
    s.onward.view = () => ({ text: 'waits for Work' }); await settled(); same([list(), await told()], [[['Release notes', 'open · waits for Work']], 0]); s.onward.view = () => null; same([await told(), list()], [1, [['Release notes', 'open · 3h']]]);
  });
}

// ---- drawn in what stands (src/webview.js)

/** The page lays its list out, five rows of 20 px in sight, as jsdom doesn't: rows(), and the list's box scrolled to `at`. */
function laidOut($, at) {
  const box = $('#past .rows'), { HTMLElement } = box.ownerDocument.defaultView; let top = at;
  Object.defineProperty(box, 'scrollTop', { configurable: true, get: () => top, set: (x) => { top = x; } });
  HTMLElement.prototype.getBoundingClientRect = function () {
    if (this === box) return { top: 100, bottom: 200 }; if (this.hidden) return { top: 0, bottom: 0 };
    const y = 100 + 20 * [...box.children].filter((n) => !n.hidden).indexOf(this) - top; return { top: y, bottom: y + 20 };
  };
  return box;
}

async function inItsPage() {
  await check('a row that stays is the same one, and is moved only where the order has changed', async () => {
    const { $, $$, tells, list, rowNamed } = await sideBar(PAST), rows = () => $$('#past .rows > .row'), was = rows(), box = $('#past .rows'), at = (all) => all.map((n) => was.indexOf(n)), put = [], T4 = told('t4', 'Fix the login page', 'now');
    new (box.ownerDocument.defaultView.MutationObserver)((all) => { put.push(...all.flatMap((x) => [...x.addedNodes])); }).observe(box, { childList: true }); const moved = () => at(put.splice(0));
    await tells([{ ...T1, title: 'Notes of 1.2', open: true }, T2, T3]); same([list()[0], at(rows()), moved()], [['Notes of 1.2', 'open · 3h'], [0, 1, 2], []], 'none is taken out and put back: a click on its way is not lost');
    await tells([{ ...T3, when: 'now' }, T1, T2]); same([at(rows()), moved()], [[2, 0, 1], [2]]);
    await tells([T4, T3, T2]); same([list().map((r) => r[0]), at(rows()), moved()], [['Fix the login page', 'Look at the logs', 'Tidy the tests'], [-1, 2, 1], [-1]], 'one comes, one goes');
    await tells([T4, T1, T3, T2]); rowNamed('Look at the logs').querySelector('.rename').focus(); moved(); await tells([T3, T4, T1, T2]);
    same([list().map((r) => r[0]), at(rows()), moved()], [['Look at the logs', 'Fix the login page', 'Release notes', 'Tidy the tests'], [2, -1, -1, 1], [-1, -1]], 'the one with the keyboard stays, and those above it go past it, each once');
  });

  await check('what is typed in the search stays, and finds the new ones too', async () => {
    const { $, page, tells, list, finds } = await sideBar(PAST), box = finds('log'); box.setSelectionRange(1, 2); same(list(), [['Look at the logs', '4d']]);
    await tells([told('t4', 'The login page', 'now'), told('t5', 'Fix the cases', 'now'), { ...T1, title: 'Blog post' }, T2, T3]); await page.settled(); same(list(), [['The login page', 'now'], ['Blog post', '3h'], ['Look at the logs', '4d']]);
    same([$('#past input') === box, box.ownerDocument.activeElement === box, box.value, box.selectionStart, box.selectionEnd], [true, true, 'log', 1, 2]);
  });

  await check('it stays where he has scrolled to', async () => {
    const all = Array.from({ length: 12 }, (_, i) => told(`r${i}`, `Session ${i}`, `${i + 1}d`)), NEW = told('t4', 'Fix the login page', 'now');
    for (const [what, at, rows, then, words] of [
      ['a new one on top', 60, [NEW, ...all], 80], ['at the very top, it shows', 0, [NEW, ...all], 0], ['one goes above', 60, all.slice(1), 40], ['the first in sight goes', 60, [NEW, ...all.slice(0, 3), ...all.slice(4)], 60],
      // the row that he sees first is the one that has just been written to: it goes, and the rest stays where it is
      ['the first in sight goes to the top', 60, [all[3], ...all.slice(0, 3), ...all.slice(4)], 60], ['one comes between two in sight', 60, [...all.slice(0, 5), NEW, ...all.slice(5)], 60],
      ['the first in sight is what he searches for no more', 60, all.map((r, i) => (i === 3 ? { ...r, title: 'Release notes' } : r)), 40, 'session'],
    ]) { const { $, tells, finds } = await sideBar(PAST); await tells(all); if (words) finds(words); const box = laidOut($, at); await tells(rows); same(box.scrollTop, then, what); }
  });

  await check("a copy's name being typed stays, with the keyboard, also where its row moves", async () => {
    const { $, tells, list, rowNamed } = await sideBar(PAST); rowNamed('Look at the logs').querySelector('.fork').click(); const box = $('input.forkname'); box.value = 'half a na'; box.setSelectionRange(2, 5); let left = 0; box.addEventListener('blur', () => { left++; });
    for (const rows of [[T3, T1, T2], [told('t4', 'Fix the login page', 'now'), T2, T3, T1], [T1, T2, T3]]) {
      await tells(rows); same(list().map((r) => r[0]), rows.map((r) => r.title));
      same([$('input.forkname') === box, box.ownerDocument.activeElement === box, box.value, box.selectionStart, box.selectionEnd, left], [true, true, 'half a na', 2, 5, 0]);
    }
  });

  await check('⑂ proposes the name that the row has now', async () => {
    const { $, tells, rowNamed } = await sideBar(PAST), signs = (title) => [...rowNamed(title).querySelectorAll('button')].map((b) => b.textContent); same([signs('Release notes'), signs('Tidy the tests')], [['✎', '⑂'], ['✎']], 'Codex can copy none');
    await tells([{ ...T1, title: 'Notes of 1.2' }, T2]); rowNamed('Notes of 1.2').querySelector('.fork').click(); same($('input.forkname').value, 'Notes of 1.2 (fork)');
  });

  await check('with another list in front, its number alone changes', async () => {
    const { $, tells, list, count, tab } = await sideBar(PAST); tab('Rules'); const was = [...$('#past .rows').childNodes]; await tells([told('t4', 'Fix the login page', 'now'), T1, T2, T3]);
    same([count(), [...$('#past .rows').childNodes].map((n) => was.indexOf(n))], ['4 sessions', was.map((_, i) => i)]); tab('Sessions'); same(list().map((r) => r[0]), ['Fix the login page', 'Release notes', 'Tidy the tests', 'Look at the logs']);
  });

  await check('what stands in place of sessions comes and goes with them', async () => {
    const { tells, list, count } = await sideBar(PAST); await tells([]); same([list(), count()], [[EMPTY], '0 sessions']); await tells([], { failed: ['codex'] }); same(list(), ['The sessions of Codex could not be read.']);
    await tells([T1], { waits: { 'claude:t1': 'waits for Work' } }); same(list(), [['Release notes', 'open · waits for Work']]); await tells([T1]); same(list(), [['Release notes', '3h']]);
    const windows = [{ pid: 11, head: 'acme · 1 chat', said: 'acme', rows: [] }]; await tells([T1], { windows }); same(list(), ['acme · 1 chat', ['Release notes', '3h']]); await tells([T1]); same(list(), [['Release notes', '3h']]);
    await tells([], { windows }); same(list(), ['acme · 1 chat', EMPTY], "none here is said under another window's chats too");
  });

  await check('one that comes before the first whole list is in the way of nothing', async () => {
    const { m, v } = await sideBar(PAST), whole = v.past(), next = fakeView(), page = shown({ webview: next.view.webview, fire: () => {}, onDidDispose: (end) => { ends.push(end); } });
    m.registered['perch.main'].resolveWebviewView(next.view); const tells = async (msg) => { next.view.webview.postMessage(msg); await page.settled(); return page.$$('#past .row .t').map((t) => t.textContent); };
    await tells({ type: 'sessions', sessions: [T1], waits: {}, failed: [] }); same(await tells(whole), ['Release notes', 'Tidy the tests', 'Look at the logs']);
  });

  await check('the chats of other windows stay above it', async () => {
    const { office, $, list, begins, settled, anew } = await sideBar(PAST); office(11, { window: 'acme' }); await settled(); const group = $('#past .win'), head = 'acme (desktop) · 2 chats'; same(list()[0], head);
    const { agent } = await begins({ text: 'Fix the login page' }); agent.finish(); await settled(); same(list(), [head, ['Fix the login page', 'open · now'], ['Release notes', '3h'], ['Tidy the tests', '2d'], ['Look at the logs', '4d']]); assert.strictEqual($('#past .win'), group); await anew();
  });
}

(async () => {
  await aNewChat();
  await aTabThatCloses();
  await itsName();
  await otherWays();
  await theReadings();
  await inItsPage();

  console.log('SESSIONS LIST OK');
  process.exitCode = 0;
})().catch((e) => { console.error(`FAILED: ${e.check || ''}\n`, e); process.exit(1); });
