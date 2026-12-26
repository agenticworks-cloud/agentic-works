'use strict';
// The Get started page's step details (src/stepDetails.js): a file for every step, the small markdown renderer, the
// company file's words escaped as they go in, and links kept only when they are https.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const src = path.join(__dirname, '..', 'src');
const { stepDetails, renderDetails, paragraphsFor, detailsFile, httpsUrl, DETAILS_DIR } = require(path.join(src, 'stepDetails'));
const { STEP_IDS } = require(path.join(src, 'getStarted'));

// ---- every step id has a details file; the gateway step has both of its own; no file is left over
assert.deepStrictEqual([...STEP_IDS].sort(), ['claude', 'codebase', 'companySignIn', 'email', 'github', 'jira', 'parts', 'skillPack', 'teams', 'tools']);
const wanted = new Set();
for (const id of STEP_IDS) {
  for (const companyGateway of [false, true]) {
    const file = detailsFile(id, { companyGateway });
    wanted.add(file);
    const text = fs.readFileSync(path.join(DETAILS_DIR, `${file}.md`), 'utf8');
    assert.ok(text.trim(), `${file}.md has text`);
    assert.ok(stepDetails(id, { companyGateway, words: { gateway: 'Example Gateway', title: 'Example Works' } }).startsWith('<'), `${id} renders`);
  }
}
assert.deepStrictEqual([detailsFile('claude', { companyGateway: true }), detailsFile('claude')], ['claude-company-gateway', 'claude-every-way']);
// the talk step is gone (Sean, 2026-12-18: "during walk through, we let the user say hello, let's get rid of this
// step"), its two files with it: no details for it, and none says "Hello" is typed in a tab
assert.strictEqual(stepDetails('agents', { words: { gateway: 'Example Gateway' } }), '', 'no talk step: no details');
for (const f of fs.readdirSync(DETAILS_DIR)) assert.ok(!fs.readFileSync(path.join(DETAILS_DIR, f), 'utf8').includes('Hello'), f);
const files = fs.readdirSync(DETAILS_DIR).sort();
assert.ok(files.includes('companySignIn.md'), "the company's sign-in step has its own");
assert.deepStrictEqual(files, [...wanted].map((f) => `${f}.md`).sort(), 'one file per step, and no other');
// a company's note goes first, rendered by the same rules: escaped, https links only
{
  const plain = stepDetails('github');
  const withNote = stepDetails('github', { note: 'Ask **IT** at [the desk](https://example.com/desk) <b>now</b> [x](http://example.com/x)' });
  assert.ok(withNote.startsWith('<p>Ask <strong>IT</strong> at <a href="https://example.com/desk">the desk</a> &lt;b&gt;now&lt;/b&gt; x</p>'), withNote.slice(0, 200));
  assert.ok(withNote.endsWith(plain), 'then the step\'s own text');
  assert.strictEqual(stepDetails('nope', { note: 'x' }), '', 'no step file: no details, note or not');
}
assert.strictEqual(stepDetails('../package'), '', 'only a step id names a file');
assert.strictEqual(stepDetails('nope'), '', 'no file: no details');

// the company gateway's text names it; every way's names each way
const company = stepDetails('claude', { companyGateway: true, words: { gateway: 'Example Gateway', title: 'Example Works' } });
assert.ok(company.includes('Example Gateway') && company.includes('Example Works') && company.includes('Get a key'));
assert.ok(!company.includes('{{'), 'every placeholder filled');
const every = stepDetails('claude');
for (const way of ['An LLM gateway', 'Claude subscription', 'Anthropic API key', 'AWS Bedrock']) assert.ok(every.includes(way), way);

// ---- one of the company's tools (Get started's step for it): named, with the words for how it signs in and no
// other's; `when` holds what is true of it
{
  const tool = (when, words = { title: 'Example Works', tool: 'Example Docs', button: 'Sign in with Example' }) => stepDetails('tools', { words, when });
  const PARTS = {
    tokenPage: ['<strong>Open the page</strong>', '<strong>Check and save</strong>', '<code>~/.config/agentic-works/tokens/</code>'],
    command: ["<strong>Sign in with Example</strong> runs the tool's own sign-in in a terminal"],
    mcpTool: ['<strong>Sign in with Example</strong> shows a code', '<strong>Copy code and open</strong>'],
    none: ['nothing to sign in to'],
    install: ['downloaded first, with your GitHub sign-in'],
    teams: ['<strong>Teams</strong> view'],
    jira: ['<strong>Jira and Confluence</strong> view'],
  };
  const has = (html) => Object.keys(PARTS).filter((k) => PARTS[k].every((x) => html.includes(x.replace(/'/g, '&#39;'))));
  const some = (html) => Object.keys(PARTS).filter((k) => PARTS[k].some((x) => html.includes(x.replace(/'/g, '&#39;'))));
  for (const when of [['tokenPage'], ['command'], ['mcpTool'], ['none'], ['mcpTool', 'install', 'teams'], ['command', 'jira'], []]) {
    const html = tool(when);
    assert.ok(html.startsWith('<p><strong>Example Docs</strong> is one of the tools Example Works has set up for Claude'), html.slice(0, 200));
    assert.deepStrictEqual([has(html).sort(), some(html).sort()], [[...when].sort(), [...when].sort()], when.join());
    assert.ok(!html.includes('{{'), 'no mark or placeholder left in it');
    // for every tool: another server of its name, what ticks the step, and where every tool is later
    for (const x of ['<strong>Replace</strong>', '<strong>Not Now</strong>', '<strong>Agentic Works: Connect Your Tools</strong>']) assert.ok(html.includes(x), x);
  }
  // a company file without a title, a tool without a button of its own: the sentences still read
  assert.ok(tool(['command'], {}).startsWith('<p><strong>This tool</strong> is one of the tools your company has set up for Claude'));
  assert.ok(tool(['command'], {}).includes('<strong>Connect</strong> runs'));
  // its name is the company file's: text, never markup
  const evilTool = tool(['command'], { tool: '<img src=x> **b** {{if none}} x', button: '<b>Go</b>' });
  assert.ok(evilTool.includes('<strong>&lt;img src=x&gt; **b** {{if none}} x</strong> is one of') && evilTool.includes('<strong>&lt;b&gt;Go&lt;/b&gt;</strong> runs'), evilTool.slice(0, 300));
}
// {{if X}} at the start of a paragraph of these texts: that paragraph only while X is one of `when`; elsewhere, text
assert.strictEqual(paragraphsFor('One.\n\n{{if a}} Two\nlines.\n\n{{if b}} Three.\n\nFour {{if a}} x.', ['a']), 'One.\n\nTwo\nlines.\n\nFour {{if a}} x.');
assert.strictEqual(paragraphsFor('{{if a}} One.\n \n{{if b}} Two.', []), '');
assert.strictEqual(paragraphsFor('{{if a}} One.\n \n{{if b}} Two.', ['b', 'c']), 'Two.');
// a company's note is its own text: nothing of it is left out
assert.ok(stepDetails('tools', { note: '{{if teams}} x' }).startsWith('<p>{{if teams}} x</p>\n<p><strong>This tool</strong>'));

// ---- the renderer: headings, paragraphs, lists, bold, inline code, links
assert.strictEqual(renderDetails('# Head\n\nOne\nline.\n\n- **a** `x`\n  more\n- b\n\n1. c\n2. d\n\nSee [it](https://example.com/p?q=1&r=2) or <https://example.com>.'),
  ['<h3>Head</h3>', '<p>One line.</p>', '<ul><li><strong>a</strong> <code>x</code> more</li><li>b</li></ul>', '<ol><li>c</li><li>d</li></ol>',
    '<p>See <a href="https://example.com/p?q=1&amp;r=2">it</a> or <a href="https://example.com/">https://example.com</a>.</p>'].join('\n'));
// the texts' own characters are escaped too
assert.strictEqual(renderDetails('<script>x</script> & "q" \'s'), '<p>&lt;script&gt;x&lt;/script&gt; &amp; &quot;q&quot; &#39;s</p>');
assert.strictEqual(renderDetails('`<b>`'), '<p><code>&lt;b&gt;</code></p>');

// ---- the placeholders: escaped for HTML, never read as markdown, never in an address
const evil = { gateway: '<img src=x onerror=alert(1)> **bold** [x](https://evil.example.com) `c` {{title}}', title: '"><script>alert(1)</script>' };
const out = renderDetails('Use **{{gateway}}** at [the page](https://example.com/{{gateway}}) for {{title}}; `{{title}}`.', evil);
assert.ok(!/<img|<script|<b>|evil\.example\.com"/.test(out), out);
assert.strictEqual((out.match(/<a /g) || []).length, 0, 'no link made from a value, nor one whose address holds a value');
assert.strictEqual((out.match(/<strong>/g) || []).length, 1, 'no bold made from a value');
assert.ok(out.includes('&lt;img src=x onerror=alert(1)&gt; **bold** [x](https://evil.example.com) `c` {{title}}'), 'the value as text');
assert.ok(out.includes('&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;'));
assert.ok(out.includes(' at the page for '), 'the link with a value in its address: its text');
// a value can't forge a marker, and the texts' markers are dropped
assert.strictEqual(renderDetails('{{gateway}}', { gateway: '1' }), '<p>1</p>');
assert.strictEqual(renderDetails('a0b {{title}}', { title: 'T' }), '<p>a0b T</p>');
// other {{…}} stay text; an empty or missing value says the default
assert.strictEqual(renderDetails('{{other}} {{gateway}} {{title}}', { gateway: '  ', title: 7 }), '<p>{{other}} the gateway your company</p>');

// ---- {{skillPack}}: the pack new chats get, Trivialpowers unless the company file says another
assert.strictEqual(renderDetails('{{skillPack}}', { skillPack: 'tstack' }), '<p>tstack</p>');
assert.strictEqual(renderDetails('{{skillPack}}'), '<p>Trivialpowers</p>');
assert.ok(stepDetails('skillPack').includes('Until you pick, new chats get Trivialpowers.'));

// ---- {{signIn}}: the company's sign-in profile's name (note 821), escaped as the other words are
assert.strictEqual(renderDetails('{{signIn}}', { signIn: 'Claude <b>Enterprise</b>' }), '<p>Claude &lt;b&gt;Enterprise&lt;/b&gt;</p>');
assert.strictEqual(renderDetails('{{signIn}}'), '<p>your company&#39;s Claude profile</p>', 'none given');
// the sign-in step's details name the profile, and the company's note (its notes.signIn) goes first
{
  const own = stepDetails('companySignIn', { words: { signIn: 'Claude Enterprise' } });
  assert.ok(own.startsWith('<p><strong>Claude Enterprise</strong> is a Claude profile your company set up for you'), own.slice(0, 200));
  assert.ok(own.includes('new Claude tabs start on Claude Enterprise.') && !own.includes('{{'), 'every placeholder filled');
  const noted = stepDetails('companySignIn', { words: { signIn: 'Claude Enterprise' }, note: 'Sign in with your **work** account.' });
  assert.strictEqual(noted, `<p>Sign in with your <strong>work</strong> account.</p>\n${own}`);
}

// ---- links: https only; any other is its text
for (const bad of ['javascript:alert.call', 'http://example.com', 'file:///etc/passwd', 'command:workbench.action.reloadWindow', 'vscode://x', 'data:text/html,x', '//example.com', 'example.com']) {
  assert.strictEqual(renderDetails(`[go](${bad})`), '<p>go</p>', bad);
  assert.strictEqual(httpsUrl(bad), '', bad);
}
assert.strictEqual(renderDetails('<http://example.com>'), '<p>&lt;http://example.com&gt;</p>');
assert.strictEqual(httpsUrl('https://example.com/a b'), 'https://example.com/a%20b');
for (const bad of [undefined, null, 7, {}, '']) assert.strictEqual(httpsUrl(bad), '');
// a link's text with a link in it: one link
assert.strictEqual(renderDetails('[a <https://b.example.com>](https://a.example.com)'), '<p><a href="https://a.example.com/">a https://b.example.com</a></p>');

console.log('stepDetails.test.js passed');
