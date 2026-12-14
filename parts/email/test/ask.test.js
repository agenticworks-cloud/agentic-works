'use strict';
// Ask's wording for Email: the thread's spec, a message's line, and the notes under the footer.
const test = require('node:test'); const assert = require('node:assert');
const { shortName, threadSpec, messageLine, canOpen, open, ask } = require('../src/ask');

const person = (name, address) => ({ emailAddress: { name, address } });
const BEN = person('Ben Carter', 'ben.carter@example.com');
const ANA = person('Ana Silva', 'ana.silva@example.com');
const KIM = person('Kim Lee', 'kim.lee@example.com');
const now = new Date(2026, 11, 7, 15, 0);
const at = (d, h, mi) => new Date(2026, 11, d, h, mi).toISOString();
const m = (id, over) => Object.assign({ id, from: BEN, toRecipients: [ANA], ccRecipients: [], receivedDateTime: at(7, 14, 1) }, over);

const t = { conversationId: 'AAQkADAbCd', subject: 'Nightly job failed', messages: [m('AAMkADxW', { from: ANA, toRecipients: [BEN] }), m('AAMkADxY')] };

test("the footer's Ask: the thread's key, short name, tooltip and about", () => {
  assert.deepStrictEqual(threadSpec(t), {
    key: 'email:AAQkADAbCd',
    name: 'Nightly job failed',
    tooltip: 'Nightly job failed\nBen Carter, Ana Silva',
    about: 'This chat is about the email thread Nightly job failed '
      + '(conversation id AAQkADAbCd, newest message id AAMkADxY).',
  });
});

test('the tooltip leaves him out, names each person once, newest message first, and shows an address for no name', () => {
  const thread = { conversationId: 'c', subject: 'S', messages: [
    m('1', { from: KIM, toRecipients: [BEN, person('', 'ops@example.com')] }),
    m('2', { from: ANA, toRecipients: [BEN], ccRecipients: [KIM, person('', 'OPS@example.com')] }),
  ] };
  assert.strictEqual(threadSpec(thread, { mine: new Set(['ben.carter@example.com']) }).tooltip, 'S\nAna Silva, Kim Lee, OPS@example.com');
});

test('a long subject is cut at a word to 24 characters', () => {
  assert.strictEqual(shortName('Release notes for the November platform upgrade'), 'Release notes for the…');
  assert.strictEqual(shortName('Ana'), 'Ana');
  const s = threadSpec({ conversationId: 'c', subject: 'Release notes for the November platform upgrade', messages: [] });
  assert.strictEqual(s.name, 'Release notes for the…');
  assert.strictEqual(s.tooltip, 'Release notes for the November platform upgrade');
});

test("a message's line: today's at its time, another day's with its date, his own as mine", () => {
  assert.strictEqual(messageLine(m('1'), { mine: false, now }), "About Ben Carter's email at 14:01: ");
  assert.strictEqual(messageLine(m('1', { receivedDateTime: at(5, 14, 1) }), { mine: false, now }), "About Ben Carter's email of Dec 5, 14:01: ");
  assert.strictEqual(messageLine(m('1'), { mine: true, now }), 'About my email at 14:01: ');
  assert.strictEqual(messageLine(m('1', { receivedDateTime: at(5, 14, 1) }), { mine: true, now }), 'About my email of Dec 5, 14:01: ');
});

test('a sender with no name is shown by address, none at all as "the", a message not yet received by its sent time', () => {
  assert.strictEqual(messageLine(m('1', { from: person('', 'ops@example.com') }), { now }), "About ops@example.com's email at 14:01: ");
  assert.strictEqual(messageLine(m('1', { from: undefined }), { now }), 'About the email at 14:01: ');
  assert.strictEqual(messageLine(m('1', { receivedDateTime: undefined, sentDateTime: at(7, 9, 5) }), { now }), "About Ben Carter's email at 09:05: ");
});

const stub = (run, cmds = ['perch.openItemChat']) => ({ commands: { getCommands: async () => cmds, executeCommand: run } });

test('canOpen needs the command; a failing getCommands is no', async () => {
  assert.strictEqual(await canOpen(stub(null)), true);
  assert.strictEqual(await canOpen(stub(null, ['other'])), false);
  assert.strictEqual(await canOpen({ commands: { getCommands: async () => { throw new Error('x'); } } }), false);
});

test('open: the note says where a chat is when it is not here', async () => {
  assert.strictEqual(await open(stub(async () => ({ result: 'opened' })), {}), null);
  assert.strictEqual(await open(stub(async () => ({ result: 'elsewhere', window: 'acme' })), {}), 'Its chat is open in the acme window.');
  assert.strictEqual(await open(stub(async () => ({ result: 'pending' })), {}), 'Its chat is being opened in another window.');
  assert.strictEqual(await open(stub(async () => { throw new Error('x'); }), {}), "Couldn't open its chat; see the Agents output.");
});

test('ask: filled, or the note', async () => {
  assert.deepStrictEqual(await ask(stub(async () => ({ result: 'opened', filled: true })), {}), { filled: true, note: null });
  assert.deepStrictEqual(await ask(stub(async () => ({ result: 'opened' })), {}), { filled: false, note: null });
  assert.deepStrictEqual(await ask(stub(async () => ({ result: 'elsewhere', window: 'acme' })), {}), { filled: false, note: 'Its chat is open in the acme window.' });
});

test("the tooltip has a person who is only in a message's To", () => {
  const thread = { conversationId: 'c', subject: 'S', messages: [m('1', { from: ANA, toRecipients: [KIM], ccRecipients: [] })] };
  assert.strictEqual(threadSpec(thread, { mine: new Set(['ben.carter@example.com']) }).tooltip, 'S\nAna Silva, Kim Lee');
});

test("an Ask chat's first sentence hides a key in the subject", () => {
  const K = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('');
  const hide = (x) => x.split(K).join('[secret ' + 'hidden: AWS access key]');
  const s = threadSpec({ conversationId: 'c', subject: 'Key ' + K, messages: [] }, { hide });
  const out = JSON.stringify(s);
  assert.ok(!out.includes(K));
  assert.ok(s.name.startsWith('Key [secret ') && !s.name.includes(K));
  assert.ok(s.about.startsWith('This chat is about the email thread Key [secret ' + 'hidden: AWS access key] ('));
});
