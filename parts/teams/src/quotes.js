'use strict';
// Teams' own form of a quote: an <attachment id="X"> tag in the body and a messageReference attachment with id X.

const { textWithoutQuote, textToHtml } = require('./html');

const QUOTE_PREVIEW_CHARS = 120;
const EARLIEST_ID_MS = Date.parse('2017-01-01T00:00:00Z');
const DAY_MS = 86400000;

/** A message id is its creation time in milliseconds; the ISO time, or null when the id is not plausibly one. */
function timeOfId(id, now = Date.now()) {
  if (!/^\d{13}$/.test(String(id))) return null;
  const ms = Number(id);
  return ms >= EARLIEST_ID_MS && ms <= now + DAY_MS ? new Date(ms).toISOString() : null;
}

/** The quote a message carries, { id, from, time, text }, or null. */
function quoteOf(m, now = Date.now()) {
  const tag = /<attachment\b[^>]*\bid="([^"]*)"/i.exec((m && m.body && m.body.content) || '');
  if (!tag) return null;
  const id = tag[1];
  const att = ((m && m.attachments) || []).find((a) => a && a.id === id && a.contentType === 'messageReference');
  if (!att) return null;
  let c;
  try { c = JSON.parse(att.content); } catch (_) { return null; }
  if (!c || typeof c !== 'object') return null;
  const s = c.messageSender || {};
  const from = (s.user && s.user.displayName) || (s.application && s.application.displayName) || '';
  const q = { id, from, time: timeOfId(id, now), text: c.messagePreview || '' };
  if (s.user && s.user.id) q.fromId = s.user.id;
  return q;
}

/** The messageReference attachment that quotes `quoted` (a Graph message). */
function quoteAttachment(quoted, tenantId) {
  const from = quoted.from || {};
  const messageSender = from.user
    ? { application: null, device: null, user: { userIdentityType: 'aadUser', tenantId: from.user.tenantId || tenantId, id: from.user.id, displayName: from.user.displayName } }
    : { application: from.application || null, device: null, user: null };
  const messagePreview = textWithoutQuote(quoted.body && quoted.body.content).replace(/\s+/g, ' ').trim().slice(0, QUOTE_PREVIEW_CHARS);
  return { id: quoted.id, contentType: 'messageReference', content: JSON.stringify({ messageId: quoted.id, messagePreview, messageSender }) };
}

/** A reply's body: the tag that points at the quoted message, then the text. */
function quoteBody(quotedId, html) {
  return `<attachment id="${textToHtml(String(quotedId))}"></attachment><p>${html}</p>`;
}

module.exports = { QUOTE_PREVIEW_CHARS, timeOfId, quoteOf, quoteAttachment, quoteBody };
