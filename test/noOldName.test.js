'use strict';
// The extension is Agentic Works. Its earlier working name appears in no tracked file: not in a path, not in a line.
// The name is in a file git does not track, in the clone's git folder (note 119); a clone without it skips.
// .superpowers/ (working notes, not shipped), node_modules and docs/superpowers/plans/ (plans are deleted when their
// work merges) are left out.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { namesFile, readNames } = require('./privateNames');

const root = path.join(__dirname, '..');
const names = readNames(root);
if (!names) {
  console.log(`noOldName.test.js skipped: no names file at ${namesFile(root)} (note 119)`);
  process.exit(0);
}
const PATTERNS = names.oldName.patterns;

/** Line numbers (1-based) in `text` where the old name appears. */
function lines(text) {
  const out = [];
  for (const re of PATTERNS) for (const m of text.matchAll(re)) out.push(text.slice(0, m.index).split('\n').length);
  return out;
}

// the patterns find what they are meant to (or the scan below proves nothing)
names.oldName.match.forEach((t, i) => assert.ok(lines(t).length >= 1, `oldName.match[${i}] has a hit`));
names.oldName.noMatch.forEach((t, i) => assert.deepStrictEqual(lines(t), [], `oldName.noMatch[${i}] has no hit`));

const ls = spawnSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' });
assert.strictEqual(ls.status, 0, `git ls-files failed: ${ls.stderr}`);
const files = ls.stdout.split('\0').filter(Boolean)
  .filter((f) => !f.startsWith('.superpowers/') && !f.startsWith('docs/superpowers/plans/') && !f.split('/').includes('node_modules'));
assert.ok(files.includes('README.md') && files.includes('Makefile'), 'the scan sees the tracked files');

const found = [];
for (const f of files) {
  if (lines(f).length) found.push(f);
  let buf;
  try { buf = fs.readFileSync(path.join(root, f)); } catch (_) { continue; }   // tracked, but deleted in the tree
  if (buf.includes(0)) continue;                                              // binary (an icon)
  for (const n of lines(buf.toString('utf8'))) found.push(`${f}:${n}`);
}
assert.deepStrictEqual(found, [], 'the old name in tracked files');
console.log(`noOldName.test.js passed (${files.length} files)`);
