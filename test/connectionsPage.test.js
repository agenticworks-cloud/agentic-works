'use strict';
// The Connections page (src/connectionsPage.js), run in a DOM (jsdom from parts/agents) and driven as the host drives it.
const assert = require('node:assert');
const path = require('node:path');

const root = path.join(__dirname, '..');
const { JSDOM, VirtualConsole } = require(require.resolve('jsdom', { paths: [path.join(root, 'parts', 'agents')] }));
const { connectionsHtml } = require(path.join(root, 'src', 'connectionsPage'));
const { pageRows, LINES } = require(path.join(root, 'src', 'connectionRows'));

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

const NOW = new Date(2026, 10, 29, 14, 30).getTime();
const TITLES = { agents: 'Agents', jira: 'Jira & Confluence', teams: 'Teams', pullRequests: 'Pull Requests', repos: 'Repos' };
const ALL = { github: true, claude: true, tools: true, teams: true, jira: true, codex: true };
const ACME = { steps: { gateway: 'Connect Acme AI Gateway', tools: 'Connect your Acme tools' } };
const FILE = '/home/lee/.acme-365-token.json';
const TOOL = { id: 'acme365', name: 'Acme 365', state: 'notConnected', doneWhen: { file: FILE } };

const rowsOf = (answers, over = {}) => pageRows({ company: ACME, shown: ALL, titles: TITLES, answers, tools: [TOOL], tokenFiles: {}, now: NOW, ...over });
const GITHUB = { id: 'github', state: 'signedOut', reason: 'gh is signed out.', accounts: [
  { login: 'lee', via: 'gh', state: 'signedOut', reason: 'The token was refused.' }, { login: 'mina', via: 'vscode', state: 'connected' }] };
const ANSWERS = {
  pullRequests: { rows: [GITHUB] },
  agents: { rows: [{ id: 'claude', state: 'connected', who: 'lee@acme.example' }, { id: 'codex', state: 'signedOut', reason: 'Codex is signed out.' }] },
  teams: { rows: [{ id: 'teams', state: 'signedOut', reason: 'Teams asks for a sign-in.', stopped: 'The Teams view.' }] },
  jira: { rows: [{ id: 'jira', state: 'connected', who: 'lee@acme.example' }] },
};
const CONTROLS = { claude: { companyGateway: 'Acme AI Gateway' }, github: { logins: ['lee'] }, teams: { rowId: 'acme365' }, jira: { rowId: '', site: 'https://acme.atlassian.net', email: 'lee@acme.example', form: true } };
const stateOf = (over = {}) => ({
  title: 'Acme Works', checkedAt: NOW, checkedText: 'Checked 14:30', checking: false, rows: rowsOf(ANSWERS), pick: null,
  controls: CONTROLS, tools: [{ id: 'acme365', name: 'Acme 365', state: 'notConnected', canSignIn: true }], ...over,
});

// a fresh page, with what it posted and helpers to drive and read it
function page() {
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => { throw new Error('PAGE SCRIPT ERROR: ' + ((e.detail && e.detail.message) || e.message)); });
  const out = [];
  const raw = connectionsHtml({ nonce: 'n', cspSource: 'x' });
  const html = raw.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '');
  const dom = new JSDOM(html, { runScripts: 'dangerously', virtualConsole, beforeParse(w) { w.acquireVsCodeApi = () => ({ postMessage: (m) => out.push(JSON.parse(JSON.stringify(m))) }); } });
  const w = dom.window, d = w.document;
  const shown = (el) => { for (let e = el; e && e !== d.body; e = e.parentElement) if (e.hidden) return false; return true; };
  return {
    out, w, d, shown,
    host: (m) => w.dispatchEvent(new w.MessageEvent('message', { data: m })),
    state: (s) => w.dispatchEvent(new w.MessageEvent('message', { data: { type: 'state', state: s } })),
    row: (id) => d.querySelector(`.step[data-id="${id}"]`),
    open: () => [...d.querySelectorAll('.step.open')].map((s) => s.dataset.id),
    button: (el, text) => [...el.querySelectorAll('button')].find((b) => b.textContent === text && shown(b)),
    details: () => d.getElementById('details'),
  };
}

test('rows are drawn in order, with their names, lines and marks', () => {
  const p = page();
  assert.deepStrictEqual(p.out, [{ type: 'ready' }], 'the page asks for its state');
  p.state(stateOf());
  assert.strictEqual(p.d.querySelector('h1').textContent, 'Connections for Acme Works');
  assert.ok(p.d.body.textContent.includes('Checked 14:30'));
  assert.deepStrictEqual([...p.d.querySelectorAll('.step')].map((s) => s.dataset.id), ['github', 'claude', 'tools', 'teams', 'jira', 'codex']);
  assert.deepStrictEqual([...p.d.querySelectorAll('.step > .head .name')].map((n) => n.textContent),
    ['Sign in to GitHub', 'Connect Acme AI Gateway', 'Connect your Acme tools', 'Sign in to Teams', 'Connect Jira and Confluence', 'Codex']);
  const github = p.row('github');
  assert.strictEqual(github.querySelector('.mark').textContent, '✗');
  assert.strictEqual(github.querySelector('.line').textContent, 'Signed out');
  assert.strictEqual(p.row('claude').querySelector('.mark').textContent, '✓');
  assert.strictEqual(p.row('claude').querySelector('.line').textContent, 'Connected with lee@acme.example');
  assert.strictEqual(p.row('claude').querySelector('.asOf').textContent, rowsOf(ANSWERS).find((r) => r.id === 'claude').asOfText);
  // GitHub's accounts: login, way in, state and reason; a Sign In each, with what it does
  const accounts = [...github.querySelectorAll('.account')];
  assert.strictEqual(accounts.length, 2);
  assert.ok(accounts[0].textContent.startsWith('lee · gh'));
  assert.ok(accounts[0].textContent.includes(LINES.signedOut) && accounts[0].textContent.includes('The token was refused.'));
  assert.ok(accounts[1].textContent.startsWith('mina · VS Code'));
  const signIn = accounts[1].querySelector('button');
  assert.strictEqual(signIn.title, "Opens VS Code's GitHub sign-in.");
  signIn.click();
  assert.deepStrictEqual(p.out.pop(), { type: 'githubAccount', login: 'mina', via: 'vscode' });
  // the controls and the tools row are in place
  assert.ok(p.button(p.row('github'), 'Sign In to GitHub') || p.button(p.row('github'), 'Add Another Account'));
  assert.ok(p.row('tools').textContent.includes('Acme 365'));
  assert.ok(p.row('teams').textContent.includes('Acme 365'), "Teams' own tool row");
  p.button(p.row('codex'), 'Log In').click();
  assert.deepStrictEqual(p.out.pop(), { type: 'codexLogin', device: false });
  p.button(p.row('codex'), 'Device Code').click();
  assert.deepStrictEqual(p.out.pop(), { type: 'codexLogin', device: true });
});

test('a row not connected is open, and a connected one closed; a click on a name toggles it and selects it', () => {
  const p = page();
  p.state(stateOf());
  assert.deepStrictEqual(p.open(), ['github', 'tools', 'teams', 'codex']);
  assert.ok(!p.shown(p.row('claude').querySelector('.body')), 'a closed row hides its body');
  p.out.length = 0;
  p.row('claude').querySelector('.name').click();
  assert.deepStrictEqual(p.out.filter((m) => m.type !== 'agents'), [{ type: 'select', row: 'claude' }]);
  assert.ok(p.out.some((m) => m.type === 'agents' && m.request.type === 'gatewayReady'), 'its control asks for its state once opened');
  assert.deepStrictEqual(p.open(), ['github', 'claude', 'tools', 'teams', 'codex']);
  assert.strictEqual(p.details().querySelector('.detailsTitle').textContent, 'Connect Acme AI Gateway', 'its details are shown');
  p.row('teams').querySelector('.name').click();
  assert.deepStrictEqual(p.open(), ['github', 'claude', 'tools', 'codex']);
  // a new state keeps what was toggled, and a row not toggled follows its own state
  const signedOut = rowsOf({ ...ANSWERS, jira: { rows: [{ id: 'jira', state: 'signedOut' }] } });
  p.state(stateOf({ rows: signedOut }));
  assert.deepStrictEqual(p.open(), ['github', 'claude', 'tools', 'jira', 'codex']);
  // the name is reachable and works from the keyboard
  const name = p.row('claude').querySelector('.name');
  assert.strictEqual(name.tabIndex, 0);
  name.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.ok(!p.open().includes('claude'));
});

test('the row picked is open, and its details show', () => {
  const p = page();
  p.state(stateOf({ pick: 'jira' }));
  assert.ok(p.open().includes('jira'), 'a connected row picked starts open');
  const details = p.details();
  assert.ok(p.shown(details));
  assert.strictEqual(details.querySelector('.detailsTitle').textContent, 'Connect Jira and Confluence');
  const jira = rowsOf(ANSWERS).find((r) => r.id === 'jira').details;
  const labels = [...details.querySelectorAll('.detailsText h3')].map((h) => h.textContent);
  assert.deepStrictEqual(labels, ['Now', 'What Sign In does'], 'a label with no text is left out');
  const text = details.textContent;
  assert.ok(text.includes(jira.now) && text.includes(jira.does) && !jira.why && !jira.stopped);
  // the row last selected comes first; then the pick
  p.row('teams').querySelector('.name').click();
  assert.strictEqual(details.querySelector('.detailsTitle').textContent, 'Sign in to Teams');
  assert.deepStrictEqual([...details.querySelectorAll('.detailsText h3')].map((h) => h.textContent), ['Now', 'Why', 'What it stopped', 'What Sign In does']);
  assert.ok(details.textContent.includes('Teams asks for a sign-in.') && details.textContent.includes('The Teams view.'));
  // without a pick or a selection: the first row open
  const q = page();
  q.state(stateOf());
  assert.strictEqual(q.details().querySelector('.detailsTitle').textContent, 'Sign in to GitHub');
  q.state(stateOf({ rows: rowsOf({}, { shown: { claude: true } }).map((r) => ({ ...r, open: false })) }));
  assert.strictEqual(q.details().querySelector('.detailsTitle').textContent, 'Connect Acme AI Gateway', 'else the first row');
});

test("What it stopped shows only for a row that isn't connected and isn't unchecked (R34)", () => {
  const labels = (answers, pick, over) => {
    const p = page();
    p.state(stateOf({ rows: rowsOf(answers, over), pick }));
    assert.strictEqual(p.details().querySelector('.detailsTitle').textContent, rowsOf(answers, over).find((r) => r.id === pick).name);
    return [...p.details().querySelectorAll('.detailsText h3')].map((h) => h.textContent);
  };
  const plain = ['Now', 'What Sign In does'];
  // connected: Claude, Jira, GitHub, and the tools row
  assert.deepStrictEqual(labels(ANSWERS, 'claude'), plain);
  assert.deepStrictEqual(labels(ANSWERS, 'jira'), plain);
  assert.deepStrictEqual(labels({ ...ANSWERS, pullRequests: { rows: [{ id: 'github', state: 'connected', accounts: [{ login: 'lee', via: 'gh', state: 'connected' }] }] } }, 'github'), plain);
  assert.deepStrictEqual(labels(ANSWERS, 'tools', { tools: [{ ...TOOL, state: 'connected' }] }), plain);
  // unchecked: by the part's answer, and by no answer in time
  assert.deepStrictEqual(labels({ ...ANSWERS, jira: { rows: [{ id: 'jira', state: 'unchecked', stopped: 'The Jira view.' }] } }, 'jira'), plain);
  assert.deepStrictEqual(labels({ ...ANSWERS, teams: { error: 'timeout' } }, 'teams'), ['Now', 'Why', 'What Sign In does']);
  // not running, and signed out: what it stopped
  assert.deepStrictEqual(labels({ ...ANSWERS, teams: { error: 'notRunning' } }, 'teams'), ['Now', 'What it stopped', 'What Sign In does']);
  assert.deepStrictEqual(labels(ANSWERS, 'teams'), ['Now', 'Why', 'What it stopped', 'What Sign In does']);
  assert.deepStrictEqual(labels(ANSWERS, 'tools'), ['Now', 'What it stopped', 'What Sign In does']);
});

test('Check all posts checkAll, and reads Checking all… until a state with checking false', () => {
  const p = page();
  p.state(stateOf());
  const check = p.button(p.d.body, 'Check all');
  assert.ok(check);
  p.out.length = 0;
  check.click();
  assert.deepStrictEqual(p.out, [{ type: 'checkAll' }]);
  assert.strictEqual(check.textContent, 'Checking all…');
  p.state(stateOf({ checking: true }));
  assert.strictEqual(check.textContent, 'Checking all…');
  p.state(stateOf({ checking: false, checkedText: 'Checked 14:31' }));
  assert.strictEqual(check.textContent, 'Check all');
  assert.ok(p.d.body.textContent.includes('Checked 14:31'));
  // a check the host started shows too
  const q = page();
  q.state(stateOf({ checking: true }));
  assert.strictEqual(q.button(q.d.body, 'Checking all…').textContent, 'Checking all…');
});

test("Claude's control has no Not Now: that is Get started's, to put a step aside (R35)", () => {
  const p = page();
  p.state(stateOf({ pick: 'claude' }));
  const claude = p.row('claude');
  assert.ok(p.shown(claude.querySelector('.body')), 'its row is open');
  assert.ok(p.button(claude, 'Get a key'), 'its control is in place');
  assert.deepStrictEqual([...p.d.querySelectorAll('button')].filter((b) => b.textContent === 'Not Now').length, 0, 'no Not Now anywhere, shown or hidden');
  for (const b of claude.querySelectorAll('button')) b.click();
  assert.ok(!p.out.some((m) => m.type === 'notNow'), 'nothing posts notNow');
});

test("a row that isn't running has no buttons", () => {
  const p = page();
  p.state(stateOf({ rows: rowsOf({ ...ANSWERS, agents: { error: 'notRunning' }, pullRequests: { error: 'notRunning' } }), pick: 'codex' }));
  for (const id of ['claude', 'codex', 'github']) {
    const r = p.row(id);
    assert.strictEqual(r.querySelector('.line').textContent.includes("isn't running"), true, id);
    assert.deepStrictEqual([...r.querySelectorAll('button')].map((b) => b.textContent), [], `${id} has no buttons`);
  }
  assert.ok(p.open().includes('codex'));
  assert.ok(p.row('teams').querySelector('button'), 'a row running keeps its buttons');
  // and gets them back once it runs
  p.state(stateOf());
  assert.ok(p.button(p.row('codex'), 'Log In'));
  assert.ok(p.row('github').querySelector('.account button'));
});

test("a part's words are shown as text", () => {
  const p = page();
  const evil = '<img src=x onerror=alert(1)>';
  const rows = rowsOf({ ...ANSWERS, teams: { rows: [{ id: 'teams', state: 'signedOut', reason: evil, notes: [evil, '<a href="https://evil.example">x</a>'], stopped: evil, who: evil }] } });
  rows[0].accounts = [{ login: evil, via: 'gh', state: 'signedOut', reason: evil }];
  rows[0].name = evil; rows[0].line = evil; rows[0].details.now = evil;
  p.state(stateOf({ rows, title: evil, checkedText: evil, pick: 'teams' }));
  assert.strictEqual(p.d.querySelectorAll('img').length, 0);
  assert.strictEqual(p.d.querySelectorAll('.step:not([data-id="jira"]) a, #details a').length, 0, 'no link from a part');
  assert.ok(p.row('teams').textContent.includes(evil));
  assert.ok(p.details().textContent.includes(evil));
  assert.ok(p.d.querySelector('h1').textContent.includes(evil));
  // the one link, the Jira form's, goes to the host and does not navigate
  p.state(stateOf({ pick: 'jira', rows: rowsOf({ ...ANSWERS, jira: { rows: [{ id: 'jira', state: 'signedOut' }] } }) }));
  const links = [...p.d.querySelectorAll('a')];
  assert.strictEqual(links.length, 1);
  assert.strictEqual(links[0].textContent, 'Create one');
  p.out.length = 0;
  const click = new p.w.MouseEvent('click', { bubbles: true, cancelable: true });
  links[0].dispatchEvent(click);
  assert.strictEqual(click.defaultPrevented, true);
  assert.deepStrictEqual(p.out.filter((m) => m.type !== 'select'), [{ type: 'openLink', url: 'https://id.atlassian.com/manage-profile/security/api-tokens' }]);
});

test('a new open at a row selects it, and opens it even after the user closed it', () => {
  const p = page();
  p.state(stateOf({ pick: 'teams', pickSeq: 1 }));
  assert.strictEqual(p.details().querySelector('.detailsTitle').textContent, 'Sign in to Teams', 'the first state with a pickSeq counts as a new open');
  p.row('github').querySelector('.name').click();
  p.row('teams').querySelector('.name').click();
  assert.ok(!p.open().includes('teams'), 'the user closed it');
  assert.strictEqual(p.details().querySelector('.detailsTitle').textContent, 'Sign in to Teams');
  p.row('github').querySelector('.name').click();
  assert.strictEqual(p.details().querySelector('.detailsTitle').textContent, 'Sign in to GitHub');
  p.state(stateOf({ pick: 'teams', pickSeq: 2 }));
  assert.strictEqual(p.details().querySelector('.detailsTitle').textContent, 'Sign in to Teams');
  assert.ok(p.open().includes('teams'));
});

test('an unchanged pick changes nothing', () => {
  const p = page();
  p.state(stateOf({ pick: 'teams', pickSeq: 2 }));
  p.row('github').querySelector('.name').click();
  p.row('teams').querySelector('.name').click();
  p.row('github').querySelector('.name').click();   // github open again, and selected
  p.state(stateOf({ pick: 'teams', pickSeq: 2 }));
  assert.strictEqual(p.details().querySelector('.detailsTitle').textContent, 'Sign in to GitHub', 'the selection stands');
  assert.ok(!p.open().includes('teams') && p.open().includes('github'), 'the toggles stand');
  p.state(stateOf({ pick: 'teams' }));   // no pickSeq
  assert.strictEqual(p.details().querySelector('.detailsTitle').textContent, 'Sign in to GitHub');
  assert.ok(!p.open().includes('teams'));
});

test('the CSP is nonce-only, with no inline handlers', () => {
  const raw = connectionsHtml({ nonce: 'n', cspSource: 'x' });
  assert(/Content-Security-Policy[^>]*script-src 'nonce-n';/.test(raw), 'its script runs by nonce only');
  assert(/style-src x 'nonce-n';/.test(raw));
  assert(!/script-src[^;]*unsafe-inline/.test(raw), 'no inline scripts allowed');
  assert(!/\son[a-z]+=/i.test(raw), 'no inline handlers');
  assert.strictEqual(page().d.title, 'Connections');
});

(async () => {
  let failed = 0;
  for (const { name, fn } of tests) {
    try {
      await fn();
      console.log(`ok - ${name}`);
    } catch (e) {
      failed++;
      console.log(`not ok - ${name}\n${e.stack}`);
    }
  }
  console.log(failed ? `${failed} of ${tests.length} failed` : `connectionsPage.test.js passed (${tests.length})`);
  process.exitCode = failed ? 1 : 0;
})();
