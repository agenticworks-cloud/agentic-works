// The central Permissions tab's page (note 108): draws the HTML the Agents part sends, and says which switch was
// clicked and what it should become, or which place was. Everything in that HTML was escaped by the host.
(function () {
  'use strict';
  const vscode = acquireVsCodeApi();
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m || typeof m !== 'object' || m.type !== 'html' || typeof m.html !== 'string') return;
    const a = document.activeElement, keep = a && a.dataset ? a.dataset.row : null;
    root.innerHTML = m.html;
    const again = keep && root.querySelector(`[data-row="${CSS.escape(keep)}"]`);   // a redraw keeps the focus where it was
    if (again) again.focus();
  });
  root.addEventListener('click', (e) => {
    const t = e.target && e.target.closest ? e.target.closest('button[data-row], a[data-place], a[data-goto]') : null;
    if (!t || !root.contains(t)) return;
    if (t.dataset.goto !== undefined) { e.preventDefault(); const to = root.querySelector('#' + t.dataset.goto); if (to) to.scrollIntoView({ block: 'start' }); return; }
    if (t.dataset.place !== undefined) { e.preventDefault(); vscode.postMessage({ type: 'place', kind: t.dataset.kind, path: t.dataset.path }); }
    else vscode.postMessage({ type: 'set', row: t.dataset.row, value: t.dataset.value === 'true' });
  });
  vscode.postMessage({ type: 'ready' });
})();
