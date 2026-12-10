'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const R = require('../src/renaming.js');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rename-'));
const ws = path.join(home, 'ws');
const a = path.join(ws, 'notes', 'a.txt'), b = path.join(ws, 'notes', 'b.txt');
const copy = path.join(ws, 'group', 'perch'), nf = path.join(ws, 'new1'), nested = path.join(ws, 'nested'), inner = path.join(ws, 'opened', 'inner');
for (const d of [path.join(ws, 'notes'), copy, nf, nested, inner]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(a, 'a'); fs.writeFileSync(b, 'b');
const rules = { roots: [ws], home, keep: [], known: { copies: [copy], newFolders: [nf], workspaces: [ws, nested], windowFolders: [inner] } };
try {
  assert.strictEqual(R.NOT_RENAMED, "VS Code didn't rename it.");
  assert.deepStrictEqual(R.checkRename(a, 'c.txt', rules), { ok: true, message: null });
  assert.deepStrictEqual(R.checkRename(a, 'a.txt', rules), { ok: true, message: null, same: true });
  assert.strictEqual(R.checkRename(a, 'A.txt', rules).ok, true, 'Review Focus 4: a case-only rename');
  assert.deepStrictEqual(R.checkRename(a, 'b.txt', rules), { ok: false, message: 'b.txt is already taken in this folder.' });
  assert.deepStrictEqual(['', '  ', 'x/y', '.', '..'].map((n) => R.checkRename(a, n, rules).message),
    ['Type a name.', 'Type a name.', "A name can't contain /.", '"." can\'t be a name.', '".." can\'t be a name.']);
  assert.strictEqual(R.checkRename(a, 'x\\y', rules, 'win32').message, "A name can't contain / or \\.");
  assert.strictEqual(R.checkRename(a, 'x\\y', rules, 'linux').ok, true);
  assert.deepStrictEqual([copy, path.dirname(copy), nf, nested, inner, path.dirname(inner)].map((p) => R.checkRename(p, 'z', rules).message), [
    "Can't rename: it is a local copy Repos lists.", "Can't rename: it holds a local copy Repos lists.", "Can't rename: it is a new folder Repos lists.",
    "Can't rename: it is a listed workspace.", "Can't rename: it is open in this window.", "Can't rename: it holds a folder open in this window."]);
  assert.strictEqual(R.checkRename('/etc/hosts', 'z', rules).message, "Can't rename: /etc/hosts is not in a workspace.");
  assert.strictEqual(R.checkRename(home, 'z', { ...rules, roots: [path.dirname(home)] }).message, "Can't rename: ~ holds your home folder.");
  assert.deepStrictEqual([R.whyNot(path.join(ws, 'gone.txt'), path.join(ws, 'g2.txt')), R.whyNot(a, b), R.whyNot(a, path.join(ws, 'notes', 'c.txt'))],
    ['It is not there any more.', 'b.txt is already taken in this folder.', null]);
  // not as root: a folder that can't be written
  fs.chmodSync(path.join(ws, 'notes'), 0o555);
  if (process.getuid && process.getuid() !== 0) assert.strictEqual(R.whyNot(a, path.join(ws, 'notes', 'c.txt')), 'No permission to rename it.');
  fs.chmodSync(path.join(ws, 'notes'), 0o755);
  console.log('renaming ok');
} finally {
  fs.chmodSync(path.join(ws, 'notes'), 0o755);
  fs.rmSync(home, { recursive: true, force: true });
}
