'use strict';
// "Needs you" (design note 121): which chats are waiting on Sean. Pure functions only: the poller gathers the facts,
// the store keeps the records, and these decide what is a fact, how records merge and which of them are rows.
const { htmlToText } = require('./html');
const { tipOf, tldrShape, VERDICT_KINDS, verdictShape, placeOf } = require('./ahead');
const { faceOf, facesOf, isMeeting, first, chatName, mentionsUser, PREVIEW_CHARS } = require('./model');
const { dayOf } = require('./counts');

const LOOK_BACK_MS = 7 * 24 * 3600 * 1000;
const TIP_CHARS = 1000;
const GONE_MAX = 50;
const BADGE_NAMES = 3;

const ms = (iso) => Date.parse(iso);
const defined = (v) => v !== undefined;
// the later of two ISO times; null is the earliest of all
const later = (a, b) => (!a ? b || null : !b ? a : ms(b) >= ms(a) ? b : a);
const newest = (list, time) => list.reduce((best, x) => (!best || ms(time(x)) > ms(time(best)) ? x : best), null);
// a message after `ref` (null: nothing to be after)
const after = (fact, ref) => !!fact && (!ref || ms(fact.time) > ms(ref));
const isDeleted = (m) => !!(m.deletedDateTime || m.isDeleted);

/** A message from a person: a user, not an app or a system event, and not deleted. */
function fromPerson(m) {
  return !!(m && m.from && m.from.user && m.from.user.id && !m.from.application
    && (!m.messageType || m.messageType === 'message') && !isDeleted(m));
}

/** What the rows and the tooltip need of one message. `extra` adds keys such as `postId`. */
function factOf(m, extra, hide = (t) => t) {
  // hidden before either cut, so no piece of a secret is left at a cut's edge (note 123)
  const text = hide(htmlToText(m.body && m.body.content));
  return Object.assign({
    id: m.id,
    time: m.createdDateTime,
    from: (m.from && m.from.user && m.from.user.displayName) || '',
  }, cuts(text), extra);
}

/** A message's hidden full text as a fact keeps it: the row's short text, and the tooltip's longer one. */
function cuts(text) {
  return { text: text.replace(/\s+/g, ' ').trim().slice(0, PREVIEW_CHARS), tip: text.slice(0, TIP_CHARS) };
}

/**
 * A record stored before its texts were hidden, hidden now: the name, and each fact rebuilt from its hidden tip (which
 * usually holds the whole message, so a key the old 80-character text cut in two is found there); a fact with no tip
 * keeps its hidden text. A key cut at the tip's own edge stays cut.
 */
function hideRecord(r, hide) {
  const out = Object.assign({}, r);
  if (typeof r.name === 'string') out.name = hide(r.name);
  for (const k of ['theirs', 'mention']) {
    const f = r[k];
    if (!f || typeof f !== 'object') continue;
    out[k] = typeof f.tip === 'string' && f.tip ? Object.assign({}, f, cuts(hide(f.tip))) : Object.assign({}, f, { text: hide(String(f.text || '')) });
  }
  return out;
}

/** What the chat list alone says about a chat (no message fetch). Keys with nothing to say are left out. */
function listFacts(chat, meId, since, hide = (t) => t) {
  const out = {
    key: 'chat:' + chat.id,
    kind: chat.chatType === 'oneOnOne' ? 'oneOnOne' : 'group', // meeting chats are groups
    id: chat.id,
    name: hide(chatName(chat, meId)),
    face: faceOf(chat, meId),
    faces: facesOf(chat, meId),
    meeting: isMeeting(chat),
    hidden: !!(chat.viewpoint && chat.viewpoint.isHidden),
  };
  const read = chat.viewpoint && chat.viewpoint.lastMessageReadDateTime;
  if (read) out.read = read;
  const p = chat.lastMessagePreview;
  if (out.kind === 'oneOnOne' && fromPerson(p)) {
    // the preview alone says who spoke last in a one-to-one, so no message fetch is needed
    if (p.from.user.id === meId) out.mine = p.createdDateTime;
    else if (ms(p.createdDateTime) >= since) out.theirs = factOf(p, undefined, hide);
  }
  return out;
}

/** The facts in a fetched batch of messages, in any order. */
function messageFacts(messages, meId, since, hide = (t) => t) {
  const people = messages.filter(fromPerson);
  const time = (m) => m.createdDateTime;
  const theirs = people.filter((m) => m.from.user.id !== meId && ms(m.createdDateTime) >= since);
  const t = newest(theirs, time);
  const mn = newest(theirs.filter((m) => mentionsUser(m, meId)), time);
  const mine = newest(people.filter((m) => m.from.user.id === meId), time);
  const judged = newest(messages.filter((m) => m && m.createdDateTime), time);
  return {
    theirs: t && factOf(t, undefined, hide),
    mention: mn && factOf(mn, undefined, hide),
    mine: mine ? mine.createdDateTime : null,
    judged: judged ? judged.createdDateTime : null,
    gone: messages.filter(isDeleted).map((m) => m.id),
  };
}

/** Whether a chat's messages must be fetched to judge it: it changed since last judged, and the list can't tell. */
function needsRead(chat, stored, since) {
  if (chat.viewpoint && chat.viewpoint.isHidden) return false;
  const p = chat.lastMessagePreview;
  if (!p || !p.createdDateTime) return false;
  // A deleted last message stays the preview with its id and time, so nothing newer would read the chat again: it is
  // read while that message still keeps one of the record's facts, at each poll until a read works
  if (isDeleted(p) && stored && [stored.theirs, stored.mention].some((f) => f && f.id === p.id)) return true;
  if (chat.chatType === 'oneOnOne' && fromPerson(p)) return false;
  const judged = stored && stored.judged;
  return judged ? ms(p.createdDateTime) > ms(judged) : ms(p.createdDateTime) >= since;
}

/**
 * Fold what was just learned into the stored record, so an older view can never undo a newer one. The stored record's
 * other keys stay, in their order: editors on different versions share the folder, so a key a later build added must
 * outlive this build's writes, and a put that changes nothing must still write nothing.
 */
function merge(stored, incoming) {
  const s = stored || {};
  const gone = (s.gone || []).concat((incoming.gone || []).filter((id) => !(s.gone || []).includes(id))).slice(-GONE_MAX);
  const pick = (k) => {
    const facts = [s[k], incoming[k]].filter((f) => f && !gone.includes(f.id));
    // on a tie the incoming one wins, so an edited message shows its new text
    return facts.reduce((a, f) => (!a || ms(f.time) >= ms(a.time) ? f : a), null);
  };
  const keep = (k) => (defined(incoming[k]) ? incoming[k] : defined(s[k]) ? s[k] : null);
  // the TL;DR that reaches the later message wins, a tie giving the incoming; with neither, no key is added. One not of
  // this build's shape (tldrShape: its `to` an ISO time) loses to any that is: a `to` that doesn't parse would win
  // every later merge, since nothing is later than NaN
  const rank = (t) => (tldrShape(t) ? ms(t.to) : -Infinity);
  const tl = [s.tldr, incoming.tldr].filter(Boolean).reduce((a, t) => (!a || rank(t) >= rank(a) ? t : a), null);
  // the verdict on the later message wins, then the later made, a tie giving the incoming; one that fails verdictShape
  // loses to any that passes (note 132)
  const vrank = (v) => (verdictShape(v) ? [ms(v.for), ms(v.at)] : [-Infinity, -Infinity]);
  const vnot = (a, b) => (a[0] !== b[0] ? a[0] < b[0] : a[1] < b[1]);   // a ranks below b
  const vd = [s.verdict, incoming.verdict].filter(Boolean)
    .reduce((a, v) => (!a || !vnot(vrank(v), vrank(a)) ? v : a), null);
  const held = later(s.held, incoming.held);
  return Object.assign({}, s, {
    key: keep('key'), kind: keep('kind'), id: keep('id'), teamId: keep('teamId'), name: keep('name'), face: keep('face'), faces: keep('faces'), meeting: keep('meeting'), hidden: keep('hidden'),
    theirs: pick('theirs'), mention: pick('mention'),
    mine: later(s.mine, incoming.mine), read: later(s.read, incoming.read), judged: later(s.judged, incoming.judged), cleared: later(s.cleared, incoming.cleared),
    gone,
  }, tl ? { tldr: tl } : null, vd ? { verdict: vd } : null, held ? { held } : null);
}

/** Why a record is a row: { reason, message }, or null when it is not. */
function reasonOf(r, { mentionsOnly, channelsOn }) {
  if (r.hidden) return null;
  const since = later(r.mine, r.cleared);
  if (r.kind === 'channel') return channelsOn && after(r.mention, since) ? { reason: 'mention', message: r.mention } : null;
  if (r.kind === 'oneOnOne') return after(r.theirs, since) ? { reason: 'spokeLast', message: r.theirs } : null;
  // a group: a mention stays until answered or cleared, whichever way the switch is set; reading doesn't take it out
  if (after(r.mention, since)) return { reason: 'mention', message: r.mention };
  if (!mentionsOnly && after(r.theirs, later(since, r.read))) return { reason: 'new', message: r.theirs };
  return null;
}

/** The rule a row is under, for the counts and the filter: oneOnOne, groupMention, channelMention or groupNew. */
function ruleOf(r, reason) {
  const why = reason && reason.reason !== undefined ? reason.reason : reason;
  if (r.kind === 'oneOnOne') return 'oneOnOne';
  if (r.kind === 'channel') return 'channelMention';
  return why === 'mention' ? 'groupMention' : 'groupNew';
}

/**
 * The rows, newest message first. With `fold`, a row whose verdict is sure it asks nothing is `fold: true`, with the
 * verdict's `kind` (ahead.js's placeOf); its TL;DR is the one that reaches the message that put the row there.
 */
function rowsOf(records, { mentionsOnly, channelsOn, channelName, tldr = false, fold = false }) {
  const rows = [];
  for (const r of records) {
    const why = reasonOf(r, { mentionsOnly, channelsOn });
    if (!why) continue;
    const channel = r.kind === 'channel';
    const at = why.message.time;
    const folded = placeOf({ on: fold, verdict: r.verdict, held: r.held, at }) === 'fold';
    rows.push({
      key: r.key,
      kind: folded ? r.verdict.kind : null,
      ref: channel ? { kind: 'channel', teamId: r.teamId, id: r.id } : { kind: 'chat', id: r.id },
      name: channel ? (channelName && channelName(r.teamId, r.id)) || r.name || 'Channel' : r.name,
      face: r.face,
      faces: r.faces,
      meeting: r.meeting,
      reason: why.reason,
      message: why.message,
      newest: newestOf(r),
      tldr: tldr ? tldrOf(r, why.message) : null,
      rule: ruleOf(r, why),
      at,
      fold: folded,
    });
  }
  return rows.sort((a, b) => ms(b.message.time) - ms(a.message.time));
}

/** A row as the sidebar page shows it. */
function pageRow(row) {
  const m = row.message;
  return {
    key: row.key,
    ref: row.ref,
    name: row.name,
    face: row.face,
    faces: row.faces || null,
    meeting: !!row.meeting,
    mention: row.reason === 'mention',
    fold: !!row.fold,
    at: row.at,
    preview: row.fold ? VERDICT_KINDS[row.kind] : row.rule === 'oneOnOne' ? m.text : `${first(m.from)}: ${m.text}`,
    tooltip: row.tldr ? tipOf(row.tldr, m.from, m.time) : `${m.from}: ${m.tip}\n${new Date(m.time).toLocaleString()}`,
  };
}

/** The later of theirs and the mention (a tie giving the mention): the fact clearedAt covers; null with neither. */
function newestOf(r) {
  const t = r.theirs, mn = r.mention;
  return !t ? mn || null : !mn ? t : ms(t.time) > ms(mn.time) ? t : mn;
}

/** The record's TL;DR while it reaches `upTo` (default the newest message), else null; one of another shape (a window
 *  of another build may have written it) is none (ahead.js's tldrShape). */
function tldrOf(r, upTo = newestOf(r)) {
  return tldrShape(r.tldr) && upTo && ms(r.tldr.to) >= ms(upTo.time) ? r.tldr : null;
}

/**
 * What a TL;DR run reads, oldest first, from Graph's newest-first list: other people's messages newer than his newest
 * among the people (what he has answered needs no summary). A message missing a body or a time never throws. The message
 * with `reasonId` has `reason: true`: the one that put the row there, which a verdict judges.
 */
function tldrMessages(messages, meId, hide, reasonId = null) {
  const people = messages.filter(fromPerson);
  const mine = newest(people.filter((m) => m.from.user.id === meId), (m) => m.createdDateTime || '');
  return people
    .filter((m) => m.from.user.id !== meId && (!mine || ms(m.createdDateTime) > ms(mine.createdDateTime)))
    .map((m) => Object.assign({
      from: m.from.user.displayName || '',
      time: m.createdDateTime,
      text: hide(htmlToText(m.body && m.body.content)).trim() || '(no text)',
    }, reasonId !== null && m.id === reasonId ? { reason: true } : null))
    .sort((a, b) => ms(a.time) - ms(b.time));
}

/** Whether a message asks a question: a `?` or `？` once links (`https?://…`, `www.…`, up to white space) are taken out. */
function asksQuestion(text) {
  return /[?？]/.test(String(text).replace(/https?:\/\/\S+/gi, ' ').replace(/www\.\S+/gi, ' '));
}

/**
 * The ids of the people's messages by others that call him by his first name (note 132's count of what a looser rule
 * would let in): made at or after `dayStart` and after his newest among them, with no @mention of him (that rule has it
 * already) and `firstName` as a word: any case, no letter or digit (of any script) on either side, its own characters
 * taken literally. A message missing a body or a time never throws; no first name finds none.
 * @param {Array} messages a chat's messages, in any order
 * @param {string} meId
 * @param {string} firstName
 * @param {number|string} dayStart the start of the day to count: ms, or a time
 * @returns {string[]} message ids
 */
function nameCalls(messages, meId, firstName, dayStart) {
  if (!firstName) return [];
  const escaped = String(firstName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const word = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu');
  const people = messages.filter(fromPerson);
  const mine = newest(people.filter((m) => m.from.user.id === meId), (m) => m.createdDateTime || '');
  const from = typeof dayStart === 'number' ? dayStart : ms(dayStart);
  return people
    .filter((m) => m.from.user.id !== meId && ms(m.createdDateTime) >= from
      && (!mine || ms(m.createdDateTime) > ms(mine.createdDateTime))
      && !mentionsUser(m, meId) && word.test(htmlToText(m.body && m.body.content)))
    .map((m) => m.id);
}

/**
 * The counts of one view (note 132), as [name, key] pairs: `teams.<rule>.in` for each row (counts.js keeps a key once a
 * day, so a row counts `in` on each day it is drawn), with `on` (the filter) the verdict on the row's message as
 * `down.<kind>` (no, and no question) or `up`, only on the day it was made (`today`, as counts.js's dayOf), so once for
 * each verdict (Ruling 14); then, for each row of `before` (the rows drawn last time; null: none) whose key and `at` are
 * no longer drawn, `cleared.<fold|up>` when its record's `cleared` reaches `at`, `answered.<fold|up>` when its `mine`
 * does, else nothing. The key is the row's key and `at`: no name or text.
 * @param {Array|null} before
 * @param {Array} rows
 * @param {Map<string, object>} byKey the current records, by key
 * @param {{ on?: boolean, today?: string }} o today: 'YYYY-MM-DD', the day the counts are added to
 */
function countsOf(before, rows, byKey, { on = false, today = null } = {}) {
  const out = [];
  const keyOf = (row) => `${row.key}|${row.at}`;
  for (const row of rows) {
    out.push([`teams.${row.rule}.in`, keyOf(row)]);
    const v = on && byKey.get(row.key) && byKey.get(row.key).verdict;
    if (!on || !verdictShape(v) || ms(v.for) !== ms(row.at) || dayOf(ms(v.at)) !== today) continue;
    const by = v.by === 'codex' ? '.codex' : '';   // the model that judged, when it was Codex
    out.push([v.asks === false && v.question !== true ? `teams.${row.rule}${by}.down.${v.kind}` : `teams.${row.rule}${by}.up`, keyOf(row)]);
  }
  if (!before) return out;
  const drawn = new Set(rows.map(keyOf));
  const reaches = (time, at) => !!time && ms(time) >= ms(at);
  for (const row of before) {
    const r = byKey.get(row.key);
    if (drawn.has(keyOf(row)) || !r) continue;
    const where = row.fold ? 'fold' : 'up';
    if (reaches(r.cleared, row.at)) out.push([`teams.${row.rule}.cleared.${where}`, keyOf(row)]);
    else if (reaches(r.mine, row.at)) out.push([`teams.${row.rule}.answered.${where}`, keyOf(row)]);
  }
  return out;
}

/** The badge: a 0 hides it (an undefined value may leave an old badge up). */
function badgeOf(rows) {
  if (!rows.length) return { value: 0, tooltip: '' };
  const n = rows.length;
  const names = rows.slice(0, BADGE_NAMES).map((r) => r.name);
  if (n > BADGE_NAMES) names.push(`and ${n - BADGE_NAMES} more`);
  return { value: n, tooltip: `${n} ${n === 1 ? 'chat needs' : 'chats need'} you: ${names.join('; ')}` };
}

/** Clearing a row covers the newest message the record knows of. */
function clearedAt(r) {
  return later(r.theirs && r.theirs.time, r.mention && r.mention.time);
}

module.exports = { LOOK_BACK_MS, isDeleted, fromPerson, factOf, hideRecord, listFacts, messageFacts, needsRead, merge, newestOf, tldrOf, tldrMessages, reasonOf, ruleOf, rowsOf, pageRow, badgeOf, clearedAt, asksQuestion, nameCalls, countsOf };
