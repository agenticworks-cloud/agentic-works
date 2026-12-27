'use strict';
// Which Claude account is out, and until when (note 232, "When an account is out"): what makes a mark, how long it
// lasts, what ends it, and the files every window reads. Every clock is the test's own. No model calls.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const M = require('../src/accountMarks.js');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-account-marks-'));
const dir = path.join(root, 'limits');

const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
const T0 = new Date(2026, 11, 24, 15, 54).getTime(), FOUR = new Date(2026, 11, 24, 16, 0).getTime();
const five = { of: 'limit', limit: 'five_hour', model: '', ends: FOUR, code: '' };
const out = (marks, now) => M.active(marks, now).map((m) => [m.why, m.limit, m.model]);
const read = (at, ...limits) => ({ fetchedAt: at, limits });
const line = (kind, percent, ends = FOUR, model = null) => ({ kind, percent, resetsAt: new Date(ends).toISOString(), model });

// how long: to the end given and a minute more, never under five minutes; none given, or one too far off: an hour
let m = M.afterRefusal([], five, { now: T0 });
assert.deepStrictEqual(m, [{ limit: 'five_hour', says: 'five_hour', model: '', why: 'refused', at: T0, ends: FOUR, until: FOUR + MIN, code: '', over: 0, by: '', eased: false }]);
assert.deepStrictEqual([out(m, FOUR + MIN - 1).length, out(m, FOUR + MIN).length], [1, 0]);
const until = (ends) => M.afterRefusal([], { ...five, ends }, { now: T0 })[0].until - T0;
assert.deepStrictEqual([T0 + MIN, T0 - HOUR, 0, T0 + 8 * DAY, T0 + 8 * DAY + 1].map(until), [5 * MIN, 5 * MIN, HOUR, 8 * DAY + MIN, HOUR]);
// its end is named only where the mark goes by it
const endOf = (ends) => M.afterRefusal([], { ...five, ends }, { now: T0 })[0].ends;
assert.deepStrictEqual([T0 + MIN, T0 - HOUR, 0, T0 + 8 * DAY, T0 + 8 * DAY + 1].map(endOf), [0, 0, 0, T0 + 8 * DAY, 0]);
assert.deepStrictEqual([T0 + 4 * MIN - 1, T0 + 4 * MIN].map(endOf), [0, T0 + 4 * MIN]);
assert.deepStrictEqual(M.afterReading([], read(T0, line('session', 100, T0 + MIN)), T0).map((x) => [x.ends, x.until]), [[0, T0 + 5 * MIN]]);
assert.strictEqual(M.afterRefusal(m, five, { now: T0 + 1 }).length, 1, 'the event and the message, or another tab: one mark');
assert.strictEqual(M.afterRefusal(m, five, { now: T0 }), m, 'nothing changed: the same array');
assert.strictEqual(M.afterRefusal(m, null, { now: T0 }), m);
const model = M.afterRefusal([], { of: 'model', limit: '', model: '', ends: 0, code: '' }, { now: T0, model: 'claude-fable-5-2' })[0];
const own = M.afterRefusal([], { of: 'account', limit: '', model: '', ends: 0, code: 'account_on_hold' }, { now: T0 })[0];
assert.deepStrictEqual([[model.why, model.model, model.until - T0], [own.why, own.code, own.until - T0]], [['model', 'claude-fable-5-2', DAY], ['account', 'account_on_hold', HOUR]]);
assert.strictEqual(own.model, '', 'the account itself: whatever the tab is on');
assert.strictEqual(M.afterRefusal(m, { of: 'model', limit: '', model: '', ends: 0, code: 'model_not_found' }, { now: T0 }), m, "which model isn't known: no mark, as it would be on the whole account");
// a refusal with no end to go by never cuts short a mark that holds longer for the same limit; one with an end does
const long = M.afterRefusal([], { ...five, ends: T0 + 5 * HOUR }, { now: T0 });
const then = (marks, ends, more) => M.afterRefusal(marks, { ...five, ends, ...more }, { now: T0 + MIN }).map((x) => [x.limit, x.at, x.ends, x.until]);
for (const ends of [0, T0 + 20 * DAY]) assert.deepStrictEqual(then(long, ends), [['five_hour', T0 + MIN, T0 + 5 * HOUR, T0 + 5 * HOUR + MIN]]);
assert.deepStrictEqual(then(long, FOUR), [['five_hour', T0 + MIN, FOUR, FOUR + MIN]]);
assert.deepStrictEqual(then(long, T0 + 2 * MIN), [['five_hour', T0 + MIN, 0, T0 + 6 * MIN]], 'one so near that the mark goes by five minutes is an end too');
assert.deepStrictEqual(then(m, 0), [['five_hour', T0 + MIN, 0, T0 + MIN + HOUR]], 'a mark that ends sooner is not kept to');
assert.deepStrictEqual(then(M.afterAnswer(long, { model: '', sentAt: T0 + 1 }, T0 + 2), 0), [['five_hour', T0 + MIN, 0, T0 + MIN + HOUR]], 'nor one that was ended');
assert.deepStrictEqual(then(long, 0, { limit: 'seven_day' }).map(([limit, , , to]) => [limit, to]), [['five_hour', T0 + 5 * HOUR + MIN], ['seven_day', T0 + MIN + HOUR]], 'nor one for another limit');

// whom it concerns: a limit's family, a missing model itself; a tab whose model isn't known counts as on it
const fable = M.afterRefusal([], { ...five, limit: 'seven_day_overage_included', model: 'fable' }, { now: T0 })[0];
assert.deepStrictEqual(['claude-fable-5-1', 'claude-opus-5-6', ''].map((x) => [M.covers(m[0], x), M.covers(fable, x), M.covers(model, x)]), [[true, true, false], [true, false, false], [true, true, true]]);
assert.strictEqual(M.covers(model, 'us.anthropic.claude-fable-5-2[1m]'), true, 'the same model, however it is named');

// a reading asked after it ends it at 95% or less, or when it doesn't list the limit; an older or a failed one says
// nothing
const reads = [[95, []], [96, [['refused', 'five_hour', '']]]];
for (const [percent, left] of reads) assert.deepStrictEqual(out(M.afterReading(m, read(T0 + MIN, line('session', percent)), T0 + MIN), T0 + MIN), left);
assert.deepStrictEqual(out(M.afterReading(m, read(T0 + MIN, line('weekly_all', 10)), T0 + MIN), T0 + MIN), [], 'not listed any more');
for (const r of [read(T0, line('session', 0)), { fetchedAt: T0 + MIN, limits: null, error: 'x' }, null]) assert.strictEqual(M.afterReading(m, r, T0 + MIN), m);
// it goes by when it was asked, where that is known: one under way as the mark was made says nothing of it, and a mark
// it makes is as old as the ask
const asked = (askedAt, r) => ({ ...r, askedAt });
assert.strictEqual(M.afterReading(m, asked(T0, read(T0 + MIN, line('session', 0))), T0 + MIN), m);
assert.deepStrictEqual(out(M.afterReading(m, asked(T0 + 1, read(T0 + MIN, line('session', 0))), T0 + MIN), T0 + MIN), []);
assert.deepStrictEqual(M.afterReading([], asked(T0 - MIN, read(T0, line('session', 100))), T0).map((x) => x.at), [T0 - MIN]);
assert.strictEqual(M.afterReading(m, read(T0 + MIN, line('session', 100)), T0 + MIN), m, 'a refusal is not replaced by a reading');
const gone = M.afterReading(m, read(T0 + MIN, line('session', 0)), T0 + 2 * MIN);
assert.deepStrictEqual([gone[0].over, gone[0].by, gone[0].until], [T0 + 2 * MIN, 'reading', FOUR + MIN]);
assert.strictEqual(M.afterReading(m, read(FOUR + HOUR, line('session', 0)), FOUR + HOUR), m, 'past its end: nothing to end');
// a reading says nothing of what it cannot list
const unlisted = [
  M.afterRefusal([], { ...five, limit: 'overage' }, { now: T0 }), M.afterRefusal([], { ...five, limit: 'some_later_limit' }, { now: T0 }),
  [model], [own],
];
for (const marks of unlisted) assert.strictEqual(M.afterReading(marks, read(T0 + MIN), T0 + MIN), marks);
// … and of each it can, by its line
for (const [limit, family, kind, name] of [['seven_day', '', 'weekly_all', null], ['seven_day_opus', 'opus', 'weekly_scoped', 'Opus'],
  ['seven_day_sonnet', 'sonnet', 'weekly_scoped', 'Sonnet'], ['seven_day_overage_included', 'fable', 'weekly_scoped', 'Fable'],
  ['seven_day_overage_included', 'mythos', 'weekly_scoped', 'Mythos 5']]) {
  const marks = M.afterRefusal([], { ...five, limit, model: family }, { now: T0 });
  assert.strictEqual(M.afterReading(marks, read(T0 + MIN, line(kind, 96, FOUR, name)), T0 + MIN), marks, limit + ': still listed');
  assert.deepStrictEqual(out(M.afterReading(marks, read(T0 + MIN, line(kind, 95, FOUR, name)), T0 + MIN), T0 + MIN), [], limit + ': room again');
  assert.deepStrictEqual(out(M.afterReading(marks, read(T0 + MIN), T0 + MIN), T0 + MIN), [], limit + ': not listed');
  assert.deepStrictEqual(out(M.afterReading([], read(T0, line(kind, 100, FOUR, name)), T0), T0), [['used', limit, family]]);
}
assert.deepStrictEqual(M.afterReading([], read(T0, line('weekly_scoped', 100, FOUR, 'Design'), line('weekly_scoped', 100), line('some_kind', 100)), T0), [], 'no family: passed over');

// … once: refused again before that limit's end, it stays out until then; an answer still ends it
const again = M.afterRefusal(M.afterReading(m, read(T0 + MIN, line('session', 0)), T0 + MIN), five, { now: T0 + 2 * MIN });
assert.deepStrictEqual([again.length, out(M.afterReading(again, read(T0 + 3 * MIN, line('session', 0)), T0 + 3 * MIN), T0 + 3 * MIN).length], [1, 1]);
assert.deepStrictEqual(out(M.afterAnswer(again, { model: 'claude-opus-5-6', sentAt: T0 + 3 * MIN }, T0 + 4 * MIN), T0 + 4 * MIN), []);
for (const a of [{ model: 'claude-opus-5-6', sentAt: T0 - 1 }]) assert.strictEqual(M.afterAnswer(m, a, T0 + MIN), m, 'a message sent before it was made');
assert.strictEqual(M.afterAnswer([fable], { model: 'claude-opus-5-6', sentAt: T0 + 1 }, T0 + MIN)[0].over, 0, 'on another model');
for (const x of [model, own, fable]) assert.deepStrictEqual(M.afterAnswer([x], { model: x.why === 'model' ? x.model : 'claude-fable-5-1', sentAt: T0 + 1 }, T0 + MIN).map((y) => [y.over, y.by]), [[T0 + MIN, 'answer']]);
// eased is carried over a refresh, an answer and a reading's mark, and forgotten after that limit's end
assert.strictEqual(M.afterRefusal(again, five, { now: T0 + 3 * MIN })[0].eased, true);
const answered = M.afterAnswer(again, { model: '', sentAt: T0 + 3 * MIN }, T0 + 4 * MIN);
assert.strictEqual(M.afterRefusal(answered, five, { now: T0 + 5 * MIN })[0].eased, true);
assert.strictEqual(M.afterRefusal(M.afterAnswer(m, { model: '', sentAt: T0 + 1 }, T0 + MIN), five, { now: T0 + 2 * MIN })[0].eased, false, 'ended by an answer: no reading was wrong');
assert.strictEqual(M.afterRefusal(again, five, { now: FOUR + MIN })[0].eased, false);
// a mark a reading made is ended by one, eased or not, and a refusal after it is protected
const usedAgain = M.afterReading(gone, read(T0 + 3 * MIN, line('session', 100)), T0 + 3 * MIN);
assert.deepStrictEqual([usedAgain.length, usedAgain[0].why, usedAgain[0].eased], [1, 'used', true]);
const usedGone = M.afterReading(usedAgain, read(T0 + 4 * MIN, line('session', 0)), T0 + 4 * MIN);
assert.deepStrictEqual(out(usedGone, T0 + 4 * MIN), []);
assert.strictEqual(M.afterRefusal(usedGone, five, { now: T0 + 5 * MIN })[0].eased, true);

// a 5-hour and a weekly mark together: each is refreshed, ended and made by itself
const weekly = { ...five, limit: 'seven_day', ends: T0 + 3 * DAY };
const both = M.afterRefusal(M.afterRefusal([], five, { now: T0 }), weekly, { now: T0 });
assert.deepStrictEqual(M.afterRefusal(both, five, { now: T0 + 1 }).map((x) => [x.limit, x.at]), [['five_hour', T0 + 1], ['seven_day', T0]]);
const full = line('weekly_all', 100, T0 + 3 * DAY);
assert.deepStrictEqual(out(M.afterReading(both, read(T0 + MIN, line('session', 0), full), T0 + MIN), T0 + MIN), [['refused', 'seven_day', '']]);
assert.deepStrictEqual(out(M.afterReading(both, read(T0 + MIN), T0 + MIN), T0 + MIN), []);
assert.deepStrictEqual(out(M.afterReading([], read(T0, line('session', 40), full), T0), T0), [['used', 'seven_day', '']]);
const newer = M.afterRefusal([], five, { now: T0 + MIN });
assert.deepStrictEqual(out(M.afterReading(newer, read(T0, line('session', 100), full), T0 + MIN), T0 + MIN), [['refused', 'five_hour', ''], ['used', 'seven_day', '']]);
const shared = { ...five, limit: 'seven_day_overage_included' };
const two = M.afterRefusal(M.afterRefusal([], { ...shared, model: 'fable' }, { now: T0 }), { ...shared, model: 'mythos' }, { now: T0 });
assert.deepStrictEqual(two.map((x) => x.model), ['fable', 'mythos']);

// a limit read at 100%, and an answer paid by credits: out as well, having refused nothing
assert.deepStrictEqual(M.afterReading([], read(T0, line('session', 100)), T0).map((x) => [x.why, x.limit, x.at, x.until]), [['used', 'five_hour', T0, FOUR + MIN]]);
assert.deepStrictEqual(out(M.afterReading([], read(T0, line('weekly_all', 100), line('weekly_scoped', 100, FOUR, 'Opus'), line('spend', 100)), T0), T0), [['used', 'seven_day', ''], ['used', 'seven_day_opus', 'opus']]);
assert.deepStrictEqual(M.afterReading([], read(T0, line('session', 100, T0 - 1)), T0), [], 'its reset is past');
assert.deepStrictEqual(out(M.afterCredits([], { status: 'rejected', limit: 'five_hour', ends: FOUR, credits: true, code: '' }, T0), T0), [['credits', 'five_hour', '']]);
assert.deepStrictEqual(M.afterReading([], read(T0, line('session', 99)), T0), []);
assert.deepStrictEqual(M.afterReading([], read(T0, line('session', 100)), T0 + MIN).map((x) => x.at), [T0], 'made when it was read');
const noReset = read(T0, { kind: 'session', percent: 100, resetsAt: null, model: null });
assert.deepStrictEqual(M.afterReading([], noReset, T0).map((x) => [x.ends, x.until]), [[0, T0 + HOUR]]);
assert.deepStrictEqual(M.afterReading([], noReset, T0 + HOUR), [], 'an hour old: over before it is made');
const used = M.afterReading([], read(T0, line('session', 100)), T0);
assert.strictEqual(M.afterReading(used, read(T0, line('session', 100)), T0 + MIN), used, 'the same reading again');
assert.strictEqual(M.afterReading(used, read(T0 - MIN, line('session', 100, T0 + DAY)), T0 + MIN), used, 'an older one');
const paid = M.afterAnswer(used, { model: 'claude-opus-5-6', sentAt: T0 + MIN }, T0 + 2 * MIN);
assert.strictEqual(M.afterReading(paid, read(T0 + MIN, line('session', 100)), T0 + 3 * MIN), paid, 'asked before the answer ended it');
assert.strictEqual(M.afterReading(paid, asked(T0 + MIN, read(T0 + 3 * MIN, line('session', 100))), T0 + 3 * MIN), paid, '… though it came in after');
assert.deepStrictEqual(out(M.afterReading(paid, read(T0 + 3 * MIN, line('session', 100)), T0 + 3 * MIN), T0 + 3 * MIN), [['used', 'five_hour', '']]);
const onCredits = { status: 'allowed', limit: 'five_hour', ends: FOUR, credits: true, code: '' };
for (const said of [null, { ...onCredits, credits: false }, { ...onCredits, limit: '' }, { ...onCredits, ends: T0 - 1 }]) assert.strictEqual(M.afterCredits(m, said, FOUR + HOUR), m);
assert.strictEqual(M.afterCredits([], { ...onCredits, ends: T0 - 1 }, T0).length, 0, 'its reset is past');
assert.strictEqual(M.afterCredits(m, onCredits, T0 + MIN), m, 'a refusal is not replaced by credits');
assert.deepStrictEqual(out(M.afterCredits(gone, onCredits, T0 + 3 * MIN), T0 + 3 * MIN), [['credits', 'five_hour', '']]);
assert.deepStrictEqual(out(M.afterCredits([], { ...onCredits, limit: 'seven_day_sonnet' }, T0), T0), [['credits', 'seven_day_sonnet', 'sonnet']]);
for (const marks of [used, M.afterCredits([], onCredits, T0)]) {
  assert.deepStrictEqual(out(M.afterRefusal(marks, five, { now: T0 + MIN }), T0 + MIN), [['refused', 'five_hour', '']], 'a refusal turns it');
}

// credits used up: out until the plan's own limit resets
const overage = { ...five, limit: 'overage', ends: T0 + 20 * DAY };
const plan = read(T0 - MIN, line('session', 100), line('weekly_all', 100, T0 + 3 * DAY), line('spend', 100));
assert.deepStrictEqual(M.afterRefusal([], overage, { now: T0, reading: plan }).map((x) => [x.limit, x.says, x.ends]), [['seven_day', 'overage', T0 + 3 * DAY]]);
assert.deepStrictEqual(M.afterRefusal([], overage, { now: T0 }).map((x) => [x.limit, x.until]), [['overage', T0 + HOUR]]);
for (const reading of [undefined, read(T0, line('session', 98))]) {
  assert.deepStrictEqual(M.afterRefusal([], overage, { now: T0, reading }).map((x) => [x.ends, x.until]), [[0, T0 + HOUR]]);
}
assert.deepStrictEqual(M.afterRefusal([], { ...overage, ends: FOUR }, { now: T0 }).map((x) => x.until), [T0 + HOUR], "not to the credits' own end");
assert.deepStrictEqual(M.afterRefusal([], overage, { now: T0, reading: read(T0, line('session', 99), line('weekly_all', 100, T0 - 1)) }).map((x) => x.limit), ['overage']);
const scoped = read(T0, line('session', 100), line('weekly_scoped', 100, T0 + 3 * DAY, 'Fable'));
const on = (id) => M.afterRefusal([], overage, { now: T0, model: id, reading: scoped }).map((x) => [x.limit, x.model]);
assert.deepStrictEqual([on('claude-fable-5-1'), on('claude-opus-5-6')], [[['seven_day_overage_included', 'fable']], [['five_hour', '']]], "another model's limit isn't what stopped this tab");

// the store: a file for each mark, so two windows at once lose nothing
assert.strictEqual(M.marksDir({}, '/h'), path.join('/h', '.config', 'agentic-works', 'limits'));
assert.strictEqual(M.marksDir({ AGENTIC_WORKS_LIMITS_DIR: '/x' }, '/h'), '/x');
assert.deepStrictEqual(M.readMarks(dir, '', T0), [], 'no folder yet');
const week = { ...five, limit: 'seven_day', ends: T0 + 3 * DAY };
M.writeMarks(dir, '/h/a', M.afterRefusal([], five, { now: T0 })); M.writeMarks(dir, '/h/a', M.afterRefusal([], week, { now: T0 })); M.writeMarks(dir, '/h/a', M.afterRefusal([], five, { now: T0 + 5 }));
assert.deepStrictEqual([M.readMarks(dir, '/h/a', T0).map((x) => x.limit).sort(), M.readMarks(dir, '/h/b', T0), M.readMarks(dir, '', T0)], [['five_hour', 'seven_day'], [], []], 'two windows at once');
assert.ok(fs.readdirSync(dir).every((f) => (fs.statSync(path.join(dir, f)).mode & 0o777) === 0o600 && !fs.readFileSync(path.join(dir, f), 'utf8').includes('/h/a')));
const names = fs.readdirSync(dir); fs.writeFileSync(path.join(dir, names[0]), '{'); fs.writeFileSync(path.join(dir, names[1]), '{"version":2}');
assert.deepStrictEqual(M.readMarks(dir, '/h/a', T0), [], "one that can't be read, and a later version's");
M.clearMarks(dir, '/h/a'); assert.deepStrictEqual(fs.readdirSync(dir), []);
M.writeMarks(dir, '/h/c', both); assert.strictEqual(M.readMarks(dir, '/h/c', T0).length, 2, 'both of one write');
M.clearMarks(dir, '/h/c');
// what a window that was killed left as it wrote one is no mark: the account is back as the mark's own file says
M.writeMarks(dir, '/h/e', m);
const [whole] = fs.readdirSync(dir); fs.copyFileSync(path.join(dir, whole), path.join(dir, whole + '.123.tmp'));
M.writeMarks(dir, '/h/e', gone); assert.deepStrictEqual(M.readMarks(dir, '/h/e', T0), gone);
M.clearMarks(dir, '/h/e'); fs.rmSync(path.join(dir, whole + '.123.tmp'));

// a file that isn't a mark in its shape is passed over
M.writeMarks(dir, '', m);
const [usual] = fs.readdirSync(dir), file = path.join(dir, usual);
assert.ok(/^claude\.[0-9a-f]{12}\.json$/.test(usual), usual);
const kept = JSON.parse(fs.readFileSync(file, 'utf8'));
assert.deepStrictEqual(kept, { version: 1, ...m[0] });
for (const bad of [{ version: 2 }, { until: '' }, { why: 'other' }, { eased: 1 }, { model: null }]) {
  fs.writeFileSync(file, JSON.stringify({ ...kept, ...bad }));
  assert.deepStrictEqual(M.readMarks(dir, '', T0), [], JSON.stringify(bad));
}

// one that differs from its file is written, another left as it is; an ended one is read until its end
M.writeMarks(dir, '', m);
const stamp = () => { const s = fs.statSync(file); return [s.ino, s.mtimeMs]; };
const before = stamp();
M.writeMarks(dir, '', m);
assert.deepStrictEqual(stamp(), before);
M.writeMarks(dir, '', gone);
assert.deepStrictEqual(M.readMarks(dir, '', T0), gone);
assert.deepStrictEqual([M.readMarks(dir, '', FOUR + MIN - 1).length, M.readMarks(dir, '', FOUR + MIN).length], [1, 0]);

// past its end: the next write for that sign-in deletes its file, given the time; no other sign-in's, and no broken one
M.writeMarks(dir, '/h/a', m);
const broken = path.join(dir, 'claude.000000000000.json');
fs.writeFileSync(broken, '{');
M.writeMarks(dir, '', [], FOUR + MIN - 1); assert.ok(fs.existsSync(file));
M.writeMarks(dir, '', []); assert.ok(fs.existsSync(file), 'no time given: nothing deleted');
M.writeMarks(dir, '', [], FOUR + MIN);
assert.deepStrictEqual([fs.existsSync(file), fs.existsSync(broken), M.readMarks(dir, '/h/a', T0).length], [false, true, 1]);
M.clearMarks(dir, '');
assert.deepStrictEqual([fs.existsSync(broken), M.readMarks(dir, '/h/a', T0).length], [false, 1], "clearing the usual sign-in leaves the others'");
M.clearMarks(path.join(root, 'none'), '');
// a file gone meanwhile is passed over; one that can't be removed is told, once the others are gone
M.writeMarks(dir, '', both);
const { readdirSync } = fs, stuck = 'claude.000000000000.json';
fs.readdirSync = (...x) => [stuck, ...readdirSync(...x).filter((name) => name !== stuck).sort()];   // first, whatever the file system's order
try {
  M.clearMarks(dir, '');
  assert.deepStrictEqual(M.readMarks(dir, '', T0), []);
  M.writeMarks(dir, '', both); fs.mkdirSync(path.join(dir, stuck));
  assert.throws(() => M.clearMarks(dir, ''), { path: path.join(dir, stuck) });
  assert.deepStrictEqual(M.readMarks(dir, '', T0), []);
} finally { fs.readdirSync = readdirSync; fs.rmSync(path.join(dir, stuck), { recursive: true, force: true }); }

// every window watches them
const until2 = async (cond) => { for (let i = 0; i < 2000 && !cond(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(cond(), 'never happened'); };
const elsewhere = (name) => {
  const code = 'const fs = require("fs"); const f = process.argv[1]; fs.writeFileSync(f + ".tmp", "{}"); fs.renameSync(f + ".tmp", f);';
  assert.strictEqual(spawnSync(process.execPath, ['-e', code, path.join(watched, name)]).status, 0);
};
const watched = path.join(root, 'watched');
(async () => {
  let told = 0, other = 0;
  const watch = M.watchMarks(watched, () => { told++; });
  assert.ok(fs.statSync(watched).isDirectory(), 'the folder is made, to be watched');
  elsewhere('claude.aaaaaaaaaaaa.json');
  await until2(() => told > 0);
  watch.close();
  const had = told, second = M.watchMarks(watched, () => { other++; });
  elsewhere('claude.bbbbbbbbbbbb.json');
  await until2(() => other > 0);
  second.close();
  assert.strictEqual(told, had, 'closed: told no more');
  console.log('ACCOUNT MARKS OK');
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => fs.rmSync(root, { recursive: true, force: true }));
