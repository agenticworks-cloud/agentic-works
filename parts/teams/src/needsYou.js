'use strict';
// "Needs you" (design note 620): which chats are waiting on Sean. Pure functions only: the poller gathers the facts,
// the store keeps the records, and these decide what is a fact, how records merge and which of them are rows.
const { htmlToText } = require('./html');
const { tipOf, tldrShape, VERDICT_KINDS, verdictShape, placeOf } = require('./ahead');
const { faceOf, facesOf, isMeeting, first, chatName, mentionsUser, PREVIEW_CHARS } = require('./model');
const { dayOf } = require('./counts');

const LOOK_BACK_MS = 7 * 24 * 3600 * 1000;
const TIP_CHARS = 1000;
const GONE_MAX = 50;
const BEFORE_MAX = 10;   // what a row was for before (note 612), kept in its record
const RULED_MAX = 50;    // the messages a rule of his own words let go, kept in a record
const BADGE_NAMES = 3;

const ms = (iso) => Date.parse(iso);
const defined = (v) => v !== undefined;
// the later of two ISO times; null is the earliest of all
const later = (a, b) => (!a ? b || null : !b ? a : ms(b) >= ms(a) ? b : a);
const newest = (list, time) => list.reduce((best, x) => (!best || ms(time(x)) > ms(time(best)) ? x : best), null);
// a message after `ref` (null: nothing to be after)
const after = (fact, ref) => !!fact && (!ref || ms(fact.time) > ms(ref));
const sameTime = (a, b) => !!a && !!b && ms(a) === ms(b);
const isDeleted = (m) => !!(m.deletedDateTime || m.isDeleted);

/** A message from a person: a user, not an app or a system event, and not deleted. */
function fromPerson(m) {
  return !!(m && m.from && m.from.user && m.from.user.id && !m.from.application
    && (!m.messageType || m.messageType === 'message') && !isDeleted(m));
}

/** What the rows and the tooltip need of one message. `extra` adds keys such as `postId`. */
function factOf(m, extra, hide = (t) => t) {
  // hidden before either cut, so no piece of a secret is left at a cut's edge (note 721)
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
  if (Array.isArray(r.before)) out.before = r.before.map((e) => hideRecord(e, hide));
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

/** When a message asks something, by a question mark in it: its time, else null. */
const askedAt = (m) => (asksQuestion(htmlToText(m.body && m.body.content)) ? m.createdDateTime : null);

/** The facts in a fetched batch of messages, in any order. `asked`: his newest mention that holds a question, since a
 *  verdict is only on the newest mention there was when it was made. */
function messageFacts(messages, meId, since, hide = (t) => t) {
  const people = messages.filter(fromPerson);
  const time = (m) => m.createdDateTime;
  const theirs = people.filter((m) => m.from.user.id !== meId && ms(m.createdDateTime) >= since);
  const t = newest(theirs, time);
  const calls = theirs.filter((m) => mentionsUser(m, meId));
  const mn = newest(calls, time);
  const mine = newest(people.filter((m) => m.from.user.id === meId), time);
  const judged = newest(messages.filter((m) => m && m.createdDateTime), time);
  return {
    theirs: t && factOf(t, undefined, hide),
    mention: mn && factOf(mn, undefined, hide),
    mine: mine ? mine.createdDateTime : null,
    judged: judged ? judged.createdDateTime : null,
    asked: calls.map(askedAt).reduce(later, null),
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
  const judged = stored && stored.judged;
  // the list has only the last message: with an ask of theirs still waiting, he may have answered before it
  if (chat.chatType === 'oneOnOne' && fromPerson(p)) {
    const asked = stored && stored.asked, done = stored && later(stored.mine, stored.cleared);
    return !!asked && !(done && ms(done) >= ms(asked)) && ms(p.createdDateTime) > ms(later(judged, asked));
  }
  return judged ? ms(p.createdDateTime) > ms(judged) : ms(p.createdDateTime) >= since;
}

/**
 * Fold what was just learned into the stored record, so an older view can never undo a newer one. The stored record's
 * other keys stay, in their order: editors on different versions share the folder, so a key a later build added must
 * outlive this build's writes, and a put that changes nothing must still write nothing.
 */
function merge(stored, incoming) {
  const had = (stored && stored.gone) || [];
  const gone = had.concat((incoming.gone || []).filter((id) => !had.includes(id))).slice(-GONE_MAX);
  const s = withoutGone(stored || {}, gone);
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
  // (under a message his own rule let go, a channel's row has a TL;DR of its own thread: beforeOf)
  const tl = [s.tldr, s.ruled && s.kind === 'channel' && isBefore(s, incoming.verdict) ? null : incoming.tldr].filter(Boolean)
    .reduce((a, t) => (!a || rank(t) >= rank(a) ? t : a), null);
  const vd = [s.verdict, incoming.verdict].filter(Boolean).reduce(laterVerdict, null);
  const held = later(s.held, incoming.held);
  const done = later(s.done, incoming.done);
  // an ask outlives its verdict, which the one on a later message replaces
  const asks = [s.asked, incoming.asked, askAt(s.verdict), askAt(incoming.verdict)], asked = asks.reduce(later, null);
  const missed = keep('missed'), aside = withAside(s.aside, incoming.aside);
  const out = Object.assign({}, s, {
    key: keep('key'), kind: keep('kind'), id: keep('id'), teamId: keep('teamId'), name: keep('name'), face: keep('face'), faces: keep('faces'), meeting: keep('meeting'), hidden: keep('hidden'),
    theirs: pick('theirs'), mention: pick('mention'),
    mine: later(s.mine, incoming.mine), read: later(s.read, incoming.read), judged: later(s.judged, incoming.judged), cleared: later(s.cleared, incoming.cleared),
    gone,
  }, tl ? { tldr: tl } : null, vd ? { verdict: vd } : null, held ? { held } : null, done ? { done } : null, asked ? { asked } : null, defined(s.missed) || defined(incoming.missed) ? { missed } : null, aside ? { aside } : null);
  const ruled = ruledBy(s, incoming.verdict, out);
  if (ruled) out.ruled = ruled;
  const before = beforeOf(s, incoming, out);
  if (before.length || s.before) out.before = before;
  if (out.ruled) {
    // a message in the place of one that his own rule let go comes after what the row was for before that: the newest whose
    // ask still waits, else the newest he isn't done with, if any, with its ask, and in a channel how far he had answered
    // it, which is no answer to a message found only after it (`missed`). Not what he wrote in the thread of the one let
    // go, which a check may have noted before that one's run, nor in that of a later one of those before it
    const k = slotOf(out), under = letGo(s) && out[k] && out[k].id !== s[k].id ? s.before || [] : [];
    const open = under.map((e) => asFor(s, e)).filter((x) => !isOver(x)), last = open.find(askOf) || open[0] || under[0];
    if (last && out.kind === 'channel') {
      out.mine = last.mine;
      out.wrote = wroteTo(under[0]);
      if (ms(out.mine) >= ms(out[k].time)) out.missed = { id: out[k].id, mine: out.mine };
    }
    // an ask that his own rule let go hides none before it; and under a message it let go, what waits is what `before` has.
    // One known only now, or again, from before he last wrote (wroteTo) was answered by that, as with no rule
    const found = [incoming.asked, askAt(incoming.verdict)].filter((t) => sameTime(t, (out[k] || {}).time) || waitsPast(t, out.wrote));
    const known = letGo(out) ? [] : [s.asked, askAt(s.verdict), ...found, last && askedTo(last)];
    const passed = passedOver(s, incoming.verdict, out);
    if (passed) out.passed = passed;
    // what one from before in the message's own thread asks waits only as `before` has it: he may have answered that there,
    // in what may be his answer to one let go as well, and so is none to the others (maybeToLetGo)
    const there = out.mention && (incoming.before || []).find((e) => threadOf(e.mention) === threadOf(out.mention));
    const met = there && askedTo(asFor(out, there));
    out.asked = known.filter((t) => !sameTime(t, met)).concat(before.map((e) => asFor(out, e)).filter((x) => !isOver(x)).map(askOf))
      .filter((t) => !released(out, t)).reduce(later, null);
  }
  return out;
}

/** Of two verdicts, the one on the later message, then the later made, a tie giving `v`; one that fails verdictShape
 *  loses to any that passes (note 610). */
function laterVerdict(a, v) {
  const [x, y] = [a, v].map((o) => (verdictShape(o) ? [ms(o.for), ms(o.at)] : [-Infinity, -Infinity]));
  return !a || !(y[0] !== x[0] ? y[0] < x[0] : y[1] < x[1]) ? v : a;
}

/** The time of the message a verdict says asks him something, or that holds a question; else null. */
function askAt(v) {
  return verdictShape(v) && (v.asks === true || v.question === true) ? v.for : null;
}

// whether something at `time` still waits, when `to` is how far it was dealt with (null: not at all)
const waitsPast = (time, to) => !!time && !(to && ms(time) <= ms(to));
/** The time of a record's last ask: in doubt its own message is one, when no run had judged that as his own rule let go of
 *  the next (`passed`: passedOver), nor has any since. */
const askedTo = (r) => { const { time } = r[slotOf(r)] || {}; return sameTime(r.passed, time) && !isJudged(r) ? time : later(r.asked, askAt(r.verdict)); };
/** The same while it still waits: he hasn't answered or cleared that far, nor has his own rule let it go. Null when none
 *  does. */
const askOf = (r) => (waitsPast(askedTo(r), later(r.mine, r.cleared)) && !released(r, askedTo(r)) ? askedTo(r) : null);

// What a row was for before (note 612). A message that a rule of his own words lets go is as if it hadn't come: the row
// is again what it was for before that. A record has one message to go by, so it keeps in `before` those that newer ones
// replaced, newest first, each with what the record had of it (entryOf), which is what it would have now had nothing come
// after: those that still wait, and the newest that is over. In `ruled` are the messages his rule let go, each by its
// time, and in a channel its thread too: { time, postId }; and in `aside`, for a channel, whose search may find an older
// mention at any time, { id, mine, cleared, done }: such a message, and what he did with that one alone (asideFor). In
// `passed` is the time of one that such a message may have kept from its run (passedOver). With no such rule, nothing goes
// by any of them.

/** Which of a record's facts puts it there: in a one-to-one any message of theirs, else an @mention. */
const slotOf = (r) => (r.kind === 'oneOnOne' ? 'theirs' : 'mention');
/** The post whose thread a channel's mention is in: itself, when it is a post. */
const threadOf = (m) => m.postId || m.id;
const byHisRule = (r, time) => (r.ruled || []).some((x) => sameTime(x.time, time));
/** Whether his own rule let the message at `time` go, and he hasn't said Needs me for it since. */
const released = (r, time) => byHisRule(r, time) && !sameTime(r.held, time);
/** Whether what he wrote at `time` in a mention's thread, before that came, may be his answer to one there that his own
 *  rule had let go, and so none to those from before it: the last of him there by then was such a one (one whose thread
 *  isn't known may be in any). */
function maybeToLetGo(r, m, time) {
  const by = (x) => ms(x.time) <= ms(time), there = (x) => threadOf(x) === threadOf(m);
  const last = ms(time) < ms(m.time) && newest((r.ruled || []).filter((x) => by(x) && (!x.postId || there(x)) && released(r, x.time)), (x) => x.time);
  return !!last && !(r.before || []).some(({ mention: x }) => there(x) && by(x) && ms(x.time) > ms(last.time));
}
/** How far he has written in a channel, for a record's message or one of `before`: by the time another took its place, and
 *  his answer to it since. That is its `mine`, as its record has it with no rule; or `wrote` when that is later, as for a
 *  message that took the place of one let go, whose `mine` is that of the one from before it that it goes on from (merge). */
const wroteTo = (r) => later(r.wrote, r.mine);
/** Whether a verdict is a sure no that no question keeps up. */
const sureNo = (v) => v.asks === false && v.question !== true;

/**
 * A record's `ruled` with a verdict just made (`s` the stored one, `out` the merged): in goes a message that his own rule
 * lets go, to stay there through any other sure no, as one for the talk after it; and out goes one that turns out to be
 * no sure no. A verdict made before the last on its message changes nothing.
 */
function ruledBy(s, v, out) {
  if (!verdictShape(v)) return s.ruled;
  const all = [s, ...(s.before || [])], was = all.map((x) => x.verdict).find((x) => x && sameTime(x.for, v.for));
  if (laterVerdict(was, v) !== v) return s.ruled;
  if (!sureNo(v)) return s.ruled && s.ruled.filter((x) => !sameTime(x.time, v.for));
  if (v.kind !== 'yourRule' || byHisRule(s, v.for)) return s.ruled;
  const m = out.kind === 'channel' ? [out, ...all].map((x) => x.mention).find((x) => x && sameTime(x.time, v.for)) : null;
  return (s.ruled || []).concat(Object.assign({ time: v.for }, m && { postId: threadOf(m) })).slice(-RULED_MAX);
}

/** The time of the message right before one that a verdict just made lets go by his own rule, when no run has judged it:
 *  its own can go only minutes later (ahead.js), and by then another may have the row. Null when there is none. */
function passedOver(s, v, out) {
  if (out.ruled === s.ruled || !released(out, v.for)) return null;
  const k = slotOf(out), e = newest((out.before || []).filter((x) => ms(x[k].time) < ms(v.for)), (x) => x[k].time);
  return e && !isJudged(asFor(out, e)) ? e[k].time : null;
}

/** Whether a record's verdict is on the message that puts it there. */
const isJudged = (r) => verdictShape(r.verdict) && sameTime(r.verdict.for, (r[slotOf(r)] || {}).time);
/** Whether his own rule let go of the message that puts a record there, and nothing else keeps it up: its verdict is that
 *  rule's no, or, judged again for the talk after it, any other sure one; or it has none any more, as when a message after
 *  it, deleted since, had taken it. */
function letGo(r) {
  return released(r, (r[slotOf(r)] || {}).time) && (!isJudged(r) || sureNo(r.verdict));
}
/** Whether that message stands for all before it, as it does with no `before`: it is over, or was judged and not by his
 *  own rule. */
const stands = (r) => isOver(r) || (isJudged(r) && r.verdict.kind !== 'yourRule');

/**
 * One of `before`: the message, and what the record has of it. A channel's threads are answered, read and summed up one
 * by one, so there each has its own `mine` (and `wrote`: wroteTo), `read` and `tldr`.
 */
function entryOf(kind, fact, { verdict = null, asked = null, missed = null, mine = null, wrote = null, read = null, tldr = null }) {
  return kind === 'channel' ? { mention: fact, verdict, asked, missed: null, mine, wrote, read, tldr }
    : { [kind === 'oneOnOne' ? 'theirs' : 'mention']: fact, verdict, asked, missed };
}
/** A record as it is for one of its `before`, with `rest` the ones before that. */
const asFor = (r, e, rest = []) => Object.assign({}, r, e, { before: rest });
/** Whether a verdict is on one of a record's `before`. */
const isBefore = (r, v) => verdictShape(v) && (r.before || []).some((e) => sameTime(e[slotOf(r)].time, v.for));
/** The time of the newest of a record's `before`; null with none. */
const lastBefore = (r) => { const [e] = r.before || []; return e ? e[slotOf(r)].time : null; };

/** A record whose message his rule had let go, and which is deleted now: what it was for before, if anything was. */
function withoutGone(r, gone) {
  const m = r[slotOf(r)], [e, ...rest] = r.before || [];
  return e && m && gone.includes(m.id) && byHisRule(r, m.time) ? asFor(r, e, rest) : r;
}

/**
 * A merged record's `before`, newest first: `s` the stored one, `out` the merged. What the row was for goes in as another
 * message takes its place, unless his rule let it go; one that stands for all before it takes theirs. So do a channel's
 * older mention, found only now, and what a run found under a message his rule let go (`incoming.under`: beneath): what
 * such a one asks waits with each that came after it, as it does with the record's own message, and it goes in with what
 * waited before it, but for one that a later one here stands for. A verdict made meanwhile goes to the one it judged. Out
 * go those deleted, let go, or over: all but the newest that is over, since another window's search finds again what this
 * one had, and the one next before each that still waits, when what that one asks, or its verdict names, is from it or
 * before it: else its run would take that for an ask nothing here tells of (marksOf).
 */
function beforeOf(s, incoming, out) {
  const k = slotOf(out), top = out[k], was = s[k], channel = out.kind === 'channel', v = incoming.verdict;
  const sent = (e) => ms(e[k].time), over = (e) => isOver(asFor(out, e));
  let list = incoming.before || s.before || [];
  if (was && top && was.id !== top.id && !out.gone.includes(was.id) && !letGo(s)) {
    list = [entryOf(s.kind, was, Object.assign({}, s, { asked: askOf(s), mine: answeredTo(s), wrote: wroteTo(s) }))].concat(stands(s) ? [] : list);
  }
  const wrote = !letGo(out) ? wroteTo(out) : list.length ? wroteTo(list[0]) : null;   // (of a channel)
  const late = channel && incoming.mention ? [entryOf('channel', incoming.mention, incoming)] : [];
  for (const e of late.concat(incoming.under || []).filter((x) => !released(out, x[k].time))) {
    list = list.map((x) => (sent(x) > sent(e) && waitsPast(e.asked, x.wrote) ? Object.assign({}, x, { asked: later(x.asked, e.asked) }) : x));
    if (list.some((x) => x[k].id === e[k].id || (sent(x) > sent(e) && stands(asFor(out, x))))) continue;
    const older = newest(list.filter((x) => sent(x) < sent(e)), (x) => x[k].time);
    list = list.concat(Object.assign({}, e, { asked: later(e.asked, older && askOf(asFor(out, older))) }, channel && { wrote }));
  }
  if (isBefore(s, v)) {
    list = list.map((e) => (sameTime(e[k].time, v.for) && laterVerdict(e.verdict, v) === v
      ? Object.assign({}, e, { verdict: v }, channel && incoming.tldr ? { tldr: incoming.tldr } : null) : e));
  }
  list = list.filter((e) => !out.gone.includes(e[k].id) && !(top && (e[k].id === top.id || sent(e) > ms(top.time))) && !letGo(asFor(out, e)))
    .sort((a, b) => sent(b) - sent(a));
  const last = list.find(over), rest = list.filter((e) => !over(e));
  const told = rest.map((x) => list.find((e) => sent(e) < sent(x) && [x.asked, askAt(x.verdict)].some((t) => sent(e) >= ms(t))));
  return list.filter((e) => e === last || rest.includes(e) || told.includes(e)).slice(0, BEFORE_MAX);
}

/** Why the message that puts a record there makes it a row, as reasonOf has it; and of one that is a row, whether it is up
 *  with the filter on. */
const itsReason = (r) => reasonOf(r, { mentionsOnly: true, channelsOn: true });
const isUp = (r) => { const why = itsReason(r); return rowPlace(ruleOf(r, why), { on: true, verdict: r.verdict, held: r.held, at: why.message.time }) === 'up'; };

/** Under a message that his own rule let go, the record as it is for the one from before it that would have the row
 *  without that: the newest that is still a row and up, else the newest in the fold. Null with none. */
function recordBefore(r) {
  const list = (letGo(r) && r.before) || [], rows = list.map((e, i) => asFor(r, e, list.slice(i + 1))).filter(itsReason);
  return rows.find(isUp) || rows[0] || null;
}
/** The record its row goes by, with the filter on: where his own rule let go of the message that puts it there, that of
 *  before (recordBefore), when it is up, or once he is done with that message. Else, and with none, the record itself.
 *  A group chat's is itself too while its @mentions are off (`off`, as reasonOf's): its row is then its newest message
 *  and no mention, so there is no older one to go back to. */
function rowRecord(r, off = new Set()) {
  const was = r.kind === 'group' && off.has('groupMention') ? null : recordBefore(r);
  return was && (isUp(was) || !itsReason(r)) ? was : r;
}
/** A record as it is for a row of the message at `at`, which may be of one from before a message his own rule let go. */
function recordAt(r, at) {
  const e = letGo(r) && (r.before || []).find((x) => sameTime(x[slotOf(r)].time, at));
  return e ? asFor(r, e) : r;
}
/** How far a Clear of a message that his own rule let go, which is for that one alone in a channel (asideFor), is for
 *  those from before it too: past the newest, when none of them is up and no ask waits with any. Null else. (A Clear of
 *  any other message is for all before it as it is.) */
function clearedUnder(r) {
  return rowRecord(r) === r && !(r.before || []).some((e) => askOf(asFor(r, e))) ? lastBefore(r) : null;
}

/**
 * How far he has answered the message that puts a record there, and how far he has cleared it. A mention that was found
 * only after he had written in another thread of its channel, or cleared its chat past it, isn't answered or cleared by
 * that: `missed` is { id, mine } or { id, cleared }, its id and how far he was by then. It is a key of the record's own,
 * not the mention's, since an older build in another window writes the mention its own way and keeps a key it doesn't know.
 * Beside either is what he did with that message alone (`aside`), as for how far he is done with it.
 */
const answeredTo = (r) => later(sinceMissed(r, 'mine'), asideOf(r, 'mine'));
const clearedTo = (r) => later(sinceMissed(r, 'cleared'), asideOf(r, 'cleared'));
const doneTo = (r) => later(r.done, asideOf(r, 'done'));
function sinceMissed(r, k) {
  const by = r.missed && r.mention && r.missed.id === r.mention.id ? r.missed[k] : null;
  return by && r[k] && ms(r[k]) <= ms(by) ? null : r[k];
}
const asideOf = (r, k) => (r.aside && r.mention && r.aside.id === r.mention.id ? r.aside[k] : null);

/**
 * What a put has when he answers, clears or is done with the message at `at`, the one that puts a record there: `change`
 * ({ mine }, { cleared } or { done }), which goes for all before it too. When it is a channel's and his own rule let it go,
 * it is for that one alone (`aside`): the search may still find one from before it, which he hasn't seen.
 */
function asideFor(r, at, change) {
  const m = r.mention;
  return r.kind === 'channel' && m && sameTime(m.time, at) && released(r, at) ? { aside: Object.assign({ id: m.id }, change) } : change;
}
/** The stored `aside` with one just put: of one message, how far he had done each with it, or later; else the one put. */
function withAside(a, b) {
  if (!a || !b || a.id !== b.id) return b || a;
  const out = Object.assign({}, a);
  for (const k of ['mine', 'cleared', 'done']) if (b[k]) out[k] = later(a[k], b[k]);
  return out;
}

/** The newest @mention of him among a chat's messages that a Clear covered unseen: after the row's message (`at`), and
 *  no later than it went (`cleared`). Null with none. */
function missedUnder(messages, meId, at, cleared) {
  return newest(messages.filter((m) => fromPerson(m) && m.from.user.id !== meId && mentionsUser(m, meId)
    && ms(m.createdDateTime) > ms(at) && ms(m.createdDateTime) <= ms(cleared)), (m) => m.createdDateTime);
}

/** How far a record's row is over: what he answered, cleared, or is done with (doneAt). */
const overTo = (r) => later(later(answeredTo(r), clearedTo(r)), doneTo(r));
const isOver = (r) => !after(r[slotOf(r)], overTo(r));

/** Why a record is a row: { reason, message }, or null when it is not: nothing after what is over (overTo), or its rule
 *  is in `off` (ruleOf's names), switched off (note 613). */
function reasonOf(r, { mentionsOnly, channelsOn, off = new Set() }) {
  if (r.hidden) return null;
  const since = overTo(r);
  if (r.kind === 'channel') return channelsOn && !off.has('channelMention') && after(r.mention, since) ? { reason: 'mention', message: r.mention } : null;
  if (r.kind === 'oneOnOne') return !off.has('oneOnOne') && after(r.theirs, since) ? { reason: 'spokeLast', message: r.theirs } : null;
  // a group: a mention stays until answered or cleared, whichever way the every-message switch is set; reading doesn't
  // take it out. With the @mentions off, it counts only as any new message does
  if (!off.has('groupMention') && after(r.mention, since)) return { reason: 'mention', message: r.mention };
  if (!mentionsOnly && after(r.theirs, later(since, r.read))) return { reason: 'new', message: r.theirs };
  return null;
}

/**
 * How far a row is over because he has read it (note 620, "One alert"): the time of the message that put it there, when
 * he has read that far and the verdict on that message is that it asks nothing of him, or can't tell. Null while it
 * isn't judged yet, and while anything waits for his answer or Clear: that message or an earlier one that asks him
 * something or holds a question, unless a rule of his own let it go (released), or one he said Needs me for.
 * @param {object} r a record
 * @param {{ message: { time: string } }|null} why reasonOf's answer for it
 */
function doneAt(r, why) {
  if (!why) return null;
  const at = why.message.time, v = r.verdict;
  const reached = (time, to) => !!time && ms(time) >= ms(to);
  const waits = [r.asked, askAt(v)].filter((t) => !released(r, t)).concat(r.held).reduce(later, null);
  // the row is there, so its own message isn't answered or cleared, wherever else he has written since (answeredTo)
  if (!reached(r.read, at) || (waits && (reached(waits, at) || !reached(later(r.mine, r.cleared), waits)))) return null;
  // nor while an ask from before a message his own rule let go does: in a channel each is answered in its own thread, or
  // with the row's own message, as all before it are
  if ((r.before || []).map((e) => asFor(r, e)).some((x) => !isOver(x) && waitsPast(askOf(x), r.mine))) return null;
  return verdictShape(v) && ms(v.for) === ms(at) ? at : null;
}

/**
 * How far a chat's own line in Chats counts as read (note 620, "One alert"): Teams' read time, or what he cleared in
 * Needs you when that is later. Once Teams' read time has reached what he cleared (Clear marks the chat read there),
 * Teams' word stands alone again, so a chat he marks unread in Teams shows so here. It does too while a mention he had
 * cleared past unseen waits.
 * @param {object|null} r the chat's record
 * @param {string} [read] Teams' read time in the chat list
 */
function readTo(r, read) {
  if (!r || !clearedTo(r) || (r.read && ms(r.read) >= ms(r.cleared))) return read;
  return later(read, r.cleared);
}

/**
 * Whether one of the mentions that give a conversation's own line its @ is over: deleted, cleared that far, or in a chat
 * answered or read that far. A channel's threads are answered and read one by one, so there that ends only the mention
 * Needs you has, or had before one that a rule of his own words let go. `flag` is { id, time, late }: one with no time (an
 * older build's) takes the time of the mention Needs you has, when it is that one, else it stays until the conversation
 * is opened; for `late`, see lateBy.
 */
function mentionOver(r, flag) {
  const { id, time, late } = flag;
  if (!r) return false;
  if ((r.gone || []).includes(id)) return true;
  const e = letGo(r) && (r.before || []).find((x) => x.mention && x.mention.id === id);
  if (e) return mentionOver(asFor(r, e), flag);
  const its = !!r.mention && r.mention.id === id;
  const sent = time || (its ? r.mention.time : null);
  const reached = (to) => !!sent && !!to && ms(to) >= ms(sent);
  if (reached(its ? clearedTo(r) : r.cleared) && !(late && ms(r.cleared) <= ms(late))) return true;
  return (its || r.kind !== 'channel') && (reached(answeredTo(r)) || reached(r.read));
}

/**
 * How far he had cleared a channel when the search finds a mention in it that is no later: he can't have seen that one,
 * so only a later Clear ends its @ (mentionOver). Null when he hadn't cleared that far, or it is the one Needs you had.
 */
function lateBy(r, { id, time }) {
  return r && r.cleared && ms(r.cleared) >= ms(time) && !(r.mention && r.mention.id === id) ? r.cleared : null;
}

/**
 * Whether what he cleared is all there is among some of a chat's messages: the record has nothing newer from a person,
 * and neither have they, his own aside. An app's message or an event, which no row has, counts as cleared when his line
 * already showed it (`shown`: the time of the last message there when he clicked).
 */
function clearedAll(messages, r, shown, meId) {
  if (!r || !r.cleared || after(newestOf(r), r.cleared)) return false;
  return messages.every((m) => (fromPerson(m) ? m.from.user.id === meId || ms(m.createdDateTime) <= ms(r.cleared)
    : ms(m.createdDateTime) <= ms(later(r.cleared, shown))));
}

/** The rule a row is under, for the counts and the filter: oneOnOne, groupMention, channelMention or groupNew. */
function ruleOf(r, reason) {
  const why = reason && reason.reason !== undefined ? reason.reason : reason;
  if (r.kind === 'oneOnOne') return 'oneOnOne';
  if (r.kind === 'channel') return 'channelMention';
  return why === 'mention' ? 'groupMention' : 'groupNew';
}

/**
 * Whether a sure no may put a row in the fold. In a one-to-one, where whoever writes writes to him, only a thanks or an
 * ok with nothing else of theirs waiting to be read (`more`: marksOf), or one by a rule of his own words (note 612); any
 * other stays up until he has read it (Sean, 2026-12-24). For a mention or a group chat's message, any kind.
 */
const mayFold = (rule, v) => rule !== 'oneOnOne' || v.kind === 'yourRule' || (v.kind === 'thanks' && v.more !== true);
/** Whether a verdict puts its row in the fold: a sure no that no question keeps up, of a kind that may (mayFold). */
const folds = (rule, v) => verdictShape(v) && v.asks === false && v.question !== true && mayFold(rule, v);

/** Where a row goes, 'fold' or 'up': ahead.js's placeOf, with what may fold here (mayFold). */
function rowPlace(rule, o) {
  return placeOf(o) === 'fold' && mayFold(rule, o.verdict) ? 'fold' : 'up';
}

/**
 * The rows, newest message first. With `fold`, a row that its verdict puts in the fold (rowPlace) is `fold: true`, with
 * the verdict's `kind`; its TL;DR is the one that reaches the message that put the row there.
 */
function rowsOf(records, { mentionsOnly, channelsOn, off, channelName, tldr = false, fold = false }) {
  const rows = [];
  for (const r of records) {
    const why = reasonOf(r, { mentionsOnly, channelsOn, off });
    if (!why) continue;
    const channel = r.kind === 'channel';
    const at = why.message.time;
    const rule = ruleOf(r, why);
    const folded = rowPlace(rule, { on: fold, verdict: r.verdict, held: r.held, at }) === 'fold';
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
      rule,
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

/** His newest message among the people's; null with none. */
const hisNewest = (messages, meId) => newest(messages.filter((m) => fromPerson(m) && m.from.user.id === meId), (m) => m.createdDateTime || '');
/** Other people's messages after his newest: those he hasn't answered. */
function theirsSince(messages, meId) {
  const mine = hisNewest(messages, meId);
  return messages.filter((m) => fromPerson(m) && m.from.user.id !== meId && (!mine || ms(m.createdDateTime) > ms(mine.createdDateTime)));
}

/**
 * What a TL;DR run reads, oldest first, from Graph's newest-first list: other people's messages newer than his newest
 * among the people (what he has answered needs no summary). A message missing a body or a time never throws. The message
 * with `reasonId` has `reason: true`: the one that put the row there, which a verdict judges.
 */
function tldrMessages(messages, meId, hide, reasonId = null) {
  return theirsSince(messages, meId)
    .map((m) => Object.assign({
      from: m.from.user.displayName || '',
      time: m.createdDateTime,
      text: hide(htmlToText(m.body && m.body.content)).trim() || '(no text)',
    }, reasonId !== null && m.id === reasonId ? { reason: true } : null))
    .sort((a, b) => ms(a.time) - ms(b.time));
}

/** His newest message among the people, { time, text }, hidden: what theirs answer, for the run to read them by. Null
 *  with none, or no text in it. */
function lastOfHis(messages, meId, hide) {
  const mine = hisNewest(messages, meId);
  const text = mine ? hide(htmlToText(mine.body && mine.body.content)).trim() : '';
  return text ? { time: mine.createdDateTime, text } : null;
}

/** Whether a message brings something to look at: a link, a picture or a file. A quoted message is none. */
const carries = (m) => /https?:\/\/|www\./i.test(String((m.body && m.body.content) || ''))
  || (m.attachments || []).some((a) => a && a.contentType !== 'messageReference');

/**
 * What a run's verdict is kept with, beside what the model said of the message that put the row there, by the messages
 * the run read. The model judges that one message, so what else there is, is looked at here:
 *
 * - `question`: a question keeps the row up, whatever the verdict, until he answers or clears it (note 610): in a
 *   one-to-one, one in any of theirs since his last; for an @mention, one in that message. Not one in a message that a
 *   rule of his own words let go (note 612). A no by that rule (`kind` yourRule) lets this one go too, whatever it asks,
 *   and what waits from before it is a row's own again (beneath): there it is only an ask known by its time alone, later
 *   than any the record keeps in `before`, as a window of an older build, which keeps none, leaves one that it replaced.
 * - `more`, true: a one-to-one's thanks isn't all there is for him to read: another message since his last that he
 *   hasn't read, or a link, a picture or a file in the thanks itself, which "thanks!" sent after a link would take out of
 *   Needs you with it. One that the verdict before found a plain thanks doesn't count.
 *
 * @param {{ reasonId: string, rule: string, at: string, record: object }} item the row the run was for (tldrWanted): the
 *   message that put it there, and its record as it was, with the verdict before this one
 * @param {string|null} kind the verdict's kind
 */
function marksOf(messages, meId, { reasonId, rule, at, record }, kind, hide = (t) => t) {
  const theirs = theirsSince(messages, meId);
  if (kind === 'yourRule') {
    const mine = hisNewest(messages, meId), over = [record.mine, record.cleared, record.done, mine && mine.createdDateTime, lastBefore(record)].reduce(later, null);
    const lost = (time) => waitsPast(time, over) && ms(time) < ms(at) && !released(record, time) && !messages.some((m) => sameTime(m.createdDateTime, time));
    return { question: [record.asked, askAt(record.verdict)].some(lost) };
  }
  const one = rule === 'oneOnOne', mention = rule === 'groupMention' || rule === 'channelMention';
  const counted = theirs.filter((m) => (one || (mention && m.id === reasonId)) && !released(record, m.createdDateTime));
  const question = counted.some((m) => asksQuestion(hide(htmlToText(m.body && m.body.content))));
  // the verdict before this one, past those on what his own rule let go
  const was = [record, ...(record.before || [])].map((x) => x.verdict).find((v) => verdictShape(v) && !released(record, v.for));
  const seen = later(record.read, was && was.kind === 'thanks' && folds(rule, was) ? was.for : null);
  const more = one && kind === 'thanks' && counted.some((m) => (m.id === reasonId ? carries(m) : waitsPast(m.createdDateTime, seen)));
  return Object.assign({ question }, more ? { more } : null);
}

/**
 * What there is under a message that his own rule let go (note 612), by the messages the run read, as merge takes it:
 * `under`, others that would put the row there had that one not come, but which came between two polls, so that no record
 * has them; each is judged in its turn. And in a chat, whose list shows only its last message, `mine`: his newest, which
 * answers what came before it.
 * @param {object} item as marksOf's
 * @param {number|null} since the start of what counts (the store's look-back), in ms
 */
function beneath(messages, meId, { reasonId, rule, at, record }, since, hide = (t) => t) {
  const { kind } = record, mine = hisNewest(messages, meId);
  const from = [record.cleared, record.done, lastBefore(record)].reduce(later, null);
  const under = theirsSince(messages, meId).filter((m) => m.id !== reasonId && (rule === 'oneOnOne' || (rule !== 'groupNew' && mentionsUser(m, meId)))
    && ms(m.createdDateTime) <= ms(at) && !(ms(m.createdDateTime) < since) && waitsPast(m.createdDateTime, from) && !released(record, m.createdDateTime))
    .map((m) => entryOf(kind, factOf(m, kind === 'channel' ? { postId: record.mention.postId } : undefined, hide), { asked: askedAt(m) }));
  return Object.assign({ under }, kind !== 'channel' && mine ? { mine: mine.createdDateTime } : null);
}

/** Whether a message asks a question: a `?` or `？` once links (`https?://…`, `www.…`, up to white space) are taken out. */
function asksQuestion(text) {
  return /[?？]/.test(String(text).replace(/https?:\/\/\S+/gi, ' ').replace(/www\.\S+/gi, ' '));
}

/**
 * The ids of the people's messages by others that call him by his first name (note 610's count of what a looser rule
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
  const from = typeof dayStart === 'number' ? dayStart : ms(dayStart);
  return theirsSince(messages, meId)
    .filter((m) => ms(m.createdDateTime) >= from && !mentionsUser(m, meId) && word.test(htmlToText(m.body && m.body.content)))
    .map((m) => m.id);
}

/**
 * The counts of one view (note 610), as [name, key] pairs: `teams.<rule>.in` for each row (counts.js keeps a key once a
 * day, so a row counts `in` on each day it is drawn), with `on` (the filter) the verdict on the row's message as
 * `down.<kind>` (no, no question, and a kind that may fold: mayFold) or `up`, only on the day it was made (`today`, as counts.js's dayOf), so once for
 * each verdict (Ruling 14); then, for each row of `before` (the rows drawn last time; null: none) whose key and `at` are
 * no longer drawn, `cleared.<fold|up>` when its record's `cleared` reaches `at`, else `answered.<fold|up>` when its
 * `mine` does, else `read.<fold|up>` when its `done` does, else nothing. A row he read counts by its verdict, which it
 * has by then, also in a window that drew it before that came: one row, one count. The key is the row's key and `at`: no
 * name or text.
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
    const r = on && byKey.get(row.key), v = r && recordAt(r, row.at).verdict;
    if (!on || !verdictShape(v) || ms(v.for) !== ms(row.at) || dayOf(ms(v.at)) !== today) continue;
    const by = v.by === 'codex' ? '.codex' : '';   // the model that judged, when it was Codex
    out.push([folds(row.rule, v) ? `teams.${row.rule}${by}.down.${v.kind}` : `teams.${row.rule}${by}.up`, keyOf(row)]);
  }
  if (!before) return out;
  const drawn = new Set(rows.map(keyOf));
  const reaches = (time, at) => !!time && ms(time) >= ms(at);
  for (const row of before) {
    if (drawn.has(keyOf(row)) || !byKey.has(row.key)) continue;
    const r = recordAt(byKey.get(row.key), row.at), where = row.fold ? 'fold' : 'up';
    if (reaches(clearedTo(r), row.at)) out.push([`teams.${row.rule}.cleared.${where}`, keyOf(row)]);
    else if (reaches(answeredTo(r), row.at)) out.push([`teams.${row.rule}.answered.${where}`, keyOf(row)]);
    else if (reaches(doneTo(r), row.at)) out.push([`teams.${row.rule}.read.${rowPlace(row.rule, { on, verdict: r.verdict, held: r.held, at: row.at })}`, keyOf(row)]);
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

/**
 * How far Clear goes on a row drawn for the message at `at`: that message, and the plain ones after it that the chat's
 * own line showed too (`shown`: the time of the last message there; null: none to cover). Anything later he hasn't seen.
 */
function clearedAt(r, at, shown) {
  const t = r.theirs && r.theirs.time;
  return t && shown && ms(t) <= ms(shown) ? later(at, t) : at;
}

module.exports = { LOOK_BACK_MS, later, isDeleted, fromPerson, factOf, askedAt, hideRecord, listFacts, messageFacts, needsRead, merge, newestOf, tldrOf, tldrMessages, lastOfHis, marksOf, beneath, asideFor, threadOf, maybeToLetGo, letGo, recordBefore, clearedUnder, rowRecord, reasonOf, doneAt, readTo, mentionOver, lateBy, missedUnder, clearedAll, ruleOf, rowPlace, rowsOf, pageRow, badgeOf, clearedAt, asksQuestion, nameCalls, countsOf };
