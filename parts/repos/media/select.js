// Selecting rows on the Repos page (note 101, "Several rows…"): which rows are local, which share a place, and what a
// click or a key does to the selection. Pure; under Node (tests) it is `module.exports`, in the webview `window.GannetSelect`.
(function () {
  'use strict';

  const LOCAL = /^(ws|disk)-(dir|file)$|^checkout-local|^newfolder$/;
  const RENAMABLE = /^(ws|disk)-(dir|file)$/;
  const COPY = /^checkout-local|^newfolder$/;
  const isLocal = (row) => !!row && LOCAL.test(row.contextValue || '');
  const canRename = (row) => !!row && RENAMABLE.test(row.contextValue || '');

  /** A selection: `ids` in the order shown, and the row a Shift range starts from. */
  const EMPTY = { ids: [], anchor: null };

  /**
   * The place a local row is in, which rows may be selected together: a copy's or new folder's own row is a place of its
   * own, `self:<id>`; another local row has its nearest ancestor that is a workspace's tree (a `w:` id with no row), a
   * copy, a new folder, or a repo with one copy. null for a row that isn't local.
   */
  function placeOfRow(id, rows, parents) {
    const row = rows.get(id);
    if (!isLocal(row)) return null;
    if (COPY.test(row.contextValue)) return 'self:' + id;
    const seen = new Set([id]);
    for (let p = parents.get(id); p != null && !seen.has(p); p = parents.get(p)) {
      seen.add(p);
      const r = rows.get(p);
      if (!r) { if (p.startsWith('w:')) return p; continue; }
      if (COPY.test(r.contextValue || '') || /^repo-local/.test(r.contextValue || '')) return p;
    }
    return null;
  }

  /** `ids` that are in `order`, in that order. */
  function inOrder(ids, order) {
    const want = new Set(ids);
    return order.filter((id) => want.has(id));
  }

  /** Whether `id` is strictly under `ancestor`. */
  function isUnder(id, ancestor, parents) {
    const seen = new Set();
    for (let p = parents.get(id); p != null && !seen.has(p); p = parents.get(p)) {
      if (p === ancestor) return true;
      seen.add(p);
    }
    return false;
  }

  /**
   * Where the focus goes when `gone` leave `list` (a section's shown ids): the first row after the last one gone that
   * neither went nor is under one that went; else the last such row before the first gone; else the first gone row's parent.
   */
  function nextFocus(list, gone, parents) {
    const went = new Set(gone);
    const here = list.map((id, i) => [id, i]).filter(([id]) => went.has(id)).map(([, i]) => i);
    const stays = (id) => !went.has(id) && !gone.some((g) => isUnder(id, g, parents));
    if (!here.length) return null;
    const first = Math.min(...here), last = Math.max(...here);
    const after = list.slice(last + 1).find(stays);
    if (after !== undefined) return after;
    const before = list.slice(0, first).filter(stays).pop();
    if (before !== undefined) return before;
    const up = parents.get(list[first]);
    return up == null ? null : up;
  }

  /** Whether `ids` are all workspace lines (`lines`: their ids, w:<path>), which deleting leaves the trees' selection and focus alone. */
  function onlyLines(ids, lines) { return ids.length > 0 && ids.every((id) => lines.includes(id)); }

  const alone = (id) => ({ ids: [id], anchor: id });

  /**
   * A click on `id`: it alone, and it opens; with Shift the local rows from the anchor to it, with Ctrl or Cmd that row
   * in or out, opening nothing. Only inside one place, and on local rows: anything else is a plain click.
   */
  function clickSelect(sel, id, { range = false, toggle = false } = {}, { order, place }) {
    const plain = { sel: alone(id), open: true };
    if (!(range || toggle) || !place(id)) return plain;
    const here = place(id);
    if (range) {
      const a = order.indexOf(sel.anchor), b = order.indexOf(id);
      if (sel.anchor == null || a < 0 || b < 0 || place(sel.anchor) !== here) return plain;
      const [from, to] = a < b ? [a, b] : [b, a];
      return { sel: { ids: order.slice(from, to + 1).filter((x) => place(x) === here), anchor: sel.anchor }, open: false };
    }
    if (sel.ids.some((x) => place(x) !== here)) return plain;
    const ids = sel.ids.includes(id) ? sel.ids.filter((x) => x !== id) : inOrder([...sel.ids, id], order);
    return { sel: { ids, anchor: id }, open: false };
  }

  /**
   * What a key does to the selection on the GitHub tree (`order`, `rows`, `place` are that tree's), or null when it is
   * not the selection's: { delete: ids }, { rename: id }, { sel }, { focus, sel }.
   */
  function treeKey(key, { shift = false, meta = false } = {}, { sel, focus, order, rows, place }) {
    const here = sel.ids.length > 0 && sel.ids.every((id) => order.includes(id));   // a selection in the other section is not this tree's
    if (key === 'Delete' || (key === 'Backspace' && meta)) {
      return here && sel.ids.every((id) => isLocal(rows.get(id))) ? { delete: sel.ids } : null;
    }
    if (key === 'F2') {   // no more than one selected: the selected row, else the focused one
      const id = sel.ids.length === 0 ? focus : here && sel.ids.length === 1 ? sel.ids[0] : null;
      return id != null && order.includes(id) && canRename(rows.get(id)) ? { rename: id } : null;
    }
    if (key === 'Escape') {
      if (!here || sel.ids.length < 2) return null;
      return { sel: alone(sel.ids.includes(focus) ? focus : sel.ids[sel.ids.length - 1]) };
    }
    if (shift && (key === 'ArrowDown' || key === 'ArrowUp')) {
      const i = order.indexOf(focus), next = order[i + (key === 'ArrowDown' ? 1 : -1)];
      if (i < 0 || next === undefined) return null;
      const from = order.includes(sel.anchor) ? sel : { ids: sel.ids, anchor: focus };
      return { focus: next, sel: clickSelect(from, next, { range: true }, { order, place }).sel };
    }
    return null;
  }

  /** The selection when the rows under `parent` are now `rowIds`: a row goes when its chain of parents reaches `parent`
   *  through a child that is not there. The anchor goes with its row; nothing went: `sel` itself. */
  function selAfterRows(sel, parent, rowIds, parents) {
    const goes = (id) => {
      const seen = new Set();
      for (let child = id, p = parents.get(child); p !== undefined && !seen.has(child); child = p, p = parents.get(child)) {
        seen.add(child);
        if (p === parent) return !rowIds.includes(child);
      }
      return false;
    };
    return without(sel, goes);
  }

  /** The selection when `id` is closed: the rows under it go. */
  function selAfterCollapse(sel, id, parents) {
    return without(sel, (x) => isUnder(x, id, parents));
  }

  function without(sel, goes) {
    const ids = sel.ids.filter((id) => !goes(id));
    const anchorGoes = sel.anchor != null && goes(sel.anchor);
    if (ids.length === sel.ids.length && !anchorGoes) return sel;
    return { ids, anchor: anchorGoes ? null : sel.anchor };
  }

  const RENAME_HINT = 'Enter renames · Escape cancels';

  /** What is selected in the rename box when it opens: a folder, or a name with no dot after its first character, all of it; else up to the last dot. */
  function renameRange(name, isDir) {
    const dot = name.lastIndexOf('.');
    return [0, isDir || dot <= 0 ? name.length : dot];
  }

  /** What Enter does in the rename box, `ren` = { name, typed, check, busy }: 'close' (its own name), 'rename' (the check for what is typed now is ok), or null. */
  function renameReady(ren) {
    if (ren.busy) return null;
    if (ren.typed === ren.name) return 'close';
    return ren.check && ren.check.name === ren.typed && ren.check.ok ? 'rename' : null;
  }

  /** A row id after `from` became `to`: `from` itself, or a row under it; anything else as it is. */
  function renamedId(x, from, to) {
    if (x === from) return to;
    return x.startsWith(from + '/') ? to + x.slice(from.length) : x;
  }

  const api = { onlyLines, RENAME_HINT, renameRange, renameReady, renamedId, isLocal, canRename, placeOfRow, EMPTY, clickSelect, treeKey, isUnder, nextFocus, inOrder, selAfterRows, selAfterCollapse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.GannetSelect = api;
})();
