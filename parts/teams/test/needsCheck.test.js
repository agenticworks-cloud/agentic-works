'use strict';
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { createNeedsStore } = require('../src/needsStore');
const { createNeedsCheck } = require('../src/needsCheck');
const NOW = Date.parse('2026-11-17T12:00:00Z');
const REC = { key: 'chat:d', kind: 'oneOnOne', id: 'd', name: 'Ben Carter', face: 'b', hidden: false,
  theirs: { id: 'm1', time: '2026-11-17T11:00:00Z', from: 'Ben Carter', text: 'Can you look?', tip: 'Can you look?' } };
/** `wrap` makes the store the check is given out of the folder's own (t.store, which the tests read). */
function setup(o = {}, wrap = (s) => s) {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'teams-check-')), 'needs');
  const store = createNeedsStore({ dir }); const views = []; const logged = [];
  const n = createNeedsCheck(Object.assign({ store: wrap(store), now: () => NOW, mentionsOnly: () => true, channelsOn: () => true,
    channelName: () => null, onView: (v) => views.push(v), log: (e) => logged.push(e) }, o));
  return { dir, store, n, views, logged, view: () => views.at(-1), other: createNeedsStore({ dir }) };
}
/** The folder with these methods throwing, as a record another build wrote, or a shape the rules don't expect, can. */
const throwing = (...names) => (s) => Object.assign({}, s, Object.fromEntries(names.map((k) => [k, () => { throw new Error(`${k}: a record another build wrote`); }])));
const ben = { user: { id: 'b', displayName: 'Ben Carter' } };
const groupChat = (id) => ({ id, chatType: 'group', topic: 'Ops', members: [], viewpoint: {},
  lastMessagePreview: { id: 'm-' + id, messageType: 'message', createdDateTime: '2026-11-17T11:00:00Z', from: ben, body: { content: 'x' } } });

test('signedIn claims the folder and starts the look-back 7 days back', () => {
  const t = setup();
  t.n.signedIn('me');
  assert.deepStrictEqual([t.store.accountId(), t.store.since()], ['me', Date.parse('2026-11-10T12:00:00Z')]);
  t.other.put(REC); t.n.render();
  assert.deepStrictEqual([t.view().count, t.view().badge], [1, { value: 1, tooltip: '1 chat needs you: Ben Carter' }]);
  assert.strictEqual(t.view().rows[0].preview, 'Can you look?');
});

test('show writes nothing, and shows the folder only when it names that account', () => {
  const t = setup();
  t.other.account('me'); t.other.start(NOW); t.other.put(REC);
  t.n.show('me');
  assert.strictEqual(t.view().count, 1);
  t.n.show('someone-else');
  assert.deepStrictEqual([t.view().count, t.store.accountId()], [0, 'me']);
});

test("a channel's row has the name the teams list gives it now, though its record keeps an older one", () => {
  const t = setup({ channelName: () => 'Acme › Ops' });
  t.n.signedIn('me');
  t.other.put({ key: 'channel:T/C', kind: 'channel', id: 'C', teamId: 'T', name: 'Acme › General', hidden: false,
    mention: { id: 'p1', postId: 'p1', time: '2026-11-17T11:00:00Z', from: 'Ben Doe', text: 'x', tip: 'x' } });
  t.n.render();
  assert.deepStrictEqual(t.view().rows.map((r) => r.name), ['Acme › Ops']);
});

test('hide keeps the records; signedOut empties the folder', () => {
  const t = setup();
  t.n.signedIn('me'); t.other.put(REC); t.n.render();
  t.n.hide();
  assert.deepStrictEqual([t.view().count, t.view().badge, t.store.records().length], [0, { value: 0, tooltip: '' }, 1]);
  t.n.signedOut();
  assert.deepStrictEqual([t.store.records().length, t.store.accountId()], [0, null]);
});

test('claim: a folder naming no account is claimed; one naming another is not', () => {
  const t = setup();
  t.n.signedIn('me'); t.other.wipe();
  assert.strictEqual(t.n.claim('me'), true);
  assert.ok(t.store.accountId() === 'me' && t.store.since() !== null);
  t.other.account('someone-else');
  assert.strictEqual(t.n.claim('me'), false);
  t.n.render();
  assert.deepStrictEqual([t.store.accountId(), t.view().count], ['someone-else', 0]);
});

test('clear covers the message its row was drawn for, and the row goes at once; one that came since, not drawn yet, is a row of its own', () => {
  const t = setup({ lineShown: () => '2026-11-17T11:50:00Z' });
  t.n.signedIn('me'); t.other.put(REC); t.n.render();
  t.n.clear('chat:d', REC.theirs.time);
  assert.deepStrictEqual([t.view().count, t.store.get('chat:d').cleared], [0, REC.theirs.time]);
  const [second, third] = ['2026-11-17T11:20:00Z', '2026-11-17T11:30:00Z'];
  t.other.put({ key: 'chat:d', theirs: fact('m2', second) }); t.n.render();
  t.other.put({ key: 'chat:d', theirs: fact('m3', third) });   // another window's poll, a moment before the click
  t.n.clear('chat:d', second);
  assert.deepStrictEqual([t.view().rows.map((r) => r.at), t.store.get('chat:d').cleared], [[third], second]);
});

test("clear covers the plain messages after a mention too, as far as the chat's own line showed them", () => {
  const [ask, plain] = ['2026-11-17T11:00:00Z', '2026-11-17T11:20:00Z'];
  for (const [shown, cleared] of [[plain, plain], ['2026-11-17T11:30:00Z', plain], ['2026-11-17T11:19:59Z', ask], [null, ask]]) {
    const asked = [];
    const t = setup({ foldOn: () => true, lineShown: (key) => { asked.push(key); return shown; } });
    const ops = (key) => ({ key, kind: 'group', id: key, name: key, hidden: false, mention: fact('g1', ask), theirs: fact('g2', plain), verdict: NO(ask) });
    t.n.signedIn('me'); t.other.put(ops('chat:one')); t.other.put(ops('chat:all')); t.n.render();
    t.n.clear('chat:one', ask); t.n.clearAll([{ key: 'chat:all', at: ask }]);
    assert.deepStrictEqual(['chat:one', 'chat:all'].map((k) => t.store.get(k).cleared), [cleared, cleared], String(shown));
    assert.deepStrictEqual(asked, ['chat:one', 'chat:all'], 'each its own line');
  }
});

test('clear with a time that is none writes nothing', () => {
  const t = setup();
  t.n.signedIn('me'); t.other.put(REC); t.n.render();
  assert.deepStrictEqual([t.n.clear('chat:d', 'soon'), t.n.clear('chat:d'), t.view().count, t.store.get('chat:d').cleared], [false, false, 1, null]);
});

test('read, answered and clear write only while the folder names the account shown', () => {
  const time = '2026-11-17T11:30:00.000Z';
  const act = (n) => { n.read('d', time); n.answered({ kind: 'chat', chatId: 'd' }, time); n.clear('chat:d', REC.theirs.time); };
  const t = setup();
  t.n.signedIn('me'); t.other.account('someone-else'); t.other.put(REC);   // another window signed in as someone else
  act(t.n);
  const theirs = t.store.get('chat:d');
  assert.deepStrictEqual([theirs.read, theirs.mine, theirs.cleared], [null, null, null], "another account's record is left alone");
  const u = setup();
  u.n.signedIn('me'); u.other.put(REC);
  act(u.n);
  const mine = u.store.get('chat:d');
  assert.deepStrictEqual([mine.read, mine.mine, mine.cleared], [time, time, REC.theirs.time], "the account shown's record: each writes");
});

test('checked: false until the first poll is over, or the folder holds a record', () => {
  const t = setup();
  t.n.signedIn('me');
  assert.strictEqual(t.view().checked, false);
  t.n.polled();
  assert.strictEqual(t.view().checked, true);
  const u = setup(); u.other.account('me'); u.other.start(NOW); u.other.put(REC); u.n.show('me');
  assert.strictEqual(u.view().checked, true);
});

test("judge: a chat's deleted last message is gone, also when the messages read leave it out", () => {
  const t = setup();
  t.n.signedIn('me');
  const ask = (id, time, text) => ({ id, time, from: 'Ben Carter', text, tip: text });
  t.other.put({ key: 'chat:g', kind: 'group', id: 'g', name: 'Ops', face: null, hidden: false, judged: '2026-11-17T11:00:00Z',
    theirs: ask('m2', '2026-11-17T11:00:00Z', 'second ask'), mention: ask('m2', '2026-11-17T11:00:00Z', 'second ask') });
  // Graph keeps the deleted message as the chat's preview, with its id and time
  const ben = { user: { id: 'b', displayName: 'Ben Carter' } };
  const chat = { id: 'g', chatType: 'group', topic: 'Ops', members: [], viewpoint: {},
    lastMessagePreview: { id: 'm2', messageType: 'message', createdDateTime: '2026-11-17T11:00:00Z', isDeleted: true, from: ben, body: { content: '' } } };
  const older = { id: 'm1', messageType: 'message', createdDateTime: '2026-11-17T10:30:00Z', from: ben, body: { content: 'first ask' },
    mentions: [{ mentioned: { user: { id: 'me' } } }] };
  t.n.judge(chat, [older], 'me', () => true);
  const r = t.store.get('chat:g');
  assert.deepStrictEqual([r.mention.id, r.theirs.id, r.gone], ['m1', 'm1', ['m2']]);
});

test("checked: after a lost sign-in or Sign Out, the next sign-in shows Checking… until its first poll is over", () => {
  const t = setup();
  t.n.signedIn('me'); t.n.polled();
  t.n.hide(); t.n.show('me');
  assert.strictEqual(t.view().checked, false);
});

test("render: a throw is logged, and the view stays as it is (the part's start, every poll and change run it)", () => {
  const t = setup({}, throwing('records'));
  assert.doesNotThrow(() => t.n.render());
  assert.deepStrictEqual([t.logged.length, t.views.length], [1, 0]);
});

test('fromList: a chat that throws is logged, and the others are still recorded and read', () => {
  const t = setup({}, (s) => Object.assign({}, s, { get: (key) => { if (key === 'chat:bad') throw new Error('a record another build wrote'); return s.get(key); } }));
  t.n.signedIn('me');
  let toRead;
  assert.doesNotThrow(() => { toRead = t.n.fromList([groupChat('bad'), groupChat('good')], 'me', () => true); });
  assert.deepStrictEqual([toRead.map((c) => c.id), t.logged.length, !!t.store.get('chat:good')], [['good'], 1, true]);
});

test('judge and mention: a throw is logged and goes no further (a chat poll, the channel pass)', () => {
  const t = setup({}, throwing('since'));
  t.n.signedIn('me');
  const message = { id: 'p', messageType: 'message', createdDateTime: '2026-11-17T11:00:00Z', from: ben, body: { content: '@Sean' }, mentions: [{ mentioned: { user: { id: 'me' } } }] };
  assert.doesNotThrow(() => t.n.judge(groupChat('g'), [message], 'me', () => true));
  assert.doesNotThrow(() => t.n.mention({ teamId: 'T', channelId: 'C', message, replyToId: null }, 'me', () => true));
  assert.strictEqual(t.logged.length, 2);
});

test('channelsToCheck: a throw is logged, and there is nothing to check (the channel pass ends after its scan)', () => {
  const t = setup({}, throwing('records'));
  let toCheck;
  assert.doesNotThrow(() => { toCheck = t.n.channelsToCheck(); });
  assert.deepStrictEqual([toCheck, t.logged.length], [[], 1]);
});

test('a write the folder refuses is logged and goes no further', { skip: process.getuid && process.getuid() === 0 }, () => {
  const t = setup();
  t.n.signedIn('me'); t.other.put(REC); t.n.render();
  fs.chmodSync(t.dir, 0o500);
  try { t.n.clear('chat:d', REC.theirs.time); } finally { fs.chmodSync(t.dir, 0o700); }
  assert.strictEqual(t.logged.length, 1);
});

// ---- Needs you, ahead (note 630): which rows want a TL;DR, and keeping one
const TL = (to, lines = ['L1']) => ({ lines, count: 1, unit: 'message', to, at: '2026-11-17T12:00:00.000Z' });
const fact = (id, time, o) => Object.assign({ id, time, from: 'Ben Carter', text: 'x', tip: 'x' }, o);
const marked = (s) => s.split('SECRET').join('[secret hidden: x]');

test("tldrWanted: this account's rows with no TL;DR, or one older than their newest message, newest message first", () => {
  // the switch (off here, by default) is the pass's to ask: the rows are read as if it were on, so a fresh TL;DR is
  // never wanted. A channel's name comes from the teams list, which isn't hidden: the name handed on is.
  const t = setup({ hideSecrets: marked, channelName: (teamId, id) => (id === 'C' ? 'Acme › General SECRET' : null) });
  t.n.signedIn('me');
  t.other.put({ key: 'chat:d', kind: 'oneOnOne', id: 'd', name: 'Ben Carter', hidden: false, theirs: fact('d1', '2026-11-17T11:00:00Z') });
  // kept by its 10:00 mention, newest by Ben's 11:30 message, which its TL;DR doesn't reach
  t.other.put({ key: 'chat:g', kind: 'group', id: 'g', name: 'Ops', hidden: false, mention: fact('g1', '2026-11-17T10:00:00Z'),
    theirs: fact('g2', '2026-11-17T11:30:00Z'), tldr: TL('2026-11-17T10:00:00Z') });
  t.other.put({ key: 'chat:k', kind: 'oneOnOne', id: 'k', name: 'Kim Lee', hidden: false, theirs: fact('k1', '2026-11-17T11:45:00Z'),
    tldr: TL('2026-11-17T11:45:00Z') });
  t.other.put({ key: 'channel:T/C', kind: 'channel', id: 'C', teamId: 'T', name: 'General', hidden: false,
    mention: fact('p1', '2026-11-17T09:00:00Z', { postId: 'p0' }) });
  const got = t.n.tldrWanted();
  assert.deepStrictEqual(got.map((i) => [i.key, i.through, i.name, i.kind]), [
    ['chat:d', 'd1', 'Ben Carter', 'oneOnOne'], ['channel:T/C', 'p1', 'Acme › General [secret hidden: x]', 'channel'],
    ['chat:g', 'g2', 'Ops', 'group']]);
  assert.strictEqual(got[1].record.mention.postId, 'p0', "the channel's record, for the post its mention is in");
  const u = setup();
  u.n.signedIn('me'); u.other.account('someone-else'); u.other.put(REC);   // another window signed in as someone else
  assert.deepStrictEqual(u.n.tldrWanted(), []);
});

test('keepTldr keeps the TL;DR, each line hidden, only while alive() and the folder is the account shown; the row shows it at once', () => {
  const tl = { lines: ['Ben asks for the SECRET.', 'The deploy moved.'], count: 2, unit: 'message', to: REC.theirs.time, at: '2026-11-17T12:00:00.000Z' };
  const t = setup({ hideSecrets: marked, tldrOn: () => true });
  t.n.signedIn('me'); t.other.put(REC); t.n.render();
  assert.strictEqual(t.n.keepTldr('chat:d', tl, () => false), false, 'not alive: says it kept nothing');
  assert.ok(!('tldr' in t.store.get('chat:d')), 'not alive: nothing kept');
  assert.strictEqual(t.n.keepTldr('chat:d', tl, () => true), true, 'says it kept it');
  assert.deepStrictEqual(t.store.get('chat:d').tldr, { lines: ['Ben asks for the [secret hidden: x].', 'The deploy moved.'], count: 2,
    unit: 'message', to: REC.theirs.time, at: '2026-11-17T12:00:00.000Z' });
  assert.ok(t.view().rows[0].tooltip.startsWith('Ben asks for the [secret hidden: x].\nThe deploy moved.\n\nBen Carter · '), t.view().rows[0].tooltip);
  const u = setup({ hideSecrets: marked, tldrOn: () => true });
  u.n.signedIn('me'); u.other.account('someone-else'); u.other.put(REC);   // another window signed in as someone else
  assert.strictEqual(u.n.keepTldr('chat:d', tl, () => true), false, "another account's folder: says it kept nothing");
  assert.ok(!('tldr' in u.store.get('chat:d')), "another account's folder: nothing kept");
  const v = setup({ tldrOn: () => true });
  v.n.signedIn('me'); v.other.put(REC); v.n.hide();   // a lost sign-in: the records stay, and none shows
  assert.strictEqual(v.n.keepTldr('chat:d', tl, () => true), false, 'none shown: says it kept nothing');
  assert.ok(!('tldr' in v.store.get('chat:d')), 'none shown: nothing kept');
});

test('keepTldr says it kept nothing when the folder refuses the write, which is logged', { skip: process.getuid && process.getuid() === 0 }, () => {
  const t = setup();
  t.n.signedIn('me'); t.other.put(REC);
  fs.chmodSync(t.dir, 0o500);
  let kept;
  try { kept = t.n.keepTldr('chat:d', TL(REC.theirs.time), () => true); } finally { fs.chmodSync(t.dir, 0o700); }
  assert.deepStrictEqual([kept, t.logged.length, 'tldr' in t.store.get('chat:d')], [false, 1, false]);
});

test('render shows a fresh TL;DR on hover only while tldrOn() says so, asked at each render', () => {
  let on = false;
  const t = setup({ tldrOn: () => on });
  t.n.signedIn('me'); t.other.put(Object.assign({}, REC, { tldr: TL(REC.theirs.time, ['Ben asks you to look.']) }));
  t.n.render();
  assert.ok(t.view().rows[0].tooltip.startsWith('Ben Carter: Can you look?\n'), t.view().rows[0].tooltip);
  on = true; t.n.render();
  assert.ok(t.view().rows[0].tooltip.startsWith('Ben asks you to look.\n\nBen Carter · '), t.view().rows[0].tooltip);
});

test("render: a stored TL;DR of another shape (a window of another build wrote it) is none: the row shows today's tooltip, and nothing throws", () => {
  const t = setup({ tldrOn: () => true });
  t.n.signedIn('me');
  // its lines a string, not a list: the tooltip would throw on it, and the whole render with it
  t.other.put(Object.assign({}, REC, { tldr: Object.assign(TL(REC.theirs.time), { lines: 'Ben asks you to look.' }) }));
  t.n.render();
  assert.deepStrictEqual(t.logged, []);
  assert.ok(t.view().rows[0].tooltip.startsWith('Ben Carter: Can you look?\n'), t.view().rows[0].tooltip);
  assert.strictEqual(t.view().drawn[0].tldr, null);
});

test("render hands on the rows it drew, as made, for the list of what needs him (note 630); none while the folder isn't the account shown", () => {
  const t = setup({ tldrOn: () => true });
  const tldr = TL(REC.theirs.time, ['Ben asks you to look.']);
  t.n.signedIn('me'); t.other.put(Object.assign({}, REC, { tldr }));
  t.n.render();
  assert.deepStrictEqual(t.view().drawn.map((r) => [r.key, r.ref, r.name, r.message.id, r.tldr]), [['chat:d', { kind: 'chat', id: 'd' }, 'Ben Carter', 'm1', tldr]]);
  t.n.clear('chat:d', REC.theirs.time);
  assert.deepStrictEqual(t.view().drawn, [], 'this account\'s, and nothing needs him');
  t.n.show('someone-else');
  assert.strictEqual(t.view().drawn, null);
  t.n.hide();
  assert.strictEqual(t.view().drawn, null, 'signed out');
});

// ---- Not for you (note 610): the fold, what is wanted and kept, Needs me, Clear all and the counts
const { createCounts, dayOf } = require('../src/counts');
const KIM = { key: 'chat:k', kind: 'oneOnOne', id: 'k', name: 'Kim Lee', face: 'k', hidden: false,
  theirs: { id: 'k1', time: '2026-11-17T11:30:00Z', from: 'Kim Lee', text: 'Thanks!', tip: 'Thanks!' } };
const NO = (forTime, kind = 'thanks') => ({ asks: false, kind, for: forTime, at: '2026-11-17T11:40:00.000Z' });
const mkCounts = () => createCounts({ dir: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'teams-counts-')), 'counts'), now: () => NOW });

test('the fold: with foldOn a sure no is in `folded`, not in rows, the count or the badge; without it she is up', () => {
  let on = true;
  const t = setup({ foldOn: () => on });
  t.n.signedIn('me');
  t.other.put(REC); t.other.put(Object.assign({}, KIM, { verdict: NO(KIM.theirs.time) }));
  t.n.render();
  const v = t.view();
  assert.deepStrictEqual([v.rows.map((r) => r.key), v.folded.map((r) => [r.key, r.fold, r.preview]), v.count, v.badge.value, v.drawn.length],
    [['chat:d'], [['chat:k', true, 'a thanks or an ok']], 1, 1, 2]);
  on = false; t.n.render();
  assert.deepStrictEqual([t.view().rows.map((r) => r.key), t.view().folded, t.view().count, t.view().badge.value], [['chat:k', 'chat:d'], [], 2, 2]);
});

test('the fold: Clear all leaves a one-to-one that an FYI keeps up, and clears one that a thanks folded', () => {
  const t = setup({ foldOn: () => true });
  t.n.signedIn('me');
  const bens = Object.assign({}, KIM, { key: 'chat:b', id: 'b', name: 'Ben Doe' });
  t.other.put(Object.assign({}, KIM, { verdict: NO(KIM.theirs.time, 'fyi') })); t.other.put(Object.assign({}, bens, { verdict: NO(KIM.theirs.time) }));
  t.n.render();
  assert.deepStrictEqual([t.view().rows.map((r) => [r.key, r.preview]), t.view().folded.map((r) => r.key), t.view().badge.value], [[['chat:k', 'Thanks!']], ['chat:b'], 1]);
  assert.deepStrictEqual(t.n.clearAll([{ key: 'chat:k', at: KIM.theirs.time }, { key: 'chat:b', at: KIM.theirs.time }]), ['chat:b']);
  assert.deepStrictEqual([t.view().rows.map((r) => r.key), t.view().folded], [['chat:k'], []]);
  // read: it leaves, as before
  t.n.read('k', KIM.theirs.time);
  assert.deepStrictEqual([t.view().rows, t.view().badge.value], [[], 0]);
});

test('tldrWanted: a talk is talk: true and after what puts rows there; kind, reasonId, at and rule', () => {
  const t = setup();
  t.n.signedIn('me');
  // a group kept by Ben's mention; its TL;DR reaches the mention but not Kim's newer message
  t.other.put({ key: 'chat:g', kind: 'group', id: 'g', name: 'Ops', hidden: false, mention: fact('g1', '2026-11-17T10:00:00Z'),
    theirs: fact('g2', '2026-11-17T11:30:00Z', { from: 'Kim Lee' }), tldr: TL('2026-11-17T10:00:00Z') });
  t.other.put({ key: 'chat:m', kind: 'group', id: 'm', name: 'Standup', meeting: true, hidden: false, mention: fact('m1', '2026-11-17T09:00:00Z'),
    theirs: fact('m1', '2026-11-17T09:00:00Z') });
  t.other.put({ key: 'chat:d', kind: 'oneOnOne', id: 'd', name: 'Ben Carter', hidden: false, theirs: fact('d1', '2026-11-17T11:00:00Z') });
  const got = t.n.tldrWanted();
  assert.deepStrictEqual(got.map((i) => [i.key, i.talk, i.kind, i.reasonId, i.at, i.rule, i.through]), [
    ['chat:d', false, 'oneOnOne', 'd1', '2026-11-17T11:00:00Z', 'oneOnOne', 'd1'],
    ['chat:m', false, 'meeting', 'm1', '2026-11-17T09:00:00Z', 'groupMention', 'm1'],
    ['chat:g', true, 'group', 'g1', '2026-11-17T10:00:00Z', 'groupMention', 'g2']]);
});

test('tldrWanted, with foldOn: a row with no verdict on its message is wanted, as a run for it, also when its TL;DR reaches the newest; off, or judged, not', () => {
  let on = true;
  const t = setup({ foldOn: () => on });
  t.n.signedIn('me');
  // Kim's k1 put the row there, and its run read her k2 too, which the next poll made the row's message: its TL;DR
  // reaches k2, and its verdict is on k1
  const k2 = fact('k2', '2026-11-17T11:45:00Z', { from: 'Kim Lee' });
  t.other.put(Object.assign({}, KIM, { theirs: k2, tldr: TL(k2.time), verdict: NO(KIM.theirs.time) }));
  // a group's talk after its mention, which has no verdict either: still talk's
  t.other.put({ key: 'chat:g', kind: 'group', id: 'g', name: 'Ops', hidden: false, mention: fact('g1', '2026-11-17T10:00:00Z'),
    theirs: fact('g2', '2026-11-17T11:30:00Z'), tldr: TL('2026-11-17T10:00:00Z') });
  assert.deepStrictEqual(t.n.tldrWanted().map((i) => [i.key, i.talk, i.through, i.reasonId, i.at]),
    [['chat:k', false, 'k2', 'k2', k2.time], ['chat:g', true, 'g2', 'g1', '2026-11-17T10:00:00Z']]);
  on = false;
  assert.deepStrictEqual(t.n.tldrWanted().map((i) => i.key), ['chat:g'], "the filter off: today's list");
  on = true;
  t.other.put({ key: 'chat:k', verdict: NO(k2.time) });
  assert.deepStrictEqual(t.n.tldrWanted().map((i) => i.key), ['chat:g'], 'a verdict on its message: not wanted');
});

test('keepTldr(…, verdict) keeps it with the TL;DR; a second check writing held meanwhile: both kept, the row is up', () => {
  const t = setup({ foldOn: () => true });
  t.n.signedIn('me'); t.other.put(KIM); t.n.render();
  const verdict = NO(KIM.theirs.time);
  t.other.put({ key: 'chat:k', held: KIM.theirs.time });   // another window's Needs me
  assert.strictEqual(t.n.keepTldr('chat:k', TL(KIM.theirs.time), () => true, verdict), true);
  const r = t.store.get('chat:k');
  assert.deepStrictEqual([r.verdict, r.held, r.tldr.to], [verdict, KIM.theirs.time, KIM.theirs.time]);
  assert.deepStrictEqual([t.view().rows.map((x) => x.key), t.view().folded], [['chat:k'], []]);
});

test('needsMe writes held and counts back for the shown at; an older at after a newer message writes nothing', () => {
  const counts = mkCounts();
  const t = setup({ foldOn: () => true, counts });
  t.n.signedIn('me'); t.other.put(Object.assign({}, KIM, { verdict: NO(KIM.theirs.time) })); t.n.render();
  assert.strictEqual(t.view().folded.length, 1);
  t.n.needsMe('chat:k', KIM.theirs.time);
  assert.deepStrictEqual([t.store.get('chat:k').held, t.view().rows.length, t.view().folded.length, counts.total('teams.oneOnOne.back')], [KIM.theirs.time, 1, 0, 1]);
  const more = mkCounts();
  const u = setup({ foldOn: () => true, counts: more });
  u.n.signedIn('me'); u.other.put(Object.assign({}, KIM, { verdict: NO(KIM.theirs.time) })); u.n.render();
  u.other.put({ key: 'chat:k', theirs: { id: 'k2', time: '2026-11-17T11:45:00Z', from: 'Kim Lee', text: 'Also', tip: 'Also' } });
  u.n.needsMe('chat:k', KIM.theirs.time);
  assert.deepStrictEqual([!!u.store.get('chat:k').held, more.total('teams.oneOnOne.back')], [false, 0]);
});

test('clearAll clears the fold rows shown, and leaves one whose message changed and one now up', () => {
  const t = setup({ foldOn: () => true });
  t.n.signedIn('me');
  const T = '2026-11-17T11:00:00Z';
  const rec = (k) => ({ key: `chat:${k}`, kind: 'oneOnOne', id: k, name: k, hidden: false, theirs: fact(`${k}1`, T, { from: k }), verdict: NO(T) });
  t.other.put(rec('a')); t.other.put(rec('b')); t.other.put(rec('c'));
  t.n.render();
  t.other.put({ key: 'chat:b', theirs: fact('b2', '2026-11-17T11:20:00Z') });   // b: a newer message
  t.other.put({ key: 'chat:c', held: T });                                      // c: now up
  t.n.clearAll([{ key: 'chat:a', at: T }, { key: 'chat:b', at: T }, { key: 'chat:c', at: T }]);
  assert.deepStrictEqual(['a', 'b', 'c'].map((k) => t.store.get(`chat:${k}`).cleared), [T, null, null]);
});

test("a fold row's counts: in on each day it is drawn, down on the day its verdict was made (Ruling 14)", () => {
  // the clock at local noon, so a day is the same in any zone (Ruling 2)
  const noon = new Date(2026, 10, 17, 12, 0).getTime();
  let clock = noon;
  const counts = createCounts({ dir: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'teams-counts-')), 'counts'), now: () => clock });
  const t = setup({ foldOn: () => true, counts, now: () => clock });
  t.n.signedIn('me');
  const sent = new Date(noon - 30 * 60000).toISOString();
  t.other.put(Object.assign({}, KIM, { theirs: Object.assign({}, KIM.theirs, { time: sent }),
    verdict: { asks: false, kind: 'thanks', for: sent, at: new Date(noon - 20 * 60000).toISOString() } }));
  t.n.render();
  clock += 86400000;
  t.n.render();
  assert.strictEqual(t.view().folded.length, 1, 'still in the fold the next day');
  const days = counts.read();
  assert.deepStrictEqual([days[dayOf(noon)], days[dayOf(clock)]],
    [{ 'teams.oneOnOne.in': 1, 'teams.oneOnOne.down.thanks': 1 }, { 'teams.oneOnOne.in': 1 }]);
});

test('two checks on one folder and one counts folder render the same rows: in is 1', () => {
  const counts = mkCounts();
  const t = setup({ counts });
  const u = createNeedsCheck({ store: createNeedsStore({ dir: t.dir }), now: () => NOW, mentionsOnly: () => true,
    channelsOn: () => true, channelName: () => null, onView: () => {}, log: () => {}, counts });
  t.n.signedIn('me'); t.other.put(REC);
  t.n.render(); u.show('me'); u.render(); t.n.render();
  assert.strictEqual(counts.total('teams.oneOnOne.in'), 1);
});

test('verdictShape takes by "claude" or "codex", or none, and refuses any other', () => {
  const { verdictShape } = require('../src/ahead');
  const v = { asks: false, kind: 'thanks', for: '2026-11-17T11:00:00Z', at: '2026-11-17T11:01:00Z' };
  for (const by of [undefined, 'claude', 'codex']) assert.strictEqual(verdictShape(by === undefined ? v : Object.assign({ by }, v)), true, String(by));
  for (const by of ['gemini', '', null, 7, true, {}]) assert.strictEqual(verdictShape(Object.assign({ by }, v)), false, JSON.stringify(by));
});

test('Needs me on a Codex-judged row counts teams.<rule>.codex.back; a record with no by counts teams.<rule>.back', () => {
  const counts = mkCounts();
  const t = setup({ foldOn: () => true, counts });
  t.n.signedIn('me'); t.other.put(Object.assign({}, KIM, { verdict: Object.assign({ by: 'codex' }, NO(KIM.theirs.time)) })); t.n.render();
  t.n.needsMe('chat:k', KIM.theirs.time);
  assert.deepStrictEqual([counts.total('teams.oneOnOne.codex.back'), counts.total('teams.oneOnOne.back')], [1, 0]);
  const plain = mkCounts();
  const u = setup({ foldOn: () => true, counts: plain });
  u.n.signedIn('me'); u.other.put(Object.assign({}, KIM, { verdict: NO(KIM.theirs.time) })); u.n.render();
  u.n.needsMe('chat:k', KIM.theirs.time);
  assert.deepStrictEqual([plain.total('teams.oneOnOne.codex.back'), plain.total('teams.oneOnOne.back')], [0, 1]);
});

// ---- One alert (note 620, "One alert"): what he has read is over unless it asks, what Clear answers, a channel's
// mention seen in its tab, and the records the conversations' own lines are drawn from
const JUDGED = (asks, forTime, o) => Object.assign({ asks, kind: asks === false ? 'thanks' : null, for: forTime, at: '2026-11-17T11:40:00.000Z' }, o);
const SENT = '2026-11-17T11:00:00Z', READ = '2026-11-17T11:45:00Z';
const oneOf = (k, verdict, o) => Object.assign({ key: `chat:${k}`, kind: 'oneOnOne', id: k, name: k, hidden: false, theirs: fact(`${k}1`, SENT), verdict }, o);
const shownKeys = (v) => [v.rows.map((r) => r.key).sort(), v.folded.map((r) => r.key).sort()];

test('what he has read goes, from Needs you and from the fold, for every window; what asks him something, or is not judged yet, stays', () => {
  const t = setup({ foldOn: () => true });
  t.n.signedIn('me');
  for (const r of [oneOf('here', JUDGED(false, SENT)), oneOf('no', JUDGED(false, SENT)), oneOf('unsure', JUDGED(null, SENT)), oneOf('asks', JUDGED(true, SENT)), oneOf('unjudged')]) t.other.put(r);
  t.n.render();
  assert.deepStrictEqual(shownKeys(t.view()), [['chat:asks', 'chat:unjudged', 'chat:unsure'], ['chat:here', 'chat:no']]);
  t.n.read('here', READ);
  assert.deepStrictEqual(shownKeys(t.view())[1], ['chat:no'], 'read in this window');
  for (const k of ['no', 'unsure', 'asks', 'unjudged']) t.other.put({ key: `chat:${k}`, read: READ });   // in another, all at once
  t.n.render();
  assert.deepStrictEqual([shownKeys(t.view()), t.view().count, t.view().badge.value], [[['chat:asks', 'chat:unjudged'], []], 2, 2]);
  assert.deepStrictEqual(['no', 'unsure', 'asks', 'unjudged'].map((k) => t.other.get(`chat:${k}`).done), [SENT, SENT, undefined, undefined]);
  // a newer message brings the conversation back
  t.other.put({ key: 'chat:unsure', theirs: fact('unsure2', '2026-11-17T11:50:00Z') }); t.n.render();
  assert.deepStrictEqual(shownKeys(t.view())[0], ['chat:asks', 'chat:unjudged', 'chat:unsure']);
});

test('a row read before it was judged goes when its verdict comes, and both are counted', () => {
  // the clock at local noon, so a day is the same in any zone (Ruling 2)
  const noon = new Date(2026, 10, 17, 12, 0).getTime(), ago = (min) => new Date(noon - min * 60000).toISOString();
  const counts = createCounts({ dir: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'teams-counts-')), 'counts'), now: () => noon });
  const t = setup({ foldOn: () => true, counts, now: () => noon });
  t.n.signedIn('me');
  t.other.put(Object.assign({}, KIM, { theirs: Object.assign({}, KIM.theirs, { time: ago(30) }), read: ago(20) })); t.n.render();
  assert.strictEqual(t.view().count, 1, 'not judged yet');
  t.n.keepTldr('chat:k', TL(ago(30)), () => true, JUDGED(false, ago(30), { at: ago(10) }));
  assert.deepStrictEqual([shownKeys(t.view()), t.store.get('chat:k').done], [[[], []], ago(30)]);
  assert.deepStrictEqual(counts.read()[dayOf(noon)], { 'teams.oneOnOne.in': 1, 'teams.oneOnOne.down.thanks': 1, 'teams.oneOnOne.read.fold': 1 });
});

test('the filter off, reading takes nothing out, as before; what left while it was on stays out', () => {
  let on = false;
  const t = setup({ foldOn: () => on });
  t.n.signedIn('me'); t.other.put(oneOf('no', JUDGED(false, SENT), { read: READ })); t.n.render();
  assert.deepStrictEqual([shownKeys(t.view())[0], 'done' in t.store.get('chat:no')], [['chat:no'], false]);
  on = true; t.n.render();
  assert.deepStrictEqual([shownKeys(t.view()), t.store.get('chat:no').done], [[[], []], SENT]);
  on = false; t.n.render();
  assert.deepStrictEqual(shownKeys(t.view()), [[], []]);
});

test('the folder refuses the write: what he has read is out of this view all the same, and it is logged', { skip: process.getuid && process.getuid() === 0 }, () => {
  const t = setup({ foldOn: () => true });
  t.n.signedIn('me'); t.other.put(oneOf('no', JUDGED(false, SENT), { read: READ })); t.other.put(oneOf('asks', JUDGED(true, SENT), { read: READ }));
  fs.chmodSync(t.dir, 0o500);
  try { t.n.render(); } finally { fs.chmodSync(t.dir, 0o700); }
  assert.deepStrictEqual([shownKeys(t.view()), t.logged.length], [[['chat:asks'], []], 1]);
});

test("another account's folder: nothing in it is taken as read", () => {
  const t = setup({ foldOn: () => true });
  t.n.signedIn('me'); t.other.account('someone-else'); t.other.put(oneOf('no', JUDGED(false, SENT), { read: READ })); t.n.render();
  assert.strictEqual('done' in t.store.get('chat:no'), false);
});

test('clear says whether it cleared, and clearAll which rows', { skip: process.getuid && process.getuid() === 0 }, () => {
  const t = setup({ foldOn: () => true });
  t.n.signedIn('me');
  t.other.put(REC); for (const k of ['a', 'b', 'c']) t.other.put(oneOf(k, JUDGED(false, SENT)));
  t.n.render();
  assert.deepStrictEqual([t.n.clear('chat:d', SENT), t.n.clear('chat:none', SENT), t.logged], [true, false, []], 'one that is there; one that is not, which is no fault');
  t.other.put({ key: 'chat:b', theirs: fact('b2', '2026-11-17T11:20:00Z') });   // b: a newer message
  assert.deepStrictEqual(t.n.clearAll(['a', 'b', 'c'].map((k) => ({ key: `chat:${k}`, at: SENT }))), ['chat:a', 'chat:c']);
  t.other.put(oneOf('e', JUDGED(false, SENT)));
  fs.chmodSync(t.dir, 0o500);
  try { assert.deepStrictEqual([t.n.clear('chat:b', SENT), t.n.clearAll([{ key: 'chat:e', at: SENT }])], [false, []], 'refused by the folder'); } finally { fs.chmodSync(t.dir, 0o700); }
  t.other.account('someone-else'); t.other.put(oneOf('e', JUDGED(false, SENT)));
  assert.deepStrictEqual([t.n.clear('chat:e', SENT), t.n.clearAll([{ key: 'chat:e', at: SENT }])], [false, []], "another account's");
});

test('marked: a chat marked read in Teams is cleared as far as that, for every window, only in the folder of the account shown', () => {
  const t = setup();
  t.n.signedIn('me'); t.other.put(REC); t.n.render();
  t.n.clear('chat:d', SENT); t.n.marked('chat:d', '2026-11-17T11:10:00Z');
  assert.strictEqual(t.store.get('chat:d').cleared, '2026-11-17T11:10:00Z');
  t.other.account('someone-else'); t.other.put(REC); t.n.marked('chat:d', '2026-11-17T11:10:00Z');
  assert.strictEqual(t.store.get('chat:d').cleared, null);
});

test("record: a conversation's record as the view was made from it, only while the folder is the account's shown", () => {
  const seen = [];
  const t = setup({ onView: () => seen.push(t.n.record('chat:d')) });
  assert.strictEqual(t.n.record('chat:d'), null, 'before the first render');
  t.n.signedIn('me'); t.other.put(REC); t.n.render();
  assert.deepStrictEqual([t.n.record('chat:d').theirs.id, t.n.record('chat:none')], ['m1', null]);
  t.n.clear('chat:d', REC.theirs.time);
  assert.strictEqual(seen.at(-1).cleared, REC.theirs.time, "the view that drops the row can draw the chat's line with it");
  t.other.account('someone-else'); t.other.put(REC); t.n.render();
  assert.strictEqual(t.n.record('chat:d'), null, "another account's");
  t.other.account('me'); t.other.put(REC); t.n.render();
  assert.strictEqual(t.n.record('chat:d').theirs.id, 'm1');
  t.n.hide();
  assert.strictEqual(t.n.record('chat:d'), null, 'signed out');
});

test('moved: the chats read further since the last render, for a window whose own list is older', () => {
  const t = setup();
  t.n.signedIn('me'); t.other.put(Object.assign({ read: SENT }, REC)); t.other.put(oneOf('two', undefined, { read: SENT })); t.n.render();
  assert.deepStrictEqual(t.view().moved, [], 'first seen: the window goes by its own list');
  for (const k of ['d', 'two']) t.other.put({ key: `chat:${k}`, read: READ });
  t.other.put(oneOf('new', undefined, { read: READ })); t.n.render();
  assert.deepStrictEqual(t.view().moved.sort((a, b) => (a.key < b.key ? -1 : 1)), [{ key: 'chat:d', read: READ }, { key: 'chat:two', read: READ }]);
  t.other.put({ key: 'chat:d', mine: READ }); t.n.render();
  assert.deepStrictEqual(t.view().moved, [], 'once');
  t.other.put(oneOf('late')); t.n.render();
  t.other.put({ key: 'chat:late', read: READ }); t.n.render();
  assert.deepStrictEqual(t.view().moved, [{ key: 'chat:late', read: READ }], 'read for the first time');
});

test('channelShown: a mention his tab shows is read, so a row that asks nothing goes; one the tab lacks stays', () => {
  const t = setup({ foldOn: () => true });
  const CH = (id, verdict) => ({ key: `channel:T/${id}`, kind: 'channel', id, teamId: 'T', name: `Acme › ${id}`, hidden: false, mention: fact(`p${id}`, SENT, { postId: 'root' }), verdict });
  t.n.signedIn('me'); t.other.put(CH('A', JUDGED(null, SENT))); t.other.put(CH('B', JUDGED(true, SENT))); t.n.render();
  const asked = [];
  const has = (yes) => (m) => { asked.push([m.id, m.postId]); return yes; };
  t.n.channelShown('channel:T/A', has(false));
  assert.deepStrictEqual([t.store.get('channel:T/A').read, asked], [null, [['pA', 'root']]], 'not among what the tab shows');
  t.n.channelShown('channel:T/A', has(true)); t.n.channelShown('channel:T/B', has(true));
  assert.deepStrictEqual([shownKeys(t.view())[0], t.store.get('channel:T/A').read, t.store.get('channel:T/B').read], [['channel:T/B'], SENT, SENT]);
  asked.length = 0;
  t.n.channelShown('channel:T/A', has(true)); t.n.channelShown('channel:T/none', has(true));
  assert.deepStrictEqual([asked, t.store.get('channel:T/none')], [[], null], 'already read, or no mention known: nothing to do');
  t.other.account('someone-else'); t.other.put(CH('A')); t.n.channelShown('channel:T/A', has(true));
  assert.strictEqual(t.store.get('channel:T/A').read, null, "another account's");
});

test('missed: an @mention a Clear had covered unseen is the row, with its question, its secrets hidden, till he clears that one; a click on the old row changes nothing', () => {
  const t = setup({ hideSecrets: marked }), hm = (time) => `2026-11-17T${time}:00Z`;
  const say = (id, time, text) => ({ id, messageType: 'message', createdDateTime: hm(time), from: ben, body: { content: text }, mentions: [{ mentioned: { user: { id: 'me' } } }] });
  const list = [say('g1', '10:00', '@Sean hi'), say('g2', '10:10', '@Sean is it up? SECRET')];
  const put = (kind) => t.other.put({ key: 'chat:' + kind, kind, id: kind, name: kind, mention: { id: 'g1', time: hm('10:00'), from: 'Ben', text: 'hi', tip: 'hi' }, cleared: hm('10:30') });
  const missed = (key, alive = true) => t.n.missed(key, hm('10:00'), list, 'me', () => alive);
  t.n.signedIn('me'); put('group'); put('oneOnOne');
  assert.deepStrictEqual([missed('chat:group', false), missed('chat:oneOnOne'), missed('chat:none'), t.n.missed('chat:group', hm('10:10'), list, 'me', () => true)], [false, false, false, false]);
  assert.deepStrictEqual([missed('chat:group'), t.view().rows.map((r) => r.at), t.store.get('chat:group').asked], [true, [hm('10:10')], hm('10:10')]);
  assert.strictEqual(t.store.get('chat:group').mention.tip, '@Sean is it up? [secret hidden: x]');
  t.n.clear('chat:group', hm('10:00'));
  assert.deepStrictEqual(t.view().rows.map((r) => r.at), [hm('10:10')]);
  t.n.clear('chat:group', hm('10:10'));
  assert.deepStrictEqual(t.view().rows, []);
});

test('mention, channelAnswered: one found only after he wrote later in the channel is a row, unless that was in its thread; an answer the pass finds to it takes it out, also one from before', () => {
  const t = setup(), key = 'channel:T/C', hm = (time) => `2026-11-17T${time}:00Z`;
  const rows = () => { t.n.render(); return t.view().rows.map((r) => r.at); };
  const found = (id, time, replyToId = null) => {
    t.n.mention({ teamId: 'T', channelId: 'C', replyToId, message: { id, messageType: 'message', createdDateTime: hm(time), from: ben, body: { content: '@Sean' } } }, 'me', () => true);
    return rows();
  };
  const answered = (id, time, alive = true) => { t.n.channelAnswered(key, id, hm(time), () => alive); return rows(); };
  t.n.signedIn('me');
  assert.deepStrictEqual([found('p1', '09:00'), answered('p1', '10:30'), 'missed' in t.store.get(key)], [[hm('09:00')], [], false]);
  assert.deepStrictEqual(found('r1', '10:00', 'p1'), [], 'in the thread he wrote in');
  assert.deepStrictEqual(found('p2', '10:10'), [hm('10:10')], 'in another');
  assert.deepStrictEqual(found('p2', '10:10'), [hm('10:10')], 'the same one, found by another window');
  assert.deepStrictEqual(found('r2', '10:20', 'p2'), [hm('10:20')], 'one more in that thread');
  assert.deepStrictEqual(answered('r2', '10:19'), [hm('10:20')], 'he wrote there, but before it');
  assert.deepStrictEqual(answered('p1', '10:40'), [hm('10:20')], 'he wrote to the one before: the check began when that was the row');
  assert.deepStrictEqual(answered('r2', '10:40', false), [hm('10:20')], "the pass isn't the window's any more");
  assert.deepStrictEqual(answered('r2', '10:20'), [], 'he wrote there since: answered, though before what he wrote elsewhere');
  assert.deepStrictEqual(found('r2', '10:20', 'p2'), [], 'found again');
  assert.deepStrictEqual(found('p3', '10:30'), [hm('10:30')], 'in a third, sent as he wrote');
  assert.deepStrictEqual(answered('p3', '10:45'), []);
  t.other.put({ key, gone: ['p3'] });
  assert.deepStrictEqual([found('p4', '10:44'), found('p5', '10:46')], [[hm('10:44')], [hm('10:46')]], 'with no mention left in the record; one sent since');
  assert.strictEqual(t.store.get(key).missed, null, 'nothing to say of one sent since');
  // a build from before this one, in another window, writes the mention its own way: that takes nothing back
  assert.deepStrictEqual([answered('p5', '10:55'), found('p6', '10:50')], [[], [hm('10:50')]]);
  t.other.put({ key, mention: { id: 'p6', time: hm('10:50'), from: 'Ben', text: '@Sean', tip: '@Sean', postId: 'p6' } });
  assert.deepStrictEqual(rows(), [hm('10:50')]);
  assert.deepStrictEqual(found('p7', '10:48'), [hm('10:50')], "an older one, found after it, isn't the record's");
  // a mark left of another mention says nothing of this one's thread
  t.other.put({ key, missed: { id: 'p0', mine: hm('10:59') } });
  assert.deepStrictEqual([rows(), found('r6', '10:52', 'p6')], [[], []]);
});

// ---- What a row was for before a message that a rule of his own words let go (note 612)
const hm = (time) => `2026-11-17T${time}:00Z`;
const KEYS = { oneOnOne: 'chat:oneOnOne', group: 'chat:group', channel: 'channel:T/C' };
/** A record whose newest message, `n` at 11:00, his own rule let go, with those of `list` ([id, time, more]) before it. */
const under = (kind, list, o) => {
  const channel = kind === 'channel', k = kind === 'oneOnOne' ? 'theirs' : 'mention', of = (id, time) => ({ [k]: fact(id, time, channel ? { postId: id } : null) });
  const before = list.map(([id, time, more]) => ({ ...of(id, hm(time)), verdict: null, asked: null, missed: null, ...(channel ? { mine: null, read: null, tldr: null } : null), ...more }));
  return { key: KEYS[kind], kind, id: channel ? 'C' : kind, ...(channel ? { teamId: 'T' } : null), name: kind, hidden: false, ...of('n', SENT), verdict: NO(SENT, 'yourRule'), before, ...o };
};
const asks = (time) => ({ verdict: JUDGED(true, hm(time)) }), unsure = (time) => ({ verdict: JUDGED(null, hm(time)) });
/** A check with the filter on and these records in its folder. */
const checked = (records, o) => { const t = setup({ foldOn: () => true, ...o }); t.n.signedIn('me'); for (const r of records) t.other.put(r); t.n.render(); return t; };
const upAt = (t) => t.view().rows.map((r) => r.at);
const beforeOf = (t, kind) => t.store.get(KEYS[kind]).before || [];

test('the filter off, a row goes by its newest message, whatever his own rule let go', () => {
  let on = true;
  const t = checked([under('group', [['a', '10:00', asks('10:00')]])], { foldOn: () => on });
  assert.deepStrictEqual(upAt(t), [hm('10:00')]);
  on = false; t.n.render();
  assert.deepStrictEqual(upAt(t), [SENT]);
});

test('a row from before, read, leaves at once, and with it the message his own rule let go', () => {
  const t = checked([under('group', [['a', '10:00', unsure('10:00')]])]);
  assert.deepStrictEqual(upAt(t), [hm('10:00')]);
  t.n.read('group', READ);
  assert.deepStrictEqual(shownKeys(t.view()), [[], []]);
  // a channel's, with an FYI between them that is in the fold again once both have gone
  const read = (time, verdict) => ({ verdict, read: hm(time) }), list = [['f', '10:30', read('10:30', NO(hm('10:30'), 'fyi'))], ['a', '10:00', read('10:00', JUDGED(null, hm('10:00')))]];
  assert.deepStrictEqual(shownKeys(checked([under('channel', list, { read: SENT })]).view()), [[], []]);
});

test("a row from before is counted by its own verdict", () => {
  const counts = mkCounts(), t = checked([under('group', [['a', '10:00']])], { counts });
  t.n.keepTldr(KEYS.group, TL(SENT), () => true, JUDGED(true, hm('10:00'), { at: new Date(NOW).toISOString() }));
  assert.deepStrictEqual([counts.total('teams.groupMention.up'), counts.total('teams.groupMention.down.yourRule')], [1, 0]);
});

test("a run for a row from before is claimed by its own message and the newest: one of its own, and one more for talk since", () => {
  const t = checked([under('group', [['a', '10:00']])]);
  assert.deepStrictEqual(t.n.tldrWanted().map((i) => [i.through, i.reasonId, i.at, i.talk]), [['a n', 'a', hm('10:00'), false]]);
  t.other.put({ key: KEYS.group, theirs: fact('w', hm('11:30')) });
  assert.deepStrictEqual(t.n.tldrWanted().map((i) => i.through), ['a w']);
});

test('judge: what the row was for before is what the folder has, also when one more came as the chat was read', () => {
  const say = (id, time) => ({ id, messageType: 'message', createdDateTime: hm(time), from: ben, body: { content: 'x' } });
  const t = checked([Object.assign({}, REC, { theirs: fact('b', hm('10:50')), before: [{ theirs: fact('a', hm('10:40')), verdict: null, asked: null, missed: null }] })]);
  t.n.judge({ id: 'd', chatType: 'oneOnOne', members: [], viewpoint: {}, lastMessagePreview: say('x', '11:00') }, ['y', 'x', 'b', 'a'].map((id, i) => say(id, ['11:05', '11:00', '10:50', '10:40'][i])), 'me', () => true);
  const r = t.store.get('chat:d');
  assert.deepStrictEqual([r.theirs.id, r.before.map((e) => e.theirs.id)], ['y', ['b', 'a']]);
});

test("a channel's mentions from before are read and answered each in its own thread", () => {
  const made = () => checked([under('channel', [['x', '10:30', unsure('10:30')], ['p', '10:00', asks('10:00')]])]);
  const t = made(), its = (k) => beforeOf(t, 'channel').map((e) => [e.mention.id, e[k]]), shows = (id) => t.n.channelShown(KEYS.channel, (m) => m.postId === id);
  shows('p');
  assert.deepStrictEqual([its('read'), t.store.get(KEYS.channel).read], [[['x', null], ['p', hm('10:00')]], null]);
  const views = t.views.length;
  shows('p'); shows('elsewhere');
  assert.strictEqual(t.views.length, views, 'read already, or not there: nothing to do');
  /** What each has once the pass has read the thread of `id`: his newest there or as a post, and his newest post. */
  const passed = (u, id, time, post = null) => { u.n.channelAnswered(KEYS.channel, id, hm(time), () => true, post && hm(post)); return beforeOf(u, 'channel').map((e) => [e.mention.id, e.mine]); };
  const posted = [['x', hm('10:05')], ['p', hm('10:05')]];
  assert.deepStrictEqual(passed(t, 'x', '10:05', '10:05'), posted, 'a post is for each');
  assert.deepStrictEqual(passed(t, 'x', '10:03', '10:03'), posted, 'an older one, of a pass before');
  assert.deepStrictEqual(passed(made(), 'x', '10:30'), [['x', hm('10:30')], ['p', null]], 'in its thread, as it came: for that one alone');
  assert.deepStrictEqual(passed(made(), 'x', '10:30', '10:05'), [['x', hm('10:30')]], 'and a post before that: both are answered');
  /** What the record says he has answered: each from before, the channel, and the one his rule had let go. */
  const has = (u) => { const { mine, aside } = u.store.get(KEYS.channel); return [beforeOf(u, 'channel').map((e) => [e.mention.id, e.mine]), mine, aside]; };
  const sends = (u, postId) => { u.n.answered({ kind: postId ? 'reply' : 'channel', teamId: 'T', channelId: 'C', postId }, hm('11:30')); return has(u); };
  const none = [['x', null], ['p', null]], when = hm('11:30');
  assert.deepStrictEqual(['p', 'x', 'elsewhere', 'n'].map((id) => sends(made(), id)), [[[['x', null], ['p', when]], null, undefined], [[['x', when], ['p', null]], null, undefined],
    [none, null, undefined], [none, null, { id: 'n', mine: when }]], 'a reply in each thread');
  assert.deepStrictEqual(sends(made(), null), [[['x', when]], when, undefined], 'a post answers them all: the newest says so');
  const read = made();
  read.n.channelAnswered(KEYS.channel, 'n', when, () => true);
  assert.deepStrictEqual(has(read), [none, null, { id: 'n', mine: when }], "as the channel's pass reads it");
  // the thread of the row's own message, with nothing let go: his answer to it, as ever
  const u = checked([{ ...under('channel', []), verdict: JUDGED(true, SENT) }]);
  assert.deepStrictEqual(upAt(u), [SENT]);
  assert.deepStrictEqual([sends(u, 'n'), upAt(u), 'aside' in u.store.get(KEYS.channel)], [[[], when, undefined], [], false]);
});

test("channelAnswered: a reply is noted for each mention from before in that thread, whichever of them the pass checked", () => {
  // x and p are in p's thread, q in its own; the record's own, n, is in its own or in p's
  const made = (postId) => checked([under('channel', [['x', '10:30', { mention: fact('x', hm('10:30'), { postId: 'p' }) }], ['q', '10:20'], ['p', '10:00', asks('10:00')]], postId && { mention: fact('n', SENT, { postId }) })]);
  const noted = (t, id, time, post = null) => { t.n.channelAnswered(KEYS.channel, id, hm(time), () => true, post && hm(post)); return ['x', 'q', 'p'].map((of) => (beforeOf(t, 'channel').find((e) => e.mention.id === of) || {}).mine); };
  const when = hm('10:10');
  assert.deepStrictEqual(noted(made(), 'x', '10:10'), [when, null, when], 'the pass checked the later one');
  assert.deepStrictEqual(noted(made(), 'p', '10:10'), [when, null, when], 'or the earlier');
  assert.deepStrictEqual(noted(made(), 'q', '10:10'), [null, when, null], 'the one in a thread of its own');
  assert.deepStrictEqual(noted(made('p'), 'n', '10:10'), [when, null, when], "or the record's own, in that thread");
  assert.deepStrictEqual(noted(made(), 'n', '10:10'), [null, null, null], 'in another');
  assert.deepStrictEqual(noted(made(), 'gone', '10:10'), [null, null, null], 'one the record has no more');
  assert.deepStrictEqual(noted(made(), 'x', '10:10', '10:05'), [when, hm('10:05'), when], 'and his newest post, for the others');
  // nothing is noted for the record's own then, nor does a mark of how far he had written when that was found go
  const t = made(), missed = { id: 'n', mine: hm('11:40') }, u = checked([under('channel', [['x', '10:30', unsure('10:30')]], { verdict: JUDGED(true, SENT), mine: hm('11:40'), missed })]);
  noted(t, 'x', '10:10'); noted(u, 'x', '11:50'); u.n.render();
  assert.deepStrictEqual(['aside' in t.store.get(KEYS.channel), u.store.get(KEYS.channel).missed, upAt(u)], [false, missed, [SENT]]);
});

test('channelAnswered: a check that ends once its message has gone, or the whole record, changes nothing, and nothing is logged', () => {
  const left = [['a', '10:00', asks('10:00')]], gone = { key: KEYS.channel, gone: ['n'] };
  for (const [told, records] of [['no record', []], ['its only mention', [under('channel', []), gone]], ['with one from before', [under('channel', left, { verdict: null }), gone]],
    ['with a newer one too', [under('channel', left, { verdict: null }), { ...gone, mention: fact('o', hm('11:20'), { postId: 'o' }) }]]]) {
    const t = checked(records), had = t.store.get(KEYS.channel);
    t.n.channelAnswered(KEYS.channel, 'n', hm('11:30'), () => true);
    assert.deepStrictEqual([t.store.get(KEYS.channel), t.logged], [had, []], told);
  }
});

test("channelAnswered: what he wrote in a mention's thread before that came counts as with no rule, unless it may be his answer to one there that his rule had let go", () => {
  const two = { ...under('channel', [['x', '10:30', unsure('10:30')]]), verdict: JUDGED(true, SENT) }, key = KEYS.channel;
  const own = (time, o) => ({ key, kind: 'channel', id: 'C', teamId: 'T', verdict: NO(hm(time), 'yourRule'), ...o });
  for (const id of ['n', 'x']) {   // the record's own mention, and one from before it
    const there = (time, postId = id) => own(time, { mention: fact('l', hm(time), { postId }) }), more = (time, postId = id) => own(time, { mention: fact('k', hm(time), { postId }), verdict: null });
    // the same with another there at `time` that it has from before
    const twoAnd = (time) => ({ ...two, before: two.before.concat({ ...two.before[0], mention: more(time).mention, verdict: null }) });
    for (const [told, records, counts] of [
      ['none let go', [two], true],
      ['one there, before he wrote', [there('10:10'), two], false],
      ['one there, as he wrote', [there('10:20'), two], false],
      ['one there, after he wrote', [there('10:25'), two], true],
      ['two, the later in another thread', [there('10:10'), there('10:15', 'l'), two], false],
      ['one in another thread', [there('10:10', 'l'), two], true],
      ["one whose thread the record didn't have any more", [two, own('10:10')], false],
      ['one there that he said Needs me for since', [there('10:10'), two, { key, held: hm('10:10') }], true],
      ['one there, and another there after it', [there('10:10'), more('10:15'), two], true],
      ['that as he wrote', [there('10:10'), more('10:20'), two], true],
      ['that after he wrote', [there('10:10'), more('10:25'), two], false],
      ['that in another thread', [there('10:10'), more('10:15', 'k'), two], false],
      ['that before it', [there('10:10'), twoAnd('10:05')], false],
      ['that between two', [there('10:10'), there('10:18'), twoAnd('10:15')], false],
      ['that after one of no known thread', [more('10:15'), two, own('10:10')], true],
    ]) {
      for (const post of [null, hm('10:05')]) {   // his newest post, before what he wrote there
        const t = checked(records);
        t.n.channelAnswered(key, id, hm('10:20'), () => true, post);
        const { mine, before } = t.store.get(key);
        assert.strictEqual(id === 'n' ? mine : before.find((e) => e.mention.id === id).mine, counts ? hm('10:20') : post, `${id}: ${told}`);
      }
    }
  }
});

test("channelsToCheck: the row's own message; with one in the fold by his own rule, the newest before that too, while it waits", () => {
  // (a chat's go with its own reads)
  const ids = (list, o) => checked([under('channel', list, o), under('group', list, o)]).n.channelsToCheck().map((c) => c.messageId);
  const fyi = (id, time, o) => [id, time, { verdict: NO(hm(time), 'fyi'), ...o }], ask = ['a', '10:00', asks('10:00')];
  assert.deepStrictEqual([ids([]), ids([fyi('f', '10:00')]), ids([fyi('g', '10:30'), fyi('f', '10:00')]), ids([ask])], [['n'], ['n', 'f'], ['n', 'g'], ['a']]);
  assert.deepStrictEqual(ids([fyi('f', '10:00', { mine: hm('10:10') })]), ['n'], 'answered');
  const read = { aside: { id: 'n', done: SENT } }, done = { mine: hm('10:40') };
  assert.deepStrictEqual([ids([fyi('f', '10:00')], read), ids([fyi('g', '10:30', done), fyi('f', '10:00')]), ids([fyi('f', '10:00', done)], read)], [['f'], ['n', 'f'], []], 'the one from before, once he is done with the newest; nothing in Needs you any more');
  assert.deepStrictEqual(ids([fyi('f', '10:00')], { verdict: NO(SENT, 'passing') }), ['n'], 'in the fold by no rule of his');
  const [, was] = checked([under('channel', [fyi('f', '10:00')])]).n.channelsToCheck();
  assert.deepStrictEqual(was, { key: KEYS.channel, teamId: 'T', channelId: 'C', messageId: 'f', replyToId: null, postId: 'f', time: hm('10:00') });
});

test("a channel's row from before a message his own rule let go is counted, brought back and cleared with all by its own verdict, and leaves by what he did with it", () => {
  const fyi = ['f', '10:00', { verdict: { ...NO(hm('10:00'), 'fyi'), by: 'codex' } }];
  const play = (list) => { const counts = mkCounts(), t = checked([under('channel', list)], { counts }); return [t, (...names) => names.map((name) => counts.total(`teams.channelMention.${name}`))]; };
  const reads = (t, id) => t.n.channelShown(KEYS.channel, (m) => m.postId === id), sends = (t, postId) => t.n.answered({ kind: 'reply', teamId: 'T', channelId: 'C', postId }, hm('11:30'));
  const folded = (t) => t.view().folded.map((r) => [r.at, r.preview]);
  // an ask, answered in its own thread; then the newest, read
  const [t, had] = play([['a', '10:00', asks('10:00')]]);
  assert.deepStrictEqual([upAt(t), had('up', 'down')], [[hm('10:00')], [1, 0]]);
  sends(t, 'a');
  assert.deepStrictEqual([upAt(t), folded(t), had('answered.up', 'answered.fold', 'down.yourRule')], [[], [[SENT, 'by your rule']], [1, 0, 1]]);
  reads(t, 'n');
  assert.deepStrictEqual([shownKeys(t.view()), had('read.fold', 'read.up', 'answered')], [[[], []], [1, 0, 1]]);
  // an FYI, in the fold again once the newest is read: brought back, and answered
  const [u, its] = play([fyi]);
  reads(u, 'n');
  assert.deepStrictEqual([folded(u), its('read.fold', 'codex.down.fyi', 'down.yourRule')], [[[hm('10:00'), 'an FYI']], [1, 1, 1]]);
  u.n.needsMe(KEYS.channel, hm('10:00'));
  assert.deepStrictEqual([upAt(u), its('codex.back', 'back')], [[hm('10:00')], [1, 0]]);
  sends(u, 'f');
  assert.deepStrictEqual([shownKeys(u.view()), its('answered.up', 'answered.fold', 'read')], [[[], []], [1, 0, 1]]);
  // or cleared, with all there
  const [v, left] = play([fyi]);
  reads(v, 'n');
  assert.deepStrictEqual([v.n.clearAll(v.view().folded.map(({ key, at }) => ({ key, at }))), shownKeys(v.view()), left('cleared.fold', 'read.fold')], [[KEYS.channel], [[], []], [1, 1]]);
});

test('Clear, on a row from before that a Clear had once covered unseen (missed): it goes', () => {
  const t = checked([under('group', [['a', '10:00', { missed: { id: 'a', cleared: hm('10:30') } }]], { cleared: hm('10:30') })]);
  assert.deepStrictEqual(upAt(t), [hm('10:00')]);
  t.n.clear(KEYS.group, hm('10:00'));
  assert.deepStrictEqual(shownKeys(t.view()), [[], [KEYS.group]], 'what his rule let go since is still in the fold');
});

test("Clear, on what his own rule let go: a chat is cleared as far, as by any Clear; in a channel, that message alone", () => {
  for (const kind of Object.keys(KEYS)) {
    const t = checked([under(kind, [])]);
    assert.strictEqual(t.n.clear(KEYS[kind], SENT), true, kind);
    const { cleared, aside } = t.store.get(KEYS[kind]);
    assert.deepStrictEqual([shownKeys(t.view()), cleared, aside], kind === 'channel' ? [[[], []], null, { id: 'n', cleared: SENT }] : [[[], []], SENT, undefined], kind);
  }
});

test('missed: an @mention that his own rule had let go was known, so a Clear over it missed nothing; one the record alone had was not drawn', () => {
  const say = (id, time) => ({ id, messageType: 'message', createdDateTime: hm(time), from: ben, body: { content: '@Sean' }, mentions: [{ mentioned: { user: { id: 'me' } } }] });
  const list = [say('a', '10:00'), say('n', '11:00')], missed = (t, more = []) => t.n.missed(KEYS.group, hm('10:00'), list.concat(more), 'me', () => true);
  const over = (o) => checked([under('group', [['a', '10:00', asks('10:00')]], { cleared: hm('11:30'), ...o })]);
  assert.deepStrictEqual([missed(over()), missed(over({ verdict: null }))], [false, true]);
  const t = over();
  assert.deepStrictEqual([missed(t, [say('late', '11:10')]), upAt(t)], [true, [hm('11:10')]], 'one after it');
});

// ---- the switches of its rules (note 613)
/** A check with the rules in `off` off, which a test changes; its account signed in, and a counts folder. */
function switched(o = {}) {
  const off = new Set(), counts = mkCounts();
  const t = setup(Object.assign({ off: () => off, counts }, o));
  t.n.signedIn('me');
  return Object.assign(t, { off, counts });
}
const recordFiles = (t) => fs.readdirSync(t.dir, { recursive: true }).map((f) => path.join(t.dir, f)).filter((f) => fs.statSync(f).isFile())
  .map((f) => `${f}\n${fs.readFileSync(f, 'utf8')}`).join('\n');
const OPS = { key: 'chat:g', kind: 'group', id: 'g', name: 'Ops', hidden: false,
  mention: fact('g1', '2026-11-17T09:00:00Z'), theirs: fact('g2', '2026-11-17T10:00:00Z') };
const NINE = OPS.mention.time, TEN = OPS.theirs.time;

test('a rule off takes its row, the count, the badge and its run, and leaves the record as it was; on again, the row is back', () => {
  const t = switched();
  t.other.put(REC); t.n.render();
  const before = recordFiles(t);
  assert.strictEqual(t.n.tldrWanted().length, 1);
  t.off.add('oneOnOne'); t.n.render();
  assert.deepStrictEqual([t.view().rows, t.view().count, t.view().badge, t.n.tldrWanted()], [[], 0, { value: 0, tooltip: '' }, []]);
  assert.strictEqual(recordFiles(t), before);
  t.off.clear(); t.n.render();
  assert.deepStrictEqual([t.view().rows.map((r) => r.key), t.view().count], [['chat:d'], 1]);
  assert.strictEqual(recordFiles(t), before);
});

test('what a switch hides counts as neither cleared nor answered', () => {
  const t = switched();
  t.other.put(REC); t.n.render();
  t.off.add('oneOnOne'); t.n.render();
  t.off.clear(); t.n.render();
  assert.deepStrictEqual(Object.keys(Object.assign({}, ...Object.values(t.counts.read()))), ['teams.oneOnOne.in']);
});

test('Clear on a row whose rule has just gone off', () => {
  const t = switched();
  t.other.put(REC); t.n.render();
  t.off.add('oneOnOne');   // the row is drawn, and its switch goes before the click
  t.n.clear('chat:d', REC.theirs.time);
  assert.strictEqual(t.store.get('chat:d').cleared, REC.theirs.time);
  t.other.put({ key: 'chat:d', theirs: fact('m2', '2026-11-17T11:30:00Z') });
  t.off.clear(); t.n.render();
  assert.deepStrictEqual(t.view().rows.map((r) => r.at), ['2026-11-17T11:30:00Z']);
});

test("Clear on a row whose rule has just gone off takes what a moment before it would have: the plain messages the chat's line showed", () => {
  for (const mentionsOnly of [true, false]) {
    const t = switched({ lineShown: () => TEN, mentionsOnly: () => mentionsOnly });
    t.other.put(OPS); t.n.render();
    t.off.add('groupMention');
    t.n.clear('chat:g', NINE);
    assert.strictEqual(t.store.get('chat:g').cleared, TEN, `mentions only: ${mentionsOnly}`);
    t.off.clear(); t.n.render();
    assert.deepStrictEqual(t.view().rows, []);
  }
});

test('Clear on a row whose rule has just gone off takes a mention found under an earlier Clear', () => {
  const t = switched();
  t.other.put(Object.assign({}, OPS, { theirs: OPS.mention, cleared: TEN, missed: { id: 'g1', cleared: TEN } })); t.n.render();
  assert.deepStrictEqual(t.view().rows.map((r) => r.at), [NINE]);
  t.off.add('groupMention');
  t.n.clear('chat:g', NINE);
  t.off.clear(); t.n.render();
  assert.deepStrictEqual([t.view().rows, t.store.get('chat:g').missed], [[], null]);
});

test('Clear on a visible row takes what a switch hides before it, and leaves what came after, which is the row once its rule is on again', () => {
  const t = switched({ mentionsOnly: () => false });
  t.off.add('groupMention');
  t.other.put(OPS); t.n.render();
  assert.deepStrictEqual(t.view().rows.map((r) => [r.mention, r.at]), [[false, TEN]]);
  t.n.clear('chat:g', TEN);
  t.off.clear(); t.n.render();
  assert.deepStrictEqual(t.view().rows, [], 'the mention came before it');
  const later = '2026-11-17T11:00:00Z';
  t.off.add('groupMention');
  t.other.put({ key: 'chat:g', mention: fact('g3', later), theirs: fact('g3', later), read: later }); t.n.render();
  assert.deepStrictEqual(t.view().rows, []);
  t.off.clear(); t.n.render();
  assert.deepStrictEqual(t.view().rows.map((r) => [r.mention, r.at]), [[true, later]]);
});

test('Clear on the row of a later message takes a mention found under an earlier Clear, which its switch hides', () => {
  const t = switched({ mentionsOnly: () => false });
  t.off.add('groupMention');
  t.other.put(Object.assign({}, OPS, { cleared: '2026-11-17T11:00:00Z', missed: { id: 'g1', cleared: '2026-11-17T11:00:00Z' } })); t.n.render();
  assert.deepStrictEqual(t.view().rows.map((r) => [r.mention, r.at]), [[false, TEN]]);
  t.n.clear('chat:g', TEN);
  t.off.clear(); t.n.render();
  assert.deepStrictEqual(t.view().rows, []);
});

test('tldrWanted with the @mentions off and every new message on: a run is the one there would be with them on', () => {
  const t = switched({ mentionsOnly: () => false });
  t.off.add('groupMention');
  t.other.put(OPS);   // a plain message after the mention, which still waits
  t.other.put(Object.assign({}, OPS, { key: 'chat:h', id: 'h', theirs: OPS.mention }));
  t.other.put({ key: 'chat:n', kind: 'group', id: 'n', name: 'Plans', hidden: false, theirs: fact('n1', TEN) });   // no mention
  assert.deepStrictEqual(t.n.tldrWanted().map((i) => [i.key, i.reasonId, i.at, i.rule]).sort(),
    [['chat:g', 'g1', NINE, 'groupMention'], ['chat:h', 'g1', NINE, 'groupMention'], ['chat:n', 'n1', TEN, 'groupNew']]);
});

test('tldrWanted: a conversation with no row by the switches is wanted for nothing', () => {
  let every = false;
  const t = switched({ mentionsOnly: () => !every });
  t.other.put(OPS); t.other.put(REC);
  t.other.put({ key: 'channel:T/C', kind: 'channel', id: 'C', teamId: 'T', mention: fact('c1', NINE, { postId: 'p0' }) });
  const wanted = (...rules) => { t.off.clear(); for (const r of rules) t.off.add(r); return t.n.tldrWanted().map((i) => i.key).sort(); };
  const all = ['channel:T/C', 'chat:d', 'chat:g'];
  assert.deepStrictEqual(wanted(), all);
  assert.deepStrictEqual(wanted('groupMention'), ['channel:T/C', 'chat:d'], 'mentions only: no group row');
  assert.deepStrictEqual(wanted('oneOnOne'), ['channel:T/C', 'chat:g']);
  assert.deepStrictEqual(wanted('channelMention'), ['chat:d', 'chat:g']);
  every = true;
  assert.deepStrictEqual(wanted('groupMention'), all, 'the chat has a row for its new message');
});

test('what he reads in a group chat while its @mentions are off is written as done, as with them on', () => {
  const t = switched({ foldOn: () => true });
  t.off.add('groupMention');
  t.other.put(Object.assign({}, OPS, { theirs: OPS.mention, read: NINE, verdict: NO(NINE) })); t.n.render();
  assert.strictEqual(t.store.get('chat:g').done, NINE);
});

test('with the @mentions off and every new message on, Clear, Needs me and Clear all go by the row that shows', () => {
  const show = () => {
    const t = switched({ mentionsOnly: () => false, foldOn: () => true, lineShown: () => '2026-11-17T10:30:00Z' });
    t.off.add('groupMention');
    t.other.put(Object.assign({}, OPS, { verdict: NO(TEN) })); t.n.render();
    assert.deepStrictEqual(t.view().folded.map((r) => [r.key, r.at]), [['chat:g', TEN]]);
    return t;
  };
  const a = show(); a.n.clear('chat:g', TEN);
  assert.strictEqual(a.store.get('chat:g').cleared, TEN);
  const b = show(); b.n.needsMe('chat:g', TEN);
  assert.strictEqual(b.store.get('chat:g').held, TEN);
  const c = show();
  assert.deepStrictEqual(c.n.clearAll([{ key: 'chat:g', at: TEN }]), ['chat:g']);
});

test("Needs me and Clear all don't act on a row whose rule has just gone off", () => {
  const t = switched({ foldOn: () => true });
  t.other.put(Object.assign({}, OPS, { theirs: OPS.mention, verdict: NO(NINE) })); t.n.render();
  assert.strictEqual(t.view().folded.length, 1);
  t.off.add('groupMention');
  t.n.needsMe('chat:g', NINE);
  assert.deepStrictEqual(t.n.clearAll([{ key: 'chat:g', at: NINE }]), []);
  const r = t.store.get('chat:g');
  assert.deepStrictEqual([!!r.held, !!r.cleared], [false, false]);
});

test('what he reads while the rule is off is written as done, as with it on', () => {
  const t = switched({ foldOn: () => true });
  t.off.add('oneOnOne');
  t.other.put(Object.assign({}, KIM, { read: KIM.theirs.time, verdict: NO(KIM.theirs.time) })); t.n.render();
  assert.strictEqual(t.store.get('chat:k').done, KIM.theirs.time);
  t.off.clear(); t.n.render();
  assert.deepStrictEqual([t.view().rows, t.view().folded], [[], []]);
});

test('the checks go on: a channel whose mentions are off is checked as with them on', () => {
  const t = switched();
  t.other.put({ key: 'channel:T/C', kind: 'channel', id: 'C', teamId: 'T', mention: fact('c1', NINE, { postId: 'p0' }) });
  const on = t.n.channelsToCheck();
  assert.strictEqual(on.length, 1);
  t.off.add('channelMention'); t.n.render();
  assert.deepStrictEqual([t.view().rows, t.n.channelsToCheck()], [[], on]);
});
