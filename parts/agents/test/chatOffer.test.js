'use strict';
// The to-do offered under a chat's last answer (note 290): when a model is asked for one, how long the offer stays, and
// what a click on it does. todoOffer.test.js has the question, and what the answer makes of it.
const test = require('node:test');
const assert = require('node:assert');
const { createChatOffer } = require('../src/chatOffer');

const HOUR = 3600000, DAY = 24 * HOUR, START = Date.UTC(2027, 0, 1, 6, 4), ZONE = 'America/Los_Angeles';   // 10:04 PM there, on December 31
const LATER = 'The fix is live. Check again in a day whether the errors are gone.', TODO = 'Check whether the errors are gone, in 1 day';
const said = (todo) => ({ ok: true, out: JSON.stringify(todo), why: '' }), NONE = { ok: true, out: 'NONE', why: '' };
const ERRORS = said({ todo: 'Check whether the errors are gone', in: '1 day' });

/** A chat: `answer` is what the model says next, or a function of the question; `full` why the list takes nothing. */
function chat() {
  const c = { at: START, isOn: true, answer: ERRORS, full: '', asked: [], added: [], changes: 0, log: [] };
  c.offer = createChatOffer({
    isOn: () => c.isOn, now: () => c.at, zone: () => ZONE, changed: () => { c.changes++; }, log: (line) => c.log.push(line),
    ask: async (question) => { c.asked.push(question); return typeof c.answer === 'function' ? c.answer(question) : c.answer; },
    add: (todo) => { if (c.full) throw new Error(c.full); c.added.push(todo); },
  });
  // a click on the offer as the chat's page shows it
  c.take = (there) => c.offer.take((c.offer.view() || {}).text, there); c.drop = () => c.offer.drop((c.offer.view() || {}).text);
  /** The same, its model's answer held back until `go` is called with it. */
  c.holds = () => { let go; c.answer = () => new Promise((resolve) => { go = resolve; }); return (answer) => go(answer); };
  return c;
}

test('an answer that leaves something for later offers a to-do, which a click puts on the list with its alert', async () => {
  const c = chat(); assert.strictEqual(c.offer.view(), null);
  await c.offer.ended(LATER);
  assert.ok(c.asked.length === 1 && c.asked[0].includes(`<answer>\n${LATER}\n</answer>`) && c.asked[0].includes('December 31, 2026, at 22:04'), c.asked[0]);
  assert.deepStrictEqual([c.offer.view(), c.changes, c.added], [{ text: TODO }, 1, []]);
  assert.deepStrictEqual(c.log, ['offered, in 1 day']);
  c.at = START + HOUR; c.take('Asia/Seoul');
  assert.deepStrictEqual(c.added, [{ text: TODO, alert: { due: START + HOUR + DAY, said: ['in 1 day'] } }], 'a length of time counts from the click');
  assert.deepStrictEqual([c.offer.view(), c.changes], [{ text: TODO, due: START + HOUR + DAY }, 2]);
  c.take(ZONE); assert.deepStrictEqual([c.added.length, c.changes], [1, 2], 'once');
});

test('from a day on, a length goes by the clock on the wall where the click is', async () => {
  const c = chat(); c.at = Date.UTC(2027, 2, 13, 18); await c.offer.ended(LATER); c.take('Asia/Seoul');   // the clocks go forward that night, but not there
  c.answer = said({ todo: 'Ask Lee', in: '1 day' }); await c.offer.ended(LATER); c.take(ZONE);
  assert.deepStrictEqual(c.added.map((x) => x.alert.due - c.at), [DAY, 23 * HOUR]);
});

test('a day that the answer names is that day, whenever the click comes', async () => {
  const c = chat(); c.answer = said({ todo: 'Merge PR 12', on: '2027-01-04', at: '18:00' });
  await c.offer.ended('Merge PR 12 on Monday after 6 PM.'); c.at = START + 9 * DAY; c.take('Asia/Seoul');
  assert.deepStrictEqual(c.added, [{ text: 'Merge PR 12, on Mon, Jan 4 at 6 PM', alert: { due: Date.UTC(2027, 0, 5, 2), said: ['on Mon, Jan 4 at 6 PM'] } }]);
  assert.deepStrictEqual(c.log, ['offered, on Mon, Jan 4 at 6 PM']);
});

test('no model is asked about an answer with no words of a time to come, none at all, or with this switched off', async () => {
  const c = chat();
  for (const answer of ['All 12 tests pass.', '', undefined]) await c.offer.ended(answer);
  c.isOn = false; await c.offer.ended(LATER);
  assert.deepStrictEqual([c.asked, c.offer.view(), c.changes, c.log], [[], null, 0, []]);
});

test('an answer that leaves nothing, or a model that gives none, is no offer: why is in the log, and no words are', async () => {
  const c = chat();
  c.answer = NONE; await c.offer.ended(LATER);
  c.answer = { ok: false, out: '', why: 'offline' }; await c.offer.ended(LATER);
  c.answer = () => { throw new Error('no program'); }; await c.offer.ended(LATER);
  assert.deepStrictEqual([c.offer.view(), c.changes, c.log], [null, 0, ['none: it leaves nothing for later', 'none: offline', 'none: no program']]);
});

test('an offer goes with the next message, and so does one that is still on its way', async () => {
  const c = chat(); c.offer.clear(); assert.strictEqual(c.changes, 0);
  await c.offer.ended(LATER); c.offer.clear();
  assert.deepStrictEqual([c.offer.view(), c.changes], [null, 2]);
  const go = c.holds(), over = c.offer.ended(LATER); c.offer.clear(); go(ERRORS); await over;
  assert.deepStrictEqual([c.offer.view(), c.changes, c.log.at(-1)], [null, 2, 'not taken: it came too late']);
  c.answer = ERRORS; await c.offer.ended(LATER); c.take(ZONE); c.offer.clear();
  assert.strictEqual(c.offer.view(), null, 'what says that it was added, too');
});

test('a turn that begins by itself leaves the offer, unless its answer makes another', async () => {
  const c = chat(); await c.offer.ended(LATER);
  await c.offer.ended('The tests in the background passed.'); assert.deepStrictEqual(c.offer.view(), { text: TODO });
  c.answer = NONE; await c.offer.ended('They ran for 2 hours, and the next run is tomorrow.'); assert.deepStrictEqual(c.offer.view(), { text: TODO });
  c.take(ZONE); c.answer = said({ todo: 'Merge PR 12', in: '2 hours' });
  await c.offer.ended('Merge PR 12 in 2 hours.'); assert.deepStrictEqual(c.offer.view(), { text: 'Merge PR 12, in 2 hours' }, 'one to click, though the last was added');
  // of two that are asked about at once, the later one counts
  const first = c.holds(), one = c.offer.ended(LATER), second = c.holds(), two = c.offer.ended('Merge PR 13 in 3 hours.');
  second(said({ todo: 'Merge PR 13', in: '3 hours' })); await two; first(ERRORS); await one;
  assert.deepStrictEqual(c.offer.view(), { text: 'Merge PR 13, in 3 hours' });
});

test('one that was added, or closed, is not offered again; one that went with a message may be', async () => {
  const c = chat(), known = () => /one of them again:\n([^]*)$/.exec(c.asked.at(-1))?.[1].trim().split('\n') || [];
  await c.offer.ended(LATER); c.offer.clear(); await c.offer.ended(LATER);
  assert.deepStrictEqual([known(), c.offer.view()], [[], { text: TODO }]);
  c.drop(); assert.deepStrictEqual([c.offer.view(), c.changes, c.added], [null, 4, []]);
  await c.offer.ended(LATER);
  assert.deepStrictEqual([known(), c.offer.view(), c.log.at(-1)], [[`- ${TODO}`], null, 'none: it was added or closed before']);
  c.answer = said({ todo: 'Merge PR 12', in: '2 hours' }); await c.offer.ended(LATER); c.take(ZONE); c.drop();
  assert.strictEqual(c.offer.view(), null); await c.offer.ended(LATER); assert.deepStrictEqual(known(), [`- ${TODO}`, '- Merge PR 12, in 2 hours'], 'each of them once');
  // the last ten are kept
  for (let n = 1; n <= 9; n++) { c.answer = said({ todo: `Look at ${n}`, in: '1 day' }); await c.offer.ended(LATER); c.drop(); }
  await c.offer.ended(LATER); assert.deepStrictEqual([known().length, known()[0], known()[9]], [10, '- Merge PR 12, in 2 hours', '- Look at 9, in 1 day']);
});

test('with no offer there, a click or a × does nothing', () => {
  const c = chat(); c.take(ZONE); c.drop(); assert.deepStrictEqual([c.added, c.changes], [[], 0]);
});

test('nor does one that was on an offer which another has taken the place of meanwhile', async () => {
  const c = chat(); await c.offer.ended(LATER);
  c.answer = said({ todo: 'Merge PR 12', in: '2 hours' }); await c.offer.ended('Merge PR 12 in 2 hours.');
  for (const text of [TODO, undefined]) { c.offer.take(text, ZONE); c.offer.drop(text); }
  assert.deepStrictEqual([c.added, c.offer.view(), c.changes], [[], { text: 'Merge PR 12, in 2 hours' }, 2]);
});

test('a list that takes nothing leaves the offer there, and the click says why', async () => {
  const c = chat(); await c.offer.ended(LATER); c.full = 'no space left';
  assert.throws(() => c.take(ZONE), /^Error: no space left$/);
  assert.deepStrictEqual([c.offer.view(), c.changes], [{ text: TODO }, 1]);
  c.full = ''; c.take(ZONE); assert.deepStrictEqual([c.added.length, c.offer.view().due], [1, START + DAY]);
});

test('switched off, what is there is not shown, and what is on its way is not taken', async () => {
  const c = chat(); await c.offer.ended(LATER);
  c.isOn = false; assert.strictEqual(c.offer.view(), null); c.isOn = true; assert.deepStrictEqual(c.offer.view(), { text: TODO });
  c.offer.clear(); const go = c.holds(), over = c.offer.ended(LATER); c.isOn = false; go(ERRORS); await over; c.isOn = true;
  assert.deepStrictEqual([c.offer.view(), c.log.at(-1)], [null, 'not taken: switched off or closed meanwhile']);
});
