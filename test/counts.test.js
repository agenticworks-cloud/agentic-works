'use strict';
// Needs you's counts (parts/*/src/counts.js, the same bytes in four parts): by day, once across windows.
require('./ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createCounts, dayOf, KEEP_DAYS } = require('../parts/teams/src/counts');

const DAY = 86400000;
const NOON = new Date(2026, 11, 18, 12, 0).getTime();   // local noon, clear of a DST change at midnight
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'counts-'));
const make = (dir, clock = { t: NOON }) => ({ c: createCounts({ dir, now: () => clock.t }), clock });
const today = dayOf(NOON);

function filesUnder(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    out.push(p);
    if (e.isDirectory()) out.push(...filesUnder(p));
  }
  return out;
}

test('dayOf is local time, and KEEP_DAYS is 90', () => {
  assert.strictEqual(dayOf(NOON), '2026-12-18');
  assert.strictEqual(dayOf(new Date(2026, 0, 5, 0, 1).getTime()), '2026-01-05');
  assert.strictEqual(KEEP_DAYS, 90);
});

test('a key counts once a day across windows', () => {
  const dir = tmp();
  const a = make(dir).c;
  assert.strictEqual(a.add('teams.oneOnOne.in', 'chat:1|T'), true);
  assert.strictEqual(a.add('teams.oneOnOne.in', 'chat:1|T'), false);
  const b = make(dir).c;
  assert.strictEqual(b.add('teams.oneOnOne.in', 'chat:1|T'), false);
  assert.strictEqual(b.add('teams.oneOnOne.in', 'chat:2|T'), true);
  assert.strictEqual(a.read()[today]['teams.oneOnOne.in'], 2);
});

test('without a key each call counts', () => {
  const { c } = make(tmp());
  for (let i = 0; i < 3; i += 1) assert.strictEqual(c.add('runs.teams.reason'), true);
  assert.strictEqual(c.read()[today]['runs.teams.reason'], 3);
});

test('total adds the names that start with the prefix', () => {
  const { c } = make(tmp());
  c.add('runs.teams.reason'); c.add('runs.email.talk'); c.add('runs.email.talk'); c.add('capped.14', 'capped');
  assert.strictEqual(c.total('runs.'), 3);
  assert.strictEqual(c.total('capped.'), 1);
  assert.strictEqual(c.total('nothing.'), 0);
});

test('once is true for the first call of the day across windows, and true the next day', () => {
  const dir = tmp();
  const { c, clock } = make(dir);
  assert.strictEqual(c.once('x'), true);
  assert.strictEqual(c.once('x'), false);
  assert.strictEqual(make(dir).c.once('x'), false);
  assert.ok(!('_once' in (c.read()[today] || {})));
  clock.t += DAY;
  assert.strictEqual(c.once('x'), true);
  assert.deepStrictEqual(Object.keys(c.read()).filter((d) => c.read()[d]._once), []);
});

test('a day on, an add rolls the day before up into <day>.json and removes its folder', () => {
  const dir = tmp();
  const { c, clock } = make(dir);
  c.add('a.b', 'k1'); c.add('a.b', 'k2'); c.add('a.c');
  clock.t += DAY;
  c.add('a.b', 'k1');
  const prev = dayOf(NOON);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, `${prev}.json`), 'utf8')),
    { day: prev, counts: { 'a.b': 2, 'a.c': 1 } });
  assert.strictEqual(fs.existsSync(path.join(dir, 'days', prev)), false);
  assert.strictEqual(fs.statSync(path.join(dir, `${prev}.json`)).mode & 0o777, 0o600);
  assert.strictEqual(fs.statSync(path.join(dir, 'days')).mode & 0o777, 0o700);
  assert.deepStrictEqual(c.read(), { [prev]: { 'a.b': 2, 'a.c': 1 }, [dayOf(clock.t)]: { 'a.b': 1 } });
  assert.deepStrictEqual(fs.readdirSync(dir).filter((n) => n.endsWith('.tmp')), []);
});

test('a <day>.json already there stays as it was, and the folder is removed', () => {
  const dir = tmp();
  const { c, clock } = make(dir);
  c.add('a.b', 'k1');
  const prev = today;
  fs.writeFileSync(path.join(dir, `${prev}.json`), JSON.stringify({ day: prev, counts: { 'a.b': 7 } }));
  clock.t += DAY;
  assert.strictEqual(c.read()[prev]['a.b'], 7);
  assert.strictEqual(fs.existsSync(path.join(dir, 'days', prev)), false);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, `${prev}.json`), 'utf8')).counts, { 'a.b': 7 });
  assert.deepStrictEqual(fs.readdirSync(dir).filter((n) => n.endsWith('.tmp')), []);
});

test('a day 91 days back is removed, one 90 back is kept, in both forms', () => {
  const dir = tmp();
  const { c } = make(dir);
  const d91 = dayOf(NOON - 91 * DAY);
  const d90 = dayOf(NOON - 90 * DAY);
  for (const d of [d91, d90]) {
    fs.writeFileSync(path.join(dir, `${d}.json`), JSON.stringify({ day: d, counts: { 'a.b': 1 } }));
  }
  const f91 = dayOf(NOON - 92 * DAY);
  fs.mkdirSync(path.join(dir, 'days', f91, 'a.b'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'days', f91, 'a.b', 'x'), '');
  const r = c.read();
  assert.deepStrictEqual(Object.keys(r), [d90]);
  assert.strictEqual(fs.existsSync(path.join(dir, `${d91}.json`)), false);
  assert.strictEqual(fs.existsSync(path.join(dir, `${d90}.json`)), true);
  assert.strictEqual(fs.existsSync(path.join(dir, 'days', f91)), false);
});

test('read rolls up each call: a past-day folder that appears after the window entered today', () => {
  const dir = tmp();
  const { c } = make(dir);
  c.add('a.c');
  const past = dayOf(NOON - DAY);
  fs.mkdirSync(path.join(dir, 'days', past, 'a.b'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'days', past, 'a.b', 'x'), '');
  assert.deepStrictEqual(c.read(), { [past]: { 'a.b': 1 }, [today]: { 'a.c': 1 } });
  assert.strictEqual(fs.existsSync(path.join(dir, `${past}.json`)), true);
  assert.strictEqual(fs.existsSync(path.join(dir, 'days', past)), false);
});

test('other files in dir are left alone', () => {
  const dir = tmp();
  const { c } = make(dir);
  fs.writeFileSync(path.join(dir, 'cc-read.json'), '{"x":1}');
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'hi');
  c.add('a.b'); c.read();
  assert.strictEqual(fs.readFileSync(path.join(dir, 'cc-read.json'), 'utf8'), '{"x":1}');
  assert.strictEqual(fs.readFileSync(path.join(dir, 'notes.txt'), 'utf8'), 'hi');
  assert.deepStrictEqual(Object.keys(c.read()), [today]);
});

test('a key is in no file name or content', () => {
  const dir = tmp();
  const { c } = make(dir);
  const key = 'ana.silva@example.com|x';
  assert.strictEqual(c.add('email.toYou.in', key), true);
  c.once(key);
  for (const p of filesUnder(dir)) {
    assert.ok(!p.includes('ana.silva'), p);
    if (fs.statSync(p).isFile()) assert.ok(!fs.readFileSync(p, 'utf8').includes('ana.silva'), p);
  }
});

test('dir a file: add false, total 0, read {}, nothing throws', () => {
  const file = path.join(tmp(), 'f');
  fs.writeFileSync(file, 'x');
  const { c } = make(file);
  assert.strictEqual(c.add('a.b', 'k'), false);
  assert.strictEqual(c.add('a.b'), false);
  assert.strictEqual(c.once('x'), false);
  assert.strictEqual(c.total('a.'), 0);
  assert.deepStrictEqual(c.read(), {});
});

test('a bad name is refused and nothing is made', () => {
  const dir = path.join(tmp(), 'counts');
  const { c } = make(dir);
  for (const n of ['Bad Name', '../x', '', '1a', '_once', 'a/b', undefined, 5]) {
    assert.strictEqual(c.add(n, 'k'), false);
  }
  assert.strictEqual(fs.existsSync(dir), false);
});

test('the copies are byte for byte the same', () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, '..', 'parts', p, 'src', 'counts.js'));
  for (const p of ['email', 'jira', 'agents']) assert.ok(read('teams').equals(read(p)), p);
});
