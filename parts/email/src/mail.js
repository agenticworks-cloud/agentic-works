'use strict';
// What Email asks of the mailbox, through graph.js: the Inbox's changes, Sent Items, a thread, his addresses, a reply.
// Errors from the sign-in (SignInNeeded, Offline) pass through unchanged; they are told apart by `name`.

/** The delta link is no longer accepted: start again from a time. */
class DeltaExpired extends Error { constructor() { super('The delta link has expired'); this.name = 'DeltaExpired'; } }

const DELTA_FIELDS = 'id,conversationId,receivedDateTime,from,toRecipients,subject,bodyPreview,webLink';
const SENT_FIELDS = 'id,conversationId,sentDateTime';
const THREAD_FIELDS = 'id,conversationId,receivedDateTime,sentDateTime,from,toRecipients,ccRecipients,replyTo,subject,uniqueBody,hasAttachments,webLink,parentFolderId';
const ROW_FIELDS = DELTA_FIELDS + ',sentDateTime,parentFolderId,isDraft';
const ATTACHMENT_FIELDS = 'name,size,isInline';

/** Outlook's own folders, by the names Graph knows them. */
const WELL_KNOWN = ['inbox', 'sentitems', 'drafts', 'archive', 'deleteditems', 'junkemail'];
const THREAD_MAX = 300;
const THREAD_PAGE = 100;
const ROWS_PAGE = 50;
/** How long the folders inside Deleted Items and Junk Email are kept. */
const KINDS_FRESH_MS = 120000;
const FOLDER_FIELDS = 'id,displayName,childFolderCount';

const enc = encodeURIComponent;
/** A value inside an OData string literal: quotes doubled, then percent-encoded for the URL. */
const lit = (s) => enc(String(s).replace(/'/g, "''"));
/** A filter on Outlook's sorting of the Inbox, up to its value, after the always-true date Microsoft asks for first
 *  when it sorts by date (threadOf). */
const SORTED_AS = enc("receivedDateTime ge 1900-01-01T00:00:00Z and inferenceClassification eq '");

function createMail({ graph, now = Date.now }) {
  async function inboxDelta(from) {
    let next = from.deltaLink || `/me/mailFolders/inbox/messages/delta?$filter=${enc('receivedDateTime ge ' + from.since)}&$select=${DELTA_FIELDS}`;
    const changed = []; const removed = [];
    try {
      while (next) {
        const page = await graph.get(next);
        for (const m of (page && page.value) || []) (m['@removed'] ? removed.push(m.id) : changed.push(m));
        if (page && page['@odata.deltaLink']) return { changed, removed, deltaLink: page['@odata.deltaLink'] };
        next = page && page['@odata.nextLink'];
      }
    } catch (e) {
      if (e && e.name === 'GraphError' && (e.status === 410 || String(e.code).toLowerCase() === 'syncstatenotfound')) throw new DeltaExpired();
      throw e;
    }
    throw new Error('The delta ended without a delta link');
  }

  async function headers(id) {
    const m = await graph.get(`/me/messages/${enc(id)}?$select=internetMessageHeaders`);
    return (m && m.internetMessageHeaders) || [];
  }

  const sentSince = (iso) => graph.getAll(`/me/mailFolders/sentitems/messages?$filter=${enc('sentDateTime ge ' + iso)}&$select=${SENT_FIELDS}`);

  const isNotFound = (e) => e && e.name === 'GraphError' && e.status === 404;
  const folderRow = (f) => ({ id: f.id, name: f.displayName, childCount: f.childFolderCount || 0 });

  let known = null;
  /** Outlook's folders by their names, `{ inbox: id, ... }`, read one after another, as Outlook allows an app only a
   *  few requests at once on a mailbox; one he hasn't got is left out. Kept once it has worked. */
  async function wellKnown() {
    if (known) return known;
    const found = {};
    for (const name of WELL_KNOWN) {
      try {
        found[name] = (await graph.get(`/me/mailFolders/${name}?$select=id`)).id;
      } catch (e) { if (!isNotFound(e)) throw e; }
    }
    return (known = found);
  }

  const folderList = async (path) => (await graph.getAll(`${path}?$select=${FOLDER_FIELDS}&$top=100`)).map(folderRow);
  const topFolders = () => folderList('/me/mailFolders');
  const childFolders = (id) => folderList(`/me/mailFolders/${enc(id)}/childFolders`);
  const folderName = async (id) => (await graph.get(`/me/mailFolders/${enc(id)}?$select=displayName`)).displayName;

  async function pageOf(first, next) {
    const page = await graph.get(next || first);
    return { messages: (page && page.value) || [], next: (page && page['@odata.nextLink']) || null };
  }
  /** A page of a folder's emails, newest first; with `focus` ('focused' or 'other'), only those Outlook sorted so in
   *  the Inbox (SORTED_AS). */
  const folderPage = (folderId, next, focus) => {
    const only = focus ? `$filter=${SORTED_AS}${lit(focus)}${enc("'")}&` : '';
    const rows = `$select=${ROW_FIELDS}&$orderby=receivedDateTime desc&$top=${ROWS_PAGE}`;
    return pageOf(`/me/mailFolders/${enc(folderId)}/messages?${only}${rows}`, next);
  };
  const searchPage = (words, next) => pageOf(`/me/messages?$search=${enc('"' + String(words).replace(/[\\"]/g, '\\$&') + '"')}&$select=${ROW_FIELDS}&$top=${ROWS_PAGE}`, next);

  // Which folders hold deleted, junk and draft emails: the three, and every folder inside the first two, at any depth,
  // read one after another.
  let kinds = null;
  async function insideOf(root) {
    const ids = new Set([root.id]);
    const todo = root.childCount ? [root.id] : [];
    while (todo.length) {
      for (const f of await childFolders(todo.shift())) { ids.add(f.id); if (f.childCount > 0) todo.push(f.id); }
    }
    return ids;
  }
  async function folderKinds() {
    if (kinds && now() - kinds.at < KINDS_FRESH_MS) return kinds;
    const root = async (name) => {
      try { const f = await graph.get(`/me/mailFolders/${name}?$select=id,childFolderCount`); return { id: f.id, childCount: f.childFolderCount || 0 }; } catch (e) { if (isNotFound(e)) return null; throw e; }
    };
    const del = await root('deleteditems');
    const junk = await root('junkemail');
    const drafts = await root('drafts');
    const deleted = del ? await insideOf(del) : new Set();
    const junked = junk ? await insideOf(junk) : new Set();
    return (kinds = { at: now(), deleted, junk: junked, drafts: drafts ? drafts.id : null });
  }

  // An inline attachment is a picture in the message's body (a logo, a signature), not a file sent with it: it is left out.
  // Microsoft refuses an $orderby whose property isn't first in $filter, hence the always-true first term.
  /** The newest 300 emails of a conversation outside Drafts, oldest first; `older` when there are more. */
  async function threadOf(conversationId) {
    const k = await folderKinds();
    const kept = [];
    let next = `/me/messages?$filter=${enc('receivedDateTime ge 1900-01-01T00:00:00Z and conversationId eq \'')}${lit(conversationId)}${enc("'")}&$orderby=${enc('receivedDateTime desc')}&$select=${THREAD_FIELDS}&$expand=attachments($select=${ATTACHMENT_FIELDS})&$top=${THREAD_PAGE}`;
    while (next && kept.length <= THREAD_MAX) {
      const page = await graph.get(next, { text: true });
      for (const m of (page && page.value) || []) if (m.parentFolderId !== k.drafts) kept.push(m);
      next = page && page['@odata.nextLink'];
    }
    const messages = kept.slice(0, THREAD_MAX);
    for (const m of messages) {
      if (Array.isArray(m.attachments)) m.attachments = m.attachments.filter((a) => !(a && a.isInline));
      if (k.deleted.has(m.parentFolderId)) m.folder = 'deleted';
      else if (k.junk.has(m.parentFolderId)) m.folder = 'junk';
    }
    messages.sort((a, b) => String(a.receivedDateTime).localeCompare(String(b.receivedDateTime)));
    return { messages, older: kept.length > THREAD_MAX };
  }
  const thread = async (conversationId) => (await threadOf(conversationId)).messages;

  /** `beforePost()` runs just before the POST leaves (graph.js): false, and nothing is posted. */
  async function reply(id, { all, html, beforePost }) {
    await graph.post(`/me/messages/${enc(id)}/${all ? 'replyAll' : 'reply'}`, { comment: html }, { beforePost });
  }

  async function me() {
    const p = (await graph.get('/me?$select=mail,userPrincipalName,proxyAddresses')) || {};
    const own = (p.proxyAddresses || []).filter((a) => /^smtp:/i.test(a)).map((a) => a.slice(5));
    return [...new Set([p.mail, p.userPrincipalName, ...own].filter(Boolean).map((a) => a.toLowerCase()))];
  }

  return { me, inboxDelta, headers, sentSince, wellKnown, topFolders, childFolders, folderName, folderPage, searchPage, threadOf, thread, reply };
}

module.exports = { createMail, DeltaExpired, DELTA_FIELDS, SENT_FIELDS, THREAD_FIELDS, ROW_FIELDS, WELL_KNOWN };
