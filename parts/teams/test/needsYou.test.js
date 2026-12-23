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
