'use strict';
// The page of Agents: Connect Claude…, run in a DOM and driven as the host drives it.
const assert = require('assert');
const { JSDOM, VirtualConsole } = require('jsdom');
const { getConnectClaudeHtml } = require('../src/connectClaude');

const virtualConsole = new VirtualConsole(); virtualConsole.on('jsdomError', (e) => { console.error('PAGE SCRIPT ERROR:', (e.detail && e.detail.message) || e.message); process.exitCode = 1; });
const raw = getConnectClaudeHtml({ nonce: 'n', cspSource: 'x' });
assert(/Content-Security-Policy[^>]*script-src 'nonce-n'/.test(raw), 'its script runs by nonce only');
const html = raw.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '');
// with agenticWorks.agents.claudeTabButton off (note 822), no New Claude Tab button, and the page's script still runs
{
  const off = getConnectClaudeHtml({ nonce: 'n', cspSource: 'x', newTab: false }).replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '');
  assert(!/id="newTab"/.test(off), 'no New Claude Tab button');
  const sent = [];
  new JSDOM(off, { runScripts: 'dangerously', virtualConsole, beforeParse(w) { w.acquireVsCodeApi = () => ({ postMessage: (m) => sent.push(m) }); } });
  assert.deepStrictEqual(sent.map((m) => m.type), ['ready'], 'the page starts as ever');
}
const out = [];
const dom = new JSDOM(html, { runScripts: 'dangerously', virtualConsole, beforeParse(w) { w.acquireVsCodeApi = () => ({ postMessage: (m) => out.push(JSON.parse(JSON.stringify(m))) }); } });
const w = dom.window, d = w.document, $ = (id) => d.getElementById(id);
const host = (m) => w.dispatchEvent(new w.MessageEvent('message', { data: m }));
const state = (o) => Object.assign({ company: null, connection: null, connected: false, terminal: { on: false }, apiKeySet: false, bedrockOpen: false, profiles: [], bedrock: null, loggedIn: false }, o);
const shown = (el) => { for (let e = el; e && e !== d.body; e = e.parentElement) if (e.hidden) return false; return true; };
const ways = () => [...d.querySelectorAll('.way')].filter(shown).map((s) => s.dataset.way);
const names = () => [...d.querySelectorAll('.way')].filter(shown).map((s) => s.querySelector('.name').textContent);
// the two lines, word for word (R81): a tab's profile pill is where another way is added
const SWITCH = "Using your own Claude subscription, an API key or Bedrock, or Codex? Click the profile pill in any tab's footer, then ＋ Add a profile…; a Codex tab's list adds a ChatGPT sign-in, an OpenAI API key or Bedrock.";
const CODEX_ONLY = 'Only using Codex? Click Not Now, then open a Codex tab: its profile pill adds a ChatGPT sign-in, an OpenAI API key or Bedrock.';
const awsShown = () => /AWS CLI|\.aws|aws sso|awscli/.test([...d.body.querySelectorAll('*')].filter((e) => shown(e) && !e.children.length).map((e) => e.textContent).join('\n'));

assert.deepStrictEqual(out, [{ type: 'ready' }], 'the page asks for its state');

// a company with a gateway: that gateway only, and the footer line for the other ways, Codex's too (Sean, 2026-11-24)
host({ type: 'state', state: state({ company: { gatewayName: 'Example Gateway' }, terminal: { on: true } }) });
assert.deepStrictEqual(ways(), ['gateway']);
assert.deepStrictEqual(names(), ['Example Gateway']);
assert(shown($('recommended')) && $('recommended').textContent === 'Recommended', 'the company\'s gateway is recommended');
assert.deepStrictEqual([shown($('switchNote')), $('switchNote').textContent], [true, SWITCH], 'one line: a tab\'s profile pill adds the other ways');
assert.strictEqual(shown($('codexNote')), false, 'the company line names Codex already');
assert.strictEqual($('gatewayBtn').textContent, 'Set Up…', 'the gateway form: Get a key, Check and save');
assert.strictEqual(awsShown(), false, 'nothing about AWS');
assert.deepStrictEqual([shown($('terminalRow')), $('terminal').checked], [true, true], 'the terminal box, on as the company says');

// no company: four ways (no Codex only, Sean 2026-11-24), an LLM gateway first and not recommended, no footer line,
// the line for Codex alone, Bedrock's form closed
host({ type: 'state', state: state() });
assert.deepStrictEqual(ways(), ['gateway', 'subscription', 'apiKey', 'bedrock']);
assert.deepStrictEqual(names(), ['An LLM gateway', 'Claude subscription', 'Anthropic API key', 'AWS Bedrock']);
assert.strictEqual($('codexBtn'), null, 'no Codex only button');
assert.deepStrictEqual([shown($('codexNote')), $('codexNote').textContent], [true, CODEX_ONLY]);
assert.strictEqual(shown($('recommended')), false);
assert.strictEqual(shown($('switchNote')), false);
assert.deepStrictEqual([shown($('bedrockPick')), shown($('bedrockForm')), awsShown()], [true, false, false], 'Bedrock not picked: no AWS text');
assert.strictEqual($('terminal').checked, false);
$('terminal').checked = true; $('terminal').dispatchEvent(new w.Event('change'));
assert.deepStrictEqual(out.pop(), { type: 'terminal', on: true });

// each way's button
$('gatewayBtn').click(); assert.deepStrictEqual(out.pop(), { type: 'gateway' });
$('subscriptionBtn').click(); assert.deepStrictEqual(out.pop(), { type: 'subscription' });
$('apiKey').value = '  sk-ant-1\n'; $('apiKeyBtn').click();
assert.deepStrictEqual(out.pop(), { type: 'apiKey', key: 'sk-ant-1' }, 'the key trimmed');
assert.strictEqual($('apiKey').type, 'password');

// Bedrock picked: the host is asked, and opens its form with the profiles, plus default credentials
$('bedrockPick').click(); assert.deepStrictEqual(out.pop(), { type: 'bedrockPick' });
host({ type: 'state', state: state({ bedrockOpen: true, profiles: [{ name: 'ci', region: '' }, { name: 'dev', region: 'eu-west-1' }], bedrock: { profile: '', region: 'us-east-2' } }) });
assert.deepStrictEqual([shown($('bedrockPick')), shown($('bedrockForm'))], [false, true]);
assert.deepStrictEqual([...$('profile').options].map((o) => [o.value, o.textContent]), [['', 'default credentials'], ['ci', 'ci'], ['dev', 'dev']]);
assert.strictEqual($('region').value, 'us-east-2');
$('profile').value = 'dev'; $('profile').dispatchEvent(new w.Event('change'));
assert.strictEqual($('region').value, 'eu-west-1', 'the profile\'s region');
$('profile').value = 'ci'; $('profile').dispatchEvent(new w.Event('change'));
assert.strictEqual($('region').value, 'us-east-2', 'a profile without one: the default');
$('profile').value = 'dev'; $('region').value = ' eu-west-1 '; $('bedrockBtn').click();
assert.deepStrictEqual(out.pop(), { type: 'bedrock', profile: 'dev', region: 'eu-west-1', force: false });
assert.strictEqual(shown($('bedrockForce')), false, 'no Save anyway until the host offers it');
// no AWS CLI: what to do, not styled as an error
const NEEDS = 'Bedrock needs the AWS CLI: install it (on macOS: brew install awscli), then try again.';
host({ type: 'verdict', way: 'bedrock', text: NEEDS, ok: true, canForce: true });
assert.deepStrictEqual([$('verdict-bedrock').textContent, $('verdict-bedrock').className, shown($('bedrockForce'))], [NEEDS, 'verdict ok', true]);
$('bedrockForce').click();
assert.deepStrictEqual(out.pop(), { type: 'bedrock', profile: 'dev', region: 'eu-west-1', force: true }, 'Save anyway saves unchecked');
host({ type: 'verdict', way: 'apiKey', text: 'Anthropic rejected the key.', ok: false, canForce: false });
assert.deepStrictEqual([$('verdict-apiKey').textContent, shown($('bedrockForce'))], ['Anthropic rejected the key.', false]);

// conflicts: each key with what it holds and what it would hold; Replace names them, Keep keeps them
host({ type: 'conflicts', way: 'bedrock', list: [{ key: 'env.AWS_REGION', from: 'us-west-2', to: 'eu-west-1' }, { key: 'env.AWS_PROFILE', from: 'prod', to: 'dev' }] });
assert(shown($('conflicts')));
assert.deepStrictEqual([...$('conflictList').querySelectorAll('li')].map((li) => li.textContent), ['env.AWS_REGION: us-west-2 → eu-west-1', 'env.AWS_PROFILE: prod → dev']);
$('replace').click();
assert.deepStrictEqual(out.pop(), { type: 'replace', keys: ['env.AWS_REGION', 'env.AWS_PROFILE'] });
assert.strictEqual(shown($('conflicts')), false, 'answered: the box goes');
host({ type: 'conflicts', way: 'bedrock', list: [{ key: 'env.AWS_REGION', from: 'us-west-2', to: 'eu-west-1' }] });
$('keep').click(); assert.deepStrictEqual(out.pop(), { type: 'keep' });

// saved: the note about terminal claude, and New Claude Tab
assert.strictEqual(shown($('saved')), false);
host({ type: 'saved', way: 'bedrock', terminalNote: "~/.claude/settings.json isn't plain JSON, so it was left alone." });
assert.deepStrictEqual([shown($('saved')), $('terminalNote').textContent], [true, "~/.claude/settings.json isn't plain JSON, so it was left alone."]);
$('newTab').click(); assert.deepStrictEqual(out.pop(), { type: 'newTab' });

// the way in use is marked; a connection recorded as Codex only before 0.4.3 marks none
host({ type: 'state', state: state({ connection: 'subscription', connected: true }) });
assert.deepStrictEqual([...d.querySelectorAll('.way.current')].map((s) => s.dataset.way), ['subscription']);
host({ type: 'state', state: state({ connection: 'codex', connected: false }) });
assert.deepStrictEqual([...d.querySelectorAll('.way.current')].map((s) => s.dataset.way), []);
assert(shown($('terminalRow')), 'the terminal box, always');
// a key saved, a login there: said, never shown
host({ type: 'state', state: state({ apiKeySet: true, loggedIn: true, connection: 'apiKey', connected: true }) });
assert(shown($('apiKeySet')));
assert.strictEqual($('apiKey').value, '', 'the key box is empty');
assert.strictEqual($('subscriptionBtn').textContent, 'Use the Subscription');
host({ type: 'state', state: state({ loggedIn: false }) });
assert.strictEqual($('subscriptionBtn').textContent, 'Log In');
assert.strictEqual(shown($('apiKeySet')), false);
// where its sign-in runs: a terminal, or with VS Code in a browser that browser (note 230)
const subscriptionAbout = () => d.querySelector('#normal [data-way="subscription"] p').textContent;
for (const [o, where] of [[{}, 'a terminal'], [{ takesCode: true }, 'your browser'], [{}, 'a terminal']]) {
  host({ type: 'state', state: state(o) });
  assert.strictEqual(subscriptionAbout(), `Your Claude plan, with Claude Code's own sign-in in ${where}.`);
}
// a refused Log In, where a private window can be opened (note 230, "Where a sign-in opens"): Log In in a Private
// Window beside the refusal, which logs in again with its page in one
const LANDED = 'The sign-in landed on dev@acme.example, which Work already uses, so claude (personal) stays signed out.';
assert.strictEqual(shown($('subscriptionPrivate')), false, 'not until the host offers it');
host({ type: 'verdict', way: 'subscription', text: LANDED, ok: false, canForce: false, privateRetry: true });
assert.deepStrictEqual([shown($('subscriptionPrivate')), $('subscriptionPrivate').textContent, $('verdict-subscription').textContent], [true, 'Log In in a Private Window', LANDED]);
$('subscriptionPrivate').click();
assert.deepStrictEqual([out.pop(), shown($('subscriptionPrivate')), $('verdict-subscription').textContent], [{ type: 'subscription', privateWindow: true }, false, ''], 'pressed: asked, and the refusal goes');
host({ type: 'verdict', way: 'subscription', text: LANDED, ok: false, canForce: false, privateRetry: true });
host({ type: 'verdict', way: 'subscription', text: "The sign-in didn't finish. Press Log In to try again.", ok: false, canForce: false });
assert.strictEqual(shown($('subscriptionPrivate')), false, 'a verdict without it hides it');
host({ type: 'verdict', way: 'subscription', text: LANDED, ok: false, canForce: false, privateRetry: true });
$('subscriptionBtn').click();
assert.deepStrictEqual([out.pop(), shown($('subscriptionPrivate'))], [{ type: 'subscription' }, false], 'Log In again: as before, and the button goes');

// ---- Add a Profile (note 230): the same panel, in add mode (state.add). The host checks and saves, as it does for
// Connect Claude's own ways; the page checks the name first, against the names the host lists
const ADD = (add, more) => state(Object.assign({ add: Object.assign({ names: ['claude (personal)'], chatgpt: true, codexLogin: false, claudeLogin: '', claudeDirFree: false, ownFolders: true }, add) }, more));
const field = (id, v) => { $(id).value = v; };
const verdictOf = (way) => [$('verdict-add-' + way).textContent, $('verdict-add-' + way).className];

// add mode asks for a name first, and lists both vendors' ways
out.length = 0;
host({ type: 'state', state: ADD() });
assert.strictEqual($('title').textContent, 'Add a Profile');
assert.strictEqual([...d.querySelectorAll('input, select')].filter(shown)[0].id, 'addName', 'the name comes first');
assert.deepStrictEqual(ways(), ['signIn', 'gateway', 'apiKey', 'bedrock', 'chatgpt', 'openaiKey', 'codexBedrock'], 'Claude\'s ways, then Codex\'s');
assert.deepStrictEqual(names(), ['Claude sign-in', 'AI gateway', 'Anthropic API key', 'Bedrock', 'ChatGPT sign-in', 'OpenAI API key', 'Bedrock']);
assert.deepStrictEqual([...d.querySelectorAll('.vendor')].filter(shown).map((h) => h.textContent), ['Claude', 'Codex']);
assert.deepStrictEqual([shown($('terminalRow')), shown($('codexNote')), shown($('connected')), shown($('saved'))], [false, false, false, false], 'nothing of Connect Claude\'s own');
assert.strictEqual(awsShown(), false, 'Bedrock not picked: no AWS text');
// each way posts the name with it, trimmed, and its own fields
// a Claude sign-in asks for its account's email beside the name, and Sign In… sends it (note 230)
assert.deepStrictEqual([shown($('addAccount')), d.querySelector('label[for="addAccount"]').textContent, $('addAccount').placeholder], [true, 'Account email', 'you@example.com']);
// every box has the page's look, whatever its type: the email one had the browser's own, short, and white in a dark
// theme, as Get started's had. Read from the rules that apply to it, as jsdom works out no border or font of them
{
  const rules = (e) => [...d.styleSheets].flatMap((s) => [...s.cssRules]).filter((r) => r.selectorText && e.matches(r.selectorText));
  const look = (e) => ['width', 'box-sizing', 'padding', 'font', 'color', 'background', 'border', 'border-radius', 'outline']
    .map((p) => rules(e).map((r) => r.style.getPropertyValue(p)).filter(Boolean).pop() || '');
  const boxes = [...d.querySelectorAll('input, select')].filter((e) => !['checkbox', 'radio'].includes(e.type));
  assert.deepStrictEqual([...new Set(boxes.map((e) => e.type))].sort(), ['email', 'password', 'select-one', 'text']);
  for (const e of boxes) assert.deepStrictEqual(look(e), ['100%', 'border-box', '4px 6px', 'inherit', 'var(--vscode-input-foreground)', 'var(--vscode-input-background)', '1px solid var(--vscode-input-border, var(--vscode-panel-border))', '2px', 'none'], e.id);
}
field('addName', '  Work ');
field('addAccount', 'dev@acme.example');
$('addSignIn').click();
assert.deepStrictEqual(out.pop(), { type: 'addProfile', name: 'Work', vendor: 'claude', way: 'signIn', account: 'dev@acme.example' });
assert.strictEqual(shown($('addUseLogin')), false, 'no login in ~/.claude to offer');
// its sign-in refused, where a private window can be opened (note 230): Sign In in a Private Window, for the profile
// the host names, which signs it in again with its page in one
const REFUSED = 'The sign-in landed on ops@acme.example, not dev@acme.example, so Work stays signed out.';
assert.strictEqual(shown($('addPrivateSignIn')), false, 'not until the host offers it');
host({ type: 'verdict', way: 'signIn', text: REFUSED, ok: false, canForce: false, privateRetry: 'p-7' });
assert.deepStrictEqual([shown($('addPrivateSignIn')), $('addPrivateSignIn').textContent, verdictOf('signIn')], [true, 'Sign In in a Private Window', [REFUSED, 'verdict']]);
$('addPrivateSignIn').click();
assert.deepStrictEqual([out.pop(), shown($('addPrivateSignIn')), verdictOf('signIn')[0]], [{ type: 'privateSignIn', id: 'p-7' }, false, ''], 'pressed: asked for that profile, and the refusal goes');
host({ type: 'verdict', way: 'signIn', text: REFUSED, ok: false, canForce: false, privateRetry: 'p-7' });
host({ type: 'verdict', way: 'signIn', text: 'Sign in in the terminal that opened; this panel notes it when you are done.', ok: true, canForce: false });
assert.strictEqual(shown($('addPrivateSignIn')), false, 'a verdict without it hides it');
// the host's state says whether it still stands: kept in the form it was offered in (Bedrock picked there, say),
// dropped once the panel turns to another Add or a Change…
host({ type: 'verdict', way: 'signIn', text: REFUSED, ok: false, canForce: false, privateRetry: 'p-7' });
host({ type: 'state', state: ADD({ privateRetry: 'p-7' }) });
assert.strictEqual(shown($('addPrivateSignIn')), true, 'still offered');
host({ type: 'state', state: ADD() });
assert.strictEqual(shown($('addPrivateSignIn')), false, 'the panel turned: no longer offered');
$('addPrivateSignIn').click();
assert.notDeepStrictEqual(out[out.length - 1], { type: 'privateSignIn', id: 'p-7' }, 'nothing asked for the old profile');
// the gateway's form is today's: an address, a key, and the optional model names, folded away until wanted (Minor 4)
const NO_MODELS = { ANTHROPIC_MODEL: '', ANTHROPIC_DEFAULT_OPUS_MODEL: '', ANTHROPIC_DEFAULT_SONNET_MODEL: '', ANTHROPIC_DEFAULT_HAIKU_MODEL: '' };
assert.deepStrictEqual([$('addModels').open, [...$('addModels').querySelectorAll('label')].map((l) => l.textContent)], [false, ['Default model (ANTHROPIC_MODEL)', 'Opus (ANTHROPIC_DEFAULT_OPUS_MODEL)', 'Sonnet (ANTHROPIC_DEFAULT_SONNET_MODEL)', 'Haiku (ANTHROPIC_DEFAULT_HAIKU_MODEL)']]);
field('addBaseUrl', ' https://llm.acme.example/api '); field('addGatewayKey', ' sk-gw-1\n'); $('addGatewayBtn').click();
assert.deepStrictEqual(out.pop(), { type: 'addProfile', name: 'Work', vendor: 'claude', way: 'gateway', baseUrl: 'https://llm.acme.example/api', key: 'sk-gw-1', models: NO_MODELS, force: false });
host({ type: 'verdict', way: 'gateway', text: 'The gateway gave an unexpected answer (HTTP 500).', ok: false, canForce: true });
assert.deepStrictEqual([verdictOf('gateway')[0], shown($('addGatewayForce'))], ['The gateway gave an unexpected answer (HTTP 500).', true]);
field('add-ANTHROPIC_MODEL', ' router-auto '); field('add-ANTHROPIC_DEFAULT_HAIKU_MODEL', 'small');
$('addGatewayForce').click();
assert.deepStrictEqual(out.pop(), { type: 'addProfile', name: 'Work', vendor: 'claude', way: 'gateway', baseUrl: 'https://llm.acme.example/api', key: 'sk-gw-1', models: Object.assign({}, NO_MODELS, { ANTHROPIC_MODEL: 'router-auto', ANTHROPIC_DEFAULT_HAIKU_MODEL: 'small' }), force: true }, 'Save anyway saves unchecked; the names trimmed');
field('addApiKey', ' sk-ant-1\n'); $('addApiKeyBtn').click();
assert.deepStrictEqual(out.pop(), { type: 'addProfile', name: 'Work', vendor: 'claude', way: 'apiKey', key: 'sk-ant-1' });
assert.deepStrictEqual([$('addApiKey').type, $('addGatewayKey').type, $('addOpenaiKey').type], ['password', 'password', 'password']);
$('addBedrockPick').click(); assert.deepStrictEqual(out.pop(), { type: 'bedrockPick' });
host({ type: 'state', state: ADD({}, { bedrockOpen: true, profiles: [{ name: 'dev', region: 'eu-west-1' }], bedrock: { profile: '', region: 'us-east-2' } }) });
assert.deepStrictEqual([shown($('addBedrockPick')), shown($('addBedrockForm')), $('addName').value], [false, true, '  Work '], 'the form opens; the name stays as typed');
assert.deepStrictEqual([...$('addAwsProfile').options].map((o) => o.value), ['', 'dev']);
$('addAwsProfile').value = 'dev'; $('addAwsProfile').dispatchEvent(new w.Event('change'));
assert.strictEqual($('addRegion').value, 'eu-west-1', 'the profile\'s region');
$('addBedrockBtn').click();
assert.deepStrictEqual(out.pop(), { type: 'addProfile', name: 'Work', vendor: 'claude', way: 'bedrock', profile: 'dev', region: 'eu-west-1', force: false });
$('addChatgptBtn').click();
assert.deepStrictEqual(out.pop(), { type: 'addProfile', name: 'Work', vendor: 'codex', way: 'chatgpt' });
assert.strictEqual($('addChatgptBtn').textContent, 'Log In…', 'no ChatGPT login on the machine: Log In');
field('addOpenaiKey', ' sk-proj-1 '); $('addOpenaiKeyBtn').click();
assert.deepStrictEqual(out.pop(), { type: 'addProfile', name: 'Work', vendor: 'codex', way: 'openaiKey', key: 'sk-proj-1' });
$('addCodexBedrockBtn').click();
assert.deepStrictEqual(out.pop(), { type: 'addProfile', name: 'Work', vendor: 'codex', way: 'bedrock', force: false });
// a verdict goes under its way; one that is fine reads as fine; Added clears the form
host({ type: 'verdict', way: 'apiKey', text: 'Anthropic rejected the key.', ok: false, canForce: false });
assert.deepStrictEqual(verdictOf('apiKey'), ['Anthropic rejected the key.', 'verdict']);
host({ type: 'added', way: 'openaiKey', text: 'Added Work.' });
assert.deepStrictEqual([verdictOf('openaiKey'), verdictOf('apiKey')[0], $('addName').value, $('addOpenaiKey').value, $('add-ANTHROPIC_MODEL').value, $('addAccount').value], [['Added Work.', 'verdict ok'], '', '', '', '', '']);
// ~/.claude's login, free to use: whose, and Use This Login beside a sign-in of its own; a ChatGPT login: Use This Login
host({ type: 'state', state: ADD({ claudeDirFree: true, claudeLogin: 'dev@acme.example', codexLogin: true }) });
assert(/dev@acme\.example/.test($('addSignInAbout').textContent), 'whose login ~/.claude holds');
field('addName', 'Mine'); field('addAccount', 'ops@acme.example');
$('addUseLogin').click();
assert.deepStrictEqual(out.pop(), { type: 'addProfile', name: 'Mine', vendor: 'claude', way: 'signIn', useLogin: true });
assert.strictEqual($('addChatgptBtn').textContent, 'Use This Login');
// a Claude sign-in's words on where it runs, as Connect Claude's: into ~/.claude while that is free, else a folder of its own
for (const [more, where] of [[{}, 'a terminal'], [{ takesCode: true }, 'your browser']]) {
  for (const [free, folder] of [[true, '~/.claude'], [false, "a folder of the profile's own, which shares ~/.claude's settings, skills and conversations"]]) {
    host({ type: 'state', state: ADD({ claudeDirFree: free }, more) });
    assert.strictEqual($('addSignInAbout').textContent, `Your Claude plan, or your company's: Claude Code's own sign-in, in ${where}, into ${folder}.`);
  }
}
// ChatGPT's sign-in is offered while no profile has it
host({ type: 'state', state: ADD({ chatgpt: false }) });
assert.deepStrictEqual(ways(), ['signIn', 'gateway', 'apiKey', 'bedrock', 'openaiKey', 'codexBedrock']);
// on Windows, with ~/.claude another profile's: no second sign-in, said
host({ type: 'state', state: ADD({ ownFolders: false }) });
assert.deepStrictEqual([shown($('addSignIn')), shown($('addUseLogin')), $('addSignInAbout').textContent],
  [false, false, "~/.claude is another profile's, and a sign-in in a folder of its own isn't offered on Windows."]);

// a taken name is said and nothing is posted
host({ type: 'state', state: ADD({ names: ['claude (personal)', 'Work'] }) });
out.length = 0;
field('addName', ' WORK '); field('addApiKey', 'sk-ant-2'); $('addApiKeyBtn').click();
assert.deepStrictEqual([out, verdictOf('name')], [[], ['"WORK" is taken.', 'verdict']], 'the name, said by the name box; nothing posted');
field('addName', '   '); $('addSignIn').click();
assert.deepStrictEqual([out, verdictOf('name')[0]], [[], 'A profile needs a name.']);
field('addName', 'Work 2'); $('addApiKeyBtn').click();
assert.deepStrictEqual([out.pop(), verdictOf('name')[0]], [{ type: 'addProfile', name: 'Work 2', vendor: 'claude', way: 'apiKey', key: 'sk-ant-2' }, ''], 'a free name goes');

// ---- Change… (R12, R54): add mode on one profile: its way's section alone, its name and settings filled in, its key
// never; each post names the profile changed
const GW_EDIT = { id: 'p-gw', name: 'Work GW', vendor: 'claude', way: 'gateway', section: 'gateway', keySet: true, baseUrl: 'https://llm.acme.example/api', models: Object.assign({}, NO_MODELS, { ANTHROPIC_MODEL: 'router-auto' }) };
out.length = 0;
host({ type: 'state', state: ADD({ edit: GW_EDIT }) });
assert.deepStrictEqual([$('title').textContent, ways(), [...d.querySelectorAll('.vendor')].filter(shown).length], ['Change a Profile', ['gateway'], 0], 'its way alone; no other to pick');
assert.deepStrictEqual([$('addName').value, $('addBaseUrl').value, $('addGatewayKey').value, $('add-ANTHROPIC_MODEL').value, $('addModels').open, shown($('addGatewayKeySet'))], ['Work GW', 'https://llm.acme.example/api', '', 'router-auto', true, true], 'filled in; a key saved is said, never shown');
assert.strictEqual($('addAbout').textContent, 'Change its name, its icon, or its settings. Its way stays: for another way, add a profile.');
$('addGatewayBtn').click();
assert.deepStrictEqual(out.pop(), { type: 'addProfile', name: 'Work GW', vendor: 'claude', way: 'gateway', baseUrl: 'https://llm.acme.example/api', key: '', models: GW_EDIT.models, force: false, edit: 'p-gw' }, 'no key typed: the saved one stays');
field('addName', ' Work 2 '); field('addGatewayKey', 'sk-gw-2'); $('addGatewayBtn').click();
assert.deepStrictEqual([out.pop().name, out.length], ['Work 2', 0], 'renamed with it');
host({ type: 'added', way: 'gateway', text: 'Saved Work 2.' });
assert.deepStrictEqual([verdictOf('gateway'), $('addName').value, $('addBaseUrl').value, $('addGatewayKey').value, $('add-ANTHROPIC_MODEL').value], [['Saved Work 2.', 'verdict ok'], ' Work 2 ', 'https://llm.acme.example/api', '', 'router-auto'], 'saved: the key box emptied, the rest as saved');
// a Bedrock profile: its form open on its own AWS profile and region
host({ type: 'state', state: ADD({ edit: { id: 'p-aws', name: 'AWS', vendor: 'claude', way: 'bedrock', section: 'bedrock' } }, { bedrockOpen: true, profiles: [{ name: 'dev', region: 'eu-west-1' }, { name: 'prod', region: 'us-west-2' }], bedrock: { profile: 'prod', region: 'us-west-2' } }) });
assert.deepStrictEqual([ways(), shown($('addBedrockForm')), shown($('addBedrockPick')), $('addAwsProfile').value, $('addRegion').value, $('addName').value], [['bedrock'], true, false, 'prod', 'us-west-2', 'AWS'], 'another profile: the form filled anew');
$('addBedrockBtn').click();
assert.deepStrictEqual(out.pop(), { type: 'addProfile', name: 'AWS', vendor: 'claude', way: 'bedrock', profile: 'prod', region: 'us-west-2', force: false, edit: 'p-aws' });
// a key profile: a saved key said; Codex's Bedrock: its check alone
host({ type: 'state', state: ADD({ edit: { id: 'p-oa', name: 'OpenAI', vendor: 'codex', way: 'openaiKey', section: 'openaiKey', keySet: true } }) });
assert.deepStrictEqual([ways(), shown($('addOpenaiKeySet')), shown($('addApiKeySet')), shown($('addGatewayKeySet'))], [['openaiKey'], true, false, false]);
$('addOpenaiKeyBtn').click();
assert.deepStrictEqual(out.pop(), { type: 'addProfile', name: 'OpenAI', vendor: 'codex', way: 'openaiKey', key: '', edit: 'p-oa' });
host({ type: 'state', state: ADD({ edit: { id: 'p-cb', name: 'Codex AWS', vendor: 'codex', way: 'bedrock', section: 'codexBedrock' } }) });
assert.deepStrictEqual([ways(), shown($('addOpenaiKeySet'))], [['codexBedrock'], false]);
$('addCodexBedrockBtn').click();
assert.deepStrictEqual(out.pop(), { type: 'addProfile', name: 'Codex AWS', vendor: 'codex', way: 'bedrock', force: false, edit: 'p-cb' });
// removed meanwhile, in another window: said, and no form
host({ type: 'state', state: ADD({ edit: { id: 'p-cb', gone: true } }) });
assert.deepStrictEqual([ways(), shown($('addName')), $('addAbout').textContent], [[], false, 'This profile is no longer listed: it was removed, in another window say.']);
// Change…'s Icon row (note 230): a tile for each icon offered, named, the way's own reading default; a radio group whose
// arrows move the pick; the pick posted only once picked here
assert(/Content-Security-Policy[^>]*img-src x/.test(raw), 'the tiles\' pictures may load');
const TILES = [
  { id: 'claude', name: 'Claude', light: 'vscode-resource://host/claude.svg', dark: 'vscode-resource://host/claude.svg', own: false },
  { id: 'codex', name: 'Codex', light: 'vscode-resource://host/knot-black.svg', dark: 'vscode-resource://host/knot-white.svg', own: false },
  { id: 'cube', name: 'Bedrock', light: 'vscode-resource://host/cube-light.svg', dark: 'vscode-resource://host/cube-dark.svg', own: true },
  { id: 'company', name: 'Acme Works', light: 'vscode-resource://host/mark-black.svg', dark: 'vscode-resource://host/mark-white.svg', own: false },
];
const BED_EDIT = { id: 'p-aws', name: 'AWS', vendor: 'claude', way: 'bedrock', section: 'bedrock' };
const BED_FORM = { bedrockOpen: true, profiles: [], bedrock: { profile: '', region: 'us-east-1' } };
const radios = () => [...d.querySelectorAll('#addIcons [role=radio]')];
const checked = () => radios().filter((r) => r.getAttribute('aria-checked') === 'true').map((r) => r.dataset.icon);
const press = (el, key) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
host({ type: 'state', state: ADD({ edit: BED_EDIT, icons: TILES, icon: 'cube' }, BED_FORM) });
assert.deepStrictEqual([shown($('addIconBox')), $('addIcons').getAttribute('role'), $('addAbout').textContent], [true, 'radiogroup', 'Change its name, its icon, or its settings. Its way stays: for another way, add a profile.']);
const AFTER = w.Node.DOCUMENT_POSITION_FOLLOWING;
assert(($('addNameBox').compareDocumentPosition($('addIconBox')) & AFTER) && ($('addIconBox').compareDocumentPosition(d.querySelector('#add section.way')) & AFTER), 'the name, then the Icon row, then the way\'s form');
assert.deepStrictEqual(radios().map((r) => [r.dataset.icon, r.querySelector('.tn').textContent, r.querySelector('.td') ? r.querySelector('.td').textContent : '', r.getAttribute('aria-checked')]),
  [['claude', 'Claude', '', 'false'], ['codex', 'Codex', '', 'false'], ['cube', 'Bedrock', 'default', 'true'], ['company', 'Acme Works', '', 'false']]);
assert.deepStrictEqual([...radios()[1].querySelectorAll('img')].map((i) => [i.className, i.getAttribute('src')]), [['light', TILES[1].light], ['dark', TILES[1].dark]]);
$('addBedrockBtn').click();
assert.strictEqual('icon' in out.pop(), false, 'nothing picked here: no icon');
press(radios()[2], 'ArrowRight');
assert.deepStrictEqual([checked(), d.activeElement.dataset.icon], [['company'], 'company'], 'the arrow moves the pick and the focus');
press(radios()[3], 'ArrowRight');
assert.deepStrictEqual(checked(), ['claude'], 'round to the first');
radios()[1].click();
$('addBedrockBtn').click();
assert.strictEqual(out.pop().icon, 'codex', 'the pick posted');
host({ type: 'state', state: ADD({ edit: BED_EDIT, icons: TILES, icon: 'cube' }, BED_FORM) });
assert.deepStrictEqual(checked(), ['codex'], 'the same profile again: the pick stays');
host({ type: 'added', way: 'bedrock', text: 'Saved AWS.' });
host({ type: 'state', state: ADD({ edit: BED_EDIT, icons: TILES, icon: 'codex' }, BED_FORM) });
$('addBedrockBtn').click();
assert.deepStrictEqual([checked(), 'icon' in out.pop()], [['codex'], false], 'saved: its icon now, and no pick');
// no tile is the profile's icon: an OpenAI key's own, Codex's, isn't offered without the Codex extension. None is
// checked, and the first is the row's tab stop, unchecked until it is picked, so the keyboard still reaches the row
const OAI_EDIT = { id: 'p-oa', name: 'OpenAI', vendor: 'codex', way: 'openaiKey', section: 'openaiKey', keySet: true };
host({ type: 'state', state: ADD({ edit: OAI_EDIT, icons: [TILES[0], TILES[2]].map((t) => Object.assign({}, t, { own: false })), icon: null }) });
assert.deepStrictEqual(radios().map((r) => [r.dataset.icon, r.getAttribute('aria-checked'), r.tabIndex]), [['claude', 'false', 0], ['cube', 'false', -1]], 'none checked; the first in the tab order');
radios()[0].focus();
assert.deepStrictEqual([d.activeElement.dataset.icon, checked()], ['claude', []], 'reached, not picked');
press(radios()[0], 'ArrowRight');
assert.deepStrictEqual([checked(), d.activeElement.dataset.icon, radios().map((r) => r.tabIndex)], [['cube'], 'cube', [-1, 0]], 'the arrow picks the second');
$('addOpenaiKeyBtn').click();
assert.strictEqual(out.pop().icon, 'cube', 'the pick posted');
// a sign-in's line, its Save and the pick
const LINE = 'Claude sign-in, as dev@acme.example. To sign in as another account, remove the profile and add it again.';
host({ type: 'state', state: ADD({ edit: { id: 'p-1', name: 'Work', vendor: 'claude', way: 'signIn', section: 'line', line: LINE }, icons: TILES, icon: 'claude' }) });
assert.deepStrictEqual([ways(), $('addLine').textContent, $('addLineBtn').textContent, $('addAbout').textContent], [['line'], LINE, 'Save', 'Change its name, or its icon.']);
radios()[2].click(); $('addLineBtn').click();
assert.deepStrictEqual(out.pop(), { type: 'addProfile', name: 'Work', vendor: 'claude', way: 'signIn', icon: 'cube', edit: 'p-1' });
host({ type: 'state', state: ADD({}) });
assert.deepStrictEqual([shown($('addIconBox')), ways().includes('line')], [false, false], 'Add a Profile: neither');
// back to Add: every way again, and an empty form, whose posts name no profile
host({ type: 'state', state: ADD() });
assert.deepStrictEqual([$('title').textContent, ways().length, shown($('addName')), $('addName').value, $('addBaseUrl').value, $('add-ANTHROPIC_MODEL').value, $('addModels').open, $('addAbout').textContent], ['Add a Profile', 7, true, '', '', '', false, 'A profile is one way to run Claude or Codex, under a name of yours. A tab is put on a profile in its footer.']);
field('addName', 'Fresh'); $('addCodexBedrockBtn').click();
assert.deepStrictEqual(out.pop(), { type: 'addProfile', name: 'Fresh', vendor: 'codex', way: 'bedrock', force: false });

// ---- the Label box (note 232): a Claude sign-in's, which the host says by sending `label`, the one the profile has
const LABEL_ABOUT = 'Accounts with the same label make a group. Leave it empty for none.';
const labelBox = () => [shown($('addLabelBox')), $('addLabel').value];
// Add a Profile: in the Claude sign-in's section, under Account email, above its buttons
host({ type: 'state', state: ADD({ label: '' }) });
assert.deepStrictEqual([labelBox(), d.querySelector('label[for="addLabel"]').textContent, $('addLabelBox').querySelector('p').textContent, $('addLabel').maxLength], [[true, ''], 'Label', LABEL_ABOUT, 40]);
assert.deepStrictEqual([$('addLabelBox').closest('.way').dataset.way, $('addLabelBox').previousElementSibling.id, $('addLabelBox').nextElementSibling.contains($('addSignIn'))], ['signIn', 'addAccountBox', true]);
field('addName', 'Third'); field('addAccount', 'third@example.com'); field('addLabel', ' personal ');
$('addSignIn').click();
assert.deepStrictEqual(out.pop(), { type: 'addProfile', name: 'Third', vendor: 'claude', way: 'signIn', account: 'third@example.com', label: 'personal' });
// no other way has one
$('addApiKeyBtn').click(); assert.strictEqual('label' in out.pop(), false);
$('addChatgptBtn').click(); assert.strictEqual('label' in out.pop(), false);
host({ type: 'added', way: 'signIn', text: 'Added Third.' });
assert.deepStrictEqual(labelBox(), [true, ''], 'emptied with the form');
// what the host sends meanwhile leaves the focus in it
$('addLabel').focus(); host({ type: 'state', state: ADD({ label: '' }) });
assert.strictEqual(d.activeElement, $('addLabel'));
host({ type: 'state', state: ADD({ label: '', claudeDirFree: true, claudeLogin: 'first@example.com' }) });
field('addName', 'Mine'); field('addLabel', 'personal'); $('addUseLogin').click();
assert.deepStrictEqual(out.pop(), { type: 'addProfile', name: 'Mine', vendor: 'claude', way: 'signIn', useLogin: true, label: 'personal' });
// with no sign-in to be had here, no box for one
host({ type: 'state', state: ADD({ label: '', ownFolders: false }) });
assert.strictEqual(shown($('addLabelBox')), false);
host({ type: 'state', state: ADD({ label: '', ownFolders: false, claudeDirFree: true, claudeLogin: 'first@example.com' }) });
assert.strictEqual(shown($('addLabelBox')), true, 'Use This Login alone takes it');
// Change a Profile: under the name and icon, filled with the profile's; the box it was added with is emptied
const SIGN_IN_EDIT = (more) => ADD({ edit: Object.assign({ id: 'p-1', name: 'Work', vendor: 'claude', way: 'signIn', section: 'line', line: LINE }, more), icons: TILES, icon: 'claude' });
field('addLabel', 'typed in Add');
host({ type: 'state', state: SIGN_IN_EDIT({ label: 'personal' }) });
assert.deepStrictEqual([labelBox(), $('addLabelBox').closest('.way'), $('addLabelBox').previousElementSibling.id], [[true, 'personal'], null, 'addIconBox']);
assert($('addLabelBox').compareDocumentPosition(d.querySelector('#add section.way')) & AFTER, 'above the way\'s form');
field('addLabel', ' Work '); $('addLineBtn').click();
assert.deepStrictEqual(out.pop(), { type: 'addProfile', name: 'Work', vendor: 'claude', way: 'signIn', label: 'Work', edit: 'p-1' });
host({ type: 'state', state: SIGN_IN_EDIT({ label: 'Work' }) });
host({ type: 'added', way: 'line', text: 'Saved Work.' });
assert.deepStrictEqual(labelBox(), [true, 'Work'], 'as it was kept');
field('addLabel', ''); $('addLineBtn').click();
assert.strictEqual(out.pop().label, '', 'emptied: sent, to take the label off');
// a box the user left as it was filled sends none: the label may have been changed elsewhere since
host({ type: 'state', state: SIGN_IN_EDIT({ label: 'personal' }) });
field('addName', 'Work 3'); $('addLineBtn').click();
assert.strictEqual('label' in out.pop(), false, 'untouched');
field('addLabel', 'other'); field('addLabel', ' personal '); $('addLineBtn').click();
assert.strictEqual('label' in out.pop(), false, 'typed back to what it was');
field('addLabel', 'other'); $('addLineBtn').click();
assert.strictEqual(out.pop().label, 'other', 'typed over');
// a profile with a box is said to have one, and the box says what its words are about
assert.deepStrictEqual([$('addAbout').textContent, $('addLabel').getAttribute('aria-describedby'), $('addLabelAbout').textContent], ['Change its name, its icon or its label.', 'addLabelAbout', LABEL_ABOUT]);
host({ type: 'state', state: SIGN_IN_EDIT({}) });
assert.strictEqual($('addAbout').textContent, 'Change its name, or its icon.');
// one that can't have a label (a gateway, ChatGPT, the company's), and one gone: no box, and none sent
host({ type: 'state', state: ADD({ edit: GW_EDIT }) });
assert.deepStrictEqual(labelBox(), [false, '']);
$('addGatewayBtn').click(); assert.strictEqual('label' in out.pop(), false);
host({ type: 'state', state: SIGN_IN_EDIT({}) });
$('addLineBtn').click(); assert.deepStrictEqual([shown($('addLabelBox')), 'label' in out.pop()], [false, false]);
host({ type: 'state', state: SIGN_IN_EDIT({ label: 'personal' }) });
host({ type: 'state', state: ADD({ edit: { id: 'p-1', gone: true } }) });
assert.strictEqual(shown($('addLabelBox')), false);
// and back to Add: in the sign-in's section again, empty
host({ type: 'state', state: ADD({ label: '' }) });
assert.deepStrictEqual([labelBox(), $('addLabelBox').closest('.way').dataset.way], [[true, ''], 'signIn']);
// what Change… was filled with is nothing to Add: the same label typed there is sent
field('addName', 'Again'); field('addLabel', 'personal'); $('addSignIn').click();
assert.strictEqual(out.pop().label, 'personal');
// an Add told of no label shows none
host({ type: 'state', state: ADD() });
assert.strictEqual(shown($('addLabelBox')), false);

// back in Connect Claude's own mode: its four ways and its title
host({ type: 'state', state: state() });
assert.deepStrictEqual([$('title').textContent, ways()], ['Connect Claude', ['gateway', 'subscription', 'apiKey', 'bedrock']]);
assert(shown($('terminalRow')));

console.log('connectClaude page tests passed');
