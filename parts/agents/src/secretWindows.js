'use strict';
// The client side of the windows' secret sockets (note 123): each VS Code window's Agents part serves the values its
// copies hid on window-<pid>.sock; aw-secret and the output check ask here. One request and one reply per connection,
// each one line of JSON. This file is also copied to the terminal program's folder, so it needs only Node built-ins.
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

/** Asks every window at once whether any of texts holds a value it keeps; the hits of all windows, at most 100. */
async function lookForHeld(texts, { dir = socketDir(), timeoutMs = 1500 } = {}) {
  const per = await Promise.all(listSockets(dir).map(async (sock) => {
    const any = await request(sock, { op: 'any' }, { timeoutMs });
    if (!any || any.any !== true) return [];
    const r = await request(sock, { op: 'look', texts }, { timeoutMs });
    return r && Array.isArray(r.hits) ? r.hits : [];
  }));
  return per.flat().slice(0, MAX_HITS);
}

module.exports = { socketDir, privateFolder, listSockets, request, lookForHeld };
