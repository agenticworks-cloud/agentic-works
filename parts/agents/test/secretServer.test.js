'use strict';
// The window's secret values (src/secretServer.js, note 721): the handles' key, the values held and looked for, the
// window's socket and its value op with the ask, the ask's words, the shims (aw-secret's, and aw-mcp-filter's, note
// 722), the service the parts use, and the window's one hide of an MCP answer (note 723): on the socket, for a filter
// or a terminal's hook program, and in this process, for a tab.
// a run that stops before it prints 'secretServer tests passed' fails
process.exitCode = 1;
delete process.env.AW_SECRET_SOCKET_DIR;   // each test says where its sockets go
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { loadKey, handleOf, createHeldValues, startSecretServer, askText, writeShim, startSecretValues } = require('../src/secretServer');
const { request, socketDir, listSockets } = require('../src/secretWindows');
const { answerNotice } = require('../src/mcpAnswers');
const { readProc } = require('../src/agentCommand');
const { sha256Hex } = require('../src/secretCheck');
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
const K = j('AKIA', 'IOSFODNN7', 'EXAMPLE');   // an AWS access key's shape
// a run of n characters the random rule finds whole, made up here: SHA-256 chained from a seed, in base64url
const runOf = (n, seed) => {
  let s = '', x = seed;
  while (s.length < n) { x = crypto.createHash('sha256').update(x).digest('base64url'); s += x; }
  return s.slice(0, n);
};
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
    // one hit per value, its first: an answer that repeats a value 101 times, then holds another, has a hit for each
    const rep = Array(101).fill(S).join(' ') + ' pw ' + j('hunter', '22');
    assert.deepStrictEqual(lv.look([rep]).map((h) => [h.start, h.handle]), [[0, 'k7q2xm'], [rep.length - 8, 'cccccc']], 'one per value, its first');
    assert.deepStrictEqual(lv.look([...Array(101).fill(S), 'pw ' + j('hunter', '22')]).map((h) => [h.index, h.start, h.handle]),
      [[0, 0, 'k7q2xm'], [101, 3, 'cccccc']], 'in all the texts');
    // at most 100 hits, of as many values, in all the texts
    const many = Array.from({ length: 150 }, (_, i) => 'value-' + String(i).padStart(6, '0'));
    const mv = createHeldValues();
    mv.hold('k', many.map((v) => entry(v, 'mmmmmm')));
    assert.strictEqual(mv.look([many.join(' ')]).length, 100, 'at most 100 hits');
    assert.deepStrictEqual(mv.look(many).map((h) => h.index).slice(-2), [98, 99], 'in all the texts');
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
    let asks = 0, shown = [], answer = () => true, waits = null;   // waits: the last ask's, whether its command waits still
    const ask = ({ waits: w, ...x }) => { asks++; shown.push(x); waits = w; return Promise.resolve(answer(x)); };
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
    assert.deepStrictEqual(await call(null), {}, 'not a request');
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
    assert.strictEqual(waits(), true, 'the command waits');
    d.give(true);
    assert.deepStrictEqual([await r1, await r2], [{ value: S }, { value: S2 }]);
    assert.strictEqual(waits(), false, 'it has its answer');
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
    assert.deepStrictEqual(await req('k7q2xm', 's30-no'), { refused: 'no' }); assert.strictEqual(waits(), false);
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
    await sleep(30); assert.strictEqual(waits(), true, 'for the other one');
    d.give(true);
    assert.deepStrictEqual(await stays, { value: S2 });
    assert.strictEqual(asks, 1);
    // a client that closes before the answer, then Allow: the next request asks again
    d = onDemand(); answer = d.how; asks = 0;
    procs = fake(shell(naming('k7q2xm'))('s30-left'));
    assert.strictEqual(await req('k7q2xm', 's30-left', { timeoutMs: 150 }), null);
    await sleep(30); assert.strictEqual(waits(), false, 'nobody waits for it');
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
    assert.deepStrictEqual(await r6, { refused: 'not-agent' }); assert.strictEqual(waits(), false, 'its shell has gone');
    d.give(true);

    // waitMs: 50 and an ask never answered: 'time'; answering Allow after that, then asking again: a second ask
    const quick = await startSecretServer({ dir: path.join(tmp('aw-sock-'), 'q'), held: values, ask, readProc: (pid) => procs(pid), waitMs: 50 });
    servers.push(quick);
    assert.strictEqual(path.basename(quick.path), `window-${process.pid}.sock`);
    d = onDemand(); answer = d.how; asks = 0;
    procs = fake(shell(naming('k7q2xm'))('s30-slow'));
    const slow = () => request(quick.path, { op: 'value', handle: 'k7q2xm', shell: { pid: 30, start: 's30-slow' } }, { timeoutMs: 3000 });
    assert.deepStrictEqual(await slow(), { refused: 'time' }); assert.strictEqual(waits(), false, 'its time is up');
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
    assert.strictEqual(await r7, null); assert.strictEqual(waits(), false, 'the server has closed');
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
      "# Agentic Works' aw-secret (note 721): gives an agent's command a value hidden in a copy, once the user allows it.",
      `AW_SECRET_SOCKET_DIR='/h/o'\\''k/secret-windows' ELECTRON_RUN_AS_NODE=1 exec ${quoted(process.execPath)} ${quoted(script)} "$@"`,
      '',
    ].join('\n'));
    assert.strictEqual(mode(shim), 0o700);
    assert.deepStrictEqual(fs.readdirSync(gs), ['aw-secret'], 'no temp file left');
    assert.deepStrictEqual(JSON.parse(execFileSync(shim, ['k7q2xm', 'a b'], { encoding: 'utf8' })), ["/h/o'k/secret-windows", '1', ['k7q2xm', 'a b']], 'it runs, quotes and all');
    writeShim({ dir: gs, execPath: '/opt/other/code', script: '/ext/new/bin/aw-secret.js', socketDir: '/s' });
    assert.ok(fs.readFileSync(shim, 'utf8').endsWith(`exec '/opt/other/code' '/ext/new/bin/aw-secret.js' "$@"\n`), 'written again on the next start');
    // a shim of another name, with its own line about it (aw-mcp-filter's, note 722), beside aw-secret's
    const other = writeShim({ dir: gs, execPath: '/opt/other/code', script: '/ext/new/bin/aw-mcp-filter.js', socketDir: '/s',
      name: 'aw-mcp-filter', about: "Agentic Works' aw-mcp-filter (note 722): its own line." });
    assert.strictEqual(other, path.join(gs, 'aw-mcp-filter'));
    assert.strictEqual(fs.readFileSync(other, 'utf8'), [
      '#!/bin/sh',
      "# Agentic Works' aw-mcp-filter (note 722): its own line.",
      `AW_SECRET_SOCKET_DIR='/s' ELECTRON_RUN_AS_NODE=1 exec '/opt/other/code' '/ext/new/bin/aw-mcp-filter.js' "$@"`,
      '',
    ].join('\n'));
    assert.strictEqual(mode(other), 0o700);
    assert.deepStrictEqual(fs.readdirSync(gs).sort(), ['aw-mcp-filter', 'aw-secret'], 'no temp file left');
    assert.strictEqual(fs.readFileSync(shim, 'utf8').split('\n')[1], "# Agentic Works' aw-secret (note 721): gives an agent's command a value hidden in a copy, once the user allows it.");

    // ---- startSecretValues on 'win32': no shim file, service.shim and service.handleOf null, nothing held
    const ex = () => ({ ignore: ['^ok-'], allowed: [] });
    const base = { extensionPath: '/ext/agents', execPath: '/x/code', exceptions: ex, ask };
    const g = tmp('aw-gs-');
    const win = startSecretValues({ ...base, globalStorage: g, platform: 'win32', home: tmp('aw-home-') });
    services.push(win);
    await win.ready;
    assert.deepStrictEqual([win.service.shim, win.service.handleOf, win.service.exceptions], [null, null, ex]);
    assert.ok(!('hideAnswer' in win.service), "no hide of a tab's MCP answer: no window holds values on Windows");
    assert.ok(!fs.existsSync(path.join(g, 'aw-secret')), 'no shim on Windows');
    assert.strictEqual(win.filterShim, null);
    assert.ok(!fs.existsSync(path.join(g, 'aw-mcp-filter')), "nor the filter's");
    win.service.hold('k', [entry(S, 'k7q2xm')]); win.service.release('k'); win.dispose();

    // elsewhere: the shim, the handle under the user's key, the values held and served on this window's socket
    const home = tmp('aw-home-');
    const wdir = path.join(home, '.local', 'share', 'agentic-works', 'secret-windows');
    const ws = path.join(wdir, `window-${process.pid}.sock`);
    const sv = startSecretValues({ ...base, globalStorage: g, platform: 'linux', home });
    services.push(sv);
    await sv.ready;
    assert.deepStrictEqual(Object.keys(sv.service).sort(), ['exceptions', 'handleOf', 'hideAnswer', 'hold', 'release', 'shim']);
    assert.strictEqual(sv.service.shim, path.join(g, 'aw-secret'));
    assert.ok(fs.readFileSync(sv.service.shim, 'utf8').endsWith(`AW_SECRET_SOCKET_DIR='${wdir}' ELECTRON_RUN_AS_NODE=1 exec '/x/code' '/ext/agents/bin/aw-secret.js' "$@"\n`));
    // ... and aw-mcp-filter's beside it (note 722): this VS Code's Node running bin/aw-mcp-filter.js, told the sockets
    assert.strictEqual(sv.filterShim, path.join(g, 'aw-mcp-filter'));
    assert.strictEqual(mode(sv.filterShim), 0o700);
    assert.strictEqual(fs.readFileSync(sv.filterShim, 'utf8'), [
      '#!/bin/sh',
      "# Agentic Works' aw-mcp-filter (note 722): an MCP server in front of another, hiding secrets in its answers.",
      `AW_SECRET_SOCKET_DIR='${wdir}' ELECTRON_RUN_AS_NODE=1 exec '/x/code' '/ext/agents/bin/aw-mcp-filter.js' "$@"`,
      '',
    ].join('\n'));
    assert.strictEqual(sv.service.exceptions, ex);
    assert.strictEqual(sv.service.handleOf(S), handleOf(loadKey(wdir), S), "the handle under the user's key");
    assert.strictEqual(fs.readFileSync(path.join(wdir, 'handles.key')).length, 32, "the handles' key is in the sockets' own folder under agentic-works");
    // a key carried over is used, not replaced (note 131): the carry-over puts handles.key there before the part starts
    {
      const h2 = tmp('aw-home-'), carried = Buffer.alloc(32, 7), kdir = path.join(h2, '.local', 'share', 'agentic-works', 'secret-windows');
      fs.mkdirSync(kdir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(path.join(kdir, 'handles.key'), carried, { mode: 0o600 });
      const cv = startSecretValues({ ...base, globalStorage: tmp('aw-gs-'), platform: 'linux', home: h2 });
      services.push(cv);
      await cv.ready;
      assert.ok(fs.readFileSync(path.join(kdir, 'handles.key')).equals(carried), 'the key stands');
      assert.strictEqual(cv.service.handleOf(S), handleOf(carried, S), 'handles under the carried key');
      cv.dispose();
    }
    assert.deepStrictEqual(await request(ws, { op: 'any' }), { any: false });
    sv.service.hold('teams:x', [entry(S, 'k7q2xm')]);
    assert.deepStrictEqual(await request(ws, { op: 'holds', handle: 'k7q2xm' }), { holds: true });
    sv.service.release('teams:x');
    assert.deepStrictEqual(await request(ws, { op: 'any' }), { any: false });
    // a tab's MCP answer, hidden in this process by the window's one hide (note 723): the handle under the user's key,
    // the notice naming aw-secret, what was hidden, and its values held under the tab's key until it is released
    const hk = sv.service.handleOf(K);
    const r = sv.service.hideAnswer('claude-tab:t1', [`key ${K}`], { fields: [null], where: { item: "jira's get_issue" } });
    assert.deepStrictEqual(r, { texts: [`key [secret hidden: AWS access key, handle ${hk}]`], notice: answerNotice({ shim: sv.service.shim }),
      held: [{ handle: hk, value: K, rule: 'AWS access key' }] });
    assert.deepStrictEqual(await request(ws, { op: 'holds', handle: hk }), { holds: true });
    sv.service.release('claude-tab:t1');
    assert.deepStrictEqual(await request(ws, { op: 'holds', handle: hk }), { holds: false });
    // the window hides for a filter (note 722): the handle under the user's key, the notice naming aw-secret
    const me = { pid: process.pid, start: readProc(process.pid).start };   // a filter, as the window reads one
    assert.deepStrictEqual(await request(ws, { op: 'hide', texts: [`key ${K}`], fields: [null], holder: me, where: { item: "ms365's list-chat-messages" } }),
      { texts: [`key [secret hidden: AWS access key, handle ${sv.service.handleOf(K)}]`], notice: answerNotice({ shim: sv.service.shim }) });
    sv.service.hold('teams:x', [entry(S, 'k7q2xm')]);
    sv.dispose(); sv.dispose();
    assert.strictEqual(sv.service.hideAnswer('claude-tab:t1', ['a'], {}), null, 'none once disposed');
    await until(() => !fs.existsSync(ws), 'the socket to go');

    // the window hides for a filter with the user's exceptions: a value they allowed stays; given no exceptions, it
    // hides as with none. And the filter's shim runs: this Node running this part's aw-mcp-filter, which says how it
    // is used
    for (const [exceptions, want] of [
      [() => ({ ignore: [], allowed: [sha256Hex(K)] }), () => ({ texts: [`key ${K}`], notice: null })],
      [undefined, (v) => ({ texts: [`key [secret hidden: AWS access key, handle ${v.service.handleOf(K)}]`], notice: answerNotice({ shim: v.service.shim }) })],
    ]) {
      const h = tmp('aw-home-');
      const at = path.join(h, '.local', 'share', 'agentic-works', 'secret-windows', `window-${process.pid}.sock`);
      const v = startSecretValues({ ...base, exceptions, extensionPath: path.join(__dirname, '..'), execPath: process.execPath, globalStorage: tmp('aw-gs-'), platform: 'linux', home: h });
      services.push(v);
      await v.ready;
      assert.deepStrictEqual(await request(at, { op: 'hide', texts: [`key ${K}`], fields: [null], holder: me, where: {} }), want(v));
      const ran = spawnSync(v.filterShim, [], { encoding: 'utf8', env: {} });
      assert.deepStrictEqual([ran.status, ran.stdout, ran.stderr], [2, '', 'aw-mcp-filter: usage: aw-mcp-filter --name <name> -- <command> [<args>…]\n']);
      v.dispose();
      await until(() => !fs.existsSync(at), 'the socket to go');
    }

    // the key's folder is always under the home folder, even when the sockets fall back to the temp folder
    const tmpRoot = tmp('aw-tmp-'), tmpdir0 = process.env.TMPDIR;
    process.env.TMPDIR = tmpRoot;
    try {
      const longHome = path.join(tmp('aw-home-'), 'h'.repeat(80));
      const fallback = path.join(tmpRoot, 'aw-secret-' + process.getuid());
      const lv2 = startSecretValues({ ...base, globalStorage: g, platform: 'linux', home: longHome });
      services.push(lv2);
      await lv2.ready;
      assert.ok(fs.existsSync(path.join(longHome, '.local', 'share', 'agentic-works', 'secret-windows', 'handles.key')));
      assert.ok(fs.readFileSync(lv2.service.shim, 'utf8').includes(`AW_SECRET_SOCKET_DIR='${fallback}' `));
      assert.ok(fs.readFileSync(lv2.filterShim, 'utf8').includes(`AW_SECRET_SOCKET_DIR='${fallback}' `));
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
      assert.deepStrictEqual([bad.service.shim, bad.service.handleOf, bad.service.exceptions, bad.filterShim], [null, null, ex, null]);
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
      assert.deepStrictEqual([ng.service.shim, ng.service.handleOf, ng.service.exceptions, ng.filterShim], [null, null, ex, null], String(none));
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
        assert.strictEqual(nos.filterShim, path.join(g, 'aw-mcp-filter'), 'the shim is there: with no window, the filter hides alone');
        nos.dispose();
      } finally {
        delete process.env.AW_SECRET_SOCKET_DIR;
      }
    }
    assert.deepStrictEqual(fs.readdirSync(elsewhere), [], 'no socket through the link');

    // ---- list, keys and values: copies of what is held, and each value once
    const lk = createHeldValues();
    assert.deepStrictEqual([lk.list('a'), lk.keys(), lk.values()], [[], [], []]);
    lk.hold('a', [entry(S, 'k7q2xm', 'AWS access key'), entry(S2, 'p4hd2a')]);
    lk.hold('b', [entry(S, 'k7q2xm', 'AWS access key'), entry(S3, 'cccccc')]);
    assert.deepStrictEqual(lk.list('a'), [entry(S, 'k7q2xm', 'AWS access key'), entry(S2, 'p4hd2a')]);
    lk.list('a').pop(); lk.list('a')[0].value = 'changed';
    assert.deepStrictEqual(lk.list('a').map((x) => x.value), [S, S2], 'a copy');
    assert.deepStrictEqual(lk.keys(), ['a', 'b']);
    assert.deepStrictEqual(lk.values(), [{ handle: 'k7q2xm', value: S, rule: 'AWS access key' },
      { handle: 'p4hd2a', value: S2, rule: 'Secret assignment' }, { handle: 'cccccc', value: S3, rule: 'Secret assignment' }]);
    lk.release('a');
    assert.deepStrictEqual([lk.keys(), lk.list('a')], [['b'], []]);

    // ---- what a window keeps in memory (note 721, How much a window holds): each string a copy of its own; no value over
    // 4,096 characters; at most 10,000 values, of 524,288 characters in all (1 MiB at two bytes each), under all the
    // keys, the oldest going first
    {
      // a value, or where it was, cut from a long text keeps none of the text alive: a child with --expose-gc holds 20
      // cuts from texts of 2,000,000 characters (40 MB in all), drops the texts, and says how much its heap grew
      const grew = (what) => {
        const kept = what === 'value' ? "{ handle: 'aaaaaa', value: piece, rule: 'Secret assignment', where: {} }"
          : "{ handle: 'aaaaaa', value: cut, rule: 'Secret assignment', where: { item: piece } }";
        const src = [
          `const { createHeldValues } = require(${JSON.stringify(path.join(__dirname, '..', 'src', 'secretServer.js'))});`,
          'const held = createHeldValues();',
          'const settle = async () => { for (let k = 0; k < 4; k++) { global.gc(); await new Promise((r) => setImmediate(r)); } };',
          "const filler = 'ab '.repeat(333333);",
          '(async () => {',
          '  await settle();',
          '  const before = process.memoryUsage().heapUsed;',
          '  for (let i = 0; i < 20; i++) {',
          "    const cut = 'value-' + String(i).padStart(14, '0');",
          "    let text = filler + ' ' + cut + ' ' + filler;",
          '    const at = filler.length + 1, piece = text.slice(at, at + cut.length);   // the text made flat, the piece a pointer into it',
          `    held.hold('k' + i, [${kept}]);`,
          '    text = null;',
          '  }',
          '  await settle();',
          '  console.log(Math.round((process.memoryUsage().heapUsed - before) / 1048576));',
          '})();',
        ].join('\n');
        const r = spawnSync(process.execPath, ['--expose-gc', '-e', src], { encoding: 'utf8' });
        assert.strictEqual(r.status, 0, r.stderr);
        return Number(r.stdout.trim());
      };
      for (const what of ['value', 'item']) {
        const mb = grew(what);
        assert.ok(mb < 8, `a held ${what} cut from a long text kept it alive: the heap grew ${mb} MB`);
      }
      // the copy is exact: a lone surrogate stays as it is
      const odd = j('ab', String.fromCharCode(0xd800), 'cd-', '\u{1F511}', 'é', 'x'.repeat(10));
      const ov = createHeldValues();
      ov.hold('k', [entry(odd, 'oooooo')]);
      assert.strictEqual(ov.byHandle('oooooo').value, odd);

      // no value over 4,096 characters is held
      const lg = createHeldValues();
      lg.hold('k', [entry('v'.repeat(4097), 'llllll'), entry('w'.repeat(4096), 'mmmmmm')]);
      assert.deepStrictEqual([lg.list('k').map((x) => x.value.length), lg.byHandle('llllll')], [[4096], null]);
      lg.hold('k', [entry('v'.repeat(4097), 'llllll')]);
      assert.deepStrictEqual([lg.keys(), lg.any()], [[], false], 'a key left with none holds nothing');

      // the budget, made small here: the oldest value under any key goes first. A value keeps the age it was first held
      // at under its key, held again or not
      const e = (v, hd) => entry(v, hd, 'Secret assignment', {});
      const vals = (hv, key) => hv.list(key).map((x) => x.value);
      const bv = createHeldValues({ maxValues: 3 });
      bv.hold('a', [e('value-a1', 'aaaaa2'), e('value-a2', 'aaaaa3')]);
      bv.hold('b', [e('value-b1', 'bbbbb2')]);
      assert.deepStrictEqual([vals(bv, 'a'), vals(bv, 'b')], [['value-a1', 'value-a2'], ['value-b1']], 'within it: all kept');
      bv.hold('a', [e('value-a1', 'aaaaa2'), e('value-a2', 'aaaaa3'), e('value-a3', 'aaaaa4')]);
      assert.deepStrictEqual([vals(bv, 'a'), vals(bv, 'b')], [['value-a2', 'value-a3'], ['value-b1']], 'a1 goes, held first, though its key was held last');
      assert.deepStrictEqual([bv.byHandle('aaaaa2'), bv.look(['see value-a1']), bv.look(['see value-a2']).map((x) => x.handle)], [null, [], ['aaaaa3']],
        'gone: not given, not looked for');
      bv.hold('a', [e('value-a1', 'aaaaa2'), e('value-a2', 'aaaaa3'), e('value-a3', 'aaaaa4')]);
      assert.deepStrictEqual([vals(bv, 'a'), vals(bv, 'b')], [['value-a1', 'value-a3'], ['value-b1']], 'held again once gone: the newest; a2 goes');
      bv.hold('n', [e('value-n1', 'nnnnn2'), e('value-n2', 'nnnnn3'), e('value-n3', 'nnnnn4')]);
      assert.deepStrictEqual([bv.keys(), vals(bv, 'n')], [['n'], ['value-n1', 'value-n2', 'value-n3']], 'a key whose values all go is gone');
      bv.hold('d', [1, 2, 3, 4, 5].map((i) => e('value-d' + i, 'ddddd' + (i + 1))));
      assert.deepStrictEqual([bv.keys(), vals(bv, 'd')], [['d'], ['value-d3', 'value-d4', 'value-d5']], 'one hold past it: its last kept');
      bv.release('d');
      bv.hold('e', [e('value-e1', 'eeeee2')]);
      assert.deepStrictEqual([bv.keys(), vals(bv, 'e')], [['e'], ['value-e1']], 'a release makes room');
      // a key let go: its values no longer looked for
      const sv = createHeldValues();
      sv.hold('k', [e('value-s1', 'sssss2')]);
      assert.deepStrictEqual(sv.look(['see value-s1']).map((x) => x.handle), ['sssss2'], 'held: looked for');
      sv.release('k');
      assert.deepStrictEqual(sv.look(['see value-s1']), [], 'let go: not looked for');
      // characters: the values' own, not their handle's, rule's or where they were
      const cv = createHeldValues({ maxChars: 100 });
      const c = (v) => ({ handle: 'hhhhhh', value: v, rule: 'Random-looking string', where: { item: "jira's get_issue", time: '10:42' } });
      cv.hold('a', [c('x'.repeat(50))]);
      cv.hold('b', [c('y'.repeat(50))]);
      assert.deepStrictEqual(cv.keys(), ['a', 'b'], '100 characters: within it');
      cv.hold('c', [c('z'.repeat(10))]);
      assert.deepStrictEqual(cv.keys(), ['b', 'c'], '110: the oldest goes');
      // a key held again counts its characters once, however often it is held
      const rv = createHeldValues({ maxChars: 100 });
      rv.hold('a', [c('x'.repeat(40))]);
      rv.hold('b', [c('y'.repeat(40))]);
      for (let i = 0; i < 5; i++) rv.hold('a', [c('x'.repeat(40))]);
      assert.deepStrictEqual(rv.keys(), ['a', 'b'], 'held again: 80 characters, within it');

      // the budget as it is: 10,000 values ...
      const dv = createHeldValues();
      dv.hold('a', Array.from({ length: 10001 }, (_, i) => e('value-' + i, 'h' + i)));
      const da = dv.list('a');
      assert.deepStrictEqual([da.length, da[0].value, da[9999].value], [10000, 'value-1', 'value-10000']);
      dv.release('a');
      // ... and 524,288 characters: 128 values of 4,096
      const big = (i) => e(String(i).padStart(4096, 'v'), 'hhhhhh');
      dv.hold('b', Array.from({ length: 129 }, (_, i) => big(i)));
      const db = dv.list('b');
      assert.deepStrictEqual([db.length, db[0].value === big(1).value, db[127].value === big(128).value], [128, true, true]);
    }

    // ---- hide: an answer's texts hidden and held for the holder that asked (a filter, or a terminal's Claude Code),
    // while its process runs, under 'process:<pid>:<start>'
    const R = j('Mn3xQ8vL', 'p2Ws7ZkT', 'b9YcR4hJ', 'f6GdE1uA');
    const hdir = path.join(tmp('aw-hide-'), 'w');
    const hheld = createHeldValues();
    let alive = true;
    const hproc = (pid) => (pid === 777 && alive ? { pid: 777, start: 's1' } : null);
    const hiding = { exceptions: () => ({ ignore: [], allowed: [] }), handleOf: (v) => (v === K ? 'kkkkkk' : 'ssssss'), shim: '/g/aw-secret' };
    const clock = new Date(2026, 11, 14, 10, 42, 7);   // 10:42 local
    let timer = null;
    const realSetInterval = global.setInterval;
    global.setInterval = (...a) => { timer = realSetInterval(...a); return timer; };
    let hs;
    try { hs = await startSecretServer({ dir: hdir, held: hheld, ask: () => false, readProc: hproc, pid: 5151, hiding, now: () => clock }); } finally { global.setInterval = realSetInterval; }
    servers.push(hs);
    const holder = { pid: 777, start: 's1' };
    const hide = (texts, o = {}) => request(hs.path, { op: 'hide', texts, fields: texts.map(() => null), holder, where: { item: "ms365's list-chat-messages" }, ...o });
    const first = await hide([`key ${K}`, `secret: ${S}`, `| id: ${S2}`]);
    assert.strictEqual(first.notice, answerNotice({ shim: '/g/aw-secret' }));
    assert.deepStrictEqual(first.texts, ['key [secret hidden: AWS access key, handle kkkkkk]',
      'secret: [secret hidden: Secret assignment, handle ssssss]', `| id: ${S2}`]);
    assert.deepStrictEqual(hheld.byHandle('kkkkkk'), { handle: 'kkkkkk', value: K, rule: 'AWS access key', where: { item: "ms365's list-chat-messages", time: '10:42' } });
    assert.deepStrictEqual(hheld.keys(), ['process:777:s1']);
    // a text with nothing to hide: no notice
    assert.deepStrictEqual(await hide(['nothing here']), { texts: ['nothing here'], notice: null });
    // the proof's request is gone (note 723): it is answered {}, as any request the window doesn't know; and a hide
    // that still names a server, a session, a parent or a tab is answered as one without them
    assert.deepStrictEqual(await request(hs.path, { op: 'filteredFor', name: 'ms365', session: 's', agent: 1 }), {});
    const proof = { name: 'ms365', session: 's', parent: { pid: 66, start: 's66', ppid: 1 }, tab: j('9c2e7a41', '0d5b3f86', 'e1a4c7d2', '6b9f0e35') };
    const HK = { texts: ['key [secret hidden: AWS access key, handle kkkkkk]', `| id: ${S2}`], notice: answerNotice({ shim: '/g/aw-secret' }) };
    assert.deepStrictEqual([await hide([`key ${K}`, `| id: ${S2}`]), await hide([`key ${K}`, `| id: ${S2}`], proof)], [HK, HK]);
    assert.deepStrictEqual([await hide(['nothing here']), await hide(['nothing here'], proof)], Array(2).fill({ texts: ['nothing here'], notice: null }));
    // fields of another length count as none; an item that is no string is '', and one over 200 characters is cut
    assert.deepStrictEqual((await hide([`key ${K}`], { fields: [null, null] })).texts, ['key [secret hidden: AWS access key, handle kkkkkk]']);
    hheld.release('process:777:s1');
    await hide([`token ${R}`], { where: { item: 7 } });
    assert.strictEqual(hheld.list('process:777:s1').find((x) => x.value === R).where.item, '');
    await hide([`token ${R}`], { where: { item: 'x'.repeat(300) } });
    assert.strictEqual(hheld.list('process:777:s1').find((x) => x.value === R).where.item, '', 'a value held keeps its entry');
    hheld.release('process:777:s1');
    await hide([`token ${R}`], { where: { item: 'x'.repeat(300) } });
    assert.strictEqual(hheld.list('process:777:s1').find((x) => x.value === R).where.item.length, 200);
    hheld.release('process:777:s1');

    // known values: a value another key holds takes its handle, and stays held after that key lets go
    hheld.hold('tab:1', [{ handle: 'cccccc', value: S3, rule: 'Random-looking string', where: {} }]);
    assert.deepStrictEqual((await hide([`see ${S3}`])).texts, ['see [secret hidden: Random-looking string, handle cccccc]']);
    hheld.release('tab:1');
    assert.strictEqual(hheld.byHandle('cccccc').value, S3, 'the holder holds it');
    hheld.release('process:777:s1');

    // the look's hits: a value only another window holds is hidden with this window's handle for it, never the hit's
    const hit = { index: 0, start: 4, end: 4 + R.length, rule: 'Random-looking string', handle: 'zzzzzz' };
    assert.deepStrictEqual(await hide(['see ' + R], { hits: [hit] }),
      { texts: ['see [secret hidden: Random-looking string, handle ssssss]'], notice: answerNotice({ shim: '/g/aw-secret' }) });
    assert.strictEqual(hheld.byHandle('ssssss').value, R, 'held under the holder');
    hheld.release('process:777:s1');
    // hits that don't fit: left out, nothing refused; beside one that fits, that one hidden
    for (const bad of [{ ...hit, index: 3 }, { ...hit, end: 99 }, { ...hit, end: 4 }, { ...hit, rule: 7 }]) {
      assert.deepStrictEqual(await hide(['see ' + R], { hits: [bad] }), { texts: ['see ' + R], notice: null }, JSON.stringify(bad));
      assert.deepStrictEqual((await hide(['see ' + R], { hits: [bad, hit] })).texts, ['see [secret hidden: Random-looking string, handle ssssss]']);
      hheld.release('process:777:s1');   // or the next round finds R held
    }
    assert.deepStrictEqual(await hide(['see ' + R], { hits: 'no list' }), { texts: ['see ' + R], notice: null });
    // a value this window holds that a hit names too (the look asks this window with the others): its held handle, as
    // without the hit, never this window's handle made for the hit
    hheld.hold('tab:1', [{ handle: 'cccccc', value: S3, rule: 'Random-looking string', where: {} }]);
    assert.deepStrictEqual((await hide([`see ${S3}`], { hits: [{ ...hit, end: 4 + S3.length }] })).texts, ['see [secret hidden: Random-looking string, handle cccccc]']);
    assert.deepStrictEqual(hheld.list('process:777:s1').map((x) => x.handle), ['cccccc'], 'held under its held handle');
    hheld.release('tab:1');
    hheld.release('process:777:s1');

    // Not a secret: a value hidden, and so held, then marked by the user, is kept in the next answer though the window
    // still holds it, and though the look found it. Through the socket's hide, and through service.hideAnswer (a tab's)
    {
      const allowed = [];
      const exceptions = () => ({ ignore: [], allowed });
      const answer = [`key ${K}\n${R}`];
      const aheld = createHeldValues();
      const as = await startSecretServer({ dir: path.join(tmp('aw-allow-'), 'w'), held: aheld, ask: () => false, readProc: hproc, pid: 5157,
        hiding: { ...hiding, exceptions } });
      servers.push(as);
      const ahide = (texts, o = {}) => request(as.path, { op: 'hide', texts, fields: texts.map(() => null), holder, where: {}, ...o });
      assert.deepStrictEqual((await ahide(answer)).texts, ['key [secret hidden: AWS access key, handle kkkkkk]\n[secret hidden: Random-looking string, handle ssssss]']);
      assert.strictEqual(aheld.byHandle('ssssss').value, R, 'held');
      allowed.push(sha256Hex(R));
      assert.deepStrictEqual((await ahide(answer)).texts, [`key [secret hidden: AWS access key, handle kkkkkk]\n${R}`], 'kept, though held');
      assert.deepStrictEqual(await ahide([`see ${R}`], { hits: [{ ...hit, end: 4 + R.length }] }), { texts: [`see ${R}`], notice: null }, 'kept, though the look found it');
      await as.close();
      allowed.length = 0;
      const v = startSecretValues({ ...base, exceptions, globalStorage: tmp('aw-gs-'), platform: 'linux', home: tmp('aw-home-') });
      services.push(v);
      await v.ready;
      const tabHide = () => v.service.hideAnswer('claude-tab:t2', answer, { fields: [null], where: { item: "jira's get_issue" } });
      const hk = v.service.handleOf(K);
      assert.deepStrictEqual(tabHide().held.map((x) => x.value), [K, R]);
      allowed.push(sha256Hex(R));
      const again = tabHide();
      assert.deepStrictEqual([again.texts, again.held.map((x) => x.value)], [[`key [secret hidden: AWS access key, handle ${hk}]\n${R}`], [K]], "the tab's: kept, though held");
      v.dispose();
    }

    // of the values this window holds, the hiding is given those the answer may hold (its cost is as many values as it
    // is given, for each text): one some text holds, and one with a character HTML writes as an entity, hidden where the
    // answer holds it so written. A value the answer doesn't hold joins neither the reply's held values nor the holder's
    {
      const AMP = j('pa&ss', '99wo', 'rd');
      hheld.hold('tab:1', [{ handle: 'aaaaaa', value: AMP, rule: 'Secret assignment', where: {} }, { handle: 'cccccc', value: S3, rule: 'Random-looking string', where: {} }]);
      assert.deepStrictEqual((await hide([`see <code>${AMP.replace('&', '&amp;')}</code>`])).texts, ['see <code>[secret hidden: Secret assignment, handle aaaaaa]</code>'], 'as HTML writes it');
      hheld.release('process:777:s1');
      await hide([`key ${K}`]);
      await hide([`and ${K}`]);
      assert.deepStrictEqual(hheld.list('process:777:s1').map((x) => x.value), [K], "the holder's: what the answers held");
      hheld.release('tab:1');
      hheld.release('process:777:s1');
      const v = startSecretValues({ ...base, globalStorage: tmp('aw-gs-'), platform: 'linux', home: tmp('aw-home-') });
      services.push(v);
      await v.ready;
      v.service.hold('teams:x', [entry(S3, 'cccccc')]);
      assert.deepStrictEqual(v.service.hideAnswer('claude-tab:t3', [`key ${K}`], { fields: [null], where: {} }).held.map((x) => x.value), [K], "the reply's");
      v.dispose();
    }
    // the hits a hide is given: the first 100, as many as a look gives; the rest are left out
    {
      const t = `see ${R} and ${S2}`, at = t.indexOf(S2);
      const many = [...Array(100).fill(hit), { index: 0, start: at, end: at + S2.length, rule: 'Random-looking string', handle: 'zzzzzz' }];
      assert.deepStrictEqual((await hide([t], { hits: many })).texts, [`see [secret hidden: Random-looking string, handle ssssss] and ${S2}`]);
      assert.deepStrictEqual((await hide([t], { hits: many.slice(-1) })).texts, [`see [secret hidden: Random-looking string, handle ssssss] and [secret hidden: Random-looking string, handle ssssss]`]);
      hheld.release('process:777:s1');
    }

    // the cap: the newest 1,000 values of a holder
    const { findSecrets } = require('../src/secretCheck');
    const lines = [];
    while (lines.length < 999) {
      const v = crypto.randomBytes(48).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 32);
      const f = v.length === 32 ? findSecrets(v) : [];
      if (f.length === 1 && f[0].rule === 'random' && f[0].start === 0 && f[0].end === 32 && !lines.includes(v)) lines.push(v);
    }
    await hide([`key ${K}\n` + lines.join('\n')]);
    assert.strictEqual(hheld.list('process:777:s1').length, 1000);
    assert.ok(hheld.byHandle('kkkkkk'));
    await hide([`token ${R}`]);
    const capped = hheld.list('process:777:s1');
    assert.strictEqual(capped.length, 1000);
    assert.strictEqual(capped[999].value, R, 'the newest kept');
    assert.strictEqual(hheld.byHandle('kkkkkk'), null, 'the oldest gone');
    hheld.release('process:777:s1');

    // a value over 4,096 characters: hidden with no handle and not held, the notice given all the same; one of 4,096
    // held with its handle. Through the socket's hide, and through service.hideAnswer (a tab's), whose reply still
    // names it among the values hidden, for the tab's note
    {
      const AT = runOf(4096, 'at'), OVER = runOf(4097, 'over');
      const NOTE = answerNotice({ shim: '/g/aw-secret' });
      assert.deepStrictEqual(await hide([`token ${OVER}`]), { texts: ['token [secret hidden: Random-looking string]'], notice: NOTE });
      assert.deepStrictEqual(hheld.keys(), [], 'not held');
      // nor does it take one of a key's 1,000 places
      hheld.hold('process:777:s1', Array.from({ length: 1000 }, (_, i) => entry('value-' + i, 'h' + i)));
      await hide([`token ${OVER}`]);
      const kept = hheld.list('process:777:s1');
      assert.deepStrictEqual([kept.length, kept[0].value], [1000, 'value-0'], 'a long value takes none of the 1,000 places');
      hheld.release('process:777:s1');
      assert.deepStrictEqual(await hide([`token ${AT}`]), { texts: ['token [secret hidden: Random-looking string, handle ssssss]'], notice: NOTE });
      assert.deepStrictEqual(hheld.list('process:777:s1').map((x) => x.value.length), [4096]);
      hheld.release('process:777:s1');
      const v = startSecretValues({ ...base, globalStorage: tmp('aw-gs-'), platform: 'linux', home: tmp('aw-home-') });
      services.push(v);
      await v.ready;
      const r = v.service.hideAnswer('claude-tab:t5', [`token ${OVER}`], { fields: [null], where: {} });
      assert.deepStrictEqual([r.texts, r.notice === null, r.held.map((x) => [x.value === OVER, x.handle])],
        [['token [secret hidden: Random-looking string]'], false, [[true, null]]]);
      assert.strictEqual(v.service.hideAnswer('claude-tab:t5', [`see ${OVER}`], { fields: [null], where: {} }).texts[0] === `see ${OVER}`, true,
        'not held: a later answer with it alone keeps it');
      v.dispose();
    }

    // refusals
    assert.deepStrictEqual(await hide(['a'.repeat(2000001)]), { refused: 'too-long' });
    assert.deepStrictEqual((await hide(['a'.repeat(2000000)])).texts.length, 1);
    assert.deepStrictEqual(await hide(['a', 'b'.repeat(2000000)]), { refused: 'too-long' });
    assert.deepStrictEqual(await hide([`key ${K}`], { holder: { pid: 778, start: 's1' } }), { refused: 'not-running' });
    assert.deepStrictEqual(await hide([`key ${K}`], { holder: { pid: 777, start: 's2' } }), { refused: 'not-running' });
    for (const bad of [{ texts: 'x' }, { texts: ['a', 1] }, { texts: undefined }, { holder: { pid: 0, start: 's1' } }, { holder: { pid: 7.5, start: 's1' } },
      { holder: { pid: '777', start: 's1' } }, { holder: { pid: 777, start: '' } }, { holder: { pid: 777, start: 1 } }, { holder: null }]) {
      assert.deepStrictEqual(await hide(['a'], bad), { refused: 'bad-request' }, JSON.stringify(bad));
    }
    assert.deepStrictEqual(hheld.keys(), [], 'a refusal holds nothing');
    // no hiding: hide answers {} as any op it does not know
    const plain = await startSecretServer({ dir: path.join(tmp('aw-plain-'), 'w'), held: createHeldValues(), ask: () => false, readProc: hproc, pid: 5152 });
    servers.push(plain);
    assert.deepStrictEqual(await request(plain.path, { op: 'hide', texts: ['a'], holder, where: {} }), {});

    // a request reads only the holder it names (Ruling 35): a hide, its own, at its key's first hide only (note 723);
    // any other request, none. A holder whose process has gone stays held, and a hide from it is answered, until the
    // timer sweeps (below)
    {
      const cheld = createHeldValues();
      const live = new Map([[901, 'u1'], [902, 'u2'], [903, 'u3']]), reads = [];
      const cproc = (pid) => { reads.push(pid); return live.has(pid) ? { pid, start: live.get(pid) } : null; };
      const cs = await startSecretServer({ dir: path.join(tmp('aw-count-'), 'w'), held: cheld, ask: () => false, readProc: cproc, pid: 5155, hiding });
      servers.push(cs);
      const hideAs = (pid, start) => request(cs.path, { op: 'hide', texts: [`key ${K}`], fields: [null], holder: { pid, start }, where: {} });
      const HID = { texts: ['key [secret hidden: AWS access key, handle kkkkkk]'], notice: answerNotice({ shim: '/g/aw-secret' }) };
      const hides = [[901, 'u1'], [902, 'u2'], [903, 'u3']];
      for (const h of hides) await hideAs(...h);
      assert.deepStrictEqual(reads, [901, 902, 903], 'a hide reads its own holder alone');
      for (const h of hides) assert.deepStrictEqual(await hideAs(...h), HID);
      assert.deepStrictEqual(reads, [901, 902, 903], "at its key's first hide only");
      cheld.hold('tab:3', [entry(S, 'k7q2xm')]);
      reads.length = 0;
      for (const msg of [{ op: 'any' }, { op: 'holds', handle: 'kkkkkk' }, { op: 'look', texts: [`key ${K}`] }, { op: 'other' }, null]) await request(cs.path, msg);
      assert.deepStrictEqual(reads, [], 'any other request reads none');
      live.delete(902);
      assert.deepStrictEqual(await request(cs.path, { op: 'any' }), { any: true });
      assert.ok(cheld.keys().includes('process:902:u2'), 'a gone holder is still held');
      live.delete(901);
      assert.deepStrictEqual(await hideAs(901, 'u1'), HID, 'a hide from a holder whose process has gone: answered');
      assert.deepStrictEqual(reads, [], 'not read again');
      assert.deepStrictEqual(cheld.keys().sort(), ['process:901:u1', 'process:902:u2', 'process:903:u3', 'tab:3'], 'their values kept until the sweep');
      // another process with the pid (another start) is a key of its own: read at its first hide, gone, and refused, what
      // was held under it dropped
      cheld.hold('process:903:u0', [entry(S, 'k7q2xm')]);
      assert.deepStrictEqual(await hideAs(903, 'u0'), { refused: 'not-running' });
      assert.deepStrictEqual(reads, [903], 'read');
      assert.deepStrictEqual(cheld.keys().sort(), ['process:901:u1', 'process:902:u2', 'process:903:u3', 'tab:3']);
    }

    // the timer sweeps every holder, its values and its read, with one read of all their starts (readStarts: one ps for
    // them all on macOS) and none of readProc; unref'd, and stopped at close()
    const theld = createHeldValues();
    let talive = true, tgone = false, tfails = false, tprocs = 0;
    const sweeps = [];
    const tstarts = (pids) => new Map([[777, talive && 's1'], [778, !tgone && 's2']].filter(([p, s]) => s && pids.includes(p)));
    global.setInterval = (...a) => { timer = realSetInterval(...a); return timer; };
    let ts;
    try {
      ts = await startSecretServer({ dir: path.join(tmp('aw-timer-'), 'w'), held: theld, ask: () => false, pid: 5153, sweepMs: 20, hiding,
        readProc: (pid) => { tprocs++; return pid === 777 && talive ? { pid: 777, start: 's1' } : null; },
        readStarts: (pids) => { sweeps.push([...new Set(pids)].sort()); if (tfails) throw new Error('ps failed'); return tstarts(pids); } });
    } finally { global.setInterval = realSetInterval; }
    servers.push(ts);
    assert.strictEqual(timer.hasRef(), false, 'unref\'d');
    theld.hold('process:778:s2', [entry(S, 'k7q2xm')]);   // a holder that runs until tgone
    theld.hold('process:777:s0', [entry(S2, 'zzzzzz')]);  // another process that had 777's pid: gone
    theld.hold('tab:4', [entry(S3, 'cccccc')]);            // not a process's
    const thide = () => request(ts.path, { op: 'hide', texts: [`key ${K}`], holder, where: {} });
    await thide();
    assert.strictEqual(tprocs, 1, 'the hide read its holder');
    assert.deepStrictEqual((await thide()).texts, ['key [secret hidden: AWS access key, handle kkkkkk]']);
    assert.strictEqual(tprocs, 1, 'a second hide reads it no more');
    const before = sweeps.length;
    tgone = true;
    await until(() => !theld.keys().includes('process:778:s2'), 'the gone one swept');
    assert.deepStrictEqual(sweeps[before], [777, 778], 'one read for all the holders');
    assert.deepStrictEqual(theld.keys().sort(), ['process:777:s1', 'tab:4'], 'another start swept too');
    tfails = true;   // a read that fails drops nothing
    const failing = sweeps.length;
    await until(() => sweeps.length > failing + 1, 'a sweep whose read fails');
    assert.deepStrictEqual(theld.keys().sort(), ['process:777:s1', 'tab:4'], 'a failed read drops nothing');
    tfails = false;
    talive = false;
    await until(() => theld.keys().length === 1, 'the timer to sweep');
    assert.deepStrictEqual(theld.keys(), ['tab:4'], 'others\' keys left');
    assert.strictEqual(tprocs, 1, 'the sweep read none through readProc');
    // swept, its key is read again at its next hide: gone, refused
    assert.deepStrictEqual(await thide(), { refused: 'not-running' });
    assert.strictEqual(tprocs, 2, 'read again once swept');
    await ts.close();
    theld.hold('process:777:s1', [entry(K, 'kkkkkk')]);
    const count = sweeps.length;
    await sleep(100);
    assert.deepStrictEqual([theld.keys().sort(), sweeps.length], [['process:777:s1', 'tab:4'], count], 'no sweep after close');

    // the sweep covers every holder a hide has read, one that holds nothing too: a hide that hid nothing, its process
    // gone, then the sweep; its next hide reads it again, and is refused. The sweep is the timer's own, called here
    {
      let up = true, reads = 0, sweepNow = null;
      const asked = [], nheld = createHeldValues();
      global.setInterval = (fn, ...a) => { sweepNow = fn; return realSetInterval(fn, ...a); };
      let ns;
      try {
        ns = await startSecretServer({ dir: path.join(tmp('aw-nil-'), 'w'), held: nheld, ask: () => false, pid: 5156, hiding,
          readProc: (pid) => { reads++; return pid === 781 && up ? { pid: 781, start: 'n1' } : null; },
          readStarts: (pids) => { asked.push([...pids]); return new Map(up && pids.includes(781) ? [[781, 'n1']] : []); } });
      } finally { global.setInterval = realSetInterval; }
      servers.push(ns);
      const nhide = () => request(ns.path, { op: 'hide', texts: ['nothing here'], fields: [null], holder: { pid: 781, start: 'n1' }, where: {} });
      const NONE = { texts: ['nothing here'], notice: null };
      assert.deepStrictEqual([await nhide(), reads, nheld.keys()], [NONE, 1, []], 'read at its first hide; nothing hidden, nothing held');
      sweepNow();
      assert.deepStrictEqual([await nhide(), reads], [NONE, 1], 'swept while it runs: its read kept');
      up = false;
      assert.deepStrictEqual([await nhide(), reads], [NONE, 1], 'gone, not swept yet: answered, not read');
      sweepNow();
      assert.deepStrictEqual([await nhide(), reads], [{ refused: 'not-running' }, 2], 'swept: read again, and refused');
      assert.deepStrictEqual(asked, [[781], [781]], 'each sweep read it');
      await ns.close();
    }

    process.exitCode = 0;
    console.log('secretServer tests passed');
  } finally {
    for (const s of services) s.dispose();
    for (const s of servers) await s.close();
    for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
