'use strict';
// Labels and groups (note 232, "A label makes a group" and "Which account a message goes to"): who can have a label,
// the groups and their order, what state an account is in, and which one a message goes to.
const assert = require('assert');
const G = require('../src/profileGroups');

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 24, 12);

const p = (id, o) => ({ id, name: `${id}@example.com`, vendor: 'claude', way: 'signIn', ...o });
const LIST = [p('a'), p('b'), p('c'), p('x', { vendor: 'codex', way: 'chatgpt' }), p('co', { company: true }), p('k', { way: 'apiKey' })];
const all = (label) => Object.fromEntries(LIST.map((x) => [x.id, label]));
assert.deepStrictEqual(LIST.filter(G.canLabel).map((x) => x.id), ['a', 'b', 'c']);
assert.deepStrictEqual(G.groupsOf(LIST, { labels: { ...all('personal'), a: 'Personal', b: 'work' }, due: { b: true, c: true, k: true } }), [{ key: 'personal', name: 'Personal', due: ['c'], ids: ['a', 'c'] }], "the topmost account's label names it; one alone is no group");
assert.deepStrictEqual([G.cleanLabel('  my \n own  '), G.cleanLabel('x'.repeat(41)).length, G.cleanLabel(7), G.labelKey('My Own')], ['my own', 40, '', 'my own']);
assert.deepStrictEqual([G.LABEL_MAX, G.cleanLabel(`${'x'.repeat(39)} y`), G.cleanLabel(`${'x'.repeat(39)}\u{1F600}y`), G.labelKey('  My \t Own ')], [40, 'x'.repeat(39), `${'x'.repeat(39)}\u{1F600}`, 'my own'], 'trimmed again after the cut; no character is cut in two');
// a key given back is the same key: what grows in lower case is cut again
for (const text of [`${'x'.repeat(39)}\u0130`, '\u0130'.repeat(40), `${'x'.repeat(37)}\u0130 y`, 'My Own', '', 7]) assert.strictEqual(G.labelKey(G.labelKey(text)), G.labelKey(text), String(text));
assert.strictEqual(G.canLabel(null), false);

// the groups stand as their topmost accounts do, and any words are a label
{
  const list = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => p(id));
  const labels = { a: 'constructor', b: '__proto__', c: ' Constructor ', d: '__proto__', e: '  ', f: '' };
  const groups = G.groupsOf(list, { labels, due: { b: true, d: true, a: false, c: 'later' } });
  assert.deepStrictEqual(groups, [{ key: 'constructor', name: 'constructor', due: [], ids: ['a', 'c'] }, { key: '__proto__', name: '__proto__', due: ['b', 'd'], ids: ['b', 'd'] }]);
  assert.deepStrictEqual([G.groupOf(groups, 'd'), G.groupOf(groups, 'c'), G.groupOf(groups, 'e')], [groups[1], groups[0], null]);
  assert.deepStrictEqual(G.groupsOf(list, { labels: {}, due: {} }), []);
}

// the same group as before: by its key, whoever is in it now, or by its accounts under another name
{
  const g = (key, ...ids) => ({ key, ids }), was = g('personal', 'a', 'b');
  for (const now of [was, g('personal', 'b', 'c'), g('own', 'b', 'a')]) assert.strictEqual(G.sameGroup(was, now), true, JSON.stringify(now));
  for (const now of [g('own', 'a', 'b', 'c'), g('own', 'a', 'c'), g('own', 'c', 'b'), g('own', 'a')]) assert.strictEqual(G.sameGroup(was, now), false, JSON.stringify(now));
  assert.strictEqual(G.sameGroup(null, was), false);
}

// the order: the list's, but of neighbours with Due date on, by the next weekly reset; one past is moved on by whole
// weeks, one not known comes last
const WEEK = 7 * DAY;
assert.deepStrictEqual([G.nextReset(NOW - 1, NOW), G.nextReset(NOW - 2 * WEEK, NOW), G.nextReset(NOW + 5, NOW), G.nextReset(0, NOW)], [NOW + WEEK - 1, NOW + WEEK, NOW + 5, 0]);
assert.strictEqual(G.nextReset(NOW, NOW), NOW + WEEK, 'on the dot it has reset');
{
  const order = (ids, due, resets) => { const g = { key: 'k', name: 'k', due: [...due], ids: [...ids] }, had = JSON.stringify(g), out = G.orderOf(g, resets); assert.strictEqual(JSON.stringify(g), had, "the group isn't changed"); assert.notStrictEqual(out, g.ids); return out.join(''); };
  const LATE_FIRST = { a: 5, b: 4, c: 3, d: 2, e: 1 };
  assert.strictEqual(order('abc', '', LATE_FIRST), 'abc', "none on: the list's");
  assert.strictEqual(order('abc', 'abc', LATE_FIRST), 'cba');
  assert.strictEqual(order('abc', 'b', LATE_FIRST), 'abc', 'one by itself changes nothing');
  assert.strictEqual(order('abc', 'ab', LATE_FIRST), 'bac', 'one that is off keeps its place, after them');
  assert.strictEqual(order('abc', 'bc', LATE_FIRST), 'acb', 'and before them');
  assert.strictEqual(order('abc', 'ac', LATE_FIRST), 'abc', 'one that is off parts them');
  assert.strictEqual(order('abcde', 'abde', LATE_FIRST), 'bac' + 'ed', 'each run by itself');
  assert.strictEqual(order('abc', 'abc', { b: 2, c: 1 }), 'cba', 'not known: last');
  assert.strictEqual(order('abc', 'abc', {}), 'abc');
  assert.strictEqual(order('abc', 'abc', { a: 2, b: 2, c: 1 }), 'cab', "a tie keeps the list's order");

  // whether one is used before another as its week resets first
  const before = (due, resets, to, from) => G.sooner({ key: 'k', name: 'k', due: [...due], ids: [...'abc'] }, resets, to, from);
  assert.deepStrictEqual([before('ab', { a: 2, b: 1 }, 'b', 'a'), before('ab', { a: 2, b: 1 }, 'a', 'b'), before('ab', { a: 1, b: 1 }, 'b', 'a')], [true, false, false]);
  assert.deepStrictEqual([before('ab', { b: 1 }, 'b', 'a'), before('ab', { b: 1 }, 'a', 'b'), before('ab', {}, 'a', 'b')], [true, false, false], 'one not known is never the sooner');
  assert.deepStrictEqual([before('ac', { a: 2, c: 1 }, 'c', 'a'), before('a', { a: 1, b: 2 }, 'a', 'b'), before('', { a: 1, b: 2 }, 'a', 'b')], [false, false, false], 'only of neighbours that have it on');
}

// which comes next
const mark = (why, o) => ({ limit: 'five_hour', says: 'five_hour', model: '', why, at: NOW, ends: NOW + HOUR, until: NOW + HOUR + MIN, code: '', over: 0, by: '', eased: false, ...o });
const seen = [];
const acc = (id, marks = [], o) => { const made = { id, ready: true, marks, model: 'claude-opus-5-6', ...o }; seen.push(made); return made; };
const next = (...accounts) => { const c = G.choose(accounts, NOW); return [c.how, c.to, c.back && c.back.id]; };
const OUT = mark('refused'), LATER = mark('refused', { limit: 'seven_day', ends: NOW + DAY, until: NOW + DAY + MIN });
assert.deepStrictEqual(next(acc('a'), acc('b')), ['room', 'a', null]);
assert.deepStrictEqual(next(acc('a', [OUT]), acc('b')), ['room', 'b', null]);
assert.deepStrictEqual(next(acc('a', [mark('refused', { model: 'fable' })]), acc('b')), ['room', 'a', null], "a limit on another model isn't this tab's");
assert.deepStrictEqual(next(acc('a', [], { ready: false }), acc('b', [OUT]), acc('c')), ['room', 'c', null]);
assert.deepStrictEqual(next(acc('a', [mark('used')]), acc('b', [OUT])), ['credit', 'a', null], 'it has refused nothing: used before the tab waits');
assert.deepStrictEqual(next(acc('a', [mark('credits')]), acc('b')), ['room', 'b', null]);
assert.deepStrictEqual(next(acc('a', [OUT, LATER]), acc('b', [mark('refused', { until: NOW + 2 * HOUR })])), ['wait', null, 'b'], "the last of an account's marks to end");
assert.deepStrictEqual(next(acc('a', [OUT]), acc('b', [], { ready: false })), ['wait', null, 'a']);
assert.deepStrictEqual(next(acc('a', [mark('model', { model: 'claude-opus-5-6' })]), acc('b', [mark('account')])), ['try', 'a', null], 'nothing to wait for');
assert.deepStrictEqual(next(acc('a', [mark('model', { model: 'claude-opus-5-6' })]), acc('b', [LATER])), ['wait', null, 'b']);
assert.deepStrictEqual(next(acc('a', [], { ready: false }), acc('b', [], { ready: false })), ['hold', 'a', null]);
assert.deepStrictEqual(next(acc('a', [mark('account', { until: Infinity })]), acc('b', [OUT])), ['wait', null, 'b'], 'refused for a reason of its own in a tab that goes on by itself');
assert.deepStrictEqual([acc('a'), acc('a', [mark('used')]), acc('a', [OUT]), acc('a', [mark('model', { model: 'claude-opus-5-6' })]), acc('a', [], { ready: false }), acc('a', [mark('account', { code: 'authentication_failed' })]), acc('a', [mark('account', { code: 'account_on_hold' })])].map((x) => G.stateOf(x, NOW).is), ['room', 'used', 'out', 'noModel', 'signedOut', 'signedOut', 'refused']);

// when the account waited for is back: `at`, the mark's last moment, and `ends`, the limit's end, or `at` for none
{
  const back = (...accounts) => G.choose(accounts, NOW).back;
  assert.deepStrictEqual(back(acc('a', [OUT])), { id: 'a', at: NOW + HOUR + MIN, ends: NOW + HOUR });
  assert.deepStrictEqual(back(acc('a', [mark('refused', { ends: 0, until: NOW + HOUR })])), { id: 'a', at: NOW + HOUR, ends: NOW + HOUR });
  assert.deepStrictEqual(back(acc('a', [LATER, OUT]), acc('b', [mark('account', { limit: '', ends: 0, until: NOW + HOUR })])), { id: 'b', at: NOW + HOUR, ends: NOW + HOUR }, "a mark of its own that ends counts like any other");
  assert.deepStrictEqual(next(acc('a', [OUT]), acc('b', [OUT])), ['wait', null, 'a'], "back together: the first in order");
  assert.deepStrictEqual(next(acc('a', [mark('account')]), acc('b', [OUT], { ready: false })), ['try', 'a', null], "a limit of an account that can't run is nothing to wait for");
  assert.deepStrictEqual(next(acc('a', [mark('refused', { model: 'fable' }), mark('account')]), acc('b', [mark('account')])), ['try', 'a', null], "nor one on another model");
  assert.deepStrictEqual(next(acc('a', [OUT, mark('model', { model: 'claude-opus-5-6' })])), ['try', 'a', null], "no limit's end gives it the model");
  assert.deepStrictEqual(next(acc('a', [OUT, mark('account', { until: Infinity })])), ['try', 'a', null], 'nor a mark that never ends');
  assert.deepStrictEqual(next(acc('a', [], { ready: false }), acc('b', [mark('account')])), ['try', 'b', null]);
}
// marks that don't hold any more say nothing
{
  const past = mark('refused', { until: NOW }), ended = mark('refused', { over: NOW - 1, by: 'answer' });
  assert.deepStrictEqual(next(acc('a', [past, ended]), acc('b')), ['room', 'a', null]);
  assert.deepStrictEqual(G.stateOf(acc('a', [past, ended]), NOW), { is: 'room', mark: null });
}
// the mark that decides a state: by kind in this order, and of one kind the last to end
{
  const own = mark('account', { limit: '' }), no = mark('model', { model: 'claude-opus-5-6' }), used = mark('used');
  const state = (marks, o) => G.stateOf(acc('a', marks, o), NOW);
  assert.deepStrictEqual(state([used, OUT, no, own]), { is: 'refused', mark: own });
  assert.deepStrictEqual(state([used, OUT, no]), { is: 'noModel', mark: no });
  assert.deepStrictEqual(state([used, OUT]), { is: 'out', mark: OUT });
  assert.deepStrictEqual(state([mark('credits')]).is, 'used');
  assert.deepStrictEqual([state([OUT, LATER]).mark, state([LATER, OUT]).mark], [LATER, LATER]);
  assert.deepStrictEqual(state([own], { ready: false }), { is: 'signedOut', mark: null });
  assert.strictEqual(state([mark('refused', { model: 'fable' })], { model: '' }).is, 'out', "a tab whose model isn't known counts as on it");
}
// an account is room, or used, to choose exactly when it is to stateOf
for (const x of seen.slice()) {
  const how = G.choose([x], NOW).how, is = G.stateOf(x, NOW).is;
  assert.deepStrictEqual([how === 'room', how === 'credit'], [is === 'room', is === 'used'], JSON.stringify(x));
}
console.log('PROFILE GROUPS OK');
