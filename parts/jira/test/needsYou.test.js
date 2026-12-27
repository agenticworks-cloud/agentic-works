'use strict';
const test = require('node:test'); const assert = require('node:assert');
const ny = require('../src/needsYou');
const { ticketFacts, merge, reasonOf, rowsOf, badgeOf, isPerson } = ny;

const ME = 'acc-me';
const T0 = Date.parse('2026-11-10T10:00:00Z');
const MIN = 60 * 1000;
const iso = (ms) => new Date(ms).toISOString();
const at = (m) => iso(T0 + m * MIN); // m minutes after T0
const SINCE = iso(T0 - ny.LOOK_BACK_MS);
const doc = (...content) => ({ type: 'doc', version: 1, content });
const para = (...c) => ({ type: 'paragraph', content: c });
const text = (t) => ({ type: 'text', text: t });
const mention = (id) => ({ type: 'mention', attrs: { id, text: '@x' } });

const person = (accountId, displayName, accountType = 'atlassian') => ({ accountId, displayName, accountType, avatar: null });
const me = person(ME, 'Sean Me');
const ana = Object.assign(person('acc-ana', 'Ana Lima'), { avatar: 'https://example.com/ana.png' });
const ben = person('acc-ben', 'Ben Carter');
const bot = person('acc-bot', 'Automation for Jira', 'app');

const issue = (o = {}) => Object.assign({ key: 'ACME-1', summary: 'Rotate the deploy keys', created: iso(T0 - 30 * 24 * 60 * MIN), description: null, creator: ben, assignee: null }, o);
const comment = (id, author, m, body = doc(para(text('plain words')))) => ({ id, author, created: at(m), updated: at(m), body });
const entry = (id, author, m, ...items) => ({ id, author, created: at(m), items });
const assign = (from, to) => ({ field: 'assignee', from, to });
const status = { field: 'status', from: '1', to: '3' };
const desc = { field: 'description', from: null, to: null };

// the record after a read: ticketFacts merged into nothing stored
const read = (o) => merge(null, ticketFacts(Object.assign({ issue: issue(), comments: [], changelog: [], meId: ME, since: SINCE }, o)));
const why = (r) => { const w = reasonOf(r); return w && w.why; };
// what Clear writes for the record's row, as far as that shows (needsCheck.js's clear), but for when he clicked
const clearPartial = (r) => { const [row] = rowsOf([r], { confluenceOn: true }); return { key: r.key, clearedAt: row.upTo || row.time }; };

test('isPerson: an app is not a person; a missing accountType is', () => {
  assert.strictEqual(isPerson(bot), false);
  assert.strictEqual(isPerson(ben), true);
  assert.strictEqual(isPerson({ accountId: 'acc-x', displayName: 'X' }), true);
  assert.strictEqual(isPerson(null), false);
});

test('mention in a comment by another person is a row until his later comment', () => {
  const r = read({ comments: [comment('c1', ben, 1, doc(para(text('can you   check '), mention(ME))))] });
  const rows = rowsOf([r], { confluenceOn: true });
  assert.strictEqual(rows.length, 1);
  assert.deepStrictEqual(rows[0], {
    key: 'jira:ACME-1', kind: 'jira', id: 'ACME-1', title: 'Rotate the deploy keys', url: null,
    why: 'mention', by: 'Ben Carter', avatar: null, text: 'can you check @x', where: 'comment', time: at(1),
  });
  const r2 = merge(r, { key: r.key, myComment: at(2) });
  assert.deepStrictEqual(rowsOf([r2], { confluenceOn: true }), []);
});

test('a status change does not answer a mention', () => {
  const r = read({
    comments: [comment('c1', ben, 1, doc(para(mention(ME))))],
    changelog: [entry('h1', me, 2, status)],
  });
  assert.strictEqual(r.myMove, at(2));
  assert.strictEqual(why(r), 'mention');
});

test('assignment by another person is answered by any move of his', () => {
  const r = read({ issue: issue({ assignee: me }), changelog: [entry('h1', ana, 1, assign('acc-ben', ME))] });
  const w = reasonOf(r);
  assert.strictEqual(w.why, 'assigned');
  assert.strictEqual(w.fact.by, 'Ana Lima');
  assert.strictEqual(w.fact.avatar, 'https://example.com/ana.png');
  assert.strictEqual(r.mineAt, at(1));
  assert.strictEqual(reasonOf(merge(r, { key: r.key, myMove: at(2) })), null);
  // his comment is a move too
  assert.strictEqual(reasonOf(merge(r, { key: r.key, myComment: at(2) })), null);
  // and so is a change of his in the history read
  const r3 = read({ issue: issue({ assignee: me }), changelog: [entry('h1', ana, 1, assign('acc-ben', ME)), entry('h2', me, 2, status)] });
  assert.strictEqual(reasonOf(r3), null);
  // made along with a status change, in one entry of the history; an entry with nothing in it is passed over
  const together = [{ id: 'h0', author: ana, created: at(0) }, entry('h1', ana, 1, status, assign('acc-ben', ME))];
  assert.strictEqual(why(read({ issue: issue({ assignee: me }), changelog: together })), 'assigned');
});

test('an assignment from before the look-back is not a row, but the ticket is still his', () => {
  const old = -21 * 24 * 60; // 21 days before T0
  const r = read({ issue: issue({ assignee: me }), changelog: [entry('h0', ana, old, assign(null, ME))], comments: [comment('c1', ben, 1)] });
  assert.strictEqual(r.assigned, null);
  assert.strictEqual(r.mineAt, at(old));
  assert.strictEqual(why(r), 'comment');
});

test('self-assignment never counts', () => {
  const r = read({ issue: issue({ assignee: me }), changelog: [entry('h1', me, 1, assign(null, ME))] });
  assert.strictEqual(r.assigned, null);
  assert.strictEqual(r.mineAt, at(1));
  assert.strictEqual(reasonOf(r), null);
});

test('the assigner\'s comment within 5 minutes is the row\'s text', () => {
  const changelog = [entry('h1', ana, 1, assign(null, ME))];
  const r = read({ issue: issue({ assignee: me }), changelog, comments: [comment('c1', ana, 4, doc(para(text('take this one, please'))))] });
  // her comment is also a comment fact, but it is the assignment's text, not a row of its own
  assert.strictEqual(r.comment.id, 'c1');
  assert.deepStrictEqual([reasonOf(r).why, reasonOf(r).fact.text], ['assigned', 'take this one, please']);
  const late = read({ issue: issue({ assignee: me }), changelog, comments: [comment('c1', ana, 7, doc(para(text('later words'))))] });
  const a = late.assigned;
  assert.strictEqual(a.text, '');
  assert.strictEqual(a.by, 'Ana Lima');
});

test('created already assigned to him by another person counts at creation', () => {
  const created = at(-10);
  const r = read({ issue: issue({ created, creator: ana, assignee: me }) });
  assert.strictEqual(why(r), 'assigned');
  assert.strictEqual(r.assigned.time, created);
  assert.strictEqual(r.mineAt, created);
  // assigned to him at creation, then to Ben: the creation still counted, and the move away takes it out
  const away = read({ issue: issue({ created, creator: ana, assignee: ben }), changelog: [entry('h1', ana, 1, assign(ME, 'acc-ben'))] });
  assert.strictEqual(away.assigned.time, created);
  assert.strictEqual(reasonOf(away), null);
  // created by himself: never
  assert.strictEqual(read({ issue: issue({ created, creator: me, assignee: me }) }).assigned, null);
  // created before the look-back: not a fact
  assert.strictEqual(read({ issue: issue({ creator: ana, assignee: me }) }).assigned, null);
});

test('assigned away by someone else takes assignment and comment rows out; a new assignment brings them back', () => {
  const comments = [comment('c1', ben, 2)];
  const mine = read({ issue: issue({ assignee: me }), changelog: [entry('h1', ana, 1, assign(null, ME))], comments });
  assert.strictEqual(why(mine), 'comment');
  const gone = merge(mine, ticketFacts({ issue: issue({ assignee: ben }), comments, changelog: [entry('h1', ana, 1, assign(null, ME)), entry('h2', ana, 3, assign(ME, 'acc-ben'))], meId: ME, since: SINCE }));
  assert.strictEqual(gone.awayAt, at(3));
  assert.strictEqual(reasonOf(gone), null);
  const back = merge(gone, { key: gone.key, mineAt: at(4), assigned: { id: 'h3', time: at(4), by: 'Ana Lima', byId: 'acc-ana', avatar: null, text: '', where: 'comment' } });
  assert.strictEqual(why(back), 'assigned');
  // answered the assignment, the comment from before is back too
  assert.strictEqual(why(merge(back, { key: back.key, myMove: at(5) })), 'comment');
});

test('a comment by another person counts only while the ticket is his', () => {
  const comments = [comment('c1', ben, 2, doc(para(text('the  sign-off\nline is missing'))))];
  const not = read({ comments });
  assert.strictEqual(not.comment.id, 'c1');
  assert.strictEqual(reasonOf(not), null);
  // his throughout the window (no assignee change read)
  const his = read({ issue: issue({ assignee: me }), comments });
  assert.strictEqual(his.mineAt, SINCE);
  assert.deepStrictEqual(reasonOf(his), { why: 'comment', fact: his.comment });
  assert.strictEqual(his.comment.text, 'the sign-off line is missing');
  // his own comment answers it
  assert.strictEqual(reasonOf(merge(his, { key: his.key, myComment: at(3) })), null);
  // a comment from before the look-back is not a fact
  assert.strictEqual(read({ issue: issue({ assignee: me }), comments: [comment('c0', ben, -8 * 24 * 60)] }).comment, null);
});

test('an app\'s comment or change never counts', () => {
  const r = read({
    issue: issue({ assignee: me, created: at(-10), creator: bot, description: doc(para(mention(ME))) }),
    comments: [comment('c1', bot, 2, doc(para(mention(ME))))],
    changelog: [entry('h1', bot, 1, assign(null, ME), desc)],
  });
  assert.strictEqual(r.mention, null);
  assert.strictEqual(r.comment, null);
  assert.strictEqual(r.assigned, null);
  assert.strictEqual(reasonOf(r), null);
});

test('description mention is judged by the newest description change\'s author; his own does not count', () => {
  const description = doc(para(text('owner: '), mention(ME)));
  const r = read({ issue: issue({ description }), changelog: [entry('h1', me, 1, desc), entry('h2', ben, 2, desc)] });
  assert.strictEqual(why(r), 'mention');
  assert.deepStrictEqual([r.mention.where, r.mention.by, r.mention.time, r.mention.text], ['description', 'Ben Carter', at(2), '']);
  const own = read({ issue: issue({ description }), changelog: [entry('h1', ben, 1, desc), entry('h2', me, 2, desc)] });
  assert.strictEqual(own.mention, null);
  // no description change read: the creator at creation, within the look-back
  const fresh = read({ issue: issue({ description, created: at(-10), creator: ana }) });
  assert.strictEqual(fresh.mention.time, at(-10));
  assert.strictEqual(fresh.mention.by, 'Ana Lima');
  assert.strictEqual(read({ issue: issue({ description, creator: ana }) }).mention, null);
  // one taken out stays out
  assert.strictEqual(read({ issue: issue({ description }), changelog: [entry('h2', ben, 2, desc)], stored: { dropped: ['mention:description:h2'] } }).mention, null);
  // no mention of him in the description: nothing
  assert.strictEqual(read({ issue: issue({ description: doc(para(text('no one'))) }), changelog: [entry('h2', ben, 2, desc)] }).mention, null);
});

test('changelog null sets only comment-derived facts', () => {
  const p = ticketFacts({
    issue: issue({ assignee: me, created: at(-10), creator: ana, description: doc(para(mention(ME))) }),
    comments: [comment('c1', ben, 1, doc(para(mention(ME)))), comment('c2', me, 2)],
    changelog: null, meId: ME, since: SINCE,
  });
  assert.strictEqual(p.mention.id, 'c1');
  assert.strictEqual(p.comment.id, 'c1');
  assert.strictEqual(p.myComment, at(2));
  assert.strictEqual(p.myMove, at(2));
  assert.strictEqual(p.mineAt, SINCE);
  for (const k of ['assigned', 'awayAt']) assert.strictEqual(p[k], undefined, k);
  // and no description mention: only c1's
  const q = ticketFacts({ issue: issue({ created: at(-10), creator: ana, description: doc(para(mention(ME))) }), comments: [], changelog: null, meId: ME, since: SINCE });
  assert.strictEqual(q.mention, undefined);
  assert.strictEqual(q.mineAt, undefined);
});

test('dropped ids are never facts again', () => {
  const older = { id: 'c1', time: at(1), by: 'Ben Carter', byId: 'acc-ben', avatar: null, text: 'a', where: 'comment' };
  const c9 = Object.assign({}, older, { id: 'c9', time: at(9) });
  const stored = merge(null, { key: 'jira:ACME-1', kind: 'jira', id: 'ACME-1', mention: c9 });
  const r = merge(stored, { key: stored.key, dropped: ['mention:c9', 'comment:c9'], mention: older });
  assert.strictEqual(r.mention.id, 'c1');
  // a later read that yields c9 again doesn't bring it back
  assert.strictEqual(merge(r, { key: r.key, mention: c9 }).mention.id, 'c1');
  const p = ticketFacts({
    issue: issue(), meId: ME, since: SINCE, changelog: [], stored: { dropped: ['mention:c9', 'comment:c9'] },
    comments: [comment('c1', ben, 1, doc(para(mention(ME)))), comment('c9', ben, 9, doc(para(mention(ME))))],
  });
  assert.strictEqual(p.mention.id, 'c1');
  assert.strictEqual(p.comment.id, 'c1');
});

test('dropped ids are kind-qualified: a mention edited out drops only the mention, not the comment', () => {
  const c9 = { id: 'c9', time: at(9), by: 'Ben Carter', byId: 'acc-ben', avatar: null, text: 'a', where: 'comment' };
  const stored = merge(null, { key: 'jira:ACME-1', kind: 'jira', id: 'ACME-1', mention: c9, comment: c9 });
  const r = merge(stored, { key: stored.key, dropped: ['mention:c9'] });
  assert.strictEqual(r.mention, null);
  assert.strictEqual(r.comment.id, 'c9');
  const p = ticketFacts({ issue: issue(), meId: ME, since: SINCE, changelog: [], stored: { dropped: ['mention:c9'] },
    comments: [comment('c9', ben, 9, doc(para(mention(ME))))] });
  assert.strictEqual(p.mention, undefined);
  assert.strictEqual(p.comment.id, 'c9');
  const q = ticketFacts({ issue: issue(), meId: ME, since: SINCE, changelog: [entry('h1', ana, 1, assign(null, ME))], stored: { dropped: ['assigned:h1'] } });
  assert.strictEqual(q.assigned, undefined);
});

test('merge keeps bodySeen once set, and drops it only with its mention id', () => {
  const seen = { id: 'body:9@x', time: at(1), by: 'Ana Lima', byId: 'acc-ana', avatar: null };
  const r = merge(null, { key: 'conf:9', kind: 'conf', id: '9', bodySeen: seen });
  assert.deepStrictEqual(r.bodySeen, seen);
  const later = Object.assign({}, seen, { id: 'body:9@y', time: at(5) });
  assert.deepStrictEqual(merge(r, { key: 'conf:9', bodySeen: later }).bodySeen, seen, 'a partial only fills an empty one');
  assert.strictEqual(merge(r, { key: 'conf:9' }).bodySeen.id, seen.id);
  const gone = merge(r, { key: 'conf:9', dropped: ['mention:' + seen.id] });
  assert.strictEqual(gone.bodySeen, null);
  assert.deepStrictEqual(merge(gone, { key: 'conf:9', bodySeen: later }).bodySeen, later, 'a new sighting after a drop');
});

test('merge keeps the newer of each fact and unknown keys', () => {
  const f = (id, m) => ({ id, time: at(m), by: 'Ben Carter', byId: 'acc-ben', avatar: null, text: id, where: 'comment' });
  const stored = { x: 1, key: 'jira:ACME-1', kind: 'jira', id: 'ACME-1', title: 'T', url: 'https://example.atlassian.net/browse/ACME-1', mention: f('c5', 5), myComment: at(6), dropped: Array.from({ length: 50 }, (_, i) => 'd' + i) };
  const r = merge(stored, { key: 'jira:ACME-1', title: 'T2', url: null, mention: f('c2', 2), myComment: at(3), dropped: ['d3', 'new'] });
  assert.strictEqual(r.x, 1);
  assert.strictEqual(r.mention.id, 'c5');
  assert.strictEqual(r.myComment, at(6));
  assert.strictEqual(r.myMove, at(6), 'myMove is at least myComment');
  assert.strictEqual(r.title, 'T2');
  assert.strictEqual(r.url, stored.url, 'a null url keeps the stored one');
  assert.strictEqual(r.dropped.length, 50);
  assert.strictEqual(r.dropped[49], 'new');
  assert.strictEqual(r.dropped[0], 'd1');
  // a newer fact replaces; a tie takes the incoming one (an edit's new text)
  assert.strictEqual(merge(r, { key: r.key, mention: f('c7', 7) }).mention.id, 'c7');
  assert.strictEqual(merge(r, { key: r.key, mention: Object.assign(f('c5', 5), { text: 'edited' }) }).mention.text, 'edited');
  // merging changes nothing when nothing is new
  assert.deepStrictEqual(merge(r, { key: r.key }), r);
});

test('a Clear of the row covers what came before it, and a newer event brings one back', () => {
  const r = read({ comments: [comment('c1', ben, 1, doc(para(mention(ME)))), comment('c2', ana, 3, doc(para(mention(ME))))] });
  const cleared = merge(r, clearPartial(r));
  assert.strictEqual(reasonOf(cleared), null);
  const again = merge(cleared, ticketFacts({ issue: issue(), changelog: [], meId: ME, since: SINCE, comments: [comment('c3', ben, 4, doc(para(mention(ME))))] }));
  assert.strictEqual(reasonOf(again).fact.id, 'c3');
});

test('lostAt after every reason takes the row out', () => {
  const r = read({ comments: [comment('c1', ben, 1, doc(para(mention(ME))))] });
  assert.strictEqual(reasonOf(merge(r, { key: r.key, lostAt: at(2) })), null);
  assert.strictEqual(why(merge(r, { key: r.key, lostAt: at(0) })), 'mention');
});

test('several reasons: the row shows the newest', () => {
  const r = read({
    issue: issue({ assignee: me }),
    changelog: [entry('h1', ana, 3, assign(null, ME))],
    comments: [comment('c0', ben, 0), comment('c1', ben, 1, doc(para(mention(ME))))],
  });
  assert.strictEqual(why(r), 'assigned');
  // his move answers the assignment, not the mention
  assert.strictEqual(why(merge(r, { key: r.key, myMove: at(4) })), 'mention');
});

test('conf rows need confluenceOn; conf comment counts only when own', () => {
  const f = (id, m) => ({ id, time: at(m), by: 'Ben Carter', byId: 'acc-ben', avatar: null, text: 'hi', where: 'comment' });
  const page = merge(null, { key: 'conf:12345', kind: 'conf', id: '12345', title: 'Release checklist v8', url: null, mention: f('m1', 1) });
  assert.strictEqual(rowsOf([page], { confluenceOn: true }).length, 1);
  assert.deepStrictEqual(rowsOf([page], { confluenceOn: false }), []);
  const other = merge(null, { key: 'conf:2', kind: 'conf', id: '2', title: 'Theirs', comment: f('k1', 1) });
  assert.strictEqual(reasonOf(other), null);
  const own = merge(other, { key: 'conf:2', own: true });
  assert.strictEqual(why(own), 'comment');
  assert.strictEqual(reasonOf(merge(own, { key: 'conf:2', myComment: at(2) })), null);
});

test("a page row in a comment carries the comment's id, to open the page at it; a body mention and a ticket row don't", () => {
  const f = (id, m, where) => ({ id, time: at(m), by: 'Ben Carter', byId: 'acc-ben', avatar: null, text: 'hi', where });
  const inComment = merge(null, { key: 'conf:1', kind: 'conf', id: '1', title: 'A', mention: f('5001', 1, 'comment') });
  const inBody = merge(null, { key: 'conf:2', kind: 'conf', id: '2', title: 'B', mention: f('body:2@x', 2, 'body') });
  const ticket = read({ comments: [comment('c1', ben, 3, doc(para(mention(ME))))] });
  const rows = rowsOf([inComment, inBody, ticket], { confluenceOn: true });
  assert.deepStrictEqual(rows.map((r) => [r.key, r.commentId]), [['jira:ACME-1', undefined], ['conf:2', undefined], ['conf:1', '5001']]);
  assert.ok(!('commentId' in rows[0]) && !('commentId' in rows[1]));
});

test('rowsOf orders newest first and badgeOf words the tooltip', () => {
  const r1 = read({ comments: [comment('c1', ben, 1, doc(para(mention(ME))))] });
  const r2 = read({ issue: issue({ key: 'ACME-2' }), comments: [comment('c2', ben, 3, doc(para(mention(ME))))] });
  const pg = merge(null, { key: 'conf:9', kind: 'conf', id: '9', title: 'Page', mention: { id: 'm', time: at(0), by: 'Ana Lima', byId: 'acc-ana', avatar: null, text: '', where: 'body' } });
  const rows = rowsOf([r1, pg, r2], { confluenceOn: true });
  assert.deepStrictEqual(rows.map((r) => r.id), ['ACME-2', 'ACME-1', '9']);
  assert.deepStrictEqual(badgeOf(rows), { value: 3, tooltip: '3 need you: ACME-2; ACME-1; Page' });
  assert.deepStrictEqual(badgeOf(rows.slice(1, 2)), { value: 1, tooltip: '1 needs you: ACME-1' });
  assert.deepStrictEqual(badgeOf([]), { value: 0, tooltip: '' });
  const five = [1, 2, 3, 4, 5].map((n) => read({ issue: issue({ key: 'ACME-' + n }), comments: [comment('c' + n, ben, n, doc(para(mention(ME))))] }));
  const b = badgeOf(rowsOf(five, { confluenceOn: true }));
  assert.strictEqual(b.value, 5);
  assert.strictEqual(b.tooltip, '5 need you: ACME-5; ACME-4; ACME-3; and 2 more');
});

// pageFacts: what one read of a Confluence page says (rules 4 and 5). `o`: the thread it replies in, or foot: false for
// one on a piece of the text; without, it starts a thread at the page's foot
const pc = (id, author, m, adf = doc(para(text('plain words'))), o = {}) => ({ id, thread: id, foot: true, authorId: author.accountId, createdAt: at(m), adf, ...o });
const people = new Map([me, ana, ben, bot].map((u) => [u.accountId, u]));
const pageHit = (by, o = {}) => Object.assign({ id: '12345', type: 'page', title: 'Release checklist v8', pageId: '12345', by: { accountId: by.accountId, displayName: by.displayName }, webUrl: 'https://example.atlassian.net/wiki/x' }, o);
const pf = (o) => ny.pageFacts(Object.assign({ pageId: '12345', title: 'Release checklist v8', url: null, own: false, hits: [], bodyRead: false, comments: [], users: people, meId: ME, since: SINCE, stored: null, now: at(30) }, o));

test('pageFacts: a comment mention is that comment\'s, by its author at its creation; apps and his own never count', () => {
  const p = pf({ comments: [pc('k1', ben, 1, doc(para(text('see '), mention(ME)))), pc('k2', bot, 5, doc(para(mention(ME)))), pc('k3', me, 3, doc(para(mention(ME))))] });
  assert.deepStrictEqual(p.mention, { id: 'k1', time: at(1), by: 'Ben Carter', byId: 'acc-ben', avatar: null, text: 'see @x', where: 'comment' });
  assert.strictEqual(p.key, 'conf:12345');
  assert.strictEqual(p.kind, 'conf');
  assert.strictEqual(p.myComment, at(3));
  assert.strictEqual(p.myMove, at(3));
  assert.strictEqual(p.comment, undefined, 'not his page: no comment fact');
  assert.strictEqual(p.own, undefined);
});

test('pageFacts: a page-body mention is dated now by the last editor, skipped when that is him, and keeps its first time', () => {
  const p = pf({ hits: [pageHit(ana)] });
  assert.strictEqual(p.mention.time, at(30));
  assert.strictEqual(p.mention.by, 'Ana Lima');
  assert.strictEqual(p.mention.avatar, 'https://example.com/ana.png');
  assert.strictEqual(p.mention.where, 'body');
  assert.strictEqual(pf({ hits: [pageHit(me)] }).mention, undefined);
  assert.strictEqual(pf({ hits: [pageHit(bot)] }).mention, undefined);
  // a later poll, the page since edited by him: the stored mention's time and person stay
  const stored = merge(null, p);
  const later = pf({ hits: [pageHit(me)], stored, now: at(50) });
  assert.deepStrictEqual(later.mention, stored.mention);
  assert.deepStrictEqual(stored.bodySeen, { id: p.mention.id, time: at(30), by: 'Ana Lima', byId: 'acc-ana', avatar: 'https://example.com/ana.png' });
});

test('pageFacts: a page edit after an answered newer comment mention brings no row back', () => {
  // Ana's body mention at T1, Ben's comment mention at T2, his answer at T3, the page edited at T4
  let r = merge(null, pf({ hits: [pageHit(ana)], now: at(1) }));
  const ks = [pc('k2', ben, 2, doc(para(mention(ME))))];
  r = merge(r, pf({ stored: r, comments: ks, now: at(2) }));
  assert.strictEqual(r.mention.id, 'k2');
  r = merge(r, pf({ stored: r, comments: ks.concat(pc('k3', me, 3)), now: at(3) }));
  assert.strictEqual(reasonOf(r), null);
  r = merge(r, pf({ stored: r, hits: [pageHit(ben)], comments: ks.concat(pc('k3', me, 3)), now: at(4) }));
  assert.strictEqual(reasonOf(r), null);
});

test('pageFacts: a comment by someone else on his page is a comment fact', () => {
  const p = pf({ own: true, comments: [pc('k1', ben, 1), pc('k2', ana, 2), pc('k3', bot, 4)] });
  assert.strictEqual(p.own, true);
  assert.strictEqual(p.comment.id, 'k2');
  assert.strictEqual(p.comment.text, 'plain words');
  assert.strictEqual(pf({ own: true, comments: [pc('k0', ben, -20000)] }).comment, undefined, 'older than since');
});

test('pageFacts: a stored mention or comment the read no longer yields is dropped', () => {
  const stored = merge(null, pf({ own: true, comments: [pc('k1', ben, 1, doc(para(mention(ME)))), pc('k2', ana, 2)] }));
  assert.deepStrictEqual([stored.mention.id, stored.comment.id], ['k1', 'k2']);
  // k1 edited, the mention gone; k2 deleted
  const p = pf({ own: true, stored, comments: [pc('k1', ben, 1)] });
  assert.deepStrictEqual(p.dropped.sort(), ['comment:k2', 'mention:k1', 'mention:k2']);
  const kept = merge(stored, p);
  assert.strictEqual(kept.mention, null);
  // a body mention goes only when the body was checked and the page no longer mentions him
  const body = merge(null, pf({ hits: [pageHit(ana)] }));
  assert.strictEqual(pf({ stored: body }).dropped, undefined);
  assert.deepStrictEqual(pf({ stored: body, bodyRead: true }).dropped, ['mention:' + body.mention.id]);
  assert.strictEqual(merge(body, pf({ stored: body, bodyRead: true })).bodySeen, null);
  assert.strictEqual(pf({ stored: body, bodyRead: true, hits: [pageHit(ana)] }).dropped, undefined);
  // dropped ids stay gone
  const gone = merge(stored, p);
  assert.strictEqual(pf({ own: true, stored: gone, comments: [pc('k1', ben, 1, doc(para(mention(ME))))] }).mention, undefined);
});

test("the assigner's comment made with the assignment is no row of its own, even once a move answered the assignment", () => {
  const r = read({
    issue: issue({ assignee: me }),
    changelog: [entry('h1', ana, 2, assign(null, ME)), entry('h2', me, 20, status)],
    comments: [comment('c1', ana, 3, doc(para(text('take this one'))))],
  });
  assert.deepStrictEqual([r.comment, r.dropped, r.assigned.text], [null, ['comment:c1'], 'take this one'], 'answered: taken out');
  assert.strictEqual(reasonOf(r), null);
  // a later comment of hers is a row of its own
  const more = merge(r, ticketFacts({ issue: issue({ assignee: me }), changelog: [], meId: ME, since: SINCE,
    comments: [comment('c1', ana, 3), comment('c2', ana, 30, doc(para(text('any news?'))))] }));
  assert.deepStrictEqual([why(more), reasonOf(more).fact.id], ['comment', 'c2']);
});

test('a comment made before the ticket became his is no row once it is his (becameAt)', () => {
  const carl = 'acc-carl';
  const days = (d) => d * 24 * 60;
  // Ben comments while it is Carl's; four days later Ana assigns it to him; he moves it
  const r = read({
    issue: issue({ assignee: me }),
    changelog: [entry('h1', ana, 0, assign(carl, ME)), entry('h2', me, 10, status)],
    comments: [comment('c1', ben, -days(4))],
  });
  assert.strictEqual(r.becameAt, at(0));
  assert.strictEqual(r.comment.id, 'c1');
  assert.strictEqual(reasonOf(r), null);
  // a read of comments alone (no history) can't bring it back either
  const again = merge(r, ticketFacts({ issue: issue({ assignee: me }), changelog: null, meId: ME, since: SINCE, comments: [comment('c1', ben, -days(4))] }));
  assert.strictEqual(reasonOf(again), null);
  // a comment after it became his is a row
  const after = merge(again, ticketFacts({ issue: issue({ assignee: me }), changelog: null, meId: ME, since: SINCE, comments: [comment('c2', ben, 30)] }));
  assert.deepStrictEqual([why(after), reasonOf(after).fact.id], ['comment', 'c2']);
  // only a real changelog moves it: a history read with no assignee change leaves it, a later reassignment to him moves it
  assert.strictEqual(merge(r, ticketFacts({ issue: issue({ assignee: me }), changelog: [], meId: ME, since: at(40) })).becameAt, at(0));
  const back = merge(r, ticketFacts({ issue: issue({ assignee: me }), changelog: [entry('h3', ana, 50, assign(carl, ME))], meId: ME, since: at(40) }));
  assert.strictEqual(back.becameAt, at(50));
  // created already his counts from its creation
  assert.strictEqual(read({ issue: issue({ created: at(-10), creator: ana, assignee: me }) }).becameAt, at(-10));
  // one made before the read doesn't: it may have been another's in between, which this history hasn't got
  assert.strictEqual(read({ issue: issue({ creator: ana, assignee: me }) }).becameAt, null);
});

test('a history read that finds the ticket no longer his sets awayAt to at least its since', () => {
  const carl = person('acc-carl', 'Carl Doe');
  const r = read({ issue: issue({ assignee: me }), changelog: [entry('h1', ana, 0, assign(null, ME))] });
  assert.strictEqual(why(r), 'assigned');
  // the read's span starts after the reassignment away: the history says nothing, the assignee does
  const p = ticketFacts({ issue: issue({ assignee: carl }), comments: [], changelog: [], meId: ME, since: at(27) });
  assert.strictEqual(p.awayAt, at(27));
  assert.strictEqual(reasonOf(merge(r, p)), null);
  // still his: no awayAt
  assert.strictEqual(ticketFacts({ issue: issue({ assignee: me }), comments: [], changelog: [], meId: ME, since: at(27) }).awayAt, undefined);
  // history not read: nothing said
  assert.strictEqual(ticketFacts({ issue: issue({ assignee: carl }), comments: [], changelog: null, meId: ME, since: at(27) }).awayAt, undefined);
});

test('a page row with no title is named "Confluence page" in the badge', () => {
  const pg = merge(null, { key: 'conf:9', kind: 'conf', id: '9', title: null, mention: { id: 'm', time: at(0), by: 'Ana Lima', byId: 'acc-ana', avatar: null, text: '', where: 'body' } });
  assert.deepStrictEqual(badgeOf(rowsOf([pg], { confluenceOn: true })), { value: 1, tooltip: '1 needs you: Confluence page' });
});

test('constants', () => {
  assert.strictEqual(ny.LOOK_BACK_MS, 7 * 24 * 3600 * 1000);
  assert.strictEqual(ny.ASSIGN_COMMENT_MS, 5 * 60 * 1000);
});

test('a record is hidden before its 200-character cut, its title too', () => {
  const K = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('');
  const hide = (t) => t.split(K).join('[secret ' + 'hidden: AWS access key]');
  const body = doc(para(text('x'.repeat(190) + ' ' + K)));
  const r = ticketFacts({ issue: issue({ summary: 'Rotate ' + K, assignee: me }), comments: [comment('c1', ana, 5, body)], changelog: null, meId: ME, since: SINCE, hide });
  assert.ok(!JSON.stringify(r).includes(K), 'no key survives a cut that would split it');
  assert.strictEqual(r.title, 'Rotate [secret ' + 'hidden: AWS access key]');
  assert.ok(!r.comment.text.includes('AKIA'), 'not even the start of the key');
  const short = ticketFacts({ issue: issue({ assignee: me }), comments: [comment('c2', ana, 6, doc(para(text('see ' + K))))], changelog: null, meId: ME, since: SINCE, hide });
  assert.strictEqual(short.comment.text, 'see [secret ' + 'hidden: AWS access key]');
  const pg = ny.pageFacts({ pageId: '9', title: 'Plan ' + K, url: null, own: false, hits: [], comments: [], users: new Map(), meId: ME, since: SINCE, now: at(0), hide });
  assert.strictEqual(pg.title, 'Plan [secret ' + 'hidden: AWS access key]');
});

test('hideRecord hides a stored record title and every fact text', () => {
  const K = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('');
  const hide = (t) => t.split(K).join('H');
  const r = { key: 'jira:A-1', title: 'T ' + K, mention: { id: 'm', text: K }, comment: { id: 'c', text: 'a' + ' ' + K }, assigned: { id: 'a', text: K }, other: 1 };
  assert.deepStrictEqual(ny.hideRecord(r, hide), { key: 'jira:A-1', title: 'T H', mention: { id: 'm', text: 'H' }, comment: { id: 'c', text: 'a H' }, assigned: { id: 'a', text: 'H' }, other: 1 });
  assert.deepStrictEqual(ny.hideRecord({ key: 'k', title: null }, hide), { key: 'k', title: null });
});

const rowOf = (key, kind, why, m, where) => ({ key, kind, why, where, time: at(m) });

test('ruleOf names each row by its rule', () => {
  assert.strictEqual(ny.ruleOf(rowOf('jira:ACME-1', 'jira', 'mention', 0, 'comment')), 'jira.mention');
  assert.strictEqual(ny.ruleOf(rowOf('jira:ACME-1', 'jira', 'assigned', 0)), 'jira.assigned');
  assert.strictEqual(ny.ruleOf(rowOf('jira:ACME-1', 'jira', 'comment', 0, 'comment')), 'jira.comment');
  assert.strictEqual(ny.ruleOf(rowOf('conf:9', 'conf', 'mention', 0, 'comment')), 'confluence.mentionComment');
  assert.strictEqual(ny.ruleOf(rowOf('conf:9', 'conf', 'mention', 0, 'body')), 'confluence.mentionPage');
  assert.strictEqual(ny.ruleOf(rowOf('conf:9', 'conf', 'comment', 0, 'comment')), 'confluence.comment');
});

test('countsOf counts each row drawn as in, once the rows are the same each time', () => {
  const rows = [rowOf('jira:ACME-1', 'jira', 'assigned', 5), rowOf('conf:9', 'conf', 'mention', 3, 'body')];
  assert.deepStrictEqual(ny.countsOf(null, rows, new Map()), [
    ['jira.assigned.in', `jira:ACME-1|${at(5)}`], ['confluence.mentionPage.in', `conf:9|${at(3)}`]]);
  assert.deepStrictEqual(ny.countsOf(rows, rows, new Map()).length, 2, 'rows still drawn have not left');
});

test('countsOf counts a row that left as cleared when the record was cleared, answered when he moved or commented', () => {
  const before = [rowOf('jira:ACME-1', 'jira', 'comment', 5), rowOf('jira:ACME-2', 'jira', 'mention', 6, 'comment'),
    rowOf('conf:9', 'conf', 'mention', 7, 'comment'), rowOf('conf:8', 'conf', 'comment', 8, 'comment')];
  const byKey = new Map([
    ['jira:ACME-1', { key: 'jira:ACME-1', clearedAt: at(5) }],
    ['jira:ACME-2', { key: 'jira:ACME-2', myMove: at(9) }],
    ['conf:9', { key: 'conf:9', myComment: at(7) }],
    ['conf:8', { key: 'conf:8', clearedAt: at(9), myComment: at(9) }]]);
  assert.deepStrictEqual(ny.countsOf(before, [], byKey), [
    ['jira.comment.cleared', `jira:ACME-1|${at(5)}`], ['jira.mention.answered', `jira:ACME-2|${at(6)}`],
    ['confluence.mentionComment.answered', `conf:9|${at(7)}`], ['confluence.comment.cleared', `conf:8|${at(8)}`]]);
});

test('countsOf counts nothing for a row that left with its record gone, or neither cleared nor answered', () => {
  const before = [rowOf('jira:ACME-1', 'jira', 'assigned', 5), rowOf('jira:ACME-2', 'jira', 'assigned', 6)];
  // a page's myMove is no answer; a record cleared or answered before the row's time is not what took the row out
  const byKey = new Map([['jira:ACME-2', { key: 'jira:ACME-2', clearedAt: at(4), myMove: at(5) }]]);
  assert.deepStrictEqual(ny.countsOf(before, [], byKey), []);
  assert.deepStrictEqual(ny.countsOf([rowOf('conf:9', 'conf', 'mention', 5, 'body')], [], new Map([['conf:9', { key: 'conf:9', myMove: at(9) }]])), []);
});

// ---- tickets he reported (Sean, 2026-12-22): a comment by someone else, and a close by anyone else, are rows
const closeTo = (statusName, resolutionName, resolutionId = '10') => [
  { field: 'resolution', from: null, to: resolutionId, toName: resolutionName },
  { field: 'status', from: '1', to: '5', toName: statusName },
];
const reopen = [{ field: 'resolution', from: '10', to: null, toName: null }, { field: 'status', from: '5', to: '4', toName: 'Reopened' }];
const reported = (o = {}) => issue(Object.assign({ reporter: me, assignee: ana }, o));

test('a ticket he reported: a comment by another person is a row, though the ticket is not his', () => {
  const r = read({ issue: reported(), comments: [comment('c1', ben, 1)] });
  assert.strictEqual(r.reported, true);
  assert.strictEqual(why(r), 'comment');
  // not his and not reported by him: no row, as before
  assert.strictEqual(why(read({ issue: reported({ reporter: ben }), comments: [comment('c1', ben, 1)] })), null);
});

test('a ticket he reported, closed by another person with a comment: one row, the close, with the comment as its text', () => {
  const r = read({
    issue: reported(),
    // the comment a little after the close: still the close's text, not a newer comment row
    comments: [comment('c1', ana, 1.1, doc(para(text('role created in stage'))))],
    changelog: [entry('h1', ana, 1, ...closeTo('Closed', 'Done'))],
  });
  const rows = rowsOf([r], { confluenceOn: true });
  assert.strictEqual(rows.length, 1);
  assert.deepStrictEqual([rows[0].why, rows[0].by, rows[0].text, rows[0].status, rows[0].time], ['closed', 'Ana Lima', 'role created in stage', 'Closed (Done)', at(1)]);
  // a comment of hers well after the close is a row of its own
  const later = merge(r, ticketFacts({ issue: reported(), comments: [comment('c2', ana, 9)], changelog: [], meId: ME, since: SINCE }));
  assert.strictEqual(why(later), 'comment');
  // another person's comment just after the close isn't its text: a row of its own, and the newer one
  const others = read({ issue: reported(), comments: [comment('c1', ben, 1.1)], changelog: [entry('h1', ana, 1, ...closeTo('Closed', 'Done'))] });
  assert.deepStrictEqual(rowsOf([others], { confluenceOn: true }).map((x) => [x.why, x.time]), [['comment', at(1.1)]]);
  assert.strictEqual(others.closed.text, '');
});

test('a close by automation counts; its comment alone does not', () => {
  const r = read({
    issue: reported({ assignee: null }),
    comments: [comment('c1', bot, 1)],
    changelog: [entry('h1', bot, 1, ...closeTo('Closed-Verified', 'No longer applicable', '7'))],
  });
  const rows = rowsOf([r], { confluenceOn: true });
  assert.deepStrictEqual(rows.map((x) => [x.why, x.by, x.status]), [['closed', 'Automation for Jira', 'Closed-Verified (No longer applicable)']]);
});

test('a close by him, of a ticket he did not report, or from before the look-back is no row', () => {
  const own = read({ issue: reported(), changelog: [entry('h1', me, 1, ...closeTo('Closed', 'Done'))] });
  assert.deepStrictEqual([why(own), own.closed], [null, null], 'his own close is no fact at all');
  const notHis = read({ issue: reported({ reporter: ben, assignee: me }), changelog: [entry('h1', ana, 1, ...closeTo('Closed', 'Done'))] });
  assert.deepStrictEqual([why(notHis), notHis.closed], [null, null], 'a close of a ticket he did not report is no fact');
  // one he had been made the reporter of, closed for him, and Ben's report by now: nothing of that is kept
  const hands = (id, m, from, to) => entry(id, ana, m, { field: 'reporter', from, to });
  const handedOn = read({ issue: reported({ reporter: ben, assignee: me }),
    changelog: [hands('h0', 0, 'acc-ben', ME), entry('h1', ana, 1, ...closeTo('Closed', 'Done')), hands('h2', 2, ME, 'acc-ben')] });
  assert.deepStrictEqual([why(handedOn), handedOn.closed, handedOn.reporterAt], [null, null, null]);
  const old = entry('h1', ana, 0, ...closeTo('Closed', 'Done'));
  old.created = iso(T0 - ny.LOOK_BACK_MS - MIN);
  assert.strictEqual(why(read({ issue: reported(), changelog: [old] })), null);
});

test('a close is answered by his move (a reopen, a comment), and taken out by a reopen by anyone', () => {
  const r = read({ issue: reported(), changelog: [entry('h1', ana, 1, ...closeTo('Closed', 'Done'))] });
  assert.strictEqual(why(r), 'closed');
  assert.strictEqual(why(merge(r, ticketFacts({ issue: reported(), comments: [], changelog: [entry('h2', me, 2, ...reopen)], meId: ME, since: SINCE }))), null);
  assert.strictEqual(why(merge(r, ticketFacts({ issue: reported(), comments: [], changelog: [entry('h2', ben, 2, ...reopen)], meId: ME, since: SINCE }))), null);
  assert.strictEqual(why(merge(r, { key: r.key, myComment: at(3) })), null);
  // closed again after the reopen: a row again
  const again = merge(merge(r, ticketFacts({ issue: reported(), comments: [], changelog: [entry('h2', ben, 2, ...reopen)], meId: ME, since: SINCE })),
    ticketFacts({ issue: reported(), comments: [], changelog: [entry('h3', ana, 4, ...closeTo('Closed', 'Done'))], meId: ME, since: SINCE }));
  assert.strictEqual(why(again), 'closed');
  // closed, reopened and closed again in one read: the newest close is the row
  const twice = read({ issue: reported(), changelog: [entry('h1', ana, 1, ...closeTo('Closed', 'Done')), entry('h2', ben, 2, ...reopen),
    entry('h3', ana, 4, ...closeTo('Closed', 'Done'))] });
  assert.deepStrictEqual([why(twice), twice.closed.time], ['closed', at(4)]);
});

test('Clear covers a close; a later read that finds him no longer the reporter takes the rows out', () => {
  const r = read({ issue: reported(), comments: [comment('c1', ben, 2)], changelog: [entry('h1', ana, 1, ...closeTo('Closed', 'Done'))] });
  assert.strictEqual(why(merge(r, clearPartial(r))), null);
  assert.strictEqual(why(merge(r, ticketFacts({ issue: reported({ reporter: ben }), comments: [], changelog: [], meId: ME, since: SINCE }))), null);
});

// a comment made with a close or an assignment is that row's text: with the row over, nothing else would show it
const shown = (r) => { const w = reasonOf(r); return w && [w.why, w.fact.text]; };

test("the closer's comment made once the close's row is over is a row of its own", () => {
  const close = entry('h1', ana, 1, ...closeTo('Closed', 'Done'));
  const said = comment('c1', ana, 3, doc(para(text('role created, try it now'))));
  const then = (r, changelog = [close]) => merge(r, ticketFacts({ issue: reported(), comments: [said], changelog, meId: ME, since: SINCE }));
  // the close's row still open: one row, the close, with her words
  assert.deepStrictEqual(shown(then(null)), ['closed', 'role created, try it now']);
  // cleared before she wrote it; a read without the history (the tree's) says the same
  const first = read({ issue: reported(), changelog: [close] });
  const cleared = merge(first, clearPartial(first));
  assert.strictEqual(shown(cleared), null);
  assert.deepStrictEqual(shown(then(cleared)), ['comment', 'role created, try it now']);
  assert.deepStrictEqual(shown(then(cleared, null)), ['comment', 'role created, try it now']);
  // a move of his (no comment) before she wrote it answered the close alone; one after it answers both
  assert.deepStrictEqual(shown(then(null, [close, entry('h2', me, 2, status)])), ['comment', 'role created, try it now']);
  assert.strictEqual(shown(then(null, [close, entry('h2', me, 4, status)])), null);
  // cleared once she had written it: covered
  assert.strictEqual(shown(merge(then(null), clearPartial(then(null)))), null);
  // on a ticket of his that Ben is the reporter of from before that move, the close was over, and hers waits for a comment
  const bens = entry('h3', ben, 3.5, { field: 'reporter', from: ME, to: 'acc-ben' });
  const his = merge(then(null), ticketFacts({ issue: issue({ reporter: ben, assignee: me }), comments: [said],
    changelog: [entry('h0', ben, 0, assign('acc-ana', ME)), close, bens, entry('h2', me, 4, status)], meId: ME, since: SINCE }));
  assert.deepStrictEqual(shown(his), ['comment', 'role created, try it now']);
});

test('a reopen by someone else takes the close out, not what the closer said with it', () => {
  const close = entry('h1', ana, 1, ...closeTo('Closed', 'Done'));
  // she wrote it after the reopen, or before: he has answered neither
  for (const [said, opened] of [[3, 2], [2, 3]]) {
    const r = read({ issue: reported(), comments: [comment('c1', ana, said)], changelog: [close, entry('h2', ben, opened, ...reopen)] });
    assert.strictEqual(why(r), 'comment', `said at ${said}, reopened at ${opened}`);
  }
  // his own reopen after it is his answer to both
  assert.strictEqual(why(read({ issue: reported(), comments: [comment('c1', ana, 2)], changelog: [close, entry('h2', me, 3, ...reopen)] })), null);
});

test("the assigner's comment made once the assignment's row is over is a row of its own", () => {
  const given = entry('h1', ana, 1, assign(null, ME));
  const comments = [comment('c1', ana, 3, doc(para(text('by Friday, please'))))];
  const his = issue({ assignee: me });
  // cleared before she wrote it
  const first = read({ issue: his, changelog: [given] });
  const later = merge(merge(first, clearPartial(first)), ticketFacts({ issue: his, comments, changelog: [given], meId: ME, since: SINCE }));
  assert.deepStrictEqual(shown(later), ['comment', 'by Friday, please']);
  // moved before she wrote it
  assert.deepStrictEqual(shown(read({ issue: his, comments, changelog: [given, entry('h2', me, 2, status)] })), ['comment', 'by Friday, please']);
  // assigned away since: no row on a ticket that isn't his, one on a ticket he reported
  const away = [given, entry('h2', ana, 2, assign(ME, 'acc-ben'))];
  assert.strictEqual(shown(read({ issue: issue({ assignee: ben }), comments, changelog: away })), null);
  assert.deepStrictEqual(shown(read({ issue: reported({ assignee: ben }), comments, changelog: away })), ['comment', 'by Friday, please']);
});

test('a move of his between the comment and the close, or the assignment, answers neither', () => {
  const comments = [comment('c1', ana, 1, doc(para(text('which account?'))))];
  const moved = entry('h1', me, 2, status);   // no comment: it answers no question
  const close = entry('h2', ana, 3, ...closeTo('Closed', 'Done'));
  assert.deepStrictEqual(shown(read({ issue: reported(), comments, changelog: [moved] })), ['comment', 'which account?']);
  assert.deepStrictEqual(shown(read({ issue: reported(), comments, changelog: [moved, close] })), ['closed', 'which account?']);
  // reopened by someone else: her question is a row of its own again, and another move of his doesn't answer that
  const again = entry('h4', me, 5, status);
  const opened = [moved, close, entry('h3', ben, 4, ...reopen)];
  for (const changelog of [opened, [...opened, again]]) {
    assert.deepStrictEqual(shown(read({ issue: reported(), comments, changelog })), ['comment', 'which account?']);
  }
  // the same in a record of an older version, which doesn't say up to when his moves are judged
  for (const changelog of [opened, [...opened, again]]) {
    assert.deepStrictEqual(shown(Object.assign(read({ issue: reported(), comments, changelog }), { judgedTo: null })), ['comment', 'which account?']);
  }
  // given to him, then to someone else
  const given = [moved, entry('h2', ana, 3, assign('acc-ana', ME)), entry('h3', ana, 4, assign(ME, 'acc-ben'))];
  assert.deepStrictEqual(shown(read({ issue: reported({ assignee: me }), comments, changelog: given.slice(0, 2) })), ['assigned', 'which account?']);
  for (const changelog of [given, [...given, again]]) {
    assert.deepStrictEqual(shown(read({ issue: reported({ assignee: ben }), comments, changelog })), ['comment', 'which account?']);
  }
});

test('of several comments made with an assignment or a close, the row shows the newest, as a comment row does', () => {
  const said = (id, m, words) => comment(id, ana, m, doc(para(text(words))));
  // minutes before it and with it; with it and minutes after
  for (const [first, second] of [[1, 5], [5, 8]]) {
    const comments = [said('c1', first, 'any news on this?'), said('c2', second, 'by Friday, please')];
    const given = read({ issue: issue({ assignee: me }), comments, changelog: [entry('h1', ana, 5, assign(null, ME))] });
    assert.deepStrictEqual(shown(given), ['assigned', 'by Friday, please'], `assigned, said at ${first} and ${second}`);
    const closed = read({ issue: reported(), comments, changelog: [entry('h1', ana, 5, ...closeTo('Closed', 'Done'))] });
    assert.deepStrictEqual(shown(closed), ['closed', 'by Friday, please'], `closed, said at ${first} and ${second}`);
  }
});

test('One alert (note 621): the row of a close or an assignment says how far its Clear goes, when it shows what was said with it', () => {
  const goes = (o) => rowsOf([read(o)], { confluenceOn: true }).map((x) => [x.why, x.time, x.upTo]);
  const close = [entry('h1', ana, 5, ...closeTo('Closed', 'Done'))], given = [entry('h1', ana, 5, assign(null, ME))];
  for (const [kind, i, changelog] of [['closed', reported(), close], ['assigned', issue({ assignee: me }), given]]) {
    const row = (...comments) => goes({ issue: i, comments, changelog });
    assert.deepStrictEqual(row(comment('c1', ana, 6)), [[kind, at(5), at(6)]], 'said after it');
    assert.deepStrictEqual(row(comment('c1', ana, 4)), [[kind, at(5), at(5)]], 'said before it');
    assert.deepStrictEqual(row(comment('c1', ana, 5.5), comment('c2', ana, 7)), [[kind, at(5), at(7)]], 'the one it shows');
    assert.deepStrictEqual(row(), [[kind, at(5), undefined]]);
  }
  // an automation's row shows the nearest
  assert.deepStrictEqual(goes({ issue: reported({ assignee: null }), comments: [comment('c1', bot, 5.1), comment('c2', bot, 8)],
    changelog: [entry('h1', bot, 5, ...closeTo('Closed', 'Done'))] }), [['closed', at(5), at(5.1)]]);
});

test("of an automation's comments around its close, the row shows the one nearest to it", () => {
  // it may greet at every start and thank at every close; the reason comes with the close, a second or so before or after
  const [before, after] = [5 - 1 / 60, 5 + 1 / 60];
  const textOf = (...said) => read({ issue: reported({ assignee: null }), changelog: [entry('h1', bot, 5, ...closeTo('Closed', 'Done'))],
    comments: said.map(([m, words], i) => comment('c' + i, bot, m, doc(para(text(words))))) }).closed.text;
  assert.strictEqual(textOf([before, 'please use the request form'], [5.05, 'how did we do?']), 'please use the request form');
  assert.strictEqual(textOf([2, 'thanks, we are on it'], [after, 'please use the request form'], [8, 'how did we do?']), 'please use the request form');
  assert.strictEqual(textOf([after, 'please use the request form']), 'please use the request form');
});

test('what he had answered before an assignment or a close is not said with it', () => {
  const asked = comment('c1', ana, 1, doc(para(text('which account?')))), answer = comment('c2', me, 2);
  const added = comment('c4', ana, 2.5, doc(para(text('done, thanks'))));
  for (const [reason, i, change] of [['assigned', issue({ assignee: me }), [assign(null, ME)]], ['closed', reported(), closeTo('Closed', 'Done')]]) {
    const row = (...comments) => shown(read({ issue: i, comments, changelog: [entry('h1', ana, 3, ...change)] }));
    assert.deepStrictEqual(row(asked, answer), [reason, '']);
    assert.deepStrictEqual(row(asked, answer, added), [reason, 'done, thanks']);
    assert.deepStrictEqual(row(asked, comment('c2', ben, 2)), [reason, 'which account?'], 'only an answer of his');
    assert.deepStrictEqual(row(asked, comment('c2', me, 0.5)), [reason, 'which account?'], 'said before she asked');
  }
});

test("his move answers what was said with an assignment or a close, not another's question before it", () => {
  const asks = comment('c1', ana, 1, doc(para(text('which account?')))), adds = comment('c2', ben, 9, doc(para(text('over to you'))));
  const moves = entry('h2', me, 12, status);
  for (const [row, i, change] of [['closed', reported(), closeTo('Closed', 'Done')], ['assigned', reported({ assignee: me }), [assign('acc-ana', ME)]]]) {
    const given = entry('h1', ben, 8, ...change);
    const facts = (o) => ticketFacts(Object.assign({ issue: i, comments: [asks, adds], changelog: [given], meId: ME, since: SINCE }, o));
    const open = facts({});
    assert.deepStrictEqual([shown(merge(null, open)), open.dropped], [[row, 'over to you'], undefined], 'his to answer: nothing is taken out');
    const moved = facts({ changelog: [given, moves] });
    assert.deepStrictEqual([shown(merge(null, moved)), moved.dropped], [['comment', 'which account?'], ['comment:c2']]);
    // Ben's was stored before the move, and Ana's with it no longer: hers is what the record keeps now
    assert.deepStrictEqual(shown(merge(merge(null, open), moved)), ['comment', 'which account?']);
    // a move made from a tab: the record has it before the history does
    const fromTab = facts({ stored: { myMove: at(12) } });
    assert.deepStrictEqual([fromTab.comment.id, fromTab.dropped], ['c1', ['comment:c2']]);
    // all that Ben said with it is answered, not only the last
    const twice = facts({ comments: [asks, adds, comment('c4', ben, 10)], changelog: [given, moves] });
    assert.deepStrictEqual([twice.comment.id, twice.dropped], ['c1', ['comment:c2', 'comment:c4']]);
    // once answered, it stays answered: a later close or assignment by someone else brings no row back for it
    const again = entry('h3', bot, 20, ...change);
    assert.deepStrictEqual(shown(merge(merge(null, moved), facts({ changelog: [again], comments: [adds], since: at(8.5), stored: merge(null, moved) }))),
      row === 'closed' ? ['closed', ''] : ['comment', 'which account?']);
    // the read begins between the close and what Ben said with it: the history has a little more, and tells
    const late = facts({ since: at(8.5), comments: [adds], changelog: [given, moves] });
    assert.deepStrictEqual([late[row], late.comment, late.dropped], [undefined, undefined, ['comment:c2']]);
    // where it mentions him too, that mention is the row in front, and waits for a comment of his with all of it
    const named = facts({ comments: [asks, comment('c2', ben, 9, doc(para(mention(ME), text('over to you'))))], changelog: [given, moves] });
    assert.deepStrictEqual([shown(merge(null, named)), named.comment.id, named.dropped], [['mention', '@xover to you'], 'c2', undefined]);
    // a move before either of them, or between, answers neither; a comment of his answers all of it, and takes nothing out
    for (const m of [7, 8.5]) assert.strictEqual(facts({ changelog: [entry('h0', me, m, status), given] }).dropped, undefined, 'moved at ' + m);
    const replied = facts({ comments: [asks, adds, comment('c4', me, 12)] });
    assert.deepStrictEqual([shown(merge(null, replied)), replied.dropped], [null, undefined]);
    // any move after both will do, not only his first; one at the very moment of the change answers what was said by then
    assert.deepStrictEqual(facts({ changelog: [entry('h0', me, 7, status), given, moves] }).dropped, ['comment:c2']);
    assert.deepStrictEqual(facts({ comments: [asks, comment('c2', ben, 7.5)], changelog: [given, entry('h2', me, 8, status)] }).dropped, ['comment:c2']);
    // what a comment of his had answered already isn't the move's to take out
    assert.strictEqual(facts({ comments: [comment('c2', ben, 7), comment('m1', me, 7.5)], changelog: [given, moves] }).dropped, undefined);
  }
  // a ticket Ben made for him is an assignment too, and may have been made just before the read begins
  const made = ticketFacts({ issue: issue({ created: at(8), assignee: me }), comments: [adds], changelog: [moves], meId: ME, since: at(8.5) });
  assert.deepStrictEqual([made.assigned, made.comment, made.dropped], [undefined, undefined, ['comment:c2']]);
  // with it: by the same person, up to five minutes before or after
  const close = entry('h1', ben, 8, ...closeTo('Closed', 'Done'));
  for (const [who, m, withIt] of [[ben, 3, true], [ben, 13, true], [ben, 2.9, false], [ben, 13.1, false], [ana, 9, false]]) {
    const p = ticketFacts({ issue: reported(), comments: [asks, comment('c2', who, m)], changelog: [close, entry('h2', me, 14, status)], meId: ME, since: SINCE });
    assert.deepStrictEqual([p.comment.id, p.dropped], withIt ? ['c1', ['comment:c2']] : ['c2', undefined], `${who.displayName} at ${m}`);
  }
});

// words can be said with a close or with an assignment: the ticket, and each as someone makes it or ends it, m minutes after T0
const writes = (id, author, m, words) => comment(id, author, m, doc(para(text(words))));
const closes = (who, m) => entry('close' + m, who, m, ...closeTo('Closed', 'Done')), opens = (who, m) => entry('open' + m, who, m, ...reopen);
const gives = (who, m) => entry('give' + m, who, m, assign('acc-carl', ME)), takes = (who, m) => entry('take' + m, who, m, assign(ME, 'acc-carl'));
const moves = (m) => entry('move' + m, me, m, status);
const reporter = (m, to = ME) => entry('reporter' + m, ben, m, { field: 'reporter', from: to === ME ? 'acc-carl' : ME, to });
// the record once he has made moves from a tab, at these minutes
const tab = (r, ...times) => times.reduce((x, m) => merge(x, { key: x.key, myMove: at(m), moved: [at(m)] }), r);
const PAIRS = [['closed', reported(), closes], ['assigned', issue({ assignee: me }), gives]];

test('what is said once he has answered the close or the assignment is a row until he comments, however he moves', () => {
  const words = writes('c2', ben, 11, 'so which account?'), OWN = ['comment', 'so which account?'];
  for (const [row, i, makes] of PAIRS) {
    // [how he answered it, before the words came; what that takes out]
    const cases = [
      ['moved', { changelog: [makes(ben, 8), moves(9)] }],
      ['moved twice', { changelog: [makes(ben, 8), moves(9), moves(10)] }],
      ['moved at that very moment', { changelog: [makes(ben, 8), moves(8)] }],
      ['moved, after what Ben said first', { comments: [writes('c1', ben, 8.5, 'over to you'), words], changelog: [makes(ben, 8), moves(9)] }, ['comment:c1']],
      ['commented', { comments: [comment('m1', me, 9), words], changelog: [makes(ben, 8)] }],
      ['cleared it', { changelog: [makes(ben, 8)], stored: { clearedAt: at(8) } }],
      ['lost sight of the ticket', { changelog: [makes(ben, 8)], stored: { lostAt: at(9) } }],
      ['commented, as an earlier read has it', { changelog: [makes(ben, 8)], stored: { myComment: at(9), myMove: at(9) } }],
      ['commented, and moved it since', { changelog: [makes(ben, 8)], stored: { myComment: at(9), myMove: at(12) } }],
    ];
    for (const [how, o, out] of cases) {
      const facts = (...more) => ticketFacts(Object.assign({ issue: i, comments: [words], meId: ME, since: SINCE }, o, { changelog: [...o.changelog, ...more] }));
      const r = merge(o.stored, facts());
      assert.deepStrictEqual(shown(r), OWN, `${row}: ${how}`);
      // an hour later he sets a label: in Jira, or from a tab, which the record has first
      const label = facts(moves(70));
      assert.deepStrictEqual([shown(merge(r, label)), label.dropped], [OWN, out], `${row}: ${how}, then a label`);
      assert.deepStrictEqual(shown(tab(r, 70)), OWN, `${row}: ${how}, then a label from a tab`);
      assert.strictEqual(shown(merge(r, { key: r.key, myComment: at(70) })), null, `${row}: ${how}, then a comment`);
    }
  }
});

test('a move of his answers the newest close or assignment, and only what was said with that one', () => {
  const asks = writes('c1', ben, 1, 'which account?'), OWN = ['comment', 'which account?'];
  const his = reported({ assignee: me });
  // [what came after Ben's question and before the move, the ticket, its history, the row until the move]
  const cases = [
    ['Ana closes it again', reported(), [closes(ben, 1.1), opens(ana, 10), closes(ana, 11)], 'closed'],
    ['an automation closes it again', reported(), [closes(ben, 1.1), opens(bot, 10), closes(bot, 11)], 'closed'],
    ['Ana changes how it was closed', reported(), [closes(ben, 1.1), closes(ana, 11)], 'closed'],
    ['Ana reopens it', reported(), [closes(ben, 1.1), opens(ana, 10)], 'comment'],
    ['Ana gives it to him', his, [closes(ben, 1.1), gives(ana, 11)], 'assigned'],
    ['Ana takes it and gives it back', his, [gives(ben, 1.1), takes(ana, 10), gives(ana, 11)], 'assigned'],
    ['an automation takes it and gives it back', his, [gives(ben, 1.1), takes(bot, 10), gives(bot, 11)], 'comment'],
    ['Ana takes it', reported(), [gives(ben, 1.1), takes(ana, 10)], 'comment'],
    ['Ana closes it', his, [gives(ben, 1.1), closes(ana, 11)], 'closed'],
  ];
  for (const [what, i, changelog, row] of cases) {
    const facts = (...more) => ticketFacts({ issue: i, comments: [asks], changelog: [...changelog, ...more], meId: ME, since: SINCE });
    assert.strictEqual(why(merge(null, facts())), row, what);
    const moved = facts(moves(20));
    assert.deepStrictEqual([shown(merge(null, moved)), moved.dropped], [OWN, undefined], what + ', and he moves it');
    // he had moved it before all that: Ben's was the newest then
    const sooner = ticketFacts({ issue: i, comments: [asks], changelog: [changelog[0], moves(5), ...changelog.slice(1), moves(20)], meId: ME, since: SINCE });
    assert.deepStrictEqual([shown(merge(null, sooner)), sooner.dropped], [null, ['comment:c1']], what + ', after he had moved it');
  }
  // what Ana says with hers is answered by the move, Ben's question isn't
  const both = ticketFacts({ issue: reported(), comments: [asks, writes('c2', ana, 11.2, 'closing it again')], meId: ME, since: SINCE,
    changelog: [closes(ben, 1.1), opens(ana, 10), closes(ana, 11), moves(20)] });
  assert.deepStrictEqual([shown(merge(null, both)), both.dropped], [OWN, ['comment:c2']]);
  // closed twice, and he moved it each time: both are answered, with what was said with each
  const twice = ticketFacts({ issue: reported(), comments: [asks, writes('c2', ana, 11.2, 'closing it again')], meId: ME, since: SINCE,
    changelog: [closes(ben, 1.1), moves(5), opens(ben, 10), closes(ana, 11), moves(20)] });
  assert.deepStrictEqual([shown(merge(null, twice)), twice.dropped], [null, ['comment:c1', 'comment:c2']]);
});

test("a move made from a tab takes out the row in front with what was said with it, and leaves a comment's own row", () => {
  const words = writes('c1', ben, 9, 'over to you'), OWN = ['comment', 'over to you'];
  for (const [row, i, makes] of PAIRS) {
    const facts = (o) => ticketFacts(Object.assign({ issue: i, comments: [words], meId: ME, since: SINCE }, o));
    const open = merge(null, facts({ changelog: [makes(ben, 8)] }));
    assert.deepStrictEqual([shown(open), shown(tab(open, 12))], [[row, 'over to you'], null], row);
    const own = merge(null, facts({ changelog: [makes(ben, 8), moves(8.5)] }));
    assert.deepStrictEqual([shown(own), shown(tab(own, 12))], [OWN, OWN], row);
    // a read without the history (the tree's) knows no better, and changes nothing
    const tree = merge(own, facts({ changelog: null }));
    assert.deepStrictEqual([shown(tree), shown(tab(tree, 12))], [OWN, OWN], row);
    // Ben makes it again a minute after his words: they are that row's text now, and go with it
    const again = merge(own, facts({ changelog: [makes(ben, 8), moves(8.5), makes(ben, 10)] }));
    assert.deepStrictEqual([shown(again), shown(tab(again, 12))], [[row, 'over to you'], null], row);
    // newer words, said with one Ben makes later, go with that one, though the older were found on their own
    const later = merge(own, facts({ changelog: [makes(ben, 8), moves(8.5), makes(ben, 20)] }));
    const newer = merge(later, facts({ comments: [words, writes('c2', ben, 20.5, 'now it is done')], changelog: null }));
    assert.deepStrictEqual([newer.comment.id, shown(newer), shown(tab(newer, 21))], ['c2', [row, ''], null], row);
  }
});

test('so it does with words that no read of the history has seen: a comment that waits on its own stays, a row\'s words go', () => {
  const words = writes('c1', ben, 9, 'so which account?'), OWN = ['comment', 'so which account?'];
  const calls = comment('m1', ana, 8.7, doc(para(mention(ME), text(' can you look?'))));
  for (const [row, , makes] of PAIRS) {
    // a ticket he reported, so that a comment counts there though it goes to someone else
    const i = reported({ assignee: me });
    const facts = (o) => ticketFacts(Object.assign({ issue: i, comments: [], changelog: [makes(ben, 8)], meId: ME, since: SINCE }, o));
    // the tree's read: no history, and it doesn't know the reporter
    const tree = (r, more = [], now = i) => merge(r, facts({ issue: Object.assign({}, now, { reporter: undefined }), comments: [...more, words], changelog: null, stored: r }));
    const open = merge(null, facts({}));
    // said while the row is in front: its words, gone with it, and still gone at his next change there
    assert.deepStrictEqual([shown(tree(open)), shown(tab(tree(open), 12)), shown(tab(tree(open), 12, 14))], [[row, ''], null, null], row);
    // an older version's change from a tab names his newest move alone
    assert.strictEqual(shown(merge(tree(open), { key: open.key, myMove: at(12) })), null, `${row}: moved from an older version's tab`);
    const hands = entry('reporter', ana, 8.5, { field: 'reporter', from: ME, to: 'acc-ana' });
    const ended = row === 'closed'
      ? [['Ana had reopened it', opens(ana, 8.5), i], ['Ana had taken his report over', hands, reported({ assignee: me, reporter: ana })]]
      : [['Ana had taken it', takes(ana, 8.5), reported({ assignee: ben })]];
    const other = row === 'closed' ? gives(ana, 8.5) : closes(ana, 8.5);
    // [what was so when Ben wrote them; the record then; what else the tree reads with them; the history by the next poll; the ticket then]
    for (const [how, r, more, history, now = i] of [
      ['he had moved it, from a tab', tab(open, 8.5), [], [moves(8.5)]],
      ['he had moved it twice, from a tab', tab(open, 8.5, 8.8), [], [moves(8.5), moves(8.8)]],
      ['he had moved it, and a poll has that', merge(open, facts({ changelog: [makes(ben, 8), moves(8.5)], stored: open })), [], [moves(8.5)]],
      ['he had commented, in the tab', merge(open, { key: open.key, myComment: at(8.5), myMove: at(8.5) }), [comment('m0', me, 8.5)], []],
      ['he had commented, and the tree has that', open, [comment('m0', me, 8.5)], []],
      ['he had cleared it', merge(open, clearPartial(open)), [], []],
      ['he had lost sight of it', merge(open, { key: open.key, lostAt: at(8.5) }), [], []],
      ['Ana had mentioned him', open, [calls], []],
      ...ended.map(([how, e, now]) => [how, merge(open, facts({ issue: now, changelog: [makes(ben, 8), e], stored: open })), [], [e], now]),
      ['a row by Ana was in front', merge(open, facts({ changelog: [makes(ben, 8), other], stored: open })), [], [other]],
    ]) {
      const said = tree(r, more, now), moved = tab(said, 12);
      assert.deepStrictEqual(shown(said), OWN, `${row}: ${how}`);
      assert.deepStrictEqual(shown(moved), OWN, `${row}: ${how}, and he moves it from a tab`);
      // the next poll says the same
      const poll = merge(moved, facts({ issue: now, comments: [...more, words], changelog: [makes(ben, 8), ...history, moves(12)], stored: moved }));
      assert.deepStrictEqual(shown(poll), OWN, `${row}: ${how}, by the next poll`);
    }
  }
});

test('a mention made after the close or the assignment is in front of it: a move of his answers nothing said with that', () => {
  const asks = writes('c1', ben, 8.5, 'so which account?'), OWN = ['comment', 'so which account?'];
  const calls = (m) => comment('at' + m, ana, m, doc(para(mention(ME), text(' can you look?'))));
  for (const [row, i, makes] of PAIRS) {
    const facts = (o) => ticketFacts(Object.assign({ issue: i, comments: [calls(8.2), asks], changelog: [makes(ben, 8), moves(9)], meId: ME, since: SINCE }, o));
    // Ben closes it, or gives it to him; Ana mentions him; what Ben asks then is a row of its own
    const open = merge(null, facts({ changelog: [makes(ben, 8)] }));
    assert.deepStrictEqual([shown(open), shown(tab(open, 9))], [OWN, OWN], `${row}: moved from a tab`);
    const moved = facts();
    assert.deepStrictEqual([shown(merge(open, moved)), moved.dropped], [OWN, undefined], row);
    // made at the very moment of the close, it is in front as well; before it, or after his move, it isn't
    for (const [m, dropped] of [[8, undefined], [7.9, ['comment:c1']], [9.5, ['comment:c1']]]) {
      assert.deepStrictEqual(facts({ comments: [calls(m), asks] }).dropped, dropped, `${row}: mentioned at ${m}`);
    }
    assert.strictEqual(facts({ comments: [calls(7.9), calls(8.2), asks, calls(9.5)] }).dropped, undefined, `${row}: mentioned at each`);
    // one in the description; one that was gone by this read, but that the record has
    const described = facts({ issue: Object.assign({}, i, { description: doc(para(mention(ME))) }), comments: [asks], changelog: [makes(ben, 8), entry('h1', ana, 8.2, desc), moves(9)] });
    assert.deepStrictEqual([described.mention.where, described.dropped], ['description', undefined], row);
    assert.strictEqual(facts({ comments: [asks], stored: open }).dropped, undefined, row);
  }
});

test('so is a newer comment that was not said with it: a move of his answers the words that the row in front showed', () => {
  const words = 'so which account?', GREEN = 'the build is green';
  const asks = writes('c1', ben, 8.5, words), adds = (m) => writes('c' + m, ana, m, GREEN), more = (m) => writes('c2', ben, m, 'anybody there?');
  for (const [row, i, makes] of PAIRS) {
    const facts = (comments, o) => ticketFacts(Object.assign({ issue: i, comments, changelog: [makes(ben, 8), moves(20)], meId: ME, since: SINCE }, o));
    const before = { changelog: [makes(ben, 8)] };
    // [who else says something, and when; all there is; the row at his move; what that takes out]
    for (const [what, comments, was, dropped] of [
      ['nobody', [asks], [row, words], ['comment:c1']],
      ['Ana, before Ben made it', [adds(7.9), asks], [row, words], ['comment:c1']],
      ['Ana, at that very moment', [writes('c1', ben, 7.5, words), adds(8)], [row, words], ['comment:c1']],
      ["Ana, before Ben's words", [adds(8.2), asks], [row, words], ['comment:c1']],
      ['Ana, after them', [asks, adds(9)], ['comment', GREEN], undefined],
      ['Ana, before them and after', [adds(8.2), asks, adds(9)], ['comment', GREEN], undefined],
      ['Ana, at the very moment of his move', [asks, adds(20)], ['comment', GREEN], undefined],
      ['Ana, after it', [asks, adds(20.1)], [row, words], ['comment:c1']],
      ['Ben, within the five minutes', [asks, more(12)], [row, 'anybody there?'], ['comment:c1', 'comment:c2']],
      ['Ben, once they were over', [asks, more(14)], ['comment', 'anybody there?'], undefined],
      ['an app', [asks, comment('b1', bot, 9)], [row, words], ['comment:c1']],
    ]) {
      const then = comments.filter((c) => Date.parse(c.created) <= Date.parse(at(20)));
      assert.deepStrictEqual(shown(merge(null, facts(then, before))), was, `${row}: ${what}`);
      assert.deepStrictEqual(facts(comments).dropped, dropped, `${row}: ${what}, then his move`);
    }
    // gone by the read that judges his move, but the record has it: it was in front when he last saw the row
    const open = merge(null, facts([asks, adds(9)], before));
    assert.strictEqual(facts([asks], { stored: open }).dropped, undefined, row);
  }
});

test('each move of his is judged once: a later one goes back for nothing said since', () => {
  const asks = writes('c1', ben, 11, 'so which account?');
  for (const [row, i, makes] of PAIRS) {
    const facts = (o) => ticketFacts(Object.assign({ issue: i, comments: [asks], changelog: [makes(ben, 8)], meId: ME, since: SINCE }, o));
    const next = (r, o) => merge(r, facts(Object.assign({ stored: r }, o)));
    const waits = (r, what) => assert.deepStrictEqual([shown(r), r.dropped], [['comment', 'so which account?'], []], `${row}: ${what}`);
    const open = next(null, { comments: [] });
    // he corrects a comment of his in the tab, which the history never has, and Ben asks two minutes later
    const moved = next(tab(open, 9));
    waits(moved, 'one from the tab');
    const label = next(moved, { changelog: [makes(ben, 8), moves(70)] });
    waits(label, 'then a label');
    waits(next(label, { changelog: [makes(ben, 8), moves(70)] }), 'and at the next read');
    waits(next(tab(moved, 70)), 'then one more from the tab');
    waits(next(tab(open, 9, 12)), 'two from the tab, Ben between them, and no read');
    // what Ben makes after the last one judged is in front at the next, with what he says then
    const again = next(tab(moved, 22), { comments: [asks, comment('c2', ben, 20.5)], changelog: [makes(ben, 8), makes(ben, 20)] });
    assert.deepStrictEqual(again.dropped, ['comment:c2'], row);
    // and what he had said in the five minutes before that, though a move was judged in between
    const between = next(tab(next(tab(moved, 12)), 15), { changelog: [makes(ben, 8), makes(ben, 14)] });
    assert.deepStrictEqual(between.dropped, ['comment:c1'], row);
    // a record of an older version has only his newest move, judged or not
    for (const [m, dropped] of [[9, []], [12, ['comment:c1']]]) assert.deepStrictEqual(next({ key: 'jira:ACME-1', myMove: at(m) }).dropped, dropped, `${row}: an older version, moved at ${m}`);
  }
});

test('the record keeps his moves from a tab until a read of the history has judged them', () => {
  const facts = (stored, changelog = []) => ticketFacts({ issue: reported(), comments: [], changelog, meId: ME, since: SINCE, stored });
  const kept = (r) => [r.judgedTo, r.moved];
  const none = merge(null, facts(null));
  assert.deepStrictEqual([kept(none), 'moved' in none], [[null, undefined], false]);
  const two = tab(none, 9, 12);
  assert.deepStrictEqual(kept(two), [null, [at(9), at(12)]]);
  assert.deepStrictEqual(kept(merge(two, facts(two, null))), kept(two), "the tree's read, without the history, judges none");
  const read = merge(two, facts(two));
  assert.deepStrictEqual([kept(read), 'moved' in read], [[at(12), undefined], false]);
  // one made while the read was under way is left to the next
  assert.deepStrictEqual(kept(merge(two, facts(tab(none, 9)))), [at(9), [at(12)]]);
  // the history's count too, and an older read takes nothing back
  const label = merge(read, facts(read, [moves(70)]));
  assert.deepStrictEqual([kept(label), kept(merge(label, facts(two)))], [[at(70), undefined], [at(70), undefined]]);
  // the newest 50, should no read of the history come
  const many = tab(none, ...Array.from({ length: 60 }, (_, m) => m)).moved;
  assert.deepStrictEqual([many.length, many[0], many[49]], [50, at(10), at(59)]);
});

test("what a move of his answers doesn't change with what changes later", () => {
  // Ana gives him the ticket and asks; Ben closes it; his move answers the close, the row in front, not Ana's question
  const asks = writes('c1', ana, 8.2, 'which account?'), OWN = ['comment', 'which account?'];
  const history = [gives(ana, 8), closes(ben, 10), moves(20)];
  const facts = (o) => ticketFacts(Object.assign({ issue: reported({ assignee: me }), comments: [asks], changelog: history, meId: ME, since: SINCE }, o));
  const r = merge(null, facts());
  assert.deepStrictEqual([shown(r), r.dropped], [OWN, []]);
  // Carl is its reporter since; and Ana's was the row in front, had there been no close
  const carls = facts({ issue: issue({ assignee: me, reporter: person('acc-carl', 'Carl Doe') }), stored: r,
    changelog: [...history, entry('h9', ana, 30, { field: 'reporter', from: ME, to: 'acc-carl' })] });
  assert.deepStrictEqual([shown(merge(r, carls)), carls.dropped], [OWN, undefined]);
  assert.deepStrictEqual(facts({ changelog: [gives(ana, 8), moves(20)] }).dropped, ['comment:c1']);
  // nor is Ben's close a row of his on a ticket Ana had reported: hers was the one in front
  assert.deepStrictEqual(facts({ issue: issue({ assignee: me, reporter: ana }) }).dropped, ['comment:c1']);
});

test("a move of his answers what was said with the row in front in the minutes before the read's start too", () => {
  const facts = (o) => ticketFacts(Object.assign({ comments: [writes('c1', ben, 7.5, 'over to you')], meId: ME, since: at(8) }, o));
  for (const [row, i, makes] of PAIRS) {
    // no row of its own from those minutes, and taken out by a move, so that a read from further back leaves it out
    const open = facts({ issue: i, changelog: [makes(ben, 8)] });
    assert.deepStrictEqual([shown(merge(null, open)), open.comment, open.dropped], [[row, 'over to you'], undefined, undefined], row);
    const moved = facts({ issue: i, changelog: [makes(ben, 8), moves(10)] });
    assert.deepStrictEqual([moved.comment, moved.dropped], [undefined, ['comment:c1']], row);
    // one that waits isn't the record's newest comment, being from before the start
    const waits = facts({ issue: i, changelog: [makes(ana, 8), moves(10)] });
    assert.deepStrictEqual([waits.comment, waits.dropped], [undefined, undefined], row);
  }
});

test('what was said or closed before he became the ticket\'s reporter is no row', () => {
  const words = writes('c1', ben, 1, 'Carl, your access is ready');
  const facts = (o) => ticketFacts(Object.assign({ issue: reported(), comments: [words], changelog: [closes(ben, 1.1), reporter(10)], meId: ME, since: SINCE }, o));
  const r = merge(null, facts());
  assert.deepStrictEqual([shown(r), r.closed, r.reporterAt], [null, null, at(10)]);
  // a read without the history (the tree's) can't bring it back, nor can what an older version had stored
  assert.strictEqual(shown(merge(r, facts({ changelog: null }))), null);
  const before = merge(null, facts({ changelog: [closes(ben, 1.1)] }));
  assert.deepStrictEqual([shown(before), shown(merge(before, facts()))], [['closed', 'Carl, your access is ready'], null]);
  // that time itself counts
  assert.deepStrictEqual(shown(merge(null, facts({ changelog: [closes(ben, 1.1), reporter(1.1)], comments: [] }))), ['closed', '']);
  assert.deepStrictEqual(facts({ changelog: [closes(ben, 1.1), reporter(1.1), moves(20)] }).dropped, ['comment:c1']);
  // what comes after is his to see
  assert.deepStrictEqual(shown(merge(r, facts({ comments: [words, writes('c2', ben, 12, 'anything else?')], changelog: null }))), ['comment', 'anything else?']);
  assert.deepStrictEqual(shown(merge(r, facts({ changelog: [opens(ana, 11), closes(ana, 12)], stored: r }))), ['closed', '']);
  // on a ticket that is his, a comment counts whoever reported it (rule 3), and no move of his answers it with that close
  for (const more of [[], [moves(20)]]) {
    const his = facts({ issue: reported({ assignee: me }), changelog: [closes(ben, 1.1), reporter(10), ...more] });
    assert.deepStrictEqual([shown(merge(null, his)), his.dropped], [['comment', 'Carl, your access is ready'], undefined]);
  }
  // a later read, from after the change, leaves what the record knows of it
  const next = merge(r, facts({ changelog: [moves(20)], stored: r }));
  assert.deepStrictEqual([shown(next), next.reporterAt], [null, at(10)]);
});

test("his report that was another's for a while: what waited on him waits again, and what was said meanwhile counts as well", () => {
  const words = writes('c1', ben, 1, 'which region?'), ASKS = ['comment', 'which region?'];
  const facts = (o) => ticketFacts(Object.assign({ issue: reported(), comments: [words], changelog: [], meId: ME, since: SINCE }, o));
  const away = reporter(5, 'acc-carl'), back = reporter(10);
  // his from the start, or Carl's first and his since a minute before
  for (const [first, reporterAt] of [[[], SINCE], [[reporter(0)], at(0)]]) {
    const read = (...changes) => { const p = facts({ changelog: [...first, ...changes] }); return [shown(merge(null, p)), p.dropped]; };
    const r = merge(null, facts({ changelog: [...first, away, back] }));
    assert.deepStrictEqual([shown(r), r.reporterAt], [ASKS, reporterAt]);
    // a close too; his next change answers it, with what was said with it
    assert.deepStrictEqual(read(closes(ben, 1.1), away, back), [['closed', 'which region?'], undefined]);
    assert.deepStrictEqual(read(closes(ben, 1.1), away, back, moves(20)), [null, ['comment:c1']]);
    assert.deepStrictEqual(read(closes(ben, 1.1), away, back, moves(20), reporter(30, 'acc-carl'), reporter(40)), [null, ['comment:c1']]);
    // one he made while it was Carl's report doesn't: the close was no row of his then
    assert.deepStrictEqual(read(closes(ben, 1.1), away, moves(7), back), [ASKS, undefined]);
    assert.deepStrictEqual(read(closes(ben, 1.1), away, moves(7), back, moves(20)), [ASKS, undefined]);
    // closed for Carl: not his to see
    assert.deepStrictEqual(shown(merge(null, facts({ comments: [], changelog: [...first, away, closes(ben, 7), back] }))), null);
    // said to Carl: a record keeps the newest comment alone, and this one in front is better than Ben's question lost
    const meanwhile = facts({ comments: [words, writes('c2', ben, 7, 'Carl, never mind')], changelog: [...first, away, back] });
    assert.deepStrictEqual(shown(merge(null, meanwhile)), ['comment', 'Carl, never mind']);
  }
  // so it does when a read came in between, and found it Carl's
  const his = merge(null, facts({}));
  const carls = merge(his, facts({ issue: reported({ reporter: person('acc-carl', 'Carl Doe') }), changelog: [away], stored: his }));
  assert.deepStrictEqual([shown(his), shown(carls)], [ASKS, null]);
  assert.deepStrictEqual(shown(merge(carls, facts({ changelog: [away, back], stored: carls }))), ASKS);
  // Jira's history may be behind: it says that Carl gave it to Dan, and not yet that Dan gave it to him
  const late = facts({ changelog: [entry('h1', ben, 5, { field: 'reporter', from: 'acc-carl', to: 'acc-dan' })] });
  assert.deepStrictEqual([shown(merge(null, late)), late.reporterAt], [ASKS, undefined]);
});

test('what the assigner or the closer says once another row is in front is a row of its own', () => {
  const given = entry('h1', ana, 1, assign(null, ME));
  const asks = (m) => comment('c1', ana, m, doc(para(mention(ME), text(' by Friday?'))));
  const adds = (m) => comment('c2', ana, m, doc(para(text('use the new account'))));
  const both = (...comments) => shown(read({ issue: issue({ assignee: me }), comments, changelog: [given] }));
  // she assigns it, mentions him, then adds to it
  assert.deepStrictEqual(both(asks(1.3), adds(1.8)), ['comment', 'use the new account']);
  assert.deepStrictEqual(both(adds(1.3), asks(1.8)), ['mention', '@x by Friday?']);
  // she assigns it, someone else closes it, she adds to it; or she closes it, someone else assigns it to him
  const close = (who) => entry('h2', who, 1.5, ...closeTo('Closed', 'Done'));
  const his = reported({ assignee: me });
  assert.deepStrictEqual(shown(read({ issue: his, comments: [adds(2)], changelog: [given, close(ben)] })), ['comment', 'use the new account']);
  const byBen = entry('h3', ben, 1.7, assign(null, ME));
  assert.deepStrictEqual(shown(read({ issue: his, comments: [adds(2)], changelog: [close(ana), byBen] })), ['comment', 'use the new account']);
  // said before the row in front: that row stays
  assert.deepStrictEqual(shown(read({ issue: his, comments: [adds(1.2)], changelog: [given, close(ben)] })), ['closed', '']);
  // a move of his answers the row in front, Ben's close: what she said with the assignment waits for a comment
  for (const m of [1.2, 2]) {
    assert.deepStrictEqual(shown(read({ issue: his, comments: [adds(m)], changelog: [given, close(ben), entry('h4', me, 3, status)] })), ['comment', 'use the new account']);
  }
});

// ---- one alert (note 621): how far a ticket's own line, and a mention in Mentions, are over
const { doneTo, mentionOver } = ny;
const mentionsHim = (id, author, m) => comment(id, author, m, doc(para(mention(ME))));
// Clear, as needsCheck.js writes it, clicked m minutes after T0
const clicked = (r, m) => merge(r, Object.assign(clearPartial(r), { clickedAt: at(m) }));

test('One alert: nothing is over with no record, nor while he has done nothing that answers it', () => {
  assert.strictEqual(doneTo(null), null);
  assert.strictEqual(doneTo(undefined), null);
  const r = read({ comments: [mentionsHim('c1', ben, 1)] });
  assert.strictEqual(doneTo(r), null);
  // a move answers no mention: its row is still there
  const moved = merge(r, { key: r.key, myMove: at(2) });
  assert.deepStrictEqual([why(moved), doneTo(moved)], ['mention', null]);
});

test('One alert: with no row left, a ticket is over up to the click, his comment or his move, the last of them', () => {
  const r = read({ comments: [mentionsHim('c1', ben, 1)] });
  // the click, not what it cleared: an automation's comment, which no record has, may have come between them
  assert.strictEqual(doneTo(clicked(r, 5)), at(5));
  assert.strictEqual(doneTo(merge(r, { key: r.key, myComment: at(6) })), at(6));
  assert.strictEqual(doneTo(merge(clicked(r, 5), { key: r.key, myMove: at(7) })), at(7));
  assert.strictEqual(doneTo(merge(clicked(r, 5), { key: r.key, myMove: at(3) })), at(5));
  // an assignment that his move answered
  const given = read({ issue: issue({ assignee: me }), changelog: [entry('h1', ana, 1, assign('acc-ben', ME)), entry('h2', me, 2, status)] });
  assert.deepStrictEqual([why(given), doneTo(given)], [null, at(2)]);
  // cleared by a build that kept no click
  assert.strictEqual(doneTo(merge(r, clearPartial(r))), at(1));
});

test('One alert: a row left from before the click, or before his move, keeps the line lit as far back as it', () => {
  const facts = (i, comments, changelog = []) => ticketFacts({ issue: i, comments, changelog, meId: ME, since: SINCE });
  for (const [kind, i, say] of [['mention', issue(), mentionsHim], ['comment', issue({ assignee: me }), comment]]) {
    const r = clicked(read({ issue: i, comments: [say('c1', ben, 1)] }), 5);
    // one that no read had found by the click: its row is back, and so is its line's alert
    const late = merge(r, facts(i, [say('c2', ben, 4)]));
    assert.deepStrictEqual([why(late), doneTo(late)], [kind, at(1)], kind);
    assert.strictEqual(doneTo(merge(late, { key: r.key, myMove: at(6) })), at(1), kind);
    assert.strictEqual(doneTo(merge(late, { key: r.key, myComment: at(3) })), at(3), kind);
    assert.strictEqual(doneTo(merge(late, { key: r.key, myComment: at(6) })), at(6), `${kind}, answered: no row left`);
    // a move of his after it answers neither
    const moved = read({ issue: i, comments: [say('c1', ben, 1)], changelog: [entry('h1', me, 2, status)] });
    assert.deepStrictEqual([why(moved), doneTo(moved)], [kind, null], kind);
  }
});

test('One alert: a row that came after the click, or after his move, brings back nothing of what was over', () => {
  const his = issue({ assignee: me });
  const facts = (comments, changelog = []) => ticketFacts({ issue: his, comments, changelog, meId: ME, since: SINCE });
  const r = clicked(read({ issue: his, comments: [comment('c1', ben, 1)] }), 5);
  const next = merge(r, facts([mentionsHim('c5', ben, 9)]));
  assert.deepStrictEqual([why(next), doneTo(next)], ['mention', at(5)]);
  // with one from before the click behind it, that one keeps its line lit
  const both = merge(next, facts([comment('c2', ana, 4)]));
  both.comment = Object.assign({}, both.comment, { id: 'c2', time: at(4) });   // the newest of its kind the record has
  assert.deepStrictEqual([why(both), doneTo(both)], ['mention', at(1)]);
  // whichever of the two is the newer row
  const other = merge(merge(r, facts([mentionsHim('c5', ben, 4)])), facts([comment('c4', ana, 9)]));
  assert.deepStrictEqual([why(other), doneTo(other)], ['comment', at(1)]);
  // an assignment that his move answered, then a comment
  const given = read({ issue: his, changelog: [entry('h1', ana, 1, assign('acc-ben', ME)), entry('h2', me, 2, status)] });
  const asked = merge(given, facts([comment('c1', ben, 9)]));
  assert.deepStrictEqual([why(asked), doneTo(asked)], ['comment', at(2)]);
});

test('One alert: a question that his move leaves open keeps the line lit; what the move answered leaves it quiet', () => {
  const asks = writes('c1', ana, 1, 'which account?'), adds = writes('c2', ben, 9, 'over to you');
  for (const [row, , makes] of PAIRS) {
    const i = reported({ assignee: me });   // his report, so that what was asked before it was given to him counts
    const facts = (o) => ticketFacts(Object.assign({ issue: i, comments: [asks, adds], changelog: [makes(ben, 8), moves(12)], meId: ME, since: SINCE }, o));
    const open = merge(null, facts({ changelog: [makes(ben, 8)] }));
    assert.deepStrictEqual([shown(open), doneTo(open)], [[row, 'over to you'], null], row);
    // moved in Jira: Ben's row is answered with his words, and Ana's question is the row
    const moved = merge(open, facts({ stored: open }));
    assert.deepStrictEqual([shown(moved), doneTo(moved)], [['comment', 'which account?'], null], row);
    assert.deepStrictEqual([shown(clicked(moved, 15)), doneTo(clicked(moved, 15))], [null, at(15)], `${row}: cleared`);
    const replied = merge(moved, { key: moved.key, myComment: at(15) });
    assert.deepStrictEqual([shown(replied), doneTo(replied)], [null, at(15)], `${row}: answered`);
    // nothing asked before it: over with the move
    const alone = merge(null, facts({ comments: [adds] }));
    assert.deepStrictEqual([shown(alone), doneTo(alone)], [null, at(12)], row);
    // moved in the tab, and Ben says more: a row of its own, and the line stays lit for it at his next change there
    const more = merge(tab(open, 12), facts({ comments: [adds, writes('c4', ben, 12.5, 'so which account?')], changelog: null, stored: tab(open, 12) }));
    assert.deepStrictEqual([shown(more), doneTo(more), doneTo(tab(more, 14))], [['comment', 'so which account?'], at(12), null], row);
  }
});

test('One alert: the click is kept through later reads, and the later of two clicks', () => {
  const r = clicked(read({ comments: [mentionsHim('c1', ben, 1)] }), 5);
  const next = merge(r, ticketFacts({ issue: issue(), comments: [mentionsHim('c1', ben, 1)], changelog: [], meId: ME, since: SINCE }));
  assert.strictEqual(next.clickedAt, at(5));
  assert.strictEqual(merge(next, { key: r.key, clickedAt: at(3) }).clickedAt, at(5));
  assert.strictEqual(merge(next, { key: r.key, clickedAt: at(8) }).clickedAt, at(8));
});

const asks = (id, m, o, who = ben) => pc(id, who, m, doc(para(mention(ME))), o);   // a comment that mentions him
const says = (id, m, o) => pc(id, me, m, undefined, o);                            // one of his own

test("pageFacts: which mentions in comments he has answered: a reply those in its thread, a new comment at the page's foot those there", () => {
  const onText = { foot: false };
  // two threads at the foot, one with a second mention in it; two on pieces of the text, one an app's, which Mentions has too
  const page = [asks('f1', 1), asks('f2', 2), asks('f2r', 6, { thread: 'f2' }), asks('i1', 3, onText), asks('b1', 4, onText, bot), pc('k9', ben, 5)];
  const answered = (...his) => pf({ comments: [...page, ...his] }).answered;
  assert.strictEqual(answered(), undefined, 'none of his');
  assert.deepStrictEqual(answered(says('h1', 7, { thread: 'f1' })), ['f1'], 'a reply: its own thread alone');
  assert.deepStrictEqual(answered(says('h1', 7, { thread: 'i1', ...onText })), ['i1']);
  assert.deepStrictEqual(answered(says('h1', 7, { thread: 'b1', ...onText })), ['b1']);
  assert.deepStrictEqual(answered(says('h1', 7)), ['f1', 'f2', 'f2r'], "a new one at the page's foot");
  assert.strictEqual(answered(says('h1', 7, onText)), undefined, 'a new one on a piece of the text is about that piece');
  // only what was there by then, and each by any of his
  for (const m of [2, 5]) assert.deepStrictEqual(answered(says('h1', m, { thread: 'f2' })), ['f2']);
  assert.strictEqual(answered(says('h1', 0.5, { thread: 'f1' }), says('h2', 0.5)), undefined);
  assert.deepStrictEqual(answered(says('h1', 7, { thread: 'i1', ...onText }), says('h2', 8, { thread: 'f1' })), ['f1', 'i1']);
  // his own words that name him, and what is older than the look-back, are no mentions
  assert.strictEqual(pf({ comments: [asks('h3', 1, {}, me), asks('k0', -20000), says('h1', 7)] }).answered, undefined);
});

test("pageFacts: a mention in the page's text is answered by a new comment on the page since its first sighting, not by a reply", () => {
  const stored = merge(null, pf({ hits: [pageHit(ana)], now: at(2) }));
  const answered = (...his) => pf({ stored, comments: [pc('k1', ben, 1), ...his] }).answered;
  for (const o of [{}, { foot: false }]) assert.deepStrictEqual(answered(says('h1', 3, o)), [stored.bodySeen.id]);
  assert.strictEqual(answered(says('h1', 3, { thread: 'k1' })), undefined, 'a reply');
  assert.strictEqual(answered(says('h1', 1.5)), undefined, 'before it was sighted');
  // taken out of the text since: gone, not answered
  assert.strictEqual(pf({ stored: merge(stored, { key: stored.key, dropped: ['mention:' + stored.bodySeen.id] }), comments: [says('h1', 3)] }).answered, undefined);
});

test('the mentions he has answered add up over the reads, the newest 50; a record with none gets no such key', () => {
  const r = merge(null, pf({ comments: [asks('k1', 1)] }));
  assert.ok(!('answered' in r) && !('answered' in merge(r, { key: r.key, myComment: at(2) })));
  const one = merge(r, { key: r.key, answered: ['k1'] });
  assert.deepStrictEqual([one.answered, merge(one, { key: r.key }).answered, merge(one, { key: r.key, answered: ['k2', 'k1'] }).answered], [['k1'], ['k1'], ['k1', 'k2']]);
  // more than are kept: the newest, whichever thread, and the same at each read, so a read that says nothing new writes nothing
  const many = Array.from({ length: 60 }, (_, i) => asks('m' + i, 60 - i));
  const read = () => pf({ comments: [...many, says('h1', 70)] });
  const kept = merge(null, read());
  assert.deepStrictEqual([kept.answered.length, kept.answered[0], kept.answered.at(-1)], [50, 'm49', 'm0']);
  assert.deepStrictEqual(merge(kept, read()), kept);
  const more = merge(kept, { key: kept.key, answered: ['m60'] }).answered;
  assert.deepStrictEqual([more.length, more[0], more.at(-1)], [50, 'm48', 'm60']);
});

test("One alert: a mention in a page's comment is over once cleared, or once he has answered it", () => {
  const hit = (id, m) => ({ id, type: 'comment', pageId: '12345', lastModified: at(m) }), found = (m) => T0 + m * MIN;
  const r = merge(null, pf({ comments: [asks('k1', 1)] }));
  assert.deepStrictEqual([mentionOver(null, hit('k1', 1), found(2)), mentionOver(null, pageHit(ana), found(2))], [false, false], 'no record of the page');
  assert.strictEqual(mentionOver(r, hit('k1', 1), found(2)), false);
  const cleared = clicked(r, 5), answered = merge(r, { key: r.key, myComment: at(5), answered: ['k1'] });
  for (const over of [cleared, answered]) {
    // the row's own, whether Mentions had it by then or finds it later; by the record's time, if the search has another
    for (const [m, f] of [[1, 2], [1, 9], [1.1, 9], [6, 9]]) assert.strictEqual(mentionOver(over, hit('k1', m), found(f)), true, `${m}, found at ${f}`);
    assert.strictEqual(mentionOver(over, { id: 'k1', type: 'comment', pageId: '12345', lastModified: null }, found(9)), true, 'no time from the search');
    // one made since
    assert.strictEqual(mentionOver(over, hit('k2', 7), found(9)), false);
  }
  // one before it, which the record no longer has: a Clear covers it, an answer in the other's thread doesn't
  assert.deepStrictEqual([mentionOver(cleared, hit('k0', 0.5), found(9)), mentionOver(answered, hit('k0', 0.5), found(9)), mentionOver(answered, hit('k0', 0.5), found(2))], [true, false, false]);
  // cleared by a build that kept no click
  assert.strictEqual(mentionOver(merge(r, clearPartial(r)), hit('k1', 1), found(2)), true);
});

test('One alert: his comment in another thread takes the page\'s row out, and leaves the mention its line: he may not have seen it', () => {
  const comments = [asks('k1', 1), asks('k0', 0, {}, ana), says('h1', 5, { thread: 'k0' })];
  const [hit, older] = [['k1', 1], ['k0', 0]].map(([id, m]) => ({ id, type: 'comment', pageId: '12345', lastModified: at(m) }));
  // whether a read had the mention before he wrote or finds it only after
  for (const r of [merge(merge(null, pf({ comments: comments.slice(0, 2) })), pf({ comments })), merge(null, pf({ comments }))]) {
    assert.deepStrictEqual([why(r), mentionOver(r, hit, T0 + 2 * MIN), mentionOver(r, hit, T0 + 9 * MIN)], [null, false, false]);
    // the one he did answer is over, though the record's mention is the newer
    assert.deepStrictEqual([r.mention.id, mentionOver(r, older, T0 + 2 * MIN), mentionOver(r, older, T0 + 9 * MIN)], ['k1', true, true]);
    // then he answers it as well
    const both = merge(r, pf({ stored: r, comments: [...comments, says('h2', 8, { thread: 'k1' })] }));
    assert.deepStrictEqual([why(both), mentionOver(both, hit, T0 + 2 * MIN)], [null, true]);
  }
});

test('One alert: a mention Needs you never had is over by a Clear once Mentions listed it, not when Mentions finds it afterwards', () => {
  // in a reply to a reply, which Needs you doesn't read, or by an app
  const deep = { id: 'k3', type: 'comment', pageId: '12345', lastModified: at(3) }, found = (m) => T0 + m * MIN;
  const r = merge(null, pf({ own: true, comments: [pc('k1', ben, 1)] }));
  const cleared = clicked(r, 5), commented = merge(r, { key: r.key, myComment: at(5) });
  assert.deepStrictEqual([4, 5, 9].map((m) => mentionOver(cleared, deep, found(m))), [true, true, false]);
  assert.deepStrictEqual([4, 5, 9].map((m) => mentionOver(commented, deep, found(m))), [false, false, false], 'nothing says he has answered it');
  assert.strictEqual(mentionOver(cleared, { ...deep, lastModified: at(0.5) }, found(9)), false, 'nor when it is older than what he cleared');
  // the page's next row doesn't bring back what he cleared
  const next = merge(cleared, pf({ own: true, comments: [asks('k4', 8)] }));
  const k4 = { id: 'k4', type: 'comment', pageId: '12345', lastModified: at(8) };
  assert.deepStrictEqual([why(next), mentionOver(next, deep, found(4)), mentionOver(next, k4, found(9))], ['mention', true, false]);
  // nor does an edit of it since
  assert.strictEqual(mentionOver(next, { ...deep, lastModified: at(7) }, found(4)), true);
});

test("One alert: a mention that is its page's row is never over: one no read had found by the click, or a comment edited since", () => {
  const listed = T0 + 4.5 * MIN;
  const cleared = clicked(merge(null, pf({ comments: [asks('k1', 1)] })), 5);
  const late = merge(cleared, pf({ comments: [asks('k2', 4)] })), edited = merge(cleared, pf({ comments: [asks('k1', 9)] }));
  for (const [back, id, m] of [[late, 'k2', 4], [edited, 'k1', 1]]) {
    assert.deepStrictEqual([why(back), mentionOver(back, { id, type: 'comment', pageId: '12345', lastModified: at(m) }, listed)], ['mention', false], id);
  }
  assert.strictEqual(mentionOver(late, { id: 'k1', type: 'comment', pageId: '12345', lastModified: at(1) }, listed), true, 'the one he cleared');
  // answered, then edited
  const answered = merge(null, pf({ comments: [asks('k1', 1), says('h1', 5, { thread: 'k1' })] }));
  const again = merge(answered, pf({ stored: answered, comments: [asks('k1', 9), says('h1', 5, { thread: 'k1' })] }));
  assert.deepStrictEqual([answered, again].map((r) => [why(r), mentionOver(r, { id: 'k1', type: 'comment', pageId: '12345', lastModified: at(1) }, listed)]), [[null, true], ['mention', false]]);
});

test("One alert: a mention in a page's text is as old as its first sighting, however often the page was edited since", () => {
  const hit = (m, by = ana) => pageHit(by, { lastModified: at(m) }), late = T0 + 9 * MIN;
  const r = merge(null, pf({ hits: [pageHit(ana)], now: at(2) }));
  const cleared = clicked(r, 5);
  assert.strictEqual(mentionOver(r, hit(1), late), false);
  assert.strictEqual(mentionOver(cleared, hit(8), late), true);
  assert.strictEqual(mentionOver(merge(r, clearPartial(r)), hit(8), late), true, 'cleared by a build that kept no click');
  assert.strictEqual(mentionOver(cleared, { id: 'k9', type: 'comment', pageId: '12345', lastModified: at(8) }, late), false, 'a comment made since');
  // his comments: a new one on the page answers it, a reply in some thread there doesn't, though both take the row out
  for (const [o, over] of [[{}, true], [{ thread: 'k1' }, false]]) {
    const wrote = merge(r, pf({ stored: r, comments: [pc('k1', ben, 1), says('h1', 5, o)] }));
    assert.deepStrictEqual([why(wrote), mentionOver(wrote, hit(1), late), mentionOver(wrote, hit(8), T0 + 3 * MIN)], [null, over, over]);
  }
  // also behind a newer mention, in a comment, which one on a piece of the text doesn't answer
  const both = merge(r, pf({ stored: r, comments: [asks('k2', 4), says('h1', 5, { foot: false })] }));
  assert.deepStrictEqual([both.mention.id, mentionOver(both, hit(1), late), mentionOver(both, { id: 'k2', type: 'comment', pageId: '12345', lastModified: at(4) }, late)], ['k2', true, false]);
  // taken out of the text and put back: sighted anew, after the click
  const again = pf({ hits: [pageHit(ben)], now: at(8), stored: merge(cleared, { key: r.key, dropped: ['mention:' + r.mention.id] }) });
  const back = merge(merge(cleared, { key: r.key, dropped: ['mention:' + r.mention.id] }), again);
  assert.deepStrictEqual([why(back), mentionOver(back, hit(8, ben), T0 + MIN)], ['mention', false]);
  // one Needs you has not sighted: over when Mentions had it by the click
  const other = clicked(merge(null, pf({ comments: [pc('k1', ben, 1, doc(para(mention(ME))))] })), 5);
  assert.deepStrictEqual([mentionOver(other, hit(0.5), T0 + 4 * MIN), mentionOver(other, hit(0.5), late)], [true, false]);
});

test('ruleOf names a close jira.closed', () => {
  assert.strictEqual(ny.ruleOf({ kind: 'jira', why: 'closed' }), 'jira.closed');
});

test('countsOf keys a row by its time: a newer row of the same record is a new row', () => {
  const rows = [rowOf('jira:ACME-1', 'jira', 'comment', 9)];
  const before = [rowOf('jira:ACME-1', 'jira', 'comment', 5)];
  assert.deepStrictEqual(ny.countsOf(before, rows, new Map([['jira:ACME-1', { key: 'jira:ACME-1', myMove: at(6) }]])), [
    ['jira.comment.in', `jira:ACME-1|${at(9)}`], ['jira.comment.answered', `jira:ACME-1|${at(5)}`]]);
});

// ---- the switches (note 613): a rule off takes its reason out of Needs you, and nothing else
const { SWITCHES } = require('../src/switches');
const reads = (r, ...off) => { const w = reasonOf(r, new Set(off)); return w && w.why; };
const AFTER = at(20);
const toHim = doc(para(text('can you check '), mention(ME)));
const pageFact = (id) => ({ id, time: at(1), by: 'Ben Doe', byId: 'acc-ben', avatar: null, text: 'hi', where: 'comment' });
const his = (o = {}) => read(Object.assign({ issue: issue({ assignee: me }) }, o));
const given = [entry('h1', ana, 1, assign(null, ME))];
const shut = [entry('h1', ana, 1, ...closeTo('Closed', 'Done'))];
// each let in by one rule alone
const by = {
  mentions: read({ comments: [comment('c1', ben, 1, toHim)] }),
  assigned: his({ changelog: given }),
  comments: his({ comments: [comment('c1', ben, 1)] }),
  reported: read({ issue: reported(), comments: [comment('c1', ben, 1)] }),
  pageMentions: merge(null, { key: 'conf:1', kind: 'conf', id: '1', title: 'A', mention: pageFact('m1') }),
  pageComments: merge(null, { key: 'conf:2', kind: 'conf', id: '2', title: 'B', own: true, comment: pageFact('k1') }),
};
// where two rules meet
const CALLED = his({ comments: [comment('c1', ben, 1, toHim)] });
const BOTH = read({ issue: reported({ assignee: me }), comments: [comment('c1', ben, 1)] });
const GIVEN = his({ changelog: given, comments: [comment('c1', ana, 2, doc(para(text('take this one'))))] });
const DONE = read({ issue: reported({ assignee: me }), changelog: shut, comments: [comment('c1', ana, 2, doc(para(text('done now'))))] });
const CLOSED = read({ issue: reported(), changelog: shut, comments: [comment('c1', ana, 2, doc(para(text('done now'))))] });

test('a switch off takes out the rows its own rule let in, and no others', () => {
  assert.deepStrictEqual(Object.keys(by), SWITCHES.map((s) => s.rule));
  for (const [rule, r] of Object.entries(by)) {
    assert.ok(reads(r), rule);
    for (const s of SWITCHES) assert.strictEqual(!!reads(r, s.rule), s.rule !== rule, `${rule} with ${s.rule} off`);
  }
  // a close of one he only reported, too
  assert.deepStrictEqual([reads(CLOSED), reads(CLOSED, 'reported')], ['closed', null]);
});

test('a row two rules let in stays while either is on', () => {
  // a comment on his ticket that @mentions him; one on a ticket that is his and that he reported
  assert.deepStrictEqual([reads(CALLED), reads(CALLED, 'mentions'), reads(CALLED, 'comments'), reads(CALLED, 'mentions', 'comments')],
    ['mention', 'comment', 'mention', null]);
  assert.deepStrictEqual([reads(BOTH, 'comments'), reads(BOTH, 'reported'), reads(BOTH, 'comments', 'reported')],
    ['comment', 'comment', null]);
});

test('what was said with an assignment or a close is a comment like any other once that rule is off', () => {
  assert.deepStrictEqual([reads(GIVEN), reads(GIVEN, 'assigned'), reads(GIVEN, 'assigned', 'comments')], ['assigned', 'comment', null]);
  // and a change of his still answers it
  assert.strictEqual(reads({ ...GIVEN, myMove: AFTER, moved: [AFTER] }, 'assigned'), null);
  // the same with a close: his own ticket that he reported, closed with a comment
  assert.deepStrictEqual([reads(DONE), reads(DONE, 'reported'), reads(DONE, 'reported', 'comments')], ['closed', 'comment', null]);
  assert.strictEqual(reads({ ...DONE, myMove: AFTER, moved: [AFTER] }, 'reported'), null);
});

test('the row of a reason left shows that reason, the newest of those left', () => {
  const rows = (r, ...off) => rowsOf([r], { confluenceOn: true, off: new Set(off) }).map((x) => [x.why, x.text, x.by, x.time]);
  assert.deepStrictEqual(rows(GIVEN, 'assigned'), [['comment', 'take this one', 'Ana Lima', at(2)]]);
  // a newer comment in front of an older mention: the mention once the comments are off
  const two = his({ comments: [comment('c1', ana, 1, toHim), comment('c2', ben, 2)] });
  assert.deepStrictEqual(rows(two), [['comment', 'plain words', ben.displayName, at(2)]]);
  assert.deepStrictEqual(rows(two, 'comments'), [['mention', 'can you check @x', 'Ana Lima', at(1)]]);
});

test('a mention that is off still counts in what his change answers, but not in which row is in front', () => {
  const asked = [comment('c1', ana, 2, doc(para(mention(ME), text(' can you take this'))))];
  const before = his({ changelog: given, comments: asked });
  const after = his({ changelog: [...given, entry('h2', me, 3, status)], comments: asked });
  const rows = (r, ...off) => rowsOf([r], { confluenceOn: true, off: new Set(off) }).map((x) => [x.why, x.text]);
  assert.deepStrictEqual([rows(before, 'mentions'), rows(after, 'mentions')],
    [[['assigned', '@x can you take this']], [['comment', '@x can you take this']]]);
  assert.deepStrictEqual([reads(before), reads(after)], ['mention', 'mention']);
  // the same change made from the ticket's tab, which no read of the history has judged yet
  const tab = merge(before, { key: before.key, myMove: at(3), moved: [at(3)] });
  assert.deepStrictEqual(rows(tab, 'mentions'), [['comment', '@x can you take this']]);
  assert.strictEqual(reads(tab), 'mention');
});

test('a comment on his page that @mentions him stays while either of its rules is on', () => {
  const r = merge(null, { key: 'conf:3', kind: 'conf', id: '3', title: 'C', own: true, mention: pageFact('k1'), comment: pageFact('k1') });
  assert.deepStrictEqual([reads(r), reads(r, 'pageMentions'), reads(r, 'pageComments'), reads(r, 'pageMentions', 'pageComments')],
    ['mention', 'comment', 'mention', null]);
});

// doneTo and mentionOver are told nothing of the switches: a click of his ends nothing while its reason is unanswered
test("a ticket's own line and a page's line in Mentions go by every rule", () => {
  assert.strictEqual(ny.doneTo({ ...CALLED, clickedAt: AFTER }), null);
  assert.strictEqual(ny.mentionOver({ ...by.pageMentions, clickedAt: AFTER }, { id: 'm1', type: 'comment', lastModified: at(1) }, T0), false);
});
