'use strict';
// The AI activity bar icon (src/barIcon.js): media/ai.svg holds the company's mark (the company file's icons.ai), else
// the bird (media/perch.svg); only an installed Agentic Works' folder is written, never its source's.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { setBarIcon, syncBarIcon } = require('../src/barIcon');

const BIRD = '<svg><!-- the bird --></svg>\n', MARK = '<svg><!-- Acme Works\' mark --></svg>\n';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-bar-icon-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
/** A part's folder as it is installed: media/perch.svg, and media/ai.svg a copy of it; the company's mark beside. */
function folder() {
  const root = path.join(tmp, `part${n++}`), media = path.join(root, 'media');
  fs.mkdirSync(media, { recursive: true });
  fs.writeFileSync(path.join(media, 'perch.svg'), BIRD);
  fs.writeFileSync(path.join(media, 'ai.svg'), BIRD);
  fs.writeFileSync(path.join(root, 'mark.svg'), MARK);
  return { root, ai: path.join(media, 'ai.svg'), mark: path.join(root, 'mark.svg') };
}
const read = (f) => fs.readFileSync(f, 'utf8');
const leftovers = (root) => fs.readdirSync(path.join(root, 'media')).filter((f) => !['perch.svg', 'ai.svg'].includes(f));

// the company's mark goes in, once; with none, the bird comes back, once
{
  const f = folder(), log = [];
  assert.strictEqual(setBarIcon(f.root, f.mark, (l) => log.push(l)), true);
  assert.strictEqual(read(f.ai), MARK);
  assert.strictEqual(log.length, 1, 'a change is logged');
  assert.strictEqual(setBarIcon(f.root, f.mark, (l) => log.push(l)), false, 'the mark is there already');
  assert.strictEqual(setBarIcon(f.root, null, (l) => log.push(l)), true);
  assert.strictEqual(read(f.ai), BIRD);
  assert.strictEqual(setBarIcon(f.root, undefined, (l) => log.push(l)), false, 'the bird is there already');
  assert.strictEqual(log.length, 2, JSON.stringify(log));
  assert.deepStrictEqual(leftovers(f.root), []);
}

// a media/ai.svg that isn't there is made
{
  const f = folder();
  fs.unlinkSync(f.ai);
  assert.strictEqual(setBarIcon(f.root, f.mark), true);
  assert.strictEqual(read(f.ai), MARK);
}

// what goes wrong is logged, the icon left as it was, nothing thrown and nothing left behind
{
  const f = folder(), log = [];
  assert.strictEqual(setBarIcon(f.root, path.join(f.root, 'gone.svg'), (l) => log.push(l)), false);
  assert.strictEqual(read(f.ai), BIRD);
  assert.strictEqual(log.length, 1);
  assert.ok(/gone\.svg/.test(log[0]), log[0]);
  if (process.getuid && process.getuid() !== 0) {   // root writes into a read-only folder all the same
    fs.chmodSync(path.join(f.root, 'media'), 0o555);
    try {
      assert.strictEqual(setBarIcon(f.root, f.mark, (l) => log.push(l)), false, 'a folder it may not write into');
      assert.strictEqual(read(f.ai), BIRD);
      assert.strictEqual(log.length, 2);
    } finally { fs.chmodSync(path.join(f.root, 'media'), 0o755); }
    assert.deepStrictEqual(leftovers(f.root), []);
  }
  assert.strictEqual(setBarIcon(path.join(tmp, 'no-such-part'), f.mark, () => {}), false);
  assert.strictEqual(setBarIcon(undefined, f.mark, () => {}), false);
}

// at the part's start: only an installed Agentic Works (Production); one run from its source, or under test, keeps
// the repo's own file
{
  const vscode = { ExtensionMode: { Production: 1, Development: 2, Test: 3 } };
  for (const [mode, want] of [[1, MARK], [2, BIRD], [3, BIRD], [undefined, BIRD]]) {
    const f = folder();
    assert.strictEqual(syncBarIcon({ vscode, context: { extensionMode: mode, extensionPath: f.root }, mark: f.mark, log: () => {} }), want === MARK, `mode ${mode}`);
    assert.strictEqual(read(f.ai), want, `mode ${mode}`);
  }
  const f = folder();
  assert.strictEqual(syncBarIcon({ vscode: {}, context: { extensionMode: 1, extensionPath: f.root }, mark: f.mark, log: () => {} }), false, 'a host without ExtensionMode');
  assert.strictEqual(syncBarIcon({ vscode, context: { extensionMode: 1 }, mark: f.mark, log: () => {} }), false, 'no folder');
  assert.strictEqual(read(f.ai), BIRD);
}

// the manifest's AI container shows media/ai.svg, which ships as the bird: what is copied over is never perch.svg itself
{
  const part = path.join(__dirname, '..');
  const bar = require('../package.json').contributes.viewsContainers.activitybar.find((c) => c.id === 'perch');
  assert.strictEqual(bar.icon, 'media/ai.svg');
  assert.ok(fs.readFileSync(path.join(part, 'media', 'ai.svg')).equals(fs.readFileSync(path.join(part, 'media', 'perch.svg'))), 'media/ai.svg is the bird, as shipped');
}

console.log('barIcon tests passed');
