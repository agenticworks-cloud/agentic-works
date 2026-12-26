'use strict';
// The company's program for days off (company.json's teams.timeOff; note 314), for the Teams calendar's Time off. Each
// question is one run of it: JSON on its stdin, one JSON answer on its stdout. It runs with no shell, one question at a
// time, since the program may work a web page as the person; `kept`, what it has on this computer, doesn't wait its turn.
// Its stderr isn't read, and nothing it says is logged but that it failed: an answer is the person's own.
const childProcess = require('node:child_process');

const ANSWER_MS = 5 * 60e3;
const SIGN_IN_MS = 12 * 60e3;   // the person signs in, in a window of the program's
const ANSWER_MAX = 4 * 1024 * 1024;
const KILL_GRACE_MS = 2000;

/**
 * @param {{ name: string, command: string[], env: () => object, spawn?: Function, log?: (line: string) => void, answerMs?: number }} o
 *   command: the program, absolute, and its arguments
 * @returns {{ name: string, ask: (question: object) => Promise<object>, dispose: () => void }} ask never rejects:
 *   { ok: false, error } when the program can't be run or doesn't answer
 */
function createTimeOff({ name, command, env, spawn = childProcess.spawn, log = () => {}, answerMs }) {
  let last = Promise.resolve(), disposed = false;
  const running = new Set();

  function run(q) {
    return new Promise((resolve) => {
      // one that may have filed or cancelled something isn't to be asked again blindly
      const acts = !!q.confirm, look = acts ? ` Look in ${name} before you try again.` : '';
      let child, out = '', done = false, timer = null;
      const end = (answer, why) => {
        if (done) return;
        done = true; clearTimeout(timer); running.delete(r);
        if (why) log(`${name}, ${q.ask}: ${why}`);
        resolve(answer);
      };
      const kill = (sig) => { try { if (process.platform === 'win32') child.kill(sig); else process.kill(-child.pid, sig); } catch (_) { /* gone */ } };
      const stop = () => { kill('SIGTERM'); const k = setTimeout(() => kill('SIGKILL'), KILL_GRACE_MS); if (k.unref) k.unref(); };
      const r = { acts, stop: () => { stop(); end({ ok: false, error: 'stopped' }); } };
      try { child = spawn(command[0], command.slice(1), { shell: false, detached: true, stdio: ['pipe', 'pipe', 'ignore'], env: env(), windowsHide: true }); } catch (e) {
        return end({ ok: false, error: `The program for ${name} can't be started.` }, (e && e.code) || 'not started');
      }
      running.add(r);
      timer = setTimeout(() => { stop(); end({ ok: false, error: `${name} didn't answer in time.${look}` }, 'no answer in time'); }, answerMs || (q.ask === 'signIn' ? SIGN_IN_MS : ANSWER_MS));
      if (timer.unref) timer.unref();
      child.on('error', (e) => end({ ok: false, error: `The program for ${name} can't be started.` }, (e && e.code) || 'not started'));
      if (!child.stdout || !child.stdin) return undefined;   // no pipes to be had (EMFILE): 'error' follows
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (t) => { out += t; if (out.length > ANSWER_MAX) { stop(); end({ ok: false, error: `${name}'s answer is too long.${look}` }, 'too long an answer'); } });
      child.on('close', (code) => {
        let a = null;
        try { a = JSON.parse(out); } catch (_) { /* below */ }
        if (a && typeof a === 'object' && typeof a.ok === 'boolean') return end(a, a.ok ? '' : 'it answered with an error');
        end({ ok: false, error: `The program for ${name} didn't answer.${look}` }, `no answer (exit ${code})`);
      });
      child.stdin.on('error', () => { /* it ended without reading: 'close' says so */ });
      child.stdin.end(JSON.stringify(q));
    });
  }

  return {
    name,
    ask(q) {
      const go = () => (disposed ? { ok: false, error: 'stopped' } : run(q));
      if (q.ask === 'kept') return Promise.resolve(go());
      const answer = last.then(go);
      last = answer;
      return answer;
    },
    /** The window is closing: what only reads stops; a request already on its way is left to finish. */
    dispose() { disposed = true; for (const r of [...running]) if (!r.acts) r.stop(); },
  };
}

module.exports = { createTimeOff };
