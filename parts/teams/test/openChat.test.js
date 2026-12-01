'use strict';
// Open chat's wording for Teams: tab names, tooltips, prompts and the notes under the footer.
const test = require('node:test'); const assert = require('node:assert');
const { shortName, conversationSpec, canOpen, open } = require('../src/openChat');

const ME = 'me';
const mem = (userId, displayName) => ({ userId, displayName });
const PROMPT_TAIL = 'Read only its newest few messages and tell me in one line the latest thing in it: who said what, or asked for what. If nothing is new since you last looked, say so in one line.';

test('shortName cuts at a word and keeps a short text', () => {
  assert.strictEqual(shortName('Release notes for the November platform upgrade'), 'Release notes for the…');
  assert.strictEqual(shortName('Ana'), 'Ana');
});

test('conversationSpec: a group chat', () => {
  const chat = { id: '19:abc@thread.v2', chatType: 'group', topic: null, members: [mem(ME, 'Sean Ahn'), mem('t', 'Tomas Roy'), mem('a', 'Ana Park'), mem('k', 'Kenji Oda')] };
  const conv = { kind: 'chat', id: chat.id, name: 'Ana, Kenji, Tomas', members: ['Sean Ahn', 'Tomas Roy', 'Ana Park', 'Kenji Oda'] };
  assert.deepStrictEqual(conversationSpec({ kind: 'chat', id: chat.id }, conv, chat, ME), {
    key: 'teams:chat:19:abc@thread.v2', name: 'Ana +2', tooltip: 'Ana, Kenji, Tomas: Sean Ahn, Tomas Roy, Ana Park, Kenji Oda',
    prompt: `This chat is about the Teams chat Ana, Kenji, Tomas (chat id 19:abc@thread.v2). ${PROMPT_TAIL}`,
  });
});

test('conversationSpec: a channel, ids as given', () => {
  const conv = { kind: 'channel', id: '19:Ch@thread.tacv2', teamId: 'Team-ID', team: 'Platform', name: 'General' };
  assert.deepStrictEqual(conversationSpec({ kind: 'channel', teamId: 'Team-ID', id: '19:Ch@thread.tacv2' }, conv, undefined, ME), {
    key: 'teams:channel:Team-ID/19:Ch@thread.tacv2', name: 'General', tooltip: 'Platform › General',
    prompt: `This chat is about the Teams channel Platform › General (team id Team-ID, channel id 19:Ch@thread.tacv2). ${PROMPT_TAIL}`,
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
  assert.strictEqual(await note({ result: 'busy' }), null);
  assert.strictEqual(await note({ result: 'elsewhere', window: 'acme' }), 'Its chat is open in the acme window.');
  assert.strictEqual(await note({ result: 'pending', window: 'acme' }), 'Its chat is being opened in the acme window.');
  assert.strictEqual(await note({ result: 'elsewhere' }), 'Its chat is open in another window.');
  assert.strictEqual(await note({ result: 'pending' }), 'Its chat is being opened in another window.');
  assert.strictEqual(await note({ result: 'none' }), none);
  assert.strictEqual(await note(undefined), none);
  assert.strictEqual(await open(stub(async () => { throw new Error('boom'); }), {}), none);
});
