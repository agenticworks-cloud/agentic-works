'use strict';
// A repo's tab and a workspace's tab after VS Code's Restart Extensions, which an update asks for (note 520, "After
// the extensions restart"): the window and its tabs stay, and nobody hears their pages any more. Each comes back by
// itself, on what it showed, in a new tab that takes its place. Here in an editor that tells an extension of its tabs
// as VS Code does (read in 1.148, and seen there), on a clock that goes on only as the tests say.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { mock } = require('node:test');
const { fakeVscode, installVscode, makeMemento, EventEmitter, Uri } = require('./stubs');

const vs = fakeVscode();
installVscode(vs);
const rec = vs._rec;
const { createRepoPanels } = require('../src/repoPanel.js');
const { createPermissionsPanels } = require('../src/permissionsPanel.js');
const { createSwitches } = require('../src/switches.js');
const { createLocalRepos } = require('../src/localRepos.js');
const { createBranchStore } = require('../src/branchStore.js');
const { createPageFiles } = require('../src/pageFiles.js');

process.exitCode = 1;   // cleared at the end: a promise never kept would end the process quietly, as if all had passed

const WAIT = 1000;   // how long a tab in front may be without a page before it counts as left

/** What is under way that waits for no timer is done. */
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
const after = async (ms) => { mock.timers.tick(ms); await settle(); };

/**
 * VS Code's editor, as an extension hears of its tabs: two columns, the first the one he works in. A panel made is a
 * tab only once VS Code has told of it (told), and says till then that it is the active one, wherever it opens. A tab
 * without a page here waits for it since the window was loaded again, to be given it as it is shown, or was left as
 * the extensions restarted, with a page nobody hears: that one is never given to them again.
 */
function editorOf(kind) {
  const onTabs = new EventEmitter(), onGroups = new EventEmitter(), news = [], had = { ...vs.window };
  let groups = [1, 2].map((viewColumn) => ({ viewColumn, isActive: viewColumn === 1, tabs: [] }));
  const all = () => groups.flatMap((g) => g.tabs);
  const say = (what, tab) => onTabs.fire({ opened: [], closed: [], changed: [], [what]: [tab] });
  const groupOf = (tab) => groups.find((g) => g.tabs.includes(tab));
  function front(tab) {
    for (const t of groupOf(tab).tabs) t.isActive = t === tab;
    say('changed', tab);
    states();
  }
  /** The panels hear whether they are on screen, and which is the active one. */
  function states() {
    for (const g of groups) {
      for (const { panel, isActive } of g.tabs) {
        const active = isActive && g.isActive;
        if (!panel || (panel.visible === isActive && panel.active === active)) continue;
        panel.visible = isActive;
        panel._setActive(active);
      }
    }
  }
  function remove(tab) {
    const { tabs } = groupOf(tab), at = tabs.indexOf(tab);
    tabs.splice(at, 1);
    if (tab.isActive && tabs.length) front(tabs[Math.min(at, tabs.length - 1)]);
    say('closed', tab);
  }
  function add(column, tab) {   // right of the one in front, as VS Code opens a tab
    const g = groups[column - 1];
    g.tabs.splice(g.tabs.findIndex((t) => t.isActive) + 1, 0, tab);
    say('opened', tab);
    front(tab);
  }
  const named = (label) => all().find((t) => t.label === label);
  const ed = {
    keepsAll: false,   // VS Code closes no tab for an extension
    jumped: false,     // the cursor went with a tab closed
    heard: () => onTabs.listeners.length + onGroups.listeners.length,
    /** What VS Code has yet to do and tell of is done and told, or the first `n` of it. */
    async told(n = Infinity) {
      for (; n > 0 && news.length; n--) news.shift()();
      for (const t of all()) if (t.panel && t.label !== t.panel.title) { t.label = t.panel.title; say('changed', t); }
      await settle();
    },
    /** Each column's tabs: the one in front with a star, and those with no page here with why. */
    list: () => groups.map((g) => g.tabs.map((t) => t.label + (t.panel || !t.input.viewType ? '' : t.waits ? ' waits' : ' left') + (t.isActive ? '*' : ''))),
    file(column, label = 'notes.txt') { add(column, { label, input: {}, isActive: false }); },
    worksIn(column) { for (const g of groups) g.isActive = g.viewColumn === column; states(); },
    /** He turns to the tab, or closes it by its cross. */
    async turnsTo(label) { front(named(label)); await settle(); },
    async closes(label) { const tab = named(label); remove(tab); if (tab.panel) tab.panel.dispose(); await ed.told(); },
    /** VS Code gives a tab that waits its page: what it does as the tab is shown. */
    async gives(label) {
      const tab = named(label), panel = vs._makePanel(kind.viewType, label), { waits } = tab;
      Object.assign(tab, { panel, waits: null });
      panel.onDidDispose(() => news.push(() => { if (groupOf(tab)) remove(tab); }));
      panel.visible = tab.isActive; panel.active = tab.isActive && groupOf(tab).isActive;
      await rec.serializers[kind.viewType].deserializeWebviewPanel(panel, waits);
      await ed.told();
      return panel;
    },
    /** The extensions stop, and the window stays, or is loaded again. What they asked of VS Code before is done. */
    async stops(reload = false) {
      await ed.told();
      for (const t of all()) if (t.panel) Object.assign(t, { waits: reload ? kind.saved(t.panel) : null, panel: null });
    },
    /** VS Code tells of every tab anew, as it does when a column comes or goes: each is another object from then on. */
    async retold() {
      groups = groups.map((g) => ({ ...g, tabs: g.tabs.map((t) => ({ ...t })) }));
      onGroups.fire({ opened: [], closed: [], changed: groups });
      await settle();
    },
    /** VS Code has yet to tell of its tabs, as it may as the extensions start; what this gives tells of them. */
    untold() {
      const were = groups;
      groups = groups.map((g) => ({ ...g, tabs: [] }));
      return async () => { groups = were; await ed.retold(); };
    },
    end() { Object.assign(vs.window, had); },
  };
  vs.window.createWebviewPanel = (viewType, title, where, o) => {
    const panel = had.createWebviewPanel(viewType, title, where, o);
    const { viewColumn, preserveFocus } = typeof where === 'object' ? where : { viewColumn: where };
    const tab = { label: title, input: { viewType: 'mainThreadWebview-' + viewType }, isActive: false, panel };
    const its = () => all().find((t) => t.panel === panel);
    news.push(() => {
      if (!preserveFocus) for (const g of groups) g.isActive = g.viewColumn === viewColumn;
      add(viewColumn, tab);
    });
    panel.onDidDispose(() => news.push(() => { if (its()) remove(its()); }));
    return panel;
  };
  vs.window.tabGroups = {
    get all() { return groups; }, onDidChangeTabs: onTabs.event, onDidChangeTabGroups: onGroups.event,
    close: async (tabs, keepsCursor) => {   // refused for a tab it doesn't know, as VS Code does
      const going = [].concat(tabs);
      if (ed.keepsAll || !going.every((t) => all().includes(t))) throw new Error('Tab close: Invalid tab not found!');
      if (!keepsCursor) ed.jumped = true;
      news.push(() => { for (const t of going) { remove(t); if (t.panel) t.panel.dispose(); } });
      return true;
    },
  };
  return ed;
}

// ---- the two kinds: acme/widgets' tab, on its PR #45, and that of the workspace ~/code
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'left-tabs-'));
const CODE = path.join(root, 'code'), TOOLS = path.join(root, 'tools');
function copyAt(name, branch) {
  const dir = path.join(CODE, name);
  fs.mkdirSync(path.join(dir, '.git'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.git', 'HEAD'), `ref: refs/heads/${branch}\n`);
  return dir;
}
const WIDGETS = copyAt('widgets', 'main'), WIDGETS2 = copyAt('widgets-2', 'token-cache');
const local = createLocalRepos({ memento: makeMemento() });
for (const dir of [WIDGETS, WIDGETS2]) local.remember('Acme/Widgets', { path: dir, login: 'lee' });
const SHA = '4e2f9a1b7d5e4f60718293a4b5d6e7f80a1b2d4e', AT = '2026-12-31T10:00:00Z';
const COMMIT = { sha: SHA, headline: 'Cache the token per account', login: 'lee', name: 'Lee', at: AT, url: 'u', rest: '', additions: 1, deletions: 0, files: [], filesMore: false };
const asked = [];   // whom GitHub is read as
const client = { getRepo: async () => ({ defaultBranch: 'main' }), hasBranch: async () => true, listBranches: async () => ['main'], listCommits: async () => [COMMIT], getCommit: async () => COMMIT, commitPulls: async () => [] };
const clientFor = (login) => { asked.push(login); return client; };
const PULL = { number: 45, title: 'Cache the token', author: 'lee', updatedAt: AT, url: 'u', state: { text: 'ready', dot: 'green' } };
const prs = {
  'kestrel.repoBases': () => ({ ok: true, bases: [{ name: 'main', count: 1 }], total: 1 }),
  'kestrel.repoPulls': () => ({ ok: true, total: 1, pulls: [PULL] }),
  'kestrel.pullPage': ({ number }) => ({ ok: true, page: { ...PULL, number, bodyHtml: '', timeline: [], line: PULL.state, chat: true } }),
};
const prsPart = (on) => { for (const [id, answer] of Object.entries(prs)) if (on) vs.commands.registerCommand(id, async (spec) => answer(spec)); else rec.commands.delete(id); };
let workspaces = [CODE, TOOLS];
const switches = createSwitches({
  listed: () => workspaces, copies: () => local.checkoutsOf('acme/widgets').map(({ path: p }) => ({ path: p, repo: 'acme/widgets' })),
  label: (p) => p.replace(root, '~'), home: root,
  run: async (id) => (id.startsWith('perch.permissions.') ? { rows: [{ id: 'push', label: 'push', value: true }] }
    : { value: true, machine: true, index: { state: 'ready' }, ignore: { exists: false } }),
});
const branches = createBranchStore({ file: path.join(root, 'branches.json') });
const pages = createPageFiles({ dir: path.join(root, 'copies', 'repos'), currentDir: root });
const draws = (panel) => panel.webview.posted.filter((m) => m.type === 'draw');
const repo = {
  viewType: 'gannet.repo', label: 'Widgets',
  start: (state, o) => createRepoPanels({ vscode: vs, extensionUri: Uri.file('/ext/repos'), workspaceState: state, local, clientFor, branches, switches, pages, ...o }),
  open: (part, o) => part.open({ repo: 'Acme/Widgets', account: 'lee', number: 45, ...o }),
  saved: (panel) => draws(panel).at(-1).saved,
};
const workspace = {
  viewType: 'gannet.permissions', label: '~/code',
  start: (state, o) => createPermissionsPanels({ vscode: vs, media: Uri.file('/ext/repos/media'), switches, openCopy: async () => undefined, ...o }),
  open: (part, o) => part.open({ path: CODE, ...o }),
  saved: () => ({ path: CODE }),
};

/** A window with the kind's tab open in its first column, if `opens`; `again` starts the part again in it. */
async function scene(kind, does, { opens = true, state = makeMemento() } = {}) {
  mock.timers.enable({ apis: ['setTimeout'] });
  const ed = editorOf(kind), { label } = kind;
  let part = kind.start(state), made = rec.panels.length;
  const s = {
    ed, state, get part() { return part; },
    newest: () => rec.panels.at(-1),
    /** How many tabs the part has made since the last time this was asked. */
    made() { const n = rec.panels.length - made; made = rec.panels.length; return n; },
    async open(o) { await kind.open(part, o); await ed.told(); return s.newest(); },
    async stop({ reload } = {}) { part.dispose(); await ed.stops(reload); },
    async again(o) { await s.stop(o); part = kind.start(state, o); s.made(); await settle(); },
    /** What a tab's page is sent as it loads, which shows that it is heard too. */
    async shows(panel) { const n = panel.webview.posted.length; await panel.webview._send({ type: 'ready' }); await settle(); return panel.webview.posted.slice(n); },
  };
  try {
    if (opens) s.was = await s.shows(await s.open());
    await does(s, label);
    part.dispose();
    await ed.told();
    s.made();
    await after(10 * WAIT);
    assert.deepStrictEqual([ed.heard(), s.made(), ed.jumped], [0, 0, false], 'a part that has stopped hears nothing and makes nothing');
  } finally { part.dispose(); ed.end(); mock.timers.reset(); }
}

(async () => {
  prsPart(true);
  for (const kind of [repo, workspace]) {
    // in front of its column: VS Code has a second to give it its page. Then a new tab takes its place, on what it
    // showed, and answers; the cursor stays where it is
    await scene(kind, async (s, label) => {
      await s.again();
      await after(WAIT - 1);
      assert.deepStrictEqual([s.made(), s.ed.list()], [0, [[`${label} left*`], []]]);
      await after(1);
      await s.ed.told();
      assert.deepStrictEqual([s.made(), s.ed.list()], [1, [[`${label}*`], []]]);
      assert.deepStrictEqual(s.newest().showOptions, { viewColumn: 1, preserveFocus: true });
      assert.deepStrictEqual(await s.shows(s.newest()), s.was);
      await after(10 * WAIT);
      assert.deepStrictEqual([s.made(), s.ed.list()], [0, [[`${label}*`], []]], 'once');
      // and after another restart too
      await s.again();
      await after(WAIT);
      await s.ed.told();
      assert.deepStrictEqual([s.made(), s.ed.list()], [1, [[`${label}*`], []]]);
      assert.deepStrictEqual(await s.shows(s.newest()), s.was);
    });

    // behind another tab: only once he turns to it, in its place. Turned away from within the second, it is no nearer
    await scene(kind, async (s, label) => {
      s.ed.file(1);
      await s.again();
      await after(10 * WAIT);
      for (const away of [WAIT - 1, 0, 0]) {
        await s.ed.turnsTo(label);
        await after(WAIT - 1);
        await s.ed.turnsTo('notes.txt');
        await after(away);
      }
      assert.deepStrictEqual([s.made(), s.ed.list()], [0, [[`${label} left`, 'notes.txt*'], []]]);
      await s.ed.turnsTo(label);
      await after(WAIT);
      await s.ed.told();
      assert.deepStrictEqual([s.made(), s.ed.list()], [1, [[`${label}*`, 'notes.txt'], []]]);
      assert.deepStrictEqual(await s.shows(s.newest()), s.was);
    });

    // in front of the other column: there, also as he opens it from its row meanwhile. By itself it leaves the cursor
    // in the column he works in
    for (const row of [false, true]) {
      await scene(kind, async (s, label) => {
        s.ed.file(2);
        s.ed.worksIn(2);
        const was = await s.shows(await s.open());
        s.ed.worksIn(1);
        await s.again();
        if (row) await s.open(); else { await after(WAIT); await s.ed.told(); }
        assert.deepStrictEqual([s.made(), s.ed.list()], [1, [[], ['notes.txt', `${label}*`]]]);
        assert.deepStrictEqual([s.newest().visible, s.newest().active, vs.window.tabGroups.all.map((g) => g.isActive)], [true, row, [!row, row]]);
        assert.deepStrictEqual(await s.shows(s.newest()), was);
      }, { opens: false });
    }

    // after the window is loaded again VS Code gives the tab its page itself, as it is shown. Even later than that
    // second: then the new tab stays, and that one goes
    for (const late of [false, true]) {
      await scene(kind, async (s, label) => {
        await s.again({ reload: true });
        assert.deepStrictEqual(s.ed.list(), [[`${label} waits*`], []]);
        await after(late ? WAIT : WAIT - 1);
        const given = await s.ed.gives(label);
        await after(10 * WAIT);
        assert.deepStrictEqual([s.made(), given.disposed, s.ed.list()], [late ? 1 : 0, late, [[`${label}*`], []]]);
        assert.deepStrictEqual(await s.shows(late ? s.newest() : given), s.was);
      });
    }

    // opened by him from its row meanwhile, in that second or while it is behind: one tab, in the place of the one left
    for (const behind of [false, true]) {
      await scene(kind, async (s, label) => {
        if (behind) s.ed.file(1);
        await s.again();
        await after(WAIT - 1);
        await s.open();
        assert.deepStrictEqual(s.ed.list(), [behind ? ['notes.txt', `${label}*`] : [`${label}*`], []]);
        await after(10 * WAIT);
        assert.strictEqual(s.made(), 1);
      });
    }

    // closed by him in that second: none comes, and nothing of it is kept
    await scene(kind, async (s, label) => {
      await s.again();
      await after(WAIT - 1);
      await s.ed.closes(label);
      await after(10 * WAIT);
      assert.deepStrictEqual([s.made(), s.ed.list(), s.state._dump()], [0, [[], []], {}]);
    });

    // VS Code may tell of the tabs only after the part's start, in a word on their columns alone, and of all of them
    // anew
    await scene(kind, async (s, label) => {
      await s.stop();
      const tells = s.ed.untold();
      await s.again();
      await after(10 * WAIT);
      assert.strictEqual(s.made(), 0);
      await tells();
      await after(WAIT - 1);
      await s.ed.retold();
      await after(1);
      await s.ed.told();
      assert.deepStrictEqual([s.made(), s.ed.list()], [1, [[`${label}*`], []]]);
    });

    // VS Code won't close it: it stays beside the new one, and there is no third
    await scene(kind, async (s, label) => {
      s.ed.keepsAll = true;
      await s.again();
      await after(WAIT);
      await s.ed.told();
      await s.ed.turnsTo(label);   // the one left: the first of that name
      await after(10 * WAIT);
      assert.deepStrictEqual([s.made(), s.ed.list()], [1, [[`${label} left*`, label], []]]);
    });

    // the extensions restarted again on the way: as the new tab is made, or once VS Code has told of it; one tab after
    for (const n of [0, 1]) {
      await scene(kind, async (s, label) => {
        await s.again();
        await after(WAIT);
        await s.ed.told(n);
        await s.again();
        await after(WAIT);
        await s.ed.told();
        assert.deepStrictEqual(s.ed.list(), [[`${label}*`], []], `after ${n}`);
        assert.deepStrictEqual(await s.shows(s.newest()), s.was);
      });
    }

    // VS Code tells of its tabs once more in that second, and the part stops before it is over: none comes (scene)
    await scene(kind, async (s) => {
      await s.again();
      await after(WAIT - 1);
      await s.ed.retold();
    });

    // the window about to be loaded again (addedFolder.js): none is brought back meanwhile
    await scene(kind, async (s, label) => {
      await s.again({ reloading: true });
      await after(10 * WAIT);
      assert.deepStrictEqual([s.made(), s.ed.list()], [0, [[`${label} left*`], []]]);
    });

    // another extension's tab of that name isn't ours, nor one of ours whose name says nothing here
    await scene(kind, async (s) => {
      for (const [label, viewType] of [[kind.label, 'another.view'], ['elsewhere', kind.viewType], ['lee/Widgets', kind.viewType]]) {
        s.ed.file(2, label);
        vs.window.tabGroups.all[1].tabs.at(-1).input = { viewType: 'mainThreadWebview-' + viewType };
        await s.again();
        await after(10 * WAIT);
      }
      assert.strictEqual(s.made(), 0);
    }, { opens: false });
  }

  // ---- a repo's tab
  // on whatever it showed, for the copy whose switches or search that was, read with its account. What the page saves
  // for after a reload says the same, in the words that the page of an earlier version saved
  for (const [want, saved, ...messages] of [
    [{ kind: 'list' }, {}, { type: 'list' }],
    [{ kind: 'pull', number: 48 }, { number: 48 }, { type: 'pull', number: 48 }],
    [{ kind: 'commits' }, { view: 'commits' }, { type: 'commits' }],
    [{ kind: 'commit', sha: SHA }, { sha: SHA }, { type: 'commit', sha: SHA }],
    [{ kind: 'permissions' }, { view: 'permissions', copy: WIDGETS2 }, { type: 'permissions' }, { type: 'copy', path: WIDGETS2 }],
    [{ kind: 'search' }, { view: 'search', copy: WIDGETS2 }, { type: 'copy', path: WIDGETS2 }, { type: 'search' }],
  ]) {
    await scene(repo, async (s) => {
      const panel = s.newest();
      for (const m of messages) { await panel.webview._send(m); await settle(); }
      const was = draws(panel).at(-1);
      assert.deepStrictEqual([was.view.want, was.view.body.kind, was.saved], [want, want.kind, { repo: 'Acme/Widgets', ...saved }]);
      assert.deepStrictEqual(s.state.get('gannet.repoPages.v1'), { 'acme/widgets': was.saved });
      await s.again();
      asked.length = 0;
      await after(WAIT);
      await s.ed.told();
      assert.deepStrictEqual(draws(s.newest()).at(-1), was);
      assert.ok(asked.every((login) => login === 'lee'), want.kind);
    });
  }

  // its copies gone while it is on their switches: it comes back for the repo's first copy, when there is one by then
  await scene(repo, async (s) => {
    const { checkoutsOf } = local, panel = s.newest();
    await panel.webview._send({ type: 'permissions' }); await settle();
    local.checkoutsOf = () => [];
    try { assert.deepStrictEqual((await s.shows(panel)).at(-1).saved, { repo: 'Acme/Widgets', view: 'permissions' }); } finally { local.checkoutsOf = checkoutsOf; }
    await s.again();
    await after(WAIT);
    assert.deepStrictEqual([draws(s.newest()).at(-1).view.body.kind, draws(s.newest()).at(-1).view.header.copy], ['permissions', WIDGETS]);
  });

  // opened by a copy's path for a repo with no account kept (note 710, "Opened by a path"), it comes back without one
  // too
  await scene(repo, async (s) => {
    assert.strictEqual(await s.part.openCopy({ path: WIDGETS2, repo: 'Acme/Widgets' }), 'shown');
    await s.ed.told();
    const was = draws(s.newest()).at(-1);
    assert.deepStrictEqual([was.view.want, was.view.header.copy, s.state.get('gannet.repoTabs.v1')], [{ kind: 'permissions' }, WIDGETS2, undefined]);
    await s.again();
    await after(WAIT);
    await s.ed.told();
    assert.deepStrictEqual([draws(s.newest()).at(-1), s.ed.list()], [was, [['Widgets*'], []]]);
    await s.again();
    await s.ed.closes('Widgets');
    assert.deepStrictEqual(s.state._dump(), {}, 'closed before it is back, it is forgotten');
  }, { opens: false });

  // opened so beside another repo's tab of that name: both are named by their owners, before anything is kept of it
  await scene(repo, async (s) => {
    await s.part.openCopy({ path: WIDGETS2, repo: 'lee/Widgets' });
    await s.ed.told();
    assert.deepStrictEqual(s.ed.list(), [['Acme/Widgets', 'lee/Widgets*'], []]);
  });

  // two repos of one name, a fork and its own: each as itself, in its own column, by the owner in its tab's name
  await scene(repo, async (s) => {
    s.ed.file(2);
    s.ed.worksIn(2);
    await s.open({ repo: 'lee/Widgets', account: 'mina', number: 48 });
    assert.deepStrictEqual(s.ed.list(), [['Acme/Widgets*'], ['notes.txt', 'lee/Widgets*']]);
    await s.again();
    await after(WAIT);
    await s.ed.told();
    assert.deepStrictEqual([s.made(), s.ed.list()], [2, [['Acme/Widgets*'], ['notes.txt', 'lee/Widgets*']]]);
    assert.deepStrictEqual(rec.panels.slice(-2).map((p) => [draws(p).at(-1).view.header.repo, draws(p).at(-1).view.want.number]), [['Acme/Widgets', 45], ['lee/Widgets', 48]]);
    await s.again();   // and the part stops before their second is over: neither comes
    await after(WAIT - 1);
  });

  // each on its own second: the one in the first column turned to while the other's goes on
  await scene(repo, async (s) => {
    s.ed.file(1);
    s.ed.file(2);
    s.ed.worksIn(2);
    await s.open({ repo: 'lee/Widgets', account: 'mina', number: 48 });
    await s.again();
    await after(WAIT / 2);
    await s.ed.turnsTo('Acme/Widgets');
    for (const first of ['Acme/Widgets left*', 'Acme/Widgets*']) {
      await after(WAIT / 2);
      await s.ed.told();
      assert.deepStrictEqual([s.made(), s.ed.list()], [1, [[first, 'notes.txt'], ['notes.txt', 'lee/Widgets*']]]);
    }
  });

  // a tab of its name in the other column that nothing is known of, as an earlier version left the fork's: it stays
  await scene(repo, async (s) => {
    s.ed.file(2, 'Widgets');
    vs.window.tabGroups.all[1].tabs[0].input = { viewType: 'mainThreadWebview-gannet.repo' };
    await s.again();
    await after(WAIT);
    await s.ed.told();
    assert.deepStrictEqual([s.made(), s.ed.list()], [1, [['Widgets*'], ['Widgets left*']]]);
  });

  // the other one of that name opened while it is behind, its own tab still named without the owner: it comes back all
  // the same, also once both are left. Opened from its row, it takes that one's place; closed, it alone is forgotten
  for (const how of ['turned to', 'turned to, both left', 'opened', 'closed']) {
    await scene(repo, async (s) => {
      s.ed.file(1);
      await s.again();
      await s.open({ repo: 'lee/Widgets', account: 'mina', number: 48 });
      const accounts = () => s.state.get('gannet.repoTabs.v1');
      if (how === 'closed') {
        await s.ed.closes('Widgets');
        assert.deepStrictEqual([s.ed.list()[0].sort(), accounts()], [['Widgets*', 'notes.txt'], { 'lee/widgets': 'mina' }]);
        return;
      }
      const both = how.endsWith('left');
      if (both) await s.again();
      if (how === 'opened') await s.open(); else { await s.ed.turnsTo('Widgets'); await after(WAIT); await s.ed.told(); }
      assert.deepStrictEqual(s.ed.list()[0].sort(), ['Acme/Widgets*', both ? 'lee/Widgets left' : 'lee/Widgets', 'notes.txt'], how);
      const { header, want } = draws(s.newest()).at(-1).view;
      assert.deepStrictEqual([header.repo, want.number, accounts()], ['Acme/Widgets', 45, { 'acme/widgets': 'lee', 'lee/widgets': 'mina' }]);
    });
  }

  // one left by an earlier version, which kept its account alone: on its PRs, or Commits with the PRs part off, the
  // repo spelled as its tab is. So is one whose word can't be read
  for (const [off, label, name] of [[false, 'Widgets', 'acme/Widgets'], [true, 'Widgets', 'acme/Widgets'], [false, 'Acme/Widgets', 'Acme/Widgets']]) {
    for (const kept of [undefined, 'x', ['x'], { 'acme/widgets': { repo: 'acme/widgets', number: -1 } }]) {
      const state = makeMemento({ 'gannet.repoTabs.v1': { 'acme/widgets': 'lee' }, ...(kept ? { 'gannet.repoPages.v1': kept } : {}) });
      vs._config['agenticWorks.pullRequests.enabled'] = !off;
      try {
        await scene(repo, async (s) => {
          s.ed.file(1, label);
          vs.window.tabGroups.all[0].tabs[0].input = { viewType: 'mainThreadWebview-gannet.repo' };
          await s.again();
          await after(WAIT);
          await s.ed.told();
          const { header, want, body } = draws(s.newest()).at(-1).view;
          assert.deepStrictEqual([s.made(), header.repo, want.kind, body.login], [1, name, off ? 'commits' : 'list', 'lee'], JSON.stringify(kept));
          assert.deepStrictEqual(s.state.get('gannet.repoPages.v1'), { 'acme/widgets': { repo: name, ...(off ? { view: 'commits' } : {}) } }, 'and nothing else is kept');
        }, { opens: false, state });
      } finally { delete vs._config['agenticWorks.pullRequests.enabled']; }
    }
  }

  // the page a chat is told of (note 521, "What the chat is told"): that of the tab in the column he works in, and no
  // other's, with no time line for one that only came back in the other column
  for (const column of [1, 2]) {
    await scene(repo, async (s) => {
      s.ed.worksIn(column);
      await s.open();
      s.ed.worksIn(1);
      await s.again();
      fs.rmSync(path.join(root, 'current-pr.md'), { force: true });
      await after(WAIT);
      await s.ed.told();
      const mine = column === 1;
      assert.deepStrictEqual([(s.part.activePageFile() || {}).label, fs.existsSync(path.join(root, 'current-pr.md'))], [mine ? 'PR' : undefined, mine], `column ${column}`);
    }, { opens: false });
  }

  // the PRs part, which may start after this one, is waited for, as after a reload
  await scene(repo, async (s) => {
    await s.again();
    prsPart(false);
    await after(WAIT);
    assert.strictEqual(draws(s.newest()).at(-1).view.body.kind, 'reading');
    prsPart(true);
    await after(WAIT);
    assert.deepStrictEqual(draws(s.newest()).at(-1).view.body.kind, 'pull');
  });

  // closed by him, or with the part switched off, nothing of it is kept
  for (const close of [(s) => s.newest().dispose(), (s) => { s.part.switchOff(); s.part.dispose(); }]) {
    await scene(repo, async (s) => {
      assert.deepStrictEqual(Object.keys(s.state._dump()).length, 2);
      close(s);
      await s.ed.told();
      assert.deepStrictEqual(s.state._dump(), {});
    });
  }

  // ---- a workspace's tab: another one's, left behind it, stays until he turns to that
  await scene(workspace, async (s) => {
    await s.open({ path: TOOLS });
    await s.again();
    await after(WAIT);
    await s.ed.told();
    assert.deepStrictEqual([s.made(), s.ed.list()], [1, [['~/code left', '~/tools*'], []]]);
    await s.ed.turnsTo('~/code');
    await after(WAIT);
    await s.ed.told();
    assert.deepStrictEqual([s.made(), s.ed.list()], [1, [['~/code*', '~/tools'], []]]);
    assert.deepStrictEqual(await s.shows(s.newest()), s.was);
  });

  // two of one, as its gear made them before (the second, with the first left): one comes for the two
  await scene(workspace, async (s) => {
    s.ed.file(1, '~/code');
    vs.window.tabGroups.all[0].tabs[1].input = { viewType: 'mainThreadWebview-gannet.permissions' };
    await s.again();
    await after(WAIT);
    await s.ed.told();
    assert.deepStrictEqual([s.made(), s.ed.list()], [1, [['~/code*'], []]]);
  });

  // one no longer in the list stays as it is
  await scene(workspace, async (s) => {
    workspaces = [TOOLS];
    try {
      await s.again();
      await after(10 * WAIT);
      assert.deepStrictEqual([s.made(), s.ed.list()], [0, [['~/code left*'], []]]);
    } finally { workspaces = [CODE, TOOLS]; }
  });

  fs.rmSync(root, { recursive: true, force: true });
  process.exitCode = 0;
  console.log('LEFT TABS OK');
})().catch((e) => { console.error(e); process.exit(1); });
