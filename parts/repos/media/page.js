// The Gannet sidebar page: the workspace directories on top, then the owners and everything under them as rows.
// The extension sends rows a parent at a time; the page remembers what is open and asks for what it lacks.
// Under Node (tests) it only exports its pure parts.
(function () {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  // the Delete… box, which a workspace's tab draws too (deletebox.js, loaded before this page)
  const DB = typeof module !== 'undefined' && module.exports ? require('./deletebox.js') : window.GannetDeleteBox;
  const { NAME_ROWS, canDelete, deleteBoxHtml } = DB;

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
    // new-folder, folder, shield and gear: from @vscode/codicons (© Microsoft, CC BY 4.0), as VS Code 1.148 draws them:
    // the glyphs of its codicon.ttf, scaled to 16 and rounded to 0.01 (the older codicons were here until 2026-11-29).
    // VS Code draws them at 16 px, bigger than the panel's other icons, so here they are drawn at about 14 px, each
    // centred on its own middle: New Folder's plus reaches the glyph's bottom right corner, so centred it is level with
    // the gear beside it (Sean, 2026-11-29: "the icons look big on the workspace lines"). The gear opens a workspace's
    // tab, the shield a copy's repo's tab on Permissions (note 710)
    'new-folder': glyph('M2.03 4.48V5.97H5.6Q5.81 5.97 5.92 5.87L7.31 4.48L5.92 3.15Q5.81 2.99 5.6 2.99H3.52Q2.88 2.99 2.45 3.44Q2.03 3.89 2.03 4.48ZM1.01 4.48Q1.01 3.47 1.73 2.75Q2.45 2.03 3.52 2.03H5.6Q6.19 1.97 6.67 2.45L8.21 4H12.48Q13.55 4 14.27 4.72Q14.99 5.44 14.99 6.51V7.25Q14.56 6.88 13.97 6.61V6.51Q14.03 5.87 13.57 5.44Q13.12 5.01 12.48 5.01H8.21L6.67 6.56Q6.19 6.99 5.6 6.99H2.03V11.52Q2.03 12.11 2.45 12.56Q2.88 13.01 3.52 13.01H6.19Q6.35 13.49 6.61 13.97H3.52Q2.45 13.97 1.73 13.25Q1.01 12.53 1.01 11.52ZM16 11.52Q16 12.75 15.39 13.76Q14.77 14.77 13.76 15.39Q12.75 16 11.52 16Q10.29 16 9.25 15.39Q8.21 14.77 7.6 13.76Q6.99 12.75 6.99 11.52Q6.99 10.29 7.6 9.25Q8.21 8.21 9.25 7.6Q10.29 6.99 11.52 6.99Q12.75 6.99 13.76 7.6Q14.77 8.21 15.39 9.25Q16 10.29 16 11.52ZM12 9.01Q12 8.8 11.87 8.64Q11.73 8.48 11.52 8.48Q11.31 8.48 11.15 8.64Q10.99 8.8 10.99 9.01V10.99H9.01Q8.8 10.99 8.64 11.15Q8.48 11.31 8.48 11.52Q8.48 11.73 8.64 11.87Q8.8 12 9.01 12H10.99V13.97Q10.99 14.19 11.15 14.35Q11.31 14.51 11.52 14.51Q11.73 14.51 11.87 14.35Q12 14.19 12 14.03V12H14.03Q14.19 12 14.35 11.87Q14.51 11.73 14.51 11.52Q14.51 11.31 14.35 11.15Q14.19 10.99 13.97 10.99H12Z', 8.5, 9),
    folder: glyph('M2.03 4.48V5.97H5.6Q5.81 5.97 5.92 5.87L7.31 4.48L5.92 3.15Q5.81 2.99 5.6 2.99H3.52Q2.88 2.99 2.45 3.44Q2.03 3.89 2.03 4.48ZM1.01 4.48Q1.01 3.47 1.73 2.75Q2.45 2.03 3.52 2.03H5.6Q6.19 1.97 6.67 2.45L8.21 4H12.48Q13.55 4 14.27 4.72Q14.99 5.44 14.99 6.51V11.52Q14.99 12.53 14.27 13.25Q13.55 13.97 12.48 13.97H3.52Q2.45 13.97 1.73 13.25Q1.01 12.53 1.01 11.52ZM2.03 6.99V11.52Q2.03 12.11 2.45 12.56Q2.88 13.01 3.52 13.01H12.48Q13.12 13.01 13.57 12.56Q14.03 12.11 14.03 11.52V6.51Q14.03 5.87 13.57 5.44Q13.12 5.01 12.48 5.01H8.21L6.67 6.56Q6.19 6.99 5.6 6.99Z'),
    shield: glyph('M9.23 7.25Q9.23 7.63 9.04 7.95Q8.85 8.27 8.48 8.37V9.49Q8.48 9.71 8.35 9.87Q8.21 10.03 8 10.03Q7.79 10.03 7.65 9.87Q7.52 9.71 7.52 9.49V8.37Q7.15 8.27 6.96 7.95Q6.77 7.63 6.77 7.25Q6.77 6.72 7.12 6.35Q7.47 5.97 8 5.97Q8.53 5.97 8.88 6.35Q9.23 6.72 9.23 7.25ZM7.15 2.03Q6.4 2.56 5.41 2.93Q4.43 3.31 3.36 3.41L2.51 3.52Q2.29 3.52 2.16 3.65Q2.03 3.79 1.97 4V6.77Q2.03 8.75 2.99 10.48Q3.95 12.21 5.71 13.23L7.73 14.45Q8 14.56 8.27 14.45L10.29 13.23Q12.05 12.21 13.04 10.48Q14.03 8.75 14.03 6.77V4Q14.03 3.79 13.87 3.65Q13.71 3.52 13.49 3.52L12.64 3.41Q11.57 3.31 10.59 2.93Q9.6 2.56 8.85 2.03L8.37 1.65Q8.21 1.49 8 1.49Q7.79 1.49 7.63 1.65ZM2.99 6.77V4.48L3.52 4.43Q4.69 4.27 5.79 3.84Q6.88 3.41 7.68 2.88L8 2.67L8.32 2.88Q9.12 3.41 10.21 3.84Q11.31 4.27 12.53 4.43L13.01 4.48V6.77Q13.01 8.48 12.16 9.97Q11.31 11.47 9.81 12.37L8 13.44L6.19 12.37Q4.69 11.47 3.84 9.97Q2.99 8.48 2.99 6.77Z'),
    gear: glyph('M8 5.97Q7.15 5.97 6.56 6.56Q5.97 7.15 5.97 8Q5.97 8.85 6.56 9.41Q7.15 9.97 8 9.97Q8.85 9.97 9.41 9.41Q9.97 8.85 9.97 8Q9.97 7.15 9.41 6.56Q8.85 5.97 8 5.97ZM8 9.01Q7.57 9.01 7.28 8.72Q6.99 8.43 6.99 8Q6.99 7.57 7.28 7.28Q7.57 6.99 8 6.99Q8.43 6.99 8.72 7.28Q9.01 7.57 9.01 8Q9.01 8.43 8.72 8.72Q8.43 9.01 8 9.01ZM14.56 9.71 13.28 8.64 13.17 8.53Q12.96 8.27 12.99 7.92Q13.01 7.57 13.28 7.36L14.56 6.29Q14.77 6.13 14.67 5.87Q14.24 4.43 13.23 3.31Q13.12 3.15 12.91 3.15L12.75 3.2L11.04 3.79H10.93Q10.61 3.79 10.37 3.6Q10.13 3.41 10.08 3.15L9.81 1.49Q9.76 1.23 9.49 1.17Q8.75 1.01 8 1.01Q7.25 1.01 6.51 1.17Q6.24 1.23 6.19 1.49L5.87 3.25Q5.76 3.52 5.55 3.65Q5.33 3.79 5.12 3.79Q4.96 3.79 4.8 3.79L3.25 3.2L3.09 3.15Q2.88 3.15 2.77 3.31Q1.76 4.43 1.33 5.87Q1.23 6.13 1.44 6.29L2.83 7.47Q3.04 7.73 3.01 8.08Q2.99 8.43 2.72 8.64L1.44 9.71Q1.23 9.92 1.33 10.13Q1.76 11.57 2.77 12.69Q2.88 12.85 3.09 12.85L3.25 12.8L4.96 12.21H5.12Q5.39 12.21 5.63 12.4Q5.87 12.59 5.92 12.85L6.19 14.51Q6.24 14.77 6.51 14.83Q7.25 14.99 8 14.99Q8.75 14.99 9.49 14.83Q9.76 14.77 9.81 14.51L10.13 12.75Q10.24 12.48 10.45 12.35Q10.67 12.21 10.93 12.21Q11.04 12.21 11.2 12.21L12.75 12.8L12.91 12.85Q13.12 12.85 13.23 12.69Q14.24 11.57 14.67 10.13Q14.77 9.92 14.56 9.71ZM12.75 11.73 11.52 11.31Q11.2 11.2 10.93 11.2Q10.35 11.2 9.87 11.52Q9.39 11.84 9.17 12.37L9.12 12.69L8.91 13.92Q8.43 13.97 8 13.97Q7.57 13.97 7.09 13.92L6.88 12.69Q6.77 12.05 6.27 11.63Q5.76 11.2 5.12 11.2H4.75L4.48 11.31L3.25 11.73Q2.72 11.04 2.4 10.24L3.36 9.39Q3.95 8.91 4 8.16Q4.05 7.41 3.57 6.83L3.36 6.61L2.4 5.76Q2.72 4.96 3.25 4.27L4.48 4.69Q4.8 4.8 5.12 4.8Q5.65 4.8 6.13 4.48Q6.61 4.16 6.83 3.63L6.88 3.31L7.09 2.08Q7.57 1.97 8 1.97Q8.43 1.97 8.91 2.08L9.12 3.31Q9.23 3.95 9.73 4.37Q10.24 4.8 10.88 4.8H11.25L11.52 4.69L12.75 4.27Q13.28 4.96 13.6 5.76L12.64 6.61Q12.05 7.09 12 7.84Q11.95 8.59 12.43 9.17L12.64 9.39L13.6 10.19Q13.28 11.04 12.75 11.73Z'),
    'eye-closed': svg('<path d="M3.5 6.5c1.2 1.4 2.7 2.1 4.5 2.1s3.3-.7 4.5-2.1"/><path d="M5 8.1l-.8 1.1M7 8.6l-.3 1.3M9 8.6l.3 1.3M11 8.1l.8 1.1"/>'),
    loading: DB.LOADING,   // svg('<path d="M8 2a6 6 0 106 6"/>'), the Delete… box's spinner too
    pin: svg('<path d="M6 2.5h4M7 2.5v4L4.5 9h7L9 6.5v-4M8 9v4.5"/>'),
    unpin: svg('<path d="M6 2.5h4M7 2.5v4L4.5 9h7L9 6.5v-4M8 9v4.5M2.5 2.5l11 11"/>'),
    // GitHub has newer commits: a click gets them
    down: svg('<path d="M8 3v9.5M4.5 9L8 12.5 11.5 9"/>'),
    // a repo's tab: a small window, a box with a bar under its top edge
    panel: svg('<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M2 5.5h12"/>'),
    // Delete…: a bin, as Explorer's
    trash: svg('<path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4M6.8 6.5v5M9.2 6.5v5"/>'),
    // a folder with changes inside: the codicon circle-filled, a disc of radius 4
    dot: '<svg viewBox="0 0 16 16" width="16" height="16"><circle cx="8" cy="8" r="4" fill="currentColor"/></svg>',
  };
  // All repos: two of the codicon cats, one behind and above the other
  ICONS.repos = `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">${CAT('9.5 1')}${CAT('0 9.5')}</svg>`;

  const iconHtml = (icon) => {
    if (!icon || !ICONS[icon.id]) return '';
    const tint = icon.color === 'charts.green' ? ' green' : icon.color === 'descriptionForeground' ? ' dim' : '';
    return `<span class="ic${tint}">${ICONS[icon.id]}</span>`;
  };

  const BINS = { 'ws-dir': 'Delete Recursively…', 'disk-dir': 'Delete Recursively…', newfolder: 'Delete Recursively…', 'ws-file': 'Delete…', 'disk-file': 'Delete…',
    'checkout-local': 'Delete Local Copy…', 'checkout-local-foreign': 'Delete Local Copy…' };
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

  const PINS = {
    all: `<button class="act" data-act="addRecent" title="Add to Recent">${ICONS.pin}</button>`,
    recent: `<button class="act" data-act="removeRecent" title="Remove from Recent">${ICONS.unpin}</button>`,
  };
  /** The repo row a copy row sits under: its id up to the copy's key, or null. */
  const repoRowOf = (id) => { const m = /^(o:[^/]+(?:\/all)?\/r:[^/]+\/[^/#]+(?:#\d+)?)\/c:/.exec(String(id)); return m ? m[1] : null; };
  /** Where a row's pin moves it from (2026-12-05), 'all' or 'recent': a repo row's own place, when it shows one copy or
   *  none; else each copy's, by where its repo row sits; null for a row with no pin. */
  function pinPlaceOf(row) {
    const cv = row.contextValue || '';
    if (/^repo-/.test(cv)) return cv === 'repo-multi' ? null : placeOf(row.id);
    const repo = /^checkout-local/.test(cv) && repoRowOf(row.id);
    return repo ? placeOf(repo) : null;
  }
  const pinOf = (row) => PINS[pinPlaceOf(row)] || '';

  const COPY_ROW = /^checkout-local/;
  /**
   * How far behind GitHub a row says its copy is (note 510, "The arrow that pulls"): of `behind`, folder -> what the host
   * says of that copy, the one for the copy whose own row it is, or for the one copy of a repo's row, on the branch that
   * row says. null: the row has no ↓.
   */
  function behindOf(row, behind) {
    const b = row.git && behind.get(row.git.root);
    return b && (COPY_ROW.test(row.contextValue || '') || b.branch === row.branch) ? b : null;
  }
  /** The ↓ on a row, a spinner while it pulls. A copy's own row says no branch, so the hover does. */
  function pullButton(row, { branch, text, pulling }) {
    const title = pulling ? 'Pulling…' : `${row.branch ? '' : `${branch}: `}${text}. Click to pull.`;
    return `<button class="behind" data-act="pullBranch" title="${esc(title)}">${pulling ? `<span class="spin">${ICONS.loading}</span>` : ICONS.down}</button>`;
  }
  /** Why the ↓ of `row` could not pull, or null: said under the row that was clicked alone. */
  const whyOf = (row, b) => (b && b.at === row.id ? b.why : null);
  /** The box that says so, under the row: the host's words, and the commits or files in the way. */
  function pullBoxHtml(row, b, indent) {
    const why = whyOf(row, b);
    if (!why) return '';
    const { text, items, more, last } = why;
    return `<div class="hint error pullbox" data-at="${esc(row.id)}" style="margin-left: ${indent}px"><button class="act" data-act="closePull" title="Close">${ICONS.close}</button><div>${esc(text)}</div>`
      + [...items, ...(more ? [`and ${more} more`] : [])].map((item) => `<div class="item">${esc(item)}</div>`).join('') + (last ? `<div>${esc(last)}</div>` : '') + '</div>';
  }

  /**
   * features: what the host says the page may draw beyond the rows; `prs`, whether the PRs part is on, `agents`, whether
   * the Agents part is: the repo line's button is titled for the pages it opens, from PRs, Commits and Permissions
   * (note 710 #repotab).
   */
  /** `base`: the indent before depth 0's arrow; a workspace's rows start under the workspace's own arrow. `behind`: how far
   *  behind GitHub the row says its copy is (behindOf). */
  function rowHtml(row, depth, { open = false, loading = false, focused = false, selected = false, many = false, base = 4, renaming = null, deco = null, behind = null } = {}, features = {}) {
    // a checkout's file or folder as Explorer colours it: its name in the git colour (`colors`), the letter or dot at the
    // row's end (`badges`; the badge keeps its colour with `colors` off)
    const git = features.git && deco && !renaming ? features.git : null;
    const gitClass = git && git.colors ? ` git-${esc(deco.colour)}` : '';
    const gitBadge = git && git.badges && (deco.letter || deco.dot)
      ? `<span class="gbadge git-${esc(deco.colour)}${deco.dot ? ' dot' : ''}" title="${esc(deco.tip)}">${deco.dot ? ICONS.dot : esc(deco.letter)}</span>` : '';
    // a repo row's button opens its tab (note 710 #repotab); its title names the pages it opens: PRs, Commits, and
    // Permissions on a row with a copy. It is the only one there (Sean, 2026-12-22: "those 3 icons they hide the branch
    // selection combo"): the copy's pin and Check Out Another Copy are in the tab, and in the row's menu. A repo with no
    // copy has its pin and Check Out too: it has no branch to hide
    const here = /^repo-(local|multi)/.test(row.contextValue || '');
    const pages = [features.prs === false ? '' : 'PRs', 'Commits', features.agents === true && here ? 'Permissions' : ''].filter(Boolean);
    const panelButton = `<button class="act" data-act="panel" title="${pages.length > 1 ? pages.slice(0, -1).join(', ') + ' and ' + pages.at(-1) : pages[0]}">${ICONS.panel}</button>`;
    const repoActs = here ? panelButton : `${pinOf(row)}${panelButton}<button class="act" data-act="checkout" title="Check Out">${ICONS.cloud}</button>`;
    // the ↓: right after a repo's branch; on a copy's own row at its end, after the buttons a hover shows, so that it stays
    // where it is when they come: the path takes the row's free room
    const pull = behind ? pullButton(row, behind) : '';
    // beside a branch, a long name is cut short before the branch, down to about its first eight letters (src/page.js)
    const long = row.branch && String(row.label).length > 9 ? ` long${pull && ' pulls'}` : pull && !row.branch ? ' fill' : '';
    // a copy row's shield (note 710 #repotab): its repo's tab on Permissions, while the Agents part is on; a repo row
    // has none
    const shield = features.agents === true && /^checkout-local(-foreign)?$/.test(row.contextValue || '') ? `<button class="act" data-act="permissions" title="Permissions">${ICONS.shield}</button>` : '';
    const copyPin = /^checkout-local/.test(row.contextValue || '') ? pinOf(row) + shield : '';   // a copy row's pin and shield, beside its bin
    // the right-click menu (a long press, where the browser makes it one) has the row's pin too (note 510)
    const pin = { all: 'add', recent: 'remove' }[pinPlaceOf(row)];
    // and Add to Window, or for one more folder of the window Remove from Window (note 151)
    const ctx = esc(JSON.stringify({ webviewSection: 'row', viewItem: row.contextValue || '', nodeId: row.id, ...(many ? { gannetMany: true } : {}), ...(pin ? { gannetPin: pin } : {}),
      ...(row.windowPlace ? { gannetWindow: row.windowPlace } : {}), preventDefaultContextMenuItems: true }));
    const twistie = loading ? `<span class="spin">${ICONS.loading}</span>`
      : row.hasChildren ? `<span class="chev${open ? ' open' : ''}">${ICONS.chevron}</span>`
        : iconHtml(row.icon).replace('class="ic', 'class="lic');
    return `<div class="row${gitClass}${focused ? ' focused' : ''}${selected ? ' selected' : ''}" role="treeitem" data-id="${esc(row.id)}"${selected ? ' aria-selected="true"' : ''}`
      + `${row.hasChildren ? ` aria-expanded="${open}"` : ''} data-vscode-context='${ctx}' title="${esc(row.tooltip || '')}"`
      + (!renaming && (row.contextValue === 'newfolder' || placeOf(row.id)) ? ' draggable="true"' : '')
      + (OWNER.test(row.contextValue || '') || row.contextValue === 'group-all' ? ' data-drop="1"' : '')
      + ` style="padding-left: ${depth * 8 + base}px">`
      + `<span class="tw">${twistie}</span>${row.hasChildren ? iconHtml(row.icon) : ''}`
      + (renaming ? `<input class="rename" type="text" spellcheck="false" value="${esc(renaming.typed)}"${renaming.busy ? ' readonly' : ''} aria-label="New name for ${esc(row.label)}">`
        : `<span class="label${long}">${esc(row.label)}</span>${row.description ? `<span class="desc">${esc(row.description)}</span>` : ''}`)
      // a repo checked out once: its branch, a label that opens the branch drop-down under the row; its ▾ is never cut off
      + (!renaming && row.branch ? `<span class="branch" data-act="branch" role="button" title="Switch branch"><span class="brname">${esc(row.branch)}</span><span class="brarrow"> ▾</span></span>${pull}` : '')
      + (!renaming && /^repo-/.test(row.contextValue || '') ? `<span class="acts">${repoActs}</span>` : '')
      // the pin matches a repo's (icon = the action, not the state): a shown owner's slashed pin hides it, a hidden
      // owner or account's plain pin brings it back (Sean, 2026-12-10: "use pin/unpin icons for everything")
      + (!renaming && /^hidden-/.test(row.contextValue || '') ? `<span class="acts"><button class="act" data-act="show" title="${row.contextValue === 'hidden-owner' ? 'Show Owner' : 'Show Account'}">${ICONS.pin}</button></span>` : '')
      + (!renaming && row.contextValue === 'owner' ? `<span class="acts"><button class="act" data-act="hideOwner" title="Hide Owner">${ICONS.unpin}</button></span>` : '')
      // a local folder or file, a local copy, a new folder: its bin, Delete… (Sean, 2026-12-01; "the tooltip for trash icon,
      // say Delete recursively…", 2026-12-02); it acts on the selection when the row is in it (note 510). A copy's pin goes
      // before its bin, in one group: two groups would share the row's free space, the first left partway (2026-12-05)
      + (!renaming && (BINS[row.contextValue] || copyPin) ? `<span class="acts">${copyPin}${BINS[row.contextValue] ? `<button class="act" data-act="delete" title="${BINS[row.contextValue]}">${ICONS.trash}</button>` : ''}</span>` : '')
      + (row.branch ? '' : pull)
      + gitBadge
      + '</div>';
  }

  const DOT_TIP = 'Contains emphasized items';
  const own = (obj, key) => !!obj && Object.hasOwn(obj, key);
  /**
   * What a row of a checkout shows, as Explorer's git decorations: `map`, the checkout's ColourMap; `at`, the row's
   * `git` ({ root, rel, outer? }); `outerMap`, the map of the checkout `at.outer` is in. `{ colour, letter, tip, dot }`,
   * or null for a row with none. Keys are looked up as the maps' own, so a file named `constructor` is not one.
   */
  function decoOf(map, at, isDir, outerMap) {
    if (at.outer && own(outerMap && outerMap.submodules, at.outer.rel)) return submoduleDeco(outerMap.submodules[at.outer.rel]);
    if (map && at.rel !== '' && own(map.submodules, at.rel)) return submoduleDeco(map.submodules[at.rel]);
    if (!map) return null;
    if (own(map.files, at.rel)) { const f = map.files[at.rel]; return { colour: f.colour, letter: f.letter, tip: f.tip, dot: false }; }
    if (isDir && own(map.folders, at.rel)) return { colour: map.folders[at.rel], letter: '', tip: DOT_TIP, dot: true };
    for (let rel = at.rel; rel !== ''; rel = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '') {
      if (!own(map.under, rel)) continue;
      if (map.under[rel].colour === 'ignored') return { colour: 'ignored', letter: '', tip: '', dot: false };
      return isDir ? { colour: 'untracked', letter: '', tip: DOT_TIP, dot: true } : { colour: 'untracked', letter: 'U', tip: 'Untracked', dot: false };
    }
    return null;
  }
  const submoduleDeco = (changed) => (changed ? { colour: 'submodule', letter: '', tip: DOT_TIP, dot: true } : { colour: 'submodule', letter: 'S', tip: 'Submodule', dot: false });

  /**
   * The ids of the rows open and shown, sorted: those of the GitHub tree, and those of each of the workspaces `wsIds`
   * that is open. Null while an open row shown has no rows yet (being listed, as after a reset until each is in again),
   * so the host keeps the open rows it was told of, and their checkouts' watch (note 510).
   */
  function openIdsOf(roots, kids, open, wsIds) {
    const openShown = (rows) => visible(rows, kids, open).filter(({ row }) => open.has(row.id)).map(({ row }) => row);
    const listing = (rows) => rows.some((row) => row.hasChildren && !kids.has(row.id));
    const top = openShown(roots);
    if (listing(top)) return null;
    const ids = top.map((row) => row.id);
    for (const id of wsIds) {
      if (!open.has(id)) continue;
      if (!kids.has(id)) return null;
      const rows = openShown(kids.get(id));
      if (listing(rows)) return null;
      ids.push(id, ...rows.map((row) => row.id));
    }
    return ids.sort();
  }

  /**
   * A workspace's line missing in `now`, or listed in `before` and no longer, leaves each of `sets` (the rows asked
   * for, and those loading): asked for its rows, it was refused, so once its folder is back, opening it asks again, and
   * the open rows are reported once they are in, not held back for ever (note 510).
   */
  function dropGone(sets, before, now) {
    const live = new Set(now.filter((w) => !w.missing).map((w) => WS + w.path));
    for (const w of [...before, ...now]) if (!live.has(WS + w.path)) for (const s of sets) s.delete(WS + w.path);
  }

  /**
   * One draw for many asks (note 510): `ask()` puts `draw` off to the next frame, once however often it is asked
   * meanwhile, and `drawn()`, said by a draw that runs first, drops it. `frame(fn)` asks for the next frame (null: the
   * page has none); `later(fn, ms)` draws too when no frame comes in `ms`, as in a hidden webview, so what was asked
   * for is still drawn. Whichever comes first draws, and the other is let go.
   */
  function frameDraw(draw, { frame = null, cancelFrame, later, cancelLater, ms = 100 }) {
    let f = null, t = null;
    const drawn = () => {
      if (f !== null) { cancelFrame(f); f = null; }
      if (t !== null) { cancelLater(t); t = null; }
    };
    const run = () => { drawn(); draw(); };
    return {
      ask() {
        if (f !== null || t !== null) return;
        if (frame) f = frame(run);
        t = later(run, ms);
      },
      drawn,
    };
  }

  /** The line under the rename box: `error` or not, `indent` px in. */
  function renameLineHtml(text, error, indent) {
    return `<div class="hint ${error ? 'error' : 'info'} rnline" style="margin-left: ${indent}px">${esc(text)}</div>`;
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
   * `selected` (a Set of row ids) and `many` (more than one is selected) draw the selection's rows.
   * `tree.renaming`: the rename box open, { id, typed, text, error }; `del`: the Delete… box open, { box, typed, more, at }, drawn right under the line `at` (else box.at) names, when that is shown.
   */
  function workspacesHtml(items, naming = null, features = {}, tree = null, del = null) {
    // under a line whose icon is `indent` px in
    const delBox = (id, indent) => (del && del.box && (del.at || del.box.at) === id ? deleteBoxHtml(del.box, { typed: del.typed, more: del.more, indent }) : '');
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
      if (!t.kids.has(id)) return `<div class="row" style="padding-left: 28px"><span class="tw"><span class="spin">${ICONS.loading}</span></span><span class="label desc">Loading…</span></div>`;
      if (!t.kids.get(id).length) return '<div class="row" style="padding-left: 28px"><span class="tw"></span><span class="label desc">Empty</span></div>';
      // a row's icon is right after its arrow column (16 px); a box under it starts 2 px in, as a workspace's does
      return visible(t.kids.get(id), t.kids, t.open).map(({ row, depth }) => rowHtml(row, depth + 1, { deco: t.deco ? t.deco(row) : null, open: t.open.has(row.id), loading: t.loading.has(row.id), selected: !!t.selected && t.selected.has(row.id), many: !!t.many && !!t.selected && t.selected.has(row.id), base: 20, renaming: t.renaming && t.renaming.id === row.id ? t.renaming : null }, features)
        + delBox(row.id, (depth + 1) * 8 + 20 + 18)
        + (t.renaming && t.renaming.id === row.id ? renameLineHtml(t.renaming.text, t.renaming.error, (depth + 1) * 8 + 20 + 18) : '')).join('');
    };
    // the arrow after Remove opens the directory's tree. Remove has the unpin icon, as Remove from Recent has (Sean,
    // 2026-12-02: "the remove from list icon, instead x, show unpin icon"); Add Workspace…'s plus sits under the arrows
    // (Sean, 2026-12-02: "+ Add Workspace... line is indendated, alighn with the above lines >"). The gear opens the
    // workspace's tab: its Permissions and Codebase search while the Agents part is on, and its Delete, so with the
    // part off it is not on home, which can't be deleted (Sean, 2026-12-13: "can we move the trash icon function into
    // the permissions panel? then, the shield icons can change to configuration or something"; note 710)
    return items.map((w) => {
      const open = !w.missing && t.open.has(WS + w.path);
      // the right-click menu (a long press, where the browser makes it one): Remove from List, missing or not (note 510)
      const ctx = esc(JSON.stringify({ webviewSection: 'workspace', path: w.path, preventDefaultContextMenuItems: true }));
      return `<div class="ws${w.missing ? ' missing' : ''}" data-path="${esc(w.path)}" title="${esc(w.path)}"${w.missing ? '' : ` aria-expanded="${open}"`} data-vscode-context='${ctx}'>`
      + `<span class="lead"><button class="act" data-act="remove" title="Remove from List">${ICONS.unpin}</button></span>`
      + `<span class="tw">${w.missing ? '' : `<span class="chev${open ? ' open' : ''}">${ICONS.chevron}</span>`}</span>`
      + `<span class="lic">${ICONS.folder}</span><span class="label">${esc(w.label)}</span>${w.missing ? '<span class="desc">Missing</span>' : ''}`
      + (w.missing ? '' : `<span class="keep"><button class="act" data-act="newFolder" title="Create New Local Repo Folder…">${ICONS['new-folder']}</button>`
        + `${features.agents === true || w.deletable ? `<button class="act" data-act="settings" title="Settings">${ICONS.gear}</button>` : ''}</span>`)
      + '</div>' + box(w) + inside(w);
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

  function searchLineHtml(text, ranges) {
    const first = ranges[0]?.start ?? 0;
    const leading = text.search(/\S/);
    // Keep the first match visible even when the line starts with indentation or much earlier text.
    const start = Math.min(first, Math.max(0, leading, first - 12));
    const end = Math.min(text.length, start + 180);
    let at = start;
    let html = start > Math.max(leading, 0) ? '…' : '';
    for (const range of ranges) {
      if (range.start > end) break;
      const stop = Math.min(range.end, end);
      html += esc(text.slice(at, range.start)) + '<mark>' + esc(text.slice(range.start, stop)) + '</mark>';
      at = stop;
    }
    return html + esc(text.slice(at, end)) + (end < text.length ? '…' : '');
  }

  function searchFilesHtml(files) {
    const groups = new Map();
    for (const file of files) {
      const key = file.repoId || file.repo;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(file);
    }
    let html = '';
    for (const [key, group] of groups) {
      html += '<section><h2 class="search-repo-title" title="' + esc(key) + '">' + esc(group[0].repo) + '</h2>';
      for (const { id, file, path, matches } of group) {
        const sep = file.lastIndexOf('/');
        const name = file.slice(sep + 1);
        const folder = sep >= 0 ? file.slice(0, sep) : '';
        const count = matches.reduce((sum, match) => sum + (match.count ?? match.ranges.length), 0);
        html += '<details class="search-file"' + (files.length === 1 ? ' open' : '') + '><summary title="' + esc(path) + '">'
          + '<span class="search-file-row"><span class="search-file-name">' + esc(name) + '</span>'
          + (folder ? '<span class="search-folder">' + esc(folder) + '</span>' : '')
          + '<span class="search-file-count" aria-label="' + count + (count === 1 ? ' match' : ' matches') + '">' + count + '</span></span></summary>';
        for (const { line, text, ranges } of matches) {
          html += '<button type="button" class="search-hit" data-file="' + esc(id) + '" data-line="' + esc(line) + '" title="' + esc(path + ':' + (line + 1)) + '">'
            + '<span class="search-number">' + (line + 1) + '</span><span class="search-line">' + searchLineHtml(text, ranges) + '</span></button>';
        }
        html += '</details>';
      }
      html += '</section>';
    }
    return html;
  }

  // the side bar dragged closed (note 101, 2026-12-20): `post` hears when the view is at the side bar's
  // minimum width (170 px in VS Code), where a drag of its edge hides the side bar, at load and as it changes; 0 is
  // hidden, not a width
  function narrowWatch(win, post) {
    let atMinWidth = false;
    const say = () => { const w = win.innerWidth; if (!w) return; const n = w <= 180; if (n !== atMinWidth) { atMinWidth = n; post({ type: 'sideBarNarrow', narrow: n }); } };
    win.addEventListener('resize', say); say();
  }

  const api = { esc, ICONS, WS, FOLDER_ROWS, loadingHtml, branchItems, firstSel, branchKey, branchMenuHtml, rowHtml, behindOf, pullBoxHtml, decoOf, openIdsOf, dropGone, frameDraw, workspacesHtml, deleteBoxHtml, renameLineHtml, canDelete, NAME_ROWS, folderMatches, folderHint, connectionsHtml, visible, stickyChain, move, canDrop, placeOf, searchFilesHtml, narrowWatch };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  // ---- in the webview ----
  const vscode = acquireVsCodeApi();
  narrowWatch(window, (m) => vscode.postMessage(m));
  const S = window.GannetSelect;
  const saved = vscode.getState() || {};
  const openState = saved.open || {};          // id -> true/false, set by the user; else the row's own default
  const folds = saved.folds || {};             // Needs you's and Review requests' folders, key -> whether open (waiting.js)
  let roots = [], kids = new Map(), byId = new Map(), asked = new Set(), loading = new Set(), wsItems = [], naming = null, rootsIn = false, wsIn = false, focus = saved.focus || null;
  // the Delete… box open: the host's box, the name typed, the lists opened in full; `fresh`: just opened, so it takes
  // the focus. `cancelled`: the box closed here, whose late news from the host is not drawn again
  let del = null, cancelled = null;
  // the rename box open on a row: { id, name, typed, check, busy, error, fresh, range }; `check`: the host's answer for a name typed
  let ren = null;
  // the branch drop-down open under a repo row: { id, typed, list, sel, from, fetching, busy, error, fresh }
  let menu = null;
  const $ws = document.getElementById('ws'), $tree = document.getElementById('tree'), $conn = document.getElementById('conn'), $sticky = document.getElementById('sticky');
  const $browser = document.getElementById('browser');
  let shownList = [], stickyKey = '', stickyRaf = 0;
  // the selection (select.js): { ids, anchor }; `parents`: row id -> its parent's id (null at the top), never cleared, so a
  // row's chain is known before its rows come again
  let sel = saved.sel || S.EMPTY;
  const parents = new Map(saved.parents || []);
  const gitMaps = new Map();   // checkout root -> its ColourMap, from the host; kept across a reset
  const behind = new Map();    // a copy's folder -> how far behind GitHub it is (behind.js), the same
  // both drawn at most once a frame: a burst of answers (a listing's, the view shown again) draws the rows once
  const gitDraw = frameDraw(() => render(), {
    frame: typeof requestAnimationFrame === 'function' ? (fn) => requestAnimationFrame(fn) : null,
    cancelFrame: (id) => cancelAnimationFrame(id),
    later: (fn, ms) => setTimeout(fn, ms), cancelLater: (id) => clearTimeout(id),
  });
  let postedOpen = null;       // the open ids last posted to the host
  const decoFor = (row) => (row.git ? decoOf(gitMaps.get(row.git.root), row.git, !!row.hasChildren, row.git.outer && gitMaps.get(row.git.outer.root)) : null);
  let features = {};   // from the host, before the rows: whether the PRs part is on (a repo's button is PRs and Commits, or Commits), whether the Agents part is (home's line has the gear then)

  const $search = document.getElementById('file-search');
  const $query = document.getElementById('file-search-query');
  const $clearQuery = document.getElementById('clear-file-search');
  const $matchCase = document.getElementById('file-search-case');
  const $wholeWord = document.getElementById('file-search-word');
  const $regex = document.getElementById('file-search-regex');
  const $filters = document.getElementById('file-search-filters');
  const $toggleFilters = document.getElementById('toggle-file-search-filters');
  const $include = document.getElementById('file-search-include');
  const $exclude = document.getElementById('file-search-exclude');
  const $scope = document.getElementById('file-search-scope');
  const $clearScope = document.getElementById('clear-file-search-scope');
  const $results = document.getElementById('file-search-results');
  const $searchStatus = document.getElementById('file-search-status');
  const $files = document.getElementById('file-search-files');
  let searchScope = null, searchRequest = 0, searchTimer, sentSearch = null, treeScroll = 0;
  const selectSearchScope = (id) => vscode.postMessage({ type: 'selectSearchScope', id });
  const selectRowScope = (row) => {
    if (/^(?:repo-(?:local(?:-foreign)?|multi)|checkout-local(?:-foreign)?|ws-dir|disk-dir|newfolder)$/.test(row?.contextValue)) selectSearchScope(row.id);
  };
  const pressed = (button) => button.getAttribute('aria-pressed') === 'true';

  function queueFileSearch(delay = 300) {
    clearTimeout(searchTimer);
    if (sentSearch !== null) {
      vscode.postMessage({ type: 'cancelFileSearch', request: sentSearch });
      sentSearch = null;
    }
    const request = ++searchRequest;
    const query = $query.value;
    const active = query.length > 0;
    if (active && !$browser.hidden) treeScroll = $browser.scrollTop;
    const restoreTree = $browser.hidden && !active;
    $browser.hidden = active;
    $results.hidden = $clearQuery.hidden = !active;
    if (restoreTree) { $browser.scrollTop = treeScroll; drawSticky(); }
    $files.replaceChildren();
    $searchStatus.classList.remove('search-error');
    $searchStatus.textContent = active ? 'Searching…' : '';
    if (!active) return;
    $results.scrollTop = 0;
    const run = () => {
      sentSearch = request;
      vscode.postMessage({ type: 'searchFiles', request, query, matchCase: pressed($matchCase), wholeWord: pressed($wholeWord),
        regex: pressed($regex), include: $include.value, exclude: $exclude.value });
    };
    if (delay > 0) searchTimer = setTimeout(run, delay);
    else run();
  }

  function clearFileSearch() {
    $query.value = '';
    queueFileSearch();
    $query.focus({ preventScroll: true });
  }

  $search.addEventListener('input', (e) => { if (!e.isComposing) queueFileSearch(); });
  $search.addEventListener('compositionend', () => queueFileSearch());
  $search.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Escape' && $query.value) { e.preventDefault(); clearFileSearch(); }
    if (e.key === 'Enter' && e.target.matches('input') && $query.value) { e.preventDefault(); queueFileSearch(0); }
  });
  $clearQuery.addEventListener('click', clearFileSearch);
  $clearScope.addEventListener('click', () => { selectSearchScope(null); $query.focus({ preventScroll: true }); });
  $toggleFilters.addEventListener('click', () => {
    $filters.hidden = !$filters.hidden;
    $toggleFilters.setAttribute('aria-expanded', String(!$filters.hidden));
  });
  for (const button of [$matchCase, $wholeWord, $regex]) {
    button.addEventListener('click', () => {
      button.setAttribute('aria-pressed', String(!pressed(button)));
      queueFileSearch();
    });
  }
  $results.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); clearFileSearch(); }
  });
  $files.addEventListener('click', (e) => {
    const hit = e.target.closest('.search-hit');
    if (hit && sentSearch === searchRequest) vscode.postMessage({ type: 'openSearchMatch', request: sentSearch,
      id: Number(hit.dataset.file), line: Number(hit.dataset.line) });
  });

  function drawSearchResults(message) {
    const { request, files = [], count = 0, capped, error, warning } = message;
    if (request !== sentSearch || request !== searchRequest) return;
    const total = count ? count.toLocaleString() + (count === 1 ? ' result in ' : ' results in ')
      + files.length.toLocaleString() + (files.length === 1 ? ' file' : ' files') : 'No results found';
    const summary = capped ? 'First ' + total + '. Narrow the search.' : total;
    $searchStatus.textContent = error || (warning ? summary + '\n' + warning : summary);
    $searchStatus.classList.toggle('search-error', !!error);
    $files.innerHTML = searchFilesHtml(files);
  }

  const isOpen = (row) => (row.id in openState ? openState[row.id] : !!row.expanded);
  const openSet = () => {
    const s = new Set();
    for (const r of byId.values()) if (r.hasChildren && isOpen(r)) s.add(r.id);
    for (const w of wsItems) if (openState[WS + w.path] === true) s.add(WS + w.path);   // a workspace starts closed
    return s;
  };
  // an open row without its children asks once (until a reset)
  const ask = (id) => { if (!kids.has(id) && !asked.has(id)) { asked.add(id); loading.add(id); vscode.postMessage({ type: 'expand', id }); } };
  // the saved state keeps the selection, and the parents of the chains of the rows selected
  const save = () => {
    const chain = new Map();
    for (const id of [...sel.ids, ...(sel.anchor != null ? [sel.anchor] : [])]) {
      for (let c = id; parents.has(c) && !chain.has(c); c = parents.get(c)) { chain.set(c, parents.get(c)); }
    }
    vscode.setState({ open: openState, focus, sel, parents: [...chain], folds });
  };
  const place = (id) => S.placeOfRow(id, byId, parents);
  // the rows of the GitHub tree as shown, and of each workspace's, in order
  const treeOrder = () => visible(roots, kids, openSet()).map((v) => v.row.id);
  const wsOrder = () => {
    const open = openSet(), out = [];
    for (const w of wsItems) if (!w.missing && open.has(WS + w.path) && kids.has(WS + w.path)) for (const { row } of visible(kids.get(WS + w.path), kids, open)) out.push(row.id);
    return out;
  };
  // a new selection: a Delete… box over rows that isn't deleting closes as Cancel does; the host is told; saved
  function setSel(next, redraw = true, keepBox = false) {
    if (next === sel) return;
    const same = next.ids.length === sel.ids.length && next.ids.every((id, i) => id === sel.ids[i]);
    sel = next;
    if (!same) {
      if (!keepBox && del && del.box.rows && del.box.state !== 'deleting') cancelDelete();
      vscode.postMessage({ type: 'selection', ids: sel.ids });
    }
    save();
    if (redraw) render();
  }
  // Rename…: one box at a time (the Delete… box under way keeps it from opening), the name selected up to its extension,
  // the host asked about the row's own name at once so a refusal shows
  function openRename(id) {
    const row = typeof id === 'string' ? byId.get(id) : null;
    if (!row || !S.canRename(row) || (del && del.box.state === 'deleting') || (ren && ren.busy)) return;   // not while a rename is under way
    cancelDelete(); naming = null; menu = null;
    ren = { id, name: row.label, typed: row.label, check: null, busy: false, error: null, fresh: true, range: S.renameRange(row.label, /-dir$/.test(row.contextValue)) };
    render();
    vscode.postMessage({ type: 'renameCheck', id, name: row.label });
  }
  // leaves the name as it was; `refocus`: the focus was in the box, so it goes back to the tree
  function closeRename(refocus) {
    if (!ren || ren.busy) return;
    ren = null;
    render();
    if (refocus) $tree.focus({ preventScroll: true });
  }
  function renInput(e) {
    if (ren.busy) { render(); return; }   // the box is as it was while renaming
    ren.typed = e.target.value; ren.check = null; ren.error = null;
    render();
    vscode.postMessage({ type: 'renameCheck', id: ren.id, name: ren.typed });
  }
  // a key in the rename box: the box's alone
  function renKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); closeRename(true); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const what = S.renameReady(ren);
      if (what === 'close') closeRename(true);
      else if (what === 'rename') { ren.busy = true; ren.error = null; render(); vscode.postMessage({ type: 'rename', id: ren.id, name: ren.typed }); }
    }
  }
  // a click anywhere but the box leaves the name as it was; the capture phase, so the click still reaches what was clicked
  document.addEventListener('click', (e) => { if (ren && !ren.busy && !e.target.closest('input.rename, .rnline')) closeRename(false); }, true);

  // a click on a row: select as the modifiers say; true when the row is to open
  function clickRow(id, e, order) {
    const r = S.clickSelect(sel, id, { range: e.shiftKey, toggle: e.ctrlKey || e.metaKey }, { order, place });
    setSel(r.sel, false);
    return r.open;
  }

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
    const delHad = inDelBox(document.activeElement), renHad = renameHad($ws);
    if (naming && !wsItems.some((w) => w.path === naming.path && !w.missing)) naming = null;   // its directory went
    const open = openSet();
    $ws.innerHTML = wsIn ? workspacesHtml(wsItems, naming, features, { open, kids, loading, selected: new Set(sel.ids), many: sel.ids.length > 1, renaming: renState(), deco: decoFor }, del && { ...del, at: delAt() }) : '';   // not a lone Add Workspace… before the list comes
    for (const w of wsItems) {
      const id = WS + w.path;
      if (w.missing || !open.has(id)) continue;
      ask(id);
      if (kids.has(id)) for (const { row } of visible(kids.get(id), kids, open)) if (open.has(row.id)) ask(row.id);
    }
    const box = $ws.querySelector('input.name');
    if (box && (had || naming.focus)) { box.focus(); if (had) box.setSelectionRange(had[0], had[1]); naming.focus = false; }
    putDelFocus($ws, delHad);
    putRenameFocus($ws, renHad);
  }
  // the rename box: what the page draws of it, and its caret and focus kept across a redraw
  const renState = () => (!ren ? null : { id: ren.id, typed: ren.typed, busy: ren.busy, ...renameLine() });
  function renameLine() {
    const c = ren.check && ren.check.name === ren.typed ? ren.check : null;
    if (ren.error) return { text: ren.error, error: true };
    if (ren.busy) return { text: 'Renaming…', error: false };
    if (c && !c.ok && c.message) return { text: c.message, error: true };
    return { text: S.RENAME_HINT, error: false };
  }
  function renameHad(root) {
    const i = ren && root.querySelector('input.rename');
    return i && document.activeElement === i ? [i.selectionStart, i.selectionEnd] : null;
  }
  function putRenameFocus(root, had) {
    const i = ren && root.querySelector('input.rename');
    if (!i || !(had || ren.fresh)) return;
    i.focus({ preventScroll: true });
    if (ren.fresh) { i.setSelectionRange(ren.range[0], ren.range[1]); i.scrollIntoView({ block: 'nearest' }); ren.fresh = false; }
    else i.setSelectionRange(had[0], had[1]);
  }
  // the Delete… box's focus after a redraw of the section `root` it is in: where it was; a box just opened, or one whose
  // name is asked now, puts it in the name
  function putDelFocus(root, delHad) {
    const $del = del && root.querySelector('.delbox');
    if (!$del || !(delHad || del.fresh)) return;
    const name = $del.querySelector('input.delname');
    let to = delHad && delHad.sel ? $del.querySelector(delHad.sel) : $del;
    if ((!to || to === $del) && name) to = name;
    (to || $del).focus({ preventScroll: true });
    if (name && to === name && delHad && delHad.range) name.setSelectionRange(delHad.range[0], delHad.range[1]);
    if (del.fresh) $del.scrollIntoView({ block: 'nearest' });
    del.fresh = false;
  }
  // the line the box is drawn under: the one it is about, else (a report) the row the focus went to, else the focus
  const delAt = () => (del ? del.box.at || del.under || focus : null);
  function endNaming() { if (naming) { naming = null; drawWs(); } }

  function render() {
    gitDraw.drawn();   // this draw has every colour and ↓ the page holds: one put off is dropped
    if (ren && !byId.has(ren.id)) ren = null;   // its row is gone
    drawWs();
    $conn.innerHTML = connectionsHtml(features);
    const open = openSet();
    const list = visible(roots, kids, open);
    const picked = new Set(sel.ids);
    if (!rootsIn) { $tree.innerHTML = loadingHtml(); return list; }
    // the drop-down's filter survives the redraw, with its caret, as the name box's does
    const input = $tree.querySelector('input.brfilter');
    const had = input && document.activeElement === input ? [input.selectionStart, input.selectionEnd] : null;
    const delHad = inDelBox(document.activeElement), at = delAt(), renHad = renameHad($tree), rn = renState();
    $tree.innerHTML = list.map(({ row, depth }) => rowHtml(row, depth, { deco: decoFor(row), behind: behindOf(row, behind), open: open.has(row.id), loading: loading.has(row.id), focused: row.id === focus, selected: picked.has(row.id), many: picked.has(row.id) && sel.ids.length > 1, renaming: rn && rn.id === row.id ? rn : null }, features)
      + (rn && rn.id === row.id ? renameLineHtml(rn.text, rn.error, depth * 8 + 22) : '')
      + (menu && menu.id === row.id ? branchMenuHtml(menu, depth * 8 + 20) : '')
      + pullBoxHtml(row, behindOf(row, behind), depth * 8 + 22)
      + (del && at === row.id ? deleteBoxHtml(del.box, { typed: del.typed, more: del.more, indent: depth * 8 + 22 }) : '')).join('');
    putDelFocus($tree, delHad);
    putRenameFocus($tree, renHad);
    const box = menu && $tree.querySelector('input.brfilter');
    if (box && (had || menu.fresh)) {
      box.focus({ preventScroll: true });
      if (had) box.setSelectionRange(had[0], had[1]);
      if (menu.fresh) box.closest('.brmenu').scrollIntoView({ block: 'nearest' });
      menu.fresh = false;
    }
    shownList = list; stickyKey = null; drawSticky();
    for (const { row } of list) if (open.has(row.id)) ask(row.id);
    // the rows open, once each has its rows: a row closed goes at once, one opened once its rows are in; but while an
    // open row anywhere is still being listed, nothing is reported, a row closed meanwhile included, until it is in
    const ids = openIdsOf(roots, kids, open, wsItems.filter((w) => !w.missing).map((w) => WS + w.path));
    if (ids && JSON.stringify(ids) !== postedOpen) {
      postedOpen = JSON.stringify(ids);
      vscode.postMessage({ type: 'open', ids });
    }
    const f = focus && $tree.querySelector(`[data-id="${CSS.escape(focus)}"]`);
    if (f && document.activeElement === $tree) f.scrollIntoView({ block: 'nearest' });
    return list;
  }

  // the pinned parents (stickyChain): drawn again only when the chain changes
  const rowH = () => ($tree.firstElementChild && $tree.firstElementChild.offsetHeight) || 22;
  function drawSticky() {
    if ($browser.hidden) return;
    const chain = rootsIn ? stickyChain(shownList, $browser.getBoundingClientRect().top - $tree.getBoundingClientRect().top, rowH()) : [];
    const key = chain.map((i) => shownList[i].row.id).join('\n');
    if (key === stickyKey) return;
    stickyKey = key;
    $sticky.innerHTML = chain.length ? '<div class="rows">' + chain.map((i) => rowHtml(shownList[i].row, shownList[i].depth, { deco: decoFor(shownList[i].row), behind: behindOf(shownList[i].row, behind), open: true, selected: sel.ids.includes(shownList[i].row.id), many: sel.ids.includes(shownList[i].row.id) && sel.ids.length > 1 }, features)
      .replace(' draggable="true"', '').replace(' data-drop="1"', '').replace(/<span class="acts"><button class="act" data-act="delete"[^>]*>.*?<\/button><\/span>/, '')).join('') + '</div>' : '';
  }
  $browser.addEventListener('scroll', () => { if (!stickyRaf) stickyRaf = requestAnimationFrame(() => { stickyRaf = 0; drawSticky(); }); }, { passive: true });
  window.addEventListener('resize', () => drawSticky());
  // a pinned row clicked: the tree scrolls to that row, put where it was pinned, as Explorer does
  $sticky.addEventListener('click', (e) => {
    const r = e.target.closest('.row'); if (!r) return;
    const real = $tree.querySelector(`[data-id="${CSS.escape(r.dataset.id)}"]`); if (!real) return;
    const at = [...$sticky.querySelectorAll('.row')].indexOf(r);
    $browser.scrollBy(0, real.getBoundingClientRect().top - $browser.getBoundingClientRect().top - at * rowH());
    selectRowScope(byId.get(r.dataset.id));
    focus = r.dataset.id; clickRow(focus, e, treeOrder()); save(); render(); $tree.focus({ preventScroll: true });
  });

  // a folder closed: the rows under it leave the selection
  function closeFolder(id) { openState[id] = false; setSel(S.selAfterCollapse(sel, id, parents), false); save(); }
  function toggle(id) {
    const r = byId.get(id);
    if (!r) return;
    if (isOpen(r)) closeFolder(id); else { openState[id] = true; save(); }
    render();
  }
  function activate(id) {
    const r = byId.get(id);
    if (!r) return;
    selectRowScope(r);
    if (r.hasChildren) toggle(id);
    if (r.clickable) vscode.postMessage({ type: 'click', id });
  }

  window.addEventListener('message', (e) => {
    const m = e.data || {};
    if (rowChat.heard(m)) return;
    if (m.type === 'searchScope') {
      const changed = (m.id ?? null) !== searchScope;
      searchScope = m.id ?? null;
      $scope.textContent = m.label ? 'in ' + m.label : 'in all workspaces';
      $scope.title = $scope.textContent;
      $clearScope.hidden = searchScope === null;
      if (changed && $query.value) queueFileSearch();
    }
    else if (m.type === 'fileSearchResults') drawSearchResults(m);
    else if (m.type === 'waiting') waiting.show(m.view);
    else if (m.type === 'features') { features = { prs: m.prs !== false, agents: m.agents === true, connections: m.connections === true,
      git: m.git && typeof m.git === 'object' ? { colors: m.git.colors !== false, badges: m.git.badges !== false } : null }; render(); }
    else if (m.type === 'git') { if (m.map) gitMaps.set(m.root, m.map); else gitMaps.delete(m.root); gitDraw.ask(); }
    else if (m.type === 'behind') { if (m.behind) behind.set(m.root, m.behind); else behind.delete(m.root); gitDraw.ask(); }
    else if (m.type === 'workspaces') {
      dropGone([asked, loading], wsItems, m.items || []);   // a line gone: opened once it is back, it is listed
      wsItems = m.items || []; wsIn = true;
      // a workspace no longer listed, or missing: the rows under it go
      const live = new Set(wsItems.filter((w) => !w.missing).map((w) => WS + w.path));
      let next = sel;
      for (const id of sel.ids) {
        let top = id;
        while (parents.get(top) != null && parents.has(top)) top = parents.get(top);
        if (top.startsWith(WS) && !live.has(top)) next = S.selAfterCollapse(next, top, parents);
      }
      setSel(next, false);
      render();
    }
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
      else { del = { box: b, typed: '', more: {}, fresh: true, under: null }; naming = null; if (!(ren && ren.busy)) ren = null; }   // one box at a time: New Folder's and the rename box go
      render();
    }
    else if (m.type === 'deleted') {   // rows that went: they leave the page, the focus goes on to the next, the selection ends
      const ids = (Array.isArray(m.ids) ? m.ids : []).filter((id) => typeof id === 'string');
      if (!ids.length) return;
      // a workspace deleted, from its tab: its rows go, and nothing else moves (the list's own message follows)
      if (S.onlyLines(ids, wsItems.map((w) => WS + w.path))) {
        for (const id of [...byId.keys()]) if (ids.some((g) => id === g || S.isUnder(id, g, parents))) byId.delete(id);
        for (const g of ids) for (const p of [...kids.keys()]) if (p === g || S.isUnder(p, g, parents)) kids.delete(p);
        render();
        return;
      }
      const inWs = wsOrder().includes(ids[0]);
      const under = S.nextFocus(inWs ? wsOrder() : treeOrder(), ids, parents);
      const gone = new Set(ids);
      const goes = (id) => gone.has(id) || ids.some((g) => S.isUnder(id, g, parents));
      for (const id of [...byId.keys()]) if (goes(id)) byId.delete(id);
      for (const [p, rows] of [...kids]) {
        if (goes(p)) kids.delete(p);
        else if (rows.some((r) => gone.has(r.id))) kids.set(p, rows.filter((r) => !gone.has(r.id)));
      }
      roots = roots.filter((r) => !gone.has(r.id));
      if (!inWs) focus = under;
      if (del && del.box.token === m.token) del.under = under;
      setSel(S.EMPTY, false, true);
      save(); render();
    }
    else if (m.type === 'renameOpen') openRename(m.id);
    else if (m.type === 'renameCheck') {   // only the answer for what is in the box now
      if (ren && ren.id === m.id && ren.typed === m.name) { ren.check = { name: m.name, ok: !!m.ok, message: m.message || '' }; render(); }
    }
    else if (m.type === 'renameError') {   // refused or failed: said under the box, which stays, the name as typed
      if (ren && ren.id === m.id) { ren.busy = false; ren.error = typeof m.message === 'string' ? m.message : 'Not renamed.'; render(); }
    }
    else if (m.type === 'renamed') {   // the row has its new id: what is kept by id follows it, the box closes, the host draws the tree again
      if (typeof m.id !== 'string' || typeof m.to !== 'string') return;
      const had = !!ren && !!document.activeElement && document.activeElement.matches('input.rename');
      for (const k of Object.keys(openState)) {
        const n = S.renamedId(k, m.id, m.to);
        if (n !== k) { openState[n] = openState[k]; delete openState[k]; }
      }
      if (parents.has(m.id)) parents.set(m.to, parents.get(m.id));
      if (focus) focus = S.renamedId(focus, m.id, m.to);
      ren = null;
      setSel({ ids: sel.ids.map((x) => S.renamedId(x, m.id, m.to)), anchor: sel.anchor == null ? null : S.renamedId(sel.anchor, m.id, m.to) }, false, true);
      save(); render();
      if (had) $tree.focus({ preventScroll: true });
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
      for (const r of m.rows || []) parents.set(r.id, m.parent == null ? null : m.parent);
      if (m.parent == null) { roots = m.rows || []; rootsIn = true; } else kids.set(m.parent, m.rows || []);
      loading.delete(m.parent);
      setSel(S.selAfterRows(sel, m.parent == null ? null : m.parent, (m.rows || []).map((r) => r.id), parents), false);
      render();
    } else if (m.type === 'reset') {
      roots = []; kids = new Map(); byId = new Map(); asked = new Set(); loading = new Set(); rootsIn = false; postedOpen = null;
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

  // a box saying why a row's ↓ could not pull: the host lets go of it, and the tree has the focus again
  function closePull(id) {
    vscode.postMessage({ type: 'act', act: 'closePull', id });
    $tree.focus({ preventScroll: true });
  }

  $tree.addEventListener('click', (e) => {
    if (e.target.closest('input.rename, .rnline')) return;
    if (e.target.closest('.delbox')) { delClick(e); return; }
    const why = e.target.closest('.pullbox');
    if (why && e.target.closest('[data-act]')) { closePull(why.dataset.at); return; }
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
    if (act && act.dataset.act === 'delete') { e.stopPropagation(); binDelete(id, treeOrder()); return; }
    if (act) {
      e.stopPropagation();
      vscode.postMessage({ type: 'act', act: act.dataset.act, id });
      if (act.dataset.act === 'pullBranch') $tree.focus({ preventScroll: true });   // for Escape, should a box come of it
      return;
    }
    const opens = clickRow(id, e, treeOrder());
    if (opens) activate(id);
    render();
    $tree.focus();
  });
  $tree.addEventListener('input', (e) => {
    if (ren && e.target.matches('input.rename')) { renInput(e); return; }
    if (del && e.target.matches('input.delname')) { del.typed = e.target.value; render(); return; }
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
    // a key typed inside a box in the tree is that box's alone, never the tree's
    const box = e.target.closest && e.target.closest('.brmenu, .delbox, input.rename');
    if (box && box.matches('input.rename')) { renKey(e); return; }
    if (box && box.matches('.delbox')) { delKey(e); return; }
    if (box && !box.matches('.brmenu')) return;
    if (box) {   // the drop-down's keys
      const r = branchKey(e.key, menu);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === 'Escape') e.preventDefault();
      e.stopPropagation();
      if (r.close) { closeMenu(); $tree.focus({ preventScroll: true }); }
      else if (r.sel != null) { menu.sel = r.sel; render(); }
      else if (r.pick) pickBranch(r.pick);
      return;
    }
    const open = openSet();
    const list = visible(roots, kids, open);
    // Escape closes the boxes that say why a ↓ could not pull; any other key in one is the browser's: Enter on its ×
    const whys = e.key === 'Escape' ? list.filter(({ row }) => whyOf(row, behindOf(row, behind))) : [];
    if (whys.length) { e.preventDefault(); for (const { row } of whys) closePull(row.id); return; }
    if (e.target.closest('.pullbox')) return;
    const k = S.treeKey(e.key, { shift: e.shiftKey, meta: e.metaKey }, { sel, focus, order: list.map((v) => v.row.id), rows: byId, place });
    if (k) {
      e.preventDefault();
      if (k.focus) focus = k.focus;
      else if (k.sel && k.sel.ids.length === 1) focus = k.sel.ids[0];   // Escape: the row left is the one the keys go on from
      if (k.sel) setSel(k.sel, false);
      save(); render();
      if (k.delete) vscode.postMessage({ type: 'delete', ids: S.inOrder(k.delete, list.map((v) => v.row.id)), at: focus || k.delete[0] });
      if (k.rename) openRename(k.rename);
      return;
    }
    const r = move(e.key, focus, list, open);
    if (!Object.keys(r).length) return;
    e.preventDefault();
    if (r.focus) { focus = r.focus; setSel({ ids: [r.focus], anchor: r.focus }, false); save(); render(); }
    if (r.expand) { openState[r.expand] = true; save(); render(); }
    if (r.collapse) { closeFolder(r.collapse); render(); }
    if (r.activate) activate(r.activate);
  });
  // a right-click on a row outside the selection selects it alone (on the GitHub side the focus goes to it too); the tree is
  // drawn again after the menu has read the row
  const onContext = (isTree) => (e) => {
    const el = e.target.closest('.row[data-id]');
    if (!el || e.target.closest('.brmenu, .delbox')) return;
    const id = el.dataset.id;
    if (sel.ids.includes(id)) return;
    if (isTree) focus = id;
    setSel({ ids: [id], anchor: id }, false);
    setTimeout(render, 0);
  };
  $tree.addEventListener('contextmenu', onContext(true));
  $sticky.addEventListener('contextmenu', onContext(true));
  $ws.addEventListener('contextmenu', onContext(false));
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

  document.getElementById('add-account').addEventListener('click', () => vscode.postMessage({ type: 'addAccount' }));
  $conn.addEventListener('click', () => vscode.postMessage({ type: 'connections' }));
  $conn.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); vscode.postMessage({ type: 'connections' }); } });

  // the Delete… box's buttons: Delete, for the box open, once it is on, or another question's own; Cancel or Close (Escape
  // too), which a delete under way doesn't stop; "N more", which opens the rest of its list
  function goDelete() {
    if (del && canDelete(del.box, del.typed)) vscode.postMessage({ type: 'deleteGo', token: del.box.token, name: del.typed });
  }
  function cancelDelete() {
    if (!del || del.box.state === 'deleting') return;
    const box = $tree.querySelector('.delbox'), focused = !!box && box.contains(document.activeElement);
    cancelled = del.box.token;
    vscode.postMessage({ type: 'deleteCancel', token: del.box.token });
    del = null;
    render();
    if (focused) $tree.focus({ preventScroll: true });   // the focus was in a box in the tree: it goes back to the tree
  }
  // a bin: it selects its row first when that isn't selected; Delete… then acts on the selection, in the order shown
  function binDelete(id, order) {
    if (!sel.ids.includes(id)) setSel({ ids: [id], anchor: id }, false);
    vscode.postMessage({ type: 'delete', ids: S.inOrder(sel.ids, order), at: id });
  }
  // a click in the box, in either section; an answer brings a row up under the mouse
  const answered = DB.oneClick(document);
  function delClick(e) {
    const b = e.target.closest('[data-del]');
    if (!b || !del) return;
    if (b.dataset.del === 'more') { del.more = { ...del.more, [b.dataset.list]: true }; render(); return; }
    answered();
    if (b.dataset.del === 'go') goDelete(); else cancelDelete();
  }
  // a key in the box, in either section: the box's alone
  function delKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); cancelDelete(); }
    else if (e.key === 'Enter' && e.target.matches('input.delname')) { e.preventDefault(); goDelete(); }
    else if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-del="more"]')) { e.preventDefault(); e.target.click(); }
  }

  $ws.addEventListener('click', (e) => {
    if (e.target.closest('input.rename, .rnline')) return;
    if (e.target.closest('.delbox')) { delClick(e); return; }
    // a row of a workspace's tree: its bin, or open it as a GitHub row
    const child = e.target.closest('.row[data-id]');
    if (child) {
      const act = e.target.closest('[data-act]');
      if (act && act.dataset.act === 'delete') { e.stopPropagation(); binDelete(child.dataset.id, wsOrder()); return; }
      if (act) { e.stopPropagation(); vscode.postMessage({ type: 'act', act: act.dataset.act, id: child.dataset.id }); return; }
      if (clickRow(child.dataset.id, e, wsOrder())) activate(child.dataset.id);
      render();
      return;
    }
    const folder = e.target.closest('.ws.pick.folder');
    if (folder) { pickFolder(shownFolders()[Number(folder.dataset.f)]); return; }
    const pick = e.target.closest('.ws.pick');
    if (pick) { choose(Number(pick.dataset.i)); return; }
    const act = e.target.closest('[data-act]');
    if (!act) {   // a workspace's row itself opens or closes its tree
      const w = e.target.closest('.ws[data-path]:not(.missing)');
      if (w) { const id = WS + w.dataset.path; selectSearchScope(id); if (openState[id] === true) closeFolder(id); else { openState[id] = true; save(); } render(); }
      return;
    }
    if (act.dataset.act === 'add') { vscode.postMessage({ type: 'ws', act: 'add' }); return; }
    const row = e.target.closest('.ws');
    if (act.dataset.act === 'newFolder') {
      cancelDelete();   // one box at a time
      if (!(ren && ren.busy)) ren = null;   // a rename under way ends with its own answer
      naming = { path: row.dataset.path, name: '', message: null, error: false, focus: true, folders: null, fsel: -1 };
      drawWs();
      vscode.postMessage({ type: 'listFolders', path: naming.path });
      return;
    }
    vscode.postMessage({ type: 'ws', act: act.dataset.act, path: row.dataset.path });
  });

  $ws.addEventListener('input', (e) => {
    if (ren && e.target.matches('input.rename')) { renInput(e); return; }
    if (del && e.target.matches('input.delname')) { del.typed = e.target.value; render(); return; }   // Delete comes on when it matches
    if (!naming || naming.step === 'owner' || !e.target.matches('input.name')) return;
    naming.name = e.target.value;
    naming.fsel = -1;   // typing goes back to the name; the list narrows to it
    if (!naming.name) { naming.message = null; naming.error = false; drawWs(); return; }
    drawWs();
    vscode.postMessage({ type: 'checkName', path: naming.path, name: naming.name });
  });
  const shownFolders = () => (naming && naming.folders ? folderMatches(naming.folders, naming.name).shown : []);
  $ws.addEventListener('keydown', (e) => {
    if (del && e.target.closest && e.target.closest('.delbox')) { delKey(e); return; }
    if (e.target.matches && e.target.matches('input.rename')) { renKey(e); return; }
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

  // the button on each PR's row that opens its Claude chat, and the line under the row (rowChat.js, note 224): as that
  // line comes and goes, what is under it moves, as when the rows are drawn
  const rowChat = window.rowChat({ d: document, post: (m) => vscode.postMessage(m), rows: '.wrow', change: (fn) => { fn(); drawSticky(); } });
  const waiting = window.GannetWaiting.attach({ root: document.getElementById('waiting'), folds, save, post: (m) => vscode.postMessage(m),
    chat: ({ key, url }) => rowChat.button("Open this PR's Claude chat", key, { url }), drawn: () => { rowChat.place(); drawSticky(); } });
  render();   // Loading… at once
  vscode.postMessage({ type: 'ready' });
  vscode.postMessage({ type: 'selection', ids: sel.ids });   // what the saved state holds, once
})();
