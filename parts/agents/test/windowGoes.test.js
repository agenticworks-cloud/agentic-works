'use strict';
// When a window goes (note 225): a tab on another window's chat while that window is away, as it comes back, and when
// it doesn't. What takes both windows is checked over real ones, each a process of its own, joined by real sockets
// (twoWindows.js); the rest in this process, with a stand-in for the connection (aloneWindow.js). No model calls: the
// agents are fakes.
// a run that stops before it prints 'WINDOW GOES OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { shortTmp } = require('./shortTmp');
// a HOME of its own before anything is required, no folder of a developer's, and never the real windows' sockets
process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-window-goes-'));
for (const k of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'AGENTIC_WORKS_USAGE_DIR', 'AGENTIC_WORKS_LIMITS_DIR', 'AWS_PROFILE', 'AWS_REGION']) delete process.env[k];
const SOCKETS = shortTmp('aw-wg-');
process.env.AW_WINDOWS_DIR = path.join(SOCKETS, 'w');
process.on('exit', () => fs.rmSync(SOCKETS, { recursive: true, force: true }));
process.env.PERCH_RESTORE_GRACE_MS = '40';   // the wait for VS Code to bring back editor tabs, shortened
process.env.PERCH_UNLOCK_DELAY_MS = '5';     // and the wait before a group that a chat's tab has left is unlocked
const { alone, row, WORDS, TABS, TIMES: { look: LOOK, box: BOX } } = require('./aloneWindow');
const { shown } = require('./shownPage');
const { flush } = require('./stubs');
const { twoWindows } = require('./twoWindows');
const { PROFILES, newHome } = require('./groupWindow');
const { ownVersion } = require('../src/codeIndex');
const { GONE_MS, stripOf } = require('../src/sharedTabs');
const { getHtml } = require('../src/webview');
const { NUMBER } = require('../src/windowLink');

const same = assert.deepStrictEqual;

/** One check, by its name, which a failure is told with. */
async function check(name, run) {
  try { await run(); } catch (e) { throw Object.assign(e, { check: name }); }
}

// ---- what a window writes of itself, for those that can't ask it (ItemChats.publishOpen)

/** A folder for what windows keep of themselves beside Claude Code's projects, as install takes it. */
const ownRecords = () => ({ meter: { claudeDir: fs.mkdtempSync(path.join(os.tmpdir(), 'perch-records-')) } });

async function itsRecord() {
  await check('its record', async () => {
    const a = await alone(ownRecords()), { perch, m } = a, file = path.join(perch.openTabsDir(), `${process.pid}.json`);
    const record = () => { const { at, ...x } = JSON.parse(fs.readFileSync(file, 'utf8')); return x; }, now = (x) => ({ pid: process.pid, window: path.basename(process.cwd()), how: 'desktop', sessions: [], codex: [], tabs: [], claims: true, sharing: true, ...x });
    same(record(), now());
    // its chats' tabs as they come and go, wherever they are, and the sessions of each vendor that they have had
    const one = perch.addSession('claude', { name: 'Release notes' }), two = perch.addSession('codex', { location: 'sidebar' }); same(record(), now({ tabs: [one.id, two.id] }));
    one.send('one'); two.send('two'); await flush(); const [s1, s2] = [one, two].map((s) => s.agentSessionId); assert.ok(s1 && s2);
    const both = { sessions: [s1], codex: [s2], tabs: [one.id, two.id] }; same(record(), now(both));
    one.switchVendor('codex', {}); one.send('three'); await flush(); const on = one.agentSessionId; assert.notStrictEqual(on, s1);
    same(record(), now({ ...both, codex: [on, s2] }));
    perch.closeSession(two.id); same(record(), now({ sessions: [s1], codex: [on], tabs: [one.id] }));
    // it is written again only for what it says, whatever else is kept of the chats; and whole, each minute
    const written = () => fs.statSync(file).ino, was = written(); perch.setTitle(one, 'Notes of 1.2'); perch.persist(); same(written(), was);
    perch.publishOpen(true); assert.notStrictEqual(written(), was);
    // the window under another name, or open in another way
    const { workspace, env, UIKind } = m.vscode, last = record(); workspace.name = 'api'; perch.persist(); same(record(), { ...last, window: 'api' });
    // on a workspace file, by the file's name, where VS Code's own has a word of its language after it; over SSH with
    // the computer's, as a folder's has it. An untitled workspace goes by VS Code's name
    const named = (name, file) => { workspace.name = name; workspace.workspaceFile = file && { scheme: 'file', path: file, ...(/^untitled:/.test(file) ? { scheme: 'untitled' } : {}) }; perch.persist(); return record().window; };
    same([named('works (Workspace)', '/home/lee/works/works.code-workspace'), named('works (Arbeitsbereich)', '/home/lee/works/works.code-workspace'), named('a.b (Workspace)', '/w/a.b.code-workspace'),
      named('odd [x] (Workspace)', '/w/odd [x].code-workspace'), named('works (Workspace) [SSH: box]', '/home/lee/works/works.code-workspace'), named('Untitled (Workspace)', 'untitled:1798'), named('api', undefined)],
    ['works', 'works', 'a.b', 'odd [x]', 'works [SSH: box]', 'Untitled (Workspace)', 'api']);
    delete workspace.workspaceFile; delete workspace.name; env.uiKind = UIKind.Web; perch.persist(); same(record(), { ...last, how: 'browser' });
    perch.dispose(); same(fs.existsSync(file), false);
  });

  // those that it has joined find it there as they hear that a connection has ended: why, or nothing
  await check('whether it shares its chats', async () => {
    const a = await alone(ownRecords()), { perch, others, m } = a, found = [], sid = perch.addSession('claude').id;
    const look = (what) => { const { sharing } = require('../src/itemChats').openElsewhere(perch.openTabsDir(), sid, { pid: 1 }); found.push([what, sharing]); };
    for (const what of ['start', 'close']) { const does = others[what]; others[what] = (...x) => { look(what); return does(...x); }; }
    for (const on of [false, true, undefined]) m.changeConfig({ 'otherWindows.enabled': on });
    same(found, [['close', false], ['start', true], ['start', true]]);
    perch.dispose(); same(found.at(-1), ['close', true], 'the window goes');
  });
}

// ---- what the tab says of it (stripOf), and when, over a stand-in for the connection

const SAID = 'works (desktop)', AT = 1.8e12;   // a window's name as the user is told of it, and a clock that stands
const GONE = `${SAID} has closed or is restarting, and its chats with it. What you type stays here.`, CLOSED = `This chat was closed in ${SAID}.`;
const OFF = `${SAID} has stopped sharing its chats. Switch on agents.otherWindows.enabled there to see this one again.`;
const OFF_HERE = "This window doesn't show other windows' chats now: agents.otherWindows.enabled is off here.";
const TALKED = { conversations: ['claude:sess-1', 'codex:sess-0'] };   // what a chat has that went on in Claude (aloneWindow.js, row)
const HERE = { id: 'openHere', label: 'Open It Here' }, TOO = { id: 'openHereToo', label: 'Open Here Too' };
/** The strip `text` as the page is told of it, in the same word that its window has gone; and as it is told once it
 *  knows that. */
const strip = (text, button = null) => ({ ...stripAlone(text, button), gone: true }), stripAlone = (text, button = null) => ({ type: 'frame', strip: { text, button, held: true } });

async function itsStrip() {
  await check('the words of the strip', async () => {
    const of = (state, x) => stripOf({ state, said: SAID, blank: false, version: '1.2.0', mine: '1.1.60', number: NUMBER + 1, late: false, ...x });
    const held = (text, button) => stripAlone(text, button).strip;
    same([of('live'), of('quiet')], [null, { text: `${SAID} isn't answering`, button: null, held: false }]);
    same([of('gone'), of('gone', { late: true })], [held(GONE), held(GONE, HERE)]);
    same(of('closed'), held(CLOSED, HERE));
    // which of the two is to be updated: the one with the lower number, and one from before the numbers, which names
    // no version
    const old = "which can't share its chats with this window's 1.1.60. ";
    same(of('number'), held(`${SAID} runs Agentic Works 1.2.0, ${old}Update this window.`, TOO)); same(of('number', { number: NUMBER - 1 }), held(`${SAID} runs Agentic Works 1.2.0, ${old}Update that one.`, TOO));
    same(of('number', { said: 'works', version: '', number: undefined }), held("works runs an Agentic Works that can't share its chats with this window's 1.1.60. Update that one.", TOO));
    same([of('off'), of('offHere')], [held(OFF, TOO), held(OFF_HERE, TOO)]);
    // where a window that this one can't join has the chat open, it may be running there: so it asks first
    for (const state of ['gone', 'closed']) same(of(state, { late: true, there: true }).button, TOO); same(of('gone', { there: true }).button, null);
    // a chat with no message has nothing to open
    same(of('closed', { blank: true }), held(`This chat was closed in ${SAID} before it had a message.`));
    for (const state of ['gone', 'number', 'off', 'offHere']) same(of(state, { blank: true, late: true, there: true }), { ...of(state), button: null });
    same(GONE_MS, 180000);
  });

  await check('its window goes', async () => {
    const a = await alone({ ...ownRecords(), at: AT }), o = a.office(), { page, sent, told } = a.opens(o), other = a.opens(o, 's2'), third = a.office(12, { list: [] }), its = a.opens(third, 's3'); sent();
    a.goes(o); await a.later(9999); same([told(), other.told()], [[], []], 'nothing of a break under ten seconds');
    // then the strip, once, and in the same word that the messages which that window had are the page's again. A
    // window that has gone takes all its tabs with it, and no other's
    await a.later(1); same([told(), other.told(), its.told()], [[strip(GONE)], [strip(GONE)], []]); await a.later(60000); same([told(), other.told()], [[], []]);
    page.fire({ type: 'send', sid: 's1', text: 'one', n: 4 }); same([told(), sent()], [[{ type: 'frame', got: 4 }], []]);
    page.fire({ type: 'attach', sid: 's1' }); same(a.ui.infos.splice(0), [GONE], 'a click that only that window could answer says why');
    a.perch.dispose();
  });

  await check('its process has gone', async () => {
    const a = await alone({ ...ownRecords(), at: AT }), o = a.office(), { told } = a.opens(o), o2 = a.office(12, { list: [] }), its = a.opens(o2, 's3');
    // known as the connection ends, or a moment later: either way there is nothing to wait for
    a.goes(o, { dead: true }); same([told(), its.told()], [[strip(GONE)], []]);
    a.goes(o2); same(its.told(), []); a.goes(o, { dead: true }); same([told(), its.told()], [[], []]); a.goes(o2, { dead: true }); same([told(), its.told()], [[], [strip(GONE)]]);
    a.perch.dispose();
  });

  await check('it does not answer', async () => {
    const a = await alone({ ...ownRecords(), at: AT }), o = a.office(); same(o.watched, false); const { key, page, sent, told } = a.opens(o), QUIET = stripAlone(`${SAID} isn't answering`); QUIET.strip.held = false;
    // the page works on, and what it says waits for that window
    same(o.watched, true); a.quiet(o, true); same(told(), [QUIET]); page.fire({ type: 'stop', sid: 's1' }); same(sent(), [{ t: 'say', page: key, msg: { type: 'stop', sid: 's1' } }]);
    await a.later(3600000); same(told(), []);
    // so it is with another tab on that window, once the page of that is ready for it; and in one whose script starts
    // anew
    const HTML = '<p>two</p>'; a.others.open(4711, 's2'); a.pageCame(o, 's2', { html: HTML }); const { panel: other } = a.tabs.get('s2'), its = () => other.got.splice(0);
    a.quiet(o, true); same([its(), other.webview.html], [[], HTML]); other.fire({ type: 'ready' }); same(its().filter((x) => 'strip' in x), [QUIET]);
    page.fire({ type: 'ready' }); same(told(), [QUIET]);
    a.quiet(o, false); same([told(), its()], [[{ type: 'frame', strip: null }], [{ type: 'frame', strip: null }]]);
    // it is asked for a sign of life as long as a tab here is on a chat of its, whatever there is of other windows'
    a.opens(a.office(12), 's3'); page.dispose(); same(o.watched, true); other.dispose(); same(o.watched, false);
    a.perch.dispose();
  });

  await check('closed there', async () => {
    const a = await alone({ ...ownRecords(), at: AT }), o = a.office(); a.says(o, { t: 'chats', list: [row({ sid: 's1', ...TALKED }), row({ sid: 's2', blank: true })] });
    // its conversation can be opened here at once, if it has one: an agent that never said which leaves nothing to open
    const EMPTY = `This chat was closed in ${SAID} before it had a message.`;
    for (const [sid, text, button] of [['s1', CLOSED, HERE], ['s2', EMPTY], ['s0', CLOSED]]) {
      const { key, page, told } = a.opens(o, sid); a.says(o, { t: 'ended', page: key }); same([told(), o.watched], [[strip(text, button)], false]); await a.later(3600000); same(told(), []);
      page.fire({ type: 'attach', sid }); same(a.ui.infos.splice(0), [text]);
    }
    // two of three had a message after their tabs opened here, as the list says of each. Their window going is no news
    const three = [['s3', CLOSED, HERE], ['s4', EMPTY], ['s5', CLOSED, HERE]], lists = (of) => { a.says(o, { t: 'chats', list: three.map(([sid, text]) => row({ sid, ...of(text) })) }); };
    lists(() => ({ blank: true })); const tabs = three.map(([sid]) => a.opens(o, sid)); lists((text) => (text === CLOSED ? TALKED : { blank: true }));
    tabs.forEach(({ key, told }, i) => { const [, ...says] = three[i]; a.says(o, { t: 'ended', page: key }); same(told(), [strip(...says)]); });
    a.goes(o, { dead: true }); await a.later(20000); for (const { told } of tabs) same(told(), []);
    a.perch.dispose();
  });

  await check('its window is there, and cannot be joined', async () => {
    // that window is this test's parent: a process that lives
    const pid = process.ppid, a = await alone({ ...ownRecords(), at: AT }), mine = ownVersion(), { publishOpen, unpublish } = require('../src/itemChats');
    const wrote = (x) => publishOpen(a.perch.openTabsDir(), { pid, window: 'works', how: 'desktop', sessions: [], codex: [], tabs: [], sharing: true, ...x });
    const lost = async (x) => {
      wrote(x); const o = a.office(pid), lists = (...list) => { a.says(o, { t: 'chats', list }); }; lists(row({ sid: 's1', ...TALKED })); const { page, told } = a.opens(o); lists();   // it has none any more as it goes
      a.goes(o); const now = told(); await a.later(9999); const soon = told(); await a.later(1); const then = told(); page.dispose(); return [now, soon, then];
    };
    // sharing switched off there is found as the connection ends: by the tab's id, or by the chat's conversation, the
    // one it had last. The window's name is as that says it now. An agent may run on it there
    same(await lost({ tabs: ['s0', 's1'], sharing: false }), [[strip(OFF, TOO)], [], []]); same(await lost({ sessions: ['sess-1'], sharing: false, window: 'api', how: 'browser' }), [[strip(OFF.replace(SAID, 'api (browser)'), TOO)], [], []]);
    // it shares them, and still there is no connection; or it has this chat no more
    for (const x of [{ tabs: ['s1'] }, { tabs: ['s2'], sessions: ['sess-2'], sharing: false }]) same(await lost(x), [[], [], [strip(GONE)]]);
    // a window that knows nothing of this wrote no more than its name and its sessions
    const older = `works runs an Agentic Works that can't share its chats with this window's ${mine}. Update that one.`;
    same(await lost({ how: undefined, tabs: undefined, codex: undefined, sharing: undefined, sessions: ['sess-1'] }), [[strip(older, TOO)], [], []]);
    unpublish(a.perch.openTabsDir(), pid);
    // it came back with another number: known by its hello, and that it has the chat by what it wrote. Its name is as
    // that says it now
    const o = a.office(); a.says(o, { t: 'chats', list: [row({ sid: 's1', ...TALKED })] }); const { told } = a.opens(o); a.goes(o, { dead: true }); same(told(), [strip(GONE)]);
    const next = a.office(pid, { same: false, number: NUMBER + 1, version: '9.9.9', how: 'SSH' }); await a.later(); same(told(), []); wrote({ tabs: ['s1'] }); await a.later();
    same(told(), [stripAlone(`works (SSH) runs Agentic Works 9.9.9, which can't share its chats with this window's ${mine}. Update this window.`, TOO)]); await a.later(1000); same(told(), []);
    // that one gone, there is none that has it; the strip never leaves a page that nothing reaches
    a.goes(next, { dead: true }); unpublish(a.perch.openTabsDir(), pid); await a.later(); same(told(), [stripAlone(GONE)]);
    // one that can be joined and has the chat by what it wrote, though not in its list yet: nothing is wrong with it
    a.office(pid, { list: [] }); wrote({ tabs: ['s1'] }); await a.later(); same(told(), []);
    a.perch.dispose();
  });

  await check('off here', async () => {
    // on again, the tab is held till its window is there, however short that was
    for (const ms of [0, 60000]) {
      const a = await alone({ ...ownRecords(), at: AT }), o = a.office(), { page, told } = a.opens(o); a.m.changeConfig({ 'otherWindows.enabled': false }); same(told(), [strip(OFF_HERE)]); await a.later(ms); same(told(), []);
      a.m.changeConfig({ 'otherWindows.enabled': true }); await a.later(); same(told(), [stripAlone(GONE)]); same(page.disposed, false);
      a.perch.dispose();
    }
    // while it is off, this window looks for no other: that its chat is in none of them it knows only three minutes
    // after it does again
    const a = await alone({ ...ownRecords(), at: AT }), { told } = a.opens(a.office(4711, { list: LIST })); a.m.changeConfig({ 'otherWindows.enabled': false }); same(told(), [strip(OFF_HERE, TOO)]); await a.later(3600000);
    a.m.changeConfig({ 'otherWindows.enabled': true }); await a.later(GONE_MS - 1); same(told(), [stripAlone(GONE)]); await a.later(1); same(told(), [stripAlone(GONE, HERE)]);
    a.perch.dispose();
  });

  // nothing looks at anything while each tab's window is there; nor once a tab is closed, or the window. And one look
  // follows the other, however many tabs there are and whatever makes it look between two
  await check('it looks only while a tab reaches nothing', async () => {
    const a = await alone({ ...ownRecords(), at: AT }), [o, o2, o3] = [4711, 12, 13].map((pid) => a.office(pid, { list: [] })), [one, two] = [a.opens(o, 's1'), a.opens(o2, 's2')]; a.opens(o3, 's3');
    const { setTimeout: starts, clearTimeout: ends } = globalThis, due = new Set();
    globalThis.setTimeout = (f, ms, ...x) => { const t = starts((...y) => { due.delete(t); f(...y); }, ms, ...x); if (ms === LOOK) due.add(t); return t; }; globalThis.clearTimeout = (t) => { due.delete(t); ends(t); };
    try {
      const looks = async () => { await a.later(); return due.size; };
      same(await looks(), 0); a.goes(o); same(await looks(), 1); a.goes(o2); a.goes(o2, { dead: true }); same(await looks(), 1);
      one.page.dispose(); same(await looks(), 1); two.page.dispose(); same(await looks(), 0); a.goes(o3); same(await looks(), 1); a.perch.dispose(); same(await looks(), 0);
    } finally { Object.assign(globalThis, { setTimeout: starts, clearTimeout: ends }); }
  });
}

// ---- a tab with no page that could say it: a plain one stands in for it (plainPage.js), with the strip and a box

/** The tab's page, run (shownPage.js), as it is once nothing more happens; and that `ms` later. */
const pageOf = async (panel) => { const p = shown(panel); await p.settled(); return p; }, now = async (a, p, ms) => { await a.later(ms); await p.settled(); };
/** What a page says is in its box; and the time that it has to say it, and a little more. */
const SHOT = { mime: 'image/png', data: 'AA==', thumb: 'data:,' }, HAD = { text: 'one', shots: [SHOT], files: ['/work/a.md'], caret: false }, waited = () => new Promise((r) => { setTimeout(r, 1.5 * BOX); });

async function plainOne() {
  const its = (a) => a.end.asked.get('s1').next, ends = (a) => a.says(a.end, { t: 'ended', page: its(a) }), QUIET = `${SAID} isn't answering`;   // its: the key that its page is to have
  await check('its page never came', async () => {
    for (const [how, does, text, button = ''] of [['its window went', (a) => a.goes(a.end, { dead: true }), GONE], ['it went before the script was there', (a) => { a.pageCame(a.end, 's1'); a.goes(a.end, { dead: true }); }, GONE], ['it was closed there', ends, CLOSED, HERE.label],
      ['it was switched off here', (a) => a.m.changeConfig({ 'otherWindows.enabled': false }), OFF_HERE, TOO.label], ['its window does not answer', (a) => a.quiet(a.end, true), QUIET], ['it did not as the tab opened', null, QUIET]]) {
      const a = await alone({ ...ownRecords(), at: AT }), o = a.end = a.office(); a.says(o, { t: 'chats', list: [row({ sid: 's1', ...TALKED })] }); if (!does) a.quiet(o, true); a.others.open(4711, 's1'); const { panel } = a.tabs.get('s1'), p = await pageOf(panel);
      if (does) does(a); await now(a, p); same([how, p.strip(), p.box(), p.state, panel.title], [how, [text, button], ['', [], []], { sid: 's1' }, 'Release notes']);
      // he types there, over more than a line, and a key that would send it does nothing. Nothing is said of any of it
      p.type('and so\non'); same([p.key('Enter'), p.key('Enter', { shiftKey: true }), p.key('Enter', { isComposing: true }), p.key('a'), p.box()[0]], [false, true, true, true, 'and so\non']);
      // nor does the strip go for a click on the chat's row, or for a word that is meant for the page of that window
      a.others.open(4711, 's1'); a.says(o, { t: 'post', page: its(a), msg: { type: 'tabs', strip: null, takeBox: { text: 'x', shots: [] } } });
      await now(a, p, 60000); same([p.loads, p.strip(), p.box()[0], o.sent.filter((x) => x.t !== 'seen').length], [1, [text, button], 'and so\non', 1]);
      a.perch.dispose();
    }
  });

  // its window was only slow: the words go to its page once that is there, and the keyboard with them, if he was typing
  // there and hasn't gone to another tab since
  await check('its page comes after all', async () => {
    const HTML = '<textarea id="input"></textarea>', focus = (p, yes) => { p.$('body').ownerDocument.hasFocus = () => yes; };
    const goes = (panel) => panel.show(true, false), back = (p, panel) => { goes(panel); panel.show(true, true); };
    for (const [how, does, typing, then = () => {}] of [['he types', () => {}, true], ['he types, back from another tab', back, true], ['he types, and goes to another tab then', back, false, goes], ['he has clicked in another part of VS Code', (p) => focus(p, false), false], ['in the page, and not in its box', (p) => { p.$('#input').blur(); focus(p, true); }, false]]) {
      const a = await alone({ ...ownRecords(), at: AT }), o = a.office(); a.others.open(4711, 's1', { fill: 'for DEMO-1' }); const { panel } = a.tabs.get('s1'), p = await pageOf(panel);
      a.quiet(o, true); await now(a, p); p.type('and so on'); does(p, panel); a.quiet(o, false); await now(a, p); same(p.strip(), null); panel.got.length = 0;
      const key = a.pageCame(o, 's1', { html: HTML }); o.sent.length = 0; same(p.$('#strip') && panel.webview.html !== HTML, true, 'not before the box is given'); await now(a, p); same([how, p.loads, panel.webview.html], [how, 2, HTML]);
      // to the page as it gets ready, once; and what was put in its box from here goes by that window, as ever
      const frames = () => panel.got.splice(0).filter((x) => !('giveBox' in x)); same([frames(), o.sent.splice(0)], [[], [{ t: 'seen', page: key, visible: true, active: true }]]); then(panel); o.sent.length = 0; a.starts(o);
      same([how, ...frames()], [how, { type: 'frame', takeBox: { text: 'and so on', shots: [] }, ...(typing ? { caret: true } : {}) }]); same(o.sent.map((x) => [x.t, x.page, x.text]), [['say', key, undefined], ['add', key, 'for DEMO-1']]);
      panel.fire({ type: 'ready' }); same(frames(), []); a.perch.dispose();
    }
  });

  await check('what the page before it had in its box', async () => {
    const a = await alone({ ...ownRecords(), at: AT }), o = a.office(), HTML = '<p>two</p>';
    /** A tab whose plain page is there as its own page comes, and is asked for its box: what it says, what follows. */
    let n = 0; const asked = () => {
      const sid = 's' + ++n; a.others.open(4711, sid); const { panel } = a.tabs.get(sid); a.quiet(o, true); panel.fire({ type: 'frame', here: true }); a.quiet(o, false); panel.got.length = 0; o.sent.length = 0;
      const key = a.pageCame(o, sid, { html: HTML }), [{ giveBox: id }, ...more] = panel.got.splice(0); same([typeof id, more, panel.webview.html === HTML], ['number', [], false]);
      return { sid, key, panel, id, says: (box) => panel.fire({ type: 'frame', box: { id, ...HAD, ...box } }), came: () => panel.webview.html === HTML, ready: () => a.starts(o, sid),
        got: () => [panel.got.splice(0), o.sent.splice(0).filter((x) => x.t === 'add').map(({ files }) => files)] };
    }, taken = (box) => [[{ type: 'frame', takeBox: { text: 'one', shots: [SHOT] }, ...box }], [['/work/a.md']]], NOTHING = [[], []];
    // its words and pictures go to the page itself, and its files by that window, as all that is put in a box from
    // here. That page is there once it says so itself, and not by a late word of the one before
    const one = asked(); one.says(); same(one.came(), true); one.panel.fire({ type: 'frame', here: true }); same(one.got(), NOTHING); one.ready(); same(one.got(), taken()); one.ready(); same(one.got(), NOTHING);
    const drawn = asked(); drawn.says({ text: '', files: [] }); drawn.ready(); same(drawn.got(), [[{ type: 'frame', takeBox: { text: '', shots: [SHOT] } }], []], 'a picture alone');
    // it doesn't answer: the page comes without; and the answer goes to it as it does come, before its script is there
    // or after that. Told twice it is had once
    for (const first of [true, false]) { const x = asked(); await a.later(); same(x.came(), false); await waited(); same(x.came(), true); if (first) x.ready(); same(x.got(), NOTHING); x.says(); if (!first) x.ready(); same(x.got(), taken()); x.says(); same(x.got(), NOTHING); }
    // the keyboard is for the box as he clicked on the chat's row meanwhile, whatever the page before says of its own
    const two = asked(); await waited(); a.others.open(4711, two.sid); two.says(); two.ready(); same(two.got(), taken({ caret: true }));
    // it says so late too, or of a box that waited for it alone: he has gone to another tab by then, and it isn't taken there
    const away = asked(); away.panel.show(true, false); away.got(); away.says({ caret: true }); away.ready(); same(away.got(), taken());
    // nor is he back, for a box without the keyboard, as VS Code puts the tab in front by itself: the focus of the page
    // that has its place isn't his (note 221)
    const back = asked(); for (const active of [false, true]) back.panel.show(true, active); back.says(); back.ready(); back.got(); back.panel.fire({ type: 'frame', focused: 1 }); same(back.got(), NOTHING);
    // nothing but its own answer is one, and what doesn't fit is none
    const three = asked(); a.logged(); three.says({ id: three.id - 1 }); three.says({ id: undefined }); same([three.came(), a.logged()], [false, []]);
    for (const [k, values] of Object.entries({ text: [undefined, null, 7], shots: [undefined, 'x', [7], [{ mime: 'image/png' }], [{ data: 'AA==' }]], files: [undefined, [7], 'x'], caret: ['yes'] })) for (const v of values) { three.says({ [k]: v }); same([three.came(), a.logged()], [false, [`left what is in the box of a page here: its ${k} doesn't fit`]]); }
    same(three.got(), NOTHING); three.says(); same(three.came(), true);
    // two pages come, one right behind the other: the later one is shown, and has the box
    const twice = asked(), LATER = '<p>three</p>'; a.pageCame(o, twice.sid, { html: LATER }); const [[{ giveBox: id }]] = twice.got(); twice.says(); same(twice.panel.webview.html === LATER, false); twice.says({ id }); await waited(); same(twice.panel.webview.html, LATER); twice.ready(); same(twice.got(), taken());
    // the window goes while the page is asked, or he closes the tab: what is there stays as it is, whatever it says
    // yet; and the page that had come is closed at its window
    const four = asked(), five = asked(), six = asked(); for (const x of [four, five]) x.got(); five.panel.dispose(); same(o.sent.splice(0), [{ t: 'close', page: five.key }]); five.says(); a.goes(o); four.says(); await waited(); six.says(); same([four, five, six].map((x) => [x.came(), x.got()[0]]), [[false, []], [false, []], [false, []]]);
    a.perch.dispose();
  });

  // a tablet that slept wakes: what the page of an hour ago had in its box is for the plain one that is there by now,
  // before what he has typed in that. That one takes no pictures: they wait, as the files do, for the next page of the
  // chat's window
  await check('its box comes late, to a plain page', async () => {
    for (const [text, typed, has] of [['one', '', 'one'], ['one', 'and so on', 'one\n\nand so on'], ['', 'and so on', 'and so on']]) {
      const a = await alone({ ...ownRecords(), at: AT }), o = a.office(), { page } = a.opens(o), tab = a.tabs.get('s1'); a.goes(o, { dead: true }); const o2 = a.office(12); a.pageCame(o2, 's1', { html: '<p>two</p>' }); const { giveBox: id } = page.got.at(-1); await waited(); a.goes(o2, { dead: true });
      const p = await pageOf(page); p.type(typed); page.got.length = 0; page.fire({ type: 'frame', box: { id, ...HAD, text } }); await now(a, p);
      same([p.strip(), p.box(), page.got, tab.box, tab.adds], [[GONE, ''], [has, [], []], text ? [{ type: 'frame', takeBox: { text, shots: [] } }] : [], { text: '', shots: [SHOT] }, [{ n: 1, files: ['/work/a.md'] }]]);
      // which comes: there it is all together
      const o3 = a.office(13), key = a.pageCame(o3, 's1', { html: '<p>three</p>' }); await now(a, p); page.got.length = 0; a.starts(o3); same([page.got, o3.sent.filter((x) => x.t === 'add')], [[{ type: 'frame', takeBox: { text: has, shots: [SHOT] } }], [{ t: 'add', page: key, n: 1, files: ['/work/a.md'] }]]);
      a.perch.dispose();
    }
  });

  // VS Code starts a page's script anew as its tab goes to a window of its own. With nothing to reach its chat by, that
  // page has no tab in it and no box
  await check('its script starts anew', async () => {
    const HTML = '<p>the page</p>', a = await alone({ ...ownRecords(), at: AT }), o = a.office(), { page, told } = a.opens(o, 's1', { html: HTML }), p = await pageOf(page), here = () => page.webview.html === HTML;
    page.fire({ type: 'ready' }); a.goes(o); await now(a, p, 5000); page.fire({ type: 'ready' }); await now(a, p, 4999); same([here(), told()], [true, []]);
    await now(a, p, 1); same([here(), p.strip()], [false, [GONE, '']]);
    // also where the strip was in it before
    const o2 = a.office(12, { list: [] }), t2 = a.opens(o2, 's2', { html: HTML }), p2 = await pageOf(t2.page); a.goes(o2, { dead: true }); same(t2.told(), [strip(GONE)]); t2.page.fire({ type: 'ready' }); await now(a, p2); same([t2.page.webview.html === HTML, p2.strip()], [false, [GONE, '']]);
    // the plain page is there once it says so: not by a late word of the one whose place it took
    const o3 = a.office(13, { list: [] }), t3 = a.opens(o3, 's3', { ready: false }); a.goes(o3, { dead: true }); t3.page.fire({ type: 'ready' }); same(t3.told(), []); t3.page.fire({ type: 'frame', here: true }); same(t3.told(), [{ type: 'frame', caret: true }, strip(GONE)]);
    a.perch.dispose();
  });

  // the links of a page that is held: an address needs no window but this one; a file only the chat's could find
  await check('the links in a page that is held', async () => {
    const a = await alone({ ...ownRecords(), at: AT }), o = a.office(), { page, sent } = a.opens(o), { ui } = a; a.goes(o, { dead: true });
    const opens = async (msg) => { page.fire({ sid: 's1', ...msg }); await flush(); await flush(); return [ui.external.splice(0).map(String), ui.infos.splice(0)]; };
    same(await opens({ type: 'openPage', url: 'https://acme.example/wiki/1' }), [['https://acme.example/wiki/1'], []]); same(await opens({ type: 'openExternal', url: 'https://claude.ai/settings' }), [['https://claude.ai/settings'], []]);
    same(await opens({ type: 'open', target: 'src/web.js#L4' }), [[], [GONE]]); for (const msg of [{ type: 'openPage', url: 'file:///etc/hosts' }, { type: 'openExternal', url: 'https://acme.example' }, { type: 'openTicket', key: 'DEMO-1' }, { type: 'stop' }]) same(await opens(msg), [[], []]);
    same(sent(), []); a.perch.dispose();
  });
}

// ---- its window comes back: what that is asked for, and what the page hears of it, in which order

const OVER = { type: 'frame', strip: null }, TAKEN = { type: 'frame', taken: 0, waits: [] }, LIST = [row({ sid: 's1', ...TALKED })];
/** What a window was asked for since: the page that the tab has, its stamp, and the last thing it got in its box. */
const asks = (o) => o.sent.splice(0).filter((x) => x.t === 'open').map(({ page, have, puts }) => [page, have, puts]);
/** That window's answer: the page that is there goes on. */
const back = (x) => ({ same: true, known: true, ...x });
/** The icon that a tab has: 'spins', the still one of a vendor by its name, or none. */
const iconOf = (a, { iconPath: x }) => (x?.id === 'loading~spin' ? 'spins' : x && ['claude', 'codex'].find((kind) => JSON.stringify(x) === JSON.stringify(a.perch.stillIcon(kind))));

async function itsReturn() {
  await check('the connection breaks, and stands again', async () => {
    const a = await alone({ ...ownRecords(), at: AT }), o = a.office(); a.others.open(4711, 's1'); const first = o.asked.get('s1'), key = a.pageCame(o, 's1'), { panel: page } = a.tabs.get('s1'); a.starts(o); page.got.length = 0;
    a.goes(o); page.show(true, false); const o2 = a.office(4711, { how: 'SSH' }), asked = o2.asked.get('s1'); same(o2.sent, [{ ...first, page: key, next: asked.next, have: 'a1', seen: { visible: true, active: false } }]);
    assert.ok(asked.next && asked.next !== first.next); same([o.watched, o2.watched], [false, true]);
    // till that window has said what it had of the page, nothing goes there; nor does the page hear anything of it
    page.fire({ type: 'send', sid: 's1', text: 'one', n: 2 }); page.show(false, false); same([page.got.splice(0), o2.sent.length], [[{ type: 'frame', got: 2 }], 1]); o2.sent.length = 0;
    page.fire({ type: 'attach', sid: 's1' }); same(a.ui.infos.splice(0), [`${SAID} isn't connected just now.`]);
    // the page is told that first, ahead of all else, and goes on; and that window, whether it is in view by now
    a.pageCame(o2, 's1', back({ taken: 1, waits: [1], title: '● Release notes' })); a.says(o2, { t: 'post', page: key, msg: { type: 'tabs' } });
    same([page.got.splice(0), page.title, page.webview.html, page.disposed], [[{ type: 'frame', taken: 1, waits: [1] }, { type: 'tabs' }], '● Release notes', '<p>one</p>', false]);
    page.fire({ type: 'stop', sid: 's1' }); same(o2.sent.splice(0), [{ t: 'seen', page: key, visible: false, active: false }, { t: 'say', page: key, msg: { type: 'stop', sid: 's1' } }]);
    // it knows nothing of the page any more, as after a long time: that is as if it had gone meanwhile
    a.goes(o2); page.got.length = 0; const o3 = a.office(4711, { how: 'SSH' }); a.pageCame(o3, 's1', back({ known: false })); same(page.got.splice(0), [{ type: 'frame', gone: true }, TAKEN]);
    // that one has another name since: what is said of it from now on has that
    a.goes(o3, { dead: true }); same(page.got.splice(0), [strip(GONE.replace(SAID, 'works (SSH)'))]);
    a.perch.dispose();
  });

  await check('back after its strip', async () => {
    for (const ends of [(a, o) => a.goes(o, { dead: true }), (a, o) => { a.goes(o); return a.later(10000); }]) {
      const a = await alone({ ...ownRecords(), at: AT }), o = a.office(), { key, told } = a.opens(o); await ends(a, o); same(told(), [strip(GONE)]);
      // it is held until its window has told what it had, and then no more
      const o2 = a.office(12); same([asks(o2), told()], [[[key, 'a1', 0]], []]); await a.later(60000); same(told(), []); a.pageCame(o2, 's1', back({ known: false })); same(told(), [TAKEN, OVER]);
      await a.later(60000); same(told(), []); a.goes(o2, { dead: true }); same(told(), [strip(GONE)], 'and gone once more, it is told so once more'); a.perch.dispose();
    }
  });

  // what ran in the chat has gone with its window, or nobody here can tell. So a tab that is held has an icon that
  // stands still, its vendor's, and its own again as soon as a window says that
  await check('its icon', async () => {
    const icon = { theme: 'loading~spin' }, IN_CODEX = [row({ sid: 's1', kind: 'codex', conversations: ['codex:sess-2', 'claude:sess-1'] })];
    const works = async (list = LIST) => { const a = await alone({ ...ownRecords(), at: AT }), o = a.office(4711, { list }), t = a.opens(o, 's1', { icon }), now = () => iconOf(a, t.page); same(now(), 'spins'); return { a, o, now, key: t.key }; };
    for (const [how, does, list, then = 'claude'] of [
      ['its process has gone', ({ a, o }) => a.goes(o, { dead: true })], ["Codex's", ({ a, o }) => a.goes(o, { dead: true }), IN_CODEX, 'codex'], ['closed there', ({ a, o, key }) => a.says(o, { t: 'ended', page: key })],
      ['off here', ({ a }) => a.m.changeConfig({ 'otherWindows.enabled': false })], ["whose it is isn't known yet", ({ a, o }) => a.goes(o, { dead: true }), [], 'spins'], ['it does not answer: the turn may run on', ({ a, o }) => a.quiet(o, true), LIST, 'spins'],
    ]) { const t = await works(list); does(t); await t.a.later(); same([how, t.now()], [how, then]); t.a.perch.dispose(); }
    // a connection that breaks holds the page after ten seconds. The turn runs on, and the same page goes on
    const { a, o, now } = await works(); a.goes(o); await a.later(9999); same(now(), 'spins'); await a.later(1); same(now(), 'claude'); const o2 = a.office(4711, { list: LIST }); same(now(), 'claude'); a.pageCame(o2, 's1', back({ icon })); same(now(), 'spins');
    // another page: so it is from when that has come, though it waits for the box of the one before. Should its window
    // go just then, it stands still once more
    a.goes(o2, { dead: true }); same(now(), 'claude'); const o3 = a.office(12, { list: LIST }); a.pageCame(o3, 's1', { icon, html: '<p>two</p>' }); same(now(), 'spins'); await a.later(); same(now(), 'spins'); a.goes(o3, { dead: true }); same(now(), 'claude');
    a.perch.dispose();
  });

  // its window has started again before this one noticed: no strip has shown, and what the page had sent is with
  // nobody. So the page hears that first, and has its messages back before a key can send anything there
  await check('it is back at once, as another process', async () => {
    for (const answers of [true, false]) {
      const a = await alone({ ...ownRecords(), at: AT }), o = a.office(), { key, page, told } = a.opens(o), o2 = a.office(12); same(asks(o2), [], 'the one before it is there still');
      a.goes(o); const [first, { giveBox: id }, ...more] = told(); same([first, typeof id, more, asks(o2)], [strip(GONE), 'number', [], []]); page.fire({ type: 'send', sid: 's1', text: 'one', n: 1 }); same(told(), [{ type: 'frame', got: 1 }]);
      if (answers) page.fire({ type: 'frame', box: { id, ...HAD } }); else { await a.later(); same(asks(o2), []); await waited(); }
      same([asks(o2), told()], [[[key, 'a1', 0]], []]); a.pageCame(o2, 's1', back({ known: false })); same(told(), [TAKEN, OVER]); page.fire({ type: 'frame', box: { id, ...HAD } }); same(told(), []);
      a.perch.dispose();
    }
    // it goes again as the page is asked: the next one that comes is
    const a = await alone({ ...ownRecords(), at: AT }), o = a.office(), { key, page, told } = a.opens(o), o2 = a.office(12); a.goes(o); const [, { giveBox: id }] = told(); a.goes(o2); page.fire({ type: 'frame', box: { id, ...HAD } }); const o3 = a.office(13); same([asks(o2), asks(o3), told()], [[], [[key, 'a1', 0]], []]);
    // he closes the tab then: that window hears nothing of it
    a.pageCame(o3, 's1', back()); const o4 = a.office(14); a.goes(o3); page.dispose(); await waited(); same([o4.sent, o4.watched], [[], false]);
    a.perch.dispose();
    // that comes first also where a strip said that the one before didn't answer
    const b = await alone({ ...ownRecords(), at: AT }), x = b.office(), t = b.opens(x); b.office(12); b.quiet(x, true); t.told(); b.goes(x); const [gone, ask, ...none] = t.told(); same([gone, typeof ask.giveBox, none], [strip(GONE), 'number', []]);
    b.perch.dispose();
  });

  await check('what was for its box meanwhile', async () => {
    const a = await alone({ ...ownRecords(), at: AT }), o = a.office(), { key, page, told } = a.opens(o), drop = (p) => page.fire({ type: 'drop', sid: 's1', uris: [`file://${p}`] }), adds = (x) => x.sent.splice(0).filter((m) => m.t === 'add').map(({ n, files }) => [n, files]);
    const post = (x) => a.says(o, { t: 'post', page: key, msg: TABS, ...x }); post({ put: 3 }); post({}); a.others.open(4711, 's1', { fill: 'one' }); told(); a.goes(o); drop('/work/a.md'); drop('/work/b.md');
    // from here, whatever that window hasn't had yet, by what it says; from there, what the page hasn't had, by this
    // one's word, right behind what became of the messages
    const o2 = a.office(); same(asks(o2), [[key, 'a1', 3]]); a.pageCame(o2, 's1', back({ added: 1, missed: [{ put: 4, added: 0, msg: WORDS('two') }, { put: 6, added: 1, msg: WORDS('one') }] })); same([adds(o2), told()], [[[2, ['/work/a.md']], [3, ['/work/b.md']]], [TAKEN, WORDS('two'), WORDS('one')]]);
    a.goes(o2); const o3 = a.office(); same(asks(o3), [[key, 'a1', 6]]); a.pageCame(o3, 's1', back({ added: 2 })); same(adds(o3), [[3, ['/work/b.md']]]); drop('/work/c.md'); same(o3.sent.splice(0).map((m) => [m.t, m.msg.type]), [['say', 'drop']], 'with that window there, a file is its to take');
    // one that has started again has had none of it. What the page has by now it isn't given: those words. A file that
    // the one before it had taken, and had shown in no list yet, is nowhere else
    a.goes(o3, { dead: true }); const o4 = a.office(12); a.pageCame(o4, 's1', back({ known: false })); same(adds(o4), [[2, ['/work/a.md']], [3, ['/work/b.md']]]);
    a.says(o4, { t: 'post', page: key, msg: TABS, added: 2 }); a.goes(o4, { dead: true }); const o5 = a.office(13); a.pageCame(o5, 's1', back({ known: false })); same(adds(o5), [[3, ['/work/b.md']]]);
    a.perch.dispose();
  });

  // an update, or a setting that the page goes by: the page that comes is another, and has the box of the one before,
  // with what became of its messages and what it had missed
  await check('back with another page', async () => {
    const HTML = '<p>two</p>', a = await alone({ ...ownRecords(), at: AT }), o = a.office(), { key, page, told } = a.opens(o); a.goes(o, { dead: true }); told(); const o2 = a.office(12);
    const now = a.pageCame(o2, 's1', { html: HTML, stamp: 'b2', known: true, taken: 4, waits: [4], added: 0, missed: [{ put: 1, added: 0, msg: WORDS('two') }] }); assert.notStrictEqual(now, key); const got = told(), { giveBox: id } = got.at(-1);
    same([got, page.webview.html], [[{ type: 'frame', taken: 4, waits: [4] }, WORDS('two'), { type: 'frame', giveBox: id }], '<p>one</p>'], 'it is held till then');
    page.fire({ type: 'send', sid: 's1', text: 'one', n: 5 }); same(told(), [{ type: 'frame', got: 5 }]); a.says(o2, { t: 'look', page: now, title: '● Release notes' }); same(page.title, '● Release notes'); o2.sent.length = 0;
    page.fire({ type: 'frame', box: { id, ...HAD } }); same([page.webview.html, o2.sent.splice(0)], [HTML, [{ t: 'seen', page: now, visible: true, active: true }]]); page.fire({ type: 'stop', sid: 's1' }); same(o2.sent, [], 'a late word of the one before');
    a.starts(o2); same([told(), o2.sent.splice(0)], [[{ type: 'frame', takeBox: { text: 'one', shots: [SHOT] } }], [{ t: 'say', page: now, msg: { type: 'ready' } }, { t: 'add', page: now, n: 1, files: ['/work/a.md'] }]]);
    // from then on that is the page
    a.goes(o2); const o3 = a.office(12); same(asks(o3), [[now, 'b2', 1]]); a.pageCame(o3, 's1', back({ taken: 1 })); same(told(), [{ type: 'frame', taken: 1, waits: [] }]); page.dispose(); same(o3.sent.at(-1), { t: 'close', page: now });
    a.perch.dispose();
  });

  // that window asks for something in the page that it has just written, while the one before is asked for its box. It
  // is answered as ever, and a chat that it wants shown is its own
  await check('asked as another page comes', async () => {
    const a = await alone({ ...ownRecords(), at: AT }), o = a.office(), { page } = a.opens(o); a.goes(o, { dead: true }); const o2 = a.office(12), key = a.pageCame(o2, 's1', { html: '<p>two</p>' }); o2.sent.length = 0;
    const ask = async (name, args) => { a.says(o2, { t: 'ask', id: 'a1', page: key, ask: name, args }); await flush(); return o2.sent.splice(0).map(({ t, id, chat }) => [t, id || chat]); };
    same([await ask('copy', { text: 'make' }), a.ui.copied], [[['answer', 'a1']], ['make']]);
    same([await ask('showChat', { sid: 's2' }), a.tabs.all().map((x) => [x.sid, x.coming.end.pid])], [[['open', 's2'], ['answer', 'a1']], [['s1', 12], ['s2', 12]]]); same(page.webview.html, '<p>one</p>', 'it is that moment still');
    a.perch.dispose();
  });

  // that window goes once more while the page is asked for its box: the page that is there is the first one still, and
  // so it is named. It had been told what that window has of its messages, and counts on that: so it hears that this
  // one has gone, too, once
  await check('gone again before the other page is there', async () => {
    const a = await alone({ ...ownRecords(), at: AT }), o = a.office(), { key, page, told } = a.opens(o); a.goes(o, { dead: true }); told(); const o2 = a.office(12); asks(o2); a.pageCame(o2, 's1', { html: '<p>two</p>', stamp: 'b2' }); const { giveBox: id } = told().at(-1);
    await a.later(); same(told(), [], 'nor is it told that while the window is there'); a.goes(o2); same(told(), [strip(GONE)]); page.fire({ type: 'frame', box: { id, ...HAD } }); await waited(); same([page.webview.html, told()], ['<p>one</p>', []]); const o3 = a.office(12); same(asks(o3), [[key, 'a1', 0]]);
    // and he closes the tab as the page is on its way: that window is told as it comes, as only then has it a name
    page.dispose(); same(o3.sent, []); a.pageCame(o3, 's1', back()); same(o3.sent.splice(0), [{ t: 'close', page: key }]); a.pageCame(o3, 's1'); same(o3.sent.splice(0).map((x) => x.t), ['close']); same(o3.watched, false);
    a.perch.dispose();
  });

  // a page has a box from when its window shows the chat in it. Should that window go before, there is nothing in the
  // page to type in: a plain one takes its place, with the words that were in the box of the page before. The pictures,
  // which that one can't show, and the files are for the next one that comes
  await check('gone before the other page has its chat', async () => {
    const EMPTY = { text: '', shots: [], files: [], caret: false };
    /** Its script is there as that window goes, or a moment later, and what the page before had in its box waits. What
     *  the tab's page says of its box as it is asked, and what it had been told before that: gives(box). */
    const without = async (first) => {
      const a = await alone({ ...ownRecords(), at: AT }), o = a.office(), { page, told } = a.opens(o), gives = (box) => { const got = told(), { giveBox: id } = got.pop(); page.fire({ type: 'frame', box: { id, ...box } }); return got; };
      a.goes(o, { dead: true }); const o2 = a.office(12), key = a.pageCame(o2, 's1', { html: '<p>two</p>' }); gives(HAD);
      if (first) page.fire({ type: 'ready' }); a.goes(o2); if (!first) page.fire({ type: 'ready' }); same([first, told()], [first, []]); return { a, page, told, gives, key };
    };
    for (const first of [true, false]) {
      const { a, page, told, gives, key } = await without(first); await a.later(10000); same([first, gives(EMPTY)], [first, [{ type: 'frame', gone: true }]]);
      const p = await pageOf(page); same([first, p.strip(), p.box()], [first, [GONE, ''], ['one', [], []]]); p.type('one\n\nand so on');
      const o3 = a.office(13); same(asks(o3), [[key, null, 0]]); const k3 = a.pageCame(o3, 's1', { html: '<p>three</p>' }); await now(a, p); told(); page.fire({ type: 'ready' }); same([told(), o3.sent.filter((x) => x.t === 'add')], [[], [{ t: 'add', page: k3, n: 1, files: ['/work/a.md'] }]]);
      // by the first `tabs`, once: what that window says before it shows no chat yet
      const hears = (msg) => { a.says(o3, { t: 'post', page: k3, msg }); return told(); }, SENT = { type: 'sent', n: 3 };
      same([SENT, TABS, TABS].map(hears), [[SENT], [TABS, { type: 'frame', takeBox: { text: 'one\n\nand so on', shots: [SHOT] } }], [TABS]]);
      a.perch.dispose();
    }
    // its script had started anew, and a line on its way had shown the chat in it all the same: what he typed there
    // goes along, to the plain page or to the next one of a window's, behind what waited
    const plain = await without(true); await plain.a.later(10000); plain.gives({ ...EMPTY, text: 'and so on' }); same((await pageOf(plain.page)).box(), ['one\n\nand so on', [], []]); plain.a.perch.dispose();
    const { a, told, gives } = await without(true), o3 = a.office(13); a.pageCame(o3, 's1', { html: '<p>three</p>' }); gives({ ...EMPTY, text: 'and so on' }); a.starts(o3); same(told(), [{ type: 'frame', takeBox: { text: 'one\n\nand so on', shots: [SHOT] } }]);
    a.perch.dispose();
  });

  // the script of the page before starts anew just as another takes its place, and says so late, as over a bad line.
  // That word isn't taken for the new page's: what he sent there in that moment would go to the chat, and is in the box
  // that goes along as well
  await check('its script starts anew as another page comes', async () => {
    const a = await alone({ ...ownRecords(), at: AT }), o = a.office(), { key, page, told } = a.opens(o); a.goes(o, { dead: true }); const o2 = a.office(12), next = a.pageCame(o2, 's1', { html: '<p>two</p>' }), { giveBox: id } = told().at(-1); await waited(); o2.sent.length = 0;
    for (const msg of [{ type: 'ready', key }, { type: 'send', sid: 's1', text: 'one', n: 5 }, { type: 'frame', box: { id, ...HAD } }]) page.fire(msg); same([o2.sent, told()], [[], [{ type: 'frame', got: 5 }]]);
    page.fire({ type: 'ready', key: next }); a.says(o2, { t: 'post', page: next, msg: TABS });
    same([o2.sent, told()], [[{ t: 'say', page: next, msg: { type: 'ready', key: next } }, { t: 'add', page: next, n: 1, files: ['/work/a.md'] }], [TABS, { type: 'frame', takeBox: { text: 'one', shots: [SHOT] } }]]);
    a.perch.dispose();
  });

  await check('it is back without the chat', async () => {
    const a = await alone({ ...ownRecords(), at: AT }), other = row({ sid: 's7' });
    // the same process: the chat was closed there while the connection was broken. Another: it had it, and has it no
    // more
    for (const [pid, soon, then, asked] of [[4711, [strip(CLOSED, HERE)], [], [stripAlone(CLOSED)]], [12, [], [strip(GONE)], []]]) {
      const o = a.office(4711, { list: LIST }), { key, page, told } = a.opens(o); a.goes(o); const o2 = a.office(pid, { list: [other] }); same([asks(o2), told()], [[], soon]); await a.later(10000); same(told(), then);
      // it has it after all: from then on there is nothing to open here
      a.says(o2, { t: 'chats', list: [other, ...LIST] }); same([asks(o2), told()], [[[key, 'a1', 0]], asked]); a.pageCame(o2, 's1', back()); same(told(), [TAKEN, OVER]); a.says(o2, { t: 'chats', list: [other, ...LIST] }); a.says(o2, { t: 'chats', list: [other] }); same([asks(o2), told()], [[], []]);
      page.dispose(); a.goes(o2, { dead: true });
    }
    // it closed the chat as it was asked for the page
    const o = a.office(4711, { list: LIST }), { key, told } = a.opens(o); a.goes(o); const o2 = a.office(4711, { list: LIST }); a.says(o2, { t: 'chats', list: [other] }); same(told(), []); a.says(o2, { t: 'ended', page: key }); same([told(), o2.watched], [[strip(CLOSED, HERE)], false]);
    a.perch.dispose();
  });

  // each looks for its own chat, and leaves one alone that has its window
  await check('which tabs look for a window', async () => {
    const a = await alone({ ...ownRecords(), at: AT }), o = a.office(), [one, two] = ['s1', 's2'].map((sid) => a.opens(o, sid)), third = a.office(12, { list: [row({ sid: 's3' })] }), three = a.opens(third, 's3');
    a.goes(o, { dead: true }); const both = a.office(13, { list: ['s0', 's1', 's2', 's3'].map((sid) => row({ sid })) }); same(both.sent.map(({ t, chat, page }) => [t, chat, page]), [['open', 's1', one.key], ['open', 's2', two.key]]);
    three.page.fire({ type: 'stop', sid: 's3' }); same(third.sent.length, 1);
    // also one that was there before the other had gone, wherever the chat stands in its list
    for (const sid of ['s1', 's2']) a.pageCame(both, sid, back()); const next = a.office(14, { list: ['s0', 's2', 's1'].map((sid) => row({ sid })) }); a.goes(both); await waited(); same(next.sent.map(({ t, chat }) => [t, chat]), [['open', 's1'], ['open', 's2']]);
    a.perch.dispose();
  });

  // two windows can have the very same chats, as one whose browser went without a word, and the one opened in its
  // place. Once the list of its own window has the chat no more, the tab goes on with the other, whichever list comes
  // last: at once, and with no strip. A window that hasn't said yet which chats it has counts neither way
  await check('its chat goes on in another window', async () => {
    const lists = (a, o, list) => a.says(o, { t: 'chats', list }), OTHERS = [row({ sid: 's7' })], LEFT = { type: 'frame', gone: true };
    for (const last of ['its own', 'the other']) {
      const a = await alone({ ...ownRecords(), at: AT }), third = a.office(13, { list: OTHERS }), o = a.office(4711, { list: null }); a.opens(third, 's7'); const { key, page, sent, told } = a.opens(o), o2 = a.office(12, { list: null });
      if (last === 'its own') { lists(a, o2, OTHERS); lists(a, o2, LIST); } else lists(a, o, OTHERS); await a.later(60000); same([last, sent(), asks(o2), told()], [last, [], [], []]);
      if (last === 'its own') { lists(a, o, LIST); same([sent(), asks(o2)], [[], []]); lists(a, o, OTHERS); } else lists(a, o2, [...OTHERS, ...LIST]);
      same([last, sent(), asks(o2), o.watched, o2.watched, told()], [last, [{ t: 'close', page: key }], [[key, 'a1', 0]], false, true, [LEFT]]);
      // from then on it is that one's, whatever the two say of the chat
      a.pageCame(o2, 's1', back({ known: false })); same([last, told()], [last, [TAKEN]]); for (const [x, list] of [[o, OTHERS], [o2, LIST], [o, LIST]]) lists(a, x, list); page.fire({ type: 'stop', sid: 's1' });
      same([last, sent(), o2.sent.map((x) => x.t), told(), a.tabs.get('s1').strip], [last, [], ['seen', 'say'], [], 'null']); a.perch.dispose();
    }
    // closed at its own window, it goes on with the other all the same; and is closed where that was the last
    const a = await alone({ ...ownRecords(), at: AT }), o = a.office(4711, { list: LIST }), { key, sent, told } = a.opens(o), o2 = a.office(12, { list: LIST }), ends = (x) => a.says(x, { t: 'ended', page: key });
    ends(o); same([sent(), asks(o2), told()], [[], [[key, 'a1', 0]], [LEFT]]); lists(a, o, OTHERS); a.pageCame(o2, 's1', back({ known: false })); told(); ends(o2); same(told(), [strip(CLOSED, HERE)]);
    a.perch.dispose();
  });

  // of the same id, but in another conversation than the one that he has here, as after a /clear at its own window, it
  // is another chat (otherWindows.js, twins): the tab stays with its own, which can be opened here once its window has
  // gone. Its own window has the chat whatever conversation that is in by now
  await check('not where that one is in another conversation', async () => {
    const lists = (a, o, ...rows) => a.says(o, { t: 'chats', list: rows }), its = (...conversations) => row({ sid: 's1', title: 'Notes of 1.2', conversations }), MINE = ['claude:sess-2', 'claude:sess-0'], MY = { ...RECORD, conversation: 'sess-2' };
    /** The tab at a window that has the chat in the conversations `mine`, and another that has it in `theirs`. */
    const start = async (theirs, mine = MINE) => { const a = await alone({ ...ownRecords(), at: AT }), o = a.office(4711, { list: [row({ sid: 's1', conversations: mine })] }); return { ...a, o, ...a.opens(o), o2: a.office(12, { list: [its(...theirs)] }) }; };
    for (const theirs of [[], ['claude:sess-1'], ['codex:sess-2'], ['claude:sess-0']]) {
      const a = await start(theirs), { o, o2, key, sent, told } = a; lists(a, o2, its(...theirs)); same([theirs, kept(a)], [theirs, [MY]], 'nor is its name taken for that of this one');
      lists(a, o); lists(a, o2, its(...theirs)); same([theirs, sent(), told()], [theirs, [], []]); a.says(o, { t: 'ended', page: key }); same(told(), [strip(CLOSED, HERE)]); lists(a, o2, its(...theirs)); await a.later(3600000); same([theirs, asks(o2), told(), kept(a)], [theirs, [], [], [MY]]); a.perch.dispose();
      const b = await start(theirs); b.goes(b.o, { dead: true }); lists(b, b.o2, its(...theirs)); await waited(); await b.later(GONE_MS); same([theirs, asks(b.o2), b.told(), kept(b)], [theirs, [], [strip(GONE), stripAlone(GONE, HERE)], [MY]]); b.perch.dispose();
      const c = await again([MY]); c.office(13, { list: [] }); const o3 = c.office(12, { list: [its(...theirs)] }), p = await pageOf(brings(c)); await now(c, p); same([theirs, asks(o3), p.strip(), kept(c)], [theirs, [], [GONE, ''], [MY]]); c.perch.dispose();
    }
    // it has gone on there from the one that he has here, or he has none yet
    for (const [theirs, mine] of [[MINE], [['codex:sess-9', ...MINE]], [['claude:sess-1'], []], [[], []]]) {
      const a = await start(theirs, mine); lists(a, a.o); same([theirs, asks(a.o2)], [theirs, [[a.key, 'a1', 0]]]); a.perch.dispose();
      const b = await start(theirs, mine); b.goes(b.o, { dead: true }); await waited(); same([theirs, asks(b.o2)], [theirs, [[b.key, 'a1', 0]]]); b.perch.dispose();
    }
    // a /clear at its own window: the page that is there goes on. So it does over a break of the connection, and after
    // a start of this window: that one is told by the number of its process
    const a = await start(['claude:sess-2']), THEN = { ...RECORD, title: 'Notes of 1.2', conversation: 'sess-3' }, news = its('claude:sess-3'); lists(a, a.o, news); lists(a, a.o2, its('claude:sess-2')); same([a.sent(), asks(a.o2), a.told(), kept(a)], [[], [], [], [THEN]]);
    a.goes(a.o); const o4 = a.office(4711, { list: [its('claude:sess-4')] }); same([asks(o4), kept(a)], [[[a.key, 'a1', 0]], [{ ...THEN, conversation: 'sess-4' }]]); a.perch.dispose();
    const c = await again([RECORD]), o5 = c.office(4711, { list: [news] }); brings(c); same([asks(o5), kept(c)], [[[null, null, 0]], [THEN]]); c.perch.dispose();
  });

  // what he answers, picks, types or says in it is for the window that asked, or for the box: the tab waits till that
  // is over. What he may leave open for days, a notification or a page of ours, has it wait for nothing
  await check('not while its window has asked him something', async () => {
    const lists = (a, o, list) => a.says(o, { t: 'chats', list }), added = (o) => o.sent.filter((x) => x.t === 'add').map(({ t, page, ...what }) => what), FILES = ['/work/a.md', '/work/b.md'];
    /** The tab at a window that has asked him `asked`, each [ask, args], and has the chat no more. Another has it.
     *  After each answer the tabs have looked again. */
    const start = async (...asked) => {
      const a = await alone({ ...ownRecords(), at: AT }), o = a.office(4711, { list: LIST }), { key, sent, told } = a.opens(o), o2 = a.office(12, { list: LIST }), answers = [], does = (name) => { a.perch.here[name] = () => new Promise((r) => { answers.push(r); }); };
      asked.forEach(([ask, args], i) => { does(ask); a.says(o, { t: 'ask', id: `a${i}`, page: key, ask, args }); }); lists(a, o, []); await a.later(60000);
      return { ...a, o, key, sent, told, o2, async answer(value) { answers.shift()?.(value); await a.later(); } };
    };
    const PICK = ['pick', { items: [{ label: 'one' }] }], QUESTION = { level: 'warn', text: 'Go on?', buttons: ['Go On'] };
    for (const [name, args, value, put] of [[...PICK, 0], ['input', {}, 'one'], ['message', { ...QUESTION, modal: true }, 'Go On'], ['files', { folder: '/work' }, FILES, { files: FILES }], ['files', { folder: '/work' }], ['dictate', { do: 'start' }, 'one ', { text: 'one ', how: 'insert' }], ['dictate', { do: 'start' }]]) {
      const a = await start([name, args]); same([name, asks(a.o2), a.sent(), a.told()], [name, [], [], []]); await a.answer(value); const n = put ? [{ n: 1, ...put }] : [];
      // what is for the box goes there from here, by the window that has the page by then, and is no answer's then
      same([name, a.sent()], [name, [...n.map((x) => ({ t: 'add', page: a.key, ...x })), { t: 'answer', id: 'a0', value: put ? undefined : value }, { t: 'close', page: a.key }]]);
      same(asks(a.o2), [[a.key, 'a1', 0]]); a.pageCame(a.o2, 's1', back({ known: false })); same([name, added(a.o2)], [name, n]); a.perch.dispose();
    }
    // nor for one that doesn't fit. As it is over, that counts for nothing either: the tab goes along from there, too
    for (const left of [['message', QUESTION], ['page', { name: 'addProfile', vendor: 'claude' }], ['message'], ['showChat']]) {
      const a = await start(left); same([left, asks(a.o2)], [left, [[a.key, 'a1', 0]]]); await a.answer(undefined);
      a.pageCame(a.o2, 's1', back({ known: false })); lists(a, a.o, LIST); lists(a, a.o2, []); same([left, asks(a.o)], [left, [[a.key, 'a1', 0]]]); a.perch.dispose();
    }
    // with two, it waits for the last. A click of his own waits for none, and what he picks after that is in the box
    // all the same
    const a = await start(PICK, ['files', { folder: '/work' }]); await a.answer(0); same(asks(a.o2), []); a.others.open(12, 's1'); same(asks(a.o2), [[a.key, 'a1', 0]]); a.pageCame(a.o2, 's1', back({ known: false })); a.o2.sent.length = 0;
    await a.answer(FILES); same([added(a.o2), asks(a.o)], [[{ n: 1, files: FILES }], []]); a.perch.dispose();
    // it goes nowhere where its own window has the chat again by then, as with a message that he sent there meanwhile;
    // nor once he has closed it
    for (const [ends, closed] of [[(b) => lists(b, b.o, LIST), 0], [(b) => b.tabs.get('s1').panel.dispose(), 1]]) {
      const b = await start(PICK); ends(b); await b.answer(0); same([b.sent().filter((x) => x.t === 'close').length, asks(b.o2)], [closed, []]); b.perch.dispose();
    }
  });

  // a click on a chat's row leads to the chat of that window, also where the tab is at another with the very same one,
  // as while a turn runs there
  await check('the chat of the window that he clicked', async () => {
    const a = await alone({ ...ownRecords(), at: AT }), o = a.office(4711, { list: LIST }), { key, sent, told } = a.opens(o), o2 = a.office(12, { list: LIST }), CARET = { type: 'frame', caret: true };
    const clicks = (pid, fill) => { sent(); a.others.open(pid, 's1', { fill }); return [sent().filter((x) => x.t === 'close'), asks(o2), told(), a.ui.panels.length]; };
    same(clicks(4711), [[], [], [CARET], 1]); same(clicks(12, 'two'), [[{ t: 'close', page: key }], [[key, 'a1', 0]], [CARET], 1]); a.pageCame(o2, 's1', back({ known: false }));
    same([told(), o2.sent.filter((x) => x.t === 'add').map((x) => [x.page, x.text])], [[TAKEN], [[key, 'two']]]); same(clicks(12), [[], [], [CARET], 1]);
    // before its page is there, too; and one that can't be joined takes it nowhere
    a.others.open(4711, 's1'); a.others.open(12, 's1'); same([asks(o), asks(o2)], [[[key, 'a1', 0]], [[key, 'a1', 0]]]); a.pageCame(o, 's1', back()); same(sent().at(-1), { t: 'close', page: key });
    a.office(13, { same: false }); a.others.open(13, 's1'); a.others.open(14, 's1'); same([a.tabs.get('s1').coming.end.pid, a.ui.panels.length], [12, 1]);
    a.perch.dispose();
    // the one there is in another conversation, so that no tab goes there but by such a click: from its own window, or
    // once nothing reaches it. What can be opened here from then on is that one's
    for (const gone of [false, true]) {
      const b = await alone({ ...ownRecords(), at: AT }), x = b.office(4711, { list: LIST }), t = b.opens(x), x2 = b.office(12, { list: [row({ sid: 's1', title: 'Notes of 1.2', conversations: ['codex:sess-2'] })] }); if (gone) b.goes(x, { dead: true }); same([gone, asks(x2), kept(b)[0].conversation], [gone, [], 'sess-1']);
      b.others.open(12, 's1'); same([gone, t.sent(), asks(x2), b.ui.panels.length], [gone, gone ? [] : [{ t: 'close', page: t.key }], [[t.key, 'a1', 0]], 1]); b.goes(x2, { dead: true }); same([gone, kept(b)], [gone, [{ ...RECORD, title: 'Notes of 1.2', kind: 'codex', conversation: 'sess-2' }]]);
      b.perch.dispose();
    }
  });

  await check('a page that cannot go on', async () => {
    const HTML = '<p>two</p>', a = await alone({ ...ownRecords(), at: AT }), o = a.office();
    // none came before its window went: the plain one's box goes to the first that does
    a.others.open(4711, 's1'); const { panel } = a.tabs.get('s1'), p = await pageOf(panel); a.goes(o, { dead: true }); await now(a, p); p.type('and so on'); const o2 = a.office(12); same(asks(o2), [[null, null, 0]]);
    const key = a.pageCame(o2, 's1', { html: HTML }); await now(a, p); same(panel.webview.html, HTML); panel.got.length = 0; a.starts(o2); same(panel.got.splice(0), [{ type: 'frame', takeBox: { text: 'and so on', shots: [] }, caret: true }]);
    // it had one, but its script has started anew, or never did; or a plain one has its place since
    a.goes(o2); panel.fire({ type: 'ready' }); const o3 = a.office(12); same(asks(o3), [[key, null, 0]]); const k3 = a.pageCame(o3, 's1', { html: '<p>three</p>', known: true, taken: 2 }); await waited(); a.goes(o3); const o4 = a.office(12); same(asks(o4), [[k3, null, 0]]);
    const k4 = a.pageCame(o4, 's1', { html: '<p>four</p>', known: true }); panel.fire({ type: 'ready' }); a.goes(o4, { dead: true }); panel.fire({ type: 'ready' }); await now(a, p); same(p.strip(), [GONE, '']); const o5 = a.office(12); same(asks(o5), [[k4, null, 0]]);
    a.perch.dispose();
    // nor can a plain one that stood in for its page while that window was slow; nor one whose script isn't there yet
    for (const opens of [(b, x) => { b.others.open(4711, 's1'); b.quiet(x, true); b.tabs.get('s1').panel.fire({ type: 'frame', here: true }); return null; }, (b, x) => b.opens(x, 's1', { ready: false }).key]) {
      const b = await alone({ ...ownRecords(), at: AT }), x = b.office(), had = opens(b, x), next = b.office(12); b.goes(x); same(asks(next), [[had, null, 0]]); b.perch.dispose();
    }
  });

  // its script starts anew while that window is asked: the page goes on, and counts on from what that had taken. It has
  // a box as soon as that window shows the chat in it once more
  await check('its script starts anew on the way back', async () => {
    const a = await alone({ ...ownRecords(), at: AT }), o = a.office(), { key, page, told } = a.opens(o); a.goes(o); const o2 = a.office(); page.fire({ type: 'ready' }); same(told(), []); a.pageCame(o2, 's1', back({ taken: 7 })); same(told(), [{ type: 'frame', taken: 7, waits: [] }]);
    a.others.open(4711, 's1'); same(told(), []); a.says(o2, { t: 'post', page: key, msg: { type: 'tabs' } }); same(told(), [{ type: 'tabs' }, { type: 'frame', caret: true }]);
    a.goes(o2); const o3 = a.office(); same(asks(o3), [[key, 'a1', 0]]); a.pageCame(o3, 's1', back()); told();
    // it had a strip, and shows it once more: no plain page takes its place now, as that window may say that it goes on
    a.goes(o3, { dead: true }); const o4 = a.office(12); same([asks(o4), told()], [[[key, 'a1', 0]], [strip(GONE)]]); page.fire({ type: 'ready' }); await a.later(60000); same([told(), page.webview.html], [[strip(GONE)], '<p>one</p>']);
    a.pageCame(o4, 's1', back({ known: false })); same([told(), page.webview.html], [[TAKEN, OVER], '<p>one</p>']); page.fire({ type: 'stop', sid: 's1' }); same(o4.sent.at(-1).msg, { type: 'stop', sid: 's1' });
    a.perch.dispose();
  });
}

// ---- this window has started again: the tabs that VS Code brings back, by what was kept of their chats

const KEPT = 'perch.sharedTabs.v1', RECORD = { sid: 's1', title: 'Release notes', kind: 'claude', conversation: 'sess-1', blank: false, folder: '/work/app', window: 'works', how: 'desktop', pid: 4711 }, SO = { ...RECORD, title: 'And so on …' };
/** This window as it starts with these records kept, and VS Code with the tab of each, which waits until it is shown;
 *  and that on chat `sid`, as he goes there. */
const again = (records, x) => alone({ ...ownRecords(), at: AT, state: { [KEPT]: records }, waits: records.map(({ title }) => title), ...x });
function brings(a, sid = 's1', x) {
  const { waiting } = a.ui, { title } = kept(a).find((r) => r.sid === sid) || RECORD, i = waiting.findIndex((t) => t.input.viewType.endsWith('perch.shared') && t.label === title);
  if (i >= 0) waiting.splice(i, 1);
  return a.m.restorePanel(sid, title, 'perch.shared', x);
}
const kept = (a) => a.m.memento.get(KEPT);
/** What gives the promise for a window to have met the others (aloneWindow.js), kept as the test says met(). */
const meeting = () => { const x = { joins: () => new Promise((r) => { x.met = r; }) }; return x; };

async function itsTabsComeBack() {
  await check('what is kept of a tab', async () => {
    const a = await alone({ ...ownRecords(), at: AT }), { memento, globalState } = a.m, { update } = memento, o = a.office(4711, { list: LIST }), lists = (...list) => a.says(o, { t: 'chats', list }); let writes = 0;
    memento.update = (k, v) => { writes += k === KEPT ? 1 : 0; return update(k, v); };
    // from the click on, though its page never came; and the folder that it works in, which comes with the page. Of a
    // chat that isn't in that window's list yet, what is known
    a.others.open(4711, 's7'); same(kept(a), [{ ...RECORD, sid: 's7', title: SAID, kind: '', conversation: '', folder: '' }]); a.tabs.get('s7').panel.dispose(); same(kept(a), []);
    a.others.open(4711, 's1'); same(kept(a), [{ ...RECORD, folder: '' }]); a.pageCame(o, 's1'); same(kept(a), [RECORD]);
    // then as its row in that window's list changes: its name, and the conversation that opens it again, whosever it is
    lists(row({ sid: 's1', ...TALKED, title: 'Notes of 1.2', kind: 'codex' })); same(kept(a), [{ ...RECORD, title: 'Notes of 1.2' }], 'it has said nothing in Codex yet');
    const IN_CODEX = { sid: 's1', title: 'Notes of 1.2', kind: 'codex', conversations: ['codex:sess-2', 'claude:sess-1'] }, now = { ...RECORD, title: 'Notes of 1.2', kind: 'codex', conversation: 'sess-2' }; lists(row(IN_CODEX)); same(kept(a), [now]);
    writes = 0; lists(row({ ...IN_CODEX, state: 'done', doneAt: AT }), row({ sid: 's2', kind: 'codex', blank: true, title: 'Fix the login page' })); same(writes, 0, 'nothing else of it is kept');
    // each tab has its own, in this workspace's state: a window of another folder has no such tab
    const { page } = a.opens(o, 's2'), other = { ...RECORD, sid: 's2', title: 'Fix the login page', kind: 'codex', conversation: '', blank: true }; same([kept(a), globalState.get(KEPT)], [[now, other], undefined]);
    // its window comes back as another process, over SSH
    a.goes(o, { dead: true }); const o2 = a.office(12, { how: 'SSH', list: [row(IN_CODEX)] }); a.pageCame(o2, 's1', { folder: '/work/api' }); same(kept(a), [other, { ...now, folder: '/work/api', how: 'SSH', pid: 12 }]);
    // it goes as he closes the tab, and stays as this window closes
    page.dispose(); const last = kept(a); same(last.map((x) => x.sid), ['s1']); a.perch.dispose(); for (const p of a.ui.panels) p.dispose(); same(kept(a), last);
    // the last hundred are kept: a tab that VS Code brought back and he closed unseen is no more, and nothing says so
    const all = Array.from({ length: 100 }, (_, i) => ({ ...RECORD, sid: `x${i}` })), b = await again(all); b.office(4711, { list: LIST }); b.others.open(4711, 's1'); same(kept(b).map((x) => x.sid), [...all.slice(1).map((x) => x.sid), 's1']);
    b.perch.dispose();
  });

  // VS Code shows the tab before this window has heard from the others, or after: it goes straight to its chat, and no
  // strip shows in between
  await check('brought back, and its window is there', async () => {
    // shown before that window has said hello, before it has said which chats it has, and after
    for (const when of [0, 1, 2]) {
      const met = meeting(), a = await again([RECORD], met), HTML = '<p>two</p>'; let o, page; const nothing = async (step) => { if (when === step) page = brings(a); await a.later(900); if (page) same([when, o?.sent, page.webview.html], [when, o && [], '']); };
      await nothing(0); o = a.office(4711, { list: null }); met.met(); await nothing(1); a.says(o, { t: 'chats', list: LIST }); if (when === 2) page = brings(a);
      await a.later(60000); same([when, o.sent.map(({ t, page: had, chat, have, puts, seen }) => [t, had, chat, have, puts, seen]), o.watched, page.webview.html], [when, [['open', null, 's1', null, 0, { visible: true, active: false }]], true, '']);
      const key = a.pageCame(o, 's1', { html: HTML, title: '● Release notes' }); a.starts(o); page.fire({ type: 'stop', sid: 's1' }); same([when, page.webview.html, page.title, page.disposed, page.got], [when, HTML, '● Release notes', false, []]);
      same(o.sent.slice(1), [{ t: 'seen', page: key, visible: true, active: false }, { t: 'say', page: key, msg: { type: 'ready' } }, { t: 'say', page: key, msg: { type: 'stop', sid: 's1' } }]);
      // the tab is as one that was opened with a click
      a.others.open(4711, 's1'); same([page.reveals, a.ui.panels.length], [1, 1]); a.goes(o, { dead: true }); same(page.got.at(-1), strip(GONE)); page.dispose(); same(kept(a), []);
      a.perch.dispose();
    }
    // it has its vendor's icon at once, as an own tab does, before anything is known of its window
    for (const kind of ['claude', 'codex', '']) { const a = await again([{ ...RECORD, kind }], meeting()), page = brings(a); same([kind, iconOf(a, page), page.webview.html], [kind, kind || undefined, '']); a.perch.dispose(); }
    // that window is there, and doesn't answer
    const a = await again([RECORD]), o = a.office(4711, { list: LIST }); a.quiet(o, true); const p = await pageOf(brings(a)); await now(a, p); same(p.strip(), [`${SAID} isn't answering`, '']);
    a.perch.dispose();
  });

  await check('brought back, and no window has its chat', async () => {
    const other = row({ sid: 's7' }), EMPTY = `This chat was closed in ${SAID} before it had a message.`;
    /** What the tab says as soon as this window has met the others, each of them [pid, its list]. */
    const says = async (record, offices, x) => { const a = await again([{ ...RECORD, ...record }], x); for (const [pid, list, is] of offices) a.office(pid, { list, ...is }); const page = brings(a), p = await pageOf(page); await now(a, p); same([p.loads, page.title, p.state], [1, 'Release notes', { sid: 's1' }]); a.perch.dispose(); return p.strip(); };
    same([await says({}, []), await says({ how: 'SSH' }, [[12, [other]]])], [[GONE, ''], [GONE.replace(SAID, 'works (SSH)'), '']]);
    // the window that had it is there without it: it was closed there while this one was away
    same([await says({}, [[12, LIST.map((x) => ({ ...x, sid: 's8' }))], [4711, [other]]]), await says({ blank: true }, [[4711, []]])], [[CLOSED, HERE.label], [EMPTY, '']]);
    same(await says({}, [], { config: { 'otherWindows.enabled': false } }), [OFF_HERE, TOO.label]);
    // another window isn't that one, though its process has the number that one's had: nobody has closed the chat there
    for (const other1 of [[12, [other]], [4711, [other], { window: 'api' }], [4711, [other], { how: 'browser' }]]) same([other1, await says({}, [other1])], [other1, [GONE, '']]);

    // so it is where that window says it only once the tab is there
    const a = await again([RECORD]), p = await pageOf(brings(a)); await now(a, p); same(p.strip(), [GONE, '']); a.office(4711, { list: [other] }); await now(a, p); same(p.strip(), [CLOSED, HERE.label]); a.perch.dispose();
    // and what the windows write of themselves counts here too, by the conversation that was kept
    const { publishOpen, unpublish } = require('../src/itemChats'), b = await again([RECORD]), dir = b.perch.openTabsDir(), pid = process.ppid; publishOpen(dir, { pid, window: 'works', how: 'desktop', sessions: ['sess-1'], codex: [], tabs: [], sharing: false });
    const p2 = await pageOf(brings(b)); await now(b, p2); same(p2.strip(), [OFF, TOO.label]); unpublish(dir, pid); await now(b, p2); same(p2.strip(), [GONE, '']); b.perch.dispose();
    // that window is there, and slow to say which chats it has: nobody has closed this one
    const c = await again([RECORD]); await c.later(2000); c.office(4711, { list: null }); const p3 = await pageOf(brings(c)); await now(c, p3); same(p3.strip(), [GONE, '']); c.perch.dispose();
  });

  // what he types while his chat's window is away is in the box of its page, as that comes
  await check('brought back, and its window comes later', async () => {
    const a = await again([RECORD]), page = brings(a), p = await pageOf(page); await now(a, p, 60000); p.type('and so on'); a.others.tabs.add(['/work/a.md']); const o = a.office(12, { list: LIST }), HTML = '<p>two</p>';
    same([asks(o), p.strip()], [[[null, null, 0]], [GONE, '']]); const key = a.pageCame(o, 's1', { html: HTML }); await now(a, p); same([page.webview.html, p.loads], [HTML, 2]); page.got.length = 0; a.starts(o);
    same([page.got, o.sent.filter((x) => x.t === 'add')], [[{ type: 'frame', takeBox: { text: 'and so on', shots: [] }, caret: true }], [{ t: 'add', page: key, n: 1, files: ['/work/a.md'] }]]);
    a.perch.dispose();
  });

  // nothing says that a window has gone before this one, as it starts, has met those that are there and has their
  // chats; a window that is slow with that holds it up for two seconds
  await check('it waits for the others, for a moment', async () => {
    const waits = async (how, does, over) => {
      const met = meeting(), a = await again([RECORD], met), page = brings(a), p = shown(page), none = () => { same([how, p.loads, page.got], [how, 0, []]); }, says = async () => { await now(a, p); same([how, p.strip()], [how, [GONE, '']]); };
      const goes = does(a, met); await now(a, p, 1000); none(); await now(a, p, 999); none(); if (over) { goes(); for (let i = 0; i < 20; i++) await null; assert.ok(page.webview.html, how); } else await a.later(1); await says(); a.perch.dispose();
    };
    await waits('one says no hello', (a) => { a.office(12, { list: [] }); }); await waits('one says nothing of its chats', (a, { met }) => { a.office(12, { list: [] }); a.office(13, { list: null }); a.office(14, { list: [] }); met(); });
    // then it is said at once, with no timer between: the last of them has said so, though it has none, or the last
    // hello has come. One that can't be joined sends no chats, nor does one that has gone again
    await waits('all have', (a, { met }) => { const o = a.office(12, { list: null }); a.office(13, { same: false }); a.goes(a.office(14, { list: null })); met(); return () => a.says(o, { t: 'chats', list: [] }); }, true); await waits('all are there', (a, { met }) => { a.office(12, { list: [] }); return met; }, true);
  });

  // the setting is switched off and on again here: the strip that is there stays until this window has met the others
  await check('on again', async () => {
    const met = meeting(), a = await alone({ ...ownRecords(), at: AT, ...met }); met.met(); await flush(); const o = a.office(4711, { list: LIST }), { key, told } = a.opens(o), turns = (yes) => { a.m.changeConfig({ 'otherWindows.enabled': yes }); };
    turns(false); same(told(), [strip(OFF_HERE, TOO)]); await a.later(60000); turns(true); await a.later(1000); same(told(), []);
    const o2 = a.office(4711, { list: LIST }); met.met(); await a.later(60000); same([asks(o2), told()], [[[key, 'a1', 0]], [stripAlone(OFF_HERE)]]); a.pageCame(o2, 's1', back()); same(told(), [TAKEN, OVER]);
    a.perch.dispose();
    // off before it has met them: there is nothing to wait for
    const b = await again([RECORD], meeting()), p = shown(brings(b)); b.m.changeConfig({ 'otherWindows.enabled': false }); await now(b, p); same([p.strip(), p.loads], [[OFF_HERE, TOO.label], 1]); b.perch.dispose();
  });

  await check('a tab that is not to come back', async () => {
    const a = await again([RECORD]), o = a.office(4711, { list: LIST }), { page, sent } = a.opens(o);
    // nothing is known of its chat, or its page had nothing kept, or that chat has a tab by now, which goes on; and no
    // other chat of its name is without one
    same([brings(a, 's7'), a.m.restorePanel(undefined, 'Release notes', 'perch.shared'), brings(a)].map((x) => x.disposed), [true, true, true]); same([page.disposed, a.tabs.all().length, kept(a)], [false, 1, [RECORD]]);
    page.fire({ type: 'stop', sid: 's1' }); same(sent().map((x) => x.t), ['say']);
    a.perch.dispose();
  });

  // a tab that VS Code has brought back has no page until it is shown, nor has one whose page has outlived this
  // window's extensions. A click on its chat puts one in its place
  await check('a click on the chat while its tab waits', async () => {
    const WAITS = { type: 'perch.shared' }, LOGIN = 'Fix the login page', titles = { s1: 'Release notes', s2: LOGIN, s3: LOGIN, s4: 'Tidy the tests', s5: LOGIN }, list = Object.entries(titles).map(([sid, title]) => row({ sid, title }));
    const a = await again(['s1', 's2', 's4', 's5'].map((sid) => ({ ...RECORD, sid, title: titles[sid] })), { waits: [] }), { ui, m } = a, tabs = () => ui.panels.filter((p) => !p.disposed).map((p) => [p.title, p.viewColumn]), clicks = (sid) => { a.others.open(4711, sid, { column: 1 }); return [tabs(), ui.closedTabs.splice(0)]; };
    const o = a.office(4711, { list }), own = m.waitingTab(titles.s1), other = m.waitingTab(LOGIN, WAITS); m.waitingTab('● Release notes', { ...WAITS, column: 3 }); ui.addedGroups.push({ viewColumn: 1, tabs: [] });
    // where that one is, and it goes. An own tab of its name isn't touched
    const now = [[titles.s1, 3]]; same([clicks('s1'), ui.waiting], [[now, ['● Release notes']], [own, other]]);
    // there it has a page: it is brought to the front
    m.waitingTab(titles.s1, WAITS); same(clicks('s1'), [now, []]);
    // a chat that had no tab here has none that waits, whatever its name
    now.push([LOGIN, 1]); same(clicks('s3'), [now, []]); a.pageCame(o, 's3', { title: `● ${LOGIN}` }); now[1][0] = `● ${LOGIN}`;
    // nor does one that has a page, of another chat with its name, make way for a chat whose own tab went unseen
    ui.waiting.splice(ui.waiting.indexOf(other), 1); now.push([LOGIN, 1]); same(clicks('s5'), [now, []]); ui.waiting.push(other);
    // where another has its name, with a page or with none, a click closes none of them: its own goes as it is shown
    now.push([LOGIN, 1]); same(clicks('s2'), [now, []]); same([brings(a, 's2').disposed, tabs()], [true, now]); for (const column of [1, 2]) m.waitingTab(titles.s4, { ...WAITS, column }); now.push([titles.s4, 1]); same(clicks('s4'), [now, []]);
    a.perch.dispose();
    // it went by itself just then, as VS Code says. Its name ends as a tab's did once while its chat worked (tabName)
    const b = await again([SO]), went = []; b.office(4711, { list }); b.m.vscode.window.tabGroups.close = async (t) => { went.push(t.label); throw new Error('gone'); }; b.others.open(4711, 's1'); await flush(); same([went, b.tabs.get('s1').panel.disposed], [[SO.title], false]);
    b.perch.dispose();
  });

  // what other parts of Agentic Works put in a box is for the tab that he had in front as this window came back, also
  // once he has gone from there to a file
  await check('brought back in front', async () => {
    for (const active of [true, false]) {
      const a = await again([RECORD]); a.office(4711, { list: LIST }); const own = a.perch.addSession('claude', { name: 'Tidy the tests' }), page = brings(a, 's1', { active }), last = () => a.tabs.last()?.sid;
      same([active, last()], [active, active ? 's1' : undefined]); for (const x of [page, a.perch.panels.get(own.id).panel]) x.show(true, false); same([active, last()], [active, active ? 's1' : undefined]); a.perch.dispose();
    }
  });

  // VS Code on the web saves every few seconds which tabs are open, only while its page has the focus, and as that
  // closes only if the browser gives it the time. So it can start without one that was there. That comes back by its
  // record, once VS Code has had its time to bring back those that it has
  const LOGIN = 'Fix the login page', two = [RECORD, { ...RECORD, sid: 's2', title: LOGIN, kind: 'codex', pid: 12 }], sids = (list) => list.map((x) => x.sid).sort();
  await check('tabs that VS Code has lost', async () => {
    const a = await again(two, { waits: [] }), o = a.office(4711, { list: LIST }), HTML = '<p>two</p>', made = [], { window } = a.m.vscode, { createWebviewPanel } = window;
    const chats = [[3, true], [3, true], [3, false], [1, true]].map(([viewColumn, visible]) => Object.assign(a.perch.panels.get(a.perch.addSession('claude').id).panel, { viewColumn, visible }));
    window.createWebviewPanel = (...x) => { made.push([...x, chats[1].reveals]); return createWebviewPanel(...x); };
    // in the order of their records, where a new chat opens, and behind the chat that is in front there: VS Code shows
    // each as it is made. None takes the keyboard
    const as = (title) => ['perch.shared', title, { viewColumn: 3, preserveFocus: true }, { enableScripts: true, retainContextWhenHidden: true }, 0];
    a.restored(); same([made, chats.map((p) => p.reveals), chats[3].active], [[as('Release notes'), as(LOGIN)], [0, 1, 0, 0], true]); same(o.sent.map((m) => m.seen), [{ visible: false, active: false }]);
    const [first, second] = a.tabs.all().map(({ panel }) => panel); for (const p of [first, second, chats[3]]) p.show(false, false); same(a.tabs.last(), undefined, 'his last was a chat of this window');
    // each is as one that VS Code has brought back: it goes to its chat, or says what became of that one's window
    same([asks(o), [first, second].map((p) => iconOf(a, p))], [[[null, null, 0]], ['claude', 'codex']]); a.pageCame(o, 's1', { html: HTML }); const p = await pageOf(second); await now(a, p); same([first.webview.html, p.strip(), kept(a)], [HTML, [GONE, ''], two]);
    a.perch.dispose();
    // the chat's window hears that he doesn't see it: with a prompt that waits for him, the tab has its mark so. Once
    // VS Code has told better, or that window's page is there, it hears what the tab says
    const c = await again([RECORD], { waits: [] }), o2 = c.office(4711, { list: LIST }), seen = (x) => x.sent.splice(0).map((m) => [m.t, m.seen || { visible: m.visible, active: m.active }]); c.restored(); same(seen(o2), [['open', { visible: false, active: false }]]); await flush(); c.pageCame(o2, 's1'); same(seen(o2), [['seen', { visible: true, active: false }]]);
    c.perch.dispose(); const d = await again([RECORD], { waits: [] }); d.restored(); await flush(); d.ui.panels[0].show(true, true); same(seen(d.office(4711, { list: LIST })), [['open', { visible: true, active: true }]]); d.perch.dispose();
    // a shared tab stays in front as well
    const b = await again([...two, { ...RECORD, sid: 's3', title: 'Tidy the tests' }], { waits: ['Tidy the tests'] }), page = brings(b, 's3', { active: true }); b.restored(); same([sids(b.tabs.all()), page.reveals, b.tabs.last().sid], [['s1', 's2', 's3'], 1, 's3']);
    b.perch.dispose();
  });

  // he may be typing by then: what is in front there before the first of them opens is so again after the last, once,
  // whosever those are, and the keyboard stays where it is
  await check('and chats of his own, behind the tab that he is in', async () => {
    const OWN = ['Tidy the tests', 'Notes of 1.2'], e = await alone(), ids = OWN.map((name) => e.perch.addSession('claude', { name }).id), saved = e.m.memento._dump(); e.perch.dispose();
    const own = (a, i) => a.m.restorePanel(ids[i], OWN[i]), behind = (page) => { page.show(false, false); return page; }, beside = (page) => Object.assign(page, { viewColumn: 1 });
    // the shared tabs that there were, those that VS Code has brought back, and what opens then; and how often each of
    // the ones that were back is shown again
    for (const [name, records, back, opens, reveals] of [
      ['one of his own', [], (a) => [own(a, 1)], [OWN[0]], [1]],
      ['one of his own and a shared one', [RECORD], (a) => [own(a, 1)], [OWN[0], RECORD.title], [1]],
      ['the same, and he is in a shared one', two, (a) => [brings(a)], [...OWN, LOGIN], [1]],
      ['a shared one alone', [RECORD], (a) => [own(a, 0), own(a, 1)], [RECORD.title], [0, 1]],
      ['nothing is in front there', [RECORD], (a) => [behind(own(a, 1))], [OWN[0], RECORD.title], [0]],
      ['the tab in front is in another column', two, (a) => [behind(own(a, 1)), beside(brings(a))], [OWN[0], LOGIN], [0, 0]],
      ['none is lost', [RECORD], (a) => [own(a, 0), own(a, 1), brings(a)], [], [0, 0, 0]],
    ]) {
      const a = await again(records, { state: { ...saved, [KEPT]: records }, waits: [] }), had = back(a); a.restored(); const made = a.ui.panels.filter((p) => !had.includes(p));
      same([name, made.map((p) => p.title), had.map((p) => p.reveals)], [name, opens, reveals]); await flush(); same([name, made.map((p) => p.reveals), a.ui.panels.filter((p) => p.active)], [name, opens.map(() => 0), []]); a.perch.dispose();
    }
  });

  // VS Code locks a chat's group as its first tab opens in it, so of several asked for beside, each would get a group
  // of its own: they are asked for in one column by its number, and so are the lost chats of this window's own
  await check('where they open', async () => {
    const file = { label: 'a.js', input: { uri: {} } }, group = (viewColumn, ...tabs) => ({ viewColumn, tabs }), theirs = ['Tidy the tests', 'Notes of 1.2'], its = [RECORD.title, LOGIN];
    const with2 = await alone(); for (const name of theirs) with2.perch.addSession('claude', { name }); const saved = with2.m.memento._dump(); with2.perch.dispose();
    for (const [own, state] of [[theirs, { ...saved, [KEPT]: two }], [[], { [KEPT]: two }]]) for (const [groups, column, does] of [
      [[group(1, file)], 2], [[group(1), group(2, file)], 3], [[group(2, file), group(1)], 3],   // after the last one, wherever that is in the list
      [[group(1)], 1],                                             // a window that has nothing: beside its group they would split it
      [[group(1, file), group(3)], 3],                             // the group that the last chat has left
      [[group(1, file), group(2, file)], 2, (a) => brings(a)],     // where a chat's tab is already
    ]) {
      const a = await again(two, { state, waits: [] }), had = does ? [does(a)] : []; a.ui.groups = groups; a.restored(); const made = a.ui.panels.filter((p) => !had.includes(p));
      same([groups, made.map((p) => [p.title, p.askedIn])], [groups, [...own, ...its.slice(had.length)].map((title) => [title, column])]); a.perch.dispose();
    }
    // VS Code hasn't said which groups there are: beside, as ever
    const a = await again([RECORD], { waits: [] }); a.ui.groups = []; a.restored(); same(a.ui.panels.map((p) => p.askedIn), [-2]); a.perch.dispose();
  });

  // VS Code writes a tab, and what the tab's page has it keep, at different moments: so a tab can come back without
  // that. Its name says then whose it was
  await check('brought back by its name', async () => {
    /** VS Code shows the tab of this name, with what its page had it keep: nothing, unless that is a chat's `sid`. */
    const shows = (a, label, { sid, ...x } = {}) => { const { waiting } = a.ui; waiting.splice(waiting.findIndex((t) => t.label === label), 1); return a.m.restorePanel(sid, label, 'perch.shared', x); }, there = (a) => a.ui.panels.filter((p) => !p.disposed).length;
    // in view as this window starts; or behind, for him to go there later: till then it isn't one that VS Code has
    // lost. The tab's name can have a mark, and the chat's can end as one with a mark did
    for (const [record, label, later] of [[RECORD, '● Release notes'], [RECORD, '● Release notes', true], [SO, SO.title]]) {
      const a = await again([record, two[1]], { waits: [label, LOGIN] }); if (later) a.restored(); const page = shows(a, label, { active: true }); if (!later) a.restored();
      same([label, later, page.disposed, a.tabs.get('s1')?.panel === page, there(a), a.tabs.last()?.sid, sids(kept(a))], [label, later, false, true, 1, 's1', ['s1', 's2']]); const p = await pageOf(page); await now(a, p); same([p.state, p.strip()], [{ sid: 's1' }, [GONE, '']], 'from now on it has VS Code keep that');
      a.perch.dispose();
    }
    // of chats with one name it is any. Each is there once, whatever VS Code has kept of the other's
    for (const sid of [undefined, 's1', 's3', 's9']) { const a = await again([RECORD, { ...RECORD, sid: 's3' }]), pages = [shows(a, RECORD.title), shows(a, RECORD.title, { sid })]; a.restored(); same([sid, pages.map((p) => p.disposed), sids(a.tabs.all()), there(a)], [sid, [false, false], ['s1', 's3'], 2]); a.perch.dispose(); }
    // its chat has another name since: the tab closes, as VS Code says then, and the chat comes back as a lost one does
    const a = await again([RECORD], { waits: ['Notes of 1.1'] }), page = shows(a, 'Notes of 1.1'); a.m.tabsChanged({ closed: [{ label: 'Notes of 1.1', input: { viewType: 'mainThreadWebview-perch.shared' } }] }); same([page.disposed, a.tabs.all(), kept(a)], [true, [], [RECORD]]); a.restored(); same([sids(a.tabs.all()), there(a)], [['s1'], 1]);
    a.perch.dispose();
  });

  await check('tabs that VS Code has not lost', async () => {
    const all = (...x) => x.map((sid) => ({ ...RECORD, sid })), WAITS = ['Release notes', LOGIN], closes = (a) => { const [t] = a.ui.waiting.splice(0, 1); a.m.tabsChanged({ closed: [t] }); };
    for (const [how, records, waits, does, tabs, left = sids(records)] of [
      ['they wait to be shown', two, WAITS, () => {}, []], ['one is there', two, WAITS, (a) => brings(a), ['s1']],
      // of tabs with one name, as many wait as have no page. One of an own chat is none of them
      ['three of one name', all('s1', 's2', 's3'), ['● Release notes'], (a) => a.m.waitingTab('Release notes'), ['s2', 's3']], ['three, and one is there', all('s1', 's2', 's3'), [WAITS[0], WAITS[0]], (a) => brings(a, 's2'), ['s2', 's3']],
      ['he has closed it', two, WAITS, (a) => brings(a).dispose(), [], ['s2']], ['he has closed it unseen', two, WAITS, closes, [], ['s2']],
      ['its name ends as one with a mark did', [SO], [`● ${SO.title}`], () => {}, []], ['such a one, closed unseen', [SO], [SO.title], closes, [], []],
      ['he has opened its chat again', [RECORD], [], (a) => { a.office(4711, { list: LIST }); a.others.open(4711, 's1'); }, ['s1']], ['this window has gone too', two, [], (a) => a.perch.dispose(), []],
    ]) {
      const a = await again(records, { waits }), there = () => a.ui.panels.filter((p) => !p.disposed); does(a); const had = there().length; a.restored(); same([how, sids(a.tabs.all()), there().length, sids(kept(a))], [how, tabs, tabs.length, left]);
      if (tabs.length === had) same([how, there().filter((p) => p.reveals)], [how, []], 'nothing comes to the front where none was lost'); a.perch.dispose();
    }
    // the other windows' chats aren't shown here: they say so, as those do that VS Code brings back
    const a = await again(two, { waits: [], config: { 'otherWindows.enabled': false } }); a.restored(); const pages = await Promise.all(a.ui.panels.map(pageOf)); await now(a, pages[0]); await pages[1].settled();
    same(pages.map((p) => p.strip()), [[OFF_HERE, TOO.label], [OFF_HERE, TOO.label]]); a.perch.dispose();
  });

  // he closes a tab without having gone there: no page of it says so, and it isn't to come back
  await check('a tab that he closes unseen', async () => {
    const third = { ...RECORD, sid: 's3' }, closes = (a, label, ...opened) => { const { waiting } = a.ui, [t] = waiting.splice(waiting.findIndex((x) => x.label === label), 1); a.m.tabsChanged({ closed: [t], opened }); return sids(kept(a)); };
    const a = await again([...two, third]); a.restored();
    same([closes(a, LOGIN), a.tabs.all()], [['s1', 's3'], []]); a.m.waitingTab('Tidy the tests'); same(closes(a, 'Tidy the tests'), ['s1', 's3']);
    // of two with one name nobody can tell which is closed, but once both are
    same([closes(a, 'Release notes'), closes(a, 'Release notes')], [['s1', 's3'], []]); a.perch.dispose();
    // one of them is there: that says itself when it is closed, before VS Code does or after
    const b = await again([RECORD, third]), page = brings(b); same(closes(b, 'Release notes'), ['s1', 's3']); page.dispose(); same(sids(kept(b)), ['s3']); b.m.tabsChanged({ closed: [{ label: '● Release notes', input: { viewType: 'mainThreadWebview-perch.shared' } }] }); same(kept(b), []);
    b.perch.dispose();
    // VS Code says it too of one that goes to another group, and of the tab of an own chat; and as this window goes
    const c = await again([RECORD]); same(closes(c, 'Release notes', c.m.waitingTab('Release notes', { type: 'perch.shared', column: 3 })), ['s1']); c.perch.dispose(); same(closes(c, 'Release notes'), ['s1']);
    const d = await again([RECORD], { waits: [] }); d.m.waitingTab('Release notes'); same(closes(d, 'Release notes'), ['s1']); d.restored(); same(sids(d.tabs.all()), ['s1']); d.perch.dispose();
  });
}

// ---- Open It Here, and Open Here Too: the conversation in a tab of this window's own, where the shared one was

const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-work-')), NOTES = path.join(WORK, 'a.md'), TYPED = { ...HAD, files: [NOTES] }; fs.writeFileSync(NOTES, 'x');
/** He presses that button of the strip in `page`, which says what is in its box when it is asked. What it was told. */
async function presses(page, { id: did }, box = TYPED) {
  page.got.length = 0; page.fire({ type: 'frame', did }); for (let i = 0; i < 3; i++) await flush();
  const got = page.got.splice(0), ask = got.find((m) => 'giveBox' in m); if (ask && box) page.fire({ type: 'frame', box: { id: ask.giveBox, ...box } });
  return got;
}
/** This window's own chats, each its conversation, name and folder, its tab's column, and whether that is in front. */
const own = (a) => a.perch.sessions.map((s) => { const { panel } = a.perch.panels.get(s.id); return [`${s.kind}:${s.agentSessionId}`, s.title, s.workdir(), panel.viewColumn, panel.active]; });
/** What such a chat's page is told of its box as it gets ready; and the files there. */
const inBox = (a, s) => { const { panel } = a.perch.panels.get(s.id); panel.fire({ type: 'ready' }); return [panel.got.splice(0).map((m) => m.ev || m).filter(({ kind, type }) => type === 'frame' || ['fill', 'line', 'caret'].includes(kind)), s.chips.map((c) => c.path)]; };

async function itsOpening() {
  const { publishOpen } = require('../src/itemChats'), OPENED = ['claude:sess-1', 'Release notes', WORK, 3, true], IN_BOX = [[{ kind: 'fill', text: 'one' }, { type: 'frame', takeBox: { text: '', shots: [SHOT] } }], [NOTES]];
  /** A tab in column 3 on s1, a chat of the office's; and one that nothing has reached for three minutes. */
  const tabOf = async (x) => { const a = await alone({ ...ownRecords(), at: AT, ...x }), o = a.office(4711, { list: LIST }), t = a.opens(o, 's1', { folder: WORK }); t.page.viewColumn = 3; return { a, o, ...t }; };
  const lost = async (x) => { const t = await tabOf(x); t.a.goes(t.o, { dead: true }); await t.a.later(GONE_MS); same(t.told(), [strip(GONE), stripAlone(GONE, HERE)]); return t; };
  /** What a window that lives, and that this one can't join, has written of itself (this test's parent). */
  const wrote = (a, x) => publishOpen(a.perch.openTabsDir(), { pid: process.ppid, window: 'api', how: 'browser', sessions: ['sess-1'], codex: [], tabs: [], sharing: true, ...x });

  await check('three minutes', async () => {
    for (const dead of [true, false]) {
      const { a, o, page, told } = await tabOf(); a.goes(o, { dead });
      // till then that window may be restarting, and has the chat
      await a.later(GONE_MS - 1); same(told(), [strip(GONE)]); same([await presses(page, HERE), own(a)], [[], []]); await a.later(1); same(told(), [stripAlone(GONE, HERE)]); await a.later(3600000); same(told(), []);
      same([await presses(page, TOO), await presses(page, { id: 'x' }), own(a)], [[], [], []], 'a button that the strip has not');
      // the conversation goes on in a tab of this window's own, in its folder, where the shared one was, with all that
      // was in the box there, and the keyboard
      const [{ giveBox }, ...more] = await presses(page, HERE); same([typeof giveBox, more, own(a), page.disposed, a.tabs.all(), kept(a)], ['number', [], [OPENED], true, [], []]);
      const [s] = a.perch.sessions; same([inBox(a, s), s.anyway, a.ui.warnings], [IN_BOX, false, []]); same(inBox(a, s), [[], [NOTES]], 'as its page starts anew');
      a.perch.dispose();
    }
    // it is back just before: there is nothing to open here. Should it go once more, the three minutes begin anew
    const { a, o, page, told } = await tabOf(); a.goes(o, { dead: true }); await a.later(GONE_MS - 1); told(); const o2 = a.office(12, { list: LIST }); a.pageCame(o2, 's1', back({ known: false })); same(told(), [TAKEN, OVER]); await a.later(3600000); same(told(), []);
    a.goes(o2, { dead: true }); await a.later(GONE_MS - 1); same(told(), [strip(GONE)]); await a.later(1); same(told(), [stripAlone(GONE, HERE)]);
    // the button goes as soon as a window has the chat, before the page is there
    const o3 = a.office(13, { list: LIST }); same([told(), await presses(page, HERE), own(a)], [[stripAlone(GONE)], [], []]); a.pageCame(o3, 's1', back({ known: false })); same(told(), [TAKEN, OVER]);
    a.perch.dispose();
    // one that VS Code has brought back knows only from then on that no window has its chat. The plain page has the box
    const b = await again([{ ...RECORD, folder: WORK }]); await b.later(3600000); const back2 = brings(b), p = await pageOf(back2); await now(b, p); same(p.strip(), [GONE, '']); p.type('and so on'); await now(b, p, GONE_MS - 1); same(p.strip(), [GONE, '']);
    await now(b, p, 1); same(p.strip(), [GONE, HERE.label]); p.press(); await p.settled(); same([own(b).map(([id, , dir]) => [id, dir]), back2.disposed, inBox(b, b.perch.sessions[0])], [[['claude:sess-1', WORK]], true, [[{ kind: 'fill', text: 'and so on' }], []]]);
    b.perch.dispose();
  });

  // where its agent may run in a window that this one can't join: he is asked first, by the name of that one
  await check('Open Here Too', async () => {
    const pid = process.ppid, warns = (who) => [`This chat is open in ${who}. Opening it here too starts a second agent on the same conversation.`, { modal: true, detail: undefined }, 'Open Here Too'];
    for (const [how, does, who] of [
      ['off here', ({ a }) => a.m.changeConfig({ 'otherWindows.enabled': false }), SAID],
      ['off there', ({ a, o }) => { wrote(a, { sharing: false }); a.goes(o); }, 'api (browser)'],
      ['another number', ({ a, o }) => { a.goes(o, { dead: true }); wrote(a, { how: 'SSH' }); a.office(pid, { same: false, number: NUMBER + 1, version: '9.9.9', window: 'api', how: 'SSH' }); }, 'api (SSH)'],
      ['from before the numbers', ({ a, o }) => { wrote(a, { how: undefined, tabs: undefined, codex: undefined, sharing: undefined }); a.goes(o); }, 'api'],
      ['closed there', ({ a, o, key }) => { wrote(a); a.says(o, { t: 'ended', page: key }); }, 'api (browser)'],
      ['gone for three minutes', async ({ a, o }) => { wrote(a); a.goes(o, { dead: true }); await a.later(GONE_MS); }, 'api (browser)'],
    ]) {
      const t = await tabOf(), { a, page, told } = t, { window } = a.m.vscode, { showWarningMessage } = window, asked = []; window.showWarningMessage = (...x) => { asked.push(x); return showWarningMessage(...x); };
      await does(t); await a.later(); const { button, text } = told().at(-1).strip; same([how, button], [how, TOO]); const record = kept(a);
      // Cancel, or Escape: all is as it was
      same([how, await presses(page, TOO), asked.splice(0), own(a), page.disposed, kept(a), JSON.parse(a.tabs.get('s1').strip).text], [how, [], [warns(who)], [], false, record, text]);
      a.ui.answers.push('Open Here Too'); const got = await presses(page, TOO); same([how, got.length, asked, own(a), page.disposed, kept(a)], [how, 1, [warns(who)], [OPENED], true, []]);
      const [s] = a.perch.sessions; same([how, inBox(a, s), s.anyway], [how, IN_BOX, true]);
      a.perch.dispose();
    }
  });

  // what the strip says is up to a second old, and what he is asked takes him its time
  await check('a press that things have overtaken', async () => {
    // a window that can't be joined has the chat open by now: it is that button that he gets
    const one = await lost(); wrote(one.a, { sharing: false }); same([await presses(one.page, HERE), own(one.a)], [[stripAlone(OFF.replace(SAID, 'api (browser)'), TOO)], []]);
    // the shared tab is live again by the time he says yes, or it is closed
    const { window } = one.a.m.vscode; let yes; window.showWarningMessage = () => new Promise((r) => { yes = () => r('Open Here Too'); });
    same(await presses(one.page, TOO), []); const o2 = one.a.office(12, { list: LIST }); one.page.got.length = 0; yes(); await flush(); await flush(); same([one.page.got, own(one.a), one.page.disposed], [[], [], false]);
    one.a.pageCame(o2, 's1', back({ known: false })); one.a.goes(o2, { dead: true }); await one.a.later(); same(one.told().at(-1).strip.button, TOO); await presses(one.page, TOO); one.page.dispose(); yes(); await flush(); await flush(); same([one.page.got, own(one.a)], [[], []]);
    one.a.perch.dispose();
    // VS Code starts the page's script anew meanwhile, as he puts the tab in a window of its own: its box has gone with
    // that, and he presses once more
    const four = await lost(); wrote(four.a); await four.a.later(); four.a.m.vscode.window.showWarningMessage = window.showWarningMessage; await presses(four.page, TOO); four.page.fire({ type: 'ready' }); yes(); await flush(); await flush(); same(own(four.a), []);
    const p = await pageOf(four.page); await now(four.a, p); same(p.strip(), [GONE, TOO.label]); p.press(); await p.settled(); yes(); await flush(); await p.settled(); same([own(four.a), four.page.disposed], [[OPENED], true]);
    four.a.perch.dispose();
    // so it is while the page is asked for its box
    const two = await lost(), [{ giveBox: id }] = await presses(two.page, HERE, null), o3 = two.a.office(12, { list: LIST }), says = (n) => two.page.fire({ type: 'frame', box: { id: n, ...TYPED } }); says(id); same([own(two.a), two.page.disposed], [[], false]); two.a.goes(o3, { dead: true }); await two.a.later(GONE_MS);
    // the page is slow, as over a bad line: he waits, or presses again; and it opens once
    const [{ giveBox: first }] = await presses(two.page, HERE, null); await waited(); const [{ giveBox: second }] = await presses(two.page, HERE, null); await waited(); says(first); same(own(two.a), []); says(second); says(second); same([own(two.a), two.page.disposed], [[OPENED], true]);
    two.a.perch.dispose();
    // two clicks: one question, and one tab
    const three = await lost(); wrote(three.a); await three.a.later(); three.told(); const asked = []; three.a.m.vscode.window.showWarningMessage = (text) => { asked.push(text); return new Promise((r) => { yes = () => r('Open Here Too'); }); };
    await presses(three.page, TOO); await presses(three.page, TOO); same(asked.length, 1); yes(); await flush(); await flush(); const ask = three.page.got.splice(0); same(ask.length, 1); three.page.fire({ type: 'frame', box: { id: ask[0].giveBox, ...TYPED } }); same(own(three.a), [OPENED]);
    three.a.perch.dispose();
  });

  // two agents on one conversation are never the way: where a chat of this window has it, or one of a window that is
  // joined, that one is shown, and gets the box at its end
  await check('a chat has the conversation already', async () => {
    // one of this window's own, before one of another window's that has it too
    const theirs = [row({ sid: 's7' }), row({ sid: 's8', title: 'Notes', conversations: ['claude:sess-9', 'claude:sess-1'] })];
    for (const [conversation, location] of [['sess-1', 'editor'], ['sess-1', 'sidebar'], ['sess-9', 'editor']]) {
      const { a, page } = await lost(), mine = a.perch.addSession('claude', { resume: conversation, title: 'Notes', location }); a.office(12, { list: theirs }); mine.send('look'); await flush();
      const anyway = mine.anyway = location === 'sidebar'; if (conversation === 'sess-9') mine.periods.unshift({ kind: 'claude', resume: 'sess-1', said: true });   // one that it had before
      const tab = a.perch.panels.get(mine.id)?.panel; if (tab) { tab.fire({ type: 'ready' }); tab.fire({ type: 'frame', focused: 1 }); tab.show(false, false); tab.got.length = 0; }
      await presses(page, HERE); same([a.perch.sessions.length, a.tabs.all(), page.disposed, a.perch.active()?.id === mine.id, mine.anyway, mine.chips.map((c) => c.path)], [1, [], true, true, anyway, [NOTES]]);
      const told = tab ? tab.got.map((m) => m.ev || m).filter(({ kind, type }) => type === 'frame' || ['fill', 'line', 'caret'].includes(kind)) : [mine.prefill]; same(told, tab ? [{ kind: 'line', text: 'one' }, { kind: 'caret' }, { type: 'frame', takeBox: { text: '', shots: [SHOT] } }] : ['one']);
      a.perch.dispose();
    }
    // Claude's conversation of a number isn't Codex's of that number
    for (const [kind, has] of [['claude', ['codex:sess-1', 'claude:sess-1']], ['codex', ['codex:sess-1']]]) {
      const a = await again([{ ...RECORD, kind }]), page = brings(a); page.fire({ type: 'frame', here: true }); await a.later(GONE_MS); a.perch.addSession('codex', { resume: 'sess-1', title: 'Notes' });
      await presses(page, HERE); same([own(a).map(([id]) => id), page.disposed], [has, true]); a.perch.dispose();
    }

    // in a window that is joined: a shared tab on that chat takes this one's place, or the one that is there
    for (const open of [false, true]) {
      const { a, page } = await lost(); a.office(11, { list: [row({ sid: 's6' })] }); const o2 = a.office(12, { list: theirs }); a.others.open(4711, 's1', { fill: 'for DEMO-1' }); if (open) { a.opens(o2, 's8').page.viewColumn = 2; a.tabs.get('s8').panel.got.length = 0; }
      await presses(page, HERE); const { panel } = a.tabs.get('s8'); same([own(a), page.disposed, a.tabs.all().length, panel.title, panel.viewColumn, panel.active, panel.reveals], [[], true, 1, open ? 'Release notes' : 'Notes', open ? 2 : 3, true, open ? 1 : 0]);
      if (!open) { a.pageCame(o2, 's8'); a.starts(o2, 's8'); }
      same([o2.sent.filter((x) => x.t === 'add').map(({ page: _, t, ...x }) => x), Object.assign({}, ...panel.got.filter((m) => m.type === 'frame'))], [[{ n: 1, text: 'one', how: 'line' }, { n: 2, text: 'for DEMO-1', how: 'line' }, { n: 3, files: [NOTES] }], { type: 'frame', takeBox: { text: '', shots: [SHOT] }, caret: true }]);
      a.perch.dispose();
    }
    // the page of that one is just giving way to another, and what he had typed there waits for the new one: it is
    // there once, with what this box had
    const { a: b, page: from } = await lost(), has = b.office(12, { list: theirs }), its = b.opens(has, 's8'); b.goes(has, { dead: true }); const next = b.office(13, { list: theirs }); b.pageCame(next, 's8', { html: '<p>two</p>' }); its.page.fire({ type: 'frame', box: { id: its.told().at(-1).giveBox, ...HAD, text: 'typed there', files: [] } });
    await presses(from, HERE); b.starts(next, 's8'); same(its.told().filter((m) => m.takeBox), [{ type: 'frame', takeBox: { text: 'typed there', shots: [SHOT, SHOT] }, caret: true }]); b.perch.dispose();
    // Claude's and Codex's of one number are two there as well; and a box with pictures alone has no words to give
    const a = await again([{ ...RECORD, kind: 'codex' }]), o = a.office(12, { list: ['claude', 'codex'].map((kind) => row({ sid: kind, conversations: [`${kind}:sess-1`] })) }), page = brings(a); page.fire({ type: 'frame', here: true }); await a.later(GONE_MS); await presses(page, HERE, { ...TYPED, text: ' ', files: [] });
    same(a.tabs.all().map((x) => x.sid), ['codex']); a.pageCame(o, 'codex'); const { panel } = a.tabs.get('codex'); a.starts(o, 'codex'); same([o.sent.filter((x) => x.t === 'add'), panel.got], [[], [{ type: 'frame', takeBox: { text: '', shots: [SHOT] }, caret: true }]]);
    a.perch.dispose();
  });

  // it is where the shared one was, whichever column this window's other tabs are in, and wherever new ones open
  await check('where it opens', async () => {
    for (const joined of [false, true]) {
      const { a, page } = await lost({ config: { newTabs: 'sidebar' } }), first = a.perch.addSession('claude', { location: 'editor' }); a.perch.panels.get(first.id).panel.viewColumn = 1; if (joined) a.office(12, { list: [row({ sid: 's8', ...TALKED })] });
      await presses(page, HERE); same(a.ui.panels.filter((p) => !p.disposed).map((p) => [p.viewType, p.viewColumn]), [['perch.session', 1], [joined ? 'perch.shared' : 'perch.session', 3]]);
      a.perch.dispose();
    }
  });

  // with the box goes what waited for it: what was put there from here and that window isn't known to have, and
  // pictures that a plain page couldn't take
  await check('what waited for its box', async () => {
    const a = await alone({ ...ownRecords(), at: AT }), o = a.office(4711, { list: LIST }), { page, key } = a.opens(o); a.others.tabs.insert('look'); a.others.tabs.insert('at this'); a.says(o, { t: 'post', page: key, msg: WORDS('look'), added: 1 }); a.goes(o, { dead: true });
    const o2 = a.office(12, { list: LIST }); a.pageCame(o2, 's1', { html: '<p>two</p>' }); const { giveBox: id } = page.got.at(-1); await waited(); a.goes(o2, { dead: true }); const p = await pageOf(page); page.fire({ type: 'frame', box: { id, ...TYPED, files: [] } }); await now(a, p); p.type(`${p.box()[0]}\n\nand so on`);
    page.fire({ type: 'drop', sid: 's1', uris: [`file://${NOTES}`] }); a.others.open(4711, 's1', { fill: 'for DEMO-1' }); await now(a, p, GONE_MS); p.press(); await p.settled();
    same(inBox(a, a.perch.sessions[0]), [[{ kind: 'fill', text: 'one\n\nand so on\nat this\nfor DEMO-1' }, { type: 'frame', takeBox: { text: '', shots: [SHOT] } }], [NOTES]]);
    // two boxes for one chat before its page is there
    const s = a.perch.addSession('claude'), PICS = ['one', 'two', 'three'].map((data) => ({ ...SHOT, data })); [PICS.slice(0, 2), PICS.slice(2)].forEach((shots, i) => a.perch.takeBox(s, { words: [`for DEMO-${i + 1}`], shots, files: [] }));
    same(inBox(a, s), [[{ kind: 'fill', text: 'for DEMO-1\nfor DEMO-2' }, { type: 'frame', takeBox: { text: '', shots: PICS } }], []]);
    a.perch.dispose();
  });

  // it opens as a click on a closed session in the Sessions list does: on the profile that new tabs are on here, and
  // with the pack that the chat was last on here
  await check('as from the Sessions list', async () => {
    const PROFILES = ['p1', 'p2'].map((id) => ({ id, name: id, vendor: 'claude', way: 'signIn', folder: `~/.claude-${id}` }));
    const { a, page } = await lost({ profiles: { version: 1, profiles: PROFILES, last: { claude: 'p2', codex: null } }, state: { 'perch.packBySession.v1': { 'claude:sess-1': { pack: 'none', told: 'none' } } } });
    await presses(page, HERE); const [s] = a.perch.sessions, { id: _, ...is } = s.toState(); same([s.profile, s.pack, a.perch.addSession('claude').pack === 'none'], ['p2', 'none', false]);
    a.perch.closeSession(s.id); const t = a.perch.resumeSession({ kind: 'claude', id: 'sess-1', title: 'Release notes' }), { id, ...was } = t.toState(); same(is, { ...was, dir: WORK });
    a.perch.dispose();
  });

  await check('its folder, and whose it is', async () => {
    for (const [folder, dir, notes] of [['', null, []], [process.cwd(), null, []], [WORK, WORK, []], ['/work/gone', null, ["this chat ran in /work/gone, which isn't on this machine now"]]]) {
      const a = await again([{ ...RECORD, folder, kind: 'codex', conversation: 'sess-2', how: 'SSH' }]), page = brings(a), p = await pageOf(page); await now(a, p); await now(a, p, GONE_MS); p.press(); await p.settled();
      const [s] = a.perch.sessions; same([folder, s.kind, s.agentSessionId, s.dir, s.history.filter((h) => h.kind === 'note' && h.text.startsWith('this chat ran')).map((h) => h.text)], [folder, 'codex', 'sess-2', dir, notes]); a.perch.dispose();
    }
  });

  // this window closes before the page of the new tab is there: what he had typed is in its box as it opens again
  await check('it closes just then', async () => {
    const { a, page } = await lost(); await presses(page, HERE); const [s] = a.perch.sessions; same(require('../src/waitStore').load(a.perch.waitsDir, s.id).box, { text: 'one', files: [NOTES] });
    a.perch.dispose();
  });
}

// ---- the page that a window writes, its script run, and this window: what each says crosses what the other does

/** The least by which such a page shows chat s1, and has a box. */
const SHOWS = { type: 'tabs', tabs: [{ id: 's1', kind: 'claude', title: 'Release notes', models: [], efforts: [], modes: [], chips: [] }], active: 's1', single: true };
/** A tab on chat s1 of `o`, which has written its page, and shown the chat there: that page, to type in. */
async function written(a, o) {
  a.others.open(o.pid, 's1'); const { next: key } = o.asked.get('s1'), { panel } = a.tabs.get('s1');
  a.pageCame(o, 's1', { folder: WORK, html: getHtml({ nonce: 'n', cspSource: 'x', shared: { window: SAID, key } }) });
  const p = await pageOf(panel); a.says(o, { t: 'post', page: key, msg: SHOWS }); await p.settled(); return p;
}
/** He opens the chat here, three minutes later: what is in the box of its new tab, but for the caret. */
async function openedHere(a, p) {
  await now(a, p, GONE_MS); same(p.strip(), [GONE, HERE.label]); p.press(); await p.settled();
  return inBox(a, a.perch.sessions[0])[0].filter(({ kind }) => kind !== 'caret');
}

async function pageAndWindow() {
  // that window is back with another page as he presses Enter, before his own page has heard that it was gone: nobody
  // takes the message. The page has it in the box as it is asked for that, and out of it by the word that this window
  // got it. Now that window goes again, before the other page is here
  await check('sent as its window comes with another page', async () => {
    const a = await alone({ ...ownRecords(), at: AT }), o = a.office(4711, { list: LIST }), p = await written(a, o);
    p.type('one'); p.key('Enter'); a.goes(o, { dead: true }); const o2 = a.office(12, { list: LIST }); a.pageCame(o2, 's1', { html: '<p>two</p>' }); a.goes(o2, { dead: true });
    await now(a, p); same([p.loads, p.strip(), p.box()[0], p.lost()], [1, [GONE, ''], 'one', false]); same(await openedHere(a, p), [{ kind: 'fill', text: 'one' }]);
    a.perch.dispose();
  });

  // words put in the box from here, which the page hears of only as the two are joined again: they are there from then
  // on, and no more here
  await check('words that the page had missed', async () => {
    const a = await alone({ ...ownRecords(), at: AT }), o = a.office(4711, { list: LIST }), p = await written(a, o); a.tabs.insert('look'); a.goes(o);
    const o2 = a.office(4711, { list: LIST }); a.pageCame(o2, 's1', { html: '<p>two</p>', known: true, added: 1, missed: [{ put: 1, added: 1, msg: WORDS('look') }] }); a.goes(o2, { dead: true });
    await now(a, p); same([p.loads, p.strip(), p.box()[0]], [1, [GONE, ''], 'look']); same(await openedHere(a, p), [{ kind: 'fill', text: 'look' }]);
    a.perch.dispose();
  });

  // the chat goes on in another window that has it too. What the one before never took of his messages is in the box
  // again; and so is what waited there for its turn, where the chat was closed. Where he goes to the other's chat
  // himself, that waits there still. What had its turn is in neither box
  await check('sent as its chat goes on in another window', async () => {
    for (const [how, goes, waited2] of [['it is closed there', (a, o, key) => a.says(o, { t: 'ended', page: key }), ['two']], ['he clicks on the other', (a) => a.others.open(12, 's1'), []]]) {
      const a = await alone({ ...ownRecords(), at: AT }), o = a.office(4711, { list: LIST }), p = await written(a, o), { key } = a.tabs.get('s1'), o2 = a.office(12, { list: LIST });
      const says = (x, ...msgs) => { for (const msg of msgs) a.says(x, { t: 'post', page: key, msg }); return p.settled(); }, ev = (kind, x) => ({ type: 'event', sid: 's1', ev: { kind, ...x } });
      for (const text of ['one', 'two', 'three']) { p.type(text); p.key('Enter'); } p.type('and so on'); await p.settled();
      await says(o, { type: 'sent', sid: 's1', n: 2 }, ev('user', { text: 'one', by: `${key}#1` }), ev('user', { text: 'two', by: `${key}#2`, queued: true, qid: 'q2' }));
      goes(a, o, key); a.pageCame(o2, 's1', back({ known: false })); await says(o2, SHOWS, ev('clear'), ev('user', { text: 'one' }), ev('busy', { busy: false }));
      same([how, p.lines(), p.box()[0], p.strip(), p.loads], [how, ['one'], [...waited2, 'three', 'and so on'].join('\n\n'), null, 1]); a.tabs.get('s1').panel.dispose(); a.perch.dispose();
    }
  });
}

// ---- over two windows, each a process, with the page that the office wrote run in the web's: he types in that

const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
/** Asks again until `look` finds what it wants, for ten seconds at most. */
async function soon(look) {
  for (const end = Date.now() + 10000; ; await pause(10)) try { return await look(); } catch (e) { if (Date.now() > end) throw e; }
}
/** The two windows of one home, whose records of what is open where are there too, as on one machine; and `again`, a
 *  second one in a browser, where a test wants that. */
async function overTwo(run, { office, web, again: third, home = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-goes-')), ...more } = {}) {
  const meter = { claudeDir: path.join(home, '.claude') };
  const all = await twoWindows({ home, office: { meter, ...office }, web: { meter, ...web }, ...(third && { again: { meter, uiKind: 2, ...third } }), ...more });
  try { await run(all); } catch (e) { await all.close().catch(() => { /* e says more */ }); throw e; }
  await all.close();
}
/** A chat of the office's, made as `o` says, in a tab of the web's: its page has the chat, and what was said in it. */
async function opened({ office, web }, o = {}) {
  const sid = await office.run((w, x) => w.chat(x), { title: 'Release notes', ...o });
  await web.until((w, id) => w.perch.others.list().some(({ rows }) => rows.some((r) => r.sid === id)), sid);
  await web.run((w, pid, id) => { w.perch.others.open(pid, id); w.page(id); }, office.pid, sid);
  await web.until((w, id) => !!w.page(id).$('.log'), sid); await soon(async () => same((await shows(web, sid)).lines, o.say ? [o.say] : []));
  return sid;
}
/** What the tab on chat `sid` shows in the web's window: his messages in the chat, the box, the strip, and #lost. */
const shows = (web, sid) => web.run((w, id) => { const p = w.page(id); return { lines: p.lines(), box: p.box(), strip: p.strip(), lost: p.lost() }; }, sid);
const showsSoon = (web, sid, want) => soon(async () => same(await shows(web, sid), { strip: null, lost: false, box: ['', [], []], ...want }));
/** He types that in the box there; with `enter`, he sends what is in it. */
const types = (web, sid, text, enter = false) => web.run((w, id, t, sends) => { const p = w.page(id); if (t !== null) p.type(t); if (sends) p.key('Enter'); }, sid, text, enter);
const sends = (web, sid, text = null) => types(web, sid, text, true);
/** What the agent of the chat was given at the office, since that started. */
const given = (office, sid) => office.run((w, id) => (w.perch.get(id).agent?.sent || []).map(String), sid);
const idle = (office, sid) => office.until((w, id) => !w.perch.get(id).busy, sid);
/** The office ends its connection as it reads the next `type` of a page, with that done or not. */
const breaksAt = (office, type, done) => office.run((w, what, does) => {
  const { guests } = w.perch, { said } = guests;
  guests.said = (guest, msg) => { if (msg.msg?.type !== what) { said(guest, msg); return; } guests.said = said; if (does) said(guest, msg); guest.drop(); };
}, type, done);
/** The page on chat `sid` has been told `n` times what became of its messages, as it is each time the two are joined
 *  again. */
const rejoined = (web, sid, n) => web.until((w, id, times) => w.got(id).filter((m) => 'taken' in m).length === times, sid, n);
const noStrip = async (web, sid) => same(await web.run((w, id) => w.got(id).filter((m) => 'strip' in m), sid), []);

async function overWindows() {
  await check('the office window restarts', () => overTwo(async ({ office, web }) => {
    // a turn runs. Of his messages from the web one waits in the queue, one is on its way, and one is half typed
    const sid = await opened({ office, web }, { say: 'one' }); await idle(office, sid); await sends(web, sid, 'hold on'); await soon(async () => same(await given(office, sid), ['one', 'hold on']));
    await sends(web, sid, 'two'); await soon(async () => same((await given(office, sid)).length, 3)); process.kill(office.pid, 'SIGSTOP'); await sends(web, sid, 'three'); await types(web, sid, 'and so on');
    await office.kill(); const back = { box: ['two\n\nthree\n\nand so on', [], []], lines: ['one', 'hold on'] }; await showsSoon(web, sid, { ...back, strip: [GONE, ''] });
    await sends(web, sid); await pause(50); same((await shows(web, sid)).box, back.box, 'nothing goes while it is away');
    // that window is back: so is the chat, with all that was said, and nobody has clicked on anything. No agent runs
    await office.start(); await rejoined(web, sid, 1); await office.until((w, id) => w.perch.get(id).history.some((h) => h.kind === 'text'), sid);
    await showsSoon(web, sid, back); await soon(async () => same(await web.run((w, id) => w.page(id).answers(), sid), ['answer to one'])); same(await office.run((w, id) => [w.perch.get(id).agent, w.perch.get(id).busy], sid), [null, false]);
    same((await web.run((w) => w.screen())).tabs.map((t) => [t.title, t.reveals]), [['Release notes', 0]]);
    // it goes once, and that starts the agent
    await sends(web, sid); const all = back.box[0]; await showsSoon(web, sid, { lines: [...back.lines, all] }); await idle(office, sid); same(await given(office, sid), [all]);
    same(await office.run((w, id) => w.perch.get(id).history.filter((h) => h.kind === 'user').map((h) => h.text), sid), [...back.lines, all]);
  }));

  // it goes and is there again while this one, in a tablet's browser, sleeps. The page is told of the one that went all
  // the same, and first: what that one had is in the box again before a word from the new one could say otherwise
  await check('it comes back at once', () => overTwo(async ({ office, web, sockets }) => {
    const sid = await opened({ office, web }, { say: 'one' }); await idle(office, sid); process.kill(office.pid, 'SIGSTOP'); await sends(web, sid, 'two'); await types(web, sid, 'and so on');
    await web.run((w, id) => { w.got(id).length = 0; }, sid); process.kill(web.pid, 'SIGSTOP'); await office.kill();
    const back = office.start(); await soon(() => fs.statSync(path.join(sockets, `window-${office.pid}.sock`))); process.kill(web.pid, 'SIGCONT'); await back;
    await showsSoon(web, sid, { box: ['two\n\nand so on', [], []], lines: ['one'] });
    const said = await web.run((w, id) => w.got(id).filter((m) => m.type === 'frame' && !m.giveBox).map(({ type, ...m }) => m), sid); same(said, [{ strip: strip(GONE).strip, gone: true }, { taken: 0, waits: [] }, { strip: null }]);
    same(await given(office, sid), []);
  }));

  // it is opened over SSH this time, so its page says another name: the one that comes is another page
  await check('it comes back with another page', () => overTwo(async ({ home, office, web }) => {
    const sid = await opened({ office, web }, { say: 'one' }), file = path.join(home, 'works', 'notes.md'), has = { lines: ['one'], box: ['and so on', ['a'], ['notes.md']] }; fs.writeFileSync(file, 'x'); await idle(office, sid);
    await web.run(async (w, id, name) => { const p = w.page(id); p.type('and so on'); await p.paste('a'); w.fire(id, { type: 'drop', uris: [`file://${name}`] }); }, sid, file); await showsSoon(web, sid, has);
    const now = () => web.run((w, id) => { const p = w.page(id); return [p.loads, p.$('#runs').textContent, w.screen().tabs.length]; }, sid); same(await now(), [1, 'Remote session · runs in works (desktop)', 1]);
    await office.kill(); await showsSoon(web, sid, { ...has, strip: [GONE, ''] }); await office.start({ remote: 'ssh-remote+acme' }); await showsSoon(web, sid, has); same(await now(), [2, 'Remote session · runs in works (SSH)', 1]);
    await sends(web, sid); await showsSoon(web, sid, { lines: ['one', 'and so on'] }); await idle(office, sid);
    same(await office.run((w, id) => { const { agent } = w.perch.get(id); return [agent.sent.length, String(agent.sent[0]).includes('notes.md'), agent.images[0].length]; }, sid), [1, true, 1]);
  }));

  // it stays away, and he opens the chat here: in one tab still, with all that was said in it, what he had sent and
  // that window never had, and what he had typed. Nothing runs here before he sends
  await check('it does not come back', () => overTwo(async ({ home, office, web }) => {
    const sid = await opened({ office, web }, { say: 'one' }), file = path.join(home, 'works', 'notes.md'), has = { lines: ['one'], box: ['two\n\nand so on', ['a'], ['notes.md']] }; fs.writeFileSync(file, 'x'); await idle(office, sid); const conversation = await office.run((w, id) => w.perch.get(id).agentSessionId, sid);
    process.kill(office.pid, 'SIGSTOP'); await sends(web, sid, 'two'); await web.run(async (w, id) => { const p = w.page(id); p.type('and so on'); await p.paste('a'); }, sid); await office.kill();
    await showsSoon(web, sid, { ...has, box: [has.box[0], ['a'], []], strip: [GONE, ''] }); await web.run((w, id, name) => { w.fire(id, { type: 'drop', uris: [`file://${name}`] }); }, sid, file);
    await web.run((w, ms) => { const { perch } = w, { now } = perch; perch.now = () => now() + ms; }, GONE_MS); await showsSoon(web, sid, { ...has, box: [has.box[0], ['a'], []], strip: [GONE, HERE.label] });
    await web.run((w, id) => { w.page(id).press(); }, sid); const mine = await web.until((w) => w.perch.sessions[0]?.id); await web.run((w, id) => { w.page(id); }, mine); await showsSoon(web, mine, has);
    same(await web.run((w, id) => [w.screen().tabs.map((t) => [t.viewType, t.title]), w.perch.sessions.length, w.perch.get(id).agent, w.page(id).answers()], mine), [[['perch.session', 'Release notes']], 1, null, ['answer to one']]);
    await sends(web, mine); await showsSoon(web, mine, { lines: ['one', has.box[0]] });
    same(await web.run((w, id) => { const { agent } = w.perch.get(id); return [agent.o.resume, agent.sent.length, String(agent.sent[0]).includes('notes.md'), agent.images[0].length]; }, mine), [conversation, 1, true, 1]);
  }));

  await check('the connection breaks around a message', () => overTwo(async ({ office, web }) => {
    const sid = await opened({ office, web });
    // a message that it hadn't read is in the box again; one that it had is in the chat, and there alone
    await breaksAt(office, 'send', false); await sends(web, sid, 'one'); await rejoined(web, sid, 1); await showsSoon(web, sid, { lines: [], box: ['one', [], []] });
    await breaksAt(office, 'send', true); await sends(web, sid); await rejoined(web, sid, 2); await showsSoon(web, sid, { lines: ['one'] }); await idle(office, sid); same(await given(office, sid), ['one']);
    await noStrip(web, sid);
  }));

  // so it is wherever the connection breaks: he goes on typing and sending in five tabs at once, two of them on a chat
  // whose turn goes on, and what he wrote is in the chat or in the box, once. When each of it happens is drawn from a
  // number, which a failure says: with that in SEED, all is drawn as it was
  const seed = Number(process.env.SEED) || 1 + Math.floor(Math.random() * 2e9);
  await check(`it breaks at any moment, SEED=${seed}`, () => overTwo(async ({ office, web }) => {
    const ids = []; for (const say of ['one', 'one', 'one', 'hold on', 'hold on']) ids.push(await opened({ office, web }, { say }));
    const odd = await web.run(async (w, all, drawn) => {
      const draw = (n) => { drawn = drawn * 48271 % 2147483647; return Math.floor(n * drawn / 2147483647); };
      const TICKS = 40, tick = () => new Promise((r) => { setImmediate(r); }), pages = all.map((id) => w.page(id)), words = (p) => [...p.lines().slice(1), p.box()[0]].flatMap((x) => x.split('\n\n')).filter(Boolean);
      for (let round = 0; round < 20; round++) {
        const [breaks, ...sends] = [0, ...all].map(() => draw(TICKS)); for (const id of all) w.got(id).length = 0;
        for (let t = 0; t < TICKS; t++) {
          pages.forEach((p, i) => { if (sends[i] === t) { p.type([p.box()[0], `m${round}`].filter(Boolean).join('\n\n')); p.key('Enter'); } });
          if (t === breaks) w.link.offices()[0].drop();
          await tick();
        }
        const want = Array.from({ length: round + 1 }, (_, i) => `m${i}`).join(), wrong = () => pages.map((p, i) => [all[i], sends[i], words(p).join()]).filter(([, , has]) => has.split(',').sort().join() !== want.split(',').sort().join());
        for (const end = Date.now() + 3000; wrong().length || all.some((id) => !w.got(id).some((m) => 'taken' in m)); await tick()) if (Date.now() > end) return { round, breaks, wrong: wrong(), want };
      }
      return null;
    }, ids, seed);
    same(odd, null);
    // sent once more, now that nothing breaks: all is there, each once, in the chat, and with its agent
    const all = Array.from({ length: 21 }, (_, i) => `m${i}`).sort();
    for (const sid of ids) {
      await web.run((w, id) => { const p = w.page(id); p.type([p.box()[0], 'm20'].filter(Boolean).join('\n\n')); p.key('Enter'); }, sid); await office.until((w, id) => w.perch.get(id).history.some((h) => h.kind === 'user' && h.text.includes('m20')), sid); await pause(50);
      const each = (texts) => texts.slice(1).flatMap((x) => x.split('\n\n')).sort(), { lines, box, strip: said, lost } = await shows(web, sid); same([each(lines), box, said, lost], [all, ['', [], []], null, false]);
      same(await office.run((w, id) => w.perch.get(id).history.filter((h) => h.kind === 'user').map((h) => h.text), sid).then(each), all); same(each(await given(office, sid)), all); await noStrip(web, sid);
    }
  }));

  // Allow, clicked as the connection breaks: the prompt is open there still, so it is in the page again, and can be
  // answered
  await check('an answer lost on the way', () => overTwo(async ({ office, web }) => {
    const sid = await opened({ office, web }, { say: 'hold on' }), buttons = () => web.run((w, id) => w.page(id).$$('.dock .perm button').map((b) => b.textContent), sid), allows = () => web.run((w, id) => { w.page(id).$('.dock .perm button').click(); }, sid);
    await office.run((w, id) => { const { agent } = w.perch.get(id), ask = { id: 'p1', tool: 'Bash', input: { command: 'make' } }; agent.emit({ kind: 'permission', ...ask }); w.answers = []; agent.o.askPermission(ask).then((x) => w.answers.push(x)); }, sid);
    await soon(async () => same(await buttons(), ['Allow', 'Deny'])); await breaksAt(office, 'permission', false); await allows(); same(await buttons(), []); await rejoined(web, sid, 1); await soon(async () => same(await buttons(), ['Allow', 'Deny'])); same(await office.run((w) => w.answers), []);
    await allows(); await office.until((w) => w.answers.length); same(await office.run((w) => w.answers), [{ decision: 'allow' }]); await noStrip(web, sid);
  }));

  // it stands still, as a computer under load can, or a window in which an extension loops: it isn't gone, and has
  // what it is sent once it goes on
  await check("it isn't answering", () => overTwo(async ({ office, web }) => {
    const sid = await opened({ office, web }, { say: 'one' }); await idle(office, sid); process.kill(office.pid, 'SIGSTOP'); await showsSoon(web, sid, { lines: ['one'], strip: [`${SAID} isn't answering`, ''] });
    await sends(web, sid, 'two'); await showsSoon(web, sid, { lines: ['one'], strip: [`${SAID} isn't answering`, ''] }); process.kill(office.pid, 'SIGCONT'); await showsSoon(web, sid, { lines: ['one', 'two'] }); await idle(office, sid); same(await given(office, sid), ['one', 'two']);
    same(await web.run((w, id) => w.got(id).filter((m) => m.gone || 'taken' in m), sid), []);
  }, { web: { link: { times: { life: 100 } } } }));

  // the connection breaks, and it is some time before there is another; the turn runs on at the office all the while.
  // The tab shows that by its icon again as soon as the two are joined, and its page is the one that it was
  await check('apart for a while', () => overTwo(async ({ office, web }) => {
    const sid = await opened({ office, web }, { say: 'hold on' }), icons = () => web.run((w, id) => { const say = (x) => x.id || x.path; return [w.perch.others.tabs.get(id).panel.iconPath, w.perch.stillIcon('claude')].map(say); }, sid), [works, still] = await icons(); assert.notStrictEqual(works, still);
    process.kill(office.pid, 'SIGSTOP'); await web.run((w) => { w.link.offices()[0].drop(); }); await showsSoon(web, sid, { lines: ['hold on'], strip: [GONE, ''] }); same(await icons(), [still, still]);
    process.kill(office.pid, 'SIGCONT'); await showsSoon(web, sid, { lines: ['hold on'] }); same([await icons(), await web.run((w, id) => w.page(id).loads, sid)], [[works, still], 1]);
  }, { web: { tabs: { lost: 100 } } }));

  // the tablet's browser goes without a word, and he opens another window in place of that one, with the same chats.
  // The tab at his desk on one of them is where its turn runs till that has ended, and its process has gone. Then it is
  // at the new window, unasked, with all that was in its box
  await check('its chat goes on in the window that came in place of its own', () => overTwo(async ({ home, office: desk, web, again: next }) => {
    const sid = await opened({ office: web, web: desk }, { say: 'hold on' }), file = path.join(home, 'works', 'notes.md'), box = ['and so on', ['a'], ['notes.md']], at = () => desk.run((w, id) => w.perch.others.tabs.get(id).end?.pid, sid); fs.writeFileSync(file, 'x');
    await desk.run(async (w, id, name) => { const p = w.page(id); p.type('and so on'); await p.paste('a'); w.fire(id, { type: 'drop', uris: [`file://${name}`] }); }, sid, file); await showsSoon(desk, sid, { lines: ['hold on'], box });
    await next.quit(); await next.start({ of: 'web' }); await next.run((w, id) => { w.restorePanel(id, 'Release notes'); w.page(id); }, sid); await showsSoon(next, sid, { lines: ['hold on'] }); await types(next, sid, 'and then');
    await desk.until((w, id) => w.perch.others.list().filter(({ rows }) => rows.some((r) => r.sid === id)).length === 2, sid); same(await at(), web.pid);
    await web.run((w, id) => { const { knobs } = require('./stubs'), { agent } = w.perch.get(id); knobs.keepDone = new Promise((r) => { w.gone = () => { agent.record({ kind: 'text', text: 'its last' }); r(); }; }); agent.finish(); }, sid);
    await web.until((w, id) => !w.perch.get(id).agent, sid); await pause(300); same(await at(), web.pid); await web.run((w) => { w.gone(); }); await soon(async () => same([await at(), await web.run((w) => w.perch.guests.all().length)], [next.pid, 0]));
    // all that was said there shows in both, with nothing sent there yet, and each has what was in its own box
    for (const [win, has] of [[desk, box], [next, ['and then', [], []]]]) { await soon(async () => same(await win.run((w, id) => w.page(id).answers(), sid), ['answer to hold on', 'its last'])); await showsSoon(win, sid, { lines: ['hold on'], box: has }); }
    // what is said there shows here, and what he sends from here is answered there, once
    await next.run((w, id) => { w.fire(id, { type: 'send', text: 'two' }); }, sid); await showsSoon(desk, sid, { lines: ['hold on', 'two'], box }); await idle(next, sid); await sends(desk, sid); await showsSoon(desk, sid, { lines: ['hold on', 'two', 'and so on'] }); await idle(next, sid);
    same(await next.run((w, id) => { const { agent } = w.perch.get(id); return [agent.sent.length, String(agent.sent[1]).includes('notes.md'), agent.images[1].length]; }, sid), [2, true, 1]); same(await desk.run((w, id) => [w.page(id).answers().slice(2, 4), w.page(id).loads, w.screen().tabs.length], sid), [['answer to two', 'answer to and so on'], 1, 1]); await noStrip(desk, sid);
  }, { again: {} }));

  // after that browser went he types /clear at his desk, and has the chat do another job. The window that he opens in
  // place of the one before has the chat as it was, and in its lists the job is one of that other window's: a click
  // shows it there, beside his own tab. At the desk the tab stays with the job, which opens here once its window ends
  await check('it has gone on in another conversation than in the window that came in place of its own', () => overTwo(async ({ office: desk, web, again: next }) => {
    const sid = await opened({ office: web, web: desk }, { say: 'one' }), JOB = { lines: ['another job'] }, groups = (win) => win.run((w) => w.perch.others.groups().map((g) => [g.pid, g.rows.map((r) => r.sid)])); await idle(web, sid); await web.browserGoes();
    await web.run((w, id) => { const s = w.perch.get(id); s.post({ kind: 'clear' }); s.agent.cleared('sess-job'); }, sid); await sends(desk, sid, 'another job'); await idle(web, sid); await showsSoon(desk, sid, JOB);
    await next.quit(); await next.start({ of: 'web' }); await next.run((w, id) => { w.restorePanel(id, 'Release notes'); w.page(id); }, sid); await showsSoon(next, sid, { lines: ['one'] }); await soon(async () => same([(await groups(next)).filter(([pid]) => pid === web.pid), (await groups(desk)).map(([pid]) => pid).sort()], [[[web.pid, [sid]]], [web.pid, next.pid].sort()]));
    await next.run((w, pid, id) => { w.fire(id, { type: 'openOther', pid, chat: id }); w.job = require('./shownPage').shown(w.perch.others.tabs.get(id).panel); }, web.pid, sid); await soon(async () => same(await next.run((w) => w.job.lines()), JOB.lines)); await showsSoon(next, sid, { lines: ['one'] });
    await types(desk, sid, 'and its tests'); await web.kill(); await showsSoon(desk, sid, { ...JOB, box: ['and its tests', [], []], strip: [`works (browser)${GONE.slice(SAID.length)}`, HERE.label] });
    await desk.run((w, id) => { w.page(id).press(); }, sid); const mine = await desk.until((w) => w.perch.sessions[0]?.id); await desk.run((w, id) => { w.page(id); }, mine); await showsSoon(desk, mine, { ...JOB, box: ['and its tests', [], []] }); same(await desk.run((w, id) => w.perch.get(id).agentSessionId, mine), 'sess-job');
  }, { office: { tabs: { gone: 400 } }, again: {} }));

  // what he picks for the chat at his desk, once that browser has gone, is in nothing that the browser had saved. The
  // window that he opens in place of the one before has it all the same (chatPicks.js), as it starts, whether that one
  // runs on or has ended by then. So has the tab at his desk as it goes along, and the agent that is started from there
  for (const ended of [false, true]) await check(`what he picked for it meanwhile${ended ? ', its own window having ended' : ''}`, () => overTwo(async ({ office: desk, web, again: next }) => {
    const sid = await opened({ office: web, web: desk }, { say: 'one' }), PICKS = ['plan', true, 'b', 'opus', 'high', 'pstack', 'Notes of 1.2'], foot = (win) => win.run(async (w, id) => { const { panel } = w.perch.panels.get(id) || w.perch.others.tabs.get(id), p = w.page(id); await p.settled(); return [panel.title, ...['#t-mode', '#t-model'].map((x) => p.$(x).textContent)]; }, sid);
    const has = (win) => win.run((w, id) => { const { mode, ide, profile, model, effort, pack, title } = w.perch.get(id); return [mode, ide, profile, model, effort, pack, title]; }, sid); await idle(web, sid); same(await has(web), ['default', false, 'a', '', '', 'trivialpowers', 'Release notes']); await web.browserGoes();
    await desk.run((w, pid, id) => {
      for (const msg of [{ type: 'setProfile', id: 'b' }, { type: 'setModel', value: 'opus' }, { type: 'setEffort', value: 'high' }, { type: 'setMode', value: 'plan' }, { type: 'setIde', value: true }, { type: 'setPack', pack: 'pstack' }]) w.fire(id, msg);
      w.perch.others.rename({ pid, sid: id }, 'Notes of 1.2');
    }, web.pid, sid);
    await soon(async () => same(await has(web), PICKS)); const all = await foot(web); same(all, ['Notes of 1.2', 'Plan', 'Opus 5.5High']); await soon(async () => same(await foot(desk), all)); if (ended) await web.kill();
    await next.quit(); await next.start({ of: 'web' }); same(await has(next), PICKS); await next.run((w, id) => { w.restorePanel(id, 'Release notes'); w.page(id); }, sid); await showsSoon(next, sid, { lines: ['one'] }); same(await foot(next), all);
    await soon(async () => same(await desk.run((w, id) => w.perch.others.tabs.get(id).end?.pid, sid), next.pid)); await showsSoon(desk, sid, { lines: ['one'] }); same([await foot(desk), await has(next), await next.run((w, id) => w.perch.get(id).history.filter((h) => h.kind === 'note').length, sid)], [all, PICKS, 0]);
    await sends(desk, sid, 'two'); await showsSoon(desk, sid, { lines: ['one', 'two'] }); await idle(next, sid); same(await next.run((w, id) => { const s = w.perch.get(id), { o } = s.agent; return [s.ranOn, o.permissionMode, o.model, o.effort, s.runPack]; }, sid), ['b', 'plan', 'opus', 'high', 'pstack']);
  }, { home: newHome({}, []), profiles: PROFILES, again: {} }));

  // the mode among those, where he then has the chat do another job there, after a /clear, or go on with the other
  // agent. In the new window the chat is in the conversation that the browser had saved, and in Ask, as he picked last
  // for that one: Bypass was for the job alone. It was in Bypass before, or never. So is its agent as it is started,
  // and so says the footer. Where the browser had saved it on the other agent, that is once he goes back from that.
  // With nothing said in it there it is in Ask too, as Bypass was for what he began at his desk. And with an agent that
  // it was never on there, it is in the mode that he picked for that at his desk
  const ASK = 'default', BYPASS = 'bypassPermissions', READ_ONLY = 'read-only';
  for (const [name, { said = ['one'], saved = [], there, here = [], is: [kind, mode, label] = ['claude', ASK, 'Ask'] }] of Object.entries({
    'then a /clear, and Bypass': { there: ['/clear', BYPASS] }, 'Ask, then a /clear, and Bypass': { saved: [BYPASS], there: [ASK, '/clear', BYPASS] }, 'Ask, then the other agent': { saved: [BYPASS], there: [ASK, 'codex'] },
    'Ask, between two times with the other agent': { saved: [BYPASS, 'codex'], there: ['claude', ASK, 'codex'], here: ['claude'] }, 'Bypass, then the first message': { said: [], there: [BYPASS, 'says'] },
    'the other agent, for the first time, and Read only': { there: ['codex', READ_ONLY], here: ['codex'], is: ['codex', READ_ONLY, 'Read only'] },
  })) await check(`the mode that he picked there: ${name}`, () => overTwo(async ({ office: desk, web, again: next }) => {
    const sid = await opened({ office: web, web: desk }, { say: said[0] }), is = (win) => win.run((w, id) => { const { kind: on, agentSessionId, mode: its } = w.perch.get(id); return [on, agentSessionId, its]; }, sid); await idle(web, sid); const conversation = kind === 'claude' ? (await is(web))[1] : null; same(!!conversation, kind === 'claude' && said.length > 0);
    /** He does each of `steps` in a page of the chat in the window `at`, whose window is `of`. */
    const does = async (at, of, steps) => {
      for (const step of steps) {
        const agent = ['claude', 'codex'].includes(step), want = async () => { const [on, id, its] = await is(of); return step === 'says' ? !!id : step === '/clear' ? id === 'sess-job' : step === (agent ? on : its); };
        if (step === 'says') await sends(at, sid, 'a job'); else if (step === '/clear') await of.run((w, id) => { const s = w.perch.get(id); s.post({ kind: 'clear' }); s.agent.cleared('sess-job'); }, sid); else await at.run((w, id, msg) => { w.fire(id, msg); }, sid, agent ? { type: 'switchVendor', kind: step, model: null } : { type: 'setMode', value: step });
        await soon(async () => same([step, await want()], [step, true]));
      }
    };
    await does(web, web, saved); await web.browserGoes(); await does(desk, web, there);
    await next.quit(); await next.start({ of: 'web' }); await next.run((w, id) => { w.restorePanel(id, 'Release notes'); w.page(id); }, sid); await showsSoon(next, sid, { lines: said }); await does(next, next, here);
    same([await is(next), await next.run(async (w, id) => { const p = w.page(id); await p.settled(); return p.$('#t-mode').textContent; }, sid)], [[kind, conversation, mode], label]); await next.run((w, id) => { w.fire(id, { type: 'send', text: 'two' }); }, sid); await idle(next, sid);
    same(await next.run((w, id) => { const { o, sent } = w.perch.get(id).agent; return [o.resume || null, o.permissionMode || o.sandboxMode, sent.length]; }, sid), [conversation, mode, 1]);
  }, { home: newHome({}, []), profiles: PROFILES, again: {} }));

  // the window that he opens has his chats while a turn of each runs on in the one before, and he can pick in either.
  // What he picked last is what the chat has once it goes on in the new one: there, or at his desk after that
  await check('what he picks while its turn runs on in the window before', () => overTwo(async ({ office: desk, web, again: next }) => {
    const all = []; for (const title of ['Release notes', 'Login page', 'Tidy the tests']) all.push(await opened({ office: web, web: desk }, { title, say: 'hold on' })); const [there, after, both] = all;
    const picks = async (win, value, ...ids) => { await win.run((w, v, xs) => { for (const id of xs) w.fire(id, v); }, typeof value === 'string' ? { type: 'setMode', value } : value, ids); await pause(20); }, has = (win) => win.run((w, xs) => xs.map((id) => { const { mode, model } = w.perch.get(id); return [mode, model]; }), all);
    await web.browserGoes(); await picks(desk, 'acceptEdits', ...all); await soon(async () => same(await has(web), Array(3).fill(['acceptEdits', '']))); await next.quit(); await next.start({ of: 'web' }); same(await has(next), Array(3).fill(['acceptEdits', '']));
    await next.run((w, xs) => { for (const s of w.perch.sessions.filter((x) => xs.includes(x.id))) { w.restorePanel(s.id, s.title); w.fire(s.id, { type: 'ready' }); } }, all); await picks(next, 'plan', ...all); await picks(desk, 'default', after); await picks(desk, { type: 'setModel', value: 'opus' }, both);
    await soon(async () => same(await has(web), [['acceptEdits', ''], ['default', ''], ['acceptEdits', 'opus']])); same(await has(next), Array(3).fill(['plan', ''])); await web.run((w, xs) => { for (const id of xs) w.perch.get(id).agent.finish(); }, all);
    const at = () => desk.run((w, xs) => xs.map((id) => w.perch.others.tabs.get(id).end?.pid), all); await soon(async () => same(await at(), Array(3).fill(next.pid))); const LAST = [['plan', ''], ['default', ''], ['plan', 'opus']]; same(await has(next), LAST);
    for (const sid of all) await sends(desk, sid, 'two'); for (const sid of all) { await next.until((w, id) => w.perch.get(id).agent?.sent.length, sid); await idle(next, sid); } same(await next.run((w, xs) => xs.map((id) => { const { o } = w.perch.get(id).agent; return [o.permissionMode, o.model || '']; }), all), LAST);
  }, { again: {} }));

  // but not while he dictates in it, or picks files for it. Each tab goes once that is over, with what came of it in
  // its box, and what he sends from there is the new window's
  await check('not before he has said it, and picked it', () => overTwo(async ({ home, office: desk, web, again: next }) => {
    const file = path.join(home, 'works', 'notes.md'), all = []; for (const title of ['Release notes', 'Login page', 'Tidy the tests']) all.push(await opened({ office: web, web: desk }, { title, say: 'hold on' }));
    const at = () => desk.run((w, ids) => ids.map((id) => w.perch.others.tabs.get(id).end?.pid), all), [speaks, picks, leaves] = all; fs.writeFileSync(file, 'x'); await types(desk, speaks, 'first ');
    await next.quit(); await next.start({ of: 'web' }); await next.run((w, ids) => { for (const s of w.perch.sessions.filter((x) => ids.includes(x.id))) { w.restorePanel(s.id, s.title); w.fire(s.id, { type: 'ready' }); } }, all);
    await desk.run((w, says, ...ids) => {
      w.picked = []; w.vscode.env.uiKind = 2; w.vscode.window.showOpenDialog = () => new Promise((r) => { w.picked.push(r); });
      w.vbox.text = 'and then'; w.page(says).$('#t-mic').click(); for (const id of ids) w.fire(id, { type: 'attach' });
    }, speaks, picks, leaves);
    await desk.until((w, ids) => w.perch.others.list().filter(({ rows }) => ids.every((id) => rows.some((r) => r.sid === id))).length === 2 && w.perch.voice.now?.phase === 'recording' && w.picked.length === 2, all);
    await web.run((w, ids) => { for (const id of ids) w.perch.get(id).agent.finish(); }, all); await desk.until((w, pid) => w.perch.others.list().find((x) => x.pid === pid).rows.length === 0, web.pid);
    await pause(100); same([await at(), await desk.run((w) => w.perch.voice.now?.phase)], [[web.pid, web.pid, web.pid], 'recording']);
    await desk.run((w, id, name) => { w.page(id).$('#t-mic').click(); w.picked[0]([w.vscode.Uri.file(name)]); w.picked[1](undefined); }, speaks, file); await soon(async () => same(await at(), [next.pid, next.pid, next.pid]));
    for (const [sid, box] of [[speaks, ['first and then ', [], []]], [picks, ['', [], ['notes.md']]], [leaves, ['', [], []]]]) { await showsSoon(desk, sid, { lines: ['hold on'], box }); await noStrip(desk, sid); }
    await sends(desk, picks, 'look at it'); await next.until((w, id) => w.perch.get(id).agent?.sent.length, picks); same((await given(next, picks)).map((x) => x.includes('notes.md')), [true]);
  }, { again: {} }));

  // what he picks in a tab that waits so counts as well, though its window has let go of the chat: the new one looks
  // for it again as the tab comes (chatPicks.js). So does the name that he types last, which that window has first
  await check('what he picks before he has said it', () => overTwo(async ({ office: desk, web, again: next }) => {
    const sid = await opened({ office: web, web: desk }, { say: 'hold on' }), has = (win) => win.run((w, id) => { const { mode, title } = w.perch.get(id); return [mode, title]; }, sid), at = () => desk.run((w, id) => w.perch.others.tabs.get(id).end?.pid, sid);
    const picks = (value) => desk.run((w, id, v) => { w.fire(id, { type: 'setMode', value: v }); }, sid, value), WAS = ['bypassPermissions', 'Release notes'], IS = ['default', 'Notes of 1.2'];
    await picks(WAS[0]); await soon(async () => same(await has(web), WAS)); await web.browserGoes(); await next.quit(); await next.start({ of: 'web' }); same(await has(next), WAS);
    await desk.run((w, id) => { w.vscode.window.showInputBox = () => new Promise((r) => { w.typed = r; }); w.fire(id, { type: 'rename' }); }, sid); await desk.until((w) => w.typed && w.perch.others.list().length === 2);
    await web.run((w, id) => { w.perch.get(id).agent.finish(); }, sid); await desk.until((w, pid) => w.perch.others.list().find((x) => x.pid === pid).rows.length === 0, web.pid); await pause(100); same([await at(), await has(next)], [web.pid, WAS]);
    await picks(IS[0]); await soon(async () => same(await has(web), [IS[0], WAS[1]])); same(await has(next), WAS); await desk.run((w, name) => { w.typed(name); }, IS[1]);
    await soon(async () => same([await at(), await has(next)], [next.pid, IS])); await showsSoon(desk, sid, { lines: ['hold on'] }); same(await desk.run((w, id) => [w.perch.others.tabs.get(id).panel.title, w.page(id).$('#t-mode').textContent], sid), [IS[1], 'Ask']);
    await sends(desk, sid, 'two'); await next.until((w, id) => w.perch.get(id).agent?.sent.length, sid); same(await next.run((w, id) => w.perch.get(id).agent.o.permissionMode, sid), IS[0]);
  }, { again: {} }));

  // VS Code on the web stops an hour after its last browser left. He is back at the tablet: his tabs are there, but the
  // one that he had closed. He goes to one of them; of the other he clicks the chat, and that takes its place
  await check('the web window comes back', () => overTwo(async ({ office, web }) => {
    const sid = await opened({ office, web }, { say: 'one' }), other = await opened({ office, web }, { title: 'Fix the login page', say: 'look' }), closed = await opened({ office, web }, { title: 'Tidy the tests' });
    await web.run((w, id) => { w.perch.others.tabs.get(id).panel.dispose(); }, closed); await web.quit(); await idle(office, sid); await office.run((w, id) => { w.fire(id, { type: 'send', text: 'two' }); }, sid); await web.start();
    const tabs = () => web.run((w) => w.screen().tabs.map((t) => [t.viewType, t.title])), both = ['Release notes', 'Fix the login page'].map((title) => ['perch.shared', title]), count = () => web.run((w) => [w.ui.waiting.length, w.perch.others.tabs.all().length]); same([await tabs(), await count()], [both, [2, 0]]);
    await web.run((w, id) => { w.show(id); w.page(id); }, sid); await showsSoon(web, sid, { lines: ['one', 'two'] }); same([await tabs(), await count()], [[both[1], both[0]], [1, 1]]);
    await web.run((w, pid, id) => { w.perch.others.open(pid, id); w.page(id); }, office.pid, other); await showsSoon(web, other, { lines: ['look'] }); same([await tabs(), await count()], [both, [0, 2]]);
    for (const id of [sid, other]) { await noStrip(web, id); same(await web.run((w, x) => w.page(x).loads, id), 1); }
    await idle(office, sid); await sends(web, sid, 'three'); await showsSoon(web, sid, { lines: ['one', 'two', 'three'] }); await idle(office, sid); same(await given(office, sid), ['one', 'two', 'three']);
  }));

  // the tablet ended the browser before VS Code had saved that the tab was there. He finds it all the same, with its
  // chat in it; the other, which VS Code brings back, is there once
  await check('VS Code has lost a tab', () => overTwo(async ({ office, web }) => {
    const sid = await opened({ office, web }, { say: 'one' }); await opened({ office, web }, { title: 'Fix the login page' }); await idle(office, sid); await web.kill(); await web.start({ loses: ['Release notes'] });
    await web.until((w, id) => !!w.perch.others.tabs.get(id) && !!w.page(id), sid); await showsSoon(web, sid, { lines: ['one'] }); same(await web.run((w) => w.screen().tabs.map((t) => t.title)), ['Fix the login page', 'Release notes']); await noStrip(web, sid);
    await sends(web, sid, 'two'); await showsSoon(web, sid, { lines: ['one', 'two'] }); await idle(office, sid); same(await given(office, sid), ['one', 'two']);
  }));

  for (const first of ['web', 'office']) {
    await check(`both come back, first the ${first}`, () => overTwo(async ({ office, web }) => {
      const sid = await opened({ office, web }, { say: 'one' }), shown = () => web.run((w, id) => { w.show(id); w.page(id); }, sid), typed = first === 'web' ? 'and so on' : ''; await idle(office, sid); await web.kill(); await office.kill();
      // the web's first: its tab has no page to show, but for the plain one. What he types there is in the box after
      if (first === 'web') { await web.start(); await shown(); await showsSoon(web, sid, { lines: [], strip: [GONE, ''] }); await types(web, sid, typed); await office.start(); } else { await office.start(); await web.start(); await shown(); }
      await showsSoon(web, sid, { lines: ['one'], box: [typed, [], []] }); same(await web.run((w, id) => w.page(id).loads, sid), first === 'web' ? 2 : 1); if (first === 'office') await noStrip(web, sid);
      await sends(web, sid, typed || 'two'); await showsSoon(web, sid, { lines: ['one', typed || 'two'] }); await idle(office, sid); same(await given(office, sid), [typed || 'two']);
    }));
  }

  // this window's extensions start again under the page, as an update has them do: VS Code keeps the page, and nobody
  // hears it. A click on the chat opens it anew (above, 'a click on the chat while its tab waits')
  await check('a page that has outlived its window', () => overTwo(async ({ office, web }) => {
    const sid = await opened({ office, web }, { say: 'one' }); await idle(office, sid); await web.run((w, id) => { w.perch.others.tabs.get(id).panel.fire = () => {}; }, sid);
    await sends(web, sid, 'two'); await pause(50); await showsSoon(web, sid, { lines: ['one'] }); await web.run((w, id) => { w.page(id).late(); }, sid); await showsSoon(web, sid, { lines: ['one'], box: ['two', [], []], lost: true }); same(await given(office, sid), ['one']);
  }));
}

(async () => {
  await itsRecord();
  await itsStrip();
  await plainOne();
  await itsReturn();
  await itsTabsComeBack();
  await itsOpening();
  await pageAndWindow();
  await overWindows();

  console.log('WINDOW GOES OK');
  process.exitCode = 0;
})().catch((e) => { console.error(`FAILED: ${e.check || ''}\n`, e); process.exit(1); });
