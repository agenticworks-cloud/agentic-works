'use strict';
// "Needs you" (design note 121): which chats are waiting on Sean. Pure functions only: the poller gathers the facts,
// the store keeps the records, and these decide what is a fact, how records merge and which of them are rows.
const { htmlToText } = require('./html');
const { tipOf, tldrShape } = require('./ahead');
const { faceOf, facesOf, isMeeting, first, chatName, mentionsUser, PREVIEW_CHARS } = require('./model');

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
  return Object.assign({}, s, {
    key: keep('key'), kind: keep('kind'), id: keep('id'), teamId: keep('teamId'), name: keep('name'), face: keep('face'), faces: keep('faces'), meeting: keep('meeting'), hidden: keep('hidden'),
    theirs: pick('theirs'), mention: pick('mention'),
    mine: later(s.mine, incoming.mine), read: later(s.read, incoming.read), judged: later(s.judged, incoming.judged), cleared: later(s.cleared, incoming.cleared),
    gone,
  }, tl ? { tldr: tl } : null);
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

/** The rows, newest message first. */
function rowsOf(records, { mentionsOnly, channelsOn, channelName, tldr = false }) {
  const rows = [];
  for (const r of records) {
    const why = reasonOf(r, { mentionsOnly, channelsOn });
    if (!why) continue;
    const channel = r.kind === 'channel';
    rows.push({
      key: r.key,
      kind: r.kind,
      ref: channel ? { kind: 'channel', teamId: r.teamId, id: r.id } : { kind: 'chat', id: r.id },
      name: channel ? (channelName && channelName(r.teamId, r.id)) || r.name || 'Channel' : r.name,
      face: r.face,
      faces: r.faces,
      meeting: r.meeting,
      reason: why.reason,
      message: why.message,
      newest: newestOf(r),
      tldr: tldr ? tldrOf(r) : null,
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
    preview: row.kind === 'oneOnOne' ? m.text : `${first(m.from)}: ${m.text}`,
    tooltip: row.tldr ? tipOf(row.tldr, m.from, m.time) : `${m.from}: ${m.tip}\n${new Date(m.time).toLocaleString()}`,
  };
}

/** The later of theirs and the mention (a tie giving the mention): the fact clearedAt covers; null with neither. */
function newestOf(r) {
  const t = r.theirs, mn = r.mention;
  return !t ? mn || null : !mn ? t : ms(t.time) > ms(mn.time) ? t : mn;
}

/** The record's TL;DR while it reaches the newest message, else null; one of another shape (a window of another build
 *  may have written it) is none (ahead.js's tldrShape). */
function tldrOf(r) {
  const n = newestOf(r);
  return tldrShape(r.tldr) && n && ms(r.tldr.to) >= ms(n.time) ? r.tldr : null;
}

/**
 * What a TL;DR run reads, oldest first, from Graph's newest-first list: other people's messages newer than his newest
 * among the people (what he has answered needs no summary). A message missing a body or a time never throws.
 */
function tldrMessages(messages, meId, hide) {
  const people = messages.filter(fromPerson);
  const mine = newest(people.filter((m) => m.from.user.id === meId), (m) => m.createdDateTime || '');
  return people
    .filter((m) => m.from.user.id !== meId && (!mine || ms(m.createdDateTime) > ms(mine.createdDateTime)))
    .map((m) => ({
      from: m.from.user.displayName || '',
      time: m.createdDateTime,
      text: hide(htmlToText(m.body && m.body.content)).trim() || '(no text)',
    }))
    .sort((a, b) => ms(a.time) - ms(b.time));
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

module.exports = { LOOK_BACK_MS, isDeleted, fromPerson, factOf, hideRecord, listFacts, messageFacts, needsRead, merge, newestOf, tldrOf, tldrMessages, reasonOf, rowsOf, pageRow, badgeOf, clearedAt };
