'use strict';
// "Needs you" (design note 621): which tickets and pages are waiting on him. Pure functions only: the checks gather
// the reads, the store keeps the records, and these decide what is a fact, how records merge and which are rows.
const { mentionsOf, toText } = require('./adf');

const LOOK_BACK_MS = 7 * 24 * 3600 * 1000;
const ASSIGN_COMMENT_MS = 5 * 60 * 1000;
const TEXT_CHARS = 200;
const MOVED_MAX = 50;
const DROPPED_MAX = 50;
const ANSWERED_MAX = 50;
const BADGE_NAMES = 3;
const NONE_OFF = new Set();
// closed: a ticket he reported, closed or resolved by anyone else, automation too (Sean, 2026-12-22)
const FACTS = ['mention', 'assigned', 'comment', 'closed'];
// becameAt: when the ticket last became his, from a real history read only (never moved forward to a read's since);
// reopenAt: when anyone last took a ticket's resolution away; judgedTo: the newest move of his that a read of the history
// has judged; clickedAt: when he last clicked Clear (clearedAt is how far that click covers the row)
const TIMES = ['mineAt', 'becameAt', 'awayAt', 'myComment', 'myMove', 'clearedAt', 'clickedAt', 'lostAt', 'reopenAt', 'judgedTo'];

const ms = (iso) => Date.parse(iso);
// the later of two ISO times; null is the earliest of all
const later = (a, b) => (!a ? b || null : !b ? a : ms(b) >= ms(a) ? b : a);
const newest = (list) => list.reduce((best, x) => (!best || ms(x.time) > ms(best.time) ? x : best), null);
// a fact after `ref` (null: nothing to be after)
const after = (fact, ref) => !!fact && (!ref || ms(fact.time) > ms(ref));

/** A person, not an app, an automation rule or a bot. A missing accountType counts as a person. */
function isPerson(user) {
  return !!(user && user.accountId) && user.accountType !== 'app';
}

// dropped ids are kind-qualified ('mention:<id>', 'comment:<id>', 'assigned:<id>'): a mention edited out of a comment
// that still exists drops the mention, not the comment
const dropId = (kind, id) => kind + ':' + id;
const goneOf = (dropped) => { const set = new Set(dropped || []); return (kind, id) => set.has(dropId(kind, id)); };

// hidden before the cut, so a secret is never cut in two and left half-shown
const textOf = (adf, hide = (t) => t) => hide(toText(adf).replace(/\s+/g, ' ').trim()).slice(0, TEXT_CHARS);

function factOf(id, time, who, text, where) {
  return { id, time, by: who.displayName || '', byId: who.accountId, avatar: who.avatar || null, text, where };
}

// a comment made with an assignment or a close: by the same account, within ASSIGN_COMMENT_MS of it
const madeWith = (comment, fact) => fact.byId === comment.byId
  && Math.abs(ms(comment.time) - ms(fact.time)) <= ASSIGN_COMMENT_MS;

/**
 * Which comments his `moves` have answered, as a function of one: each move answers the row in front at that moment, with
 * what was said with it by then. That row is the newest assignment or close made by then and still open; none when one of
 * `mentions` came since, or when the newest comment by then (of those `said`) did and wasn't said with it: those wait for
 * a comment of his. `made` lists them as { fact, ends, his }: each is open until his first move after it, or the first of
 * its `ends` (assigned away, reopened), and still at that moment itself, since his move is what answers it, a reopen of
 * his too. `his`, if there, says whether it was his to see at a time (in ms).
 */
function answeredBy(moves, made, mentions, said = []) {
  const until = ({ fact, ends }) => Math.min(...moves.concat(ends).map(ms).filter((t) => t >= ms(fact.time)));
  const open = made.map((x) => Object.assign({ to: until(x) }, x));
  const frontAt = (t) => {
    const by = (fact) => ms(fact.time) <= t;
    const front = newest(open.filter((x) => by(x.fact) && t <= x.to && (!x.his || x.his(t))).map((x) => x.fact));
    if (!front || mentions.some((m) => by(m) && !after(front, m.time))) return null;
    const last = newest(said.filter(by));
    return after(last, front.time) && !madeWith(last, front) ? null : front;
  };
  const answers = moves.map((m) => ({ m, front: frontAt(ms(m)) })).filter((x) => x.front);
  return (comment) => answers.some((x) => !after(comment, x.m) && madeWith(comment, x.front));
}

/**
 * What one read of a ticket says: the issue, its comments and its history, oldest first. What came since `since` makes
 * its facts; the ASSIGN_COMMENT_MS before it, which the read has too, tell what was said with an assignment or a close.
 * `changelog` null means the history wasn't read: only the facts its comments give, and whether it is his now. `stored`
 * is the ticket's record before the read, or null: what he has cleared, which of his moves are judged, and those made
 * from a tab, which the history may not have. Keys with nothing to say are left out, so a merge keeps what is stored.
 */
function ticketFacts({ issue, comments, changelog, meId, since, stored, hide = (t) => t }) {
  const had = stored || {};
  const gone = goneOf(had.dropped);
  const recent = (time) => ms(time) >= ms(since);
  const newestRecent = (facts) => newest(facts.filter((f) => recent(f.time)));
  const other = (who) => isPerson(who) && who.accountId !== meId;
  const out = { key: 'jira:' + issue.key, kind: 'jira', id: issue.key, title: issue.summary == null ? issue.summary : hide(String(issue.summary)), url: null };
  const put = (k, v) => { if (v) out[k] = v; };

  const all = (comments || []).filter((c) => c && c.author);
  // with the history, those before `since` too: no facts, but a move of his may have answered them
  const theirs = all.filter((c) => other(c.author) && (changelog || recent(c.created)));
  const asFact = (c) => factOf(c.id, c.created, c.author, textOf(c.body, hide), 'comment');
  const mentions = theirs.filter((c) => !gone('mention', c.id) && mentionsOf(c.body).includes(meId)).map(asFact);
  let said = theirs.filter((c) => !gone('comment', c.id)).map(asFact);
  const myComment = all.filter((c) => c.author.accountId === meId).reduce((t, c) => later(t, c.created), null);
  put('myComment', myComment);
  let myMove = myComment;
  let mineAt = null;
  const isMine = !!(issue.assignee && issue.assignee.accountId === meId);
  // a read that knows the reporter says whether he is it; a read that doesn't (the tree's) leaves what is stored
  if (issue.reporter !== undefined) out.reported = !!(issue.reporter && issue.reporter.accountId === meId);

  if (changelog) {
    const entries = changelog.filter((e) => e && e.author);
    const moves = entries.filter((e) => e.author.accountId === meId).map((e) => e.created).concat(had.moved || [], had.myMove || []);
    myMove = moves.reduce(later, myMove);
    put('judgedTo', moves.reduce(later, null));
    let becameAt = null;
    // assigned to him by someone else, and closed by anyone else when he reported it, with when each was over but for him
    const assigned = [], away = [];
    const closed = [], reopened = [];
    const itemsOf = (field) => entries.flatMap((e) => (e.items || []).filter((it) => it.field === field).map((it) => ({ e, it })));
    const assigneeItems = itemsOf('assignee'), reporterItems = itemsOf('reporter');
    for (const { e, it } of assigneeItems) {
      if (it.to === meId) {
        mineAt = later(mineAt, e.created);
        becameAt = later(becameAt, e.created);
        if (other(e.author)) assigned.push(assignedFact(e.id, e.created, e.author, all, myComment, hide));
      } else if (it.from === meId) away.push(e.created);
    }
    // created already his: the first assignee change starts from him, or there is none and he is the assignee
    const firstFrom = assigneeItems.length ? assigneeItems[0].it.from : isMine ? meId : null;
    if (ms(issue.created) >= ms(since) - ASSIGN_COMMENT_MS && firstFrom === meId) {
      mineAt = later(mineAt, issue.created);
      becameAt = later(becameAt, issue.created);
      if (other(issue.creator)) assigned.push(assignedFact('created', issue.created, issue.creator, all, myComment, hide));
    }
    if (isMine && !assigneeItems.length) mineAt = later(mineAt, since);
    // a ticket he reported: a resolution set by anyone but him is a close (automation too: it is rare, and a request
    // closed unactioned is his to see); a resolution taken away by anyone ends it. Whose report the ticket was at the time
    // counts, not whose it is by this read: the next change of it since says from whom
    const hisReport = (isNext) => {
      const next = reporterItems.find(({ e }) => isNext(ms(e.created)));
      return next ? next.it.from === meId : out.reported;
    };
    for (const e of entries) {
      const res = (e.items || []).find((it) => it.field === 'resolution');
      if (!res) continue;
      if (!res.to) { reopened.push(e.created); continue; }
      if (e.author.accountId === meId || !hisReport((t) => t > ms(e.created))) continue;
      const st = (e.items || []).find((it) => it.field === 'status');
      const f = assignedFact(e.id, e.created, e.author, all, myComment, hide);   // with the closer's comment made with it
      f.status = [st && st.toName, res.toName].filter(Boolean).map((x, i) => (i ? `(${x})` : x)).join(' ') || null;
      closed.push(f);
    }
    // whose it is counts from any time; a row only from within the look-back
    put('assigned', newestRecent(assigned.filter((f) => !gone('assigned', f.id))));
    if (out.reported) {
      put('closed', newestRecent(closed));
      put('reopenAt', reopened.reduce(later, null));
      // when it became so, if it was another's before. If it was his at the read's start, and only went to someone else
      // and came back, that start: what waited on him then does again
      const given = reporterItems.find(({ it }) => it.to === meId);
      if (given) put('reporterAt', hisReport(() => true) ? since : given.e.created);
    }
    // not his now: it went away within this read's span or before it, whether or not the span shows the change
    put('awayAt', away.reduce(later, isMine ? null : since));
    put('becameAt', becameAt);
    // a mention in the description is judged by whoever last changed it, else by its creator at creation
    const changes = entries.filter((e) => (e.items || []).some((it) => it.field === 'description'));
    const last = changes[changes.length - 1];
    const [descBy, descAt, descId] = last ? [last.author, last.created, 'description:' + last.id] : [issue.creator, issue.created, 'description:created'];
    if (other(descBy) && !gone('mention', descId) && mentionsOf(issue.description).includes(meId)) {
      mentions.push(factOf(descId, descAt, descBy, '', 'description'));
    }
    // a move of his answers the row in front at that moment, and what was said with it by then: those comments are taken
    // out for good, since a record keeps only the newest, and one of them would hide what others said before it. All
    // else waits for a comment of his, what was said with a row once it was over too, or with one behind another.
    // Each move is judged once, by the first read that has it: what was made before the last one judged is over, though
    // this read may no longer show why (a comment of his corrected from a tab)
    const floor = [had.myComment, had.clearedAt, had.lostAt].reduce(later, myComment);
    const made = [...assigned.map((fact) => ({ fact, ends: away })), ...closed.map((fact) => ({ fact, ends: reopened, his: (t) => hisReport((x) => x >= t) }))];
    // the record's mention and comment count though this read has them no more: they were there when he last saw the row
    const isAnswered = answeredBy(moves, made.filter((x) => after(x.fact, later(floor, had.judgedTo))), mentions.concat(had.mention || []), said.concat(had.comment || []));
    const answered = said.filter((c) => after(c, floor) && isAnswered(c));
    if (answered.length) out.dropped = answered.map((f) => dropId('comment', f.id));
    said = said.filter((f) => !answered.includes(f));
  } else if (isMine) mineAt = since;

  put('comment', newestRecent(said));
  put('mention', newestRecent(mentions));
  put('mineAt', mineAt);
  put('myMove', myMove);
  return out;
}

// an assignment or a close by `who`, with the text of a comment of theirs made within ASSIGN_COMMENT_MS of it and since
// his own last one, `myComment`, which answered those before. A person's newest: reasonOf keeps that one from being a
// row of its own while this row is in front, so what they said last always shows. An app's nearest: its comments are
// never rows, and an automation may say the same thing after every close. `said`: when that comment was made
function assignedFact(id, time, who, comments, myComment, hide) {
  const off = (c) => Math.abs(ms(c.created) - ms(time));
  const said = comments.filter((c) => c.author.accountId === who.accountId && off(c) <= ASSIGN_COMMENT_MS
    && after({ time: c.created }, myComment));
  const c = isPerson(who) ? said.pop() : said.reduce((a, b) => (a && off(a) <= off(b) ? a : b), null);
  return Object.assign(factOf(id, time, who, c ? textOf(c.body, hide) : '', 'comment'), c ? { said: c.created } : null);
}

/**
 * What one read of a Confluence page says (rules 4 and 5): its comments (`pageComments`, all of them), the search hits
 * that brought it in, and `users` (accountId → person). A comment mention is that comment's, by its author at its
 * creation. CQL can't say when a mention in the body was made: the first poll that finds the page dates it, by the
 * page's last editor then (none when that is him). That first sighting is kept in its own key, `bodySeen`, so a newer
 * comment mention replacing `mention` doesn't make a later page edit look like a new mention. Its id carries the time
 * it was found, so one dropped doesn't stop a mention added back later. `bodyRead` says whether a missing page hit
 * means the body no longer mentions him (a poll's search finds only pages changed since).
 */
function pageFacts({ pageId, title, url, own, hits, bodyRead, comments, users, meId, since, stored, now, hide = (t) => t }) {
  const gone = goneOf(stored && stored.dropped);
  const userOf = (id, seen) => (users && users.get(id)) || seen || { accountId: id };
  const other = (who) => isPerson(who) && who.accountId !== meId;
  const out = { key: 'conf:' + pageId, kind: 'conf', id: pageId, title: title ? hide(String(title)) : null, url: url || null };
  const put = (k, v) => { if (v) out[k] = v; };
  if (own) out.own = true;

  const all = (comments || []).filter((c) => c && c.authorId && c.createdAt);
  const his = all.filter((c) => c.authorId === meId);
  const theirs = all.filter((c) => other(userOf(c.authorId)) && ms(c.createdAt) >= ms(since));
  const asFact = (c) => factOf(c.id, c.createdAt, userOf(c.authorId), textOf(c.adf, hide), 'comment');
  // an app's too, which Mentions lists and no row has
  const calls = all.filter((c) => c.authorId !== meId && ms(c.createdAt) >= ms(since) && mentionsOf(c.adf).includes(meId));
  const mentions = calls.filter((c) => other(userOf(c.authorId)) && !gone('mention', c.id)).map(asFact);
  const hit = (hits || []).find((h) => h && h.type !== 'comment' && String(h.id) === String(pageId)) || null;
  const seen = stored && stored.bodySeen && !gone('mention', stored.bodySeen.id) ? stored.bodySeen : null;
  if (hit && seen) {
    const who = { displayName: seen.by, accountId: seen.byId, avatar: seen.avatar };
    mentions.push(factOf(seen.id, seen.time, who, '', 'body'));
  }
  else if (hit && hit.by) {
    const editor = userOf(hit.by.accountId, hit.by);
    if (other(editor)) {
      const f = factOf(`body:${pageId}@${now}`, now, editor, '', 'body');
      mentions.push(f);
      out.bodySeen = { id: f.id, time: f.time, by: f.by, byId: f.byId, avatar: f.avatar };
    }
  }
  put('mention', newest(mentions));
  if (own) put('comment', newest(theirs.filter((x) => !gone('comment', x.id)).map(asFact)));
  const myComment = his.reduce((t, c) => later(t, c.createdAt), null);
  put('myComment', myComment);
  put('myMove', myComment);

  // which mentions he has answered, for their own lines in Mentions (mentionOver): a reply answers those in its thread, a
  // new comment at the page's foot those there, and any new comment the one in the page's text. Any of these takes the
  // row out (rule 4), but a mention in another thread he may not have seen
  const starts = (c) => c.thread === c.id;
  const wrote = (time, answers) => his.some((c) => ms(c.createdAt) >= ms(time) && answers(c));
  const answered = calls.filter((m) => wrote(m.createdAt, (c) => c.thread === m.thread || (starts(c) && c.foot && m.foot)))
    .map((m) => ({ id: m.id, time: m.createdAt }));
  if (seen && wrote(seen.time, starts)) answered.push(seen);
  answered.sort((a, b) => ms(a.time) - ms(b.time));
  if (answered.length) out.answered = answered.slice(-ANSWERED_MAX).map((m) => m.id);

  // what was stored and this read no longer yields: a deleted comment drops both its facts; a mention edited out
  // of a comment that is still there drops only the mention
  const dropped = new Set();
  const exists = (id) => all.some((x) => x.id === id);
  const m = stored && stored.mention;
  if (m && m.where !== 'body' && !gone('mention', m.id) && !mentions.some((f) => f.id === m.id)) {
    dropped.add(dropId('mention', m.id));
    if (!exists(m.id)) dropped.add(dropId('comment', m.id));
  }
  if (seen && bodyRead && !hit) dropped.add(dropId('mention', seen.id));
  const c = stored && stored.comment;
  if (c && !gone('comment', c.id) && !exists(c.id)) {
    dropped.add(dropId('comment', c.id)).add(dropId('mention', c.id));
  }
  if (dropped.size) out.dropped = [...dropped];
  return out;
}

/**
 * Fold what was just learned into the stored record, so an older read can never undo a newer one. The stored record's
 * other keys stay, in their order: editors on different versions share the folder.
 */
function merge(stored, partial) {
  const s = stored || {};
  const p = partial || {};
  const ids = (k, max) => { const had = s[k] || []; return had.concat((p[k] || []).filter((id) => !had.includes(id))).slice(-max); };
  const dropped = ids('dropped', DROPPED_MAX);
  const answered = ids('answered', ANSWERED_MAX);
  const out = Object.assign({}, s);
  for (const k of ['key', 'kind', 'id', 'title', 'url', 'own', 'reported']) {
    const v = p[k] !== undefined && p[k] !== null ? p[k] : s[k];
    out[k] = v === undefined ? null : v;
  }
  for (const k of FACTS) {
    // on a tie the incoming one wins, so an edited comment shows its new text
    const facts = [s[k], p[k]].filter((f) => f && !dropped.includes(dropId(k, f.id)));
    out[k] = facts.reduce((a, f) => (!a || ms(f.time) >= ms(a.time) ? f : a), null);
  }
  // a page-body mention's first sighting: kept once set, a partial's only fills an empty one; gone with its mention
  const live = (b) => (b && !dropped.includes(dropId('mention', b.id)) ? b : null);
  out.bodySeen = live(s.bodySeen) || live(p.bodySeen);
  for (const k of TIMES) out[k] = later(s[k], p[k]);
  // since when it is his report, if it was ever another's, as first found: that read goes back as far as anything can wait
  // on him, and a later one may see it come back to him, and not that it was his before
  out.reporterAt = s.reporterAt || p.reporterAt || null;
  out.myMove = later(out.myMove, out.myComment);
  // moved: his moves from a tab since judgedTo, as the history may not have them (a comment of his, corrected)
  out.moved = (s.moved || []).concat(p.moved || []).filter((time) => after({ time }, out.judgedTo)).slice(-MOVED_MAX);
  if (!out.moved.length) delete out.moved;
  out.dropped = dropped;
  if (answered.length) out.answered = answered;
  return out;
}

/**
 * A stored record with its title and its facts' texts hidden (`hide` is a text-to-text function): the records written
 * before their texts were hidden. A record with nothing to hide comes back equal to what it was.
 */
function hideRecord(r, hide) {
  const out = Object.assign({}, r);
  if (typeof r.title === 'string') out.title = hide(r.title);
  for (const k of FACTS) {
    const f = r[k];
    if (f && typeof f === 'object' && typeof f.text === 'string') out[k] = Object.assign({}, f, { text: hide(f.text) });
  }
  return out;
}

const newestReason = (reasons) => reasons.reduce((a, x) => (!a || ms(x.fact.time) > ms(a.fact.time) ? x : a), null);

/** Why a record is a row: the newest of its reasons (reasonsOf), or null. */
function reasonOf(r, off) { return newestReason(reasonsOf(r, off)); }

/** Each reason a record is a row for: not yet answered, cleared or lost, and its rule not in `off` (switches.js). What
 *  he has answered goes by the record, whatever is off. */
function reasonsOf(r, off = NONE_OFF) {
  const base = later(r.clearedAt, r.lostAt);
  const reasons = [];
  if (!off.has(r.kind === 'conf' ? 'pageMentions' : 'mentions') && after(r.mention, later(base, r.myComment))) {
    reasons.push({ why: 'mention', fact: r.mention });
  }
  if (!off.has('assigned') && r.kind !== 'conf' && after(r.assigned, later(base, later(r.myMove, r.myComment)))
    && !after({ time: r.awayAt }, r.assigned.time)) reasons.push({ why: 'assigned', fact: r.assigned });
  const ours = r.kind === 'conf' ? !!r.own : !!r.mineAt && (!r.awayAt || ms(r.mineAt) > ms(r.awayAt));
  // a comment made before the ticket last became his isn't one on his ticket (becameAt unknown: since the read's since)
  const sinceHis = (f) => !r.becameAt || ms(f.time) >= ms(r.becameAt);
  // a ticket he reported (Sean, 2026-12-22): someone else's comment on it, and its close by anyone else, since he became
  // its reporter
  const toReporter = (f) => r.kind !== 'conf' && r.reported === true && !!f && (!r.reporterAt || ms(f.time) >= ms(r.reporterAt));
  const closed = toReporter(r.closed) ? r.closed : null;
  // a close is answered by any move of his (a reopen, a comment) and ended by a reopen by anyone
  if (!off.has('reported') && after(closed, later(base, later(r.myMove, r.reopenAt)))) reasons.push({ why: 'closed', fact: closed });
  // the comment the assigner or the closer made with it is that row's text, not a row of its own, while that row is the
  // one in front. A move of his then answers the two together: the next read of the history takes the comment out
  // (ticketFacts), and until then it is no row here, by the same rule and what the record knows
  const front = newestReason(reasons);
  const over = [r.myComment, r.judgedTo].reduce(later, base);
  const made = [{ fact: r.assigned, ends: [r.awayAt] }, { fact: closed, ends: [r.reopenAt] }].filter((x) => after(x.fact, over));
  const isAnswered = answeredBy((r.moved || []).concat(r.myMove || []), made, [].concat(r.mention || []));
  const itsText = (c) => !!front && front.why !== 'mention' && madeWith(c, front.fact);
  const onHis = () => !off.has(r.kind === 'conf' ? 'pageComments' : 'comments') && ours && sinceHis(r.comment);
  const onReported = () => !off.has('reported') && toReporter(r.comment);
  if (after(r.comment, later(base, r.myComment)) && (onHis() || onReported())
    && !itsText(r.comment) && !isAnswered(r.comment)) reasons.push({ why: 'comment', fact: r.comment });
  return reasons;
}

/**
 * How far a ticket's own line in the tree is over (note 621, "One alert"): the time up to which what it lit up for is
 * done with, or null. Up to his Clear's click or his last move: the line also lights for what no row has (an
 * automation's comment, an epic new in the view), and he was done with all of that then. While a reason from before
 * those is left, only as far as he cleared or commented: that reason still shows on the line.
 * @param {object|null} r the ticket's record
 */
function doneTo(r) {
  if (!r) return null;
  const done = later(r.clearedAt, r.myComment);
  const all = later(done, later(r.clickedAt, r.myMove));
  return reasonsOf(r).every((x) => after(x.fact, all)) ? all : done;
}

/**
 * Whether a mention in Confluence's Mentions is over (note 621, "One alert"): he has answered it (pageFacts' `answered`),
 * or cleared its page's row since the mention was made, or since Mentions found it if the record never had it. Such a
 * one, in a reply to a reply say, that Mentions finds only after the Clear stays: nothing else has told him of it. Never
 * while it is the page's row itself.
 * @param {object|null} r the page's record
 * @param {{ id: string, type: string, lastModified: string|null }} hit the content that mentions him
 * @param {number} found when Mentions found it (mentions.js), in ms
 */
function mentionOver(r, hit, found) {
  if (!r) return false;
  const inText = hit.type !== 'comment';
  const isIt = (f) => !!f && (inText ? f.where === 'body' : f.id === String(hit.id));
  if (reasonsOf(r).some((x) => x.why === 'mention' && isIt(x.fact))) return false;
  const kept = inText ? r.bodySeen : isIt(r.mention) ? r.mention : null;
  if ((r.answered || []).includes(kept ? kept.id : String(hit.id))) return true;
  // the record has it still, or had it before its newest mention: then it is as old as its content's last change, or as
  // when Mentions found it if that was changed since
  const changed = ms(hit.lastModified);
  const had = !inText && !!r.mention && ms(r.mention.time) >= changed;
  const since = kept ? ms(kept.time) : had ? Math.min(found, changed) : found;
  return ms(r.clearedAt) >= since || ms(r.clickedAt) >= found;
}

/** The rows, newest first. Confluence's only while it is on. `upTo`: how far Clear goes on a row that shows what was said
 *  with a close or an assignment, the later of the two; on any other, its `time`. `off`: the rules switched off. */
function rowsOf(records, { confluenceOn, off }) {
  const rows = [];
  for (const r of records) {
    if (r.kind === 'conf' && !confluenceOn) continue;
    const w = reasonOf(r, off);
    if (!w) continue;
    const f = w.fact;
    const row = { key: r.key, kind: r.kind, id: r.id, title: r.title, url: r.url, why: w.why, by: f.by, avatar: f.avatar, text: f.text, where: f.where, time: f.time };
    // a page's row in a comment opens the page scrolled to that comment
    if (r.kind === 'conf' && f.where === 'comment' && f.id) row.commentId = String(f.id);
    // a close's new status and resolution, as "Closed (Done)"
    if (w.why === 'closed' && f.status) row.status = f.status;
    if (f.said) row.upTo = later(f.time, f.said);
    rows.push(row);
  }
  return rows.sort((a, b) => ms(b.time) - ms(a.time));
}

/** The rule a row comes in by (note 610): a ticket's reason, or one of a page's three. */
function ruleOf(row) {
  if (row.kind !== 'conf') return `jira.${row.why}`;
  if (row.why === 'mention') return row.where === 'comment' ? 'confluence.mentionComment' : 'confluence.mentionPage';
  return 'confluence.comment';
}

/**
 * The counts of one render, as [name, key]: each row drawn as `<rule>.in`; then, for each row of `before` (the rows
 * drawn last time; null: none) whose key and time are no longer drawn and whose record is still there, `<rule>.cleared`
 * when the record's `clearedAt` reaches the row's time, else `<rule>.answered` when its `myComment` (a ticket's
 * `myMove`) does. The key is the row's key and time: no name or text.
 * @param {Array|null} before
 * @param {Array} rows
 * @param {Map<string, object>} byKey the current records, by key
 */
function countsOf(before, rows, byKey) {
  const keyOf = (row) => `${row.key}|${row.time}`;
  const out = rows.map((row) => [`${ruleOf(row)}.in`, keyOf(row)]);
  if (!before) return out;
  const drawn = new Set(rows.map(keyOf));
  const reaches = (t, at) => !!t && ms(t) >= ms(at);
  for (const row of before) {
    const r = byKey.get(row.key);
    if (drawn.has(keyOf(row)) || !r) continue;
    if (reaches(r.clearedAt, row.time)) out.push([`${ruleOf(row)}.cleared`, keyOf(row)]);
    else if (reaches(row.kind === 'conf' ? r.myComment : r.myMove, row.time)) {
      out.push([`${ruleOf(row)}.answered`, keyOf(row)]);
    }
  }
  return out;
}

/** The badge: a 0 hides it. A row's name is the ticket's key, or the page's title. */
function badgeOf(rows) {
  if (!rows.length) return { value: 0, tooltip: '' };
  const n = rows.length;
  const names = rows.slice(0, BADGE_NAMES).map((r) => (r.kind === 'conf' ? r.title || 'Confluence page' : r.id));
  if (n > BADGE_NAMES) names.push(`and ${n - BADGE_NAMES} more`);
  return { value: n, tooltip: `${n} ${n === 1 ? 'needs' : 'need'} you: ${names.join('; ')}` };
}

module.exports = { LOOK_BACK_MS, ASSIGN_COMMENT_MS, isPerson, ticketFacts, pageFacts, hideRecord, merge, reasonOf, doneTo, mentionOver, rowsOf, ruleOf, countsOf, badgeOf };
