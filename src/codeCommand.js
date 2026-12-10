'use strict';
// A company's program for Teams' sign-in code page (company.json's teams.codeCommand). It opens Microsoft's page in a
// browser the company's other sign-ins share, so Microsoft knows the person already, and it may fill the code in. It
// gets the page's URL as its last argument and the code in AGENTIC_WORKS_DEVICE_CODE, never on its command line. It is
// run with no shell, stdin and output closed, in a process group of its own, so stopping it takes the browser it opened
// along; it is stopped once the code stops waiting (signed in, cancelled, run out) and after TIMEOUT_MS at most. Its
// exit: 0 or 2 (the window was closed) end quietly; anything else, or no program, and Microsoft's page opens in the
// browser instead (src/getStarted.js).
const childProcess = require('node:child_process');

const DEVICE_CODE_ENV = 'AGENTIC_WORKS_DEVICE_CODE';
const TIMEOUT_MS = 20 * 60e3;   // a Microsoft sign-in code lasts 15 minutes
const KILL_GRACE_MS = 2000;     // from SIGTERM to SIGKILL

/**
 * Start argv (the program, absolute, and its arguments). `done` resolves { code, signal, error, stopped } when it ends
 * (error: the spawn error's code, such as ENOENT; stopped: stop() was called or the time ran out); it never rejects.
 * @param {string[]} argv
 * @param {{ env?: object, spawn?: Function, timeoutMs?: number, killGraceMs?: number }} [o]
 * @returns {{ done: Promise<{ code: number|null, signal: string|null, error: string, stopped: boolean }>, stop: () => void }}
 */
function startCodeCommand(argv, { env = process.env, spawn = childProcess.spawn, timeoutMs = TIMEOUT_MS, killGraceMs = KILL_GRACE_MS } = {}) {
  let child = null, stopped = false, settled = false, resolveDone;
  const done = new Promise((r) => { resolveDone = r; });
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
  const timer = setTimeout(stop, timeoutMs);
  if (timer.unref) timer.unref();
  const finish = (r) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    resolveDone({ code: null, signal: null, error: '', ...r, stopped });
  };
  try {
    child = spawn(argv[0], argv.slice(1), { shell: false, detached: true, stdio: 'ignore', env, windowsHide: true });
  } catch (e) {
    finish({ error: (e && e.code) || 'failed' });
    return { done, stop };
  }
  child.on('error', (e) => finish({ error: (e && e.code) || 'failed' }));
  child.on('exit', (code, signal) => finish({ code, signal }));
  if (child.unref) child.unref();
  return { done, stop };
}

module.exports = { startCodeCommand, DEVICE_CODE_ENV, TIMEOUT_MS };
