'use strict';
// A Claude sign-in that ends with a code (src/signInCode.js, note 230, "A sign-in in a browser window"): which text is a
// whole code, the page's link in what Claude Code writes, the code given to it, how it answers and ends. Run for real,
// with this node in Claude Code's place (`claude` below writes what 2.1.351 wrote); a fake spawn only for what the
// program is given and for a link that comes in pieces. No browser is ever started, and every code is made up.
// A run that stops before it prints 'signInCode tests passed' fails: on a wait that never ends, with nothing left to
// keep it running, node stops, and with 0 unless this says otherwise. Linux and macOS, as the module is
process.exitCode = 1;
const assert = require('assert');
const { EventEmitter } = require('events');
const { wholeCode, startCodeSignIn } = require('../src/signInCode');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const within = (p, ms = 5000) => new Promise((resolve, reject) => {
  const t = setTimeout(() => resolve('timed out'), ms);
  p.finally(() => clearTimeout(t)).then(resolve, reject);
});
const LINK = 'https://claude.ai/oauth/authorize?z-made-up&login_hint=ben.doe%40acme.example';
const LOCAL = 'https://claude.com/cai/oauth/authorize?code=true&redirect_uri=http%3A%2F%2Flocalhost%3A4545%2Fcallback';
const CODE = 'madeupcode0123#madeupstate456';
const REFUSED = 'Couldn\'t log in: That code wasn\'t accepted. Sign in again to get a new code.';
const NOT_FULL = 'That doesn\'t look like the full code. Copy all of it, including the # in the middle.';

/** A made-up `claude auth login`, run by node: `way` says what it writes, and what it does with a line it is given. */
function claude() {
  const [way, link, refused, notFull] = process.argv.slice(1);
  const out = (s) => process.stdout.write(s), err = (s) => process.stderr.write(s);
  setTimeout(() => process.exit(9), 15000);   // none lives on, stopped or not
  setInterval(() => {}, 1000);                // its input closed, it goes on, as Claude Code does
  if (way === 'stubborn') process.on('SIGTERM', () => {});
  if (way === 'tidies up') process.on('SIGTERM', () => setTimeout(() => process.exit(5), 150));
  out('Opening browser to sign in…\n');
  if (way === 'ends') { err('Couldn\'t log in: nowhere to sign in.\n'); process.exit(1); }
  if (way === 'quiet') return;
  out('If the browser didn\'t open, visit:\n' + link + '\nPaste code here if prompted > ');
  let given = 0;
  require('readline').createInterface({ input: process.stdin }).on('line', (code) => {
    if (!code) return;
    given += 1;
    if (way === 'half' && given === 1) { err(notFull + '\n'); return; }
    if (way === 'refused') { err('\u001b[31m' + refused + '\u001b[39m\n\n'); process.exit(1); }
    if (way === 'refused on its output') { out('\n' + refused + '\n'); process.exit(1); }
    // 'half' and 'slow' end without a word: they are tried with a short wait for an answer, and on a busy computer more
    // than that can pass between its last word and its end
    const done = () => { if (way === 'good') out('Login successful.\n'); process.exit(code === 'madeupcode0123#madeupstate456' ? 0 : 7); };
    if (way === 'slow') setTimeout(done, 400); else done();
  });
}
const argvOf = (way, link = LINK) => [process.execPath, '-e', `(${claude})()`, way, link, REFUSED, NOT_FULL];
const start = (way, o) => startCodeSignIn(argvOf(way), o);

(async () => {
  // ---- a whole code: two halves with one # between them, as copied, the space around it trimmed
  assert.strictEqual(wholeCode(CODE), CODE);
  assert.strictEqual(wholeCode(`  ${CODE}\n`), CODE);
  for (const t of ['', '   ', 'madeupcode0123', 'madeupcode0123#', '#madeupstate456', '#', 'made up#code', 'madeup#co de', `${CODE}${CODE}`, 'a##b',
    'https://platform.claude.com/oauth/code/callback#x', undefined, null, 12, { toString: () => CODE }])
    assert.strictEqual(wholeCode(t), '', JSON.stringify(t));

  // ---- what the program is given: run as told, with no shell, in a process group of its own, every pipe ours; the
  // code goes in by its input alone, with the line end that sends it
  // a made-up child: `written` is what its input got, `letGo` its pipes as they are let go
  const fakeChild = (pid) => {
    const c = Object.assign(new EventEmitter(), { pid, written: [], letGo: [] });
    for (const name of ['stdin', 'stdout', 'stderr']) c[name] = Object.assign(new EventEmitter(), { destroy: () => { c.letGo.push(name); } });
    c.stdin.write = (s) => { c.written.push(s); return true; };
    return c;
  };
  /** A run of a made-up child, started by nothing: [the run, the child, how it was started]. */
  const fake = (o = {}, { argv = ['/opt/claude'], child = fakeChild() } = {}) => {
    let call = null;
    const run = startCodeSignIn(argv, { spawn: (...a) => { call = a; return child; }, ...o });
    return [run, child, call];
  };
  const ENV = { CLAUDE_CONFIG_DIR: '/home/ben/.claude-work' };
  {
    const [run, c, call] = fake({ env: ENV }, { argv: ['/opt/claude', 'auth', 'login', '--email', 'ben.doe@acme.example'] });
    assert.deepStrictEqual(call, ['/opt/claude', ['auth', 'login', '--email', 'ben.doe@acme.example'], { shell: false, detached: true, stdio: ['pipe', 'pipe', 'pipe'], env: ENV }]);
    // the link in pieces, cut in its middle and in a character: whole when it is given, and only once its line has ended
    let page = null;
    run.page.then((p) => { page = p; });
    const text = Buffer.from(`Opening browser to sign in…\nvisit:\n${LINK}`), at = text.indexOf('…') + 1;
    c.stdout.emit('data', text.subarray(0, at)); c.stdout.emit('data', text.subarray(at, text.length - 9)); c.stdout.emit('data', text.subarray(text.length - 9));
    await wait(10);
    assert.strictEqual(page, null, 'not before its end is there');
    c.stdout.emit('data', Buffer.from('\nPaste code here if prompted > '));
    assert.strictEqual(await within(run.page), LINK);
    const given = run.give(CODE);
    assert.deepStrictEqual(c.written, [`${CODE}\n`]);
    c.stdin.emit('error', new Error('write EPIPE'));   // it ended before it read this: its end says so
    c.emit('exit', 0, null); c.emit('close', 0, null);
    assert.deepStrictEqual([await within(given), (await run.done).code], [{ over: true, said: '' }, 0]);
  }
  {
    // the page is one that ends with a code: not the one that comes back to this machine, nor one that isn't
    // Anthropic's; and a link in colours, or as a terminal's hyperlink, is read as it is
    const pages = async (text, on = 'stdout') => { const [run, c] = fake({ pageWaitMs: 40 }); c[on].emit('data', Buffer.from(text)); return within(run.page); };
    assert.strictEqual(await pages(`${LOCAL}\n${LINK}\n`), LINK, 'after the page that comes back to this machine');
    assert.strictEqual(await pages(`${LOCAL}\n`), '', 'that page alone');
    assert.strictEqual(await pages('https://claude.ai.example.com/oauth/authorize?x\n'), '', 'another site\'s');
    assert.strictEqual(await pages(`New here: https://claude.ai/settings?from=/oauth/authorize or https://claude.com/oauth/authorize/help .\n${LINK}\n`), LINK, 'after others of Anthropic\'s, which aren\'t a sign-in\'s');
    assert.strictEqual(await pages('https://claude.com/cai/oauth/authorize?code=true\n'), 'https://claude.com/cai/oauth/authorize?code=true', 'as older ones write it');
    assert.strictEqual(await pages(`visit \u001b[36m${LINK}\u001b[39m \n`), LINK, 'in colour');
    assert.strictEqual(await pages(`\u001b]8;;${LINK}\u0007Sign in\u001b]8;;\u0007\n`), LINK, 'a hyperlink');
    assert.strictEqual(await pages(`visit: ${LINK}\n`, 'stderr'), LINK, 'on its other stream');
    // of what it writes the newest is kept, 64 KB on each
    assert.strictEqual(await pages(`${'noise '.repeat(20000)}\n${LINK}\n`), LINK, 'after a great deal more');
    assert.strictEqual(await pages(`${LINK}${'x'.repeat(70 * 1024)}\n`), '', 'an address longer than that');
  }
  {
    // one that can't be started: no page, and why; a code for it goes nowhere
    const NONE = { over: true, said: '' };
    const missing = startCodeSignIn(['/nonexistent/claude', 'auth', 'login']);
    assert.deepStrictEqual([await within(missing.page), await within(missing.done)], ['', { code: null, signal: null, error: 'ENOENT', stopped: false, said: '' }]);
    assert.deepStrictEqual(await within(missing.give(CODE)), NONE);
    for (const [e, error] of [[{ code: 'EACCES' }, 'EACCES'], [{}, 'failed']]) {
      const why = Object.assign(new Error('no'), e);
      const thrown = startCodeSignIn(['/opt/claude'], { spawn: () => { throw why; } });
      assert.deepStrictEqual([await within(thrown.page), (await within(thrown.done)).error, await within(thrown.give(CODE))], ['', error, NONE], 'a spawn that throws');
      thrown.stop();   // nothing to stop
      const [told, c] = fake();
      c.emit('error', why);
      assert.deepStrictEqual([await within(told.page), (await within(told.done)).error], ['', error], 'a spawn that says so later');
    }
    // no file handles left: Node gives it no pipes at all, and says why a moment later
    const [bare, c] = fake({}, { child: new EventEmitter() });
    const given = bare.give(CODE);
    bare.stop();   // nothing to stop here either
    c.emit('error', Object.assign(new Error('no'), { code: 'EMFILE' }));
    assert.deepStrictEqual([await within(bare.page), (await within(bare.done)).error, await within(given)], ['', 'EMFILE', NONE], 'no pipes');
  }

  // ---- what it says of a code, for the user: all its lines as one, the words alone, never with a code's among them
  {
    const [first, second] = CODE.split('#');
    for (const [what, { err = '', out = '', code = 1, given = CODE }, said] of [
      ['its lines, the reason in the first (as 2.1.351 refuses another organization\'s login)', { err: 'Your authentication token belongs to organization 1111,\nbut this machine requires organization 2222.\n\nLog in with a permitted organization: claude auth login\nAnthropic reported the new sign-in revoked; your previous login is unchanged.\n' },
        'Your authentication token belongs to organization 1111, but this machine requires organization 2222. Log in with a permitted organization: claude auth login. Anthropic reported the new sign-in revoked; your previous login is unchanged.'],
      ['a sentence over two lines', { err: 'No way in\nfrom here.\n' }, 'No way in from here.'],
      ['a line that ends with a number', { err: 'It ended with 4\nÉtienne knows why\n' }, 'It ended with 4. Étienne knows why'],
      ['nothing in the lines after it', { err: 'No way in.\n\n \t\n' }, 'No way in.'],
      ['blanks and a bell in it', { err: '\u0007 No way\u0007 in. \r\n' }, 'No way in.'],
      ['on its output', { out: 'No way in.\n' }, 'No way in.'],
      ['on both', { err: 'No way in.\n', out: 'Try again?\n' }, 'No way in.'],
      ['as long as may be', { err: 'x'.repeat(600) }, 'x'.repeat(600)],
      ['one longer', { err: 'x'.repeat(601) }, `${'x'.repeat(599)}…`],
      ['the first half of the code in it', { err: `Not ${first}.\n` }, ''],
      ['the second', { err: `Not ${second}.\n` }, ''],
      ['in one line of several', { err: `Not ${first}.\nNo way in.\n` }, ''],
      ['where it would be cut', { err: `${'x'.repeat(590)} ${first}\n` }, ''],
      ['said as it ends well', { err: 'By the way.\n', code: 0 }, ''],
      ['nothing', {}, ''],
      ['before any code', { err: 'No way in.\n', given: '' }, 'No way in.'],
      ['its question, before any code', { out: 'Paste code here if prompted > ', given: '' }, ''],
    ]) {
      const [run, c] = fake();
      if (given) run.give(given);
      c.stderr.emit('data', Buffer.from(err)); c.stdout.emit('data', Buffer.from(out)); c.emit('close', code, null);
      assert.strictEqual((await within(run.done)).said, said, what);
    }
    // of an earlier code: not said again of the next, which ends it without a word
    for (const on of ['stderr', 'stdout']) {
      const [run, c] = fake();
      run.give('half#acode'); c[on].emit('data', Buffer.from(`${NOT_FULL}\n`));
      const next = run.give(CODE); c.emit('close', 1, null);
      assert.deepStrictEqual(await within(next), { over: true, said: '' }, on);
    }
    // the end of a line alone is no answer: waited for, until it says something
    const [run, c] = fake({ answerWaitMs: 20 });
    let answer = null;
    const given = run.give(CODE).then((r) => { answer = r; });
    c.stdout.emit('data', Buffer.from('\n'));
    await wait(60);
    assert.strictEqual(answer, null);
    c.stderr.emit('data', Buffer.from(`${NOT_FULL}\n`));
    await within(given);
    assert.deepStrictEqual(answer, { over: false, said: NOT_FULL });
  }
  {
    // ended, though something it left running holds its output open: over a moment later, with what still came, and its
    // pipes let go
    for (const end of [[3, null], [null, 'SIGTERM']]) {
      const [run, c] = fake();
      c.emit('exit', ...end);
      await wait(5);
      c.stderr.emit('data', Buffer.from('No way in.\n'));
      assert.deepStrictEqual(await within(run.done, 3000), { code: end[0], signal: end[1], error: '', stopped: false, said: end[0] ? 'No way in.' : '' });
      assert.deepStrictEqual(c.letGo, ['stdin', 'stdout', 'stderr']);
    }
  }
  {
    // stopped: all it started with it, asked once, then made to; nothing once it has ended, as its number may be another's
    const kill = process.kill, kills = [];
    process.kill = (pid, sig) => { kills.push([pid, sig]); return true; };
    try {
      const [run, c] = fake({ killGraceMs: 20 }, { child: fakeChild(4545) });
      run.stop(); run.stop();
      assert.deepStrictEqual(kills, [[-4545, 'SIGTERM']]);
      await wait(60);
      assert.deepStrictEqual(kills.splice(0), [[-4545, 'SIGTERM'], [-4545, 'SIGKILL']]);
      c.emit('close', null, 'SIGKILL');
      assert.strictEqual((await within(run.done)).stopped, true);
      const [over, d] = fake({ killGraceMs: 20 }, { child: fakeChild(4546) });
      d.emit('close', 0, null);
      over.stop();
      await wait(60);
      assert.deepStrictEqual([kills, (await within(over.done)).stopped], [[], false]);
    } finally { process.kill = kill; }
  }

  // ---- for real: a made-up claude auth login
  {
    const run = start('good');
    assert.strictEqual(await within(run.page), LINK);
    assert.deepStrictEqual(await within(run.give(CODE)), { over: true, said: '' });
    const r = await within(run.done);
    assert.deepStrictEqual([r.code, r.signal, r.error], [0, null, ''], 'the code as given');
    assert.deepStrictEqual(await within(run.give(CODE)), { over: true, said: '' }, 'over: a code more goes nowhere');
    run.stop();   // over already
  }
  {
    // refused: what it says, in words, on either stream, with no colour in it
    for (const way of ['refused', 'refused on its output']) {
      const run = start(way);
      await within(run.page);
      assert.deepStrictEqual(await within(run.give(CODE)), { over: true, said: REFUSED }, way);
      assert.deepStrictEqual(await within(run.done), { code: 1, signal: null, error: '', stopped: false, said: REFUSED }, way);
      assert.deepStrictEqual(await within(run.give(CODE)), { over: true, said: REFUSED }, 'a code more: over, and why');
    }
  }
  {
    // said, and still waiting for a code: told a moment later, and the next code is taken
    const run = start('half', { answerWaitMs: 60 });
    await within(run.page);
    assert.deepStrictEqual(await within(run.give('half#acode')), { over: false, said: NOT_FULL });
    assert.deepStrictEqual(await within(run.give(CODE)), { over: true, said: '' });
    assert.strictEqual((await within(run.done)).code, 0);
  }
  {
    // an answer that takes a while, nothing said meanwhile: waited for
    const run = start('slow', { answerWaitMs: 50 });
    await within(run.page);
    const t0 = Date.now();
    assert.deepStrictEqual(await within(run.give(CODE)), { over: true, said: '' });
    assert(Date.now() - t0 >= 350, `answered as it ended (${Date.now() - t0} ms)`);
  }
  {
    // no page: one that ends first, at once, with its reason; one that writes none, once the time for it is over
    const t0 = Date.now();
    const ends = start('ends');
    assert.deepStrictEqual([await within(ends.page), await within(ends.done)], ['', { code: 1, signal: null, error: '', stopped: false, said: 'Couldn\'t log in: nowhere to sign in.' }]);
    assert(Date.now() - t0 < 5000, 'not waited for once it has ended');
    const t1 = Date.now();
    const quiet = start('quiet', { pageWaitMs: 300 });
    assert.strictEqual(await within(quiet.page), '');
    assert(Date.now() - t1 >= 290, `waited for (${Date.now() - t1} ms)`);
    quiet.stop();
    assert.deepStrictEqual([(await within(quiet.done)).signal, (await quiet.done).stopped], ['SIGTERM', true]);
  }
  {
    // stopped while it waits for its code: ended, and a code given to it then is over at once; one that ignores
    // SIGTERM gets SIGKILL, and one that takes a moment to end has it
    const run = start('good');
    await within(run.page);
    const given = run.give('');   // an empty line: nothing it answers
    run.stop();
    assert.deepStrictEqual([(await within(run.done)).signal, await within(given)], ['SIGTERM', { over: true, said: '' }]);
    const held = start('stubborn', { killGraceMs: 100 });
    await within(held.page);
    held.stop();
    assert.strictEqual((await within(held.done)).signal, 'SIGKILL');
    const tidy = start('tidies up');
    await within(tidy.page);
    tidy.stop();
    assert.deepStrictEqual(await within(tidy.done), { code: 5, signal: null, error: '', stopped: true, said: '' });
  }
  // each has ended, and none of the waits they began keeps node running
  assert.deepStrictEqual(process.getActiveResourcesInfo().filter((r) => r === 'Timeout'), []);

  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('signInCode tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
