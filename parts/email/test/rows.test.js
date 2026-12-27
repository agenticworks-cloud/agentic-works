'use strict';
// The pure helpers behind the sidebar: Needs you's rows and badge, its line, and the rows the page draws.
const test = require('node:test'); const assert = require('node:assert');
const { rowsOf, badgeOf, needsYouLine, NEEDS_YOU, recordRow, messageRow } = require('../src/list');

const at = (hm) => { const [h, m] = hm.split(':').map(Number); return new Date(2026, 11, 5, h, m).getTime(); };
const local = (d, h, m) => new Date(2026, 11, d, h, m).toISOString();

const rec = (id, conversationId, over = {}) => Object.assign({
  id, conversationId, receivedDateTime: local(5, 9, 0), state: 'counting',
  from: { name: 'Ben Carter', address: 'ben.carter@example.com' },
  subject: 'RE: Nightly job failed', preview: 'Can you look at this on Monday?', webLink: 'https://example.com/m/' + id,
}, over);

const THREE = [
  rec('1', 'conv-1', { receivedDateTime: local(5, 14, 0) }),
  rec('2', 'conv-2', { receivedDateTime: local(5, 13, 0), from: { name: 'Ana Silva', address: 'ana.silva@example.com' }, subject: 'Budget numbers by Friday?' }),
  rec('3', 'conv-3', { receivedDateTime: local(5, 12, 0), from: { name: 'Kim Lee', address: 'kim.lee@example.com' }, subject: 'Q4 plan' }),
];
const FIVE = THREE.concat([
  rec('4', 'conv-4', { receivedDateTime: local(5, 11, 0), from: { name: 'Lee Fox', address: 'lee.fox@example.com' }, subject: 'Lunch' }),
  rec('5', 'conv-5', { receivedDateTime: local(5, 10, 0), from: { name: 'Max Roe', address: 'max.roe@example.com' }, subject: 'Parking' }),
]);

test('two emails on one thread make one row, the newer, counted once; rows newest first', () => {
  const rows = rowsOf([
    rec('old', 'conv-1', { receivedDateTime: local(5, 8, 0), subject: 'first' }),
    rec('other', 'conv-2', { receivedDateTime: local(5, 9, 0) }),
    rec('new', 'conv-1', { receivedDateTime: local(5, 10, 0), subject: 'second' }),
    rec('done', 'conv-3', { receivedDateTime: local(5, 11, 0), state: 'cleared' }),
    rec('gone', 'conv-4', { receivedDateTime: local(5, 12, 0), state: 'gone' }),
    rec('answered', 'conv-5', { receivedDateTime: local(5, 13, 0), state: 'answered' }),
  ]);
  assert.deepStrictEqual(rows.map((r) => r.id), ['new', 'other']);
  assert.strictEqual(badgeOf(rows).value, 2);
});

test('the badge counts threads; its tooltip names three, then the rest', () => {
  assert.deepStrictEqual(badgeOf(FIVE), { value: 5, tooltip: '5 emails need you: Ben Carter: RE: Nightly job failed; '
    + 'Ana Silva: Budget numbers by Friday?; Kim Lee: Q4 plan; and 2 more' });
  assert.strictEqual(badgeOf(FIVE.slice(0, 1)).tooltip, '1 email needs you: Ben Carter: RE: Nightly job failed');
  assert.strictEqual(badgeOf(THREE).tooltip, '3 emails need you: Ben Carter: RE: Nightly job failed; '
    + 'Ana Silva: Budget numbers by Friday?; Kim Lee: Q4 plan');
  assert.strictEqual(badgeOf(FIVE.slice(0, 4)).tooltip.endsWith('; and 1 more'), true);
  assert.strictEqual(badgeOf([]), undefined);
});


test("Needs you's line: Checking… until a check works, then the count and the last check, and retrying", () => {
  const line = (lastChecked, retrying, count) => needsYouLine({ lastChecked, retrying, count });
  assert.strictEqual(line(null, false, 0), 'Checking…');
  assert.strictEqual(line(null, false, 2), '2 · Checking…');
  assert.strictEqual(line(at('14:02'), false, 2), '2 · Last checked 14:02');
  assert.strictEqual(line(at('14:02'), false, 0), 'Last checked 14:02');
  assert.strictEqual(line(at('14:02'), true, 2), '2 · Last checked 14:02; retrying');
  assert.strictEqual(line(at('14:02'), true, 0), 'Last checked 14:02; retrying');
  assert.strictEqual(line(null, true, 0), 'Checking…', 'retrying before any check worked');
});


test('with the switch off (note 613), a thread\'s row is its newest email that a rule of his let in, if it has one', () => {
  const T8 = local(5, 8, 0), T9 = local(5, 9, 0), T10 = local(5, 10, 0);
  const own = rec('own', 'c1', { receivedDateTime: T9, rule: 'r1' }), later = rec('later', 'c1', { receivedDateTime: T10 }), other = rec('other', 'c2', { receivedDateTime: T8 });
  const ids = (o) => rowsOf([own, later, other], o).map((r) => r.id);
  assert.deepStrictEqual([ids(), ids({}), ids({ toYou: true }), ids({ toYou: false })], [['later', 'other'], ['later', 'other'], ['later', 'other'], ['own']]);
  assert.deepStrictEqual(rowsOf([{ ...own, state: 'cleared' }, later], { toYou: false }), [], 'one that no longer counts brings nothing');
  // a rule whose file is gone since: the record still says a rule let it in
  assert.deepStrictEqual(rowsOf([rec('g', 'c4', { rule: 'gone' })], { toYou: false }).map((r) => r.id), ['g']);
});

test("a Needs-you record is a row: the sender, the subject and the start, its time, a photo key, and Clear", () => {
  const row = recordRow(rowsOf([rec('1', 'conv-1', { receivedDateTime: local(5, 14, 1), preview: 'First line\nSecond   line' })])[0], at('15:00'));
  assert.deepStrictEqual(row, { id: 'conv-1', name: 'Ben Carter', time: '14:01', subject: 'RE: Nightly job failed',
    preview: 'First line Second line', face: { key: 'ben.carter@example.com', name: 'Ben Carter' }, clearable: true, draft: false, tip: '',
    fold: false, kind: null, emailId: '1', rule: null, unconfirmed: false });
  const later = new Date(2026, 11, 7, 9, 0).getTime();
  assert.strictEqual(recordRow(rowsOf([rec('1', 'conv-1', { receivedDateTime: local(5, 14, 1) })])[0], later).time, 'Dec 5, 14:01');
});

test('a sender with no name shows the address; an email with no subject says so', () => {
  const row = recordRow(rowsOf([rec('1', 'conv-1', { from: { name: '', address: 'ben.carter@example.com' }, subject: '' })])[0], at('15:00'));
  assert.strictEqual(row.name, 'ben.carter@example.com');
  assert.strictEqual(row.subject, '(no subject)');
});

const msg = (id, over = {}) => Object.assign({
  id, conversationId: 'conv-' + id, receivedDateTime: local(5, 14, 0), isDraft: false, subject: 'Budget',
  bodyPreview: 'Can you send them?', from: { emailAddress: { name: 'Ana Silva', address: 'ana@example.com' } },
  toRecipients: [{ emailAddress: { name: 'Sean', address: 'sean@example.com' } }],
}, over);

test("a folder's row: who sent it; his own and a draft name who they go to, with that person's photo", () => {
  const ctx = { mine: new Set(['sean@example.com']), now: at('15:00') };
  assert.deepStrictEqual(messageRow(msg('1'), ctx), { id: 'conv-1', name: 'Ana Silva', time: '14:00', subject: 'Budget',
    preview: 'Can you send them?', face: { key: 'ana@example.com', name: 'Ana Silva' }, clearable: false, draft: false,
    emailId: '1', needsMe: false });
  const own = messageRow(msg('2', { from: { emailAddress: { address: 'sean@example.com' } },
    toRecipients: [{ emailAddress: { name: 'Kim Lee', address: 'kim@example.com' } }, { emailAddress: { name: 'Max Roe' } }] }), ctx);
  assert.strictEqual(own.name, 'To: Kim Lee, +1');
  assert.deepStrictEqual(own.face, { key: 'kim@example.com', name: 'Kim Lee' });
  const draft = messageRow(msg('3', { isDraft: true, toRecipients: [] }), ctx);
  assert.deepStrictEqual([draft.name, draft.draft], ['To: (no recipients)', true]);
  assert.strictEqual(messageRow(msg('4', { subject: '' }), ctx).subject, '(no subject)');
});

test('Needs you is the first place, keyed needs', () => {
  assert.deepStrictEqual(NEEDS_YOU, { kind: 'needsYou', key: 'needs' });
});

test('a row from Graph shows the hidden subject and preview', () => {
  const K = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('');
  const hide = (x) => x.split(K).join('[secret ' + 'hidden: AWS access key]');
  const row = messageRow(msg('1', { subject: 'Key ' + K, bodyPreview: 'use ' + K }), { mine: new Set(), now: at('15:00'), hide });
  assert.strictEqual(row.subject, 'Key [secret ' + 'hidden: AWS access key]');
  assert.strictEqual(row.preview, 'use [secret ' + 'hidden: AWS access key]');
});

// ---- the tooltip (note 630)
const { tipOf } = require('../src/ahead');
const TL = { lines: ['Ben wants the job looked at.'], count: 1, unit: 'email', to: '2026-12-05T08:00:00.000Z', at: '2026-12-05T08:01:00.000Z' };

test('a row has the TL;DR as its tip only when asked and the record has one', () => {
  const r = rec('1', 'conv-1', { tldr: TL });
  assert.strictEqual(recordRow(r, at('15:00'), { tldr: true }).tip, tipOf(TL, 'Ben Carter', r.receivedDateTime));
  assert.strictEqual(recordRow(r, at('15:00')).tip, '');
  assert.strictEqual(recordRow(rec('2', 'conv-2'), at('15:00'), { tldr: true }).tip, '');
});

test('a stored tldr of another shape is no TL;DR and never throws', () => {
  for (const bad of [{ lines: [] }, { lines: 'x', count: 1, unit: 'email', to: 'a', at: 'b' }, { lines: [1], count: 1, unit: 'email', to: 'a', at: 'b' },
    Object.assign({}, TL, { count: 0 }), Object.assign({}, TL, { count: 1.5 }), Object.assign({}, TL, { unit: 'chat' }),
    Object.assign({}, TL, { to: 5 }), Object.assign({}, TL, { at: undefined }), 'text', 7, [],
    // `to` and `at` ISO times, not only text: one Date.parse reads loosely, or not at all, is none
    Object.assign({}, TL, { to: 'Dec 5 2026 08:00' }), Object.assign({}, TL, { to: '2026-12-05' }), Object.assign({}, TL, { at: 'now' }),
    Object.assign({}, TL, { at: '2026-13-45T25:61:00Z' })]) {
    assert.strictEqual(recordRow(rec('1', 'conv-1', { tldr: bad }), at('15:00'), { tldr: true }).tip, '', JSON.stringify(bad));
  }
});

// ---- the fold and the counts (note 610)
const { foldOf, countsOf } = require('../src/list');
const { dayOf } = require('../src/counts');
const VER = (over) => Object.assign({ asks: false, kind: 'newsletter', for: local(5, 9, 0), at: local(5, 9, 1) }, over);

test('foldOf: a verdict no on the record\'s time folds; held, off, asks null or another time keep it up', () => {
  assert.strictEqual(foldOf(rec('1', 'c', { verdict: VER() }), true), true);
  assert.strictEqual(foldOf(rec('1', 'c', { verdict: VER(), held: local(5, 9, 0) }), true), false);
  assert.strictEqual(foldOf(rec('1', 'c', { verdict: VER() }), false), false);
  assert.strictEqual(foldOf(rec('1', 'c', { verdict: VER({ asks: null, kind: null }) }), true), false);
  assert.strictEqual(foldOf(rec('1', 'c', { verdict: VER({ for: local(5, 8, 0) }) }), true), false);
  assert.strictEqual(foldOf(rec('1', 'c'), true), false);
});

test('recordRow of a fold row says the kind and its email', () => {
  const row = recordRow(rec('1', 'conv-1', { verdict: VER() }), at('15:00'), { fold: true });
  assert.strictEqual(row.preview, 'a newsletter');
  assert.strictEqual(row.fold, true);
  assert.strictEqual(row.kind, 'newsletter');
  assert.strictEqual(row.emailId, '1');
  const up = recordRow(rec('1', 'conv-1'), at('15:00'));
  assert.strictEqual(up.fold, false);
  assert.strictEqual(up.preview, 'Can you look at this on Monday?');
  assert.strictEqual(up.emailId, '1');
});

test('countsOf: in; with on, down or up; leaving by state and place', () => {
  const a = rec('a', 'c-a', { verdict: VER() });
  const b = rec('b', 'c-b', { verdict: VER({ asks: true, kind: null }) });
  const c = rec('c', 'c-c');
  const d = rec('d', 'c-d', { verdict: VER({ for: local(5, 8, 0) }) });
  const drawn = [a, b, c, d].map((r) => Object.assign({}, r, { fold: foldOf(r, true) }));
  const byId = new Map(drawn.map((r) => [r.id, r]));
  const today = dayOf(Date.parse(VER().at));   // the day the verdicts were made
  assert.deepStrictEqual(countsOf(null, drawn, byId, { today }), ['a', 'b', 'c', 'd'].map((k) => ['email.toYou.in', k]));
  assert.deepStrictEqual(countsOf(null, drawn, byId, { on: true, today }), [
    ['email.toYou.in', 'a'], ['email.toYou.down.newsletter', 'a'], ['email.toYou.in', 'b'], ['email.toYou.up', 'b'],
    ['email.toYou.in', 'c'], ['email.toYou.in', 'd']]);
  const now = [c];
  const cur = new Map([['a', Object.assign({}, a, { state: 'cleared' })], ['b', Object.assign({}, b, { state: 'answered' })],
    ['c', c], ['d', Object.assign({}, d, { state: 'counting' })]]);
  assert.deepStrictEqual(countsOf(drawn, now, cur, { on: true, today }), [
    ['email.toYou.in', 'c'], ['email.toYou.cleared.fold', 'a'], ['email.toYou.answered.up', 'b']]);
  assert.deepStrictEqual(countsOf(drawn, now, new Map(), { on: true, today }), [['email.toYou.in', 'c']]);
});

test('countsOf: up and down once for each verdict, on the day it was made; in on each day a thread is drawn (Ruling 14)', () => {
  const made = dayOf(Date.parse(VER().at)), after = dayOf(Date.parse(VER().at) + 86400000);
  const a = rec('a', 'c-a', { verdict: VER() });
  const b = rec('b', 'c-b', { verdict: VER({ asks: true, kind: null }) });
  const drawn = [a, b].map((r) => Object.assign({}, r, { fold: foldOf(r, true) }));
  const names = (today, list = drawn) => countsOf(null, list, new Map(list.map((r) => [r.id, r])), { on: true, today }).map((c) => c[0]);
  assert.deepStrictEqual(names(made), ['email.toYou.in', 'email.toYou.down.newsletter', 'email.toYou.in', 'email.toYou.up']);
  assert.deepStrictEqual(names(after), ['email.toYou.in', 'email.toYou.in'], 'drawn the day after: in again, not its verdict');
  // Needs me given for its email: the thread is up, and its verdict was counted down on the day it was made
  const held = rec('h', 'c-h', { verdict: VER(), held: VER().for });
  const up = [Object.assign({}, held, { fold: foldOf(held, true) })];
  assert.strictEqual(up[0].fold, false);
  assert.deepStrictEqual(names(after, up), ['email.toYou.in'], 'held, the day after: no down');
});

test('countsOf: a Codex verdict counts down and up under email.toYou.codex; no by, or claude, counts as today', () => {
  const today = dayOf(Date.parse(VER().at));
  const names = (by) => {
    const a = rec('a', 'c-a', { verdict: VER(by ? { by } : null) });
    const b = rec('b', 'c-b', { verdict: VER(Object.assign({ asks: true, kind: null }, by ? { by } : null)) });
    const drawn = [a, b].map((r) => Object.assign({}, r, { fold: foldOf(r, true) }));
    return countsOf(null, drawn, new Map(drawn.map((r) => [r.id, r])), { on: true, today }).map((c) => c[0]);
  };
  assert.deepStrictEqual(names('codex'), ['email.toYou.in', 'email.toYou.codex.down.newsletter', 'email.toYou.in', 'email.toYou.codex.up']);
  const plain = ['email.toYou.in', 'email.toYou.down.newsletter', 'email.toYou.in', 'email.toYou.up'];
  assert.deepStrictEqual(names(undefined), plain);
  assert.deepStrictEqual(names('claude'), plain);
});

// ---- rules of his own (note 611)
const RULE = 'a'.repeat(40);
const RULES = new Map([[RULE, { key: RULE, address: 'notifications@acmecharge.example', subject: 'Rate change at your station',
  start: local(1, 9, 0), made: local(1, 9, 0) }]]);

test("recordRow of a rule's record says its rule, only while the rule is there, and whether the sender is unconfirmed", () => {
  const r = rec('1', 'conv-1', { rule: RULE, unconfirmed: true });
  const row = recordRow(r, at('15:00'), { rules: RULES });
  assert.deepStrictEqual(row.rule, { key: RULE, address: 'notifications@acmecharge.example', subject: 'Rate change at your station' });
  assert.strictEqual(row.unconfirmed, true);
  assert.strictEqual(recordRow(r, at('15:00'), { rules: new Map() }).rule, null);
  assert.strictEqual(recordRow(r, at('15:00')).rule, null);
  const plain = recordRow(rec('2', 'conv-2'), at('15:00'), { rules: RULES });
  assert.deepStrictEqual([plain.rule, plain.unconfirmed], [null, false]);
});

test("foldOf: a rule's record is never in the fold", () => {
  assert.strictEqual(foldOf(rec('1', 'c', { rule: RULE, verdict: VER() }), true), false);
  assert.strictEqual(foldOf(rec('1', 'c', { rule: RULE, verdict: VER(), held: local(5, 8, 0) }), true), false);
});

test("countsOf: a rule's record counts in, rule.in and rule.unconfirmed, and no verdict", () => {
  const today = dayOf(Date.parse(VER().at));
  const names = (over, on = true) => {
    const r = Object.assign(rec('1', 'c', Object.assign({ rule: RULE, verdict: VER() }, over)), { fold: false });
    return countsOf(null, [r], new Map([[r.id, r]]), { on, today });
  };
  const marked = [['email.toYou.in', '1'], ['email.toYou.rule.in', '1'], ['email.toYou.rule.unconfirmed', '1']];
  assert.deepStrictEqual(names({ unconfirmed: true }), marked);
  assert.deepStrictEqual(names({ unconfirmed: true }, false), marked, 'counted with the filter off too');
  assert.deepStrictEqual(names({ verdict: VER({ asks: true, kind: null }) }), [['email.toYou.in', '1'], ['email.toYou.rule.in', '1']]);
});

// ---- a rule of his own words (note 612): its no is on a thread's newest email alone, whatever that one asks
const OWN = VER({ kind: 'yourRule' });
test('foldOf: by his own rule a thread folds while no other email of it waits, as the folder has them now', () => {
  const folds = (others, over = { verdict: OWN }) => { const r = rec('2', 'c', over); return foldOf(r, true, [r].concat(others)); };
  assert.strictEqual(folds([]), true, 'alone');
  assert.strictEqual(folds([rec('1', 'c', { verdict: VER() })]), true, 'the other asks nothing');
  assert.strictEqual(folds([rec('1', 'c', { verdict: OWN })]), true, 'nor one by his own rule');
  for (const [why, over] of [['it asks him something', { verdict: VER({ asks: true, kind: null }) }], ['unsure', { verdict: VER({ asks: null, kind: null }) }],
    ['not judged', {}], ['a verdict of another shape', { verdict: VER({ kind: 'gossip' }) }], ['Needs me', { verdict: VER(), held: local(5, 9, 0) }],
    ['a rule he made with a click', { verdict: VER(), rule: RULE }]]) {
    assert.strictEqual(folds([rec('1', 'c', over)]), false, why);
    assert.strictEqual(folds([rec('1', 'c', { verdict: VER() }), rec('0', 'c', over)]), false, `${why}, the oldest of three`);
    for (const state of ['answered', 'cleared', 'gone']) assert.strictEqual(folds([rec('1', 'c', Object.assign({ state }, over))]), true, `${why}, ${state}`);
    assert.strictEqual(folds([rec('1', 'other', over)]), true, `${why}, in another thread`);
    assert.strictEqual(folds([rec('1', 'c', over)], { verdict: VER() }), true, `${why}, under a no of another kind: the thread folds, as before`);
  }
  assert.strictEqual(folds([], { rule: RULE, verdict: OWN }), false, 'let in by a rule he made with a click: never');
});

test('countsOf: a no by his own rule counts down once it folds its thread, and as nothing while another email of it waits', () => {
  const today = dayOf(Date.parse(VER().at));
  const counted = (over, other) => {
    const drawn = [rec('2', 'c', over), rec('3', 'another', { verdict: VER() })], all = drawn.concat(rec('1', 'c', other));
    const out = countsOf(null, drawn, new Map(all.map((r) => [r.id, r])), { on: true, today });
    assert.deepStrictEqual(out.filter((c) => c[1] === '3').map((c) => c[0]), ['email.toYou.in', 'email.toYou.down.newsletter'], 'the next row counts all the same');
    return out.filter((c) => c[1] === '2').map((c) => c[0]);
  };
  assert.deepStrictEqual(counted({ verdict: OWN }, {}), ['email.toYou.in']);
  assert.deepStrictEqual(counted({ verdict: OWN }, { state: 'answered' }), ['email.toYou.in', 'email.toYou.down.yourRule']);
  // Needs me given for its email, or a no of another kind: as before
  assert.deepStrictEqual(counted({ verdict: OWN, held: OWN.for }, { state: 'answered' }), ['email.toYou.in', 'email.toYou.down.yourRule']);
  assert.deepStrictEqual(counted({ verdict: VER() }, {}), ['email.toYou.in', 'email.toYou.down.newsletter']);
});

test("messageRow: Needs me, with the address and the subject a rule would keep, only on a row that can have one", () => {
  const K = 'station-42';
  const ctx = { mine: new Set(['sean@example.com']), now: at('15:00'), hide: (x) => x.split(K).join('[hidden]'), ruleable: true };
  const from = { emailAddress: { name: 'AcmeCharge', address: 'Notifications@AcmeCharge.example' } };
  const row = messageRow(msg('1', { from, subject: 'RE: Rate change at ' + K }), ctx);
  assert.strictEqual(row.emailId, '1');
  assert.strictEqual(row.needsMe, true);
  assert.deepStrictEqual(row.ruleOf, { address: 'Notifications@AcmeCharge.example', subject: 'Rate change at [hidden]' });
  const none = (over, o = ctx) => {
    const r = messageRow(msg('2', Object.assign({ from }, over)), o);
    assert.deepStrictEqual([r.emailId, r.needsMe, 'ruleOf' in r], ['2', false, false], JSON.stringify(over));
  };
  none({}, Object.assign({}, ctx, { ruleable: false }));
  none({ from: { emailAddress: { address: 'sean@example.com' } } });
  none({ isDraft: true });
  none({ '@odata.type': '#microsoft.graph.eventMessageRequest' });
  none({ from: { emailAddress: { name: 'AcmeCharge' } } });
  none({ from: {} });
  none({ from: undefined });
});

test("Needs you's line says when a rule can't be read, after Checking… too", () => {
  const line = (lastChecked, unreadable) => needsYouLine({ lastChecked, retrying: false, count: 2, unreadable });
  assert.strictEqual(line(at('14:02'), 1), "2 · Last checked 14:02; a rule can't be read");
  assert.strictEqual(line(at('14:02'), 2), "2 · Last checked 14:02; 2 rules can't be read");
  assert.strictEqual(line(null, 1), "2 · Checking…; a rule can't be read");
  assert.strictEqual(line(at('14:02'), 0), '2 · Last checked 14:02');
  assert.strictEqual(needsYouLine({ lastChecked: at('14:02'), retrying: true, count: 0, unreadable: 1 }),
    "Last checked 14:02; retrying; a rule can't be read");
});
