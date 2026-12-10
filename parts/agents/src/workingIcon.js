'use strict';
// A working tab's icon (note 101, "A working tab draws the company's mark"). While a tab whose icon is the company's
// mark works, its icon is the company file's icons.working: an .svg that draws the mark. VS Code draws a tab's icon as
// an image and runs one animation for each file, shared by every tab showing it (a query on the file's link is dropped),
// so a tab that starts working would join that animation halfway. The window's drawing tabs show one copy instead, and
// a tab that starts working makes a new one, under a new name, for all of them: they start over together, in step. The
// copies are in the Agents part's own storage, named <pid>-<n>-light.svg and <pid>-<n>-dark.svg after the window's
// extension host (pid); the last drawing tab's stop removes its pair, a window's close removes what it made, and a
// window's start removes the copies of windows whose process is gone.
const fs = require('fs');
const path = require('path');

const NAME = /^(\d+)-\d+-(light|dark)\.svg$/;
let copies = 0;   // for the whole process, so two windows' parts in one process (as under test) never share a name

/** Whether a process is still there; one of another user's counts as there. */
function isAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return !!(e && e.code === 'EPERM'); }
}

/**
 * The copies in `dir` for the process `pid`. `alive` says whether another window's process is still there; `log` is told
 * what went wrong. Nothing here throws.
 */
function workingIcons({ dir, pid = process.pid, alive = isAlive, log = () => {} }) {
  const made = new Set();
  const say = (e) => log(`a working tab's icon: ${(e && e.message) || e}`);
  const remove = (f) => { try { fs.rmSync(f, { force: true }); made.delete(f); } catch (e) { say(e); } };
  return {
    /** A new pair, { light, dark }: paths of copies of `working`'s files; null when it couldn't be made. */
    copy(working) {
      const n = ++copies, pair = { light: path.join(dir, `${pid}-${n}-light.svg`), dark: path.join(dir, `${pid}-${n}-dark.svg`) };
      try {
        fs.mkdirSync(dir, { recursive: true });
        for (const k of ['light', 'dark']) { fs.copyFileSync(working[k], pair[k]); made.add(pair[k]); }
        return pair;
      } catch (e) {
        say(e);
        remove(pair.light); remove(pair.dark);
        return null;
      }
    },
    /** Removes a pair that copy() made; none, or one gone already, is no harm. */
    drop(pair) { if (pair) { remove(pair.light); remove(pair.dark); } },
    /** As the window starts: removes the copies of windows whose process is gone. */
    clearLeftovers() {
      let names;
      try { names = fs.readdirSync(dir); } catch (_) { return; }   // no folder yet: nothing left over
      for (const f of names) {
        const m = NAME.exec(f), owner = m ? Number(m[1]) : null;
        if (m && owner !== pid && !alive(owner)) remove(path.join(dir, f));
      }
    },
    /** As the window closes: removes every copy it made that is still there. */
    dropAll() { for (const f of [...made]) remove(f); },
  };
}

module.exports = { workingIcons, isAlive };
