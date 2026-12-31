'use strict';
// Where the keyboard is, by the pages' own word (src/keyboard.js, note 150): whether the window is in front, put right for
// the parts, and the keyboard for a tab that has just opened. VS Code is a stand-in whose word can be wrong, and each
// page runs its own lines in a window whose document has the keyboard or hasn't. The clock and the timers are the tests'.
const test = require('node:test'); const assert = require('node:assert');
const { createKeyboard } = require('../src/keyboard');
const { Webview, PAGE, openPage } = require('./webviewPage');

const ASK = 'workbench.action.focusActiveEditorGroup';

/** VS Code's EventEmitter. */
class Emitter {
  constructor() { this.fns = []; this.event = (fn, self, subs) => { const f = (x) => fn.call(self, x), sub = { dispose: () => { this.fns = this.fns.filter((g) => g !== f); } }; this.fns.push(f); if (subs) subs.push(sub); return sub; }; }
  fire(x) { for (const f of [...this.fns]) f(x); }
  dispose() { this.fns = []; }
}
/** A tab's panel, or a side bar's view; `page` is the page it shows. */
class Surface {
  constructor(more) {
    Object.assign(this, { active: true, visible: true, webview: new Webview(), changed: new Emitter(), closed: new Emitter() }, more);
    this.onDidDispose = this.closed.event;
  }
  /** Its part gives it a page, which loads with the keyboard or without it. */
  load(keyboard = false) {
    this.webview.html = PAGE;
    const page = this.page = { keyboard };
    Object.assign(page, openPage(this.webview, { second() {}, document: { hasFocus: () => page.keyboard } }));
    return this;
  }
  /** Its page gets the keyboard, or loses it. */
  keyboard(on) { this.page.keyboard = on; this.page.fire(on ? 'focus' : 'blur'); }
  shown(on) { this.visible = on; this.active = on; this.changed.fire({}); }
  close() { this.gone = true; this.closed.fire(); }
}

function setup(t, { version = '1.148.0', focused = true, active = false } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e6 });
  const changes = new Emitter(), s = { ran: [], logged: [], told: [], panels: [], views: {}, made: [], changes };
  let is = { focused, active };
  const called = (on) => { if (on !== s.vscode.window) throw new Error('not called as VS Code\'s'); };
  s.vscode = {
    version, EventEmitter: Emitter,
    commands: { executeCommand: async (id) => { s.ran.push(id); if (s.refuse) throw new Error('no such command'); } },
    window: {
      get state() { called(this); return is; },
      onDidChangeWindowState: changes.event,
      createWebviewPanel(...a) {
        called(this);
        if (a[0] === 'refused') throw new Error('no panel');
        s.made.push(a);
        const panel = new Surface({ viewType: a[0] });
        panel.onDidChangeViewState = panel.changed.event;
        s.panels.push(panel);
        return panel;
      },
      registerWebviewViewProvider(id, provider, options) { called(this); s.views[id] = { provider, options }; return { dispose() { delete s.views[id]; } }; },
    },
  };
  s.own = Object.getOwnPropertyDescriptors(s.vscode.window);
  s.keyboard = createKeyboard({ vscode: s.vscode, log: (e) => s.logged.push(e.message) });
  s.vscode.window.onDidChangeWindowState((x) => s.told.push(x));
  /** VS Code's own word on its window changes. */
  s.says = (more) => { is = { ...is, ...more }; changes.fire(is); };
  s.front = () => s.vscode.window.state.focused;
  s.sure = () => s.vscode.window.state.sure;
  /** What the parts were told since the last call: whether the window is in front, each time. */
  s.heard = () => s.told.splice(0).map((x) => x.focused);
  s.tick = (ms) => { for (let n = 0; n < ms; n++) t.mock.timers.tick(1); };   // by the ms: a tick moves the clock before it runs the timers
  s.open = (type = 'chirp.conversation', show = 1) => s.vscode.window.createWebviewPanel(type, 'A title', show, { enableScripts: true });
  s.behind = (...a) => s.open('chirp.conversation', { viewColumn: 1, preserveFocus: true }, ...a);   // takes no focus
  s.view = () => { const v = new Surface(); v.onDidChangeVisibility = v.changed.event; s.vscode.window.registerWebviewViewProvider('chirp.sidebar', { resolveWebviewView() {} }); s.views['chirp.sidebar'].provider.resolveWebviewView(v); return v; };
  return s;
}

// --- whether the window is in front

test('VS Code says "no focus" wrongly: a page that has the keyboard shows that he is there, and the parts hear of it', (t) => {
  const s = setup(t, { focused: false, active: true }), tab = s.behind().load();
  assert.strictEqual(s.front(), false);
  tab.keyboard(true);
  assert.deepStrictEqual(s.vscode.window.state, { focused: true, active: true, sure: true }, 'as soon as it is asked for, the rest as VS Code has it');
  s.tick(999); assert.deepStrictEqual(s.heard(), []);
  s.tick(1); assert.deepStrictEqual(s.told, [{ focused: true, active: true, sure: true }]);
  s.heard(); s.tick(5000);
  assert.deepStrictEqual(s.heard(), [], 'once');
  tab.keyboard(false);
  assert.strictEqual(s.front(), false);
  s.tick(1000); assert.deepStrictEqual(s.heard(), [false]);
});

test('the keyboard goes from one page to another: nothing to tell', (t) => {
  const s = setup(t, { focused: false }), one = s.behind().load(true), two = s.behind().load();
  s.tick(1000); assert.deepStrictEqual(s.heard(), [true]);
  one.keyboard(false); s.tick(300); two.keyboard(true);
  assert.strictEqual(s.front(), true);
  s.tick(5000); assert.deepStrictEqual(s.heard(), []);
  two.keyboard(false); s.tick(500); one.keyboard(true); s.tick(500); one.keyboard(false); s.tick(999);
  assert.deepStrictEqual(s.heard(), [], 'a second from the last of them');
  s.tick(1); assert.deepStrictEqual(s.heard(), [false]);
});

test('VS Code\'s own word, where it is right, goes on as it comes, and the page\'s adds nothing', (t) => {
  const s = setup(t), tab = s.behind().load(true);
  s.says({ focused: false }); assert.deepStrictEqual(s.heard(), [], 'the page still has it');
  tab.keyboard(false); s.tick(1000); assert.deepStrictEqual(s.heard(), [false]);
  tab.keyboard(true); s.says({ focused: true }); assert.deepStrictEqual(s.heard(), [true], 'at once');
  tab.keyboard(false); s.says({ focused: false }); assert.deepStrictEqual(s.heard(), [false], 'at once');
  s.says({ focused: true, active: true }); s.says({ active: false }); assert.deepStrictEqual(s.told, [{ focused: true, active: true, sure: true }, { focused: true, active: false, sure: true }]);
  s.heard(); s.tick(5000); assert.deepStrictEqual(s.heard(), []);
});

test('VS Code says "no focus" wrongly, and he types in a terminal: he is there for as long as it knows of that', (t) => {
  const s = setup(t, { focused: false });
  s.says({ active: true });
  assert.strictEqual(s.front(), true);
  s.tick(1000); assert.deepStrictEqual(s.told, [{ focused: true, active: true, sure: false }]); s.heard();
  s.tick(1); s.view().load(); s.behind().load();
  assert.strictEqual(s.front(), true, 'a page that comes without the keyboard tells nothing of him');
  s.says({ active: false });
  assert.strictEqual(s.front(), false);
  assert.deepStrictEqual(s.heard(), [false]);
});

test('only VS Code\'s own word and a page with the keyboard are sure signs of him: a click elsewhere stays on after he has left', (t) => {
  const s = setup(t, { focused: false }), tab = s.behind().load(), words = () => [s.front(), s.sure()];
  assert.deepStrictEqual(words(), [false, false]);
  s.says({ active: true }); assert.deepStrictEqual(words(), [true, false], 'he types in a terminal, or did a minute ago');
  tab.keyboard(true); assert.deepStrictEqual(words(), [true, true], 'he is in a page');
  tab.keyboard(false); assert.deepStrictEqual(words(), [true, false]);
  s.says({ focused: true, active: false }); assert.deepStrictEqual(words(), [true, true], 'by VS Code\'s own word');
  s.says({ focused: false }); assert.deepStrictEqual(words(), [false, false]);
});

test('what he typed before he left doesn\'t count, however late', (t) => {
  const s = setup(t);
  s.says({ active: true }); s.tick(200); s.says({ focused: false });   // Alt+Tab, in a terminal
  assert.strictEqual(s.front(), false);
  s.tick(20000); assert.strictEqual(s.front(), false);
  s.says({ focused: true }); s.says({ focused: false }); assert.strictEqual(s.front(), false, 'back for a moment, and away');
  // from a page, whose own word may come a moment after VS Code's
  s.says({ focused: true, active: false }); const tab = s.behind().load(true);
  s.says({ active: true }); s.tick(200); s.says({ focused: false }); s.tick(20); tab.keyboard(false);
  assert.strictEqual(s.front(), false);
  // in a terminal where its word was wrong, and right again just before he leaves
  s.says({ active: false }); s.says({ active: true }); assert.strictEqual(s.front(), true);
  s.tick(100); s.says({ focused: true }); s.tick(100); s.says({ focused: false });
  assert.strictEqual(s.front(), false);
});

test('from a page to a terminal by a click, while VS Code says "no focus": he is still there', (t) => {
  const s = setup(t, { focused: false }), tab = s.behind().load(true);
  s.tick(1000); s.heard();
  s.says({ active: true }); s.tick(40); tab.keyboard(false);
  assert.strictEqual(s.front(), true);
  s.tick(5000); assert.deepStrictEqual(s.heard(), []);
  // a click of long ago tells nothing of where he went
  tab.keyboard(true); tab.keyboard(false);
  assert.strictEqual(s.front(), false);
  // the click comes first, by a second at most
  for (const [ms, there] of [[1000, true], [1001, false]]) {
    s.says({ active: false }); tab.keyboard(true);
    s.says({ active: true }); s.tick(ms); tab.keyboard(false);
    assert.strictEqual(s.front(), there, `${ms}`);
  }
});

test('a page out of sight, closed or replaced has the keyboard no more', (t) => {
  const s = setup(t, { focused: false }), tab = s.behind().load(true), other = s.behind().load(true), bar = s.view().load(true);
  const left = [];
  bar.keyboard(false); other.keyboard(false); tab.changed.fire({});
  assert.strictEqual(s.front(), true, 'a tab that changes but is still to be seen has it');
  bar.keyboard(true); other.keyboard(true);
  tab.shown(false); left.push(s.front());
  other.close(); left.push(s.front());
  bar.shown(false); left.push(s.front());
  assert.deepStrictEqual(left, [true, true, false], 'each counted, a side bar\'s too');
  bar.shown(true); bar.keyboard(false); bar.keyboard(true); assert.strictEqual(s.front(), true);
  bar.load(false); assert.strictEqual(s.front(), false, 'its new page hasn\'t it');
  bar.keyboard(true); bar.close(); assert.strictEqual(s.front(), false);
});

test('a tab that VS Code brings back counts as any other', (t) => {
  const s = setup(t, { focused: false }), panel = new Surface();
  panel.onDidChangeViewState = panel.changed.event;
  s.keyboard.watch(panel); panel.load(true);
  assert.strictEqual(s.front(), true);
  s.tick(5000); panel.load(false); s.tick(5000);
  assert.deepStrictEqual([s.front(), s.ran, s.logged], [false, [], []], 'and is given no keyboard: he may be typing elsewhere');
});

test('the page asks its own document, once more a moment after its window\'s event, and says each thing once', (t) => {
  const s = setup(t, { focused: false }), tab = s.behind().load(), { page } = tab;
  const words = () => page.sent.filter((m) => m.type !== 'ready').map((m) => m.value);
  assert.deepStrictEqual(words(), [false]);
  page.fire('focus'); s.tick(249); page.keyboard = true; assert.deepStrictEqual(words(), [false], 'its document says no at first');
  s.tick(1); assert.deepStrictEqual(words(), [false, true]);
  page.fire('focus'); s.tick(250); assert.deepStrictEqual(words(), [false, true]);
  page.fire('focus'); page.fire('blur'); s.tick(250); assert.deepStrictEqual(words(), [false, true, false], 'gone: not asked again, whatever its document says');
  page.keyboard = false; page.fire('blur'); page.fire('focus'); s.tick(250);
  assert.deepStrictEqual(words(), [false, true, false], 'a window behind another program\'s');
});

// --- the keyboard for a tab that has just opened

test('a tab whose page is there without the keyboard: VS Code is asked for it, once', (t) => {
  for (const show of [1, -1, { viewColumn: 2 }, { viewColumn: 1, preserveFocus: false }]) {
    const s = setup(t), tab = s.open('pigeon.thread', show).load();
    s.tick(74); assert.deepStrictEqual(s.ran, []);
    s.tick(1); assert.deepStrictEqual(s.ran, [ASK], JSON.stringify(show));
    tab.load(); s.tick(1000); assert.deepStrictEqual(s.ran, [ASK]);
    t.mock.timers.reset();
  }
});

test('not asked: a page that has it, or gets it by itself, and none that has had it', (t) => {
  const s = setup(t);
  const at = s.open().load(true); s.tick(1000); at.keyboard(false); s.tick(1000);
  const late = s.open().load(); s.tick(60); late.keyboard(true); s.tick(1000); late.keyboard(false); s.tick(1000);
  assert.deepStrictEqual([s.ran, s.front()], [[], true], 'he has gone to a terminal, say');
});

test('not asked: a tab that opened behind what he does, one no longer in front, a closed one', (t) => {
  const s = setup(t);
  s.behind().load(); s.tick(1000);
  const left = s.open().load(); s.tick(50); left.shown(false); s.tick(1000);
  const beside = s.open().load(); s.tick(50); beside.active = false; s.tick(1000);
  const closed = s.open().load(); s.tick(50); closed.close(); s.tick(1000);
  assert.deepStrictEqual([s.ran, s.logged], [[], []]);
});

test('not asked: he is in another page by then, or the page came seconds later', (t) => {
  const s = setup(t), bar = s.view().load();
  s.open().load(); bar.keyboard(true); s.tick(1000); bar.keyboard(false);
  const slow = s.open(); s.tick(4925); slow.load(); s.tick(1000);
  assert.deepStrictEqual(s.ran, []);
  const slower = s.open(); s.tick(4924); slower.load(); s.tick(1000);
  assert.deepStrictEqual(s.ran, [ASK], 'within five seconds it is');
});

test('a page set twice as the tab opens: asked for the one that stays', (t) => {
  const s = setup(t), tab = s.open().load();
  s.tick(50); tab.load(); s.tick(74); assert.deepStrictEqual(s.ran, []);
  s.tick(1); assert.deepStrictEqual(s.ran, [ASK]);
});

test('from 1.150 on VS Code sees to it by itself, whatever it says of its window', (t) => {
  const ran = [['1.149.3', true], ['1.150.0', true], ['1.151.1-insider', true], ['2.0.0', true], ['1.150.0', false], ['1.151.1', false], ['1.96.4', false]].map(([version, focused]) => {
    const s = setup(t, { version, focused });
    s.open().load(); s.tick(1000);
    t.mock.timers.reset();
    return s.ran.length;
  });
  assert.deepStrictEqual(ran, [1, 0, 0, 0, 0, 0, 1]);
});

test('a chat\'s tab sees to its keyboard itself (note 221), but its word counts', (t) => {
  const s = setup(t, { focused: false });
  for (const type of ['perch.session', 'perch.shared']) {
    const tab = s.open(type).load(); s.tick(1000);
    tab.keyboard(true); assert.strictEqual(s.front(), true, type); tab.keyboard(false);
  }
  assert.deepStrictEqual(s.ran, []);
});

test('VS Code refuses: it is logged, and nothing else', async (t) => {
  const s = setup(t); s.refuse = true;
  s.open().load(); s.tick(75);
  await Promise.resolve(); await Promise.resolve();
  assert.deepStrictEqual(s.logged, ['no such command']);
});

// --- what the parts call

test('the parts\' calls reach VS Code as they are made, and what it answers comes back', (t) => {
  const s = setup(t), w = s.vscode.window, options = { enableScripts: true };
  const panel = w.createWebviewPanel('jay.ticket', 'ABC-1', { viewColumn: 2 }, options);
  assert.deepStrictEqual([panel === s.panels[0], s.made], [true, [['jay.ticket', 'ABC-1', { viewColumn: 2 }, options]]]);
  assert.throws(() => w.createWebviewPanel('refused'), /no panel/);
  const got = [], provider = { name: 'its own', resolveWebviewView(...a) { got.push([this.name, ...a]); return 'done'; } };
  const sub = w.registerWebviewViewProvider('jay.sidebar', provider, options), view = s.view();
  assert.strictEqual(s.views['jay.sidebar'].options, options);
  assert.strictEqual(s.views['jay.sidebar'].provider.resolveWebviewView(view, 'context', 'token'), 'done');
  assert.deepStrictEqual(got, [['its own', view, 'context', 'token']]);
  sub.dispose(); assert.strictEqual(s.views['jay.sidebar'], undefined);
  // one that can't be followed goes to its part all the same
  assert.strictEqual(s.views['chirp.sidebar'].provider.resolveWebviewView({}), undefined);
  s.keyboard.watch({});
  assert.strictEqual(s.logged.length, 2);
});

test('at the end everything of VS Code\'s is back as it was, and nothing more is told', (t) => {
  const s = setup(t, { focused: false });
  const tab = s.behind().load(); s.open().load();
  tab.keyboard(true);
  s.keyboard.dispose();
  assert.deepStrictEqual(Object.getOwnPropertyDescriptors(s.vscode.window), s.own);
  assert.deepStrictEqual(s.changes.fns, [], 'nothing of ours hears VS Code any more');
  assert.strictEqual(s.front(), false);
  s.tick(5000); tab.keyboard(false); s.says({ focused: true }); s.tick(5000);
  assert.deepStrictEqual([s.told, s.ran, s.logged], [[], [], []]);
});

test('nor is VS Code asked for the keyboard after the end, for a page that has just come without it', (t) => {
  const s = setup(t); s.open().load(); s.tick(74);
  s.keyboard.dispose(); s.tick(1000);
  assert.deepStrictEqual([s.ran, s.logged], [[], []]);
});

test('a window that gives no such word is left as it is', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e6 });
  const ran = [], logged = [], window = { createWebviewPanel: () => { const p = new Surface(); p.onDidChangeViewState = p.changed.event; return p; } };
  const keyboard = createKeyboard({ vscode: { version: '1.148.0', window, commands: { executeCommand: async (id) => { ran.push(id); } } }, log: (e) => logged.push(e.message) });
  assert.deepStrictEqual(Object.keys(window), ['createWebviewPanel']);
  window.createWebviewPanel('jay.ticket', '', 1).load(); t.mock.timers.tick(75);
  assert.deepStrictEqual([ran, logged], [[ASK], []]);
  keyboard.dispose();
  const frozen = Object.freeze({ createWebviewPanel() {} });
  createKeyboard({ vscode: { version: '1.148.0', window: frozen, commands: {} }, log: (e) => logged.push('frozen') }).dispose();
  assert.deepStrictEqual(logged, ['frozen'], 'nor one that can\'t be changed');
});

test('where VS Code\'s word can\'t be put right, the parts hear of its changes from VS Code, as before', (t) => {
  const changes = new Emitter(), logged = [], window = { onDidChangeWindowState: changes.event };
  Object.defineProperty(window, 'state', { get: () => ({ focused: false, active: false }) });
  createKeyboard({ vscode: { version: '1.148.0', window, EventEmitter: Emitter, commands: {} }, log: (e) => logged.push(e.message) });
  assert.strictEqual(window.onDidChangeWindowState, changes.event);
  assert.strictEqual(logged.length, 1);
});
