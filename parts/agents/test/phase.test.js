'use strict';
// The workflow phase from skill names, slash commands and Perch's agent events.
// a run that stops before it prints 'phase ok' fails: on a wait that never ends, with nothing left to keep it running,
// node stops, and with 0 unless this says otherwise
process.exitCode = 1;
const assert = require('assert');
const { PHASES, phaseOfSkill, skillOfSlash, resolveSkill, phaseFromEvents, skillOfCommand, pluginOfSkill, ledgerOfInput, ledgerFromEvents, withLedger, parseLedger, planTasks, planOfArgs, taskProgress } = require('../src/phase');
const fs = require('fs'), os = require('os'), path = require('path');

assert.deepStrictEqual(PHASES, ['Design', 'Plan', 'Build', 'Finish']);

// ---- phaseOfSkill
const BY_PHASE = {
  brainstorming: 'Design', 'resuming-design-work': 'Design', 'writing-plans': 'Plan',
  'using-git-worktrees': 'Build', 'executing-plans': 'Build', 'subagent-driven-development': 'Build',
  'finishing-a-development-branch': 'Finish',
};
for (const [skill, phase] of Object.entries(BY_PHASE)) {
  for (const prefix of ['', 'superpowers:', 'trivialpowers:', 'x:y:']) assert.strictEqual(phaseOfSkill(prefix + skill), phase, prefix + skill);
}
for (const bad of ['test-driven-development', '', undefined]) assert.strictEqual(phaseOfSkill(bad), null, String(bad));

// ---- skillOfSlash
assert.strictEqual(skillOfSlash('/brainstorming the thing'), 'brainstorming');
assert.strictEqual(skillOfSlash('/trivialpowers:writing-plans'), 'trivialpowers:writing-plans');
assert.strictEqual(skillOfSlash('/writing-plans'), 'writing-plans');
// a path is not a command name
assert.strictEqual(skillOfSlash('/writing-plans/notes.md please'), null);
for (const bad of ['brainstorming', ' /x', '/', undefined]) assert.strictEqual(skillOfSlash(bad), null, String(bad));

// ---- phaseFromEvents
const use = (id, skill, extra) => Object.assign({ kind: 'tool_use', id, name: 'Skill', input: { skill } }, extra);
const res = (id, isError) => ({ kind: 'tool_result', id, isError: !!isError });
const ok = (id, skill) => [use(id, skill), res(id, false)];
const base = [...ok('a', 'trivialpowers:brainstorming'), ...ok('b', 'trivialpowers:writing-plans'), ...ok('c', 'test-driven-development')];
assert.deepStrictEqual(phaseFromEvents(base), { phase: 'Plan', skill: 'trivialpowers:writing-plans' });
assert.deepStrictEqual(phaseFromEvents([...ok('a', 'brainstorming'), use('b', 'writing-plans'), res('b', true)]), { phase: 'Design', skill: 'brainstorming' });
assert.deepStrictEqual(phaseFromEvents([...ok('a', 'brainstorming'), use('b', 'writing-plans', { sub: true }), res('b', false)]), { phase: 'Design', skill: 'brainstorming' });
assert.deepStrictEqual(phaseFromEvents([...base, { kind: 'user', text: '/finishing-a-development-branch' }]), { phase: 'Finish', skill: 'finishing-a-development-branch' });
// a Skill call with no result yet does not count (live waits for the ok result too)
assert.deepStrictEqual(phaseFromEvents([...ok('a', 'brainstorming'), use('b', 'writing-plans')]), { phase: 'Design', skill: 'brainstorming' });
assert.strictEqual(phaseFromEvents([]), null);
// ---- resolveSkill
const L = (...n) => n.map((name) => ({ name }));
assert.strictEqual(resolveSkill('brainstorming', L('x:brainstorming')), 'x:brainstorming');
assert.strictEqual(resolveSkill('brainstorming', L('x:brainstorming', 'y:brainstorming')), 'brainstorming');
assert.strictEqual(resolveSkill('brainstorming', L('brainstorming', 'x:plan-brainstorming')), 'brainstorming');
assert.strictEqual(resolveSkill('x:brainstorming', L('y:x:brainstorming')), 'x:brainstorming');
assert.strictEqual(resolveSkill(null, L('x:a')), null);
assert.strictEqual(resolveSkill('a', undefined), 'a');
// ---- skillOfCommand: the skill a Codex shell command opens (Codex reads a skill's SKILL.md itself; note 251, Codex)
assert.strictEqual(skillOfCommand("sed -n '1,200p' /home/u/.codex/plugins/cache/open-pstack/pstack/1.22.0/skills/poteto-mode/SKILL.md"), 'pstack:poteto-mode', 'a plugin\'s: <plugin>:<skill>');
assert.strictEqual(skillOfCommand('cat "/h/.codex/plugins/cache/superpowers-dev/superpowers/7.0.0/skills/brainstorming/SKILL.md"'), 'superpowers:brainstorming', 'quoted');
// a bare name only from Codex's own skill folders: ~/.codex/skills, ~/.agents/skills, $CODEX_HOME/skills, or one named in `homes`
assert.strictEqual(skillOfCommand('cat ~/.agents/skills/notes/SKILL.md'), 'notes', 'Codex\'s own skills: the bare name');
assert.strictEqual(skillOfCommand('head -50 ~/.codex/skills/notes/SKILL.md'), 'notes');
assert.strictEqual(skillOfCommand('cat "$CODEX_HOME/skills/notes/SKILL.md"'), 'notes');
assert.strictEqual(skillOfCommand('cat /srv/cx/skills/notes/SKILL.md', { homes: ['/srv/cx'] }), 'notes', 'a CODEX_HOME of its own');
assert.strictEqual(skillOfCommand('cat /home/u/.codex/skills/notes/SKILL.md'), 'notes', 'spelled out');
// Codex wraps its commands in a shell
assert.strictEqual(skillOfCommand("/bin/bash -lc \"sed -n '1,200p' /h/.codex/plugins/cache/open-pstack/pstack/1.22.0/skills/poteto-mode/SKILL.md\""), 'pstack:poteto-mode', 'inside bash -lc');
assert.strictEqual(skillOfCommand('cat a/skills/one/SKILL.md && cat /c/plugins/cache/m/p/1/skills/two/SKILL.md && cat /c/plugins/cache/m/p/1/skills/three/SKILL.md'), 'p:three', 'the last one read');
// a repository's own skills, and anything that is not a read, are not the agent opening a skill
for (const none of ['cat README.md', 'ls skills/x', 'cat /a/skills/x/OTHER.md', '', null, undefined,
  'cat skills/brainstorming/SKILL.md', 'sed -n 1,80p /git/trivialpowers/skills/brainstorming/SKILL.md', "/bin/bash -lc 'cat ./skills/writing-plans/SKILL.md'",
  'git diff -- skills/brainstorming/SKILL.md', 'grep -n phase /h/.codex/plugins/cache/m/p/1/skills/brainstorming/SKILL.md',
  "sed -i 's/a/b/' /h/.codex/plugins/cache/m/p/1/skills/brainstorming/SKILL.md", 'rg x ~/.codex/skills/notes/SKILL.md',
  'echo cat /h/.codex/plugins/cache/m/p/1/skills/brainstorming/SKILL.md']) assert.strictEqual(skillOfCommand(none), null, String(none));
assert.strictEqual(phaseOfSkill(skillOfCommand('cat /c/plugins/cache/superpowers-dev/superpowers/7/skills/writing-plans/SKILL.md')), 'Plan', 'its phase as any skill\'s');
// ---- pluginOfSkill: whose skill it is (pstack's last skill, for the pill and its card)
assert.strictEqual(pluginOfSkill('pstack:poteto-mode'), 'pstack');
assert.strictEqual(pluginOfSkill('a:b:c'), 'a:b', 'the part before the last colon');
for (const none of ['poteto-mode', ':x', '', null]) assert.strictEqual(pluginOfSkill(none), null, String(none));

// ---- Build's task count (Sean, 2026-11-24): the SDD ledger and the plan
const LEDGER = [
  '# SDD ledger — plan: docs/superpowers/plans/2026-11-24-x.md', 'Worktree /w, branch feat/x.', '', '## Rulings', '- Ruling: R1 — Task 4: complete is not at the line start',
  'Task 1: dispatched (BASE eca6df3)', 'Task 1: complete (commits eca6df3..8db6c71, review clean)', 'Task 2: complete', 'Task 2: complete (again, after a fix round)',
  'Task 3: review: spec ✅', 'Task 10: complete (commits a..b)', 'Task 5: completed (anything may follow "complete")', '  Task 6: complete (indented: not a ledger line)',
].join('\n');
assert.deepStrictEqual(parseLedger(LEDGER), { plan: 'docs/superpowers/plans/2026-11-24-x.md', done: 4 }, 'distinct task numbers, counted once each');
assert.deepStrictEqual(parseLedger(LEDGER.split('\n').slice(1).join('\n')), { plan: null, done: 4 }, 'no first line: the count, but no plan');
assert.deepStrictEqual(parseLedger('# SDD ledger - plan: /abs/plan.md\r\nTask 1: complete\r\n'), { plan: '/abs/plan.md', done: 1 }, 'an absolute plan, CRLF, a plain hyphen');
assert.deepStrictEqual(parseLedger(''), { plan: null, done: 0 });
// a finished task as sessions write it: a line of its own, or an item of a list, in bold or not (Sean, 2026-12-28: "it says build 0/15")
const doneIn = (...lines) => parseLedger(lines.join('\n')).done;
for (const line of ['- Task 1: complete (commits a..b, review clean)', '* Task 1: complete', '+ Task 1: complete', '-  Task 1: complete', '  - Task 1: complete', '- **Task 1: complete** (a..b)', '- **Task 1:** complete', '- **Task 1**: complete', '* **Task 1: complete**', '**Task 1: complete**']) assert.strictEqual(doneIn(line), 1, line);
assert.strictEqual(doneIn('- Task 1: complete', '  - minor (deferred): x', 'Task 1: complete', '- **Task 1: complete**', '- Task 2: complete', '- Task 12: complete'), 3, 'each number once, however it is written');
// what else a list says of a task doesn't finish it: what its agent reported, a fix round, a ruling, a box to tick
for (const line of ['- Task 1: DONE at eca6df3; review dispatched', '- Task 1: BASE eca6df3; implementer x', '- Task 1: fix round 1/5 (2 addressed, 0 open)', '- Ruling: Task 1: complete once 3 is', '- [ ] Task 1: complete the table', '-Task 1: complete', '- Subtask 1: complete']) assert.strictEqual(doneIn(line), 0, line);
const PLAN = ['# Plan', '### Task 1: one', 'text ### Task 9: not a heading', '### Task 2: two', '#### Task 3: too deep', '### Task 3: three', '### Tasks: no number'].join('\n');
assert.strictEqual(planTasks(PLAN), 3, "'### Task <N>:' headings");
assert.strictEqual(planTasks(''), 0);
// the ledger a tool call names: a command, a file path, a prompt; the last one in it
assert.strictEqual(ledgerOfInput({ command: 'cat /git/r.wt/.superpowers/sdd/2026-x/progress.md && echo ok' }), '/git/r.wt/.superpowers/sdd/2026-x/progress.md');
assert.strictEqual(ledgerOfInput({ file_path: '/git/r/.superpowers/sdd/p/progress.md' }), '/git/r/.superpowers/sdd/p/progress.md');
assert.strictEqual(ledgerOfInput({ prompt: 'Append to "/a/.superpowers/sdd/one/progress.md", then read `/b/.superpowers/sdd/two/progress.md`.' }), '/b/.superpowers/sdd/two/progress.md', 'the last one');
assert.strictEqual(ledgerOfInput('echo x >> .superpowers/sdd/p/progress.md'), '.superpowers/sdd/p/progress.md', 'relative, as written');
for (const none of [{ command: 'ls .superpowers/sdd/' }, { file_path: '/a/.superpowers/sdd/p/notes.md' }, { file_path: '/a/.superpowers/sdd/p/q/progress.md' }, null, undefined]) assert.strictEqual(ledgerOfInput(none), null, JSON.stringify(none));
// a relative one in a command: from the folder its cds took it to (Sean, 2026-12-19: a tab in ~/works lost Build 6/9
// when a call named the worktree's ledger after a cd)
assert.strictEqual(ledgerOfInput({ command: 'cd /git/r.wt && tail -3 .superpowers/sdd/p/progress.md' }), '/git/r.wt/.superpowers/sdd/p/progress.md');
assert.strictEqual(ledgerOfInput({ command: 'cd /git/r; cd sub.wt && cat ./.superpowers/sdd/p/progress.md' }), '/git/r/sub.wt/.superpowers/sdd/p/progress.md', 'cds in turn');
assert.strictEqual(ledgerOfInput({ command: 'cd "/git/my repo" 2>/dev/null && cat .superpowers/sdd/p/progress.md' }), '/git/my repo/.superpowers/sdd/p/progress.md', 'a quoted folder');
assert.strictEqual(ledgerOfInput({ command: 'cd ~/w && cat .superpowers/sdd/p/progress.md' }), '~/w/.superpowers/sdd/p/progress.md', 'home, as written');
assert.strictEqual(ledgerOfInput({ command: 'cd sub && cat .superpowers/sdd/p/progress.md' }), 'sub/.superpowers/sdd/p/progress.md', 'a relative cd: still the tab\'s folder\'s');
assert.strictEqual(ledgerOfInput({ command: 'cd /a && cat /b/.superpowers/sdd/p/progress.md' }), '/b/.superpowers/sdd/p/progress.md', 'an absolute one as it is');
assert.strictEqual(ledgerOfInput({ command: 'cd; cat .superpowers/sdd/p/progress.md' }), '~/.superpowers/sdd/p/progress.md', 'a bare cd: home');
assert.strictEqual(ledgerOfInput({ command: 'cd && cat .superpowers/sdd/p/progress.md' }), '~/.superpowers/sdd/p/progress.md', 'a bare cd, then &&');
for (const [command, why] of [['cat .superpowers/sdd/p/progress.md; cd /a', 'a cd after it'], ['cd "$WS" && cat .superpowers/sdd/p/progress.md', 'a folder it cannot know'],
  ['cd /a; cd - && cat .superpowers/sdd/p/progress.md', 'back, to a folder it cannot know'], ['cd $W; cd sub && cat .superpowers/sdd/p/progress.md', 'below a folder it cannot know'],
  ['echo cd /a; cat .superpowers/sdd/p/progress.md', 'cd as a word, not a command'],
  // a substitution is a folder it cannot know, unquoted too: not a bare cd (review, 2026-12-20: `cd $(…)` was read as `cd ~`)
  ['cd $(git rev-parse --show-toplevel) && cat .superpowers/sdd/p/progress.md', 'a substitution'],
  ['cd "$(git rev-parse --show-toplevel)" && cat .superpowers/sdd/p/progress.md', 'a quoted substitution'],
  ['cd `git rev-parse --show-toplevel` && cat .superpowers/sdd/p/progress.md', 'a substitution in backquotes'],
  ['cd -P /a && cat .superpowers/sdd/p/progress.md', 'an option']]) assert.strictEqual(ledgerOfInput({ command }), '.superpowers/sdd/p/progress.md', why);
// a pattern or a variable names no one ledger
for (const command of ['ls /a/.superpowers/sdd/*/progress.md', 'cat .superpowers/sdd/$P/progress.md', 'cat /a/.superpowers/sdd/{p,q}/progress.md', 'ls /a/.superpowers/sdd/p?/progress.md'])
  assert.strictEqual(ledgerOfInput({ command }), null, command);
// an input naming no ledger is not searched, however long: a 100 KB run took seconds of the host's time (review, 2026-12-20)
for (const input of [{ command: 'echo ' + 'A'.repeat(100000) }, { prompt: 'B'.repeat(100000) }]) {
  const t = Date.now();
  assert.strictEqual(ledgerOfInput(input), null);
  assert(Date.now() - t < 500, 'a long input with no ledger in it: ' + (Date.now() - t) + ' ms');
}
const bash = (id, command, extra) => Object.assign({ kind: 'tool_use', id, name: 'Bash', input: { command } }, extra);
assert.strictEqual(ledgerFromEvents([bash('1', 'cat /a/.superpowers/sdd/p/progress.md'), { kind: 'tool_use', id: '2', name: 'Read', input: { file_path: '/b/.superpowers/sdd/q/progress.md' } }, bash('3', 'ls')]), '/b/.superpowers/sdd/q/progress.md', 'the most recent');
assert.strictEqual(ledgerFromEvents([{ kind: 'text', text: '/a/.superpowers/sdd/p/progress.md' }]), null, 'tool calls only');
// phaseFromEvents: in Build, the ledger and the skill's args as hints; never in another phase, and none when there are none
const useA = (id, skill, args) => ({ kind: 'tool_use', id, name: 'Skill', input: { skill, args } });
assert.deepStrictEqual(phaseFromEvents([useA('a', 'trivialpowers:subagent-driven-development', 'docs/plans/x.md'), res('a'), bash('b', 'cat /w/.superpowers/sdd/x/progress.md', { sub: true })]),
  { phase: 'Build', skill: 'trivialpowers:subagent-driven-development', args: 'docs/plans/x.md', ledgers: ['/w/.superpowers/sdd/x/progress.md'] }, 'a sub-agent\'s call names it too');
// every ledger named, the newest first and each once: when the newest cannot be read, taskProgress tries the same plan's
assert.deepStrictEqual(phaseFromEvents([useA('a', 'subagent-driven-development'), res('a'), bash('b', 'cat /w/.superpowers/sdd/x/progress.md'), bash('c', 'cat /v/.superpowers/sdd/y/progress.md'),
  bash('d', 'cd /w && tail .superpowers/sdd/x/progress.md'), { kind: 'tool_use', id: 'e', name: 'Agent', input: { prompt: 'Task 7; parked: .superpowers/sdd/x/progress.md' }, sub: false }]).ledgers,
['.superpowers/sdd/x/progress.md', '/w/.superpowers/sdd/x/progress.md', '/v/.superpowers/sdd/y/progress.md'], 'newest first, each once, a cd\'s folder joined');
assert.strictEqual(withLedger(Array.from({ length: 8 }, (_, i) => `/r${i}/.superpowers/sdd/p/progress.md`), '/n/.superpowers/sdd/p/progress.md').length, 8, 'at most eight kept');
assert.deepStrictEqual(withLedger(['/a/.superpowers/sdd/p/progress.md', '/b/.superpowers/sdd/p/progress.md'], '/b/.superpowers/sdd/p/progress.md'), ['/b/.superpowers/sdd/p/progress.md', '/a/.superpowers/sdd/p/progress.md'], 'named again: first');
assert.deepStrictEqual(phaseFromEvents([bash('b', 'cat /w/.superpowers/sdd/x/progress.md'), ...ok('a', 'writing-plans')]), { phase: 'Plan', skill: 'writing-plans' }, 'not in Plan');
assert.deepStrictEqual(phaseFromEvents([{ kind: 'user', text: '/subagent-driven-development docs/plans/x.md' }]), { phase: 'Build', skill: 'subagent-driven-development', args: 'docs/plans/x.md' }, 'a slash command\'s args');
assert.strictEqual(planOfArgs('run "docs/superpowers/plans/2026-x.md" please'), 'docs/superpowers/plans/2026-x.md');
assert.strictEqual(planOfArgs('no plan here'), null);

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-phase-')), repo = path.join(root, 'repo.wt'), plans = path.join(repo, 'docs', 'plans');
  fs.mkdirSync(plans, { recursive: true }); fs.writeFileSync(path.join(repo, '.git'), 'gitdir: /elsewhere\n');   // a worktree's .git is a file
  fs.writeFileSync(path.join(plans, 'x.md'), Array.from({ length: 9 }, (_, i) => `### Task ${i + 1}: t\n`).join(''));
  const dir = path.join(repo, '.superpowers', 'sdd', 'x'), ledger = path.join(dir, 'progress.md'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(ledger, '# SDD ledger — plan: docs/plans/x.md\n' + [1, 2, 3, 4, 5].map((n) => `Task ${n}: complete (commits a..b)\n`).join('') + 'Task 6: dispatched\n');
  const B = (o) => Object.assign({ phase: 'Build', skill: 'subagent-driven-development' }, o);
  assert.deepStrictEqual(await taskProgress(B({ ledgers: [ledger] })), { done: 5, total: 9 }, 'the plan relative to the ledger\'s repo, whatever the tab\'s folder');
  assert.deepStrictEqual(await taskProgress(B({ ledgers: ['.superpowers/sdd/x/progress.md'] }), { cwd: repo }), { done: 5, total: 9 }, 'a relative ledger: the tab\'s folder\'s');
  assert.deepStrictEqual(await taskProgress(B({ args: 'docs/plans/x.md' }), { cwd: repo }), { done: 5, total: 9 }, 'no ledger named: the one at the git root of the plan in its args');
  assert.deepStrictEqual(await taskProgress(B({ args: path.join(plans, 'x.md') }), { cwd: '/' }), { done: 5, total: 9 }, 'an absolute plan');
  // the newest named, unless it cannot be read: then the same plan's named before it, never another plan's (Sean, 2026-12-19)
  const gone = (p, d = 'gone') => path.join(root, d, '.superpowers', 'sdd', p, 'progress.md');
  assert.deepStrictEqual(await taskProgress(B({ ledgers: ['.superpowers/sdd/x/progress.md', ledger] }), { cwd: root }), { done: 5, total: 9 }, 'relative to a folder not the tab\'s: the one named before');
  assert.deepStrictEqual(await taskProgress(B({ ledgers: [gone('x'), gone('x', 'gone2'), ledger] })), { done: 5, total: 9 }, 'two of the same plan\'s that cannot be read: the next');
  assert.deepStrictEqual(await taskProgress(B({ ledgers: [ledger, gone('x')] })), { done: 5, total: 9 }, 'the newest, when it can be read');
  assert.strictEqual(await taskProgress(B({ ledgers: [gone('y'), ledger] })), null, 'another plan\'s that cannot be read: no count, never the old plan\'s');
  assert.deepStrictEqual(await taskProgress(B({ ledgers: [gone('x')], args: path.join(plans, 'x.md') })), { done: 5, total: 9 }, 'none named can be read: the same plan\'s, from its args');
  assert.strictEqual(await taskProgress(B({ ledgers: [gone('y')], args: path.join(plans, 'x.md') })), null, 'another plan named: not the args\'');
  // that plan's ledger, with no plan line, at the root of the args' plan's repo: still no count, never its progress
  // against the args' plan's tasks
  const other = path.join(repo, '.superpowers', 'sdd', 'y'); fs.mkdirSync(other, { recursive: true });
  fs.writeFileSync(path.join(other, 'progress.md'), 'Task 1: complete\nTask 2: complete\n');
  assert.strictEqual(await taskProgress(B({ ledgers: [gone('y')], args: path.join(plans, 'x.md') })), null, 'another plan named, its ledger in the args\' repo: not the args\' plan');
  fs.rmSync(other, { recursive: true, force: true });
  fs.writeFileSync(path.join(plans, 'abs.md'), '### Task 1: a\n### Task 2: b\n');
  fs.writeFileSync(ledger, `# SDD ledger — plan: ${path.join(plans, 'abs.md')}\nTask 1: complete\n`);
  assert.deepStrictEqual(await taskProgress(B({ ledgers: [ledger] })), { done: 1, total: 2 }, 'an absolute plan path in the ledger; read again each time');
  fs.writeFileSync(ledger, 'Task 1: complete\nTask 2: complete\n');
  assert.strictEqual(await taskProgress(B({ ledgers: [ledger] })), null, 'no first line and no plan in the args: no count');
  assert.deepStrictEqual(await taskProgress(B({ ledgers: [ledger], args: path.join(plans, 'x.md') })), { done: 2, total: 9 }, 'no first line: the plan in the args');
  for (const [hint, why] of [[B({}), 'no ledger, no plan'], [B({ ledgers: [path.join(root, 'none', '.superpowers', 'sdd', 'x', 'progress.md')] }), 'no such ledger'], [B({ args: path.join(root, 'nowhere.md') }), 'a plan outside any repo'],
    [{ phase: 'Plan', skill: 'writing-plans', ledgers: [ledger] }, 'not Build'], [null, 'no phase']]) assert.strictEqual(await taskProgress(hint), null, why);
  fs.writeFileSync(ledger, '# SDD ledger — plan: docs/plans/empty.md\nTask 1: complete\n'); fs.writeFileSync(path.join(plans, 'empty.md'), '# no tasks\n');
  assert.strictEqual(await taskProgress(B({ ledgers: [ledger] })), null, 'a plan with no tasks');
  fs.rmSync(root, { recursive: true, force: true });
  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('phase ok');
})().catch((e) => { console.error(e); process.exit(1); });
