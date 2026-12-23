'use strict';
// Publish's tags and releases, on real local repos (a private clone, a bare public repo, an empty working folder) with
// stand-in APIs that record their calls. Why: docs/notes/910-repo.going-public.md, "Releases and tags".
process.env.GIT_CONFIG_GLOBAL = '/dev/null';
process.env.GIT_CONFIG_NOSYSTEM = '1';
const test = require('node:test');
const assert = require('node:assert');
const { makeRemotes, plainGit } = require('./remotes');
const { makeGit, authEnv } = require('../git');
const { newer, mapPublic, tagPlan, copyRelease, copyTagsAndReleases } = require('../releases');

const PRIVATE_MAIN = 'refs/remotes/private/main';
const reviewPassed = (rm, n) => rm.statuses.set(`${rm.priv.sha(`p${n}`)} Security review`,
  { state: 'success', description: 'nothing found' });
const said = (r) => r.summary.join('\n');

/** The first publish: main's head read in full, then one commit. */
async function firstPublish(rm) {
  rm.statuses.set(`${rm.priv.sha()} Main check`, { state: 'success', description: 'Every file: nothing found' });
  const r = await rm.run({ byHand: true, first: true });
  assert.strictEqual(r.exitCode, 0, said(r));
}

/** A run that also copies tags and releases. */
const runAll = (rm, depsOver = {}) => rm.run({}, { releases: copyTagsAndReleases, ...depsOver });
const publicTags = (rm) => plainGit(rm.pubDir, 'tag', '--list').split('\n').filter(Boolean);
const publicSha = (rm, rev) => plainGit(rm.pubDir, 'rev-parse', `${rev}^{commit}`);
const asset = (id, name, size, state = 'uploaded') => ({ id, name, size, state, contentType: 'text/plain' });
const privateRelease = (tag, assets, over = {}) => ({ id: 1, tag, name: `Name ${tag}`, body: `Notes ${tag}`,
  draft: false, prerelease: false, uploadUrl: 'x', assets, ...over });

test('newer: number by number, a missing number is 0', () => {
  assert.strictEqual(newer('1.1.10', '1.1.9'), true);
  assert.strictEqual(newer('1.1.9', '1.1.10'), false);
  assert.strictEqual(newer('1.1', '1.1.0'), false);
  assert.strictEqual(newer('1.1.0', '1.1'), false);
  assert.strictEqual(newer('1.1.1', '1.1'), true);
});

test('mapPublic: each public commit with the merge it stands for', async () => {
  const rm = makeRemotes();
  await firstPublish(rm);
  const first = rm.priv.sha();
  const m2 = rm.merge(2, 'Change two', { 'f2.txt': 'two\n' });
  const m3 = rm.merge(3, 'Change three', { 'f3.txt': 'three\n' });
  reviewPassed(rm, 2);
  reviewPassed(rm, 3);
  const r = await rm.run();
  assert.strictEqual(r.exitCode, 0, said(r));
  const git = makeGit(rm.workDir);
  const publicHead = publicSha(rm, 'main');
  const mapped = mapPublic(git, { publicHead, privateHead: PRIVATE_MAIN });
  const publicShas = plainGit(rm.pubDir, 'log', '--reverse', '--format=%H', 'main').split('\n');
  assert.deepStrictEqual(mapped, [
    { publicSha: publicShas[0], privateSha: first },
    { publicSha: publicShas[1], privateSha: m2 },
    { publicSha: publicShas[2], privateSha: m3 },
  ]);
});

test('tags made before the first publish: only the newest of each kind, on the first public commit', async () => {
  const rm = makeRemotes();
  for (const t of ['v1.1.2', 'v1.1.9', 'v1.1.10', 'agentic-works-audio-v1.0.0', 'agentic-works-audio-v1.0.1']) {
    rm.priv.git('tag', t);
  }
  await firstPublish(rm);
  const git = makeGit(rm.workDir);
  const publicHead = publicSha(rm, 'main');
  const mapped = mapPublic(git, { publicHead, privateHead: PRIVATE_MAIN });
  const tags = git(['for-each-ref', '--format=%(refname:short) %(objectname)', 'refs/tags']).trim().split('\n')
    .map((l) => ({ name: l.split(' ')[0], sha: l.split(' ')[1] }));
  const plan = tagPlan(git, { tags, mapped, publicTags: new Set(), privateHead: PRIVATE_MAIN });
  assert.deepStrictEqual(plan, {
    copy: [{ name: 'agentic-works-audio-v1.0.1', publicSha: publicHead }, { name: 'v1.1.10', publicSha: publicHead }],
    waiting: [], notOnMain: [] });
});

test('a later tag goes on the public commit of the merge that brought it', async () => {
  const rm = makeRemotes();
  await firstPublish(rm);
  // p3's own commit is tagged, then merged as M3
  rm.priv.branch('p3').write('f3.txt', 'three\n').commit('Work 3');
  rm.priv.git('tag', 'v1.2.0');
  rm.priv.switch('main');
  const m3 = rm.priv.merge('p3', {}, 'Change three (#3)');
  rm.pulls.set(3, { merged: true, mergeCommitSha: m3 });
  reviewPassed(rm, 3);
  // M4 is tagged but not reviewed, so not public
  const m4 = rm.merge(4, 'Change four', { 'f4.txt': 'four\n' });
  rm.priv.git('tag', 'v1.2.1', m4);
  // a branch never merged, and a name of no kind
  rm.priv.branch('side').write('s.txt', 's\n').commit('Side');
  rm.priv.git('tag', 'v1.3.0');
  rm.priv.switch('main');
  rm.priv.git('tag', 'nightly');
  const r = await runAll(rm);
  assert.strictEqual(r.exitCode, 1, said(r));   // Publish stopped at M4, whose review is missing
  const m3Public = plainGit(rm.pubDir, 'log', '--format=%H', 'main').split('\n')[0];
  assert.deepStrictEqual(publicTags(rm), ['v1.2.0']);
  assert.strictEqual(publicSha(rm, 'v1.2.0'), m3Public);
  assert.strictEqual(plainGit(rm.pubDir, 'cat-file', '-t', 'v1.2.0'), 'commit', 'a lightweight tag');
  assert.match(said(r), new RegExp(`Tag v1.2.0 → \`${m3Public.slice(0, 7)}\``));
  assert.match(said(r), /Waiting: v1\.2\.1 \(its merge isn't public yet\)/);
  assert.match(said(r), /Not copied: v1\.3\.0 \(not on main\)/);
  assert.doesNotMatch(said(r), /nightly/);
});

test('a tag the public repo has is left as it is', async () => {
  const rm = makeRemotes();
  rm.priv.git('tag', 'v1.0.0');
  await firstPublish(rm);
  plainGit(rm.pubDir, 'tag', 'v1.0.0', publicSha(rm, 'main'));
  rm.privateReleases.set('v1.0.0', privateRelease('v1.0.0', []));
  const r = await runAll(rm);
  assert.strictEqual(r.exitCode, 0, said(r));
  assert.doesNotMatch(said(r), /Tag v1\.0\.0/);
  assert.ok(!r.gitCalls.some((c) => c.args[0] === 'push' && c.args[2].includes('refs/tags/')));
});

test('a release: a draft, its files put in, then published', async () => {
  const rm = makeRemotes();
  rm.priv.git('tag', 'v1.1.10');
  rm.privateReleases.set('v1.1.10', privateRelease('v1.1.10', [asset(11, 'install.sh', 5), asset(12, 'x.vsix', 4)],
    { prerelease: true }));
  rm.assetData.set(11, Buffer.from('hello'));
  rm.assetData.set(12, Buffer.from('vsix'));
  await firstPublish(rm);
  const r = await runAll(rm);
  assert.strictEqual(r.exitCode, 0, said(r));
  const names = rm.releaseCalls.map((c) => c[0]);
  assert.deepStrictEqual(names, ['releases', 'releaseByTag', 'createRelease', 'download', 'upload', 'download',
    'upload', 'publishRelease']);
  assert.deepStrictEqual(rm.releaseCalls[2][1],
    { tag: 'v1.1.10', name: 'Name v1.1.10', body: 'Notes v1.1.10', prerelease: true });
  assert.deepStrictEqual(rm.releaseCalls.filter((c) => c[0] === 'upload').map((c) => [c[2], c[3]]),
    [['install.sh', 'hello'], ['x.vsix', 'vsix']]);
  assert.match(said(r), /^Release v1\.1\.10: published$/m);
  assert.strictEqual(rm.publicReleases[0].draft, false);
});

test('a draft a failed run left is finished by the next', async () => {
  const rm = makeRemotes();
  rm.priv.git('tag', 'v1.1.10');
  rm.privateReleases.set('v1.1.10', privateRelease('v1.1.10', [asset(11, 'install.sh', 5), asset(12, 'x.vsix', 4)]));
  rm.assetData.set(11, Buffer.from('hello'));
  rm.assetData.set(12, Buffer.from('vsix'));
  rm.publicReleases.push({ ...privateRelease('v1.1.10', []), id: 50, draft: true,
    assets: [asset(61, 'install.sh', 5), asset(62, 'x.vsix', 2, 'starter'), asset(63, 'old.txt', 1)] });
  await firstPublish(rm);
  const r = await runAll(rm);
  assert.strictEqual(r.exitCode, 0, said(r));
  const calls = rm.releaseCalls.filter((c) => !['releases', 'releaseByTag'].includes(c[0]));
  assert.deepStrictEqual(calls, [['deleteAsset', 62], ['deleteAsset', 63], ['download', 12],
    ['upload', 50, 'x.vsix', 'vsix'], ['publishRelease', 50]]);
  assert.match(said(r), /^Release v1\.1\.10: finished, from a draft an earlier run left$/m);
});

test('a published release is never touched', async () => {
  const rm = makeRemotes();
  rm.priv.git('tag', 'v1.1.10');
  rm.privateReleases.set('v1.1.10', privateRelease('v1.1.10', [asset(11, 'install.sh', 5)]));
  rm.publicReleases.push({ ...privateRelease('v1.1.10', []), id: 50, draft: false });
  await firstPublish(rm);
  const r = await runAll(rm);
  assert.strictEqual(r.exitCode, 0, said(r));
  assert.deepStrictEqual(rm.releaseCalls, [['releases']]);
  assert.doesNotMatch(said(r), /Release v1\.1\.10/);
});

test('a tag with no private release adds no line', async () => {
  const rm = makeRemotes();
  rm.priv.git('tag', 'v1.1.10');
  await firstPublish(rm);
  const r = await runAll(rm);
  assert.deepStrictEqual(rm.releaseCalls.map((c) => c[0]), ['releases', 'releaseByTag']);
  assert.doesNotMatch(said(r), /Release/);
});

test("tags go one at a time, with the App's token, never forced", async () => {
  const rm = makeRemotes();
  rm.priv.git('tag', 'v1.1.2');
  rm.priv.git('tag', 'agentic-works-audio-v1.0.0');
  await firstPublish(rm);
  const m2 = rm.merge(2, 'Change two', { 'f2.txt': 'two\n' });
  rm.priv.git('tag', 'v1.1.10', m2);
  rm.priv.git('tag', 'v1.1.9', m2);
  reviewPassed(rm, 2);
  const pushes = [];
  const r = await runAll(rm, { wrapGit: (git) => (args, opts = {}) => {
    if (args[0] === 'push' && args[2].includes('refs/tags/')) pushes.push({ args, env: opts.env });
    return git(args, opts);
  } });
  assert.strictEqual(r.exitCode, 0, said(r));
  assert.deepStrictEqual(pushes.map((p) => p.args[2].split(':refs/tags/')[1]),
    ['agentic-works-audio-v1.0.0', 'v1.1.2', 'v1.1.9', 'v1.1.10']);
  for (const p of pushes) {
    assert.strictEqual(p.args.length, 3);
    assert.ok(!p.args.some((a) => a.includes('force') || a.startsWith('+')));
    assert.deepStrictEqual(p.env, authEnv('public-token-value'));
    assert.ok(!p.args.join(' ').includes('public-token-value'));
  }
});

test('a refused tag push and a failed release call are said without a token, and fail the run', async () => {
  const rm = makeRemotes();
  rm.priv.git('tag', 'v1.1.10');
  await firstPublish(rm);
  rm.privateReleases.set('v1.1.10', privateRelease('v1.1.10', []));
  const { GitHubError } = require('../../security-review/github');
  rm.publicApi.createRelease = async () => { throw new GitHubError('GitHub POST /x failed (422)', 422); };
  const r = await runAll(rm);
  assert.strictEqual(r.exitCode, 1);
  assert.match(said(r), /^Release v1\.1\.10: not finished \(GitHub status 422\)$/m);

  const rm2 = makeRemotes();
  rm2.priv.git('tag', 'v1.1.10');
  await firstPublish(rm2);
  plainGit(rm2.pubDir, 'config', 'receive.denyDeletes', 'true');
  const r2 = await runAll(rm2, { wrapGit: (git) => (args, opts = {}) => {
    if (args[0] === 'push' && args[2].includes('refs/tags/')) {
      return git(['push', args[1], 'refs/heads/nothing:refs/tags/v1.1.10'], opts);
    }
    return git(args, opts);
  } });
  assert.strictEqual(r2.exitCode, 1);
  assert.match(said(r2), /^Tag v1\.1\.10: not copied \(.+\)$/m);
  assert.doesNotMatch(said(r2), /token-value/);
});

test('copyRelease: none when the private repo has no release', async () => {
  const rm = makeRemotes();
  const got = await copyRelease({ tag: 'v9.9.9', privateApi: rm.privateApi, publicApi: rm.publicApi,
    publicReleases: [] });
  assert.strictEqual(got, 'none');
});

test('early tags: when the newest of a kind is already public, none of that kind is copied', async () => {
  const rm = makeRemotes();
  for (const t of ['v1.1.2', 'v1.1.9', 'v1.1.10']) rm.priv.git('tag', t);
  await firstPublish(rm);
  const git = makeGit(rm.workDir);
  const mapped = mapPublic(git, { publicHead: publicSha(rm, 'main'), privateHead: PRIVATE_MAIN });
  const tags = git(['for-each-ref', '--format=%(refname:short) %(objectname)', 'refs/tags']).trim().split('\n')
    .map((l) => ({ name: l.split(' ')[0], sha: l.split(' ')[1] }));
  const plan = tagPlan(git, { tags, mapped, publicTags: new Set(['v1.1.10']), privateHead: PRIVATE_MAIN });
  assert.deepStrictEqual(plan, { copy: [], waiting: [], notOnMain: [] });
});
