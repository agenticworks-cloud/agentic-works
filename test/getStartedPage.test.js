'use strict';
// The Get started page, run in a DOM (jsdom from parts/agents) and driven as the host drives it.
const assert = require('node:assert');
const path = require('node:path');

const root = path.join(__dirname, '..');
const { JSDOM, VirtualConsole } = require(require.resolve('jsdom', { paths: [path.join(root, 'parts', 'agents')] }));
const { getStartedHtml } = require(path.join(root, 'src', 'getStartedPage'));

const virtualConsole = new VirtualConsole();
virtualConsole.on('jsdomError', (e) => { console.error('PAGE SCRIPT ERROR:', (e.detail && e.detail.message) || e.message); process.exitCode = 1; });
const raw = getStartedHtml({ nonce: 'n', cspSource: 'x' });
assert(/Content-Security-Policy[^>]*script-src 'nonce-n';/.test(raw), 'its script runs by nonce only');
assert(!/script-src[^;]*unsafe-inline/.test(raw), 'no inline scripts allowed');
assert(!/\son[a-z]+=/i.test(raw), 'no inline handlers');
const html = raw.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '');
const out = [];
const dom = new JSDOM(html, { runScripts: 'dangerously', virtualConsole, beforeParse(w) { w.acquireVsCodeApi = () => ({ postMessage: (m) => out.push(JSON.parse(JSON.stringify(m))) }); } });
const w = dom.window, d = w.document;
const host = (m) => w.dispatchEvent(new w.MessageEvent('message', { data: m }));
const shown = (el) => { for (let e = el; e && e !== d.body; e = e.parentElement) if (e.hidden) return false; return true; };
const step = (id) => d.querySelector(`.step[data-id="${id}"]`);
const open = () => [...d.querySelectorAll('.step.open')].map((s) => s.dataset.id);
const button = (el, text) => [...el.querySelectorAll('button')].find((b) => b.textContent === text && shown(b));
const st = (o) => Object.assign({ title: 'Get started with Agentic Works', steps: [], claude: { companyGateway: '' }, github: { logins: [] }, teams: { rowId: '' }, jira: { rowId: '', site: '', email: '', form: true }, parts: [] }, o);
const S = (id, name, done = false, waiting = '') => ({ id, name, done, waiting });
// a step for one of the company's tools: `tool`, its id, says whose row the step holds
const T = (tool, name, done = false) => ({ ...S('tool:' + tool, name, done), tool });

assert.deepStrictEqual(out, [{ type: 'ready' }], 'the page asks for its state');
assert.strictEqual(d.title, 'Get started');

// ---- a company gateway
host({ type: 'state', state: st({ title: 'Get started with Example Works', claude: { companyGateway: 'Example Gateway' },
  steps: [S('github', 'Sign in to GitHub', true), S('claude', 'Connect Example Gateway'), S('parts', 'Choose your parts')] }) });
assert.strictEqual(d.querySelector('h1').textContent, 'Get started with Example Works');
assert.deepStrictEqual([...d.querySelectorAll('.step')].map((s) => s.querySelector('.name').textContent), ['Sign in to GitHub', 'Connect Example Gateway', 'Choose your parts']);
assert.deepStrictEqual(open(), ['claude'], 'the first step not done is open');
assert.ok(step('github').classList.contains('done'));
assert.ok(!step('claude').classList.contains('done'));
assert.ok(shown(step('github').querySelector('.tick')), 'a done step has its tick');
assert.ok(!shown(step('claude').querySelector('.tick')));
assert.ok(!shown(step('github').querySelector('.body')), 'a closed step hides its controls');
// the company gateway in place: no Base URL, a Key; Check and save posts and empties the field
assert.ok(out.some((m) => m.type === 'agents' && m.request.type === 'gatewayReady'));
assert.ok(out.some((m) => m.type === 'agents' && m.request.type === 'ready'));
const claude = step('claude');
assert.ok(claude.textContent.includes('Example Gateway'));
assert.strictEqual([...claude.querySelectorAll('input')].filter(shown).some((i) => /base url/i.test(i.placeholder || '') || i.id === 'baseUrl'), false, 'no Base URL');
assert.ok(!button(claude, 'Log In'), 'the other ways are not offered');
button(claude, 'Get a key').click();
assert.deepStrictEqual(out.pop(), { type: 'agents', request: { type: 'getKey' } });
const key = claude.querySelector('input[type=password]');
assert.ok(shown(key));
key.value = ' k-1 '; [...claude.querySelectorAll('button')].find((b) => b.textContent === 'Check and save').click();
assert.deepStrictEqual(out.pop(), { type: 'agents', request: { type: 'gatewaySave', baseUrl: '', token: 'k-1', models: {}, force: false } });
assert.strictEqual(key.value, '');
host({ type: 'agents', replies: [{ type: 'gatewayVerdict', text: 'Example Gateway rejected the key.', canForce: false }] });
assert.ok(claude.textContent.includes('Example Gateway rejected the key.'));
host({ type: 'agents', error: "Agents (Claude Code and Codex) isn't running." });
assert.ok(claude.textContent.includes("isn't running."));
// the terminal box is there too
const terminal = [...claude.querySelectorAll('input[type=checkbox]')].find(shown);
assert.ok(terminal, 'the terminal box');
terminal.checked = true; terminal.dispatchEvent(new w.Event('change'));
assert.deepStrictEqual(out.pop(), { type: 'agents', request: { type: 'terminal', on: true } });
host({ type: 'agents', replies: [{ type: 'state', state: { company: { gatewayName: 'Example Gateway' }, connection: 'gateway', connected: true, terminal: { on: false } } }] });
assert.strictEqual(terminal.checked, false, 'the box follows the state');
// a step's name toggles it
step('github').querySelector('.name').click(); assert.deepStrictEqual(open().sort(), ['claude', 'github']);
step('github').querySelector('.name').click(); assert.deepStrictEqual(open(), ['claude']);
assert.strictEqual(out.filter((m) => m.type === 'agents' && m.request.type === 'gatewayReady').length, 1, 'asked once, when the step first opened');

// github: signed in as, Add Another Account
host({ type: 'state', state: st({ github: { logins: ['a', 'b'] }, steps: [S('github', 'Sign in to GitHub', true)] }) });
const signedInAs = () => [...step('github').querySelectorAll('p')].map((e) => e.textContent).find((t) => t.startsWith('Signed in'));
assert.strictEqual(signedInAs(), 'Signed in as a, b.', 'which one gh uses only when it is known, and gh has several');
assert.ok(!step('claude'), 'steps not shown are gone');
assert.deepStrictEqual(open(), [], 'every step done: none opens by itself');
step('github').querySelector('.name').click();
button(step('github'), 'Add Another Account').click();
assert.deepStrictEqual(out.pop(), { type: 'github', add: true });
host({ type: 'state', state: st({ github: { logins: ['lee-acme', 'lee'], uses: 'lee-acme' }, steps: [S('github', 'Sign in to GitHub', true)] }) });
assert.strictEqual(signedInAs(), 'Signed in as lee-acme, lee. gh and git use lee-acme.');
assert.ok(!step('github').textContent.includes('Add a GitHub account'), "the Connections page's");
host({ type: 'state', state: st({ steps: [S('github', 'Sign in to GitHub', false, 'Waiting for the sign-in in the terminal…')] }) });
assert.ok(!step('github').textContent.includes('Signed in as'));
button(step('github'), 'Sign In to GitHub').click();
assert.deepStrictEqual(out.pop(), { type: 'github' });
// a waiting line in its step
const waiting = step('github').querySelector('.waiting');
assert.strictEqual(waiting.textContent, 'Waiting for the sign-in in the terminal…');   // any waiting text, as the host sends it
assert.ok(shown(waiting));
host({ type: 'state', state: st({ steps: [S('github', 'Sign in to GitHub')] }) });
assert.ok(!shown(step('github').querySelector('.waiting')));
// GitHub's sign-in on the page: while it starts, Cancel alone (to 1.1.13 nothing: a sign-in that stayed there could
// only be waited out); its code in place with Copy code & open and Cancel
const ghStep = (github, waitingText = '') => host({ type: 'state', state: st({ github: { logins: [], running: false, phase: '', code: null, note: '', ...github }, steps: [S('github', 'Sign in to GitHub', false, waitingText)] }) });
const ghButtons = () => [...step('github').querySelectorAll('button')].filter(shown).map((b) => b.textContent);
ghStep({ running: true, phase: 'starting' }, "Starting GitHub's sign-in…");
assert.deepStrictEqual(ghButtons(), ['Cancel'], 'starting: no Sign In, and it can be cancelled');
assert.ok(!shown(step('github').querySelector('.signInCode')));
button(step('github'), 'Cancel').click();
assert.deepStrictEqual(out.pop(), { type: 'githubCancel' });
// gh waits on a code the page couldn't read: GitHub's page to paste it on (gh may have copied it), and Cancel
ghStep({ running: true, phase: 'nocode' }, "This page couldn't read the code gh printed.");
assert.deepStrictEqual(ghButtons(), ['Open GitHub', 'Cancel']);
assert.ok(!shown(step('github').querySelector('.signInCode')), 'no code to show');
button(step('github'), 'Open GitHub').click();
assert.deepStrictEqual(out.pop(), { type: 'githubOpenPage' });
button(step('github'), 'Cancel').click();
assert.deepStrictEqual(out.pop(), { type: 'githubCancel' });
// git being set up: gh is signed in by now, and stopping here would leave git not set up; nothing to press
ghStep({ running: true, phase: 'finishing' }, 'Setting up git to use your sign-in…');
assert.deepStrictEqual(ghButtons(), []);
ghStep({ running: true, phase: 'code', code: { userCode: 'AB12-CD34', verificationUri: 'https://github.com/login/device' } }, 'Copy the code, then enter it on GitHub in your browser.');
assert.deepStrictEqual(ghButtons(), ['Copy code & open', 'Cancel'], 'the code\'s own two');
const ghCode = step('github').querySelector('.signInCode');
assert.ok(shown(ghCode));
assert.strictEqual(ghCode.querySelector('.userCode').textContent, 'AB12-CD34');
assert.ok(ghCode.textContent.includes('https://github.com/login/device') && !ghCode.querySelector('a'), 'the address is text');
button(step('github'), 'Copy code & open').click();
assert.deepStrictEqual(out.pop(), { type: 'githubCopyCode' });
button(step('github'), 'Cancel').click();
assert.deepStrictEqual(out.pop(), { type: 'githubCancel' });
// it failed: the reason, and Sign In to GitHub to try again
ghStep({ note: "GitHub's sign-in didn't finish: error: access_denied" });
assert.ok(!shown(ghCode), 'the code goes');
const ghNote = step('github').querySelector('.note');
assert.ok(shown(ghNote));
assert.strictEqual(ghNote.textContent, "GitHub's sign-in didn't finish: error: access_denied");
assert.ok(button(step('github'), 'Sign In to GitHub'));
ghStep({});
assert.ok(!shown(ghNote));
// signed in with a note (git not set up): the note shows beside who is signed in
host({ type: 'state', state: st({ github: { logins: ['octocat'], running: false, code: null, note: "Signed in to GitHub, but git isn't set up to use it: run gh auth setup-git in a terminal." }, steps: [S('github', 'Sign in to GitHub', true)] }) });
step('github').querySelector('.name').click();   // a done step opens when its name is clicked
assert.ok(shown(ghNote) && step('github').textContent.includes('Signed in as octocat.'));

// ---- no company gateway: the four ways inline
out.length = 0;
host({ type: 'state', state: st({ steps: [S('claude', 'Connect Claude'), S('skillPack', 'Agentic Development Skill Pack'), T('docs', 'Connect Example Docs'), S('codebase', 'Search your code')] }) });
const c = step('claude');
assert.deepStrictEqual(open(), ['claude']);
for (const name of ['An LLM gateway', 'Claude subscription', 'Anthropic API key', 'AWS Bedrock']) assert.ok(c.textContent.includes(name), name);
host({ type: 'agents', replies: [{ type: 'gatewayState', state: { baseUrl: 'https://gw.example.com', tokenSet: true, models: {} } },
  { type: 'state', state: { company: null, connection: null, connected: false, terminal: { on: false }, apiKeySet: false, bedrockOpen: false, profiles: [], loggedIn: false } }] });
const baseUrl = c.querySelector('input[name=baseUrl]');
assert.strictEqual(baseUrl.value, 'https://gw.example.com');
assert.ok(shown(baseUrl));
const gwToken = c.querySelector('input[name=gatewayToken]');
assert.strictEqual(gwToken.type, 'password');
gwToken.value = ' t-1 ';
const gwSection = c.querySelector('.way[data-way="gateway"]');
button(gwSection, 'Check and save').click();
assert.deepStrictEqual(out.pop(), { type: 'agents', request: { type: 'gatewaySave', baseUrl: 'https://gw.example.com', token: 't-1', models: {}, force: false } });
assert.strictEqual(gwToken.value, '');
assert.ok(!button(gwSection, 'Save anyway'));
host({ type: 'agents', replies: [{ type: 'gatewayVerdict', text: 'The gateway answered oddly.', canForce: true }] });
assert.ok(gwSection.textContent.includes('The gateway answered oddly.'));
button(gwSection, 'Save anyway').click();
assert.deepStrictEqual(out.pop(), { type: 'agents', request: { type: 'gatewaySave', baseUrl: 'https://gw.example.com', token: 't-1', models: {}, force: true } });
assert.ok(!button(gwSection, 'Save anyway'));
// typing after an unexpected answer: Save anyway goes, and the held token with it
for (const edit of [() => { baseUrl.value = 'https://other.example.com'; baseUrl.dispatchEvent(new w.Event('input', { bubbles: true })); },
  () => { gwToken.value = 't-2'; gwToken.dispatchEvent(new w.Event('input', { bubbles: true })); }]) {
  gwToken.value = ' t-1 ';
  button(gwSection, 'Check and save').click(); out.pop();
  host({ type: 'agents', replies: [{ type: 'gatewayVerdict', text: 'The gateway answered oddly.', canForce: true }] });
  assert.ok(button(gwSection, 'Save anyway'));
  edit();
  assert.ok(!button(gwSection, 'Save anyway'), 'an edit hides Save anyway');
  button(gwSection, 'Check and save').click();
  assert.strictEqual(out.pop().request.force, false, 'the edit is checked');
  assert.strictEqual(gwToken.value, '');
}
baseUrl.value = 'https://gw.example.com';
// the held token goes with the next answer that is an error: Agents isn't running, a gateway verdict, a gateway error
for (const answer of [{ type: 'agents', error: "Agents (Claude Code and Codex) isn't running." },
  { type: 'agents', replies: [{ type: 'verdict', way: 'gateway', text: 'Something went wrong there. Try again.', ok: false, canForce: false }] },
  { type: 'agents', replies: [{ type: 'gatewayError', text: 'The base URL must be an http:// or https:// address.' }] }]) {
  gwToken.value = 't-3';
  button(gwSection, 'Check and save').click(); out.pop();
  host({ type: 'agents', replies: [{ type: 'gatewayVerdict', text: 'The gateway answered oddly.', canForce: true }] });
  assert.ok(button(gwSection, 'Save anyway'));
  host(answer);
  assert.ok(!button(gwSection, 'Save anyway'), 'an error hides Save anyway');
  // Save anyway offered again without a new check: no token is left to send
  host({ type: 'agents', replies: [{ type: 'gatewayVerdict', text: 'The gateway answered oddly.', canForce: true }] });
  button(gwSection, 'Save anyway').click();
  assert.strictEqual(out.pop().request.token, '', 'the held token was cleared');
}
host({ type: 'agents', replies: [] });
// subscription
button(c, 'Log In').click();
assert.deepStrictEqual(out.pop(), { type: 'agents', request: { type: 'subscription' } });
// the host says the login is waiting at once (Claude's login answers only once it ends), and clears it with the answer
host({ type: 'state', state: st({ steps: [S('claude', 'Connect Claude', false, 'Signing in to Claude in the terminal…'), S('skillPack', 'Agentic Development Skill Pack'), T('docs', 'Connect Example Docs'), S('codebase', 'Search your code')] }) });
assert.strictEqual(c.querySelector('.waiting').textContent, 'Signing in to Claude in the terminal…');
assert.ok(shown(c.querySelector('.waiting')));
host({ type: 'state', state: st({ steps: [S('claude', 'Connect Claude'), S('skillPack', 'Agentic Development Skill Pack'), T('docs', 'Connect Example Docs'), S('codebase', 'Search your code')] }) });
assert.ok(!shown(c.querySelector('.waiting')));
// where the subscription's sign-in runs: a terminal's, or with VS Code in a browser that browser's (note 230)
const sub = c.querySelector('.way[data-way="subscription"]');
assert.strictEqual(sub.querySelector('.wayName').textContent, 'Claude subscription');
for (const [claude, where] of [[{ companyGateway: '' }, 'a terminal'], [{ companyGateway: '', takesCode: true }, 'your browser'], [{ companyGateway: '' }, 'a terminal']]) {
  host({ type: 'state', state: st({ claude, steps: [S('claude', 'Connect Claude'), S('skillPack', 'Agentic Development Skill Pack'), T('docs', 'Connect Example Docs'), S('codebase', 'Search your code')] }) });
  assert.strictEqual(sub.querySelector('p').textContent, `Your Claude plan, with Claude Code's own sign-in in ${where}.`);
}
// its login refused, where a private window can be opened (note 230): Log In in a Private Window, beside Log In
assert.ok(!button(sub, 'Log In in a Private Window'), 'not until Agents offers it');
host({ type: 'agents', replies: [{ type: 'verdict', way: 'subscription', text: 'The sign-in landed on ops@acme.example, not me@example.com, so claude (personal) stays signed out.', ok: false, canForce: false, privateRetry: true }] });
assert.ok(sub.textContent.includes('The sign-in landed on ops@acme.example'));
button(sub, 'Log In in a Private Window').click();
assert.deepStrictEqual(out.pop(), { type: 'agents', request: { type: 'subscription', privateWindow: true } });
assert.ok(!button(sub, 'Log In in a Private Window') && !sub.textContent.includes('landed on'), 'pressed: it goes, with the refusal');
host({ type: 'agents', replies: [{ type: 'verdict', way: 'subscription', text: 'The sign-in landed on ops@acme.example, not me@example.com, so claude (personal) stays signed out.', ok: false, canForce: false, privateRetry: true }] });
host({ type: 'agents', replies: [{ type: 'verdict', way: 'subscription', text: 'The sign-in didn\'t finish. Press Log In to try again.', ok: false, canForce: false }] });
assert.ok(!button(sub, 'Log In in a Private Window'), 'a verdict without it hides it');
// API key
const apiKey = c.querySelector('input[name=apiKey]');
assert.strictEqual(apiKey.type, 'password');
apiKey.value = ' sk-ant-x ';
button(c.querySelector('.way[data-way="apiKey"]'), 'Check and save').click();
assert.deepStrictEqual(out.pop(), { type: 'agents', request: { type: 'apiKey', key: 'sk-ant-x' } });
assert.strictEqual(apiKey.value, '');
host({ type: 'agents', replies: [{ type: 'verdict', way: 'apiKey', text: 'Anthropic rejected the key.', ok: false, canForce: false }] });
assert.ok(c.querySelector('.way[data-way="apiKey"]').textContent.includes('Anthropic rejected the key.'));
// Bedrock: Use Bedrock…, then Profile, Region, Check and save, Save anyway
const bedrock = c.querySelector('.way[data-way="bedrock"]');
assert.ok(!shown(bedrock.querySelector('select')), 'Bedrock\'s form waits until it is picked');
button(bedrock, 'Use Bedrock…').click();
assert.deepStrictEqual(out.pop(), { type: 'agents', request: { type: 'bedrockPick' } });
host({ type: 'agents', replies: [{ type: 'state', state: { company: null, connection: null, connected: false, terminal: { on: false }, apiKeySet: false, bedrockOpen: true,
  profiles: [{ name: 'default', region: 'us-west-2' }, { name: 'work', region: 'eu-west-1' }], bedrock: { profile: 'work', region: 'eu-west-1' }, loggedIn: true } }] });
assert.ok(shown(bedrock.querySelector('select')));
assert.ok(!button(bedrock, 'Use Bedrock…'));
assert.strictEqual(bedrock.querySelector('select').value, 'work');
assert.strictEqual(bedrock.querySelector('input[name=region]').value, 'eu-west-1');
assert.ok(button(c, 'Use the Subscription'), 'logged in: the subscription is used, not logged in to');
button(bedrock, 'Check and save').click();
assert.deepStrictEqual(out.pop(), { type: 'agents', request: { type: 'bedrock', profile: 'work', region: 'eu-west-1', force: false } });
host({ type: 'agents', replies: [{ type: 'verdict', way: 'bedrock', text: 'No AWS CLI here.', ok: false, canForce: true }] });
button(bedrock, 'Save anyway').click();
assert.deepStrictEqual(out.pop(), { type: 'agents', request: { type: 'bedrock', profile: 'work', region: 'eu-west-1', force: true } });
// conflicts: the list, Replace, Keep Mine
host({ type: 'agents', replies: [{ type: 'conflicts', way: 'bedrock', list: [{ key: 'AWS_REGION', from: 'us-east-1', to: 'eu-west-1' }, { key: 'ANTHROPIC_API_KEY', from: 'sk-…ab', to: null }] }] });
assert.ok(c.textContent.includes('AWS_REGION: us-east-1'));
assert.ok(c.textContent.includes('ANTHROPIC_API_KEY: sk-…ab'));
button(c, 'Replace').click();
assert.deepStrictEqual(out.pop(), { type: 'agents', request: { type: 'replace', keys: ['AWS_REGION', 'ANTHROPIC_API_KEY'] } });
assert.ok(!button(c, 'Replace'), 'answered: the list goes');
host({ type: 'agents', replies: [{ type: 'conflicts', way: 'bedrock', list: [{ key: 'AWS_REGION', from: 'us-east-1', to: 'eu-west-1' }] }] });
button(c, 'Keep Mine').click();
assert.deepStrictEqual(out.pop(), { type: 'agents', request: { type: 'keep' } });
host({ type: 'agents', replies: [{ type: 'saved', way: 'bedrock', terminalNote: 'Terminal claude uses it too.' }] });
assert.ok(c.textContent.includes('Terminal claude uses it too.'));
// Not Now
button(c, 'Not Now').click();
assert.deepStrictEqual(out.pop(), { type: 'notNow', step: 'claude' });
// the talk step is gone (Sean, 2026-12-18: "during walk through, we let the user say hello, let's get rid of this
// step"): a step of that id, from a host of before, gets no New Claude Tab, New Codex Tab or Open Claude Tab, and no
// "Hello" typed in a tab
for (const agents of [{ autoTab: false, openTab: false }, { autoTab: true, openTab: true }]) {
  host({ type: 'state', state: st({ claude: { companyGateway: 'Example Gateway' }, agents, steps: [S('claude', 'Connect Claude', true), S('agents', 'Talk to Claude or Codex'), T('docs', 'Connect Example Docs'), S('codebase', 'Search your code')] }) });
  assert.ok(open().includes('agents'), 'open, the first not done');
  for (const name of ['New Claude Tab', 'New Codex Tab', 'Open Claude Tab']) assert.ok(!button(step('agents'), name), name);
  assert.ok(!d.body.textContent.includes('Hello'), 'no "Hello"');
}
// codebase: Turn On, Not Now
step('codebase').querySelector('.name').click();
button(step('codebase'), 'Turn On').click();
assert.deepStrictEqual(out.pop(), { type: 'codebaseOn' });
button(step('codebase'), 'Not Now').click();
assert.deepStrictEqual(out.pop(), { type: 'notNow', step: 'codebase' });
// skill pack: the packs in place, asked for as the step first opens; one chosen, Use This Pack
host({ type: 'state', state: st({ steps: [S('claude', 'Connect Claude'), S('skillPack', 'Agentic Development Skill Pack'), T('docs', 'Connect Example Docs'), S('codebase', 'Search your code')] }) });
{
  const sp = step('skillPack');
  assert.ok(!out.some((m) => m.type === 'skillPacks'), 'not asked while closed');
  sp.querySelector('.name').click();
  assert.deepStrictEqual(out.pop(), { type: 'skillPacks' }, 'asked as it first opens');
  assert.ok(sp.textContent.includes('Loading the skill packs…'));
  assert.ok(!button(sp, 'Choose a skill pack'), 'no list opens elsewhere');
  const packs = [
    { id: 'tstack', label: 'tstack', line: 'pstack, with no spec and no test written first.', installed: false },
    { id: 'trivialpowers', label: 'Trivialpowers', line: 'Design first, then plan, build and finish.', installed: true },
    { id: 'none', label: 'None', line: 'No skill pack: the agent works on its own.', installed: true },
  ];
  host({ type: 'skillPacks', packs, current: 'trivialpowers' });
  assert.ok(!sp.textContent.includes('Loading'));
  const radios = [...sp.querySelectorAll('input[type=radio]')];
  assert.deepStrictEqual(radios.map((r) => r.value), ['tstack', 'trivialpowers', 'none']);
  assert.deepStrictEqual(radios.map((r) => r.checked), [false, true, false], 'the pack new chats get now is chosen');
  const label = (id) => radios.find((r) => r.value === id).closest('label').textContent;
  assert.ok(label('tstack').includes('tstack') && label('tstack').includes('pstack, with no spec') && label('tstack').includes('Not installed'), 'a missing pack says so');
  assert.ok(label('trivialpowers').includes('Design first') && !label('trivialpowers').includes('Not installed'));
  assert.ok(button(sp, 'Use This Pack'));
  radios[0].checked = true; radios[0].dispatchEvent(new w.Event('change'));
  assert.ok(button(sp, 'Install and Use'), 'a missing pack: its button says it installs');
  button(sp, 'Install and Use').click();
  assert.deepStrictEqual(out.pop(), { type: 'skillPackPick', id: 'tstack' });
  host({ type: 'skillPacks', busy: 'tstack' });
  assert.ok(sp.textContent.includes('Installing tstack…'));
  assert.ok(radios.every((r) => r.disabled) && !button(sp, 'Install and Use'), 'nothing to press while it installs');
  host({ type: 'skillPacks', packs, current: 'trivialpowers', error: 'tstack could not be installed: fatal: no network' });
  assert.ok(sp.textContent.includes('tstack could not be installed: fatal: no network'));
  const again = [...sp.querySelectorAll('input[type=radio]')];
  assert.ok(again.length === 3 && again.every((r) => !r.disabled));
  assert.strictEqual(again.find((r) => r.checked).value, 'tstack', 'a failed install keeps the choice, to try again');
  assert.ok(button(sp, 'Install and Use'));
  host({ type: 'skillPacks', error: "Agents (Claude Code and Codex) isn't running." });
  assert.ok(sp.textContent.includes("isn't running."), 'the list could not be had: said');
  host({ type: 'skillPacks', packs: packs.map((p) => ({ ...p, installed: true })), current: 'tstack' });
  assert.ok(!sp.textContent.includes('could not be installed') && !sp.textContent.includes("isn't running"), 'the line goes with a good answer');
  assert.ok(button(sp, 'Use This Pack'));
  button(sp, 'Not Now').click();
  assert.deepStrictEqual(out.pop(), { type: 'notNow', step: 'skillPack' });
}
// one of the company's tools: its step holds its row and no other's, without the name (the step has it), and Not Now is
// its own (Sean, 2026-12-24: each tool a step; before, one step held every row)
const row = (o) => Object.assign({ id: 'x', name: 'X', about: '', kind: 'none', page: '', state: 'notConnected', reason: '', prompt: null, conflict: false, signedIn: false }, o);
const mail = row({ id: 'mail', name: 'Example Mail', kind: 'mcpTool', state: 'connecting', prompt: { text: 'Enter code ABCD', url: 'https://login.example.com/device', code: 'ABCD' } });
const docs = row({ id: 'docs', name: 'Example Docs', about: 'Pages and guides.', kind: 'tokenPage' });
const docsStep = step('tool:docs');
const rowsIn = (el) => [...el.querySelectorAll('.tool')].map((t) => t.dataset.id);
assert.deepStrictEqual(rowsIn(docsStep), [], 'no rows yet');
host({ type: 'rows', rows: [mail, docs] });
docsStep.querySelector('.name').click();
assert.deepStrictEqual(rowsIn(docsStep), ['docs'], 'its own row alone');
assert.ok(!shown(docsStep.querySelector('.tool .name')) && shown(docsStep.querySelector('.tool .about')), 'its name is the step\'s, once');
assert.ok(docsStep.querySelector('.count').hidden, 'one row: nothing to count');
const docsToken = docsStep.querySelector('.tool input[type=password]');
docsToken.value = ' tok ';
host({ type: 'rows', rows: [mail, { ...docs, reason: 'x' }] });
host({ type: 'state', state: st({ steps: [S('claude', 'Connect Claude'), S('skillPack', 'Agentic Development Skill Pack'), T('docs', 'Connect Example Docs'), S('codebase', 'Search your code')] }) });
assert.strictEqual(docsStep.querySelector('.tool input[type=password]'), docsToken, 'the same box after later rows and a state: what is typed stays');
assert.strictEqual(docsToken.value, ' tok ');
docsToken.dispatchEvent(new w.Event('input'));   // typed or pasted: Check and save waits for a token
button(docsStep, 'Check and save').click();
assert.deepStrictEqual(out.pop(), { type: 'tool', message: { type: 'token', id: 'docs', token: 'tok' } });
assert.strictEqual(docsToken.value, '');
button(docsStep, 'Not Now').click();
assert.deepStrictEqual(out.pop(), { type: 'notNow', step: 'tool:docs' });
// a step done moves the open one on; one opened by hand stays open
host({ type: 'state', state: st({ steps: [S('claude', 'Connect Claude', true), S('skillPack', 'Agentic Development Skill Pack'), T('docs', 'Connect Example Docs'), S('codebase', 'Search your code')] }) });
assert.ok(!open().includes('claude'), 'done: it closes');
assert.ok(open().includes('skillPack'), 'the next not done opens');
assert.ok(open().includes('tool:docs') && open().includes('codebase'), 'opened by hand: kept');
// a step opened by hand closes once it is done, even while the first not done is another
host({ type: 'state', state: st({ steps: [S('github', 'GitHub'), S('claude', 'Gateway'), S('skillPack', 'Skill pack')] }) });
step('claude').querySelector('.name').click();
assert.ok(open().includes('github') && open().includes('claude'));
host({ type: 'state', state: st({ steps: [S('github', 'GitHub'), S('claude', 'Gateway', true), S('skillPack', 'Skill pack')] }) });
assert.ok(!open().includes('claude'), 'opened by hand, then done: it closes');
assert.ok(open().includes('github'));
host({ type: 'state', state: st({ steps: [S('github', 'GitHub', true), S('claude', 'Gateway', true), S('skillPack', 'Skill pack')] }) });
assert.deepStrictEqual(open().filter((x) => ['github', 'claude', 'skillPack'].includes(x)), ['skillPack']);
// a done step reopened by hand stays open while nothing changes
step('claude').querySelector('.name').click();
host({ type: 'state', state: st({ steps: [S('github', 'GitHub', true), S('claude', 'Gateway', true), S('skillPack', 'Skill pack')] }) });
assert.ok(open().includes('claude'), 'reopened: kept');
// an earlier step appears; the old step stays open while not done, then closes when done
host({ type: 'state', state: st({ steps: [S('github', 'GitHub', true), S('claude', 'Gateway', true), S('early', 'Early'), S('skillPack', 'Skill pack')] }) });
assert.ok(open().includes('early') && open().includes('skillPack'));
host({ type: 'state', state: st({ steps: [S('github', 'GitHub', true), S('claude', 'Gateway', true), S('early', 'Early'), S('skillPack', 'Skill pack', true)] }) });
assert.ok(!open().includes('skillPack') && open().includes('early'), 'the old step closes once done');
// two steps done in one state: both close, only the next opens
host({ type: 'state', state: st({ steps: [S('a1', 'A1'), S('a2', 'A2'), S('a3', 'A3')] }) });
step('a2').querySelector('.name').click();
host({ type: 'state', state: st({ steps: [S('a1', 'A1', true), S('a2', 'A2', true), S('a3', 'A3')] }) });
assert.deepStrictEqual(open(), ['a3']);

// ---- email: an empty box with a your.name@<domain> placeholder, focused when the step opens; a bare name gets the
// domain on Save; a refresh keeps what is typed
host({ type: 'state', state: st({ email: { domain: 'example.com', value: '' }, steps: [S('email', 'Your work email')] }) });
{
  const e = step('email');
  assert.deepStrictEqual(open(), ['email']);
  const box = e.querySelector('input[name=email]');
  assert.ok(shown(box));
  assert.deepStrictEqual([box.value, box.placeholder], ['', 'your.name@example.com'], 'empty, the example in grey');
  host({ type: 'state', state: st({ email: { domain: 'example.com', example: 'first.last', value: '' }, steps: [S('email', 'Your work email')] }) });
  assert.strictEqual(box.placeholder, 'first.last@example.com', "the company's own example");
  host({ type: 'state', state: st({ email: { domain: 'example.com', value: '' }, steps: [S('email', 'Your work email')] }) });
  assert.strictEqual(w.document.activeElement, box, 'the box has the focus when the step opens');
  box.value = 'me.name';
  button(e, 'Save').click();
  assert.deepStrictEqual(out.pop(), { type: 'emailSave', email: 'me.name@example.com' }, 'a bare name gets the domain');
  box.value = '';
  const sent = out.length;
  host({ type: 'state', state: st({ email: { domain: 'example.com', value: '' }, steps: [S('email', 'Your work email')] }) });
  assert.strictEqual(out.length, sent, 'a refresh sends nothing');
  box.value = 'me.name@example.com';
  host({ type: 'state', state: st({ email: { domain: 'example.com', value: '' }, steps: [S('email', 'Your work email')] }) });
  assert.strictEqual(box.value, 'me.name@example.com', 'what is typed stays');
  button(e, 'Save').click();
  assert.deepStrictEqual(out.pop(), { type: 'emailSave', email: 'me.name@example.com' });
  host({ type: 'email', error: 'Enter your address ending in @example.com.' });
  assert.ok(shown(e.querySelector('.error')) && e.textContent.includes('ending in @example.com'));
  host({ type: 'email', error: null });
  assert.ok(!shown(e.querySelector('.error')));
  // what git does with the address: a line under the box, in sight once the step closes too, until the next save
  const gitLine = () => e.querySelector('.gitLine');
  // rendered and empty before a save, so that a screen reader reads it out once it has words
  assert.ok(gitLine() && shown(gitLine()) && gitLine().textContent === '', 'no line before a save');
  assert.strictEqual(gitLine().getAttribute('role'), 'status', 'read out when it changes');
  host({ type: 'email', git: 'Git: your commits in acme-co repos use me.name@example.com.' });
  assert.ok(shown(gitLine()));
  assert.strictEqual(gitLine().textContent, 'Git: your commits in acme-co repos use me.name@example.com.');
  host({ type: 'state', state: st({ email: { domain: 'example.com', value: 'me.name@example.com' }, steps: [S('email', 'Your work email', true)] }) });
  assert.ok(!open().includes('email') && shown(gitLine()), 'closed once done, the line still in sight');
  host({ type: 'email', error: 'Enter your address ending in @example.com.' });
  assert.ok(shown(gitLine()), 'an error leaves it');
  // git's answer to an earlier save, coming after an error, leaves the error
  host({ type: 'email', git: 'Git: your commits in acme-co repos use me.name@example.com.' });
  assert.ok(!e.querySelector('.error').hidden && e.querySelector('.error').textContent.includes('ending in'), 'the error stays');
  host({ type: 'email', git: '' });
  assert.ok(shown(gitLine()) && gitLine().textContent === '', 'an empty line takes the words away');
  host({ type: 'email', error: null });
  assert.strictEqual(box.value, 'me.name@example.com');
  box.blur();
  e.querySelector('.name').click();
  assert.strictEqual(w.document.activeElement, box, 'reopened by hand: focused again');
  box.value = 'x@example.com';
  box.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter' }));
  assert.deepStrictEqual(out.pop(), { type: 'emailSave', email: 'x@example.com' });
  button(e, 'Not Now').click();
  assert.deepStrictEqual(out.pop(), { type: 'notNow', step: 'email' });
}
// a saved address fills an untouched box
host({ type: 'state', state: st({ steps: [] }) });
host({ type: 'state', state: st({ email: { domain: 'example.com', value: 'saved@example.com' }, steps: [S('email', 'Your work email', true)] }) });
assert.strictEqual(step('email').querySelector('input[name=email]').value, 'saved@example.com');
// every box that is typed into has the page's look, whatever its type: this one, an email box, had the browser's own,
// short, and white in a dark theme. Read from the rules that apply to it, as jsdom works out no border or font of them
{
  host({ type: 'state', state: st({ email: { domain: 'example.com', value: '' }, steps: [S('email', 'Your work email'), S('jira', 'Sign in to Jira')] }) });
  const LOOK = { width: '100%', 'box-sizing': 'border-box', padding: '4px 6px', font: 'inherit', color: 'var(--vscode-input-foreground)', background: 'var(--vscode-input-background)',
    border: '1px solid var(--vscode-input-border, var(--vscode-panel-border))', 'border-color': '', 'border-radius': '2px', outline: 'none' };
  const rules = (i) => [...d.styleSheets].flatMap((s) => [...s.cssRules]).filter((r) => r.selectorText && i.matches(r.selectorText));
  const look = (i) => Object.fromEntries(Object.keys(LOOK).map((p) => [p, rules(i).map((r) => r.style.getPropertyValue(p)).filter(Boolean).pop() || '']));
  const typed = [...d.querySelectorAll('.step input')].filter((i) => !['radio', 'checkbox'].includes(i.type));
  assert.deepStrictEqual(typed.map((i) => i.type), ['email', 'text', 'text', 'password']);
  for (const i of typed) {
    i.blur();
    assert.deepStrictEqual(look(i), LOOK, `the ${i.type} box, ${i.name}`);
    i.focus();
    assert.deepStrictEqual(look(i), { ...LOOK, 'border-color': 'var(--vscode-focusBorder)' }, `the ${i.type} box, ${i.name}, typed into`);
    i.blur();
  }
}

// ---- the company's sign-in step (note 821): Sign In and Not Now; Sign In in a Private Window only when the host
// offers it; the answer's line, read out; while it waits, the host's waiting line and nothing to press
{
  const signInState = (companySignIn, waiting = '') => st({ email: { domain: 'example.com', value: '' }, companySignIn,
    steps: [S('email', 'Your email', true), S('companySignIn', 'Sign in to Claude Enterprise', false, waiting)] });
  out.length = 0;
  host({ type: 'state', state: signInState({ waiting: false, where: '', text: '', privateOffered: false }) });
  const c = step('companySignIn');
  assert.deepStrictEqual(open(), ['companySignIn'], 'open, the first not done');
  const labels = () => [...c.querySelectorAll('button')].filter(shown).map((b) => b.textContent);
  assert.deepStrictEqual(labels(), ['Sign In', 'Not Now']);
  button(c, 'Sign In').click();
  assert.deepStrictEqual(out.pop(), { type: 'companySignIn' });
  button(c, 'Not Now').click();
  assert.deepStrictEqual(out.pop(), { type: 'notNow', step: 'companySignIn' });
  const line = c.querySelector('[role=alert]');
  assert.ok(line && !shown(line), 'no line yet');
  // waiting: the host's waiting line, and every button disabled
  const WAIT = "Signing in to Claude Enterprise… The page opened in your company's sign-in window.";
  host({ type: 'state', state: signInState({ waiting: true, where: "your company's sign-in window", text: '', privateOffered: false }, WAIT) });
  assert.ok(shown(c.querySelector('.waiting')) && c.querySelector('.waiting').textContent === WAIT);
  assert.deepStrictEqual([...c.querySelectorAll('button')].filter(shown).map((b) => [b.textContent, b.disabled]), [['Sign In', true], ['Not Now', true]]);
  // refused: its text, read out, and Sign In in a Private Window
  const LANDED = 'The sign-in landed on kim.lee@acme.example, not ana.silva@example.com, so Claude Enterprise stays signed out.';
  host({ type: 'state', state: signInState({ waiting: false, where: '', text: LANDED, privateOffered: true }) });
  assert.ok(shown(line) && line.textContent === LANDED);
  assert.deepStrictEqual([...c.querySelectorAll('button')].filter(shown).map((b) => [b.textContent, b.disabled]),
    [['Sign In', false], ['Sign In in a Private Window', false], ['Not Now', false]]);
  button(c, 'Sign In in a Private Window').click();
  assert.deepStrictEqual(out.pop(), { type: 'companySignIn', privateWindow: true });
  // a line without the offer: no Private Window; no line: none shown
  const CLOSED = 'The sign-in window was closed. Press Sign In to try again.';
  host({ type: 'state', state: signInState({ waiting: false, where: '', text: CLOSED, privateOffered: false }) });
  assert.deepStrictEqual([labels(), line.textContent], [['Sign In', 'Not Now'], CLOSED]);
  host({ type: 'state', state: signInState({ waiting: false, where: '', text: '', privateOffered: false }) });
  assert.ok(!shown(line));
  // the host's word to open a step (no email saved: the email step above): it opens, its box ready to type in
  assert.ok(!open().includes('email'), 'done: closed');
  host({ type: 'openStep', step: 'email' });
  assert.deepStrictEqual(open(), ['email', 'companySignIn']);
  assert.strictEqual(d.activeElement, step('email').querySelector('input[name=email]'));
}

// ---- the same step with VS Code in a browser (note 230): while the host asks for the code the sign-in's page ends with
// (companySignIn.code), its box in the buttons' place
{
  const base = { waiting: false, where: '', text: '', privateOffered: false };
  const show = (companySignIn, waiting = '') => host({ type: 'state', state: st({ companySignIn: { ...base, ...companySignIn },
    steps: [S('companySignIn', 'Sign in to Claude Enterprise', false, waiting), S('github', 'Sign in to GitHub')] }) });
  const wanted = { waiting: true, code: 'wanted', email: 'ana.silva@example.com' };
  const said = (of, text = '') => host({ type: 'companySignIn', of, text });
  show({});
  const c = step('companySignIn');
  const buttons = () => [...c.querySelectorAll('button')].filter(shown).map((b) => b.textContent + (b.disabled ? ', off' : ''));
  const lines = (role) => [...c.querySelectorAll(`[role=${role}]`)].filter(shown).map((e) => e.textContent).filter(Boolean);
  // the app's step has nothing of it, whether it waits or not
  assert.deepStrictEqual([[...c.querySelectorAll('input')].filter(shown).length, buttons()], [0, ['Sign In', 'Not Now']]);
  show({ waiting: true }, 'Signing in to Claude Enterprise…');
  assert.deepStrictEqual([[...c.querySelectorAll('input')].filter(shown).length, buttons()], [0, ['Sign In, off', 'Not Now, off']]);
  // the keyboard back in the page from VS Code or another page of its, which leaves it on nothing here (Chrome's way)
  const back = () => w.dispatchEvent(new w.Event('focus'));
  d.activeElement.blur(); back();
  assert.strictEqual(d.activeElement, d.body, 'nothing asked for: the keyboard is left where it is');
  // the tab with the sign-in's page in front of this one, and this one in front again
  const sight = (is) => { Object.defineProperty(d, 'visibilityState', { configurable: true, value: is }); d.dispatchEvent(new w.Event('visibilitychange')); };
  out.length = 0; sight('hidden'); sight('visible');
  assert.deepStrictEqual([d.activeElement === d.body, out], [true, []]);
  c.querySelector('.name').click(); c.querySelector('.name').click();
  assert.notStrictEqual(d.activeElement, c.querySelector('input'), 'closed and opened: no box to be in');
  // asked for: what to do, and as whom; the box has the cursor
  button(c, 'Sign In').focus();
  show(wanted);
  const box = c.querySelector('input');
  assert.ok(shown(box) && c.textContent.includes('Sign in on the page that opened, as ana.silva@example.com.') && c.textContent.includes('It ends with a code: copy it and paste it here.'), c.textContent);
  assert.deepStrictEqual([box.type, box.value, box.getAttribute('aria-label'), d.activeElement === box], ['text', '', 'Code', true]);
  assert.deepStrictEqual([buttons(), lines('alert'), lines('status')], [['Continue', 'Copy the link', 'Cancel'], [], []]);
  // for a screen reader: what to do is read with the box, and the line that says how it goes is there before its words
  // are, taking no room, or they wouldn't be read out
  assert.strictEqual(d.getElementById(box.getAttribute('aria-describedby')).textContent, 'Sign in on the page that opened, as ana.silva@example.com.It ends with a code: copy it and paste it here.');
  assert.deepStrictEqual([...c.querySelectorAll('[role=status]')].map((e) => [shown(e), e.textContent, w.getComputedStyle(e).margin]), [[true, '', '0px']]);
  // VS Code's question before it opens the page took the keyboard: back in the page, the box has it again, with nothing
  // scrolled. What has it keeps it
  box.blur();
  let how = null;
  box.focus = (o) => { how = o; w.HTMLElement.prototype.focus.call(box, o); };
  back();
  assert.deepStrictEqual([d.activeElement === box, !!how && how.preventScroll], [true, true]);
  delete box.focus;
  button(c, 'Cancel').focus(); back();
  assert.strictEqual(d.activeElement, button(c, 'Cancel'));
  // its page opened in another tab, which can cost this page the keyboard VS Code was giving back: the box has it as the
  // person comes back from there, the first time. Later it stays where it was left
  d.activeElement.blur(); sight('hidden');
  assert.strictEqual(d.activeElement, d.body, 'not while it is out of sight');
  sight('visible');
  assert.strictEqual(d.activeElement, box);
  show(wanted); box.blur(); sight('hidden'); sight('visible');
  assert.strictEqual(d.activeElement, d.body);
  // typed, it waits for Continue or Enter; pasted or dropped, it goes by itself, as it is
  const put = (value, inputType) => { box.value = value; box.dispatchEvent(new w.InputEvent('input', { inputType, bubbles: true })); };
  const sent = () => out.splice(0).map((m) => (m.type === 'companySignInRequest' ? m.request : m));
  out.length = 0;
  put('ab', 'insertText');
  assert.deepStrictEqual(sent(), []);
  button(c, 'Continue').click();
  assert.deepStrictEqual(sent(), [{ type: 'code', code: 'ab' }]);
  box.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.deepStrictEqual(sent(), [{ type: 'code', code: 'ab' }]);
  for (const by of ['insertFromPaste', 'insertFromDrop']) {
    put(` ${by}#1 `, by);
    assert.deepStrictEqual(sent(), [{ type: 'code', code: ` ${by}#1 ` }], by);
  }
  put('', 'deleteContentBackward');
  assert.deepStrictEqual(sent(), []);
  // not whole: why, read out, its text chosen so that the next paste takes its place; the line goes as that comes
  put('half', 'insertFromPaste');
  button(c, 'Cancel').focus();
  said('code', "That isn't the whole code.");
  assert.deepStrictEqual([lines('alert'), shown(box), box.value, box.selectionStart, box.selectionEnd, d.activeElement === box], [["That isn't the whole code."], true, 'half', 0, 4, true]);
  button(c, 'Cancel').focus(); show(wanted);
  assert.deepStrictEqual([lines('alert'), box.value, d.activeElement === button(c, 'Cancel')], [["That isn't the whole code."], 'half', true], 'a state that changes nothing leaves them, and the cursor');
  put('hal', 'deleteContentBackward');
  assert.deepStrictEqual(lines('alert'), []);
  // its page's link: copied, the box has the cursor, as the code comes next, from a window this page may not see; not
  // copied, or the person in another step by then, it stays where it is
  out.length = 0;
  const link = button(c, 'Copy the link');
  link.focus(); link.click();
  assert.deepStrictEqual([sent(), lines('status'), d.activeElement === link], [[{ type: 'copyLink' }], [], true], 'nothing said before it is copied');
  said('copyLink');
  assert.deepStrictEqual([lines('status'), lines('alert'), d.activeElement === box], [['The link is copied. Open it in a private window to sign in with another account.'], [], true]);
  link.focus();
  said('copyLink', "The link couldn't be copied: no clipboard");
  assert.deepStrictEqual([lines('status'), lines('alert'), d.activeElement === link], [[], ["The link couldn't be copied: no clipboard"], true], 'the other line gone');
  step('github').querySelector('.name').focus();
  said('copyLink');
  assert.strictEqual(d.activeElement, step('github').querySelector('.name'));
  said('cancel');
  assert.deepStrictEqual([lines('status'), lines('alert')], [[], []], 'cancelled: the states say the rest');
  box.focus();
  // checked: said so, nothing sent again, and the box keeps its text and the cursor; Cancel still there
  put('whole#code', 'insertFromPaste');
  out.length = 0;
  said('code', 'an earlier one');
  show({ ...wanted, code: 'checking' });
  assert.deepStrictEqual([lines('status'), lines('alert'), box.readOnly, box.disabled, box.value, d.activeElement === box], [['Checking the code…'], [], true, false, 'whole#code', true]);
  assert.deepStrictEqual(buttons(), ['Continue, off', 'Copy the link', 'Cancel']);
  box.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.deepStrictEqual(sent(), []);
  button(c, 'Cancel').click();
  assert.deepStrictEqual(sent(), [{ type: 'cancel' }]);
  // whole: the line stays while the sign-in goes on, and the cursor where it was
  box.setSelectionRange(3, 3);
  said('code');
  assert.deepStrictEqual([lines('status'), lines('alert'), box.selectionStart, box.selectionEnd], [['Checking the code…'], [], 3, 3]);
  // not taken: asked for again
  show(wanted);
  assert.deepStrictEqual([lines('status'), lines('alert')], [[], []], 'checked no more');
  said('code', 'Copy all of it.');
  assert.deepStrictEqual([lines('status'), lines('alert'), box.readOnly, box.value, box.selectionEnd, buttons()[0]], [[], ['Copy all of it.'], false, 'whole#code', 10, 'Continue']);
  // taken, or over: the buttons again, off while the step waits, and nothing kept in the box for the next time
  show({ waiting: true }, 'Signing in to Claude Enterprise…');
  assert.deepStrictEqual([buttons(), shown(box), box.value, lines('alert')], [['Sign In, off', 'Not Now, off'], false, '', []]);
  // the cursor was in the box, and is on nothing as that goes (Chrome's way): on Sign In once it can be pressed
  let focused = true; d.hasFocus = () => focused;   // the page's own, which jsdom tells by what in it has the keyboard
  d.activeElement.blur();
  show({ text: "Couldn't log in: That code wasn't accepted." });
  assert.deepStrictEqual([buttons(), lines('alert')], [['Sign In', 'Not Now'], ["Couldn't log in: That code wasn't accepted."]]);
  assert.strictEqual(d.activeElement, button(c, 'Sign In'));
  // so too after Cancel, and that once. Not for one who has gone to another step by then, or to another part of VS Code,
  // nor when the keyboard was on nothing as the box went
  const cancelled = (then) => { show(wanted); button(c, 'Cancel').focus(); show({ waiting: true }); d.activeElement.blur(); then(); show({}); return d.activeElement; };
  assert.strictEqual(cancelled(() => {}), button(c, 'Sign In'));
  d.activeElement.blur(); show({});
  assert.strictEqual(d.activeElement, d.body);
  const other = step('github').querySelector('.name');
  assert.strictEqual(cancelled(() => other.focus()), other);
  other.blur(); show({});
  assert.strictEqual(d.activeElement, d.body, 'that time is over');
  assert.strictEqual(cancelled(() => { focused = false; }), d.body);
  focused = true;
  show(wanted); show(wanted); d.activeElement.blur(); show({ waiting: true }); show({});
  assert.strictEqual(d.activeElement, d.body);
  delete d.hasFocus;
  // no email known: not named. The cursor isn't taken from another step; the step opened again has it in the box
  step('github').querySelector('.name').click();
  const elsewhere = button(step('github'), 'Sign In to GitHub');
  elsewhere.focus();
  show({ waiting: true, code: 'wanted', email: '' });
  assert.ok(shown(box) && c.textContent.includes('Sign in on the page that opened.'), c.textContent);
  out.length = 0; sight('visible');
  assert.deepStrictEqual([d.activeElement === elsewhere, box.value, lines('alert'), lines('status'), out], [true, '', [], [], []]);
  // each sign-in has its own first time; from Copy the link too
  show({ text: '' }); show(wanted);
  link.focus(); sight('hidden'); sight('visible');
  assert.deepStrictEqual([d.activeElement === box, out.splice(0)], [true, []]);
  // a browser that lets no page take the keyboard by itself: VS Code is asked for it, that once, and gives it as above
  show({ text: '' }); show(wanted);
  d.activeElement.blur(); sight('hidden');
  box.focus = () => {};
  sight('visible');
  assert.deepStrictEqual([d.activeElement === d.body, out.splice(0)], [true, [{ type: 'focusPage' }]]);
  sight('hidden'); sight('visible');
  assert.deepStrictEqual(out, []);
  delete box.focus; back();
  assert.strictEqual(d.activeElement, box);
  elsewhere.focus();
  c.querySelector('.name').click(); c.querySelector('.name').click();
  assert.strictEqual(d.activeElement, box);
  // a reply for a step that has gone changes nothing
  const gone = () => host({ type: 'state', state: st({ steps: [S('github', 'Sign in to GitHub')] }) });
  gone(); said('code', 'late');
  assert.ok(!step('companySignIn'));
  // made anew while a sign-in waits that asks for none (the app's, in its terminal), and that over: the keyboard, which
  // this page has, stays on nothing
  d.hasFocus = () => true; show({ waiting: true }); show({});
  assert.strictEqual(d.activeElement, d.body);
  delete d.hasFocus; gone();
  // made anew while the code is asked for, as when Get started is closed and opened again: the box at once, with the
  // cursor, then and on the way back from the page; and what is in it, for its look
  show(wanted);
  const anew = step('companySignIn').querySelector('input');
  assert.deepStrictEqual([shown(anew), d.activeElement === anew], [true, true]);
  anew.blur(); sight('hidden'); sight('visible');
  assert.strictEqual(d.activeElement, anew);
  assert.strictEqual(anew.parentElement.parentElement.outerHTML, [
    '<div><div id="signInCodeHow"><p>Sign in on the page that opened, as ana.silva@example.com.</p><p>It ends with a code: copy it and paste it here.</p></div>',
    '<div class="row"><input type="text" name="signInCode" autocomplete="off" aria-label="Code" aria-describedby="signInCodeHow"><button type="button">Continue</button></div>',
    '<p class="error" hidden="" role="alert"></p><p class="muted codeNote" role="status"></p>',
    '<p><button class="link" type="button">Copy the link</button> · <button class="link" type="button">Cancel</button></p></div>',
  ].join(''));
}

// ---- teams and jira
out.length = 0;
host({ type: 'state', state: st({ teams: { rowId: 'mail' }, jira: { rowId: '', site: 'https://example.atlassian.net', form: true },
  steps: [S('teams', 'Sign in to Teams'), S('jira', 'Sign in to Jira'), S('parts', 'Choose your parts')],
  parts: [{ id: 'teams', title: 'Teams', on: true }, { id: 'jira', title: 'Jira & Confluence', on: false }] }) });
host({ type: 'rows', rows: [mail] });
assert.deepStrictEqual([...step('teams').querySelectorAll('.tool')].map((t) => t.dataset.id), ['mail'], 'the teams row, in its step');
assert.ok(!button(step('teams'), 'Sign In to Teams'));
assert.ok(!shown(step('teams').querySelector('.signInCode')), "nor the page's own code box, with nothing in it");
button(step('teams'), 'Copy code and open').click();
assert.deepStrictEqual(out.pop(), { type: 'tool', message: { type: 'copyAndOpen', id: 'mail' } });
host({ type: 'state', state: st({ teams: { rowId: '' }, steps: [S('teams', 'Sign in to Teams')] }) });
assert.strictEqual([...step('teams').querySelectorAll('.tool')].filter(shown).length, 0);
button(step('teams'), 'Sign In to Teams').click();
assert.deepStrictEqual(out.pop(), { type: 'teamsSignIn' });
// a sign-in that didn't finish: the note in its step, gone with the next state that has none
assert.ok(!shown(step('teams').querySelector('.note')));
host({ type: 'state', state: st({ teams: { rowId: '', note: "Teams isn't signed in. Try again, or see the Teams view for why." }, steps: [S('teams', 'Sign in to Teams')] }) });
assert.ok(shown(step('teams').querySelector('.note')));
assert.strictEqual(step('teams').querySelector('.note').textContent, "Teams isn't signed in. Try again, or see the Teams view for why.");
assert.ok(!shown(step('teams').querySelector('.waiting')));
host({ type: 'state', state: st({ teams: { rowId: '' }, steps: [S('teams', 'Sign in to Teams', false, 'Finish signing in in your browser.')] }) });
assert.ok(!shown(step('teams').querySelector('.note')));
// the page's own sign-in: its code in place, Copy code & open and Cancel; the address as text, not a link
assert.ok(!shown(step('teams').querySelector('.signInCode')), 'no code: no code row');
host({ type: 'state', state: st({ teams: { rowId: '', code: { userCode: 'ABCD-1234', verificationUri: 'https://microsoft.com/devicelogin' } }, steps: [S('teams', 'Sign in to Teams', false, 'Finish signing in in your browser.')] }) });
const codeRow = step('teams').querySelector('.signInCode');
assert.ok(shown(codeRow));
assert.strictEqual(codeRow.querySelector('.userCode').textContent, 'ABCD-1234');
assert.ok(codeRow.textContent.includes('https://microsoft.com/devicelogin') && !codeRow.querySelector('a'), 'the address is text');
assert.ok(shown(step('teams').querySelector('.waiting')), 'the waiting line stays');
assert.ok(!button(step('teams'), 'Sign In to Teams'), 'signing in already: no Sign In');
button(step('teams'), 'Copy code & open').click();
assert.deepStrictEqual(out.pop(), { type: 'teamsCopyCode' });
button(step('teams'), 'Cancel').click();
assert.deepStrictEqual(out.pop(), { type: 'teamsCancel' });
host({ type: 'state', state: st({ teams: { rowId: '', code: null }, steps: [S('teams', 'Sign in to Teams', true)] }) });
assert.ok(!shown(codeRow), 'signed in: the code row goes');
// jira: the form, prefilled site and email (a company file's), and nothing sent until Sign in is pressed
const sentBefore = out.length;
host({ type: 'state', state: st({ jira: { rowId: '', site: 'https://example.atlassian.net', email: 'you@example.com', form: true }, steps: [S('jira', 'Sign in to Jira')] }) });
const j = step('jira');
assert.deepStrictEqual(open(), ['jira']);
assert.strictEqual(j.querySelector('input[name=site]').value, 'https://example.atlassian.net');
assert.strictEqual(j.querySelector('input[name=email]').value, 'you@example.com');
assert.ok(!out.slice(sentBefore).some((m) => m.type === 'jiraForm'), 'a prefill sends nothing');
// a later state's email replaces one the user hasn't changed
host({ type: 'state', state: st({ jira: { rowId: '', site: 'https://example.atlassian.net', email: 'other@example.com', form: true }, steps: [S('jira', 'Sign in to Jira')] }) });
assert.strictEqual(j.querySelector('input[name=email]').value, 'other@example.com');
assert.strictEqual(j.querySelector('a').href, 'https://id.atlassian.com/manage-profile/security/api-tokens');
assert.strictEqual(j.querySelector('a').textContent, 'Create one');
j.querySelector('input[name=site]').value = ' https://example.atlassian.net/ ';
j.querySelector('input[name=email]').value = ' me@example.com ';
const jt = j.querySelector('input[name=token]');
assert.strictEqual(jt.type, 'password');
jt.value = ' jt-1 ';
button(j, 'Sign in').click();
assert.deepStrictEqual(out.pop(), { type: 'jiraForm', site: 'https://example.atlassian.net/', email: 'me@example.com', token: 'jt-1' });
assert.strictEqual(jt.value, '');
host({ type: 'jira', error: 'the email or API token was rejected' });
assert.ok(shown(j.querySelector('.error')));
assert.strictEqual(j.querySelector('.error').textContent, 'the email or API token was rejected');
host({ type: 'jira', error: null });
assert.ok(!shown(j.querySelector('.error')));
host({ type: 'state', state: st({ jira: { rowId: '', site: 'https://example.atlassian.net', email: 'you@example.com', form: true }, steps: [S('jira', 'Sign in to Jira')] }) });
assert.strictEqual(j.querySelector('input[name=email]').value, ' me@example.com ', 'a later state keeps the email typed over the prefill');
assert.strictEqual(j.querySelector('input[name=site]').value, ' https://example.atlassian.net/ ', 'a site typed over the prefill is kept');
host({ type: 'state', state: st({ jira: { rowId: '', site: '', form: false }, steps: [S('jira', 'Sign in to Jira')] }) });
assert.ok(!shown(j.querySelector('input[name=site]')));
button(j, 'Sign In').click();
assert.deepStrictEqual(out.pop(), { type: 'jiraSignIn' });
host({ type: 'state', state: st({ jira: { rowId: 'mail', site: '', form: true }, steps: [S('jira', 'Sign in to Jira')] }) });
assert.ok(!shown(j.querySelector('input[name=site]')));
assert.ok(!button(j, 'Sign In'));
assert.deepStrictEqual([...j.querySelectorAll('.tool')].map((t) => t.dataset.id), ['mail']);

// parts: a switch each, Done, All settings
host({ type: 'state', state: st({ steps: [S('parts', 'Choose your parts')], parts: [{ id: 'teams', title: 'Teams', on: true }, { id: 'jira', title: 'Jira & Confluence', on: false }] }) });
const p = step('parts');
const boxes = [...p.querySelectorAll('input[type=checkbox]')];
assert.deepStrictEqual(boxes.map((b) => b.checked), [true, false]);
assert.ok(p.textContent.includes('Jira & Confluence'));
boxes[0].checked = false; boxes[0].dispatchEvent(new w.Event('change'));
assert.deepStrictEqual(out.pop(), { type: 'part', id: 'teams', on: false });
host({ type: 'state', state: st({ steps: [S('parts', 'Choose your parts')], parts: [{ id: 'teams', title: 'Teams', on: true }, { id: 'jira', title: 'Jira & Confluence', on: false }] }) });
assert.strictEqual(p.querySelectorAll('input[type=checkbox]')[0].checked, true, 'the page follows the setting');
button(p, 'Done').click();
assert.deepStrictEqual(out.pop(), { type: 'partsDone' });
button(p, 'All settings').click();
assert.deepStrictEqual(out.pop(), { type: 'openSettings' });

// ---- the gateway refused the saved key: the step says so, with the gateway's reason, and Get a key replaces it
{
  const refusedState = (refused) => st({ claude: { companyGateway: 'Example Gateway', keyCommand: true, refused }, steps: [S('claude', 'Connect Example Gateway')] });
  host({ type: 'state', state: refusedState({ reason: 'Key is blocked' }) });
  const c = step('claude'), r = c.querySelector('.refused');
  assert.ok(shown(r), 'shown');
  assert.strictEqual(r.textContent, 'Example Gateway refused your saved key (Key is blocked). Get a key to replace it.');
  host({ type: 'state', state: refusedState({ reason: '' }) });
  assert.strictEqual(c.querySelector('.refused').textContent, 'Example Gateway refused your saved key. Get a key to replace it.', 'no reason given');
  host({ type: 'state', state: refusedState(null) });
  assert.ok(!shown(c.querySelector('.refused')), 'gone once a key works');
}

// ---- the company's key helper: Get a key runs it in Agents; when it can't, the reason, Try again and the manual way
{
  host({ type: 'state', state: st({ steps: [] }) });   // a fresh claude step
  const steps = (waiting = '') => [S('claude', 'Connect Example Gateway', false, waiting)];
  const helperState = (waiting) => st({ claude: { companyGateway: 'Example Gateway', keyCommand: true }, steps: steps(waiting) });
  host({ type: 'state', state: helperState() });
  const c = step('claude');
  const keyField = c.querySelector('input[name=companyKey]');
  assert.ok(c.textContent.includes('Get a key signs you in to Example Gateway'));
  assert.deepStrictEqual([!!button(c, 'Get a key'), !!button(c, 'Paste a key instead'), !!button(c, 'Open the key page'), shown(keyField), !!button(c, 'Check and save')],
    [true, true, false, false, false], 'Get a key first; the key field behind Paste a key instead');
  button(c, 'Get a key').click();
  assert.deepStrictEqual(out.pop(), { type: 'agents', request: { type: 'getKey' } });
  const n = out.length; [...c.querySelectorAll('button')].find((b) => b.textContent === 'Getting a key…').click();
  assert.strictEqual(out.length, n, 'not twice while it runs');
  assert.ok(button(c, 'Getting a key…') && button(c, 'Getting a key…').disabled && !button(c, 'Get a key'), 'the button says it is running');
  assert.ok(!!button(c, 'Cancel'), 'Cancel while it runs');
  // and looks it: faded, with no hand over it, beside Cancel, which is to be clicked (Sean, 2026-12-21: "the button is
  // still clickable")
  const look = (b) => { const s = w.getComputedStyle(b); return [s.opacity || '1', s.cursor]; };   // jsdom leaves an opacity no rule sets empty: 1
  assert.deepStrictEqual([look(button(c, 'Getting a key…')), look(button(c, 'Cancel'))], [['0.5', 'default'], ['1', 'pointer']]);
  host({ type: 'state', state: helperState('Getting your Example Gateway key…') });
  assert.ok(shown(c.querySelector('.waiting')) && c.querySelector('.waiting').textContent === 'Getting your Example Gateway key…', 'the step says so (the host\'s waiting line)');
  // it can't: the reason, Try again, Open the key page, the key field, Check and save
  host({ type: 'agents', replies: [{ type: 'gatewayKeyFailed', text: "Couldn't get a key automatically: You have reached the key limit." }], of: 'getKey' });
  host({ type: 'state', state: helperState() });
  assert.ok(c.textContent.includes("Couldn't get a key automatically: You have reached the key limit."));
  assert.deepStrictEqual([!!button(c, 'Try again'), !!button(c, 'Open the key page'), shown(keyField), !!button(c, 'Check and save'), !!button(c, 'Paste a key instead')],
    [true, true, true, true, false], 'nothing dead-ends');
  button(c, 'Open the key page').click();
  assert.deepStrictEqual(out.pop(), { type: 'agents', request: { type: 'keyPage' } });
  keyField.value = 'k-2'; button(c, 'Check and save').click();
  assert.deepStrictEqual(out.pop(), { type: 'agents', request: { type: 'gatewaySave', baseUrl: '', token: 'k-2', models: {}, force: false } });
  host({ type: 'agents', replies: [{ type: 'gatewayVerdict', text: 'Example Gateway rejected the key.', canForce: false }], of: 'gatewaySave' });
  // Try again; its key refused by the gateway: the usual verdict, and the manual way stays
  button(c, 'Try again').click();
  assert.deepStrictEqual(out.pop(), { type: 'agents', request: { type: 'getKey' } });
  assert.ok(!c.textContent.includes('rejected the key'), 'the verdicts clear as it starts');
  host({ type: 'agents', replies: [{ type: 'gatewayVerdict', text: 'Example Gateway rejected the key.', canForce: false }], of: 'getKey' });
  assert.ok(c.textContent.includes('Example Gateway rejected the key.'));
  assert.deepStrictEqual([!!button(c, 'Try again'), shown(keyField), !!button(c, 'Save anyway')], [true, true, false]);
  // saved
  button(c, 'Try again').click(); out.pop();
  host({ type: 'agents', replies: [{ type: 'gatewaySaved', state: { tokenSet: true } }, { type: 'saved', way: 'gateway', terminalNote: '' }], of: 'getKey' });
  assert.ok(!!button(c, 'Get a key') && !button(c, 'Try again'), 'Get a key again once saved');
  assert.ok(shown(c.querySelector('.box')) || c.textContent.includes('Saved.'));
  const note = () => { const x = c.querySelector('.fitNote'); return x && shown(x) ? x.textContent : ''; };
  assert.strictEqual(note(), '', 'no note: none shown');
  // saved with the models the key has in place of the company's (Sean, 2026-12-03): the note says which, past the
  // replies after it (the way saved clears the verdicts), until the next run starts
  const NOTE = "Your key can't use example-router-bargain, so Claude tabs use gpt-luna instead.";
  button(c, 'Get a key').click(); out.pop();
  host({ type: 'agents', replies: [{ type: 'gatewaySaved', state: { tokenSet: true }, note: NOTE }, { type: 'saved', way: 'gateway', terminalNote: '' }], of: 'getKey' });
  assert.strictEqual(note(), NOTE, 'the note');
  // the step turns done and closes: the note stays in sight under it, as the email step's git line does, read out
  host({ type: 'state', state: st({ claude: { companyGateway: 'Example Gateway', keyCommand: true }, steps: [S('claude', 'Connect Example Gateway', true)] }) });
  assert.ok(!shown(c.querySelector('.body')), 'the step closed');
  assert.strictEqual(note(), NOTE, 'the note, still in sight');
  assert.strictEqual(c.querySelector('.fitNote').getAttribute('role'), 'status');
  host({ type: 'state', state: helperState() });   // not done again: open
  button(c, 'Get a key').click(); out.pop();
  assert.strictEqual(note(), '', 'gone as the next run starts');
  host({ type: 'agents', replies: [{ type: 'gatewaySaved', state: { tokenSet: true } }, { type: 'saved', way: 'gateway', terminalNote: '' }], of: 'getKey' });
  assert.strictEqual(note(), '', 'a save without one: none');
  // an answer that says nothing ends the run too; Agents not running is a failure
  button(c, 'Get a key').click(); out.pop();
  host({ type: 'agents', replies: [], of: 'getKey' });
  assert.strictEqual(button(c, 'Get a key').disabled, false);
  button(c, 'Get a key').click(); out.pop();
  host({ type: 'agents', error: "Agents (Claude Code and Codex) isn't running." });
  assert.ok(!!button(c, 'Try again') && shown(keyField));
  host({ type: 'agents', replies: [] });
  // a page opened while a key is being fetched (reloaded): the host's state says so; Cancel stops it
  host({ type: 'agents', replies: [{ type: 'gatewaySaved', state: { tokenSet: true } }], of: 'getKey' });
  assert.ok(!button(c, 'Cancel'), 'no Cancel when nothing runs');
  host({ type: 'state', state: st({ claude: { companyGateway: 'Example Gateway', keyCommand: true, keyRunning: true }, steps: steps('Getting your Example Gateway key… Sign in in the window that opened.') }) });
  assert.ok(button(c, 'Getting a key…') && button(c, 'Getting a key…').disabled, 'running, as the host says');
  assert.strictEqual(c.querySelector('.waiting').textContent, 'Getting your Example Gateway key… Sign in in the window that opened.');
  button(c, 'Cancel').click();
  assert.deepStrictEqual(out.pop(), { type: 'agents', request: { type: 'cancelKey' } });
  host({ type: 'agents', replies: [], of: 'cancelKey' });
  assert.ok(!!button(c, 'Getting a key…'), 'the answer to Cancel is not the end of the run');
  host({ type: 'agents', replies: [{ type: 'gatewayKeyFailed', text: 'Cancelled.' }], of: 'getKey' });
  host({ type: 'state', state: helperState() });
  assert.ok(!!button(c, 'Try again') && !button(c, 'Cancel') && c.textContent.includes('Cancelled.'), 'cancelled: Try again');
  // a state that no longer says running does not end a run this page started (its answer does)
  button(c, 'Try again').click(); out.pop();
  host({ type: 'state', state: helperState() });
  assert.ok(!!button(c, 'Getting a key…'));
  host({ type: 'agents', replies: [{ type: 'gatewaySaved', state: { tokenSet: true } }], of: 'getKey' });
}

{
// no secret check step (Sean, 2026-12-21): the page has no way to turn it on, and a step by that id, were one sent, shows
// no buttons for it
assert.ok(!raw.includes('secretsOn') && !raw.includes('The secret check is'), 'nothing of the step left in the page');
host({ type: 'state', state: st({ secretCheck: { on: false, offHere: true }, steps: [S('secrets', 'Check messages for secrets')] }) });
const sec = step('secrets');
assert.ok(!sec || (!button(sec, 'Turn it on') && !button(sec, 'Keep it on')), 'no Turn it on');
}

// words from the company file are text, never markup
host({ type: 'state', state: st({ title: '<img src=x onerror=alert(1)>', steps: [S('parts', '<b>x</b>')], parts: [{ id: 'odd', title: '<i>odd</i>', on: true }] }) });
assert.strictEqual(d.querySelector('img'), null);
assert.strictEqual(d.querySelector('b'), null);
assert.strictEqual(d.querySelector('h1').textContent, '<img src=x onerror=alert(1)>');

// nothing posted ever held a secret it was not sent to hold, and no reply put one in a field
assert.ok(!d.querySelectorAll('input[type=password]').length || [...d.querySelectorAll('input[type=password]')].every((i) => i.value === ''));

// ---- the details beside the steps, on a fresh page: the step last opened or clicked, else the one opened for being
// the first not done, else the first; its name, then the host's text; a link in it goes to the host
{
  assert.match(raw, /\.layout \{[^}]*display: grid; grid-template-columns: minmax\(300px, 440px\) minmax\(0, 640px\)/, 'wide: the steps, narrow (Sean: \"the description becomes so squeezed\"), then the details beside them');
  assert.match(raw, /\.details \{[^}]*position: sticky; top: 16px;/, 'the details stay in view while the page scrolls');
  assert.match(raw, /@media \(max-width: 760px\) \{ \.layout \{ grid-template-columns: minmax\(0, 680px\); \} \.details \{ position: static;/, 'narrow: one column, and no details of a height of their own');
  assert.match(raw, /--vscode-panel-border/);
  const sent = [];
  const page = new JSDOM(html, { runScripts: 'dangerously', virtualConsole, beforeParse(win) { win.acquireVsCodeApi = () => ({ postMessage: (m) => sent.push(JSON.parse(JSON.stringify(m))) }); } });
  const pw = page.window, pd = pw.document;
  const send = (m) => pw.dispatchEvent(new pw.MessageEvent('message', { data: m }));
  const at = (id) => pd.querySelector(`.step[data-id="${id}"]`);
  const aside = pd.getElementById('details');
  const heading = () => aside.querySelector('.detailsTitle').textContent;
  const D = (id, name, done = false, details = `<p>${id} text</p>`) => ({ id, name, done, waiting: '', details });
  assert.deepStrictEqual([...pd.querySelector('.layout').children].map((e) => e.id || e.firstElementChild.id), ['steps', 'details'], 'the details after the steps');
  assert.ok(!shown(aside), 'no state yet: no details');
  const three = (o = {}) => st({ steps: [D('github', 'Sign in to GitHub', true, '<p>github text <a href="https://cli.github.com/">cli.github.com</a></p>'),
    { ...D('tool:docs', o.docsName || 'Connect Example Docs', !!o.docsDone, '<p>docs text</p>'), tool: 'docs' }, D('parts', 'Choose your parts')] });
  send({ type: 'state', state: three() });
  assert.ok(shown(aside));
  assert.strictEqual(heading(), 'Connect Example Docs', 'before any click: the step opened for being the first not done');
  assert.strictEqual(aside.querySelector('.detailsText').innerHTML, '<p>docs text</p>', 'the host\'s text as it is');
  assert.strictEqual(aside.querySelector('h2').textContent, heading(), 'a heading with the step\'s name');
  // a click on a step's name, opening it or closing it
  at('github').querySelector('.name').click();
  assert.strictEqual(heading(), 'Sign in to GitHub');
  assert.ok(aside.textContent.includes('github text'));
  at('github').querySelector('.name').click();
  assert.ok(!at('github').classList.contains('open'));
  assert.strictEqual(heading(), 'Sign in to GitHub', 'closed by a click: still the one last clicked');
  // a click anywhere in a step; Enter on a name
  at('parts').click();
  assert.strictEqual(heading(), 'Choose your parts');
  at('tool:docs').querySelector('.name').dispatchEvent(new pw.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.strictEqual(heading(), 'Connect Example Docs');
  // a later state keeps it, with that state's name; once it is done, the details follow the next open step
  send({ type: 'state', state: three({ docsName: 'Connect Example Pages' }) });
  assert.strictEqual(heading(), 'Connect Example Pages');
  send({ type: 'state', state: three({ docsName: 'Connect Example Pages', docsDone: true }) });
  assert.strictEqual(heading(), 'Choose your parts', 'done: the details move on');
  // the clicked step gone: the one opened for being the first not done, then (all done) the first
  send({ type: 'state', state: st({ steps: [D('github', 'Sign in to GitHub', true), D('parts', 'Choose your parts')] }) });
  assert.strictEqual(heading(), 'Choose your parts');
  send({ type: 'state', state: st({ steps: three({ docsDone: true }).steps.slice(0, 2) }) });
  assert.strictEqual(heading(), 'Sign in to GitHub');
  // a link is VS Code's to open (2026-12-05, after the same in a Teams tab). VS Code's own handling of a click in a
  // webview, as 1.148 has it (webview/browser/pre/index.html, handleInnerClick): on the page's window, after the page's
  // own handlers, it opens any link clicked whose href isn't "#", whether or not the page prevented the default, and in
  // a trusted workspace without asking. The host opened it too, with openExternal, which asks first for a domain VS
  // Code doesn't trust.
  const opened = [];
  pw.addEventListener('click', (e) => {
    for (const n of e.composedPath()) if (n.tagName && n.tagName.toLowerCase() === 'a' && n.href) { if (n.getAttribute('href') !== '#') opened.push(n.href); e.preventDefault(); return; }
  });
  const link = aside.querySelector('a');
  link.dispatchEvent(new pw.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.deepStrictEqual([opened, sent.filter((m) => m.type === 'openLink')], [['https://cli.github.com/'], []], 'VS Code opens it; the host is not asked to as well');
  // a step without details: none shown
  send({ type: 'state', state: st({ steps: [D('parts', 'Choose your parts', false, '')] }) });
  assert.ok(!shown(aside));
}

// ---- the details in a narrow window: in each open step, under its controls, as long as it is open, and no column. Until
// 2026-12-31 the column went under all the steps there, out of sight. A wide window has the column alone. jsdom knows no
// width: a page is narrow here once its rules for a narrow window hold for any screen
{
  const NARROW = '@media (max-width: 760px)';
  const D = (id, name, done = false, details = `<p>${id} <a href="https://${id}.example/">text</a></p>`) => ({ id, name, done, waiting: '', details });
  const fresh = (css, ...steps) => {
    const page = new JSDOM(css, { runScripts: 'dangerously', virtualConsole, beforeParse(win) { win.acquireVsCodeApi = () => ({ postMessage: () => {} }); } });
    const pw = page.window, pd = pw.document;
    const inSight = (e) => { for (let x = e; x; x = x.parentElement) if (x.hidden || pw.getComputedStyle(x).display === 'none') return false; return true; };
    const send = (m) => pw.dispatchEvent(new pw.MessageEvent('message', { data: m }));
    const show = (...xs) => send({ type: 'state', state: st({ steps: xs }) });
    const at = (id) => pd.querySelector(`.step[data-id="${id}"]`);
    show(...steps);
    return { send, show, at, press: (id) => at(id).querySelector('.name').click(), look: (e) => pw.getComputedStyle(e),
      // what is in sight: each step's own details, as the host's HTML, then the column's heading
      seen: () => [...[...pd.querySelectorAll('.step .details')].filter(inSight).map((e) => [e.closest('.step').dataset.id, e.innerHTML]),
        ...[...pd.querySelectorAll('#details .detailsTitle')].filter(inSight).map((e) => e.textContent)] };
  };
  const GITHUB = D('github', 'Sign in to GitHub'), JIRA = D('jira', 'Sign in to Jira'), PARTS = D('parts', 'Choose your parts');
  const done = (x) => ({ ...x, done: true }), own = (x) => [x.id, x.details];
  assert.ok(html.includes(NARROW));
  const narrow = (...steps) => fresh(html.replaceAll(NARROW, '@media screen'), ...steps);

  let p = narrow(GITHUB, JIRA, PARTS);
  assert.deepStrictEqual(p.seen(), [own(GITHUB)], 'the step opened for being the first not done has its own, and there is no column');
  p.press('jira');
  assert.deepStrictEqual(p.seen(), [own(GITHUB), own(JIRA)], 'two open: each its own, so nothing moves as he goes from one to the other');
  p.at('github').click();
  assert.deepStrictEqual(p.seen(), [own(GITHUB), own(JIRA)]);
  p.press('github');
  assert.deepStrictEqual(p.seen(), [own(JIRA)], 'closed: its details go with it');
  // a state that changes nothing in them leaves them as they are, with what is chosen in them; one that does shows it
  const link = p.at('jira').querySelector('.details a');
  p.show(GITHUB, JIRA, PARTS);
  assert.strictEqual(p.at('jira').querySelector('.details a'), link);
  p.show(GITHUB, { ...JIRA, details: '<p>other text</p>' }, PARTS);
  assert.deepStrictEqual(p.seen(), [['jira', '<p>other text</p>']]);
  // done: the step closes with its details, and the next one opens with its own
  p = narrow(GITHUB, JIRA, PARTS);
  p.show(done(GITHUB), JIRA, PARTS);
  assert.deepStrictEqual(p.seen(), [own(JIRA)]);
  p.show(done(GITHUB), done(JIRA), done(PARTS));
  assert.deepStrictEqual(p.seen(), [], 'all done, none open: none');
  p.send({ type: 'openStep', step: 'github' });
  assert.deepStrictEqual(p.seen(), [own(GITHUB)], 'the step the host opens has them, too');
  // a step with none, and one whose text goes: no empty box
  p = narrow({ ...GITHUB, details: '' }, JIRA);
  assert.deepStrictEqual(p.seen(), []);
  p = narrow(GITHUB, JIRA);
  p.show({ ...GITHUB, details: undefined }, JIRA);
  assert.deepStrictEqual(p.seen(), []);
  // under the controls, and under what a step keeps in sight below them
  p = narrow(D('email', 'Your email'), D('claude', 'Connect Claude'));
  assert.deepStrictEqual(['email', 'claude'].map((id) => [...p.at(id).children].map((e) => e.className)), [['head', 'body', 'muted gitLine', 'details'], ['head', 'body', 'muted fitNote', 'details']]);
  // at their full height, going along with the page, and a long address in them broken where the step ends
  const { position, maxHeight, overflowWrap } = p.look(p.at('email').querySelector('.details'));
  assert.deepStrictEqual([position, maxHeight, overflowWrap], ['static', 'none', 'anywhere']);
  // no heading says there which step they are of, or which has opened: the step itself is a group of that name, which a
  // screen reader says as the keyboard comes into it
  const named = () => [...p.at('email').parentElement.children].map((e) => [e.getAttribute('role'), e.getAttribute('aria-label')]);
  assert.deepStrictEqual(named(), [['group', 'Your email'], ['group', 'Connect Claude']]);
  p.show(D('email', 'Your email at work'), D('claude', ''));
  assert.deepStrictEqual(named(), [['group', 'Your email at work'], ['group', 'claude']], 'by the name it has now, as its heading');

  // wide: the column alone, whichever steps are open
  p = fresh(html, GITHUB, JIRA, PARTS);
  assert.deepStrictEqual(p.seen(), ['Sign in to GitHub']);
  p.press('jira');
  assert.deepStrictEqual(p.seen(), ['Sign in to Jira']);
}

// ---- a fresh page, before Agents answers anything: Log In, and Log In in a Private Window not until Agents offers it
// (note 230)
{
  const page = new JSDOM(html, { runScripts: 'dangerously', virtualConsole, beforeParse(win) { win.acquireVsCodeApi = () => ({ postMessage: () => {} }); } });
  const pw = page.window;
  pw.dispatchEvent(new pw.MessageEvent('message', { data: { type: 'state', state: st({ steps: [S('claude', 'Connect Claude')] }) } }));
  const sub = pw.document.querySelector('.step[data-id="claude"] .way[data-way="subscription"]');
  assert.ok(button(sub, 'Log In') && !button(sub, 'Log In in a Private Window'), 'Log In alone');
}

// ---- openStep, on a fresh page: the step the host asks for opens and its details show, as a click on its name does;
// an id with no step changes nothing
{
  const page = new JSDOM(html, { runScripts: 'dangerously', virtualConsole, beforeParse(win) { win.acquireVsCodeApi = () => ({ postMessage: () => {} }); } });
  const pw = page.window, pd = pw.document;
  const send = (m) => pw.dispatchEvent(new pw.MessageEvent('message', { data: m }));
  const D = (id, name, done = false) => ({ id, name, done, waiting: '', details: `<p>${id} text</p>` });
  const now = () => [[...pd.querySelectorAll('.step.open')].map((s) => s.dataset.id), pd.querySelector('#details .detailsTitle').textContent,
    pd.querySelector('#details .detailsText').innerHTML];
  send({ type: 'state', state: st({ steps: [D('email', 'Your email', true), D('companySignIn', 'Sign in to Claude Enterprise'), D('parts', 'Choose your parts')] }) });
  assert.deepStrictEqual(now(), [['companySignIn'], 'Sign in to Claude Enterprise', '<p>companySignIn text</p>']);
  send({ type: 'openStep', step: 'email' });
  assert.deepStrictEqual(now(), [['email', 'companySignIn'], 'Your email', '<p>email text</p>']);
  send({ type: 'openStep', step: 'nope' });
  send({ type: 'openStep', step: 7 });
  assert.deepStrictEqual(now(), [['email', 'companySignIn'], 'Your email', '<p>email text</p>']);
}

// ---- one of the company's tools done: the step the page opens next comes into view, and when that is a tool's too its
// first control has the focus, so that the next sign-in is at hand (Sean, 2026-12-21, when one step held them all: "it
// says connected but it's not moving on"). Nothing moves while the user is in another step, and the page takes no focus
// it hasn't got (a terminal's, another tab's)
{
  const DOCS = T('docs', 'Connect Example Docs'), MAIL = T('mail', 'Connect Example Mail'), TICKETS = T('tickets', 'Connect Example Tickets');
  const PARTS = S('parts', 'Choose your parts'), GITHUB = S('github', 'Sign in to GitHub'), JIRA = S('jira', 'Sign in to Jira');
  const done = (x) => ({ ...x, done: true });
  const three = [docs, row({ id: 'mail', name: 'Example Mail', kind: 'mcpTool', button: 'Sign in with Example' }), row({ id: 'tickets', name: 'Example Tickets', kind: 'command' })];
  // a page of its own, its rows there before its steps; `went`: the steps brought into view, and how (the focus itself
  // scrolls nothing, which would cut the smooth scroll short: `jumped`); `more`: how much higher a step is than the window
  const fresh = (steps, { focused = true, rows = three, more = -1 } = {}) => {
    const page = new JSDOM(html, { runScripts: 'dangerously', virtualConsole, beforeParse(win) { win.acquireVsCodeApi = () => ({ postMessage: () => {} }); } });
    const pw = page.window, pd = pw.document, went = [], jumped = [];
    Object.defineProperty(pw.HTMLElement.prototype, 'offsetHeight', { get() { return this.classList.contains('step') ? pw.innerHeight + more : 0; } });
    pw.HTMLElement.prototype.scrollIntoView = function (o) { went.push([this.dataset.id, `${o.block}, ${o.behavior}`]); };
    const focus = pw.HTMLElement.prototype.focus;
    pw.HTMLButtonElement.prototype.focus = function (o) { if (!o || !o.preventScroll) jumped.push(this.textContent); focus.call(this, o); };
    pd.hasFocus = () => focused;
    const send = (m) => pw.dispatchEvent(new pw.MessageEvent('message', { data: m }));
    const show = (...xs) => send({ type: 'state', state: st({ steps: xs }) });
    const at = (id) => pd.querySelector(`.step[data-id="${id}"]`);
    send({ type: 'rows', rows });
    show(...steps);
    return { went, jumped, show, at, focus: () => pd.activeElement, opened: () => [...pd.querySelectorAll('.step.open')].map((x) => x.dataset.id) };
  };
  const token = (p) => p.at('tool:docs').querySelector('input[type=password]');
  // a state that changes nothing moves nothing; then the tool done, the focus in its own box
  let p = fresh([DOCS, MAIL, TICKETS, PARTS]);
  assert.deepStrictEqual([rowsIn(p.at('tool:docs')), rowsIn(p.at('tool:mail')), rowsIn(p.at('tool:tickets'))], [['docs'], ['mail'], ['tickets']], 'each step its own row');
  token(p).focus();
  p.show(DOCS, MAIL, TICKETS, PARTS);
  assert.ok(!p.went.length && p.focus() === token(p), 'nothing done: nothing moves');
  p.show(done(DOCS), MAIL, TICKETS, PARTS);
  assert.deepStrictEqual([p.opened(), p.went], [['tool:mail'], [['tool:mail', 'nearest, smooth']]]);
  assert.ok(p.at('tool:mail').contains(p.focus()) && p.focus().textContent === 'Sign in with Example', "the next one's sign-in is ready to press");
  p.show(done(DOCS), done(MAIL), TICKETS, PARTS);
  assert.deepStrictEqual([p.went.length, p.at('tool:tickets').contains(p.focus()), p.jumped], [2, true, []], 'and on to the next');
  // the last of them: the next step is no tool's. It comes into view; its box or button isn't taken for the user
  p.show(done(DOCS), done(MAIL), done(TICKETS), PARTS);
  assert.deepStrictEqual([p.opened(), p.went[2], p.at('parts').contains(p.focus())], [['parts'], ['parts', 'nearest, smooth'], false]);
  // one higher than the window, its details in it, comes in by its top: scrolled down in the step before, he would
  // otherwise have its end in sight, and its name and its button above that. One just as high is in sight whole
  for (const [more, block] of [[1, 'start'], [0, 'nearest']]) {
    p = fresh([DOCS, MAIL, TICKETS, PARTS], { more });
    p.show(done(DOCS), MAIL, TICKETS, PARTS);
    assert.deepStrictEqual(p.went, [['tool:mail', `${block}, smooth`]], `${more} px higher than the window`);
  }
  // the last step of all: nowhere to go
  p = fresh([DOCS]);
  p.show(done(DOCS));
  assert.deepStrictEqual([p.opened(), p.went], [[], []]);
  // two done at once, the focus in either: on to the third
  for (const id of ['tool:docs', 'tool:mail']) {
    p = fresh([DOCS, MAIL, TICKETS]);
    p.at('tool:mail').querySelector('.name').click();
    p.at(id).querySelector('.tool button').focus();
    p.show(done(DOCS), done(MAIL), TICKETS);
    assert.deepStrictEqual([p.went, p.at('tool:tickets').contains(p.focus())], [[['tool:tickets', 'nearest, smooth']], true], id);
  }
  // no focus in the page yet (the button pressed was disabled as it ran): the next one's all the same
  p = fresh([DOCS, MAIL]);
  p.show(done(DOCS), MAIL);
  assert.ok(p.went.length === 1 && p.at('tool:mail').contains(p.focus()));
  // the next one's row being checked: nothing of it to press yet, and Not Now, which would put it aside, isn't offered
  p = fresh([DOCS, MAIL], { rows: [three[0], { ...three[1], state: 'checking' }] });
  p.show(done(DOCS), MAIL);
  assert.deepStrictEqual([p.went.length, p.at('tool:mail').contains(p.focus())], [1, false]);
  // the page without the focus: the step comes into view alone
  p = fresh([DOCS, MAIL], { focused: false });
  p.show(done(DOCS), MAIL);
  assert.deepStrictEqual([p.went.length, p.at('tool:mail').contains(p.focus())], [1, false]);
  // the user in another step, opened by hand: the next one opens, and nothing moves
  p = fresh([DOCS, MAIL, JIRA]);
  p.at('jira').querySelector('.name').click();
  const site = p.at('jira').querySelector('input[name=site]');
  site.focus();
  p.show(done(DOCS), MAIL, JIRA);
  assert.deepStrictEqual([p.opened(), p.went, p.focus() === site], [['tool:mail', 'jira'], [], true]);
  // done while an earlier step is still the open one: that one stays, and nothing moves
  p = fresh([GITHUB, DOCS, MAIL]);
  p.at('tool:docs').querySelector('.name').click();
  p.show(GITHUB, done(DOCS), MAIL);
  assert.deepStrictEqual([p.opened(), p.went], [['github'], []]);
  // another kind of step done, or a tool's step newly the first left (one before it gone): as before, nothing moves
  p.show(done(GITHUB), done(DOCS), MAIL);
  assert.deepStrictEqual([p.opened(), p.went], [['tool:mail'], []]);
  p = fresh([GITHUB, done(DOCS), MAIL]);
  p.show(done(DOCS), MAIL);
  assert.deepStrictEqual([p.opened(), p.went, p.at('tool:mail').contains(p.focus())], [['tool:mail'], [], false]);
}

// ---- "I'm done for now": a link under the steps while one is left, whichever is open, and for nothing before the first state
{
  const LATER = "I'm done for now. I'll do the rest later.";
  const sent = [];
  const page = new JSDOM(html, { runScripts: 'dangerously', virtualConsole, beforeParse(v) { v.acquireVsCodeApi = () => ({ postMessage: (m) => sent.push(m) }); } }).window;
  const show = (...steps) => page.dispatchEvent(new page.MessageEvent('message', { data: { type: 'state', state: st({ steps }) } }));
  const link = [...page.document.querySelectorAll('button.link')].find((b) => b.textContent === LATER);
  const inSight = () => { for (let e = link; e; e = e.parentElement) if (e.hidden) return false; return true; };
  assert.strictEqual(inSight(), false, 'no steps yet');
  show(S('github', 'Sign in to GitHub'), S('parts', 'Choose your parts'));
  assert.strictEqual(inSight(), true, 'a first run, nothing done');
  show(S('github', 'Sign in to GitHub', true), S('parts', 'Choose your parts'));
  assert.strictEqual(inSight(), true, 'one done, one left');
  assert.ok(page.document.getElementById('steps').compareDocumentPosition(link) & page.Node.DOCUMENT_POSITION_FOLLOWING, 'under the steps');
  assert.ok(link.compareDocumentPosition(page.document.getElementById('details')) & page.Node.DOCUMENT_POSITION_FOLLOWING, 'and before the details beside them');
  sent.length = 0;
  link.click();
  assert.deepStrictEqual(JSON.parse(JSON.stringify(sent)), [{ type: 'doneForNow' }]);
  show(S('github', 'Sign in to GitHub', true), S('parts', 'Choose your parts', true));
  assert.strictEqual(inSight(), false, 'none left: nothing to put off');
  show(S('github', 'Sign in to GitHub'), S('parts', 'Choose your parts', true));
  assert.strictEqual(inSight(), true, 'one to do again');
}

console.log('getStartedPage.test.js passed');
