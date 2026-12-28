'use strict';
// The lock a sign-in is renewed under, so that windows never renew it at once: a refresh.lock file in each folder it
// is taken in. auth.js takes it, and it is a file of its own for the keeper to take too (note 140).
const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto');

const LOCK_POLL_MS = 200;
const LOCK_STALE_MS = 90000;
// Why the lock of a folder that is never made can't be made or moved: whoever else takes it can't make it in a folder
// this user can't write either, so it is passed over, as when the folder has gone (ENOENT).
const CANT_LOCK = new Set(['EACCES', 'EPERM', 'EROFS', 'ENOTDIR']);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isFolder = (dir) => { try { return fs.statSync(dir).isDirectory(); } catch { return false; } };

// The lock file holds its owner's id. Release only removes our own; a stale lock is moved aside and checked
// to be the very file we judged stale before it is deleted. Each try again comes after a wait (pollMs), never at
// once: this runs on the extension host. A stale lock that can't be moved aside is waited out and tried again, but
// in a folder that is never made (not `make`) a move that fails with a CANT_LOCK code throws, for takeLocks to pass
// it over. null once giveUp() is true.
async function takeLock(dir, make, { pollMs, staleMs, giveUp }) {
  if (make) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const lock = path.join(dir, 'refresh.lock'), id = `${process.pid}-${crypto.randomBytes(8).toString('hex')}`;
  for (;;) {
    if (giveUp()) return null;
    let fd = null;
    try { fd = fs.openSync(lock, 'wx', 0o600); } catch (e) { if (e.code !== 'EEXIST') throw e; }
    if (fd !== null) {
      try { fs.writeSync(fd, id); } catch (e) {
        // A full disk, say: a lock with no id in it is nobody's to release, and would hold everyone off until stale.
        try { fs.closeSync(fd); } catch { /* ignore */ }
        try { fs.unlinkSync(lock); } catch { /* it goes stale in its time */ }
        throw e;
      }
      return { fd, lock, id };
    }
    let st;
    try { st = fs.statSync(lock); } catch { await sleep(pollMs); continue; } // released just now; retry
    // One whose time is as far ahead is stale too: a crash left it, and this computer's clock has been set back since.
    if (Math.abs(Date.now() - st.mtimeMs) <= staleMs) { await sleep(pollMs); continue; }
    const aside = `${lock}.${id}`;
    try { fs.renameSync(lock, aside); } catch (e) { if (!make && CANT_LOCK.has(e.code)) throw e; await sleep(pollMs); continue; }
    const moved = fs.statSync(aside);
    if (moved.ino !== st.ino || moved.mtimeMs !== st.mtimeMs) { try { fs.linkSync(aside, lock); } catch { /* a newer lock exists; ours is lost */ } } // not the one we judged: put it back
    fs.unlinkSync(aside);
    await sleep(pollMs);
  }
}
function releaseLock({ fd, lock, id }) {
  try { fs.closeSync(fd); } catch { /* ignore */ }
  try { if (fs.readFileSync(lock, 'utf8') === id) fs.unlinkSync(lock); } catch { /* gone or not ours */ }
}

/**
 * The locks of `places` ([{ dir, make }]), taken in that order. A place with `make` has its folder made. One without is
 * taken only while its folder is there: a folder that goes before the lock is opened has nobody left to keep out, and
 * neither has one whose lock can't be made or moved (CANT_LOCK), so the others are held without it.
 * Resolves to what the other functions here take, or to null, with nothing held, once giveUp() is true.
 */
async function takeLocks(places, { pollMs = LOCK_POLL_MS, staleMs = LOCK_STALE_MS, giveUp = () => false } = {}) {
  const held = [];
  try {
    for (const { dir, make } of places) {
      if (!make && !isFolder(dir)) continue;
      let one;
      try { one = await takeLock(dir, make, { pollMs, staleMs, giveUp }); } catch (e) {
        if (!make && (e.code === 'ENOENT' || CANT_LOCK.has(e.code))) continue;
        throw e;
      }
      if (!one) { releaseLocks(held); return null; }
      held.push(one);
    }
  } catch (e) { releaseLocks(held); throw e; }
  return held;
}

/** The locks held are of now, so that nobody judges them stale while their holder is still at work. Never throws. */
function touchLocks(held) {
  const now = new Date();
  // Through the open file, never the path: a lock that has been taken over is another's to keep fresh.
  for (const { fd } of held) { try { fs.futimesSync(fd, now, now); } catch { /* it goes stale in its time */ } }
}

/**
 * Whether the locks held are all still ours: another may have taken over one that had gone stale, as after this
 * computer has slept. It makes them new first, so that what is ours then stays so until it goes stale again. Never
 * throws.
 */
function holdsLocks(held) {
  touchLocks(held);
  return held.every(({ lock, id }) => { try { return fs.readFileSync(lock, 'utf8') === id; } catch { return false; } });
}

/**
 * The last taken is released first. Only what is still ours is removed. `held` is emptied as it goes: a descriptor's
 * number is soon another file's, which a second release must not close, nor a later touch set the time of.
 */
function releaseLocks(held) { while (held.length) releaseLock(held.pop()); }

module.exports = { takeLocks, touchLocks, holdsLocks, releaseLocks };
