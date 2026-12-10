'use strict';
// Agentic Works is public and generic: no tracked file names the company whose installer layers on top of it (its name, its
// hosts, its repos, its models, its app ids). The names are in a file git does not track, in the clone's git folder
// (note 119); a clone without it skips. .superpowers/ (working notes, not shipped) and node_modules are left out.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { namesFile, readNames } = require('./privateNames');

const root = path.join(__dirname, '..');
const names = readNames(root);
if (!names) {
  console.log(`noCompanyNames.test.js skipped: no names file at ${namesFile(root)} (note 119)`);
  process.exit(0);
}
const PATTERNS = names.company.patterns;

/** Each hit in `text`: where, and a little around it. */
function hits(text) {
  const out = [];
  for (const re of PATTERNS) {
    for (const m of text.matchAll(re)) out.push({ at: m.index, around: text.slice(Math.max(0, m.index - 20), m.index + 20).replace(/\s+/g, ' ') });
  }
  return out;
}

// the patterns find what they are meant to (or the scan below proves nothing)
names.company.match.forEach((t, i) => assert.ok(hits(t).length >= 1, `company.match[${i}] has a hit`));
names.company.noMatch.forEach((t, i) => assert.deepStrictEqual(hits(t), [], `company.noMatch[${i}] has no hit`));

const ls = spawnSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' });
assert.strictEqual(ls.status, 0, `git ls-files failed: ${ls.stderr}`);
const files = ls.stdout.split('\0').filter(Boolean)
  .filter((f) => !f.startsWith('.superpowers/') && !f.split('/').includes('node_modules'));
assert.ok(files.includes('README.md') && files.includes('parts/agents/src/gateway.js'), 'the scan sees the tracked files');

const found = [];
for (const f of files) {
  let buf;
  try { buf = fs.readFileSync(path.join(root, f)); } catch (_) { continue; }   // tracked, but deleted in the tree
  if (buf.includes(0)) continue;                                              // binary (an icon)
  const text = buf.toString('utf8');
  for (const h of hits(text)) found.push(`${f}:${text.slice(0, h.at).split('\n').length}: …${h.around}…`);
}
assert.deepStrictEqual(found, [], 'company-specific mentions in tracked files');
console.log(`noCompanyNames.test.js passed (${files.length} files)`);
