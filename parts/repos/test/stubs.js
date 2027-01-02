'use strict';
// Shared test stubs: a fake vscode module, a fake memento and a fake process runner, so tests need no VS Code.
const Module = require('module');
const origLoad = Module._load;

function makeMemento(initial) {
  const m = new Map(Object.entries(initial || {}));
  return {
    get: (k, d) => (m.has(k) ? JSON.parse(JSON.stringify(m.get(k))) : d),
    update: (k, v) => { if (v === undefined) m.delete(k); else m.set(k, JSON.parse(JSON.stringify(v))); return Promise.resolve(); },
    keys: () => [...m.keys()],
    _dump: () => Object.fromEntries(m),
  };
}

/** Answers run(cmd, args) from a map keyed by "cmd arg arg…"; a value may be a function, or an Error to throw. */
function fakeRun(map) {
  const calls = [];
  const run = async (cmd, args = []) => {
    const key = [cmd, ...args].join(' ');
    calls.push(key);
    let v = map[key];
    if (typeof v === 'function') v = await v();
    if (v instanceof Error) throw v;
    if (v === undefined) return { code: 1, stdout: '', stderr: `no fake for: ${key}` };
    return Object.assign({ code: 0, stdout: '', stderr: '' }, v);
  };
  run.calls = calls;
  return run;
}

class EventEmitter {
  constructor() { this.listeners = []; this.event = (fn) => { this.listeners.push(fn); return { dispose: () => { this.listeners = this.listeners.filter((l) => l !== fn); } }; }; }
  fire(v) { for (const l of [...this.listeners]) l(v); }
  dispose() { this.listeners = []; }
}

class Uri {
  constructor(scheme, authority, path, query = '', fragment = '') { Object.assign(this, { scheme, authority, path, query, fragment }); }
  static file(p) { return new Uri('file', '', p); }
  static parse(s) {
    const m = /^([a-z][a-z0-9+.-]*):(?:\/\/([^/?#]*))?([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/i.exec(s);
    const dec = (x) => decodeURIComponent(x || '');
    return new Uri(m[1], dec(m[2]), dec(m[3]), dec(m[4]), dec(m[5]));
  }
  static from({ scheme, authority = '', path = '', query = '', fragment = '' }) { return new Uri(scheme, authority, path, query, fragment); }
  static joinPath(u, ...parts) { return new Uri(u.scheme, u.authority, require('path').posix.join(u.path, ...parts)); }
  get fsPath() { return this.path; }
  with(change) { return new Uri(change.scheme ?? this.scheme, change.authority ?? this.authority, change.path ?? this.path, change.query ?? this.query, change.fragment ?? this.fragment); }
  toString() {
    const enc = (p) => p.split('/').map(encodeURIComponent).join('/');
    return `${this.scheme}://${encodeURIComponent(this.authority)}${enc(this.path)}${this.query ? '?' + encodeURIComponent(this.query) : ''}${this.fragment ? '#' + encodeURIComponent(this.fragment) : ''}`;
  }
}

class FileSystemError extends Error {
  constructor(message, code) { super(message); this.code = code; }
  static FileNotFound(m) { return new FileSystemError(String(m || 'not found'), 'FileNotFound'); }
  static NoPermissions(m) { return new FileSystemError(String(m || 'no permissions'), 'NoPermissions'); }
  static Unavailable(m) { return new FileSystemError(String(m || 'unavailable'), 'Unavailable'); }
  static FileIsADirectory(m) { return new FileSystemError(String(m || 'is a directory'), 'FileIsADirectory'); }
}

class TreeItem { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } }
class Range {
  constructor(startLine, startCharacter, endLine, endCharacter) {
    this.start = { line: startLine, character: startCharacter };
    this.end = { line: endLine, character: endCharacter };
  }
}
// edits: renames only (what Rename… asks for); applyEdit does them on disk, as VS Code would
class WorkspaceEdit {
  constructor() { this.renames = []; }
  renameFile(from, to, opts) { this.renames.push({ from, to, opts }); }
}
// a glob of the file watcher: its base folder (a path, a Uri or a folder) and a pattern
class RelativePattern {
  constructor(base, pattern) {
    this.baseUri = typeof base === 'string' ? Uri.file(base) : base.uri || base;
    this.base = this.baseUri.fsPath;
    this.pattern = pattern;
  }
}
class ThemeIcon { constructor(id, color) { this.id = id; this.color = color; } }
class ThemeColor { constructor(id) { this.id = id; } }
ThemeIcon.File = new ThemeIcon('file');
ThemeIcon.Folder = new ThemeIcon('folder');

/**
 * A fake vscode module. opts.accounts: VS Code GitHub accounts [{ id, label }]; opts.tokens: { label: token };
 * opts.config: settings by full key; opts.folders: workspace folder paths (or a Uri of another file system); opts.documents: [{ path, dirty }] open in editors; opts.workspaceFile: a path or 'untitled';
 * opts.web: the window is in a browser;
 * opts.quickPick(items, o) and opts.inputBox answer those prompts.
 */
function fakeVscode(opts = {}) {
  const sessionsChanged = new EventEmitter();
  const configChanged = new EventEmitter();
  const foldersChanged = new EventEmitter();
  const config = Object.assign({ 'gannet.checkoutFolder': '~/github' }, opts.config || {});   // unset keys read as their defaults
  const rec = { quickPicks: [], inputBoxes: [], messages: [], opened: [], commands: new Map(), executed: [], providers: [], trees: [], webviews: [], folderUpdates: [], sessionCalls: [], configWrites: [], progress: [], edits: [], panels: [], serializers: {}, watchers: [], outputs: [] };
  /** A webview panel, as the PRs part's stub makes them: what is posted to it is kept; _send hands the host a message
   *  from the page and resolves when the host's handlers have. */
  function makePanel(viewType, title, showOptions, o = {}) {
    const disposed = new EventEmitter(), viewState = new EventEmitter();
    const handlers = [];
    const webview = {
      html: '', options: {}, cspSource: 'vscode-res:', posted: [],
      asWebviewUri: (u) => u,
      postMessage(m) { this.posted.push(JSON.parse(JSON.stringify(m))); return Promise.resolve(true); },
      onDidReceiveMessage: (fn) => { handlers.push(fn); return { dispose() { const i = handlers.indexOf(fn); if (i >= 0) handlers.splice(i, 1); } }; },
      _send: (m) => Promise.all(handlers.map((fn) => fn(m))),
    };
    return {
      viewType, title, showOptions, options: o, webview, iconPath: undefined, visible: true, active: true, disposed: false, revealed: 0,
      reveal() { this.revealed++; this.visible = true; this.active = true; viewState.fire({ webviewPanel: this }); },
      dispose() { if (this.disposed) return; this.disposed = true; disposed.fire(); },
      // another tab of its group taken (false) or this one again (true), as VS Code tells it
      _setVisible(v) { this.visible = v; this.active = v; viewState.fire({ webviewPanel: this }); },
      // this tab made active (true) or another editor (false), on screen all the same, as VS Code tells it
      _setActive(a) { this.active = a; viewState.fire({ webviewPanel: this }); },
      onDidDispose: disposed.event, onDidChangeViewState: viewState.event,
    };
  }
  const tabsChanged = new EventEmitter();
  const extensionsChanged = new EventEmitter();
  const windowState = new EventEmitter();
  let untold = null;   // what it has to tell of a change of the window's folders, until it does
  const vs = {
    _rec: rec, _config: config, _sessionsChanged: sessionsChanged,
    accounts: opts.accounts || [], tokens: opts.tokens || {},
    EventEmitter, Uri, RelativePattern, FileSystemError, TreeItem, ThemeIcon, ThemeColor, Range, WorkspaceEdit,
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    FileType: { Unknown: 0, File: 1, Directory: 2, SymbolicLink: 64 },
    ProgressLocation: { SourceControl: 1, Window: 10, Notification: 15 },
    ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
    ViewColumn: { Active: -1, Beside: -2, One: 1, Two: 2, Three: 3 },
    UIKind: { Desktop: 1, Web: 2 },
    authentication: {
      getAccounts: async (provider) => (provider === 'github' ? vs.accounts.slice() : []),
      getSession: async (provider, scopes, o = {}) => {
        rec.sessionCalls.push({ provider, scopes, opts: o });
        if (o.createIfNone) {
          const add = opts.addAccount;   // the account the sign-in "picks"
          if (!add) return undefined;
          if (!vs.accounts.some((a) => a.label === add.label)) vs.accounts.push(add);
          vs.tokens[add.label] = vs.tokens[add.label] || 'tok-' + add.label;
          return { accessToken: vs.tokens[add.label], account: add, scopes };
        }
        const acct = o.account || vs.accounts[0];
        if (!acct || !vs.tokens[acct.label]) return undefined;
        return { accessToken: vs.tokens[acct.label], account: acct, scopes };
      },
      onDidChangeSessions: sessionsChanged.event,
    },
    _foldersChanged: foldersChanged,
    _toldFolders: () => { const change = untold; untold = null; foldersChanged.fire(change); },
    // a file event (kind 'create' | 'change' | 'delete') on each live watcher whose base holds the path; the glob is not
    // applied, the module under test filters
    _fsEvent: (kind, fsPath) => {
      const path = require('path');
      for (const w of rec.watchers) {
        const rel = path.relative(w.glob.base, fsPath);
        if (w.disposed || rel.startsWith('..') || path.isAbsolute(rel)) continue;
        w['_' + kind].fire(Uri.file(fsPath));
      }
    },
    workspace: {
      get workspaceFile() { return opts.workspaceFile === 'untitled' ? Uri.parse('untitled:Untitled-1') : opts.workspaceFile ? Uri.file(opts.workspaceFile) : undefined; },
      onDidChangeWorkspaceFolders: foldersChanged.event,
      // the open editors' documents: opts.documents [{ path, dirty }]
      get textDocuments() { return (opts.documents || []).map((d) => ({ uri: Uri.file(d.path), isDirty: !!d.dirty })); },
      // none at all in a window with nothing open, an empty list in a workspace with no folder, as VS Code has it
      get workspaceFolders() {
        const all = (opts.folders || []).map((p) => (typeof p === 'string' ? Uri.file(p) : p));
        return all.length || opts.workspaceFile ? all.map((uri, index) => ({ uri, name: require('path').basename(uri.fsPath), index })) : undefined;
      },
      // as VS Code does it: the list is the new one at once, it tells of it a moment later (with opts.asksTrust not
      // until vs._toldFolders(): it has a question first), and until then it refuses the next change
      updateWorkspaceFolders: (start, del, ...adds) => {
        rec.folderUpdates.push({ start, del, adds });
        if (opts.refuseFolders || untold) return false;
        const f = (opts.folders || []).slice();
        const gone = f.splice(start, del, ...adds.map((a) => a.uri.fsPath));
        opts.folders = f;
        untold = { added: adds, removed: gone.map((p) => ({ uri: typeof p === 'string' ? Uri.file(p) : p })) };
        if (!opts.asksTrust) Promise.resolve().then(vs._toldFolders);
        return true;
      },
      // VS Code's own rename: recorded, then done on disk (opts.applyFails: it says no); false when overwrite: false meets a target
      applyEdit: async (edit) => {
        const fs = require('fs');
        rec.edits.push(edit.renames.map((r) => ({ from: r.from, to: r.to, opts: r.opts })));
        if (opts.applyFails) return false;
        for (const r of edit.renames) {
          if (r.opts && r.opts.overwrite === false && fs.existsSync(r.to.fsPath)) return false;
          fs.renameSync(r.from.fsPath, r.to.fsPath);
        }
        return true;
      },
      // the Trash: what was sent there, gone from disk (opts.trashFails: the Trash refuses it; opts.trashHold, a
      // promise: it answers once that settles)
      fs: {
        delete: async (uri, o = {}) => {
          (rec.trashed = rec.trashed || []).push({ path: uri.fsPath, opts: o });
          if (opts.trashHold) await opts.trashHold;
          if (opts.trashFails) throw new Error('no trash here');
          require('fs').rmSync(uri.fsPath, { recursive: !!o.recursive, force: false });
        },
      },
      getConfiguration: (section) => ({
        get: (k, d) => { const v = config[section ? section + '.' + k : k]; return v === undefined ? d : v; },
        inspect: (k) => { const key = section ? section + '.' + k : k; return { key, globalValue: config[key] }; },   // every value is a user one
        update: async (k, v, target) => { const key = section ? section + '.' + k : k; config[key] = v; rec.configWrites.push({ key, v, target }); configChanged.fire({ affectsConfiguration: (s) => key === s || key.startsWith(s + '.') }); },
      }),
      onDidChangeConfiguration: configChanged.event,
      createFileSystemWatcher: (glob) => {
        const c = new EventEmitter(), m = new EventEmitter(), d = new EventEmitter();
        const w = {
          glob, disposed: false, _create: c, _change: m, _delete: d,
          onDidCreate: c.event, onDidChange: m.event, onDidDelete: d.event,
          dispose() { this.disposed = true; },
        };
        rec.watchers.push(w);
        return w;
      },
      registerFileSystemProvider: (scheme, provider, o) => { rec.providers.push({ scheme, provider, opts: o }); return { dispose() {} }; },
    },
    window: {
      // whether the window has the focus; _setFocused changes it
      state: { focused: true },
      onDidChangeWindowState: windowState.event,
      // an output channel: the lines written to it are kept
      createOutputChannel: (name) => { const o = { name, lines: [], appendLine: (l) => o.lines.push(l), dispose() {} }; rec.outputs.push(o); return o; },
      showInformationMessage: async (msg, ...items) => { rec.messages.push({ level: 'info', msg, items }); return opts.pick ? opts.pick(msg, items) : undefined; },
      showErrorMessage: async (msg, ...items) => { rec.messages.push({ level: 'error', msg, items }); return opts.pick ? opts.pick(msg, items) : undefined; },
      showWarningMessage: async (msg, ...items) => { rec.messages.push({ level: 'warning', msg, items }); return opts.pick ? opts.pick(msg, items) : undefined; },
      showQuickPick: async (items, o) => { const its = await items; rec.quickPicks.push({ items: its, opts: o }); return opts.quickPick ? opts.quickPick(its, o) : undefined; },
      showInputBox: async (o) => { rec.inputBoxes.push(o); return typeof opts.inputBox === 'function' ? opts.inputBox(o) : opts.inputBox; },
      showOpenDialog: async (o) => { rec.openDialog = o; return opts.openDialog ? opts.openDialog.map((p) => Uri.file(p)) : undefined; },
      withProgress: async (o, task) => { rec.progress.push(o); const cancel = new EventEmitter(); const token = { isCancellationRequested: false, onCancellationRequested: cancel.event }; vs._cancel = () => { token.isCancellationRequested = true; cancel.fire(); }; return task({ report: () => {} }, token); },
      registerTreeDataProvider: (id, provider) => { rec.trees.push({ id, provider }); return { dispose() {} }; },
      createTreeView: (id, o) => { const view = { badge: undefined, dispose() {} }; rec.trees.push({ id, provider: o.treeDataProvider, view }); return view; },
      registerWebviewViewProvider: (id, provider) => { rec.webviews.push({ id, provider }); return { dispose() {} }; },
      // editor tabs with a page (a repo's tab): made ones are recorded; a test puts the open groups in tabGroups.all
      createWebviewPanel: (viewType, title, showOptions, o) => { const p = makePanel(viewType, title, showOptions, o); rec.panels.push(p); return p; },
      registerWebviewPanelSerializer: (id, s) => { rec.serializers[id] = s; return { dispose() { if (rec.serializers[id] === s) delete rec.serializers[id]; } }; },
      tabGroups: { all: [], onDidChangeTabs: tabsChanged.event },
    },
    commands: {
      registerCommand: (id, fn) => { rec.commands.set(id, fn); return { dispose() {} }; },
      getCommands: async () => [...rec.commands.keys()],   // what is registered, as VS Code lists every extension's
      executeCommand: async (id, ...args) => { rec.executed.push({ id, args }); if (rec.commands.has(id)) return rec.commands.get(id)(...args); return undefined; },
    },
    _extensionsChanged: extensionsChanged,
    extensions: { onDidChange: extensionsChanged.event },
    env: { openExternal: async (uri) => { rec.opened.push(String(uri)); return true; }, get remoteName() { return opts.remoteName; }, get uiKind() { return opts.web ? 2 : 1; } },
  };
  /** A panel VS Code brings back after a reload, to hand to a serializer: not among rec.panels, which the host made. */
  vs._makePanel = (viewType, title) => makePanel(viewType, title);
  vs._closeTabs = (tabs) => tabsChanged.fire({ opened: [], closed: tabs, changed: [] });   // tabs the user closed
  // the window's focus lost (false) or back (true), as VS Code tells it
  vs._setFocused = (focused) => { vs.window.state = { focused }; windowState.fire({ focused }); };
  /** Shows a registered webview view: the provider resolves a fake view; _send hands it a message and waits. */
  vs._resolveView = (id) => {
    const entry = rec.webviews.filter((w) => w.id === id).at(-1);
    if (!entry) throw new Error('no webview view ' + id);
    const disposed = new EventEmitter(), visibility = new EventEmitter();
    const handlers = [], posted = [];
    const view = {
      webview: {
        options: {}, html: '', cspSource: 'vscode-res:',
        asWebviewUri: (u) => u,
        postMessage: (m) => { posted.push(m); return Promise.resolve(true); },
        onDidReceiveMessage: (fn) => { handlers.push(fn); return { dispose() {} }; },
      },
      onDidDispose: disposed.event, onDidChangeVisibility: visibility.event, visible: true, _posted: posted,
      _send: (m) => Promise.all(handlers.map((fn) => fn(m))),
      _dispose: () => disposed.fire(),
      _setVisible: (v) => { view.visible = v; visibility.fire(); },   // hidden (false) or shown again (true)
    };
    entry.provider.resolveWebviewView(view);
    return view;
  };
  return vs;
}

/** Makes require('vscode') return the given fake. */
function installVscode(vs) {
  Module._load = function (request, parent, isMain) {
    if (request === 'vscode') return vs;
    return origLoad.call(this, request, parent, isMain);
  };
}

/** How far each copy is behind GitHub (behind.js) as the sidebar and a repo's tab see it: what it is asked is kept;
 *  say() and pulled() tell of a copy, as it would, and heardBy() says how many listen. */
function fakeBehind() {
  const states = new Map(), calls = [], changes = [], pulls = [];
  const listen = (fns) => (fn) => { fns.push(fn); return { dispose: () => { fns.splice(fns.indexOf(fn), 1); } }; };
  const kept = (what) => async (...a) => { calls.push([what, ...a]); };
  return { calls, last: (dir) => states.get(dir) || null, look: kept('look'), recount: kept('recount'), pull: kept('pull'), close: kept('close'), refresh: kept('refresh'),
    fetch: async (...a) => { calls.push(['fetch', ...a]); return { ok: true }; }, onChange: listen(changes), onPulled: listen(pulls),
    say(dir, state) { states.set(dir, state); for (const fn of [...changes]) fn(dir); }, pulled(dir) { for (const fn of [...pulls]) fn(dir); },
    heardBy: () => changes.length + pulls.length };
}

module.exports = { makeMemento, fakeRun, fakeVscode, installVscode, fakeBehind, EventEmitter, Uri };
