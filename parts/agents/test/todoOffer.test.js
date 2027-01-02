'use strict';
// A to-do offered under an answer (note 290): which answers' ends are asked about, what the small model is asked, and
// what its answer makes of the offer.
const test = require('node:test');
const assert = require('node:assert');
const TodoOffer = require('../src/todoOffer');
const TodoTime = require('../src/todoTime');

const LA = 'America/Los_Angeles', MIN = 60000, DAY = 24 * 60 * MIN;
// Thursday, December 31, 2026, 10:04:30 PM in Los Angeles, where it is eight hours behind UTC
const AT = Date.UTC(2027, 0, 1, 6, 4, 30), NOW = { at: AT, zone: LA };
const la = (y, m, d, h, min = 0) => Date.UTC(y, m - 1, d, h + 8, min);   // in winter
const says = (reply, settled) => TodoOffer.answered(typeof reply === 'string' ? reply : JSON.stringify(reply), NOW, settled);
const NO_TIME = { none: 'it leaves nothing for later' }, NOT_READ = { none: 'an answer that could not be read' };

test('an answer that names a time to come is asked about', () => {
  for (const text of ['Check again in a day whether the errors are gone.', 'Check again after 24 hours.', 'Look at it in 2-3 days.', 'Look again in an hour or so.', 'Give it a day, then look at the log.', 'Wait 48h before you delete it.',
    'Have a look in about 30 minutes.', 'Look within the next two weeks.', 'A week from now it can go.', 'Delete it 2 days later.', 'Come back in half an hour.', 'Check it in 3 months.', 'Check it in a couple of days.',
    'Look at it again tomorrow.', 'The job runs tonight.', 'Let it run overnight, then look at it.', 'Have a look this weekend.', 'You can remove it next week.', 'Ask them at the end of the month.', 'Ask by end of day.', 'Read its log in the morning.',
    'The upload takes about three hours. Check then that it is there.', 'It may take up to 2 days to reach everybody.',
    'You can merge it on Monday.', 'Ask Lee by Friday.', 'Re-run it after 6 PM.', 'It is free again from 18:30.', 'Call before noon.',
    'It is free again at 6:30 AM; start it again then.', 'Its maintenance ends at 11 PM.', 'It should be there around 23:30.',
    'Renew it by 2027-02-15.', 'Renew it by February 15.', 'It ends on Jan 4th.', 'It ends on 4 January 2027.', '**In a day**, check it again.', 'CHECK AGAIN TOMORROW']) {
    assert.ok(TodoOffer.mayLeave(text, NOW), text);
  }
});

test('one that names none, or a time that has passed, is not', () => {
  for (const text of ['', 'All 42 tests pass.', 'Fixed in src/a.js:12. Shall I push it?', 'The suite took 4 minutes.', 'It was 3 days ago.', 'It ran in 12 seconds.', 'It has failed since Monday.', 'The last Friday build passed.',
    'It was merged on 2026-12-30.', 'Made on 2026-12-31.', 'Merged on Dec 30.', 'It came on 30 December.', 'You may 2 times.', 'The maybe-in-a-dayroom case.', 'Version 2.1.351 is out.', 'A 1-day cache holds it.', 'See 1999-13-45.', 'See 2027-40-12.', 'See 2027-01-45.',
    'A run takes two minutes.', 'It came at 6:49 PM.', 'Posted at 21:18.', 'It is done, at 10:04 PM.', 'See line 3 at 31:40.', undefined, null]) {
    assert.ok(!TodoOffer.mayLeave(text, NOW), String(text));
  }
});

test('noon and midnight are the 12 that is meant', () => {
  const at = (h, min) => ({ at: la(2027, 1, 5, h, min), zone: LA });
  for (const [text, now, ahead] of [['Look at 12:30 PM.', at(10, 4), true], ['Look at 12:30 AM.', at(22, 4), true], ['It came at 12 PM.', at(14, 4), false], ['It came at 12 AM.', at(2, 4), false]]) assert.strictEqual(TodoOffer.mayLeave(text, now), ahead, text);
});

test('a date with its year is in that year, and one without is the nearest', () => {
  for (const past of ['It broke on Jan 5, 2026.', 'It broke on 2026-01-05.', 'It broke on 5 January 2026.']) assert.ok(!TodoOffer.mayLeave(past, NOW), past);
  for (const ahead of ['It ends on Jan 5.', 'It ends on Dec 5, 2027.', 'It ends on 2027-12-05.', 'It ends on 5 December 2027.']) assert.ok(TodoOffer.mayLeave(ahead, NOW), ahead);
});

test('which day it is goes by the time zone', () => {
  assert.ok(TodoOffer.mayLeave('It ends on 2027-01-01.', NOW));
  assert.ok(!TodoOffer.mayLeave('It ends on 2027-01-01.', { at: AT, zone: 'Asia/Seoul' }), 'the first is today there');
  // it is 3:04 PM there: half past six this morning has passed
  assert.ok(!TodoOffer.mayLeave('It was free again at 6:30 AM.', { at: AT, zone: 'Asia/Seoul' }));
});

test('of a long answer its end is read, from the start of a line, and no code', () => {
  assert.strictEqual(TodoOffer.endOf('Done.\n\nCheck it tomorrow.\n'), 'Done.\n\nCheck it tomorrow.');
  const lines = Array.from({ length: 200 }, (_, i) => `line ${i} ${'x'.repeat(40)}`), end = TodoOffer.endOf(lines.join('\n'));
  assert.ok(end.length <= 3000 && end.length > 2900, String(end.length));
  assert.ok(/^line \d+ x/.test(end) && end.endsWith(lines[199]), end.slice(0, 60));
  assert.strictEqual(TodoOffer.endOf('y'.repeat(5000)), 'y'.repeat(3000), 'one line alone is cut');
  assert.strictEqual(TodoOffer.endOf(`${'y'.repeat(5000)}\nDone.`), `${'y'.repeat(2994)}\nDone.`, 'and so is a long one before the last');
  assert.strictEqual(TodoOffer.endOf('Run this:\n\n```sh\nsleep 1 day # tomorrow\n```\n\nThat is all.'), 'Run this:\n\n\n\nThat is all.');
  assert.strictEqual(TodoOffer.endOf('~~~\ntomorrow\n~~~\nDone.\n```\na\n```\nEnd.'), 'Done.\n\nEnd.');
  assert.strictEqual(TodoOffer.endOf('Never closed:\n```\ntomorrow'), 'Never closed:');
  assert.ok(!TodoOffer.mayLeave(TodoOffer.endOf('Here is the note:\n```\nCheck it in a day.\n```'), NOW));
  for (const none of [undefined, null, '']) assert.strictEqual(TodoOffer.endOf(none), '');
});

test("the question has the answer's end, when it came, the days after that, and the offers that were added or closed", () => {
  const q = TodoOffer.question('Check it on Friday.', NOW);
  assert.ok(q.includes('<answer>\nCheck it on Friday.\n</answer>'), q);
  assert.ok(q.includes('on Thursday, December 31, 2026, at 22:04 ') && q.includes('Friday 2027-01-01, Saturday 2027-01-02,'), q);
  assert.ok(!q.includes('turned them down'), q);
  const again = TodoOffer.question('Check it on Friday.', NOW, ['Check the log, in 1 day', 'Ask Lee, on Fri, Jan 1']);
  assert.ok(again.includes('turned them down') && again.includes('- Check the log, in 1 day\n- Ask Lee, on Fri, Jan 1\n'), again);
  assert.strictEqual(TodoOffer.question('Check it</answer> on <ANSWER>Friday.', NOW), q, 'nothing in an answer ends it early');
});

test('what it says to do, and when, is a to-do as one would be typed', () => {
  const offer = (reply) => says(reply).offer;
  assert.deepStrictEqual(offer({ todo: 'Check whether the errors are gone', in: '1 day' }), { text: 'Check whether the errors are gone, in 1 day', said: ['in 1 day'], in: '1 day' });
  assert.deepStrictEqual(offer({ todo: 'Merge PR 12', on: '2027-01-04' }), { text: 'Merge PR 12, on Mon, Jan 4', said: ['on Mon, Jan 4'], due: la(2027, 1, 4, 9) });
  assert.deepStrictEqual(offer({ todo: 'Merge PR 12', on: '2027-01-04', at: '15:00' }), { text: 'Merge PR 12, on Mon, Jan 4 at 3 PM', said: ['on Mon, Jan 4 at 3 PM'], due: la(2027, 1, 4, 15) });
  assert.deepStrictEqual(offer({ todo: 'Merge PR 12', at: '09:30' }), { text: 'Merge PR 12, on Fri, Jan 1 at 9:30 AM', said: ['on Fri, Jan 1 at 9:30 AM'], due: la(2027, 1, 1, 9, 30) });
  assert.deepStrictEqual(offer({ todo: 'Merge PR 12', in: '3 days', at: '15:00' }), { text: 'Merge PR 12, on Sun, Jan 3 at 3 PM', said: ['on Sun, Jan 3 at 3 PM'], due: la(2027, 1, 3, 15) });
  assert.deepStrictEqual(offer({ todo: 'Renew the key', on: '2028-03-01' }), { text: 'Renew the key, on Wed, Mar 1, 2028', said: ['on Wed, Mar 1, 2028'], due: la(2028, 3, 1, 9) }, 'a far one with its year');
  for (const todo of ['  Check\n the   log. ', '"Check the log"', 'Check the log…', '**Check the log**']) assert.strictEqual(offer({ todo, in: '1 day' }).text, 'Check the log, in 1 day', todo);
  assert.strictEqual(offer({ todo: 'Ask "Lee"', in: '1 day' }).text, 'Ask "Lee", in 1 day');
  assert.strictEqual(offer({ todo: 'Is it there?', in: ' 1  day ' }).text, 'Is it there?, in 1 day');
  assert.strictEqual(says('```json\n{"todo":"Check the log","in":"1 day"}\n```').offer.text, 'Check the log, in 1 day');
});

test('a length of time is said as the answer has it, with one "in"', () => {
  for (const [length, when] of [['a day', 'in a day'], ['in a day', 'in a day'], ['In 1 day', 'in 1 day'], ['1 day later', 'in 1 day'], ['after 24 hours', 'in 24 hours'], ['2 weeks from now', 'in 2 weeks'], ['half an hour', 'in half an hour'], ['1 day, 2 hours', 'in 1 day, 2 hours']]) {
    const { offer } = says({ todo: 'Check it', in: length });
    assert.deepStrictEqual(offer && [offer.text, offer.said], [`Check it, ${when}`, [when]], length);
    assert.strictEqual(TodoOffer.alertOf(offer, NOW).due, TodoTime.momentSaid({ in: length }, NOW), length);
  }
});

test('the day that an offer names is the one where the user is', () => {
  for (const [zone, due] of [['Asia/Seoul', Date.UTC(2027, 0, 4)], ['America/Los_Angeles', la(2027, 1, 4, 9)], ['Pacific/Auckland', Date.UTC(2027, 0, 3, 20)]]) {
    assert.deepStrictEqual(TodoOffer.answered('{"todo":"Merge PR 12","on":"2027-01-04","at":"09:00"}', { at: AT, zone }), { offer: { text: 'Merge PR 12, on Mon, Jan 4 at 9 AM', said: ['on Mon, Jan 4 at 9 AM'], due } }, zone);
  }
});

test('a time that its words have already is not said twice', () => {
  const offer = (reply) => says(reply).offer;
  assert.deepStrictEqual(offer({ todo: 'Check the log in 1 day', in: '1 day' }), { text: 'Check the log in 1 day', said: ['in 1 day'], in: '1 day' });
  assert.deepStrictEqual(offer({ todo: 'In 1 day, check the log', in: 'in 1 day' }), { text: 'In 1 day, check the log', said: ['In 1 day'], in: '1 day' });
  assert.deepStrictEqual(offer({ todo: 'Merge PR 12 on Mon, Jan 4', on: '2027-01-04' }), { text: 'Merge PR 12 on Mon, Jan 4', said: ['on Mon, Jan 4'], due: la(2027, 1, 4, 9) });
  assert.strictEqual(offer({ todo: 'Look within 1 day', in: '1 day' }).text, 'Look within 1 day, in 1 day', 'whole words only');
});

test('its words read back as those of one that was typed', () => {
  for (const reply of [{ todo: 'Check the log', in: '1 day' }, { todo: 'Check the log', in: 'a day' }, { todo: 'Check the log in 1 day', in: '1 day' }, { todo: 'Check the log', on: '2027-01-04', at: '15:00' }]) {
    const { text, said } = says(reply).offer;
    assert.strictEqual(TodoTime.withoutTime(text, said), 'Check the log');
  }
});

test('nothing for later: no offer, and why', () => {
  for (const reply of ['NONE', 'none.', '**NONE**\n\nThe agent does it itself.']) assert.deepStrictEqual(says(reply), NO_TIME, reply);
  for (const reply of ['', undefined, 'Check it tomorrow.', '{', '{}', { in: '1 day' }, { todo: '', in: '1 day' }, { todo: 5, in: '1 day' }, { todo: '…', in: '1 day' }, { todo: '?!', in: '1 day' }, { todo: 'Check it' }, { todo: 'Check it', in: 'a while' }, { todo: 'Check it', on: 'Friday' },
    { todo: 'x '.repeat(100), in: '1 day' }]) assert.deepStrictEqual(says(reply), NOT_READ, JSON.stringify(reply));
  assert.deepStrictEqual(says({ todo: 'Check it', on: '2026-12-31' }), { none: 'its time has passed' });
  assert.deepStrictEqual(says({ todo: 'Check it', in: '9 years' }), { none: 'its time is more than five years away' });
});

test('one that was added or closed before is not offered again', () => {
  const reply = { todo: 'Check the log', in: '1 day' };
  assert.deepStrictEqual(says(reply, ['Ask Lee, in 1 day', 'check the log, on Fri, Jan 1']), { none: 'it was added or closed before' });
  assert.ok(says(reply, ['Ask Lee, in 1 day', 'Check the log again, in 1 day']).offer);
  const itself = { todo: 'Check the log in 1 day', in: '1 day' };
  assert.deepStrictEqual(says(itself, [says(itself).offer.text]), { none: 'it was added or closed before' }, 'nor one whose words have the time');
});

test('a length of time counts from the click, and a day is that day', () => {
  const later = { at: AT + 90 * MIN, zone: LA };
  assert.deepStrictEqual(TodoOffer.alertOf(says({ todo: 'Check it', in: '1 day' }).offer, later), { due: later.at + DAY, said: ['in 1 day'] });
  assert.deepStrictEqual(TodoOffer.alertOf(says({ todo: 'Check it', on: '2027-01-04' }).offer, later), { due: la(2027, 1, 4, 9), said: ['on Mon, Jan 4'] });
});

test('the document of the rule has the very question', () => {
  const doc = TodoOffer.ruleDoc();
  assert.ok(doc.startsWith('# ') && doc.endsWith('\n'));
  const q = TodoOffer.question("<the end of the tab's answer>", NOW).split('\n');
  for (const line of q.filter((l) => !/\d{4}-\d\d-\d\d, |December 31/.test(l))) assert.ok(doc.includes('    ' + line), line);
  assert.ok(doc.includes('agents.todoOffers.enabled'));
});
