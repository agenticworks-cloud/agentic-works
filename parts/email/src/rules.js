'use strict';
// Which emails count (note 117): the rules for checks 2 and 3, as pure functions over Graph's message shape. The
// check reads sender and type first and the headers last, since the headers cost a Graph call for each message.

const AUTOMATED_PARTS = ['noreply', 'no-reply', 'donotreply', 'do-not-reply'];
const AUTOMATED_NAMES = new Set(['notification', 'notifications', 'mailer-daemon', 'postmaster', 'bounce']);
const EVENT_TYPES = new Set(['#microsoft.graph.eventMessage', '#microsoft.graph.eventMessageRequest',
  '#microsoft.graph.eventMessageResponse']);
const BULK_PRECEDENCE = new Set(['bulk', 'list', 'junk']);

const addressOf = (recipient) => {
  const a = recipient && recipient.emailAddress && recipient.emailAddress.address;
  return typeof a === 'string' ? a.toLowerCase() : '';
};

// The subject as shown: leading RE:, FW: and Fwd: (any case, any number, spaces or none) dropped.
function cleanSubject(subject) {
  const cleaned = String(subject == null ? '' : subject).replace(/^(?:\s*(?:re|fwd?)\s*:)+/i, '').trim();
  return cleaned || '(no subject)';
}

// Only the local part is read: a noreply domain says nothing about who wrote the mail.
function senderIsAutomated(address) {
  if (typeof address !== 'string') return false;
  const at = address.lastIndexOf('@');
  const local = (at < 0 ? address : address.slice(0, at)).toLowerCase();
  if (!local) return false;
  return AUTOMATED_NAMES.has(local) || AUTOMATED_PARTS.some((p) => local.includes(p));
}

function headersAutomated(headers) {
  for (const h of Array.isArray(headers) ? headers : []) {
    if (!h || typeof h.name !== 'string') continue;
    const name = h.name.trim().toLowerCase();
    const value = String(h.value == null ? '' : h.value).trim().toLowerCase();
    if (name === 'auto-submitted' && value !== 'no') return true;
    if (name === 'list-id' || name === 'list-unsubscribe') return true;
    if (name === 'precedence' && BULK_PRECEDENCE.has(value)) return true;
  }
  return false;
}

const isEvent = (message) => !!message && EVENT_TYPES.has(message['@odata.type']);

// `headers` is [] when they have not been read yet.
const isAutomated = (message, headers) => !!message &&
  (senderIsAutomated(addressOf(message.from)) || isEvent(message) || headersAutomated(headers));

// Only To counts: CC alone, or a list in To without him, is not to him.
const toHim = (message, addresses) => !!message && Array.isArray(message.toRecipients) &&
  message.toRecipients.some((r) => addresses.has(addressOf(r)));

const fromHim = (message, addresses) => !!message && addresses.has(addressOf(message.from));

/** `messages` from a person (an address that isn't an automated sender's or his own) with one of his addresses `mine`
 *  (a Set) in CC and none in To: the daily CC count's (note 132). Each is `{ id, conversationId }`. */
function ccOnly(messages, mine) {
  const found = [];
  for (const m of Array.isArray(messages) ? messages : []) {
    const sender = m && addressOf(m.from);
    if (!sender || senderIsAutomated(sender) || fromHim(m, mine) || toHim(m, mine)) continue;
    if (Array.isArray(m.ccRecipients) && m.ccRecipients.some((r) => mine.has(addressOf(r)))) {
      found.push({ id: m.id, conversationId: m.conversationId });
    }
  }
  return found;
}

module.exports = { cleanSubject, senderIsAutomated, headersAutomated, isEvent, isAutomated, toHim, fromHim, ccOnly };
