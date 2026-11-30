// The Gannet sidebar page: the workspace directories on top, then the owners and everything under them as rows.
// The extension sends rows a parent at a time; the page remembers what is open and asks for what it lacks.
// Under Node (tests) it only exports its pure parts.
(function () {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const svg = (body, fill) => `<svg viewBox="0 0 16 16" width="16" height="16" fill="${fill ? 'currentColor' : 'none'}" stroke="${fill ? 'none' : 'currentColor'}" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  // the cat: github-alt from @vscode/codicons (© Microsoft, CC BY 4.0), without the circle; padded to draw ~13 px
  const CAT_D = 'M21.035 5.257c.91 1.092 1.364 2.366 1.364 3.822 0 5.277-3.002 6.824-5.823 7.279.364.637.455 1.365.455 2.093v3.73c0 .455-.273.728-.637.728a.718.718 0 0 1-.728-.728v-3.73a2.497 2.497 0 0 0-.728-2.093l.455-1.183c2.821-.364 5.733-1.274 5.733-6.187 0-1.183-.455-2.275-1.274-3.185l-.182-.727a4.04 4.04 0 0 0 .09-2.73c-.454.09-1.364.273-2.91 1.365l-.547.09a13.307 13.307 0 0 0-6.55 0l-.547-.09C7.57 2.71 6.66 2.437 6.204 2.437c-.273.91-.273 1.91.09 2.73l-.181.727c-.91.91-1.365 2.093-1.365 3.185 0 4.822 2.73 5.823 5.732 6.187l.364 1.183c-.546.546-.819 1.274-.728 2.002v3.821a.718.718 0 0 1-.728.728.718.718 0 0 1-.728-.728V20.18c-3.002.637-4.185-.91-5.095-2.092-.455-.546-.819-1.001-1.274-1.092-.09-.091-.364-.455-.273-.819.091-.364.455-.637.82-.455.91.182 1.455.91 2 1.547.82 1.092 1.639 2.092 4.095 1.547v-.364c-.09-.728.091-1.456.455-2.093-2.73-.546-5.914-2.093-5.914-7.279 0-1.456.455-2.73 1.365-3.822-.273-1.273-.182-2.638.273-3.73l.455-.364C5.749 1.073 7.023.8 9.66 2.437a13.673 13.673 0 0 1 6.642 0C18.851.708 20.216.98 20.398 1.072l.455.364c.455 1.274.546 2.548.182 3.821z';
  const CAT = (at) => `<g transform="translate(${at}) scale(.6)"><path d="${CAT_D}"/></g>`;
  const ICONS = {
    chevron: svg('<path d="M6 4l4 4-4 4"/>'),
    file: svg('<path d="M4 1.5h5l3 3v10H4z"/><path d="M9 1.5v3h3"/>'),
    organization: svg('<circle cx="5" cy="5.5" r="1.8"/><circle cx="11" cy="5.5" r="1.8"/><path d="M1.8 12.5c.4-2.2 1.6-3.4 3.2-3.4s2.8 1.2 3.2 3.4M7.8 12.5c.4-2.2 1.6-3.4 3.2-3.4s2.8 1.2 3.2 3.4"/>'),
    account: svg('<circle cx="8" cy="5.5" r="2.5"/><path d="M3 14c.6-3 2.5-4.6 5-4.6s4.4 1.6 5 4.6"/>'),
    'github-alt': `<svg viewBox="-3 -3 30 30" width="16" height="16" fill="currentColor"><path d="${CAT_D}"/></svg>`,
    warning: svg('<path d="M8 1.8L14.6 13.8H1.4z"/><path d="M8 6.2v3.6M8 11.6v.2"/>'),
    'file-submodule': svg('<path d="M4 1.5h5l3 3v10H4z"/><path d="M6.5 9.5h3M6.5 11.5h3"/>'),
    repo: svg('<path d="M4.5 1.5h8v11h-8a1.5 1.5 0 00-1.5 1.5V3a1.5 1.5 0 011.5-1.5z"/><path d="M3 14a1.5 1.5 0 011.5-1.5h8v2h-8A1.5 1.5 0 013 14z"/>'),
    cloud: svg('<path d="M4.5 12.5a3 3 0 01-.3-6 4 4 0 017.6-.4 2.8 2.8 0 01.2 5.6"/><path d="M8 8v6M5.8 11.8L8 14l2.2-2.2"/>'),
    close: svg('<path d="M4 4l8 8M12 4l-8 8"/>'),
    add: svg('<path d="M8 3v10M3 8h10"/>'),
    // new-folder and folder: from @vscode/codicons (© Microsoft, CC BY 4.0), as VS Code 1.148 draws them: the glyphs of
    // its codicon.ttf, scaled to 16 and rounded to 0.01 (the older, square codicons were here until 2026-11-29)
    'new-folder': svg('<path d="M2.03 4.48V5.97H5.6Q5.81 5.97 5.92 5.87L7.31 4.48L5.92 3.15Q5.81 2.99 5.6 2.99H3.52Q2.88 2.99 2.45 3.44Q2.03 3.89 2.03 4.48ZM1.01 4.48Q1.01 3.47 1.73 2.75Q2.45 2.03 3.52 2.03H5.6Q6.19 1.97 6.67 2.45L8.21 4H12.48Q13.55 4 14.27 4.72Q14.99 5.44 14.99 6.51V7.25Q14.56 6.88 13.97 6.61V6.51Q14.03 5.87 13.57 5.44Q13.12 5.01 12.48 5.01H8.21L6.67 6.56Q6.19 6.99 5.6 6.99H2.03V11.52Q2.03 12.11 2.45 12.56Q2.88 13.01 3.52 13.01H6.19Q6.35 13.49 6.61 13.97H3.52Q2.45 13.97 1.73 13.25Q1.01 12.53 1.01 11.52ZM16 11.52Q16 12.75 15.39 13.76Q14.77 14.77 13.76 15.39Q12.75 16 11.52 16Q10.29 16 9.25 15.39Q8.21 14.77 7.6 13.76Q6.99 12.75 6.99 11.52Q6.99 10.29 7.6 9.25Q8.21 8.21 9.25 7.6Q10.29 6.99 11.52 6.99Q12.75 6.99 13.76 7.6Q14.77 8.21 15.39 9.25Q16 10.29 16 11.52ZM12 9.01Q12 8.8 11.87 8.64Q11.73 8.48 11.52 8.48Q11.31 8.48 11.15 8.64Q10.99 8.8 10.99 9.01V10.99H9.01Q8.8 10.99 8.64 11.15Q8.48 11.31 8.48 11.52Q8.48 11.73 8.64 11.87Q8.8 12 9.01 12H10.99V13.97Q10.99 14.19 11.15 14.35Q11.31 14.51 11.52 14.51Q11.73 14.51 11.87 14.35Q12 14.19 12 14.03V12H14.03Q14.19 12 14.35 11.87Q14.51 11.73 14.51 11.52Q14.51 11.31 14.35 11.15Q14.19 10.99 13.97 10.99H12Z"/>', true),
    folder: svg('<path d="M2.03 4.48V5.97H5.6Q5.81 5.97 5.92 5.87L7.31 4.48L5.92 3.15Q5.81 2.99 5.6 2.99H3.52Q2.88 2.99 2.45 3.44Q2.03 3.89 2.03 4.48ZM1.01 4.48Q1.01 3.47 1.73 2.75Q2.45 2.03 3.52 2.03H5.6Q6.19 1.97 6.67 2.45L8.21 4H12.48Q13.55 4 14.27 4.72Q14.99 5.44 14.99 6.51V11.52Q14.99 12.53 14.27 13.25Q13.55 13.97 12.48 13.97H3.52Q2.45 13.97 1.73 13.25Q1.01 12.53 1.01 11.52ZM2.03 6.99V11.52Q2.03 12.11 2.45 12.56Q2.88 13.01 3.52 13.01H12.48Q13.12 13.01 13.57 12.56Q14.03 12.11 14.03 11.52V6.51Q14.03 5.87 13.57 5.44Q13.12 5.01 12.48 5.01H8.21L6.67 6.56Q6.19 6.99 5.6 6.99Z"/>', true),
    // shield: from @vscode/codicons (© Microsoft, CC BY 4.0); a workspace's Permissions tab (note 108)
    shield: svg('<path fill-rule="evenodd" clip-rule="evenodd" d="M8.246 14.713a27.792 27.792 0 0 1-1.505-.953c-.501-.34-.983-.707-1.444-1.1-.458-.395-.888-.82-1.288-1.274-.4-.455-.753-.95-1.05-1.478a7.8 7.8 0 0 1-.7-1.69A7.041 7.041 0 0 1 2 6.3V3.1l.5-.5c.333 0 .656-.011.97-.036.296-.023.591-.066.882-.128.284-.062.562-.148.832-.256.284-.118.557-.261.816-.427a4.83 4.83 0 0 1 1.184-.565 4.8 4.8 0 0 1 2-.142 4.018 4.018 0 0 1 1.237.383c.199.097.392.204.58.322.26.167.535.31.821.428.27.109.547.194.831.256.291.062.587.106.884.129.311.024.634.035.967.035l.5.5v3.2a7.043 7.043 0 0 1-.256 1.919 7.804 7.804 0 0 1-.7 1.69 8.751 8.751 0 0 1-1.05 1.478c-.4.452-.829.877-1.286 1.27a15.94 15.94 0 0 1-1.448 1.1 28.71 28.71 0 0 1-1.51.956h-.508zM3 3.59V6.3c-.004.555.07 1.11.22 1.645a6.7 6.7 0 0 0 .61 1.473c.263.467.575.905.93 1.308.37.417.766.81 1.188 1.174.432.368.883.712 1.352 1.03.4.267.8.523 1.2.769.4-.242.8-.498 1.2-.768.47-.319.923-.663 1.355-1.031.421-.364.817-.756 1.186-1.172a7.8 7.8 0 0 0 .93-1.308c.261-.465.466-.96.61-1.473.15-.537.223-1.09.22-1.647V3.59c-.159 0-.313-.012-.465-.023l-.079-.006a7.95 7.95 0 0 1-1.018-.147 6.112 6.112 0 0 1-1.976-.814 5.166 5.166 0 0 0-.482-.27 3.123 3.123 0 0 0-.943-.29 3.686 3.686 0 0 0-1.558.106c-.332.108-.649.26-.94.452-.312.2-.64.372-.983.513a6.4 6.4 0 0 1-1 .307c-.335.07-.675.12-1.017.146-.174.01-.355.02-.54.026zm6.065 4.3a1.5 1.5 0 1 0-1.13 0L7.5 10.5h2l-.435-2.61z"/>', true),
    'eye-closed': svg('<path d="M3.5 6.5c1.2 1.4 2.7 2.1 4.5 2.1s3.3-.7 4.5-2.1"/><path d="M5 8.1l-.8 1.1M7 8.6l-.3 1.3M9 8.6l.3 1.3M11 8.1l.8 1.1"/>'),
    eye: svg('<path d="M3.5 8c1.2-2 2.7-3 4.5-3s3.3 1 4.5 3c-1.2 2-2.7 3-4.5 3s-3.3-1-4.5-3z"/><circle cx="8" cy="8" r="1.4"/>'),
    loading: svg('<path d="M8 2a6 6 0 106 6"/>'),
    pin: svg('<path d="M6 2.5h4M7 2.5v4L4.5 9h7L9 6.5v-4M8 9v4.5"/>'),
    unpin: svg('<path d="M6 2.5h4M7 2.5v4L4.5 9h7L9 6.5v-4M8 9v4.5M2.5 2.5l11 11"/>'),
    // a repo's tab: a small window, a box with a bar under its top edge
    panel: svg('<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M2 5.5h12"/>'),
  };
  // All repos: two of the codicon cats, one behind and above the other
  ICONS.repos = `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">${CAT('9.5 1')}${CAT('0 9.5')}</svg>`;

  const iconHtml = (icon) => {
    if (!icon || !ICONS[icon.id]) return '';
    const tint = icon.color === 'charts.green' ? ' green' : icon.color === 'descriptionForeground' ? ' dim' : '';
    return `<span class="ic${tint}">${ICONS[icon.id]}</span>`;
  };

  /** One row: indent, then the arrow column (an arrow for a parent, the icon for a leaf), label, description. */
  const OWNER = /^(owner|account-)/;
  /** Where a repo row sits: 'recent' (straight under its owner), 'all' (inside All repos), or null for any other row. */
  function placeOf(id) {
    const s = String(id);
    if (/^o:[^/]+\/all\/r:[^/]+\/[^/]+$/.test(s)) return 'all';
    if (/^o:[^/]+\/r:[^/]+\/[^/#]+(#\d+)?$/.test(s)) return 'recent';
    return null;
  }
  const ownerIdOf = (id) => String(id).split('/')[0];
  /** A drag may land here: a new-folder row onto an owner row other than its own; a repo from All repos onto its
   *  owner (into Recent); a Recent repo onto its owner's All repos (out of Recent). */
  function canDrop(drag, over) {
    if (!drag || !over) return false;
    const place = placeOf(drag.id);
    if (place === 'all') return OWNER.test(over.contextValue || '') && over.id === ownerIdOf(drag.id);
    if (place === 'recent') return over.contextValue === 'group-all' && over.id === ownerIdOf(drag.id) + '/all';
    if (drag.contextValue !== 'newfolder' || !OWNER.test(over.contextValue || '')) return false;
    return !String(drag.id).startsWith(over.id + '/');
  }

  const recentButton = (id) => ({
    all: `<button class="act" data-act="addRecent" title="Add to Recent">${ICONS.pin}</button>`,
    recent: `<button class="act" data-act="removeRecent" title="Remove from Recent">${ICONS.unpin}</button>`,
  })[placeOf(id)] || '';

  /** features: what the host says the page may draw beyond the rows; `prs`, whether the PRs part is on: the repo line's button is titled PRs and Commits, or Commits when `prs` is false. */
  function rowHtml(row, depth, { open = false, loading = false, focused = false } = {}, features = {}) {
    const panelButton = `<button class="act" data-act="panel" title="${features.prs === false ? 'Commits' : 'PRs and Commits'}">${ICONS.panel}</button>`;
    const ctx = esc(JSON.stringify({ webviewSection: 'row', viewItem: row.contextValue || '', nodeId: row.id, preventDefaultContextMenuItems: true }));
    const twistie = loading ? `<span class="spin">${ICONS.loading}</span>`
      : row.hasChildren ? `<span class="chev${open ? ' open' : ''}">${ICONS.chevron}</span>`
        : iconHtml(row.icon).replace('class="ic', 'class="lic');
    return `<div class="row${focused ? ' focused' : ''}" role="treeitem" data-id="${esc(row.id)}"`
      + `${row.hasChildren ? ` aria-expanded="${open}"` : ''} data-vscode-context='${ctx}' title="${esc(row.tooltip || '')}"`
      + (row.contextValue === 'newfolder' || placeOf(row.id) ? ' draggable="true"' : '')
      + (OWNER.test(row.contextValue || '') || row.contextValue === 'group-all' ? ' data-drop="1"' : '')
      + ` style="padding-left: ${depth * 8 + 4}px">`
      + `<span class="tw">${twistie}</span>${row.hasChildren ? iconHtml(row.icon) : ''}`
      + `<span class="label">${esc(row.label)}</span>${row.description ? `<span class="desc">${esc(row.description)}</span>` : ''}`
      + (/^repo-/.test(row.contextValue || '') ? `<span class="acts">${recentButton(row.id)}${panelButton}<button class="act" data-act="checkout" title="${row.contextValue === 'repo-remote' ? 'Check Out' : 'Check Out Another Copy'}">${ICONS.cloud}</button></span>` : '')
      // the eye says what the row is, as the PRs panel's: open on one shown (a click hides it), closed on one hidden
      + (/^hidden-/.test(row.contextValue || '') ? `<span class="acts"><button class="act" data-act="show" title="${row.contextValue === 'hidden-owner' ? 'Show Owner' : 'Show Account'}">${ICONS['eye-closed']}</button></span>` : '')
      + (row.contextValue === 'owner' ? `<span class="acts"><button class="act" data-act="hideOwner" title="Hide Owner">${ICONS.eye}</button></span>` : '')
      + '</div>';
  }

  /** The workspace panel: one row per directory with New Folder… always shown and its hover buttons, then Add Workspace…. While a new folder is
   *  being named, its name box (and the check's message) sits under that directory's row, as Explorer's does. */
  function workspacesHtml(items, naming = null, features = {}) {
    const picking = naming && naming.step === 'owner';
    const choices = () => (naming.owners == null ? '<div class="hint info">Loading owners…</div>'
      : !naming.owners.length ? '<div class="hint error">No GitHub owner to put it under: add an account first.</div>'
      : `<div class="hint info">Put ${esc(naming.name)} under…</div>` + naming.owners.map((o, i) => `<div class="ws pick${i === naming.sel ? ' sel' : ''}" data-i="${i}">`
        + `<span class="lic">${o.description ? ICONS.organization : ICONS.account}</span><span class="label">${esc(o.owner)}</span>${o.description ? `<span class="desc">${esc(o.description)}</span>` : ''}</div>`).join(''));
    const box = (w) => (!naming || naming.path !== w.path ? ''
      : `<div class="ws naming"><span class="lead"></span><span class="lic">${ICONS['new-folder']}</span><input class="name" type="text" spellcheck="false" value="${esc(naming.name)}"${picking ? ' readonly' : ''} aria-label="New folder name"></div>`
        + (picking ? choices() : naming.message ? `<div class="hint ${naming.error ? 'error' : 'info'}">${esc(naming.message)}</div>` : ''));
    // Remove leads the row, in a slot that is there when hidden, so the folder and its name sit indented as a GitHub row's
    // do after its arrow (Sean, 2026-11-29); the other rows keep the slot, empty, to line up
    return items.map((w) => `<div class="ws${w.missing ? ' missing' : ''}" data-path="${esc(w.path)}" title="${esc(w.path)}">`
      + `<span class="lead"><button class="act" data-act="remove" title="Remove from List">${ICONS.close}</button></span>`
      + `<span class="lic">${ICONS.folder}</span><span class="label">${esc(w.label)}</span>${w.missing ? '<span class="desc">Missing</span>' : ''}`
      + (w.missing ? '' : `<span class="keep"><button class="act" data-act="newFolder" title="Create New Local Repo Folder…">${ICONS['new-folder']}</button>`
        + `${features.agents === true ? `<button class="act" data-act="permissions" title="Permissions">${ICONS.shield}</button>` : ''}</span>`)
      + '</div>' + box(w)).join('')
      + `<div class="ws add" data-act="add" title="Add a directory you keep repos in to this list"><span class="lead"></span><span class="lic">${ICONS.add}</span><span class="label">Add Workspace…</span></div>`;
  }

  /**
   * Sticky scroll, as VS Code's Explorer: which rows of `list` (indexes, outermost first) stay pinned at the top of the
   * tree when it is scrolled `offset` px, rows `h` px high. A parent is pinned while the first row under the pinned ones
   * is inside it; when the next row is outside it, it is let go.
   */
  function stickyChain(list, offset, h, max = 5) {
    const chain = [];
    if (!(offset > 0) || !list.length) return chain;
    while (chain.length < max) {
      const i = Math.ceil((offset + chain.length * h) / h);   // the first row whose top is under the pinned rows
      if (i >= list.length) break;
      const anc = [];                                          // its parents, outermost first
      for (let j = i - 1, d = list[i].depth; j >= 0 && d > 0; j--) if (list[j].depth < d) { anc.unshift(j); d = list[j].depth; }
      if (anc.length <= chain.length || chain.some((x, k) => anc[k] !== x)) break;
      chain.push(anc[chain.length]);
    }
    return chain;
  }

  /** The rows on screen, depth first: an open parent's children once they have arrived. */
  function visible(roots, kids, open) {
    const out = [];
    const walk = (rows, depth) => {
      for (const row of rows) {
        out.push({ row, depth });
        if (row.hasChildren && open.has(row.id) && kids.has(row.id)) walk(kids.get(row.id), depth + 1);
      }
    };
    walk(roots, 0);
    return out;
  }

  /** What a key does, as a native tree: move, open, close, go to parent or child, or activate. */
  function move(key, focusId, list, open) {
    const i = list.findIndex((v) => v.row.id === focusId);
    if (i < 0) return list.length && /^Arrow/.test(key) ? { focus: list[0].row.id } : {};
    const { row, depth } = list[i];
    switch (key) {
      case 'ArrowDown': return i + 1 < list.length ? { focus: list[i + 1].row.id } : {};
      case 'ArrowUp': return i > 0 ? { focus: list[i - 1].row.id } : {};
      case 'ArrowRight':
        if (!row.hasChildren) return {};
        if (!open.has(row.id)) return { expand: row.id };
        return list[i + 1] && list[i + 1].depth > depth ? { focus: list[i + 1].row.id } : {};
      case 'ArrowLeft':
        if (row.hasChildren && open.has(row.id)) return { collapse: row.id };
        for (let j = i - 1; j >= 0; j--) if (list[j].depth < depth) return { focus: list[j].row.id };
        return {};
      case 'Enter': case ' ': return { activate: row.id };
      default: return {};
    }
  }

  /** The tree before its first rows: a spinning row, so a slow GitHub shows as loading, not as nothing. */
  const loadingHtml = () => `<div class="row" style="padding-left: 4px"><span class="tw"><span class="spin">${ICONS.loading}</span></span><span class="label desc">Loading repos…</span></div>`;

  const api = { esc, ICONS, loadingHtml, rowHtml, workspacesHtml, visible, stickyChain, move, canDrop, placeOf };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  // ---- in the webview ----
  const vscode = acquireVsCodeApi();
  const saved = vscode.getState() || {};
  const openState = saved.open || {};          // id -> true/false, set by the user; else the row's own default
  let roots = [], kids = new Map(), byId = new Map(), asked = new Set(), loading = new Set(), wsItems = [], naming = null, rootsIn = false, wsIn = false, focus = saved.focus || null;
  const $ws = document.getElementById('ws'), $tree = document.getElementById('tree'), $sticky = document.getElementById('sticky');
  let shownList = [], stickyKey = '', stickyRaf = 0;
  let features = {};   // from the host, before the rows: whether the PRs part is on (a repo's button is PRs and Commits, or Commits), whether a workspace's line has the shield

  const isOpen = (row) => (row.id in openState ? openState[row.id] : !!row.expanded);
  const openSet = () => { const s = new Set(); for (const r of byId.values()) if (r.hasChildren && isOpen(r)) s.add(r.id); return s; };
  const save = () => vscode.setState({ open: openState, focus });

  // the name box survives redraws: the panel is redrawn whenever rows arrive, so the caret is put back
  function drawWs() {
    const input = $ws.querySelector('input.name');
    const had = input && document.activeElement === input ? [input.selectionStart, input.selectionEnd] : null;
    if (naming && !wsItems.some((w) => w.path === naming.path && !w.missing)) naming = null;   // its directory went
    $ws.innerHTML = wsIn ? workspacesHtml(wsItems, naming, features) : '';   // not a lone Add Workspace… before the list comes
    const box = $ws.querySelector('input.name');
    if (box && (had || naming.focus)) { box.focus(); if (had) box.setSelectionRange(had[0], had[1]); naming.focus = false; }
  }
  function endNaming() { if (naming) { naming = null; drawWs(); } }

  function render() {
    drawWs();
    const open = openSet();
    const list = visible(roots, kids, open);
    if (!rootsIn) { $tree.innerHTML = loadingHtml(); return list; }
    $tree.innerHTML = list.map(({ row, depth }) => rowHtml(row, depth, { open: open.has(row.id), loading: loading.has(row.id), focused: row.id === focus }, features)).join('');
    shownList = list; stickyKey = null; drawSticky();
    for (const { row } of list) {   // an open row without its children asks once per redraw
      if (open.has(row.id) && !kids.has(row.id) && !asked.has(row.id)) {
        asked.add(row.id); loading.add(row.id);
        vscode.postMessage({ type: 'expand', id: row.id });
      }
    }
    const f = focus && $tree.querySelector(`[data-id="${CSS.escape(focus)}"]`);
    if (f && document.activeElement === $tree) f.scrollIntoView({ block: 'nearest' });
    return list;
  }

  // the pinned parents (stickyChain): drawn again only when the chain changes
  const rowH = () => ($tree.firstElementChild && $tree.firstElementChild.offsetHeight) || 22;
  function drawSticky() {
    const chain = rootsIn ? stickyChain(shownList, -$tree.getBoundingClientRect().top, rowH()) : [];
    const key = chain.map((i) => shownList[i].row.id).join('\n');
    if (key === stickyKey) return;
    stickyKey = key;
    $sticky.innerHTML = chain.length ? '<div class="rows">' + chain.map((i) => rowHtml(shownList[i].row, shownList[i].depth, { open: true }, features)
      .replace(' draggable="true"', '').replace(' data-drop="1"', '')).join('') + '</div>' : '';
  }
  window.addEventListener('scroll', () => { if (!stickyRaf) stickyRaf = requestAnimationFrame(() => { stickyRaf = 0; drawSticky(); }); }, { passive: true });
  window.addEventListener('resize', () => drawSticky());
  // a pinned row clicked: the tree scrolls to that row, put where it was pinned, as Explorer does
  $sticky.addEventListener('click', (e) => {
    const r = e.target.closest('.row'); if (!r) return;
    const real = $tree.querySelector(`[data-id="${CSS.escape(r.dataset.id)}"]`); if (!real) return;
    const at = [...$sticky.querySelectorAll('.row')].indexOf(r);
    window.scrollBy(0, real.getBoundingClientRect().top - at * rowH());
    focus = r.dataset.id; save(); render(); $tree.focus({ preventScroll: true });
  });

  function toggle(id) { const r = byId.get(id); if (!r) return; openState[id] = !isOpen(r); save(); render(); }
  function activate(id) {
    const r = byId.get(id);
    if (!r) return;
    if (r.hasChildren) toggle(id);
    if (r.clickable) vscode.postMessage({ type: 'click', id });
  }

  window.addEventListener('message', (e) => {
    const m = e.data || {};
    if (m.type === 'features') { features = { prs: m.prs !== false, agents: m.agents === true }; render(); }
    else if (m.type === 'workspaces') { wsItems = m.items || []; wsIn = true; render(); }
    else if (m.type === 'ownerChoices') {
      if (naming && naming.step === 'owner') { naming.owners = m.items || []; naming.sel = 0; drawWs(); }
    }
    else if (m.type === 'nameCheck') {   // only the answer for what is in the box now
      if (naming && naming.path === m.path && naming.name === m.name) { naming.message = m.name ? m.message : null; naming.error = !!m.error; drawWs(); }
    }
    else if (m.type === 'rows') {
      for (const r of m.rows || []) byId.set(r.id, r);
      if (m.parent == null) { roots = m.rows || []; rootsIn = true; } else kids.set(m.parent, m.rows || []);
      loading.delete(m.parent);
      render();
    } else if (m.type === 'reset') {
      roots = []; kids = new Map(); byId = new Map(); asked = new Set(); loading = new Set(); rootsIn = false;
      render();
      vscode.postMessage({ type: 'ready' });
    }
  });

  $tree.addEventListener('click', (e) => {
    const rowEl = e.target.closest('.row');
    if (!rowEl) return;
    const id = rowEl.dataset.id;
    focus = id; save();
    const act = e.target.closest('[data-act]');
    if (act) { e.stopPropagation(); vscode.postMessage({ type: 'act', act: act.dataset.act, id }); return; }
    activate(id);
    $tree.focus();
  });
  $tree.addEventListener('keydown', (e) => {
    const open = openSet();
    const r = move(e.key, focus, visible(roots, kids, open), open);
    if (!Object.keys(r).length) return;
    e.preventDefault();
    if (r.focus) { focus = r.focus; save(); render(); }
    if (r.expand) { openState[r.expand] = true; save(); render(); }
    if (r.collapse) { openState[r.collapse] = false; save(); render(); }
    if (r.activate) activate(r.activate);
  });
  // drag a new folder onto another owner row, or a repo between its owner's Recent and All repos
  let dragId = null;
  const overRow = (e) => { const el = e.target.closest('.row[data-drop]'); return el ? { el, row: byId.get(el.dataset.id) } : null; };
  const clearDrop = () => { for (const el of $tree.querySelectorAll('.row.drop')) el.classList.remove('drop'); };
  $tree.addEventListener('dragstart', (e) => {
    const el = e.target.closest('.row[draggable]');
    if (!el) return;
    dragId = el.dataset.id;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragId);
  });
  $tree.addEventListener('dragover', (e) => {
    const o = overRow(e);
    clearDrop();
    if (!o || !canDrop(byId.get(dragId), o.row)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    o.el.classList.add('drop');
  });
  $tree.addEventListener('dragleave', (e) => { if (!$tree.contains(e.relatedTarget)) clearDrop(); });
  $tree.addEventListener('drop', (e) => {
    const o = overRow(e);
    clearDrop();
    if (o && canDrop(byId.get(dragId), o.row)) { e.preventDefault(); vscode.postMessage({ type: 'move', id: dragId, to: o.row.id }); }
    dragId = null;
  });
  $tree.addEventListener('dragend', () => { dragId = null; clearDrop(); });

  $ws.addEventListener('click', (e) => {
    const pick = e.target.closest('.ws.pick');
    if (pick) { choose(Number(pick.dataset.i)); return; }
    const act = e.target.closest('[data-act]');
    if (!act) return;
    if (act.dataset.act === 'add') { vscode.postMessage({ type: 'ws', act: 'add' }); return; }
    const row = e.target.closest('.ws');
    if (act.dataset.act === 'newFolder') { naming = { path: row.dataset.path, name: '', message: null, error: false, focus: true }; drawWs(); return; }
    vscode.postMessage({ type: 'ws', act: act.dataset.act, path: row.dataset.path });
  });

  $ws.addEventListener('input', (e) => {
    if (!naming || naming.step === 'owner' || !e.target.matches('input.name')) return;
    naming.name = e.target.value;
    if (!naming.name) { naming.message = null; naming.error = false; drawWs(); return; }
    vscode.postMessage({ type: 'checkName', path: naming.path, name: naming.name });
  });
  $ws.addEventListener('keydown', (e) => {
    if (!naming || !e.target.matches('input.name')) return;
    if (e.key === 'Escape') { e.preventDefault(); endNaming(); return; }
    if (naming.step === 'owner') {
      const n = (naming.owners || []).length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (n) { naming.sel = (naming.sel + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; drawWs(); } return; }
      if (e.key === 'Enter') { e.preventDefault(); choose(naming.sel); }
      return;
    }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (!naming.name.trim() || naming.error) return;   // the message says why
    Object.assign(naming, { step: 'owner', owners: null, sel: 0, message: null });
    drawWs();
    vscode.postMessage({ type: 'listOwners' });
  });
  function choose(i) {
    const o = naming && naming.owners && naming.owners[i];
    if (!o) return;
    const { path, name } = naming;
    naming = null; drawWs();
    vscode.postMessage({ type: 'ws', act: 'create', path, name, owner: o.owner, account: o.account });
  }
  // a click on an owner picks it; the name box keeps the focus, so the click is not a click away
  $ws.addEventListener('mousedown', (e) => { if (e.target.closest('.ws.pick')) e.preventDefault(); });
  // clicking elsewhere cancels, as in Explorer's name box; a redraw replacing the box is not a click away
  $ws.addEventListener('focusout', (e) => {
    if (!e.target.matches || !e.target.matches('input.name')) return;
    setTimeout(() => { if (naming && !$ws.contains(document.activeElement)) endNaming(); }, 0);
  });

  render();   // Loading… at once
  vscode.postMessage({ type: 'ready' });
})();
