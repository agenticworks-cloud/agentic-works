// A workspace's Permissions tab page (note 108, "A workspace's tab"): a table of switches for what Agentic Works' Claude
// tabs may do in the workspace's folders without asking. The host sends the view the Agents part answered; the page says
// which switch was clicked and what it should become, and draws the view the host sends back. Everything drawn from a
// view (labels, title, path) is escaped. Under Node (tests) it only exports its pure parts.
(function () {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const NOTE = "Found in the command's words. To be asked before every command, turn Run shell commands off.";
  const NOTED = new Set(['delete', 'commit', 'push']);

  /** A switch: a button the keyboard can reach; `state` is true, false or 'mixed' (the rows differ). */
  const switchHtml = (row, state, label) => `<button type="button" class="sw ${state === 'mixed' ? 'mixed' : state ? 'on' : 'off'}" role="switch" data-row="${esc(row)}" aria-checked="${state === 'mixed' ? 'mixed' : state ? 'true' : 'false'}" aria-label="${esc(label)}"><span class="knob"></span></button>`;

  /** home: the workspace is home, or holds it, so its dot folders are among those it holds, and they are not covered. */
  function headHtml(label, home) {
    return `<h1>Permissions — ${esc(label)}</h1>`
      + `<p>What Agentic Works' Claude tabs may do in ${esc(label)}'s folders without asking first.</p>`
      + `<p class="dim">Covers every folder in ${esc(label)} and everything inside them, dot folders included, such as a repository's .git, .vscode and .claude.`
      + (home ? ' Home\'s own dot folders, such as ~/.ssh and ~/.config, and ~/Library are never covered.' : '') + '</p>';
  }

  /** The tab's body for a view the Agents part answered. */
  function viewHtml(view, label, home) {
    const rows = Array.isArray(view && view.rows) ? view.rows : [];
    const all = view.all === true ? true : view.all === false ? false : 'mixed';
    const line = (r) => `<tr><th scope="row">${esc(r.label)}</th><td>${switchHtml(r.id, r.value === true, r.label)}</td></tr>`
      + (NOTED.has(r.id) ? `<tr class="note"><td colspan="2">${NOTE}</td></tr>` : '');
    return headHtml(label, home)
      + (view.broken === true ? '<p class="broken" role="alert">The switches could not be read, so every tab asks.</p>' : '')
      + `<table><thead><tr><th scope="col"><span class="sr">Switch</span></th><th scope="col">${esc(view.title)}</th></tr></thead><tbody>`
      + `<tr class="all"><th scope="row">All</th><td>${switchHtml('all', all, 'All')}</td></tr>`
      + rows.map(line).join('') + '</tbody></table>';
  }

  /** The tab's body when the Agents part did not answer. */
  const notRunningHtml = (label, home) => headHtml(label, home)
    + '<p class="broken" role="alert">The Agents part did not answer, so the switches cannot be shown.</p>'
    + '<p><button type="button" class="retry" data-act="retry">Retry</button></p>';

  /** What a click on switch `row` asks for: All turns every row on unless it is on; a row flips. Null for no such switch. */
  function setMessage(view, row) {
    if (row === 'all') return { type: 'set', row: 'all', value: view.all !== true };
    const r = (Array.isArray(view.rows) ? view.rows : []).find((x) => x.id === row);
    return r ? { type: 'set', row, value: r.value !== true } : null;
  }

  const clickMessage = (data) => (data && data.act === 'retry' ? { type: 'retry' } : null);

  const api = { esc, viewHtml, notRunningHtml, setMessage, clickMessage };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  // ---- in the webview ----
  const vscode = acquireVsCodeApi();
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  let view = null;

  // the workspace is all a tab back after a reload needs
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m || typeof m !== 'object') return;
    const keep = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.row : null;
    if (m.type === 'view' && m.view) {
      view = m.view;
      root.innerHTML = viewHtml(view, m.label, m.home === true);
      vscode.setState({ path: m.path });   // the host's own path, not the answer's
    } else if (m.type === 'notRunning') {
      view = null;
      root.innerHTML = notRunningHtml(m.label, m.home === true);
      vscode.setState({ path: m.path });
    } else return;
    const again = keep && root.querySelector(`[data-row="${CSS.escape(keep)}"]`);   // a redraw keeps the focus where it was
    if (again) again.focus();
  });
  root.addEventListener('click', (e) => {
    const t = e.target && e.target.closest && e.target.closest('button');
    if (!t || !root.contains(t)) return;
    const msg = t.dataset.row ? (view && setMessage(view, t.dataset.row)) : clickMessage(t.dataset);
    if (msg) vscode.postMessage(msg);
  });
  vscode.postMessage({ type: 'ready' });
})();
