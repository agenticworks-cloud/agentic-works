'use strict';
// The windows of one machine know each other's chats (note 225): each serves its own, joins the others, and keeps the
// list of theirs (src/otherWindows.js). Most of it is checked over real windows, each a process of its own, joined by
// real sockets (twoWindows.js); what only a window that errs or an unlucky moment brings, with a stand-in for the
// connection. No model calls: the agents are fakes.
// a run that stops before it prints 'OTHER WINDOWS OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const { shortTmp } = require('./shortTmp');
// a HOME of its own before anything is required, no folder of a developer's, and never the real windows' sockets
process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-others-'));
for (const k of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'AGENTIC_WORKS_USAGE_DIR', 'AGENTIC_WORKS_LIMITS_DIR', 'AWS_PROFILE', 'AWS_REGION']) delete process.env[k];
const SOCKETS = shortTmp('aw-ow-');
process.env.AW_WINDOWS_DIR = path.join(SOCKETS, 'w');
process.on('exit', () => fs.rmSync(SOCKETS, { recursive: true, force: true }));
// otherWindows.js takes the connection from windowLink.js as it is loaded: in this process it gets `link`, a stand-in's
const windowLink = require('../src/windowLink'), { createWindowLink } = windowLink;
let link = null;
windowLink.createWindowLink = (o) => link(o);
const { createOtherWindows } = require('../src/otherWindows');
const { ownVersion } = require('../src/codeIndex');
const { twoWindows } = require('./twoWindows');
const { open, closeAll, at, until, PROFILES, newHome } = require('./groupWindow');

const same = assert.deepStrictEqual;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/** What `look` gives, once it throws nothing; after ten seconds, its last error. */
async function soon(look) {
  for (const end = Date.now() + 10000; ; await pause(5)) {
    try { return await look(); } catch (e) { if (Date.now() > end) throw e; }
  }
}

/** One check; with `options`, over windows of its own (twoWindows), which are ended however it goes. */
async function check(name, options, run) {
  let windows = null;
  try {
    windows = options && await twoWindows(options);
    await run(windows);
    if (windows) await windows.close();
  } catch (e) {
    if (windows) await windows.close().catch(() => { /* e says more */ });
    throw Object.assign(e, { check: name });
  }
}

// ---- over real windows

/** What window `x` lists of the others. */
const listOf = (x) => x.run((w) => w.perch.others.list());
/** The rows it has of window `of`; none when that isn't in its list. */
const rowsOf = async (x, of) => ((await listOf(x)).find(({ pid }) => pid === of.pid) || { rows: [] }).rows;
/** Until window `x` has these rows of window `of`: `want` has, for each, what its `fields` are. */
const shows = (x, of, fields, want) => soon(async () => same((await rowsOf(x, of)).map((r) => fields.map((k) => r[k])), want));

/** A row: a new Claude chat's, but for `x`. */
const row = (x) => ({ kind: 'claude', title: 'Release notes', state: '', doneAt: 0, waits: '', conversations: [], item: '', blank: false, ...x });
const Q = [{ question: 'Which region?', options: [] }];
/** Window `web` has a tab on the office's chat `sid`, and the office has its page: one with no tab there is closed at
 *  once. */
async function showPage(web, office, sid) {
  await web.run((w, pid, chat) => { w.perch.others.open(pid, chat); }, office.pid, sid);
  await office.until((w, id) => w.perch.guests.of(id).length === 1, sid);
}
const pagesAt = (x) => x.run((w) => w.perch.guests.all().length);
/** Does `act`, which breaks window `x`'s connection to window `of`, and waits until it has another. */
async function rejoins(x, of, act) {
  await x.run((w, pid) => { w.was = w.link.offices().find((o) => o.pid === pid); }, of.pid);
  await act();
  await x.until((w, pid) => w.link.offices().some((o) => o.pid === pid && o !== w.was), of.pid);
}

/** A window that is a connection alone. `lists(of)`: the lists of chats that window `of` has sent it. */
async function bare(dir) {
  const got = [], on = {};
  for (const k of ['office', 'officeSaid', 'officeQuiet', 'officeGone', 'guest', 'guestSaid', 'guestGone']) on[k] = (end, msg) => { got.push({ k, pid: end.pid, msg }); };
  const own = createWindowLink({ dir, hello: { version: '0.0.1', window: 'bare', how: 'desktop' }, on, times: { poll: 100, retry: [0, 10, 50, 200] } });
  same(await own.start(), '');
  return { offices: own.offices, close: own.close, lists: (of) => got.filter(({ k, pid, msg }) => k === 'officeSaid' && pid === of.pid && msg.t === 'chats').map(({ msg }) => msg.list) };
}

/** What a window had saved with one chat, whose tab isn't shown yet once it is opened again. */
const RESTORED = { 'perch.sessions.v1': { active: null, counters: {}, sessions: [{ id: 'c1', kind: 'claude', title: 'Release notes', titled: true, resume: 'sess-c1', location: 'editor', paneled: true }] } };

async function overWindows() {
  // four chats: one from before a restart, one in the side bar, one of Codex, one new
  await check('the list comes', { office: { state: RESTORED } }, async ({ office, web }) => {
    await office.run((w) => { w.perch.now = () => 1000; });
    const side = await office.run((w) => w.chat({ where: 'sidebar', title: 'Fix the login page', say: 'fix it' }));
    await office.until((w, id) => w.perch.get(id).agentSessionId && !w.perch.get(id).busy, side);   // the first agent
    const codex = await office.run((w) => w.chat({ kind: 'codex', title: 'Tidy the tests', say: 'tidy them' }));
    const blank = await office.run((w) => w.chat({ title: 'Compare the two parsers' }));
    await soon(async () => same(await listOf(web), [{
      pid: office.pid, window: 'works', how: 'desktop', said: 'works (desktop)', version: ownVersion(), same: true, rows: [
        row({ sid: 'c1', conversations: ['claude:sess-c1'] }),
        row({ sid: side, title: 'Fix the login page', state: 'done', doneAt: 1000, conversations: ['claude:sess-office1-0'] }),
        row({ sid: codex, kind: 'codex', title: 'Tidy the tests', state: 'done', doneAt: 1000, conversations: ['codex:sess-office1-1'] }),
        row({ sid: blank, title: 'Compare the two parsers', blank: true }),
      ] }]));

    // what one of them does, in view at the office all the while: there no tab is marked for a prompt. The time is 0
    // while a turn runs: one that works and has a time has ended its turn, and a task of its runs on
    const now = (state, doneAt) => soon(async () => { const r = (await rowsOf(web, office)).find((x) => x.sid === side); same([r.state, r.doneAt], [state, doneAt]); });
    const page = (msg) => office.run((w, id, m) => w.fire(id, m), side, msg), agent = (ev) => office.run((w, id, e) => w.perch.get(id).agent.emit(e), side, ev);
    // as the agent asks (ClaudeAgent._ask): the event first, and in the same step the wait for its answer
    const asks = (ev) => office.run((w, id, e) => { const a = w.perch.get(id).agent; a.emit(e); a.o.askPermission({ id: e.id }); }, side, ev);
    same(await office.run((w, id) => w.perch.isVisible(w.perch.get(id)), side), true);
    await page({ type: 'send', text: 'hold on' }); await now('working', 0);
    await asks({ kind: 'permission', id: 'p1', tool: 'Bash', input: { command: 'make' } }); await now('waits', 0);
    await asks({ kind: 'question', id: 'q1', questions: Q }); await page({ type: 'permission', id: 'p1', decision: 'allow' });
    await pause(300); await now('waits', 0);   // for the other
    await page({ type: 'permission', id: 'q1', decision: 'answer', answers: { 'Which region?': 'EU' } }); await now('working', 0);
    await asks({ kind: 'permission', id: 'p2', tool: 'Bash', input: { command: 'make' } }); await now('waits', 0);
    await agent({ kind: 'taken_back', id: 'p2' }); await now('working', 0);
    await agent({ kind: 'background', tasks: [{ id: 'b1', description: 'npm run dev' }] });
    await office.run((w, id) => { w.perch.now = () => 2000; w.perch.get(id).agent.finish(); }, side); await now('working', 2000);
    await agent({ kind: 'background', tasks: [] }); await now('done', 2000);
    // a turn whose process is ended has ended too; a process that is ended between two turns ends none
    await office.run((w) => { w.perch.now = () => 3000; }); await page({ type: 'send', text: 'hold on' }); await now('working', 0);
    await office.run((w, id) => w.perch.get(id).restart(), side); await now('done', 3000);
    await office.run((w, id) => { w.perch.now = () => 4000; w.fire(id, { type: 'send', text: 'go on' }); }, side); await now('done', 4000);
    await office.run((w, id) => { w.perch.now = () => 5000; w.perch.get(id).restart(); }, side); await pause(300); await now('done', 4000);
    // a question that Codex asked, and went on without its answer, waits for the user all the same
    await office.run((w, id, questions) => w.perch.get(id).agent.emit({ kind: 'question', id: 'q2', async: true, questions }), codex, Q);
    await shows(web, office, ['title', 'state'], [['Release notes', ''], ['Fix the login page', 'done'], ['Tidy the tests', 'waits'], ['Compare the two parsers', '']]);
    await office.run((w, id) => w.fire(id, { type: 'permission', id: 'q2', decision: 'deny' }), codex);
    await shows(web, office, ['state'], [[''], ['done'], ['done'], ['']]);

    // renamed, opened behind another, closed; and the chat of an item, which is one as any other
    await office.run((w, id) => w.perch.setTitle(w.perch.get(id), 'Compare three parsers'), blank);
    const behind = await office.run((w) => w.perch.addSession('claude', { after: 'c1', name: 'Look at the logs' }).id);
    await shows(web, office, ['sid', 'title'], [['c1', 'Release notes'], [behind, 'Look at the logs'], [side, 'Fix the login page'], [codex, 'Tidy the tests'], [blank, 'Compare three parsers']]);
    await office.run((w, id) => { w.perch.panels.get(id).panel.dispose(); }, codex);
    await shows(web, office, ['sid'], [['c1'], [behind], [side], [blank]]);
    const item = await office.run(async (w) => { await w.commands['perch.openItemChat']({ key: 'jira:DEMO-1', name: 'DEMO-1' }); return w.perch.sessions.at(-1).id; });
    await shows(web, office, ['sid', 'item', 'blank'], [['c1', '', false], [behind, '', true], [side, '', false], [blank, '', true], [item, 'jira:DEMO-1', true]]);
  });

  // both accounts of the chat's group are out: it goes on by itself, and is not done
  await check('a wait for an account', { home: newHome({ a: 'personal', b: 'personal' }, []), profiles: PROFILES }, async ({ office, web }) => {
    await office.run((w, now, ends) => {
      w.perch.now = () => now;
      for (const [id, limit, end] of ends) w.perch.profileGroups.refused(id, { of: 'limit', limit, model: '', ends: end, code: '' }, { model: '' });
      w.chat({ title: 'Release notes', say: 'go' });
    }, at(24, 15, 54), [['a', 'five_hour', at(24, 16, 0)], ['b', 'seven_day', at(28, 21, 0)]]);
    await shows(web, office, ['title', 'state', 'waits'], [['Release notes', '', 'waits until 4:00 PM']]);
  });

  await check('every conversation of a chat', {}, async ({ office, web }) => {
    // it went on in Codex: the one it runs, then Claude's, by which it is found still
    const on = await office.run((w) => w.chat({ title: 'Release notes', say: 'one' }));
    await shows(web, office, ['state', 'conversations'], [['done', ['claude:sess-office1-0']]]);
    await office.run((w, id) => { w.perch.get(id).switchVendor('codex', {}); w.fire(id, { type: 'send', text: 'two' }); }, on);
    await shows(web, office, ['kind', 'conversations'], [['codex', ['codex:sess-office1-1', 'claude:sess-office1-0']]]);
    await office.run((w, id) => w.perch.closeSession(id), on);
    // another account couldn't go on with it: the copy that it runs, then the one that was copied
    const copied = await office.run((w) => w.chat({ title: 'Fix the login page', say: 'hold on' }));
    await shows(web, office, ['state', 'conversations'], [['working', ['claude:sess-office1-2']]]);
    await office.run((w, id) => {
      const { agent } = w.perch.get(id);
      agent.ended = true;
      agent.emit({ kind: 'error', text: 'This session belongs to another account, so nothing was sent.' });
      agent.emit({ kind: 'busy', busy: false });
    }, copied);
    await shows(web, office, ['conversations'], [[['claude:sess-office1-3', 'claude:sess-office1-2']]]);
    // Claude Code's word for another conversation, as after /clear, comes by itself. That is a copy of none
    await office.run((w, id) => w.perch.get(id).agent.emit({ kind: 'session', id: 'sess-new' }), copied);
    await shows(web, office, ['conversations'], [[['claude:sess-new']]]);
  });

  await check('both ways', { third: { remote: 'ssh-remote' } }, async ({ office, web, third }) => {
    const all = [[office, 'works (desktop)'], [web, 'works (browser)'], [third, 'works (SSH)']];
    for (const [x, said] of all) await x.run((w, title) => w.chat({ title }), `in ${said}`);
    for (const [x, own] of all) {
      const others = all.filter(([y]) => y !== x);
      await soon(async () => same(new Map((await listOf(x)).map((o) => [o.pid, [o.said, o.rows.map((r) => r.title)]])), new Map(others.map(([y, said]) => [y.pid, [said, [`in ${said}`]]]))));
      same(await x.run((w) => `${w.perch.me.window} (${w.perch.me.how})`), own);
    }
    // what is left of what one sends stands in the window's own log
    await office.run((w) => { for (const guest of w.link.guests()) guest.send({ t: 'x' }); });
    for (const x of [web, third]) await x.until((w, line) => w.ui.traces.some((l) => l.includes(line)), `other windows: window ${office.pid}: left "x"`);
  });

  // at the office it isn't set at all, which is on
  await check('the setting', { office: { config: { 'otherWindows.enabled': undefined } } }, async ({ office, web, sockets }) => {
    const socketsOf = (...xs) => same(fs.readdirSync(sockets).sort(), xs.map(({ pid }) => `window-${pid}.sock`).sort());
    const set = (x, ...values) => x.run((w, vs) => { for (const v of vs) w.changeConfig({ 'otherWindows.enabled': v }); }, values);
    const sid = await office.run((w) => w.chat({ title: 'Release notes' })); await web.run((w) => w.chat({ title: 'Fix the login page' }));
    const bothOn = async () => { await shows(web, office, ['title'], [['Release notes']]); await shows(office, web, ['title'], [['Fix the login page']]); socketsOf(office, web); };
    await bothOn();
    // another setting, or this one set to what it was, leaves the connection as it is
    await web.run((w) => { [w.wasLink, w.wasEnd] = [w.link, w.link.offices()[0]]; w.changeConfig({ 'topic.enabled': false }); w.changeConfig({ 'otherWindows.enabled': true }); });
    await pause(300); same(await web.run((w) => [w.link === w.wasLink, w.link.offices()[0] === w.wasEnd]), [true, true]);
    // off in either: neither lists the other, nor is there a page any more of the one's chat in the other
    for (const [off, on] of [[office, web], [web, office]]) {
      await showPage(web, office, sid);
      await set(off, false); socketsOf(on);
      for (const x of [off, on]) await soon(async () => same(await listOf(x), []));
      await soon(async () => same(await pagesAt(office), 0));
      await pause(300); for (const x of [off, on]) same(await listOf(x), []);   // it was looked for again
      await set(off, true); await bothOn();
      await rejoins(on, off, () => set(off, false, true)); await bothOn();   // off and on again in one step
    }
  });

  await check('numbers that differ', { office: { link: { number: 2, hello: { version: '1.9.0' } } } }, async ({ office, web }) => {
    for (const x of [office, web]) await x.run((w) => w.chat({ title: 'Release notes' }));
    await soon(async () => same(await listOf(web), [{ pid: office.pid, window: 'works', how: 'desktop', said: 'works (desktop)', version: '1.9.0', same: false, rows: [] }]));
    await soon(async () => same((await listOf(office)).map((o) => [o.version, o.same]), [[ownVersion(), false]]));
    await pause(300); same([await rowsOf(web, office), await rowsOf(office, web)], [[], []]);
  });

  await check('a window that goes', {}, async ({ office, web }) => {
    const sid = await office.run((w) => w.chat({ title: 'Release notes' }));
    await shows(web, office, ['sid'], [[sid]]); await soon(async () => same((await listOf(office)).length, 1));
    // it has a tab on the chat, and was asked there for a new name as its process is killed: both end at the office
    await showPage(web, office, sid);
    await office.run((w, id) => { const [{ ui }] = w.perch.guests.of(id); w.renamed = w.perch.renameTab(id, ui).then(() => w.perch.get(id).title); }, sid);
    await web.until((w) => w.ui.asked.length === 1);
    same(await office.run((w) => Promise.race([w.renamed, new Promise((r) => setTimeout(r, 100, 'asked still'))])), 'asked still');
    await web.kill();
    same([await office.run((w) => w.renamed), await pagesAt(office)], ['Release notes', 0]);
    await soon(async () => same(await listOf(office), []));

    await web.start(); await shows(web, office, ['sid'], [[sid]]);
    await office.kill(); await soon(async () => same(await listOf(web), []));
    // opened again it is another process, with the chats it had
    const was = office.pid;
    await office.start(); await shows(web, office, ['sid', 'title'], [[sid, 'Release notes']]);
    assert.notStrictEqual(office.pid, was); same((await listOf(web)).length, 1);
  });

  await check('a connection that breaks', { third: {} }, async ({ office, web, third }) => {
    const sid = await office.run((w) => w.chat({ title: 'Release notes' })); await third.run((w) => w.chat({ title: 'Fix the login page' }));
    const bothThere = async () => { await shows(web, office, ['title'], [['Release notes']]); await shows(web, third, ['title'], [['Fix the login page']]); };
    await bothThere();
    // each in turn, both of its processes alive: it is joined again, and stands where it stood
    const pids = async () => (await listOf(web)).map((o) => o.pid), order = await pids();
    for (const x of [office, third]) {
      await rejoins(web, x, () => web.run((w) => w.was.drop()));
      await bothThere(); same(await pids(), order);
    }
    // broken by the office: the page that the web window showed goes with it, until its tab asks for it again
    await showPage(web, office, sid);
    await rejoins(web, office, async () => {
      same(await office.run((w, pid) => { w.link.guests().find((g) => g.pid === pid).drop(); return w.perch.guests.all().length; }, web.pid), 0);
    });
    await bothThere(); same(await pids(), order);
  });

  await check('at most every 250 ms, and only what has changed', {}, async ({ office, sockets }) => {
    const sid = await office.run((w) => w.chat({ title: 'n' })), other = await bare(sockets), lists = () => other.lists(office);
    try {
      await soon(() => same(lists(), [[row({ sid, title: 'n', blank: true })]]));   // whole, once it has said hello
      const took = await office.run(async (w, id) => {
        const from = performance.now();
        for (let i = 0; i < 50; i++) { w.perch.setTitle(w.perch.get(id), `n${i}`); await new Promise((r) => setTimeout(r, 2)); }
        return performance.now() - from;
      }, sid);
      await soon(() => same(lists().at(-1)[0].title, 'n49'));
      const n = lists().length - 1; assert.ok(n <= 2 + Math.floor(took / 250), `${n} lists for 50 changes in ${took} ms`);
      // the tabs are told, and nothing is new
      await office.run(async (w) => { for (let i = 0; i < 6; i++) { w.perch.sendTabs(); await w.perch.persist(); await new Promise((r) => setTimeout(r, 60)); } });
      await pause(100); same(lists().length - 1, n);
    } finally { other.close(); }
  });

  await check('a window that closes', {}, async ({ office, web, sockets }) => {
    for (const x of [office, web]) await x.run((w) => { w.chat({ title: 'one' }); w.chat({ title: 'two' }); });
    const other = await bare(sockets);
    try {
      for (const x of [office, web]) await soon(() => same(other.lists(x).map((rows) => rows.length), [2]));
      await office.run((w) => w.ext.confirmStop());   // switched off, the part closes its chats' tabs as it goes
      await office.quit(); await web.quit();
      await soon(() => same(other.offices(), []));
      for (const x of [office, web]) same(other.lists(x).length, 1, `the ${x.name}'s chats have gone with it, not one by one`);
      same(fs.readdirSync(sockets), [`window-${process.pid}.sock`], 'and no socket of theirs is left');
    } finally { other.close(); }
  });
}

/** twoWindows.js itself. */
async function harness() {
  await check('a test that ends without closing its windows', null, async () => {
    const { status, stdout } = spawnSync(process.execPath, ['-e', `require('./twoWindows').twoWindows().then(({ office, web, home, sockets }) => {
      console.log(JSON.stringify({ pids: [office.pid, web.pid], folders: [home, require('path').dirname(sockets)] })); process.exit(3); });`], { cwd: __dirname, encoding: 'utf8' });
    const { pids, folders } = JSON.parse(stdout), lives = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
    same([status, pids.length, folders.filter((dir) => fs.existsSync(dir))], [3, 2, []]);
    await soon(() => same(pids.filter(lives), []));
  });
  await check('what is asked of a window', {}, async ({ office, web }) => {
    await assert.rejects(office.run(() => { throw new Error('as asked'); }), (e) => /^the office window: Error: as asked/.test(e.message) && e.stack.includes('otherWindows.test.js'));
    // what it hasn't answered as it ends fails, and so does all that is asked of it then, until it is started again
    const open = assert.rejects(web.run(() => new Promise(() => { /* never */ })), /^Error: the web window: it was ended$/);
    await web.kill();
    for (const ask of [() => web.run(() => 1), () => web.kill(), () => web.quit()]) await assert.rejects(ask, /^Error: the web window: it doesn't run$/);
    await open; await web.start(); same(await web.run(() => 1), 1);
  });
  await check('a window that ends by itself', null, async () => {
    const windows = await twoWindows(), { web } = windows, fails = (act) => assert.rejects(act, /^Error: the web window: it ended by itself: exit 7$/);
    // it answers no more, and the end of its process is told of a while later: what is asked of it until then fails too
    const asked = [fails(web.run(() => new Promise(() => { process.removeAllListeners('disconnect'); process.disconnect(); setTimeout(() => process.exit(7), 400); })))];
    for (let i = 0; i < 6; i++) { await pause(50); asked.push(fails(web.run(() => 1))); }
    await Promise.all(asked);
    for (const act of [() => web.kill(), () => web.quit(), () => windows.close()]) await fails(act);
  });
  await check("a chat's page, and what a window shows", { office: { state: RESTORED } }, async ({ office, home }) => {
    const [sid, side] = await office.run((w) => [w.chat({ title: 'Fix the login page', say: 'one' }), w.chat({ where: 'sidebar', title: 'Tidy the tests', say: 'two' })]);
    for (const [id, answer] of [[sid, 'answer to one'], [side, 'answer to two']]) {
      await soon(async () => same((await office.run((w, x) => w.got(x), id)).filter((m) => m.type === 'event' && m.ev.kind === 'text').map((m) => [m.sid, m.ev.text]), [[id, answer]]));
    }
    // each thing that is done there, by the extension's own way where it has one, and what is new on the screen
    const screen = () => office.run((w) => w.screen()), tab = (title, active, reveals = 0) => ({ viewType: 'perch.session', title, active, reveals });
    const PANEL = { viewType: 'perch.connectClaude', title: 'Add a Profile', active: true, reveals: 0 };
    const js = path.join(home, 'works', 'a.js'), png = path.join(home, 'works', 'a.png'), beside = { viewColumn: -2 };
    for (const file of [js, png]) fs.writeFileSync(file, 'x');
    same((await screen()).tabs, [tab('Release notes', false), tab('Fix the login page', true)]);
    const ACTS = [
      [(w) => w.perch.here.message({ level: 'info', text: 'saved' }), { said: ['saved'] }],
      [(w) => w.perch.here.message({ level: 'warn', text: 'not saved' }), { said: ['not saved'] }],
      [(w) => w.perch.here.message({ level: 'error', text: 'it broke' }), { said: ['it broke'] }],
      [(w) => { w.vscode.window.setStatusBarMessage('noted', 4000); }, { said: ['noted'] }],
      [(w) => { const { window: v } = w.vscode; Object.assign(v.createStatusBarItem('acme.a', 1, 1), { text: 'no' }); const b = v.createStatusBarItem('acme.b', 1, 1); b.text = 'indexing'; b.show(); }, { bars: ['indexing'] }],
      [(w) => w.vscode.window.withProgress({ title: 'Installing' }, async (p) => p.report({ message: 'half of it' })), { said: ['Installing', 'half of it'] }],
      [(w) => { w.perch.here.pick({ items: [{ label: 'EU' }], title: 'Which region?' }); }, { asked: [{ title: 'Which region?' }] }],
      [(w) => { w.perch.here.input({ title: 'Rename session', prompt: 'Its name' }); }, { asked: [{ title: 'Rename session', prompt: 'Its name' }] }],
      [(w) => { w.vscode.window.showOpenDialog({ title: 'Add files' }); }, { asked: [{ title: 'Add files' }] }],
      [(w) => { w.perch.pickSession(); }, { asked: [{ title: 'Perch sessions', placeholder: 'No past sessions in this folder' }] }],
      [(w, { js: file }) => w.perch.here.showFile({ file }), { opened: [[js, null]] }],
      [(w, { png: file }) => w.perch.here.showFile({ file }), { opened: [['vscode.open', png, beside]] }],
      [(w) => w.perch.here.showText({ text: '' }, { at: 'acme:/rules' }), { opened: [['vscode.open', 'acme:/rules', beside]] }],
      [(w) => w.perch.here.openAddress({ url: 'https://docs.example/a', browser: true }), { opened: ['https://docs.example/a'] }],
      [(w) => w.perch.here.page({ name: 'connections' }), { opened: [['agenticWorks.connections']] }],
      [(w) => { w.vscode.window.createTerminal({ name: 'Codex login' }).show(); }, { opened: [{ terminal: 'Codex login', shows: 1 }] }],
      [(w, { side: id }) => w.perch.here.showChat({ sid: id }), { opened: ['the side bar'] }],
      [(w, { sid: id }) => w.perch.here.showChat({ sid: id }), { tabs: [tab('Fix the login page', true, 1)] }],
      [(w) => { w.perch.here.page({ name: 'addProfile', vendor: 'claude' }); }, { tabs: [tab('Fix the login page', false, 1), PANEL] }],
      [(w) => w.perch.here.copy({ text: 'make' }), { copied: ['make'] }],
      // a command counts, known or not, but for those that only ask something or lock a group
      [(w) => w.vscode.commands.executeCommand('acme.show', 1), { opened: [['acme.show', 1]] }],
      [async (w) => { for (const id of ['workbench.action.lockEditorGroup', 'agenticWorks.skillCatalogList', 'gannet.itemChatOfFile', 'pigeon.activeThreadFile']) await w.vscode.commands.executeCommand(id); }, {}],
    ];
    for (const [act, want] of ACTS) {
      const was = await screen(); await office.run(act, { js, png, sid, side });
      const news = (k, list) => { const had = was[k].map((x) => JSON.stringify(x)); return list.filter((x) => { const i = had.indexOf(JSON.stringify(x)); if (i >= 0) had.splice(i, 1); return i < 0; }); };
      await soon(async () => same(Object.fromEntries(Object.entries(await screen()).map(([k, list]) => [k, news(k, list)]).filter(([, list]) => list.length)), want));
    }
    await office.run((w, id) => w.perch.panels.get(id).panel.dispose(), sid); same((await screen()).tabs, [tab('Release notes', false), PANEL]);
  });
  // the agents keep a record of each conversation in the home that both windows have: the window that is opened again
  // reads it there, and so does another that goes on with it
  await check('the records of the conversations', {}, async ({ office, web, home }) => {
    const file = path.join(home, 'works', 'a.js'); fs.writeFileSync(file, 'x');
    const [sid, codex] = await office.run((w) => [w.chat({ title: 'Release notes', say: 'one' }), w.chat({ kind: 'codex', title: 'Tidy the tests', say: 'two' })]);
    await office.run((w, id, js) => { const s = w.perch.get(id); s.addChips([js]); for (const text of ['hold on', 'three']) w.fire(id, { type: 'send', text, chips: s.chips.map((c) => c.id) }); }, sid, file);
    await office.until((w, id) => w.perch.get(id).agent?.waiting.length === 1, sid);
    // a turn that hasn't ended has no answer in it, and what waits for its end isn't there at all
    const ONE = [['user', 'one'], ['text', 'answer to one'], ['turnEnd'], ['user', 'hold on', 'a.js'], ['turnEnd']], TWO = [['user', 'two'], ['text', 'answer to two'], ['turnEnd']];
    const words = (x, id) => x.run((w, chat) => w.perch.get(chat).history.map((h) => [h.kind, h.text, h.tag].filter(Boolean)), id);
    const reads = (x, id, want) => soon(async () => same(await words(x, id), want));
    await office.kill(); await office.start();
    await reads(office, sid, ONE); await reads(office, codex, TWO);
    const there = await web.run((w) => [['claude', 'sess-office1-0'], ['codex', 'sess-office1-1'], ['claude', 'sess-none']].map(([kind, resume]) => w.perch.addSession(kind, { resume, title: 'Release notes' }).id));
    await reads(web, there[0], ONE); await reads(web, there[1], TWO);
    same((await words(web, there[2])).map(([kind]) => kind), ['note']);   // one that has no record: the note that says so
    // what is said in it from then on goes on the same record, whichever window it is said in
    await web.run((w, id) => w.fire(id, { type: 'send', text: 'four' }), there[0]);
    await web.until((w, id) => w.perch.get(id).agentSessionId === 'sess-office1-0' && !w.perch.get(id).busy, there[0]);
    const again = await office.run((w) => w.perch.addSession('claude', { resume: 'sess-office1-0', title: 'Release notes' }).id);
    await reads(office, again, [...ONE, ['user', 'four'], ['text', 'answer to four'], ['turnEnd']]);
  });
}

// ---- with a stand-in for the connection: what it tells, and when, is the test's

/** The other end of a connection, as the link gives it; `sent` is what it was sent, and `at` when each of that was. */
const endOf = (pid, x = {}) => { const sent = [], at = []; return { pid, version: '1.2.0', number: 1, window: 'works', how: 'desktop', same: true, sent, at, send(m) { sent.push(JSON.parse(JSON.stringify(m))); at.push(performance.now()); return true; }, ...x }; };
const chats = (...list) => ({ t: 'chats', list });

/**
 * This window's others, over a stand-in: `made` has each link that was asked for, and `on` tells what the last of them
 * would. `whys`: why the first of them can't start, why the second, and so on. `said` is what came to the pages here.
 */
function here({ sessions = [], whys = [], ...options } = {}) {
  const made = [], log = [], said = [];
  link = ({ on, ...o }) => {
    const offices = new Set(), guests = new Set(), why = whys[made.length] || '', x = { o, starts: 0, closes: 0 };
    // as windowLink.js does it: an end is there once it is told of, and gone as that is told; so is each at close()
    x.on = { ...on, office(e) { offices.add(e); on.office(e); }, officeGone(e, how) { offices.delete(e); on.officeGone(e, how); }, guest(e) { guests.add(e); on.guest(e); }, guestGone(e) { guests.delete(e); on.guestGone(e); } };
    made.push(x);
    return { start: async () => { x.starts++; return why; }, offices: () => [...offices], guests: () => [...guests],
      close() { x.closes++; for (const e of offices) x.on.officeGone(e, { dead: false }); for (const e of guests) x.on.guestGone(e); } };
  };
  // that a page has gone may change something here, also on the way out
  const view = { me: { window: 'here', how: 'desktop' }, began: 5000, sessions, guests: { said: (...x) => { said.push(['said', ...x]); }, gone: (...x) => { said.push(['gone', ...x]); others.changed(); } } };
  const others = createOtherWindows(view, { vscode: {}, dir: '/tmp/none', version: '1.2.0', now: () => 0, log: (l) => log.push(l), ...options });
  return { view, made, log, said, others, get on() { return made.at(-1).on; } };
}

async function overAStandIn() {
  const A = row({ sid: 's1' }), B = row({ sid: 's2', kind: 'codex', state: 'waits', doneAt: 5, waits: 'waits for you', conversations: ['codex:t1', 'claude:s1'], item: 'jira:DEMO-1', blank: true });

  await check('what a row holds', null, async () => {
    const h = here(); await h.others.start();
    const a = endOf(11), b = endOf(12, { window: 'acme', how: '' }), said = (o, name, rows) => ({ pid: o.pid, window: o.window, how: o.how, said: name, version: '1.2.0', same: true, rows });
    h.on.office(a); h.on.office(b); h.on.officeSaid(a, chats(A, B));
    same(h.others.list(), [said(a, 'works (desktop)', [A, B]), said(b, 'acme', [])]);
    // what is done to what it gives changes nothing of what it keeps
    const got = h.others.list();
    for (const change of [() => got[0].rows.push(A), () => { got[0].rows[0].title = 'x'; }, () => got[0].rows[1].conversations.push('x')]) assert.throws(change, TypeError);
    got[0].window = 'x'; got.pop(); same(h.others.list(), [said(a, 'works (desktop)', [A, B]), said(b, 'acme', [])]);
    // a row that doesn't fit is left, the others stay
    const rows = () => h.others.list()[1].rows, sids = () => rows().map((r) => r.sid);
    const BAD = { sid: [1, undefined], title: [null], kind: ['gemini', undefined], state: ['busy', null], doneAt: ['1', null], waits: [undefined, 1], item: [null], blank: [0, undefined],
      conversations: ['claude:s1', [1], [['claude:s1']], ['s1'], ['gemini:s1'], ['a claude:s1'], ['claude:'], ['claude:s1', 's2'], { length: 0 }] };
    for (const [k, values] of Object.entries(BAD)) {
      for (const v of values) { h.on.officeSaid(b, chats()); h.on.officeSaid(b, chats(A, { ...B, [k]: v }, { ...B, sid: 's3' })); same(sids(), ['s1', 's3'], `${k}: ${JSON.stringify(v)}`); }
    }
    for (const x of [null, 1, 'x', []]) { h.on.officeSaid(b, chats()); h.on.officeSaid(b, chats(A, x, B)); same(sids(), ['s1', 's2'], JSON.stringify(x)); }
    // what isn't a row's is not taken over; what is no list leaves the one there is; a thousand rows, and no more
    h.on.officeSaid(b, chats({ ...A, more: 'x' })); same(rows(), [A]);
    for (const x of [undefined, null, 'x', { length: 1, 0: B }]) { h.on.officeSaid(b, { t: 'chats', list: x }); same(rows(), [A]); }
    h.on.officeSaid(b, chats(...Array.from({ length: 1002 }, (_, i) => ({ ...A, sid: `s${i}` })))); same([rows().length, rows().at(-1).sid], [1000, 's999']);
  });

  await check('what is left is logged once, by its field or its kind alone', null, async () => {
    const h = here(), b = endOf(12); await h.others.start(); h.on.office(b);
    for (const a of [endOf(11), endOf(11), endOf(11)]) {   // over a break of the connection too
      h.on.office(a);
      h.on.officeSaid(a, chats({ ...A, title: 5, item: 'a secret' })); h.on.officeSaid(a, chats({ ...A, blank: 'a secret' }));
      h.on.officeSaid(a, chats('a secret')); h.on.officeSaid(a, { t: 'chats', list: 'a secret' }); h.on.officeSaid(a, chats(...Array(1001).fill(A)));
      h.on.officeSaid(a, { t: 'later', id: 'a secret' }); h.on.officeSaid(a, { t: 'x'.repeat(50) }); h.on.officeSaid(a, { t: 'later', id: 'a1' });
      h.on.officeSaid(a, { t: 'post', page: 'k1', msg: 'a secret' }); h.on.officeSaid(a, { t: 'ended', page: 'a secret' });
      h.on.officeGone(a, { dead: false });
    }
    h.on.officeSaid(b, { t: 'later', id: 'a1' }); h.on.officeSaid(b, chats(...Array(1000).fill(A)));   // all are taken
    same(h.log, ['window 11: left a row of its list: its title', 'window 11: left a row of its list: its blank', 'window 11: left a row of its list: its sid', 'window 11: left "chats": no list in it',
      'window 11: left the rows of its list after the first 1000', 'window 11: left "later": not known here', `window 11: left "${'x'.repeat(19)}: not known here`, 'window 11: left "post": its msg doesn\'t fit',
      'window 12: left "later": not known here'].map((l) => `other windows: ${l}`));
  });

  await check('which windows there are, and in what order', null, async () => {
    const h = here(), { others } = h, a = endOf(11), b = endOf(12), c = endOf(13, { same: false, version: '0.9.0' }), pids = () => others.list().map((o) => o.pid); await others.start();
    for (const o of [b, a, c]) h.on.office(o);
    for (const o of [a, b]) h.on.officeSaid(o, chats(A));
    same(others.list().map((o) => [o.pid, o.same, o.version, o.rows]), [[12, true, '1.2.0', [A]], [11, true, '1.2.0', [A]], [13, false, '0.9.0', []]]);
    // one that is lost goes at once, and what its end says still is left. Joined again it is another end, where it
    // stood, and has no row until they come
    h.on.officeGone(b, { dead: false }); same(pids(), [11, 13]); h.on.officeSaid(b, chats(A)); same(pids(), [11, 13]);
    const b2 = endOf(12); h.on.office(b2); same([pids(), others.list()[0].rows], [[12, 11, 13], []]);
    h.on.officeSaid(b, chats(A)); same(others.list()[0].rows, []); h.on.officeSaid(b2, chats(B)); same(others.list()[0].rows, [B]);
    // the number of a process that has ended is a new window's when it comes again. The end of the process may be told
    // of later than that of its connection
    h.on.officeGone(b2, { dead: false }); h.on.officeGone(b2, { dead: true }); same(pids(), [11, 13]); h.on.office(endOf(12)); same(pids(), [11, 13, 12]);
    h.on.officeGone(a, { dead: true }); same(pids(), [13, 12]); h.on.office(endOf(11)); same(pids(), [13, 12, 11]);
    for (const dead of [true, false]) h.on.officeGone(endOf(99), { dead });
    h.on.officeSaid(endOf(99), chats(A)); same(pids(), [13, 12, 11]);
    same(h.log, []);
  });

  await check('office and joined', null, async () => {
    const h = here(), { others } = h, a = endOf(11), b = endOf(12, { same: false }), of = () => [11, 12, 13, 14].map((pid) => [others.office(pid), others.joined(pid)]), NONE = Array(4).fill([null, false]);
    // this one has joined 11 and 12, and 13 has joined this one
    same(of(), NONE); await others.start(); h.on.office(a); h.on.office(b); h.on.guest(endOf(13));
    same(of(), [[a, true], [b, true], [null, true], [null, false]]); assert.strictEqual(others.office(11), a);
    h.on.officeGone(a, { dead: false }); same(of()[0], [null, false]);
    others.close(); same(of(), NONE);
  });

  await check('onGroups: told of each change of the groups, and of nothing else', null, async () => {
    const h = here(), { others } = h, a = endOf(11), old = (pid) => endOf(pid, { same: false }), told = [], news = () => told.splice(0); await others.start();
    // two that fail: the next is told all the same
    others.onGroups(() => { throw new Error('one'); }); others.onGroups(async () => { throw new Error('two'); });
    const off = others.onGroups(() => { told.push(others.groups().map((g) => g.rows.length)); });
    h.on.office(a); same(news(), []); h.on.officeSaid(a, chats(A)); same(news(), [[1]]);
    h.on.officeSaid(a, chats(A)); h.on.officeSaid(a, chats(A, { ...A, kind: 'x' })); h.on.officeQuiet(a, true); h.on.officeSaid(a, { t: 'post' }); same(news(), []);
    h.on.officeSaid(a, chats({ ...A, state: 'waits' })); same(news(), [[1]]);
    h.on.officeGone(a, { dead: true }); same(news(), [[]]); h.on.officeGone(a, { dead: true }); same(news(), []);
    h.on.office(old(11)); h.on.office(old(12)); same(news(), [[0], [0, 0]]); others.close(); same([news(), others.groups()], [[[]], []]);
    await pause(0); same([...new Set(h.log.map((l) => l.split('\n')[0]).filter((l) => !l.includes(': left ')))].sort(), ['other windows: Error: one', 'other windows: Error: two']);
    off(); await others.start(); h.on.office(old(11)); same(news(), []);
  });

  await check('start and close', null, async () => {
    const h = here({ pid: 77, alive: () => 'lives', times: { poll: 1 } }), { others, made } = h;
    others.close(); same(made, []);
    same(await Promise.all([others.start(), others.start()]), ['', '']); same(await others.start(), ''); same([made.length, made[0].starts], [1, 1], 'one, however often');
    const { dir, pid, hello, alive, times, log } = made[0].o; same([dir, pid, hello, alive(), times], ['/tmp/none', 77, { version: '1.2.0', window: 'here', how: 'desktop', began: 5000 }, 'lives', { poll: 1 }]);
    log('other windows: from the link'); same(h.log, ['other windows: from the link']);
    others.close(); others.close(); same(made[0].closes, 1);
    // as this window is called then
    h.view.me = { window: 'renamed', how: 'browser' }; await others.start(); same([made.length, made[1].starts, made[1].o.hello.window, made[1].o.hello.how], [2, 1, 'renamed', 'browser']);
    // one that can't start says why, and is started anew when it is asked again
    const f = here({ whys: ['the folder is open to others'] });
    same([await f.others.start(), f.log], ['the folder is open to others', ['other windows: the folder is open to others']]); f.others.changed();
    same([await f.others.start(), f.made.length, f.log.length], ['', 2, 1]);
  });

  await check('its own list, to those that have joined it', null, async () => {
    let looks = 0;
    const chat = { title: 't0', toRow() { looks++; return row({ sid: 's1', title: this.title }); } }, h = here({ sessions: [chat] }), { others } = h, g = endOf(21);
    const name = (title) => { chat.title = title; others.changed(); }, sent = (x) => x.sent.map((m) => m.list[0].title);
    others.changed(); await others.start(); others.changed(); await pause(20); same(looks, 0, 'nobody has joined it');
    // in a step of its own, as a prompt is told of before the chat waits for its answer
    h.on.guest(g); same([g.sent, looks], [[], 0]); await pause(20); same(g.sent, [chats(row({ sid: 's1', title: 't0' }))]);
    // what changes right behind it waits out the 250 ms, and goes as it is then
    name('t1'); name('t2'); await soon(() => same(sent(g), ['t0', 't2'])); assert.ok(g.at[1] - g.at[0] > 200, `${g.at[1] - g.at[0]} ms`);
    // as it was: nothing goes, and nothing waits for that; the next change goes at once
    await pause(300); others.changed(); await pause(10); others.changed(); await pause(10); name('t3'); await pause(20); same(sent(g), ['t0', 't2', 't3']);
    name('t4'); name('t3'); await pause(300); same(sent(g), ['t0', 't2', 't3']);
    // another that joins gets it whole. One that can't be told, as it has gone or its number differs, holds up nobody
    const late = endOf(22), old = endOf(23, { send: () => false }); h.on.guest(old); h.on.guest(late); await pause(20); same([sent(g), sent(late)], [['t0', 't2', 't3'], ['t3']]);
    // closed with a change on its way: nothing goes any more, and the pages that its guests had here go
    name('t5'); others.close(); looks = 0; others.changed(); same(h.said, [['gone', g], ['gone', old], ['gone', late]]); await pause(300); same([sent(g).length, sent(late).length, looks], [3, 1, 0]);
    // … nor is one held up for that once it has started again
    const next = endOf(24); await others.start(); h.on.guest(next); await pause(20); same(sent(next), ['t5']);
    // what a guest says, and that it has gone, is for those pages, in the same step
    const open = { t: 'open' }; h.said.length = 0; h.on.guestSaid(next, open); h.on.guestGone(next); same(h.said, [['said', next, open], ['gone', next]]); assert.strictEqual(h.said[0][1], next);
    others.close();
  });

  // two windows of the same saved state have the very same chats, each by the same id: the one that began last keeps it
  await check('a chat that a later window has too', null, async () => {
    // `gone`: the chats that it let go of, once it has looked at what the other windows said last
    const gone = [], S1 = row({ sid: 's1' }), WAITS = row({ sid: 's1', waits: 'waits until 4:00 PM' }), chat = (id, x = {}) => ({ id, conversations: () => [], toRow: () => row({ sid: id }), rests: () => true, yields() { gone.push(id); }, lastRead: { catchUp() {} }, takePicks() {}, ...x });
    const say = async (h, o, ...rows) => { gone.length = 0; await h.others.start(); h.on.office(o); h.on.officeSaid(o, chats(...rows)); await pause(5); return h.others; };
    const over = (o, sessions, ...rows) => say(here({ pid: 77, sessions }), o, ...rows), waiting = (others, s) => { const at = others.waiting(s); return at && [at.pid, at.sid]; };
    for (const [began, pid, later] of [[5001, 1, true], [4999, 99, false], [5000, 78, true], [5000, 76, false], [0, 99, false]]) {
      const all = [chat('s1'), chat('s2')], others = await over(endOf(pid, { began }), all, row({ sid: 's3', waits: 'waits for you' }), S1); same([gone, all.map((s) => waiting(others, s))], [later ? ['s1'] : [], [null, null]], `${began}, ${pid}`);
      // while it waits for an account there, what is sent in it is for that window
      const waits = await over(endOf(pid, { began }), all, WAITS); same(all.map((s) => waiting(waits, s)), [later ? [pid, 's1'] : null, null], `${began}, ${pid}`);
    }
    // what its number is told by, where none is given
    const own = await say(here({ sessions: [chat('s1')] }), endOf(process.pid + 1, { began: 5000 }), S1); same(gone, ['s1']); own.close();
    // one that is in another conversation by now, here or there, as after a /clear, is another chat; so is one that has
    // been on the other vendor here since, and back: that window has nothing of what was said there
    for (const [mine, theirs, same1] of [[[], ['claude:c1'], true], [['claude:c1'], ['codex:t1', 'claude:c1'], true], [['claude:c2', 'claude:c1'], ['claude:c1'], false], [['claude:c1', 'codex:t1'], ['claude:c1'], false], [['claude:c1'], [], false]]) {
      const s = chat('s1', { conversations: () => mine }), others = await over(endOf(99, { began: 5001 }), [s], { ...WAITS, conversations: theirs }); same([gone, !!others.waiting(s)], [same1 ? ['s1'] : [], same1], `${mine}, ${theirs}`);
    }
    for (const r of [S1, WAITS]) { let asked; await over(endOf(99, { began: 5001 }), [chat('s1', { rests: (...x) => { asked = x; } })], r); same([asked, gone], [[5001, r === WAITS], []]); }
    // of two that are later, the one for which it rests, or that waits with it, though the other was met first
    const both = here({ sessions: [chat('s1', { rests: (began, waits) => waits, yields(said) { gone.push(said); } })] }); await say(both, endOf(98, { began: 5001 }), S1); same(gone, []);
    await say(both, endOf(99, { began: 5001, window: 'api' }), WAITS); same([gone, waiting(both.others, both.view.sessions[0])], [['api (desktop)'], [99, 's1']]); both.others.close();

    // it is told so, once, and goes out of the list, as soon as it rests for that window
    const C1 = row({ sid: 's1', conversations: ['claude:c1'] }), ELSE = row({ sid: 's1', conversations: ['claude:c2'] }), THEIRS = 'works (browser)'; let rests = false, title = 'Login page';
    const went = [], s1 = chat('s1', { conversations: () => ['claude:c1'], rests: (began) => rests && began === 5001, yields(said) { went.push(said); s1.yielded = true; others.changed(); } });
    const h = here({ sessions: [s1, chat('s2', { toRow: () => row({ sid: 's2', title }) })] }), { others } = h, g = endOf(21), o = endOf(99, { began: 5001, how: 'browser' }), first = endOf(98, { began: 4000 }), last = () => g.sent.at(-1).list.map((r) => r.sid);
    await others.start(); h.on.guest(g); h.on.office(first); h.on.officeSaid(first, chats(C1)); h.on.office(o); h.on.officeSaid(o, chats(C1)); await soon(() => same(last(), ['s1', 's2'])); same(went, []);
    rests = true; others.changed(); await soon(() => same(last(), ['s2'])); same(went, [THEIRS]);
    // and is in it again once something is done with it here, as the chat says itself (Session.takeIt). That it told of
    // a change as it went brings no list sooner than any
    await pause(10); s1.yielded = rests = false; others.changed(); await soon(() => same(last(), ['s1', 's2'])); const [a, b] = g.at.slice(-2); assert.ok(b - a > 200, `${b - a} ms`);
    // till then it stays out of it, whatever becomes of that window: it has the chat no more, or is in another
    // conversation in it, or goes, or is there again with it. The other chat's new name has a list come each time
    rests = true; others.changed(); await soon(() => same(last(), ['s2']));
    for (const does of [() => h.on.officeSaid(o, chats()), () => h.on.officeSaid(o, chats(ELSE)), () => h.on.officeGone(o, { dead: true }), () => { h.on.office(o); h.on.officeSaid(o, chats(C1)); }]) {
      does(); title += '.'; others.changed(); await soon(() => same(g.sent.at(-1).list.map((r) => [r.sid, r.title]), [['s2', title]]));
    }
    same(went, [THEIRS, THEIRS]);
    // but it is there while its process has still to go (Session.letGo), which may write to the conversation till then
    s1.lastGone = Promise.resolve(); others.changed(); await soon(() => same(last(), ['s1', 's2'])); s1.lastGone = null; others.changed(); await soon(() => same(last(), ['s2'])); same(went.length, 2);
    // an error as it goes holds up no list that comes after
    const { yields } = s1, thrown = new Promise((r) => { process.once('uncaughtException', r); }); s1.yields = () => { throw new Error('one'); }; await pause(300); s1.yielded = false; others.changed(); same((await thrown).message, 'one');
    s1.yields = yields; title += '.'; others.changed(); await soon(() => same(g.sent.at(-1).list.map((r) => [r.sid, r.title]), [['s2', title]]));
    // and where nobody is sent a list
    h.on.guestGone(g); await pause(300); went.length = 0; s1.yielded = false; others.changed(); await soon(() => same(went, [THEIRS])); others.close();
  });

  // what was said there by then is to show in this one's (LastRead.catchUp)
  await check('a chat that another window has no more', null, async () => {
    const read = [], h = here({ sessions: ['s1', 's2', 's3'].map((id) => ({ id, conversations: () => [], toRow: () => row({ sid: id }), rests: () => false, lastRead: { catchUp() { read.push(id); } }, takePicks() { read.push(`${id} picks`); } })) });
    /** The chats that are read as window 99 says that it has these, or as it goes: each has what was picked for it
     *  there after that. */
    const news = () => { const all = read.splice(0), ids = all.filter((x) => !x.endsWith(' picks')); same(all, ids.flatMap((id) => [id, `${id} picks`])); return ids; }, says = (o, ...ids) => { h.on.officeSaid(o, chats(...ids.map((sid) => row({ sid })))); return news(); }, goes = (o, dead) => { h.on.officeGone(o, { dead }); return news(); }, joins = () => { const o = endOf(99); h.on.office(o); same(news(), []); return o; };
    await h.others.start(); let o = joins(); same([says(o, 's1', 's2', 's9'), says(o, 's2'), says(o, 's2'), says(o, 's1', 's2'), says(o)], [[], ['s1'], [], [], ['s1', 's2']]); h.on.officeSaid(o, { t: 'chats' }); same(news(), []);
    // where the connection breaks it may have them still. What it has once it is there again tells, however late
    says(o, 's1', 's2'); same(goes(o, false), []); o = joins(); same(says(o, 's2'), ['s1']); same(goes(o, false), []); await pause(1100); o = joins(); same(says(o), ['s2']);
    says(o, 's1', 's3'); same([goes(o, false), goes(o, true), goes(o, true)], [[], ['s1', 's3'], []]); says(joins(), 's1'); h.others.close(); same(news(), [], 'this one stops listening');
  });
}

/** What a chat says of itself, and by what it is found; the window's clock is the test's. */
async function ofAChat() {
  link = () => { throw new Error('a window joins the others only where a test switches that on (stubs.js)'); };
  await check('a row', null, async () => {
    const g = await open({ labels: { a: 'personal', b: 'personal' } }), t = g.tab(), u = g.tab(), of = (s) => { const { state, doneAt } = s.toRow(); return [state, doneAt]; };
    same(t.toRow(), row({ sid: t.id, title: t.title, blank: true }));
    await g.say(t, 'one'); const done = g.now(); same(t.toRow(), row({ sid: t.id, title: 'one', state: 'done', doneAt: done, conversations: [`claude:${t.agentSessionId}`] }));
    // the time is that of a turn's end, not of a word of it between two turns. While one runs it is 0, also when that
    // goes on in another process (note 232)
    await g.say(u, 'one'); g.at(15, 55); g.agent(u).emit({ kind: 'busy', busy: false }); same(of(u), ['done', done]);
    await g.say(u, 'hold on'); same(of(u), ['working', 0]); u.letGo({ working: true }); same(of(u), ['working', 0]);
    // what Codex asked, and went on, waits wherever it stands in the history; no other line does, nor a question that
    // nothing waits for
    const lines = [{ kind: 'note', text: 'x', async: true }, { kind: 'question', id: 'q1', questions: Q }], asked = { kind: 'question', id: 'q2', async: true, questions: Q };
    t.history.push(...lines); same(of(t), ['done', done]); t.history.splice(-1, 0, asked); same(of(t), ['waits', done]); t.history.splice(-3);
    // blank until something was said in it, by whichever agent
    for (const [said, blank] of [[[false], true], [[false, false], true], [[true, false], false], [[false, true], false]]) {
      u.periods = said.map((x) => ({ kind: 'claude', resume: null, said: x })); same([said, u.toRow().blank], [said, blank]);
    }
    // every account is out: what it waits for, and neither that it is done nor that it works, whatever runs in it
    // meanwhile: a task in the background, or a turn that Claude Code began by itself. A prompt in that is the user's
    g.mark('a', 'five_hour', at(24, 16, 0)); g.mark('b', 'seven_day', at(28, 21, 0)); await g.say(t, 'two'); await until(() => t.onward.state === 'waiting');
    const agent = g.agent(t), tasks = [{ id: 'b1', description: 'npm run dev' }], waits = (s, ...want) => same([...of(s), s.toRow().waits], want), FOUR = 'waits until 4:00 PM';
    waits(t, '', done, FOUR); agent.emit({ kind: 'background', tasks }); waits(t, '', done, FOUR);
    agent.emit({ kind: 'busy', busy: true }); agent.emit({ kind: 'text', text: 'The server is up.' }); same(t.busy, true); waits(t, '', 0, FOUR);
    agent.emit({ kind: 'permission', id: 'p1', tool: 'Bash', input: { command: 'make' } }); agent.o.askPermission({ id: 'p1' }); waits(t, 'waits', 0, FOUR);
    agent.emit({ kind: 'taken_back', id: 'p1' }); agent.emit({ kind: 'busy', busy: false }); waits(t, '', g.now(), FOUR);
    // when its time came while the window was closed, it waits for the user to say go
    const back = (await g.reload({ at: [18, 0] })).same(t); waits(back, 'waits', 0, 'waits for you'); back.background = tasks; waits(back, 'waits', 0, 'waits for you');
  });
  await check('found by each of its conversations', null, async () => {
    const g = await open(), [t, u] = [g.tab(), g.tab()], { perch } = g.m;
    const set = (s, periods) => { s.periods = periods.map(([kind, resume, copyOf]) => ({ kind, resume, said: true, ...(copyOf ? { copyOf } : {}) })); s.kind = periods.at(-1)[0]; s.agentSessionId = periods.at(-1)[1]; };
    set(t, [['claude', 'a1'], ['codex', 't1'], ['claude', 'a4', ['a2', 'a3']], ['codex', null], ['claude', 'a1']]);
    // looked at, it stays as it is
    for (let i = 0; i < 2; i++) same(t.conversations(), ['claude:a1', 'claude:a4', 'claude:a2', 'claude:a3', 'codex:t1']);
    for (const id of t.conversations()) assert.strictEqual(perch.owner(...id.split(':')), t, id);
    for (const [kind, id] of [['codex', 'a1'], ['claude', 't1'], ['claude', 'a9']]) assert.strictEqual(perch.owner(kind, id), null, `${kind}:${id}`);
    // of two that had it, the one that runs it
    set(t, [['claude', 'a1'], ['codex', 't1']]); set(u, [['claude', 'a1']]); assert.strictEqual(perch.owner('claude', 'a1'), u);
  });
  // over real windows a change that nothing told of would come all the same, with the next one or with the look that
  // follows each list
  await check('told of as it changes', null, async () => {
    const g = await open(), t = g.tab(), { perch } = g.m, rows = () => JSON.stringify(perch.sessions.map((s) => s.toRow()));
    // in view, so that no tab is marked: that the tabs would be told of
    await g.say(t, 'hold on'); const agent = g.agent(t); assert.ok(perch.isVisible(t));
    let told = 0; perch.others.changed = () => { told++; };
    const tells = (what, act) => { const was = rows(); told = 0; act(); same([what, rows() !== was, told > 0], [what, true, true]); };
    tells('a prompt', () => { agent.emit({ kind: 'permission', id: 'p1', tool: 'Bash', input: { command: 'make' } }); agent.o.askPermission({ id: 'p1' }); });
    tells('a prompt that is taken back', () => agent.emit({ kind: 'taken_back', id: 'p1' }));
    tells("a turn's end", () => agent.emit({ kind: 'busy', busy: false }));
    tells("a turn's start", () => agent.emit({ kind: 'busy', busy: true }));
    tells('another conversation, as after /clear', () => agent.emit({ kind: 'session', id: 'sess-new' }));
    tells('its process let go', () => t.restart());
    tells('a new chat', () => g.tab());
    tells('a chat that is closed', () => perch.closeSession(t.id));
  });
  closeAll();
}

/** The setting, as VS Code shows it: in the part's manifest, and in the one that is built from it. */
function manifest() {
  for (const file of ['../package.json', '../../../package.json']) {
    const { configuration } = JSON.parse(fs.readFileSync(path.join(__dirname, file), 'utf8')).contributes;
    same([configuration].flat().map(({ properties }) => properties['agents.otherWindows.enabled']).filter(Boolean),
      [{ type: 'boolean', default: true, description: "Show the chats of your other VS Code windows on this machine, and let those windows show and drive this one's (docs/notes/225). Off: neither." }], file);
  }
}

(async () => {
  await overWindows();
  await harness();
  await overAStandIn();
  await ofAChat();
  await check('the manifest', null, manifest);

  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('OTHER WINDOWS OK');
})().catch((e) => { console.error(`OTHER WINDOWS FAILED${e.check ? `, ${e.check}` : ''}:`, e.stack || e); process.exit(1); });
