// A workspace's Permissions tab page (note 108, "A workspace's tab"): the host sends the view the Agents part answered,
// `switches.js` draws it, and this page posts what a click means and keeps the workspace's path for a reload. It runs
// in the webview only (the drawing code is `switches.js`, which is what the tests load).
(function () {
  'use strict';

  const { viewHtml, notRunningHtml, setMessage, clickMessage, searchHtml, searchMessage } = window.gannetSwitches;
  const vscode = acquireVsCodeApi();
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  let view = null;
  let search = null;   // the codebase search view: { value, machine }, or null
  let label = '';
  const section = document.createElement('div');
  section.id = 'search';
  document.body.append(section);

  // the workspace is all a tab back after a reload needs
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m || typeof m !== 'object') return;
    if (m.type === 'search') {
      search = m.view && typeof m.view === 'object' ? m.view : null;
      section.innerHTML = searchHtml(search, label);
      return;
    }
    const keep = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.row : null;
    if (typeof m.label === 'string') label = m.label;
    if (m.type === 'view' && m.view) {
      view = m.view;
      root.innerHTML = viewHtml(view, m.label, m.home === true, m.kind === 'copy' ? 'copy' : 'workspace', false);
      vscode.setState({ path: m.path });   // the host's own path, not the answer's
    } else if (m.type === 'notRunning') {
      view = null;
      root.innerHTML = notRunningHtml(m.label, m.home === true, m.kind === 'copy' ? 'copy' : 'workspace', false);
      vscode.setState({ path: m.path });
    } else return;
    const again = keep && root.querySelector(`[data-row="${CSS.escape(keep)}"]`);   // a redraw keeps the focus where it was
    if (again) again.focus();
  });
  root.addEventListener('click', (e) => {
    const t = e.target && e.target.closest && e.target.closest('button, a[data-act]');
    if (!t || !root.contains(t)) return;
    if (t.tagName === 'A') e.preventDefault();
    const msg = t.dataset.row ? (view && setMessage(view, t.dataset.row)) : clickMessage(t.dataset);
    if (msg) vscode.postMessage(msg);
  });
  section.addEventListener('click', (e) => {
    const t = e.target && e.target.closest && e.target.closest('button[data-act="search"]');
    if (t && search) vscode.postMessage(searchMessage(search));
  });
  vscode.postMessage({ type: 'ready' });
})();
