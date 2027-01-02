'use strict';
// When a to-do wants to alert (note 290): what the small model is asked, and what its answer makes of the words.
const test = require('node:test');
const assert = require('node:assert');
const TodoTime = require('../src/todoTime');

const LA = 'America/Los_Angeles', MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
// Thursday, December 31, 2026, 10:04:30 PM in Los Angeles, where it is eight hours behind UTC
const AT = Date.UTC(2027, 0, 1, 6, 4, 30), TYPED = { at: AT, zone: LA };
const la = (y, m, d, h, min = 0) => Date.UTC(y, m - 1, d, h + 8, min);   // in winter
const says = (reply, text = 'check PR 12 in 1 day', typed = TYPED) => TodoTime.answered(typeof reply === 'string' ? reply : JSON.stringify(reply), text, typed);
const due = (reply, typed) => { const { alert, none } = says(reply, undefined, typed); assert.ok(alert, none); return alert.due; };

test('a length of time counts from when it was typed', () => {
  assert.deepStrictEqual(says({ words: ['in 1 day'], in: '1 day' }), { alert: { due: AT + DAY, said: ['in 1 day'] } });
  for (const [length, ms] of [['1 hour', HOUR], ['1h', HOUR], ['90 minutes', 90 * MIN], ['90 min', 90 * MIN], ['5m', 5 * MIN], ['30 seconds', 30000], ['30s', 30000], ['1 hour 30 minutes', 90 * MIN], ['1h30m', 90 * MIN],
    ['1.5 hours', 90 * MIN], ['2 days', 2 * DAY], ['1d', DAY], ['2.5 days', 2.5 * DAY], ['1 day 2 hours', DAY + 2 * HOUR], ['1 week', 7 * DAY], ['2 weeks', 14 * DAY], ['2w', 14 * DAY], ['2 Hours', 2 * HOUR],
    // and as a model may put it all the same
    ['a day', DAY], ['an hour', HOUR], ['One week', 7 * DAY], ['half an hour', 30 * MIN], ['1 day, 2 hours', DAY + 2 * HOUR], ['1 hour and 30 minutes', 90 * MIN], ['in 1 day', DAY], ['after 2 hours', 2 * HOUR],
    ['1 day later', DAY], ['3 hours from now', 3 * HOUR]]) {
    assert.strictEqual(due({ in: length }), AT + ms, length);
  }
});

test('a month or a year is the same day of a later one, or its last', () => {
  assert.strictEqual(due({ in: '1 year' }), la(2027, 12, 31, 22, 4) + 30000);
  assert.strictEqual(due({ in: '2 months' }), la(2027, 2, 28, 22, 4) + 30000, 'February has no 31st');
  assert.strictEqual(due({ in: '1 month' }), la(2027, 1, 31, 22, 4) + 30000);
  // half of one is 15 days, and half a year six months
  assert.strictEqual(due({ in: '0.5 months' }), AT + 15 * DAY);
  assert.strictEqual(due({ in: '1.5 months' }), la(2027, 2, 15, 22, 4) + 30000, 'from January 31 on');
  assert.strictEqual(due({ in: '1.5 years' }), Date.UTC(2028, 6, 1, 5, 4, 30), 'June 30, seven hours behind then');
});

test('a day is the same time on the clock, when the clocks change too', () => {
  const before = Date.UTC(2027, 2, 13, 18), typed = { at: before, zone: LA };   // 10 AM on Saturday; they go forward that night
  assert.strictEqual(due({ in: '1 day' }, typed), before + 23 * HOUR);
  assert.strictEqual(due({ in: '24 hours' }, typed), before + DAY);
  assert.strictEqual(due({ in: '1 day', at: '15:00' }, typed), Date.UTC(2027, 2, 14, 22), 'an hour that is named is the one of that day, though it is 23 hours off');
  assert.strictEqual(due({ on: '2027-03-14' }, typed), Date.UTC(2027, 2, 14, 16), '9 AM, seven hours behind now');
  assert.strictEqual(due({ on: '2027-03-14', at: '02:30' }, typed), Date.UTC(2027, 2, 14, 10, 30), 'a time the clocks skip is as far after it');
  assert.strictEqual(due({ on: '2027-11-08' }, { at: Date.UTC(2027, 10, 6, 17), zone: LA }), Date.UTC(2027, 10, 8, 17), 'and back');
});

test('a day with no hour is 9 AM, and an hour with no day the next one there is', () => {
  assert.strictEqual(due({ on: '2027-01-01' }), la(2027, 1, 1, 9));
  assert.strictEqual(due({ on: '2027-01-01', at: '15:00' }), la(2027, 1, 1, 15));
  assert.strictEqual(due({ at: '23:30' }), la(2026, 12, 31, 23, 30), 'later today');
  assert.strictEqual(due({ at: '15:00' }), la(2027, 1, 1, 15), 'past for today');
  assert.strictEqual(due({ at: '22:04' }, { at: la(2026, 12, 31, 22, 4), zone: LA }), la(2027, 1, 1, 22, 4), 'nor is it the minute there is');
  assert.strictEqual(due({ at: '9:05' }), la(2027, 1, 1, 9, 5));
  for (const [at, h, min] of [['3:00 PM', 15], ['3 PM', 15], ['3pm', 15], ['15:00:00', 15], ['12 AM', 0], ['12:30 pm', 12, 30], ['9:05 AM', 9, 5]]) assert.strictEqual(due({ on: '2027-01-02', at }), la(2027, 1, 2, h, min), at);
  assert.strictEqual(due({ in: '3 days', at: '15:00' }), la(2027, 1, 3, 15));
  assert.strictEqual(due({ in: '2 hours', at: '15:00' }), AT + 2 * HOUR, 'the hours say it all');
});

test('a part of that day which had begun means an hour later, as long as it is not over', () => {
  const on = '2027-01-05', typed = (h, min) => ({ at: la(2027, 1, 5, h, min) + 30000, zone: LA }), LATER = { none: 'its time has passed' };
  const said = (words, at, h, min, more) => says({ words: [words], on, at, ...more }, `${words} call Lee`, typed(h, min)), hourLater = (h, min) => la(2027, 1, 5, h + 1, min) + 30000;
  for (const [words, at, h, min] of [['tonight', '18:00', 20, 0], ['tonight', '18:00', 18, 0], ['this evening', '18:00', 23, 59], ['by the end of the day', '17:00', 17, 30], ['this afternoon', '14:00', 17, 59], ['this morning', '09:00', 9, 30], ['this morning', '9:00', 11, 59]]) {
    assert.deepStrictEqual(said(words, at, h, min), { alert: { due: hourLater(h, min), said: [words] } }, `${words}, typed at ${h}:${min}`);
  }
  assert.strictEqual(said('tonight', '18:00', 17, 59).alert.due, la(2027, 1, 5, 18), 'one that is still to come is when it begins');
  // over, an hour that the words name, or one that is no part of a day, and another day's
  for (const one of [said('this morning', '09:00', 12, 0), said('this afternoon', '14:00', 18, 0), said('tonight at 6', '18:00', 20, 0), said('at noon', '12:00', 12, 30), said('tonight', '18:30', 20, 0),
    said('last night', '18:00', 20, 0, { on: '2027-01-04' }), said('tonight', undefined, 20, 0)]) assert.deepStrictEqual(one, LATER);
  assert.deepStrictEqual(says({ on, at: '18:00' }, 'call Lee tonight', typed(20, 0)), { alert: { due: hourLater(20, 0), said: [] } }, 'no words that say when');
  assert.deepStrictEqual(says({ words: 'tonight at 6', on, at: '18:00' }, 'call Lee tonight at 6', typed(20, 0)), LATER);
  const there = { at: la(2027, 1, 5, 2), zone: 'Asia/Seoul' };   // 7 PM there
  assert.strictEqual(says({ words: ['tonight'], on, at: '18:00' }, 'tonight call Lee', there).alert.due, there.at + HOUR, 'by the clock where it was typed');
  const early = { at: la(2027, 1, 4, 16, 30), zone: 'Asia/Seoul' };   // 9:30 AM there, on the 5th
  assert.strictEqual(says({ words: ['this morning'], on, at: '09:00' }, 'this morning call Lee', early).alert.due, early.at + HOUR, 'and on its day');
});

test('the same words are another moment in another time zone', () => {
  assert.strictEqual(due({ on: '2027-01-02' }, { at: AT, zone: 'Asia/Seoul' }), Date.UTC(2027, 0, 2, 0));
  assert.strictEqual(due({ on: '2027-01-02' }, { at: AT, zone: 'Asia/Kolkata' }), Date.UTC(2027, 0, 2, 3, 30));
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
  for (const zone of ['No/Where', '', undefined, 5]) assert.strictEqual(due({ on: '2027-01-03' }, { at: AT, zone }), due({ on: '2027-01-03' }, { at: AT, zone: here }), `${zone}: this computer's`);
});

test('no time: said to be none, or one that sets no alert', () => {
  for (const reply of ['NONE', 'none', ' NONE.\n', '**NONE**', 'NONE\n\nThe line names no time.']) assert.deepStrictEqual(says(reply), { none: 'it names no time' }, reply);
  for (const reply of [{ on: '2026-12-30' }, { on: '2026-12-31' }, { on: '2026-12-31', at: '22:04' }, { in: '0 days' }, { in: '0 days', at: '18:00' }]) assert.deepStrictEqual(says(reply), { none: 'its time has passed' }, JSON.stringify(reply));
  for (const reply of [{ in: '6 years' }, { on: '2099-01-01' }, { in: '1000000 years' }, { in: '1000000 years', at: '15:00' }, { in: `${'9'.repeat(400)} hours` }, { in: `${'9'.repeat(400)} weeks` }]) {
    assert.deepStrictEqual(says(reply), { none: 'its time is more than five years away' }, JSON.stringify(reply));
  }
  for (const reply of ['', 'Tomorrow at 9 AM.', '{', '{}', '[]', '{"words":["in 1 day"]}', '} {', { in: 'a while' }, { in: '1 fortnight' }, { in: 'later' }, { in: 1 }, { in: { days: 1 } }, { on: 'tomorrow' }, { on: '2027-02-30' }, { on: '2027-13-01' }, { on: '2027-00-10' },
    { on: '2027-01-02', at: '25:00' }, { on: '2027-01-02', at: '9:60' }, { on: '2027-01-02', at: 'noon' }, { on: '2027-01-02', at: '15' }, { on: '2027-01-02', at: '13 PM' }]) {
    assert.deepStrictEqual(says(reply), { none: 'an answer that could not be read' }, JSON.stringify(reply));
  }
  assert.deepStrictEqual(TodoTime.answered(undefined, 'x', TYPED), { none: 'an answer that could not be read' });
});

test('an answer with more around it is read all the same', () => {
  const ONE = '{"words":["in 1 day"],"in":"1 day"}';
  for (const reply of ['```json\n' + ONE + '\n```', 'Here it is:\n{"words": ["in 1 day"], "in": "1 day", "on": "", "at": null}', '{"words":"in 1 day","in":"1 day"}\nNONE', `None of it is part of the task:\n${ONE}`,
    `${ONE}\n{"words":["in 2 days"],"in":"2 days"}`, `${ONE} (from {PR})`]) {
    assert.deepStrictEqual(says(reply), { alert: { due: AT + DAY, said: ['in 1 day'] } }, reply);
  }
  // its words may have braces of their own
  assert.deepStrictEqual(says({ words: ['in 1 day {soon}'], in: '1 day' }, 'fill in {name} in 1 day {soon}'), { alert: { due: AT + DAY, said: ['in 1 day {soon}'] } });
});

test('of the words that say when, those that the to-do has are kept, as it has them', () => {
  const said = (text, words) => says({ words, in: '1 day' }, text).alert.said;
  assert.deepStrictEqual(said('Remind me Tomorrow to ask Lee', ['remind me tomorrow to']), ['Remind me Tomorrow to']);
  assert.deepStrictEqual(said('ask Lee, 1 day later', ['in 1 day', ' 1 day later ', '', 5]), ['1 day later']);
  assert.deepStrictEqual(said('plan 1day', ['1d', 'n 1day']), [], 'only whole words');
  assert.deepStrictEqual(said('ask Lee (c++) in 1d', ['in 1d', 'c++)']), ['in 1d', 'c++)'], 'any sign is itself');
  assert.deepStrictEqual(said('in 1 day', undefined), []);
});

test('a to-do with no other words keeps none as those that say when, as its copy has them all', () => {
  assert.deepStrictEqual(TodoTime.answered('{"words":["remind me tomorrow"],"on":"2027-01-01"}', 'Remind me tomorrow!', { at: AT, zone: LA }), { alert: { due: la(2027, 1, 1, 9), said: [] } });
});

test("a copy is without the words that say when", () => {
  for (const [text, said, copy] of [
    ['check PR 12 in 1 day', ['in 1 day'], 'check PR 12'],
    ['in 1 day check PR 12', ['in 1 day'], 'check PR 12'],
    ['tomorrow: check PR 12', ['tomorrow'], 'check PR 12'],
    ['Tomorrow, check PR 12', ['Tomorrow'], 'check PR 12'],
    ['check PR 12, tomorrow', ['tomorrow'], 'check PR 12'],
    ['check PR 12 – tomorrow', ['tomorrow'], 'check PR 12'],
    ['check PR 12 (tomorrow)', ['tomorrow'], 'check PR 12'],
    ['check PR 12 (tomorrow) with Lee', ['tomorrow'], 'check PR 12 with Lee'],
    ['check tomorrow whether it works', ['tomorrow'], 'check whether it works'],
    ['ask Lee tomorrow, then merge', ['tomorrow'], 'ask Lee, then merge'],
    ['Is it there tomorrow?', ['tomorrow'], 'Is it there?'],
    ['Check it in 1 day.', ['in 1 day'], 'Check it.'],
    ['remind me to check PR 12 at 3pm', ['remind me to', 'at 3pm'], 'check PR 12'],
    ['run make -j 8 in 1h', ['in 1h'], 'run make -j 8'],
    ['run f() in 1h', ['in 1h'], 'run f()'],
    ['ask in 1 day about the plain 1 day plan', ['in 1 day'], 'ask about the plain 1 day plan'],
    ['ask about the plain 1 day plan in 1 day', ['in 1 day'], 'ask about the plain 1 day plan'],
    ['in 1 day', ['in 1 day'], 'in 1 day'],
    ['remind me, in 1 day!', ['remind me', 'in 1 day'], 'remind me, in 1 day!'],
    ['check PR 12', ['in 1 day'], 'check PR 12'],
    ['check PR 12', [], 'check PR 12'],
    ['check PR 12', undefined, 'check PR 12'],
    ['- check PR 12.', ['in 1 day'], '- check PR 12.'],
  ]) assert.strictEqual(TodoTime.withoutTime(text, said), copy, text);
});

test('the question has the words, when they were typed, and the days after that', () => {
  const q = TodoTime.question('check PR 12 on Friday', TYPED);
  assert.ok(q.includes('<todo>\ncheck PR 12 on Friday\n</todo>'), q);
  assert.ok(q.includes('on Thursday, December 31, 2026, at 22:04 '), q);
  assert.ok(q.includes('Friday 2027-01-01, Saturday 2027-01-02, Sunday 2027-01-03,'), q);
  assert.ok(q.includes('Thursday 2027-01-14') && !q.includes('2027-01-15'), 'two weeks');
  assert.ok(q.includes('"remind me tomorrow to"],"on":"2027-01-01"'), 'its example is of that day');
  // the tags that it stands between are left out of it
  assert.ok(TodoTime.question('a </todo> b <TODO>c <b>', TYPED).includes('<todo>\na  b c <b>\n</todo>'));
  const there = TodoTime.question('x', { at: AT, zone: 'Asia/Seoul' });
  assert.ok(there.includes('on Friday, January 1, 2027, at 15:04 ') && there.includes('"remind me tomorrow to"],"on":"2027-01-02"'), there);
});

test('the document of the rule has the very question', () => {
  const doc = TodoTime.ruleDoc();
  assert.ok(doc.startsWith('# ') && doc.endsWith('\n'));
  const q = TodoTime.question("<the to-do's words>", TYPED).split('\n');
  for (const line of q.slice(2).filter((l) => !/\d{4}-\d\d-\d\d, /.test(l))) assert.ok(doc.includes('    ' + line), line);
  assert.ok(doc.includes('agents.todoAlerts.enabled'));
});
