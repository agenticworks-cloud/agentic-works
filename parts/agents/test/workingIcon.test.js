'use strict';
// A working tab's icon (src/workingIcon.js): a copy of the company's working icon (the company file's icons.working)
// each time a tab starts drawing, so the drawing starts over, in the Agents part's own storage; the last drawing tab's
// stop removes it, and a window's start removes the copies of windows that are gone.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { workingIcons, isAlive } = require('../src/workingIcon');

const LIGHT = '<svg><!-- drawn in black --></svg>\n', DARK = '<svg><!-- drawn in white --></svg>\n';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-working-icon-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
fs.writeFileSync(path.join(tmp, 'drawn-black.svg'), LIGHT);
fs.writeFileSync(path.join(tmp, 'drawn-white.svg'), DARK);
const working = { light: path.join(tmp, 'drawn-black.svg'), dark: path.join(tmp, 'drawn-white.svg') };
const read = (f) => fs.readFileSync(f, 'utf8');
let n = 0;
/** A folder for the copies that isn't there yet, as in a first start. */
const folder = () => path.join(tmp, `storage${n++}`, 'working-icons');

// each copy is a new pair, named for this process, in a folder made for them; a pair dropped is removed
{
  const dir = folder(), w = workingIcons({ dir, pid: 4242 });
  const a = w.copy(working), b = w.copy(working);
  for (const p of [a, b]) {
    assert.deepStrictEqual([path.dirname(p.light), path.dirname(p.dark)], [dir, dir]);
    const m = /^4242-(\d+)-light\.svg$/.exec(path.basename(p.light));
    assert.ok(m, p.light);
    assert.strictEqual(path.basename(p.dark), `4242-${m[1]}-dark.svg`);
  }
  assert.notStrictEqual(a.light, b.light, 'each copy a new name, so VS Code starts the drawing over');
  assert.deepStrictEqual([read(a.light), read(a.dark)], [LIGHT, DARK]);
  w.drop(a);
  assert.deepStrictEqual(fs.readdirSync(dir).sort(), [path.basename(b.dark), path.basename(b.light)].sort());
  w.drop(a); w.drop(null);   // a pair gone already, or none: no harm
  w.dropAll();
  assert.deepStrictEqual(fs.readdirSync(dir), [], 'as the window closes, every copy it made');
}

// one file for both themes: two copies of it
{
  const c = workingIcons({ dir: folder(), pid: 7 }).copy({ light: working.dark, dark: working.dark });
  assert.deepStrictEqual([read(c.light), read(c.dark)], [DARK, DARK]);
}

// a pair that can't be made: null, said once, and nothing left behind
{
  const dir = folder(), log = [], w = workingIcons({ dir, pid: 7, log: (l) => log.push(l) });
  assert.strictEqual(w.copy({ light: working.light, dark: path.join(tmp, 'gone.svg') }), null);
  assert.strictEqual(log.length, 1, JSON.stringify(log));
  assert.ok(/gone\.svg/.test(log[0]), log[0]);
  assert.deepStrictEqual(fs.readdirSync(dir), []);
}

// two in one process (the tests' many windows) never use one name
{
  const dir = folder(), one = workingIcons({ dir, pid: 5 }), two = workingIcons({ dir, pid: 5 });
  const a = one.copy(working), b = two.copy(working);
  assert.notStrictEqual(a.light, b.light);
  one.dropAll();
  assert.deepStrictEqual(fs.readdirSync(dir).sort(), [path.basename(b.dark), path.basename(b.light)].sort(), 'only its own copies');
}

// as a window starts: the copies of windows that are gone are removed; a live window's, its own, and other files stay
{
  const dir = folder();
  fs.mkdirSync(dir, { recursive: true });
  const names = ['11-1-light.svg', '11-1-dark.svg', '22-3-light.svg', '22-3-dark.svg', '7-1-light.svg', 'notes.txt', '33-x-light.svg'];
  for (const f of names) fs.writeFileSync(path.join(dir, f), 'x');
  const asked = [];
  workingIcons({ dir, pid: 7, alive: (pid) => { asked.push(pid); return pid === 22; } }).clearLeftovers();
  assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['22-3-dark.svg', '22-3-light.svg', '33-x-light.svg', '7-1-light.svg', 'notes.txt']);
  assert.ok(!asked.includes(7), 'its own are never asked about');
  workingIcons({ dir: folder(), pid: 7 }).clearLeftovers();   // no folder yet: nothing to do, nothing thrown
}

// whether a window's process is still there
{
  assert.strictEqual(isAlive(process.pid), true);
  const ended = spawnSync(process.execPath, ['-e', '']).pid;
  assert.strictEqual(isAlive(ended), false, 'a process that has ended');
}

console.log('workingIcon tests passed');
