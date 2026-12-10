'use strict';
// The names the tests keep out of tracked files live in a file git does not track, in the clone's git folder
// (info/private-names.json, note 119). Errors here name the group and the index, never a name.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const GROUPS = ['company', 'oldName'];

/** Absolute path of the names file in the git folder shared by `root` and its worktrees. */
function namesFile(root) {
  const common = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: root, encoding: 'utf8' }).trim();
  return path.join(path.resolve(root, common), 'info', 'private-names.json');
}

const isStrings = (v) => Array.isArray(v) && v.every((s) => typeof s === 'string');

function group(data, name) {
  const g = data && data[name];
  if (!g || typeof g !== 'object') throw new Error(`names file: group ${name} is missing`);
  if (!Array.isArray(g.patterns)) throw new Error(`names file: ${name}.patterns is not a list`);
  if (!isStrings(g.match)) throw new Error(`names file: ${name}.match is not a list of strings`);
  if (!isStrings(g.noMatch)) throw new Error(`names file: ${name}.noMatch is not a list of strings`);
  const patterns = g.patterns.map((p, i) => {
    if (!p || typeof p.source !== 'string' || typeof p.flags !== 'string') {
      throw new Error(`names file: ${name}.patterns[${i}] needs a source and flags`);
    }
    try { return new RegExp(p.source, p.flags); } catch (_) { throw new Error(`names file: ${name}.patterns[${i}] does not compile`); }
  });
  return { patterns, match: g.match, noMatch: g.noMatch };
}

/** The groups in the names file, or null when there is no such file. Throws when the file is not as described. */
function readNames(root) {
  const file = namesFile(root);
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  let data;
  try { data = JSON.parse(text); } catch (_) { throw new Error('names file: not JSON'); }
  return Object.fromEntries(GROUPS.map((n) => [n, group(data, n)]));
}

module.exports = { namesFile, readNames };
