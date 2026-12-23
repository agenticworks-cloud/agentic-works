'use strict';
// An email's tree, made in a worker off the host's thread, which is stopped at a deadline, and by Email stopping (note
// 117, *As it's written*).

const test = require('node:test'); const assert = require('node:assert');
const path = require('node:path'); const { spawnSync } = require('node:child_process');
const own = require('../src/htmlTreeWorker');   // Email's own worker
const { treeWorker, DEADLINE_MS } = own;
const { treeOf, loadParser } = require('../src/htmlTree');
test.before(() => loadParser());   // parse5, which treeOf needs, as the worker imports it

// The trees below are made in a worker whose thread an email holds as long as it asks, in one step (heldTreeWorker.js),
// as parse5 7 held it a second or more on one tag with 30,000 attributes: what stops a tree is seen stopping one there.
const { htmlTreeOf, stopHtmlTrees } = treeWorker(path.join(__dirname, 'heldTreeWorker.js'));
const held = (ms) => `<!--hold ${ms}--><p>x</p>`;
const stuck = held(5000);   // longer than any deadline here
const elapsed = async (f) => { const t = performance.now(); const r = await f(); return [r, performance.now() - t]; };

test("an email's tree from the worker is its tree", async () => {
  const html = '<p>Hello <b>there</b></p><style>p{color:red}</style><div dir=auto>' + '<br>'.repeat(20000) + '</div>';
  for (const h of ['<p>Hello</p>', html]) assert.deepStrictEqual(await own.htmlTreeOf(h), treeOf(h));
  assert.strictEqual((await own.htmlTreeOf('<br>'.repeat(70000))).over, 'elements');
  assert.deepStrictEqual(await htmlTreeOf(held(10)), treeOf(held(10)), 'the held worker makes the same tree');
});

test('a tree still being made at its deadline is stopped, and the email shows as text; the next is made by a new worker', async () => {
  assert.strictEqual(DEADLINE_MS, 2000);
  const [t, ms] = await elapsed(() => htmlTreeOf(stuck, { deadline: 200 }));
  assert.deepStrictEqual(t, { tree: null, over: 'time' });
  assert.ok(ms < 1000, `stopped at its deadline: ${ms} ms`);
  assert.strictEqual((await htmlTreeOf('<p>x</p>')).over, null);
});

test("the host's thread goes on with its other work while the worker makes a tree", async () => {
  let ticks = 0;
  const timer = setInterval(() => ticks++, 10);
  const [t, ms] = await elapsed(() => htmlTreeOf(held(1000), { deadline: 5000 }));   // a second's work, in one step
  clearInterval(timer);
  assert.strictEqual(t.over, null, 'made');
  assert.ok(ms > 300, `made in ${ms} ms`);
  assert.ok(ticks >= ms / 10 / 3, `the host's timers ran ${ticks} times in ${ms} ms`);
});

test('trees asked for at once are made one after another, each by its deadline from when it was asked: one cut short by those before it is late', async () => {
  const asked = [htmlTreeOf('<p>x</p>'), htmlTreeOf(stuck, { deadline: 200 }), htmlTreeOf('<br>'.repeat(70000))];
  assert.deepStrictEqual((await Promise.all(asked)).map((t) => t.over), [null, 'late', 'elements']);
});

// The host's process's time on the CPU over the next ms, its threads' together: a worker still making a tree takes it.
const busyOver = async (ms) => {
  const from = process.cpuUsage();
  await new Promise((r) => setTimeout(r, ms));
  const { user, system } = process.cpuUsage(from);
  return (user + system) / 1000;
};

test('a worker stopped at a deadline stops working', async () => {
  assert.strictEqual((await htmlTreeOf(stuck, { deadline: 200 })).over, 'time');
  const ms = await busyOver(500);
  assert.ok(ms < 250, `busy ${ms} ms of 500 after the deadline`);
});

test("a tree's wait counts to its deadline: one asked for while another is made has what's left, and one whose wait took all of it isn't made", async () => {
  // a thread opened, or a tab read, while another's tree was being made waited for it (the seventh review: 4 s, 6 s)
  const [t, ms] = await elapsed(() => Promise.all([htmlTreeOf(stuck, { deadline: 300 }), htmlTreeOf('<p>x</p>', { deadline: 200 }),
    htmlTreeOf(stuck, { deadline: 600 })]));
  // the first had all of its 300 ms, and is too long; the second's wait took its 200 ms; the third had 300 ms of its 600
  assert.deepStrictEqual(t, [{ tree: null, over: 'time' }, { tree: null, over: 'late' }, { tree: null, over: 'late' }]);
  assert.ok(ms < 1000, `all ended by the last one's deadline: ${ms} ms`);
  assert.strictEqual((await htmlTreeOf('<p>x</p>')).over, null);
});

test("a tree whose read went stale is stopped: one being made at once, its worker with it; one asked for isn't made", async () => {
  const making = new AbortController(), waiting = new AbortController(), before = new AbortController();
  before.abort();
  const asked = [htmlTreeOf(stuck, { signal: making.signal }), htmlTreeOf(stuck, { signal: waiting.signal }),
    htmlTreeOf('<p>x</p>', { signal: before.signal }), htmlTreeOf('<p>x</p>')];
  await new Promise((r) => setImmediate(r));   // the first has been asked of the worker
  waiting.abort();
  making.abort();
  const [t, ms] = await elapsed(() => Promise.all(asked));
  assert.deepStrictEqual(t.map((x) => x.over), ['stale', 'stale', 'stale', null]);
  assert.ok(ms < 500, `ended at once, and the last one made: ${ms} ms`);
  const busy = await busyOver(500);
  assert.ok(busy < 250, `busy ${busy} ms of 500 after the stop`);
  // a read gone stale once its tree is made stops no other read's
  const done = new AbortController();
  assert.strictEqual((await htmlTreeOf('<p>x</p>', { signal: done.signal })).over, null);
  const next = htmlTreeOf(stuck, { deadline: 300 });
  await new Promise((r) => setImmediate(r));
  done.abort();
  assert.strictEqual((await next).over, 'time');
});

test('Email stopping ends the tree being made and those asked for before it, starting no worker; those after are made', async () => {
  const asked = [htmlTreeOf(stuck), htmlTreeOf(stuck), htmlTreeOf('<p>x</p>')];
  await new Promise((r) => setImmediate(r));   // the first has been asked of the worker
  stopHtmlTrees();
  const [t, ms] = await elapsed(() => Promise.all(asked));
  assert.deepStrictEqual(t.map((x) => x.over), ['failed', 'failed', 'failed']);
  assert.ok(ms < 250, `ended at once: ${ms} ms`);
  const busy = await busyOver(500);
  assert.ok(busy < 250, `busy ${busy} ms of 500 after the stop`);
  assert.strictEqual((await htmlTreeOf('<p>x</p>')).over, null, 'one asked for after the stop is made');
  stopHtmlTrees();
  stopHtmlTrees();   // with none being made, a stop ends nothing
  assert.strictEqual((await htmlTreeOf('<p>x</p>')).over, null);
});

test("Email's own worker stops as the held one does: a tree asked of it before the stop isn't made; one after is", async () => {
  const asked = own.htmlTreeOf('<p>x</p>');
  own.stopHtmlTrees();
  assert.strictEqual((await asked).over, 'failed');
  assert.strictEqual((await own.htmlTreeOf('<p>x</p>')).over, null);
});

test("the worker doesn't keep the host running once its trees are made", () => {
  const worker = JSON.stringify(path.join(__dirname, '..', 'src', 'htmlTreeWorker'));
  const r = spawnSync(process.execPath, ['-e', `require(${worker}).htmlTreeOf('<p>x</p>').then((t) => console.log(t.over, t.tree.kids[0][0]))`],
    { encoding: 'utf8', timeout: 10000 });
  assert.deepStrictEqual([r.status, r.stdout.trim()], [0, 'null p']);
});

test("on a Node that can't require an ES module, the host still reads htmlTree's names and the worker still makes a tree", () => {
  // parse5 8 is an ES module only, and Node first requires one at 20.19 and 22.12: VS Code 1.94, the oldest Agentic
  // Works runs in, has Node 20.16. The host's thread reads htmlTree for its names (pictures.js), and the worker started
  // from it runs the same Node. A tree asked of htmlTree before parse5 is imported has failed: none is made without it.
  const src = (f) => JSON.stringify(path.join(__dirname, '..', 'src', f));
  const script = `const { GONE, treeOf } = require(${src('htmlTree')});
    const before = treeOf('<p>x</p>').over;
    require(${src('htmlTreeWorker')}).htmlTreeOf('<p>x</p>').then((t) => console.log(GONE, before, t.over, t.tree && t.tree.kids[0][0]))`;
  const r = spawnSync(process.execPath, ['--no-experimental-require-module', '-e', script], { encoding: 'utf8', timeout: 10000 });
  assert.deepStrictEqual([r.status, r.stdout.trim()], [0, '- failed null p'], r.stderr);
});
