'use strict';
// A fake vscode module, installed for require('vscode'), so Agentic Works' loader runs without VS Code. It records what
// Agentic Works does: context keys, error messages, the output channel, registered commands and webview serializers, setting
// writes; tests set ui.config (and ui.inspect for the scopes a value is set at) and call ui.changeConfig(keys) to fire
// onDidChangeConfiguration, and ui.restorePanel(viewType) to have VS Code bring back a tab of that type. Webview panels
// Agentic Works opens are in ui.panels (each with .posted, the messages sent to its page, and .receive(m), a message from the
// page, resolving once the host's listeners have; made in front, active and visible, and .setActive(on) puts it in front
// or behind another tab, firing onDidChangeViewState); env.openExternal goes to ui.opened, the clipboard to ui.clipboard.
// Tree views are in ui.trees, by id, and .show(on) shows or hides one. The folder is trusted; ui.distrust() before a start
// makes it one VS Code doesn't trust, ui.grantTrust() is its Trust button, and ui.changeExtensions() is VS Code turning
// another extension on or off.
const Module = require('module');
const os = require('os');
const path = require('path');
const origLoad = Module._load;

class Emitter {
  constructor() { this.fns = []; this.event = (fn) => { this.fns.push(fn); return { dispose: () => { this.fns = this.fns.filter((f) => f !== fn); } }; }; }
  fire(x) { for (const f of [...this.fns]) f(x); }
}

function install() {
  // Never the engineer's own home: Agentic Works writes there as it starts, and a test without a home of its own left
  // "Teams off" and "Jira off" among their choices (2026-12-23)
  if (!os.homedir().startsWith(os.tmpdir() + path.sep)) throw new Error('a test that starts Agentic Works needs a home of its own: set process.env.HOME to a new temp folder first');
  process.env.AGENTIC_WORKS_TEST_HARNESS_STRICT_GH = '1';   // Agentic Works then refuses to start without a stubbed ghLogins (never this machine's gh)
  const ui = { config: {}, contexts: {}, errors: [], out: [], shown: 0, commands: {}, errorChoice: undefined, failSetContext: 0, serializers: {}, inspect: {}, updates: [], reads: [], failUpdate: null, sent: [], asyncSetContext: false, applied: Promise.resolve(), panels: [], opened: [], clipboard: [], channels: [] };
  const configChange = new Emitter();
  const terminalClose = new Emitter();
  // a terminal closing, as when its shell exits; closeListeners: how many onDidCloseTerminal listeners are left
  ui.closeTerminal = (t) => terminalClose.fire(t);
  ui.closeListeners = () => terminalClose.fns.length;
  // a command ending in a terminal with shell integration (exitCode undefined: integration couldn't tell)
  const executionEnd = new Emitter();
  ui.endExecution = (terminal, exitCode) => executionEnd.fire({ terminal, exitCode });
  ui.endListeners = () => executionEnd.fns.length;
  ui.changeConfig = (keys) => configChange.fire({ affectsConfiguration: (s) => keys.some((k) => k === s || k.startsWith(s + '.')) });
  const trustGranted = new Emitter();
  const extensionsChange = new Emitter();
  ui.trees = {};
  ui.distrust = () => { vscode.workspace.isTrusted = false; };
  ui.grantTrust = () => { vscode.workspace.isTrusted = true; trustGranted.fire(); };
  ui.changeExtensions = () => extensionsChange.fire();
  const Uri = {
    parse: (s) => ({ scheme: String(s).split(':')[0], toString: () => String(s) }),
    file: (p) => ({ fsPath: p, path: p, scheme: 'file', toString: () => 'file://' + p }),
    // keeps the scheme and authority of `u`, as the real one does (a remote window's extension URI is no file: URI)
    joinPath: (u, ...parts) => {
      const p = path.posix.join(u.path, ...parts);
      return { ...u, path: p, fsPath: path.join(u.fsPath, ...parts), toString: () => `${u.scheme}://${u.authority || ''}${p}` };
    },
  };
  // a tab VS Code brings back: handed to the serializer registered for its type, as after a window reload
  ui.restorePanel = (viewType, state) => {
    const panel = { viewType, disposed: false, dispose() { this.disposed = true; } };
    const z = ui.serializers[viewType];
    if (z) z.deserializeWebviewPanel(panel, state);
    return panel;
  };
  const vscode = {
    Uri, EventEmitter: Emitter,
    ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
    ViewColumn: { Active: -1, Beside: -2, One: 1 },
    UIKind: { Desktop: 1, Web: 2 },
    env: {
      uiKind: 1, remoteName: undefined, appRoot: '/usr/share/code/resources/app',   // a window of a VS Code on this computer
      openExternal: async (uri) => { ui.opened.push(String(uri)); return true; },
      clipboard: { writeText: async (t) => { ui.clipboard.push(t); } },
    },
    window: {
      createWebviewPanel: (viewType, title, column, options) => {
        const received = [];
        const disposed = new Emitter();
        const viewState = new Emitter();
        const panel = {
          viewType, title, column, viewColumn: column, options, disposed: false, revealed: 0, posted: [], active: true, visible: true,
          webview: {
            html: '', cspSource: 'vscode-resource:',
            postMessage: async (m) => { panel.posted.push(JSON.parse(JSON.stringify(m))); return true; },
            onDidReceiveMessage: (fn) => { received.push(fn); return { dispose() { const i = received.indexOf(fn); if (i >= 0) received.splice(i, 1); } }; },
          },
          reveal(...a) { panel.revealed++; panel.reveals = (panel.reveals || []).concat([a]); },
          onDidDispose: disposed.event,
          onDidChangeViewState: viewState.event,
          // in front (true), or behind another tab (false), as VS Code tells the panel's host
          setActive(on) { panel.active = !!on; panel.visible = !!on; viewState.fire({ webviewPanel: panel }); },
          dispose() { if (panel.disposed) return; panel.disposed = true; disposed.fire(); },
          receive: (m) => Promise.all(received.map((fn) => fn(m))),
        };
        ui.panels.push(panel);
        return panel;
      },
      // a channel that has been disposed of throws, as VS Code's does
      createOutputChannel: (name) => {
        let closed = false;
        const open = () => { if (closed) throw new Error('Channel has been closed'); };
        ui.channels.push(name);
        return { name, appendLine(l) { open(); ui.out.push(l); }, show() { open(); ui.shown++; }, dispose() { closed = true; } };
      },
      onDidCloseTerminal: terminalClose.event,
      onDidEndTerminalShellExecution: executionEnd.event,
      createTerminal: (opts) => {
        const t = { ...opts, sent: [], shown: false, disposed: false, show() { t.shown = true; }, sendText(x) { t.sent.push(x); }, dispose() { t.disposed = true; } };
        (ui.terminals = ui.terminals || []).push(t);
        return t;
      },
      // ui.infoChoice: the button picked (or a function of the message and buttons); undefined, as dismissed
      showInformationMessage: (m, ...items) => {
        (ui.infos = ui.infos || []).push(m);
        return Promise.resolve(typeof ui.infoChoice === 'function' ? ui.infoChoice(m, items) : ui.infoChoice);
      },
      showErrorMessage: (m, ...items) => { ui.errors.push({ message: m, items }); return Promise.resolve(ui.errorChoice); },
      // ui.warningChoice: as infoChoice
      showWarningMessage: (m, ...items) => {
        (ui.warnings = ui.warnings || []).push({ message: m, items });
        return Promise.resolve(typeof ui.warningChoice === 'function' ? ui.warningChoice(m, items) : ui.warningChoice);
      },
      createTreeView: (id, options) => {
        const visibility = new Emitter();
        const tree = {
          id, options, title: undefined, visible: false, disposed: false,
          onDidChangeVisibility: visibility.event,
          show(on) { tree.visible = on; visibility.fire({ visible: on }); },
          dispose() { tree.disposed = true; },
        };
        ui.trees[id] = tree;
        return tree;
      },
      registerWebviewPanelSerializer: (viewType, z) => {
        if (ui.serializers[viewType]) throw new Error(`A serializer for '${viewType}' is already registered`);
        ui.serializers[viewType] = z;
        return { dispose() { if (ui.serializers[viewType] === z) delete ui.serializers[viewType]; } };
      },
    },
    commands: {
      registerCommand: (id, fn) => {
        if (ui.commands[id]) throw new Error(`command '${id}' already exists`);
        ui.commands[id] = fn;
        return { dispose() { if (ui.commands[id] === fn) delete ui.commands[id]; } };
      },
      executeCommand: async (id, ...a) => {
        if (id === 'setContext') {
          if (ui.failSetContext > 0) { ui.failSetContext--; throw new Error('setContext failed'); }
          ui.sent.push([a[0], a[1]]);
          if (!ui.asyncSetContext) { ui.contexts[a[0]] = a[1]; return undefined; }
          // as across the process boundary: applied a turn later, in the order sent
          ui.applied = ui.applied.then(() => new Promise((r) => setImmediate(r))).then(() => { ui.contexts[a[0]] = a[1]; });
          return ui.applied;
        }
        if (!ui.commands[id]) throw new Error(`command '${id}' not found`);
        return ui.commands[id](...a);
      },
    },
    workspace: {
      getConfiguration: (section) => ({
        get: (key, dflt) => {
          const full = section ? `${section}.${key}` : key;
          ui.reads.push(full);
          return full in ui.config ? ui.config[full] : dflt;
        },
        inspect: (key) => {
          const full = section ? `${section}.${key}` : key;
          ui.reads.push(full);
          return ui.inspect[full] || { globalValue: ui.config[full] };
        },
        // records the write, then changes the value and tells the listeners, as the real one does
        update: async (key, value, target) => {
          const full = section ? `${section}.${key}` : key;
          if (ui.failUpdate) throw new Error(ui.failUpdate);
          ui.updates.push([full, value, target]);
          delete ui.inspect[full];
          if (value === undefined) delete ui.config[full]; else ui.config[full] = value;   // undefined: the default holds
          ui.changeConfig([full]);
        },
      }),
      onDidChangeConfiguration: configChange.event,
      isTrusted: true,
      onDidGrantWorkspaceTrust: trustGranted.event,
    },
    extensions: { onDidChange: extensionsChange.event, getExtension: () => undefined },
  };
  Module._load = function (request, ...rest) {
    if (request === 'vscode') return vscode;
    return origLoad.call(this, request, ...rest);
  };
  ui.vscode = vscode;
  return ui;
}

module.exports = { install, Emitter };
