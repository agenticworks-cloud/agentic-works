'use strict';
// The Gannet sidebar: one webview view. It draws GannetTree's nodes as rows the page asks for a parent at a time,
// runs a row's click and buttons, and turns a right-click's context back into the node it was on.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const W = require('./workspaces.js');
const { createRowStore, nodeKey } = require('./rows.js');
const { pageHtml } = require('./page.js');
const B = require('./branches.js');
const { searchFiles } = require('./fileSearch.js');
const { rowsOf } = require('./localRows.js');
const { headLabelOf } = require('./localRepos.js');
const Rn = require('./renaming.js');
const { within } = require('./deleting.js');
const { follow } = require('./chatIcon.js');
const NOT_THERE = 'It is not there any more.';

const PRS_SWITCH = 'agenticWorks.pullRequests.enabled';
const AGENTS_SWITCH = 'agenticWorks.agents.enabled';
// VS Code's own switches for the git colours, read as the Explorer reads them (note 510)
const GIT_COLOURS = 'git.decorations.enabled';
const COLOUR_SWITCHES = [GIT_COLOURS, 'explorer.decorations.colors', 'explorer.decorations.badges'];
const REDRAW_MS = 300;   // a workspace line's "N changed" is drawn again this long after its count moves
const LOOK_EVERY_MS = 60000;   // the copies whose rows show are looked at this often for GitHub's newer commits (behind.js asks when it is time)
const CONNECTIONS = 'agenticWorks.connections';   // the root's Connections page (note 110); this part never requires the root
// a folder name the page sends back: one name, not a path
const WS_ID = 'w:';   // the id of a workspace directory's own tree: w:<path>
const oneName = (n) => typeof n === 'string' && !!n.trim() && n !== '.' && n !== '..' && !/[/\\]/.test(n);
/** An error as its stack, or as itself: what a bug of ours is logged with (as gitAsk.js logs). */
const traceOf = (e) => (e && e.stack) || String(e);

/** Find the closest checkout to each file, including worktrees with a .git file. */
function searchGroups() {
  const found = new Map();
  function repoOf(dir) {
    if (!found.has(dir)) {
      const parent = path.dirname(dir);
      found.set(dir, fs.promises.stat(path.join(dir, '.git')).then(
        () => dir,
        () => parent === dir ? null : repoOf(parent),
      ));
    }
    return found.get(dir);
  }
  return repoOf;
}

/** VS Code's own excludes, as its Search view takes them: files.exclude, and search.exclude over it. Only the globs set
 *  to true: one with a `when` clause (a sibling file's name) can't be told here, so it is left out. */
function excludeSettings(vscode) {
  const read = (section) => {
    try { const v = vscode.workspace.getConfiguration(section).get('exclude'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
  };
  return Object.entries({ ...read('files'), ...read('search') }).filter(([glob, on]) => glob && on === true).map(([glob]) => glob);
}

class GannetSidebar {
  constructor({ vscode, tree, workspaces, home, extensionUri, checkName = null, listFolders = null, lost = () => false, run = null, search = searchFiles, rules = () => ({}), renameFile = async () => false, git = null, watch = null, behind = null, lookMs = LOOK_EVERY_MS, log = () => {}, services }) {
    // run: the git runner (cmd, args, opts), for a repo row's branch drop-down; none, no drop-down answers
    // rules: what checkRename is given (renaming.js); renameFile(from, to): VS Code's rename, true when it went
    // git: the asker (gitAsk.js), whose one run per checkout gives its colours and its line's "N changed"; none, no
    // git is asked
    // watch(onChange): makes the watch (gitWatch.js) on the checkouts with a row open; none, nothing is watched
    // behind: how far each copy is behind GitHub, the pull its row's ↓ runs and the drop-down's fetch (behind.js); none,
    // there is no ↓ and no fetch
    // log(text): hears a redraw of the git colours that failed, a bug (note 510)
    Object.assign(this, { vscode, tree, workspaces, home, extensionUri, checkName, listFolders, lost, run, search, rules, renameFile, git, behind, log });
    // whether the root lists the Connections command: asked once and kept, asked again after the extensions change
    this.commands = null;
    this.shownLink = false;   // whether the page was last told to show the link
    const ext = vscode.extensions;
    this.extSub = ext && typeof ext.onDidChange === 'function' ? ext.onDidChange(() => { this.commands = null; this.update(); }) : null;
    this.store = createRowStore(tree);
    this.view = null;
    this.searchScope = null;
    this.fileSearch = null;
    this.selection = [];   // the rows the page has selected, by id: Delete… and the like act on them
    this.waiting = null;   // Needs you and Review requests (waiting.js), set once both are made: it posts through this view
    this.deleteBox = null;   // the Delete… box (deleteBox.js), set once both are made: it posts through this view
    // the icon of the button on a PR's row that opens its Claude chat, and whether the Agents part, which opens it, is
    // there (chatIcon.js, note 224); `services`: the part's context's, none in a test of the sidebar alone
    this.chatIcon = follow(services, () => this.postChatIcon(), () => this.postChatIcon());
    // the checkouts the rows drawn now show, whose answers go to the page (another's waits for its next listing), and
    // those whose colours the page has had since it was drawn (note 510)
    this.listed = new Set();
    this.sent = new Set();
    // the checkouts each parent's rows show, by its id (null for a tree's top): the focus asks those of the lines that
    // show, under a row the page has open (note 510)
    this.listedUnder = new Map();
    this.moved = new Set();   // folders whose line's count moved, drawn again REDRAW_MS after the first of them
    this.redrawTimer = null;
    this.gitSub = git ? git.onAnswer((root, map, prev) => this.gitAnswered(root, map, prev)) : null;
    // the rows the page has open, by id, and the checkout each was in when last drawn: the checkouts watched (note 510)
    this.openIds = [];
    this.openRoots = new Map();
    this.watcher = watch ? watch((root, change) => this.watched(root, change)) : null;
    this.watching = [];   // the checkouts the watch has now
    // the copies whose rows have a place for the ↓, by the id of the row they are under: folder -> the account it is
    // listed under and the branch its row says (null for a copy's own row, which says none); and those whose state the
    // page was told since it was drawn (note 510, "The arrow that pulls")
    this.copiesUnder = new Map();
    this.told = new Set();
    this.behindSubs = !behind ? [] : [behind.onChange((dir) => this.tellBehind(dir)), behind.onPulled((dir) => this.gitAfter([dir]))];
    this.lookTimer = behind ? setInterval(() => this.lookShown(), lookMs) : null;
    if (this.lookTimer && this.lookTimer.unref) this.lookTimer.unref();
    // the window's focus coming back asks git again about the checkouts whose lines show (note 510): only a change from
    // away to focused, as VS Code also tells of a change of `active` alone; focused when it is not known
    const win = vscode.window;
    this.windowFocused = win?.state?.focused ?? true;
    this.focusSub = git && win && typeof win.onDidChangeWindowState === 'function'
      ? win.onDidChangeWindowState((s) => {
        const back = !!(s && s.focused) && !this.windowFocused;
        this.windowFocused = !!(s && s.focused);
        if (back) { this.gitFocus(); this.lookShown(); }
      }) : null;
    tree.onDidChangeTreeData(() => {
      this.store.clear(); this.listed.clear(); this.listedUnder.clear(); this.copiesUnder.clear();
      this.post({ type: 'reset' });
    });
    // the PRs part's switch sets the title of the button on every repo's line that opens its tab, PRs and Commits or
    // Commits (note 521); the Agents part's, what a workspace's tab holds, so whether home's line has the gear that
    // opens it (note 710); VS Code's, how the git colours show (note 510): turned on, the checkouts listed are asked for them,
    // and the open rows' checkouts as a change, however recent their answers: one made meanwhile went unseen
    const ws = vscode.workspace;
    this.configSub = ws && typeof ws.onDidChangeConfiguration === 'function'
      ? ws.onDidChangeConfiguration((e) => {
        if ([PRS_SWITCH, AGENTS_SWITCH, ...COLOUR_SWITCHES].some((k) => e.affectsConfiguration(k))) this.postFeatures();
        if (this.git && e.affectsConfiguration(GIT_COLOURS) && this.decorations()) {
          for (const root of new Set(this.openRoots.values())) this.git.ask(root, 'watch');
          for (const root of this.listed) this.git.ask(root, 'listed');
        }
        // off, nothing is watched; on, the checkouts the open rows are in are watched again
        if (e.affectsConfiguration(GIT_COLOURS)) this.updateWatch();
      }) : null;
  }

  /** What the page draws beyond the tree's own rows: whether the PRs part is on (the repo line's button names PRs and
   *  Commits, or only Commits), whether the Agents part is on (a workspace's tab holds its switches then, so home's
   *  line has the gear), and how the git colours show. */
  features() {
    const get = (k) => this.vscode.workspace.getConfiguration('agenticWorks').get(k, true) !== false;
    // connections: the GitHub section's link to the Connections page, while an account is in error or there is none
    return { type: 'features', prs: get('pullRequests.enabled'), agents: get('agents.enabled'), connections: !!(this.commands && this.commands.has(CONNECTIONS) && this.lost()), git: this.decorations() };
  }
  postFeatures() { const f = this.features(); this.shownLink = f.connections; this.post(f); }

  /** The git colours as VS Code's switches have them, each on unless false: null with git's off (no colours, and git
   *  not asked for them); else whether the names are coloured, and whether the letters and dots show (note 510). */
  decorations() {
    const on = (section, key) => this.vscode.workspace.getConfiguration(section).get(key, true) !== false;
    if (!on('git', 'decorations.enabled')) return null;
    return { colors: on('explorer', 'decorations.colors'), badges: on('explorer', 'decorations.badges') };
  }

  async hasConnections() {
    if (this.commands === null) {
      try { this.commands = new Set(await this.vscode.commands.getCommands(true)); } catch { this.commands = new Set(); }
    }
    return this.commands.has(CONNECTIONS);
  }

  /** The Connections page at its GitHub row, asked for `more` there; false when there is no such page. */
  async openConnections(more) {
    if (!await this.hasConnections()) return false;
    await this.vscode.commands.executeCommand(CONNECTIONS, { row: 'github', ...more });
    return true;
  }

  /** The connection's state changed, or the extensions did: the page is told whether to show its link. */
  async update() {
    await this.hasConnections();
    if (this.features().connections !== this.shownLink) this.postFeatures();
  }

  dispose() {
    this.cancelSearch();
    this.chatIcon.dispose();
    if (this.configSub) this.configSub.dispose();
    this.configSub = null;
    if (this.extSub) this.extSub.dispose();
    this.extSub = null;
    if (this.gitSub) this.gitSub.dispose();
    this.gitSub = null;
    if (this.watcher) this.watcher.dispose();
    this.watcher = null;
    if (this.focusSub) this.focusSub.dispose();
    this.focusSub = null;
    for (const sub of this.behindSubs) sub.dispose();
    this.behindSubs = [];
    clearInterval(this.lookTimer);
    clearTimeout(this.redrawTimer);
    this.redrawTimer = null;
    this.moved.clear();
  }

  resolveWebviewView(view) {
    const vs = this.vscode;
    const media = vs.Uri.joinPath(this.extensionUri, 'media');
    this.cancelSearch();
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [media] };
    view.webview.html = pageHtml({
      cspSource: view.webview.cspSource,
      scriptUri: String(view.webview.asWebviewUri(vs.Uri.joinPath(media, 'page.js'))),
      selectUri: String(view.webview.asWebviewUri(vs.Uri.joinPath(media, 'select.js'))),
      boxUri: String(view.webview.asWebviewUri(vs.Uri.joinPath(media, 'deletebox.js'))),
      waitingUri: String(view.webview.asWebviewUri(vs.Uri.joinPath(media, 'waiting.js'))),
      rowChatUri: String(view.webview.asWebviewUri(vs.Uri.joinPath(media, 'rowChat.js'))),
      rowChatCssUri: String(view.webview.asWebviewUri(vs.Uri.joinPath(media, 'rowChat.css'))),
      boxCssUri: String(view.webview.asWebviewUri(vs.Uri.joinPath(media, 'deletebox.css'))),
      nonce: crypto.randomBytes(16).toString('base64').replace(/[^A-Za-z0-9]/g, ''),
    });
    view.webview.onDidReceiveMessage((m) => { if (this.view === view) return this._handle(m); });
    view.onDidDispose(() => {
      if (this.view !== view) return;
      this.cancelSearch();
      this.view = null;
      const had = this.watching;
      if (this.git) this.git.setActive(false);   // gone: git asks nothing, and nothing is watched (note 510)
      this.updateWatch();
      this.unwatched(had);
    });
    view.onDidChangeVisibility(() => { if (this.view === view) this.shownOrHidden(); });
    this.shownOrHidden();
  }

  post(m) { if (this.view) this.view.webview.postMessage(m); }

  /** Whether the PRs' rows have the button of their Claude chats, and its icon. */
  postChatIcon() { this.post({ type: 'claudeChatIcon', on: this.chatIcon.there(), icon: this.chatIcon.icon() }); }

  /** Whether the view shows: there is one, and VS Code doesn't say it is hidden (`visible` false). */
  shown() { return !!this.view && this.view.visible !== false; }

  /** The view shown or hidden: while hidden git asks nothing and nothing is watched; shown, it counts as the focus
   *  (note 510). */
  shownOrHidden() {
    const on = this.shown(), had = this.watching;
    if (this.git) this.git.setActive(on);
    this.updateWatch();
    if (on) { this.gitFocus(); this.lookShown(); } else this.unwatched(had);
  }

  /** The watch stopped, the view hidden or gone: a change in the checkouts it had now goes unseen, so each is asked,
   *  which with git asking nothing marks it, and the view shown asks it at once, however recent its answer
   *  (note 510). */
  unwatched(had) { if (this.git) for (const root of had) this.git.ask(root, 'watch'); }

  /** A parent's rows to the page, then git asked about the checkouts they show, and the watch set again for the open
   *  rows drawn (one drawn again may be in another checkout now); every rows message goes through it. How far behind
   *  GitHub their copies are goes first, so that a row is drawn with its ↓. */
  postRows(parent, rows) {
    this.behindFor(parent, rows);
    this.post({ type: 'rows', parent, rows });
    this.gitFor(parent, rows);
    this.updateWatch();
  }

  /** The rows under `parent` read and sent again; one that fails (a bug) is logged. */
  async drawAgain(parent) {
    try {
      const rows = await this.store.children(parent);
      if (rows) this.postRows(parent, rows);
    } catch (e) { this.redrawFailed(parent, e); }
  }

  /**
   * The copies among a parent's rows, a repo row's one copy and a copy's own row, are that parent's now: the page is told
   * how far behind GitHub each is when it hasn't been, and each is looked at (behind.js; note 510, "The arrow that
   * pulls"). A workspace's lines and new folders have no ↓.
   */
  behindFor(parent, rows) {
    if (!this.behind) return;
    const copies = new Map();
    for (const { id, git: g, branch } of rows) {
      const node = g ? this.store.node(id) : null;
      if (node && (node.kind === 'repo' || node.kind === 'checkout')) copies.set(g.root, { login: node.account.login, branch });
    }
    this.copiesUnder.set(parent, copies);
    for (const [dir, { login }] of copies) {
      if (!this.told.has(dir) && this.behind.last(dir)) this.tellBehind(dir);
      this.behind.look(dir, login);
    }
  }

  /** How far behind a copy is, to the page: null takes its ↓ away. */
  tellBehind(dir) { this.post({ type: 'behind', root: dir, behind: this.behind.last(dir) }); this.told.add(dir); }

  /**
   * Every minute, the window's focus back or the view shown: the copies whose rows show are looked at, and rows that say
   * a branch their copy is no longer on, switched in a terminal, are drawn again. Nothing while the view is hidden.
   */
  lookShown() {
    if (!this.shown()) return;
    const open = new Set(this.openIds);
    for (const [parent, copies] of this.copiesUnder) {
      if (!open.has(parent)) continue;
      for (const [dir, { login }] of copies) this.behind.look(dir, login);
      if ([...copies].some(([dir, copy]) => this.switched(dir, copy))) this.drawAgain(parent);
    }
  }

  /** Whether a copy is on another branch than its row says. */
  switched(dir, { branch }) { return !!branch && branch !== headLabelOf(dir); }

  /**
   * The checkouts a parent's rows show (each row's own, and the one a checkout inside another sits in) are listed now,
   * and kept as that parent's: the last answer for each goes to a page that hasn't had it, and git is asked about it (a
   * fresh answer spares a run: gitAsk.js). With the colours off, only a workspace's repo line asks, for its "N changed"
   * (note 510).
   */
  gitFor(parent, rows) {
    if (!this.git) return;
    const colours = this.decorations() !== null;
    const shows = new Set();
    const list = (root, ask) => {
      this.listed.add(root);
      shows.add(root);
      const map = this.git.last(root);
      if (map !== undefined && !this.sent.has(root)) { this.post({ type: 'git', root, map }); this.sent.add(root); }
      if (ask) this.git.ask(root, 'listed');
    };
    for (const { git: g, contextValue } of rows) {
      if (!g) continue;
      list(g.root, colours || (contextValue === 'ws-dir' && g.rel === ''));
      if (g.outer) list(g.outer.root, colours);
    }
    this.listedUnder.set(parent, shows);
  }

  /**
   * An answer from git (the asker's onAnswer), success or failure. For a checkout whose folder went (deleted or renamed
   * while git ran) it is forgotten, and a page showing its rows is told to drop their colours. One that comes while no
   * row shows the checkout (the tree being drawn again) is kept for the rows' next listing, which sends it. Else it
   * goes to the page, and a count that moved has its folder drawn again, REDRAW_MS later (note 510). What made git run
   * may have been a pull, a fetch or a switch in a terminal, so a copy's ↓ and its row's branch are read again too.
   */
  gitAnswered(root, map, prev) {
    if (!fs.existsSync(root)) {
      this.git.forget(root);
      if (this.listed.delete(root)) this.post({ type: 'git', root, map: null });
      return;
    }
    if (this.behind) this.behind.recount(root);
    if (!this.listed.has(root)) { this.sent.delete(root); return; }
    this.post({ type: 'git', root, map });
    this.sent.add(root);
    if ((map?.count ?? null) !== (prev?.count ?? null)) this.redrawSoon(path.dirname(root));
    for (const [parent, copies] of this.copiesUnder) if (copies.has(root) && this.switched(root, copies.get(root))) this.drawAgain(parent);
  }

  /** A folder's rows drawn again REDRAW_MS from now, with those of every folder asked for meanwhile, each once; one
   *  that fails (a bug) is logged, and the rest are drawn. */
  redrawSoon(dir) {
    this.moved.add(dir);
    if (this.redrawTimer) return;
    this.redrawTimer = setTimeout(async () => {
      this.redrawTimer = null;
      const dirs = [...this.moved];
      this.moved.clear();
      for (const d of dirs) await this.redrawFolder(d).catch((e) => this.redrawFailed(d, e));
    }, REDRAW_MS);
  }

  /** A redraw for the git colours that failed (a row's or a folder's rows): a bug, logged with its stack (note 510). */
  redrawFailed(what, e) { this.log(`git colours: could not draw the rows of ${what} again: ${traceOf(e)}`); }

  /**
   * After the part's own commands on disk (a branch switch, a rename, a delete, a check out): each checkout the asker
   * knows that holds a path they touched is asked again, and one whose folder went is forgotten (note 510).
   */
  gitAfter(paths) {
    if (!this.git) return;
    for (const root of this.git.roots()) {
      if (!fs.existsSync(root)) this.git.forget(root);
      else if (paths.some((p) => within(p, root))) this.git.ask(root, 'own');
    }
  }

  /** ⟳: git's waits end, so each checkout listed after it is asked at once (gitAsk.js), and GitHub about each copy. */
  gitRefresh() {
    if (this.git) this.git.refresh();
    if (this.behind) this.behind.refresh();
  }

  /**
   * The window's focus back, or the view shown: each checkout listed whose line shows (listed under a row the page has
   * open, or at a tree's top) is asked, unless it answered in the last 30 s (gitAsk.js). Nothing while the view is
   * hidden or git's colours are off (note 510).
   */
  gitFocus() {
    if (!this.git || !this.shown() || this.decorations() === null) return;
    const open = new Set(this.openIds), roots = new Set();
    for (const [parent, shows] of this.listedUnder) {
      if (parent !== null && !open.has(parent)) continue;
      for (const root of shows) if (this.listed.has(root)) roots.add(root);
    }
    for (const root of roots) this.git.ask(root, 'focus');
  }

  /**
   * The watch set to the checkouts the open rows are in, while the view shows and git's colours are on; else to none.
   * An open row not in the store (the tree being drawn again) keeps the checkout it was in, so a redraw doesn't stop
   * and start its watch (note 510).
   */
  updateWatch() {
    if (!this.watcher) return;
    const roots = new Map();
    for (const id of this.openIds) {
      const node = this.store.node(id);
      const root = node ? this.watchedRootOf(node) : this.openRoots.get(id);
      if (root) roots.set(id, root);
    }
    this.openRoots = roots;
    this.watching = this.shown() && this.decorations() ? [...new Set(roots.values())] : [];
    this.watcher.set(this.watching);
  }

  /** The checkout an open row has watched: the one it is in, and for a workspace's line whose folder is a checkout,
   *  that one, whose rows it lists, though the line takes no colour (note 510); null for none. */
  watchedRootOf(node) {
    if (node.kind === 'wsRoot') return fs.existsSync(path.join(node.path, '.git')) ? node.path : null;
    return this.tree.gitOf(node)?.root ?? null;
  }

  /**
   * A watched checkout changed (gitWatch.js): git is asked again when its answer may differ, and each open row whose
   * folder gained or lost files has its rows drawn again, so a file an agent writes shows (note 510). A row whose
   * redraw fails (a bug) is logged, and the rest are drawn.
   */
  async watched(root, { ask, dirs }) {
    if (ask && this.git) this.git.ask(root, 'watch');
    const changed = new Set(dirs);
    const ids = this.openIds.filter((id) => {
      const node = this.store.node(id);
      return !!node && changed.has(this.listingDir(node));
    });
    for (const id of ids) {
      try {
        const rows = await this.store.children(id);
        if (rows) this.postRows(id, rows);
      } catch (e) { this.redrawFailed(id, e); }
    }
  }

  /** The folder on disk whose files a row lists: a folder's own, a workspace's, a copy's, a new folder's, or the one
   *  copy a repo row stands for; null for any other row. */
  listingDir(node) {
    switch (node.kind) {
      case 'disk': return node.dir ? node.path : null;
      case 'wsRoot': return node.path;
      case 'checkout': return node.checkout?.path ?? null;
      case 'newFolder': return node.rec?.path ?? null;
      case 'repo': {
        const copies = this.tree.checkouts ? this.copiesOf(node) : [];
        return copies.length === 1 ? copies[0].path : null;
      }
      default: return null;
    }
  }

  workspaceItems() {
    // deletable: not the home folder nor one holding it (the host refuses those whatever the page sends)
    const home = this.home && path.resolve(this.home);
    const holdsHome = (p) => { if (!home) return false; const r = path.relative(path.resolve(p), home); return !r.startsWith('..') && !path.isAbsolute(r); };
    return this.workspaces.list().map((p) => {
      const missing = !W.exists(p);
      return { path: p, label: W.tilde(p, this.home), missing, deletable: !missing && !holdsHome(p) };
    });
  }

  refreshWorkspaces() {
    this.post({ type: 'workspaces', items: this.workspaceItems() });
    const workspace = this.searchScope?.workspace;
    if (workspace && !this.listedDir(workspace)) this.selectSearchScope(null);
  }

  /** Whether `p` is one of the listed workspace directories: the only places the page may ask about. */
  listedDir(p) { return this.workspaces.list().includes(p); }

  /** The node a command is about: a node itself, or the row a right-click's context names. */
  resolve(arg) {
    if (!arg || typeof arg !== 'object') return undefined;
    if (arg.kind) return arg;
    if (arg.nodeId) return this.store.node(arg.nodeId);
    return undefined;
  }

  /** The local rows for these row ids (each once): { items }, { refused }, or null when they don't fit the tree drawn. */
  rowsFor(ids) {
    return rowsOf(this.store, Array.isArray(ids) ? [...new Set(ids)] : ids, (repo) => this.tree.checkouts(repo));
  }

  /** The rows a menu on `id` acts on: the selection when it holds the row, else the row alone. */
  selectionWith(id) { return this.selection.includes(id) ? this.selection : [id]; }

  /** The path of a file or folder row of a workspace's tree (or a copy's), as the host knows it: never from the page. */
  diskRow(id) {
    const node = typeof id === 'string' ? this.store.node(id) : null;
    if (!node || node.kind !== 'disk') return null;
    const r = this.rowsFor([id]);
    return r && r.items ? r.items[0] : null;
  }

  /** Rename… on a row (the menu): the page opens its name box on it. */
  openRename(id) {
    if (this.diskRow(id)) this.post({ type: 'renameOpen', id });
  }

  /** The page asks whether `name` is fine for row `id`, as it is typed. */
  renameCheck(m) {
    const row = typeof m.name === 'string' ? this.diskRow(m.id) : null;
    if (!row) return;
    const c = Rn.checkRename(row.path, m.name, this.rules());
    this.post({ type: 'renameCheck', id: m.id, name: m.name, ok: c.ok, message: c.message, same: !!c.same });
  }

  /** Rename row `id` to `name`: checked again here, then VS Code renames it; the page gets the row's new id. */
  async rename(m) {
    if (typeof m.id !== 'string' || typeof m.name !== 'string') return;
    const fail = (message) => this.post({ type: 'renameError', id: m.id, name: m.name, message });
    const row = this.diskRow(m.id);
    if (!row) return fail(NOT_THERE);   // the tree was drawn again, or the row is not a file or folder
    const c = Rn.checkRename(row.path, m.name, this.rules());
    if (!c.ok) return fail(c.message);
    if (c.same) { this.post({ type: 'renamed', id: m.id, to: m.id }); return; }   // its own name: nothing to do, but the box closes
    const to = path.join(path.dirname(row.path), m.name);
    const why = Rn.whyNot(row.path, to);
    if (why) return fail(why);
    let went = false;
    try { went = await this.renameFile(row.path, to); } catch { went = false; }
    if (!went) return fail(Rn.whyNot(row.path, to) || Rn.NOT_RENAMED);
    this.gitAfter([row.path, to]);
    this.post({ type: 'renamed', id: m.id, to: this.store.parentOf(m.id) + '/' + nodeKey({ kind: 'disk', path: to }) });
    this.tree.redraw();
  }

  /** A workspace folder's rows drawn again, where it is open: its root (w:<path>) or a folder inside a workspace. */
  async redrawFolder(dir) {
    const ids = this.store.idsWhere((n) => (n.kind === 'wsRoot' || (n.kind === 'disk' && n.ws)) && n.path === dir);
    for (const id of ids) {
      const rows = await this.store.children(id);
      if (rows) this.postRows(id, rows);
    }
  }

  /** The one checkout of the repo a row shows, as the host knows it (never a path from the page), or null. */
  checkoutOf(id) {
    const node = typeof id === 'string' ? this.store.node(id) : null;
    if (!this.run || !node || node.kind !== 'repo' || !this.tree.checkouts) return null;
    const copies = this.copiesOf(node);
    return copies.length === 1 ? copies[0].path : null;
  }

  /** The copies a repo row stands for: in Recent its pinned ones, in "..." the others (tree.copiesOf). */
  copiesOf(node) { return this.tree.copiesOf ? this.tree.copiesOf(node) : this.tree.checkouts(node.repo); }

  postSearchScope() {
    const { id = null, label = 'all workspaces' } = this.searchScope || {};
    this.post({ type: 'searchScope', id, label });
  }

  /** Keep the resolved paths across tree redraws. The page can only select an existing tree row. */
  selectSearchScope(id) {
    if (id !== null && typeof id !== 'string') return;
    if (id === null && this.searchScope === null) return;
    let scope = null;
    if (id !== null) {
      const node = this.store.node(id);
      const dir = id.startsWith(WS_ID) ? id.slice(WS_ID.length) : '';
      if (dir && (!node || node.kind === 'wsRoot') && this.listedDir(dir)) {
        scope = { workspace: dir, roots: [dir], label: W.tilde(dir, this.home) };
      } else if (node?.kind === 'repo' && this.tree.checkouts) {
        scope = { roots: this.copiesOf(node).map((checkout) => checkout.path), label: node.repo.name };
      } else if (node?.kind === 'checkout' || node?.kind === 'newFolder' || (node?.kind === 'disk' && node.dir)) {
        const root = node.checkout?.path || node.rec?.path || node.path;
        const workspace = node.ws ? W.workspaceOf(root, this.workspaces.list()) : null;
        scope = { roots: [root], label: path.basename(root), workspace };
      }
      if (!scope || !scope.roots.some(W.exists)) return;
      scope.id = id;
      const current = this.searchScope;
      if (current?.id === id && current.label === scope.label && current.roots.length === scope.roots.length
          && scope.roots.every((root, i) => root === current.roots[i])) return;
    }
    this.cancelSearch();
    this.searchScope = scope;
    this.postSearchScope();
  }

  cancelSearch(request) {
    if (!this.fileSearch || (request !== undefined && this.fileSearch.request !== request)) return;
    this.fileSearch.controller.abort();
    this.fileSearch = null;
  }

  async findFiles(m) {
    const { request, query, matchCase, wholeWord, regex, include, exclude } = m;
    if (!Number.isSafeInteger(request) || typeof query !== 'string' || !query) return;
    this.cancelSearch();
    const controller = new AbortController();
    const active = { request, controller, files: [] };
    this.fileSearch = active;
    const roots = (this.searchScope?.roots || this.workspaces.list()).filter(W.exists);
    try {
      if (!roots.length) throw new Error('No folders in this search scope are available.');
      const result = await this.search({
        roots, query, matchCase: matchCase === true, wholeWord: wholeWord === true, regex: regex === true,
        include: typeof include === 'string' ? include : '', exclude: typeof exclude === 'string' ? exclude : '',
        home: this.home, settingsExclude: excludeSettings(this.vscode),
      }, { appRoot: this.vscode.env.appRoot, signal: controller.signal });
      if (this.fileSearch !== active) return;
      const repoOf = searchGroups();
      const files = await Promise.all(result.files.map(async (file, id) => {
        const repoId = await repoOf(path.dirname(file.path)) || file.root;
        const relative = path.relative(repoId, file.path).split(path.sep).join('/');
        return { id, repoId, repo: path.basename(repoId) || repoId, file: relative, path: file.path, matches: file.matches };
      }));
      if (this.fileSearch !== active) return;
      active.files = files;
      this.post({ type: 'fileSearchResults', request, files, count: result.count, capped: result.limited,
        ...(result.warning ? { warning: result.warning } : {}) });
    } catch (error) {
      if (this.fileSearch !== active) return;
      this.post({ type: 'fileSearchResults', request, error: error?.message || String(error) });
    }
  }

  async openSearchMatch({ request, id, line }) {
    const active = this.fileSearch;
    if (!active || active.request !== request || !Number.isSafeInteger(id)) return;
    const file = active.files[id];
    const match = file?.matches.find((candidate) => candidate.line === line);
    if (!match) return;
    const column = match.column ?? match.ranges[0]?.start ?? 0;
    const selection = new this.vscode.Range(line, column, line, column);
    try {
      await this.vscode.commands.executeCommand('vscode.openWith', this.vscode.Uri.file(file.path), 'default', { selection });
    } catch (error) {
      this.vscode.window.showErrorMessage(`Repos: ${error.message}`);
    }
  }

  /** After a switch: the rows that show the repo drawn again with its new branch, and the workspace folder holding
   *  the checkout, so its row's tooltip is read again; git is asked about the checkout again, for its colours and its
   *  changed count. */
  async redrawRepo(fullName, dir) {
    const same = (n) => n.kind === 'repo' && n.repo.fullName.toLowerCase() === fullName.toLowerCase();
    const parents = new Set(this.store.idsWhere(same).map((id) => this.store.parentOf(id)).filter(Boolean));
    for (const parent of parents) {
      const rows = await this.store.children(parent);
      if (rows) this.postRows(parent, rows);
    }
    this.gitAfter([dir]);
    await this.redrawFolder(path.dirname(dir)).catch(() => { /* drawn as it was */ });
  }

  async _handle(m) {
    if (!m || typeof m !== 'object') return;
    const cmd = (id, ...args) => this.vscode.commands.executeCommand(id, ...args);
    switch (m.type) {
      case 'ready': {
        this.cancelSearch();
        this.sent.clear(); this.told.clear();   // a page drawn again holds no colours and no ↓: each checkout's go to it again with its rows
        await this.hasConnections();
        this.postFeatures();   // first, so the first rows drawn have their buttons
        this.refreshWorkspaces();
        if (this.waiting) this.waiting.tell();
        if (this.chatIcon.there()) this.postChatIcon();
        if (this.searchScope) this.postSearchScope();
        if (this.deleteBox) this.deleteBox.resend();   // a page drawn again (its view hidden and shown): the box open
        const rows = await this.store.root();
        if (rows) this.postRows(null, rows);
        return;
      }
      case 'selectSearchScope':
        this.selectSearchScope(m.id);
        return;
      case 'searchFiles':
        await this.findFiles(m);
        return;
      case 'cancelFileSearch':
        if (Number.isSafeInteger(m.request)) this.cancelSearch(m.request);
        return;
      case 'openSearchMatch':
        await this.openSearchMatch(m);
        return;
      // a row of Needs you or Review requests, its Clear, the line for those not listed (note 512), and the button that
      // opens the PR's Claude chat: `row` is the row's name in the page
      case 'waitingOpen': if (this.waiting) await this.waiting.open(m.url); return;
      case 'waitingClear': if (this.waiting) await this.waiting.clear(m.url, m.mark); return;
      case 'waitingMore': if (this.waiting) await this.waiting.openMore(); return;
      case 'claudeChat': if (this.waiting) await this.waiting.openChat(m.url, (text) => this.post({ type: 'claudeChatNote', row: m.row, text })); return;
      case 'connections': await this.openConnections(); return;
      case 'addAccount': await cmd('gannet.addAccount'); return;
      case 'expand': {
        // a workspace directory's tree starts at `w:<path>`, for a listed directory only
        if (typeof m.id === 'string' && m.id.startsWith(WS_ID) && !this.store.node(m.id)) {
          const dir = m.id.slice(WS_ID.length);
          if (!this.listedDir(dir)) return;
          // its folder gone: the workspaces again, so the page has its line missing and waits for no rows of it before
          // it says which rows are open (note 510)
          if (!W.exists(dir)) { this.refreshWorkspaces(); return; }
          this.store.put(m.id, { kind: 'wsRoot', path: dir });
        }
        const rows = await this.store.children(m.id);
        if (rows) this.postRows(m.id, rows);
        return;
      }
      case 'click': {
        const item = this.store.item(m.id);
        if (item && item.command) await cmd(item.command.command, ...(item.command.arguments || []));
        return;
      }
      case 'act': {
        const node = this.store.node(m.id);
        if (node && m.act === 'checkout') await cmd('gannet.checkout', node);
        else if (node && m.act === 'hideOwner' && node.kind === 'owner') await cmd('gannet.hideOwner', node);
        else if (node && m.act === 'show' && node.kind === 'hiddenOwner') await cmd('gannet.showOwner', node);
        else if (node && m.act === 'show' && node.kind === 'hiddenAccount') await cmd('gannet.showAccount', node);
        // a repo row's pin, or a copy row's (2026-12-05)
        else if (node && m.act === 'addRecent' && (node.kind === 'repo' || node.kind === 'checkout') && node.place === 'all') await cmd('gannet.addToRecent', node);
        else if (node && m.act === 'removeRecent' && (node.kind === 'repo' || node.kind === 'checkout') && node.place === 'recent') await cmd('gannet.removeFromRecent', node);
        // a copy row's shield (note 710 #repotab): its repo's tab on Permissions, that copy chosen; a repo row has none
        else if (node && m.act === 'permissions' && node.kind === 'checkout' && node.repo && node.checkout && typeof node.checkout.path === 'string') {
          await cmd('gannet.openRepoPanel', { repo: node.repo.fullName, ...(node.account ? { account: node.account.login } : {}), copy: node.checkout.path, view: 'permissions' });
        }
        // a repo row's button: its tab, on its one copy when it has one (note 710 #repotab)
        else if (node && m.act === 'panel' && node.kind === 'repo' && node.repo && node.account) {
          const copies = this.tree.checkouts ? this.copiesOf(node) : [];
          await cmd('gannet.openRepoPanel', { repo: node.repo.fullName, account: node.account.login, ...(copies.length === 1 && typeof copies[0].path === 'string' ? { copy: copies[0].path } : {}) });
        }
        // the ↓ of a repo row's one copy, or of a copy's own row, and the × of the box saying why it could not pull
        else if (node && this.behind && (node.kind === 'repo' || node.kind === 'checkout') && (m.act === 'pullBranch' || m.act === 'closePull')) {
          const dir = this.listingDir(node);
          if (!dir) return;
          if (m.act === 'closePull') this.behind.close(dir); else await this.behind.pull(dir, { login: node.account.login, at: m.id });
        }
        return;
      }
      // the Delete… box's buttons, for the box open (its token says which)
      // a repo row's branch drop-down (branches.js): what to list for what is typed, a fetch, a pick
      case 'branches': case 'branchFetch': {
        const dir = this.checkoutOf(m.id);
        if (!dir || (m.query != null && typeof m.query !== 'string')) return;
        const query = m.query || '';
        if (m.type === 'branchFetch') {
          if (!this.behind) return;
          const f = await this.behind.fetch(dir, this.store.node(m.id).account.login);
          this.post({ type: 'branchFetched', id: m.id, query, error: f.ok ? null : f.error });
        }
        try { this.post({ type: 'branchList', id: m.id, ...(await B.listBranches(this.run, dir, query)) }); } catch (e) {
          this.post({ type: 'branchList', id: m.id, query, error: (e && e.message) || String(e) });
        }
        return;
      }
      case 'branchSwitch': {
        const dir = this.checkoutOf(m.id);
        if (!dir) return;
        const node = this.store.node(m.id);
        const r = await B.switchBranch(this.run, dir, m.kind, m.name);
        if (!r.ok) { this.post({ type: 'branchError', id: m.id, error: r.error }); return; }
        this.post({ type: 'branchDone', id: m.id });
        if (this.behind) this.behind.recount(dir);
        await this.redrawRepo(node.repo.fullName, dir);
        return;
      }
      case 'selection':
        this.selection = Array.isArray(m.ids) && m.ids.every((id) => typeof id === 'string') ? m.ids : [];
        return;
      case 'open':   // the rows the page has open, by id: the checkouts they are in are watched (note 510)
        if (!Array.isArray(m.ids) || !m.ids.every((id) => typeof id === 'string')) return;
        this.openIds = m.ids;
        this.updateWatch();
        return;
      case 'delete':
        if (Array.isArray(m.ids) && typeof m.at === 'string') await cmd('gannet.delete', { ids: m.ids, at: m.at });
        return;
      case 'renameCheck':
        this.renameCheck(m);
        return;
      case 'rename':
        await this.rename(m);
        return;
      case 'deleteGo':
        if (this.deleteBox) await this.deleteBox.go(m.token, typeof m.name === 'string' ? m.name : '');
        return;
      case 'deleteCancel':
        if (this.deleteBox) this.deleteBox.cancel(m.token);
        return;
      case 'ws':
        if (m.act === 'add') await cmd('gannet.addWorkspace');
        // the gear: the workspace's tab, with its switches, its search and its Delete (note 710)
        else if (m.act === 'settings' && m.path && this.listedDir(m.path)) await cmd('gannet.openPermissions', { path: m.path });
        else if (m.act === 'remove' && m.path) await cmd('gannet.removeWorkspace', { path: m.path });
        else if (m.act === 'create' && m.path && typeof m.name === 'string') {
          const to = typeof m.owner === 'string' && typeof m.account === 'string' ? { owner: m.owner, account: m.account } : {};
          await cmd('gannet.newFolder', { path: m.path, name: m.name, ...to });
        }
        // a folder already there, picked from the list: one folder name in a listed directory, nothing else
        else if (m.act === 'pin' && m.path && oneName(m.name) && this.listedDir(m.path)) await cmd('gannet.pinFolder', { path: path.join(m.path, m.name) });
        return;
      case 'listFolders': {   // the folders already in the directory, listed under the name box
        if (!this.listFolders || !m.path || !this.listedDir(m.path)) return;
        this.post({ type: 'folderChoices', path: m.path, items: this.listFolders(m.path) });
        return;
      }
      case 'listOwners': {   // the owners a new folder can go under: the owner rows the tree shows
        if (!this.tree.owners) return;
        const items = (await this.tree.owners()).map((o) => ({ owner: o.owner, account: o.account.login, description: o.own ? null : `via ${o.account.login}` }));
        this.post({ type: 'ownerChoices', items });
        return;
      }
      case 'checkName': {   // the name typed in place, checked as it is typed
        if (!this.checkName || !m.path || typeof m.name !== 'string') return;
        const c = this.checkName(m.path, m.name);
        const message = !c.ok ? c.message : c.adopt ? `${m.name} exists: it will be put under an owner` : null;
        this.post({ type: 'nameCheck', path: m.path, name: m.name, message, error: !c.ok });
        return;
      }
      case 'move': {   // a new folder onto an owner row; a repo between its owner's Recent and All repos; nothing else
        const node = this.store.node(m.id), target = this.store.node(m.to);
        if (!node || !target) return;
        const mine = (t) => t.account && node.account && t.account.login === node.account.login
          && String(t.owner).toLowerCase() === String(node.repo.owner).toLowerCase();
        if (node.kind === 'newFolder' && target.kind === 'owner') await cmd('gannet.moveNewFolder', node, target);
        else if (node.kind === 'repo' && node.place === 'all' && target.kind === 'owner' && mine(target)) await cmd('gannet.addToRecent', node);
        else if (node.kind === 'repo' && node.place === 'recent' && target.kind === 'group' && target.which === 'all' && mine(target)) await cmd('gannet.removeFromRecent', node);
        return;
      }
      default:
    }
  }
}
GannetSidebar.viewType = 'gannet.main';

module.exports = { GannetSidebar, PRS_SWITCH };
