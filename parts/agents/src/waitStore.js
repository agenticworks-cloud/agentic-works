'use strict';
// What is queued in a tab that waits for an account (note 232, "What is kept, and where"), pictures and files too, and
// what came back to a tab's own box with no page there to take it (note 225), in a file of the extension's own storage,
// so that a reload of the window doesn't lose it: <dir>/<tab id>.json, as carryOn.js gives it (keep). No VS Code
// dependency:
//   { since: when the wait began, over: true once it is, telling: an id that is still to be asked for, conversations:
//     those that may have the messages, tldr: the TL;DR that went with them, or is to (itemLines.js), messages, box:
//     what that box has for its page, { text, files }, the files by their paths }
// The file of a tab that never waited, made for its box alone, is as one of a wait that is over.
//
// The folder is every window's of the machine, and a window knows only the tabs of its own workspace. So it leaves the
// files of tabs it doesn't know alone, until they are so old that nobody comes back for them.
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('./profileFolder');
const ItemLines = require('./itemLines');

const KEEP_MS = 90 * 24 * 3600000;

const isId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(id);
const fileOf = (dir, id) => path.join(dir, `${id}.json`);

const texts = (list) => Array.isArray(list) && list.every((x) => typeof x === 'string');
// whether a message read back is one that can be shown and sent
function isItem(m) {
  const c = m && m.composed;
  return !!c && typeof m.qid === 'string' && typeof c.text === 'string' && typeof c.body === 'string'
    && Array.isArray(c.images) && Array.isArray(c.chips) && texts(c.files) && (m.ids === undefined || texts(m.ids));
}
const isBox = (b) => !!b && typeof b.text === 'string' && texts(b.files);

/** Puts `kept` in the file of tab `id`, whole or not at all, its owner's only. Throws when that can't be done. */
function save(dir, id, kept) {
  if (!isId(id)) throw new Error('a tab with this id can have no file');
  const write = () => writeAtomic(fileOf(dir, id), JSON.stringify(kept));
  // a window that was killed as it wrote may have left its half, under the name this one uses: that is gone by now
  try { write(); } catch (e) { if (e.code !== 'EEXIST') throw e; write(); }
}

/** What is kept of tab `id`, as save was given it; null where there is no file, or none that can be read. */
function load(dir, id) {
  if (!isId(id)) return null;
  try {
    const { since, over, telling, conversations = [], tldr, messages, box } = JSON.parse(fs.readFileSync(fileOf(dir, id), 'utf8'));
    if (typeof since !== 'number' || !texts(conversations) || !Array.isArray(messages) || !messages.every(isItem)) return null;
    const block = ItemLines.valid(tldr);
    return { since, over: over === true, telling: typeof telling === 'string' ? telling : '', conversations, tldr: block, messages, ...(isBox(box) ? { box } : {}) };
  } catch (_) { return null; }
}

const names = (dir) => { try { return fs.readdirSync(dir); } catch (_) { return []; } };

/** Removes the file of tab `id`, and what a write that was cut off left of one. Throws when one can't be removed. */
function drop(dir, id) {
  if (!isId(id)) return;
  for (const name of names(dir)) if (name.startsWith(`${id}.json`)) fs.rmSync(path.join(dir, name), { force: true });
}

/** Removes the files of tabs that aren't among `ids` and were last written more than 90 days before `now`. */
function sweep(dir, ids, now) {
  const here = new Set(ids.map((id) => `${id}.json`));
  for (const name of names(dir)) {
    const file = path.join(dir, name);
    try { if (!here.has(name) && now - fs.statSync(file).mtimeMs > KEEP_MS) fs.rmSync(file, { force: true }); } catch (_) { /* gone, or it stays */ }
  }
}

module.exports = { save, load, drop, sweep };
