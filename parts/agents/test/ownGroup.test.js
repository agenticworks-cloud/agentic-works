'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createOwnGroups } = require('../src/ownGroup');
const { ClaudeAgent } = require('../src/claudeAgent');
const { CodexAgent } = require('../src/codexAgent');

const USER = '/user.slice/user-1000.slice/user@1000.service/app.slice';
const VSCODE = `${USER}/app-acme\\x2dworks_code-50.scope`;

/** A window (pid 50) with child processes: { pid: { exe, argv, group } }, on two threads; and what systemd was asked. */
function machine(children, { group = VSCODE, platform = 'linux', fail } = {}) {
  const asked = [], said = [], pids = Object.keys(children).filter((p) => !children[p].inner);
  const files = { '/proc/50/cgroup': `0::${group}\n`, '/proc/50/task/50/children': `${pids.slice(0, 1).join(' ')} `, '/proc/50/task/51/children': pids.slice(1).map((p) => `${p} `).join('') };
  for (const [pid, c] of Object.entries(children)) {
    files[`/proc/${pid}/cgroup`] = `0::${c.group || group}\n`;
    files[`/proc/${pid}/stat`] = `${pid} (x y) S 50 ${pid} ${'0 '.repeat(16)}777 0`;
    files[`/proc/${pid}/cmdline`] = c.argv.join('\0') + '\0';
    files[`/proc/${pid}/environ`] = c.env === undefined ? 'HOME=/h\0AW_SECRET_WINDOW=50\0A=b\0' : c.env;
    files[`/proc/${pid}/task/${pid}/children`] = (c.has || []).map((p) => `${p} `).join('');
  }
  const gone = (p) => { throw Object.assign(new Error(`ENOENT: ${p}`), { code: 'ENOENT' }); };
  const fake = {
    readFileSync: (p) => (p in files ? files[p] : gone(p)),
    readdirSync: (p) => {
      const pid = p.split('/')[2];
      return pid === '50' ? ['50', '51', '52'] : children[pid] ? [pid] : gone(p);   // 52 ends as it is read
    },
    readlinkSync: (p) => { const pid = p.split('/')[2]; return children[pid] ? children[pid].exe : gone(p); },
  };
  const execFile = (cmd, args, o, done) => { asked.push([cmd, ...args]); done(fail ? Object.assign(new Error(`Command failed: ${cmd} ${args.join(' ')}\n${fail}`), { code: 1 }) : null, '', fail || ''); };
  return { asked, said, files, look: createOwnGroups({ pid: 50, platform, fs: fake, execFile, trace: (l) => said.push(l) }) };
}
const claude = { exe: '/opt/claude', argv: ['/opt/claude', '--verbose'] };
const codex = { exe: '/usr/bin/node', argv: ['node', '/opt/node_modules/@openai/codex/bin/codex.js', 'exec'] };
const other = { exe: '/usr/bin/git', argv: ['git', 'status'] };
const moved = (m) => m.asked.map((a) => a.slice(a.indexOf('PIDs') + 3, a.indexOf('OOMPolicy')).join(' '));

test('each agent\'s program the window has started gets a group of its own, and nothing else does', () => {
  const m = machine({ 60: claude, 61: other, 62: codex });
  m.look();
  assert.deepStrictEqual(m.asked[0], ['busctl', '--user', '--quiet', 'call', 'org.freedesktop.systemd1', '/org/freedesktop/systemd1',
    'org.freedesktop.systemd1.Manager', 'StartTransientUnit', 'ssa(sv)a(sa(sv))', 'app-agenticworks.tab-60_777.scope', 'fail', '4',
    'Description', 's', 'A tab of Agentic Works', 'PIDs', 'au', '1', '60', 'OOMPolicy', 's', 'continue',
    'CollectMode', 's', 'inactive-or-failed', '0']);
  assert.deepStrictEqual(moved(m), ['60', '62']);
  assert.deepStrictEqual(m.said, []);
});

test('one that has its own group is left there; one still in the window\'s is asked for once', () => {
  const m = machine({ 60: { ...claude, group: `${USER}/app-agenticworks.tab-60_777.scope` }, 61: claude });
  m.look(); m.look();
  assert.deepStrictEqual(moved(m), ['61'], 'asked for once, also while systemd is still at it');
  // another program with the number of one that has ended
  m.files['/proc/61/stat'] = m.files['/proc/61/stat'].replace('777', '888');
  m.look();
  assert.deepStrictEqual(moved(m), ['61', '61']);
  assert.match(m.asked[1].join(' '), /tab-61_888\.scope/);
});

// a program that ends before systemd is there makes it refuse them all, and Codex runs short ones as it starts
test('of what the program has started already, only the agent itself goes with it', () => {
  const m = machine({ 62: { ...codex, has: [65, 67, 63] }, 63: { exe: '/opt/codex', argv: ['codex'], inner: true, has: [64] },
    64: { ...other, inner: true }, 65: { ...other, inner: true } });   // 67 has ended
  m.look();
  assert.deepStrictEqual(moved(m), ['62 63']);
  assert.strictEqual(m.asked[0][m.asked[0].indexOf('au') + 1], '2');
});

test('Codex\'s own program, started while its script was on its way, is moved at the next look', () => {
  const m = machine({ 62: { ...codex, group: `${USER}/app-agenticworks.tab-62_777.scope`, has: [67, 63] }, 63: { exe: '/opt/codex', argv: ['codex'], inner: true, group: VSCODE } });
  m.look(); m.look();
  assert.deepStrictEqual(moved(m), ['63']);
});

test('an agent that ends while it is looked at doesn\'t keep the others from their groups', () => {
  const m = machine({ 60: claude, 61: claude, 62: codex });
  delete m.files['/proc/60/environ'];
  m.look();
  assert.deepStrictEqual(moved(m), ['61', '62']);
});

test('another extension\'s Claude Code or Codex, or another window\'s, is left alone', () => {
  const m = machine({ 60: { ...codex, env: 'HOME=/h\0' }, 61: { ...claude, env: 'AW_SECRET_WINDOW=5\0' }, 62: { ...claude, env: 'XAW_SECRET_WINDOW=50\0AW_SECRET_WINDOW=501' } });
  m.look();
  assert.deepStrictEqual(m.asked, []);
});

test('nothing is asked where the window is in no such group of the user\'s systemd', () => {
  for (const [group, platform] of [
    ['/user.slice/user-1000.slice/session-3.scope', 'linux'],                // over ssh: the user's systemd can't move it
    [`${USER}/code-server.service`, 'linux'],                                 // a service: stopping it stops its tabs
    ['/', 'linux'], ['/docker/abc', 'linux'], [VSCODE, 'darwin'], [VSCODE, 'win32'],
  ]) {
    const m = machine({ 60: claude }, { group, platform });
    m.look();
    assert.deepStrictEqual([m.asked, m.said], [[], []], `${platform} ${group}`);
  }
});

test('systemd that refuses is said once, and stops nothing', () => {
  const m = machine({ 60: claude, 61: claude }, { fail: 'Call failed: No such process\nmore' });
  m.look(); m.look();
  assert.deepStrictEqual(moved(m), ['60', '61', '60', '61'], 'and asked again');
  assert.deepStrictEqual(m.said, ['a tab\'s programs stay in VS Code\'s own group (note 211): Call failed: No such process']);
});

test('no busctl at all: the reason is the error\'s own', () => {
  const m = machine({ 60: claude }), look = createOwnGroups({ pid: 50, platform: 'linux', trace: (l) => m.said.push(l),
    fs: { ...fs, readFileSync: (p) => m.files[p], readdirSync: (p) => [p.split('/')[2]], readlinkSync: () => '/opt/claude' },
    execFile: (cmd, args, o, done) => done(new Error('spawn busctl ENOENT'), '', '') });
  look();
  assert.deepStrictEqual(m.said, ['a tab\'s programs stay in VS Code\'s own group (note 211): spawn busctl ENOENT']);
});

test('a system that can\'t be read, and an execFile that throws, stop nothing', () => {
  const m = machine({ 60: claude });
  for (const f of Object.keys(m.files)) { const was = m.files[f]; delete m.files[f]; m.look(); m.files[f] = was; }
  const look = createOwnGroups({ pid: 50, platform: 'linux', fs: {}, execFile: () => {} });
  assert.doesNotThrow(look);
});

test('an execFile that throws stops nothing', () => {
  const m = machine({ 60: claude }), look = createOwnGroups({ pid: 50, platform: 'linux', trace: (l) => m.said.push(l),
    fs: { ...fs, readFileSync: (p) => m.files[p], readdirSync: (p) => [p.split('/')[2]], readlinkSync: () => '/opt/claude' }, execFile: () => { throw new Error('no'); } });
  look();
  assert.deepStrictEqual(m.said, ['a tab\'s programs stay in VS Code\'s own group (note 211): no']);
});

test('with nothing given, it looks at this process\'s own programs, and asks the busctl on the PATH', { skip: process.platform !== 'linux' }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'own-group-')), had = process.env.PATH, read = fs.readFileSync, asked = path.join(dir, 'asked');
  fs.copyFileSync('/bin/sh', path.join(dir, 'claude')); fs.chmodSync(path.join(dir, 'claude'), 0o755);
  fs.writeFileSync(path.join(dir, 'busctl'), `#!/bin/sh\nprintf '%s ' "$@" > '${asked}.new'; mv '${asked}.new' '${asked}'; exit 1\n`, { mode: 0o755 });
  const child = spawn(path.join(dir, 'claude'), ['-c', 'read x'], { stdio: ['pipe', 'ignore', 'ignore'], env: { ...process.env, AW_SECRET_WINDOW: String(process.pid) } });
  t.after(() => { process.env.PATH = had; fs.readFileSync = read; child.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  // but for the group, which is another where the tests run in a container
  fs.readFileSync = (p, ...a) => (/^\/proc\/\d+\/cgroup$/.test(p) ? `0::${VSCODE}\n` : read(p, ...a));
  process.env.PATH = `${dir}:${had}`;
  createOwnGroups()();
  for (let i = 0; i < 200 && !fs.existsSync(asked); i++) await new Promise((r) => setTimeout(r, 25));
  assert.match(read(asked, 'utf8'), new RegExp(`tab-${child.pid}_\\d+\\.scope fail 4 .* PIDs au 1 ${child.pid} `));
  await new Promise((r) => setTimeout(r, 50));   // its refusal, with nobody to tell
});

test('a Claude tab says that its program has started, right after, and goes on when that fails', async () => {
  const seen = [];
  const sdk = { query: () => { seen.push('query'); return (async function* () { seen.push('read'); yield { type: 'other' }; })(); } };
  for (const spawned of [() => { seen.push('spawned'); }, () => { seen.push('spawned'); throw new Error('no'); }]) {
    const said = [];
    const a = new ClaudeAgent({ cwd: '/w', executable: '/nonexistent/perch-test/claude', emit: (e) => said.push(e), askPermission: async () => ({ decision: 'deny' }), sdk, spawned });
    await a.done;
    assert.deepStrictEqual(seen.splice(0), ['query', 'spawned', 'read']);
    assert.deepStrictEqual(said.filter((e) => e.kind === 'error'), []);
  }
});

test('a Codex tab says so twice a turn: as Codex starts, before its first event, and with that', async () => {
  for (const fails of [false, true]) {
    const seen = [], said = [];
    const spawned = () => { seen.push('spawned'); if (fails) throw new Error('no'); };
    const a = new CodexAgent({ cwd: '/tmp', emit: (e) => said.push(e), watch: false, spawned });
    await a.ready;
    // Codex starts as the first event is asked for: a look before that would find no program
    const events = async function* () { seen.push('starts'); await new Promise((r) => setTimeout(r, 20)); seen.push('first'); yield { type: 'turn.started' }; seen.push('second'); yield { type: 'turn.started' }; };
    a._thread = () => ({ runStreamed: async () => ({ events: events() }) });
    await a.send('one'); await a.send('two');
    const turn = ['starts', 'spawned', 'first', 'spawned', 'second'];
    assert.deepStrictEqual(seen, [...turn, ...turn]);
    assert.deepStrictEqual(said.filter((e) => e.kind === 'error'), []);
    a.dispose();
  }
});
