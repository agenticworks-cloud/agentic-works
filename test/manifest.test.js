'use strict';
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const script = path.join(root, 'scripts', 'build-manifest.js');
const { buildManifest, OWN_SETTINGS } = require(script);
const { readParts } = require(path.join(root, 'src', 'parts.js'));

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

const temps = [];
process.on('exit', () => temps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

// A temp tree with agentic-works.json and two small parts, a (id a) and b (id b).
function fixture(edit = () => {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-manifest-'));
  temps.push(dir);
  const tree = {
    'agentic-works.json': { name: 'fixture', publisher: 'me', version: '0.0.1', engines: { vscode: '^1.90.0' } },
    'parts/a/part.json': { id: 'a', title: 'Part A', entry: 'src/extension.js', needs: [] },
    'parts/a/package.json': {
      name: 'a',
      activationEvents: ['onStartupFinished', 'onWebviewPanel:a.panel'],
      dependencies: { left: '^1.0.0' },
      extensionPack: ['x.one'],
      contributes: {
        commands: [{ command: 'a.x', title: 'X', icon: '$(gear)' }],
        viewsContainers: { activitybar: [{ id: 'a', title: 'A', icon: 'media/a.svg' }] },
        views: { a: [{ type: 'webview', id: 'a.view', name: 'A' }] },
        menus: {
          'view/title': [
            { command: 'a.x', when: 'view == a.view', group: 'navigation' },
            { command: 'a.x', when: 'view == a.view' },
          ],
        },
        configuration: { title: 'a', properties: { 'a.size': { type: 'number', default: 1 } } },
        keybindings: [
          { command: 'a.x', key: 'ctrl+alt+x' },
          { command: 'a.x', key: 'ctrl+alt+y', when: 'editorFocus' },
        ],
      },
    },
    'parts/b/part.json': { id: 'b', title: 'Part B', entry: 'src/extension.js', needs: ['a'] },
    'parts/b/package.json': {
      name: 'b',
      activationEvents: ['onStartupFinished', 'onCommand:b.y'],
      dependencies: { left: '^1.0.0', right: '^2.0.0' },
      extensionPack: ['x.one', 'x.two'],
      contributes: {
        commands: [{ command: 'b.y', title: 'Y', icon: { light: 'media/l.svg', dark: 'media/d.svg' } }],
        viewsContainers: { panel: [{ id: 'b', title: 'B', icon: 'media/b.svg' }] },
        views: {
          b: [
            { type: 'webview', id: 'b.view', name: 'B', when: 'foo' },
            { id: 'b.plain', name: 'Plain' },
          ],
        },
        menus: { commandPalette: [{ command: 'b.y' }] },
        viewsWelcome: [{ view: 'b.v', contents: 'x', when: 'foo' }],
        configuration: [
          { title: 'b one', properties: { 'b.one': { type: 'string', default: '' } } },
          { title: 'b two', properties: { 'b.two': { type: 'boolean', default: false } } },
        ],
      },
    },
  };
  edit(tree);
  for (const [file, value] of Object.entries(tree)) {
    if (value === undefined) continue;
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), JSON.stringify(value, null, 2));
  }
  return dir;
}

const pkg = (tree, part) => tree[`parts/${part}/package.json`];

test('union keeps every id', () => {
  const m = buildManifest(fixture());
  assert.deepStrictEqual(m.contributes.commands.map((c) => c.command), ['a.x', 'b.y']);
  assert.deepStrictEqual(m.contributes.views.a.map((v) => v.id), ['a.view']);
  assert.deepStrictEqual(m.contributes.views.b.map((v) => v.id), ['b.view', 'b.plain']);
  assert.deepStrictEqual(m.contributes.viewsContainers.activitybar.map((v) => v.id), ['a']);
  assert.deepStrictEqual(m.contributes.viewsContainers.panel.map((v) => v.id), ['b']);
  assert.strictEqual(m.name, 'fixture');
  assert.strictEqual(m.main, './src/extension.js');
});

test('when added', () => {
  const m = buildManifest(fixture());
  const views = m.contributes.views.b;
  // the part's switch, no failed start, and not a folder VS Code doesn't trust (docs/notes/101, 2026-12-24)
  assert.strictEqual(views[0].when, 'config.agenticWorks.b.enabled && !agenticWorks.b.failed && !agenticWorks.off && (foo)');
  assert.strictEqual(views[1].when, 'config.agenticWorks.b.enabled && !agenticWorks.b.failed && !agenticWorks.off');
  assert.strictEqual(m.contributes.views.a[0].when, 'config.agenticWorks.a.enabled && !agenticWorks.a.failed && !agenticWorks.off');
  assert.deepStrictEqual(
    m.contributes.menus['view/title'].map((e) => e.when),
    ['config.agenticWorks.a.enabled && !agenticWorks.a.failed && !agenticWorks.off && (view == a.view)', 'config.agenticWorks.a.enabled && !agenticWorks.a.failed && !agenticWorks.off && (view == a.view)'],
  );
  assert.deepStrictEqual(m.contributes.keybindings.map((k) => k.when), ['config.agenticWorks.a.enabled && !agenticWorks.a.failed && !agenticWorks.off', 'config.agenticWorks.a.enabled && !agenticWorks.a.failed && !agenticWorks.off && (editorFocus)']);
  // VS Code ignores `when` on view containers; they hide when all their views are hidden.
  assert.strictEqual(m.contributes.viewsContainers.panel[0].when, undefined);
});

test('viewsWelcome entries are gated like views', () => {
  const m = buildManifest(fixture());
  assert.strictEqual(m.contributes.viewsWelcome[0].when,
    'config.agenticWorks.b.enabled && !agenticWorks.b.failed && !agenticWorks.off && (foo)');
});

test('every part command is gated in the Command Palette', () => {
  const m = buildManifest(fixture());
  assert.deepStrictEqual(m.contributes.menus.commandPalette, [
    { command: 'a.x', when: 'config.agenticWorks.a.enabled && !agenticWorks.a.failed && !agenticWorks.off' },
    { command: 'b.y', when: 'config.agenticWorks.b.enabled && !agenticWorks.b.failed && !agenticWorks.off' },
  ]);
});

test('an Agentic Works section with the switches first, then one section per part', () => {
  const m = buildManifest(fixture());
  const cfg = m.contributes.configuration;
  assert.strictEqual(Array.isArray(cfg), true);
  assert.deepStrictEqual(cfg.map((c) => c.title), ['Agentic Works', 'Part A', 'Part B']);
  assert.deepStrictEqual(cfg.map((c) => c.order), [0, 1, 2]);
  // the switches, then Agentic Works' own settings (note 822), the side bar's last (docs/notes/101, 2026-12-20), off by
  // default
  assert.deepStrictEqual(Object.keys(cfg[0].properties), ['agenticWorks.a.enabled', 'agenticWorks.b.enabled', 'agenticWorks.agents.claudeTabButton', 'agenticWorks.agents.codexTabButton', 'agenticWorks.getStarted.stepsOff', 'agenticWorks.companySource', 'agenticWorks.companyVersion', 'agenticWorks.keepSignIns', 'agenticWorks.sideBar.keep']);
  assert.deepStrictEqual(Object.values(cfg[0].properties).map((p) => p.order), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  const { order, ...sw } = cfg[0].properties['agenticWorks.a.enabled'];
  assert.deepStrictEqual(sw, { type: 'boolean', default: true, description: 'Part A: switch this part on or off.' });
  const keep = cfg[0].properties['agenticWorks.sideBar.keep'];
  assert.deepStrictEqual([keep.type, keep.default], ['boolean', false]);
  assert.match(keep.description, /dragged closed.*Ctrl\+B still hides it\./s);
  assert.deepStrictEqual(Object.keys(cfg[1].properties), ['a.size']);
  assert.deepStrictEqual(Object.keys(cfg[2].properties), ['b.one', 'b.two']);
  assert.deepStrictEqual(cfg[2].properties['b.one'], { type: 'string', default: '' });
});

test('paths rewritten relative to the root', () => {
  const m = buildManifest(fixture());
  assert.strictEqual(m.contributes.viewsContainers.activitybar[0].icon, 'parts/a/media/a.svg');
  assert.strictEqual(m.contributes.viewsContainers.panel[0].icon, 'parts/b/media/b.svg');
  assert.deepStrictEqual(m.contributes.commands[1].icon, { light: 'parts/b/media/l.svg', dark: 'parts/b/media/d.svg' });
  assert.strictEqual(m.contributes.commands[0].icon, '$(gear)');
});

test('activation events, dependencies and extensionPack are unions', () => {
  const m = buildManifest(fixture());
  assert.deepStrictEqual(m.activationEvents, ['onStartupFinished', 'onWebviewPanel:a.panel', 'onCommand:b.y']);
  assert.deepStrictEqual(m.dependencies, { left: '^1.0.0', right: '^2.0.0' });
  assert.deepStrictEqual(m.extensionPack, ['x.one', 'x.two']);
});

test('duplicate command id throws', () => {
  const dir = fixture((t) => pkg(t, 'b').contributes.commands.push({ command: 'a.x', title: 'again' }));
  assert.throws(() => buildManifest(dir), (e) => /a\.x/.test(e.message) && /\ba\b/.test(e.message) && /\bb\b/.test(e.message));
});

test('duplicate view, container, setting and webview ids throw', () => {
  const cases = [
    [(t) => pkg(t, 'b').contributes.views.b.push({ id: 'a.view', name: 'dup' }), /a\.view/],
    [(t) => pkg(t, 'b').contributes.viewsContainers.panel.push({ id: 'a', title: 'dup' }), /container/],
    [(t) => (pkg(t, 'b').contributes.configuration[0].properties['a.size'] = { type: 'number' }), /a\.size/],
    [(t) => (pkg(t, 'b').contributes.configuration[0].properties['agenticWorks.a.enabled'] = { type: 'boolean' }), /agenticWorks\.a\.enabled/],
    [(t) => pkg(t, 'b').activationEvents.push('onWebviewPanel:a.panel'), /a\.panel/],
  ];
  for (const [edit, re] of cases) assert.throws(() => buildManifest(fixture(edit)), re);
});

test('missing part.json throws', () => {
  const dir = fixture((t) => (t['parts/b/part.json'] = undefined));
  assert.throws(() => buildManifest(dir), /part\.json/);
});

test('unknown needs throws', () => {
  const dir = fixture((t) => (t['parts/b/part.json'].needs = ['nope']));
  assert.throws(() => buildManifest(dir), /nope/);
});

test('two parts with the same id throw', () => {
  const dir = fixture((t) => (t['parts/b/part.json'].id = 'a'));
  assert.throws(() => buildManifest(dir), /parts\/a and parts\/b have the same id a/);
});

test('unknown contribution point throws', () => {
  const dir = fixture((t) => (pkg(t, 'b').contributes.grammars = [{ language: 'x', path: 'syntaxes/x.json' }]));
  assert.throws(() => buildManifest(dir), /parts\/b.*grammars/);
});

test('agentic-works.json may not set generated fields', () => {
  for (const field of ['main', 'activationEvents', 'contributes', 'dependencies', 'extensionPack']) {
    const dir = fixture((t) => (t['agentic-works.json'][field] = field === 'main' ? './x.js' : []));
    assert.throws(() => buildManifest(dir), new RegExp(`agentic-works\\.json.*${field}`), field);
  }
});

test('dependency version conflict throws', () => {
  const dir = fixture((t) => (pkg(t, 'b').dependencies.left = '^9.0.0'));
  assert.throws(() => buildManifest(dir), /left/);
});

test('real tree builds', () => {
  const m = buildManifest(root);
  assert.strictEqual(m.name, 'agentic-works');
  assert.strictEqual(m.version, JSON.parse(fs.readFileSync(path.join(root, 'agentic-works.json'), 'utf8')).version, "agentic-works.json's version");
  const containers = Object.values(m.contributes.viewsContainers).flat().map((c) => c.id);
  for (const id of ['perch', 'chirp', 'jay', 'kestrel']) assert.ok(containers.includes(id), `container ${id}`);
  assert.deepStrictEqual(m.contributes.viewsContainers.panel.map((c) => c.id), ['kestrel']);
  assert.ok(m.dependencies['@anthropic-ai/claude-agent-sdk'], 'Claude Agent SDK');
  assert.ok(m.dependencies['@openai/codex-sdk'], 'Codex SDK');
  assert.deepStrictEqual(m.extensionPack, ['agenticworks.agentic-works-audio', 'anthropic.claude-code', 'openai.chatgpt']);
  // Every part has its switch, listed first and in part order; then Agentic Works' own settings, the side bar's last
  // (docs/notes/101, 2026-12-20).
  const parts = readParts(root);
  const cfg = m.contributes.configuration;
  const props = cfg[0].properties;
  assert.strictEqual(cfg[0].title, 'Agentic Works');
  assert.deepStrictEqual(Object.keys(props), [...parts.map((p) => `agenticWorks.${p.id}.enabled`), 'agenticWorks.agents.claudeTabButton', 'agenticWorks.agents.codexTabButton', 'agenticWorks.getStarted.stepsOff', 'agenticWorks.companySource', 'agenticWorks.companyVersion', 'agenticWorks.keepSignIns', 'agenticWorks.sideBar.keep']);
  // keeping sign-ins in VS Code (note 140): off until it is turned on, and the person's, not a folder's
  const signIns = props['agenticWorks.keepSignIns'];
  assert.deepStrictEqual([signIns.type, signIns.default, signIns.scope], ['boolean', false, 'application']);
  // the setting is there for everybody, and the switch only where the company file names such a tool
  assert.match(signIns.description, / With such a tool, the same switch is under the list of sessions\.$/);
  // the company's location and version are the machine's, and the location's description links to Publish (note 822)
  assert.deepStrictEqual([props['agenticWorks.companySource'].scope, props['agenticWorks.companyVersion'].scope], ['machine', 'machine']);
  assert.match(props['agenticWorks.companySource'].markdownDescription, /\[Publish Company File\]\(command:agenticWorks\.publishCompany\)$/);
  assert.deepStrictEqual([props['agenticWorks.getStarted.stepsOff'].default, props['agenticWorks.getStarted.stepsOff'].items.enum], [[], ['email', 'secrets', 'skillPack', 'claude', 'tools', 'codebase']]);
  assert.deepStrictEqual(Object.values(props).map((p) => p.order), Object.keys(props).map((_, i) => i));
  assert.deepStrictEqual(cfg.slice(1).map((c) => c.title), parts.map((p) => p.title));
  const partProps = parts.reduce((n, p) => {
    const c = JSON.parse(fs.readFileSync(path.join(p.dir, 'package.json'), 'utf8')).contributes.configuration;
    return n + (Array.isArray(c) ? c : c ? [c] : []).reduce((k, b) => k + Object.keys(b.properties || {}).length, 0);
  }, 0);
  assert.strictEqual(cfg.reduce((n, c) => n + Object.keys(c.properties).length, 0), parts.length + Object.keys(OWN_SETTINGS).length + partProps);
  for (const p of parts) {
    const sw = props[`agenticWorks.${p.id}.enabled`];
    assert.strictEqual(sw.type, 'boolean', p.id);
    assert.strictEqual(sw.default, true, p.id);
    assert.strictEqual(sw.description, `${p.title}: switch this part on or off.`, p.id);
  }
  for (const type of ['perch.session', 'perch.shared', 'chirp.conversation', 'jay.ticket', 'jay.page', 'pigeon.thread']) {
    assert.ok(m.activationEvents.includes(`onWebviewPanel:${type}`), type);
  }
  // Every view and menu entry carries its part's switch; every icon path exists.
  const switches = parts.map((p) => `config.agenticWorks.${p.id}.enabled && !agenticWorks.${p.id}.failed && !agenticWorks.off`);
  // (agenticWorks.* commands are Agentic Works' own, in no part's switch: agenticWorks.openSettings is asserted in its
  // own test; so is its one view, with its words: the notice in a folder VS Code doesn't trust)
  const own = (command) => /^agenticWorks\./.test(command || '');
  const entries = [...Object.values(m.contributes.views).flat(), ...Object.values(m.contributes.menus).flat(), ...(m.contributes.viewsWelcome || [])].filter((e) => !own(e.command || e.view || e.id));
  for (const e of entries) assert.ok(switches.some((s) => e.when.startsWith(s)), JSON.stringify(e));
  // Every command of a part is gated in the Command Palette by that part's switch.
  // (a command's part is the one whose package.json contributes it: command ids kept the parts' old names)
  const owner = Object.fromEntries(parts.flatMap((p) => (JSON.parse(fs.readFileSync(path.join(p.dir, 'package.json'), 'utf8')).contributes.commands || []).map((c) => [c.command, p.id])));
  for (const { command } of m.contributes.commands.filter((c) => !own(c.command))) {
    const id = owner[command];
    const want = `config.agenticWorks.${id}.enabled && !agenticWorks.${id}.failed && !agenticWorks.off`;
    const entries = m.contributes.menus.commandPalette.filter((e) => e.command === command);
    assert.ok(entries.length && entries.every((e) => e.when.startsWith(want)), `${command} gated by ${want}`);
  }
  for (const k of m.contributes.keybindings) assert.ok((/^agenticWorks\./.test(k.command) ? ['!agenticWorks.off'] : switches).some((s) => k.when.startsWith(s)), JSON.stringify(k));
  // Every path in contributes points into a part, or Agentic Works' own media/ for its walkthrough, and exists on disk.
  const pathKeys = new Set(['icon', 'path', 'image', 'markdown', 'svg', 'light', 'dark']);
  const walk = (v) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (v === null || typeof v !== 'object') return;
    for (const [k, x] of Object.entries(v)) {
      if (pathKeys.has(k) && typeof x === 'string' && !x.startsWith('$(')) {
        assert.ok(x.startsWith('parts/') || x.startsWith('media/walkthrough/'), `${k}: ${x} is inside a part or Agentic Works' walkthrough`);
        assert.ok(fs.existsSync(path.join(root, x)), `${x} exists`);
      } else walk(x);
    }
  };
  const { configuration, configurationDefaults, ...withPaths } = m.contributes;
  walk(withPaths);
  assert.deepStrictEqual(m.extensionKind, ['workspace']);
  assert.deepStrictEqual(m.categories, ['AI', 'Chat']);
});

test('agenticWorks.openSettings is Agentic Works\' own: in no part\'s switch, on the Perch view\'s title bar', () => {
  const m = buildManifest(root);
  const cmd = m.contributes.commands.find((c) => c.command === 'agenticWorks.openSettings');
  assert.deepStrictEqual([cmd.title, cmd.icon], ['Agentic Works: Settings', '$(gear)']);
  assert.deepStrictEqual(m.contributes.menus['view/title'].filter((e) => e.command === 'agenticWorks.openSettings'), [
    { command: 'agenticWorks.openSettings', when: 'view == perch.main', group: 'navigation@99' },
  ]);
  assert.deepStrictEqual(m.contributes.menus.commandPalette.filter((e) => e.command === 'agenticWorks.openSettings'), [{ command: 'agenticWorks.openSettings', when: '!agenticWorks.off' }], 'in the Command Palette whatever parts are on');
});

// A folder VS Code doesn't trust (docs/notes/101, 2026-12-24): VS Code starts an extension there only when its manifest
// says it may be, and every entry that isn't hidden then would do nothing. `agenticWorks.off` is set by src/off.js in
// such a window only. VS Code's own `isWorkspaceTrusted` is false for a moment at every start, in a trusted folder too:
// a view that carries it goes for that moment, and the side bar with it, to the Explorer for good.
test('in a folder VS Code doesn\'t trust: Agentic Works starts, and shows its notice and nothing else', () => {
  const m = buildManifest(root);
  assert.deepStrictEqual(m.capabilities, { untrustedWorkspaces: { supported: 'limited', description: 'Everything is off until you trust the folder.' } });
  assert.deepStrictEqual(m.contributes.views.perch.map((v) => v.id), ['perch.main', 'perch.badge', 'agenticWorks.notice'], 'in the container of the AI icon');
  assert.deepStrictEqual(m.contributes.views.perch[2], { id: 'agenticWorks.notice', name: 'Off', when: 'agenticWorks.offNotice' });
  assert.deepStrictEqual(m.contributes.viewsWelcome, [{
    view: 'agenticWorks.notice',
    contents: "VS Code doesn't trust this folder yet, so everything here is off.\n[Trust This Folder…](command:workbench.trust.manage)\nTrust it if you know where its files come from. Everything starts at once.",
  }]);
  // what stays: the notice, and Edit and Preview on a Markdown file, which Agentic Works' own default opens rendered
  const stays = new Set(['agenticWorks.notice', 'agenticWorks.markdownEdit', 'agenticWorks.markdownPreview']);
  const { views, menus, keybindings, walkthroughs } = m.contributes;
  const { commandPalette, ...bars } = menus;
  const hidden = (e) => e.when === 'false' || /(^|&& )!agenticWorks\.off($| &&)/.test(e.when);
  const shown = (entries) => entries.filter((e) => !hidden(e)).map((e) => e.command || e.id);
  assert.deepStrictEqual(shown([...Object.values(views).flat(), ...walkthroughs]).filter((id) => !stays.has(id)), []);
  // (Settings' button is on the Sessions view's title bar, which goes with that view)
  assert.deepStrictEqual(shown(Object.values(bars).flat().filter((e) => e.when !== 'view == perch.main')).filter((id) => !stays.has(id)), []);
  assert.deepStrictEqual(shown([...keybindings, ...commandPalette]), []);
  for (const { command } of m.contributes.commands) assert.ok(commandPalette.some((e) => e.command === command), `${command}: without an entry it is always in the Command Palette`);
  // only the walkthrough may go for that moment
  assert.doesNotMatch(JSON.stringify({ ...m.contributes, walkthroughs: walkthroughs.map((w) => w.steps) }), /isWorkspaceTrust/);
});

test('agentic-works.contributes.json merges without a part switch and may not clash with a part', () => {
  const dir = fixture((t) => (t['agentic-works.contributes.json'] = {
    commands: [{ command: 'agenticWorks.x', title: 'Agentic Works: X' }],
    menus: { 'view/title': [{ command: 'agenticWorks.x', when: 'view == a.view' }] },
  }));
  const m = buildManifest(dir);
  assert.ok(m.contributes.commands.some((c) => c.command === 'agenticWorks.x'));
  assert.ok(m.contributes.menus['view/title'].some((e) => e.command === 'agenticWorks.x' && e.when === 'view == a.view'));
  assert.deepStrictEqual(m.contributes.menus.commandPalette.filter((e) => e.command === 'agenticWorks.x'), [{ command: 'agenticWorks.x', when: '!agenticWorks.off' }], 'in the Command Palette, but not in a folder VS Code doesn\'t trust');
  const said = fixture((t) => (t['agentic-works.contributes.json'] = {
    commands: [{ command: 'agenticWorks.x', title: 'Agentic Works: X' }], menus: { commandPalette: [{ command: 'agenticWorks.x', when: 'false' }] },
  }));
  assert.deepStrictEqual(buildManifest(said).contributes.menus.commandPalette.filter((e) => e.command === 'agenticWorks.x'), [{ command: 'agenticWorks.x', when: 'false' }], 'an entry of its own stays the only one');
  const clash = fixture((t) => (t['agentic-works.contributes.json'] = { commands: [{ command: 'a.x', title: 'again' }] }));
  assert.throws(() => buildManifest(clash), /duplicate command id a\.x/);
  const odd = fixture((t) => (t['agentic-works.contributes.json'] = { grammars: [] }));
  assert.throws(() => buildManifest(odd), /agentic-works\.contributes\.json.*grammars/);
});

// A default for a setting of VS Code's (or of another extension) is Agentic Works' own to give, as a part may give one:
// it holds whatever parts are on.
test('agentic-works.contributes.json may give a setting a default: merged with the parts\' defaults, a clash throws', () => {
  const dir = fixture((t) => {
    pkg(t, 'a').contributes.configurationDefaults = { 'x.map': { one: 'a' }, 'x.flag': true };
    t['agentic-works.contributes.json'] = { configurationDefaults: { 'x.map': { two: 'b' }, 'y.map': { '*.md': 'viewer' } } };
  });
  assert.deepStrictEqual(buildManifest(dir).contributes.configurationDefaults, { 'x.map': { one: 'a', two: 'b' }, 'x.flag': true, 'y.map': { '*.md': 'viewer' } });
  const clash = fixture((t) => {
    pkg(t, 'a').contributes.configurationDefaults = { 'x.flag': true };
    t['agentic-works.contributes.json'] = { configurationDefaults: { 'x.flag': false } };
  });
  assert.throws(() => buildManifest(clash), /conflicting values for agentic-works\.contributes\.json.*configurationDefaults\.x\.flag/);
});

// Its own settings are not declared there: the settings are generated (the switches, then a section per part), and a
// `configuration` in that file would be dropped without a word.
test('agentic-works.contributes.json may not declare settings', () => {
  const dir = fixture((t) => (t['agentic-works.contributes.json'] = { configuration: { title: 'x', properties: { 'x.y': { type: 'string' } } } }));
  assert.throws(() => buildManifest(dir), /agentic-works\.contributes\.json contributes configuration,/);
});

// Markdown files open rendered wherever VS Code chooses the editor (the Explorer, the Repos tree, Quick Open): VS Code's
// own Markdown preview as the tab's editor, which its Reopen as source file button turns back into the text editor.
// Diffs stay text. The key is the plain "*.md", so a user's own choice for "*.md" replaces it. docs/notes/105-markdown.md
test('Markdown files open rendered by default, and their diffs stay text', () => {
  const d = buildManifest(root).contributes.configurationDefaults;
  assert.deepStrictEqual(d['workbench.editorAssociations'], { '*.md': 'vscode.markdown.preview.editor' });
  assert.deepStrictEqual(d['workbench.diffEditorAssociations'], { '*.md': 'default' });
  assert.deepStrictEqual(d['workbench.editor.autoLockGroups'], { 'mainThreadWebview-perch.session': true, 'mainThreadWebview-perch.shared': true }, "Perch's own defaults are still there");
});

// VS Code's switch is an icon and a key (Ctrl+Shift+V) that few know, so the tab row of a Markdown file says it in a
// word: Edit on the rendered page, Preview on the text. A command with no icon is drawn as its title, so neither has
// one. Agentic Works' own: in no part's switch. Not in the Command Palette, where the words would say too little and
// VS Code's own Markdown commands already are. docs/notes/105-markdown.md
test('a Markdown file\'s tab row says Edit on its rendered page and Preview on its text', () => {
  const m = buildManifest(root);
  assert.deepStrictEqual(m.contributes.commands.filter((c) => /^agenticWorks\.markdown/.test(c.command)), [
    { command: 'agenticWorks.markdownEdit', title: 'Edit', category: 'Agentic Works' },
    { command: 'agenticWorks.markdownPreview', title: 'Preview', category: 'Agentic Works' },
  ]);
  // Not on a diff, and Preview on a .md file's text editor only. Both at the same place, the last of the row's own
  // entries: only what ends every row comes after (VS Code's Split Editor is at 100000), so the two words end at one
  // spot and a second click there switches back. Before VS Code's icons (they are at 1 and 2) the row moved under the
  // pointer: after a click on Edit the pointer was on VS Code's Open Preview to the Side.
  assert.deepStrictEqual(m.contributes.menus['editor/title'].filter((e) => /^agenticWorks\.markdown/.test(e.command)), [
    { command: 'agenticWorks.markdownEdit', when: "activeCustomEditorId == 'vscode.markdown.preview.editor' && !activeCustomEditorTextDiff", group: 'navigation@90000' },
    { command: 'agenticWorks.markdownPreview', when: 'activeEditor == workbench.editors.files.textFileEditor && resourceExtname =~ /^\\.md$/i', group: 'navigation@90000' },
  ]);
  for (const id of ['agenticWorks.markdownEdit', 'agenticWorks.markdownPreview']) {
    assert.deepStrictEqual(m.contributes.menus.commandPalette.filter((e) => e.command === id), [{ command: id, when: 'false' }], `${id} hidden from the palette`);
  }
});

// note 115: in words, as Edit and Preview are; Esc is a command of its own, as a command's key is written beside its
// words, over a second line
test('a picture has Full Screen in its tab row, or the way out of it, and Esc leaves it', () => {
  const m = buildManifest(root), picture = "activeCustomEditorId == 'imagePreview.previewEditor'", mine = (e) => /FullScreen$/.test(e.command);
  assert.deepStrictEqual(m.contributes.commands.filter(mine), [
    { command: 'agenticWorks.enterFullScreen', title: 'Full Screen', category: 'Agentic Works' },
    { command: 'agenticWorks.exitFullScreen', title: 'Exit Full Screen', category: 'Agentic Works' },
    { command: 'agenticWorks.escFullScreen', title: 'Exit Full Screen (Esc)', category: 'Agentic Works' },
  ]);
  assert.deepStrictEqual(m.contributes.menus['editor/title'].filter(mine), [
    { command: 'agenticWorks.enterFullScreen', when: `!agenticWorks.off && !inZenMode && !isAuxiliaryWindowFocusedContext && ${picture}`, group: 'navigation@99' },
    { command: 'agenticWorks.exitFullScreen', when: `!agenticWorks.off && inZenMode && !isAuxiliaryWindowFocusedContext && ${picture}`, group: 'navigation@99' },
  ]);
  assert.deepStrictEqual(m.contributes.keybindings.filter(mine), [
    { command: 'agenticWorks.escFullScreen', key: 'escape', when: `!agenticWorks.off && agenticWorks.fullScreen && inZenMode && !inQuickOpen && !isAuxiliaryWindowFocusedContext && ${picture}` },
  ], 'not while the Command Palette is open: Esc closes that');
  assert.deepStrictEqual(m.contributes.menus.commandPalette.filter(mine).map((e) => e.when), ['false', 'false', 'false']);
});

test('the Get started walkthrough: Agentic Works\' own, each part\'s step shown only while it is on, every page and button real', () => {
  const m = buildManifest(root);
  const [w] = m.contributes.walkthroughs;
  assert.strictEqual(m.contributes.walkthroughs.length, 1);
  // VS Code may open it by itself as it installs Agentic Works, before src/off.js has said that it is off: VS Code's own
  // key says from the first that the folder isn't trusted
  assert.deepStrictEqual([w.id, w.when], ['agenticWorks.getStarted', 'isWorkspaceTrusted && !agenticWorks.off']);
  const when = Object.fromEntries(w.steps.map((s) => [s.id, s.when]));
  assert.deepStrictEqual(when, {
    companySignIn: 'agenticWorks.companySignIn && config.agenticWorks.agents.enabled && !agenticWorks.agents.failed',
    githubFirst: 'agenticWorks.company && config.agenticWorks.pullRequests.enabled && !agenticWorks.pullRequests.failed',
    connectClaude: 'config.agenticWorks.agents.enabled && !agenticWorks.agents.failed', skillPack: 'config.agenticWorks.agents.enabled && !agenticWorks.agents.failed', tools: 'agenticWorks.companyTools', codebaseSearch: 'config.agenticWorks.agents.enabled && !agenticWorks.agents.failed', teams: 'config.agenticWorks.teams.enabled && !agenticWorks.teams.failed',
    jira: 'config.agenticWorks.jira.enabled && !agenticWorks.jira.failed', github: 'config.agenticWorks.pullRequests.enabled && !agenticWorks.pullRequests.failed && !agenticWorks.company',
    parts: undefined,
  });
  // a sign-in step is done once its part says it is signed in (a context key it sets), not when its button runs
  const contexts = Object.fromEntries(w.steps.map((s) => [s.id, s.completionEvents.filter((e) => e.startsWith('onContext:'))]));
  assert.deepStrictEqual(contexts, {
    companySignIn: ['onContext:perch.companySignedIn'], githubFirst: ['onContext:kestrel.signedIn'],
    connectClaude: ['onContext:perch.claudeConnected'], skillPack: ['onContext:perch.skillPackChosen'], tools: ['onContext:agenticWorks.toolsConnected'], codebaseSearch: [], teams: ['onContext:chirp.signedIn'], jira: ['onContext:jay.signedIn'], github: ['onContext:kestrel.signedIn'], parts: [],
  });
  const buttonsOf = (id) => [...w.steps.find((st) => st.id === id).description.matchAll(/\(command:([\w.]+)\)/g)].map((x) => x[1]);
  // a company's Claude sign-in comes first, then Connect Claude; with a company file GitHub follows (its tools download
  // through gh); without one, GitHub keeps its place
  assert.deepStrictEqual(w.steps.map((st) => st.id).slice(0, 3), ['companySignIn', 'connectClaude', 'githubFirst'], 'company sign-in, Connect Claude, then GitHub (company)');
  assert.deepStrictEqual(w.steps.map((st) => st.id), ['companySignIn', 'connectClaude', 'githubFirst', 'skillPack', 'tools', 'codebaseSearch', 'teams', 'jira', 'github', 'parts']);
  // no talk step, with its New Claude Tab and New Codex Tab (Sean, 2026-12-18: "during walk through, we let the user say
  // hello, let's get rid of this step"); one page per step, and no other
  assert(!w.steps.some((st) => st.id === 'agents'), 'no talk step');
  assert.deepStrictEqual(fs.readdirSync(path.join(root, 'media', 'walkthrough')).sort(), [...new Set(w.steps.map((st) => path.basename(st.media.markdown)))].sort());
  const [ghFirst, ghLater] = ['githubFirst', 'github'].map((id) => w.steps.find((st) => st.id === id));
  assert.deepStrictEqual([ghFirst.title, ghFirst.media.markdown, ghFirst.completionEvents], [ghLater.title, ghLater.media.markdown, ghLater.completionEvents], 'two copies of one step');
  // the company's copy is no longer first (note 821): it comes before the company's tools, which may download through
  // it. Its id stays githubFirst, as VS Code keeps a step's tick by its id
  assert.strictEqual(ghFirst.description, "Sign in to GitHub before your company's tools: they may download through it, and the PRs tab shows the PRs waiting on you.\n[Sign In to GitHub](command:agenticWorks.githubSignIn)");
  assert.deepStrictEqual(buttonsOf('companySignIn'), ['agenticWorks.companySignIn', 'agenticWorks.companySignInNotNow']);
  assert.deepStrictEqual(buttonsOf('githubFirst'), ['agenticWorks.githubSignIn']);
  assert.deepStrictEqual(buttonsOf('github'), ['agenticWorks.githubSignIn']);
  assert(!w.steps.some((st) => st.id === 'gateway'), 'no gateway step: Connect Claude replaces it');
  assert.strictEqual(w.steps.find((st) => st.id === 'codebaseSearch').description, 'Give Claude and Codex tabs a tool that searches your repositories, the one they work in first, by keywords and, once installed, by meaning. Off unless you turn it on.\n[Turn On Codebase Search](command:agenticWorks.codebaseSearchOn)\n[Not Now](command:agenticWorks.codebaseSearchNotNow)');
  const sp = w.steps.find((st) => st.id === 'skillPack');
  assert.deepStrictEqual([sp.title, sp.media.markdown, buttonsOf('skillPack')], ['Agentic Development Skill Pack', 'media/walkthrough/skill-pack.md', ['perch.chooseSkillPack']]);
  assert.ok(sp.description.startsWith('How an agent goes about a task: a playbook picked for each request, without or with a spec and a test first; or design first, then plan, build and finish; or none.'));
  assert.ok(sp.description.includes('[Choose a skill pack](command:perch.chooseSkillPack)'));
  assert.strictEqual(m.contributes.commands.find((c) => c.command === 'perch.chooseSkillPack').title, 'Agents: Agentic Development Skill Pack\u2026');
  assert.deepStrictEqual(buttonsOf('connectClaude'), ['perch.connectClaude', 'agenticWorks.connectClaudeNotNow']);
  // Connect your tools: shown with a company file that lists servers; done when all are connected, or left for now
  const tools = w.steps.find((st) => st.id === 'tools');
  assert.deepStrictEqual([tools.title, tools.media.markdown], ['Connect your tools', 'media/walkthrough/tools.md']);
  assert.strictEqual(tools.description, 'Sign in to the tools your company set up for Claude, and Claude Code gets them.\n[Connect Your Tools](command:agenticWorks.connectTools)\n[Not Now](command:agenticWorks.toolsNotNow)');
  assert.deepStrictEqual(tools.completionEvents, ['onContext:agenticWorks.toolsConnected', 'onCommand:agenticWorks.toolsNotNow']);
  assert.deepStrictEqual(buttonsOf('tools'), ['agenticWorks.connectTools', 'agenticWorks.toolsNotNow']);
  // Teams and Jira: Agentic Works' sign-in, which runs the matching tools row with a company file, else the part's own
  assert.deepStrictEqual(buttonsOf('teams'), ['agenticWorks.teamsSignIn']);
  assert.deepStrictEqual(buttonsOf('jira'), ['agenticWorks.jiraSignIn']);
  const title = (id) => (m.contributes.commands.find((c) => c.command === id) || {}).title;
  assert.strictEqual(title('agenticWorks.connectTools'), 'Agentic Works: Connect Your Tools');
  const hidden = new Set(m.contributes.menus.commandPalette.filter((e) => e.when === 'false').map((e) => e.command));
  for (const id of ['agenticWorks.toolsNotNow', 'agenticWorks.teamsSignIn', 'agenticWorks.jiraSignIn', 'agenticWorks.connectClaudeNotNow', 'agenticWorks.companySignIn', 'agenticWorks.companySignInNotNow']) assert.ok(hidden.has(id), `${id} hidden from the palette`);
  assert.ok(!hidden.has('agenticWorks.connectTools'), 'Agentic Works: Connect Your Tools is in the palette');
  const cc = w.steps.find((st) => st.id === 'connectClaude');
  assert.deepStrictEqual(cc.completionEvents, ['onContext:perch.claudeConnected', 'onCommand:agenticWorks.connectClaudeNotNow'], 'done when Claude is connected, or left for now');
  assert.deepStrictEqual([cc.title, cc.media.markdown], ['Connect Claude', 'media/walkthrough/connect-claude.md']);
  assert.strictEqual(cc.description, 'Choose how Claude runs: your company\'s gateway when it has one; otherwise a gateway, a Claude subscription, an Anthropic API key or AWS Bedrock. Only using Codex? Click Not Now, then open a Codex tab: its profile pill adds a ChatGPT sign-in, an OpenAI API key or Bedrock.\n[Connect Claude](command:perch.connectClaude)\n[Not Now](command:agenticWorks.connectClaudeNotNow)');
  assert(!m.contributes.commands.some((c) => c.command === 'agenticWorks.gatewayNotNow'), 'agenticWorks.gatewayNotNow is gone');
  const commands = new Set(m.contributes.commands.map((c) => c.command));
  for (const step of w.steps) {
    assert.ok(fs.existsSync(path.join(root, step.media.markdown)), `${step.id}: ${step.media.markdown} exists`);
    const buttons = [...step.description.matchAll(/\(command:([\w.]+)\)/g)].map((x) => x[1]);
    assert.ok(buttons.length > 0, `${step.id} has a button`);
    const onCommand = step.completionEvents.filter((e) => !e.startsWith('onContext:'));
    for (const e of onCommand) assert.match(e, /^onCommand:/, `${step.id}: ${e} is onCommand: or onContext:`);
    for (const id of [...buttons, ...onCommand.map((e) => e.replace(/^onCommand:/, ''))]) {
      assert.ok(commands.has(id), `${step.id}: ${id} is a contributed command`);
    }
  }
  const partWalkthrough = fixture((t) => { t['parts/a/package.json'].contributes.walkthroughs = []; });
  assert.throws(() => buildManifest(partWalkthrough), /parts\/a contributes walkthroughs/, 'a part may not contribute one');
});

// The parts' settings and palette titles were renamed (2026-11-23): perch.* → agents.*, chirp.* → teams.*, jay.* →
// jira.*, kestrel.* → pullRequests.*; each part carries the user's old values over (src/settingsCarryOver.js).
test('no setting has an old prefix, and no palette title an old name', () => {
  const m = buildManifest(root);
  const keys = m.contributes.configuration.flatMap((c) => Object.keys(c.properties));
  assert.deepStrictEqual(keys.filter((k) => /^(perch|chirp|jay|kestrel)\./.test(k)), []);
  const owner = { agents: 'agents.', teams: 'teams.', jira: 'jira.', pullRequests: 'pullRequests.' };
  for (const p of readParts(root)) {
    const c = JSON.parse(fs.readFileSync(path.join(p.dir, 'package.json'), 'utf8')).contributes.configuration;
    const own = (Array.isArray(c) ? c : c ? [c] : []).flatMap((b) => Object.keys(b.properties || {}));
    if (owner[p.id]) assert.deepStrictEqual(own.filter((k) => !k.startsWith(owner[p.id])), [], `${p.id}: every setting under ${owner[p.id]}`);
  }
  const titles = m.contributes.commands.map((c) => c.title);
  assert.deepStrictEqual(titles.filter((t) => /^(Perch|chirp|jay|kestrel): /.test(t)), []);
});

test('the side bar names each part by its own name: Repos, not GitHub (2026-11-27)', () => {
  const real = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const titles = Object.fromEntries(real.contributes.viewsContainers.activitybar.map((v) => [v.id, v.title]));
  assert.strictEqual(titles.gannet, 'Repos');
});

test('checked-in manifest equals a fresh build', () => {
  const r = spawnSync(process.execPath, [script, '--check'], { cwd: root, encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr || r.stdout);
});

// The host's own settings (each part's switch) are read under the section the manifest declares them in.
test('the host reads its switches under the section the manifest declares', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const declared = new Set(pkg.contributes.configuration.flatMap((c) => Object.keys(c.properties)));
  for (const p of readParts(root)) assert.ok(declared.has(`agenticWorks.${p.id}.enabled`), `agenticWorks.${p.id}.enabled is declared`);
  for (const f of ['extension.js', 'getStarted.js']) {
    const text = fs.readFileSync(path.join(root, 'src', f), 'utf8');
    assert.ok(text.includes("getConfiguration('agenticWorks')"), `src/${f} reads the agenticWorks section`);
  }
  assert.match(fs.readFileSync(path.join(root, 'src', 'getStarted.js'), 'utf8'), /WATCHED_SETTINGS = \['agenticWorks',/);
});

// Open Settings filters on the extension's real id, or the settings page opens empty.
test('Open Settings filters on the real extension id', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const text = fs.readFileSync(path.join(root, 'src', 'extension.js'), 'utf8');
  const m = text.match(/registerCommand\('agenticWorks\.openSettings',[^\n]*'@ext:([^']+)'/);
  assert.ok(m, 'agenticWorks.openSettings opens the settings with an @ext: filter');
  assert.strictEqual(m[1], `${pkg.publisher}.${pkg.name}`);
});

// The Marketplace refuses an icon too like one it already lists (Sean, 2026-11-29: Agentic Works with Perch's icon
// was refused), so the extension's icon is its own, a 128x128 PNG outside the parts
test("the extension's icon is its own PNG, not a part's", () => {
  const icon = JSON.parse(fs.readFileSync(path.join(root, 'agentic-works.json'), 'utf8')).icon;
  assert.ok(!icon.startsWith('parts/'), `icon is a part's: ${icon}`);
  const png = fs.readFileSync(path.join(root, icon));
  assert.strictEqual(png.toString('latin1', 1, 4), 'PNG');
  assert.deepStrictEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [128, 128]);
});

// The agents' side bar reads "AI Agents" (note 290): VS Code joins the container's title and its one view's name, unless
// they are the same. Its title bar has no Stop or Sessions… button (Sean, 2026-11-29: "from perch sessions list, remove
// the stop active tab and sessions icons"); both commands stay, in the Command Palette
test('the agents sidebar is titled AI Agents, with no Stop or Sessions… on its title bar', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const perch = pkg.contributes.viewsContainers.activitybar.find((c) => c.id === 'perch');
  assert.deepStrictEqual([perch.title, pkg.contributes.views.perch.find((v) => v.id === 'perch.main').name], ['AI Agents', 'AI Agents']);
  const bar = pkg.contributes.menus['view/title'].filter((m) => /view == perch\.main/.test(m.when) && /^navigation/.test(m.group || '')).map((m) => m.command);
  for (const gone of ['perch.stop', 'perch.sessions']) assert.ok(!bar.includes(gone), `${gone} is on the title bar`);
  assert.ok(bar.includes('agenticWorks.openSettings'), 'Settings stays');
  const commands = pkg.contributes.commands.map((c) => c.command);
  assert.ok(commands.includes('perch.stop') && commands.includes('perch.sessions'), 'the commands stay');
});

// A text that sends you to a side bar calls it by its title. Five parts, which share no code, say where a rule's switch
// is, and so do skills and READMEs. "Agentic Development" was the agents' title in 1.1.63, which a branch from before
// could bring back
test('each text that sends you to a side bar calls it by its title', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')), bars = pkg.contributes.viewsContainers.activitybar;
  const titles = bars.map((c) => c.title), { title } = bars.find((c) => c.id === 'perch');
  const ls = spawnSync('git', ['ls-files', '-z', 'README.md', 'package.json', 'media', 'skills', 'src', 'parts/*/README.md', 'parts/*/src/*'], { cwd: root, encoding: 'utf8' });
  assert.strictEqual(ls.status, 0, `git ls-files failed: ${ls.stderr}`);
  const wrong = [], named = new Set(), sent = new Set();
  for (const f of ls.stdout.split('\0').filter((x) => /\.(?:md|js|json)$/.test(x))) {
    const text = fs.readFileSync(path.join(root, f), 'utf8').replace(/\s+/g, ' ');
    const said = (re) => [...text.matchAll(re)].map((m) => m[1]);
    const names = said(/\bthe ([A-Z]\w*(?: (?:and )?[A-Z]\w*)*)(?:'s)? side ?bar\b/g), rules = said(/Rules\W* tab of (.{1,40})/g);
    wrong.push(...[
      ...names.filter((name) => !titles.includes(name)),
      ...rules.filter((where) => !where.startsWith(`the ${title} side bar`)),
      ...said(/(Agentic Development(?!(?: \*)? Skill Pack).{0,20})/g),
    ].map((x) => `${f}: ${x}`));
    for (const name of names) named.add(name);
    if (rules.length) sent.add(f);
  }
  assert.deepStrictEqual(wrong, []);
  const say = ['README.md', 'parts/teams/README.md', 'parts/agents/src/ruleLines.js', ...['email', 'jira', 'pull-requests', 'teams'].map((p) => `parts/${p}/src/switches.js`), 'skills/agentic-works-todo/SKILL.md'];
  assert.deepStrictEqual([say.filter((f) => !sent.has(f)), ['Repos', 'Teams'].filter((name) => !named.has(name))], [[], []], 'the scan sees those that say it');
  assert.ok(JSON.stringify(pkg.contributes.configuration).includes(`Sessions are tabs inside the ${title} sidebar.`), 'and the setting that puts chats there');
});

// An agent tab's title bar has one icon for a new tab and for the sessions to go back to, the + (Sean, 2026-12-23, of the +
// and the clock: "can we merge into one icon?"); Sessions… is in its … menu, and in the Command Palette
test("an agent tab's title bar has the + and no Sessions… icon, which is in its … menu", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const at = (command) => pkg.contributes.menus['editor/title'].filter((m) => m.command === command).map((m) => m.group);
  assert.deepStrictEqual([at('perch.new'), at('perch.sessions')], [['navigation@1'], ['1_new@4']]);
  assert.ok(!(pkg.contributes.menus.commandPalette || []).some((m) => m.command === 'perch.sessions' && m.when === 'false'));
});

// A chat that runs in another window has a tab of a type of its own here (note 225): its +, its … menu and its Rename…
// are those of this window's own chats, but there is no side bar to move it to
test("a chat's tab offers the same whichever window runs the chat, but for the move to the side bar", () => {
  const { menus } = buildManifest(root).contributes, perchs = (menu) => menus[menu].filter((e) => /^perch\./.test(e.command));
  // the part's commands that a menu offers while these context keys have these values: its conditions are asked, not
  // compared. One on a key with no value here, such as a setting, counts as met
  const offered = (menu, keys) => perchs(menu).filter(({ when }) => /^[^(]+ && \((.+)\)$/.exec(when)[1].split(' && ').every((condition) => {
    const [, key, how, value] = /^(\S+) (==|=~) .(.+).$/.exec(condition) || [];
    return !(key in keys) || (how === '==' ? keys[key] === value : new RegExp(value).test(keys[key]));
  })).map((e) => e.command).sort();
  const inFront = (activeWebviewPanelId) => offered('editor/title', { activeWebviewPanelId });
  const clicked = (type) => offered('editor/title/context', { resourceScheme: 'webview-panel', resourcePath: `webview-panel/webview-${type}-1f0e` });
  const both = ['perch.continueInClaude', 'perch.continueInCodex', 'perch.handoff', 'perch.meter.refresh', 'perch.new', 'perch.newClaude', 'perch.newClaudeGateway',
    'perch.newCodex', 'perch.refreshModels', 'perch.renameTab', 'perch.sessions', 'perch.setTopic'];
  assert.deepStrictEqual(inFront('perch.session'), [...both, 'perch.moveToSidebar'].sort());
  assert.deepStrictEqual(inFront('perch.shared'), both);
  for (const type of ['perch.session', 'perch.shared']) assert.deepStrictEqual(clicked(type), ['perch.renameClickedTab'], type);
  for (const type of ['perch.permissions', 'perch.sharedPermissions', 'perch.sessions', 'perch-shared', 'a.perch.shared', 'gannet.repo']) {
    assert.deepStrictEqual([inFront(type), clicked(type)], [[], []], type);
  }
});

// The Sessions view's Connections button (note 110): the Agents part's own command, which opens Agentic Works' page at
// the Claude row; shown only while the part has found Agentic Works' command, just before Settings, never in the palette
test('the agents sidebar links to the Connections page while Agentic Works is there', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const on = 'config.agenticWorks.agents.enabled && !agenticWorks.agents.failed && !agenticWorks.off';
  assert.deepStrictEqual(pkg.contributes.commands.filter((c) => c.command === 'perch.connections'), [{ command: 'perch.connections', title: 'Connections', icon: '$(plug)' }]);
  assert.deepStrictEqual(pkg.contributes.menus['view/title'].filter((e) => e.command === 'perch.connections'), [
    { command: 'perch.connections', when: `${on} && (view == perch.main && perch.connectionsPage)`, group: 'navigation@98' },
  ]);
  assert.deepStrictEqual(pkg.contributes.menus.commandPalette.filter((e) => e.command === 'perch.connections'), [{ command: 'perch.connections', when: `${on} && (false)` }], 'hidden: Agentic Works: Connections is in the palette');
  const bar = pkg.contributes.menus['view/title'].filter((e) => /view == perch\.main/.test(e.when) && /^navigation/.test(e.group || ''));
  // the + first, just left of Connections (Sean, 2026-12-12: "why can't we just have a + icon next to the connection icon on the title?")
  assert.deepStrictEqual(bar.map((e) => e.command), ['perch.newInSidebar', 'perch.connections', 'agenticWorks.openSettings'], 'New tab, then Connections, then Settings');
});

let failed = 0;
for (const { name, fn } of tests) {
  try {
    fn();
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}: ${e.message}`);
  }
}
if (failed) {
  console.log(`manifest.test.js: ${failed}/${tests.length} failed`);
  process.exit(1);
}
console.log(`manifest.test.js passed (${tests.length} tests)`);
