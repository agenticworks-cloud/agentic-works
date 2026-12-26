'use strict';
// Runs every offline test file, several at a time, each a process of its own (note 101, "Tests and packaging"):
// `make test` runs it. The files are the root's (but package.test.js, which needs a built .vsix), those of the scripts
// in .github/, and each part's, by the part's own test script. JOBS=<n> says how many run at a time. With a part
// (parts/agents), only that part's: its own `test:offline` runs it so.
//   node test/runAll.js [checkout [part]]
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const MOST = 8;   // more is no faster: the longest file alone takes as long as the rest do then

/** The test files of `dir`, a folder of `root`, as paths from `root`; none when there is no such folder. */
function testFiles(root, dir) {
  const at = path.join(root, dir);
  return fs.existsSync(at) ? fs.readdirSync(at).filter((f) => f.endsWith('.test.js')).sort().map((f) => `${dir}/${f}`) : [];
}

/**
 * A part's test script as the commands it runs, one test file each: `node x && python3 y` as those, and `node --test
 * <options> test/*.test.js` as one for each file, with the same options. Anything else throws: a script this can't
 * take apart must not pass for one with fewer tests.
 */
function commandsOf(root, part, script) {
  const cwd = path.join(root, part), out = [];
  const refuse = (why) => { throw new Error(`${part}'s test script: ${why}: ${script}`); };
  for (const command of script.split('&&')) {
    const [cmd, ...args] = command.trim().split(/\s+/), last = args.pop();
    if (/[^\w\s./*=-]/.test(command) || cmd.includes('=')) refuse('more than commands joined by &&');
    if (!last) refuse('a command with no test file');
    const star = /^([^*]+)\/\*([\w.]+)$/.exec(last);
    const files = !star ? [last] : !fs.existsSync(path.join(cwd, star[1])) ? []
      : fs.readdirSync(path.join(cwd, star[1])).filter((f) => f.endsWith(star[2])).sort().map((f) => `${star[1]}/${f}`);
    if (!files.length) refuse(`no file is ${last}`);
    for (const file of files) {
      if (!fs.existsSync(path.join(cwd, file))) refuse(`there is no ${file}`);
      out.push({ name: `${part}/${file}`, cwd, cmd: cmd === 'node' ? process.execPath : cmd, args: [...args, file] });
    }
  }
  return out;
}

/** Every offline test file of the checkout, or of its one `part`, as { name, cwd, cmd, args }: the biggest first, as those
 *  take longest. */
function tasksOf(root, part = '') {
  const node = (file) => ({ name: file, cwd: root, cmd: process.execPath, args: [file] });
  const within = (dir) => (fs.existsSync(path.join(root, dir)) ? fs.readdirSync(path.join(root, dir)).sort() : []);
  const tasks = testFiles(root, 'test').filter((f) => f !== 'test/package.test.js').map(node);
  for (const d of within('.github')) tasks.push(...testFiles(root, `.github/${d}/test`).map(node));
  for (const p of within('parts')) {
    const manifest = path.join(root, 'parts', p, 'package.json');
    if (!fs.existsSync(manifest)) continue;
    const { testFiles, scripts = {} } = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    // testFiles is there where test:offline runs this. It is no script: a shell would hand node all the names of a
    // pattern, and node runs the first alone. Where there is test:offline, `test` also uses real sign-ins
    const script = testFiles || scripts['test:offline'] || scripts.test;
    if (script) tasks.push(...commandsOf(root, `parts/${p}`, script));
  }
  const size = (t) => fs.statSync(path.join(root, t.name)).size;
  return tasks.filter((t) => !part || t.name.startsWith(`${part}/`)).map((t) => [size(t), t]).sort((a, b) => b[0] - a[0]).map(([, t]) => t);
}

/** How many run at a time: what JOBS says, else half the cores, so tests with a time limit have room; MOST at most. */
function jobsOf(said, cores) {
  if (!said) return Math.min(MOST, Math.max(1, Math.floor(cores / 2)));
  if (!/^[1-9]\d*$/.test(said)) throw new Error(`JOBS is how many test files run at a time, not "${said}"`);
  return Number(said);
}

/** Runs one: { task, text, failed, seconds }, `text` all it said, `failed` why, '' when it passed. Never rejects. */
function runOne(task, dir, n) {
  return new Promise((resolve) => {
    // to a file, not a pipe: nothing a process hands over as it exits is lost
    const log = path.join(dir, String(n)), fd = fs.openSync(log, 'w'), t0 = Date.now();
    let ended = false;
    const end = (failed) => {
      if (ended) return;
      ended = true;
      fs.closeSync(fd);
      resolve({ task, text: fs.readFileSync(log, 'utf8'), failed, seconds: (Date.now() - t0) / 1000 });
    };
    const child = spawn(task.cmd, task.args, { cwd: task.cwd, stdio: ['ignore', fd, fd] });
    child.on('error', (e) => end(e.message));
    child.on('exit', (code, signal) => end(code === 0 ? '' : signal || `exit ${code}`));
  });
}

async function main(root, part) {
  const tasks = tasksOf(root, part), jobs = jobsOf(process.env.JOBS, os.availableParallelism()), t0 = Date.now();
  if (!tasks.length) throw new Error(`no test files in ${path.join(root, part || '')}`);
  let stopped = false, next = 0;
  process.on('SIGINT', () => { stopped = true; });   // Ctrl-C reaches those running too: they end, and no more start
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'run-')), failed = [];
  const say = (r) => process.stdout.write(`\n── ${r.task.name} (${r.seconds.toFixed(1)} s)\n${r.text}${!r.text || r.text.endsWith('\n') ? '' : '\n'}`);
  try {
    await Promise.all(Array.from({ length: jobs }, async () => {
      while (!stopped && next < tasks.length) {
        const n = next++, r = await runOne(tasks[n], dir, n);
        if (r.failed) { failed.push(r); console.log(`\n✖ ${r.task.name} failed (${r.failed}); what it said comes last`); } else say(r);
      }
    }));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  for (const r of failed) say(r);
  console.log(`\n${next} test files, ${jobs} at a time, ${Math.round((Date.now() - t0) / 1000)} s: ${failed.length ? `${failed.length} failed` : 'all passed'}`);
  for (const r of failed) console.log(`  ✖ ${r.task.name} (${r.failed})`);
  if (stopped) console.log(`stopped, with ${tasks.length - next} not run`);
  if (failed.length || stopped) process.exitCode = 1;
}

if (require.main === module) {
  main(path.resolve(process.argv[2] || path.join(__dirname, '..')), process.argv[3]).catch((e) => { console.error(e.message); process.exitCode = 1; });
}

module.exports = { tasksOf, jobsOf };
