'use strict';
// What Perch answers Claude Code's permission callback (canUseTool), for each choice the user makes in a tab.
const assert = require('assert');
const { permissionResult, secretHooks } = require('../src/claudeAgent.js');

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
// notification, queued during the turn, runs as soon as the turn's result is out (seen 2026-11-19 on seclab: a background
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

// ---- A tool call says whether a sub-agent made it: the workflow phase follows the main conversation only (note 203)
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
  // tab can settle it (Agentic Works' note 103), and a "no" that meets it must not stop whatever is running by then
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
  // ---- an ask Claude Code routes to a person is never answered by a switch (note 108): the user's ask rule, a hook's ask,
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
    const a = { opts: { askPermission: async () => { cards++; return { decision: 'allow' }; }, autoAllow: (t, i, o) => { told.push(o); return { from: '/git', rows: ['shell'] }; } }, emit: () => {}, _stop: async () => {} };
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
  // ---- Plan as Claude Code says it (note 108): it can enter plan mode by itself (EnterPlanMode) while the tab still says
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
  // ---- The secret check in a tab's own Claude Code (note 112). Its hooks ask before a call that reads a secret store or a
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
    const seen = [], stops = [], signal = new AbortController().signal;
    let answer = { decision: 'allow' };   // the user's answer on a card
    // waiting and _taken: what _onMessage reads of every message, before its type
    const a = { opts: { toolCheck: { config: () => on }, askPermission: async () => answer }, emit: (ev) => seen.push(ev), _stop: async () => { stops.push('stop'); }, ccVersion: '2.1.333',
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

    assert.strictEqual(h.PreToolUse[0].matcher, 'Bash|Read|Write|Edit|MultiEdit|NotebookEdit', 'asks before commands, reads and writes');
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
    assert.deepStrictEqual(last(seen), { kind: 'secretFound', outcome: 'withheld', tool: 'Bash', rules: ['aws-key'], names: ['AWS access key'], where: ['x [AWS access key, 20 characters]'], hashes: [sha(AKIA)] });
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
    // each rule once, in the order its values were found; each value's hash
    await post(bash(`${RAND} ${AKIA} ${A2}`), 'u11');
    assert.deepStrictEqual([last(seen).outcome, last(seen).rules, last(seen).names, last(seen).hashes], ['withheld', ['random', 'aws-key'], ['Random-looking string', 'AWS access key'], [sha(RAND), sha(AKIA), sha(A2)]]);
    // an output too long to check: said, and let through
    assert.deepStrictEqual(await post(bash('x'.repeat(MAX_CHECK_CHARS + 1)), 'u9'), {});
    assert.deepStrictEqual([last(seen).outcome, last(seen).why], ['unchecked', 'size']);
    // the check off for the tab's folder: nothing asks, nothing is checked, nothing is said
    a.opts.toolCheck.config = () => Object.assign({}, on, { enabled: false });
    let count = seen.length;
    assert.deepStrictEqual([await pre('Bash', { command: 'op read op://v/i/f' }, 'o1'), await post(bash(`x ${AKIA}`), 'o2'), await failed(`Exit code 1\n${AKIA}`, 'o3')], [{}, {}, {}]);
    assert.deepStrictEqual([seen.length, stops.length, a.pendingAsks.has('o1')], [count, 2, false], 'off');
    // a hook never throws: a failure says the output could not be checked, and lets it through
    a.opts.toolCheck.config = () => { throw new Error('x'); }; assert.deepStrictEqual(await post(bash('y'), 'u7'), {}); assert.strictEqual(last(seen).outcome, 'unchecked');
    assert.deepStrictEqual(last(seen), { kind: 'secretFound', outcome: 'unchecked', tool: 'Bash', rules: [], names: [], where: [], hashes: [], why: 'error' });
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
    assert.deepStrictEqual(last(seen), { kind: 'secretFound', outcome: 'mayHaveSeen', tool: 'Bash', rules: ['aws-key'], names: ['AWS access key'], where: ['x [AWS access key, 20 characters]'], hashes: [sha(AKIA)], why: 'time' });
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
    assert.deepStrictEqual([r, last(seen), order, stops.length], [{}, { kind: 'secretFound', outcome: 'mayHaveSeen', tool: 'Bash', rules: ['aws-key'], names: ['AWS access key'], where: ['[AWS access key, 20 characters]'], hashes: [sha(AKIA)], why: 'time' },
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
    assert.deepStrictEqual(last(seen), { kind: 'secretFound', outcome: 'notReplaced', tool: 'Bash', rules: ['aws-key'], names: ['AWS access key'], where: ['x [AWS access key, 20 characters]'], hashes: [sha(AKIA)] });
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
    // the card says why a hook asked (the secret check's reason: what the call would show the agent); no other ask has one
    const said = [], b = { opts: { askPermission: async () => ({ decision: 'allow' }) }, emit: (e) => said.push(e), _stop: async () => {} };
    await P._ask.call(b, 'Bash', { command: 'op read op://v/i/f' }, { decisionReasonType: 'hook', decisionReason: R });
    await P._ask.call(b, 'Bash', { command: 'ls' }, { decisionReasonType: 'mode', decisionReason: 'the mode asks' });
    await P._ask.call(b, 'Bash', { command: 'ls' }, {});
    assert.deepStrictEqual(said.map((e) => [e.kind, e.reason, 'reason' in e]), [['permission', R, true], ['permission', undefined, false], ['permission', undefined, false]]);
  }
  console.log('CLAUDE AGENT OK');
})().catch((e) => { console.error(e); process.exit(1); });
