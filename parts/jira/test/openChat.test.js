'use strict';
// Open chat's wording: tab names, tooltips, prompts and the notes under the footer.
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

test('ticketSpec: key, name, tooltip and the Jira prompt; an empty summary leaves no stray space', () => {
  assert.deepStrictEqual(ticketSpec({ key: 'PTOP-12345', summary: 'Fix the login' }), {
    key: 'jira:PTOP-12345', name: 'PTOP-12345', tooltip: 'PTOP-12345 Fix the login',
    prompt: 'This chat is about PTOP-12345 Fix the login. Read only its newest comment and status change and tell me in one line where it stands now. If nothing is new since you last looked, say so in one line.',
  });
  const bare = ticketSpec({ key: 'PTOP-1', summary: '' });
  assert.strictEqual(bare.tooltip, 'PTOP-1');
  assert.match(bare.prompt, /^This chat is about PTOP-1\. Read only/);
  assert.strictEqual(ticketSpec({ key: 'PTOP-1' }).tooltip, 'PTOP-1');
});

test('pageSpec: id key, shortened title, title and space in the tooltip, the Confluence prompt', () => {
  assert.deepStrictEqual(pageSpec({ id: '1001', title: 'Release notes for the November platform upgrade' }, { name: 'Demo Space' }), {
    key: 'confluence:1001', name: 'Release notes for the…', tooltip: 'Release notes for the November platform upgrade · Demo Space',
    prompt: 'This chat is about the Confluence page Release notes for the November platform upgrade (page id 1001). Read only its latest change or comment and tell me in one line what it is. If nothing is new since you last looked, say so in one line.',
  });
  const bare = pageSpec({ id: '7', title: '' }, { name: 'Demo Space' });
  assert.deepStrictEqual([bare.name, bare.tooltip], ['7', 'Demo Space']);
  assert.match(bare.prompt, /^This chat is about the Confluence page \(page id 7\)\. Read only/);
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
  assert.strictEqual(await note({ result: 'busy' }), null);
  assert.strictEqual(await note({ result: 'elsewhere', window: 'acme' }), 'Its chat is open in the acme window.');
  assert.strictEqual(await note({ result: 'pending', window: 'acme' }), 'Its chat is being opened in the acme window.');
  assert.strictEqual(await note({ result: 'elsewhere' }), 'Its chat is open in another window.');
  assert.strictEqual(await note({ result: 'pending' }), 'Its chat is being opened in another window.');
  assert.strictEqual(await note({ result: 'none' }), none);
  assert.strictEqual(await note(undefined), none);
  assert.strictEqual(await open(stub(async () => { throw new Error('boom'); }), {}), none);
  assert.strictEqual(await open({ commands: { executeCommand: async () => undefined } }, {}), none);
});
