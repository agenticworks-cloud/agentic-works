'use strict';
// A chat of another window in a tab of this one (note 225): a click opens it there, live, and what is done in it
// reaches the chat where it runs. What takes both windows is checked over real ones, each a process of its own, joined
// by real sockets (twoWindows.js); the rest in this process, with a stand-in for the connection. No model calls: the
// agents are fakes.
// a run that stops before it prints 'SHARED TAB OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const { shortTmp } = require('./shortTmp');
// a HOME of its own before anything is required, no folder of a developer's, and never the real windows' sockets
process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-shared-tab-'));
for (const k of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'AGENTIC_WORKS_USAGE_DIR', 'AGENTIC_WORKS_LIMITS_DIR', 'AWS_PROFILE', 'AWS_REGION']) delete process.env[k];
const SOCKETS = shortTmp('aw-st-');
process.env.AW_WINDOWS_DIR = path.join(SOCKETS, 'w');
process.on('exit', () => fs.rmSync(SOCKETS, { recursive: true, force: true }));
process.env.PERCH_RESTORE_GRACE_MS = '40';   // the wait for VS Code to bring back editor tabs, shortened
process.env.PERCH_UNLOCK_DELAY_MS = '5';     // and the wait before a group that a chat's tab has left is unlocked
const { MAX_LINE } = require('../src/windowLink');
const { alone, PAGE, WORDS, TABS } = require('./aloneWindow');
const { install, fakeView, flush } = require('./stubs');
const { twoWindows } = require('./twoWindows');

const same = assert.deepStrictEqual;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/** Waits for what takes a while in this process, ten seconds at most: what is checked next says if it never came. */
const until = async (there) => { for (const end = Date.now() + 10000; !there() && Date.now() < end;) await pause(5); };
const copy = (x) => JSON.parse(JSON.stringify(x));

/** One check, by its name, which a failure is told with; with `options`, over windows of its own (twoWindows). */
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

/** Window `web` opens the office's chat `sid`, as a click on it does, and its page gets ready there. */
async function opens(web, office, sid) {
  await web.until((w, pid) => !!w.perch.others.office(pid), office.pid);
  await web.run((w, pid, id) => { w.perch.others.open(pid, id); }, office.pid, sid);
  await getsReady(web, sid);
}
/** The page of the shared tab on chat `sid` gets ready: the last that it is told of the chat then is how it stands. */
async function getsReady(web, sid) {
  await web.until((w, id) => w.perch.others.tabs.get(id)?.panel.webview.html, sid);
  await web.run((w, id) => w.fire(id, { type: 'ready' }), sid);
  await web.until((w, id) => w.got(id).some((m) => m.ev?.kind === 'status'), sid);
}
/** What the page of chat `sid` in window `x` was told of the chat, but for the first `n` events. */
const events = (x, sid, n = 0) => x.run((w, id, from) => w.got(id).filter((m) => m.type === 'event' && m.sid === id).map((m) => m.ev).slice(from), sid, n);
/** What that page says, as its script would. */
const says = (x, sid, msg) => x.run((w, id, m) => { w.fire(id, m); }, sid, msg);
/** Until that page was told of an event of this kind; and until chat `sid` of the office is done. */
const hears = (x, sid, kind) => x.until((w, id, k) => w.got(id).some((m) => m.ev?.kind === k), sid, kind);
const done = (office, sid) => office.until((w, id) => !w.perch.get(id).busy, sid);
const screen = (x) => x.run((w) => w.screen());
const tab = (title, active, reveals = 0) => ({ viewType: 'perch.shared', title, active, reveals });
/** How much the page of chat `sid` in window `x` was told by now, of anything. */
const toldSoFar = (x, sid) => x.run((w, id) => w.got(id).length, sid);
/**
 * The transcript as that page draws it, by its own script over its own HTML, once it was told what it was from message
 * `from` to `to`: its lines, a message of the user's behind "> ", and where the session is forked from by each ⑂ there.
 */
async function draws(x, sid, from = 0, to = undefined) {
  const { html, told } = await x.run((w, id, a, b) => ({ html: (w.perch.panels.get(id) || w.perch.others.tabs.get(id)).panel.webview.html, told: w.got(id).slice(a, b) }), sid, from, to);
  const virtualConsole = new VirtualConsole(), errors = []; virtualConsole.on('jsdomError', (e) => { errors.push(String(e.detail || e)); });
  const { window: page } = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole, beforeParse(win) {
    win.acquireVsCodeApi = () => ({ postMessage() {}, setState() {}, getState: () => undefined }); win.HTMLElement.prototype.scrollIntoView = () => {};
  } });
  for (const data of told) page.dispatchEvent(new page.MessageEvent('message', { data }));
  const all = [...page.document.querySelectorAll('.log > .msg')], forks = all.flatMap((d) => [...d.querySelectorAll('.fork')].filter((b) => !b.hidden).map((b) => b.forkAt));
  const words = (d) => (d.querySelector('p') ? [...d.querySelectorAll('p')] : [d]).map((x) => x.textContent).join(' / ');
  const lines = all.map((d) => (d.classList.contains('user') ? `> ${d.promptText}` : words(d))); page.close();
  same(errors, []);
  return { lines, forks };
}
/** The agent of the office's chat asks for leave to run make; `w.answers` has what it is told, each time it is. */
const asks = (office, sid) => office.run((w, id) => {
  const { agent } = w.perch.get(id); w.answers = [];
  agent.emit({ kind: 'permission', id: 'p1', tool: 'Bash', input: { command: 'make' } });
  agent.o.askPermission({ id: 'p1' }).then((x) => w.answers.push(x));
}, sid);
/** Whatever that agent is given from now on, in its order, is in the office's `w.given`. */
const watches = (office, sid) => office.run((w, id) => {
  const { agent } = w.perch.get(id); w.given = [];
  for (const k of ['send', 'interrupt', 'setModel']) { const does = agent[k]; agent[k] = (...x) => { w.given.push([k, ...(typeof x[0] === 'string' ? [x[0]] : [])]); return does.apply(agent, x); }; }
}, sid);
/** What the tab of this type in window `x` says, one with permission switches (note 710), as its script would. */
const SWITCHES = 'perch.sharedPermissions', clicks = (x, type, msg) => x.run((w, t, m) => { w.ui.panels.findLast((p) => p.viewType === t).fire(m); }, type, msg);
/**
 * That tab gets ready, and shows `want` in time: the chat under This tab, its mode, and which switches are off. With
 * null, that its page has come is enough.
 */
async function shows(x, type, want) {
  await x.until((w, t) => { const p = w.ui.panels.findLast((p1) => p1.viewType === t); if (!p?.webview.html) return false; if (!p.got.length) p.fire({ type: 'ready' }); return true; }, type);
  let is = null; const read = (html) => [...(/<h2>This tab: (.*?), working in .* · mode: (\w+)<\/h2>/.exec(html)?.slice(1) || []), ...[...html.matchAll(/data-row="(\w+)" data-value="true"/g)].map(([, row]) => row)];
  const now = async () => { const html = await x.run((w, t) => w.ui.panels.findLast((p) => p.viewType === t).got.findLast((m) => m.type === 'html')?.html, type); is = html ? read(html) : null; return JSON.stringify(is) === JSON.stringify(want); };
  if (want) { for (const end = Date.now() + 10000; !(await now()) && Date.now() < end;) await pause(5); same(is, want); }
}
/** The office's own page of the chat says `msg` in the step in which the web's says a `type`: before that, or after. */
const inOneStep = (office, sid, type, msg, first) => office.run((w, id, t, own, isFirst) => {
  const { guests } = w.perch, { said } = guests, says = () => w.fire(id, own);
  guests.said = (guest, x) => { const now = x.t === 'say' && x.msg.type === t; if (now && isFirst) says(); said(guest, x); if (now && !isFirst) says(); };
}, sid, type, msg, first);

async function overWindows() {
  await check('a click opens it', { web: { config: { newTabs: 'sidebar' } } }, async ({ office, web }) => {
    const sid = await office.run((w) => w.chat({ title: 'Release notes', say: 'write them' })); await done(office, sid);
    const codex = await office.run((w) => w.chat({ kind: 'codex', where: 'sidebar', title: 'Tidy the tests' })), other = await office.run((w) => w.chat({ title: 'Fix the login page' }));
    const was = await screen(office);
    await opens(web, office, sid);
    // an editor's, though new tabs go to the side bar here: the chat's title and icon, and the page its window wrote
    same((await screen(web)).tabs, [tab('Release notes', true)]);
    const icons = (x) => x.run((w) => w.ui.panels.map((p) => p.iconPath.path)); same(await icons(web), [(await icons(office))[0]]);
    const { key, html } = await web.run((w, id) => { const { key: k, panel } = w.perch.others.tabs.get(id); return { key: k, html: panel.webview.html }; }, sid);
    assert.ok(html.includes(`SHARED = {"window":"works (desktop)","key":"${key}"};`), html.slice(0, 200));
    // it has all that the chat has said, as its own page has it when it gets ready
    const n = (await events(office, sid)).length; await says(office, sid, { type: 'ready' });
    const all = await events(web, sid); same(all, await events(office, sid, n));
    same(all.filter((ev) => ['user', 'text'].includes(ev.kind)).map((ev) => ev.text), ['write them', 'answer to write them']);
    // again: the same tab, in front, and no second page of it at the office. Each chat has a tab of its own
    await opens(web, office, codex); await opens(web, office, other);
    await web.run((w, pid, id) => { w.perch.others.open(pid, id); }, office.pid, sid);
    await pause(100);   // a second page would have come by now
    same((await screen(web)).tabs, [tab('Release notes', true, 1), tab('Tidy the tests', false), tab('Fix the login page', false)]);
    same(await office.run((w, ...ids) => ids.map((id) => w.perch.guests.of(id).length), sid, codex, other), [1, 1, 1]);
    same(await screen(office), was, "the office's screen stays as it was");
  });

  // what went on before the tab was opened stands in it as on the chat's own page: each turn with its end, and a
  // message that waited in the queue before its answer. So it does on that page once it is drawn again
  await check('the turns before it was opened', {}, async ({ office, web }) => {
    const END = 'done · 0.0s', finish = (sid) => office.run((w, id) => { w.perch.get(id).agent.finish(); }, sid);
    const HOW = [
      ['each in a turn of its own', async (sid) => { await finish(sid); await finish(sid); },
        ['> hold the release', 'answer to hold the release', END, '> hold the date', 'answer to hold the date', END, '> print it', 'answer to print it', END]],
      ['both in the turn after a stop', (sid) => says(office, sid, { type: 'stop' }).then(() => finish(sid)),
        ['> hold the release', 'failed · 1.2s', '> hold the date', '> print it', 'answer to hold the date / print it', END]],
      // Claude Code says so only as that turn ends, so the page that was there has them further down
      ['both in the turn that ran', (sid) => office.run((w, id) => {
        const { agent } = w.perch.get(id); agent.emit({ kind: 'text', text: 'The tests are first.' });
        agent.waiting.length = 0; for (const qid of agent.waitingIds.splice(0)) agent.taken(qid);
        agent.finish();
      }, sid), ['> hold the release', '> hold the date', '> print it', 'The tests are first.', 'answer to hold the release', END], true],
    ];
    for (const [how, goesOn, lines, moved] of HOW) {
      const sid = await office.run((w) => w.chat({ title: 'Release notes', say: 'hold the release' }));
      for (const text of ['hold the date', 'print it']) { await says(office, sid, { type: 'send', text }); await office.until((w, id, t) => w.perch.get(id).history.some((h) => h.text === t), sid, text); }
      await goesOn(sid); await done(office, sid);
      const live = await toldSoFar(office, sid), forks = (await events(office, sid)).filter((ev) => ev.kind === 'result' && ev.at).map((ev) => ev.at);
      await says(office, sid, { type: 'ready' }); await opens(web, office, sid);
      const drawn = { lines, forks }; same(await draws(web, sid), drawn, how); same(await draws(office, sid, live), drawn, how);
      if (!moved) same(await draws(office, sid, 0, live), drawn, how);
    }
  });

  await check('taking over', {}, async ({ office, web }) => {
    const sid = await office.run((w) => w.chat({ title: 'Release notes', say: 'hold the release' })); await opens(web, office, sid);
    await watches(office, sid); const from = [(await events(office, sid)).length, (await events(web, sid)).length];
    // it is stuck at a question. No; then so; no, stop; with another model; and on, over another turn
    await asks(office, sid); await hears(web, sid, 'permission');
    for (const msg of [{ type: 'permission', id: 'p1', decision: 'deny' }, { type: 'send', text: 'do it so', n: 1, wantsFront: true }, { type: 'stop' },
      { type: 'setChoice', model: 'haiku', effort: '' }, { type: 'send', text: 'and then that', n: 2, wantsFront: true }]) await says(web, sid, msg);
    await web.until((w, id) => w.got(id).some((m) => m.ev?.text === 'answer to and then that') && w.got(id).at(-1).ev?.busy !== true, sid); await done(office, sid);
    same(await office.run((w) => [w.answers, w.given]), [[{ decision: 'deny' }], [['send', 'do it so'], ['interrupt'], ['setModel', 'haiku'], ['send', 'and then that']]]);
    // both pages were told the same
    await web.until((w, id, n) => w.got(id).filter((m) => m.type === 'event').length >= n, sid, from[1] + (await events(office, sid, from[0])).length);
    const told = await events(web, sid, from[1]); same(told, await events(office, sid, from[0]));
    same(told.filter((ev) => ev.kind === 'user').map((ev) => ev.text), ['do it so', 'and then that']);
    same(await web.run((w) => [require('./stubs').created.length, w.perch.sessions.length]), [0, 0], 'no agent was started here, and no chat');
  });

  for (const first of ['the office', 'the web']) {
    await check(`two answers to one prompt, first that of ${first}`, {}, async ({ office, web }) => {
      const sid = await office.run((w) => w.chat({ title: 'Release notes', say: 'hold the release' })); await opens(web, office, sid);
      await asks(office, sid); await hears(web, sid, 'permission');
      const answer = (decision) => ({ type: 'permission', id: 'p1', decision }), own = first === 'the office';
      await inOneStep(office, sid, 'permission', answer('allow'), own); await says(web, sid, answer('deny'));
      await hears(web, sid, 'settled'); await pause(50);   // no other comes
      const settled = async (x) => (await events(x, sid)).filter((ev) => ev.kind === 'settled');
      const text = own ? 'Bash: allow, in works (desktop)' : 'Bash: deny, in works (browser)';
      same((await settled(web)).map((ev) => [ev.id, ev.text]), [['p1', text]]); same(await settled(office), await settled(web));
      same(await office.run((w, id) => [w.answers, w.perch.get(id).history.filter((h) => h.kind === 'note' && h.text.startsWith('Bash')).map((h) => h.text)], sid), [[{ decision: own ? 'allow' : 'deny' }], [text]]);
    });
    await check(`both write at once, first ${first}`, {}, async ({ office, web }) => {
      const sid = await office.run((w) => w.chat({ title: 'Release notes', say: 'write them' })); await done(office, sid); await opens(web, office, sid);
      await watches(office, sid); const own = first === 'the office', from = (await events(web, sid)).length;
      await inOneStep(office, sid, 'send', { type: 'send', text: 'hold it, office' }, own); await says(web, sid, { type: 'send', text: 'hold it, web', n: 1, wantsFront: true });
      const texts = own ? ['hold it, office', 'hold it, web'] : ['hold it, web', 'hold it, office'];
      await web.until((w, id) => w.got(id).filter((m) => m.ev?.kind === 'user').length === 3, sid); await pause(50);
      same((await events(web, sid, from)).filter((ev) => ev.kind === 'user').map((ev) => [ev.text, ev.queued]), [[texts[0], false], [texts[1], true]]);
      await office.run((w, id) => { const { agent } = w.perch.get(id); agent.finish(); agent.finish(); }, sid); await done(office, sid);
      same(await office.run((w) => w.given), texts.map((t) => ['send', t]), 'both, one behind the other');
    });
  }

  await check('eight pictures', {}, async ({ office, web }) => {
    const sid = await office.run((w) => w.chat({ title: 'Release notes' })); await opens(web, office, sid);
    // the page is told that this window has its message in the step in which it says it
    const got = await web.run((w, id) => {
      const images = Array.from({ length: 8 }, (_, i) => ({ mime: 'image/png', data: String(i).repeat(5000000) }));
      w.fire(id, { type: 'send', text: 'look', n: 1, wantsFront: true, images });
      return w.got(id).filter((m) => m.type === 'frame');
    }, sid);
    same(got.at(-1), { type: 'frame', got: 1 });
    await office.until((w, id) => w.perch.get(id).agent?.images, sid);
    same(await office.run((w, id) => w.perch.get(id).agent.images.map((l) => l.map((x) => [x.mime, x.data.length, [...new Set(x.data)].join('')])), sid), [Array.from({ length: 8 }, (_, i) => ['image/png', 5000000, String(i)])]);
    await web.until((w, id) => w.got(id).some((m) => m.type === 'sent' && m.n === 1), sid);
  });

  await check('what is in front', { office: { config: { ideContext: true } } }, async ({ office, web, home }) => {
    const sid = await office.run((w) => w.chat({ title: 'Release notes' })); await opens(web, office, sid);
    /** A file of the chat's folder is in front in window `x`, its lines 3 and 4 chosen; with none, nothing is. */
    const front = (x, name) => x.run((w, file) => {
      w.ui.editor = file && { document: { uri: { scheme: 'file', fsPath: file }, languageId: 'javascript', getText: () => 'one\ntwo' }, selection: { isEmpty: false, start: { line: 2 }, end: { line: 3, character: 3 }, active: { line: 3 } } };
    }, name && path.join(home, 'works', name));
    let n = 0;
    const from = async (x, text) => {
      await says(x, sid, { type: 'send', text, ...(x === web ? { n: ++n, wantsFront: true } : {}) });
      await office.until((w, id, t) => w.perch.get(id).agent?.sent.some((m) => m.startsWith(t)), sid, text); await done(office, sid);
      return office.run((w, id) => [w.perch.get(id).agent.sent.at(-1), w.perch.get(id).history.findLast((h) => h.kind === 'user').tag], sid);
    };
    const has = (name) => `\n\n<ide_context>\nActive file: ${name} (javascript)\nSelection: lines 3-4\n\`\`\`javascript\none\ntwo\n\`\`\`\n</ide_context>`;
    await front(web, 'web.js'); await front(office, 'office.js');
    same(await from(web, 'one'), ['one' + has('web.js'), 'web.js:3-4']); same(await from(office, 'two'), ['two' + has('office.js'), 'office.js:3-4']);
    await front(web, null); same(await from(web, 'three'), ['three', undefined], "with nothing in front here none goes, never the office's");
    await front(web, 'web.js'); await says(web, sid, { type: 'setIde', value: false }); same(await from(web, 'four'), ['four', undefined], "the chat's own switch is off");
  });

  await check('the title bar and the palette', {}, async ({ office, web }) => {
    const sid = await office.run((w) => w.chat({ title: 'Release notes', say: 'write them' })); await done(office, sid);
    // another chat is in front at the office, which its own commands go by; and the web has one of its own, at work
    const other = await office.run((w) => w.chat({ title: 'Fix the login page', say: 'hold the login' })), mine = await web.run((w) => w.chat({ where: 'sidebar', title: 'Tidy the tests', say: 'hold on' }));
    await opens(web, office, sid);
    const leftAlone = () => Promise.all([[office, other], [web, mine]].map(([x, id]) => x.run((w, i) => { const s = w.perch.get(i); return [s.kind, s.title, s.topic, s.busy, s.agent.interrupted, s.history.length]; }, id)));
    const alone0 = await leftAlone(), { tabs: _, ...at } = await screen(office), key = await web.run((w, id) => w.perch.others.tabs.get(id).key, sid);
    /** The command as he runs it on the web, typing `input` in the box that asks, or picking the row `pick`. */
    const run = (id, { input, pick } = {}) => web.run((w, name, x, y) => { if (x) w.ui.inputs.push(x); if (y) w.picks.push((i) => i.label.startsWith(y)); w.commands[name](); }, id, input, pick);
    /** What the web has asked him since, in a box or a list; and what has been posted to the page in front there. */
    const asked = () => web.run((w) => [...w.ui.asked.splice(0).map((x) => x.title), ...w.ui.quickPicks.splice(0).map((x) => x.options.placeHolder)]);
    const posted = (type) => web.until((w, id, t) => w.got(id).findLast((m) => m.type === t), sid, type), has = (fn, ...x) => office.until(fn, sid, ...x);

    await run('perch.renameTab', { input: 'Notes of 1.2' }); await has((w, id) => w.perch.get(id).title === 'Notes of 1.2');
    await web.until((w, id) => w.perch.others.tabs.get(id).panel.title === 'Notes of 1.2', sid); same(await asked(), ['Rename session']);
    await run('perch.setTopic', { input: 'what has changed' }); await has((w, id) => w.perch.get(id).topic === 'what has changed'); same(await asked(), ['Topic']);
    await run('perch.handoff'); await web.until((w) => w.ui.quickPicks.length); same(await asked(), ['Send the last answer from "Notes of 1.2" to…']);
    await run('perch.continueInCodex', { pick: 'default' }); await has((w, id) => w.perch.get(id).kind === 'codex'); same(await asked(), ['Continue "Notes of 1.2" on Codex with…']);
    await run('perch.continueInClaude', { pick: 'default' }); await has((w, id) => w.perch.get(id).kind === 'claude'); same(await asked(), ['Continue "Notes of 1.2" on Claude with…']);
    await says(web, sid, { type: 'send', text: 'hold the release', n: 1, wantsFront: true }); await has((w, id) => w.perch.get(id).agent?.held);
    await run('perch.stop'); await done(office, sid); same(await office.run((w, id) => w.perch.get(id).agent.interrupted, sid), 1);
    await run('perch.voice.toggle'); await web.until((w, k) => w.perch.voice.now?.sid === k, key); await run('perch.voice.cancel'); await web.until((w) => !w.perch.voice.now);
    await web.run((w) => { w.perch.logIn = (profile) => { w.loggedIn = profile; return true; }; }); await run('perch.meter.login'); same(await web.until((w) => w.loggedIn), 'p-home');
    // the office's switches open in a tab of their own; closed, the chat's is the one in front again
    await run('perch.permissions.open'); await shows(web, SWITCHES, null); await web.run((w, id) => { w.ui.panels.at(-1).dispose(); w.perch.others.tabs.get(id).panel.show(true, true); }, sid);
    const reads = () => office.run((w) => [w.box.fetches, w.loads.claude]), [usage, models] = await reads();
    await run('perch.meter.refresh'); await has((w, _id, n) => w.box.fetches > n, usage); await run('perch.refreshModels'); await has((w, _id, n) => w.loads.claude > n, models);
    // the "+" list, and in it every session of the office's folder, in the page
    await run('perch.new'); await posted('recent'); same(await posted('openNewTab'), { type: 'openNewTab', recent: true });
    await run('perch.sessions'); await web.until((w, id) => w.got(id).filter((m) => m.type === 'recent').length === 2, sid); same(await posted('openNewTab'), { type: 'openNewTab', recent: true, all: true });
    for (const [id, on] of [['perch.secretCheck.offForFolder', false], ['perch.secretCheck.onForFolder', true]]) {
      await run(id); await web.until((w, x) => w.ui.infos.includes(x), `Perch: the secret check is ${on ? 'on' : 'off'} for works.`);
      same(await office.run((w) => w.ui.configUpdates.splice(0).map(([k, v]) => [k, v])), [['secretCheck.enabled', on]]);
    }
    // a new chat of each kind is the office's, and shows here in front; from there Close closes the tab here alone
    for (const [id, title, how] of [['perch.newClaude', 'Claude 1', ['claude', 'signIn']], ['perch.newClaudeGateway', 'Claude 2', ['claude', 'gateway']], ['perch.newCodex', 'Codex 1', ['codex', 'chatgpt']]]) {
      await run(id); const { sid: made, is } = await office.until((w, t) => { const s = w.perch.sessions.find((x) => x.title === t); return s && { sid: s.id, is: [s.kind, s.way()] }; }, title);
      same(is, how); await getsReady(web, made); same((await screen(web)).tabs.at(-1), tab(title, true)); if (title !== 'Codex 1') continue;
      await run('perch.closeTab'); await office.until((w, x) => !w.perch.guests.of(x).length, made); same(await office.run((w, x) => [!!w.perch.get(x), w.perch.panels.has(x)], made), [true, true]);
    }
    // its own chat is as it was, and the office's other; nobody there was asked or shown anything; no agent runs here
    same(await leftAlone(), alone0); const { tabs, ...is } = await screen(office); same(is, at);
    same(tabs.map((t) => [t.title, t.active, t.reveals]), [['Notes of 1.2', false, 0], ['Fix the login page', true, 0], ['Claude 1', false, 0], ['Claude 2', false, 0], ['Codex 1', false, 0]]);
    same(await web.run((w) => [require('./stubs').created.length, w.perch.sessions.length, w.ui.configUpdates]), [1, 1, []]);
  });

  await check("the office's permission switches", { ssh: { remote: 'ssh-remote' } }, async ({ office, web, ssh }) => {
    const sid = await office.run((w) => w.chat({ title: 'Release notes' })), other = await office.run((w) => w.chat({ title: 'Keys' }));   // the one used last there
    for (const [id, value] of [[sid, 'plan'], [other, 'acceptEdits']]) await says(office, id, { type: 'setMode', value });
    await opens(web, office, sid); await opens(ssh, office, other); const was = tab('Release notes', false), values = (x) => x.run((w) => w.perch.permissions.centralValues()), ON = await values(office);
    // each window has switches of its own: one of the web's is off. The Repos part, where a place leads to, is there
    await web.run((w) => w.perch.permissions.setCentral('web', false)); for (const x of [office, web]) await x.run((w) => { w.placed = []; w.ui.commandAnswers = { 'gannet.openPermissions': (o) => { w.placed.push(o); } }; });
    await says(web, sid, { type: 'openPermissions' }); await shows(web, SWITCHES, ['Release notes', 'Plan']); await office.run((w) => w.commands['perch.permissions.open']()); await shows(office, 'perch.permissions', ['Keys', 'Edits']);
    await ssh.run((w) => w.commands['perch.permissions.open']()); await shows(ssh, SWITCHES, ['Keys', 'Edits']);
    // one that is clicked here is the office's, and shows in each page of them; this window's own stay as they are
    await clicks(web, SWITCHES, { type: 'set', row: 'mcpChange', value: false }); await shows(web, SWITCHES, ['Release notes', 'Plan', 'all', 'mcpChange']); await shows(office, 'perch.permissions', ['Keys', 'Edits', 'all', 'mcpChange']); await shows(ssh, SWITCHES, ['Keys', 'Edits', 'all', 'mcpChange']);
    same([await values(office), await values(web), await values(ssh)], [{ ...ON, mcpChange: false }, { ...ON, web: false }, ON]);
    // a place opens nothing at either: he is told where its switches are, in the window that he clicked in
    const at = await screen(office); await clicks(web, SWITCHES, { type: 'place', kind: 'copy', path: '/work/app' }); await web.until((w) => w.ui.infos.length); await pause(50);
    same([(await screen(web)).said, await screen(office), await web.run((w) => w.placed), await office.run((w) => w.placed)], [["A folder's own switches are changed in works (desktop), on its Repos page."], at, [], []]);
    // the command again: the same tab, in front, with its title; and it says which window's they are
    await web.run((w, id) => { w.perch.others.tabs.get(id).panel.show(true, true); w.commands['perch.permissions.open'](); }, sid); await web.until((w) => w.ui.panels.at(-1).reveals);
    same((await screen(web)).tabs, [was, { viewType: SWITCHES, title: 'Permissions, works (desktop)', active: true, reveals: 1 }]);
    // started again, this window has its chats' tabs back, and not this one; with the office go all that show its own
    await web.quit(); await web.start(); same((await screen(web)).tabs, [was]); await office.until((w) => w.perch.guests.all().length === 1);
    await web.run((w, id) => { w.show(id); }, sid); await getsReady(web, sid); await says(web, sid, { type: 'openPermissions' }); await shows(web, SWITCHES, ['Release notes', 'Plan', 'all', 'mcpChange']);
    await office.kill(); for (const x of [web, ssh]) { await x.until((w, t) => !w.ui.panels.some((p) => p.viewType === t && !p.disposed), SWITCHES); same((await screen(x)).tabs.map((t) => t.viewType), ['perch.shared']); }
  });

  await check('a new chat from here', {}, async ({ office, web }) => {
    const sid = await office.run((w) => w.chat({ title: 'Release notes', say: 'write them' })); await done(office, sid); await opens(web, office, sid);
    const session = await office.run((w, id) => w.perch.get(id).agentSessionId, sid), made = (n) => office.until((w, at) => w.perch.sessions[at]?.id, n);
    // it runs at the office, where its tab opens without the focus, and shows here in front, the keyboard in its box
    const shows = async (id, title, ...others) => {
      await getsReady(web, id);
      same(await office.run((w, x) => { const { title: t, viewColumn, active, viewType } = w.perch.panels.get(x).panel; return { t, viewColumn, active, viewType }; }, id), { t: title, viewColumn: 2, active: false, viewType: 'perch.session' });
      same((await screen(web)).tabs, [...others, tab(title, true)]);
      same(await web.run((w, x) => w.got(x).filter((m) => m.type === 'frame'), id), [{ type: 'frame', caret: true }]);
    };
    const was = tab('Release notes', false);
    await says(web, sid, { type: 'new', kind: 'claude', profile: 'p-home', name: 'Keys' }); const plus = await made(1);
    await shows(plus, 'Keys', was);
    await says(web, sid, { type: 'forkAt', session, at: 'u-1', title: 'Another way' }); const fork = await office.until((w, ...ids) => w.perch.sessions.find((s) => !ids.includes(s.id))?.id, sid, plus);
    await shows(fork, 'Another way', was, tab('Keys', false));
    same(await office.run((w, x) => w.perch.panels.get(x).panel.active, sid), true, 'what was in front there is so still');
    // and a message in it starts its agent there
    await says(web, plus, { type: 'send', text: 'rotate them', n: 1, wantsFront: true }); await hears(web, plus, 'text');
    same([await office.run((w, x) => w.perch.get(x).agent.sent.map(String), plus), await web.run((w) => [require('./stubs').created.length, w.perch.sessions.length])], [['rotate them'], [0, 0]]);
    // one that the last answer of the chat in front is handed off to: it has that in its box here, and in none there
    await web.run((w, id) => { w.perch.others.tabs.get(id).panel.show(true, true); w.picks.push((i) => i.label === 'New Claude tab'); w.commands['perch.handoff'](); }, sid);
    const went = await office.until((w, ...ids) => w.perch.sessions.find((s) => !ids.includes(s.id))?.id, sid, plus, fork);
    await shows(went, 'Claude 1', was, tab('Keys', false), tab('Another way', false)); await hears(web, went, 'fill');
    const fills = (x) => x.run((w, id) => { w.fire(id, { type: 'ready' }); return w.got(id).filter((m) => m.ev?.kind === 'fill').map((m) => m.ev.text); }, went);
    same([await fills(web), await fills(office)], [['answer to write them'], []]);
  });

  await check('files and words from another part', {}, async ({ office, web, home }) => {
    const sid = await office.run((w) => w.chat({ title: 'Release notes', say: 'write them' })), mine = await web.run((w) => w.chat({ title: 'Tidy the tests' })); await done(office, sid); await opens(web, office, sid);
    const file = path.join(home, 'works', 'notes.md'); fs.writeFileSync(file, 'one\n');
    const put = (words) => web.run(async (w, f, x) => [await w.commands['perch.addToChat']({ paths: [f] }), w.commands['perch.insertText'](x)], file, words);
    /** What the page of chat `id` in window `x` has: its files, and the words that were put at the end of its box. */
    const box = (x, id) => x.run((w, i) => { const got = w.got(i); return [got.findLast((m) => m.type === 'tabs').tabs.find((t) => t.id === i).chips.map((c) => c.name), got.filter((m) => m.ev?.kind === 'append').map((m) => m.ev.text)]; }, id);
    // to the shared tab, as the one in front: in its box here, and in none at the office
    same(await put('Fix the check'), [{ result: 'added', sid }, true]); await hears(web, sid, 'append'); same([await box(web, sid), await box(office, sid), await box(web, mine)], [[['notes.md'], ['Fix the check']], [[], []], [[], []]]);
    // and with the message that is sent from there they reach the agent, once
    await says(web, sid, { type: 'send', text: 'Fix the check', n: 1, wantsFront: true, paths: [file] }); await done(office, sid);
    await web.until((w, id) => !w.got(id).findLast((m) => m.type === 'tabs').tabs[0].chips.length, sid); const sent = await office.run((w, id) => w.perch.get(id).agent.sent.map(String), sid);
    same([sent.length, sent[1].split('\n')[0], sent[1].split(file).length], [2, 'Fix the check', 2]);
    // to this window's own once that is in front, and nothing more to the office
    await web.run((w, id) => { w.perch.panels.get(id).panel.show(true, true); }, mine); same(await put('And this'), [{ result: 'added', sid: mine }, true]);
    await pause(50); same([await box(web, mine), await box(web, sid)], [[['notes.md'], ['And this']], [[], ['Fix the check']]]);
  });

  for (const [how, leaves] of [
    ['its tab here is closed', (web, sid) => web.run((w, id) => w.perch.others.tabs.get(id).panel.dispose(), sid)],
    ['this window breaks', (web) => web.kill()], ['this window is closed', (web) => web.quit()],
  ]) {
    await check(`closing: ${how}`, {}, async ({ office, web }) => {
      const sid = await office.run((w) => w.chat({ title: 'Release notes', say: 'hold the release' })); await asks(office, sid); await opens(web, office, sid);
      const now = () => office.run((w, id) => { const s = w.perch.get(id), { interrupted, disposed } = s.agent; return { screen: w.screen(), chats: w.perch.sessions.map((x) => x.id), busy: s.busy, waits: [...s.pending.keys()], interrupted, disposed, answers: w.answers }; }, sid);
      const was = await now(); same([was.busy, was.waits], [true, ['p1']]);
      await leaves(web, sid); await office.until((w) => !w.perch.guests.all().length); same(await now(), was);
      // the prompt is answered there, and the turn ends
      await says(office, sid, { type: 'permission', id: 'p1', decision: 'allow' }); await office.run((w, id) => w.perch.get(id).agent.finish(), sid);
      same(await office.run((w, id) => [w.answers, w.perch.get(id).busy, w.perch.get(id).agent.lastAnswer], sid), [[{ decision: 'allow' }], false, 'answer to hold the release']);
    });
  }
}

// ---- with a stand-in for the connection: what the other window says, and when, is the test's

/** The commands for the tab in front, and what a shared one has done for it at its office (guestPages.js). */
const COMMANDS = {
  'perch.new': 'new', 'perch.newClaude': 'newClaude', 'perch.newClaudeGateway': 'newClaudeGateway', 'perch.newCodex': 'newCodex', 'perch.sessions': 'sessions',
  'perch.handoff': 'handoff', 'perch.continueInCodex': 'continueInCodex', 'perch.continueInClaude': 'continueInClaude', 'perch.renameTab': 'rename', 'perch.setTopic': 'topic', 'perch.stop': 'stop',
  'perch.voice.toggle': 'voice', 'perch.voice.cancel': 'voiceCancel', 'perch.permissions.open': 'permissions', 'perch.meter.login': 'meterLogin', 'perch.meter.refresh': 'meterRefresh', 'perch.refreshModels': 'refreshModels',
  'perch.secretCheck.offForFolder': 'secretCheckOff', 'perch.secretCheck.onForFolder': 'secretCheckOn',
};
const NOTES = path.join(process.env.HOME, 'notes.md'); fs.writeFileSync(NOTES, 'one\n');   // a file that is there

async function overAStandIn() {
  await check('what opens it asks for, and what comes', null, async () => {
    const a = await alone({ remote: 'ssh-remote+acme' }), { others, tabs, ui } = a, o = a.office();
    // two clicks before its page has come: one tab, and its page is asked for once
    others.open(4711, 's1'); others.open(4711, 's1');
    const [panel] = ui.panels; same([ui.panels.length, panel.reveals, panel.active], [1, 1, true]);
    same([panel.viewType, panel.title, panel.options], ['perch.shared', 'Release notes', { enableScripts: true, retainContextWhenHidden: true }]);
    const { sent } = o, key = a.pageCame(o, 's1', { title: '● Release notes 2' }), { options, html } = panel.webview;
    same(sent, [{ t: 'open', page: null, next: key, chat: 's1', have: null, puts: 0, csp: 'x', base: 'https://vscode-remote%2Bssh-002dremote-002bacme.vscode-resource.vscode-cdn.net', remotes: ['ssh-remote+acme'], seen: { visible: true, active: true } },
      { t: 'seen', page: key, visible: true, active: true }]);   // where it is by then: that has no key before
    same([panel.title, panel.iconPath, html, options], ['● Release notes 2', { path: '/ext/a b/splash.svg', fsPath: '/ext/a b/splash.svg' }, '<p>one</p>',
      { enableScripts: true, localResourceRoots: ['/ext/a b', '/icons'].map((p) => ({ path: p, fsPath: p })) }]);
    // a chat that was just made there has no row yet: its tab goes by its window's name until its page comes. Each
    // chat's key is its own
    others.open(4711, 's9'); same(ui.panels[1].title, 'works (desktop)');
    assert.notStrictEqual(a.pageCame(o, 's9', { title: 'Keys' }), key); same([panel.title, ui.panels[1].title, tabs.all().map((x) => x.sid)], ['● Release notes 2', 'Keys', ['s1', 's9']]);
    // nothing opens on a chat of a window that isn't joined, or whose number is another
    a.office(12, { same: false }); a.logged(); for (const pid of [11, 12]) same(others.open(pid, 's1x'), null);
    same([ui.panels.length, a.logged()], [2, ['window 11: its chats can\'t be opened here', 'window 12: its chats can\'t be opened here']]);
    a.perch.dispose();
  });

  await check('its title and icon', null, async () => {
    const a = await alone(), o = a.office(), { key, page } = a.opens(o), look = (x) => { a.says(o, { t: 'look', page: key, ...x }); return [page.title, page.iconPath]; };
    const file = (p) => ({ path: p, fsPath: p }), icon = { path: '/ext/a b/splash.svg', fsPath: '/ext/a b/splash.svg' };
    same(look({ title: '● Release notes' }), ['● Release notes', icon]); same(look({ icon: { light: '/a.svg', dark: '/b.svg' } }), ['● Release notes', { light: file('/a.svg'), dark: file('/b.svg') }]);
    const [, spin] = look({ icon: { theme: 'loading~spin' } }); assert.ok(spin instanceof a.m.vscode.ThemeIcon); same(spin.id, 'loading~spin');
    same(look({ icon: { file: '/c.svg' } })[1], file('/c.svg')); same(look({ icon: null }), ['● Release notes', undefined]); same(a.logged(), []);
    a.perch.dispose();
  });

  // VS Code asks for the look of each tab and file that it shows, by its address: a page's has the type of its panel
  await check('the colour of its title', null, async () => {
    const a = await alone(), { ui, m, perch } = a, o = a.office(), { page } = a.opens(o), BLUE = { color: 'textLink.foreground', tooltip: 'Remote session' };
    const { panel: mine } = perch.panels.get(perch.addSession('claude', { where: 'editor' }).id); m.commands['perch.permissions.open'](); const switches = ui.panels.at(-1);
    a.says(o, { t: 'ask', id: 'a1', page: a.tabs.get('s1').key, ask: 'page', args: { name: 'permissions' } }); await flush(); const theirs = ui.panels.at(-1);
    same([page, mine, switches, theirs].map((p) => p.viewType), ['perch.shared', 'perch.session', 'perch.permissions', 'perch.sharedPermissions']);
    const at = (type) => ({ scheme: 'webview-panel', path: `webview-panel/webview-${type}-0b5c7c1e-52f6-4c0e-9d55-6f0a7f1f2f0e` });
    const drawn = (uri) => { const all = ui.decorators.map((d) => d.provideFileDecoration(uri)).filter(Boolean); assert.ok(all.every((d) => d.color instanceof m.vscode.ThemeColor)); return all.map((d) => ({ ...d, color: d.color.id })); };
    // blue, with no sign beside it: the other window's chat, and its switches; nothing of this window's own
    same([page, theirs, mine, switches].map((p) => drawn(at(p.viewType))), [[BLUE], [BLUE], [], []]);
    // nor another part's tab, one of a type that only begins so, or a file of such a name
    same([at('agenticWorks.getStarted'), at('perch.sharedOther'), { ...at('perch.shared'), scheme: 'file' }, { scheme: 'file', path: '/w/a.js' }].map(drawn), [[], [], [], []]);
    // it goes with the extension
    for (const x of m.context.subscriptions.splice(0)) x.dispose(); same(ui.decorators, []);
    perch.dispose();
  });

  await check('what comes and does not fit is left', null, async () => {
    const a = await alone(), first = a.office(), { key, page, told } = a.opens(first), { webview } = page, now = () => copy([page.title, page.iconPath, webview.html, webview.options, page.disposed]), was = now();
    a.goes(first); const o = a.office();   // which is asked for the page: whatever it says of that would do something
    const NO_TEXT = [undefined, null, 7, {}, ['a']], NO_ICON = [undefined, 7, 'a.svg', {}, [], { file: 7 }, { file: '' }, { light: '/a.svg' }, { dark: '/a.svg' }, { light: 7, dark: '/a.svg' }, { theme: 7 }];
    const NO_FLAG = [undefined, null, 0, 'yes'], NO_COUNT = [null, -1, 1.5, '1'], NO_POST = [undefined, null, 'x', [], {}, { type: 7 }, { type: '' }, { type: 'frame', gone: true }], page1 = [...NO_TEXT, ''];
    const ODD = {
      page: { ...PAGE, html: '<p>two</p>', title: 'two', icon: null, roots: [], folder: '/w' }, look: { title: 'two', icon: null }, post: { msg: { type: 'tabs' } } };
    const BAD = {
      page: { html: [...NO_TEXT, ''], title: NO_TEXT, icon: NO_ICON, roots: [undefined, null, '/ext', [7], [''], { 0: '/ext', length: 1 }], folder: [...NO_TEXT, ''], page: page1, same: NO_FLAG, stamp: [...NO_TEXT, ''], known: NO_FLAG,
        taken: [undefined, ...NO_COUNT], waits: [undefined, 1, ...NO_COUNT.map((x) => [2, x])], added: [undefined, ...NO_COUNT], missed: [undefined, {}, [null], [{ added: 1, msg: TABS }], ...[undefined, ...NO_COUNT].map((added) => [{ put: 1, added, msg: TABS }]), ...NO_POST.map((msg) => [{ put: 1, added: 1, msg }])] },
      look: { title: NO_TEXT.slice(1), icon: NO_ICON.slice(1), page: page1 }, post: { msg: NO_POST, added: NO_COUNT, put: NO_COUNT, page: page1 }, ended: { page: page1 }, ask: { page: page1 } };
    for (const [t, fields] of Object.entries(BAD)) {
      for (const [k, values] of Object.entries(fields)) {
        for (const v of values) { a.says(o, { t, page: key, ...ODD[t], [k]: v }); same([t, k, v, now(), told()], [t, k, v, was, []]); }
        same(a.logged(), [`window 4711: left "${t}": its ${k} doesn't fit`], 'once, by its field alone');
      }
    }
    a.says(o, { t: 'later', page: key }); same(a.logged(), ['window 4711: left "later": not known here']);
    // whole, each of them is taken: a page only where it was asked for, once the one that is there has had time to say
    // what is in its box
    a.says(o, { t: 'post', page: key, ...ODD.post }); same(told(), [TABS]); a.says(o, { t: 'look', page: key, ...ODD.look }); same(now().slice(0, 2), ['two', null]);
    const k2 = a.pageCame(o, 's1', { ...ODD.page, stamp: 'a2' }); await pause(60); same([webview.html, a.logged()], ['<p>two</p>', []]); a.starts(o); told();
    for (const x of [{ html: '<p>three</p>' }, { same: true, stamp: 'a3' }]) { a.says(o, { ...ODD.page, title: 'three', ...x, page: k2 }); await pause(60); same([page.title, webview.html, told(), a.tabs.get('s1').stamp, a.logged()], ['two', '<p>two</p>', [], 'a2', []]); }
    a.perch.dispose();
  });

  // the sidebar's lists go by the chat in front (note 253)
  await check('the sidebar hears as a chat of another window comes to the front, or goes', null, async () => {
    const a = await alone(), o = a.office(); let sends = 0; a.perch.sendRepos = () => { sends++; };
    const { page } = a.opens(o); await pause(20); assert.ok(sends > 0, 'as it opens in front');
    sends = 0; page.show(true, false); assert.ok(sends > 0, 'as another comes to the front');
    sends = 0; page.dispose(); assert.ok(sends > 0, 'as it is closed');
    a.perch.dispose();
  });

  await check('what comes for no tab of that window', null, async () => {
    const a = await alone(), o = a.office(), other = a.office(12), { key, page, sent, told } = a.opens(o), was = [page.title, page.webview.html];
    // of another window, of one whose tab was closed, and of none at all: nothing is shown, and nothing said of it
    const { key: closed, page: gone } = a.opens(o, 's2'); gone.dispose(); o.sent.length = 0;
    for (const [from, k] of [[other, key], [o, closed], [o, 'none']]) {
      from.sent.length = 0;
      for (const msg of [{ ...PAGE, html: '<p>two</p>', title: 'two' }, { t: 'look', title: 'two' }, { t: 'post', msg: { type: 'tabs' } }, { t: 'ended' }]) a.says(from, { ...msg, page: k });
      // but an ask is answered, as if it had been dismissed; and a page that no tab has is to be let go of there
      a.says(from, { t: 'ask', id: 'a1', page: k, ask: 'message', args: { level: 'info', text: 'done' } }); await flush();
      same([from.sent, a.ui.infos, a.logged()], [[{ t: 'close', page: k }, { t: 'answer', id: 'a1' }], [], []]);
    }
    same([[page.title, page.webview.html], told()], [was, []]); sent(); page.fire({ type: 'stop', sid: 's1' }); same(sent().length, 1, 'it goes on');
    a.perch.dispose();
  });

  await check('what the office asks opens here', null, async () => {
    const a = await alone(), o = a.office(), { key, sent } = a.opens(o), ask = async (name, args, id = 'a1') => { a.says(o, { t: 'ask', id, page: key, ask: name, args }); await flush(); return sent(); };
    a.ui.answers.push('Allow'); same(await ask('message', { level: 'warn', text: 'Allow it?', buttons: ['Allow'] }), [{ t: 'answer', id: 'a1', value: 'Allow' }]); same(a.ui.warnings, ['Allow it?']);
    same([await ask('copy', { text: 'make' }), a.ui.copied], [[{ t: 'answer', id: 'a1', value: undefined }], ['make']]);
    // what doesn't fit is left, with a line that names this window; what isn't known here is answered so
    same([await ask('message', { level: 'loud', text: 'x' }), a.logged()], [[{ t: 'answer', id: 'a1' }], ['window 4711: left an ask, "message": its level doesn\'t fit']]);
    same(await ask('later', {}), [{ t: 'answer', id: 'a1', unknown: true }]);
    a.says(o, { t: 'ask', page: key, ask: 'copy', args: { text: 'x' } }); await flush(); same([sent(), a.ui.copied, a.logged()], [[], ['make'], ['window 4711: left "ask": its id doesn\'t fit']]);
    // a chat to show is one of the window that asks, unless it says whose: its own, for this one. The tab that was in
    // front says that it isn't any more
    same((await ask('showChat', { sid: 's2', fill: 'and this' })).map((x) => [x.t, x.chat || x.active]), [['open', 's2'], ['seen', false], ['answer', undefined]]); same(a.ui.panels.map((p) => p.title), ['Release notes', 'Fix the login page']);
    const mine = a.perch.addSession('claude', { name: 'Tidy the tests', location: 'sidebar' }), third = a.office(12);
    await ask('showChat', { pid: 12, sid: 's7' }); same(third.sent.map((x) => [x.t, x.chat]), [['open', 's7']]);
    a.perch.addSession('claude', { location: 'sidebar' }); same(await ask('showChat', { pid: process.pid, sid: mine.id, fill: 'and that' }), [{ t: 'answer', id: 'a1', value: undefined }]);
    same([a.ui.panels.length, a.perch.activeId, mine.prefill, a.logged()], [3, mine.id, 'and that', []]);
    a.perch.dispose();
  });

  // the permission switches of another window (note 710): it asks for them here, as for any page of this window's that
  // a click in one of its pages opens. What opens is its own, though, and no page of a chat
  await check("another window's permission switches", null, async () => {
    const a = await alone({ remote: 'ssh-remote+acme' }), o = a.office(), third = a.office(12, { window: 'api', list: [] }), { ui } = a, OF = 'perch.sharedPermissions', file = (p) => ({ path: p, fsPath: p });
    a.others.open(4711, 's1'); const { csp, base } = o.asked.get('s1'), key = a.pageCame(o, 's1'), { panel: chat } = a.tabs.get('s1'), { key: key3 } = a.opens(third, 's7');
    // (a chat's tab says besides that it isn't in front any more)
    const asks = async (from, page, args) => { from.sent.length = 0; a.says(from, { t: 'ask', id: 'a1', page, ask: 'page', args: { name: 'permissions', ...args } }); await flush(); const [open, ...rest] = from.sent.splice(0).filter((m) => m.t !== 'seen'); same(rest, [{ t: 'answer', id: 'a1', value: undefined }]); return open; };
    const all = () => ui.panels.filter((p) => p.viewType === OF && !p.disposed), sent = () => o.sent.splice(0), page = (x) => ({ t: 'page', permissions: true, html: '<p>on</p>', title: 'Permissions, works (desktop)', roots: ['/ext/a b'], ...x });
    // it opens where a file would, beside the chats, in front, and with the chat that he was in
    ui.groups = [group(1, FILE('/w/a.js')), group(2, SHARED('Release notes'))]; chat.show(true, true); const open = await asks(o, key, { chat: 's1' }), [tab] = all(), { next } = open;
    same(open, { t: 'open', permissions: true, page: null, next, chat: 's1', csp, base }); same([all().length, tab.title, tab.viewColumn, tab.active, tab.options], [1, 'Permissions, works (desktop)', 1, true, { enableScripts: true, retainContextWhenHidden: true }]);
    // its page is that window's, and its title as that window says it now; the two talk over the connection as a chat's
    // page and its window do
    a.says(o, page({ page: next, title: 'Permissions, app (desktop)' })); same([tab.title, tab.webview.html, tab.webview.options], ['Permissions, app (desktop)', '<p>on</p>', { enableScripts: true, localResourceRoots: [file('/ext/a b')] }]);
    const click = { type: 'set', row: 'web', value: false }; sent(); third.sent.length = 0; for (const msg of [{ type: 'ready' }, click]) { tab.fire(msg); same([sent(), third.sent], [[{ t: 'say', page: next, msg }], []]); }
    a.says(o, { t: 'post', page: next, msg: { type: 'html', html: 'off' } }); same(tab.got.splice(0), [{ type: 'html', html: 'off' }]);
    a.says(o, { t: 'ask', id: 'a2', page: next, ask: 'message', args: { level: 'info', text: 'Not here.' } }); await flush(); same([ui.infos.splice(0), sent()], [['Not here.'], [{ t: 'answer', id: 'a2', value: undefined }]]);
    // one for each window: from another chat of that one, or from one with no switches, it is this tab, in front again.
    // It is no chat's: the command for the tab in front is this window's own then
    for (const [i, x] of [{ chat: 's2' }, {}].entries()) { chat.show(true, true); same([await asks(o, key, x), all().length, tab.reveals, tab.active], [{ ...open, chat: x.chat || null }, 1, i + 1, true]); }
    a.m.commands['perch.permissions.open'](); same([sent(), ui.panels.at(-1).viewType, a.tabs.all().map((t) => t.sid)], [[], 'perch.permissions', ['s1', 's7']]); ui.panels.at(-1).dispose();
    const other = await asks(third, key3, { chat: 's7' }), [, tab3] = all(); assert.notStrictEqual(other.next, next); same([all().length, tab3.title, tab.webview.html], [2, 'Permissions, api (desktop)', '<p>on</p>']);
    // what doesn't fit is left; and so is what another window says of it, or what is for a page of a chat's
    a.says(third, page({ page: other.next })); third.sent.length = 0; a.logged(); const now = () => [tab, tab3].map((t) => [t.title, t.webview.html, t.disposed, ...t.got]), was = now(), NO_TEXT = [undefined, null, 7, {}, ''];
    for (const [msg, fields] of [[page({ html: 'SECRET' }), { html: NO_TEXT, title: NO_TEXT.slice(0, -1), roots: [undefined, null, 'SECRET', [7], ['']] }], [{ t: 'post' }, { msg: [undefined, null, 'SECRET', {}, { type: 7 }, { type: 'frame', gone: true }] }], [{ t: 'ask', ask: 'copy', args: { text: 'SECRET' } }, { id: NO_TEXT }]]) {
      for (const [k, values] of Object.entries(fields)) { for (const v of values) { a.says(o, { ...msg, page: next, [k]: v }); same([now(), sent()], [was, []]); } same(a.logged(), [`window 4711: left "${msg.t}": its ${k} doesn't fit`]); }
    }
    for (const t of ['look', 'ended']) a.says(o, { t, page: next, title: 'x' }); a.says(o, page({ page: next, html: undefined, permissions: undefined })); a.says(third, page({ page: next, html: 'x' })); a.says(third, { t: 'post', page: next, msg: { type: 'html', html: 'x' } });
    same([now(), sent(), third.sent, a.logged()], [was, [], [], ['window 4711: left "look": not known here', 'window 4711: left "ended": not known here']]);
    // the mark of such a page is `true` alone: with another it is a chat's, and lacks what that has. On anything else
    // it is no fault
    a.says(o, page({ page: 'k9', permissions: 1 })); same([now(), sent(), a.logged()], [was, [], ['window 4711: left "page": its same doesn\'t fit']]);
    chat.got.length = 0; a.says(o, { t: 'post', page: key, permissions: true, msg: { type: 'tabs' } }); same([now(), chat.got.splice(0), a.logged()], [was, [{ type: 'tabs' }], []]);
    // closed, that window is told; and what was on its way comes to nothing. Opened again it is another tab, with
    // another page; closed before that has come, it is told so all the same
    tab.dispose(); same([sent(), all()], [[{ t: 'close', page: next }], [tab3]]); const after = () => { for (const x of [page(), { t: 'post', msg: { type: 'html', html: 'x' } }]) a.says(o, { ...x, page: next }); return [sent(), a.logged(), all().length]; }; same(after(), [[], [], 1]);
    const again = await asks(o, key, { chat: 's1' }); assert.notStrictEqual(again.next, next); all()[1].dispose(); same(sent(), [{ t: 'close', page: again.next }]); a.says(o, page({ page: again.next })); same([sent(), a.logged(), all()], [[], [], [tab3]]);
    // it goes with its window's connection, also with one that breaks for a moment: what it showed may be true no more.
    // VS Code brings none back after a restart, as this window has nothing to give it a page by
    await asks(o, key, { chat: 's1' }); const [, last] = all(); a.goes(o); same([last.disposed, chat.disposed, all()], [true, false, [tab3]]); a.goes(o, { dead: true }); same(all(), [tab3]);
    a.m.changeConfig({ 'otherWindows.enabled': false }); same([all(), ui.panels.filter((p) => p.disposed).length], [[], 5]); assert.ok(ui.serializers['perch.shared'] && !(OF in ui.serializers));
    a.perch.dispose();
  });

  await check('what its page says', null, async () => {
    const a = await alone(), o = a.office(), { key, page, sent, told } = a.opens(o);
    const say = (msg) => { page.fire(msg); return sent(); }, passed = (msg) => [{ t: 'say', page: key, msg }];
    // as it says it; a message to the agent has a word of this window's at once, and with it goes what is in front here
    for (const msg of [{ type: 'ready' }, { type: 'stop', sid: 's1' }, { type: 'setMode', sid: 's1', value: 'plan' }]) same(say(msg), passed(msg));
    same(told(), []); const send = { type: 'send', sid: 's1', text: 'one', n: 3, wantsFront: true };
    a.ui.editor = { document: { uri: { scheme: 'file', fsPath: '/work/app/src/web.js' }, languageId: 'javascript', getText: () => '' } };
    const front = { block: '\n\n<ide_context>\nActive file: src/web.js (javascript)\n</ide_context>', tag: 'web.js', what: 'file src/web.js', file: '/work/app/src/web.js' };
    same([say(send), told()], [[{ ...passed(send)[0], front }], [{ type: 'frame', got: 3 }]]);
    a.ui.editor = undefined; same(say(send), [{ ...passed(send)[0], front: null }]); same(told(), [{ type: 'frame', got: 3 }]);
    // the words between it and this window go no further, and none of the office's comes in as one
    same([say({ type: 'frame', did: 'openHere' }), told()], [[], []]);
    a.perch.dispose();
  });

  await check('whether it is in view, and in front', null, async () => {
    const a = await alone({ config: { newTabs: 'sidebar' } }), o = a.office(), { key, page, sent } = a.opens(o), seen = (visible, active) => { page.show(visible, active); return sent(); };
    for (const [visible, active] of [[true, false], [false, false], [true, true]]) same(seen(visible, active), [{ t: 'seen', page: key, visible, active }]);
    // its page has VS Code's focus late, and is out of sight by then, a new chat of this window in front, as an own one's
    // can be (host.test.js): a matter of this window alone. Of an own one and this, the one that said so last counts, and
    // nothing else a page says
    let now = Date.now(); const HAS = { focused: 1 }, BACK = 'workbench.action.focusActiveEditorGroup'; a.perch.now = () => now;
    const [own, next] = [1, 2].map(() => a.perch.panels.get(a.perch.addSession('claude', { location: 'editor' }).id).panel); own.show(false, false); await flush(); sent();
    const asked = async (says, ...pages) => { a.ui.executedWith.length = 0; for (const p of pages) p.fire({ type: 'frame', ...says }); await pause(130); return [a.ui.executedWith.map(([id]) => id), sent()]; };
    seen(true, false); same(await asked(HAS, page), [[], []]); same(await asked(HAS, own), [[BACK], []]); same(await asked(HAS, own, page), [[], []]);
    seen(false, false); same(await asked({ here: true }, page), [[], []]); same(await asked(HAS, page), [[BACK], []]); same(await asked(HAS, page, own), [[BACK], []]);
    // or this one is in front, and an own one's page has it late: he is taken to be in this for a second after its page
    // is there, as in an own one, and for one after that has VS Code's focus
    next.show(false, false); a.others.open(4711, 's1'); sent(); same(await asked(HAS, own), [[BACK], []]);
    for (const says of [{ type: 'ready' }, { type: 'frame', ...HAS }]) { page.fire(says); sent(); now += 999; same(await asked(HAS, own), [[BACK], []]); now += 1; same(await asked(HAS, own), [[], []]); }
    a.perch.dispose();
  });

  await check("the sidebar's lists go by it (note 253)", null, async () => {
    // they are of the folder of this window's chat that was used last, but of this window's own while another's is in
    // front: also where a file was in front before it, or is after it, of which nothing else here hears
    const a = await alone(), o = a.office(), { perch, m } = a, v = fakeView(), there = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-st-dir-'));
    m.registered['perch.main'].resolveWebviewView(v.view); v.fire({ type: 'ready' });
    /** The folder that they were read for last, once no call to read them is on its way. */
    const last = () => m.box.explorerLists?.at(-1)[1].dir, readFor = async (dir, when) => { await until(() => last() === dir && !perch.reposSoon); same([when, last()], [when, dir]); };
    const own = perch.addSession('claude', { dir: there }); await readFor(there, 'its own chat');
    perch.panels.get(own.id).panel.show(true, false); await readFor(there, 'a file in front of that');
    const { page } = a.opens(o); await readFor(process.cwd(), 'opened');
    page.show(true, false); await readFor(there, 'a file in front of it');
    page.show(true, true); await readFor(process.cwd(), 'in front again');
    page.dispose(); await readFor(there, 'closed');
    perch.dispose();
  });

  await check('its group is locked as an own one is', null, async () => {
    const a = await alone(), o = a.office(), locks = () => a.ui.executedWith.splice(0).filter(([id]) => id === 'workbench.action.lockEditorGroup').length;
    a.ui.group = () => group(2, ...a.ui.panels.filter((p) => !p.disposed).map((p) => SHARED(p.title)).reverse());
    // the last one made is in front. As it is made, once VS Code has put it in its group, and each time it comes there
    a.others.open(4711, 's1'); same(locks(), 0); await flush(); same(locks(), 1); const { panel } = a.tabs.get('s1'); panel.show(true, false); same(locks(), 0); panel.show(true, true); same(locks(), 1);
    // closed in the same step, or no longer in front, it locks nothing
    a.others.open(4711, 's2'); a.tabs.get('s2').panel.dispose(); await flush(); same(locks(), 0);
    a.others.open(4711, 's2'); a.tabs.get('s2').panel.show(true, false); await flush(); same(locks(), 0); same(o.sent.filter((x) => x.t === 'open').length, 3);
    a.perch.dispose();
  });

  // its page asks whether the focus it has is his, as an own one's does (stay.test.js, host.test.js): this window tells
  // it so, not its chat's, while he hasn't left the tab
  await check('whether the focus of its page is his', null, async () => {
    const asks = (page, n) => { page.got.length = 0; page.fire({ type: 'frame', focused: n }); return page.got.splice(0); }, YES = (n) => [{ type: 'frame', inFront: n }];
    const a = await alone(), { page, sent } = a.opens(a.office());
    same(asks(page, 1), YES(1)); page.show(true, false); same(asks(page, 2), []); page.show(true, true); same(asks(page, 3), [], 'in front again, as VS Code can put it by itself');
    a.others.open(4711, 's1'); same(asks(page, 4), YES(4), 'shown to him again');
    // it says when it is without the focus since he left, as an own one's does; or that he has clicked in it
    const leaves = () => { page.lefts.length = 0; page.show(true, false); return [...page.lefts]; }, says = (x) => { page.fire({ type: 'frame', ...x }); same(sent(), [], 'no matter of its chat\'s window'); }; sent();
    same(leaves(), [2]); sent(); says({ away: 2 }); page.show(true, true); same(asks(page, 5), YES(5), 'he has come back to it');
    same(leaves(), [3]); page.show(true, true); same(asks(page, 6), []); sent(); says({ clicked: true }); same([asks(page, 7), a.logged()], [YES(7), []]);
    a.perch.dispose();
    // a page can come in front of it by itself for a moment (stay.test.js): from there he has gone on once a file is
    {
      const b = await alone(), at = Date.now(), front = (input) => { b.ui.group = () => ({ activeTab: { input } }); b.m.tabsChanged(); }; b.perch.now = () => at;
      const { page: p } = b.opens(b.office()); front({ viewType: 'mainThreadWebview-agenticWorks.getStarted' }); p.show(true, false); same(asks(p, 1), YES(1));
      front({ uri: {} }); same(asks(p, 2), []); b.perch.dispose();
    }
    // one from before this window started is his once he comes to it: VS Code brings it back in front, or behind what he
    // is in; or has lost it, and this window makes it there, of which VS Code says at first that it is in front
    const state = { 'perch.sharedTabs.v1': [{ sid: 's1', title: 'Release notes', kind: 'claude', conversation: 'sess-1', blank: false, folder: '', window: 'works', how: 'desktop', pid: 4711 }] }, brings = (b, x) => b.m.restorePanel('s1', 'Release notes', 'perch.shared', x);
    const makes = (b) => { b.restored(); return b.ui.panels[0]; };
    for (const [how, waits, back, his] of [['in front', ['Release notes'], (b) => brings(b, { active: true }), true], ['behind', ['Release notes'], brings, false], ['lost', [], makes, false]]) {
      const b = await alone({ state: copy(state), waits }), p = back(b);
      same([how, asks(p, 1)], [how, his ? YES(1) : []]); await flush(); p.show(true, true); same([how, asks(p, 2)], [how, YES(2)]); b.perch.dispose();
    }
  });

  await check('where it opens', null, async () => {
    const a = await alone(), o = a.office(), at = (sid) => a.tabs.get(sid).panel.viewColumn; a.ui.groups = [];
    const { ViewColumn } = a.m.vscode; same(a.perch.column(), ViewColumn.Beside);
    // beside the shared ones where this window has no tab of its own; one of these opens there too
    a.others.open(4711, 's1', { column: 3 }); same(at('s1'), 3); a.others.open(4711, 's2'); same(at('s2'), 3); same(a.perch.column(), 3);
    const own = a.perch.addSession('claude', { name: 'Release notes', column: 5 }); a.perch.panels.get(own.id).panel.viewColumn = 5;
    a.others.open(4711, 's3'); same([at('s3'), a.perch.column()], [5, 5], 'beside its own else');
    same(o.sent.filter((x) => x.t === 'open').length, 3); a.perch.dispose();
  });

  await check('the box gets the keyboard, and what is put in it from here', null, async () => {
    const a = await alone(), o = a.office(), CARET = { type: 'frame', caret: true }, adds = () => o.sent.splice(0).filter((x) => x.t === 'add');
    const shows = () => { a.says(o, { t: 'post', page: key, msg: TABS }); return panel.got.splice(0); };
    // before its page is there, which only its own `ready` says, both wait for that; nor does anything go on till then
    a.others.open(4711, 's1', { fill: 'and this' }); a.others.open(4711, 's1', { fill: 'and that' }); const { panel } = a.tabs.get('s1'), key = a.pageCame(o, 's1');
    o.sent.length = 0; same(panel.got, []); panel.fire({ type: 'send', sid: 's1', text: 'one', n: 1 });
    same([panel.got.splice(0), o.sent], [[{ type: 'frame', got: 1 }], []]); panel.fire({ type: 'ready' });
    same(o.sent.slice(-3), [{ t: 'say', page: key, msg: { type: 'ready' } }, { t: 'add', page: key, n: 1, text: 'and this', how: 'fill' }, { t: 'add', page: key, n: 2, text: 'and that', how: 'fill' }]); o.sent.length = 0;
    // the keyboard goes there once its window shows the chat in the page, which has no box before
    same([shows(), shows()], [[TABS, CARET], [TABS]]);
    // once each: its script can start anew, as when VS Code moves its tab. It has no box then, till the chat is there
    panel.fire({ type: 'ready' }); same([shows(), adds()], [[TABS], []]); panel.fire({ type: 'ready' }); a.others.open(4711, 's1'); same([shows(), adds()], [[TABS, CARET], []]);
    a.others.open(4711, 's1', { fill: 'now' }); same([panel.got.splice(0), adds()], [[CARET], [{ t: 'add', page: key, n: 3, text: 'now', how: 'fill' }]]);
    a.others.open(4711, 's1'); same([panel.got.splice(0), adds()], [[CARET], []]);
    // not taken from where he has gone on to by then, a file say; and there again as it is shown to him again
    panel.fire({ type: 'ready' }); a.others.open(4711, 's1'); panel.show(true, false); same([shows(), adds()], [[TABS], []]); panel.show(true, true); same([shows(), adds()], [[TABS], []]);
    a.others.open(4711, 's1'); same([panel.got.splice(0), adds()], [[CARET], []]);
    // nor is it lost where the chat is in the page before VS Code has said that the tab is in front
    panel.fire({ type: 'ready' }); panel.show(true, false); panel.reveal = () => {}; a.others.open(4711, 's1'); same([shows(), adds()], [[TABS, CARET], []]);
    a.perch.dispose();
  });

  // its connection may break before the office has it, or before the page has what shows it: so it is kept here, by its
  // number, till the office says, with that, that it has it. Words are shown by words, and files by their list: one
  // says nothing of the other, which may be on its way still
  await check('what is put in the box is kept until the page has it', null, async () => {
    const a = await alone(), o = a.office(), { key, told } = a.opens(o), kept = () => a.tabs.get('s1').adds.map((x) => x.n), post = (msg, added) => { a.says(o, { t: 'post', page: key, msg, added }); return kept(); };
    for (const x of ['one', 'two']) { a.others.open(4711, 's1', { fill: x }); a.tabs.add([`/work/${x}.md`]); } told(); same(kept(), [1, 2, 3, 4]);
    const said = WORDS('two'); same([[said], [TABS], [TABS, 3], [said, 3], [said, 2], [said, 4], [TABS, 2], [TABS, 4]].map((x) => post(...x)), [[1, 2, 3, 4], [1, 2, 3, 4], [1, 3, 4], [4], [4], [4], [4], []]);
    same(told().length, 8); a.others.open(4711, 's1', { fill: 'three' }); same(kept(), [5]);
    a.perch.dispose();
  });

  // where nothing reaches the chat, its tab stays, and so does its page; what that says of it is windowGoes.test.js's
  for (const [how, ends, why, says] of [
    ['its window goes', (a, o) => a.goes(o), "works (desktop) isn't connected just now.", false],
    ['the chat is closed there', (a, o, key) => a.says(o, { t: 'ended', page: key }), 'This chat was closed in works (desktop).', true],
    ['this is switched off here', (a) => a.m.changeConfig({ 'otherWindows.enabled': false }), "This window doesn't show other windows' chats now: agents.otherWindows.enabled is off here.", true],
  ]) {
    await check(`${how}`, null, async () => {
      const a = await alone({ remote: 'ssh-remote+acme' }), o = a.office(), third = a.office(12, { list: [] }), { key, page, sent, told } = a.opens(o), other = a.opens(o, 's2'), its = a.opens(third, 's3'); other.sent(); ends(a, o, key);
      same([page.disposed, page.title, page.webview.html, told().map((x) => x.strip.text), a.tabs.get('s1').key], [false, 'Release notes', '<p>one</p>', says ? [why] : [], key]);
      // a message is with this window all the same: the page keeps it. Nothing else goes anywhere, nor is anything said
      page.fire({ type: 'send', sid: 's1', text: 'one', n: 4, wantsFront: true }); same([told(), sent()], [[{ type: 'frame', got: 4 }], []]);
      for (const msg of [{ type: 'stop', sid: 's1' }, { type: 'frame', did: 'x' }]) page.fire(msg);
      page.show(false, false); page.show(true, true); same([told(), sent(), a.ui.infos], [[], [], []]);
      // a file that is dropped on it is kept for its box; one to pick, only the chat's window could ask for
      page.fire({ type: 'drop', sid: 's1', uris: ['file:///work/a%20b.js', 'https://acme.example/b.js', 'vscode-remote://ssh-remote%2Bacme/work/c.js'] });
      same([sent(), a.tabs.get('s1').adds], [[], [{ n: 1, files: ['/work/a b.js', '/work/c.js'] }]]);
      page.fire({ type: 'attach', sid: 's1' }); same([sent(), a.ui.infos], [[], [why]]);
      // a click on it shows it; closed, there is nobody to tell
      a.others.open(4711, 's1'); same([page.reveals, a.ui.panels.length, sent().filter((x) => x.t === 'open')], [1, 3, []]);
      page.dispose(); same([sent(), a.tabs.get('s1'), a.logged().filter((l) => !l.startsWith('window 4711: its chats'))], [[], undefined, []]);
      // a window that goes takes all its tabs with it, a chat that is closed its own alone; a third window's goes on
      const goesOn = (t, id) => { t.page.fire({ type: 'stop', sid: id }); return t.sent().length === 1; };
      same([goesOn(other, 's2'), goesOn(its, 's3')], [how === 'the chat is closed there', how !== 'this is switched off here']);
      a.perch.dispose();
    });
  }

  await check('closed here', null, async () => {
    const a = await alone(), o = a.office(), { key, page, sent } = a.opens(o), other = a.opens(o, 's2');
    page.dispose(); same([sent(), a.tabs.get('s1'), a.tabs.all().map((x) => x.sid)], [[{ t: 'close', page: key }], undefined, ['s2']]);
    // opened again it is another tab, with another page
    a.others.open(4711, 's1'); assert.notStrictEqual(a.tabs.get('s1').key, key); same([a.ui.panels.length, a.ui.panels[2].disposed], [3, false]);
    // the part switched off while the window stays open: its tabs go, as the window's own do
    a.perch.addSession('claude', { name: 'Tidy the tests' }); a.perch.switchingOff = true; a.perch.dispose();
    same([a.ui.panels.map((p) => p.disposed), other.page.disposed], [[true, true, true, true], true]);
  });

  // whatever is run with a shared tab in front, this window's own chats are left alone: one in the side bar, at work,
  // which these commands go by where no own tab is in front; and one in an editor, behind
  await check('a command with a shared tab in front', null, async () => {
    const a = await alone(), o = a.office(), { perch, ui } = a, side = perch.addSession('claude', { name: 'Tidy the tests', location: 'sidebar' }), behind = perch.addSession('codex', { name: 'Fix the login page' });
    side.send('hold on'); await flush();
    const { key, page, sent, told } = a.opens(o), run = (id, ...args) => a.m.commands[id](...args);
    const now = () => copy([perch.sessions.map((s) => [s.toState(), s.history, s.agent?.interrupted]), perch.activeId, ui.panels.map((p) => [p.title, p.disposed, p.active]), ui.contexts.length, a.m.box.fetches, a.m.loads]), was = now();
    const shown = () => ['infos', 'warnings', 'errors', 'asked', 'quickPicks', 'lists', 'terminals', 'configUpdates'].flatMap((k) => ui[k].splice(0));
    // each goes to its office, for the page in front, as the palette runs it and as the title bar does, with the tab's
    // address; nothing comes of it here
    for (const [id, name] of Object.entries(COMMANDS)) {
      for (const args of [[], [{ scheme: 'webview-panel', path: 'webview-panel/webview-perch.shared-1' }, { groupId: 7 }]]) {
        await run(id, ...args); await flush();
        same([id, sent(), told(), shown(), now()], [id, [{ t: 'do', page: key, run: name, args: {} }], [], [], was]);
      }
    }
    // it can't move, and nothing else does
    for (const id of ['perch.moveToEditor', 'perch.moveToSidebar', 'perch.moveAllToEditor', 'perch.moveAllToSidebar']) { await run(id); same([id, sent(), told(), shown(), now()], [id, [], [], [], was]); }
    // with nothing to reach its chat by, one line says so, whichever command it is
    const away = async (why) => { for (const id of Object.keys(COMMANDS)) { await run(id); await flush(); same([id, sent(), told(), shown(), now()], [id, [], [], [why], was]); } };
    const { send } = o; o.send = () => false; await away("works (desktop) isn't connected just now."); o.send = send;   // just before its end is told
    a.goes(o); await away("works (desktop) isn't connected just now.");
    // Close closes it alone, that one too
    await run('perch.closeTab'); same([page.disposed, a.tabs.all(), perch.sessions.length, side.agent.interrupted, sent(), shown()], [true, [], 2, 0, [], []]);
    const o2 = a.office(4712), t2 = a.opens(o2); a.says(o2, { t: 'ended', page: t2.key });
    await run('perch.stop'); same([t2.sent(), shown()], [[], ['This chat was closed in works (desktop).']]);
    a.perch.dispose();
  });

  await check('a command with no shared tab in front', null, async () => {
    const a = await alone(), o = a.office(), { perch } = a, s = perch.addSession('claude', { name: 'Tidy the tests' }), own = a.ui.panels[0];
    const { page, sent } = a.opens(o), did = [], stands = (x, ...names) => { for (const k of names) x[k] = (...args) => { did.push([k, ...args]); }; };
    stands(perch, 'pickNew', 'addSession', 'showSessions', 'handoff', 'continueIn', 'renameTab', 'setTopic', 'meterLogin', 'loadCatalogs', 'secretFolder', 'move', 'moveAll', 'closeSession');
    stands(s, 'interrupt'); stands(perch.voice, 'start', 'cancel'); stands(perch.permissionsTab, 'open'); stands(perch.meter, 'poll');
    const HERE = {
      'perch.new': ['pickNew'], 'perch.newClaude': ['addSession', 'claude', {}], 'perch.newClaudeGateway': ['addSession', 'claude', { gateway: true }], 'perch.newCodex': ['addSession', 'codex', {}], 'perch.sessions': ['showSessions'],
      'perch.handoff': ['handoff'], 'perch.continueInCodex': ['continueIn', 'codex'], 'perch.continueInClaude': ['continueIn', 'claude'], 'perch.renameTab': ['renameTab'], 'perch.setTopic': ['setTopic'], 'perch.stop': ['interrupt'],
      'perch.voice.toggle': ['start', s.id], 'perch.voice.cancel': ['cancel'], 'perch.permissions.open': ['open', undefined], 'perch.meter.login': ['meterLogin', s], 'perch.meter.refresh': ['poll'], 'perch.refreshModels': ['loadCatalogs', true],
      'perch.secretCheck.offForFolder': ['secretFolder', false], 'perch.secretCheck.onForFolder': ['secretFolder', true],
    };
    same(Object.keys(HERE), Object.keys(COMMANDS));
    const MOVES = { 'perch.moveToEditor': ['move', s.id, 'editor'], 'perch.moveToSidebar': ['move', s.id, 'sidebar'], 'perch.moveAllToEditor': ['moveAll', 'editor'], 'perch.moveAllToSidebar': ['moveAll', 'sidebar'], 'perch.closeTab': ['closeSession', s.id] };
    // an own tab in front; or a file, with the shared tab in view beside it
    for (const shows of [() => own.show(true, true), () => { own.show(true, false); page.show(true, false); perch.activeId = s.id; }]) {
      shows(); await flush(); sent();
      for (const [id, does] of Object.entries({ ...HERE, ...MOVES })) { await a.m.commands[id]({ scheme: 'webview-panel' }); same([id, did.splice(0), sent()], [id, [does], []]); }
    }
    // with the shared one in front no move is tried; and these are this window's all the same: whatever a page or a
    // list of its own asks for as its own, a tab with words for its box, the Permissions of a chat of its own, and what
    // Get started and the side bar's own button do
    page.show(true, true); sent(); for (const id of Object.keys(MOVES).slice(0, 4)) { await a.m.commands[id](); same([id, did.splice(0), sent()], [id, [], []]); }
    stands(perch, 'openFirstTab');
    for (const [id, arg, does] of [...Object.entries(HERE).map(([id1, does1]) => [id1, { own: true }, does1]), ['perch.newClaude', { fill: 'Hello' }, ['addSession', 'claude', { fill: 'Hello' }]], ['perch.newCodex', { fill: 'Hello' }, ['addSession', 'codex', { fill: 'Hello' }]],
      ['perch.permissions.open', s.id, ['open', s.id]], ['perch.openFirstTab', { fill: 'Hello' }, ['openFirstTab', { fill: 'Hello' }]], ['perch.newInSidebar', undefined, ['pickNew']]]) {
      await a.m.commands[id](arg); same([id, did.splice(0), sent()], [id, [does], []]);
    }
    const count = a.m.commands['perch.sessionCount'](); await pause(60);   // it waits for the tabs that VS Code brings back
    same([await count, sent()], [1, []]);
    a.perch.dispose();
  });

  await check("a button in a page of this window's own", null, async () => {
    const a = await alone(), o = a.office(), { perch, ui } = a, { commands } = a.m, did = [], { page, sent } = a.opens(o);
    perch.addSession = (...args) => { did.push(args); };
    // the form stands beside the shared tab. VS Code hears of a page's focus up to a quarter of a second after the
    // click in it (its webview's pre/index.html): as the button's message comes, the shared tab is in front still
    const press = async (opens, type, runs) => {
      ui.commandAnswers = runs; commands[opens](); const form = ui.panels.at(-1); same(form.viewType, type);
      page.show(true, true); sent(); form.fire({ type: 'newTab' }); await flush(); return [did.splice(0), sent()];
    };
    same(await press('perch.setUpGateway', 'perch.gatewaySetup', { 'perch.newClaudeGateway': commands['perch.newClaudeGateway'] }), [[['claude', { gateway: true }]], []]);
    // by way of Agentic Works, which passes it on; and with Agents alone
    const missing = () => { throw new Error('no such command'); };
    for (const runs of [{ 'agenticWorks.newClaudeTab': commands['perch.newClaude'] }, { 'agenticWorks.newClaudeTab': missing, 'perch.newClaude': commands['perch.newClaude'] }]) same(await press('perch.connectClaude', 'perch.connectClaude', runs), [[['claude', {}]], []]);
    perch.dispose();
  });

  await check("Rename… in a tab's own menu", null, async () => {
    const a = await alone(), o = a.office(), { perch, ui } = a, own = perch.addSession('claude', { name: 'Release notes' }), { panel: mine } = perch.panels.get(own.id); mine.viewColumn = 1;
    a.opens(o, 's2', { title: 'Fix the login page' }); const { key, page, sent } = a.opens(o), front = (t) => Object.assign(t, { isActive: true }), click = (editorIndex) => a.m.commands['perch.renameClickedTab']({ scheme: 'webview-panel', path: 'webview-panel/webview-perch.shared-1' }, { groupId: 7, editorIndex });
    const asked = [{ t: 'do', page: key, run: 'rename', args: {} }], shown = () => [ui.asked.splice(0).map((x) => x.value), ui.quickPicks.splice(0).map((x) => x.items.map((i) => [i.label, i.description])), ui.infos.splice(0)];
    // there it is the one tab: its office asks for its name, whatever is in front; the own chat of its name is left
    ui.groups = [group(1, front(OWN('Release notes'))), group(2, FILE('/w/a.js'), SHARED('Release notes'))]; page.viewColumn = 2; page.show(false, false); await flush(); sent();
    await click(1); same([sent(), shown(), own.title], [asked, [[], [], []], 'Release notes']);
    // its mark is no part of its name; and in front is told from behind, one group from another
    a.says(o, { t: 'look', page: key, title: '● Release notes' }); ui.groups[1].tabs[1].label = '● Release notes'; await click(1); same(sent(), asked);
    const none = async (what) => { ui.warnings.length = 0; await click(1); same([what, sent(), shown(), ui.warnings.length], [what, [], [[], [], []], 1]); };
    page.viewColumn = 3; await none('in another group'); page.viewColumn = 2; page.show(true, false); sent(); await none('behind there, and it is in view'); page.show(false, false); sent();
    ui.groups[1].tabs[1].label = 'Fix the login page'; await none('of another name');
    // one of each in one group, both behind: the place tells which it is
    ui.groups = [group(2, front(FILE('/w/a.js')), SHARED('● Release notes'), OWN('Release notes'))]; mine.viewColumn = 2; mine.show(false, false);
    await click(1); same([sent(), shown(), own.title], [asked, [[], [], []], 'Release notes']); ui.inputs.push(undefined); await click(2); same([sent(), shown()], [[], [['Release notes'], [], []]]); mine.viewColumn = 1; mine.show(true, false);
    // one of each at that place: which was clicked can't be told, so he is asked; either is renamed where its chat is
    page.show(true, true); sent(); ui.groups = [group(1, front(OWN('Release notes'))), group(2, front(SHARED('● Release notes')))];
    const both = [['Release notes', 'Claude · editor group 1'], ['Release notes', 'works (desktop) · editor group 2']];
    a.m.picks.push((i) => i.description.startsWith('works')); await click(0); same([sent(), shown(), own.title], [asked, [[], [both], []], 'Release notes']);
    a.m.picks.push((i) => i.description.startsWith('Claude')); ui.inputs.push('Notes of 1.2'); await click(0); same([sent(), shown(), own.title], [[], [['Release notes'], [both], []], 'Notes of 1.2']);
    both[0][0] = 'Notes of 1.2'; ui.groups[0] = group(1, front(OWN('Notes of 1.2'))); await click(0); same([sent(), shown(), own.title], [[], [[], [both], []], 'Notes of 1.2'], 'not said which');
    // closed while he was asked, it has no name left to change, and nothing is said, as of an own one. Where it is
    // there and its window isn't, that is said; its row has that window's name still
    const picks = () => { a.m.picks.push((i) => i.description.startsWith('works')); return click(0); }, asking = picks();
    page.dispose(); await asking; same([sent(), shown()], [[{ t: 'close', page: key }], [[], [both], []]]);
    a.opens(o).page.viewColumn = 2; a.goes(o); await picks(); same([sent(), shown()], [[], [[], [both], ["works (desktop) isn't connected just now."]]]);
    a.perch.dispose();
  });

  // what other parts of Agentic Works put in a box goes to the tab used last, whichever window's chat it has: the files
  // of Add to Chat, and a prompt of Pull Requests'
  await check('the tab used last', null, async () => {
    const a = await alone(), o = a.office(), { perch, ui } = a, own = perch.addSession('claude', { name: 'Tidy the tests' }), { panel: mine } = perch.panels.get(own.id), side = perch.addSession('codex', { location: 'sidebar' });
    const one = a.opens(o), two = a.opens(o, 's2'), tabs = { s1: one, s2: two }, does1 = () => one.page.fire({ type: 'stop', sid: 's1' }), THIS = "one of this window's";
    /** `does`, a file in front, then the command: its answer, what the office was sent, and what the boxes here got. */
    const put = async (does, id, x) => {
      does(); for (const p of ui.panels) if (!p.disposed) p.show(true, false);
      o.sent.length = one.page.got.length = two.page.got.length = 0; const took = await a.m.commands[id](x);
      return { took, there: o.sent.splice(0).filter((m) => m.t === 'add').map(({ n, ...m }) => m), here: perch.sessions.flatMap((s) => { const has = [...s.chips.splice(0).map((c) => c.path), s.prefill]; s.prefill = ''; return has.filter(Boolean); }) };
    };
    for (const [what, does, want] of [
      ['the one opened last', () => {}, 's2'], ['one that has come to the front', () => one.page.show(true, true), 's1'], ['an own one that has', () => mine.show(true, true), own.id],
      ['one with something done in its page', () => two.page.fire({ type: 'stop', sid: 's2' }), 's2'], ['an own one with that', () => mine.fire({ type: 'stop', sid: own.id }), own.id],
      ['not for what a page says by itself', () => { a.starts(o); for (const type of ['findFiles', 'indexStatus', 'subagentUsage', 'frame']) one.page.fire({ type, sid: 's1', paths: [] }); }, own.id],
      ['one shown by a click on its row', () => a.others.open(4711, 's1'), 's1'], ['nor for what an own one says so', () => { for (const type of ['findFiles', 'indexStatus', 'subagentUsage']) mine.fire({ type, sid: own.id, paths: [] }); }, 's1'],
      ['not a chat made here for another window', () => perch.addSession('claude', { quiet: true }), 's1'], ['whichever other is closed', () => { const three = a.opens(o, 's3'); does1(); three.page.dispose(); }, 's1'],
      ['a new own one', () => perch.addSession('claude'), THIS], ['(the other)', does1, 's1'], ['a new one in the side bar', () => perch.addSession('claude', { location: 'sidebar' }), THIS],
      ['(the other)', does1, 's1'], ['an own one that a command has shown', () => perch.activate(side.id), THIS], ['(the other)', does1, 's1'], ['once that is closed', () => one.page.dispose(), THIS],
    ]) {
      const tab = tabs[want], add = (x) => (tab ? [{ t: 'add', page: tab.key, ...x }] : []), its = (x) => (tab ? [] : [x]);
      const files = [NOTES, path.dirname(NOTES)], { took: { result, sid }, ...went } = await put(does, 'perch.addToChat', { paths: [...files, 'relative', '/no/such'] });
      same([what, result, want === THIS && perch.get(sid) ? THIS : sid, went], [what, 'added', want, { there: add({ files }), here: its(files).flat() }]);
      if (tab) same([what, tab.page.active, tab.told()], [what, true, [{ type: 'frame', caret: true }]]);   // in front, the keyboard in its box
      same([what, await put(does, 'perch.insertText', 'Fix the check')], [what, { took: true, there: add({ text: 'Fix the check', how: 'append' }), here: its('Fix the check') }]);
      if (tab) same([what, tab.page.active], [what, true]);
    }
    // the one in front is the one, whatever another's page has said since
    const add = async () => (await a.m.commands['perch.addToChat']({ paths: [NOTES] })).sid, [newest, { panel }] = [...perch.panels].at(-1);
    two.page.show(true, true); mine.fire({ type: 'stop', sid: own.id }); same(await add(), 's2'); panel.show(true, true); two.page.fire({ type: 'stop', sid: 's2' }); same(await add(), newest);
    // what is no words, and no file, goes nowhere
    two.page.show(true, true); o.sent.length = 0; for (const x of ['', undefined, 7, ['x']]) same([a.m.commands['perch.insertText'](x), o.sent], [false, []]);
    same([await a.m.commands['perch.addToChat']({ paths: ['/no/such'] }), o.sent], [{ result: 'none' }, []]);
    a.perch.dispose();
  });

  await check('the tab used last, with no chat of this window', null, async () => {
    const a = await alone(), o = a.office(), add = async () => { const { result, sid } = await a.m.commands['perch.addToChat']({ paths: [NOTES] }); return [result, sid]; }, insert = () => a.m.commands['perch.insertText']('Fix the check');
    const [one, two, three] = ['s1', 's2', 's3'].map((sid) => a.opens(o, sid)); one.page.show(true, true); one.page.dispose(); same(await add(), ['added', 's3'], 'the newest, once that is closed');
    three.page.dispose(); same([insert(), await add()], [true, ['added', 's2']]);
    two.page.dispose(); same([insert(), (await add())[0], a.perch.sessions.length], [false, 'created', 1]);
    a.perch.dispose();
  });

  await check('files and words wait for its page', null, async () => {
    const a = await alone(), o = a.office(), own = a.perch.addSession('claude', { name: 'Tidy the tests', location: 'sidebar' }), kept = () => a.tabs.get('s1').adds.map(({ files, text }) => files || text);
    const add = async () => (await a.m.commands['perch.addToChat']({ paths: [NOTES] })).sid, insert = (x) => a.m.commands['perch.insertText'](x), went = () => o.sent.splice(0).filter((m) => m.t === 'add').map(({ files, text }) => files || text);
    // one whose page isn't there yet has a box all the same: what is put in it goes there in its order
    a.others.open(4711, 's1'); same([await add(), insert('one'), insert('two'), went()], ['s1', true, true, []]);
    const key = a.pageCame(o, 's1'), { panel } = a.tabs.get('s1'); panel.fire({ type: 'ready' }); same(went(), [[NOTES], 'one', 'two']);
    for (const msg of [TABS, WORDS('one')]) a.says(o, { t: 'post', page: key, msg, added: 3 }); same(kept(), []);
    // the connection has gone, which isn't told yet: both wait here for the next one, as what had just left does
    const { send } = o; o.send = () => false; panel.show(true, false); same([insert('three'), await add(), kept(), panel.active], [true, 's1', ['three', [NOTES]], true]); o.send = send;
    // with nothing to reach the chat by, the files wait here for that, and the words, which no box took, are the
    // caller's to keep: he isn't shown the tab for them. No other box gets either
    a.goes(o); panel.show(true, false); const { reveals } = panel; same([insert('four'), panel.reveals, panel.active, kept().length], [false, reveals, false, 2]);
    same([await add(), kept().slice(2), panel.active, went(), own.chips, own.prefill, a.ui.infos], ['s1', [[NOTES]], true, [], [], '', []]);
    a.perch.dispose();
  });

  await check('a recording ends with what it was for', null, async () => {
    const ENDS = [['its tab is closed', (a, o, key, page) => page.dispose()], ['its chat is closed there', (a, o, key) => a.says(o, { t: 'ended', page: key })], ['its window goes', (a, o) => a.goes(o)]];
    for (const [how, ends] of ENDS) {
      const a = await alone(), o = a.office(), { key, page } = a.opens(o), calls = () => a.m.abox.calls.splice(0).map(([op]) => op);
      a.says(o, { t: 'ask', id: 'a1', page: key, ask: 'dictate', args: { do: 'start' } }); await until(() => a.perch.voice.now?.phase);
      same([how, a.perch.voice.now.sid, calls().includes('start')], [how, key, true]);
      ends(a, o, key, page); await pause(20); same([how, a.perch.voice.now, calls().filter((op) => op === 'cancel')], [how, null, ['cancel']]);
      a.perch.dispose();
    }
  });

  await check('a message too long for the connection', null, async () => {
    const a = await alone(), o = a.office(), { key, page, sent, told } = a.opens(o), send = (text) => page.fire({ type: 'send', sid: 's1', text, n: 5, wantsFront: true });
    const more = JSON.stringify({ t: 'say', page: key, msg: { type: 'send', sid: 's1', text: '', n: 5, wantsFront: true }, front: null }).length;
    // as long as a line may be, it goes; one character more would end the connection, and it is back in the box, whole
    send('x'.repeat(MAX_LINE - more)); same([sent().length, told()], [1, [{ type: 'frame', got: 5 }]]);
    const text = 'x'.repeat(MAX_LINE - more + 1); send(text); const [got, back, note, ...rest] = told();
    same([sent().length, got, rest], [0, { type: 'frame', got: 5 }, []]); same([back.type, back.sid, back.ev.kind, back.ev.back, back.ev.text === text], ['event', 's1', 'insert', [5], true]);
    same(note, { type: 'event', sid: 's1', ev: { kind: 'note', level: 'warn', text: 'That message is too long to go to works (desktop), so it is back in the box.' } });
    // whatever else a page said at such length has no box to go back to: it is left, and logged by its type
    a.logged(); page.fire({ type: 'findFiles', sid: 's1', paths: ['x'.repeat(MAX_LINE)] });
    same([sent().length, told(), a.logged()], [0, [], ['window 4711: left a "findFiles" of its page here: too long for the connection']]);
    a.perch.dispose();
  });
}

// ---- VS Code's tabs, as its API lists them
const tabOf = (type) => (label) => ({ label, input: { viewType: `mainThreadWebview-${type}` } });
const OWN = tabOf('perch.session'), SHARED = tabOf('perch.shared');
const FILE = (p) => ({ label: path.basename(p), input: { uri: { scheme: 'file', path: p, fsPath: p, toString: () => `file://${p}` } } });
/** An editor group with these tabs, the first of them in front. */
function group(viewColumn, ...tabs) {
  const g = { viewColumn, tabs, activeTab: tabs[0] };
  for (const t of tabs) t.group = g;
  return g;
}
/** A tab closes, as VS Code tells it: with the group that it left. */
const closes = (m, t) => { t.group.tabs.splice(t.group.tabs.indexOf(t), 1); m.tabsChanged({ closed: [t] }); return pause(15); };

/** A tab on another window's chat is a chat's tab, but none of this window's own chats has it, whatever its name. */
async function whatIsATab() {
  await check('a tab of either kind: the lock of its group, and where a file opens', null, async () => {
    const m = install(undefined, { config: { newTabs: 'editor' } }); await flush();
    const ran = (id) => m.ui.executedWith.filter(([x]) => x === id).map(([, uri]) => (uri ? String(uri) : ''));
    m.perch.addSession('claude', { name: 'Release notes' }); await flush();
    const show = async (...tabs) => { m.ui.group = () => group(2, ...tabs); m.ui.executedWith.length = 0; for (const active of [false, true]) { m.ui.panels[0].show(true, active); await flush(); } return ran('workbench.action.lockEditorGroup').length; };
    same([await show(OWN('Release notes'), SHARED('Release notes')), await show(OWN('Release notes'), SHARED('Release notes'), FILE('/w/a.js'))], [1, 0], 'locked while it holds chats alone');
    // the last chat gone from among files, the group is unlocked, by a file that is open there
    const gone = async (...tabs) => { const g = group(1, ...tabs); m.ui.groups = [g]; m.ui.executedWith.length = 0; await closes(m, tabs[0]); return ran('workbench.action.unlockEditorGroup'); };
    same(await gone(SHARED('Release notes'), FILE('/w/a.js')), ['file:///w/a.js'], 'the last one was a shared tab');
    same([await gone(OWN('Release notes'), SHARED('Release notes'), FILE('/w/a.js')), await gone(SHARED('Release notes'), OWN('Release notes'), FILE('/w/a.js'))], [[], []], 'a chat is left there');
    // a file, and a form of the part's own, open beside the chats
    m.ui.groups = [group(1, SHARED('Release notes')), group(2, FILE('/w/a.js'))];
    same([m.perch.besideChats(), m.perch.fileColumn()], [2, 2]);
    m.perch.dispose();
  });

  await check('a tab of its own: what a chat of this window has, or waits for', null, async () => {
    const config = { newTabs: 'editor' };
    // a chat with a tab, as the window had saved it: VS Code has brought back a shared tab of its name, and not its own
    const before = install(undefined, { config }); await flush();
    before.perch.addSession('claude', { name: 'Release notes' }); await flush();
    const saved = before.memento._dump(); before.perch.dispose();
    const m = install(saved, { config }), shared = SHARED('Release notes'), made = () => m.ui.panels.map((p) => [p.viewType, p.title]);
    m.ui.waiting.push(shared); await pause(80);
    same([made(), m.ui.closedTabs], [[['perch.session', 'Release notes']], []], 'it gets one, and the shared one stays');
    m.perch.dispose();
    // where its own has come back too, that is the one that it takes the place of
    const n = install(saved, { config }), own = OWN('Release notes');
    n.ui.waiting.push(shared, own); await pause(80);
    same(n.ui.panels.length, 0, 'its tab is there, waiting to be shown');
    n.perch.activate(n.perch.sessions[0].id);
    same([n.ui.panels.length, n.ui.waiting], [1, [shared]]);
    n.perch.dispose();
  });

  await check('a first start waits for the tab that it opened, not for a shared one', null, async () => {
    const m = install(undefined, { config: { 'firstStart.openClaudeTab': true } }), gaveUp = () => m.ui.traces.filter((l) => l.includes('did not show among the editor groups')).length;
    m.ui.groups = [group(1, SHARED('Release notes'))]; await until(gaveUp);
    same([m.perch.sessions.length, gaveUp(), m.ui.executed.includes('workbench.action.newGroupLeft')], [1, 1, false]);
    m.perch.dispose();
  });
}

(async () => {
  await whatIsATab();
  await overAStandIn();
  await overWindows();

  console.log('SHARED TAB OK');
  process.exitCode = 0;
})().catch((e) => { console.error(`FAILED: ${e.check || ''}\n`, e); process.exit(1); });
