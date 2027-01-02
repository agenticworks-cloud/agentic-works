'use strict';
const test = require('node:test'); const assert = require('node:assert');
const N = require('../src/needsYou');
const { dayOf } = require('../src/counts');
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

test('messageFacts: a reply that quotes one of his messages is the mention, so it counts with mentions only on', () => {
  const reply = (quoted) => m('r', 'a', at('11:00'), '<attachment id="q"></attachment><p>Thanks. Is there an epic?</p>', {
    attachments: [{ id: 'q', contentType: 'messageReference', content: JSON.stringify({ messageId: 'q', messagePreview: 'the plan is in the doc',
      messageSender: { application: null, device: null, user: { id: quoted, displayName: NAMES[quoted] } } }) }] });
  const f = N.messageFacts([reply(ME), m('q', ME, at('10:30'), 'the plan is in the doc')], ME, SINCE);
  assert.strictEqual(f.mention && f.mention.id, 'r');
  assert.strictEqual(N.reasonOf(rec({ mention: f.mention, mine: f.mine }), ON).reason, 'mention');
  assert.strictEqual(N.messageFacts([reply('b'), m('q', 'b', at('10:30'))], ME, SINCE).mention, null, 'a quote of someone else\'s');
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
  // an ask of theirs still waits, and they have written since: he may have answered in between
  const asked = (o) => N.needsRead(one(m('p', 'b', at('11:00'))), rec(Object.assign({ kind: 'oneOnOne', asked: at('10:30') }, o)), SINCE);
  assert.deepStrictEqual([asked(), asked({ mine: at('10:40') }), asked({ cleared: at('10:30') }), asked({ asked: at('11:00') }), asked({ judged: at('11:00') }), asked({ judged: at('10:30') }), asked({ asked: null, judged: at('10:30') })], [true, false, false, false, false, true, false]);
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

test('later: by the instant, however it is written; none is the earliest of all, and a tie gives the second', () => {
  const half = '2026-11-17T11:00:00.500Z';   // as text, before 11:00:00Z
  assert.deepStrictEqual([N.later(half, at('11:00')), N.later(at('11:00'), half), N.later(at('10:59'), half)], [half, half, half]);
  assert.deepStrictEqual([N.later(undefined, half), N.later(half, null), N.later(undefined, undefined)], [half, half, null]);
  assert.strictEqual(N.later('2026-11-17T12:00:00+01:00', at('11:00')), at('11:00'));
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

test("clearedAt: the message a row was drawn for, and the plain ones after it that the chat's line showed", () => {
  const r = rec({ mention: fact('m', at('11:00')), theirs: fact('t', at('11:30')) });
  const to = (shown, record = r) => N.clearedAt(record, at('11:00'), shown);
  assert.strictEqual(to(at('11:30')), at('11:30'));
  assert.strictEqual(to(at('11:45')), at('11:30'), "an app's after them: no further than what the record knows");
  assert.strictEqual(to(at('11:29')), at('11:00'), 'one its line had not yet');
  assert.strictEqual(to(null), at('11:00'), 'no line to go by');
  assert.strictEqual(to(at('11:45'), rec({ mention: fact('m', at('11:00')), theirs: fact('t', at('10:30')) })), at('11:00'), 'an older one');
  assert.strictEqual(to(at('11:45'), rec({ kind: 'channel', mention: fact('m', at('11:00')) })), at('11:00'), 'a channel');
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
  // and what its row was for before (note 612)
  const before = N.hideRecord({ before: [{ theirs: old.theirs, asked: null }, { mention: old.theirs }] }, hide).before;
  assert.deepStrictEqual(before, [{ theirs: r.theirs, asked: null }, { mention: r.theirs }]);
});

const TL = (to, o) => Object.assign({ lines: ['L1', 'L2'], count: 2, unit: 'message', to, at: to }, o);

test('merge keeps a tldr: the later `to` wins from either side, a tie gives the incoming, none adds no key', () => {
  const stored = Object.assign({ snoozed: at('13:00') }, rec({ theirs: fact('3', at('11:00')) }));
  const gained = N.merge(stored, { key: 'chat:g', tldr: TL(at('11:00')) });
  assert.deepStrictEqual([gained.snoozed, gained.tldr.to], [at('13:00'), at('11:00')]);
  assert.strictEqual(N.merge(gained, { key: 'chat:g', tldr: TL(at('10:00'), { lines: ['old'] }) }).tldr.lines[0], 'L1');
  assert.strictEqual(N.merge(gained, { key: 'chat:g', tldr: TL(at('12:00'), { lines: ['new'] }) }).tldr.lines[0], 'new');
  assert.strictEqual(N.merge(gained, { key: 'chat:g', tldr: TL(at('11:00'), { lines: ['tie'] }) }).tldr.lines[0], 'tie');
  assert.strictEqual(N.merge(gained, { key: 'chat:g' }).tldr.to, at('11:00'));
  assert.ok(!('tldr' in N.merge(stored, { key: 'chat:g' })));
});

test("merge: a TL;DR of another shape, or whose `to` isn't an ISO time, loses to one of this build's shape from either side", () => {
  // one whose `to` Date.parse can't read won every later merge (nothing is later than NaN), and one Date.parse reads
  // loosely could outrank a newer one
  const stored = rec({ theirs: fact('3', at('11:00')) });
  const good = TL(at('10:00'), { lines: ['good'] });
  const other = TL(at('09:00'), { lines: 'not a list' });
  for (const bad of [TL('Dec 17 2026 11:00'), TL('not a time'), TL(undefined), TL(at('12:00'), { lines: 'not a list' }),
    TL(at('12:00'), { at: 'yesterday' }), TL(at('12:00'), { count: 0 }), { lines: ['odd'] }]) {
    const name = JSON.stringify(bad);
    assert.strictEqual(N.merge(Object.assign({}, stored, { tldr: bad }), { key: 'chat:g', tldr: good }).tldr, good, 'stored: ' + name);
    assert.strictEqual(N.merge(Object.assign({}, stored, { tldr: good }), { key: 'chat:g', tldr: bad }).tldr, good, 'incoming: ' + name);
    // neither of this build's shape: the incoming, as on a tie; one alone stays (a later build may have written it)
    assert.strictEqual(N.merge(Object.assign({}, stored, { tldr: bad }), { key: 'chat:g', tldr: other }).tldr, other, name);
    assert.strictEqual(N.merge(Object.assign({}, stored, { tldr: bad }), { key: 'chat:g' }).tldr, bad, name);
  }
});

test('newestOf: the later of theirs and the mention, a tie giving the mention; tldrOf holds while it covers it', () => {
  const men = fact('m', at('10:00')), th = fact('t', at('10:05'));
  const r = rec({ mention: men, theirs: th });
  assert.strictEqual(N.newestOf(r).id, 't');
  assert.strictEqual(N.newestOf(rec({ mention: fact('m', at('10:05')), theirs: th })).id, 'm');
  assert.strictEqual(N.newestOf(rec({})), null);
  assert.strictEqual(N.tldrOf(Object.assign({}, r, { tldr: TL(at('10:04')) })), null);
  assert.strictEqual(N.tldrOf(Object.assign({}, r, { tldr: TL(at('10:05')) })).lines[0], 'L1');
  assert.strictEqual(N.tldrOf(r), null);
  assert.strictEqual(N.tldrOf(Object.assign({}, rec({}), { tldr: TL(at('10:05')) })), null);
});

test("tldrOf: a stored TL;DR of another shape (a window of another build wrote it) is none, and its row shows today's tooltip", () => {
  const r = rec({ mention: fact('m', at('10:00'), { from: 'Ana Silva' }) });
  const good = TL(at('10:00'));
  assert.strictEqual(N.tldrOf(Object.assign({}, r, { tldr: good })), good);
  assert.strictEqual(N.tldrOf(Object.assign({}, r, { tldr: TL(at('10:00'), { count: 1, unit: 'email' }) })).count, 1);
  const today = 'Ana Silva: x\n' + new Date(at('10:00')).toLocaleString();
  const odd = [{ lines: 'L1' }, { lines: [] }, { lines: ['L1', 2] }, { lines: null }, { count: 0 }, { count: 1.5 }, { count: '2' },
    { count: null }, { unit: 'chat' }, { unit: null }, { at: Date.parse(at('10:00')) }, { at: null }, { to: Date.parse(at('10:00')) },
    // `to` and `at` ISO times, not only text: one Date.parse reads loosely, or not at all, is none
    { to: 'Dec 17 2026 11:00' }, { to: '2026-11-17' }, { to: 'not a time' }, { at: 'yesterday' }, { at: '2026-13-45T25:61:00Z' }];
  for (const o of odd) {
    const stored = Object.assign({}, r, { tldr: Object.assign({}, good, o) });
    assert.strictEqual(N.tldrOf(stored), null, JSON.stringify(o));
    const row = N.rowsOf([stored], Object.assign({ tldr: true }, ON))[0];
    assert.strictEqual(N.pageRow(row).tooltip, today, JSON.stringify(o));
  }
  for (const t of ['L1', 3, ['L1'], null]) assert.strictEqual(N.tldrOf(Object.assign({}, r, { tldr: t })), null, JSON.stringify(t));
});

test('rowsOf gives each row its newest fact and, only when asked, a fresh tldr; pageRow shows it on hover', () => {
  const r = rec({ mention: fact('m', at('10:00'), { from: 'Ana Silva' }), tldr: TL(at('10:00')) });
  const off = N.rowsOf([r], ON);
  assert.deepStrictEqual([off[0].tldr, off[0].newest.id], [null, 'm']);
  const on = N.rowsOf([r], Object.assign({ tldr: true }, ON));
  assert.strictEqual(on[0].tldr.lines.length, 2);
  assert.strictEqual(N.pageRow(on[0]).tooltip, 'L1\nL2\n\nAna Silva \u00b7 ' + new Date(at('10:00')).toLocaleString());
  assert.strictEqual(N.pageRow(off[0]).tooltip.split('\n')[0], 'Ana Silva: x');
});

test('tldrMessages: his newest among the people ends what a run reads; oldest first, hidden, never throws', () => {
  const list = [m('1', 'b', at('10:05'), '<p>Ben</p>'), m('2', ME, at('10:03')), m('3', 'a', at('10:01')),
    m('4', 'app', at('10:00')), m('5', 'a', at('09:59'), 'x', { deletedDateTime: at('10:30') })];
  const got = N.tldrMessages(list, ME, (t) => t);
  assert.deepStrictEqual(got, [{ from: 'Ben Carter', time: at('10:05'), text: 'Ben' }]);
  const none = N.tldrMessages([list[0], list[2], list[3]], ME, (t) => t);
  assert.deepStrictEqual(none.map((x) => x.from + x.time), ['Ana Lima' + at('10:01'), 'Ben Carter' + at('10:05')]);
  const key = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('');
  const hid = N.tldrMessages([m('6', 'a', at('10:06'), 'key ' + key)], ME, require('../src/secretHide').hideText);
  assert.strictEqual(hid[0].text, 'key [secret hidden: AWS access key]');
  const odd = N.tldrMessages([{ id: 'x', from: { user: { id: 'a' } }, createdDateTime: at('10:07') }], ME, (t) => t);
  assert.strictEqual(odd[0].text, '(no text)');
  assert.deepStrictEqual(N.tldrMessages([{ id: 'y' }, null], ME, (t) => t), []);
  const marked = N.tldrMessages([m('1', 'b', at('10:05')), m('2', 'a', at('10:01'))], ME, (t) => t, '1');
  assert.deepStrictEqual(marked.map((x) => [x.time, x.reason === true]), [[at('10:01'), false], [at('10:05'), true]]);
  assert.deepStrictEqual(N.tldrMessages(list, ME, (t) => t, 'm2').filter((x) => x.reason), []);
  assert.deepStrictEqual(N.tldrMessages([m('m2', 'a', at('10:01')), m('m3', 'a', at('10:02'))], ME, (t) => t, 'm2')
    .map((x) => !!x.reason), [true, false]);
});

// Note 610: a verdict on the records, and the rows that a sure no takes out of Needs you (`fold`). `held` is Needs me's,
// from the fold those rows were in until 2026-12-31: nothing writes it now, and one a record has still counts
const VD = (f, o) => Object.assign({ asks: false, kind: 'thanks', for: f, at: f }, o);
const KIM = (o) => rec(Object.assign({ key: 'chat:k', kind: 'oneOnOne', id: 'k', name: 'Kim Lee',
  theirs: fact('k1', at('11:00'), { from: 'Kim Lee', text: 'thanks!' }) }, o));
const MEN = (o) => rec(Object.assign({ key: 'chat:g', mention: fact('g1', at('11:00'), { text: '@Sean Ahn ok?' }) }, o));

test('merge keeps the verdict that judged the later message, then the later made, a tie giving the incoming', () => {
  const key = { key: 'chat:k' };
  const v1 = VD(at('11:00'), { at: at('11:01') }), v2 = VD(at('12:00'), { at: at('12:01') });
  const a = N.merge(KIM({ verdict: v1 }), key);
  assert.deepStrictEqual(a.verdict, v1);
  assert.strictEqual(N.merge(a, { key: 'chat:k', verdict: v2 }).verdict, v2);
  assert.strictEqual(N.merge(N.merge(a, { key: 'chat:k', verdict: v2 }), { key: 'chat:k', verdict: v1 }).verdict, v2);
  const later = VD(at('11:00'), { at: at('11:30'), kind: 'fyi' }), tie = VD(at('11:00'), { at: at('11:30'), kind: 'sales' });
  assert.strictEqual(N.merge(a, { key: 'chat:k', verdict: later }).verdict, later);
  assert.strictEqual(N.merge(N.merge(a, { key: 'chat:k', verdict: later }), { key: 'chat:k', verdict: v1 }).verdict, later);
  assert.strictEqual(N.merge(N.merge(a, { key: 'chat:k', verdict: later }), { key: 'chat:k', verdict: tie }).verdict, tie);
  const bad = VD('x', { at: at('13:00') });
  assert.strictEqual(N.merge(a, { key: 'chat:k', verdict: bad }).verdict, v1);
  assert.strictEqual(N.merge(Object.assign({}, a, { verdict: bad }), { key: 'chat:k', verdict: v1 }).verdict, v1);
  assert.ok(!('verdict' in N.merge(KIM(), key)));
});

test('merge keeps held, the later; a put of neither keeps both', () => {
  const a = N.merge(KIM({ verdict: VD(at('11:00')) }), { key: 'chat:k', held: at('11:00') });
  assert.strictEqual(a.held, at('11:00'));
  assert.strictEqual(N.merge(a, { key: 'chat:k', held: at('10:00') }).held, at('11:00'));
  assert.strictEqual(N.merge(a, { key: 'chat:k', held: at('12:00') }).held, at('12:00'));
  const kept = N.merge(a, { key: 'chat:k', mine: at('09:00') });
  assert.deepStrictEqual([kept.held, kept.verdict], [at('11:00'), a.verdict]);
  assert.ok(!('held' in N.merge(KIM(), { key: 'chat:k' })));
});

test("rowsOf with fold: a sure no on the row's message takes it out of Needs you", () => {
  const on = Object.assign({ fold: true }, ON);
  const row = (o, opts = on) => N.rowsOf([KIM(o)], opts)[0];
  const r = row({ verdict: VD(at('11:00')) });
  assert.deepStrictEqual([r.fold, r.at, r.rule], [true, at('11:00'), 'oneOnOne']);
  assert.strictEqual(row({ verdict: VD(at('11:00')) }, ON).fold, false);
  assert.strictEqual(row({}).fold, false);
  for (const o of [{ verdict: VD(at('11:00')), held: at('11:00') }, { verdict: VD(at('11:00'), { question: true }) },
    { verdict: VD(at('11:00'), { asks: null, kind: null }) }, { verdict: VD(at('10:00')) }, { verdict: VD(at('11:00')), fold: false }]) {
    assert.strictEqual(row(o, o.fold === false ? Object.assign({}, on, { fold: false }) : on).fold, false, JSON.stringify(o));
  }
});

test('a one-to-one goes at once only for a plain thanks or ok (2026-12-24), or by a rule of his own words (note 612); a mention for any kind', () => {
  const on = Object.assign({ fold: true }, ON);
  const today = dayOf(Date.parse(at('11:00')));
  const { VERDICT_KINDS } = require('../src/ahead');
  for (const kind of Object.keys(VERDICT_KINDS)) {
    const kim = KIM({ verdict: VD(at('11:00'), { kind }) }), men = MEN({ verdict: VD(at('11:00'), { kind }) });
    const room = MEN({ key: 'channel:T/C', kind: 'channel', teamId: 'T', id: 'C', verdict: VD(at('11:00'), { kind }) });
    const rows = N.rowsOf([kim, men, room], on), of = (rule) => rows.find((r) => r.rule === rule);
    const folds = kind === 'thanks' || kind === 'yourRule';
    assert.deepStrictEqual(['oneOnOne', 'groupMention', 'channelMention'].map((rule) => of(rule).fold), [folds, true, true], kind);
    // counted where it went, also once he has read it
    const counts = (r) => N.countsOf(null, N.rowsOf([r], on), new Map([[r.key, r]]), { on: true, today }).map((c) => c[0]);
    assert.deepStrictEqual(counts(kim), ['teams.oneOnOne.in', folds ? `teams.oneOnOne.down.${kind}` : 'teams.oneOnOne.up'], kind);
    assert.deepStrictEqual(counts(men), ['teams.groupMention.in', `teams.groupMention.down.${kind}`], kind);
    const left = (r) => { const done = Object.assign({}, r, { read: at('11:00'), done: at('11:00') });
      return N.countsOf(N.rowsOf([r], on), [], new Map([[r.key, done]]), { on: true, today }).map((c) => c[0]); };
    assert.deepStrictEqual([left(kim), left(men)], [[`teams.oneOnOne.read.${folds ? 'fold' : 'up'}`], ['teams.groupMention.read.fold']], kind);
    // reading it still ends it, whatever the kind
    assert.strictEqual(N.doneAt(Object.assign({}, kim, { read: at('11:00') }), { message: kim.theirs }), at('11:00'), kind);
  }
  // a thanks that came with more he hasn't read stays up; of a mention the mark says nothing
  assert.deepStrictEqual(N.rowsOf([KIM({ verdict: VD(at('11:00'), { more: true }) }), MEN({ verdict: VD(at('11:00'), { more: true }) })], on)
    .map((r) => [r.rule, r.fold]).sort(), [['groupMention', true], ['oneOnOne', false]]);
  assert.strictEqual(N.rowsOf([KIM({ verdict: VD(at('11:00'), { more: false }) })], on)[0].fold, true);
  const more = KIM({ verdict: VD(at('11:00'), { more: true }) });
  assert.deepStrictEqual(N.countsOf(null, N.rowsOf([more], on), new Map([[more.key, more]]), { on: true, today }).map((c) => c[0]), ['teams.oneOnOne.in', 'teams.oneOnOne.up']);
});

/** The marks a verdict on k2 (11:00) is kept with: `list` as the run read it, `kind` its no's, `record` the row's. */
const marks = (list, kind, { rule = 'oneOnOne', hide, again, ...record } = {}) =>
  N.marksOf(list, ME, { reasonId: 'k2', rule, at: at('11:00'), again, record: Object.assign({ kind: KIND_OF[rule] || 'group', read: null, verdict: null }, record) }, kind, hide);
const KIND_OF = { oneOnOne: 'oneOnOne', channelMention: 'channel' };
const say = (id, t, text, extra) => m(id, 'k', at(t), text, extra);

test("marksOf: a one-to-one's thanks has `more` with what else of theirs he has not read, or a link or a file in the message itself", () => {
  const more = (list, o) => marks(list, 'thanks', o).more === true;
  const link = say('k1', '10:50', 'https://example.com/repo'), ok = say('k2', '11:00', 'thanks!');
  assert.strictEqual(more([ok]), false, 'alone');
  assert.strictEqual(more([ok, link]), true, 'a link before it, not read');
  assert.strictEqual(more([ok, say('k1', '10:50', 'the build is green')]), true, 'words before it, not read');
  assert.strictEqual(more([ok, link], { read: at('10:50') }), false, 'read as far as the link');
  assert.strictEqual(more([ok, link], { read: at('10:49') }), true, 'read, but not that far');
  assert.strictEqual(more([ok, m('m1', ME, at('10:55'), 'got it'), link]), false, 'answered since');
  assert.strictEqual(more([ok, m('m1', ME, at('10:40'), 'send it?'), link]), true, 'his own message was before it');
  assert.strictEqual(more([ok, say('k1', '10:50', 'x', { deletedDateTime: at('10:51') })]), false, 'deleted');
  assert.strictEqual(more([say('k3', '11:05', 'one more thing'), ok]), true, 'one that came after it');
  // two thanks in a row: the first was judged a plain thanks already
  const said = (o) => Object.assign({ asks: false, kind: 'thanks', for: at('10:50'), at: at('10:51') }, o);
  const two = [ok, say('k1', '10:50', 'great')];
  assert.strictEqual(more(two, { verdict: said() }), false);
  for (const o of [{ more: true }, { question: true }, { kind: 'fyi' }, { asks: null, kind: null }]) assert.strictEqual(more(two, { verdict: said(o) }), true, JSON.stringify(o));
  assert.strictEqual(more([ok, say('k1', '10:55', 'great')], { verdict: said() }), true, 'that verdict was on one before');
  // the message itself: a link, a file, a picture; a quote of his own message is no file
  assert.strictEqual(more([say('k2', '11:00', 'thanks, <a href="https://example.com/r">here</a>')]), true);
  assert.strictEqual(more([say('k2', '11:00', 'thanks, see www.example.com')]), true);
  assert.strictEqual(more([say('k2', '11:00', 'thanks <img src="https://example.com/i.png">')]), true);
  assert.strictEqual(more([say('k2', '11:00', 'thanks', { attachments: [{ id: '1', contentType: 'reference', name: 'plan.docx' }] })]), true);
  assert.strictEqual(more([say('k2', '11:00', 'thanks', { attachments: [{ id: '1', contentType: 'messageReference' }, { id: '2', contentType: 'reference' }] })]), true);
  assert.strictEqual(more([say('k2', '11:00', 'thanks', { attachments: [{ id: '1', contentType: 'messageReference' }] })]), false);
  assert.strictEqual(more([{ id: 'k2', from: { user: { id: 'k' } }, createdDateTime: at('11:00') }]), false, 'no body never throws');
  assert.strictEqual(more([ok, link], { cleared: at('10:50') }), true, 'cleared as far as the link, not read');
  // no key without it, and only a thanks of a one-to-one is asked
  assert.deepStrictEqual(marks([ok], 'thanks'), { question: false });
  for (const [kind, rule] of [['fyi', 'oneOnOne'], [null, 'oneOnOne'], ['thanks', 'groupMention'], ['thanks', 'groupNew']]) {
    assert.deepStrictEqual(marks([ok, link], kind, { rule }), { question: false }, `${kind} ${rule}`);
  }
  assert.deepStrictEqual(marks([say('k2', '11:00', 'thanks, see www.example.com', MENTION)], 'thanks', { rule: 'groupMention' }), { question: false }, 'a link in it');
});

test("marksOf: a question keeps the row up: in a one-to-one, in any of theirs since his last; for an @mention, in that message", () => {
  const ok = say('k2', '11:00', 'thanks!', MENTION), ask = say('k2', '11:00', 'ok?', MENTION), before = say('k1', '10:50', 'can you look?', MENTION);
  const q = (list, o) => marks(list, 'fyi', o).question;
  assert.deepStrictEqual([q([ok]), q([ask]), q([ok, before]), q([say('k3', '11:05', 'well?'), ok])], [false, true, true, true]);
  assert.strictEqual(q([ok, m('m1', ME, at('10:55'), 'done'), before]), false, 'answered since');
  assert.strictEqual(q([ok, before], { cleared: at('10:50') }), true, 'cleared, not answered');
  assert.strictEqual(q([say('k2', '11:00', 'https://example.com/?q=1')]), false, 'in a link only');
  assert.strictEqual(q([ask], { hide: () => 'HIDDEN' }), false, 'read hidden');
  for (const rule of ['groupMention', 'channelMention']) assert.deepStrictEqual([q([ok, before], { rule }), q([ask], { rule })], [false, true], rule);
  assert.strictEqual(q([ask, before], { rule: 'groupNew' }), false, "a group chat's new message, there until read");
});

test("marksOf: a one-to-one's message that has the row again is `read` when he has read that far: nothing in it is left for him", () => {
  const its = (kind, o) => marks([say('k2', '11:00', 'the build is green')], kind, { again: true, read: at('11:00'), ...o });
  assert.deepStrictEqual([its('fyi'), its('nothing')], Array(2).fill({ question: false, read: true }));
  for (const [told, kind, o] of [['it never lost the row', 'fyi', { again: false }], ['read only before it', 'fyi', { read: at('10:59') }], ['never read', 'fyi', { read: null }],
    ['an ask, or unsure', null, {}], ['a mention', 'fyi', { rule: 'groupMention' }]]) assert.deepStrictEqual(its(kind, o), { question: false }, told);
});

test('letsGo: a sure no lets a mention go, of any kind; in a one-to-one a plain thanks, or one that has the row again and is read; and any by his own rule', () => {
  const of = (o) => ['oneOnOne', 'groupMention', 'channelMention', 'groupNew'].map((rule) => N.letsGo(rule, VD(at('11:00'), o)));
  assert.deepStrictEqual(of(), [true, true, true, false], "a thanks; a group chat's newest message, mention or not, stands for none before it");
  assert.deepStrictEqual([of({ more: true }), of({ kind: 'fyi' }), of({ kind: 'fyi', read: true })], [[false, true, true, false], [false, true, true, false], [true, true, true, false]]);
  assert.deepStrictEqual(of({ kind: 'yourRule' }), [true, true, true, true]);
  for (const o of [{ question: true }, { kind: 'yourRule', question: true }, { asks: true, kind: null }, { asks: null, kind: null }, { kind: 'another' }]) {
    assert.deepStrictEqual(of(o), [false, false, false, false], JSON.stringify(o));
  }
  assert.strictEqual(N.letsGo('groupMention', null), false, 'not judged');
});

// ---- A message that is let go (notes 610 and 612) is as if it hadn't come
const LUNCH = say('k2', '11:00', 'Lunch at 12:30? <a href="https://example.com/menu">menu</a>', MENTION);
const CALLS = ['oneOnOne', 'groupMention', 'channelMention'];
const byRule = (list, o) => marks([LUNCH].concat(list), 'yourRule', o);
const YES = (f, o) => VD(f, Object.assign({ asks: true, kind: null }, o)), OWN = (f, o) => VD(f, Object.assign({ kind: 'yourRule' }, o));
const FYI = (f, o) => VD(f, Object.assign({ kind: 'fyi' }, o));   // which lets a mention go, and no one-to-one's message
/** What a chat's record has of the messages of these times, which were let go. */
const RULED = (...times) => times.map((time) => ({ time }));

test("marksOf: a no by his own rule lets its message go, whatever it or the others ask: what waits before it is a row's own again", () => {
  const others = [say('k1', '10:50', 'Can you review the budget?', MENTION), say('k3', '11:05', 'And the docs?', MENTION)];
  for (const rule of CALLS.concat('groupNew')) {
    for (const o of [{}, { asked: at('11:00') }, { asked: at('10:50') }, { verdict: YES(at('10:50')) }]) {
      assert.deepStrictEqual(byRule(others, { rule, ...o }), { question: false }, `${rule}: ${JSON.stringify(o)}`);
    }
  }
});

test('marksOf: an ask known by its time alone, as an older build leaves it, keeps up what would be let go, until he has answered or cleared it', () => {
  // by his own rule, or as the model is sure of it
  for (const [rule, its, no] of CALLS.flatMap((x) => [[x, LUNCH, 'yourRule'], [x, say('k2', '11:00', 'thanks!', MENTION), x === 'oneOnOne' ? 'thanks' : 'fyi']])) {
    const byRule = (list, o) => marks([its].concat(list), no, o);
    for (const o of [{ asked: at('10:50') }, { verdict: YES(at('10:50')) }]) {
      const q = (list, x) => byRule(list, { rule, ...o, ...x }).question, told = `${rule}, ${no}: ${JSON.stringify(o)}`;
      assert.strictEqual(q([]), true, told);
      assert.strictEqual(q([say('k1', '10:50', 'the numbers, please', MENTION)]), false, `${told}, and the run read it`);
      if (rule === 'oneOnOne') assert.strictEqual(q([say('k1', '10:50', 'the numbers, please')]), false, `${told}, and the run read it, with no @mention`);
      assert.strictEqual(q([say('k1', '10:50', '', { deletedDateTime: at('10:55') })]), false, `${told}, deleted, as the run read it`);
      // what the record keeps of before has each ask there was, waiting or over; a later one isn't there, where a window
      // of an older build put the invite in its place
      const kept = (hm) => ({ kind: { oneOnOne: 'oneOnOne', channelMention: 'channel' }[rule] || 'group', before: [{ [rule === 'oneOnOne' ? 'theirs' : 'mention']: fact('k0', at(hm)) }] });
      assert.deepStrictEqual([q([], kept('10:50')), q([], kept('10:55')), q([], kept('10:49')), q([], { before: [] })], [false, false, true, true], `${told}, and what was before`);
      for (const k of ['mine', 'cleared', 'done']) assert.deepStrictEqual([q([], { [k]: at('10:50') }), q([], { [k]: at('10:49') })], [false, true], `${told}, ${k}`);
      assert.strictEqual(q([m('m1', ME, at('10:55'), 'done')]), false, `${told}, answered as the run read it`);
      assert.deepStrictEqual([q([], { ruled: RULED(at('10:50')) }), q([], { ruled: RULED(at('10:50')), held: at('10:50') })], [false, true], `${told}, let go, and his Needs me`);
    }
    assert.strictEqual(byRule([], { rule, asked: at('11:00') }).question, false, `${rule}: its own`);
    assert.strictEqual(byRule([], { rule, asked: at('11:05') }).question, false, `${rule}: a later one's, deleted since`);
  }
  // nor an FYI or a thanks that can't be let go: it is up as it is, and an unsure one or an ask asks for itself
  for (const [rule, kind] of [['oneOnOne', 'fyi'], ['oneOnOne', null], ['groupMention', null], ['groupNew', 'fyi']]) {
    assert.deepStrictEqual(marks([say('k2', '11:00', 'ok', MENTION)], kind, { rule, asked: at('10:50') }), { question: false }, `${rule} ${kind}`);
  }
});

test("marksOf: what his own rule let go is no question, and nothing more to read, for the verdicts after it", () => {
  const invite = say('k1', '10:50', 'Lunch at 12:30?', MENTION), ok = say('k2', '11:00', 'thanks!', MENTION), ruled = RULED(at('10:50')), verdict = OWN(at('10:50'));
  for (const rule of CALLS) {
    assert.deepStrictEqual(marks([ok, invite], 'thanks', { rule, ruled, verdict }), { question: false }, rule);
    assert.deepStrictEqual(marks([say('k2', '11:00', 'ok?', MENTION), invite], null, { rule, ruled, verdict }), { question: true }, `${rule}: its own question`);
  }
  // with his Needs me for it since, it counts
  assert.deepStrictEqual(marks([ok, invite], 'thanks', { ruled, verdict, held: at('10:50') }), { question: true, more: true });
  // the verdict before this one is the newest on a message his rule hadn't let go
  const great = say('k0', '10:40', 'great'), before = (o) => [{ theirs: fact('k0', at('10:40')), verdict: VD(at('10:40'), o) }];
  const more = (o) => marks([ok, invite, great], 'thanks', { ruled, verdict, ...o }).more === true;
  assert.deepStrictEqual([more({ before: before() }), more({ before: before({ more: true }) }), more()], [false, true, true]);
});

test("beneath: what came between two polls with a message his own rule let go, so that no record has it; and in a chat, his newest", () => {
  const ask = say('k1', '10:50', 'Can you review the budget?', MENTION), told = say('k0', '10:40', 'The sheet is up', MENTION);
  for (const rule of CALLS.concat('groupNew')) {
    const kind = { oneOnOne: 'oneOnOne', channelMention: 'channel' }[rule] || 'group', k = rule === 'oneOnOne' ? 'theirs' : 'mention';
    const found = (list, o, hide) => N.beneath([LUNCH].concat(list), ME, { reasonId: 'k2', rule, at: at('11:00'), record: Object.assign({ kind, mention: { postId: 'root' } }, o) }, SINCE, hide);
    const ids = (list, o) => found(list, o).under.map((e) => [e[k].id, e.asked]);
    if (rule === 'groupNew') { assert.deepStrictEqual(ids([ask, told]), [], "a group's new message, with no mention"); continue; }
    assert.deepStrictEqual(ids([ask, told]), [['k1', at('10:50')], ['k0', null]], rule);
    assert.deepStrictEqual(ids([ask, m('m1', ME, at('10:45'), 'ok'), told]), [['k1', at('10:50')]], `${rule}: answered`);
    for (const o of [{ cleared: at('10:40') }, { done: at('10:40') }, { before: [{ [k]: fact('k0', at('10:40')) }] }]) {
      assert.deepStrictEqual(ids([ask, told], o), [['k1', at('10:50')]], `${rule}: ${JSON.stringify(o)}`);
    }
    assert.deepStrictEqual(ids([ask, told], { ruled: RULED(at('10:50')) }), [['k0', null]], `${rule}: let go before`);
    assert.strictEqual(ids([ask, told], { ruled: RULED(at('10:50')), held: at('10:50') }).length, 2, `${rule}: and his Needs me`);
    assert.deepStrictEqual(ids([say('k3', '11:05', 'And the docs?', MENTION)]), [], `${rule}: one after it is the next poll's`);
    assert.deepStrictEqual(ids([m('k9', 'k', '2026-11-01T09:00:00Z', 'x', MENTION)]), [], `${rule}: before the look-back`);
    assert.strictEqual(ids([say('k1', '10:50', 'And the docs?')]).length, rule === 'oneOnOne' ? 1 : 0, `${rule}: no @mention`);
    // each as the record keeps one from before, hidden; a channel's in its thread, where he answers each by itself
    const e = found([ask], {}, (t) => t.replace('budget', 'HIDDEN'));
    assert.deepStrictEqual([e.under[0][k].text, e.under[0][k].postId], ['Can you review the HIDDEN?', kind === 'channel' ? 'root' : undefined], rule);
    assert.deepStrictEqual(Object.keys(e.under[0]), kind === 'channel' ? ['mention', 'verdict', 'asked', 'missed', 'mine', 'wrote', 'read', 'tldr'] : [k, 'verdict', 'asked', 'missed'], rule);
    assert.deepStrictEqual([e.mine, found([m('m1', ME, at('10:45'), 'ok')], {}).mine], [undefined, kind === 'channel' ? undefined : at('10:45')], rule);
  }
});

test('lastOfHis: his newest message among the people, hidden; null with none, or no text', () => {
  const list = [m('4', 'k', at('11:00'), 'here it is'), m('3', ME, at('10:50'), '<p>can you send the <b>repo</b>?</p>'), m('2', ME, at('10:40'), 'hi'), m('1', 'k', at('10:30'), 'hello')];
  assert.deepStrictEqual(N.lastOfHis(list, ME, (t) => t), { time: at('10:50'), text: 'can you send the repo?' });
  assert.deepStrictEqual(N.lastOfHis([...list].reverse(), ME, (t) => t), { time: at('10:50'), text: 'can you send the repo?' }, 'in any order');
  assert.strictEqual(N.lastOfHis(list, ME, () => 'HIDDEN').text, 'HIDDEN');
  assert.strictEqual(N.lastOfHis([list[0], list[3], null], ME, (t) => t), null);
  assert.strictEqual(N.lastOfHis([m('3', ME, at('10:50'), '<p> </p>')], ME, (t) => t), null, 'no text');
  assert.strictEqual(N.lastOfHis([m('3', ME, at('10:50'), 'x', { deletedDateTime: at('10:51') })], ME, (t) => t), null, 'deleted');
});

test('rowsOf: the talk after a mention leaves the mention\'s verdict and its TL;DR on the row', () => {
  const r = MEN({ theirs: fact('g2', at('11:30'), { text: 'lunch?' }), verdict: VD(at('11:00')), tldr: TL(at('11:00')) });
  const x = N.rowsOf([r], Object.assign({ fold: true, tldr: true }, ON))[0];
  assert.deepStrictEqual([x.fold, x.rule, x.reason, x.at, x.newest.id], [true, 'groupMention', 'mention', at('11:00'), 'g2']);
  assert.strictEqual(x.tldr.lines[0], 'L1');
  assert.strictEqual(N.tldrOf(r), null, 'by default it must reach the newest');
  assert.strictEqual(N.tldrOf(r, r.mention).lines[0], 'L1');
});

test('asksQuestion: a ? or ？ outside a link', () => {
  assert.strictEqual(N.asksQuestion('Can you check?'), true);
  assert.strictEqual(N.asksQuestion('see https://example.com/a?b=1'), false);
  assert.strictEqual(N.asksQuestion('www.example.com/?q'), false);
  assert.strictEqual(N.asksQuestion('see https://example.com/a?b=1 ok?'), true);
  assert.strictEqual(N.asksQuestion('今日？'), true);
  assert.strictEqual(N.asksQuestion('thanks'), false);
});

test('ruleOf: one-to-one, group mention, channel mention, group new', () => {
  assert.strictEqual(N.ruleOf(KIM(), { reason: 'spokeLast' }), 'oneOnOne');
  assert.strictEqual(N.ruleOf(MEN(), { reason: 'mention' }), 'groupMention');
  assert.strictEqual(N.ruleOf(MEN({ kind: 'channel' }), { reason: 'mention' }), 'channelMention');
  assert.strictEqual(N.ruleOf(MEN(), { reason: 'new' }), 'groupNew');
});

test('countsOf: in, up or down for a verdict, and how a row left; no name or text is in a key', () => {
  const on = Object.assign({ fold: true }, ON);
  const today = dayOf(Date.parse(at('11:00')));   // the day the verdicts below were made
  const kim = KIM({ verdict: VD(at('11:00')) });
  const yes = MEN({ verdict: VD(at('11:00'), { asks: true, kind: null }) });
  const rows = N.rowsOf([kim, yes], on);
  const byKey = new Map([kim, yes].map((r) => [r.key, r]));
  assert.deepStrictEqual(N.countsOf(null, rows, byKey, { on: true, today }), [
    ['teams.oneOnOne.in', `chat:k|${at('11:00')}`], ['teams.oneOnOne.down.thanks', `chat:k|${at('11:00')}`],
    ['teams.groupMention.in', `chat:g|${at('11:00')}`], ['teams.groupMention.up', `chat:g|${at('11:00')}`]]);
  assert.deepStrictEqual(N.countsOf(null, rows, byKey, { on: false, today }).map((c) => c[0]).sort(),
    ['teams.groupMention.in', 'teams.oneOnOne.in']);
  assert.deepStrictEqual(N.countsOf(null, [], byKey, { on: true, today }), []);
  assert.deepStrictEqual(N.countsOf(null, rows, new Map(), { on: true, today }).map((c) => c[0]),
    ['teams.oneOnOne.in', 'teams.groupMention.in'], 'a row whose record is gone');
  const q = KIM({ verdict: VD(at('11:00'), { question: true }) });
  assert.deepStrictEqual(N.countsOf(null, N.rowsOf([q], on), new Map([[q.key, q]]), { on: true, today }).map((c) => c[0]),
    ['teams.oneOnOne.in', 'teams.oneOnOne.up']);
  const old = KIM({ verdict: VD(at('10:00')) });
  assert.deepStrictEqual(N.countsOf(null, N.rowsOf([old], on), new Map([[old.key, old]]), { on: true, today }).map((c) => c[0]),
    ['teams.oneOnOne.in']);

  // leaving: the rows before, the records now
  const before = N.rowsOf([kim, yes, KIM({ key: 'chat:m', id: 'm' }), MEN({ key: 'chat:n', id: 'n' })], on);
  const cleared = Object.assign({}, kim, { cleared: at('11:00') });
  const answered = Object.assign({}, yes, { mine: at('11:05') });
  const moved = N.merge(KIM({ key: 'chat:m', id: 'm' }), { key: 'chat:m', theirs: fact('k2', at('12:00')) });
  const nows = new Map([[cleared.key, cleared], [answered.key, answered], [moved.key, moved]]);
  const after = N.rowsOf([moved], on);
  const got = N.countsOf(before, after, nows, { on: true, today });
  assert.deepStrictEqual(got.filter((c) => /cleared|answered/.test(c[0])), [
    ['teams.oneOnOne.cleared.fold', `chat:k|${at('11:00')}`], ['teams.groupMention.answered.up', `chat:g|${at('11:00')}`]]);
  assert.ok(!got.some((c) => /chat:m\|2026-11-17T11:00:00Z/.test(c[1]) && /cleared|answered/.test(c[0])), 'the one whose at moved on');
  assert.ok(!got.some((c) => /chat:n/.test(c[1]) && /cleared|answered/.test(c[0])), 'a record gone');
  const keys = JSON.stringify(N.countsOf(before, after, nows, { on: true, today }));
  for (const word of ['Kim', 'Sean', 'thanks!', 'ok?', 'Lee']) assert.ok(!keys.includes(word), word);
});

test('countsOf: up and down once for each verdict, on the day it was made; in on each day a row is drawn (Ruling 14)', () => {
  const on = Object.assign({ fold: true }, ON);
  const made = dayOf(Date.parse(at('11:00'))), after = dayOf(Date.parse(at('11:00')) + 86400000);
  const kim = KIM({ verdict: VD(at('11:00')) });
  const yes = MEN({ verdict: VD(at('11:00'), { asks: true, kind: null }) });
  const rows = N.rowsOf([kim, yes], on);
  const names = (today, list = rows, byKey = new Map([kim, yes].map((r) => [r.key, r]))) =>
    N.countsOf(null, list, byKey, { on: true, today }).map((c) => c[0]);
  assert.deepStrictEqual(names(made), ['teams.oneOnOne.in', 'teams.oneOnOne.down.thanks', 'teams.groupMention.in', 'teams.groupMention.up']);
  assert.deepStrictEqual(names(after), ['teams.oneOnOne.in', 'teams.groupMention.in'], 'drawn the day after: in again, not its verdict');
  // Needs me given for her message: the row is up, and its verdict was counted down on the day it was made
  const held = KIM({ verdict: VD(at('11:00')), held: at('11:00') });
  const up = N.rowsOf([held], on);
  assert.strictEqual(up[0].fold, false);
  assert.deepStrictEqual(names(after, up, new Map([[held.key, held]])), ['teams.oneOnOne.in'], 'held, the day after: no down');
});

test('nameCalls: his first name as a word in others\' messages after his last, today, with no @mention of him', () => {
  const DAY = Date.parse('2026-11-17T00:00:00Z');
  const ids = (list, name = 'Sean') => N.nameCalls(list, ME, name, DAY);
  assert.deepStrictEqual(ids([m('3', 'b', at('11:30'), '<p>thanks sean</p>'), m('2', 'a', at('11:00'), 'Sean, can you look?')]), ['3', '2']);
  assert.deepStrictEqual(ids([m('1', 'b', at('11:00'), 'SEAN: ok'), m('2', 'b', at('11:10'), 'a (sean)'), m('3', 'b', at('11:20'), 'Sean2 and Seanna and Seán and Jsean')]), ['1', '2']);
  assert.deepStrictEqual(ids([m('1', 'b', at('11:00'), 'Seán, hi')], 'Seán'), ['1']);
  assert.deepStrictEqual(ids([m('1', 'b', at('11:00'), 'Sean, ping', MENTION), m('2', 'b', at('11:10'), 'Sean ping')]), ['2'], 'an @mention is the rule already');
  assert.deepStrictEqual(ids([m('2', 'b', at('11:10'), 'Sean?'), m('1', ME, at('11:20'), 'on it'), m('0', 'b', at('11:00'), 'Sean?')]), [], 'before his own');
  assert.deepStrictEqual(ids([m('2', 'b', at('11:30'), 'Sean?'), m('1', ME, at('11:20'), 'Sean here'), m('0', 'b', at('11:00'), 'Sean?')]), ['2']);
  assert.deepStrictEqual(ids([m('1', 'b', '2026-11-16T11:00:00Z', 'Sean?')]), [], "yesterday's");
  assert.deepStrictEqual(ids([m('1', 'app', at('11:00'), 'Sean?'), m('2', 'b', at('11:00'), 'Sean?', { deletedDateTime: at('11:01') }), m('3', 'b', at('11:00'), 'Sean?', { messageType: 'systemEventMessage' })]), []);
  assert.deepStrictEqual(ids([m('1', 'b', at('11:00'), 'Sean?')], ''), [], 'no first name, none');
  assert.deepStrictEqual(ids([m('1', 'b', at('11:00'), 'S.e+an and (Sean)')], 'S.e+an'), ['1'], 'taken literally');
  assert.deepStrictEqual(ids([m('1', 'b', at('11:00'), 'Seaan')], 'S.a+n'), [], 'not a pattern');
  assert.deepStrictEqual(ids([{ id: 'x', from: { user: { id: 'b' } } }, m('1', 'b', at('11:00'), 'Sean')]), ['1'], 'a message with no body or time never throws');
});

test('countsOf: a Codex verdict counts down and up under teams.<rule>.codex; a record with no by, or claude, counts as today', () => {
  const on = Object.assign({ fold: true }, ON);
  const today = dayOf(Date.parse(at('11:00')));
  const names = (by) => {
    const kim = KIM({ verdict: VD(at('11:00'), by ? { by } : null) });
    const yes = MEN({ verdict: VD(at('11:00'), Object.assign({ asks: true, kind: null }, by ? { by } : null)) });
    return N.countsOf(null, N.rowsOf([kim, yes], on), new Map([kim, yes].map((r) => [r.key, r])), { on: true, today }).map((c) => c[0]);
  };
  assert.deepStrictEqual(names('codex'), ['teams.oneOnOne.in', 'teams.oneOnOne.codex.down.thanks',
    'teams.groupMention.in', 'teams.groupMention.codex.up']);
  const plain = ['teams.oneOnOne.in', 'teams.oneOnOne.down.thanks', 'teams.groupMention.in', 'teams.groupMention.up'];
  assert.deepStrictEqual(names(undefined), plain);
  assert.deepStrictEqual(names('claude'), plain);
});

// ---- One alert (note 620, "One alert"): the row here and the alert on the conversation's own line end together
const CHANNEL = (o) => N.merge(null, Object.assign({ key: 'channel:T/C', kind: 'channel', id: 'C', teamId: 'T', name: 'Product Team › Releases',
  mention: fact('p', at('11:00'), { postId: 'p' }) }, o));
const UNSURE = (f, o) => VD(f, Object.assign({ asks: null, kind: null }, o));

test("doneAt: a message he has read is over when its verdict is that it asks nothing, or can't tell", () => {
  for (const make of [KIM, MEN, CHANNEL]) {
    // a record as it is, its message not let go (`ruled`), as a build before 2026-12-31 left one; and one that is
    const over = (r) => N.doneAt(r, N.reasonOf(r, ON)), done = (o) => over(Object.assign(make(), o)), gone = (o) => over(make(o));
    const kind = make().kind;
    const read = at('11:00');
    assert.strictEqual(done({ read, verdict: VD(read) }), read, `${kind}: a sure no`);
    assert.strictEqual(done({ read, verdict: UNSURE(read) }), read, `${kind}: unsure`);
    assert.strictEqual(done({ read: at('11:30'), verdict: UNSURE(read) }), read, `${kind}: read later on`);
    // an ask, or his Needs me, for an earlier message waits as long as he has neither answered nor cleared since
    for (const k of ['asked', 'held']) {
      const earlier = { read, verdict: VD(read), [k]: at('10:00') };
      assert.strictEqual(done(earlier), null, `${kind}: ${k} for an earlier message`);
      for (const since of ['mine', 'cleared']) {
        assert.strictEqual(done(Object.assign({ [since]: at('09:59') }, earlier)), null, `${kind}: ${k} for an earlier message, ${since} before it`);
        assert.strictEqual(done(Object.assign({ [since]: at('10:00') }, earlier)), read, `${kind}: ${k} for an earlier message, ${since} since`);
      }
    }
    for (const [why, o] of [
      ['not read', { verdict: VD(read) }],
      ['read only before it', { read: at('10:59'), verdict: VD(read) }],
      ['it asks him something', { read, verdict: VD(read, { asks: true, kind: null }) }],
      ['a question, whatever the verdict', { read, verdict: VD(read, { question: true }) }],
      ['a question, and unsure', { read, verdict: UNSURE(read, { question: true }) }],
      ['not judged yet', { read }],
      ['judged for an older message', { read, verdict: VD(at('10:00')) }],
      ['a verdict of another shape', { read, verdict: VD(read, { kind: 'other' }) }],
      ['Needs me', { read, verdict: VD(read), held: read }],
      ['by his own rule, and an ask known by its time alone', { read, asked: at('10:00'), verdict: OWN(read, { question: true }) }],
    ]) assert.strictEqual(done(o), null, `${kind}: ${why}`);
    // a question his own rule let go (note 612) waits no more, but a message he said Needs me for does
    assert.strictEqual(gone({ read, asked: read, verdict: OWN(read) }), read, `${kind}: by his own rule`);
    assert.strictEqual(gone({ read, asked: read, held: at('10:00'), verdict: OWN(read) }), null, `${kind}: by his own rule, after a Needs me`);
  }
  assert.strictEqual(N.doneAt(KIM({ read: at('11:00'), verdict: VD(at('11:00')) }), null), null, 'no row');
  const { asked: _, ...older } = KIM({ read: at('11:00'), verdict: VD(at('11:00'), { asks: true, kind: null }) });
  assert.strictEqual(N.doneAt(older, N.reasonOf(older, ON)), null, 'as a build without `asked` wrote it: its verdict asks');
});

test('rowsOf with fold: what asks nothing and was not let go takes the row out only while nothing from before it waits for his answer, read or not', () => {
  const on = Object.assign({ fold: true }, ON), its = at('11:00'), ask = at('10:00');
  const out = (r) => N.rowsOf([r], on)[0].fold;
  for (const make of [KIM, MEN, CHANNEL]) {
    // (not in `ruled`, as a build before 2026-12-31 left it)
    const { kind } = make(), no = (o) => out(Object.assign(make(), { verdict: VD(its) }, o));
    assert.strictEqual(no(), true, `${kind}: nothing before it`);
    // an earlier message that asks him something, or that he said Needs me for
    for (const k of ['asked', 'held']) {
      assert.deepStrictEqual([no({ [k]: ask }), no({ [k]: ask, read: its })], [false, false], `${kind}: ${k}`);
      for (const since of ['mine', 'cleared']) {
        assert.deepStrictEqual(['09:59', '10:00'].map((hm) => no({ [k]: ask, [since]: at(hm) })), [false, true], `${kind}: ${k}, ${since} before it and since`);
      }
    }
    // one that was let go asks nothing; and it is out itself, whatever waits (what it was for before has the row)
    const invite = make({ asked: its, verdict: OWN(its) });
    assert.strictEqual(out([NEXT(make, 'n', '11:10'), { verdict: VD(at('11:10')) }].reduce(N.merge, invite)), true, `${kind}: let go`);
    for (const verdict of [OWN(its), VD(its)]) assert.deepStrictEqual([{}, { held: its }].map((o) => out(make({ asked: ask, verdict, ...o }))), [true, false], `${kind}: ${verdict.kind}`);
    // and the row isn't counted as taken out
    const r = Object.assign(make(), { asked: ask, verdict: VD(its) }), names = (x) => N.countsOf(null, N.rowsOf([x], on), new Map([[x.key, x]]), { on: true, today: dayOf(Date.parse(its)) }).map(([name]) => name.split('.')[2]);
    assert.deepStrictEqual([names(r), names(Object.assign({}, r, { cleared: ask }))], [['in', 'up'], ['in', 'down']], kind);
  }
});

test('merge keeps done, the later; a put of neither adds no key', () => {
  const a = N.merge(KIM(), { key: 'chat:k', done: at('11:00') });
  assert.strictEqual(a.done, at('11:00'));
  assert.strictEqual(N.merge(a, { key: 'chat:k', done: at('10:00') }).done, at('11:00'));
  assert.strictEqual(N.merge(a, { key: 'chat:k', done: at('12:00') }).done, at('12:00'));
  assert.strictEqual(N.merge(a, { key: 'chat:k', mine: at('09:00') }).done, at('11:00'));
  assert.ok(!('done' in N.merge(KIM(), { key: 'chat:k' })));
});

test('merge keeps the latest message that asked him something, also when a verdict on a later one takes its place', () => {
  const ask = (f, o) => VD(f, Object.assign({ asks: true, kind: null }, o));
  const put = (r, verdict) => N.merge(r, { key: 'chat:k', verdict });
  const asked = put(KIM(), ask(at('10:00')));
  assert.strictEqual(asked.asked, at('10:00'));
  assert.deepStrictEqual([put(asked, FYI(at('11:00'))).asked, put(asked, FYI(at('11:00'), { question: true })).asked, put(asked, ask(at('11:00'))).asked],
    [at('10:00'), at('11:00'), at('11:00')], 'then one that asks nothing; one with a question; one that asks');
  assert.strictEqual(put(put(KIM(), FYI(at('11:00'))), ask(at('10:00'))).asked, at('10:00'), 'judged after the later one');
  // a verdict that a build without `asked` kept, replaced here
  const { asked: _, ...older } = asked;
  for (const o of [{}, { ruled: RULED(at('09:00')) }]) assert.strictEqual(put({ ...older, ...o }, FYI(at('11:00'))).asked, at('10:00'), `with ${JSON.stringify(o)}`);
  assert.ok(!('asked' in put(KIM(), FYI(at('11:00')))) && !('asked' in put(KIM(), ask(at('11:00'), { kind: 'thanks' }))), 'nothing asked, or no verdict this build reads: no key');
  assert.strictEqual(N.merge(put(asked, FYI(at('11:00'))), { key: 'chat:k', asked: at('09:00') }).asked, at('10:00'), 'the later stays, its own verdict gone');
});

test('messageFacts: the newest mention that holds a question, for a run judges the newest one only', () => {
  const asked = (...list) => N.messageFacts(list, ME, SINCE).asked;
  const thanks = m('3', 'a', at('11:00'), '@Sean thanks for the doc', MENTION);
  assert.strictEqual(asked(thanks, m('2', 'a', at('10:30'), '@Sean can you check?', MENTION), m('1', 'a', at('10:00'), '@Sean ok?', MENTION)), at('10:30'));
  assert.strictEqual(asked(thanks, m('2', 'a', at('10:30'), 'what is the ETA?')), null, 'a question to the others');
  assert.strictEqual(asked(m('2', 'a', at('10:30'), '@Sean <a href="mailto:ops?subject=Build">write to them</a>', MENTION)), null, 'a question mark in its markup only');
  assert.strictEqual(asked(m('2', ME, at('10:30'), 'ok?', MENTION), m('1', 'a', '2026-11-01T09:00:00Z', 'ok?', MENTION)), null, 'his own; one before the look-back');
});

test('reasonOf: what he is done with is no row, and a newer message is one again', () => {
  for (const make of [KIM, MEN, CHANNEL]) {
    const { kind, key } = make();
    assert.strictEqual(N.reasonOf(make({ done: at('11:00') }), ON), null, kind);
    assert.strictEqual(N.reasonOf(make({ done: at('10:59') }), ON).message.time, at('11:00'), `${kind}: done with an older message`);
    const newer = fact('n', at('12:00'));
    const more = N.merge(make({ done: at('11:00') }), kind === 'oneOnOne' ? { key, theirs: newer } : { key, mention: newer });
    assert.strictEqual(N.reasonOf(more, ON).message.id, 'n', `${kind}: a newer one`);
  }
  // an older done never brings back what an answer or Clear covers
  assert.strictEqual(N.reasonOf(KIM({ done: at('10:00'), mine: at('11:30') }), ON), null);
  assert.strictEqual(N.reasonOf(KIM({ done: at('10:00'), cleared: at('11:00') }), ON), null);
  // with the switch off, what the others say after the mention he is done with is still a row until read
  assert.strictEqual(N.reasonOf(MEN({ done: at('11:00'), read: at('11:00'), theirs: fact('g2', at('11:30')) }), OFF).reason, 'new');
});

test('countsOf: a row that left because he read it counts as read; cleared and answered go first', () => {
  const on = Object.assign({ fold: true }, ON);
  const kim = KIM({ verdict: VD(at('11:00')) }), men = MEN({ verdict: UNSURE(at('11:00')) });
  const before = N.rowsOf([kim, men], on);
  const left = (o) => N.countsOf(before, [], new Map([kim, men].map((r) => [r.key, Object.assign({}, r, o)])), { on: true, today: null })
    .map(([name, key]) => [name, key.split('|')[0]]);
  assert.deepStrictEqual(left({ done: at('11:00') }), [['teams.oneOnOne.read.fold', 'chat:k'], ['teams.groupMention.read.up', 'chat:g']]);
  assert.deepStrictEqual(left({ done: at('10:59') }), [], 'done with an older message only');
  assert.deepStrictEqual(left({ done: at('11:00'), cleared: at('11:00') }).map((c) => c[0]), ['teams.oneOnOne.cleared.fold', 'teams.groupMention.cleared.up']);
  assert.deepStrictEqual(left({ done: at('11:00'), mine: at('11:05') }).map((c) => c[0]), ['teams.oneOnOne.answered.fold', 'teams.groupMention.answered.up']);
  // each window counts the rows that leave its own view: one that drew the row before its verdict came counts it alike
  const early = N.rowsOf([KIM()], on), read = new Map([[kim.key, Object.assign({}, kim, { done: at('11:00') })]]);
  assert.strictEqual(early[0].fold, false);
  assert.deepStrictEqual(N.countsOf(early, [], read, { on: true }), [['teams.oneOnOne.read.fold', `chat:k|${at('11:00')}`]]);
  assert.deepStrictEqual(N.countsOf(early, [], read, { on: false }), [['teams.oneOnOne.read.up', `chat:k|${at('11:00')}`]], 'the filter off here: no fold');
});

test("readTo: a chat's own line is read up to what he cleared, until Teams' read time has once reached it", () => {
  assert.strictEqual(N.readTo(null, at('10:00')), at('10:00'), "no record: Teams' word");
  assert.strictEqual(N.readTo(rec({ read: at('10:00') }), at('10:00')), at('10:00'), 'nothing cleared');
  assert.strictEqual(N.readTo(rec({ cleared: at('11:00') }), at('10:00')), at('11:00'));
  assert.strictEqual(N.readTo(rec({ cleared: at('11:00'), read: at('10:00') }), at('10:00')), at('11:00'));
  assert.strictEqual(N.readTo(rec({ cleared: at('11:00') }), undefined), at('11:00'), 'a chat Teams gives no read time for');
  assert.strictEqual(N.readTo(rec({ cleared: at('11:00'), read: at('10:00') }), at('12:00')), at('12:00'), 'read further in Teams');
  // Clear marks it read in Teams; marked unread there afterwards, it is unread here too
  assert.strictEqual(N.readTo(rec({ cleared: at('11:00'), read: at('11:05') }), at('10:59')), at('10:59'));
  assert.strictEqual(N.readTo(rec({ cleared: at('11:00'), read: at('11:00') }), at('10:59')), at('10:59'), 'reached exactly');
});

test("mentionOver: a mention's @ on its conversation's own line ends with what he cleared, answered or read, or when it is deleted", () => {
  const flag = { id: 'g1', time: at('11:00') }, older = { id: 'g0', time: at('10:30') };
  const over = (o, f = flag) => N.mentionOver(MEN(o), f);
  assert.strictEqual(over({}), false);
  for (const k of ['cleared', 'mine', 'read']) {
    assert.deepStrictEqual([over({ [k]: at('11:00') }), over({ [k]: at('10:59') })], [true, false], `${k}: that far, or only before it`);
    assert.deepStrictEqual([over({ [k]: at('10:30') }, older), over({ [k]: at('10:29') }, older)], [true, false], `${k}: an older one than Needs you has`);
  }
  assert.deepStrictEqual([over({ gone: ['g1'] }), over({ gone: ['g0'] })], [true, false], 'deleted');
  // a flag kept by a build that stored no time: the record's mention of that id has it
  assert.strictEqual(over({ cleared: at('11:00') }, { id: 'g1', time: null }), true);
  assert.strictEqual(over({ cleared: at('11:00') }, { id: 'g9', time: null }), false, 'one the record does not hold');
  assert.strictEqual(N.mentionOver(null, flag), false, 'no record');
});

test('mentionOver, lateBy: in a channel an answer or a look ends only the mention Needs you has; Clear ends each found by then', () => {
  const has = { id: 'p', time: at('11:00') }, other = { id: 'p0', time: at('10:30') };
  const over = (o, f) => N.mentionOver(CHANNEL(o), f);
  for (const k of ['mine', 'read']) assert.deepStrictEqual([over({ [k]: at('11:30') }, has), over({ [k]: at('11:30') }, other)], [true, false], k);
  assert.deepStrictEqual([over({ cleared: at('11:00') }, has), over({ cleared: at('11:00') }, other)], [true, true]);
  // one the search finds only after he had cleared past it: he can't have seen it
  const late = Object.assign({ late: N.lateBy(CHANNEL({ cleared: at('11:00') }), other) }, other);
  assert.deepStrictEqual([late.late, over({ cleared: at('11:00') }, late), over({ cleared: at('11:01') }, late), over({ gone: ['p0'] }, late)], [at('11:00'), false, true, true]);
  assert.strictEqual(N.lateBy(CHANNEL({ cleared: at('10:30') }), other), at('10:30'), 'cleared exactly that far');
  for (const [why, r, m] of [['cleared only before it', CHANNEL({ cleared: at('10:29') }), other], ['answered and read, not cleared', CHANNEL({ mine: at('11:30'), read: at('11:30') }), other],
    ['the one Needs you had', CHANNEL({ cleared: at('11:00') }), has], ['no record', null, other]]) assert.strictEqual(N.lateBy(r, m), null, why);
});

test('a channel mention found only after he wrote in another thread there: that is no answer to it, for its row, its @, a look and the counts; what he writes later is', () => {
  const flag = { id: 'p', time: at('11:00') };
  const late = (o) => CHANNEL(Object.assign({ mention: fact('p', at('11:00'), { postId: 'p' }), missed: { id: 'p', mine: at('11:05') }, mine: at('11:05') }, o));
  const waits = (o) => [!!N.reasonOf(late(o), ON), !N.mentionOver(late(o), flag)];
  assert.deepStrictEqual([waits(), waits({ mine: at('11:04') }), waits({ mine: null })], [[true, true], [true, true], [true, true]]);
  assert.deepStrictEqual([waits({ mine: at('11:06') }), waits({ cleared: at('11:00') })], [[false, false], [false, false]], 'answered since, or cleared');
  const done = (o) => { const r = late(Object.assign({ read: at('11:00'), verdict: VD(at('11:00')) }, o)); return N.doneAt(r, N.reasonOf(r, ON)); };
  assert.strictEqual(done(), at('11:00'), 'read, and it asks nothing');
  assert.strictEqual(done({ asked: at('11:00'), verdict: VD(at('11:00'), { question: true }) }), null, 'its own question: he wrote later, but not to it');
  assert.strictEqual(done({ asked: at('10:00') }), at('11:00'), 'an earlier question, which he did answer');
  const left = (o) => N.countsOf(N.rowsOf([late()], ON), [], new Map([['channel:T/C', late(o)]])).map(([name]) => name);
  assert.deepStrictEqual([left({ done: at('11:00') }), left({ done: at('11:00'), mine: at('11:06') })], [['teams.channelMention.read.up'], ['teams.channelMention.answered.up']]);
});

test('a mention he had cleared past before anything here had found it waits, for its row, its @, its line and the counts, till he clears again, answers or reads it', () => {
  const flag = { id: 'g1', time: at('11:00') };
  const under = (o) => MEN(Object.assign({ cleared: at('11:30'), missed: { id: 'g1', cleared: at('11:30') } }, o));
  const waits = (o) => [!!N.reasonOf(under(o), ON), !N.mentionOver(under(o), flag), N.readTo(under(o), at('10:00')) === at('10:00')];
  assert.deepStrictEqual(waits(), [true, true, true]);
  assert.deepStrictEqual([waits({ cleared: at('11:31') }), waits({ missed: null }), waits({ missed: { id: 'g0', cleared: at('11:30') } })], [[false, false, false], [false, false, false], [false, false, false]], 'cleared since; the mark taken off; the mark of another');
  assert.deepStrictEqual(waits({ mine: at('11:10') }).slice(0, 2), [false, false], 'answered');
  assert.strictEqual(N.mentionOver(under(), { id: 'g0', time: at('10:50') }), true, 'the one he cleared');
  const left = N.countsOf(N.rowsOf([under()], ON), [], new Map([['chat:g', under({ mine: at('11:10') })]])).map(([name]) => name);
  assert.deepStrictEqual(left, ['teams.groupMention.answered.up']);
  // merge: a later fact keeps the mark, and null takes it off
  const r = N.merge(under(), { key: 'chat:g', read: at('10:30') });
  assert.deepStrictEqual([r.missed, N.merge(r, { key: 'chat:g', missed: null }).missed, 'missed' in N.merge(MEN(), { key: 'chat:g' })], [{ id: 'g1', cleared: at('11:30') }, null, false]);
});

test('missedUnder: the newest @mention of him after the row he cleared and no later than what Clear covered', () => {
  const call = (id, time, o) => m(id, 'a', at(time), '@Sean', Object.assign({ mentions: [{ mentioned: { user: { id: ME } } }] }, o));
  const under = (...list) => { const x = N.missedUnder(list, ME, at('11:00'), at('11:30')); return x && x.id; };
  assert.strictEqual(under(call('a', '11:10'), call('b', '11:20'), call('c', '11:15')), 'b');
  assert.strictEqual(under(call('a', '11:00'), call('b', '11:31'), m('c', 'a', at('11:10')), call('d', '11:12', { isDeleted: true }), call('e', '11:13', { from: { user: { id: ME } } })), null);
  assert.strictEqual(under(call('a', '11:30')), 'a', 'the last it covered');
});

test('clearedAll: nobody has written since what he cleared, as the messages and the record have it', () => {
  const r = (o) => MEN(Object.assign({ theirs: fact('g2', at('11:30')), cleared: at('11:30') }, o));
  const all = (list, shown, record = r()) => N.clearedAll(list, record, shown, ME);
  const cleared = m('g2', 'a', at('11:30')), older = m('g1', 'a', at('11:00')), built = m('w', 'app', at('11:40'));
  assert.strictEqual(all([cleared, older], at('11:30')), true);
  assert.strictEqual(all([m('g3', 'a', at('11:40'))], at('11:30')), false, 'someone wrote since');
  assert.strictEqual(all([m('g3', 'a', at('11:40'))], at('11:40')), false, "a person's message the row didn't have yet, though its line showed it");
  assert.strictEqual(all([built, cleared], at('11:40')), true, "an app's, which no row has: the line showed it when he cleared");
  assert.strictEqual(all([built, cleared], at('11:30')), false, "an app's that came after");
  assert.strictEqual(all([built, m('g3', 'a', at('11:35')), cleared], at('11:40')), false, "a person's under it");
  assert.strictEqual(all([m('s', ME, at('11:45')), built, cleared], at('11:40')), true, 'his own, from anywhere');
  assert.strictEqual(all([built], at('11:40'), r({ theirs: fact('g3', at('11:35')) })), false, 'the record has a newer one from a person');
  assert.strictEqual(all([cleared], at('11:30'), r({ cleared: null })), false, 'nothing cleared');
  assert.strictEqual(all([built], at('11:40'), r({ theirs: null, mention: null, cleared: null })), false, "nothing cleared, and no person's message");
  assert.strictEqual(all([cleared], at('11:30'), null), false, 'no record');
});

// ---- What a row was for before (note 612): a record's `before`, `ruled` and `aside`
const SLOT = new Map([[KIM, 'theirs'], [MEN, 'mention'], [CHANNEL, 'mention']]);
/** The next message of a record, as a poll or the search puts it. */
const NEXT = (make, id, hm, o) => ({ key: make().key, [SLOT.get(make)]: fact(id, at(hm), make === CHANNEL ? { postId: id } : null), ...o });
const idsBefore = (r) => (r.before || []).map((e) => (e.theirs || e.mention).id);
/** Those of them that would still be a row. */
const waiting = (r) => (r.before || []).filter((e) => N.reasonOf(Object.assign({}, r, e), ON)).map((e) => (e.theirs || e.mention).id);

test('merge: a message that another replaced is kept in `before`, with what the record had of it: each that waits, and the newest that is over; none deleted', () => {
  const tldr = { lines: ['x'], count: 1, unit: 'message', to: at('11:00'), at: at('11:01') };
  for (const make of SLOT.keys()) {
    const k = SLOT.get(make), r = make({ verdict: YES(at('11:00')), read: at('11:00'), tldr }), kind = r.kind;
    const next = N.merge(r, NEXT(make, 'n', '11:10'));
    assert.deepStrictEqual(next.before, [Object.assign({ [k]: r[k], verdict: YES(at('11:00')), asked: at('11:00'), missed: null }, kind === 'channel' ? { mine: null, wrote: null, read: at('11:00'), tldr } : null)], kind);
    assert.deepStrictEqual(N.merge(next, NEXT(make, 'n', '11:10')), next, `${kind}: a put that changes nothing`);
    for (const o of [{ mine: at('11:05') }, { cleared: at('11:05') }, { done: at('11:00') }]) {
      const told = `${kind}: ${JSON.stringify(o)}`, over = N.merge(N.merge(r, o), NEXT(make, 'n', '11:10')), since = N.merge(next, o);
      assert.deepStrictEqual([idsBefore(over), waiting(over)], [[r[k].id], []], told);
      // what he wrote in a channel since is in another thread
      assert.deepStrictEqual([idsBefore(since), waiting(since)], [[r[k].id], kind === 'channel' && o.mine ? [r[k].id] : []], `${told}, since`);
      // over before the next came, it stands for all before it
      const both = N.merge(N.merge(N.merge(make(), NEXT(make, 'n', '11:10')), { ...o, ...(o.done ? { done: at('11:10') } : { [Object.keys(o)[0]]: at('11:12') }) }), NEXT(make, 'o', '11:20'));
      assert.deepStrictEqual([idsBefore(both), waiting(both)], [['n'], []], `${told}, the second of two`);
    }
    // two that wait, both over since: the newer one is enough
    const two = N.merge(N.merge(make(), NEXT(make, 'n', '11:10')), NEXT(make, 'o', '11:20'));
    assert.deepStrictEqual([idsBefore(two), idsBefore(N.merge(two, { cleared: at('11:10') })), idsBefore(N.merge(two, { cleared: at('11:05') }))], [['n', r[k].id], ['n'], ['n', r[k].id]], `${kind}: two`);
    assert.strictEqual('before' in N.merge(r, NEXT(make, 'n', '11:10', { gone: [r[k].id] })), false, `${kind}: deleted`);
    assert.deepStrictEqual(idsBefore(N.merge(next, { gone: [r[k].id] })), [], `${kind}: deleted since`);
    assert.deepStrictEqual(idsBefore(N.merge(N.merge(next, { verdict: VD(at('11:10')) }), NEXT(make, 'o', '11:20', { gone: ['n'] }))), [r[k].id], `${kind}: the newer one deleted, what was before it stays`);
    // the newer one deleted, a chat's next read has the older as its newest again: once, then
    assert.deepStrictEqual(idsBefore(N.merge(N.merge(next, { gone: ['n'] }), { [k]: r[k] })), [], `${kind}: the row's own again`);
    // one that was judged stands for all before it, which are behind it then (`all`); one that wasn't, for itself, as one
    // his rule judged that he said Needs me for
    const last = (o) => idsBefore(N.merge(N.merge(next, o), NEXT(make, 'o', '11:20'))), all = (o) => N.merge(N.merge(next, o), NEXT(make, 'o', '11:20')).before.map((e) => e.all === true);
    for (const verdict of [UNSURE(at('11:10')), YES(at('11:10'))]) assert.deepStrictEqual([last({ verdict }), all({ verdict })], [['n', r[k].id], [true, false]], kind);
    for (const o of [{}, { verdict: OWN(at('11:10')), held: at('11:10') }]) assert.deepStrictEqual([last(o), all(o)], [['n', r[k].id], [false, false]], `${kind}: ${o.held ? 'held' : 'not judged'}`);
    // one that was let go for none: what was before it stays, without it
    for (const verdict of [OWN(at('11:10')), VD(at('11:10'))]) assert.deepStrictEqual(last({ verdict }), [r[k].id], `${kind}: ${verdict.kind}`);
    // an ask from before it goes in with it, unless he has answered or cleared that
    const kept = (o) => N.merge(make({ asked: at('10:50'), ...o }), NEXT(make, 'n', '11:10')).before[0].asked;
    assert.deepStrictEqual([kept(), kept({ mine: at('10:55') }), kept({ cleared: at('10:55') })], [at('10:50'), null, null], kind);
    // no more than ten, the newest, also where each is judged
    for (const verdict of [null, YES]) {
      let many = r; for (let i = 0; i < 12; i++) many = [NEXT(make, `x${i}`, `12:${10 + i}`), ...(verdict ? [{ verdict: verdict(at(`12:${10 + i}`)) }] : [])].reduce(N.merge, many);
      assert.deepStrictEqual(idsBefore(many), ['x10', 'x9', 'x8', 'x7', 'x6', 'x5', 'x4', 'x3', 'x2', 'x1'], kind);
    }
  }
  // a mention found under a Clear waits (missed), and so it does here
  const under = MEN({ cleared: at('11:30'), missed: { id: 'g1', cleared: at('11:30') } });
  assert.deepStrictEqual(N.merge(under, NEXT(MEN, 'n', '11:40')).before.map((e) => e.missed), [under.missed]);
  // a channel's threads are answered one by one: how far he had written in its own goes in with it, not one before it
  const late = (mine) => CHANNEL({ mention: fact('p', at('11:00'), { postId: 'p' }), missed: { id: 'p', mine: at('11:05') }, mine: at(mine) });
  assert.deepStrictEqual(['11:05', '11:06'].map((hm) => N.merge(late(hm), NEXT(CHANNEL, 'n', '11:10')).before[0]).map((e) => [e.mine, e.wrote]), [[null, at('11:05')], [at('11:06'), at('11:06')]]);
  // of two in a channel, the one he answered in its thread, and the one that still waits, whichever is the newer
  const pair = N.merge(N.merge(CHANNEL(), NEXT(CHANNEL, 'n', '11:10')), NEXT(CHANNEL, 'o', '11:20'));
  for (const id of ['n', 'p']) {
    const r = N.merge(pair, { before: pair.before.map((e) => (e.mention.id === id ? Object.assign({}, e, { mine: at('11:15') }) : e)) });
    assert.deepStrictEqual([idsBefore(r), waiting(r)], [['n', 'p'], [id === 'n' ? 'p' : 'n']], id);
  }
  // of those over, beside the newest, the one next before each that waits, when that one's ask is from it or before it
  const of = (id, hm, o) => ({ ...NEXT(CHANNEL, id, hm), verdict: null, asked: null, missed: null, mine: null, wrote: null, read: null, tldr: null, ...o }), done = { mine: at('11:58') };
  const four = (asked) => idsBefore(N.merge(CHANNEL({ mention: fact('top', at('12:00'), { postId: 'top' }) }), { before: [of('d', '11:50', done), of('c', '11:40', { asked: asked && at(asked) }), of('b', '11:30', done), of('a', '11:20', done)] }));
  assert.deepStrictEqual([null, '11:40', '11:35', '11:30', '11:25', '11:20', '11:10'].map(four), [['d', 'c'], ['d', 'c'], ['d', 'c'], ...Array(4).fill(['d', 'c', 'b'])]);
});

test('merge: what one that was judged stands for counts once that is let go or deleted, and is no more once he is done with it', () => {
  const rule = { verdict: OWN(at('11:30')) }, row = (r) => { const x = N.rowRecord(r), m = x === r ? null : x.theirs || x.mention; return m && m.id; };
  for (const make of SLOT.keys()) {
    const k = SLOT.get(make), first = make()[k].id, kind = make().kind;
    // three that ask, each judged before the next came, and an invite that his rule let go
    const three = [{ verdict: YES(at('11:00')) }, NEXT(make, 'n', '11:10'), { verdict: YES(at('11:10')) }, NEXT(make, 'o', '11:20'), { verdict: YES(at('11:20')) }, NEXT(make, 'z', '11:30'), rule].reduce(N.merge, make());
    const no = (hm) => ({ verdict: VD(at(hm), { to: at('11:30'), at: at('11:40') }) });
    assert.deepStrictEqual([idsBefore(three), row(three)], [['o', 'n', first], 'o'], kind);
    for (const [how, a, b] of [['let go', no('11:20'), no('11:10')], ['deleted', { gone: ['o'] }, { gone: ['n'] }]]) {
      const [two, one] = [[a], [a, b]].map((puts) => puts.reduce(N.merge, three));
      assert.deepStrictEqual([idsBefore(two), row(two), idsBefore(one), row(one)], [['n', first], 'n', [first], first], `${kind}: ${how}`);
    }
    // over, it takes their place for good, whatever becomes of it
    const over = kind === 'channel' ? { before: three.before.map((e) => (e.mention.id === 'o' ? Object.assign({}, e, { mine: at('11:35') }) : e)) } : { mine: at('11:35') };
    const done = N.merge(three, over);
    assert.deepStrictEqual([idsBefore(done), row(done), idsBefore(N.merge(done, no('11:20')))], [['o'], null, []], `${kind}: over`);
    // the invite deleted: the record is that one's again, with what came before it, as before the invite
    const again = N.merge(three, { gone: ['z'] });
    assert.deepStrictEqual([again[k].id, idsBefore(again), 'all' in again, row(again)], ['o', ['n', first], false, null], `${kind}: as before the invite`);
  }
});

test("merge: a verdict made as a newer message came goes to the one it judged; a channel's, with its thread's TL;DR", () => {
  const tldr = (to) => ({ lines: [to], count: 1, unit: 'message', to: at(to), at: at('11:30') });
  for (const make of SLOT.keys()) {
    const kind = make().kind, next = N.merge(make(), NEXT(make, 'n', '11:10'));
    const judged = N.merge(next, { verdict: YES(at('11:00')), tldr: tldr('11:00') });
    assert.deepStrictEqual([judged.before[0].verdict, judged.before[0].tldr], [YES(at('11:00')), kind === 'channel' ? tldr('11:00') : undefined], kind);
    assert.deepStrictEqual(judged.tldr, tldr('11:00'), `${kind}: with nothing let go, the record's own TL;DR too`);
    // the second of them, once the first was judged
    const two = [NEXT(make, 'o', '11:20'), { verdict: UNSURE(at('11:10')) }, { verdict: YES(at('11:00')) }].reduce(N.merge, next);
    assert.deepStrictEqual(two.before.map((e) => e.verdict), [UNSURE(at('11:10')), YES(at('11:00'))], kind);
    const older = N.merge(judged, { verdict: VD(at('11:00'), { at: at('10:59') }) });
    assert.deepStrictEqual(older.before, judged.before, `${kind}: one made before it doesn't take its place`);
    for (const verdict of [OWN(at('11:00')), VD(at('11:00'))]) assert.deepStrictEqual(idsBefore(N.merge(next, { verdict })), [], `${kind}: let go, it goes (${verdict.kind})`);
    // also one that was up by the verdict before, since what came after settles what it asks
    assert.deepStrictEqual(idsBefore(N.merge(judged, { verdict: VD(at('11:00'), { at: at('11:31') }) })), [], `${kind}: judged once more`);
    // under a message his own rule let go, a channel's record keeps that one's own TL;DR
    const under = N.merge(N.merge(next, { verdict: OWN(at('11:10')), tldr: tldr('11:10') }), { verdict: YES(at('11:00')), tldr: tldr('11:20') });
    assert.deepStrictEqual(under.tldr.to, kind === 'channel' ? at('11:10') : at('11:20'), kind);
  }
});

test("merge: a channel's older mention found late, and what a run found under a message his own rule let go, are kept too, once", () => {
  const next = N.merge(CHANNEL(), NEXT(CHANNEL, 'n', '11:10')), late = NEXT(CHANNEL, 'q', '11:05', { asked: at('11:05') });
  const both = N.merge(next, late);
  assert.deepStrictEqual([both.mention.id, idsBefore(both), both.before[0].asked], ['n', ['q', 'p'], at('11:05')]);
  assert.deepStrictEqual(N.merge(both, late), both, 'found again');
  assert.deepStrictEqual(waiting(N.merge(N.merge(next, { cleared: at('11:07') }), late)), [], 'cleared past it');
  assert.deepStrictEqual(idsBefore(N.merge(N.merge(MEN(), NEXT(MEN, 'n', '11:10')), NEXT(MEN, 'q', '11:05'))), ['g1'], "a chat's, which another window's older read has");
  // another window's search finds what this one's had: none that is over or let go is kept again, nor one from before a
  // message that stands for it, as nothing would be if that were the record's own
  const older = NEXT(CHANNEL, 'o', '10:50', { asked: at('10:50') }), itself = NEXT(CHANNEL, 'p', '11:00');
  const asks = (asked) => N.merge(N.merge(CHANNEL({ asked }), NEXT(CHANNEL, 'n', '11:10')), older).before[0].asked;
  assert.deepStrictEqual([asks(null), asks(at('11:00'))], [at('10:50'), at('11:00')], 'its question waits with the one after it, whose own is the later');
  for (const o of [{ mine: at('11:05') }, { cleared: at('11:05') }, { done: at('11:00') }, { verdict: YES(at('11:00')) }, { verdict: UNSURE(at('11:00')) }]) {
    const r = N.merge(CHANNEL(o), NEXT(CHANNEL, 'n', '11:10')), told = JSON.stringify(o);
    assert.deepStrictEqual([idsBefore(r), N.merge(r, itself).before, idsBefore(N.merge(r, older))], [['p'], r.before, ['p']], told);
    if (!o.cleared) assert.deepStrictEqual(idsBefore(N.merge(r, late)), ['q', 'p'], `${told}: one after it is`);
  }
  for (const o of [{}, { verdict: OWN(at('11:00'), { question: true }) }, { verdict: OWN(at('11:00')), held: at('11:00') }]) {
    assert.deepStrictEqual(idsBefore(N.merge(N.merge(CHANNEL(o), NEXT(CHANNEL, 'n', '11:10')), older)), ['p', 'o'], `${JSON.stringify(o)}: it may be let go yet`);
  }
  for (const verdict of [OWN(at('11:00')), FYI(at('11:00'))]) {
    const letGo = N.merge(CHANNEL({ verdict }), NEXT(CHANNEL, 'n', '11:10'));
    assert.deepStrictEqual([N.merge(letGo, itself), idsBefore(N.merge(letGo, older))], [letGo, ['o']], `let go (${verdict.kind}); and one before it, not found until now`);
  }
  for (const make of SLOT.keys()) {
    const k = SLOT.get(make), it = (id, hm, asked = null) => ({ [k]: fact(id, at(hm)), verdict: null, asked, missed: null });
    const under = [it('u', '11:05'), it('w', '11:03', at('11:03')), it(make()[k].id, '11:00'), it('z', '11:15')];
    const r = N.merge(N.merge(make(), NEXT(make, 'n', '11:10')), { verdict: OWN(at('11:10')), under });
    assert.deepStrictEqual([idsBefore(r), 'under' in r], [['u', 'w', make()[k].id], false], `${r.kind}: not one it has, nor one after it`);
    // the newest of them asks in doubt, until a run has judged it; then it is what one before it asks
    assert.deepStrictEqual([r.passed, r.asked, N.merge(r, { verdict: VD(at('11:05'), { kind: 'fyi' }) }).asked], [at('11:05'), at('11:05'), at('11:03')], r.kind);
    assert.deepStrictEqual(r.before.slice(0, 2).map((e) => 'wrote' in e), Array(2).fill(r.kind === 'channel'), `${r.kind}: how far he had written, in a channel alone`);
    // one that was judged stands for those before it
    const judged = N.merge(N.merge(make({ verdict: YES(at('11:00')) }), NEXT(make, 'n', '11:10')), { verdict: OWN(at('11:10')), under: [it('u', '11:05'), it('v', '10:55', at('10:55'))] });
    assert.deepStrictEqual(idsBefore(judged), ['u', make()[k].id], `${r.kind}: judged`);
  }
});

test('merge: `ruled` has the messages let go by their times, a channel\'s with its thread, each once and no more than fifty; none with no such verdict', () => {
  const time = (i) => `2026-11-17T10:${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}Z`;
  // as the model is sure of it: a mention by any no, a one-to-one's by a plain thanks; not a group chat's newest message,
  // with every new one on
  for (const [told, r, its] of [['a thanks', KIM({ verdict: VD(at('11:00')) }), true], ['more to read', KIM({ verdict: VD(at('11:00'), { more: true }) }), false], ['an FYI', KIM({ verdict: FYI(at('11:00')) }), false],
    ['an FYI that mentions him', MEN({ verdict: FYI(at('11:00')) }), true], ['its question', MEN({ verdict: FYI(at('11:00'), { question: true }) }), false],
    ['no mention', MEN({ theirs: fact('g2', at('11:30')), verdict: FYI(at('11:30')) }), false]]) assert.deepStrictEqual(r.ruled, its ? RULED(at('11:00')) : undefined, told);
  let r = KIM({ verdict: OWN(at('11:00')) });
  assert.deepStrictEqual(r.ruled, RULED(at('11:00')));
  assert.deepStrictEqual(N.merge(r, { verdict: OWN('2026-11-17T11:00:00.000Z', { at: at('11:30') }) }).ruled, RULED(at('11:00')), 'judged again, its time spelt another way');
  assert.deepStrictEqual(N.merge(r, { verdict: VD(at('11:00'), { kind: 'fyi', at: at('11:30') }) }).ruled, RULED(at('11:00')), 'as another no');
  for (const o of [{ asks: true }, { at: 'soon' }]) assert.strictEqual('ruled' in KIM({ verdict: OWN(at('11:00'), o) }), false, `not a verdict this build reads: ${JSON.stringify(o)}`);
  // judged again, one that is no sure no after all is out, by the last verdict made on it, until his rule lets it go again
  for (const again of [YES(at('11:00'), { at: at('11:30') }), UNSURE(at('11:00'), { at: at('11:30') }), OWN(at('11:00'), { question: true, at: at('11:30') })]) {
    const out = N.merge(r, { verdict: again }), since = (x, hm) => N.merge(x, { verdict: OWN(at('11:00'), { at: at(hm) }) }).ruled;
    // as the record's own message, and as the second from before the one it has now
    const under = [NEXT(KIM, 'n', '11:10'), NEXT(KIM, 'o', '11:20'), { verdict: FYI(at('11:10')) }, { verdict: FYI(at('11:20')) }].reduce(N.merge, out);
    assert.deepStrictEqual(under.before.map((e) => e.theirs.time), [at('11:10'), at('11:00')]);
    for (const x of [out, under]) assert.deepStrictEqual([x.ruled, since(x, '11:20'), since(x, '11:40')], [[], [], RULED(at('11:00'))], JSON.stringify(again));
    assert.deepStrictEqual(N.merge(N.merge(r, { verdict: OWN(at('11:00'), { at: at('11:40') }) }), { verdict: again }).ruled, RULED(at('11:00')), 'one made before the last');
  }
  for (let i = 0; i < 55; i++) r = N.merge(r, { verdict: OWN(time(i)) });
  assert.deepStrictEqual([r.ruled.length, r.ruled.at(-1)], [50, { time: time(54) }]);
  // a channel's: a post, a reply, and one an older build wrote, with no thread; as one from before too, or gone from the
  // record by the time of its verdict
  const mention = (o) => ({ mention: fact('r', at('11:00'), o) }), own = { verdict: OWN(at('11:00')) }, next = NEXT(CHANNEL, 'n', '11:10');
  const ruled = (first, ...puts) => puts.reduce(N.merge, CHANNEL(first)).ruled;
  for (const [o, postId] of [[{ postId: 'r' }, 'r'], [{ postId: 'root' }, 'root'], [{}, 'r']]) {
    for (const puts of [[own], [next, own], [next, NEXT(CHANNEL, 'o', '11:20'), own]]) assert.deepStrictEqual(ruled(mention(o), ...puts), [{ time: at('11:00'), postId }], JSON.stringify([o, puts.length]));
    assert.deepStrictEqual(ruled({ ...mention(o), ...own }), [{ time: at('11:00'), postId }], 'in one put');
  }
  assert.deepStrictEqual(ruled(mention({ postId: 'root' }), { verdict: OWN(at('10:00')) }), RULED(at('10:00')));
  assert.deepStrictEqual(MEN(own).ruled, RULED(at('11:00')), 'a mention in a group chat, which has no threads');
});

test("merge: an ask his own rule let go hides none before it", () => {
  for (const make of SLOT.keys()) {
    const kind = make().kind, let_ = (r) => N.merge(N.merge(r, NEXT(make, 'n', '11:10', { asked: at('11:10') })), { verdict: OWN(at('11:10')) });
    assert.strictEqual(let_(make({ verdict: YES(at('11:00')) })).asked, at('11:00'), kind);
    assert.strictEqual(let_(make({ verdict: VD(at('11:00'), { kind: 'fyi' }) })).asked, null, `${kind}: none before it`);
    assert.strictEqual(let_(make({ verdict: YES(at('11:00')), mine: at('11:05') })).asked, null, `${kind}: answered`);
    // his Needs me for it: it is his to answer again
    const held = N.merge(let_(make({ verdict: YES(at('11:00')) })), { held: at('11:10'), asked: at('11:10') });
    assert.strictEqual(held.asked, at('11:10'), `${kind}: held`);
    // one from before the message under it: until he answers that far, in a channel in that message's own thread
    const older = let_(make({ asked: at('10:50'), verdict: UNSURE(at('11:00')) })), mine = at('10:55');
    const since = N.merge(older, kind === 'channel' ? { before: older.before.map((e) => Object.assign({}, e, { mine })) } : { mine });
    assert.deepStrictEqual([older.asked, since.asked, waiting(since).length], [at('10:50'), null, 1], `${kind}: an older one`);
  }
  // of two before it in a channel, the newer answered in its own thread: what the older one asks
  const two = [NEXT(CHANNEL, 'n', '11:10'), NEXT(CHANNEL, 'o', '11:20'), { verdict: OWN(at('11:20')) }].reduce(N.merge, CHANNEL({ asked: at('11:00') }));
  const r = N.merge(two, { before: two.before.map((e) => (e.mention.id === 'n' ? { ...e, mine: at('11:30') } : e)) });
  assert.deepStrictEqual([idsBefore(r), waiting(r), r.asked], [['n', 'p'], ['p'], at('11:00')]);
});

test("merge: `passed` names the message right before one that his own rule let go, when no run had judged that: in doubt it asks", () => {
  const own = { verdict: OWN(at('11:10')) };
  for (const make of SLOT.keys()) {
    const after = (o, ...puts) => puts.reduce(N.merge, make(o)), [n, o, q] = [['n', '11:10'], ['o', '11:20'], ['q', '11:30']].map(([id, hm]) => NEXT(make, id, hm));
    const r = after(null, n, own);
    assert.deepStrictEqual([r.passed, r.asked], [at('11:00'), at('11:00')], r.kind);
    assert.strictEqual(after(null, n, o, q, own).passed, at('11:00'), `${r.kind}: as two more came, not one of those`);
    for (const verdict of [YES, UNSURE, VD].map((v) => v(at('11:00')))) assert.strictEqual('passed' in after({ verdict }, n, own), false, `${r.kind}: judged ${verdict.asks}`);
    for (const none of [after(null, n), after(null, n, { verdict: UNSURE(at('11:10')) })]) assert.strictEqual('passed' in none, false, `${r.kind}: none let go`);
  }
});

test("merge: in a channel, what he was asked in the thread of its newest mention is over as his answer there is noted, though a message there was let go", () => {
  const inRoot = (id, hm) => ({ key: 'channel:T/C', mention: fact(id, at(hm), { postId: 'root' }) });
  // the ask is right before the one let go, judged or not (passed), or with one between
  for (const [verdict, ...then] of [[YES(at('11:00'))], [null], [YES(at('11:00')), inRoot('h', '11:05'), { verdict: UNSURE(at('11:05')) }]]) {
    const r = [...then, inRoot('n', '11:10'), { verdict: OWN(at('11:10')) }, inRoot('o', '11:20')].reduce(N.merge, CHANNEL({ ...inRoot('p', '11:00'), verdict }));
    const answered = { before: r.before.map((e) => ({ ...e, mine: at('11:15') })) };
    assert.deepStrictEqual([r.asked, N.merge(r, answered).asked], [at('11:00'), null]);
    // the newest deleted: it is noted all the same
    const gone = N.merge(r, { gone: ['o'] });
    assert.deepStrictEqual([gone.mention, waiting(gone), waiting(N.merge(gone, answered))], [null, idsBefore(r), []]);
  }
});

test("rowRecord: under a message that was let go, the newest from before it that is a row and up; else the record itself", () => {
  for (const make of SLOT.keys()) {
    const k = SLOT.get(make), kind = make().kind;
    /** Messages of before, [id, time, verdict, and the time of an ask before it], under one of 11:10 that his rule let go,
     *  unless `o` says else. (A sure no among them is one that lets nothing go, as a build before 2026-12-31 left it.) */
    const own = kind === 'channel' ? { mine: null, read: null, tldr: null } : null;
    const under = (list, { ruled, ...o } = {}) => {
      const before = list.map(([id, hm, verdict, asked]) => ({ [k]: fact(id, at(hm)), verdict: verdict || null, asked: asked || null, missed: null, ...own }));
      const r = N.merge(null, Object.assign(make(), NEXT(make, 'n', '11:10'), { verdict: OWN(at('11:10')), before }, o));
      return ruled ? N.merge(Object.assign(r, { ruled }), {}) : r;
    };
    const row = (r) => { const x = N.rowRecord(r); return x === r ? 'its own' : [x[k].id, (x.verdict || {}).asks, idsBefore(x)]; };
    const ask = ['a', '10:00', YES(at('10:00'))], fyi = ['f', '10:30', VD(at('10:30'), { kind: 'fyi' })], fresh = ['x', '10:40', null];
    assert.deepStrictEqual(row(under([ask])), ['a', true, []], kind);
    assert.deepStrictEqual(row(under([fresh, ask])), ['x', undefined, ['a']], `${kind}: not judged yet`);
    // an FYI takes a mention out, and leaves a one-to-one up
    assert.deepStrictEqual(row(under([fyi, ask])), kind === 'oneOnOne' ? ['f', false, ['a']] : ['a', true, []], kind);
    const thanks = (asked) => ['t', '10:30', VD(at('10:30')), asked];
    assert.strictEqual(row(under([thanks()])), 'its own', `${kind}: a thanks`);
    // one that asks nothing is up while an ask from before it waits, but for one that is up by itself
    assert.deepStrictEqual(row(under([thanks(at('10:00'))])), ['t', false, []], `${kind}: a thanks, and an ask before it`);
    assert.strictEqual(row(under([thanks(at('10:00'))], { cleared: at('10:00') })), 'its own', `${kind}: that ask cleared`);
    assert.deepStrictEqual(row(under([thanks(at('10:00')), ask])), ['a', true, []], `${kind}: the ask itself`);
    assert.strictEqual(row(under([])), 'its own', `${kind}: nothing before it`);
    // the message up by itself: his Needs me, a question, a verdict that isn't a sure no, or none
    for (const o of [{ held: at('11:10') }, { verdict: OWN(at('11:10'), { question: true }) }, { ruled: RULED(at('11:10')), verdict: YES(at('11:10')) }, { ruled: RULED(at('11:10')), verdict: UNSURE(at('11:10')) }, { verdict: VD(at('11:10'), { question: true }) }, { verdict: null }]) {
      assert.strictEqual(row(under([ask], o)), 'its own', `${kind}: ${JSON.stringify(o)}`);
    }
    // let go as the model is sure of it: a thanks, or a mention by any kind
    assert.deepStrictEqual([VD(at('11:10')), FYI(at('11:10'))].map((verdict) => row(under([ask], { verdict }))), [['a', true, []], kind === 'oneOnOne' ? 'its own' : ['a', true, []]], kind);
    // let go once, and judged again to be another sure no; or with no verdict of its own any more, as a later message,
    // since deleted, had taken it, or with one of another shape, which is none
    for (const verdict of [VD(at('11:10'), { kind: 'passing' }), VD(at('11:20')), YES(at('11:20')), null, YES(at('11:10'), { by: 'another' })]) {
      assert.deepStrictEqual(row(under([ask], { ruled: RULED(at('11:10')), verdict })), ['a', true, []], `${kind}: ${JSON.stringify(verdict)}`);
    }
    for (const o of [{ cleared: at('10:00') }, { done: at('10:00') }]) assert.strictEqual(row(under([ask], o)), 'its own', `${kind}: ${JSON.stringify(o)}`);
    assert.deepStrictEqual(row(under([ask], { mine: at('10:20') })), kind === 'channel' ? ['a', true, []] : 'its own', `${kind}: his own message, which in a channel is of another thread`);
  }
});

test('judgedShort: an ask that has the row again, last judged by a run that had not read the message let go after it', () => {
  for (const make of SLOT.keys()) {
    const kind = make().kind, slot = SLOT.get(make), ask = (to) => YES(at('11:00'), { to });
    /** Of an ask at 11:00 with `verdict` and a message at 11:10 let go by `no`, in a channel in the ask's thread or in
     *  `postId`'s. */
    const of = (verdict, no = VD(at('11:10')), postId = 'p') => {
      const next = { [slot]: fact('n', at('11:10'), kind === 'channel' ? { postId } : null) };
      const r = [NEXT(make, 'n', '11:10', next), { verdict: no }].reduce(N.merge, make({ verdict })), row = N.rowRecord(r);
      assert.strictEqual(row[slot].time, at('11:00'), `${kind}: the ask has the row`);
      return [N.judgedShort(r, row), N.judgedShort(r, r)];
    };
    assert.deepStrictEqual(of(ask(at('11:00'))), [true, false], kind);
    assert.deepStrictEqual(of(ask(at('11:10'))), [false, false], `${kind}: it had read that one`);
    assert.deepStrictEqual(of(YES(at('11:00'))), [false, false], `${kind}: an older build's, which doesn't say how far it read`);
    assert.deepStrictEqual(of(YES(at('11:00'), { to: at('11:00'), by: 'another' })), [false, false], `${kind}: a verdict of another shape`);
    assert.deepStrictEqual(of(null), [false, false], `${kind}: not judged yet`);
    assert.deepStrictEqual(of(ask(at('11:00')), OWN(at('11:10'))), [false, false], `${kind}: an invite, by his own rule`);
    assert.deepStrictEqual(of(ask(at('11:00')), VD(at('11:10')), 'n'), [kind !== 'channel', false], `${kind}: in another thread`);
  }
});

test("doneAt: what his own rule let go, and a message after it, aren't over by being read while an ask from before them waits", () => {
  for (const make of SLOT.keys()) {
    const kind = make().kind, done = (r) => N.doneAt(r, N.reasonOf(r, ON));
    // a message at 11:00, an invite at 11:10 that his rule let go, and one more at 11:20 that the model is unsure of
    const play = (verdict) => {
      const invite = [NEXT(make, 'n', '11:10', { asked: at('11:10'), read: at('11:10') }), { verdict: OWN(at('11:10')) }].reduce(N.merge, make({ verdict }));
      return [invite, [NEXT(make, 'o', '11:20', { read: at('11:20') }), { verdict: UNSURE(at('11:20')) }].reduce(N.merge, invite)];
    };
    const [invite, after] = play(YES(at('11:00')));
    assert.deepStrictEqual([done(invite), done(N.rowRecord(invite)), done(after)], [null, null, null], kind);
    assert.deepStrictEqual([invite, after].map((r) => done(N.merge(r, { cleared: at('11:00') }))), [at('11:10'), at('11:20')], `${kind}: cleared`);
    const answer = kind === 'channel' ? { before: invite.before.map((e) => Object.assign({}, e, { mine: at('11:05') })) } : { mine: at('11:05') };
    assert.strictEqual(done(N.merge(invite, answer)), at('11:10'), `${kind}: answered`);
    assert.deepStrictEqual(play(VD(at('11:00'), { kind: 'fyi' })).map(done), [at('11:10'), at('11:20')], `${kind}: nothing asked`);
  }
  // with none let go, his answer anywhere in a channel is one to all before it there
  const none = [NEXT(CHANNEL, 'o', '11:20', { read: at('11:20') }), { verdict: UNSURE(at('11:20')) }, { mine: at('11:15') }].reduce(N.merge, CHANNEL({ verdict: YES(at('11:00')) }));
  assert.strictEqual(N.doneAt(none, N.reasonOf(none, ON)), at('11:20'));
});

test("doneAt: one from before that he has read isn't over while an ask from before it waits, known by its question or its verdict, however far down", () => {
  for (const make of SLOT.keys()) {
    const k = SLOT.get(make), kind = make().kind, own = kind === 'channel' ? { mine: null, read: at('11:10'), tldr: null } : null;
    const it = (id, hm, o) => ({ [k]: fact(id, at(hm)), verdict: UNSURE(at(hm)), asked: null, missed: null, ...own, ...o });
    /** How far the row is over, with these before an invite that his rule let go, all of it read. */
    const done = (list, o) => {
      const r = N.merge(N.merge(make({ [k]: null }), NEXT(make, 'n', '11:10')), Object.assign({ verdict: OWN(at('11:10')), read: at('11:10'), before: [it('x', '11:08'), ...list] }, o));
      const row = N.rowRecord(r);
      assert.strictEqual(row[k].id, 'x', kind);
      return N.doneAt(row, N.reasonOf(row, ON));
    };
    const asks = it('q', '11:02', { asked: at('11:02'), verdict: null }), judged = it('q', '11:02', { verdict: YES(at('11:02')) }), plain = it('y', '11:06');
    assert.deepStrictEqual([done([]), done([plain]), done([asks]), done([judged]), done([plain, asks])], [at('11:08'), at('11:08'), null, null, null], kind);
    // what one of them had kept of an ask before it, answered or cleared since
    const kept = (o) => it('y', '11:06', { asked: at('11:02'), ...o });
    assert.strictEqual(done([kept()]), null, kind);
    assert.strictEqual(kind === 'channel' ? done([kept({ mine: at('11:04') })]) : done([kept()], { mine: at('11:04') }), at('11:08'), `${kind}: answered`);
    assert.strictEqual(done([kept()], { cleared: at('11:04') }), at('11:08'), `${kind}: cleared`);
  }
});

test('merge: a message his own rule had let go, deleted, leaves the record as it was before it, with its verdict', () => {
  for (const make of SLOT.keys()) {
    const k = SLOT.get(make), was = make({ verdict: VD(at('11:00'), { asks: null, kind: null }) });
    const next = N.merge(was, NEXT(make, 'n', '11:10'));
    const r = N.merge(N.merge(next, { verdict: OWN(at('11:10')) }), { gone: ['n'] });
    assert.deepStrictEqual([r[k].id, r.verdict, r.before], [was[k].id, was.verdict, []], r.kind);
    // with what was before that one
    const more = [NEXT(make, 'x', '11:05'), NEXT(make, 'n', '11:10'), { verdict: OWN(at('11:10')) }, { gone: ['n'] }].reduce(N.merge, was);
    assert.deepStrictEqual([more[k].id, idsBefore(more)], ['x', [was[k].id]], r.kind);
    const alone = N.merge(make({ verdict: OWN(at('11:00')) }), { gone: [was[k].id] });
    assert.deepStrictEqual([alone[k], 'before' in alone], [null, false], `${r.kind}: nothing before it`);
    // one no rule let go takes the row out with it, as before this
    assert.strictEqual(N.merge(next, { gone: ['n'] })[k], null, `${r.kind}: not let go`);
  }
});

test("a channel's message that his own rule let go is answered in its own thread too, and that answers nothing else", () => {
  const aside = (hm) => ({ aside: { id: 'n', mine: at(hm) } }), own = { verdict: OWN(at('11:10')) };
  const top = N.merge(CHANNEL({ verdict: YES(at('11:00')) }), NEXT(CHANNEL, 'n', '11:10'));
  const r = [own, aside('11:20')].reduce(N.merge, top);
  assert.deepStrictEqual([N.reasonOf(r, ON), N.rowRecord(r).mention.id, r.asked], [null, 'p', at('11:00')]);
  assert.strictEqual(N.reasonOf([own, aside('11:05')].reduce(N.merge, top), ON).message.id, 'n', 'he wrote there, but before it');
  const next = N.merge(r, NEXT(CHANNEL, 'o', '11:15'));
  assert.deepStrictEqual([N.reasonOf(next, ON).message.id, idsBefore(next)], ['o', ['p']], 'one found since, in another thread');
  assert.deepStrictEqual([next.aside, 'aside' in N.merge(top, { read: at('11:20') })], [r.aside, false], 'kept; and no key without it');
  // one from before that his rule had let go too, and that he said Needs me for
  const held = [NEXT(CHANNEL, 'n', '11:10'), own, aside('11:20')].reduce(N.merge, CHANNEL({ verdict: OWN(at('11:00')), held: at('11:00') }));
  assert.strictEqual(N.rowRecord(held).mention.id, 'p', 'his Needs me');
  // each that he did with it is kept, and none goes back; with another message, all is new
  assert.deepStrictEqual(N.merge(r, aside('11:20')), r, 'a put that changes nothing');
  const more = [{ cleared: at('11:30') }, { done: at('11:10') }].reduce((x, o) => N.merge(x, { aside: { id: 'n', ...o } }), r), all = { id: 'n', mine: at('11:20'), cleared: at('11:30'), done: at('11:10') };
  assert.deepStrictEqual(more.aside, all);
  for (const o of [{ mine: at('11:15') }, { cleared: at('11:10') }, { done: at('11:00') }]) assert.deepStrictEqual(N.merge(more, { aside: { id: 'n', ...o } }).aside, all, JSON.stringify(o));
  assert.deepStrictEqual(N.merge(more, { aside: { id: 'o', done: at('11:15') } }).aside, { id: 'o', done: at('11:15') });
  // the next message comes after how far he had answered what was before that one, whatever was noted with that one itself
  const answered = (mine, its) => N.merge(Object.assign({}, r, { mine }, { before: r.before.map((e) => Object.assign({}, e, { mine: its })) }), NEXT(CHANNEL, 'o', '11:40')).mine;
  assert.deepStrictEqual([answered(null, at('11:20')), answered(at('11:30'), at('11:20')), answered(at('11:30'), null)], [at('11:20'), at('11:20'), null]);
  // of two before that one, an ask that he has cleared since, and a later message, which still waits: it goes on from that
  const two = [NEXT(CHANNEL, 'n', '11:10', { mine: at('11:05') }), { cleared: at('11:00') }, NEXT(CHANNEL, 'o', '11:20'), { verdict: OWN(at('11:20')) }].reduce(N.merge, CHANNEL({ verdict: YES(at('11:00')) }));
  assert.deepStrictEqual([idsBefore(two), waiting(two), N.merge(two, NEXT(CHANNEL, 'u', '11:30')).mine], [['n', 'p'], ['n'], at('11:05')]);
});

test('merge: a channel keeps how far he had written by the time of each message, so that an ask from before that, found again or judged only then, waits with none', () => {
  const own = { verdict: OWN(at('11:20')) }, q = (o) => NEXT(CHANNEL, 'q', '11:10', { asked: at('11:10'), ...o });
  // two from before one that is let go: the newer, an ask, answered in its thread; the older still waits, and the next one
  // goes on from that
  const under = [q(), NEXT(CHANNEL, 'n', '11:20'), own].reduce(N.merge, CHANNEL());
  const answered = N.merge(under, { before: under.before.map((e) => (e.mention.id === 'q' ? Object.assign({}, e, { mine: at('11:30') }) : e)) });
  const next = N.merge(answered, NEXT(CHANNEL, 'o', '11:40'));
  assert.deepStrictEqual([next.mine, next.wrote, next.asked], [null, at('11:30'), null]);
  const again = [q(), { verdict: YES(at('11:10')) }], since = NEXT(CHANNEL, 's', '11:35', { asked: at('11:35') });
  for (const put of again) assert.strictEqual(N.merge(next, put).asked, null, JSON.stringify(put));
  for (const put of [since, { verdict: YES(at('11:35')) }]) assert.strictEqual(N.merge(next, put).asked, at('11:35'), 'one from after he wrote does wait with it');
  // the same once that one, judged, is from before too, under one more that is let go, and for the next in that one's place
  const lower = [{ verdict: UNSURE(at('11:40')) }, NEXT(CHANNEL, 't', '11:50'), { verdict: OWN(at('11:50')) }].reduce(N.merge, next), after = N.merge(lower, NEXT(CHANNEL, 'u', '11:55'));
  assert.deepStrictEqual([idsBefore(lower), lower.before[0].wrote, after.wrote], [['o', 'q', 'p'], at('11:30'), at('11:30')]);
  for (const put of [...again, NEXT(CHANNEL, 'r', '11:30', { asked: at('11:30') })]) {
    assert.deepStrictEqual([N.merge(lower, put).before[0].asked, N.merge(after, put).asked], [null, null], JSON.stringify(put));
  }
  assert.deepStrictEqual([N.merge(lower, since).before[0].asked, N.merge(lower, since).asked, N.merge(after, since).asked], [at('11:35'), at('11:35'), at('11:35')]);
  // its own ask waits, however far he had written by the time it was found
  const late = N.merge(answered, NEXT(CHANNEL, 'o', '11:25', { asked: at('11:25') }));
  assert.deepStrictEqual([late.asked, N.merge(late, NEXT(CHANNEL, 'o', '11:25', { asked: at('11:25') })).asked], [at('11:25'), at('11:25')]);
  // one from before that is found late has it from the newest there is: the record's own, or under one let go, the first of
  // those before it; with none, he wrote only in that one's thread
  const wrote = (r, hm) => N.merge(r, NEXT(CHANNEL, 'z', hm)).before.find((e) => e.mention.id === 'z').wrote;
  const alone = [NEXT(CHANNEL, 'n', '11:20', { kind: 'channel', mine: at('11:15') }), own].reduce(N.merge, null);
  assert.deepStrictEqual([wrote(N.merge(CHANNEL(), NEXT(CHANNEL, 'n', '11:20', { mine: at('11:15') })), '11:18'), wrote(answered, '11:15'), wrote(alone, '11:18')], [at('11:15'), at('11:30'), null]);
});

test("asideFor: what he does with a channel's message that his own rule let go is for that one alone; with any other, for all before it", () => {
  const when = at('11:00'), change = { cleared: when }, own = { verdict: OWN(when) };
  assert.deepStrictEqual(N.asideFor(CHANNEL(own), when, change), { aside: { id: 'p', cleared: when } });
  for (const [told, r, time] of [["a chat's", MEN(own), when], ['one it did not let go', CHANNEL(), when], ['his Needs me', CHANNEL({ ...own, held: when }), when],
    ['one before the one it has now', Object.assign(CHANNEL(own), { ruled: RULED(at('10:00'), when) }), at('10:00')], ['deleted', CHANNEL({ ...own, mention: null }), when]]) {
    assert.strictEqual(N.asideFor(r, time, change), change, told);
  }
});

test('countsOf: how a row left whose message his own rule had let go, which in a channel he answered, cleared or read alone', () => {
  const r = CHANNEL({ verdict: OWN(at('11:00')) }), rows = N.rowsOf([r], Object.assign({ fold: true }, ON));
  for (const [k, how] of [['mine', 'answered'], ['cleared', 'cleared'], ['done', 'read']]) {
    const left = (id) => N.countsOf(rows, [], new Map([[r.key, N.merge(r, { aside: { id, [k]: at('11:00') } })]]), { on: true }).map(([name]) => name);
    assert.deepStrictEqual([left('p'), left('another')], [[`teams.channelMention.${how}.fold`], []], k);
  }
});

test("countsOf: how a row left that later messages have replaced: with none let go, by what he did in the channel; under one his own rule let go, by what he did with its own", () => {
  const drawn = N.rowsOf([CHANNEL()], Object.assign({ fold: true }, ON)), next = N.merge(CHANNEL(), NEXT(CHANNEL, 'n', '11:10'));
  const left = (r, o) => N.countsOf(drawn, [], new Map([[r.key, N.merge(r, o)]]), { on: true }).map(([name]) => name);
  const its = (r, id, mine) => ({ before: r.before.map((e) => (e.mention.id === id ? { ...e, mine } : e)) }), how = ['teams.channelMention.answered.up'];
  assert.deepStrictEqual([left(next, { mine: at('11:20') }), left(next, its(next, 'p', at('11:20')))], [how, []], 'none let go');
  const under = [NEXT(CHANNEL, 'o', '11:20'), { verdict: OWN(at('11:20')) }].reduce(N.merge, next);
  assert.deepStrictEqual(['p', 'n'].map((id) => left(under, its(under, id, at('11:30')))), [how, []], 'under one let go, the second before it');
});

test("mentionOver: under a message that his own rule let go, a channel's mention from before it is over as it is when the record goes by it", () => {
  const top = N.merge(CHANNEL({ verdict: YES(at('11:00')) }), NEXT(CHANNEL, 'n', '11:10')), was = { id: 'p', time: at('11:00') }, its = { id: 'n', time: at('11:10') };
  const own = N.merge(top, { verdict: OWN(at('11:10')) }), does = (r, o) => N.merge(r, { before: r.before.map((e) => Object.assign({}, e, o)) });
  const over = (r) => [was, its].map((flag) => N.mentionOver(r, flag));
  assert.deepStrictEqual(over(own), [false, false]);
  for (const o of [{ mine: at('11:05') }, { read: at('11:00') }]) {
    assert.deepStrictEqual([over(does(own, o)), over(does(top, o))], [[true, false], [false, false]], `${JSON.stringify(o)}; and with none let go, as without \`before\``);
  }
  for (const o of [{ mine: at('10:55') }, { read: at('10:55') }]) assert.deepStrictEqual(over(does(own, o)), [false, false], JSON.stringify(o));
  assert.deepStrictEqual(over(N.merge(own, { aside: { id: 'n', mine: at('11:20') } })), [false, true], "in the other's thread");
  assert.deepStrictEqual([over(N.merge(own, { cleared: at('11:00') })), over(N.merge(own, { cleared: at('11:10') }))], [[true, false], [true, true]], 'cleared');
});

// ---- the switches of its rules (note 613)
const ONE_ONE = rec({ key: 'chat:d', kind: 'oneOnOne', id: 'd', theirs: fact('d1', at('10:00')) });
const BOTH = rec({ mention: fact('g1', at('10:00')), theirs: fact('g2', at('11:00')) });
const POST = rec({ key: 'channel:T/C', kind: 'channel', id: 'C', teamId: 'T', mention: fact('c1', at('09:00')) });
const without = (...rules) => Object.assign({}, ON, { off: new Set(rules) });

test('a rule switched off takes its rows, and only those', () => {
  const rulesOf = (o) => N.rowsOf([ONE_ONE, BOTH, POST], o).map((r) => r.rule).sort();
  assert.deepStrictEqual(rulesOf(ON), ['channelMention', 'groupMention', 'oneOnOne']);
  assert.deepStrictEqual(rulesOf(without('oneOnOne')), ['channelMention', 'groupMention']);
  assert.deepStrictEqual(rulesOf(without('groupMention')), ['channelMention', 'oneOnOne']);
  assert.deepStrictEqual(rulesOf(without('channelMention')), ['groupMention', 'oneOnOne']);
});

test('the @mentions off, every new message on: a mention counts as any new message does, until he has read it', () => {
  const every = Object.assign(without('groupMention'), { mentionsOnly: false });
  assert.deepStrictEqual(N.rowsOf([BOTH], every).map((r) => [r.rule, r.at]), [['groupNew', at('11:00')]]);
  assert.deepStrictEqual(N.rowsOf([Object.assign({}, BOTH, { read: at('11:00') })], every), []);
  assert.strictEqual(N.rowsOf([Object.assign({}, BOTH, { theirs: BOTH.mention })], every)[0].rule, 'groupNew', 'the mention itself the newest');
  // what answers the row ends the mention's too; what only read it doesn't
  const on = Object.assign({}, ON, { mentionsOnly: false });
  for (const [change, rows] of [[{ mine: at('11:30') }, []], [{ cleared: at('11:00') }, []], [{ read: at('11:30') }, ['groupMention']]]) {
    const r = Object.assign({}, BOTH, change);
    assert.deepStrictEqual([N.rowsOf([r], every), N.rowsOf([r], on).map((x) => x.rule)], [[], rows], JSON.stringify(change));
  }
});

test("rowsOf with fold: one let go is out, unless an older build, which doesn't know of that, has judged since that it asks something, or can't tell", () => {
  const its = at('11:00'), verdicts = [null, VD(its), OWN(its), YES(its), VD(its, { asks: null, kind: null })];
  const outs = (r, on) => verdicts.map((verdict) => N.rowsOf([Object.assign({}, r, { ruled: [{ time: its }], verdict })], Object.assign({ fold: true }, on))[0].fold);
  for (const make of SLOT.keys()) assert.deepStrictEqual(outs(make(), ON), [true, true, true, false, false], make().kind);
  // a group chat's newest message with every new message on, which puts no record there, too
  assert.deepStrictEqual(outs(BOTH, Object.assign(without('groupMention'), { mentionsOnly: false })), [true, true, true, false, false]);
});

test("while its @mentions are off, a group chat's row goes by its own record, not the one from before what his rule let go", () => {
  const no = { verdict: { asks: false, kind: 'yourRule', for: at('11:00'), at: at('11:05') } };
  const first = rec({ mention: fact('g1', at('10:00')), theirs: fact('g1', at('10:00')) });
  const r = N.merge(N.merge(first, { mention: fact('g2', at('11:00')), theirs: fact('g2', at('11:00')) }), no);
  const goes = (off) => N.rowRecord(r, off).mention.id;
  assert.deepStrictEqual([goes(), goes(new Set(['oneOnOne'])), goes(new Set(['groupMention']))], ['g1', 'g1', 'g2']);
  // a channel's is untouched by the group chats' switch
  const post = N.merge(N.merge(POST, { mention: fact('c2', at('11:00'), { postId: 'c2' }) }), no);
  assert.strictEqual(N.rowRecord(post, new Set(['groupMention'])).mention.id, 'c1');
});
