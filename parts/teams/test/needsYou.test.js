'use strict';
const test = require('node:test'); const assert = require('node:assert');
const N = require('../src/needsYou');
const ME = 'me';
const NAMES = { me: 'Sean Ahn', a: 'Ana Lima', b: 'Ben Carter' };
const at = (hm) => `2026-11-17T${hm}:00Z`;
const SINCE = Date.parse('2026-11-10T12:00:00Z');
const MENTION = { mentions: [{ mentioned: { user: { id: ME } } }] };
const m = (id, from, time, text = 'x', extra) => Object.assign({ id, messageType: 'message', createdDateTime: time,
  from: from === 'app' ? { application: { id: 'w', displayName: 'Workflows' } } : { user: { id: from, displayName: NAMES[from] } },
  body: { content: text } }, extra);
const fact = (id, time, o) => Object.assign({ id, time, from: 'Ana Lima', text: 'x', tip: 'x' }, o);
const rec = (o) => N.merge(null, Object.assign({ key: 'chat:g', kind: 'group', id: 'g', name: 'Ops, Ana, Ben', face: null, hidden: false }, o));
const one = (preview, o) => Object.assign({ id: 'd', chatType: 'oneOnOne', topic: null, members: [{ userId: ME, displayName: 'Sean Ahn' }, { userId: 'b', displayName: 'Ben Carter' }], viewpoint: { lastMessageReadDateTime: at('10:00') }, lastMessagePreview: preview }, o);
const grp = (preview, o) => Object.assign({ id: 'g', chatType: 'group', topic: 'Ops', members: [], viewpoint: { lastMessageReadDateTime: at('10:00') }, lastMessagePreview: preview }, o);
const ON = { mentionsOnly: true, channelsOn: true }, OFF = { mentionsOnly: false, channelsOn: true };

test('a person is a user: not an app, a system event, or a deleted message', () => {
  assert.strictEqual(N.fromPerson(m('1', 'b', at('11:00'))), true);
  assert.strictEqual(N.fromPerson(m('2', 'app', at('11:00'))), false);
  assert.strictEqual(N.fromPerson(m('3', 'b', at('11:00'), 'x', { messageType: 'systemEventMessage' })), false);
  assert.strictEqual(N.fromPerson(m('4', 'b', at('11:00'), '', { deletedDateTime: at('11:05') })), false);
  assert.strictEqual(N.fromPerson(m('5', 'b', at('11:00'), '', { isDeleted: true })), false);
});

test('messageFacts: theirs, the mention, his last, how far it was read, and what was deleted', () => {
  const f = N.messageFacts([m('0', 'app', at('11:30')), m('d', 'a', at('11:15'), '', { deletedDateTime: at('11:20') }),
    m('3', 'a', at('11:00'), '<p>@Sean can you check?</p>', MENTION), m('2', ME, at('10:30')), m('1', 'a', at('10:00'))], ME, SINCE);
  assert.deepStrictEqual([f.theirs.id, f.mention.id, f.mine, f.judged, f.gone], ['3', '3', at('10:30'), at('11:30'), ['d']]);
  assert.deepStrictEqual([f.mention.from, f.mention.text, f.mention.time], ['Ana Lima', '@Sean can you check?', at('11:00')]);
});

test('messageFacts: nothing older than the look-back, and @everyone is not a mention of him', () => {
  const old = N.messageFacts([m('o', 'a', '2026-11-01T09:00:00Z', 'x', MENTION)], ME, SINCE);
  assert.deepStrictEqual([old.theirs, old.mention, old.judged], [null, null, '2026-11-01T09:00:00Z']);
  const all = N.messageFacts([m('e', 'a', at('11:00'), 'x', { mentions: [{ mentioned: { conversation: { id: 'g' } } }] })], ME, SINCE);
  assert.deepStrictEqual([all.theirs.id, all.mention], ['e', null]);
});

test('listFacts: a one-to-one from its preview; a group its read time; each its name and whether hidden', () => {
  const d = N.listFacts(one(m('p', 'b', at('11:00'), 'Can you look?')), ME, SINCE);
  assert.deepStrictEqual([d.key, d.kind, d.name, d.face, d.hidden, d.theirs.id, d.theirs.text, d.mine], ['chat:d', 'oneOnOne', 'Ben Carter', 'b', false, 'p', 'Can you look?', undefined]);
  assert.strictEqual(N.listFacts(one(m('p', ME, at('11:30'))), ME, SINCE).mine, at('11:30'));
  assert.strictEqual(N.listFacts(one(m('p', 'b', '2026-11-09T09:00:00Z')), ME, SINCE).theirs, undefined, 'older than the look-back');
  const g = N.listFacts(grp(m('q', 'a', at('11:00')), { chatType: 'meeting', viewpoint: { lastMessageReadDateTime: at('10:00'), isHidden: true } }), ME, SINCE);
  assert.deepStrictEqual([g.kind, g.read, g.hidden, g.theirs], ['group', at('10:00'), true, undefined]);
});

test('listFacts: a group chat records two of its others\' photos, and a meeting chat its calendar', () => {
  const mem = (userId, displayName) => ({ userId, displayName });
  const g = N.listFacts(grp(m('q', 'a', at('11:00')), { members: [mem(ME, 'Sean Ahn'), mem('b', 'Ben Carter'), mem('a', 'Ana Lima'), mem('d', 'Dana White')] }), ME, SINCE);
  assert.deepStrictEqual([g.face, g.faces, g.meeting], [null, [{ id: 'a', name: 'Ana Lima' }, { id: 'b', name: 'Ben Carter' }], false]);
  const mt = N.listFacts(grp(m('q', 'a', at('11:00')), { chatType: 'meeting', members: [mem(ME, 'Sean Ahn'), mem('b', 'Ben Carter'), mem('a', 'Ana Lima')] }), ME, SINCE);
  assert.deepStrictEqual([mt.face, mt.faces, mt.meeting], [null, null, true]);
  const kept = N.merge(N.merge(null, g), { key: g.key });
  assert.deepStrictEqual([kept.faces, kept.meeting], [g.faces, false], 'a later fact without them keeps them');
  const row = N.pageRow(N.rowsOf([N.merge(null, Object.assign({}, g, { mention: fact('m', at('11:00')) }))], ON)[0]);
  assert.deepStrictEqual([row.faces, row.meeting], [g.faces, false]);
  const mrow = N.pageRow(N.rowsOf([N.merge(null, Object.assign({}, mt, { mention: fact('m', at('11:00')) }))], ON)[0]);
  assert.strictEqual(mrow.meeting, true);
});

test('needsRead: a changed group chat, read or not; a one-to-one only when its last message is not a person\'s', () => {
  assert.strictEqual(N.needsRead(grp(m('q', 'a', at('11:00'))), null, SINCE), true, 'first sight, within the look-back');
  assert.strictEqual(N.needsRead(grp(m('q', 'a', '2026-11-09T09:00:00Z')), null, SINCE), false, 'older than the look-back');
  assert.strictEqual(N.needsRead(grp(m('q', 'a', at('11:00'))), rec({ judged: at('11:00') }), SINCE), false);
  assert.strictEqual(N.needsRead(grp(m('q', 'a', at('11:30'))), rec({ judged: at('11:00') }), SINCE), true);
  assert.strictEqual(N.needsRead(grp(m('q', 'a', at('11:30')), { viewpoint: { isHidden: true } }), null, SINCE), false);
  assert.strictEqual(N.needsRead(one(m('p', 'b', at('11:00'))), null, SINCE), false, 'the preview says who spoke last');
  assert.strictEqual(N.needsRead(one(m('s', 'b', at('11:00'), 'x', { messageType: 'systemEventMessage' })), null, SINCE), true);
  assert.strictEqual(N.needsRead(one(m('s', 'b', at('11:00'), '', { isDeleted: true })), null, SINCE), true);
});

test("needsRead: a deleted last message keeps its id and time in the list, and is read while it keeps the record's fact", () => {
  const gone = (id) => m(id, 'a', at('11:00'), '', { isDeleted: true });
  const kept = (o) => rec(Object.assign({ judged: at('11:00') }, o));
  assert.strictEqual(N.needsRead(grp(gone('q')), kept({ mention: fact('q', at('11:00')) }), SINCE), true, 'its mention');
  assert.strictEqual(N.needsRead(grp(gone('q')), kept({ theirs: fact('q', at('11:00')) }), SINCE), true, 'its theirs');
  assert.strictEqual(N.needsRead(one(gone('p')), kept({ key: 'chat:d', kind: 'oneOnOne', theirs: fact('p', at('11:00')) }), SINCE), true, 'a one-to-one');
  // the read that saw it deleted: the record holds the older mention now
  const read = N.merge(kept({ mention: fact('q', at('11:00')), theirs: fact('q', at('11:00')) }), { key: 'chat:g', gone: ['q'], mention: fact('o', at('10:30')), theirs: fact('o', at('10:30')) });
  assert.strictEqual(N.needsRead(grp(gone('q')), read, SINCE), false, 'no longer held');
  assert.strictEqual(N.needsRead(grp(gone('q'), { viewpoint: { isHidden: true } }), kept({ mention: fact('q', at('11:00')) }), SINCE), false, 'hidden');
});

test('merge keeps the newer of each fact, so an older record cannot bring a row back', () => {
  const r = N.merge(rec({ theirs: fact('3', at('11:00')), cleared: at('11:00'), mine: at('10:00'), read: at('11:05') }),
    { key: 'chat:g', theirs: fact('2', at('10:30')), mine: at('09:00'), read: at('10:00') });
  assert.deepStrictEqual([r.theirs.id, r.cleared, r.mine, r.read, r.name], ['3', at('11:00'), at('10:00'), at('11:05'), 'Ops, Ana, Ben']);
  assert.strictEqual(N.reasonOf(r, OFF), null);
  assert.strictEqual(N.merge(rec({ name: 'Old' }), { key: 'chat:g', name: 'New' }).name, 'New');
});

test("merge keeps the keys it doesn't know, where they were: a later build's facts outlive this build's writes", () => {
  const stored = Object.assign({ key: 'chat:g', snoozed: at('13:00') }, rec({ theirs: fact('3', at('11:00')) }));
  const r = N.merge(stored, { key: 'chat:g', read: at('11:05') });
  assert.deepStrictEqual([r.snoozed, r.read, Object.keys(r)], [at('13:00'), at('11:05'), Object.keys(stored)]);
});

test('merge: a message seen deleted is never a fact again, whichever record names it', () => {
  const kept = N.merge(rec({ mention: fact('3', at('11:00')) }), { key: 'chat:g', mention: fact('1', at('10:00')), gone: ['3'] });
  assert.deepStrictEqual([kept.mention.id, kept.gone], ['1', ['3']]);
  assert.strictEqual(N.merge(kept, { key: 'chat:g', mention: fact('3', at('11:00')) }).mention.id, '1');
  const many = N.merge(rec({ gone: Array.from({ length: 50 }, (_, i) => 'x' + i) }), { key: 'chat:g', gone: ['y'] });
  assert.deepStrictEqual([many.gone.length, many.gone[0], many.gone.at(-1)], [50, 'x1', 'y']);
});

test('reasonOf: a one-to-one in while the other person spoke last, until he answers or clears it', () => {
  const d = (o) => rec(Object.assign({ key: 'chat:d', kind: 'oneOnOne', theirs: fact('m', at('11:00')) }, o));
  assert.strictEqual(N.reasonOf(d({ mine: at('10:00'), read: at('11:30') }), ON).reason, 'spokeLast', 'reading does not take it out');
  assert.strictEqual(N.reasonOf(d({ mine: at('11:30') }), ON), null);
  assert.strictEqual(N.reasonOf(d({ cleared: at('11:00') }), ON), null);
  assert.strictEqual(N.reasonOf(d({ cleared: at('11:00'), theirs: fact('n', at('12:00')) }), ON).message.id, 'n', 'a newer message brings it back');
  assert.strictEqual(N.reasonOf(d({ hidden: true }), ON), null);
});

test('reasonOf: a group mention whichever way the switch is set; new messages only with it off, until read', () => {
  assert.strictEqual(N.reasonOf(rec({ mention: fact('m', at('11:00')), read: at('11:30') }), ON).reason, 'mention');
  assert.strictEqual(N.reasonOf(rec({ mention: fact('m', at('11:00')), mine: at('11:10') }), ON), null);
  assert.strictEqual(N.reasonOf(rec({ theirs: fact('t', at('11:00')), read: at('10:00') }), OFF).reason, 'new');
  assert.strictEqual(N.reasonOf(rec({ theirs: fact('t', at('11:00')), read: at('11:00') }), OFF), null);
  assert.strictEqual(N.reasonOf(rec({ theirs: fact('t', at('11:00')), read: at('10:00') }), ON), null);
  const both = N.reasonOf(rec({ mention: fact('m', at('10:00')), theirs: fact('t', at('11:00')), read: at('11:30') }), OFF);
  assert.deepStrictEqual([both.reason, both.message.id], ['mention', 'm'], 'reading alone does not take a mention out');
});

test('reasonOf: a channel mention counts while channels are on, until he answers it', () => {
  const c = (o) => N.merge(null, Object.assign({ key: 'channel:T/C', kind: 'channel', id: 'C', teamId: 'T', mention: fact('p', at('11:00'), { postId: 'p' }) }, o));
  assert.strictEqual(N.reasonOf(c(), { mentionsOnly: true, channelsOn: false }), null);
  assert.strictEqual(N.reasonOf(c(), ON).reason, 'mention');
  assert.strictEqual(N.reasonOf(c({ mine: at('11:05') }), ON), null);
});

test('rowsOf, pageRow and badgeOf: newest first, one row per chat, three names then "and N more"', () => {
  const recs = ['a', 'b', 'c', 'd', 'e'].map((k, i) => rec({ key: 'chat:' + k, id: k, name: 'Chat ' + k, mention: fact('m' + k, at(`11:0${i}`)) }));
  recs.push(N.merge(null, { key: 'channel:T/C', kind: 'channel', id: 'C', teamId: 'T', name: '', mention: fact('p', at('10:00'), { postId: 'p' }) }));
  const rows = N.rowsOf(recs, { mentionsOnly: true, channelsOn: true, channelName: (t, c) => (t === 'T' && c === 'C' ? 'Product Team › Releases' : null) });
  assert.deepStrictEqual(rows.map((r) => r.name), ['Chat e', 'Chat d', 'Chat c', 'Chat b', 'Chat a', 'Product Team › Releases']);
  assert.deepStrictEqual(N.badgeOf(rows), { value: 6, tooltip: '6 chats need you: Chat e; Chat d; Chat c; and 3 more' });
  assert.deepStrictEqual(N.badgeOf(rows.slice(0, 1)), { value: 1, tooltip: '1 chat needs you: Chat e' });
  assert.deepStrictEqual(N.badgeOf([]), { value: 0, tooltip: '' });
  const p = N.pageRow(rows[0]);
  assert.deepStrictEqual([p.key, p.ref, p.mention, p.preview], ['chat:e', { kind: 'chat', id: 'e' }, true, 'Ana: x']);
  assert.deepStrictEqual(N.pageRow(rows[5]).ref, { kind: 'channel', teamId: 'T', id: 'C' });
  assert.deepStrictEqual(p.tooltip.split('\n').length, 2);
  assert.strictEqual(p.tooltip.split('\n')[0], 'Ana Lima: x');
  const d = N.rowsOf([rec({ key: 'chat:d', kind: 'oneOnOne', name: 'Ben Carter', face: 'b', theirs: fact('m', at('11:00'), { from: 'Ben Carter', text: 'Can you look?' }) })], ON);
  assert.deepStrictEqual([N.pageRow(d[0]).preview, N.pageRow(d[0]).mention, N.pageRow(d[0]).face], ['Can you look?', false, 'b']);
});

test('clearedAt covers the newest message the record knows of', () => {
  assert.strictEqual(N.clearedAt(rec({ theirs: fact('t', at('11:30')), mention: fact('m', at('11:00')) })), at('11:30'));
  assert.strictEqual(N.clearedAt(rec({})), null);
});

test('a record is hidden before it is cut', () => {
  const { hideText } = require('../src/secretHide');
  const K = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('');
  const hide = (t) => hideText(t, { exceptions: { ignore: [], allowed: [] } });
  const body = 'a'.repeat(70) + ' ' + K + ' and more';   // K straddles the 80-character cut
  const f = N.factOf(m('1', 'b', at('11:00'), body), undefined, hide);
  for (const piece of [K, 'AKIAIOS', 'IOSFODNN7', 'EXAMPLE']) assert.ok(!f.text.includes(piece) && !f.tip.includes(piece), piece);
  assert.ok(f.tip.includes('[secret ' + 'hidden: AWS access key]'));
  const l = N.listFacts(one(m('1', 'b', at('11:00'), body), { chatType: 'group', topic: 'Keys ' + K }), ME, SINCE, hide);
  assert.ok(!l.name.includes('AKIA') && l.name.includes('hidden'));
  const o = N.listFacts(one(m('1', 'b', at('11:00'), body)), ME, SINCE, hide);
  assert.ok(!JSON.stringify(o).includes('AKIA'));
  assert.ok(!JSON.stringify(N.messageFacts([m('1', 'b', at('11:00'), body, MENTION)], ME, SINCE, hide)).includes('AKIA'));
  assert.ok(N.factOf(m('1', 'b', at('11:00'), body)).tip.includes(K), 'no hide: as it was');
});

test('an old record is rebuilt from its hidden tip: a key its 80-character text cut in two is hidden', () => {
  const { hideText } = require('../src/secretHide');
  const K = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('');
  const hide = (t) => hideText(t, { exceptions: { ignore: [], allowed: [] } });
  const whole = 'b'.repeat(70) + ' ' + K + ' and more';
  const old = { key: 'chat:d', name: 'Keys ' + K, theirs: fact('1', at('11:00'), { text: whole.slice(0, 80), tip: whole }), mention: fact('2', at('11:00'), { text: 'plain  words', tip: undefined }) };
  assert.ok(old.theirs.text.endsWith('AKIAIOS'.slice(0, 7)) || old.theirs.text.includes('AKIA'), 'the old text holds the first part of the key');
  const r = N.hideRecord(old, hide);
  for (const piece of [K, 'AKIA', 'IOSFODNN7', 'EXAMPLE']) assert.ok(!r.theirs.text.includes(piece) && !r.theirs.tip.includes(piece) && !r.name.includes(piece), piece);
  assert.strictEqual(r.theirs.text, N.factOf(m('1', 'b', at('11:00'), whole), undefined, hide).text);
  assert.strictEqual(r.mention.text, 'plain  words', 'a fact with no tip keeps its hidden text');
});
