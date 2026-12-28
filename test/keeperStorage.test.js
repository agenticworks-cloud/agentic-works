'use strict';
require('./ownTemp');   // what this file makes in the temp folder goes as it ends
// Where the keeper can work, and whether VS Code's storage lasts there (src/keeperStorage.js, note 140). The keyring, its
// program and /proc are stand-ins: nothing here asks the computer's own.
const test = require('node:test');
const assert = require('node:assert');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileKey } = require('../src/keptFile');
const { placeFor, passwordStores, askKeyring, createKeeperStorage } = require('../src/keeperStorage');

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'keeper-'));
const put = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const mode = (f) => fs.statSync(f).mode & 0o777;

// --- where it can work

const HERE = { platform: 'linux', desktop: 'ubuntu:GNOME', remoteName: undefined, desktopUi: true, start: '100', stores: [] };
const place = (change) => placeFor({ ...HERE, ...change });

test('a Mac works, whatever the desktop and the stores say', () => {
  assert.strictEqual(place({ platform: 'darwin', desktop: undefined, stores: ['basic'] }), '');
  assert.strictEqual(place({ platform: 'darwin', desktop: 'KDE' }), '');
});

test('Linux works with GNOME alone', () => {
  for (const desktop of ['ubuntu:GNOME', 'GNOME', 'GNOME-Classic:GNOME']) assert.strictEqual(place({ desktop }), '', desktop);
  for (const desktop of ['KDE', 'GNOME-Flashback', 'gnome', 'ubuntu:Gnome', 'X-Cinnamon', 'i3', '', undefined]) {
    assert.strictEqual(place({ desktop }), 'desktop', String(desktop));
  }
});

test('any other system is not one it works on', () => {
  for (const platform of ['win32', 'freebsd']) assert.strictEqual(place({ platform }), 'platform', platform);
});

test('a remote window and VS Code in a browser are remote, before anything else is looked at', () => {
  assert.strictEqual(place({ remoteName: 'ssh-remote' }), 'remote');
  assert.strictEqual(place({ desktopUi: false }), 'remote');
  assert.strictEqual(place({ remoteName: 'wsl', platform: 'win32', start: '' }), 'remote');
  assert.strictEqual(place({ desktopUi: false, platform: 'darwin' }), 'remote');
});

test('without the number of VS Code\'s main process one start can\'t be told from another', () => {
  for (const start of [undefined, '']) {
    assert.strictEqual(place({ start }), 'start');
    assert.strictEqual(place({ start, platform: 'darwin' }), 'start');
  }
});

test('VS Code set to a weaker store than GNOME\'s keyring', () => {
  for (const store of ['basic', 'kwallet5']) assert.strictEqual(place({ stores: [store] }), 'weaker', store);
  for (const stores of [['gnome'], ['gnome-keyring'], ['gnome-libsecret'], [], ['gnome', 'gnome-libsecret']]) assert.strictEqual(place({ stores }), '');
  assert.strictEqual(place({ stores: ['gnome', 'basic'] }), 'weaker');
  assert.strictEqual(place({ stores: ['basic', 'gnome'] }), 'weaker');
});

// --- what password-store is set to

// a home, an app folder and a /proc of the test's own
const vscode = ({ argv, product = { dataFolderName: '.acme-code' }, folder = '.acme-code', args, between = ' ', env = { VSCODE_PID: '4242' } } = {}) => {
  const root = dir();
  const at = { env, home: path.join(root, 'home'), appRoot: path.join(root, 'app'), proc: path.join(root, 'proc') };
  if (argv !== undefined) put(path.join(at.home, folder, 'argv.json'), argv);
  if (product !== null) put(path.join(at.appRoot, 'product.json'), typeof product === 'string' ? product : JSON.stringify(product));
  // VS Code rewrites it as one string: spaces between the arguments and one NUL at the end
  if (args) put(path.join(at.proc, '4242', 'cmdline'), args.join(between) + '\0');
  return at;
};
const stores = (options) => passwordStores(vscode(options));
const ARGV = (value) => JSON.stringify({ 'password-store': value });

test('argv.json is read with its comments and a trailing comma, in the folder product.json names', () => {
  assert.deepStrictEqual(stores({ argv: '// Acme\n{\n  /* a */\n  "password-store": "basic",\n}\n' }), ['basic']);
});

test('the folder is .vscode where product.json names none', () => {
  for (const product of [null, {}, { dataFolderName: '' }, { dataFolderName: 5 }, '{', 'null']) {
    assert.deepStrictEqual(stores({ product, folder: '.vscode', argv: ARGV('basic') }), ['basic'], JSON.stringify(product));
  }
});

test('without the app\'s folder the name is .vscode too', () => {
  const { appRoot, ...at } = vscode({ folder: '.vscode', argv: ARGV('basic') });
  assert.deepStrictEqual(passwordStores(at), ['basic']);
});

test('a portable VS Code has its argv.json in its own folder', () => {
  const portable = dir();
  put(path.join(portable, 'argv.json'), ARGV('kwallet'));
  assert.deepStrictEqual(stores({ argv: ARGV('basic'), env: { VSCODE_PORTABLE: portable } }), ['kwallet']);
});

test('an argv.json that says nothing, or can\'t be read', () => {
  for (const argv of [undefined, '', '{', 'null', '{}', ARGV(''), ARGV(5), ARGV(true)]) {
    assert.deepStrictEqual(stores({ argv }), [], String(argv));
  }
});

// What VS Code 1.148.0 makes of an argv.json with no enable-crash-reporter in it, a second after it has read the file:
// it cuts off the last two characters, which it takes for a } and a line's end, and adds these lines
const afterStart = (argv) => `${argv.slice(0, -2)},\n${['', '\t// Allows to disable crash reporting.',
  '\t// Should restart the app if the value is changed.', '\t"enable-crash-reporter": false,', '',
  '\t// Unique id used for correlating crash reports sent from this instance.', '\t// Do not edit this value.',
  '\t"crash-reporter-id": "00000000-0000-4000-8000-000000000000"', '}'].join('\n')}`;

test('an argv.json that VS Code itself has damaged as it started', () => {
  const placeAfter = (argv) => place({ stores: stores({ argv: afterStart(argv) }) });
  const written = {
    'two commas in a row': '{\n\t// a comment, as VS Code writes them\n\t"password-store": "basic",\n}\n',
    'a text cut short': '{"password-store": "basic"}',
    'a text cut short, with an address before it': '{"proxy-bypass-list": "http://acme.example", "password-store": "basic"}',
    'something after the last }': '{\r\n\t"password-store": "basic"\r\n}\r\n',
  };
  for (const [name, argv] of Object.entries(written)) assert.strictEqual(placeAfter(argv), 'weaker', name);
  assert.strictEqual(placeAfter('{\n\t"password-store": "gnome-libsecret",\n}\n'), '', 'one that names the keyring is in nobody\'s way');
});

test('whatever else is wrong with argv.json, a password-store with a text after it counts', () => {
  for (const argv of ['{"locale": "en" "password-store": "basic"}', '"password-store": "basic"', '{"password-store":"basic"',
    // a text with no end is over with its line, and what is in it is still no comment
    '{\n"locale": "en,\n"js-flags": "/*",\n"password-store": "basic"\n}', '{\n"js-flags": "/*,\n"password-store": "basic"\n}']) {
    assert.deepStrictEqual(stores({ argv }), ['basic'], argv);
  }
  assert.deepStrictEqual(stores({ argv: '{"password-store": "gnome", "password-store": "basic"}' }), ['gnome', 'basic'], 'named twice');
  for (const argv of ['{"a": "password-store", "b": "basic"}', '{"password-store": 5, "b": "basic"}', '{"password-stores": "basic"}',
    '{"a": "\\"password-store\\": \\"basic\\""}']) {
    assert.deepStrictEqual(stores({ argv }), [], argv);
  }
});

test('a text of 8 MB in argv.json doesn\'t keep what comes after it from being read', () => {
  // taken letter by letter, it would run the regular expression out of its stack
  assert.deepStrictEqual(stores({ argv: `{"js-flags": "${'x'.repeat(8 * 1024 * 1024)}", "password-store": "basic"}` }), ['basic']);
});

test('a comment in argv.json sets nothing, and what looks like one inside a text is none', () => {
  for (const argv of ['{\n// "password-store": "basic"\n}', '{\n"locale": "en" // "password-store": "basic"\n}',
    '{\n"locale": "en,\n// "password-store": "basic"\n}', '{/* "password-store": "basic" */}', '{/*\n"password-store": "basic"\n*/}',
    '{}\n/* "password-store": "basic" ']) {
    assert.deepStrictEqual(stores({ argv }), [], argv);
  }
  for (const before of ['"proxy-bypass-list": "http://acme.example",', '"js-flags": "/*",', '"js-flags": "\\"//",',
    '"js-flags": "\\\\", "locale": "//",', '// a " in a comment\n', '/* a " in a comment */', '/* one */ "locale": "en", /* two */']) {
    assert.deepStrictEqual(stores({ argv: `{${before} "password-store": "basic" /* the last */}` }), ['basic'], before);
  }
  assert.deepStrictEqual(stores({ argv: '{"password-store" /* where */ : // it is\n"basic"}' }), ['basic']);
});

test('the arguments of VS Code\'s main process, in either form', () => {
  assert.deepStrictEqual(stores({ args: ['code', '--password-store=basic', '--x'] }), ['basic']);
  assert.deepStrictEqual(stores({ args: ['code', '--password-store', 'basic'] }), ['basic']);
  assert.deepStrictEqual(stores({ args: ['code', '--password-store=gnome', '--password-store', 'basic'] }), ['gnome', 'basic']);
  for (const args of [['code'], ['code', '--password-store'], ['code', '--password-store='], ['code', 'basic'], ['code', '--password-stores=basic']]) {
    assert.deepStrictEqual(stores({ args }), [], args.join(' '));
  }
});

test('arguments with a NUL between them are read too', () => {
  assert.deepStrictEqual(stores({ args: ['code', '--password-store=basic', '--x'], between: '\0' }), ['basic']);
  assert.deepStrictEqual(stores({ args: ['code', '--password-store', 'basic'], between: '\0' }), ['basic']);
});

// 7
test('a bare --password-store doesn\'t take the option that follows it', () => {
  for (const next of ['--x', '-n']) assert.deepStrictEqual(stores({ args: ['code', '--password-store', next] }), [], next);
});

test('both places are told', () => {
  assert.deepStrictEqual(stores({ argv: ARGV('gnome'), args: ['code', '--password-store=basic'] }), ['gnome', 'basic']);
});

test('VSCODE_PID is taken only when it is all digits', () => {
  for (const VSCODE_PID of [undefined, '', 'x/../4242', '4242/.', ' 4242', '4242x']) {
    assert.deepStrictEqual(stores({ args: ['code', '--password-store=basic'], env: { VSCODE_PID } }), [], String(VSCODE_PID));
  }
});

test('the real /proc is where it looks when no other is named', (t) => {
  const read = [];
  const { readFileSync } = fs;
  t.mock.method(fs, 'readFileSync', (file, ...rest) => {
    read.push(file);
    if (String(file).startsWith('/proc/')) return 'code --password-store=basic\0';
    return readFileSync(file, ...rest);
  });
  const { proc, ...at } = vscode();
  assert.deepStrictEqual(passwordStores(at), ['basic']);
  assert.ok(read.includes('/proc/4242/cmdline'));
});

test('nothing to read at all, and nothing thrown', () => {
  assert.deepStrictEqual(passwordStores({ env: {}, home: undefined, appRoot: undefined }), []);
});

// --- asking the keyring

const BUSCTL = ['--user', '--json=short', '--timeout=3', 'get-property', 'org.freedesktop.secrets',
  '/org/freedesktop/secrets/aliases/default', 'org.freedesktop.Secret.Collection', 'Locked'];

test('the keyring is asked whether it is locked', async () => {
  const asked = [];
  const answer = (out) => askKeyring({ run: async (cmd, args) => { asked.push([cmd, args]); return out; } });
  assert.strictEqual(await answer('{"type":"b","data":false}\n'), 'open');
  assert.deepStrictEqual(asked, [['busctl', BUSCTL]]);
  assert.strictEqual(await answer('{"type":"b","data":true}\n'), 'closed');
});

test('a failure, no answer and other output are none', async () => {
  for (const out of ['', 'x', 'null', '{}', '{"type":"b","data":"false"}', '{"type":"b","data":0}', '{"type":"s","data":false}',
    '{"data":true}', undefined]) {
    assert.strictEqual(await askKeyring({ run: async () => out }), 'none', String(out));
  }
  assert.strictEqual(await askKeyring({ run: async () => { throw new Error('exit 1'); } }), 'none');
  assert.strictEqual(await askKeyring({ run: () => { throw new Error('ENOENT'); } }), 'none');
});

// a busctl of the test's own, the only thing on the PATH
const withBusctl = async (script, fn) => {
  const bin = dir();
  if (script !== null) fs.writeFileSync(path.join(bin, 'busctl'), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  const old = process.env.PATH;
  process.env.PATH = bin;
  try { return await fn(bin); } finally { process.env.PATH = old; }
};

test('the program is started by its name, with those arguments and no shell', async () => {
  await withBusctl('printf "%s\\n" "$@" > "${0%/*}/args"\necho \'{"type":"b","data":false}\'', async (bin) => {
    assert.strictEqual(await askKeyring(), 'open');
    assert.deepStrictEqual(fs.readFileSync(path.join(bin, 'args'), 'utf8').split('\n'), [...BUSCTL, '']);
  });
});

test('a missing program, a non-zero exit and too much output are none', async () => {
  const open = 'echo \'{"type":"b","data":false}\'';
  for (const script of [null, `${open}\nexit 1`, `printf "%8000s" ""\n${open}`]) {
    assert.strictEqual(await withBusctl(script, () => askKeyring()), 'none', String(script));
  }
});

test('the program has 5 seconds, and a small limit on its output', async (t) => {
  const seen = [];
  t.mock.method(childProcess, 'execFile', (cmd, args, options, done) => { seen.push(options); done(null, '{"type":"b","data":true}', ''); });
  assert.strictEqual(await askKeyring(), 'closed');
  assert.deepStrictEqual(seen, [{ encoding: 'utf8', timeout: 5000, maxBuffer: 4096 }]);
});

// --- the storage

const MARK = 'agenticWorks.signIns.mark';
const secretsOf = (map = new Map()) => ({
  map,
  get: async (k) => map.get(k),
  store: async (k, v) => { map.set(k, v); },
  delete: async (k) => { map.delete(k); },
});
// one computer: its storage, its folder and its keyring; window() is a window of the start it is given
const computer = (answer = 'open') => {
  const c = { secrets: secretsOf(), dir: path.join(dir(), 'sign-ins'), answer, asked: 0 };
  c.ask = async () => { c.asked++; return c.answer; };
  c.window = (start = '100', options = {}) =>
    createKeeperStorage({ secrets: c.secrets, dir: c.dir, start, askKeyring: c.ask, ...options });
  c.keyringFile = path.join(c.dir, 'keyring.json');
  return c;
};

test('a mark is made at first, and a later start that finds it knows the storage lasts', async () => {
  const c = computer();
  const a = c.window();
  assert.deepStrictEqual([a.state(), a.id()], [null, null]);
  assert.deepStrictEqual([await a.find(), a.id()], ['nextStart', null], 'just made');
  const mark = JSON.parse(c.secrets.map.get(MARK));
  assert.match(mark.id, /^[0-9a-f]{16}$/);
  assert.deepStrictEqual(mark, { id: mark.id, start: '100' });
  const sameStart = c.window();
  const next = c.window('101');
  assert.deepStrictEqual([await sameStart.find(), await next.find()], ['nextStart', 'lasts']);
  assert.deepStrictEqual([a.state(), sameStart.state(), next.state()], ['nextStart', 'nextStart', 'lasts']);
  assert.deepStrictEqual([sameStart.id(), next.id()], [null, mark.id]);
  assert.match(next.id(), /^[0-9a-f]{16}$/);
  assert.strictEqual(c.secrets.map.get(MARK), JSON.stringify({ id: mark.id, start: '' }), 'the same id, for good');
  assert.strictEqual(c.asked, 1);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(c.keyringFile, 'utf8')), { start: '100', state: 'nextStart' });
});

test('the mark is looked for first', async (t) => {
  const c = computer('closed');
  c.secrets.map.set(MARK, JSON.stringify({ id: '0123456789abcdef', start: '99' }));
  put(c.keyringFile, JSON.stringify({ start: '100', state: 'closed' }));
  const reads = t.mock.method(fs, 'readFileSync');
  const a = c.window();
  assert.deepStrictEqual([await a.find(), a.id()], ['lasts', '0123456789abcdef']);
  assert.deepStrictEqual([c.asked, reads.mock.callCount()], [0, 0], 'neither the keyring nor the note');
});

test('on a Mac there is no keyring to ask', async () => {
  const c = computer();
  assert.strictEqual(await c.window('100', { askKeyring: null }).find(), 'nextStart');
  assert.strictEqual(await c.window('101', { askKeyring: null }).find(), 'lasts');
});

for (const [answer, state] of [['closed', 'closed'], ['none', 'noKeyring']]) {
  test(`a keyring that says ${answer}: nothing is stored, for every window of that start`, async () => {
    const c = computer(answer);
    const a = c.window();
    assert.deepStrictEqual([await a.find(), a.state(), a.id()], [state, state, null]);
    assert.strictEqual(c.secrets.map.size, 0);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(c.keyringFile, 'utf8')), { start: '100', state });
    c.answer = 'open';
    assert.strictEqual(await c.window().find(), state);
    assert.deepStrictEqual([c.asked, c.secrets.map.size], [2, 0]);
    assert.strictEqual(await c.window('101').find(), 'nextStart');
    assert.strictEqual(c.asked, 3);
    assert.ok(c.secrets.map.has(MARK));
  });
}

test('keyring.json is mode 600, in a folder made 700', async () => {
  const c = computer('closed');
  const old = process.umask(0o000);
  try { await c.window().find(); } finally { process.umask(old); }
  assert.deepStrictEqual([mode(c.dir), mode(c.keyringFile)], [0o700, 0o600]);
  fs.chmodSync(c.keyringFile, 0o644);
  await c.window('101').find();
  assert.strictEqual(mode(c.keyringFile), 0o600, 'one of an earlier start');
});

test('a keyring.json that is not of this start, or says something else, is not there', async () => {
  for (const text of ['', '{', 'null', '{"start":"99","state":"closed"}', '{"start":100,"state":"closed"}',
    '{"start":"100"}', '{"start":"100","state":"lasts"}']) {
    const c = computer();
    put(c.keyringFile, text);
    assert.strictEqual(await c.window().find(), 'nextStart', text);
    assert.strictEqual(c.asked, 1, text);
  }
});

test('a keyring.json that can\'t be written: the answer stays, in this window', async () => {
  for (const [answer, state] of [['closed', 'closed'], ['none', 'noKeyring']]) {
    const c = computer(answer);
    put(c.dir, 'a file where the folder would be');
    const a = c.window();
    assert.strictEqual(await a.find(), state);
    c.answer = 'open';
    assert.deepStrictEqual([await a.find(), a.state(), c.asked, c.secrets.map.size], [state, state, 1, 0]);
  }
});

// where VS Code keeps secrets in memory, each window has a memory of its own, and each store there is a notification
test('windows of one start that don\'t share their storage store one mark in all', async () => {
  for (const together of [false, true]) {
    const c = computer();
    const own = [secretsOf(), secretsOf(), secretsOf()];
    const [a, b, d] = own.map((secrets) => c.window('100', { secrets }));
    const found = together ? await Promise.all([a.find(), b.find(), d.find()]) : [await a.find(), await b.find(), await d.find()];
    assert.deepStrictEqual(found, ['nextStart', 'nextStart', 'nextStart'], String(together));
    assert.strictEqual(own.filter((s) => s.map.size).length, 1, String(together));
  }
});

test('the note is there before the mark is stored', async () => {
  const c = computer();
  let note;
  c.secrets.store = async () => { note = JSON.parse(fs.readFileSync(c.keyringFile, 'utf8')); };
  await c.window().find();
  assert.deepStrictEqual(note, { start: '100', state: 'nextStart' });
});

test('a note that can\'t be written doesn\'t hold up the mark', async () => {
  const c = computer();
  put(c.dir, 'a file where the folder would be');
  assert.strictEqual(await c.window().find(), 'nextStart');
  assert.ok(c.secrets.map.has(MARK));
});

test('a window that asked while another found the keyring closed stores nothing', async () => {
  const c = computer('closed');
  let answer;
  const asked = new Promise((resolve) => { answer = resolve; });
  const late = c.window('100', { askKeyring: () => asked }).find();
  assert.strictEqual(await c.window().find(), 'closed');
  answer('open');
  assert.strictEqual(await late, 'closed');
  assert.strictEqual(c.secrets.map.size, 0);
});

// process numbers come round again
test('a mark found by a later start lasts in every start after that', async (t) => {
  const c = computer();
  await c.window('100').find();
  const { id } = JSON.parse(c.secrets.map.get(MARK));
  const second = c.window('200');
  assert.deepStrictEqual([await second.find(), second.id()], ['lasts', id]);
  const stored = t.mock.method(c.secrets, 'store');
  const third = c.window('100');
  assert.deepStrictEqual([await third.find(), third.id()], ['lasts', id]);
  assert.strictEqual(stored.mock.callCount(), 0);
});

test('a mark that can\'t be stored anew still says lasts', async () => {
  const c = computer();
  await c.window('100').find();
  const { id } = JSON.parse(c.secrets.map.get(MARK));
  c.secrets.store = async () => { throw new Error('no'); };
  const later = c.window('200');
  assert.deepStrictEqual([await later.find(), later.state(), later.id()], ['lasts', 'lasts', id]);
});

// 7: only null says there is no keyring to ask
test('a question to the keyring that was left out is an error, and nothing is stored', async () => {
  const c = computer();
  await assert.rejects(c.window('100', { askKeyring: undefined }).find(), TypeError);
  assert.strictEqual(c.secrets.map.size, 0);
});

test('a mark that is gone, or is no mark, is made again with another id', async () => {
  const c = computer();
  await c.window().find();
  const first = JSON.parse(c.secrets.map.get(MARK)).id;
  const id = '0123456789abcdef';
  let starts = 100;
  for (const text of [undefined, '', '{', 'null', '{}', JSON.stringify({ id }), JSON.stringify({ start: '99' }),
    JSON.stringify({ id, start: 99 }), JSON.stringify({ id: 5, start: '99' }), JSON.stringify({ id: 'abc', start: '99' }),
    JSON.stringify({ id: id + '0', start: '99' }), JSON.stringify({ id: '0' + id, start: '99' }),
    JSON.stringify({ id: [id], start: '99' })]) {
    if (text === undefined) c.secrets.map.delete(MARK);
    else c.secrets.map.set(MARK, text);
    const start = String(++starts);
    assert.strictEqual(await c.window(start).find(), 'nextStart', String(text));
    const mark = JSON.parse(c.secrets.map.get(MARK));
    assert.strictEqual(mark.start, start);
    assert.notStrictEqual(mark.id, first);
    assert.notStrictEqual(mark.id, id);
  }
});

test('two calls at once ask once, and an answer is kept', async (t) => {
  const c = computer();
  const gets = t.mock.method(c.secrets, 'get');
  const stored = t.mock.method(c.secrets, 'store');
  const a = c.window();
  assert.deepStrictEqual(await Promise.all([a.find(), a.find()]), ['nextStart', 'nextStart']);
  assert.strictEqual(await a.find(), 'nextStart');
  assert.deepStrictEqual([c.asked, gets.mock.callCount(), stored.mock.callCount()], [1, 1, 1]);
});

test('a find that throws leaves no answer, and the next asks again', async (t) => {
  for (const name of ['get', 'store']) {
    const c = computer();
    const mocked = t.mock.method(c.secrets, name, async () => { throw new Error(name); });
    const a = c.window();
    const both = await Promise.allSettled([a.find(), a.find()]);
    assert.deepStrictEqual(both.map((r) => r.reason && r.reason.message), [name, name]);
    assert.deepStrictEqual([a.state(), a.id()], [null, null]);
    mocked.mock.restore();
    assert.strictEqual(await a.find(), 'nextStart', name);
    assert.ok(c.secrets.map.has(MARK), name);
  }
});

test('an entry is the sign-in and its file, under the file\'s key', async () => {
  const c = computer();
  const a = c.window();
  const file = path.join(dir(), 'jira.json');
  const signIn = { access_token: 'access-1', refresh_token: 'long-1' };
  assert.strictEqual(await a.entry(file), null);
  await a.keep(file, signIn);
  assert.deepStrictEqual([...c.secrets.map.keys()], [`agenticWorks.signIns.${fileKey(file)}`]);
  assert.deepStrictEqual(JSON.parse([...c.secrets.map.values()][0]), { file, signIn });
  assert.deepStrictEqual(await a.entry(file), { file, signIn });
  assert.deepStrictEqual(await a.entry(`${path.dirname(file)}/./x/../jira.json`), { file, signIn });
  await a.forget(file);
  assert.deepStrictEqual([await a.entry(file), c.secrets.map.size], [null, 0]);
});

test('an entry that isn\'t JSON, or is another file\'s, is null without a word', async (t) => {
  const c = computer();
  const file = path.join(dir(), 'jira.json');
  const said = ['log', 'warn', 'error'].map((name) => t.mock.method(console, name, () => {}));
  const signIn = { refresh_token: 'long-1' };
  for (const text of ['long-1', '{"refresh_token":"long-1"', 'null', '"long-1"', '{}', JSON.stringify({ signIn }),
    JSON.stringify({ file: 5, signIn }), JSON.stringify({ file: file + '.other', signIn }), JSON.stringify({ file }),
    JSON.stringify({ file, signIn: 'long-1' }), JSON.stringify({ file, signIn: null }), JSON.stringify({ file, signIn: [] })]) {
    c.secrets.map.set(`agenticWorks.signIns.${fileKey(file)}`, text);
    assert.strictEqual(await c.window().entry(file), null, text);
  }
  assert.deepStrictEqual(said.map((s) => s.mock.callCount()), [0, 0, 0]);
});

test('storage that can\'t be read throws from entry too', async () => {
  const c = computer();
  c.secrets.get = async () => { throw new Error('locked'); };
  await assert.rejects(c.window().entry('/nowhere/jira.json'), { message: 'locked' });
});
