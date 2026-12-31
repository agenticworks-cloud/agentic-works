'use strict';
// Asking for a review (design 530, "Asking for a review"): whom to offer, the search, the ask and taking one back.
const test = require('node:test'); const assert = require('node:assert');
const { createReviewers, described, keyOf } = require('../src/reviewers');
const { createTracker } = require('../src/tracker');
const { GitHubError } = require('../src/github');

const U = (n, repo = 'acme/widgets') => `https://github.com/${repo}/pull/${n}`;
const user = (id, name = null) => ({ kind: 'user', id, name });
const team = (id, name = null) => ({ kind: 'team', id, name });
const MINA = user('mina-dev', 'Mina Park'), LEE = user('Lee'), KIM = user('kim', 'Kim Doe'), PLATFORM = team('platform', 'Platform');
const pr = (n, o = {}) => ({
  id: `PR_${n}`, url: U(n, o.repo), number: n, title: `Title ${n}`, repo: 'acme/widgets', account: 'octo-work', author: 'octo-work', isDraft: false,
  updatedAt: '2026-01-01T00:00:00Z', headOid: 'h', mergeable: 'MERGEABLE', mergeState: 'BLOCKED', reviewDecision: 'REVIEW_REQUIRED',
  checks: [], reviews: [], unresolvedThreads: 0, mergeMethods: { squash: true }, asked: [], canAsk: true, ...o,
});

/** `answers`: what each client call gives, a value, or a function of its spec. Each call is kept as [name, token, spec]. */
function setup({ prs = [pr(1), pr(2)], tokenFor, ...answers } = {}) {
  const clock = { t: 1000000 };
  const tracker = createTracker({ now: () => clock.t });
  tracker.apply('octo-work', prs);
  const calls = [], said = [], polls = [], heard = [];
  const client = {};
  const given = { askedBefore: [], findPeople: { people: [], total: 0 }, findTeams: [], requestReview: [], takeBackRequest: [], ...answers };
  for (const name of Object.keys(given)) {
    client[name] = async (token, spec) => { calls.push([name, token, spec]); return typeof given[name] === 'function' ? given[name](spec) : given[name]; };
  }
  const told = [];
  const reviewers = createReviewers({
    client, tracker, now: () => clock.t, tokenFor: tokenFor || (async (login) => `tok-${login}`),
    sync: { setAsked: (url, asked) => { said.push([url, asked]); } }, pollNow: () => { polls.push(clock.t); },
    onBusyChange: () => { told.push(reviewers.busyText(U(1))); },
    onAsked: ({ repo, number }) => { heard.push([repo, number, row(number) && row(number).pr.asked]); },
  });
  const row = (n = 1) => tracker.rows().find((r) => r.pr.url === U(n));
  return { reviewers, tracker, clock, calls, said, polls, told, heard, given, row, named: (name) => calls.filter((c) => c[0] === name) };
}
const refuses = (message) => () => { throw new GitHubError('refused', message, { status: 422 }); };
const breaks = () => { throw new GitHubError('offline', 'socket hang up'); };

test('what is shown of a person and of a team, and two of one name are told apart', () => {
  assert.deepStrictEqual(described([MINA, LEE, PLATFORM, team('ops')]), [
    { key: 'user:mina-dev', label: 'Mina Park', title: 'mina-dev' },
    { key: 'user:lee', label: 'Lee', title: 'Lee' },
    { key: 'team:platform', label: 'Platform (team)', title: 'The team platform: everyone in it may be told' },
    { key: 'team:ops', label: 'ops (team)', title: 'The team ops: everyone in it may be told' },
  ]);
  const twice = [user('kim', 'Kim Doe'), user('kdoe', 'Kim Doe'), user('platform-bot', 'Platform'), PLATFORM];
  assert.deepStrictEqual(described(twice).map((r) => r.label), ['Kim Doe (kim)', 'Kim Doe (kdoe)', 'Platform (platform-bot)', 'Platform (team)']);
  // on a PR's row, short
  assert.deepStrictEqual(described([MINA, PLATFORM], true).map((r) => [r.label, r.title]), [['Mina Park', 'mina-dev'], ['Platform', 'The team platform']]);
  assert.deepStrictEqual(described(twice, true).map((r) => r.label).slice(2), ['Platform (platform-bot)', 'Platform (platform)']);
  assert.deepStrictEqual(described([]), []);
});

test('offers whom he asked before in that repo, read once in ten minutes for each repo', async () => {
  const apis = pr(3, { repo: 'acme/apis' });
  const { reviewers, calls, clock } = setup({ prs: [pr(1), pr(2), apis], askedBefore: ({ repo }) => (repo === 'acme/apis' ? [KIM] : [MINA, PLATFORM]) });
  assert.deepStrictEqual(await reviewers.offers(U(1)), [MINA, PLATFORM]);
  assert.deepStrictEqual(await reviewers.offers(U(2)), [MINA, PLATFORM], 'another PR of the same repo');
  assert.deepStrictEqual(await reviewers.offers(apis.url), [KIM]);
  assert.deepStrictEqual(calls, [['askedBefore', 'tok-octo-work', { repo: 'acme/widgets' }], ['askedBefore', 'tok-octo-work', { repo: 'acme/apis' }]]);
  clock.t += 599999;
  await reviewers.offers(U(1));
  assert.strictEqual(calls.length, 2);
  clock.t += 1;
  await reviewers.offers(U(1));
  assert.strictEqual(calls.length, 3);
});

test('two accounts in one repo each have their own', async () => {
  const { reviewers, tracker, calls } = setup({ askedBefore: [MINA] });
  tracker.apply('octo-dev', [pr(8, { account: 'octo-dev', author: 'octo-dev' })]);
  await reviewers.offers(U(1)); await reviewers.offers(U(8));
  assert.deepStrictEqual(calls.map((c) => c[1]), ['tok-octo-work', 'tok-octo-dev']);
});

test('the search, the ask and taking one back go with the sign-in of the account that has the PR', async () => {
  const { reviewers, tracker, calls } = setup({ findPeople: { people: [MINA], total: 1 }, requestReview: [KIM, MINA] });
  tracker.apply('octo-dev', [pr(8, { account: 'octo-dev', author: 'octo-dev', asked: [KIM] })]);
  await reviewers.find(U(8), 'mi');
  await reviewers.ask(U(8), 'user:mina-dev');
  await reviewers.takeBack(U(8), 'user:kim');
  assert.deepStrictEqual(calls.map((c) => [c[0], c[1]]),
    ['findPeople', 'findTeams', 'requestReview', 'takeBackRequest'].map((name) => [name, 'tok-octo-dev']));
});

test('offers ten at most, never the author, and nothing where he may not ask or for a PR that has left', async () => {
  const many = Array.from({ length: 14 }, (_, i) => user(`dev-${i}`));
  const { reviewers, calls } = setup({ prs: [pr(1), pr(2, { canAsk: false })], askedBefore: [user('Octo-Work'), ...many] });
  assert.deepStrictEqual((await reviewers.offers(U(1))).map((r) => r.id), many.slice(0, 10).map((r) => r.id));
  assert.deepStrictEqual([await reviewers.offers(U(2)), await reviewers.offers(U(99))], [[], []]);
  assert.strictEqual(calls.length, 1);
});

test('a reading of whom he asked before that fails offers nobody, and is not kept', async () => {
  const { reviewers, calls, given } = setup({ askedBefore: breaks });
  assert.deepStrictEqual(await reviewers.offers(U(1)), []);
  given.askedBefore = [MINA];
  assert.deepStrictEqual(await reviewers.offers(U(1)), [MINA], 'asked again at once');
  assert.strictEqual(calls.length, 2);
  const noToken = setup({ askedBefore: [MINA], tokenFor: async () => { throw new Error('gh login expired'); } });
  assert.deepStrictEqual(await noToken.reviewers.offers(U(1)), []);
});

test('the search finds people, then teams, without the author, and says how many more there are', async () => {
  const { reviewers, calls } = setup({ findPeople: { people: [MINA, user('octo-work', 'Octo'), KIM], total: 26 }, findTeams: [PLATFORM] });
  assert.deepStrictEqual(await reviewers.find(U(1), '  mi '), { list: [MINA, KIM, PLATFORM], more: 23, error: null });
  const spec = { owner: 'acme', name: 'widgets', text: 'mi' };
  assert.deepStrictEqual(calls, [['findPeople', 'tok-octo-work', spec], ['findTeams', 'tok-octo-work', spec]]);
});

test('the search asks GitHub nothing without a word, where he may not ask, or for a PR that has left', async () => {
  const { reviewers, calls } = setup({ prs: [pr(1), pr(2, { canAsk: false })], findPeople: { people: [MINA], total: 1 } });
  for (const [url, text] of [[U(1), ''], [U(1), '  '], [U(1), undefined], [U(2), 'mina'], [U(99), 'mina']]) {
    assert.deepStrictEqual(await reviewers.find(url, text), { list: [], more: 0, error: null }, `${url} ${text}`);
  }
  assert.strictEqual(calls.length, 0);
});

test('at most four teams; without them, the people; without the people, what went wrong', async () => {
  const teams = Array.from({ length: 6 }, (_, i) => team(`team-${i}`));
  const { reviewers, given } = setup({ findPeople: { people: [MINA], total: 1 }, findTeams: teams });
  const found = await reviewers.find(U(1), 'mi');
  assert.deepStrictEqual([found.list.map((r) => r.id), found.more], [['mina-dev', 'team-0', 'team-1', 'team-2', 'team-3'], 2], 'and says how many more there are');
  given.findTeams = () => { throw new GitHubError('partial', 'not a member of acme'); };
  assert.deepStrictEqual(await reviewers.find(U(1), 'mi'), { list: [MINA], more: 0, error: null });
  given.findPeople = breaks;
  assert.deepStrictEqual(await reviewers.find(U(1), 'mi'), { list: [], more: 0, error: 'Could not search: socket hang up' });
});

test('an ask: GitHub is asked with the PR\'s own account, and its answer is on the row with the names', async () => {
  let during = null;
  const ctx = setup({
    prs: [pr(1, { asked: [KIM] })], askedBefore: [MINA],
    requestReview: () => { during = [ctx.reviewers.busyText(U(1)), ctx.reviewers.busyText(U(2)), ctx.row().pr.asked]; return [user('kim'), user('mina-dev'), team('ops', 'Ops'), user('zoe')]; },
  });
  await ctx.reviewers.offers(U(1));
  const drawn = [];
  ctx.tracker.onChange(() => { drawn.push([ctx.row().pr.asked.length, ctx.reviewers.busyText(U(1))]); });
  assert.strictEqual(await ctx.reviewers.ask(U(1), 'user:mina-dev'), 'done');
  assert.deepStrictEqual(drawn, [[4, null]], 'the names come in the place of "asking Mina Park…", not beside it');
  assert.deepStrictEqual(ctx.named('requestReview'), [['requestReview', 'tok-octo-work', { repo: 'acme/widgets', number: 1, reviewer: MINA }]]);
  assert.deepStrictEqual(during, ['asking Mina Park…', null, [KIM]], 'nothing is shown as done before GitHub says so');
  // the answer has no person's name: those of the row, and of the one asked, are known; of another the login is shown
  const now = [KIM, MINA, team('ops', 'Ops'), user('zoe')];
  assert.deepStrictEqual([ctx.row().pr.asked, ctx.said], [now, [[U(1), now]]]);
  assert.deepStrictEqual([ctx.reviewers.busyText(U(1)), ctx.row().error, ctx.polls], [null, null, []]);
  assert.deepStrictEqual(ctx.told, ['asking Mina Park…', null], 'the panel is told at both ends');
});

test('whom he just asked is offered first from then on, once', async () => {
  const { reviewers, calls } = setup({ prs: [pr(1), pr(2), pr(3)], askedBefore: [KIM, MINA], findPeople: { people: [LEE], total: 1 } });
  await reviewers.offers(U(1));
  await reviewers.ask(U(1), 'user:mina-dev');
  assert.deepStrictEqual(await reviewers.offers(U(2)), [MINA, KIM]);
  await reviewers.find(U(1), 'le');
  await reviewers.ask(U(1), 'user:lee');
  assert.deepStrictEqual(await reviewers.offers(U(3)), [LEE, MINA, KIM]);
  assert.strictEqual(calls.filter((c) => c[0] === 'askedBefore').length, 1);
});

test('taking a request back changes nothing in who is offered first', async () => {
  const { reviewers } = setup({ prs: [pr(1, { asked: [KIM] }), pr(2)], askedBefore: [MINA, KIM] });
  await reviewers.offers(U(1));
  assert.strictEqual(await reviewers.takeBack(U(1), 'user:kim'), 'done');
  assert.deepStrictEqual(await reviewers.offers(U(2)), [MINA, KIM]);
});

test('one who was found can be asked also where whom he asked before could not be read', async () => {
  const { reviewers, row } = setup({ askedBefore: breaks, findPeople: { people: [MINA], total: 1 }, requestReview: [user('mina-dev')] });
  await reviewers.offers(U(1)); await reviewers.find(U(1), 'mi');
  assert.strictEqual(await reviewers.ask(U(1), 'user:mina-dev'), 'done');
  assert.deepStrictEqual([row().pr.asked, row().error], [[MINA], null]);
});

test('only one who was offered or found for that repo can be asked, only where he may ask, and nobody twice', async () => {
  const apis = pr(3, { repo: 'acme/apis' });
  const { reviewers, named } = setup({
    prs: [pr(1, { asked: [KIM] }), pr(2, { canAsk: false }), apis], askedBefore: ({ repo }) => (repo === 'acme/apis' ? [LEE] : [MINA, KIM]),
  });
  await reviewers.offers(U(1)); await reviewers.offers(apis.url);
  for (const [url, key] of [[U(1), 'user:stranger'], [U(1), 'user:lee'], [U(1), 'user:kim'], [U(1), undefined], [U(1), 'team:mina-dev'], [U(2), 'user:mina-dev'], [U(99), 'user:mina-dev']]) {
    assert.strictEqual(await reviewers.ask(url, key), 'nothing', `${url} ${key}`);
  }
  assert.strictEqual(named('requestReview').length, 0);
  assert.strictEqual(await reviewers.ask(apis.url, 'user:lee'), 'done');
});

test('taking a request back: only one that is on the row, whoever made it', async () => {
  const { reviewers, named, row, said, told } = setup({ prs: [pr(1, { asked: [PLATFORM, MINA] }), pr(2, { asked: [MINA], canAsk: false })], takeBackRequest: [team('platform', 'Platform')] });
  assert.strictEqual(await reviewers.takeBack(U(1), 'user:mina-dev'), 'done');
  assert.deepStrictEqual(named('takeBackRequest'), [['takeBackRequest', 'tok-octo-work', { repo: 'acme/widgets', number: 1, reviewer: MINA }]]);
  assert.deepStrictEqual([row().pr.asked, said, told], [[PLATFORM], [[U(1), [PLATFORM]]], ['taking back the request…', null]]);
  for (const [url, key] of [[U(1), 'user:mina-dev'], [U(1), 'user:lee'], [U(2), 'user:mina-dev'], [U(99), 'user:mina-dev']]) {
    assert.strictEqual(await reviewers.takeBack(url, key), 'nothing', `${url} ${key}`);
  }
  assert.strictEqual(named('takeBackRequest').length, 1);
  assert.strictEqual(named('requestReview').length, 0);
});

test('a repo\'s tab hears of an ask and of a request taken back, once the row has GitHub\'s answer, and of nothing else', async () => {
  const { reviewers, heard, given } = setup({ askedBefore: [MINA], requestReview: [user('mina-dev')] });
  await reviewers.offers(U(1));
  await reviewers.ask(U(1), 'user:mina-dev');
  await reviewers.takeBack(U(1), 'user:mina-dev');
  assert.deepStrictEqual(heard, [['acme/widgets', 1, [MINA]], ['acme/widgets', 1, []]]);
  for (const answer of [refuses('no'), breaks]) { given.requestReview = answer; await reviewers.ask(U(1), 'user:mina-dev'); }
  await reviewers.ask(U(1), 'user:stranger');
  assert.strictEqual(heard.length, 2);
});

test('GitHub refuses: its reason is under the row, and nothing else changes', async () => {
  const { reviewers, tracker, row, said, polls, named, given } = setup({ prs: [pr(1, { asked: [KIM] })], askedBefore: [MINA], requestReview: refuses('Mina is not a collaborator'), takeBackRequest: refuses('Not this one') });
  await reviewers.offers(U(1));
  const drawn = [];
  tracker.onChange(() => { drawn.push([row().error, reviewers.busyText(U(1))]); });
  assert.strictEqual(await reviewers.ask(U(1), 'user:mina-dev'), 'refused');
  assert.deepStrictEqual(drawn, [['Mina is not a collaborator', null]], 'in the place of "asking Mina Park…"');
  assert.deepStrictEqual([row().error, row().pr.asked, said, polls, reviewers.busyText(U(1))], ['Mina is not a collaborator', [KIM], [], [], null]);
  assert.strictEqual(await reviewers.takeBack(U(1), 'user:kim'), 'refused');
  assert.deepStrictEqual([row().error, row().pr.asked, said, polls], ['Not this one', [KIM], [], []]);
  // the next try begins with a clean row
  let error;
  given.requestReview = () => { error = row().error; return [KIM, MINA]; };
  await reviewers.ask(U(1), 'user:mina-dev');
  assert.deepStrictEqual([error, row().error, named('requestReview').length], [null, null, 2]);
});

test('no answer: it is said to be unsure, GitHub is read at once, and nothing is sent again', async () => {
  const { reviewers, row, said, polls, calls } = setup({ prs: [pr(1, { asked: [KIM] })], askedBefore: [MINA], requestReview: breaks, takeBackRequest: breaks });
  await reviewers.offers(U(1));
  assert.strictEqual(await reviewers.ask(U(1), 'user:mina-dev'), 'unconfirmed');
  assert.deepStrictEqual([row().error, row().pr.asked], ['Asking Mina Park not confirmed: socket hang up', [KIM]]);
  assert.strictEqual(await reviewers.takeBack(U(1), 'user:kim'), 'unconfirmed');
  assert.strictEqual(row().error, 'Taking back the request to Kim Doe not confirmed: socket hang up');
  assert.deepStrictEqual([said, polls.length, reviewers.busyText(U(1))], [[[U(1), null], [U(1), null]], 2, null]);
  assert.deepStrictEqual(calls.map((c) => c[0]), ['askedBefore', 'requestReview', 'takeBackRequest']);
});

test('without a sign-in nothing is sent, and the row says why', async () => {
  let signedIn = true;
  const { reviewers, row, named } = setup({ askedBefore: [MINA], tokenFor: async (login) => { if (!signedIn) throw new Error('gh login expired'); return `tok-${login}`; } });
  await reviewers.offers(U(1));
  signedIn = false;
  assert.strictEqual(await reviewers.ask(U(1), 'user:mina-dev'), 'unconfirmed');
  assert.deepStrictEqual([row().error, named('requestReview').length], ['Asking Mina Park not confirmed: gh login expired', 0]);
});

/** Lets every promise that can go on do so. */
const settle = () => new Promise((r) => { setImmediate(r); });

test('the asks on one PR go one after the other; one on another PR does not wait', async () => {
  const waiting = [];
  const { reviewers, named, row, given } = setup({ askedBefore: [MINA, KIM, LEE], requestReview: ({ reviewer }) => new Promise((done) => { waiting.push([reviewer.id, done]); }) });
  await reviewers.offers(U(1));
  const first = reviewers.ask(U(1), 'user:mina-dev'), second = reviewers.ask(U(1), 'user:kim'), other = reviewers.ask(U(2), 'user:kim');
  await settle();
  assert.deepStrictEqual(waiting.map((w) => w[0]), ['mina-dev', 'kim'], 'the first of each PR');
  assert.deepStrictEqual(named('requestReview').map((c) => c[2].number), [1, 2]);
  waiting[0][1]([user('mina-dev')]);
  await first; await settle();
  assert.deepStrictEqual([named('requestReview').length, reviewers.busyText(U(1))], [3, 'asking Kim Doe…']);
  const third = reviewers.ask(U(1), 'user:lee');
  await settle();
  assert.strictEqual(named('requestReview').length, 3, 'one made while the second runs waits for that one');
  given.requestReview = [user('mina-dev'), user('kim'), user('lee')];
  waiting[2][1]([user('mina-dev'), user('kim')]); waiting[1][1]([user('kim')]);
  assert.deepStrictEqual(await Promise.all([second, other, third]), ['done', 'done', 'done']);
  assert.deepStrictEqual([row().pr.asked, row(2).pr.asked], [[MINA, KIM, LEE], [KIM]]);
});

test('the same click twice is one ask, also when no answer came to the first', async () => {
  const { reviewers, named } = setup({ askedBefore: [MINA], requestReview: breaks });
  await reviewers.offers(U(1));
  const both = [reviewers.ask(U(1), 'user:mina-dev'), reviewers.ask(U(1), 'user:mina-dev')];
  assert.deepStrictEqual(await Promise.all(both), ['unconfirmed', 'nothing']);
  assert.strictEqual(named('requestReview').length, 1);
  assert.strictEqual(await reviewers.ask(U(1), 'user:mina-dev'), 'unconfirmed', 'a later click asks again');
});

test('an ask and taking it back, one right after the other, both go, in that order', async () => {
  const { reviewers, calls, row } = setup({ askedBefore: [MINA], requestReview: [user('mina-dev')] });
  await reviewers.offers(U(1));
  assert.deepStrictEqual(await Promise.all([reviewers.ask(U(1), 'user:mina-dev'), reviewers.takeBack(U(1), 'user:mina-dev')]), ['done', 'done']);
  assert.deepStrictEqual([calls.map((c) => c[0]), row().pr.asked], [['askedBefore', 'requestReview', 'takeBackRequest'], []]);
});

test('a PR that leaves while it is asked about: nothing is drawn, nothing breaks', async () => {
  const ctx = setup({ askedBefore: [MINA], requestReview: () => { ctx.tracker.remove(U(1)); return [user('mina-dev')]; } });
  await ctx.reviewers.offers(U(1));
  assert.strictEqual(await ctx.reviewers.ask(U(1), 'user:mina-dev'), 'done');
  assert.deepStrictEqual([ctx.row(), ctx.reviewers.busyText(U(1))], [undefined, null]);
});

test('a key says what it is, in any case of the login', () => {
  assert.deepStrictEqual([keyOf(LEE), keyOf(user('lee')), keyOf(team('lee'))], ['user:lee', 'user:lee', 'team:lee']);
});
