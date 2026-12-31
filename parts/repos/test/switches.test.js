'use strict';
// The switches' host side (note 710, "In the repo's tab"): what is asked of the Agents part for a workspace or a copy,
// and how its answer is shaped for a page.
const assert = require('assert');
const { createSwitches } = require('../src/switches.js');
const W = require('../src/workspaces.js');

const IDS = ['read', 'edit', 'delete', 'shell', 'commit', 'push', 'web', 'mcpRead', 'mcpChange', 'agents'];
const viewOf = (path, over = {}) => ({ path, title: 'Acme AI Gateway', all: true, rows: IDS.map((id) => ({ id, label: id, value: true })), ...over });
const copyView = (path, over = {}) => ({ path, title: 'Acme AI Gateway', all: true, workspace: '/git', rows: IDS.slice(0, 5).map((id) => ({ id, label: id, value: true, from: 'workspace', place: '/git' })), ...over });
const tildeOf = (x) => (x === '/home/lee' ? '~' : x.startsWith('/home/lee/') ? '~' + x.slice(9) : x);

(async () => {
  // ---- a workspace, a copy, and what each is asked
  {
    const runs = [];
    const run = async (id, arg) => { runs.push([id, arg]); return id.endsWith('Copy') ? copyView(arg.path || arg) : viewOf(arg.path || arg); };
    const copies = [{ path: '/git/widgets', repo: 'acme/widgets', login: 'mina' }];
    const sw = createSwitches({ run, listed: () => ['/git'], copies: () => copies, label: (x) => x, tilde: tildeOf, home: '/home/lee' });

    assert.deepStrictEqual(await sw.read('/git/widgets'), { type: 'view', path: '/git/widgets', label: '/git/widgets', home: false, kind: 'copy', view: { ...copyView('/git/widgets') } });
    assert.deepStrictEqual(runs.at(-1), ['perch.permissions.getCopy', '/git/widgets']);
    assert.deepStrictEqual((await sw.set('/git/widgets', 'push', false)).kind, 'copy');
    assert.deepStrictEqual(runs.at(-1), ['perch.permissions.setCopy', { path: '/git/widgets', row: 'push', value: false }]);
    assert.strictEqual((await sw.back('/git/widgets', 'push')).type, 'view');
    assert.deepStrictEqual(runs.at(-1), ['perch.permissions.setCopy', { path: '/git/widgets', row: 'push', value: null }]);
    const k = runs.length;
    assert.strictEqual(await sw.back('/git', 'push'), null);
    assert.strictEqual(runs.length, k, 'a workspace has nothing to go back to');
    const w = await sw.read('/git');
    assert.strictEqual(w.kind, 'workspace');
    assert.deepStrictEqual(runs.at(-1), ['perch.permissions.get', '/git']);
    assert.deepStrictEqual(w.view, viewOf('/git'), 'a workspace\'s view as it came');
    await sw.set('/git', 'push', true);
    assert.deepStrictEqual(runs.at(-1), ['perch.permissions.set', { path: '/git', row: 'push', value: true }]);
    copies.push({ path: '/git', repo: 'acme/git' });   // a copy that is also a listed workspace: the workspace's
    assert.strictEqual((await sw.read('/git')).kind, 'workspace');
    assert.strictEqual(runs.at(-1)[0], 'perch.permissions.get');
    await sw.set('/git', 'push', true);
    assert.strictEqual(runs.at(-1)[0], 'perch.permissions.set');

    assert.strictEqual(sw.copyOf('/GIT/Widgets').path, '/git/widgets');
    assert.deepStrictEqual(sw.copyOf('/git/widgets'), { path: '/git/widgets', repo: 'acme/widgets', login: 'mina' }, 'as Repos has it, login too');
    assert.strictEqual(sw.copyOf('/git/unknown'), undefined);
    for (const bad of [undefined, null, '', 5]) assert.strictEqual(sw.copyOf(bad), undefined);
    assert.strictEqual(sw.isListed('/git'), true);
    assert.strictEqual(sw.isListed('/git/widgets'), false);
    assert.strictEqual(sw.isListed('/GIT'), false, 'by its exact path');
    for (const bad of [undefined, '', 5]) assert.strictEqual(sw.isListed(bad), false);
  }

  // ---- a copy matched where it lands
  {
    const sw = createSwitches({
      run: async (id, arg) => copyView(arg.path || arg), listed: () => [], copies: () => [{ path: '/link/widgets', repo: 'acme/widgets' }],
      label: (x) => x, realpath: (x) => { if (x === '/link/widgets') return '/real/widgets'; throw new Error(`ENOENT: ${x}`); },
    });
    assert.deepStrictEqual(sw.copyOf('/real/widgets'), { path: '/link/widgets', repo: 'acme/widgets' });
    const a = await sw.read('/real/widgets');
    assert.strictEqual(a.path, '/real/widgets', 'the path asked, never the answer\'s');
    assert.strictEqual(a.kind, 'copy');
  }

  // ---- defaults: no copies, tilde or realpath given
  {
    const sw = createSwitches({ run: async (id, arg) => copyView('/other'), listed: () => ['/git'], label: (x) => x });
    assert.strictEqual(sw.copyOf('/git/widgets'), undefined);
    assert.strictEqual(sw.labelOf('/scratch/x'), '/scratch/x');
    assert.strictEqual((await sw.read('/git')).path, '/git');
  }

  // ---- labels, places with ~, and Back's place
  {
    const wsl = ['/git', '/home/lee/code', '/home/lee'];
    const cs = [{ path: '/git/widgets', repo: 'acme/widgets' }, { path: '/scratch/tool', repo: 'acme/tool' }, { path: '/home/lee/code/a', repo: 'acme/a' }, { path: '/home/lee/code/a/sub', repo: 'acme/sub' }];
    let answer;
    const sw = createSwitches({
      run: async (id, arg) => answer(arg.path || arg), listed: () => wsl, copies: () => cs,
      label: (x) => W.labelOf(x, wsl, '/home/lee'), tilde: (x) => W.tilde(x, '/home/lee'), home: '/home/lee',
    });
    assert.strictEqual(sw.labelOf('/home/lee/code/a/sub'), '~/code/a/sub');
    assert.strictEqual(sw.labelOf('/scratch/tool'), '/scratch/tool');
    assert.strictEqual(sw.labelOf('/home/lee'), '~', 'home listed');
    assert.strictEqual(sw.labelOf('/git'), '/git', 'a listed workspace by the list\'s name');
    const rowOf = (from, place) => ({ id: 'push', label: 'push', value: true, from, place });
    answer = (p) => ({ path: p, title: 'T', all: true, workspace: '/home/lee/code', rows: [rowOf('workspace', '/home/lee/code')] });
    const sub = await sw.read('/home/lee/code/a/sub');
    assert.strictEqual(sub.label, '~/code/a/sub');
    assert.strictEqual(sub.view.rows[0].place, '~/code', 'the place with ~');
    assert.strictEqual(sub.view.workspace, '~/code/a', 'a copy in a copy: Back goes to the outer copy, deeper than the workspace');
    assert.strictEqual((await sw.read('/home/lee/code/a')).view.workspace, '~/code', 'no outer copy: the workspace');
    answer = (p) => ({ path: p, title: 'T', all: false, workspace: null, rows: [rowOf('none', null)] });
    const sc = await sw.read('/scratch/tool');
    assert.strictEqual(sc.view.workspace, null, 'nothing to go back to');
    assert.strictEqual(sc.view.rows[0].place, null);
  }

  // ---- home: the page is told whether the workspace is home or holds it
  {
    let listed = ['/git', '/home/lee', '/home', '/home/le', '/data/users', '/Home'];
    const sw = createSwitches({
      run: async (id, arg) => viewOf(arg.path || arg), listed: () => listed, label: (x) => x, home: '/home/lee',
      realpath: (p) => { if (p === '/data/users') return '/home'; throw new Error(`ENOENT: ${p}`); },   // /data/users a link to /home
    });
    const home = async (p) => (await sw.read(p)).home;
    assert.strictEqual(await home('/git'), false, '/git');
    assert.strictEqual(await home('/home/lee'), true, 'home itself');
    assert.strictEqual(await home('/home'), true, 'a workspace holding home');
    assert.strictEqual(await home('/home/le'), false, 'a name home\'s only starts with');
    assert.strictEqual(await home('/data/users'), true, 'a link to a folder holding home');
    assert.strictEqual(await home('/Home'), true, 'in another case, as a Mac names it');
    // and when the Agents part does not answer
    const down = createSwitches({ run: async () => { throw new Error('x'); }, listed: () => listed, label: (x) => x, home: '/home/lee' });
    const d = await down.read('/home/lee');
    assert.strictEqual(d.type, 'notRunning'); assert.strictEqual(d.home, true);
    // as the Agents part judges home's own, as a Mac names it: composed or not, in any case, ſ as s, ẞ as ß; by
    // the names given too, where home lands elsewhere
    listed = ['/Users/José Weiß', '/Users/José WEIẞ', '/Users', '/Uſers'];
    const mac = createSwitches({
      run: async (id, arg) => viewOf(arg.path || arg), listed: () => listed, label: (x) => x, home: '/Users/José Weiß',
      realpath: (x) => { if (x === '/Users/José Weiß') return '/Volumes/data/jose'; throw new Error(`ENOENT: ${x}`); },
    });
    for (const p of listed) assert.strictEqual((await mac.read(p)).home, true, JSON.stringify(p));
    const nohome = createSwitches({ run: async (id, arg) => viewOf(arg), listed: () => ['/home'], label: (x) => x });
    assert.strictEqual((await nohome.read('/home')).home, false, 'no home given');
  }

  // ---- the Agents part not answering: nothing, null, a throw, or no rows
  {
    let answer;
    const sw = createSwitches({ run: async () => answer(), listed: () => ['/git'], copies: () => [{ path: '/git/widgets', repo: 'acme/widgets' }], label: (x) => x, home: '/home/lee' });
    for (const a of [() => undefined, () => null, () => { throw new Error("command 'perch.permissions.get' not found"); }, () => ({ path: '/git' }), () => 'x']) {
      answer = a;
      assert.deepStrictEqual(await sw.read('/git'), { type: 'notRunning', path: '/git', label: '/git', home: false, kind: 'workspace' });
      assert.deepStrictEqual(await sw.read('/git/widgets'), { type: 'notRunning', path: '/git/widgets', label: '/git/widgets', home: false, kind: 'copy' });
      assert.strictEqual((await sw.set('/git/widgets', 'push', true)).type, 'notRunning');
      assert.strictEqual((await sw.back('/git/widgets', 'push')).type, 'notRunning');
    }
  }

  // ---- the central link
  {
    const runs = [];
    const sw = createSwitches({ run: async (id, arg) => { runs.push([id, arg]); }, listed: () => [], label: (x) => x });
    await sw.openCentral();
    assert.deepStrictEqual(runs, [['perch.permissions.open', { own: true }]], "this window's own");
    const off = createSwitches({ run: async () => { throw new Error('command not found'); }, listed: () => [], label: (x) => x });
    assert.strictEqual(await off.openCentral(), undefined, 'the Agents part not running: nothing to open');
  }
  // ---- codebase search: the Agents part's perch.codebaseIndex commands
  {
    const asked = [];
    const s = createSwitches({ run: async (id, a) => { asked.push([id, a]); return { path: a, value: false, machine: true }; }, listed: () => ['/git'], label: (p) => p });
    assert.deepStrictEqual(await s.readSearch('/git'), { type: 'search', path: '/git', view: { value: false, machine: true } });
    assert.deepStrictEqual(asked.pop(), ['perch.codebaseIndex.get', '/git']);
    const set = createSwitches({ run: async (id, a) => { asked.push([id, a]); return { path: a.path, value: a.value, machine: false }; }, listed: () => ['/git'], label: (p) => p });
    assert.deepStrictEqual(await set.setSearch('/git', true), { type: 'search', path: '/git', view: { value: true, machine: false } });
    assert.deepStrictEqual(asked.pop(), ['perch.codebaseIndex.set', { path: '/git', value: true }]);
    for (const answer of [undefined, null, 'x', { path: '/git' }, { value: 'yes', machine: true }]) {
      const n = createSwitches({ run: async () => answer, listed: () => ['/git'], label: (p) => p });
      assert.deepStrictEqual(await n.readSearch('/git'), { type: 'search', path: '/git', view: null }, 'no such answer: null');
    }
    const t = createSwitches({ run: async () => { throw new Error('command not found'); }, listed: () => ['/git'], label: (p) => p });
    assert.strictEqual((await t.readSearch('/git')).view, null);
    assert.strictEqual((await t.setSearch('/git', true)).view, null);
  }
  // ---- a copy's codebase search: getCopy / setCopy / build, the view shaped (places with ~), null for a non-answer
  {
    const asked = [];
    const CV = (path, over = {}) => ({ path, kind: 'copy', value: true, from: 'workspace', place: '/home/lee/git', back: '/home/lee/git', machine: true,
      index: { text: 'Index: 12 files' }, ignore: { exists: false, patterns: [] }, ...over });
    const s = createSwitches({ run: async (id, a) => { asked.push([id, a]); return id.endsWith('.build') ? { ok: true } : CV(a.path || a); }, listed: () => ['/git'], label: (p) => p, tilde: tildeOf, home: '/home/lee' });
    const v = await s.readCopySearch('/git/a');
    assert.deepStrictEqual(asked.pop(), ['perch.codebaseIndex.getCopy', '/git/a']);
    assert.deepStrictEqual([v.path, v.place, v.back, v.index, v.machine], ['/git/a', '~/git', '~/git', { text: 'Index: 12 files' }, true]);
    assert.strictEqual((await s.setCopySearch('/git/a', false)).path, '/git/a');
    assert.deepStrictEqual(asked.pop(), ['perch.codebaseIndex.setCopy', { path: '/git/a', value: false }]);
    await s.backCopySearch('/git/a');
    assert.deepStrictEqual(asked.pop(), ['perch.codebaseIndex.setCopy', { path: '/git/a', value: null }]);
    assert.strictEqual(await s.buildCopy('/git/a'), true);
    assert.deepStrictEqual(asked.pop(), ['perch.codebaseIndex.build', '/git/a']);
    const none = createSwitches({ run: async (id, a) => CV(a.path || a, { back: null }), listed: () => [], label: (p) => p, tilde: tildeOf });
    assert.strictEqual((await none.readCopySearch('/git/a')).back, null);
    for (const answer of [undefined, null, 'x', { path: '/git/a' }]) {
      const n = createSwitches({ run: async () => answer, listed: () => [], label: (p) => p });
      assert.strictEqual(await n.readCopySearch('/git/a'), null, 'no such answer: null');
      assert.strictEqual(await n.setCopySearch('/git/a', true), null);
      assert.strictEqual(await n.backCopySearch('/git/a'), null);
      assert.strictEqual(await n.buildCopy('/git/a'), false);
    }
    const t = createSwitches({ run: async () => { throw new Error('command not found'); }, listed: () => [], label: (p) => p });
    assert.deepStrictEqual([await t.readCopySearch('/git/a'), await t.buildCopy('/git/a')], [null, false]);
  }
  console.log('SWITCHES OK');
})().catch((e) => { console.error(e); process.exit(1); });
