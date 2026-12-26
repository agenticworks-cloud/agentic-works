'use strict';
// The settings a Claude Code process is started with (src/settingsFile.js): where they hold a key or a token, a file only
// the user can read, whose path is given in their place and which goes with the process; else the settings themselves.
const assert = require('assert');
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { privateSettings, clearLeftovers, dropAll } = require('../src/settingsFile');

/** A home of the test's own from here on, and the folder there for these files, which isn't made yet. */
const newHome = () => {
  process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'settings-file-'));
  return path.join(process.env.HOME, '.cache', 'agentic-works', 'launches');
};
const names = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []);
const mode = (f) => fs.statSync(f).mode & 0o777;
const KEY = { env: { ANTHROPIC_API_KEY: 'sk-ant-acme', ANTHROPIC_BASE_URL: '' }, apiKeyHelper: '' };

// no key in them: the settings as they are, and nothing written
{
  const dir = newHome();
  for (const settings of [null, undefined, {}, { env: {} }, { hooks: {} }, { env: { ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '', CLAUDE_CODE_OAUTH_TOKEN: '', ANTHROPIC_MODEL: 'opus' }, apiKeyHelper: '' }]) {
    const own = privateSettings(settings);
    assert.strictEqual(own.settings, settings, JSON.stringify(settings));
    own.drop();
  }
  assert.strictEqual(fs.existsSync(dir), false);
}

// any of the three that sign in: a file, in a folder made for them, each the user's alone; named for this process
for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN']) {
  const dir = newHome(), settings = { env: { [k]: 'a-secret', ANTHROPIC_MODEL: 'opus' }, apiKeyHelper: '', hooks: { Stop: [] } };
  const own = privateSettings(settings);
  assert.strictEqual(path.dirname(own.settings), dir, k);
  assert.ok(new RegExp(`^${process.pid}-[0-9a-f]{12,}\\.json$`).test(path.basename(own.settings)), own.settings);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(own.settings, 'utf8')), settings, 'all of them, not the key alone');
  if (process.platform !== 'win32') assert.deepStrictEqual([mode(own.settings), mode(dir)], [0o600, 0o700]);
  own.drop();
  assert.deepStrictEqual(names(dir), [], 'gone with the process');
  own.drop();   // twice: no harm
}

// one for each process: a drop takes its own; as the window closes, all that are left, and nobody else's
{
  const dir = newHome(), a = privateSettings(KEY), b = privateSettings(KEY), c = privateSettings(KEY);
  assert.strictEqual(new Set([a.settings, b.settings, c.settings]).size, 3);
  a.drop();
  assert.deepStrictEqual(names(dir), [b, c].map((x) => path.basename(x.settings)).sort());
  fs.writeFileSync(path.join(dir, '11-0a0a0a0a0a0a.json'), '{}');
  dropAll();
  assert.deepStrictEqual(names(dir), ['11-0a0a0a0a0a0a.json']);
}

// one that can't be removed as its process ends, held by another program say: no error, and it goes as the window closes
{
  const dir = newHome(), own = privateSettings(KEY), rm = fs.rmSync;
  fs.rmSync = () => { throw new Error('EBUSY: resource busy or locked'); };
  try { own.drop(); } finally { fs.rmSync = rm; }
  assert.deepStrictEqual(names(dir), [path.basename(own.settings)]);
  dropAll();
  assert.deepStrictEqual(names(dir), []);
}

// a file that can't be written: said by a throw, so nothing starts without its key; and none is left half written
{
  newHome(); fs.writeFileSync(path.join(process.env.HOME, '.cache'), 'not a folder');
  assert.throws(() => privateSettings(KEY), /^Error: the settings file with its key could not be written: E/);
  const dir = newHome(), write = fs.writeFileSync;
  fs.writeFileSync = (f) => { write(f, '{"env":{"ANTHROPIC_'); throw new Error('ENOSPC: no space left on device'); };
  try { assert.throws(() => privateSettings(KEY), /could not be written: ENOSPC/); } finally { fs.writeFileSync = write; }
  assert.deepStrictEqual(names(dir), []);
}

// as a window starts: the files of windows that are gone. Not a live window's, nor one just written, whose window may be
// on another machine with this home, where its process isn't seen; nor this process's own. One with this process's id that
// it didn't make is an older process's
{
  const dir = newHome(), own = privateSettings(KEY), an = (minutes) => new Date(Date.now() - minutes * 60000);
  const put = (f, at) => { const file = path.join(dir, f); fs.writeFileSync(file, '{}'); fs.utimesSync(file, at, at); };
  put('11-0a0a0a0a0a0a.json', an(60)); put('22-0b0b0b0b0b0b.json', an(60)); put('33-0c0c0c0c0c0c.json', an(1));
  put(`${process.pid}-0d0d0d0d0d0d.json`, an(60)); put('notes.json', an(60)); put('44-0e0e0e0e0e0e.json.bak', an(60));
  fs.utimesSync(own.settings, an(60), an(60));
  clearLeftovers({ alive: (pid) => pid === 22 || pid === process.pid });
  assert.deepStrictEqual(names(dir), ['22-0b0b0b0b0b0b.json', '33-0c0c0c0c0c0c.json', '44-0e0e0e0e0e0e.json.bak', 'notes.json', path.basename(own.settings)].sort());
  own.drop();
  clearLeftovers({ alive: () => true });
  assert.deepStrictEqual(names(dir), ['22-0b0b0b0b0b0b.json', '33-0c0c0c0c0c0c.json', '44-0e0e0e0e0e0e.json.bak', 'notes.json']);
  // with nothing said of which are there, the system is asked: this test's parent runs, a process that has ended doesn't
  const ended = spawnSync(process.execPath, ['-e', '']).pid, left = newHome(), there = path.join(left, `${process.ppid}-0f0f0f0f0f0f.json`);
  fs.mkdirSync(left, { recursive: true });
  for (const f of [there, path.join(left, `${ended}-0f0f0f0f0f0f.json`)]) { fs.writeFileSync(f, '{}'); fs.utimesSync(f, an(60), an(60)); }
  clearLeftovers();
  assert.deepStrictEqual(names(left), [path.basename(there)]);
  // in a home it is given, and with no wait, as Agentic Works is uninstalled: no later window would remove a newer one, nor
  // one whose time is still to come, by the clock of another machine with this home
  const other = process.env.HOME; newHome();
  fs.writeFileSync(path.join(left, `${ended}-0a0b0c0d0e0f.json`), '{}'); fs.utimesSync(path.join(left, `${ended}-0a0b0c0d0e0f.json`), an(-1), an(-1));
  clearLeftovers({ home: other });
  assert.deepStrictEqual(names(left), [`${ended}-0a0b0c0d0e0f.json`, path.basename(there)].sort(), 'just written');
  clearLeftovers({ home: other, wait: 0 });
  assert.deepStrictEqual(names(left), [path.basename(there)]);
  newHome(); clearLeftovers();   // no folder yet: nothing to do
}

// two windows starting at once: a file the other one has just removed is no error, and the next one still goes
{
  const dir = newHome(), old = new Date(Date.now() - 60 * 60000), stat = fs.statSync;
  fs.mkdirSync(dir, { recursive: true });
  for (const f of ['11-0a0a0a0a0a0a.json', '12-0a0a0a0a0a0a.json'].map((n) => path.join(dir, n))) { fs.writeFileSync(f, '{}'); fs.utimesSync(f, old, old); }
  let removed = '';
  fs.statSync = (f) => { if (!removed) { removed = f; fs.rmSync(f); } return stat(f); };
  try { clearLeftovers({ alive: () => false }); } finally { fs.statSync = stat; }
  assert.deepStrictEqual([!!removed, names(dir)], [true, []]);
}

console.log('settingsFile tests passed');
