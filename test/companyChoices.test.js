'use strict';
// What the person changed against what the company file says (src/companyChoices.js).
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { TRACKED, SETTINGS, INSTALL_ID_KEY, companyValue, companyField, installOf, sharedFiles, allRecords, fromRecords, choicesNow, settingNow,
  readChoices, writeChoices, changeChoices, noteChange, applyCompany, readLock, writeLock, activityBarAtStart, helperAlive, stopSharedHelper, defaultFor } = require('../src/companyChoices');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-choices-'));
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
const memento = (init = {}) => { const m = new Map(Object.entries(init)); return { get: (k) => m.get(k), update: async (k, v) => { m.set(k, v); }, map: m }; };

const company = {
  parts: { agents: true, email: true, jira: true, pullRequests: true, repos: false, teams: true },
  statusBar: false, newTabs: { claude: true, codex: false }, stepsOff: ['a', 'b'],
  trimTranscripts: { enabled: true, days: 14, megabytes: 50 },
  teams: { rooms: 'Room-' },
  keepSignIns: true,
};
const empty = () => ({ chosen: {}, written: {} });
// a record; one of an install names the User folder of its VS Code, the one all shared before names none
const rec = (chosen, written = {}, userDir) => ({ ...(userDir ? { userDir } : {}), chosen, written });
const REPOS = 'agenticWorks.repos.enabled';
// applyCompany on a record given as it is, and as it leaves it (the extension's is a file's: changeChoices)
const apply = async (data, c, by) => { await applyCompany((change) => change(data), c, by); return data; };

(async () => {
  // the tracked keys and their company values
  assert.deepStrictEqual(Object.keys(TRACKED).sort(), ['activityBar',
    'agenticWorks.agents.claudeTabButton', 'agenticWorks.agents.codexTabButton', 'agenticWorks.agents.enabled',
    'agenticWorks.email.enabled', 'agenticWorks.getStarted.stepsOff', 'agenticWorks.jira.enabled', 'agenticWorks.keepSignIns',
    'agenticWorks.pullRequests.enabled', REPOS, 'agenticWorks.teams.enabled',
    'agents.trimTranscripts.days', 'agents.trimTranscripts.enabled', 'agents.trimTranscripts.megabytes', 'teams.calendar.rooms', 'workbench.statusBar.visible']);
  assert.strictEqual(companyValue(company, REPOS), false);
  assert.strictEqual(companyValue(company, 'workbench.statusBar.visible'), false);
  assert.strictEqual(companyValue(company, 'agenticWorks.agents.codexTabButton'), false);
  assert.deepStrictEqual(companyValue(company, 'agenticWorks.getStarted.stepsOff'), ['a', 'b']);
  assert.strictEqual(companyValue({ ...company, statusBar: null }, 'workbench.statusBar.visible'), undefined);
  assert.deepStrictEqual(companyValue({ ...company, stepsOff: [] }, 'agenticWorks.getStarted.stepsOff'), []);
  assert.strictEqual(companyValue({ ...company, stepsOff: null }, 'agenticWorks.getStarted.stepsOff'), undefined);
  assert.strictEqual(companyValue({}, REPOS), undefined);
  assert.strictEqual(companyValue(company, 'editor.fontSize'), undefined);
  // old transcripts trimmed (note 280): the switch and each limit on its own; a limit under its least is no value
  const trims = (trimTranscripts) => ['enabled', 'days', 'megabytes'].map((k) => companyValue({ trimTranscripts }, 'agents.trimTranscripts.' + k));
  assert.deepStrictEqual(trims({ enabled: false, days: 14, megabytes: 50 }), [false, 14, 50]);
  assert.deepStrictEqual(trims({ enabled: true, days: 7, megabytes: 5 }), [true, 7, 5]);
  assert.deepStrictEqual(trims({ enabled: 1, days: 6, megabytes: 4 }), [undefined, undefined, undefined]);
  assert.deepStrictEqual(trims({ days: '14', megabytes: null }), [undefined, undefined, undefined]);
  assert.deepStrictEqual(trims(undefined), [undefined, undefined, undefined]);

  // the company turns keeping sign-ins on (note 140)
  assert.strictEqual(companyValue({ keepSignIns: true }, 'agenticWorks.keepSignIns'), true);
  assert.strictEqual(companyValue({ keepSignIns: false }, 'agenticWorks.keepSignIns'), false);
  assert.strictEqual(companyValue({ keepSignIns: null }, 'agenticWorks.keepSignIns'), undefined);
  assert.deepStrictEqual(companyField('agenticWorks.keepSignIns'), ['keepSignIns']);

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
    const value = key.endsWith('stepsOff') ? ['codebase'] : key === 'activityBar' ? ['explorer', 'ai'] : /days|megabytes/.test(key) ? 30 : key.endsWith('rooms') ? 'Room-' : true;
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

  // ---- an install: one profile of one VS Code, or one browser. Its id, kept in its own state, names its record and lock
  {
    const context = (globalState, storage = '/h/code/User/globalStorage/acme.works') => ({ globalState, globalStorageUri: storage ? { fsPath: storage } : undefined });
    const state = memento();
    const a = installOf(context(state), { home: '/h' });
    assert.match(a.id, /^[0-9a-f]{16}$/);
    assert.deepStrictEqual(a, { id: a.id, choices: `/h/.config/agentic-works/own-choices/${a.id}.json`,
      lock: `/h/.config/agentic-works/own-choices/${a.id}.lock`, userDir: '/h/code/User' });
    assert.strictEqual(state.map.get(INSTALL_ID_KEY), a.id, 'kept in its state');
    assert.deepStrictEqual(installOf(context(state), { home: '/h' }), a, 'and the same from then on');
    // another profile of that VS Code: the same folder, a state of its own, so another install
    const b = installOf(context(memento()), { home: '/h' });
    assert.notStrictEqual(b.id, a.id);
    assert.strictEqual(b.userDir, a.userDir);
    // file names are made of it: one that isn't an id is replaced
    for (const bad of ['../../x', '', 7, '0123456789ABCDEF', '0123456789abcdef0']) {
      const s = memento({ [INSTALL_ID_KEY]: bad });
      const { id } = installOf(context(s), { home: '/h' });
      assert.match(id, /^[0-9a-f]{16}$/, String(bad));
      assert.strictEqual(s.map.get(INSTALL_ID_KEY), id);
    }
    // no storage folder: no VS Code folder to look in
    assert.strictEqual(installOf(context(state, null), { home: '/h' }).userDir, null);
    // a state that can't be written: an id for this start, and the log says so
    const said = [];
    const failing = { get: () => undefined, update: async () => { throw new Error('disk full'); } };
    assert.match(installOf(context(failing), { home: '/h', log: (l) => said.push(l) }).id, /^[0-9a-f]{16}$/);
    await new Promise((r) => setImmediate(r));
    assert.ok(said.length === 1 && said[0].includes('disk full'), said.join('\n'));
  }

  // the file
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
  // ... with the User folder it names, if it does
  writeChoices(f, rec({ [REPOS]: true }, {}, '/a/User'));
  assert.deepStrictEqual(readChoices(f), rec({ [REPOS]: true }, {}, '/a/User'));
  fs.writeFileSync(f, JSON.stringify(rec({ [REPOS]: true }, {}, ['/a/User'])));
  assert.deepStrictEqual(readChoices(f), rec({ [REPOS]: true }));

  // ---- a setting as VS Code has it: the person's own value, else its default; and what counts as no change
  {
    const config = (info) => ({ inspect: () => info });
    assert.deepStrictEqual(settingNow(config({ defaultValue: true, globalValue: false }), REPOS), { value: false, set: true, byDefault: true });
    assert.deepStrictEqual(settingNow(config({ defaultValue: true }), REPOS), { value: true, set: false, byDefault: true }, 'none set: the default holds');
    assert.deepStrictEqual(settingNow(config({ defaultValue: true, globalValue: true }), 'workbench.statusBar.visible'), { value: true, set: true, byDefault: false });
  }

  // ---- every record of a home, the one changed last first: each install's, and the one all shared (1.1.51 to 1.1.54)
  assert.deepStrictEqual(sharedFiles({ home: '/h' }), { choices: '/h/.config/agentic-works/own-choices.json', lock: '/h/.config/agentic-works/activity-bar.lock' });
  {
    const home = path.join(dir, 'records');
    const at = (seconds, file, ...record) => { writeChoices(file, rec(...record)); fs.utimesSync(file, seconds, seconds); };
    const own = (id) => installOf({ globalState: memento({ [INSTALL_ID_KEY]: id }) }, { home });
    const found = () => allRecords({ home }).map(({ chosen, written }) => [chosen, written]).filter(([c, w]) => Object.keys(c).length + Object.keys(w).length);
    assert.deepStrictEqual(found(), [], 'none yet');
    at(200, sharedFiles({ home }).choices, { a: 2 });
    assert.deepStrictEqual(found(), [[{ a: 2 }, {}]], 'the shared one alone');
    at(100, own('0000000000000001').choices, { a: 1 });
    at(300, own('0000000000000002').choices, { a: 3 }, { b: 3 }, '/a/User');
    writeLock(own('0000000000000002').lock, { pid: 7, wanted: ['ai'] });
    fs.writeFileSync(path.join(path.dirname(own('0000000000000002').choices), 'notes.json'), JSON.stringify({ chosen: { a: 4 } }));
    assert.deepStrictEqual(found(), [[{ a: 3 }, { b: 3 }], [{ a: 2 }, {}], [{ a: 1 }, {}]]);
    assert.deepStrictEqual(allRecords({ home }).map((r) => r.userDir), ['/a/User', undefined, undefined], 'neither the lock nor another file');
  }

  // ---- whose a value is that isn't the company's. Installs can share their settings (every browser on one code-server, a
  // profile that uses the default one's), or start from a copy of another's, and a change is recorded only by those open
  // as it is made: at each start the home's records say, the one changed last first
  const TEAMS = 'agenticWorks.teams.enabled', JIRA = 'agenticWorks.jira.enabled', STEPS = 'agenticWorks.getStarted.stepsOff';
  // the settings as they are: at their default, on, but those given, which are set
  const here = (values = {}) => (key) => ({ value: key in values ? values[key] : key === STEPS ? [] : true, set: key in values, byDefault: key === STEPS ? [] : true });
  {
    const from = (data, c, values, ...records) => fromRecords(data, c, here(values), () => records, '/a/User');
    const on = { parts: { teams: true, jira: true } };
    const off = rec({ [TEAMS]: false, [JIRA]: false });
    // off here, where the company says on: the person's, who turned it off in another install
    assert.deepStrictEqual(from(empty(), on, { [TEAMS]: false }, rec({}), off), rec({ [TEAMS]: false }));
    assert.deepStrictEqual(from(empty(), {}, { [TEAMS]: false }, off), rec({ [TEAMS]: false }), 'with no company value too');
    // ... on here: the other's change, none of this one's; nor is a value no record knows the person's
    assert.deepStrictEqual(from(empty(), on, {}, off), empty());
    assert.deepStrictEqual(from(empty(), on, { [TEAMS]: false }, rec({ [JIRA]: false })), empty());
    assert.deepStrictEqual(from(empty(), on, { [TEAMS]: false }), empty());
    // the company's by now, or with none the default: followed
    assert.deepStrictEqual(from(empty(), { parts: { teams: false } }, { [TEAMS]: false }, off), empty());
    assert.deepStrictEqual(from(empty(), {}, {}, rec({ [TEAMS]: true })), empty());
    // ... while one that is only the default, where the company says otherwise, is as much the person's
    assert.deepStrictEqual(from(empty(), { parts: { teams: false } }, {}, rec({ [TEAMS]: true })), rec({ [TEAMS]: true }));
    // Agentic Works wrote it since, here or in another install: its own, which the company's newer value replaces. Chosen
    // since it was written: the person's
    const wrote = rec({}, { [TEAMS]: false });
    assert.deepStrictEqual(from(rec({}, { [TEAMS]: false }), on, { [TEAMS]: false }, wrote, off), wrote);
    assert.deepStrictEqual(from(empty(), on, { [TEAMS]: false }, wrote, off), empty());
    assert.deepStrictEqual(from(rec({}, { [TEAMS]: false }), on, { [TEAMS]: false }, off, wrote), rec({ [TEAMS]: false }, { [TEAMS]: false }));
    // ... a record that says both had it chosen last
    assert.deepStrictEqual(from(empty(), on, { [TEAMS]: false }, rec({ [TEAMS]: false }, { [TEAMS]: false })), rec({ [TEAMS]: false }));
    // ... and one with another value for it says nothing of this one
    assert.deepStrictEqual(from(empty(), on, { [TEAMS]: false }, rec({ [TEAMS]: true }, { [TEAMS]: true }), off), rec({ [TEAMS]: false }));
    // ... nor does an older one bring back a change that the company has taken since: from then on the company is followed
    const teamsOff = { parts: { teams: false } };
    for (const taken of [await apply(rec({ [TEAMS]: false }), teamsOff, { current: () => false, update: async () => {} }),
      noteChange(rec({ [TEAMS]: false }), TEAMS, false, teamsOff, true)]) {
      assert.deepStrictEqual(taken.chosen, {});
      assert.deepStrictEqual(from(structuredClone(taken), on, { [TEAMS]: false }, taken, off).chosen, {});
    }
    // An install's record is of its own VS Code's settings, by the User folder it names; the one all shared names none, and
    // may be of these too. Another VS Code's says nothing of a setting that is at its default here: the person turned Teams
    // on there against the company, and never touched it here
    const [HERE, THERE] = ['/a/User', '/b/User'];
    const teamsOn = { [TEAMS]: true };
    for (const [userDir, theirs] of [[THERE, empty()], [HERE, rec(teamsOn)], [undefined, rec(teamsOn)]]) {
      assert.deepStrictEqual(from(empty(), teamsOff, {}, rec(teamsOn, {}, userDir)), theirs, userDir);
      // ... nor does the later one decide: the first that may be of these settings does
      assert.deepStrictEqual(from(empty(), teamsOff, {}, rec({}, teamsOn, THERE), rec(teamsOn, {}, userDir)), theirs, `${userDir}, earlier`);
    }
    // ... set here, it may have come with a copy of the other's settings, so the other's record counts; but one of these
    // settings goes before it, however much later the other's was changed
    const teamsSetOff = { [TEAMS]: false };
    assert.deepStrictEqual(from(empty(), on, teamsSetOff, rec(teamsSetOff, {}, THERE)), rec(teamsSetOff));
    assert.deepStrictEqual(from(empty(), on, teamsSetOff, rec({}, teamsSetOff, THERE), rec(teamsSetOff, {}, THERE)), empty(), 'the later of two others');
    for (const userDir of [HERE, undefined]) {
      assert.deepStrictEqual(from(empty(), on, teamsSetOff, rec({}, teamsSetOff, THERE), rec(teamsSetOff, {}, userDir)), rec(teamsSetOff), userDir);
      assert.deepStrictEqual(from(empty(), on, teamsSetOff, rec(teamsSetOff, {}, THERE), rec({}, teamsSetOff, userDir)), empty(), userDir);
    }
    // a list, by value; one changed again in another install since it was chosen here is as it is now: the person's, or, back
    // to what the company said by then, no choice, and the company is followed again
    assert.deepStrictEqual(from(empty(), { stepsOff: ['a'] }, { [STEPS]: ['tools'] }, rec({ [STEPS]: ['tools'] })), rec({ [STEPS]: ['tools'] }));
    const mine = rec({ [STEPS]: ['tools'] });
    const emailNow = { [STEPS]: ['email'] };
    assert.deepStrictEqual(from(structuredClone(mine), {}, emailNow, rec(emailNow), mine), rec(emailNow));
    assert.deepStrictEqual(from(structuredClone(mine), { stepsOff: ['a'] }, emailNow, rec({}, emailNow, HERE), mine), empty());
    // ... but no choice goes for one that no record knows, or only another VS Code's does, or that isn't set here: a
    // settings file broken for the moment reads as the defaults
    assert.deepStrictEqual(from(structuredClone(mine), {}, emailNow, mine), mine);
    assert.deepStrictEqual(from(structuredClone(mine), {}, emailNow, rec({}, emailNow, THERE), mine), mine);
    assert.deepStrictEqual(from(structuredClone(mine), { stepsOff: ['a'] }, {}, rec({}, { [STEPS]: [] }, HERE), mine), mine);
    // each setting by itself
    assert.deepStrictEqual(from(empty(), on, { [TEAMS]: false, [JIRA]: false }, off), off);
    // one nobody tracks stays out, and so does the bar: that is one profile's, and no setting
    const others = { 'editor.fontSize': 20, activityBar: ['jira'] };
    assert.deepStrictEqual(from(empty(), on, others, rec(others)), empty());
    // the records are read only for a value that needs them: not for a choice recorded here already
    const unread = () => { throw new Error('read'); };
    assert.deepStrictEqual(fromRecords(empty(), on, here(), unread), empty());
    assert.deepStrictEqual(fromRecords(rec({ [TEAMS]: false }), on, here({ [TEAMS]: false }), unread), rec({ [TEAMS]: false }));
  }

  // ---- the person's changes as the settings have them by now (Publish): one may have been changed again with this install
  // closed, by hand or in another that shares its settings
  {
    const by = (chosen, c, values) => choicesNow(rec(chosen), c, here(values)).chosen;
    assert.deepStrictEqual(by({ [TEAMS]: false, [JIRA]: false, [STEPS]: ['tools'], activityBar: ['ai'] }, {}, { [JIRA]: false, [STEPS]: ['email'] }),
      { [JIRA]: false, [STEPS]: ['email'], activityBar: ['ai'] }, 'Teams is on again, other steps are left out, and the bar is no setting');
    assert.deepStrictEqual(by({ [TEAMS]: false }, { parts: { teams: true } }, {}), {}, 'back to the company\'s');
    assert.deepStrictEqual(by({}, {}, { [TEAMS]: false }), {}, 'one not recorded is not taken for a change');
  }

  // records a change the person makes
  let d = noteChange(empty(), REPOS, true, company, false);
  assert.deepStrictEqual(d.chosen, { [REPOS]: true });

  // a value Agentic Works wrote is not a choice, nor is it once the company's file says otherwise
  d = noteChange({ chosen: {}, written: { [REPOS]: false } }, REPOS, false, company, true);
  assert.deepStrictEqual(d.chosen, {});
  d = noteChange({ chosen: {}, written: { [REPOS]: true } }, REPOS, true, company, false);
  assert.deepStrictEqual(d, { chosen: {}, written: { [REPOS]: true } });

  // ... unless the person has made a choice since: Agentic Works writes nothing over one, so going back to that value is
  // theirs too, and the record doesn't go on saying the choice before it
  d = noteChange({ chosen: { 'agenticWorks.getStarted.stepsOff': ['a'] }, written: { 'agenticWorks.getStarted.stepsOff': ['b'] } },
    'agenticWorks.getStarted.stepsOff', ['b'], company, []);
  assert.deepStrictEqual(d.chosen, { 'agenticWorks.getStarted.stepsOff': ['b'] });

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
  d = await apply({ chosen: { [REPOS]: true }, written: {} }, now, { current, update: async (k, v) => { calls.push([k, v]); } });
  assert.deepStrictEqual(d.chosen, {});
  assert.ok(!calls.some(([k]) => k === REPOS));

  // keeps the person's choice over a newer company file
  calls.length = 0;
  d = await apply({ chosen: { [REPOS]: true }, written: {} }, company, { current, update: async (k, v) => { calls.push([k, v]); } });
  assert.deepStrictEqual(d.chosen, { [REPOS]: true });
  assert.ok(!calls.some(([k]) => k === REPOS), 'no update for a key the person chose');

  // writes the company's value where the person chose nothing; written is set before update runs
  calls.length = 0;
  const values = { [REPOS]: true, 'workbench.statusBar.visible': true, 'agenticWorks.agents.codexTabButton': false,
    'agenticWorks.agents.claudeTabButton': true, 'agenticWorks.agents.enabled': true, 'agenticWorks.email.enabled': true,
    'agents.trimTranscripts.enabled': true, 'agents.trimTranscripts.days': 14, 'agents.trimTranscripts.megabytes': 50, 'teams.calendar.rooms': 'Room-',
    'agenticWorks.jira.enabled': true, 'agenticWorks.pullRequests.enabled': true, 'agenticWorks.teams.enabled': true,
    'agenticWorks.getStarted.stepsOff': [], 'agenticWorks.keepSignIns': true };
  d = await apply(empty(), company, {
    current: (k) => values[k],
    update: async (k, v) => { calls.push([k, v]); } });
  assert.deepStrictEqual(calls.map(([k]) => k).sort(), [REPOS, 'agenticWorks.getStarted.stepsOff', 'workbench.statusBar.visible'].sort());
  assert.strictEqual(d.written[REPOS], false);
  assert.strictEqual(d.written['workbench.statusBar.visible'], false);
  assert.strictEqual(d.written['agenticWorks.agents.codexTabButton'], false, 'the company value already: as if written');

  // written is already set when update runs (the change event it fires must read as Agentic Works' own)
  const data = empty();
  let during;
  await apply(data, company, { current: () => true, update: async (k) => { if (k === REPOS) during = noteChange(data, k, false, company, true); } });
  assert.deepStrictEqual(during.chosen, {});

  // no company value, nothing written
  calls.length = 0;
  await apply(empty(), {}, { current: () => 1, update: async (k, v) => { calls.push(k); } });
  assert.deepStrictEqual(calls, []);

  // an update that fails does not stop the rest, and is not recorded as written
  const failing = await apply(empty(), company, { current: () => 'x', update: async (k) => { if (k === REPOS) throw new Error('no'); } });
  assert.strictEqual(failing.written[REPOS], undefined);
  assert.strictEqual(failing.written['workbench.statusBar.visible'], false);

  // a change back to the company's value, which Agentic Works also wrote, leaves no stale choice
  d = noteChange({ chosen: { [REPOS]: true }, written: { [REPOS]: false } }, REPOS, false, company, true);
  assert.deepStrictEqual(d.chosen, {});

  // no company file: the person's change is recorded; a company that comes later does not take it back
  d = noteChange(empty(), REPOS, false, {}, true);
  assert.deepStrictEqual(d.chosen, { [REPOS]: false });
  calls.length = 0;
  d = await apply(d, { parts: { repos: true } }, { current: () => false, update: async (k) => { calls.push(k); } });
  assert.ok(!calls.includes(REPOS));
  assert.deepStrictEqual(d.chosen, { [REPOS]: false });

  // a value is the person's (chosen) or isn't (written), and the record says which of the one the setting has, not of one it
  // had before. The company takes the person's change (they published it), and they go back to the value it had said until
  // then: their change again, which the next start keeps
  {
    const update = async (k) => { calls.push(k); };
    const [on, off] = [{ parts: { repos: true } }, { parts: { repos: false } }];
    calls.length = 0;
    const r = await apply(empty(), on, { current: () => false, update });
    assert.deepStrictEqual([r, calls], [rec({}, { [REPOS]: true }), [REPOS]]);
    noteChange(r, REPOS, false, on, true);
    assert.deepStrictEqual(r.chosen, { [REPOS]: false });
    await apply(r, off, { current: () => false, update });
    assert.deepStrictEqual([r.chosen, calls], [{}, [REPOS]], 'the company\'s now, with nothing to write');
    noteChange(r, REPOS, true, off, true);
    assert.deepStrictEqual(r.chosen, { [REPOS]: true });
    // ... or the company says nothing of it by then: on, its default, and off again
    const s = rec({}, { [REPOS]: false });
    noteChange(s, REPOS, true, {}, true);
    assert.deepStrictEqual(s.chosen, {});
    noteChange(s, REPOS, false, {}, true);
    assert.deepStrictEqual(s.chosen, { [REPOS]: false });
    // ... or this window learns of the company's newer value as another writes it
    const t = rec({}, { [REPOS]: true });
    noteChange(t, REPOS, false, off, true);
    noteChange(t, REPOS, true, off, true);
    assert.deepStrictEqual(t.chosen, { [REPOS]: true });
  }

  // all of it is noted before the first write, whose change event reads the record: here the company took the person's Teams
  // off, with nothing to write. A write that fails is taken out again, and what was recorded meanwhile stays
  {
    const AGENTS = 'agenticWorks.agents.enabled', TEAMS = 'agenticWorks.teams.enabled';
    const off = { parts: { agents: false, teams: false } };
    const data = rec({ [TEAMS]: false }, { [AGENTS]: true, [TEAMS]: true });
    const seen = [];
    await apply(data, off, { current: (k) => k === AGENTS, update: async (k) => { seen.push([k, structuredClone(data)]); } });
    assert.deepStrictEqual(seen, [[AGENTS, rec({}, { [AGENTS]: false, [TEAMS]: false })]]);
    const install = { choices: path.join(dir, 'meanwhile', 'own-choices.json'), userDir: '/a/User' };
    writeChoices(install.choices, rec({}, { [AGENTS]: true }));
    await applyCompany((change) => changeChoices(install, change), off, { current: () => true,
      update: async () => { changeChoices(install, (d) => { d.chosen[REPOS] = false; }); throw new Error('the settings file is broken'); } });
    assert.deepStrictEqual(readChoices(install.choices), rec({ [REPOS]: false }, { [AGENTS]: true }, '/a/User'));
    // it names the User folder of the install that changed it last; an install without one names none
    changeChoices({ ...install, userDir: '/b/User' }, (d) => { d.chosen = {}; });
    assert.deepStrictEqual(readChoices(install.choices), rec({}, { [AGENTS]: true }, '/b/User'));
    changeChoices({ ...install, userDir: null }, (d) => { d.written = {}; });
    assert.deepStrictEqual(readChoices(install.choices), empty());
  }

  // an empty stepsOff is a company value: it clears what is there
  calls.length = 0;
  await apply(empty(), { stepsOff: [] }, { current: () => ['tools'], update: async (k, v) => { calls.push([k, v]); } });
  assert.deepStrictEqual(calls, [['agenticWorks.getStarted.stepsOff', []]]);

  // two windows sharing one file: B's change event for A's company write is not a choice
  const shared = { choices: path.join(dir, 'shared', 'own-choices.json'), userDir: '/a/User' };
  const seenByB = [];
  await applyCompany((change) => changeChoices(shared, change), company, {
    current: () => 'other',
    update: async (k, v) => { changeChoices(shared, (winB) => { noteChange(winB, k, v, company, true); seenByB.push([k, winB.chosen]); }); } });
  assert.deepStrictEqual(seenByB, SETTINGS.map((k) => [k, {}]));
  assert.strictEqual(readChoices(shared.choices).written[REPOS], false);

  // applyCompany leaves the activity bar alone: it is no setting, and is written by a helper from the next start
  calls.length = 0;
  await apply(empty(), { ...company, activityBar: ['explorer'] }, { current: () => 'x', update: async (k) => { calls.push(k); } });
  assert.ok(!calls.includes('activityBar'));

  // ---- the activity bar at start (activityBarAtStart): read, the person's change noted, the company's bar handed to
  // a helper that writes it once VS Code has exited
  const BAR = ['explorer', 'search', 'ai'];
  const THEIRS = ['explorer', 'ai', 'jira'];
  const withBar = { ...company, activityBar: THEIRS };
  let lockN = 0;
  // a run with fakes: `live` the pids taken as running helpers, `pid` what a helper started gets, or a function in place of
  // the start; returns what was spawned and killed, and how often the record was opened
  async function atStart(data, c, { current = BAR, live = [], pid = 4242, lockFile } = {}) {
    const lock = lockFile || path.join(dir, `bar-${lockN++}`, 'activity-bar.lock');
    const seen = { spawned: [], expected: [], killed: [], opened: 0, lock };
    await activityBarAtStart((change) => { seen.opened++; change(data); }, c, {
      read: async () => current,
      spawn: (wanted, expect) => { seen.spawned.push(wanted); seen.expected.push(expect); return typeof pid === 'function' ? pid() : pid; },
      lockFile: lock,
      alive: async (p, file) => { assert.strictEqual(file, lock); return live.includes(p); },   // may be async (ps, on macOS)
      kill: (p) => { seen.killed.push(p); },
    });
    return seen;
  }

  // nothing read (no python3, no database): nothing at all
  d = empty();
  let seen = await atStart(d, withBar, { current: null });
  assert.deepStrictEqual(d, empty());
  assert.deepStrictEqual([seen.spawned, seen.opened], [[], 0]);

  // the first read is the baseline, not a choice; no company bar: nothing spawned
  d = empty();
  seen = await atStart(d, company);
  assert.deepStrictEqual(d, { chosen: {}, written: { activityBar: BAR } });
  assert.deepStrictEqual([seen.spawned, seen.opened], [[], 1]);

  // the first read and a company bar: the helper is spawned with it, the lock (0600) holds its pid, its list and the bar
  // it expects, and written is the company's bar
  d = empty();
  seen = await atStart(d, withBar);
  assert.deepStrictEqual(seen.spawned, [THEIRS]);
  assert.deepStrictEqual(seen.expected, [BAR], 'the helper expects the bar as read now');
  assert.deepStrictEqual(d, { chosen: {}, written: { activityBar: THEIRS } });
  assert.deepStrictEqual(readLock(seen.lock), { pid: 4242, wanted: THEIRS, expect: BAR });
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
  // ... and once they go back to the bar Agentic Works wrote before, it is theirs
  seen = await atStart(d, withBar, { current: BAR });
  assert.deepStrictEqual([seen.spawned, d.chosen], [[], { activityBar: BAR }]);

  // a bar already the company's: nothing spawned
  d = { chosen: {}, written: { activityBar: THEIRS } };
  seen = await atStart(d, withBar, { current: THEIRS });
  assert.deepStrictEqual([seen.spawned, d.chosen], [[], {}]);
  // ... and the company's next one takes its place: the bar as it is was no choice of the person's
  const NEXT = ['ai', 'jira'];
  seen = await atStart(d, { ...company, activityBar: NEXT }, { current: THEIRS });
  assert.deepStrictEqual([seen.spawned, d], [[NEXT], { chosen: {}, written: { activityBar: NEXT } }]);

  // no company file: a change is still the person's, and a company bar that comes later doesn't take it back
  d = { chosen: {}, written: { activityBar: BAR } };
  await atStart(d, {}, { current: ['explorer'] });
  assert.deepStrictEqual(d.chosen, { activityBar: ['explorer'] });
  seen = await atStart(d, withBar, { current: ['explorer'] });
  assert.deepStrictEqual(seen.spawned, []);

  // a helper already waiting with the same bar: none spawned, and the bar not yet written is not the person's change
  let lockFile = path.join(dir, 'waiting', 'activity-bar.lock');
  writeLock(lockFile, { pid: 77, wanted: THEIRS, expect: BAR });
  d = { chosen: {}, written: { activityBar: THEIRS } };
  seen = await atStart(d, withBar, { live: [77], lockFile });
  assert.deepStrictEqual([seen.spawned, seen.killed, d], [[], [], { chosen: {}, written: { activityBar: THEIRS } }]);
  assert.deepStrictEqual(readLock(lockFile), { pid: 77, wanted: THEIRS, expect: BAR });
  // ... which that helper has written by the time the company has its next one: no choice of the person's either
  const after = structuredClone(d);
  seen = await atStart(after, { ...company, activityBar: ['jira'] }, { current: THEIRS });
  assert.deepStrictEqual([seen.spawned, after.chosen], [[['jira']], {}]);

  // ... or the person has the company's bar by hand before VS Code quits: that helper isn't needed any more
  const byHand = path.join(dir, 'by-hand', 'activity-bar.lock');
  writeLock(byHand, { pid: 77, wanted: THEIRS, expect: BAR });
  seen = await atStart(structuredClone(d), withBar, { live: [77], lockFile: byHand, current: THEIRS });
  assert.deepStrictEqual([seen.spawned, seen.killed, fs.existsSync(byHand)], [[], [77], false]);

  // ... with another bar (a newer company file): that helper is stopped, a new one spawned
  const NEWER = ['ai', 'explorer'];
  seen = await atStart(d, { ...company, activityBar: NEWER }, { live: [77], lockFile, pid: 88 });
  assert.deepStrictEqual([seen.spawned, seen.killed, d.chosen], [[NEWER], [77], {}]);
  assert.deepStrictEqual(readLock(lockFile), { pid: 88, wanted: NEWER, expect: BAR });
  assert.deepStrictEqual(d.written.activityBar, NEWER);

  // ... and a company file back to the bar as it is: the waiting helper is stopped, its lock removed
  seen = await atStart(d, { ...company, activityBar: BAR }, { live: [88], lockFile });
  assert.deepStrictEqual([seen.spawned, seen.killed, d.chosen], [[], [88], {}]);
  assert.strictEqual(fs.existsSync(lockFile), false);
  assert.deepStrictEqual(d.written.activityBar, BAR);

  // a helper that is gone without writing (VS Code still on the old bar): not the person's change; spawned again
  lockFile = path.join(dir, 'gone', 'activity-bar.lock');
  writeLock(lockFile, { pid: 99, wanted: THEIRS, expect: BAR });
  d = { chosen: {}, written: { activityBar: THEIRS } };
  seen = await atStart(d, withBar, { lockFile, pid: 100 });
  assert.deepStrictEqual([seen.spawned, seen.killed, d.chosen], [[THEIRS], [], {}]);
  assert.deepStrictEqual(readLock(lockFile), { pid: 100, wanted: THEIRS, expect: BAR });
  // ... and with no company bar by now, the bar as it is is the baseline again
  seen = await atStart(d, company, { lockFile });
  assert.deepStrictEqual([seen.spawned, d], [[], { chosen: {}, written: { activityBar: BAR } }]);
  assert.strictEqual(fs.existsSync(lockFile), false);

  // a helper that is gone having written: its stale lock removed, nothing spawned
  writeLock(lockFile, { pid: 100, wanted: THEIRS, expect: BAR });
  d = { chosen: {}, written: { activityBar: THEIRS } };
  seen = await atStart(d, withBar, { lockFile, current: THEIRS });
  assert.deepStrictEqual([seen.spawned, seen.killed, d.chosen], [[], [], {}]);
  assert.strictEqual(fs.existsSync(lockFile), false);

  // the person changed the bar while a helper waited, and it is gone without writing (the computer shut down with VS Code
  // open, or a day went by): theirs, and nothing is spawned
  const CHANGED = ['explorer', 'ai'];
  writeLock(lockFile, { pid: 99, wanted: THEIRS, expect: BAR });
  d = { chosen: {}, written: { activityBar: THEIRS } };
  seen = await atStart(d, withBar, { lockFile, current: CHANGED });
  assert.deepStrictEqual([seen.spawned, seen.killed, d.chosen], [[], [], { activityBar: CHANGED }]);
  assert.strictEqual(fs.existsSync(lockFile), false);
  // ... or it waits still, at a window's reload, whatever bar the company asks for by now: it is stopped
  for (const activityBar of [THEIRS, NEWER, undefined]) {
    writeLock(lockFile, { pid: 77, wanted: THEIRS, expect: BAR });
    d = { chosen: {}, written: { activityBar: THEIRS } };
    seen = await atStart(d, { ...company, activityBar }, { lockFile, live: [77], current: CHANGED });
    assert.deepStrictEqual([seen.spawned, seen.killed, d.chosen], [[], [77], { activityBar: CHANGED }]);
    assert.strictEqual(fs.existsSync(lockFile), false);
  }

  // a helper that skipped its write, the person having changed the bar while it waited: the bar as it is now is theirs,
  // nothing spawned again, the lock removed
  lockFile = path.join(dir, 'skipped', 'activity-bar.lock');
  writeLock(lockFile, { pid: 101, wanted: THEIRS, expect: BAR });
  fs.writeFileSync(lockFile, JSON.stringify({ pid: 101, wanted: THEIRS, expect: BAR, skipped: true, found: ['search'] }));
  assert.deepStrictEqual(readLock(lockFile), { pid: 101, wanted: THEIRS, expect: BAR, skipped: true });
  d = { chosen: {}, written: { activityBar: THEIRS } };
  seen = await atStart(d, withBar, { lockFile, current: ['search'], live: [101] });
  assert.deepStrictEqual(d.chosen, { activityBar: ['search'] });
  assert.deepStrictEqual([seen.spawned, seen.killed], [[], []]);
  assert.strictEqual(fs.existsSync(lockFile), false);
  // ... and the bar put back since, by VS Code's next start: as it was before the helper came, still not the company's
  fs.writeFileSync(lockFile, JSON.stringify({ pid: 101, wanted: THEIRS, expect: BAR, skipped: true, found: ['search'] }));
  d = { chosen: {}, written: { activityBar: THEIRS } };
  seen = await atStart(d, withBar, { lockFile });
  assert.deepStrictEqual([seen.spawned, d.chosen], [[], { activityBar: BAR }]);

  // a helper that could not be spawned: written stays the bar as it is, no lock, nor that of the one stopped for it
  lockFile = path.join(dir, 'nospawn', 'activity-bar.lock');
  for (const pid of [() => null, () => undefined, () => { throw new Error('no'); }]) {
    for (const waiting of [false, true]) {
      if (waiting) writeLock(lockFile, { pid: 77, wanted: NEXT, expect: BAR });
      d = { chosen: {}, written: { activityBar: waiting ? NEXT : BAR } };
      seen = await atStart(d, withBar, { lockFile, live: [77], pid });
      assert.deepStrictEqual([seen.killed, d, fs.existsSync(lockFile)], [waiting ? [77] : [], { chosen: {}, written: { activityBar: BAR } }, false]);
    }
  }

  // an unreadable lock reads as none, and so does one whose pid is no process's (0 or less would name a group of them) or
  // whose bar is no list of names
  fs.mkdirSync(path.dirname(lockFile), { recursive: true });
  for (const text of ['{nope', 'null', '[]', '{"wanted":["ai"]}', '{"pid":0,"wanted":["ai"]}', '{"pid":-5,"wanted":["ai"]}', '{"pid":"7","wanted":["ai"]}', '{"pid":7}', '{"pid":7,"wanted":"ai"}']) {
    fs.writeFileSync(lockFile, text);
    assert.strictEqual(readLock(lockFile), null, text);
  }
  assert.strictEqual(readLock(path.join(dir, 'no-lock')), null);

  // ---- a helper of a version before, waiting for this VS Code to quit: it would write by the old reading, and with a
  // profile open, into the default profile's bar. Stopped, its lock removed; one waiting on another VS Code is left.
  // With real processes: a `sleep` for VS Code, and the helper itself
  if (process.platform !== 'win32' && !spawnSync('python3', ['--version']).error) {
    const home = path.join(dir, 'home');
    const { lock } = sharedFiles({ home });
    const vscode = spawn('sleep', ['30']);
    const helper = spawn('python3', ['-I', path.join(__dirname, '..', 'src', 'activity-bar.py'), 'apply', path.join(dir, 'none.vscdb'), '["ai"]',
      '--after-pid', String(vscode.pid), '--lock', lock], { stdio: 'ignore' });
    const ended = new Promise((resolve) => helper.on('exit', (code, signal) => resolve(signal)));
    try {
      for (let i = 0; i < 100 && !await helperAlive(helper.pid, lock); i++) await new Promise((r) => setTimeout(r, 20));
      assert.strictEqual(await helperAlive(helper.pid, lock), true);
      assert.strictEqual(await helperAlive(helper.pid, path.join(home, '0123456789abcdef.lock')), false, 'a helper, but not that lock\'s: its pid used again');
      assert.strictEqual(await helperAlive(vscode.pid, lock), false, 'running, but not the helper');
      writeLock(lock, { pid: helper.pid, wanted: ['ai'] });
      await stopSharedHelper({ home, mainPid: process.pid });
      assert.strictEqual(await helperAlive(helper.pid, lock), true, 'another VS Code\'s: left');
      assert.ok(fs.existsSync(lock));
      await stopSharedHelper({ home, mainPid: vscode.pid });
      assert.strictEqual(await ended, 'SIGTERM');
      assert.strictEqual(fs.existsSync(lock), false);
      assert.strictEqual(await helperAlive(helper.pid, lock), false);
    } finally {
      helper.kill();
      vscode.kill();
    }
    // its pid another program's by now, one that names the lock and this VS Code too, or no lock at all: nothing is stopped
    const other = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)', '--', '--after-pid', String(process.pid), '--lock', lock]);
    try {
      assert.strictEqual(await helperAlive(other.pid, lock), false);
      writeLock(lock, { pid: other.pid, wanted: ['ai'] });
      const stopped = [];
      await stopSharedHelper({ home, mainPid: process.pid, kill: (p) => stopped.push(p) });
      await stopSharedHelper({ home: path.join(dir, 'no-home'), mainPid: process.pid, kill: (p) => stopped.push(p) });
      assert.deepStrictEqual(stopped, []);
    } finally {
      other.kill();
    }
  }
  // as `ps` prints it, its arguments apart by spaces (macOS): the pid whole, not one that begins with it
  {
    const home = path.join(dir, 'home-ps');
    const { lock } = sharedFiles({ home });
    const command = async () => 'python3 -I /x/src/activity-bar.py apply /x/state.vscdb ["ai"] --after-pid 4321 --lock /x/activity-bar.lock';
    const stopped = [];
    for (const mainPid of [432, 43210, 4321]) {
      writeLock(lock, { pid: 77, wanted: ['ai'] });
      await stopSharedHelper({ home, mainPid, command, kill: (p) => stopped.push([p, mainPid]) });
    }
    assert.deepStrictEqual(stopped, [[77, 4321]]);
  }

  // The installer reads these records too: a status bar the person turned back on is out of settings.json, and one that
  // was never written looks the same (note 810, Put back to VS Code's default). Its helper run on a record as it is
  // written here: the choice counts for this VS Code's settings, and for no other's
  if (process.platform !== 'win32' && !spawnSync('python3', ['--version']).error) {
    const home = path.join(dir, 'home-installer'), BAR = 'workbench.statusBar.visible';
    const afterInstaller = (user) => {
      fs.mkdirSync(user, { recursive: true });
      fs.writeFileSync(path.join(user, 'settings.json'), '{"editor.fontSize": 15}');
      const r = spawnSync('python3', ['-I', path.join(__dirname, '..', 'installer', 'agentic-works-install-helper'), 'vscode-settings'],
        { encoding: 'utf8', env: { ...process.env, HOME: home, AGENTIC_WORKS_VSCODE_USER_DIR: user } });
      assert.strictEqual(r.status, 0, r.stderr);
      return JSON.parse(fs.readFileSync(path.join(user, 'settings.json'), 'utf8'))[BAR];
    };
    const [mine, other] = ['mine', 'other'].map((n) => path.join(home, n, 'User'));
    const install = installOf({ globalState: memento(), globalStorageUri: { fsPath: path.join(mine, 'globalStorage', 'agenticworks.agentic-works') } }, { home });
    changeChoices(install, (data) => noteChange(data, BAR, true, {}, defaultFor(BAR, true)));
    assert.strictEqual(afterInstaller(mine), undefined, 'left on, as the person turned it');
    assert.strictEqual(afterInstaller(other), false);
  }

  console.log('companyChoices tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
