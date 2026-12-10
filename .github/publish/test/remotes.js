'use strict';
// Stand-ins for Publish's two remotes, on real git: the private repo (a makeRepo clone), the public one (a bare repo)
// and the empty folder a run works in, with APIs that answer from what the test sets and record their calls. The test
// file sets GIT_CONFIG_GLOBAL=/dev/null and GIT_CONFIG_NOSYSTEM=1 at its top, before this runs git.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { makeRepo } = require('../../security-review/test/gitRepo');
const { makeGit } = require('../git');
const { runPublish } = require('../publish');

const dirs = [];
process.once('exit', () => { for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true }); });

function tempDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

/** Runs git in `cwd` as a person who is not the App; its output, trimmed. */
function plainGit(cwd, ...args) {
  return execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_AUTHOR_NAME: 'Someone', GIT_AUTHOR_EMAIL: 'someone@example.com',
      GIT_COMMITTER_NAME: 'Someone', GIT_COMMITTER_EMAIL: 'someone@example.com' } }).toString().trim();
}

/**
 * The private repo `priv` (main with a first commit), the empty bare `pubDir`, the empty `workDir`, and the APIs.
 * `merge(n, title, files)` merges a PR n branch into main as '<title> (#n)' and records it as GitHub's merge of PR n
 * (`pulls`); `statuses` is keyed '<sha> <context>'. `run` calls runPublish; `git` calls are in `gitCalls`.
 */
function makeRemotes() {
  const priv = makeRepo({ 'a.txt': 'one\n' });
  const pubDir = tempDir('publish-public-');
  plainGit(pubDir, 'init', '-q', '--bare', '-b', 'main');
  const workDir = tempDir('publish-work-');
  plainGit(workDir, 'init', '-q', '-b', 'main');
  const statuses = new Map();
  const pulls = new Map();
  const apiCalls = [];
  const privateReleases = new Map();   // tag -> a private Release; its asset bytes are in `assetData` by asset id
  const assetData = new Map();
  const publicReleases = [];           // the public repo's Releases, published and draft
  const releaseCalls = [];             // [name, ...] for each release call either API got
  let nextId = 100;

  const merge = (n, title, files = {}) => {
    priv.branch(`p${n}`);
    for (const [file, content] of Object.entries(files)) priv.write(file, content);
    priv.commit(`Work ${n}`);
    priv.switch('main');
    const sha = priv.merge(`p${n}`, {}, `${title} (#${n})`);
    pulls.set(n, { merged: true, mergeCommitSha: sha });
    return sha;
  };

  const privateApi = {
    statusOf: async (sha, context) => {
      apiCalls.push(['statusOf', sha, context]);
      return statuses.get(`${sha} ${context}`) || null;
    },
    getPull: async (n) => {
      apiCalls.push(['getPull', n]);
      const pull = pulls.get(n);
      if (!pull) throw new Error(`no pull ${n}`);
      return pull;
    },
  };
  const publicApi = {
    botUser: async (slug) => {
      apiCalls.push(['botUser', slug]);
      return { name: `${slug}[bot]`, email: `41+${slug}[bot]@users.noreply.github.com` };
    },
    releases: async () => {
      releaseCalls.push(['releases']);
      return publicReleases.map((r) => ({ ...r, assets: [...r.assets] }));
    },
    createRelease: async ({ tag, name, body, prerelease }) => {
      releaseCalls.push(['createRelease', { tag, name, body, prerelease }]);
      const release = { id: nextId++, tag, name, body, draft: true, prerelease, uploadUrl: 'upload-url', assets: [] };
      publicReleases.push(release);
      return { ...release };
    },
    publishRelease: async (id) => {
      releaseCalls.push(['publishRelease', id]);
      publicReleases.find((r) => r.id === id).draft = false;
    },
    upload: async (release, { name, contentType, data }) => {
      releaseCalls.push(['upload', release.id, name, data.toString()]);
      const asset = { id: nextId++, name, size: data.length, state: 'uploaded', contentType };
      publicReleases.find((r) => r.id === release.id).assets.push(asset);
    },
    deleteAsset: async (id) => {
      releaseCalls.push(['deleteAsset', id]);
      for (const r of publicReleases) r.assets = r.assets.filter((a) => a.id !== id);
    },
  };
  privateApi.releaseByTag = async (tag) => {
    releaseCalls.push(['releaseByTag', tag]);
    return privateReleases.get(tag) || null;
  };
  privateApi.download = async (id) => {
    releaseCalls.push(['download', id]);
    return assetData.get(id);
  };

  async function run(envOver = {}, depsOver = {}) {
    const log = [];
    const summary = [];
    const gitCalls = [];
    const base = makeGit(workDir);
    const recording = (args, opts = {}) => {
      gitCalls.push({ args, env: opts.env || {} });
      return base(args, opts);
    };
    const env = { privateUrl: priv.dir, publicUrl: pubDir, privateToken: 'private-token-value',
      publicToken: 'public-token-value', appSlug: 'publisher', byHand: false, allow: [], first: false,
      checked: false, asOneCommit: false, ...envOver };
    const { wrapGit, ...rest } = depsOver;
    const deps = { git: wrapGit ? wrapGit(recording) : recording, privateApi, publicApi,
      log: (line) => log.push(line), summary: (markdown) => summary.push(markdown), ...rest };
    const { exitCode } = await runPublish(env, deps);
    return { exitCode, log, summary, gitCalls };
  }

  return { priv, pubDir, workDir, merge, statuses, pulls, apiCalls, privateApi, publicApi, run,
    privateReleases, assetData, publicReleases, releaseCalls };
}

module.exports = { makeRemotes, plainGit };
