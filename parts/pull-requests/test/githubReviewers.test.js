'use strict';
// Asking for a review, GitHub's side (design 530, "Asking for a review"): who is asked, who was asked before, the
// search, the ask and taking it back. A fake request, never the network.
const test = require('node:test'); const assert = require('node:assert');
const https = require('node:https'); const { EventEmitter } = require('node:events');
const { createClient, GitHubError, defaultRequest } = require('../src/github');
const detail = require('./fixtures/detail-pr.json');

const queries = [];   // all that a test sent: each is to be whole, its brackets closed, with nothing in it GraphQL doesn't know
test.afterEach(() => {
  for (const q of queries.splice(0)) {
    const open = [];
    for (const c of q) if ('({['.includes(c)) open.push(c); else if (')}]'.includes(c)) assert.strictEqual(open.pop(), '({['[')}]'.indexOf(c)], q);
    assert.deepStrictEqual(open, [], q);
    assert.match(q, /^(query|mutation)[\w\s(){}[\]:,.$!"-]*$/);
    assert.doesNotMatch(q, /undefined|null|\bNaN\b/);
  }
});

/** A fake request that records its calls and gives each the same answer (or what a function makes of the call). */
function fake(answer) {
  const calls = [];
  const request = async (token, body, at) => {
    calls.push({ token, body, at });
    if (!at) queries.push(body.query);
    const r = typeof answer === 'function' ? answer(body, token) : answer;
    if (r instanceof Error) throw r;
    return r;
  };
  return { calls, client: createClient({ request, now: () => 0 }) };
}
const RATE = { remaining: 4900, resetAt: 'r', cost: 1 };
const data = (d) => ({ status: 200, headers: {}, json: { data: { ...d, rateLimit: RATE } } });
const answer = (status, json, headers = {}) => ({ status, headers, json });

const MINA = { __typename: 'User', login: 'mina-dev', name: 'Mina Park' };
const LEE = { __typename: 'User', login: 'lee', name: '' };
const PLATFORM = { __typename: 'Team', slug: 'platform', teamName: 'Platform' };
const BOT = { __typename: 'Bot' };
const mina = { kind: 'user', id: 'mina-dev', name: 'Mina Park' };
const lee = { kind: 'user', id: 'lee', name: null };
const platform = { kind: 'team', id: 'platform', name: 'Platform' };

const readOne = async (more) => (await fake(data({ nodes: [{ ...detail.data.nodes[0], ...more }] })).client.detailPrs('tok', ['PR_7'])).prs[0];

test('a PR says which people and teams are asked for a review', async () => {
  const pr = await readOne({ reviewRequests: { nodes: [
    { requestedReviewer: MINA }, { requestedReviewer: LEE }, { requestedReviewer: PLATFORM },
    { requestedReviewer: BOT }, { requestedReviewer: { __typename: 'Mannequin' } }, { requestedReviewer: null }, null,
  ] } });
  assert.deepStrictEqual(pr.asked, [mina, lee, platform], 'a bot, an account brought over from elsewhere and a team he cannot see are left out');
  assert.deepStrictEqual((await readOne({})).asked, [], 'none said');
});

test('a team this sign-in may not read costs its own name only: the PR, and the others asked, stand', async () => {
  const denied = (...path) => ({ type: 'FORBIDDEN', message: 'Resource not accessible by personal access token', path });
  const partly = (d, ...errors) => ({ status: 200, headers: {}, json: { data: { ...d, rateLimit: RATE }, errors } });
  const pr = { ...detail.data.nodes[0], reviewRequests: { nodes: [{ requestedReviewer: null }, { requestedReviewer: MINA }] } };
  const team = denied('nodes', 0, 'reviewRequests', 'nodes', 0, 'requestedReviewer', 'slug');
  const read = (...errors) => fake(partly({ nodes: [pr] }, ...errors)).client.detailPrs('tok', ['PR_7']);
  assert.deepStrictEqual((await read(team)).prs[0].asked, [mina]);
  assert.deepStrictEqual((await read(denied('nodes', 0, 'reviewRequests'))).prs[0].id, 'PR_7');
  const other = { ...denied('nodes', 0, 'commits'), message: 'Something went wrong' };
  await assert.rejects(read(team, other), (e) => e.kind === 'partial' && e.message === 'Something went wrong', 'an error elsewhere is one for the whole, as ever');
  const before = { viewer: { login: 'octo-dev' }, search: { nodes: [{ timelineItems: { nodes: [{ actor: { login: 'octo-dev' }, requestedReviewer: MINA }, { actor: { login: 'octo-dev' }, requestedReviewer: null }] } }] } };
  assert.deepStrictEqual(await fake(partly(before, denied('search', 'nodes', 0, 'timelineItems', 'nodes', 1, 'requestedReviewer'))).client.askedBefore('tok', { repo: 'acme/widgets' }), [mina]);
});

test('a sign-in without the right to read teams: GitHub refuses the whole answer, so it is asked again without them', async () => {
  // as GitHub says it: status 200, no data, and no word of where in the answer
  const SCOPES = { type: 'INSUFFICIENT_SCOPES', locations: [{ line: 1, column: 1 }], message: 'Your token has not been granted the required scopes to execute this query.' };
  const refused = (...errors) => ({ status: 200, headers: {}, json: { errors } });
  const other = { type: 'FORBIDDEN', message: 'Resource not accessible' };
  const teams = (c) => /\bon Team\b/.test(c.body.query);
  const pr = { ...detail.data.nodes[0], reviewRequests: { nodes: [{ requestedReviewer: { __typename: 'Team' } }, { requestedReviewer: MINA }] } };
  const asked = { viewer: { login: 'octo-dev' }, search: { nodes: [{ timelineItems: { nodes: [{ actor: { login: 'octo-dev' }, requestedReviewer: MINA }] } }] } };
  const f = fake((body, token) => (token === 'poor' && teams({ body }) ? refused(other, SCOPES) : data({ nodes: [pr], ...asked })));
  const [read] = (await f.client.detailPrs('poor', ['PR_7'])).prs;
  assert.deepStrictEqual([read.id, read.asked], ['PR_7', [mina]], 'the PR stands, and the people asked');
  assert.deepStrictEqual(f.calls.map((c) => [c.token, teams(c), c.body.variables]), [['poor', true, { ids: ['PR_7'] }], ['poor', false, { ids: ['PR_7'] }]]);
  assert.strictEqual(f.calls[1].body.query, f.calls[0].body.query.replace(' ... on Team { slug teamName: name }', ''), 'and nothing else is left out');
  assert.deepStrictEqual(await f.client.askedBefore('poor', { repo: 'acme/widgets' }), [mina]);
  await f.client.detailPrs('rich', ['PR_7']);
  assert.deepStrictEqual(f.calls.slice(2).map((c) => [c.token, teams(c)]), [['poor', false], ['rich', true]], 'known from then on, of that sign-in only');
  // several requests at once: each that went out with the teams in it is asked again, also when another was refused before it
  const ids = Array.from({ length: 13 }, (_, i) => `PR_${i + 1}`);
  const g = fake((body) => (teams({ body }) ? refused(SCOPES) : data({ nodes: body.variables.ids.map((id) => ({ ...pr, id })) })));
  assert.deepStrictEqual((await g.client.detailPrs('poor', ids)).prs.map((p) => [p.id, p.asked]), ids.map((id) => [id, [mina]]));
  assert.deepStrictEqual(g.calls.map((c) => [teams(c), c.body.variables.ids.length]), [[true, 6], [true, 6], [true, 1], [false, 6], [false, 6], [false, 1]]);
  // asked again, it is still the same question: a PR that isn't there is none, not an error
  const gone = { status: 200, headers: {}, json: { data: { repository: { pullRequest: null } }, errors: [{ type: 'NOT_FOUND', path: ['repository', 'pullRequest'], message: 'Could not resolve to a PullRequest' }] } };
  assert.strictEqual(await fake((body) => (teams({ body }) ? refused(SCOPES) : gone)).client.pullPage('poor', { owner: 'acme', name: 'widgets', number: 9 }), null);
  // a right it lacks for anything else, and any other error, is one for the whole, as ever
  const never = async (error, calls, ask, kind) => {
    const g = fake(refused(error));
    await assert.rejects(ask(g.client), (e) => e.kind === kind && e.message === error.message);
    assert.strictEqual(g.calls.length, calls);
  };
  const reading = (c) => c.detailPrs('tok', ['PR_7']), merging = (c) => c.merge('tok', { id: 'PR_7', method: 'SQUASH', expectedHeadOid: 'h' });
  await never(SCOPES, 2, reading, 'partial');
  await never(other, 1, reading, 'partial');
  await never(SCOPES, 1, merging, 'refused');
});

test('he may ask with any role but Read', async () => {
  const may = async (viewerPermission) => (await readOne({ repository: { ...detail.data.nodes[0].repository, viewerPermission } })).canAsk;
  for (const role of ['ADMIN', 'MAINTAIN', 'WRITE', 'MODERATE', 'TRIAGE']) assert.strictEqual(await may(role), true, role);
  for (const role of ['READ', null, undefined]) assert.strictEqual(await may(role), false, String(role));
});

test('every reading of a PR asks who is asked and what role he has', async () => {
  const node = detail.data.nodes[0];
  const f = fake((body) => data({ nodes: [node], resource: node, repository: { pullRequests: { totalCount: 1, nodes: [node] }, pullRequest: node } }));
  await f.client.detailPrs('tok', ['PR_7']);
  await f.client.prByUrl('tok', node.url);
  await f.client.repoPulls('tok', { owner: 'acme', name: 'widgets' });
  await f.client.pullPage('tok', { owner: 'acme', name: 'widgets', number: 7 });
  assert.strictEqual(f.calls.length, 5);
  const [list] = f.calls.splice(2, 1);
  assert.match(list.body.query, /nodes \{ id \}/, 'a list asks first which PRs there are');
  for (const c of f.calls) {
    assert.match(c.body.query, /reviewRequests\(first: 20\) \{ nodes \{ requestedReviewer \{ __typename \.\.\. on User \{ login name \} \.\.\. on Team \{ slug teamName: name \} \} \} \}/);
    assert.match(c.body.query, /\bviewerPermission\b/);
  }
});

test('whom he asked before in a repo: people and teams, the latest first, each once', async () => {
  const by = (login, requestedReviewer) => ({ actor: login && { login }, requestedReviewer });
  const KIM = { __typename: 'User', login: 'kim', name: 'Kim' };
  const f = fake(data({ viewer: { login: 'octo-dev' }, search: { nodes: [
    { timelineItems: { nodes: [by('octo-dev', LEE), by('octo-dev', MINA)] } },   // the newest PR; in it, the oldest ask first
    null, {},
    { timelineItems: { nodes: [by('octo-dev', PLATFORM), by('octo-dev', MINA), by('octo-dev', BOT), by('octo-dev', null), null] } },
    { timelineItems: { nodes: [by('sam', KIM), by(null, KIM)] } },
  ] } }));
  assert.deepStrictEqual(await f.client.askedBefore('tok', { repo: 'acme/widgets' }), [mina, lee, platform], 'kim was asked by others');
  assert.strictEqual(f.calls[0].token, 'tok');
  assert.strictEqual(f.calls[0].body.variables.q, 'repo:acme/widgets is:pr author:@me sort:created-desc');
  assert.match(f.calls[0].body.query, /search\(query: \$q, type: ISSUE, first: 50\)[^]*timelineItems\(last: 20, itemTypes: \[REVIEW_REQUESTED_EVENT\]\)[^]*actor \{ login \} requestedReviewer \{ __typename /);
  assert.deepStrictEqual(await fake(data({ viewer: null, search: null })).client.askedBefore('tok', { repo: 'acme/widgets' }), []);
});

test('people are found by a part of their name or login, and how many match is said', async () => {
  const f = fake(data({ repository: { assignableUsers: { totalCount: 31, nodes: [{ login: 'mina-dev', name: 'Mina Park' }, { login: 'lee', name: '' }, null] } } }));
  assert.deepStrictEqual(await f.client.findPeople('tok', { owner: 'acme', name: 'widgets', text: 'min' }), { people: [mina, lee], total: 31 });
  assert.deepStrictEqual([f.calls[0].token, f.calls[0].body.variables], ['tok', { owner: 'acme', name: 'widgets', text: 'min' }]);
  assert.match(f.calls[0].body.query, /assignableUsers\(first: 8, query: \$text\)/);
  assert.deepStrictEqual(await fake(data({ repository: null })).client.findPeople('tok', { owner: 'a', name: 'b', text: 'min' }), { people: [], total: 0 });
});

test('a team is found when it can read the repo; a person\'s own repo has none', async () => {
  const team = (slug, ...repos) => ({ slug, name: slug[0].toUpperCase() + slug.slice(1), repositories: { nodes: repos.map((nameWithOwner) => ({ nameWithOwner })) } });
  const f = fake(data({ repositoryOwner: { teams: { nodes: [
    team('plants', 'acme/widgets-old'), team('platform', 'acme/widgets-old', 'Acme/Widgets'), team('plans'), null,
    { slug: 'plan-b', name: '', repositories: { nodes: [null, { nameWithOwner: 'acme/widgets' }] } },
  ] } } }));
  assert.deepStrictEqual(await f.client.findTeams('tok', { owner: 'acme', name: 'Widgets', text: 'pla' }), [platform, { kind: 'team', id: 'plan-b', name: null }]);
  assert.deepStrictEqual([f.calls[0].token, f.calls[0].body.variables], ['tok', { owner: 'acme', name: 'Widgets', text: 'pla' }]);
  assert.match(f.calls[0].body.query, /teams\(first: 50, query: \$text\)[^]*slug name repositories\(first: 100, query: \$name\)/, 'many match a short text, and few of them can read the repo');
  for (const repositoryOwner of [{}, null]) assert.deepStrictEqual(await fake(data({ repositoryOwner })).client.findTeams('tok', { owner: 'mina-dev', name: 'tools', text: 'pla' }), []);
});

test('GitHub\'s own words come with a reading it answers with an error', async () => {
  const bad = fake({ status: 200, headers: {}, json: { data: null, errors: [{ message: 'Something went wrong' }] } }).client;
  const told = (e) => e instanceof GitHubError && e.kind === 'partial' && e.message === 'Something went wrong';
  for (const read of ['askedBefore', 'findPeople', 'findTeams']) await assert.rejects(bad[read]('tok', { repo: 'acme/widgets', owner: 'acme', name: 'widgets', text: 'mi' }), told, read);
});

const NOW_ASKED = {
  requested_reviewers: [{ login: 'review-bot[bot]', type: 'Bot' }, { login: 'mina-dev', type: 'User' }, null, { login: 'lee', type: 'User' }],
  requested_teams: [null, { slug: 'platform', name: 'Platform' }, { slug: 'ops', name: '' }],
};
const PR7 = { repo: 'acme/widgets', number: 7 };
const PATH = '/repos/acme/widgets/pulls/7/requested_reviewers';

test('asking is one POST that names the person or the team; its answer says who is asked now', async () => {
  const f = fake(answer(201, NOW_ASKED));
  const now = [{ ...mina, name: null }, lee, platform, { kind: 'team', id: 'ops', name: null }];
  assert.deepStrictEqual(await f.client.requestReview('tok', { ...PR7, reviewer: mina }), now, 'GitHub gives a person\'s login here, not the name');
  assert.deepStrictEqual(f.calls, [{ token: 'tok', body: { reviewers: ['mina-dev'], team_reviewers: [] }, at: { method: 'POST', path: PATH } }]);
  await f.client.requestReview('tok', { ...PR7, reviewer: platform });
  assert.deepStrictEqual(f.calls[1].body, { reviewers: [], team_reviewers: ['platform'] });
});

test('taking a request back is one DELETE of the same', async () => {
  const f = fake(answer(200, { requested_reviewers: [], requested_teams: [] }));
  assert.deepStrictEqual(await f.client.takeBackRequest('tok', { ...PR7, reviewer: mina }), []);
  await f.client.takeBackRequest('tok', { ...PR7, reviewer: platform });
  assert.deepStrictEqual(f.calls, [
    { token: 'tok', body: { reviewers: ['mina-dev'], team_reviewers: [] }, at: { method: 'DELETE', path: PATH } },
    { token: 'tok', body: { reviewers: [], team_reviewers: ['platform'] }, at: { method: 'DELETE', path: PATH } },
  ]);
  assert.deepStrictEqual(await fake(answer(200, { requested_reviewers: [] })).client.takeBackRequest('tok', { ...PR7, reviewer: mina }), [], 'no word of teams');
});

test('a refusal has GitHub\'s own words; anything else keeps its kind', async () => {
  const said = async (a) => {
    try { await fake(a).client.requestReview('tok', { ...PR7, reviewer: mina }); } catch (e) {
      assert.ok(e instanceof GitHubError);
      assert.strictEqual(e.status, a.status);
      return [e.kind, e.message];
    }
    return assert.fail('not refused');
  };
  const ONLY = 'Reviews may only be requested from collaborators.';
  assert.deepStrictEqual(await said(answer(422, { message: ONLY, errors: ['another'] })), ['refused', ONLY]);
  assert.deepStrictEqual(await said(answer(422, { message: 'Validation Failed', errors: [ONLY] })), ['refused', ONLY], 'the message says nothing: the first error does');
  assert.deepStrictEqual(await said(answer(422, { message: 'Validation Failed', errors: [{ message: ONLY }] })), ['refused', ONLY]);
  assert.deepStrictEqual(await said(answer(422, { message: 'Validation Failed', errors: [{ code: 'custom' }] })), ['refused', 'Validation Failed']);
  assert.deepStrictEqual(await said(answer(422, null)), ['refused', 'HTTP 422']);
  assert.deepStrictEqual(await said(answer(403, { message: 'Must have write access' })), ['refused', 'Must have write access']);
  assert.deepStrictEqual(await said(answer(404, { message: 'Not Found' })), ['refused', 'GitHub finds no such PR, or this account may not ask for reviews on it']);
  assert.deepStrictEqual(await said(answer(401, { message: 'Bad credentials' })), ['auth', 'Bad credentials']);
  assert.deepStrictEqual((await said(answer(429, null)))[0], 'throttle');
  assert.deepStrictEqual((await said(answer(403, { message: 'You have exceeded a secondary rate limit.' })))[0], 'throttle');
  assert.deepStrictEqual((await said(answer(403, null, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '60' })))[0], 'rate');
  for (const status of [199, 300, 503]) assert.deepStrictEqual(await said(answer(status, { message: 'Service unavailable' })), ['http', 'Service unavailable'], String(status));
  assert.deepStrictEqual(await said(new Error('request timed out')), ['offline', 'request timed out']);
  for (const json of [null, {}, { requested_reviewers: 'x' }]) assert.deepStrictEqual(await said(answer(201, json)), ['http', 'GitHub returned an unreadable response']);
});

test('the request itself: a GraphQL body is POSTed as ever, and a path of the REST API goes with its method', async () => {
  const real = https.request, made = [];
  https.request = (url, options, onResponse) => {
    const req = new EventEmitter();
    req.end = (payload) => {
      made.push({ url, method: options.method, headers: options.headers, payload });
      const res = Object.assign(new EventEmitter(), { statusCode: 201, headers: { a: 'b' } });
      onResponse(res);
      res.emit('data', Buffer.from('{"fine":')); res.emit('data', Buffer.from('true}')); res.emit('end');
    };
    return req;
  };
  try {
    assert.deepStrictEqual(await defaultRequest('tok', { query: 'q' }), { status: 201, headers: { a: 'b' }, json: { fine: true } });
    await defaultRequest('tok', { reviewers: ['mina-dev'] }, { method: 'DELETE', path: PATH });
  } finally { https.request = real; }
  assert.deepStrictEqual(made.map((m) => [m.method, m.url, m.payload]), [
    ['POST', 'https://api.github.com/graphql', '{"query":"q"}'],
    ['DELETE', `https://api.github.com${PATH}`, '{"reviewers":["mina-dev"]}'],
  ]);
  for (const m of made) {
    assert.strictEqual(m.headers.Authorization, 'bearer tok');
    assert.strictEqual(m.headers['Content-Length'], Buffer.byteLength(m.payload));
  }
  const rest = (m) => [m.headers.Accept, m.headers['X-GitHub-Api-Version']];
  assert.deepStrictEqual(made.map(rest), [[undefined, undefined], ['application/vnd.github+json', '2022-11-28']]);
});
