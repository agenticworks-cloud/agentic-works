'use strict';
// The to-do list at the top of the side bar (note 290): a few words each, to copy into a tab once one is free. One list
// for all of the user's windows on this machine, in ~/.config/agentic-works/todo/list.json. No VS Code dependency:
//   { items: [{ id, text, copied: whether it was copied, which the side bar shows in grey }] }
const { randomUUID } = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { writeAtomic } = require('./profileFolder');

const NAME = 'list.json', LONGEST = 500;

/** The folder of the list's file, of its own so that it can be watched. */
function todoDir(home = os.homedir()) { return path.join(home, '.config', 'agentic-works', 'todo'); }

const wordsOf = (text) => (typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, LONGEST) : '');
const isId = (id) => typeof id === 'string' && id !== '';

/** The list. Throws, with the file's path, where there is a file that is no such list or can't be read. */
function read(dir) {
  const file = path.join(dir, NAME);
  try {
    const { items } = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(items) || !items.every((x) => x && isId(x.id) && typeof x.text === 'string')) throw new Error('it holds no list of to-dos');
    return items.map(({ id, text, copied }) => ({ id, text, copied: copied === true }));
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw new Error(`${file}: ${e.message}`);
  }
}

/** What `items` are after a change that the page asks for: `items` itself where it changes nothing. */
function changed(items, { do: what, id, text, copied, before }) {
  const words = wordsOf(text), at = items.findIndex((x) => x.id === id), one = items[at];
  const withOne = (now) => items.map((x) => (x === one ? { ...one, ...now } : x));
  if (what === 'add' && words) return [...items, { id: randomUUID(), text: words, copied: false }];
  if (what === 'copied' && one && !one.copied) return withOne({ copied: true });
  if (what === 'edit' && one && words && words !== one.text) return withOne({ text: words });
  if (what === 'remove' && one) return items.filter((x) => x !== one);
  if (what === 'put' && !one && isId(id) && words) {   // one that was removed, where it was
    const next = items.findIndex((x) => x.id === before);
    return items.toSpliced(next < 0 ? items.length : next, 0, { id, text: words, copied: copied === true });
  }
  return items;
}

/** Makes that change in the file, read anew, as another window may have changed it. Throws where it can't be made. */
function change(dir, asked) {
  const was = read(dir), now = changed(was, asked);
  if (now !== was) writeAtomic(path.join(dir, NAME), `${JSON.stringify({ items: now }, null, 2)}\n`);
}

module.exports = { NAME, LONGEST, todoDir, read, changed, change };
