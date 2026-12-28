'use strict';
require('./ownTemp');   // what this file makes in the temp folder goes as it ends
// A company tool's sign-in file (src/keptFile.js, note 140): what state it is in, its other forms, and replacing it
// whole while other programs read and write it.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileKey, readSignIn, endsAt, wholeOf, keptForm, refusedForm, signedOutForm, replaceFile, dropLeftover, hasBoth } = require('../src/keptFile');

const S = { access_token: 'access-1', refresh_token: 'long-1', cloud_id: 'c' };
const K = { app: 'Acme Works', id: 'i1' };
const J = (exp) => 'h.' + Buffer.from(JSON.stringify({ exp })).toString('base64url') + '.s';

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'kept-'));
const put = (text, mode = 0o600) => {
  const file = path.join(dir(), 'sign-in.json');
  fs.writeFileSync(file, text);
  fs.chmodSync(file, mode);
  return file;
};
const read = (f) => fs.readFileSync(f, 'utf8');
const mode = (f) => fs.statSync(f).mode & 0o777;
const listing = (f) => fs.readdirSync(path.dirname(f)).sort();

test('a file key is 16 hex digits of the SHA-256 of the resolved path', () => {
  const file = path.resolve('a/sign-in.json');
  assert.strictEqual(fileKey(file), crypto.createHash('sha256').update(file).digest('hex').slice(0, 16));
  assert.strictEqual(fileKey('a/b/../sign-in.json'), fileKey(file));
  assert.notStrictEqual(fileKey('b/sign-in.json'), fileKey(file));
});

test('the states of a file that is read', () => {
  const state = (data) => {
    const text = JSON.stringify(data);
    const got = readSignIn(put(text));
    assert.deepStrictEqual([got.text, got.data], [text, data]);
    return got.state;
  };
  assert.strictEqual(state(S), 'whole');
  assert.strictEqual(state({ ...S, kept_by: K }), 'whole', 'a tool that wrote into the kept form');
  assert.strictEqual(state(keptForm(S, K)), 'kept');
  assert.strictEqual(state({ kept_by: K }), 'kept');
  assert.strictEqual(state({ ...S, refresh_token: '' }), 'bare');
  assert.strictEqual(state({ ...S, access_token: '' }), 'bare');
  assert.strictEqual(state({ access_token: 'access-1' }), 'bare');
  assert.strictEqual(state({ refresh_token: 'long-1' }), 'bare');
  assert.strictEqual(state({ ...S, access_token: 5 }), 'bare');
  assert.strictEqual(state({ ...S, refresh_token: true }), 'bare');
  assert.strictEqual(state({ kept_by: 'x' }), 'bare');
  assert.strictEqual(state({ kept_by: null }), 'bare');
  assert.strictEqual(state({ kept_by: { app: 'Acme Works' } }), 'bare');
  assert.strictEqual(state({ kept_by: { id: '' } }), 'bare');
  assert.strictEqual(state({ kept_by: { id: 5 } }), 'bare');
  assert.strictEqual(state({}), 'bare');
});

test('a sign-in has both tokens when each is a text', () => {
  assert.strictEqual(hasBoth(S), true);
  for (const x of [null, undefined, 'access-1', 7, [], Object.assign([], S), {}, { ...S, access_token: '' }, { ...S, refresh_token: 7 }]) {
    assert.strictEqual(hasBoth(x), false, JSON.stringify(x));
  }
});

test('a file that is not there is gone, and nothing else is', () => {
  const none = { state: 'gone', text: null, data: null };
  assert.deepStrictEqual(readSignIn(path.join(dir(), 'sign-in.json')), none);
});

test('a file that can\'t be read, or is no JSON object, is unread', () => {
  const unread = { state: 'unread', text: null, data: null };
  for (const text of ['', '{"access_token": "access-1", "refr', '[1]', 'null', '5', '"x"']) {
    assert.deepStrictEqual(readSignIn(put(text)), unread, JSON.stringify(text));
  }
  assert.deepStrictEqual(readSignIn(dir()), unread, 'a folder in its place');
  assert.deepStrictEqual(readSignIn(path.join(put('{}'), 'sign-in.json')), unread, 'ENOTDIR is not ENOENT');
});

test('the forms keep every other key, in its order', () => {
  assert.deepStrictEqual(Object.entries(keptForm(S, K)),
    [['access_token', 'access-1'], ['kept_by', { app: 'Acme Works', id: 'i1' }], ['cloud_id', 'c']]);
  assert.deepStrictEqual(refusedForm(keptForm(S, K)), { kept_by: K, cloud_id: 'c' });
  assert.deepStrictEqual(refusedForm({ ...S, kept_by: K }), { cloud_id: 'c', kept_by: K });
  assert.deepStrictEqual(signedOutForm(keptForm(S, K)), { cloud_id: 'c' });
  assert.deepStrictEqual(signedOutForm({ ...S, kept_by: K }), { cloud_id: 'c' });
  assert.deepStrictEqual(wholeOf({ ...S, kept_by: K }), S, 'a tool that wrote into the kept form');
});

test('the kept form has one kept_by, where the long-lived token was', () => {
  const old = { app: 'Acme Works', id: 'i0' };
  assert.deepStrictEqual(Object.entries(keptForm({ kept_by: old, ...S }, K)),
    [['access_token', 'access-1'], ['kept_by', K], ['cloud_id', 'c']]);
});

test('the forms change nothing they are given', () => {
  const data = Object.freeze({ ...S, kept_by: Object.freeze({ ...K }) });
  for (const form of [wholeOf, refusedForm, signedOutForm, (d) => keptForm(d, K)]) assert.notStrictEqual(form(data), data);
  const to = { ...K };
  assert.notStrictEqual(keptForm(S, to).kept_by, to);
  assert.deepStrictEqual(S, { access_token: 'access-1', refresh_token: 'long-1', cloud_id: 'c' });
});

test('when the hour\'s token ends', () => {
  assert.deepStrictEqual([{ expires_at: 1800000000, access_token: J(5) }, { expires_at: 1800000000000, access_token: J(5) },
    { access_token: J(5) }, { access_token: 'access-1' }, { expires_at: '5', access_token: 'access-1' }].map(endsAt), [1800000000, 5, 5, null, null]);
  assert.strictEqual(endsAt({ expires_at: 1e11, access_token: J(5) }), 5, 'milliseconds from there on');
  for (const expires_at of [NaN, -Infinity, Infinity, null]) assert.strictEqual(endsAt({ expires_at, access_token: J(5) }), 5);
});

test('anything malformed has no end, and throws nothing', () => {
  const part = (text) => 'h.' + Buffer.from(text).toString('base64url') + '.s';
  for (const access_token of [undefined, 5, {}, '', 'a.b.c', part('null'), part('5'), part('{}'), part('{"exp":"5"}'),
    part('{"exp":1e999}'), J(5).slice(0, -2), J(5) + '.more']) {
    assert.strictEqual(endsAt({ access_token }), null, String(access_token));
  }
  for (const signIn of [null, undefined]) assert.strictEqual(endsAt(signIn), null);
});

test('a file is replaced with two-space JSON and a newline, mode 600', () => {
  const file = put('{}', 0o644);
  const text = replaceFile(file, S, '{}');
  assert.strictEqual(text, JSON.stringify(S, null, 2) + '\n');
  assert.strictEqual(read(file), text);
  assert.strictEqual(mode(file), 0o600);
  assert.deepStrictEqual(listing(file), ['sign-in.json']);
});

test('mode 600 also under a umask that takes the owner\'s write away', () => {
  const file = put('{}');
  const old = process.umask(0o277);
  try { replaceFile(file, S, '{}'); } finally { process.umask(old); }
  assert.strictEqual(mode(file), 0o600);
});

test('a link stays a link', () => {
  const target = put('{}');
  const link = path.join(dir(), 'link.json');
  fs.symlinkSync(target, link);
  replaceFile(link, S, '{}');
  assert.ok(fs.lstatSync(link).isSymbolicLink());
  assert.deepStrictEqual(JSON.parse(read(target)), S);
  assert.deepStrictEqual(listing(link), ['link.json']);
  assert.deepStrictEqual(listing(target), ['sign-in.json']);
});

test('the temporary file is flushed, then renamed, from one hidden name beside the file', (t) => {
  const file = put('{}');
  const calls = [];
  const { fsyncSync, renameSync } = fs;
  t.mock.method(fs, 'fsyncSync', (fd) => { calls.push(['fsync', fs.fstatSync(fd).size]); fsyncSync(fd); });
  t.mock.method(fs, 'renameSync', (from, to) => { calls.push(['rename', from, to]); renameSync(from, to); });
  const text = replaceFile(file, S, '{}');
  const size = text.length;
  replaceFile(file, S, text);
  const real = fs.realpathSync(file);
  const rename = ['rename', path.join(path.dirname(real), '.sign-in.json.keeper.tmp'), real];
  assert.deepStrictEqual(calls, [['fsync', size], rename, ['fsync', size], rename]);
});

test('a temporary file that was left is removed first, whatever it is', () => {
  const file = put('{}');
  const tmp = path.join(path.dirname(file), '.sign-in.json.keeper.tmp');
  fs.writeFileSync(tmp, 'half', { mode: 0o400 });
  replaceFile(file, S, '{}');
  assert.deepStrictEqual(listing(file), ['sign-in.json']);
  const other = put('other');
  fs.symlinkSync(other, tmp);
  replaceFile(file, S, read(file));
  assert.strictEqual(read(other), 'other');
  assert.deepStrictEqual(listing(file), ['sign-in.json']);
});

test('one made by another writer in that moment is neither written into nor removed', (t) => {
  const file = put('{}');
  const tmp = path.join(path.dirname(file), '.sign-in.json.keeper.tmp');
  const { rmSync } = fs;
  t.mock.method(fs, 'rmSync', (p, options) => { rmSync(p, options); fs.writeFileSync(tmp, 'theirs'); });
  assert.throws(() => replaceFile(file, S, '{}'), { code: 'EEXIST' });
  assert.strictEqual(read(tmp), 'theirs');
  assert.strictEqual(read(file), '{}');
});

test('a file that is not there is not made, and the answer is null', () => {
  const file = path.join(dir(), 'sign-in.json');
  assert.strictEqual(replaceFile(file, S, '{}'), null);
  assert.deepStrictEqual(listing(file), []);
  const link = path.join(dir(), 'link.json');
  fs.symlinkSync(file, link);
  assert.strictEqual(replaceFile(link, S, '{}'), null);
  assert.deepStrictEqual(listing(file), []);
  assert.deepStrictEqual(listing(link), ['link.json']);
});

test('any other failure to find the file throws', () => {
  assert.throws(() => replaceFile(path.join(put('{}'), 'sign-in.json'), S, '{}'), { code: 'ENOTDIR' });
});

// what another program does while the new file is being written: after the flush, before the rename
const meanwhile = (t, fn) => {
  const { fsyncSync } = fs;
  t.mock.method(fs, 'fsyncSync', (fd) => { fsyncSync(fd); fn(); });
};
const NEW = '{"access_token":"access-2","refresh_token":"long-2"}';

test('a new sign-in written meanwhile stays, byte for byte', (t) => {
  const file = put('{}');
  meanwhile(t, () => fs.writeFileSync(file, NEW));
  assert.strictEqual(replaceFile(file, S, '{}'), null);
  assert.strictEqual(read(file), NEW);
  assert.deepStrictEqual(listing(file), ['sign-in.json']);
});

test('so does one that another program renamed into place', (t) => {
  const file = put('{}');
  const theirs = put(NEW);
  meanwhile(t, () => fs.renameSync(theirs, file));
  assert.strictEqual(replaceFile(file, S, '{}'), null);
  assert.strictEqual(read(file), NEW);
  assert.deepStrictEqual(listing(file), ['sign-in.json']);
});

test('a file that isn\'t what was read from the start is left as it is', () => {
  const file = put(NEW);
  for (const was of ['{}', NEW + '\n', null, undefined]) assert.strictEqual(replaceFile(file, S, was), null);
  assert.strictEqual(read(file), NEW);
  assert.deepStrictEqual(listing(file), ['sign-in.json']);
});

test('a file deleted meanwhile is not brought back', (t) => {
  const file = put('{}');
  meanwhile(t, () => fs.rmSync(file));
  assert.strictEqual(replaceFile(file, S, '{}'), null);
  assert.deepStrictEqual(listing(file), []);
});

test('nor where the link to it is deleted meanwhile', (t) => {
  const target = put('{}');
  const link = path.join(dir(), 'link.json');
  fs.symlinkSync(target, link);
  meanwhile(t, () => fs.rmSync(link));
  assert.strictEqual(replaceFile(link, S, '{}'), null);
  assert.strictEqual(read(target), '{}');
  assert.deepStrictEqual(listing(target), ['sign-in.json']);
});

test('nor the target of a link, deleted meanwhile', (t) => {
  const target = put('{}');
  const link = path.join(dir(), 'link.json');
  fs.symlinkSync(target, link);
  meanwhile(t, () => fs.rmSync(target));
  assert.strictEqual(replaceFile(link, S, '{}'), null);
  assert.deepStrictEqual(listing(target), []);
});

test('a file that can\'t be read again meanwhile throws, and is left as it is', (t) => {
  const file = put('{}');
  meanwhile(t, () => { fs.rmSync(file); fs.mkdirSync(file); });
  assert.throws(() => replaceFile(file, S, '{}'), { code: 'EISDIR' });
  assert.deepStrictEqual(listing(file), ['sign-in.json']);
});

test('a temporary file that has gone before the rename is a failure', (t) => {
  const file = put('{}');
  meanwhile(t, () => fs.rmSync(path.join(path.dirname(file), '.sign-in.json.keeper.tmp')));
  assert.throws(() => replaceFile(file, S, '{}'), { code: 'ENOENT' });
  assert.strictEqual(read(file), '{}');
});

test('the temporary file of a link is beside its target', (t) => {
  const target = put('{}');
  const link = path.join(dir(), 'link.json');
  fs.symlinkSync(target, link);
  const seen = [];
  meanwhile(t, () => seen.push(listing(target), listing(link)));
  replaceFile(link, S, '{}');
  assert.deepStrictEqual(seen, [['.sign-in.json.keeper.tmp', 'sign-in.json'], ['link.json']]);
});

test('the temporary file is made with mode 600, not only given it after', (t) => {
  const file = put('{}');
  const { fchmodSync } = fs;
  const seen = [];
  t.mock.method(fs, 'fchmodSync', (fd, m) => { seen.push(fs.fstatSync(fd).mode & 0o777); fchmodSync(fd, m); });
  const old = process.umask(0o022);
  try { replaceFile(file, S, '{}'); } finally { process.umask(old); }
  assert.deepStrictEqual(seen, [0o600]);
});

test('the temporary file\'s descriptor is closed', (t) => {
  const file = put('{}');
  const { openSync, closeSync } = fs;
  const opened = [];
  const closed = [];
  t.mock.method(fs, 'openSync', (...args) => { const fd = openSync(...args); opened.push(fd); return fd; });
  t.mock.method(fs, 'closeSync', (fd) => { closed.push(fd); closeSync(fd); });
  replaceFile(file, S, '{}');
  assert.strictEqual(opened.length, 1);
  assert.deepStrictEqual(closed, opened);
});

test('a clean-up that fails too does not hide the first error', (t) => {
  const file = put('{}');
  const error = new Error('first');
  const { rmSync } = fs;
  let removals = 0;
  t.mock.method(fs, 'fsyncSync', () => { throw error; });
  t.mock.method(fs, 'rmSync', (p, options) => {
    if (++removals > 1) throw new Error('second');
    rmSync(p, options);
  });
  assert.throws(() => replaceFile(file, S, '{}'), (e) => e === error);
  assert.strictEqual(removals, 2);
});

test('a failure leaves no temporary file and the old file as it was, and is thrown as it is', (t) => {
  for (const name of ['fchmodSync', 'writeFileSync', 'fsyncSync', 'renameSync']) {
    const file = put('{}');
    const error = new Error(name);
    const mocked = t.mock.method(fs, name, () => { throw error; });
    assert.throws(() => replaceFile(file, S, '{}'), (e) => e === error, name);
    mocked.mock.restore();
    assert.strictEqual(read(file), '{}', name);
    assert.deepStrictEqual(listing(file), ['sign-in.json'], name);
  }
});

test('a folder that can\'t be written', { skip: process.getuid && process.getuid() === 0 }, () => {
  const file = put('{}');
  fs.chmodSync(path.dirname(file), 0o500);
  try {
    assert.throws(() => replaceFile(file, S, '{}'), { code: 'EACCES' });
    assert.strictEqual(read(file), '{}');
    assert.deepStrictEqual(listing(file), ['sign-in.json']);
  } finally {
    fs.chmodSync(path.dirname(file), 0o700);
  }
});

// --- what a crash left of a writing

/** A crash came before the rename, so that the new file is still there, with the whole sign-in in it. */
const LEFT = '.sign-in.json.keeper.tmp';
const crashedAt = (file) => { fs.writeFileSync(path.join(path.dirname(file), LEFT), JSON.stringify(S)); return file; };

test('what a crash left beside a file goes, and nothing else does', () => {
  const file = crashedAt(put('{}'));
  for (const found of ['it is there', 'none is there']) {
    dropLeftover(file);
    assert.deepStrictEqual([listing(file), read(file)], [['sign-in.json'], '{}'], found);
  }
});

test('so does what it left beside the target of a link', () => {
  const target = crashedAt(put('{}'));
  const link = path.join(dir(), 'link.json');
  fs.symlinkSync(target, link);
  dropLeftover(link);
  assert.deepStrictEqual([listing(target), listing(link)], [['sign-in.json'], ['link.json']]);
});

test('and what it left beside a file that has gone itself', () => {
  const file = crashedAt(put('{}'));
  fs.rmSync(file);
  dropLeftover(file);
  assert.deepStrictEqual(listing(file), []);
});

test('it is no error where there can be none', () => {
  const file = put('{}');
  dropLeftover(path.join(file, 'sign-in.json'));   // its folder is a file
  assert.strictEqual(read(file), '{}');
  fs.rmSync(path.dirname(file), { recursive: true });
  dropLeftover(file);
  assert.strictEqual(fs.existsSync(path.dirname(file)), false, 'its folder has gone, and stays so');
});

test('nor where it can\'t be removed', { skip: process.getuid && process.getuid() === 0 }, () => {
  const file = crashedAt(put('{}'));
  fs.chmodSync(path.dirname(file), 0o500);
  try { dropLeftover(file); } finally { fs.chmodSync(path.dirname(file), 0o700); }
  assert.deepStrictEqual(listing(file), [LEFT, 'sign-in.json']);
});
