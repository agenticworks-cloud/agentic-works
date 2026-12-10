'use strict';
// A workspace's Permissions tab (note 108, "A workspace's tab"): one per workspace, in the main editor area where a
// file would open and never among the chats. It shows and changes the workspace's switches through src/switches.js
// (the Agents part's commands) and draws them with media/permissions.js. The page says which switch was clicked and
// what it should become; the Agents part checks it. A copy has no tab of its own: its path opens its repo's tab on
// Permissions (src/repoPanel.js). After a reload VS Code hands back what the page saved, its { path }: the tab comes
// back only for a workspace that is still listed. Nothing here ever makes the Agents part wait: this side only
// answers commands and asks one.
const crypto = require('crypto');
const { pickColumn } = require('./repoPanel');

const VIEW_TYPE = 'gannet.permissions';

/**
 * @param o.vscode    the vscode module
 * @param o.media     the Repos part's media folder (a Uri)
 * @param o.switches  src/switches.js's: which paths are workspaces or copies, the title, and the Agents part's answers
 * @param o.openCopy  ({ path, repo, login? }) => Promise<'shown' | undefined>: opens a copy's repo's tab on Permissions
 */
function createPermissionsPanels({ vscode, media, switches, openCopy }) {
  const tabs = new Map();   // path → its tab
  let stopped = false;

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
<link rel="stylesheet" href="${file('permissions.css')}">
</head>
<body><script nonce="${nonce}" src="${file('switches.js')}"></script><script nonce="${nonce}" src="${file('permissions.js')}"></script></body>
</html>`;
  }

  const post = (tab, m) => {
    if (tab.disposed) return;
    try { Promise.resolve(tab.panel.webview.postMessage(m)).catch(() => {}); } catch (_) { /* closing */ }
  };

  // A workspace that left the list while its tab is open is asked about no more: switches would take it for a copy.
  async function onMessage(tab, m) {
    if (stopped || !m || typeof m !== 'object' || !switches.isListed(tab.path)) return;
    if (m.type === 'ready' || m.type === 'retry') {
      post(tab, await switches.read(tab.path));
      post(tab, await switches.readSearch(tab.path));
    } else if (m.type === 'searchSet' && typeof m.value === 'boolean') post(tab, await switches.setSearch(tab.path, m.value));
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
    panel.onDidDispose(() => { tab.disposed = true; if (tabs.get(path) === tab) tabs.delete(path); });
    return tab;
  }

  const groups = () => {
    const tg = vscode.window.tabGroups;
    return ((tg && tg.all) || []).map((g) => ({
      viewColumn: g.viewColumn, isActive: !!g.isActive,
      viewTypes: (g.tabs || []).map((t) => (t && t.input && typeof t.input.viewType === 'string' ? t.input.viewType : '')),
    }));
  };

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
    const column = pickColumn(groups());
    const panel = vscode.window.createWebviewPanel(VIEW_TYPE, switches.labelOf(path), column === 'beside' ? vscode.ViewColumn.Beside : column,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media] });
    attach(panel, path);
    return 'shown';
  }

  const registration = vscode.window.registerWebviewPanelSerializer(VIEW_TYPE, {
    async deserializeWebviewPanel(panel, saved) {
      const path = saved && typeof saved === 'object' ? saved.path : undefined;
      if (stopped || !switches.isListed(path) || tabs.has(path)) { panel.dispose(); return; }
      attach(panel, path);
    },
  });

  return {
    open,
    dispose() { stopped = true; registration.dispose(); },
  };
}

module.exports = { createPermissionsPanels, VIEW_TYPE };
