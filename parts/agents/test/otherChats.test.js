'use strict';
// The chats of the user's other windows in this one's lists, and every way to one (note 225): the groups at the top of
// the Sessions lists, and a click, an Ask, a new name or a Delete where the chat is open in another window. What takes
// both windows is checked over real ones, each a process of its own, joined by real sockets (twoWindows.js); the rest
// in this process, with a stand-in for the connection (aloneWindow.js). No model calls: the agents are fakes.
// a run that stops before it prints 'OTHER CHATS OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { mock } = require('node:test');
const { shortTmp } = require('./shortTmp');
// a HOME of its own before anything is required, no folder of a developer's, and never the real windows' sockets
process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-other-chats-'));
for (const k of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'AGENTIC_WORKS_USAGE_DIR', 'AGENTIC_WORKS_LIMITS_DIR', 'AWS_PROFILE', 'AWS_REGION']) delete process.env[k];
const SOCKETS = shortTmp('aw-oc-');
process.env.AW_WINDOWS_DIR = path.join(SOCKETS, 'w');
process.on('exit', () => fs.rmSync(SOCKETS, { recursive: true, force: true }));
process.env.PERCH_RESTORE_GRACE_MS = '40';   // the wait for VS Code to bring back editor tabs, shortened
process.env.PERCH_UNLOCK_DELAY_MS = '5';     // and the wait before a group that a chat's tab has left is unlocked
const { alone, row } = require('./aloneWindow');
const { shown } = require('./shownPage');
const { fakeView, flush } = require('./stubs');
const { twoWindows } = require('./twoWindows');
const { createChatClaims } = require('../src/chatClaims');
const ItemChats = require('../src/itemChats');

const same = assert.deepStrictEqual;

const pages = [];   // what ends each page that a check has shown: one left open would keep this process running
/** One check, by its name, which a failure is told with. */
async function check(name, run) {
  try { await run(); } catch (e) { throw Object.assign(e, { check: name }); } finally { for (const end of pages.splice(0)) end(); }
}
/** One over real windows of its own, which `options` are for (twoWindows). */
const over = (name, options, run) => check(name, async () => {
  const windows = await twoWindows(options);
  try { await run(windows); } catch (e) { await windows.close().catch(() => { /* e says more */ }); throw e; }
  await windows.close();
});

const MINUTE = 60 * 1000, HOUR = 60 * MINUTE, DAY = 24 * HOUR, AT = Date.now();   // AT: where the clock stands, in a check that sets it
const chats = (...list) => ({ t: 'chats', list });
const OTHER = process.ppid, ALWAYS = 1;   // the numbers of two processes that live, for windows that aren't joined: what those wrote counts

/** A folder for what windows keep of themselves beside Claude Code's projects, as install takes it. */
const ownRecords = () => ({ meter: { claudeDir: fs.mkdtempSync(path.join(os.tmpdir(), 'perch-records-')) } });
/** What another window of this machine, `x.pid`, writes of the conversations that it has open. */
const itsRecord = (perch, x) => ItemChats.publishOpen(perch.openTabsDir(), { window: 'works', how: 'desktop', sessions: [], codex: [], tabs: [], claims: true, sharing: true, ...x });

// ---- the groups, and whose chat it is (src/otherWindows.js)

async function inTheModule() {
  await check('how a chat stands', async () => {
    const { others, office, says } = await alone({ at: AT }), o = office(4711, { list: null });
    const word = (x) => { says(o, chats(row({ sid: 's1', ...x }))); return others.groups()[0].rows[0].word; };
    for (const [x, said] of [
      [{ state: 'waits' }, 'waits for you'], [{ state: 'waits', doneAt: AT - HOUR, waits: 'Waits for Work' }, 'waits for you'],
      [{ state: 'working' }, 'working'], [{ state: 'working', doneAt: AT - 2 * HOUR }, 'done · 2 h · task running'],
      [{ state: 'done', doneAt: AT }, 'done · now'], [{ state: 'done', doneAt: AT - MINUTE + 1 }, 'done · now'], [{ state: 'done', doneAt: AT - MINUTE }, 'done · 1 m'],
      [{ state: 'done', doneAt: AT - 2 * HOUR }, 'done · 2 h'], [{ state: 'done', doneAt: AT - 12 * DAY }, 'done · 12 d'], [{ state: 'done', doneAt: AT - 70 * DAY }, 'done · 2 mo'],
      [{ waits: 'Waits for Work' }, 'Waits for Work'], [{ waits: 'Waits for Work', doneAt: AT - HOUR }, 'Waits for Work'], [{}, ''],
    ]) same(word(x), said, JSON.stringify(x));
  });

  await check('a group for each window', async () => {
    const { others, office, says } = await alone({ at: AT }), heads = () => others.groups().map((g) => g.head);
    same(others.groups(), []);
    const a = office(11, { window: 'acme', list: null }), b = office(12, { how: 'browser', list: [row({ sid: 'b1', state: 'done', doneAt: AT - HOUR, conversations: ['claude:c1'], item: 'jira:DEMO-1' })] });
    // one that hasn't said yet has none; it comes where the window stands, in the order they were met
    same(others.groups(), [{ pid: 12, said: 'works (browser)', head: 'works (browser) · 1 chat', rows: [{ sid: 'b1', kind: 'claude', title: 'Release notes', state: 'done', word: 'done · 1 h', since: AT - HOUR }], note: '' }]);
    const waits = (sid) => row({ sid, state: 'waits' });
    says(a, chats(waits('a1'), row({ sid: 'a2', kind: 'codex', title: 'Tidy the tests' }), row({ sid: 'a3', state: 'working' }), row({ sid: 'a4', waits: 'Waits for Work' })));
    same(heads(), ['acme (desktop) · 4 chats, 1 waits for you', 'works (browser) · 1 chat']);
    same(others.groups()[0].rows.map((r) => [r.sid, r.kind, r.title]), [['a1', 'claude', 'Release notes'], ['a2', 'codex', 'Tidy the tests'], ['a3', 'claude', 'Release notes'], ['a4', 'claude', 'Release notes']], 'in its own order');
    says(a, chats(row({ sid: 'a0' }), waits('a1'), waits('a2'))); same(heads()[0], 'acme (desktop) · 3 chats, 2 wait for you');
    says(a, chats()); same(heads(), ['works (browser) · 1 chat'], 'none has no group');
    // one whose number differs has its name and why; the newer of the two is the one that is to stay
    office(13, { same: false, number: 2, version: '1.9.0' }); office(14, { same: false, number: 0, version: '1.0.1', how: '' });
    same(others.groups().slice(1), [
      { pid: 13, said: 'works (desktop)', head: 'works (desktop)', rows: [], note: 'Runs Agentic Works 1.9.0: update this window to see its chats.' },
      { pid: 14, said: 'works', head: 'works', rows: [], note: 'Runs Agentic Works 1.0.1: update that one to see its chats.' }]);
    same(a.sent.length + b.sent.length, 0, 'nobody is asked for it');
  });

  // a browser that went without a word leaves its window's extensions running for a while: the page that comes in its
  // place has the same chats
  await check("this window's own chats", async () => {
    const { perch, others, office, says } = await alone({ at: AT }), one = perch.addSession('claude', { name: 'Release notes' }), told = [];
    const o = office(11, { list: [row({ sid: one.id, state: 'waits' }), row({ sid: 's2' })] }), heads = () => others.groups().map((g) => [g.head, g.rows.map((r) => r.sid)]);
    same(heads(), [['works (desktop) · 1 chat', ['s2']]]);
    others.onGroups(() => { told.push(heads()); }); says(o, chats(row({ sid: one.id, state: 'waits' }))); same(told.splice(0), [[]], 'left with none, it has no group');
    // closed here, it is that window's alone
    perch.closeSession(one.id); same(told.splice(0), [[['works (desktop) · 1 chat, 1 waits for you', [one.id]]]]);
  });

  // the same id isn't the same chat where that window has gone on with it in another conversation than this one: after
  // a /clear there, in its other agent, or with the first message of a chat that is empty here. It is listed then
  await check('one of the same id, in another conversation', async () => {
    const { perch, others, office, says } = await alone({ at: AT }), one = perch.addSession('claude', { resume: 'c1', title: 'Release notes' }), blank = perch.addSession('claude'), o = office(11, { how: 'browser', list: null });
    const listed = (s, ...conversations) => { says(o, chats(row({ sid: s.id, conversations }))); return others.groups().flatMap((g) => g.rows.map((r) => r.sid)); };
    for (const [s, theirs, shows] of [[one, [], false], [one, ['claude:c1'], false], [one, ['claude:c2'], true], [one, ['codex:c1'], true], [one, ['codex:t1', 'claude:c1'], true], [one, ['claude:c1', 'codex:t1'], true], [blank, [], false], [blank, ['claude:c1'], true]]) same([theirs, listed(s, ...theirs)], [theirs, shows ? [s.id] : []]);
    // nor does it have more there where it is this one that has gone on
    one.switchVendor('codex', {}); one.send('two'); await flush(); same([one.conversations().length, listed(one, 'claude:c1'), listed(one, ...one.conversations())], [2, [], []]);
  });

  // two windows on one desktop: a chat that a list here has, or a tab, has no second row in a group, unless something
  // goes on in it there (Sean, 2026-12-31: "we already have the full list of active or not transcripts"). From the
  // tablet, and for the window there, each chat is listed
  await check('a window on the same desktop', async () => {
    const LISTED = new Set(['claude:t1', 'codex:t2']), DONE = { state: 'done', doneAt: AT - HOUR }, desktop = {}, browser = { uiKind: 2 }, SSH = { remote: 'ssh-remote+acme' };
    for (const [is, how, beside] of [[desktop, 'desktop', true], [desktop, 'browser', false], [desktop, 'SSH', false], [browser, 'desktop', false], [browser, 'browser', false], [SSH, 'SSH', false], [SSH, 'desktop', false]]) {
      const { perch, others, office, says } = await alone({ at: AT, ...is }), o = office(11, { how, list: null }); for (const resume of ['t4', 't5']) perch.addSession('claude', { resume, title: 'Fix the login page' });
      const shows = (x, ...listed) => { says(o, chats(row({ sid: 's1', ...x }))); return others.groups(...listed).length === 1; };
      for (const [x, left, sought] of [
        // at rest: its session is in the list, or a tab here has it
        [{ conversations: ['claude:t1'] }, true], [{ ...DONE, conversations: ['codex:t2'] }, true], [{ ...DONE, conversations: ['claude:t1', 'claude:t9'] }, true], [{ ...DONE, conversations: ['claude:t5'] }, true],
        // of another folder, or in another conversation by now than the one in the list: that is looked for
        [{ ...DONE, conversations: ['claude:t9'] }, false, 'claude:t9'], [{ ...DONE, conversations: ['codex:t1'] }, false, 'codex:t1'], [{ conversations: ['claude:t9', 'claude:t1', 'claude:t5'] }, false, 'claude:t9'],
        // nothing was said in it yet; or its first message got no answer, and it is in no list
        [{ blank: true }, true], [{}, false],
        // something goes on in it, or is to: a turn, a task of its, a question, the wait for an account
        ...[{ state: 'working' }, { state: 'working', doneAt: AT - HOUR }, { state: 'waits' }, { ...DONE, waits: 'Waits for Work' }, { waits: 'Waits for Work' }].flatMap((now) => ['claude:t1', 'claude:t5', 'claude:t9'].map((id) => [{ ...now, conversations: [id] }, false])), [{ blank: true, state: 'waits' }, false],
      ]) same([how, x, shows(x, LISTED), others.unlisted(LISTED)], [how, x, !(beside && left), beside && sought ? [sought] : []]);
      same([shows({ conversations: ['claude:t1'] }), shows({ conversations: ['claude:t5'] })], [true, !beside], 'asked for no list');
    }
    // the list is read again for every chat that it hasn't, of every window here
    const { others, office } = await alone({ at: AT }), rest = (...ids) => ids.map((id) => row({ sid: id, ...DONE, conversations: [`claude:${id}`] }));
    office(11, { list: rest('t8', 't1', 't9') }); office(12, { window: 'acme', list: rest('t7') }); office(13, { window: 'tools', how: 'browser', list: rest('t6') });
    same(others.unlisted(LISTED).sort(), ['claude:t7', 'claude:t8', 'claude:t9']);
  });

  await check('what is left of its group', async () => {
    const { perch, others, office, says } = await alone({ at: AT }), LISTED = new Set(['claude:t1', 'claude:t2']), told = [], one = perch.addSession('claude', { resume: 't5', title: 'Fix the login page' }), o = office(11, { list: null });
    const groups = () => others.groups(LISTED).map((g) => [g.head, g.rows.map((r) => r.sid)]), WORKS = row({ sid: 'a1', state: 'working', conversations: ['claude:t1'] }), RESTS = row({ sid: 'a2', title: 'Notes', conversations: ['claude:t2', 'claude:t3'] });
    others.onGroups(() => { told.push(groups()); });
    says(o, chats(RESTS, WORKS, row({ sid: 'a3', state: 'waits', conversations: ['claude:t2'] }))); same(told.splice(0), [[['works (desktop) · 2 chats, 1 waits for you', ['a1', 'a3']]]], 'its head counts those');
    // a session of this folder has where it is open, and its name there, whether or not its chat has a row in the group
    says(o, chats(RESTS)); same(told.splice(0), [[]]); same([...others.openThere([])], [['claude:t2', { elsewhere: 'works (desktop)', title: 'Notes' }], ['claude:t3', { elsewhere: 'works (desktop)' }]]);
    says(o, chats({ ...RESTS, title: 'Notes of 1.2' })); same([told.splice(0), others.openThere([]).get('claude:t2').title], [[[]], 'Notes of 1.2'], 'and that is told');
    // the tab here that has it is closed: it is in that window alone, and is told of at once
    says(o, chats(row({ sid: 'a5', conversations: ['claude:t5'] }))); told.length = 0; perch.closeSession(one.id); same(told.splice(0), [[['works (desktop) · 1 chat', ['a5']]]]);
    // one whose chats can't be shown here says so, as ever
    office(12, { same: false, number: 2, version: '1.9.0' }); same(groups().at(-1), ['works (desktop)', []]);
  });

  // what is told of a window as it goes and comes back, the timer being the test's: held for a second, to the ms
  await check('a break of the connection', async () => {
    const { m, others, office, says, goes } = await alone({ at: AT }), told = [], news = () => told.splice(0), LIST = [row({ sid: 's1' })];
    const sids = () => others.groups().map((g) => [g.pid, g.rows.map((r) => r.sid)]), WAS = [[11, ['s1']], [12, ['s1']]];
    let o = office(11, { list: LIST }); const next = office(12, { list: LIST }), off = others.onGroups(() => { told.push(sids()); });
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      goes(o); mock.timers.tick(999); same([sids(), news()], [WAS, []]);
      mock.timers.tick(1); same([sids(), news()], [[[12, ['s1']]], [[[12, ['s1']]]]]);
      // back after that, it has none till its new ones have come; within the second, it has the rows it had for as long
      o = office(11, { list: null }); same(news(), []); says(o, chats(...LIST)); same(news(), [WAS]); goes(o); mock.timers.tick(999);
      o = office(11, { list: null }); mock.timers.tick(5000); same([sids(), news()], [WAS, []]);
      says(o, chats(row({ sid: 's3' }))); same([sids(), news()], [[[11, ['s3']], [12, ['s1']]], [[[11, ['s3']], [12, ['s1']]]]]);
      // each break has a second of its own
      goes(o); mock.timers.tick(600); o = office(11, { list: null }); goes(o); mock.timers.tick(600); same(sids().length, 2); mock.timers.tick(400); same([sids().length, news().length], [1, 1]);
      // a window whose process has gone goes at once, also where that is found a moment after
      o = office(11, { list: LIST }); news(); goes(o, { dead: true }); same([sids().length, news().length], [1, 1]);
      o = office(11, { list: LIST }); goes(o); news(); goes(o, { dead: true }); same([sids().length, news().length], [1, 1]);
      // one that can't be joined is held as well
      o = office(13, { same: false, number: 2 }); news(); goes(o); mock.timers.tick(999); same([others.groups().length, news()], [2, []]); mock.timers.tick(1); same([others.groups().length, news().length], [1, 1]);
      // switched off here, all go at once: also those that are held
      o = office(11, { list: LIST }); goes(o); goes(next); news(); same(sids().length, 2);
      m.changeConfig({ 'otherWindows.enabled': false }); same([sids(), news()], [[], [[]]]);
      off(); m.changeConfig({ 'otherWindows.enabled': true }); office(12, { list: LIST }); same([sids().length, news()], [1, []]);
    } finally { mock.timers.reset(); }
  });

  await check('whose chat a conversation is', async () => {
    const { perch, others, office } = await alone(ownRecords()), of = (id, kind = 'claude') => others.where({ kind, id }), can = (pid, sid) => ({ pid, sid, said: `${pid === 11 ? 'acme' : 'works'} (desktop)`, can: true });
    office(11, { window: 'acme', list: [row({ sid: 'a1', conversations: ['claude:t2', 'claude:t1'] }), row({ sid: 'a2', conversations: ['claude:t4', 'claude:t3'], item: 'jira:DEMO-1' })] });
    office(OTHER, { list: [row({ sid: 'b1', conversations: ['claude:t1', 'claude:t3'] }), row({ sid: 'b2', kind: 'codex', conversations: ['codex:t9'], item: 'jira:DEMO-1' }), row({ sid: 'b3', conversations: ['claude:t4'], item: 'jira:DEMO-2' })] });
    same(of('t1'), can(OTHER, 'b1'), 'the chat that runs it now, before one that ran it'); same(of('t2'), can(11, 'a1')); same(of('t9', 'codex'), can(OTHER, 'b2')); same([of('t9'), of('t5')], [null, null]);
    same([of('t3'), of('t4')], [{ ...can(11, 'a2'), before: true }, can(11, 'a2')], 'of two, the first window');
    // … but the one that claims it, being the one that runs it
    const their = createChatClaims({ dir: perch.chatClaimsDir(), me: { pid: OTHER, window: 'works', how: 'desktop' } });
    for (const id of ['t3', 't4']) their.take({ kind: 'claude', id, sid: 'b1' });
    same([of('t3'), of('t4')], [{ ...can(OTHER, 'b1'), before: true }, can(OTHER, 'b3')]);
    // what a window wrote of itself counts where no list has the conversation
    itsRecord(perch, { pid: OTHER, window: 'api', sessions: ['t1', 't7'], codex: ['t8'] });
    const API = { said: 'api (desktop)', window: 'api', can: false }; same([of('t7'), of('t8', 'codex'), of('t1')], [API, API, can(OTHER, 'b1')]);
    // the chat of an item: in these lists alone, and not one that `not` says isn't its
    same([others.whereItem('jira:DEMO-1'), others.whereItem('jira:DEMO-2'), others.whereItem('jira:DEMO-3')], [can(11, 'a2'), can(OTHER, 'b3'), null]);
    same(others.whereItem('jira:DEMO-1', (r) => r.conversations.includes('claude:t4')), can(OTHER, 'b2'));
  });

  await check('where a session of this folder is open', async () => {
    const { others, office } = await alone(), wrote = (pid, x) => ({ pid, window: 'api', how: 'desktop', sessions: [], codex: [], ...x });
    office(11, { window: 'acme', list: [row({ sid: 'a1', conversations: ['claude:t1', 'claude:t2'] }), row({ sid: 'a2' })] }); office(12, { same: false, number: 2 });
    // a joined window by its chats, whatever it wrote of itself; any other by that, for all that it wrote
    same([...others.openThere([wrote(11, { sessions: ['t5'] }), wrote(12, { sessions: ['t2', 't3', 't4'], codex: ['t6', 't7'] })])], [
      ['claude:t1', { elsewhere: 'acme (desktop)', title: 'Release notes' }], ['claude:t2', { elsewhere: 'acme (desktop)' }],
      ...['claude:t3', 'claude:t4', 'codex:t6', 'codex:t7'].map((key) => [key, { elsewhere: 'api (desktop)' }])]);
  });

  await check('a new name for a chat there', async () => {
    const { others, office } = await alone(), told = [], titles = (windows) => windows.flatMap((w) => w.rows.map((r) => r.title)); office(11, { list: [row({ sid: 's1' }), row({ sid: 's2' })] });
    others.onGroups(() => { told.push([others.list(), others.groups()].map(titles)); });
    same([others.rename({ pid: 11, sid: 's1' }, 'Notes'), told], [true, [Array(2).fill(['Notes', 'Release notes'])]], 'at once, before its next list');
  });

  // by what each wrote in this machine's folder, also one from before Agentic Works 1.1.60, in the folder of that time
  await check('what the windows wrote of themselves', async () => {
    const { perch } = await alone(ownRecords()), old = perch.oldRecordsDir('openTabs'), DEAD = 999999999; perch.addSession('claude', { resume: 't1' });
    for (const pid of [OTHER, ALWAYS]) itsRecord(perch, { pid, window: 'api', sessions: ['t2'] }); for (const pid of [OTHER, DEAD]) ItemChats.publishOpen(old, { pid, window: 'acme', sessions: ['t3'] });
    same(perch.openWindows().map(({ window, sessions }) => [window, sessions]), [['api', ['t2']], ['api', ['t2']], ['acme', ['t3']]], 'not its own'); assert(fs.existsSync(path.join(old, `${DEAD}.json`)), 'one of that folder is not for this version to clear');
  });
}

// ---- the side bar, with no tab in it: its page (shownPage.js), as the window's own view shows it

/** This folder's sessions, as the agents' records have them: two of Claude's and one of Codex's. Their ages go by the
 *  computer's own clock, and stay these for as long as this takes. */
const PAST = [
  { kind: 'claude', id: 't1', title: 'Release notes', updatedAt: AT - 3.5 * HOUR, file: '/home/me/t1.jsonl' },
  { kind: 'codex', id: 't2', title: 'Tidy the tests', updatedAt: AT - 2.5 * DAY },
  { kind: 'claude', id: 't3', title: 'Look at the logs', updatedAt: AT + HOUR },
];
/** A window with those, its clock standing at AT; `alone` has the rest (aloneWindow.js). */
const withPast = (x) => alone({ at: AT, ...ownRecords(), past: { sessions: PAST }, ...x });

// two chats of another window: one runs a session of this folder, the other ran one before
const A1 = row({ sid: 'a1', title: 'Notes of 1.2', state: 'waits', conversations: ['claude:t1'] }), A2 = row({ sid: 'a2', kind: 'codex', title: 'Compare the two parsers', state: 'done', doneAt: AT - 2 * HOUR, conversations: ['codex:t9', 'claude:t3'] });
/** That window, named acme, and one named works whose chats can't be shown here, joined to that of `a`. */
const twoOthers = (a) => [a.office(11, { window: 'acme', list: [A1, A2] }), a.office(12, { same: false, number: 2, version: '1.9.0' })];
// what each list says then, from its top (reads): their groups …
const THEIRS = [
  ['acme (desktop)', ' · 2 chats, 1 waits for you', [['claude', 'Notes of 1.2', 'waits for you'], ['codex', 'Compare the two parsers', 'done · 2 h']]],
  ['works (desktop)', '', 'Runs Agentic Works 1.9.0: update this window to see its chats.']];
// … and this folder's: one that a chat there runs says where, and has its tab's name; one that it ran before, where
const OURS = [['claude', 'Notes of 1.2', 'open in acme (desktop)'], ['codex', 'Tidy the tests', '2d'], ['claude', 'Look at the logs', 'open in acme (desktop)']];

const vendor = (r) => /claude|codex/.exec(r.querySelector('.k').className)[0], endOf = (r) => r.querySelector('.w').textContent;
/** The parts of a group's head: the window's name, in one or two, and what is beside it. */
const headOf = (head) => [...head.children].map((n) => n.textContent);
/** What shows of a list, `nodes`, from its top: a window's group as [its name, what is beside it, its rows or its
 *  note], and a row as [whose, its name, its end], by the places of a row, a name and an end in that list. */
function reads(nodes, [row, title, end]) {
  const seen = (n) => !n.hidden, rowOf = (r) => [vendor(r), r.querySelector(title).textContent, r.querySelector(end).textContent];
  return nodes.filter(seen).map((n) => {
    if (!n.matches('.win')) return n.matches('.note') ? n.textContent : rowOf(n);
    const note = n.querySelector('.note'), head = headOf(n.firstChild), more = head.pop();
    return [head.join(''), more, note ? note.textContent : [...n.querySelectorAll(row)].filter(seen).map(rowOf)];
  });
}
/** What the page's styles give `n`, by the names of them. */
const look = (n, ...of) => of.map((k) => n.ownerDocument.defaultView.getComputedStyle(n)[k]);
/** Types `text` in a list's search box. */
const typeIn = (box, text) => { box.value = text; box.dispatchEvent(new box.ownerDocument.defaultView.Event('input')); };
/** Its side bar: `list()` is what shows of the Sessions list; `find(text)` types that in the search. */
async function sideBar({ m }) {
  const v = fakeView(), page = shown({ webview: v.view.webview, fire: (msg) => v.fire(msg), onDidDispose: (end) => { pages.push(end); } }), { $, $$ } = page;
  m.registered['perch.main'].resolveWebviewView(v.view);
  const settled = async () => { await page.settled(); await m.listed(); await page.settled(); };
  await settled();
  const list = () => reads([...$('#past .rows').children], ['.row', '.t', '.w']), find = (text) => typeIn($('#past input'), text);
  const rowNamed = (title) => $$('#past .row').find((r) => r.querySelector('.t').textContent === title);
  return { v, $, $$, settled, list, find, rowNamed, told: (type) => v.got.filter((x) => x.type === type), page };
}

async function inTheSideBar() {
  await check('the side bar has the other windows first', async () => {
    const a = await withPast(), [acme] = twoOthers(a), side = await sideBar(a), { list, rowNamed, $, $$ } = side;
    same(list(), [...THEIRS, ...OURS]); same($$('#past .w.there').map((w) => w.textContent), Array(2).fill('open in acme (desktop)'), 'cut at its end, in a narrow one');
    same($$('#past .row').map((r) => r.title), ['Notes of 1.2\nwaits for you', 'Compare the two parsers\ndone · 2 h', 'Notes of 1.2\n/home/me/t1.jsonl\nopen in acme (desktop) · 3h ago', 'Tidy the tests', 'Look at the logs\nopen in acme (desktop) · now'], 'the age is on hover');
    same($$('#past .w.waits').map((w) => w.parentNode.title), ['Notes of 1.2\nwaits for you'], 'that one alone stands out');
    same([$('#past .etab').title, $$('#past .win .rename, #past .win .fork').length], ['3 sessions', 0], "the number is this folder's");
    // a window that isn't joined, by what it wrote of itself: its chats aren't known, and a row says where all the same
    itsRecord(a.perch, { pid: OTHER, window: 'api', codex: ['t2'], sharing: false }); a.perch.sendPast(); await side.settled(); same(endOf(rowNamed('Tidy the tests')), 'open in api (desktop)');
    a.says(acme, chats(A1)); await side.settled(); same(['Tidy the tests', 'Look at the logs'].map((t) => endOf(rowNamed(t))), ['open in api (desktop)', 'now'], 'also as the chats of the others change');
  });

  // the count takes more room as a chat begins to wait, just as he is to click it: the rows below stay where they are
  await check('the head of a group is one line', async () => {
    const a = await withPast(), [acme] = twoOthers(a), { $$, settled } = await sideBar(a), heads = $$('#past .win .head'), says = () => heads.map((h) => h.title); same(says(), ['acme (desktop) · 2 chats, 1 waits for you', 'works (desktop)'], 'whole on hover');
    same(look(heads[0], 'display', 'whiteSpace'), ['flex', 'nowrap']); a.says(acme, chats(A2)); await settled(); same(says(), ['acme (desktop) · 1 chat', 'works (desktop)']);
  });

  // that he is at the desk's window or at the browser's is what tells two on one folder apart
  await check("the folder's name alone gives way in it", async () => {
    const a = await withPast(); for (const [pid, x] of [[11, { window: 'agentic-works' }], [12, { window: 'api (old)', how: 'browser', list: [A2] }], [13, { window: 'acme', how: '', list: [A2] }]]) a.office(pid, { list: [A1, A2], ...x });
    const { $$ } = await sideBar(a), heads = $$('#past .win .head');
    same(heads.map(headOf), [['agentic-works', ' (desktop)', ' · 2 chats, 1 waits for you'], ['api (old)', ' (browser)', ' · 1 chat'], ['acme', '', ' · 1 chat']]);
    // the count's end goes where nothing of that name is left: a share of 1 comes to nothing beside 99999
    const [name, how, count] = heads[0].children, CUT = ['overflow', 'textOverflow'], cut = ['hidden', 'ellipsis'];
    same([look(name, 'flexShrink', ...CUT), look(how, 'flexShrink', 'whiteSpace'), look(count, 'flexShrink', 'whiteSpace', ...CUT)], [['99999', ...cut], ['0', 'pre'], ['1', 'pre', ...cut]]);
  });

  await check('a window on the same desktop has what the list has not', async () => {
    const a = await withPast(), NOTES = row({ sid: 'a1', title: 'Notes of 1.2', conversations: ['claude:t1'] }), LOGIN = row({ sid: 'a4', title: 'Fix the login page', state: 'done', doneAt: AT - HOUR, conversations: ['claude:t9'] });
    const o = a.office(11, { window: 'acme', list: [NOTES, row({ sid: 'a5', title: 'Claude 2', blank: true })] }), { list, settled } = await sideBar(a), says = async (...rows) => { a.says(o, chats(...rows)); await settled(); return list(); };
    const OWN = [['claude', 'Notes of 1.2', 'open in acme (desktop)'], ['codex', 'Tidy the tests', '2d'], ['claude', 'Look at the logs', 'now']], group = (...rows) => ['acme (desktop)', ` · ${rows.length} chat${rows.length === 1 ? '' : 's'}`, rows];
    same(list(), OWN);
    // it comes as something goes on in a chat there, and goes as that ends; one of another folder stands there at rest
    same(await says({ ...NOTES, state: 'working' }), [group(['claude', 'Notes of 1.2', 'working']), ...OWN]); same(await says({ ...NOTES, state: 'done', doneAt: AT }), OWN);
    same(await says(NOTES, LOGIN), [group(['claude', 'Fix the login page', 'done · 1 h']), ...OWN]);
    same(await says({ ...NOTES, title: 'Notes of 1.3' }), [['claude', 'Notes of 1.3', OWN[0][2]], ...OWN.slice(1)], 'its name there, with no group to change');
    // one that isn't in the list, or not yet, as that was read before the chat began: in the group till the list has it
    a.m.store.sessions = PAST.slice(1); a.perch.sendPast(); await settled(); same(list(), [group(['claude', 'Notes of 1.3', '']), ...OWN.slice(1)]);
    a.m.store.sessions = PAST; same(await says({ ...NOTES, state: 'done', doneAt: AT }), OWN, 'looked for there again');
  });

  await check('it is told what is new, once its page is there', async () => {
    const a = await withPast(), o = a.office(11, { list: [A1] }), v = fakeView(), told = (from) => from.got.filter((x) => x.type === 'windows').length; a.logged();
    a.says(o, chats(A2)); a.m.registered['perch.main'].resolveWebviewView(v.view); a.says(o, chats(A1)); same([told(v), a.logged()], [0, []]);
    // what no row says is not told, after the list itself or after such a change
    const side = await sideBar(a), says = async (x) => { a.says(o, chats({ ...A1, ...x })); await side.settled(); return told(side.v); }; same([await says({ blank: true }), await says({ state: 'working' }), await says({ state: 'working', blank: true })], [0, 1, 1]);
    // while its first list is read, nor is what changes meanwhile: that list has it
    const b = await withPast(), v2 = fakeView(); b.m.registered['perch.main'].resolveWebviewView(v2.view); v2.fire({ type: 'ready' }); b.office(11, { list: [A1] }); await b.m.listed(); same([told(v2), v2.got.find((x) => x.type === 'past').windows.length], [0, 1]);
  });

  await check('a click opens the chat', async () => {
    const a = await withPast(); a.office(11, { list: [A1, A2] }); const { rowNamed, page, v } = await sideBar(a);
    rowNamed('Compare the two parsers').click(); await page.settled(); same([a.tabs.all().length, a.tabs.get('a2').record.title], [1, 'Compare the two parsers']);
    rowNamed('Compare the two parsers').click(); await page.settled(); same([a.tabs.all().length, a.tabs.get('a2').panel.reveals], [1, 1], 'the tab that is there');
    // what doesn't fit is left; a window that isn't joined any more is said
    a.ui.warnings.length = 0; for (const x of [{ pid: '11', chat: 'a1' }, { pid: 11 }, { pid: 11, chat: '' }, { pid: 11, chat: ['a1'] }]) v.fire({ type: 'openOther', ...x });
    same([a.tabs.all().length, a.ui.warnings], [1, []]); v.fire({ type: 'openOther', pid: 99, chat: 'a1' }); await flush(); same([a.tabs.all().length, a.ui.warnings], [1, ["That window isn't connected just now."]]);
  });

  // what a chat of theirs does is told by itself, and drawn in what stands: a list read and drawn anew would take 200
  // sessions, and lose a copy's name being typed
  await check('it follows the other windows', async () => {
    const a = await withPast(), o = a.office(11, { window: 'acme', how: 'browser', list: [A1, A2] }), side = await sideBar(a), { list, rowNamed, settled, $, $$ } = side, reads = a.m.store.lists.length, nodes = () => $$('#past .row, #past .win');
    const says = async (...rows) => { a.says(o, chats(...rows)); await settled(); }, was = nodes(), [group, one, two, first, tidy] = was;
    rowNamed('Look at the logs').querySelector('.fork').click(); const named = $('input.forkname'); named.value = 'half a na'; named.setSelectionRange(2, 5);
    let moves = 0; const eye = new ($('#past').ownerDocument.defaultView.MutationObserver)((all) => { moves += all.length; }); for (const box of [$('#past .rows'), group]) eye.observe(box, { childList: true });
    await says({ ...A1, state: 'working', title: 'Notes of 1.3' }, { ...A2, kind: 'claude', state: 'waits', doneAt: 0 });
    same(list().slice(0, 2), [['acme (browser)', ' · 2 chats, 1 waits for you', [['claude', 'Notes of 1.3', 'working'], ['claude', 'Compare the two parsers', 'waits for you']]], ['claude', 'Notes of 1.3', 'open in acme (browser)']], 'in the order they had'); same(moves, 0, 'none is taken out and put back: a click on its way is not lost');
    same([nodes().map((n) => was.indexOf(n)), one.title, $$('#past .w.waits').length, two.querySelector('.w').className], [[0, 1, 2, 3, 4, 5], 'Notes of 1.3\nworking', 1, 'w waits']);
    // one comes between them, one goes; and the row below of the one that is closed there has its age again
    const A3 = row({ sid: 'a3', title: 'Fix the login page', state: 'working', conversations: ['codex:t2'] }); await says(A1, A3, A2); same(nodes().map((n) => was.indexOf(n)), [0, 1, -1, 2, 3, 4, 5]); same([list()[0][1], endOf(tidy)], [' · 3 chats, 1 waits for you', 'open in acme (browser)']);
    await says(A3, A2); same(nodes().map((n) => was.indexOf(n)), [0, -1, 2, 3, 4, 5]); same([endOf(first), first.title], ['3h', 'Notes of 1.2\n/home/me/t1.jsonl']);
    await says(A2, A3); same([...group.querySelectorAll('.t')].map((t) => t.textContent), ['Compare the two parsers', 'Fix the login page'], 'moved there');
    // another window comes, and stands behind it; the first goes at once
    a.office(12, { list: [A1] }); await settled(); same(list().map((x) => x[0]), ['acme (browser)', 'works (desktop)', 'claude', 'codex', 'claude']); const [, second] = $$('#past .win'); assert.strictEqual(nodes()[0], group);
    a.goes(o, { dead: true }); await settled(); same(list().map((x) => x[0]), ['works (desktop)', 'claude', 'codex', 'claude']); assert.strictEqual(nodes()[0], second);
    same([named.isConnected, named.ownerDocument.activeElement === named, named.value, named.selectionStart, named.selectionEnd], [true, true, 'half a na', 2, 5]); same(a.m.store.lists.length, reads, 'no list was read');
    // drawn whole again it is the same, and while another tab shows, what comes is there after
    const tab = (name) => $$('#past .etab').find((b) => b.textContent.startsWith(name)).click(), now = list(); tab('Rules'); tab('Sessions'); same(list(), now);
    tab('Rules'); a.office(11, { window: 'acme', how: 'browser', list: [A2] }); await settled(); same($$('#past .win').length, 0); tab('Sessions'); same(list()[1], ['acme (browser)', ' · 1 chat', [['codex', 'Compare the two parsers', 'done · 2 h']]]); same(endOf(rowNamed('Look at the logs')), 'open in acme (browser)');
  });

  await check('a session has the name that its chat is given there', async () => {
    const a = await withPast(), { ui, perch } = a, o = a.office(11, { how: 'browser', list: [A1, A2] }), { v, $, $$, list, find, settled } = await sideBar(a), its = $$('#past .rows > .row')[0];
    const says = async (...rows) => { a.says(o, chats(...rows)); await settled(); }, offered = async (id = 't1') => { v.fire({ type: 'renamePast', key: `claude:${id}` }); await flush(); return ui.asked.at(-1).value; };
    same([await offered(), await offered('t3')], ['Notes of 1.2', 'Look at the logs'], "✎ offers the row's name, not the record's; a chat there that only ran the session before has another");
    its.querySelector('.fork').click(); const copy = $('input.forkname'); copy.setSelectionRange(2, 5); find('notes of 1.3'); same(list(), []);
    await says({ ...A1, title: 'Notes of 1.3' }, A2); same(list(), [['works (browser)', ' · 2 chats, 1 waits for you', [['claude', 'Notes of 1.3', 'waits for you']]], ['claude', 'Notes of 1.3', 'open in works (browser)']], 'the search finds it by that');
    same([its.title, await offered()], ['Notes of 1.3\n/home/me/t1.jsonl\nopen in works (browser) · 3h ago', 'Notes of 1.3']);
    same([copy.isConnected, copy.value, copy.selectionStart, copy.selectionEnd], [true, 'Notes of 1.2 (fork)', 2, 5], "a copy's name that he is typing is his");
    // closed there it keeps that name, and so has the tab that a click opens
    await says(A2); same([list(), await offered()], [[['claude', 'Notes of 1.3', '3h']], 'Notes of 1.3']); v.fire({ type: 'openPast', key: 'claude:t1' }); await settled(); same(perch.sessions.map((s) => s.title), ['Notes of 1.3']);
  });

  // each window writes down what it has open, for those that aren't joined to it (ItemChats.publishOpen); a joined
  // one's is there too, and counts for nothing once that window has closed
  const comes = (w) => { w.pid = w.pid ? ALWAYS : OTHER; itsRecord(w.perch, { pid: w.pid, sessions: ['t1'], codex: ['t9'] }); w.o = w.office(w.pid, { list: [A1, A2] }); };
  const ends = (w) => { itsRecord(w.perch, { pid: w.pid, codex: ['t9'] }); w.says(w.o, chats(A2)); }, closes = (w) => { ItemChats.unpublish(w.perch.openTabsDir(), w.pid); w.goes(w.o, { dead: true }); };
  for (const [what, ...steps] of [['its window closes', closes], ['its chat is closed there, then the window', ends, closes], ['its window is reloaded, and the chat closed there later', closes, comes, ends]]) {
    await check(`a session is open there no more: ${what}`, async () => {
      const w = await withPast(); comes(w); const { $$, settled } = await sideBar(w), end = () => endOf($$('#past .rows > .row')[0]), said = [end()];
      for (const step of steps) { step(w); await settled(); said.push(end()); }
      same(said, [comes, ...steps].map((step) => (step === comes ? 'open in works (desktop)' : '3h')));
    });
  }

  // of these nothing else tells the side bar: time has passed, or a window has closed that isn't joined
  await check('what a minute changes', async () => {
    const a = await withPast(), { perch } = a; a.office(11, { list: [{ ...A2, doneAt: AT }] }); itsRecord(perch, { pid: OTHER, window: 'api', codex: ['t2'], sharing: false });
    const { v, $$, settled, told } = await sideBar(a), says = async (minute) => { perch.publishOpen(minute); await settled(); return [...$$('#past .row').map(endOf), told('windows').length]; }, WAS = ['done · 1 m', '3h', 'open in api (desktop)', 'open in works (desktop)', 1];
    same(await says(true), ['done · now', ...WAS.slice(1, 4), 0], 'where nothing has changed, nothing is told');
    await a.later(MINUTE); same(await says(true), WAS);
    ItemChats.unpublish(perch.openTabsDir(), OTHER); same(await says(), WAS, 'not at each change of a tab here: what the windows wrote is read for it'); same(await says(true), ['done · 1 m', '3h', '2d', 'open in works (desktop)', 2], 'that window has closed');
    // the side bar has gone: this window writes down what it has open all the same
    const its = path.join(perch.openTabsDir(), `${process.pid}.json`); await a.later(MINUTE); v.destroy(); fs.rmSync(its); perch.publishOpen(true); assert(fs.existsSync(its));
  });

  await check('a break of the connection does not show in it', async () => {
    const a = await withPast(), o = a.office(11, { list: [A1] }), { list, settled, told } = await sideBar(a), was = list(); told('windows');
    a.goes(o); await settled(); const next = a.office(11, { list: null }); await settled(); a.says(next, chats(A1)); await settled(); same([list(), told('windows')], [was, []], 'nor is anything told');
    a.goes(next, { dead: true }); await settled(); same(list(), [['claude', 'Notes of 1.2', '3h'], ['codex', 'Tidy the tests', '2d'], ['claude', 'Look at the logs', 'now']]);
  });

  await check('its search', async () => {
    const a = await withPast(), o = a.office(11, { window: 'acme', list: [A1, A2] }); a.office(12, { same: false, number: 2 });
    const { list, find, settled, $ } = await sideBar(a), shows = () => list().map((x) => (x.length === 3 && Array.isArray(x[2]) ? [x[0], x[2].map((r) => r[1])] : x[1]));
    find('PARSERS'); same(shows(), [['acme (desktop)', ['Compare the two parsers']]]);
    find('acme'); same(shows(), [['acme (desktop)', ['Notes of 1.2', 'Compare the two parsers']]], "by the window's name");
    find('waits for'); same(shows(), [['acme (desktop)', ['Notes of 1.2']]], 'by how it stands');
    // what changes meanwhile is found, or no more; the search keeps its words
    a.says(o, chats({ ...A1, state: 'working' }, { ...A2, state: 'waits' })); await settled(); same([shows(), $('#past input').value], [[['acme (desktop)', ['Compare the two parsers']]], 'waits for']);
    find('logs'); same(shows(), ['Look at the logs'], 'no group, nor its head or note'); find(''); same(list().length, 5);
  });

  // what is above the row he reads comes or goes, and that row stays where it is in view. The page's stand-in has no
  // layout: a row is 20 px high here, a group's head too
  await check('it stays where he has scrolled to', async () => {
    const a = await withPast(), o = a.office(11, { list: [A1] }), { settled, rowNamed, find, $, $$ } = await sideBar(a), box = $('#past .rows'); let top = 0;
    Object.defineProperty(box, 'scrollTop', { get: () => top, set: (x) => { top = x; } });
    const { prototype } = box.ownerDocument.defaultView.HTMLElement, lines = () => $$('#past .win > :first-child, #past .row').filter((n) => !n.hidden);
    prototype.getBoundingClientRect = function rect() { if (this === box) return { top: 100, bottom: 200 }; const y = 100 + 20 * lines().indexOf(this) - top; return { top: y, bottom: y + 20 }; };
    const says = async (...rows) => { a.says(o, chats(...rows)); await settled(); }, at = () => rowNamed('Tidy the tests').getBoundingClientRect().top;
    top = 50; same(at(), 110); await says(A1, A2, row({ sid: 'a3' })); same([top, at()], [90, 110]); await says(A1); same([top, at()], [50, 110]);
    top = 0; await says(A1, A2); same(top, 0, 'at its top, what comes shows');
    // the row on top goes, or the search passes it by: the next one stays
    const [two, three] = ['a2', 'a3'].map((sid) => row({ sid, title: sid, state: 'waits' })), y = () => rowNamed('a3').getBoundingClientRect().top;
    for (const next of [[A1, three], [A1, { ...two, state: 'working' }, three]]) { await says(A1, two, three); find('waits'); top = 50; same(y(), 110); await says(...next); same([top, y()], [30, 110]); }
    find(''); top = 0; a.goes(o, { dead: true }); await settled(); same(top, 0);
  });

  await check('with no other window it is as it was', async () => {
    const a = await withPast(), { list, told, $$ } = await sideBar(a), plain = JSON.stringify(told('past').at(-1)); a.perch.publishOpen(true);
    same([list().length, $$('#past .win').length, told('windows'), /"windows"|"elsewhere"/.test(plain)], [3, 0, [], false], 'nor is it told anything as a minute has passed');
    // … and with the setting off here, though another one has them open
    a.m.changeConfig({ 'otherWindows.enabled': false }); itsRecord(a.perch, { pid: OTHER, sessions: ['t1'] }); a.perch.sendPast(); await a.m.listed();
    same(JSON.stringify(told('past').at(-1)), plain);
  });
}

// ---- the lists of a chat's tab, and VS Code's own box

const press = (n, key) => n.dispatchEvent(new n.ownerDocument.defaultView.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
/** A chat's tab in that window, its page shown: `open()` brings up its "+" list, with the sessions to go back to, and
 *  `all()` every session in it. Of the one that is up, `list()` is what shows and `rows()` its rows. */
async function itsTab({ m }) {
  m.commands['perch.newClaude'](); const panel = m.ui.panels.at(-1), page = shown(panel), { $, $$ } = page; pages.push(() => panel.dispose());
  const settled = async () => { await page.settled(); await flush(); await page.settled(); };
  await settled();
  const open = async () => { while ($('#menu')) press($('body'), 'Escape'); panel.show(true, true); await m.commands['perch.new'](); await settled(); }, all = async () => { await open(); $('[data-id="+all"]').click(); await settled(); };
  const nodes = () => ($('#menu .list') ? [...$('#menu .list').children] : $$('#menu > .past')), rows = () => nodes().flatMap((n) => (n.matches('.it') ? [n] : [...n.querySelectorAll('.it')]));
  return { panel, $, $$, settled, open, all, rows, list: () => reads(nodes(), ['.it', '.l', '.hint']), find: (text) => typeIn($('#menu .find'), text), rowNamed: (title) => rows().find((r) => r.querySelector('.l').textContent === title), focus: () => $('body').ownerDocument.activeElement };
}

async function inTheLists() {
  await check('the lists of a tab have the other windows first', async () => {
    const a = await withPast(); twoOthers(a); const { panel, open, all, list, rows } = await itsTab(a), yellow = () => rows().filter((r) => r.querySelector('.hint.yellow')).map((r) => r.title), cut = () => rows().map((r) => r.matches('.there'));
    await open(); same(list(), [...THEIRS, ...OURS]); same([yellow(), cut()], [['Notes of 1.2\nwaits for you'], [false, false, true, false, true]]);
    same(rows().map((r) => r.title), ['Notes of 1.2\nwaits for you', 'Compare the two parsers\ndone · 2 h', 'Notes of 1.2\nopen in acme (desktop) · 3h ago', 'Tidy the tests', 'Look at the logs\nopen in acme (desktop) · now']);
    await all(); same(list(), [...THEIRS, ...OURS]); same([yellow(), cut()], [['Notes of 1.2\nwaits for you'], [false, false, true, false, true]]);
    same(rows().map((r) => r.title), ['Notes of 1.2\nwaits for you', 'Compare the two parsers\ndone · 2 h', 'Notes of 1.2\nClaude\nopen in acme (desktop) · 3h ago', 'Tidy the tests\nCodex', 'Look at the logs\nClaude\nopen in acme (desktop) · now']);
    same(rows().map((r) => r.querySelectorAll('.ren').length), [0, 0, 2, 2, 2], 'a name and an end there are that window\'s to give');
    // each has a column for all that is in it and no more: one for a ›, which such a row never has, would take the gap
    // before it from the words at its end
    const columns = (r) => [r.ownerDocument.defaultView.getComputedStyle(r).gridTemplateColumns.split(/ (?![^(]*\))/).length, r.children.length];
    for (const go of [open, all]) { await go(); same(rows().filter((r) => r.closest('.win, .there')).map(columns), Array(4).fill([4, 4])); }
    // a window that isn't joined, by what it wrote of itself
    itsRecord(a.perch, { pid: OTHER, window: 'api', codex: ['t2'], sharing: false }); for (const go of [open, all]) { await go(); same(list()[3], ['codex', 'Tidy the tests', 'open in api (desktop)']); }
    // five to go back to, those that are open elsewhere among them; no row for one that has a tab here
    a.m.store.sessions = [...PAST, ...['t4', 't5', 't6'].map((id) => ({ kind: 'claude', id, title: id, updatedAt: AT }))]; await open(); same(list().slice(2).map((x) => x[1]), ['Notes of 1.2', 'Tidy the tests', 'Look at the logs', 't4', 't5']);
    a.perch.addSession('claude', { resume: 't1', location: 'sidebar' }); await open(); same(list().slice(2).map((x) => x[1]), ['Tidy the tests', 'Look at the logs', 't4', 't5', 't6']); await all(); same(list()[2], ['claude', 'Release notes', 'open · 3h'], 'its own tab comes first');
    same(panel.got.filter((x) => x.type === 'recent').at(-1).windows, a.others.groups());
  });

  // as in the side bar. Of the sessions to go back to, the few that show aren't all that this folder has
  await check('a window on the same desktop in them', async () => {
    const a = await withPast(), SIX = [...PAST, ...['t4', 't5', 't6'].map((id) => ({ kind: 'claude', id, title: id, updatedAt: AT }))], THERE = ['t3', 't6', 't9'].map((id) => row({ sid: id, title: `${id} there`, conversations: [`claude:${id}`] })); a.m.store.sessions = SIX;
    const o = a.office(11, { list: THERE }), { open, all, list } = await itsTab(a), GROUP = ['works (desktop)', ' · 1 chat', [['claude', 't9 there', '']]], box = async () => (await a.perch.pickSession()).items.map((x) => x.label);
    for (const [go, rows] of [[open, 5], [all, 6]]) { await go(); same([list()[0], list().length - 1], [GROUP, rows]); } same((await box()).slice(0, 4), ['works (desktop) · 1 chat', 't9 there', '', 'Release notes']);
    a.says(o, chats(THERE[1])); for (const go of [open, all]) { await go(); same(list()[0][1], 'Release notes'); } same((await box())[0], 'Release notes', 'and no line above the first');
  });

  await check('a click in them, and Enter, open the chat', async () => {
    const a = await withPast(); a.office(11, { list: [A1, A2] }); const { open, all, rowNamed, settled, $ } = await itsTab(a), opened = () => a.tabs.all().map((t) => [t.sid, t.panel.reveals]);
    await open(); rowNamed('Compare the two parsers').click(); await settled(); same([opened(), $('#menu')], [[['a2', 0]], undefined]);
    await open(); press(rowNamed('Notes of 1.2'), 'Enter'); await settled(); same([opened(), $('#menu')], [[['a2', 0], ['a1', 0]], undefined]);
    await all(); rowNamed('Compare the two parsers').click(); await settled(); same([opened(), $('#menu')], [[['a2', 1], ['a1', 0]], undefined], 'the tab that is there');
    await all(); press(rowNamed('Notes of 1.2'), 'Enter'); await settled(); same(opened(), [['a2', 1], ['a1', 1]]);
  });

  await check('they stay as they opened, for the keys too', async () => {
    const a = await withPast(), o = a.office(11, { list: [A1, A2] }), { panel, open, all, list, rows, rowNamed, settled, focus, $ } = await itsTab(a);
    for (const go of [open, all]) { a.says(o, chats(A1, A2)); await go(); const was = list(); a.says(o, chats({ ...A1, state: 'working' })); await settled(); same(list(), was); await go(); same(list()[0], ['works (desktop)', ' · 1 chat', [['claude', 'Notes of 1.2', 'working']]]); }
    // the keys, from this folder's first row up to the profiles, and down again
    a.says(o, chats(A1, A2)); await open(); const [one, two, own] = rows(), up = () => { press(focus(), 'ArrowUp'); return focus(); };
    own.focus(); same([up() === two, up() === one, up().matches('.has-sub')], [true, true, true]); press(focus(), 'ArrowDown'); assert.strictEqual(focus(), one);
    // drawn again as the profiles change: the same row has the focus, the second of a window's, and of two windows with
    // one chat too
    a.office(12, { list: [A2] }); const { profiles } = panel.lastTabs();
    for (const [i, now] of [[1, []], [2, profiles]]) { await open(); const his = rows()[i]; his.focus(); panel.webview.postMessage({ ...panel.lastTabs(), profiles: now }); await settled(); same([rows().indexOf(focus()), focus() === his, list().length], [i, false, 5]); }
    await all(); press($('#menu .find'), 'ArrowDown'); assert.strictEqual(focus(), rows()[0]);
  });

  await check('the search over every session', async () => {
    const a = await withPast(); twoOthers(a); const { all, list, find, settled, $ } = await itsTab(a), [[name, more, [one, two]]] = THEIRS;
    await all(); find('PARSERS'); same(list(), [[name, more, [two]]]); find('acme'); same(list(), [THEIRS[0], OURS[0], OURS[2]], "by the window's name"); find('notes waits'); same(list(), [[name, more, [one]]], 'by how it stands');
    press($('#menu .find'), 'Enter'); await settled(); same(a.tabs.all().map((t) => t.sid), ['a1'], 'Enter: the row on top');
    await all(); find('zzz'); same(list(), ['No session matches.']); find(''); same(list(), [...THEIRS, ...OURS]);
    // none in this folder: said, below them; and what is typed is looked for all the same
    a.m.store.sessions = []; await all(); same(list(), [...THEIRS, 'No past sessions in this folder.']); find('zzz'); same(list(), ['No session matches.', 'No past sessions in this folder.']);
  });

  await check("VS Code's box has them first too", async () => {
    const a = await withPast(), { m, perch } = a, Separator = -1, said = (box) => box.items.map((x) => (x.kind === Separator ? x.label : [x.label, x.description, (x.buttons || []).length])); twoOthers(a);
    const box = await m.commands['perch.sessions'](), FIRST = [
      'acme (desktop) · 2 chats, 1 waits for you', ['Notes of 1.2', 'waits for you', 0], ['Compare the two parsers', 'done · 2 h', 0],
      'works (desktop)', ['Runs Agentic Works 1.9.0: update this window to see its chats.', undefined, 0], ''], OWN = [['Notes of 1.2', 'Claude · 3h · open in acme (desktop)', 2], ['Tidy the tests', 'Codex · 2d', 2], ['Look at the logs', 'Claude · now · open in acme (desktop)', 2]];
    same(said(box), [...FIRST, ...OWN]); same([1, 2, 6, 7].map((i) => box.items[i].iconPath), ['claude', 'codex', 'claude', 'codex'].map((kind) => perch.stillIcon(kind)));
    box.choose((x) => x.label.startsWith('Runs')); same([box.shown, a.tabs.all().length, a.ui.panels.length], [true, 0, 0], 'a line on why is no row to open');
    box.choose((x) => x.label.startsWith('Compare')); await flush(); same([box.shown, a.tabs.all().map((t) => t.sid)], [false, ['a2']]);
    // with no tab open, below the rows of a new one
    a.tabs.get('a2').panel.dispose(); same(said(await m.commands['perch.open']()).slice(2), [...FIRST, ...OWN]);
  });

  // the chat of a tab here has gone on in its other agent in the window before this one, by the same id. Of the session
  // that this tab has, the lists say that it is open here, though that chat had it too
  await check('a session of a tab here that a chat there had before', async () => {
    const a = await withPast(), s = a.perch.addSession('claude', { resume: 't1', title: 'Release notes' }), OPEN = ['claude', 'Release notes', 'open · 3h']; a.office(11, { list: [{ ...A2, sid: s.id, conversations: ['codex:t9', 'claude:t1'] }] });
    const side = await sideBar(a), { all, list } = await itsTab(a), top = [['works (desktop)', ' · 1 chat', [['codex', 'Compare the two parsers', 'done · 2 h']]], OPEN]; await all();
    same([side.list().slice(0, 2), list().slice(0, 2), (await a.perch.pickSession()).items[3].description], [top, top, 'Claude · 3h · open']);
    a.perch.publishOpen(true); await side.settled(); same(side.list().slice(0, 2), top, 'nor as that window is told of anew');
  });

  await check('one with no name, there and here', async () => {
    const a = await withPast(), NONE = '(untitled)', all = [['works (desktop)', ' · 1 chat', [['claude', NONE, '']]], ['codex', NONE, '2d']]; a.m.store.sessions = [{ ...PAST[1], title: '' }]; a.office(11, { list: [row({ sid: 'a1', title: '' })] });
    const side = await sideBar(a), { open, list } = await itsTab(a); await open(); same([side.list(), list(), (await a.perch.pickSession()).items[1].label], [all, all, NONE]);
  });

  await check('with no other window they are as they were', async () => {
    const a = await withPast(), { panel, open, all } = await itsTab(a), told = () => JSON.stringify(panel.got.filter((x) => /^(recent|allSessions)$/.test(x.type)).slice(-2)); await all();
    const plain = told(); same(JSON.parse(plain).map((x) => [Object.keys(x), Object.keys(x.rows[0])]), [[['type', 'rows', 'failed'], ['key', 'kind', 'title', 'when']], [['type', 'rows', 'failed'], ['key', 'kind', 'title', 'how', 'when', 'open', 'tab']]]);
    a.m.changeConfig({ 'otherWindows.enabled': false }); itsRecord(a.perch, { pid: OTHER, sessions: ['t1'] }); await open(); await all(); same(told(), plain, '… and with the setting off here');
  });

  // over real windows: he clicks in the web window, on what each of the three windows runs
  await over('a chat shows where he clicked', { third: { remote: 'ssh-remote+acme' } }, async ({ office, web, third }) => {
    const chat = (x, title) => x.run((w, name) => w.chat({ title: name }), title), [notes, login, parsers] = [await chat(office, 'Release notes'), await chat(web, 'Fix the login page'), await chat(third, 'Compare the two parsers')];
    for (const x of [office, web]) await x.until((w) => w.perch.others.groups().length === 2);
    /** The list that the title bar's + opens over chat `sid`'s tab in the web window, and a click on a row there. */
    const plus = (sid) => web.run(async (w, id) => { await w.page(id).settled(); w.commands['perch.new'](); }, sid).then(() => web.until((w, id) => { const all = w.page(id).$$('#menu .win .l'); return all.length && all.map((n) => n.textContent).sort(); }, sid));   // in whichever order it met the two
    const picks = (sid, title) => web.run((w, id, name) => { w.page(id).$$('#menu .win .it').find((r) => r.querySelector('.l').textContent === name).click(); }, sid, title);
    const tabs = () => web.run((w) => w.screen().tabs.map((t) => [t.title, t.viewType, t.active, t.reveals]));
    same(await plus(login), ['Compare the two parsers', 'Release notes']); await picks(login, 'Release notes'); await web.until((w, id) => w.perch.others.tabs.get(id)?.panel.webview.html, notes);
    same(await tabs(), [['Fix the login page', 'perch.session', false, 0], ['Release notes', 'perch.shared', true, 0]]);
    // from that tab, whose lists are the office's: this very window's chat comes to the front here, and the third
    // window's opens here. Nothing shows at the office
    const was = await office.run((w) => w.screen());
    same(await plus(notes), ['Compare the two parsers', 'Fix the login page']); await picks(notes, 'Fix the login page'); await web.until((w, id) => w.perch.panels.get(id).panel.active, login);
    same(await tabs(), [['Fix the login page', 'perch.session', true, 1], ['Release notes', 'perch.shared', false, 0]]);
    await web.run((w, id) => { w.perch.others.tabs.get(id).panel.show(true, true); }, notes); await plus(notes); await picks(notes, 'Compare the two parsers'); await web.until((w, id) => !!w.perch.others.tabs.get(id), parsers);
    same((await tabs()).slice(2), [['Compare the two parsers', 'perch.shared', true, 0]]); same(await office.run((w) => w.screen()), was);
    // a list drawn before the chat was closed there: its tab says so
    await web.run((w, [a, b]) => { w.perch.others.tabs.get(a).panel.dispose(); w.perch.panels.get(b).panel.show(true, true); }, [notes, login]); await plus(login); await office.run((w, id) => { w.perch.closeSession(id); }, notes);
    await web.until((w) => w.perch.others.groups().length === 1); await picks(login, 'Release notes'); await web.until((w, id) => !!w.perch.others.tabs.get(id), notes); same((await web.until((w, id) => w.page(id).strip(), notes))[0], 'This chat was closed in works (desktop).');
    // and one that he closed here himself, in the list of a tab on another's, which has it still: a line says so
    await web.run((w, id) => { w.perch.others.tabs.get(id).panel.show(true, true); }, parsers); same(await plus(parsers), ['Fix the login page']); await web.run((w, id) => { w.perch.closeSession(id); }, login);
    const now = await tabs(); await picks(parsers, 'Fix the login page'); same([await web.until((w) => w.ui.warnings.length && w.ui.warnings), await tabs()], [['That chat was closed.'], now]);
  });
}

// ---- a session of this folder, and the one that made a pull request, where another window has it

const ASKED = 'This chat is open in api (desktop). Opening it here too starts a second agent on the same conversation.', TOO = 'Open Here Too';
/** A window named api that isn't joined runs the conversation `id`, by its record and its claim; `over()` ends that. */
function holds(perch, id) {
  const has = (sessions) => itsRecord(perch, { pid: OTHER, window: 'api', sessions, sharing: false }), its = createChatClaims({ dir: perch.chatClaimsDir(), me: { pid: OTHER, window: 'api', how: 'desktop' } });
  has([id]); its.take({ kind: 'claude', id, sid: 'x1' });
  return { over() { has([]); its.dropAll(); } };
}
/** What `a` has open: the conversations of its own tabs, and its tabs on other windows' chats, each with how often it
 *  was brought back to the front. */
const own = ({ perch }) => perch.sessions.map((s) => s.agentSessionId).filter(Boolean), sharedIn = ({ tabs }) => tabs.all().map((t) => [t.sid, t.panel.reveals]);
/** The places that he goes back to a session of this folder from: each gives what does it, for the one of Claude's with
 *  that id. */
const BACK = {
  'the side bar': async (a) => { const { v, settled } = await sideBar(a); return async (id) => { v.fire({ type: 'openPast', key: `claude:${id}` }); await settled(); }; },
  'the list of a tab': async (a) => { const { panel, all, settled } = await itsTab(a); return async (id) => { await all(); panel.fire({ type: 'openRecent', key: `claude:${id}` }); await settled(); }; },
  "VS Code's box": async (a) => async (id) => { (await a.perch.pickSession()).choose((x) => x.past?.id === id); await flush(); },
};
const T1 = { kind: 'claude', id: 't1', title: 'Release notes' };
/** The records of Claude's sessions `ids` are on this machine's disk, from a folder that is there. */
function onDisk({ perch }, ...ids) {
  const dir = path.join(perch.claudeProjects(), '-work-app');
  fs.mkdirSync(dir, { recursive: true });
  for (const id of ids) fs.writeFileSync(path.join(dir, `${id}.jsonl`), `${JSON.stringify({ type: 'user', cwd: os.tmpdir(), message: { content: 'hi' } })}\n`);
}
/** The tab on chat `sid` of the window `o` gets its page: what has been put in its box from here, and how. */
const added = (a, o, sid) => { a.pageCame(o, sid); a.starts(o, sid); return o.sent.filter((x) => x.t === 'add').map(({ text, how }) => [text, how]); };
const PR = 'https://github.com/acme/app/pull/7';

async function backToASession() {
  for (const [place, from] of Object.entries(BACK)) {
    await check(`back to a session that another window has, from ${place}`, async () => {
      const a = await withPast(), { perch, ui, tabs } = a, o = a.office(11, { list: [A1, A2] }), goes = await from(a);
      await goes('t1'); same([sharedIn(a), own(a)], [[['a1', 0]], []]); await goes('t3'); same([sharedIn(a), own(a)], [[['a1', 0], ['a2', 0]], []], 'one that a chat there ran before');
      // a tab of this window's own comes first; then the shared one that is there, also with its window gone
      const mine = perch.addSession('claude', { resume: 't1' }); await goes('t1'); same([sharedIn(a), own(a)], [[['a1', 0], ['a2', 0]], ['t1']]); perch.closeSession(mine.id);
      await goes('t1'); same(sharedIn(a), [['a1', 1], ['a2', 0]]); a.goes(o, { dead: true }); await goes('t1'); same([sharedIn(a), own(a), ui.warnings], [[['a1', 2], ['a2', 0]], [], []]); tabs.get('a1').panel.dispose();
      // one whose chats can't be shown here: he is asked first, and nothing opens unless he says yes
      holds(perch, 't1'); await goes('t1'); same([ui.warnings.splice(0), ui.buttons.at(-1)[1], own(a)], [[ASKED], [TOO], []]);
      ui.answers.push(TOO); await goes('t1'); same([ui.warnings.splice(0), own(a)], [[ASKED], ['t1']]);
      const t = perch.sessions.at(-1); t.send('go on'); await flush(); same([!!t.agent, ui.warnings], [true, []], 'he has said yes: his message goes, unasked');
    });
  }

  // he takes his time to answer: how things stand is looked at again
  await check('what has come of it while he was asked', async () => {
    for (const [what, comes, there, here] of [
      ['its chat can be shown', (a) => { a.office(OTHER, { window: 'api', list: [A1] }); }, [['a1', 0]], []],
      ['a tab here has it', (a) => { a.perch.addSession('claude', { resume: 't1' }); }, [], [['t1', false]]],
      ['no window has it', (a, its) => { its.over(); }, [], [['t1', false]]],
    ]) {
      const a = await withPast(), its = holds(a.perch, 't1'); let says; a.ui.answers.push(new Promise((r) => { says = r; }));
      a.perch.resumeSession(T1); comes(a, its); says(TOO); await flush(); await flush(); same([sharedIn(a), a.perch.sessions.map((s) => [s.agentSessionId, s.anyway])], [there, here], what);
    }
    // the side bar he clicked in has it as his own once he has said yes
    const a = await withPast(), { v, settled, rowNamed } = await sideBar(a); holds(a.perch, 't1'); let says; a.ui.answers.push(new Promise((r) => { says = r; }));
    v.fire({ type: 'openPast', key: 'claude:t1' }); await settled(); says(TOO); await settled(); same(endOf(rowNamed('Release notes')), 'open · 3h');
  });

  // the tab that this window has on it, of a window that has gone, is none for a page of another window
  await check('a click in a page of this window that another one shows', async () => {
    const a = await withPast(), { perch } = a, o = a.office(11, { list: [A1] }), shows = [], there = { showChat: (x) => { shows.push(x); } }; a.others.open(11, 'a1');
    perch.resumeSession(T1, there); a.goes(o, { dead: true }); perch.resumeSession(T1, there); same([shows.map((x) => [x.pid, x.sid]), own(a), sharedIn(a)], [[[11, 'a1'], [undefined, perch.sessions[0].id]], ['t1'], [['a1', 0]]]);
  });

  await check('with the setting off here, a click still asks', async () => {
    const a = await withPast({ config: { 'otherWindows.enabled': false } }); holds(a.perch, 't1'); a.perch.resumeSession(T1); await flush(); same([a.ui.warnings, own(a)], [[ASKED], []]);
    a.perch.resumeSession({ kind: 'codex', id: 't2', title: 'Tidy the tests' }); same([a.ui.warnings.length, own(a)], [1, ['t2']], 'one that no other has opens as ever');
  });

  await check("a pull request's chat that another window has", async () => {
    const a = await withPast(), { perch, ui, tabs, m } = a, o = a.office(11, { list: [A1, A2] }), opens = (session, x) => m.commands['perch.openPrSession']({ url: PR, session, ...x }); onDisk(a, 't1', 't3', 't5', 't9');
    same([await opens('t1', { fill: 'Fix the check' }), sharedIn(a), own(a)], ['tab', [['a1', 0]], []]); same(added(a, o, 'a1'), [['Fix the check', 'append']], 'its words at the end of the box');
    same([await opens('t3'), await opens('t1'), sharedIn(a)], ['tab', 'tab', [['a1', 1], ['a2', 0]]], 'one that a chat there ran before; and the tab that is there');
    const mine = perch.addSession('claude', { resume: 't1' }); same([await opens('t1'), sharedIn(a)], ['tab', [['a1', 1], ['a2', 0]]], 'its own tab comes first'); perch.closeSession(mine.id);
    // kestrel opens GitHub on 'none': where he says no to a second agent, nothing more is to open
    holds(perch, 't5'); same([await opens('t5'), own(a), ui.warnings.splice(0)], ['tab', [], [ASKED]]);
    ui.answers.push(TOO); same([await opens('t5', { fill: 'Go on' }), own(a), perch.sessions.at(-1).anyway, ui.warnings.splice(0)], ['resumed', ['t5'], true, [ASKED]]); same(tabs.all().length, 2);
    // the chat of a2 is Codex's, by such an id; and Claude's with that one is nobody's
    same([await opens('t9'), own(a), perch.sessions.at(-1).anyway, ui.warnings], ['resumed', ['t5', 't9'], false, []]);
    // its window is joined while he is asked
    const b = await withPast(); onDisk(b, 't1'); holds(b.perch, 't1'); b.ui.answers.push({ then(says) { b.office(OTHER, { window: 'api', list: [A1] }); says(TOO); } });
    same([await b.m.commands['perch.openPrSession']({ url: PR, session: 't1' }), b.ui.warnings, sharedIn(b), own(b)], ['tab', [ASKED], [['a1', 0]], []]);
  });

  // over real windows: the list in a shared tab is the office's, and so is a session that opens from it; he is asked
  // where he clicked
  const records = ownRecords();   // the machine's, for both
  await over('a session opened from a shared tab', { office: { ...records, past: { sessions: PAST } }, web: records }, async ({ office, web }) => {
    const sid = await office.run((w) => w.chat({ title: 'Fix the login page' })); await web.until((w) => w.perch.others.groups().length === 1);
    await web.run((w, id) => { w.perch.others.open(w.perch.others.groups()[0].pid, id); w.page(id); }, sid); await web.until((w, id) => w.got(id).some((m) => m.type === 'tabs'), sid);
    ItemChats.publishOpen(await office.run((w) => w.perch.openTabsDir()), { pid: process.pid, window: 'api', how: 'desktop', sessions: ['t1'], codex: [], tabs: [], claims: true, sharing: false });
    await web.run(async (w, id) => { await w.page(id).settled(); w.commands['perch.sessions'](); }, sid);
    same(await web.until((w, id) => { const rows = w.page(id).$$('#menu .allbox .it .hint'); return rows.length && rows.map((r) => r.textContent); }, sid), ['open in api (desktop)', '2d', 'now']);
    await web.run((w, id) => { w.ui.answers.push('Open Here Too'); w.page(id).$('#menu .allbox .it').click(); }, sid);
    const made = await office.until((w) => w.perch.sessions.find((s) => s.agentSessionId === 't1')?.id); await web.until((w, id) => !!w.perch.others.tabs.get(id), made);
    same([await web.run((w) => w.ui.warnings), await office.run((w) => w.ui.warnings), await office.run((w, id) => w.perch.get(id).anyway, made)], [[ASKED], [], true]);
  });
}

// ---- Ask, on a ticket, a message or a pull request whose chat another window has

const KEY = 'jira:DEMO-1', THE_PR = 'pr:acme/app#7', LINE = "About Kim's message at 10:41:";
const TLDR = { lines: ['The release waits for one review.', 'Kim has it.'], count: 4, unit: 'message', to: new Date(AT - HOUR).toISOString(), at: new Date(AT).toISOString() };
const ITS = row({ sid: 'a3', title: 'DEMO-1', conversations: ['claude:t4'], item: KEY });   // the ticket's chat, in another window
/** A window with those sessions, and `ask(x)` in it, on that ticket unless `x` says otherwise. `kept()` is what it has
 *  on record of the items: whose chat is which session. */
async function asker() {
  const a = await withPast(), { m } = a, recs = ItemChats.records(m.globalState), put = (session, key = KEY) => recs.put(key, { session, dir: os.tmpdir(), title: 'DEMO-1', at: AT });
  const kept = () => Object.entries(m.globalState._dump()).filter(([k]) => k.startsWith(ItemChats.RECORD_PREFIX)).map(([k, { session }]) => [k.slice(ItemChats.RECORD_PREFIX.length), session]);
  return { ...a, recs, put, kept, ask: (x) => m.commands['perch.openItemChat']({ key: KEY, name: 'DEMO-1', ...x }) };
}

async function askOnAnItem() {
  await check("Ask shows the item's chat in another window", async () => {
    const a = await asker(), o = a.office(11, { list: [A1, ITS] });
    same([await a.ask({ fill: LINE, tldr: TLDR }), sharedIn(a), own(a), a.kept()], [{ result: 'opened', filled: true }, [['a3', 0]], [], []]);
    same(added(a, o, 'a3'), [[LINE, 'fill']]); const asked = () => o.sent.filter((x) => x.t === 'do'); same(asked(), [{ t: 'do', chat: 'a3', run: 'tldr', args: { tldr: TLDR } }], 'only its own window draws it');
    // its tab in front already is named, as showing it changes little; with nothing to put there, nothing goes
    same([await a.ask(), sharedIn(a)], [{ result: 'opened', inFront: 'DEMO-1' }, [['a3', 1]]]); a.tabs.get('a3').panel.show(false, false); same([await a.ask({ tldr: { ...TLDR, count: 0 } }), sharedIn(a), asked().length], [{ result: 'opened' }, [['a3', 2]], 1]);
    assert(!a.ui.traces.some((l) => /one review|Kim's message/.test(l)), 'nothing of what they say is in the log');
    // one that waits there for its first message
    const b = await asker(); b.office(11, { list: [row({ sid: 'a4', title: 'DEMO-1', item: KEY, blank: true })] }); same([await b.ask(), sharedIn(b), b.perch.sessions.length], [{ result: 'opened' }, [['a4', 0]], 0]);
  });

  await check('Ask, and the page that he asks from is in front of it again', async () => {
    // VS Code's own doing, seconds later still on a busy machine (note 221): the focus of the chat's page is his all the same
    for (const [input, his] of [[{ viewType: 'mainThreadWebview-acme.ticket' }, [{ type: 'frame', inFront: 1 }]], [{ uri: {} }, []]]) {
      const a = await asker(); let on = 0; a.perch.now = () => AT + on; a.office(11, { list: [ITS] }); await a.ask(); const { panel } = a.tabs.get('a3');
      on = 4999; a.ui.group = () => ({ activeTab: { input } }); panel.show(true, false); panel.fire({ type: 'frame', focused: 1 }); same(panel.got.filter((x) => x.inFront), his);
    }
  });

  await check("which of an item's chats Ask shows", async () => {
    // one that runs in another window, before a closed one that this window has on record: that stays there, for when
    // the other has gone; its own tab on it, or one that waits for the first message, before either
    const a = await asker(), o = a.office(11, { list: [ITS] }); onDisk(a, 't3'); await a.put('t3');
    same([await a.ask(), sharedIn(a), own(a), a.kept()], [{ result: 'opened' }, [['a3', 0]], [], [[KEY, 't3']]]);
    a.goes(o, { dead: true }); same([await a.ask(), own(a)], [{ result: 'opened' }, ['t3']]); a.office(12, { list: [ITS] }); same([await a.ask(), sharedIn(a)], [{ result: 'opened', inFront: 'Look at the logs' }, [['a3', 0]]]);
    const b = await asker(); same(await b.ask(), { result: 'created' }); b.office(11, { list: [ITS] }); same([await b.ask(), sharedIn(b), b.perch.sessions.length], [{ result: 'opened', inFront: 'DEMO-1' }, [], 1]);
    // not one that was found to have only mentioned the pull request, whatever it runs by now
    const c = await asker(); c.office(11, { list: [row({ sid: 'a4', conversations: ['claude:t5', 'claude:t4'], item: THE_PR })] }); await c.recs.refuse(THE_PR, 't4'); same([await c.ask({ key: THE_PR }), sharedIn(c)], [{ result: 'created' }, []]);
  });

  await check('Ask on an item whose session another window has', async () => {
    // on record here, its transcript not written yet; and written, a chat there having gone on from it
    const a = await asker(); a.office(11, { list: [A1, A2] }); await a.put('t1'); same([await a.ask(), sharedIn(a)], [{ result: 'opened' }, [['a1', 0]]]);
    onDisk(a, 't3'); await a.put('t3'); same([await a.ask({ fill: LINE }), sharedIn(a), own(a), a.kept()], [{ result: 'opened', filled: true }, [['a1', 0], ['a2', 0]], [], [[KEY, 't3']]]);
    // the one that made the pull request; none is looked for where that is another's
    const b = await asker(), pr = { url: PR, session: 't1' }; b.office(11, { list: [A1, A2] }); onDisk(b, 't1');
    same([await b.ask({ key: THE_PR, pr }), sharedIn(b), own(b), b.kept()], [{ result: 'opened' }, [['a1', 0]], [], []]); same([await b.ask({ key: THE_PR, pr: { ...pr, mine: false } }), sharedIn(b)], [{ result: 'created' }, [['a1', 0]]]);
  });

  await check("Ask where the item's chat can't be shown", async () => {
    // that window is named, as ever, and he isn't asked
    for (const written of [false, true]) {
      const a = await asker(); holds(a.perch, 't1'); if (written) onDisk(a, 't1'); await a.put('t1');
      same([await a.ask({ fill: LINE, tldr: TLDR }), a.perch.sessions.length, sharedIn(a), a.ui.warnings, a.kept()], [{ result: 'elsewhere', window: 'api' }, 0, [], [], [[KEY, 't1']]]);
    }
    // the one that made the pull request goes on record all the same, for when that window has closed
    const b = await asker(); holds(b.perch, 't1'); onDisk(b, 't1'); same([await b.ask({ key: THE_PR, pr: { url: PR, session: 't1' } }), own(b), b.kept()], [{ result: 'elsewhere', window: 'api' }, [], [[THE_PR, 't1']]]);
    // the tab that is here on it says itself what has become of its window
    const a = await asker(), o = a.office(11, { list: [A1] }); onDisk(a, 't1'); await a.put('t1'); await a.ask(); a.goes(o, { dead: true }); same([await a.ask({ tldr: TLDR }), sharedIn(a), own(a)], [{ result: 'opened', inFront: 'Notes of 1.2' }, [['a1', 1]], []]);
  });

  await check("a tab that has read an item which has another window's chat", async () => {
    const a = await asker(), { perch, ui } = a; a.office(11, { list: [ITS] }); ui.commandAnswers = { 'jay.itemChatOfFile': () => ({ key: KEY, name: 'DEMO-1' }) };
    const reads = async (id) => { const s = perch.addSession('claude', { resume: id }); await perch.itemFromReads(s, { reads: ['/work/DEMO-1.jira'], front: '' }); return [s.title, s.itemKey, ui.traces.at(-1).split('item from reads ')[1]]; };
    same([await reads('t8'), a.kept()], [['DEMO-1', '', `${KEY}: "DEMO-1", the name only (its chat is open in works (desktop))`], []]);
    await a.recs.refuse(KEY, 't4'); same([await reads('t9'), a.kept()], [['DEMO-1', KEY, `${KEY}: "DEMO-1", now its chat`], [[KEY, 't9']]], "that one was found not to be the item's");
  });

  // over real windows, one ticket: its chat is made at the office, and waits there for its first message
  await over("Ask on an item whose chat is another window's", {}, async ({ office, web }) => {
    const item = { key: KEY, name: 'DEMO-1', about: 'About DEMO-1.' }, tldr = TLDR, ask = (x, spec) => x.run((w, s) => w.commands['perch.openItemChat'](s), { ...item, ...spec });
    same(await ask(office), { result: 'created' }); const sid = await office.run((w) => w.perch.sessions[0].id); await web.until((w) => w.perch.others.groups().length === 1);
    const kept = await web.run((w) => w.globalState._dump()); same(await ask(web, { fill: LINE }), { result: 'opened', filled: true });
    const box = () => web.until((w, id) => { const page = w.page(id); return page.$('#input')?.value && page.box()[0]; }, sid); same(await box(), LINE);
    // a line more goes below what he has typed; the TL;DR is in the chat, so in both windows
    await web.run((w, id) => { w.page(id).type('Look at this'); }, sid); same(await ask(web, { fill: LINE, tldr }), { result: 'opened', inFront: 'DEMO-1', filled: true });
    same(await web.until((w, id, line) => { const [words] = w.page(id).box(); return words.includes(line) && words; }, sid, LINE), `Look at this\n${LINE}`);
    same(await web.until((w, id) => { const said = w.page(id).$('.log')?.textContent; return said?.includes('Kim has it.') && w.page(id).lines(); }, sid), ['TL;DR']);
    same(await office.run((w, id) => [w.perch.get(id).tldr, w.perch.get(id).history.filter((h) => h.kind === 'tldr').length, w.perch.sessions.length], sid), [TLDR, 1, 1]);
    same([await web.run((w) => w.globalState._dump()), await web.run((w) => w.perch.sessions.length)], [kept, 0], 'nothing is kept of it here');
  });
}

// ---- a new name, and Delete, for a session of this folder that another window has

const FIRST = (said) => `It's open in ${said}. Close it there first.`, rowOf = ({ $ }, id) => $(`[data-id="all:claude:${id}"]`), lineOf = (r) => r.querySelector('.d.err')?.textContent || '';
/** The places that give one a new name: each gives what does it, for the one of Claude's with that id: a promise of
 *  what its row says then, and why it isn't its name. */
const RENAMES = {
  'the side bar': async (a) => { const { v, $$, settled } = await sideBar(a); return async (id, name) => { a.ui.inputs.push(name); v.fire({ type: 'renamePast', key: `claude:${id}` }); await settled(); await settled(); return [$$('#past .rows > .row')[{ t1: 0, t3: 2 }[id]].querySelector('.t').textContent, a.ui.errors.splice(0).join()]; }; },
  'the list of a tab': async (a) => { const tab = await itsTab(a); await tab.all(); return async (id, name) => { const r = rowOf(tab, id); press(r, 'F2'); r.querySelector('input').value = name; press(r.querySelector('input'), 'Enter'); await tab.settled(); await tab.settled(); return [r.querySelector('.l').textContent, lineOf(r)]; }; },
  "VS Code's box": async (a) => async (id, name) => { a.ui.inputs.push(name); await (await a.perch.pickSession()).press((x) => x.past?.id === id, 0); return [a.ui.lists.at(-1).items.find((x) => x.past?.id === id).label, a.ui.errors.splice(0).join()]; },
};
/** Those that delete one, asked first: a promise of whether he was, and of why it is there still. */
const DELETES = {
  'the list of a tab': async (a) => { const tab = await itsTab(a); return async (id) => { await tab.all(); const r = rowOf(tab, id); press(r, 'Delete'); const asks = r.querySelector('.yes'); if (asks) asks.click(); await tab.settled(); await tab.settled(); return [!!asks, r.isConnected ? lineOf(r) : '']; }; },
  "VS Code's box": async (a) => async (id) => { a.ui.answers.push('Delete'); await (await a.perch.pickSession()).press((x) => x.past?.id === id, 1); a.ui.answers.length = 0; return [a.ui.warnings.splice(0).length > 0, a.ui.errors.splice(0).join()]; },
};
const written = ({ m: { store } }) => store.renamed.splice(0).map((x) => x.slice(0, 3)), removed = ({ m: { store } }) => store.deleted.splice(0).map((x) => x.slice(0, 2));

async function namesAndDelete() {
  for (const [place, from] of Object.entries(RENAMES)) {
    await check(`a new name for a session that another window has, from ${place}`, async () => {
      const a = await withPast(), { perch } = a, o = a.office(11, { window: 'acme', list: [A1, A2] }), names = await from(a), sent = () => o.sent.splice(0), why = (said) => (place === 'the list of a tab' ? '' : 'Perch: ') + FIRST(said);
      // that window gives its chat the name; here its row has that at once, and so has its group
      same([await names('t1', '  Notes  of 1.3 '), sent(), written(a)], [['Notes of 1.3', ''], [{ t: 'do', chat: 'a1', run: 'setTitle', args: { title: 'Notes of 1.3' } }], []]); same(a.others.groups()[0].rows.map((r) => r.title), ['Notes of 1.3', 'Compare the two parsers']);
      same([await names('t3', 'The logs again'), sent(), written(a)], [['The logs again', ''], [], [['claude', 't3', 'The logs again']]], "one that a chat there ran before: that chat's name is another");
      const mine = perch.addSession('claude', { resume: 't1' }); same([await names('t1', 'Mine'), mine.title, sent(), written(a)], [['Mine', ''], 'Mine', [], [['claude', 't1', 'Mine']]], 'its own tab comes first'); perch.closeSession(mine.id);
      // where it can't be told, nothing has the name
      o.here = false; const [name, said] = await names('t1', 'Notes of 1.4'); same([name === 'Notes of 1.4', said, written(a)], [false, why('acme (desktop)'), []]);
      a.goes(o, { dead: true }); itsRecord(perch, { pid: OTHER, window: 'api', sessions: ['t1'], sharing: false }); same([(await names('t1', 'Notes of 1.4'))[1], written(a)], [why('api (desktop)'), []]);
      itsRecord(perch, { pid: OTHER }); same([await names('t1', 'Notes of 1.4'), written(a)], [['Notes of 1.4', ''], [['claude', 't1', 'Notes of 1.4']]], 'open nowhere else: as ever');
    });
  }

  for (const [place, from] of Object.entries(DELETES)) {
    await check(`a session that another window has is not deleted, from ${place}`, async () => {
      const a = await withPast(), { perch } = a, o = a.office(11, { window: 'acme', list: [A1, A2] }), deletes = await from(a), why = (said) => (place === 'the list of a tab' ? '' : 'Perch: ') + FIRST(said);
      for (const id of ['t1', 't3']) same([await deletes(id), removed(a)], [[false, why('acme (desktop)')], []], id);
      a.goes(o, { dead: true }); itsRecord(perch, { pid: OTHER, window: 'api', sessions: ['t1'], sharing: false }); same([await deletes('t1'), removed(a)], [[false, why('api (desktop)')], []]); itsRecord(perch, { pid: OTHER });
      // one that a window has claimed, and that no list has yet
      const their = createChatClaims({ dir: perch.chatClaimsDir(), me: { pid: OTHER, window: 'api', how: 'desktop' } }); their.take({ kind: 'claude', id: 't1', sid: 'x1' }); same([(await deletes('t1'))[1], removed(a)], [why('api (desktop)'), []]); their.dropAll();
      same([await deletes('t1'), removed(a)], [[true, ''], [['claude', 't1']]], 'open nowhere else: as ever');
    });
  }

  await check('Delete looks again once he has answered', async () => {
    const a = await withPast(); let says; a.ui.answers.push(new Promise((r) => { says = r; })); const box = await a.perch.pickSession(), done = box.press((x) => x.past?.id === 't1', 1);
    await flush(); a.office(11, { list: [A1] }); says('Delete'); await done; same([a.ui.warnings, a.ui.errors, removed(a)], [['Delete "Release notes"?'], [`Perch: ${FIRST('works (desktop)')}`], []]);
    const b = await withPast(), tab = await itsTab(b); await tab.all(); const r = rowOf(tab, 't1'); press(r, 'Delete'); b.office(11, { list: [A1] }); r.querySelector('.yes').click(); await tab.settled(); same([lineOf(r), removed(b)], [FIRST('works (desktop)'), []]);
  });

  await check('Delete, with a tab of its own on it too', async () => {
    const a = await withPast(), { perch } = a, mine = perch.addSession('claude', { resume: 't1' }), its = holds(perch, 't1'), there = () => [perch.sessions.includes(mine), removed(a)];
    same([await perch.removePast(T1), there()], [FIRST('api (desktop)'), [true, []]], 'an agent there as well, by its claim'); its.over();
    const o = a.office(11, { list: [A1] }); same([await perch.removePast(T1), there()], [FIRST('works (desktop)'), [true, []]], 'by its list'); a.goes(o, { dead: true });
    // a window that has a tab on it and claims nothing, as one with the very same chats may, is in nobody's way
    itsRecord(perch, { pid: OTHER, window: 'api', sessions: ['t1'] }); same([await perch.removePast(T1), there()], ['', [false, [['claude', 't1']]]]);
  });

  // over real windows, each with a tab of its own on a session of the folder: a name from the web window's list for
  // that of the office; and from the list in its shared tab, which is the office's, for its own
  const records = { ...ownRecords(), past: { sessions: PAST } };
  await over("a name, and Delete, for a session that another window's tab has", { office: records, web: records }, async ({ office, web }) => {
    const back = (x, id) => x.run((w, i) => { const s = w.perch.addSession('claude', { resume: i, location: 'editor' }); w.fire(s.id, { type: 'ready' }); return s.id; }, id), its = await back(office, 't3'), mine = await back(web, 't1');
    for (const x of [office, web]) await x.until((w) => w.perch.others.groups().length === 1);
    const list = (sid) => web.run(async (w, id) => { const page = w.page(id); await page.settled(); w.commands['perch.sessions'](); }, sid).then(() => web.until((w, id) => !!w.page(id).$('#menu .allbox .it'), sid));
    const row = (sid, id, key) => web.run((w, s, i, k) => { const { $ } = w.page(s), r = $(`#menu [data-id="all:claude:${i}"]`); r.dispatchEvent(new (r.ownerDocument.defaultView.KeyboardEvent)('keydown', { key: k, bubbles: true, cancelable: true })); }, sid, id, key);
    const types = (sid, name) => web.run((w, s, x) => { const f = w.page(s).$('#menu .editing input'); f.value = x; f.dispatchEvent(new (f.ownerDocument.defaultView.KeyboardEvent)('keydown', { key: 'Enter', bubbles: true, cancelable: true })); }, sid, name);
    const named = (x, id, name) => x.until((w, i, n) => w.perch.get(i).title === n && w.store.renamed.map((r) => r.slice(0, 3)), id, name);
    await list(mine); await row(mine, 't3', 'F2'); await types(mine, 'The logs again'); same(await named(office, its, 'The logs again'), [['claude', 't3', 'The logs again']], "that window's tab, and its record");
    await web.run((w, id) => { w.perch.others.open(w.perch.others.groups()[0].pid, id); w.page(id); }, its); await web.until((w, id) => w.got(id).some((m) => m.type === 'tabs'), its);
    await list(its); await row(its, 't1', 'F2'); await types(its, 'Notes of 1.3'); same(await named(web, mine, 'Notes of 1.3'), [['claude', 't1', 'Notes of 1.3']]);
    await row(its, 't1', 'Delete'); same(await web.until((w, id) => w.page(id).$('#menu [data-id="all:claude:t1"] .d')?.textContent, its), FIRST('works (browser)'));
    same([await office.run((w) => w.store.renamed.length), await office.run((w) => w.store.deleted), await web.run((w) => w.store.deleted)], [1, [], []]);
  });
}

(async () => {
  await inTheModule();
  await inTheSideBar();
  await inTheLists();
  await backToASession();
  await askOnAnItem();
  await namesAndDelete();

  console.log('OTHER CHATS OK');
  process.exitCode = 0;
})().catch((e) => { console.error(`FAILED: ${e.check || ''}\n`, e); process.exit(1); });
