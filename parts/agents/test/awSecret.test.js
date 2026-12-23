'use strict';
// aw-secret (bin/aw-secret.js, note 721): the program an agent's command runs to fetch a value the copy hid.
// a run that stops before it prints 'awSecret tests passed' fails
process.exitCode = 1;
delete process.env.AW_SECRET_SOCKET_DIR;
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { main } = require('../bin/aw-secret');
const { createHeldValues, startSecretServer } = require('../src/secretServer');
const { shortTmp } = require('./shortTmp');

const j = (...parts) => parts.join('');
const made = [];
// short, as a socket's path must be, whatever TMPDIR is (shortTmp.js)
const tmp = (prefix) => { const d = shortTmp(prefix); made.push(d); return d; };
process.env.HOME = tmp('aw-home-');   // never this machine's: an older version's windows are asked too

const S = j('wJalrXUtnFEMI', '/K7MDENG/', 'bPxRfiCYEXAMPLEKEY');
const H = 'k7q2xm';
const q = (s) => s.split("'").join(`'"'"'`);
const wrap = (cmd) => ['/bin/bash', '-c', "source /tmp/snap.sh && eval '" + q(cmd) + "' < /dev/null && pwd -P >| /tmp/claude-4e9f-cwd"];
const P = (pid, ppid, argv, exe, start = 's' + pid) => ({ pid, ppid, start, exe, argv });
const fake = (list) => { const m = new Map(list.map((p) => [p.pid, p])); return (pid) => m.get(pid) || null; };
const claude = P(20, 1, ['/x/native-binary/claude'], '/x/native-binary/claude');
const fetchH = (h) => `v="$('/p/aw-secret' ${h})" || exit 1; aws configure set aws_secret_access_key "$v"`;
// the aw-secret process (pid 40) runs under the agent's shell (pid 30), which Claude Code (pid 20) started
let n = 0;   // each run is a command of its own (the window remembers an answer per command)
const chain = (cmd) => fake([P(40, 30, ['node', 'aw-secret.js', H], '/usr/bin/node'), P(30, 20, wrap(cmd), '/bin/bash', 's30-' + (++n)), claude]);
const noAgent = fake([P(40, 30, ['node'], '/usr/bin/node'), P(30, 25, ['bash', '-c', fetchH(H)], '/bin/bash'), P(25, 1, ['bash'], '/bin/bash')]);

const sink = () => ({ text: '', write(t, cb) { this.text += t; if (typeof cb === 'function') cb(); return true; } });
async function run(args, { readProc, dir, dirs = [dir], waitMs } = {}) {
  const out = sink(), err = sink(), kills = [];
  const code = await main({ argv: args, env: {}, pid: 40, readProc, kill: (...a) => kills.push(a), dirs, out, err, waitMs });
  return { code, out: out.text, err: err.text, kills };
}

(async () => {
  const servers = [];
  try {
    const dir = path.join(tmp('aw-cli-'), 'w');
    const held = createHeldValues();
    let procs = chain(fetchH(H)), asks = 0, answer = () => true;
    const shown = [];   // what each ask showed
    const ask = (x) => { asks++; shown.push(x); return Promise.resolve(answer()); };
    const emptyDir = path.join(tmp('aw-none-'), 'w');

    // usage, before anything else
    const usage = 'aw-secret: usage: aw-secret <handle>\n';
    for (const args of [[], [H, 'x'], ['K7Q2XM'], ['k7q2x'], ['k7q2x1']]) {
      assert.deepStrictEqual(await run(args, { readProc: procs, dir }), { code: 1, out: '', err: usage, kills: [[30, 'SIGTERM']] });
      assert.deepStrictEqual(await run(args, { readProc: noAgent, dir }), { code: 1, out: '', err: usage, kills: [] });
    }
    // no agent among the parents: nothing signalled
    assert.deepStrictEqual(await run([H], { readProc: noAgent, dir }),
      { code: 1, out: '', err: "aw-secret: not run by an agent's command\n", kills: [] });
    // too long: no ask
    const longCmd = fetchH(H) + ' # ' + 'x'.repeat(2000);
    assert.deepStrictEqual(await run([H], { readProc: chain(longCmd), dir }), {
      code: 1, out: '', kills: [[30, 'SIGTERM']],
      err: "aw-secret: the agent's command is too long to show (over 2,000 characters); use the value in a shorter command\n" });
    // the command does not name the handle (a script asks)
    assert.deepStrictEqual(await run([H], { readProc: chain('bash setup.sh'), dir }), {
      code: 1, out: '', kills: [[30, 'SIGTERM']],
      err: "aw-secret: the agent's command does not name " + H + '; fetch it in the command itself\n' });
    // no window
    assert.deepStrictEqual(await run([H], { readProc: procs, dir: emptyDir }),
      { code: 1, out: '', err: 'aw-secret: no VS Code window is running\n', kills: [[30, 'SIGTERM']] });
    // the stop reads the shell again, and signals its process group when it leads one, as Claude Code starts each
    // command's shell: the rest of a pipeline (aw-secret h | docker login --password-stdin) stops too. A shell in
    // another's group is signalled alone; a shell gone, or a process that has taken its pid since (another start), not at all
    const grouped = (pgid, later) => {
      const base = chain(fetchH(H));
      let reads = 0;
      return (pid) => {
        const p = base(pid);
        if (pid !== 30 || !p) return p;
        return ++reads > 1 && later ? later({ ...p, pgid }) : { ...p, pgid };
      };
    };
    const noWindow = { code: 1, out: '', err: 'aw-secret: no VS Code window is running\n' };
    assert.deepStrictEqual(await run([H], { readProc: grouped(30), dir: emptyDir }), { ...noWindow, kills: [[-30, 'SIGTERM']] });
    assert.deepStrictEqual(await run([H], { readProc: grouped(20), dir: emptyDir }), { ...noWindow, kills: [[30, 'SIGTERM']] });
    assert.deepStrictEqual(await run([H], { readProc: grouped(30, (p) => ({ ...p, start: 'another' })), dir: emptyDir }), { ...noWindow, kills: [] });
    assert.deepStrictEqual(await run([H], { readProc: grouped(20, (p) => ({ ...p, start: 'another' })), dir: emptyDir }), { ...noWindow, kills: [] });
    assert.deepStrictEqual(await run([H], { readProc: grouped(30, () => null), dir: emptyDir }), { ...noWindow, kills: [] });
    assert.deepStrictEqual(await run(['K7Q2XM'], { readProc: grouped(30), dir: emptyDir }), { code: 1, out: '', err: usage, kills: [[-30, 'SIGTERM']] });

    const server = await startSecretServer({ dir, held, ask, readProc: (pid) => procs(pid), pid: 4242, waitMs: 50 });
    servers.push(server);
    const noTab = 'aw-secret: no window holds ' + H + '; open the chat (or email, ticket, page, PR) in VS Code, or read it again through the tool that showed it\n';
    assert.deepStrictEqual(await run([H], { readProc: procs, dir }), { code: 1, out: '', err: noTab, kills: [[30, 'SIGTERM']] });
    assert.strictEqual(asks, 0);

    held.hold('teams:build', [{ handle: H, value: S, rule: 'AWS access key', where: { item: 'Build chat' } }]);
    // allow: the value, no newline, nothing signalled
    assert.deepStrictEqual(await run([H], { readProc: procs, dir }), { code: 0, out: S, err: '', kills: [] });
    assert.strictEqual(asks, 1);
    // a command with its own <, which Claude Code wraps with no < /dev/null, under a machine's setup of thousands of
    // characters: the agent's command is what is asked about, short enough to ask
    const setup = 'source /home/user/.cache/shell-snapshot.sh && ' + Array.from({ length: 150 }, (_, i) => `[ -f /home/user/.env.d/${i}.sh ] && . /home/user/.env.d/${i}.sh`).join(' && ');
    const mysql = `v="$('/p/aw-secret' ${H})" || exit 1; mysql -u app -p"$v" app < /home/user/dump.sql`;
    const own = ['/bin/bash', '-c', setup + " && eval '" + q(mysql) + "' && pwd -P >| /tmp/claude-1234-cwd"];
    assert.ok(own[2].length > 2000);
    procs = fake([P(40, 30, ['node', 'aw-secret.js', H], '/usr/bin/node'), P(30, 20, own, '/bin/bash', 's30-own'), claude]);
    asks = 0; shown.length = 0;
    assert.deepStrictEqual(await run([H], { readProc: procs, dir }), { code: 0, out: S, err: '', kills: [] });
    assert.deepStrictEqual([asks, shown.map((x) => x.command)], [1, [mysql]], 'the window asked once, showing the command the agent wrote');
    procs = chain(fetchH(H));
    // a second window that does not hold it changes nothing
    const dir2 = dir; // same folder: another server, another pid
    const other = await startSecretServer({ dir: dir2, held: createHeldValues(), ask, readProc: (pid) => procs(pid), pid: 4241, waitMs: 50 });
    servers.push(other); procs = chain(fetchH(H));
    assert.deepStrictEqual(await run([H], { readProc: procs, dir }), { code: 0, out: S, err: '', kills: [] });
    // the windows' folder open to others: no window there is asked anything, whatever answers in it
    fs.chmodSync(dir, 0o755); procs = chain(fetchH(H)); asks = 0;
    assert.deepStrictEqual(await run([H], { readProc: procs, dir }),
      { code: 1, out: '', err: 'aw-secret: no VS Code window is running\n', kills: [[30, 'SIGTERM']] });
    assert.strictEqual(asks, 0);
    fs.chmodSync(dir, 0o700);
    // deny
    answer = () => false; procs = chain(fetchH(H));
    assert.deepStrictEqual(await run([H], { readProc: procs, dir }),
      { code: 1, out: '', err: 'aw-secret: the user said no\n', kills: [[30, 'SIGTERM']] });
    // no answer within the window's wait (50 ms here): the 90 s line
    answer = () => new Promise(() => {}); procs = chain(fetchH(H));
    assert.deepStrictEqual(await run([H], { readProc: procs, dir }),
      { code: 1, out: '', err: 'aw-secret: no answer within 90 s\n', kills: [[30, 'SIGTERM']] });
    // a window that goes away during the ask: the no-tab line, not the 90 s one
    const dying = await startSecretServer({ dir: tmp('aw-die-'), held, ask: () => new Promise(() => {}), readProc: (pid) => procs(pid), pid: 4243, waitMs: 60000 });
    servers.push(dying);
    procs = chain(fetchH(H));
    const t0 = Date.now();
    const pending = run([H], { readProc: procs, dir: path.dirname(dying.path) });
    setTimeout(() => dying.close(), 100);
    const r = await pending;
    assert.deepStrictEqual([r.code, r.out, r.err, r.kills], [1, '', noTab, [[30, 'SIGTERM']]]);
    assert.ok(Date.now() - t0 < 4000);

    // aw-secret finds a value held by an older window (note 131): a fake server in the old folder, asked after the new
    // folder's, which holds nothing; a dead socket there is left in place
    const newer = tmp('aw-new-'), older = tmp('aw-old-');
    const sNew = await startSecretServer({ dir: newer, held: createHeldValues(), ask, readProc: (pid) => procs(pid), pid: 4244, waitMs: 50 });
    servers.push(sNew);
    const oldHeld = createHeldValues();
    oldHeld.hold('teams:old', [{ handle: H, value: S, rule: 'AWS access key', where: { item: 'Old chat' } }]);
    const sOld = await startSecretServer({ dir: older, held: oldHeld, ask, readProc: (pid) => procs(pid), pid: 4245, waitMs: 50 });
    servers.push(sOld);
    const deadOld = path.join(older, 'window-4246.sock');
    fs.writeFileSync(deadOld, '');
    answer = () => true; procs = chain(fetchH(H));
    assert.deepStrictEqual(await run([H], { readProc: procs, dirs: [newer, older] }), { code: 0, out: S, err: '', kills: [] });
    assert.ok(fs.existsSync(deadOld), 'a dead socket in the old folder is left');
    const deadNew = path.join(newer, 'window-4247.sock');
    fs.writeFileSync(deadNew, '');
    procs = chain(fetchH(H));
    assert.strictEqual((await run([H], { readProc: procs, dirs: [newer, older] })).code, 0);
    assert.ok(!fs.existsSync(deadNew), 'a dead socket in the new folder is removed');

    // as the program runs it, with no folders given: the new folder, then the older version's under the home
    const homeOld = path.join(process.env.HOME, '.local', 'share', 'perch', 'secret-windows');
    fs.mkdirSync(homeOld, { recursive: true, mode: 0o700 });
    servers.push(await startSecretServer({ dir: homeOld, held: oldHeld, ask, readProc: (pid) => procs(pid), pid: 4248, waitMs: 50 }));
    procs = chain(fetchH(H));
    const out = sink(), err = sink();
    const code = await main({ argv: [H], env: { AW_SECRET_SOCKET_DIR: newer }, pid: 40, readProc: procs, kill: () => {}, out, err });
    assert.deepStrictEqual([code, out.text, err.text], [0, S, ''], "its own folders take in the older version's");
    console.log('awSecret tests passed');
    process.exitCode = 0;
  } finally {
    for (const s of servers) { try { await s.close(); } catch { /* closed */ } }
    for (const d of made) fs.rmSync(d, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
