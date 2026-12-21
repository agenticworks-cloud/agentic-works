'use strict';
// What the person changed against what the company file says (src/companyChoices.js).
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { TRACKED, SETTINGS, companyValue, companyField, choicesFile, readChoices, writeChoices, noteChange, applyCompany,
  activityBarLock, readLock, writeLock, activityBarAtStart, defaultFor } = require('../src/companyChoices');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-choices-'));
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));

const company = {
  parts: { agents: true, email: true, jira: true, pullRequests: true, repos: false, teams: true },
  statusBar: false, newTabs: { claude: true, codex: false }, stepsOff: ['a', 'b'],
};
const empty = () => ({ chosen: {}, written: {} });
const REPOS = 'agenticWorks.repos.enabled';

(async () => {
  // the tracked keys and their company values
  assert.deepStrictEqual(Object.keys(TRACKED).sort(), ['activityBar',
    'agenticWorks.agents.claudeTabButton', 'agenticWorks.agents.codexTabButton', 'agenticWorks.agents.enabled',
    'agenticWorks.email.enabled', 'agenticWorks.getStarted.stepsOff', 'agenticWorks.jira.enabled',
    'agenticWorks.pullRequests.enabled', REPOS, 'agenticWorks.teams.enabled', 'workbench.statusBar.visible']);
  assert.strictEqual(companyValue(company, REPOS), false);
  assert.strictEqual(companyValue(company, 'workbench.statusBar.visible'), false);
  assert.strictEqual(companyValue(company, 'agenticWorks.agents.codexTabButton'), false);
  assert.deepStrictEqual(companyValue(company, 'agenticWorks.getStarted.stepsOff'), ['a', 'b']);
  assert.strictEqual(companyValue({ ...company, statusBar: null }, 'workbench.statusBar.visible'), undefined);
  assert.deepStrictEqual(companyValue({ ...company, stepsOff: [] }, 'agenticWorks.getStarted.stepsOff'), []);
  assert.strictEqual(companyValue({ ...company, stepsOff: null }, 'agenticWorks.getStarted.stepsOff'), undefined);
  assert.strictEqual(companyValue({}, REPOS), undefined);
  assert.strictEqual(companyValue(company, 'editor.fontSize'), undefined);

  // companyField, the other way: each tracked setting's place in the company file, read back by companyValue
  assert.deepStrictEqual(companyField(REPOS), ['parts', 'repos']);
  assert.deepStrictEqual(companyField('workbench.statusBar.visible'), ['statusBar']);
  assert.deepStrictEqual(companyField('agenticWorks.agents.claudeTabButton'), ['newTabs', 'claude']);
  assert.deepStrictEqual(companyField('agenticWorks.getStarted.stepsOff'), ['stepsOff']);
  assert.strictEqual(companyField('editor.fontSize'), undefined);
  // the activity bar: one key, the whole list of shown icons in order; not a VS Code setting
  assert.deepStrictEqual(companyField('activityBar'), ['activityBar']);
  assert.deepStrictEqual(companyValue({ activityBar: ['explorer', 'ai'] }, 'activityBar'), ['explorer', 'ai']);
  assert.strictEqual(companyValue({ activityBar: null }, 'activityBar'), undefined);
  assert.strictEqual(companyValue({ activityBar: 'explorer' }, 'activityBar'), undefined);
  assert.ok(!SETTINGS.includes('activityBar'));
  assert.ok(SETTINGS.includes(REPOS));
  assert.strictEqual(SETTINGS.length, Object.keys(TRACKED).length - 1);
  for (const key of Object.keys(TRACKED)) {
    const at = companyField(key);
    assert.ok(at, `${key} has a field`);
    const value = key.endsWith('stepsOff') ? ['codebase'] : key === 'activityBar' ? ['explorer', 'ai'] : true;
    const c = {};
    let o = c;
    at.slice(0, -1).forEach((k) => { o = o[k] = {}; });
    o[at[at.length - 1]] = value;
    assert.deepStrictEqual(companyValue(c, key), value, key);
  }

  // Agentic Works' own default for the status bar is off (the installer's), not VS Code's on: turning it on with no
  // company value is a choice; any other key keeps VS Code's default
  assert.strictEqual(defaultFor('workbench.statusBar.visible', true), false);
  assert.strictEqual(defaultFor(REPOS, true), true);
  assert.deepStrictEqual(noteChange(empty(), 'workbench.statusBar.visible', true, {}, defaultFor('workbench.statusBar.visible', true)).chosen,
    { 'workbench.statusBar.visible': true });

  // the file
  assert.strictEqual(choicesFile({ home: '/h' }), '/h/.config/agentic-works/own-choices.json');
  assert.deepStrictEqual(readChoices(path.join(dir, 'none.json')), empty());
  fs.writeFileSync(path.join(dir, 'bad.json'), '{nope');
  assert.deepStrictEqual(readChoices(path.join(dir, 'bad.json')), empty());
  fs.writeFileSync(path.join(dir, 'odd.json'), '[1]');
  assert.deepStrictEqual(readChoices(path.join(dir, 'odd.json')), empty());

  // the file is mode 0600, and read back
  const f = path.join(dir, 'sub', 'own-choices.json');
  writeChoices(f, { chosen: { [REPOS]: true }, written: { x: 1 } });
  assert.strictEqual(fs.statSync(f).mode & 0o777, 0o600);
  assert.deepStrictEqual(readChoices(f), { chosen: { [REPOS]: true }, written: { x: 1 } });
  assert.deepStrictEqual(fs.readdirSync(path.dirname(f)), ['own-choices.json']);

  // records a change the person makes
  let d = noteChange(empty(), REPOS, true, company, false);
  assert.deepStrictEqual(d.chosen, { [REPOS]: true });

  // a value Agentic Works wrote is not a choice
  d = noteChange({ chosen: {}, written: { [REPOS]: false } }, REPOS, false, company, true);
  assert.deepStrictEqual(d.chosen, {});

  // a change back to the company's value follows the company again
  d = noteChange({ chosen: { [REPOS]: true }, written: {} }, REPOS, false, company, true);
  assert.deepStrictEqual(d.chosen, {});
  // ... and, without a company value, back to Agentic Works' own default
  d = noteChange({ chosen: { 'workbench.statusBar.visible': false }, written: {} }, 'workbench.statusBar.visible', true,
    { ...company, statusBar: null }, true);
  assert.deepStrictEqual(d.chosen, {});
  // arrays compare by value
  d = noteChange(empty(), 'agenticWorks.getStarted.stepsOff', ['a', 'b'], company, []);
  assert.deepStrictEqual(d.chosen, {});
  d = noteChange(empty(), 'agenticWorks.getStarted.stepsOff', ['a'], company, []);
  assert.deepStrictEqual(d.chosen, { 'agenticWorks.getStarted.stepsOff': ['a'] });
  // an untracked key is ignored
  d = noteChange(empty(), 'editor.fontSize', 20, company, 14);
  assert.deepStrictEqual(d.chosen, {});

  // a choice equal to the new company value drops out
  const now = { ...company, parts: { ...company.parts, repos: true } };
  const calls = [];
  const current = (k) => ({ [REPOS]: true }[k]);
  d = await applyCompany({ chosen: { [REPOS]: true }, written: {} }, now, { current, update: async (k, v) => { calls.push([k, v]); } });
  assert.deepStrictEqual(d.chosen, {});
  assert.ok(!calls.some(([k]) => k === REPOS));

  // keeps the person's choice over a newer company file
  calls.length = 0;
  d = await applyCompany({ chosen: { [REPOS]: true }, written: {} }, company, { current, update: async (k, v) => { calls.push([k, v]); } });
  assert.deepStrictEqual(d.chosen, { [REPOS]: true });
  assert.ok(!calls.some(([k]) => k === REPOS), 'no update for a key the person chose');

  // writes the company's value where the person chose nothing; written is set before update runs
  calls.length = 0;
  const values = { [REPOS]: true, 'workbench.statusBar.visible': true, 'agenticWorks.agents.codexTabButton': false,
    'agenticWorks.agents.claudeTabButton': true, 'agenticWorks.agents.enabled': true, 'agenticWorks.email.enabled': true,
    'agenticWorks.jira.enabled': true, 'agenticWorks.pullRequests.enabled': true, 'agenticWorks.teams.enabled': true,
    'agenticWorks.getStarted.stepsOff': [] };
  d = await applyCompany(empty(), company, {
    current: (k) => values[k],
    update: async (k, v) => { calls.push([k, v]); } });
  assert.deepStrictEqual(calls.map(([k]) => k).sort(), [REPOS, 'agenticWorks.getStarted.stepsOff', 'workbench.statusBar.visible'].sort());
  assert.strictEqual(d.written[REPOS], false);
  assert.strictEqual(d.written['workbench.statusBar.visible'], false);
  assert.ok(!('agenticWorks.agents.codexTabButton' in d.written), 'already the company value');

  // written is already set when update runs (the change event it fires must read as Agentic Works' own)
  const data = empty();
  let during;
  await applyCompany(data, company, { current: () => true, update: async (k) => { if (k === REPOS) during = noteChange(data, k, false, company, true); } });
  assert.deepStrictEqual(during.chosen, {});

  // no company value, nothing written
  calls.length = 0;
  await applyCompany(empty(), {}, { current: () => 1, update: async (k, v) => { calls.push(k); } });
  assert.deepStrictEqual(calls, []);

  // an update that fails does not stop the rest, and is not recorded as written
  const failing = await applyCompany(empty(), company, { current: () => 'x', update: async (k) => { if (k === REPOS) throw new Error('no'); } });
  assert.ok(!(REPOS in failing.written));
  assert.strictEqual(failing.written['workbench.statusBar.visible'], false);

  // a change back to the company's value, which Agentic Works also wrote, leaves no stale choice
  d = noteChange({ chosen: { [REPOS]: true }, written: { [REPOS]: false } }, REPOS, false, company, true);
  assert.deepStrictEqual(d.chosen, {});

  // no company file: the person's change is recorded; a company that comes later does not take it back
  d = noteChange(empty(), REPOS, false, {}, true);
  assert.deepStrictEqual(d.chosen, { [REPOS]: false });
  calls.length = 0;
  d = await applyCompany(d, { parts: { repos: true } }, { current: () => false, update: async (k) => { calls.push(k); } });
  assert.ok(!calls.includes(REPOS));
  assert.deepStrictEqual(d.chosen, { [REPOS]: false });

  // an empty stepsOff is a company value: it clears what is there
  calls.length = 0;
  await applyCompany(empty(), { stepsOff: [] }, { current: () => ['tools'], update: async (k, v) => { calls.push([k, v]); } });
  assert.deepStrictEqual(calls, [['agenticWorks.getStarted.stepsOff', []]]);

  // two windows sharing one file: B's change event for A's company write is not a choice
  const shared = path.join(dir, 'shared', 'own-choices.json');
  const winA = empty();
  let seenByB;
  await applyCompany(winA, company, {
    current: () => 'other',
    persist: (data) => writeChoices(shared, data),
    update: async (k, v) => {
      if (k !== REPOS) return;
      const winB = readChoices(shared);   // B re-reads the file on the event
      noteChange(winB, k, v, company, true);
      writeChoices(shared, winB);
      seenByB = winB;
    } });
  assert.deepStrictEqual(seenByB.chosen, {});
  assert.strictEqual(readChoices(shared).written[REPOS], false);

  // applyCompany leaves the activity bar alone: it is no setting, and is written by a helper from the next start
  calls.length = 0;
  await applyCompany(empty(), { ...company, activityBar: ['explorer'] }, { current: () => 'x', update: async (k) => { calls.push(k); } });
  assert.ok(!calls.includes('activityBar'));

  // ---- the activity bar at start (activityBarAtStart): read, the person's change noted, the company's bar handed to
  // a helper that writes it once VS Code has exited
  assert.strictEqual(activityBarLock({ home: '/h' }), '/h/.config/agentic-works/activity-bar.lock');
  const BAR = ['explorer', 'search', 'ai'];
  const THEIRS = ['explorer', 'ai', 'jira'];
  const withBar = { ...company, activityBar: THEIRS };
  let lockN = 0;
  // a run with fakes: `live` the pids taken as running helpers; returns what was spawned, killed and persisted
  async function atStart(data, c, { current = BAR, live = [], pid = 4242, lockFile } = {}) {
    const lock = lockFile || path.join(dir, `bar-${lockN++}`, 'activity-bar.lock');
    const seen = { spawned: [], expected: [], killed: [], persisted: 0, lock };
    await activityBarAtStart(data, c, {
      read: async () => current,
      spawn: (wanted, expect) => { seen.spawned.push(wanted); seen.expected.push(expect); return pid; },
      persist: () => { seen.persisted++; },
      lockFile: lock,
      alive: async (p) => live.includes(p),   // may be async (ps, on macOS)
      kill: (p) => { seen.killed.push(p); },
    });
    return seen;
  }

  // nothing read (no python3, no database): nothing at all
  d = empty();
  let seen = await atStart(d, withBar, { current: null });
  assert.deepStrictEqual(d, empty());
  assert.deepStrictEqual([seen.spawned, seen.persisted], [[], 0]);

  // the first read is the baseline, not a choice; no company bar: nothing spawned
  d = empty();
  seen = await atStart(d, company);
  assert.deepStrictEqual(d, { chosen: {}, written: { activityBar: BAR } });
  assert.deepStrictEqual(seen.spawned, []);
  assert.strictEqual(seen.persisted, 1);

  // the first read and a company bar: the helper is spawned with it, the lock (0600) holds its pid and list, and
  // written is the company's bar
  d = empty();
  seen = await atStart(d, withBar);
  assert.deepStrictEqual(seen.spawned, [THEIRS]);
  assert.deepStrictEqual(seen.expected, [BAR], 'the helper expects the bar as read now');
  assert.deepStrictEqual(d, { chosen: {}, written: { activityBar: THEIRS } });
  assert.deepStrictEqual(readLock(seen.lock), { pid: 4242, wanted: THEIRS });
  assert.strictEqual(fs.statSync(seen.lock).mode & 0o777, 0o600);
  assert.deepStrictEqual(fs.readdirSync(path.dirname(seen.lock)), ['activity-bar.lock']);

  // an activity bar the person changed is not applied: theirs, the whole bar
  d = { chosen: {}, written: { activityBar: BAR } };
  seen = await atStart(d, withBar, { current: ['search', 'explorer', 'ai'] });
  assert.deepStrictEqual(d.chosen, { activityBar: ['search', 'explorer', 'ai'] });
  assert.deepStrictEqual(seen.spawned, []);
  // ... nor at a later start, the bar as they left it
  seen = await atStart(d, withBar, { current: ['search', 'explorer', 'ai'] });
  assert.deepStrictEqual(seen.spawned, []);
  assert.deepStrictEqual(d.chosen, { activityBar: ['search', 'explorer', 'ai'] });

  // the person's bar becoming the company's: the choice drops out, nothing spawned
  d = { chosen: { activityBar: ['search'] }, written: { activityBar: BAR } };
  seen = await atStart(d, withBar, { current: THEIRS });
  assert.deepStrictEqual(d.chosen, {});
  assert.deepStrictEqual(seen.spawned, []);

  // a bar already the company's: nothing spawned
  d = { chosen: {}, written: { activityBar: THEIRS } };
  seen = await atStart(d, withBar, { current: THEIRS });
  assert.deepStrictEqual([seen.spawned, d.chosen], [[], {}]);

  // no company file: a change is still the person's, and a company bar that comes later doesn't take it back
  d = { chosen: {}, written: { activityBar: BAR } };
  await atStart(d, {}, { current: ['explorer'] });
  assert.deepStrictEqual(d.chosen, { activityBar: ['explorer'] });
  seen = await atStart(d, withBar, { current: ['explorer'] });
  assert.deepStrictEqual(seen.spawned, []);

  // a helper already waiting with the same bar: none spawned, and the bar not yet written is not the person's change
  let lockFile = path.join(dir, 'waiting', 'activity-bar.lock');
  writeLock(lockFile, { pid: 77, wanted: THEIRS });
  d = { chosen: {}, written: { activityBar: THEIRS } };
  seen = await atStart(d, withBar, { live: [77], lockFile });
  assert.deepStrictEqual([seen.spawned, seen.killed, d.chosen], [[], [], {}]);
  assert.deepStrictEqual(readLock(lockFile), { pid: 77, wanted: THEIRS });

  // ... with another bar (a newer company file): that helper is stopped, a new one spawned
  const NEWER = ['ai', 'explorer'];
  seen = await atStart(d, { ...company, activityBar: NEWER }, { live: [77], lockFile, pid: 88 });
  assert.deepStrictEqual([seen.spawned, seen.killed, d.chosen], [[NEWER], [77], {}]);
  assert.deepStrictEqual(readLock(lockFile), { pid: 88, wanted: NEWER });
  assert.deepStrictEqual(d.written.activityBar, NEWER);

  // ... and a company file back to the bar as it is: the waiting helper is stopped, its lock removed
  seen = await atStart(d, { ...company, activityBar: BAR }, { live: [88], lockFile });
  assert.deepStrictEqual([seen.spawned, seen.killed, d.chosen], [[], [88], {}]);
  assert.strictEqual(fs.existsSync(lockFile), false);
  assert.deepStrictEqual(d.written.activityBar, BAR);

  // a helper that is gone without writing (VS Code still on the old bar): not the person's change; spawned again
  lockFile = path.join(dir, 'gone', 'activity-bar.lock');
  writeLock(lockFile, { pid: 99, wanted: THEIRS });
  d = { chosen: {}, written: { activityBar: THEIRS } };
  seen = await atStart(d, withBar, { lockFile, pid: 100 });
  assert.deepStrictEqual([seen.spawned, seen.killed, d.chosen], [[THEIRS], [], {}]);
  assert.deepStrictEqual(readLock(lockFile), { pid: 100, wanted: THEIRS });

  // a helper that is gone having written: its stale lock removed, nothing spawned
  writeLock(lockFile, { pid: 100, wanted: THEIRS });
  seen = await atStart(d, withBar, { lockFile, current: THEIRS });
  assert.deepStrictEqual([seen.spawned, seen.killed, d.chosen], [[], [], {}]);
  assert.strictEqual(fs.existsSync(lockFile), false);

  // a helper that skipped its write, the person having changed the bar while it waited: the bar as it is now is theirs,
  // nothing spawned again, the lock removed
  lockFile = path.join(dir, 'skipped', 'activity-bar.lock');
  writeLock(lockFile, { pid: 101, wanted: THEIRS });
  fs.writeFileSync(lockFile, JSON.stringify({ pid: 101, wanted: THEIRS, skipped: true, found: ['search'] }));
  assert.deepStrictEqual(readLock(lockFile), { pid: 101, wanted: THEIRS, skipped: true });
  d = { chosen: {}, written: { activityBar: THEIRS } };
  seen = await atStart(d, withBar, { lockFile, current: ['search'], live: [101] });
  assert.deepStrictEqual(d.chosen, { activityBar: ['search'] });
  assert.deepStrictEqual([seen.spawned, seen.killed], [[], []]);
  assert.strictEqual(fs.existsSync(lockFile), false);
  // ... while one that gave up for another reason (no mark) keeps the baseline, as above: no choice
  writeLock(lockFile, { pid: 102, wanted: THEIRS });
  d = { chosen: {}, written: { activityBar: THEIRS } };
  seen = await atStart(d, withBar, { lockFile, current: ['search'], pid: 103 });
  assert.deepStrictEqual(d.chosen, {});
  assert.deepStrictEqual(seen.spawned, [THEIRS]);

  // a helper that could not be spawned: written stays the bar as it is, no lock
  d = { chosen: {}, written: { activityBar: BAR } };
  lockFile = path.join(dir, 'nospawn', 'activity-bar.lock');
  await activityBarAtStart(d, withBar, { read: async () => BAR, spawn: () => null, persist: () => {}, lockFile, alive: () => false, kill: () => {} });
  assert.deepStrictEqual(d.written.activityBar, BAR);
  assert.strictEqual(fs.existsSync(lockFile), false);
  await activityBarAtStart(d, withBar, { read: async () => BAR, spawn: () => { throw new Error('no'); }, persist: () => {}, lockFile, alive: () => false, kill: () => {} });
  assert.deepStrictEqual(d.written.activityBar, BAR);

  // an unreadable lock reads as none
  fs.mkdirSync(path.dirname(lockFile), { recursive: true });
  fs.writeFileSync(lockFile, '{nope');
  assert.strictEqual(readLock(lockFile), null);
  assert.strictEqual(readLock(path.join(dir, 'no-lock')), null);

  console.log('companyChoices tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
