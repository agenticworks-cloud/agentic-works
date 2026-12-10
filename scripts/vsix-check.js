#!/usr/bin/env node
'use strict';
// What a .vsix may hold (note 119). vsce builds it from the working tree, filtered only by .vscodeignore, so a file git
// ignores, or a tracked one edited since, could go public in a release. This checks an unpacked .vsix: each file is
// vsce's own, an npm package's, or the bytes of a file in HEAD's tree. Run by make release, by Agentic Works Audio's
// build (scripts/audio-release.js) and by make test-package.
//   node scripts/vsix-check.js <vsix> [<packageDir>]   silent and 0 when there is no stray; else the names (never their
//   content) on stderr, and 1. `root` is the repo the script runs in; packageDir, the folder the .vsix was built in.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SHOWN = 20;
const BIG = 1 << 28;

/** git in `root`; its stdout, else an Error with git's message. */
function git(root, args, input) {
  const r = spawnSync('git', args, { cwd: root, input, encoding: 'utf8', maxBuffer: BIG });
  if (r.error || r.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${r.error ? r.error.message : (r.stderr || '').trim()}`);
  }
  return r.stdout;
}

/** The files under `dir`, names relative to it and `/`-separated; anything that is no plain file or folder (a link) too. */
function listFiles(dir, rel = '') {
  const found = [];
  for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const name = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) found.push(...listFiles(dir, name));
    else found.push(name);
  }
  return found;
}

/** The files under `dir` that are none of: vsce's own at the top; an npm package's (a node_modules folder in the path);
 *  vsce's copy of the package's README or CHANGELOG while that is tracked and unchanged; a byte copy of a file in HEAD's
 *  tree. Sorted. */
function strays({ dir, root, packageDir = '.' }) {
  const files = listFiles(dir).filter((f) => !f.split('/').includes('node_modules')
    && f !== 'extension.vsixmanifest' && f !== '[Content_Types].xml');
  // a name with a line break can't go through --stdin-paths: it is a stray
  const hashable = files.filter((f) => !/[\r\n]/.test(f));
  const hashes = new Map();
  if (hashable.length) {
    const out = git(root, ['hash-object', '--no-filters', '--stdin-paths'],
      hashable.map((f) => `${path.join(dir, f)}\n`).join('')).split('\n');
    hashable.forEach((f, i) => hashes.set(f, out[i]));
  }
  const tree = new Map();   // path -> blob id, in HEAD
  for (const entry of git(root, ['ls-tree', '-r', '-z', 'HEAD']).split('\0').filter(Boolean)) {
    const tab = entry.indexOf('\t');
    tree.set(entry.slice(tab + 1), entry.slice(0, tab).split(' ')[2]);
  }
  const blobs = new Set(tree.values());
  /** Whether the package's `name` is tracked and as in HEAD. */
  const unchanged = (name) => {
    const rel = path.posix.join(packageDir.split(path.sep).join('/'), name);
    const file = path.join(root, rel);
    if (!tree.has(rel) || !fs.existsSync(file)) return false;
    return git(root, ['hash-object', '--no-filters', '--', file]).trim() === tree.get(rel);
  };
  const vsceCopies = new Set();
  if (unchanged('README.md')) vsceCopies.add('extension/readme.md');
  if (unchanged('CHANGELOG.md')) vsceCopies.add('extension/changelog.md');
  return files.filter((f) => !vsceCopies.has(f) && !blobs.has(hashes.get(f))).sort();
}

/** Unpacks `vsix` into `dir`; an Error when unzip can't. */
function extract(vsix, dir) {
  const r = spawnSync('unzip', ['-q', '-o', vsix, '-d', dir], { encoding: 'utf8' });
  if (r.error || r.status !== 0) throw new Error(`couldn't unpack ${vsix}`);
}

/** The strays of `vsix`, unpacked into a temp folder (by `unpack`) that is removed whatever happens. */
function checkVsix(vsix, { root, packageDir = '.', extract: unpack = extract }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vsix-check-'));
  try {
    unpack(vsix, dir);
    return strays({ dir, root, packageDir });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function main(argv) {
  const [vsix, packageDir] = argv;
  if (!vsix || argv.length > 2) {
    process.stderr.write('usage: node scripts/vsix-check.js <vsix> [<packageDir>]\n');
    return 2;
  }
  let found;
  try {
    found = checkVsix(vsix, { root: path.join(__dirname, '..'), packageDir });
  } catch (e) {
    process.stderr.write(`${e.message}\n`);
    return 1;
  }
  if (!found.length) return 0;
  const more = found.length > SHOWN ? [`... and ${found.length - SHOWN} more`] : [];
  process.stderr.write([`${vsix} holds ${found.length} file(s) that are neither tracked by git, a copy of one, nor an npm `
    + "package's:", ...found.slice(0, SHOWN), ...more].join('\n') + '\n');
  return 1;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { strays, extract, checkVsix };
