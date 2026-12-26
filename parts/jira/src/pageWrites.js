'use strict';
// The safety layer for every Confluence page save and comment: one pending write per page, the page version
// as the conflict check, read-back after a timeout, and never a second send of the same write.
// Same rules as writes.js (410's Jira writer), which supplies the shared guard.
const { sameAdf } = require('./adf');
const { makeGuard, fail } = require('./writes');

const conflict = () => fail('conflict', 'Changed in Confluence since you opened it');
const is409 = (e) => !!e && e.name === 'JiraError' && e.status === 409;

function createPageWriter({ confluence, meId, now }) {
  const { busy, exclusive, guarded, add } = makeGuard({ product: 'Confluence', noun: 'page', now });
  const run = (pageId, spec) => exclusive(pageId, () => guarded({ map: (e) => (is409(e) ? conflict() : null), ...spec }));
  /** What the guard's `add` asks of one: whether it is his, with these words, and when it was made. */
  const asks = (adf) => ({ his: (c) => c.authorId === meId && sameAdf(c.adf, adf), at: (c) => c.createdAt });

  return {
    pending: (pageId) => busy.has(pageId),

    // No pre-read: the version number is the conflict check (a stale base gets a 409).
    savePage(pageId, { title, adf, baseVersion }) {
      const next = baseVersion + 1;
      return run(pageId, {
        send: () => confluence.updatePage(pageId, { title, adf, version: next }),
        verify: async () => {
          // Read version `next` by number, never "latest": someone else may have saved after us.
          const v = await confluence.pageVersion(pageId, next);
          if (!v || v.authorId !== meId) return null;
          const at = await confluence.pageAt(pageId, next);
          return at.title === title && sameAdf(at.adf, adf) ? { ok: true, value: { version: next } } : null;
        },
        done: (page) => ({ ok: true, value: { version: (page && page.version && page.version.number) || next } }),
      });
    },

    addComment: (pageId, adf, since) => add(pageId, {
      ...asks(adf), since, those: () => confluence.footerComments(pageId), send: () => confluence.addFooterComment(pageId, adf),
    }),

    reply: (pageId, parentId, kind, adf, since) => add(pageId, {
      ...asks(adf), since, send: () => confluence.reply(parentId, kind, adf),
      those: async () => {
        const list = await (kind === 'inline' ? confluence.inlineComments(pageId) : confluence.footerComments(pageId));
        return (list.find((c) => c.id === parentId) || { replies: [] }).replies;
      },
    }),

    editComment(pageId, id, kind, adf, baseVersion, loadedAdf) {
      return run(pageId, {
        pre: async () => {
          const c = await confluence.comment(id, kind);
          if (c.authorId !== meId) return fail('rejected', 'You can only edit your own comments');
          return sameAdf(c.adf, loadedAdf) ? null : conflict();
        },
        send: () => confluence.editComment(id, kind, adf, baseVersion + 1),
        verify: async () => { const c = await confluence.comment(id, kind); return sameAdf(c.adf, adf) ? { ok: true, value: c } : null; },
        done: (c) => ({ ok: true, value: c }),
      });
    },
  };
}

module.exports = { createPageWriter };
