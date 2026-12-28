'use strict';
require('./ownTemp');   // what this file makes in the temp folder goes as it ends
// What the keeper goes by (src/keeperRules.js, note 140): what it does with what it finds, when it tries again, and its
// records. What it then does, step by step, is in keeper.test.js.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileKey, readSignIn } = require('../src/keptFile');
const { createRecords, nextTry, hasIt, decide } = require('../src/keeperRules');

const MINUTE = 60e3;
const mode = (f) => fs.statSync(f).mode & 0o777;

// --- what it decides

const NOW = 1_800_000_000_000;
const RECORD = { file: '/acme/jira.json', id: 'i1', retry: null, renewedAt: 0, leftAlone: null };
const none = (state) => ({ state, text: null, data: null });
const file = (state, data) => ({ state, text: JSON.stringify(data), data });
const WHOLE = file('whole', { access_token: 'access-1', refresh_token: 'long-1', expires_at: NOW / 1000 + 3600 });
const BARE = file('bare', { cloud_id: 'c' });
const REWRITTEN = file('bare', { cloud_id: 'c', access_token: 'access-1' });
/** A kept file whose token has `left` seconds. */
const kept = (left, by = 'i1') => file('kept', { access_token: 'access-1', kept_by: { app: 'Acme Works', id: by }, expires_at: NOW / 1000 + left });
const NO_TOKEN = file('kept', { kept_by: { app: 'Acme Works', id: 'i1' }, expires_at: NOW / 1000 + 3600 });
const retry = (why, at, step = 0) => ({ record: { ...RECORD, retry: { why, step, at } } });
const ago = (ms) => ({ record: { ...RECORD, renewedAt: NOW - ms } });
const leftIn = (start) => ({ record: { ...RECORD, leftAlone: { start, why: "its file can't be written" } } });
const OFF = { on: false }, UNNAMED = { named: false }, NO_RECORD = { record: null }, BY_USER = { byUser: true };
const REFUSED = { refused: 'access-1' };

const decided = (found, ...changes) => decide(Object.assign(
  { found, record: RECORD, id: 'i1', on: true, named: true, start: '101', now: NOW, refused: undefined, byUser: undefined }, ...changes));

test('what is done with what is found', () => {
  const rows = [
    // signed out by deleting the file, or by its tool
    ['drop', none('gone')], ['nothing', none('gone'), NO_RECORD], ['drop', BARE], ['nothing', BARE, NO_RECORD],
    ['drop', none('gone'), OFF], ['drop', BARE, UNNAMED],
    // the hour's token alone, which may be the kept sign-in's
    ['rewritten', REWRITTEN], ['nothing', REWRITTEN, NO_RECORD], ['rewritten', REWRITTEN, OFF], ['rewritten', REWRITTEN, UNNAMED],
    ['nothing', REWRITTEN, retry('file', NOW + 1)], ['rewritten', REWRITTEN, retry('file', NOW)],
    ['rewritten', REWRITTEN, retry('unreachable', NOW + 1)], ['drop', BARE, retry('file', NOW + 1)],
    // another program may be writing it
    ['nothing', none('unread')], ['nothing', none('unread'), NO_RECORD], ['nothing', none('unread'), OFF],
    // a long-lived token in the file
    ['takeOver', WHOLE], ['takeOver', WHOLE, NO_RECORD], ['nothing', WHOLE, leftIn('101')], ['takeOver', WHOLE, leftIn('100')],
    ['drop', WHOLE, OFF], ['drop', WHOLE, UNNAMED], ['drop', WHOLE, OFF, leftIn('101')],
    ['nothing', WHOLE, OFF, NO_RECORD], ['nothing', WHOLE, UNNAMED, NO_RECORD],
    // kept here, and not to be any more
    ['putBack', kept(3600), OFF], ['putBack', kept(3600), UNNAMED], ['putBack', kept(3600), OFF, NO_RECORD], ['putBack', NO_TOKEN, OFF],
    ['nothing', kept(3600), OFF, retry('file', NOW + 1)], ['putBack', kept(3600), OFF, retry('file', NOW)],
    ['nothing', kept(3600), UNNAMED, retry('file', NOW + 1)], ['putBack', kept(3600), OFF, BY_USER, retry('file', NOW + 1)],
    ['putBack', kept(3600), OFF, retry('unreachable', NOW + 1)], ['putBack', kept(3600), OFF, retry('refused', NOW + 1)],
    // kept here, and due
    ['nothing', kept(601)], ['renew', kept(600)], ['renew', kept(-3600)], ['renew', NO_TOKEN],
    ['nothing', kept(601), NO_RECORD], ['renew', kept(600), NO_RECORD], ['nothing', kept(601), BY_USER],
    ['renew', NO_TOKEN, REFUSED], ['renew', NO_TOKEN, ago(59e3)],
    ['nothing', kept(600), retry('unreachable', NOW + 1)], ['nothing', NO_TOKEN, retry('refused', NOW + 1)],
    ['nothing', kept(600), retry('clock', NOW + 1)], ['nothing', kept(600), retry('file', NOW + 1)],
    ['renew', kept(600), retry('unreachable', NOW)], ['renew', NO_TOKEN, retry('refused', NOW)],
    ['renew', kept(600), retry('unreachable', NOW + 1), BY_USER], ['renew', NO_TOKEN, retry('refused', NOW + 1), BY_USER],
    // the storage may have a newer one than a file that couldn't be written
    ['renew', kept(3600), retry('file', NOW)], ['nothing', kept(3600), retry('file', NOW + 1)], ['renew', kept(3600), retry('file', NOW + 1), BY_USER],
    ['nothing', kept(3600), retry('unreachable', NOW)], ['nothing', kept(3600), retry('clock', NOW)],
    // its token was refused before its time
    ['renew', kept(3600), REFUSED], ['nothing', kept(3600), REFUSED, ago(59e3)], ['renew', kept(3600), REFUSED, ago(60e3)],
    ['renew', kept(3600), REFUSED, NO_RECORD], ['nothing', kept(3600), { refused: 'access-0' }], ['renew', kept(600), REFUSED, ago(59e3)],
    ['nothing', kept(3600), REFUSED, retry('unreachable', NOW + 1)], ['renew', kept(3600), REFUSED, retry('unreachable', NOW + 1), BY_USER],
    // kept by the storage as it was before it was reset
    ['lost', kept(3600), { id: 'i2' }], ['lost', kept(3600), { id: 'i2' }, OFF], ['lost', NO_TOKEN, { id: 'i2' }, UNNAMED],
    // kept by another install
    ['drop', kept(3600, 'i9')], ['nothing', kept(3600, 'i9'), NO_RECORD], ['drop', kept(-1, 'i9'), OFF],
  ];
  for (const [answer, found, ...changes] of rows) {
    assert.strictEqual(decided(found, ...changes), answer, JSON.stringify([found, ...changes]));
    assert.strictEqual(decided(found, ...changes, { id: null }), 'nothing', `the storage isn't known to last: ${JSON.stringify([found, ...changes])}`);
  }
});

test('which sign-in a file has', () => {
  const at = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'keeper-')), 'jira.json');
  const rest = { token_type: 'Bearer', cloud_id: 'c', expires_at: 1_800_003_600 }, by = { kept_by: { app: 'Acme Studio', id: 'i9' } };
  const S = { ...rest, access_token: 'access-1', refresh_token: 'long-1' };
  const rows = [
    ['whole', S, true], ['another long-lived one', { ...S, refresh_token: 'long-2' }, false], ['another token', { ...S, access_token: 'access-2' }, false],
    ['kept', { ...rest, ...by, access_token: 'access-1' }, true], ['kept, with another token', { ...rest, ...by, access_token: 'access-2' }, false],
    ['kept, its token taken out', { ...rest, ...by }, true], ['another one\'s', { ...rest, ...by, cloud_id: 'd' }, false],
    ['one that says no end', { token_type: 'Bearer', cloud_id: 'c', ...by }, false],
    // by a program that knows only some of its keys: its token tells, and without one it is signed out
    ['rewritten', { ...rest, access_token: 'access-1' }, true], ['with less', { access_token: 'access-1' }, true],
    ['with another key', { access_token: 'access-1', refresh_token: null, seen: 5 }, true],
    ['rewritten, with another token', { ...rest, access_token: 'access-2' }, false],
    ['signed out', rest, false], ['with an empty token', { ...rest, access_token: '' }, false], ['empty', {}, false],
    ['half a text', '{"access_token":"access-1"', false],
  ];
  assert.strictEqual(hasIt(readSignIn(at), S), false, 'no file');
  for (const [name, data, has] of rows) {
    fs.writeFileSync(at, typeof data === 'string' ? data : JSON.stringify(data));
    assert.strictEqual(hasIt(readSignIn(at), S), has, name);
  }
});

test('a clock that was set back holds nothing up for hours', () => {
  const FIVE_HOURS = 5 * 60 * MINUTE;
  for (const [why, step, gap] of [['unreachable', 0, 5e3], ['file', 2, 35e3], ['clock', 9, 295e3], ['refused', 4, 60 * MINUTE]]) {
    assert.strictEqual(decided(kept(600), retry(why, NOW + gap, step)), 'nothing', `${why}: within its own gap`);
    assert.strictEqual(decided(kept(600), retry(why, NOW + gap + 1, step)), 'renew', `${why}: longer than it was ever to wait`);
  }
  assert.strictEqual(decided(kept(3600), REFUSED, ago(-FIVE_HOURS)), 'renew');
});

test('the gaps between tries', () => {
  const seconds = (why, n) => {
    const out = [];
    for (let at = NOW, last = null; out.length < n; at = last.at) { last = nextTry(last, why, at); out.push((last.at - at) / 1e3); }
    return out;
  };
  for (const why of ['unreachable', 'file', 'clock']) assert.deepStrictEqual(seconds(why, 8), [5, 15, 35, 55, 115, 295, 295, 295], why);
  assert.deepStrictEqual(seconds('refused', 7), [300, 600, 1200, 2400, 3600, 3600, 3600]);
  const third = nextTry(nextTry(nextTry(null, 'unreachable', NOW), 'unreachable', NOW), 'unreachable', NOW);
  assert.deepStrictEqual(nextTry(third, 'refused', NOW), nextTry(null, 'refused', NOW), 'another why starts at the first gap');
  assert.deepStrictEqual(nextTry(third, 'file', NOW), { why: 'file', step: 0, at: NOW + 5e3 });
});

// --- its records

const folder = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'keeper-')), 'sign-ins');
const at = (dir, f) => path.join(dir, `${fileKey(f)}.json`);

test('a record is what the last writings said, in a file of its own', () => {
  const dir = folder(), records = createRecords(dir), jira = '/acme/jira.json', other = '/acme/other.json';
  assert.deepStrictEqual([records.all(), records.read(jira)], [[], null]);
  records.drop(jira);
  assert.ok(!fs.existsSync(dir), 'nothing is made to look, or to drop what is not there');

  records.write(jira, { id: 'i1' });
  assert.deepStrictEqual(records.read(jira), { file: jira, id: 'i1', retry: null, renewedAt: 0, leftAlone: null });
  records.write(jira, { retry: { why: 'file', step: 0, at: 5 }, renewedAt: 4 });
  records.write(jira, { leftAlone: { start: '101', why: 'x' } });
  const record = { file: jira, id: 'i1', retry: { why: 'file', step: 0, at: 5 }, renewedAt: 4, leftAlone: { start: '101', why: 'x' } };
  assert.deepStrictEqual(records.read(jira), record);
  records.write(other, { id: 'i2' });
  assert.deepStrictEqual(createRecords(dir).all().map((r) => r.file).sort(), [jira, other], 'another window reads them too');
  assert.deepStrictEqual(createRecords(dir).read(jira), record);
  assert.deepStrictEqual(fs.readdirSync(dir).sort(), [`${fileKey(jira)}.json`, `${fileKey(other)}.json`].sort(), 'and nothing beside them');
  records.drop(jira);
  assert.deepStrictEqual([records.read(jira), records.all().length, fs.readdirSync(dir)], [null, 1, [`${fileKey(other)}.json`]]);
});

test('the folder of the records is the user\'s alone, and so is each of them', () => {
  const dir = folder(), records = createRecords(dir), old = process.umask(0);
  try { records.write('/acme/jira.json', { id: 'i1' }); records.write('/acme/jira.json', { renewedAt: 1 }); } finally { process.umask(old); }
  assert.deepStrictEqual([mode(dir), mode(at(dir, '/acme/jira.json'))], [0o700, 0o600]);
});

test('what can\'t be read is no record, and neither is any other file there', () => {
  const dir = folder(), records = createRecords(dir), jira = '/acme/jira.json';
  records.write(jira, { id: 'i1' });
  const text = fs.readFileSync(at(dir, jira), 'utf8');
  fs.writeFileSync(path.join(dir, 'keyring.json'), '{"start":"100","state":"closed"}');
  fs.writeFileSync(path.join(dir, 'copy.json'), text);
  fs.writeFileSync(at(dir, '/acme/other.json'), text);
  fs.mkdirSync(path.join(dir, 'folder.json'));
  assert.deepStrictEqual(records.all().map((r) => r.file), [jira]);
  assert.strictEqual(records.read('/acme/other.json'), null, 'the record of another file');
  for (const bad of ['', '{', 'null', '5', '[]', '{}', '{"file":5}']) {
    fs.writeFileSync(at(dir, jira), bad);
    assert.deepStrictEqual([records.read(jira), records.all()], [null, []], bad);
  }
  records.write(jira, { id: 'i2' });
  assert.strictEqual(records.read(jira).id, 'i2', 'and it can be written again');
});

test('a record that lacks something, as another version\'s may, has there what a new one starts with', () => {
  const dir = folder(), records = createRecords(dir), jira = '/acme/jira.json';
  const start = { id: null, retry: null, renewedAt: 0, leftAlone: null };
  const whole = { file: jira, id: 'i1', retry: { why: 'file', step: 0, at: 5 }, renewedAt: 4, leftAlone: { start: '101', why: 'x' } };
  records.write(jira, {});
  assert.deepStrictEqual(records.read(jira), { file: jira, ...start });
  for (const name of Object.keys(start)) {
    const { [name]: _, ...rest } = whole, filled = { ...whole, [name]: start[name] };
    fs.writeFileSync(at(dir, jira), JSON.stringify(rest));
    assert.deepStrictEqual([records.read(jira), records.all()], [filled, [filled]], name);
  }
});

test('a record is replaced whole: one that can\'t be written leaves the old one', (t) => {
  const dir = folder(), records = createRecords(dir), jira = '/acme/jira.json';
  records.write(jira, { id: 'i1' });
  const { writeFileSync } = fs;
  const full = t.mock.method(fs, 'writeFileSync', (to) => { writeFileSync(to, ''); throw Object.assign(new Error('full'), { code: 'ENOSPC' }); });
  assert.throws(() => records.write(jira, { id: 'i2' }), { code: 'ENOSPC' });
  full.mock.restore();
  assert.strictEqual(records.read(jira).id, 'i1');
  records.drop(jira);
  assert.deepStrictEqual(fs.readdirSync(dir), [], 'what the failed writing left goes with it');
});
