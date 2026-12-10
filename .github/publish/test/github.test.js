'use strict';
// Publish's GitHub client: statuses, pulls, releases and their files, the bot's identity, and the tries again on
// GitHub's passing errors. Every call goes to fakeFetch, never to GitHub.
const test = require('node:test');
const assert = require('node:assert');
const { makeApi } = require('../github');
const { GitHubError } = require('../../security-review/github');
const { fakeFetch } = require('../../security-review/test/fakes');

const TOKEN = 'private-token-value';
const make = (routes, extra = {}) => {
  const fetch = fakeFetch(routes);
  const sleeps = [];
  const api = makeApi({ token: TOKEN, repo: 'acme/public', fetch, sleep: async (ms) => { sleeps.push(ms); }, ...extra });
  return { api, fetch, sleeps };
};
const rawRelease = (id, extra = {}) => ({
  id, tag_name: `v${id}`, name: `Release ${id}`, body: 'Notes', draft: false, prerelease: false,
  upload_url: `https://uploads.github.com/repos/acme/public/releases/${id}/assets{?name,label}`,
  assets: [{ id: 90 + id, name: 'a.vsix', size: 12, state: 'uploaded', content_type: 'application/zip', url: 'x' }],
  ...extra,
});

test('statusOf: the latest status of a context on a commit, or null', async () => {
  const { api, fetch } = make({
    'GET /repos/acme/public/commits/abc/status': { json: { statuses: [
      { context: 'Main check', state: 'success', description: 'Every file: nothing found' },
      { context: 'Security review', state: 'failure', description: 'Found 1' },
    ] } },
  });
  assert.deepStrictEqual(await api.statusOf('abc', 'Main check'), { state: 'success', description: 'Every file: nothing found' });
  assert.strictEqual(await api.statusOf('abc', 'Other'), null);
  const h = fetch.requests[0].headers;
  assert.strictEqual(h.Authorization, `Bearer ${TOKEN}`);
  assert.strictEqual(h.Accept, 'application/vnd.github+json');
  assert.strictEqual(h['X-GitHub-Api-Version'], '2022-11-28');
});

test('getPull: whether it merged, and as which commit', async () => {
  const { api } = make({
    'GET /repos/acme/public/pulls/4': { json: { merged: true, merge_commit_sha: 'm1' } },
    'GET /repos/acme/public/pulls/5': { json: { merged: false, merge_commit_sha: null } },
  });
  assert.deepStrictEqual(await api.getPull(4), { merged: true, mergeCommitSha: 'm1' });
  assert.deepStrictEqual(await api.getPull(5), { merged: false, mergeCommitSha: null });
});

test('releaseByTag: the release and its files; null for a 404', async () => {
  const { api } = make({
    'GET /repos/acme/public/releases/tags/v7': { json: rawRelease(7) },
    'GET /repos/acme/public/releases/tags/v8': { status: 404, json: { message: 'Not Found' } },
  });
  assert.deepStrictEqual(await api.releaseByTag('v7'), {
    id: 7, tag: 'v7', name: 'Release 7', body: 'Notes', draft: false, prerelease: false,
    uploadUrl: 'https://uploads.github.com/repos/acme/public/releases/7/assets{?name,label}',
    assets: [{ id: 97, name: 'a.vsix', size: 12, state: 'uploaded', contentType: 'application/zip' }],
  });
  assert.strictEqual(await api.releaseByTag('v8'), null);
});

test('releases: every page, drafts included', async () => {
  const page1 = Array.from({ length: 100 }, (_, i) => rawRelease(i + 1, { draft: i === 0 }));
  const { api, fetch } = make({
    'GET /repos/acme/public/releases?per_page=100&page=1': { json: page1 },
    'GET /repos/acme/public/releases?per_page=100&page=2': { json: [rawRelease(101)] },
  });
  const all = await api.releases();
  assert.strictEqual(all.length, 101);
  assert.strictEqual(all[0].draft, true);
  assert.strictEqual(all[100].tag, 'v101');
  assert.strictEqual(fetch.requests.length, 2);
});

test('createRelease makes a draft; publishRelease publishes it', async () => {
  const { api, fetch } = make({
    'POST /repos/acme/public/releases': { status: 201, json: rawRelease(9, { draft: true }) },
    'PATCH /repos/acme/public/releases/9': { json: rawRelease(9) },
  });
  const r = await api.createRelease({ tag: 'v9', name: 'Nine', body: 'Notes', prerelease: true });
  assert.strictEqual(r.id, 9);
  assert.strictEqual(r.draft, true);
  assert.deepStrictEqual(fetch.requests[0].body, { tag_name: 'v9', name: 'Nine', body: 'Notes', prerelease: true, draft: true });
  assert.strictEqual(fetch.requests[0].headers['Content-Type'], 'application/json');
  await api.publishRelease(9);
  assert.deepStrictEqual(fetch.requests[1].body, { draft: false });
});

test("upload: the release's upload URL, the file's name and type, its bytes", async () => {
  const { api, fetch } = make({
    'POST /repos/acme/public/releases/7/assets?name=agentic-works-1.2.3.vsix': { status: 201, json: {} },
  });
  const data = Buffer.from([9, 8, 7]);
  await api.upload(
    { uploadUrl: 'https://uploads.github.com/repos/acme/public/releases/7/assets{?name,label}' },
    { name: 'agentic-works-1.2.3.vsix', contentType: 'application/octet-stream', data },
  );
  const req = fetch.requests[0];
  assert.ok(req.url.startsWith('https://uploads.github.com/'));
  assert.strictEqual(req.headers['Content-Type'], 'application/octet-stream');
  assert.ok(Buffer.isBuffer(req.body));
  assert.deepStrictEqual([...req.body], [9, 8, 7]);
});

test('download: the file as bytes', async () => {
  const { api, fetch } = make({
    'GET /repos/acme/public/releases/assets/5': { bytes: Buffer.from([1, 2, 3]) },
  });
  const got = await api.download(5);
  assert.ok(Buffer.isBuffer(got));
  assert.deepStrictEqual([...got], [1, 2, 3]);
  assert.strictEqual(fetch.requests[0].headers.Accept, 'application/octet-stream');
});

test('deleteAsset: deletes the file', async () => {
  const { api, fetch } = make({ 'DELETE /repos/acme/public/releases/assets/5': { status: 204 } });
  await api.deleteAsset(5);
  assert.strictEqual(fetch.requests[0].method, 'DELETE');
});

test("botUser: the App's bot as git needs it", async () => {
  const { api } = make({ 'GET /users/publisher%5Bbot%5D': { json: { id: 41 } } });
  assert.deepStrictEqual(await api.botUser('publisher'), {
    name: 'publisher[bot]', email: '41+publisher[bot]@users.noreply.github.com',
  });
});

test('no answer or a 5xx is tried again, three tries 5,000 ms apart; a 4xx is not', async () => {
  const a = make({ 'GET /repos/acme/public/pulls/1': [{ status: 502 }, { json: { merged: true, merge_commit_sha: 'm' } }] });
  assert.deepStrictEqual(await a.api.getPull(1), { merged: true, mergeCommitSha: 'm' });
  assert.strictEqual(a.fetch.requests.length, 2);
  assert.deepStrictEqual(a.sleeps, [5000]);

  const b = make({ 'GET /repos/acme/public/pulls/1': () => { throw new Error('socket closed'); } });
  await assert.rejects(b.api.getPull(1), (e) => e instanceof GitHubError && e.status === null);
  assert.strictEqual(b.fetch.requests.length, 3);
  assert.deepStrictEqual(b.sleeps, [5000, 5000]);

  const c = make({ 'GET /repos/acme/public/pulls/1': { status: 503 } });
  await assert.rejects(c.api.getPull(1), (e) => e instanceof GitHubError && e.status === 503);
  assert.strictEqual(c.fetch.requests.length, 3);

  const d = make({ 'GET /repos/acme/public/pulls/1': { status: 422 } });
  await assert.rejects(d.api.getPull(1), (e) => e instanceof GitHubError && e.status === 422);
  assert.strictEqual(d.fetch.requests.length, 1);
  assert.deepStrictEqual(d.sleeps, []);
});

test('an error names the method, the path and the status, never the token or the query', async () => {
  const { api } = make({ 'GET /repos/acme/public/releases?per_page=100&page=1': { status: 403, json: { message: 'secret words' } } });
  await assert.rejects(api.releases(), (e) => {
    assert.strictEqual(e.message, 'GitHub GET /repos/acme/public/releases failed (403)');
    assert.ok(!e.message.includes(TOKEN));
    assert.ok(!e.message.includes('?per_page'));
    return true;
  });
  const { api: api2 } = make({ 'GET /repos/acme/public/releases?per_page=100&page=1': () => { throw new Error(`x ${TOKEN}`); } });
  await assert.rejects(api2.releases(), (e) => !e.message.includes(TOKEN) && !e.message.includes('?per_page') && e.status === null);
});
