'use strict';
// The runner of the company's program for days off (src/timeOff.js), against made-up programs of a test's own.
require('./ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { createTimeOff } = require('../src/timeOff');

/** A program whose answer is `body` run with the question as q; it writes each question's start and end to `ran`. */
function program(body, o = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-timeoff-')), file = path.join(dir, 'program.js'), ran = path.join(dir, 'ran');
  fs.writeFileSync(file, `const fs = require('fs'); const q = JSON.parse(fs.readFileSync(0, 'utf8')); const say = (a) => process.stdout.write(JSON.stringify(a) + '\\n');
fs.appendFileSync(${JSON.stringify(ran)}, '+' + q.ask); process.on('exit', () => fs.appendFileSync(${JSON.stringify(ran)}, '-' + q.ask)); ${body}`);
  const lines = [];
  const t = createTimeOff({ name: 'Acme HR', command: [process.execPath, file, 'one'], env: () => ({ ...process.env, WHO: 'ann@example.com' }), log: (l) => lines.push(l), ...o });
  return { t, lines, ran: () => { try { return fs.readFileSync(ran, 'utf8'); } catch (_) { return ''; } } };
}
const until = async (yes) => { for (let i = 0; i < 400 && !yes(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(yes()); };

test('a question goes in as JSON on its stdin, with its arguments and environment, and the answer comes back', async () => {
  const { t, lines } = program('say({ ok: true, q, arg: process.argv[2], who: process.env.WHO })');
  assert.deepStrictEqual(await t.ask({ ask: 'request', from: '2026-12-17' }), { ok: true, q: { ask: 'request', from: '2026-12-17' }, arg: 'one', who: 'ann@example.com' });
  assert.deepStrictEqual([t.name, lines], ['Acme HR', []]);
});

test('one question at a time, in order; what is kept here is answered at once', async () => {
  const { t, ran } = program("setTimeout(() => say({ ok: true, ask: q.ask }), q.ask === 'list' ? 400 : 0)");
  const list = t.ask({ ask: 'list' }), types = t.ask({ ask: 'types' });
  await until(() => ran() === '+list');
  assert.strictEqual((await t.ask({ ask: 'kept' })).ask, 'kept');
  assert.strictEqual(ran(), '+list+kept-kept');
  assert.deepStrictEqual([(await list).ask, (await types).ask], ['list', 'types']);
  assert.strictEqual(ran(), '+list+kept-kept-list+types-types');
});

test('no program, no answer, an answer that is not one: an error in words, and nothing it said in the log', async () => {
  const none = createTimeOff({ name: 'Acme HR', command: ['/nowhere/program'], env: () => ({}) });
  assert.deepStrictEqual(await none.ask({ ask: 'list' }), { ok: false, error: "The program for Acme HR can't be started." });
  for (const body of ['', "process.stdout.write('private words')", 'say([1])', "say({ no: 'ok' })", 'process.exit(3)']) {
    const { t, lines } = program(body);
    assert.deepStrictEqual(await t.ask({ ask: 'list' }), { ok: false, error: "The program for Acme HR didn't answer." }, body);
    assert.match(lines.join(), /^Acme HR, list: no answer \(exit \d\)$/);
    assert.strictEqual((await t.ask({ ask: 'request', confirm: 'yes' })).error, "The program for Acme HR didn't answer. Look in Acme HR before you try again.", 'it may have been filed');
  }
  const { t, lines } = program("say({ ok: false, error: 'private words' })");
  assert.strictEqual((await t.ask({ ask: 'list' })).error, 'private words');
  assert.deepStrictEqual(lines, ['Acme HR, list: it answered with an error']);
});

test('no pipes to be had for one question: it says so, and the next is asked', async () => {
  let n = 0;
  const spawn = (...a) => { if (n++) return require('node:child_process').spawn(...a); const c = new (require('node:events'))(); process.nextTick(() => c.emit('error', Object.assign(new Error('x'), { code: 'EMFILE' }))); return c; };
  const t = createTimeOff({ name: 'Acme HR', command: [process.execPath, '-e', "process.stdout.write('{\"ok\":true}')"], env: () => process.env, spawn });
  assert.deepStrictEqual(await t.ask({ ask: 'list' }), { ok: false, error: "The program for Acme HR can't be started." });
  assert.deepStrictEqual(await t.ask({ ask: 'types' }), { ok: true });
});

test('one that takes too long is ended, and the next question is asked', async () => {
  const { t, ran } = program("if (q.ask === 'list') setInterval(() => {}, 1000); else say({ ok: true })", { answerMs: 700 });
  assert.strictEqual((await t.ask({ ask: 'list' })).error, "Acme HR didn't answer in time.");
  assert.strictEqual((await t.ask({ ask: 'types' })).ok, true);
  assert.ok(ran().startsWith('+list'));
});

test('as the window closes, what only reads ends; a request on its way is left to finish, and nothing new is asked', async () => {
  const body = "setTimeout(() => { fs.appendFileSync(process.argv[1] + '.done', q.ask); say({ ok: true }); }, 500)";
  for (const [q, finishes] of [[{ ask: 'list' }, false], [{ ask: 'request', confirm: 'yes' }, true]]) {
    const { t, ran } = program(body);
    const a = t.ask(q);
    await until(() => ran() === `+${q.ask}`);
    t.dispose();
    assert.strictEqual((await a).ok, finishes, q.ask);
    assert.deepStrictEqual(await t.ask({ ask: 'types' }), { ok: false, error: 'stopped' });
    assert.strictEqual(ran(), finishes ? '+request-request' : '+list');
  }
});

test('signing in may take twelve minutes, another question five', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { EventEmitter } = require('node:events'), turn = () => new Promise(setImmediate);
  const spawn = () => Object.assign(new EventEmitter(), { stdout: Object.assign(new EventEmitter(), { setEncoding() {} }), stdin: Object.assign(new EventEmitter(), { end() {} }) });
  const program = createTimeOff({ name: 'Acme HR', command: ['/x'], env: () => ({}), spawn });
  for (const [ask, minutes] of [['list', 5], ['signIn', 12]]) {
    let error = null; program.ask({ ask }).then((a) => { error = a.error; }); await turn();
    t.mock.timers.tick(minutes * 60e3 - 1); await turn(); assert.strictEqual(error, null, ask);
    t.mock.timers.tick(1); await turn(); assert.strictEqual(error, "Acme HR didn't answer in time.", ask);
  }
});

test('an answer too long is cut off; one that may have filed says to look first, as one too late does', async () => {
  const long = program("process.stdout.write('x'.repeat(5 * 1024 * 1024))");
  assert.strictEqual((await long.t.ask({ ask: 'list' })).error, "Acme HR's answer is too long.");
  assert.strictEqual((await long.t.ask({ ask: 'request', confirm: 'yes' })).error, "Acme HR's answer is too long. Look in Acme HR before you try again.");
  const late = program('setInterval(() => {}, 1000)', { answerMs: 700 });
  assert.strictEqual((await late.t.ask({ ask: 'cancel', confirm: 'yes' })).error, "Acme HR didn't answer in time. Look in Acme HR before you try again.");
});

test('one that ends without reading its question is no answer; one that says much of its errors still answers', async () => {
  const deaf = createTimeOff({ name: 'Acme HR', command: [process.execPath, '-e', ''], env: () => process.env });
  assert.strictEqual((await deaf.ask({ ask: 'list', much: 'x'.repeat(1 << 22) })).error, "The program for Acme HR didn't answer.");
  const { t } = program("require('fs').writeSync(2, 'x'.repeat(1 << 20)); say({ ok: true })", { answerMs: 10000 });
  assert.deepStrictEqual(await t.ask({ ask: 'list' }), { ok: true });
});

test("one that won't end when told is ended for good, and what it started with it", { skip: process.platform === 'win32' }, async (t) => {
  const stays = "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000);", dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-timeoff-')), ids = path.join(dir, 'ids');
  const one = program(`${stays} const kid = require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(stays)}], { stdio: 'ignore' }); fs.writeFileSync(${JSON.stringify(ids)}, process.pid + ' ' + kid.pid)`);
  const there = () => fs.existsSync(ids) ? fs.readFileSync(ids, 'utf8').split(' ').filter(Boolean).map(Number) : [];
  const alive = (id) => { try { process.kill(id, 0); return true; } catch (_) { return false; } };
  t.after(() => { for (const id of there()) if (alive(id)) process.kill(id, 'SIGKILL'); });
  const answer = one.t.ask({ ask: 'list' }); await until(() => there().length === 2);
  one.t.dispose(); assert.strictEqual((await answer).error, 'stopped'); await until(() => !there().some(alive));
});
