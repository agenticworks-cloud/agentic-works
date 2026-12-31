'use strict';
// Bypass picked for a Claude chat whose process was started in another mode (note 211): Claude Code refuses it to that
// process for good, as it was not launched for it, so the chat's next message goes to a new process, in Bypass, and
// while it works until then its box says the mode that runs. And a mode that Claude Code refuses for a reason of its
// own: the box goes back to the one that the chat had. The process first (claudeAgent.js), then the chat. No model
// calls: Claude Code and the agents are fakes.
// a run that stops before it prints 'BYPASS OK' fails: on a wait that never ends, with nothing left to keep it running,
// node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
// a HOME of its own before anything is required, no folder of a developer's, and nothing that says who runs it
process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-bypass-'));
for (const k of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'AGENTIC_WORKS_USAGE_DIR', 'AGENTIC_WORKS_LIMITS_DIR', 'AWS_PROFILE', 'AWS_REGION', 'IS_SANDBOX', 'CLAUDE_CODE_BUBBLEWRAP']) delete process.env[k];
const { ClaudeAgent } = require('../src/claudeAgent');
const { install, fakeView, created, flush, knobs } = require('./stubs');   // its windows get a fake in place of that agent
knobs.saysModes = true;

const same = assert.deepStrictEqual;
/** One check, by its name, which a failure is told with. */
async function check(name, run) {
  try { await run(); } catch (e) { throw Object.assign(e, { check: name }); }
}
const BYPASS = 'bypassPermissions';
// Claude Code's words for its refusals, as 2.1.119 to 2.1.351 have them; the SDK gives the code of one beside them,
// where that version sends one
const NOT_LAUNCHED = 'Cannot set permission mode to bypassPermissions because the session was not launched with --dangerously-skip-permissions';
const DISABLED = 'Cannot set permission mode to bypassPermissions because it is disabled by settings or configuration';
const NO_AUTO = 'Cannot set permission mode to auto: auto mode is not available for this account';
const refusal = (text, errorCode) => Object.assign(new Error(text), errorCode ? { errorCode } : {});

// ---- the process

/**
 * The agent of a process that has started, `opts` its options, whose answer to a change of mode is `answers(mode)`:
 * an error that it throws is a refusal. `asked` is what the process was asked, `said` the errors that the agent said
 * since, and `ends(why)` the process's end, an error with `why`.
 */
async function started(answers, opts = {}) {
  const asked = [], events = []; let ends;
  const over = new Promise((resolve, reject) => { ends = (why) => (why ? reject(new Error(why)) : resolve()); });
  const query = () => Object.assign((async function* () { await over; })(), { setPermissionMode: async (mode) => { asked.push(mode); await answers(mode); } });
  const agent = new ClaudeAgent({ cwd: '/w', executable: '/nonexistent/perch-test/claude', emit: (e) => events.push(e), askPermission: async () => ({ decision: 'deny' }), sdk: { query }, ...opts });
  while (!agent.query) await new Promise(setImmediate);
  return { agent, asked, said: () => events.splice(0).filter((e) => e.kind === 'error').map((e) => e.text), ends: async (why) => { ends(why); await agent.done; } };
}
const refuses = (err) => async () => { throw err; };
/** What the pick of `mode` gives in a process started with `opts` that refuses it with `err`: the answer, and what is said. */
async function picked(mode, err, opts) {
  const p = await started(refuses(err), opts), taken = await p.agent.setPermissionMode(mode), said = p.said();
  same(p.asked, [mode], 'asked once');
  await p.ends();
  return [taken, said];
}
/** `run` as the user `uid`; null: on a system that has no such number, as Windows. */
async function asUser(uid, run) {
  const real = process.getuid;
  process.getuid = uid === null ? undefined : () => uid;
  try { return await run(); } finally { process.getuid = real; }
}

async function process_() {
  await check('a mode that it takes', async () => {
    const p = await started(async () => {}, { permissionMode: BYPASS });
    for (const mode of ['acceptEdits', BYPASS, 'default']) same(await p.agent.setPermissionMode(mode), true, mode);
    same([p.asked, p.said()], [['acceptEdits', BYPASS, 'default'], []]);
    await p.ends();
  });
  await check('Bypass, refused only as it was not started for it: the next process has it, and nothing is said', async () => {
    same(await picked(BYPASS, refusal(NOT_LAUNCHED)), [true, []], 'by the words of a version that sends no code');
    same(await picked(BYPASS, refusal('Not in this session', 'bypass_not_launched')), [true, []], 'by the code, whatever the words');
  });
  await check('refused for good: said, and not taken', async () => {
    for (const err of [refusal(DISABLED), refusal(DISABLED, 'bypass_disabled'), refusal('bypassPermissions not supported in restricted mode', 'bypass_restricted'), refusal('For a reason that is new')]) {
      same(await picked(BYPASS, err), [false, [`could not set mode: ${err.message}`]], err.message);
    }
    same(await picked('auto', refusal(NO_AUTO)), [false, [`could not set mode: ${NO_AUTO}`]], 'another mode');
    same(await picked('auto', refusal('The session was not launched for it', 'bypass_not_launched')), [false, ['could not set mode: The session was not launched for it']], 'the next process is no better for another mode');
  });
  await check('a process that was started for Bypass, and is refused it all the same', async () => {
    const HELD = 'Bypass permissions is on hold in this session and can\'t be turned on from here.';
    for (const opts of [{ permissionMode: BYPASS }, { permissionMode: 'plan', mayBypass: true }]) {
      same(await picked(BYPASS, refusal(HELD, 'bypass_not_launched'), opts), [false, [`could not set mode: ${HELD}`]], JSON.stringify(opts));
    }
  });
  await check('whether it was started for Bypass', async () => {
    for (const [opts, no] of [[{}, true], [{ permissionMode: 'plan' }, true], [{ permissionMode: BYPASS }, false], [{ permissionMode: 'default', mayBypass: true }, false]]) {
      const p = await started(async () => {}, opts); same(p.agent.noBypass, no, JSON.stringify(opts)); await p.ends();
    }
  });
  await check('as root, where Claude Code does not start in Bypass', async () => {
    const ROOT = [false, ['could not set mode: Claude Code does not run in Bypass as root']], fine = [true, []], of = (opts) => picked(BYPASS, refusal(NOT_LAUNCHED), opts);
    same(await asUser(0, () => of()), ROOT);
    for (const env of [{ IS_SANDBOX: '0' }, { IS_SANDBOX: 'true' }, { CLAUDE_CODE_BUBBLEWRAP: '0' }, { CLAUDE_CODE_BUBBLEWRAP: '10' }]) same(await asUser(0, () => of({ env })), ROOT, 'no sandbox');
    // in a sandbox it does, as the process is told by its profile's environment, or by the window's
    for (const env of [{ IS_SANDBOX: '1' }, ...['1', 'true', 'Yes', 'on'].map((on) => ({ CLAUDE_CODE_BUBBLEWRAP: on }))]) {
      same(await asUser(0, () => of({ env })), fine, JSON.stringify(env));
      Object.assign(process.env, env);
      try { same(await asUser(0, () => of()), fine, `${JSON.stringify(env)}, the window's`); } finally { for (const k of Object.keys(env)) delete process.env[k]; }
    }
    same(await asUser(1000, () => of()), fine);
    same(await asUser(null, () => of()), fine, 'where there is no such user');
    same(await asUser(0, () => picked(BYPASS, refusal(DISABLED))), [false, [`could not set mode: ${DISABLED}`]], 'Claude Code\'s own reason comes first');
  });
  await check('a process that ends before it answers: the next one starts in the mode, and its own error is all that is said', async () => {
    const ENDED = 'Claude Code process exited with code 1';
    for (const mode of [BYPASS, 'default', 'auto']) {
      let refuse; const p = await started(() => new Promise((_, reject) => { refuse = reject; }));
      const taken = p.agent.setPermissionMode(mode); await new Promise(setImmediate);
      refuse(new Error(ENDED)); await p.ends(ENDED);   // the SDK refuses what is unanswered, and then the messages end
      same([await taken, p.said()], [true, [ENDED]], mode);
    }
  });
  await check('one that is let go before it answers: a refusal that still comes is no word on the tab, which may be on Codex by then', async () => {
    let refuse; const p = await started(() => new Promise((_, reject) => { refuse = reject; }));
    const taken = p.agent.setPermissionMode(BYPASS); await new Promise(setImmediate);
    p.agent.dispose(); refuse(refusal(DISABLED, 'bypass_disabled'));
    same([await taken, p.agent.ended, p.said()], [true, false, []]); await p.ends();
  });
  await check('one that has ended, or isn\'t there yet, is asked nothing', async () => {
    const p = await started(refuses(refusal(NOT_LAUNCHED))); await p.ends();
    same([await p.agent.setPermissionMode(BYPASS), p.asked, p.said()], [true, [], []], 'ended');
    // its session's transcript is looked at first, as one that may be trimmed (note 280)
    const seen = [], query = ({ options }) => { seen.push(options); return (async function* () {})(); }, trim = { config: () => ({ enabled: false, days: 7, megabytes: 20 }) };
    const agent = new ClaudeAgent({ cwd: '/w', executable: '/nonexistent/perch-test/claude', emit: () => {}, askPermission: async () => ({}), sdk: { query }, trim });
    const taken = agent.setPermissionMode(BYPASS); same(seen, [], 'no process yet');
    same(await taken, true, 'not there yet'); await agent.done;
    same([seen.length, seen[0].permissionMode, seen[0].allowDangerouslySkipPermissions, agent.noBypass], [1, BYPASS, true, false], 'it starts in it');
  });
}

// ---- the chat

const STATE = 'perch.sessions.v1';
// what the chat says of a Bypass that waits: in the middle of work; with work in the background besides; and with that
// alone. And of that work, as Bypass ends it, and as a restart for another reason does
const WAITS = 'Bypass starts with your next message after the current work. For Bypass now, press Stop with nothing queued, then send a message.';
const WAITS_BOTH = 'Bypass starts with your next message after the current work, and ends the work running in the background. For Bypass now, press Stop with nothing queued, then send a message.';
const WAITS_BEHIND = 'Bypass starts with your next message, and ends the work running in the background.';
const ENDED = 'The work this chat left running in the background was ended as Bypass started.';
const RESTARTED = 'The work this chat left running in the background was ended by the restart.';
const TASK = { id: 'b1', type: 'local_bash', description: 'Run the full test suite', since: 1000 };
// what an Always on a card allowed for the session, as the process says it and as the chat keeps it
const ALLOWED = [{ type: 'addRules', behavior: 'allow', destination: 'session', rules: [{ toolName: 'Bash', ruleContent: 'echo made-up' }] }], GRANTS = { rules: ['Bash(echo made-up)'], folders: [] };

/**
 * A window with a chat in mode `mode`, whose first message was `first` (one that begins with "hold" is still being
 * answered). `box()` is what the page is told of the chat's mode: the one it shows, and the one that waits, if any;
 * `lines()` and `errors()` what the chat has said since, `runs()` each of its processes: the mode it was started in, and
 * the messages it was sent; `says` a word of its process on its mode.
 */
async function chat({ kind = 'claude', mode, first = 'one' } = {}) {
  const m = install(); await flush();
  const v = fakeView(); m.registered['perch.main'].resolveWebviewView(v.view); v.fire({ type: 'ready' }); await flush();
  v.fire({ type: 'new', kind });
  const sid = v.lastTabs().active, s = m.perch.get(sid), from = created.length, seen = { note: 0, error: 0 };
  const since = (kind_) => { const all = v.events(sid).filter((e) => e.kind === kind_).map((e) => e.text); return all.slice(seen[kind_], seen[kind_] = all.length); };
  const c = {
    m, v, sid, s,
    /** Modes picked in the footer, one right after the other. */
    pick: async (...modes) => { for (const value of modes) v.fire({ type: 'setMode', sid, value }); await flush(); },
    say: async (text) => { v.fire({ type: 'send', sid, text }); await flush(); },
    agent: () => created[created.length - 1],
    box: () => { const { mode: shown, modeNext } = v.tab(sid); return modeNext === undefined ? shown : [shown, modeNext]; },
    lines: () => since('note'), errors: () => since('error'),
    runs: () => created.slice(from).map((a) => [a.o.permissionMode || a.o.sandboxMode, a.sent.map(String)]),
    says: (word, changed = true) => c.agent().emit({ kind: 'mode', mode: word, changed }),
    works: (on = true) => c.agent().emit({ kind: 'background', tasks: on ? [TASK] : [] }),
    saved: () => m.memento._dump()[STATE].sessions.find((x) => x.id === sid).mode,
  };
  if (mode) await c.pick(mode);
  if (first) await c.say(first);
  c.lines(); c.errors();
  return c;
}
/** `run` while Claude Code refuses the modes of `words`, each with its words. */
async function refusing(words, run) {
  knobs.refuses = words;
  try { await run(); } finally { delete knobs.refuses; }
}

async function theChat() {
  await check('at rest: the next message goes to a new process, in Bypass, on the same conversation, with nothing said', async () => {
    const c = await chat(), a = c.agent(), id = c.s.agentSessionId; await c.pick(BYPASS);
    same([c.box(), a.modes, a.disposed], [BYPASS, [BYPASS], false], 'the box says Bypass; the process is asked all the same');
    await c.say('two'); await c.say('three');
    same([c.runs(), a.disposed, c.agent().o.resume, !!id, c.box(), c.lines(), c.errors()], [[['default', ['one']], [BYPASS, ['two', 'three']]], true, id, true, BYPASS, [], []]);
  });
  await check('… which goes on with what an Always allowed for the session; a restart for another reason doesn\'t, with Bypass waiting or not', async () => {
    for (const [picks, key, grants] of [[true, false, GRANTS], [true, true, undefined], [false, true, undefined]]) {
      const c = await chat(), what = JSON.stringify([picks, key]); c.agent().emit({ kind: 'granted', updates: ALLOWED }); c.works();
      if (picks) await c.pick(BYPASS);
      if (key) c.s.keyChanged = () => true;
      c.lines(); await c.say('two');
      same([c.runs().length, c.agent().o.permissionMode, c.agent().o.grants], [2, picks ? BYPASS : 'default', grants], what);
      same(c.lines().slice(-1), [key ? RESTARTED : ENDED], what);
    }
  });
  await check('Bypass, and another mode before the next message: the process there goes on', async () => {
    const c = await chat(); await c.pick(BYPASS); await c.pick('acceptEdits'); await c.say('two');
    same([c.runs(), c.agent().modes, c.box(), c.lines()], [[['default', ['one', 'two']]], [BYPASS, 'acceptEdits'], 'acceptEdits', []]);
  });
  await check('a process that was started in Bypass can come back to it', async () => {
    const c = await chat({ mode: BYPASS }); await c.pick('default'); await c.pick(BYPASS); await c.say('hold two'); await c.pick('plan'); await c.pick(BYPASS);
    same([c.runs(), c.agent().modes, c.box(), c.lines()], [[[BYPASS, ['one', 'hold two']]], ['default', BYPASS, 'plan', BYPASS], BYPASS, []]);
  });
  await check('in the middle of work: the box says what runs until it is done, and the chat says why, once', async () => {
    const c = await chat({ first: 'hold one' }); await c.pick(BYPASS);
    same([c.box(), c.lines(), c.saved()], [['default', BYPASS], [WAITS], BYPASS]);
    same(c.v.events(c.sid).filter((e) => e.kind === 'note').pop().aside, true, 'what Claude is writing stays in view');
    await c.pick(BYPASS); same([c.box(), c.lines()], [['default', BYPASS], []], 'picked again');
    await c.say('hold two'); c.agent().finish(); await flush();
    same([c.runs(), c.box()], [[['default', ['hold one', 'hold two']]], ['default', BYPASS]], 'a message sent meanwhile is a part of that work');
    c.agent().finish(); await flush(); same([c.box(), c.lines()], [BYPASS, []], 'it is done');
    await c.say('three'); same([c.runs().slice(1), c.lines(), c.errors()], [[[BYPASS, ['three']]], [], []]);
  });
  await check('… and Stop, as that line says, then a message', async () => {
    const c = await chat({ first: 'hold one' }); await c.pick(BYPASS); c.v.fire({ type: 'stop', sid: c.sid }); await flush(); same(c.box(), BYPASS);
    await c.say('two'); same(c.runs(), [['default', ['hold one']], [BYPASS, ['two']]]);
  });
  await check('… with a message queued, before the pick or after it: that goes next in the process there, also after Stop, so the line says with nothing queued', async () => {
    for (const before of [true, false]) {
      const c = await chat({ first: 'hold one' }); if (before) await c.say('hold two');
      await c.pick(BYPASS); if (!before) await c.say('hold two'); same([c.box(), c.lines()], [['default', BYPASS], [WAITS]]);
      c.v.fire({ type: 'unqueue', sid: c.sid, qid: c.v.events(c.sid).find((e) => e.text === 'hold two').qid }); await flush(); c.v.fire({ type: 'stop', sid: c.sid }); await flush();
      await c.say('two'); same([c.box(), c.runs().slice(1), c.lines()], [BYPASS, [[BYPASS, ['two']]], []], 'taken back, and then as the line says');
    }
  });
  await check('a process that has crashed: Bypass waits for nothing, and the next one is given what it is after any crash', async () => {
    for (const before of [true, false]) {
      const c = await chat({ first: 'hold one' }), a = c.agent(); a.emit({ kind: 'granted', updates: ALLOWED }); c.works();
      if (before) await c.pick(BYPASS);
      a.ended = true; a.emit({ kind: 'error', text: 'it crashed' }); a.emit({ kind: 'busy', busy: false }); await flush(); c.lines();
      if (!before) await c.pick(BYPASS);
      // a command that it ran in the background has ended too, or runs on by itself (after a kill): no message ends it
      same([c.box(), c.lines()], [BYPASS, []], 'and it says of none that the next message ends it');
      await c.say('two'); same([c.runs().slice(1), c.agent().o.grants, c.lines()], [[[BYPASS, ['two']]], undefined, []]);
    }
  });
  await check('the box says whichever mode runs', async () => {
    for (const mode of ['acceptEdits', 'plan', 'auto']) {
      const c = await chat({ mode, first: 'hold one' }); await c.pick(BYPASS); same([c.box(), c.lines()], [[mode, BYPASS], [WAITS]]);
    }
    const c = await chat({ first: 'hold one' }); c.says('dontAsk'); await c.pick(BYPASS); same(c.box(), ['dontAsk', BYPASS], 'one that the footer has no name for');
  });
  await check('picked again after another mode, it is said again', async () => {
    const c = await chat({ first: 'hold one' }); for (const [mode, box, lines] of [[BYPASS, ['default', BYPASS], [WAITS]], ['plan', 'plan', []], [BYPASS, ['plan', BYPASS], [WAITS]]]) { await c.pick(mode); same([c.box(), c.lines()], [box, lines], mode); }
  });
  await check('work in the background, which the new process ends', async () => {
    const c = await chat(); c.works(); await c.pick(BYPASS);
    same([c.box(), c.lines()], [['default', BYPASS], [WAITS_BEHIND]]);
    await c.say('two'); same([c.runs().slice(1), c.box(), c.lines()], [[[BYPASS, ['two']]], BYPASS, [ENDED]]);
  });
  await check('… which is over by then', async () => {
    const c = await chat(); c.works(); await c.pick(BYPASS); c.works(false); await flush(); same([c.box(), c.lines()], [BYPASS, [WAITS_BEHIND]]);
    await c.say('two'); same([c.runs().slice(1), c.lines()], [[[BYPASS, ['two']]], []]);
  });
  await check('… and in the middle of work too', async () => {
    const c = await chat({ first: 'hold one' }); c.works(); await c.pick(BYPASS); same([c.box(), c.lines()], [['default', BYPASS], [WAITS_BOTH]]);
    c.agent().finish(); await flush(); same(c.box(), ['default', BYPASS], 'the work in the background goes on');
    await c.say('two'); same([c.runs().slice(1), c.lines()], [[[BYPASS, ['two']]], [ENDED]]);
  });
  await check('a turn that begins by itself once Bypass waits, in the process there: it is said then, and once', async () => {
    const c = await chat(); await c.pick(BYPASS); same([c.box(), c.lines()], [BYPASS, []], 'at rest');
    c.agent().begin('hold: a word of another chat'); await flush(); same([c.box(), c.lines()], [['default', BYPASS], [WAITS]]);
    c.agent().finish(); await flush(); same([c.box(), c.lines()], [BYPASS, []], 'at rest again');
    c.agent().begin('hold: and another'); await flush(); same([c.box(), c.lines()], [['default', BYPASS], []]);
  });
  await check('work in the background that begins once Bypass waits: that the next message ends it is said too, and once', async () => {
    const c = await chat({ first: 'hold one' }); await c.pick(BYPASS); same(c.lines(), [WAITS]);
    c.works(); same(c.lines(), [WAITS_BOTH]); c.works(false); c.works(); same(c.lines(), []);
    c.agent().finish(); await flush(); c.agent().begin('hold: a command ended'); await flush(); same([c.box(), c.lines()], [['default', BYPASS], []]);
    const d = await chat(); await d.pick(BYPASS); d.works(); same([d.box(), d.lines()], [['default', BYPASS], [WAITS_BEHIND]], 'in no turn');
  });
  await check('nothing of all that is said before Claude Code has answered, as it may refuse Bypass for good', async () => {
    for (const [why, box, lines] of [[DISABLED, 'default', []], ['', ['default', BYPASS], [WAITS_BOTH]]]) {
      const c = await chat(); let tell; const words = new Promise((r) => { tell = r; });
      await refusing({ [BYPASS]: words }, async () => {
        await c.pick(BYPASS); c.agent().begin('hold: a command ended'); c.works(); await flush(); same([c.box(), c.lines()], [['default', BYPASS], []]);
        tell(why); await flush();
      });
      same([c.box(), c.lines()], [box, lines], why);
    }
  });
  await check('the process goes to another mode by itself while Bypass waits: the box follows it', async () => {
    const c = await chat({ first: 'hold one' }); await c.pick(BYPASS); const at = [];
    for (const word of ['acceptEdits', 'plan', 'default']) { c.says(word); at.push([c.box(), structuredClone(c.s.inMode)]); }
    // for a turn that goes on in another process (note 232): in Bypass, picked since; and in the middle of a plan in that, and then in Bypass
    same(at, [[['acceptEdits', BYPASS], null], [['plan', BYPASS], { mode: 'plan', was: 'acceptEdits', from: BYPASS }], [['default', BYPASS], null]]);
  });
  await check('the Permissions tab says the mode that runs too', async () => {
    const c = await chat({ first: 'hold one' }), said = () => c.m.perch.permissionsTabOf(c.sid).mode; await c.pick(BYPASS);
    same(said(), 'default'); c.agent().finish(); await flush(); same(said(), BYPASS);
  });
  await check('a mode refused for good: the box goes back, saved so, and Claude Code\'s reason stands in the chat', async () => {
    for (const [value, why] of [['auto', NO_AUTO], [BYPASS, DISABLED]]) {
      await refusing({ [value]: why }, async () => {
        const c = await chat({ mode: 'acceptEdits' }); await c.pick(value);
        same([c.box(), c.saved(), c.errors(), c.lines()], ['acceptEdits', 'acceptEdits', [`could not set mode: ${why}`], []], value);
        await c.say('two'); same([c.runs(), c.box()], [[['acceptEdits', ['one', 'two']]], 'acceptEdits'], value);
      });
    }
  });
  await check('… with where the process went by itself, which a turn that goes on in another one goes by', async () => {
    const c = await chat({ first: 'hold one' }), is = () => structuredClone([c.s.mode, c.s.inMode, c.s.afterPlan]); c.says('plan'); c.s.afterPlan = 'acceptEdits'; const was = is();
    await refusing({ auto: NO_AUTO }, () => c.pick('auto')); same([is(), was[1]], [was, { mode: 'plan', was: 'default', from: 'default' }]);
    await refusing({ auto: NO_AUTO }, () => c.pick('acceptEdits', 'auto')); same(is(), ['acceptEdits', null, ''], 'the first of two is taken: a pick comes before all that');
  });
  await check('… refused where Bypass waited: to the mode that runs, not to that Bypass, as another was picked since', async () => {
    // `itself`: where the process went by itself, before Bypass was picked, or since
    for (const [mode, itself, since, back] of [['acceptEdits', '', '', 'acceptEdits'], ['default', 'plan', '', 'plan'], ['default', '', 'plan', 'plan'], ['default', 'dontAsk', '', 'default']]) {
      const c = await chat({ mode }), what = JSON.stringify([mode, itself, since]); if (itself) c.says(itself); await c.pick(BYPASS); same(c.box(), BYPASS);
      if (since) { c.says(since); c.s.afterPlan = 'auto'; }
      await refusing({ auto: NO_AUTO }, () => c.pick('auto'));
      same([c.box(), c.saved(), c.errors(), c.lines()], [back, back, [`could not set mode: ${NO_AUTO}`], []], what);
      same([c.s.inMode, c.s.afterPlan], [null, ''], `${what}: nor to Bypass after that, in a turn that goes on in another process`);
      await c.say('two'); same(c.runs(), [[mode, ['one', 'two']]], `${what}: the process there goes on`);
    }
    // … but one that is on is
    const c = await chat({ mode: BYPASS }); await c.pick('plan'); await refusing({ auto: NO_AUTO }, () => c.pick(BYPASS, 'auto')); same([c.box(), c.errors().length], [BYPASS, 1]);
  });
  await check('a mode that it takes: what the process says of its own before it answers stays', async () => {
    const c = await chat({ first: 'hold one' }); let tell; const words = new Promise((r) => { tell = r; });
    knobs.saysModes = false;
    await refusing({ acceptEdits: words }, async () => { await c.pick('acceptEdits'); c.says('plan'); tell(''); await flush(); });
    knobs.saysModes = true;
    same(structuredClone([c.s.mode, c.s.inMode]), ['acceptEdits', { mode: 'plan', was: 'default', from: 'acceptEdits' }]);
  });
  await check('modes picked before Claude Code has answered the first: the last that it takes holds', async () => {
    const held = () => { let tell; const words = new Promise((r) => { tell = r; }); return { words, tell }; };
    for (const [autoNo, bypassNo, order, stays, lines] of [
      [NO_AUTO, DISABLED, ['auto', BYPASS], 'acceptEdits', []], [NO_AUTO, DISABLED, [BYPASS, 'auto'], 'acceptEdits', []],
      ['', DISABLED, ['auto', BYPASS], 'auto', []], [NO_AUTO, '', ['auto', BYPASS], ['acceptEdits', BYPASS], [WAITS]],
      // a Bypass that only waits is none to go back to, and nothing is said of it then
      [NO_AUTO, '', [BYPASS, 'auto'], 'acceptEdits', []], ['', '', [BYPASS, 'auto', BYPASS], ['auto', BYPASS], [WAITS]],
      ['', '', [BYPASS, 'acceptEdits'], 'acceptEdits', []],
    ]) {
      const c = await chat({ mode: 'acceptEdits', first: 'hold one' }), auto = held(), bypass = held(), what = JSON.stringify([autoNo, bypassNo, order]);
      await refusing({ auto: auto.words, [BYPASS]: bypass.words }, async () => {
        await c.pick(...order); same(c.lines(), [], `${what}: nothing is answered yet`);
        for (const mode of order) { if (mode === 'auto') auto.tell(autoNo); else if (mode === BYPASS) bypass.tell(bypassNo); await flush(); }
      });
      same([c.box(), c.lines()], [stays, lines], what);
    }
  });
  await check('a process let go before it answers: the next one starts in the mode', async () => {
    const c = await chat(); let tell; const words = new Promise((r) => { tell = r; });
    await refusing({ auto: words }, async () => { await c.pick('auto'); c.s.restart(); tell(NO_AUTO); await flush(); });
    await c.say('two'); same([c.runs().slice(1), c.box(), c.errors()], [[['auto', ['two']]], 'auto', []]);
  });
  await check('Codex takes each from its next turn', async () => {
    const c = await chat({ kind: 'codex', first: 'hold one' }), was = c.box(); await c.pick('danger-full-access');
    same([was, c.box(), c.agent().modes, c.lines()], ['workspace-write', 'danger-full-access', ['danger-full-access'], []]);
    c.agent().finish(); await flush(); await c.say('two'); same([c.runs().length, c.agent().sent.map(String)], [1, ['hold one', 'two']]);
  });
}

(async () => {
  await process_();
  await theChat();

  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('BYPASS OK');
})().catch((e) => { console.error(e.check ? `${e.check}:` : '', e); process.exit(1); });
