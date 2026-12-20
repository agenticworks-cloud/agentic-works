'use strict';
// The company's program for its Claude sign-in (company.json's signIn.browserCommand, note 133). It opens Claude Code's
// sign-in page in its own browser, where the company's single sign-on is kept, and catches that browser's request to
// the sign-in's callback. It gets the page's address and the callback prefix as its last two arguments, the email
// step's address in its environment. It is run with no shell, stdin closed, its output read (OUT_MAX at most), in a
// process group of its own, so stopping it takes the browser it opened along; it is stopped once the sign-in is over,
// and after the sign-in's own wait at most. Its exit: 0 with the callback's address on its output, which the window
// then requests as the browser would have; 2, its window was closed; anything else, and the page opens as any Claude
// sign-in's does. The callback's address holds a one-time code: nothing here logs it, and it is never on a command
// line. Modelled on the root's src/codeCommand.js, which the Agents part doesn't require. No VS Code here: the
// window's half is in meterHost.
const childProcess = require('node:child_process');
const net = require('node:net');

const OUT_MAX = 64 * 1024;      // the program's output kept, at most: the rest is dropped
const KILL_GRACE_MS = 2000;     // from SIGTERM to SIGKILL
const DRAIN_MS = 200;           // after the program exits, how long its output may still arrive
const DELIVER_MS = 10000;       // how long Claude Code's listener has to answer the callback
// Claude Code's listener, on this machine: http, localhost or 127.0.0.1, a port, and the slash after it, so that
// nothing after the port can name another host
const ON_THIS_MACHINE = /^http:\/\/(localhost|127\.0\.0\.1):\d{1,5}\//;

/**
 * Start argv (the program, absolute, its arguments, then the page's address and the callback prefix), as given.
 * `started` resolves true once it runs (its spawn event), false when it can't be started (an error before that, such
 * as ENOENT, or a spawn that throws); by its end at the latest, so a child with no word of its start has run unless it
 * ended in an error. `done` resolves { code, signal, error, stopped, out } when it ends (error: the spawn error's code;
 * stopped: stop() was called or the time ran out; out: its output, up to OUT_MAX bytes). Neither rejects. The answer
 * is its exit, not its pipe's close, which a browser it left running may hold: its output is drained for a moment
 * after, or until the pipe closes if that is sooner.
 * @param {string[]} argv
 * @param {{ env?: object, spawn?: Function, timeoutMs?: number, killGraceMs?: number }} [o]  timeoutMs: stopped after
 *   this long (none given: no limit)
 * @returns {{ started: Promise<boolean>,
 *   done: Promise<{ code: number|null, signal: string|null, error: string, stopped: boolean, out: string }>,
 *   stop: () => void }}
 */
function startSignInProgram(argv, { env = process.env, spawn = childProcess.spawn, timeoutMs, killGraceMs = KILL_GRACE_MS } = {}) {
  let child = null, stopped = false, settled = false, resolveDone, resolveStarted, size = 0, drain = null;
  const chunks = [];
  const done = new Promise((r) => { resolveDone = r; });
  const started = new Promise((r) => { resolveStarted = r; });   // its first answer stands: a later one changes nothing
  // its whole process group (it runs detached, a group of its own): the browser it opened goes with it. Windows has no
  // process groups: the program alone
  const group = (sig) => {
    if (!child || !child.pid) return;
    try {
      if (process.platform === 'win32') child.kill(sig);
      else process.kill(-child.pid, sig);
    } catch (_) { /* gone */ }
  };
  const stop = () => {
    if (settled || stopped) return;
    stopped = true;
    group('SIGTERM');
    const k = setTimeout(() => group('SIGKILL'), killGraceMs);
    if (k.unref) k.unref();
  };
  const timer = timeoutMs > 0 ? setTimeout(stop, timeoutMs) : null;
  if (timer && timer.unref) timer.unref();
  const finish = (r) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer); clearTimeout(drain);
    // its pipe let go: a browser it left running may hold it open
    if (child && child.stdout && typeof child.stdout.destroy === 'function') { try { child.stdout.destroy(); } catch (_) { /* gone */ } }
    resolveStarted(!r.error);
    resolveDone({ code: null, signal: null, error: '', ...r, stopped, out: Buffer.concat(chunks).toString('utf8') });
  };
  try {
    child = spawn(argv[0], argv.slice(1), { shell: false, detached: true, stdio: ['ignore', 'pipe', 'ignore'], env, windowsHide: true });
  } catch (e) {
    finish({ error: (e && e.code) || 'failed' });
    return { started, done, stop };
  }
  if (child.stdout) {
    child.stdout.on('data', (b) => {
      if (settled || size >= OUT_MAX) return;
      const part = Buffer.from(b).subarray(0, OUT_MAX - size);
      chunks.push(part);
      size += part.length;
    });
  }
  child.on('spawn', () => resolveStarted(true));
  child.on('error', (e) => { resolveStarted(false); finish({ error: (e && e.code) || 'failed' }); });
  child.on('exit', (code, signal) => { drain = setTimeout(() => finish({ code, signal }), DRAIN_MS); });
  child.on('close', (code, signal) => finish({ code, signal }));
  return { started, done, stop };
}

/**
 * The callback prefix sign-in page `page` names: its `redirect_uri`, when that is Claude Code's listener on this
 * machine (ON_THIS_MACHINE); else '', for a bad address too.
 */
function callbackOf(page) {
  let u;
  try { u = new URL(String(page)); } catch (_) { return ''; }
  const r = u.searchParams.get('redirect_uri') || '';
  return ON_THIS_MACHINE.test(r) ? r : '';
}

/** The first line of `out` that starts with `prefix`, its line end trimmed; '' for none, or an empty prefix. */
function callbackLine(out, prefix) {
  if (!prefix) return '';
  for (const line of String(out || '').split('\n')) {
    const l = line.replace(/\r$/, '');
    if (l.startsWith(prefix)) return l;
  }
  return '';
}

/**
 * The callback's address `url` requested as the browser would have: a GET to Claude Code's listener, which ends the
 * sign-in. Sent over a socket of its own, given the host and port alone, never with the http module: in VS Code's
 * extension host, its proxy agent patches that module in place and logs a request to localhost with its whole
 * address, the one-time code in it. Resolves true on the first byte answered (any status; a redirect isn't followed),
 * the socket then let go; false on an error, a close with no answer, or no answer within `timeoutMs`. An address not
 * on this machine (ON_THIS_MACHINE), or not one at all, is false, with no connection. Never logs, never rejects.
 * @param {string} url
 * @param {{ timeoutMs?: number, connect?: Function }} [o]  connect: net.connect's shape, given `{ host, port }`
 * @returns {Promise<boolean>}
 */
function deliverCallback(url, { timeoutMs = DELIVER_MS, connect = net.connect } = {}) {
  return new Promise((resolve) => {
    let u = null;
    if (typeof url === 'string' && ON_THIS_MACHINE.test(url)) { try { u = new URL(url); } catch (_) { /* a port out of range */ } }
    if (!u) { resolve(false); return; }
    const host = u.hostname, port = Number(u.port || 80);
    let settled = false, socket = null, timer = null;
    const end = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { if (socket) socket.destroy(); } catch (_) { /* gone */ }
      resolve(ok);
    };
    timer = setTimeout(() => end(false), timeoutMs);
    try {
      socket = connect({ host, port });
      socket.on('error', () => end(false));
      socket.on('close', () => end(false));   // closed with no answer
      socket.on('data', () => end(true));     // its first byte: answered
      socket.on('connect', () => {
        try { socket.write(`GET ${u.pathname}${u.search} HTTP/1.1\r\nHost: ${host}:${port}\r\nConnection: close\r\n\r\n`); } catch (_) { end(false); }
      });
    } catch (_) { end(false); }
  });
}

module.exports = { OUT_MAX, startSignInProgram, callbackOf, callbackLine, deliverCallback };
