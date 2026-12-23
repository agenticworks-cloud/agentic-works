'use strict';
// The client side of the windows' secret sockets (note 721): each VS Code window's Agents part serves the values its
// copies hid on window-<pid>.sock; aw-secret and the output check ask here, and the filter and the output check have
// a window hide an MCP answer (note 723). One request and one reply per connection, each one line of JSON. This file is
// also copied to the terminal program's folder, so it needs only Node built-ins.
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

const MAX_SOCKET_PATH = 100;   // unix socket paths are limited to about 104-108 bytes
const MAX_HITS = 100;

/** The folder of the windows' sockets, and of the handles' key (note 131): the key is kept here even when the sockets fall back to the temp folder. */
const windowsDir = (home = os.homedir()) => path.join(home, '.local', 'share', 'agentic-works', 'secret-windows');

/** Where an older version's windows serve (before note 131); they keep being asked while it is a folder. */
const oldSocketDir = (home = os.homedir()) => path.join(home, '.local', 'share', 'perch', 'secret-windows');

/** The folder the sockets live in; only computed here, the server creates it. */
function socketDir({ env = process.env, home = os.homedir(), uid = process.getuid ? process.getuid() : 0 } = {}) {
  const dir = env.AW_SECRET_SOCKET_DIR || windowsDir(home);
  return path.join(dir, 'window-9999999.sock').length > MAX_SOCKET_PATH ? path.join(os.tmpdir(), 'aw-secret-' + uid) : dir;
}

/** The folders to ask, in order: socketDir(...), then an older version's, when it is a folder and not already listed. */
function socketDirs({ env = process.env, home = os.homedir(), uid } = {}) {
  const dirs = [socketDir({ env, home, uid })];
  const old = oldSocketDir(home);
  try { if (!dirs.includes(old) && fs.lstatSync(old).isDirectory()) dirs.push(old); } catch { /* no older windows */ }
  return dirs;
}

/**
 * Whether dir is a folder only this user can open: a directory, not a link, this user's own, with no bit for its group
 * or others. The clients ask no window in a folder that is not, and the server serves in none: in the temp folder's
 * fallback, another user could have made the folder first. Where there is no getuid (Windows), no folder is.
 */
function privateFolder(dir, { uid = process.getuid ? process.getuid() : null } = {}) {
  if (!Number.isInteger(uid)) return false;
  try {
    const st = fs.lstatSync(dir);
    return st.isDirectory() && st.uid === uid && (st.mode & 0o077) === 0;
  } catch { return false; }
}

/** The window-<pid>.sock paths in dir, sorted; none in a folder that is not this user's alone. */
function listSockets(dir, { uid } = {}) {
  if (!privateFolder(dir, { uid })) return [];
  try { return fs.readdirSync(dir).filter((n) => /^window-\d+\.sock$/.test(n)).sort().map((n) => path.join(dir, n)); } catch { return []; }
}

/**
 * Sends msg, resolves the parsed reply; null on a timeout, an error or a reply that is not JSON. A dead socket file is
 * removed, but with keepDead (a socket in an older version's folder) it is left where it is.
 */
function request(sock, msg, { timeoutMs = 1500, keepDead = false } = {}) {
  return new Promise((resolve) => {
    let buf = '', over = false;
    const c = net.connect(sock);
    const done = (v) => { if (over) return; over = true; clearTimeout(timer); c.destroy(); resolve(v); };
    const timer = setTimeout(() => done(null), timeoutMs);
    c.setEncoding('utf8');
    c.on('connect', () => c.write(JSON.stringify(msg) + '\n'));
    c.on('data', (d) => {
      buf += d;
      const nl = buf.indexOf('\n');
      if (nl < 0) return;
      let r = null;
      try { r = JSON.parse(buf.slice(0, nl)); } catch { r = null; }
      done(r);
    });
    c.on('end', () => done(null));
    c.on('error', (e) => {
      if (!keepDead && ['ECONNREFUSED', 'ENOENT', 'ENOTSOCK'].includes(e.code)) { try { fs.rmSync(sock, { force: true }); } catch { /* another got there first */ } }
      done(null);
    });
  });
}

/** What `ask` gives, or null when it throws, rejects, or hasn't settled within `ms`. */
function within(ms, ask) {
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(resolve, ms, null); });
  const asked = new Promise((resolve) => resolve(ask())).catch(() => null);
  return Promise.race([asked, late]).finally(() => clearTimeout(timer));
}

/**
 * Whether r is a hide's reply to n texts: an object with n strings in `texts` (a hole is none), and a notice that is
 * null or a string.
 */
const hideReply = (r, n) => r !== null && typeof r === 'object' && !Array.isArray(r) && Array.isArray(r.texts) && r.texts.length === n
  && Array.from(r.texts).every((t) => typeof t === 'string') && (r.notice === null || typeof r.notice === 'string');

/**
 * An MCP answer's texts hidden by a window (note 723): its `hide` request, with each text's field, the holder whose
 * values they become, where they came from, and the look's hits when given. The window AW_SECRET_WINDOW names is asked
 * first, when its socket is listed in any of the folders, then the others listed, in the folders' order (socketDirs), one
 * at a time, until one gives a reply that is one: as many strings as were sent, and a notice that is null or a string.
 * A socket in a folder after the first (an older version's) is asked with keepDead. Anything else counts as none: {}
 * from a window from before the request, a refusal, nothing, a rejection, a throw. All of them have `timeoutMs` from the
 * start, each request what is left of it. `request`, `listSockets` and `socketDirs` are this module's own unless given.
 * @param {string[]} texts
 * @param {{ fields: Array<string|null>, holder: { pid: number, start: string }, where: { item: string },
 *   hits?: Array<object> }} what  sent with the texts: hits only when given
 * @param {{ env?: object, timeoutMs?: number, request?: Function, listSockets?: Function, socketDirs?: Function }} [opts]
 * @returns {Promise<{ texts: string[], notice: string|null }|null>}  null for no reply that is one
 */
async function hideInWindows(texts, { fields, holder, where, hits }, { env = process.env, timeoutMs = 5000, request: send = request,
  listSockets: listed = listSockets, socketDirs: dirsOf = socketDirs } = {}) {
  const deadline = Date.now() + timeoutMs;
  const msg = { op: 'hide', texts, fields, holder, where, ...(hits === undefined ? {} : { hits }) };
  try {
    const socks = dirsOf({ env }).flatMap((dir, i) => listed(dir).map((sock) => ({ sock, keepDead: i > 0 })));
    const named = `window-${env.AW_SECRET_WINDOW}.sock`;
    const first = socks.find((s) => path.basename(s.sock) === named);
    for (const { sock, keepDead } of first ? [first, ...socks.filter((s) => s !== first)] : socks) {
      const left = deadline - Date.now();
      if (left <= 0) break;
      const r = await within(left, () => send(sock, msg, keepDead ? { timeoutMs: left, keepDead } : { timeoutMs: left }));
      if (hideReply(r, texts.length)) return { texts: r.texts, notice: r.notice };
    }
  } catch { /* the windows' folder unread: none */ }
  return null;
}

/**
 * Asks every window at once whether any of texts holds a value it keeps; the hits of all windows, one per text they
 * cover (the first, in the windows' order), at most 100. A hit that covers no text, one that doesn't fit, is left out,
 * as the hide and the check leave it out. It asks the folders of `dirs` in order (socketDirs unless given; `dir` names
 * the one), a socket in a folder after the first with keepDead.
 */
async function lookForHeld(texts, { dir, dirs = dir ? [dir] : socketDirs(), timeoutMs = 1500 } = {}) {
  const socks = dirs.flatMap((d, i) => listSockets(d).map((sock) => ({ sock, keepDead: i > 0 })));
  const per = await Promise.all(socks.map(async ({ sock, keepDead }) => {
    const any = await request(sock, { op: 'any' }, { timeoutMs, keepDead });
    if (!any || any.any !== true) return [];
    const r = await request(sock, { op: 'look', texts }, { timeoutMs, keepDead });
    return r && Array.isArray(r.hits) ? r.hits : [];
  }));
  const hits = [], seen = new Set();
  for (const h of per.flat()) {
    const text = h && typeof h === 'object' && Number.isInteger(h.index) ? texts[h.index] : undefined;
    if (typeof text !== 'string' || !Number.isInteger(h.start) || !Number.isInteger(h.end) || h.start < 0 || h.start >= h.end || h.end > text.length) continue;
    const covered = text.slice(h.start, h.end);
    if (seen.has(covered)) continue;
    seen.add(covered);
    hits.push(h);
    if (hits.length >= MAX_HITS) break;
  }
  return hits;
}

module.exports = { windowsDir, oldSocketDir, socketDir, socketDirs, privateFolder, listSockets, request, hideInWindows, lookForHeld };
