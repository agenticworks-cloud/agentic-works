'use strict';
// VS Code windows of one machine, for the tests of note 225: each a process of its own (windowProcess.js), joined by
// real sockets. They have one home, one list of profiles and one folder of sockets between them, all the test's own, a
// folder named works open in each, and saved state of their own.
//
//   const { office, web, close } = await twoWindows();   // works (desktop) and works (browser)
//   try {
//     const sid = await office.run((w, title) => w.chat({ title }), 'Release notes');
//     await web.until((w, id) => w.perch.others.list().some(({ rows }) => rows.some((r) => r.sid === id)), sid);
//   } finally { await close(); }
//
// A window has:
// - run(fn, ...args): fn(w, ...args) in that window, and what it gives, or its error. The function goes there as its
//   source: it knows `w` (windowProcess.js), its arguments and `require`, and nothing around it here;
// - until(fn, ...args): asks fn again until it gives something true, and gives that; ten seconds at most;
// - pid: another one after each start; it stays once the process has ended;
// - kill(): its process ends at once, as when it breaks; quit(): the window is closed; start(more): it is opened again,
//   on what it had saved, as another process. `more` is what is new in its options from then on;
// - browserGoes(): for one in a browser, which ends without a word, as on a tablet that sleeps. The window runs on, and
//   nothing of its state is saved from then on: the one that comes in its place (`of`) has what there was.
// What is asked of a window that doesn't run, or that ends before it has answered, fails, and says how it ended.
const { fork } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { shortTmp } = require('./shortTmp');
const { DEFAULT_PROFILES } = require('./stubs');

// what is left of the windows as the test ends, however it does: their processes, and the folders they have
const running = new Set(), folders = new Set();
const remove = (dir) => { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 }); folders.delete(dir); };
process.on('exit', () => {
  for (const child of running) child.kill('SIGKILL');
  for (const dir of folders) { try { remove(dir); } catch { /* left for the system */ } }
});

function windowOf(name, { home, env, options }) {
  let child = null, turn = 0, asked = 0;
  const waiting = new Map();   // what was asked of it and isn't answered: { how, done, fail }, by its number

  function ask(how, what) {
    const at = new Error();    // where the test asked: an error of the window's says that
    return new Promise((done, reject) => {
      const fail = (why) => { at.message = `the ${name} window: ${why}`; at.stack = `${at.message}\n${at.stack.split('\n').slice(2).join('\n')}`; reject(at); };
      if (!child) { fail(self.fell || "it doesn't run"); return; }
      waiting.set(++asked, { how, done, fail });
      child.send({ id: asked, how, ...what }, () => { /* one that can't be reached has just ended: `exit`, told in a moment, fails this */ });
    });
  }

  const self = {
    name,
    pid: 0,
    fell: '',   // how it ended, when nothing here ended it
    run: (fn, ...args) => ask('run', { source: String(fn), args }),
    until: (fn, ...args) => ask('until', { source: String(fn), args }),
    start(more) {
      options = { ...options, ...more };
      const c = child = fork(path.join(__dirname, 'windowProcess.js'), { env, serialization: 'advanced', stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
      running.add(c);
      self.pid = c.pid; self.fell = '';
      c.on('message', ({ id, value, error }) => {
        const what = waiting.get(id);
        if (!waiting.delete(id)) return;   // it was killed as it answered
        if (error) what.fail(error); else what.done(value);
      });
      c.gone = new Promise((done) => {
        c.once('exit', (code, signal) => {
          running.delete(c);
          child = null;
          if (!c.told) self.fell = `it ended by itself: ${signal || `exit ${code}`}`;
          for (const { how, done: closed, fail } of waiting.values()) if (how === 'quit' && code === 0) closed(); else fail(self.fell || 'it was ended');
          waiting.clear();
          done();
        });
      });
      return ask('start', { name, home, file: path.join(home, `${name}.json`), turn: ++turn, options });
    },
    async kill() {
      const c = child;
      if (!c) return ask('kill');   // fails, and says why
      c.told = true; c.kill('SIGKILL');
      return c.gone;
    },
    quit() { if (child) child.told = true; return ask('quit'); },
    browserGoes: () => self.run((w) => { w.save = () => {}; }),
    async end() { if (child) await self.kill(); },
  };
  return self;
}

/**
 * Starts the windows, each on what the test says of it, by its name: install's options (stubs.js), with `state` for
 * what it had saved, and `link` for its connection (windowProcess.js). `office` is on the desktop and `web` in a
 * browser; others are named by the test. `profiles` is the machine's list, and `home` a home that the test has made
 * ready. close() ends them all; it throws when one had ended by itself.
 */
async function twoWindows({ office = {}, web = {}, profiles = DEFAULT_PROFILES, home = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-windows-')), ...more } = {}) {
  const sockets = shortTmp('aw-ow-'), env = { ...process.env, HOME: home, USERPROFILE: home, AW_WINDOWS_DIR: path.join(sockets, 'w') };
  for (const dir of [home, sockets]) folders.add(dir);
  for (const k of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'AGENTIC_WORKS_USAGE_DIR', 'AGENTIC_WORKS_LIMITS_DIR', 'AWS_PROFILE', 'AWS_REGION']) delete env[k];
  fs.mkdirSync(path.join(home, 'works'), { recursive: true });
  fs.writeFileSync(path.join(home, 'profiles.json'), JSON.stringify({ version: 1, profiles, last: { claude: null, codex: null } }), { mode: 0o600 });
  const all = Object.entries({ office, web: { uiKind: 2, ...web }, ...more }).map(([name, options]) => windowOf(name, { home, env, options }));
  async function close() {
    const fell = all.filter((x) => x.fell).map((x) => `the ${x.name} window: ${x.fell}`);
    await Promise.all(all.map((x) => x.end()));
    for (const dir of [home, sockets]) remove(dir);
    if (fell.length) throw new Error(fell.join('; '));
  }
  try { await Promise.all(all.map((x) => x.start())); } catch (e) { await close().catch(() => { /* e says it */ }); throw e; }
  return { ...Object.fromEntries(all.map((x) => [x.name, x])), home, sockets: env.AW_WINDOWS_DIR, close };
}

module.exports = { twoWindows };
