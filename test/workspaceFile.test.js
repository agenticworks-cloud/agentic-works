'use strict';
// The workspace file that a company's window is on (src/workspaceFile.js, docs/notes/151): where it is, what a new one
// says, what one holds, and folders put into one with the rest of it as it was. VS Code writes these files too, and
// people do: with comments, commas at the end, and settings of their own.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { fileFor, newText, read, withFolders, replace } = require('../src/workspaceFile');

const temps = [];
process.on('exit', () => temps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-ws-file-')); temps.push(d); return d; };
// a file with that text in a folder "works", and what is read of it
const put = (text) => { const file = path.join(temp(), 'works', 'works.code-workspace'); fs.mkdirSync(path.dirname(file)); fs.writeFileSync(file, text); return file; };
const foldersOf = (text) => read(put(text)).folders.map((f) => f && f.replace(/^.*?\/works(?=\/|$)/, 'works'));

test('the file is in its folder\'s .agents, where no Codex chat may write, and has the folder\'s name', () => {
  assert.strictEqual(fileFor('/home/ada/works'), '/home/ada/works/.agents/works.code-workspace');
  assert.strictEqual(fileFor('/srv/my works.d'), '/srv/my works.d/.agents/my works.d.code-workspace');
});

test('a new one says whose window it is, and has the folder itself first', () => {
  assert.strictEqual(newText('Acme Works'), `// The window of Acme Works: VS Code keeps here which folders are open in it.
{
  "folders": [
    { "path": ".." }
  ]
}
`);
  assert.strictEqual(newText('Acme\n  Works', ['/git/gears', '/git/a "b"']), `// The window of Acme Works: VS Code keeps here which folders are open in it.
{
  "folders": [
    { "path": ".." },
    { "path": "/git/gears" },
    { "path": "/git/a \\"b\\"" }
  ]
}
`);
  const folder = path.join(temp(), 'works'), file = fileFor(folder);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, newText('Acme Works', ['/git/gears']));
  assert.deepStrictEqual({ ...read(file), text: '' }, { text: '', folders: [folder, '/git/gears'], more: {} });
});

test('what one holds: its folders, each from where the file is, and the other things in it', () => {
  const text = `{ // mine
    "folders": [ { "path": "." }, { "name": "gears", "path": "../gears" }, { "path": "sub/x" }, /* a // note */ { "path": "/git/tools" }, ],
    "settings": { "a": "// no comment, ]", "b": ["x,]", "\\"{"] },
  }`;
  const file = put(text), up = path.dirname(path.dirname(file));
  assert.deepStrictEqual(read(file), { text, folders: [path.join(up, 'works'), path.join(up, 'gears'), path.join(up, 'works', 'sub', 'x'), '/git/tools'],
    more: { settings: { a: '// no comment, ]', b: ['x,]', '"{'] } } });
  // one that is on another computer, and what is no folder, are no paths here; their places are kept
  assert.deepStrictEqual(foldersOf('{"folders": [{"uri": "vscode-remote://ssh-remote+x/srv"}, {"path": 3}, null, "x", {"path": "."}]}'), [null, null, null, null, 'works']);
  assert.deepStrictEqual(foldersOf('\uFEFF{"folders": []}'), []);
  // comments: one that begins as if it ended at once, an empty one, one right before the next word; and a text that ends
  // in a backslash
  const odd = put('{/*/ a */"folders"/**/:[/* b */{"path":"."}],"x":"b\\\\",}');
  assert.deepStrictEqual({ ...read(odd), text: '' }, { text: '', folders: [path.dirname(odd)], more: { x: 'b\\' } });
  assert.deepStrictEqual(foldersOf('{"folders": [{"path": "x"}], "folders": [{"path": "."}]}'), ['works'], 'the last counts, as for VS Code');
});

test('no file, and one that is no workspace file', () => {
  assert.strictEqual(read(path.join(temp(), 'none.code-workspace')), null);
  for (const text of ['', '{', '[]', 'null', '7', '{}', '{"folders": {}}', '{"folders": null}', '{"folders": [}', '{"folders": []} x', '{"folders": [] /* ', '// only this', '{"folders": ["a']) {
    assert.deepStrictEqual(read(put(text)), { text, folders: null, more: {} }, text);
  }
  // there, and it can't be read: not "none", so that nothing writes over it
  const dir = path.join(temp(), 'a.code-workspace'), link = path.join(temp(), 'b.code-workspace');
  fs.mkdirSync(dir);
  fs.symlinkSync(path.join(temp(), 'on a disk that is not here'), link);
  for (const at of [dir, link, path.join(put('a file, and no folder'), 'c.code-workspace')]) assert.deepStrictEqual(read(at), { text: null, folders: null, more: {} });
});

test('folders put into one: after the others, and all else as it was', () => {
  const two = ['/git/gears', '/git/to"ols'];
  const same = (before, after, add = two) => {
    assert.strictEqual(withFolders(before, add), after);
    assert.deepStrictEqual(read(put(after)).folders.slice(-add.length), add);
  };
  same(newText('Acme'), newText('Acme', two));
  // as VS Code writes one
  same('{\n\t"folders": [\n\t\t{\n\t\t\t"path": "."\n\t\t}\n\t],\n\t"settings": {}\n}', '{\n\t"folders": [\n\t\t{\n\t\t\t"path": "."\n\t\t},\n\t\t{ "path": "/git/gears" },\n\t\t{ "path": "/git/to\\"ols" }\n\t],\n\t"settings": {}\n}');
  // on one line, with none in it, and with a comma at its end
  same('{"folders":[{"path":"."}],"x":1}', '{"folders":[{"path":"."}, { "path": "/git/gears" }, { "path": "/git/to\\"ols" }],"x":1}');
  same('{"folders":[]}', '{"folders":[{ "path": "/git/gears" }, { "path": "/git/to\\"ols" }]}');
  same('{"folders": [\n  ]}', '{"folders": [{ "path": "/git/gears" }\n  ]}', ['/git/gears']);
  same('{"folders": [\n  { "path": "." },\n]}', '{"folders": [\n  { "path": "." },\n  { "path": "/git/gears" }\n]}', ['/git/gears']);
  // comments stay beside what they are about
  same('{"folders": [\n  { "path": "." } // mine\n  /* the end */\n]}', '{"folders": [\n  { "path": "." }, // mine\n  /* the end */\n  { "path": "/git/gears" }\n]}', ['/git/gears']);
  same('{"folders": [ { "path": "." } // mine\n]}', '{"folders": [ { "path": "." }, // mine\n  { "path": "/git/gears" }\n]}', ['/git/gears']);
  same('{\r\n  "folders": [\r\n    { "path": "." }\r\n  ]\r\n}', '{\r\n  "folders": [\r\n    { "path": "." },\r\n    { "path": "/git/gears" }\r\n  ]\r\n}', ['/git/gears']);
  // the window's own list, not one of a setting, before it or after it, nor another; and of two the last, which is the
  // one that counts
  same('{"settings": {"folders": [1]}, "folders": [{"path": "."}]}', '{"settings": {"folders": [1]}, "folders": [{"path": "."}, { "path": "/git/gears" }]}', ['/git/gears']);
  same('{"folders": [{"path": "."}], "settings": {"folders": [1]}, "x": [1]}', '{"folders": [{"path": "."}, { "path": "/git/gears" }], "settings": {"folders": [1]}, "x": [1]}', ['/git/gears']);
  same('{"folders": [{"path": "a"}], "folders": [{"path": "."}]}', '{"folders": [{"path": "a"}], "folders": [{"path": "."}, { "path": "/git/gears" }]}', ['/git/gears']);
  for (const text of ['{"folders":[]}', '{"folders":[{"path":"."}]}']) assert.strictEqual(withFolders(text, []), text);
});

test('a file that may not be written to stays as it is', { skip: !!process.getuid && process.getuid() === 0 && 'root may write to any' }, () => {
  const file = put('mine');
  fs.chmodSync(file, 0o444);
  assert.throws(() => replace(file, 'new'), { code: 'EACCES' });
  assert.deepStrictEqual([fs.readFileSync(file, 'utf8'), fs.readdirSync(path.dirname(file))], ['mine', ['works.code-workspace']]);
});

test('a file is replaced whole, with the rights it had, and where a link leads', () => {
  const file = put('{"folders": []}'), dir = path.dirname(file);
  for (const mode of [0o640, 0o666]) {   // less than a new file would get, and more
    fs.chmodSync(file, mode);
    replace(file, 'new');
    assert.deepStrictEqual([fs.readFileSync(file, 'utf8'), fs.statSync(file).mode & 0o777, fs.readdirSync(dir)], ['new', mode, ['works.code-workspace']]);
  }
  const link = path.join(temp(), 'link.code-workspace');
  fs.symlinkSync(file, link);
  replace(link, 'newer');
  assert.deepStrictEqual([fs.readFileSync(file, 'utf8'), fs.lstatSync(link).isSymbolicLink()], ['newer', true]);
  // whoever has it open just then, as VS Code may, reads the old text to its end
  const open = fs.openSync(file, 'r');
  replace(file, 'newest');
  assert.deepStrictEqual([fs.readFileSync(open, 'utf8'), fs.readFileSync(file, 'utf8')], ['newer', 'newest']);
  fs.closeSync(open);
  const made = path.join(dir, 'made.code-workspace');
  replace(made, 'made');
  assert.strictEqual(fs.readFileSync(made, 'utf8'), 'made');
  // where nothing can be written it says so, and leaves nothing behind
  assert.throws(() => replace(path.join(dir, 'none', 'x.code-workspace'), 'x'), { code: 'ENOENT', syscall: 'open' });
  const inTheWay = path.join(dir, 'folder.code-workspace');
  fs.mkdirSync(path.join(inTheWay, 'x'), { recursive: true });
  assert.throws(() => replace(inTheWay, 'x'));
  assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['folder.code-workspace', 'made.code-workspace', 'works.code-workspace']);
});
