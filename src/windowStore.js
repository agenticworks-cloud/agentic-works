'use strict';
// What VS Code keeps of a window in its own folders (docs/notes/151-window.one-for-every-repository.md): how long the
// window has been open, whether its folder was open in an earlier run, text that isn't saved, its profile, and its store,
// which holds its tabs and what each extension keeps of it. All of it is read but for one thing: the store is copied for
// the workspace file that the window goes over to. None of this is VS Code's API: it is laid out as in 1.148. What looks
// otherwise is answered so that the window stays where it is.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const JUST_OPENED_MS = 30000;
const WINDOW = /^window\d+$/;
const DB = 'state.vscdb';
const MARK = 'agentic-works.json';   // in a copied store: which run made it, and its database as it was then
// of a store, what isn't copied: whose it is, and which process has it open
const NOT_COPIED = new Set(['workspace.json', 'vscode.lock']);
const TRIES = 5;
const FOLDERS_MAX = 500e6;   // bytes, of a store's folders and of every try: the window's start waits for the copy

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Where the window's things are, from the addresses VS Code gives an extension (`context`'s storageUri and logUri): the
 * data folder, `stores` with every window's store in it, this window's `store`, the log folders of this `run` of VS Code,
 * of this `window` in it and of Agentic Works there (`logs`). null for a window with no folder or on another computer,
 * and when they are laid out in another way.
 */
function placesOf({ storageUri, logUri }) {
  if (!storageUri || !logUri || storageUri.scheme !== 'file' || logUri.scheme !== 'file') return null;
  const store = path.dirname(storageUri.fsPath), stores = path.dirname(store), user = path.dirname(stores);
  const host = path.dirname(logUri.fsPath), window = path.dirname(host), run = path.dirname(window);
  if (path.basename(stores) !== 'workspaceStorage' || path.basename(user) !== 'User') return null;
  if (path.basename(host) !== 'exthost' || !WINDOW.test(path.basename(window))) return null;
  return { data: path.dirname(user), stores, store, run, window, logs: logUri.fsPath };
}

/** What VS Code names a workspace by, from its file's path, and a window's backups, from its folder's or file's. */
const idOf = (p, platform = process.platform) => crypto.createHash('md5').update(platform === 'linux' ? p : p.toLowerCase()).digest('hex');

// when a folder was made; 0 when it isn't there, and when the disk doesn't say
const bornAt = (p, stat = fs.statSync) => { try { return stat(p).birthtimeMs; } catch (e) { return 0; } };

/** Whether the window has only just been opened, rather than loaded again or its extensions started again. */
function justOpened({ window }, { now = Date.now(), stat } = {}) {
  const born = bornAt(window, stat);
  return born > 0 && now - born > -1000 && now - born <= JUST_OPENED_MS;
}

/** Whether the window's folder was open in an earlier run of VS Code. */
function openedBefore({ store, run }, { stat } = {}) {
  const made = bornAt(store, stat);
  return made > 0 && made < bornAt(run, stat);
}

/** Whether the window on `at`, a folder or a workspace's file, has text that isn't saved; true when it can't be told. */
function unsaved({ data }, at, platform) {
  const any = (dir) => fs.readdirSync(dir, { withFileTypes: true }).some((e) => !e.isDirectory() || any(path.join(dir, e.name)));
  try {
    return any(path.join(data, 'Backups', idOf(at, platform)));
  } catch (e) {
    return e.code !== 'ENOENT';
  }
}

/**
 * The profile to open a file with, so that the window on `uri`, a folder or a workspace's file, keeps its own: { name },
 * '' when VS Code has no other profile. null when it can't be told, or can't be said: VS Code takes a profile by its name,
 * makes a new one of a name it doesn't know, and translates the name of its own.
 */
function profileFor({ data }, uri, language) {
  try {
    const kept = JSON.parse(fs.readFileSync(path.join(data, 'User', 'globalStorage', 'storage.json'), 'utf8'));
    if (!isObject(kept)) return null;
    const named = kept.userDataProfiles === undefined ? [] : kept.userDataProfiles;
    if (!Array.isArray(named)) return null;
    if (!named.length) return { name: '' };
    const id = kept.profileAssociations.workspaces[uri];
    if (id === '__default__profile__') return /^en\b/i.test(language) ? { name: 'Default' } : null;
    const its = named.find((p) => path.basename(p.location) === id);
    return its ? { name: its.name } : null;
  } catch (e) {
    return null;
  }
}

/** The log folders of the run's other windows, closed ones too. Throws when they can't be read. */
const otherWindows = ({ run, window }) => fs.readdirSync(run).filter((d) => WINDOW.test(d)).map((d) => path.join(run, d)).filter((d) => d !== window);

// the files and links of one part of a store, each by its path from there: all in its folder `part`, or, for '', those in
// none of its folders
function filesIn(store, part) {
  return fs.readdirSync(path.join(store, part), { withFileTypes: true }).flatMap((e) => {
    const rel = path.join(part, e.name), link = e.isSymbolicLink();
    if (e.isDirectory()) return part ? filesIn(store, rel) : [];
    if (!(e.isFile() || link) || NOT_COPIED.has(rel)) return [];
    const { size, mtimeMs } = fs.lstatSync(path.join(store, rel));
    return [{ rel, link, size, mtimeMs }];
  });
}

// the bytes in a file, or in all files below a folder. What goes meanwhile, or can't be read, counts for nothing
function sizeOf(at) {
  try {
    const stat = fs.lstatSync(at);
    return stat.isDirectory() ? fs.readdirSync(at).reduce((n, name) => n + sizeOf(path.join(at, name)), 0) : stat.size;
  } catch (e) {
    return 0;
  }
}

// a store's folders, one for each extension that keeps files of the window and some of VS Code's own, the smallest first
const foldersIn = (store) => fs.readdirSync(store, { withFileTypes: true }).filter((e) => e.isDirectory())
  .map(({ name }) => ({ name, size: sizeOf(path.join(store, name)) })).sort((a, b) => a.size - b.size);

// copies one part of a store: the paths of its files. null when it was written to meanwhile: VS Code's database has a write
// under way, or the part isn't now what was copied
async function copyPart(from, to, part, copyFile) {
  try {
    const files = filesIn(from, part);
    if (files.some((f) => f.rel === `${DB}-journal`)) return null;
    for (const { rel, link } of files) {
      const [source, target] = [path.join(from, rel), path.join(to, rel)];
      fs.mkdirSync(path.dirname(target), { recursive: true });
      if (link) fs.symlinkSync(fs.readlinkSync(source), target);
      else await copyFile(source, target);
    }
    return JSON.stringify(filesIn(from, part)) === JSON.stringify(files) ? files.map((f) => f.rel) : null;
  } catch (e) {
    if (e.code === 'ENOENT') return null;   // one of them went
    throw e;
  }
}

// whether a store may be made there: none is, or one that an earlier run copied and that no window has used since. One of
// this run's may have a window on its way to it
function isFree(store, run) {
  if (!fs.existsSync(store)) return true;
  try {
    const mark = JSON.parse(fs.readFileSync(path.join(store, MARK), 'utf8')), { size, mtimeMs } = fs.statSync(path.join(store, DB));
    return mark.run !== run && mark.size === size && mark.mtimeMs === mtimeMs;
  } catch (e) {
    return false;
  }
}

const clone = (from, to) => fs.promises.copyFile(from, to, fs.constants.COPYFILE_FICLONE);

/**
 * Copies the window's store for the workspace of `file`, whose address is `uri`. It gets its name once it is made. Of its
 * folders no more than `limit` bytes are copied, the smaller ones first, each try counted. The others are left out, and one
 * that is written to all the time: an extension's index, say, which it makes again. `log` is told of them. False when the
 * file has a store of its own already; throws when it can't be made, and leaves nothing behind.
 */
async function copyStore({ stores, store, run }, file, uri, { log, platform, pause = 100, copyFile = clone, limit = FOLDERS_MAX }) {
  const its = path.join(stores, idOf(file, platform)), tmp = `${its}.agentic-works-${process.pid}`, by = path.basename(run);
  if (!isFree(its, by)) return false;
  const clear = (dir) => fs.rmSync(dir, { recursive: true, force: true }), copied = [];
  let room = limit;
  const take = async (part, size) => {   // whether it was at rest, and is copied
    for (let tries = 1; tries <= TRIES && size <= room; tries++) {
      if (tries > 1) await new Promise((r) => setTimeout(r, pause));
      room -= size;
      const files = await copyPart(store, tmp, part, copyFile);
      if (files) { copied.push(files); return true; }
      clear(path.join(tmp, part));
    }
    return false;
  };
  try {
    clear(tmp);
    if (!await take('', 0)) throw new Error('VS Code went on writing to the window\'s store');
    for (const { name, size } of foldersIn(store)) {
      const why = size > room ? `it is ${Math.ceil(size / 1e6)} MB` : 'it is written to all the time';
      if (!await take(name, size)) log(`What ${name} keeps of this window isn't copied for ${file}, where it starts afresh: ${why}`);
    }
    fs.writeFileSync(path.join(tmp, 'workspace.json'), JSON.stringify({ workspace: uri }, null, 2));
    const { size, mtimeMs } = fs.statSync(path.join(tmp, DB));
    fs.writeFileSync(path.join(tmp, MARK), JSON.stringify({ run: by, size, mtimeMs }));
    if (!isFree(its, by)) return false;   // another window was faster
    clear(its);
    fs.renameSync(tmp, its);
    // 30 s after its start VS Code deletes each folder there that no window has and whose name isn't as long as its own
    if (copied.flat().every((rel) => fs.lstatSync(path.join(its, rel), { throwIfNoEntry: false }))) return true;
    clear(its);
    throw new Error('VS Code cleared some of the copy away as it was made');
  } finally {
    clear(tmp);
  }
}

module.exports = { placesOf, idOf, justOpened, openedBefore, unsaved, profileFor, otherWindows, copyStore };
