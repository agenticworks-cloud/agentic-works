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
  t.n.clear('chat:d');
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
