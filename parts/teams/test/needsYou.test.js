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

// Note 610: a verdict and Needs me on the records, and the rows that are in the fold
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

test('rowsOf with fold: a verdict on the row\'s message that is sure moves it to the fold, with its kind', () => {
  const on = Object.assign({ fold: true }, ON);
  const row = (o, opts = on) => N.rowsOf([KIM(o)], opts)[0];
  const r = row({ verdict: VD(at('11:00')) });
  assert.deepStrictEqual([r.fold, r.kind, r.at, r.rule], [true, 'thanks', at('11:00'), 'oneOnOne']);
  assert.deepStrictEqual([row({ verdict: VD(at('11:00')) }, ON).fold, row({ verdict: VD(at('11:00')) }, ON).kind], [false, null]);
  assert.deepStrictEqual([row({}).fold, row({}).kind], [false, null]);
  for (const o of [{ verdict: VD(at('11:00')), held: at('11:00') }, { verdict: VD(at('11:00'), { question: true }) },
    { verdict: VD(at('11:00'), { asks: null, kind: null }) }, { verdict: VD(at('10:00')) }, { verdict: VD(at('11:00')), fold: false }]) {
    const x = row(o, o.fold === false ? Object.assign({}, on, { fold: false }) : on);
    assert.deepStrictEqual([x.fold, x.kind], [false, null], JSON.stringify(o));
  }
  assert.strictEqual(row({ verdict: VD(at('11:00')), held: at('10:00') }).fold, true, 'held for an older message');
});

test('a one-to-one goes to the fold only for a plain thanks or ok; a mention for any kind (2026-12-24)', () => {
  const on = Object.assign({ fold: true }, ON);
  const today = dayOf(Date.parse(at('11:00')));
  const { VERDICT_KINDS } = require('../src/ahead');
  for (const kind of Object.keys(VERDICT_KINDS)) {
    const kim = KIM({ verdict: VD(at('11:00'), { kind }) }), men = MEN({ verdict: VD(at('11:00'), { kind }) });
    const room = MEN({ key: 'channel:T/C', kind: 'channel', teamId: 'T', id: 'C', verdict: VD(at('11:00'), { kind }) });
    const rows = N.rowsOf([kim, men, room], on), of = (rule) => rows.find((r) => r.rule === rule);
    const folds = kind === 'thanks';
    assert.deepStrictEqual([of('oneOnOne').fold, of('oneOnOne').kind], [folds, folds ? kind : null], kind);
    assert.deepStrictEqual([of('groupMention').fold, of('groupMention').kind, of('channelMention').fold], [true, kind, true], kind);
    // counted where it went, also once he has read it
    const counts = (r) => N.countsOf(null, N.rowsOf([r], on), new Map([[r.key, r]]), { on: true, today }).map((c) => c[0]);
    assert.deepStrictEqual(counts(kim), ['teams.oneOnOne.in', folds ? 'teams.oneOnOne.down.thanks' : 'teams.oneOnOne.up'], kind);
    assert.deepStrictEqual(counts(men), ['teams.groupMention.in', `teams.groupMention.down.${kind}`], kind);
    const left = (r) => { const done = Object.assign({}, r, { read: at('11:00'), done: at('11:00') });
      return N.countsOf(N.rowsOf([r], on), [], new Map([[r.key, done]]), { on: true, today }).map((c) => c[0]); };
    assert.deepStrictEqual([left(kim), left(men)], [[`teams.oneOnOne.read.${folds ? 'fold' : 'up'}`], ['teams.groupMention.read.fold']], kind);
    // reading it still ends it, whatever the kind
    assert.strictEqual(N.doneAt(Object.assign({}, kim, { read: at('11:00') }), { message: kim.theirs }), at('11:00'), kind);
  }
  // a thanks that came with more he hasn't read stays up; the mark says nothing of a mention
  assert.deepStrictEqual(N.rowsOf([KIM({ verdict: VD(at('11:00'), { more: true }) }), MEN({ verdict: VD(at('11:00'), { more: true }) })], on)
    .map((r) => [r.rule, r.fold]).sort(), [['groupMention', true], ['oneOnOne', false]]);
  assert.strictEqual(N.rowsOf([KIM({ verdict: VD(at('11:00'), { more: false }) })], on)[0].fold, true);
  const more = KIM({ verdict: VD(at('11:00'), { more: true }) });
  assert.deepStrictEqual(N.countsOf(null, N.rowsOf([more], on), new Map([[more.key, more]]), { on: true, today }).map((c) => c[0]), ['teams.oneOnOne.in', 'teams.oneOnOne.up']);
});

test('moreThanThanks: what else of theirs he has not read, or a link or a file in the message itself', () => {
  const say = (id, t, text, extra) => m(id, 'k', at(t), text, extra);
  const more = (list, o) => N.moreThanThanks(list, ME, Object.assign({ id: 'k2', read: null, verdict: null }, o));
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

test('pageRow of a fold row: the kind\'s words as its preview, and the time', () => {
  const x = N.rowsOf([KIM({ verdict: VD(at('11:00')) })], Object.assign({ fold: true }, ON))[0];
  const p = N.pageRow(x);
  assert.deepStrictEqual([p.fold, p.at, p.preview], [true, at('11:00'), 'a thanks or an ok']);
  const up = N.pageRow(N.rowsOf([KIM()], ON)[0]);
  assert.deepStrictEqual([up.fold, up.at, up.preview], [false, at('11:00'), 'thanks!']);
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
    const done = (o) => { const r = make(o); return N.doneAt(r, N.reasonOf(r, ON)); };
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
    ]) assert.strictEqual(done(o), null, `${kind}: ${why}`);
  }
  assert.strictEqual(N.doneAt(KIM({ read: at('11:00'), verdict: VD(at('11:00')) }), null), null, 'no row');
  const { asked: _, ...older } = KIM({ read: at('11:00'), verdict: VD(at('11:00'), { asks: true, kind: null }) });
  assert.strictEqual(N.doneAt(older, N.reasonOf(older, ON)), null, 'as a build without `asked` wrote it: its verdict asks');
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
  assert.deepStrictEqual([put(asked, VD(at('11:00'))).asked, put(asked, VD(at('11:00'), { question: true })).asked, put(asked, ask(at('11:00'))).asked],
    [at('10:00'), at('11:00'), at('11:00')], 'then one that asks nothing; one with a question; one that asks');
  assert.strictEqual(put(put(KIM(), VD(at('11:00'))), ask(at('10:00'))).asked, at('10:00'), 'judged after the later one');
  // a verdict that a build without `asked` kept, replaced here
  const { asked: _, ...older } = asked;
  assert.strictEqual(put(older, VD(at('11:00'))).asked, at('10:00'));
  assert.ok(!('asked' in put(KIM(), VD(at('11:00')))) && !('asked' in put(KIM(), ask(at('11:00'), { kind: 'thanks' }))), 'nothing asked, or no verdict this build reads: no key');
  assert.strictEqual(N.merge(put(asked, VD(at('11:00'))), { key: 'chat:k', asked: at('09:00') }).asked, at('10:00'), 'the later stays, its own verdict gone');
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
  assert.strictEqual(done({ asked: at('11:00') }), null, 'its own question: he wrote later, but not to it');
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
