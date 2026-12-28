'use strict';
// A company gateway's key helper (company.json's gateway.keyCommand): a program that prints a fresh key on stdout and
// nothing else, progress and errors on stderr; exit 0 with a key, 2 when the person didn't finish signing in, anything
// else a failure. It is run here, in the process that checks and saves the key, so the key never leaves it: argv and
// no shell, stdin closed, a timeout (a sign-in window may be open), stdout capped. The answer is the key, or a reason
// fit for the page: the helper's last stderr line with anything key-shaped masked, one line, at most 200 characters.
// Neither the key nor stdout is ever in a reason. (Design: docs/notes/101-agentic-works.md, "A key helper for the company
// gateway".)
const { spawn } = require('node:child_process');

const TIMEOUT_MS = 12 * 60e3;
const MAX_STDOUT = 64 * 1024;
const MAX_STDERR = 64 * 1024;
const MAX_REASON = 200;
const DRAIN_MS = 200;        // after the helper exits, how long its output may still arrive
const KILL_GRACE_MS = 2000;  // from SIGTERM to SIGKILL
const PREFIX = "Couldn't get a key automatically:";
const TEXT = {
  signIn: "The sign-in wasn't completed.",
  missing: "The key helper isn't installed.",
  timeout: 'That took too long.',
  cancelled: 'Cancelled.',
};

/** A stderr line made safe for the page: key-shaped words masked (sk-…, any run of 20 or more), one line, ≤200. */
function maskReason(line) {
  let s = String(line || '').replace(/[\r\n\t]+/g, ' ').trim();
  s = s.replace(/(?<![A-Za-z0-9])sk-[^\s"'`()<>[\]{},;]*/g, '…').replace(/[^\s"'`()<>[\]{},;]{20,}/g, '…');
  return s.length > MAX_REASON ? s.slice(0, MAX_REASON - 1) + '…' : s;
}

/** A stderr line without its leading `name: ` (the helper's own name), for the reason that follows it. */
const unprefix = (line) => String(line || '').replace(/^\s*[A-Za-z0-9._-]+:\s+(?=\S)/, '');

/** The last non-empty line of stderr. */
function lastLine(stderr) {
  const lines = String(stderr || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return lines.length ? lines[lines.length - 1] : '';
}

const failed = (reason) => ({ ok: false, text: `${PREFIX} ${maskReason(reason) || 'the key helper gave no reason.'}` });

/**
 * Run a helper program, once: argv and no shell, its own process group, a timeout, stdout capped. Its stdin is closed,
 * or, with `input`, gets that text and is closed after it; a program that ends without reading it is no error. Resolves
 * the raw outcome, never rejects: `end` is 'exit' (with `code` or `signal`, and `stdout`, held only for this),
 * 'timeout' (with the `stdout` it had printed by then), 'tooMuch' (stdout over `maxStdout`), 'cancelled' (`signal`
 * aborted), 'missing' (ENOENT, or an argv that is no program) or 'unstartable' (any other spawn error, with its
 * `errCode`). `lastErr` is the last non-empty stderr line, not yet masked. `onProgress` gets each line the helper
 * writes to stderr as it comes, without a leading `name: ` and masked as a reason is.
 * @param {string[]} argv the program (absolute) and its arguments
 * @param {{ timeoutMs?: number, env?: object, cwd?: string, drainMs?: number, killGraceMs?: number,
 *   signal?: AbortSignal, onProgress?: (line: string) => void, maxStdout?: number, input?: string }} [o]
 */
function runHelper(argv, { timeoutMs = TIMEOUT_MS, env = process.env, cwd, drainMs = DRAIN_MS, killGraceMs = KILL_GRACE_MS, signal, onProgress, maxStdout = MAX_STDOUT, input } = {}) {
  return new Promise((resolve) => {
    let child, done = false, out = [], outLen = 0, err = '', partial = '', timedOut = false, tooMuch = false, exited = false;
    const timers = [];
    const later = (ms, f) => { const t = setTimeout(f, ms); timers.push(t); return t; };
    // the helper's whole process group (it runs detached, as a group of its own): a browser or a refresher it left
    // behind goes with it. Windows has no process groups: the helper alone.
    const signalGroup = (sig) => {
      if (!child || !child.pid) return;
      try {
        if (process.platform === 'win32') child.kill(sig);
        else process.kill(-child.pid, sig);
      } catch (_) { /* gone */ }
    };
    const finish = (r) => {
      if (done) return;
      done = true;
      if (signal) signal.removeEventListener('abort', cancelled);
      for (const t of timers) clearTimeout(t);
      out = [];   // stdout is held no longer than needed
      // a leftover child may hold the pipes open: they are let go, and what is left of the group is stopped
      if (child) {
        for (const p of [child.stdout, child.stderr]) { try { p.destroy(); } catch (_) { /* gone */ } }
        signalGroup('SIGTERM');
        const k = setTimeout(() => signalGroup('SIGKILL'), killGraceMs);
        if (k.unref) k.unref();
        if (child.unref) child.unref();
      }
      resolve(r);
    };
    const stop = () => {
      signalGroup('SIGTERM');
      later(killGraceMs, () => {
        signalGroup('SIGKILL');
        // a helper that does not end even then: answered anyway
        later(drainMs, () => settle(null, 'SIGKILL'));
      });
    };
    const outcome = (end, code = null, sig = null, stdout = '', errCode = null) => ({ end, code, signal: sig, stdout, lastErr: lastLine(err), errCode });
    const settle = (code, sig) => {
      if (timedOut) { finish(outcome('timeout', null, null, Buffer.concat(out).toString('utf8'))); return; }
      if (tooMuch) { finish(outcome('tooMuch')); return; }
      finish(outcome('exit', code, sig, Buffer.concat(out).toString('utf8')));
    };
    const cancelled = () => finish(outcome('cancelled'));
    if (signal && signal.aborted) { cancelled(); return; }
    if (signal) signal.addEventListener('abort', cancelled, { once: true });
    if (!Array.isArray(argv) || !argv.length || typeof argv[0] !== 'string' || !argv[0]) { finish(outcome('missing')); return; }
    try {
      child = spawn(argv[0], argv.slice(1), { shell: false, detached: true, stdio: [typeof input === 'string' ? 'pipe' : 'ignore', 'pipe', 'pipe'], env, cwd, windowsHide: true });
    } catch (e) {
      finish(e && e.code === 'ENOENT' ? outcome('missing') : outcome('unstartable', null, null, '', (e && e.code) || null));
      return;
    }
    child.on('error', (e) => {
      // only the code: a spawn error's message names the program, nothing else, but keep to the known words
      if (e && e.code === 'ENOENT') finish(outcome('missing'));
      else finish(outcome('unstartable', null, null, '', (e && e.code) || null));
    });
    if (!child.stdout) return;   // no pipes to be had (EMFILE): 'error' follows
    if (typeof input === 'string') {
      child.stdin.on('error', () => { /* it ended or closed it without reading: its exit code says what happened */ });
      child.stdin.end(input);
    }
    child.stdout.on('data', (b) => {
      if (tooMuch) return;
      outLen += b.length;
      if (outLen > maxStdout) { tooMuch = true; out = []; stop(); return; }
      out.push(b);
    });
    child.stderr.on('data', (b) => {
      const text = b.toString('utf8');
      err = (err + text).slice(-MAX_STDERR);
      if (!onProgress) return;
      const lines = (partial + text).split(/\r?\n/);
      partial = lines.pop().slice(-MAX_STDERR);
      for (const l of lines) {
        const line = maskReason(unprefix(l));
        if (line && !done) { try { onProgress(line); } catch (_) { /* the page's trouble, not the run's */ } }
      }
    });
    // the answer is the helper's exit, not its pipes' close (a child it left may hold them): its output is drained for
    // a moment, or until the pipes close if that is sooner
    child.on('exit', (code, signal) => {
      exited = true;
      // when the time is up the pipes are looked at once more: in a window that was busy meanwhile, the timer comes
      // before output that is there already is read
      later(drainMs, () => setImmediate(() => settle(code, signal)));
      child.on('close', () => settle(code, signal));
    });
    later(timeoutMs, () => { if (!exited) { timedOut = true; stop(); } });
  });
}

/**
 * Run the key helper. Resolves `{ ok: true, key }` or `{ ok: false, text }` (with `cancelled: true` when `signal` was
 * aborted); never rejects. `onProgress` is as for `runHelper`, so a page can say what the helper is doing.
 * @param {string[]} argv the program (absolute) and its arguments
 * @param {object} [o] as `runHelper`'s, less `maxStdout`
 */
async function runKeyCommand(argv, o = {}) {
  const r = await runHelper(argv, { ...o, maxStdout: MAX_STDOUT });
  switch (r.end) {
    case 'timeout': return { ok: false, text: TEXT.timeout };
    case 'cancelled': return { ok: false, cancelled: true, text: TEXT.cancelled };
    case 'missing': return { ok: false, text: TEXT.missing };
    case 'tooMuch': return failed('the key helper printed more than a key.');
    case 'unstartable': return failed(r.errCode ? `the key helper could not be started (${r.errCode}).` : 'the key helper could not be started.');
  }
  if (r.code === 0) {
    const key = r.stdout.trim();
    return key ? { ok: true, key } : failed(r.lastErr || 'the key helper printed no key.');
  }
  if (r.code === 2) return { ok: false, text: TEXT.signIn };
  return failed(r.lastErr || (r.signal ? `the key helper was stopped (${r.signal}).` : `the key helper exited with code ${r.code}.`));
}

module.exports = { runKeyCommand, runHelper, maskReason, unprefix, TIMEOUT_MS, TEXT, PREFIX };
