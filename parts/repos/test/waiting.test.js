'use strict';
// Needs you and Review requests above Workspaces (note 512): what the host keeps of the PRs part's answer, and what the
// page draws and does.
const assert = require('assert');
const { createWaiting, badgeOf } = require('../src/waiting.js');
const { fakeVscode } = require('./stubs.js');
const { Services } = require('../../../src/services');
const { SPLASH, CUBE, offering } = require('../../../test/chatIconOffer');
const W = require('../media/waiting.js');
const { GannetSidebar } = require('../src/sidebar.js');

const NOW = Date.parse('2026-03-10T00:00:00Z');
const pr = (number, more = {}) => ({ url: `https://github.com/acme/widgets/pull/${number}`, repo: 'acme/widgets', number, title: `Change ${number}`, author: 'Ben Doe', account: 'octo-dev', isDraft: false, at: '2026-03-08T00:00:00Z', ...more });
const need = (number, more = {}) => pr(number, { why: 'asks your review', dot: 'ask', mark: `m${number}`, ...more });
const viewOf = (more = {}) => ({ signedIn: true, checked: true, needsYou: [], notes: [], ...more, requests: { you: [], teams: [], bots: [], more: 0, ...more.requests } });

/** The host's part, with a fake PRs part: `answer` is what kestrel.waiting gives (an Error: thrown). */
function host() {
  const h = { vscode: fakeVscode(), posted: [], badge: {}, on: true, answer: viewOf(), ran: [], panel: 'shown', chat: { result: 'opened' } };
  h.vscode.commands.executeCommand = async (id, ...args) => {
    h.ran.push([id, ...args]);
    const v = id === 'kestrel.waiting' ? h.answer : id === 'gannet.openRepoPanel' ? h.panel : id === 'kestrel.openPullChat' ? h.chat : undefined;
    const got = typeof v === 'function' ? await v() : v;
    if (got instanceof Error) throw got;
    return got;
  };
  h.waiting = createWaiting({ vscode: h.vscode, isOn: () => h.on, badge: h.badge, post: (m) => h.posted.push(m), copyOf: (repo) => (repo === 'acme/widgets' ? '/git/widgets' : undefined), lookingMs: 20 });
  return h;
}
const last = (h) => h.posted.at(-1);

(async () => {
  // the badge
  assert.strictEqual(badgeOf([]), undefined);
  assert.deepStrictEqual(badgeOf([need(1)]), { value: 1, tooltip: '1 PR needs you: acme/widgets#1 Change 1' });
  assert.deepStrictEqual(badgeOf([need(1), need(2)]).tooltip, '2 PRs need you: acme/widgets#1 Change 1; acme/widgets#2 Change 2');
  const seven = badgeOf([1, 2, 3, 4, 5, 6, 7].map((n) => need(n)));
  assert.ok(seven.value === 7 && seven.tooltip.endsWith('acme/widgets#5 Change 5; and 2 more'));
  assert.ok(!badgeOf([1, 2, 3, 4, 5].map((n) => need(n))).tooltip.includes('more'));

  // asked: the view to the page, the count on the cat
  {
    const h = host();
    h.answer = viewOf({ needsYou: [need(1)], requests: { teams: [pr(2)] } });
    await h.waiting.ask();
    assert.deepStrictEqual(last(h), { type: 'waiting', view: h.answer });
    assert.strictEqual(h.badge.badge.value, 1);
    h.waiting.tell();
    assert.strictEqual(h.posted.length, 2, 'a page drawn again is told what is known, without asking');
    assert.strictEqual(h.ran.length, 1);
    // signed out, no answer, an answer that isn't one, and a part that isn't running: neither folder, and no count
    for (const answer of [viewOf({ signedIn: false, needsYou: [need(1)] }), undefined, { signedIn: true }, { signedIn: true, needsYou: [] }, new Error('no such command')]) {
      h.answer = viewOf({ needsYou: [need(1)] });
      await h.waiting.ask();
      h.answer = answer;
      await h.waiting.ask();
      assert.deepStrictEqual([last(h).view, h.badge.badge], [null, undefined]);
    }
    // switched off: it isn't even asked, though it may still answer
    h.answer = viewOf({ needsYou: [need(1)] });
    h.on = false; h.ran.length = 0;
    await h.waiting.ask();
    assert.deepStrictEqual([last(h).view, h.badge.badge, h.ran], [null, undefined, []]);
  }
  // an older answer coming late is dropped
  {
    const h = host();
    let late;
    h.answer = () => new Promise((r) => { late = r; });
    const first = h.waiting.ask();
    h.answer = viewOf({ needsYou: [need(2)] });
    await h.waiting.ask();
    late(viewOf({ needsYou: [need(1)] }));
    await first;
    assert.deepStrictEqual(h.posted.map((m) => m.view.needsYou[0].number), [2]);
  }
  // a row of any list opens in its repo's tab; one the tab won't show, on GitHub; one in no list, nowhere
  {
    const h = host();
    await h.waiting.open(pr(1).url);
    assert.deepStrictEqual(h.ran, [], 'nothing known yet');
    h.answer = viewOf({ needsYou: [need(1)], requests: { you: [pr(2)], teams: [pr(3), pr(4, { account: 'octo-work' })], bots: [pr(5)] } });
    await h.waiting.ask();
    h.ran.length = 0;
    for (const n of [1, 2, 3, 4, 5, 6]) await h.waiting.open(pr(n).url);
    assert.deepStrictEqual(h.ran, [1, 2, 3, 4, 5].map((n) => ['gannet.openRepoPanel', { repo: 'acme/widgets', number: n, account: n === 4 ? 'octo-work' : 'octo-dev' }]));
    const opened = h.vscode._rec.opened;
    assert.strictEqual(opened.length, 0);
    for (const panel of [undefined, new Error('no')]) { h.panel = panel; await h.waiting.open(pr(3).url); }
    assert.deepStrictEqual(opened.map(String), [String(h.vscode.Uri.parse(pr(3).url)), String(h.vscode.Uri.parse(pr(3).url))]);
    await h.waiting.openMore();
    assert.strictEqual(String(opened[2]), String(h.vscode.Uri.parse('https://github.com/pulls/review-requested')));
    // Clear: what the row showed, then asked again
    h.ran.length = 0;
    await h.waiting.clear(pr(1).url, 'm1');
    assert.deepStrictEqual(h.ran, [['kestrel.clearWaiting', { url: pr(1).url, mark: 'm1' }], ['kestrel.waiting']]);
    await h.waiting.clear(1, 'm1'); await h.waiting.clear(pr(1).url);
    assert.strictEqual(h.ran.length, 2);
  }
  // the button on a row opens its PR's Claude chat as its repo's tab does (note 224, "From a row of a side bar"), through
  // the PRs part: a new one in the repo's copy here. That part knows little of a PR it lists for a review, so it is told
  // the title, and that the PR is another's: no chat here made it
  {
    const h = host(), said = [], say = (text) => said.push(text);
    await h.waiting.openChat(pr(1).url, say);
    assert.deepStrictEqual([h.ran, said], [[], []], 'nothing known yet');
    h.answer = viewOf({ needsYou: [need(1, { author: null })], requests: { you: [pr(2)], teams: [pr(3, { repo: 'acme/tools' })], bots: [pr(4)] } });
    await h.waiting.ask();
    h.ran.length = 0;
    for (const n of [1, 2, 3, 4, 5]) await h.waiting.openChat(pr(n).url, say);
    const asked = (number, mine, more = { dir: '/git/widgets' }) => ['kestrel.openPullChat', { repo: 'acme/widgets', number, title: `Change ${number}`, mine, dir: undefined, ...more }];
    assert.deepStrictEqual(h.ran, [asked(1, true), asked(2, false), asked(3, false, { repo: 'acme/tools' }), asked(4, false)], 'one in no list, none');
    assert.deepStrictEqual(said, ['', '', '', ''], 'opened: nothing to say, and what was said under that row goes');
    // what the screen doesn't show is said, in the words the repo's tab has; a PRs part that isn't running too
    const words = async (chat) => { h.chat = chat; said.length = 0; await h.waiting.openChat(pr(1).url, say); return said.slice(); };
    for (const [chat, text] of [[{ result: 'elsewhere', window: 'acme' }, 'Its chat is open in the acme window.'], [{ result: 'pending' }, 'Its chat is being opened in another window.'],
      [{ result: 'opened', inFront: 'Token cache' }, 'Its chat is "Token cache", already in front.'],
      ...[{ result: 'none' }, undefined, new Error('no such command')].map((none) => [none, "Couldn't open its chat; see the Agents output."])]) assert.deepStrictEqual(await words(chat), [text], text);
    // slow to come, as the first search for the chat that made a PR of his is: that it is looked for
    let answer;
    const slow = words(() => new Promise((r) => { answer = r; }));
    assert.deepStrictEqual(said, [], 'not at once');
    for (let i = 0; i < 200 && !said.length; i++) await new Promise((r) => setTimeout(r, 5));
    assert.deepStrictEqual(said, ['Looking for its chat…']);
    answer({ result: 'created' });
    assert.deepStrictEqual(await slow, ['Looking for its chat…', '']);
    await words({ result: 'created' });
    await new Promise((r) => setTimeout(r, 60));
    assert.deepStrictEqual(said, [''], 'nor after an answer that came at once');
    const soon = () => new Promise((r) => { setTimeout(() => r({ result: 'created' }), 5); });
    assert.deepStrictEqual(await words(soon), [''], 'nor for one that takes a moment: the words would only flicker');
  }
  // the page's messages reach it through the sidebar, and a page made is told what is known
  {
    const vscode = fakeVscode(), heard = [];
    const tree = { onDidChangeTreeData() {}, roots: async () => [], children: async () => [] };
    const sidebar = new GannetSidebar({ vscode, tree, workspaces: { list: () => [] }, home: '/h', extensionUri: vscode.Uri.file('/ext') });
    await sidebar._handle({ type: 'waitingOpen', url: 'u' });   // before it is set: nothing
    const note = (what) => (...a) => { heard.push([what, ...a]); };
    await sidebar._handle({ type: 'claudeChat', row: 'you:u', url: 'u' });
    sidebar.waiting = { open: note('open'), clear: note('clear'), openMore: note('more'), tell: note('tell'), openChat: async (url, say) => { heard.push(['chat', url]); say('here'); } };
    await sidebar._handle({ type: 'waitingOpen', url: 'u' });
    await sidebar._handle({ type: 'waitingClear', url: 'u', mark: 'm' });
    await sidebar._handle({ type: 'waitingMore' });
    assert.deepStrictEqual(heard, [['open', 'u'], ['clear', 'u', 'm'], ['more']]);
    // the button on a row that opens its PR's chat: what there is to say goes back to the page, for that row
    const told = [];
    sidebar.post = (m) => told.push(m);
    await sidebar._handle({ type: 'claudeChat', row: 'you:u', url: 'u' });
    assert.deepStrictEqual([heard.pop(), told], [['chat', 'u'], [{ type: 'claudeChatNote', row: 'you:u', text: 'here' }]]);
    delete sidebar.post;
    sidebar.store.root = async () => null;
    sidebar.refreshWorkspaces = () => {};
    await sidebar._handle({ type: 'ready' });
    assert.deepStrictEqual(heard.at(-1), ['tell']);
    const html = require('../src/page.js').pageHtml({ cspSource: 'x', scriptUri: 'P', selectUri: 'S', boxUri: 'B', waitingUri: 'WAIT', rowChatUri: 'ROW', rowChatCssUri: 'LOOKS', nonce: 'n' });
    assert.match(html, /<\/style><link rel="stylesheet" href="LOOKS"><\/head>/, "the chat button's looks, after the page's own");
    assert.match(html, /<script nonce="n" src="ROW"><\/script><script nonce="n" src="WAIT">/);
    const script = html.indexOf('<script nonce="n" src="WAIT">'), place = html.indexOf('id="waiting" hidden');
    assert.ok(script > 0 && script < html.indexOf('src="P"'), 'let in, and loaded before the page that uses it');
    assert.ok(place > 0 && place < html.indexOf('Workspaces</div>'), 'above Workspaces, and nothing there until it is known');
    // in the page, where there is no `module`, it is window.GannetWaiting
    const win = {};
    require('vm').runInNewContext(require('fs').readFileSync(require.resolve('../media/waiting.js'), 'utf8'), { window: win });
    assert.strictEqual(typeof (win.GannetWaiting || {}).attach, 'function', 'window.GannetWaiting');
    vscode.window.registerWebviewViewProvider(GannetSidebar.viewType, sidebar);
    const made = vscode._resolveView('gannet.main').webview.html;
    for (const file of ['waiting.js', 'rowChat.js', 'rowChat.css']) assert.ok(made.includes(`/ext/media/${file}"`), file);
    sidebar.dispose();
  }
  // the rows have the button while the Agents part is there, with the icon a new chat would open with now (note 224)
  {
    const vscode = fakeVscode(), services = new Services({ log: assert.fail }), agents = offering(SPLASH);
    const tree = { onDidChangeTreeData() {}, roots: async () => [], children: async () => [] };
    const sidebar = new GannetSidebar({ vscode, tree, workspaces: { list: () => [] }, home: '/h', extensionUri: vscode.Uri.file('/ext'), services: services.forPart('repos') });
    sidebar.refreshWorkspaces = () => {}; sidebar.store.root = async () => null;
    vscode.window.registerWebviewViewProvider(GannetSidebar.viewType, sidebar);
    const view = vscode._resolveView('gannet.main');
    const told = () => view._posted.filter((m) => m.type === 'claudeChatIcon').map(({ type, ...m }) => m);
    await view._send({ type: 'ready' });
    assert.deepStrictEqual(told(), [], 'not there yet: the page starts without the button');
    const offer = services.offer('agents', 'newChatIcon', agents.value);
    agents.change(CUBE);
    await view._send({ type: 'ready' });   // a page drawn again (its view hidden and shown) knows nothing
    agents.change(null);
    offer.dispose();
    assert.deepStrictEqual(told(), [{ on: true, icon: SPLASH }, { on: true, icon: CUBE }, { on: true, icon: CUBE }, { on: true, icon: null }, { on: false, icon: null }]);
    services.offer('agents', 'newChatIcon', agents.value);
    assert.strictEqual(agents.listening.size, 1);
    sidebar.dispose();
    assert.strictEqual(agents.listening.size, 0);
  }

  // ---- the page
  const at = (ms) => W.ago(new Date(NOW - ms).toISOString(), NOW);
  const M = 60000, H = 60 * M, D = 24 * H;
  assert.deepStrictEqual([at(-D), at(M - 1), at(M), at(H - 1), at(H), at(D - 1), at(D), at(14 * D - 1), at(14 * D)], ['now', 'now', '1m', '59m', '1h', '23h', '1d', '13d', '2w']);
  assert.strictEqual(W.ago('soon', NOW), '');
  const draw = (v, folds = {}) => W.waitingHtml(v, folds, NOW);
  const titles = (html) => [...html.matchAll(/class="wtitle">([^<]*)/g)].map((m) => m[1]);
  const heads = (html) => [...html.matchAll(/data-fold="(\w+)".*?class="wname">([^<]*)<\/span>(?:<span class="wcount">(\d+))?/g)].map((m) => [m[1], m[2], m[3]]);
  assert.strictEqual(draw(null), '');
  // nothing: said, in a folder that is open
  assert.deepStrictEqual(heads(draw(viewOf())), [['requests', 'Review requests', undefined]]);
  // Needs you with none is a plain line (Sean, 2026-12-27: "need you folders on sidebars, they currently are still
  // clickable when empty. can we make it not clickable when empty?"): nothing to click, focus or fold, no arrow, and its
  // words, and what could not be read, under it also after he had folded it; his fold is kept for when it has rows
  for (const folds of [{}, { needs: false }, { needs: true }]) for (const checked of [true, false]) {
    const html = draw(viewOf({ checked, notes: ['octo-dev: HTTP 502'] }), folds), head = /^<div [^>]*>/.exec(html)[0];
    assert.ok(html.startsWith('<div class="sec wsec plain" data-vscode-context=') && html.includes("}'><span class=\"wname\">Needs you</span></div>"), html.slice(0, 300));
    assert.ok(!/role=|tabindex|aria-|data-fold|data-key/.test(head), head);
    assert.ok(html.includes(checked ? '>Nothing needs you.<' : '>Checking…<') && html.includes('octo-dev: HTTP 502'), JSON.stringify(folds));
  }
  // and it starts where Workspaces and GitHub do (Sean, 2026-12-28)
  const look = require('../src/page.js').pageHtml({ nonce: 'n' });
  assert.match(look, /\.wsec\.plain \{ cursor: default; padding-left: 8px; \}/);
  assert.match(look, /\n  \.sec \{[^}]*padding-left: 8px;/);
  assert.ok(draw(viewOf()).includes('Nothing needs you.') && !draw(viewOf()).includes('No review requests.'));
  assert.ok(draw(viewOf(), { requests: true }).includes('No review requests.'));
  const unread = draw(viewOf({ checked: false }), { requests: true });
  assert.strictEqual((unread.match(/Checking…/g) || []).length, 2);
  assert.ok(!unread.includes('Nothing needs you.') && !unread.includes('No review requests.'));
  // full: at first only Needs you is open; each folder opens and folds on its own
  const full = viewOf({ needsYou: [need(1), need(9, { author: null, why: 'CI failed: test', dot: 'red' })], notes: ['octo-dev: HTTP 502', 'two'],
    requests: { you: [pr(1)], teams: [pr(2), pr(3, { isDraft: true })], bots: [pr(4)], more: 6 } });
  assert.deepStrictEqual(titles(draw(full)), ['Change 1', 'Change 9']);
  assert.deepStrictEqual(heads(draw(full)), [['needs', 'Needs you', '2'], ['requests', 'Review requests', '10']]);
  assert.ok(draw(full).includes('octo-dev: HTTP 502') && draw(full).includes('>two<'));
  const shut = draw(full, { needs: false });
  assert.ok(!titles(shut).length && !shut.includes('HTTP 502') && shut.includes('data-fold="needs" data-key="fold:needs"') && shut.includes('aria-expanded="false" data-fold="needs"'));
  const some = draw(full, { needs: false, requests: true });
  assert.deepStrictEqual(heads(some).slice(2), [['you', 'You', '1'], ['teams', 'Your teams', '3']]);
  assert.deepStrictEqual(titles(some), ['Change 1']);
  assert.ok(some.includes('6 more on GitHub'));
  assert.deepStrictEqual(titles(draw(full, { needs: false, requests: true, you: false, teams: true })), ['Change 2', 'Change 3']);
  assert.deepStrictEqual(titles(draw(full, { needs: false, requests: true, you: false, teams: true, bots: true })), ['Change 2', 'Change 3', 'Change 4']);
  assert.ok(!draw(viewOf({ requests: { you: [pr(1)] } }), { requests: true }).includes('Your teams'), 'no empty folder');
  assert.ok(!draw(viewOf({ requests: { bots: [pr(4)] } }), { requests: true }).includes('data-fold="you"'));
  assert.ok(draw(viewOf({ requests: { bots: [pr(4)] } }), { requests: true, teams: true }).includes('Opened by bots'), 'bots alone');
  assert.ok(!draw(viewOf({ requests: { teams: [pr(4)] } }), { requests: true, teams: true }).includes('Opened by bots'));
  assert.ok(!draw(viewOf({ requests: { teams: [pr(4)] } }), { requests: true }).includes('more on GitHub'));
  // a row: why and Clear in Needs you alone; where, whose and how old; all of it escaped
  const sub = (html) => [...html.matchAll(/class="wsub">(.*?)<\/div>/g)].map((m) => m[1].replace(/<\/?(bdi|span)[^>]*>/g, ''));
  assert.deepStrictEqual(sub(draw(full)), ['asks your review · acme/widgets #1 · Ben Doe · 2d', 'CI failed: test · acme/widgets #9 · yours · 2d']);
  assert.deepStrictEqual(sub(draw(full, { needs: false, requests: true, you: false, teams: true }))[1], 'acme/widgets #3 · Ben Doe · draft · 2d');
  assert.ok(draw(full).includes('<span class="wwhy red">CI failed: test</span>') && (draw(full).match(/wclear/g) || []).length === 2);
  // on hover: when it was opened and last updated, to the minute on his own clock, with how long ago (the line has its age
  // at the end, which a narrow side bar cuts off)
  {
    const tip = (r) => draw(viewOf({ needsYou: [need(1, r)] })).match(/data-url="[^>]* title="([^"]*)"/)[1].split('\n').slice(3);
    const opened = new Date(2025, 10, 4, 14, 5).toISOString(), at = new Date(2026, 2, 8, 9, 30).toISOString();
    assert.deepStrictEqual(tip({ opened, at }).map((l) => l.replace(/ \(.*/, '')), ['Opened Nov 4, 2025, 2:05 PM', 'Updated Mar 8, 2026, 9:30 AM']);
    assert.deepStrictEqual(tip({ opened: '2025-11-04T00:00:00Z', at: '2026-03-08T00:00:00Z' }).map((l) => l.match(/\(.*/)[0]), ['(18w ago)', '(2d ago)']);
    assert.match(tip({ opened: '2026-03-10T00:00:00Z', at: '2026-03-10T00:00:00Z' })[0], /\(just now\)$/);
    assert.deepStrictEqual([tip({ at: undefined }), tip({ opened: 'x', at: '' })], [[], []], 'a time not known has no line');
    assert.match(draw(viewOf({ requests: { teams: [pr(2, { opened })] } }), { requests: true, teams: true }), /acme\/widgets #2\nOpened Nov 4, 2025/, 'in Review requests too');
  }
  assert.ok(!some.includes('wclear') && !some.includes('wwhy'));
  // the arrow of an open folder is turned, and the ✓ says what it does
  assert.deepStrictEqual([...draw(full).matchAll(/aria-expanded="(\w+)"[^]*?class="chev( open)?"/g)].map((m) => [m[1], m[2]]), [['true', ' open'], ['false', undefined]]);
  assert.strictEqual((draw(full).match(/<button [^>]*title="Clear: done, or not for me" aria-label="Clear">/g) || []).length, 2, 'the ✓s');
  // each line as it is drawn: the focus can go to it, a click on it asks for what it shows, and a right-click brings none
  // of VS Code's own menu
  {
    const unattr = (a) => a.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    const lines = [...draw(full, { requests: true, teams: true, bots: true }).matchAll(/<div ([^>]*data-key=[^>]*)>/g)].map((m) => {
      const at = Object.fromEntries([...m[1].matchAll(/([\w-]+)=(?:"([^"]*)"|'([^']*)')/g)].map((a) => [a[1], unattr(a[2] ?? a[3])]));
      const line = { at, dataset: Object.fromEntries(Object.entries(at).filter(([k]) => k.startsWith('data-')).map(([k, v]) => [k.slice(5), v])) };
      line.closest = (q) => ((q[0] === '.' ? at.class.split(' ').includes(q.slice(1)) : q.slice(1, -1) in at) ? line : null);
      return line;
    });
    assert.deepStrictEqual(lines.map(W.askedBy), [{ fold: 'needs' }, { open: need(1).url }, { open: need(9).url }, { fold: 'requests' }, { fold: 'you' }, { open: pr(1).url },
      { fold: 'teams' }, { open: pr(2).url }, { open: pr(3).url }, { fold: 'bots' }, { open: pr(4).url }, { more: true }]);
    assert.deepStrictEqual(W.askedBy({ closest: (q) => (q === '.wclear' ? {} : lines[1].closest(q)) }), { clear: { url: need(1).url, mark: 'm1' } });
    for (const { at } of lines) assert.deepStrictEqual([at.role, at.tabindex], ['button', '0'], at['data-key']);
    for (const { at } of lines.slice(0, -1)) assert.strictEqual(JSON.parse(at['data-vscode-context']).preventDefaultContextMenuItems, true, at['data-key']);
    assert.deepStrictEqual([lines[1].at.title, lines[7].at.title].map((t) => t.replace(/\nUpdated .*/, '')), ['Change 1\nasks your review\nacme/widgets #1', 'Change 2\nacme/widgets #2'], 'on hover');
    // the two headings, the folders under the second, and how far in each line stands
    assert.deepStrictEqual(lines.map(({ at }) => [at.class, at.style].filter(Boolean).join(', ')), ['sec wsec', 'wrow, padding-left: 20px', 'wrow, padding-left: 20px', 'sec wsec',
      'wfold, padding-left: 12px', 'wrow, padding-left: 32px', 'wfold, padding-left: 12px', 'wrow, padding-left: 32px', 'wrow, padding-left: 32px',
      'wfold, padding-left: 24px', 'wrow, padding-left: 44px', 'wmore']);
  }
  const nasty = '<img src=x onerror=1>"\'';
  const bad = draw(viewOf({ needsYou: [need(1, { title: nasty, author: nasty, repo: nasty, why: nasty, dot: nasty, mark: nasty, url: nasty, number: nasty })], notes: [nasty] }));
  assert.ok(!bad.includes('<img') && !bad.includes(nasty));

  // a rule switched off (note 613): Needs you's heading says how many, also over other rows and folded, and which on hover;
  // empty, its line says which
  {
    const off = { line: '1 rule off', empty: 'Nothing needs you. Switched off: reviews asked of you.', hover: 'Switched off: reviews asked of you.\nIts switch is in "Rules".' };
    const said = '<span class="woff" title="Switched off: reviews asked of you.\nIts switch is in &quot;Rules&quot;.">1 rule off</span>';
    const needsHead = (html) => /<div class="sec wsec(?: plain)?"[^]*?<span class="wname">Needs you<\/span>([^]*?)<\/div>/.exec(html)[1];
    const every = { requests: true, teams: true, bots: true };
    assert.strictEqual(needsHead(draw({ ...full, off })), `${said}<span class="wcount">2</span>`);
    assert.strictEqual(needsHead(draw({ ...full, off }, { needs: false })), `${said}<span class="wcount">2</span>`, 'folded');
    assert.strictEqual(needsHead(draw(viewOf({ off }))), said, 'and no count');
    assert.strictEqual(needsHead(draw({ ...full, off: null })), '<span class="wcount">2</span>');
    assert.strictEqual((draw({ ...full, off }, every).match(/class="woff"/g) || []).length, 1, 'on no other heading');
    const line = (html) => (/<div class="wempty"[^]*?<\/div>/.exec(html) || [''])[0];
    assert.strictEqual(line(draw(viewOf({ off }))), `<div class="wempty" title="Switched off: reviews asked of you.\nIts switch is in &quot;Rules&quot;." style="padding-left: 20px">Nothing needs you. Switched off: reviews asked of you.</div>`);
    assert.strictEqual(line(draw(viewOf())), '<div class="wempty" style="padding-left: 20px">Nothing needs you.</div>', 'none off: no hover');
    assert.strictEqual(line(draw(viewOf({ off, checked: false }))), '<div class="wempty" style="padding-left: 20px">Checking…</div>', 'not before it is known');
    assert.strictEqual(line(draw({ ...full, off })), '', 'nor over rows');
    assert.ok(draw(viewOf({ off }), { needs: false, requests: true }).includes('>No review requests.<'));
    // every word the two folders show, and nothing beside them
    const words = (html) => html.replace(/<\/div>/g, '\n').replace(/<[^>]*>/g, '').split('\n').filter(Boolean);
    assert.deepStrictEqual(words(draw({ ...full, off }, { teams: true })), ['Needs you1 rule off2', 'Change 1✓', 'asks your review · acme/widgets #1 · Ben Doe · 2d',
      'Change 9✓', 'CI failed: test · acme/widgets #9 · yours · 2d', 'octo-dev: HTTP 502', 'two', 'Review requests10']);
    assert.deepStrictEqual(words(draw(viewOf({ off }))), ['Needs you1 rule off', off.empty, 'Review requests']);
    const evil = draw(viewOf({ off: { line: nasty, empty: nasty, hover: nasty } }));
    assert.ok(!evil.includes('<img') && !evil.includes(nasty));
    // its look: small and plain in a heading of capitals, and never cut; the line under it wraps, one line as high as before
    const css = require('../src/page.js').pageHtml({ cspSource: 'x', scriptUri: 'x', nonce: 'n' }).match(/<style[^>]*>([\s\S]*?)<\/style>/)[1].replace(/\/\*[\s\S]*?\*\//g, '');
    const look = (sel) => Object.assign({}, ...[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].split(',').map((s) => s.trim()).includes(sel))
      .map((m) => Object.fromEntries(m[2].split(';').filter((d) => d.trim()).map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]))));
    assert.deepStrictEqual(look('.woff'), { flex: 'none', 'margin-left': '6px', 'font-weight': '400', 'letter-spacing': 'normal', 'text-transform': 'none', color: 'var(--vscode-descriptionForeground)' });
    assert.deepStrictEqual(look('.wempty'), { padding: '2px 8px 2px 0', 'line-height': '18px', color: 'var(--vscode-descriptionForeground)' });
  }

  // what is asked by a click: the innermost thing under it
  const under = (chain) => ({ closest: (q) => chain.find((c) => c.q === q) || null });
  const row = { q: '.wrow', dataset: { url: 'u', mark: 'm' } };
  assert.deepStrictEqual(W.askedBy(under([row])), { open: 'u' });
  assert.deepStrictEqual(W.askedBy(under([{ q: '.wclear' }, row])), { clear: { url: 'u', mark: 'm' } });
  assert.deepStrictEqual(W.askedBy(under([{ q: '[data-fold]', dataset: { fold: 'you' } }])), { fold: 'you' });
  assert.deepStrictEqual(W.askedBy(under([{ q: '[data-more]' }])), { more: true });
  assert.strictEqual(W.askedBy(under([])), null);

  // in a page: a root whose [data-key] elements are read from what was drawn
  {
    const posted = [], on = {}, folds = {};
    let tick = null, now = NOW, saves = 0, draws = 0, focused = null, still = false, html = '', els = [];
    const el = (key) => { const e = { dataset: { key }, focus: (o) => { focused = e; still = !!o && o.preventScroll === true; }, closest: (q) => (q === '[data-key]' ? e : q === '[data-fold]' && key.startsWith('fold:') ? { dataset: { fold: key.slice(5) } }
      : q === '[data-more]' && key === 'more' ? e : q === '.wrow' && /^(needs|you|teams|bots):/.test(key) ? { dataset: { url: key.replace(/^\w+:/, ''), mark: 'm' } } : null) }; return e; };
    const root = { get innerHTML() { return html; }, set innerHTML(h) { html = h; els = [...h.matchAll(/data-key="([^"]*)"/g)].map((m) => el(m[1])); },
      hidden: true, querySelectorAll: (q) => (q === '[data-key]' ? els : []), contains: (x) => !!x && els.includes(x), addEventListener: (t, fn) => { on[t] = fn; } };
    const page = W.attach({ root, folds, save: () => { saves++; }, post: (m) => posted.push(m), drawn: () => { draws++; }, now: () => now, active: () => focused, every: (fn, ms) => { tick = [fn, ms]; } });
    tick[0]();
    assert.strictEqual(draws, 0, 'nothing to age yet');
    const three = viewOf({ needsYou: [need(1), need(2), need(3)] });
    page.show(three);
    assert.deepStrictEqual([root.hidden, draws, focused], [false, 1, null], 'a draw takes no focus');
    const key = (k, target) => { let prevented = false; on.keydown({ key: k, target: target || focused, preventDefault: () => { prevented = true; } }); return prevented; };
    // arrows go line by line, and stop at the ends
    els[0].focus();
    key('ArrowUp'); assert.strictEqual(focused.dataset.key, 'fold:needs');
    assert.strictEqual(key('ArrowDown'), true);
    assert.strictEqual(focused.dataset.key, `needs:${need(1).url}`);
    assert.strictEqual(key('Tab'), false);
    // Enter and Space open, as a click does
    assert.strictEqual(key('Enter'), true); assert.strictEqual(key(' '), true); on.click({ target: focused });
    assert.deepStrictEqual(posted.splice(0), Array(3).fill({ type: 'waitingOpen', url: need(1).url }));
    // the minute's draw ages the rows and keeps the focus
    now += D; tick[0]();
    assert.strictEqual(tick[1], M);
    assert.ok(html.includes('· 3d'));
    assert.strictEqual(focused.dataset.key, `needs:${need(1).url}`);
    assert.ok(els.includes(focused) && still, 'on the new line, and nothing scrolls to it');
    // Clear, then the row goes: the focus is on the next one; after the last, on the one before
    on.click({ target: { closest: (q) => (q === '.wclear' ? {} : focused.closest(q)) } });
    assert.deepStrictEqual(posted.splice(0), [{ type: 'waitingClear', url: need(1).url, mark: 'm' }]);
    page.show(viewOf({ needsYou: [need(2), need(3)] }));
    assert.strictEqual(focused.dataset.key, `needs:${need(2).url}`);
    els.find((e) => e.dataset.key.endsWith('/3')).focus();
    page.show(viewOf({ needsYou: [need(2)] }));
    assert.strictEqual(focused.dataset.key, 'fold:requests');
    // the last line of all gone: the focus goes back up to the one before it
    folds.requests = true;
    page.show(viewOf({ requests: { you: [pr(8)], more: 2 } }));
    els.at(-1).focus();
    page.show(viewOf({ requests: { you: [pr(8)] } }));
    assert.strictEqual(focused.dataset.key, `you:${pr(8).url}`);
    delete folds.requests;
    page.show(viewOf({ needsYou: [need(2)] }));
    // a fold is kept, saved and drawn; the same one again opens it
    on.click({ target: els[0] });
    assert.deepStrictEqual([folds, saves, titles(html).length], [{ needs: false }, 1, 0]);
    on.click({ target: els[0] });
    assert.deepStrictEqual([folds, saves, titles(html).length], [{ needs: true }, 2, 1]);
    on.click({ target: el('more') });
    assert.deepStrictEqual(posted.splice(0), [{ type: 'waitingMore' }]);
    on.click({ target: { closest: () => null } });
    assert.deepStrictEqual(posted, []);
    page.show(null);
    assert.deepStrictEqual([root.hidden, html], [true, '']);
  }
  console.log('WAITING OK');
})().catch((e) => { console.error(e); process.exit(1); });
