'use strict';
// The side bar's view at a start (docs/notes/101, 2026-12-15): which of Agentic Works' side bar views showed last, and
// opening it again at a start, when VS Code opened the Explorer instead.
const assert = require('node:assert');
const { SideBarMemory, KEY, CONTAINERS, WAIT_MS, DRAG_MS } = require('../src/sideBar');

function memento(init = {}) {
  const m = new Map(Object.entries(init));
  return { get: (k) => m.get(k), update: async (k, v) => { m.set(k, v); }, map: m };
}
function timers() {
  const t = { list: [], set: (fn, ms) => { const h = { fn, ms, live: true }; t.list.push(h); return h; }, clear: (h) => { if (h) h.live = false; } };
  t.run = () => { const due = t.list.filter((h) => h.live); t.list = []; for (const h of due) { h.live = false; h.fn(); } };
  return t;
}
function make(o = {}) {
  const state = o.state || memento(o.init);
  const t = timers(); const ran = []; const logs = [];
  const mem = new SideBarMemory({ state, setTimer: t.set, clearTimer: t.clear, log: (l) => logs.push(l), key: o.key, containers: o.containers,
    run: async (id) => { ran.push(id); if (o.fail) throw new Error('no such command'); },
    isOn: o.isOn || (() => true), editorActive: o.editorActive || (() => false), keep: () => !!o.keep });
  return { mem, state, t, ran, logs };
}
const last = (s) => s.state.get(KEY);
const tick = () => new Promise((resolve) => setImmediate(resolve));

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('the five views, by their containers', () => {
  assert.deepStrictEqual(CONTAINERS, { 'perch.main': 'perch', 'pigeon.list': 'pigeon', 'jay.sidebar': 'jay', 'gannet.main': 'gannet', 'chirp.sidebar': 'chirp' });
});

test('a view shown is recorded at once; one replacing another leaves no none between', () => {
  const s = make();
  s.mem.shown('perch.main', true);
  assert.strictEqual(last(s), 'perch');
  s.mem.shown('perch.main', false);
  s.mem.shown('chirp.sidebar', true);
  s.t.run();
  assert.strictEqual(last(s), 'chirp');
  s.mem.shown('chirp.sidebar', true);   // told again: no change
  s.mem.shown('chirp.sidebar', false);   // hidden first, then the other shown, within the second
  s.mem.shown('pigeon.list', true);
  s.t.run();
  assert.strictEqual(last(s), 'pigeon');
});

test('none of the five visible for a second records none; a view shown within it cancels', () => {
  const s = make();
  s.mem.shown('jay.sidebar', true);
  s.mem.shown('jay.sidebar', false);
  assert.strictEqual(s.t.list.at(-1).ms, 1000);
  assert.strictEqual(last(s), 'jay', 'not before the second');
  s.t.run();
  assert.strictEqual(last(s), 'none', 'the side bar on another view, or closed');
  s.mem.shown('jay.sidebar', true);
  s.mem.shown('jay.sidebar', false);
  s.mem.shown('jay.sidebar', true);
  s.t.run();
  assert.strictEqual(last(s), 'jay');
});

test('another view than the five, and a bad call, change nothing', () => {
  const s = make({ init: { [KEY]: 'perch' } });
  s.mem.shown('kestrel.prs', true); s.mem.shown('kestrel.prs', false); s.mem.shown(undefined, true);
  s.t.run();
  assert.strictEqual(last(s), 'perch');
});

test('disposed (a window closing) during the wait: none is not written, and nothing after', () => {
  const s = make();
  s.mem.shown('perch.main', true);
  s.mem.shown('perch.main', false);
  s.mem.dispose();
  s.t.run();
  assert.strictEqual(last(s), 'perch');
  s.mem.shown('chirp.sidebar', true);
  assert.strictEqual(last(s), 'perch', 'disposed: no more records');
});

test('at a start: the last view, not shown within a second, is opened; the focus goes back to an active editor', async () => {
  const s = make({ init: { [KEY]: 'chirp' }, editorActive: () => true });
  const done = s.mem.restore();
  assert.strictEqual(s.t.list.at(-1).ms, 1000, 'a second for VS Code to show it itself');
  s.t.run(); await done;
  assert.deepStrictEqual(s.ran, ['workbench.view.extension.chirp', 'workbench.action.focusActiveEditorGroup']);
  const n = make({ init: { [KEY]: 'perch' } });
  const d2 = n.mem.restore(); n.t.run(); await d2;
  assert.deepStrictEqual(n.ran, ['workbench.view.extension.perch'], 'no editor active: the view keeps the focus');
});

test('at a start: nothing when the view showed by itself (a reload), and what is shown meanwhile stays the record', async () => {
  const s = make({ init: { [KEY]: 'pigeon' } });
  const done = s.mem.restore();
  s.mem.shown('pigeon.list', true);
  s.t.run(); await done;
  assert.deepStrictEqual(s.ran, []);
  const o = make({ init: { [KEY]: 'pigeon' } });
  const d2 = o.mem.restore();
  o.mem.shown('jay.sidebar', true);   // another of ours, shown before the second ends: he picked it
  o.t.run(); await d2;
  assert.deepStrictEqual([o.ran, last(o)], [[], 'jay']);
});

test('at a start: nothing for none, no record, a part off, an unknown id, a skip (the first start opened Perch), or after dispose', async () => {
  for (const [init, opts, why] of [
    [{ [KEY]: 'none' }, {}, 'none'], [{}, {}, 'no record'], [{ [KEY]: 'gannet' }, { isOn: (c) => c !== 'gannet' }, 'its part off'],
    [{ [KEY]: 'kestrel' }, {}, 'not one of the five'], [{ [KEY]: 'jay' }, { skip: true }, 'skip'], [{ [KEY]: 'jay' }, { dispose: true }, 'disposed'],
  ]) {
    const s = make({ init, ...opts });
    if (opts.dispose) s.mem.dispose();
    const done = s.mem.restore({ skip: !!opts.skip }); s.t.run(); await done;
    assert.deepStrictEqual(s.ran, [], why);
  }
});

test('at a start: a command that fails is logged, and nothing throws', async () => {
  const s = make({ init: { [KEY]: 'perch' }, fail: true });
  const done = s.mem.restore(); s.t.run(); await done;
  assert.ok(s.logs.some((l) => /could not reopen the side bar's view: .*no such command/.test(l)), s.logs.join('\n'));
});

// The notice in a folder VS Code doesn't trust (src/off.js; docs/notes/101, 2026-12-24) is remembered as the five views
// are, in a record of its own
test('another record, for other views: the five and their record are left alone', async () => {
  const own = { key: 'x.last', containers: { 'x.view': 'x' } };
  const s = make({ ...own, init: { [KEY]: 'jay' } });
  s.mem.shown('x.view', true);
  assert.deepStrictEqual([s.state.get('x.last'), last(s)], ['x', 'jay']);
  s.mem.shown('chirp.sidebar', true);
  assert.deepStrictEqual([s.state.get('x.last'), last(s)], ['x', 'jay'], 'not a view of this one');
  s.mem.shown('x.view', false);
  s.t.run();
  assert.deepStrictEqual([s.state.get('x.last'), last(s)], ['none', 'jay']);
  const r = make({ ...own, init: { 'x.last': 'x', [KEY]: 'jay' } });
  const done = r.mem.restore(); r.t.run(); await done;
  assert.deepStrictEqual(r.ran, ['workbench.view.extension.x']);
});

// The side bar dragged closed (docs/notes/101, 2026-12-20): a view that hides while its page says it is at VS Code's
// minimum width was dragged shut, not hidden with Ctrl+B; with agenticWorks.sideBar.keep on it is opened again
// VS Code 1.148 decides at each mouse move of a drag whether the side bar shows, so a reopen while the button is still
// down is hidden again by the next move (Sean, 2026-12-22: still hidden after a slow drag). So the reopen waits
// DRAG_MS, then closes the side bar first, which puts VS Code's record of it back in step with the screen.
// It opens with VS Code's "Focus into Primary Side Bar", which shows the side bar on its last view and never switches:
// a view hides at that width for a click on the activity bar too, and opening the old one by name undid the click
const REOPEN = ['workbench.action.closeSidebar', 'workbench.action.focusSideBar'];

test('dragged closed: opened again once the drag is over, closed first; the focus goes back to an active editor', async () => {
  const s = make({ keep: true, editorActive: () => true });
  s.mem.shown('gannet.main', true);
  s.mem.narrowed('gannet.main', true);
  s.mem.shown('gannet.main', false);
  await tick();
  assert.deepStrictEqual(s.ran, [], 'nothing while the drag may still be going on');
  const wait = s.t.list.find((h) => h.live && h.ms === DRAG_MS);
  assert.ok(wait, `a wait of DRAG_MS (${DRAG_MS} ms)`);
  assert.ok(DRAG_MS >= 400 && DRAG_MS <= 1000, 'long enough for a drag to end, short enough to feel at once');
  assert.ok(!s.t.list.some((h) => h.live && h.ms === WAIT_MS), 'no none waits behind a reopen');
  s.t.run(); await tick(); await tick();
  assert.deepStrictEqual(s.ran, [...REOPEN, 'workbench.action.focusActiveEditorGroup']);
  s.mem.shown('gannet.main', true);   // back: the record stays
  s.t.run();
  assert.strictEqual(last(s), 'gannet');
  const n = make({ keep: true });
  n.mem.shown('jay.sidebar', true); n.mem.narrowed('jay.sidebar', true); n.mem.shown('jay.sidebar', false);
  n.t.run(); await tick(); await tick();
  assert.deepStrictEqual(n.ran, REOPEN, 'no editor active: the view keeps the focus');
});

test('dragged closed: hidden again during the wait waits once more, from then; one reopen in all', async () => {
  const s = make({ keep: true });
  s.mem.shown('pigeon.list', true); s.mem.narrowed('pigeon.list', true); s.mem.shown('pigeon.list', false);
  const first = s.t.list.find((h) => h.live && h.ms === DRAG_MS);
  s.mem.shown('pigeon.list', true); s.mem.shown('pigeon.list', false);   // the drag showing it and hiding it again
  assert.strictEqual(first.live, false, 'the first wait is dropped');
  assert.strictEqual(s.t.list.filter((h) => h.live && h.ms === DRAG_MS).length, 1);
  s.t.run(); await tick(); await tick();
  assert.deepStrictEqual(s.ran, REOPEN);
});

test('dragged closed: shown again during the wait (dragged back out) or the window closing: no reopen', async () => {
  const s = make({ keep: true });
  s.mem.shown('chirp.sidebar', true); s.mem.narrowed('chirp.sidebar', true); s.mem.shown('chirp.sidebar', false);
  s.mem.shown('chirp.sidebar', true);
  s.t.run(); await tick();
  assert.deepStrictEqual(s.ran, []);
  assert.strictEqual(last(s), 'chirp');
  const d = make({ keep: true });
  d.mem.shown('chirp.sidebar', true); d.mem.narrowed('chirp.sidebar', true); d.mem.shown('chirp.sidebar', false);
  d.mem.dispose();
  d.t.run(); await tick();
  assert.deepStrictEqual(d.ran, []);
});

test('dragged closed: nothing with the setting off, a view never at the minimum, widened again, another view narrow, or one not ours', async () => {
  for (const [opts, before, why] of [
    [{ keep: false }, (m) => m.narrowed('perch.main', true), 'the setting off'],
    [{ keep: true }, () => {}, 'never at the minimum: Ctrl+B, or the activity bar'],
    [{ keep: true }, (m) => { m.narrowed('perch.main', true); m.narrowed('perch.main', false); }, 'widened again before it hid'],
    [{ keep: true }, (m) => m.narrowed('chirp.sidebar', true), 'another view at the minimum'],
    [{ keep: true }, (m) => m.narrowed('kestrel.prs', true), 'not one of the five'],
  ]) {
    const s = make(opts);
    s.mem.shown('perch.main', true); before(s.mem); s.mem.shown('perch.main', false);
    await tick();
    s.t.run(); await tick();
    assert.deepStrictEqual(s.ran, [], why);
    assert.strictEqual(last(s), 'none', `${why}: hidden for good, so none is recorded`);
  }
});

test('narrow, and another view picked on the activity bar: one of ours is left alone, and so is its record', async () => {
  // ours showing after the first hides (the usual order), and before it (no wait is started at all)
  const s = make({ keep: true, editorActive: () => true });
  s.mem.shown('gannet.main', true); s.mem.narrowed('gannet.main', true);
  s.mem.shown('gannet.main', false); s.mem.shown('pigeon.list', true);
  s.t.run(); await tick(); await tick();
  assert.deepStrictEqual([s.ran, last(s)], [[], 'pigeon']);
  const b = make({ keep: true });
  b.mem.shown('gannet.main', true); b.mem.narrowed('gannet.main', true);
  b.mem.shown('pigeon.list', true); b.mem.shown('gannet.main', false);
  assert.ok(!b.t.list.some((h) => h.live), 'no wait: another of ours shows');
  b.t.run(); await tick(); await tick();
  assert.deepStrictEqual([b.ran, last(b)], [[], 'pigeon']);
});

test('narrow, and a view not ours picked: the side bar comes back on that view, never the old one, and none is recorded', async () => {
  const s = make({ keep: true });
  s.mem.shown('jay.sidebar', true); s.mem.narrowed('jay.sidebar', true); s.mem.shown('jay.sidebar', false);
  s.t.run(); await tick(); await tick();
  assert.ok(!s.ran.some((c) => c.startsWith('workbench.view.extension.')), `no view opened by name: ${s.ran}`);
  assert.deepStrictEqual(s.ran, REOPEN);
  assert.strictEqual(last(s), 'jay', 'not yet: ours may be about to show');
  const wait = s.t.list.find((h) => h.live && h.ms === WAIT_MS);
  assert.ok(wait, 'none waits a second after the reopen');
  s.t.run();
  assert.strictEqual(last(s), 'none', 'none of ours showed: he is on a view not ours');
  const d = make({ keep: true });   // the drag: ours shows after the reopen, so the record stays
  d.mem.shown('jay.sidebar', true); d.mem.narrowed('jay.sidebar', true); d.mem.shown('jay.sidebar', false);
  d.t.run(); await tick(); await tick();
  d.mem.shown('jay.sidebar', true);
  assert.ok(!d.t.list.some((h) => h.live), 'the wait for none is dropped');
  d.t.run();
  assert.strictEqual(last(d), 'jay');
});

test('dragged closed: a command that fails is logged; disposed (a window closing), nothing runs', async () => {
  const s = make({ keep: true, fail: true });
  s.mem.shown('perch.main', true); s.mem.narrowed('perch.main', true); s.mem.shown('perch.main', false);
  s.t.run(); await tick(); await tick();
  assert.ok(s.logs.some((l) => /could not reopen the side bar's view: .*no such command/.test(l)), s.logs.join('\n'));
  const d = make({ keep: true });
  d.mem.shown('perch.main', true); d.mem.narrowed('perch.main', true); d.mem.dispose(); d.mem.shown('perch.main', false);
  await tick();
  assert.deepStrictEqual(d.ran, []);
});

(async () => {
  for (const [name, fn] of tests) {
    try { await fn(); } catch (err) { console.error(`sideBar.test.js FAILED: ${name}\n${err.stack}`); process.exit(1); }
  }
  console.log('sideBar.test.js passed');
})();
