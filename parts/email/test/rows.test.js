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


test("a Needs-you record is a row: the sender, the subject and the start, its time, a photo key, and Clear", () => {
  const row = recordRow(rowsOf([rec('1', 'conv-1', { receivedDateTime: local(5, 14, 1), preview: 'First line\nSecond   line' })])[0], at('15:00'));
  assert.deepStrictEqual(row, { id: 'conv-1', name: 'Ben Carter', time: '14:01', subject: 'RE: Nightly job failed',
    preview: 'First line Second line', face: { key: 'ben.carter@example.com', name: 'Ben Carter' }, clearable: true, draft: false, tip: '' });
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
    preview: 'Can you send them?', face: { key: 'ana@example.com', name: 'Ana Silva' }, clearable: false, draft: false });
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

// ---- the tooltip (note 129)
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
