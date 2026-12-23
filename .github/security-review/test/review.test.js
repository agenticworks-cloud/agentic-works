'use strict';
// The Review job end to end: a temp repo built with real git, GitHub faked behind the real makeGitHub, the model
// faked. What it posts, the status it sets, whether the PR may merge by itself, and that its log, public with the
// repo, holds no PR text, private rule or word, token, nonce or error message.
process.env.GIT_CONFIG_GLOBAL = '/dev/null';
process.env.GIT_CONFIG_NOSYSTEM = '1';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { makeRepo } = require('./gitRepo');
const { fakeClient, fakeFetch } = require('./fakes');
const { makeGit } = require('../collect');
const { makeGitHub } = require('../github');
const { MARKER, headline } = require('../report');
const review = require('../review');
const { runReview, envFrom, runStep, makeClient, sizeLimitOf } = review;

const REPO = 'example/works';
const PR = 7;
const WORD = 'zebracorp';
const RULES = 'Flag anything about the walrus migration plans.';
const NONCE = 'n0nce5e1f';
const RUN_URL = 'https://example.com/example/works/actions/runs/42';
const STOPPED = "stopped early on an error; it won't merge by itself."; // the status when main's catch runs
const OIDC_URL = 'https://token.example.com/token?api-version=2.0';
const OIDC_ROUTE = 'GET /token?api-version=2.0&audience=https%3A%2F%2Fapi.anthropic.com';
const CLAIMS = { sub: 'repo:example/works:environment:security-review',
  job_workflow_ref: 'example/works/.github/workflows/security-review.yml@refs/heads/main',
  aud: 'https://api.anthropic.com' };
const segment = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
/** GitHub's OIDC token as the tests need it, put together here from JSON, unsigned. */
const JWT = [segment({ alg: 'none' }), segment({ ...CLAIMS, iss: 'https://token.example.com' }), 'unsigned'].join('.');
const SECRETS = [WORD, RULES, NONCE, 'token-made-up', 'request-made-up', JWT, JWT.split('.')[1]];

const usage = { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 500,
  cache_creation_input_tokens: 100 };
const answer = (findings) =>
  ({ stop_reason: 'end_turn', usage, content: [{ type: 'text', text: JSON.stringify({ findings }) }] });
const credential = (over = {}) => ({ kind: 'credential', source: 'file', path: 'src/a.js', line: 12, commit: null,
  note: 'looks like a working API key', sure: true, ...over });
const apiError = (status, type) => Object.assign(new Error(`${WORD} private words`),
  { status, error: { type: 'error', error: { type, message: `${WORD} private words` } } });

const lines = (n) => Array.from({ length: n }, (_, i) => `line ${i + 1}\n`).join('');
/** About 108 characters a line in a part: 5,000 lines make two parts of 450,000 characters, 10,000 make three. */
const big = (n) => Array.from({ length: n }, (_, i) => `${i} ${'x'.repeat(95)}\n`).join('');

/** A PR's branch off main, `files` added in one commit. */
function prRepo(files = { 'src/a.js': lines(12) }, message = 'Add the notes') {
  const repo = makeRepo({ 'README.md': 'Acme Works\n' }).branch('pr');
  for (const [file, content] of Object.entries(files)) repo.write(file, content);
  repo.commit(message);
  return repo;
}

/** Commits every change as `author` and `committer` ([name, email]): gitRepo.js always commits as Acme Works. */
function commitAs(repo, message, { author = ['Acme Works', 'dev@example.com'],
  committer = ['Acme Works', 'dev@example.com'] }) {
  repo.git('add', '-A');
  execFileSync('git', ['commit', '-q', '-m', message], { cwd: repo.dir, stdio: 'ignore', env: { ...process.env,
    GIT_AUTHOR_NAME: author[0], GIT_AUTHOR_EMAIL: author[1],
    GIT_COMMITTER_NAME: committer[0], GIT_COMMITTER_EMAIL: committer[1] } });
  return repo.sha();
}

/**
 * The env and deps of a run on `repo`'s branch: GitHub faked behind makeGitHub (the PR open, from this repository, at
 * the branch's head, unless `pull` says otherwise), the model `client`, and a clock that stands still.
 */
function harness(repo, { pull = {}, env = {}, deps = {}, client = fakeClient(), routes = {} } = {}) {
  const headSha = repo.sha();
  const fetch = fakeFetch({
    [`GET /repos/${REPO}/pulls/${PR}`]: { json: { number: PR, state: 'open', draft: false, merged: false,
      title: 'Add the notes', body: 'Notes for the team.', head: { sha: headSha, repo: { full_name: REPO } },
      ...pull } },
    [`GET /repos/${REPO}/issues/${PR}/comments?per_page=100&page=1`]: { json: [] },
    [`POST /repos/${REPO}/issues/${PR}/comments`]: { status: 201, json: {} },
    [`POST /repos/${REPO}/statuses/${headSha}`]: { status: 201, json: {} },
    [OIDC_ROUTE]: { json: { value: JWT } },
    ...routes,
  });
  const logs = [];
  let made = 0;
  return {
    fetch, logs, client, made: () => made,
    env: { repo: REPO, pr: PR, headSha, baseSha: repo.sha('main'), privateWords: `${WORD}\n`, privateRules: RULES,
      sizeLimit: 1500000, runUrl: RUN_URL,
      federation: { ruleId: 'rule-made-up', organizationId: 'org-made-up', workspaceId: 'workspace-made-up' },
      oidc: { url: OIDC_URL, requestToken: 'request-made-up' }, ...env },
    deps: { github: makeGitHub({ token: 'token-made-up', repo: REPO, fetch }), git: makeGit(repo.dir), fetch,
      makeClient: () => { made += 1; return client; }, rulesText: '# Public rules\n', nonce: NONCE, now: () => 0,
      log: (line) => logs.push(line), ...deps },
  };
}

const commentOf = (requests) =>
  requests.find((q) => q.method === 'POST' && q.url.endsWith(`/issues/${PR}/comments`))?.body.body;
const statusOf = (requests) => requests.find((q) => q.method === 'POST' && q.url.includes('/statuses/'))?.body;

async function run(repo, options) {
  const h = harness(repo, options);
  const result = await runReview(h.env, h.deps);
  return { ...h, result, made: h.made(), comment: commentOf(h.fetch.requests), status: statusOf(h.fetch.requests) };
}

/** No log line holds the private word in any case, the rules, the nonce, a token, or any of `more`. */
function assertClean(logs, more = []) {
  for (const line of logs) {
    assert.strictEqual(typeof line, 'string');
    for (const s of [...SECRETS, ...more]) {
      assert.ok(!line.toLowerCase().includes(s.toLowerCase()), `a log line holds "${s}"`);
    }
  }
}

/** Nothing posted holds any four letters in a row of the private word. */
function assertNoWord(text) {
  for (let i = 0; i + 4 <= WORD.length; i++) {
    assert.ok(!text.toLowerCase().includes(WORD.slice(i, i + 4)), `it holds "${WORD.slice(i, i + 4)}"`);
  }
}

/** A client whose parts wait for the test: `waiting[i].resolve(reply)` or `.reject(error)` answers part i + 1. */
function handClient(counts) {
  const client = fakeClient({ counts });
  const waiting = [];
  client.messages.stream = (body) => {
    client.requests.push({ kind: 'stream', body });
    const reply = new Promise((resolve, reject) => waiting.push({ resolve, reject }));
    return { finalMessage: () => reply };
  };
  return { client, waiting };
}
/**
 * For a call that never comes back: holds the process open for a while, as a real request's socket does, so that a run
 * the deadline fails to stop ends its test by the test's timeout rather than by an empty event loop.
 */
const hold = () => setTimeout(() => {}, 5000);
const HANGS = { timeout: 3000 }; // the options of a test with a call that never comes back
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
async function until(check) {
  for (let i = 0; !check(); i++) {
    if (i > 1000) throw new Error('waited too long');
    await settle();
  }
}

test('nothing found: a comment, a success status, and merge', async () => {
  const repo = prRepo({ 'src/a.js': lines(12), 'src/big.txt': big(10000) });
  const client = fakeClient({ counts: [100, 100, 100], replies: [answer([]), answer([]), answer([])] });
  const asked = { now: 0, most: 0 };
  const stream = client.messages.stream;
  client.messages.stream = (body) => {
    const reply = stream(body);
    asked.now += 1; asked.most = Math.max(asked.most, asked.now);
    return { finalMessage: () => reply.finalMessage().finally(() => { asked.now -= 1; }) };
  };
  const r = await run(repo, { client });
  assert.deepStrictEqual(r.result, { exitCode: 0, merge: true });
  assert.ok(r.comment.startsWith(MARKER));
  assert.match(r.comment, /found nothing in what it read/);
  assert.deepStrictEqual(r.status,
    { state: 'success', context: 'Security review', description: headline('nothing'), target_url: RUN_URL });
  // three parts, all counted before any is sent, then sent two at a time
  assert.deepStrictEqual(client.requests.map((q) => q.kind), ['count', 'count', 'count', 'stream', 'stream', 'stream']);
  assert.strictEqual(asked.most, 2);
  const system = client.requests[3].body.system[0].text;
  assert.ok(system.includes(RULES) && system.includes(WORD) && system.includes('# Public rules'));
  assert.ok(r.logs.some((l) => l.includes('input 3000, output 600, cache read 1500, cache creation 300')));
  assertClean(r.logs);
});

test('a model finding stops the merge and fails', async () => {
  const client = fakeClient({ counts: [100], replies: [answer([credential()])] });
  const r = await run(prRepo(), { client });
  assert.deepStrictEqual(r.result, { exitCode: 1, merge: false });
  assert.match(r.comment, /`src\/a\.js:12`/);
  assert.match(r.comment, /looks like a working API key/);
  assert.deepStrictEqual(r.status, { state: 'failure', context: 'Security review',
    description: headline('findings', { count: 1 }), target_url: RUN_URL });
});

test("a model's note quoting the private rules is never posted", async () => {
  const client = fakeClient({ counts: [100],
    replies: [answer([credential({ note: 'a key for the walrus migration plans' })])] });
  const r = await run(prRepo(), { client });
  assert.deepStrictEqual(r.result, { exitCode: 1, merge: false });
  assert.ok(r.comment.includes('| `src/a.js:12` | looks like a credential |'), r.comment);
  assert.ok(!/walrus|migration/i.test(r.comment));
});

test('a private word in a commit message is found without the model', async () => {
  const repo = prRepo(undefined, 'Notes for Zebracorp');
  const client = fakeClient({ counts: [100], replies: [answer([])] });
  const r = await run(repo, { client });
  assert.deepStrictEqual(r.result, { exitCode: 1, merge: false });
  assert.ok(r.comment.includes(`| commit \`${repo.sha().slice(0, 7)}\`, message | matches a private rule |`));
  assertNoWord(r.comment);
  assert.strictEqual(r.status.state, 'failure');
});

test('a private word followed by a Hangul particle in a commit message is found without the model', async () => {
  const repo = prRepo(undefined, 'Zebracorp\uC5D0\uC11C \uBC30\uD3EC');
  const client = fakeClient({ counts: [100], replies: [answer([])] });
  const r = await run(repo, { client });
  assert.deepStrictEqual(r.result, { exitCode: 1, merge: false });
  assert.ok(r.comment.includes(`| commit \`${repo.sha().slice(0, 7)}\`, message | matches a private rule |`));
});

test("a fork's PR is not reviewed and reads no secrets", async () => {
  const repo = prRepo();
  for (const fork of [{ full_name: 'someone/works' }, null]) { // a fork, and a fork deleted since
    const h = harness(repo, { pull: { head: { sha: repo.sha(), repo: fork } },
      deps: { git: () => assert.fail('git ran') } });
    const read = [];
    for (const key of ['privateWords', 'privateRules', 'federation', 'oidc']) {
      Object.defineProperty(h.env, key, { get() { read.push(key); return undefined; } });
    }
    assert.deepStrictEqual(await runReview(h.env, h.deps), { exitCode: 1, merge: false });
    assert.deepStrictEqual(read, []);
    assert.strictEqual(h.made(), 0);
    assert.match(commentOf(h.fetch.requests), /this PR is from a fork, so it was not reviewed/);
    assert.deepStrictEqual(statusOf(h.fetch.requests),
      { state: 'failure', context: 'Security review', description: headline('fork'), target_url: RUN_URL });
  }
});

test('a newer push leaves this run silent', async () => {
  const r = await run(prRepo(), { pull: { head: { sha: 'f'.repeat(40), repo: { full_name: REPO } } } });
  assert.deepStrictEqual(r.result, { exitCode: 0, merge: false });
  assert.deepStrictEqual(r.fetch.requests.map((q) => `${q.method} ${q.url}`),
    [`GET https://api.github.com/repos/${REPO}/pulls/${PR}`]);
  assert.strictEqual(r.made, 0);
  assert.ok(r.logs.some((l) => /newer commit/.test(l)));
});

test('a draft, closed or merged PR leaves this run silent', async () => {
  const repo = prRepo();
  const fork = { sha: repo.sha(), repo: { full_name: 'someone/works' } };
  // a fork's PR closed since is silent too: these checks come before the fork's
  for (const pull of [{ draft: true }, { state: 'closed' }, { state: 'closed', merged: true },
    { state: 'closed', head: fork }]) {
    const r = await run(repo, { pull });
    assert.deepStrictEqual(r.result, { exitCode: 0, merge: false });
    assert.deepStrictEqual(r.fetch.requests.map((q) => q.method), ['GET']);
    assert.strictEqual(r.made, 0);
  }
});

test('missing private rules fail before any model call', async () => {
  const repo = prRepo();
  for (const privateRules of [undefined, '', ' \n ']) {
    const client = fakeClient();
    const r = await run(repo, { env: { privateRules }, client });
    assert.deepStrictEqual(r.result, { exitCode: 1, merge: false });
    assert.strictEqual(r.made, 0);
    assert.deepStrictEqual(client.requests, []);
    assert.match(r.comment, /could not run: a setting is missing or wrong; the run's log names which/);
    assert.strictEqual(r.status.state, 'failure');
    assert.ok(r.logs.includes('Missing settings: PRIVATE_RULES.'));
  }
});

test('missing private words or organization id fail before any model call, naming what is missing', async () => {
  const repo = prRepo();
  for (const [env, missing] of [
    [{ privateWords: undefined }, 'PRIVATE_WORDS'],
    [{ privateWords: ' \n\t\n' }, 'PRIVATE_WORDS'],
    [{ federation: { ruleId: 'rule-made-up', organizationId: undefined } }, 'ANTHROPIC_ORGANIZATION_ID'],
    [{ privateWords: '', federation: { ruleId: 'rule-made-up' }, oidc: null },
      'PRIVATE_WORDS, ANTHROPIC_ORGANIZATION_ID, ACTIONS_ID_TOKEN_REQUEST_URL, ACTIONS_ID_TOKEN_REQUEST_TOKEN'],
  ]) {
    const client = fakeClient();
    const r = await run(repo, { env, client });
    assert.deepStrictEqual(r.result, { exitCode: 1, merge: false }, missing);
    assert.strictEqual(r.made, 0, missing);
    assert.deepStrictEqual(client.requests, [], missing);
    assert.match(r.comment, /could not run: a setting is missing or wrong; the run's log names which/);
    assert.ok(r.logs.includes(`Missing settings: ${missing}.`), missing);
    assertClean(r.logs, ['rule-made-up', 'workspace-made-up']); // names only, never a value
  }
});

test("missing sign-in settings log the token's claims, then fail", async () => {
  const repo = prRepo();
  const federation = { ruleId: undefined, organizationId: 'org-made-up', workspaceId: undefined };
  const r = await run(repo, { env: { federation } });
  assert.deepStrictEqual(r.result, { exitCode: 1, merge: false });
  assert.strictEqual(r.made, 0);
  assert.match(r.comment, /could not run: a setting is missing or wrong; the run's log names which/);
  assert.ok(r.logs.some((l) => l.includes(CLAIMS.sub) && l.includes(CLAIMS.job_workflow_ref)));
  assert.ok(r.logs.includes('Missing settings: ANTHROPIC_FEDERATION_RULE_ID.'));
  assertClean(r.logs, ['org-made-up']);
  const asked = r.fetch.requests.find((q) => q.url.startsWith('https://token.example.com/'));
  assert.strictEqual(asked.headers.Authorization, 'Bearer request-made-up');

  // GitHub won't give the token: the log says so, with the status only, and the run still fails as setup
  const refused = await run(repo, { env: { federation },
    routes: { [OIDC_ROUTE]: { status: 403, json: { message: `${WORD} private words` } } } });
  assert.deepStrictEqual(refused.result, { exitCode: 1, merge: false });
  assert.match(refused.comment, /a setting is missing or wrong/);
  assert.ok(refused.logs.some((l) => /OIDC token/.test(l) && /403/.test(l)));
  assert.ok(!refused.logs.some((l) => l.includes(CLAIMS.sub)));
  assertClean(refused.logs);

  // no OIDC token to be had at all (the job without id-token: write): a setting missing too
  const none = await run(repo, { env: { oidc: null } });
  assert.deepStrictEqual(none.result, { exitCode: 1, merge: false });
  assert.match(none.comment, /a setting is missing or wrong/);
  assert.strictEqual(none.made, 0);
  assert.ok(none.logs.includes('Missing settings: ACTIONS_ID_TOKEN_REQUEST_URL, ACTIONS_ID_TOKEN_REQUEST_TOKEN.'));
});

test("a refused sign-in logs the token's claims, never the token", async () => {
  class WorkloadIdentityError extends Error {}
  const client = fakeClient();
  client.messages.countTokens = () => {
    throw Object.assign(new WorkloadIdentityError(`Token exchange failed with status 401: ${WORD} private words`),
      { statusCode: 401 });
  };
  const repo = prRepo(undefined, 'Notes for Zebracorp');
  const r = await run(repo, { client });
  assert.deepStrictEqual(r.result, { exitCode: 1, merge: false });
  assert.match(r.comment, /could not run: the sign-in to the Claude API was refused/);
  // what the word check found is listed all the same
  assert.ok(r.comment.includes(`| commit \`${repo.sha().slice(0, 7)}\`, message | matches a private rule |`));
  assert.ok(r.logs.some((l) => l.includes(CLAIMS.sub)));
  assertClean(r.logs);
  assert.ok(!client.requests.some((q) => q.kind === 'stream'));
});

test('a bad PRIVATE_WORDS line fails, naming its number only', async () => {
  const r = await run(prRepo(), { env: { privateWords: `${WORD}\n\n/walrus(/\n` } });
  assert.deepStrictEqual(r.result, { exitCode: 1, merge: false });
  assert.match(r.comment, /could not run: a line of PRIVATE_WORDS isn't a valid pattern \(line 3\)/);
  assert.match(r.status.description, /\(line 3\)/);
  for (const text of [r.comment, r.status.description, ...r.logs]) assert.ok(!text.includes('walrus'));
  assert.strictEqual(r.made, 0);
});

test('over the size limit, nothing is sent', async () => {
  const repo = prRepo({ 'src/a.js': lines(12), 'src/big.txt': big(5000) }, 'Notes for Zebracorp');
  const client = fakeClient({ counts: [600, 600] }); // each part under the limit, the two together over it
  const r = await run(repo, { client, env: { sizeLimit: 1000 } });
  assert.deepStrictEqual(r.result, { exitCode: 1, merge: false });
  assert.deepStrictEqual(client.requests.map((q) => q.kind), ['count', 'count']);
  assert.match(r.comment, /could not run: the PR is over the size limit \(1200 tokens in; the limit is 1000\)/);
  assert.strictEqual(r.status.state, 'failure');
  // what the word check found is listed all the same
  assert.ok(r.comment.includes(`| commit \`${repo.sha().slice(0, 7)}\`, message | matches a private rule |`));
  // a limit that isn't a whole number above 0 is a setup failure: nothing is counted
  const odd = fakeClient({ counts: [600, 600] });
  const bad = await run(repo, { client: odd, env: { sizeLimit: NaN } });
  assert.deepStrictEqual(bad.result, { exitCode: 1, merge: false });
  assert.deepStrictEqual(odd.requests, []);
  assert.match(bad.comment, /could not run: a setting is missing or wrong; the run's log names which/);
});

test('a size limit that is not a whole number above 0 fails as setup, before any sign-in or count', async () => {
  const repo = prRepo();
  for (const limit of ['abc', '12.5', '0', '-3']) {
    const client = fakeClient({ counts: [100] });
    const r = await run(repo, { client, env: { sizeLimit: envFrom({ SIZE_LIMIT_TOKENS: limit }).sizeLimit } });
    assert.deepStrictEqual(r.result, { exitCode: 1, merge: false }, limit);
    assert.strictEqual(r.made, 0, limit);
    assert.deepStrictEqual(client.requests, [], limit);
    assert.ok(!r.fetch.requests.some((q) => q.url.startsWith('https://token.example.com/')), limit);
    assert.match(r.comment, /could not run: a setting is missing or wrong; the run's log names which/);
    // the setting's name, never its value
    assert.deepStrictEqual(r.logs.slice(0, 1), ['Bad settings: SIZE_LIMIT_TOKENS.'], limit);
    if (limit !== '0') assertClean(r.logs, [limit]);
  }
  const both = await run(repo, { env: { privateRules: '', sizeLimit: NaN } });
  assert.deepStrictEqual(both.logs.slice(0, 2),
    ['Missing settings: PRIVATE_RULES.', 'Bad settings: SIZE_LIMIT_TOKENS.']);
});

test('out of credit partway keeps what was found', async () => {
  const repo = prRepo({ 'src/a.js': lines(12), 'src/big.txt': big(10000) });
  const { client, waiting } = handClient([100, 100, 100]);
  const running = run(repo, { client, deps: { deadlineMs: 20000 } });
  await until(() => waiting.length === 2);
  waiting[1].reject(apiError(402, 'billing_error')); // part 2 fails while part 1 is still out
  await settle();
  waiting[0].resolve(answer([credential()]));
  const r = await running;
  assert.deepStrictEqual(r.result, { exitCode: 1, merge: false });
  assert.strictEqual(waiting.length, 2); // no part starts after the error
  assert.match(r.comment, /stopped partway: out of API credit until next month's arrives/);
  assert.match(r.comment, /`src\/a\.js:12`/);
  assert.match(r.comment, /looks like a working API key/);
  assert.strictEqual(r.status.state, 'failure');
  assertClean(r.logs);
  // the API's status and error type reach the log; its message doesn't
  assert.ok(r.logs.some((l) => l.includes('"status":402') && l.includes('"type":"billing_error"')));
});

test('past the deadline, the review stops as out of time, keeping what the finished parts found', HANGS, async () => {
  const repo = prRepo({ 'src/a.js': lines(12), 'src/big.txt': big(5000) });
  const client = fakeClient({ counts: [100, 100], replies: [answer([credential()])] });
  const stream = client.messages.stream;
  let asked = 0;
  let held;
  client.messages.stream = (body) => (++asked === 1 ? stream(body)
    : { finalMessage: () => new Promise(() => { held = hold(); }) });
  const r = await run(repo, { client, deps: { deadlineMs: 200 } }).finally(() => clearTimeout(held));
  assert.deepStrictEqual(r.result, { exitCode: 1, merge: false });
  assert.strictEqual(asked, 2);
  assert.match(r.comment, /stopped partway: the review ran out of time/);
  assert.match(r.comment, /`src\/a\.js:12`/);

  // the time already spent counts: a clock past the deadline once the run has started sends no part
  let calls = 0;
  const late = fakeClient({ counts: [100, 100] });
  const gone = await run(repo, { client: late, deps: { deadlineMs: 1000, now: () => (calls++ ? 5000 : 0) } });
  assert.deepStrictEqual(gone.result, { exitCode: 1, merge: false });
  assert.ok(!late.requests.some((q) => q.kind === 'stream'));
  assert.match(gone.comment, /could not run: the review ran out of time/);
});

test('a count that never comes back ends as out of time', HANGS, async () => {
  let held;
  const client = fakeClient();
  client.messages.countTokens = () => new Promise(() => { held = hold(); });
  try {
    const r = await run(prRepo(), { client, deps: { deadlineMs: 100 } });
    assert.deepStrictEqual(r.result, { exitCode: 1, merge: false });
    assert.match(r.comment, /could not run: the review ran out of time/);
    assert.ok(!client.requests.some((q) => q.kind === 'stream'));
    assert.ok(r.logs.some((l) => l.includes('"type":"timeout"')));
  } finally {
    clearTimeout(held);
  }
});

test('a change under .github/ is held', async () => {
  const client = fakeClient({ counts: [100], replies: [answer([])] });
  const r = await run(prRepo({ '.github/workflows/check.yml': 'name: Check\n' }), { client });
  assert.deepStrictEqual(r.result, { exitCode: 0, merge: false });
  assert.match(r.comment, /merge it by hand/);
  assert.strictEqual(r.status.state, 'success');
  assert.strictEqual(r.status.description, headline('held'));
});

/** The PR as GitHub gives it when Dependabot opened it. */
const DEPENDABOT = { user: { login: 'dependabot[bot]', type: 'Bot' } };
const LOCKFILE = { 'package-lock.json': '{ "lockfileVersion": 3 }\n' };

test("a PR of Dependabot's is read like any other, model included, and held: it passes, and never merges by itself",
  async () => {
    const client = fakeClient({ counts: [100], replies: [answer([])] });
    const r = await run(prRepo(LOCKFILE, 'Bump the npm_and_yarn group'), { client, pull: DEPENDABOT });
    assert.deepStrictEqual(r.result, { exitCode: 0, merge: false });
    assert.strictEqual(r.made, 1);
    assert.deepStrictEqual(client.requests.map((q) => q.kind), ['count', 'stream']);
    assert.deepStrictEqual(r.status, { state: 'success', context: 'Security review',
      description: headline('dependabot'), target_url: RUN_URL });
    for (const w of ["this PR is Dependabot's", 'make deps', 'make test', 'merge it by hand']) {
      assert.ok(r.comment.includes(w), w);
    }
    assert.ok(!r.comment.includes('.github/` yourself'), 'it changes nothing under .github/');
    assertClean(r.logs);
  });

test("a PR of Dependabot's that changes .github/ is held as Dependabot's, and says to read that change too",
  async () => {
    const client = fakeClient({ counts: [100], replies: [answer([])] });
    const r = await run(prRepo({ '.github/security-review/package-lock.json': LOCKFILE['package-lock.json'] }),
      { client, pull: DEPENDABOT });
    assert.deepStrictEqual(r.result, { exitCode: 0, merge: false });
    assert.strictEqual(r.status.state, 'success');
    assert.strictEqual(r.status.description, headline('dependabot'));
    assert.ok(r.comment.includes('Read the change to `.github/` yourself first.'));
    assert.ok(r.comment.includes('make test'));
  });

test("a finding, a file it can't read or a failed run fails a PR of Dependabot's as any other, saying how to test it",
  async () => {
    const found = await run(prRepo(LOCKFILE), { pull: DEPENDABOT,
      client: fakeClient({ counts: [100], replies: [answer([credential({ path: 'package-lock.json', line: 1 })])] }) });
    assert.deepStrictEqual(found.result, { exitCode: 1, merge: false });
    assert.deepStrictEqual(found.status, { state: 'failure', context: 'Security review',
      description: headline('findings', { count: 1 }), target_url: RUN_URL });
    const unread = await run(prRepo({ ...LOCKFILE, 'tools/run.bin': Buffer.from([0, 1, 2, 0, 3]) }),
      { pull: DEPENDABOT, client: fakeClient({ counts: [100], replies: [answer([])] }) });
    assert.deepStrictEqual(unread.result, { exitCode: 1, merge: false });
    assert.deepStrictEqual(unread.status, { state: 'failure', context: 'Security review',
      description: headline('not-reviewed'), target_url: RUN_URL });
    const setup = await run(prRepo(LOCKFILE), { pull: DEPENDABOT, env: { privateRules: '' } });
    assert.deepStrictEqual(setup.result, { exitCode: 1, merge: false });
    assert.strictEqual(setup.status.state, 'failure');
    for (const [what, r] of [['a finding', found], ['a file it can\'t read', unread], ['a failed run', setup]]) {
      assert.ok(r.comment.includes('Nobody has run the tests on it'), what);
      assert.ok(r.comment.includes('npm ci --ignore-scripts'), what);
    }
  });

test("a PR of anyone else's merges by itself when nothing is found, whatever its author's name holds", async () => {
  for (const login of ['dependabot', 'dependabot-fan', 'Example-Dev']) {
    const r = await run(prRepo(LOCKFILE), { pull: { user: { login, type: 'User' } },
      client: fakeClient({ counts: [100], replies: [answer([])] }) });
    assert.deepStrictEqual(r.result, { exitCode: 0, merge: true }, login);
    assert.strictEqual(r.status.description, headline('nothing'), login);
    assert.ok(!r.comment.includes('Nobody has run'), `${login}: no word of Dependabot's tests`);
  }
  const failed = await run(prRepo(LOCKFILE), { pull: { user: { login: 'Example-Dev', type: 'User' } },
    env: { privateRules: '' } });
  assert.strictEqual(failed.status.state, 'failure');
  assert.ok(!failed.comment.includes('Nobody has run'), "a failed run of someone else's: no word of it either");
});

test("a file it can't read, with nothing found, stops the merge and fails", async () => {
  const client = fakeClient({ counts: [100], replies: [answer([])] });
  const r = await run(prRepo({ 'src/a.js': lines(12), 'tools/run.bin': Buffer.from([0, 1, 2, 0, 3]) }), { client });
  assert.deepStrictEqual(r.result, { exitCode: 1, merge: false });
  assert.match(r.comment, /it could not read everything, so it won't merge by itself/);
  assert.ok(r.comment.includes('- the path `tools/run.bin`: a binary file'));
  assert.deepStrictEqual(r.status, { state: 'failure', context: 'Security review',
    description: headline('not-reviewed'), target_url: RUN_URL });
});

test('the word check finds a private word in every place it reads, once per place', async () => {
  const repo = makeRepo({ 'README.md': 'Acme Works\n' }).branch('pr');
  // a pattern anchored to a line finds its line inside a longer text, as it does in a file
  const first = repo.write('src/b.js', `${WORD} here\n`).commit('Add b\n\ntusk');
  const second = repo.write('src/b.js', 'nothing here\n').write('src/a.js', 'const a = "Zebracorp";\n')
    .write(`docs/${WORD}/notes.txt`, 'plain notes\n')
    .write(Buffer.from(`docs/${WORD}-\xe9.txt`, 'latin1'), 'a name that is not UTF-8\n') // never read: not reviewed
    .commit(`Notes for ${WORD}`, { author: 'Zebracorp Dev <dev@example.com>' });
  // the model names a place the word check names too: it is listed once
  const same = { kind: 'private', source: 'file', path: 'src/a.js', line: 1, commit: null, note: 'a name',
    sure: false };
  const client = fakeClient({ counts: [100], replies: [answer([same])] });
  // and a pattern across lines finds a phrase a wrapped description splits
  const r = await run(repo, { client, env: { privateWords: `${WORD}\n/^tusk$/\n/zebra\\s+corp/i\n` },
    pull: { title: `Plans for ${WORD}`, body: 'More on the Zebra\ncorp plans.' } });
  assert.deepStrictEqual(r.result, { exitCode: 1, merge: false });
  const rows = r.comment.split('\n').filter((l) => l.endsWith(' | matches a private rule |'));
  const [a, b] = [first, second].map((sha) => sha.slice(0, 7));
  assert.deepStrictEqual(rows.map((l) => l.slice(2, -' | matches a private rule |'.length)).sort(), [
    '`src/a.js:1`',
    `\`src/b.js:1\` in commit \`${a}\` (removed later in this PR; merging keeps it)`,
    'a path that matches a private rule',
    'a path that matches a private rule',
    `commit \`${a}\`, message`,
    `commit \`${b}\`, message`,
    `commit \`${b}\`, author or committer`,
    "the PR's title",
    "the PR's description",
  ].sort());
  assert.match(r.comment, /9 findings, so it won't merge by itself/);
  assertNoWord(r.comment);
});

test("the word check finds a private word in a committer's name or either email", async () => {
  const repo = makeRepo({ 'README.md': 'Acme Works\n' }).branch('pr');
  const shas = [
    commitAs(repo.write('a.txt', 'one\n'), 'Add one', { committer: ['Zebracorp Bot', 'bot@example.com'] }),
    commitAs(repo.write('b.txt', 'two\n'), 'Add two', { author: ['Acme Works', 'dev@zebracorp.example'] }),
    commitAs(repo.write('c.txt', 'three\n'), 'Add three', { committer: ['Acme Bot', 'bot@zebracorp.example'] }),
  ];
  const client = fakeClient({ counts: [100], replies: [answer([])] });
  const r = await run(repo, { client });
  assert.deepStrictEqual(r.result, { exitCode: 1, merge: false });
  const rows = r.comment.split('\n').filter((l) => l.endsWith(' | matches a private rule |'));
  assert.deepStrictEqual(rows.sort(), shas.map((sha) =>
    `| commit \`${sha.slice(0, 7)}\`, author or committer | matches a private rule |`).sort());
  assertNoWord(r.comment);
});

test("a private word in the PR's branch name is found, and the comment holds no part of it", async () => {
  const repo = prRepo();
  const client = fakeClient({ counts: [100], replies: [answer([])] });
  const r = await run(repo, { client,
    pull: { head: { sha: repo.sha(), ref: `notes-for-${WORD}`, repo: { full_name: REPO } } } });
  assert.deepStrictEqual(r.result, { exitCode: 1, merge: false });
  const rows = r.comment.split('\n').filter((l) => l.endsWith(' | matches a private rule |'));
  assert.deepStrictEqual(rows, ["| the PR's branch name | matches a private rule |"]);
  assertNoWord(r.comment);
  // the model is shown the branch name in a section of its own
  const sent = client.requests.find((q) => q.kind === 'stream').body.messages[0].content.map((b) => b.text).join('');
  assert.ok(sent.includes(`kind="branch">\nnotes-for-${WORD}\n`));
});

test("the log never holds the PR's text or the rules", async () => {
  const repo = prRepo({ 'src/a.js': `const tusk = "${WORD}";\n${lines(11)}` }, `Add the ${WORD} notes`);
  const pull = { title: `Walrus plans for ${WORD}`, body: `Tusk notes, for ${WORD}.` };
  const failing = fakeClient();
  failing.messages.countTokens = () => { throw apiError(500, 'api_error'); };
  const logs = [];
  for (const client of [
    fakeClient({ counts: [100], replies: [answer([credential()])] }), // a finding and the word check's findings
    fakeClient({ counts: [100], replies: [apiError(500, 'api_error')] }), // a part fails
    failing, // the count fails
  ]) logs.push(...(await run(repo, { client, pull })).logs);
  assert.ok(logs.length >= 6);
  assertClean(logs, ['walrus', 'tusk', 'private words']);
});

test('an error outside the review rejects the run, which posts nothing', async () => {
  const repo = prRepo();
  const cases = [
    [{ routes: { [`GET /repos/${REPO}/pulls/${PR}`]: { status: 404, json: {} } } },
      (e) => e.name === 'GitHubError' && e.status === 404],
    [{ env: { baseSha: '0'.repeat(40) } }, (e) => /^git \S+ failed \(exit \d+\)$/.test(e.message)],
    [{ client: fakeClient({ counts: [100], replies: [answer([])] }),
      routes: { [`GET /repos/${REPO}/issues/${PR}/comments?per_page=100&page=1`]: { status: 500, json: {} } } },
    (e) => e.name === 'GitHubError' && e.status === 500],
  ];
  for (const [options, check] of cases) {
    const h = harness(repo, options);
    await assert.rejects(runReview(h.env, h.deps), check);
    assert.ok(!h.fetch.requests.some((q) => q.method === 'POST'));
  }
});

test("envFrom reads the workflow's environment", () => {
  const vars = Object.freeze({ GITHUB_REPOSITORY: REPO, PR: '7', HEAD_SHA: 'a'.repeat(40), BASE_SHA: 'b'.repeat(40),
    GITHUB_TOKEN: 'token-made-up', GITHUB_SERVER_URL: 'https://example.com', GITHUB_RUN_ID: '42',
    PRIVATE_WORDS: WORD, PRIVATE_RULES: RULES, ANTHROPIC_FEDERATION_RULE_ID: 'rule-made-up',
    ANTHROPIC_ORGANIZATION_ID: 'org-made-up', ANTHROPIC_WORKSPACE_ID: 'workspace-made-up',
    ACTIONS_ID_TOKEN_REQUEST_URL: OIDC_URL, ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'request-made-up' }); // read, never written
  assert.deepStrictEqual(envFrom(vars), {
    repo: REPO, pr: 7, headSha: 'a'.repeat(40), baseSha: 'b'.repeat(40), privateWords: WORD, privateRules: RULES,
    sizeLimit: 1500000, runUrl: RUN_URL,
    federation: { ruleId: 'rule-made-up', organizationId: 'org-made-up', workspaceId: 'workspace-made-up' },
    oidc: { url: OIDC_URL, requestToken: 'request-made-up' },
  });
  for (const limit of ['', '  ']) assert.strictEqual(envFrom({ ...vars, SIZE_LIMIT_TOKENS: limit }).sizeLimit, 1500000);
  assert.strictEqual(envFrom({ ...vars, SIZE_LIMIT_TOKENS: '2000000' }).sizeLimit, 2000000);
  assert.strictEqual(envFrom({ ...vars, SIZE_LIMIT_TOKENS: ' 250000 ' }).sizeLimit, 250000);
  for (const limit of ['1,500,000', '1_500_000', '1 500 000']) {
    assert.strictEqual(envFrom({ ...vars, SIZE_LIMIT_TOKENS: limit }).sizeLimit, 1500000, limit);
  }
  for (const limit of ['abc', '12.5', '0', '-3', '1e6']) {
    assert.ok(Number.isNaN(envFrom({ ...vars, SIZE_LIMIT_TOKENS: limit }).sizeLimit), limit);
  }
  assert.strictEqual(envFrom({ ...vars, ACTIONS_ID_TOKEN_REQUEST_URL: undefined }).oidc, null);
});

test("main reads the workflow's environment, writes merge for the Merge job and ends the process", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'security-review-main-'));
  try {
    // fetch faked before review.js loads, and a timer that only an explicit exit ends, like a call still out
    const preload = path.join(dir, 'preload.js');
    fs.writeFileSync(preload, [
      "'use strict';",
      "const fs = require('fs');",
      `const { fakeFetch } = require(${JSON.stringify(require.resolve('./fakes'))});`,
      'globalThis.fetch = fakeFetch(JSON.parse(process.env.FAKE_ROUTES));',
      'setInterval(() => {}, 60000);',
      "process.on('exit', () =>",
      '  fs.writeFileSync(process.env.FAKE_REQUESTS, JSON.stringify(globalThis.fetch.requests)));',
    ].join('\n'));
    const sha = 'a'.repeat(40);
    const settings = { PRIVATE_WORDS: WORD, PRIVATE_RULES: RULES, ANTHROPIC_FEDERATION_RULE_ID: 'rule-made-up',
      ANTHROPIC_ORGANIZATION_ID: 'org-made-up', ACTIONS_ID_TOKEN_REQUEST_URL: OIDC_URL,
      ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'request-made-up' };
    let n = 0;
    const main = (vars, pull = {}, routes = {}) => {
      n += 1;
      const output = path.join(dir, `output-${n}`);
      const requests = path.join(dir, `requests-${n}.json`);
      const child = spawnSync(process.execPath, ['--require', preload, path.join(__dirname, '..', 'review.js')], {
        cwd: dir, encoding: 'utf8', timeout: 20000,
        env: { PATH: process.env.PATH, GITHUB_REPOSITORY: REPO, PR: String(PR), HEAD_SHA: sha,
          BASE_SHA: 'b'.repeat(40), GITHUB_TOKEN: 'token-made-up', GITHUB_SERVER_URL: 'https://example.com',
          GITHUB_RUN_ID: '42', GITHUB_OUTPUT: output, FAKE_REQUESTS: requests, ...vars,
          FAKE_ROUTES: JSON.stringify({
            [`GET /repos/${REPO}/pulls/${PR}`]: { json: { number: PR, state: 'open', draft: false, merged: false,
              title: 'Add the notes', body: null, head: { sha, repo: { full_name: REPO } }, ...pull } },
            [`GET /repos/${REPO}/issues/${PR}/comments?per_page=100&page=1`]: { json: [] },
            [`POST /repos/${REPO}/issues/${PR}/comments`]: { status: 201, json: {} },
            [`POST /repos/${REPO}/statuses/${sha}`]: { status: 201, json: {} },
            [OIDC_ROUTE]: { json: { value: JWT } },
            ...routes,
          }) },
      });
      assert.strictEqual(child.stderr, ''); // no rejection went unhandled, and nothing else reached stderr
      const sent = JSON.parse(fs.readFileSync(requests, 'utf8'));
      return { code: child.status, log: child.stdout.split('\n').filter(Boolean), sent, comment: commentOf(sent),
        output: fs.existsSync(output) ? fs.readFileSync(output, 'utf8') : '' };
    };

    const fork = main({}, { head: { sha, repo: { full_name: 'someone/works' } } });
    assert.strictEqual(fork.code, 1);
    assert.strictEqual(fork.output, 'merge=false\n');
    assert.match(fork.comment, /this PR is from a fork/);
    assert.strictEqual(statusOf(fork.sent).target_url, RUN_URL);
    assert.ok(fork.sent.every((q) => q.headers.Authorization === 'Bearer token-made-up'));

    const draft = main(settings, { draft: true });
    assert.strictEqual(draft.code, 0);
    assert.strictEqual(draft.output, 'merge=false\n');

    const words = main({ ...settings, PRIVATE_WORDS: `${WORD}\n/walrus(/` });
    assert.strictEqual(words.code, 1);
    assert.match(words.comment, /isn't a valid pattern \(line 2\)/);
    assertClean(words.log);

    const claims = main({ ...settings, ANTHROPIC_FEDERATION_RULE_ID: '' });
    assert.strictEqual(claims.code, 1);
    assert.match(claims.comment, /a setting is missing or wrong/);
    assert.ok(claims.log.some((l) => l.includes(CLAIMS.sub)));
    assertClean(claims.log);

    const failed = main(settings, {},
      { [`GET /repos/${REPO}/pulls/${PR}`]: { status: 404, json: { message: `${WORD} private words` } } });
    assert.strictEqual(failed.code, 1);
    assert.strictEqual(failed.output, 'merge=false\n'); // the Merge job runs only on merge=true
    assert.deepStrictEqual(failed.sent.map((q) => q.method), ['GET', 'POST']);
    assert.deepStrictEqual(statusOf(failed.sent), { state: 'failure', context: 'Security review',
      description: STOPPED, target_url: RUN_URL });
    assert.deepStrictEqual(failed.log, ['The review stopped early on GitHubError (status 404).']);
    assertClean(failed.log);

    // GITHUB_OUTPUT can't be written: caught like any other error, by name only, and the job fails; the status stays
    const unwritable = main({ ...settings, GITHUB_OUTPUT: dir }, { draft: true });
    assert.strictEqual(unwritable.code, 1);
    assert.deepStrictEqual(unwritable.sent.map((q) => q.method), ['GET']);
    assert.deepStrictEqual(unwritable.log.slice(-1), ['The review stopped early on Error.']);
    assertClean(unwritable.log, [dir]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('an error outside the review sets the failure status, best effort, and logs no message', async () => {
  const sha = 'a'.repeat(40);
  const vars = Object.freeze({ GITHUB_REPOSITORY: REPO, PR: String(PR), HEAD_SHA: sha, BASE_SHA: 'b'.repeat(40),
    GITHUB_TOKEN: 'token-made-up', GITHUB_SERVER_URL: 'https://example.com', GITHUB_RUN_ID: '42',
    PRIVATE_WORDS: WORD, PRIVATE_RULES: RULES });
  const step = async (statusSpec) => {
    const fetch = fakeFetch({
      [`GET /repos/${REPO}/pulls/${PR}`]: { status: 404, json: { message: `${WORD} private words` } },
      [`POST /repos/${REPO}/statuses/${sha}`]: statusSpec,
    });
    const logs = [];
    const result = await runStep(vars, { fetch, log: (line) => logs.push(line), now: () => 0, dir: os.tmpdir() });
    return { result, logs, sent: fetch.requests };
  };
  const set = await step({ status: 201, json: {} });
  assert.deepStrictEqual(set.result, { exitCode: 1, merge: false });
  assert.deepStrictEqual(statusOf(set.sent), { state: 'failure', context: 'Security review', description: STOPPED,
    target_url: RUN_URL });
  assert.deepStrictEqual(set.logs, ['The review stopped early on GitHubError (status 404).']);
  // setting the status fails too: the run still fails, and the log holds that status, never a message
  const unset = await step({ status: 500, json: { message: `${WORD} private words` } });
  assert.deepStrictEqual(unset.result, { exitCode: 1, merge: false });
  assert.deepStrictEqual(unset.logs,
    ['The review stopped early on GitHubError (status 404).', "Couldn't set the status (status 500)."]);
  assertClean(unset.logs, ['private words', '/repos/', 'failed']);
});

test('makeClient signs in through the federation provider, with the SDK logging off', async () => {
  const seen = {};
  const provider = {};
  class Anthropic { constructor(options) { seen.options = options; } }
  const oidcFederationProvider = (config) => { seen.config = config; return provider; };
  const fetch = fakeFetch({ [OIDC_ROUTE]: { json: { value: JWT } } });
  const env = { federation: { ruleId: 'rule-made-up', organizationId: 'org-made-up', workspaceId: 'workspace-made-up' },
    oidc: { url: OIDC_URL, requestToken: 'request-made-up' } };
  const client = makeClient(env, { fetch, sdk: { Anthropic, oidcFederationProvider } });
  assert.ok(client instanceof Anthropic);
  assert.deepStrictEqual(Object.keys(seen.options).sort(), ['credentials', 'logLevel']);
  assert.strictEqual(seen.options.credentials, provider);
  assert.strictEqual(seen.options.logLevel, 'off');
  const { identityTokenProvider, ...config } = seen.config;
  assert.deepStrictEqual(config, { federationRuleId: 'rule-made-up', organizationId: 'org-made-up',
    workspaceId: 'workspace-made-up', baseURL: 'https://api.anthropic.com', fetch });
  assert.strictEqual(fetch.requests.length, 0, 'no token is asked for until the SDK asks');
  assert.strictEqual(await identityTokenProvider(), JWT);
  assert.deepStrictEqual(fetch.requests.map((q) => [q.method, q.url, q.headers.Authorization]),
    [['GET', `${OIDC_URL}&audience=https%3A%2F%2Fapi.anthropic.com`, 'Bearer request-made-up']]);
});

test("loading review.js doesn't load the SDK", () => {
  require('../review');
  assert.ok(!Object.keys(require.cache).some((key) => key.includes('@anthropic-ai/sdk')));
});

test('sizeLimitOf: its fallback when unset', () => {
  assert.strictEqual(sizeLimitOf('', 6000000), 6000000);
  assert.strictEqual(sizeLimitOf(undefined, 6000000), 6000000);
  assert.strictEqual(sizeLimitOf('2,000,000', 6000000), 2000000);
  assert.ok(Number.isNaN(sizeLimitOf('x', 6000000)));
  assert.strictEqual(sizeLimitOf(''), 1500000);
});

test('review.js exports the pieces Check main reuses', () => {
  for (const name of ['wordCheck', 'onePerPlace', 'countAll', 'reviewParts', 'beforeDeadline', 'logClaims', 'hasOidc']) {
    assert.strictEqual(typeof review[name], 'function', name);
  }
});
