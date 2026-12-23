'use strict';
// A fake vscode module, installed for require('vscode'), so host tests run without VS Code. It records what the
// extension does: registered providers, commands, context keys, trees, panels and the messages posted to them.
// Teams' stub, plus the tree pieces of the Repos part's and MarkdownString as the Agents part's has it.
const Module = require('module');
const origLoad = Module._load;

class Emitter {
  constructor() { this.fns = []; this.event = (fn) => { this.fns.push(fn); return { dispose: () => { this.fns = this.fns.filter((f) => f !== fn); } }; }; }
  fire(x) { for (const f of [...this.fns]) f(x); }
}

class TreeItem { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } }
class ThemeIcon { constructor(id, color) { this.id = id; this.color = color; } }
ThemeIcon.File = new ThemeIcon('file');
ThemeIcon.Folder = new ThemeIcon('folder');

function fakeWebview() {
  const recv = new Emitter();
  return {
    // loads: where in posted the page said it was ready (a page loaded again, which has none of what came before)
    html: '', options: {}, cspSource: 'vscode-resource:', posted: [], loads: [],
    postMessage(m) { this.posted.push(JSON.parse(JSON.stringify(m))); return Promise.resolve(true); },
    onDidReceiveMessage: recv.event,
    _receive(m) { if (m && m.type === 'ready') this.loads.push(this.posted.length); recv.fire(m); },
    asWebviewUri: (u) => u,
  };
}

/** The address VS Code opens for a Uri parsed from `s` (1.94 to 1.148, checked against the vscode-uri package): it
 *  decodes the query and the fragment, then its opener writes them out again with only `?` and `#` encoded, and puts
 *  the whole through encodeURI. So an address inside a query, as Outlook's Safe Links writes one, comes out with its
 *  `?` as `%253F`, and a `%2B` comes out a `+`. A string it opens as given. The paths in these tests have no `%`. */
function openedFromUri(s) {
  const [, head, query, fragment] = /^([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/.exec(s);
  const decode = (x) => { try { return decodeURIComponent(x); } catch (_) { return x; } };
  const minimal = (x) => x.replace(/\?/g, '%3F').replace(/#/g, '%23');
  return encodeURI(head + (query ? '?' + minimal(decode(query)) : '') + (fragment ? '#' + decode(fragment) : ''));
}

// A guard: a test that forgets to inject a folder (configDir, cacheDir) lands in a temp home, never the real one. Every
// default folder of the part is under os.homedir(), which is $HOME. Set when the stub is loaded, before any activation.
const guardHome = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'pigeon-home-'));
process.env.HOME = guardHome;
process.on('exit', () => { try { require('fs').rmSync(guardHome, { recursive: true, force: true }); } catch (_) { /* gone */ } });

function install() {
  const ui = { providers: {}, providerOptions: {}, panels: [], commands: {}, executed: [], opened: [], focused: true, config: {}, out: [], watchers: [], infos: [], copied: [], sessions: [], inputs: [], inputBoxes: [], picks: [], updates: [], extraCommands: [], contexts: {}, trees: [], scopes: {}, progress: [] };
  const configChange = new Emitter();
  // the editor's Microsoft provider: ui.session(scopes, options) answers getSession; calls are recorded
  ui.session = () => undefined;
  const windowState = new Emitter();
  const extensionsChange = new Emitter();
  // the editor's tabs: one group; ui.openTab / ui.closeTab change it and fire onDidChangeTabs
  const tabChange = new Emitter();
  const group0 = { viewColumn: 1, isActive: true, tabs: [], activeTab: null };
  // close(tabs): as VS Code's, which closes them as the user would
  const tabGroups = { all: [group0], activeTabGroup: group0, onDidChangeTabs: tabChange.event,
    close: async (tabs) => { for (const t of [].concat(tabs)) ui.closeTab(t); return true; } };
  const Uri = {
    file: (p, query = '') => ({ fsPath: p, path: p, scheme: 'file', query, with: (c) => Uri.file(p, c.query !== undefined ? c.query : query), toString: () => 'file://' + p + (query ? '?' + query : '') }),
    joinPath: (u, ...parts) => Uri.file(require('path').join(u.fsPath, ...parts)),
    parse: (s) => ({ toString: () => s, scheme: s.split(':')[0] }),
  };
  function createWebviewPanel(viewType, title, column, options) {
    const disposed = new Emitter(), viewState = new Emitter();
    const panel = {
      viewType, title, options, webview: fakeWebview(), visible: true, active: true, disposed: false, revealed: 0,
      reveal() { this.revealed++; this.visible = true; this.active = true; viewState.fire({ webviewPanel: this }); },
      dispose() {
        if (this.disposed) return;
        this.disposed = true;
        if (this.tab && this.tab.group.tabs.includes(this.tab)) ui.closeTab(this.tab);
        disposed.fire();
      },
      onDidDispose: disposed.event, onDidChangeViewState: viewState.event,
      _setView(visible, active) { this.visible = visible; this.active = active; viewState.fire({ webviewPanel: this }); },
    };
    // ui.panelTabs: the panel gets its tab as VS Code gives one, a tick later, in its column's group (ui.panelColumn, else
    // the active group's), the active tab there; and its viewColumn. Off (the default), a panel has neither, as before.
    if (ui.panelTabs) {
      const want = typeof column === 'number' ? column : column && typeof column.viewColumn === 'number' ? column.viewColumn : -1;
      panel.viewColumn = want > 0 ? want : (ui.panelColumn || tabGroups.activeTabGroup.viewColumn);
      setTimeout(() => {
        if (panel.disposed) return;
        const group = tabGroups.all.find((g) => g.viewColumn === panel.viewColumn) || tabGroups.activeTabGroup;
        panel.tab = ui.openTab({ label: panel.title, viewType, group, isActive: true });
        panel.tab.panel = panel;
      }, 0);
    }
    ui.panels.push(panel);
    return panel;
  }
  const vscode = {
    Uri, EventEmitter: Emitter, TreeItem, ThemeIcon, TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    MarkdownString: class { constructor(v) { this.value = v || ''; } appendMarkdown(v) { this.value += v; return this; } appendText(v) { this.value += v; return this; } appendCodeblock(v) { this.value += '\n```\n' + v + '\n```\n'; return this; } },
    ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
    ViewColumn: { Active: -1, One: 1, Two: 2 },
    window: {
      // a tree view, on screen from the start; its record's setVisible, expand and collapse do what VS Code would
      createTreeView: (id, o) => {
        const shown = new Emitter(), expanded = new Emitter(), collapsed = new Emitter();
        const view = {
          badge: undefined, message: undefined, visible: true, dispose() {},
          onDidChangeVisibility: shown.event, onDidExpandElement: expanded.event, onDidCollapseElement: collapsed.event,
        };
        ui.trees.push({ id, provider: o.treeDataProvider, view,
          setVisible: (v) => { view.visible = v; shown.fire({ visible: v }); },
          expand: (element) => expanded.fire({ element }), collapse: (element) => collapsed.fire({ element }) });
        return view;
      },
      // each progress line's options are kept in ui.progress
      withProgress: (options, task) => { ui.progress.push(options); return task({ report() {} }); },
      get state() { return { focused: ui.focused }; },
      onDidChangeWindowState: windowState.event,
      registerWebviewViewProvider: (id, provider, options) => { ui.providers[id] = provider; ui.providerOptions[id] = options; return { dispose() {} }; },
      registerWebviewPanelSerializer: (id, s) => { ui.serializer = s; return { dispose() {} }; },
      createWebviewPanel,
      tabGroups,
      createOutputChannel: () => ({ appendLine: (l) => ui.out.push(l), dispose() {} }),
      showErrorMessage: (m) => { ui.out.push('error: ' + m); },
      // ui.answerWarning(message, rest): the button picked (undefined: Cancel or Escape)
      showWarningMessage: (m, ...rest) => { ui.out.push('warning: ' + m); return ui.answerWarning ? ui.answerWarning(m, rest) : undefined; },
      // each quick pick's items and options are kept in ui.picks; ui.answerPick(items): the one picked (undefined: Escape)
      showQuickPick: async (items, o) => { ui.picks.push({ items, o }); return ui.answerPick ? ui.answerPick(items) : undefined; },
      // ui.answerInfo(message, buttons): the button picked (undefined: dismissed)
      showInformationMessage: async (m, ...items) => { ui.infos.push(m); return ui.answerInfo ? ui.answerInfo(m, items) : undefined; },
      // ui.inputs: the answers, in order (undefined: Escape); each box's options are kept, and its check must pass
      showInputBox: async (o) => { ui.inputBoxes.push(o); const a = ui.inputs.shift(); if (a !== undefined && o.validateInput && o.validateInput(a)) throw new Error('the box would refuse ' + a); return a; },
    },
    commands: {
      registerCommand: (id, fn) => { ui.commands[id] = fn; return { dispose() {} }; },
      executeCommand: async (id, ...a) => {
        ui.executed.push([id, ...a]);
        if (id === 'setContext') { ui.contexts[a[0]] = a[1]; return undefined; } return ui.commands[id] ? ui.commands[id](...a) : undefined; },
      // ui.extraCommands: commands of other extensions (the root's agenticWorks.*), listed but not run here
      getCommands: async () => [...ui.extraCommands, ...Object.keys(ui.commands)],
    },
    extensions: { onDidChange: extensionsChange.event },
    workspace: {
      getConfiguration: (section) => ({
        get: (k, d) => { const v = ui.config[(section ? section + '.' : '') + k]; return v === undefined ? d : v; },
        // ui.scopes[key] = { defaultValue, globalValue, workspaceValue } is what inspect answers; update changes it
        inspect: (k) => ui.scopes[(section ? section + '.' : '') + k],
        update: async (k, v, target) => {
          const key = (section ? section + '.' : '') + k;
          ui.updates.push([key, v, target]);
          const sc = ui.scopes[key];
          if (sc) {
            sc[target === 2 ? 'workspaceValue' : 'globalValue'] = v;
            v = [sc.workspaceValue, sc.globalValue, sc.defaultValue].find((x) => x !== undefined);
          }
          ui.setConfig(key, v);
        },
      }),
      onDidChangeConfiguration: configChange.event,
    },
    authentication: { getSession: async (provider, scopes, options) => { ui.sessions.push({ provider, scopes, options }); return ui.session(scopes, options); } },
    env: {
      openExternal: async (u) => {
        ui.opened.push(typeof u === 'string' ? u : openedFromUri(u.toString()));
        return true;
      },
      clipboard: { writeText: async (t) => { ui.copied.push(t); } },
    },
  };
  Module._load = function (request, ...rest) { return request === 'vscode' ? vscode : origLoad.call(this, request, ...rest); };
  /** A webview tab ({ label, viewType }, prefixed as VS Code reports it), e.g. one restored after a reload that has no page yet. */
  // group (default: the first) and isActive (the group's tab in front: the others there are no longer) are optional
  ui.openTab = ({ label, viewType, group = group0, isActive = false }) => {
    const t = { label, input: { viewType: 'mainThreadWebview-' + viewType }, group, isActive };
    if (isActive) { for (const x of group.tabs) x.isActive = false; group.activeTab = t; }
    group.tabs.push(t);
    tabChange.fire({ opened: [t], closed: [], changed: [] });
    return t;
  };
  // closed as the user would: a panel's tab takes its panel with it
  ui.closeTab = (t) => {
    const g = t.group || group0;
    g.tabs = g.tabs.filter((x) => x !== t);
    tabChange.fire({ opened: [], closed: [t], changed: [] });
    if (t.panel && !t.panel.disposed) t.panel.dispose();
  };
  /** Another editor group, at viewColumn; ui.resetTabs takes it away. */
  ui.addGroup = (viewColumn) => { const g = { viewColumn, isActive: false, tabs: [], activeTab: null }; tabGroups.all.push(g); return g; };
  ui.resetTabs = () => { group0.tabs = []; tabGroups.all = [group0]; tabGroups.activeTabGroup = group0; ui.panelTabs = false; ui.panelColumn = undefined; };
  /** Another extension came or went: ui.extraCommands changed. */
  ui.fireExtensionsChange = () => extensionsChange.fire();
  ui.setFocus = (f) => { ui.focused = f; windowState.fire({ focused: f }); };
  ui.setConfig = (key, value) => { ui.config[key] = value; configChange.fire({ affectsConfiguration: (sec) => key === sec || key.startsWith(sec + '.') }); };
  /** Shows the sidebar: resolves the registered view provider with a fake view. */
  ui.resolveSidebar = () => {
    const view = { webview: fakeWebview(), badge: undefined, visible: true, show() {}, onDidChangeVisibility: () => ({ dispose() {} }), onDidDispose: () => ({ dispose() {} }) };
    ui.providers['chirp.sidebar'].resolveWebviewView(view, {}, {});
    ui.view = view;
    return view;
  };
  /** Shows the sidebar: resolves the registered view provider (default the list) with a fake view; returns that view.
   *  `view._setVisible(v)` hides or shows it, as VS Code does when another sidebar opens. */
  ui.resolveSidebar = (id = 'pigeon.list') => {
    const shown = new Emitter();
    const view = { webview: fakeWebview(), badge: undefined, visible: true, show() {}, onDidChangeVisibility: shown.event, onDidDispose: () => ({ dispose() {} }),
      _setVisible(v) { view.visible = v; shown.fire(); } };
    ui.providers[id].resolveWebviewView(view, {}, {});
    ui.view = view;
    return view;
  };
  return { vscode, ui };
}

/** The editor's secret storage, shared by "windows" that use the same object. */
function secrets() {
  const m = new Map(); const ch = new Emitter();
  return { m, get: async (k) => m.get(k), store: async (k, v) => { m.set(k, v); ch.fire({ key: k }); }, delete: async (k) => { m.delete(k); ch.fire({ key: k }); }, onDidChange: ch.event };
}

// like VS Code's, update(key, undefined) deletes the key
function memento() { const m = new Map(); return { get: (k) => m.get(k), update: (k, v) => { if (v === undefined) m.delete(k); else m.set(k, JSON.parse(JSON.stringify(v))); return Promise.resolve(); } }; }

module.exports = { guardHome, install, memento, secrets, Emitter };
