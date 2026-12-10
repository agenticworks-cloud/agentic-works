'use strict';
// Which rows stand for a path on this machine, and the place each one is in. Rows in one place can be acted on
// together; a row with no place (a GitHub repo, an owner) is not local at all.

const PLACE_KINDS = ['wsRoot', 'checkout', 'newFolder', 'repo'];

/** { id, path, place } for a row that stands for a path on this machine, or null. */
function localOf(store, id, checkouts) {
  const node = store.node(id);
  if (!node) return null;
  switch (node.kind) {
    case 'checkout': return { id, path: node.checkout.path, place: 'self:' + id };
    case 'newFolder': return { id, path: node.rec.path, place: 'self:' + id };
    case 'repo': {
      const copies = checkouts(node.repo);
      // `stays`: the repo's row is still there when its copy goes, drawn as only on GitHub
      return copies.length === 1 ? { id, path: copies[0].path, place: 'self:' + id, stays: true } : null;
    }
    case 'disk': {
      for (let p = store.parentOf(id); p; p = store.parentOf(p)) {
        const n = store.node(p);
        if (n && PLACE_KINDS.includes(n.kind)) return { id, path: node.path, place: p };
      }
      return null;
    }
    default: return null;
  }
}

/**
 * The local rows for a set of row ids: { items }, or { refused } when they can't be acted on together, or null
 * when the ids don't fit the drawn tree (the tree is being drawn again).
 */
function rowsOf(store, ids, checkouts) {
  if (!Array.isArray(ids) || ids.length === 0 || !ids.every((id) => typeof id === 'string')) return null;
  if (!ids.every((id) => store.node(id))) return null;
  const items = ids.map((id) => localOf(store, id, checkouts));
  if (items.some((r) => !r)) return { refused: 'one of them is not on this machine' };
  if (new Set(items.map((r) => r.place)).size > 1) return { refused: 'the rows are in more than one place' };
  return { items };
}

module.exports = { localOf, rowsOf };
