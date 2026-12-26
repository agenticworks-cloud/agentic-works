'use strict';
// What a pull needs from GitHub besides its commits, got before the merge (note 510, "The arrow that pulls"): the files
// Git LFS keeps elsewhere, and the ones a partial clone has not fetched yet. The merge would get them too, but not signed
// in, and by the time it finds that it can't, some of the copy's files are new and others gone.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { randomUUID } = require('crypto');
const { git, gitError, NO_HOOKS } = require('./branches.js');
const { UNSEEN } = require('./signIn.js');

const NEEDS = '^(filter\\.lfs\\.(smudge|process)|remote\\.origin\\.promisor)$';   // the settings that say there may be any
const AT_ONCE = 8;          // Git LFS's files got together, as many as it gets by itself
const BIG = 32 * 1048576;   // of those of so many bytes or more only one: git holds a file whole while it goes through
const POINTER = 1024;       // the lines git keeps in the place of a file of Git LFS's are fewer bytes than this

const asInput = (files) => files.map((f) => f.path + '\0').join('');   // their paths, as git reads them with -z

/**
 * Those of `files` that the merge writes, as a copy may be set to keep only some of its folders. git says which since 2.41,
 * by a list that is still there once it keeps them all again; all of them where it can't.
 */
async function kept(run, dir, files) {
  const some = await git(run, dir, ['config', '--type=bool', 'core.sparseCheckout']);
  if (some.stdout.trim() !== 'true') return files;
  const its = await git(run, dir, ['sparse-checkout', 'check-rules', '-z'], { input: asInput(files) });
  if (its.code !== 0) return files;
  const paths = new Set(its.stdout.split('\0'));
  return files.filter((f) => paths.has(f.path));
}

/**
 * How many bytes each of `ids`, files of Git LFS's, comes to: a Map. The few lines git has for one say so; one that has
 * none, as it was added without Git LFS, is what is here, which isn't read. Or `bad`, what git answered when it can't say.
 */
async function sizesOf(ask, ids) {
  const input = (some) => some.map((id) => id + '\n').join('');
  const here = await ask(['cat-file', '--batch-check=%(objectname) %(objectsize)'], { input: input(ids) });
  if (here.code !== 0) return { bad: here };
  const sizes = new Map(here.stdout.split('\n').map((l) => l.split(' ')).map(([id, n]) => [id, Number(n)]));
  const its = await ask(['cat-file', '--batch'], { input: input(ids.filter((id) => sizes.get(id) < POINTER)) });
  if (its.code !== 0) return { bad: its };
  let id = '';   // whose lines these are: each file's come after one with its id
  for (const line of its.stdout.split('\n')) {
    const [, of] = /^(\w+) blob \d+$/.exec(line) || [], [, size] = /^size (\d+)$/.exec(line) || [];
    if (of) id = of; else if (size) sizes.set(id, Number(size));
  }
  return { sizes };
}

/**
 * Gets what the branch needs to move from `head` to `refSha`, two commits that are here already, and writes none of the
 * copy's files. `as` as for fetchOrigin(); `signal`, which must be given, stops it. Returns { ok } or { ok: false, error }.
 */
async function getFiles(run, dir, { head, refSha }, { as = null, signal }) {
  const set = (await git(run, dir, ['config', '--get-regexp', NEEDS])).stdout;
  const partial = /^remote\.origin\.promisor true$/m.test(set), lfs = /^filter\.lfs\./m.test(set);
  if (!partial && !lfs) return { ok: true };
  const env = as ? as.env : { ...process.env, ...UNSEEN };
  // none of the copy's hooks see the token here: even for a question, git may fetch by itself what a partial clone lacks
  const ask = (args, more) => git(run, dir, [...NO_HOOKS, ...args], { env, signal, ...more });
  const failed = (res) => {
    const error = gitError(res, 'git could not get the files', /^Downloading /);   // Git LFS says it of each
    return { ok: false, error: as ? as.mask(error) : error };
  };

  // each file that is new or changed: its mode, its content's id, its path
  const list = await ask(['diff-tree', '-r', '-z', '--diff-filter=d', head, refSha]);
  if (list.code !== 0) return failed(list);
  const all = [], said = list.stdout.split('\0');
  for (let i = 0; i + 1 < said.length; i += 2) { const [, mode, , id] = said[i].split(' '); all.push({ mode, id, path: said[i + 1] }); }
  const files = await kept(run, dir, all);

  // the way git itself gets what a partial clone lacks; a submodule's commit is none of it
  const ids = new Set(files.filter((f) => f.mode !== '160000').map((f) => f.id));
  if (partial && ids.size) {
    const got = await ask(['-c', 'fetch.negotiationAlgorithm=noop', 'fetch', 'origin', '--no-tags', '--no-write-fetch-head', '--recurse-submodules=no', '--stdin'],
      { input: [...ids].join('\n') + '\n' });
    if (got.code !== 0) return failed(got);
  }
  if (!lfs) return { ok: true };

  // Git LFS downloads one when git puts it through its filter: each is, as when the merge writes it, and thrown away. Only
  // its own are, so that no other filter of the user's sees the token. Which are is said by the attributes that come with
  // them (a git before 2.41 goes by the ones here)
  const asThere = (e) => ({ ...e, GIT_ATTR_SOURCE: refSha });
  const which = await ask(['check-attr', '--stdin', '-z', 'filter'], { env: asThere(env), input: asInput(files) });
  if (which.code !== 0) return failed(which);
  const its = new Set(), words = which.stdout.split('\0');   // a path, 'filter', and its value, for each
  for (let i = 0; i + 2 < words.length; i += 3) if (words[i + 2] === 'lfs') its.add(words[i]);
  // those with the same content go through together, or it would come twice
  const same = new Map();
  for (const { mode, id, path: p } of files) if (mode.startsWith('100') && its.has(p)) same.set(id, `${same.get(id) || ''}${id} ${p}\n`);
  if (!same.size) return { ok: true };
  const { sizes, bad: unsaid } = await sizesOf(ask, [...same.keys()]);
  if (unsaid) return failed(unsaid);
  // one filter gets a file at a time, so there are several: one for the big files, and the others for the rest
  const shares = Array.from({ length: AT_ONCE }, () => '');
  let n = 0;
  for (const [id, lines] of same) shares[sizes.get(id) >= BIG ? 0 : 1 + n++ % (AT_ONCE - 1)] += lines;
  // the first that fails stops the others, which may have long to go: Git LFS gives up by itself on one that doesn't come
  const stop = new AbortController(), refused = path.join(os.tmpdir(), `agentic-works-${randomUUID()}`);
  let bad = null;
  await Promise.all(shares.filter(Boolean).map(async (input) => {
    const r = await ask(['cat-file', '--batch', '--filters', '--buffer'],
      { env: asThere(as ? as.asked(refused) : env), input, drop: true, signal: AbortSignal.any([signal, stop.signal]) });
    if (r.code !== 0 && !bad) { bad = r; stop.abort(); }
  }));
  fs.rmSync(refused, { force: true });
  return bad ? failed(bad) : { ok: true };
}

module.exports = { getFiles };
