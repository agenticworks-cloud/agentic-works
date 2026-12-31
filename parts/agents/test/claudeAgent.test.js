'use strict';
// What Perch answers Claude Code's permission callback (canUseTool), for each choice the user makes in a tab.
// a run that stops before it prints 'CLAUDE AGENT OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
// run from inside an Agentic Works tab, this process inherits that tab's topic rule file; the tests below name one where
// they mean one, so they start without it
delete process.env.AGENTIC_WORKS_TOPIC_RULE;
// the look for held values also asks an older version's windows, in the home's folder: a home of the test's, never this machine's (note 131)
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'claudeagent-home-'));
const assert = require('assert');
const { permissionResult, secretHooks, mergeSettings } = require('../src/claudeAgent.js');

const ask = { questions: [{ question: 'Proceed?', options: [{ label: 'Yes' }, { label: 'No' }] }] };
const cmd = { command: 'ls' };

// A "no" from the user ends the turn, as it does in Claude Code's own terminal: without interrupt the model goes on
// working on its own after the refusal, and the tab spins until Stop.
assert.deepStrictEqual(permissionResult('Bash', cmd, { decision: 'deny' }), { behavior: 'deny', message: 'Denied by user in perch', interrupt: true }, 'Deny ends the turn');
assert.deepStrictEqual(permissionResult('AskUserQuestion', ask, { decision: 'deny' }), { behavior: 'deny', message: 'The user did not answer.', interrupt: true }, 'Skip ends the turn');

// A refusal Perch makes itself, not the user (the tab restarted or closed), says why and does not interrupt:
// the process is going away anyway.
assert.deepStrictEqual(permissionResult('Bash', cmd, { decision: 'deny', message: 'session closed' }), { behavior: 'deny', message: 'session closed' }, 'a refusal of Perch\'s own does not interrupt');

// Answers and allows carry on, an answer of "No" included: the model is meant to act on it.
assert.deepStrictEqual(permissionResult('AskUserQuestion', ask, { decision: 'answer', answers: { 'Proceed?': 'No' } }),
  { behavior: 'allow', updatedInput: { questions: ask.questions, answers: { 'Proceed?': 'No' } } }, 'an answer goes back in the tool\'s input');
assert.deepStrictEqual(permissionResult('Bash', cmd, { decision: 'allow' }), { behavior: 'allow', updatedInput: cmd });
assert.deepStrictEqual(permissionResult('Bash', cmd, { decision: 'always' }, [{ type: 'addRules' }]), { behavior: 'allow', updatedInput: cmd, updatedPermissions: [{ type: 'addRules' }] });

// ---- The working indicator. Claude Code can go straight from one turn into another without going idle: a background task's
// notification, queued during the turn, runs as soon as the turn's result is out (seen 2026-11-19 on devbox: a background
// command finished while the user's message was being answered). Its own word, running or idle, decides; a result alone
// does not end the work while it says running.
{
  const { ClaudeAgent } = require('../src/claudeAgent.js');
  const P = ClaudeAgent.prototype;
  const make = () => { const out = []; const a = { live: '', waiting: [], running: false, pending: 0, lastCost: null, emit: (e) => out.push(e), _context() {}, _taken: P._taken, _answered: P._answered, _retract: P._retract, _fellBack: P._fellBack, _settle: P._settle, _state: P._state }; return { a, out, say: (m) => P._onMessage.call(a, m) }; };
  const busy = (out) => out.filter((e) => e.kind === 'busy').map((e) => e.busy);
  const state = (s) => ({ type: 'system', subtype: 'session_state_changed', state: s });
  const result = { type: 'result', subtype: 'success' };

  // the user's message is answered, and the notification's turn follows without a pause: working throughout, then idle
  let t = make(); t.a.running = true; t.a.pending = 1;
  t.say(state('running')); t.say(result);
  assert.deepStrictEqual(busy(t.out), [], 'the result of one turn, with Claude Code still running: still working');
  t.say(result); t.say(state('idle'));
  assert.deepStrictEqual(busy(t.out), [false], 'idle when Claude Code says idle');

  // the usual case: idle follows the result, once
  t = make(); t.a.running = true; t.a.pending = 1;
  t.say(state('running')); t.say(result); t.say(state('idle'));
  assert.deepStrictEqual(busy(t.out), [false]);

  // an older CLI that says nothing of its state: the result ends the turn, as before
  t = make(); t.a.running = true; t.a.pending = 1;
  t.say(result);
  assert.deepStrictEqual(busy(t.out), [false], 'without the state words, the result decides');
}

// ---- note 221: a turn's line carries the id of the turn's last message, for a fork up to it
{
  const { ClaudeAgent } = require('../src/claudeAgent.js');
  const P = ClaudeAgent.prototype;
  const out = [], a = { live: '', waiting: [], running: true, pending: 2, lastCost: null, replaced: new Map(), emit: (e) => out.push(e), _context() {}, _taken: P._taken, _answered: P._answered, _retract: P._retract, _fellBack: P._fellBack, _settle: P._settle, _state: P._state };
  const say = (m) => P._onMessage.call(a, m), m = (type, uuid, content, sub) => ({ type, uuid, session_id: 's-1', parent_tool_use_id: sub || null, message: { content } });
  say(m('assistant', 'a1', [{ type: 'tool_use', id: 't1', name: 'Bash', input: {} }]));
  say(m('user', 'r1', [{ type: 'tool_result', tool_use_id: 't1', content: 'x' }]));
  say(m('assistant', 'a2', [{ type: 'text', text: 'done' }]));
  say(m('assistant', 'z9', [{ type: 'text', text: 'from a sub-agent' }], 't1'));
  say({ type: 'result', subtype: 'success', session_id: 's-1' });
  const r = out.filter((e) => e.kind === 'result').pop();
  assert.deepStrictEqual([r.at, r.session], ['a2', 's-1'], "the main conversation's last message, not a sub-agent's");
  assert.deepStrictEqual(out.filter((e) => e.kind === 'text').map((e) => [e.text, e.sub]), [['done', undefined], ['from a sub-agent', true]]);
  say({ type: 'result', subtype: 'error_during_execution', session_id: 's-1' });
  assert.strictEqual(out.filter((e) => e.kind === 'result').pop().at, undefined, 'a turn that streamed nothing has none');
}

// ---- Background tasks: Claude Code says which run on between turns (a command started in the background, a backgrounded
// agent), and each time the set changes. Perch shows them, so a tab with a run going does not look idle (seen 2026-11-19:
// a release-gate run went on for minutes after the turn that started it, and the tab showed nothing).
{
  const { ClaudeAgent } = require('../src/claudeAgent.js');
  const P = ClaudeAgent.prototype, out = [];
  const a = { live: '', waiting: [], running: false, pending: 0, lastCost: null, emit: (e) => out.push(e), _context() {}, _settle: P._settle, _state: P._state, _tasks: P._tasks, _taken: P._taken, _answered: P._answered, _retract: P._retract, _fellBack: P._fellBack };
  const say = (m) => P._onMessage.call(a, m);
  const bg = () => out.filter((e) => e.kind === 'background').pop();
  const real = Date.now; let now = 1000; Date.now = () => now;
  try {
    say({ type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_id: 't1', task_type: 'local_bash', description: 'Run the gate live and upload' }, { task_id: 'w1', task_type: 'local_bash', description: 'watch', ambient: true }] });
    assert.deepStrictEqual(bg(), { kind: 'background', tasks: [{ id: 't1', type: 'local_bash', description: 'Run the gate live and upload', since: 1000 }] }, 'the live tasks, housekeeping left out, each with when it was first seen');
    now = 5000;
    say({ type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_id: 't1', task_type: 'local_bash', description: 'Run the gate live and upload' }, { task_id: 'a1', task_type: 'local_agent', description: 'Final review' }] });
    assert.deepStrictEqual(bg().tasks.map((t) => [t.id, t.since]), [['t1', 1000], ['a1', 5000]], 'a task already running keeps its start');
    say({ type: 'system', subtype: 'background_tasks_changed', tasks: [] });
    assert.deepStrictEqual(bg(), { kind: 'background', tasks: [] }, 'all finished: none');
  } finally { Date.now = real; }
}

// ---- A tool call says whether a sub-agent made it: the workflow phase follows the main conversation only (note 252)
{
  const { ClaudeAgent } = require('../src/claudeAgent.js');
  const P = ClaudeAgent.prototype, out = [];
  const a = { live: '', waiting: [], running: false, pending: 0, lastCost: null, emit: (e) => out.push(e), _context() {}, _settle: P._settle, _state: P._state, _tasks: P._tasks, _taken: P._taken, _answered: P._answered, _retract: P._retract, _fellBack: P._fellBack };
  const say = (m) => P._onMessage.call(a, m);
  const call = (id) => ({ type: 'tool_use', id, name: 'Skill', input: { skill: 'trivialpowers:writing-plans' } });
  say({ type: 'assistant', parent_tool_use_id: null, message: { content: [call('m1')] } });
  say({ type: 'assistant', parent_tool_use_id: 'task-1', message: { content: [call('s1')] } });
  assert.deepStrictEqual(out.filter((e) => e.kind === 'tool_use').map((e) => [e.id, e.sub]), [['m1', false], ['s1', true]]);
}

// ---- A "no" from the user stops the session's work, as Stop does. The refusal by itself ends only the turn that asked:
// sub-agents working in the background go on, Claude Code says running for as long as they do, and the tab showed working
// long after the user had said no (seen live 2026-11-28 on Claude Code 2.1.332: a question skipped while a sub-agent worked
// left the tab working until the agent had finished; with the stop, it was idle 25 ms after the skip). Claude Code is asked
// to stop, and has said it did, before it is given the refusal: what stops is the turn that asked and the background work,
// never the turn of a message queued behind the card, which runs next as before.
const refusals = (async () => {
  const { ClaudeAgent } = require('../src/claudeAgent.js');
  const P = ClaudeAgent.prototype;
  const stops = (log) => ({ interrupt: async () => { log.push('stop asked'); await new Promise((r) => setTimeout(r, 5)); log.push('stop answered'); return { still_queued: [] }; } });
  // a tab with a card for the user: `answer` is their choice (or a refusal of Perch's own); `log` is what happened, in order
  const card = (answer, query, meanwhile) => {
    const log = [];
    const a = { emit: (e) => log.push(e.kind), opts: { askPermission: async () => { if (meanwhile) meanwhile(); return answer; } }, _stop: P._stop };
    a.query = query === undefined ? stops(log) : query;
    return { log, ask: (tool, input, o) => P._ask.call(a, tool, input, o || {}).then((r) => { log.push('refusal given'); return r; }) };
  };

  let c = card({ decision: 'deny' });
  assert.deepStrictEqual(await c.ask('AskUserQuestion', ask), { behavior: 'deny', message: 'The user did not answer.', interrupt: true });
  assert.deepStrictEqual(c.log, ['question', 'stop asked', 'stop answered', 'refusal given'], 'Skip: Claude Code is asked to stop, and has answered, before it is given the refusal');
  c = card({ decision: 'deny' });
  assert.deepStrictEqual(await c.ask('Bash', cmd), { behavior: 'deny', message: 'Denied by user in perch', interrupt: true });
  assert.deepStrictEqual(c.log, ['permission', 'stop asked', 'stop answered', 'refusal given'], 'Deny: the same');

  // anything but the user's no leaves the work alone: an answer, an allow, and a refusal of Perch's own (the tab restarted or closed)
  for (const [tool, input, answer] of [['AskUserQuestion', ask, { decision: 'answer', answers: { 'Proceed?': 'No' } }], ['Bash', cmd, { decision: 'allow' }], ['Bash', cmd, { decision: 'always' }], ['Bash', cmd, { decision: 'deny', message: 'session closed' }]]) {
    c = card(answer); await c.ask(tool, input);
    assert.ok(!c.log.includes('stop asked'), JSON.stringify(answer) + ' stops nothing');
  }

  // a card Claude Code has taken back (its turn was stopped while the card was open: `signal` says so) is reported, so the
  // tab can settle it (note 215), and a "no" that meets it must not stop whatever is running by then
  const taken = new AbortController();
  c = card({ decision: 'deny' }, undefined, () => taken.abort());
  await c.ask('AskUserQuestion', ask, { signal: taken.signal });
  assert.deepStrictEqual(c.log, ['question', 'taken_back', 'refusal given'], 'taken back: reported once, and a "no" on it stops nothing');
  {
    // a tab that settles what is taken back: its own refusal releases the wait, as the host's does
    const tab = (askPermission) => {
      const seen = [], stopped = []; let release;
      const a = { emit: (e) => { seen.push(e); if (e.kind === 'taken_back') release({ decision: 'deny', message: 'card taken back' }); }, opts: { askPermission: askPermission || (() => new Promise((r) => { release = r; })) }, query: stops(stopped), _stop: P._stop };
      return { a, seen, stopped };
    };
    // taken back while the card waits: reported with that card's id, and nothing stopped
    const later = new AbortController(), t1 = tab();
    const wait = P._ask.call(t1.a, 'Bash', cmd, { signal: later.signal });
    await new Promise((r) => setImmediate(r));
    assert.deepStrictEqual(t1.seen.map((e) => e.kind), ['permission'], 'the card waits');
    later.abort();
    assert.deepStrictEqual(await wait, { behavior: 'deny', message: 'card taken back' });
    assert.deepStrictEqual([t1.seen.map((e) => e.kind), t1.seen[1].id === t1.seen[0].id, t1.stopped], [['permission', 'taken_back'], true, []], 'the card it took back, once, and no stop asked');
    // already taken back when it reaches the tab: reported after the card, so the tab has it to settle
    const gone = new AbortController(); gone.abort(); const t2 = tab();
    await P._ask.call(t2.a, 'AskUserQuestion', ask, { signal: gone.signal });
    assert.deepStrictEqual([t2.seen.map((e) => e.kind), t2.stopped], [['question', 'taken_back'], []]);
    // answered first: a later stop of the turn takes nothing back
    const after = new AbortController(), t3 = tab(async () => ({ decision: 'allow' }));
    await P._ask.call(t3.a, 'Bash', cmd, { signal: after.signal });
    after.abort();
    assert.deepStrictEqual(t3.seen.map((e) => e.kind), ['permission'], 'an answered card is not taken back');
  }

  // a Claude Code that cannot be asked to stop, or says no: the refusal goes back all the same, and ends the turn as before
  c = card({ decision: 'deny' }, { interrupt: async () => { throw new Error('unsupported'); } });
  assert.strictEqual((await c.ask('Bash', cmd)).interrupt, true, 'a stop that fails does not hold the refusal back');
  c = card({ decision: 'deny' }, null);
  assert.strictEqual((await c.ask('Bash', cmd)).interrupt, true, 'no session to stop');

  // one that never answers the stop: the wait has an end, so the refusal still goes back
  const guard = setTimeout(() => { console.error('a stop that is never answered held the refusal back'); process.exit(1); }, 3000);
  const t0 = Date.now();
  await P._stop.call({ query: { interrupt: () => new Promise(() => {}) } }, 40);
  clearTimeout(guard);
  assert.ok(Date.now() - t0 >= 30, 'the stop is waited for');
})();

// ---- The gateway's address, re-checked at each tab start: the first of the company's addresses that answers, else the file's
(async () => {
  await refusals;
  const { resolveGatewayTarget } = require('../src/claudeAgent.js');
  const A = 'https://a.example.com', B = 'https://b.example.com', FILE = 'https://file.example.com';
  const asked = [];
  const onlyB = async (url) => { asked.push(url); if (url.startsWith(B)) return { ok: false, status: 404, text: async () => '' }; throw new TypeError('fetch failed'); };
  const none = async () => { throw new TypeError('fetch failed'); };
  const probed = [];
  assert.strictEqual(await resolveGatewayTarget({ target: FILE, candidates: [A, B], key: 'k' }, { fetch: onlyB, onProbed: (u) => probed.push(u) }), B, 'the address that answers');
  assert.deepStrictEqual([asked, probed], [[A + '/v1/models', B + '/v1/models'], [B]]);
  assert.strictEqual(await resolveGatewayTarget({ target: FILE, candidates: [A, B], key: 'k' }, { fetch: none, onProbed: (u) => probed.push(u) }), FILE, 'none answers: the file\'s');
  assert.deepStrictEqual(probed, [B], 'no probe answered: no hook');
  assert.strictEqual(await resolveGatewayTarget({ target: FILE, candidates: [], key: 'k' }, { fetch: onlyB }), FILE, 'no candidates: the file\'s');
  assert.strictEqual(await resolveGatewayTarget({ target: FILE }, { fetch: onlyB }), FILE);

  // ---- a rename goes through the running process, which keeps the name and writes it again after each turn; a name
  // written to the transcript from outside is replaced by the process's own at the end of the next turn (Sean, 2026-11-29)
  {
    const { ClaudeAgent } = require('../src/claudeAgent.js');
    const sent = [];
    const query = { renameSession: async (title, sid) => { sent.push([title, sid]); } };
    const a = { query, alive: true, sessionId: 's-1' };
    assert.strictEqual(await ClaudeAgent.prototype.rename.call(a, 'works2'), true);
    assert.deepStrictEqual(sent, [['works2', 's-1']], 'asked of the process, for its own session');
    for (const [o, why] of [[{ query, alive: false, sessionId: 's-1' }, 'the process has ended'], [{ query: null, alive: false, sessionId: null }, 'no process yet'],
      [{ query, alive: true, sessionId: null }, 'no session yet'], [{ query: {}, alive: true, sessionId: 's-1' }, 'an SDK without the call']]) {
      assert.strictEqual(await ClaudeAgent.prototype.rename.call(o, 'x'), false, why);
    }
    assert.strictEqual(sent.length, 1);
    const refused = { query: { renameSession: async () => { throw new Error('refused'); } }, alive: true, sessionId: 's-1' };
    await assert.rejects(ClaudeAgent.prototype.rename.call(refused, 'x'), /refused/, 'a refusal is the caller\'s to handle');
  }
  // ---- one task in the background stopped on its own (Sean, 2026-12-18: "do we have no way to stop background work?"):
  // Claude Code's stop_task, by the id it listed the task with. One it does not stop is said in its own words; a process
  // that has ended, or an SDK without the call, cannot be asked
  {
    const { ClaudeAgent } = require('../src/claudeAgent.js');
    const stop = (o, id) => ClaudeAgent.prototype.stopTask.call(o, id), asked = [];
    const query = { stopTask: async (id) => { asked.push(id); if (id === 'b9') throw new Error('No task found with ID: b9'); } };
    assert.deepStrictEqual(await stop({ query, alive: true }, 'b1'), { ok: true });
    assert.deepStrictEqual(asked, ['b1'], 'asked of the process, by the task\'s id');
    assert.deepStrictEqual(await stop({ query, alive: true }, 'b9'), { ok: false, why: 'No task found with ID: b9' }, 'refused: in Claude Code\'s words');
    assert.deepStrictEqual(await stop({ query, alive: false }, 'b1'), { ok: false, why: 'ended' }, 'the process has ended');
    for (const o of [{ query: null, alive: false }, { query: {}, alive: true }]) assert.deepStrictEqual(await stop(o, 'b1'), { ok: false, why: 'unsupported' }, 'no process yet, or an SDK without the call');
    assert.deepStrictEqual(asked, ['b1', 'b9'], 'none of those asked');
  }
  // a tool the tab's switches allow is answered without a card: a note says so. Not constructed (that starts the process): _ask on a plain object.
  {
    const events = []; let asked = 0;
    const mk = (autoAllow) => ({ opts: { askPermission: async () => { asked++; return { decision: 'allow' }; }, autoAllow }, emit: (e) => events.push(e), _stop: async () => {} });
    const { ClaudeAgent } = require('../src/claudeAgent.js');
    const ask = (a, tool, input) => ClaudeAgent.prototype._ask.call(a, tool, input, {});
    const a = mk((t) => (t === 'Edit' ? { from: '/git', rows: ['edit'] } : null));
    assert.deepStrictEqual(await ask(a, 'Edit', { file_path: '/git/w/a.js' }), { behavior: 'allow', updatedInput: { file_path: '/git/w/a.js' } });
    assert.strictEqual(asked, 0, 'no card'); assert.ok(events.some((e) => e.kind === 'allowed' && e.from === '/git'));
    assert.ok(!events.some((e) => e.kind === 'permission'), 'no permission event');
    await ask(a, 'Bash', { command: 'ls' }); assert.strictEqual(asked, 1, 'not allowed: the card');
    const q = { questions: [{ question: 'x', options: [] }] };
    const b = mk(() => ({ from: '/git', rows: [] }));
    b.opts.askPermission = async () => ({ decision: 'deny' });
    await ask(b, 'AskUserQuestion', q); assert.ok(events.some((e) => e.kind === 'question'), 'a question is never answered by a switch');
    await ask(b, 'AskUserQuestion', {}); assert.ok(!events.some((e) => e.kind === 'allowed' && e.tool === 'AskUserQuestion'), 'nor one that is malformed');
    const c = mk(() => { throw new Error('x'); });
    await ask(c, 'Edit', { file_path: '/a' }); assert.strictEqual(asked, 2, 'a throw asks');
  }
  // ---- an ask Claude Code routes to a person is never answered by a switch (note 710): the user's ask rule, a hook's ask,
  // a safety check (nested in a compound command's text too), a sandbox override, the classifier's hand-off, one that needs
  // the user or opens on No. A reason not known to be answerable asks too.
  {
    const { personOnly } = require('../src/claudeAgent.js');
    const rule = { source: 'userSettings', toolName: 'Bash', ruleContent: 'git push:*' };
    for (const [o, want, why] of [
      [{}, false, 'no reason given'],
      [{ decisionReasonType: 'mode' }, false, 'the mode asks'],
      [{ decisionReasonType: 'workingDir' }, false, 'outside the working folders'],
      [{ decisionReasonType: 'asyncAgent' }, false, 'a background agent'],
      [{ decisionReasonType: 'other' }, false, 'other'],
      [{ decisionReasonType: 'subcommandResults' }, false, 'a compound command, nothing nested'],
      [{ decisionReasonType: 'subcommandResults', decisionReason: '' }, false, 'a compound command, no text'],
      [{ decisionReasonType: 'subcommandResults', decisionReason: 'rm -rf of a folder outside the project' }, true, 'a nested safety check'],
      [{ decisionReasonType: 'rule' }, true, 'an ask rule'],
      [{ decisionReasonType: 'hook' }, true, 'a hook asked'],
      [{ decisionReasonType: 'safetyCheck', decisionReason: 'writes .git/hooks' }, true, 'a safety check'],
      [{ decisionReasonType: 'sandboxOverride' }, true, 'out of the sandbox'],
      [{ decisionReasonType: 'classifier' }, true, 'the classifier handed it to a person'],
      [{ decisionReasonType: 'permissionPromptTool' }, true, 'a reason not known to be answerable'],
      [{ decisionReasonType: 'someday' }, true, 'a reason this SDK does not have'],
      [{ decisionReasonType: 'mode', matchedAskRule: rule }, true, 'an ask rule riding on another reason'],
      [{ requiresUserInteraction: true }, true, 'the user must answer on the card'],
      [{ defaultToNo: true }, true, 'opens on No'],
      [{ requiresUserInteraction: false, defaultToNo: false, decisionReasonType: 'workingDir' }, false, 'both flags false'],
    ]) assert.strictEqual(personOnly(o), want, why);
    // but Claude Code's check of which file a tool writes is the switches' (Sean, 2026-12-01: "we have our own permission
    // configuration screen") when that file is on its lists, as Claude Code 2.1.332 has them: in a folder such as .git,
    // .vscode or .claude, or named as a .bashrc, .npmrc or lefthook.yml is; or a settings file, skill, agent or command in
    // a repository's .claude. Whether it is covered, with Edit and create files on, is for the switches to say. Any other
    // tool's, a command's included, still goes to a person, as does one that must or that opens on No
    const sensitive = { decisionReasonType: 'safetyCheck', decisionReason: 'Claude requested permissions to edit /git/w/.git/hooks/pre-commit which is a sensitive file.' };
    const settings = { decisionReasonType: 'safetyCheck', decisionReason: 'Claude requested permissions to write to /git/w/.claude/settings.json, but you haven\'t granted it yet.' };
    const at = (tool, p) => (tool === 'NotebookEdit' ? { notebook_path: p } : { file_path: p });
    const HOOK = '/git/w/.git/hooks/pre-commit', SETTINGS = '/git/w/.claude/settings.json';
    for (const [o, p] of [[sensitive, HOOK], [settings, SETTINGS]]) {
      for (const tool of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']) assert.strictEqual(personOnly(o, tool, at(tool, p)), false, `${tool}: the switches decide`);
      for (const tool of ['Bash', 'Read', 'Grep', 'WebFetch', 'mcp__x__write_file', undefined]) assert.strictEqual(personOnly(o, tool, at(tool, p)), true, `${tool}: a person`);
      for (const [more, why] of [[{ requiresUserInteraction: true }, 'needs the user'], [{ defaultToNo: true }, 'opens on No'], [{ matchedAskRule: rule }, 'an ask rule of the user\'s']]) {
        assert.strictEqual(personOnly({ ...o, ...more }, 'Edit', at('Edit', p)), true, `a write's safety check that ${why}: a person`);
      }
    }
    // a file on the lists, the path made plain and its names compared as Claude Code compares them (ı as i, ſ as s)
    const asks = (o, p) => personOnly(o, 'Write', { file_path: p });
    for (const p of ['/git/w/.vscode/tasks.json', '/git/w/.idea/workspace.xml', '/git/w/.husky/pre-commit', '/git/w/.cargo/config.toml',
      '/git/w/.devcontainer/devcontainer.json', '/git/w/.yarn/releases/y.cjs', '/git/w/.mvn/jvm.config', '/git/w/.config/git/config',
      '/git/w/.claude/hooks/x.sh', '/git/w/.claude/worktrees/w1/.git/hooks/x', '/git/w/.npmrc', '/git/w/lefthook.yml', '/git/w/.zshenv',
      '/git/w/.pnp.data.json', '/git/w/gradle/wrapper/gradle-wrapper.properties', '/git/w/pyrightconfig.json', '/git/w/.GIT/hooks/x',
      '/git/w/.zſhenv', '/git/w/.gıtmodules', '/git/w/.npmrc:x', '/git/w/.npmrc. ', '/git/w/.npm\u200drc', 'w/.git/config',
      '/git/w/sub/../.git/config', '/git/w/.claude', '/git/w/.claude/scheduled_tasks.json/x']) {
      assert.strictEqual(asks(sensitive, p), false, `${p}: on the lists`);
    }
    // not on them: Claude Code's mods and plugins, which it calls sensitive files too, and any reason this version lacks
    for (const p of ['/git/statusbar-mod/index.js', '/git/plugin/hooks/hooks.json', '/git/w/.claude/worktrees/w1/a.js', '/git/w/.claude/skills/s/SKILL.md',
      '/git/w/.git/../index.js', '/git/w/.claude/worktrees/../hooks/x', '/git/w/.npmrc.bak', '/git/w/.gitx/y', '/git/w/config/git/x',
      '/git/w/.config/other/x', '/git/w/.claude/scheduled_tasks.json']) {
      assert.strictEqual(asks(sensitive, p), true, `${p}: not on them: a person`);
    }
    for (const p of ['/git/w/.claude/settings.local.json', '/git/w/.claude/commands/x.md', '/git/w/.claude/agents/a.md', '/git/w/sub/.claude/skills/s/SKILL.md']) {
      assert.strictEqual(asks(settings, p), false, `${p}: a repository's settings, skill, agent or command`);
    }
    for (const p of ['/git/x/cc/settings.json', '/git/w/config/settings.json', '/etc/claude-code/managed-settings.json', '/git/w/.claude/hooks/x.sh',
      '/git/w/.claude/skills']) {
      assert.strictEqual(asks(settings, p), true, `${p}: not one of a repository's .claude: a person`);
    }
    assert.strictEqual(personOnly(sensitive, 'Write', {}), true, 'no file named');
    assert.strictEqual(personOnly(sensitive, 'Write'), true, 'no input');
    // those two texts only: a link on the way (the path it is held up on, a sentence after the check's own), a settings
    // file reached through a link, a suspicious Windows path, a check that did not finish (it has no text), or a check
    // this version does not have goes to a person
    for (const [o, p, why] of [
      [{ ...sensitive, blockedPath: '/home/lee/.ssh/rc' }, HOOK, 'held up on where a link leads'],
      [{ ...sensitive, decisionReason: `${sensitive.decisionReason} /git/w/hooks/pre-commit resolves through a symlink to /home/lee/.ssh/rc.` }, HOOK, 'a link sentence after it'],
      [{ ...settings, decisionReason: `${settings.decisionReason} The Claude Code settings file /home/lee/.claude/settings.json leads here through a link.` }, SETTINGS, 'a settings file through a link'],
      [{ decisionReasonType: 'safetyCheck', decisionReason: '/git/w/x resolves through a symlink to /home/lee/.bashrc, which is outside the allowed working directories' }, HOOK, 'a write carried out of the working folders'],
      [{ decisionReasonType: 'safetyCheck', decisionReason: 'Claude requested permissions to write to /git/w/.git/x::$DATA, which contains a suspicious Windows path pattern that requires manual approval.' }, HOOK, 'a suspicious Windows path'],
      [{ decisionReasonType: 'safetyCheck' }, HOOK, 'a check that did not finish'],
      [{ decisionReasonType: 'safetyCheck', decisionReason: 'writes .git/hooks' }, HOOK, 'a check this version does not have'],
      [{ ...sensitive, decisionReason: `Also: ${sensitive.decisionReason}` }, HOOK, 'its words not at the start'],
    ]) assert.strictEqual(personOnly(o, 'Write', { file_path: p }), true, why);

    const { ClaudeAgent } = require('../src/claudeAgent.js');
    delete process.env.CLAUDE_CONFIG_DIR;   // the tab's environment says where Claude Code's folder is, below
    const told = []; let cards = 0;
    const a = { opts: { askPermission: async () => { cards++; return { decision: 'allow' }; }, autoAllow: (t, i, o) => { told.push(o); return { from: '/git', rows: ['shell'] }; } }, emit: () => {}, _stop: async () => {},
      query: { listPermissionRules: async () => ({ state: { rules: [] } }) } };   // no ask rule of the user's (askRules.test.js)
    const ask = (o) => ClaudeAgent.prototype._ask.call(a, 'Bash', { command: 'cat x' }, o);
    await ask({ decisionReasonType: 'safetyCheck', decisionReason: 'reads a secret' });
    assert.deepStrictEqual([cards, told.length], [1, 0], 'routed to a person: the card, and the switches are not asked');
    await ask({ decisionReasonType: 'workingDir', blockedPath: '/home/lee/.ssh/id_rsa' });
    assert.deepStrictEqual([cards, told], [1, [{ blockedPath: '/home/lee/.ssh/id_rsa', claudeDir: undefined }]], 'answerable: the switches are asked, given the path Claude Code is held up on');
    // a write's safety check: the switches are asked about that file; their no is the card
    const hook = { file_path: HOOK, content: 'x' };
    told.length = 0;
    const res = await ClaudeAgent.prototype._ask.call(a, 'Write', hook, sensitive);
    assert.deepStrictEqual([res, cards, told], [{ behavior: 'allow', updatedInput: hook }, 1, [{ blockedPath: undefined, claudeDir: undefined }]], 'a write\'s safety check: the switches answer it');
    await ClaudeAgent.prototype._ask.call(a, 'Write', { file_path: '/git/statusbar-mod/index.js', content: 'x' }, { ...sensitive, decisionReason: 'Claude requested permissions to edit /git/statusbar-mod/index.js which is a sensitive file.' });
    assert.deepStrictEqual([cards, told.length], [2, 1], 'a file not on the lists: the card, and the switches are not asked');
    await ClaudeAgent.prototype._ask.call(a, 'Write', hook, { ...sensitive, blockedPath: '/home/lee/.ssh/rc' });
    assert.deepStrictEqual([cards, told.length], [3, 1], 'held up on where a link leads: the card, and the switches are not asked');
    // the switches are told where the tab's Claude Code keeps its own folder, as its environment says
    a.opts.env = { CLAUDE_CONFIG_DIR: 'cc' };
    await ClaudeAgent.prototype._ask.call(a, 'Write', hook, sensitive);
    assert.deepStrictEqual(told[1], { blockedPath: undefined, claudeDir: 'cc' });
    a.opts.autoAllow = () => null;
    await ClaudeAgent.prototype._ask.call(a, 'Write', hook, sensitive);
    assert.strictEqual(cards, 4, 'not covered, or Edit and create files off: the card');
  }
  // ---- Plan as Claude Code says it (note 710): it can enter plan mode by itself (EnterPlanMode) while the tab still says
  // Ask, and asks the host about writes there. Its mode, from its init and status messages, keeps every card.
  {
    const { ClaudeAgent } = require('../src/claudeAgent.js');
    const P = ClaudeAgent.prototype; let cards = 0;
    const a = { live: '', waiting: [], running: false, pending: 0, lastCost: null, emit: () => {}, _context() {}, _taken: P._taken, _settle: P._settle, _state: P._state, _stop: async () => {},
      opts: { askPermission: async () => { cards++; return { decision: 'allow' }; }, autoAllow: () => ({ from: '/git', rows: ['edit'] }) } };
    const say = (m) => P._onMessage.call(a, m);
    const edit = () => P._ask.call(a, 'Edit', { file_path: '/git/w/a.js' }, {});
    say({ type: 'system', subtype: 'init', model: 'claude-x', permissionMode: 'default' });
    await edit(); assert.strictEqual(cards, 0, 'default: the switch answers');
    say({ type: 'system', subtype: 'status', status: null, permissionMode: 'plan' });
    assert.strictEqual(a.reportedMode, 'plan', 'a status message says the mode');
    await edit(); assert.strictEqual(cards, 1, 'in plan as Claude Code says it: the card, though the switch would allow');
    say({ type: 'system', subtype: 'status', status: 'compacting' });
    await edit(); assert.strictEqual(cards, 2, 'a status without a mode leaves it in plan');
    say({ type: 'system', subtype: 'status', status: null, permissionMode: 'acceptEdits' });
    await edit(); assert.strictEqual(cards, 2, 'out of plan: the switch answers again');
    const fresh = { opts: a.opts, emit: () => {}, _stop: async () => {}, reportedMode: 'plan' };
    await P._ask.call(fresh, 'Edit', { file_path: '/git/w/a.js' }, {}); assert.strictEqual(cards, 3, 'an agent Claude Code said is in plan: the card');
  }
  // ---- The secret check in a tab's own Claude Code (note 720). Its hooks ask before a call that reads a secret store or a
  // credential file, and let that call's output through. Otherwise a named rule's value is withheld from the agent and the
  // turn ends at that call; a random-looking string is hidden where it is. A Claude Code too old to take a replacement,
  // and a failed tool, have the turn interrupted instead. The result Claude Code then passes on is compared with what was
  // found. Each finding is an event that names rules, never values. The samples and the placeholder are joined from
  // pieces, so this source holds no whole key and no whole placeholder.
  {
    const { ClaudeAgent } = require('../src/claudeAgent.js');
    const { MAX_CHECK_CHARS } = require('../src/toolSecrets');
    const P = ClaudeAgent.prototype;
    const sha = (v) => require('crypto').createHash('sha256').update(v).digest('hex');
    const j = (...p) => p.join('');
    const PH = (n) => '[secret ' + 'hidden: ' + n + ']';
    const AKIA = j('AKIA', 'IOSFODNN7', 'EXAMPLE'), A2 = j('ASIA', 'Y34FZKBOKMUTVV7A'), RAND = j('Zq8vN2kLp4Rt', 'X7wYb1Hc9Ue3', 'Jm5Gd0Fs6Ka8', 'Qx2T');
    const on = { enabled: true, ignore: [], commands: [], allowed: [] };
    const bash = (out, err = '') => ({ stdout: out, stderr: err, interrupted: false, isImage: false });
    const seen = [], stops = [], looks = [], signal = new AbortController().signal;
    let nextHeld = [];   // what the fake look finds
    let answer = { decision: 'allow' };   // the user's answer on a card
    // waiting and _taken: what _onMessage reads of every message, before its type
    const a = { opts: { toolCheck: { config: () => on, held: async (strings) => { looks.push(strings); return nextHeld; } }, askPermission: async () => answer }, emit: (ev) => seen.push(ev), _stop: async () => { stops.push('stop'); }, ccVersion: '2.1.333',
      pendingAsks: new Set(), asked: new Set(), replaced: new Map(), waiting: [], _taken: P._taken };
    const h = secretHooks(a);
    // the card Claude Code shows for the secret check's ask (canUseTool, from the hook's ask), with the call's id beside it
    const R = 'This reads a secret store (op read). If you allow it, the agent will see the secret.';
    const card = (id) => P._ask.call(a, 'Bash', { command: 'op read op://v/i/f' }, { decisionReasonType: 'hook', decisionReason: R, toolUseID: id });
    const pre = (tool, input, id, sideId = id) => h.PreToolUse[0].hooks[0](Object.assign({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input }, id ? { tool_use_id: id } : {}), sideId, { signal });
    const postInput = (resp, id) => ({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'x' }, tool_response: resp, tool_use_id: id });
    const post = (resp, id) => h.PostToolUse[0].hooks[0](postInput(resp, id), id, { signal });
    const failed = (error, id) => h.PostToolUseFailure[0].hooks[0]({ hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', tool_input: { command: 'x' }, tool_use_id: id, error }, id, { signal });
    const last = (evs) => evs[evs.length - 1];
    const pick = (ev) => ({ kind: ev.kind, outcome: ev.outcome, tool: ev.tool, names: ev.names });
    const agentKept = (what) => `Agentic Works' secret check kept back ${what} from this output. Do not try to read it another way; if you need it, ask the user.`;

    // asks before commands, reads, writes and MCP tools (Sends). Claude Code tests a matcher with more than letters, digits,
    // _ and | in it as an unanchored expression, so it is anchored: Write must not match TodoWrite
    assert.strictEqual(h.PreToolUse[0].matcher, '^(?:Bash|Read|Write|Edit|MultiEdit|NotebookEdit|mcp__.*)$');
    assert.deepStrictEqual(['Bash', 'Read', 'Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'mcp__ms365__send-chat-message', 'TodoWrite', 'BashOutput', 'ReadMcpResourceTool']
      .map((t) => new RegExp(h.PreToolUse[0].matcher).test(t)), [true, true, true, true, true, true, true, false, false, false]);
    assert.deepStrictEqual([h.PostToolUse[0].matcher, h.PostToolUseFailure[0].matcher], [undefined, undefined], 'checks every tool\'s output');
    let r = await h.PreToolUse[0].hooks[0]({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'op read op://v/i/f' }, tool_use_id: 'u1' }, 'u1', { signal });
    assert.deepStrictEqual(r.hookSpecificOutput, { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: 'This reads a secret store (op read). If you allow it, the agent will see the secret.' });
    assert.deepStrictEqual([a.pendingAsks.has('u1'), a.asked.has('u1')], [true, false], 'asked: nothing passes until the user says yes');
    await card('u1');
    assert.deepStrictEqual([a.pendingAsks.has('u1'), a.asked.has('u1')], [false, true], 'the user\'s yes on the card');
    assert.deepStrictEqual(await post(bash(`x ${AKIA}`), 'u1'), {}, 'allowed: its output passes');
    assert.ok(!a.asked.has('u1'), 'once');
    // asked and allowed, but the call failed: its error passes too
    await pre('Bash', { command: 'op read op://v/i/f' }, 'u13'); await card('u13');
    const quiet = seen.length;
    assert.deepStrictEqual([await failed(`Exit code 1\n${AKIA}`, 'u13'), seen.length, stops.length, a.asked.has('u13')], [{}, quiet, 0, false], 'an allowed call that failed');
    // asked, but the call ran with nobody's yes (a mode that skips asks never shows the card): its output is checked
    await pre('Bash', { command: 'op read op://v/i/f' }, 'p1');
    r = await post(bash(`x ${AKIA}`), 'p1');
    assert.deepStrictEqual([r.continue, last(seen).outcome, a.pendingAsks.has('p1'), a.asked.has('p1')], [false, 'withheld', false, false]);
    // a yes on any other card lets no output through
    await P._ask.call(a, 'Bash', { command: 'ls' }, { toolUseID: 'x1' });
    assert.ok(!a.asked.has('x1'));
    r = await pre('Read', { file_path: '/home/u/.aws/credentials' }, undefined, 'r1');
    assert.deepStrictEqual([r.hookSpecificOutput.permissionDecision, a.pendingAsks.has('r1')], ['ask', true], 'an input without the call\'s id: the id given beside it');
    r = await pre('Write', { file_path: 'x', content: 'k = ' + PH('AWS access key') }, 'w1');
    assert.deepStrictEqual([r.hookSpecificOutput.permissionDecision, a.pendingAsks.has('w1'), a.asked.has('w1')], ['deny', false, false], 'a placeholder written back is refused; a refusal is not an ask, so nothing passes for it');
    assert.deepStrictEqual(await pre('Bash', { command: 'ls' }, 'l1'), {}, 'nothing to ask: nothing said');

    // a tool that succeeded: its output is replaced and the turn ends at that call (continue: false). Nothing is
    // interrupted, so background tasks go on.
    r = await post(bash(`x ${AKIA}`), 'u2');
    assert.strictEqual(r.continue, false); assert.ok(r.hookSpecificOutput.updatedToolOutput.stdout.startsWith('[Output withheld')); assert.deepStrictEqual(stops, []);
    assert.deepStrictEqual(pick(last(seen)), { kind: 'secretFound', outcome: 'withheld', tool: 'Bash', names: ['AWS access key'] });
    assert.ok(a.replaced.has('u2'));
    assert.deepStrictEqual(r, { continue: false, stopReason: 'Kept from the agent: an AWS access key, in the output of Bash.', hookSpecificOutput: { hookEventName: 'PostToolUse',
      updatedToolOutput: bash("[Output withheld by Agentic Works' secret check: it held an AWS access key.]"), additionalContext: agentKept('an AWS access key') } }, 'the output in its tool\'s shape; Claude Code\'s stop and the agent\'s line');
    assert.deepStrictEqual(last(seen), { kind: 'secretFound', outcome: 'withheld', tool: 'Bash', rules: ['aws-key'], names: ['AWS access key'], where: ['x [AWS access key, 20 characters]'], allow: [{ hash: sha(AKIA), rule: 'aws-key', length: 20 }] });
    // the values ride along for the tab's Show, not enumerable: no copy, message or log of the event carries them
    {
      const ev = last(seen);
      assert.deepStrictEqual(ev.values, [{ rule: 'aws-key', name: 'AWS access key', value: AKIA }], 'the values, for Show');
      assert.deepStrictEqual([Object.keys(ev).includes('values'), JSON.stringify(ev).includes(AKIA), Object.assign({}, ev).values], [false, false, undefined], 'but in no copy');
    }
    // a call Claude Code gives no id for: its output is withheld all the same, and nothing is kept, as no result could be
    // matched to it
    const kept = a.replaced.size;
    r = await post(bash(`x ${AKIA}`), undefined);
    assert.deepStrictEqual([r.continue, r.hookSpecificOutput.updatedToolOutput, a.replaced.size], [false, bash("[Output withheld by Agentic Works' secret check: it held an AWS access key.]"), kept], 'no id');
    // a Claude Code too old to take the replacement: the turn is interrupted before the output reaches the agent
    a.ccVersion = '2.1.300'; r = await post(bash(`x ${AKIA}`), 'u3'); assert.deepStrictEqual(stops, ['stop']); assert.strictEqual(last(seen).outcome, 'heldBack');
    assert.deepStrictEqual([r, a.replaced.has('u3')], [{}, false]);
    // a failed tool's output cannot be replaced, whatever the version: a named value interrupts the turn
    a.ccVersion = '2.1.333'; r = await failed(`Exit code 1\n${AKIA}`, 'u4'); assert.strictEqual(stops.length, 2); assert.strictEqual(last(seen).outcome, 'heldBack');
    assert.deepStrictEqual([r, last(seen).where], [{}, ['[AWS access key, 20 characters]']], 'where the value was, in the error');
    // random-looking strings alone are hidden, and the turn goes on
    r = await post(bash(`b ${RAND}`), 'u5'); assert.strictEqual(r.continue, undefined); assert.strictEqual(last(seen).outcome, 'hidden');
    assert.deepStrictEqual(r, { hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput: bash('b ' + PH('Random-looking string')), additionalContext: agentKept('a random-looking string') } });
    assert.ok(a.replaced.has('u5'));
    await failed(`Exit code 1\n${RAND}`, 'u6'); assert.strictEqual(last(seen).outcome, 'unhidden'); assert.strictEqual(stops.length, 2);
    a.ccVersion = '2.1.300'; r = await post(bash(`b ${RAND}`), 'u10'); a.ccVersion = '2.1.333';
    assert.deepStrictEqual([r, last(seen).outcome, a.replaced.has('u10'), stops.length], [{}, 'unhidden', false, 2], 'too old to hide: said to have passed, nothing stopped');
    // each rule once, in the order its values were found; each value's hash, with its rule and length
    await post(bash(`${RAND} ${AKIA} ${A2}`), 'u11');
    assert.deepStrictEqual([last(seen).outcome, last(seen).rules, last(seen).names, last(seen).allow], ['withheld', ['random', 'aws-key'], ['Random-looking string', 'AWS access key'],
      [{ hash: sha(RAND), rule: 'random', length: 40 }, { hash: sha(AKIA), rule: 'aws-key', length: 20 }, { hash: sha(A2), rule: 'aws-key', length: 20 }]]);
    // an output too long to check: said, and let through
    assert.deepStrictEqual(await post(bash('x'.repeat(MAX_CHECK_CHARS + 1)), 'u9'), {});
    assert.deepStrictEqual([last(seen).outcome, last(seen).why], ['unchecked', 'size']);
    // the check off for the tab's folder: nothing asks, nothing is checked, nothing is said
    a.opts.toolCheck.config = () => Object.assign({}, on, { enabled: false });
    let count = seen.length;
    assert.deepStrictEqual([await pre('Bash', { command: 'op read op://v/i/f' }, 'o1'), await post(bash(`x ${AKIA}`), 'o2'), await failed(`Exit code 1\n${AKIA}`, 'o3')], [{}, {}, {}]);
    assert.deepStrictEqual([seen.length, stops.length, a.pendingAsks.has('o1')], [count, 2, false], 'off');
    // a value a window holds (note 721), found in an output as it is: withheld as a named rule's value; the look gets the
    // strings checked, a failed look finds nothing, and an output not looked at (asked and allowed, too long) is never sent
    const SECRET = j('Zq8vN2kLp4', 'Rt'), hold = (index, start, end) => ({ index, start, end, rule: 'AWS access key', handle: 'k7q2xm' });
    const heldLine = "[Output withheld by Agentic Works' secret check: it held a value hidden in a copy.]";
    const stopsBefore = stops.length;
    a.opts.toolCheck.config = () => on; looks.length = 0; nextHeld = [hold(0, 2, 2 + SECRET.length)];
    r = await post(bash(`x ${SECRET}`, 'fine'), 'h1');
    assert.deepStrictEqual([looks, r.continue, r.hookSpecificOutput.updatedToolOutput.stdout, last(seen).outcome, last(seen).names], [[[`x ${SECRET}`, 'fine']], false, heldLine, 'withheld', ['Value hidden in a copy']]);
    assert.ok(!JSON.stringify(last(seen).where).includes(SECRET), 'the note never holds the value');
    looks.length = 0; r = await failed(`Exit code 1 ${SECRET}`, 'h2');
    assert.deepStrictEqual([looks, r], [[[`Exit code 1 ${SECRET}`]], {}], 'a failed call: its error is what is looked at');
    a.opts.toolCheck.held = async () => { throw new Error('no window'); };
    assert.deepStrictEqual(await post(bash(`x ${SECRET}`), 'h3'), {}, 'a look that throws finds nothing');
    a.opts.toolCheck.held = async (strings) => { looks.push(strings); return nextHeld; };
    looks.length = 0; await pre('Bash', { command: 'op read op://v/i/f' }, 'h4'); await card('h4');
    assert.deepStrictEqual([await post(bash(`x ${SECRET}`), 'h4'), looks.length], [{}, 0], 'asked and allowed: no look');
    r = await post(bash('y'.repeat(MAX_CHECK_CHARS + 1)), 'h5');
    assert.deepStrictEqual([looks.length, r], [0, {}], 'past the size: no look');
    nextHeld = []; stops.length = stopsBefore;   // the failed call above stopped the turn; later counts are of their own

    // an MCP server's answer (note 723): hidden as aw-mcp-filter hides one, and the turn goes on. Its strings
    // (answerParts) go to the look, then to the window's hide (`toolCheck.hide`; in a tab, the window's service), with
    // each string's field, the item they came from and the look's finds; the reply goes back in the output's own shape,
    // its notice first. With no reply that is one, the tab hides them itself, without handles, by the user's exceptions
    // (`toolCheck.exceptions`, else the config's own): a named find has the random-looking strings beside it hidden too,
    // an id's value is kept, and a random-looking string alone passes. Where nothing can be replaced (a failed call, a
    // Claude Code too old) neither the look nor the hide is asked
    {
      const { answerNotice } = require('../src/mcpAnswers');
      const K = AKIA, S = RAND, ID = j('Hw7mXk5Bd9', 'TyFj6sGa1K', 'e5RuLp0QvN', '2kLp4Rt8Zq');   // one more random-looking string, an id's value here
      const LIST = 'mcp__ms365__list-chat-messages', RANDOM = 'Random-looking string';
      const PHH = (n, handle) => PH(n + ', handle ' + handle);
      const OUT = [{ type: 'text', text: `key ${K}\n${S}\nmessageId: ${ID}` }];
      const ALONE = answerNotice({ shim: null }) + '\n\n';   // the notice of a hiding with no window, then a blank line
      const TAB_HID = [{ type: 'text', text: ALONE + 'key ' + PH('AWS access key') + '\n' + PH(RANDOM) + '\nmessageId: ' + ID }];
      // a hide standing in for the window's (service.hideAnswer): what it is given, and its reply
      const hides = [];
      const byWindow = (reply) => (texts, o) => { hides.push([texts, o]); return reply(texts, o); };
      const handled = (texts) => ({ texts: texts.map((t) => t.replace(K, PHH('AWS access key', 'abcdef')).replace(S, PHH(RANDOM, 'ghijkl'))), notice: 'N',
        held: [{ handle: 'abcdef', value: K, rule: 'AWS access key' }, { handle: 'ghijkl', value: S, rule: RANDOM }] });
      const nothingHeld = (texts) => ({ texts, notice: null, held: [] });
      let n = 0, at;
      const mcp = (tool, response, { event = 'PostToolUse', input = { chatId: 'c1' }, id = 'mcp-' + (++n), sig = signal } = {}) => h[event][0].hooks[0](
        Object.assign({ hook_event_name: event, session_id: 'tab-1', tool_name: tool, tool_input: input, tool_use_id: id },
          event === 'PostToolUse' ? { tool_response: response } : { error: response }), id, { signal: sig });
      const outcomes = () => seen.filter((e) => e.kind === 'secretFound').length;

      // the window's reply: its texts and notice in the output's place, no line for the agent, nothing stopped
      a.opts.toolCheck.hide = byWindow(handled); looks.length = 0; at = stops.length;
      r = await mcp(LIST, OUT, { id: 'w1' });
      assert.deepStrictEqual(r, { hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput: [{ type: 'text',
        text: 'N\n\nkey ' + PHH('AWS access key', 'abcdef') + '\n' + PHH(RANDOM, 'ghijkl') + '\nmessageId: ' + ID }] } }, 'the window\'s reply, in the output\'s shape');
      assert.deepStrictEqual(hides, [[['text', OUT[0].text], { fields: ['type', 'text'], where: { item: "ms365's list-chat-messages" }, hits: [] }]],
        'the window given the strings, each one\'s field, the item and the look\'s finds');
      assert.deepStrictEqual(looks, [['text', OUT[0].text]], 'the look asked about the same strings');
      assert.deepStrictEqual(last(seen), { kind: 'secretFound', outcome: 'hidden', tool: LIST, rules: ['aws-key', 'random'], names: ['AWS access key', RANDOM],
        where: ['key [AWS access key, 20 characters]', '[Random-looking string, 40 characters]'], allow: [{ hash: sha(K), rule: 'aws-key', length: 20 }, { hash: sha(S), rule: 'random', length: 40 }] });
      assert.deepStrictEqual([stops.length, a.replaced.has('w1')], [at, true], 'the turn goes on; the values kept until the result is passed on');
      a.opts.toolCheck.hide = async (texts) => handled(texts);
      assert.ok((await mcp(LIST, OUT)).hookSpecificOutput.updatedToolOutput[0].text.startsWith('N\n\nkey ' + PHH('AWS access key', 'abcdef')), 'a promise of a reply');
      // no reply that is one: the tab hides the answer itself, without handles, the id kept, the notice for no window first
      for (const [label, hide] of [['none', undefined], ['null', () => null], ['a throw', () => { throw new Error('no window'); }],
        ['a rejection', async () => { throw new Error('gone'); }], ['{}', () => ({})], ["{ texts: ['x'] }", () => ({ texts: ['x'] })],
        ['no list of what it holds', (texts) => ({ texts, notice: null })]]) {
        if (hide === undefined) delete a.opts.toolCheck.hide; else a.opts.toolCheck.hide = hide;
        assert.deepStrictEqual(await mcp(LIST, OUT), { hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput: TAB_HID } }, label);
        assert.deepStrictEqual([last(seen).outcome, last(seen).rules], ['hidden', ['aws-key', 'random']], label);
      }
      // the look's finds join the hiding: a value a window holds is hidden wherever it stands whole, an id's value too,
      // and never with the find's own handle
      delete a.opts.toolCheck.hide;
      nextHeld = [{ index: 1, start: OUT[0].text.indexOf(ID), end: OUT[0].text.indexOf(ID) + ID.length, rule: RANDOM, handle: 'rrrrrr' }];
      r = await mcp(LIST, OUT);
      assert.deepStrictEqual(r.hookSpecificOutput.updatedToolOutput, [{ type: 'text', text: ALONE + 'key ' + PH('AWS access key') + '\n' + PH(RANDOM) + '\nmessageId: ' + PH(RANDOM) }], 'the tab hiding');
      a.opts.toolCheck.hide = byWindow(handled); hides.length = 0;
      await mcp(LIST, OUT);
      assert.deepStrictEqual(hides.map(([, o]) => o.hits), [nextHeld], 'given to the window');
      nextHeld = [];
      // nothing to hide: a random-looking string alone passes, and so does an answer the filter hid (its placeholders, the
      // id it kept), whether the tab hides or the window
      delete a.opts.toolCheck.hide;
      const said = outcomes();
      assert.deepStrictEqual(await mcp(LIST, [{ type: 'text', text: `build ${S}` }]), {}, 'a random-looking string alone');
      const FILTERED = [{ type: 'text', text: answerNotice({ shim: '/g/aw-secret' }) + '\n\nkey ' + PHH('AWS access key', 'abcdef') + '\nmessageId: ' + ID }];
      assert.deepStrictEqual(await mcp(LIST, FILTERED), {}, 'the filter\'s answer, the tab hiding');
      a.opts.toolCheck.hide = byWindow(nothingHeld);
      assert.deepStrictEqual(await mcp(LIST, FILTERED), {}, 'the filter\'s answer, the window holding nothing more');
      assert.strictEqual(outcomes(), said, 'nothing said');

      // nothing can be replaced: a failed call's error, and any output of a Claude Code too old to take a replacement.
      // Neither the look nor the window is asked, and nothing is held; a named find stops the turn, said kept back, and
      // random-looking strings pass, said so. Which count is the filter's rule: an id's value is never reported
      a.opts.toolCheck.hide = byWindow(handled); hides.length = 0; looks.length = 0; at = stops.length;
      r = await mcp(LIST, `denied: key ${K} for id: ${S}`, { event: 'PostToolUseFailure' });
      assert.deepStrictEqual([r, stops.slice(at), last(seen).outcome, last(seen).rules, last(seen).where], [{}, ['stop'], 'heldBack', ['aws-key'], ['denied: key [AWS access key, 20 characters]']], 'a failed call');
      a.ccVersion = '2.1.119'; at = stops.length;
      r = await mcp(LIST, OUT);
      assert.deepStrictEqual([r, stops.slice(at), last(seen).outcome, last(seen).rules], [{}, ['stop'], 'heldBack', ['aws-key', 'random']], 'too old');
      at = stops.length;
      r = await mcp(LIST, [{ type: 'text', text: `token ${S}` }]);
      assert.deepStrictEqual([r, stops.slice(at), last(seen).outcome, last(seen).rules], [{}, [], 'unhidden', ['random']], 'a random-looking string after a secret word');
      a.ccVersion = '2.1.333';
      assert.deepStrictEqual([hides.length, looks.length], [0, 0], 'neither asked');
      // too long to check, in all its strings: said, and passed as it came, none asked; at the limit, checked
      r = await mcp(LIST, [{ type: 'text', text: 'y'.repeat(MAX_CHECK_CHARS - 3) }]);   // with its type, 2,000,001 characters
      assert.deepStrictEqual([r, last(seen).outcome, last(seen).why, hides.length, looks.length], [{}, 'unchecked', 'size', 0, 0], 'too long');
      a.opts.toolCheck.hide = byWindow(nothingHeld);
      assert.deepStrictEqual([await mcp(LIST, [{ type: 'text', text: 'y'.repeat(MAX_CHECK_CHARS - 4) }]), hides.length], [{}, 1], 'at the limit: asked');
      // Claude Code stopped waiting: nothing replaced or kept, nothing stopped; a named find is said as one the agent may
      // have seen, a random-looking string as not hidden
      const gone = new AbortController(); gone.abort();
      a.opts.toolCheck.hide = byWindow(handled); at = stops.length;
      r = await mcp(LIST, OUT, { id: 'g1', sig: gone.signal });
      assert.deepStrictEqual([r, last(seen).outcome, last(seen).why, last(seen).rules, a.replaced.has('g1'), stops.slice(at)], [{}, 'mayHaveSeen', 'time', ['aws-key', 'random'], false, []]);
      delete a.opts.toolCheck.hide;
      r = await mcp(LIST, [{ type: 'text', text: `token ${S}` }], { id: 'g2', sig: gone.signal });
      assert.deepStrictEqual([r, last(seen).outcome, 'why' in last(seen), a.replaced.has('g2')], [{}, 'unhidden', false, false]);

      // the user's own servers (Review Focus 5): the codebase search's answer, and a resource read from the editor's
      // server, are checked as a Read is, a key withholding the output and ending the turn. Another server's resource is
      // an MCP answer
      a.opts.toolCheck.hide = byWindow(handled); hides.length = 0;
      r = await mcp('mcp__codebase__codebase_search', [{ type: 'text', text: `key ${K}` }], { input: { query: 'aws keys' } });
      assert.deepStrictEqual([r.continue, last(seen).outcome], [false, 'withheld'], 'the codebase search');
      const resource = (uri) => ({ contents: [{ uri, mimeType: 'text/plain', text: `key ${K}` }] });
      r = await mcp('ReadMcpResourceTool', resource('file:///w/.env'), { input: { server: 'ide', uri: 'file:///w/.env' } });
      assert.deepStrictEqual([r.continue, last(seen).outcome, hides.length], [false, 'withheld', 0], 'a resource of the editor\'s server');
      r = await mcp('ReadMcpResourceTool', resource('jira://A-1'), { input: { server: 'jira', uri: 'jira://A-1' } });
      assert.deepStrictEqual([r.continue, hides.map(([, o]) => o.where)], [undefined, [{ item: "jira's jira://A-1" }]], 'another server\'s resource: the window asked');
      // the exceptions are the user's (`toolCheck.exceptions`; a tab's are the window's), not the folder's own: a value only
      // the folder's ignore excuses is hidden, and one the user marked Not a secret is kept. With none given, the config's own
      delete a.opts.toolCheck.hide;
      a.opts.toolCheck.config = () => Object.assign({}, on, { ignore: [S] });
      a.opts.toolCheck.exceptions = () => ({ ignore: [], allowed: [] });
      assert.deepStrictEqual((await mcp(LIST, OUT)).hookSpecificOutput.updatedToolOutput, TAB_HID, 'the folder\'s own ignore: hidden');
      const sKept = [{ type: 'text', text: ALONE + 'key ' + PH('AWS access key') + '\n' + S + '\nmessageId: ' + ID }];
      a.opts.toolCheck.exceptions = () => ({ ignore: [], allowed: [sha(S)] });
      assert.deepStrictEqual((await mcp(LIST, OUT)).hookSpecificOutput.updatedToolOutput, sKept, 'Not a secret: kept');
      delete a.opts.toolCheck.exceptions;
      assert.deepStrictEqual((await mcp(LIST, OUT)).hookSpecificOutput.updatedToolOutput, sKept, 'none given: the config\'s own ignore');
      a.opts.toolCheck.config = () => on;
      // an output in another shape (Review Focus 1): a structured one keeps its keys, the notice inside its first text,
      // and an id under its own key
      r = await mcp(LIST, { content: [{ type: 'text', text: 'key ' + K }], structuredContent: { driveId: ID } });
      assert.deepStrictEqual(r.hookSpecificOutput.updatedToolOutput, { content: [{ type: 'text', text: ALONE + 'key ' + PH('AWS access key') }], structuredContent: { driveId: ID } });
      // a value also inside a longer word (Review Focus 3): hidden where it stands whole and left in the word, as the filter
      // leaves it. The replacement passed on still holds it there, and is not said seen; the output passed on as it came is
      const passOn = (id, content) => {   // the result Claude Code passes on, as _onMessage reads it: what is said of it
        const told = [];
        P._onMessage.call(Object.assign({}, a, { emit: (ev) => told.push(ev) }), { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content }] } });
        return told.filter((e) => e.kind === 'secretFound').map((e) => e.outcome);
      };
      const sent = (await mcp(LIST, [{ type: 'text', text: `key ${K} and x${K}` }], { id: 'rf1' })).hookSpecificOutput.updatedToolOutput;
      assert.ok(sent[0].text === ALONE + 'key ' + PH('AWS access key') + ' and x' + K, 'hidden where it stands whole, left in the word');
      assert.deepStrictEqual([passOn('rf1', sent), a.replaced.has('rf1')], [[], false], 'the replacement taken: nothing said');
      await mcp(LIST, [{ type: 'text', text: `key ${K}` }], { id: 'rf2' });
      assert.deepStrictEqual(passOn('rf2', [{ type: 'text', text: `key ${K}` }]), ['notReplaced'], 'passed on as it came: said seen');
      stops.length = stopsBefore;
    }

    // a hook never throws: a failure says the output could not be checked, and lets it through
    a.opts.toolCheck.config = () => { throw new Error('x'); }; assert.deepStrictEqual(await post(bash('y'), 'u7'), {}); assert.strictEqual(last(seen).outcome, 'unchecked');
    assert.deepStrictEqual(last(seen), { kind: 'secretFound', outcome: 'unchecked', tool: 'Bash', rules: [], names: [], where: [], allow: [], why: 'error' });
    assert.deepStrictEqual(last(seen).values, [], 'nothing checked, nothing to show');
    assert.deepStrictEqual([await pre('Bash', { command: 'op read op://v/i/f' }, 'e1'), last(seen).outcome, last(seen).why], [{}, 'unchecked', 'error'], 'before a call too');
    a.opts.toolCheck.config = () => on;
    // the tab can't be told (its host fails): the output is protected all the same, and the values kept
    const loud = Object.assign({}, a, { emit: () => { throw new Error('the host failed'); } }), lh = secretHooks(loud);
    r = await lh.PostToolUse[0].hooks[0](postInput(bash(`x ${AKIA}`), 'e2'), 'e2', { signal });
    assert.deepStrictEqual([r.continue, (r.hookSpecificOutput || {}).updatedToolOutput, a.replaced.has('e2')], [false, bash("[Output withheld by Agentic Works' secret check: it held an AWS access key.]"), true], 'withheld, untold');
    r = await lh.PostToolUseFailure[0].hooks[0]({ hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', tool_input: { command: 'x' }, tool_use_id: 'e3', error: `Exit code 1\n${AKIA}` }, 'e3', { signal });
    assert.deepStrictEqual([r, stops.length], [{}, 3], 'a failed call\'s turn interrupted, untold');
    // Claude Code stopped waiting for the hook (its signal): the original output has gone on to the agent, so nothing is
    // replaced or kept. A value the check would withhold is said as one the agent may have seen, naming its rules, with
    // where it was and Not a secret's hashes; a hide-only finding as not hidden; nothing found, nothing said.
    const ac = new AbortController(); ac.abort();
    assert.deepStrictEqual(await h.PostToolUse[0].hooks[0](postInput(bash(`x ${AKIA}`), 'u8'), 'u8', { signal: ac.signal }), {}, 'Claude Code stopped waiting: nothing claimed');
    assert.deepStrictEqual(last(seen), { kind: 'secretFound', outcome: 'mayHaveSeen', tool: 'Bash', rules: ['aws-key'], names: ['AWS access key'], where: ['x [AWS access key, 20 characters]'], allow: [{ hash: sha(AKIA), rule: 'aws-key', length: 20 }], why: 'time' });
    assert.deepStrictEqual([a.replaced.has('u8'), stops.length], [false, 3]);
    assert.deepStrictEqual([await h.PostToolUse[0].hooks[0](postInput(bash(`b ${RAND}`), 'u14'), 'u14', { signal: ac.signal }), last(seen).outcome, last(seen).rules, 'why' in last(seen), a.replaced.has('u14')],
      [{}, 'unhidden', ['random'], false, false], 'nor hidden: said as not hidden');
    count = seen.length;
    assert.deepStrictEqual(await h.PostToolUse[0].hooks[0](postInput(bash('hello'), 'u12'), 'u12', { signal: ac.signal }), {});
    assert.strictEqual(seen.length, count, 'Claude Code stopped waiting, but the check found nothing: nothing to say');
    // a held-back call (a failed call, or a Claude Code too old to take a replacement) is stopped, whether Claude Code
    // still waits or not: the stop is the protection there. The signal, read just before it, chooses the words: kept
    // back, or, once Claude Code has stopped waiting, may have been seen. A hide-only finding stops nothing.
    const held = stops.length, order = [], stop0 = a._stop, emit0 = a.emit;
    a._stop = async () => { order.push('stop'); await stop0(); }; a.emit = (ev) => { order.push(ev.outcome); emit0(ev); };
    const failedNow = (error, id, sig) => h.PostToolUseFailure[0].hooks[0]({ hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', tool_input: { command: 'x' }, tool_use_id: id, error }, id, { signal: sig });
    r = await failedNow(`Exit code 1\n${AKIA}`, 'h1', ac.signal);
    assert.deepStrictEqual([r, last(seen), order, stops.length], [{}, { kind: 'secretFound', outcome: 'mayHaveSeen', tool: 'Bash', rules: ['aws-key'], names: ['AWS access key'], where: ['[AWS access key, 20 characters]'], allow: [{ hash: sha(AKIA), rule: 'aws-key', length: 20 }], why: 'time' },
      ['stop', 'mayHaveSeen'], held + 1], 'a failed call, Claude Code no longer waiting: stopped, then said');
    order.length = 0;
    a.ccVersion = '2.1.300'; r = await h.PostToolUse[0].hooks[0](postInput(bash(`x ${AKIA}`), 'h2'), 'h2', { signal: ac.signal }); a.ccVersion = '2.1.333';
    assert.deepStrictEqual([r, last(seen).outcome, last(seen).why, order, a.replaced.has('h2')], [{}, 'mayHaveSeen', 'time', ['stop', 'mayHaveSeen'], false], 'too old to take a replacement, Claude Code no longer waiting');
    order.length = 0;
    r = await failedNow(`Exit code 1\n${AKIA}`, 'h3', signal);
    assert.deepStrictEqual([r, order, 'why' in last(seen)], [{}, ['stop', 'heldBack'], false], 'still waiting: stopped, then said kept back');
    order.length = 0;
    r = await failedNow(`Exit code 1\n${RAND}`, 'h4', ac.signal);
    assert.deepStrictEqual([r, order, stops.length], [{}, ['unhidden'], held + 3], 'hide-only, Claude Code no longer waiting: not hidden, nothing stopped');
    // Claude Code cancels the hooks it waits for when the turn is interrupted, by the tab's own stop too (seen live, 2.1.321):
    // an abort that follows the stop says nothing of whether Claude Code had stopped waiting, so it changes no word
    order.length = 0;
    const ownCancel = new AbortController();
    a._stop = async () => { order.push('stop'); ownCancel.abort(); await stop0(); };
    r = await failedNow(`Exit code 1\n${AKIA}`, 'h5', ownCancel.signal);
    assert.deepStrictEqual([r, order, last(seen).outcome, 'why' in last(seen)], [{}, ['stop', 'heldBack'], 'heldBack', false], 'the stop cancels the hook: kept back all the same');
    a._stop = stop0; a.emit = emit0;
    // Claude Code stops waiting while the check runs: it says so in a message on its output, which the SDK reads line by
    // line (readline) and which comes in only when the event loop next polls for input. Here the hook is called from a
    // line read off a pipe, as the SDK calls it, and the check (its settings, read first) runs until the other end has
    // written the cancel.
    {
      const { spawn } = require('child_process'), readline = require('readline'), fs = require('fs'), os = require('os'), path = require('path');
      const cancelDuring = async (call) => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'secret-cancel-')), written = path.join(tmp, 'written');
        const other = spawn(process.execPath, ['-e', `process.stdout.write('call\\n'); process.stdin.once('data', () => { const fs = require('fs'); fs.writeSync(1, 'cancel\\n'); fs.writeFileSync(${JSON.stringify(written)}, ''); });`]);
        const cancel = new AbortController(), lines = readline.createInterface({ input: other.stdout });
        const called = new Promise((resolve, reject) => {
          other.on('error', reject); other.on('exit', () => reject(new Error('the other end ended first')));
          lines.on('line', (line) => {
            if (line === 'cancel') cancel.abort();
            if (line === 'call') resolve(call(cancel.signal));
          });
        });
        a.opts.toolCheck.config = () => { other.stdin.write('go\n'); const t = Date.now(); while (!fs.existsSync(written) && Date.now() - t < 10000) { /* the check */ } return on; };
        try { return await called; } finally { a.opts.toolCheck.config = () => on; lines.close(); other.kill(); fs.rmSync(tmp, { recursive: true, force: true }); }
      };
      r = await cancelDuring((sig) => h.PostToolUse[0].hooks[0](postInput(bash(`x ${AKIA}`), 'c1'), 'c1', { signal: sig }));
      assert.deepStrictEqual([r, last(seen).outcome, last(seen).why, last(seen).rules, a.replaced.has('c1')], [{}, 'mayHaveSeen', 'time', ['aws-key'], false], 'a cancel that came during the check');
      // a failed call: the signal is read before the stop, once what came during the check has been read
      const before = stops.length;
      r = await cancelDuring((sig) => h.PostToolUseFailure[0].hooks[0]({ hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', tool_input: { command: 'x' }, tool_use_id: 'c2', error: `Exit code 1\n${AKIA}` }, 'c2', { signal: sig }));
      assert.deepStrictEqual([r, last(seen).outcome, last(seen).why, stops.length], [{}, 'mayHaveSeen', 'time', before + 1], 'a failed call, a cancel that came during the check: stopped all the same, and said');
    }
    // the user's no on the card: the call does not run, and nothing would pass for it if it did
    answer = { decision: 'deny' }; await pre('Bash', { command: 'op read op://v/i/f' }, 'd1'); await card('d1'); answer = { decision: 'allow' };
    assert.deepStrictEqual([a.pendingAsks.has('d1'), a.asked.has('d1')], [false, false]);
    assert.strictEqual((await post(bash(`x ${AKIA}`), 'd1')).continue, false, 'its output would be withheld');
    // a failed call's error is checked as an output is: a failed write's error repeats the agent's own input and is left
    // alone; one too long is not checked; a value counts once, as its named rule's
    const failedAs = (tool, error, id) => h.PostToolUseFailure[0].hooks[0]({ hook_event_name: 'PostToolUseFailure', tool_name: tool, tool_input: {}, tool_use_id: id, error }, id, { signal });
    count = seen.length; const stopped = stops.length;
    assert.deepStrictEqual([await failedAs('Edit', `String to replace not found in file.\nString: k = ${AKIA}`, 'f1'), seen.length, stops.length], [{}, count, stopped], 'a failed Edit');
    assert.deepStrictEqual([await failed('x'.repeat(MAX_CHECK_CHARS + 1), 'f2'), last(seen).outcome, last(seen).why, stops.length], [{}, 'unchecked', 'size', stopped], 'a failure too long to check');
    await failed(`Exit code 1\nid ${RAND}\npassword: ${RAND}`, 'f3');
    assert.deepStrictEqual([last(seen).outcome, last(seen).rules, last(seen).names, stops.length], ['heldBack', ['assignment'], ['Secret assignment'], stopped + 1], 'named in one place, random-looking in another');
    const events = JSON.stringify(seen);
    assert.ok(!events.includes(AKIA), 'no event holds the value');
    assert.ok(![RAND, A2].some((v) => events.includes(v)), 'nor any other value');

    // the result Claude Code passed on: the replacement, or the value (said as seen); the values are then dropped
    P._onMessage.call(a, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'u2', content: `x ${AKIA}` }] } });
    assert.strictEqual(last(seen).outcome, 'notReplaced'); assert.ok(!a.replaced.has('u2'));
    assert.deepStrictEqual(last(seen), { kind: 'secretFound', outcome: 'notReplaced', tool: 'Bash', rules: ['aws-key'], names: ['AWS access key'], where: ['x [AWS access key, 20 characters]'], allow: [{ hash: sha(AKIA), rule: 'aws-key', length: 20 }] });
    assert.deepStrictEqual(last(seen).values, [{ rule: 'aws-key', name: 'AWS access key', value: AKIA }], 'seen: Show has the value too');
    count = seen.filter((e) => e.kind === 'secretFound').length;
    P._onMessage.call(a, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'u5', content: [{ type: 'text', text: 'b ' + PH('Random-looking string') }, { type: 'text', text: 'done' }] }] } });
    assert.deepStrictEqual([seen.filter((e) => e.kind === 'secretFound').length, a.replaced.has('u5')], [count, false], 'the replacement taken: nothing to say, and the values dropped');
    // a value over several lines (a private key) reaches the agent numbered line by line, as Read shows a file: each of
    // its lines of 16 or more characters counts too. The key's lines are shorter than a random-looking string, so only
    // the private key rule finds them.
    const PEM = j('-----BEGIN ', 'RSA PRIVATE KEY-----\n', 'MIIEowIBAAKCAQEA7x\n', 'b3BlbnNzaC1rZXktdjEAAAA\n', '-----END RSA ', 'PRIVATE KEY-----');
    r = await h.PostToolUse[0].hooks[0]({ hook_event_name: 'PostToolUse', tool_name: 'Read', tool_input: { file_path: '/home/u/.ssh/id_rsa' }, tool_use_id: 'k1',
      tool_response: { type: 'text', file: { filePath: '/home/u/.ssh/id_rsa', content: PEM, numLines: 4, startLine: 1, totalLines: 4 } } }, 'k1', { signal });
    assert.deepStrictEqual([r.continue, last(seen).outcome, last(seen).rules], [false, 'withheld', ['private-key']]);
    P._onMessage.call(a, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'k1', content: PEM.split('\n').map((l, i) => `${String(i + 1).padStart(6)}\t${l}`).join('\n') }] } });
    assert.deepStrictEqual([last(seen).outcome, last(seen).rules, a.replaced.has('k1')], ['notReplaced', ['private-key'], false], 'a key passed on numbered');
    // the result is read once, whatever the number of values: 30,000 random-looking values found, a 256 KB result.
    // Each value is 39 lower-case letters and digits from a seeded generator, then a digit. One case, so that none reads
    // as words run together, which the random-looking rule leaves alone.
    let seed = 112;
    const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const ALNUM = 'abcdefghijklmnopqrstuvwxyz0123456789';
    const many = Array.from({ length: 30000 }, () => Array.from({ length: 39 }, () => ALNUM[Math.floor(rnd() * 36)]).join('') + Math.floor(rnd() * 10));
    r = await post(bash(many.join(' ')), 't1');
    assert.deepStrictEqual([last(seen).outcome, a.replaced.get('t1').found.length], ['hidden', 30000]);
    const passed = r.hookSpecificOutput.updatedToolOutput.stdout.slice(0, 256 * 1024);
    count = seen.filter((e) => e.kind === 'secretFound').length;
    const t0 = process.hrtime.bigint();
    P._onMessage.call(a, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: passed }] } });
    const took = Number(process.hrtime.bigint() - t0) / 1e6;
    assert.ok(took < 100, `30,000 values compared with a 256 KB result in ${took.toFixed(0)} ms`);
    assert.deepStrictEqual([seen.filter((e) => e.kind === 'secretFound').length, a.replaced.has('t1')], [count, false], 'the replacement taken');
    // the version Claude Code says it is, in its start message: whether it can take a replacement
    a.ccVersion = undefined;
    P._onMessage.call(a, { type: 'system', subtype: 'init', claude_code_version: '2.1.333' }); assert.strictEqual(a.ccVersion, '2.1.333');
    // the card says why a hook asked (the secret check's reason: what the call would show the agent), and why Claude
    // Code's own safety check did, in its words (2.1.332's, note 710 "A safety check's card"): alone, or nested in a
    // compound command, whose reason has text only then. A reason the switches may answer shows none, nor does none.
    const said = [], b = { opts: { askPermission: async () => ({ decision: 'allow' }) }, emit: (e) => said.push(e), _stop: async () => {} };
    const SAFETY = "Claude Code can't be sure it read this command the way the shell will, so it can't rule out a"
      + " dangerous removal. Read the command, and don't go ahead if you can't tell what it does.";
    const NESTED = 'what a safety check of one of its commands says';
    const ask = (command, why, text) =>
      P._ask.call(b, 'Bash', { command }, why ? { decisionReasonType: why, decisionReason: text } : {});
    await ask('op read op://v/i/f', 'hook', R);
    await ask('ls', 'mode', 'the mode asks');
    await ask('ls');
    await ask("cat > /tmp/t <<'EOF'\na $$(b)\nEOF", 'safetyCheck', SAFETY);
    await ask('cd /x && ls', 'subcommandResults', NESTED);
    await ask('cd /x && ls', 'subcommandResults', '');
    await ask('cd /x && ls', 'workingDir', 'outside the working folders');
    await ask('ls', 'safetyCheck');
    await ask('ls', 'safetyCheck', { not: 'a text' });
    const none = ['permission', undefined, false], says = (r) => ['permission', r, true];
    assert.deepStrictEqual(said.map((e) => [e.kind, e.reason, 'reason' in e]),
      [says(R), none, none, says(SAFETY), says(NESTED), none, none, none, none]);
  }
  // ---- Sends (note 720), in a tab: an MCP answer, a WebFetch, a WebSearch, and a Read or a Grep of the copies mark the
  // session in the program's folder (`toolCheck.dir`), where the program keeps its marks; an MCP change after it asks,
  // and so does one carrying a named rule's value. The ask is a person's (no switch answers it), and its yes lets no
  // output through. A copy of a marked session (fork) is marked from its start.
  {
    const { ClaudeAgent, secretHooks } = require('../src/claudeAgent.js');
    const fs = require('fs'), os = require('os'), path = require('path');
    const P = ClaudeAgent.prototype;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tab-sends-'));
    const AKIA = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('');
    const on = { enabled: true, ignore: [], commands: [], allowed: [] };
    let cfg = on;
    const seen = [], signal = new AbortController().signal;
    const a = { opts: { toolCheck: { config: () => cfg, dir, held: async () => [] }, askPermission: async () => ({ decision: 'allow' }), autoAllow: () => ({ from: 'a switch', rows: [] }) },
      emit: (ev) => seen.push(ev), _stop: async () => {}, ccVersion: '2.1.333', sessionId: 't0',
      pendingAsks: new Set(), asked: new Set(), replaced: new Map(), waiting: [], _taken: P._taken };
    const h = secretHooks(a);
    const call = (event, x) => h[event][0].hooks[0](Object.assign({ hook_event_name: event, session_id: 't1' }, x), x.tool_use_id, { signal });
    const SEND = 'mcp__ms365__send-chat-message', msg = { chatId: '19:abc', message: 'hello' };
    const send = (x) => call('PreToolUse', Object.assign({ tool_name: SEND, tool_input: msg }, x));
    const answer = (tool, text, x) => call('PostToolUse', Object.assign({ tool_name: tool, tool_input: { issue_key: 'A-1' }, tool_response: [{ type: 'text', text }] }, x));
    const markOf = (s) => path.join(dir, 'read', s + '.txt');
    const AFTER = (src) => `Earlier in this session the agent got text from outside (${src}), and text like that can tell it what to do. Allow this only if you asked for it.`;
    const keySend = (x) => send(Object.assign({ tool_input: { chatId: '19:abc', message: `key ${AKIA}` } }, x));
    // an MCP answer holding a key (note 723): whether the turn stops there, and whether the key is hidden where it stood
    const keyHidden = (r) => [r.continue, r.hookSpecificOutput.updatedToolOutput[0].text.includes('[secret ' + 'hidden: AWS access key]')];
    try {
      assert.deepStrictEqual(await send({}), {}, 'nothing read yet: a send goes ahead');
      assert.deepStrictEqual(await answer('mcp__jira__jira_get_issue', 'a ticket', {}), {});
      assert.strictEqual(fs.readFileSync(markOf('t1'), 'utf8'), 'jira: jira_get_issue\n', 'marked in the program\'s folder');
      let r = await send({ tool_use_id: 's1' });
      assert.deepStrictEqual(r.hookSpecificOutput, { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: AFTER('jira: jira_get_issue') });
      assert.ok(!a.pendingAsks.has('s1'), 'not an ask whose yes lets the output through');
      // the card: a switch would allow the tool, but a hook's ask is a person's, and the card says why
      await P._ask.call(a, SEND, msg, { decisionReasonType: 'hook', decisionReason: AFTER('jira: jira_get_issue'), toolUseID: 's1' });
      assert.deepStrictEqual([seen.filter((e) => e.kind === 'permission').map((e) => e.reason), seen.some((e) => e.kind === 'allowed'), a.asked.has('s1')],
        [[AFTER('jira: jira_get_issue')], false, false]);
      assert.deepStrictEqual(keyHidden(await answer(SEND, `x ${AKIA}`, { tool_use_id: 's1' })), [undefined, true], 'the send\'s answer is checked: its key hidden, the turn going on');
      // a change carrying a named rule's value asks, in a session that read nothing
      r = await keySend({ session_id: 't2' });
      assert.strictEqual(r.hookSpecificOutput.permissionDecisionReason, 'This sends what looks like an AWS access key (ms365: send-chat-message). If you allow it, whoever gets it will have it.');
      // a placeholder in a change is refused, as a write's is
      r = await send({ session_id: 't2', tool_use_id: 'ph', tool_input: { chatId: '19:abc', message: 'k = [secret ' + 'hidden: AWS access key]' } });
      assert.deepStrictEqual([r.hookSpecificOutput.permissionDecision, a.pendingAsks.has('ph')], ['deny', false]);
      // a Read of the copies under home marks; a repository's file doesn't; an input with no session id, the tab's own
      await call('PostToolUse', { session_id: 't3', tool_name: 'Read', tool_input: { file_path: path.join(os.homedir(), '.cache', 'agentic-works', 'current.jira') }, tool_response: { type: 'text', file: { content: 'x' } } });
      assert.strictEqual(fs.readFileSync(markOf('t3'), 'utf8'), 'Read ~/.cache/agentic-works/current.jira\n');
      // an older version's place marks too
      await call('PostToolUse', { session_id: 't3o', tool_name: 'Read', tool_input: { file_path: path.join(os.homedir(), '.jay', 'current.jira') }, tool_response: { type: 'text', file: { content: 'x' } } });
      assert.strictEqual(fs.readFileSync(markOf('t3o'), 'utf8'), 'Read ~/.jay/current.jira\n');
      await call('PostToolUse', { session_id: 't4', tool_name: 'Read', tool_input: { file_path: '/w/a/README.md' }, tool_response: { type: 'text', file: { content: 'x' } } });
      assert.ok(!fs.existsSync(markOf('t4')));
      await call('PostToolUse', { session_id: undefined, tool_name: 'WebFetch', tool_input: { url: 'https://example.com/p', prompt: 'p' }, tool_response: { result: 'page' } });
      assert.strictEqual(fs.readFileSync(markOf('t0'), 'utf8'), 'WebFetch example.com\n');
      // a failed call doesn't mark
      await call('PostToolUseFailure', { session_id: 't5', tool_name: 'mcp__jira__jira_get_issue', tool_input: { issue_key: 'A-1' }, error: 'Not found' });
      assert.ok(!fs.existsSync(markOf('t5')));
      // off: nothing marked, nothing asked
      cfg = Object.assign({}, on, { enabled: false });
      await answer('mcp__jira__jira_get_issue', 't', { session_id: 't6' });
      assert.ok(!fs.existsSync(markOf('t6')));
      assert.deepStrictEqual(await send({}), {}, 'off');
      cfg = on;
      // a mark that can't be written, or no folder for the marks: the output is checked all the same, nothing marked, and
      // a change carrying a secret still asks
      for (const where of [markOf('t1'), undefined]) {
        a.opts.toolCheck.dir = where;
        r = await answer('mcp__jira__jira_get_issue', `x ${AKIA}`, { session_id: 't7', tool_use_id: 'm-' + where });
        assert.deepStrictEqual(keyHidden(r), [undefined, true], String(where));
        assert.deepStrictEqual(await send({ session_id: 't7' }), {}, String(where));
        assert.strictEqual((await keySend({ session_id: 't7' })).hookSpecificOutput.permissionDecision, 'ask', String(where));
      }
      a.opts.toolCheck.dir = dir;
      assert.ok(!fs.existsSync(markOf('t7')));
      // a copy of a marked session (fork) is marked from its start, with the original's source; a copy of an unmarked
      // one, and a session resumed as itself, are not given another's mark
      const fork = (resume, isFork) => ({ opts: { toolCheck: { config: () => cfg, dir }, resume, fork: isFork }, sessionId: isFork ? null : resume, emit: () => {}, waiting: [], _taken: P._taken });
      P._onMessage.call(fork('t1', true), { type: 'system', subtype: 'init', session_id: 'f1' });
      assert.strictEqual(fs.readFileSync(markOf('f1'), 'utf8'), 'jira: jira_get_issue\n');
      P._onMessage.call(fork('t2', true), { type: 'system', subtype: 'init', session_id: 'f2' });
      assert.ok(!fs.existsSync(markOf('f2')), 'the original read nothing');
      P._onMessage.call(fork('t1', undefined), { type: 'system', subtype: 'init', session_id: 't1' });
      cfg = Object.assign({}, on, { enabled: false });
      P._onMessage.call(fork('t1', true), { type: 'system', subtype: 'init', session_id: 'f3' });
      assert.ok(!fs.existsSync(markOf('f3')), 'off: not marked');
      cfg = on;
      assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'read')).sort(), ['f1.txt', 't0.txt', 't1.txt', 't3.txt', 't3o.txt']);
      // what /clear starts in a copy (note 232) is no copy: the mark is the copy's, not the new conversation's
      const copy = fork('t1', true);
      for (const id of ['f4', 'f5']) P._onMessage.call(copy, { type: 'system', subtype: 'init', session_id: id });
      assert.deepStrictEqual([copy.sessionId, fs.existsSync(markOf('f4')), fs.existsSync(markOf('f5'))], ['f5', true, false]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  {
    const Gateway = require('../src/gateway.js'), { launchSettings, headlessLaunch } = require('../src/claudeAgent.js');
    const s = Gateway.signInSettings({ ANTHROPIC_API_KEY: 'sk-ant-exported' });
    assert.deepStrictEqual([s.apiKeyHelper, s.env.ANTHROPIC_API_KEY, s.env.ANTHROPIC_AUTH_TOKEN, s.env.CLAUDE_CODE_OAUTH_TOKEN, s.env.ANTHROPIC_BASE_URL, s.env.CLAUDE_CODE_USE_BEDROCK], ['', '', '', '', '', '0'], 'an exported key or a settings.json helper cannot outrank the login');
    const h = headlessLaunch({ signIn: true, env: { CLAUDE_CONFIG_DIR: '/h/c' } });
    assert.deepStrictEqual(h.settings, Gateway.signInSettings(), 'a sign-in\'s headless run has the sign-in settings');
    assert.strictEqual(h.env.CLAUDE_CONFIG_DIR, '/h/c');
    assert.deepStrictEqual(launchSettings({ signIn: true, offGateway: { bedrock: true } }), Gateway.signInSettings());
    // a tab's skill pack (note 251): its plugin settings beside the backend's, or alone where the backend has none
    const plug = { enabledPlugins: { 'pstack@open-pstack': true } };
    assert.deepStrictEqual(launchSettings({ signIn: true, pluginSettings: plug }), { ...Gateway.signInSettings(), ...plug }, 'beside the backend settings, none dropped');
    assert.deepStrictEqual(launchSettings({ pluginSettings: plug }), plug, 'with no backend settings: just enabledPlugins');
    assert.deepStrictEqual(headlessLaunch({ signIn: true, pluginSettings: plug }).settings, { ...Gateway.signInSettings(), ...plug });
  }
  // ---- each Claude way's process runs on its own way's credentials only, and on its own way's cloud or none (R83). What
  // this process exports that would put it on something else is cleared, in the environment the process is given and in its
  // settings, which rank above ~/.claude/settings.json's env block and a folder's own (Claude Code applies settings over the
  // environment). Its own key, or its gateway file's token, is in both too: one those files name would go before it. The
  // exports are this test's own, as a process would inherit them: process.env is left alone
  {
    const { claudeLaunchOf } = require('../src/profileLaunch.js'), { ClaudeAgent, headlessLaunch, launchSettings } = require('../src/claudeAgent.js');
    const { loadClaudeModels } = require('../src/models.js');
    // every switch Claude Code has for where it runs, each on
    const SWITCHES = ['BEDROCK', 'MANTLE', 'VERTEX', 'FOUNDRY', 'ANTHROPIC_AWS', 'ANTHROPIC_GOOGLE_CLOUD', 'GATEWAY'];
    const EXPORTED = { PATH: '/usr/bin', ANTHROPIC_API_KEY: 'sk-ant-exported-0000', ANTHROPIC_AUTH_TOKEN: 'exported-token-0000', CLAUDE_CODE_OAUTH_TOKEN: 'exported-oauth-0000',
      ANTHROPIC_BASE_URL: 'https://elsewhere.acme.example', ANTHROPIC_MODEL: 'acme-opus', ...Object.fromEntries(SWITCHES.map((s) => ['CLAUDE_CODE_USE_' + s, '1'])),
      ANTHROPIC_PROFILE: 'a-console-account', ANTHROPIC_FEDERATION_RULE_ID: 'a-rule', ANTHROPIC_ORGANIZATION_ID: 'an-org' };
    const THE_MACHINES = ['sk-ant-exported-0000', 'exported-token-0000', 'exported-oauth-0000'], SECRETS = [...THE_MACHINES, 'sk-ant-profile-0000', 'gw-file-token-0000', 'gw-file-key-0000'];
    const VARS = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_BASE_URL'];
    // a value this test did not give is not printed, should one come from this machine's environment
    const KNOWN = new Set(['', '0', '1', 'https://gw.acme.example', ...Object.values(EXPORTED), ...SECRETS]);
    const pick = (o) => Object.fromEntries(VARS.filter((k) => k in o).map((k) => [k, KNOWN.has(o[k]) ? o[k] : '(not this test\'s)']));
    // the switches that are on in it, and those it says nothing of
    const on = (o) => SWITCHES.filter((s) => o['CLAUDE_CODE_USE_' + s] === '1'), unsaid = (o) => SWITCHES.filter((s) => !('CLAUDE_CODE_USE_' + s in o));
    const PRINTS_TOKEN = process.platform === 'win32' ? 'echo %ANTHROPIC_AUTH_TOKEN%' : 'printf %s "$ANTHROPIC_AUTH_TOKEN"';
    let gwVars;
    const ctx = (o) => Object.assign({ home: '/h', env: {}, settingsEnv: () => ({}), machinePinned: () => false, readKey: () => 'sk-ant-profile-0000', gateway: () => ({ ok: true, vars: gwVars }), companyGateway: () => null }, o);
    // a process's environment and settings, for the profile, as a headless run beside its tab is given them
    const given = (profile, { pinned = false, baseUrl } = {}) => {
      const { opts } = claudeLaunchOf(profile, ctx({ machinePinned: () => pinned }));
      const h = headlessLaunch(opts, baseUrl, EXPORTED);
      const json = JSON.stringify(h.settings);
      for (const v of THE_MACHINES) assert(!json.includes(v), `${profile.way}: none of the machine's keys or tokens in its settings`);
      // whatever its environment sets or clears for the profile, its settings do too; all but the folder it runs in
      for (const k of Object.keys(opts.env)) assert.strictEqual(h.settings.env[k], k === 'CLAUDE_CONFIG_DIR' ? undefined : h.env[k], `${profile.way}: ${k} in its settings`);
      return { opts, env: pick(h.env), settings: pick(h.settings.env), helper: h.settings.apiKeyHelper, model: h.settings.env.ANTHROPIC_MODEL, clouds: { env: on(h.env), settings: on(h.settings.env), unsaid: unsaid(h.settings.env) } };
    };
    const NOWHERE_ELSE = { env: [], settings: [], unsaid: [] };   // every switch off in both, and none left to ~/.claude/settings.json
    const MINE = { id: 'p-1', vendor: 'claude', way: 'signIn', folder: '~/.config/agentic-works/profiles/p-1/claude' };
    const KEY = { id: 'k', vendor: 'claude', way: 'apiKey', keyFile: '~/.config/agentic-works/anthropic-key' };
    const GW = { id: 'g', vendor: 'claude', way: 'gateway', gatewayFile: '~/g.env' };
    const BED = { id: 'b', vendor: 'claude', way: 'bedrock', aws: { region: 'eu-west-1' } };

    // a sign-in: no exported key or token outranks its login; every cloud off, and its settings leave no gateway's address
    let r = given(MINE);
    assert.deepStrictEqual(r.env, { ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '', CLAUDE_CODE_OAUTH_TOKEN: '', ANTHROPIC_BASE_URL: 'https://elsewhere.acme.example' }, 'a sign-in\'s environment');
    assert.deepStrictEqual([r.settings, r.helper], [{ ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '', CLAUDE_CODE_OAUTH_TOKEN: '', ANTHROPIC_BASE_URL: '' }, ''], 'a sign-in\'s settings');
    assert.deepStrictEqual(r.clouds, NOWHERE_ELSE, 'a sign-in: on its account, not on a cloud the machine has switched on');

    // an Anthropic API key: its own key, and no other token, gateway address, helper or cloud beside it, so the key goes
    // only to Anthropic's API, whatever the environment or settings.json say; pinned machine or not
    for (const pinned of [false, true]) {
      r = given(KEY, { pinned });
      assert.deepStrictEqual(r.env, { ANTHROPIC_API_KEY: 'sk-ant-profile-0000', ANTHROPIC_AUTH_TOKEN: '', CLAUDE_CODE_OAUTH_TOKEN: '', ANTHROPIC_BASE_URL: '' }, `an API key's environment (pinned: ${pinned})`);
      assert.deepStrictEqual([r.settings, r.helper], [{ ANTHROPIC_API_KEY: 'sk-ant-profile-0000', ANTHROPIC_AUTH_TOKEN: '', CLAUDE_CODE_OAUTH_TOKEN: '', ANTHROPIC_BASE_URL: '' }, ''], `an API key's settings (pinned: ${pinned})`);
      assert.deepStrictEqual(r.clouds, NOWHERE_ELSE, `an API key: on Anthropic's API (pinned: ${pinned})`);
    }

    // a gateway: the file's token; the token variable it does not set blanked, claude.ai's token too, and in place of the
    // helper settings.json may name, one that prints the tab's own token, so none rides along to the gateway (the relay
    // forwards every header); every cloud off. Claude Code's switch for a gateway of its own kind is the machine's, or the
    // file's: the tab goes to its own gateway either way
    gwVars = { ANTHROPIC_BASE_URL: 'https://gw.acme.example', ANTHROPIC_AUTH_TOKEN: 'gw-file-token-0000' };
    r = given(GW, { baseUrl: 'https://gw.acme.example' });
    assert.deepStrictEqual(r.env, { ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: 'gw-file-token-0000', CLAUDE_CODE_OAUTH_TOKEN: '', ANTHROPIC_BASE_URL: 'https://gw.acme.example' }, 'a gateway\'s environment');
    assert.deepStrictEqual([r.settings, r.helper], [{ ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: 'gw-file-token-0000', CLAUDE_CODE_OAUTH_TOKEN: '', ANTHROPIC_BASE_URL: 'https://gw.acme.example' }, PRINTS_TOKEN], 'a gateway\'s settings');
    assert.deepStrictEqual(r.clouds, { env: ['GATEWAY'], settings: [], unsaid: ['GATEWAY'] }, 'a gateway: on it, not on a cloud');
    // a file with the other token, and a Vertex switch of its own, which it keeps
    gwVars = { ANTHROPIC_BASE_URL: 'https://gw.acme.example', ANTHROPIC_API_KEY: 'gw-file-key-0000', CLAUDE_CODE_USE_VERTEX: '1' };
    r = given(GW, { baseUrl: 'https://gw.acme.example' });
    assert.deepStrictEqual(r.env, { ANTHROPIC_API_KEY: 'gw-file-key-0000', ANTHROPIC_AUTH_TOKEN: '', CLAUDE_CODE_OAUTH_TOKEN: '', ANTHROPIC_BASE_URL: 'https://gw.acme.example' }, 'a gateway file\'s own values kept');
    assert.deepStrictEqual([r.settings, r.helper], [{ ANTHROPIC_API_KEY: 'gw-file-key-0000', ANTHROPIC_AUTH_TOKEN: '', CLAUDE_CODE_OAUTH_TOKEN: '', ANTHROPIC_BASE_URL: 'https://gw.acme.example' }, '']);
    assert.deepStrictEqual(r.clouds, { env: ['VERTEX', 'GATEWAY'], settings: ['VERTEX'], unsaid: ['GATEWAY'] }, 'the cloud the file itself switches on, and no other');
    // claude.ai's token is never passed on, though a file names it
    gwVars = { ANTHROPIC_BASE_URL: 'https://gw.acme.example', ANTHROPIC_AUTH_TOKEN: 'gw-file-token-0000', CLAUDE_CODE_OAUTH_TOKEN: 'exported-oauth-0000' };
    r = given(GW, { baseUrl: 'https://gw.acme.example' });
    assert.deepStrictEqual([r.env.CLAUDE_CODE_OAUTH_TOKEN, r.settings.CLAUDE_CODE_OAUTH_TOKEN], ['', ''], 'CLAUDE_CODE_OAUTH_TOKEN is only ever set to \'\'');

    // Bedrock: on Bedrock, and on no other cloud nor a gateway of Claude Code's own kind. Its second endpoint, Mantle, is
    // the machine's to switch on
    for (const pinned of [false, true]) {
      r = given(BED, { pinned });
      assert.deepStrictEqual(r.clouds, { env: ['BEDROCK', 'MANTLE'], settings: ['BEDROCK'], unsaid: ['MANTLE'] }, `Bedrock's environment and settings (pinned: ${pinned})`);
    }
    // a Console account the machine names, or its federated identity, goes before a login: a sign-in's process has neither.
    // A key, a gateway's token and Bedrock go before those, so any other keeps the names, for its commands (Anthropic's own
    // tools)
    const CONSOLE = ['ANTHROPIC_PROFILE', 'ANTHROPIC_FEDERATION_RULE_ID', 'ANTHROPIC_ORGANIZATION_ID'];
    for (const p of [MINE, KEY, GW, BED]) {
      const { env, settings } = headlessLaunch(claudeLaunchOf(p, ctx()).opts, undefined, EXPORTED);
      assert.deepStrictEqual([CONSOLE.map((k) => env[k]), CONSOLE.map((k) => settings.env[k])], p === MINE ? [['', '', 'an-org'], ['', '', undefined]] : [['a-console-account', 'a-rule', 'an-org'], [undefined, undefined, undefined]], `${p.way}: the machine's Console account`);
    }
    // the request headers a machine's own Claude Code sends are blanked, in the settings too, where they are another
    // place's (profileLaunch.test.js has where that is): the machine is on a gateway of its own here. Where they go along,
    // nothing is said of them, so Claude Code has them as it finds them
    const HEADERS = { ANTHROPIC_CUSTOM_HEADERS: 'x-api-key: machine-key-0000' };
    const headersOf = (p, file) => {
      const h = headlessLaunch(claudeLaunchOf(p, ctx({ settingsEnv: () => file })).opts, undefined, { ...EXPORTED, ...HEADERS });
      return [h.env.ANTHROPIC_CUSTOM_HEADERS, h.settings.env.ANTHROPIC_CUSTOM_HEADERS];
    };
    for (const p of [MINE, KEY, GW, BED]) assert.deepStrictEqual(headersOf(p, { ...HEADERS, ANTHROPIC_BASE_URL: 'https://elsewhere.acme.example' }), ['', ''], `${p.way}: none of the machine's headers`);
    for (const p of [MINE, KEY]) assert.deepStrictEqual(headersOf(p, HEADERS), [HEADERS.ANTHROPIC_CUSTOM_HEADERS, undefined], `${p.way}: the machine's own, on Anthropic as it is`);
    // none of them asks its own place for the model this process exports for the gateway it exports
    for (const p of [MINE, KEY, BED]) for (const pinned of [false, true]) assert.strictEqual(given(p, { pinned }).model, '', `${p.way}: a gateway's model, exported (pinned: ${pinned})`);
    // Bedrock's is on the models ~/.claude/settings.json names: its settings rank above that file, so they carry them
    const models = (file) => {
      const { env } = headlessLaunch(claudeLaunchOf(BED, ctx({ settingsEnv: () => file })).opts, undefined, {}).settings;
      return [env.ANTHROPIC_MODEL, env.ANTHROPIC_DEFAULT_OPUS_MODEL, env.AWS_REGION];
    };
    assert.deepStrictEqual(models({ ANTHROPIC_MODEL: 'us.anthropic.claude-opus-4-8' }), ['us.anthropic.claude-opus-4-8', '', 'eu-west-1'], 'the one the file names');
    assert.deepStrictEqual(models({ ANTHROPIC_BASE_URL: 'https://gw.acme.example', ANTHROPIC_MODEL: 'acme-opus', ANTHROPIC_DEFAULT_OPUS_MODEL: 'acme-opus' }), ['', '', 'eu-west-1'], 'a gateway\'s names cleared');

    // the tab's own process is given what a headless run is; and a profile's model list, loaded with its process's
    // launch, the same environment and settings. Settings with a key or a token in them are a file that is there as the
    // process starts, not an argument other users can read (settingsFile), and it's gone once it has ended. Compared
    // without printing them: they hold this machine's environment
    const same = require('util').isDeepStrictEqual, fs = require('fs'), path = require('path');
    const launches = path.join(process.env.HOME, '.cache', 'agentic-works', 'launches'), left = () => (fs.existsSync(launches) ? fs.readdirSync(launches) : []);
    const sdkSeeing = (seen) => ({ query: ({ options: { env, settings } }) => {
      const file = typeof settings === 'string' ? settings : '';
      seen.push({ env, file, settings: file ? JSON.parse(fs.readFileSync(file, 'utf8')) : settings });
      return Object.assign((async function* () { /* no messages */ })(), { supportedModels: async () => [{ value: 'default', displayName: 'Default', resolvedModel: 'claude-opus-5-5' }], getContextUsage: async () => ({ model: 'claude-opus-5-5' }), supportedCommands: async () => [] });
    } });
    const tab = (opts, sdk, events = []) => new ClaudeAgent(Object.assign({ cwd: '/w', executable: '/nonexistent/perch-test/claude', emit: (e) => events.push(e), askPermission: async () => ({ decision: 'deny' }), sdk }, opts));
    for (const [p, keyed] of [[MINE, false], [KEY, true], [BED, false], [GW, true]]) {
      const { opts } = claudeLaunchOf(p, ctx());
      const seen = [];
      await tab(opts, sdkSeeing(seen)).done;
      await loadClaudeModels({ cwd: '/w', settings: launchSettings(opts), env: opts.env, unset: opts.unset, sdk: sdkSeeing(seen) });
      const h = headlessLaunch(opts), relay = opts.gateway ? { ANTHROPIC_BASE_URL: seen[0].env.ANTHROPIC_BASE_URL } : {};
      if (opts.gateway) assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(relay.ANTHROPIC_BASE_URL), 'a gateway\'s tab, through its relay');
      assert(same(seen[0].env, Object.assign({}, h.env, relay, { CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS: '1', AW_SECRET_WINDOW: String(process.pid) }))
        && same(seen[0].settings, Object.assign({}, h.settings, { env: Object.assign({}, h.settings.env, relay) })), `${p.way}: the tab's process is given the same environment and settings`);
      assert(same(seen[1].env, h.env) && same(seen[1].settings, h.settings), `${p.way}: its model list is loaded with the same environment and settings`);
      assert.deepStrictEqual(seen.map((o) => [o.env.CLAUDE_CODE_USE_VERTEX, o.settings.env.CLAUDE_CODE_USE_FOUNDRY]), [['0', '0'], ['0', '0']], `${p.way}: Vertex and Foundry off`);
      assert.deepStrictEqual([seen.map((o) => path.dirname(o.file)), left()], [keyed ? [launches, launches] : ['.', '.'], []], `${p.way}: ${keyed ? 'its key in a file' : 'no key, and no file'}`);
    }

    // that file is there as long as the tab's process is: a program that reads its settings again finds them
    const holding = () => {   // a process that runs until it is let go
      let go, began; const started = new Promise((r) => { began = r; });
      return { started, end: () => go(), query: (q) => (async function* () { const gone = new Promise((r) => { go = r; }); began(q.options.settings); await gone; })() };
    };
    const key = claudeLaunchOf(KEY, ctx()).opts;
    let sdk = holding(), a = tab(key, sdk);
    const file = await sdk.started;
    assert.deepStrictEqual([left(), JSON.parse(fs.readFileSync(file, 'utf8')).env.ANTHROPIC_API_KEY], [[path.basename(file)], 'sk-ant-profile-0000'], 'while it runs');
    sdk.end(); await a.done;
    assert.deepStrictEqual(left(), [], 'and gone as it ends');
    // the tab closed while it runs: at once, without waiting for a process that is slow to end
    sdk = holding(); a = tab(key, sdk); await sdk.started;
    a.dispose();
    assert.deepStrictEqual(left(), [], 'gone as the tab closes');
    sdk.end(); await a.done;
    // a program that can't be started
    let events = [];
    await tab(key, { query: () => { throw new Error('spawn ENOENT'); } }, events).done;
    assert.deepStrictEqual([events.filter((e) => e.kind === 'error').map((e) => e.text), left()], [['spawn ENOENT'], []]);
    // and with no way to write it, nothing starts: neither with the key in its arguments nor without it. The tab says why,
    // and a gateway's relay stops
    const { Relay } = require('../src/relay.js'), stop = Relay.prototype.stop, home = process.env.HOME;
    let stopped = 0; Relay.prototype.stop = function () { stopped++; return stop.call(this); };
    process.env.HOME = fs.mkdtempSync(path.join(home, 'full-')); fs.writeFileSync(path.join(process.env.HOME, '.cache'), 'not a folder');
    try {
      for (const p of [KEY, GW]) {
        const seen = []; events = [];
        a = tab(claudeLaunchOf(p, ctx()).opts, sdkSeeing(seen), events); await a.done;
        assert.deepStrictEqual([seen.length, a.ended, a.alive, a.relay || null, events.map((e) => e.kind)], [0, true, false, null, ['error', 'busy']], `${p.way}: not started`);
        assert(/^Claude Code could not start: the settings file with its key could not be written: E/.test(events[0].text), events[0].text);
        assert.strictEqual(events[1].busy, false);
      }
      assert.strictEqual(stopped, 1);
      // a sign-in's has no key in its settings, so it needs no file
      const seen = []; await tab(claudeLaunchOf(MINE, ctx()).opts, sdkSeeing(seen)).done;
      assert.strictEqual(seen.length, 1);
    } finally { process.env.HOME = home; Relay.prototype.stop = stop; }
  }
  // ---- an org that refuses another account's session (note 230). Claude Code's own words, under its code session_owner
  // (the bundled Claude Code, 2.1.321), and the copy it allows, asked for with forkSession beside resume
  {
    const { ClaudeAgent, isOwnerRefusal } = require('../src/claudeAgent.js');
    const REFUSAL = 'This session belongs to another account, so nothing was sent. Send a message to choose which account to use.';
    assert.strictEqual(isOwnerRefusal(REFUSAL), true);
    assert.strictEqual(isOwnerRefusal('rate limit'), false);
    for (const x of [undefined, null, '', 'API Error: 401 {"type":"error","error":{"type":"authentication_error"}}']) assert.strictEqual(isOwnerRefusal(x), false, JSON.stringify(x));
    // a stand-in for the Agent SDK, which starts no claude: it keeps the options it is given, and gives the messages a
    // run gives. The executable named would fail at once if a real SDK were reached
    const run = async (opts, messages) => {
      let options = null; const events = [];
      const sdk = { query: (q) => { options = q.options; return (async function* () { for (const m of messages) yield m; })(); } };
      const a = new ClaudeAgent(Object.assign({ cwd: '/w', executable: '/nonexistent/perch-test/claude', emit: (e) => events.push(e), askPermission: async () => ({ decision: 'deny' }), sdk }, opts));
      await a.done;
      return { options, events, agent: a };
    };
    const init = (id) => ({ type: 'system', subtype: 'init', session_id: id, model: 'claude-opus-resolved', permissionMode: 'default', claude_code_version: '2.1.321' });
    // a copy: forkSession beside resume; its own id, which its first message gives, is said, for the tab to resume it
    let r = await run({ resume: 's', fork: true }, [init('copy-1')]);
    assert.deepStrictEqual([r.options.resume, r.options.forkSession], ['s', true]);
    assert.deepStrictEqual(r.events.filter((e) => e.kind === 'session'), [{ kind: 'session', id: 'copy-1' }], 'the copy\'s own id');
    // the session itself: no copy, and nothing new to say of its id
    r = await run({ resume: 's' }, [init('s')]);
    assert.deepStrictEqual([r.options.resume, 'forkSession' in r.options, r.events.filter((e) => e.kind === 'session')], ['s', false, []]);
    r = await run({ fork: true }, [init('new-1')]);
    assert.deepStrictEqual(['resume' in r.options, 'forkSession' in r.options], [false, false], 'a copy of nothing: a new session');
    // note 232: /clear starts another conversation in the same process, as Claude Code 2.1.357 says it: a reset with the
    // old id and one that is not the new one's, an init with the new id, then the turn's result
    {
      const reset = (old) => ({ type: 'conversation_reset', session_id: old, new_conversation_id: 'not-its-id' });
      const done = (id) => ({ type: 'result', subtype: 'success', session_id: id, total_cost_usd: 0 });
      const ids = (x) => x.events.filter((e) => e.kind === 'session').map((e) => e.id);
      const cleared = [init('one'), done('one'), reset('one'), init('two'), done('two')];
      let c = await run({}, cleared);
      assert.deepStrictEqual([ids(c), c.agent.sessionId], [['one', 'two'], 'two'], 'the conversation the process is on, said once each');
      assert.strictEqual(c.events.filter((e) => e.kind === 'result').pop().session, 'two');
      c = await run({}, [...cleared, reset('two'), init('three'), done('three')]);
      assert.deepStrictEqual([ids(c), c.agent.sessionId], [['one', 'two', 'three'], 'three'], 'and a second /clear');
      // the init alone names it
      const assistant = { type: 'assistant', session_id: 'another', parent_tool_use_id: null, message: { content: [] } };
      c = await run({}, [init('one'), reset('one'), done('other'), assistant, { type: 'system', subtype: 'status', session_id: 'yet-another' }]);
      assert.deepStrictEqual([ids(c), c.agent.sessionId], [['one'], 'one'], 'no other message changes a known id');
      c = await run({}, [init('one'), init('one')]);
      assert.deepStrictEqual(ids(c), ['one'], 'the id it has: nothing to say');
      c = await run({}, [init('one'), init(undefined)]);
      assert.deepStrictEqual([ids(c), c.agent.sessionId], [['one'], 'one'], 'one that names none: nothing to say, and the id is kept');
      c = await run({ resume: 'x' }, [init('x')]);
      assert.deepStrictEqual(ids(c), [], 'a session resumed as itself');
      c = await run({ resume: 'x' }, [init('x'), reset('x'), init('y')]);
      assert.deepStrictEqual([ids(c), c.agent.sessionId], [['y'], 'y'], 'cleared after a resume');
      // the new one's cost starts at 0, whatever the old one's was: also with no result of the /clear itself, as where
      // a plan is approved with its context cleared
      const costs = (x) => x.events.filter((e) => e.kind === 'result').map((e) => e.costTurn), cost = (id, usd) => ({ ...done(id), total_cost_usd: usd });
      c = await run({ resume: 'x', costBefore: 5 }, [init('x'), cost('x', 5.5), init('x'), cost('x', 6), reset('x'), init('y'), cost('y', 0.25), cost('y', 0.75)]);
      assert.deepStrictEqual(costs(c), [0.5, 0.5, 0.25, 0.5]);
      c = await run({ resume: 'x' }, [init('x'), reset('x'), init('y'), cost('y', 0.25)]);
      assert.deepStrictEqual(costs(c), [0.25], 'known, though the old one\'s wasn\'t');
    }
    // the tab's topic rule file, named to its process, where the agent writes the rule it is told (skills/agentic-works-topic)
    r = await run({ topicRule: '/h/.config/agentic-works/topic-rules/tab-1.md' }, [init('s')]);
    assert.strictEqual(r.options.env.AGENTIC_WORKS_TOPIC_RULE, '/h/.config/agentic-works/topic-rules/tab-1.md');
    // note 722: the window the tab belongs to, for the aw-mcp-filter its agent runs
    assert.strictEqual(r.options.env.AW_SECRET_WINDOW, String(process.pid));
    r = await run({}, [init('s')]);
    assert.strictEqual(r.options.env.AW_SECRET_WINDOW, String(process.pid), 'whatever the options');
    r = await run({}, [init('s')]);
    assert.strictEqual('AGENTIC_WORKS_TOPIC_RULE' in r.options.env, process.env.AGENTIC_WORKS_TOPIC_RULE !== undefined, 'none named: none added');
    process.env.AGENTIC_WORKS_TOPIC_RULE = '/the/window/s.md';   // a window started from such a tab's terminal
    r = await run({}, [init('s')]);
    assert.strictEqual('AGENTIC_WORKS_TOPIC_RULE' in r.options.env, false, "another tab's file is not passed on");
    delete process.env.AGENTIC_WORKS_TOPIC_RULE;
    // the refusal as Claude Code gives it: no request is made; an API error's message with its words, then a result it
    // marks as an error (a success's subtype, is_error), with the same words. A failed result, with them
    const apiError = (text) => ({ type: 'assistant', session_id: 's', parent_tool_use_id: null, uuid: 'u-1', error: 'invalid_request', is_api_error_message: true, api_error: 'stored_login_refused',
      message: { id: 'm-1', type: 'message', role: 'assistant', model: '<synthetic>', content: [{ type: 'text', text }], stop_reason: 'stop_sequence', usage: { input_tokens: 0, output_tokens: 0 } } });
    const result = (o) => Object.assign({ type: 'result', subtype: 'success', duration_ms: 4, duration_api_ms: 0, num_turns: 1, session_id: 's', total_cost_usd: 0, usage: { input_tokens: 0, output_tokens: 0 }, permission_denials: [], uuid: 'r-1' }, o);
    r = await run({ resume: 's' }, [init('s'), apiError(REFUSAL), result({ is_error: true, result: REFUSAL, api_error: 'stored_login_refused', stop_reason: 'stop_sequence' })]);
    const failed = r.events.filter((e) => e.kind === 'result');
    assert.deepStrictEqual(failed.map((e) => [e.ok, e.error]), [[false, REFUSAL]], 'a failed result, in Claude Code\'s words');
    // an answer is not
    r = await run({ resume: 's' }, [init('s'), result({ is_error: false, result: 'Noted.', stop_reason: 'end_turn' })]);
    assert.deepStrictEqual(r.events.filter((e) => e.kind === 'result').map((e) => [e.ok, e.error]), [[true, undefined]]);

    // ---- a sign-in's process runs without CLAUDE_SECURESTORAGE_CONFIG_DIR (R34), which this process may have (a VS Code
    // started from a Claude Code shell): removed, not blanked, as Claude Code reads it before CLAUDE_CONFIG_DIR for where
    // the login is, and takes '' as ~/.claude
    const { claudeLaunchOf } = require('../src/profileLaunch.js'), { headlessLaunch } = require('../src/claudeAgent.js');
    const ctx = { home: '/h', env: {}, settingsEnv: () => ({}), machinePinned: () => false, readKey: () => 'sk-ant-acme' };
    const work = claudeLaunchOf({ id: 'p-1', vendor: 'claude', way: 'signIn', folder: '~/.config/agentic-works/profiles/p-1/claude' }, ctx).opts;
    const personal = claudeLaunchOf({ id: 'p-0', vendor: 'claude', way: 'signIn', folder: '~/.claude' }, ctx).opts;
    const key = claudeLaunchOf({ id: 'k', vendor: 'claude', way: 'apiKey', keyFile: '~/.config/agentic-works/anthropic-key' }, ctx).opts;
    const had = process.env.CLAUDE_SECURESTORAGE_CONFIG_DIR;
    process.env.CLAUDE_SECURESTORAGE_CONFIG_DIR = '/elsewhere/claude';
    try {
      const envOf = async (opts) => (await run(opts, [init('s')])).options.env;
      const [w, p, k] = [await envOf(work), await envOf(personal), await envOf(key)];
      assert.deepStrictEqual(['CLAUDE_SECURESTORAGE_CONFIG_DIR' in w, w.CLAUDE_CONFIG_DIR, 'CLAUDE_SECURESTORAGE_CONFIG_DIR' in p], [false, '/h/.config/agentic-works/profiles/p-1/claude', false], 'a sign-in\'s process: its folder alone says where its login is, ~/.claude\'s too');
      assert.strictEqual(k.CLAUDE_SECURESTORAGE_CONFIG_DIR, '/elsewhere/claude', 'an API key\'s keeps it: it reads no login');
      assert.strictEqual('CLAUDE_SECURESTORAGE_CONFIG_DIR' in headlessLaunch(work).env, false, 'nor a headless run beside a sign-in\'s tab');
      assert.strictEqual(process.env.CLAUDE_SECURESTORAGE_CONFIG_DIR, '/elsewhere/claude', 'this process\'s own, left as it was');
    } finally { if (had === undefined) delete process.env.CLAUDE_SECURESTORAGE_CONFIG_DIR; else process.env.CLAUDE_SECURESTORAGE_CONFIG_DIR = had; }
  }
  // a pack's settings merged into the process's: its deny and hooks add to the process's own, never replace them
  {
    const base = { env: { A: '1' }, permissions: { deny: ['Bash(rm:*)'], allow: ['Read'] }, hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'true' }] }] } };
    const plug = { enabledPlugins: { 'pstack@open-pstack': true }, permissions: { deny: ['Skill(pstack:tdd)'] }, hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'x' }] }], SubagentStart: [{ hooks: [] }] } };
    assert.deepStrictEqual(mergeSettings(base, plug), { env: { A: '1' }, enabledPlugins: { 'pstack@open-pstack': true },
      permissions: { deny: ['Bash(rm:*)', 'Skill(pstack:tdd)'], allow: ['Read'] },
      hooks: { SessionStart: [...base.hooks.SessionStart, ...plug.hooks.SessionStart], SubagentStart: plug.hooks.SubagentStart } });
    assert.deepStrictEqual(mergeSettings(null, plug), plug);
    assert.strictEqual(mergeSettings(base, undefined), base);
    assert.deepStrictEqual(base.permissions.deny, ['Bash(rm:*)'], 'the arguments are not changed');
  }
  // ---- compacting (Sean, 2026-12-11: "when context is compacted on claude, atm, above the composer, it shows working...
  // is it possible to say compacting...?"). Claude Code (2.1.321) says "compacting" as it starts and again every 30 seconds
  // while it goes on; as it ends, a status that names no mode, "failed" and why when it failed. A status naming the mode it
  // changed to says nothing of compacting. The tab is told once as it starts and once as it ends; a failure is said with
  // Claude Code's reason, unless the user stopped it
  {
    const { ClaudeAgent } = require('../src/claudeAgent.js');
    const P = ClaudeAgent.prototype;
    const status = (s, more) => Object.assign({ type: 'system', subtype: 'status', status: s, session_id: 's' }, more);
    const boundary = { type: 'system', subtype: 'compact_boundary', session_id: 's', compact_metadata: { trigger: 'auto', pre_tokens: 180000 } };
    const told = (events) => events.filter((e) => e.kind === 'compacting' || (e.kind === 'status' && /compact/.test(e.text))).map((e) => (e.kind === 'compacting' ? e.on : e.text));
    // message by message
    const out = [], a = { sessionId: 's', waiting: [], emit: (e) => out.push(e), _taken: P._taken };
    const say = (m) => { P._onMessage.call(a, m); return told(out.splice(0)); };
    assert.deepStrictEqual(say(status('compacting')), [true], 'it starts');
    assert.deepStrictEqual(say(status('compacting')), [], 'said again 30 seconds on: nothing new');
    assert.deepStrictEqual(say(status(null, { permissionMode: 'plan' })), [], 'a change of mode meanwhile does not end it');
    assert.strictEqual(a.reportedMode, 'plan', 'and its mode is still read');
    assert.deepStrictEqual(say(status(null, { compact_result: 'success' })), [false], 'it ends');
    assert.deepStrictEqual(say(boundary), ['context compacted'], 'and is said as before');
    assert.deepStrictEqual([say(status('compacting')), say(boundary)], [[true], [false, 'context compacted']], 'the boundary ends it too');
    assert.deepStrictEqual([say(status('compacting')), say(status(null))], [[true], [false]], 'skipped: ended, nothing said');
    assert.deepStrictEqual([say(status('compacting')), say(status('requesting'))], [[true], [false]], 'a request of the conversation\'s own: over');
    assert.deepStrictEqual([say(status('requesting')), say(status(null, { permissionMode: 'default' }))], [[], []], 'no compacting: nothing');
    const why = 'Conversation too long. Press esc twice to go up a few messages and try again.';
    assert.deepStrictEqual([say(status('compacting')), say(status(null, { compact_result: 'failed', compact_error: why }))], [[true], [false, 'context not compacted: ' + why]], 'failed: why, in Claude Code\'s words');
    assert.deepStrictEqual(say(status(null, { compact_result: 'failed' })), ['context not compacted'], 'failed, with no reason given');
    for (const stopped of ['aborted', 'API Error: Request was aborted.', 'Compaction canceled.']) assert.deepStrictEqual(say(status(null, { compact_result: 'failed', compact_error: stopped })), [], 'the user stopped it: nothing to add');
    // the process ends while it compacts: ended with it
    const run = async (messages) => {
      const events = [], sdk = { query: () => (async function* () { for (const m of messages) yield m; })() };
      const agent = new ClaudeAgent({ cwd: '/w', executable: '/nonexistent/perch-test/claude', emit: (e) => events.push(e), askPermission: async () => ({ decision: 'deny' }), sdk });
      await agent.done;
      return told(events);
    };
    assert.deepStrictEqual(await run([status('compacting')]), [true, false], 'the process ended mid-way');
    assert.deepStrictEqual(await run([status('compacting'), status(null, { compact_result: 'success' })]), [true, false], 'ended once, not again as the process ends');
  }

  // ---- the tab's own look for the values the copies hid (note 721), as a window runs it: no look is given, so the tab
  // asks the windows' sockets, here a real server's in a folder of the test's own (AW_SECRET_SOCKET_DIR). An output that
  // holds a value a window keeps is withheld. A look that fails to load is said in the tab, once, and the rules still check
  {
    const fs = require('fs'), os = require('os'), path = require('path');
    const { startSecretServer, createHeldValues } = require('../src/secretServer');
    const j = (...p) => p.join('');
    const VALUE = j('Zq8vN2kLp4', 'Rt'), AKIA = j('AKIA', 'IOSFODNN7', 'EXAMPLE');
    const on = { enabled: true, ignore: [], commands: [], allowed: [] };
    const signal = new AbortController().signal;
    const bash = (out) => ({ stdout: out, stderr: '', interrupted: false, isImage: false });
    const stub = (seen, hooks = secretHooks) => {
      const a = { opts: { toolCheck: { config: () => on } }, emit: (ev) => seen.push(ev), _stop: async () => {}, ccVersion: '2.1.333',
        pendingAsks: new Set(), asked: new Set(), replaced: new Map(), waiting: [] };
      const h = hooks(a);
      return (out, id) => h.PostToolUse[0].hooks[0]({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'x' }, tool_response: bash(out), tool_use_id: id }, id, { signal });
    };
    const heldLine = "[Output withheld by Agentic Works' secret check: it held a value hidden in a copy.]";
    const dir = require('./shortTmp').shortTmp('aw-look-');   // short, as a socket's path must be, whatever TMPDIR is
    const was = process.env.AW_SECRET_SOCKET_DIR;
    process.env.AW_SECRET_SOCKET_DIR = dir;
    const held = createHeldValues();
    held.hold('teams:build', [{ handle: 'k7q2xm', value: VALUE, rule: 'Secret assignment', where: { item: 'Build chat' } }]);
    const server = await startSecretServer({ dir, held, ask: async () => false, pid: 4343 });
    try {
      const seen = [], post = stub(seen);
      let r = await post('x ' + VALUE, 'k1');
      assert.deepStrictEqual([r.continue, r.hookSpecificOutput && r.hookSpecificOutput.updatedToolOutput.stdout], [false, heldLine], 'the real look, through a real server');
      assert.deepStrictEqual(seen.map((e) => [e.kind, e.outcome, e.names]), [['secretFound', 'withheld', ['Value hidden in a copy']]], 'and no note of a missing look');
      assert.ok(!JSON.stringify(seen).includes(VALUE));
      assert.deepStrictEqual(await post('x ' + VALUE.slice(0, 11), 'k2'), {}, 'what no window holds passes');
      // the windows' module missing, or with no look in it: each tab says so once, and its rules check on
      const swPath = require.resolve('../src/secretWindows.js'), caPath = require.resolve('../src/claudeAgent.js');
      const kept = { sw: require.cache[swPath], ca: require.cache[caPath] };
      const loadWith = (exportsOf) => {   // claudeAgent.js loaded again, its require of secretWindows.js answered by exportsOf
        delete require.cache[caPath];
        require.cache[swPath] = { id: swPath, filename: swPath, loaded: true, get exports() { return exportsOf(); } };
        try { return require('../src/claudeAgent.js').secretHooks; } finally { require.cache[swPath] = kept.sw; require.cache[caPath] = kept.ca; }
      };
      for (const [exportsOf, why] of [[() => { throw new Error("Cannot find module './secretWindows'\nRequire stack: x"); }, "Cannot find module './secretWindows'"],
        [() => ({}), 'secretWindows.js has no lookForHeld']]) {
        const told = [], hooks = loadWith(exportsOf), p = stub(told, hooks);
        assert.deepStrictEqual(told, [{ kind: 'note', level: 'warn', text: `The secret check could not load its look for the values hidden in copies (${why}), so this tab's tool outputs are checked by its rules alone.` }], why);
        assert.deepStrictEqual(await p('x ' + VALUE, 'm1'), {}, 'no look: the held value is not found');
        r = await p('x ' + AKIA, 'm2');
        assert.deepStrictEqual([r.continue, told.filter((e) => e.kind === 'note').length], [false, 1], 'the rules still withhold; said once');
      }
      assert.strictEqual(require('../src/claudeAgent.js').secretHooks, secretHooks, 'the module as it was');
    } finally {
      await server.close();
      if (was === undefined) delete process.env.AW_SECRET_SOCKET_DIR; else process.env.AW_SECRET_SOCKET_DIR = was;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  // ---- fast mode (the footer's toggle, note 212): Claude Code's own switch, in the flag settings of the session
  // alone. A session of the Agent SDK is refused it unless its host asks for it there (its reason sdk_opt_in_required, the
  // bundled Claude Code 2.1.321), and each turn's first message and its result say how it stands
  {
    const { ClaudeAgent, launchSettings, headlessLaunch } = require('../src/claudeAgent.js');
    const tick = () => new Promise((r) => setImmediate(r));
    // a stand-in for the Agent SDK, which starts no claude: its query gives the messages pushed to it, as they are pushed,
    // and keeps each flag settings call; `flag(settings)` answers one (a throw refuses it, a promise holds it); with
    // `noFlags` it has no such call, as an SDK too old for it
    const start = (opts, { flag, Agent = ClaudeAgent, noFlags = false } = {}) => {
      const seen = { options: null, flags: [], events: [] }, ready = [], waiting = [];
      let over = false;
      const query = {
        [Symbol.asyncIterator]() { return { next: () => (ready.length ? Promise.resolve({ value: ready.shift(), done: false }) : over ? Promise.resolve({ value: undefined, done: true }) : new Promise((r) => waiting.push(r))) }; },
        applyFlagSettings: async (s) => { seen.flags.push(s); if (flag) await flag(s); },
      };
      if (noFlags) delete query.applyFlagSettings;
      const sdk = { query: (q) => { seen.options = q.options; return query; } };
      const agent = new Agent(Object.assign({ cwd: '/w', executable: '/nonexistent/perch-test/claude', emit: (e) => seen.events.push(e), askPermission: async () => ({ decision: 'deny' }), sdk }, opts));
      const push = async (m) => { const r = waiting.shift(); if (r) r({ value: m, done: false }); else ready.push(m); await tick(); };
      const end = async () => { over = true; for (const r of waiting.splice(0)) r({ value: undefined, done: true }); await agent.done; };
      return Object.assign(seen, { agent, push, end, fast: () => seen.events.filter((e) => e.kind === 'fast') });
    };
    const init = (more) => Object.assign({ type: 'system', subtype: 'init', session_id: 's', model: 'claude-opus-resolved', permissionMode: 'default' }, more);
    const result = (more) => Object.assign({ type: 'result', subtype: 'success', is_error: false, duration_ms: 1, num_turns: 1, session_id: 's' }, more);

    // a turn Claude Code began for work in the background that ended, and ended without asking the model: its result
    // says so. Not that of one that asked, that failed, or that a message began (a command answered on this computer)
    for (const [more, unasked] of [[{}, true], [{ num_turns: 1 }, undefined], [{ is_error: true, result: 'No.' }, undefined], [{ origin: { kind: 'human' } }, undefined], [{ origin: undefined }, undefined]]) {
      const own = start({}); await own.push(init());
      await own.push(result({ num_turns: 0, result: '', origin: { kind: 'task-notification' }, ...more }));
      assert.deepStrictEqual(own.events.filter((e) => e.kind === 'result').map((e) => e.unasked), [unasked], JSON.stringify(more));
      await own.end();
    }

    // asked at its start: in the settings the process is given, beside its backend's; unasked, they are as they were
    let r = start({ fast: true });
    assert.deepStrictEqual(r.options.settings, { fastMode: true }, 'a process with no settings of its own');
    await r.end();
    r = start({});
    assert.strictEqual('settings' in r.options, false, 'unasked: none, as before');
    await r.end();
    r = start({ signIn: true, fast: true });
    assert.deepStrictEqual(r.options.settings, { ...launchSettings({ signIn: true }), fastMode: true }, 'beside a sign-in\'s');
    await r.end();
    r = start({ signIn: true });
    assert.deepStrictEqual(r.options.settings, launchSettings({ signIn: true }), 'a sign-in\'s alone');
    await r.end();
    r = start({ fast: 'yes' });
    assert.deepStrictEqual(r.options.settings, { fastMode: true }, 'asked is asked: the settings say true');
    await r.end();
    // never a headless run beside the tab (its topic), which is given the tab's options: the launch settings leave it out
    assert.strictEqual(launchSettings({ fast: true }), null);
    assert.deepStrictEqual(headlessLaunch({ signIn: true, fast: true }).settings, launchSettings({ signIn: true }));

    // turned on in a running session: the flag settings, as /effort's. Asked again while it is on (the tab has moved to
    // another model), it goes off first: Claude Code turns it on for Fable 5.2 only when it is turned on while the
    // session runs that model, and a flag already on is no change to it
    r = start({});
    await r.agent.setFast(true);
    assert.deepStrictEqual(r.flags, [{ fastMode: true }], 'on, from off: one change');
    await r.agent.setFast(true);
    assert.deepStrictEqual(r.flags.slice(1), [{ fastMode: false }, { fastMode: true }], 'on, from on: off, then on');
    await r.agent.setFast(false);
    assert.deepStrictEqual(r.flags.slice(3), [{ fastMode: false }], 'off');
    await r.agent.setFast(false);
    assert.deepStrictEqual(r.flags.slice(4), [{ fastMode: false }], 'off, from off: said again, never an on');
    await r.agent.setFast(true);
    assert.deepStrictEqual(r.flags.slice(5), [{ fastMode: true }], 'and on from off again: one change');
    assert.deepStrictEqual(r.events.filter((e) => e.kind === 'error' || e.kind === 'fast'), [], 'a change taken is not said: the tab shows its own choice from the asking, and Claude Code says how it stands with the next turn');
    await r.end();
    r = start({ fast: true });
    await r.agent.setFast(true);
    assert.deepStrictEqual(r.flags, [{ fastMode: false }, { fastMode: true }], 'a process started with it has it on: off, then on');
    await r.end();
    r = start({ fast: true });
    await r.agent.setFast(false);
    assert.deepStrictEqual(r.flags, [{ fastMode: false }], 'and off is one change');
    await r.end();
    r = start({});
    await r.agent.setFast('yes');
    await r.agent.setFast(0);
    assert.deepStrictEqual(r.flags, [{ fastMode: true }, { fastMode: false }], 'asked is asked: Claude Code is told true or false');
    await r.end();

    // how it stands, as Claude Code says it: at a turn's start (init) and at its end (result), with its reason when it
    // has one. No other message is read for it, nor one that does not say
    r = start({ fast: true });
    await r.push(init({ fast_mode_state: 'on' }));
    await r.push(result({ fast_mode_state: 'cooldown' }));
    await r.push(init({ fast_mode_state: 'off', fast_mode_disabled_reason: 'extra_usage_disabled' }));
    await r.push(result({ fast_mode_state: 'off', fast_mode_disabled_reason: 'preference' }));
    assert.deepStrictEqual(r.fast(), [{ kind: 'fast', state: 'on', why: '' }, { kind: 'fast', state: 'cooldown', why: '' }, { kind: 'fast', state: 'off', why: 'extra_usage_disabled' }, { kind: 'fast', state: 'off', why: 'preference' }]);
    const n = r.fast().length;
    await r.push(init({}));
    await r.push(result({}));
    await r.push(init({ fast_mode_state: null, fast_mode_disabled_reason: 'free' }));
    await r.push({ type: 'system', subtype: 'status', status: 'requesting', fast_mode_state: 'on', session_id: 's' });
    await r.push({ type: 'assistant', message: { content: [] }, fast_mode_state: 'on', session_id: 's' });
    assert.strictEqual(r.fast().length, n, 'a message that does not say, or is neither: nothing');
    await r.push(result({ fast_mode_state: 'off', fast_mode_disabled_reason: 7 }));
    assert.deepStrictEqual(r.fast().slice(n), [{ kind: 'fast', state: 'off', why: '' }], 'a reason that is no word is none');
    await r.end();

    // usage credits that run out in a fast turn: Claude Code runs each refused request again at standard speed, keeps
    // fast mode on and goes on saying so, and gives a notice, once a turn. The notice is passed on as a refusal for want
    // of credits, at once: also while a change is unanswered, and in the turn it was asked in, being of the account and
    // not of the turn. No other notice is read for it
    {
      const notice = (more) => Object.assign({ type: 'system', subtype: 'notification', key: 'fast-mode-overage-rejected', text: 'Fast mode disabled · Out of usage credits', priority: 'immediate', color: 'error', session_id: 's' }, more);
      const OUT = { kind: 'fast', state: 'off', why: 'extra_usage_disabled' };
      r = start({ fast: true });
      r.agent.send('go');
      await r.push(init({ fast_mode_state: 'on' }));
      await r.push(notice({ key: 'fast-mode-cooldown-started' }));
      await r.push(notice({ key: undefined }));
      assert.strictEqual(r.fast().length, 1, 'another notice: nothing');
      await r.push(notice());
      assert.deepStrictEqual(r.fast().slice(1), [OUT], 'said in the turn, before its result');
      await r.agent.setFast(false);   // as the tab does, refused
      await r.push(result({ fast_mode_state: 'on' }));
      assert.strictEqual(r.fast().length, 2, 'that turn\'s result still says on: not passed on');
      await r.push(init({ fast_mode_state: 'off' }));
      assert.deepStrictEqual(r.fast().slice(2), [{ kind: 'fast', state: 'off', why: '' }], 'and the next turn says how it stands');
      await r.end();
      let answer;
      r = start({ fast: true }, { flag: () => new Promise((res) => { answer = res; }) });
      r.agent.send('go');
      await r.push(init({ fast_mode_state: 'on' }));
      const asked = r.agent.setFast(false); await tick();
      await r.push(notice());
      assert.deepStrictEqual(r.fast().slice(1), [OUT], 'while a change is unanswered');
      answer(); await asked;
      await r.push(notice());
      assert.deepStrictEqual(r.fast().slice(2), [OUT], 'and in the turn it was asked in');
      await r.end();
    }

    // a change on its way: what Claude Code says before it answers is of the state before the change. Nothing is said
    // of it, nor that it was taken: the next turn says how it stands
    {
      let answer; const held = () => new Promise((res) => { answer = res; });
      r = start({}, { flag: held });
      const asked = r.agent.setFast(true); await tick();
      await r.push(result({ fast_mode_state: 'off', fast_mode_disabled_reason: 'sdk_opt_in_required' }));
      assert.deepStrictEqual(r.fast(), [], 'the turn the change was asked in: its result is of the state before');
      answer(); await asked;
      assert.deepStrictEqual(r.fast(), [], 'answered: nothing is said of that');
      await r.push(init({ fast_mode_state: 'on' }));
      assert.deepStrictEqual(r.fast(), [{ kind: 'fast', state: 'on', why: '' }], 'and the next word counts');
      // two changes on their way: the first answered, the second not yet. A turn that starts then, and its result, are
      // of the state before the second
      const first = r.agent.setFast(false); await tick(); const answerFirst = answer;
      const second = r.agent.setFast(false); await tick();
      answerFirst(); await first;
      await r.push(init({ fast_mode_state: 'off' }));
      await r.push(result({ fast_mode_state: 'off' }));
      assert.strictEqual(r.fast().length, 1, 'one still on its way: nothing yet');
      answer(); await second;
      assert.strictEqual(r.fast().length, 1, 'both answered: nothing said of that');
      await r.push(init({ fast_mode_state: 'on' }));
      assert.strictEqual(r.fast().length, 2, 'and the next word counts');
      await r.end();
      // asked with no turn known to be under way: a result read after the change's answer, before any turn has started,
      // is of a turn that began before it, and is not passed on. A turn started since says how it stands, at its start
      // and at its end
      r = start({}, { flag: held });
      const late = r.agent.setFast(true); await tick();
      answer(); await late;
      await r.push(result({ fast_mode_state: 'off', fast_mode_disabled_reason: 'sdk_opt_in_required' }));
      assert.deepStrictEqual(r.fast(), [], 'a result with no turn started since the change: not of it');
      await r.push(init({}));
      await r.push(result({ fast_mode_state: 'on' }));
      assert.deepStrictEqual(r.fast(), [{ kind: 'fast', state: 'on', why: '' }], 'a turn started since, whatever its first message said: its result counts');
      await r.end();
      // a turn whose first message is read while the change is unanswered is of the state before as well: neither that
      // message nor its result is passed on, whenever the result is read
      r = start({}, { flag: held });
      const behind = r.agent.setFast(true); await tick();
      await r.push(init({ fast_mode_state: 'off', fast_mode_disabled_reason: 'sdk_opt_in_required' }));
      assert.deepStrictEqual(r.fast(), [], 'a turn started before the answer: its first message is of the state before');
      answer(); await behind;
      await r.push(result({ fast_mode_state: 'off', fast_mode_disabled_reason: 'sdk_opt_in_required' }));
      assert.deepStrictEqual(r.fast(), [], 'and its result, read after the answer, is no word of the change');
      await r.push(init({ fast_mode_state: 'on' }));
      assert.deepStrictEqual(r.fast(), [{ kind: 'fast', state: 'on', why: '' }], 'the turn after says how it stands');
      await r.end();
    }

    // a turn says how fast mode stood as it began, in its first message and in its result alike (read in the Claude
    // Code 2.1.321 program), and Claude Code takes a change at once, while a turn runs too. So a turn that was under
    // way when the change was asked, or sent and not begun, may have begun before it, though its first message is read
    // after the answer: nothing it says is passed on. The first turn after it says how it stands
    {
      // a message sent, its turn not begun: the change is asked and answered, and then the turn says it began without
      r = start({});
      r.agent.send('go');
      await r.agent.setFast(true);
      await r.push(init({ fast_mode_state: 'off', fast_mode_disabled_reason: 'sdk_opt_in_required' }));
      assert.deepStrictEqual(r.fast(), [], 'sent before the change, begun before it for all that is known: its first message is no word of the change');
      await r.push(result({ fast_mode_state: 'off', fast_mode_disabled_reason: 'sdk_opt_in_required' }));
      assert.deepStrictEqual(r.fast(), [], 'nor is its result');
      await r.push(init({ fast_mode_state: 'on' }));
      await r.push(result({ fast_mode_state: 'cooldown' }));
      assert.deepStrictEqual(r.fast(), [{ kind: 'fast', state: 'on', why: '' }, { kind: 'fast', state: 'cooldown', why: '' }], 'the turn after it says how it stands, at its start and at its end');
      await r.end();
      // a turn under way, its first message read: the change is taken at once, and the turn's result is still of the
      // state it began with. A message queued behind it begins after the change: its turn says how it stands
      r = start({ fast: true });
      r.agent.send('one');
      await r.push(init({ fast_mode_state: 'on' }));
      r.agent.send('two');
      await r.agent.setFast(false);
      await r.push(result({ fast_mode_state: 'on' }));
      assert.deepStrictEqual(r.fast(), [{ kind: 'fast', state: 'on', why: '' }], 'the turn it was asked in: its result is of the state before');
      await r.push(init({ fast_mode_state: 'off' }));
      assert.deepStrictEqual(r.fast().slice(1), [{ kind: 'fast', state: 'off', why: '' }], 'the queued one began after that turn ended: it says how it stands');
      await r.push(result({ fast_mode_state: 'off' }));
      assert.strictEqual(r.fast().length, 3, 'and so does its result');
      await r.end();
      // the change asked as a turn ends: that turn's result is read before the answer, and the queued message's turn
      // may have begun before the change was taken. Neither says how it stands; the turn after does
      {
        let answer; const held = () => new Promise((res) => { answer = res; });
        r = start({}, { flag: held });
        r.agent.send('one');
        await r.push(init({ fast_mode_state: 'off' }));
        r.agent.send('two');
        const asked = r.agent.setFast(true); await tick();
        await r.push(result({ fast_mode_state: 'off' }));
        answer(); await asked;
        await r.push(init({ fast_mode_state: 'off' }));
        await r.push(result({ fast_mode_state: 'off' }));
        assert.strictEqual(r.fast().length, 1, 'the queued turn: for all that is known it began before the change');
        await r.push(init({ fast_mode_state: 'on' }));
        assert.deepStrictEqual(r.fast().slice(1), [{ kind: 'fast', state: 'on', why: '' }]);
        await r.end();
      }
      // asked in an idle tab, the message sent after it: Claude Code reads them in that order, so the turn began after
      // the change, and its first message says how it stands, a refusal too; also when the message went before the
      // answer was read
      r = start({});
      await r.agent.setFast(true);
      r.agent.send('go');
      await r.push(init({ fast_mode_state: 'off', fast_mode_disabled_reason: 'extra_usage_disabled' }));
      assert.deepStrictEqual(r.fast(), [{ kind: 'fast', state: 'off', why: 'extra_usage_disabled' }], 'sent after the change: its turn says how it stands');
      await r.end();
      {
        let answer; const held = () => new Promise((res) => { answer = res; });
        r = start({}, { flag: held });
        const asked = r.agent.setFast(true); await tick();
        r.agent.send('go');
        answer(); await asked;
        await r.push(init({ fast_mode_state: 'on' }));
        assert.deepStrictEqual(r.fast(), [{ kind: 'fast', state: 'on', why: '' }], 'asked while idle, the message sent before its answer: still after the change');
        await r.end();
      }
      // one change in an idle tab, the next while a turn runs: the second is what the turn under way is not a word of.
      // And the other way round: once that turn has ended, a change asked in the idle tab is said by the next turn
      r = start({});
      await r.agent.setFast(true);
      r.agent.send('go');
      await r.agent.setFast(false);
      await r.push(init({ fast_mode_state: 'on' }));
      assert.deepStrictEqual(r.fast(), [], 'a change asked since the message went: its turn is no word of that one');
      await r.push(result({ fast_mode_state: 'on' }));
      assert.deepStrictEqual(r.fast(), []);
      await r.agent.setFast(true);
      r.agent.send('again');
      await r.push(init({ fast_mode_state: 'on' }));
      assert.deepStrictEqual(r.fast(), [{ kind: 'fast', state: 'on', why: '' }], 'the turn over, a change asked in the idle tab: the next turn says');
      await r.end();
      // a change Claude Code does not take, asked while a turn runs: nothing that turn says is passed on either
      r = start({}, { flag: () => { throw new Error('not now'); } });
      r.agent.send('go');
      await r.agent.setFast(true);
      await r.push(init({ fast_mode_state: 'off' }));
      await r.push(result({ fast_mode_state: 'off' }));
      assert.deepStrictEqual(r.fast(), [{ kind: 'fast', state: '', why: 'error', text: 'not now' }]);
      await r.push(init({ fast_mode_state: 'off' }));
      assert.strictEqual(r.fast().length, 2, 'and the turn after says how it stands');
      await r.end();
    }

    // changes one after the other, none answered yet (one that comes with a change of model still on its way waits
    // behind it): each is sent as it is asked, both steps of an on from on too, so Claude Code has them in the order
    // they were made and the last one stands. Nothing is passed on while any is unanswered
    {
      const answers = [], held = () => new Promise((res) => answers.push(res));
      r = start({ fast: true }, { flag: held });
      const moved = r.agent.setFast(true);       // the tab moved to another model, fast mode kept: off, then on
      const standard = r.agent.setFast(false);   // then it was turned off
      assert.deepStrictEqual(r.flags, [{ fastMode: false }, { fastMode: true }, { fastMode: false }], 'all sent as they were asked, in that order: the off is last');
      const again = r.agent.setFast(true);       // and on once more: from off, one change
      assert.deepStrictEqual(r.flags.slice(3), [{ fastMode: true }], 'it knows what it asked last, answered or not');
      await tick();
      assert.deepStrictEqual(r.fast(), [], 'none answered: nothing said');
      for (const res of answers.splice(0, 3)) res();
      await moved; await standard; await tick();
      await r.push(init({ fast_mode_state: 'off' }));
      assert.deepStrictEqual(r.fast(), [], 'one still on its way: a turn that starts now is of the state before it');
      answers[0](); await again;
      assert.deepStrictEqual([r.fast(), r.flags.length], [[], 4], 'all answered: nothing is said of that, and nothing more was asked');
      await r.push(init({ fast_mode_state: 'on' }));
      assert.deepStrictEqual(r.fast(), [{ kind: 'fast', state: 'on', why: '' }], 'and the next turn says how it stands');
      await r.end();
    }

    // a process that has ended is asked nothing, and says nothing: the tab's choice is for the next process
    r = start({});
    await r.push(init({ fast_mode_state: 'off' }));
    await r.end();
    await r.agent.setFast(true);
    assert.deepStrictEqual([r.flags, r.fast().slice(1)], [[], []], 'an ended process');
    await r.agent.setFast(false);
    assert.deepStrictEqual([r.flags, r.fast().slice(1)], [[], []], 'each change while it is ended');
    // nor its model, effort or mode, which the Agent SDK refuses then, in these words. While it runs, a change of one that
    // is refused is said
    {
      const asked = [], refuse = (what, why) => async (v) => { asked.push([what, v]); throw new Error(why); };
      const calls = (why) => ({ setModel: refuse('model', why), applyFlagSettings: refuse('flags', why), setPermissionMode: refuse('mode', why) });
      const change = async () => { await r.agent.setModel('opus'); await r.agent.setEffort('low'); await r.agent.setPermissionMode('plan'); };
      r = start({});
      Object.assign(r.agent.query, calls('not now'));
      await change();
      assert.deepStrictEqual([asked.splice(0), r.events.filter((e) => e.kind === 'error').map((e) => e.text)], [[['model', 'opus'], ['flags', { effortLevel: 'low' }], ['mode', 'plan']], ['could not set model: not now', 'could not set effort: not now', 'could not set mode: not now']]);
      await r.end();
      Object.assign(r.agent.query, calls('Query closed before response received'));
      const n = r.events.length;
      await change();
      assert.deepStrictEqual([asked, r.events.slice(n)], [[], []]);
    }

    // a change Claude Code does not take: said as its own event, with its words, for the tab to say once; it claims no
    // state, which the next turn says
    r = start({}, { flag: (s) => { if (s.fastMode === true) throw new Error('apply_flag_settings: no such setting'); } });
    await r.agent.setFast(true);
    assert.deepStrictEqual(r.events.filter((e) => e.kind === 'error' || e.kind === 'fast'), [{ kind: 'fast', state: '', why: 'error', text: 'apply_flag_settings: no such setting' }]);
    await r.push(init({ fast_mode_state: 'off' }));
    assert.deepStrictEqual(r.fast().slice(1), [{ kind: 'fast', state: 'off', why: '' }], 'and the next word counts again');
    // after a change it did not take, how the switch stands is not known: it is taken as on, so on again starts from off.
    // Of its two steps the second alone is refused here: said once
    await r.agent.setFast(true);
    assert.deepStrictEqual(r.flags, [{ fastMode: true }, { fastMode: false }, { fastMode: true }]);
    assert.deepStrictEqual(r.fast().slice(2), [{ kind: 'fast', state: '', why: 'error', text: 'apply_flag_settings: no such setting' }], 'the second step refused');
    await r.end();
    r = start({ fast: true }, { flag: () => { throw new Error('stream closed'); } });
    await r.agent.setFast(true);
    assert.deepStrictEqual([r.flags, r.fast()], [[{ fastMode: false }, { fastMode: true }], [{ kind: 'fast', state: '', why: 'error', text: 'stream closed' }]], 'both steps are asked at once; that they were not taken is said once');
    await r.end();
    // nor is it known after an off not taken: on again starts with the off, the first of its two steps, which is
    // refused again, and said so though the second was taken
    r = start({ fast: true }, { flag: (s) => { if (s.fastMode === false) throw new Error('not now'); } });
    await r.agent.setFast(false);
    await r.agent.setFast(true);
    assert.deepStrictEqual(r.flags, [{ fastMode: false }, { fastMode: false }, { fastMode: true }]);
    assert.deepStrictEqual(r.fast(), [{ kind: 'fast', state: '', why: 'error', text: 'not now' }, { kind: 'fast', state: '', why: 'error', text: 'not now' }], 'the first step refused');
    await r.end();
    r = start({}, { flag: () => { throw 'a plain word'; } });   // eslint-disable-line no-throw-literal
    await r.agent.setFast(false);
    assert.deepStrictEqual(r.fast(), [{ kind: 'fast', state: '', why: 'error', text: 'a plain word' }], 'whatever was thrown');
    await r.end();
    // an Agent SDK with no such call: said the same way, not thrown
    r = start({}, { noFlags: true });
    await r.agent.setFast(true);
    assert.deepStrictEqual(r.fast().map((e) => [e.state, e.why, /applyFlagSettings/.test(e.text)]), [['', 'error', true]]);
    await r.end();

    // asked before the process is there (its start waits on something): it starts so, with no change to ask
    {
      let open; const gate = new Promise((res) => { open = res; });
      class Late extends ClaudeAgent { async _run() { await gate; return super._run(); } }
      r = start({ fast: true }, { Agent: Late });
      await r.agent.setFast(false);
      open(); await tick();
      assert.deepStrictEqual([r.flags, 'settings' in r.options, r.events.filter((e) => e.kind === 'error' || e.kind === 'fast')], [[], false, []], 'taken back before the start: started without, and nothing said of it');
      await r.end();
      let open2; const gate2 = new Promise((res) => { open2 = res; });
      class Later extends ClaudeAgent { async _run() { await gate2; return super._run(); } }
      r = start({}, { Agent: Later });
      await r.agent.setFast(true);
      open2(); await tick();
      assert.deepStrictEqual([r.flags, r.options.settings], [[], { fastMode: true }], 'asked before the start: started with');
      await r.agent.setFast(true);
      assert.deepStrictEqual(r.flags, [{ fastMode: false }, { fastMode: true }], 'and it knows it is on');
      await r.end();
    }
  }
  // ---- a limit, as a record beside Claude Code's own words (note 232): whatever it says of one, and a refusal, just
  // before the message that says it, so that a tab can mark the account and go on with the next
  {
    const { ClaudeAgent, headlessLaunch, launchSettings } = require('../src/claudeAgent.js');
    // a stand-in for the Agent SDK, which starts no claude: its query says nothing until end() ends it, and takes none
    // of the messages sent, which queue() has
    const start = (opts) => {
      const events = []; let options = null, over; const open = new Promise((r) => { over = r; });
      const sdk = { query: (q) => { options = q.options; return (async function* () { await open; })(); } };
      const agent = new ClaudeAgent(Object.assign({ cwd: '/w', resume: 's', executable: '/nonexistent/perch-test/claude', emit: (e) => events.push(e), askPermission: async () => ({ decision: 'deny' }), sdk }, opts));
      return { agent, events, options, queue: () => agent.queue.items, end: () => { over(); return agent.done; } };
    };
    const turn = (...messages) => { const { agent, events, end } = start(); for (const m of messages) agent._onMessage(m); const said = events.slice(); end(); return said; };
    // their kinds, but for what every run emits
    const kinds = (events) => events.filter((e) => e.kind !== 'busy' && e.kind !== 'responded' && e.text !== 'ready').map((e) => e.kind);
    const find = (events, kind) => events.find((e) => e.kind === kind);
    const WORDS = "You've hit your 5-hour limit · resets 4pm", INFO = { status: 'rejected', resetsAt: 1798156800, rateLimitType: 'five_hour', isUsingOverage: false };
    const EVENT = { type: 'rate_limit_event', rate_limit_info: INFO, uuid: 'e-1', session_id: 's' };
    const REFUSED = { type: 'assistant', error: 'rate_limit', api_error_params: { rate_limit_info: INFO }, parent_tool_use_id: null, uuid: 'm-1', session_id: 's', message: { model: '<synthetic>', content: [{ type: 'text', text: WORDS }] } };
    const RESULT = { type: 'result', subtype: 'success', is_error: true, result: WORDS, duration_ms: 4, num_turns: 1, session_id: 's' };

    // `turn(...messages)`: what one run of the agent emits for these messages of the SDK's, as [kind, …]
    assert.deepStrictEqual(kinds(turn(EVENT, REFUSED, RESULT)), ['limit', 'refusal', 'text', 'result'], 'the record before the words');
    assert.deepStrictEqual(kinds(turn({ ...REFUSED, error: 'authentication_failed' })), ['refusal', 'loginFailed', 'text']);
    assert.strictEqual(find(turn({ ...REFUSED, parent_tool_use_id: 'toolu_1' }), 'refusal').sub, true, "a sub-agent's");
    assert.strictEqual(find(turn(EVENT, RESULT, { ...REFUSED, api_error_params: undefined }), 'refusal'), undefined, "a limit named in an earlier turn isn't this one's");

    // both records, whole; a refusal by the turn's event, where the message has no record; all of a message's words
    const LIMIT = { of: 'limit', limit: 'five_hour', model: '', ends: 1798156800000, code: '' };
    assert.deepStrictEqual(find(turn(EVENT), 'limit'), { kind: 'limit', status: 'rejected', limit: 'five_hour', ends: 1798156800000, credits: false, code: '' });
    assert.deepStrictEqual(find(turn(REFUSED), 'refusal'), { kind: 'refusal', refusal: LIMIT, words: WORDS, sub: false });
    assert.deepStrictEqual(find(turn(EVENT, { ...REFUSED, api_error_params: undefined }), 'refusal').refusal, LIMIT);
    assert.deepStrictEqual(find(turn({ ...EVENT, rate_limit_info: { ...INFO, status: 'allowed_warning' } }, EVENT, { ...REFUSED, api_error_params: undefined }), 'refusal').refusal, LIMIT, 'by the last one, not the warning before it');
    assert.strictEqual(find(turn({ ...REFUSED, message: { content: ['One.', 'Two.'].map((text) => ({ type: 'text', text })) } }), 'refusal').words, 'One.\nTwo.');
    // each event on a limit is passed on, one that refuses nothing too; one that says nothing isn't
    assert.deepStrictEqual(turn(...['allowed', 'allowed_warning', 'rejected'].map((status) => ({ ...EVENT, rate_limit_info: { ...INFO, status } }))).filter((e) => e.kind === 'limit').map((e) => e.status), ['allowed', 'allowed_warning', 'rejected']);
    assert.deepStrictEqual([kinds(turn({ type: 'rate_limit_event' })), kinds(turn({ ...EVENT, rate_limit_info: {} }))], [[], []]);
    // an answer that credits pay for is no refusal, though its event says rejected; a sub-agent's login isn't the tab's
    const answer = { ...REFUSED, error: undefined, api_error_params: undefined, message: { id: 'a-1', model: 'claude-opus-5-6', content: [{ type: 'text', text: 'Done.' }] } };
    assert.deepStrictEqual(kinds(turn({ ...EVENT, rate_limit_info: { ...INFO, isUsingOverage: true } }, answer)), ['limit', 'text']);
    assert.deepStrictEqual(kinds(turn({ ...REFUSED, error: 'authentication_failed', parent_tool_use_id: 'toolu_1' })), ['refusal', 'text']);

    // Claude Code's own wait for a limit's end, turned off in the process of a tab that waits, or moves on, itself
    const given = (opts) => { const { options, end } = start(opts); end(); return options; }, asked = given({ noLimitWait: true }), plain = given();
    assert.deepStrictEqual([asked.settings.autoContinueAtUsageLimit, 'autoContinueAtUsageLimit' in (plain.settings || {})], [false, false], 'turned off where noLimitWait asks for it, and unsaid elsewhere');
    // beside the process's other settings, none lost; never in a headless run's, which is given launchSettings alone
    assert.deepStrictEqual(given({ noLimitWait: true, fast: true, signIn: true }).settings, { ...launchSettings({ signIn: true }), fastMode: true, autoContinueAtUsageLimit: false });
    assert.deepStrictEqual([launchSettings({ noLimitWait: true }), headlessLaunch({ noLimitWait: true, signIn: true }).settings], [null, launchSettings({ signIn: true })]);

    // ids: a message under a new one each time, its bubble's own kept
    {
      const { agent, events, queue, end } = start();
      const one = agent.send('first'), two = agent.send('second'), bubble = events.filter((e) => e.kind === 'user')[1].qid;
      assert.ok(one && two && one !== two && bubble !== two && queue().every((x) => /^[0-9a-f-]{36}$/.test(x.uuid)));
      assert.deepStrictEqual(await agent.unqueue(bubble), { ok: true });
      const again = agent.send('second', [], undefined, { qid: bubble, unseen: true });
      assert.ok(again !== two && events.filter((e) => e.kind === 'user').length === 2, 'sent again: another id, no other bubble');
      assert.deepStrictEqual(queue().map((x) => [x.message.content[0].text, x.uuid]), [['first', one], ['second', again]], 'each under the id it was said to have, the first of a turn too; the one taken back is gone');
      agent._onMessage({ type: 'assistant', user_message_uuids: [two], message: { content: [] } });
      assert.strictEqual(find(events, 'dequeued'), undefined, "an id it went under before is no longer the bubble's");
      agent._onMessage({ type: 'assistant', user_message_uuids: [again], message: { content: [] } });
      assert.deepStrictEqual(events.filter((e) => e.kind === 'dequeued'), [{ kind: 'dequeued', qid: bubble }]);
      await end();
    }
    // which page of another window wrote a message (`by`) is on its line, queued or not
    {
      const { agent, events, end } = start();
      agent.send('one', [], { text: 'one', by: 'k1#1' }); agent.send('two', [], { text: 'two', by: 'k1#2' }); agent.send('three', [], { text: 'three' });
      assert.deepStrictEqual(events.filter((e) => e.kind === 'user').map(({ qid, ...e }) => e),
        [{ kind: 'user', text: 'one', queued: false, by: 'k1#1' }, { kind: 'user', text: 'two', queued: true, by: 'k1#2' }, { kind: 'user', text: 'three', queued: true }]);
      await end();
    }
    // a message that has its bubble, sent while no turn runs: a queued one all the same, until a turn takes it up.
    // Words of the tab's own have no bubble, so none is said to be queued, in a turn either. Both wait for an answer,
    // as a message that is seen does
    {
      const { agent, events, end } = start(), of = (...k) => events.filter((e) => k.includes(e.kind)), counted = () => [agent.running, agent.pending];
      const kept = agent.send('kept', [], undefined, { qid: 'b-1', unseen: true });
      assert.deepStrictEqual([of('user', 'dequeued', 'busy'), agent.waiting, counted()], [[{ kind: 'busy', busy: true }], ['b-1'], [true, 1]]);
      agent._onMessage({ type: 'stream_event', user_message_uuid: kept });
      assert.deepStrictEqual([of('dequeued'), agent.waiting], [[{ kind: 'dequeued', qid: 'b-1' }], []]);
      agent.send('Go on.', [], undefined, { unseen: true });
      assert.deepStrictEqual([of('user'), agent.waiting, counted()], [[], [], [true, 2]]);
      // nothing to send: no id, and nothing said
      const n = events.length;
      assert.deepStrictEqual([agent.send('  '), agent.send(undefined, []), events.length], ['', '', n]);
      await end();
    }
    // messages a turn answers unnamed till then (folded into it as it ran, or a /compact) are named by its result: each
    // is said to be taken up just ahead of that, as the tab holds a turn's messages answered by its result
    {
      const { agent, events, end } = start(), first = agent.send('first'), more = ['second', 'third'].map((text) => agent.send(text));
      const bubbles = events.filter((e) => e.kind === 'user' && e.queued).map((e) => e.qid), n = events.length;
      agent._onMessage({ ...RESULT, is_error: false, result: 'Done.', user_message_uuids: [first, ...more] });
      assert.deepStrictEqual(events.slice(n).filter((e) => e.kind === 'dequeued' || e.kind === 'result').map((e) => e.qid || e.kind), [...bubbles, 'result']);
      await end();
    }
  }
  // ---- an agent is done once its process has exited (note 232), which can be after its last message: until then it
  // may write to the conversation's file, which the process after it reads as it starts
  {
    const { ClaudeAgent } = require('../src/claudeAgent.js'), { EventEmitter } = require('events');
    const { setTimeout, clearTimeout } = global, timers = new Set();
    const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };
    // the SDK's process, as its query has it: still there, unless `more` says otherwise
    const child = (more) => Object.assign(new EventEmitter(), { exitCode: null, signalCode: null, ...more });
    // a stand-in for the Agent SDK, which starts no claude: its query, with `more`, ends with no message given
    const query = (more) => () => Object.assign((async function* () { /* no messages */ })(), more);
    const lines = [];   // for the output
    // an agent whose query is over: whether it has said that no turn runs, whether it is done, and how many timers wait
    const over = async (query) => {
      const said = []; let done = false;
      const agent = new ClaudeAgent({ cwd: '/w', executable: '/nonexistent/perch-test/claude', emit: (e) => said.push(e), trace: (l) => lines.push(l), askPermission: async () => ({ decision: 'deny' }), sdk: { query } });
      agent.done.then(() => { done = true; });
      await settle();
      return () => [said.some((e) => e.kind === 'busy' && !e.busy), done, timers.size];
    };
    global.setTimeout = (fn, ms) => { const timer = { fn, ms, unref: () => timer }; timers.add(timer); return timer; };
    global.clearTimeout = (timer) => { timers.delete(timer); };
    try {
      const process = child(), now = await over(query({ transport: { process } }));
      assert.deepStrictEqual([now(), [...timers].map((t) => t.ms)], [[true, false, 1], [6000]], 'its messages are over, its process is not');
      process.exitCode = 0; process.emit('exit', 0, null); await settle(); assert.deepStrictEqual(now(), [true, true, 0]);
      // nothing to wait for: gone already, by itself or by a signal; a query with no process, and none at all
      const gone = [{ exitCode: 0 }, { exitCode: 1 }, { signalCode: 'SIGTERM' }].map((more) => query({ transport: { process: child(more) } }));
      for (const q of [...gone, query({ transport: {} }), query({}), () => { throw new Error('no claude'); }]) assert.deepStrictEqual((await over(q))(), [true, true, 0]);
      assert.deepStrictEqual(lines, [], 'each of those was gone');
      // one that stays is waited for that long and no longer, which the output says
      const stays = await over(query({ transport: { process: child() } })); assert.strictEqual(stays()[1], false);
      for (const { fn } of timers) fn(); await settle();
      assert.deepStrictEqual([stays()[1], lines], [true, ["its process hasn't exited 6 s after its last message; nothing waits for it any longer"]]);
    } finally { Object.assign(global, { setTimeout, clearTimeout }); }
  }

  // ---- an Always is said, with what it allowed, for another process to be given (note 232): no other answer is
  {
    const { ClaudeAgent } = require('../src/claudeAgent.js');
    const P = ClaudeAgent.prototype, updates = [{ type: 'addRules', behavior: 'allow', destination: 'session', rules: [{ toolName: 'WebSearch' }] }];
    const said = async (tool, input, answer, suggestions) => {
      const events = [];
      await P._ask.call({ emit: (e) => events.push(e), opts: { askPermission: async () => answer }, _stop: async () => {} }, tool, input, { suggestions });
      return events.filter((e) => e.kind === 'granted');
    };
    assert.deepStrictEqual(await said('WebSearch', {}, { decision: 'always' }, updates), [{ kind: 'granted', updates }]);
    for (const [tool, input, answer, suggestions] of [
      ['WebSearch', {}, { decision: 'allow' }, updates], ['WebSearch', {}, { decision: 'deny' }, updates], ['WebSearch', {}, { decision: 'deny', message: 'card taken back' }, updates],
      ['AskUserQuestion', ask, { decision: 'answer', answers: { 'Proceed?': 'Yes' } }, updates], ['AskUserQuestion', ask, { decision: 'always' }, updates],
      ['WebSearch', {}, { decision: 'always' }, []], ['WebSearch', {}, { decision: 'always' }, undefined],
    ]) assert.deepStrictEqual(await said(tool, input, answer, suggestions), [], `${tool} ${answer.decision}`);
  }

  // ---- what was allowed before is given to a process while it runs, never with its launch options (note 232)
  {
    const { ClaudeAgent } = require('../src/claudeAgent.js');
    const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };
    // an agent on a stand-in query: what it started with, what was asked of it and in what order, and what it said
    const run = async (more, apply = async () => {}) => {
      const asked = [], events = [];
      let options;
      const query = (o) => {
        options = o.options;
        return Object.assign((async function* () {
          yield { type: 'system', subtype: 'init', permissionMode: 'plan' };
          await new Promise((r) => setImmediate(r));
          yield { type: 'system', subtype: 'status', status: null, permissionMode: 'default' };
          for (let i = 0; i < 3; i++) await new Promise((r) => setImmediate(r));   // it goes on after a refusal
        })(), {
          applyFlagSettings: (flags) => { asked.push(['flags', flags]); return apply(); },
          supportedCommands: async () => { asked.push(['commands']); return []; },
        });
      };
      await new ClaudeAgent({ cwd: '/w', executable: '/nonexistent/perch-test/claude', emit: (e) => events.push(e), askPermission: async () => ({ decision: 'deny' }), sdk: { query }, ...more }).done;
      await settle();
      return { options, asked, errors: events.filter((e) => e.kind === 'error').map((e) => e.text), modes: events.filter((e) => e.kind === 'mode') };
    };
    const pluginSettings = { permissions: { allow: ['Glob'], deny: ['Bash(rm:*)'] } }, grants = { rules: ['Bash(echo made-up)'], folders: ['/granted-folder'] };
    const after = await run({ pluginSettings, grants });
    assert.deepStrictEqual(after.asked, [['flags', { permissions: { allow: ['Glob', 'Bash(echo made-up)'], deny: ['Bash(rm:*)'], additionalDirectories: ['/granted-folder'] } }], ['commands']]);
    assert.ok(!/made-up|granted-folder/.test(JSON.stringify(after.options)), 'nothing of it on the command line');
    assert.deepStrictEqual([after.options.settings.permissions, pluginSettings, after.errors], [{ allow: ['Glob'], deny: ['Bash(rm:*)'] }, { permissions: { allow: ['Glob'], deny: ['Bash(rm:*)'] } }, []]);
    assert.deepStrictEqual((await run({ pluginSettings })).asked, [['commands']], 'nothing granted, nothing asked');
    // refused, or thrown at once: said once, without Claude Code's words, and the messages go on
    const SAID = 'what you allowed for this session could not be passed on: Claude Code asks again';
    for (const apply of [async () => { throw new Error('bad rule Bash(echo made-up)'); }, () => { throw new Error('bad rule Bash(echo made-up)'); }]) {
      const r = await run({ grants }, apply);
      assert.deepStrictEqual([r.errors, r.modes.length], [[SAID], 2]);
    }
    // a process that has ended refuses what it was asked too: its own error says it, alone
    {
      const events = [];
      const query = () => Object.assign((async function* () { throw new Error('Claude Code process exited with code 1'); })(),
        { applyFlagSettings: async () => { throw new Error('the process has ended'); } });
      await new ClaudeAgent({ cwd: '/w', executable: '/nonexistent/perch-test/claude', emit: (e) => events.push(e), askPermission: async () => ({ decision: 'deny' }), grants, sdk: { query } }).done;
      await settle();
      assert.deepStrictEqual(events.filter((e) => e.kind === 'error').map((e) => e.text), ['Claude Code process exited with code 1']);
    }
    // the answer is not waited for
    assert.strictEqual((await run({ grants }, () => new Promise(() => {}))).modes.length, 2);

    // each word of the mode is passed on: the one a turn starts with, and each change of it
    assert.deepStrictEqual(after.modes, [{ kind: 'mode', mode: 'plan', changed: false }, { kind: 'mode', mode: 'default', changed: true }]);
    const said = [], a = { emit: (e) => said.push(e), _taken() {} };
    ClaudeAgent.prototype._onMessage.call(a, { type: 'system', subtype: 'status', status: 'compacting' });
    assert.deepStrictEqual(said.filter((e) => e.kind === 'mode'), [], 'a status that names no mode says none');

    // a process that may be put in Bypass later is started so
    for (const [more, may] of [[{ permissionMode: 'plan', mayBypass: true }, true], [{ permissionMode: 'plan' }, undefined], [{ permissionMode: 'bypassPermissions' }, true]]) {
      assert.strictEqual((await run(more)).options.allowDangerouslySkipPermissions, may, JSON.stringify(more));
    }
  }

  // ---- the user's repos (note 253): what a tab's process is started with of them, and the look before each message
  {
    const { ClaudeAgent, AsyncQueue } = require('../src/claudeAgent.js'), fs = require('fs'), path = require('path');
    const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };
    /** 100 ms. A shorter timer set in the same moment has come before it, however slow the computer is. */
    const soon = () => new Promise((r) => setTimeout(r, 100));
    /** A promise that the test settles. */
    const later = () => { let go; const promise = new Promise((r) => { go = r; }); return { promise, go }; };
    const never = () => new Promise(() => {});
    const DEF = { description: 'Reviews a change.', prompt: 'Look at the change first.' }, PACK = { permissions: { deny: ['Skill(pstack:tdd)'] } };
    const GIVEN = { folders: ['/c/git/widgets'], agents: { reviewer: DEF }, settings: { permissions: { deny: ['Edit(//c/**)'] }, skillListingBudgetFraction: 0.05 }, stamp: 's1' };
    const NOTHING = { folders: [], agents: {}, settings: null, stamp: '' };
    /**
     * A tab's agent on a stand-in for the Agent SDK, which starts no claude: it keeps the options, and reads the
     * messages as the SDK does, one after another. `log` has what happened, in order: `look`, `reload`, `stop`, the
     * words of each message as it is read, and `closed` once no more can come. `state` is Claude Code's word on its
     * turns.
     */
    const chat = (opts = {}, { start = async () => GIVEN, look = async () => ({ stamp: 's1' }), reload = async () => {}, lacks, set = async () => ({ added: [], removed: [], errors: {} }), has } = {}) => {
      const log = [], events = [], lines = [], flags = [], sets = [], seen = {}, open = later();
      const query = ({ prompt, options }) => {
        seen.options = options;
        (async () => { for await (const m of prompt) log.push(m.message.content[0].text); log.push('closed'); })();
        const calls = { applyFlagSettings: async (s) => { flags.push(s); }, reloadSkills: () => { log.push('reload'); return reload(); }, interrupt: async () => { log.push('stop'); }, cancelAsyncMessage: async () => true, setMcpServers: (s) => { log.push('servers'); sets.push(s); return set(s); } };
        delete calls[lacks];
        return Object.assign((async function* () { await open.promise; })(), calls);
      };
      const repos = { start, look: () => { log.push('look'); return look(); }, ...(has && { hasServers: has }) };
      const agent = new ClaudeAgent({ cwd: '/w', executable: '/nonexistent/perch-test/claude', emit: (e) => events.push(e), trace: (line) => lines.push(line), askPermission: async () => ({ decision: 'deny' }), pluginSettings: PACK, repos, sdk: { query }, ...opts });
      return { agent, log, events, lines, flags, sets, seen, state: (s) => agent._onMessage({ type: 'system', subtype: 'session_state_changed', state: s }),
        busy: () => events.filter((e) => e.kind === 'busy').map((e) => e.busy), end: () => { open.go(); return agent.done; } };
    };
    /** Sends a message that has a bubble, by which it can be taken back. */
    const sendWith = (t, text, qid) => t.agent.send(text, [], undefined, { qid, unseen: true });
    /** A chat whose looks answer only once the test lets them: `outs` has them, the last one last. */
    const waiting = (opts) => { const outs = []; return Object.assign(chat(opts, { look: () => { outs.push(later()); return outs.at(-1).promise; } }), { outs, answer: async (stamp = 's1') => { outs.at(-1).go({ stamp }); await settle(); } }); };

    // their folders and sub-agents, and our settings beside the tab's own: of two denies neither is lost
    let t = chat(); await settle();
    assert.deepStrictEqual(t.seen.options.additionalDirectories, ['/c/git/widgets']);
    assert.deepStrictEqual(t.seen.options.agents, { reviewer: DEF });
    assert.deepStrictEqual(t.seen.options.settings.permissions.deny, ['Skill(pstack:tdd)', 'Edit(//c/**)']);
    assert.strictEqual(t.seen.options.settings.skillListingBudgetFraction, 0.05);
    assert.deepStrictEqual([t.flags, t.lines, PACK], [[], [], { permissions: { deny: ['Skill(pstack:tdd)'] } }]);
    await t.end();
    // what was allowed before is given with both; and of two repos, both
    const TWO = { folders: ['/c/git/widgets', '/c/git/server'], agents: { reviewer: DEF, tester: DEF } };
    t = chat({ grants: { rules: ['WebSearch'], folders: [] } }, { start: async () => ({ ...GIVEN, ...TWO }) }); await settle();
    assert.deepStrictEqual(t.flags, [{ permissions: { deny: ['Skill(pstack:tdd)', 'Edit(//c/**)'], allow: ['WebSearch'] } }]);
    assert.deepStrictEqual({ folders: t.seen.options.additionalDirectories, agents: t.seen.options.agents }, TWO);
    await t.end();

    // with nothing to give, or a start that fails, which the output says, the process starts as one without repos does.
    // That one starts at once
    const plain = chat({ repos: undefined }), givenTo = ({ settings, ...o }) => [Object.keys(o).sort(), settings];
    assert.deepStrictEqual([plain.seen.options.settings, 'additionalDirectories' in plain.seen.options, 'agents' in plain.seen.options], [PACK, false, false]);
    const AWAY = () => { throw new Error('the disk is away'); }, WITHOUT = "this chat starts without the repos' skills: the disk is away";
    for (const [start, lines] of [[async () => NOTHING, []], [async () => AWAY(), [WITHOUT]], [AWAY, [WITHOUT]]]) {
      t = chat({}, { start }); await settle();
      assert.deepStrictEqual([givenTo(t.seen.options), t.lines], [givenTo(plain.seen.options), lines]);
      await t.end();
    }
    plain.agent.send('one'); await settle(); assert.deepStrictEqual([plain.log, plain.lines], [['one'], []], 'and its messages wait for nothing');
    await plain.end();
    // the same with nobody to tell
    t = chat({ trace: undefined }, { start: AWAY, look: AWAY }); t.agent.send('one'); await settle(); assert.deepStrictEqual(t.log, ['look', 'one']);
    await t.end();

    // beside the trim of its transcript: neither waits for the other, and the process waits for both
    {
      const home = fs.mkdtempSync(path.join(process.env.HOME, 'trim-')), dir = path.join(home, 'projects', '-w'), id = 'aaaaaaaa-1111-4222-8333-444444444444', { readdir } = fs.promises;
      fs.mkdirSync(dir, { recursive: true });
      for (const end of ['', '.until-2026-12-08']) fs.writeFileSync(path.join(dir, `${id}.jsonl${end}`), '{}\n');
      const read = later(), given = later(), began = [];
      fs.promises.readdir = async (...a) => { await read.promise; return readdir(...a); };
      try {
        const config = () => { began.push('trim'); return { enabled: true, days: 7, megabytes: 20 }; };
        t = chat({ resume: id, env: { CLAUDE_CONFIG_DIR: home }, trim: { config } }, { start: () => { began.push('start'); return given.promise; } });
        assert.deepStrictEqual(began.sort(), ['start', 'trim'], 'both at once');
        given.go(GIVEN); await settle(); assert.strictEqual(t.seen.options, undefined, 'the trim is still under way');
        read.go(); for (let i = 0; i < 6000 && !t.seen.options; i++) await new Promise((r) => setTimeout(r, 5));
        assert.deepStrictEqual([t.seen.options.additionalDirectories, Object.keys(t.seen.options.hooks)], [['/c/git/widgets'], ['SessionStart']]);
        await t.end();
      } finally { fs.promises.readdir = readdir; }
    }
    // a tab closed while its repos are looked at starts no process
    {
      const given = later(); t = chat({}, { start: () => given.promise }); await settle();
      t.agent.dispose(); given.go(GIVEN); await settle();
      assert.deepStrictEqual([t.seen.options, t.busy()], [undefined, [false]]);
      await t.end();
    }

    // the skills are read again once for each change, before the message that comes after it
    let stamp = 's1'; const look = async () => ({ stamp });
    t = chat({}, { look }); t.agent.send('one'); await settle();
    stamp = 's2'; t.agent.send('two'); await settle(); t.agent.send('three'); await settle();
    assert.deepStrictEqual([t.log, t.lines], [['look', 'one', 'look', 'reload', 'two', 'look', 'three'], []]);
    await t.end();
    {
      const read = later(); t = chat({}, { look, reload: () => read.promise }); t.agent.send('one'); await settle();
      assert.deepStrictEqual(t.log, ['look', 'reload'], 'the message waits for the answer');
      read.go(); await settle(); assert.deepStrictEqual(t.log, ['look', 'reload', 'one']);
      await t.end();
    }

    // with no answer the message goes, and Claude Code is asked again before the next one: also where all is as it was
    // at its start by then, as nobody knows what it has read. The output says why
    const FAILED = "the look at the repos' skills failed: the disk is away", LATE = "the look at the repos' skills took longer than 0.03 s: the message goes without it";
    for (const [reload, line] of [[async () => AWAY(), FAILED], [AWAY, FAILED], [never, LATE]]) {
      t = chat({ lookMs: 30 }, { look, reload });
      for (const [text, now] of [['one', 's2'], ['two', 's2'], ['three', 's1']]) { stamp = now; t.agent.send(text); await soon(); }
      assert.deepStrictEqual([t.log, t.lines], [['look', 'reload', 'one', 'look', 'reload', 'two', 'look', 'reload', 'three'], [line, line, line]]);
      await t.end();
    }
    // an answer that comes late is one
    {
      const read = later(); stamp = 's2'; t = chat({ lookMs: 30 }, { look, reload: () => read.promise }); t.agent.send('one'); await soon();
      read.go(); await settle(); t.agent.send('two'); await settle();
      assert.deepStrictEqual(t.log, ['look', 'reload', 'one', 'look', 'two']);
      await t.end();
    }
    // a look that answers late comes too late for its message, which has gone: the next look asks
    t = waiting({ lookMs: 30 }); t.agent.send('one'); await soon();
    await t.answer('s2'); assert.deepStrictEqual(t.log, ['look', 'one']);
    t.agent.send('two'); await settle(); await t.answer('s2'); assert.deepStrictEqual(t.log, ['look', 'one', 'look', 'reload', 'two']);
    await t.end();
    // one time for the look and the reading together
    t = chat({ lookMs: 60 }, { look: () => new Promise((r) => setTimeout(r, 50, { stamp: 's2' })), reload: never }); t.agent.send('one'); await soon();
    assert.deepStrictEqual(t.log, ['look', 'reload', 'one']);
    await t.end();
    // 2 seconds of it, where nothing else is said, and nothing goes on waiting once the look is over
    {
      const { setTimeout, clearTimeout } = global, times = [];
      global.setTimeout = (fn, ms, ...a) => { times.push(ms); return setTimeout(fn, ms, ...a); };
      global.clearTimeout = (timer) => { times.push('cleared'); clearTimeout(timer); };
      try { t = chat(); t.agent.send('one'); await settle(); } finally { Object.assign(global, { setTimeout, clearTimeout }); }
      assert.deepStrictEqual([times, t.log], [[2000, 'cleared'], ['look', 'one']]);
      await t.end();
    }
    // a look that fails is said; a Claude Code that can't be asked is let be
    for (const its of [async () => AWAY(), AWAY]) {
      t = chat({}, { look: its }); t.agent.send('one'); await settle();
      assert.deepStrictEqual([t.log, t.lines], [['look', 'one'], [FAILED]]);
      await t.end();
    }
    stamp = 's2'; t = chat({}, { look, lacks: 'reloadSkills' }); t.agent.send('one'); await settle();
    assert.deepStrictEqual([t.log, t.lines], [['look', 'one'], []]);
    await t.end();
    // in a chat that was given no folder nothing can change: no message waits, and nothing is read again
    for (const its of [never, async () => ({ stamp: 's2' })]) {
      t = chat({}, { start: async () => NOTHING, look: its }); t.agent.send('one'); await settle();
      assert.deepStrictEqual(t.log, ['look', 'one']);
      await t.end();
    }

    // taken back during the look: the message is never read, and the next one is
    t = waiting(); sendWith(t, 'one', 'b-1'); t.agent.send('two'); t.agent.send('three'); await settle();
    assert.deepStrictEqual(await t.agent.unqueue('b-1'), { ok: true });
    await t.answer(); await t.answer();
    assert.deepStrictEqual([t.log, t.busy()], [['look', 'two', 'look', 'three'], [true, true, true]]);
    await t.end();
    // it was the only one: no turn will end what the tab shows, so it is idle, once whoever took it back has heard so
    t = waiting(); sendWith(t, 'one', 'b-1'); await settle();
    assert.deepStrictEqual(await t.agent.unqueue('b-1').then((r) => [r, t.busy()]), [{ ok: true }, [true]]);
    await settle(); assert.deepStrictEqual([t.busy(), t.agent.running, t.agent.pending], [[true, false], false, 0]);
    await t.answer(); t.agent.send('two'); await settle(); await t.answer();
    assert.deepStrictEqual([t.log, t.busy()], [['look', 'look', 'two'], [true, false, true]]);
    await t.end();
    // not where something is under way by then, another message or a turn that Claude Code began by itself, and not
    // again where its process has ended
    for (const [meanwhile, busy] of [[() => t.agent.send('two'), [true, true]], [() => t.state('running'), [true]], [() => t.end(), [true, false]]]) {
      t = waiting(); sendWith(t, 'one', 'b-1'); await settle();
      t.agent.unqueue('b-1'); meanwhile(); await settle(); assert.deepStrictEqual(t.busy(), busy);
      await t.end();
    }
    // or before. Taken back at once, before its look has begun, it gets none
    t = waiting(); await settle(); sendWith(t, 'one', 'b-1'); t.state('running'); t.agent.unqueue('b-1'); await settle();
    assert.deepStrictEqual([t.log, t.busy(), t.agent.pending], [[], [true], 1]);
    await t.end();
    // one that Claude Code had, and gave back: that it is idle is for it to say, as before
    t = chat(); sendWith(t, 'one', 'b-1'); await settle();
    assert.deepStrictEqual([await t.agent.unqueue('b-1'), t.log], [{ ok: true }, ['look', 'one']]);
    await settle(); assert.deepStrictEqual([t.busy(), t.agent.pending], [[true], 1]);
    await t.end();
    // the tab closed during the look: nothing is read, nor asked of Claude Code. With no message there is no look
    t = waiting(); t.agent.send('one'); await settle(); t.agent.dispose(); await t.answer('s2');
    assert.deepStrictEqual([t.log, t.lines], [['look', 'closed'], []]);
    await t.end();
    t = chat(); await settle(); t.agent.dispose(); await settle(); assert.deepStrictEqual(t.log, ['closed']);
    await t.end();
    // closed while the look takes longer than a message waits: none goes, so nothing says that one goes without it
    t = waiting({ lookMs: 30 }); t.agent.send('one'); await settle(); t.agent.dispose(); await soon();
    assert.deepStrictEqual([t.log, t.lines], [['look', 'closed'], []]);
    await t.end();
    // three at once keep their order, each with its look
    t = chat(); for (const text of ['one', 'two', 'three']) t.agent.send(text); await settle();
    assert.deepStrictEqual(t.log, ['look', 'one', 'look', 'two', 'look', 'three']);
    await t.end();

    // a Stop during the look before a turn's first message: Claude Code has nothing to stop yet, so it is asked as the
    // turn starts, for that turn alone. The same after a turn that is over
    for (const before of [[], ['running', 'idle']]) {
      t = waiting(); for (const s of before) t.state(s);
      t.agent.send('one'); await settle(); await t.agent.interrupt(); assert.deepStrictEqual(t.log, ['look']);
      await t.answer(); t.state('running'); t.state('idle'); t.state('running'); await settle();
      assert.deepStrictEqual(t.log, ['look', 'one', 'stop']);
      await t.end();
    }
    // with a turn under way it goes at once, also with one that waits for the user's answer
    for (const s of ['running', 'requires_action']) {
      t = waiting(); t.state(s); t.agent.send('one'); await settle();
      await t.agent.interrupt(); assert.deepStrictEqual(t.log, ['look', 'stop']);
      await t.answer(); t.state('running'); await settle(); assert.deepStrictEqual(t.log, ['look', 'stop', 'one'], 'and once');
      await t.end();
    }
    // and at once where it has the message, as before
    t = chat(); t.agent.send('one'); await settle(); await t.agent.interrupt(); assert.deepStrictEqual(t.log, ['look', 'one', 'stop']);
    await t.end();
    // a message that is taken back takes the Stop for its turn along, and leaves the one for another's. The next turn
    // is the first message's, or that of one that Claude Code has and hasn't begun
    for (const [qid, had, log] of [['b-1', false, ['look', 'two']], ['b-2', false, ['look', 'one', 'stop']], ['b-1', true, ['look', 'first', 'look', 'two', 'stop']]]) {
      t = waiting(); if (had) { t.agent.send('first'); await settle(); await t.answer(); }
      sendWith(t, 'one', 'b-1'); sendWith(t, 'two', 'b-2'); await settle();
      await t.agent.interrupt(); await t.agent.unqueue(qid); await t.answer(); t.state('running'); await settle();
      assert.deepStrictEqual(t.log, log, qid);
      await t.end();
    }

    // a turn that ends during the look before the next message: Claude Code hasn't been given that one, and says idle.
    // The tab isn't, and the message still waits
    const RESULT = { type: 'result', subtype: 'success' }, started = () => t.events.filter((e) => e.kind === 'dequeued').map((e) => e.qid);
    const next = async () => {
      // two that one turn answers, and the one that waits
      t = waiting(); t.agent.send('one'); sendWith(t, 'more', 'b-1'); await settle(); await t.answer(); await t.answer(); t.state('running');
      sendWith(t, 'two', 'b-2'); await settle();
      t.agent._onMessage(RESULT); t.state('idle');
      assert.deepStrictEqual([t.busy(), started(), t.agent.waiting, t.agent.pending], [[true, true, true], ['b-1'], ['b-2'], 1]);
    };
    await next(); await t.answer(); t.state('running');
    t.agent._onMessage({ type: 'assistant', user_message_uuids: [t.agent.sentAs.get('b-2')], message: { content: [] } });
    assert.deepStrictEqual(started(), ['b-1', 'b-2'], 'its turn has it');
    t.agent._onMessage(RESULT); t.state('idle');
    assert.deepStrictEqual([t.log.filter((x) => x !== 'look'), t.busy()], [['one', 'more', 'two'], [true, true, true, false]]);
    await t.end();
    await next(); await t.agent.unqueue('b-2'); await settle(); assert.deepStrictEqual(t.busy(), [true, true, true, false], 'taken back then: idle');
    await t.end();
    // of two that wait as a turn ends, both keep their bubbles
    t = waiting(); t.agent.send('one'); await settle(); await t.answer(); t.state('running');
    sendWith(t, 'two', 'b-2'); sendWith(t, 'three', 'b-3'); await settle();
    t.agent._onMessage(RESULT); t.state('idle');
    assert.deepStrictEqual([started(), t.agent.waiting, t.agent.pending], [[], ['b-2', 'b-3'], 2]);
    await t.end();

    // the menu follows Claude Code's new list of its commands
    const C = { name: 'review', description: 'Reviews a change.', argumentHint: '' };
    t = chat(); await settle();
    const told = (m) => { const n = t.events.length; t.agent._onMessage({ type: 'system', subtype: 'commands_changed', ...m }); return t.events.slice(n); };
    assert.deepStrictEqual([told({ commands: [C] }), told({})], [[{ kind: 'commands', list: [C] }], []]);
    await t.end();

    // the queue with no gate, as it was: it gives what it has, in order, also once it is closed
    {
      const queue = new AsyncQueue(), it = queue[Symbol.asyncIterator](), first = it.next();
      for (const x of ['a', 'b']) queue.push(x);
      assert.deepStrictEqual(queue.held, [], 'nothing waits for a gate');
      queue.close(); queue.push('c');
      assert.deepStrictEqual([await first, await it.next(), await it.next()], [{ value: 'a', done: false }, { value: 'b', done: false }, { value: undefined, done: true }]);
      const other = new AsyncQueue(), its = other[Symbol.asyncIterator](), asked = its.next();
      assert.deepStrictEqual([await its.return(), await asked, other.closed], [{ value: undefined, done: true }, { value: undefined, done: true }, true]);
    }

    // ---- the repos' MCP servers (note 253): a tab is given them from its first look on, never as its process starts,
    // as one given then can't be taken away again; and others while it is open
    const A = { type: 'stdio', command: 'node', args: ['a.js'] }, B = { type: 'stdio', command: 'node', args: ['b.js'] };
    const SEARCH = { command: 'python3', args: ['server.py'] }, CODEBASE = { type: 'stdio', ...SEARCH, alwaysLoad: true };
    const TOOLS = ['mcp__codebase__codebase_search', 'mcp__codebase__codebase_status'];
    const EMPTY = async () => NOTHING, gets = async () => ({ stamp: '', servers: { a: A } });
    const mcp = ({ mcpServers, allowedTools }) => [mcpServers, allowedTools];
    // the process starts with codebase alone, where there is a search, and the first message goes once the call with
    // the repos' servers has been answered
    for (const [search, want] of [[SEARCH, [{ codebase: CODEBASE }, TOOLS]], [undefined, [undefined, undefined]]]) {
      const call = later(); t = chat({ search }, { start: EMPTY, has: () => true, look: gets, set: () => call.promise }); await settle();
      assert.deepStrictEqual([mcp(t.seen.options), 'mcpServers' in t.seen.options], [want, !!search]);
      t.agent.send('one'); await settle(); assert.deepStrictEqual(t.log, ['look', 'servers']);
      call.go({ errors: {} }); await settle(); assert.deepStrictEqual([t.log, t.sets], [['look', 'servers', 'one'], [{ a: A }]]);
      await t.end();
    }

    // others are set once, before the message that comes after them, all of them; the same are not. Switched off again,
    // the call has none. No call ever names codebase, which is there from the start: not for a repo's of that name
    // either
    for (const search of [SEARCH, undefined]) {
      let servers = {};
      t = chat({ search }, { look: async () => ({ stamp: 's1', servers: JSON.parse(JSON.stringify(servers)) }) });
      t.agent.send('one'); await settle(); servers = { codebase: B }; t.agent.send('two'); await settle(); assert.deepStrictEqual(t.sets, []);
      servers = { a: A, codebase: B }; t.agent.send('three'); await settle(); servers = { a: A }; t.agent.send('four'); await settle();
      servers = { a: A, b: B }; t.agent.send('five'); await settle();
      assert.deepStrictEqual([t.sets, t.log.slice(4)], [[{ a: A }, { a: A, b: B }], ['look', 'servers', 'three', 'look', 'four', 'look', 'servers', 'five']]);
      servers = {}; t.agent.send('six'); await settle(); t.agent.send('seven'); await settle();
      assert.deepStrictEqual([t.sets.slice(2), t.lines], [[{}], []]);
      await t.end();
    }

    // a call that rejects, or never answers: the message goes, the output says which servers, never an error's words,
    // and it is asked again before the next message, also where all is as it was at the start by then
    const BROKEN = async () => { throw new Error('token made-up'); }, THROWS = () => { throw new Error('token made-up'); };
    const UNSET = (ms) => `the repos' MCP servers weren't set within ${ms} ms: the message goes, and Claude Code holds it until they are`;
    for (const set of [BROKEN, THROWS, never]) {
      let servers = { a: A, b: B };
      t = chat({ lookMs: 30 }, { look: async () => ({ stamp: 's1', servers }), set });
      t.agent.send('one'); await soon(); t.agent.send('two'); await soon(); servers = {}; t.agent.send('three'); await soon();
      assert.deepStrictEqual(t.log, ['look', 'servers', 'one', 'look', 'servers', 'two', 'look', 'servers', 'three']);
      const line = (names) => `the repos' MCP servers could not be set: ${names}`;
      assert.deepStrictEqual(t.lines, set === never ? [UNSET(30), UNSET(30), UNSET(30)] : [line('a, b'), line('a, b'), line('none')]);
      await t.end();
    }
    // the message waits for the answer. One that comes late, after a newer call, doesn't say what the process has
    {
      const calls = []; const set = () => { calls.push(later()); return calls.at(-1).promise; };
      t = chat({ lookMs: 30 }, { look: async () => ({ stamp: 's1', servers: { a: A } }), set });
      t.agent.send('one'); await settle(); assert.deepStrictEqual(t.log, ['look', 'servers'], 'the message waits');
      // its errors are said all the same
      await soon(); t.agent.send('two'); await settle(); calls[0].go({ errors: { a: 'no' } }); calls[1].go(Promise.reject(new Error('gone'))); await settle();
      assert.deepStrictEqual(t.lines, [UNSET(30), "the repos' MCP servers that didn't start: a", "the repos' MCP servers could not be set: a"]);
      t.agent.send('three'); await settle(); assert.strictEqual(t.sets.length, 3);
      calls[2].go({ errors: {} }); await settle(); t.agent.send('four'); await settle(); assert.strictEqual(t.sets.length, 3);
      await t.end();
    }
    // an answer's errors are a line, the servers' names alone, and the servers are not asked again; no answer at all is
    // one
    for (const [answer, lines] of [[{ added: ['b'], removed: [], errors: { a: 'token made-up', b: 'no' } }, ["the repos' MCP servers that didn't start: a, b"]],
      [{ added: [], removed: [], errors: {} }, []], [undefined, []]]) {
      t = chat({}, { look: async () => ({ stamp: 's1', servers: { a: A, b: B } }), set: async () => answer });
      t.agent.send('one'); await settle(); t.agent.send('two'); await settle();
      assert.deepStrictEqual([t.lines, t.sets.length], [lines, 1]);
      await t.end();
    }

    // the skills and the servers don't wait for each other
    for (const reload of [never, async () => AWAY(), AWAY]) {
      t = chat({ lookMs: 30 }, { look: async () => ({ stamp: 's2', servers: { a: A } }), reload }); t.agent.send('one'); await soon();
      assert.deepStrictEqual([t.log, t.sets], [['look', 'reload', 'servers', 'one'], [{ a: A }]]);
      await t.end();
    }
    for (const set of [never, BROKEN]) {
      t = chat({ lookMs: 30 }, { look: async () => ({ stamp: 's2', servers: { a: A } }), set }); t.agent.send('one'); await soon();
      assert.deepStrictEqual(t.log, ['look', 'reload', 'servers', 'one']);
      await t.end();
    }
    // and the message goes after both: skills that fail don't send it on before the servers are set
    {
      const call = later(); t = chat({}, { look: async () => ({ stamp: 's2', servers: { a: A } }), reload: async () => AWAY(), set: () => call.promise });
      t.agent.send('one'); await settle(); assert.deepStrictEqual(t.log, ['look', 'reload', 'servers']);
      call.go({ errors: {} }); await settle(); assert.deepStrictEqual([t.log, t.lines], [['look', 'reload', 'servers', 'one'], [FAILED]]);
      await t.end();
    }
    // one time for all of it
    t = chat({ lookMs: 60 }, { look: () => new Promise((r) => setTimeout(r, 50, { stamp: 's1', servers: { a: A } })), set: never });
    t.agent.send('one'); await soon();
    assert.deepStrictEqual([t.log, t.lines], [['look', 'servers', 'one'], [UNSET(60)]]);
    await t.end();
    // where both are late, the output says each
    t = chat({ lookMs: 30 }, { look: async () => ({ stamp: 's2', servers: { a: A } }), reload: never, set: never }); t.agent.send('one'); await soon();
    assert.deepStrictEqual(t.lines, [LATE, UNSET(30)]);
    await t.end();
    // a tab closed, or a process that ends, during the call says nothing of it
    for (const over of [(t) => t.agent.dispose(), (t) => { t.end(); }]) {
      const call = later(); t = chat({}, { look: async () => ({ stamp: 's1', servers: { a: A } }), set: () => call.promise });
      t.agent.send('one'); await settle(); call.go(Promise.reject(new Error('gone'))); over(t); await settle();
      assert.deepStrictEqual(t.lines, []);
      await t.end();
    }
    // with nobody to tell, a call that fails, and one whose answer has errors, are let be
    for (const set of [BROKEN, async () => ({ errors: { a: 'no' } })]) {
      t = chat({ trace: undefined }, { look: async () => ({ stamp: 's1', servers: { a: A } }), set }); t.agent.send('one'); await settle();
      assert.deepStrictEqual(t.log, ['look', 'servers', 'one']);
      await t.end();
    }
    // a chat with no folder of ours waits for its servers alone: nothing of its skills is read again
    t = chat({}, { start: EMPTY, has: () => true, look: async () => ({ stamp: 's2', servers: { a: A } }) }); t.agent.send('one'); await settle();
    assert.deepStrictEqual(t.log, ['look', 'servers', 'one']);
    await t.end();
    // whether it could get a server that can't be asked is taken as yes
    t = chat({}, { start: EMPTY, has: () => { throw new Error('gone'); }, look: gets }); t.agent.send('one'); await settle();
    assert.deepStrictEqual([t.log, t.sets], [['look', 'servers', 'one'], [{ a: A }]]);
    await t.end();

    // a chat given nothing waits only where it could get a server; then it gets it
    for (const has of [undefined, () => false]) {
      t = chat({}, { start: EMPTY, has, look: gets }); t.agent.send('one'); await settle();
      assert.deepStrictEqual([t.log, t.sets], [['look', 'one'], []]);
      await t.end();
    }
    t = chat({}, { start: EMPTY, has: () => true, look: gets }); t.agent.send('one'); await settle();
    assert.deepStrictEqual([t.log, t.sets], [['look', 'servers', 'one'], [{ a: A }]]);
    await t.end();
    // as the look begins: what is switched off during it is waited for all the same
    {
      let isOn = true; const read = later();
      t = chat({}, { start: EMPTY, has: () => isOn, look: () => { isOn = false; return read.promise; } }); t.agent.send('one'); await settle();
      assert.deepStrictEqual(t.log, ['look']);
      read.go({ stamp: '' }); await settle(); assert.deepStrictEqual(t.log, ['look', 'one']);
      await t.end();
    }
    // one whose process has servers waits, until it is known that it has none: also after a call that failed
    {
      const calls = []; const set = () => { calls.push(later()); return calls.at(-1).promise; };
      let isOn = true;
      t = chat({}, { start: EMPTY, has: () => isOn, look: async () => ({ stamp: '', servers: isOn ? { a: A } : {} }), set });
      t.agent.send('one'); await settle(); calls[0].go({ errors: {} }); await settle(); isOn = false;
      t.agent.send('two'); await settle(); assert.deepStrictEqual(t.log, ['look', 'servers', 'one', 'look', 'servers']);
      calls[1].go(Promise.reject(new Error('gone'))); await settle(); t.agent.send('three'); await settle();
      assert.deepStrictEqual(t.log, ['look', 'servers', 'one', 'look', 'servers', 'two', 'look', 'servers']);
      calls[2].go({ errors: {} }); await settle(); t.agent.send('four'); await settle();
      assert.deepStrictEqual(t.log, ['look', 'servers', 'one', 'look', 'servers', 'two', 'look', 'servers', 'three', 'look', 'four']);
      await t.end();
    }
    // closed during the look: nothing is asked. A Claude Code that can't be asked is let be
    {
      const read = later(); t = chat({}, { has: () => true, look: () => read.promise }); t.agent.send('one'); await settle(); t.agent.dispose();
      read.go({ stamp: 's2', servers: { a: A } }); await settle(); assert.deepStrictEqual([t.log, t.lines], [['look', 'closed'], []]);
      await t.end();
    }
    t = chat({}, { look: async () => ({ stamp: 's1', servers: { a: A } }), lacks: 'setMcpServers' }); t.agent.send('one'); await settle();
    assert.deepStrictEqual([t.log, t.lines], [['look', 'one'], []]);
    await t.end();

    // ---- the company's search for skills (note 253): beside an answer of it, Claude is told which of the skills in it
    // this chat has itself. A hook of the tab's own, for that one tool, beside the secret check's
    const TOOL = 'mcp__acme-docs__find_skills', CHECK = { config: () => ({ enabled: true, ignore: [], commands: [], allowed: [] }), held: async () => [] };
    const OURS = '- calc-fields: start platform-calc-fields', matchers = () => t.seen.options.hooks.PostToolUse.map((its) => its.matcher);
    const answered = (response) => t.seen.options.hooks.PostToolUse.at(-1).hooks[0]({ hook_event_name: 'PostToolUse', tool_name: TOOL, tool_input: { query: 'a sum' }, tool_response: response, tool_use_id: 't-1' }, 't-1', { signal: new AbortController().signal });
    const said = (...texts) => texts.map((text) => ({ type: 'text', text }));
    for (const [toolCheck, want] of [[undefined, []], [CHECK, [undefined]]]) {
      const asked = [];
      t = chat({ toolCheck, skillSearch: { tool: TOOL, line: (texts) => { asked.push(texts); return texts.includes('Skill: calc-fields') ? OURS : ''; } } }); await settle();
      assert.deepStrictEqual(matchers(), [...want, `^${TOOL}$`]);
      assert.deepStrictEqual(asked, [], 'only as an answer comes');
      // it has the answer's words, without what kind of block each is, and the answer stays as it is
      assert.deepStrictEqual(await answered(said('Skill: charts', 'Skill: calc-fields')), { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: OURS } });
      assert.deepStrictEqual([await answered(said('Skill: charts')), await answered('Skill: charts'), await answered(undefined)], [{}, {}, {}], 'nothing to say');
      assert.deepStrictEqual(asked, [['Skill: charts', 'Skill: calc-fields'], ['Skill: charts'], ['Skill: charts'], []]);
      assert.deepStrictEqual(t.lines, []);
      await t.end();
    }
    // where that can't be said, the answer comes without it, and the output says why, with nobody to tell too
    for (const [more, lines] of [[{}, ["which of the company's skills this chat has itself can't be said: the disk is away"]], [{ trace: undefined }, []]]) {
      t = chat({ skillSearch: { tool: TOOL, line: AWAY }, ...more }); await settle();
      assert.deepStrictEqual([await answered(said('Skill: calc-fields')), t.lines], [{}, lines]);
      await t.end();
    }
    // a chat with no such search has no such hook
    for (const [toolCheck, want] of [[undefined, undefined], [CHECK, [undefined]]]) {
      t = chat({ toolCheck }); await settle();
      assert.deepStrictEqual(t.seen.options.hooks && matchers(), want);
      await t.end();
    }
  }

  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('CLAUDE AGENT OK');
})().catch((e) => { console.error(e); process.exit(1); });
