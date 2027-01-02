'use strict';
// A workspace's tab (note 710, "A workspace's tab"), which its line's gear opens: one per workspace, in the main editor
// area where a file would open and never among the chats. Under the workspace's name it shows and changes the
// workspace's switches and its codebase search through src/switches.js (the Agents part's commands) while that part
// is on, and last it has the workspace's Delete (Sean, 2026-12-13: "can we move the trash icon function into the
// permissions panel?"), whose box is the Repos view's (src/deleteBox.js). media/permissions.js draws it. The page says
// which switch was clicked and what it should become; the Agents part checks it. A copy has no tab of its own: its
// path opens its repo's tab on Permissions (src/repoPanel.js). After a reload VS Code hands back what the page saved,
// its { path }: the tab comes back only for a workspace that is still listed. So does one left in the window as the
// extensions restarted, by its name (leftTabs.js). Nothing here ever makes the Agents part wait: this side only answers
// commands and asks one.
const crypto = require('crypto');
const { pickColumn } = require('./repoPanel');
const { tabsOf, closeTabs, followLeft } = require('./leftTabs');

const VIEW_TYPE = 'gannet.permissions';
const AGENTS_SWITCH = 'agenticWorks.agents.enabled';
const NO_DELETE = { can: () => false, open() {}, go() {}, cancel() {}, closed() {}, resend() {} };

/**
 * @param o.vscode    the vscode module
 * @param o.media     the Repos part's media folder (a Uri)
 * @param o.switches  src/switches.js's: which paths are workspaces or copies, the title, and the Agents part's answers
 * @param o.openCopy  ({ path, repo, login? }) => Promise<'shown' | undefined>: opens a copy's repo's tab on Permissions
 * @param o.deleting  a workspace's Delete: can(path), whether its tab has one (not home, nor what holds it); open(path),
 *                    the box for it; go(token, name) and cancel(token), the box's buttons; closed(path), its tab gone;
 *                    resend(), the box open, drawn again where it is
 * @param o.reloading whether the window is about to be loaded again (addedFolder.js): its tabs come back then
 */
function createPermissionsPanels({ vscode, media, switches, openCopy, deleting, reloading = false }) {
  const tabs = new Map();   // path → its tab
  const del = { ...NO_DELETE, ...(deleting || {}) };
  let stopped = false;
  // the Agents part's switch, on unless set off: while it is off, the tab holds only Delete and nothing is asked
  const agentsOn = () => vscode.workspace.getConfiguration('agenticWorks').get('agents.enabled', true) !== false;

  function htmlFor(webview) {
    const nonce = crypto.randomBytes(16).toString('base64').replace(/[^A-Za-z0-9]/g, '');
    const file = (n) => String(webview.asWebviewUri(vscode.Uri.joinPath(media, n)));
    const csp = `default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}'`;
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${file('switches.css')}">
<link rel="stylesheet" href="${file('deletebox.css')}">
<link rel="stylesheet" href="${file('permissions.css')}">
</head>
<body><script nonce="${nonce}" src="${file('switches.js')}"></script><script nonce="${nonce}" src="${file('deletebox.js')}"></script><script nonce="${nonce}" src="${file('permissions.js')}"></script></body>
</html>`;
  }

  const post = (tab, m) => {
    if (tab.disposed) return;
    try { Promise.resolve(tab.panel.webview.postMessage(m)).catch(() => {}); } catch (_) { /* closing */ }
  };

  /** What the tab holds: its name, its switches and search while the Agents part is on, its Delete where it has one
   *  (`forGood`: a remote window, which has no Trash). */
  const workspaceOf = (path) => ({
    type: 'workspace', path, label: switches.labelOf(path), agents: agentsOn(), deletable: !!del.can(path),
    forGood: !!(vscode.env && vscode.env.remoteName),
  });

  // A workspace that left the list while its tab is open is asked about no more: switches would take it for a copy.
  async function onMessage(tab, m) {
    if (stopped || !m || typeof m !== 'object' || !switches.isListed(tab.path)) return;
    if (m.type === 'ready' || m.type === 'retry') {
      const shown = workspaceOf(tab.path);
      post(tab, shown);
      if (shown.agents) {
        post(tab, await switches.read(tab.path));
        post(tab, await switches.readSearch(tab.path));
      }
      del.resend();
    } else if (m.type === 'delete') { if (del.can(tab.path)) del.open(tab.path); }
    else if (m.type === 'deleteGo' && typeof m.token === 'number' && typeof m.name === 'string') await del.go(m.token, m.name);
    else if (m.type === 'deleteCancel' && typeof m.token === 'number') del.cancel(m.token);
    else if (m.type === 'searchSet' && typeof m.value === 'boolean') post(tab, await switches.setSearch(tab.path, m.value));
    else if (m.type === 'set' && typeof m.row === 'string' && typeof m.value === 'boolean') post(tab, await switches.set(tab.path, m.row, m.value));
    else if (m.type === 'central') await switches.openCentral();
  }

  function attach(panel, path) {
    const tab = { path, panel, disposed: false };
    tabs.set(path, tab);
    panel.title = switches.labelOf(path);
    panel.webview.options = { enableScripts: true, localResourceRoots: [media] };
    panel.webview.html = htmlFor(panel.webview);
    panel.webview.onDidReceiveMessage((m) => onMessage(tab, m));
    panel.onDidDispose(() => {
      tab.disposed = true;
      if (tabs.get(path) !== tab) return;
      tabs.delete(path);
      del.closed(path);   // a box open in it closes too
    });
    return tab;
  }

  const groups = () => {
    const tg = vscode.window.tabGroups;
    return ((tg && tg.all) || []).map((g) => ({
      viewColumn: g.viewColumn, isActive: !!g.isActive,
      viewTypes: (g.tabs || []).map((t) => (t && t.input && typeof t.input.viewType === 'string' ? t.input.viewType : '')),
    }));
  };

  /** A new tab for the workspace, in the place of its tabs in the editor: it has no page here yet, so VS Code brought
   *  them back after a reload but has not shown them, or they were left as the extensions restarted. */
  function newTab(path, old, where) {
    attach(vscode.window.createWebviewPanel(VIEW_TYPE, switches.labelOf(path), where, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media] }), path);
    return closeTabs(vscode, old);
  }
  const unshown = (path) => tabsOf(vscode, VIEW_TYPE).filter(({ tab }) => tab.label === switches.labelOf(path));

  /** Opens the workspace's tab, or shows it; a remembered copy's path opens its repo's tab (openCopy's answer).
   *  'shown', or undefined for a spec that is neither a listed workspace nor a remembered copy. */
  async function open(spec) {
    if (stopped || !spec || typeof spec !== 'object') return undefined;
    const path = spec.path;
    if (!switches.isListed(path)) {
      const copy = switches.copyOf(path);
      return copy ? openCopy(copy) : undefined;
    }
    const tab = tabs.get(path);
    if (tab) { tab.panel.reveal(); return 'shown'; }
    const old = unshown(path);
    const column = old.length ? old[0].column : pickColumn(groups());
    await newTab(path, old, column === 'beside' ? vscode.ViewColumn.Beside : column);
    return 'shown';
  }

  const registration = vscode.window.registerWebviewPanelSerializer(VIEW_TYPE, {
    async deserializeWebviewPanel(panel, saved) {
      const path = saved && typeof saved === 'object' ? saved.path : undefined;
      if (stopped || !switches.isListed(path) || tabs.has(path)) { panel.dispose(); return; }
      attach(panel, path);
    },
  });

  // a tab left in the window as the extensions restarted comes back
  const left = reloading ? null : followLeft({
    vscode, viewType: VIEW_TYPE, back: (path, { column }) => newTab(path, unshown(path), { viewColumn: column, preserveFocus: true }),
    of: (label) => { const path = switches.listedAs(label); return tabs.has(path) ? null : path; },
  });

  // the Agents part switched on or off: each tab says again what it holds
  const ws = vscode.workspace;
  const switchWatch = ws && typeof ws.onDidChangeConfiguration === 'function' ? ws.onDidChangeConfiguration((e) => {
    if (e && typeof e.affectsConfiguration === 'function' && e.affectsConfiguration(AGENTS_SWITCH)) for (const tab of tabs.values()) onMessage(tab, { type: 'retry' });
  }) : null;

  return {
    open,
    /** The Delete… box for the workspace's tab (null when it closes); none for a workspace with no tab open. */
    postBox(path, box) { const tab = tabs.get(path); if (tab) post(tab, { type: 'deleteBox', box }); },
    /** The workspace's folder went: its tab closes. */
    close(path) { const tab = tabs.get(path); if (tab) tab.panel.dispose(); },
    dispose() { stopped = true; registration.dispose(); if (left) left.dispose(); if (switchWatch) switchWatch.dispose(); },
  };
}

module.exports = { createPermissionsPanels, VIEW_TYPE };
