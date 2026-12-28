'use strict';
require('./ownTemp');   // what this file makes in the temp folder goes as it ends
// Where the keeper of a company's sign-ins meets VS Code (src/keepSignIns.js, note 140): what the keeper is made with,
// what the parts are offered, and that nothing happens for someone who never turns the switch on. The keeper is a
// stand-in, which keeps what it was made with and says what a test tells it, but where a test asks for the real one.
const test = require('node:test');
const assert = require('node:assert');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'home-'));   // the stand-in for VS Code asks for a test's own
const stub = require('./vscodeStub');
const { readCompany } = require('../src/company');
const { createKeepSignIns, switchLine } = require('../src/keepSignIns');
const { createRecords } = require('../src/keeperRules');
const { fileKey } = require('../src/keptFile');
const { oldPlaces } = require('../src/places');
const { renewWith } = require('../src/renewCommand');

const SETTING = 'agenticWorks.keepSignIns', TEAMS_FILE = 'teams.signIn.tokenFile', JIRA_FILE = 'jira.signIn.tokenFile';
const PID = '99999999';   // a number that no process has: the arguments of one that had it would be read
const GNOME = { VSCODE_PID: PID, XDG_CURRENT_DESKTOP: 'ubuntu:GNOME' };
const FAKE_SERVER = path.join(__dirname, 'fixtures', 'fakeMcpServer.js');

// A tool as the company file has it, with its sign-in in ~/.acme/<id>.json; `keep`, where that can be kept
const tool = (id, name, keep) => ({
  id, name, about: name, register: { type: 'stdio', command: `~/.local/bin/${id}` },
  connect: { kind: 'command', command: [`~/.local/bin/${id}-login`], doneWhen: { file: `~/.acme/${id}.json` }, ...(keep ? { keep } : {}) },
});
const JIRA = tool('jira', 'Jira', { renew: ['~/.local/bin/jira-renew', 'token'], from: '0.3.0' });
const MAIL = tool('mail', 'Microsoft 365', { renew: ['~/.local/bin/mail-renew'] });
const WIKI = tool('wiki', 'Wiki');

const WHOLE = { access_token: 'access-1', refresh_token: 'long-1', expires_at: 4e9 };
const KEPT = { access_token: 'access-1', kept_by: { app: 'Acme Works', id: 'id-1' }, expires_at: 4e9 };

// The keeper's stand-in. Its methods need the keeper they are called on, as the real one's do
class StandIn {
  constructor(given) {
    Object.assign(this, { given, asked: [], files: [], listeners: new Set(), says: { state: null, kept: [], notKept: [] } });
    this.stopped = new Promise((resolve) => { this.end = resolve; });
  }
  begin() { this.asked.push('begin'); }
  changed() { this.asked.push('changed'); }
  stop() { this.asked.push('stop'); return this.stopped; }
  async renew(file, how) { this.asked.push(['renew', file, how]); return { how: 'fresh', app: 'Acme Works' }; }
  keptHere(file) { return this.files.includes(file); }
  status() { return this.says; }
  onDidChange(fn) { this.listeners.add(fn); return { dispose: () => { this.listeners.delete(fn); } }; }
  tell(says) { this.says = says; for (const fn of this.listeners) fn(); }
}

/**
 * A window of VS Code in a home folder of its own, and `it`, what createKeepSignIns makes there. `tools`: the company
 * file's, null for no company file; `kept`: the ids of those whose sign-in has a record already; `config`: the user's
 * settings; `before(s)`: what else is so by then; `Stand`: the keeper's stand-in, null for the real keeper.
 */
function setup({ tools = [JIRA, MAIL, WIKI], title = 'Acme Works', kept = [], config = {}, env = GNOME, platform = 'linux', log,
  before = () => {}, Stand = StandIn } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'keep-sign-ins-'));
  const ui = stub.install();
  ui.config = { ...config };
  ui.vscode.env.appRoot = path.join(home, 'app');   // no VS Code of this computer's
  const storage = path.join(home, 'storage'), secrets = new Map(), state = new Map();
  const s = {
    home, ui, state, logs: [], secrets: [], keeper: null, it: null,
    dir: path.join(storage, 'sign-ins'),
    file: (id) => path.join(home, '.acme', `${id}.json`),
    write(name, data) {   // any text as it is
      const to = path.join(home, name);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.writeFileSync(to, typeof data === 'string' ? data : JSON.stringify(data));
    },
    set(key, value) { ui.config[key] = value; ui.changeConfig([key]); },   // the user's change, and VS Code's word of it
  };
  s.context = {
    globalStorageUri: ui.vscode.Uri.file(storage),
    globalState: { get: (key) => state.get(key), update: async (key, value) => { state.set(key, value); } },
    secrets: {
      get: async (key) => { s.secrets.push(`get ${key}`); return secrets.get(key); },
      store: async (key, value) => { s.secrets.push(`store ${key}`); secrets.set(key, value); },
      delete: async (key) => { s.secrets.push(`delete ${key}`); secrets.delete(key); },
    },
  };
  for (const id of kept) createRecords(s.dir).write(s.file(id), { id: KEPT.kept_by.id });
  let company = null;
  if (tools) {
    s.write('company.json', { name: 'Acme', ...(title ? { title } : {}), mcpServers: tools });
    const read = readCompany(path.join(home, 'company.json'), { home });
    assert.deepStrictEqual([read.ok, read.notes], [true, []]);
    company = read.company;
  }
  before(s);
  s.it = createKeepSignIns({ vscode: ui.vscode, context: s.context, company, home, env, platform, log: log || ((line) => { s.logs.push(line); }),
    ...(Stand ? { makeKeeper: (given) => { s.keeper = new Stand(given); return s.keeper; } } : {}) });
  ui.vscode.workspace.onDidChangeConfiguration((event) => { if (s.it) s.it.settingChanged(event); });   // every change, as in a window
  return s;
}

const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => { setImmediate(r); }); };
// Everything in a folder: each name, when it was last changed, and a file's text
const tree = (dir) => fs.readdirSync(dir, { recursive: true }).sort().map((name) => {
  const at = path.join(dir, name), stats = fs.statSync(at);
  return [name, stats.mtimeMs, stats.isFile() ? fs.readFileSync(at, 'utf8') : ''];
});

test('the line under the switch, and what it says on hover', () => {
  const QUIT = "VS Code has to be quit and started once, to see that it keeps what it is given. Reloading a window isn't enough.";
  const all = ['Jira', 'Microsoft 365'];
  const old = { name: 'Jira', why: 'its tool is older than 0.3.0' }, noCommand = { name: 'Microsoft 365', why: "its renew command isn't there" };
  const line = (state, kept = [], notKept = [], on = true) => switchLine(on, { state, kept, notKept });
  const lines = () => ({
    off: line('lasts', ['Jira'], [noCommand], false), unknown: line(null, ['Jira'], [noCommand]), nextStart: line('nextStart'),
    closed: line('closed', all), noKeyring: line('noKeyring', [], [old]), unread: line('unread', all, [old]),
    kept: line('lasts', all), none: line('lasts'),
    notKept: line('lasts', [], [old, noCommand]), both: line('lasts', ['Jira'], [noCommand]),
  });
  assert.deepStrictEqual(lines(), {
    off: ['', ''], unknown: ['', ''], nextStart: ["From VS Code's next start", QUIT],
    closed: ['Waiting: the keyring is closed', 'Restart VS Code and enter the keyring\'s password.'],
    noKeyring: ['Waiting: no keyring answers',
      "VS Code keeps secrets in the computer's keyring, and none answered. Once one runs, restart VS Code."],
    unread: ["Waiting: VS Code's storage doesn't answer", 'The sign-ins stay as they are until it does. If this stays, restart VS Code.'],
    kept: ['Kept: Jira, Microsoft 365', ''], none: ['', ''],
    notKept: ['Not kept: Jira, Microsoft 365', "Jira: its tool is older than 0.3.0. Microsoft 365: its renew command isn't there."],
    both: ['Kept: Jira', "Not kept: Microsoft 365: its renew command isn't there."],
  });
  for (const state of ['nextStart', 'closed', 'noKeyring', 'unread']) assert.deepStrictEqual(line(state, [], [], false), ['', ''], `off, ${state}`);
});

test('the switch is on when the setting is true, and by no other value; it is read each time', () => {
  const s = setup();
  s.keeper.says = { state: 'lasts', kept: ['Jira'], notKept: [{ name: 'Microsoft 365', why: "its renew command isn't there" }] };
  const now = () => [s.it.service.switchNow(), s.keeper.given.isOn()];
  for (const value of [undefined, false, null, 'true', 1]) {
    s.ui.config[SETTING] = value;
    assert.deepStrictEqual(now(), [{ on: false, line: '', hover: '' }, false], String(value));
  }
  s.ui.config[SETTING] = true;
  assert.deepStrictEqual(now(), [{ on: true, line: 'Kept: Jira', hover: "Not kept: Microsoft 365: its renew command isn't there." }, true]);
});

test('nothing to keep, and nothing kept: there is none', () => {
  const cases = {
    'no company file': { tools: null }, 'no tool': { tools: [] }, 'no tool with a keep': { tools: [WIKI] },
    'nowhere for the records': { before: (s) => { s.context.globalStorageUri = undefined; } },
  };
  for (const [name, o] of Object.entries(cases)) {
    const s = setup({ ...o, config: { [SETTING]: true } });
    assert.deepStrictEqual([s.it, s.keeper, s.secrets, s.logs, fs.existsSync(s.dir)], [null, null, [], [], false], name);
  }
});

test('a sign-in kept earlier that the company file no longer names: the keeper is there to put it back, and no switch', () => {
  for (const tools of [null, [], [WIKI]]) {
    const s = setup({ tools, kept: ['jira'], config: { [SETTING]: true } });
    const { named, records, storage } = s.keeper.given;
    assert.deepStrictEqual([named, records.all().map(({ file }) => file)], [[], [s.file('jira')]]);
    assert.notStrictEqual(storage, null);
    assert.strictEqual(s.it.service.switchNow(), null);
  }
});

test('what the keeper is made with', () => {
  const s = setup(), { given } = s.keeper;
  const bin = (name) => path.join(s.home, '.local', 'bin', name);
  assert.deepStrictEqual(given.named, [
    { id: 'jira', name: 'Jira', file: s.file('jira'), renew: [bin('jira-renew'), 'token'], from: '0.3.0' },
    { id: 'mail', name: 'Microsoft 365', file: s.file('mail'), renew: [bin('mail-renew')], from: '' },
  ]);
  assert.deepStrictEqual([given.start, given.app, given.renewWith], [PID, 'Acme Works', renewWith]);
  given.records.write(s.file('jira'), { id: 'id-1' });
  assert.deepStrictEqual(fs.readdirSync(s.dir), [`${fileKey(s.file('jira'))}.json`]);
  // a company file with no title, and none at all
  for (const o of [{ title: '' }, { tools: null, kept: ['jira'] }]) assert.strictEqual(setup(o).keeper.given.app, 'Agentic Works');
});

test("the home folder and the environment are this process's own, where it isn't told others", () => {
  const { ui, context } = setup();
  const before = process.env.VSCODE_PID;
  process.env.VSCODE_PID = PID;
  try {
    let given;
    createKeepSignIns({ vscode: ui.vscode, context, company: null, log: () => {}, makeKeeper: (o) => { given = o; return new StandIn(o); } });
    assert.strictEqual(given, undefined, 'nothing is named');
    createRecords(path.join(context.globalStorageUri.fsPath, 'sign-ins')).write('/a/file', { id: 'id-1' });
    createKeepSignIns({ vscode: ui.vscode, context, company: null, log: () => {}, makeKeeper: (o) => { given = o; return new StandIn(o); } });
    assert.strictEqual(given.start, PID);
    assert.ok(given.locksOf('/a/file')[0].dir.startsWith(process.env.HOME + path.sep), given.locksOf('/a/file')[0].dir);
  } finally {
    if (before === undefined) delete process.env.VSCODE_PID; else process.env.VSCODE_PID = before;
  }
});

test("the file that the user's teams.signIn.tokenFile names isn't named to the keeper", () => {
  const ids = (s) => s.keeper.given.named.map(({ id }) => id);
  const set = (value) => ({ before: (s) => { s.ui.config[TEAMS_FILE] = typeof value === 'function' ? value(s) : value; } });
  const theirs = ['~/.acme/mail.json', '~/.acme/../.acme/./mail.json', (s) => s.file('mail'), (s) => `${s.home}/.acme/../.acme/mail.json`];
  for (const value of theirs) assert.deepStrictEqual(ids(setup(set(value))), ['jira'], String(value));
  const others = ['', undefined, null, 7, '~', '~/.acme/other.json', '~a/.acme/mail.json', '.acme/mail.json'];
  for (const value of others) assert.deepStrictEqual(ids(setup(set(value))), ['jira', 'mail'], String(value));
  // one that comes with VS Code's defaults counts; a repository's own doesn't, or it could have a sign-in put back
  const scopes = (o) => ({ before: (s) => {
    const { workspace } = s.ui.vscode, { getConfiguration } = workspace;
    s.ui.config[TEAMS_FILE] = '~/.acme/mail.json';
    workspace.getConfiguration = (section) => ({ ...getConfiguration(section), inspect: (key) => (key === TEAMS_FILE ? o : undefined) });
  } });
  assert.deepStrictEqual(ids(setup(scopes({ defaultValue: '~/.acme/mail.json' }))), ['jira']);
  for (const o of [undefined, { defaultValue: '', workspaceValue: '~/.acme/mail.json' }, { defaultValue: '~/.acme/mail.json', globalValue: '' }]) {
    assert.deepStrictEqual(ids(setup(scopes(o))), ['jira', 'mail'], JSON.stringify(o));
  }
  // the only one there is: nothing to keep; kept already, it is there to be put back
  assert.strictEqual(setup({ tools: [MAIL], ...set('~/.acme/mail.json') }).it, null);
  const kept = setup({ tools: [MAIL], kept: ['mail'], ...set('~/.acme/mail.json') });
  assert.deepStrictEqual([ids(kept), kept.it.service.switchNow()], [[], null]);
});

test("a file's lock is in a folder of its own; for the Jira part's file its own two come after it, in its order", () => {
  const s = setup({ config: { [JIRA_FILE]: '~/.acme/jira.json' } });
  const share = path.join(s.home, '.local', 'share', 'agentic-works');
  const own = (id) => ({ dir: path.join(share, 'sign-ins', fileKey(s.file(id))), make: true });
  const jiras = [{ dir: path.join(share, 'jira'), make: true }, { dir: oldPlaces(s.home).jay, make: false }];
  const { named, locksOf } = s.keeper.given, locks = () => ['jira', 'mail'].map((id) => locksOf(s.file(id)));
  assert.deepStrictEqual([named.map(({ id }) => id), locks()], [['jira', 'mail'], [[own('jira'), ...jiras], [own('mail')]]]);
  // the user may change it while the window is open
  s.ui.config[JIRA_FILE] = s.file('mail');
  assert.deepStrictEqual(locks(), [[own('jira')], [own('mail'), ...jiras]]);
  delete s.ui.config[JIRA_FILE];
  assert.deepStrictEqual(locks(), [[own('jira')], [own('mail')]]);
  // the Jira part never reads a repository's own
  s.ui.inspect[JIRA_FILE] = { defaultValue: '', workspaceValue: s.file('jira') };
  assert.deepStrictEqual(locks(), [[own('jira')], [own('mail')]]);
});

// The windows where the sign-ins can't be kept, each with placeFor's word for it
const weaker = (s) => { s.write('.vscode/argv.json', { 'password-store': 'basic' }); };
const ELSEWHERE = [
  ['remote', { before: (s) => { s.ui.vscode.env.remoteName = 'ssh-remote'; } }],
  ['remote', { before: (s) => { s.ui.vscode.env.uiKind = s.ui.vscode.UIKind.Web; } }],
  ['platform', { platform: 'win32' }],
  ['start', { env: { XDG_CURRENT_DESKTOP: 'GNOME' } }],
  ['desktop', { env: { ...GNOME, XDG_CURRENT_DESKTOP: 'KDE' } }],
  ['weaker', { before: weaker }],
];

test("where they can't be kept: no storage and no switch, and one line in the log for someone who wants them kept", () => {
  for (const [word, o] of ELSEWHERE) {
    const s = setup(o);
    assert.deepStrictEqual([s.keeper.given.storage, s.it.service.switchNow(), s.logs], [null, null, []], word);
    for (const on of [false, true, false, true]) s.set(SETTING, on);
    const lines = [`Sign-ins: they can't be kept in VS Code's storage here (${word})`];
    assert.deepStrictEqual([s.logs, s.it.service.switchNow()], [lines, null], word);
    assert.deepStrictEqual(setup({ ...o, config: { [SETTING]: true } }).logs, lines, word);
  }
  const here = setup({ config: { [SETTING]: true } });
  assert.deepStrictEqual([here.it.service.switchNow().on, here.logs], [true, []]);
});

test("where they can't be kept, the real keeper reads no secret, asks no keyring and changes no file", async (t) => {
  const keyring = t.mock.method(childProcess, 'execFile', () => {});
  for (const [word, o] of ELSEWHERE) {
    const s = setup({ ...o, kept: ['jira'], config: { [SETTING]: true }, Stand: null });
    s.write('.acme/jira.json', KEPT);
    s.write('.acme/mail.json', WHOLE);
    const before = tree(s.home), untouched = () => { assert.deepStrictEqual([tree(s.home), s.secrets, keyring.mock.callCount()], [before, [], 0], word); };
    s.it.begin();
    await settle();
    untouched();
    // the Jira part has to hear that nobody can renew the one kept earlier
    assert.deepStrictEqual(await s.it.service.renew(s.file('jira'), { byUser: true }), { how: 'unread', app: 'Acme Works' }, word);
    untouched();
  }
});

test('where VS Code has damaged its own argv.json as it started, there is no switch, and no storage is opened', async (t) => {
  // Seen in VS Code 1.148.0: it had read the file, and a second later it cut the last two characters off, for lines of
  // its own. By the time a window looks, the file can't be parsed any more.
  const damaged = ['{', '\t// a comment, as VS Code writes them', '\t"password-store": "basic",', ',', '',
    '\t// Allows to disable crash reporting.', '\t// Should restart the app if the value is changed.', '\t"enable-crash-reporter": false,', '',
    '\t// Unique id used for correlating crash reports sent from this instance.', '\t// Do not edit this value.',
    '\t"crash-reporter-id": "00000000-0000-4000-8000-000000000000"', '}'].join('\n');
  const keyring = t.mock.method(childProcess, 'execFile', () => {});
  const s = setup({ config: { [SETTING]: true }, Stand: null, before: (at) => { at.write('.vscode/argv.json', damaged); } });
  s.write('.acme/jira.json', WHOLE);
  s.it.begin();
  await settle();
  assert.deepStrictEqual([s.it.service.switchNow(), s.secrets, keyring.mock.callCount()], [null, [], 0]);
  assert.deepStrictEqual(s.logs, ["Sign-ins: they can't be kept in VS Code's storage here (weaker)"]);
});

test("the desktop is the one VS Code keeps the name of, else XDG_CURRENT_DESKTOP's", () => {
  const works = (env) => setup({ env: { VSCODE_PID: PID, ...env } }).it.service.switchNow() !== null;
  assert.deepStrictEqual([
    works({ ORIGINAL_XDG_CURRENT_DESKTOP: 'ubuntu:GNOME', XDG_CURRENT_DESKTOP: 'Unity' }),
    works({ ORIGINAL_XDG_CURRENT_DESKTOP: 'KDE', XDG_CURRENT_DESKTOP: 'GNOME' }),
    works({ XDG_CURRENT_DESKTOP: 'ubuntu:GNOME' }), works({ XDG_CURRENT_DESKTOP: 'Unity' }), works({}),
  ], [true, false, true, false, false]);
});

test('where VS Code keeps its secrets is looked up where this VS Code has it, and on Linux alone', (t) => {
  const works = (o) => setup(o).it.service.switchNow() !== null;
  // one with a name of its own, as its product.json says
  assert.strictEqual(works({ before: (s) => {
    s.write('app/product.json', { dataFolderName: '.acme-code' });
    s.write('.acme-code/argv.json', { 'password-store': 'basic' });
  } }), false);
  const portable = fs.mkdtempSync(path.join(os.tmpdir(), 'portable-'));
  fs.writeFileSync(path.join(portable, 'argv.json'), '{ "password-store": "basic" }');
  assert.strictEqual(works({ env: { ...GNOME, VSCODE_PORTABLE: portable } }), false);
  const read = t.mock.method(fs, 'readFileSync');
  assert.strictEqual(works({ platform: 'darwin', env: { VSCODE_PID: PID }, before: weaker }), true);
  assert.deepStrictEqual(read.mock.calls.map(({ arguments: [file] }) => path.basename(String(file))), ['company.json']);
});

test("the keyring is asked on Linux, and not on a Mac; the storage's own note is beside the records", async (t) => {
  const keyring = t.mock.method(childProcess, 'execFile', (program, args, options, done) => { done(null, '{"type":"b","data":true}'); });
  const linux = setup(), mac = setup({ platform: 'darwin' });
  assert.strictEqual(await linux.keeper.given.storage.find(), 'closed');
  assert.deepStrictEqual(keyring.mock.calls.map(({ arguments: [program] }) => program), ['busctl']);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(linux.dir, 'keyring.json'), 'utf8')), { start: PID, state: 'closed' });
  assert.deepStrictEqual(linux.secrets, ['get agenticWorks.signIns.mark']);
  assert.strictEqual(await mac.keeper.given.storage.find(), 'nextStart');
  assert.deepStrictEqual(mac.secrets, ['get agenticWorks.signIns.mark', 'store agenticWorks.signIns.mark']);
  assert.strictEqual(keyring.mock.callCount(), 1);
});

test('each line of the log says whose it is, and a log that is closed stops nothing', () => {
  const s = setup();
  s.keeper.given.log('Jira: its sign-in has been renewed');
  assert.deepStrictEqual(s.logs, ['Sign-ins: Jira: its sign-in has been renewed']);
  const closed = setup({ log: () => { throw new Error('Channel has been closed'); } });
  closed.keeper.given.log('Jira: its sign-in has been renewed');
});

test("the keeper's clock is the computer's", async (t) => {
  const { clock } = setup().keeper.given;
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1000 });
  const done = [], pass = async (ms) => { t.mock.timers.tick(ms); await settle(); };
  clock.sleep(500).then(() => { done.push('slept'); });
  const timer = clock.every(1000, () => { done.push('looked'); });
  await pass(499);
  assert.deepStrictEqual([clock.now(), done], [1499, []]);
  await pass(1);
  assert.deepStrictEqual(done, ['slept']);
  await pass(1500);
  assert.deepStrictEqual(done, ['slept', 'looked', 'looked']);
  timer.dispose();
  await pass(5000);
  assert.deepStrictEqual(done, ['slept', 'looked', 'looked']);
});

test("a look that is still to come doesn't hold a process open", (t) => {
  const own = setInterval, made = [];
  t.mock.method(globalThis, 'setInterval', (...a) => { const one = own(...a); made.push(one); return one; });
  const timer = setup().keeper.given.clock.every(60000, () => {}), holds = made.map((one) => one.hasRef());
  timer.dispose();   // first, or one that holds it open would keep this file from ending
  assert.deepStrictEqual(holds, [false]);
});

// After the clock's test: one of its servers that is still ending can't clear a real timer while that test has its own
test("a tool's version is asked of the server the company file has, and remembered in Agentic Works' own state", async () => {
  const saying = (version) => ({ ...JIRA, register: { type: 'stdio', command: process.execPath, args: [FAKE_SERVER], env: { FAKE_MCP_VERSION: version } },
    connect: { ...JIRA.connect, keep: { renew: [process.execPath], from: '0.3.0' } } });
  const fit = ({ keeper: { given } }) => given.fits(given.named[0]);
  const old = setup({ tools: [saying('0.2.9')] });
  assert.strictEqual(await fit(old), 'its tool is older than 0.3.0');
  assert.deepStrictEqual([Object.keys(old.state.get('agenticWorks.toolVersions')), old.logs], [['jira'], []]);
  const silent = setup({ tools: [saying('dev')] });
  assert.strictEqual(await fit(silent), "its tool doesn't say its version");
  assert.deepStrictEqual(silent.logs, [], 'the keeper says it');
});

test("renew and keptHere are the keeper's own, also before it begins", async () => {
  const s = setup();
  assert.deepStrictEqual(Object.keys(s.it.service).sort(), ['choose', 'keptHere', 'onDidChange', 'openSetting', 'renew', 'switchNow']);
  const { renew, keptHere } = s.it.service;   // a part may hand them on by themselves
  s.keeper.files = [s.file('jira')];
  assert.deepStrictEqual(await renew(s.file('jira'), { refused: 'access-1', byUser: true }), { how: 'fresh', app: 'Acme Works' });
  assert.deepStrictEqual(s.keeper.asked, [['renew', s.file('jira'), { refused: 'access-1', byUser: true }]]);
  assert.deepStrictEqual([keptHere(s.file('jira')), keptHere(s.file('mail'))], [true, false]);
});

test("the switch writes the user's own setting, for true and false alone, and passes on that it can't be written", async () => {
  const s = setup(), { service } = s.it, { Global } = s.ui.vscode.ConfigurationTarget;
  for (const value of ['yes', 1, null, undefined]) await service.choose(value);
  assert.deepStrictEqual(s.ui.updates, []);
  await service.choose(true);
  await service.choose(false);
  assert.deepStrictEqual(s.ui.updates, [[SETTING, true, Global], [SETTING, false, Global]]);
  s.ui.failUpdate = 'settings.json is read-only';
  await assert.rejects(service.choose(true), /settings\.json is read-only/);
});

test("the switch's words open its setting; where that fails, it is one line in the log", async () => {
  const s = setup(), opened = [];
  s.ui.commands['workbench.action.openSettings'] = (...a) => { opened.push(a); };
  await s.it.service.openSetting();
  assert.deepStrictEqual([opened, s.logs], [[[SETTING]], []]);
  s.ui.commands['workbench.action.openSettings'] = () => { throw new Error('no settings here'); };
  await s.it.service.openSetting();
  s.ui.vscode.commands.executeCommand = () => { throw new Error('no commands here'); };
  await s.it.service.openSetting();
  assert.deepStrictEqual(s.logs, ["Sign-ins: the setting can't be opened: no settings here", "Sign-ins: the setting can't be opened: no commands here"]);
});

test('a listener hears of each change of the setting and of all news of the keeper, until it is disposed', () => {
  const s = setup(), { service } = s.it, heard = [];
  const gone = service.onDidChange(() => { heard.push('gone'); throw new Error('the page has gone'); });
  service.onDidChange(() => { const { on, line } = service.switchNow(); heard.push([on, line]); });
  s.set(SETTING, true);
  assert.deepStrictEqual([heard, s.keeper.asked], [['gone', [true, '']], ['changed']]);
  s.keeper.tell({ state: 'lasts', kept: ['Jira'], notKept: [] });
  assert.deepStrictEqual(heard.slice(2), ['gone', [true, 'Kept: Jira']]);
  assert.deepStrictEqual(s.logs[0], 'Sign-ins: a listener threw: the page has gone');
  gone.dispose();
  s.set('agenticWorks.jira.enabled', false);   // any other setting is nothing to it
  assert.deepStrictEqual([heard.length, s.keeper.asked], [4, ['changed']]);
  s.set(SETTING, false);
  assert.deepStrictEqual([heard.slice(4), s.keeper.asked], [[[false, '']], ['changed', 'changed']]);
});

test("whatever the keeper does, the switch is drawn and its listeners hear; an error's own words aren't logged", () => {
  class Broken extends StandIn {
    status() { throw new Error('access-1 is no JSON'); }
    onDidChange() { throw new Error('access-1 is no JSON'); }
  }
  const s = setup({ Stand: Broken, config: { [SETTING]: true } }), heard = [];
  s.it.service.onDidChange(() => { heard.push(s.it.service.switchNow()); });
  s.set(SETTING, true);
  s.set(SETTING, false);
  assert.deepStrictEqual(heard, [{ on: true, line: '', hover: '' }, { on: false, line: '', hover: '' }]);
  assert.deepStrictEqual(s.logs, ["Sign-ins: the keeper can't say how it is (Error)"]);
});

test("begin and stop are the keeper's, and stop ends when its own does", async () => {
  const s = setup();
  s.it.begin();
  let ended = false;
  const stopping = s.it.stop().then(() => { ended = true; });
  await settle();
  assert.deepStrictEqual([s.keeper.asked, ended], [['begin', 'stop'], false]);
  s.keeper.end();
  await stopping;
});

test('for someone who never turns the switch on, nothing happens', async (t) => {
  const keyring = t.mock.method(childProcess, 'execFile', () => {});
  const timers = ['setInterval', 'setTimeout'].map((name) => t.mock.method(globalThis, name));
  for (const platform of ['linux', 'darwin']) {
    const s = setup({ platform, Stand: null }), { service } = s.it;
    s.write('.acme/jira.json', WHOLE);
    const before = tree(s.home);
    s.it.begin();
    s.set('editor.fontSize', 14);
    s.set(SETTING, false);
    await settle();
    assert.deepStrictEqual(service.switchNow(), { on: false, line: '', hover: '' });
    assert.deepStrictEqual([service.keptHere(s.file('jira')), await service.renew(s.file('jira'), { byUser: true })], [false, { how: 'none', app: '' }]);
    await s.it.stop();
    assert.deepStrictEqual([tree(s.home), s.secrets, s.logs], [before, [], []], platform);
  }
  assert.deepStrictEqual([keyring, ...timers].map((m) => m.mock.callCount()), [0, 0, 0]);
});

test('turned on, the real keeper finds out whether the storage lasts, and the sidebar hears of it; turned off, it rests', async (t) => {
  t.mock.method(childProcess, 'execFile', (program, args, options, done) => { done(null, '{"type":"b","data":false}'); });
  const begun = t.mock.method(globalThis, 'setInterval'), ended = t.mock.method(globalThis, 'clearInterval');
  const looks = () => [begun.mock.callCount(), ended.mock.callCount()];
  const s = setup({ Stand: null }), { service } = s.it, lines = [];
  s.it.begin();
  service.onDidChange(() => { lines.push(service.switchNow().line); });
  await service.choose(true);
  await settle();
  assert.deepStrictEqual([lines[0], lines.at(-1)], ['', "From VS Code's next start"]);
  assert.deepStrictEqual([s.secrets, s.logs, looks()], [['get agenticWorks.signIns.mark', 'store agenticWorks.signIns.mark'], [], [1, 0]]);
  await service.choose(false);
  await settle();
  assert.deepStrictEqual([lines.at(-1), looks()], ['', [1, 1]]);
});
