'use strict';
// Files added to a message (note 114, src/chips.js): which paths are taken, how each vendor is told of them, how a
// past message is shown without them, and the @ list, in a throwaway folder.
const assert = require('assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const C = require('../src/chips');

const d = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-chips-'));

(async () => {
  // ---- a path the host takes: absolute, with no control character; made plain
  assert.strictEqual(C.usablePath('/a/b/../c'), '/a/c');
  assert.strictEqual(C.usablePath('/a/b c/d.pdf'), '/a/b c/d.pdf', 'a space is fine');
  for (const bad of ['rel/x', '', null, 3, '/a\nb', '/a\tb', '/a\x7fb', '/a\u0000b']) assert.strictEqual(C.usablePath(bad), null, JSON.stringify(bad));

  // ---- how a vendor is told: Claude Code expands an @-mention itself, quoted when the path has a space; Codex does not,
  // so it is given the paths to read
  assert.strictEqual(C.mention('/a/b.txt'), '@/a/b.txt');
  assert.strictEqual(C.mention('/a/b c/d.txt'), '@"/a/b c/d.txt"');
  assert.strictEqual(C.mention('/a/b c/"d".txt'), null, 'a path with a space and a quote cannot be mentioned');
  assert.strictEqual(C.filesBlock('claude', []), '');
  assert.strictEqual(C.filesBlock('claude', ['/a/b.txt', '/x y/z']),
    '\n\n<attached_files>\nThe user attached these files and folders to this message; read any whose contents are not included.\n@/a/b.txt\n@"/x y/z"\n</attached_files>');
  assert.strictEqual(C.filesBlock('claude', ['/q "r"/s']), '\n\n<attached_files>\nThe user attached these files and folders to this message; read any whose contents are not included.\n/q "r"/s\n</attached_files>', 'one that cannot be mentioned is named, to be read');
  assert.strictEqual(C.filesBlock('codex', ['/a/b.txt', '/x y/z']),
    '\n\n<attached_files>\nThe user attached these files and folders to this message, one absolute path per line: read them.\n/a/b.txt\n/x y/z\n</attached_files>');

  // ---- the transcript's tag: the names, and what was not found
  assert.strictEqual(C.filesTag(['/a/b.txt'], 0), 'b.txt');
  assert.strictEqual(C.filesTag(['/a/b.txt', '/c/d'], 0), 'b.txt, d');
  assert.strictEqual(C.filesTag(['/1', '/2', '/3'], 0), '1, 2, 3');
  assert.strictEqual(C.filesTag(['/1', '/2', '/3', '/4', '/5'], 0), '1, 2 and 3 more');
  assert.strictEqual(C.filesTag([], 1), '1 file not found');
  assert.strictEqual(C.filesTag(['/a'], 2), 'a · 2 files not found');
  assert.strictEqual(C.filesTag([], 0), '');

  // ---- a past message: the block is not part of what the user wrote
  for (const kind of ['claude', 'codex']) {
    const said = 'look at these' + C.filesBlock(kind, ['/a/b.txt', '/x y/z']);
    assert.deepStrictEqual(C.splitAttached(said), { text: 'look at these', names: ['b.txt', 'z'] }, kind);
    assert.deepStrictEqual(C.splitAttached(said + '\n\n<ide_context>\nActive file: q.js\n</ide_context>'), { text: 'look at these\n\n<ide_context>\nActive file: q.js\n</ide_context>', names: ['b.txt', 'z'] }, kind + ': the IDE context after it is left for its own reader');
  }
  assert.deepStrictEqual(C.splitAttached('plain'), { text: 'plain', names: [] });

  // ---- a drop: file: URIs only, each a usable path
  assert.deepStrictEqual(C.dropPaths(['file:///a/b%20c.txt', 'https://x.test/y', 'vscode-remote://ssh/a', 'file:///ok', 'not a uri', 'file:///a%0Ab', 7]), ['/a/b c.txt', '/ok']);
  assert.deepStrictEqual(C.dropPaths('file:///one\r\n# a comment\r\nfile:///two\r\n'), ['/one', '/two'], 'text/uri-list as it comes');
  // in a remote window, Explorer's URIs are vscode-remote ones: those of this window's own remote are their path there,
  // where the host runs; another remote's, or any in a window that is not remote, are not
  const R = 'vscode-remote://ssh-remote%2Bbox1/home/u/b%20c.txt';
  assert.deepStrictEqual(C.dropPaths([R, 'file:///ok'], { remotes: ['ssh-remote+box1'] }), ['/home/u/b c.txt', '/ok']);
  assert.deepStrictEqual(C.dropPaths([R], { remotes: ['SSH-Remote+Box1'] }), ['/home/u/b c.txt'], 'the authority in any case');
  assert.deepStrictEqual(C.dropPaths([R, 'vscode-remote://ssh-remote%2Bbox2/etc/x'], { remotes: ['ssh-remote+box2'] }), ['/etc/x'], 'another remote\'s: ignored');
  assert.deepStrictEqual(C.dropPaths([R]), [], 'not a remote window: ignored');
  assert.deepStrictEqual(C.dropPaths(['vscode-remote://ssh-remote%2Bbox1/a%0Ab', 'vscode-remote://ssh-remote%2Bbox1/x/../y'], { remotes: ['ssh-remote+box1'] }), ['/y'], 'a control character refused, the path made plain');

  // ---- the @ list: files and folders under the tab's folder, by name then path, skipping .git and node_modules
  const w = path.join(d, 'work');
  for (const f of ['src/app.js', 'src/apple/pie.txt', 'docs/apps.md', 'node_modules/app/index.js', '.git/HEAD', 'README.md', 'tools/zapp.sh']) {
    fs.mkdirSync(path.dirname(path.join(w, f)), { recursive: true }); fs.writeFileSync(path.join(w, f), 'x');
  }
  const all = await C.listUnder(w, { git: false });
  assert(!all.some((e) => /^(\.git|node_modules)(\/|$)/.test(e.rel)), 'skipped');
  assert.deepStrictEqual(all.filter((e) => e.dir).map((e) => e.rel).sort(), ['docs', 'src', 'src/apple', 'tools']);
  const names = (list) => list.map((e) => e.rel);
  assert.deepStrictEqual(names(C.matchEntries(all, 'app')), ['src/apple', 'src/app.js', 'docs/apps.md', 'tools/zapp.sh', 'src/apple/pie.txt'], 'a name starting with it first, then one holding it, then a path; shorter first');
  assert.deepStrictEqual(names(C.matchEntries(all, 'apple/p')), ['src/apple/pie.txt'], 'then by path');
  assert.deepStrictEqual(names(C.matchEntries(all, '')), ['docs', 'src', 'tools', 'README.md'], 'nothing typed: the top level, folders first');
  assert.strictEqual(C.matchEntries(all.concat(Array.from({ length: 40 }, (_, i) => ({ rel: 'many/f' + i, dir: false }))), 'f').length, 20, 'at most 20');
  // in a git repo, what git ignores is skipped too (when git answers)
  const g = path.join(d, 'repo');
  fs.mkdirSync(path.join(g, 'build'), { recursive: true }); fs.writeFileSync(path.join(g, 'build', 'out.js'), 'x'); fs.writeFileSync(path.join(g, 'main.js'), 'x'); fs.writeFileSync(path.join(g, '.gitignore'), 'build/\n');
  if (require('child_process').spawnSync('git', ['init', '-q', g]).status === 0) {
    const got = await C.listUnder(g);
    assert.deepStrictEqual(names(got).sort(), ['.gitignore', 'main.js'], 'git\'s ignored files are left out');
  }

  // ---- an absolute path typed after @: that folder's entries starting with what follows the last slash
  const abs = C.listAbsolute(w + '/s', os.homedir());
  assert.deepStrictEqual(abs.map((e) => [e.name, e.dir, e.path]), [['src', true, path.join(w, 'src')]]);
  assert.deepStrictEqual(C.listAbsolute(w + '/', os.homedir()).map((e) => e.name), ['docs', 'node_modules', 'src', 'tools', 'README.md'], 'folders first; hidden ones only when asked for');
  assert.deepStrictEqual(C.listAbsolute(w + '/.g', os.homedir()).map((e) => e.name), ['.git']);
  assert.deepStrictEqual(C.listAbsolute('~/', d).map((e) => e.name), ['repo', 'work'], '~ is the home folder');
  assert.deepStrictEqual(C.listAbsolute('/no/such/place/x', d), []);
  assert.strictEqual(C.isAbsoluteQuery('/tmp'), true); assert.strictEqual(C.isAbsoluteQuery('~/x'), true); assert.strictEqual(C.isAbsoluteQuery('~'), true); assert.strictEqual(C.isAbsoluteQuery('src'), false);

  fs.rmSync(d, { recursive: true, force: true });
  console.log('CHIPS OK');
})().catch((e) => { console.error('CHIPS FAILED:', e.stack || e.message); process.exit(1); });
