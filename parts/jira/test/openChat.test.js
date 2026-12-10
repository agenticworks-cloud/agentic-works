'use strict';
// Open chat's wording: tab names, tooltips, the sentence naming the item and the notes under the footer.
const test = require('node:test'); const assert = require('node:assert');
const { shortName, ticketSpec, pageSpec, canOpen, open } = require('../src/openChat');

test('shortName cuts at a word, keeps a short text, cuts one long word', () => {
  assert.strictEqual(shortName('Release notes for the November platform upgrade'), 'Release notes for the…');
  assert.strictEqual(shortName('Exactly twenty-three ch'), 'Exactly twenty-three ch');
  assert.strictEqual(shortName('x'.repeat(24)), 'x'.repeat(24));
  assert.strictEqual(shortName('x'.repeat(30)), 'x'.repeat(23) + '…');
  assert.strictEqual(shortName('Release notes for the Novem'), 'Release notes for the…');
  assert.ok(shortName('Release notes for the November platform upgrade').length <= 24);
  assert.strictEqual(shortName(''), '');
});

test('ticketSpec: key, name, tooltip and the sentence naming the ticket; an empty summary leaves no stray space', () => {
  assert.deepStrictEqual(ticketSpec({ key: 'PROJ-12345', summary: 'Fix the login' }), {
    key: 'jira:PROJ-12345', name: 'PROJ-12345', tooltip: 'PROJ-12345 Fix the login',
    about: 'This chat is about PROJ-12345 Fix the login.',
  });
  const bare = ticketSpec({ key: 'PROJ-1', summary: '' });
  assert.strictEqual(bare.tooltip, 'PROJ-1');
  assert.strictEqual(bare.about, 'This chat is about PROJ-1.');
  assert.strictEqual(ticketSpec({ key: 'PROJ-1' }).tooltip, 'PROJ-1');
});

test('pageSpec: id key, shortened title, title and space in the tooltip, the sentence naming the page', () => {
  assert.deepStrictEqual(pageSpec({ id: '1001', title: 'Release notes for the November platform upgrade' }, { name: 'Demo Space' }), {
    key: 'confluence:1001', name: 'Release notes for the…', tooltip: 'Release notes for the November platform upgrade · Demo Space',
    about: 'This chat is about the Confluence page Release notes for the November platform upgrade (page id 1001).',
  });
  const bare = pageSpec({ id: '7', title: '' }, { name: 'Demo Space' });
  assert.deepStrictEqual([bare.name, bare.tooltip], ['7', 'Demo Space']);
  assert.strictEqual(bare.about, 'This chat is about the Confluence page (page id 7).');
  assert.strictEqual(pageSpec({ id: '7', title: 'Home' }, null).tooltip, 'Home');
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
  assert.strictEqual(await open({ commands: { executeCommand: async () => undefined } }, {}), none);
});
