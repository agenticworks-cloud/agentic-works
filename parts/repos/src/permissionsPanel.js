'use strict';
// A workspace's Permissions tab (note 108, "A workspace's tab"): one per workspace, in the main editor area where a file
// would open and never among the chats. It shows and changes the workspace's switches through the Agents part's
// commands (perch.permissions.get and .set) and draws them with media/permissions.js. The page says which switch was
// clicked and what it should become; the Agents part checks it. After a reload VS Code hands back what the page saved,
// its { path }: the tab comes back only for a workspace that is still listed. Nothing here ever makes the Agents part
// wait: this side only answers commands and asks one.
const crypto = require('crypto');
const fs = require('fs');
const nodePath = require('path');
const { pickColumn } = require('./repoPanel');

const VIEW_TYPE = 'gannet.permissions';

/**
 * @param o.vscode  the vscode module
 * @param o.media   the Repos part's media folder (a Uri)
 * @param o.run     (id, ...args) => Promise, as vscode.commands.executeCommand
 * @param o.listed  () => the workspaces on the list that exist; no other path gets a tab
 * @param o.label   (path) => the workspace as the list names it (/git, ~)
 * @param o.home    the home folder: the page of a workspace that is it, or holds it, says its dot folders are not covered
 * @param o.realpath  (path) => where it lands, as fs.realpathSync (the default) says
 */
function createPermissionsPanels({ vscode, media, run, listed, label, home, realpath = fs.realpathSync }) {
  const tabs = new Map();   // path → its tab
  let stopped = false;
  const isListed = (p) => typeof p === 'string' && p !== '' && listed().includes(p);
  // as the Agents part judges home's own: named or where it lands, in any case (ſ as s, ẞ as ß too) and composed or
  // not, as a Mac's disk compares names
  const fold = (p) => nodePath.resolve(p).toLowerCase().normalize('NFC').toUpperCase().toLowerCase().normalize('NFC');
  const land = (p) => { try { return fold(realpath(p)); } catch (_) { return fold(p); } };
  const holds = (a, b) => { const rel = nodePath.relative(a, b); return !(rel === '..' || rel.startsWith('..' + nodePath.sep) || nodePath.isAbsolute(rel)); };   // `..odd` is a name
  const holdsHome = (p) => typeof home === 'string' && home !== '' && (holds(fold(p), fold(home)) || holds(land(p), land(home)));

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
<link rel="stylesheet" href="${file('permissions.css')}">
</head>
<body><script nonce="${nonce}" src="${file('permissions.js')}"></script></body>
</html>`;
  }

  const post = (tab, m) => {
    if (tab.disposed) return;
    try { Promise.resolve(tab.panel.webview.postMessage(m)).catch(() => {}); } catch (_) { /* closing */ }
  };

  /** Asks the Agents part and draws its answer; anything but a view (no answer, a throw, null) is "not running". */
  async function ask(tab, id, arg) {
    let view;
    try { view = await run(id, arg); } catch (_) { view = undefined; }
    if (view && typeof view === 'object' && Array.isArray(view.rows)) post(tab, { type: 'view', view, label: tab.label, path: tab.path, home: tab.home });
    else post(tab, { type: 'notRunning', path: tab.path, label: tab.label, home: tab.home });
  }
  const read = (tab) => ask(tab, 'perch.permissions.get', tab.path);

  async function onMessage(tab, m) {
    if (stopped || !m || typeof m !== 'object') return;
    if (m.type === 'ready' || m.type === 'retry') await read(tab);
    else if (m.type === 'set' && typeof m.row === 'string' && typeof m.value === 'boolean') {
      await ask(tab, 'perch.permissions.set', { path: tab.path, row: m.row, value: m.value });
    }
  }

  function attach(panel, path) {
    const tab = { path, label: label(path), home: holdsHome(path), panel, disposed: false };
    tabs.set(path, tab);
    panel.title = tab.label;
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

  /** Opens the workspace's tab, or shows it. 'shown', or undefined for a spec that is not a listed workspace. */
  async function open(spec) {
    if (stopped || !spec || typeof spec !== 'object' || !isListed(spec.path)) return undefined;
    const tab = tabs.get(spec.path);
    if (tab) { tab.panel.reveal(); return 'shown'; }
    const column = pickColumn(groups());
    const panel = vscode.window.createWebviewPanel(VIEW_TYPE, label(spec.path), column === 'beside' ? vscode.ViewColumn.Beside : column,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media] });
    attach(panel, spec.path);
    return 'shown';
  }

  const registration = vscode.window.registerWebviewPanelSerializer(VIEW_TYPE, {
    async deserializeWebviewPanel(panel, saved) {
      const path = saved && typeof saved === 'object' ? saved.path : undefined;
      if (stopped || !isListed(path) || tabs.has(path)) { panel.dispose(); return; }
      attach(panel, path);
    },
  });

  return {
    open,
    dispose() { stopped = true; registration.dispose(); },
  };
}

module.exports = { createPermissionsPanels, VIEW_TYPE };
