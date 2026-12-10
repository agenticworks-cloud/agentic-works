'use strict';
// The profile list's one file, shared by every VS Code window and install on the machine. Writes are atomic
// (temp file, flushed to disk, then rename), and a file that can't be read is never written over.
const fs = require('fs');
const path = require('path');
const { cleanList, emptyList, PROFILES_FILE } = require('./profiles');
const { expandHome } = require('./gateway');

/**
 * The list in a file. A missing or blank file is ok and empty. One that can't be parsed, or isn't a list of this
 * version, is not ok (and `update` then leaves it alone). Never throws. A later build that changes the file's
 * shape, new profile fields included, must bump `version`, so that older installs leave the file alone.
 */
function readProfilesFile(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
    return e.code === 'ENOENT' ? { list: emptyList(), ok: true } : { list: emptyList(), ok: false };
  }
  if (!text.trim()) return { list: emptyList(), ok: true };
  try {
    const raw = JSON.parse(text);
    const plain = raw && typeof raw === 'object' && !Array.isArray(raw);
    if (!plain || (raw.profiles !== undefined && !Array.isArray(raw.profiles)) || (raw.version !== undefined && raw.version !== 1)) {
      return { list: emptyList(), ok: false };
    }
    return { list: cleanList(raw), ok: true };
  } catch { return { list: emptyList(), ok: false }; }
}

class ProfileStore {
  /**
   * Reads the file at once. `onChange(list)` is called when the list changes, by `update` or by another writer. `ok` is
   * false while the file could not be read at the start and no good read has come since: the list is then empty for
   * want of the file, not for want of profiles.
   */
  constructor({ file = process.env.PERCH_PROFILES_FILE || expandHome(PROFILES_FILE), onChange } = {}) {
    this.file = file;
    this.onChange = onChange || (() => {});
    this.watcher = null;
    const read = readProfilesFile(file);
    this.list = read.list;
    this.ok = read.ok;
  }

  /**
   * Re-reads the file, applies `fn(list) -> list`, writes the result and returns it. A result the same as the file's list
   * is not written: it is returned, and held as `.list` (which another writer may have left behind the file). Throws,
   * writing nothing, if the file can't be read.
   *
   * There is no lock between windows: two windows writing in the same instant each read the list before the other's
   * write, and one update is lost (the last rename wins). Note 205 accepts this: a person changes the list in one
   * window at a time, and each write is whole, never a mix of two.
   */
  update(fn) {
    const read = readProfilesFile(this.file);
    if (!read.ok) throw new Error(`profiles.json could not be read: ${this.file}`);
    this.ok = true;
    const was = JSON.stringify(read.list);   // before fn, which may change the list it is given
    const list = cleanList(fn(read.list));
    if (JSON.stringify(list) === was) {
      if (JSON.stringify(this.list) !== was) { this.list = list; this.onChange(list); }
      return list;
    }
    const dir = path.dirname(this.file);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmp = path.join(dir, `.${path.basename(this.file)}.${process.pid}.${Date.now()}.tmp`);
    try {
      const fd = fs.openSync(tmp, 'wx', 0o600);   // new, never one that is there
      try {
        fs.writeFileSync(fd, JSON.stringify(list, null, 2) + '\n');
        fs.fsyncSync(fd);   // on disk before it is put in place: a crash leaves the old list or the new, never an empty file
      } finally { fs.closeSync(fd); }
      fs.renameSync(tmp, this.file);
    } catch (e) {
      try { fs.rmSync(tmp, { force: true }); } catch { /* nothing to remove */ }
      throw e;
    }
    this.list = list;
    this.onChange(list);
    return list;
  }

  /**
   * Follows the file: another window's write updates `.list` and calls `onChange`. Watches the folder, as a rename
   * replaces the file. The watch alone never keeps the process running.
   */
  watch() {
    if (this.watcher) return;
    const dir = path.dirname(this.file), base = path.basename(this.file);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    this.watcher = fs.watch(dir, { persistent: false }, (_event, name) => {
      if (name && name !== base) return;
      const read = readProfilesFile(this.file);
      if (!read.ok) return;
      this.ok = true;
      if (JSON.stringify(read.list) === JSON.stringify(this.list)) return;
      this.list = read.list;
      this.onChange(read.list);
    });
    this.watcher.on('error', () => {});
  }

  /** Stops watching. Harmless when called again. */
  dispose() {
    if (this.watcher) this.watcher.close();
    this.watcher = null;
  }
}

module.exports = { ProfileStore, readProfilesFile };
