'use strict';
// The panel host (design 530, "The panel tab"): rows to the page, clicks to hand-off and merger.
const test = require('node:test'); const assert = require('node:assert');
const { install } = require('./vscodeStub');
const { createTracker } = require('../src/tracker');

const pr = (n, o = {}) => ({
  id: `PR_${n}`, url: `https://github.com/acme/widgets/pull/${n}`, number: n, title: `Change ${n}`, repo: 'acme/widgets',
  account: 'octo-dev', isDraft: false, updatedAt: `2026-01-0${n}T00:00:00Z`, headOid: `head${n}`,
  mergeable: 'MERGEABLE', mergeState: 'CLEAN', reviewDecision: null,
  checks: [{ name: 'test', state: 'success' }], reviews: [], unresolvedThreads: 0,
  mergeMethods: { squash: true, merge: true, rebase: true }, ...o,
});
const blocked = { mergeState: 'BLOCKED' };
const MINA = { kind: 'user', id: 'mina-dev', name: 'Mina Park' }, PLATFORM = { kind: 'team', id: 'platform', name: 'Platform' };

/** Asking for a review, faked: what the page asked of it is in `asks`; `busy` is what a row says meanwhile, by url. */
function fakeReviewers() {
  const asks = [], busy = {};
  return {
    asks, busy,
    offers: async (url) => { asks.push(['offers', url]); return [MINA, PLATFORM]; },
    find: async (url, text) => { asks.push(['find', url, text]); return { list: [MINA], more: 3, error: null }; },
    ask: async (url, key) => { asks.push(['ask', url, key]); return 'done'; },
    takeBack: async (url, key) => { asks.push(['takeBack', url, key]); return 'done'; },
    busyText: (url) => busy[url] || null,
  };
}

/** `openItemChat`: what the Agents part does with a PR's chat; `more`: the panel's other parameters. */
function setup(prs, { openItemChat, ...more } = {}) {
  const { vscode, ui } = install();
  delete require.cache[require.resolve('../src/panel')];
  const { PanelProvider } = require('../src/panel');
  const tracker = createTracker({ now: () => Date.parse('2026-03-01T00:00:00Z') });
  tracker.apply('octo-dev', prs);
  const sent = [], merged = [], updated = []; const busySet = new Set(), failedSet = new Set(); const kinds = new Map();
  const handoff = { send: async (p) => { sent.push(p); }, openItemChat };
  const merger = {
    merge: async (u) => { merged.push(u); }, update: async (u) => { updated.push(u); },
    busy: (u) => busySet.has(u), busyKind: (u) => (busySet.has(u) ? kinds.get(u) || 'merge' : null),
    updateFailed: (u) => failedSet.has(u),
  };
  const reviewers = fakeReviewers();
  const panel = new PanelProvider({ vscode, extensionUri: vscode.Uri.file('/ext'), tracker, handoff, merger, reviewers, ...more });
  ui.providers['kestrel.prs'] = panel;
  const view = ui.resolveView();
  view.webview._receive({ type: 'ready' });
  const last = () => view.webview.posted[view.webview.posted.length - 1];
  return { ui, tracker, view, sent, merged, updated, busySet, failedSet, kinds, panel, last, reviewers };
}
const U = (n) => `https://github.com/acme/widgets/pull/${n}`;

test('page html has a nonce script and a CSP', () => {
  const { view } = setup([pr(1)]);
  const h = view.webview.html;
  assert.match(h, /Content-Security-Policy[^>]*script-src 'nonce-[^']+'/);
  assert.match(h, /style-src vscode-resource:/);
  assert.match(h, /media\/panel\.js/);
});

test("the page may show the icon of its rows' button, which comes as data, and has the button before its own script, its looks after its own (note 224)", () => {
  const { html } = setup([pr(1)]).view.webview;
  assert.match(html, /img-src data:;/);
  assert.deepStrictEqual(html.match(/[a-zA-Z]+\.(?:css|js)(?=")/g), ['panel.css', 'rowChat.css', 'rowChat.js', 'panel.js']);
});

test('ready posts render with rows, in tracker order, and no prompt text', () => {
  const { last, tracker } = setup([pr(1, { mergeable: 'CONFLICTING' }), pr(2)]);
  const m = last();
  assert.strictEqual(m.type, 'render');
  assert.strictEqual(m.visible, true);
  assert.strictEqual(m.multiAccount, false);
  assert.deepStrictEqual(m.notes, []);
  assert.strictEqual(m.rows.length, 2);
  const r = m.rows.find((x) => x.url === U(1));
  assert.deepStrictEqual(Object.keys(r).sort(), ['account', 'actionKind', 'askText', 'asked', 'busy', 'busyText', 'canAsk', 'dot', 'error', 'extraText', 'hidden', 'highlight', 'origin', 'ready', 'ref', 'text', 'title', 'url', 'waits']);
  assert.strictEqual(r.ref, 'acme/widgets#1');
  assert.strictEqual(r.actionKind, 'prompt');
  assert.strictEqual(r.text, 'conflicts');
  assert.ok(!JSON.stringify(m).includes('resolve the merge conflicts'));
  assert.strictEqual(m.rows.find((x) => x.url === U(2)).actionKind, 'merge');
  assert.strictEqual(tracker.rows().length, 2);
});

test('multiAccount when rows span accounts', () => {
  const { tracker, last } = setup([pr(1)]);
  tracker.apply('octo-work', [pr(2, { account: 'octo-work' })]);
  assert.strictEqual(last().multiAccount, true);
});

test('badge value and tooltip, cleared at zero', () => {
  const { view, tracker } = setup([pr(1, { mergeable: 'CONFLICTING' }), pr(2)]);
  assert.deepStrictEqual(view.badge, { value: 2, tooltip: '2 PRs need you' });
  tracker.apply('octo-dev', [pr(1, { mergeable: 'CONFLICTING' })]);
  assert.deepStrictEqual(view.badge, { value: 1, tooltip: '1 PR needs you' });
  tracker.apply('octo-dev', [pr(3, { isDraft: true })]);
  assert.deepStrictEqual(view.badge, { value: 0, tooltip: '' });
  assert.strictEqual(view.shownBadge, 0);
});

// The 0.1.10 report: the tab said 1 while the list was empty and offered "Show 2 hidden". VS Code's webview view
// ignores badge = undefined, so the last number stayed on the tab once nothing was left to count.
test('hiding the last PR that needs you clears the number on the tab', () => {
  const { view, tracker, last } = setup([pr(1), pr(2, { mergeable: 'CONFLICTING' })]);
  tracker.hide(U(1));
  assert.strictEqual(view.shownBadge, 1);
  view.webview._receive({ type: 'hide', url: U(2) });
  assert.deepStrictEqual(last().rows.map((r) => r.hidden), [true, true]);
  assert.strictEqual(view.shownBadge, 0);
});

test('action on a prompt row hands off that row\'s prompt', () => {
  const { view, sent, merged } = setup([pr(1, { mergeable: 'CONFLICTING' })]);
  view.webview._receive({ type: 'action', url: U(1) });
  assert.deepStrictEqual(sent, [`resolve the merge conflicts on PR acme/widgets#1 (${U(1)})`]);
  assert.deepStrictEqual(merged, []);
});

test('action on a merge row calls the merger', () => {
  const { view, sent, merged } = setup([pr(1)]);
  view.webview._receive({ type: 'action', url: U(1) });
  assert.deepStrictEqual(merged, [U(1)]);
  assert.deepStrictEqual(sent, []);
});

test('action on an open row opens the PR', () => {
  const { view, ui } = setup([pr(1, blocked)]);
  view.webview._receive({ type: 'action', url: U(1) });
  assert.deepStrictEqual(ui.opened, [U(1)]);
});

test('extra hands off the extra prompt; open opens; seen marks seen', () => {
  const { view, sent, ui, tracker, last } = setup([pr(1, { unresolvedThreads: 2 })]);
  const row = tracker.rows()[0];
  assert.strictEqual(last().rows[0].extraText, '2 unresolved comments');
  view.webview._receive({ type: 'extra', url: U(1) });
  assert.deepStrictEqual(sent, [row.state.extra.prompt]);
  assert.strictEqual(sent[0], `check the unresolved review comments on PR acme/widgets#1 (${U(1)})`);
  view.webview._receive({ type: 'open', url: U(1) });
  assert.deepStrictEqual(ui.opened, [U(1)]);
  tracker.apply('octo-dev', [pr(1)]);
  tracker.apply('octo-dev', [pr(1, { mergeable: 'CONFLICTING' })]);
  assert.strictEqual(tracker.rows()[0].highlight, true);
  view.webview._receive({ type: 'seen', url: U(1) });
  assert.strictEqual(tracker.rows()[0].highlight, false);
});

test('unknown urls and messages are ignored', () => {
  const { view, sent, merged, ui } = setup([pr(1)]);
  for (const t of ['action', 'extra', 'open', 'seen']) view.webview._receive({ type: t, url: 'https://x/y' });
  view.webview._receive(null); view.webview._receive({ type: 'bogus' });
  assert.deepStrictEqual([sent, merged, ui.opened], [[], [], []]);
});

test('re-renders on tracker change', () => {
  const { view, tracker } = setup([pr(1)]);
  const n = view.webview.posted.length;
  tracker.apply('octo-dev', [pr(1), pr(2)]);
  assert.ok(view.webview.posted.length > n);
  assert.strictEqual(view.webview.posted[view.webview.posted.length - 1].rows.length, 2);
});

test('re-renders on visibility change, with visible', () => {
  const { view, last } = setup([pr(1)]);
  view._setVisible(false);
  assert.strictEqual(last().visible, false);
  view._setVisible(true);
  assert.strictEqual(last().visible, true);
});

test('render() reflects merger busy', () => {
  const { busySet, panel, last } = setup([pr(1)]);
  assert.strictEqual(last().rows[0].busy, false);
  busySet.add(U(1));
  panel.render();
  assert.strictEqual(last().rows[0].busy, true);
});

test('render() before a view exists does nothing', () => {
  const { vscode } = install();
  delete require.cache[require.resolve('../src/panel')];
  const { PanelProvider } = require('../src/panel');
  const tracker = createTracker({ now: () => 0 });
  new PanelProvider({ vscode, extensionUri: vscode.Uri.file('/ext'), tracker, handoff: {}, merger: {} }).render();
});

test('hide and unhide messages call the tracker; rows carry hidden', () => {
  const { view, tracker, last } = setup([pr(1), pr(2)]);
  view.webview._receive({ type: 'hide', url: U(1) });
  assert.deepStrictEqual(tracker.hiddenUrls(), [U(1)]);
  assert.strictEqual(last().rows.find((x) => x.url === U(1)).hidden, true);
  assert.strictEqual(last().rows.find((x) => x.url === U(2)).hidden, false);
  assert.strictEqual(view.badge.value, 1);
  view.webview._receive({ type: 'unhide', url: U(1) });
  assert.deepStrictEqual(tracker.hiddenUrls(), []);
  assert.strictEqual(last().rows.find((x) => x.url === U(1)).hidden, false);
});

test('update branch updates in place; after a refusal it hands the agent the prompt', () => {
  const { view, updated, sent, failedSet, panel, last } = setup([pr(1, { mergeState: 'BEHIND' })]);
  const r = last().rows[0];
  assert.strictEqual(r.actionKind, 'update');
  assert.strictEqual(r.text, 'update branch');
  view.webview._receive({ type: 'action', url: U(1) });
  assert.deepStrictEqual(updated, [U(1)]);
  assert.deepStrictEqual(sent, []);
  failedSet.add(U(1));
  panel.render();
  const f = last().rows[0];
  assert.strictEqual(f.actionKind, 'prompt');
  assert.strictEqual(f.text, 'update branch: ask agent');
  view.webview._receive({ type: 'action', url: U(1) });
  assert.deepStrictEqual(updated, [U(1)]);
  assert.deepStrictEqual(sent, ['update PR acme/widgets#1 with its base branch (https://github.com/acme/widgets/pull/1)']);
});

test('act does what the page\'s link does', async () => {
  const { sent, merged, updated, failedSet, ui, panel } = setup([pr(1), pr(2, { mergeable: 'CONFLICTING' }), pr(3, { mergeState: 'BEHIND' }), pr(4, blocked), pr(5, { unresolvedThreads: 2 })]);
  assert.strictEqual(await panel.act(U(1), 'action'), true);
  assert.deepStrictEqual(merged, [U(1)]);
  assert.strictEqual(await panel.act(U(2), 'action'), true);
  assert.deepStrictEqual(sent, [`resolve the merge conflicts on PR acme/widgets#2 (${U(2)})`]);
  assert.strictEqual(await panel.act(U(3), 'action'), true);
  assert.deepStrictEqual(updated, [U(3)]);
  failedSet.add(U(3));
  assert.strictEqual(await panel.act(U(3), 'action'), true);
  assert.deepStrictEqual(updated, [U(3)], 'a failed update is not tried again');
  assert.strictEqual(sent[1], `update PR acme/widgets#3 with its base branch (${U(3)})`);
  assert.strictEqual(await panel.act(U(4), 'action'), true);
  assert.deepStrictEqual(ui.opened, [U(4)]);
  assert.strictEqual(await panel.act(U(5), 'extra'), true);
  assert.strictEqual(sent[2], `check the unresolved review comments on PR acme/widgets#5 (${U(5)})`);
  assert.strictEqual(await panel.act(U(1), 'extra'), false, 'no second link');
  assert.strictEqual(await panel.act(U(1), 'open'), false);
  assert.strictEqual(await panel.act(U(9), 'action'), false, 'not a row');
  assert.deepStrictEqual(merged, [U(1)]);
});

test('busy text names what is in flight', () => {
  const { busySet, kinds, panel, last } = setup([pr(1, { mergeState: 'BEHIND' }), pr(2)]);
  assert.strictEqual(last().rows[0].busyText, null);
  busySet.add(U(1)); kinds.set(U(1), 'update'); busySet.add(U(2));
  panel.render();
  const by = (n) => last().rows.find((x) => x.url === U(n));
  assert.strictEqual(by(1).busyText, 'updating…');
  assert.strictEqual(by(2).busyText, 'merging…');
});

test('rows carry ready and where the PR was made; with no repo tab a click opens the chat, else GitHub', async () => {
  const { vscode, ui } = install();
  delete require.cache[require.resolve('../src/panel')];
  const { PanelProvider } = require('../src/panel');
  const tracker = createTracker({ now: () => Date.parse('2026-03-01T00:00:00Z') });
  const record = { host: 'desktop', session: 'sess-rec-1', cwd: '/home/dev/widgets', transcript: '/t/rec.jsonl', at: '2026-03-01T00:00:00.000Z' };
  tracker.apply('octo-dev', [pr(1, { origin: record }), pr(2, blocked), pr(3)]);
  const local = new Map([[U(3), { session: 'sess-loc-3', cwd: '/w3', transcript: '/t/loc.jsonl', host: 'devbox' }]]);
  const wanted = [], opened = [];
  const origins = { want: (urls) => { wanted.push(...urls); return Promise.resolve(); }, get: (u) => local.get(u) || null };
  let answer = { result: 'opened' };
  const handoff = { send: async () => {}, openItemChat: async (spec) => { opened.push(spec); return answer; } };
  const merger = { merge: async () => {}, update: async () => {}, busy: () => false, busyKind: () => null, updateFailed: () => false };
  const panel = new PanelProvider({ vscode, extensionUri: vscode.Uri.file('/ext'), tracker, handoff, merger, origins, reviewers: fakeReviewers() });
  ui.providers['kestrel.prs'] = panel;
  const view = ui.resolveView();
  view.webview._receive({ type: 'ready' });
  const m = view.webview.posted[view.webview.posted.length - 1];
  const by = (n) => m.rows.find((x) => x.url === U(n));
  assert.strictEqual(by(1).ready, true);
  assert.strictEqual(by(2).ready, false);
  assert.deepStrictEqual(by(1).origin, ['Made on desktop · Claude session sess-rec · /home/dev/widgets', 'Transcript: /t/rec.jsonl', 'Recorded 2026-03-01 00:00 UTC']);
  assert.deepStrictEqual(by(3).origin, ['Found on this machine (devbox) · Claude session sess-loc · /w3', 'Transcript: /t/loc.jsonl']);
  assert.deepStrictEqual(by(2).origin, ['No Claude chat found for this PR (no record on the PR, none on this machine).']);
  assert.deepStrictEqual([...new Set(wanted)].sort(), [U(2), U(3)].sort(), 'only PRs with no record are looked up locally');

  view.webview._receive({ type: 'pull', url: U(1) });
  await new Promise((r) => setImmediate(r));
  assert.deepStrictEqual(opened[0], {
    key: 'pr:acme/widgets#1', name: 'PR-1', tooltip: 'acme/widgets#1 Change 1',
    about: 'This chat is about acme/widgets#1 Change 1.',
    pr: { url: U(1), session: 'sess-rec-1', cwd: '/home/dev/widgets', transcript: '/t/rec.jsonl' },
  });
  assert.deepStrictEqual(ui.opened, [], 'the chat opened: no browser');
  answer = { result: 'none' };
  view.webview._receive({ type: 'pull', url: U(2) });
  await new Promise((r) => setImmediate(r));
  assert.deepStrictEqual(opened[1].pr, { url: U(2) });
  assert.strictEqual(ui.opened.length, 1, 'no chat: GitHub instead');
  assert.deepStrictEqual(ui.infos, [], 'opened or none: no message');

  // in another window, being opened there, or in front already, where nothing changes on screen: said in a message, with
  // no browser
  for (const [a, text] of [[{ result: 'elsewhere', window: 'acme' }, 'Its chat is open in the acme window.'], [{ result: 'pending', window: 'acme' }, 'Its chat is being opened in the acme window.'],
    [{ result: 'elsewhere' }, 'Its chat is open in another window.'], [{ result: 'pending', window: '' }, 'Its chat is being opened in another window.'],
    [{ result: 'opened', inFront: 'Token cache' }, 'Its chat is "Token cache", already in front.']]) {
    answer = a; ui.infos.length = 0;
    view.webview._receive({ type: 'pull', url: U(1) });
    await new Promise((r) => setImmediate(r));
    assert.deepStrictEqual([ui.infos, ui.opened.length], [[text], 1], JSON.stringify(a));
  }
  // in front, by no name: nothing to say
  answer = { result: 'opened', inFront: true }; ui.infos.length = 0;
  view.webview._receive({ type: 'pull', url: U(1) });
  await new Promise((r) => setImmediate(r));
  assert.deepStrictEqual([ui.infos, ui.opened.length], [[], 1]);
});

// A row's button for the PR's Claude chat (note 224, "From a row of a side bar")
const settled = () => new Promise((r) => { setImmediate(r); });
const chatLines = (view) => view.webview.posted.filter((m) => m.type === 'claudeChatNote').map((m) => [m.row, m.text]);

test("a row's button opens the PR's chat as its page's does, and no page: what there is to say goes under the row, in no message", async () => {
  const specs = []; let answer = { result: 'opened' };
  const origins = { want: () => {}, get: (u) => (u === U(2) ? { session: 'sess-2', cwd: '/w', transcript: '/t.jsonl' } : null) };
  const { ui, view } = setup([pr(1), pr(2)], { origins, openItemChat: async (spec) => { specs.push(spec); return answer; } });
  const ask = async (n) => { view.webview._receive({ type: 'claudeChat', row: U(n), url: U(n) }); await settled(); return chatLines(view).at(-1); };
  ui.executed.length = 0;
  assert.deepStrictEqual(await ask(2), [U(2), ''], 'it opened here: nothing to say');
  assert.deepStrictEqual(ui.executed, [], "the PR's page stays as it is");
  view.webview._receive({ type: 'pull', url: U(2) }); await settled();
  assert.strictEqual(specs[0].pr.session, 'sess-2');
  assert.deepStrictEqual(specs[0], specs[1], 'as a click on the row opens it with no repo tab');
  for (const [a, text] of [[{ result: 'elsewhere', window: 'acme' }, 'Its chat is open in the acme window.'], [{ result: 'pending' }, 'Its chat is being opened in another window.'],
    [{ result: 'opened', inFront: 'Token cache' }, 'Its chat is "Token cache", already in front.'], [{ result: 'none' }, "Couldn't open its chat; see the Agents output."]]) {
    answer = a;
    assert.deepStrictEqual(await ask(1), [U(1), text]);
  }
  assert.deepStrictEqual([ui.infos, ui.opened], [[], []], 'nor the PR on GitHub');
});

test('the line says so while the chat that made the PR is looked for, once that takes half a second', async (t) => {
  let found; const { view } = setup([pr(1)], { openItemChat: () => new Promise((r) => { found = r; }) });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ask = () => view.webview._receive({ type: 'claudeChat', row: U(1), url: U(1) });
  ask(); t.mock.timers.tick(499); found({ result: 'opened' }); await null; await null; await null;
  t.mock.timers.tick(1000);
  assert.deepStrictEqual(chatLines(view), [[U(1), '']], 'found by then');
  ask(); t.mock.timers.tick(500);
  assert.deepStrictEqual(chatLines(view).slice(1), [[U(1), 'Looking for its chat…']]);
  found({ result: 'opened' }); await null; await null; await null;
  assert.deepStrictEqual(chatLines(view).slice(2), [[U(1), '']]);
});

test('a row\'s detail lines go in its tooltip, before where it was made', () => {
  const { last } = setup([pr(1, { mergeState: 'BLOCKED', reviewDecision: 'REVIEW_REQUIRED' })]);
  assert.deepStrictEqual(last().rows[0].origin.slice(0, 1), ['A review is required before merging.']);
});


function chatSetup(rows, { openAnswer = 'tab', perch = true } = {}) {
  const { vscode, ui } = install();
  delete require.cache[require.resolve('../src/panel')];
  const { PanelProvider } = require('../src/panel');
  const tracker = createTracker({ now: () => Date.parse('2026-03-01T00:00:00Z') });
  tracker.apply('octo-dev', rows);
  const sent = [], opened = [], items = [];
  const handoff = {
    send: async (p) => { sent.push(p); },
    openSession: async (spec) => { opened.push(spec); return openAnswer; },
    canOpenSessions: async () => perch,
    openItemChat: async (spec) => { items.push(spec); return { result: openAnswer === 'none' ? 'none' : 'opened' }; },
  };
  const merger = { merge: async () => {}, update: async () => {}, busy: () => false, busyKind: () => null, updateFailed: () => false };
  const origins = { want: () => Promise.resolve(), get: () => null };
  const panel = new PanelProvider({ vscode, extensionUri: vscode.Uri.file('/ext'), tracker, handoff, merger, origins, reviewers: fakeReviewers() });
  ui.providers['kestrel.prs'] = panel;
  const view = ui.resolveView();
  view.webview._receive({ type: 'ready' });
  return { view, sent, opened, items, ui };
}
const flush3 = async () => { for (let i = 0; i < 3; i++) await new Promise((r) => setImmediate(r)); };
const CR = (url) => `check only the blocking review comments ([severe] or critical) on PR acme/widgets#1 (${url}) and fix those; leave the minor ones`;

test('a reason link puts its prompt in the PR\'s own chat', async () => {
  const record = { host: 'desktop', session: 'sess-rec-1', cwd: '/w', transcript: '/t/rec.jsonl', at: null };
  const { view, sent, opened } = chatSetup([pr(1, { reviewDecision: 'CHANGES_REQUESTED', origin: record })]);
  view.webview._receive({ type: 'action', url: U(1) });
  await flush3();
  assert.deepStrictEqual(opened, [{ url: U(1), session: 'sess-rec-1', cwd: '/w', transcript: '/t/rec.jsonl', fill: CR(U(1)) }]);
  assert.deepStrictEqual(sent, [], 'not the last tab');
});

test('no chat here: the last tab, with a note saying where the chat is', async () => {
  const record = { host: 'desktop', session: 'sess-rec-1abcdef', cwd: '/w', transcript: '/t/rec.jsonl', at: null };
  const a = chatSetup([pr(1, { reviewDecision: 'CHANGES_REQUESTED', origin: record })], { openAnswer: 'none' });
  a.view.webview._receive({ type: 'action', url: U(1) });
  await flush3();
  assert.deepStrictEqual(a.sent, [`This PR was made on desktop (Claude session sess-rec); its chat isn't on this machine. ${CR(U(1))}`]);
  // a public repository's record has no machine
  const open = chatSetup([pr(1, { reviewDecision: 'CHANGES_REQUESTED', origin: { ...record, host: null, cwd: null, transcript: null } })], { openAnswer: 'none' });
  open.view.webview._receive({ type: 'action', url: U(1) });
  await flush3();
  assert.deepStrictEqual(open.sent, [`This PR was made on an unnamed machine (Claude session sess-rec); its chat isn't on this machine. ${CR(U(1))}`]);
  const b = chatSetup([pr(1, { reviewDecision: 'CHANGES_REQUESTED' })], { openAnswer: 'none' });
  b.view.webview._receive({ type: 'action', url: U(1) });
  await flush3();
  assert.deepStrictEqual(b.sent, [`No Claude chat for this PR was found on this machine. ${CR(U(1))}`]);
});

test('without perch\'s session commands, the prompt goes as before, with no note', async () => {
  const { view, sent, opened } = chatSetup([pr(1, { reviewDecision: 'CHANGES_REQUESTED' })], { perch: false });
  view.webview._receive({ type: 'action', url: U(1) });
  await flush3();
  assert.deepStrictEqual(opened, []);
  assert.deepStrictEqual(sent, [CR(U(1))]);
});

test('the extra link goes to the PR\'s chat too', async () => {
  const { view, opened } = chatSetup([pr(1, { unresolvedThreads: 2 })]);
  view.webview._receive({ type: 'extra', url: U(1) });
  await flush3();
  assert.strictEqual(opened[0].fill, 'check the unresolved review comments on PR acme/widgets#1 (https://github.com/acme/widgets/pull/1)');
});

const SHOW = 'gannet.openRepoPanel';

test('a line click opens the PR in its repo\'s tab', async () => {
  const { view, opened, ui } = chatSetup([pr(1)]);
  const asked = [];
  ui.extraHandlers[SHOW] = async (spec) => { asked.push(spec); return 'shown'; };
  view.webview._receive({ type: 'pull', url: U(1) });
  await flush3();
  assert.deepStrictEqual(asked, [{ repo: 'acme/widgets', number: 1, account: 'octo-dev' }]);
  assert.deepStrictEqual(opened, [], 'not the chat');
  assert.deepStrictEqual(ui.opened, [], 'not the browser');
});

test('with the Repos part not there, failing, or not showing the tab, the click does what it did', async () => {
  for (const handler of [null, async () => { throw new Error('command failed'); }, async () => undefined, async () => 'none']) {
    const a = chatSetup([pr(1)], { openAnswer: 'none' });
    if (handler) a.ui.extraHandlers[SHOW] = handler;
    a.view.webview._receive({ type: 'pull', url: U(1) });
    await flush3();
    assert.deepStrictEqual(a.items.map((i) => i.pr), [{ url: U(1) }], 'the chat is looked for');
    assert.deepStrictEqual(a.ui.opened, [U(1)], 'no chat: GitHub');
    const b = chatSetup([pr(1)], { openAnswer: 'tab' });
    if (handler) b.ui.extraHandlers[SHOW] = handler;
    b.view.webview._receive({ type: 'pull', url: U(1) });
    await flush3();
    assert.deepStrictEqual(b.items.map((i) => i.pr), [{ url: U(1) }]);
    assert.deepStrictEqual(b.ui.opened, [], 'the chat opened: no browser');
  }
});

test('a Repos part switched off after the window started', async () => {
  const { view, items, ui } = chatSetup([pr(1)]);
  ui.extraHandlers[SHOW] = async () => 'shown';
  view.webview._receive({ type: 'pull', url: U(1) });
  await flush3();
  assert.deepStrictEqual(items, []);
  delete ui.extraHandlers[SHOW];
  view.webview._receive({ type: 'pull', url: U(1) });
  await flush3();
  assert.deepStrictEqual(items.map((i) => i.pr), [{ url: U(1) }], 'asked at the click, not from a list read once');
});

// Asking for a review (design 530, "Asking for a review").
const needsReview = { mergeState: 'BLOCKED', reviewDecision: 'REVIEW_REQUIRED', canAsk: true, asked: [] };
const FOCUS = 'kestrel.prs.focus';
/** What the page was sent of one type, in order. */
const got = (view, type) => view.webview.posted.filter((m) => m.type === type);

test('a row says who is asked, whether he may ask, and what is being asked now', () => {
  const { last, reviewers, panel } = setup([pr(1, { ...needsReview, asked: [MINA, PLATFORM] }), pr(2, { canAsk: true }), pr(3)]);
  const by = (n) => last().rows.find((x) => x.url === U(n));
  const part = (n) => { const { canAsk, asked, waits, askText } = by(n); return { canAsk, asked, waits, askText }; };
  assert.deepStrictEqual(part(1), {
    canAsk: true, waits: true, askText: null,
    asked: [{ key: 'user:mina-dev', label: 'Mina Park', title: 'mina-dev' }, { key: 'team:platform', label: 'Platform', title: 'The team platform' }],
  });
  assert.deepStrictEqual([by(1).text, by(1).actionKind], ['waiting for Mina Park and Platform', 'ask']);
  assert.deepStrictEqual(part(2), { canAsk: true, waits: false, askText: null, asked: [] });
  assert.deepStrictEqual(part(3), { canAsk: false, waits: false, askText: null, asked: [] });
  reviewers.busy[U(2)] = 'asking Mina Park…';
  panel.render();
  assert.deepStrictEqual([by(1).askText, by(2).askText], [null, 'asking Mina Park…']);
});

test('the page asks whom to offer, searches, asks and takes back; each answer says for which PR', async () => {
  const { view, reviewers } = setup([pr(1, needsReview)]);
  view.webview._receive({ type: 'askOffer', url: U(1) });
  view.webview._receive({ type: 'askFind', url: U(1), text: 'mi', n: 4 });
  view.webview._receive({ type: 'ask', url: U(1), key: 'user:mina-dev' });
  view.webview._receive({ type: 'takeBack', url: U(1), key: 'team:platform' });
  await flush3();
  assert.deepStrictEqual(reviewers.asks, [['offers', U(1)], ['find', U(1), 'mi'], ['ask', U(1), 'user:mina-dev'], ['takeBack', U(1), 'team:platform']]);
  const mina = { key: 'user:mina-dev', label: 'Mina Park', title: 'mina-dev' };
  const platform = { key: 'team:platform', label: 'Platform (team)', title: 'The team platform: everyone in it may be told' };
  assert.deepStrictEqual(got(view, 'askOffers'), [{ type: 'askOffers', url: U(1), list: [mina, platform] }]);
  assert.deepStrictEqual(got(view, 'askFound'), [{ type: 'askFound', url: U(1), n: 4, list: [mina], more: 3, error: null }]);
});

test('a message the host does not know does nothing', async () => {
  const { view, reviewers } = setup([pr(1, needsReview)]);
  view.webview._receive({ type: 'askAll', url: U(1), key: 'user:mina-dev' });
  await flush3();
  assert.deepStrictEqual(reviewers.asks, []);
});

test('an answer that comes once the view is gone goes nowhere', async () => {
  const { view, panel } = setup([pr(1, needsReview)]);
  view.webview._receive({ type: 'askOffer', url: U(1) });
  panel.view = null;
  await flush3();
  assert.deepStrictEqual(got(view, 'askOffers'), []);
});

test('"needs human review" clicked on the PR\'s page opens the line to ask on in the panel, not GitHub', async () => {
  const { view, panel, ui } = setup([pr(1, needsReview)]);
  assert.strictEqual(await panel.act(U(1), 'action'), true);
  assert.strictEqual(ui.executed.filter((c) => c[0] === FOCUS).length, 1);
  assert.deepStrictEqual([got(view, 'askOpen'), ui.opened], [[{ type: 'askOpen', url: U(1) }], []]);
});

test('with the panel behind another, the line opens when its page is there again, once', async () => {
  const { view, panel, ui } = setup([pr(1, needsReview)]);
  view._setVisible(false);   // VS Code throws a hidden view's page away
  ui.extraHandlers[FOCUS] = async () => { view._setVisible(true); };
  await panel.act(U(1), 'action');
  assert.deepStrictEqual(got(view, 'askOpen'), [], 'no page yet to hear it');
  view.webview.posted.length = 0;
  view.webview._receive({ type: 'ready' });
  assert.deepStrictEqual(view.webview.posted.map((m) => m.type), ['render', 'askOpen'], 'after the rows');
  view.webview._receive({ type: 'ready' });
  assert.strictEqual(got(view, 'askOpen').length, 1);
});

test('a view made anew, as when it is moved, and one never shown before: the line waits for the page', async () => {
  const { panel, ui } = setup([pr(1, needsReview)]);
  const moved = ui.resolveView();
  await panel.act(U(1), 'action');
  assert.deepStrictEqual(got(moved, 'askOpen'), [], 'the page that was ready is another one');
  moved.webview._receive({ type: 'ready' });
  assert.deepStrictEqual(got(moved, 'askOpen'), [{ type: 'askOpen', url: U(1) }]);
  const { vscode, tracker, handoff, merger, reviewers } = panel;
  const first = new panel.constructor({ vscode, extensionUri: vscode.Uri.file('/ext'), tracker, handoff, merger, reviewers });
  ui.providers['kestrel.prs'] = first;
  await first.act(U(1), 'action');
  const view = ui.resolveView();
  view.webview._receive({ type: 'ready' });
  assert.deepStrictEqual(got(view, 'askOpen'), [{ type: 'askOpen', url: U(1) }]);
});

test('a line that did not come to open does not open later by itself', async () => {
  const { view, panel, ui } = setup([pr(1, needsReview)]);
  view._setVisible(false);
  ui.extraHandlers[FOCUS] = async () => { throw new Error('no such command'); };
  await assert.rejects(panel.act(U(1), 'action'));
  view._setVisible(true); view.webview._receive({ type: 'ready' });
  assert.deepStrictEqual(got(view, 'askOpen'), [], 'the panel could not be shown then');
  view._setVisible(false);
  ui.extraHandlers[FOCUS] = async () => { view._setVisible(true); };
  await panel.act(U(1), 'action');
  view._setVisible(false); view._setVisible(true); view.webview._receive({ type: 'ready' });
  assert.deepStrictEqual(got(view, 'askOpen'), [], 'he hid it before its page was there');
});
