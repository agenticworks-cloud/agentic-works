'use strict';
// Check main end to end: a temp repo built with real git as the private main, a bare one as the public repo, GitHub
// faked behind the real makeGitHub, the model and TruffleHog faked. What it reads, the "Main check" statuses it sets,
// the summary, and that neither the summary nor the log, public with the repo, holds a key, a title, a private word
// or a rule.
process.env.GIT_CONFIG_GLOBAL = '/dev/null';
process.env.GIT_CONFIG_NOSYSTEM = '1';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { makeRepo } = require('./gitRepo');
const { fakeClient, fakeFetch } = require('./fakes');
const { makeGit } = require('../../publish/git');
const { makeGitHub } = require('../github');
const { runCheck, envFrom, runStep, exportFiles, parseTruffleHog } = require('../check');

const REPO = 'acme/works';
const WORD = 'zebracorp';
const RULES = 'Flag anything about the walrus migration plans.';
const NONCE = 'n0nce5e1f';
const RUN_URL = 'https://example.com/acme/works/actions/runs/42';
const TITLE = 'Add the hippo notes';
const SECRETS = [WORD, RULES, NONCE, 'token-made-up', 'RAW-SECRET', TITLE];

const usage = { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 500,
  cache_creation_input_tokens: 100 };
const answer = (findings) =>
  ({ stop_reason: 'end_turn', usage, content: [{ type: 'text', text: JSON.stringify({ findings }) }] });
const credential = (over = {}) => ({ kind: 'credential', source: 'file', path: 'src/a.js', line: 1, commit: null,
  note: 'looks like a working API key', sure: true, ...over });

const SCAN_LINE = (file, line, extra = {}) => JSON.stringify({ DetectorName: 'Example', Verified: true,
  Raw: 'RAW-SECRET-VALUE', RawV2: 'RAW-SECRET-VALUE-2', Redacted: 'RAW-SECRET', ExtraData: { k: 'RAW-SECRET' },
  SourceMetadata: { Data: { Filesystem: { file, line } } }, ...extra });

const temp = [];
process.once('exit', () => { for (const d of temp) fs.rmSync(d, { recursive: true, force: true }); });
/** An empty bare repo, the public one. */
function bare() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-test-'));
  temp.push(dir);
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', dir], { stdio: 'ignore' });
  return dir;
}

/** Merges a branch of `files` into main, as "<TITLE> (#<pr>)"; @returns the merge's SHA. */
function mergePr(repo, pr, files, title = `${TITLE} (#${pr})`) {
  repo.branch(`pr${pr}`);
  for (const [file, content] of Object.entries(files)) repo.write(file, content);
  repo.commit(`Work on ${pr}`);
  repo.switch('main');
  return repo.merge(`pr${pr}`, {}, title);
}

/** Puts a commit holding `rev`'s tree on the public repo's main, as Publish would. */
function publish(repo, publicUrl, rev) {
  const commit = repo.git('commit-tree', `${rev}^{tree}`, '-m', 'Public copy');
  repo.git('push', '-q', publicUrl, `${commit}:refs/heads/main`);
}

function harness(repo, { publicUrl = bare(), env = {}, deps = {}, client = fakeClient(), routes = {},
  statuses = () => null, scan = () => '' } = {}) {
  const headSha = repo.sha();
  const fetch = fakeFetch({ [`POST /repos/${REPO}/statuses/${headSha}`]: { status: 201, json: {} }, ...routes });
  const logs = []; const summaries = []; const scanned = [];
  return {
    fetch, logs, summaries, scanned, client, headSha, publicUrl,
    env: { repo: REPO, headSha, publicUrl, privateWords: `${WORD}\n`, privateRules: RULES, sizeLimit: 6000000,
      runUrl: RUN_URL,
      federation: { ruleId: 'rule-made-up', organizationId: 'org-made-up', workspaceId: 'ws-made-up' },
      oidc: { url: 'https://token.example.com/t', requestToken: 'request-made-up' }, ...env },
    deps: { github: makeGitHub({ token: 'token-made-up', repo: REPO, fetch }),
      api: { statusOf: async (sha, c) => statuses(sha, c) }, git: makeGit(repo.dir),
      trufflehog: (dir) => {
        scanned.push({ dir, files: fs.readdirSync(dir, { recursive: true }) });
        return scan(dir);
      },
      makeClient: () => client, rulesText: '# Public rules\n', nonce: NONCE, now: () => 0,
      log: (line) => logs.push(line), summary: (md) => summaries.push(md), ...deps },
  };
}

const posts = (fetch) => fetch.requests.filter((q) => q.method === 'POST' && q.url.includes('/statuses/'));
const shaOf = (q) => q.url.split('/statuses/')[1];

async function run(repo, options) {
  const h = harness(repo, options);
  const result = await runCheck(h.env, h.deps);
  return { ...h, result, statusPosts: posts(h.fetch), summary: h.summaries.join('\n') };
}

function assertClean(logs, more = []) {
  for (const line of logs) {
    assert.strictEqual(typeof line, 'string');
    for (const s of [...SECRETS, ...more]) {
      assert.ok(!line.toLowerCase().includes(s.toLowerCase()), `a log holds "${s}"`);
    }
  }
}

test('an empty public repo: every file of main, and Main check on its head', async () => {
  const repo = makeRepo({ 'a.txt': 'one\ntwo\nthree\n', 'src/b.js': 'let b = 1;\n' });
  const client = fakeClient({ counts: [100], replies: [answer([])] });
  const r = await run(repo, { client });
  assert.deepStrictEqual(r.result, { exitCode: 0 });
  assert.strictEqual(r.statusPosts.length, 1);
  assert.strictEqual(shaOf(r.statusPosts[0]), r.headSha);
  assert.deepStrictEqual(r.statusPosts[0].body, { state: 'success', context: 'Main check',
    description: 'Every file: nothing found', target_url: RUN_URL });
  const seen = JSON.stringify(r.client.requests.filter((q) => q.kind === 'stream'));
  assert.ok(seen.includes('a.txt') && seen.includes('src/b.js'));
  assert.strictEqual(r.summaries.length, 1);
  assert.strictEqual(r.summary.split('\n')[0],
    `**Check main of \`${r.headSha.slice(0, 7)}\`**: found nothing in what it read.`);
  // TruffleHog ran over the repo's files, laid out as the repo has them, and the folder is gone
  assert.deepStrictEqual(r.scanned[0].files.sort(), ['a.txt', 'src', path.join('src', 'b.js')]);
  assert.ok(!fs.existsSync(r.scanned[0].dir));
  assertClean(r.logs, ['a.txt', 'b.js']);
  assert.ok(/Outcome: nothing;/.test(r.logs.join('\n')));
});

test('after the first publish: only the merges Publish would stop at', async () => {
  const repo = makeRepo({ 'README.md': 'Acme Works\n' });
  const m1 = mergePr(repo, 1, { 'src/one.js': 'one\n' });
  const publicUrl = bare();
  publish(repo, publicUrl, m1);
  const m2 = mergePr(repo, 2, { 'src/two.js': 'two\n' });
  const m3 = mergePr(repo, 3, { 'src/a.js': 'key = 1\n' });
  const m2Head = repo.git('rev-parse', `${m2}^2`);
  const seenStatus = [];
  const client = fakeClient({ counts: [100],
    replies: [answer([credential({ path: 'src/a.js', line: 1, commit: m3.slice(0, 7) })])] });
  const r = await run(repo, { client, publicUrl, statuses: (sha, context) => {
    seenStatus.push([sha, context]);
    return sha === m2Head && context === 'Security review' ? { state: 'success', description: '' } : null;
  } });
  assert.deepStrictEqual(r.result, { exitCode: 1 });
  assert.deepStrictEqual(r.statusPosts.map(shaOf), [m3]);
  assert.deepStrictEqual(r.statusPosts[0].body, { state: 'failure', context: 'Main check',
    description: 'This merge: 1 finding', target_url: RUN_URL });
  const seen = JSON.stringify(r.client.requests.filter((q) => q.kind === 'stream'));
  assert.ok(seen.includes('src/a.js') && !seen.includes('src/two.js') && !seen.includes('src/one.js'));
  assert.deepStrictEqual(r.scanned[0].files, [m3.slice(0, 7), path.join(m3.slice(0, 7), 'src'),
    path.join(m3.slice(0, 7), 'src', 'a.js')].sort());
  assert.ok(r.summary.includes(`#3 (\`${m3.slice(0, 7)}\`)`));
  assert.ok(!r.summary.includes(TITLE));
  assertClean(r.logs, ['a.js']);
});

test("a finding counts for its merge; one it can't tie to a merge counts for each", async () => {
  const repo = makeRepo({ 'README.md': 'Acme Works\n' });
  const m1 = mergePr(repo, 1, { 'src/one.js': 'one\n' });
  const publicUrl = bare();
  publish(repo, publicUrl, m1);
  const m2 = mergePr(repo, 2, { 'src/two.js': 'two\n' });
  const m3 = mergePr(repo, 3, { 'src/three.js': 'three\n', 'logo.bin': Buffer.from([0, 1, 2, 0]) });
  const client = fakeClient({ counts: [100], replies: [answer([
    credential({ path: 'src/two.js', commit: m2.slice(0, 7) }),
    credential({ path: 'src/three.js', commit: null }),
  ])] });
  const route = { status: 201, json: {} };
  const r = await run(repo, { client, publicUrl,
    routes: { [`POST /repos/${REPO}/statuses/${m2}`]: route, [`POST /repos/${REPO}/statuses/${m3}`]: route } });
  const byMerge = Object.fromEntries(r.statusPosts.map((q) => [shaOf(q), q.body.description]));
  assert.deepStrictEqual(byMerge, { [m2]: 'This merge: 2 findings', [m3]: 'This merge: 1 finding, 1 not read' });
});

test('nothing to read: no status, exit 0', async () => {
  const repo = makeRepo({ 'README.md': 'Acme Works\n' });
  const m1 = mergePr(repo, 1, { 'src/one.js': 'one\n' });
  const publicUrl = bare();
  publish(repo, publicUrl, m1);
  const r = await run(repo, { publicUrl });
  assert.deepStrictEqual(r.result, { exitCode: 0 });
  assert.strictEqual(r.statusPosts.length, 0);
  assert.strictEqual(r.scanned.length, 0);
  assert.ok(r.summary.includes('nothing to read'));
  // a merge that passed Main check is not read again either
  const m2 = mergePr(repo, 2, { 'src/two.js': 'two\n' });
  const again = await run(repo, { publicUrl,
    statuses: (sha, context) => (sha === m2 && context === 'Main check'
      ? { state: 'success', description: '' } : null) });
  assert.deepStrictEqual(again.result, { exitCode: 0 });
  assert.strictEqual(again.statusPosts.length, 0);
});

test("a public head main doesn't have: no status, exit 1", async () => {
  const repo = makeRepo({ 'README.md': 'Acme Works\n' });
  const other = makeRepo({ 'other.txt': 'something else\n' });
  const publicUrl = bare();
  other.git('push', '-q', publicUrl, 'main:refs/heads/main');
  const r = await run(repo, { publicUrl });
  assert.deepStrictEqual(r.result, { exitCode: 1 });
  assert.strictEqual(r.statusPosts.length, 0);
  assert.ok(r.summary.includes("the public main's files match no commit of this main"));
  assert.ok(r.summary.includes('could not run'));
  assert.strictEqual(r.scanned.length, 0);
});

test("TruffleHog's findings count, and the key reaches neither the summary nor the log", async () => {
  const repo = makeRepo({ 'a.txt': 'one\ntwo\nthree\n' });
  const client = fakeClient({ counts: [100], replies: [answer([])] });
  const r = await run(repo, { client, scan: () => `${SCAN_LINE('/scan/a.txt', 2)}\nnot json at all RAW-SECRET\n` });
  assert.deepStrictEqual(r.result, { exitCode: 1 });
  assert.strictEqual(r.statusPosts[0].body.state, 'failure');
  assert.strictEqual(r.statusPosts[0].body.description, 'Every file: 1 finding');
  assert.ok(r.summary.includes('`a.txt:2`'));
  assert.ok(!r.summary.includes('RAW-SECRET'));
  assertClean(r.logs, ['a.txt']);
});

test("TruffleHog failing: it didn't run, no status, and nothing of its output is kept", async () => {
  const repo = makeRepo({ 'a.txt': 'one\n' });
  const r = await run(repo, { scan: () => { throw new Error('docker said RAW-SECRET'); } });
  assert.deepStrictEqual(r.result, { exitCode: 1 });
  assert.strictEqual(r.statusPosts.length, 0);
  assert.ok(r.summary.includes("TruffleHog didn't run"));
  assert.ok(!r.summary.includes('RAW-SECRET'));
  assertClean(r.logs);
  assert.ok(!fs.existsSync(r.scanned[0] ? r.scanned[0].dir : '/nonexistent'));
});

test('the private word is found by the check itself, in a file, and in a merge title', async () => {
  const repo = makeRepo({ 'a.txt': `has ${WORD} in it\n` });
  const client = fakeClient({ counts: [100], replies: [answer([])] });
  const r = await run(repo, { client });
  assert.strictEqual(r.statusPosts[0].body.description, 'Every file: 1 finding');
  assert.ok(!r.summary.toLowerCase().includes(WORD));
  const repo2 = makeRepo({ 'README.md': 'Acme Works\n' });
  const publicUrl = bare();
  publish(repo2, publicUrl, 'main');
  const m = mergePr(repo2, 4, { 'x.txt': 'fine\n' }, `Add ${WORD} (#4)`);
  const r2 = await run(repo2, { publicUrl, client: fakeClient({ counts: [100], replies: [answer([])] }) });
  assert.strictEqual(r2.statusPosts[0].body.description, 'This merge: 1 finding');
  assert.strictEqual(shaOf(r2.statusPosts[0]), m);
  assert.ok(!r2.summary.toLowerCase().includes(WORD));
  assertClean(r2.logs);
});

test('a check that stops sets no status', async () => {
  const repo = makeRepo({ 'a.txt': 'one\n' });
  const error = Object.assign(new Error(`${WORD} private words`), { status: 429 });
  const r = await run(repo, { client: fakeClient({ counts: [100], replies: [error] }) });
  assert.deepStrictEqual(r.result, { exitCode: 1 });
  assert.strictEqual(r.statusPosts.length, 0);
  assert.ok(r.summary.includes('could not run') || r.summary.includes('stopped partway'));
  assertClean(r.logs);
});

test('over the size limit: no model call, no status', async () => {
  const repo = makeRepo({ 'a.txt': 'one\n' });
  const client = fakeClient({ counts: [700] });
  const r = await run(repo, { client, env: { sizeLimit: 600 } });
  assert.deepStrictEqual(r.result, { exitCode: 1 });
  assert.strictEqual(r.statusPosts.length, 0);
  assert.strictEqual(client.requests.filter((q) => q.kind === 'stream').length, 0);
});

test('missing settings: their names, no status, before any git or network call', async () => {
  const repo = makeRepo({ 'a.txt': 'one\n' });
  const h = harness(repo, { env: { privateRules: '', federation: {}, sizeLimit: NaN, oidc: null } });
  h.deps.git = () => { throw new Error('git was called'); };
  const result = await runCheck(h.env, h.deps);
  assert.deepStrictEqual(result, { exitCode: 1 });
  const line = h.logs.join('\n');
  for (const name of ['PRIVATE_RULES', 'ANTHROPIC_FEDERATION_RULE_ID', 'ANTHROPIC_ORGANIZATION_ID',
    'ACTIONS_ID_TOKEN_REQUEST_URL', 'CHECK_SIZE_LIMIT_TOKENS']) assert.ok(line.includes(name), name);
  assert.ok(!line.includes('SIZE_LIMIT_TOKENS') || line.includes('CHECK_SIZE_LIMIT_TOKENS'));
  assert.ok(h.summaries.join('\n').includes('missing settings: '));
  assert.ok(h.summaries.join('\n').includes('could not run'));
  assert.strictEqual(posts(h.fetch).length, 0);
  assert.strictEqual(h.fetch.requests.length, 0);
});

test("parseTruffleHog: a merge's folder is its commit; nothing else is kept", () => {
  const out = parseTruffleHog(`${SCAN_LINE('/scan/abc1234/src/x.js', 3)}\nnot json\n{"a":1}\n`, { scope: 'merges' });
  assert.deepStrictEqual(out, [{ kind: 'credential', source: 'file', path: 'src/x.js', line: 3, commit: 'abc1234',
    note: 'TruffleHog: Example, verified', sure: true }]);
  assert.ok(!JSON.stringify(out).includes('RAW-SECRET'));
  const tree = parseTruffleHog(SCAN_LINE('/scan/src/x.js', 3, { Verified: false }), { scope: 'tree' });
  assert.deepStrictEqual(tree, [{ kind: 'credential', source: 'file', path: 'src/x.js', line: 3, commit: null,
    note: 'TruffleHog: Example, not verified', sure: true }]);
});

test('exportFiles writes only what is safe, under the folder', () => {
  const repo = makeRepo({ 'a.txt': 'a\n', 'dir/b.txt': 'b\n', 'run.sh': '#!/bin/sh\n' });
  fs.chmodSync(path.join(repo.dir, 'run.sh'), 0o755);
  repo.write(Buffer.from('bad-\xff.txt', 'latin1'), 'x\n');
  repo.commit('more');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-test-'));
  temp.push(dir);
  exportFiles(makeGit(repo.dir), { scope: 'tree', sha: repo.sha(), dir });
  assert.deepStrictEqual(fs.readdirSync(dir, { recursive: true }).sort(), ['a.txt', 'dir', path.join('dir', 'b.txt'),
    'run.sh']);
  assert.strictEqual(fs.readFileSync(path.join(dir, 'dir/b.txt'), 'utf8'), 'b\n');
});

test('exportFiles leaves out a path that would leave the folder', () => {
  const calls = [];
  const git = (args) => {
    calls.push(args[0]);
    if (args[0] === 'ls-tree') {
      return Buffer.from(['100644 blob abc\t../evil.txt', '100644 blob abc\t/abs.txt', '100644 blob abc\ta/./b.txt',
        '100644 blob abc\ta//b.txt', '100644 blob abc\tok.txt', '120000 blob abc\tlink', '160000 commit abc\tsub']
        .map((l) => `${l}\0`).join(''), 'latin1');
    }
    return Buffer.from('content\n');
  };
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'check-test-'));
  temp.push(parent);
  const dir = path.join(parent, 'inner');
  fs.mkdirSync(dir);
  exportFiles(git, { scope: 'tree', sha: 'abc', dir });
  assert.deepStrictEqual(fs.readdirSync(parent), ['inner']);
  assert.deepStrictEqual(fs.readdirSync(dir), ['ok.txt']);
});

test('envFrom reads the workflow step as the review does, with Check main\'s own limit', () => {
  const e = { GITHUB_REPOSITORY: REPO, HEAD_SHA: 'a'.repeat(40), GITHUB_SERVER_URL: 'https://example.com',
    PUBLIC_REPO: 'acme/public', GITHUB_RUN_ID: '42', PRIVATE_WORDS: WORD, PRIVATE_RULES: RULES,
    CHECK_SIZE_LIMIT_TOKENS: '2,000,000', SIZE_LIMIT_TOKENS: '5', ANTHROPIC_FEDERATION_RULE_ID: 'r',
    ANTHROPIC_ORGANIZATION_ID: 'o', ANTHROPIC_WORKSPACE_ID: 'w', ACTIONS_ID_TOKEN_REQUEST_URL: 'https://t.example.com',
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'q' };
  const env = envFrom(e);
  assert.strictEqual(env.headSha, 'a'.repeat(40));
  assert.strictEqual(env.publicUrl, 'https://example.com/acme/public.git');
  assert.strictEqual(env.sizeLimit, 2000000);
  assert.strictEqual(env.runUrl, 'https://example.com/acme/works/actions/runs/42');
  assert.deepStrictEqual(env.oidc, { url: 'https://t.example.com', requestToken: 'q' });
  assert.strictEqual(envFrom({ ...e, CHECK_SIZE_LIMIT_TOKENS: '' }).sizeLimit, 6000000);
});

test('an error outside the check logs its name and a status, sets no status, exit 1', async () => {
  const repo = makeRepo({ 'a.txt': 'one\n' });
  const vars = { GITHUB_REPOSITORY: REPO, HEAD_SHA: repo.sha(), GITHUB_TOKEN: 'token-made-up',
    GITHUB_SERVER_URL: 'https://example.com', PUBLIC_REPO: 'acme/public', GITHUB_RUN_ID: '42',
    PRIVATE_WORDS: WORD, PRIVATE_RULES: RULES, ANTHROPIC_FEDERATION_RULE_ID: 'r', ANTHROPIC_ORGANIZATION_ID: 'o',
    ACTIONS_ID_TOKEN_REQUEST_URL: 'https://t.example.com', ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'q' };
  const fetch = fakeFetch({});
  const logs = []; const summaries = [];
  // the public repo is a path that is no repo: git's ls-remote fails
  const result = await runStep({ ...vars, GITHUB_SERVER_URL: path.join(os.tmpdir(), 'no-such-server') },
    { fetch, log: (l) => logs.push(l), now: () => 0, dir: repo.dir, summary: (m) => summaries.push(m) });
  assert.deepStrictEqual(result, { exitCode: 1 });
  assert.strictEqual(fetch.requests.length, 0);
  assert.deepStrictEqual(logs, ['The check stopped early on GitError.']);
  assertClean(logs, ['no-such-server']);
});
