'use strict';
// "Needs you" (design note 621): which tickets and pages are waiting on him. Pure functions only: the checks gather
// the reads, the store keeps the records, and these decide what is a fact, how records merge and which are rows.
const { mentionsOf, toText } = require('./adf');

const LOOK_BACK_MS = 7 * 24 * 3600 * 1000;
const ASSIGN_COMMENT_MS = 5 * 60 * 1000;
const TEXT_CHARS = 200;
const DROPPED_MAX = 50;
const BADGE_NAMES = 3;
// closed: a ticket he reported, closed or resolved by anyone else, automation too (Sean, 2026-12-22)
const FACTS = ['mention', 'assigned', 'comment', 'closed'];
// becameAt: when the ticket last became his, from a real history read only (never moved forward to a read's since);
// reopenAt: when anyone last took a ticket's resolution away
const TIMES = ['mineAt', 'becameAt', 'awayAt', 'myComment', 'myMove', 'clearedAt', 'lostAt', 'reopenAt'];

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

/**
 * What one read of a ticket says: the issue, its comments and its history since `since`, oldest first. `changelog`
 * null means the history wasn't read: only the facts its comments give, and whether it is his now. Keys with nothing
 * to say are left out, so a merge keeps what is stored.
 */
function ticketFacts({ issue, comments, changelog, meId, since, dropped, hide = (t) => t }) {
  const gone = goneOf(dropped);
  const recent = (time) => ms(time) >= ms(since);
  const other = (who) => isPerson(who) && who.accountId !== meId;
  const out = { key: 'jira:' + issue.key, kind: 'jira', id: issue.key, title: issue.summary == null ? issue.summary : hide(String(issue.summary)), url: null };
  const put = (k, v) => { if (v) out[k] = v; };

  const all = (comments || []).filter((c) => c && c.author);
  const theirs = all.filter((c) => other(c.author) && recent(c.created));
  const asFact = (c) => factOf(c.id, c.created, c.author, textOf(c.body, hide), 'comment');
  const mentions = theirs.filter((c) => !gone('mention', c.id) && mentionsOf(c.body).includes(meId)).map(asFact);
  put('comment', newest(theirs.filter((c) => !gone('comment', c.id)).map(asFact)));
  const myComment = all.filter((c) => c.author.accountId === meId).reduce((t, c) => later(t, c.created), null);
  put('myComment', myComment);
  let myMove = myComment;
  let mineAt = null;
  const isMine = !!(issue.assignee && issue.assignee.accountId === meId);
  // a read that knows the reporter says whether he is it; a read that doesn't (the tree's) leaves what is stored
  if (issue.reporter !== undefined) out.reported = !!(issue.reporter && issue.reporter.accountId === meId);

  if (changelog) {
    const entries = changelog.filter((e) => e && e.author);
    // not his now: it went away within this read's span or before it, whether or not the span shows the change
    let awayAt = isMine ? null : since;
    let becameAt = null;
    const assigned = [];
    const assigneeItems = [];
    for (const e of entries) {
      if (e.author.accountId === meId) myMove = later(myMove, e.created);
      for (const it of e.items || []) if (it.field === 'assignee') assigneeItems.push({ e, it });
    }
    for (const { e, it } of assigneeItems) {
      if (it.to === meId) {
        mineAt = later(mineAt, e.created);
        becameAt = later(becameAt, e.created);
        // whose it is counts from any time; a row only from within the look-back
        if (other(e.author) && recent(e.created)) assigned.push(assignedFact(e.id, e.created, e.author, all, myComment, hide));
      } else if (it.from === meId) awayAt = later(awayAt, e.created);
    }
    // created already his: the first assignee change starts from him, or there is none and he is the assignee
    const firstFrom = assigneeItems.length ? assigneeItems[0].it.from : isMine ? meId : null;
    if (recent(issue.created) && firstFrom === meId) {
      mineAt = later(mineAt, issue.created);
      becameAt = later(becameAt, issue.created);
      if (other(issue.creator)) assigned.push(assignedFact('created', issue.created, issue.creator, all, myComment, hide));
    }
    if (isMine && !assigneeItems.length) mineAt = later(mineAt, since);
    // a ticket he reported: a resolution set by anyone but him is a close (automation too: it is rare, and a request
    // closed unactioned is his to see); a resolution taken away by anyone ends it
    if (out.reported) {
      const closes = [];
      let reopenAt = null;
      for (const e of entries) {
        const res = (e.items || []).find((it) => it.field === 'resolution');
        if (!res) continue;
        if (!res.to) { reopenAt = later(reopenAt, e.created); continue; }
        if (e.author.accountId === meId || !recent(e.created)) continue;
        const st = (e.items || []).find((it) => it.field === 'status');
        const f = assignedFact(e.id, e.created, e.author, all, myComment, hide);   // with the closer's comment made with it
        f.status = [st && st.toName, res.toName].filter(Boolean).map((x, i) => (i ? `(${x})` : x)).join(' ') || null;
        closes.push(f);
      }
      put('closed', newest(closes));
      put('reopenAt', reopenAt);
    }
    put('assigned', newest(assigned.filter((f) => !gone('assigned', f.id))));
    put('awayAt', awayAt);
    put('becameAt', becameAt);
    // a mention in the description is judged by whoever last changed it, else by its creator at creation
    const changes = entries.filter((e) => (e.items || []).some((it) => it.field === 'description'));
    const last = changes[changes.length - 1];
    const [descBy, descAt, descId] = last ? [last.author, last.created, 'description:' + last.id] : [issue.creator, issue.created, 'description:created'];
    if (other(descBy) && recent(descAt) && !gone('mention', descId) && mentionsOf(issue.description).includes(meId)) {
      mentions.push(factOf(descId, descAt, descBy, '', 'description'));
    }
  } else if (isMine) mineAt = since;

  put('mention', newest(mentions));
  put('mineAt', mineAt);
  put('myMove', myMove);
  return out;
}

// an assignment or a close by `who`, with the text of a comment of theirs made within ASSIGN_COMMENT_MS of it and since
// his own last one, `myComment`, which answered those before. A person's newest: reasonOf keeps that one from being a
// row of its own while this row is in front, so what they said last always shows. An app's nearest: its comments are
// never rows, and an automation may say the same thing after every close
function assignedFact(id, time, who, comments, myComment, hide) {
  const off = (c) => Math.abs(ms(c.created) - ms(time));
  const said = comments.filter((c) => c.author.accountId === who.accountId && off(c) <= ASSIGN_COMMENT_MS
    && after({ time: c.created }, myComment));
  const c = isPerson(who) ? said.pop() : said.reduce((a, b) => (a && off(a) <= off(b) ? a : b), null);
  return factOf(id, time, who, c ? textOf(c.body, hide) : '', 'comment');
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
  const theirs = all.filter((c) => other(userOf(c.authorId)) && ms(c.createdAt) >= ms(since));
  const asFact = (c) => factOf(c.id, c.createdAt, userOf(c.authorId), textOf(c.adf, hide), 'comment');
  const mentions = theirs.filter((c) => !gone('mention', c.id) && mentionsOf(c.adf).includes(meId)).map(asFact);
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
  const myComment = all.filter((c) => c.authorId === meId).reduce((t, c) => later(t, c.createdAt), null);
  put('myComment', myComment);
  put('myMove', myComment);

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
  const had = s.dropped || [];
  const dropped = had.concat((p.dropped || []).filter((id) => !had.includes(id))).slice(-DROPPED_MAX);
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
  out.myMove = later(out.myMove, out.myComment);
  out.dropped = dropped;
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

/** Why a record is a row: the newest reason not yet answered, cleared or lost, or null. */
function reasonOf(r) {
  const base = later(r.clearedAt, r.lostAt);
  const reasons = [];
  if (after(r.mention, later(base, r.myComment))) reasons.push({ why: 'mention', fact: r.mention });
  if (r.kind !== 'conf' && after(r.assigned, later(base, later(r.myMove, r.myComment)))
    && !after({ time: r.awayAt }, r.assigned.time)) reasons.push({ why: 'assigned', fact: r.assigned });
  const ours = r.kind === 'conf' ? !!r.own : !!r.mineAt && (!r.awayAt || ms(r.mineAt) > ms(r.awayAt));
  // a comment made before the ticket last became his isn't one on his ticket (becameAt unknown: since the read's since)
  const sinceHis = (f) => !r.becameAt || ms(f.time) >= ms(r.becameAt);
  // a ticket he reported (Sean, 2026-12-22): someone else's comment on it, and its close by anyone else
  const reported = r.kind !== 'conf' && r.reported === true;
  // a close is answered by any move of his (a reopen, a comment) and ended by a reopen by anyone
  if (reported && after(r.closed, later(base, later(r.myMove, r.reopenAt)))) reasons.push({ why: 'closed', fact: r.closed });
  // the comment the assigner or the closer made with it is that row's text, not a row of its own: while that row is the
  // one in front, and once a move of his after both has answered them. Behind another row, or with that row over some
  // other way (his clear or his move before the comment, a reopen or a reassignment away by someone else), no row shows
  // it, so it is one
  const front = newestReason(reasons);
  const saidWith = (fact) => !!fact && fact.byId === r.comment.byId
    && Math.abs(ms(r.comment.time) - ms(fact.time)) <= ASSIGN_COMMENT_MS
    && ((!!front && front.fact === fact) || !(after(r.comment, r.myMove) || after(fact, r.myMove)));
  if (after(r.comment, later(base, r.myComment)) && ((ours && sinceHis(r.comment)) || reported)
    && !saidWith(r.assigned) && !(reported && saidWith(r.closed))) reasons.push({ why: 'comment', fact: r.comment });
  return newestReason(reasons);
}

/** The rows, newest first. Confluence's only while it is on. */
function rowsOf(records, { confluenceOn }) {
  const rows = [];
  for (const r of records) {
    if (r.kind === 'conf' && !confluenceOn) continue;
    const w = reasonOf(r);
    if (!w) continue;
    const f = w.fact;
    const row = { key: r.key, kind: r.kind, id: r.id, title: r.title, url: r.url, why: w.why, by: f.by, avatar: f.avatar, text: f.text, where: f.where, time: f.time };
    // a page's row in a comment opens the page scrolled to that comment
    if (r.kind === 'conf' && f.where === 'comment' && f.id) row.commentId = String(f.id);
    // a close's new status and resolution, as "Closed (Done)"
    if (w.why === 'closed' && f.status) row.status = f.status;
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

/** A Clear covers everything the record knows of, up to its newest event. */
function clearPartial(r) {
  const at = FACTS.reduce((t, k) => later(t, r[k] && r[k].time), null);
  return at ? { key: r.key, clearedAt: at } : { key: r.key };
}

module.exports = { LOOK_BACK_MS, ASSIGN_COMMENT_MS, isPerson, ticketFacts, pageFacts, hideRecord, merge, reasonOf, rowsOf, ruleOf, countsOf, badgeOf, clearPartial };
