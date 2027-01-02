'use strict';
// The PRs part's answers for a repo's tab (note 520, "The list", "The PR page"): what the Repos part draws, read with
// the account it names, checked before anything is read, and never a throw.
const test = require('node:test'); const assert = require('node:assert');
const { install } = require('./vscodeStub');
const { createTracker } = require('../src/tracker');
const { GitHubError } = require('../src/github');

const NOW = Date.parse('2026-11-28T08:00:00Z');
const U = (n) => `https://github.com/acme/widgets/pull/${n}`;
const pr = (n, o = {}) => ({
  id: `PR_${n}`, url: U(n), number: n, title: `Change ${n}`, repo: 'acme/widgets', account: '', state: 'OPEN', author: 'lee',
  origin: null, canUpdateBranch: false, isDraft: false, updatedAt: '2026-11-28T05:00:00Z', headOid: `head${n}`,
  mergeable: 'MERGEABLE', mergeState: 'CLEAN', reviewDecision: null, checks: [{ name: 'test', state: 'success' }],
  reviews: [], unresolvedThreads: 0, mergeMethods: { squash: true, merge: true, rebase: true }, ...o,
});
const page = (n, o = {}) => ({
  ...pr(n), bodyHtml: '<p>Keeps one token per account.</p>', createdAt: '2026-11-27T05:00:00Z', mergedBy: null,
  base: 'main', head: 'token-cache', additions: 84, deletions: 12, changedFiles: 5,
  commits: { headlines: ['Cache the token per account'], total: 1 }, timeline: [], earlier: 0, reviewStates: [], ...o,
});
const RECORD = { host: 'desktop', session: 'sess-rec-1', cwd: '/git/widgets', transcript: '/t/rec.jsonl', at: null };
const CR = (url, ref = 'acme/widgets#45') => `check only the blocking review comments ([severe] or critical) on PR ${ref} (${url}) and fix those; leave the minor ones`;

/**
 * A repo view over a real tracker and the real panel, with GitHub, gh and Perch faked. `tracked` rows are applied under
 * lee; `pages` answers pullPage by number; `found` answers Perch's search by url; `logins` are gh's.
 */
function setup({ tracked = [], pages = {}, list = { prs: [], total: 0 }, bases = { bases: [], total: 0 }, found = {}, local = {}, logins = ['lee'], tokenFails = false, itemAnswer = { result: 'opened' }, canChat = false } = {}) {
  const { vscode, ui } = install();
  delete require.cache[require.resolve('../src/panel')];
  delete require.cache[require.resolve('../src/repoView')];
  const { PanelProvider } = require('../src/panel');
  const { createRepoView } = require('../src/repoView');
  const tracker = createTracker({ now: () => NOW });
  tracker.apply('lee', tracked.map((p) => ({ ...p, account: 'lee' })));
  const calls = { tokens: [], list: [], bases: [], page: [], find: [], open: [], sent: [], merged: [], act: [], item: [] };
  const client = {
    repoPulls: async (token, spec) => { calls.list.push([token, spec]); if (list instanceof Error) throw list; return list; },
    repoBases: async (token, spec) => { calls.bases.push([token, spec]); if (bases instanceof Error) throw bases; return bases; },
    pullPage: async (token, spec) => {
      calls.page.push([token, spec]);
      const p = pages[spec.number];
      if (p instanceof Error) throw p;
      return p === undefined ? null : p;
    },
  };
  const tokenFor = async (login) => { calls.tokens.push(login); if (tokenFails) throw new Error('no oauth token found for github.com'); return `tok-${login}`; };
  const handoff = {
    send: async (p) => { calls.sent.push(p); return 'perch'; },
    findSession: async (url) => { calls.find.push(url); return found[url] || null; },
    openSession: async (spec) => { calls.open.push(spec); return found[spec.url] && found[spec.url].answer ? found[spec.url].answer : 'tab'; },
    canOpenSessions: async () => false,
    openItemChat: async (spec) => { calls.item.push(spec); return itemAnswer; },
    canOpenItemChats: async () => canChat,
  };
  const merger = {
    merge: async (u) => { calls.merged.push(u); return 'merged'; }, update: async () => 'updated',
    busy: () => false, busyKind: () => null, updateFailed: () => false,
  };
  const origins = { want: () => Promise.resolve(), get: (u) => local[u] || null };
  const panel = new PanelProvider({ vscode, extensionUri: vscode.Uri.file('/ext'), tracker, handoff, merger, origins, reviewers: { busyText: () => null } });
  const realAct = panel.act.bind(panel);
  panel.act = async (url, which) => { calls.act.push([url, which]); return realAct(url, which); };
  const view = createRepoView({ client, tokenFor, tracker, panel, handoff, origins, logins: () => logins, now: () => NOW });
  return { view, calls, ui, tracker };
}

test('the state words are the panel\'s, and merge reads can merge', async () => {
  const { view } = setup({
    list: { prs: [pr(48), pr(45, { reviewDecision: 'CHANGES_REQUESTED', author: 'mina', updatedAt: '2026-11-28T04:00:00Z' })], total: 2 },
    pages: { 48: page(48) },
  });
  const a = await view.repoPulls({ repo: 'acme/widgets', account: 'lee' });
  assert.strictEqual(a.ok, true);
  assert.strictEqual(a.total, 2);
  assert.deepStrictEqual(a.pulls[0], {
    number: 48, title: 'Change 48', author: 'lee', updatedAt: '2026-11-28T05:00:00Z', url: U(48), state: { text: 'can merge', dot: 'green' },
  });
  assert.deepStrictEqual(a.pulls[1].state, { text: 'changes requested', dot: 'red' });
  const p = await view.pullPage({ repo: 'acme/widgets', number: 48, account: 'lee' });
  assert.deepStrictEqual(p.page.line, { text: 'can merge', dot: 'green' });
});

test('reads with the account it is given, also one pullRequests.accounts leaves out', async () => {
  const { view, calls } = setup({ pages: { 45: page(45) } });
  await view.repoPulls({ repo: 'acme/widgets', account: 'lee' });
  await view.pullPage({ repo: 'acme/widgets', number: 45, account: 'mina' });
  assert.deepStrictEqual(calls.tokens, ['lee', 'mina']);
  assert.deepStrictEqual(calls.list, [['tok-lee', { owner: 'acme', name: 'widgets' }]]);
  assert.deepStrictEqual(calls.page, [['tok-mina', { owner: 'acme', name: 'widgets', number: 45 }]]);
});

test('no gh login, or a token GitHub refuses', async () => {
  const noLogin = { ok: false, error: { kind: 'noLogin', message: 'PRs are read with gh. Sign in with `gh auth login` as lee.' } };
  const a = setup({ tokenFails: true });
  assert.deepStrictEqual(await a.view.repoPulls({ repo: 'acme/widgets', account: 'lee' }), noLogin);
  assert.deepStrictEqual(await a.view.pullPage({ repo: 'acme/widgets', number: 45, account: 'lee' }), noLogin);
  assert.deepStrictEqual(a.calls.list, [], 'nothing is read without a token');
  const b = setup({ list: new GitHubError('auth', 'Bad credentials', { status: 401 }), pages: { 45: new GitHubError('auth', 'Bad credentials', { status: 401 }) } });
  assert.deepStrictEqual(await b.view.repoPulls({ repo: 'acme/widgets', account: 'lee' }), noLogin);
  assert.deepStrictEqual(await b.view.pullPage({ repo: 'acme/widgets', number: 45, account: 'lee' }), noLogin);
});

test('sso, a used-up limit, the network, anything else', async () => {
  const at = (ms) => new Date(NOW + ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const ssoUrl = 'https://github.com/orgs/acme/sso?authorization_request=1';
  const cases = [
    [new GitHubError('sso', 'Resource protected by organization SAML enforcement.', { status: 200, ssoUrl }),
      { kind: 'sso', message: 'Resource protected by organization SAML enforcement.', url: ssoUrl }],
    [new GitHubError('rate', 'GitHub rate limit', { retryAfterMs: 30 * 60000 }),
      { kind: 'rate', message: `GitHub's limit is used up; it resets at ${at(30 * 60000)}.` }],
    [new GitHubError('throttle', 'You have exceeded a secondary rate limit', { status: 403, retryAfterMs: 60000 }),
      { kind: 'rate', message: `GitHub's limit is used up; it resets at ${at(60000)}.` }],
    [new GitHubError('rate', 'API rate limit exceeded'), { kind: 'rate', message: 'GitHub\'s limit is used up; try again later.' }],
    [new GitHubError('offline', 'getaddrinfo ENOTFOUND api.github.com'),
      { kind: 'other', message: 'GitHub could not be reached (getaddrinfo ENOTFOUND api.github.com).' }],
    [new GitHubError('partial', 'Something went wrong while executing your query.'),
      { kind: 'other', message: 'Something went wrong while executing your query.' }],
    [new GitHubError('http', 'Server Error', { status: 502 }), { kind: 'other', message: 'Server Error' }],
    [new Error('boom'), { kind: 'other', message: 'boom' }],
  ];
  for (const [e, error] of cases) {
    const { view } = setup({ list: e, pages: { 45: e } });
    assert.deepStrictEqual(await view.repoPulls({ repo: 'acme/widgets', account: 'lee' }), { ok: false, error }, e.kind || e.message);
    assert.deepStrictEqual(await view.pullPage({ repo: 'acme/widgets', number: 45, account: 'lee' }), { ok: false, error }, e.kind || e.message);
  }
});

test('a PR GitHub does not have', async () => {
  const { view } = setup();
  assert.deepStrictEqual(await view.pullPage({ repo: 'acme/widgets', number: 99, account: 'lee' }),
    { ok: false, error: { kind: 'other', message: 'acme/widgets has no PR #99.' } });
});

test('a spec that is not a repo, a number and an account reads nothing', async () => {
  const { view, calls } = setup({ tracked: [pr(45)], pages: { 45: page(45) } });
  const badLists = [
    { repo: 'acme/widgets/x', account: 'lee' }, { repo: 'acme', account: 'lee' }, { repo: '../x', account: 'lee' },
    { repo: 'a<b>/c', account: 'lee' }, { repo: 'acme/widgets', account: 'lee lee' }, { repo: 'acme/widgets', account: '-lee' },
    { repo: 'acme/widgets' }, null, undefined, 'acme/widgets',
  ];
  for (const spec of badLists) {
    const a = await view.repoPulls(spec);
    assert.strictEqual(a.ok, false, JSON.stringify(spec));
    assert.strictEqual(a.error.kind, 'other');
    assert.strictEqual(typeof a.error.message, 'string');
  }
  for (const number of ['45', 0, -1, 1.5, 2147483648, NaN, null]) {
    const a = await view.pullPage({ repo: 'acme/widgets', number, account: 'lee' });
    assert.strictEqual(a.ok, false, String(number));
    assert.strictEqual(a.error.kind, 'other');
  }
  assert.strictEqual((await view.pullPage({ repo: 'acme/widgets', number: 45, account: 'lee lee' })).ok, false);
  assert.strictEqual(await view.pullAct({ repo: 'acme/widgets', number: '45', which: 'action' }), false);
  assert.strictEqual(await view.pullAct({ repo: 'acme/widgets', number: 45, which: 'open' }), false);
  assert.strictEqual(await view.pullAct(null), false);
  assert.deepStrictEqual(await view.openPullChat({ repo: 'acme/widgets/x', number: 45 }), { result: 'none' });
  assert.deepStrictEqual(await view.openPullChat(undefined), { result: 'none' });
  assert.deepStrictEqual(calls.tokens, []);
  assert.deepStrictEqual(calls.list, []);
  assert.deepStrictEqual(calls.page, []);
  assert.deepStrictEqual(calls.act, []);
  assert.deepStrictEqual(calls.find, []);
  assert.deepStrictEqual(calls.open, []);
});

test('a tracked PR\'s page carries the panel\'s line', async () => {
  const cr = { reviewDecision: 'CHANGES_REQUESTED' };
  const { view } = setup({ tracked: [pr(45, cr)], pages: { 45: page(45, cr), 46: page(46) } });
  const a = await view.pullPage({ repo: 'acme/widgets', number: 45, account: 'lee' });
  assert.deepStrictEqual(a.page.tracked, {
    text: 'changes requested', dot: 'red', actionKind: 'prompt', extraText: null, busy: false, busyText: null, error: null,
  });
  assert.deepStrictEqual(a.page.line, { text: 'changes requested', dot: 'red' });
  const b = await view.pullPage({ repo: 'acme/widgets', number: 46, account: 'lee' });
  assert.strictEqual(b.page.tracked, null);
  assert.deepStrictEqual(b.page.line, { text: 'can merge', dot: 'green' });
});

test('a PR GitHub has not yet worked out the merge state of says so, and that its line will change (Sean, 2026-11-29)', async () => {
  const unknown = { mergeable: 'UNKNOWN', mergeState: 'UNKNOWN' };
  const { view } = setup({
    tracked: [pr(45, unknown), pr(47)],
    list: { prs: [pr(45, unknown), pr(48, { mergeState: 'UNKNOWN' }), pr(46)], total: 3 },
    pages: { 45: page(45, unknown), 46: page(46), 47: page(47, unknown) },
  });
  const a = await view.repoPulls({ repo: 'acme/widgets', account: 'lee' });
  assert.deepStrictEqual(a.pulls.map((p) => p.state), [
    { text: 'waiting for GitHub', dot: 'running', settling: true },
    { text: 'waiting for GitHub', dot: 'running', settling: true },
    { text: 'can merge', dot: 'green' },
  ]);
  const p45 = (await view.pullPage({ repo: 'acme/widgets', number: 45, account: 'lee' })).page;
  assert.deepStrictEqual(p45.line, { text: 'waiting for GitHub', dot: 'running', settling: true });
  assert.deepStrictEqual([p45.tracked.text, p45.tracked.settling], ['waiting for GitHub', true]);
  // the panel's line is what the page shows of a PR it tracks: settled there, it is settled on the page
  const p47 = (await view.pullPage({ repo: 'acme/widgets', number: 47, account: 'lee' })).page;
  assert.strictEqual(p47.line.settling, true);
  assert.strictEqual(p47.tracked.text, 'merge');
  assert.ok(!('settling' in p47.tracked), 'settled in the panel');
  const p46 = (await view.pullPage({ repo: 'acme/widgets', number: 46, account: 'lee' })).page;
  assert.deepStrictEqual(p46.line, { text: 'can merge', dot: 'green' });
});

test('the page counts the checks and names each reviewer\'s latest approval or request for changes', async () => {
  const at = (min) => new Date(NOW + min * 60000).toISOString();
  const raw = page(45, {
    checks: [{ name: 'a', state: 'success' }, { name: 'b', state: 'success' }, { name: 'c', state: 'failure' }, { name: 'd', state: 'pending' }],
    reviewStates: [
      { login: 'mina', state: 'APPROVED', at: at(1) }, { login: 'review-bot', state: 'COMMENTED', at: at(2) },
      { login: 'mina', state: 'CHANGES_REQUESTED', at: at(3) }, { login: 'lee', state: 'DISMISSED', at: at(4) },
      { login: 'review-bot', state: 'APPROVED', at: at(5) }, { login: 'review-bot', state: 'COMMENTED', at: at(6) },
    ],
  });
  const { view } = setup({ pages: { 45: raw } });
  const { page: p } = await view.pullPage({ repo: 'acme/widgets', number: 45, account: 'lee' });
  assert.deepStrictEqual(p.checks, { total: 4, passed: 2, failed: 1, running: 1 });
  assert.deepStrictEqual(p.reviewers, [{ login: 'mina', state: 'CHANGES_REQUESTED' }, { login: 'review-bot', state: 'APPROVED' }]);
  for (const k of ['title', 'number', 'url', 'state', 'author', 'bodyHtml', 'createdAt', 'updatedAt', 'mergedBy', 'base', 'head',
    'additions', 'deletions', 'changedFiles', 'commits', 'timeline', 'earlier', 'isDraft']) assert.ok(k in p, k);
  for (const k of ['reviews', 'reviewStates', 'origin']) assert.ok(!(k in p), k);
});

test('a merged or closed PR has no line', async () => {
  for (const state of ['MERGED', 'CLOSED']) {
    const { view } = setup({ tracked: [pr(45)], pages: { 45: page(45, { state, mergedBy: state === 'MERGED' ? 'lee' : null }) } });
    const a = await view.pullPage({ repo: 'acme/widgets', number: 45, account: 'lee' });
    assert.strictEqual(a.ok, true);
    assert.strictEqual(a.page.line, null, state);
    assert.strictEqual(a.page.tracked, null, state);
  }
});

test('a PR\'s address is matched without case', async () => {
  const URL45 = 'https://github.com/Acme/Widgets/pull/45', URL46 = 'https://github.com/Acme/Widgets/pull/46';
  const cr = { reviewDecision: 'CHANGES_REQUESTED' };
  const { view, calls } = setup({
    tracked: [pr(45, { ...cr, url: URL45, repo: 'Acme/Widgets' })],
    pages: { 45: page(45, { ...cr, url: URL45, repo: 'Acme/Widgets' }), 46: page(46, { url: URL46, repo: 'Acme/Widgets' }) },
    found: { [URL46]: { session: 'sess-46', cwd: '/git/widgets', transcript: '/t/46.jsonl', host: 'devbox', answer: 'resumed' } },
  });
  const a = await view.pullPage({ repo: 'acme/widgets', number: 45, account: 'lee' });
  assert.strictEqual(a.page.tracked.text, 'changes requested');
  assert.strictEqual(await view.pullAct({ repo: 'acme/widgets', number: 45, which: 'action', expect: { kind: 'prompt', text: 'changes requested' } }), true);
  assert.deepStrictEqual(calls.act, [[URL45, 'action']], 'the panel acts on its own row\'s address');
  assert.deepStrictEqual(calls.sent, [CR(URL45, 'Acme/Widgets#45')]);
  // Perch finds a chat by the address as GitHub writes it: the one the last reading gave, not the tab's spelling
  await view.pullPage({ repo: 'acme/widgets', number: 46, account: 'lee' });
  await view.openPullChat({ repo: 'acme/widgets', number: 46 });
  assert.deepStrictEqual(calls.item.map((c) => c.pr), [{ url: URL46 }]);
});

test('chat says whether the Agents part can open a chat, for every PR', async () => {
  const pages = { 45: page(45, { origin: RECORD }), 46: page(46) };
  const a = setup({ tracked: [pr(45, { origin: RECORD })], pages });
  assert.strictEqual((await a.view.pullPage({ repo: 'acme/widgets', number: 45, account: 'lee' })).page.chat, false);
  assert.strictEqual((await a.view.pullPage({ repo: 'acme/widgets', number: 46, account: 'lee' })).page.chat, false);
  const b = setup({ tracked: [pr(45, { origin: RECORD })], pages, canChat: true });
  assert.strictEqual((await b.view.pullPage({ repo: 'acme/widgets', number: 45, account: 'lee' })).page.chat, true);
  const p46 = (await b.view.pullPage({ repo: 'acme/widgets', number: 46, account: 'lee' })).page;
  assert.strictEqual(p46.chat, true, 'untracked, no chat found yet: still shown');
  assert.strictEqual(p46.title, 'Change 46');
});

test('pullAct runs the panel\'s own link for a tracked PR and nothing for another', async () => {
  const { view, calls } = setup({ tracked: [pr(45, { reviewDecision: 'CHANGES_REQUESTED' }), pr(47)] });
  assert.strictEqual(await view.pullAct({ repo: 'acme/widgets', number: 45, which: 'action', expect: { kind: 'prompt', text: 'changes requested' } }), true);
  assert.deepStrictEqual(calls.sent, [CR(U(45))]);
  assert.strictEqual(await view.pullAct({ repo: 'acme/widgets', number: 47, which: 'action', expect: { kind: 'merge', text: 'merge' } }), true);
  assert.deepStrictEqual(calls.merged, [U(47)]);
  assert.strictEqual(await view.pullAct({ repo: 'acme/widgets', number: 47, which: 'extra', expect: { text: null } }), false, 'no second link to run');
  assert.deepStrictEqual(calls.act, [[U(45), 'action'], [U(47), 'action'], [U(47), 'extra']]);
  calls.act.length = 0;
  assert.strictEqual(await view.pullAct({ repo: 'acme/widgets', number: 46, which: 'action', expect: { kind: 'merge', text: 'merge' } }), false);
  assert.deepStrictEqual(calls.act, [], 'an untracked PR has no panel link to run');
});

test('pullAct runs a link only while the panel\'s row still shows what the tab drew', async () => {
  const cr = { reviewDecision: 'CHANGES_REQUESTED', unresolvedThreads: 2 };
  const { view, calls, tracker } = setup({ tracked: [pr(45, cr)], pages: { 45: page(45, cr) } });
  const drawn = (await view.pullPage({ repo: 'acme/widgets', number: 45, account: 'lee' })).page.tracked;
  assert.deepStrictEqual([drawn.actionKind, drawn.text, drawn.extraText], ['prompt', 'changes requested', '2 unresolved comments']);
  const expect = { kind: drawn.actionKind, text: drawn.text };
  // the row moves on while the tab is not told (note 520, call 35): approved and ready, its link is merge now
  tracker.apply('lee', [{ ...pr(45), account: 'lee' }]);
  assert.strictEqual(await view.pullAct({ repo: 'acme/widgets', number: 45, which: 'action', expect }), false, 'the tab drew changes requested');
  assert.strictEqual(await view.pullAct({ repo: 'acme/widgets', number: 45, which: 'extra', expect: { text: drawn.extraText } }), false, 'the tab drew a second link');
  assert.strictEqual(await view.pullAct({ repo: 'acme/widgets', number: 45, which: 'action' }), false, 'a click that does not say what it saw');
  assert.deepStrictEqual([calls.act, calls.sent, calls.merged], [[], [], []], 'nothing runs for a link that has changed');
  assert.strictEqual(await view.pullAct({ repo: 'acme/widgets', number: 45, which: 'action', expect: { kind: 'merge', text: 'merge' } }), true);
  assert.deepStrictEqual(calls.merged, [U(45)], 'the link the row shows now runs once the tab has drawn it');
});

test('another\'s PR that waits for a review says for whom, in plain words; his own asks from its page', async () => {
  const waits = { mergeState: 'BLOCKED', reviewDecision: 'REVIEW_REQUIRED', canAsk: true, asked: [{ kind: 'user', id: 'kim', name: 'Kim Doe' }, { kind: 'team', id: 'platform', name: 'Platform' }] };
  const theirs = { ...waits, author: 'mina' }, words = 'waiting for Kim Doe and Platform';
  const { view, ui } = setup({ tracked: [pr(45, waits)], pages: { 45: page(45, waits), 46: page(46, theirs) }, list: { prs: [pr(46, theirs)], total: 1 } });
  const read = async (number) => (await view.pullPage({ repo: 'acme/widgets', number, account: 'lee' })).page;
  assert.strictEqual((await view.repoPulls({ repo: 'acme/widgets', account: 'lee' })).pulls[0].state.text, words);
  const other = await read(46), his = await read(45);
  assert.deepStrictEqual([other.line.text, other.tracked], [words, null]);
  assert.deepStrictEqual([his.tracked.text, his.tracked.actionKind], [words, 'ask']);
  assert.strictEqual(await view.pullAct({ repo: 'acme/widgets', number: 45, which: 'action', expect: { kind: 'ask', text: words } }), true);
  assert.deepStrictEqual([ui.executed.map((c) => c[0]), ui.opened], [['kestrel.prs.focus'], []], 'the panel comes to the front, not GitHub');
});

test('openPullChat asks the Agents part for the PR\'s chat and never the browser', async () => {
  const local = { [U(47)]: { session: 'sess-loc-47', cwd: '/w47', transcript: '/t/47.jsonl', host: 'devbox' } };
  const { view, calls, ui } = setup({ tracked: [pr(45, { origin: RECORD }), pr(47)], local, pages: { 46: page(46, { title: 'Other' }) } });
  const about = (ref, title) => `This chat is about ${ref} ${title}.`;
  assert.deepStrictEqual(await view.openPullChat({ repo: 'acme/widgets', number: 45, dir: '/w/web' }), { result: 'opened' });
  assert.deepStrictEqual(calls.item[0], {
    key: 'pr:acme/widgets#45', name: 'PR-45', tooltip: 'acme/widgets#45 Change 45', about: about('acme/widgets#45', 'Change 45'), dir: '/w/web',
    pr: { url: U(45), session: 'sess-rec-1', cwd: '/git/widgets', transcript: '/t/rec.jsonl' },
  });
  await view.openPullChat({ repo: 'acme/widgets', number: 47 });
  assert.deepStrictEqual(calls.item[1].pr, { url: U(47), session: 'sess-loc-47', cwd: '/w47', transcript: '/t/47.jsonl' }, 'the local search\'s find');
  assert.ok(!('dir' in calls.item[1]));
  // untracked: the title is the one the page was read with
  await view.pullPage({ repo: 'acme/widgets', number: 46, account: 'lee' });
  await view.openPullChat({ repo: 'acme/widgets', number: 46 });
  assert.deepStrictEqual(calls.item[2].pr, { url: U(46) });
  assert.strictEqual(calls.item[2].tooltip, 'acme/widgets#46 Other');
  assert.strictEqual(calls.item[2].about, about('acme/widgets#46', 'Other'));
  assert.deepStrictEqual(ui.opened, [], 'never the browser');
});

test('openPullChat says when a PR is another\'s: no chat of his made it, and none is looked for', async () => {
  const pages = {
    45: page(45, { author: 'lee-was' }), 46: page(46, { author: 'mina', origin: RECORD }), 47: page(47, { author: 'dependabot' }), 48: page(48, { author: null }),
    49: page(49, { author: 'Lee' }), 50: page(50, { author: 'Lee-Acme', state: 'MERGED' }), 52: page(52, { author: 'leeward' }),
  };
  const { view, calls } = setup({ tracked: [pr(45, { author: 'lee-was' })], pages, logins: ['mo', 'LEE-acme'] });
  const asked = async (number, read = true) => {
    if (read) await view.pullPage({ repo: 'acme/widgets', number, account: 'lee' });
    assert.deepStrictEqual(await view.openPullChat({ repo: 'acme/widgets', number }), { result: 'opened' });
    return calls.item.pop().pr;
  };
  // a colleague's, whose text names a chat; a bot's; one whose author is gone from GitHub; one whose login begins as his
  for (const n of [46, 47, 48, 52]) assert.deepStrictEqual(await asked(n), { url: U(n), mine: false }, `#${n}`);
  // his: the one the panel tracks, whatever his login is called now (gh keeps the name he signed in with); the account's
  // that read it; his other login's, also merged. A login's case counts for nothing
  for (const n of [45, 49, 50]) assert.deepStrictEqual(await asked(n), { url: U(n) }, `#${n}`);
  assert.deepStrictEqual(await asked(51, false), { url: U(51) }, 'not read here: it may be his');
});

// A row of the Repos side bar's Needs you or Review requests (note 512) has the PR's title, and knows whose it is, also
// when its page was never read; what was read here, or the panel has, counts for more
test('openPullChat takes the title, and that the PR is another\'s, from who asks, for one it has not read', async () => {
  const { view, calls } = setup({ tracked: [pr(45)], pages: { 46: page(46, { author: 'mina', title: 'Theirs' }), 47: page(47) } });
  const asked = async (number, more) => { await view.openPullChat({ repo: 'acme/widgets', number, ...more }); const { tooltip, pr: p } = calls.item.pop(); return [tooltip, p.mine !== false]; };
  const told = { title: 'As listed', mine: false };
  assert.deepStrictEqual(await asked(46, told), ['acme/widgets#46 As listed', false]);
  assert.deepStrictEqual(await asked(46, { title: 'As listed', mine: true }), ['acme/widgets#46 As listed', true]);
  assert.deepStrictEqual(await asked(46, { title: 7 }), ['acme/widgets#46', true], 'a title is words; whose it is not said, it may be his');
  assert.deepStrictEqual(await asked(45, told), ['acme/widgets#45 Change 45', true], 'the panel tracks his alone');
  for (const number of [46, 47]) await view.pullPage({ repo: 'acme/widgets', number, account: 'lee' });
  assert.deepStrictEqual(await asked(46, { title: 'As listed', mine: true }), ['acme/widgets#46 Theirs', false]);
  assert.deepStrictEqual(await asked(47, told), ['acme/widgets#47 Change 47', true]);
});

test('what GitHub said of a PR is found however its repo is spelled, for the last 200 PRs read', async () => {
  const URL45 = 'https://github.com/Acme/Widgets/pull/45';
  const pages = Object.fromEntries(Array.from({ length: 201 }, (_, i) => [i + 1, page(i + 1, { author: 'mina', title: `Theirs ${i + 1}` })]));
  const { view, calls } = setup({ tracked: [pr(245, { url: 'https://github.com/Acme/Widgets/pull/245', repo: 'Acme/Widgets' })], pages: { ...pages, 45: page(45, { author: 'mina', url: URL45 }) } });
  const read = (number, repo = 'acme/widgets') => view.pullPage({ repo, number, account: 'lee' });
  const asked = async (number, repo = 'acme/widgets') => { await view.openPullChat({ repo, number }); return calls.item.pop(); };
  await read(45);
  assert.deepStrictEqual((await asked(45, 'ACME/widgets')).pr, { url: URL45, mine: false });
  assert.deepStrictEqual((await asked(245)).pr, { url: 'https://github.com/Acme/Widgets/pull/245' }, 'not read: the panel\'s row has its address');
  // read 200, all are known; one read again is the newest, so that the 201st lets the next oldest go
  const known = async (n) => { const a = await asked(n); return [a.pr.mine === false, a.tooltip]; };
  const theirs = (n) => [true, `acme/widgets#${n} Theirs ${n}`], unknown = (n) => [false, `acme/widgets#${n}`];
  for (let n = 1; n <= 200; n++) await read(n);
  assert.deepStrictEqual([await known(1), await known(2), await known(200)], [theirs(1), theirs(2), theirs(200)]);
  await read(1);
  assert.deepStrictEqual([await known(1), await known(2)], [theirs(1), theirs(2)], 'read again, none goes');
  await read(201);
  assert.deepStrictEqual([await known(1), await known(2), await known(3), await known(201)], [theirs(1), unknown(2), theirs(3), theirs(201)]);
});

test('openPullChat passes the Agents part\'s answer on, and none when it cannot', async () => {
  const a = setup({ itemAnswer: { result: 'elsewhere', window: 'w2' } });
  assert.deepStrictEqual(await a.view.openPullChat({ repo: 'acme/widgets', number: 45 }), { result: 'elsewhere', window: 'w2' });
  const b = setup({ itemAnswer: null });
  assert.deepStrictEqual(await b.view.openPullChat({ repo: 'acme/widgets', number: 45 }), { result: 'none' });
  assert.deepStrictEqual(await b.view.openPullChat({ repo: 'acme/widgets/x', number: 45 }), { result: 'none' });
  assert.strictEqual(b.calls.item.length, 1, 'a bad PR is not asked about');
});

test('nothing it is asked throws', async () => {
  const { createRepoView } = require('../src/repoView');
  const broken = createRepoView({
    client: {}, tokenFor: async () => 'tok', tracker: { rows: () => { throw new Error('gone'); } },
    panel: {}, handoff: {}, origins: null, now: () => NOW,
  });
  assert.strictEqual((await broken.repoPulls({ repo: 'acme/widgets', account: 'lee' })).ok, false);
  assert.strictEqual((await broken.pullPage({ repo: 'acme/widgets', number: 45, account: 'lee' })).ok, false);
  assert.strictEqual(await broken.pullAct({ repo: 'acme/widgets', number: 45, which: 'action' }), false);
  assert.deepStrictEqual(await broken.openPullChat({ repo: 'acme/widgets', number: 45 }), { result: 'none' });
});

test('repoPulls passes a base on, and refuses one that is no branch', async () => {
  const { view, calls } = setup({ list: { prs: [], total: 0 } });
  const bad = ['', null, 7, 'a'.repeat(256), 'a\x20b', 'a\x01b', 'a\x7fb', 'a~b', 'a^b', 'a:b', 'a?b', 'a*b', 'a[b', 'a\\b',
    'a..b', 'a@{b', 'a//b', '-a', '/a', 'a/', 'a.', 'a/.b', '.a', 'a/b.lock'];
  for (const base of bad) {
    assert.strictEqual((await view.repoPulls({ repo: 'acme/widgets', account: 'lee', base })).ok, false, JSON.stringify(base));
  }
  assert.deepStrictEqual(calls.list, [], 'nothing is read for a bad base');
  const good = ['a'.repeat(255), 'release/2026.1', 'feature/x', 'a\u00a0b'];   // a no-break space is no "space"; only the ASCII one is refused
  for (const base of good) {
    assert.strictEqual((await view.repoPulls({ repo: 'acme/widgets', account: 'lee', base })).ok, true, JSON.stringify(base));
  }
  assert.deepStrictEqual(calls.list.map((c) => c[1].base), good);
});

test('repoBases says where open PRs go, read with the account given', async () => {
  const { view, calls } = setup({ bases: { bases: [{ name: 'develop', count: 12 }, { name: 'a b', count: 2 }, { name: 'main', count: 1 }], total: 15 } });
  assert.deepStrictEqual(await view.repoBases({ repo: 'acme/widgets', account: 'lee' }),
    { ok: true, bases: [{ name: 'develop', count: 12 }, { name: 'main', count: 1 }], total: 15 });
  assert.deepStrictEqual(calls.bases, [['tok-lee', { owner: 'acme', name: 'widgets' }]]);
});

test('repoBases refuses a bad repo or account without reading', async () => {
  const { view, calls } = setup();
  for (const spec of [null, { repo: 'widgets', account: 'lee' }, { repo: 'acme/widgets', account: '-lee' }, { repo: 'acme/widgets' }]) {
    const r = await view.repoBases(spec);
    assert.strictEqual(r.ok, false, JSON.stringify(spec));
    assert.match(r.error.message, /cannot be on GitHub/);
  }
  assert.deepStrictEqual(calls.tokens, []);
  assert.deepStrictEqual(calls.bases, []);
});
