'use strict';
// The to-do list at the top of the side bar (note 290): a few words each, to copy into a tab once one is free. One list
// for all of the user's windows on this machine, in ~/.config/agentic-works/todo/list.json. No VS Code dependency:
//   { items: [{ id, text, copied: whether it was copied, which the side bar shows in grey,
//       by: 'agent'           an agent left it, and its words weren't changed since
//       typed: { at, zone }   its words wait to be read for a time (todoTime.js): when they were typed, and in which time zone
//       alert: { due, said, off: true, seen: true }   or they name one: when, in ms, and the pieces of the text that say so;
//                             `off` where its bell is switched off, `seen` once it was stopped }] }
// What else a line or its alert has is a later version's, and stays until its words are changed. Beside the file is the
// folder new/, where an agent leaves a to-do when the user asks for it (skills/agentic-works-todo).
const { createHash, randomUUID } = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { writeAtomic } = require('./profileFolder');

const NAME = 'list.json', NEW = 'new', LONGEST = 500, LARGEST = 20000;   // characters of a to-do, bytes of a file with one

/** The folder of the list's file, of its own so that it can be watched. */
function todoDir(home = os.homedir()) { return path.join(home, '.config', 'agentic-works', 'todo'); }
/** In it, the one that agents leave to-dos in, so that a Codex tab can be let write there and not in the list. */
function newDir(home) { return path.join(todoDir(home), NEW); }
/** Whether a file there is a to-do, by its name: not the copy that a program makes as it writes one. */
const isNew = (name) => /^[^.].*\.(txt|md)$/i.test(name);

const wordsOf = (text) => (typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, LONGEST) : '');
const isId = (id) => typeof id === 'string' && id !== '', isMoment = (ms) => Number.isSafeInteger(ms) && ms > 0;
/** What a line has of a time, `alert` or `typed`: neither where that isn't one. */
function timeOf({ typed, alert }) {
  if (alert && isMoment(alert.due)) {
    const { off, seen, ...more } = alert, said = (Array.isArray(alert.said) ? alert.said : []).filter((piece) => typeof piece === 'string');
    return { alert: { ...more, said, ...(off === true && { off }), ...(seen === true && { seen }) } };
  }
  return typed && isMoment(typed.at) ? { typed: { at: typed.at, zone: typeof typed.zone === 'string' ? typed.zone : '' } } : {};
}
const lineOf = ({ typed, alert, ...line }) => ({ ...line, copied: line.copied === true, ...timeOf({ typed, alert }) });
/** The line that the page asks to put back, as it has it: without what else it asks and knows. */
const lineIn = ({ type, do: what, before, rings: pulses, ...line }) => line;
/** Whether a to-do's words pulse: its time has come, and it wasn't stopped or switched off. */
const rings = ({ alert }, now = Date.now()) => !!alert && !alert.off && !alert.seen && alert.due <= now;

/** The list. Throws, with the file's path, where there is a file that is no such list or can't be read. */
function read(dir) {
  const file = path.join(dir, NAME), no = (why) => new Error(`${file}: ${why}`);
  let text = '', kept = null;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return []; throw no(e.message); }
  try { kept = JSON.parse(text); } catch (_) { throw no('it is not valid JSON'); /* not JSON.parse's own words: they may quote a to-do */ }
  const items = kept && kept.items;
  if (!Array.isArray(items) || !items.every((x) => x && isId(x.id) && typeof x.text === 'string')) throw no('it holds no list of to-dos');
  return items.map(lineOf);
}
const write = (dir, items) => writeAtomic(path.join(dir, NAME), `${JSON.stringify({ items }, null, 2)}\n`);

/**
 * What `items` are after a change: `items` itself where it changes nothing. The page asks for each but `read`, what the
 * words came to once they were read: their `alert`, if any. New words wait for that where they come with `typed`; what
 * was offered under an answer (chatOffer.js) comes with its `alert`.
 */
function changed(items, asked, now = Date.now()) {
  const { do: what, id, text, typed, alert, off, before } = asked, words = wordsOf(text), one = items.find((x) => x.id === id);
  const to = (next) => items.map((x) => (x === one ? next : x)), ringing = !!one && rings(one, now);
  const stopped = ringing && { alert: { ...one.alert, seen: true } };
  if (what === 'add' && words) return [...items, { id: randomUUID(), text: words, copied: false, ...timeOf({ typed, alert }) }];
  if (what === 'copied' && one && (!one.copied || ringing)) return to({ ...one, copied: true, ...stopped });
  if (what === 'seen' && ringing) return to({ ...one, ...stopped });
  if (what === 'bell' && one && one.alert && !one.alert.off !== !off) return to({ ...one, ...timeOf({ alert: { ...one.alert, off: !!off } }) });
  if (what === 'edit' && one && words && words !== one.text) return to({ id, text: words, copied: one.copied, ...timeOf({ typed }) });
  // not where the words have changed since they were sent, nor where another window was first
  if (what === 'read' && one && one.typed && one.typed.at === typed.at && one.text === text) return to(lineOf({ ...one, typed: undefined, alert }));
  if (what === 'remove' && one) return items.filter((x) => x !== one);
  if (what === 'put' && !one && isId(id) && words) {   // one that was removed, where it was
    const next = items.findIndex((x) => x.id === before);
    return items.toSpliced(next < 0 ? items.length : next, 0, lineOf({ ...lineIn(asked), text: words }));
  }
  return items;
}

const LEFT_MS = 2000;   // a lock older than this was left by a window that went while it had it: a change takes some milliseconds
const pause = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2);
/**
 * Runs `go` while no other window changes the list: of two that read it, change it and write it at once, the later would
 * undo the other's. The lock is a file that one window alone can make, and that window removes it. One that was left is
 * never removed, as two could do that and each take the other's new one for it: the next number is used (chatClaims.js).
 */
function alone(dir, go) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (let n = 0; ;) {
    const lock = path.join(dir, `${NAME}.lock${n}`);
    try { fs.closeSync(fs.openSync(lock, 'wx', 0o600)); } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      if (isLeft(lock)) n++; else pause();
      continue;
    }
    try { return go(); } finally { try { fs.unlinkSync(lock); } catch (_) { /* it is soon one that was left */ } }
  }
}
function isLeft(lock) {
  try { return Math.abs(Date.now() - fs.statSync(lock).mtimeMs) > LEFT_MS; } catch (_) { return false; /* removed just now */ }
}

/**
 * Makes that change in the file, read anew, as another window may have changed it. Whether it changed anything. Throws
 * where it can't be made.
 */
function change(dir, asked, now = Date.now()) {
  return alone(dir, () => {
    const was = read(dir), items = changed(was, asked, now);
    if (items !== was) write(dir, items);
    return items !== was;
  });
}

/**
 * Puts what agents left for the list on it, the oldest first, and only then takes it out of their folder: what can't be
 * kept stays there, and this throws. Returns the new lines: each counts as typed when its file was written, in the time
 * `zone`, and waits to be read for a time; with no zone it doesn't. Each window looks there, and the first has them all.
 */
function takeNew(dir, zone, now = Date.now()) {
  const left = path.join(dir, NEW);
  const files = () => { try { return fs.readdirSync(left).filter(isNew).map((name) => path.join(left, name)); } catch (_) { return []; /* no such folder */ } };
  if (!files().length) return [];
  return alone(dir, () => {
    const found = files().map((file) => leftIn(file, now)).filter(Boolean).sort((a, b) => a.at - b.at);
    if (!found.length) return [];
    const items = read(dir), isOn = ({ id }) => items.some((x) => x.id === id);
    const taken = found.filter((one) => !isOn(one)).map(({ id, text, at }) => ({ id, text, copied: false, by: 'agent', ...(typeof zone === 'string' && { typed: { at, zone } }) }));
    if (taken.length) write(dir, [...items, ...taken]);
    for (const { file } of found) try { fs.unlinkSync(file); } catch (_) { /* it stays, and is not added again while it is on the list */ }
    return taken;
  });
}
/**
 * The to-do in one of their files: null where there is none. An empty file may not be written yet, and a large one is no
 * to-do. Its id is made from the file, so that one which is still there once it was added is known again.
 */
function leftIn(file, now) {
  try {
    const is = fs.lstatSync(file), text = is.isFile() && is.size <= LARGEST ? wordsOf(fs.readFileSync(file, 'utf8')) : '';
    const id = createHash('sha256').update(`${path.basename(file)}\n${is.mtimeMs}\n${text}`).digest('hex').slice(0, 32);
    return text ? { file, id, text, at: Math.min(Math.round(is.mtimeMs), now) } : null;
  } catch (_) { return null; /* it has just gone, or can't be read */ }
}

module.exports = { NAME, LONGEST, todoDir, newDir, isNew, read, changed, change, takeNew, rings };
