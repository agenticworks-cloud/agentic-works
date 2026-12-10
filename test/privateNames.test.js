'use strict';
process.env.GIT_CONFIG_GLOBAL = '/dev/null';
process.env.GIT_CONFIG_NOSYSTEM = '1';
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { namesFile, readNames } = require('./privateNames');

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-names-test-'));
const dir = path.join(tmp, 'repo');
const wt = path.join(tmp, 'wt');

try {
  fs.mkdirSync(dir);
  git(dir, 'init', '-q');
  git(dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'one');
  const file = path.join(fs.realpathSync(dir), '.git', 'info', 'private-names.json');
  const write = (text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
  const good = {
    company: { patterns: [{ source: 'acme', flags: 'gi' }], match: ['see ACME here'], noMatch: ['example'] },
    oldName: { patterns: [{ source: 'old(?!er)', flags: 'gi' }], match: ['OLD'], noMatch: ['older'] },
  };

  // no names file: null
  assert.strictEqual(namesFile(dir), file);
  assert.strictEqual(readNames(dir), null);

  // a names file: its groups, the patterns compiled with their flags
  write(JSON.stringify(good));
  const names = readNames(dir);
  assert.ok(names.company.patterns[0] instanceof RegExp);
  assert.strictEqual(names.company.patterns[0].source, 'acme');
  assert.strictEqual(names.company.patterns[0].flags, 'gi');
  assert.strictEqual(names.oldName.patterns[0].source, 'old(?!er)');
  assert.deepStrictEqual(names.company.match, ['see ACME here']);
  assert.deepStrictEqual(names.company.noMatch, ['example']);
  assert.deepStrictEqual(names.oldName.match, ['OLD']);
  assert.deepStrictEqual(names.oldName.noMatch, ['older']);

  // a worktree reads its clone's file
  git(dir, 'worktree', 'add', '-q', wt, '-b', 'side');
  assert.strictEqual(namesFile(wt), file);
  assert.deepStrictEqual(readNames(wt), names);

  // a broken names file fails; it never skips
  write('not json');
  assert.throws(() => readNames(dir), 'not json');
  write(JSON.stringify({ company: good.company }));
  assert.throws(() => readNames(dir), 'no oldName');
  write(JSON.stringify({ ...good, oldName: { ...good.oldName, patterns: [{ source: '(', flags: 'g' }] } }));
  assert.throws(() => readNames(dir), 'a pattern that does not compile');
  write(JSON.stringify({ ...good, company: { ...good.company, match: 'x' } }));
  assert.throws(() => readNames(dir), 'match not a list');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log('privateNames.test.js passed');
