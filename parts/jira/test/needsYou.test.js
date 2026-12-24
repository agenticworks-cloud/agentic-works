'use strict';
const test = require('node:test'); const assert = require('node:assert');
const ny = require('../src/needsYou');
const { ticketFacts, merge, reasonOf, rowsOf, badgeOf, clearPartial, isPerson } = ny;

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
    issue: issue(), meId: ME, since: SINCE, changelog: [], dropped: ['mention:c9', 'comment:c9'],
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
  const p = ticketFacts({ issue: issue(), meId: ME, since: SINCE, changelog: [], dropped: ['mention:c9'],
    comments: [comment('c9', ben, 9, doc(para(mention(ME))))] });
  assert.strictEqual(p.mention, undefined);
  assert.strictEqual(p.comment.id, 'c9');
  const q = ticketFacts({ issue: issue(), meId: ME, since: SINCE, changelog: [entry('h1', ana, 1, assign(null, ME))], dropped: ['assigned:h1'] });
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

test('clear covers the newest event and a newer one brings the row back', () => {
  const r = read({ comments: [comment('c1', ben, 1, doc(para(mention(ME)))), comment('c2', ana, 3, doc(para(mention(ME))))] });
  assert.deepStrictEqual(clearPartial(r), { key: r.key, clearedAt: at(3) });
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

// pageFacts: what one read of a Confluence page says (rules 4 and 5)
const pc = (id, author, m, adf = doc(para(text('plain words')))) => ({ id, authorId: author.accountId, createdAt: at(m), adf });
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
  assert.strictEqual(r.comment.id, 'c1');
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
  // the ticket is his now and another's report: the close counts no more, and only a comment of his answers hers
  const his = merge(then(null), ticketFacts({ issue: issue({ reporter: ben, assignee: me }), comments: [said],
    changelog: [entry('h0', ben, 0, assign('acc-ana', ME)), close, entry('h2', me, 4, status)], meId: ME, since: SINCE }));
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
  // reopened by someone else: her question is still there to answer, until a move of his after both
  const opened = [moved, close, entry('h3', ben, 4, ...reopen)];
  assert.deepStrictEqual(shown(read({ issue: reported(), comments, changelog: opened })), ['comment', 'which account?']);
  assert.strictEqual(shown(read({ issue: reported(), comments, changelog: [...opened, entry('h4', me, 5, status)] })), null);
  // given to him, then to someone else
  const given = [moved, entry('h2', ana, 3, assign('acc-ana', ME)), entry('h3', ana, 4, assign(ME, 'acc-ben'))];
  assert.deepStrictEqual(shown(read({ issue: reported({ assignee: me }), comments, changelog: given.slice(0, 2) })), ['assigned', 'which account?']);
  assert.deepStrictEqual(shown(read({ issue: reported({ assignee: ben }), comments, changelog: given })), ['comment', 'which account?']);
  assert.strictEqual(shown(read({ issue: reported({ assignee: ben }), comments, changelog: [...given, entry('h4', me, 5, status)] })), null);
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
  // a move of his after it all has answered the assignment and what was said with it
  assert.strictEqual(shown(read({ issue: his, comments: [adds(2)], changelog: [given, close(ben), entry('h4', me, 3, status)] })), null);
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
