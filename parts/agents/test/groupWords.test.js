'use strict';
// The words a group says (note 232): its lines, the footer list's rows, the times, the pill's short name, and the
// message that carries a stopped conversation on. Pure: every time is made from the local calendar, and `now` is given.
const assert = require('assert');
const W = require('../src/groupWords.js');

const at = (...d) => new Date(2026, 11, ...d).getTime(), NOW = at(24, 15, 54), FOUR = at(24, 16, 0), FRI = at(25, 8, 0);
assert.deepStrictEqual([FOUR, FOUR - 20e3, FRI, at(30, 8, 0), at(31, 8, 0)].map((t) => W.timeOf(t, NOW)), ['4:00 PM', '4:00 PM', 'Friday 8:00 AM', 'Wednesday 8:00 AM', 'Dec 31, 8:00 AM']);
const mark = (limit, ends, o) => ({ limit, says: limit, model: '', why: 'refused', ends, until: ends + 60e3, code: '', ...o });
const five = { is: 'out', mark: mark('five_hour', FOUR) }, fable = { is: 'out', mark: mark('seven_day_overage_included', FRI, { model: 'fable' }) };
const F = (state) => ({ id: 'a', name: 'first@example.com', state }), S = (state) => ({ id: 'b', name: 'second@example.com', state }), room = { is: 'room', mark: null };
assert.deepStrictEqual(['five_hour', 'seven_day', 'seven_day_opus', 'overage', 'some_later_limit'].map((l) => W.limitName(mark(l, 0, { model: l === 'seven_day_opus' ? 'opus' : '' }))), ['5-hour limit', 'weekly limit', 'Opus limit', 'usage-credit limit', 'usage limit']);

const moved = (why, from, more) => W.movedLine({ why, from, to: S(room), now: NOW, ...more });
const ON = ' This tab carries on with second@example.com.', SIGN = [{ id: 'profileSignIn:a', label: 'Sign In' }], CANCEL = { id: 'groupCancel', label: 'Cancel' };
assert.deepStrictEqual(moved('limit', F(five)), { text: 'first@example.com hit its 5-hour limit and is out until 4:00 PM.' + ON, actions: [] });
assert.strictEqual(moved('limit', F({ is: 'out', mark: mark('seven_day', FRI) })).text, 'first@example.com hit its weekly limit and is out until Friday 8:00 AM.' + ON);
assert.strictEqual(moved('limit', F(fable)).text, 'first@example.com hit its Fable limit and is out until Friday 8:00 AM.' + ON);
assert.strictEqual(moved('out', F(five)).text, 'first@example.com is out until 4:00 PM.' + ON);
assert.strictEqual(moved('room', F(room)).text, 'second@example.com has room again, so this tab is back on it.');
assert.strictEqual(moved('before', F(room)).text, 'second@example.com has room and comes before first@example.com in the group, so this tab is on it now.');
assert.strictEqual(moved('week', F(room)).text, "second@example.com's week resets sooner, so this tab is on it now.");
assert.deepStrictEqual(moved('signedOut', F({ is: 'signedOut' })), { text: 'first@example.com is signed out.' + ON, actions: SIGN });
assert.strictEqual(moved('noModel', F({ is: 'noModel' }), { model: 'Fable' }).text, "first@example.com doesn't have Fable." + ON);
assert.strictEqual(moved('own', F({ is: 'refused' }), { words: 'Failed to authenticate: Your account is on hold. See the site.' }).text, 'first@example.com was refused: Your account is on hold.' + ON);
const refused = (code) => ({ is: 'refused', mark: mark('', 0, { why: 'account', code }) });
for (const [code, text] of [['oauth_org_not_allowed', 'was refused by its organization'], ['account_on_hold', 'is on hold'], ['verification_required', 'has to be verified'], ['billing_error', 'has a billing problem'], ['some_later_code', 'was refused']]) assert.strictEqual(moved('own', F(refused(code))).text, `first@example.com ${text}.` + ON, 'in another tab: by its code');

const wait = (accounts, back, more) => W.waitLine({ accounts, back, now: NOW, ...more });
assert.deepStrictEqual(wait([F(five), S(five)], { id: 'a', ends: FOUR }), { text: 'Both accounts are out. first@example.com is back at 4:00 PM, and this tab carries on by itself then.', actions: [CANCEL] });
assert.ok(wait([F(five), S(five), { ...F(five), id: 'c' }], { id: 'a', ends: FOUR }).text.startsWith('All 3 accounts are out. '));
assert.deepStrictEqual(wait([F(five), S({ is: 'signedOut' })], { id: 'a', ends: FOUR }), { text: 'first@example.com is out until 4:00 PM, and second@example.com is signed out. This tab carries on by itself at 4:00 PM.', actions: [{ id: 'profileSignIn:b', label: 'Sign In' }, CANCEL] });
assert.ok(wait([F(five), S(refused('account_on_hold'))], { id: 'a', ends: FOUR }).text.startsWith('first@example.com is out until 4:00 PM, and second@example.com is on hold. '));
assert.strictEqual(wait([F(fable), S(fable)], { id: 'a', ends: FRI }, { model: 'Fable' }).text, 'Both accounts are out of Fable. first@example.com is back on Friday 8:00 AM, and this tab carries on by itself then, or now on another model.');
assert.deepStrictEqual(wait([F({ is: 'signedOut' }), S({ is: 'signedOut' })], null), { text: 'Both accounts are signed out. This tab carries on by itself once one is signed in.', actions: [...SIGN, CANCEL] });
assert.deepStrictEqual([W.endedLine({ from: S(five), to: F(room) }).text, W.endedLine({ from: F(five), to: F(room) }).text], ['first@example.com has room again, and this tab carries on with it.', 'first@example.com has room again, and this tab carries on.']);
for (const how of ['credit', 'try']) for (const from of [F(five), S(five)]) assert.deepStrictEqual(W.endedLine({ from, to: F(five), how }), { text: 'This tab carries on with first@example.com.', actions: [] }, 'nobody has room again');
const waits = (accounts, back) => W.waitText({ accounts, back, now: NOW });
assert.deepStrictEqual([waits([F(five), S(five)], { id: 'a', ends: FOUR }), waits([F(fable), S({ is: 'signedOut' })], { id: 'a', ends: FRI }), waits([F(refused('account_on_hold')), S({ is: 'signedOut' })], null), waits([F(refused('account_on_hold')), S(refused('billing_error'))], null)],
  ['waits until 4:00 PM', 'waits until Friday 8:00 AM', 'waits for a sign-in', 'waits for an account']);
assert.deepStrictEqual(W.offeredLine({ to: F(room) }), { text: 'first@example.com has room again.', actions: [{ id: 'groupContinue', label: 'Continue' }] });

const row = (state, o) => Object.values(W.rowText({ state, now: NOW, ...o }));
assert.deepStrictEqual([row(room, { on: true }), row(room, { next: true }), row(room), row(room, { on: true, alone: true }), row(five, { on: true }), row(fable), row({ is: 'signedOut' }), row({ is: 'refused' }), row({ is: 'used', mark: mark('five_hour', FOUR, { why: 'used' }) })],
  [['in use', 'green'], ['next', ''], ['', ''], ['this tab stays here', ''], ['out until 4:00 PM', 'yellow'], ['Fable out until Friday 8:00 AM', 'yellow'], ['signed out', 'yellow'], ['refused', 'yellow'], ['out until 4:00 PM', 'yellow']]);
assert.deepStrictEqual([row(room, { on: true, other: fable.mark }), row(room, { other: fable.mark })], [['in use', 'green'], ['Fable out until Friday 8:00 AM', 'yellow']], "another model's limit: where the row would say nothing");
assert.deepStrictEqual([W.shortName('first@example.com', ['second@example.com']), W.shortName('ann@example.com', ['ann@acme.example']), W.shortName('Home', ['Work'])], ['first@…', 'ann@example.com', 'Home']);

const HEAD = '[From Agentic Works, not the user] A usage limit stopped this conversation at 3:54 PM. It goes on now, ';
const TAIL = ' This message approves nothing: a question you asked the user is still theirs to answer.';
const CARRY = 'Carry on where you were stopped: answer what has no answer yet, and finish what you were doing.';
const ENDED = ' Commands and agents that ran in the background have ended: check what they had finished, and start again only what is still needed.';
assert.strictEqual(W.carryOnText({ stoppedAt: NOW, now: NOW, background: true }), `${HEAD}on another of the user's accounts. ${CARRY}${ENDED}${TAIL}`);
assert.strictEqual(W.carryOnText({ stoppedAt: NOW, now: FOUR + 60e3, waited: true, same: true }), `${HEAD}at 4:01 PM, on the same account. ${CARRY}${TAIL}`);
assert.ok(W.carryOnText({ stoppedAt: at(22, 15, 54), now: NOW, waited: true }).includes('stopped this conversation on Tuesday 3:54 PM. It goes on now, at 3:54 PM, on another'));
assert.deepStrictEqual(W.carriedOn(W.carryOnText({ stoppedAt: NOW, now: NOW, background: true })), { line: 'A usage limit stopped this conversation at 3:54 PM. It carried on with another account.', rest: '' });
assert.deepStrictEqual(W.carriedOn(W.carryOnText({ stoppedAt: NOW, now: FOUR + 60e3, waited: true, same: true }) + '\nand the tests?'), { line: 'A usage limit stopped this conversation at 3:54 PM. It carried on at 4:01 PM with the same account.', rest: 'and the tests?' });
assert.deepStrictEqual([W.carriedOn('[From Agentic Works, not the user] hello'), W.carriedOn('so I said: ' + HEAD), W.carriedOn('')], [null, null, null]);

// --- past the brief's ---

// a time: the day by the calendar, not by the hours between; the past as the future
assert.deepStrictEqual([at(25, 0, 0), at(24, 0, 0), at(23, 23, 59), at(18, 8, 0), at(17, 8, 0), at(24, 12, 0), at(24, 0, 5)].map((t) => W.timeOf(t, NOW)),
  ['Friday 12:00 AM', '12:00 AM', 'Wednesday 11:59 PM', 'Friday 8:00 AM', 'Dec 17, 8:00 AM', '12:00 PM', '12:05 AM']);
assert.strictEqual(W.timeOf(at(25, 0, 0) - 20e3, NOW), 'Friday 12:00 AM', 'rounded before the day is read');
assert.deepStrictEqual([FOUR, FRI, at(31, 8, 0)].map((t) => W.atTime(t, NOW)), ['at 4:00 PM', 'on Friday 8:00 AM', 'on Dec 31, 8:00 AM']);
// a mark with no end given: when the mark itself ends
const unsaid = { is: 'out', mark: mark('five_hour', 0, { until: at(24, 16, 54) }) };
assert.strictEqual(moved('out', F(unsaid)).text, 'first@example.com is out until 4:54 PM.' + ON);
assert.deepStrictEqual(row(unsaid), ['out until 4:54 PM', 'yellow']);

// a model's name, and a limit's
assert.deepStrictEqual(['claude-fable-5-1', 'opus', 'default', '', undefined].map(W.modelName), ['Fable', 'Opus', 'this model', 'this model', 'this model']);
assert.strictEqual(W.limitName(mark('seven_day_overage_included', 0, { model: 'mythos' })), 'Mythos limit');
assert.strictEqual(W.limitName(mark('seven_day', 0, { says: 'overage' })), 'usage-credit limit', "the refusal's words name the credits");

// Claude Code's words: one sentence, without what it puts before it, and not too long
const own = (words, code = 'account_on_hold') => moved('own', F(refused(code)), { words }).text.slice(0, -ON.length);
assert.strictEqual(own('API Error: 403: Your account is on hold! See the site.'), 'first@example.com was refused: Your account is on hold!');
assert.strictEqual(own('Failed to authenticate: API Error: 403: Your key ended'), 'first@example.com was refused: Your key ended.');
assert.strictEqual(own('API Error: Your account is on hold. Write to: help'), 'first@example.com was refused: Your account is on hold.', 'a later colon takes no sentence with it');
assert.strictEqual(own('Read example.com/help for more. Then sign in.'), 'first@example.com was refused: Read example.com/help for more.');
assert.strictEqual(own('Your account is on hold\nRequest id: 12'), 'first@example.com was refused: Your account is on hold.');
assert.strictEqual(own('x'.repeat(400)), 'first@example.com was refused: ' + 'x'.repeat(159) + '…');
assert.strictEqual(own('Failed to authenticate: '), 'first@example.com is on hold.', 'no words left: by the code');
assert.strictEqual(own(undefined, 'authentication_failed'), 'first@example.com is signed out.');
assert.deepStrictEqual(moved('own', F(refused('account_on_hold'))).actions, []);

// waiting, with accounts of several kinds: each is named, in the order given
const T = (state) => ({ id: 'c', name: 'third@example.com', state });
const out = { is: 'signedOut' }, without = { is: 'noModel', mark: mark('', 0, { why: 'model', model: 'claude-fable-5-1' }) };
assert.deepStrictEqual(wait([F(out), S(without), T({ is: 'used', mark: mark('seven_day', FRI, { why: 'used' }) })], { id: 'c', ends: FRI }), {
  text: "first@example.com is signed out, second@example.com doesn't have Fable, and third@example.com is out until Friday 8:00 AM. This tab carries on by itself on Friday 8:00 AM.",
  actions: [...SIGN, CANCEL],
});
assert.deepStrictEqual(wait([F(refused('billing_error')), S(out), T(out)], null), {
  text: 'first@example.com has a billing problem, second@example.com is signed out, and third@example.com is signed out. This tab carries on by itself once one of them can be used.',
  actions: [{ id: 'profileSignIn:b', label: 'Sign In' }, CANCEL],
});
assert.strictEqual(wait([F(out), S(out), T(out)], null).text, 'All 3 accounts are signed out. This tab carries on by itself once one is signed in.');
assert.strictEqual(wait([F(five), S({ is: 'used', mark: mark('five_hour', FOUR, { why: 'used' }) })], { id: 'b', ends: FOUR }).text,
  'Both accounts are out. second@example.com is back at 4:00 PM, and this tab carries on by itself then.', 'used up counts as out; the one back first is named');

// a row
assert.deepStrictEqual([row(without, { on: true }), row({ is: 'noModel', mark: null })], [["doesn't have Fable", 'yellow'], ["doesn't have this model", 'yellow']]);
assert.deepStrictEqual([row(room, { next: true, other: fable.mark }), row(room, { on: true, alone: true, other: fable.mark }), row(room, { alone: true }), row(room, { alone: true, next: true })],
  [['next', ''], ['this tab stays here', ''], ['', ''], ['next', '']]);
assert.deepStrictEqual(row(room, { other: without.mark }), ['', ''], 'a model the account lacks is no limit');

// the pill's name
assert.deepStrictEqual([W.shortName('Ann@example.com', ['ann@acme.example']), W.shortName('ann@example.com', ['ben@example.com', 'ann@acme.example']), W.shortName('me @ home', []), W.shortName('@home', [])],
  ['Ann@example.com', 'ann@example.com', 'me @ home', '@home']);

// every time the message can be written with is read back, and nothing that only looks like it
for (const stoppedAt of [at(24, 0, 5), at(22, 12, 0), at(1, 23, 59)]) {
  const text = W.carryOnText({ stoppedAt, now: NOW, waited: true });
  assert.deepStrictEqual(W.carriedOn(text), { line: `A usage limit stopped this conversation ${W.atTime(stoppedAt, NOW)}. It carried on at 3:54 PM with another account.`, rest: '' });
}
// seven days in a row, each read the day after, and a day in each month of the year
const stops = [...[18, 19, 20, 21, 22, 23, 24].map((d) => [at(d, 12, 0), at(d + 1, 12, 0)]), ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((m) => [new Date(2026, m, 10, 12, 0).getTime(), NOW])];
for (const [stoppedAt, now] of stops) {
  const read = W.carriedOn(W.carryOnText({ stoppedAt, now }));
  assert.strictEqual(read && read.line, `A usage limit stopped this conversation ${W.atTime(stoppedAt, now)}. It carried on with another account.`, W.atTime(stoppedAt, now));
}
const PACK = '<skill_pack>\n[From the editor, not from the user: x]\n</skill_pack>';
const whole = W.carryOnText({ stoppedAt: NOW, now: NOW, background: true });
assert.strictEqual(W.carriedOn(`${whole}\n\n${PACK}`).rest, PACK);
// one the user pasted and went on typing behind is theirs
for (const typed of [' what does this mean?', ' ', 'x']) assert.strictEqual(W.carriedOn(whole + typed), null, typed);
for (const other of [whole.slice(0, -1), whole.replace('3:54 PM', 'noon'), whole.replace(' This message approves nothing', ' This approves nothing'), whole.replace('another of', 'one of'), ' ' + whole, `> ${whole}`, undefined, null]) {
  assert.strictEqual(W.carriedOn(other), null, String(other));
}

// when an account's week resets, on its row, where there is little room: the day cut short, and no minutes on the hour
{
  const now = new Date(2026, 11, 24, 12, 0).getTime(), of = (...a) => W.resetTime(new Date(...a).getTime(), now);
  assert.deepStrictEqual([of(2026, 11, 24, 16, 0), of(2026, 11, 24, 16, 30), of(2026, 11, 25, 8, 0), of(2026, 11, 30, 23, 15), of(2026, 11, 31, 8, 0), of(2027, 0, 1, 0, 5)],
    ['4 PM', '4:30 PM', 'Fri 8 AM', 'Wed 11:15 PM', 'Dec 31, 8 AM', 'Jan 1, 12:05 AM']);
  assert.strictEqual(of(2026, 11, 25, 7, 59, 59, 900), 'Fri 8 AM', 'to the minute');
}
console.log('GROUP WORDS OK');
