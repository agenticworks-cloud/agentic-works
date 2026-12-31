'use strict';
// A fake vscode module, installed for require('vscode'), so host tests run without VS Code. It records what the
// extension does: registered providers, commands, panels and the messages posted to them.
const Module = require('module');
const origLoad = Module._load;

class Emitter {
  constructor() { this.fns = []; this.event = (fn) => { this.fns.push(fn); return { dispose: () => { this.fns = this.fns.filter((f) => f !== fn); } }; }; }
  fire(x) { for (const f of [...this.fns]) f(x); }
}

function fakeWebview() {
  const recv = new Emitter();
  return {
    html: '', options: {}, cspSource: 'vscode-resource:', posted: [],
    postMessage(m) { this.posted.push(JSON.parse(JSON.stringify(m))); return Promise.resolve(true); },
    onDidReceiveMessage: recv.event, _receive: (m) => recv.fire(m),
    asWebviewUri: (u) => u,
  };
}

function install() {
  const ui = { providers: {}, panels: [], commands: {}, executed: [], opened: [], focused: true, config: {}, out: [], watchers: [], infos: [], picks: [], copied: [], sessions: [], inputs: [], inputBoxes: [], updates: [], extraCommands: [] };
  ui.treeViews = {};   // by id, the last made: the tests read a view's badge
  ui.serializers = {};
  ui.allPanels = [];   // every panel made, also one a test has since taken out of ui.panels: for an afterEach to close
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
    file: (p, query = '') => ({ fsPath: p, path: p, scheme: 'file', query, toString: () => 'file://' + p + (query ? '?' + query : ''), with: (c) => Uri.file(p, c.query === undefined ? query : c.query) }),
    joinPath: (u, ...parts) => Uri.file(require('path').join(u.fsPath, ...parts)),
    parse: (s) => ({ toString: () => s, scheme: s.split(':')[0] }),
  };
  function createWebviewPanel(viewType, title, column, options) {
    const disposed = new Emitter(), viewState = new Emitter();
    const panel = {
      viewType, title, options, webview: fakeWebview(), visible: true, active: true, disposed: false, revealed: 0,
      // ui.panelTabs: a panel has a tab, told of as VS Code does (test/oneTabPerKind.js); without it, a panel has none
      reveal() { this.revealed++; if (ui.panelTabs) { ui.panelTabs.shown(this); return; } this.visible = true; this.active = true; viewState.fire({ webviewPanel: this }); },
      dispose() { if (this.disposed) return; this.disposed = true; disposed.fire(); if (ui.panelTabs) ui.panelTabs.gone(this); },
      onDidDispose: disposed.event, onDidChangeViewState: viewState.event,
      _setView(visible, active) { this.visible = visible; this.active = active; viewState.fire({ webviewPanel: this }); },
    };
    ui.panels.push(panel); ui.allPanels.push(panel);
    if (ui.panelTabs) ui.panelTabs.made(panel, column);
    return panel;
  }
  const vscode = {
    Uri, EventEmitter: Emitter, ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
    ViewColumn: { Active: -1, One: 1, Two: 2 },
    window: {
      // ui.sure: as Agentic Works says it to its parts (note 150); VS Code's own word has none
      get state() { return { focused: ui.focused, ...(ui.sure === undefined ? {} : { sure: ui.sure }) }; },
      onDidChangeWindowState: windowState.event,
      registerWebviewViewProvider: (id, provider) => { ui.providers[id] = provider; return { dispose() {} }; },
      // ui.serializers: by view type; ui.serializer: the conversation tabs', as the tests before the Calendar tab read it
      registerWebviewPanelSerializer: (id, s) => { ui.serializers[id] = s; if (id === 'chirp.conversation') ui.serializer = s; return { dispose() {} }; },
      createTreeView: (id, options) => { const view = { id, options, badge: undefined, dispose() {} }; ui.treeViews[id] = view; return view; },
      createWebviewPanel,
      tabGroups,
      createOutputChannel: () => ({ appendLine: (l) => ui.out.push(l), dispose() {} }),
      showErrorMessage: (m) => { ui.out.push('error: ' + m); },
      showWarningMessage: (m) => { ui.out.push('warning: ' + m); },
      // ui.answerInfo(message, buttons): the button picked (undefined: dismissed)
      showInformationMessage: async (m, ...items) => { ui.infos.push(m); return ui.answerInfo ? ui.answerInfo(m, items) : undefined; },
      // ui.picks: the lists offered; ui.answerPick(items): the one picked (undefined: cancelled)
      showQuickPick: async (items) => { ui.picks.push(items); return ui.answerPick ? ui.answerPick(items) : undefined; },
      // ui.inputs: the answers, in order (undefined: Escape); each box's options are kept, and its check must pass
      showInputBox: async (o) => { ui.inputBoxes.push(o); const a = ui.inputs.shift(); if (a !== undefined && o.validateInput && o.validateInput(a)) throw new Error('the box would refuse ' + a); return a; },
    },
    commands: {
      registerCommand: (id, fn) => { ui.commands[id] = fn; return { dispose() {} }; },
      // ui.lazyCommands: another extension's, registered (and listed) only once one of them is run, as an extension
      // activated onCommand is; the companion's commands, unknown, fail as VS Code's do
      executeCommand: async (id, ...a) => {
        ui.executed.push([id, ...a]);
        if (ui.lazyCommands && ui.lazyCommands[id]) { Object.assign(ui.commands, ui.lazyCommands); ui.lazyCommands = null; }
        if (!ui.commands[id] && id.startsWith('_agenticWorks.notify.')) throw new Error(`command '${id}' not found`);
        return ui.commands[id] ? ui.commands[id](...a) : undefined;
      },
      // ui.extraCommands: commands of other extensions (the root's agenticWorks.*), listed but not run here
      getCommands: async () => [...ui.extraCommands, ...Object.keys(ui.commands)],
    },
    extensions: { onDidChange: extensionsChange.event },
    workspace: {
      getConfiguration: (section) => ({
        get: (k, d) => { const v = ui.config[(section ? section + '.' : '') + k]; return v === undefined ? d : v; },
        update: async (k, v, target) => { const key = (section ? section + '.' : '') + k; ui.updates.push([key, v, target]); ui.setConfig(key, v); },
      }),
      onDidChangeConfiguration: configChange.event,
    },
    authentication: { getSession: async (provider, scopes, options) => { ui.sessions.push({ provider, scopes, options }); return ui.session(scopes, options); } },
    env: { openExternal: async (u) => { ui.opened.push(u.toString()); return true; }, clipboard: { writeText: async (t) => { ui.copied.push(t); } } },
  };
  Module._load = function (request, ...rest) { return request === 'vscode' ? vscode : origLoad.call(this, request, ...rest); };
  /** A webview tab ({ label, viewType }, prefixed as VS Code reports it), e.g. one restored after a reload that has no page yet. */
  ui.openTab = ({ label, viewType }) => {
    const t = { label, input: { viewType: 'mainThreadWebview-' + viewType }, group: group0, isActive: false };
    group0.tabs.push(t);
    tabChange.fire({ opened: [t], closed: [], changed: [] });
    return t;
  };
  ui.closeTab = (t) => { group0.tabs = group0.tabs.filter((x) => x !== t); tabChange.fire({ opened: [], closed: [t], changed: [] }); };
  ui.resetTabs = () => { group0.tabs = []; };
  /** Another extension came or went: ui.extraCommands changed. */
  ui.fireExtensionsChange = () => extensionsChange.fire();
  ui.setFocus = (f, sure) => { Object.assign(ui, { focused: f, sure }); windowState.fire(vscode.window.state); };
  ui.setConfig = (key, value) => { ui.config[key] = value; configChange.fire({ affectsConfiguration: (sec) => key === sec || key.startsWith(sec + '.') }); };
  /** Shows the sidebar: resolves the registered view provider with a fake view. view._setVisible(v) hides or shows it. */
  ui.resolveSidebar = () => {
    const visibility = new Emitter();
    const view = { webview: fakeWebview(), badge: undefined, visible: true, show() {}, onDidChangeVisibility: visibility.event, onDidDispose: () => ({ dispose() {} }),
      _setVisible(v) { this.visible = v; visibility.fire(); } };
    ui.providers['chirp.sidebar'].resolveWebviewView(view, {}, {});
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

module.exports = { install, memento, secrets, Emitter };
