'use strict';
// The central Permissions tab (note 108, "The central tab"): one tab for the whole window, in the main editor area. Its
// top section, This tab, says for one Claude tab what each of the ten switches decides and where; its bottom section,
// For every tab, has the five central switches. The page (media/permissionsTab.js) only draws the HTML this file makes
// and says which switch was clicked, or which place; the Agents part's permissions host answers and changes them. The
// HTML is made here, from views the host answered, so that tests need no webview. Nothing from a view is left unescaped.
const crypto = require('crypto');
const os = require('os');
const { tildePath } = require('./gateway');
const { samePlace } = require('./permissions');
const { pickColumn } = require('./column');

const VIEW_TYPE = 'perch.permissions';
const MODE_NAMES = { default: 'Ask', acceptEdits: 'Edits', plan: 'Plan', auto: 'Auto', bypassPermissions: 'Bypass' };
const READ_NOTE = "Claude Code reads in this tab's own folder without asking.";
const MODE_LINES = {
  plan: 'In Plan, Claude Code changes nothing, so no switch answers: every question shows its card.',
  bypassPermissions: 'In Bypass, Claude Code never asks, so no switch is needed.',
  acceptEdits: 'In Edits, Claude Code edits files without asking; the switches answer the rest.',
};

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** A switch: a button the keyboard can reach; `state` is true, false or 'mixed'; data-value is what a click asks for. */
function switchHtml(row, state, label, value) {
  const s = state === true ? 'on' : state === false ? 'off' : 'mixed';
  return `<button type="button" class="sw ${s}" role="switch" data-row="${esc(row)}" data-value="${value ? 'true' : 'false'}" aria-checked="${s === 'on' ? 'true' : s === 'off' ? 'false' : 'mixed'}" aria-label="${esc(label)}"><span class="knob"></span></button>`;
}

/**
 * Where a row's answer comes from, printed with ~: a link to that folder's tab when the Repos part is there to open it.
 * A copy is linked by the Repos part's own path for it (`copies`, its gannet.copies answer, matched where they land,
 * case-folded) and named with its repo; one it does not list is plain text, as nothing would open. With no list (an
 * older Repos part), the copy's own path.
 */
function placeHtml(r, { reposOn, home, copies, realpath }) {
  if (r.kind === 'central') return '<a href="#central" data-goto="central">everywhere</a>';
  if (r.kind === 'none' || typeof r.place !== 'string') return 'no workspace';
  const tilde = (p) => tildePath(p, home || '');
  let target = r.place, repo = null;
  if (r.kind === 'copy' && Array.isArray(copies)) {
    const c = copies.find((x) => x && typeof x.path === 'string' && samePlace(x.path, r.place, realpath));
    if (c) { target = c.path; repo = typeof c.repo === 'string' && c.repo ? c.repo : null; } else target = null;
  }
  const link = (reposOn && target !== null && (r.kind === 'workspace' || r.kind === 'copy'))
    ? `<a href="#" data-place data-kind="${esc(r.kind)}" data-path="${esc(target)}">${esc(tilde(target))}</a>` : esc(tilde(target === null ? r.place : target));
  return r.kind === 'copy' ? link + (repo ? ` (this copy, ${esc(repo)})` : ' (this copy)') : link;
}

/**
 * The This tab section; `view` is tabView's answer with the tab's name, or null for no Claude tab. o.home prints places
 * with ~; o.copies is the Repos part's list of copies, { path, repo }, when it answered.
 */
function tabHtml(view, { reposOn, home, copies, realpath } = {}) {
  if (!view) return '<section class="tab"><h2>This tab</h2><p class="dim">No Claude tab open.</p></section>';
  const mode = MODE_NAMES[view.mode] || view.mode;
  const rows = Array.isArray(view.rows) ? view.rows : [];
  const tilde = (p) => tildePath(p, home || '');
  const po = { reposOn: reposOn === true, home, copies, realpath };
  // a copy inside the tab's folder with a command's row off: a command naming no folder asks (decide's rule)
  const offNote = (r) => (typeof r.offIn === 'string' ? `<div class="note">${esc(`${tilde(r.offIn)} has it off; a command that names no folder asks.`)}</div>` : '');
  const row = (r) => `<tr class="row" data-id="${esc(r.id)}"><th scope="row">${esc(r.label)}${r.id === 'read' ? `<div class="note">${esc(READ_NOTE)}</div>` : ''}${offNote(r)}</th>`
    + `<td class="v ${r.value === true ? 'on' : 'asks'}">${r.value === true ? 'on' : 'asks'}</td><td class="p">${placeHtml(r, po)}</td></tr>`;
  return '<section class="tab">'
    + `<h2>This tab: ${esc(view.name)}, working in ${esc(view.workdir ? tilde(view.workdir) : 'no folder')} · mode: ${esc(mode)}</h2>`
    + (MODE_LINES[view.mode] ? `<p class="mode">${esc(MODE_LINES[view.mode])}</p>` : '')
    + (view.broken === true ? '<p class="broken" role="alert">The switches could not be read, so this tab asks.</p>' : '')
    + `<table><tbody>${rows.map(row).join('')}</tbody></table>`
    + "<p class=\"dim\">A file or command in another folder follows that folder's.</p>"
    + "<p class=\"dim\">Claude Code's own deny and ask rules still win over every switch.</p>"
    + '</section>';
}

/** The For every tab section: the five central switches and All, which is mixed when they differ. */
function centralHtml(view) {
  const rows = Array.isArray(view && view.rows) ? view.rows : [];
  const all = view && view.all === true ? true : view && view.all === false ? false : 'mixed';
  const line = (r) => `<tr class="row"><th scope="row">${esc(r.label)}</th><td>${switchHtml(r.id, r.value === true, r.label, r.value !== true)}</td></tr>`;
  return '<section class="central" id="central"><h2>For every tab</h2>'
    + (view && view.broken === true ? '<p class="broken" role="alert">The switches could not be read, so every tab asks.</p>' : '')
    + `<table><thead><tr><th scope="col"><span class="sr">Switch</span></th><th scope="col">${esc(view && view.title)}</th></tr></thead><tbody>`
    + `<tr class="all"><th scope="row">All</th><td>${switchHtml('all', all, 'All', all !== true)}</td></tr>`
    + rows.map(line).join('') + '</tbody></table></section>';
}

const pageHtml = (tab, central, o) => '<h1>Permissions</h1>' + tabHtml(tab, o) + centralHtml(central);

/**
 * @param o.vscode       the vscode module
 * @param o.media        the Agents part's media folder (a Uri) holding permissionsTab.js and .css
 * @param o.permissions  the permissions host: tabView, centralView, setCentral
 * @param o.run          (id, ...args) => Promise, as vscode.commands.executeCommand
 * @param o.tabOf        (sid?) => { name, workdir, mode } | null: the Claude tab asked for, else the one used last
 * @param o.home         the home folder, which places print as ~
 */
function createPermissionsTab({ vscode, media, permissions, run, tabOf, home = os.homedir() }) {
  let panel = null, pin, stopped = false, last = null, drawing = Promise.resolve();

  // whether the Repos part is there to open a place's tab, and the copies it lists (undefined when it has no such list)
  const repos = async () => {
    let ids;
    try { ids = await vscode.commands.getCommands(); } catch (_) { return { reposOn: false }; }
    const reposOn = ids.includes('gannet.openPermissions');
    if (!reposOn || !ids.includes('gannet.copies')) return { reposOn };
    let copies;
    try { const a = await run('gannet.copies'); copies = Array.isArray(a) ? a.filter((c) => c && typeof c.path === 'string') : undefined; } catch (_) { copies = undefined; }
    return { reposOn, copies };
  };
  async function html() {
    let tab = null;
    try { tab = tabOf(pin) || null; } catch (_) { tab = null; }
    let view = null;
    if (tab) { try { view = { name: tab.name, ...permissions.tabView({ workdir: tab.workdir, mode: tab.mode }) }; } catch (_) { view = null; } }
    let central;
    try { central = permissions.centralView(); } catch (_) { central = { title: '', all: false, rows: [], broken: true }; }
    return pageHtml(view, central, { ...(await repos()), home });
  }
  /** Draws the tab again; nothing is sent when it would look as it does, unless `force` (the page just started). */
  function refresh(force) {
    const go = async () => {
      if (stopped || !panel) return;
      const p = panel, h = await html();
      if (stopped || p !== panel || (!force && h === last)) return;
      last = h;
      try { await p.webview.postMessage({ type: 'html', html: h }); } catch (_) { /* closing */ }
    };
    drawing = drawing.then(go, go);
    return drawing;
  }

  function shell(webview) {
    const nonce = crypto.randomBytes(16).toString('base64').replace(/[^A-Za-z0-9]/g, '');
    const file = (n) => String(webview.asWebviewUri(vscode.Uri.joinPath(media, n)));
    const csp = `default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}'`;
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${file('permissionsTab.css')}">
</head>
<body><script nonce="${nonce}" src="${file('permissionsTab.js')}"></script></body>
</html>`;
  }

  async function onMessage(m) {
    if (stopped || !m || typeof m !== 'object') return;
    if (m.type === 'ready') await refresh(true);
    else if (m.type === 'set' && typeof m.row === 'string' && typeof m.value === 'boolean') {
      try { await permissions.setCentral(m.row, m.value); } catch (_) { /* the page shows what is kept */ }
      await refresh();
    } else if (m.type === 'place' && (m.kind === 'workspace' || m.kind === 'copy') && typeof m.path === 'string' && m.path) {
      try { await run('gannet.openPermissions', { path: m.path }); } catch (_) { /* the Repos part is off */ }
    }
  }

  function attach(p) {
    panel = p; last = null;
    p.title = 'Permissions';
    p.webview.options = { enableScripts: true, localResourceRoots: [media] };
    p.webview.html = shell(p.webview);
    p.webview.onDidReceiveMessage(onMessage);
    p.onDidDispose(() => { if (panel === p) { panel = null; pin = undefined; } });
  }

  // the editor groups as column.js reads them: each one's column, whether it is in front, its tabs' view types
  const groups = () => ((vscode.window.tabGroups && vscode.window.tabGroups.all) || []).map((g) => ({
    viewColumn: g.viewColumn, isActive: !!g.isActive,
    viewTypes: (g.tabs || []).map((t) => (t && t.input && typeof t.input.viewType === 'string' ? t.input.viewType : '')),
  }));
  /** Opens the tab, or shows it where it is; for the Claude tab `sid` names, else the one used last. A new tab opens
   *  where a file would, never among the chats, as a workspace's or a copy's tab does (column.js), so it splits the
   *  window only when every group holds chats (Sean, 2026-12-06: "can we not split the window?"). */
  async function open(sid) {
    if (stopped) return;
    pin = typeof sid === 'string' ? sid : undefined;
    if (panel) { panel.reveal(); await refresh(); return; }
    const column = pickColumn(groups());
    attach(vscode.window.createWebviewPanel(VIEW_TYPE, 'Permissions', column === 'beside' ? vscode.ViewColumn.Beside : column,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media] }));
  }
  /** The user turned to another Claude tab: This tab follows it instead of the one the menu named. */
  const follow = () => { pin = undefined; return refresh(); };

  const registration = vscode.window.registerWebviewPanelSerializer(VIEW_TYPE, {
    async deserializeWebviewPanel(p) {
      if (stopped || panel) { p.dispose(); return; }
      attach(p);
    },
  });

  return { open, refresh: () => refresh(), follow, dispose() { stopped = true; registration.dispose(); } };
}

module.exports = { createPermissionsTab, tabHtml, centralHtml, pageHtml, VIEW_TYPE };
