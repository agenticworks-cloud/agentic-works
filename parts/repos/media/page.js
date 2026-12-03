// The Gannet sidebar page: the workspace directories on top, then the owners and everything under them as rows.
// The extension sends rows a parent at a time; the page remembers what is open and asks for what it lacks.
// Under Node (tests) it only exports its pure parts.
(function () {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const svg = (body, fill) => `<svg viewBox="0 0 16 16" width="16" height="16" fill="${fill ? 'currentColor' : 'none'}" stroke="${fill ? 'none' : 'currentColor'}" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  // a codicon glyph, `d` on VS Code's 16-unit grid, drawn at about 14 px in its 16 px box: an 18-unit view of it,
  // centred on (cx, cy), the middle of the glyph's own outline
  const FOLDER_ROWS = 10;   // the folders listed under the name box at most; typing narrows them
  const glyph = (d, cx = 8, cy = 8) => `<svg viewBox="${cx - 9} ${cy - 9} 18 18" width="16" height="16" fill="currentColor"><path d="${d}"/></svg>`;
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
    // new-folder, folder and shield: from @vscode/codicons (© Microsoft, CC BY 4.0), as VS Code 1.148 draws them: the
    // glyphs of its codicon.ttf, scaled to 16 and rounded to 0.01 (the older codicons were here until 2026-11-29).
    // VS Code draws them at 16 px, bigger than the panel's other icons, so here they are drawn at about 14 px, each
    // centred on its own middle: New Folder's plus reaches the glyph's bottom right corner, so centred it is level with
    // the shield (Sean, 2026-11-29: "the icons look big on the workspace lines"). The shield opens a workspace's
    // Permissions tab (note 108)
    'new-folder': glyph('M2.03 4.48V5.97H5.6Q5.81 5.97 5.92 5.87L7.31 4.48L5.92 3.15Q5.81 2.99 5.6 2.99H3.52Q2.88 2.99 2.45 3.44Q2.03 3.89 2.03 4.48ZM1.01 4.48Q1.01 3.47 1.73 2.75Q2.45 2.03 3.52 2.03H5.6Q6.19 1.97 6.67 2.45L8.21 4H12.48Q13.55 4 14.27 4.72Q14.99 5.44 14.99 6.51V7.25Q14.56 6.88 13.97 6.61V6.51Q14.03 5.87 13.57 5.44Q13.12 5.01 12.48 5.01H8.21L6.67 6.56Q6.19 6.99 5.6 6.99H2.03V11.52Q2.03 12.11 2.45 12.56Q2.88 13.01 3.52 13.01H6.19Q6.35 13.49 6.61 13.97H3.52Q2.45 13.97 1.73 13.25Q1.01 12.53 1.01 11.52ZM16 11.52Q16 12.75 15.39 13.76Q14.77 14.77 13.76 15.39Q12.75 16 11.52 16Q10.29 16 9.25 15.39Q8.21 14.77 7.6 13.76Q6.99 12.75 6.99 11.52Q6.99 10.29 7.6 9.25Q8.21 8.21 9.25 7.6Q10.29 6.99 11.52 6.99Q12.75 6.99 13.76 7.6Q14.77 8.21 15.39 9.25Q16 10.29 16 11.52ZM12 9.01Q12 8.8 11.87 8.64Q11.73 8.48 11.52 8.48Q11.31 8.48 11.15 8.64Q10.99 8.8 10.99 9.01V10.99H9.01Q8.8 10.99 8.64 11.15Q8.48 11.31 8.48 11.52Q8.48 11.73 8.64 11.87Q8.8 12 9.01 12H10.99V13.97Q10.99 14.19 11.15 14.35Q11.31 14.51 11.52 14.51Q11.73 14.51 11.87 14.35Q12 14.19 12 14.03V12H14.03Q14.19 12 14.35 11.87Q14.51 11.73 14.51 11.52Q14.51 11.31 14.35 11.15Q14.19 10.99 13.97 10.99H12Z', 8.5, 9),
    folder: glyph('M2.03 4.48V5.97H5.6Q5.81 5.97 5.92 5.87L7.31 4.48L5.92 3.15Q5.81 2.99 5.6 2.99H3.52Q2.88 2.99 2.45 3.44Q2.03 3.89 2.03 4.48ZM1.01 4.48Q1.01 3.47 1.73 2.75Q2.45 2.03 3.52 2.03H5.6Q6.19 1.97 6.67 2.45L8.21 4H12.48Q13.55 4 14.27 4.72Q14.99 5.44 14.99 6.51V11.52Q14.99 12.53 14.27 13.25Q13.55 13.97 12.48 13.97H3.52Q2.45 13.97 1.73 13.25Q1.01 12.53 1.01 11.52ZM2.03 6.99V11.52Q2.03 12.11 2.45 12.56Q2.88 13.01 3.52 13.01H12.48Q13.12 13.01 13.57 12.56Q14.03 12.11 14.03 11.52V6.51Q14.03 5.87 13.57 5.44Q13.12 5.01 12.48 5.01H8.21L6.67 6.56Q6.19 6.99 5.6 6.99Z'),
    shield: glyph('M9.23 7.25Q9.23 7.63 9.04 7.95Q8.85 8.27 8.48 8.37V9.49Q8.48 9.71 8.35 9.87Q8.21 10.03 8 10.03Q7.79 10.03 7.65 9.87Q7.52 9.71 7.52 9.49V8.37Q7.15 8.27 6.96 7.95Q6.77 7.63 6.77 7.25Q6.77 6.72 7.12 6.35Q7.47 5.97 8 5.97Q8.53 5.97 8.88 6.35Q9.23 6.72 9.23 7.25ZM7.15 2.03Q6.4 2.56 5.41 2.93Q4.43 3.31 3.36 3.41L2.51 3.52Q2.29 3.52 2.16 3.65Q2.03 3.79 1.97 4V6.77Q2.03 8.75 2.99 10.48Q3.95 12.21 5.71 13.23L7.73 14.45Q8 14.56 8.27 14.45L10.29 13.23Q12.05 12.21 13.04 10.48Q14.03 8.75 14.03 6.77V4Q14.03 3.79 13.87 3.65Q13.71 3.52 13.49 3.52L12.64 3.41Q11.57 3.31 10.59 2.93Q9.6 2.56 8.85 2.03L8.37 1.65Q8.21 1.49 8 1.49Q7.79 1.49 7.63 1.65ZM2.99 6.77V4.48L3.52 4.43Q4.69 4.27 5.79 3.84Q6.88 3.41 7.68 2.88L8 2.67L8.32 2.88Q9.12 3.41 10.21 3.84Q11.31 4.27 12.53 4.43L13.01 4.48V6.77Q13.01 8.48 12.16 9.97Q11.31 11.47 9.81 12.37L8 13.44L6.19 12.37Q4.69 11.47 3.84 9.97Q2.99 8.48 2.99 6.77Z'),
    'eye-closed': svg('<path d="M3.5 6.5c1.2 1.4 2.7 2.1 4.5 2.1s3.3-.7 4.5-2.1"/><path d="M5 8.1l-.8 1.1M7 8.6l-.3 1.3M9 8.6l.3 1.3M11 8.1l.8 1.1"/>'),
    eye: svg('<path d="M3.5 8c1.2-2 2.7-3 4.5-3s3.3 1 4.5 3c-1.2 2-2.7 3-4.5 3s-3.3-1-4.5-3z"/><circle cx="8" cy="8" r="1.4"/>'),
    loading: svg('<path d="M8 2a6 6 0 106 6"/>'),
    pin: svg('<path d="M6 2.5h4M7 2.5v4L4.5 9h7L9 6.5v-4M8 9v4.5"/>'),
    unpin: svg('<path d="M6 2.5h4M7 2.5v4L4.5 9h7L9 6.5v-4M8 9v4.5M2.5 2.5l11 11"/>'),
    // a repo's tab: a small window, a box with a bar under its top edge
    panel: svg('<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M2 5.5h12"/>'),
    // Delete…: a bin, as Explorer's
    trash: svg('<path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4M6.8 6.5v5M9.2 6.5v5"/>'),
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
  /** `base`: the indent before depth 0's arrow; a workspace's rows start under the workspace's own arrow. */
  function rowHtml(row, depth, { open = false, loading = false, focused = false, base = 4 } = {}, features = {}) {
    const panelButton = `<button class="act" data-act="panel" title="${features.prs === false ? 'Commits' : 'PRs and Commits'}">${ICONS.panel}</button>`;
    const ctx = esc(JSON.stringify({ webviewSection: 'row', viewItem: row.contextValue || '', nodeId: row.id, preventDefaultContextMenuItems: true }));
    const twistie = loading ? `<span class="spin">${ICONS.loading}</span>`
      : row.hasChildren ? `<span class="chev${open ? ' open' : ''}">${ICONS.chevron}</span>`
        : iconHtml(row.icon).replace('class="ic', 'class="lic');
    return `<div class="row${focused ? ' focused' : ''}" role="treeitem" data-id="${esc(row.id)}"`
      + `${row.hasChildren ? ` aria-expanded="${open}"` : ''} data-vscode-context='${ctx}' title="${esc(row.tooltip || '')}"`
      + (row.contextValue === 'newfolder' || placeOf(row.id) ? ' draggable="true"' : '')
      + (OWNER.test(row.contextValue || '') || row.contextValue === 'group-all' ? ' data-drop="1"' : '')
      + ` style="padding-left: ${depth * 8 + base}px">`
      + `<span class="tw">${twistie}</span>${row.hasChildren ? iconHtml(row.icon) : ''}`
      + `<span class="label">${esc(row.label)}</span>${row.description ? `<span class="desc">${esc(row.description)}</span>` : ''}`
      // a repo checked out once: its branch, a label that opens the branch drop-down under the row
      + (row.branch ? `<span class="branch" data-act="branch" role="button" title="Switch branch">${esc(row.branch)} ▾</span>` : '')
      + (/^repo-/.test(row.contextValue || '') ? `<span class="acts">${recentButton(row.id)}${panelButton}<button class="act" data-act="checkout" title="${row.contextValue === 'repo-remote' ? 'Check Out' : 'Check Out Another Copy'}">${ICONS.cloud}</button></span>` : '')
      // the eye says what the row is, as the PRs panel's: open on one shown (a click hides it), closed on one hidden
      + (/^hidden-/.test(row.contextValue || '') ? `<span class="acts"><button class="act" data-act="show" title="${row.contextValue === 'hidden-owner' ? 'Show Owner' : 'Show Account'}">${ICONS['eye-closed']}</button></span>` : '')
      + (row.contextValue === 'owner' ? `<span class="acts"><button class="act" data-act="hideOwner" title="Hide Owner">${ICONS.eye}</button></span>` : '')
      // a folder or file in a workspace's tree: Delete…, which asks first (Sean, 2026-12-01); a folder's deletes all in it
      // (Sean, 2026-12-02: "the tooltip for trash icon, say Delete recursively...")
      + (/^ws-(dir|file)$/.test(row.contextValue || '') ? `<span class="acts"><button class="act" data-act="delete" title="${row.contextValue === 'ws-dir' ? 'Delete Recursively…' : 'Delete…'}">${ICONS.trash}</button></span>` : '')
      + '</div>';
  }

  const BOX_ROWS = 5;   // the repos listed under a heading of the Delete… box at first; "N more" opens the rest
  /** Whether the Delete… box's Delete is on: checking done, every repo answered or out of time, the name typed where asked. */
  const canDelete = (box, typed) => !!box && box.state === 'checking' && !!box.ready && (!box.name || typed === box.name);
  /**
   * The Delete… box, under the line it is about (Sean, 2026-12-02: "it takes forever to generate the list on what's not
   * pushed, then it shows this giant ugly confirmation dialog"): what Delete does and what is in it, the repos with work
   * on no remote and those git couldn't answer for (BOX_ROWS of each, then how many more), how far the check has got,
   * the name to type when something is at stake, Delete and Cancel; after Delete, that it is under way, or what went
   * wrong. `box`: as the host sends it (deleteBox.js); `typed`: the name typed so far; `more`: the lists opened in full;
   * `indent`: px, under its line's icon.
   */
  function deleteBoxHtml(box, { typed = '', more = {}, indent = 46 } = {}) {
    const head = `<div class="delbox" data-token="${esc(box.token)}" tabindex="-1" style="margin-left: ${indent}px">`;
    const close = '<div class="dbtns"><button class="dbtn" data-del="cancel">Close</button></div></div>';
    if (box.state === 'refused') return head + `<div class="hint error">${esc(box.error)}</div>` + close;
    let h = head + `<div class="dtitle">${esc(box.title)}</div>` + (box.lines || []).map((l) => `<div class="dline">${esc(l)}</div>`).join('')
      + (box.facts ? `<div class="dfacts">${esc(box.facts)}</div>` : '');
    if (box.state === 'deleting') return h + `<div class="dline busy"><span class="spin">${ICONS.loading}</span>${box.forGood ? 'Deleting…' : 'Moving to the Trash…'}</div></div>`;
    if (box.state === 'failed') return h + `<div class="hint error">${esc(box.error)}</div>` + close;
    const list = (key, items, what) => items.slice(0, more[key] ? items.length : BOX_ROWS)
      .map((r) => `<div class="drepo" title="${esc(r.dir)}"><span class="dname">${esc(r.name)}</span><span class="dwhat">${esc(what(r))}</span></div>`).join('')
      + (!more[key] && items.length > BOX_ROWS ? `<div class="dmore" data-del="more" data-list="${key}" role="button" tabindex="0">${items.length - BOX_ROWS} more</div>` : '');
    const stake = box.atStake || [], unread = box.unread || [];
    if (stake.length) h += `<div class="dhead warn">⚠ ${stake.length} ${stake.length === 1 ? 'repo has' : 'repos have'} work on no remote</div>` + list('stake', stake, (r) => r.what);
    if (unread.length) {
      const late = unread.filter((r) => r.late).length, read = unread.length - late;
      h += `<div class="dhead">${esc(`? ${[read ? `${read} git couldn't read` : '', late ? `${late} not checked` : ''].filter(Boolean).join(' · ')}`)}</div>`
        + list('unread', unread, (r) => r.why);
    }
    if (box.clean) h += `<div class="dline">${esc(box.clean)}</div>`;
    if (!box.ready) h += `<div class="dline dprog"><span class="spin">${ICONS.loading}</span>Checking ${esc(box.checked)} of ${esc(box.total)}…</div>`;
    if (box.name) {
      h += `<div class="dask">Type <span class="dkey">${esc(box.name)}</span> to delete it:</div>`
        + `<input class="delname" type="text" spellcheck="false" value="${esc(typed)}" aria-label="Type ${esc(box.name)} to delete it">`;
    }
    return h + `<div class="dbtns"><button class="dbtn primary" data-del="go"${canDelete(box, typed) ? '' : ' disabled'}>Delete</button>`
      + '<button class="dbtn" data-del="cancel">Cancel</button></div></div>';
  }

  /**
   * The folders listed under the name box (Sean, 2026-12-01: "show the list of folder and allow entering new folder"):
   * those whose name holds what is typed, any case; the one named exactly first, then those it starts, then the rest,
   * each in the host's order; at most `max`, and how many more there are. `exact` is the folder named exactly, or null.
   */
  function folderMatches(folders, name, max = FOLDER_ROWS) {
    const typed = String(name || ''), q = typed.toLowerCase();
    const hits = (folders || []).filter((f) => f.name.toLowerCase().includes(q));
    const exact = hits.find((f) => f.name === typed) || null;
    const starts = hits.filter((f) => f !== exact && f.name.toLowerCase().startsWith(q));
    const list = [...(exact ? [exact] : []), ...starts, ...hits.filter((f) => f !== exact && !starts.includes(f))];
    return { shown: list.slice(0, max), more: Math.max(0, list.length - max), exact };
  }

  /** What picking a folder already there does, said under the box when the name typed is that folder's. */
  const folderHint = (f) => (f.kind === 'clone' ? `${f.name} is a clone of ${f.full}: Enter adds it to Recent if it isn't there`
    : f.kind === 'recorded' ? `${f.name} is under ${f.owner} already`
      : `${f.name} exists: it will be put under an owner`);

  /** The workspace panel: one row per directory with New Folder… always shown and its hover buttons, then Add Workspace…. While a new folder is
   *  being named, its name box (and the check's message) sits under that directory's row, as Explorer's does, and under it the folders already
   *  in the directory, to pick one instead. */
  const WS = 'w:';   // a workspace directory's tree is under the row id w:<path>
  /**
   * `tree`: each workspace's own tree (Sean, 2026-12-01: "each workspace, we can make it as tree structure? by default
   * collapsed?"): `open`, the open row ids (a workspace's is w:<path>); `kids`, rows by parent id; `loading`.
   * `del`: the Delete… box open, { box, typed, more }, drawn right under the line its box.at names, when that is shown.
   */
  function workspacesHtml(items, naming = null, features = {}, tree = null, del = null) {
    // under a line whose icon is `indent` px in
    const delBox = (id, indent) => (del && del.box && del.box.at === id ? deleteBoxHtml(del.box, { typed: del.typed, more: del.more, indent }) : '');
    const t = tree || { open: new Set(), kids: new Map(), loading: new Set() };
    const picking = naming && naming.step === 'owner';
    const choices = () => (naming.owners == null ? '<div class="hint info">Loading owners…</div>'
      : !naming.owners.length ? '<div class="hint error">No GitHub owner to put it under: add an account first.</div>'
      : `<div class="hint info">Put ${esc(naming.name)} under…</div>` + naming.owners.map((o, i) => `<div class="ws pick${i === naming.sel ? ' sel' : ''}" data-i="${i}">`
        + `<span class="lic">${o.description ? ICONS.organization : ICONS.account}</span><span class="label">${esc(o.owner)}</span>${o.description ? `<span class="desc">${esc(o.description)}</span>` : ''}</div>`).join(''));
    // the folders already there: a clone with the cat and its repo, one under an owner with the dim cat, a plain folder
    const folderRow = (f, i) => `<div class="ws pick folder${i === naming.fsel ? ' sel' : ''}" data-f="${i}" title="${esc(f.name)}">`
      + (f.kind === 'clone' ? `<span class="lic">${ICONS['github-alt']}</span>` : f.kind === 'recorded' ? `<span class="lic dim">${ICONS['github-alt']}</span>` : `<span class="lic">${ICONS.folder}</span>`)
      + `<span class="label">${esc(f.name)}</span>`
      + (f.kind === 'clone' ? `<span class="desc">${esc(f.full)}</span>` : f.kind === 'recorded' ? `<span class="desc">not on GitHub yet · ${esc(f.owner)}</span>` : '')
      + '</div>';
    const folders = () => {
      if (naming.folders == null) return '';
      const { shown, more } = folderMatches(naming.folders, naming.name);
      return shown.map(folderRow).join('') + (more ? `<div class="ws more"><span class="desc">${more} more: type to narrow</span></div>` : '');
    };
    const message = () => {
      const exact = naming.folders && naming.name ? folderMatches(naming.folders, naming.name).exact : null;
      if (exact) return `<div class="hint info">${esc(folderHint(exact))}</div>`;
      return naming.message ? `<div class="hint ${naming.error ? 'error' : 'info'}">${esc(naming.message)}</div>` : '';
    };
    const box = (w) => (!naming || naming.path !== w.path ? ''
      : `<div class="ws naming"><span class="lead"></span><span class="tw"></span><span class="lic">${ICONS['new-folder']}</span><input class="name" type="text" spellcheck="false" value="${esc(naming.name)}"${picking ? ' readonly' : ''} placeholder="New folder name, or pick one below" aria-label="New folder name"></div>`
        + (picking ? choices() : message() + folders()));
    // Remove leads the row, in a slot that is there when hidden, so the folder and its name sit indented as a GitHub row's
    // do after its arrow (Sean, 2026-11-29); the other rows keep the slot, empty, to line up
    // its folders and files, under the name box, when open: rows as the GitHub tree's, each with Delete…
    const inside = (w) => {
      const id = WS + w.path;
      if (w.missing || !t.open.has(id)) return '';
      if (!t.kids.has(id)) return `<div class="row" style="padding-left: 32px"><span class="tw"><span class="spin">${ICONS.loading}</span></span><span class="label desc">Loading…</span></div>`;
      if (!t.kids.get(id).length) return '<div class="row" style="padding-left: 32px"><span class="tw"></span><span class="label desc">Empty</span></div>';
      // a row's icon sits after its arrow column (16 px and 4 px) and 2 px more, as the workspace's folder does
      return visible(t.kids.get(id), t.kids, t.open).map(({ row, depth }) => rowHtml(row, depth + 1, { open: t.open.has(row.id), loading: t.loading.has(row.id), base: 24 }, features)
        + delBox(row.id, (depth + 1) * 8 + 24 + 22)).join('');
    };
    // the arrow after Remove opens the directory's tree; Delete… (the bin) shows on hover, not for the home folder.
    // Remove has the unpin icon, as Remove from Recent has (Sean, 2026-12-02: "the remove from list icon, instead x, show
    // unpin icon"); Add Workspace…'s plus sits under the arrows (Sean, 2026-12-02: "+ Add Workspace... line is
    // indendated, alighn with the above lines >")
    return items.map((w) => {
      const open = !w.missing && t.open.has(WS + w.path);
      return `<div class="ws${w.missing ? ' missing' : ''}" data-path="${esc(w.path)}" title="${esc(w.path)}"${w.missing ? '' : ` aria-expanded="${open}"`}>`
      + `<span class="lead"><button class="act" data-act="remove" title="Remove from List">${ICONS.unpin}</button></span>`
      + `<span class="tw">${w.missing ? '' : `<span class="chev${open ? ' open' : ''}">${ICONS.chevron}</span>`}</span>`
      + `<span class="lic">${ICONS.folder}</span><span class="label">${esc(w.label)}</span>${w.missing ? '<span class="desc">Missing</span>' : ''}`
      + (w.missing ? '' : `<span class="keep">${w.deletable ? `<button class="act hov" data-act="delete" title="Delete Recursively…">${ICONS.trash}</button>` : ''}`
        + `<button class="act" data-act="newFolder" title="Create New Local Repo Folder…">${ICONS['new-folder']}</button>`
        + `${features.agents === true ? `<button class="act" data-act="permissions" title="Permissions">${ICONS.shield}</button>` : ''}</span>`)
      + '</div>' + delBox(WS + w.path, 46) + box(w) + inside(w);
    }).join('')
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

  /**
   * A repo row's branch drop-down. `list` is the host's answer for what is typed (branches.js listBranches): the local
   * branches that match, the current one first; with text, origin's that match and how many more; `create`, the text
   * when it names no branch and git takes it as a name. The rows that can be picked, in order: local, remote, then (with
   * text) Fetch, then search again, then Create.
   */
  function branchItems(list) {
    if (!list || list.error) return [];
    return [
      ...(list.local || []).map((b) => ({ kind: 'local', name: b.name, current: !!b.current })),
      ...(list.query ? (list.remote || []).map((name) => ({ kind: 'remote', name })) : []),
      ...(list.query ? [{ kind: 'fetch' }] : []),
      ...(list.query && list.create ? [{ kind: 'create', name: list.create }] : []),
    ];
  }

  /** The row picked when a list comes: with no text, the branch used last other than the current one (as `git switch -`). */
  function firstSel(list) {
    const items = branchItems(list);
    if (list && !list.query) { const i = items.findIndex((it) => !it.current); if (i >= 0) return i; }
    return 0;
  }

  /** What a key does in the drop-down: move, pick (only from a list for what is typed now, and not while switching), close. */
  function branchKey(key, menu) {
    if (key === 'Escape') return { close: true };
    const items = menu && menu.list && menu.list.query === menu.typed ? branchItems(menu.list) : [];
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      if (!menu || !menu.list) return {};
      const n = branchItems(menu.list).length;
      return n ? { sel: key === 'ArrowDown' ? Math.min(menu.sel + 1, n - 1) : Math.max(menu.sel - 1, 0) } : {};
    }
    if (key === 'Enter') return !menu.busy && items[menu.sel] ? { pick: items[menu.sel] } : {};
    return {};
  }

  /** The drop-down, under its row: the filter, Local, On GitHub with its fetch row (with text), the new branch's row,
   *  and what is under way or what git said. `menu`: { typed, list, sel, from (the row's branch), fetching, busy, error }. */
  function branchMenuHtml(menu, indent = 30) {
    let h = `<div class="brmenu" style="margin-left: ${indent}px"><input class="brfilter" type="text" spellcheck="false" value="${esc(menu.typed)}"`
      + ' placeholder="Filter, or name a new branch" aria-label="Filter branches">';
    const list = menu.list;
    if (!list) return h + `<div class="brnote"><span class="spin">${ICONS.loading}</span>Loading branches…</div></div>`;
    if (list.error) return h + `<div class="hint error">${esc(list.error)}</div></div>`;
    const items = branchItems(list);
    const opt = (it, i, body) => `<div class="bropt${it.current ? ' current' : ''}${i === menu.sel ? ' sel' : ''}" data-i="${i}" role="option">${body}</div>`;
    let i = 0;
    h += '<div class="brhead">Local</div>';
    const locals = items.filter((it) => it.kind === 'local');
    h += locals.length ? locals.map((it) => opt(it, i++, `<span class="mark">${it.current ? '✓' : ''}</span>${esc(it.name)}`)).join('')
      : '<div class="brnote">No local branch matches</div>';
    if (list.query) {
      h += '<div class="brhead">On GitHub</div>';
      const remote = items.filter((it) => it.kind === 'remote');
      h += remote.length ? remote.map((it) => opt(it, i++, `<span class="mark"></span>${esc(it.name)}`)).join('') : '<div class="brnote">None at the last fetch</div>';
      if (list.more) h += `<div class="brnote">${esc(list.more)} more: type to narrow</div>`;
      const fetchRow = items.find((it) => it.kind === 'fetch');
      h += menu.fetching ? `<div class="brnote"><span class="spin">${ICONS.loading}</span>Fetching…</div>`
        : opt(fetchRow, i, '<span class="mark"></span>Fetch, then search again');
      i++;
      const create = items.find((it) => it.kind === 'create');
      if (create) h += opt(create, i++, `<span class="mark">${ICONS.add}</span>${esc(`Create '${create.name}' from ${list.current || menu.from || 'HEAD'}`)}`);
    }
    if (menu.busy) h += `<div class="brnote"><span class="spin">${ICONS.loading}</span>Switching…</div>`;
    if (menu.error) h += `<div class="hint error">${esc(menu.error).replace(/\n/g, '<br>')}</div>`;
    return h + '</div>';
  }

  /** The tree before its first rows: a spinning row, so a slow GitHub shows as loading, not as nothing. */
  const loadingHtml = () => `<div class="row" style="padding-left: 4px"><span class="tw"><span class="spin">${ICONS.loading}</span></span><span class="label desc">Loading repos…</span></div>`;

  /** The GitHub section's link to the Connections page: there only while the host says a connection is lost. */
  const connectionsHtml = (features = {}) => (features.connections === true
    ? '<div class="ws conn" data-act="connections" title="Open the Connections page" role="link" tabindex="0"><span class="lead"></span><span class="label">All connections…</span></div>' : '');

  const api = { esc, ICONS, WS, FOLDER_ROWS, loadingHtml, branchItems, firstSel, branchKey, branchMenuHtml, rowHtml, workspacesHtml, deleteBoxHtml, canDelete, folderMatches, folderHint, connectionsHtml, visible, stickyChain, move, canDrop, placeOf };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  // ---- in the webview ----
  const vscode = acquireVsCodeApi();
  const saved = vscode.getState() || {};
  const openState = saved.open || {};          // id -> true/false, set by the user; else the row's own default
  let roots = [], kids = new Map(), byId = new Map(), asked = new Set(), loading = new Set(), wsItems = [], naming = null, rootsIn = false, wsIn = false, focus = saved.focus || null;
  // the Delete… box open: the host's box, the name typed, the lists opened in full; `fresh`: just opened, so it takes
  // the focus. `cancelled`: the box closed here, whose late news from the host is not drawn again
  let del = null, cancelled = null;
  // the branch drop-down open under a repo row: { id, typed, list, sel, from, fetching, busy, error, fresh }
  let menu = null;
  const $ws = document.getElementById('ws'), $tree = document.getElementById('tree'), $conn = document.getElementById('conn'), $sticky = document.getElementById('sticky');
  let shownList = [], stickyKey = '', stickyRaf = 0;
  let features = {};   // from the host, before the rows: whether the PRs part is on (a repo's button is PRs and Commits, or Commits), whether a workspace's line has the shield

  const isOpen = (row) => (row.id in openState ? openState[row.id] : !!row.expanded);
  const openSet = () => {
    const s = new Set();
    for (const r of byId.values()) if (r.hasChildren && isOpen(r)) s.add(r.id);
    for (const w of wsItems) if (openState[WS + w.path] === true) s.add(WS + w.path);   // a workspace starts closed
    return s;
  };
  // an open row without its children asks once (until a reset)
  const ask = (id) => { if (!kids.has(id) && !asked.has(id)) { asked.add(id); loading.add(id); vscode.postMessage({ type: 'expand', id }); } };
  const save = () => vscode.setState({ open: openState, focus });

  // what has the focus in the Delete… box, to find it again after a redraw: the name typed (and its caret), a button,
  // "N more", or the box itself
  const inDelBox = (el) => {
    if (!el || !el.closest || !el.closest('.delbox')) return null;
    if (el.matches('input.delname')) return { sel: 'input.delname', range: [el.selectionStart, el.selectionEnd] };
    return { sel: el.dataset && el.dataset.del ? `[data-del="${el.dataset.del}"]${el.dataset.list ? `[data-list="${el.dataset.list}"]` : ''}` : null };
  };

  // the name box survives redraws: the panel is redrawn whenever rows arrive, so the caret is put back; so does the
  // Delete… box's focus, redrawn as each repo's answer comes
  function drawWs() {
    const input = $ws.querySelector('input.name');
    const had = input && document.activeElement === input ? [input.selectionStart, input.selectionEnd] : null;
    const delHad = inDelBox(document.activeElement);
    if (naming && !wsItems.some((w) => w.path === naming.path && !w.missing)) naming = null;   // its directory went
    const open = openSet();
    $ws.innerHTML = wsIn ? workspacesHtml(wsItems, naming, features, { open, kids, loading }, del) : '';   // not a lone Add Workspace… before the list comes
    for (const w of wsItems) {
      const id = WS + w.path;
      if (w.missing || !open.has(id)) continue;
      ask(id);
      if (kids.has(id)) for (const { row } of visible(kids.get(id), kids, open)) if (open.has(row.id)) ask(row.id);
    }
    const box = $ws.querySelector('input.name');
    if (box && (had || naming.focus)) { box.focus(); if (had) box.setSelectionRange(had[0], had[1]); naming.focus = false; }
    const $del = del && $ws.querySelector('.delbox');
    if ($del && (delHad || del.fresh)) {
      // where the focus was; a box just opened, or one whose name is asked now, puts it in the name
      const name = $del.querySelector('input.delname');
      let to = delHad && delHad.sel ? $del.querySelector(delHad.sel) : $del;
      if ((!to || to === $del) && name) to = name;
      (to || $del).focus({ preventScroll: true });
      if (name && to === name && delHad && delHad.range) name.setSelectionRange(delHad.range[0], delHad.range[1]);
      if (del.fresh) $del.scrollIntoView({ block: 'nearest' });
      del.fresh = false;
    }
  }
  function endNaming() { if (naming) { naming = null; drawWs(); } }

  function render() {
    drawWs();
    $conn.innerHTML = connectionsHtml(features);
    const open = openSet();
    const list = visible(roots, kids, open);
    if (!rootsIn) { $tree.innerHTML = loadingHtml(); return list; }
    // the drop-down's filter survives the redraw, with its caret, as the name box's does
    const input = $tree.querySelector('input.brfilter');
    const had = input && document.activeElement === input ? [input.selectionStart, input.selectionEnd] : null;
    $tree.innerHTML = list.map(({ row, depth }) => rowHtml(row, depth, { open: open.has(row.id), loading: loading.has(row.id), focused: row.id === focus }, features)
      + (menu && menu.id === row.id ? branchMenuHtml(menu, depth * 8 + 24) : '')).join('');
    const box = menu && $tree.querySelector('input.brfilter');
    if (box && (had || menu.fresh)) {
      box.focus({ preventScroll: true });
      if (had) box.setSelectionRange(had[0], had[1]);
      if (menu.fresh) box.closest('.brmenu').scrollIntoView({ block: 'nearest' });
      menu.fresh = false;
    }
    shownList = list; stickyKey = null; drawSticky();
    for (const { row } of list) if (open.has(row.id)) ask(row.id);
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
    if (m.type === 'features') { features = { prs: m.prs !== false, agents: m.agents === true, connections: m.connections === true }; render(); }
    else if (m.type === 'workspaces') { wsItems = m.items || []; wsIn = true; render(); }
    else if (m.type === 'ownerChoices') {
      if (naming && naming.step === 'owner') { naming.owners = m.items || []; naming.sel = 0; drawWs(); }
    }
    else if (m.type === 'folderChoices') {   // the folders already in the directory being named in
      if (naming && naming.path === m.path) { naming.folders = m.items || []; drawWs(); }
    }
    else if (m.type === 'nameCheck') {   // only the answer for what is in the box now
      if (naming && naming.path === m.path && naming.name === m.name) { naming.message = m.name ? m.message : null; naming.error = !!m.error; drawWs(); }
    }
    else if (m.type === 'deleteBox') {   // the Delete… box: opened, filled in as git answers, or closed
      const b = m.box || null;
      if (!b) del = null;
      else if (b.token === cancelled) return;   // closed here already; the host's close is on its way
      else if (del && del.box.token === b.token) del.box = b;
      else { del = { box: b, typed: '', more: {}, fresh: true }; naming = null; }   // one box at a time: New Folder's goes
      drawWs();
    }
    else if (m.type === 'branchList') {   // only the answer for what is typed now
      if (menu && menu.id === m.id && m.query === menu.typed) { const first = !menu.list; menu.list = m; if (first || menu.sel >= branchItems(m).length || menu.retyped) menu.sel = firstSel(m); menu.retyped = false; render(); }
    }
    else if (m.type === 'branchFetched') {
      if (menu && menu.id === m.id) { menu.fetching = false; menu.error = m.error || null; render(); }
    }
    else if (m.type === 'branchError') {   // git refused: said in the drop-down, which stays open
      if (menu && menu.id === m.id) { menu.busy = false; menu.error = m.error; render(); }
    }
    else if (m.type === 'branchDone') {   // switched: the row's new label comes with its rows
      if (menu && menu.id === m.id) { menu = null; render(); $tree.focus({ preventScroll: true }); }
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

  // the branch drop-down: opened by a repo row's branch label (again: closed), asked for what is typed as it is typed
  function openMenu(id) {
    if (menu && menu.id === id) { closeMenu(); return; }
    const r = byId.get(id);
    menu = { id, typed: '', list: null, sel: 0, from: r && r.branch, fetching: false, busy: false, error: null, fresh: true };
    render();
    vscode.postMessage({ type: 'branches', id, query: '' });
  }
  function closeMenu() { if (menu) { menu = null; render(); } }
  function pickBranch(it) {
    if (!menu || !it || menu.busy) return;
    if (it.kind === 'fetch') {
      if (menu.fetching) return;
      menu.fetching = true; menu.error = null; render();
      vscode.postMessage({ type: 'branchFetch', id: menu.id, query: menu.typed });
      return;
    }
    if (it.kind === 'local' && it.current) { closeMenu(); return; }   // there already
    menu.busy = true; menu.error = null; render();
    vscode.postMessage({ type: 'branchSwitch', id: menu.id, kind: it.kind, name: it.name });
  }

  $tree.addEventListener('click', (e) => {
    const inMenu = e.target.closest('.brmenu');
    if (inMenu) {
      const o = e.target.closest('.bropt');
      if (o && menu && menu.list && menu.list.query === menu.typed) pickBranch(branchItems(menu.list)[Number(o.dataset.i)]);
      return;
    }
    const rowEl = e.target.closest('.row');
    if (!rowEl) return;
    const id = rowEl.dataset.id;
    focus = id; save();
    const act = e.target.closest('[data-act]');
    if (act && act.dataset.act === 'branch') { e.stopPropagation(); openMenu(id); return; }
    if (act) { e.stopPropagation(); vscode.postMessage({ type: 'act', act: act.dataset.act, id }); return; }
    activate(id);
    $tree.focus();
  });
  $tree.addEventListener('input', (e) => {
    if (!menu || !e.target.matches('input.brfilter')) return;
    menu.typed = e.target.value; menu.error = null; menu.retyped = true;
    vscode.postMessage({ type: 'branches', id: menu.id, query: menu.typed });
  });
  // an option clicked keeps the focus in the filter; a click anywhere else closes the drop-down
  $tree.addEventListener('mousedown', (e) => { if (e.target.closest('.bropt')) e.preventDefault(); });
  document.addEventListener('mousedown', (e) => {
    if (menu && !e.target.closest('.brmenu') && !e.target.closest('[data-act="branch"]')) closeMenu();
  });
  $tree.addEventListener('keydown', (e) => {
    if (e.target.closest && e.target.closest('.brmenu')) {   // the drop-down's keys, not the tree's
      const r = branchKey(e.key, menu);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === 'Escape') e.preventDefault();
      e.stopPropagation();
      if (r.close) { closeMenu(); $tree.focus({ preventScroll: true }); }
      else if (r.sel != null) { menu.sel = r.sel; render(); }
      else if (r.pick) pickBranch(r.pick);
      return;
    }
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

  $conn.addEventListener('click', () => vscode.postMessage({ type: 'connections' }));
  $conn.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); vscode.postMessage({ type: 'connections' }); } });

  // the Delete… box's buttons: Delete, for the box open, once it is on; Cancel or Close (Escape too), which a delete under
  // way doesn't stop; "N more", which opens the rest of its list
  function goDelete() {
    if (del && canDelete(del.box, del.typed)) vscode.postMessage({ type: 'deleteGo', token: del.box.token, name: del.typed });
  }
  function cancelDelete() {
    if (!del || del.box.state === 'deleting') return;
    cancelled = del.box.token;
    vscode.postMessage({ type: 'deleteCancel', token: del.box.token });
    del = null;
    drawWs();
  }

  $ws.addEventListener('click', (e) => {
    if (e.target.closest('.delbox')) {
      const b = e.target.closest('[data-del]');
      if (!b || !del) return;
      if (b.dataset.del === 'go') goDelete();
      else if (b.dataset.del === 'cancel') cancelDelete();
      else if (b.dataset.del === 'more') { del.more = { ...del.more, [b.dataset.list]: true }; drawWs(); }
      return;
    }
    // a row of a workspace's tree: its bin, or open it as a GitHub row
    const child = e.target.closest('.row[data-id]');
    if (child) {
      const act = e.target.closest('[data-act]');
      if (act) { e.stopPropagation(); vscode.postMessage({ type: 'act', act: act.dataset.act, id: child.dataset.id }); return; }
      activate(child.dataset.id);
      return;
    }
    const folder = e.target.closest('.ws.pick.folder');
    if (folder) { pickFolder(shownFolders()[Number(folder.dataset.f)]); return; }
    const pick = e.target.closest('.ws.pick');
    if (pick) { choose(Number(pick.dataset.i)); return; }
    const act = e.target.closest('[data-act]');
    if (!act) {   // a workspace's row itself opens or closes its tree
      const w = e.target.closest('.ws[data-path]:not(.missing)');
      if (w) { const id = WS + w.dataset.path; openState[id] = openState[id] !== true; save(); render(); }
      return;
    }
    if (act.dataset.act === 'add') { vscode.postMessage({ type: 'ws', act: 'add' }); return; }
    const row = e.target.closest('.ws');
    if (act.dataset.act === 'newFolder') {
      cancelDelete();   // one box at a time
      naming = { path: row.dataset.path, name: '', message: null, error: false, focus: true, folders: null, fsel: -1 };
      drawWs();
      vscode.postMessage({ type: 'listFolders', path: naming.path });
      return;
    }
    vscode.postMessage({ type: 'ws', act: act.dataset.act, path: row.dataset.path });
  });

  $ws.addEventListener('input', (e) => {
    if (del && e.target.matches('input.delname')) { del.typed = e.target.value; drawWs(); return; }   // Delete comes on when it matches
    if (!naming || naming.step === 'owner' || !e.target.matches('input.name')) return;
    naming.name = e.target.value;
    naming.fsel = -1;   // typing goes back to the name; the list narrows to it
    if (!naming.name) { naming.message = null; naming.error = false; drawWs(); return; }
    drawWs();
    vscode.postMessage({ type: 'checkName', path: naming.path, name: naming.name });
  });
  const shownFolders = () => (naming && naming.folders ? folderMatches(naming.folders, naming.name).shown : []);
  $ws.addEventListener('keydown', (e) => {
    if (del && e.target.closest && e.target.closest('.delbox')) {
      if (e.key === 'Escape') { e.preventDefault(); cancelDelete(); }
      else if (e.key === 'Enter' && e.target.matches('input.delname')) { e.preventDefault(); goDelete(); }
      else if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-del="more"]')) { e.preventDefault(); e.target.click(); }
      return;
    }
    if (!naming || !e.target.matches('input.name')) return;
    if (e.key === 'Escape') { e.preventDefault(); endNaming(); return; }
    if (naming.step === 'owner') {
      const n = (naming.owners || []).length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (n) { naming.sel = (naming.sel + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; drawWs(); } return; }
      if (e.key === 'Enter') { e.preventDefault(); choose(naming.sel); }
      return;
    }
    // Down and Up move through the folders listed, Up from the first back to the name
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = shownFolders().length;
      if (n) { naming.fsel = e.key === 'ArrowDown' ? Math.min(naming.fsel + 1, n - 1) : Math.max(naming.fsel - 1, -1); drawWs(); }
      return;
    }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const picked = naming.fsel >= 0 ? shownFolders()[naming.fsel] : naming.folders && folderMatches(naming.folders, naming.name).exact;
    if (picked) { pickFolder(picked); return; }
    if (!naming.name.trim() || naming.error) return;   // the message says why
    toOwners();
  });
  function toOwners() {
    Object.assign(naming, { step: 'owner', owners: null, sel: 0, message: null });
    drawWs();
    vscode.postMessage({ type: 'listOwners' });
  }
  // a folder already there: a plain one is put under an owner, as a new one is; a clone goes into Recent if it isn't
  // there; one under an owner already has nothing left to do
  function pickFolder(f) {
    if (!f || !naming) return;
    if (f.kind === 'plain') { naming.name = f.name; naming.fsel = -1; toOwners(); return; }
    const { path } = naming;
    naming = null; drawWs();
    if (f.kind === 'clone') vscode.postMessage({ type: 'ws', act: 'pin', path, name: f.name });
  }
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
