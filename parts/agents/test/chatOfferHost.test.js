'use strict';
// The to-do that is offered under a chat's answer (note 290), as the host has it: which answer is read and on whose
// account, what the chat's pages are told, and what a click there does. chatOffer.test.js has how long an offer stays.
// No model calls: the agents are fakes, and so are the small model's runs.
const test = require('node:test');
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const assert = require('node:assert');
const { EventEmitter } = require('events');
const fs = require('fs'), os = require('os'), path = require('path');
const { Writable } = require('stream');
// a HOME of its own before anything is required, and none of a developer's sign-ins
process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-offer-'));
process.env.TZ = 'UTC';   // this computer is in no time zone of a page here
for (const k of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'AGENTIC_WORKS_USAGE_DIR', 'AGENTIC_WORKS_LIMITS_DIR', 'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL',
  'CLAUDE_CODE_USE_BEDROCK', 'OPENAI_API_KEY', 'AWS_PROFILE', 'AWS_REGION']) delete process.env[k];
const { install, fakeView, flush, knobs } = require('./stubs');
const { open, closeAll, at } = require('./groupWindow');
const Gateway = require('../src/gateway');
const TodoList = require('../src/todoList');
const TodoOffer = require('../src/todoOffer');

const HOUR = 3600000, DAY = 24 * HOUR, AT = Date.UTC(2027, 0, 1, 6, 4), ZONE = 'America/Los_Angeles';   // 10:04 PM there, on December 31
const LATER = { kind: 'text', text: 'The fix is live. Check again in a day whether the errors are gone.' }, TODO = 'Check whether the errors are gone, in 1 day';
const DONE = { kind: 'result', ok: true, duration_ms: 1 }, says = (text, more) => ({ kind: 'text', text, ...more });
const ERRORS = { out: '{"todo":"Check whether the errors are gone","in":"1 day"}\n' }, MERGE = { out: '{"todo":"Merge PR 12","in":"2 hours"}\n' };
const NOT_SERVED = "There's an issue with the selected model (claude-haiku-4-5). It may not exist or you may not have access to it. Run --model to pick a different model.";
// the chats' profiles: none is the one used last, which is Home
const PROFILES = [
  { id: 'p-home', name: 'Home', vendor: 'claude', way: 'signIn', folder: '~/.claude' },
  { id: 'p-work', name: 'Work', vendor: 'claude', way: 'signIn', folder: '~/.config/agentic-works/profiles/p-work/claude' },
  { id: 'p-codex', name: 'Codex', vendor: 'codex', way: 'chatgpt' },
];
const CHATS = [{ id: 'claude-1', kind: 'claude', title: 'Errors', profile: 'p-work' }, { id: 'codex-1', kind: 'codex', title: 'Merge', profile: 'p-codex' }];
const until = async (is) => { for (let i = 0; i < 400 && !is(); i++) await new Promise((go) => setTimeout(go, 5)); };

/** A window with those two chats in its side bar, no to-dos and no topics. `runs`: the small model's, each answered with the next of `replies`, else NONE. */
async function office(t, config = {}) {
  const saved = { active: 'claude-1', counters: { claude: 1, codex: 1 }, sessions: CHATS.map((c) => ({ ...c, titled: true, location: 'sidebar' })) };
  const m = install({ 'perch.sessions.v1': saved }, { profiles: { version: 1, profiles: PROFILES, last: { claude: 'p-home', codex: null } },
    config: { 'claude.executable': '/opt/claude', 'codex.executable': '/opt/codex', 'topic.enabled': false, ...config } });
  await flush();
  const work = path.join(m.home, PROFILES[1].folder.slice(2)), runs = [], replies = [], v = fakeView();
  fs.mkdirSync(work, { recursive: true }); fs.writeFileSync(path.join(work, '.credentials.json'), JSON.stringify({ claudeAiOauth: { accessToken: 'fake-login' } }));
  m.perch.spawnClaude = (exe, args, o) => {
    const c = new EventEmitter(), run = { exe, args, o, input: null }, r = replies.shift() || { out: 'NONE\n' }; runs.push(run);
    Object.assign(c, { stdout: new EventEmitter(), stderr: new EventEmitter(), kill() {} });
    const end = ({ out, err, code = 0 }) => setImmediate(() => { if (out) c.stdout.emit('data', out); if (err) c.stderr.emit('data', err); c.emit('close', code, null); });
    if (o.stdio[0] !== 'pipe') end({ err: 'no prompt', code: 1 });
    let read = ''; c.stdin = new Writable({ write(chunk, enc, cb) { read += chunk; cb(); }, final(cb) { run.input = read; cb(); end(r); } });
    return c;
  };
  const o = {
    m, v, work, runs, replies, at: AT,
    /** A turn of a chat: his message, and then what its agent says, `events`. */
    async turn(sid, ...events) {
      v.fire({ type: 'send', sid, text: 'hold on' }); await flush();
      const { agent } = m.perch.get(sid); for (const ev of [...events, { kind: 'busy', busy: false }]) agent.emit(ev);
      agent.held = null; agent.running = false; await flush();
    },
    /** One that begins by itself, as work in the background ends. */
    async itself(sid, ...events) { for (const ev of [{ kind: 'busy', busy: true }, ...events, { kind: 'busy', busy: false }]) m.perch.get(sid).agent.emit(ev); await flush(); },
    /** A click on the chat's offer, as its page shows it. */
    click: (sid, x, more) => v.fire({ type: 'offer', sid, do: x, text: ((v.tab(sid) || {}).offer || {}).text, ...more }),
    offer: (sid = 'claude-1') => v.tab(sid).offer,
    list: () => TodoList.read(TodoList.todoDir()).map(({ id, ...one }) => one),
    shown: () => v.got.filter((x) => x.type === 'todo').at(-1),
    log: () => m.ui.traces.map((l) => l.slice(l.indexOf(' ') + 1)).filter((l) => l.startsWith('to-do of tab ')),
    count: (name) => m.perch.runCounts().total(name),
  };
  m.perch.now = () => o.at;
  m.registered['perch.main'].resolveWebviewView(v.view); v.fire({ type: 'ready', zone: ZONE }); await flush();
  t.after(() => { m.perch.dispose(); fs.rmSync(TodoList.todoDir(), { recursive: true, force: true }); });
  return o;
}

test("an answer that leaves something for later is read on the chat's own account, and its page offers a to-do", async (t) => {
  const o = await office(t); o.replies.push(ERRORS);
  await o.turn('claude-1', LATER, DONE); await until(() => o.offer());
  assert.deepStrictEqual([o.offer(), 'offer' in o.v.tab('codex-1'), o.runs.length], [{ text: TODO }, false, 1]);
  // run as a TL;DR is: on Haiku, with no tools and no hooks, in a folder of its own, what is asked in no argument
  const [run] = o.runs;
  assert.deepStrictEqual([run.exe, run.args, run.o.cwd], ['/opt/claude', ['-p', '--model', 'haiku', '--max-turns', '1', '--tools', '', '--strict-mcp-config', '--no-session-persistence',
    '--settings', JSON.stringify({ disableAllHooks: true, ...Gateway.signInSettings() })], path.join(o.m.home, '.cache', 'agentic-works', 'tldr')]);
  assert.deepStrictEqual([run.o.env.CLAUDE_CONFIG_DIR, run.input], [o.work, TodoOffer.question(LATER.text, { at: AT, zone: ZONE })]);
  assert.deepStrictEqual([o.count('todoOffers'), o.count('todoReads'), o.log()], [1, 0, ['to-do of tab claude-1 "Errors": offered, in 1 day']]);
  // the click: on the list, with its alert, as of then and there; nothing more is asked
  o.at = AT + HOUR; o.click('claude-1', 'add', { zone: 'Asia/Seoul' });
  const alert = { due: AT + HOUR + DAY, said: ['in 1 day'] };
  assert.deepStrictEqual([o.list(), o.offer()], [[{ text: TODO, copied: false, alert }], { text: TODO, due: alert.due }]);
  assert.deepStrictEqual(o.shown().items.map(({ text }) => text), [TODO], 'the side bar shows it at once');
  // his next message takes that away; the next offer has a ×
  o.replies.push(MERGE); const next = o.turn('claude-1', says('Merge PR 12 in 2 hours.'), DONE);
  assert.ok(!('offer' in o.v.tab('claude-1')));
  await next; await until(() => o.offer()); assert.deepStrictEqual([o.offer(), o.runs[1].input.includes(`again:\n- ${TODO}\n`)], [{ text: 'Merge PR 12, in 2 hours' }, true]);
  o.click('claude-1', 'drop'); assert.deepStrictEqual(['offer' in o.v.tab('claude-1'), o.list().length, o.runs.length], [false, 1, 2]);
});

test('the answer that is read is the last of a turn that went well', async (t) => {
  const o = await office(t), OTHER = says('All 12 tests pass.');
  const read = async (...events) => { const n = o.runs.length; await o.turn('claude-1', ...events); await flush(); return o.runs.length - n; };
  assert.strictEqual(await read(OTHER, LATER, DONE), 1);
  assert.strictEqual(await read(LATER, { kind: 'tool_use', id: 'a', name: 'Bash', input: {} }, OTHER, DONE), 0, 'what it said on the way is no answer');
  assert.strictEqual(await read(OTHER, { ...LATER, sub: true }, DONE), 0, "nor is a sub-agent's word");
  assert.strictEqual(await read(LATER, { ...DONE, ok: false }), 0, 'a turn that failed');
  assert.strictEqual(await read(LATER), 0, 'one that was stopped');
  assert.strictEqual(await read(DONE), 0, 'one with no words: those of the turn before were read');
  // of turns with no pause between them, the last; a result that nothing was asked for is no turn's
  assert.strictEqual(await read(LATER, DONE, OTHER, DONE), 0);
  assert.strictEqual(await read(OTHER, DONE, LATER, DONE), 1);
  assert.strictEqual(await read(LATER, DONE, { ...DONE, unasked: true }), 1);
  assert.strictEqual(await read(LATER, DONE, { ...DONE, ok: false }), 0);
  // nor is an answer read again as the process of a chat that does nothing ends, nor by a turn that began by itself, as
  // it begins or as it ends with no words
  assert.strictEqual(await read(LATER, DONE), 1); const n = o.runs.length;
  o.m.perch.get('claude-1').agent.emit({ kind: 'busy', busy: false }); await flush(); assert.strictEqual(o.runs.length - n, 0, 'its process ended');
  await o.itself('claude-1', DONE); assert.strictEqual(o.runs.length - n, 0);
  await o.itself('claude-1', LATER, DONE); assert.strictEqual(o.runs.length - n, 1, 'but its own is read');
});

test('a day goes by the clock on the wall where the click is, else where the page is', async (t) => {
  const o = await office(t); o.at = Date.UTC(2027, 2, 14, 6, 4);   // 10:04 PM in Los Angeles, whose clocks change that night
  for (const [zone, hours] of [['Asia/Seoul', 24], [undefined, 23]]) {
    o.replies.push({ out: `{"todo":"Look at the errors after ${hours} hours","in":"1 day"}` });
    await o.turn('claude-1', LATER, DONE); await until(() => o.offer());
    o.click('claude-1', 'add', { zone }); assert.strictEqual(o.list().at(-1).alert.due - o.at, hours * HOUR, zone || ZONE);
  }
});

test('a chat that is closed while its answer is read is offered nothing', async (t) => {
  const o = await office(t); o.replies.push({ get out() { o.v.fire({ type: 'close', sid: 'claude-1' }); return ERRORS.out; } });
  await o.turn('claude-1', LATER, DONE); await until(() => o.log().length);
  assert.deepStrictEqual(o.log(), ['to-do of tab claude-1 "Errors": not taken: switched off or closed meanwhile']);
});

test('a Codex chat asks a small model of its own account, what is asked in no argument', async (t) => {
  const o = await office(t); o.replies.push(MERGE);
  await o.turn('codex-1', says('Merge PR 12 in 2 hours.'), DONE); await until(() => o.offer('codex-1'));
  const [run] = o.runs, model = run.args[run.args.indexOf('-m') + 1];
  assert.deepStrictEqual([o.offer('codex-1'), run.exe, run.args[0], model, run.args.at(-1)], [{ text: 'Merge PR 12, in 2 hours' }, '/opt/codex', 'exec', 'gpt-6-luna', '-']);
  assert.ok(run.args.join(' ').includes('--ephemeral') && run.args.join(' ').includes('-s read-only'), run.args.join(' '));
  assert.deepStrictEqual([run.input, run.o.cwd, o.count('todoOffers')], [TodoOffer.question('Merge PR 12 in 2 hours.', { at: AT, zone: ZONE }), path.join(o.m.home, '.cache', 'agentic-works', 'tldr'), 1]);
});

test("a chat whose account was signed out since asks nobody, which counts as no run, and the log says why", async (t) => {
  const o = await office(t); await o.turn('codex-1', DONE); o.m.box.codexLoggedIn = false;
  await o.itself('codex-1', LATER, DONE); await until(() => o.log().length);
  assert.deepStrictEqual([o.runs, o.count('todoOffers'), o.log(), o.offer('codex-1')], [[], 0, ['to-do of tab codex-1 "Merge": none: Codex: Signed out'], undefined]);
});

test("an account without Haiku is asked on the chat's own model, and then always", async (t) => {
  const o = await office(t), model = (run) => run.args[run.args.indexOf('--model') + 1], s = o.m.perch.get('claude-1'); s.model = 'opus';
  o.replies.push({ err: NOT_SERVED, code: 1 }, ERRORS); await o.turn('claude-1', LATER, DONE); await until(() => o.offer());
  assert.deepStrictEqual([o.runs.map(model), o.runs[1].input === o.runs[0].input, o.count('todoOffers')], [['haiku', 'opus'], true, 2]);
  assert.deepStrictEqual(o.log(), [`to-do of tab claude-1 "Errors": no Haiku on its profile: ${NOT_SERVED}; its tabs ask their own models until the window reloads`, 'to-do of tab claude-1 "Errors": offered, in 1 day']);
  await o.turn('claude-1', LATER, DONE); await until(() => o.runs.length === 3); assert.strictEqual(model(o.runs[2]), 'opus');
  assert.deepStrictEqual([...o.m.perch.topicNoHaiku], ['p-work'], 'and that account alone');
});

test('nor is a second model asked once the chat is closed, or the offers are switched off', async (t) => {
  for (const go of [(o) => o.v.fire({ type: 'close', sid: 'claude-1' }), (o) => o.m.changeConfig({ 'todoOffers.enabled': false })]) {
    const o = await office(t); o.replies.push({ get err() { go(o); return NOT_SERVED; }, code: 1 }, ERRORS);
    await o.turn('claude-1', LATER, DONE); await until(() => o.log().length);
    assert.deepStrictEqual([o.runs.length, o.log()], [1, ['to-do of tab claude-1 "Errors": not taken: switched off or closed meanwhile']], String(go));
    o.m.perch.dispose();
  }
});

test('the last characters of an answer go with its secrets hidden', async (t) => {
  const key = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join(''), o = await office(t);
  await o.turn('claude-1', says(`Rotate ${key} in a day.`), DONE); await until(() => o.runs.length);
  assert.ok(!o.runs[0].input.includes(key) && o.runs[0].input.includes('Rotate [secret '), o.runs[0].input);
});

test('100 answers are read in a day', async (t) => {
  const o = await office(t); for (let i = 0; i < 99; i++) o.m.perch.runCounts().add('todoOffers');
  await o.turn('claude-1', LATER, DONE); await until(() => o.log().length);
  await o.turn('claude-1', LATER, DONE); await until(() => o.log().length > 1);
  assert.deepStrictEqual([o.runs.length, o.log()], [1, ['to-do of tab claude-1 "Errors": none: it leaves nothing for later', 'to-do of tab claude-1 "Errors": none: the day\'s 100 readings of answers are used']]);
});

test('the two switches: with either off no answer is read, and an offer that is there goes', async (t) => {
  for (const key of ['todoOffers.enabled', 'todoAlerts.enabled']) {
    const o = await office(t); o.replies.push(ERRORS); await o.turn('claude-1', LATER, DONE); await until(() => o.offer());
    o.m.changeConfig({ [key]: false }); assert.ok(!('offer' in o.v.tab('claude-1')), key);
    o.m.changeConfig({ [key]: true }); assert.deepStrictEqual(o.offer(), { text: TODO }, key);
    o.m.changeConfig({ [key]: false }); await o.turn('claude-1', LATER, DONE); await flush(); assert.deepStrictEqual([o.runs.length, o.offer()], [1, undefined], key);
    o.m.perch.dispose();
  }
});

test('a page of another window offers it too, and is told where the click came to nothing', async (t) => {
  const o = await office(t), { guests } = o.m.perch, sent = [], posts = () => sent.filter((m) => m.t === 'post').map((m) => m.msg);
  const g = { pid: 4711, version: '1.2.0', number: 1, window: 'works', how: 'browser', same: true, send: (m) => { sent.push(JSON.parse(JSON.stringify(m))); return true; } };
  const say = (msg) => guests.said(g, { t: 'say', page: 'k1', msg });
  guests.said(g, { t: 'open', page: null, next: 'k1', chat: 'claude-1', have: null, puts: 0, csp: 'https://web', base: 'https://web/r', remotes: [], seen: { visible: true, active: true } });
  say({ type: 'ready', zone: 'Asia/Seoul' });
  o.replies.push(ERRORS); await o.turn('claude-1', LATER, DONE); await until(() => o.offer());
  assert.ok(o.runs[0].input.includes('December 31, 2026, at 22:04'), "asked with the time of this window's own page");
  const there = () => posts().filter((m) => m.type === 'tabs').at(-1).tabs[0].offer; assert.deepStrictEqual(there(), { text: TODO });
  // a list that can't be changed: said in that window, and the offer stays
  const file = path.join(TodoList.todoDir(), TodoList.NAME); fs.mkdirSync(TodoList.todoDir(), { recursive: true }); fs.writeFileSync(file, '{ "items": 3 }');
  say({ type: 'offer', sid: 'claude-1', do: 'add', text: TODO, zone: 'Asia/Seoul' }); await flush();
  const { ask, args } = sent.find((m) => m.t === 'ask');
  assert.deepStrictEqual([ask, args.level, args.text, o.m.ui.errors, there()], ['message', 'error', `Perch: the to-do "${TODO}" could not be saved: ${file}: it holds no list of to-dos`, [], { text: TODO }]);
  fs.writeFileSync(file, '{ "items": [] }'); say({ type: 'offer', sid: 'claude-1', do: 'add', text: TODO, zone: 'Asia/Seoul' });
  assert.deepStrictEqual([o.list().map(({ text }) => text), there()], [[TODO], { text: TODO, due: AT + DAY }]);
});

test('what is no click on an offer changes nothing', async (t) => {
  const o = await office(t); o.click('claude-1', 'add'); o.click('gone', 'add'); o.click('gone', 'drop');
  o.replies.push(ERRORS); await o.turn('claude-1', LATER, DONE); await until(() => o.offer()); o.click('claude-1', 'toString'); o.click('claude-1');
  for (const x of ['add', 'drop']) o.click('claude-1', x, { text: 'Merge PR 12, in 2 hours' });   // one that was there before
  assert.deepStrictEqual([o.offer(), o.list(), o.m.ui.errors], [{ text: TODO }, [], []]);
  o.click('claude-1', 'add'); assert.deepStrictEqual(o.list().map(({ alert }) => alert.due), [AT + DAY], "with no time zone of its own, the page's");
});

test("a click that came to nothing is said with the to-do's words, also where the offers were switched off just then", async (t) => {
  const o = await office(t); o.replies.push(ERRORS); await o.turn('claude-1', LATER, DONE); await until(() => o.offer());
  const file = path.join(TodoList.todoDir(), TodoList.NAME); fs.mkdirSync(TodoList.todoDir(), { recursive: true }); fs.writeFileSync(file, '{ "items": 3 }');
  o.m.changeConfig({ 'todoOffers.enabled': false }); o.click('claude-1', 'add', { text: TODO });
  assert.deepStrictEqual(o.m.ui.errors, [`Perch: the to-do "${TODO}" could not be saved: ${file}: it holds no list of to-dos`]);
});

test("his next message takes the offer away also where it waits, as every account of the chat's group is out", async (t) => {
  const home = process.env.HOME; knobs.hold = true; knobs.results = true;   // each turn waits for the test, and ends with its result
  t.after(() => { delete knobs.hold; delete knobs.results; closeAll(); process.env.HOME = home; });
  for (const late of [false, true]) {   // the small model answers before that message, or after it
    const g = await open({ labels: { a: 'personal', b: 'personal' } }), chat = g.tab(), offer = () => g.v.tab(chat.id).offer; let answers;
    g.m.changeConfig({ 'topic.enabled': false });
    g.m.perch.askAboutOffer = () => new Promise((go) => { answers = async () => { go({ ok: true, why: '', ...ERRORS }); await flush(); }; });
    await g.say(chat, 'go'); const agent = g.agent(chat); agent.emit(LATER); agent.emit({ ...DONE, session: agent.session }); agent.held = null; agent.running = false; agent.emit({ kind: 'busy', busy: false });
    await until(() => answers); if (!late) await answers();
    assert.deepStrictEqual(offer(), late ? undefined : { text: TODO });
    for (const id of ['a', 'b']) g.mark(id, 'five_hour', at(24, 16, 0));
    await g.say(chat, 'They are gone.'); if (late) await answers();
    assert.deepStrictEqual([g.bubbles(chat), agent.sent.map(String), offer()], [['go', 'They are gone.'], ['go'], undefined], late ? 'the answer came after it' : 'the offer was there');
  }
});
