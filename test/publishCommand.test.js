'use strict';
// Publish Company File's window side (src/publishCommand.js; note 822): what it asks and in what order, and whose changes
// it offers, driven with a fake window whose answers each test gives. What it writes is read back as an install reads it.
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const top = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-publish-command-'));
process.on('exit', () => fs.rmSync(top, { recursive: true, force: true }));
process.exitCode = 1;   // until every test has passed
delete process.env.AGENTIC_WORKS_COMPANY_FILE;

const { readCompany } = require('../src/company');
const { unpack } = require('../src/companyArchive');
const { installOf, sharedFiles, writeChoices, INSTALL_ID_KEY } = require('../src/companyChoices');
const { findSecrets } = require('../parts/agents/src/secretCheck');
const { publishCompany, TARGET_KEY } = require('../src/publishCommand');
const { userFolder, state, PINNED, OWN_STATE } = require('./userFolder');

let n = 0;
const tmp = () => { const d = path.join(top, String(n++)); fs.mkdirSync(d); return d; };
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
const svg = (id) => `<svg xmlns="http://www.w3.org/2000/svg" id="${id}"/>`;
const NAME = "The company's name, as people see it";
const ICON = 'Publish Company File: company icon';
const DARK = 'Publish Company File: company icon for dark themes';
const CHANGES = 'Publish Company File: your changes';
const ID = '0123456789abcdef';   // this install's
const TEAMS = 'agenticWorks.teams.enabled', JIRA = 'agenticWorks.jira.enabled', REPOS = 'agenticWorks.repos.enabled';
const STEPS = 'agenticWorks.getStarted.stepsOff';

// A person's machine and window. `chosen`: the changes this install recorded; `now`: the settings as they are, as
// recorded unless given; `shared`: the changes in the record every VS Code of a home had together before; `user`: VS
// Code's User folder, with none no activity bar to read. `answers`: what they do at each question, by its title (the
// name's by its prompt): a label picked, the changes unticked, a path chosen, a text typed, or undefined for Escape.
// `asked` lists the questions in the order they came, `detail` is the preview's text.
function setup({ company, chosen = {}, now = chosen, shared, user } = {}) {
  const home = tmp();
  const dir = path.join(home, '.config', 'agentic-works');
  if (company) put(path.join(dir, 'company.json'), JSON.stringify(company));
  const target = path.join(home, 'out.agenticworks');
  const s = { home, dir, target, asked: [], errors: [], infos: [], picks: {}, opens: [], state: new Map([[INSTALL_ID_KEY, ID]]) };
  s.answers = { continue: 'Continue', [CHANGES]: [], [NAME]: 'Acme', [ICON]: 'No icon', save: target };
  const context = { globalState: { get: (k) => s.state.get(k), update: async (k, v) => { s.state.set(k, v); } },
    globalStorageUri: user && { fsPath: path.join(user, 'globalStorage', OWN_STATE) } };
  writeChoices(installOf(context, { home }).choices, { chosen, written: {} });
  if (shared) writeChoices(sharedFiles({ home }).choices, { chosen: shared, written: {} });
  // a part is on, no step left out, and sign-ins not kept, by default
  const getConfiguration = () => ({ inspect: (key) => ({ defaultValue: key === STEPS ? [] : key !== 'agenticWorks.keepSignIns', globalValue: now[key] }) });
  const uri = (p) => (p === undefined ? undefined : { fsPath: p });
  const window = {
    showInformationMessage: async (m, opts) => {
      if (opts && opts.modal) { s.asked.push('preview'); s.detail = opts.detail; return s.answers.continue; }
      s.infos.push(m);
      return undefined;
    },
    showErrorMessage: (m) => { s.errors.push(m); },
    showInputBox: async (o) => { s.asked.push(o.prompt); return s.answers[o.prompt]; },
    showQuickPick: async (items, o) => {
      s.asked.push(o.title);
      s.picks[o.title] = { items, opts: o };
      const answer = s.answers[o.title];
      if (answer === undefined) return undefined;
      if (o.canPickMany) return items.filter((i) => i.picked && !answer.includes(i.label));
      const item = items.find((i) => i.label === answer);
      assert.ok(item, `${o.title} offers ${answer}`);
      return item;
    },
    showOpenDialog: async (o) => {
      s.asked.push(`open: ${o.title}`);
      s.opens.push(o);
      const p = s.answers[`open: ${o.title}`];
      return p === undefined ? undefined : [uri(p)];
    },
    showSaveDialog: async () => { s.asked.push('save'); return uri(s.answers.save); },
  };
  s.run = () => publishCompany({ vscode: { window, workspace: { getConfiguration }, Uri: { file: uri } }, context, home, findSecrets });
  // the changes offered, each with whether it was ticked; null when the list never came
  s.offered = () => (s.picks[CHANGES] ? s.picks[CHANGES].items.map((i) => [i.label, i.picked]) : null);
  // the file written, as an install reads it: { json, company, notes, dir }
  s.published = () => {
    const out = tmp();
    const r = unpack(fs.readFileSync(target), out);
    assert.ok(r.ok, r.error);
    const file = path.join(out, 'company.json');
    const read = readCompany(file, { home });
    assert.ok(read.ok, read.error);
    return { dir: out, json: JSON.parse(fs.readFileSync(file, 'utf8')), company: read.company, files: fs.readdirSync(out).sort() };
  };
  return s;
}

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('with no company file it asks the name, then the icon, light and dark, and both go in', async () => {
  const s = setup();
  const light = put(path.join(s.home, 'art', 'Logo Black.svg'), svg('light'));
  const dark = put(path.join(s.home, 'art', 'Logo White.svg'), svg('dark'));
  Object.assign(s.answers, { [ICON]: 'Choose an SVG…', [`open: ${ICON}`]: light, [DARK]: 'Choose another SVG…', [`open: ${DARK}`]: dark });
  await s.run();
  assert.deepStrictEqual(s.errors, []);
  assert.deepStrictEqual(s.asked, ['preview', NAME, ICON, `open: ${ICON}`, DARK, `open: ${DARK}`, 'save']);
  for (const o of s.opens) assert.deepStrictEqual([o.filters, o.canSelectMany], [{ SVG: ['svg'] }, false]);
  const p = s.published();
  assert.strictEqual(p.json.name, 'Acme');
  const mark = { light: 'company-icon.svg', dark: 'company-icon-dark.svg' };
  assert.deepStrictEqual(p.json.icons, { claude: mark, ai: mark });
  assert.deepStrictEqual(p.files, ['company-icon-dark.svg', 'company-icon.svg', 'company.json']);
  for (const k of ['claude', 'ai']) {
    assert.strictEqual(fs.readFileSync(p.company.icons[k].light, 'utf8'), svg('light'));
    assert.strictEqual(fs.readFileSync(p.company.icons[k].dark, 'utf8'), svg('dark'));
  }
  assert.strictEqual(s.state.get(TARGET_KEY), s.target);
  assert.deepStrictEqual(s.infos, [`Published version 1 of the company file to ${s.target}.`]);
});

test('one file for both themes', async () => {
  const s = setup();
  const light = put(path.join(s.home, 'mark.svg'), svg('one'));
  Object.assign(s.answers, { [ICON]: 'Choose an SVG…', [`open: ${ICON}`]: light, [DARK]: 'Use the same file' });
  await s.run();
  const p = s.published();
  assert.deepStrictEqual(p.json.icons, { claude: 'company-icon.svg', ai: 'company-icon.svg' });
  assert.deepStrictEqual(p.files, ['company-icon.svg', 'company.json']);
  assert.strictEqual(p.company.icons.ai.dark, p.company.icons.ai.light);
});

test('No icon: the file is written with none', async () => {
  const s = setup();
  await s.run();
  assert.deepStrictEqual(s.asked, ['preview', NAME, ICON, 'save']);
  const p = s.published();
  assert.ok(!('icons' in p.json));
  assert.deepStrictEqual(p.files, ['company.json']);
});

test('old transcripts trimmed: each choice in plain words, and in the file (note 280)', async () => {
  const s = setup({ company: { name: 'Acme', trimTranscripts: { enabled: false } },
    chosen: { 'agents.trimTranscripts.enabled': true, 'agents.trimTranscripts.days': 14, 'agents.trimTranscripts.megabytes': 50 } });
  await s.run();
  assert.deepStrictEqual(s.picks[CHANGES].items.map((i) => i.label), ['Trim old transcripts: on', 'Trim old transcripts to: 14 days', 'Trim old transcripts over: 50 MB']);
  assert.deepStrictEqual(s.published().company.trimTranscripts, { enabled: true, days: 14, megabytes: 50 });
  const off = setup({ company: { name: 'Acme', trimTranscripts: { enabled: true } }, chosen: { 'agents.trimTranscripts.enabled': false } });
  await off.run();
  assert.deepStrictEqual(off.picks[CHANGES].items.map((i) => i.label), ['Trim old transcripts: off']);
  assert.deepStrictEqual(off.published().json.trimTranscripts, { enabled: false });
});

test('keeping sign-ins in VS Code: in plain words, and in the file (note 140)', async () => {
  const s = setup({ company: { name: 'Acme' }, chosen: { 'agenticWorks.keepSignIns': true } });
  await s.run();
  assert.deepStrictEqual(s.picks[CHANGES].items.map((i) => i.label), ['Keep sign-ins in VS Code: on']);
  assert.strictEqual(s.published().json.keepSignIns, true);
  const off = setup({ company: { name: 'Acme', keepSignIns: true }, chosen: { 'agenticWorks.keepSignIns': false } });
  await off.run();
  assert.deepStrictEqual(off.picks[CHANGES].items.map((i) => i.label), ['Keep sign-ins in VS Code: off']);
  assert.strictEqual(off.published().json.keepSignIns, false);
});

test("how the meeting rooms' names start: in plain words, and in the file beside the rest of teams (note 313)", async () => {
  const s = setup({ company: { name: 'Acme', teams: { codeCommand: ['/bin/x'] } }, chosen: { 'teams.calendar.rooms': 'Room-' } });
  await s.run();
  assert.deepStrictEqual(s.picks[CHANGES].items.map((i) => i.label), ["Meeting rooms' names start with: Room-"]);
  assert.deepStrictEqual(s.published().json.teams, { codeCommand: ['/bin/x'], rooms: 'Room-' });
});

test('Escape at any question writes nothing, and asks nothing more', async () => {
  const chosen = { [JIRA]: false };
  const full = (s) => {
    const light = put(path.join(s.home, 'mark.svg'), svg('one'));
    Object.assign(s.answers, { [ICON]: 'Choose an SVG…', [`open: ${ICON}`]: light, [DARK]: 'Choose another SVG…', [`open: ${DARK}`]: light });
  };
  const order = ['preview', CHANGES, NAME, ICON, `open: ${ICON}`, DARK, `open: ${DARK}`, 'save'];
  for (const at of order) {
    const s = setup({ chosen });
    full(s);
    s.answers[at === 'preview' ? 'continue' : at] = undefined;
    await s.run();
    assert.deepStrictEqual(s.asked, order.slice(0, order.indexOf(at) + 1), at);
    assert.ok(!fs.existsSync(s.target), `${at}: nothing written`);
    assert.deepStrictEqual([s.errors, s.infos], [[], []], at);
  }
});

const acme = { name: 'Acme', version: 4, parts: { agents: true } };

test("the changes offered are this install's own, each ticked, and one unticked is left out", async () => {
  // Teams and Jira off in the record every VS Code of this home shared, and no change of this one's: neither offered nor
  // in the file (seen 2026-12-23: both would have been, ticked, though they were on)
  let s = setup({ company: acme, shared: { [TEAMS]: false, [JIRA]: false } });
  await s.run();
  assert.strictEqual(s.offered(), null, 'nothing to choose from');
  assert.match(s.detail, /You have no changes to add\.$/);
  const { json } = s.published();
  assert.deepStrictEqual([json.parts, json.version], [{ agents: true }, 5]);

  s = setup({ company: acme, shared: { [TEAMS]: false }, chosen: { [REPOS]: false, [JIRA]: false } });
  s.answers[CHANGES] = ['Jira: off'];
  await s.run();
  assert.deepStrictEqual(s.offered(), [['Repos: off', true], ['Jira: off', true]]);
  assert.deepStrictEqual(s.published().json.parts, { agents: true, repos: false });

  // with a company file, the activity bar is the person's recorded change to it
  s = setup({ company: { ...acme, activityBar: ['ai'] }, chosen: { activityBar: ['ai', 'jira'] } });
  await s.run();
  assert.deepStrictEqual(s.offered(), [['Activity bar: ai, jira', true]]);
  assert.deepStrictEqual(s.published().json.activityBar, ['ai', 'jira']);
});

test("a change goes in as the setting is now, and not at all once it is the company's again", async () => {
  // changed where this install didn't see it, by hand or in another browser on the same settings: Teams is on again
  let s = setup({ company: acme, chosen: { [TEAMS]: false, [REPOS]: false, [STEPS]: ['tools'] }, now: { [REPOS]: false, [STEPS]: ['tools', 'email'] } });
  await s.run();
  assert.deepStrictEqual(s.offered(), [['Repos: off', true], ['Get started steps left out: tools, email', true]]);
  const { json } = s.published();
  assert.deepStrictEqual([json.parts, json.stepsOff], [{ agents: true, repos: false }, ['tools', 'email']]);

  const off = { ...acme, parts: { teams: false } };
  s = setup({ company: off, chosen: { [TEAMS]: true }, now: { [TEAMS]: false } });
  await s.run();
  assert.strictEqual(s.offered(), null);
  // on is only the default, but not what the company says
  s = setup({ company: off, chosen: { [TEAMS]: true } });
  await s.run();
  assert.deepStrictEqual([s.offered(), s.published().json.parts], [[['Teams: on', true]], { teams: true }]);
});

test("with no company file, the activity bar is this profile's as it shows now, or said not to be carried", async () => {
  let s = setup({ chosen: { [REPOS]: false } });
  await s.run();
  assert.match(s.detail, /The activity bar is not carried: it could not be read\./);
  assert.deepStrictEqual(s.offered(), [['Repos: off', true]]);
  assert.strictEqual('activityBar' in s.published().json, false);

  if (spawnSync('python3', ['--version']).error) { console.log('skip the bar\'s read: python3 not installed'); return; }
  const bar = (...ids) => JSON.stringify(ids.map((id) => ({ id: `workbench.view.${id}`, pinned: true, visible: false })));
  const user = userFolder(path.join(tmp(), 'User'), {
    '': { [OWN_STATE]: state('ffffffffffffffff'), [PINNED]: bar('explorer', 'scm') },
    '5a51b756': { [OWN_STATE]: state(ID), [PINNED]: bar('extension.pigeon', 'extension.jay', 'search') },
  });
  s = setup({ user, shared: { [TEAMS]: false } });
  await s.run();
  assert.doesNotMatch(s.detail, /not carried/);
  assert.deepStrictEqual(s.offered(), [['Activity bar: email, jira, search', true]]);
  const { json } = s.published();
  assert.deepStrictEqual([json.name, json.activityBar, json.parts], ['Acme', ['email', 'jira', 'search'], undefined]);
});

test('a company file with a mark of its own is not asked for one; with none it is, and the rest of it stays', async () => {
  for (const icons of [{ claude: 'own.svg' }, { ai: 'own.svg' }, { claude: 'own.svg', ai: 'own.svg' }]) {
    const s = setup({ company: { name: 'Acme', version: 4, icons } });
    put(path.join(s.dir, 'own.svg'), svg('own'));
    await s.run();
    assert.deepStrictEqual(s.asked, ['preview', 'save'], JSON.stringify(icons));
    assert.deepStrictEqual(s.published().json.icons, icons);
  }
  // the names an icon gets are taken here by files the company file already carries: neither is written over
  const s = setup({ company: { name: 'Acme', version: 4, statusBar: true, icons: { codex: { light: 'Company-Icon.svg', dark: 'company-icon-2.svg' }, working: 'company-icon-dark.svg' } } });
  put(path.join(s.dir, 'Company-Icon.svg'), svg('codex'));   // the same file as company-icon.svg on macOS and Windows
  put(path.join(s.dir, 'company-icon-2.svg'), svg('codex dark'));
  put(path.join(s.dir, 'company-icon-dark.svg'), svg('working'));
  const light = put(path.join(s.home, 'l.svg'), svg('light')), dark = put(path.join(s.home, 'd.svg'), svg('dark'));
  Object.assign(s.answers, { [ICON]: 'Choose an SVG…', [`open: ${ICON}`]: light, [DARK]: 'Choose another SVG…', [`open: ${DARK}`]: dark });
  await s.run();
  assert.deepStrictEqual(s.errors, []);
  assert.deepStrictEqual(s.asked, ['preview', ICON, `open: ${ICON}`, DARK, `open: ${DARK}`, 'save'], 'no name asked');
  const p = s.published();
  assert.deepStrictEqual([p.json.version, p.json.statusBar], [5, true]);
  assert.strictEqual(new Set(p.files.map((f) => f.toLowerCase())).size, 6, p.files.join(' '));
  const read = (k, theme) => fs.readFileSync(p.company.icons[k][theme], 'utf8');
  assert.deepStrictEqual(['codex', 'working', 'ai', 'claude'].map((k) => [read(k, 'light'), read(k, 'dark')]),
    [[svg('codex'), svg('codex dark')], [svg('working'), svg('working')], [svg('light'), svg('dark')], [svg('light'), svg('dark')]]);
});

test("a file that isn't an SVG, can't be read or holds a key stops Publish, naming it", async () => {
  const key = ['sk', 'ant', 'api03', 'Ab3dE5gH7jK9mN1pQ3sT5vW7yZ9'.repeat(4)].join('-');
  const cases = [
    ['photo.svg', 'not a drawing', "photo.svg isn't an SVG drawing"],
    ['gone.svg', null, 'gone.svg cannot be read'],
    ['keyed.svg', `<svg xmlns="http://www.w3.org/2000/svg"><!-- ${key} --></svg>`, 'a key or token in keyed.svg'],
  ];
  for (const [name, text, says] of cases) {
    for (const theme of ['light', 'dark']) {
      const s = setup();
      const bad = path.join(s.home, name);
      if (text !== null) put(bad, text);
      const good = put(path.join(s.home, 'good.svg'), svg('good'));
      Object.assign(s.answers, { [ICON]: 'Choose an SVG…', [`open: ${ICON}`]: theme === 'light' ? bad : good,
        [DARK]: 'Choose another SVG…', [`open: ${DARK}`]: theme === 'dark' ? bad : good });
      await s.run();
      assert.strictEqual(s.errors.length, 1, `${name} ${theme}`);
      assert.ok(s.errors[0].startsWith(`Publish stopped: ${says}`), s.errors[0]);
      assert.ok(!s.asked.includes('save') && !fs.existsSync(s.target));
    }
  }
});

(async () => {
  let failed = 0;
  for (const { name, fn } of tests) {
    try { await fn(); console.log(`ok - ${name}`); } catch (err) { failed++; console.error(`not ok - ${name}\n${err.stack}`); }
  }
  if (failed) { console.error(`${failed} of ${tests.length} failed`); return; }
  process.exitCode = 0;
  console.log(`publishCommand.test.js passed (${tests.length})`);
})();
