'use strict';
// What came of a time-off request, told once across windows (note 314, "Told what came of it"): the records every window
// shares, with a made-up company program, a fake companion and a clock the test moves.
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { createTimeOffNews, CHECK_MS, SNOOZE_MS } = require('../src/timeOffNews');

const settle = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const NOW = new Date(2026, 11, 17, 10).getTime(), MIN = 60000;
const DAY = { id: '7', type: 'Vacation', from: '2026-12-30', to: '2026-12-30', status: 'pending', hours: null };
const TRIP = { ...DAY, id: '8', from: '2026-12-31', to: '2027-01-04' };
const approved = (r) => ({ ...r, status: 'approved' });
const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'time-off-news-'));

const made = [];
test.afterEach(() => { for (const w of made.splice(0)) w.news.stop(); });
/** One window. o.dir: another window's, to share it; o.answer: what the notification's button gives; o.has: a companion. */
function win(o = {}) {
  const w = { dir: o.dir || folder(), now: o.now || NOW, on: true, has: o.has !== false, checks: 0, sent: [], badge: null, changes: 0, answers: o.answers || [], fires: [] };
  w.news = createTimeOffNews({ dir: w.dir, watch: o.watch || (() => ({ close() {} })), now: () => w.now, on: () => w.on, name: () => 'Acme HR',
    timers: { setInterval: (fn, ms) => { w.fires.push({ fn, ms }); return 1; }, clearInterval: () => { w.fires = []; } },
    check: async () => { w.checks++; if (o.check) await o.check(w); },
    companion: { has: async () => w.has, remind: async (r) => { w.sent.push(r); return { answer: w.answers.shift() || null }; } },
    onBadge: (value, tooltip) => { w.badge = [value, tooltip]; }, changed: () => { w.changes++; }, log: () => {} });
  w.tick = async () => { await w.news.tick(); await settle(); };
  w.rows = () => w.news.rows().map((r) => [r.id, r.state, r.text, r.said]);
  made.push(w);
  return w;
}

test('a request that waits is a quiet line: no badge, no notification', async () => {
  const w = win(); w.news.took([DAY, TRIP, approved({ ...DAY, id: '5' })]); await w.tick();
  assert.deepStrictEqual(w.rows(), [['7', 'waiting', 'Time off Dec 30', 'waiting for approval'], ['8', 'waiting', 'Time off Dec 31 to Jan 4', 'waiting for approval']]);
  assert.deepStrictEqual([w.badge, w.sent], [[0, ''], []], 'and one approved before it was ever seen waiting is no news');
});

test('approved: a notification, one on the badge and a line, until he has seen it; then nothing is kept of it', async () => {
  const w = win(); w.news.took([DAY, TRIP]); w.news.took([approved(DAY), TRIP]); await w.tick();
  assert.deepStrictEqual(w.sent.map((r) => [r.kind, r.title, r.text, r.joinable]), [['soon', 'Time off', 'Your time off on Dec 30 was approved', false]]);
  assert.deepStrictEqual([w.badge, w.rows()], [[1, 'Time off Dec 30 approved'], [['7', 'approved', 'Time off Dec 30', 'approved'], ['8', 'waiting', 'Time off Dec 31 to Jan 4', 'waiting for approval']]]);
  await w.tick(); w.news.took([approved(DAY), TRIP]); await w.tick(); assert.strictEqual(w.sent.length, 1, 'told once');
  w.news.see('7'); await w.tick(); assert.deepStrictEqual([w.badge, w.rows().map((r) => r[0]), w.news.find('7')], [[0, ''], ['8'], null]);
  w.news.took([approved(DAY), TRIP]); await w.tick(); assert.deepStrictEqual([w.sent.length, w.rows().length], [1, 1], 'nor told again by the next read');
});

test("gone from the program's list: not approved; the day stays, once seen, until he drops it", async () => {
  const w = win(); w.news.took([DAY, TRIP]); w.now += 11 * MIN; w.news.took([]); await w.tick();
  assert.deepStrictEqual(w.sent.map((r) => r.text), ["Your time off on Dec 30 wasn't approved: it was rejected, or cancelled in Acme HR", "Your time off from Dec 31 to Jan 4 wasn't approved: it was rejected, or cancelled in Acme HR"]);
  assert.deepStrictEqual([w.badge[0], w.rows().map((r) => r[3])], [2, ['not approved', 'not approved']]);
  w.news.see('7'); await w.tick(); assert.deepStrictEqual([w.badge[0], w.rows().map((r) => r[0]), w.news.find('7').state], [1, ['8'], 'refused']);
  w.news.drop('7'); assert.strictEqual(w.news.find('7'), null);
});

test("what isn't taken for a refusal: one filed just now, one the list still has in some form, one he cancelled here", async () => {
  const w = win(); w.news.filed(DAY); w.now += 9 * MIN; w.news.took([]); assert.strictEqual(w.news.find('7').state, 'waiting', 'a list can lag behind');
  w.news.took([DAY]); w.now += 5 * MIN; w.news.took([], new Set(['7'])); assert.strictEqual(w.news.find('7').state, 'waiting', 'there, but not well formed');
  w.news.took([{ ...DAY, status: 'other' }]); assert.strictEqual(w.news.find('7').state, 'waiting');
  w.news.cancelled(DAY); w.news.took([DAY]); w.now += 20 * MIN; w.news.took([]); await w.tick();
  assert.deepStrictEqual([w.rows(), w.sent, w.badge], [[], [], [0, '']], 'a list read as he cancelled still had it');
});

test('one taken for refused that is in the list after all waits again, or is approved', async () => {
  const w = win(); w.news.took([DAY, TRIP]); w.now += 11 * MIN; w.news.took([]); w.news.took([DAY, approved(TRIP)]);
  assert.deepStrictEqual(w.rows().map((r) => r.slice(0, 2)), [['8', 'approved'], ['7', 'waiting']], 'what he is told comes before what waits');
});

test('days that are over go without a word, whatever became of them', async () => {
  const w = win(), at = new Date(2026, 11, 31, 9).getTime();
  w.news.took([DAY, TRIP]); w.now = at; w.news.took([]); await w.tick();
  assert.deepStrictEqual([w.sent.map((r) => r.text.slice(0, 41)), w.news.find('7')], [['Your time off from Dec 31 to Jan 4 wasn\'t'], null], "one that goes on today isn't over");
  w.now = new Date(2027, 0, 5, 9).getTime(); await w.tick(); assert.deepStrictEqual([w.rows(), w.badge[0]], [[], 0]);
  w.news.took([DAY]); assert.strictEqual(w.news.find('7'), null, 'nor does an old one start waiting');
  w.on = false; w.news.took([DAY]); assert.strictEqual(w.news.find('7'), null, 'signed out of Teams neither');
  w.now = NOW; w.news.took([DAY]); w.now = at; assert.deepStrictEqual(w.news.records(), [], 'and one is over at midnight, not at the next check');
});

test('the program is asked about once an hour, by one window, and only while something waits', async () => {
  const a = win(), b = win({ dir: a.dir }); await a.tick(); assert.strictEqual(a.checks, 0, 'nothing waits');
  a.news.took([DAY]); await a.tick(); assert.strictEqual(a.checks, 0, 'just read');
  a.now += CHECK_MS - 1; await a.tick(); assert.strictEqual(a.checks, 0);
  a.now += 1; b.now = a.now; await a.tick(); await b.tick(); assert.deepStrictEqual([a.checks, b.checks], [1, 0]);
  a.now += CHECK_MS; b.now = a.now; await b.tick(); await a.tick(); assert.deepStrictEqual([a.checks, b.checks], [1, 1]);
  a.news.see('7'); a.news.cancelled(DAY); a.now += CHECK_MS; await a.tick(); assert.strictEqual(a.checks, 1);
  assert.deepStrictEqual(a.fires.map((f) => f.ms), [MIN]); a.fires[0].fn();
  a.news.stop(); assert.deepStrictEqual(a.fires, []);
});

test('VS Code closed for a while: asked as it opens, and told what the answer was', async () => {
  const a = win(); a.news.took([DAY]); a.news.stop();
  const b = win({ dir: a.dir, now: NOW + 20 * CHECK_MS, check: async (w) => w.news.took([approved(DAY)]) }); await b.tick();
  assert.deepStrictEqual([b.checks, b.sent.length, b.badge[0]], [1, 1, 1]);
});

test('two windows: one notification; what is seen in one is gone in the other', async () => {
  const listeners = [], watch = (_, fn) => { listeners.push(fn); return { close() {} }; };
  const a = win({ watch }), b = win({ dir: a.dir, watch });
  a.news.took([DAY]); a.news.took([approved(DAY)]); await a.tick(); await b.tick();
  assert.deepStrictEqual([a.sent.length, b.sent.length, a.badge[0], b.badge[0]], [1, 0, 1, 1]);
  b.news.see('7'); for (const fn of listeners) fn('rename', 'x.json'); await settle(150);
  assert.deepStrictEqual([a.badge[0], b.badge[0], a.changes > 0, a.rows()], [0, 0, true, []]);
});

test("the notification's buttons: Dismiss is having seen it; Snooze tells again in 5 minutes; closed, the line stays", async () => {
  const w = win({ answers: ['snooze', 'snooze', 'dismiss'] }); w.news.took([DAY]); w.news.took([approved(DAY)]); await w.tick();
  assert.deepStrictEqual([w.sent.length, w.badge[0]], [1, 1]);
  w.now += SNOOZE_MS - 1; await w.tick(); assert.strictEqual(w.sent.length, 1);
  w.now += 1; await w.tick(); assert.strictEqual(w.sent.length, 2);
  w.now += SNOOZE_MS; await w.tick(); await w.tick();
  assert.deepStrictEqual([new Set(w.sent.map((r) => r.key)).size, w.badge[0], w.rows()], [3, 0, []], 'each under a key of its own: the companion shows a key once');
  assert.strictEqual(new Set(w.sent.map((r) => r.key.replace(/:(soon|now:\d+)$/, ''))).size, 1);
  const c = win(); c.news.took([DAY]); c.news.took([approved(DAY)]); await c.tick(); c.now += 60 * MIN; await c.tick();
  assert.deepStrictEqual([c.sent.length, c.badge[0]], [1, 1]);
});

test('snoozed, then seen in Today: not told again', async () => {
  const w = win({ answers: ['snooze'] }); w.news.took([DAY]); w.news.took([approved(DAY)]); await w.tick();
  w.news.see('7'); w.now += SNOOZE_MS; await w.tick(); assert.strictEqual(w.sent.length, 1);
});

test('no companion: the badge and the line say it, and the notification comes once there is one', async () => {
  const w = win({ has: false }); w.news.took([DAY]); w.news.took([approved(DAY)]); await w.tick();
  assert.deepStrictEqual([w.sent.length, w.badge[0], w.rows().length], [0, 1, 1]);
  w.has = true; await w.tick(); assert.strictEqual(w.sent.length, 1);
});

test('signed out of Teams, or no program: nothing asked, told or on the badge', async () => {
  const w = win(); w.news.took([DAY]); w.news.took([approved(DAY), TRIP]); w.on = false; w.now += CHECK_MS; await w.tick();
  assert.deepStrictEqual([w.checks, w.sent, w.badge, w.rows()], [0, [], [0, ''], []]);
  w.on = true; await w.tick(); assert.deepStrictEqual([w.checks, w.sent.length, w.badge[0]], [1, 1, 1]);
});

test('the sign-in that ran out is said once, by one window, until a list is read again', () => {
  const a = win(), b = win({ dir: a.dir });
  assert.deepStrictEqual([a.news.signInWanted(), a.news.signInWanted(), b.news.signInWanted()], [true, false, false]);
  b.news.took([]); assert.strictEqual(a.news.signInWanted(), true);
});

test('the records are his alone to read, and what is no record is passed over', () => {
  const w = win(); w.news.took([DAY]); const dir = path.join(w.dir, 'requests'), [file] = fs.readdirSync(dir);
  assert.deepStrictEqual([fs.statSync(dir).mode & 0o777, fs.statSync(path.join(dir, file)).mode & 0o777], [0o700, 0o600]);
  fs.writeFileSync(path.join(dir, 'a.json'), '{'); fs.writeFileSync(path.join(dir, 'b.json'), '{"id":"9","from":"2026-12-30","to":"2026-12-30","state":"maybe"}');
  assert.deepStrictEqual(w.news.records().map((r) => r.id), ['7']);
});

test('the 10 minutes run from when it was first seen waiting, not from the last read', () => {
  const w = win(); w.news.took([DAY]); w.now += 9 * MIN; w.news.took([DAY]); w.now += 2 * MIN; w.news.took([]); assert.strictEqual(w.news.find('7').state, 'refused');
});

test('two windows that hear of it at the same moment: one notification', async () => {
  const a = win(), b = win({ dir: a.dir }); a.on = b.on = false; a.news.took([DAY]); a.news.took([approved(DAY)]); await settle(); a.on = b.on = true;
  await Promise.all([a.tick(), b.tick()]); assert.strictEqual(a.sent.length + b.sent.length, 1);
});

test('a run of days waits, and is told, until its last day is over', async () => {
  const w = win(); w.news.took([TRIP]); w.now = new Date(2027, 0, 4, 22).getTime(); assert.deepStrictEqual(w.rows().map((r) => r[0]), ['8'], 'on its last evening');
  w.news.took([approved(TRIP)]); await w.tick(); assert.strictEqual(w.sent.length, 1);
  w.now = new Date(2027, 0, 5).getTime(); assert.deepStrictEqual(w.rows(), []);
});

test('a record keeps what the calendar draws of it: the kind, the days and the hours', () => {
  const w = win(); w.news.took([{ ...DAY, type: 'Sick Time', hours: 4 }]); w.now += 11 * MIN; w.news.took([]);
  assert.deepStrictEqual(w.news.records().map((r) => [r.state, r.type, r.from, r.to, r.hours]), [['refused', 'Sick Time', '2026-12-30', '2026-12-30', 4]]);
});

test('two at once: two notifications as the list is read, both named on the badge; one seen or taken back goes at once', async () => {
  const w = win(); w.news.took([DAY, TRIP]); w.news.took([approved(DAY), approved(TRIP)]); await settle();
  assert.deepStrictEqual([w.sent.map((r) => r.id), new Set(w.sent.map((r) => r.key)).size, w.badge], [['7', '8'], 2, [2, 'Time off Dec 30 approved\nTime off Dec 31 to Jan 4 approved']]);
  w.news.see('7'); await settle(); assert.strictEqual(w.badge[0], 1);
  w.news.cancelled(TRIP); await settle(); assert.strictEqual(w.badge[0], 0);
});

test('what a line says with the mouse on it: what came of the request, or where one that waits can be cancelled', () => {
  const w = win(); w.news.took([DAY, TRIP]); w.now += 11 * MIN; w.news.took([DAY]);
  assert.deepStrictEqual(w.news.rows().map((r) => r.tip), ["Your time off wasn't approved: it was rejected, or cancelled in Acme HR", 'Click for its day in the calendar, where it can be cancelled']);
});

test('approved, and not after all: told a second time', async () => {
  const w = win(); w.news.took([DAY]); w.news.took([approved(DAY)]); await w.tick(); w.news.took([DAY]); w.now += 11 * MIN; w.news.took([]); await w.tick();
  assert.deepStrictEqual(w.sent.map((r) => /wasn't approved/.test(r.text)), [false, true]);
  assert.strictEqual(new Set(w.sent.map((r) => r.key)).size, 2, 'the companion shows a key once');
});

test('signed out of Teams while the program is asked: nothing is told', async () => {
  const w = win({ check: async (x) => { await settle(); x.news.took([approved(DAY)]); x.on = false; } }); w.news.took([DAY]); await settle(); w.now += CHECK_MS; await w.tick();
  assert.deepStrictEqual([w.checks, w.sent, w.badge], [1, [], [0, '']]);
});

test('one gone while the companion is looked for is passed over, and the next is told', async () => {
  const w = win(); w.on = false; w.news.took([DAY, TRIP]); w.news.took([approved(DAY), approved(TRIP)]); await settle(); w.on = true;
  Object.defineProperty(w, 'has', { get() { w.news.drop('7'); return true; } }); await w.tick(); assert.deepStrictEqual(w.sent.map((r) => r.id), ['8']);
});

test('its days, hours or type changed in the program: the line, the click and what he is told follow; the 10 minutes do not start again', async () => {
  const w = win(), days = () => w.news.records().map((r) => [r.from, r.to, r.hours, r.type]), read = (r) => { w.news.took([r]); return days(); };
  read(DAY); w.now += 9 * MIN;
  assert.deepStrictEqual(read({ ...DAY, to: '2026-12-31' }), [['2026-12-30', '2026-12-31', null, 'Vacation']]);
  assert.deepStrictEqual(read({ ...DAY, from: '2026-12-29' }), [['2026-12-29', '2026-12-30', null, 'Vacation']]);
  assert.deepStrictEqual(read({ ...DAY, hours: 4 }), [['2026-12-30', '2026-12-30', 4, 'Vacation']]);
  assert.deepStrictEqual([read({ ...DAY, hours: 2 }), read({ ...DAY, hours: 2, type: 'Sick Time' })], [[['2026-12-30', '2026-12-30', 2, 'Vacation']], [['2026-12-30', '2026-12-30', 2, 'Sick Time']]], 'one of them alone');
  const moved = { ...DAY, from: '2027-01-05', to: '2027-01-05', type: 'Jury Duty' }; assert.deepStrictEqual(read(moved), [['2027-01-05', '2027-01-05', null, 'Jury Duty']]);
  assert.deepStrictEqual(w.rows(), [['7', 'waiting', 'Time off Jan 5', 'waiting for approval']]);
  w.now += 2 * MIN; w.news.took([]); await w.tick(); assert.match(w.sent[0].text, /^Your time off on Jan 5 wasn't approved/);
});

test('approved and not seen yet, its days changed: the line follows, and he is not told twice', async () => {
  const w = win(); w.news.took([DAY]); w.news.took([approved(DAY)]); await w.tick(); w.news.took([approved({ ...DAY, from: '2026-12-29' })]); await w.tick();
  assert.deepStrictEqual([w.sent.length, w.rows().map((r) => r[2]), w.badge], [1, ['Time off Dec 29 to Dec 30'], [1, 'Time off Dec 29 to Dec 30 approved']]);
});

test('approved, or sent back to wait, with other days in the same read: the new ones at once', async () => {
  const w = win(), lines = () => w.rows().map((r) => [r[1], r[2]]);
  w.news.took([DAY]); w.news.took([approved({ ...DAY, from: '2026-12-29', to: '2026-12-29' })]); await w.tick();
  assert.deepStrictEqual([w.sent.map((r) => r.text), lines()], [['Your time off on Dec 29 was approved'], [['approved', 'Time off Dec 29']]]);
  w.news.took([DAY]); assert.deepStrictEqual(lines(), [['waiting', 'Time off Dec 30']]);
});

test('moved to days that are over: it waits no more; a list that says the same writes nothing', async () => {
  const w = win(); w.news.took([DAY, TRIP]); const files = () => fs.readdirSync(path.join(w.dir, 'requests')).map((n) => fs.statSync(path.join(w.dir, 'requests', n)).ino).sort();
  const was = files(); w.news.took([DAY, TRIP]); assert.deepStrictEqual(files(), was);
  w.news.took([{ ...DAY, from: '2026-12-01', to: '2026-12-01' }, TRIP]); assert.deepStrictEqual(w.rows().map((r) => r[0]), ['8']);
});
