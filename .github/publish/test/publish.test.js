'use strict';
// Publish's run, on real local repos: a private clone, a bare public repo and an empty working folder; the APIs are
// stand-ins that answer from what each test sets. Why: docs/notes/910-repo.going-public.md, "Publishing".
process.env.GIT_CONFIG_GLOBAL = '/dev/null';
process.env.GIT_CONFIG_NOSYSTEM = '1';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { makeRemotes, plainGit } = require('./remotes');
const { authEnv } = require('../git');
const { whyRefused, parseAllow, envFrom } = require('../publish');

const BOT = 'publisher[bot] <41+publisher[bot]@users.noreply.github.com>';
const reviewPassed = (rm, n) => rm.statuses.set(`${rm.priv.sha(`p${n}`)} Security review`,
  { state: 'success', description: 'nothing found' });
const readAll = (rm, sha, state = 'success', description = 'Every file: nothing found') =>
  rm.statuses.set(`${sha} Main check`, { state, description });
const publicLog = (rm) => plainGit(rm.pubDir, 'log', '--format=%s', 'main').split('\n').reverse();
const publicTree = (rm, rev = 'main') => plainGit(rm.pubDir, 'rev-parse', `${rev}^{tree}`);
const treeOf = (rm, rev) => plainGit(rm.priv.dir, 'rev-parse', `${rev}^{tree}`);
const said = (r) => r.summary.join('\n');

/** The first publish: main's head read in full, then one commit. */
async function firstPublish(rm) {
  readAll(rm, rm.priv.sha());
  const r = await rm.run({ byHand: true, first: true });
  assert.strictEqual(r.exitCode, 0, said(r));
  return r;
}

test("merges whose review passed: a public commit each, its title, the App's bot, the merge's date", async () => {
  const rm = makeRemotes();
  await firstPublish(rm);
  const m2 = rm.merge(2, 'Change two', { 'f2.txt': 'two\n' });
  const m3 = rm.merge(3, 'Change three', { 'f3.txt': 'three\n' });
  reviewPassed(rm, 2);
  reviewPassed(rm, 3);
  const r = await rm.run();
  assert.strictEqual(r.exitCode, 0, said(r));
  assert.deepStrictEqual(publicLog(rm), ['First public version', 'Change two', 'Change three']);
  const [, c2, c3] = plainGit(rm.pubDir, 'log', '--reverse', '--format=%H', 'main').split('\n');
  assert.strictEqual(publicTree(rm, c2), treeOf(rm, m2));
  assert.strictEqual(publicTree(rm, c3), treeOf(rm, m3));
  for (const [c, m] of [[c2, m2], [c3, m3]]) {
    assert.strictEqual(plainGit(rm.pubDir, 'log', '-1', '--format=%an <%ae>', c), BOT);
    assert.strictEqual(plainGit(rm.pubDir, 'log', '-1', '--format=%cn <%ce>', c), BOT);
    assert.strictEqual(plainGit(rm.pubDir, 'log', '-1', '--format=%ad', '--date=raw', c),
      `${plainGit(rm.priv.dir, 'log', '-1', '--format=%ct', m)} +0000`);
  }
  assert.strictEqual(plainGit(rm.pubDir, 'log', '-1', '--format=%P', c3), c2);
  assert.match(said(r), /Published 2 commits:/);
  assert.match(said(r), /^- #2 → `[0-9a-f]{7}`$/m);
  assert.match(said(r), /^- #3 → `[0-9a-f]{7}`$/m);
  assert.ok(said(r).includes(c3.slice(0, 7)));
  const again = await rm.run();
  assert.strictEqual(again.exitCode, 0);
  assert.match(said(again), /Nothing new\./);
});

test('a merge that changes no file makes no commit', async () => {
  const rm = makeRemotes();
  await firstPublish(rm);
  rm.merge(2, 'Nothing changes', {});
  reviewPassed(rm, 2);
  const r = await rm.run();
  assert.strictEqual(r.exitCode, 0, said(r));
  assert.deepStrictEqual(publicLog(rm), ['First public version']);
  assert.match(said(r), /Nothing new\./);
});

test("a merge whose review didn't pass stops the run there; those before it are out", async () => {
  const rm = makeRemotes();
  await firstPublish(rm);
  rm.merge(2, 'Change two', { 'f2.txt': 'two\n' });
  const m3 = rm.merge(3, 'Change three', { 'f3.txt': 'three\n' });
  const m4 = rm.merge(4, 'Change four', { 'f4.txt': 'four\n' });
  reviewPassed(rm, 2);
  reviewPassed(rm, 4);
  const r = await rm.run();
  assert.strictEqual(r.exitCode, 1);
  assert.deepStrictEqual(publicLog(rm), ['First public version', 'Change two']);
  assert.ok(said(r).includes(`The review didn't pass on #3 (\`${m3.slice(0, 7)}\`). Run Check main (Actions, Security `
    + 'review, Run workflow, on main), which reads it; or, once you have read it, run Publish by hand with 3 in '
    + 'allow.'),
  said(r));
  assert.ok(!said(r).includes(m4.slice(0, 7)));
  const again = await rm.run();
  assert.strictEqual(again.exitCode, 1);
  assert.match(said(again), /#3/);
  assert.match(said(again), /Nothing new\./);
  assert.deepStrictEqual(publicLog(rm), ['First public version', 'Change two']);
});

test('Main check on the merge, or its PR in allow, lets it out', async () => {
  const rm = makeRemotes();
  await firstPublish(rm);
  const m2 = rm.merge(2, 'Change two', { 'f2.txt': 'two\n' });
  rm.merge(3, 'Change three', { 'f3.txt': 'three\n' });
  rm.statuses.set(`${m2} Main check`, { state: 'success', description: 'This merge: nothing found' });
  let r = await rm.run();
  assert.strictEqual(r.exitCode, 1);
  assert.deepStrictEqual(publicLog(rm), ['First public version', 'Change two']);
  r = await rm.run({ byHand: true, allow: [3] });
  assert.strictEqual(r.exitCode, 0, said(r));
  assert.deepStrictEqual(publicLog(rm), ['First public version', 'Change two', 'Change three']);
});

test("a first-parent commit that isn't a PR's merge stops the run", async () => {
  const rm = makeRemotes();
  await firstPublish(rm);
  rm.merge(2, 'Change two', { 'f2.txt': 'two\n' });
  reviewPassed(rm, 2);
  rm.priv.write('straight.txt', 'x\n');
  const straight = rm.priv.commit('Straight on main (#9)');
  rm.merge(3, 'Change three', { 'f3.txt': 'three\n' });
  reviewPassed(rm, 3);
  let r = await rm.run();
  assert.strictEqual(r.exitCode, 1);
  assert.ok(said(r).includes(`\`${straight.slice(0, 7)}\` isn't a PR's merge: main's rules were changed.`), said(r));
  assert.deepStrictEqual(publicLog(rm), ['First public version', 'Change two']);

  const other = makeRemotes();
  await firstPublish(other);
  const m2 = other.merge(2, 'Change two', { 'f2.txt': 'two\n' });
  reviewPassed(other, 2);
  other.pulls.set(2, { merged: true, mergeCommitSha: 'f'.repeat(40) });
  r = await other.run();
  assert.strictEqual(r.exitCode, 1);
  assert.ok(said(r).includes(`\`${m2.slice(0, 7)}\` isn't a PR's merge`), said(r));
  other.pulls.set(2, { merged: false, mergeCommitSha: m2 });
  r = await other.run();
  assert.strictEqual(r.exitCode, 1);
  assert.deepStrictEqual(publicLog(other), ['First public version']);
});

test('the empty public repo: an automatic run does nothing; by hand, first is needed', async () => {
  const rm = makeRemotes();
  const words = 'The public repo is empty. Its first publish is by hand: Actions, Publish, Run workflow, with first.';
  let r = await rm.run();
  assert.strictEqual(r.exitCode, 0);
  assert.ok(said(r).includes(words), said(r));
  r = await rm.run({ byHand: true });
  assert.strictEqual(r.exitCode, 1);
  assert.ok(said(r).includes(words), said(r));
  assert.strictEqual(plainGit(rm.pubDir, 'for-each-ref'), '');
});

test('first: the newest commit Check main read in full, the merges after it passing, one commit', async () => {
  const rm = makeRemotes();
  const c0 = rm.priv.sha();
  readAll(rm, c0);
  rm.merge(2, 'Change two', { 'f2.txt': 'two\n' });
  const m3 = rm.merge(3, 'Change three', { 'f3.txt': 'three\n' });
  rm.statuses.set(`${m3} Main check`, { state: 'success', description: 'This merge: nothing found' });
  reviewPassed(rm, 2);
  reviewPassed(rm, 3);
  const r = await rm.run({ byHand: true, first: true });
  assert.strictEqual(r.exitCode, 0, said(r));
  assert.deepStrictEqual(publicLog(rm), ['First public version']);
  assert.strictEqual(plainGit(rm.pubDir, 'log', '-1', '--format=%P', 'main'), '');
  assert.strictEqual(publicTree(rm), treeOf(rm, 'main'));
  assert.strictEqual(plainGit(rm.pubDir, 'log', '-1', '--format=%ad', '--date=raw', 'main'),
    `${plainGit(rm.priv.dir, 'log', '-1', '--format=%ct', m3)} +0000`);
  assert.match(said(r), /^- First public version → `[0-9a-f]{7}`$/m);

  // no commit read in full
  const none = makeRemotes();
  none.merge(2, 'Change two', { 'f2.txt': 'two\n' });
  let n = await none.run({ byHand: true, first: true });
  assert.strictEqual(n.exitCode, 1);
  assert.ok(said(n).includes("Check main hasn't read every file of a recent commit of main: run it first (Actions, "
    + 'Security review, Run workflow, on main).'), said(n));
  assert.strictEqual(plainGit(none.pubDir, 'for-each-ref'), '');

  // a merge after the commit read that didn't pass
  const stuck = makeRemotes();
  readAll(stuck, stuck.priv.sha());
  const s2 = stuck.merge(2, 'Change two', { 'f2.txt': 'two\n' });
  n = await stuck.run({ byHand: true, first: true });
  assert.strictEqual(n.exitCode, 1);
  assert.match(said(n), new RegExp(`The review didn't pass on #2 \\(\`${s2.slice(0, 7)}\``));
  assert.strictEqual(plainGit(stuck.pubDir, 'for-each-ref'), '');

  // findings
  const found = makeRemotes();
  const f0 = found.priv.sha();
  readAll(found, f0, 'failure', 'Every file: 2 findings');
  n = await found.run({ byHand: true, first: true });
  assert.strictEqual(n.exitCode, 1);
  assert.ok(said(n).includes(`Check main found something in \`${f0.slice(0, 7)}\`: deal with each finding, then run `
    + 'first with checked.'), said(n));
  assert.strictEqual(plainGit(found.pubDir, 'for-each-ref'), '');
  n = await found.run({ byHand: true, first: true, checked: true });
  assert.strictEqual(n.exitCode, 0, said(n));
  assert.deepStrictEqual(publicLog(found), ['First public version']);

  // first into a repo that isn't empty
  n = await found.run({ byHand: true, first: true });
  assert.strictEqual(n.exitCode, 1);
  assert.ok(said(n).includes("The public repo isn't empty; first is for the first publish."), said(n));
});

test("the public head's files match no commit of main: nothing goes out", async () => {
  const rm = makeRemotes();
  await firstPublish(rm);
  rm.merge(2, 'Change two', { 'f2.txt': 'two\n' });
  reviewPassed(rm, 2);
  plainGit(rm.pubDir, 'fetch', '-q', rm.priv.dir, 'main');
  const empty = plainGit(rm.pubDir, 'hash-object', '-t', 'tree', '/dev/null');
  const odd = plainGit(rm.pubDir, 'commit-tree', empty, '-p', 'main', '-m', 'By hand');
  plainGit(rm.pubDir, 'update-ref', 'refs/heads/main', odd);
  const r = await rm.run();
  assert.strictEqual(r.exitCode, 1);
  assert.ok(said(r).includes("The public head's files match no commit of main: its rules were got round, or its "
    + 'history rewritten without a commit of main\'s files at its head. Nothing goes out.'), said(r));
  assert.strictEqual(plainGit(rm.pubDir, 'rev-parse', 'main'), odd);
});

test("as-one-commit: main's files as one commit, 'Update', each merge in it passing", async () => {
  const rm = makeRemotes();
  await firstPublish(rm);
  rm.merge(12, 'Change twelve', { 'f12.txt': 'a\n' });
  const m15 = rm.merge(15, 'Change fifteen', { 'f15.txt': 'b\n' });
  reviewPassed(rm, 12);
  let r = await rm.run({ byHand: true, asOneCommit: true });
  assert.strictEqual(r.exitCode, 1);
  assert.match(said(r), /#15/);
  assert.deepStrictEqual(publicLog(rm), ['First public version']);
  r = await rm.run({ byHand: true, asOneCommit: true, allow: [15] });
  assert.strictEqual(r.exitCode, 0, said(r));
  assert.deepStrictEqual(publicLog(rm), ['First public version', 'Update']);
  assert.strictEqual(publicTree(rm), treeOf(rm, 'main'));
  assert.strictEqual(plainGit(rm.pubDir, 'log', '-1', '--format=%ad', '--date=raw', 'main'),
    `${plainGit(rm.priv.dir, 'log', '-1', '--format=%ct', m15)} +0000`);
  assert.match(said(r), /^- Update, with #12, #15 → `[0-9a-f]{7}`$/m);
});

/** Lands on the public main, from another clone, a commit with the tree of `rev` of the private main. */
function landOther(rm, rev) {
  plainGit(rm.pubDir, 'fetch', '-q', rm.priv.dir, 'main');
  const sha = plainGit(rm.pubDir, 'commit-tree', `${rev}^{tree}`, '-p', 'main', '-m', 'From another run');
  plainGit(rm.pubDir, 'update-ref', 'refs/heads/main', sha);
}

test('two runs at once: a push refused as behind starts the run over, once', async () => {
  const rm = makeRemotes();
  await firstPublish(rm);
  const m2 = rm.merge(2, 'Change two', { 'f2.txt': 'two\n' });
  rm.merge(3, 'Change three', { 'f3.txt': 'three\n' });
  reviewPassed(rm, 2);
  reviewPassed(rm, 3);
  let landed = 0;
  let r = await rm.run({}, { wrapGit: (git) => (args, opts) => {
    if (args[0] === 'push' && landed++ === 0) landOther(rm, m2);
    return git(args, opts);
  } });
  assert.strictEqual(r.exitCode, 0, said(r));
  assert.deepStrictEqual(publicLog(rm), ['First public version', 'From another run', 'Change three']);
  assert.match(said(r), /Published 1 commit:/);

  const twice = makeRemotes();
  await firstPublish(twice);
  const t2 = twice.merge(2, 'Change two', { 'f2.txt': 'two\n' });
  twice.merge(3, 'Change three', { 'f3.txt': 'three\n' });
  reviewPassed(twice, 2);
  reviewPassed(twice, 3);
  r = await twice.run({}, { wrapGit: (git) => (args, opts) => {
    if (args[0] === 'push') landOther(twice, t2);
    return git(args, opts);
  } });
  assert.strictEqual(r.exitCode, 1);
  assert.ok(said(r).includes('Another run pushed at the same time, twice: run Publish again.'), said(r));
  assert.ok(!publicLog(twice).includes('Change three'));
});

test('push protection: the PR, the file and the line, never the key; later runs stop there', async () => {
  const rm = makeRemotes();
  await firstPublish(rm);
  rm.merge(2, 'Change two', { 'f2.txt': 'two\n' });
  const m3 = rm.merge(3, 'Change three', { 'a.txt': 'RAW-SECRET-VALUE\n' });
  reviewPassed(rm, 2);
  reviewPassed(rm, 3);
  const hook = path.join(rm.pubDir, 'hooks', 'pre-receive');
  fs.writeFileSync(hook, `#!/bin/sh
while read old new ref; do
  if git cat-file -p "$new:a.txt" 2>/dev/null | grep -q RAW-SECRET; then
    echo "remote: error: GH013: Repository rule violations found for refs/heads/main." >&2
    echo "remote: - GITHUB PUSH PROTECTION" >&2
    echo "remote:   path: a.txt:4" >&2
    echo "remote:   value: RAW-SECRET-VALUE" >&2
    exit 1
  fi
done
`, { mode: 0o755 });
  for (let i = 0; i < 2; i++) {
    const r = await rm.run();
    assert.strictEqual(r.exitCode, 1);
    assert.ok(said(r).includes(`#3`) && said(r).includes(m3.slice(0, 7)), said(r));
    assert.ok(said(r).includes('push protection found what looks like a key at `a.txt:4`. If it is a key, change it; '
      + 'then remove it through a PR, and run Publish by hand with as-one-commit.'), said(r));
    assert.ok(!(said(r) + r.log.join('\n')).includes('RAW-SECRET'));
    assert.deepStrictEqual(publicLog(rm), ['First public version', 'Change two']);
  }
});

test("the tokens never reach a log, the summary or git's arguments", async () => {
  const rm = makeRemotes();
  await firstPublish(rm);
  rm.merge(2, 'Change two', { 'f2.txt': 'two\n' });
  rm.merge(3, 'Change three', { 'a.txt': 'RAW-SECRET-VALUE\n' });
  rm.merge(4, 'Change four', { 'f4.txt': 'four\n' });
  reviewPassed(rm, 2);
  reviewPassed(rm, 3);
  reviewPassed(rm, 4);
  const throwing = { ...rm.privateApi, getPull: async () => { throw new Error('boom private-token-value'); } };
  const runs = [];
  runs.push(await rm.run({}, { privateApi: throwing }));
  assert.strictEqual(runs[0].exitCode, 1);
  const hook = path.join(rm.pubDir, 'hooks', 'pre-receive');
  fs.writeFileSync(hook, '#!/bin/sh\necho "remote: GITHUB PUSH PROTECTION" >&2\necho "remote: path: a.txt:4" >&2\n'
    + 'echo "remote: value: RAW-SECRET-VALUE" >&2\nexit 1\n', { mode: 0o755 });
  runs.push(await rm.run());
  assert.match(said(runs[1]), /a\.txt:4/);
  fs.rmSync(hook);
  runs.push(await rm.run());
  assert.strictEqual(runs[2].exitCode, 0, said(runs[2]));
  const secrets = ['private-token-value', 'public-token-value'];
  for (const secret of [...secrets, ...secrets.map((s) => Buffer.from(`x-access-token:${s}`).toString('base64'))]) {
    for (const r of runs) {
      assert.ok(!r.log.join('\n').includes(secret));
      assert.ok(!said(r).includes(secret));
      for (const call of r.gitCalls) assert.ok(!call.args.join(' ').includes(secret), call.args[0]);
    }
  }
  const calls = runs[2].gitCalls;
  const push = calls.find((c) => c.args[0] === 'push');
  assert.strictEqual(push.env.GIT_CONFIG_VALUE_0, authEnv('public-token-value').GIT_CONFIG_VALUE_0);
  assert.ok(!push.args.includes('--force') && !push.args.some((a) => a.startsWith('+')));
  assert.strictEqual(push.args[1], rm.pubDir);
  assert.match(push.args[2], /^[0-9a-f]{40}:refs\/heads\/main$/);
  const fetchPrivate = calls.find((c) => c.args[0] === 'fetch' && c.args[1] === rm.priv.dir);
  assert.strictEqual(fetchPrivate.env.GIT_CONFIG_VALUE_0, authEnv('private-token-value').GIT_CONFIG_VALUE_0);
  assert.deepStrictEqual(fetchPrivate.args.slice(2), ['+refs/heads/main:refs/remotes/private/main',
    '+refs/tags/*:refs/tags/*']);
  const toPublic = (x) => x.args[0] === 'ls-remote' || (x.args[0] === 'fetch' && x.args[1] === rm.pubDir);
  for (const c of calls.filter(toPublic)) {
    assert.strictEqual(c.env.GIT_CONFIG_VALUE_0, authEnv('public-token-value').GIT_CONFIG_VALUE_0);
  }
  assert.ok(calls.filter((c) => c.args[0] === 'commit-tree').every((c) => !c.env.GIT_CONFIG_VALUE_0));
});

test('whyRefused: what each refusal says', () => {
  const secret = 'remote: error: GH013: Repository rule violations found\nremote: - GITHUB PUSH PROTECTION\n'
    + 'remote:   locations:\nremote:     - commit: abc\nremote:       path: a.txt:4\nremote:     - commit: def\n'
    + 'remote:       path: src/b.js:10\n';
  assert.deepStrictEqual(whyRefused(secret), { kind: 'secret', places: ['a.txt:4', 'src/b.js:10'] });
  const kind = (stderr) => whyRefused(stderr).kind;
  assert.deepStrictEqual(whyRefused('x'), { kind: 'other', places: [] });
  assert.strictEqual(kind('refusing to allow a GitHub App to create or update workflow `.github/workflows/x.yml` '
    + 'without `workflows` permission'), 'workflows');
  assert.strictEqual(kind('remote: error: GH013: Repository rule violations found for refs/heads/main.'), 'rules');
  for (const text of ['fatal: Authentication failed for', 'remote: Invalid username or token',
    'remote: Permission to a/b denied to c.', 'The requested URL returned error: 403', 'error: 401']) {
    assert.strictEqual(kind(text), 'token');
  }
  assert.strictEqual(kind(' ! [rejected]        abc -> main (non-fast-forward)'), 'behind');
  assert.strictEqual(kind(' ! [rejected]        abc -> main (fetch first)'), 'behind');
  assert.strictEqual(kind(' ! [rejected]        abc -> main (already exists)'), 'other');
  assert.strictEqual(kind(' ! [remote rejected] abc -> main (pre-receive hook declined)'), 'other');
});

test("whyRefused: a refused commit's hash holding 401 or 403 doesn't make it the token's", () => {
  // two hashes git printed in real refusals: 403 inside the first, 401 inside the second
  for (const sha of ['2c5fb80c99305d66196b984cc68c59826ebc4038', 'e6040180d3e4666168331dd6f91a1004fd39753e']) {
    const behind = `To /tmp/pub.git\n ! [rejected]        ${sha} -> main (fetch first)\n`
      + "error: failed to push some refs to '/tmp/pub.git'\n";
    assert.strictEqual(whyRefused(behind).kind, 'behind', sha);
    assert.strictEqual(whyRefused(` ! [rejected]        ${sha} -> v1.2.3 (already exists)\n`).kind, 'other', sha);
  }
});

test('parseAllow and envFrom', () => {
  assert.deepStrictEqual(parseAllow('#12, 15'), [12, 15]);
  assert.deepStrictEqual(parseAllow(''), []);
  assert.deepStrictEqual(parseAllow(undefined), []);
  const e = envFrom({ GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'acme/priv', PUBLIC_REPO: 'acme/pub',
    GITHUB_TOKEN: 'a', PUBLIC_TOKEN: 'b', APP_SLUG: 'slug', GITHUB_EVENT_NAME: 'workflow_dispatch', ALLOW: '3 4',
    FIRST: 'true', CHECKED: 'false', AS_ONE_COMMIT: 'true' });
  assert.deepStrictEqual(e, { privateUrl: 'https://github.com/acme/priv.git',
    publicUrl: 'https://github.com/acme/pub.git', privateToken: 'a', publicToken: 'b', appSlug: 'slug', byHand: true,
    allow: [3, 4], first: true, checked: false, asOneCommit: true });
});
