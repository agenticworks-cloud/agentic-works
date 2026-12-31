'use strict';
// The to-do list at the top of the side bar (note 290): what each change makes of it, and its file, against a throwaway folder.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const TodoList = require('../src/todoList');

const folder = (t) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-todo-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return path.join(dir, 'todo'); };
const A = { id: 'a', text: 'fix the bell', copied: false }, B = { id: 'b', text: 'ask Lee', copied: true }, C = { id: 'c', text: 'read the notes', copied: false };
const LIST = [A, B, C];

test('one is added at the end, as one line of text, with an id of its own', () => {
  const [a, b, c, one, ...none] = TodoList.changed(LIST, { do: 'add', text: '  try\n the\ttablet  ' });
  assert.deepStrictEqual([a, b, c, none], [A, B, C, []]);
  assert.deepStrictEqual({ ...one, id: '' }, { id: '', text: 'try the tablet', copied: false });
  const [other] = TodoList.changed([], { do: 'add', text: 'try the tablet' });
  assert.ok(one.id && other.id && one.id !== other.id);
  assert.strictEqual(TodoList.changed([], { do: 'add', text: 'x'.repeat(501) })[0].text.length, 500);
  assert.strictEqual(TodoList.changed([], { do: 'add', text: 'x'.repeat(500) })[0].text.length, 500);
});

test('one is copied, edited, removed and put back', () => {
  assert.deepStrictEqual(TodoList.changed(LIST, { do: 'copied', id: 'c' }), [A, B, { ...C, copied: true }]);
  assert.deepStrictEqual(TodoList.changed(LIST, { do: 'edit', id: 'b', text: ' ask\nKim ' }), [A, { ...B, text: 'ask Kim' }, C]);
  assert.deepStrictEqual(TodoList.changed(LIST, { do: 'remove', id: 'b' }), [A, C]);
  assert.deepStrictEqual(TodoList.changed([A, C], { do: 'put', ...B, before: 'c' }), LIST);
  assert.deepStrictEqual(TodoList.changed([A, B], { do: 'put', ...C, before: '' }), LIST, 'it was the last');
  assert.deepStrictEqual(TodoList.changed([A, B], { do: 'put', ...C, before: 'gone' }), LIST, 'the one after it has gone since');
});

test('what changes nothing gives the list itself, so that nothing is written', () => {
  for (const m of [{ do: 'add', text: ' \n ' }, { do: 'add' }, { do: 'add', text: 5 }, { do: 'copied', id: 'b' }, { do: 'copied', id: 'z' }, { do: 'edit', id: 'a', text: ' ' }, { do: 'edit', id: 'a', text: 'fix the bell' },
    { do: 'edit', id: 'z', text: 'x' }, { do: 'edit', id: 'a' }, { do: 'remove', id: 'z' }, { do: 'put', ...B, before: 'a' }, { do: 'put', id: '', text: 'x' }, { do: 'put', id: 5, text: 'x' }, { do: 'put', id: 'z', text: ' ' }, { do: 'other', id: 'a' }, {}]) {
    assert.strictEqual(TodoList.changed(LIST, m), LIST, JSON.stringify(m));
  }
});

test('the file: none yet is an empty list, and a change is there for every window, the owner alone reading it', (t) => {
  const dir = folder(t), file = path.join(dir, TodoList.NAME);
  assert.deepStrictEqual(TodoList.read(dir), []);
  TodoList.change(dir, { do: 'add', text: ' ' });
  assert.ok(!fs.existsSync(file), 'nothing to write');
  TodoList.change(dir, { do: 'add', text: 'one' }); TodoList.change(dir, { do: 'add', text: 'two' });
  const [one, two] = TodoList.read(dir);
  assert.deepStrictEqual([one.text, two.text], ['one', 'two']);
  TodoList.change(dir, { do: 'copied', id: one.id });
  assert.deepStrictEqual(TodoList.read(dir), [{ ...one, copied: true }, two]);
  if (process.platform !== 'win32') assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600);
  assert.deepStrictEqual(fs.readdirSync(dir), [TodoList.NAME]);
});

test('a file that is no such list is said, and never written over', (t) => {
  const dir = folder(t), file = path.join(dir, TodoList.NAME);
  fs.mkdirSync(dir);
  for (const text of ['{ "items": [', 'null', '[]', '{}', '{"items":{}}', '{"items":["x"]}', '{"items":[null]}', '{"items":[{"id":"a"}]}', '{"items":[{"id":"","text":"x"}]}', '{"items":[{"text":"x"}]}', '{"items":[{"id":"a","text":"x"},{"id":"b"}]}', '']) {
    fs.writeFileSync(file, text);
    assert.throws(() => TodoList.read(dir), (e) => e.message.includes(file), text);
    assert.throws(() => TodoList.change(dir, { do: 'add', text: 'one' }));
    assert.strictEqual(fs.readFileSync(file, 'utf8'), text);
  }
  // one written by hand, without what a line may lack
  fs.writeFileSync(file, '{"items":[{"id":"a","text":"x"}]}');
  assert.deepStrictEqual(TodoList.read(dir), [{ id: 'a', text: 'x', copied: false }]);
});

test("its folder is in the user's own settings folder", () => {
  assert.strictEqual(TodoList.todoDir('/home/lee'), path.join('/home/lee', '.config', 'agentic-works', 'todo'));
});
