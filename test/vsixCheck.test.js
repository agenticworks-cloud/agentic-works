'use strict';
// scripts/vsix-check.js: what a .vsix may hold (note 119). Each case unpacks a .vsix by hand beside a scratch repo with
// real git; nothing here builds or reads a real .vsix.
process.env.GIT_CONFIG_GLOBAL = '/dev/null';
process.env.GIT_CONFIG_NOSYSTEM = '1';
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { makeRepo } = require('../.github/security-review/test/gitRepo');
const { strays, checkVsix } = require('../scripts/vsix-check');

const tmps = [];
process.on('exit', () => { for (const d of tmps) fs.rmSync(d, { recursive: true, force: true }); });

const README = 'See [the notes](docs/a.md).';
const FILES = { 'README.md': README, LICENSE: 'the licence\n', 'src/a.js': 'a();\n', 'parts/agents/src/voice.js': 'voice();\n',
  'parts/agents/audio/README.md': 'Audio.\n' };

/** A scratch repo, committed with FILES, and an empty folder for an unpacked .vsix. */
function scratch() {
  const r = makeRepo(FILES);
  r.commit('first');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vsix-check-test-'));
  tmps.push(dir);
  const put = (name, content) => {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  };
  return { r, dir, put };
}
/** What a good .vsix of FILES holds. */
function good({ put }) {
  put('extension/src/a.js', FILES['src/a.js']);
  put('extension/LICENSE.txt', FILES.LICENSE);
  put('extension/src/engine.js', FILES['parts/agents/src/voice.js']);
  put('extension/node_modules/x/index.js', 'x();\n');
  put('extension.vsixmanifest', '<PackageManifest/>');
  put('[Content_Types].xml', '<Types/>');
  put('extension/readme.md', 'See [the notes](https://github.com/acme/works/blob/HEAD/docs/a.md).');
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("tracked files, byte copies, npm packages and vsce's own are not strays", () => {
  const s = scratch();
  good(s);
  assert.deepStrictEqual(strays({ dir: s.dir, root: s.r.dir }), []);
});

test('a file git does not have is a stray, and so is a tracked file changed since HEAD', () => {
  const s = scratch();
  good(s);
  s.put('extension/notes.txt', 'notes\n');
  s.put('extension/src/a.js', 'a(); // edited\n');
  assert.deepStrictEqual(strays({ dir: s.dir, root: s.r.dir }), ['extension/notes.txt', 'extension/src/a.js']);
});

test("vsce's readme stands only while the package's README is tracked and unchanged", () => {
  const s = scratch();
  good(s);
  s.r.write('README.md', 'edited\n');
  assert.deepStrictEqual(strays({ dir: s.dir, root: s.r.dir }), ['extension/readme.md']);
  const audio = 'parts/agents/audio';
  assert.deepStrictEqual(strays({ dir: s.dir, root: s.r.dir, packageDir: audio }), [], "the root's README is not Audio's");
  s.r.write(`${audio}/README.md`, 'edited\n');
  assert.deepStrictEqual(strays({ dir: s.dir, root: s.r.dir, packageDir: audio }), ['extension/readme.md']);
  assert.deepStrictEqual(strays({ dir: s.dir, root: s.r.dir }), ['extension/readme.md']);
  // a README git doesn't track
  fs.rmSync(path.join(s.r.dir, audio, 'README.md'));
  s.r.git('rm', '-q', '--cached', `${audio}/README.md`);
  s.r.commit('untrack');
  assert.deepStrictEqual(strays({ dir: s.dir, root: s.r.dir, packageDir: audio }), ['extension/readme.md']);
});

test('anything else at the top is a stray', () => {
  const s = scratch();
  good(s);
  s.put('other.txt', 'other\n');
  assert.deepStrictEqual(strays({ dir: s.dir, root: s.r.dir }), ['other.txt']);
});

test('checkVsix unpacks with the extract it is given, and removes its folder', () => {
  const s = scratch();
  let at;
  const unpack = (vsix, dir) => {
    at = dir;
    assert.strictEqual(vsix, 'x.vsix');
    fs.mkdirSync(path.join(dir, 'extension'));
    fs.writeFileSync(path.join(dir, 'extension', 'notes.txt'), 'notes\n');
  };
  assert.deepStrictEqual(checkVsix('x.vsix', { root: s.r.dir, extract: unpack }), ['extension/notes.txt']);
  assert.ok(at && !fs.existsSync(at), 'the folder is gone');
  assert.throws(() => checkVsix('x.vsix', { root: s.r.dir, extract: (v, dir) => { at = dir; throw new Error('boom'); } }),
    /boom/);
  assert.ok(!fs.existsSync(at), 'the folder is gone after a throw too');
});

test('the CLI is silent for a clean .vsix, and names the strays, 20 at most, for another', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vsix-check-cli-'));
  tmps.push(dir);
  const zip = (name, files) => {
    const src = path.join(dir, `${name}-src`);
    for (const [f, c] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(src, f)), { recursive: true });
      fs.writeFileSync(path.join(src, f), c);
    }
    const out = path.join(dir, `${name}.vsix`);
    assert.strictEqual(spawnSync('zip', ['-q', '-r', out, '.'], { cwd: src }).status, 0);
    return out;
  };
  const cli = (vsix) => spawnSync('node', [path.join(__dirname, '..', 'scripts', 'vsix-check.js'), vsix], { encoding: 'utf8' });
  const clean = cli(zip('clean', { 'extension.vsixmanifest': '<PackageManifest/>', 'extension/node_modules/x/i.js': 'x\n' }));
  assert.deepStrictEqual([clean.status, clean.stdout, clean.stderr], [0, '', '']);
  const many = {};
  for (let i = 0; i < 22; i++) many[`extension/stray-${String(i).padStart(2, '0')}.txt`] = `stray ${i} ${Math.random()}\n`;
  const bad = cli(zip('bad', many));
  const out = bad.stderr.trim().split('\n');
  assert.strictEqual(bad.status, 1);
  assert.match(out[0], /bad\.vsix holds 22 file\(s\) that are neither tracked by git, a copy of one, nor an npm package's:$/);
  assert.deepStrictEqual(out.slice(1, 21), Object.keys(many).slice(0, 20));
});

for (const [name, fn] of tests) {
  fn();
  console.log(`ok - ${name}`);
}
console.log('vsixCheck.test.js passed');
