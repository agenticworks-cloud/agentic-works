// A workspace's tab page (note 710, "A workspace's tab"): the workspace's name, then its Permissions and its Codebase
// search while the Agents part is on, then its Delete. The host sends what the tab holds and the views the Agents part
// answered; `switches.js` and `deletebox.js` draw them; this page posts what a click means and keeps the workspace's
// path for a reload. It runs in the webview only (the drawing code is in those two, which is what the tests load).
(function () {
  'use strict';

  const { viewHtml, notRunningHtml, setMessage, clickMessage, searchHtml, searchMessage } = window.gannetSwitches;
  const { esc, canDelete, sectionHtml } = window.GannetDeleteBox;
  const vscode = acquireVsCodeApi();
  const part = (id) => { const el = document.createElement('div'); el.id = id; document.body.append(el); return el; };
  const head = part('head'), root = part('root'), section = part('search'), delSection = part('delete');
  let view = null;
  let search = null;   // the codebase search view: { value, machine }, or null
  let label = '';
  let shown = null;   // what the tab holds, as the host said: { agents, deletable, forGood }
  // the Delete… box open: the host's box, the name typed, the lists opened in full; `fresh`: just opened, so it takes
  // the focus. `cancelled`: the box closed here, whose late news from the host is not drawn
  let del = null, cancelled = null;

  // the Delete section drawn again, the focus kept where it was: the name typed (and its caret), a button, the box
  function drawDelete() {
    const el = document.activeElement;
    const inBox = !!el && !!el.closest && !!el.closest('.delbox');
    const had = inBox ? (el.matches('input.delname') ? { sel: 'input.delname', range: [el.selectionStart, el.selectionEnd] }
      : { sel: el.dataset && el.dataset.del ? `[data-del="${el.dataset.del}"]` : null }) : null;
    delSection.innerHTML = shown && shown.deletable ? sectionHtml(label, { forGood: shown.forGood, del }) : '';
    const box = del && delSection.querySelector('.delbox');
    if (!box || !(had || del.fresh)) return;
    const name = box.querySelector('input.delname');
    let to = had && had.sel ? box.querySelector(had.sel) : box;
    if ((!to || to === box) && name) to = name;
    (to || box).focus({ preventScroll: true });
    if (name && to === name && had && had.range) name.setSelectionRange(had.range[0], had.range[1]);
    if (del.fresh) box.scrollIntoView({ block: 'nearest' });
    del.fresh = false;
  }
  function goDelete() {
    if (del && canDelete(del.box, del.typed)) vscode.postMessage({ type: 'deleteGo', token: del.box.token, name: del.typed });
  }
  // Cancel or Close (Escape too): the box goes at once; a delete under way goes on
  function cancelDelete() {
    if (!del || del.box.state === 'deleting') return;
    cancelled = del.box.token;
    vscode.postMessage({ type: 'deleteCancel', token: del.box.token });
    del = null;
    drawDelete();
    const button = delSection.querySelector('[data-act="delete"]');
    if (button) button.focus();
  }

  // the workspace is all a tab back after a reload needs
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m || typeof m !== 'object') return;
    if (m.type === 'workspace') {
      shown = { agents: m.agents === true, deletable: m.deletable === true, forGood: m.forGood === true };
      if (typeof m.label === 'string') label = m.label;
      head.innerHTML = `<h1>${esc(label)}</h1>`;
      if (!shown.agents) { view = null; search = null; root.innerHTML = ''; section.innerHTML = ''; }
      vscode.setState({ path: m.path });
      drawDelete();
      return;
    }
    if (m.type === 'deleteBox') {   // the Delete… box: opened, filled in as git answers, or closed
      const b = m.box && typeof m.box === 'object' ? m.box : null;
      if (!b) del = null;
      else if (b.token === cancelled) return;   // closed here already; the host's close is on its way
      else if (del && del.box.token === b.token) del.box = b;
      else del = { box: b, typed: '', more: {}, fresh: true };
      drawDelete();
      return;
    }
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
  // Delete Recursively… asks the host for the box; the box's Delete, Cancel or Close, and "N more"
  delSection.addEventListener('click', (e) => {
    const t = e.target && e.target.closest && e.target.closest('[data-act], [data-del]');
    if (!t || !delSection.contains(t)) return;
    if (t.dataset.act === 'delete') vscode.postMessage({ type: 'delete' });
    else if (t.dataset.del === 'go') goDelete();
    else if (t.dataset.del === 'cancel') cancelDelete();
    else if (t.dataset.del === 'more' && del) { del.more = { ...del.more, [t.dataset.list]: true }; drawDelete(); }
  });
  delSection.addEventListener('input', (e) => {
    if (del && e.target.matches('input.delname')) { del.typed = e.target.value; drawDelete(); }   // Delete comes on when it matches
  });
  delSection.addEventListener('keydown', (e) => {
    if (!del) return;
    if (e.key === 'Escape') { e.preventDefault(); cancelDelete(); }
    else if (e.key === 'Enter' && e.target.matches('input.delname')) { e.preventDefault(); goDelete(); }
    else if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-del="more"]')) { e.preventDefault(); e.target.click(); }
  });
  vscode.postMessage({ type: 'ready' });
})();
