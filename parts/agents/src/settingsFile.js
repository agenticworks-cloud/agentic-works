'use strict';
// The settings a Claude Code process is started with (its --settings), where they hold a key or a token. A tab's own has
// to be in them: one in ~/.claude/settings.json, or in a folder's own settings, goes before one in the process's
// environment, and only its --settings go before those (note 213, "Backend-correct tabs", 9). But any user of the machine
// can read a process's arguments (ps). So such settings go in a file that only this user can read, and the argument is
// its path. Claude Code (2.1.321) reads it once, as it starts; it stays as long as the process does all the same: another
// Claude Code that this one starts (a teammate of an agent team's, in a tmux pane) is given its path too, and another
// version may read it again.
// The files are in ~/.cache/agentic-works/launches, named <pid>-<random>.json after the window's extension host (pid).
// Each goes with its process, and those left go as the window closes. Those of a window that was killed go as a later one
// starts, five minutes after they were written at the soonest, or as Agentic Works is uninstalled.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { randomBytes } = require('crypto');
const { CREDENTIAL_VARS } = require('./gateway');
const { isAlive } = require('./workingIcon');

const NAME = /^(\d+)-[0-9a-f]+\.json$/;
const READ_MS = 5 * 60000;   // a file older than this has been read by the process it was made for
const made = new Set();      // the files this process made that are still there

const folder = (home = os.homedir()) => path.join(home, '.cache', 'agentic-works', 'launches');
/** Never throws: a file that can't go now is tried again as the window closes, and as another starts. */
function remove(file) { try { fs.rmSync(file, { force: true }); made.delete(file); } catch (_) { /* as above */ } }

/**
 * Settings as a process is to be given them: with a key or a token in their env, the path of a file made for them;
 * else themselves. `drop` is for when the process has ended, or never started. Throws when the file can't be written:
 * nothing may then be started with these settings, neither as an argument nor without them.
 * @param {object|null|undefined} settings
 * @returns {{ settings: object|string|null|undefined, drop: () => void }}
 */
function privateSettings(settings) {
  const env = (settings && settings.env) || {};
  if (!CREDENTIAL_VARS.some((k) => env[k])) return { settings, drop() {} };
  const dir = folder(), file = path.join(dir, `${process.pid}-${randomBytes(8).toString('hex')}.json`);
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    made.add(file);
    fs.writeFileSync(file, JSON.stringify(settings), { flag: 'wx', mode: 0o600 });
  } catch (e) { remove(file); throw new Error('the settings file with its key could not be written: ' + e.message); }
  return { settings: file, drop: () => remove(file) };
}

/**
 * As a window starts: removes the files of windows whose process is gone, and those of an earlier process with this one's
 * id. One just written stays (READ_MS): its window may be on another machine that shares this home, where its process
 * can't be seen from here, and its Claude Code may not have read it yet. As Agentic Works is uninstalled (src/uninstall.js)
 * there is no wait, as no later window would remove it.
 * @param {{ home?: string, wait?: number, alive?: (pid: number) => boolean }} [o]
 */
function clearLeftovers({ home, wait = READ_MS, alive = isAlive } = {}) {
  const dir = folder(home);
  let names;
  try { names = fs.readdirSync(dir); } catch (_) { return; }   // no folder yet: nothing left over
  for (const name of names) {
    const m = NAME.exec(name), file = path.join(dir, name);
    if (!m || made.has(file) || (Number(m[1]) !== process.pid && alive(Number(m[1])))) continue;
    try { if (!wait || Date.now() - fs.statSync(file).mtimeMs > wait) remove(file); } catch (_) { /* gone already */ }
  }
}

/** As the window closes: removes every file it made that is still there. */
function dropAll() { for (const file of [...made]) remove(file); }

module.exports = { privateSettings, clearLeftovers, dropAll };
