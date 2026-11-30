'use strict';
// Agentic Works' Connections rows (src/connectionRows.js): what a part's answer may carry onto the page, and the page's rows
// made from the parts' answers, the Tools rows and the company file.
const assert = require('node:assert');
const { STATES, LINES, cleanAnswer, pageRows, asOfText } = require('../src/connectionRows');

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

const NOW = new Date(2026, 10, 29, 14, 30).getTime();
const at = (h, m, day = 29) => new Date(2026, 10, day, h, m).getTime();
const TITLES = { agents: 'Agents', jira: 'Jira & Confluence', teams: 'Teams', pullRequests: 'Pull Requests', repos: 'Repos' };
const ALL = { github: true, claude: true, tools: true, teams: true, jira: true, codex: true };
const ACME = { steps: { gateway: 'Connect Acme AI Gateway', tools: 'Connect your Acme tools' } };
const FILE = '/home/lee/.acme-365-token.json';
const ok = (id, extra = {}) => ({ id, state: 'connected', ...extra });
const rowsOf = (over = {}) => pageRows({ company: null, shown: ALL, titles: TITLES, answers: {}, tools: [], tokenFiles: {}, now: NOW, ...over });
const one = (id, over) => rowsOf(over).find((r) => r.id === id);

test("an answer keeps only Row's fields, cut to size", () => {
  const long = 'x'.repeat(400);
  const rows = cleanAnswer({ rows: [{
    id: 'teams', state: 'signedOut', who: 'lee@acme.example', reason: long, token: 'secret', extra: 1, stopped: 'The Teams view.',
    since: NOW + 120000, asOf: NaN, notes: ['a', 'b', 'c', 'd', 'e', 'f', 7],
    accounts: Array.from({ length: 25 }, (_, i) => ({ login: `u${i}`, via: 'gh', state: 'connected', token: 't' })),
  }, { id: 'jira', state: 'bogus', since: NOW + 60000, asOf: NOW - 5 }] }, NOW);
  assert.deepStrictEqual(Object.keys(rows[0]).sort(), ['accounts', 'id', 'notes', 'reason', 'state', 'stopped', 'who']);
  assert.strictEqual(rows[0].reason, 'x'.repeat(299) + '…');
  assert.strictEqual(rows[0].accounts.length, 20);
  assert.deepStrictEqual(Object.keys(rows[0].accounts[0]).sort(), ['login', 'state', 'via']);
  assert.strictEqual(rows[0].notes.length, 5);
  assert.deepStrictEqual(rows[1], { id: 'jira', state: 'unchecked', since: NOW + 60000, asOf: NOW - 5 });
  for (const junk of [null, 'x', { rows: 'x' }, undefined, {}]) assert.deepStrictEqual(cleanAnswer(junk, NOW), []);
});

test("the rows come in Get started's order", () => {
  const ids = (over) => rowsOf(over).map((r) => r.id);
  assert.deepStrictEqual(ids({ company: ACME }), ['github', 'claude', 'tools', 'teams', 'jira', 'codex']);
  assert.deepStrictEqual(ids({}), ['claude', 'teams', 'jira', 'github', 'codex']);
  assert.deepStrictEqual(ids({ company: ACME, shown: { ...ALL, tools: false, claude: false } }), ['github', 'teams', 'jira', 'codex']);
});

test('names come from the company file', () => {
  const names = (over) => Object.fromEntries(rowsOf(over).map((r) => [r.id, r.name]));
  assert.deepStrictEqual(names({ company: ACME }), { github: 'Sign in to GitHub', claude: 'Connect Acme AI Gateway', tools: 'Connect your Acme tools',
    teams: 'Sign in to Teams', jira: 'Connect Jira and Confluence', codex: 'Codex' });
  const plain = names({ company: { steps: { gateway: '', tools: '' } } });
  assert.strictEqual(plain.claude, 'Connect Claude');
  assert.strictEqual(plain.tools, 'Connect your tools');
});

test('lines and marks', () => {
  const teams = (answer) => one('teams', { answers: { teams: answer } });
  let r = teams({ rows: [ok('teams', { who: 'lee@acme.example' })] });
  assert.deepStrictEqual([r.state, r.line, r.mark, r.open], ['connected', 'Signed in as lee@acme.example', '✓', false]);
  assert.strictEqual(teams({ rows: [ok('teams')] }).line, 'Connected');
  const agents = { agents: { rows: [ok('claude', { who: 'your Claude subscription' }), ok('codex', { who: 'ChatGPT' })] } };
  assert.strictEqual(one('claude', { answers: agents }).line, 'Connected with your Claude subscription');
  assert.strictEqual(one('codex', { answers: agents }).line, 'Connected with ChatGPT');
  r = teams({ error: 'notRunning' });
  assert.deepStrictEqual([r.state, r.line, r.mark], ['notRunning', "Teams isn't running.", '✗']);
  r = teams({ error: 'timeout' });
  assert.deepStrictEqual([r.state, r.line, r.reason, r.mark], ['unchecked', 'Not checked yet', "Teams didn't answer in time.", '!']);
  assert.strictEqual(teams({ rows: [{ id: 'teams', state: 'checking' }] }).mark, '…');
  assert.deepStrictEqual(STATES, ['connected', 'signedOut', 'offline', 'throttled', 'refused', 'unreachable', 'unchecked', 'checking', 'waiting']);
  const marks = { connected: '✓', signedOut: '✗', refused: '✗', unreachable: '✗', offline: '!', throttled: '!', unchecked: '!', waiting: '!', checking: '…' };
  for (const s of STATES) assert.strictEqual(teams({ rows: [{ id: 'teams', state: s }] }).mark, marks[s], s);
  assert.deepStrictEqual(Object.values(LINES).slice(1), ['Signed out', 'Offline, retrying', 'Throttled, retrying', 'Refused', "Can't reach",
    'Not checked yet', 'Checking…', 'Waiting for a sign-in']);
});

const gh = (login, state, reason) => ({ login, via: 'gh', state, ...(reason ? { reason } : {}) });
const code = (login, state, reason) => ({ login, via: 'vscode', state, ...(reason ? { reason } : {}) });
const github = (...accounts) => ({ rows: [{ id: 'github', state: 'connected', accounts }] });

test("GitHub joins Pull Requests' and Repos' accounts", () => {
  let r = one('github', { answers: {
    pullRequests: github(gh('lee', 'connected')),
    repos: github(gh('lee', 'connected'), code('mina', 'signedOut', 'Signed out of VS Code.')),
  } });
  assert.deepStrictEqual([r.state, r.open, r.line, r.reason], ['signedOut', true, 'Signed out', 'Signed out of VS Code.']);
  assert.deepStrictEqual(r.accounts.map((a) => [a.login, a.via, a.state]), [['lee', 'gh', 'connected'], ['mina', 'vscode', 'signedOut']]);
  r = one('github', { answers: { pullRequests: github(gh('lee', 'connected')), repos: github(gh('lee', 'connected'), code('mina', 'connected')) } });
  assert.deepStrictEqual([r.state, r.open, r.line], ['connected', false, 'Signed in as lee, mina']);
});

test('an account both parts report shows once, with the worse state and its reason', () => {
  const r = one('github', { answers: {
    pullRequests: github(gh('lee', 'connected')),
    repos: github(gh('lee', 'throttled', 'Rate limited.'), gh('mina', 'connected')),
  } });
  assert.deepStrictEqual(r.accounts, [{ login: 'lee', via: 'gh', state: 'throttled', reason: 'Rate limited.' }, { login: 'mina', via: 'gh', state: 'connected' }]);
  assert.deepStrictEqual([r.state, r.reason, r.mark], ['throttled', 'Rate limited.', '!']);
  // a worse state of the same mark: the earlier in STATES wins
  const same = one('github', { answers: { pullRequests: github(gh('lee', 'unchecked')), repos: github(gh('lee', 'throttled', 'Slow down.')) } });
  assert.strictEqual(same.accounts[0].state, 'throttled');
  // the same login by another way in is another account
  const two = one('github', { answers: { pullRequests: github(gh('lee', 'connected')), repos: github(code('lee', 'connected')) } });
  assert.strictEqual(two.accounts.length, 2);
});

test('the GitHub row shows what answered, and is not running only when neither part answered', () => {
  const live = { pullRequests: { error: 'notRunning' }, repos: github(code('lee', 'connected')) };
  let r = one('github', { answers: live });
  assert.deepStrictEqual([r.state, r.line], ['connected', 'Signed in as lee']);
  r = one('github', { answers: { pullRequests: { error: 'timeout' }, repos: { error: 'notRunning' } } });
  assert.deepStrictEqual([r.state, r.line], ['notRunning', "Repos isn't running."]);
  r = one('github', { answers: { pullRequests: { error: 'notRunning' }, repos: { error: 'timeout' } } });
  assert.strictEqual(r.line, "Pull Requests isn't running.");
  r = one('github', { answers: { pullRequests: { error: 'notRunning' }, repos: { error: 'notRunning' } } });
  assert.strictEqual(r.line, "Pull Requests isn't running.");
  r = one('github', { answers: { pullRequests: { error: 'timeout' }, repos: { error: 'timeout' } } });
  assert.deepStrictEqual([r.state, r.line, r.reason], ['unchecked', 'Not checked yet', "Pull Requests didn't answer in time."]);
  r = one('github', { answers: { repos: { error: 'notRunning' } } });
  assert.strictEqual(r.line, "Repos isn't running.");
});

test('a part and its tool disagree', () => {
  const tools = [{ id: 'acme365', name: 'Acme 365', state: 'connected', checkedAt: NOW, doneWhen: { file: FILE } }];
  const r = one('teams', { company: ACME, tools, tokenFiles: { teams: FILE, jira: '' }, answers: { teams: { rows: [{ id: 'teams', state: 'signedOut' }] } } });
  assert.strictEqual(r.state, 'signedOut');
  assert.ok(r.notes.includes('Acme 365: Connected'), r.notes.join('|'));
  assert.strictEqual(r.tool.id, 'acme365');
  assert.strictEqual(r.details.does, "Refreshes Teams, then runs Acme 365's sign-in if Teams is still signed out. Teams comes back once it has written its file.");
  assert.strictEqual(one('jira', { company: ACME, tools, tokenFiles: { teams: FILE } }).tool, null);
});

test("your tools' row is its worst tool", () => {
  const t1 = at(9, 0);
  const t2 = at(9, 12);
  const a = { id: 'acme365', name: 'Acme 365', state: 'connected', checkedAt: t2, doneWhen: { file: FILE } };
  const b = (state) => ({ id: 'other', name: 'Other', state, reason: 'HTTP 401', checkedAt: t1 });
  let r = one('tools', { company: ACME, tools: [a, b('notConnected')] });
  assert.deepStrictEqual([r.state, r.open, r.asOf, r.reason], ['signedOut', true, t1, 'HTTP 401']);
  assert.strictEqual(one('tools', { company: ACME, tools: [a, b('connecting')] }).state, 'waiting');
  assert.strictEqual(one('tools', { company: ACME, tools: [a, b('unknown')] }).state, 'unchecked');
  assert.strictEqual(one('tools', { company: ACME, tools: [a, b('checking')] }).state, 'checking');
  r = one('tools', { company: ACME, tools: [a] });
  assert.deepStrictEqual([r.state, r.open, r.asOf, r.line], ['connected', false, t2, 'Connected']);
});

test('the details', () => {
  const since = at(14, 2);
  const r = one('teams', { answers: { teams: { rows: [{ id: 'teams', state: 'signedOut', reason: 'The token expired.', since, stopped: "The Teams view's chats and channels." }] } } });
  assert.deepStrictEqual(r.details, { now: 'Signed out, since 14:02', why: 'The token expired.', stopped: "The Teams view's chats and channels.",
    does: "Opens Microsoft's sign-in in your browser. The row ticks once Teams is back." });
  assert.strictEqual(one('tools', { company: ACME, tools: [{ id: 'acme365', name: 'Acme 365', state: 'notConnected' }] }).details.stopped, "Claude's use of these tools.");
  const does = Object.fromEntries(rowsOf({ company: ACME }).map((x) => [x.id, x.details.does]));
  assert.deepStrictEqual(does, {
    github: 'Signs in with gh in your browser, then refreshes Pull Requests and Repos.',
    claude: "Connect Claude's ways in, as on Get started.",
    tools: "Each tool's own button signs it in.",
    teams: "Opens Microsoft's sign-in in your browser. The row ticks once Teams is back.",
    jira: 'Signs in with your site, email and API token.',
    codex: "Runs Codex's login: Log In in your browser, or Device Code with a code.",
  });
  const tools = [{ id: 'acme365', name: 'Acme 365', state: 'connected', doneWhen: { file: FILE } }];
  assert.strictEqual(one('jira', { tools, tokenFiles: { jira: FILE } }).details.does, 'Refreshes Jira, then runs Acme 365\'s sign-in if Jira is still signed out.');
  const stopped = Object.fromEntries(rowsOf({ company: ACME, answers: { agents: { error: 'notRunning' } } }).map((x) => [x.id, x.details.stopped]));
  assert.strictEqual(stopped.claude, 'New messages in Claude tabs.');
  assert.strictEqual(stopped.codex, 'New messages in Codex tabs.');
  assert.strictEqual(stopped.jira, 'The Jira and Confluence views, and the tickets and pages open in tabs.');
  assert.strictEqual(stopped.github, 'The Pull Requests list. Repos\' GitHub rows.');
});

test("a row says what it stopped only when it isn't connected and isn't unchecked (R34)", () => {
  const stopped = (id, over) => one(id, over).details.stopped;
  const TEAMS = "The Teams view's chats and channels.";
  // connected, even with the part's own words; unchecked by its answer, by no row, and by no answer in time: none
  assert.strictEqual(stopped('teams', { answers: { teams: { rows: [ok('teams', { stopped: TEAMS })] } } }), '');
  assert.strictEqual(stopped('jira', { answers: { jira: { rows: [ok('jira')] } } }), '');
  assert.strictEqual(stopped('teams', { answers: { teams: { rows: [{ id: 'teams', state: 'unchecked', stopped: TEAMS }] } } }), '');
  assert.strictEqual(stopped('teams', { answers: { teams: { rows: [] } } }), '');
  assert.strictEqual(stopped('claude', { answers: { agents: { error: 'timeout' } } }), '');
  // not running, and signed out: what it stopped
  assert.strictEqual(stopped('teams', { answers: { teams: { error: 'notRunning' } } }), TEAMS);
  assert.strictEqual(stopped('teams', { answers: { teams: { rows: [{ id: 'teams', state: 'signedOut' }] } } }), TEAMS);
  assert.strictEqual(stopped('teams', { answers: { teams: { rows: [{ id: 'teams', state: 'offline', stopped: 'The Teams view.' }] } } }), 'The Teams view.');
  // the GitHub row: the same, by its parts' words or the page's
  const both = { pullRequests: github(gh('lee', 'connected')), repos: github(gh('lee', 'connected')) };
  assert.strictEqual(stopped('github', { answers: both }), '');
  assert.strictEqual(stopped('github', { answers: { pullRequests: { rows: [{ id: 'github', state: 'connected', stopped: 'The Pull Requests list.', accounts: [gh('lee', 'connected')] }] } } }), '');
  assert.strictEqual(stopped('github', { answers: { pullRequests: { error: 'timeout' }, repos: { error: 'timeout' } } }), '');
  assert.strictEqual(stopped('github', { answers: { pullRequests: { error: 'notRunning' }, repos: { error: 'notRunning' } } }), "The Pull Requests list. Repos' GitHub rows.");
  assert.strictEqual(stopped('github', { answers: { pullRequests: github(gh('lee', 'signedOut')) } }), 'The Pull Requests list.');
  // the tools row: connected, or not checked yet (no tools either), says none
  const tool = (state) => [{ id: 'acme365', name: 'Acme 365', state, checkedAt: NOW, doneWhen: { file: FILE } }];
  assert.strictEqual(stopped('tools', { company: ACME, tools: tool('connected') }), '');
  assert.strictEqual(stopped('tools', { company: ACME, tools: tool('unknown') }), '');
  assert.strictEqual(stopped('tools', { company: ACME, tools: [] }), '');
  assert.strictEqual(stopped('tools', { company: ACME, tools: tool('notConnected') }), "Claude's use of these tools.");
});

test('as of', () => {
  assert.strictEqual(asOfText(at(9, 12), NOW), 'as of 09:12');
  assert.strictEqual(asOfText(at(9, 12, 28), NOW), 'as of 28 Nov 09:12');
  assert.strictEqual(asOfText(undefined, NOW), '');
  assert.strictEqual(asOfText(null, NOW), '');
  const r = one('teams', { answers: { teams: { rows: [ok('teams', { asOf: at(9, 12, 28) })] } } });
  assert.deepStrictEqual([r.asOf, r.asOfText], [at(9, 12, 28), 'as of 28 Nov 09:12']);
  assert.strictEqual(one('teams', { answers: { teams: { rows: [ok('teams')] } } }).asOfText, '');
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
  console.log(failed ? `${failed} of ${tests.length} failed` : `connectionRows.test.js passed (${tests.length})`);
  process.exitCode = failed ? 1 : 0;
})();
