'use strict';
// The AI activity bar icon (src/barIcon.js): media/ai.svg holds the company's mark (the company file's icons.ai), else
// the bird (media/perch.svg); only an installed Agentic Works' folder is written, never its source's.
// a run that stops before it prints 'barIcon tests passed' fails: on a wait that never ends, with nothing left to keep
// it running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { setBarIcon, syncBarIcon, watchUpdates, startBarIcon } = require('../src/barIcon');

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

// An update: VS Code puts the new version in a folder beside this one, agenticworks.agentic-works-<version>, and starts
// it within seconds. The new folder's media/ai.svg is patched as it lands, so that its first window shows the mark.
const ID = 'agenticworks.agentic-works', OURS = '1.1.32';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(test, ms = 3000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(10)) if (test()) return true;
  return test();
}
/** An extensions folder holding this Agentic Works (OURS), and a way to put other extensions' folders in it. */
function extensions() {
  const dir = path.join(tmp, `extensions${n++}`);
  const put = (name, icon = BIRD) => {
    const media = path.join(dir, name, 'parts', 'agents', 'media');
    fs.mkdirSync(media, { recursive: true });
    fs.writeFileSync(path.join(media, 'perch.svg'), BIRD);
    if (icon !== null) fs.writeFileSync(path.join(media, 'ai.svg'), icon);
    return path.join(media, 'ai.svg');
  };
  const own = put(`${ID}-${OURS}`);
  fs.writeFileSync(path.join(dir, 'mark.svg'), MARK);
  const root = path.join(dir, `${ID}-${OURS}`);
  const context = (mode = 1) => ({ extensionMode: mode, extensionPath: path.join(root, 'parts', 'agents'), subscriptions: [],
    extension: { id: ID, extensionPath: root, packageJSON: { version: OURS } } });
  return { dir, put, own, mark: path.join(dir, 'mark.svg'), context };
}
const quick = { settleMs: 10, settleFor: 2000, pollMs: 20 };
const vscodeModes = { ExtensionMode: { Production: 1, Development: 2, Test: 3 } };
const dispose = (context) => { for (const d of context.subscriptions) d.dispose(); };

(async () => {
  // at the start, a newer version already there gets the mark; an older one, and other extensions, are left alone
  {
    const x = extensions(), log = [];
    const newer = x.put(`${ID}-1.1.33`), older = x.put(`${ID}-1.1.31`), other = x.put('acme.tools-2.0.0'), platform = x.put(`${ID}-1.2.0-linux-x64`);
    const ctx = x.context();
    assert.ok(watchUpdates({ vscode: vscodeModes, context: ctx, mark: x.mark, log: (l) => log.push(l), ...quick }));
    assert.strictEqual(read(newer), MARK, 'the newer version');
    assert.strictEqual(read(platform), MARK, 'a newer version for one platform');
    assert.strictEqual(read(older), BIRD, 'an older version is not this window\'s business');
    assert.strictEqual(read(other), BIRD, 'another extension');
    assert.strictEqual(read(x.own), BIRD, 'its own folder is syncBarIcon\'s');
    assert.strictEqual(ctx.subscriptions.length, 1, 'disposed with the part');
    dispose(ctx);
  }

  // one that lands while the part runs is patched as it lands, also when its folder comes before its ai.svg
  {
    const x = extensions(), ctx = x.context();
    watchUpdates({ vscode: vscodeModes, context: ctx, mark: x.mark, log: () => {}, ...quick });
    const landed = x.put(`${ID}-1.1.33`);
    assert.ok(await until(() => read(landed) === MARK), 'patched as it lands');
    const early = x.put(`${ID}-1.1.34`, null);
    await sleep(50);
    fs.writeFileSync(early, BIRD);
    assert.ok(await until(() => read(early) === MARK), 'patched once its ai.svg is there');
    dispose(ctx);
  }

  // a file that holds the wanted icon already is not written; with no mark, the bird is what is wanted
  {
    const x = extensions(), log = [];
    const same = x.put(`${ID}-1.1.33`, MARK);
    const ino = fs.statSync(same).ino;
    const ctx = x.context();
    watchUpdates({ vscode: vscodeModes, context: ctx, mark: x.mark, log: (l) => log.push(l), ...quick });
    assert.strictEqual(fs.statSync(same).ino, ino, 'not rewritten');
    assert.deepStrictEqual(log, []);
    dispose(ctx);
    const y = extensions(), stale = y.put(`${ID}-1.1.33`, MARK), ctx2 = y.context();
    watchUpdates({ vscode: vscodeModes, context: ctx2, mark: null, log: () => {}, ...quick });
    assert.strictEqual(read(stale), BIRD, 'the bird, when the company names no mark');
    dispose(ctx2);
  }

  // disposed, it watches no more
  {
    const x = extensions(), ctx = x.context();
    watchUpdates({ vscode: vscodeModes, context: ctx, mark: x.mark, log: () => {}, ...quick });
    dispose(ctx);
    const late = x.put(`${ID}-1.1.33`);
    await sleep(150);
    assert.strictEqual(read(late), BIRD);
  }

  // where fs.watch can't watch (some remote filesystems), a light poll of the folder does it
  {
    const x = extensions(), ctx = x.context(), log = [];
    const watch = () => { throw new Error('ENOSYS: watch not supported'); };
    watchUpdates({ vscode: vscodeModes, context: ctx, mark: x.mark, log: (l) => log.push(l), watch, ...quick });
    const landed = x.put(`${ID}-1.1.33`);
    assert.ok(await until(() => read(landed) === MARK), 'found by the poll');
    assert.ok(log.some((l) => /ENOSYS/.test(l)), JSON.stringify(log));
    dispose(ctx);
  }

  // one run from its source, or under test, watches nothing; nor does a context without its extension; nothing throws
  {
    const x = extensions(), newer = x.put(`${ID}-1.1.33`);
    for (const mode of [2, 3]) assert.strictEqual(watchUpdates({ vscode: vscodeModes, context: x.context(mode), mark: x.mark, log: () => {}, ...quick }), null);
    const bare = x.context();
    delete bare.extension;
    assert.strictEqual(watchUpdates({ vscode: vscodeModes, context: bare, mark: x.mark, log: () => {}, ...quick }), null);
    assert.strictEqual(read(newer), BIRD);
    const gone = x.context();
    gone.extension.extensionPath = path.join(tmp, 'no-such-extensions', `${ID}-${OURS}`);
    const w = watchUpdates({ vscode: vscodeModes, context: gone, mark: x.mark, log: () => {}, ...quick });
    if (w) w.dispose();
  }

  // the window read the other icon as it started: a reload is offered, once, and a click reloads
  {
    for (const [withMark, says] of [[true, "The company's icon shows after a reload."], [false, 'The AI icon shows after a reload.']]) {
      const x = extensions(), ctx = x.context(), shown = [], ran = [];
      if (!withMark) fs.writeFileSync(x.own, MARK);
      const vscode = { ...vscodeModes,
        window: { showInformationMessage: async (...a) => { shown.push(a); return 'Reload'; } },
        commands: { executeCommand: async (id) => { ran.push(id); } } };
      await startBarIcon({ vscode, context: ctx, mark: withMark ? x.mark : null, log: () => {}, ...quick });
      assert.deepStrictEqual(shown, [[says, 'Reload']]);
      assert.deepStrictEqual(ran, ['workbench.action.reloadWindow']);
      assert.strictEqual(ctx.subscriptions.length, 1, 'and it watches for updates');
      dispose(ctx);
    }
    // dismissed: nothing runs
    const x = extensions(), ctx = x.context(), ran = [];
    const vscode = { ...vscodeModes, window: { showInformationMessage: async () => undefined }, commands: { executeCommand: async (id) => { ran.push(id); } } };
    await startBarIcon({ vscode, context: ctx, mark: x.mark, log: () => {}, ...quick });
    assert.deepStrictEqual(ran, []);
    dispose(ctx);
  }

  // nothing changed, or one run from its source: no prompt
  {
    for (const mode of [1, 2]) {
      const x = extensions(), ctx = x.context(mode), shown = [];
      if (mode === 1) fs.writeFileSync(x.own, MARK);
      const vscode = { ...vscodeModes, window: { showInformationMessage: async (...a) => { shown.push(a); } }, commands: { executeCommand: async () => {} } };
      await startBarIcon({ vscode, context: ctx, mark: x.mark, log: () => {}, ...quick });
      assert.deepStrictEqual(shown, [], `mode ${mode}`);
      dispose(ctx);
    }
  }

  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('barIcon tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
