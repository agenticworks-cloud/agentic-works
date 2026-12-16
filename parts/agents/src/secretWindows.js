'use strict';
// The client side of the windows' secret sockets (note 123): each VS Code window's Agents part serves the values its
// copies hid on window-<pid>.sock; aw-secret and the output check ask here, and the filter and the output check have
// a window hide an MCP answer (note 126). One request and one reply per connection, each one line of JSON. This file is
// also copied to the terminal program's folder, so it needs only Node built-ins.
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

const MAX_SOCKET_PATH = 100;   // unix socket paths are limited to about 104-108 bytes
const MAX_HITS = 100;

/** The folder the sockets live in; only computed here, the server creates it. */
function socketDir({ env = process.env, home = os.homedir(), uid = process.getuid ? process.getuid() : 0 } = {}) {
  const dir = env.AW_SECRET_SOCKET_DIR || path.join(home, '.local', 'share', 'perch', 'secret-windows');
  return path.join(dir, 'window-9999999.sock').length > MAX_SOCKET_PATH ? path.join(os.tmpdir(), 'aw-secret-' + uid) : dir;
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

/** Sends msg, resolves the parsed reply; null on a timeout, an error or a reply that is not JSON. A dead socket file is removed. */
function request(sock, msg, { timeoutMs = 1500 } = {}) {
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
      if (['ECONNREFUSED', 'ENOENT', 'ENOTSOCK'].includes(e.code)) { try { fs.rmSync(sock, { force: true }); } catch { /* another got there first */ } }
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
 * An MCP answer's texts hidden by a window (note 126): its `hide` request, with each text's field, the holder whose
 * values they become, where they came from, and the look's hits when given. The window AW_SECRET_WINDOW names is asked
 * first, when its socket is listed, then the others listed, in order, one at a time, until one gives a reply that is
 * one: as many strings as were sent, and a notice that is null or a string. Anything else counts as none: {} from a
 * window from before the request, a refusal, nothing, a rejection, a throw. All of them have `timeoutMs` from the
 * start, each request what is left of it. `request`, `listSockets` and `socketDir` are this module's own unless given.
 * @param {string[]} texts
 * @param {{ fields: Array<string|null>, holder: { pid: number, start: string }, where: { item: string },
 *   hits?: Array<object> }} what  sent with the texts: hits only when given
 * @param {{ env?: object, timeoutMs?: number, request?: Function, listSockets?: Function, socketDir?: Function }} [opts]
 * @returns {Promise<{ texts: string[], notice: string|null }|null>}  null for no reply that is one
 */
async function hideInWindows(texts, { fields, holder, where, hits }, { env = process.env, timeoutMs = 5000, request: send = request,
  listSockets: listed = listSockets, socketDir: dirOf = socketDir } = {}) {
  const deadline = Date.now() + timeoutMs;
  const msg = { op: 'hide', texts, fields, holder, where, ...(hits === undefined ? {} : { hits }) };
  try {
    const dir = dirOf({ env });
    const socks = listed(dir);
    const named = path.join(dir, `window-${env.AW_SECRET_WINDOW}.sock`);
    for (const sock of socks.includes(named) ? [named, ...socks.filter((s) => s !== named)] : socks) {
      const left = deadline - Date.now();
      if (left <= 0) break;
      const r = await within(left, () => send(sock, msg, { timeoutMs: left }));
      if (hideReply(r, texts.length)) return { texts: r.texts, notice: r.notice };
    }
  } catch { /* the windows' folder unread: none */ }
  return null;
}

/**
 * Asks every window at once whether any of texts holds a value it keeps; the hits of all windows, one per text they
 * cover (the first, in the windows' order), at most 100. A hit that covers no text, one that doesn't fit, is left out,
 * as the hide and the check leave it out.
 */
async function lookForHeld(texts, { dir = socketDir(), timeoutMs = 1500 } = {}) {
  const per = await Promise.all(listSockets(dir).map(async (sock) => {
    const any = await request(sock, { op: 'any' }, { timeoutMs });
    if (!any || any.any !== true) return [];
    const r = await request(sock, { op: 'look', texts }, { timeoutMs });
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

module.exports = { socketDir, privateFolder, listSockets, request, hideInWindows, lookForHeld };
