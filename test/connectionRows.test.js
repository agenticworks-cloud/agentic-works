'use strict';
// Agentic Works' Connections rows (src/connectionRows.js): what a part's answer may carry onto the page, and the page's rows
// made from the parts' answers, the Tools rows and the company file.
const assert = require('node:assert');
const { STATES, LINES, cleanAnswer, pageRows, pageGroups, addAt, asOfText, lineOf } = require('../src/connectionRows');

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
// A run that stops before it says how it went fails: on a wait that never ends, with nothing left to keep it running,
// node stops, and with 0 unless this says otherwise. The end sets it again
process.exitCode = 1;

// a line of its own is the company file row's alone: any other row's line comes from its state
test("a row's own line is the company file row's only", () => {
  assert.strictEqual(lineOf('companyFile', { state: 'connected', line: 'version 3' }), 'version 3');
  assert.strictEqual(lineOf('github', { state: 'connected', who: 'pat', line: 'anything' }), 'Signed in as pat');
  assert.strictEqual(lineOf('teams', { state: 'signedOut', line: 'anything' }), LINES.signedOut);
});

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
  const { rows } = cleanAnswer({ rows: [{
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
  for (const junk of [null, 'x', { rows: 'x' }, undefined, {}]) assert.deepStrictEqual(cleanAnswer(junk, NOW), { rows: [], groups: [] });
});

test("the rows come in Get started's order", () => {
  const ids = (over) => rowsOf(over).map((r) => r.id);
  // with a company file GitHub comes after Claude, as on Get started (note 821)
  assert.deepStrictEqual(ids({ company: ACME }), ['claude', 'github', 'tools', 'teams', 'jira', 'codex']);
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

test("a part whose token file is kept in VS Code's storage: its details end with that, and no other row's have it (note 140)", () => {
  const KEPT = "Kept in VS Code's storage; the file has the next hour's token at most.", OTHER = '/home/lee/.acme-docs-token.json';
  const tools = [{ id: 'acmeDocs', name: 'Acme Docs', state: 'connected', doneWhen: null }, { id: 'acme365', name: 'Acme 365', state: 'connected', doneWhen: { file: FILE } }];
  const kept = (over) => rowsOf({ company: ACME, tools, tokenFiles: { jira: FILE }, keptFiles: [FILE], ...over })
    .filter((r) => 'kept' in r.details).map((r) => [r.id, r.details.kept]);
  assert.deepStrictEqual(kept(), [['jira', KEPT]]);
  assert.deepStrictEqual(kept({ keptFiles: [OTHER, '/home/lee/../lee/.acme-365-token.json'] }), [['jira', KEPT]]);
  assert.deepStrictEqual(kept({ tokenFiles: { teams: FILE, jira: FILE } }), [['teams', KEPT], ['jira', KEPT]]);
  // two parts with a file each, and one of the two is kept
  const both = { tools: [{ ...tools[0], doneWhen: { file: OTHER } }, tools[1]], tokenFiles: { teams: OTHER, jira: FILE } };
  for (const [file, id] of [[OTHER, 'teams'], [FILE, 'jira']]) assert.deepStrictEqual(kept({ ...both, keptFiles: [file] }), [[id, KEPT]]);
  assert.deepStrictEqual(Object.keys(one('jira', { tools, tokenFiles: { jira: FILE }, keptFiles: [FILE] }).details), ['now', 'why', 'stopped', 'does', 'kept']);
  // not kept, another file, a part with no token file, and one whose file no tool writes
  for (const over of [{ keptFiles: [] }, { keptFiles: undefined }, { keptFiles: [OTHER] }, { tokenFiles: {} }, { tools: [] }]) assert.deepStrictEqual(kept(over), [], JSON.stringify(over));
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

// ---- the profiles' rows (note 230): Agents answers a row per profile, `profile:<id>`, in the pill's order

const profile = (id, extra = {}) => ({ id: `profile:${id}`, state: 'connected', ...extra });
const COMPANY_P = profile('company', { name: 'Acme', vendor: 'claude', way: 'gateway', company: true, walkthrough: false, removable: false, who: 'Acme AI Gateway' });
const HOME_P = profile('p-1', { name: 'claude (personal)', vendor: 'claude', way: 'signIn', company: false, walkthrough: false, removable: true, who: 'lee@acme.example' });
const CODEX_P = profile('p-c', { name: 'codex', vendor: 'codex', way: 'chatgpt', company: false, walkthrough: false, removable: true, who: 'ChatGPT' });
const profiles = (...rows) => ({ agents: { rows } });
const OLDER = { rows: [ok('claude', { who: 'your Claude subscription' }), ok('codex', { who: 'ChatGPT' })] };   // an older Agents part's answer

test("profile rows take Claude's place, in the answer's order", () => {
  const ids = (over) => rowsOf(over).map((r) => r.id);
  assert.deepStrictEqual(ids({ company: ACME, answers: profiles(COMPANY_P, HOME_P, CODEX_P) }), ['profile:company', 'profile:p-1', 'profile:p-c', 'github', 'tools', 'teams', 'jira']);
  assert.deepStrictEqual(ids({ company: ACME, answers: profiles(CODEX_P, COMPANY_P, HOME_P) }), ['profile:p-c', 'profile:company', 'profile:p-1', 'github', 'tools', 'teams', 'jira'],
    "the answer's order, not the ids'");
  assert.deepStrictEqual(ids({ answers: profiles(COMPANY_P, HOME_P, CODEX_P) }), ['profile:company', 'profile:p-1', 'profile:p-c', 'teams', 'jira', 'github'], 'no company file: first, as Claude is');
  // no profile yet: no row in Claude's place, and none in Codex's
  assert.deepStrictEqual(ids({ company: ACME, answers: profiles() }), ['github', 'tools', 'teams', 'jira']);
  // Agents off: none, whatever it answered last
  assert.deepStrictEqual(ids({ company: ACME, answers: profiles(HOME_P), shown: { ...ALL, claude: false, codex: false } }), ['github', 'tools', 'teams', 'jira']);
  // a row carries the profile's name, vendor and way, and whether it is the company's, the walkthrough's and removable
  const fields = (r) => [r.name, r.vendor, r.way, r.company, r.walkthrough, r.removable];
  const rows = rowsOf({ company: ACME, answers: profiles({ ...COMPANY_P, walkthrough: true }, HOME_P) });
  assert.deepStrictEqual(rows.filter((r) => r.id.startsWith('profile:')).map(fields), [['Acme', 'claude', 'gateway', true, true, false], ['claude (personal)', 'claude', 'signIn', false, false, true]]);
});

test("an answer keeps a profile row's name, vendor and way, and its marks only as true or false", () => {
  const [kept] = cleanAnswer({ rows: [{ ...HOME_P, name: 'n'.repeat(400), walkthrough: 1, removable: 'yes', token: 'secret' }] }, NOW).rows;
  assert.deepStrictEqual(Object.keys(kept).sort(), ['company', 'id', 'name', 'state', 'vendor', 'way', 'who']);
  assert.deepStrictEqual([kept.name, kept.company], ['n'.repeat(299) + '…', false]);
  const [marks] = cleanAnswer({ rows: [COMPANY_P] }, NOW).rows;
  assert.deepStrictEqual([marks.company, marks.walkthrough, marks.removable], [true, false, false]);
});

test("an older Agents part's claude and codex rows still show", () => {
  const TODAY = ['claude', 'github', 'tools', 'teams', 'jira', 'codex'];
  const ids = (agents) => rowsOf({ company: ACME, answers: { agents } }).map((r) => r.id);
  assert.deepStrictEqual(ids(OLDER), TODAY);
  assert.deepStrictEqual(['claude', 'codex'].map((id) => one(id, { answers: { agents: OLDER } }).line), ['Connected with your Claude subscription', 'Connected with ChatGPT']);
  // so do they while Agents isn't running, hasn't answered yet, or didn't in time: "Agents isn't running" reads where it did (R64)
  for (const agents of [{ error: 'notRunning' }, { rows: [], pending: true }, { error: 'timeout' }]) assert.deepStrictEqual(ids(agents), TODAY, JSON.stringify(agents));
  assert.deepStrictEqual(['claude', 'codex'].map((id) => one(id, { answers: { agents: { error: 'notRunning' } } }).line), ["Agents isn't running.", "Agents isn't running."]);
  assert.deepStrictEqual(['claude', 'codex'].map((id) => one(id, { answers: { agents: { rows: [], pending: true } } }).line), ['Not checked yet', 'Not checked yet']);
});

test('a sign-in reads Signed in as, a gateway Connected with', () => {
  const lines = (...rows) => rowsOf({ answers: profiles(...rows) }).filter((r) => r.id.startsWith('profile:')).map((r) => r.line);
  assert.deepStrictEqual(lines(
    profile('p-1', { vendor: 'claude', way: 'signIn', who: 'lee@acme.example' }),
    profile('company', { vendor: 'claude', way: 'gateway', who: 'Acme AI Gateway' }),
    profile('p-c', { vendor: 'codex', way: 'chatgpt', who: 'ChatGPT' }),
    profile('p-k', { vendor: 'claude', way: 'apiKey', who: 'your Anthropic API key' }),
    profile('p-b', { vendor: 'claude', way: 'bedrock', who: 'Bedrock, us-east-1' }),
    profile('p-o', { vendor: 'codex', way: 'openaiKey', who: 'your OpenAI API key' }),
  ), ['Signed in as lee@acme.example', 'Connected with Acme AI Gateway', 'Signed in with ChatGPT', 'Connected with your Anthropic API key',
    'Connected with Bedrock, us-east-1', 'Connected with your OpenAI API key'], "ChatGPT's who is the service, not an account (R65)");
  // with no one to name, or not connected: the state's own line
  assert.deepStrictEqual(lines(profile('p-1', { way: 'signIn' }), profile('p-2', { way: 'signIn', state: 'signedOut', who: 'lee@acme.example' })), ['Connected', 'Signed out']);
});

test("a profile row's details: what it stopped, and what its button does", () => {
  // past Now and Why: what it stopped, and what Sign In does (does), or for a Change… row what Change… does (change, R65)
  const details = (...rows) => rowsOf({ answers: profiles(...rows) }).filter((r) => r.id.startsWith('profile:')).map((r) => {
    const { now, why, ...rest } = r.details;
    return rest;
  });
  const CHANGE = "Opens this profile's form, to change it and check it.";
  const NAME_ICON = "Opens this profile's name and icon, to change them.";
  const LABELLED = "Opens this profile's name, icon and label, to change them.";   // a Claude sign-in's (note 232)
  assert.deepStrictEqual(details(
    profile('p-1', { vendor: 'claude', way: 'signIn', state: 'signedOut', stopped: '2 Claude tabs on this profile' }),
    profile('p-c', { vendor: 'codex', way: 'chatgpt', state: 'refused' }),
    profile('p-k', { vendor: 'claude', way: 'apiKey', state: 'signedOut' }),
    profile('company', { vendor: 'claude', way: 'gateway', walkthrough: true, company: true }),
    profile('p-x', { vendor: 'constructor', way: 'constructor', state: 'signedOut' }),
  ), [
    { stopped: '2 Claude tabs on this profile', does: "Runs Claude Code's sign-in for this profile, in a terminal.", change: LABELLED },
    { stopped: 'New messages in Codex tabs.', does: "Runs Codex's login: Log In in your browser, or Device Code with a code.", change: NAME_ICON },
    { stopped: 'New messages in Claude tabs.', change: CHANGE },
    { stopped: '', does: "Connect Claude's ways in, as on Get started." },
    { stopped: '', change: CHANGE },
  ]);
  // a walkthrough profile that isn't the company's has Change… beside Connect Claude's control
  assert.deepStrictEqual(details(profile('p-w', { vendor: 'claude', way: 'apiKey', walkthrough: true })),
    [{ stopped: '', does: "Connect Claude's ways in, as on Get started.", change: NAME_ICON }]);
  assert.deepStrictEqual(details(profile('p-w', { vendor: 'claude', way: 'signIn', walkthrough: true })),
    [{ stopped: '', does: "Connect Claude's ways in, as on Get started.", change: LABELLED }]);
  // the company's sign-in profile (note 821): its Sign In, and no Change…, as it is locked
  assert.deepStrictEqual(details(profile('company-sign-in', { vendor: 'claude', way: 'signIn', company: true, state: 'signedOut' })),
    [{ stopped: 'New messages in Claude tabs.', does: "Runs Claude Code's sign-in for this profile, in a terminal." }]);
});

test("one row has Connect Claude's control, marked here: today's claude row, or the walkthrough's profile (R64)", () => {
  const marked = (over) => rowsOf(over).filter((r) => r.connectClaude === true).map((r) => r.id);
  assert.deepStrictEqual(marked({ answers: profiles(COMPANY_P, HOME_P) }), [], 'no profile marked: no row has it');
  assert.deepStrictEqual(marked({ answers: profiles(COMPANY_P, { ...HOME_P, walkthrough: true }) }), ['profile:p-1']);
  // two marked (a broken answer): the first has it, and the other its way's own
  const two = { answers: profiles({ ...COMPANY_P, walkthrough: true }, { ...HOME_P, walkthrough: true }) };
  assert.deepStrictEqual(marked(two), ['profile:company']);
  assert.strictEqual(one('profile:p-1', two).details.does, "Runs Claude Code's sign-in for this profile, in a terminal.");
  // today's claude row, whenever it shows: an older part, Agents not running, not answered yet, not in time
  for (const agents of [OLDER, { error: 'notRunning' }, { rows: [], pending: true }, { error: 'timeout' }]) assert.deepStrictEqual(marked({ answers: { agents } }), ['claude'], JSON.stringify(agents));
  assert.deepStrictEqual(marked({ answers: profiles({ ...HOME_P, walkthrough: true }), shown: { ...ALL, claude: false, codex: false } }), [], 'Agents off');
  assert.ok(rowsOf({ company: ACME, answers: profiles(COMPANY_P, { ...HOME_P, walkthrough: true }) }).every((r) => typeof r.connectClaude === 'boolean'), 'every row says, either way');
});

test("Add a profile… comes after the profile rows, or stands in Claude's place while there are none", () => {
  const place = (over) => { const o = { company: null, shown: ALL, ...over }; return addAt(rowsOf(o), o); };
  assert.strictEqual(place({ company: ACME, answers: profiles(COMPANY_P, HOME_P, CODEX_P) }), 3, 'after the last profile row');
  assert.strictEqual(place({ answers: profiles(COMPANY_P, HOME_P, CODEX_P) }), 3);
  assert.strictEqual(place({ company: ACME, answers: profiles() }), 0, "none yet: in Claude's place, first");
  assert.strictEqual(place({ answers: profiles() }), 0, 'first, with no company file');
  assert.strictEqual(place({ answers: profiles(), shown: { claude: true, codex: true } }), 0, 'Agents alone');
  // not with today's rows (Agents not running, not answered yet or not in time, an older part), nor with Agents off
  for (const agents of [{ error: 'notRunning' }, { rows: [], pending: true }, { error: 'timeout' }, OLDER]) assert.strictEqual(place({ company: ACME, answers: { agents } }), null, JSON.stringify(agents));
  assert.strictEqual(place({ company: ACME, answers: profiles(HOME_P), shown: { ...ALL, claude: false, codex: false } }), null);
});

// ---- groups of profiles (note 232)

const account = (id, extra = {}) => profile(id, { name: `${id}@example.com`, vendor: 'claude', way: 'signIn', ...extra });
const ROW = (id, extra) => ({ id, state: 'connected', ...extra });
const grouped = (groups, ...rows) => ({ agents: { rows, groups } });
const group = (ids, extra = {}) => ({ key: 'personal', name: 'personal', ids: ids.map((id) => `profile:${id}`), ...extra });
const ABC = ['a', 'b', 'c'].map((id) => account(id));

test('an answer keeps what a group can draw, and no more', () => {
  const clean = cleanAnswer({ rows: [ROW('a', { use: { text: 'out until 4:00 PM', tone: 'yellow' } }), ROW('b')], groups: [{ key: 'personal', name: 'personal', ids: ['a', 'b', 'gone'], more: 1 }, { key: 7 }, { key: 'one', name: 'one', ids: ['a'] }] }, NOW);
  assert.deepStrictEqual([clean.groups, clean.rows[0].use], [[{ key: 'personal', name: 'personal', ids: ['a', 'b'] }], { text: 'out until 4:00 PM', tone: 'yellow' }], 'what it can draw, and no more');
  assert.deepStrictEqual(cleanAnswer({ rows: [ROW('a')] }, NOW).groups, []);
});

test('junk in a group or a use is dropped', () => {
  const rows = ['a', 'b', 'c', 'd'].map((id) => ROW(id));
  const groups = (list) => cleanAnswer({ rows, groups: list }, NOW).groups;
  const good = { key: 'k', name: 'n', ids: ['a', 'b'] };
  for (const junk of [null, 'x', 7, {}, []]) assert.deepStrictEqual(groups(junk), [], JSON.stringify(junk));
  for (const junk of [null, 'x', 7, [], {}, { ...good, key: '' }, { ...good, key: 7 }, { ...good, key: undefined }, { ...good, key: 'k'.repeat(301) }, { ...good, ids: 'ab' }, { ...good, ids: undefined }, { ...good, ids: ['a'] }, { ...good, ids: ['a', 'a'] }, { ...good, ids: ['a', 7, null, 'z'] }]) {
    assert.deepStrictEqual(groups([junk]), [], JSON.stringify(junk));
  }
  assert.deepStrictEqual(groups([{ ...good, key: 'k'.repeat(300), name: 7, week: 'yes' }]), [{ key: 'k'.repeat(300), name: '', ids: ['a', 'b'] }]);
  assert.deepStrictEqual(groups([{ ...good, name: 'n'.repeat(400) }])[0].name, 'n'.repeat(299) + '…');
  assert.deepStrictEqual(groups([{ ...good, ids: ['b', 'a', 'b'] }])[0].ids, ['b', 'a'], 'an id twice');
  assert.deepStrictEqual(groups([good, { ...good, key: 'other', ids: ['b', 'c', 'd'] }]).map((g) => g.ids), [['a', 'b'], ['c', 'd']], 'a row is in the first group that names it');
  assert.deepStrictEqual(groups([good, { ...good, ids: ['c', 'd'] }]), [good], 'a second group of one key is passed over');
  // one that was no group holds neither its key nor its rows
  assert.deepStrictEqual(groups([{ ...good, ids: ['a'] }, good]), [good]);
  const use = (v) => cleanAnswer({ rows: [ROW('a', { use: v })] }, NOW).rows[0].use;
  for (const junk of [null, 'x', 7, [], {}, { tone: 'green' }, { text: '' }, { text: 7 }]) assert.strictEqual(use(junk), undefined, JSON.stringify(junk));
  assert.deepStrictEqual([use({ text: 'x', tone: 'red', more: 1 }), use({ text: 'x', tone: 'green' }), use({ text: 'y'.repeat(400) })],
    [{ text: 'x', tone: '' }, { text: 'x', tone: 'green' }, { text: 'y'.repeat(299) + '…', tone: '' }]);
  // Due date: on or not, and when the week resets, '' for not known
  const due = (v) => cleanAnswer({ rows: [ROW('a', { due: v })] }, NOW).rows[0].due;
  for (const junk of [undefined, null, 'x', 7, [], true]) assert.strictEqual(due(junk), undefined, JSON.stringify(junk));
  assert.deepStrictEqual([due({}), due({ on: 'yes', resets: 7 }), due({ on: true, resets: 'Monday 9:00 PM', more: 1 }), due({ on: false, resets: 'y'.repeat(400) })],
    [{ on: false, resets: '' }, { on: false, resets: '' }, { on: true, resets: 'Monday 9:00 PM' }, { on: false, resets: 'y'.repeat(299) + '…' }]);
});

test('an answer cleaned twice is the same', () => {
  const once = cleanAnswer({ rows: [ROW('a', { use: { text: 'in use by 1 tab', tone: 'green' }, due: { on: true, resets: 'Monday 9:00 PM' } }), ROW('b')], groups: [{ key: 'personal', name: 'personal', ids: ['b', 'a', 'x'] }] }, NOW);
  assert.deepStrictEqual(cleanAnswer(once, NOW), once);
});

test("a group's rows stand together, in the group's order, where the topmost of them stood", () => {
  const use = { text: 'out until 4:00 PM', tone: 'yellow' };
  const ids = (answers) => rowsOf({ company: ACME, answers }).map((r) => r.id.replace('profile:', ''));
  const answers = grouped([group(['c', 'a'])], COMPANY_P, account('a', { use }), account('b'), account('c'));
  assert.deepStrictEqual(ids(answers).slice(0, 4), ['company', 'c', 'a', 'b']);
  assert.deepStrictEqual(ids(grouped([group(['b', 'a']), group(['d', 'c'], { key: 'work' })], account('a'), account('c'), account('b'), account('d'))).slice(0, 4), ['b', 'a', 'd', 'c']);
  const rows = rowsOf({ company: ACME, answers });
  assert.deepStrictEqual(rows.filter((r) => r.id.startsWith('profile:')).map((r) => r.use), [null, null, use, null], "a profile's row has its use, or null");
  const due = { on: true, resets: 'Monday 9:00 PM' }, dues = rowsOf({ company: ACME, answers: grouped([group(['a', 'b'])], account('a', { due }), account('b')) });
  assert.deepStrictEqual(dues.filter((r) => r.id.startsWith('profile:')).map((r) => r.due), [due, null], 'and its Due date, or null');
  // Add a profile… comes after a group that is last
  const last = grouped([group(['c', 'b'])], account('a'), account('b'), account('c'));
  assert.strictEqual(addAt(rowsOf({ company: ACME, answers: last }), { company: ACME, shown: ALL }), 3);
});

test('the groups the page draws are those whose rows it draws', () => {
  const answers = grouped([group(['c', 'a'])], account('a'), account('b'), account('c'));
  const draws = (over) => pageGroups(rowsOf({ company: ACME, ...over }), over.answers.agents);
  assert.deepStrictEqual(draws({ answers }), [group(['c', 'a'])]);
  // Agents off, not running, not answered yet or not in time, an older part
  assert.deepStrictEqual(draws({ answers, shown: { ...ALL, claude: false, codex: false } }), []);
  for (const agents of [{ error: 'notRunning' }, { error: 'timeout' }, { rows: [], pending: true }, OLDER, { rows: [account('a'), account('b')] }]) assert.deepStrictEqual(draws({ answers: { agents } }), [], JSON.stringify(agents));
  assert.deepStrictEqual(pageGroups(rowsOf({ answers }), undefined), []);
  // a group naming a row that is no profile's, and only one that is: none
  const odd = { agents: { rows: [account('a'), ROW('other')], groups: [{ key: 'k', name: 'k', ids: ['profile:a', 'other'] }] } };
  assert.deepStrictEqual(draws({ answers: odd }), []);
  assert.deepStrictEqual(rowsOf({ answers: odd }).filter((r) => r.id.startsWith('profile:')).map((r) => r.id), ['profile:a']);
  const beside = { agents: { rows: [account('a')], groups: [{ key: 'k', name: 'k', ids: ['profile:a', 'teams'] }] } };
  assert.deepStrictEqual(draws({ answers: beside }), [], "the page's other rows are in no group");
});

// the company's file (note 822): its version, why not, or that it is behind what the company asks for
const SRC = 'https://files.example.com/acme.agenticworks?sig=abc#frag';
const cf = (sync, source = SRC) => one('companyFile', { company: ACME, shown: { ...ALL, companyFile: true }, companyFile: { source, sync } });

test('the company file row shows only when shown, and comes first in both orders', () => {
  assert.strictEqual(one('companyFile', { company: ACME }), undefined);
  const on = { ...ALL, companyFile: true };
  const sync = { source: SRC, sync: { state: 'current', version: 3, reason: '', required: '' } };
  assert.strictEqual(rowsOf({ company: ACME, shown: on, companyFile: sync })[0].id, 'companyFile');
  assert.strictEqual(rowsOf({ shown: on, companyFile: sync })[0].id, 'companyFile');
  assert.strictEqual(rowsOf({ company: ACME, shown: on, companyFile: sync })[0].name, 'Company file');
});

test('the company file row: current or updated is connected with its version', () => {
  for (const state of ['current', 'updated']) {
    const r = cf({ state, version: 3, reason: '', required: '' });
    assert.deepStrictEqual([r.state, r.line, r.mark, r.open], ['connected', 'version 3', '✓', false]);
  }
});

test('the company file row: pending is checking, naming the location without its query', () => {
  const r = cf({ state: 'pending', version: null, reason: 'slow', required: '' });
  assert.deepStrictEqual([r.state, r.line], ['checking', 'checking files.example.com']);
  assert.strictEqual(cf({ state: 'pending', version: 2, reason: '', required: '' }, '/srv/share/acme.agenticworks').line, 'checking acme.agenticworks');
});

test('the company file row: unreachable says why, and the copy or individual mode', () => {
  const a = cf({ state: 'unreachable', version: 2, reason: 'the location answered 500', required: '' });
  assert.deepStrictEqual([a.state, a.line], ['unreachable', 'the location answered 500; using version 2']);
  const b = cf({ state: 'unreachable', version: null, reason: 'the location answered 500', required: '' });
  assert.deepStrictEqual([b.state, b.line], ['unreachable', 'the location answered 500; individual mode']);
  const c = cf({ state: 'unreachable', version: null, reason: `could not read ${SRC}: 500`, required: '' });
  assert.ok(!c.line.includes('sig=') && !c.line.includes('#frag') && c.line.includes('https://files.example.com/acme.agenticworks'), c.line);
  assert.ok(!c.reason.includes('sig='));
  assert.strictEqual(c.reason, '', 'the reason is in the line once');
});

test('the company file row: after a late sync the new version reads', () => {
  assert.strictEqual(cf({ state: 'updated', version: 3, reason: 'x', required: '>=3' }).line, 'version 3');
  assert.deepStrictEqual(cf({ state: 'updated', version: 3, reason: '', required: '>=3' }).notes, []);
});

test('the company file row: a copy behind what the company asks for is connected, with a note', () => {
  for (const state of ['current', 'updated']) {
    const r = cf({ state, version: 2, reason: '', required: '>=3' });
    assert.deepStrictEqual([r.state, r.line, r.notes], ['connected', 'version 2', ['version 2; the company asks for >=3']]);
  }
  assert.deepStrictEqual(cf({ state: 'current', version: 3, reason: '', required: '3' }).notes, []);
  assert.deepStrictEqual(cf({ state: 'current', version: 2, reason: '', required: '3' }).notes, ['version 2; the company asks for 3']);
  assert.deepStrictEqual(cf({ state: 'unreachable', version: 2, reason: 'down', required: '>=3' }).notes, ['version 2; the company asks for >=3']);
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
