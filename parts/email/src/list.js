'use strict';
// What the Email view shows, with no reading or writing of its own: Needs you from the records, the folders and the
// search from the folders model, the badge, and the rows the page draws. The extension says when to show what.
const { clock, dayClock } = require('./time');
const { fromHim } = require('./rules');
const { tipOf, tldrShape } = require('./ahead');

const SHOWN_IN_TOOLTIP = 3;

const senderOf = (r) => (r.from && (r.from.name || r.from.address)) || '';
const subjectOf = (r) => r.subject || '(no subject)';
const time = (r) => Date.parse(r.receivedDateTime);

/** The newest counting record of each conversation, newest first: a thread is one row, counted once. */
function rowsOf(records) {
  const newest = new Map();
  for (const r of records) {
    if (r.state !== 'counting') continue;
    const seen = newest.get(r.conversationId);
    if (!seen || time(r) > time(seen)) newest.set(r.conversationId, r);
  }
  return [...newest.values()].sort((a, b) => time(b) - time(a));
}

function badgeOf(rows) {
  if (!rows.length) return undefined;
  const names = rows.slice(0, SHOWN_IN_TOOLTIP).map((r) => `${senderOf(r)}: ${subjectOf(r)}`).join('; ');
  const more = rows.length > SHOWN_IN_TOOLTIP ? `; and ${rows.length - SHOWN_IN_TOOLTIP} more` : '';
  const head = rows.length === 1 ? '1 email needs you' : `${rows.length} emails need you`;
  return { value: rows.length, tooltip: `${head}: ${names}${more}` };
}

/** Needs you's description: how many need him, then when the last check worked. */
function needsYouLine({ lastChecked, retrying, count }) {
  const lead = count > 0 ? `${count} · ` : '';
  if (lastChecked == null) return `${lead}Checking…`;
  return `${lead}Last checked ${clock(lastChecked)}${retrying ? '; retrying' : ''}`;
}

/** The first place of the sidebar: stable, as the page names it. */
const NEEDS_YOU = { kind: 'needsYou', key: 'needs' };

const person = (r) => (r && r.emailAddress && (r.emailAddress.name || r.emailAddress.address)) || '';
const oneLine = (s) => String(s || '').replace(/\s+/g, ' ');

/** A Needs-you record as the page's row: its id is the thread's, and Clear is there. `tldr`: the tooltip is its TL;DR,
 *  unless it is of another shape (ahead.js's tldrShape: a window of another version may write another). */
function recordRow(r, now, { tldr = false } = {}) {
  const from = r.from || {};
  return {
    tip: tldr && tldrShape(r.tldr) ? tipOf(r.tldr, senderOf(r), r.receivedDateTime) : '',
    id: r.conversationId, name: senderOf(r), time: dayClock(r.receivedDateTime, now), subject: subjectOf(r), preview: oneLine(r.preview),
    face: { key: from.address || '', name: from.name || '' }, clearable: true, draft: false,
  };
}

/** A folder's or the search's message as the page's row. His own and a draft name who they go to. */
function messageRow(m, { mine, now, hide = (t) => t }) {
  const yours = !!m.isDraft || fromHim(m, mine);
  let name = person(m.from);
  if (yours) {
    const to = m.toRecipients || [];
    name = to.length ? `To: ${person(to[0])}${to.length > 1 ? `, +${to.length - 1}` : ''}` : 'To: (no recipients)';
  }
  const who = (yours ? (m.toRecipients || [])[0] : m.from) || {};
  const ea = who.emailAddress || {};
  return {
    id: m.conversationId || m.id, name, time: dayClock(m.receivedDateTime, now), subject: hide(String(m.subject || '')) || '(no subject)',
    preview: oneLine(hide(String(m.bodyPreview || ''))), face: { key: ea.address || '', name: ea.name || '' }, clearable: false, draft: !!m.isDraft,
  };
}

module.exports = { rowsOf, badgeOf, needsYouLine, NEEDS_YOU, recordRow, messageRow };
