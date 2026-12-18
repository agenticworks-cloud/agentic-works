'use strict';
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

test('clear covers the newest message the record knows of, and the row goes at once', () => {
  const t = setup();
  t.n.signedIn('me'); t.other.put(REC); t.n.render();
  t.n.clear('chat:d');
  assert.deepStrictEqual([t.view().count, t.store.get('chat:d').cleared], [0, REC.theirs.time]);
});

test('read, answered and clear write only while the folder names the account shown', () => {
  const time = '2026-11-17T11:30:00.000Z';
  const act = (n) => { n.read('d', time); n.answered({ kind: 'chat', chatId: 'd' }, time); n.clear('chat:d'); };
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
  try { t.n.clear('chat:d'); } finally { fs.chmodSync(t.dir, 0o700); }
  assert.strictEqual(t.logged.length, 1);
});

// ---- Needs you, ahead (note 129): which rows want a TL;DR, and keeping one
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
    ['chat:g', 'g2', 'Ops', 'chat'], ['chat:d', 'd1', 'Ben Carter', 'chat'],
    ['channel:T/C', 'p1', 'Acme › General [secret hidden: x]', 'channel']]);
  assert.strictEqual(got[2].record.mention.postId, 'p0', "the channel's record, for the post its mention is in");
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

test("render hands on the rows it drew, as made, for the list of what needs him (note 129); none while the folder isn't the account shown", () => {
  const t = setup({ tldrOn: () => true });
  const tldr = TL(REC.theirs.time, ['Ben asks you to look.']);
  t.n.signedIn('me'); t.other.put(Object.assign({}, REC, { tldr }));
  t.n.render();
  assert.deepStrictEqual(t.view().drawn.map((r) => [r.key, r.ref, r.name, r.message.id, r.tldr]), [['chat:d', { kind: 'chat', id: 'd' }, 'Ben Carter', 'm1', tldr]]);
  t.n.clear('chat:d');
  assert.deepStrictEqual(t.view().drawn, [], 'this account\'s, and nothing needs him');
  t.n.show('someone-else');
  assert.strictEqual(t.view().drawn, null);
  t.n.hide();
  assert.strictEqual(t.view().drawn, null, 'signed out');
});
