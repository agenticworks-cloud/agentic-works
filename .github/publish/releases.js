'use strict';
// Publish's tags and releases: the release tags that belong on public commits are copied to the commit that stands for
// the merge that brought them, then each public `v*` tag's release is mirrored from the private repo (a draft, its
// files put in, then published). A published public release is never touched. A token reaches git only in one call's
// environment (authEnv); a failure is described by git's refusal kind or GitHub's status, never by a message that could
// hold a token. Why: docs/notes/910-repo.going-public.md, "Releases and tags" and "Decided for the build".
const { authEnv, GitError } = require('./git');
const { firstParents } = require('./history');

const PRIVATE_MAIN = 'refs/remotes/private/main';
const KINDS = [/^v(\d+(?:\.\d+)*)$/, /^agentic-works-audio-v(\d+(?:\.\d+)*)$/];

/** The numbers of a version string: '1.1.10' gives [1, 1, 10]. */
const partsOf = (version) => version.split('.').map(Number);

/** Whether version `a` is newer than `b`, number by number; a missing number counts as 0. */
function newer(a, b) {
  const x = partsOf(a);
  const y = partsOf(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d !== 0) return d > 0;
  }
  return false;
}

/** { kind, version } of a tag name of one of KINDS, or null. */
function kindOf(name) {
  for (let kind = 0; kind < KINDS.length; kind++) {
    const m = KINDS[kind].exec(name);
    if (m) return { kind, version: m[1] };
  }
  return null;
}

/** Oldest version first; the same version by name. */
const byVersion = (a, b) => {
  const x = kindOf(a).version;
  const y = kindOf(b).version;
  if (newer(x, y)) return 1;
  if (newer(y, x)) return -1;
  return a < b ? -1 : a > b ? 1 : 0;
};

/** Whether `ancestor` is `rev` or one of its ancestors. */
function holds(git, rev, ancestor) {
  try {
    git(['merge-base', '--is-ancestor', ancestor, rev]);
    return true;
  } catch (err) {
    if (err instanceof GitError && err.code === 1) return false;
    throw err;
  }
}

/**
 * Each commit of the public first-parent line, oldest first, with the private first-parent commit it stands for. From
 * the heads back, each takes the newest private commit with its tree that is older than the next one's; a public commit
 * with none ends the list, the older ones left out.
 * @returns {{ publicSha: string, privateSha: string }[]}
 */
function mapPublic(git, { publicHead, privateHead }) {
  const pub = firstParents(git, publicHead);
  const priv = firstParents(git, privateHead);
  const out = [];
  let bound = priv.length;
  for (let p = pub.length - 1; p >= 0; p--) {
    let i = bound - 1;
    while (i >= 0 && priv[i].tree !== pub[p].tree) i--;
    if (i < 0) break;
    out.push({ publicSha: pub[p].sha, privateSha: priv[i].sha });
    bound = i;
  }
  return out.reverse();
}

/**
 * Which of `tags` ({ name, sha }, sha the commit) go to which public commit. Only names of KINDS; one the public repo
 * has is left alone; one whose commit isn't in the private main is `notOnMain`. Tags held by the first mapped merge
 * (made before the first publish): the newest of each kind goes to the first public commit, the others never. Else the
 * first later merge that holds it; none, `waiting`. Every list is oldest version first.
 * @returns {{ copy: { name: string, publicSha: string }[], waiting: string[], notOnMain: string[] }}
 */
function tagPlan(git, { tags, mapped, publicTags, privateHead }) {
  const plan = { copy: [], waiting: [], notOnMain: [] };
  const early = [];
  for (const { name, sha } of tags) {
    if (!kindOf(name)) continue;
    const isPublic = publicTags.has(name);
    if (!holds(git, privateHead, sha)) {
      if (!isPublic) plan.notOnMain.push(name);
    } else if (mapped.length && holds(git, mapped[0].privateSha, sha)) {
      early.push(name);   // even a public one: it may be the newest of its kind
    } else if (!isPublic) {
      const at = mapped.slice(1).find((m) => holds(git, m.privateSha, sha));
      if (at) plan.copy.push({ name, publicSha: at.publicSha });
      else plan.waiting.push(name);
    }
  }
  for (let kind = 0; kind < KINDS.length; kind++) {
    const names = early.filter((n) => kindOf(n).kind === kind).sort(byVersion);
    if (!names.length) continue;
    const newest = names[names.length - 1];
    if (!publicTags.has(newest)) plan.copy.push({ name: newest, publicSha: mapped[0].publicSha });
  }
  plan.copy.sort((a, b) => byVersion(a.name, b.name));
  plan.waiting.sort(byVersion);
  plan.notOnMain.sort(byVersion);
  return plan;
}

/**
 * Makes the public release of `tag` match the private one. A published public release is left (`'there'`). No private
 * release: `'none'`. A public draft an earlier run left is finished (`'finished'`): a file of the same name, state
 * uploaded and the same size stays, every other is deleted, the missing ones are put in, then it is published. No
 * public release: one is made as a draft and filled the same way (`'published'`).
 * @returns {Promise<'none' | 'there' | 'published' | 'finished'>}
 */
async function copyRelease({ tag, privateApi, publicApi, publicReleases }) {
  const existing = publicReleases.find((r) => r.tag === tag);
  if (existing && !existing.draft) return 'there';
  const source = await privateApi.releaseByTag(tag);
  if (!source) return 'none';
  const draft = existing || await publicApi.createRelease({
    tag, name: source.name, body: source.body, prerelease: source.prerelease });
  const kept = new Set();
  for (const asset of draft.assets) {
    const match = source.assets.find((s) => s.name === asset.name);
    if (match && asset.state === 'uploaded' && asset.size === match.size) kept.add(match.name);
    else await publicApi.deleteAsset(asset.id);
  }
  for (const asset of source.assets) {
    if (kept.has(asset.name)) continue;
    const data = await privateApi.download(asset.id);
    await publicApi.upload(draft, { name: asset.name, contentType: asset.contentType, data });
  }
  await publicApi.publishRelease(draft.id);
  return existing ? 'finished' : 'published';
}

const WHY_PUSH = {
  secret: 'push protection found what looks like a key',
  workflows: 'the App lacks the Workflows permission',
  rules: "the public repo's rules refused it",
  token: "the App's token was refused",
  behind: 'the public repo has moved on',
  other: 'the push was refused',
};

/** The words for a failed release call: GitHub's status, or that it gave none. */
const whyCall = (err) => (err && err.status ? `GitHub status ${err.status}` : 'no answer from GitHub');

/** The release tags of the private repo as { name, sha } (the commit each stands for). */
function privateTags(git) {
  const tags = [];
  for (const ref of git(['for-each-ref', '--format=%(refname)', 'refs/tags']).split('\n').filter(Boolean)) {
    const name = ref.slice('refs/tags/'.length);
    if (!kindOf(name)) continue;
    try {
      tags.push({ name, sha: git(['rev-parse', `${ref}^{commit}`]).trim() });
    } catch (err) {
      if (!(err instanceof GitError)) throw err;
    }
  }
  return tags;
}

/** The names of the tags the public repo has. */
function publicTagNames(git, env) {
  const out = git(['ls-remote', '--tags', env.publicUrl], { env: authEnv(env.publicToken) });
  const names = [];
  for (const line of out.split('\n')) {
    const ref = line.split('\t')[1];
    if (ref && ref.startsWith('refs/tags/') && !ref.endsWith('^{}')) names.push(ref.slice('refs/tags/'.length));
  }
  return names;
}

/**
 * Copies the tags that belong on public commits, then mirrors the release of each public `v*` tag.
 * @returns {Promise<{ lines: string[], failed: boolean }>}
 */
async function copyTagsAndReleases({ git, env, privateApi, publicApi, publicHead }) {
  const { whyRefused } = require('./publish');   // here, not at the top: publish.js requires this file
  const lines = [];
  let failed = false;
  const mapped = mapPublic(git, { publicHead, privateHead: PRIVATE_MAIN });
  const plan = tagPlan(git, { tags: privateTags(git), mapped, publicTags: new Set(publicTagNames(git, env)),
    privateHead: PRIVATE_MAIN });
  for (const { name, publicSha } of plan.copy) {
    try {
      git(['push', env.publicUrl, `${publicSha}:refs/tags/${name}`], { env: authEnv(env.publicToken) });
      lines.push(`Tag ${name} → \`${publicSha.slice(0, 7)}\``);
    } catch (err) {
      if (!(err instanceof GitError)) throw err;
      lines.push(`Tag ${name}: not copied (${WHY_PUSH[whyRefused(err.stderr).kind]})`);
      failed = true;
    }
  }
  for (const name of plan.waiting) lines.push(`Waiting: ${name} (its merge isn't public yet)`);
  for (const name of plan.notOnMain) lines.push(`Not copied: ${name} (not on main)`);

  const versions = publicTagNames(git, env).filter((n) => KINDS[0].test(n)).sort(byVersion);
  let publicReleases = null;
  for (const tag of versions) {
    try {
      publicReleases = publicReleases || await publicApi.releases();
      const done = await copyRelease({ tag, privateApi, publicApi, publicReleases });
      if (done === 'published') lines.push(`Release ${tag}: published`);
      if (done === 'finished') lines.push(`Release ${tag}: finished, from a draft an earlier run left`);
    } catch (err) {
      lines.push(`Release ${tag}: not finished (${whyCall(err)})`);
      failed = true;
    }
  }
  return { lines, failed };
}

module.exports = { KINDS, newer, mapPublic, tagPlan, copyRelease, copyTagsAndReleases };
