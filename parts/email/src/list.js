'use strict';
// What the Email view shows, with no reading or writing of its own: Needs you from the records, the folders and the
// search from the folders model, the badge, and the rows the page draws. The extension says when to show what.
const { clock, dayClock } = require('./time');
const { fromHim, ruleSubject, isEvent } = require('./rules');
const { tipOf, tldrShape, verdictShape, placeOf } = require('./ahead');
const { dayOf } = require('./counts');

const SHOWN_IN_TOOLTIP = 3;

const senderOf = (r) => (r.from && (r.from.name || r.from.address)) || '';
const subjectOf = (r) => r.subject || '(no subject)';
const time = (r) => Date.parse(r.receivedDateTime);

/**
 * A row for each conversation with a counting record, newest first: a thread is one row, counted once. Its record is the
 * thread's newest that isn't let go, as one that is let go is as if it hadn't come (note 610): its verdict is on that
 * email alone, and an earlier one may still wait for him. Only with each of them let go is the row the newest one's, with
 * `fold` true: out of Needs you. (The name is from the fold at its foot, Not for you, where such rows were until
 * 2026-12-31.)
 * @param {object} o toYou: whether the rule "email to you from a person" is on (note 613); off, only a record that a rule
 *   of his let in makes a row. on: whether the filter is; off, none is let go
 */
function rowsOf(records, { toYou = true, on = false } = {}) {
  const rows = new Map();
  for (const r of records) {
    if (r.state !== 'counting' || !(toYou || byRule(r))) continue;
    const fold = letGo(r, on), had = rows.get(r.conversationId);
    if (!had || (had.fold !== fold ? had.fold : time(r) > time(had))) rows.set(r.conversationId, Object.assign({}, r, { fold }));
  }
  return [...rows.values()].sort((a, b) => time(b) - time(a));
}

function badgeOf(rows) {
  if (!rows.length) return undefined;
  const names = rows.slice(0, SHOWN_IN_TOOLTIP).map((r) => `${senderOf(r)}: ${subjectOf(r)}`).join('; ');
  const more = rows.length > SHOWN_IN_TOOLTIP ? `; and ${rows.length - SHOWN_IN_TOOLTIP} more` : '';
  const head = rows.length === 1 ? '1 email needs you' : `${rows.length} emails need you`;
  return { value: rows.length, tooltip: `${head}: ${names}${more}` };
}

/** Needs you's description: how many need him, when the last check worked, and how many rules' files can't be read. */
function needsYouLine({ lastChecked, retrying, count, unreadable = 0 }) {
  const lead = count > 0 ? `${count} · ` : '';
  const broken = !unreadable ? '' : `; ${unreadable === 1 ? "a rule" : `${unreadable} rules`} can't be read`;
  if (lastChecked == null) return `${lead}Checking…${broken}`;
  return `${lead}Last checked ${clock(lastChecked)}${retrying ? '; retrying' : ''}${broken}`;
}

/** The first place of the sidebar: stable, as the page names it. */
const NEEDS_YOU = { kind: 'needsYou', key: 'needs' };

const person = (r) => (r && r.emailAddress && (r.emailAddress.name || r.emailAddress.address)) || '';
const oneLine = (s) => String(s || '').replace(/\s+/g, ' ');

/** A Needs-you record as the page's row: its id is the thread's, and Clear is there. `tldr`: the tooltip is its TL;DR,
 *  unless it is of another shape (ahead.js's tldrShape: a window of another version may write another). `rules` (key →
 *  rule): a record a rule let in says which, while that rule is still there. */
function recordRow(r, now, { tldr = false, rules = new Map() } = {}) {
  const from = r.from || {};
  const rule = rules.get(r.rule);
  return {
    tip: tldr && tldrShape(r.tldr) ? tipOf(r.tldr, senderOf(r), r.receivedDateTime) : '',
    id: r.conversationId, name: senderOf(r), time: dayClock(r.receivedDateTime, now), subject: subjectOf(r),
    preview: oneLine(r.preview),
    face: { key: from.address || '', name: from.name || '' }, clearable: true, draft: false, emailId: r.id,
    rule: rule ? { key: rule.key, address: rule.address, subject: rule.subject } : null, unconfirmed: !!r.unconfirmed,
  };
}

// His own rule let it in (note 611): no verdict has a say on it.
const byRule = (r) => typeof r.rule === 'string';

/** Whether an email is let go: the filter is `on`, its verdict says no to its own email, it isn't held (Needs me, until
 *  2026-12-31), and no rule of his let it in. */
function letGo(r, on) {
  return !byRule(r) && placeOf({ on, verdict: r.verdict, held: r.held, at: r.receivedDateTime }) === 'fold';
}

/** Whether an email's verdict, of the shape this build keeps, is on that email. */
const isJudged = (r) => verdictShape(r.verdict) && Date.parse(r.verdict.for) === time(r);

/** The newest email of a row's thread that the model let go after the row's own; null with none. Not one that a rule of his
 *  own words let go, which says nothing of the row's. */
function laterOf(row, records, on) {
  return records.filter((r) => r.conversationId === row.conversationId && r.state === 'counting' && time(r) > time(row)
    && letGo(r, on) && r.verdict.kind !== 'yourRule').reduce((a, r) => (!a || time(r) > time(a) ? r : a), null);
}

/**
 * Whether a TL;DR's run is wanted for a row (note 630): its email has none, or one of another shape, as a window of
 * another build may write it. With the filter `on` (note 610), unless a rule he made with a click let it in, also while no
 * run has judged that email, and once more when a `later` one (laterOf) was let go that the run which judged it hadn't
 * read: that one may have settled what this one asks ("Ben approved it").
 */
function wantsRun(r, later, on) {
  if (!tldrShape(r.tldr)) return true;
  return on && !byRule(r) && (!isJudged(r) || (!!later && Date.parse(r.tldr.to) < time(later)));
}

/**
 * The counts of Needs you (note 610), as [name, key] pairs, the key the email's id: `email.toYou.in` for each of
 * `records` (counts.js keeps a key once a day, so a thread counts `in` on each day it is drawn); with `on` (the filter),
 * the verdict on the record's own email as `email.toYou.down.<kind>` (it asks nothing) or `email.toYou.up` (else), only
 * on the day it was made (`today`, as counts.js's dayOf), so once for each verdict (Ruling 14); no verdict, or one of
 * another email or shape, nothing. So an email that is let go while an earlier one has its thread's row counts no `down`:
 * it is no record of these. A record a rule let in counts `email.toYou.rule.in`, `email.toYou.rule.unconfirmed` when its
 * sender wasn't confirmed, and no verdict. Then, for each record of `before` (the records of last time; null: none) not
 * among them now, `email.toYou.cleared.<fold|up>` or `email.toYou.answered.<fold|up>` by its current state in `byId`,
 * where it was: out of Needs you (`fold`), or in it; else nothing.
 * @param {Array|null} before
 * @param {Array} records the rows' records now (rowsOf), each with `fold`, those out of Needs you too
 * @param {Map<string, object>} byId email id → its current record, in any state
 * @param {{ on?: boolean, today?: string }} o today: 'YYYY-MM-DD', the day the counts are added to
 */
function countsOf(before, records, byId, { on = false, today = null } = {}) {
  const out = [];
  for (const r of records) {
    out.push(['email.toYou.in', r.id]);
    if (byRule(r)) {
      out.push(['email.toYou.rule.in', r.id]);
      if (r.unconfirmed) out.push(['email.toYou.rule.unconfirmed', r.id]);
      continue;
    }
    const v = r.verdict;
    if (!on || !isJudged(r) || dayOf(Date.parse(v.at)) !== today) continue;
    const by = v.by === 'codex' ? '.codex' : '';   // the model that judged, when it was Codex
    out.push([v.asks === false ? `email.toYou${by}.down.${v.kind}` : `email.toYou${by}.up`, r.id]);
  }
  if (!before) return out;
  const drawn = new Set(records.map((r) => r.id));
  for (const r of before) {
    const cur = byId.get(r.id);
    if (drawn.has(r.id) || !cur) continue;
    if (cur.state === 'cleared' || cur.state === 'answered') out.push([`email.toYou.${cur.state}.${r.fold ? 'fold' : 'up'}`, r.id]);
  }
  return out;
}

/** A folder's or the search's message as the page's row. His own and a draft name who they go to. `ruleable` (its
 *  email is in the Inbox): the row has Needs me, with what a rule would keep, unless it is his, a draft, a meeting's or
 *  from no address. */
function messageRow(m, { mine, now, hide = (t) => t, ruleable = false }) {
  const yours = !!m.isDraft || fromHim(m, mine);
  let name = person(m.from);
  if (yours) {
    const to = m.toRecipients || [];
    name = to.length ? `To: ${person(to[0])}${to.length > 1 ? `, +${to.length - 1}` : ''}` : 'To: (no recipients)';
  }
  const who = (yours ? (m.toRecipients || [])[0] : m.from) || {};
  const ea = who.emailAddress || {};
  const address = m.from && m.from.emailAddress && m.from.emailAddress.address;
  const needsMe = !!(ruleable && !yours && !isEvent(m) && address);
  return {
    id: m.conversationId || m.id, name, time: dayClock(m.receivedDateTime, now), subject: hide(String(m.subject || '')) || '(no subject)',
    preview: oneLine(hide(String(m.bodyPreview || ''))), face: { key: ea.address || '', name: ea.name || '' }, clearable: false, draft: !!m.isDraft,
    emailId: m.id, needsMe, ...(needsMe ? { ruleOf: { address, subject: ruleSubject(m.subject, hide) } } : {}),
  };
}

module.exports = { rowsOf, badgeOf, needsYouLine, NEEDS_YOU, recordRow, isJudged, laterOf, wantsRun, countsOf, messageRow };
