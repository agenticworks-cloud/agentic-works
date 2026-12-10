'use strict';
// Open chat's wording for Teams: tab names, tooltips, the sentence naming the conversation and the notes under the footer.
const test = require('node:test'); const assert = require('node:assert');
const { shortName, conversationSpec, canOpen, open, messageLine, ask } = require('../src/openChat');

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
