'use strict';
// The Connections page (src/connectionsPage.js), run in a DOM (jsdom from parts/agents) and driven as the host drives it.
const assert = require('node:assert');
const path = require('node:path');

const root = path.join(__dirname, '..');
const { JSDOM, VirtualConsole } = require(require.resolve('jsdom', { paths: [path.join(root, 'parts', 'agents')] }));
const { connectionsHtml } = require(path.join(root, 'src', 'connectionsPage'));
const { pageRows, pageGroups, cleanAnswer, addAt, LINES } = require(path.join(root, 'src', 'connectionRows'));

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
// A run that stops before it says how it went fails: on a wait that never ends, with nothing left to keep it running,
// node stops, and with 0 unless this says otherwise. The end sets it again
process.exitCode = 1;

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
// Agents' rows, one per profile (note 230), and the state with them in Claude's place and Add's place, as the host sends it
const PROFILE_ROWS = [
  { id: 'profile:company', name: 'Acme', vendor: 'claude', way: 'gateway', company: true, walkthrough: false, removable: false, state: 'connected', who: 'Acme AI Gateway' },
  { id: 'profile:p-1', name: 'claude (personal)', vendor: 'claude', way: 'signIn', company: false, walkthrough: false, removable: true, state: 'signedOut', reason: 'Signed out.' },
  { id: 'profile:p-c', name: 'codex', vendor: 'codex', way: 'chatgpt', company: false, walkthrough: false, removable: true, state: 'signedOut' },
  { id: 'profile:p-k', name: 'Work key', vendor: 'claude', way: 'apiKey', company: false, walkthrough: false, removable: true, state: 'connected', who: 'your Anthropic API key' },
];
const profileState = (profiles = PROFILE_ROWS, over = {}) => {
  const rows = rowsOf({ ...ANSWERS, agents: { rows: profiles } });
  return stateOf({ rows, addAt: addAt(rows, { company: ACME, shown: ALL }), ...over });
};
const walkthrough = (id) => PROFILE_ROWS.map((r) => ({ ...r, walkthrough: r.id === id }));

// VS Code's own handling of a click in a webview, as 1.148 has it (webview/browser/pre/index.html, handleInnerClick): on
// the page's window, after the page's own handlers, it opens any link clicked whose href isn't "#", whether or not the
// page prevented the default, and in a trusted workspace without asking.
function vscodeOpens(w) {
  const opened = [];
  w.addEventListener('click', (e) => {
    for (const n of e.composedPath()) {
      if (n.tagName && n.tagName.toLowerCase() === 'a' && n.href) { if (n.getAttribute('href') !== '#') opened.push(n.href); e.preventDefault(); return; }
    }
  });
  return opened;
}

// a fresh page, with what it posted and helpers to drive and read it. jsdom knows no width: a page is a narrow window's
// once its rules for one hold for any screen
const NARROW = '@media (max-width: 760px)';
function page({ narrow = false } = {}) {
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => { throw new Error('PAGE SCRIPT ERROR: ' + ((e.detail && e.detail.message) || e.message)); });
  const out = [];
  const raw = connectionsHtml({ nonce: 'n', cspSource: 'x' });
  assert.ok(raw.includes(NARROW));
  const html = raw.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '').replaceAll(NARROW, narrow ? '@media screen' : NARROW);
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
  assert.deepStrictEqual([...p.d.querySelectorAll('.step')].map((s) => s.dataset.id), ['claude', 'github', 'tools', 'teams', 'jira', 'codex']);
  assert.deepStrictEqual([...p.d.querySelectorAll('.step > .head .name')].map((n) => n.textContent),
    ['Connect Acme AI Gateway', 'Sign in to GitHub', 'Connect your Acme tools', 'Sign in to Teams', 'Connect Jira and Confluence', 'Codex']);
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
  assert.ok(p.button(p.row('github').nextElementSibling, '＋ Add a GitHub account…'));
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
  assert.deepStrictEqual(p.open(), ['claude', 'github', 'tools', 'teams', 'codex']);
  assert.strictEqual(p.details().querySelector('.detailsTitle').textContent, 'Connect Acme AI Gateway', 'its details are shown');
  p.row('teams').querySelector('.name').click();
  assert.deepStrictEqual(p.open(), ['claude', 'github', 'tools', 'codex']);
  // a new state keeps what was toggled, and a row not toggled follows its own state
  const signedOut = rowsOf({ ...ANSWERS, jira: { rows: [{ id: 'jira', state: 'signedOut' }] } });
  p.state(stateOf({ rows: signedOut }));
  assert.deepStrictEqual(p.open(), ['claude', 'github', 'tools', 'jira', 'codex']);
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

test('where a sign-in is kept shows under Its sign-in, the last of the details (note 140)', () => {
  const p = page();
  p.state(stateOf({ rows: rowsOf(ANSWERS, { tokenFiles: { jira: FILE }, keptFiles: [FILE] }), pick: 'jira' }));
  const texts = (tag) => [...p.details().querySelectorAll(`.detailsText ${tag}`)].map((e) => e.textContent);
  assert.deepStrictEqual(texts('h3'), ['Now', 'What Sign In does', 'Its sign-in']);
  assert.strictEqual(texts('p').pop(), "Kept in VS Code's storage; the file has the next hour's token at most.");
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

test('Publish Company File… stands beside Check all, with and without a company file row, and posts publish', () => {
  const p = page();
  const top = p.d.getElementById('top');
  const label = 'Publish Company File…';
  assert.ok(p.button(top, label), 'there before the first state');
  p.state(stateOf());   // no company file row: the one publishing for the first time has none
  assert.strictEqual(p.row('companyFile'), null);
  assert.deepStrictEqual([...top.querySelectorAll('button')].map((b) => b.textContent), ['Check all', label]);
  const b = p.button(top, label);
  assert.ok(b.classList.contains('secondary'));
  assert.strictEqual(b.title, 'Makes one file of your setup, to give everyone at your company.');
  p.out.length = 0;
  b.click();
  assert.deepStrictEqual(p.out, [{ type: 'publish' }]);
  p.state(stateOf({ rows: [], checking: true }));
  assert.ok(p.button(top, label) && !p.button(top, label).disabled, 'no row drawn, and a check out: still there');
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

test("a key saved with the models it has: the note stays in sight when Claude's row closes", () => {
  const p = page();
  p.state(stateOf({ pick: 'claude' }));
  const claude = p.row('claude');
  const note = () => { const x = claude.querySelector('.fitNote'); return x && p.shown(x) ? x.textContent : ''; };
  const NOTE = "Your key can't use example-router, so Claude tabs use gpt-luna instead.";
  p.host({ type: 'agents', replies: [{ type: 'gatewaySaved', state: { tokenSet: true }, note: NOTE }, { type: 'saved', way: 'gateway', terminalNote: '' }], of: 'getKey' });
  assert.strictEqual(note(), NOTE, 'the note');
  p.state(stateOf());
  assert.ok(!p.shown(claude.querySelector('.body')), 'the row closed');
  assert.strictEqual(note(), NOTE, 'still in sight');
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
  // the one link, the Jira form's, is VS Code's to open (2026-12-05, after the same in a Teams tab): the host opened it
  // too, with openExternal, which asks first for a domain VS Code doesn't trust
  p.state(stateOf({ pick: 'jira', rows: rowsOf({ ...ANSWERS, jira: { rows: [{ id: 'jira', state: 'signedOut' }] } }) }));
  const links = [...p.d.querySelectorAll('a')];
  assert.strictEqual(links.length, 1);
  assert.strictEqual(links[0].textContent, 'Create one');
  const opened = vscodeOpens(p.w);
  p.out.length = 0;
  links[0].dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.deepStrictEqual([opened, p.out.filter((m) => m.type !== 'select')], [['https://id.atlassian.com/manage-profile/security/api-tokens'], []], 'VS Code opens it; the host is not asked to as well');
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

test("a removable row has Rename and Remove; the company's has neither; Add comes after the profiles", () => {
  const p = page();
  p.state(profileState());
  const labels = (id) => [...p.row(id).querySelectorAll('button')].map((b) => b.textContent);
  const list = () => [...p.d.getElementById('rows').children].map((e) => e.dataset.id || e.className);
  // each way its own: Sign In for a Claude sign-in, Log In and Device Code for ChatGPT, Change… for the rest
  assert.deepStrictEqual(labels('profile:company'), ['Change…'], "the company's: no Rename or Remove");
  assert.deepStrictEqual(labels('profile:p-1'), ['Sign In', 'Change…', 'Rename', 'Remove']);
  assert.deepStrictEqual(labels('profile:p-c'), ['Log In', 'Device Code', 'Change…', 'Rename', 'Remove']);
  const change = (id) => [...p.row(id).querySelectorAll('button')].find((b) => b.textContent === 'Change…');
  assert.ok(change('profile:p-1').classList.contains('secondary'), 'beside Sign In: secondary');
  assert.ok(!change('profile:p-k').classList.contains('secondary'), 'alone: primary');
  assert.deepStrictEqual(labels('profile:p-k'), ['Change…', 'Rename', 'Remove']);
  assert.deepStrictEqual(list(), ['profile:company', 'profile:p-1', 'profile:p-c', 'profile:p-k', 'addProfile', 'github', 'addAccount', 'tools', 'teams', 'jira']);
  // each posts { type: 'profile', action, id }, with the profile's own id; Add with none
  p.out.length = 0;
  const press = (id, label) => [...p.row(id).querySelectorAll('button')].find((b) => b.textContent === label).click();
  press('profile:p-1', 'Sign In'); press('profile:p-c', 'Log In'); press('profile:p-c', 'Device Code'); press('profile:p-k', 'Change…');
  press('profile:p-1', 'Change…'); press('profile:p-1', 'Rename'); press('profile:p-k', 'Remove');
  p.button(p.d.body, '＋ Add a profile…').click();
  assert.deepStrictEqual(p.out, [
    ...[['signIn', 'p-1'], ['signIn', 'p-c'], ['deviceCode', 'p-c'], ['change', 'p-k'], ['change', 'p-1'], ['rename', 'p-1'], ['remove', 'p-k']].map(([action, id]) => ({ type: 'profile', action, id })),
    { type: 'profile', action: 'add' },
  ]);
  // the company's sign-in profile (note 821): Sign In alone, as it can't be changed, renamed or removed
  p.state(profileState([{ id: 'profile:company-sign-in', name: 'Claude Enterprise', vendor: 'claude', way: 'signIn', company: true, walkthrough: false, removable: false, state: 'signedOut' }, ...PROFILE_ROWS]));
  assert.deepStrictEqual(labels('profile:company-sign-in'), ['Sign In']);
  p.out.length = 0;
  press('profile:company-sign-in', 'Sign In');
  assert.deepStrictEqual(p.out, [{ type: 'profile', action: 'signIn', id: 'company-sign-in' }]);
  // a profile gone: its row goes, and Add follows the last one left
  p.state(profileState(PROFILE_ROWS.slice(0, 2)));
  assert.deepStrictEqual(list(), ['profile:company', 'profile:p-1', 'addProfile', 'github', 'addAccount', 'tools', 'teams', 'jira']);
  // none yet: Add alone, in Claude's place
  p.state(profileState([]));
  assert.deepStrictEqual(list(), ['addProfile', 'github', 'addAccount', 'tools', 'teams', 'jira']);
  // today's claude and codex rows (Agents not running, or an older part): no Add
  p.state(stateOf());
  assert.deepStrictEqual(list(), ['claude', 'github', 'addAccount', 'tools', 'teams', 'jira', 'codex']);
});

test('a name with markup shows as text', () => {
  const p = page();
  const evil = '<img src=x onerror=alert(1)><b>"Acme\'s" & co</b>';
  const long = 'Acme ' + 'x'.repeat(195);
  assert.strictEqual(long.length, 200);
  p.state(profileState([{ ...PROFILE_ROWS[1], name: evil, who: evil, state: 'connected' }, { ...PROFILE_ROWS[3], id: 'profile:p-l', name: long }], { pick: 'profile:p-1' }));
  const own = p.row('profile:p-1');
  assert.deepStrictEqual([own, p.row('profile:p-l'), p.details()].map((e) => e.querySelectorAll('img, b').length), [0, 0, 0], 'no markup from a name');
  assert.strictEqual(own.querySelector('.name').textContent, evil);
  assert.strictEqual(own.querySelector('.line').textContent, `Signed in as ${evil}`);
  assert.strictEqual(p.details().querySelector('.detailsTitle').textContent, evil, 'and in its details');
  // 200 characters: whole, on its row and in its details
  assert.strictEqual(p.row('profile:p-l').querySelector('.name').textContent, long);
  p.row('profile:p-l').querySelector('.name').click();
  assert.strictEqual(p.details().querySelector('.detailsTitle').textContent, long);
  // its buttons post its id, never its name
  p.out.length = 0;
  [...own.querySelectorAll('button')].find((b) => b.textContent === 'Rename').click();
  assert.deepStrictEqual(p.out, [{ type: 'profile', action: 'rename', id: 'p-1' }]);
});

test("the walkthrough's row has Connect Claude's control, and with none marked no row has it (R64)", () => {
  const p = page();
  const withKey = () => [...p.d.querySelectorAll('.step')].filter((s) => [...s.querySelectorAll('button')].some((b) => b.textContent === 'Get a key')).map((s) => s.dataset.id);
  p.state(profileState());
  assert.deepStrictEqual(withKey(), [], 'none marked (until Get started marks one): on no row');
  p.state(profileState(walkthrough('profile:company'), { pick: 'profile:company' }));
  assert.deepStrictEqual(withKey(), ['profile:company']);
  const company = p.row('profile:company');
  assert.ok(p.button(company, 'Get a key') && !p.button(company, 'Change…'), "in place of its way's Change…");
  assert.ok(p.out.some((m) => m.type === 'agents' && m.request.type === 'gatewayReady'), 'it asks for its state once opened');
  // the host's replies reach it, on that row
  const NOTE = "Your key can't use example-router, so Claude tabs use gpt-luna instead.";
  p.host({ type: 'agents', replies: [{ type: 'gatewaySaved', state: { tokenSet: true }, note: NOTE }], of: 'getKey' });
  assert.strictEqual(company.querySelector('.fitNote').textContent, NOTE);
  // marked on another profile: the same control moves there, and the company's row has its Change… back
  p.state(profileState(walkthrough('profile:p-1')));
  assert.deepStrictEqual(withKey(), ['profile:p-1']);
  assert.deepStrictEqual([[...company.querySelectorAll('button')].map((b) => b.textContent), company.querySelector('.fitNote')], [['Change…'], null]);
  const mine = p.row('profile:p-1');
  assert.strictEqual(mine.querySelector('.fitNote').textContent, NOTE, 'as it was');
  const labels = [...mine.querySelectorAll('button')].map((b) => b.textContent);
  assert.deepStrictEqual([labels.includes('Sign In'), labels.slice(-2)], [false, ['Rename', 'Remove']], 'no Sign In beside it; Rename and Remove, as the profile is the user\'s');
  assert.deepStrictEqual(labels.slice(-3), ['Change…', 'Rename', 'Remove'], 'Change… after the control');
  assert.ok(p.button(mine, 'Change…').classList.contains('secondary'), 'beside the control: secondary');
  // an older part's claude row has it, as before
  p.state(stateOf());
  assert.deepStrictEqual(withKey(), ['claude']);
});

test("the walkthrough's row removed while Connect Claude's control fetches a key: the key's answer still ends the run", () => {
  const p = page();
  const KEY = { ...CONTROLS, claude: { companyGateway: 'Acme AI Gateway', keyCommand: true } };   // Get a key runs the company's helper
  const fetching = { ...KEY, claude: { ...KEY.claude, keyRunning: true } };                      // the host's state while it runs
  p.state(profileState(walkthrough('profile:p-1'), { pick: 'profile:p-1', controls: KEY }));
  const getKey = p.button(p.row('profile:p-1'), 'Get a key');
  p.out.length = 0;
  getKey.click();
  assert.deepStrictEqual([p.out, getKey.textContent], [[{ type: 'agents', request: { type: 'getKey' } }], 'Getting a key…']);
  // and looks it: faded, with no hand over it (Sean, 2026-12-21: "the button is still clickable")
  const look = (b) => { const s = p.d.defaultView.getComputedStyle(b); return [s.opacity || '1', s.cursor]; };   // jsdom leaves an opacity no rule sets empty: 1
  assert.deepStrictEqual(look(getKey), ['0.5', 'default']);
  // its profile removed in another window meanwhile: its row goes, and no row has the control
  const others = (rows) => rows.filter((r) => r.id !== 'profile:p-1');
  p.state(profileState(others(walkthrough('profile:p-1')), { controls: fetching }));
  assert.deepStrictEqual([p.row('profile:p-1'), p.d.getElementById('rows').contains(getKey)], [null, false]);
  // the key's answer comes: the run ends, though the control is on no row
  p.host({ type: 'agents', replies: [], of: 'getKey' });
  // marked on another profile: the control there says Get a key, not Getting a key…
  p.state(profileState(others(walkthrough('profile:company')), { controls: KEY }));
  assert.ok(p.row('profile:company').contains(getKey));
  assert.deepStrictEqual([getKey.textContent, getKey.disabled, look(getKey)], ['Get a key', false, ['1', 'pointer']]);
});

test("a Change… row's details say what Change… does, and a sign-in's what Sign In does (R65)", () => {
  const p = page();
  p.state(profileState());
  const labels = (id) => { p.row(id).querySelector('.name').click(); return [...p.details().querySelectorAll('.detailsText h3')].map((h) => h.textContent); };
  assert.deepStrictEqual(labels('profile:p-k'), ['Now', 'What Change… does']);
  assert.ok(p.details().textContent.includes("Opens this profile's form, to change it and check it."));
  assert.deepStrictEqual(labels('profile:company'), ['Now', 'What Change… does']);
  assert.deepStrictEqual(labels('profile:p-1'), ['Now', 'Why', 'What it stopped', 'What Sign In does', 'What Change… does']);
  assert.deepStrictEqual(labels('profile:p-c'), ['Now', 'What it stopped', 'What Sign In does', 'What Change… does'], "ChatGPT's Log In and Device Code");
  assert.ok(p.details().textContent.includes("Opens this profile's name and icon, to change them."));
});

// ---- GitHub's accounts (note 110, "GitHub accounts")

const CODE = { userCode: 'AB12-CD34', verificationUri: 'https://github.com/login/device' };
const ADD = '＋ Add a GitHub account…';
const there = (login, via = 'gh') => ({ login, via, state: 'connected' });
const held = (login, active = false) => ({ login, signedIn: true, active });
// the state with GitHub's row picked: gh on lee-acme, with lee added to it, and mina in VS Code; `github`: its control's
function githubState(github = {}, { accounts = [there('lee-acme'), there('lee'), there('mina', 'vscode')], ghAccounts = [held('lee-acme', true), held('lee')], answers = {}, ...over } = {}) {
  const rows = rowsOf({ ...ANSWERS, pullRequests: { rows: [{ id: 'github', state: accounts.length ? 'connected' : 'signedOut', accounts }] }, ...answers }, { ghAccounts });
  const quiet = { logins: ghAccounts.map((a) => a.login), running: false, phase: '', code: null, note: '', wait: '', adding: false, addNote: '', changing: false };
  return stateOf({ rows, pick: 'github', controls: { ...CONTROLS, github: { ...quiet, ...github } }, ...over });
}
const NONE = { accounts: [], ghAccounts: [] };
const running = (phase, over = {}) => ({ running: true, phase, wait: `${phase}…`, ...(phase === 'code' && { code: CODE }), ...over });
// GitHub's row and the place under it where an account is added: the words and buttons each shows
const inGithub = (p) => {
  const seen = (root) => (root ? [...root.querySelectorAll('p, button')].filter(p.shown).map((e) => e.textContent) : null);
  const place = () => p.d.querySelector('.addAccount');
  return { place, adds: () => seen(place()), own: () => seen(p.row('github').querySelector('.body')),
    press: (words) => { p.out.length = 0; p.button(place(), words).click(); return p.out.splice(0); } };
};

test("the account gh uses is marked default; one added to it has Make Default and Remove, and one of VS Code's its Sign In alone", () => {
  const p = page();
  const lines = () => [...p.row('github').querySelectorAll('.account')].map((l) => [...l.children].map((e) => e.textContent));
  p.state(githubState());
  assert.deepStrictEqual(lines(), [['lee-acme · gh · Connected', 'default', 'Sign In'], ['lee · gh · Connected', 'Sign In', 'Make Default', 'Remove'], ['mina · VS Code · Connected', 'Sign In']]);
  const buttons = [...p.row('github').querySelectorAll('.account button')];
  assert.strictEqual(p.row('github').querySelector('.account .inuse').title, "gh's commands use this account, and git does in a repo that names none of its own.");
  assert.deepStrictEqual([buttons[2].title, buttons[3].title], ['gh and git use lee from then on, in place of lee-acme.', 'Signs lee out of gh on this computer. Nothing is deleted on GitHub.']);
  assert.ok(buttons.every((b) => b.classList.contains('secondary')));
  p.out.length = 0;
  buttons.forEach((b) => b.click());
  const lee = { type: 'githubAccount', login: 'lee', via: 'gh' };
  assert.deepStrictEqual(p.out, [{ ...lee, login: 'lee-acme' }, lee, { ...lee, action: 'default' }, { ...lee, action: 'remove' }, { type: 'githubAccount', login: 'mina', via: 'vscode' }]);
  // the other one made the default; then gh's one account, with nothing to tell it from
  p.state(githubState({}, { ghAccounts: [held('lee', true), held('lee-acme')] }));
  assert.deepStrictEqual(lines().slice(0, 2), [['lee · gh · Connected', 'default', 'Sign In'], ['lee-acme · gh · Connected', 'Sign In', 'Make Default', 'Remove']]);
  p.state(githubState({}, { ghAccounts: [held('lee'), held('lee-acme', true)] }));
  assert.deepStrictEqual([lines()[1], p.button(p.row('github'), 'Make Default').title],
    [['lee-acme · gh · Connected', 'default', 'Sign In'], 'gh and git use lee from then on, in place of lee-acme.'], 'wherever gh lists it');
  p.state(githubState({}, { accounts: [there('lee-acme')], ghAccounts: [held('lee-acme', true)] }));
  assert.deepStrictEqual([lines(), inGithub(p).adds()], [[['lee-acme · gh · Connected', 'Sign In']], [ADD]]);
});

test("＋ Add a GitHub account… is under GitHub's row, open or closed; its sign-in runs there, in its place, and says there how it went", () => {
  const p = page(), { place, adds, own, press } = inGithub(p);
  p.state(githubState());
  const row = p.row('github'), quiet = ['Sign In', 'Sign In', 'Make Default', 'Remove', 'Sign In'];
  assert.deepStrictEqual([row.nextElementSibling === place(), adds(), own()], [true, [ADD], quiet], 'the row has no such button of its own, nor says again who is signed in');
  assert.deepStrictEqual([...row.querySelectorAll('.row')].filter(p.shown), [], 'and no empty line of buttons');
  const add = p.button(place(), ADD);
  assert.deepStrictEqual([add.classList.contains('secondary'), add.title], [true, 'Adds another account to Repos and the PRs tab. gh and git keep using the one they use now.']);
  row.querySelector('.name').click();
  assert.deepStrictEqual([p.open().includes('github'), p.shown(add)], [false, true]);
  row.querySelector('.name').click();
  add.focus();
  p.state(githubState());
  assert.strictEqual(p.d.activeElement, add, 'a state that comes meanwhile leaves the focus on it');
  assert.deepStrictEqual(press(ADD), [{ type: 'github', add: true }]);
  const adding = (phase) => p.state(githubState(running(phase, { adding: true })));
  adding('starting');
  assert.deepStrictEqual([adds(), own()], [['starting…', 'Cancel'], quiet]);
  assert.deepStrictEqual(press('Cancel'), [{ type: 'githubCancel' }]);
  adding('code');
  assert.deepStrictEqual([adds(), own()], [['First sign in to github.com as the account to add.', 'AB12-CD34', 'Enter it at https://github.com/login/device', 'Copy code & open', 'Cancel'], quiet]);
  assert.deepStrictEqual([...press('Copy code & open'), ...press('Cancel')], [{ type: 'githubCopyCode' }, { type: 'githubCancel' }]);
  adding('nocode');
  assert.deepStrictEqual([adds(), own()], [['First sign in to github.com as the account to add.', 'nocode…', 'Open GitHub', 'Cancel'], quiet]);
  assert.deepStrictEqual([...press('Open GitHub'), ...press('Cancel')], [{ type: 'githubOpenPage' }, { type: 'githubCancel' }]);
  adding('finishing');
  assert.deepStrictEqual([adds(), own()], [['finishing…'], quiet]);
  p.state(githubState({ addNote: 'Added lee. gh and git keep using lee-acme.' }));
  assert.deepStrictEqual([adds(), own()], [[ADD, 'Added lee. gh and git keep using lee-acme.'], quiet]);
  p.state(githubState());
  assert.deepStrictEqual(adds(), [ADD]);
});

test("an account's own Sign In shows its code and its words in the row; while it runs gh's buttons are off but the one that adds an account, which takes its place; while an account is changed, that one too", () => {
  const p = page(), { adds, own } = inGithub(p);
  const off = () => [...p.d.querySelectorAll('.account button, .addAccount button')].filter((b) => p.shown(b) && b.disabled).map((b) => b.textContent);
  const quiet = ['Sign In', 'Sign In', 'Make Default', 'Remove', 'Sign In'], ghs = quiet.slice(0, 4);
  p.state(githubState());
  assert.deepStrictEqual(off(), []);
  const make = p.button(p.row('github'), 'Make Default');
  p.state(githubState(running('starting')));
  assert.deepStrictEqual([own(), adds(), off()], [['starting…', 'Cancel', ...quiet], [ADD], ghs], "VS Code's has no part in it");
  p.state(githubState(running('code')));
  assert.deepStrictEqual([own(), adds()], [['AB12-CD34', 'Enter it at https://github.com/login/device', 'Copy code & open', 'Cancel', ...quiet], [ADD]]);
  p.state(githubState({ note: 'GitHub signed in lee, not lee-acme.' }));
  assert.deepStrictEqual([own(), adds(), off()], [['GitHub signed in lee, not lee-acme.', ...quiet], [ADD], []]);
  p.state(githubState({ changing: true }));
  assert.deepStrictEqual(off(), [...ghs, ADD]);
  p.state(githubState());
  assert.deepStrictEqual([off(), p.button(p.row('github'), 'Make Default') === make], [[], true], 'the same buttons all along');
});

test("with no GitHub account the row has Sign In to GitHub and nothing is under it, unless one is being added all the same; so with a row that isn't running", () => {
  const p = page(), { adds, own } = inGithub(p);
  p.state(githubState({}, NONE));
  assert.deepStrictEqual([own(), adds()], [['Sign In to GitHub'], null]);
  p.out.length = 0;
  p.button(p.row('github'), 'Sign In to GitHub').click();
  assert.deepStrictEqual(p.out, [{ type: 'github' }]);
  p.state(githubState(running('code'), NONE));
  assert.deepStrictEqual([own(), adds()], [['AB12-CD34', 'Enter it at https://github.com/login/device', 'Copy code & open', 'Cancel'], null]);
  // begun by Repos' Add Account…
  p.state(githubState(running('starting', { adding: true }), NONE));
  assert.deepStrictEqual([own(), adds()], [[], ['starting…', 'Cancel']]);
  p.state(githubState({ addNote: 'The code expired.' }, NONE));
  assert.deepStrictEqual([own(), adds()], [['Sign In to GitHub'], [ADD, 'The code expired.']]);
  p.state(githubState({}, NONE));
  assert.strictEqual(adds(), null);
  const stopped = { ...NONE, answers: { pullRequests: { error: 'notRunning' } } };
  p.state(githubState({ addNote: 'The code expired.' }, stopped));
  assert.deepStrictEqual([own(), adds()], [[], null]);
  p.state(githubState(running('starting', { adding: true }), stopped));
  assert.deepStrictEqual([own(), adds()], [[], ['starting…', 'Cancel']], 'it can be stopped');
  // a state that says nothing of the controls
  const bare = page();
  for (const controls of [undefined, {}]) {
    bare.state({ ...githubState(), controls });
    assert.deepStrictEqual(inGithub(bare).adds(), [ADD]);
  }
});

test("the page scrolls to the row it is opened at, and to a sign-in that adds an account each time it changes", () => {
  const p = page(), went = [];
  p.w.Element.prototype.scrollIntoView = function scrollIntoView(how) { went.push([this.dataset.id || this.className, how.block]); };
  const after = (s) => { p.state(s); return went.splice(0); };
  const to = (name) => [name, 'nearest'];
  assert.deepStrictEqual(after(githubState()), [], 'no new open');
  assert.deepStrictEqual(after(githubState({}, { pickSeq: 1 })), [to('github')]);
  assert.deepStrictEqual(after(githubState({}, { pickSeq: 1 })), []);
  const adding = (phase, pickSeq) => githubState(running(phase, { adding: true }), { pickSeq });
  assert.deepStrictEqual(after(adding('starting', 2)), [to('github'), to('addAccount')], 'the code last: it is what to use');
  assert.deepStrictEqual([after(adding('starting', 2)), after(adding('code', 2)), after(adding('code', 2))], [[], [to('addAccount')], []]);
  for (const phase of ['code', 'finishing']) assert.deepStrictEqual(after(githubState(running(phase), { pickSeq: 2 })), [], "a sign-in in the row, which was clicked there");
  assert.deepStrictEqual(after(githubState({}, { pick: 'nope', pickSeq: 3 })), [], 'a row not drawn');
});

test("a row's name keeps about 6em beside its line, and wraps anywhere", () => {
  const raw = connectionsHtml({ nonce: 'n', cspSource: 'x' });
  // a long line and its time can't squeeze the name to a letter a line; a 200-character name wraps, whole
  assert.match(raw, /\.step \.name \{ min-width: 6em; overflow-wrap: anywhere; \}/);
  assert.match(raw, /\.details \.detailsTitle \{ overflow-wrap: anywhere; \}/);
});

// ---- groups of profiles (note 232)

const account = (id, name, over = {}) => ({ id: `profile:${id}`, name, vendor: 'claude', way: 'signIn', company: false, walkthrough: false, removable: true, state: 'connected', who: name, asOf: NOW, ...over });
const OFF = { on: false, resets: '' }, ON = { on: true, resets: 'Monday 9:00 PM' };
const ACCOUNTS = [account('a', 'first@example.com', { due: ON }), account('b', 'second@example.com', { due: OFF }), account('c', 'third@example.com')];
const PERSONAL = { key: 'personal', name: 'personal', ids: ['profile:a', 'profile:b'] };
// the state the host sends: the accounts' rows as pageRows makes them from the answer, and the groups it draws
function groupState(groups = [PERSONAL], profiles = ACCOUNTS, over = {}) {
  const answer = { rows: profiles, groups };
  const rows = rowsOf({ ...ANSWERS, agents: answer });
  return stateOf({ rows, groups: pageGroups(rows, cleanAnswer(answer, NOW)), addAt: addAt(rows, { company: ACME, shown: ALL }), ...over });
}
// what the page shows of the boxes, by selector, and what it posted of one type, without the type
const inBox = (p) => ({
  texts: (sel) => [...p.d.querySelectorAll(sel)].filter(p.shown).map((e) => e.textContent),
  sw: (id) => p.row(`profile:${id}`).querySelector('button.sw[role="switch"]'),
  on: () => [...p.d.querySelectorAll('.step')].filter((r) => [...r.querySelectorAll('.sw')].some((b) => p.shown(b))).map((r) => [r.dataset.id.replace('profile:', ''), r.querySelector('.sw').getAttribute('aria-checked') === 'true', r.querySelector('.due .when').textContent]),
  button: (words) => p.button(p.d.querySelector('.group'), words),
  sent: (type) => p.out.filter((m) => m.type === type).map(({ type: _, ...rest }) => rest),
  list: () => [...p.d.getElementById('rows').children].map((e) => (e.classList.contains('group') ? [e.dataset.key, ...[...e.querySelectorAll('.step')].map((s) => s.dataset.id)] : e.dataset.id || e.className)),
});

test("a group is a box around its accounts' rows, with its name, its buttons and each account's Due date", () => {
  const p = page();
  p.state(groupState());
  const { texts, sw, on, button, sent, list } = inBox(p);
  assert.deepStrictEqual([texts('.groupHead h3'), texts('.group .step .name'), texts('.groupHead button')], [['personal'], ['first@example.com', 'second@example.com'], ['Rename', 'Remove Group']]);
  // on the closed rows of the box, and no other row; with no reset known, nothing is said of it
  const opened = () => p.open().filter((id) => id.startsWith('profile:'));
  assert.deepStrictEqual([on(), opened()], [[['a', true, 'week resets Monday 9:00 PM'], ['b', false, '']], []]);
  assert.deepStrictEqual([sw('a').classList.contains('on'), sw('b').classList.contains('on'), sw('a').type, sw('a').getAttribute('aria-label'), sw('b').getAttribute('aria-label')], [true, false, 'button', 'Due date, first@example.com', 'Due date, second@example.com']);
  // what it does, on hover; its knob, as every switch has; and its place, between the row's name and what the row opens
  const does = '. Neighbours in the group with Due date on: the one whose week resets first is used first.';
  assert.deepStrictEqual([sw('a').title, sw('b').title], ['On: click to turn off' + does, 'Off: click to turn on' + does]);
  assert.deepStrictEqual([...sw('a').children].map((e) => e.className), ['knob']);
  assert.deepStrictEqual([...p.row('profile:a').children].map((e) => e.className), ['head', 'due', 'body', 'details']);
  sw('a').click(); sw('b').click(); button('Remove Group').click(); button('Rename').click();
  assert.deepStrictEqual(sent('groupAction'), [{ action: 'due', group: 'personal', id: 'a', on: false }, { action: 'due', group: 'personal', id: 'b', on: true }, { action: 'remove', group: 'personal' }, { action: 'rename', group: 'personal' }]);
  assert.deepStrictEqual([opened(), sent('select')], [[], []], 'a switch opens no row');
  // its words switch it too
  p.out.length = 0; p.row('profile:b').querySelector('.due label').click();
  assert.deepStrictEqual(sent('groupAction'), [{ action: 'due', group: 'personal', id: 'b', on: true }]);
  assert.deepStrictEqual(texts('.group .groupUse'), ['The first that has room is used; of neighbours with Due date on, the one whose week resets first.']);
  assert.deepStrictEqual(list(), [['personal', 'profile:a', 'profile:b'], 'profile:c', 'addProfile', 'github', 'addAccount', 'tools', 'teams', 'jira']);
  // each account's row keeps its own controls, and opens
  p.row('profile:a').querySelector('.name').click();
  assert.ok(p.button(p.row('profile:a'), 'Sign In'));
});

test('a switch is what the last state says, whatever was clicked, and keeps the focus', () => {
  const p = page(), { sw, on } = inBox(p), ab = (a, b) => groupState([PERSONAL], [account('a', 'first@example.com', { due: a }), account('b', 'second@example.com', { due: b })]);
  p.state(ab(ON, OFF));
  const [first, second] = [sw('a'), sw('b')]; first.focus(); first.click();
  p.state(ab(ON, OFF));
  assert.deepStrictEqual(on().map((x) => x[1]), [true, false]);
  p.state(ab(OFF, ON));
  assert.deepStrictEqual([on(), first.classList.contains('on'), second.classList.contains('on')], [[['a', false, ''], ['b', true, 'week resets Monday 9:00 PM']], false, true]);
  assert.deepStrictEqual([sw('a') === first, p.d.activeElement === first], [true, true]);
  p.out.length = 0; first.click(); assert.strictEqual(p.out.pop().on, true, 'the other way from what is drawn');
  // out of its group it has none, and in it again the one it had
  p.state(groupState([], ACCOUNTS)); assert.deepStrictEqual(on(), []);
  p.state(ab(OFF, ON)); assert.deepStrictEqual(on().length, 2);
});

test('a state with no groups draws what it drew before', () => {
  const html = (s) => { const p = page(); p.state(s); return p.d.getElementById('rows').innerHTML; };
  const before = html(profileState());
  assert.strictEqual(html({ ...profileState(), groups: [] }), before);
  assert.ok(!/class="group/.test(before));
  // one that had a group, and no longer, is as one that never had
  const p = page();
  p.state(groupState([PERSONAL], [account('a', 'first@example.com', { use: { text: 'in use by 1 tab', tone: 'green' } }), ACCOUNTS[1]]));
  p.state(groupState([], ACCOUNTS.slice(0, 2)));
  assert.strictEqual(p.d.getElementById('rows').innerHTML, html(groupState([], ACCOUNTS.slice(0, 2))));
});

test("a group comes, is renamed, gains an account and goes: its rows stay open or closed, and what is typed elsewhere stays", () => {
  const p = page();
  const { list, texts } = inBox(p);
  p.state(groupState([]));
  p.row('profile:a').querySelector('.name').click();
  p.row('jira').querySelector('.name').click();
  const box = p.row('jira').querySelector('input');
  box.value = 'half typed'; box.focus();
  const same = () => { assert.strictEqual(p.d.activeElement, box, 'the focus stays'); assert.strictEqual(box.value, 'half typed'); assert.deepStrictEqual(p.open().filter((id) => id.startsWith('profile:')), ['profile:a']); };
  const rows = ['profile:a', 'profile:b', 'profile:c'].map((id) => p.row(id));
  p.state(groupState()); same();
  assert.deepStrictEqual(list(), [['personal', 'profile:a', 'profile:b'], 'profile:c', 'addProfile', 'github', 'addAccount', 'tools', 'teams', 'jira']);
  const first = p.d.querySelector('.group');
  p.state(groupState([{ ...PERSONAL, name: 'Personal' }])); same();
  assert.deepStrictEqual([texts('.groupHead h3'), p.d.querySelector('.group') === first], [['Personal'], true], 'the box is kept');
  p.state(groupState([{ ...PERSONAL, ids: ['profile:a', 'profile:b', 'profile:c'] }])); same();
  assert.deepStrictEqual(list()[0], ['personal', 'profile:a', 'profile:b', 'profile:c']);
  // the group's order changes: the rows move within it
  p.state(groupState([{ ...PERSONAL, ids: ['profile:c', 'profile:a', 'profile:b'] }])); same();
  assert.deepStrictEqual(list()[0], ['personal', 'profile:c', 'profile:a', 'profile:b']);
  // one account leaves it
  p.state(groupState([{ ...PERSONAL, ids: ['profile:a', 'profile:b'] }])); same();
  assert.deepStrictEqual(list().slice(0, 3), [['personal', 'profile:a', 'profile:b'], 'profile:c', 'addProfile']);
  p.state(groupState([])); same();
  assert.deepStrictEqual(list(), ['profile:a', 'profile:b', 'profile:c', 'addProfile', 'github', 'addAccount', 'tools', 'teams', 'jira']);
  assert.ok(rows.every((r, i) => r === p.row(`profile:${'abc'[i]}`)), 'the rows are the same elements');
  // a group of another key takes its place
  p.state(groupState()); p.state(groupState([{ ...PERSONAL, key: 'work', name: 'work' }])); same();
  assert.deepStrictEqual([list()[0], p.d.querySelectorAll('.group').length], [['work', 'profile:a', 'profile:b'], 1]);
});

// a field in account `id`'s row, typed in and focused
function fieldIn(p, id) {
  const field = p.d.createElement('input');
  p.row(id).append(field);
  field.focus();
  return field;
}
const ids = (letters) => [...letters].map((x) => `profile:${x}`);

test('rows that stay in a box are not moved when an earlier one leaves it, nor the focused one by a new order', () => {
  for (const next of ['bc', 'bca']) {
    const p = page();
    p.state(groupState([{ ...PERSONAL, ids: ids('abc') }]));
    const field = fieldIn(p, 'profile:b');
    p.state(groupState([{ ...PERSONAL, ids: ids(next) }]));
    assert.strictEqual(p.d.activeElement, field, next);
    assert.deepStrictEqual(inBox(p).list()[next === 'bc' ? 1 : 0], ['personal', ...ids(next)]);
    // and the other way about
    p.state(groupState([{ ...PERSONAL, ids: ids('abc') }]));
    assert.strictEqual(p.d.activeElement, field, `back from ${next}`);
    assert.deepStrictEqual(inBox(p).list()[0], ['personal', ...ids('abc')]);
  }
});

test('with nothing focused too, the rows that stay in a box are left where they are', () => {
  const p = page();
  p.state(groupState([{ ...PERSONAL, ids: ids('abc') }]));
  const seen = new p.w.MutationObserver(() => {});
  seen.observe(p.d.querySelector('.groupRows'), { childList: true });
  p.state(groupState([{ ...PERSONAL, ids: ids('bc') }]));
  assert.deepStrictEqual(seen.takeRecords().flatMap((m) => [...m.removedNodes].map((n) => n.dataset.id)), ids('a'));
});

test('a group renamed to another key keeps its box, and the focus in it', () => {
  const p = page();
  const renamed = { ...PERSONAL, key: 'home', name: 'Home' }, other = { key: 'work', name: 'work', ids: ids('cd') };
  const profiles = [...ACCOUNTS, account('d', 'fourth@example.com')];
  p.state(groupState([PERSONAL, other], profiles));
  const [box] = p.d.querySelectorAll('.group');
  const first = inBox(p).sw('a');
  first.focus();
  p.state(groupState([renamed, other], profiles));
  assert.deepStrictEqual([p.d.querySelector('.group') === box, p.d.activeElement === first, box.dataset.key], [true, true, 'home']);
  const field = fieldIn(p, 'profile:b');
  p.state(groupState([PERSONAL, other], profiles));
  assert.deepStrictEqual([p.d.querySelector('.group') === box, p.d.activeElement === field], [true, true]);
  p.button(box, 'Rename').click();
  assert.deepStrictEqual(inBox(p).sent('groupAction').map((m) => m.group), ['personal'], 'and the old one, once it is back');
  p.state(groupState([renamed, other], profiles));
  p.out.length = 0;
  p.button(box, 'Rename').click(); p.button(box, 'Remove Group').click(); first.click();
  assert.deepStrictEqual(inBox(p).sent('groupAction').map((m) => m.group), ['home', 'home', 'home'], 'its buttons post the new key');
  // other accounts under another key: a box of their own
  const had = [...p.d.querySelectorAll('.group')];
  p.state(groupState([{ ...renamed, key: 'else', ids: ids('ac') }], profiles));
  assert.ok(!had.includes(p.d.querySelector('.group')));
});

test("a row named by an address is marked, so that its line wraps before the address breaks", () => {
  const p = page();
  p.state(groupState([PERSONAL], [...ACCOUNTS.slice(0, 2), account('k', 'Work key', { way: 'apiKey' }), account('m', 'me @ home'), account('c', 'third@example.com')]));
  const marked = [...p.d.querySelectorAll('.step.address')].map((r) => r.dataset.id);
  assert.deepStrictEqual(marked, ids('abc'), 'in a box and outside one, and no other row');
  const raw = connectionsHtml({ nonce: 'n', cspSource: 'x' });
  assert.match(raw, /\.step\.address \.head \{ flex-wrap: wrap; justify-content: flex-end; \}/);
  assert.match(raw, /\.step\.address \.name \{ flex: 1 0 auto; max-width: calc\(100% - 1\.2em - 8px\); \}/);
});

test('two groups, each its own box; a row gone from a group leaves the box', () => {
  const p = page();
  const more = [...ACCOUNTS, account('d', 'fourth@example.com')];
  const two = [{ ...PERSONAL, ids: ['profile:c', 'profile:a'] }, { key: 'work', name: 'work', ids: ['profile:b', 'profile:d'] }];
  p.state(groupState(two, more));
  const { list, sw, sent, texts } = inBox(p);
  assert.deepStrictEqual(list().slice(0, 3), [['personal', 'profile:c', 'profile:a'], ['work', 'profile:b', 'profile:d'], 'addProfile']);
  assert.deepStrictEqual(texts('.groupHead h3'), ['personal', 'work']);
  [...p.d.querySelectorAll('.group')][1].querySelector('button').click();
  sw('b').click(); sw('a').click();
  assert.deepStrictEqual(sent('groupAction'), [{ action: 'rename', group: 'work' }, { action: 'due', group: 'work', id: 'b', on: true }, { action: 'due', group: 'personal', id: 'a', on: false }]);
  p.state(groupState([two[0]], more.filter((r) => r.id !== 'profile:d')));
  assert.deepStrictEqual(list().slice(0, 3), [['personal', 'profile:c', 'profile:a'], 'profile:b', 'addProfile']);
});

test('with no row but the accounts, ＋ Add a profile… is under them', () => {
  const p = page(), s = groupState();
  const rows = s.rows.filter((r) => r.id.startsWith('profile:'));
  p.state({ ...s, rows, addAt: addAt(rows, { company: ACME, shown: ALL }) });
  assert.deepStrictEqual(inBox(p).list(), [['personal', 'profile:a', 'profile:b'], 'profile:c', 'addProfile']);
});

test("a group's name with markup is text", () => {
  const p = page();
  const evil = '<img src=x onerror=alert(1)><b>"Acme\'s" & co</b>';
  p.state(groupState([{ ...PERSONAL, key: evil, name: evil }]));
  assert.deepStrictEqual([p.d.querySelector('.groupHead h3').textContent, p.d.querySelectorAll('.group img, .group b').length], [evil, 0]);
});

test('a signed-out row in a box is open, with its Sign In', () => {
  const p = page();
  p.state(groupState([PERSONAL], [account('a', 'first@example.com', { state: 'signedOut' }), ACCOUNTS[1]]));
  assert.ok(p.open().includes('profile:a') && !p.open().includes('profile:b'));
  p.button(p.row('profile:a'), 'Sign In').click();
  assert.deepStrictEqual(inBox(p).sent('profile'), [{ action: 'signIn', id: 'a' }]);
});

test('what an account says of its use: in place of the line of a connected row, before that of any other', () => {
  const head = (p, id) => [...p.row(id).querySelector('.head').children].filter(p.shown).slice(2).map((e) => [e.className, e.textContent, e.title]);
  const uses = [['out until 4:00 PM', 'yellow', ''], ['Fable out until Friday 8:00 AM', 'yellow', ''], ['refused', 'yellow', ''], ['in use by 5 tabs', 'green', 'Tabs open in this window.'], ['in use by 1 tab', 'green', 'Tabs open in this window.']];
  const p = page();
  const of = (use, over) => p.state(groupState([PERSONAL], [account('a', 'first@example.com', { use, ...over }), ACCOUNTS[1]]));
  const time = rowsOf({ ...ANSWERS, agents: { rows: ACCOUNTS } }).find((r) => r.id === 'profile:a').asOfText;
  const plain = [['line', 'Signed in as first@example.com', ''], ['asOf', time, '']];
  for (const [words, tone, title] of uses) {
    of({ text: words, tone });
    assert.deepStrictEqual(head(p, 'profile:a'), [[`use ${tone}`, words, title]], words);
    of({ text: words, tone }, { state: 'unchecked' });
    assert.deepStrictEqual(head(p, 'profile:a'), [[`use ${tone}`, words, title], ['line', 'Not checked yet', ''], ['asOf', time, '']], words);
  }
  of(undefined);
  assert.deepStrictEqual(head(p, 'profile:a'), plain, 'as it was');
});

// ---- the details in a narrow window: in each open row, last in it, and no column (note 110, 2026-12-31). Until then the
// column went under all the rows there, out of sight. A wide window has the column alone

// what is in sight of the details: each row's own, by its label and text, then the column's heading
const seenDetails = (p) => {
  const inSight = (e) => { for (let x = e; x; x = x.parentElement) if (x.hidden || p.w.getComputedStyle(x).display === 'none') return false; return true; };
  const pairs = (e) => [...e.querySelectorAll('h3')].map((h) => [h.textContent, h.nextElementSibling.textContent]);
  return [...[...p.d.querySelectorAll('.step .details')].filter(inSight).map((e) => [e.closest('.step').dataset.id, pairs(e)]),
    ...[...p.d.querySelectorAll('#details .detailsTitle')].filter(inSight).map((e) => e.textContent)];
};
const ownIds = (p) => seenDetails(p).map(([id]) => id);
const press = (p, id) => p.row(id).querySelector('.name').click();

test('in a narrow window each open row has its own details in it, and there is no column', () => {
  const p = page({ narrow: true });
  p.state(stateOf());
  const by = (id) => rowsOf(ANSWERS).find((r) => r.id === id).details;
  assert.deepStrictEqual(ownIds(p), p.open(), 'the rows open by themselves');
  assert.ok(p.open().includes('teams') && !p.open().includes('jira'));
  // its Why is its reason, which stands in the row right above: once is enough there
  const teams = [['Now', by('teams').now], ['What it stopped', by('teams').stopped], ['What Sign In does', by('teams').does]];
  assert.deepStrictEqual(seenDetails(p).find(([id]) => id === 'teams')[1], teams);
  assert.ok(by('teams').why && p.row('teams').querySelector('.body').textContent.includes(by('teams').why));
  press(p, 'jira');
  assert.deepStrictEqual(ownIds(p), p.open(), 'one more open, one more with its own');
  assert.deepStrictEqual(seenDetails(p).find(([id]) => id === 'jira')[1], [['Now', by('jira').now], ['What Sign In does', by('jira').does]]);
  press(p, 'teams');
  assert.ok(!ownIds(p).includes('teams'), 'closed: its details go with it');
  assert.deepStrictEqual(ownIds(p), p.open());
  // a row picked from outside opens with its own
  p.state(stateOf({ pick: 'claude', pickSeq: 1 }));
  assert.ok(ownIds(p).includes('claude'));
  // wide: the column alone, with the Why, whichever rows are open
  const q = page();
  q.state(stateOf({ pick: 'teams' }));
  assert.deepStrictEqual(seenDetails(q), ['Sign in to Teams']);
  assert.ok(q.details().textContent.includes('Why' + by('teams').why));
  press(q, 'jira');
  assert.deepStrictEqual(seenDetails(q), ['Connect Jira and Confluence']);
});

test("a row's own details say what has changed, stay as they are when nothing has, and are no empty box", () => {
  const p = page({ narrow: true });
  const rows = (details) => rowsOf(ANSWERS).map((r) => (r.id === 'teams' ? { ...r, details } : r));
  const show = (details) => { p.state(stateOf({ rows: rows(details) })); return seenDetails(p).find(([id]) => id === 'teams'); };
  assert.deepStrictEqual(show({ now: 'One' }), ['teams', [['Now', 'One']]]);
  const first = p.row('teams').querySelector('.details p');
  show({ now: 'One' });
  assert.strictEqual(p.row('teams').querySelector('.details p'), first, 'what is chosen in them stays chosen');
  assert.deepStrictEqual(show({ now: 'Two', change: 'Three' }), ['teams', [['Now', 'Two'], ['What Change… does', 'Three']]]);
  // a Why that isn't the reason shown above it is said
  assert.deepStrictEqual(show({ why: 'Another reason.' }), ['teams', [['Why', 'Another reason.']]]);
  // and a Now that says that reason stays: only the Why is left out for it
  assert.deepStrictEqual(show({ now: 'Teams asks for a sign-in.', why: 'Teams asks for a sign-in.' }), ['teams', [['Now', 'Teams asks for a sign-in.']]]);
  for (const none of [{}, undefined, 'text', { now: '' }, { why: 'Teams asks for a sign-in.' }]) assert.strictEqual(show(none), undefined, JSON.stringify(none));
  assert.deepStrictEqual(show({ now: 'Back' }), ['teams', [['Now', 'Back']]]);
  // a part's words are text there too
  show({ now: '<img src=x>' });
  assert.deepStrictEqual([p.d.querySelectorAll('img').length, p.row('teams').querySelector('.details').textContent], [0, 'Now<img src=x>']);
});

test("a new state leaves each open row its own details, whichever was clicked last, and one whose part isn't running has them too", () => {
  const p = page({ narrow: true }), rows = rowsOf({ ...ANSWERS, teams: { error: 'notRunning' } });
  p.state(stateOf({ rows }));
  press(p, 'jira');
  p.state(stateOf({ rows }));
  const now = Object.fromEntries(seenDetails(p).map(([id, [[label, words]]]) => [id, [label, words]]));
  assert.deepStrictEqual(now, Object.fromEntries(rows.filter((r) => p.open().includes(r.id)).map((r) => [r.id, ['Now', r.details.now]])));
  assert.deepStrictEqual([now.teams, now.jira], [['Now', "Teams isn't running."], ['Now', 'Signed in as lee@acme.example']]);
});

test("the column's heading is the name of the row it is of, also where two rows' details are the same", () => {
  const p = page();
  p.state(stateOf({ rows: rowsOf(ANSWERS).map((r) => ({ ...r, details: { now: 'The same.' } })) }));
  for (const [id, name] of [['teams', 'Sign in to Teams'], ['codex', 'Codex'], ['teams', 'Sign in to Teams']]) {
    press(p, id);
    assert.deepStrictEqual(seenDetails(p), [name]);
  }
});

test("a row's own details are last in it, under what it keeps in sight, wherever Connect Claude's control goes", () => {
  const p = page({ narrow: true });
  const last = () => [...p.d.querySelectorAll('.step')].filter((r) => r.lastElementChild.className !== 'details' || r.querySelectorAll('.details').length !== 1).map((r) => r.dataset.id);
  p.state(stateOf());
  assert.deepStrictEqual(last(), []);
  // the control, and its note with it, goes from a profile's row to another's, and back
  for (const id of ['profile:company', 'profile:p-1', 'profile:company']) {
    p.state(profileState(walkthrough(id)));
    assert.ok(p.row(id).querySelector('.fitNote'), id);
    assert.deepStrictEqual(last(), [], id);
  }
  p.state(groupState());
  assert.ok(p.row('profile:a').querySelector('.due'));
  assert.deepStrictEqual(last(), [], 'a row in a box, with its Due date');
  // at their full height, going along with the page, a long word in them broken where the row ends
  const { position, maxHeight, overflowWrap } = p.w.getComputedStyle(p.row('github').querySelector('.details'));
  assert.deepStrictEqual([position, maxHeight, overflowWrap], ['static', 'none', 'anywhere']);
});

test('each row is a group of its name, which a screen reader says as the keyboard comes into it', () => {
  const p = page({ narrow: true });
  const named = () => [...p.d.querySelectorAll('.step')].map((r) => [r.getAttribute('role'), r.getAttribute('aria-label')]);
  const names = () => [...p.d.querySelectorAll('.step > .head .name')].map((n) => ['group', n.textContent]);
  p.state(stateOf());
  assert.deepStrictEqual(named(), names());
  p.state(stateOf({ rows: rowsOf(ANSWERS).map((r) => ({ ...r, name: r.id === 'jira' ? '' : r.name + ' now' })) }));
  assert.deepStrictEqual(named(), names(), 'by the name it has now');
  assert.strictEqual(p.row('jira').getAttribute('aria-label'), 'jira');
});

test('a row the page is opened at comes in by its top when it is higher than the window', () => {
  for (const [more, block] of [[1, 'start'], [0, 'nearest'], [-1, 'nearest']]) {
    const p = page({ narrow: true }), went = [];
    Object.defineProperty(p.w.HTMLElement.prototype, 'offsetHeight', { get() { return this.classList.contains('step') ? p.w.innerHeight + more : 0; } });
    p.w.Element.prototype.scrollIntoView = function scrollIntoView(how) { went.push([this.dataset.id, how.block]); };
    p.state(stateOf({ pick: 'teams', pickSeq: 1 }));
    assert.deepStrictEqual(went, [['teams', block]], `${more} px higher than the window`);
  }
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
