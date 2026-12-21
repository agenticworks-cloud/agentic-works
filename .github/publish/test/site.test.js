'use strict';
// Publish's second target, the site repo, on real local repos: after the code target, each passed merge's site/ goes to
// the site repo as one commit, never further than the public code repo has got. Why:
// docs/notes/138-the-site-through-review.md, "The shape".
process.env.GIT_CONFIG_GLOBAL = '/dev/null';
process.env.GIT_CONFIG_NOSYSTEM = '1';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { makeRemotes, plainGit, SITE_FILES } = require('./remotes');
const { authEnv, GitError } = require('../git');
const { envFrom } = require('../publish');

const BOT = 'publisher[bot] <41+publisher[bot]@users.noreply.github.com>';
const reviewPassed = (rm, ...ns) => {
  for (const n of ns) {
    rm.statuses.set(`${rm.priv.sha(`p${n}`)} Security review`, { state: 'success', description: 'nothing found' });
  }
};
const readAll = (rm, sha) => rm.statuses.set(`${sha} Main check`,
  { state: 'success', description: 'Every file: nothing found' });
const publicLog = (rm) => plainGit(rm.pubDir, 'log', '--format=%s', 'main').split('\n').reverse();
const publicTree = (rm) => plainGit(rm.pubDir, 'rev-parse', 'main^{tree}');
const siteLog = (rm) => plainGit(rm.siteDir, 'log', '--format=%s', 'main').split('\n').reverse();
const siteHead = (rm) => plainGit(rm.siteDir, 'rev-parse', 'main');
const siteTree = (rm, rev = 'main') => plainGit(rm.siteDir, 'rev-parse', `${rev}^{tree}`);
const treeOf = (rm, rev) => plainGit(rm.priv.dir, 'rev-parse', `${rev}^{tree}`);
const siteOf = (rm, rev) => plainGit(rm.priv.dir, 'rev-parse', `${rev}:site`);
const said = (r) => r.summary.join('\n');
/** The summary from the site's block on: the code's block says "Published" too. */
const siteSaid = (r) => {
  const text = said(r);
  const at = text.indexOf('The site');
  return at < 0 ? '' : text.slice(at);
};
const page = (n) => ({ 'site/index.html': `<p>Example Works, take ${n}</p>\n` });
const pushesTo = (r, dir) => r.gitCalls.filter((c) => c.args[0] === 'push' && c.args[1] === dir).length;

/** The first publish (which leaves the site alone): main's head read in full, then one commit. */
async function firstPublish(rm) {
  readAll(rm, rm.priv.sha());
  const r = await rm.run({ byHand: true, first: true });
  assert.strictEqual(r.exitCode, 0, said(r));
  return r;
}

/**
 * A git runner that answers the first `times` pushes to the site repo with git's refusal `stderr`. A refused push never
 * reaches the recording runner, so `tries.site` counts every push to the site repo, refused or not.
 */
const refuseSitePush = (rm, stderr, times = 1, tries = { site: 0 }) => {
  let refused = 0;
  return (git) => (args, opts) => {
    if (args[0] === 'push' && args[1] === rm.siteDir) {
      tries.site++;
      if (refused++ < times) throw new GitError('push', 1, stderr);
    }
    return git(args, opts);
  };
};

test("a passed merge that changes site/ makes one site commit: that tree, the PR's title, the App's bot", async () => {
  const rm = makeRemotes({ site: true });
  const first = await firstPublish(rm);
  assert.ok(!said(first).includes('The site'), said(first));
  assert.deepStrictEqual(siteLog(rm), ['The site as it was']);
  const before = siteHead(rm);
  const m2 = rm.merge(2, 'Change site', page(2));
  reviewPassed(rm, 2);
  const r = await rm.run();
  assert.strictEqual(r.exitCode, 0, said(r));
  assert.strictEqual(publicTree(rm), treeOf(rm, m2));
  assert.deepStrictEqual(siteLog(rm), ['The site as it was', 'Change site']);
  assert.strictEqual(siteTree(rm), siteOf(rm, m2));
  assert.strictEqual(plainGit(rm.siteDir, 'log', '-1', '--format=%P', 'main'), before);
  assert.strictEqual(plainGit(rm.siteDir, 'log', '-1', '--format=%an <%ae>', 'main'), BOT);
  assert.strictEqual(plainGit(rm.siteDir, 'log', '-1', '--format=%cn <%ce>', 'main'), BOT);
  assert.strictEqual(plainGit(rm.siteDir, 'log', '-1', '--format=%ad', '--date=raw', 'main'),
    `${plainGit(rm.priv.dir, 'log', '-1', '--format=%ct', m2)} +0000`);
  assert.match(said(r), /^Published 1 commit:$/m);
  assert.match(siteSaid(r), /^The site: Published 1 commit:$/m);
  assert.match(siteSaid(r), /^- #2 → `[0-9a-f]{7}`$/m);
  assert.ok(siteSaid(r).includes(siteHead(rm).slice(0, 7)), said(r));
  const again = await rm.run();
  assert.strictEqual(again.exitCode, 0, said(again));
  assert.match(said(again), /^The site: nothing new\.$/m);
  assert.deepStrictEqual(siteLog(rm), ['The site as it was', 'Change site']);
});

test('a merge that changes only files outside site/ makes no site commit', async () => {
  const rm = makeRemotes({ site: true });
  await firstPublish(rm);
  const before = siteHead(rm);
  rm.merge(2, 'Change two', { 'f2.txt': 'two\n' });
  reviewPassed(rm, 2);
  const r = await rm.run();
  assert.strictEqual(r.exitCode, 0, said(r));
  assert.deepStrictEqual(publicLog(rm), ['First public version', 'Change two']);
  assert.strictEqual(siteHead(rm), before);
  assert.match(said(r), /^The site: nothing new\.$/m);
  assert.strictEqual(pushesTo(r, rm.siteDir), 0);

  // between two that change site/
  rm.merge(3, 'Change three', page(3));
  rm.merge(4, 'Change four', { 'f4.txt': 'four\n' });
  const m5 = rm.merge(5, 'Change five', page(5));
  reviewPassed(rm, 3, 4, 5);
  const more = await rm.run();
  assert.strictEqual(more.exitCode, 0, said(more));
  assert.deepStrictEqual(siteLog(rm), ['The site as it was', 'Change three', 'Change five']);
  assert.strictEqual(siteTree(rm), siteOf(rm, m5));
  assert.match(siteSaid(more), /^The site: Published 2 commits:\n- #3 → `[0-9a-f]{7}`\n- #5 → `[0-9a-f]{7}`$/m);
});

test('the site stops where the code repo stops, across runs', async () => {
  const rm = makeRemotes({ site: true });
  await firstPublish(rm);
  const m2 = rm.merge(2, 'Change two', page(2));
  const m3 = rm.merge(3, 'Change three', page(3));
  const m4 = rm.merge(4, 'Change four', { ...page(4), 'f4.txt': 'four\n' });
  reviewPassed(rm, 2, 4);
  let r = await rm.run();
  assert.strictEqual(r.exitCode, 1);
  assert.deepStrictEqual(publicLog(rm), ['First public version', 'Change two']);
  assert.deepStrictEqual(siteLog(rm), ['The site as it was', 'Change two']);
  assert.strictEqual(siteTree(rm), siteOf(rm, m2));
  assert.match(siteSaid(r), /^- #2 → /m);
  assert.ok(!siteSaid(r).includes('#3') && !siteSaid(r).includes('#4'), said(r));

  r = await rm.run();
  assert.strictEqual(r.exitCode, 1);
  assert.match(said(r), /The review didn't pass on #3/);
  assert.match(said(r), /^The site: nothing new\.$/m);
  assert.strictEqual(siteTree(rm), siteOf(rm, m2));
  assert.deepStrictEqual(siteLog(rm), ['The site as it was', 'Change two']);

  r = await rm.run({ byHand: true, allow: [3] });
  assert.strictEqual(r.exitCode, 0, said(r));
  assert.deepStrictEqual(publicLog(rm), ['First public version', 'Change two', 'Change three', 'Change four']);
  assert.deepStrictEqual(siteLog(rm), ['The site as it was', 'Change two', 'Change three', 'Change four']);
  const [, , s3] = plainGit(rm.siteDir, 'log', '--reverse', '--format=%H', 'main').split('\n');
  assert.strictEqual(siteTree(rm, s3), siteOf(rm, m3));
  assert.strictEqual(siteTree(rm), siteOf(rm, m4));
  assert.match(siteSaid(r), /^The site: Published 2 commits:$/m);
  assert.match(siteSaid(r), /^- #3 → `[0-9a-f]{7}`\n- #4 → `[0-9a-f]{7}`$/m);
});

test("a refused code push stops the site at the code repo's head", async () => {
  const rm = makeRemotes({ site: true });
  await firstPublish(rm);
  const m2 = rm.merge(2, 'Change two', page(2));
  rm.merge(3, 'Change three', page(3));
  reviewPassed(rm, 2, 3);
  let codePushes = 0;
  const r = await rm.run({}, { wrapGit: (git) => (args, opts) => {
    if (args[0] === 'push' && args[1] === rm.pubDir && codePushes++ === 1) {
      throw new GitError('push', 1, 'remote: error: GH013: Repository rule violations found for refs/heads/main.\n');
    }
    return git(args, opts);
  } });
  assert.strictEqual(r.exitCode, 1);
  assert.deepStrictEqual(publicLog(rm), ['First public version', 'Change two']);
  assert.deepStrictEqual(siteLog(rm), ['The site as it was', 'Change two']);
  assert.strictEqual(siteTree(rm), siteOf(rm, m2));
  assert.match(said(r), /^Stopped at #3 .*the public repo's rules refused it/m);
});

test('a refused site push stops only the site; the next run catches up', async () => {
  const rm = makeRemotes({ site: true });
  await firstPublish(rm);
  const m2 = rm.merge(2, 'Change two', page(2));
  reviewPassed(rm, 2);
  const before = siteHead(rm);
  const refusal = 'remote: error: GH013: Repository rule violations found for refs/heads/main.\n';
  let r = await rm.run({}, { wrapGit: refuseSitePush(rm, refusal) });
  assert.strictEqual(r.exitCode, 1);
  assert.strictEqual(publicTree(rm), treeOf(rm, m2));
  assert.match(said(r), /^Published 1 commit:$/m);
  assert.strictEqual(siteHead(rm), before);
  assert.match(said(r), /The site stopped at #2.*rules/);
  assert.ok(said(r).includes(`The site stopped at #2 (\`${m2.slice(0, 7)}\`): the site repo's rules refused it`),
    said(r));
  assert.ok(!said(r).includes("the public repo's rules"), said(r));

  r = await rm.run();
  assert.strictEqual(r.exitCode, 0, said(r));
  assert.match(said(r), /^Nothing new\.$/m);
  assert.match(siteSaid(r), /^The site: Published 1 commit:$/m);
  assert.deepStrictEqual(siteLog(rm), ['The site as it was', 'Change two']);
  assert.strictEqual(siteTree(rm), siteOf(rm, m2));
});

test('the code stops and a site push is refused in the same run: each keeps its own stop', async () => {
  const rm = makeRemotes({ site: true });
  await firstPublish(rm);
  const m2 = rm.merge(2, 'Change two', page(2));
  rm.merge(3, 'Change three', { 'f3.txt': 'three\n' });
  reviewPassed(rm, 2);
  const refusal = 'remote: error: GH013: Repository rule violations found for refs/heads/main.\n';
  const r = await rm.run({}, { wrapGit: refuseSitePush(rm, refusal) });
  assert.strictEqual(r.exitCode, 1);
  assert.deepStrictEqual(publicLog(rm), ['First public version', 'Change two']);
  assert.deepStrictEqual(siteLog(rm), ['The site as it was']);
  // the refusal is the site's stop, not the run's, which would lose the code's stop: the exit code is 1 either way
  assert.match(said(r), /^Published 1 commit:\n- #2 → `[0-9a-f]{7}`\n\nThe review didn't pass on #3 /m,
    `the code's own stop should follow its commits, not the site's:\n\n${said(r)}`);
  assert.ok(said(r).includes(`The site: nothing new.\n\nThe site stopped at #2 (\`${m2.slice(0, 7)}\`): the site `
    + "repo's rules refused it"), `the site's stop should be in the site's block:\n\n${said(r)}`);
});

test("a refused site token names the site repo", async () => {
  const rm = makeRemotes({ site: true });
  await firstPublish(rm);
  rm.merge(2, 'Change two', page(2));
  reviewPassed(rm, 2);
  const r = await rm.run({}, { wrapGit: refuseSitePush(rm, 'remote: Permission to a/b denied to c.\n') });
  assert.strictEqual(r.exitCode, 1);
  assert.ok(said(r).includes("the App's token was refused: check its key, and that it is installed on the site repo."),
    said(r));
});

test('a push that finds the site moved starts the site over once, not the code', async () => {
  const rm = makeRemotes({ site: true });
  await firstPublish(rm);
  const m2 = rm.merge(2, 'Change two', page(2));
  reviewPassed(rm, 2);
  const behind = ' ! [rejected]        abc -> main (fetch first)\n';
  let tries = { site: 0 };
  let r = await rm.run({}, { wrapGit: refuseSitePush(rm, behind, 1, tries) });
  assert.strictEqual(r.exitCode, 0, said(r));
  assert.strictEqual(pushesTo(r, rm.pubDir), 1);
  assert.strictEqual(tries.site, 2);
  assert.strictEqual(r.gitCalls.filter((c) => c.args[0] === 'fetch' && c.args[1] === rm.priv.dir).length, 1);
  assert.deepStrictEqual(publicLog(rm), ['First public version', 'Change two']);
  assert.deepStrictEqual(siteLog(rm), ['The site as it was', 'Change two']);
  assert.strictEqual(siteTree(rm), siteOf(rm, m2));
  assert.match(siteSaid(r), /^The site: Published 1 commit:$/m);

  const twice = makeRemotes({ site: true });
  await firstPublish(twice);
  twice.merge(2, 'Change two', page(2));
  reviewPassed(twice, 2);
  tries = { site: 0 };
  r = await twice.run({}, { wrapGit: refuseSitePush(twice, behind, Infinity, tries) });
  assert.strictEqual(r.exitCode, 1);
  assert.strictEqual(pushesTo(r, twice.pubDir), 1);
  assert.strictEqual(tries.site, 2);
  assert.deepStrictEqual(publicLog(twice), ['First public version', 'Change two']);
  assert.deepStrictEqual(siteLog(twice), ['The site as it was']);
  assert.ok(said(r).includes('The site stopped: another run pushed to the site repo at the same time, twice: run '
    + 'Publish again.'), said(r));
});

test('the code and the site each start over once in the same run: each has its own count', async () => {
  const rm = makeRemotes({ site: true });
  await firstPublish(rm);
  const m2 = rm.merge(2, 'Change two', page(2));
  reviewPassed(rm, 2);
  const behind = ' ! [rejected]        abc -> main (fetch first)\n';
  const tries = { site: 0 };
  const site = refuseSitePush(rm, behind, 1, tries);
  let codeTries = 0;
  const r = await rm.run({}, { wrapGit: (git) => site((args, opts) => {
    if (args[0] === 'push' && args[1] === rm.pubDir && codeTries++ === 0) throw new GitError('push', 1, behind);
    return git(args, opts);
  }) });
  assert.strictEqual(r.exitCode, 0, said(r));
  assert.strictEqual(codeTries, 2);
  assert.strictEqual(tries.site, 2);
  assert.deepStrictEqual(publicLog(rm), ['First public version', 'Change two']);
  assert.deepStrictEqual(siteLog(rm), ['The site as it was', 'Change two']);
  assert.strictEqual(siteTree(rm), siteOf(rm, m2));
  assert.ok(!said(r).includes('twice'), said(r));
});

/**
 * Plays a second run that finished while this one was between its code and its site: main gets `files` as PR `n`,
 * and that merge's files and site/ reach the public and site repos as one commit each, made as a person.
 */
function otherRunGotFurther(rm, n, files) {
  const sha = rm.merge(n, `Change ${n}`, files);
  const g = (...args) => plainGit(rm.priv.dir, ...args);
  g('fetch', '-q', rm.pubDir, '+main:refs/other/public');
  g('fetch', '-q', rm.siteDir, '+main:refs/other/site');
  const code = g('commit-tree', `${sha}^{tree}`, '-p', 'refs/other/public', '-m', `Change ${n}`);
  g('push', '-q', rm.pubDir, `${code}:main`);
  g('push', '-q', rm.siteDir, `${g('commit-tree', `${sha}:site`, '-p', 'refs/other/site', '-m', `Change ${n}`)}:main`);
  return sha;
}

test('a site another run took past this run\'s end: nothing pushed, no stop, exit 0', async () => {
  const rm = makeRemotes({ site: true });
  await firstPublish(rm);
  const m2 = rm.merge(2, 'Change two', page(2));
  reviewPassed(rm, 2);
  let m3 = null;
  const r = await rm.run({}, { wrapGit: (git) => (args, opts) => {
    // the other run goes between this run's code push and its look at the site
    if (!m3 && args[0] === 'ls-remote' && args[2] === rm.siteDir) {
      m3 = otherRunGotFurther(rm, 3, page(3));
      rm.merge(4, 'Change four', page(4));   // and main has moved on, so the site's place isn't main's head
    }
    return git(args, opts);
  } });
  assert.ok(m3);
  assert.strictEqual(r.exitCode, 0, said(r));
  assert.match(said(r), /^Published 1 commit:\n- #2 → /m);
  assert.notStrictEqual(publicTree(rm), treeOf(rm, m2));
  assert.strictEqual(siteTree(rm), siteOf(rm, m3));
  assert.deepStrictEqual(siteLog(rm), ['The site as it was', 'Change 3']);
  assert.strictEqual(pushesTo(r, rm.siteDir), 0);
  assert.match(siteSaid(r), /^The site: another run got further; nothing to do\.$/m);
  assert.ok(!said(r).includes('match no commit'), said(r));
});

test("a non-merge commit that changed site/, skipped by the code's place, stops a lagging site", async () => {
  const rm = makeRemotes({ site: true });
  await firstPublish(rm);
  rm.merge(2, 'Change two', page(2));
  reviewPassed(rm, 2);
  const refusal = 'remote: error: GH013: Repository rule violations found for refs/heads/main.\n';
  let r = await rm.run({}, { wrapGit: refuseSitePush(rm, refusal) });
  assert.strictEqual(r.exitCode, 1);
  assert.deepStrictEqual(siteLog(rm), ['The site as it was']);
  // pushed to main by hand, then put back by a PR: the code's newest match is that PR's merge, past both
  rm.priv.write('site/index.html', '<p>By hand</p>\n');
  const odd = rm.priv.commit('By hand');
  rm.merge(3, 'Put back', page(2));
  reviewPassed(rm, 3);
  r = await rm.run();
  assert.strictEqual(r.exitCode, 1);
  assert.match(said(r), /^Nothing new\.$/m);
  assert.ok(said(r).includes(`The site stopped at \`${odd.slice(0, 7)}\`: it isn't a PR's merge.`), said(r));
  assert.strictEqual(pushesTo(r, rm.siteDir), 0);
  assert.deepStrictEqual(siteLog(rm), ['The site as it was']);
});

test('main without site/: the site target is skipped, exit 0; once site/ is merged, the site follows', async () => {
  const rm = makeRemotes({ site: true, siteInMain: false });
  await firstPublish(rm);
  const before = siteHead(rm);
  rm.merge(2, 'Change two', { 'f2.txt': 'two\n' });
  reviewPassed(rm, 2);
  let r = await rm.run();
  assert.strictEqual(r.exitCode, 0, said(r));
  assert.match(said(r), /^The site: no site\/ in main yet\.$/m);
  assert.strictEqual(siteHead(rm), before);
  assert.strictEqual(r.gitCalls.filter((c) => c.args.includes(rm.siteDir)).length, 0);

  // the switch-over: main gets the files the site repo holds, then a change to them
  const files = Object.fromEntries(Object.entries(SITE_FILES).map(([f, text]) => [`site/${f}`, text]));
  rm.merge(3, 'Site files', files);
  reviewPassed(rm, 3);
  r = await rm.run();
  assert.strictEqual(r.exitCode, 0, said(r));
  assert.match(said(r), /^The site: nothing new\.$/m);
  assert.strictEqual(siteHead(rm), before);
  const m4 = rm.merge(4, 'Change four', page(4));
  reviewPassed(rm, 4);
  r = await rm.run();
  assert.strictEqual(r.exitCode, 0, said(r));
  assert.deepStrictEqual(siteLog(rm), ['The site as it was', 'Change four']);
  assert.strictEqual(siteTree(rm), siteOf(rm, m4));
});

test("a site head that matches no commit of main stops the site and pushes nothing", async () => {
  const rm = makeRemotes({ site: true });
  await firstPublish(rm);
  const empty = plainGit(rm.siteDir, 'hash-object', '-t', 'tree', '/dev/null');
  const odd = plainGit(rm.siteDir, 'commit-tree', empty, '-p', 'main', '-m', 'By hand');
  plainGit(rm.siteDir, 'update-ref', 'refs/heads/main', odd);
  const m2 = rm.merge(2, 'Change two', page(2));
  reviewPassed(rm, 2);
  const r = await rm.run();
  assert.strictEqual(r.exitCode, 1);
  assert.strictEqual(publicTree(rm), treeOf(rm, m2));
  assert.match(said(r), /The site's files match no commit of main/);
  assert.strictEqual(siteHead(rm), odd);
  assert.strictEqual(pushesTo(r, rm.siteDir), 0);
});

test('an empty site repo stops the site and pushes nothing', async () => {
  const rm = makeRemotes({ site: true });
  await firstPublish(rm);
  plainGit(rm.siteDir, 'update-ref', '-d', 'refs/heads/main');
  rm.merge(2, 'Change two', page(2));
  reviewPassed(rm, 2);
  const r = await rm.run();
  assert.strictEqual(r.exitCode, 1);
  assert.ok(said(r).includes('The site repo is empty: nothing goes out.'), said(r));
  assert.strictEqual(pushesTo(r, rm.siteDir), 0);
  assert.deepStrictEqual(publicLog(rm), ['First public version', 'Change two']);
});

test('as-one-commit: the site gets one "Update" commit when site/ changed', async () => {
  const rm = makeRemotes({ site: true });
  await firstPublish(rm);
  rm.merge(2, 'Change two', page(2));
  rm.merge(3, 'Change three', { 'f3.txt': 'three\n' });
  const m4 = rm.merge(4, 'Change four', page(4));
  rm.merge(5, 'Change five', { 'f5.txt': 'five\n' });
  reviewPassed(rm, 2, 3, 4, 5);
  let r = await rm.run({ byHand: true, asOneCommit: true });
  assert.strictEqual(r.exitCode, 0, said(r));
  assert.deepStrictEqual(publicLog(rm), ['First public version', 'Update']);
  assert.deepStrictEqual(siteLog(rm), ['The site as it was', 'Update']);
  assert.strictEqual(siteTree(rm), siteOf(rm, m4));
  assert.match(siteSaid(r), /^The site: Published 1 commit:\n- Update, with #2, #4 → `[0-9a-f]{7}`$/m);

  // site/ unchanged: no site commit
  rm.merge(6, 'Change six', { 'f6.txt': 'six\n' });
  reviewPassed(rm, 6);
  r = await rm.run({ byHand: true, asOneCommit: true });
  assert.strictEqual(r.exitCode, 0, said(r));
  assert.deepStrictEqual(publicLog(rm), ['First public version', 'Update', 'Update']);
  assert.deepStrictEqual(siteLog(rm), ['The site as it was', 'Update']);
  assert.match(said(r), /^The site: nothing new\.$/m);
});

test('the site token reaches git only in the calls to the site repo', async () => {
  const rm = makeRemotes({ site: true });
  await firstPublish(rm);
  rm.merge(2, 'Change two', page(2));
  rm.merge(3, 'Change three', page(3));
  reviewPassed(rm, 2, 3);
  // the site repo itself refuses the first run's push, so the refused call is recorded too
  const hook = path.join(rm.siteDir, 'hooks', 'pre-receive');
  fs.writeFileSync(hook, '#!/bin/sh\necho "remote: error: GH013: Repository rule violations found" >&2\nexit 1\n',
    { mode: 0o755 });
  const runs = [await rm.run()];
  assert.strictEqual(runs[0].exitCode, 1);
  assert.match(said(runs[0]), /The site stopped at #2.*rules/);
  fs.rmSync(hook);
  runs.push(await rm.run());
  assert.strictEqual(runs[1].exitCode, 0, said(runs[1]));
  assert.deepStrictEqual(siteLog(rm), ['The site as it was', 'Change two', 'Change three']);
  const header = authEnv('site-token-value').GIT_CONFIG_VALUE_0;
  const secrets = ['site-token-value', Buffer.from('x-access-token:site-token-value').toString('base64')];
  for (const r of runs) {
    const toSite = r.gitCalls.filter((c) => c.args.includes(rm.siteDir));
    assert.deepStrictEqual([...new Set(toSite.map((c) => c.args[0]))].sort(), ['fetch', 'ls-remote', 'push']);
    for (const c of r.gitCalls) {
      assert.strictEqual(c.env.GIT_CONFIG_VALUE_0 === header, c.args.includes(rm.siteDir), c.args.join(' '));
    }
    for (const secret of secrets) {
      assert.ok(!r.log.join('\n').includes(secret));
      assert.ok(!said(r).includes(secret));
      for (const c of r.gitCalls) assert.ok(!c.args.join(' ').includes(secret), c.args[0]);
    }
    for (const push of r.gitCalls.filter((c) => c.args[0] === 'push')) {
      assert.ok(!push.args.includes('--force') && !push.args.some((a) => a.startsWith('+')));
      assert.match(push.args[2], /^[0-9a-f]{40}:refs\/heads\/main$/);
    }
  }
});

test('merges without site/ are passed over between the place and the end', async () => {
  const rm = makeRemotes({ site: true });
  await firstPublish(rm);
  rm.merge(2, 'Site away', { 'site/index.html': null });
  rm.merge(3, 'Change three', { 'f3.txt': 'three\n' });
  const m4 = rm.merge(4, 'Site back', page(4));
  reviewPassed(rm, 2, 3, 4);
  const r = await rm.run();
  assert.strictEqual(r.exitCode, 0, said(r));
  assert.deepStrictEqual(publicLog(rm), ['First public version', 'Site away', 'Change three', 'Site back']);
  assert.deepStrictEqual(siteLog(rm), ['The site as it was', 'Site back']);
  assert.strictEqual(siteTree(rm), siteOf(rm, m4));
  assert.match(siteSaid(r), /^The site: Published 1 commit:\n- #4 → `[0-9a-f]{7}`$/m);
});

test('envFrom: the site repo and its token, only when SITE_REPO is set', () => {
  const base = { GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'acme/priv', PUBLIC_REPO: 'acme/pub' };
  const e = envFrom({ ...base, SITE_REPO: 'acme/acme.github.io', SITE_TOKEN: 'c' });
  assert.strictEqual(e.siteUrl, 'https://github.com/acme/acme.github.io.git');
  assert.strictEqual(e.siteToken, 'c');
  const none = envFrom({ ...base, SITE_TOKEN: 'c' });
  assert.ok(!none.siteUrl);
});
