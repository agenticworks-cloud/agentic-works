// The switches of a workspace or a copy (note 710, "A workspace's tab", "In the repo's tab"): a table of what Agentic
// Works' Claude tabs may do in the workspace's folders without asking. Drawn in a workspace's own tab and in the
// repo's tab. The page says which switch was clicked and what it should become; everything drawn from a view
// (labels, title, path) is escaped. Under Node (tests) it exports its pure parts; in a page, `window.gannetSwitches`.
(function () {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const NOTE = "Found in the command's words. To be asked before every command, turn Run shell commands off.";
  const NOTED = new Set(['delete', 'commit', 'push']);

  /** A switch: a button the keyboard can reach; `state` is true, false or 'mixed' (the rows differ). */
  const switchHtml = (row, state, label) => `<button type="button" class="sw ${state === 'mixed' ? 'mixed' : state ? 'on' : 'off'}" role="switch" data-row="${esc(row)}" aria-checked="${state === 'mixed' ? 'mixed' : state ? 'true' : 'false'}" aria-label="${esc(label)}"><span class="knob"></span></button>`;

  /** A workspace's head (`inTab`: in the repo's tab, which has its own title; else the workspace's own tab, whose
   *  heading is the workspace's name, so this is its Permissions section) and a copy's one line.
   *  home: the workspace is home, or holds it, so its dot folders are among those it holds, and they are not covered. */
  function headHtml(label, home, kind, inTab) {
    if (kind === 'copy') return "<p>What Agentic Works' Claude tabs may do in this copy without asking first.</p>";
    return (inTab ? '' : '<h2>Permissions</h2>')
      + `<p>What Agentic Works' Claude tabs may do in ${esc(label)}'s folders without asking first.</p>`
      + `<p class="dim">Covers every folder in ${esc(label)} and everything inside them, dot folders included, such as a repository's .git, .vscode and .claude.`
      + (home ? ' Home\'s own dot folders, such as ~/.ssh and ~/.config, and ~/Library are never covered.' : '') + '</p>';
  }

  /** The line that ends a workspace's tab and a copy's: the central switches are set in one place. */
  const CENTRAL = '<p class="central">Commands, the web, Jira, Confluence, Teams, … and sub-agents are set for every tab in one place: <a href="#" role="link" data-act="central">Permissions</a></p>';

  /** Where a copy's row gets its value (note 710): `from <place>` when borrowed, `this copy` with Back to the place it
   *  would borrow when the copy's own, `no workspace` when nothing holds the copy. */
  function fromHtml(r, view) {
    if (r.from === 'copy') {
      const to = typeof view.workspace === 'string' && view.workspace !== '' ? view.workspace : null;
      return `<span class="from">this copy</span> <button type="button" class="back" data-back="${esc(r.id)}">${to === null ? 'Back' : `Back to ${esc(to)}`}</button>`;
    }
    if (r.from === 'workspace' && typeof r.place === 'string' && r.place !== '') return `<span class="from dim">from ${esc(r.place)}</span>`;
    return r.from === 'none' ? '<span class="from dim">no workspace</span>' : '';
  }

  /** The body for a view the Agents part answered. `kind` is 'copy' for a checked-out copy's view, else a workspace's. */
  function viewHtml(view, label, home, kind, inTab) {
    const copy = kind === 'copy';
    const rows = Array.isArray(view && view.rows) ? view.rows : [];
    const all = view.all === true ? true : view.all === false ? false : 'mixed';
    const cols = copy ? 3 : 2;
    const line = (r) => `<tr><th scope="row">${esc(r.label)}</th><td>${switchHtml(r.id, r.value === true, r.label)}</td>${copy ? `<td>${fromHtml(r, view)}</td>` : ''}</tr>`
      + (NOTED.has(r.id) ? `<tr class="note"><td colspan="${cols}">${NOTE}</td></tr>` : '');
    return '<div class="switches">' + headHtml(label, home, kind, inTab)
      + (view.broken === true ? '<p class="broken" role="alert">The switches could not be read, so every tab asks.</p>' : '')
      + `<table><thead><tr><th scope="col"><span class="sr">Switch</span></th><th scope="col">${esc(view.title)}</th>${copy ? '<th scope="col"><span class="sr">Where it comes from</span></th>' : ''}</tr></thead><tbody>`
      + `<tr class="all"><th scope="row">All</th><td>${switchHtml('all', all, 'All')}</td>${copy ? '<td></td>' : ''}</tr>`
      + rows.map(line).join('') + '</tbody></table>' + CENTRAL + '</div>';
  }

  /** The body when the Agents part did not answer. */
  const notRunningHtml = (label, home, kind, inTab) => '<div class="switches">' + headHtml(label, home, kind, inTab)
    + '<p class="broken" role="alert">The Agents part did not answer, so the switches cannot be shown.</p>'
    + '<p><button type="button" class="retry" data-act="retry">Retry</button></p></div>';

  /** What a click on switch `row` asks for: All turns every row on unless it is on; a row flips. Null for no such switch. */
  function setMessage(view, row) {
    if (row === 'all') return { type: 'set', row: 'all', value: view.all !== true };
    const r = (Array.isArray(view.rows) ? view.rows : []).find((x) => x.id === row);
    return r ? { type: 'set', row, value: r.value !== true } : null;
  }

  const clickMessage = (data) => (data && data.act === 'retry' ? { type: 'retry' }
    : data && data.act === 'central' ? { type: 'central' }
      : data && typeof data.back === 'string' ? { type: 'back', row: data.back } : null);

  /** The Codebase search section of a workspace's tab: '' when the Agents part did not answer. */
  function searchHtml(search, label) {
    if (!search || typeof search !== 'object') return '';
    const l = esc(label);
    return '<div class="switches search"><h2>Codebase search</h2>'
      + (search.machine === false ? '<p class="dim">Codebase search is off on this machine, so nothing is indexed: Agents: Toggle Codebase Search turns it on.</p>' : '')
      + `<div class="searchrow"><span>Search the repositories in ${l}</span><button type="button" class="sw ${search.value === true ? 'on' : 'off'}" role="switch" data-act="search" aria-checked="${search.value === true ? 'true' : 'false'}" aria-label="Search the repositories in ${l}"><span class="knob"></span></button></div>`
      + `<p class="dim">Claude and Codex tabs' codebase_search covers the copies in ${l} that are on. A copy is turned on or off on its own in its repo's tab, under Search.</p></div>`;
  }

  /** What a click on the search switch asks for. */
  const searchMessage = (search) => ({ type: 'searchSet', value: !(search && search.value === true) });

  const api = { esc, viewHtml, notRunningHtml, setMessage, clickMessage, searchHtml, searchMessage };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  window.gannetSwitches = api;
})();
