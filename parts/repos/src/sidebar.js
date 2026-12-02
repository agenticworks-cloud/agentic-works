'use strict';
// The Gannet sidebar: one webview view. It draws GannetTree's nodes as rows the page asks for a parent at a time,
// runs a row's click and buttons, and turns a right-click's context back into the node it was on.
const crypto = require('crypto');
const path = require('path');
const W = require('./workspaces.js');
const { createRowStore } = require('./rows.js');
const { pageHtml } = require('./page.js');
const B = require('./branches.js');

const PRS_SWITCH = 'agenticWorks.pullRequests.enabled';
const AGENTS_SWITCH = 'agenticWorks.agents.enabled';
const CONNECTIONS = 'agenticWorks.connections';   // the root's Connections page (note 110); this part never requires the root
// a folder name the page sends back: one name, not a path
const WS_ID = 'w:';   // the id of a workspace directory's own tree: w:<path>
const oneName = (n) => typeof n === 'string' && !!n.trim() && n !== '.' && n !== '..' && !/[/\\]/.test(n);

class GannetSidebar {
  constructor({ vscode, tree, workspaces, home, extensionUri, checkName = null, listFolders = null, lost = () => false, run = null }) {
    // run: the git runner (cmd, args, opts), for a repo row's branch drop-down; none, no drop-down answers
    Object.assign(this, { vscode, tree, workspaces, home, extensionUri, checkName, listFolders, lost, run });
    // whether the root lists the Connections command: asked once and kept, asked again after the extensions change
    this.commands = null;
    this.shownLink = false;   // whether the page was last told to show the link
    const ext = vscode.extensions;
    this.extSub = ext && typeof ext.onDidChange === 'function' ? ext.onDidChange(() => { this.commands = null; this.update(); }) : null;
    this.store = createRowStore(tree);
    this.view = null;
    this.deleteBox = null;   // the Delete… box (deleteBox.js), set once both are made: it posts through this view
    tree.onDidChangeTreeData(() => { this.store.clear(); this.post({ type: 'reset' }); });
    // a workspace folder's repos have their changed counts now (asked after its rows were drawn): its rows again
    if (tree.onWsFilled) tree.onWsFilled((dir) => this.redrawFolder(dir).catch(() => { /* drawn as it was */ }));
    // the PRs part's switch sets the title of the button on every repo's line that opens its tab, PRs and Commits or
    // Commits (note 109); the Agents part's, whether a workspace's line has the shield that opens its Permissions tab
    // (note 108)
    const ws = vscode.workspace;
    this.configSub = ws && typeof ws.onDidChangeConfiguration === 'function'
      ? ws.onDidChangeConfiguration((e) => { if (e.affectsConfiguration(PRS_SWITCH) || e.affectsConfiguration(AGENTS_SWITCH)) this.postFeatures(); }) : null;
  }

  /** What the page draws beyond the tree's own rows: whether the PRs part is on (the repo line's button names PRs and Commits, or only Commits), whether the Agents part is on (the workspace line's shield). */
  features() {
    const get = (k) => this.vscode.workspace.getConfiguration('agenticWorks').get(k, true) !== false;
    // connections: the GitHub section's link to the Connections page, while an account is in error or there is none
    return { type: 'features', prs: get('pullRequests.enabled'), agents: get('agents.enabled'), connections: !!(this.commands && this.commands.has(CONNECTIONS) && this.lost()) };
  }
  postFeatures() { const f = this.features(); this.shownLink = f.connections; this.post(f); }

  async hasConnections() {
    if (this.commands === null) {
      try { this.commands = new Set(await this.vscode.commands.getCommands(true)); } catch { this.commands = new Set(); }
    }
    return this.commands.has(CONNECTIONS);
  }

  /** The connection's state changed, or the extensions did: the page is told whether to show its link. */
  async update() {
    await this.hasConnections();
    if (this.features().connections !== this.shownLink) this.postFeatures();
  }

  dispose() {
    if (this.configSub) this.configSub.dispose();
    this.configSub = null;
    if (this.extSub) this.extSub.dispose();
    this.extSub = null;
  }

  resolveWebviewView(view) {
    const vs = this.vscode;
    const media = vs.Uri.joinPath(this.extensionUri, 'media');
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [media] };
    view.webview.html = pageHtml({
      cspSource: view.webview.cspSource,
      scriptUri: String(view.webview.asWebviewUri(vs.Uri.joinPath(media, 'page.js'))),
      nonce: crypto.randomBytes(16).toString('base64').replace(/[^A-Za-z0-9]/g, ''),
    });
    view.webview.onDidReceiveMessage((m) => this._handle(m));
    view.onDidDispose(() => { if (this.view === view) this.view = null; });
  }

  post(m) { if (this.view) this.view.webview.postMessage(m); }

  workspaceItems() {
    // deletable: not the home folder nor one holding it (the host refuses those whatever the page sends)
    const home = this.home && path.resolve(this.home);
    const holdsHome = (p) => { if (!home) return false; const r = path.relative(path.resolve(p), home); return !r.startsWith('..') && !path.isAbsolute(r); };
    return this.workspaces.list().map((p) => {
      const missing = !W.exists(p);
      return { path: p, label: W.tilde(p, this.home), missing, deletable: !missing && !holdsHome(p) };
    });
  }

  refreshWorkspaces() { this.post({ type: 'workspaces', items: this.workspaceItems() }); }

  /** Whether `p` is one of the listed workspace directories: the only places the page may ask about. */
  listedDir(p) { return this.workspaces.list().includes(p); }

  /** The node a command is about: a node itself, or the row a right-click's context names. */
  resolve(arg) {
    if (!arg || typeof arg !== 'object') return undefined;
    if (arg.kind) return arg;
    if (arg.nodeId) return this.store.node(arg.nodeId);
    return undefined;
  }

  /** A workspace folder's rows drawn again, where it is open: its root (w:<path>) or a folder inside a workspace. */
  async redrawFolder(dir) {
    const ids = this.store.idsWhere((n) => (n.kind === 'wsRoot' || (n.kind === 'disk' && n.ws)) && n.path === dir);
    for (const id of ids) {
      const rows = await this.store.children(id);
      if (rows) this.post({ type: 'rows', parent: id, rows });
    }
  }

  /** The one checkout of the repo a row shows, as the host knows it (never a path from the page), or null. */
  checkoutOf(id) {
    const node = typeof id === 'string' ? this.store.node(id) : null;
    if (!this.run || !node || node.kind !== 'repo' || !this.tree.checkouts) return null;
    const copies = this.tree.checkouts(node.repo);
    return copies.length === 1 ? copies[0].path : null;
  }

  /** After a switch: the rows that show the repo drawn again with its new branch, and the workspace folder holding
   *  the checkout, so its row's tooltip and changed count are read again. */
  async redrawRepo(fullName, dir) {
    const same = (n) => n.kind === 'repo' && n.repo.fullName.toLowerCase() === fullName.toLowerCase();
    const parents = new Set(this.store.idsWhere(same).map((id) => this.store.parentOf(id)).filter(Boolean));
    for (const parent of parents) {
      const rows = await this.store.children(parent);
      if (rows) this.post({ type: 'rows', parent, rows });
    }
    if (this.tree.recount) this.tree.recount(dir);
    await this.redrawFolder(path.dirname(dir)).catch(() => { /* drawn as it was */ });
  }

  async _handle(m) {
    if (!m || typeof m !== 'object') return;
    const cmd = (id, ...args) => this.vscode.commands.executeCommand(id, ...args);
    switch (m.type) {
      case 'ready': {
        await this.hasConnections();
        this.postFeatures();   // first, so the first rows drawn have their buttons
        this.refreshWorkspaces();
        if (this.deleteBox) this.deleteBox.resend();   // a page drawn again (its view hidden and shown): the box open
        const rows = await this.store.root();
        if (rows) this.post({ type: 'rows', parent: null, rows });
        return;
      }
      case 'connections':
        if (await this.hasConnections()) await cmd(CONNECTIONS, { row: 'github' });
        return;
      case 'expand': {
        // a workspace directory's tree starts at `w:<path>`, for a listed directory only
        if (typeof m.id === 'string' && m.id.startsWith(WS_ID) && !this.store.node(m.id)) {
          const dir = m.id.slice(WS_ID.length);
          if (!this.listedDir(dir) || !W.exists(dir)) return;
          this.store.put(m.id, { kind: 'wsRoot', path: dir });
        }
        const rows = await this.store.children(m.id);
        if (rows) this.post({ type: 'rows', parent: m.id, rows });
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
        else if (node && m.act === 'addRecent' && node.kind === 'repo' && node.place === 'all') await cmd('gannet.addToRecent', node);
        else if (node && m.act === 'removeRecent' && node.kind === 'repo' && node.place === 'recent') await cmd('gannet.removeFromRecent', node);
        else if (node && m.act === 'panel' && node.kind === 'repo' && node.repo && node.account) await cmd('gannet.openRepoPanel', { repo: node.repo.fullName, account: node.account.login });
        // a workspace tree's row only; its id goes along, so the box opens under it
        else if (node && m.act === 'delete' && node.kind === 'disk' && node.ws) await cmd('gannet.delete', { nodeId: m.id });
        return;
      }
      // the Delete… box's buttons, for the box open (its token says which)
      // a repo row's branch drop-down (branches.js): what to list for what is typed, a fetch, a pick
      case 'branches': case 'branchFetch': {
        const dir = this.checkoutOf(m.id);
        if (!dir || (m.query != null && typeof m.query !== 'string')) return;
        const query = m.query || '';
        if (m.type === 'branchFetch') {
          const f = await B.fetchOrigin(this.run, dir);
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
        await this.redrawRepo(node.repo.fullName, dir);
        return;
      }
      case 'deleteGo':
        if (this.deleteBox) await this.deleteBox.go(m.token, typeof m.name === 'string' ? m.name : '');
        return;
      case 'deleteCancel':
        if (this.deleteBox) this.deleteBox.cancel(m.token);
        return;
      case 'ws':
        if (m.act === 'add') await cmd('gannet.addWorkspace');
        else if (m.act === 'permissions' && m.path) await cmd('gannet.openPermissions', { path: m.path });
        else if (m.act === 'remove' && m.path) await cmd('gannet.removeWorkspace', { path: m.path });
        else if (m.act === 'create' && m.path && typeof m.name === 'string') {
          const to = typeof m.owner === 'string' && typeof m.account === 'string' ? { owner: m.owner, account: m.account } : {};
          await cmd('gannet.newFolder', { path: m.path, name: m.name, ...to });
        }
        // a folder already there, picked from the list: one folder name in a listed directory, nothing else
        else if (m.act === 'delete' && m.path && this.listedDir(m.path)) await cmd('gannet.delete', { path: m.path });   // the directory itself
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

module.exports = { GannetSidebar };
