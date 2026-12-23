'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { makeGitHub, GitHubError, oidcToken, claimsForLog } = require('../github');
const { MARKER } = require('../report');
const { fakeFetch } = require('./fakes');

const repo = 'example/works';
const mk = (routes) => {
  const fetch = fakeFetch(routes);
  return { fetch, gh: makeGitHub({ token: 'tok-made-up', repo, fetch }) };
};
const bot = (id, body) => ({ id, user: { login: 'github-actions[bot]' }, body });

test("getPull maps the fields, the PR's branch, its base and its author among them", async () => {
  const pull = { number: 7, state: 'open', draft: false, merged: false, title: 'T', body: null,
    user: { login: 'dependabot[bot]', type: 'Bot' },
    head: { sha: 'abc', ref: 'notes/walrus-plan', repo: { full_name: 'fork/works' } }, base: { ref: 'main' } };
  const { fetch, gh } = mk({ [`GET /repos/${repo}/pulls/7`]: { json: pull } });
  assert.deepStrictEqual(await gh.getPull(7), { number: 7, state: 'open', draft: false, merged: false, title: 'T',
    body: null, headSha: 'abc', headRepo: 'fork/works', headRef: 'notes/walrus-plan', baseRef: 'main',
    author: 'dependabot[bot]' });
  const h = fetch.requests[0].headers;
  assert.strictEqual(h.Authorization, 'Bearer tok-made-up');
  assert.strictEqual(h.Accept, 'application/vnd.github+json');
  assert.strictEqual(h['X-GitHub-Api-Version'], '2022-11-28');
  const { gh: gh2 } = mk({ [`GET /repos/${repo}/pulls/7`]:
    { json: { ...pull, user: undefined, head: { sha: 'abc', repo: null }, base: undefined } } });
  const bare = await gh2.getPull(7);
  assert.deepStrictEqual([bare.headRepo, bare.headRef, bare.baseRef, bare.author], [null, undefined, undefined, null]);
});

test('upsertComment edits our comment, not another\'s', async () => {
  const list = [
    { id: 1, user: { login: 'someone' }, body: `${MARKER}\nfake` },
    bot(2, `a note\n${MARKER}`),
    bot(3, `${MARKER}\nours`),
  ];
  const { fetch, gh } = mk({
    [`GET /repos/${repo}/issues/7/comments?per_page=100&page=1`]: { json: list },
    [`PATCH /repos/${repo}/issues/comments/3`]: { json: {} },
  });
  assert.deepStrictEqual(await gh.getComment(7), { id: 3, body: `${MARKER}\nours` });
  await gh.upsertComment(7, `${MARKER}\nnew`);
  const patch = fetch.requests.find((r) => r.method === 'PATCH');
  assert.deepStrictEqual(patch.body, { body: `${MARKER}\nnew` });
  assert.ok(!fetch.requests.some((r) => r.method === 'POST'));
});

test('upsertComment creates one when there\'s none, paging through 100s', async () => {
  const full = Array.from({ length: 100 }, (_, i) => ({ id: i + 10, user: { login: 'someone' }, body: 'x' }));
  const { fetch, gh } = mk({
    [`GET /repos/${repo}/issues/7/comments?per_page=100&page=1`]: { json: full },
    [`GET /repos/${repo}/issues/7/comments?per_page=100&page=2`]: { json: [bot(500, 'no marker')] },
    [`POST /repos/${repo}/issues/7/comments`]: { status: 201, json: {} },
  });
  assert.strictEqual(await gh.getComment(7), null);
  await gh.upsertComment(7, `${MARKER}\nhi`);
  assert.deepStrictEqual(fetch.requests.at(-1).body, { body: `${MARKER}\nhi` });
  assert.strictEqual(fetch.requests.at(-1).method, 'POST');
});

test('getComment finds ours on a later page', async () => {
  const full = Array.from({ length: 100 }, (_, i) => ({ id: i + 10, user: { login: 'someone' }, body: 'x' }));
  const { gh } = mk({
    [`GET /repos/${repo}/issues/7/comments?per_page=100&page=1`]: { json: full },
    [`GET /repos/${repo}/issues/7/comments?per_page=100&page=2`]: { json: [bot(500, `${MARKER}\nok`)] },
  });
  assert.strictEqual((await gh.getComment(7)).id, 500);
});

test('setStatus uses the context "Security review" and cuts the description to 140', async () => {
  const { fetch, gh } = mk({ [`POST /repos/${repo}/statuses/abc`]: { status: 201, json: {} } });
  const long = `${'a'.repeat(139)}\u{1F600}\u{1F600}`;
  await gh.setStatus('abc', 'failure', long, 'https://example.com/run/1');
  const b = fetch.requests[0].body;
  assert.deepStrictEqual(Object.keys(b).sort(), ['context', 'description', 'state', 'target_url']);
  assert.strictEqual(b.context, 'Security review');
  assert.strictEqual(b.state, 'failure');
  assert.strictEqual(b.target_url, 'https://example.com/run/1');
  assert.strictEqual(b.description, `${'a'.repeat(139)}\u{1F600}`);
});

test("setStatus: the context it is given, 'Security review' when none", async () => {
  const { fetch, gh } = mk({ [`POST /repos/${repo}/statuses/abc`]: { status: 201, json: {} } });
  await gh.setStatus('abc', 'success', 'ok', 'https://example.com/run/1', 'Main check');
  await gh.setStatus('abc', 'success', 'ok', 'https://example.com/run/1');
  assert.deepStrictEqual(fetch.requests.map((q) => q.body.context), ['Main check', 'Security review']);
});

test('latestCheckRun returns null when there is none', async () => {
  const { gh } = mk({
    [`GET /repos/${repo}/commits/abc/check-runs?check_name=Trufflehog%20scan&filter=latest`]:
      { json: { total_count: 0, check_runs: [] } },
  });
  assert.strictEqual(await gh.latestCheckRun('abc', 'Trufflehog scan'), null);
});

test('latestCheckRun returns the newest run', async () => {
  const { gh } = mk({
    [`GET /repos/${repo}/commits/abc/check-runs?check_name=a%2Fb&filter=latest`]: { json: { check_runs: [
      { id: 5, status: 'completed', conclusion: 'failure' },
      { id: 9, status: 'in_progress', conclusion: null },
      { id: 7, status: 'completed', conclusion: 'success' },
    ] } },
  });
  assert.deepStrictEqual(await gh.latestCheckRun('abc', 'a/b'), { status: 'in_progress', conclusion: null });
});

test('merge sends the commit it may merge', async () => {
  const { fetch, gh } = mk({ [`PUT /repos/${repo}/pulls/7/merge`]: { json: { merged: true } } });
  assert.deepStrictEqual(await gh.merge(7, 'abc'), { ok: true, status: 200 });
  assert.deepStrictEqual(fetch.requests[0].body, { merge_method: 'merge', sha: 'abc' });
});

test('merge returns a refusal and does not throw', async () => {
  for (const status of [405, 409, 422]) {
    const { gh } = mk({ [`PUT /repos/${repo}/pulls/7/merge`]: { status, json: { message: 'no' } } });
    assert.deepStrictEqual(await gh.merge(7, 'abc'), { ok: false, status });
  }
});

test('oidcToken asks for the Claude API audience', async () => {
  const fetch = fakeFetch({ 'GET /token?api-version=2.0&audience=https%3A%2F%2Fapi.anthropic.com':
    { json: { value: 'made-up-value' } } });
  const v = await oidcToken({ url: 'https://example.com/token?api-version=2.0', requestToken: 'req-made-up', fetch });
  assert.strictEqual(v, 'made-up-value');
  assert.ok(fetch.requests[0].url.endsWith('&audience=https%3A%2F%2Fapi.anthropic.com'));
  assert.strictEqual(fetch.requests[0].headers.Authorization, 'Bearer req-made-up');
  assert.strictEqual(fetch.requests[0].headers.Accept, 'application/json');
});

test('oidcToken throws GitHubError on a failure or a missing value', async () => {
  const route = 'GET /token?audience=https%3A%2F%2Fapi.anthropic.com';
  for (const spec of [{ status: 403, json: { message: 'secret-body' } }, { json: {} }]) {
    const fetch = fakeFetch({ [route]: spec });
    await assert.rejects(oidcToken({ url: 'https://example.com/token', requestToken: 'r', fetch }),
      (e) => e instanceof GitHubError && e.name === 'GitHubError' && !/secret-body|\br\b/.test(e.message));
  }
});

test('claimsForLog keeps only sub, job_workflow_ref and aud', () => {
  const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const jwt = [part({ alg: 'none' }), part({ sub: 's', job_workflow_ref: 'w', aud: 'a', email: 'x@example.com' }),
    'sig'].join('.');
  assert.deepStrictEqual(claimsForLog(jwt), { sub: 's', job_workflow_ref: 'w', aud: 'a' });
  const empty = { sub: null, job_workflow_ref: null, aud: null };
  for (const bad of ['', 'x', 'a.!!.c', `a.${part('str')}.c`, `a.${Buffer.from('{').toString('base64url')}.c`, null]) {
    assert.deepStrictEqual(claimsForLog(bad), empty);
  }
});

test('a failing call throws GitHubError with its status and no body', async () => {
  const { gh } = mk({ [`GET /repos/${repo}/pulls/7`]: { status: 404, json: { message: 'secret-body' } } });
  await assert.rejects(gh.getPull(7), (e) => e instanceof GitHubError && e.name === 'GitHubError' &&
    e.status === 404 && e.message === `GitHub GET /repos/${repo}/pulls/7 failed (404)`);
});

test('a fetch that throws becomes GitHubError with status null and no original message', async () => {
  const fetch = async () => { throw new Error('secret-network-detail'); };
  const gh = makeGitHub({ token: 't', repo, fetch });
  await assert.rejects(gh.getPull(7), (e) => e instanceof GitHubError && e.status === null &&
    !e.message.includes('secret-network-detail'));
  await assert.rejects(oidcToken({ url: 'https://example.com/t', requestToken: 'r', fetch }),
    (e) => e instanceof GitHubError && e.status === null && !e.message.includes('secret-network-detail'));
});
