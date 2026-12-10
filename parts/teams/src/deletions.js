'use strict';
// Which deleted messages a tab keeps: Teams empties a deleted message and drops its sender, so one that kept nothing is
// hidden, and one the tab already holds is never lost.

const real = (m) => m && (m.messageType || 'message') === 'message';
const byTime = (a, b) => Date.parse(a.createdDateTime) - Date.parse(b.createdDateTime);

/** True when the message names a person or an app as its sender. */
function hasSender(m) {
  return !!(m && m.from && (m.from.user || m.from.application));
}

/**
 * The copy of `m` the tab holds, or null when it stays hidden. `held` is the tab's own copy, if it has one.
 * A post's replies go through the same rule, each against the held reply of the same id, and come out oldest first.
 */
function keepShown(m, held) {
  if (!real(m)) return null;
  let out = m;
  if (m.deletedDateTime && !hasSender(m) && hasSender(held)) out = Object.assign({}, out, { from: held.from });
  if (Array.isArray(m.replies)) {
    const heldReplies = new Map(((held && held.replies) || []).map((r) => [r.id, r]));
    const replies = m.replies.map((r) => keepShown(r, heldReplies.get(r.id))).filter(Boolean).sort(byTime);
    out = Object.assign({}, out, { replies });
  }
  if (held || !m.deletedDateTime || hasSender(out)) return out;
  return Array.isArray(m.replies) && m.replies.some((r) => real(r) && !r.deletedDateTime) ? out : null;
}

module.exports = { hasSender, keepShown };
