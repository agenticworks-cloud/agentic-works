'use strict';
// Open chat's wording: tab names, tooltips, the sentence naming the item and the notes under the footer.
const test = require('node:test'); const assert = require('node:assert');
const { shortName, ticketSpec, pageSpec, canOpen, open, specOfFile } = require('../src/openChat');
const { formatIssue } = require('../src/mirror');
const { formatPage } = require('../src/pageMirror');

test('specOfFile: a ticket\'s copy gives the spec its Ask would; a page\'s too, with its space', () => {
  const issue = { key: 'DEMO-12', type: 'Sub-task', summary: 'Fix the login: callbacks', status: 'Open', comments: [] };
  const t = formatIssue(issue, [], 0, { path: [] }, (k) => 'https://example.test/browse/' + k, []);
  assert.deepStrictEqual(specOfFile(t), ticketSpec(issue));
  const page = { id: '1001', title: 'Release notes for the November platform upgrade', webUrl: 'https://example.test/wiki/1001', adf: { type: 'doc', content: [] }, version: { number: 3, createdAt: '2026-11-03T10:00:00.000Z' } };
  const p = formatPage({ page, spaceKey: 'DEMO', spaceName: 'Demo Space' });
  assert.deepStrictEqual(specOfFile(p), pageSpec(page, { name: 'Demo Space' }));
});

test('specOfFile: anything that is not a copy\'s head is no item', () => {
  assert.strictEqual(specOfFile('# Jira Task: no key\n'), null);
  assert.strictEqual(specOfFile('# Confluence page abc: not an id\n'), null);
  assert.strictEqual(specOfFile('hello'), null);
  assert.strictEqual(specOfFile(''), null);
});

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

test("the Asks' first sentences hide a key in a summary or a title", () => {
  const K = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('');
  const hide = (t) => t.split(K).join('[secret ' + 'hidden: AWS access key]');
  const t = ticketSpec({ key: 'P-1', summary: 'Fix ' + K }, { hide });
  assert.ok(!t.about.includes(K) && !t.tooltip.includes(K));
  assert.strictEqual(t.about, 'This chat is about P-1 Fix [secret ' + 'hidden: AWS access key].');
  const pg = pageSpec({ id: '9', title: 'Plan ' + K }, { name: 'Space ' + K }, { hide });
  assert.ok(!JSON.stringify(pg).includes(K));
  assert.ok(pg.about.includes('[secret ' + 'hidden: AWS access key]'));
});

// A copy hides what the rules find and puts its notice after the header (note 123); specOfFile reads the copy's first 12
// lines for the spec a tab is named by (note 111). The notice here is its longest, four lines (with a shim): a page's
// "Space:" line is then the 9th of the 12, so a notice four lines longer would push it out, and this fails.
test("specOfFile: a hidden copy's head still gives the spec, a key pair in the body or a key in the title", () => {
  const { hideCopy } = require('../src/secretHide');
  const K = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join(''), S = ['wJalrXUtnFEMI', '/K7MDENG/', 'bPxRfiCYEXAMPLEKEY'].join('');
  const pair = `aws_access_key_id = ${K}\naws_secret_access_key = ${S}`;
  const opts = { handleOf: () => 'k7q2xm', shim: '/opt/aw/aw-secret' };
  const adf = (text) => ({ type: 'doc', version: 1, content: text.split('\n').map((l) => ({ type: 'paragraph', content: [{ type: 'text', text: l }] })) });
  const issue = (summary, body) => ({ key: 'ACME-12', type: 'Task', summary, description: adf(body), status: { name: 'Open' }, assignee: { displayName: 'Kim Lee' },
    reporter: { displayName: 'Ben Carter' }, labels: [], created: '2026-12-01T10:00:00Z', updated: '2026-12-02T10:00:00Z' });
  const view = (title, body) => ({ page: { id: '4242', title, webUrl: 'https://example.test/wiki/spaces/ENG/pages/4242', adf: adf(body),
    version: { number: 3, createdAt: '2026-12-02T10:00:00Z' } }, spaceKey: 'ENG', spaceName: 'Engineering', authorName: 'Ana Silva', editorName: 'Ana Silva',
  footer: [], inline: [], children: [] });
  const kinds = [
    ['ticket', (title, body, hide) => formatIssue(issue(title, body), [], 0, { path: [] }, (k) => 'https://example.test/browse/' + k, [], hide), 'Rotate the deploy keys'],
    ['page', (title, body, hide) => formatPage(view(title, body), hide), 'Runbook'],
  ];
  for (const [kind, format, title] of kinds) {
    // the pair in the body: the spec the plain copy gives
    let r = hideCopy((hide) => format(title, pair, hide), opts);
    assert.ok(!r.text.includes(K) && !r.text.includes(S) && r.text.includes('Values shown as [secret ' + 'hidden'), kind);
    const want = specOfFile(format(title, pair));
    assert.ok(want, kind);
    assert.deepStrictEqual(specOfFile(r.text), want, kind);
    // the key in the title: the same key, with the placeholder in what it says, never the value
    r = hideCopy((hide) => format('deploy key ' + K, 'hello', hide), opts);
    const plain = specOfFile(format('deploy key ' + K, 'hello')), hidden = specOfFile(r.text);
    assert.ok(plain && hidden && hidden.key === plain.key, kind);
    assert.ok(!JSON.stringify(hidden).includes(K) && hidden.about.includes('[secret ' + 'hidden: '), kind);
  }
});
