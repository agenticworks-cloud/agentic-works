'use strict';
// The host half of the sign-in controls (src/signInActions.js), on its own: a fake Agentic Works and fake commands.
// Get started's own tests (test/getStarted.test.js) cover what it does through the page.
const assert = require('node:assert');
const { SignInActions } = require('../src/signInActions');

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
// A run that stops before it says how it went fails: on a wait that never ends, with nothing left to keep it running,
// node stops, and with 0 unless this says otherwise. The end sets it again
process.exitCode = 1;
const tick = () => new Promise((r) => setImmediate(r));

// one fake Agentic Works with its running parts; `answers`: command id -> the answer (or a function of the arguments)
function fakes({ company = null, answers = {}, contexts = {} } = {}) {
  const calls = [];
  const parts = new Map(['agents', 'jira', 'teams'].map((id) => [id, { part: { id, title: id } }]));
  const ctxKeys = { ...contexts };
  const agenticWorks = {
    parts,
    company: company ? { ok: true, company } : null,
    entry: (id) => parts.get(id),
    state: () => 'on',
    contexts: { get: (k) => ctxKeys[k], onChange: () => ({ dispose() {} }) },
    hasTools: () => false,
    base: { globalState: { get: () => undefined } },
    ghLogins: async () => [],
  };
  const vscode = {
    commands: {
      executeCommand: async (id, ...a) => {
        calls.push([id, ...a]);
        const r = answers[id];
        return typeof r === 'function' ? r(...a) : r;
      },
    },
    workspace: { getConfiguration: () => ({ get: (k, d) => d, inspect: () => ({}) }) },
    env: { clipboard: { writeText: async () => {} } },
  };
  return { agenticWorks, vscode, calls, ctxKeys };
}
function actions(f, over = {}) {
  const posts = [];
  const changes = [];
  const a = new SignInActions({ agenticWorks: f.agenticWorks, vscode: f.vscode, post: (m) => posts.push(m),
    onChange: () => changes.push(1), log: () => {}, ...over });
  return { a, posts, changes };
}

test("each page's actions post to that page only", async () => {
  const f = fakes({ answers: { 'jay.signInWith': 'That API token was not accepted.' } });
  const a = actions(f);
  const b = actions(f);
  const taken = await a.a.handle({ type: 'jiraForm', site: 'https://acme.atlassian.net', email: 'lee@acme.example', token: 't' });
  assert.strictEqual(taken, true);
  assert.deepStrictEqual(a.posts, [{ type: 'jira', error: 'That API token was not accepted.' }]);
  assert.deepStrictEqual(b.posts, []);
});

test('a walkthrough message is not taken', async () => {
  const { a, posts } = actions(fakes());
  assert.strictEqual(await a.handle({ type: 'emailSave', email: 'lee@acme.example' }), false);
  assert.deepStrictEqual(posts, []);
});

test('dispose stops a running Teams code helper', async () => {
  const company = { title: 'Acme Works', teams: { codeCommand: ['acme-code-page'] } };
  const f = fakes({
    company,
    contexts: { 'chirp.signInCodeWaiting': true },
    answers: { 'chirp.signInCode': { userCode: 'K7Q4M2XP', verificationUri: 'https://microsoft.com/devicelogin' } },
  });
  const stops = [];
  const started = [];
  const startCodeCommand = (argv) => { started.push(argv); return { stop: () => stops.push(1), done: new Promise(() => {}) }; };
  const { a } = actions(f, { deps: { startCodeCommand } });
  a.contextChanged('chirp.signInCodeWaiting');
  await tick(); await tick();
  assert.strictEqual(await a.handle({ type: 'teamsCopyCode' }), true);
  assert.deepStrictEqual(started, [['acme-code-page', 'https://microsoft.com/devicelogin']]);
  assert.strictEqual(stops.length, 0);
  a.dispose();
  assert.strictEqual(stops.length, 1);
});

test("with again (the Connections page), a tools row keeping Teams' and Jira's token files isn't in their controls: their own Sign In shows, and runs the part's refresh, then the tool's sign-in", async () => {
  const TOKEN_FILE = '/home/lee/.acme-365-token.json';
  const f = fakes();
  f.agenticWorks.hasTools = () => true;
  f.agenticWorks.toolsNow = () => ({ rowForTokenFile: (file) => (file === TOKEN_FILE ? 'acme365' : null) });
  const signIns = [];
  f.agenticWorks.toolSignIn = async (section, fallback, opts) => { signIns.push([section, fallback, opts.force]); };
  f.vscode.workspace.getConfiguration = () => ({ get: (k, d) => (k === 'signIn.tokenFile' ? TOKEN_FILE : d), inspect: () => ({}) });
  const waits = [];
  const timers = { set: (fn, ms) => { waits.push({ fn, ms }); return waits.length; }, clear: () => {} };
  const { a } = actions(f, { again: true, timers });
  const page = a.state();
  const getStarted = actions(f).a.state();
  assert.deepStrictEqual([page.teams.rowId, page.jira.rowId], ['', ''], 'the Connections page: no tools row in either');
  assert.strictEqual(page.jira.form, false, 'nor a Jira form, with a token file: its Sign In shows');
  assert.deepStrictEqual([getStarted.teams.rowId, getStarted.jira.rowId], ['acme365', 'acme365'], "Get started: the tool's row");
  // the Sign In they show: the part's refresh, asked to clear a Sign Out made in its view first (R36)
  await a.handle({ type: 'teamsSignIn' });
  await a.handle({ type: 'jiraSignIn' });
  assert.deepStrictEqual([f.calls, waits.map((w) => w.ms), signIns], [[['chirp.refresh', { signIn: true }], ['jay.refresh', { signIn: true }]], [5000, 5000], []]);
  for (const w of waits) w.fn();
  await tick();
  assert.deepStrictEqual(signIns, [['teams', 'chirp.signIn', true], ['jira', 'jay.signIn', true]], "still signed out: the tool's sign-in");
  // Get started's Sign In: the tool's sign-in at once, and no refresh, with or without the argument
  f.calls.length = 0; signIns.length = 0;
  const gs = actions(f, { timers }).a;
  await gs.handle({ type: 'teamsSignIn' });
  await gs.handle({ type: 'jiraSignIn' });
  assert.deepStrictEqual([f.calls.filter((c) => c[0].endsWith('.refresh')), signIns], [[], [['teams', 'chirp.signIn', undefined], ['jira', 'jay.signIn', undefined]]]);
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
  console.log(failed ? `${failed} of ${tests.length} failed` : `signInActions.test.js passed (${tests.length})`);
  process.exitCode = failed ? 1 : 0;
})();
