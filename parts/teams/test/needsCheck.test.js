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
