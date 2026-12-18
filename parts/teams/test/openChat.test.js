'use strict';
// Open chat's wording for Teams: tab names, tooltips, the sentence naming the conversation and the notes under the footer.
const test = require('node:test'); const assert = require('node:assert');
const { shortName, conversationSpec, canOpen, open, messageLine, ask, specOfFile } = require('../src/openChat');
const { formatChat, formatChannel } = require('../src/mirror');

test('specOfFile: a chat\'s copy gives the spec its Ask would, named from the chat list when it has the chat', () => {
  const chat = { id: '19:abc@thread.v2', chatType: 'group', topic: null, members: [mem(ME, 'Sean Ahn'), mem('t', 'Tessa Roy'), mem('a', 'Ana Park'), mem('k', 'Kenji Oda')] };
  const conv = { kind: 'chat', id: chat.id, name: 'Ana, Kenji, Tessa', members: ['Sean Ahn', 'Tessa Roy', 'Ana Park', 'Kenji Oda'] };
  const text = formatChat(conv, []);
  const want = conversationSpec({ kind: 'chat', id: chat.id }, conv, chat, ME);
  assert.deepStrictEqual(specOfFile(text, { getChat: (id) => (id === chat.id ? chat : undefined), meId: ME }), want);
  // not in the list (an old chat): its name from the copy, shortened, as a tab opened before the list loads
  const bare = specOfFile(text, { getChat: () => undefined, meId: ME });
  assert.deepStrictEqual([bare.key, bare.name, bare.about], [want.key, 'Ana, Kenji, Tessa', want.about]);
});

test('specOfFile: a channel\'s copy, with both ids; anything else is no item', () => {
  const conv = { kind: 'channel', id: '19:Ch@thread.tacv2', teamId: 'Team-ID', team: 'Platform', name: 'General' };
  assert.deepStrictEqual(specOfFile(formatChannel(conv, []), { getChat: () => undefined, meId: ME }),
    conversationSpec({ kind: 'channel', teamId: 'Team-ID', id: conv.id }, conv, undefined, ME));
  assert.strictEqual(specOfFile('# Teams chat: X\n# no id here\n', { getChat: () => undefined, meId: ME }), null);
  // a channel's copy needs both ids: without its team's, or without its own, it is no item
  assert.strictEqual(specOfFile('# Teams channel: Platform › General\n# channel id: 19:Ch@thread.tacv2\n', { getChat: () => undefined, meId: ME }), null);
  assert.strictEqual(specOfFile('# Teams channel: Platform › General\n# team id: Team-ID\n', { getChat: () => undefined, meId: ME }), null);
  assert.strictEqual(specOfFile('hello', { getChat: () => undefined, meId: ME }), null);
  assert.strictEqual(specOfFile('', { getChat: () => undefined, meId: ME }), null);
});

const ME = 'me';
const mem = (userId, displayName) => ({ userId, displayName });

test('shortName cuts at a word and keeps a short text', () => {
  assert.strictEqual(shortName('Release notes for the November platform upgrade'), 'Release notes for the…');
  assert.strictEqual(shortName('Ana'), 'Ana');
});

test('conversationSpec: a group chat', () => {
  const chat = { id: '19:abc@thread.v2', chatType: 'group', topic: null, members: [mem(ME, 'Sean Ahn'), mem('t', 'Tessa Roy'), mem('a', 'Ana Park'), mem('k', 'Kenji Oda')] };
  const conv = { kind: 'chat', id: chat.id, name: 'Ana, Kenji, Tessa', members: ['Sean Ahn', 'Tessa Roy', 'Ana Park', 'Kenji Oda'] };
  assert.deepStrictEqual(conversationSpec({ kind: 'chat', id: chat.id }, conv, chat, ME), {
    key: 'teams:chat:19:abc@thread.v2', name: 'Ana +2', tooltip: 'Ana, Kenji, Tessa: Sean Ahn, Tessa Roy, Ana Park, Kenji Oda',
    about: 'This chat is about the Teams chat Ana, Kenji, Tessa (chat id 19:abc@thread.v2).',
  });
});

test('conversationSpec: a channel, ids as given', () => {
  const conv = { kind: 'channel', id: '19:Ch@thread.tacv2', teamId: 'Team-ID', team: 'Platform', name: 'General' };
  assert.deepStrictEqual(conversationSpec({ kind: 'channel', teamId: 'Team-ID', id: '19:Ch@thread.tacv2' }, conv, undefined, ME), {
    key: 'teams:channel:Team-ID/19:Ch@thread.tacv2', name: 'General', tooltip: 'Platform › General',
    about: 'This chat is about the Teams channel Platform › General (team id Team-ID, channel id 19:Ch@thread.tacv2).',
  });
});

test('conversationSpec: a chat the list does not know yet falls back to the tab name', () => {
  const s = conversationSpec({ kind: 'chat', id: 'c1' }, { kind: 'chat', id: 'c1', name: 'Design Team Chat', members: [] }, undefined, ME);
  assert.deepStrictEqual([s.name, s.tooltip], ['Design Team Chat', 'Design Team Chat']);
});

const stub = (run, cmds = ['perch.openItemChat']) => ({ commands: { getCommands: async () => cmds, executeCommand: run } });

test('canOpen needs the command; a failing getCommands is no', async () => {
  assert.strictEqual(await canOpen(stub(null)), true);
  assert.strictEqual(await canOpen(stub(null, ['other'])), false);
  assert.strictEqual(await canOpen({ commands: { getCommands: async () => { throw new Error('x'); } } }), false);
});

test('open: the note for each result; nothing when it opened here', async () => {
  const none = "Couldn't open its chat; see the Agents output.";
  const note = (r) => open(stub(async () => r), { key: 'k' });
  assert.strictEqual(await note({ result: 'opened' }), null);
  assert.strictEqual(await note({ result: 'created' }), null);
  assert.strictEqual(await note({ result: 'elsewhere', window: 'acme' }), 'Its chat is open in the acme window.');
  assert.strictEqual(await note({ result: 'pending', window: 'acme' }), 'Its chat is being opened in the acme window.');
  assert.strictEqual(await note({ result: 'elsewhere' }), 'Its chat is open in another window.');
  assert.strictEqual(await note({ result: 'pending' }), 'Its chat is being opened in another window.');
  assert.strictEqual(await note({ result: 'none' }), none);
  assert.strictEqual(await note(undefined), none);
  assert.strictEqual(await open(stub(async () => { throw new Error('boom'); }), {}), none);
});

// ---- a message's Ask: the line naming the message, for the chat's box
// times in this machine's zone, as the mirror writes them: today's as HH:MM, another day's with its date
const local = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h, mi).toISOString();
const NOW = new Date(2026, 11, 6, 15, 0);
const from = (id, displayName) => ({ user: { id, displayName } });

test('messageLine: a chat message, by its sender\'s name, its time, and its id', () => {
  const x = { id: '1733', createdDateTime: local(2026, 12, 6, 10, 42), from: from('a', 'Alex Kim') };
  assert.strictEqual(messageLine('chat', x, { meId: ME, now: NOW }), "About Alex Kim's message at 10:42 (id 1733): ");
  x.createdDateTime = local(2026, 12, 5, 9, 5);
  assert.strictEqual(messageLine('chat', x, { meId: ME, now: NOW }), "About Alex Kim's message at 2026-12-05 09:05 (id 1733): ", 'another day: its date too');
});

test('messageLine: mine is "my"; an app\'s is its name; none known is "the"; no time, none said', () => {
  const at = local(2026, 12, 6, 8, 0);
  assert.strictEqual(messageLine('chat', { id: '1', createdDateTime: at, from: from(ME, 'Sean Ahn') }, { meId: ME, now: NOW }), 'About my message at 08:00 (id 1): ');
  assert.strictEqual(messageLine('chat', { id: '2', createdDateTime: at, from: { application: { displayName: 'Build Bot' } } }, { meId: ME, now: NOW }), "About Build Bot's message at 08:00 (id 2): ");
  assert.strictEqual(messageLine('chat', { id: '3', createdDateTime: at, from: null }, { meId: ME, now: NOW }), 'About the message at 08:00 (id 3): ');
  assert.strictEqual(messageLine('chat', { id: '4', from: from('a', 'Alex Kim') }, { meId: ME, now: NOW }), "About Alex Kim's message (id 4): ");
});

test('messageLine: a channel\'s post, and a reply with the post it is under', () => {
  const post = { id: 'P1', createdDateTime: local(2026, 12, 6, 9, 0), from: from('b', 'Bo Lin') };
  const reply = { id: 'R1', createdDateTime: local(2026, 12, 6, 9, 30), from: from(ME, 'Sean Ahn') };
  assert.strictEqual(messageLine('channel', post, { meId: ME, now: NOW }), "About Bo Lin's post at 09:00 (id P1): ");
  assert.strictEqual(messageLine('channel', reply, { meId: ME, post, now: NOW }), "About my reply at 09:30 (id R1) to Bo Lin's post (id P1): ");
  assert.strictEqual(messageLine('channel', { id: 'R2', createdDateTime: reply.createdDateTime, from: from('b', 'Bo Lin') }, { meId: ME, post: reply, now: NOW }),
    "About Bo Lin's reply at 09:30 (id R2) to my post (id R1): ");
});

test('ask: filled when the chat took the line; else the note for where the chat is', async () => {
  const none = "Couldn't open its chat; see the Agents output.";
  const asked = (r) => ask(stub(async () => r), { key: 'k', fill: 'About…' });
  assert.deepStrictEqual(await asked({ result: 'opened', filled: true }), { filled: true, note: null });
  assert.deepStrictEqual(await asked({ result: 'created', filled: true }), { filled: true, note: null });
  assert.deepStrictEqual(await asked({ result: 'pending', window: 'acme', filled: true }), { filled: true, note: null }, 'being made here: in its box all the same');
  assert.deepStrictEqual(await asked({ result: 'opened' }), { filled: false, note: null }, 'an Agents part that takes no line');
  assert.deepStrictEqual(await asked({ result: 'opened', filled: 'yes' }), { filled: false, note: null }, 'only true is filled');
  assert.deepStrictEqual(await asked({ result: 'elsewhere', window: 'acme' }), { filled: false, note: 'Its chat is open in the acme window.' });
  assert.deepStrictEqual(await asked({ result: 'pending' }), { filled: false, note: 'Its chat is being opened in another window.' });
  assert.deepStrictEqual(await asked({ result: 'none' }), { filled: false, note: none });
  assert.deepStrictEqual(await ask(stub(async () => { throw new Error('boom'); }), {}), { filled: false, note: none });
});

test("an Ask chat's first sentence hides a key in the chat's name", () => {
  const { hideText } = require('../src/secretHide');
  const K = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('');
  const hide = (t) => hideText(t, { exceptions: { ignore: [], allowed: [] } });
  const ph = '[secret ' + 'hidden: AWS access key]';
  const chat = { id: '19:abc@thread.v2', chatType: 'group', topic: 'Keys ' + K, members: [mem(ME, 'Sean Ahn'), mem('t', 'Tessa Roy')] };
  const conv = { kind: 'chat', id: chat.id, name: 'Keys ' + K, members: ['Sean Ahn', 'Tessa Roy'] };
  const spec = conversationSpec({ kind: 'chat', id: chat.id }, conv, chat, ME, { hide });
  assert.ok(!JSON.stringify(spec).includes(K));
  assert.strictEqual(spec.about, `This chat is about the Teams chat Keys ${ph} (chat id 19:abc@thread.v2).`);
  assert.ok(spec.tooltip.startsWith('Keys ' + ph + ': '));
  assert.ok(spec.name.includes(ph) || !spec.name.includes('AKIA'));
  const ch = conversationSpec({ kind: 'channel', teamId: 'T', id: 'C' }, { kind: 'channel', id: 'C', teamId: 'T', team: 'P', name: K }, undefined, ME, { hide });
  assert.ok(!JSON.stringify(ch).includes(K));
});

// A copy hides what the rules find and puts its notice after the header (note 123); specOfFile reads the copy's first 8
// lines for the spec a tab is named by (note 111). The notice here is its longest, four lines (with a shim). The header
// lines come before it, so its length moves none of them; this fails if the notice ever comes first.
test("specOfFile: a hidden copy's head still gives the spec, a key pair in a message or a key in the name", () => {
  const { hideCopy } = require('../src/secretHide');
  const K = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join(''), S = ['wJalrXUtnFEMI', '/K7MDENG/', 'bPxRfiCYEXAMPLEKEY'].join('');
  const pair = `aws_access_key_id = ${K}\naws_secret_access_key = ${S}`;
  const opts = { handleOf: () => 'k7q2xm', shim: '/opt/aw/aw-secret' };
  const msg = (text) => ({ id: 'm1', messageType: 'message', createdDateTime: '2026-12-14T10:00:00Z', from: { user: { displayName: 'Ben Carter' } },
    body: { contentType: 'html', content: text.replace(/\n/g, '<br>') } });
  const spec = (text) => specOfFile(text, { getChat: () => undefined, meId: ME });
  const kinds = [
    ['chat', formatChat, (name) => ({ kind: 'chat', id: '19:abc@thread.v2', name, members: ['Ben Carter', 'Ana Silva'] }), 'Ben, Ana'],
    ['channel', formatChannel, (name) => ({ kind: 'channel', id: '19:chan@thread.tacv2', teamId: 'team-1', team: 'Example', name }), 'General'],
  ];
  for (const [kind, format, conv, name] of kinds) {
    // the pair in a message: the spec the plain copy gives
    let r = hideCopy((hide) => format(conv(name), [msg(pair)], hide), opts);
    assert.ok(!r.text.includes(K) && !r.text.includes(S) && r.text.includes('Values shown as [secret ' + 'hidden'), kind);
    const want = spec(format(conv(name), [msg(pair)]));
    assert.ok(want, kind);
    assert.deepStrictEqual(spec(r.text), want, kind);
    // the key in the name: the same key, with the placeholder in what it says, never the value
    r = hideCopy((hide) => format(conv('deploy key ' + K), [msg('hello')], hide), opts);
    const plain = spec(format(conv('deploy key ' + K), [msg('hello')])), hidden = spec(r.text);
    assert.ok(plain && hidden && hidden.key === plain.key, kind);
    assert.ok(!JSON.stringify(hidden).includes(K) && hidden.about.includes('[secret ' + 'hidden: '), kind);
  }
});

// ---- the TL;DR made ahead (note 129): Ask's spec carries the conversation's, and a copy's header that has one still
// gives the spec its head names
const TLDR = { lines: ['Ana asks you to check the key.', 'Ben moved the deploy to Thursday.'], count: 2, unit: 'message',
  to: '2026-12-17T14:01:00.000Z', at: '2026-12-17T14:02:30.000Z' };

test('conversationSpec: a TL;DR given rides in the spec as it is; none given, the spec has no tldr key', () => {
  const chat = { id: '19:abc@thread.v2', chatType: 'group', topic: 'Ops', members: [mem(ME, 'Sean Ahn'), mem('a', 'Ana Silva')] };
  const conv = { kind: 'chat', id: chat.id, name: 'Ops', members: ['Sean Ahn', 'Ana Silva'] };
  const channel = { kind: 'channel', id: '19:Ch@thread.tacv2', teamId: 'Team-ID', team: 'Acme', name: 'General' };
  const cases = [[{ kind: 'chat', id: chat.id }, conv, chat], [{ kind: 'channel', teamId: 'Team-ID', id: channel.id }, channel, undefined]];
  for (const [ref, c, g] of cases) {
    const plain = conversationSpec(ref, c, g, ME);
    assert.ok(!('tldr' in plain), ref.kind);
    assert.ok(!('tldr' in conversationSpec(ref, c, g, ME, { tldr: null })), ref.kind);
    assert.deepStrictEqual(conversationSpec(ref, c, g, ME, { tldr: TLDR }), Object.assign({}, plain, { tldr: TLDR }), ref.kind);
  }
});

test("specOfFile: a copy whose header has a TL;DR's lines gives the spec as before, with no TL;DR in it", () => {
  const msg = { id: 'm1', messageType: 'message', createdDateTime: '2026-12-17T14:01:00Z', from: { user: { displayName: 'Ana Silva' } },
    body: { contentType: 'html', content: 'can you check?' } };
  const conv = { kind: 'chat', id: '19:abc@thread.v2', name: 'Ops', members: ['Sean Ahn', 'Ana Silva'] };
  const text = formatChat(conv, [msg], undefined, TLDR);
  assert.ok(text.split('\n')[5].startsWith('# TL;DR, made '), 'the lines are there');
  assert.deepStrictEqual(specOfFile(text, { getChat: () => undefined, meId: ME }), conversationSpec({ kind: 'chat', id: conv.id }, conv, undefined, ME));
  const channel = { kind: 'channel', id: '19:Ch@thread.tacv2', teamId: 'Team-ID', team: 'Acme', name: 'General' };
  const chText = formatChannel(channel, [Object.assign({}, msg, { replies: [] })], undefined, TLDR);
  assert.ok(chText.split('\n')[5].startsWith('# TL;DR, made '), 'the lines are there');
  assert.deepStrictEqual(specOfFile(chText, { getChat: () => undefined, meId: ME }),
    conversationSpec({ kind: 'channel', teamId: 'Team-ID', id: channel.id }, channel, undefined, ME));
});
