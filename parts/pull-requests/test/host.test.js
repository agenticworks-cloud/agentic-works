'use strict';
// The extension host against a fake vscode, a fake gh and a fake GitHub client. No network, no real gh.
const test = require('node:test'); const assert = require('node:assert');
const { install, memento } = require('./vscodeStub');
const { ui } = install();
const ext = require('../src/extension');
const { GitHubError } = require('../src/github');
const { THROTTLE_NOTE, FAST_MS } = require('../src/poller');
const { AFTER_MERGE_MS } = ext;
const { Services } = require('../../../src/services');
const { SPLASH, CUBE, offering } = require('../../../test/chatIconOffer');

const RATE = { remaining: 4000, resetAt: '2099-01-01T00:00:00Z', cost: 1 };
const pr = (n, repo) => ({
  id: `PR_${repo}_${n}`, url: `https://github.com/${repo}/pull/${n}`, number: n, title: `Change ${n}`, repo, account: '',
  updatedAt: `2026-01-0${n}T00:00:00Z`, headOid: `head${n}`, mergeable: 'MERGEABLE', mergeState: 'CLEAN', isDraft: false,
  reviewDecision: null, rollup: 'SUCCESS', checks: [{ name: 'test', state: 'success' }], reviews: [], unresolvedThreads: 0,
  mergeMethods: { squash: true, merge: true, rebase: true },
});
const lists = { 'tok-octo-dev': [pr(1, 'acme/widgets')], 'tok-octo-work': [pr(2, 'acme/api')] };
const STATUS = 'github.com\\n  ✓ Logged in to github.com account octo-dev (keyring)\\n  ✓ Logged in to github.com account octo-work (keyring)\\n'.replace(/\\n/g, '\n');

function world() {
  const w = { listed: [], requested: [], requests: {}, byUrl: [], ghCalls: [], scheduled: [], now: Date.parse('2026-03-01T00:00:00Z') };
  w.run = async (args) => {
    w.ghCalls.push(args);
    if (args[1] === 'status') return { code: 0, stdout: STATUS, stderr: '' };
    return { code: 0, stdout: `tok-${args[args.indexOf('--user') + 1]}\n`, stderr: '' };
  };
  w.client = {
    listPrs: async (token) => { w.listed.push(token); return { items: lists[token] || [], rateLimit: RATE }; },
    detailPrs: async (token, ids) => ({ prs: (lists[token] || []).filter((p) => ids.includes(p.id)), rateLimit: RATE }),
    prByUrl: async (token, url) => { w.byUrl.push([token, url]); return { ...pr(9, 'acme/api'), state: 'OPEN', author: 'octo-work' }; },
    merge: async () => {},
    reviewRequests: async (token) => { w.requested.push(token); return w.requests[token] || { named: [], all: [], more: 0 }; },
  };
  w.timers = { set: (fn, ms) => { w.scheduled.push({ fn, ms }); return w.scheduled.length; }, clear: () => {} };
  return w;
}
const settle = () => new Promise((r) => setImmediate(r));
const contexts = [];
const context = () => {
  contexts.push({ subscriptions: [], extensionUri: { fsPath: '/x', path: '/x', scheme: 'file' }, globalState: memento() });
  return contexts.at(-1);
};

async function boot(more) {
  // as VS Code does when it stops a part: what an earlier test started hears nothing of this one's settings
  for (const c of contexts.splice(0)) for (const s of c.subscriptions) s.dispose();
  ui.out.length = 0; ui.commands = {}; ui.config = {};
  const w = world();
  const ctx = Object.assign(context(), more);
  const api = ext.activate(ctx, { run: w.run, client: w.client, timers: w.timers, now: () => w.now });
  await settle(); await settle();
  return { w, ctx, api };
}

test('activate wires the panel: rows from both accounts arrive', async () => {
  const { api, ctx } = await boot();
  const view = ui.resolveView();
  assert.deepStrictEqual(api.tracker.rows().map((r) => r.pr.account).sort(), ['octo-dev', 'octo-work']);
  const last = view.webview.posted[view.webview.posted.length - 1];
  assert.strictEqual(last.rows.length, 2);
  assert.ok(ui.commands['kestrel.refresh'] && ui.commands['kestrel.watch']);
  assert.ok(ctx.subscriptions.length > 0);
  ext.deactivate();
});

test('kestrel.signedIn: true once gh has a login, sent once, false at deactivate', async () => {
  ui.executed.length = 0;
  await boot();
  const key = () => ui.executed.filter((c) => c[0] === 'setContext' && c[1] === 'kestrel.signedIn').map((c) => c[2]);
  assert.deepStrictEqual(key(), [true]);
  await ui.commands['kestrel.refresh'](); await settle(); await settle();
  assert.deepStrictEqual(key(), [true], 'the same value is not sent again');
  ext.deactivate();
  assert.deepStrictEqual(key(), [true, false]);
});

test('the output channel logs each account round with its cost', async () => {
  await boot();
  assert.ok(ui.out.some((l) => /^\d{4}-\d\d-\d\dT[\d:.]+Z octo-dev: 1 PRs, cost 2$/.test(l)), ui.out.join('\n'));
  assert.ok(ui.out.some((l) => / octo-work: 1 PRs, cost 2$/.test(l)));
  ext.deactivate();
});

test('kestrel.watch fetches an unknown url via prByUrl', async () => {
  const { w, api } = await boot();
  await ui.commands['kestrel.watch']('https://github.com/acme/api/pull/9');
  await settle(); await settle();
  assert.deepStrictEqual(w.byUrl.map((c) => c[1]), ['https://github.com/acme/api/pull/9']);
  assert.ok(api.tracker.rows().some((r) => r.pr.number === 9));
  ext.deactivate();
});

test('kestrel.refresh runs another round', async () => {
  const { w } = await boot();
  const before = w.listed.length;
  await ui.commands['kestrel.refresh']();
  await settle(); await settle();
  assert.ok(w.listed.length > before);
  ext.deactivate();
});

test('a settings change to pullRequests.accounts and a window focus both kick a round', async () => {
  const { w } = await boot();
  let n = w.listed.length;
  ui.setConfig('pullRequests.accounts', ['octo-dev']);
  await settle(); await settle();
  assert.ok(w.listed.length > n);
  n = w.listed.length;
  ui.setFocus(false); ui.setFocus(true);
  await settle(); await settle();
  assert.ok(w.listed.length > n);
  ext.deactivate();
});

test('a throwing poller error is logged to the output channel, not swallowed', async () => {
  const w = world();
  w.client.listPrs = async () => { throw new Error('boom'); };
  ui.out.length = 0;
  ext.activate(context(), { run: w.run, client: w.client, timers: w.timers, now: () => w.now });
  await settle(); await settle();
  assert.ok(ui.out.some((l) => l.includes('boom')), ui.out.join('\n'));
  ext.deactivate();
});

test('deactivate stops the poller: no more timers fire a round', async () => {
  const { w, api } = await boot();
  ext.deactivate();
  const n = w.listed.length;
  await api.poller.kick();
  await settle();
  assert.strictEqual(w.listed.length, n);
});

test('hidden urls load from globalState and are written back on change', async () => {
  ui.out.length = 0; ui.commands = {};
  const w = world();
  const ctx = context();
  const u1 = 'https://github.com/acme/widgets/pull/1';
  await ctx.globalState.update('kestrel.hidden', [u1]);
  const api = ext.activate(ctx, { run: w.run, client: w.client, timers: w.timers, now: () => w.now });
  await settle(); await settle();
  assert.strictEqual(api.tracker.rows().find((r) => r.pr.url === u1).hidden, true);
  assert.strictEqual(api.tracker.badge(), 1);
  api.tracker.hide('https://github.com/acme/api/pull/2');
  const urlsOf = () => ctx.globalState.get('kestrel.hidden').map((e) => e.url);
  assert.deepStrictEqual(urlsOf(), [u1, 'https://github.com/acme/api/pull/2']);
  assert.ok(ctx.globalState.get('kestrel.hidden').every((e) => 'missingSince' in e));
  api.tracker.unhide(u1);
  assert.deepStrictEqual(urlsOf(), ['https://github.com/acme/api/pull/2']);
  ext.deactivate();
});

test('the old string-array kestrel.hidden loads, and the next stored value is the new format and round-trips', async () => {
  ui.out.length = 0; ui.commands = {};
  const w = world();
  const ctx = context();
  const u1 = 'https://github.com/acme/widgets/pull/1';
  await ctx.globalState.update('kestrel.hidden', [u1]);
  const api = ext.activate(ctx, { run: w.run, client: w.client, timers: w.timers, now: () => w.now });
  await settle(); await settle();
  api.tracker.hide('https://github.com/acme/api/pull/2');
  const stored = ctx.globalState.get('kestrel.hidden');
  assert.ok(stored.every((e) => e && typeof e === 'object' && typeof e.url === 'string' && 'missingSince' in e && 'account' in e));
  assert.deepStrictEqual(stored.map((e) => e.url), [u1, 'https://github.com/acme/api/pull/2']);
  assert.strictEqual(stored[0].account, 'octo-dev', 'adopted when its list returned it');
  ext.deactivate();
  const ctx2 = context();
  await ctx2.globalState.update('kestrel.hidden', JSON.parse(JSON.stringify(stored)));
  const api2 = ext.activate(ctx2, { run: w.run, client: w.client, timers: w.timers, now: () => w.now });
  assert.deepStrictEqual(api2.tracker.hiddenEntries(), stored);
  ext.deactivate();
});

test('the throttle note stays for every round the throttle lasts', async () => {
  ui.out.length = 0; ui.commands = {}; ui.config = {};
  const w = world();
  w.client.listPrs = async (token) => { w.listed.push(token); throw new GitHubError('throttle', 'slow'); };
  const api = ext.activate(context(), { run: w.run, client: w.client, timers: w.timers, now: () => w.now });
  await settle(); await settle();
  assert.deepStrictEqual(api.tracker.notes(), [THROTTLE_NOTE], 'round 1');
  const next = w.scheduled[w.scheduled.length - 1];
  w.now += next.ms;
  await next.fn(); await settle();
  assert.strictEqual(w.listed.length, 2);
  assert.deepStrictEqual(api.tracker.notes(), [THROTTLE_NOTE], 'round 2');
  ext.deactivate();
});

test('focus, Refresh and watch do not poll during a throttle hold', async () => {
  ui.out.length = 0; ui.commands = {}; ui.config = {};
  const w = world();
  w.client.listPrs = async (token) => { w.listed.push(token); throw new GitHubError('throttle', 'slow', { retryAfterMs: 60000 }); };
  const api = ext.activate(context(), { run: w.run, client: w.client, timers: w.timers, now: () => w.now });
  await settle(); await settle();
  const n = w.listed.length;
  ui.setFocus(false); ui.setFocus(true);
  await ui.commands['kestrel.refresh']();
  await ui.commands['kestrel.watch']('https://github.com/acme/api/pull/9');
  await settle(); await settle();
  assert.strictEqual(w.listed.length, n);
  assert.deepStrictEqual(api.tracker.notes(), [THROTTLE_NOTE]);
  w.now += 60000;
  await ui.commands['kestrel.refresh']();
  await settle(); await settle();
  assert.ok(w.listed.length > n, 'after the hold, Refresh polls');
  ext.deactivate();
});

test('accounts are listed on start, on Refresh and on a pullRequests.accounts change, not every poll', async () => {
  const { w } = await boot();
  const status = () => w.ghCalls.filter((a) => a[1] === 'status').length;
  assert.strictEqual(status(), 1);
  const next = w.scheduled[w.scheduled.length - 1];
  await next.fn(); await settle();
  assert.strictEqual(status(), 1, 'a timed poll reuses the list');
  ui.setFocus(false); ui.setFocus(true); await settle(); await settle();
  assert.strictEqual(status(), 1, 'a focus poll reuses the list');
  await ui.commands['kestrel.refresh'](); await settle(); await settle();
  assert.strictEqual(status(), 2);
  ui.setConfig('pullRequests.accounts', ['octo-dev']); await settle(); await settle();
  assert.strictEqual(status(), 3);
  ext.deactivate();
});

test('kestrel.watch ignores anything that is not a github.com PR url', async () => {
  const { w } = await boot();
  for (const bad of [undefined, 'https://github.com/acme/api/issues/9', 42]) await ui.commands['kestrel.watch'](bad);
  await settle(); await settle();
  assert.deepStrictEqual(w.byUrl, []);
  ext.deactivate();
});

test('merging a watched PR unwatches it', async () => {
  const { w, api } = await boot();
  const url = 'https://github.com/acme/api/pull/9';
  await ui.commands['kestrel.watch'](url);
  await settle(); await settle();
  assert.strictEqual(api.tracker.rows().find((r) => r.pr.url === url).pr.account, 'octo-work');
  ui.answer = (m, o, ...items) => items[0];
  assert.strictEqual(await api.merger.merge(url), 'merged');
  ui.answer = () => undefined;
  await settle(); await settle();
  const n = w.byUrl.length;
  const next = w.scheduled[w.scheduled.length - 1];
  await next.fn(); await settle(); await settle();
  assert.strictEqual(w.byUrl.length, n, 'no more fetches by url');
  assert.ok(!api.tracker.rows().some((r) => r.pr.url === url));
  ext.deactivate();
});

test('a merge here polls again a second later, then every 10 s: the other PRs in its repo fall behind', async () => {
  const { w, api } = await boot();
  const url = lists['tok-octo-dev'][0].url;
  const n = w.scheduled.length;
  ui.answer = (m, o, ...items) => items[0];
  try {
    assert.strictEqual(await api.merger.merge(url), 'merged');
  } finally { ui.answer = () => undefined; }
  const soon = w.scheduled.slice(n).filter((t) => t.ms === AFTER_MERGE_MS);
  assert.strictEqual(soon.length, 1, `one poll ${AFTER_MERGE_MS} ms after the merge: ${JSON.stringify(w.scheduled.slice(n).map((t) => t.ms))}`);
  const listed = w.listed.length;
  await soon[0].fn(); await settle(); await settle();
  assert.ok(w.listed.length > listed, 'that timer runs a round');
  assert.strictEqual(w.scheduled[w.scheduled.length - 1].ms, FAST_MS, 'and the rounds after it come every 10 s');
  ext.deactivate();
});

test('a merge that GitHub refused polls at once as before, and no second later', async () => {
  const { w, api } = await boot();
  const url = lists['tok-octo-dev'][0].url;
  w.client.merge = async () => { throw Object.assign(new Error('Base branch was modified'), { kind: 'refused' }); };
  const n = w.scheduled.length;
  ui.answer = (m, o, ...items) => items[0];
  try {
    assert.strictEqual(await api.merger.merge(url), 'refused');
  } finally { ui.answer = () => undefined; }
  assert.deepStrictEqual(w.scheduled.slice(n).filter((t) => t.ms === AFTER_MERGE_MS), []);
  ext.deactivate();
});

test('a PR merged on GitHub leaves the list and perch is told; a closed one is not', async () => {
  const { w } = await boot();
  ui.extraCommands = ['perch.notePrMerged'];
  ui.extensionsChanged.fire();   // perch arrives: the cached command set is read again
  const noted = [];
  ui.extraHandlers['perch.notePrMerged'] = (url) => { noted.push(url); return { result: 'kept' }; };
  const merged = lists['tok-octo-dev'][0];
  const closed = lists['tok-octo-work'][0];
  w.client.prByUrl = async (token, url) => { w.byUrl.push([token, url]); return { ...(url === merged.url ? merged : closed), state: url === merged.url ? 'MERGED' : 'CLOSED' }; };
  const keep = { dev: lists['tok-octo-dev'], work: lists['tok-octo-work'] };
  lists['tok-octo-dev'] = []; lists['tok-octo-work'] = [];
  try {
    await ui.commands['kestrel.refresh']();
    for (let i = 0; i < 6; i++) await settle();
    assert.deepStrictEqual(w.byUrl.map((c) => c[1]).sort(), [closed.url, merged.url].sort());
    assert.deepStrictEqual(w.byUrl.find((c) => c[1] === merged.url)[0], 'tok-octo-dev', 'looked up with its own account');
    assert.deepStrictEqual(noted, [merged.url]);
    assert.ok(ui.out.some((l) => l.includes(`${merged.url} was merged outside kestrel; perch: kept`)), ui.out.join('\n'));
  } finally {
    lists['tok-octo-dev'] = keep.dev; lists['tok-octo-work'] = keep.work;
    ui.extraCommands = []; delete ui.extraHandlers['perch.notePrMerged'];
    ext.deactivate();
  }
});

test('activate registers the five commands, and kestrel.repoPulls answers from the client', async () => {
  const { w } = await boot();
  for (const id of ['kestrel.repoPulls', 'kestrel.repoBases', 'kestrel.pullPage', 'kestrel.pullAct', 'kestrel.openPullChat']) assert.strictEqual(typeof ui.commands[id], 'function', id);
  const asked = [];
  w.client.repoPulls = async (token, spec) => { asked.push([token, spec]); return { prs: [{ ...pr(1, 'acme/widgets'), state: 'OPEN', author: 'octo-dev' }], total: 1 }; };
  const a = await ui.commands['kestrel.repoPulls']({ repo: 'acme/widgets', account: 'octo-dev' });
  assert.deepStrictEqual(asked, [['tok-octo-dev', { owner: 'acme', name: 'widgets' }]]);
  assert.strictEqual(a.ok, true);
  assert.deepStrictEqual(a.pulls.map((p) => [p.number, p.state.text]), [[1, 'can merge']]);
  ext.deactivate();
});

test('kestrel.openPullChat knows his PRs by every login gh has, and says when one is another\'s', async () => {
  const { w } = await boot();
  const asked = [];
  ui.extraCommands = ['perch.openItemChat'];
  ui.extensionsChanged.fire();   // perch arrives: the cached command set is read again
  ui.extraHandlers['perch.openItemChat'] = (spec) => { asked.push(spec.pr); return { result: 'opened' }; };
  const authors = { 5: 'octo-work', 6: 'mina' };
  w.client.pullPage = async (token, { number }) => ({ ...pr(number, 'acme/widgets'), state: 'MERGED', author: authors[number] });
  try {
    for (const number of [5, 6]) {
      assert.strictEqual((await ui.commands['kestrel.pullPage']({ repo: 'acme/widgets', number, account: 'octo-dev' })).ok, true);
      assert.deepStrictEqual(await ui.commands['kestrel.openPullChat']({ repo: 'acme/widgets', number }), { result: 'opened' });
    }
    assert.deepStrictEqual(asked, [{ url: 'https://github.com/acme/widgets/pull/5' }, { url: 'https://github.com/acme/widgets/pull/6', mine: false }]);
  } finally {
    ui.extraCommands = []; delete ui.extraHandlers['perch.openItemChat'];
    ext.deactivate();
  }
});

test('a click on a row asks for the chat that made the PR, as this machine has it, a key in its title hidden', async () => {
  const was = lists['tok-octo-dev'], url = 'https://github.com/acme/widgets/pull/1', asked = [];
  lists['tok-octo-dev'] = [{ ...pr(1, 'acme/widgets'), title: `Rotate ${['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('')}` }];
  ui.extraCommands = ['perch.openItemChat', 'perch.findPrSession'];
  ui.extraHandlers['perch.findPrSession'] = (u) => (u === url ? { session: 'sess-1', cwd: '/w', transcript: '/t.jsonl', host: 'devbox' } : null);
  ui.extraHandlers['perch.openItemChat'] = (spec) => { asked.push([spec.tooltip, spec.pr]); return { result: 'opened' }; };
  try {
    await boot();
    const view = ui.resolveView();
    view.webview._receive({ type: 'ready' }); await settle(); await settle();
    assert.match(view.webview.posted.at(-1).rows.find((r) => r.url === url).origin[0], /^Found on this machine \(devbox\)/);
    view.webview._receive({ type: 'pull', url }); await settle(); await settle();
    assert.deepStrictEqual(asked, [['acme/widgets#1 Rotate [secret ' + 'hidden: AWS access key]', { url, session: 'sess-1', cwd: '/w', transcript: '/t.jsonl' }]]);
  } finally {
    lists['tok-octo-dev'] = was;
    ui.extraCommands = []; for (const c of ['perch.openItemChat', 'perch.findPrSession']) delete ui.extraHandlers[c];
    ext.deactivate();
  }
});

test("the panel is told the icon of its rows' button as its page is ready, each new one, and that the Agents part has gone (note 224)", async () => {
  const registry = new Services({ log: assert.fail }), agents = offering(SPLASH);
  const { ctx } = await boot({ services: registry.forPart('pull-requests') }), view = ui.resolveView();
  const ready = () => view.webview._receive({ type: 'ready' });
  const told = () => view.webview.posted.filter((m) => m.type === 'claudeChatIcon').map(({ on, icon }) => [on, icon]);
  ready();
  assert.deepStrictEqual(told(), [], 'no Agents part: no row has a button');
  registry.offer('agents', 'newChatIcon', agents.value);
  agents.change(CUBE);
  ready();   // the page loaded again
  registry.withdraw('agents');
  assert.deepStrictEqual(told(), [[true, SPLASH], [true, CUBE], [true, CUBE], [false, null]]);
  registry.offer('agents', 'newChatIcon', agents.value);
  for (const s of ctx.subscriptions) s.dispose();
  assert.strictEqual(agents.listening.size, 0, 'followed no more once the part has stopped');
  ext.deactivate();
});

test('kestrel.pullAct on a tracked PR that can merge asks the merge dialog first', async () => {
  const { w } = await boot();
  const asked = [], mergedIds = [];
  w.client.merge = async (token, spec) => { mergedIds.push(spec.id); };
  ui.answer = (msg, opts) => { asked.push([msg, opts]); return undefined; };
  try {
    assert.strictEqual(await ui.commands['kestrel.pullAct']({ repo: 'acme/widgets', number: 1, which: 'action', expect: { kind: 'merge', text: 'merge' } }), true);
    assert.deepStrictEqual(asked, [['Merge acme/widgets#1 "Change 1"?', { modal: true }]]);
    assert.deepStrictEqual(mergedIds, [], 'dismissed: nothing merged');
  } finally {
    ui.answer = () => undefined;
    ext.deactivate();
  }
});

// ---- the connection's answer for Agentic Works' Connections page (note 110)
const LEE_STATUS = 'github.com\n  ✓ Logged in to github.com account lee (keyring)\n  ✓ Logged in to github.com account mina (keyring)\n';
const connKey = () => ui.executed.filter((c) => c[0] === 'setContext' && c[1] === 'kestrel.connection').map((c) => c[2]);
const askGh = async (opts) => (await ui.commands['kestrel.connectionState'](opts)).rows[0];
async function bootGh(o = {}) {
  ui.out.length = 0; ui.commands = {}; ui.config = {}; ui.executed.length = 0; ui.extraCommands = o.root ? ['agenticWorks.connections'] : [];
  const w = world();
  w.expired = new Set(o.expired || []);
  w.run = async (args) => {
    w.ghCalls.push(args);
    if (w.noGh) return { code: 127, stdout: '', stderr: 'gh: not found' };
    if (args[1] === 'status') return { code: 0, stdout: LEE_STATUS, stderr: '' };
    const login = args[args.indexOf('--user') + 1];
    if (w.expired.has(login)) return { code: 1, stdout: '', stderr: 'no token' };
    return { code: 0, stdout: `tok-${login}\n`, stderr: '' };
  };
  if (o.noGh) w.noGh = true;
  if (o.offline) w.client.listPrs = async () => { throw new GitHubError('offline', 'down'); };
  const api = ext.activate(context(), { run: w.run, client: w.client, timers: w.timers, now: () => w.now });
  await settle(); await settle(); await settle();
  return { w, api };
}

test('connectionState: connected, with lee and mina through gh', async () => {
  await bootGh();
  const answer = await ui.commands['kestrel.connectionState']();
  assert.strictEqual(answer.rows.length, 1);
  const row = answer.rows[0];
  assert.deepStrictEqual(Object.keys(row).sort(), ['accounts', 'asOf', 'id', 'since', 'state', 'who']);
  assert.deepStrictEqual([row.id, row.state, row.who], ['github', 'connected', 'lee, mina']);
  assert.deepStrictEqual(row.accounts, [{ login: 'lee', via: 'gh', state: 'connected' }, { login: 'mina', via: 'gh', state: 'connected' }]);
  assert.strictEqual(row.stopped, undefined);
  assert.ok(!/tok-/.test(JSON.stringify(answer)), 'never a token');
  ext.deactivate();
});

test('connectionState: an expired mina is signedOut, lee stays connected', async () => {
  await bootGh({ expired: ['mina'] });
  const row = await askGh();
  assert.deepStrictEqual(row.accounts, [
    { login: 'lee', via: 'gh', state: 'connected' },
    { login: 'mina', via: 'gh', state: 'signedOut', reason: 'mina: gh login expired, run gh auth login' },
  ]);
  assert.strictEqual(row.state, 'connected');
  ext.deactivate();
});

test('connectionState: every login expired is signedOut, with what stopped', async () => {
  await bootGh({ expired: ['lee', 'mina'] });
  const row = await askGh();
  assert.deepStrictEqual([row.state, row.stopped], ['signedOut', 'The Pull Requests list.']);
  assert.strictEqual(row.reason, 'lee: gh login expired, run gh auth login', 'plain words: the page shows text, not Markdown');
  ext.deactivate();
});

test('connectionState: no gh is signedOut with how to sign in', async () => {
  await bootGh({ noGh: true });
  const row = await askGh();
  assert.deepStrictEqual([row.state, row.reason, row.stopped], ['signedOut', 'Sign in with gh auth login', 'The Pull Requests list.']);
  assert.deepStrictEqual(row.accounts || [], []);
  ext.deactivate();
});

test('connectionState: offline, and the throttle and the rate limit', async () => {
  await bootGh({ offline: true });
  let row = await askGh();
  assert.deepStrictEqual([row.state, row.reason, row.stopped], ['offline', 'Offline, retrying', 'The Pull Requests list.']);
  ext.deactivate();
  ui.out.length = 0; ui.commands = {};
  const w = world();
  w.client.listPrs = async () => { throw new GitHubError('throttle', 'slow'); };
  ext.activate(context(), { run: w.run, client: w.client, timers: w.timers, now: () => w.now });
  await settle(); await settle(); await settle();
  row = await askGh();
  assert.deepStrictEqual([row.state, row.reason], ['throttled', THROTTLE_NOTE]);
  ext.deactivate();
  ui.out.length = 0; ui.commands = {};
  const v = world();
  v.client.listPrs = async () => ({ items: [], rateLimit: { remaining: 3, resetAt: '2099-01-01T09:30:00Z', cost: 1 } });
  ext.activate(context(), { run: v.run, client: v.client, timers: v.timers, now: () => v.now });
  await settle(); await settle(); await settle();
  row = await askGh();
  assert.strictEqual(row.state, 'throttled');
  assert.ok(/^GitHub rate limit, resuming at \d\d:\d\d$/.test(row.reason), row.reason);
  ext.deactivate();
});

test('connectionState fresh runs gh auth status again, and waits for the round', async () => {
  const { w } = await bootGh();
  const statuses = () => w.ghCalls.filter((a) => a[1] === 'status').length;
  const before = statuses();
  await askGh(); await settle();
  assert.strictEqual(statuses(), before, 'a plain ask with a recent round runs nothing');
  w.now += 5000;
  const row = await askGh({ fresh: true });
  assert.strictEqual(statuses(), before + 1);
  assert.strictEqual(row.asOf, w.now, 'as of the round that just ended');
  ext.deactivate();
});

test("connectionState fresh gives up on a round after 8 s, below the root's 10 s, and answers from the last one", async (tt) => {
  const { w } = await bootGh();
  w.client.listPrs = () => new Promise(() => {});   // a round that never ends
  const realSet = global.setTimeout; const waits = [];
  global.setTimeout = (fn, ms, ...a) => { waits.push(ms); return realSet(fn, ms === 8000 ? 0 : ms, ...a); };
  tt.after(() => { global.setTimeout = realSet; });
  let row;
  try { row = await askGh({ fresh: true }); } finally { global.setTimeout = realSet; }
  assert.ok(waits.includes(8000), 'an 8 s limit');
  assert.deepStrictEqual([row.state, row.who], ['connected', 'lee, mina'], 'from the last round');
  ext.deactivate();
});

test('a plain ask with an asOf older than 60 s kicks the poller', async () => {
  const { w } = await bootGh();
  const listed = w.listed.length;
  w.now += 61000;
  await askGh(); await settle(); await settle();
  assert.ok(w.listed.length > listed);
  ext.deactivate();
});

test('kestrel.connection rises only when the answer changes', async () => {
  const { w } = await bootGh();
  const first = connKey();
  assert.ok(first.length >= 1);
  assert.deepStrictEqual(first, first.map((_, i) => i + 1), 'a rising number');
  await ui.commands['kestrel.refresh'](); await settle(); await settle(); await settle();
  assert.deepStrictEqual(connKey(), first, 'a round with the same answer and the same clock raises nothing');
  w.now += 5000;
  await ui.commands['kestrel.refresh'](); await settle(); await settle(); await settle();
  assert.strictEqual(connKey().length, first.length + 1, 'the as-of moved: one raise');
  w.expired.add('mina');
  w.now += 5000;
  await ui.commands['kestrel.refresh'](); await settle(); await settle(); await settle();
  assert.ok(connKey().length > first.length + 1, 'mina expired: raised again');
  ext.deactivate();
});

test('the panel links to Connections when the root has it, and the link runs it for the github row', async () => {
  await bootGh({ root: true });
  const view = ui.resolveView();
  const last = () => view.webview.posted[view.webview.posted.length - 1];
  assert.strictEqual(last().connections, true);
  ui.executed.length = 0;
  ui.commands['agenticWorks.connections'] = async () => undefined;
  view.webview._receive({ type: 'connections' });
  await settle();
  assert.deepStrictEqual(ui.executed.filter((c) => c[0] === 'agenticWorks.connections'), [['agenticWorks.connections', { row: 'github' }]]);
  ext.deactivate();
  await bootGh();
  assert.strictEqual(ui.resolveView().webview.posted.slice(-1)[0].connections, false);
  ext.deactivate();
});

test('a fresh ask while GitHub holds answers at once, from the last round, and still relists', async () => {
  for (const [kind, state, note] of [['throttle', 'throttled', THROTTLE_NOTE], ['offline', 'offline', 'Offline, retrying']]) {
    const w = world();
    ui.out.length = 0; ui.commands = {}; ui.config = {}; ui.executed.length = 0; ui.extraCommands = [];
    w.client.listPrs = async () => { throw new GitHubError(kind, 'x', { retryAfterMs: 60000 }); };
    ext.activate(context(), { run: w.run, client: w.client, timers: w.timers, now: () => w.now });
    await settle(); await settle(); await settle();
    const statuses = () => w.ghCalls.filter((a) => a[1] === 'status').length;
    const before = statuses();
    const realSet = global.setTimeout; const waits = [];
    global.setTimeout = (fn, ms, ...a) => { waits.push(ms); return realSet(fn, ms, ...a); };
    let row;
    try { row = await askGh({ fresh: true }); } finally { global.setTimeout = realSet; }
    assert.deepStrictEqual([row.state, row.reason], [state, note], kind);
    assert.ok(!waits.includes(8000), `${kind}: no 8 s wait was set`);
    assert.strictEqual(statuses(), before, `${kind}: no round ran during the hold`);
    w.now += 61000;
    await ui.commands['kestrel.refresh'](); await settle(); await settle(); await settle();
    assert.ok(statuses() > before, `${kind}: the next round reads the accounts again`);
    ext.deactivate();
  }
});

// ---- what the Repos side bar shows of it (design 530, "Review requests")
const request = (n, more = {}) => ({ url: `https://github.com/acme/tools/pull/${n}`, repo: 'acme/tools', number: n, title: `Ask ${n}`, author: 'Ben Doe', bot: false, isDraft: false, updatedAt: '2026-02-01T00:00:00Z', ...more });
const toldRepos = () => ui.executed.filter((c) => c[0] === 'gannet.waitingChanged').length;

test('kestrel.waiting: what asks his review and his own ready PRs; the Repos part is told; Clear is kept', async () => {
  const { w, ctx } = await boot();
  assert.deepStrictEqual(w.requested, ['tok-octo-dev', 'tok-octo-work'], 'read in the first round, once the accounts are known');
  w.requests['tok-octo-work'] = { named: [request(5)], all: [request(5), request(6)], more: 0 };
  const before = toldRepos(), asked = w.requested.length;
  await ui.commands['kestrel.refresh'](); await settle(); await settle();
  assert.deepStrictEqual(w.requested.slice(asked), ['tok-octo-dev', 'tok-octo-work'], 'Refresh reads them at once');
  assert.ok(toldRepos() > before);
  const v = await ui.commands['kestrel.waiting']();
  assert.deepStrictEqual(v.needsYou.map((r) => [r.number, r.why, r.account]), [[5, 'asks your review', 'octo-work'], [2, 'ready to merge', 'octo-work'], [1, 'ready to merge', 'octo-dev']]);
  assert.deepStrictEqual([v.requests.you.map((r) => r.number), v.requests.teams.map((r) => r.number)], [[5], [6]]);
  const told = toldRepos();
  assert.strictEqual(await ui.commands['kestrel.clearWaiting'](v.needsYou[0]), true);
  assert.strictEqual(toldRepos(), told + 1);
  assert.deepStrictEqual(ctx.globalState.get('kestrel.cleared', []), [{ url: v.needsYou[0].url, mark: v.needsYou[0].mark }]);
  assert.deepStrictEqual((await ui.commands['kestrel.waiting']()).needsYou.map((r) => r.number), [2, 1]);
  assert.strictEqual(await ui.commands['kestrel.clearWaiting'](), false);
  // cleared in another window, whose store this one shares
  ctx.globalState.update('kestrel.cleared', []);
  assert.strictEqual((await ui.commands['kestrel.waiting']()).needsYou.length, 3);
  // a store that isn't a list clears nothing
  ctx.globalState.update('kestrel.cleared', { a: 1 });
  assert.strictEqual((await ui.commands['kestrel.waiting']()).needsYou.length, 3);
  ctx.globalState.update('kestrel.cleared', [null, { url: 5 }, { url: v.needsYou[0].url }]);
  assert.strictEqual((await ui.commands['kestrel.waiting']()).needsYou.length, 3);
  ext.deactivate();
});

test('a rule of Needs you switched in the settings: the Repos part is told at once, and only its folder changes', async () => {
  const { w, api } = await boot();
  w.requests['tok-octo-work'] = { named: [request(5)], all: [request(5)], more: 0 };
  await ui.commands['kestrel.refresh'](); await settle(); await settle();
  const shows = async () => {
    const v = await ui.commands['kestrel.waiting']();
    return [v.needsYou.map((r) => r.number), v.off && v.off.line, v.requests.you.map((r) => r.number), api.tracker.badge()];
  };
  assert.deepStrictEqual(await shows(), [[5, 2, 1], null, [5], 2]);
  const read = [w.listed.length, w.requested.length];
  for (const [key, value, now] of [
    ['reviews', false, [[2, 1], '1 rule off', [5], 2]], ['yours', false, [[], '2 rules off', [5], 2]],
    ['reviews', true, [[5], '1 rule off', [5], 2]], ['yours', true, [[5, 2, 1], null, [5], 2]],
  ]) {
    const told = toldRepos();
    ui.setConfig(`pullRequests.needsYou.${key}`, value);
    assert.strictEqual(toldRepos(), told + 1, `${key}: ${value}`);
    assert.deepStrictEqual(await shows(), now, `${key}: ${value}`);
  }
  await settle(); await settle();
  assert.deepStrictEqual([w.listed.length, w.requested.length], read, 'GitHub isn\'t asked for a switch');
  ext.deactivate();
});

test('a throttle while reading the requests holds the poller, and the folder says so; the rows stay', async () => {
  const { w, api } = await boot();
  w.client.reviewRequests = async () => { throw new GitHubError('throttle', 'slow down', { retryAfterMs: 60000 }); };
  await ui.commands['kestrel.refresh'](); await settle(); await settle();
  assert.strictEqual(api.poller.holding(), true);
  const v = await ui.commands['kestrel.waiting']();
  assert.deepStrictEqual(v.notes, [THROTTLE_NOTE]);
  assert.strictEqual(v.needsYou.length, 2);
  ext.deactivate();
});

test('an account whose login expired has nothing in the lists, and no note of its own there', async () => {
  const { w } = await boot();
  w.requests['tok-octo-work'] = { named: [request(5)], all: [request(5)], more: 0 };
  await ui.commands['kestrel.refresh'](); await settle(); await settle();
  assert.strictEqual((await ui.commands['kestrel.waiting']()).needsYou.length, 3);
  const list = w.client.listPrs;
  w.client.listPrs = async (token) => { if (token === 'tok-octo-work') throw new GitHubError('auth', 'Bad credentials'); return list(token); };
  await ui.commands['kestrel.refresh'](); await settle(); await settle();
  const v = await ui.commands['kestrel.waiting']();
  assert.deepStrictEqual([v.signedIn, v.needsYou.map((r) => r.number), v.requests.you, v.notes], [true, [1], [], []]);
  ext.deactivate();
});

test('a hide in the PRs panel takes the row out of Needs you at once, and tells the Repos part', async () => {
  const { api } = await boot();
  const told = toldRepos();
  api.tracker.hide('https://github.com/acme/api/pull/2');
  assert.strictEqual(toldRepos(), told + 1);
  assert.deepStrictEqual((await ui.commands['kestrel.waiting']()).needsYou.map((r) => r.number), [1]);
  ext.deactivate();
});

/** The PRs view with acme/api#2 of octo-work, which waits for a review; the client's answers to an ask are `answers`. */
async function bootAsking(answers) {
  const waits = { ...pr(2, 'acme/api'), mergeState: 'BLOCKED', reviewDecision: 'REVIEW_REQUIRED', canAsk: true, asked: [] };
  const was = lists['tok-octo-work'];
  lists['tok-octo-work'] = [waits];
  const { w } = await boot();
  const calls = [];
  for (const [name, answer] of Object.entries(answers)) w.client[name] = async (token, spec) => { calls.push([name, token, spec]); return answer(spec); };
  const view = ui.resolveView(), send = async (m) => { view.webview._receive({ url: waits.url, ...m }); await settle(); await settle(); };
  await send({ type: 'ready' });
  const row = () => view.webview.posted.filter((m) => m.type === 'render').at(-1).rows.find((r) => r.url === waits.url);
  const refresh = async () => { await ui.commands['kestrel.refresh'](); await settle(); await settle(); };
  return { w, calls, view, send, row, refresh, end: () => { lists['tok-octo-work'] = was; ext.deactivate(); } };
}

test('asking for a review, end to end: with the PR\'s own account, on its row at once, and no round undoes it', async () => {
  const mina = { kind: 'user', id: 'mina-dev', name: 'Mina Park' };
  const { w, calls, view, send, row, refresh, end } = await bootAsking({ askedBefore: () => [mina], requestReview: () => [{ ...mina, name: null }], takeBackRequest: () => [] });
  try {
    assert.deepStrictEqual([row().text, row().actionKind, row().canAsk], ['needs human review', 'ask', true]);
    await send({ type: 'askOffer' });
    assert.deepStrictEqual(view.webview.posted.at(-1).list.map((r) => r.label), ['Mina Park']);
    // a repo's tab is told of it (note 520); the Repos part may be off, and then the command is refused
    const told = () => ui.executed.filter((c) => c[0] === 'gannet.pullChanged').map((c) => c[1]);
    ui.extraHandlers['gannet.pullChanged'] = () => { throw new Error('command not found'); };
    await send({ type: 'ask', key: 'user:mina-dev' });
    assert.deepStrictEqual(told(), [{ repo: 'acme/api', number: 2 }]);
    assert.deepStrictEqual(calls, [['askedBefore', 'tok-octo-work', { repo: 'acme/api' }], ['requestReview', 'tok-octo-work', { repo: 'acme/api', number: 2, reviewer: mina }]]);
    assert.deepStrictEqual([row().text, row().askText], ['waiting for Mina Park', null]);
    await refresh();
    assert.strictEqual(row().text, 'waiting for Mina Park', 'GitHub\'s list, read a moment later, may not have it yet');
    w.now += 5000;
    await refresh();
    assert.strictEqual(row().text, 'needs human review', 'later on, what GitHub says');
    await send({ type: 'ask', key: 'user:mina-dev' });
    await send({ type: 'takeBack', key: 'user:mina-dev' });
    assert.deepStrictEqual([row().text, calls.at(-1)], ['needs human review', ['takeBackRequest', 'tok-octo-work', { repo: 'acme/api', number: 2, reviewer: mina }]]);
    assert.strictEqual(told().length, 3);
  } finally { delete ui.extraHandlers['gannet.pullChanged']; end(); }
});

test('an ask under way shows on its row; with no answer GitHub is read again at once', async () => {
  let fail;
  const { w, view, send, row, end } = await bootAsking({
    findPeople: () => ({ people: [{ kind: 'user', id: 'lee', name: null }], total: 1 }), findTeams: () => [],
    requestReview: () => new Promise((_, no) => { fail = () => no(new GitHubError('offline', 'socket hang up')); }),
  });
  try {
    await send({ type: 'askFind', text: 'lee', n: 1 });
    assert.deepStrictEqual(view.webview.posted.at(-1), { type: 'askFound', url: row().url, n: 1, list: [{ key: 'user:lee', label: 'lee', title: 'lee' }], more: 0, error: null });
    await send({ type: 'ask', key: 'user:lee' });
    assert.strictEqual(row().askText, 'asking lee…');
    const listed = w.listed.length, posted = view.webview.posted.length;
    fail(); await settle(); await settle();
    const errors = view.webview.posted.slice(posted).filter((m) => m.type === 'render').map((m) => m.rows.find((r) => r.url === row().url).error);
    assert.ok(errors.includes('Asking lee not confirmed: socket hang up'), JSON.stringify(errors));
    assert.ok(w.listed.length > listed, 'a round of its own');
    assert.strictEqual(row().askText, null);
  } finally { end(); }
});
