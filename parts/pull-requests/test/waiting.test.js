'use strict';
// What the Repos side bar's Needs you and Review requests show (design 530, "Review requests"): a fake client and rows.
const test = require('node:test'); const assert = require('node:assert');
const { createWaiting, EVERY_MS, KEPT_MS } = require('../src/waiting');
const { offSaid } = require('../src/switches');

const DAY = (n) => `2026-02-0${n}T00:00:00Z`;
const ask = (n, more = {}) => ({ url: `u${n}`, repo: 'acme/widgets', number: n, title: `Ask ${n}`, author: 'Ben Doe', bot: false, isDraft: false, createdAt: `opened ${n}`, updatedAt: DAY(1), ...more });
const own = (n, state, more = {}) => ({
  pr: { url: `u${n}`, repo: 'acme/tools', number: n, title: `Mine ${n}`, account: 'octo-dev', createdAt: `opened ${n}`, updatedAt: DAY(1), ...more.pr },
  state: { rule: 3, key: '3:test', text: 'CI failed: test', dot: 'red', actionable: true, ...state }, hidden: !!more.hidden,
});

function world(answers = {}) {
  const w = { now: 1e9, logins: ['octo-dev'], rows: [], note: null, kept: [], told: 0, asked: [], answers, off: [] };
  w.waiting = createWaiting({
    client: { reviewRequests: async (token) => { w.asked.push(token); const a = w.answers[token]; if (a instanceof Error) throw a; return { more: 0, named: [], all: [], ...a }; } },
    tokenFor: async (l) => `tok-${l}`, logins: () => w.logins, rows: () => w.rows, note: () => w.note, off: () => new Set(w.off),
    cleared: { get: () => w.kept, set: (v) => { w.kept = v; } }, now: () => w.now, onChange: () => { w.told++; },
  });
  w.round = async () => { w.now += EVERY_MS; await w.waiting.run(); return w.waiting.view(); };
  return w;
}
const urls = (list) => list.map((r) => r.url);
const failure = (kind, message = kind) => Object.assign(new Error(message), { kind });

test('before a reading: nothing checked; with no account: not signed in', async () => {
  const w = world();
  assert.deepStrictEqual(w.waiting.view(), { signedIn: true, checked: false, needsYou: [], off: null, requests: { you: [], teams: [], bots: [], more: 0 }, notes: [] });
  w.logins = [];
  assert.strictEqual(w.waiting.view().signedIn, false);
  w.logins = ['octo-dev'];
  assert.strictEqual((await w.round()).checked, true);
});

test('by name, his teams\' and the bots\' apart, the newest first; only those by name need him', async () => {
  const w = world({ 'tok-octo-dev': {
    named: [ask(1), ask(2, { updatedAt: DAY(3), isDraft: true })],
    all: [ask(1), ask(2, { updatedAt: DAY(3) }), ask(3), ask(4, { updatedAt: DAY(2) }), ask(5, { bot: true }), ask(6, { bot: true, updatedAt: DAY(2) })], more: 7,
  } });
  const v = await w.round();
  assert.deepStrictEqual([urls(v.requests.you), urls(v.requests.teams), urls(v.requests.bots), v.requests.more], [['u2', 'u1'], ['u4', 'u3'], ['u6', 'u5'], 7]);
  assert.deepStrictEqual(v.needsYou, [
    { url: 'u2', repo: 'acme/widgets', number: 2, title: 'Ask 2', author: 'Ben Doe', account: 'octo-dev', isDraft: true, opened: 'opened 2', at: DAY(3), why: 'asks your review', dot: 'ask', mark: `review|${DAY(3)}` },
    { url: 'u1', repo: 'acme/widgets', number: 1, title: 'Ask 1', author: 'Ben Doe', account: 'octo-dev', isDraft: false, opened: 'opened 1', at: DAY(1), why: 'asks your review', dot: 'ask', mark: `review|${DAY(1)}` },
  ]);
  assert.ok(![...v.requests.teams, ...v.requests.bots].some((r) => 'bot' in r));
});

test('a bot\'s PR that asks him by name needs him', async () => {
  const w = world({ 'tok-octo-dev': { named: [ask(1, { bot: true })], all: [ask(1, { bot: true })] } });
  const v = await w.round();
  assert.deepStrictEqual([urls(v.needsYou), urls(v.requests.you), urls(v.requests.bots)], [['u1'], ['u1'], []]);
});

test('his own PRs that need a move: not the others, the hidden, or those of an account gone', async () => {
  const w = world();
  w.rows = [own(1, {}), own(2, { actionable: false }), own(3, {}, { hidden: true }), own(4, {}, { pr: { account: 'octo-old' } }),
    own(5, { rule: 9, key: '9', text: 'merge', dot: 'green' }, { pr: { updatedAt: DAY(2) } })];
  const v = await w.round();
  assert.deepStrictEqual(v.needsYou.map((r) => [r.url, r.author, r.why, r.dot, r.mark]), [
    ['u5', null, 'ready to merge', 'green', `9|${DAY(2)}`], ['u1', null, 'CI failed: test', 'red', `3:test|${DAY(1)}`]]);
  assert.deepStrictEqual(v.needsYou[1], { url: 'u1', repo: 'acme/tools', number: 1, title: 'Mine 1', author: null,
    account: 'octo-dev', isDraft: false, opened: 'opened 1', at: DAY(1), why: 'CI failed: test', dot: 'red', mark: `3:test|${DAY(1)}` }, 'a whole row');
  assert.deepStrictEqual(v.requests, { you: [], teams: [], bots: [], more: 0 });
});

test('two accounts: a PR once, under You when either is asked by name, and his own before a request', async () => {
  const w = world({
    'tok-octo-dev': { all: [ask(1), ask(2)], more: 1 },
    'tok-octo-work': { named: [ask(1), ask(9), ask(3)], all: [ask(1), ask(9), ask(3), ask(2)], more: 2 },
  });
  w.logins = ['octo-dev', 'octo-work'];
  w.rows = [own(9, {})];
  const v = await w.round();
  assert.deepStrictEqual(urls(v.requests.you), ['u1', 'u3', 'u9']);
  assert.deepStrictEqual(v.requests.teams.map((r) => [r.url, r.account]), [['u2', 'octo-dev']]);
  assert.strictEqual(v.requests.more, 3);
  assert.deepStrictEqual(v.needsYou.map((r) => [r.url, r.why]), [['u1', 'asks your review'], ['u3', 'asks your review'], ['u9', 'CI failed: test']]);
  w.logins = ['octo-dev'];
  assert.deepStrictEqual(urls(w.waiting.view().requests.you), [], 'an account gone takes its own');
});

test('Clear takes a row out until the PR changes; another of the rows, or an old mark, clears nothing', async () => {
  const w = world({ 'tok-octo-dev': { named: [ask(1), ask(2)] } });
  let v = await w.round();
  const [one, two] = v.needsYou;
  assert.strictEqual(w.waiting.clear(one.url, 'review|before'), false);
  assert.strictEqual(w.waiting.clear('u7', one.mark), false);
  assert.strictEqual(w.waiting.clear(1, one.mark), false);
  assert.strictEqual(w.waiting.clear(one.url), false);
  assert.deepStrictEqual(w.kept, []);
  const told = w.told;
  assert.strictEqual(w.waiting.clear(one.url, one.mark), true);
  assert.strictEqual(w.told, told + 1);
  assert.strictEqual(w.waiting.clear(two.url, two.mark), true);
  assert.strictEqual(w.waiting.clear(two.url, two.mark), true);
  assert.deepStrictEqual(w.kept, [{ url: 'u1', mark: one.mark }, { url: 'u2', mark: two.mark }], 'once each');
  assert.deepStrictEqual(urls(w.waiting.view().requests.you), ['u1', 'u2'], 'it still asks');
  w.answers['tok-octo-dev'] = { named: [ask(1), ask(2, { updatedAt: DAY(4) })] };
  v = await w.round();
  assert.deepStrictEqual(urls(v.needsYou), ['u2'], 'something new on it');
});

test('a clear of his own PR ends once it needs no move of his, so the same reason later is back', async () => {
  const w = world({ 'tok-octo-dev': { named: [ask(1)] } });
  w.rows = [own(5, {})];
  for (const r of (await w.round()).needsYou) w.waiting.clear(r.url, r.mark);
  await w.round();
  assert.deepStrictEqual(urls(w.kept).sort(), ['u1', 'u5'], 'both still wait');
  w.rows = [own(5, { actionable: false })];
  await w.round();
  assert.deepStrictEqual(urls(w.kept), ['u1'], 'its checks run again');
  w.rows = [own(5, {})];
  assert.deepStrictEqual(urls((await w.round()).needsYou), ['u5']);
});

test('a PR the search leaves out for a round stays cleared; a day out of every list ends its clear', async () => {
  const w = world({ 'tok-octo-dev': { named: [ask(1)] } });
  for (const r of (await w.round()).needsYou) w.waiting.clear(r.url, r.mark);
  w.answers['tok-octo-dev'] = {};
  await w.round();
  const since = w.now;
  assert.deepStrictEqual(w.kept, [{ url: 'u1', mark: `review|${DAY(1)}`, gone: since }]);
  w.answers['tok-octo-dev'] = { named: [ask(1)] };
  assert.deepStrictEqual((await w.round()).needsYou, []);
  assert.deepStrictEqual(w.kept, [{ url: 'u1', mark: `review|${DAY(1)}` }], 'back, it starts again');
  w.answers['tok-octo-dev'] = {};
  await w.round();
  w.now += KEPT_MS - EVERY_MS - 1;
  await w.round();
  assert.strictEqual(w.kept.length, 1);
  w.answers['tok-octo-dev'] = failure('http');
  w.now += 1;
  await w.round();
  assert.strictEqual(w.kept.length, 1, 'not while an account can\'t be read');
  w.answers['tok-octo-dev'] = {};
  await w.round();
  assert.deepStrictEqual(w.kept, []);
});

test('a failed reading, or none of an account, ends no clear and keeps the last list, with a note', async () => {
  const w = world({ 'tok-octo-dev': { named: [ask(1)] }, 'tok-octo-work': { named: [ask(2)] } });
  w.logins = ['octo-dev', 'octo-work'];
  for (const r of (await w.round()).needsYou) w.waiting.clear(r.url, r.mark);
  w.answers = { 'tok-octo-dev': {}, 'tok-octo-work': failure('partial', 'No answer') };
  const v = await w.round();
  assert.ok(w.kept.length === 2 && !w.kept.some((c) => 'gone' in c));
  assert.deepStrictEqual(urls(v.requests.you), ['u2'], 'the other account is read all the same');
  assert.deepStrictEqual(v.notes, ['octo-work: No answer']);
  w.logins = ['octo-dev'];
  assert.deepStrictEqual(w.waiting.view().notes, [], 'an account gone takes its note');
  w.logins = [];
  await w.round();
  assert.strictEqual(w.kept.length, 2, 'signed out: nothing is known');
  w.logins = ['octo-dev', 'octo-work'];
  w.answers = { 'tok-octo-dev': {}, 'tok-octo-work': {} };
  assert.deepStrictEqual((await w.round()).notes, []);
  assert.ok(w.kept.length === 2 && w.kept.every((c) => c.gone === w.now), 'all read: gone from now');
});

test('a first account that fails leaves the next its turn; a throttle, no network and a rate limit stop the round', async () => {
  for (const kind of ['auth', 'http', undefined]) {
    const w = world({ 'tok-octo-dev': failure(kind, 'no'), 'tok-octo-work': { named: [ask(2)] } });
    w.logins = ['octo-dev', 'octo-work'];
    assert.deepStrictEqual(urls((await w.round()).needsYou), ['u2'], String(kind));
  }
  for (const kind of ['throttle', 'offline', 'rate']) {
    const w = world({ 'tok-octo-dev': failure(kind), 'tok-octo-work': {} });
    w.logins = ['octo-dev', 'octo-work'];
    await assert.rejects(w.round(), { kind });
    assert.deepStrictEqual(w.asked, ['tok-octo-dev'], kind);
    assert.deepStrictEqual(w.waiting.view().notes, [], 'the poller\'s own note says it');
    const second = world({ 'tok-octo-dev': { named: [ask(1)] }, 'tok-octo-work': failure(kind) });
    second.logins = ['octo-dev', 'octo-work'];
    await assert.rejects(second.round(), { kind });
    assert.deepStrictEqual([second.told, urls(second.waiting.view().needsYou)], [1, ['u1']], 'what was read before it is told');
  }
});

test('the poller\'s note comes first', async () => {
  const w = world({ 'tok-octo-dev': failure('http', 'HTTP 502') });
  await w.round();
  w.note = 'Offline, retrying';
  assert.deepStrictEqual(w.waiting.view().notes, ['Offline, retrying', 'octo-dev: HTTP 502']);
});

test('read at most every 30 s, but at once after a Refresh; told only of a change', async () => {
  assert.deepStrictEqual([EVERY_MS, KEPT_MS], [30000, 24 * 3600000], 'as note 512 says');
  const w = world({ 'tok-octo-dev': { named: [ask(1)] } });
  await w.round();
  assert.deepStrictEqual([w.asked.length, w.told], [1, 1]);
  w.now += EVERY_MS - 1;
  await w.waiting.run();
  assert.deepStrictEqual([w.asked.length, w.told], [1, 1]);
  w.rows = [own(5, {})];
  await w.waiting.run();
  assert.deepStrictEqual([w.asked.length, w.told], [1, 2], 'his own rows are new each round');
  w.now += 1;
  await w.waiting.run();
  assert.deepStrictEqual([w.asked.length, w.told], [2, 2]);
  w.waiting.again();
  await w.waiting.run();
  assert.strictEqual(w.asked.length, 3);
  w.waiting.changed();
  assert.strictEqual(w.told, 2);
});

// ---- a switch for each of its two rules (note 613)
const REVIEWS = 'reviews asked of you', YOURS = 'your own PRs that need you';
/** Why each PR is in Needs you with these rules off. */
const whys = (w, off) => { w.off = off; return w.waiting.view().needsYou.map((r) => r.why); };

test('a rule switched off takes its PRs out of Needs you and nothing else; on again, they are back', async () => {
  const w = world({ 'tok-octo-dev': { named: [ask(1), ask(2)], all: [ask(1), ask(2), ask(3), ask(4, { bot: true })], more: 2 } });
  w.rows = [own(5, {}), own(6, { rule: 9, key: '9', text: 'merge', dot: 'green' })];
  w.note = 'Offline, retrying';
  const on = await w.round();
  assert.deepStrictEqual([urls(on.needsYou), on.off], [['u1', 'u2', 'u5', 'u6'], null]);
  for (const [off, left, names] of [[['reviews'], ['u5', 'u6'], [REVIEWS]], [['yours'], ['u1', 'u2'], [YOURS]], [['yours', 'reviews'], [], [REVIEWS, YOURS]]]) {
    w.off = off;
    assert.deepStrictEqual(w.waiting.view(), { ...on, needsYou: on.needsYou.filter((r) => left.includes(r.url)), off: offSaid(names) }, String(off));
  }
  assert.deepStrictEqual(w.kept, [], 'nothing is cleared');
  w.off = [];
  assert.deepStrictEqual(w.waiting.view(), on);
});

test('a switch is told, also when it takes no row out, and asks GitHub nothing', async () => {
  const w = world();
  await w.round();
  for (const off of [['reviews'], ['reviews', 'yours'], ['yours'], []]) {
    const told = w.told;
    w.off = off;
    w.waiting.changed(); w.waiting.changed();
    assert.strictEqual(w.told, told + 1, String(off));
  }
  assert.strictEqual(w.asked.length, 1);
});

test('what a switch hides goes on as before: its clears stay, and what is new on it shows once it is on', async () => {
  const w = world({ 'tok-octo-dev': { named: [ask(1), ask(2)] } });
  w.rows = [own(5, {}), own(6, {})];
  for (const r of (await w.round()).needsYou.filter((r) => ['u1', 'u5'].includes(r.url))) w.waiting.clear(r.url, r.mark);
  const cleared = w.kept;
  w.off = ['reviews', 'yours'];
  assert.deepStrictEqual((await w.round()).needsYou, []);
  assert.deepStrictEqual(w.kept, cleared, 'a switch ends no clear');
  w.off = [];
  assert.deepStrictEqual(urls(w.waiting.view().needsYou), ['u2', 'u6']);
  // while both are off, a push to the one; and the other's checks run again and fail again
  w.off = ['reviews', 'yours'];
  w.answers['tok-octo-dev'] = { named: [ask(1, { updatedAt: DAY(2) }), ask(2)] };
  w.rows = [own(5, { actionable: false }), own(6, {})];
  await w.round();
  w.rows = [own(5, {}), own(6, {})];
  await w.round();
  w.off = [];
  assert.deepStrictEqual(urls(w.waiting.view().needsYou), ['u1', 'u2', 'u5', 'u6']);
});

test('a Clear is kept also when its rule was switched off just before the click', async () => {
  const w = world({ 'tok-octo-dev': { named: [ask(1)] } });
  w.rows = [own(5, {})];
  const [one, five] = (await w.round()).needsYou;
  w.off = ['reviews', 'yours'];
  assert.strictEqual(w.waiting.clear(one.url, five.mark), false, 'not one that has changed since');
  assert.deepStrictEqual([w.waiting.clear(one.url, one.mark), w.waiting.clear(five.url, five.mark)], [true, true]);
  assert.deepStrictEqual(whys(w, []), []);
});

test('his own PR that also asks his other account waits by the other rule while one is off', async () => {
  const both = async () => {
    const w = world({ 'tok-octo-work': { named: [ask(9)] } });
    w.logins = ['octo-dev', 'octo-work'];
    w.rows = [own(9, {})];
    await w.round();
    return w;
  };
  const clearShown = (w) => { for (const r of w.waiting.view().needsYou) assert.strictEqual(w.waiting.clear(r.url, r.mark), true); };
  let w = await both();
  assert.deepStrictEqual([[], ['reviews'], ['yours'], ['reviews', 'yours']].map((off) => whys(w, off)), [['CI failed: test'], ['CI failed: test'], ['asks your review'], []]);
  // cleared as his own, it stays out by the other rule too, until something new happens on it
  w.off = [];
  clearShown(w);
  assert.deepStrictEqual(whys(w, ['yours']), []);
  w.answers['tok-octo-work'] = { named: [ask(9, { updatedAt: DAY(2) })] };
  w.rows = [own(9, {}, { pr: { updatedAt: DAY(2) } })];
  await w.round();
  assert.deepStrictEqual(whys(w, ['yours']), ['asks your review']);
  // cleared as a request, it stays out as one whatever its own state, which he hasn't seen: that shows with its rule on
  w = await both();
  w.off = ['yours'];
  clearShown(w);
  w.rows = [own(9, { key: '5', text: 'changes requested' })];
  assert.deepStrictEqual(whys(w, ['yours']), []);
  assert.deepStrictEqual(whys(w, []), ['changes requested']);
});
