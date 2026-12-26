'use strict';
// What a test file that loads ownTemp.js makes in the temp folder goes as it ends, and `make test`, which runs through
// it, fails when a test leaves something there (note 101, "Tests and packaging"). Each run here has a temp folder that
// holds one thing already, and what is in it afterwards is looked at.
require('./ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test');
const assert = require('node:assert');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const OWN = path.join(__dirname, 'ownTemp.js');
/** Code that makes a folder with a file in it, in the temp folder as the process has it: `dir`. */
const MAKE = `const fs = require('fs'), os = require('os'), path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'left-')); fs.writeFileSync(path.join(dir, 'f'), 'x');`;

const tempFolder = () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'own-'));
  fs.mkdirSync(path.join(temp, 'before'));
  return temp;
};
/** node run with `args`: its exit code, what it said, and what is in its temp folder then. */
function run(...args) {
  const temp = tempFolder();
  const r = spawnSync(process.execPath, args, { env: { ...process.env, TMPDIR: temp }, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr, left: fs.readdirSync(temp) };
}

test('a file that loads it: what it makes in the temp folder, and a program it starts, goes as it ends, however it ends', () => {
  const inner = `require('child_process').execFileSync(process.execPath, ['-e', ${JSON.stringify(MAKE + ' console.log(dir);')}], { encoding: 'utf8' }).trim()`;
  const code = (load, end) => `${load} ${MAKE} console.log(JSON.stringify([os.tmpdir(), dir, ${inner}])); ${end}`;
  const without = run('-e', code('', ''));
  assert.deepStrictEqual([without.code, without.left.length], [0, 3], 'without it both folders stay');
  for (const [end, exit] of [['', 0], ['process.exitCode = 4;', 4], ['process.exit(3);', 3], ['throw new Error("no");', 1]]) {
    const r = run('-e', code(`require(${JSON.stringify(OWN)});`, end));
    const [own, ...made] = JSON.parse(r.out);
    assert.ok(made.length === 2 && made.every((d) => path.dirname(d) === own), `both made in its own folder: ${own}, ${made}`);
    assert.deepStrictEqual([r.code, r.left, fs.existsSync(own)], [exit, ['before'], false], end || 'it ends by itself');
  }
});

test('its folder is in the temp folder, or in /tmp when that is as long as macOS\'s: a socket\'s path has some 100 characters at most', { skip: process.platform === 'win32' && 'there is no /tmp' }, (t) => {
  const short = fs.mkdtempSync('/tmp/own-'), long = path.join(short, 'as-long-as-macOSs-temp-folder-is');   // 15 and 48 characters
  t.after(() => fs.rmSync(short, { recursive: true, force: true }));
  fs.mkdirSync(long);
  const at = (temp) => path.dirname(spawnSync(process.execPath, ['-e', `require(${JSON.stringify(OWN)}); console.log(process.env.TMPDIR)`],
    { env: { ...process.env, TMPDIR: temp }, encoding: 'utf8' }).stdout.trim());
  assert.deepStrictEqual([at(short), at(long)], [short, '/tmp']);
});

test('a command run through it: its exit code is passed on; one that passes and leaves something fails, saying what', () => {
  const via = (code) => { const { code: exit, err, left } = run(OWN, process.execPath, '-e', code); return [exit, err, left]; };
  assert.deepStrictEqual(via(`${MAKE} fs.rmSync(dir, { recursive: true });`), [0, '', ['before']]);
  const cache = `require('fs').mkdirSync(require('os').tmpdir() + '/node-compile-cache');`;   // npm has Node keep one there
  assert.deepStrictEqual(via(cache), [0, '', ['before']]);
  assert.deepStrictEqual(via(`${MAKE} fs.mkdtempSync(path.join(os.tmpdir(), 'left-')); fs.writeFileSync(path.join(os.tmpdir(), 'notes.txt'), ''); ${cache}`),
    [1, 'Left in the temp folder by the tests: left-* (2), notes.txt. The test file that makes them loads test/ownTemp.js first.\n', ['before']]);
  assert.deepStrictEqual(via(`${MAKE} process.exitCode = 3;`), [3, '', ['before']], 'a command that fails says why itself');
  assert.deepStrictEqual(via(`${MAKE} process.kill(process.pid, 'SIGKILL');`), [1, '', ['before']]);
  const none = run(OWN, path.join(os.tmpdir(), 'no-such-command'));
  assert.deepStrictEqual([none.code, none.err.includes('ENOENT'), none.left], [1, true, ['before']]);
});

test('Ctrl-C ends the command, and what it had made goes too', { skip: process.platform === 'win32' && 'signals are POSIX' }, async () => {
  const temp = tempFolder();
  const p = spawn(process.execPath, [OWN, process.execPath, '-e', `${MAKE} console.log('up'); setTimeout(() => {}, 60000);`],
    { env: { ...process.env, TMPDIR: temp }, stdio: ['ignore', 'pipe', 'inherit'], detached: true });   // a group of its own, as a terminal's
  const ended = new Promise((resolve) => p.on('exit', (code) => resolve(code)));
  await new Promise((resolve) => p.stdout.once('data', resolve));
  process.kill(-p.pid, 'SIGINT');
  assert.deepStrictEqual([await ended, fs.readdirSync(temp)], [1, ['before']]);
});

test('make test runs every test through it', () => {
  const make = fs.readFileSync(path.join(__dirname, '..', 'Makefile'), 'utf8');
  assert.match(make, /^test:\n\t@?node test\/ownTemp\.js \$\(MAKE\) --no-print-directory test-each\n(?!\t)/m);
  // each part's packages first: one that can't be brought up to date stops the run
  assert.match(make, /^test-each:\n\t@for p in \$\(PARTS\); do \(cd \$\$p && npm install --silent\) \|\| exit 1; done\n\t@node test\/runAll\.js\n\tnode scripts\/build-manifest\.js --check\n(?!\t)/m);
});
