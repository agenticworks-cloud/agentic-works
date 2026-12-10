'use strict';
// The record of folders not on GitHub yet: which owner row each belongs to; and the name check for New Folder….
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeMemento } = require('./stubs.js');
const { createNewFolders, checkName, listFolders } = require('../src/newFolders.js');

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gannet-nf-'));
  try {
    const nf = createNewFolders({ memento: makeMemento() });
    await nf.add({ path: '/w/a', owner: 'contoso', account: 'contoso-sean' });
    await nf.add({ path: '/v/a', owner: 'CONTOSO', account: 'contoso-sean' });
    assert.deepStrictEqual(nf.forRow('contoso', 'CONTOSO-SEAN').map((r) => r.path), ['/w/a', '/v/a'], 'owner and account match without case');
    await nf.move('/w/a', { owner: 'bpmn2', account: 'seanahn' });
    assert.deepStrictEqual(nf.forRow('bpmn2', 'seanahn').map((r) => r.path), ['/w/a']);
    assert.deepStrictEqual(nf.forRow('contoso', 'contoso-sean').map((r) => r.path), ['/v/a']);
    await nf.forget('/v/a');
    assert.deepStrictEqual(nf.list().map((r) => r.path), ['/w/a']);
    await nf.add({ path: '/w/a', owner: 'contoso', account: 'contoso-sean' });
    assert.strictEqual(nf.list().length, 1, 'adding a recorded path replaces it');
    assert.deepStrictEqual(nf.list()[0], { path: '/w/a', owner: 'contoso', account: 'contoso-sean' });

    // names: one folder name; Review Focus 3
    for (const n of ['my thing', '.env-x', 'café']) assert.deepStrictEqual(checkName(tmp, n), { ok: true, adopt: false }, n);
    for (const n of ['', '.', '..', 'a/b', 'a\\b']) {
      const r = checkName(tmp, n);
      assert.strictEqual(r.ok, false, JSON.stringify(n));
      assert.ok(r.message, 'says why: ' + JSON.stringify(n));
    }
    fs.mkdirSync(path.join(tmp, 'old'));
    assert.deepStrictEqual(checkName(tmp, 'old'), { ok: true, adopt: true }, 'an existing folder is adopted');
    fs.writeFileSync(path.join(tmp, 'f.txt'), 'x');
    assert.strictEqual(checkName(tmp, 'f.txt').ok, false, 'a file');
    fs.mkdirSync(path.join(tmp, 'gh', '.git'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'gh', '.git', 'config'), '[remote "origin"]\n\turl = https://github.com/contoso/x.git\n');
    const r = checkName(tmp, 'gh');
    assert.strictEqual(r.ok, false, 'already a GitHub clone');
    assert.ok(/contoso\/x/.test(r.message), r.message);

    // the folders already there, listed under the name box (Sean, 2026-12-01): by name in any case, dot folders and
    // files left out, a link to a folder kept; each says what it is
    fs.mkdirSync(path.join(tmp, '.hidden'));
    fs.mkdirSync(path.join(tmp, 'Beta'));
    fs.mkdirSync(path.join(tmp, 'mine'));
    fs.symlinkSync(path.join(tmp, 'old'), path.join(tmp, 'linked'));
    fs.symlinkSync(path.join(tmp, 'f.txt'), path.join(tmp, 'linked-file'));
    const listed = listFolders(tmp, [{ path: path.join(tmp, 'mine'), owner: 'contoso', account: 'contoso-sean' }]);
    assert.deepStrictEqual(listed, [
      { name: 'Beta', kind: 'plain' },
      { name: 'gh', kind: 'clone', full: 'contoso/x' },
      { name: 'linked', kind: 'plain' },
      { name: 'mine', kind: 'recorded', owner: 'contoso' },
      { name: 'old', kind: 'plain' },
    ]);
    assert.deepStrictEqual(listFolders(path.join(tmp, 'no-such')), [], 'a directory not there lists nothing');
    console.log('NEWFOLDERS OK');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
