#!/usr/bin/env node
'use strict';
// Checks a release of Agentic Works against its public source, so that reading or scanning the source tells you about
// what you install (SECURITY.md, "Checking a release"; note 136). From a clone of the public repo:
//   node scripts/verify-release.js [<version>] [--keep]
// With no version, the latest release. It downloads the release's .vsix and installer from GitHub and checks that:
//   1. the release is immutable, and each file is the one it recorded (its SHA-256);
//   2. GitHub's attestation for each file holds, with a GitHub CLI that has `gh release verify-asset`;
//   3. the installer installs this .vsix: the SHA-256 stamped in it is this .vsix's;
//   4. every file in the .vsix is the tag's, byte for byte; or a file of the npm packages the tag's lockfile pins,
//      as `npm ci --ignore-scripts` puts them (no package's scripts run); or one of the four vsce makes;
//   5. the installer is the one the tag's installer/build-release.sh makes from this .vsix;
//   6. the site's installer (https://agenticworks.cloud/install) is this one, when it is this version's.
// Exit 0: every check passed or was skipped; 1: something differs (the lines marked FAIL); 2: it couldn't check.
// Needs git, npm (Node.js 18 or later), unzip and sh. It works in a scratch folder and installs nothing on the machine:
// nothing of the release runs, no package's scripts run, and of the tag only installer/build-release.sh runs. The
// .vsix is unpacked only once its zip directory holds no link, no path out of its folder and no name twice. --keep
// keeps the folder: the tag with its packages (source/), and the unpacked .vsix (vsix/), for other tools to read.
// AGENTIC_WORKS_VERIFY_API, _GIT, _SITE and _GH stand in for GitHub's API, the public repo, the site's installer and
// the GitHub CLI, for the tests.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const SLUG = 'agenticworks-cloud/agentic-works';
const API = process.env.AGENTIC_WORKS_VERIFY_API || 'https://api.github.com';
const GIT = process.env.AGENTIC_WORKS_VERIFY_GIT || `https://github.com/${SLUG}.git`;
const SITE = process.env.AGENTIC_WORKS_VERIFY_SITE || 'https://agenticworks.cloud/install';
const GH = process.env.AGENTIC_WORKS_VERIFY_GH || 'gh';
const INSTALLER = 'agentic-works-install.sh';
const SHOWN = 20;
const USAGE = 'usage: node scripts/verify-release.js [<version>] [--keep]';

/** Why it couldn't check: exit 2. */
class CantCheck extends Error {}

const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const isFile = (p) => { try { return fs.lstatSync(p).isFile(); } catch { return false; } };
const equal = (a, b) => isFile(b) && fs.readFileSync(a).equals(fs.readFileSync(b));
const firstLine = (s) => String(s || '').trim().split('\n')[0];
/** The line of a program's output that says what went wrong: npm's or git's first error, else the last line. */
const errorLine = (s) => {
  const lines = String(s || '').split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.find((l) => /^(fatal|error)\b|^npm (error|ERR!)/i.test(l)) || lines.pop() || 'no reason given';
};

/** `cmd args`: spawnSync's result; null when there's no such program. */
function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.error && r.error.code === 'ENOENT') return null;
  if (r.error) throw new CantCheck(`${cmd} failed: ${r.error.message}`);
  return r;
}

/** `cmd args`, which must work: its stdout, else a CantCheck saying `what`. */
function must(cmd, args, cwd, what) {
  const r = run(cmd, args, cwd);
  if (!r) throw new CantCheck(`${cmd} isn't installed`);
  if (r.status !== 0) throw new CantCheck(`${what}: ${errorLine(r.stderr || r.stdout)}`);
  return r.stdout;
}

/** A GET: JSON or bytes; a CantCheck when it fails, `missing` saying why on a 404. */
async function get(url, { json = false, missing } = {}) {
  let res;
  try {
    res = await fetch(url, { headers: { 'user-agent': 'agentic-works-verify-release',
      accept: json ? 'application/vnd.github+json' : '*/*' } });
  } catch (e) {
    const why = (e.cause && (e.cause.code || e.cause.message)) || e.message;
    throw new CantCheck(`couldn't reach ${new URL(url).host}: ${why}`);
  }
  if (res.status === 404 && missing) throw new CantCheck(missing);
  if (!res.ok) throw new CantCheck(`${new URL(url).host} answered ${res.status} for ${url}`);
  return json ? res.json() : Buffer.from(await res.arrayBuffer());
}

/** The entries of the zip `file` that vsce never makes, each with why: links, paths out of its folder, and a name
 *  twice (in any case: macOS and Windows see one file), of which unzip and VS Code could each keep another. Read
 *  from the zip's own directory before anything is unpacked, so no unzip ever writes them. */
function unsafeEntries(file) {
  const b = fs.readFileSync(file);
  const end = b.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  if (end < 0 || end + 22 > b.length) throw new CantCheck("the .vsix isn't a zip file");
  const count = b.readUInt16LE(end + 10);
  let at = b.readUInt32LE(end + 16);
  if (count === 0xffff || at === 0xffffffff) throw new CantCheck("the .vsix is a zip64 file, which this can't read");
  const bad = [];
  const seen = new Set();
  for (let i = 0; i < count; i++) {
    if (at + 46 > b.length || b.readUInt32LE(at) !== 0x02014b50) {
      throw new CantCheck("the .vsix's zip directory is broken");
    }
    const length = b.readUInt16LE(at + 28);
    const name = b.toString('utf8', at + 46, at + 46 + length);
    const unix = b[at + 5] === 3;
    if (unix && ((b.readUInt32LE(at + 38) >>> 16) & 0o170000) === 0o120000) bad.push(`${name} (a link)`);
    else if (/^[\\/]|^[A-Za-z]:|(^|[\\/])\.\.([\\/]|$)/.test(name)) bad.push(`${name} (a path out of the .vsix)`);
    else if (seen.has(name.toLowerCase())) bad.push(`${name} (a second entry of that name)`);
    seen.add(name.toLowerCase());
    at += 46 + length + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
  }
  return bad;
}

/** Every entry under `dir`, `/`-separated and relative to it: plain files in `files`, anything else but a folder (a
 *  link, say) in `odd`. Links are never followed. */
function walk(dir, rel = '', found = { files: [], odd: [] }) {
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const name = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) walk(dir, name, found);
    else (e.isFile() ? found.files : found.odd).push(name);
  }
  return found;
}

/** The unpacked .vsix in `dir` against the tag in `source` (its `tracked` files, and node_modules as npm ci put it):
 *  the counts of each kind, and the files that are none of them, each with why. */
function compareVsix({ dir, source, tracked, version, pkg }) {
  const { files, odd } = walk(dir);
  const bad = odd.map((f) => `${f} (not a plain file)`);
  const n = { tag: 0, packages: 0, vsce: 0 };
  // vsce copies the README and the CHANGELOG with their relative links made absolute on GitHub, as readme.md and
  // changelog.md, and a LICENSE with no extension as LICENSE.txt
  const unlinked = (file) => ['blob', 'raw'].reduce(
    (text, kind) => text.split(`https://github.com/${SLUG}/${kind}/HEAD/`).join(''), fs.readFileSync(file, 'utf8'));
  const copies = { 'readme.md': 'README.md', 'changelog.md': 'CHANGELOG.md' };
  for (const f of files.sort()) {
    const at = path.join(dir, f);
    const rel = f.startsWith('extension/') ? f.slice('extension/'.length) : null;
    if (f === 'extension.vsixmanifest') {
      const identity = (fs.readFileSync(at, 'utf8').match(/<Identity\b[^>]*>/) || [''])[0];
      const attr = (name) => (identity.match(new RegExp(`\\s${name}="([^"]*)"`)) || [])[1];
      if (attr('Id') === pkg.name && attr('Publisher') === pkg.publisher && attr('Version') === version) n.vsce++;
      else bad.push(`${f} (not ${pkg.publisher}.${pkg.name} ${version})`);
    } else if (f === '[Content_Types].xml') {
      n.vsce++;
    } else if (rel === null) {
      bad.push(`${f} (not in a .vsix vsce makes)`);
    } else if (rel.split('/').includes('node_modules')) {
      if (!isFile(path.join(source, rel))) bad.push(`${f} (in no locked package)`);
      else if (equal(at, path.join(source, rel))) n.packages++;
      else bad.push(`${f} (not the locked package's)`);
    } else if (copies[rel] && !tracked.has(rel) && tracked.has(copies[rel])) {
      if (unlinked(at) === fs.readFileSync(path.join(source, copies[rel]), 'utf8')) n.vsce++;
      else bad.push(`${f} (not ${copies[rel]} with vsce's links)`);
    } else if (rel === 'LICENSE.txt' && !tracked.has(rel) && tracked.has('LICENSE')) {
      if (equal(at, path.join(source, 'LICENSE'))) n.vsce++;
      else bad.push(`${f} (not LICENSE)`);
    } else if (!tracked.has(rel)) {
      bad.push(`${f} (not in the tag)`);
    } else if (equal(at, path.join(source, rel))) {
      n.tag++;
    } else {
      bad.push(`${f} (not the tag's)`);
    }
  }
  return { n, bad };
}

/** What each check found, as lines: `ok`, `skip` or `FAIL`. */
function reporter(write) {
  const r = { failed: false };
  r.ok = (s) => write(`ok    ${s}\n`);
  r.skip = (s) => write(`skip  ${s}\n`);
  r.fail = (s, items = []) => {
    r.failed = true;
    const more = items.length > SHOWN ? [`... and ${items.length - SHOWN} more`] : [];
    write([`FAIL  ${s}`, ...[...items.slice(0, SHOWN), ...more].map((i) => `        ${i}`)].join('\n') + '\n');
  };
  return r;
}

/** The checks, into `work`; the version checked. */
async function check({ version, work, r, write }) {
  for (const [cmd, args] of [['git', ['--version']], ['npm', ['--version']], ['unzip', ['-v']], ['sh', ['-c', ':']]]) {
    if (!run(cmd, args)) {
      throw new CantCheck(`${cmd} isn't installed${cmd === 'npm' ? ' (it comes with Node.js)' : ''}`);
    }
  }
  const release = await get(`${API}/repos/${SLUG}/releases/${version ? `tags/v${version}` : 'latest'}`,
    { json: true, missing: version ? `there's no release v${version}` : 'there is no release' });
  const tag = String(release.tag_name);
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw new CantCheck(`the release's tag isn't a version: ${tag}`);
  version = tag.slice(1);
  write(`Checking Agentic Works ${version} (github.com/${SLUG}, tag ${tag})\n`);

  // 1. the release's files, as it recorded them
  const vsixName = `agentic-works-${version}.vsix`;
  const assets = new Map((release.assets || []).map((a) => [a.name, a]));
  fs.mkdirSync(path.join(work, 'release'));
  const file = {};
  for (const name of [vsixName, INSTALLER]) {
    if (!assets.has(name)) throw new CantCheck(`the release ${tag} has no ${name}`);
    file[name] = path.join(work, 'release', name);
    fs.writeFileSync(file[name], await get(assets.get(name).browser_download_url));
  }
  let recorded = release.immutable === true;
  if (!recorded) r.fail(`the release ${tag} isn't immutable: its files could be replaced`);
  for (const name of [vsixName, INSTALLER]) {
    const want = String(assets.get(name).digest || '').replace(/^sha256:/, '');
    const got = sha256(file[name]);
    if (!want) { recorded = false; r.skip(`the release recorded no SHA-256 for ${name}`); }
    else if (want !== got) {
      recorded = false;
      r.fail(`${name} isn't the file the release recorded: its SHA-256 is ${got}, the release's ${want}`);
    }
  }
  if (recorded) r.ok(`the release ${tag} is immutable, and its 2 files are the ones it recorded (SHA-256)`);

  // 2. GitHub's attestations, made as the release was published. A gh without verify-asset answers its --help with
  // `gh release`'s, and exit 0.
  const help = run(GH, ['release', 'verify-asset', '--help']);
  if (!help || help.status !== 0 || !/gh release verify-asset/.test(help.stdout + help.stderr)) {
    r.skip("GitHub's attestations: they need a GitHub CLI with `gh release verify-asset`");
  } else {
    const said = [];
    for (const name of [vsixName, INSTALLER]) {
      const v = run(GH, ['release', 'verify-asset', tag, file[name], '-R', SLUG]);
      if (!v || v.status !== 0) said.push([name, v ? `${v.stderr}\n${v.stdout}` : `${GH} isn't there any more`]);
    }
    if (said.some(([, why]) => /gh auth login/.test(why))) {
      r.skip("GitHub's attestations: the GitHub CLI isn't signed in (gh auth login)");
    } else if (said.length) {
      for (const [name, why] of said) r.fail(`GitHub's attestation for ${name}: ${firstLine(why)}`);
    } else r.ok(`GitHub's attestations for ${vsixName} and ${INSTALLER}`);
  }

  // 3. the installer installs this .vsix
  const installer = fs.readFileSync(file[INSTALLER]);
  const stamped = (installer.toString('utf8').match(/^AGENTIC_WORKS_SHA256="([0-9a-f]{64})"$/m) || [])[1];
  const vsixSha = sha256(file[vsixName]);
  if (stamped === vsixSha) r.ok('the installer installs this .vsix: its SHA-256 is stamped in it');
  else r.fail(`the installer installs another .vsix: it has ${stamped || 'no SHA-256'} stamped in it, not ${vsixSha}`);

  // 4. the .vsix against the tag, and the packages its lockfile pins
  const tags = must('git', ['ls-remote', '--tags', GIT, `refs/tags/${tag}`], work,
    "couldn't read the public repo's tags");
  if (!tags.trim()) throw new CantCheck(`the public repo has no tag ${tag}`);
  const source = path.join(work, 'source');
  must('git', ['-c', 'advice.detachedHead=false', 'clone', '-q', '-c', 'core.autocrlf=false', '--depth', '1',
    '--branch', tag, GIT, source], work, `couldn't clone the public repo at ${tag}`);
  const tracked = new Set(must('git', ['ls-files', '-z'], source, "couldn't list the tag's files").split('\0')
    .filter(Boolean));
  must('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], source, "npm couldn't install the tag's packages");
  const pkg = JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8'));
  const unsafe = unsafeEntries(file[vsixName]);
  if (unsafe.length) {
    const entries = unsafe.length === 1 ? 'entry' : 'entries';
    r.fail(`the .vsix holds ${unsafe.length} ${entries} vsce never makes, so it wasn't unpacked:`, unsafe);
  } else {
    const unpacked = path.join(work, 'vsix');
    must('unzip', ['-q', '-o', file[vsixName], '-d', unpacked], work, "couldn't unpack the .vsix");
    const { n, bad } = compareVsix({ dir: unpacked, source, tracked, version, pkg });
    if (bad.length) {
      const files = bad.length === 1 ? "file that isn't" : "files that aren't";
      r.fail(`the .vsix holds ${bad.length} ${files} the source's:`, bad);
    } else {
      r.ok(`the .vsix: ${n.tag} files are the tag's, ${n.packages} are the locked npm packages', ${n.vsce} are vsce's `
        + 'own');
    }
  }

  // 5. the installer, made again from the tag
  const built = path.join(work, 'built');
  const b = run('sh', [path.join(source, 'installer', 'build-release.sh'), version, file[vsixName], built], source);
  if (b.status !== 0) r.fail(`the tag's installer/build-release.sh failed: ${errorLine(b.stderr)}`);
  else if (equal(file[INSTALLER], path.join(built, INSTALLER))) {
    r.ok("the installer is the one the tag's installer/build-release.sh makes");
  } else r.fail("the installer isn't the one the tag's installer/build-release.sh makes");

  // 6. the site's installer, which is the latest version's
  let site = null;
  try { site = await get(SITE); } catch (e) { r.skip(`couldn't read the site's installer: ${e.message}`); }
  if (site) {
    const siteVersion = (site.toString('utf8').match(/^AGENTIC_WORKS_VERSION="([^"]*)"$/m) || [])[1];
    if (!siteVersion) r.fail(`the site's installer (${SITE}) names no version`);
    else if (siteVersion !== version) {
      r.skip(`the site's installer is ${siteVersion}'s: check that version to check it`);
    } else if (site.equals(installer)) r.ok(`the site's installer is this one (${SITE})`);
    else r.fail(`the site's installer is ${version}'s, but not this one`);
  }
  return version;
}

async function main(argv, write = (s) => process.stdout.write(s)) {
  const keep = argv.includes('--keep');
  const rest = argv.filter((a) => a !== '--keep');
  if (rest.length > 1 || (rest.length && !/^\d+\.\d+\.\d+$/.test(rest[0]))) { write(`${USAGE}\n`); return 2; }
  if (typeof fetch !== 'function') { write("Couldn't check: it needs Node.js 18 or later\n"); return 2; }
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-verify-'));
  const r = reporter(write);
  let version;
  try {
    version = await check({ version: rest[0], work, r, write });
  } catch (e) {
    if (!(e instanceof CantCheck)) throw e;
    write(`Couldn't check: ${e.message}\n`);
    return 2;
  } finally {
    if (keep) write(`Kept: ${work}\n`);
    else fs.rmSync(work, { recursive: true, force: true });
  }
  write(r.failed ? 'Something differs: see the lines marked FAIL.\n'
    : `Agentic Works ${version} is the public source at v${version}, with its locked npm packages.\n`);
  return r.failed ? 1 : 0;
}

main(process.argv.slice(2)).then((code) => { process.exitCode = code; },
  (e) => { process.stderr.write(`${e.stack || e}\n`); process.exitCode = 2; });
