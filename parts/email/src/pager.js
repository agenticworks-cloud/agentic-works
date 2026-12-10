'use strict';
// Threads from pages of emails: Graph gives emails newest first, a list shows one row per conversation.

/**
 * `fetchPage(next)` answers `{ messages, next }`, called with `undefined` first and then with the `next` it
 * returned (`null` after the last page). `take(n)` gives up to n rows, each the first email seen of a
 * conversation not given before, and says whether anything is left. A take that rejects changes nothing.
 */
function createPager(fetchPage) {
  let kept = [];
  let next;
  let started = false;
  let seen = new Set();

  const noPageLeft = (s) => s.started && s.next === null;

  return {
    async take(n) {
      const s = { kept: kept.slice(), next, started, seen: new Set(seen) };
      const rows = [];
      while (rows.length < n) {
        if (s.kept.length === 0) {
          if (noPageLeft(s)) break;
          const page = await fetchPage(s.next);
          s.kept = page.messages.slice();
          s.next = page.next;
          s.started = true;
          continue;
        }
        const message = s.kept.shift();
        if (s.seen.has(message.conversationId)) continue;
        s.seen.add(message.conversationId);
        rows.push(message);
      }
      kept = s.kept;
      next = s.next;
      started = s.started;
      seen = s.seen;
      const done = noPageLeft(s) && s.kept.every((m) => s.seen.has(m.conversationId));
      return { rows, done };
    },
  };
}

module.exports = { createPager };
