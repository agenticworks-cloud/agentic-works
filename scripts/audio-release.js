#!/usr/bin/env node
'use strict';
// Agentic Works Audio's part of Agentic Works' release (note 115). The root Makefile runs `check` before make release
// builds anything, `build` after Agentic Works' own build, and `publish` in make release-publish, after its checks and
// before the GitHub release. Agentic Works Audio's version, <V> in parts/agents/audio/package.json, is released when
// its tag, agentic-works-audio-v<V> (made at the commit it was published from), is there and its files are as they
// were at the tag; it is a new version, to build and publish, when there is no tag and the Marketplace doesn't list it.
// `node scripts/audio-release.js check|build|publish` exits 0 to go on, else 1 with the reason on stderr.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const vsixCheck = require('./vsix-check');

// What Agentic Works Audio is made of: its folder, but what git ignores there (node_modules, the engine's copies), and
// the engine's sources, which make -C parts/agents audio-engine copies in
const AUDIO_FILES = Object.freeze(['parts/agents/audio', 'parts/agents/src/voice.js', 'parts/agents/voice/server.py',
  'parts/agents/voice/requirements.txt']);
const TAG_PREFIX = 'agentic-works-audio-v';
// What the built .vsix must hold: the engine's copies, which make -C parts/agents audio-engine makes, and the
// recorder's library for each platform the extension ships to (.vscodeignore leaves out raspberry-pi's). Perch Audio
// carries the same recorder and engine: a new one that can't load them where the old one can is a bad build (note 115).
const VSIX_ENTRIES = Object.freeze([
  'extension/src/engine.js',
  'extension/voice/server.py',
  'extension/voice/requirements.txt',
  'extension/node_modules/@picovoice/pvrecorder-node/lib/linux/x86_64/pv_recorder.node',
  'extension/node_modules/@picovoice/pvrecorder-node/lib/mac/arm64/pv_recorder.node',
  'extension/node_modules/@picovoice/pvrecorder-node/lib/mac/x86_64/pv_recorder.node',
  'extension/node_modules/@picovoice/pvrecorder-node/lib/windows/amd64/pv_recorder.node',
  'extension/node_modules/@picovoice/pvrecorder-node/lib/windows/arm64/pv_recorder.node',
]);
// Perch Audio's icon, byte for byte: Agentic Works Audio is never built with it
const PERCH_AUDIO_ICON_SHA256 = '827a2adbef8226ab4e624e020c44cfc1c51484617f6cf503889186d42fb481b1';
const GALLERY = 'https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery';
// How long one question to the Marketplace may take, its answer read too: a stalled one is an error like any other
const ASK_TIMEOUT_MS = 30 * 1000;
const REPO = 'agenticworks-cloud/awp';
const NAME = 'Agentic Works Audio';
const AUDIO = path.join('parts', 'agents', 'audio');
const USAGE = 'usage: node scripts/audio-release.js check|build|publish';

/** spawnSync, as the steps run commands. With `show` the command's output goes to the terminal (and it reads the
 *  terminal, should it ask), so `out` and `err` are empty. */
function run(cmd, args, { cwd, env, show } = {}) {
  const r = spawnSync(cmd, args, { cwd, env, encoding: 'utf8', stdio: show ? 'inherit' : ['ignore', 'pipe', 'pipe'] });
  if (r.error) return { code: null, out: '', err: r.error.message };
  return { code: r.status, out: r.stdout || '', err: r.stderr || '' };
}

/** The steps' options, with their defaults. */
function options(o = {}) {
  const root = o.root || path.join(__dirname, '..');
  return {
    root,
    dist: o.dist || path.join(root, 'dist'),
    run: o.run || run,
    fetch: o.fetch || ((url, init) => globalThis.fetch(url, init)),
    galleryUrl: o.galleryUrl || GALLERY,
    sleep: o.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms))),
    env: o.env || process.env,
    extract: o.extract || vsixCheck.extract,
    waitMs: o.waitMs ?? 15 * 60 * 1000,
    everyMs: o.everyMs ?? 30 * 1000,
    say: o.say || ((line) => console.log(line)),
  };
}

/** A stop: an Error whose message is what the releaser reads. */
const stop = (message) => Object.assign(new Error(message), { stop: true });
/** What a command said: its error output, else its output. */
const said = (r) => (r.err || '').trim() || (r.out || '').trim();
const lines = (text) => (text || '').split('\n').filter(Boolean);
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const readOr = (file, otherwise) => { try { return fs.readFileSync(file, 'utf8'); } catch (_) { return otherwise; } };
const git = (o, args) => o.run('git', args, { cwd: o.root, env: o.env });
const gh = (o, args) => o.run('gh', args, { cwd: o.root, env: o.env });
/** git that has to work: what it printed; else a stop with git's message. */
function gitOut(o, args) {
  const r = git(o, args);
  if (r.code !== 0) throw stop(`git ${args.join(' ')} failed: ${said(r) || `exit ${r.code}`}`);
  return r.out;
}
const audioPackage = (o) => readJson(path.join(o.root, AUDIO, 'package.json'));
const vsixOf = (o, version) => path.join(o.dist, `agentic-works-audio-${version}.vsix`);
const commitOf = (vsix) => vsix.replace(/\.vsix$/, '.commit');
// fetch's own message is only "fetch failed": what failed is in its cause
const reason = (e) => {
  const message = (e && e.message) || String(e);
  return e && e.cause && e.cause.message ? `${message} (${e.cause.message})` : message;
};
/** What a stop says when asking the Marketplace whether it lists `version` failed with `e`. */
const couldntAsk = (id, version, e) => `couldn't ask the Marketplace whether ${id} ${version} is listed: ${reason(e)}`;

/** Where Agentic Works Audio's version stands, once origin's tags are fetched. Tagged: released when its files are as
 *  at the tag, else changed, `changed` naming the files (uncommitted and untracked ones too, not ignored ones). Not
 *  tagged: listed-untagged when the Marketplace lists the version, else new. */
async function state(o = {}) {
  o = options(o);
  // --no-prune whatever git's config says: a tag made here and not on origin yet (a run cut short by the wait) stays.
  // A tag origin has at another commit than here fails the fetch, git saying which.
  const fetched = git(o, ['fetch', '--tags', '--no-prune', 'origin']);
  if (fetched.code !== 0) {
    throw stop(`couldn't fetch origin's tags: ${said(fetched) || `git exited ${fetched.code}`}`);
  }
  const pkg = audioPackage(o);
  const id = `${pkg.publisher}.${pkg.name}`;
  const { version } = pkg;
  const tag = TAG_PREFIX + version;
  if (git(o, ['rev-parse', '--verify', '--quiet', `refs/tags/${tag}^{commit}`]).code === 0) {
    const changed = [...new Set([
      ...lines(gitOut(o, ['diff', '--name-only', tag, '--', ...AUDIO_FILES])),
      ...lines(gitOut(o, ['ls-files', '--others', '--exclude-standard', '--', ...AUDIO_FILES])),
    ])].sort();
    return { id, version, tag, kind: changed.length ? 'changed' : 'released', changed };
  }
  let isListed;
  try {
    isListed = await listed(id, version, o);
  } catch (e) {
    throw stop(couldntAsk(id, version, e));
  }
  return { id, version, tag, kind: isListed ? 'listed-untagged' : 'new', changed: [] };
}

/** Whether the Marketplace lists `id`, in any letter case, at `version`. Flags 33 are IncludeVersions and
 *  ExcludeNonValidated: a version the Marketplace is still checking isn't listed yet. An HTTP error throws, and so
 *  does an answer that takes longer than ASK_TIMEOUT_MS. */
async function listed(id, version, o = {}) {
  o = options(o);
  const res = await o.fetch(o.galleryUrl, {
    method: 'POST',
    headers: { Accept: 'application/json;api-version=3.0-preview.1', 'Content-Type': 'application/json' },
    body: JSON.stringify({ filters: [{ criteria: [{ filterType: 7, value: id }], pageSize: 1 }], flags: 33 }),
    signal: AbortSignal.timeout(ASK_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`the Marketplace answered HTTP ${res.status}`);
  const { results = [] } = (await res.json()) || {};
  const want = id.toLowerCase();
  return results.some((r) => (r.extensions || []).some((x) =>
    `${x.publisher && x.publisher.publisherName}.${x.extensionName}`.toLowerCase() === want
      && (x.versions || []).some((v) => v.version === version)));
}

/** The stops of every step: Agentic Works Audio changed with no new version, or a version published outside
 *  make release-publish. */
function stopUnlessReleasable(s) {
  if (s.kind === 'changed') {
    throw stop([`${NAME} changed since ${s.version}; raise its version in parts/agents/audio/package.json`,
      ...s.changed.map((f) => `  ${f}`)].join('\n'));
  }
  if (s.kind === 'listed-untagged') {
    throw stop(`${NAME} ${s.version} is on the Marketplace but has no tag; tag the commit it was published from, `
      + 'or raise its version');
  }
}

/** Whether the icon Agentic Works Audio's package names is Perch Audio's, byte for byte. */
function hasPerchAudioIcon(o) {
  const { icon } = audioPackage(o);
  const file = icon && path.join(o.root, AUDIO, icon);
  if (!file || !fs.existsSync(file)) return false;   // vsce package says what is wrong then
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') === PERCH_AUDIO_ICON_SHA256;
}

/** state, and check's stops: those of every step, and for a new version, uncommitted changes in its files or Perch
 *  Audio's icon. */
async function checked(o) {
  const s = await state(o);
  stopUnlessReleasable(s);
  if (s.kind !== 'new') return s;
  // untracked files count, whatever status.showUntrackedFiles says
  if (lines(gitOut(o, ['status', '--porcelain', '--untracked-files=normal', '--', ...AUDIO_FILES])).length) {
    throw stop(`${NAME} has uncommitted changes; commit them first`);
  }
  if (hasPerchAudioIcon(o)) {
    throw stop(`${NAME} still has Perch Audio's icon; it needs its own before its first release (note 115)`);
  }
  return s;
}

const releasedLine = (s) => `${NAME} ${s.version} is released; nothing of it to publish`;

/** make release's check, before anything is built: Agentic Works Audio is released, or a new version it can build. */
async function check(o = {}) {
  o = options(o);
  const s = await checked(o);
  o.say(s.kind === 'released' ? releasedLine(s) : `${NAME} ${s.version}: a new version, to publish`);
  return s;
}

/** What the built .vsix holds, as unzip -Z1 lists it: a stop when it can't be listed, lacks one of VSIX_ENTRIES (the
 *  first missing is named), holds the extension's tests, or holds a file that is neither tracked by git, a copy of one,
 *  nor an npm package's (note 119). */
function checkVsix(s, vsix, o) {
  const listing = o.run('unzip', ['-Z1', vsix], { cwd: o.root, env: o.env });
  if (listing.code !== 0) {
    const why = (listing.err || '').trim() || `unzip exited ${listing.code}`;
    throw stop(`couldn't list ${path.relative(o.root, vsix)}: ${why}`);
  }
  const entries = lines(listing.out);
  const lacking = VSIX_ENTRIES.find((entry) => !entries.includes(entry));
  if (lacking) throw stop(`the built ${NAME} ${s.version} lacks ${lacking}`);
  if (entries.some((entry) => entry.startsWith('extension/test/'))) {
    throw stop(`the built ${NAME} ${s.version} holds its tests (extension/test/)`);
  }
  const found = vsixCheck.checkVsix(vsix, { root: o.root, packageDir: AUDIO, extract: o.extract });
  if (found.length) {
    throw stop(`the built ${NAME} ${s.version} holds a file that is neither tracked by git, a copy of one, nor an npm `
      + `package's: ${found[0]}`);
  }
}

/** make release's build, after Agentic Works' own: check's stops; then, for a new version, the engine copied in, its
 *  tests, dist/agentic-works-audio-<V>.vsix, checked (checkVsix), and beside it, in its .commit, the commit it was
 *  built from. */
async function build(o = {}) {
  o = options(o);
  const s = await checked(o);
  if (s.kind === 'released') {
    o.say(releasedLine(s));
    return s;
  }
  const head = gitOut(o, ['rev-parse', 'HEAD']).trim();
  const audio = path.join(o.root, AUDIO);
  const vsix = vsixOf(o, s.version);
  fs.mkdirSync(o.dist, { recursive: true });
  fs.rmSync(commitOf(vsix), { force: true });   // a build that fails leaves no commit for publish to go by
  const steps = [
    ['make', ['-C', 'parts/agents', 'audio-engine'], o.root],
    ['npm', ['ci', '--silent'], audio],
    ['npm', ['test', '--silent'], audio],
    ['npx', ['--yes', '@vscode/vsce', 'package', '--out', vsix], audio],
  ];
  for (const [cmd, args, cwd] of steps) {
    if (o.run(cmd, args, { cwd, env: o.env, show: true }).code !== 0) {
      throw stop(`couldn't build ${NAME} ${s.version}: ${[cmd, ...args].join(' ')} failed`);
    }
  }
  checkVsix(s, vsix, o);   // a .vsix that fails it stays, for a look, with no commit
  fs.writeFileSync(commitOf(vsix), `${head}\n`);
  o.say(`${NAME} ${s.version} is built: ${path.relative(o.root, vsix)}, from ${head}`);
  return s;
}

/** Waits until the Marketplace lists the version, which can take some minutes after a publish, while it checks it. It
 *  asks, then sleeps everyMs and asks again, until waitMs of sleeps have passed. An error asking counts as not yet,
 *  but when the last ask was one, the stop says so: an outage isn't the Marketplace not listing the version. */
async function untilListed(s, o) {
  let slept = 0;
  let failed = null;   // the last ask's error, or null when it was answered
  const ask = () => listed(s.id, s.version, o).then((yes) => { failed = null; return yes; },
    (e) => { failed = e; return false; });
  while (!(await ask())) {
    if (slept >= o.waitMs) {
      const why = failed ? couldntAsk(s.id, s.version, failed)
        : `${NAME} ${s.version} is published but the Marketplace doesn't list it yet`;
      throw stop(`${why}; run make release-publish again in a few minutes`);
    }
    if (slept === 0) o.say(`${NAME} ${s.version}: waiting until the Marketplace lists it`);
    await o.sleep(o.everyMs);
    slept += o.everyMs;
  }
}

/** The tag to origin, through GitHub's API as the GitHub release goes, when origin doesn't have it; a stop when
 *  origin has it at another commit than here. */
function tagToOrigin(s, o) {
  // the tag here: the commit it was made at (or, for one made by hand with a message, its own object)
  const sha = gitOut(o, ['rev-parse', `refs/tags/${s.tag}`]).trim();
  const got = gh(o, ['api', `repos/${REPO}/git/ref/tags/${s.tag}`]);
  if (got.code === 0) {
    let at;
    try { at = JSON.parse(got.out).object.sha; } catch (_) { at = undefined; }
    if (!at) throw stop(`couldn't tell whether origin has ${s.tag}: ${said(got)}`);
    if (at !== sha) throw stop(`origin's ${s.tag} is at another commit`);
    return;
  }
  if (!/HTTP 404/.test(`${got.err}\n${got.out}`)) {
    throw stop(`couldn't tell whether origin has ${s.tag}: ${said(got) || `gh exited ${got.code}`}`);
  }
  const pushed = gh(o, ['api', '-X', 'POST', `repos/${REPO}/git/refs`, '-f', `ref=refs/tags/${s.tag}`, '-f',
    `sha=${sha}`]);
  if (pushed.code !== 0) throw stop(`couldn't push ${s.tag} to origin: ${said(pushed) || `gh exited ${pushed.code}`}`);
  o.say(`origin has ${s.tag} now, at ${sha}`);
}

/** make release-publish's step, after its checks and before the GitHub release: the stops of every step, and one when
 *  GitHub has release v<Agentic Works' version> already (or can't tell). For a new version, dist/'s .vsix, built from
 *  HEAD, is published and at once tagged at HEAD. Then the wait until the Marketplace lists the version, and the tag
 *  to origin. A run again after the publish worked publishes nothing: the tag stays where it was made. */
async function publish(o = {}) {
  o = options(o);
  const s = await state(o);
  stopUnlessReleasable(s);
  const aw = readJson(path.join(o.root, 'agentic-works.json')).version;
  const view = gh(o, ['release', 'view', `v${aw}`, '--repo', REPO]);
  if (view.code === 0) throw stop(`GitHub already has release v${aw}; raise Agentic Works' version`);
  if (!/release not found/.test(`${view.err}\n${view.out}`)) {
    throw stop(`couldn't tell whether GitHub has release v${aw}: ${said(view) || `gh exited ${view.code}`}`);
  }
  if (s.kind === 'new') {
    const head = gitOut(o, ['rev-parse', 'HEAD']).trim();
    const vsix = vsixOf(o, s.version);
    if (!fs.existsSync(vsix) || readOr(commitOf(vsix), '').trim() !== head) {
      throw stop(`dist/ has no ${NAME} ${s.version} built from HEAD; run make release`);
    }
    // the Marketplace's token, when there is one (VSCE_PAT), reaches vsce in its environment only
    const args = ['--yes', '@vscode/vsce', 'publish', '--packagePath', vsix];
    if (!o.env.VSCE_PAT) args.push('--azure-credential');
    if (o.run('npx', args, { cwd: path.join(o.root, AUDIO), env: o.env, show: true }).code !== 0) {
      throw stop(`the publish of ${NAME} ${s.version} failed; nothing was tagged`);
    }
    const tagged = git(o, ['tag', s.tag, head]);
    if (tagged.code !== 0) {
      const why = said(tagged) || `git exited ${tagged.code}`;
      throw stop(`${NAME} ${s.version} is published but couldn't be tagged: ${why}; tag ${head} as ${s.tag}, then `
        + 'run make release-publish again');
    }
    o.say(`${NAME} ${s.version} is published, and tagged ${s.tag} at ${head}`);
  } else if (s.kind === 'released') {
    o.say(releasedLine(s));
  } else {
    // only a new version or a released one go on to the wait and origin's tag (the stops above end the others)
    throw new Error(`publish can't go on from ${s.kind}`);
  }
  await untilListed(s, o);
  tagToOrigin(s, o);
  return s;
}

const STEPS = { check, build, publish };

if (require.main === module) {
  const [step, ...more] = process.argv.slice(2);
  if (!Object.hasOwn(STEPS, step) || more.length) {
    console.error(USAGE);
    process.exitCode = 2;
  } else {
    STEPS[step]().catch((e) => {
      console.error(e.stop ? e.message : e.stack || String(e));
      process.exitCode = 1;
    });
  }
}

module.exports = { AUDIO_FILES, TAG_PREFIX, VSIX_ENTRIES, PERCH_AUDIO_ICON_SHA256, GALLERY, state, listed, check, build,
  publish };
