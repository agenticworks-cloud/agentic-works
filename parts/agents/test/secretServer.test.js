'use strict';
// The window's secret values (src/secretServer.js, note 123): the handles' key, the values held and looked for, the
// window's socket and its value op with the ask, the ask's words, the shim, and the service the parts use.
// a run that stops before it prints 'secretServer tests passed' fails
process.exitCode = 1;
delete process.env.AW_SECRET_SOCKET_DIR;   // each test says where its sockets go
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const path = require('path');
const { execFileSync } = require('child_process');
const { loadKey, handleOf, createHeldValues, startSecretServer, askText, writeShim, startSecretValues } = require('../src/secretServer');
const { request, socketDir, listSockets } = require('../src/secretWindows');
const { shortTmp } = require('./shortTmp');

const j = (...parts) => parts.join('');
const made = [];
// short, as a socket's path must be, whatever TMPDIR is (shortTmp.js)
const tmp = (prefix) => { const d = shortTmp(prefix); made.push(d); return d; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (pred, what) => { for (let i = 0; i < 400; i++) { if (pred()) return; await sleep(5); } throw new Error('timed out waiting for ' + what); };
const mode = (f) => fs.statSync(f).mode & 0o777;
/** Sends text as it is and gives back all the window answered, up to its end. */
const raw = (sock, text) => new Promise((resolve) => {
  let buf = '';
  const c = net.connect(sock);
  c.setEncoding('utf8');
  c.on('connect', () => c.write(text));
  c.on('data', (d) => { buf += d; });
  c.on('end', () => resolve(buf));
  c.on('error', () => resolve(null));
});

// samples, from pieces: three values of 40, 40 and 24 characters
const S = j('wJalrXUtnFEMI', '/K7MDENG/', 'bPxRfiCYEXAMPLEKEY');
const S2 = j('Zq8vL2nW', 'r5Tx9KpB', '3mYc7HdF', 'j6Gs4QeA', '1uVo0XiN');
const S3 = j('Hy4bN7cQ', '2wEr6TzU', '9iOp1AsD');
const entry = (value, handle, rule = 'Secret assignment', where = { item: 'Build chat' }) => ({ handle, value, rule, where });

// a fake process table, as in agentCommand.test.js: the agent's shell is pid 30, started by Claude Code (pid 20)
const q = (s) => s.split("'").join(`'"'"'`);
const wrap = (cmd) => ['/bin/bash', '-c', "source /tmp/snap.sh && eval '" + q(cmd) + "' < /dev/null && pwd -P >| /tmp/claude-4e9f-cwd"];
const P = (pid, ppid, argv, exe, start = 's' + pid) => ({ pid, ppid, start, exe, argv });
const fake = (list) => { const m = new Map(list.map((p) => [p.pid, p])); return (pid) => m.get(pid) || null; };
const claude = P(20, 1, ['/x/native-binary/claude'], '/x/native-binary/claude');
/** The command the agent wrote: each handle fetched into a variable, as the copy's notice teaches. */
const naming = (...hs) => hs.map((h, i) => `v${i}="$('/p/aw-secret' ${h})" || exit 1`).join('; ') + '; aws configure set aws_secret_access_key "$v0"';
/** A chain, given the shell's start: the agent's shell running cmd. */
const shell = (cmd) => (start) => [P(30, 20, wrap(cmd), '/bin/bash', start), claude];
const scriptChain = shell('bash setup.sh');   // the agent ran a script, and the script asks
const noAgent = (start) => [P(30, 25, ['bash', '-c', naming('k7q2xm')], '/bin/bash', start), P(25, 1, ['bash'], '/bin/bash')];
const longCommand = shell(naming('k7q2xm') + ' # ' + 'x'.repeat(2000));
const namesZ = shell(naming('zzzzzz'));

(async () => {
  const servers = [], services = [];
  try {
    // ---- the handles' key: 32 bytes, file 0600 in a 0700 folder, the same bytes the next time
    const kdir = path.join(tmp('aw-key-'), 'secret-windows');
    const kfile = path.join(kdir, 'handles.key');
    const key = loadKey(kdir);
    assert.ok(Buffer.isBuffer(key) && key.length === 32, '32 bytes');
    assert.deepStrictEqual([mode(kdir), mode(kfile)], [0o700, 0o600]);
    assert.ok(loadKey(kdir).equals(key), 'the same bytes the next time');
    assert.deepStrictEqual(fs.readdirSync(kdir), ['handles.key'], 'nothing else left beside it');
    fs.chmodSync(kfile, 0o644); fs.chmodSync(kdir, 0o755);
    assert.ok(loadKey(kdir).equals(key));
    assert.deepStrictEqual([mode(kdir), mode(kfile)], [0o700, 0o600], 'made private again');
    fs.writeFileSync(kfile, 'short');   // not a key: replaced
    const key2 = loadKey(kdir);
    assert.ok(key2.length === 32 && !key2.equals(key) && loadKey(kdir).equals(key2));

    // ---- a value's handle: six characters, the same for the same key, another under another key
    assert.match(handleOf(key, 'v'), /^[a-z2-7]{6}$/); assert.strictEqual(handleOf(key, 'v'), handleOf(key, 'v')); assert.notStrictEqual(handleOf(key, 'v'), handleOf(key2, 'v'));
    // the first 30 bits of HMAC-SHA256 under the key, as base32
    const bits = [...crypto.createHmac('sha256', key).update(S).digest()].map((b) => b.toString(2).padStart(8, '0')).join('').slice(0, 30);
    assert.strictEqual(handleOf(key, S), bits.match(/.{5}/g).map((b) => 'abcdefghijklmnopqrstuvwxyz234567'[parseInt(b, 2)]).join(''));

    // ---- the values held: hold replaces what a key held; the same value under two keys stays while either holds it
    const hv = createHeldValues();
    assert.strictEqual(hv.any(), false);
    hv.hold('teams:a', [entry(S, 'k7q2xm')]);
    hv.hold('teams:b', [entry(S, 'k7q2xm')]);   // the same chat in another tab
    assert.deepStrictEqual([hv.any(), hv.byHandle('k7q2xm').value], [true, S]);
    hv.release('teams:a');
    assert.strictEqual(hv.byHandle('k7q2xm').value, S, 'still held under the other key');
    hv.hold('teams:b', []);   // its copy holds nothing now
    assert.deepStrictEqual([hv.byHandle('k7q2xm'), hv.any()], [null, false]);
    hv.hold('email:c', [entry(S, 'k7q2xm')]); hv.hold('email:c', [entry(S2, 'p4hd2a')]);
    assert.deepStrictEqual([hv.byHandle('k7q2xm'), hv.byHandle('p4hd2a').value], [null, S2], 'hold replaces');
    assert.strictEqual(hv.byHandle(undefined), null);

    // ---- look: a held value found as it is, as a whole (no letter or digit right before or after it)
    const RX = j('a+b.c(d)', 'e?f[1]/2');   // characters an expression would take for its own
    const lv = createHeldValues();
    lv.hold('k', [entry(S, 'k7q2xm', 'AWS access key'), entry('password', 'aaaaaa'), entry('secret1', 'bbbbbb'),
      entry(j('hunter', '22'), 'cccccc'), entry('abcdefghijkl', 'dddddd'), entry(RX, 'eeeeee')]);
    assert.deepStrictEqual(lv.look(['key=' + S + '.']), [{ index: 0, start: 4, end: 44, rule: 'AWS access key', handle: 'k7q2xm' }]);
    assert.deepStrictEqual(lv.look(['x' + S, S + '9', 'é' + S, S + 'Ω']), [], 'inside a longer word: not found');
    // (Review Focus 2) 'password' (8 letters) and 'secret1' (7) are not looked for; 'hunter22' (8, letter and digit) is
    assert.deepStrictEqual(lv.look(['the password is secret1']), []);
    assert.deepStrictEqual(lv.look(['pw: ' + j('hunter', '22')]), [{ index: 0, start: 4, end: 12, rule: 'Secret assignment', handle: 'cccccc' }]);
    assert.deepStrictEqual(lv.look(['abcdefghijkl']).map((h) => h.handle), ['dddddd'], 'twelve characters: looked for');
    assert.deepStrictEqual(lv.look(['(' + RX + ')']).map((h) => [h.start, h.handle]), [[1, 'eeeeee']], 'taken as it is');
    assert.deepStrictEqual(lv.look(['nothing here', 'x ' + S, 42]).map((h) => [h.index, h.start]), [[1, 2]], 'index: which text');
    assert.strictEqual(lv.look([Array(150).fill(S).join(' ')]).length, 100, 'at most 100 hits');
    assert.deepStrictEqual(lv.look(Array(150).fill(S)).map((h) => h.index).slice(-2), [98, 99], 'in all the texts');
    const big = 'ab '.repeat(666660) + S;   // 2,000,020 characters
    const t0 = Date.now();
    assert.deepStrictEqual(lv.look([big]).map((h) => h.start), [big.length - 40]);
    assert.ok(Date.now() - t0 < 1500, 'well within the 1.5 s a window is given');
    assert.deepStrictEqual(createHeldValues().look(['x ' + S]), [], 'nothing held: nothing found');

    // ---- the window's server: window-<pid>.sock, 0600, in a 0700 folder
    const sdir = path.join(tmp('aw-sock-'), 'w');
    fs.mkdirSync(sdir, { mode: 0o755 }); fs.chmodSync(sdir, 0o755);   // a folder made before, open to others
    const values = createHeldValues();
    let procs = fake(shell(naming('k7q2xm'))('s30'));
    let asks = 0, shown = [], answer = () => true;
    const ask = (x) => { asks++; shown.push(x); return Promise.resolve(answer(x)); };
    const server = await startSecretServer({ dir: sdir, held: values, ask, readProc: (pid) => procs(pid), pid: 4242 });
    servers.push(server);
    assert.strictEqual(server.path, path.join(sdir, 'window-4242.sock'));
    assert.ok(fs.statSync(server.path).isSocket());
    assert.deepStrictEqual([mode(sdir), mode(server.path)], [0o700, 0o600], 'the socket is 0600 in a 0700 folder');
    // a link in the folder's place gets no server, even to a folder of this user's: the clients would not ask there.
    // What it points to is left as it was
    const target = tmp('aw-target-'), linked = path.join(tmp('aw-link-'), 'w');
    fs.chmodSync(target, 0o755); fs.symlinkSync(target, linked);
    await assert.rejects(startSecretServer({ dir: linked, held: values, ask, readProc: (pid) => procs(pid), pid: 4245 }), /not a folder only this user can open/);
    assert.deepStrictEqual([mode(target), fs.readdirSync(target)], [0o755, []], 'not followed');

    // any, holds, look; anything else {}; one JSON line back, and the connection ends
    const call = (msg, o) => request(server.path, msg, o);
    assert.deepStrictEqual(await call({ op: 'any' }), { any: false }, 'nothing held');
    values.hold('teams:build', [entry(S, 'k7q2xm', 'AWS access key', { item: 'Build chat', from: 'Ann Lee', time: '2026-12-13 10:42' }), entry(S2, 'p4hd2a')]);
    assert.deepStrictEqual(await call({ op: 'any' }), { any: true });
    assert.deepStrictEqual(await call({ op: 'holds', handle: 'k7q2xm' }), { holds: true });
    assert.deepStrictEqual(await call({ op: 'holds', handle: 'zzzzzz' }), { holds: false });
    assert.deepStrictEqual(await call({ op: 'look', texts: ['out', 'x ' + S] }), { hits: [{ index: 1, start: 2, end: 42, rule: 'AWS access key', handle: 'k7q2xm' }] });
    assert.deepStrictEqual(await call({ op: 'look' }), { hits: [] });
    assert.deepStrictEqual(await call({ op: 'what' }), {});
    assert.strictEqual(await raw(server.path, 'not json\n'), '{}\n');
    assert.strictEqual(await raw(server.path, '{"op":"any"}\n{"op":"what"}\n'), '{"any":true}\n', 'one request a connection');

    // ---- the value op, checked here whatever the client checked; each request its own command (a start of its own)
    const ok = () => true, denyAsk = () => false;
    let n = 0;
    const value = (handle, how = ok, chain = shell(naming(handle))) => {
      const start = 's30-' + (++n);
      procs = fake(chain(start)); answer = how;
      return call({ op: 'value', handle, shell: { pid: 30, start } }, { timeoutMs: 3000 });
    };
    asks = 0; shown = [];
    assert.deepStrictEqual(await value('k7q2xm'), { value: S });                                   // allowed
    assert.deepStrictEqual(shown, [{ values: [{ rule: 'AWS access key', where: { item: 'Build chat', from: 'Ann Lee', time: '2026-12-13 10:42' } }], command: naming('k7q2xm') }],
      'the ask names the value by rule, from, time and item, and shows the command');
    assert.deepStrictEqual(await value('k7q2xm', denyAsk), { refused: 'no' });
    // only true is a yes: an answer of nothing (the modal closed) or any other value is a Deny
    for (const other of [undefined, null, 'Allow', 1, {}]) {
      assert.deepStrictEqual(await value('k7q2xm', () => other), { refused: 'no' }, `an answer of ${JSON.stringify(other)}`);
    }
    asks = 0;
    assert.deepStrictEqual(await value('k7q2xm', ok, scriptChain), { refused: 'not-named' }); assert.strictEqual(asks, 0);
    assert.deepStrictEqual(await value('k7q2xm', ok, noAgent), { refused: 'not-agent' });
    assert.deepStrictEqual(await value('k7q2xm', ok, longCommand), { refused: 'too-long' }); assert.strictEqual(asks, 0);
    assert.deepStrictEqual(await value('zzzzzz', ok, namesZ), { refused: 'not-held' });
    assert.strictEqual(asks, 0, 'none of these asked');
    // the shell gone (start changed), or not named whole: 'not-agent'
    procs = fake(shell(naming('k7q2xm'))('s30-now'));
    const req = (handle, start, o) => call({ op: 'value', handle, shell: { pid: 30, start } }, Object.assign({ timeoutMs: 3000 }, o));
    assert.deepStrictEqual(await req('k7q2xm', 's30-then'), { refused: 'not-agent' });
    assert.deepStrictEqual(await call({ op: 'value', handle: 'k7q2xm', shell: { pid: 30 } }), { refused: 'not-agent' }, 'a shell named without its start');
    assert.deepStrictEqual(await call({ op: 'value', handle: 'k7q2xm' }), { refused: 'not-agent' });
    assert.strictEqual(asks, 0);

    // one ask per command: two named handles, two concurrent requests, one ask naming both; a third handle asks again
    const onDemand = () => { let give; const p = new Promise((r) => { give = r; }); return { how: () => p, give }; };
    let d = onDemand(); answer = d.how; asks = 0; shown = [];
    procs = fake(shell(naming('k7q2xm', 'p4hd2a', 't3wq5n'))('s30-three'));
    const r1 = req('k7q2xm', 's30-three'), r2 = req('p4hd2a', 's30-three');
    await until(() => asks === 1, 'the ask'); await sleep(50);   // the second request in too
    assert.strictEqual(asks, 1, 'one ask for both');
    assert.deepStrictEqual(shown[0].values.map((v) => v.rule), ['AWS access key', 'Secret assignment'], 'naming both');
    d.give(true);
    assert.deepStrictEqual([await r1, await r2], [{ value: S }, { value: S2 }]);
    assert.deepStrictEqual(await req('p4hd2a', 's30-three'), { value: S2 }, 'given again with no ask'); assert.strictEqual(asks, 1);
    values.hold('jira:ticket', [entry(S3, 't3wq5n', 'Secret assignment', { item: 'PROJ-7' })]);   // held only now
    d = onDemand(); answer = d.how;
    const r3 = req('t3wq5n', 's30-three');
    await until(() => asks === 2, 'a second ask');
    assert.deepStrictEqual(shown[1].values, [{ rule: 'Secret assignment', where: { item: 'PROJ-7' } }], 'naming what the first did not');
    d.give(true);
    assert.deepStrictEqual(await r3, { value: S3 });
    values.release('jira:ticket');
    // a Deny stands for its command: asked for again, no again, with no ask
    asks = 0; answer = denyAsk;
    procs = fake(shell(naming('k7q2xm'))('s30-no'));
    assert.deepStrictEqual(await req('k7q2xm', 's30-no'), { refused: 'no' });
    assert.deepStrictEqual(await req('k7q2xm', 's30-no'), { refused: 'no' }); assert.strictEqual(asks, 1);
    // the value's tab closes while the user is asked: Allow gives nothing
    values.hold('email:once', [entry(S3, 't3wq5n')]);
    d = onDemand(); answer = d.how; asks = 0;
    procs = fake(shell(naming('t3wq5n'))('s30-closed'));
    const r4 = req('t3wq5n', 's30-closed');
    await until(() => asks === 1, 'the ask');
    values.release('email:once');
    d.give(true);
    assert.deepStrictEqual(await r4, { refused: 'not-held' });

    // two requests share an ask and one gives up: the one still waiting gets the answer
    d = onDemand(); answer = d.how; asks = 0;
    procs = fake(shell(naming('k7q2xm', 'p4hd2a'))('s30-shared'));
    const gone = req('k7q2xm', 's30-shared', { timeoutMs: 150 }), stays = req('p4hd2a', 's30-shared');
    assert.strictEqual(await gone, null, 'gave up');
    await sleep(30);
    d.give(true);
    assert.deepStrictEqual(await stays, { value: S2 });
    assert.strictEqual(asks, 1);
    // a client that closes before the answer, then Allow: the next request asks again
    d = onDemand(); answer = d.how; asks = 0;
    procs = fake(shell(naming('k7q2xm'))('s30-left'));
    assert.strictEqual(await req('k7q2xm', 's30-left', { timeoutMs: 150 }), null);
    await sleep(30);
    d.give(true);   // the modal's late Allow
    const d2 = onDemand(); answer = d2.how;
    const r5 = req('k7q2xm', 's30-left');
    await until(() => asks === 2, 'asked again');
    d2.give(false);
    assert.deepStrictEqual(await r5, { refused: 'no' });

    // an ask whose shell has gone is dropped, checked on each request: its Allow goes with it
    asks = 0; answer = ok;
    procs = fake(shell(naming('k7q2xm'))('a'));
    assert.deepStrictEqual([await req('k7q2xm', 'a'), await req('k7q2xm', 'a'), asks], [{ value: S }, { value: S }, 1]);
    procs = fake(shell(naming('k7q2xm'))('b'));   // pid 30 is another process now
    assert.deepStrictEqual(await req('k7q2xm', 'a'), { refused: 'not-agent' });
    procs = fake(shell(naming('k7q2xm'))('a'));   // (only a test can bring the same start back)
    assert.deepStrictEqual([await req('k7q2xm', 'a'), asks], [{ value: S }, 2]);
    // a request still waiting when its shell goes is told so, and the late Allow gives nothing
    d = onDemand(); answer = d.how; asks = 0;
    procs = fake(shell(naming('k7q2xm', 'p4hd2a'))('c'));
    const r6 = req('k7q2xm', 'c');
    await until(() => asks === 1, 'the ask');
    procs = fake(shell(naming('k7q2xm'))('e'));
    assert.deepStrictEqual(await req('zzzzzz', 'e'), { refused: 'not-named' });
    assert.deepStrictEqual(await r6, { refused: 'not-agent' });
    d.give(true);

    // waitMs: 50 and an ask never answered: 'time'; answering Allow after that, then asking again: a second ask
    const quick = await startSecretServer({ dir: path.join(tmp('aw-sock-'), 'q'), held: values, ask, readProc: (pid) => procs(pid), waitMs: 50 });
    servers.push(quick);
    assert.strictEqual(path.basename(quick.path), `window-${process.pid}.sock`);
    d = onDemand(); answer = d.how; asks = 0;
    procs = fake(shell(naming('k7q2xm'))('s30-slow'));
    const slow = () => request(quick.path, { op: 'value', handle: 'k7q2xm', shell: { pid: 30, start: 's30-slow' } }, { timeoutMs: 3000 });
    assert.deepStrictEqual(await slow(), { refused: 'time' });
    d.give(true); await sleep(10);   // Allow, after the time is up
    d = onDemand(); answer = d.how;
    assert.deepStrictEqual(await slow(), { refused: 'time' });
    assert.strictEqual(asks, 2, 'a second ask: the late Allow allowed nothing');
    await quick.close();

    // close(): a request still waiting gets nothing; the socket goes
    d = onDemand(); answer = d.how; asks = 0;
    procs = fake(shell(naming('k7q2xm'))('s30-end'));
    const r7 = req('k7q2xm', 's30-end');
    await until(() => asks === 1, 'the ask');
    const t1 = Date.now();
    await server.close();
    assert.strictEqual(await r7, null);
    assert.ok(Date.now() - t1 < 1000, 'at once, not when the client gives up');
    assert.ok(!fs.existsSync(server.path), 'close() removes it');
    await server.close();
    assert.ok(!JSON.stringify(shown).includes(S) && !JSON.stringify(shown).includes(S2), 'no ask was given a value');

    // ---- askText: the modal's words
    const ann = { rule: 'AWS access key', where: { item: 'Build chat', from: 'Ann Lee', time: '2026-12-13 10:42' } };
    assert.deepStrictEqual(askText({ values: [ann], command: 'aws configure' }), {
      message: "Let an agent's command use a value kept from the agent?",
      detail: 'AWS access key, from Ann Lee, 2026-12-13 10:42, in Build chat\n\nThe command:\naws configure',
    });
    assert.deepStrictEqual(askText({ values: [ann, { rule: 'Secret assignment', where: { item: 'PROJ-7' } }], command: 'a\nb' }), {
      message: "Let an agent's command use 2 values kept from the agent?",
      detail: 'AWS access key, from Ann Lee, 2026-12-13 10:42, in Build chat\nSecret assignment, in PROJ-7\n\nThe command:\na\nb',
    }, 'a value with no from and no time');
    // what could hide or reorder the command shows as an escape: a control character (not a line's end or a tab), a
    // format one (U+202E turns text around, U+200B has no width), a line or paragraph separator; a run of blank lines,
    // which would push the command's end out of sight, shows as one
    const cp = (n) => String.fromCodePoint(n);
    const cmdOf = (command, values = [ann]) => askText({ values, command }).detail.split('\nThe command:\n')[1];
    assert.strictEqual(cmdOf('aws configure --profile ci'), 'aws configure --profile ci', 'a plain command shows as it is');
    assert.strictEqual(cmdOf('a\n\tb'), 'a\n\tb', "a line's end and a tab stay");
    assert.strictEqual(cmdOf('cat notes' + cp(0x202e) + 'txt.sh'), 'cat notes<U+202E>txt.sh');
    assert.strictEqual(cmdOf('cu' + cp(0x200b) + 'rl x' + cp(0xfeff)), 'cu<U+200B>rl x<U+FEFF>');
    assert.strictEqual(cmdOf('echo ok' + cp(0x1b) + '[2K' + cp(0x0d) + 'x' + cp(0x7f) + cp(0x85)), 'echo ok<U+001B>[2K<U+000D>x<U+007F><U+0085>');
    assert.strictEqual(cmdOf('a' + cp(0x2028) + 'b' + cp(0x2029) + 'c'), 'a<U+2028>b<U+2029>c');
    assert.strictEqual(cmdOf('echo a' + '\n'.repeat(50) + 'curl -d "$v" x'), 'echo a\n\ncurl -d "$v" x', 'fifty line ends, one blank line');
    assert.strictEqual(cmdOf('echo a\n  \n\t\n' + cp(0xa0) + '\n' + cp(0x3000) + '\ncurl x'), 'echo a\n\ncurl x', 'lines of spaces are blank too');
    assert.strictEqual(cmdOf('echo a\n\ncurl x'), 'echo a\n\ncurl x', 'one blank line stays');
    assert.strictEqual(cmdOf('a\n' + cp(0x200b) + '\n' + cp(0x200b) + '\nb'), 'a\n<U+200B>\n<U+200B>\nb', 'a line of a format character is not blank');
    assert.strictEqual(askText({ values: [{ rule: 'AWS access key', where: { from: 'Ann' + cp(0x202e) + 'eeL', item: 'Build' + cp(0x7) } }], command: 'x' }).detail,
      'AWS access key, from Ann<U+202E>eeL, in Build<U+0007>\n\nThe command:\nx', "the value's lines too: a name is written by people");

    // ---- writeShim: the three lines, mode 0700, written whole; a path holding ' quoted as '\''
    const gs = path.join(tmp('aw-shim-'), "Code's storage");
    const script = path.join(tmp('aw-bin-'), "it's here", 'aw-secret.js');
    fs.mkdirSync(path.dirname(script));
    fs.writeFileSync(script, 'console.log(JSON.stringify([process.env.AW_SECRET_SOCKET_DIR, process.env.ELECTRON_RUN_AS_NODE, process.argv.slice(2)]));\n');
    const shim = writeShim({ dir: gs, execPath: process.execPath, script, socketDir: "/h/o'k/secret-windows" });
    assert.strictEqual(shim, path.join(gs, 'aw-secret'));
    const quoted = (s) => "'" + s.split("'").join("'\\''") + "'";
    assert.strictEqual(fs.readFileSync(shim, 'utf8'), [
      '#!/bin/sh',
      "# Agentic Works' aw-secret (note 123): gives an agent's command a value hidden in a copy, once the user allows it.",
      `AW_SECRET_SOCKET_DIR='/h/o'\\''k/secret-windows' ELECTRON_RUN_AS_NODE=1 exec ${quoted(process.execPath)} ${quoted(script)} "$@"`,
      '',
    ].join('\n'));
    assert.strictEqual(mode(shim), 0o700);
    assert.deepStrictEqual(fs.readdirSync(gs), ['aw-secret'], 'no temp file left');
    assert.deepStrictEqual(JSON.parse(execFileSync(shim, ['k7q2xm', 'a b'], { encoding: 'utf8' })), ["/h/o'k/secret-windows", '1', ['k7q2xm', 'a b']], 'it runs, quotes and all');
    writeShim({ dir: gs, execPath: '/opt/other/code', script: '/ext/new/bin/aw-secret.js', socketDir: '/s' });
    assert.ok(fs.readFileSync(shim, 'utf8').endsWith(`exec '/opt/other/code' '/ext/new/bin/aw-secret.js' "$@"\n`), 'written again on the next start');

    // ---- startSecretValues on 'win32': no shim file, service.shim and service.handleOf null, nothing held
    const ex = () => ({ ignore: ['^ok-'], allowed: [] });
    const base = { extensionPath: '/ext/agents', execPath: '/x/code', exceptions: ex, ask };
    const g = tmp('aw-gs-');
    const win = startSecretValues({ ...base, globalStorage: g, platform: 'win32', home: tmp('aw-home-') });
    services.push(win);
    await win.ready;
    assert.deepStrictEqual([win.service.shim, win.service.handleOf, win.service.exceptions], [null, null, ex]);
    assert.ok(!fs.existsSync(path.join(g, 'aw-secret')), 'no shim on Windows');
    win.service.hold('k', [entry(S, 'k7q2xm')]); win.service.release('k'); win.dispose();

    // elsewhere: the shim, the handle under the user's key, the values held and served on this window's socket
    const home = tmp('aw-home-');
    const wdir = path.join(home, '.local', 'share', 'perch', 'secret-windows');
    const ws = path.join(wdir, `window-${process.pid}.sock`);
    const sv = startSecretValues({ ...base, globalStorage: g, platform: 'linux', home });
    services.push(sv);
    await sv.ready;
    assert.deepStrictEqual(Object.keys(sv.service).sort(), ['exceptions', 'handleOf', 'hold', 'release', 'shim']);
    assert.strictEqual(sv.service.shim, path.join(g, 'aw-secret'));
    assert.ok(fs.readFileSync(sv.service.shim, 'utf8').endsWith(`AW_SECRET_SOCKET_DIR='${wdir}' ELECTRON_RUN_AS_NODE=1 exec '/x/code' '/ext/agents/bin/aw-secret.js' "$@"\n`));
    assert.strictEqual(sv.service.exceptions, ex);
    assert.strictEqual(sv.service.handleOf(S), handleOf(loadKey(wdir), S), "the handle under the user's key");
    assert.deepStrictEqual(await request(ws, { op: 'any' }), { any: false });
    sv.service.hold('teams:x', [entry(S, 'k7q2xm')]);
    assert.deepStrictEqual(await request(ws, { op: 'holds', handle: 'k7q2xm' }), { holds: true });
    sv.service.release('teams:x');
    assert.deepStrictEqual(await request(ws, { op: 'any' }), { any: false });
    sv.service.hold('teams:x', [entry(S, 'k7q2xm')]);
    sv.dispose(); sv.dispose();
    await until(() => !fs.existsSync(ws), 'the socket to go');

    // the key's folder is always under the home folder, even when the sockets fall back to the temp folder
    const tmpRoot = tmp('aw-tmp-'), tmpdir0 = process.env.TMPDIR;
    process.env.TMPDIR = tmpRoot;
    try {
      const longHome = path.join(tmp('aw-home-'), 'h'.repeat(80));
      const fallback = path.join(tmpRoot, 'aw-secret-' + process.getuid());
      const lv2 = startSecretValues({ ...base, globalStorage: g, platform: 'linux', home: longHome });
      services.push(lv2);
      await lv2.ready;
      assert.ok(fs.existsSync(path.join(longHome, '.local', 'share', 'perch', 'secret-windows', 'handles.key')));
      assert.ok(fs.readFileSync(lv2.service.shim, 'utf8').includes(`AW_SECRET_SOCKET_DIR='${fallback}' `));
      assert.ok(fs.existsSync(path.join(fallback, `window-${process.pid}.sock`)));
      // a client given the same home looks there too: aw-secret and the output check find the window
      assert.deepStrictEqual(listSockets(socketDir({ env: {}, home: longHome })), [path.join(fallback, `window-${process.pid}.sock`)]);
      lv2.dispose();
      await until(() => !fs.existsSync(path.join(fallback, `window-${process.pid}.sock`)), 'the socket to go');
    } finally {
      if (tmpdir0 === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = tmpdir0;
    }

    // the shim or the key cannot be written: no shim, no handles, nothing held, no server; ready says why
    const file = path.join(tmp('aw-file-'), 'f');
    fs.writeFileSync(file, '');
    for (const o of [{ globalStorage: path.join(file, 'storage'), home }, { globalStorage: g, home: file }]) {
      const bad = startSecretValues({ ...base, ...o, platform: 'linux' });
      services.push(bad);
      await assert.rejects(bad.ready);
      assert.deepStrictEqual([bad.service.shim, bad.service.handleOf, bad.service.exceptions], [null, null, ex]);
      bad.service.hold('k', [entry(S, 'k7q2xm')]);
      assert.ok(!fs.existsSync(ws), 'no server');
      bad.dispose();
    }
    // no global storage (a host that gives none): no shim, and none in a folder of another's; no handles, as none could
    // be fetched, so the copies show the short placeholder, as when no service runs. Ready says why
    for (const none of [undefined, null, '']) {
      const ng = startSecretValues({ ...base, globalStorage: none, platform: 'linux', home });
      services.push(ng);
      await assert.rejects(ng.ready, /^Error: no handles in this window's copies: no global storage to write aw-secret in$/);
      assert.deepStrictEqual([ng.service.shim, ng.service.handleOf, ng.service.exceptions], [null, null, ex], String(none));
      ng.service.hold('k', [entry(S, 'k7q2xm')]);
      assert.ok(!fs.existsSync(ws), 'no server');
      ng.dispose();
    }
    // a server that cannot start: ready says so (the window traces it); a socket folder that is a link is one
    const elsewhere = tmp('aw-else-'), linkedDir = path.join(tmp('aw-link-'), 'sockets');
    fs.symlinkSync(elsewhere, linkedDir);
    for (const [where, why] of [[path.join(file, 'sockets'), /secret server did not start/], [linkedDir, /secret server did not start: .* is not a folder only this user can open/]]) {
      process.env.AW_SECRET_SOCKET_DIR = where;
      try {
        const nos = startSecretValues({ ...base, globalStorage: g, platform: 'linux', home });
        services.push(nos);
        await assert.rejects(nos.ready, why);
        nos.dispose();
      } finally {
        delete process.env.AW_SECRET_SOCKET_DIR;
      }
    }
    assert.deepStrictEqual(fs.readdirSync(elsewhere), [], 'no socket through the link');

    process.exitCode = 0;
    console.log('secretServer tests passed');
  } finally {
    for (const s of services) s.dispose();
    for (const s of servers) await s.close();
    for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
