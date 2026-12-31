'use strict';
// Sync round (design 530, "Accounts", "The query", "Polling").
const test = require('node:test'); const assert = require('node:assert');
const { createSync } = require('../src/sync');
const { createTracker } = require('../src/tracker');
const { GitHubError } = require('../src/github');
const { NoGhError } = require('../src/accounts');

const item = (n, o = {}) => ({
  id: `PR_${n}`, url: `https://github.com/acme/widgets/pull/${n}`, updatedAt: `2026-01-0${n}T00:00:00Z`, headOid: `head${n}`,
  mergeable: 'MERGEABLE', mergeState: 'CLEAN', isDraft: false, reviewDecision: null, rollup: 'SUCCESS', ...o,
});
const full = (it) => ({
  state: 'OPEN', author: 'octo-dev',
  ...it, number: Number(it.id.slice(3)), title: `Change ${it.id}`, repo: 'acme/widgets', account: '',
  checks: it.checks || [{ name: 'test', state: 'success' }], reviews: [], unresolvedThreads: 0, mergeMethods: { squash: true, merge: true, rebase: true },
});
const RATE_OK = { remaining: 4000, resetAt: '2026-03-01T01:00:00Z', cost: 1 };
const T0 = Date.parse('2026-03-01T00:00:00Z');

function setup({ logins = ['octo-dev'], lists = {}, byUrl = {}, tokenFails = {}, rate = () => RATE_OK, onRound, onSignedIn } = {}) {
  const calls = { list: [], detail: [], tokens: [], byUrl: [], accounts: 0 };
  const clock = { t: T0 };
  const state = { lists: { ...lists }, auth: {}, logins: [...logins], allowed: null, withheld: new Set() };   // withheld: ids GitHub lists but gives no details of
  const accounts = {
    list: async () => {
      calls.accounts++;
      const out = state.logins.filter((l) => !state.allowed || state.allowed.includes(l));
      if (state.asGhLists) state.asGhLists();   // gh has read its accounts, and now asks GitHub about each
      if (!out.length) throw new NoGhError();
      return out;
    },
    token: async (login, o) => {
      calls.tokens.push([login, !!(o && o.fresh)]);
      if (tokenFails[login] && (o && o.fresh ? tokenFails[login].fresh : tokenFails[login].first)) throw new Error(`${login}: gh login expired, run \`gh auth login\``);
      return `tok-${login}${o && o.fresh ? '-fresh' : ''}`;
    },
  };
  const client = {
    listPrs: async (token) => {
      const login = token.replace(/^tok-/, '').replace(/-fresh$/, '');
      calls.list.push(token);
      const s = state.lists[login];
      if (typeof s === 'function') return s(token);
      return { items: s || [], rateLimit: rate() };
    },
    detailPrs: async (token, ids) => {
      calls.detail.push(ids);
      if (state.detailError) throw state.detailError;
      const all = [...Object.values(state.lists).flatMap((s) => (Array.isArray(s) ? s : [])), ...Object.values(byUrl), item(1)];
      return { prs: ids.filter((id) => !state.withheld.has(id)).map((id) => full(all.find((i) => i.id === id))), rateLimit: rate() };
    },
    prByUrl: async (token, url) => { calls.byUrl.push([token, url]); if (state.byUrlError) throw state.byUrlError; return byUrl[url] ? full(byUrl[url]) : null; },
  };
  const tracker = createTracker({ now: () => clock.t });
  const sync = createSync({ accounts, client, tracker, now: () => clock.t, onRound, onSignedIn });
  return { sync, tracker, calls, clock, state };
}
const nums = (tr) => tr.rows().map((r) => r.pr.number).sort();

test('only changed PRs get detail', async () => {
  const { sync, calls, state, tracker } = setup({ lists: { 'octo-dev': [item(1), item(2)] } });
  await sync.run();
  assert.deepStrictEqual(calls.detail, [['PR_1', 'PR_2']]);
  state.lists['octo-dev'] = [item(1), item(2, { updatedAt: '2026-02-02T00:00:00Z' })];
  await sync.run();
  assert.deepStrictEqual(calls.detail, [['PR_1', 'PR_2'], ['PR_2']]);
  assert.deepStrictEqual(nums(tracker), [1, 2]);
  assert.ok(tracker.rows().every((r) => r.pr.account === 'octo-dev'));
});

test('no detail call when nothing changed, and dropped PRs leave the cache', async () => {
  const { sync, calls, state, tracker } = setup({ lists: { 'octo-dev': [item(1), item(2)] } });
  await sync.run();
  state.lists['octo-dev'] = [item(1)];
  await sync.run();
  assert.strictEqual(calls.detail.length, 1);
  assert.deepStrictEqual(nums(tracker), [1]);
  state.lists['octo-dev'] = [item(1), item(2)];
  await sync.run();
  assert.deepStrictEqual(calls.detail[1], ['PR_2'], 'a PR that comes back is new again');
});

test('pending rollup always refreshed', async () => {
  const { sync, calls } = setup({ lists: { 'octo-dev': [item(1, { rollup: 'PENDING' }), item(2, { rollup: 'EXPECTED' }), item(3)] } });
  await sync.run();
  await sync.run();
  assert.deepStrictEqual(calls.detail, [['PR_1', 'PR_2', 'PR_3'], ['PR_1', 'PR_2']]);
});

test('a PR is read again while one of its checks runs, though the rollup says FAILURE, and then no more', async () => {
  // GitHub's rollup is FAILURE from the first check that fails or is cancelled, and stays so once that one has run again
  const lists = (test) => [
    item(1, { rollup: 'FAILURE', checks: [{ name: 'review', state: 'success' }, { name: 'test', state: test }] }),
    item(2, { rollup: 'FAILURE', checks: [{ name: 'test', state: 'failure' }] }),
  ];
  const { sync, calls, state, tracker } = setup({ lists: { 'octo-dev': lists('pending') } });
  const text = () => tracker.rows().find((r) => r.pr.number === 1).state.text;
  await sync.run();
  await sync.run();
  assert.strictEqual(text(), 'checks 1/2');
  state.lists['octo-dev'] = lists('success');
  await sync.run();
  assert.strictEqual(text(), 'merge');
  await sync.run();
  assert.deepStrictEqual(calls.detail, [['PR_1', 'PR_2'], ['PR_1'], ['PR_1']]);
});

test('a PR is read again for checks that GitHub did not give, and not for more of them than are ever read', async () => {
  const more = { name: 'more checks', state: 'pending' };
  const { sync, calls } = setup({ lists: { 'octo-dev': [item(1, { checks: [more] }), item(2, { checks: [{ ...more, tooMany: true }] })] } });
  await sync.run();
  await sync.run();
  assert.deepStrictEqual(calls.detail, [['PR_1', 'PR_2'], ['PR_1']]);
});

test('401 then fresh token succeeds', async () => {
  const { sync, calls, tracker, state } = setup({ lists: { 'octo-dev': [item(1)] } });
  state.lists['octo-dev'] = (token) => {
    if (!token.endsWith('-fresh')) throw new GitHubError('auth', 'bad credentials', { status: 401 });
    return { items: [item(1)], rateLimit: RATE_OK };
  };
  await sync.run();
  assert.deepStrictEqual(calls.tokens, [['octo-dev', false], ['octo-dev', true]]);
  assert.deepStrictEqual(nums(tracker), [1]);
  assert.deepStrictEqual(tracker.notes(), []);
});

test('401 twice drops account', async () => {
  const { sync, tracker, state } = setup({ lists: { 'octo-dev': [item(1)] } });
  await sync.run();
  assert.deepStrictEqual(nums(tracker), [1]);
  state.lists['octo-dev'] = () => { throw new GitHubError('auth', 'bad credentials', { status: 401 }); };
  await sync.run();
  assert.deepStrictEqual(nums(tracker), []);
  assert.deepStrictEqual(tracker.notes(), ['octo-dev: gh login expired, run `gh auth login`']);
});

test('token failure drops account', async () => {
  const { sync, tracker } = setup({ lists: { 'octo-dev': [item(1)] }, tokenFails: { 'octo-dev': { first: true } } });
  await sync.run();
  assert.deepStrictEqual(tracker.notes(), ['octo-dev: gh login expired, run `gh auth login`']);
});

test('partial keeps rows and continues with other accounts', async () => {
  const { sync, tracker, state } = setup({
    logins: ['octo-dev', 'octo-work'],
    lists: { 'octo-dev': [item(1)], 'octo-work': [item(3)] },
  });
  await sync.run();
  state.detailError = new GitHubError('partial', 'search incomplete');
  state.lists['octo-dev'] = [item(1, { updatedAt: '2026-02-01T00:00:00Z' })];
  state.lists['octo-work'] = [item(3)];
  await sync.run();
  assert.deepStrictEqual(nums(tracker), [1, 3]);
  assert.deepStrictEqual(tracker.notes(), ['octo-dev: search incomplete']);
});

test('http error is treated like partial', async () => {
  const { sync, tracker, state } = setup({ lists: { 'octo-dev': [item(1)] } });
  state.lists['octo-dev'] = () => { throw new GitHubError('http', 'HTTP 500', { status: 500 }); };
  await sync.run();
  assert.deepStrictEqual(tracker.notes(), ['octo-dev: HTTP 500']);
});

test('a good round clears the account note', async () => {
  const { sync, tracker, state } = setup({ lists: { 'octo-dev': [item(1)] } });
  state.lists['octo-dev'] = () => { throw new GitHubError('partial', 'incomplete'); };
  await sync.run();
  assert.strictEqual(tracker.notes().length, 1);
  state.lists['octo-dev'] = [item(1)];
  await sync.run();
  assert.deepStrictEqual(tracker.notes(), []);
});

test('throttle and offline are rethrown', async () => {
  for (const kind of ['throttle', 'offline']) {
    const { sync, state } = setup({ lists: { 'octo-dev': [item(1)] } });
    state.lists['octo-dev'] = () => { throw new GitHubError(kind, 'x', { retryAfterMs: 1234 }); };
    await assert.rejects(sync.run(), (e) => e.kind === kind && e.retryAfterMs === 1234);
  }
});

test('rate floor throws rate wait', async () => {
  const resetAt = new Date(T0 + 90000).toISOString();
  const { sync } = setup({ lists: { 'octo-dev': [item(1)] }, rate: () => ({ remaining: 150, resetAt, cost: 1 }) });
  const d = new Date(T0 + 90000);
  const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  await assert.rejects(sync.run(), (e) => e instanceof Error && e.kind === 'rate' && e.retryAfterMs === 90000
    && e.message === `GitHub rate limit, resuming at ${hhmm}`);
});

test('rate data without a reset time is ignored', async () => {
  const { sync } = setup({ lists: { 'octo-dev': [item(1)] }, rate: () => ({ remaining: 0, resetAt: '', cost: 0 }) });
  await sync.run();
});

test('watched url included until listed', async () => {
  const other = item(9, { url: 'https://github.com/acme/api/pull/9' });
  const url = other.url;
  const { sync, tracker, calls, state } = setup({ lists: { 'octo-dev': [item(1)] }, byUrl: { [url]: other } });
  await sync.run();
  sync.watch(url);
  await sync.run();
  assert.deepStrictEqual(calls.byUrl, [['tok-octo-dev', url]]);
  assert.deepStrictEqual(nums(tracker), [1, 9]);
  await sync.run();
  assert.strictEqual(calls.byUrl.length, 2, 'still watched while not listed');
  assert.deepStrictEqual(nums(tracker), [1, 9]);
  state.lists['octo-dev'] = [item(1), other];
  await sync.run();
  await sync.run();
  assert.strictEqual(calls.byUrl.length, 2, 'unwatched once listed');
  assert.deepStrictEqual(nums(tracker), [1, 9]);
});

test('watched row stays when a later account is throttled', async () => {
  const other = item(9, { url: 'https://github.com/acme/api/pull/9' });
  const { sync, tracker, state } = setup({ logins: ['octo-dev', 'octo-work'], lists: { 'octo-dev': [item(1)], 'octo-work': [item(3)] }, byUrl: { [other.url]: other } });
  sync.watch(other.url);
  await sync.run();
  assert.deepStrictEqual(nums(tracker), [1, 3, 9]);
  state.lists['octo-work'] = () => { throw new GitHubError('throttle', 'slow', { retryAfterMs: 1000 }); };
  await assert.rejects(sync.run(), (e) => e.kind === 'throttle');
  assert.deepStrictEqual(nums(tracker), [1, 3, 9]);
});

test('watched row stays when prByUrl fails', async () => {
  const other = item(9, { url: 'https://github.com/acme/api/pull/9' });
  const byUrl = { [other.url]: other };
  const { sync, tracker, state } = setup({ lists: { 'octo-dev': [item(1)] }, byUrl });
  sync.watch(other.url);
  await sync.run();
  assert.deepStrictEqual(nums(tracker), [1, 9]);
  for (const kind of ['partial', 'http', 'throttle']) {
    state.byUrlError = new GitHubError(kind, 'x', { retryAfterMs: 1000 });
    if (kind === 'throttle') await assert.rejects(sync.run(), (e) => e.kind === 'throttle'); else await sync.run();
    assert.deepStrictEqual(nums(tracker), [1, 9], kind);
  }
});

test('rate wait is floored at 5 s', async () => {
  const resetAt = new Date(T0 - 60000).toISOString();
  const { sync } = setup({ lists: { 'octo-dev': [item(1)] }, rate: () => ({ remaining: 5, resetAt, cost: 1 }) });
  await assert.rejects(sync.run(), (e) => e.kind === 'rate' && e.retryAfterMs === 5000);
});

test('unparseable rate reset is ignored', async () => {
  const { sync } = setup({ lists: { 'octo-dev': [item(1)] }, rate: () => ({ remaining: 5, resetAt: 'not a date', cost: 1 }) });
  await sync.run();
});

test('watch and fast open a five minute window', () => {
  const { sync, clock } = setup();
  assert.ok(sync.fastUntil() <= 0);
  sync.fast();
  assert.strictEqual(sync.fastUntil(), T0 + 300000);
  clock.t += 1000;
  sync.watch('https://github.com/acme/api/pull/9');
  assert.strictEqual(sync.fastUntil(), T0 + 301000);
});

test('tokenFor returns the account token', async () => {
  const { sync } = setup();
  assert.strictEqual(await sync.tokenFor('octo-dev'), 'tok-octo-dev');
});

test('no gh sets note and retries in 30 s', async () => {
  const { sync, tracker } = setup({ logins: [] });
  await assert.rejects(sync.run(), (e) => e.kind === 'rate' && e.retryAfterMs === 30000 && e.local === true && e.message === 'Sign in with `gh auth login`');
  assert.deepStrictEqual(tracker.notes(), ['Sign in with `gh auth login`']);
});

test('onSignedIn: true when gh lists a login, false when it has none', async () => {
  const seen = [];
  const { sync, state } = setup({ logins: [], lists: { 'octo-dev': [item(1)] }, onSignedIn: (v) => seen.push(v) });
  await assert.rejects(sync.run(), (e) => e.local);
  assert.deepStrictEqual(seen, [false]);
  state.logins = ['octo-dev'];
  await sync.run();
  assert.deepStrictEqual(seen, [false, true]);
  state.logins = [];
  sync.relist();
  await assert.rejects(sync.run(), (e) => e.local);
  assert.deepStrictEqual(seen, [false, true, false]);
});

test('a good account list clears the global note', async () => {
  const { sync, tracker } = setup({ lists: { 'octo-dev': [item(1)] } });
  tracker.setGlobalNote('old');
  await sync.run();
  assert.deepStrictEqual(tracker.notes(), []);
});

test('onRound reports each successful account with its PR count and summed cost', async () => {
  const rounds = [];
  const { sync } = setup({ logins: ['octo-dev', 'octo-work'], lists: { 'octo-dev': [item(1), item(2)], 'octo-work': [] }, onRound: (r) => rounds.push(r) });
  await sync.run();
  assert.deepStrictEqual(rounds, [{ login: 'octo-dev', count: 2, cost: 2 }, { login: 'octo-work', count: 0, cost: 1 }]);
});

test('accounts are listed on start and on relist, not every poll', async () => {
  const { sync, calls } = setup({ lists: { 'octo-dev': [item(1)] } });
  await sync.run(); await sync.run(); await sync.run();
  assert.strictEqual(calls.accounts, 1);
  sync.relist();
  await sync.run(); await sync.run();
  assert.strictEqual(calls.accounts, 2);
});

test('after a round that dropped an account, or had no gh, accounts are listed again', async () => {
  const { sync, calls, state } = setup({ logins: ['octo-dev', 'octo-work'], lists: { 'octo-dev': [item(1)], 'octo-work': [item(3)] } });
  await sync.run();
  state.lists['octo-work'] = () => { throw new GitHubError('auth', 'bad credentials', { status: 401 }); };
  await sync.run();
  assert.strictEqual(calls.accounts, 1);
  state.lists['octo-work'] = [item(3)];
  await sync.run();
  assert.strictEqual(calls.accounts, 2, 'relisted after the drop');
  await sync.run();
  assert.strictEqual(calls.accounts, 2);
  const saved = state.logins; state.logins = [];
  sync.relist();
  await assert.rejects(sync.run(), (e) => e.local);
  assert.strictEqual(calls.accounts, 3);
  state.logins = saved;
  await sync.run();
  assert.strictEqual(calls.accounts, 4, 'relisted after no gh');
});

// gh lists an account whose token has expired too, so one it lists no more was signed out of it, by the Connections page's
// Remove or by hand (note 110, "GitHub accounts")
test('a login no longer listed is dropped without a note: gh has it no more, or the settings leave it out', async () => {
  const { sync, tracker, state } = setup({ logins: ['octo-dev', 'octo-work'], lists: { 'octo-dev': [item(1)], 'octo-work': [item(3, { url: 'https://github.com/acme/api/pull/3' })] } });
  await sync.run();
  assert.deepStrictEqual(nums(tracker), [1, 3]);
  state.logins = ['octo-dev'];
  sync.relist();
  await sync.run();
  assert.deepStrictEqual(nums(tracker), [1]);
  assert.deepStrictEqual(tracker.notes(), []);
  // and one that had expired takes its note with it
  state.logins = ['octo-dev', 'octo-work'];
  state.lists['octo-work'] = () => { throw new GitHubError('auth', 'bad credentials', { status: 401 }); };
  sync.relist();
  await sync.run();
  assert.deepStrictEqual(tracker.notes(), ['octo-work: gh login expired, run `gh auth login`']);
  state.logins = ['octo-dev'];
  await sync.run();
  assert.deepStrictEqual([nums(tracker), tracker.notes()], [[1], []]);

  const b = setup({ logins: ['octo-dev', 'octo-work'], lists: { 'octo-dev': [item(1)], 'octo-work': [item(3, { url: 'https://github.com/acme/api/pull/3' })] } });
  await b.sync.run();
  b.state.allowed = ['octo-dev'];
  b.sync.relist();
  await b.sync.run();
  assert.deepStrictEqual(nums(b.tracker), [1]);
  assert.deepStrictEqual(b.tracker.notes(), []);
});

test('a listing asked for while gh is at one comes after it: an account removed or added meanwhile isn\'t missed', async () => {
  const widgets = [item(1)], api = [item(3, { url: 'https://github.com/acme/api/pull/3' })], docs = [item(4, { url: 'https://github.com/acme/docs/pull/4' })];
  const { sync, tracker, state, calls } = setup({ logins: ['octo-dev', 'octo-work'], lists: { 'octo-dev': widgets, 'octo-work': api, 'octo-new': docs } });
  await sync.run();
  assert.deepStrictEqual([nums(tracker), calls.accounts], [[1, 3], 1]);
  state.asGhLists = () => { state.asGhLists = null; state.logins = ['octo-dev', 'octo-new']; sync.relist(); };
  sync.relist();
  await sync.run();
  assert.deepStrictEqual([sync.status().logins, nums(tracker), calls.accounts], [['octo-dev', 'octo-new'], [1, 4], 3]);
  await sync.run();
  assert.strictEqual(calls.accounts, 3, 'once more, not at each round');
});

test('listing the accounts again leaves the rows of one that is still there as they are, with what is new in them', async () => {
  const { sync, tracker, state } = setup({ lists: { 'octo-dev': [item(1)] } });
  await sync.run();
  state.lists['octo-dev'] = [item(1), item(2)];
  await sync.run();
  const marks = () => tracker.rows().map((r) => [r.pr.number, r.highlight]).sort();
  assert.deepStrictEqual(marks(), [[1, false], [2, true]]);
  sync.relist();
  await sync.run();
  assert.deepStrictEqual(marks(), [[1, false], [2, true]]);
});

test('a watched PR that is not open is unwatched and never shown', async () => {
  for (const st of ['MERGED', 'CLOSED']) {
    const other = item(9, { url: 'https://github.com/acme/api/pull/9', state: st });
    const { sync, tracker, calls } = setup({ lists: { 'octo-dev': [item(1)] }, byUrl: { [other.url]: other } });
    assert.strictEqual(sync.watch(other.url), true);
    await sync.run();
    assert.deepStrictEqual(nums(tracker), [1], st);
    await sync.run();
    assert.strictEqual(calls.byUrl.length, 1, `${st}: unwatched`);
  }
});

test('a watched PR goes to the account that authored it; one no account authored is ignored', async () => {
  const mine = item(9, { url: 'https://github.com/acme/api/pull/9', author: 'octo-work' });
  const theirs = item(8, { url: 'https://github.com/acme/api/pull/8', author: 'someone-else' });
  const { sync, tracker, calls } = setup({
    logins: ['octo-dev', 'octo-work'], lists: { 'octo-dev': [item(1)], 'octo-work': [] },
    byUrl: { [mine.url]: mine, [theirs.url]: theirs },
  });
  sync.watch(mine.url); sync.watch(theirs.url);
  await sync.run();
  assert.deepStrictEqual(nums(tracker), [1, 9]);
  assert.strictEqual(tracker.rows().find((r) => r.pr.number === 9).pr.account, 'octo-work');
  await sync.run();
  assert.deepStrictEqual(calls.byUrl.map((c) => c[1]), [mine.url, theirs.url, mine.url], 'the stranger\'s PR is unwatched');
  assert.deepStrictEqual(nums(tracker), [1, 9], 'and the watched row survives octo-work\'s apply');
});

test('unwatch stops fetching and the row does not come back', async () => {
  const other = item(9, { url: 'https://github.com/acme/api/pull/9' });
  const { sync, tracker, calls } = setup({ lists: { 'octo-dev': [item(1)] }, byUrl: { [other.url]: other } });
  sync.watch(other.url);
  await sync.run();
  assert.deepStrictEqual(nums(tracker), [1, 9]);
  tracker.remove(other.url);
  sync.unwatch(other.url);
  await sync.run();
  assert.strictEqual(calls.byUrl.length, 1);
  assert.deepStrictEqual(nums(tracker), [1]);
});

test('watch accepts only github.com PR urls', async () => {
  const { sync, calls } = setup({ lists: { 'octo-dev': [item(1)] } });
  for (const bad of [undefined, null, '', 'undefined', 'https://github.com/acme/api/issues/9', 'https://example.com/acme/api/pull/9',
    'http://github.com/acme/api/pull/9', 'https://github.com/acme/api/pull/9/files', 'https://github.com/acme/pull/9']) {
    assert.strictEqual(sync.watch(bad), false, String(bad));
  }
  assert.strictEqual(sync.fastUntil(), 0, 'a rejected watch does not speed up polling');
  await sync.run();
  assert.deepStrictEqual(calls.byUrl, []);
});

test('a rate error from GitHub is rethrown to the poller, rows kept', async () => {
  const { sync, tracker, state } = setup({ lists: { 'octo-dev': [item(1)] } });
  await sync.run();
  state.lists['octo-dev'] = () => { throw new GitHubError('rate', 'GitHub rate limit, resuming at 09:05', { retryAfterMs: 9000 }); };
  await assert.rejects(sync.run(), (e) => e.kind === 'rate' && e.retryAfterMs === 9000 && !e.local);
  assert.deepStrictEqual(nums(tracker), [1]);
});

const MINA = [{ kind: 'user', id: 'mina-dev', name: 'Mina Park' }], LEE = [{ kind: 'user', id: 'lee', name: null }];
const asks = (tracker, n = 1) => tracker.rows().find((r) => r.pr.number === n).pr.asked;

test('who is asked, as GitHub answered, stands until a reading begun five seconds later has come', async () => {
  const { sync, tracker, calls, clock, state } = setup({ lists: { 'octo-dev': [item(1, { asked: [] }), item(2, { asked: [] })] } });
  await sync.run();
  clock.t += 60000;
  sync.setAsked(item(1).url, MINA);
  clock.t += 4999;
  await sync.run();
  assert.deepStrictEqual(calls.detail[1], ['PR_1'], 'read again, though its list says nothing new');
  assert.deepStrictEqual([asks(tracker), asks(tracker, 2)], [MINA, []], 'GitHub may not have it yet: its answer stands');
  clock.t += 1;
  state.lists['octo-dev'] = [item(1, { asked: LEE }), item(2, { asked: [] })];
  await sync.run();
  assert.deepStrictEqual(calls.detail[2], ['PR_1']);
  assert.deepStrictEqual(asks(tracker), LEE, 'what GitHub says now');
  await sync.run();
  assert.strictEqual(calls.detail.length, 3, 'and that is all');
});

test('each PR asked on is settled for itself, and not by a round that did not read it', async () => {
  const { sync, tracker, clock, state } = setup({ lists: { 'octo-dev': [item(1, { asked: [] }), item(2, { asked: [] })] } });
  await sync.run();
  for (const n of [1, 2]) sync.setAsked(item(n).url, MINA);
  clock.t += 5000;
  state.withheld.add('PR_1').add('PR_2');
  await sync.run();
  assert.deepStrictEqual([asks(tracker), asks(tracker, 2)], [MINA, MINA], 'the rows kept are of before the ask');
  state.withheld.clear();
  await sync.run();
  assert.deepStrictEqual([asks(tracker), asks(tracker, 2)], [[], []]);
});

test('an ask answered while a round runs is not undone by what that round read before it', async () => {
  const { sync, tracker, clock, state } = setup({ lists: { 'octo-dev': [item(1, { asked: [] })] } });
  await sync.run();
  clock.t += 60000;
  state.lists['octo-dev'] = () => {
    clock.t += 9000;   // a slow round: the answer comes long after it began
    sync.setAsked(item(1).url, MINA);
    return { items: [item(1, { updatedAt: '2026-02-02T00:00:00Z' })], rateLimit: RATE_OK };
  };
  await sync.run();
  assert.deepStrictEqual(asks(tracker), MINA);
});

test('nor by a round begun before the answer that ends long after it', async () => {
  const { sync, tracker, clock, state } = setup({ lists: { 'octo-dev': [item(1, { asked: [] })] } });
  await sync.run();
  clock.t += 60000;
  state.lists['octo-dev'] = () => {
    sync.setAsked(item(1).url, MINA);
    clock.t += 9000;   // what it reads may be of before the ask all the same
    return { items: [item(1, { updatedAt: '2026-02-02T00:00:00Z' })], rateLimit: RATE_OK };
  };
  await sync.run();
  assert.deepStrictEqual(asks(tracker), MINA);
});

test('an ask with no answer: the PR is read again, and what GitHub says stands at once', async () => {
  const { sync, tracker, calls, clock, state } = setup({ lists: { 'octo-dev': [item(1, { asked: [] })] } });
  await sync.run();
  sync.setAsked(item(1).url, null);
  state.lists['octo-dev'] = [item(1, { asked: LEE })];
  await sync.run();
  assert.deepStrictEqual([calls.detail.length, asks(tracker)], [2, LEE]);
  clock.t += 5000;
  await sync.run(); await sync.run();
  assert.strictEqual(calls.detail.length, 3, 'once more when GitHub has surely got it, then no more');
});

test('a watched PR keeps the answer too, though it is read at every round', async () => {
  const other = item(9, { url: 'https://github.com/acme/api/pull/9', asked: [] });
  const { sync, tracker, clock } = setup({ lists: { 'octo-dev': [item(1)] }, byUrl: { [other.url]: other } });
  sync.watch(other.url);
  await sync.run();
  sync.setAsked(other.url, MINA);
  await sync.run();
  assert.deepStrictEqual(asks(tracker, 9), MINA);
  clock.t += 5000;
  await sync.run();
  assert.deepStrictEqual(asks(tracker, 9), []);
});

const H = 3600000;
const hiddenGone = async (byUrl, extra = {}) => {
  const ctx = setup({ lists: { 'octo-dev': [item(1), item(2)] }, byUrl, ...extra });
  await ctx.sync.run();
  ctx.tracker.hide(item(1).url);
  ctx.state.lists['octo-dev'] = [item(2)];
  return ctx;
};

test('a hidden PR missing from a list and fetched by URL as MERGED or CLOSED leaves the hidden list', async () => {
  for (const st of ['MERGED', 'CLOSED']) {
    const { sync, tracker, calls } = await hiddenGone({ [item(1).url]: item(1, { state: st }) });
    await sync.run();
    assert.deepStrictEqual(calls.byUrl.map((c) => c[1]), [item(1).url], st);
    assert.deepStrictEqual(tracker.hiddenUrls(), [], st);
  }
});

test('a hidden PR missing from a list but still OPEN by URL keeps its hide', async () => {
  const { sync, tracker } = await hiddenGone({ [item(1).url]: item(1) });
  await sync.run(); await sync.run();
  assert.deepStrictEqual(tracker.hiddenUrls(), [item(1).url]);
  assert.deepStrictEqual(nums(tracker), [2], 'the row is not shown from the URL fetch');
});

test('a failed URL fetch of a missing hidden PR keeps the hide', async () => {
  const { sync, tracker, state } = await hiddenGone({});
  state.byUrlError = new Error('boom');
  await sync.run();
  assert.deepStrictEqual(tracker.hiddenUrls(), [item(1).url]);
});

const seven = async () => {
  const items = [1, 2, 3, 4, 5, 6, 7].map((n) => item(n));
  const ctx = setup({ lists: { 'octo-dev': items } });
  await ctx.sync.run();
  for (const i of items) ctx.tracker.hide(i.url);
  ctx.state.lists['octo-dev'] = [];
  return ctx;
};
const fetched = (calls, from, to) => calls.byUrl.slice(from, to).map((c) => Number(c[1].split('/').pop()));

test('missing hidden PRs: 5 per round, rotating (6th and 7th next, 10 total over two rounds)', async () => {
  const { sync, calls, clock } = await seven();
  await sync.run();
  assert.deepStrictEqual(fetched(calls, 0), [1, 2, 3, 4, 5]);
  clock.t += 15 * 60000;
  await sync.run();
  assert.deepStrictEqual(fetched(calls, 5), [6, 7, 1, 2, 3]);
  assert.strictEqual(calls.byUrl.length, 10);
});

test('a missing hidden PR is not fetched again within 15 minutes; the cap applies after that filter', async () => {
  const { sync, calls, clock } = await seven();
  await sync.run();
  clock.t += 60000;
  await sync.run();
  assert.deepStrictEqual(fetched(calls, 5), [6, 7], 'only the unchecked ones');
  clock.t += 60000;
  await sync.run();
  assert.strictEqual(calls.byUrl.length, 7, 'nothing is due');
  clock.t += 15 * 60000;
  await sync.run();
  assert.strictEqual(calls.byUrl.length, 12, 'due again, capped at five');
});

test('a failed list round leaves missingSince unset and the hide intact', async () => {
  for (const kind of ['partial', 'http', 'refused', 'auth']) {
    const ctx = setup({ lists: { 'octo-dev': [item(1)] } });
    await ctx.sync.run();
    ctx.tracker.hide(item(1).url);
    ctx.state.lists['octo-dev'] = () => { throw new GitHubError(kind, 'x', { status: 401 }); };
    await ctx.sync.run().catch(() => {});
    assert.deepStrictEqual(ctx.tracker.hiddenUrls(), [item(1).url], kind);
    assert.strictEqual(ctx.tracker.hiddenEntries()[0].missingSince, null, kind);
    assert.strictEqual(ctx.calls.byUrl.length, 0, kind);
  }
});

test('with two accounts and one list failing, the by-URL check skips that account\'s hides', async () => {
  const mine = item(1); const theirs = item(2);
  const { sync, tracker, calls, state } = setup({
    logins: ['octo-dev', 'octo-work'], lists: { 'octo-dev': [mine], 'octo-work': [theirs] },
    byUrl: { [theirs.url]: item(2, { state: 'MERGED' }), [mine.url]: item(1, { state: 'MERGED' }) },
  });
  await sync.run();
  tracker.hide(mine.url); tracker.hide(theirs.url);
  state.lists['octo-dev'] = [];
  state.lists['octo-work'] = () => { throw new GitHubError('http', 'HTTP 500', { status: 500 }); };
  await sync.run();
  assert.deepStrictEqual(calls.byUrl.map((c) => c[1]), [mine.url], 'only the account whose list succeeded');
  assert.deepStrictEqual(tracker.hiddenUrls(), [theirs.url]);
});
