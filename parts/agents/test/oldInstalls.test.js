'use strict';
// Where an older place's code index and voice models are, from the carry-over's record (src/oldInstalls.js), against
// temporary homes: nothing here reads or writes the real one.
process.exitCode = 1;
const assert = require('assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { oldModels } = require('../src/oldInstalls');

const tmp = [];
const mk = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-oldinstalls-')); tmp.push(d); return d; };
process.on('exit', () => { for (const d of tmp) fs.rmSync(d, { recursive: true, force: true }); });
const record = (home, body) => {
  const file = path.join(home, '.local', 'share', 'agentic-works', 'carried-over.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof body === 'string' ? body : JSON.stringify(body));
};

// oldModels reads the record
{
  const home = mk(); const cm = path.join(mk(), 'models'), vm = path.join(mk(), 'models');
  fs.mkdirSync(cm); fs.mkdirSync(vm);
  record(home, { version: 1, carried: {}, installs: { codeindex: { models: cm }, voice: { models: vm } } });
  assert.deepStrictEqual([oldModels('codeindex', home), oldModels('voice', home)], [cm, vm]);
  assert.strictEqual(oldModels('other', home), null, 'a kind the record does not know');
  record(home, { version: 1, carried: {}, installs: { voice: { models: vm } } });
  assert.deepStrictEqual([oldModels('codeindex', home), oldModels('voice', home)], [null, vm], 'only the kind the old place had');
}

// no record, or a folder that's gone: null
{
  const home = mk();
  assert.strictEqual(oldModels('voice', home), null, 'no record');
  record(home, '{ broken'); assert.strictEqual(oldModels('voice', home), null, 'a record that cannot be read');
  record(home, { version: 1, carried: {} }); assert.strictEqual(oldModels('voice', home), null, 'a record with no installs');
  record(home, { version: 1, carried: {}, installs: { voice: { models: path.join(home, 'gone') } } });
  assert.strictEqual(oldModels('voice', home), null, 'the folder is gone');
  const file = path.join(home, 'afile'); fs.writeFileSync(file, '');
  record(home, { version: 1, carried: {}, installs: { voice: { models: file } } });
  assert.strictEqual(oldModels('voice', home), null, 'not a folder');
  record(home, { version: 1, carried: {}, installs: { voice: {} } });
  assert.strictEqual(oldModels('voice', home), null, 'no models named');
}
process.exitCode = 0;
console.log('OLD INSTALLS OK');
