'use strict';
// The extension host against a fake vscode, a fake Jira, fake timers and a throwaway home (its .cache/agentic-works and .local/share/agentic-works/jira). No network.
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { install, memento, secrets } = require('./vscodeStub');
const { oneTabPerKind, keptPages } = require('../../../test/oneTabPerKind');
const { ui, vscode } = install();
const part = require('../src/extension');
const { createNeedsStore } = require('../src/needsStore');
const { Services } = require('../../../src/services');
const { SPLASH, CUBE, offering } = require('../../../test/chatIconOffer');

// a stop as VS Code makes it: deactivate(), then what the part registered goes. Left registered, every start in this file
// would go on hearing each change of a setting or of the focus, and slow the tests after it down
let newest = null;   // the start deactivate() is for: the last one, once
const unregister = (context) => { for (const d of context.subscriptions.splice(0)) d.dispose(); };
const ext = { ...part, deactivate() { part.deactivate(); if (newest) unregister(newest); newest = null; } };

const SITE = 'https://example.atlassian.net';
const ME = { accountId: 'acc-me', displayName: 'Ann Example' };
const OTHER = { accountId: 'acc-bo', displayName: 'Bo Sample' };
function raw(key, o = {}) {
  return { key, id: key, fields: {
    summary: o.summary || `${key} title`, status: { name: 'To Do', statusCategory: { key: 'new' } },
    assignee: o.assignee === undefined ? ME : o.assignee, reporter: o.reporter || OTHER,
    issuetype: o.epic ? { name: 'Epic', hierarchyLevel: 1 } : { name: 'Task', hierarchyLevel: 0 },
    parent: o.parent ? { key: o.parent } : undefined, labels: o.labels || [], description: o.description || null,
    created: '2027-01-01T00:00:00.000+0000', updated: o.updated || '2027-01-02T00:00:00.000+0000', lastViewed: o.lastViewed,
  } };
}

const FIELDS_PATH = '/rest/api/3/field';   // the site's fields: world.fields, none by default (a Jira without Jira Software)
// what the sidebar's two folders ask for, word for word: the fake answers these with world.assigned and world.filed
const ASSIGNED = 'assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC';
const FILED = 'reporter = currentUser() AND statusCategory != Done AND (assignee != currentUser() OR assignee is EMPTY) ORDER BY updated DESC';
// the tickets the fake knows: the tree's, and world.issues (tickets outside the project, for Needs you)
const allIssues = (world) => [...Object.values(world.epics).flat(), ...world.children, ...(world.issues || [])];

/** What time it is at the site: `clock.off` is how far this computer's clock is ahead of it, in ms. */
const siteTime = (clock) => new Date(clock.t - (clock.off || 0));

/** A fake Jira Cloud: routes by path, reads `world`, records every request. Its answers are dated only with a `clock.off`. */
function jira(world, clock) {
  const calls = [];
  const fetch = async (url, init) => {
    const u = new URL(url);
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ url: String(url), method: init.method, auth: init.headers.Authorization, jql: body && body.jql, fields: body && body.fields, max: body && body.maxResults });
    const w = /^(?:\/ex\/confluence\/[^/]+)?\/wiki(\/.*)$/.exec(u.pathname);
    const date = clock.off !== undefined && (w || !world.undated) ? { date: siteTime(clock).toUTCString() } : {};   // world.undated: Confluence's alone
    const ok = (b) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json', ...date } });
    if (world.reject) return new Response('{}', { status: 401 });
    if (w) return wiki(world, decodeURIComponent(w[1]), u, ok);
    const p = decodeURIComponent(u.pathname.replace(/^\/ex\/jira\/[^/]+/, ''));
    if (world.offline && p === '/rest/api/3/search/jql') throw new TypeError('fetch failed');
    if (world.agileGate && p.startsWith('/rest/agile/')) await world.agileGate;
    if (world.hold && world.hold[p]) await world.hold[p];   // a request held until the test releases it
    if (world.fail) { const res = world.fail(p, init); if (res) return res; }
    if (p === '/rest/api/3/myself') return ok(world.me || ME);
    if (p === '/rest/api/3/project/search') return ok({ values: world.projects, isLast: true });
    if (p === '/rest/api/3/priority') return ok([]);
    if (p === FIELDS_PATH) return ok(world.fields || []);
    if (p === '/rest/agile/1.0/board') return ok({ values: world.boards || [], isLast: true });
    let a = /^\/rest\/agile\/1\.0\/board\/(\d+)\/sprint$/.exec(p);
    if (a) return ok({ values: (world.sprints || {})[a[1]] || [], isLast: true });
    if ((a = /^\/rest\/api\/3\/project\/(\w+)\/versions$/.exec(p))) return ok(world.versions || []);
    if (p === '/rest/api/3/search/jql') {
      if (world.gate) await world.gate;
      const jql = body.jql; let m;
      if ((m = /^project = "(\w+)" AND issuetype = Epic/.exec(jql))) return ok({ issues: world.epics[m[1]] || [] });
      if ((m = /^parent in \(([^)]*)\)/.exec(jql))) { const ks = m[1].split(', '); return ok({ issues: world.children.filter((c) => ks.includes(c.fields.parent.key)) }); }
      if (/^assignee = currentUser\(\) AND updated >= "-\d+m"$/.test(jql)) return ok({ issues: world.mine || [] });
      if (/^project = "(\w+)" AND updated >= /.test(jql)) return ok({ issues: world.updated || [] });
      // sprint and version modes: world.inPeriod maps a period clause to its member issues
      if ((m = /^project = "(\w+)" AND ((?:sprint|fixVersion) .+)$/.exec(jql))) { const ip = world.inPeriod || {}; return ok({ issues: ip[`${m[1]}|${m[2]}`] || ip[m[2]] || [] }); }
      if ((m = /^key in \(([^)]*)\)(?: AND (.+))?$/.exec(jql))) {
        const ks = m[1].split(', ');
        const pool = m[2] ? (world.inPeriod || {})[m[2]] || [] : [...Object.values(world.epics).flat(), ...world.children];
        return ok({ issues: pool.filter((i) => ks.includes(i.key)) });
      }
      if (world.search && /^text ~ /.test(jql)) return world.search(body, ok);
      // Needs you's comment search: world.needsHits, the keys it finds (looked up as /issue/<key> is)
      if (/^comment ~ currentUser\(\) AND updated >= "-\d+m"$/.test(jql)) return ok({ issues: (world.needsHits || []).map((k) => allIssues(world).find((x) => x.key === k)).filter(Boolean) });
      // and its search for the tickets she reported: world.reported, those updated in the minutes it asks for, which the site counts by its own clock
      if ((m = /^reporter = currentUser\(\) AND \(assignee != currentUser\(\) OR assignee is EMPTY\) AND updated >= "-(\d+)m"$/.exec(jql))) {
        return ok({ issues: (world.reported || []).filter((i) => Date.parse(i.fields.updated) >= siteTime(clock) - m[1] * 60000) });
      }
      if (/^issuekey in issueHistory\(\) ORDER BY lastViewed DESC$/.test(jql)) return ok({ issues: (world.recent || []).slice(0, body.maxResults) });
      // a folder's: as many as it asked for, with a token for the next page while there are more
      if (jql === ASSIGNED || jql === FILED) {
        const all = world[jql === ASSIGNED ? 'assigned' : 'filed'] || [], at = Number(body.nextPageToken) || 0, to = at + body.maxResults;
        return ok({ issues: all.slice(at, to), ...(to < all.length ? { nextPageToken: String(to) } : {}) });
      }
      return ok({ issues: [] });
    }
    let m = /^\/rest\/api\/3\/issue\/([^/]+)\/remotelink$/.exec(p);
    if (m) return ok(((world.remoteLinks || {})[m[1]] || []).map((l) => ({ object: l })));
    m = /^\/rest\/api\/3\/issue\/([^/]+)\/comment$/.exec(p);
    if (m) {
      const cs = (world.comments || {})[m[1]] || [];
      if (init.method !== 'POST') return ok({ comments: cs, total: cs.length });
      const at = siteTime(clock).toISOString(), c = { id: `new-${cs.length + 1}`, author: world.me || ME, created: at, updated: at, body: body.body };
      world.comments = { ...world.comments, [m[1]]: [...cs, c] };
      return world.garbled ? new Response('<html>', { status: 201 }) : ok(c);   // world.garbled: taken, and the answer can't be read
    }
    m = /^\/rest\/api\/3\/issue\/([^/]+)\/changelog$/.exec(p);
    if (m) {
      const all = (world.changelog || {})[m[1]] || []; const from = Number(u.searchParams.get('startAt')) || 0; const max = Number(u.searchParams.get('maxResults')) || 100;
      return ok({ values: all.slice(from, from + max), total: all.length });
    }
    m = /^\/rest\/api\/3\/issue\/([^/]+)$/.exec(p);
    if (m) { const i = allIssues(world).find((x) => x.key === m[1]); return i ? ok(i) : new Response('{}', { status: 404 }); }
    return new Response('{}', { status: 404 });
  };
  fetch.calls = calls;
  return fetch;
}

const DEMO_SPACE = { id: '2001', key: 'DEMO', name: 'Demo Space', type: 'global', homepageId: '1001' };
/** The fake's Confluence, under /wiki (an API token) or /ex/confluence/<cloud>/wiki (a token file). */
async function wiki(world, p, u, ok) {
  if (world.wikiHold && world.wikiHold[p]) await world.wikiHold[p];   // held until the test releases it
  if (world.wikiFail) { const r = world.wikiFail(p, u); if (r) return r; }
  const spaces = world.spaces || [DEMO_SPACE];
  if (p === '/api/v2/spaces') { const k = u.searchParams.get('keys'); return ok({ results: k ? spaces.filter((x) => x.key === k) : spaces, _links: {} }); }
  if (/^\/api\/v2\/spaces\/\d+\/pages$/.test(p)) return ok({ results: world.rootPages || [{ id: '1001', title: 'Demo Home' }], _links: {} });
  const m = /^\/api\/v2\/(?:pages|folders)\/(\d+)\/direct-children$/.exec(p);
  if (m) return ok({ results: (world.childPages || {})[m[1]] || [], _links: {} });
  if (world.wikiPages && world.wikiPages[p]) return ok(world.wikiPages[p]);   // a page's own endpoints, when a test has them
  if (p === '/rest/api/search') {
    const cql = u.searchParams.get('cql');
    const all = (/^mention = currentUser\(\)/.test(cql) ? world.mentionHits : /^creator = currentUser\(\)/.test(cql) ? world.myPages : /^siteSearch ~ /.test(cql) ? world.confSearch : /^id in recentlyViewedContent\(10\) AND type = page$/.test(cql) ? world.recentPages : null) || [];
    const from = Number(u.searchParams.get('start')) || 0; const limit = Number(u.searchParams.get('limit')) || 25;
    return ok({ results: all.slice(from, from + limit), totalSize: all.length });
  }
  return new Response('{}', { status: 404 });
}
/** A v1 search result: a page, or a comment on the page `container`. */
const chit = (id, o = {}) => ({ lastModified: o.at || '2027-01-15T11:00:00.000Z', content: { id, type: o.type || 'page', title: o.title || `Page ${id}`, space: { key: 'DEMO' },
  container: o.container ? { id: o.container } : undefined, version: { by: o.by || OTHER }, _links: { webui: `/spaces/DEMO/pages/${id}` } } });

/** Timers the pollers use: nothing fires by itself; fire() runs what is due. */
function fakeTimers() {
  let n = 0; const pending = new Map();
  return { pending, set: (fn, ms) => { pending.set(++n, { fn, ms }); return n; }, clear: (id) => { pending.delete(id); },
    fire() { const due = [...pending.values()]; pending.clear(); for (const t of due) t.fn(); },
    delays: () => [...pending.values()].map((t) => t.ms).sort((a, b) => a - b) };
}

const ATL_COMMAND = 'atlascode.jira.showIssueForKey';
const ATL_TYPE = 'mainThreadWebview-react';
/** Installs a fake Atlassian extension: its command opens a "react" webview tab titled with the key, or rejects. */
function atlassian(o = {}) {
  ui.extensions['atlassian.atlascode'] = { id: 'atlassian.atlascode' };
  const tabs = {};
  ui.commands[ATL_COMMAND] = async (key) => {
    if (o.reject) throw new Error(o.reject);
    // o.stuck: as Atlassian's page whose Jira client failed: it opens untitled ("Jira Issue") and keeps that title
    if (o.stuck) { tabs[key] = ui.openTab({ label: ATL_DEFAULT_TITLE, viewType: ATL_TYPE }); return; }
    tabs[key] = tabs[key] && tabs[key].group.tabs.includes(tabs[key]) ? (ui.activateTab(tabs[key]), tabs[key]) : ui.openTab({ label: key, viewType: ATL_TYPE });
  };
  return tabs;
}
const ATL_DEFAULT_TITLE = 'Jira Issue';
const ATL_WATCH_MS = 15000;
/** Fires only the Atlassian watch timers (the pollers' timers stay pending). */
const fireWatch = (h) => { for (const [id, t] of [...h.timers.pending]) if (t.ms === ATL_WATCH_MS) { h.timers.pending.delete(id); t.fn(); } };
const RESTART = 'workbench.action.restartExtensionHost';
const LOST = (key) => `The Atlassian extension lost its Jira sign-in, so ${key} opened in jay's view.`;
const atlCalls = () => ui.executed.filter((c) => c[0] === ATL_COMMAND);
const seenAt = (h, key) => { try { const t = JSON.parse(fs.readFileSync(path.join(h.dataDir, 'seen.json'), 'utf8')).tickets[key]; return t ? t.seen : null; } catch (_) { return null; } };

const running = [];
function start(o = {}) {
  for (const k of Object.keys(ui.config)) delete ui.config[k];
  for (const k of Object.keys(ui.workspaceConfig)) delete ui.workspaceConfig[k];
  Object.assign(ui.workspaceConfig, o.workspaceConfig || {});
  ui.panels.length = 0; ui.inputs.length = 0; ui.inputOptions.length = 0; ui.out.length = 0; ui.watchers.length = 0;
  ui.infos.length = 0; ui.executed.length = 0; ui.resetTabs(); ui.closedTabs.length = 0; ui.infoItems.length = 0; ui.infoAnswer = null;
  for (const k of Object.keys(ui.extensions)) delete ui.extensions[k];
  delete ui.commands[ATL_COMMAND];
  ui.focused = o.focused !== undefined ? o.focused : true;
  const home = o.home || fs.mkdtempSync(path.join(os.tmpdir(), 'jay-host-'));
  const world = Object.assign({
    projects: [{ key: 'DEMO', name: 'Demo' }, { key: 'OTH', name: 'Other' }],
    epics: { DEMO: [raw('DEMO-1', { epic: true })] },
    children: [raw('DEMO-2', { parent: 'DEMO-1', assignee: OTHER })],
  }, o.world);
  const clock = { t: o.t || Date.UTC(2027, 0, 15, 12), off: o.off };
  const fetch = jira(world, clock);
  const sec = o.secrets || secrets();
  if (!o.signedOut) { sec.m.set('jay.email', 'ann@example.com'); sec.m.set('jay.apiToken', 'tok-api'); ui.config['jira.site'] = SITE; }
  if (!o.confluence) ui.config['jira.confluence.enabled'] = false;   // the Jira tests run without Confluence's pollers
  Object.assign(ui.config, o.config || {});
  const gs = o.gs || memento();
  const stored = Object.assign({ 'jay.project': 'DEMO', 'jay.quarter': 'any' }, o.stored);
  for (const [k, v] of Object.entries(stored)) if (v !== undefined) gs.update(k, v);
  const timers = fakeTimers();
  const context = { extensionUri: vscode.Uri.file(path.join(__dirname, '..')), globalState: gs, workspaceState: o.ws || memento(), secrets: sec, subscriptions: [] };
  if (o.services) context.services = o.services;   // what Agentic Works' other parts, and its root, offer this one
  // Needs you's folder: always a throwaway one, never ~/.config/agentic-works
  const configDir = o.configDir || fs.mkdtempSync(path.join(os.tmpdir(), 'jay-config-'));
  // the folder's watcher never keeps the test process alive: a test may leave an earlier window running
  const watch = (dir, fn) => fs.watch(dir, { persistent: false }, fn);
  const api = ext.activate(context, { fetch, home: o.defaultHome ? undefined : home, configDir, watch, now: () => clock.t, run: o.run || (async () => ({ code: 1, timedOut: false, stderr: '' })), timers, restoreGraceMs: o.restoreGraceMs, handOverMs: o.handOverMs });
  newest = context;
  // o.noSidebar: the sidebar not opened yet
  const view = o.noSidebar ? null : ui.resolveSidebar();
  const h = { api, context, fetch, home, world, secrets: sec, gs, clock, timers, view, cacheDir: path.join(home, '.cache', 'agentic-works'), copiesDir: path.join(home, '.cache', 'agentic-works', 'copies', 'jira'), dataDir: path.join(home, '.local', 'share', 'agentic-works', 'jira'), configDir, needsDir: path.join(configDir, 'jira', 'needs') };
  running.push(h);
  return h;
}
// every window the test left running: the newest, then those before it
test.afterEach(() => {
  ext.deactivate();
  for (const h of running.splice(0)) if (h.context.subscriptions.length) { h.api.dispose(); unregister(h.context); }
  for (const p of ui.panels) p.dispose();
});
const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));
// one tab per kind: a tab is labelled by its kind, with a character that shows as nothing for a title of its own (savedTabs.js)
const OWN = '\u2064', TICKET = 'Jira' + OWN, PAGE = 'Confluence' + OWN;
const DRAFT = '\u2060';   // and one more while its page has an editor open, or text in its comment box
// so which ticket a tab holds is read from its document's title, the key
const keyOf = (p) => { const m = /<title>([^<]*)<\/title>/.exec(p.webview.html); return m ? m[1] : null; };
const lastState = (view) => view.webview.posted.filter((m) => m.type === 'state').at(-1);
// Needs you's own searches (note 621) ask for the summary alone; the tree's, the tabs' and the mine poll's ask for more
const needsSearch = (c) => !!c.fields && c.fields.length === 1 && c.fields[0] === 'summary';
const keysOf = (st) => st.groups.flatMap((g) => g.nodes).map((n) => n.key);
const JWT = (payload) => ['{"alg":"none"}', JSON.stringify(payload), 's'].map((x, i) => (i < 2 ? Buffer.from(x).toString('base64url') : x)).join('.');
function tokenFile(home, token = JWT({ sub: 'x' })) {
  const f = path.join(home, 'creds.json');
  fs.writeFileSync(f, JSON.stringify({ access_token: token, cloud_id: 'cloud-1', jira_url: SITE }), { mode: 0o600 });
  return f;
}

/** Submits the sidebar's sign-in form; resolves with the host's signInResult for it. */
async function submitForm(h, site, email, token) {
  const n = h.view.webview.posted.length;
  h.view.webview._receive({ type: 'signInForm', site, email, token });
  for (let i = 0; i < 100; i++) {
    const r = h.view.webview.posted.slice(n).find((m) => m.type === 'signInResult');
    if (r) return r;
    await settle(5);
  }
  throw new Error('no signInResult');
}

test('signed out shows the form; a form sign-in stores secrets only after myself succeeds', async () => {
  const h = start({ signedOut: true, config: { 'jira.site': SITE } });
  await settle();
  let st = lastState(h.view);
  assert.strictEqual(st.signedIn, false);
  assert.strictEqual(st.signInForm, true, 'no token file: the form');
  assert.strictEqual(st.site, SITE, 'the site is prefilled from jira.site');
  assert.strictEqual(h.fetch.calls.length, 0, 'no requests while signed out');

  h.world.reject = true;
  let r = await submitForm(h, SITE + '/', 'ann@example.com', 'bad-token');
  assert.deepStrictEqual(r, { type: 'signInResult', ok: false, error: "Couldn't sign in: the email or API token was rejected" });
  assert.strictEqual(h.secrets.m.size, 0, 'nothing stored when myself fails');
  assert.ok(!ui.out.some((l) => /^error: /.test(l)), 'the error goes to the form, not a notification');

  h.world.reject = false;
  ui.config['jira.site'] = undefined;
  const before = h.fetch.calls.length;
  r = await submitForm(h, ' ' + SITE + ' ', ' ann@example.com ', ' tok-good ');
  assert.deepStrictEqual(r, { type: 'signInResult', ok: true, error: null });
  await settle();
  const myself = h.fetch.calls.slice(before).filter((c) => c.url.endsWith('/myself')).length;
  assert.strictEqual(myself, 3, "one check before storing, one for the session, one by Needs you's poll: writing jira.site does not restart again");
  assert.strictEqual(h.secrets.m.get('jay.email'), 'ann@example.com');
  assert.strictEqual(h.secrets.m.get('jay.apiToken'), 'tok-good');
  assert.strictEqual(ui.config['jira.site'], SITE);
  st = lastState(h.view);
  assert.strictEqual(st.signedIn, true);
  assert.strictEqual(st.accountTip, 'Signed in as ann@example.com (API token)');
  assert.deepStrictEqual(keysOf(st), ['DEMO-1']);
  const last = h.fetch.calls.at(-1);
  assert.ok(last.url.startsWith(SITE + '/rest/api/3/'));
  assert.strictEqual(last.auth, 'Basic ' + Buffer.from('ann@example.com:tok-good').toString('base64'));
  const page = JSON.stringify(h.view.webview.posted);
  assert.ok(!page.includes('tok-good') && !page.includes('bad-token'), 'the token is never sent to the page');
  assert.ok(!ui.out.some((l) => l.includes('tok-good') || l.includes('bad-token')), 'nor logged');
});

test('the form: a bad site shape or a missing field is an inline error, and nothing is asked of Jira', async () => {
  const h = start({ signedOut: true });
  await settle();
  for (const site of ['http://example.atlassian.net', 'example.atlassian.net', 'https://example.atlassian.net/jira', 'https://exa mple.net']) {
    const r = await submitForm(h, site, 'ann@example.com', 'tok-x');
    assert.deepStrictEqual(r, { type: 'signInResult', ok: false, error: 'The site URL must look like https://yourcompany.atlassian.net' }, site);
  }
  let r = await submitForm(h, SITE, '', 'tok-x');
  assert.strictEqual(r.error, 'Fill in the site URL, email and API token.');
  r = await submitForm(h, SITE, 'ann@example.com', 42);
  assert.strictEqual(r.error, 'Fill in the site URL, email and API token.', 'a token that is not a string');
  assert.strictEqual(h.fetch.calls.length, 0);
  assert.strictEqual(h.secrets.m.size, 0);
  assert.ok(!ui.out.some((l) => /^error: /.test(l)));
});

test('the form: Jira unreachable is an inline error; the host opens no token page, which is VS Code\'s to open', async () => {
  const h = start({ signedOut: true });
  await settle();
  h.world.fail = (p) => { if (p === '/rest/api/3/myself') throw new TypeError('fetch failed'); };
  const r = await submitForm(h, SITE, 'ann@example.com', 'tok-x');
  assert.deepStrictEqual(r, { type: 'signInResult', ok: false, error: "Couldn't sign in: couldn't reach the site" });
  assert.strictEqual(lastState(h.view).signedIn, false);
  ui.opened.length = 0;
  // the form's Create one is a link, which VS Code opens itself; the host opening it as well opened it twice (2026-12-05)
  h.view.webview._receive({ type: 'openTokenPage' });
  h.view.webview._receive({ type: 'openTokenPage', url: 'https://evil.example' });
  await settle(5);
  assert.deepStrictEqual(ui.opened, []);
});

test('Jira: Sign In opens no input box: it reveals the Jira view and focuses the form', async () => {
  const h = start({ signedOut: true });
  await settle();
  h.view.webview._receive({ type: 'ready' });
  const n = h.view.webview.posted.length;
  await ui.commands['jay.signIn']();
  assert.strictEqual(ui.inputOptions.length, 0, 'no input box');
  assert.ok(ui.executed.some((c) => c[0] === 'workbench.view.extension.jay'), 'the Jira view is revealed');
  assert.deepStrictEqual(h.view.webview.posted.slice(n).filter((m) => m.type === 'focusSignIn'), [{ type: 'focusSignIn' }]);

  // signed in: the form opens above the tree, to sign in again; Cancel closes it
  const g = start();
  await settle();
  assert.strictEqual(lastState(g.view).formOpen, false);
  await ui.commands['jay.signIn']();
  assert.strictEqual(lastState(g.view).formOpen, true);
  assert.strictEqual(lastState(g.view).signedIn, true);
  g.view.webview._receive({ type: 'signInCancel' });
  assert.strictEqual(lastState(g.view).formOpen, false);
  await ui.commands['jay.signIn']();
  const r = await submitForm(g, SITE, 'ann@example.com', 'tok-two');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(lastState(g.view).formOpen, false, 'a sign-in closes it');
});

test('Jira: Sign In before the page is ready focuses the form once it is', async () => {
  const h = start({ signedOut: true });
  await settle();
  await ui.commands['jay.signIn']();
  assert.ok(!h.view.webview.posted.some((m) => m.type === 'focusSignIn'), 'not sent to a page that is not up');
  h.view.webview._receive({ type: 'ready' });
  assert.strictEqual(h.view.webview.posted.at(-1).type, 'focusSignIn', 'after the state');
  h.view.webview._receive({ type: 'ready' });
  assert.strictEqual(h.view.webview.posted.filter((m) => m.type === 'focusSignIn').length, 1, 'once');
});

test('with a token file, Sign In tries the file again as before, no form', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-tf-'));
  const h = start({ home, signedOut: true, config: { 'jira.signIn.tokenFile': '~/creds.json' } });
  await settle();
  assert.strictEqual(lastState(h.view).signInForm, false, 'the Sign In button, not the form');
  await ui.commands['jay.signIn']();
  assert.ok(ui.out.some((l) => /^error: jay couldn't sign in: /.test(l)), 'a missing file: a notification, as before');
  assert.ok(!ui.executed.some((c) => c[0] === 'workbench.view.extension.jay'));
  assert.strictEqual(ui.inputOptions.length, 0);
  h.view.webview._receive({ type: 'signInForm', site: SITE, email: 'ann@example.com', token: 'tok-x' });
  await settle();
  assert.strictEqual(h.secrets.m.size, 0, 'the form is ignored while a token file is set');
  tokenFile(home);
  h.view.webview._receive({ type: 'signIn' });
  await settle();
  assert.strictEqual(lastState(h.view).signedIn, true, "the page's Sign In button retries the file");
});

// the address alone (Sean, 2026-12-25: "remove the signed in as and token file part?"); its tooltip says the rest
test('the account line shows the email Jira reports, else the sign-in email, else the name; its tooltip, which sign-in it is', async () => {
  const line = (h) => { const st = lastState(h.view); return [st.account, st.accountTip]; };
  let h = start({ world: { me: { ...ME, emailAddress: 'ann.jira@example.com' } } });
  await settle();
  assert.deepStrictEqual(line(h), ['ann.jira@example.com', 'Signed in as ann.jira@example.com (API token)']);
  h = start({});
  await settle();
  assert.deepStrictEqual(line(h), ['ann@example.com', 'Signed in as ann@example.com (API token)'], 'myself has no email: the sign-in email');
  // a token file names nobody: the name
  h = start({ config: { 'jira.signIn.tokenFile': tokenFile(fs.mkdtempSync(path.join(os.tmpdir(), 'jay-name-'))) } });
  await settle();
  assert.deepStrictEqual(line(h), ['Ann Example', 'Signed in as Ann Example (token file)']);
  // once Jira refuses the sign-in there is neither, and once he has signed out
  h.world.reject = true; await ui.commands['jay.refresh'](); await settle();
  assert.strictEqual(lastState(h.view).signedIn, false); assert.deepStrictEqual(line(h), [null, null]);
  await ui.commands['jay.signOut'](); await settle();
  assert.deepStrictEqual(line(h), [null, null]);
});

test('env token file: JIRA_USERNAME is the fallback email', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-env-'));
  const file = path.join(home, 'env');
  fs.writeFileSync(file, `JIRA_URL=${SITE}\nJIRA_USERNAME=env.ann@example.com\nJIRA_API_TOKEN=tok-env\n`, { mode: 0o600 });
  const h = start({ config: { 'jira.signIn.tokenFile': file } });
  await settle();
  assert.strictEqual(lastState(h.view).accountTip, 'Signed in as env.ann@example.com (token file)');
});

test('jira.site, jira.signIn.tokenFile and jira.signIn.refreshCommand are read from user settings only', async () => {
  // a repo's .vscode/settings.json points the token at another site: ignored
  let h = start({ workspaceConfig: { 'jira.site': 'https://other.example.net' } });
  await settle();
  assert.ok(h.fetch.calls.length > 0);
  for (const c of h.fetch.calls) assert.ok(c.url.startsWith(SITE + '/'), c.url);
  // ... or at a token file of its own: the API token stays in use and nothing is watched
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-ws-'));
  h = start({ workspaceConfig: { 'jira.signIn.tokenFile': tokenFile(home) } });
  await settle();
  assert.strictEqual(lastState(h.view).accountTip, 'Signed in as ann@example.com (API token)');
  assert.strictEqual(ui.watchers.length, 0);
  for (const c of h.fetch.calls) assert.ok(c.url.startsWith(SITE + '/'), c.url);
  // ... or chooses the refresh command for an expired token file: never run
  const ran = [];
  const file = tokenFile(home, JWT({ sub: 'x', exp: 1 }));
  h = start({ config: { 'jira.signIn.tokenFile': file }, workspaceConfig: { 'jira.signIn.refreshCommand': 'touch /tmp/owned' },
    run: async (cmd) => { ran.push(cmd); return { code: 1, timedOut: false, stderr: '' }; } });
  await settle();
  assert.deepStrictEqual(ran, []);
  // the user's own refresh command is the one run
  h = start({ config: { 'jira.signIn.tokenFile': file, 'jira.signIn.refreshCommand': 'my-login --refresh' }, workspaceConfig: { 'jira.signIn.refreshCommand': 'touch /tmp/owned' },
    run: async (cmd) => { ran.push(cmd); return { code: 1, timedOut: false, stderr: '' }; } });
  await settle();
  assert.deepStrictEqual([...new Set(ran)], ['my-login --refresh']);
});

test('token file setting wins over secrets', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-tf-'));
  const token = JWT({ sub: 'tf' });
  const file = tokenFile(home, token);
  const h = start({ config: { 'jira.signIn.tokenFile': file } });
  await settle();
  assert.ok(h.fetch.calls.length > 0);
  for (const c of h.fetch.calls) {
    assert.ok(c.url.startsWith('https://api.atlassian.com/ex/jira/cloud-1/rest/api/3/'), c.url);
    assert.strictEqual(c.auth, 'Bearer ' + token);
  }
  assert.strictEqual(lastState(h.view).accountTip, 'Signed in as Ann Example (token file)');
  assert.strictEqual(ui.watchers.length, 1, 'the token file is watched');
});

test('SignInNeeded stops polling and a token file change resumes', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-tf-'));
  const file = tokenFile(home);
  const h = start({ config: { 'jira.signIn.tokenFile': '~/creds.json' }, world: { reject: true } });
  await settle();
  assert.strictEqual(lastState(h.view).error, 'Sign in again with the tool that writes the token file', 'a missing token file');
  // ~ expands to deps.home
  fs.copyFileSync(file, path.join(h.home, 'creds.json'));
  await ui.commands['jay.refresh']();
  await settle();
  const st = lastState(h.view);
  assert.strictEqual(st.signedIn, false);
  assert.strictEqual(st.error, 'Sign in again with the tool that writes the token file');
  assert.deepStrictEqual(h.timers.delays(), [30000], 'all three pollers stopped; only the token file check is waiting');
  const n = h.fetch.calls.length;
  h.timers.fire(); await settle();
  assert.strictEqual(h.fetch.calls.length, n, 'no polls while signed out');

  h.world.reject = false;
  fs.writeFileSync(path.join(h.home, 'creds.json'), JSON.stringify({ access_token: JWT({ sub: 'new' }), cloud_id: 'cloud-1', jira_url: SITE }));
  ui.watchers.at(-1).changed.fire({});
  await settle();
  assert.strictEqual(lastState(h.view).signedIn, true);
  assert.strictEqual(lastState(h.view).error, null);
  assert.ok(h.fetch.calls.length > n, 'polling resumed');
  assert.strictEqual(h.timers.pending.size, 5, 'the three pollers and Needs you\'s two');
});

const EXPIRED = () => JWT({ sub: 'x', exp: Math.floor(Date.UTC(2027, 0, 15, 12) / 1000) - 3600 });
function rewrite(file, token, bump = 5000) {   // another tool's atomic temp+rename: new inode and mtime, no watcher event
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ access_token: token, cloud_id: 'cloud-1', jira_url: SITE }));
  const t = new Date(Date.now() + bump); fs.utimesSync(tmp, t, t);
  fs.renameSync(tmp, file);
}

test('expired token file, no refresh command: a renewed file is noticed by the 30 s check without a watcher event', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-tfm-'));
  const file = tokenFile(home, EXPIRED());
  const h = start({ home, config: { 'jira.signIn.tokenFile': file } });
  await settle();
  assert.strictEqual(lastState(h.view).signedIn, false);
  assert.strictEqual(lastState(h.view).error, 'Sign in again with the tool that writes the token file');
  assert.deepStrictEqual(h.timers.delays(), [30000], 'the file is checked every 30 s');
  h.timers.fire(); await settle();   // unchanged: stays signed out, checks again
  assert.strictEqual(lastState(h.view).signedIn, false);
  assert.deepStrictEqual(h.timers.delays(), [30000]);
  rewrite(file, JWT({ sub: 'fresh' }));
  h.timers.fire(); await settle();
  assert.strictEqual(lastState(h.view).signedIn, true, 'signed in again');
  assert.strictEqual(h.timers.pending.size, 5, 'only the pollers (and Needs you\'s two): no file check once running');
});

test('a token file that appears later is noticed by the 30 s check', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-tfa-'));
  const file = path.join(home, 'creds.json');
  const h = start({ home, config: { 'jira.signIn.tokenFile': file } });
  await settle();
  assert.strictEqual(lastState(h.view).signedIn, false);
  assert.deepStrictEqual(h.timers.delays(), [30000]);
  tokenFile(home);
  h.timers.fire(); await settle();
  assert.strictEqual(lastState(h.view).signedIn, true);
});

test('the token file check stops on Sign Out, on a token file setting change, and on dispose', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-tfs-'));
  const file = tokenFile(home, EXPIRED());
  let h = start({ home, config: { 'jira.signIn.tokenFile': file } });
  await settle();
  assert.deepStrictEqual(h.timers.delays(), [30000]);
  await ui.commands['jay.signOut']();
  assert.strictEqual(h.timers.pending.size, 0, 'Sign Out');
  ext.deactivate(); running.length = 0;

  h = start({ home, config: { 'jira.signIn.tokenFile': file } });
  await settle();
  assert.deepStrictEqual(h.timers.delays(), [30000]);
  ui.setConfig('jira.signIn.tokenFile', '');
  await settle();
  assert.strictEqual(h.timers.pending.size, 5, 'the setting changed away from the token file: only the pollers, Needs you\'s two among them (API token sign-in)');

  h = start({ home, config: { 'jira.signIn.tokenFile': file } });
  await settle();
  assert.deepStrictEqual(h.timers.delays(), [30000]);
  ext.deactivate(); running.length = 0;
  assert.strictEqual(h.timers.pending.size, 0, 'dispose');
});

// ---- a token file that Agentic Works keeps (note 140): its long-lived token is in VS Code's storage, and the part has
// the keeper renew it, through the service `signIns`, instead of running the refresh command
const GOOD = (sub = 'good') => JWT({ sub, exp: Math.floor(Date.UTC(2027, 0, 15, 12) / 1000) + 3600 });
let writes = 0;
/** Writes the file as the keeper does: whole, and never twice with the same time. No token: the service refused it. */
function writeKept(home, token, scope) {
  const file = path.join(home, 'creds.json'), t = new Date(Date.now() + 1000 * ++writes);
  fs.writeFileSync(file + '.tmp', JSON.stringify({ access_token: token, kept_by: { app: 'Acme Works', id: 'i1' }, cloud_id: 'cloud-1', jira_url: SITE, scope }));
  fs.utimesSync(file + '.tmp', t, t); fs.renameSync(file + '.tmp', file);
  return file;
}
/**
 * A window whose token file is kept, with o.token in it, or one that ended an hour ago. renew(how, write) is what the
 * keeper does and says, and `asked` has each question. No keeper is there when `renew` is null.
 */
function startKept(renew, o = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-kept-')), file = writeKept(home, o.token || EXPIRED(), o.scope), write = (token) => writeKept(home, token);
  const registry = new Services({ log: () => {} }), asked = [], ran = [];
  if (renew) registry.offer('root', 'signIns', { renew: async (at, how) => { asked.push([at, how]); return renew(how, write); } });
  const h = start({ home, services: registry.forPart('jira'), run: async (cmd) => { ran.push(cmd); return { code: 1, timedOut: false, stderr: '' }; }, ...o,
    config: { 'jira.signIn.tokenFile': '~/creds.json', 'jira.signIn.refreshCommand': 'your-login --refresh', ...o.config } });
  return { ...h, file, write, registry, asked, ran };
}
const answer = (how) => ({ how, app: 'the name is read in the file' });
/** The end of one round of a test: the refresh command never ran. */
const closeKept = (h) => { assert.deepStrictEqual(h.ran, []); ext.deactivate(); running.length = 0; assert.strictEqual(h.registry.uses.size, 0, 'its uses of the services end with it'); };
const looks = (h) => { const st = lastState(h.view); return [st.signedIn, st.error, st.note]; };
const OUT = (text = null) => [false, text, null], IN = [true, null, null], OFFLINE_NOW = [true, null, 'Offline, retrying'];
const errorsShown = () => ui.out.filter((l) => l.startsWith('error: '));
/** Who had the keeper asked, in turn: the user, each time, and requests, which may share a question or not. */
const askers = (h) => h.asked.map(([, q]) => (q.byUser ? 'the user' : 'a request')).filter((who, i, all) => who === 'the user' || who !== all[i - 1]);
const connection = async () => (await ui.commands['jay.connectionState']()).rows[0];
const sentWith = (h, from = 0) => [...new Set(h.fetch.calls.slice(from).map((c) => c.auth))];
const until = async (is) => { for (let i = 0; i < 1000 && !is(); i++) await settle(5); assert.ok(is(), 'it came about'); };
/** The 20 waits of a second each for a file that another VS Code keeps: here they take no time, and are counted. */
function quickWaits(tt) {
  const real = global.setTimeout, waits = { n: 0 };
  global.setTimeout = (fn, ms, ...a) => { if (ms === 1000) waits.n++; return real(fn, ms === 1000 ? 0 : ms, ...a); };
  tt.after(() => { global.setTimeout = real; });
  return waits;
}

const KEPT_TEXTS = [
  ['closed', "Your sign-in is in the computer's keyring, which is closed. Restart VS Code and enter the keyring's password, or sign in again."],
  ['unread', "Your sign-in is in VS Code's storage, which can't be read. Restart VS Code, or sign in again."],
  ['elsewhere', 'This sign-in is kept by another VS Code on this computer (Acme Works). Open that one, or sign in here.'],
  ['refused', 'Sign in again with the tool that writes the token file'],
];
test("a kept token file, its token ended: the view says why it isn't renewed, and so does Sign In", async (tt) => {
  quickWaits(tt);
  for (const [how, text] of KEPT_TEXTS) {
    const h = startKept(() => answer(how));
    await until(() => lastState(h.view).error);
    assert.deepStrictEqual(looks(h), OUT(text)); assert.deepStrictEqual(h.timers.delays(), [30000], 'only the look at the file every 30 s');
    assert.ok(h.asked.length > 0 && h.asked.every(([at, q]) => at === h.file && Object.keys(q).length === 0), 'asked for a token, by nobody in particular');
    await ui.commands['jay.signIn']();
    assert.deepStrictEqual(errorsShown(), [`error: jay couldn't sign in: ${text}`]);
    assert.deepStrictEqual(looks(h), OUT(text)); assert.deepStrictEqual(h.timers.delays(), [30000]);
    assert.strictEqual(h.fetch.calls.length, 0, 'Jira never got the ended token');
    closeKept(h);
  }
});

const PRESSES = [
  ['Refresh', () => ui.commands['jay.refresh']()], ["the Connections page's Sign In", () => ui.commands['jay.refresh']({ signIn: true })],
  ['Jira: Sign In', () => ui.commands['jay.signIn']()], ["the view's Sign In", (h) => { h.view.webview._receive({ type: 'signIn' }); }],
];
const pressView = async (h) => { h.view.webview._receive({ type: 'signIn' }); await settle(); };
/** The root's command for the sign-in of the tool that writes the file, until the test ends: `run` stands in for it. */
const TOOL = 'agenticWorks.jiraSignIn', toolRuns = () => ui.executed.filter((c) => c[0] === TOOL);
const withTool = (tt, run = () => {}) => { ui.commands[TOOL] = run; tt.after(() => { delete ui.commands[TOOL]; }); };
/** Writes the file as the tool does once he has signed in: with both its tokens, so nobody keeps it yet. */
function toolWrites(file, token) {
  const t = new Date(Date.now() + 1000 * ++writes);
  fs.writeFileSync(file, JSON.stringify({ access_token: token, refresh_token: 'long-1', cloud_id: 'cloud-1', jira_url: SITE })); fs.utimesSync(file, t, t);
}
test('signed out with a kept token file: Refresh and Sign In have the keeper asked as by the user, and then the file is read again', async () => {
  for (const [name, press] of PRESSES) {
    const g = gate(), h = startKept(async ({ byUser }, write) => { if (!byUser) return answer('closed'); await g.p; write(GOOD()); return answer('fresh'); });
    await settle(); assert.deepStrictEqual(looks(h), OUT(KEPT_TEXTS[0][1]), name);
    h.asked.length = 0;
    const done = press(h); await settle();
    assert.deepStrictEqual(h.asked, [[h.file, { byUser: true }]], name);
    assert.deepStrictEqual([looks(h), lastState(h.view).account], [IN, 'Signing in…'], `${name}: the view shows that it is starting`);
    assert.deepStrictEqual(h.timers.delays(), [], `${name}: and nothing else is under way`); assert.strictEqual(h.fetch.calls.length, 0, name);
    g.release(); await done; await settle();
    assert.deepStrictEqual([looks(h), lastState(h.view).account], [IN, 'Ann Example'], name);
    assert.deepStrictEqual(sentWith(h), ['Bearer ' + GOOD()], name); assert.strictEqual(h.asked.length, 1, name); assert.deepStrictEqual(errorsShown(), [], name);
    closeKept(h);
  }
});

test('signed out with a kept token file: Refresh and Sign In that find no token to use say so at once, and ask Jira nothing', async (tt) => {
  const waits = quickWaits(tt), signedIn = (from) => ui.executed.slice(from).some((c) => c[1] === 'jay.signedIn' && c[2]);
  // the last two: no keeper in the window, and no services of the root's at all
  const none = [[null, KEPT_TEXTS[2][1], {}], [null, KEPT_TEXTS[2][1], { services: undefined }]];
  for (const [name, press] of PRESSES) for (const [how, text, o] of [...KEPT_TEXTS.map(([how, text]) => [how, text, {}]), ...none]) {
    const h = startKept(how && (() => answer(how)), o); await until(() => lastState(h.view).error);
    h.asked.length = 0; waits.n = 0; const n = ui.executed.length;
    await press(h); await settle();
    assert.deepStrictEqual(looks(h), OUT(text), `${name}, ${how}`); assert.strictEqual(waits.n, 0, `${name}, ${how}: no wait for another VS Code`);
    assert.deepStrictEqual(h.asked, how ? [[h.file, { byUser: true }]] : [], `${name}, ${how}: asked once`); assert.strictEqual(h.fetch.calls.length, 0, name);
    assert.ok(!signedIn(n), `${name}, ${how}: nor does he count as signed in for a moment, or the Connections page wouldn't sign him in`);
    assert.deepStrictEqual(h.timers.delays(), [30000], name);
    closeKept(h);
  }
});

test('a Sign Out, a changed setting or a second click while the keeper is asked has the say', async () => {
  for (const [name, press] of PRESSES.filter(([n]) => !/view/.test(n))) {
    const begin = async () => {
      const g = gate(), h = startKept(async ({ byUser }, write) => { if (!byUser) return answer('closed'); await g.p; write(GOOD()); return answer('fresh'); });
      await settle(); const done = press(h); await settle();
      return { h, end: async () => { g.release(); await done; await settle(); } };
    };
    let { h, end } = await begin();
    await ui.commands['jay.signOut'](); await end();
    assert.deepStrictEqual(looks(h), OUT(), `${name}, Sign Out`); assert.strictEqual(h.gs.get('jay.signedOut'), true, name);
    assert.strictEqual(h.fetch.calls.length, 0, name); assert.strictEqual(h.timers.pending.size, 0, name);
    closeKept(h);

    ({ h, end } = await begin());
    const other = tokenFile(fs.mkdtempSync(path.join(os.tmpdir(), 'jay-tf-')), GOOD('other'));
    ui.setConfig('jira.signIn.tokenFile', other); await settle(); await end();
    assert.deepStrictEqual(looks(h), IN, `${name}, another file`); assert.deepStrictEqual(sentWith(h), ['Bearer ' + GOOD('other')], name);
    closeKept(h);

    const calls = [];   // to Jira, after one click and after two
    for (const again of [() => {}, press]) {
      ({ h, end } = await begin());
      const second = again(h); await settle(); await end(); await second; await settle();
      assert.deepStrictEqual(looks(h), IN, name); assert.strictEqual(h.timers.pending.size, 5, name);
      calls.push(h.fetch.calls.map((c) => c.url).sort());
      closeKept(h);
    }
    assert.deepStrictEqual(calls[1], calls[0], `${name}: the first of two clicks asks Jira nothing any more`);
  }
});
test("a Sign Out while a kept token file's sign-in is checked stays one", async () => {
  for (const reject of [false, true]) {
    const g = gate(), h = startKept(({ byUser }, write) => { if (byUser) write(GOOD()); return answer(byUser ? 'fresh' : 'closed'); }, { world: { hold: { '/rest/api/3/myself': g.p } } });
    await settle(); const done = ui.commands['jay.signIn'](); await settle(); assert.strictEqual(h.fetch.calls.length, 1, 'being checked');
    if (reject) h.world.fail = () => new Response('{}', { status: 401 });
    await ui.commands['jay.signOut'](); g.release(); await done; await settle();
    assert.deepStrictEqual(looks(h), OUT()); assert.strictEqual(h.gs.get('jay.signedOut'), true); assert.deepStrictEqual(errorsShown(), []);
    closeKept(h);
  }
});
test("the keeper's own change of the file is no second click: his Sign In goes on, and says how it went", async () => {
  for (const good of [true, false]) {
    const g = gate(), h = startKept(({ byUser }, write) => { if (byUser) write(GOOD()); return answer(byUser ? 'fresh' : 'closed'); }, { world: { hold: { '/rest/api/3/myself': g.p } } });
    await settle(); const done = ui.commands['jay.signIn'](); await settle();
    // VS Code tells of the change a moment later, while the sign-in is checked
    ui.watchers.at(-1).changed.fire({}); await settle();
    if (!good) h.world.fail = () => new Response('{}', { status: 401 });
    g.release(); await done; await settle();
    assert.deepStrictEqual(looks(h), good ? IN : OUT(KEPT_TEXTS[0][1]));
    assert.deepStrictEqual(errorsShown(), good ? [] : [`error: jay couldn't sign in: ${KEPT_TEXTS[0][1]}`]);
    assert.strictEqual(h.api.state.userSignIn, true, "a sign-in he made in this window, so Needs you's folder is this account's");
    closeKept(h);
  }
});

test('what the keeper writes while he waits for it restarts nothing, with a token in it or without', async () => {
  for (const [, press] of PRESSES) for (const [token, how, shows] of [[GOOD(), 'fresh', IN], [EXPIRED(), 'closed', OUT(KEPT_TEXTS[0][1])], [undefined, 'refused', OUT(KEPT_TEXTS[3][1])]]) {
    const g = gate(), h = startKept(async ({ byUser }, write) => { if (!byUser) return answer('closed'); write(token); await g.p; return answer(how); });
    await settle(); const done = press(h); await settle(); const { gen } = h.api.state;
    ui.watchers.at(-1).changed.fire({}); await settle();
    assert.strictEqual(h.api.state.gen, gen, 'no restart'); assert.strictEqual(lastState(h.view).account, 'Signing in…');
    g.release(); await done; await settle(); assert.deepStrictEqual(looks(h), shows);
    closeKept(h);
  }
});
test('a new sign-in that the tool writes while the keeper is asked counts at once, and the answer is not waited for', async (tt) => {
  withTool(tt);
  // written in one go, or half of it first, as a tool may
  for (const [name, press] of PRESSES) for (const halfFirst of [false, true]) {
    const g = gate(), h = startKept(async ({ byUser }) => { if (byUser) await g.p; return answer('closed'); });
    await settle(); const done = press(h); await settle(); assert.strictEqual(lastState(h.view).account, 'Signing in…', name);
    if (halfFirst) { fs.writeFileSync(h.file, '{"access_token":'); ui.watchers.at(-1).changed.fire({}); await settle(); }
    toolWrites(h.file, GOOD('new')); ui.watchers.at(-1).changed.fire({}); await settle();
    assert.deepStrictEqual([looks(h), lastState(h.view).account], [IN, 'Ann Example'], `${name}: signed in while the keeper is still asked`);
    if (!halfFirst) assert.strictEqual(h.api.state.userSignIn, name !== 'Refresh', `${name}: Needs you's folder is this account's only where he is signing in here`);
    const n = h.fetch.calls.length; g.release(); await done; await settle();
    assert.deepStrictEqual(looks(h), IN, name); assert.deepStrictEqual(sentWith(h), ['Bearer ' + GOOD('new')], name); assert.strictEqual(h.fetch.calls.length, n, `${name}: the answer changes nothing`);
    assert.deepStrictEqual(errorsShown(), [], name); assert.deepStrictEqual(toolRuns(), [], name);
    closeKept(h);
  }
});

test("a token file that isn't kept, an env file, an API token and no sign-in at all never reach the keeper; and the tool's sign-in is for the view's Sign In with a file alone", async (tt) => {
  withTool(tt);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-tf-')), env = envFile(home);
  for (const [tokenFileSetting, world, text, runs, signedOut] of [
    [tokenFile(home, EXPIRED()), {}, 'Sign in again with the tool that writes the token file', 1],
    [env, { reject: true }, `Update the Jira API token in ${env}`, 1],
    ['', { reject: true }, 'API token rejected: Jira: Sign In again', 0],
    ['', {}, 'Sign in to Jira', 0, true],
  ]) {
    const h = startKept(() => answer('fresh'), { world, signedOut, config: { 'jira.signIn.tokenFile': tokenFileSetting, 'jira.signIn.refreshCommand': '' } });
    await settle(); assert.deepStrictEqual(looks(h), OUT(text));
    for (const [name, press] of PRESSES) {
      await press(h); await settle(); assert.deepStrictEqual(looks(h), OUT(text), name);
      assert.strictEqual(toolRuns().length, /view/.test(name) ? runs : 0, `${name}: ${text}`);
    }
    assert.deepStrictEqual(h.asked, []);
    closeKept(h);
  }
});

test("a token file that isn't kept: Sign In checks it as ever, and the view stays as it is until that is good", async () => {
  const text = 'Sign in again with the tool that writes the token file', home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-tf-')), file = tokenFile(home, EXPIRED());
  const h = startKept(() => answer('fresh'), { config: { 'jira.signIn.tokenFile': file } }); await settle(); assert.deepStrictEqual(looks(h), OUT(text));
  rewrite(file, GOOD());
  for (const good of [false, true]) {
    const g = gate(); h.world.hold = { '/rest/api/3/myself': g.p }; h.world.fail = good ? null : () => { throw new TypeError('fetch failed'); };
    const done = ui.commands['jay.signIn'](); await settle();
    assert.deepStrictEqual(looks(h), OUT(text), 'while it is checked'); assert.deepStrictEqual(h.timers.delays(), [30000]);
    g.release(); await done; await settle();
    assert.deepStrictEqual(looks(h), good ? IN : OUT(text)); assert.deepStrictEqual(errorsShown(), ["error: jay couldn't sign in: couldn't reach the site"]);
  }
  assert.deepStrictEqual(h.asked, []); assert.strictEqual(h.ran.length > 0, true, 'the refresh command, for its first token');
  ext.deactivate(); running.length = 0;
});

test('a token file that turns out to be kept elsewhere while Sign In checks it: it says who keeps it', async (tt) => {
  quickWaits(tt);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-tf-')), file = tokenFile(home, EXPIRED()); let ends = false;
  const h = startKept(null, { config: { 'jira.signIn.tokenFile': file },
    run: async () => { if (ends) writeKept(home, EXPIRED()); return { code: ends ? 0 : 1, timedOut: false, stderr: '' }; } });
  await until(() => lastState(h.view).error); ends = true; await ui.commands['jay.signIn']();
  assert.deepStrictEqual(errorsShown(), [`error: jay couldn't sign in: ${KEPT_TEXTS[2][1]}`]);
  closeKept(h);
});

test('signed out with a kept token file, and the keeper writes a token: the part is back with its 30 s check, or as the file changes', async () => {
  for (const notice of [(h) => h.timers.fire(), () => ui.watchers.at(-1).changed.fire({})]) {
    const h = startKept(() => answer('closed')); await settle();
    assert.deepStrictEqual(looks(h), OUT(KEPT_TEXTS[0][1])); h.timers.fire(); await settle(); assert.deepStrictEqual(looks(h), OUT(KEPT_TEXTS[0][1]), 'no change yet');
    h.write(GOOD()); notice(h); await settle();
    assert.deepStrictEqual(looks(h), IN); assert.deepStrictEqual(sentWith(h), ['Bearer ' + GOOD()]);
    assert.strictEqual(h.api.state.userSignIn, false, "a file renewed is no sign-in made here, so Needs you's folder stays whose it is");
    closeKept(h);
  }
});
test('signed in, and the token file is written, by the keeper or by the tool: no restart, and the next request has the new token; nor one after a Sign Out', async () => {
  for (const write of [(h) => h.write(GOOD('two')), (h) => toolWrites(h.file, GOOD('two'))]) {
    const h = startKept(() => answer('fresh'), { token: GOOD('one') }); await settle(); assert.deepStrictEqual(looks(h), IN);
    const written = async () => { const { gen } = h.api.state; write(h); ui.watchers.at(-1).changed.fire({}); await settle(); assert.strictEqual(h.api.state.gen, gen, 'no restart'); };
    await written(); const n = h.fetch.calls.length; h.timers.fire(); await settle();
    assert.deepStrictEqual(looks(h), IN); assert.deepStrictEqual(sentWith(h, n), ['Bearer ' + GOOD('two')]);
    await ui.commands['jay.signOut'](); await written(); assert.deepStrictEqual(looks(h), OUT());
    closeKept(h);
  }
});

test("only Refresh, Sign In and Check all have the keeper asked as by the user: not the start, a poll, the 30 s check, the watcher, a changed setting or the Connections page's look", async () => {
  let how = 'closed'; const h = startKept(() => answer(how));
  for (const [what, come] of [
    ['the start', () => {}],
    ['the 30 s check', () => { h.write(EXPIRED()); h.timers.fire(); }],
    ['the watcher', () => { h.write(EXPIRED()); ui.watchers.at(-1).changed.fire({}); }],
    // and offline from here, which signs nobody out, so there are polls to look at
    ['a changed setting', () => { how = 'offline'; ui.setConfig('jira.signIn.refreshCommand', 'your-login --renew'); }],
    ["the Connections page's look", () => { h.clock.t += 61000; return connection(); }],
    ['a poll', () => h.timers.fire()],
  ]) {
    if (what !== 'the start') h.asked.length = 0;
    await come(); await settle();
    assert.ok(h.asked.length > 0, `${what}: asked`); assert.deepStrictEqual(h.asked.filter(([, q]) => Object.keys(q).length), [], what);
  }
  closeKept(h);
});
test('Confluence alone refuses a kept token, and the keeper knows of no better one: Confluence says so, and Jira stays signed in', async () => {
  const h = startKept(() => answer('fresh'), { token: GOOD(), scope: 'read:page:confluence write:page:confluence', confluence: true, world: { wikiFail: () => new Response('{}', { status: 401 }) } });
  for (let i = 0; i < 3; i++) {
    await settle(80); assert.deepStrictEqual([looks(h), lastState(h.view).conf.note], [IN, "Confluence isn't available with this sign-in"]);
    h.timers.fire();
  }
  await settle(); assert.ok(h.asked.length > 0 && h.asked.every(([, q]) => q.refused === GOOD()), 'the keeper is asked about that token');
  closeKept(h);
});

test("a kept token file and a service that can't be reached: offline, not signed out, and back with the next token", async () => {
  const h = startKept(() => answer('offline')); await settle();
  assert.deepStrictEqual(looks(h), OFFLINE_NOW); assert.strictEqual(h.fetch.calls.length, 0);
  h.asked.length = 0; await ui.commands['jay.refresh'](); await settle();
  assert.deepStrictEqual(looks(h), OFFLINE_NOW); assert.deepStrictEqual(askers(h), ['the user', 'a request'], 'Refresh has the keeper try, and then the polls run, as ever');
  h.write(GOOD()); h.timers.fire(); await settle();
  assert.deepStrictEqual(looks(h), IN); assert.deepStrictEqual(sentWith(h), ['Bearer ' + GOOD()]);
  closeKept(h);
});

// A laptop that wakes before its Wi-Fi: the token has ended and the first try failed, so the keeper waits out a gap.
// A poll is answered `offline` until then, and only a question by the user has it try again (note 140)
const CHECK_ALL = ['Check all', () => ui.commands['jay.connectionState']({ fresh: true })], NOW_PRESSES = [PRESSES[0], CHECK_ALL];
/** Good for another hour once GOOD's token has ended. */
const NEXT = (sub = 'next') => JWT({ sub, exp: Math.floor(Date.UTC(2027, 0, 15, 12) / 1000) + 3 * 3600 });
/** Such a window: it was signed in, and is offline since its token ended. byUser(write) is what the keeper does and
 *  says when the user has it asked. h.from: how many requests Jira had got by then. */
async function woken(byUser) {
  const h = startKept((how, write) => (how.byUser ? byUser(write) : answer('offline')), { token: GOOD('one') });
  await settle(); assert.deepStrictEqual(looks(h), IN); assert.deepStrictEqual(h.asked, []);
  h.clock.t += 2 * 3600e3; h.timers.fire(); await settle(); assert.deepStrictEqual(looks(h), OFFLINE_NOW);
  assert.deepStrictEqual(askers(h), ['a request']); h.asked.length = 0;
  return { ...h, from: h.fetch.calls.length };
}
const renews = (write) => { write(NEXT()); return answer('fresh'); };
test('signed in with a kept token file whose keeper waits out a gap: Refresh and Check all have the token renewed at once', async () => {
  for (const [name, press] of NOW_PRESSES) {
    const h = await woken(renews), { gen } = h.api.state;
    await press(h); await settle();
    assert.deepStrictEqual(h.asked, [[h.file, { byUser: true }]], `${name}: asked once, by the user`);
    assert.deepStrictEqual(looks(h), IN, name); assert.deepStrictEqual(sentWith(h, h.from), ['Bearer ' + NEXT()], name);
    assert.strictEqual((await connection()).state, 'connected', name); assert.strictEqual(h.api.state.gen, gen, `${name}: no restart`);
    closeKept(h);
  }
});
test('signed in with a kept token file that has a token to use: Refresh and Check all ask Jira, and the keeper nothing', async () => {
  for (const [name, press] of NOW_PRESSES) {
    const h = startKept(() => answer('offline'), { token: GOOD() }); await settle(); const n = h.fetch.calls.length;
    await press(h); await settle();
    assert.deepStrictEqual(h.asked, [], name); assert.ok(h.fetch.calls.length > n, name); assert.deepStrictEqual(looks(h), IN, name);
    closeKept(h);
  }
});
test('signed in, and the keeper takes its time: Refresh and Check all ask Jira nothing until it has answered', async () => {
  for (const [name, press] of NOW_PRESSES) {
    const g = gate(), h = await woken(async (write) => { await g.p; return renews(write); });
    const done = press(h); await settle();
    assert.deepStrictEqual(h.asked, [[h.file, { byUser: true }]], name); assert.strictEqual(h.fetch.calls.length, h.from, name);
    assert.strictEqual(h.api.state.projectsStale, name === 'Refresh', `${name}: what needs no token is done by then`);
    g.release(); await done; await settle();
    assert.deepStrictEqual(looks(h), IN, name); assert.deepStrictEqual(sentWith(h, h.from), ['Bearer ' + NEXT()], name);
    closeKept(h);
  }
});
test('signed in, and a Sign Out or another sign-in while Refresh or Check all has the keeper renew: that has the say', async () => {
  for (const [name, press] of NOW_PRESSES) {
    const begin = async () => {
      const g = gate(), h = await woken(async (write) => { await g.p; return renews(write); }), done = press(h); await settle();
      return { h, end: async () => { h.clock.t += 1000; g.release(); await done; await settle(); } };
    };
    let { h, end } = await begin();
    await ui.commands['jay.signOut'](); const said = await connection(); await end();
    assert.deepStrictEqual(looks(h), OUT(), `${name}, Sign Out`); assert.strictEqual(h.gs.get('jay.signedOut'), true, name);
    assert.strictEqual(h.fetch.calls.length, h.from, name); assert.strictEqual(h.timers.pending.size, 0, name);
    assert.deepStrictEqual(await connection(), said, `${name}: nor has Jira said anything since`);
    closeKept(h);

    ({ h, end } = await begin());
    ui.setConfig('jira.signIn.tokenFile', tokenFile(fs.mkdtempSync(path.join(os.tmpdir(), 'jay-tf-')), NEXT('other'))); await settle();
    assert.deepStrictEqual(looks(h), IN, `${name}, another file`); const n = h.fetch.calls.length; await end();
    assert.strictEqual(h.fetch.calls.length, n, `${name}: its polls aren't run again`); assert.deepStrictEqual(sentWith(h, h.from), ['Bearer ' + NEXT('other')], name);
    closeKept(h);
  }
});
test('signed in, and the keeper has no token to give when Refresh or Check all has it asked: the view says why', async (tt) => {
  quickWaits(tt);
  for (const [name, press] of NOW_PRESSES) for (const [how, text] of KEPT_TEXTS) {
    let now = 'offline'; const h = startKept(() => answer(now)); await settle(); assert.deepStrictEqual(looks(h), OFFLINE_NOW);
    h.asked.length = 0; now = how; await press(h); await until(() => !lastState(h.view).signedIn);
    assert.strictEqual(lastState(h.view).error, text, `${name}, ${how}`); assert.deepStrictEqual(errorsShown(), [], `${name}, ${how}`);
    assert.deepStrictEqual(askers(h), ['the user', 'a request'], `${name}, ${how}: a request has found it out`);
    closeKept(h);
  }
});
test('signed out with a kept token file: Check all has the keeper asked as by the user too, and answers with what came of it', async () => {
  for (const [how, shows, state] of [['fresh', IN, 'connected'], ['closed', OUT(KEPT_TEXTS[0][1]), 'signedOut'], ['offline', OFFLINE_NOW, 'offline']]) {
    let now = 'closed'; const h = startKept((_, write) => { if (now === 'fresh') write(GOOD()); return answer(now); }); await settle();
    assert.deepStrictEqual(looks(h), OUT(KEPT_TEXTS[0][1])); h.asked.length = 0; now = how;
    const { rows: [row] } = await CHECK_ALL[1](); await settle();
    assert.strictEqual(row.state, state); assert.deepStrictEqual(looks(h), shows, how);
    assert.deepStrictEqual(askers(h), how === 'offline' ? ['the user', 'a request'] : ['the user'], how);
    assert.strictEqual(h.api.state.userSignIn, false, "no sign-in made here, so Needs you's folder stays whose it is");
    closeKept(h);
  }
});
test("signed in with a token file nobody keeps, an env file or an API token: Refresh and Check all don't wait, not even for a turn", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-tf-'));
  for (const [what, setting] of [['a token file', tokenFile(home, GOOD())], ['an env file', envFile(home)], ['an API token', '']]) {
    const h = startKept(() => answer('fresh'), { config: { 'jira.signIn.tokenFile': setting, 'jira.signIn.refreshCommand': '' } }); await settle();
    assert.deepStrictEqual(looks(h), IN, what); assert.strictEqual(h.timers.pending.size, 5, what);
    const refreshed = ui.commands['jay.refresh'](); assert.strictEqual(h.timers.pending.size, 0, `${what}: the polls run already`);
    await refreshed; await settle();
    const { api } = h.api.state, { myself } = api; let asked = 0; api.myself = () => { asked++; return myself(); };
    const checked = CHECK_ALL[1](); assert.strictEqual(asked, 1, `${what}: Jira is asked already`);
    assert.strictEqual((await checked).rows[0].state, 'connected', what); assert.deepStrictEqual(h.asked, [], what);
    closeKept(h);
  }
});
test('Sign In with a kept token file while offline says so, and the part goes on, whether it was signed out or not', async () => {
  for (const before of ['closed', 'offline']) {
    let how = before; const h = startKept(() => answer(how)); await settle();
    assert.deepStrictEqual(looks(h), before === 'closed' ? OUT(KEPT_TEXTS[0][1]) : OFFLINE_NOW);
    how = 'offline'; await ui.commands['jay.signIn'](); await settle();
    assert.deepStrictEqual(errorsShown(), ["error: jay couldn't sign in: couldn't reach the site"]); assert.deepStrictEqual(looks(h), OFFLINE_NOW);
    closeKept(h);
  }
});

test("a kept token file after a Sign Out in the view: Refresh asks nobody, and only a sign-in that is good ends it", async () => {
  let how = 'closed';
  const h = startKept((_, write) => { if (how === 'fresh') write(GOOD()); return answer(how); }); await settle();
  await ui.commands['jay.signOut'](); h.asked.length = 0; const n = ui.executed.length;
  await ui.commands['jay.refresh'](); await settle();
  assert.deepStrictEqual(h.asked, []); assert.deepStrictEqual(looks(h), OUT());
  for (const [now, why] of [['closed', KEPT_TEXTS[0][1]], ['offline', "couldn't reach the site"]]) {
    how = now; ui.out.length = 0; await ui.commands['jay.signIn'](); await settle();
    assert.deepStrictEqual(errorsShown(), [`error: jay couldn't sign in: ${why}`]); assert.deepStrictEqual(looks(h), OUT());
    assert.strictEqual(h.gs.get('jay.signedOut'), true); assert.strictEqual(h.timers.pending.size, 0);
  }
  assert.ok(!ui.executed.slice(n).some((c) => c[1] === 'jay.signedIn' && c[2]), 'nor was he signed in for a moment');
  how = 'fresh'; await ui.commands['jay.signIn'](); await settle();
  assert.deepStrictEqual(looks(h), IN); assert.strictEqual(h.gs.get('jay.signedOut'), undefined);
  closeKept(h);
});

test('a kept token file and a keeper that fails, or none: the file is read all the same', async () => {
  for (const [, press] of PRESSES) for (const renew of [({ byUser }) => { if (byUser) throw new Error('boom'); return answer('closed'); }, null]) {
    const h = startKept(renew, { world: { reject: true } }); h.write(GOOD('refused')); await until(() => lastState(h.view).error);
    h.world.reject = false; h.write(GOOD()); await press(h); await settle();
    assert.deepStrictEqual(looks(h), IN); assert.deepStrictEqual(errorsShown(), []); assert.strictEqual(sentWith(h).at(-1), 'Bearer ' + GOOD());
    closeKept(h);
  }
});

test("a keeper that fails itself leaves a line in the log: when its fault is another than the last one, not once a poll, and with nothing of its message", async () => {
  const secret = GOOD('secret'), typeError = new TypeError(`no ${secret}`), said = () => ui.out.map((l) => /^\[\S+\] (sign-in: .*)$/s.exec(l)).filter(Boolean).map((m) => m[1]);
  const LINE = "sign-in: the token file's keeper failed when asked ", first = `${LINE}for a token: TypeError`, second = `${LINE}by the user: EPIPE`;
  let fault = typeError; const h = startKept(() => { if (fault) throw fault; return answer('offline'); }); await settle();
  const polls = async () => { const n = h.asked.length; for (let i = 0; i < 3; i++) { h.timers.fire(); await settle(); } assert.ok(h.asked.length > n + 2, 'asked at each poll'); };
  await polls(); assert.deepStrictEqual(looks(h), OFFLINE_NOW); assert.deepStrictEqual(said(), [first]);
  await ui.commands['jay.signIn'](); await settle(); assert.deepStrictEqual(said(), [first], 'the same one again, whoever asks');
  fault = Object.assign(new Error(secret), { code: 'EPIPE' }); await ui.commands['jay.signIn'](); await settle(); await polls();
  assert.deepStrictEqual(said(), [first, second]);
  const last = fault; fault = null; await polls(); assert.deepStrictEqual(said(), [first, second]);
  fault = last; await polls(); assert.deepStrictEqual(said(), [first, second, `${LINE}for a token: EPIPE`], 'the last one again, once it had answered');
  assert.ok(!ui.out.some((l) => l.includes(secret) || /\n\s+at /.test(l)), 'no message, no stack');
  closeKept(h);
});

test('the keeper may start after the part, and stop before it: the part asks the one there is then', async () => {
  const h = startKept(null, { token: GOOD() }), asked = []; await settle(); assert.deepStrictEqual(looks(h), IN);
  // what the polls send as they come round `secs` later. The token in the file has 200 s left each time: due, but good
  const later = async (secs) => {
    const from = h.fetch.calls.length; h.clock.t += secs * 1000; h.timers.fire(); await settle();
    assert.deepStrictEqual(looks(h), IN); return sentWith(h, from);
  };
  const next = JWT({ sub: 'next', exp: Math.floor(h.clock.t / 1000) + 7200 });
  const offer = h.registry.offer('root', 'signIns', { renew: async (...q) => { asked.push(q); h.write(next); return answer('fresh'); } });
  assert.deepStrictEqual(await later(3400), ['Bearer ' + next]); assert.deepStrictEqual(asked, [[h.file, {}]]);
  offer.dispose();
  assert.deepStrictEqual(await later(3600), ['Bearer ' + next]); assert.strictEqual(asked.length, 1, 'one that has gone is asked no more');
  closeKept(h);
});

// The view's own Sign In: where he has to sign in, "or sign in here" is the sign-in of the tool that writes the file
test("the view's Sign In with a kept token file: where he has to sign in, the tool's sign-in is run, and the view says why meanwhile", async (tt) => {
  quickWaits(tt); let ends; withTool(tt, () => new Promise((r) => { ends = r; }));   // he takes his time in the browser
  // the last one: Jira refuses a token that the keeper calls fresh. It has time left, so the keeper is asked only that
  const refusedByJira = ['fresh', KEPT_TEXTS[3][1], { token: GOOD('old'), world: { reject: true } }];
  for (const [how, text, o] of [...KEPT_TEXTS.map(([how, text]) => [how, text, {}]), refusedByJira]) {
    const h = startKept(() => answer(how), o); await until(() => lastState(h.view).error);
    h.asked.length = 0; await pressView(h); await until(() => toolRuns().length);
    assert.deepStrictEqual(h.asked[0], [h.file, how === 'fresh' ? { refused: GOOD('old') } : { byUser: true }], `${how}: the keeper comes first`);
    assert.deepStrictEqual(toolRuns(), [[TOOL, { force: true }]], how); assert.deepStrictEqual(errorsShown(), [], how);
    await settle(); assert.deepStrictEqual(looks(h), OUT(text), how); assert.deepStrictEqual(h.timers.delays(), [30000], `${how}: the file is looked at`);
    assert.strictEqual(h.asked.length, 1, `${how}: and nobody asks again`);
    toolWrites(h.file, GOOD('new')); h.world.reject = false; h.timers.fire(); await settle();
    assert.deepStrictEqual(looks(h), IN, how); assert.strictEqual(sentWith(h).at(-1), 'Bearer ' + GOOD('new'), how);
    ends(); await settle(); assert.strictEqual(toolRuns().length, 1, how); closeKept(h);
  }
});
test("the view's Sign In after a Sign Out made in it: that is over before the tool signs in, so what it writes counts", async (tt) => {
  let flag; withTool(tt, () => { flag = h.gs.get('jay.signedOut'); });
  const h = startKept(() => answer('closed')); await settle();
  await ui.commands['jay.signOut'](); assert.strictEqual(h.gs.get('jay.signedOut'), true); flag = 'not run yet';
  await pressView(h); assert.strictEqual(flag, undefined); assert.deepStrictEqual(looks(h), OUT(KEPT_TEXTS[0][1]));
  toolWrites(h.file, GOOD('new')); ui.watchers.at(-1).changed.fire({}); await settle(); assert.deepStrictEqual(looks(h), IN);
  closeKept(h);
});
test("the view's Sign In with a kept token file: with a token to use, or offline, the tool's sign-in isn't run", async (tt) => {
  withTool(tt);
  for (const [then, shows, errors] of [['fresh', IN, []], ['offline', OFFLINE_NOW, ["error: jay couldn't sign in: couldn't reach the site"]]]) {
    let how = 'closed'; const h = startKept((_, write) => { if (how === 'fresh') write(GOOD()); return answer(how); }); await settle();
    how = then; await pressView(h);
    assert.deepStrictEqual(looks(h), shows); assert.deepStrictEqual(errorsShown(), errors); assert.deepStrictEqual(toolRuns(), []);
    closeKept(h);
  }
});
test("Jira: Sign In never runs the tool's sign-in, as the root falls back to it: with no tool for the file he gets its error, once", async (tt) => {
  // what the root does then; three times at most, as the two would else call each other for ever where this is broken
  let left = 3; withTool(tt, () => (left-- > 0 ? ui.commands['jay.signIn']() : undefined));
  const h = startKept(() => answer('closed')); await settle(); const said = `error: jay couldn't sign in: ${KEPT_TEXTS[0][1]}`;
  await ui.commands['jay.signIn'](); await settle();
  assert.deepStrictEqual(toolRuns(), []); assert.deepStrictEqual(errorsShown(), [said]); assert.deepStrictEqual(looks(h), OUT(KEPT_TEXTS[0][1]));
  ui.out.length = 0; await pressView(h);
  assert.strictEqual(toolRuns().length, 1); assert.deepStrictEqual(errorsShown(), [said]); assert.deepStrictEqual(looks(h), OUT(KEPT_TEXTS[0][1]));
  closeKept(h);
});
test("the view's Sign In with a kept token file, and no such command in the root: the error, as from Jira: Sign In", async () => {
  const h = startKept(() => answer('closed')); await settle(); await pressView(h);
  assert.deepStrictEqual(toolRuns(), []); assert.deepStrictEqual(errorsShown(), [`error: jay couldn't sign in: ${KEPT_TEXTS[0][1]}`]);
  assert.deepStrictEqual(looks(h), OUT(KEPT_TEXTS[0][1])); closeKept(h);
});
test("the view's Sign In, and a Sign Out, another file or a second click while the keeper is asked: they have the say", async (tt) => {
  withTool(tt);
  const other = tokenFile(fs.mkdtempSync(path.join(os.tmpdir(), 'jay-tf-')), GOOD('other'));
  for (const [then, shows, runs] of [
    [() => ui.commands['jay.signOut'](), OUT(), 0],
    [() => { ui.setConfig('jira.signIn.tokenFile', other); }, IN, 0],
    [(h) => pressView(h), OUT(KEPT_TEXTS[0][1]), 1],
  ]) {
    const g = gate(), h = startKept(async ({ byUser }) => { if (byUser) await g.p; return answer('closed'); }); await settle();
    await pressView(h); await then(h); await settle(); g.release(); await settle();
    assert.deepStrictEqual(looks(h), shows); assert.strictEqual(toolRuns().length, runs); assert.deepStrictEqual(errorsShown(), []);
    closeKept(h);
  }
});
test("the view's Sign In, and a Sign Out just before the tool signs in: it doesn't", async (tt) => {
  withTool(tt);
  const h = startKept(() => answer('closed')), { update } = h.gs, g = gate(); await settle();
  // VS Code takes its time to store that an earlier Sign Out is over
  h.gs.update = async (k, v) => { if (k === 'jay.signedOut' && v === undefined) await g.p; else update(k, v); };
  await pressView(h); await ui.commands['jay.signOut'](); g.release(); await settle();
  assert.deepStrictEqual(toolRuns(), []); assert.deepStrictEqual(looks(h), OUT()); assert.strictEqual(h.gs.get('jay.signedOut'), true);
  closeKept(h);
});
test("the view's Sign In, and the tool's sign-in fails to run: a line in the log, and no more", async (tt) => {
  withTool(tt, async () => { throw new Error('no such command'); });
  const h = startKept(() => answer('closed')); await settle(); await pressView(h);
  assert.strictEqual(ui.out.filter((l) => /no such command/.test(l)).length, 1); assert.deepStrictEqual(errorsShown(), []);
  assert.deepStrictEqual(looks(h), OUT(KEPT_TEXTS[0][1])); closeKept(h);
});

// The same button with a file that nobody keeps: the file is tried again first, and then it is the tool's sign-in too
/** A window whose token file nobody keeps. Its refresh command fails, unless `o.run` is given. */
const startOwn = (file, o = {}) => ({ ...startKept(() => answer('fresh'), { ...o, config: { 'jira.signIn.tokenFile': file, ...o.config } }), file });
const closeOwn = (h) => { assert.deepStrictEqual(h.asked, [], 'the keeper is never asked'); ext.deactivate(); running.length = 0; };
const newHome = () => fs.mkdtempSync(path.join(os.tmpdir(), 'jay-tf-')), WITH_THE_TOOL = KEPT_TEXTS[3][1];
/** The files whose sign-in is over: [what is wrong, the file, the window's rest, what the view says, and how one more try
 *  goes: the runs of the refresh command and the requests to Jira]. */
function overFiles() {
  const env = envFile(newHome()), refused = { world: { reject: true } };
  return [
    ['ended, with no refresh command', tokenFile(newHome(), EXPIRED()), { config: { 'jira.signIn.refreshCommand': '' } }, WITH_THE_TOOL, [0, 0]],
    ['ended, and the refresh command fails', tokenFile(newHome(), EXPIRED()), {}, WITH_THE_TOOL, [1, 0]],
    ['not there', path.join(newHome(), 'creds.json'), {}, WITH_THE_TOOL, [0, 0]],
    ['refused by Jira', tokenFile(newHome(), GOOD('old')), refused, WITH_THE_TOOL, [1, 1]],
    ['an env file, refused by Jira', env, refused, `Update the Jira API token in ${env}`, [0, 1]],
  ];
}
test("the view's Sign In with a token file that nobody keeps: where he has to sign in, the tool's sign-in is run, and the view says why meanwhile", async (tt) => {
  let ends; withTool(tt, () => new Promise((r) => { ends = r; }));   // he takes his time in the browser
  for (const [is, file, o, text, tried] of overFiles()) {
    const h = startOwn(file, o); await until(() => lastState(h.view).error); await settle(); assert.deepStrictEqual(looks(h), OUT(text), is);
    h.ran.length = 0; h.fetch.calls.length = 0; await pressView(h); await until(() => toolRuns().length);
    assert.deepStrictEqual([h.ran.length, h.fetch.calls.length], tried, `${is}: the file is tried first, once`);
    assert.deepStrictEqual(toolRuns(), [[TOOL, { force: true }]], is); assert.deepStrictEqual(errorsShown(), [], is);
    await settle(); assert.deepStrictEqual(looks(h), OUT(text), is); assert.deepStrictEqual(h.timers.delays(), [30000], `${is}: the file is looked at`);
    toolWrites(file, GOOD('new')); h.world.reject = false; h.timers.fire(); await settle();
    assert.deepStrictEqual(looks(h), IN, is); assert.strictEqual(sentWith(h).at(-1), 'Bearer ' + GOOD('new'), is);
    ends(); await settle(); assert.strictEqual(toolRuns().length, 1, is); closeOwn(h);
  }
});
test("the view's Sign In after a Sign Out, with a token file that nobody keeps: a good one signs him in; else the Sign Out is over before the tool signs in", async (tt) => {
  let flag; withTool(tt, () => { flag = h.gs.get('jay.signedOut'); });
  const h = startOwn(tokenFile(newHome(), GOOD())); await settle(); assert.deepStrictEqual(looks(h), IN);
  await ui.commands['jay.signOut'](); assert.deepStrictEqual(looks(h), OUT()); await pressView(h);
  assert.deepStrictEqual(looks(h), IN); assert.strictEqual(h.gs.get('jay.signedOut'), undefined); assert.deepStrictEqual(toolRuns(), []);
  await ui.commands['jay.signOut'](); rewrite(h.file, EXPIRED()); flag = 'not run yet';
  await pressView(h); assert.strictEqual(flag, undefined); assert.deepStrictEqual(looks(h), OUT(WITH_THE_TOOL));
  toolWrites(h.file, GOOD('new')); ui.watchers.at(-1).changed.fire({}); await settle(); assert.deepStrictEqual(looks(h), IN);
  closeOwn(h);
});
test("the view's Sign In with a token file that nobody keeps: offline, the tool's sign-in isn't run", async (tt) => {
  withTool(tt);
  const h = startOwn(tokenFile(newHome(), GOOD()), { world: { reject: true } }); await settle(); assert.deepStrictEqual(looks(h), OUT(WITH_THE_TOOL));
  h.world.reject = false; h.world.fail = () => { throw new TypeError('fetch failed'); }; await pressView(h);
  assert.deepStrictEqual(errorsShown(), ["error: jay couldn't sign in: couldn't reach the site"]); assert.deepStrictEqual(toolRuns(), []);
  assert.deepStrictEqual(looks(h), OFFLINE_NOW); closeOwn(h);
});
test("the view's Sign In with a token file that nobody keeps, and the refresh command works this time: no tool's sign-in, and it is a sign-in he made", async (tt) => {
  withTool(tt);
  for (const told of [false, true]) {   // VS Code tells of the command's write while the sign-in is checked, or not at all
    const file = tokenFile(newHome(), EXPIRED()), g = gate(); let works = false;
    const h = startOwn(file, { world: { hold: { '/rest/api/3/myself': g.p } },
      run: async () => { if (works) rewrite(file, GOOD()); return { code: works ? 0 : 1, timedOut: false, stderr: '' }; } });
    await until(() => lastState(h.view).error); works = true; await pressView(h);
    assert.deepStrictEqual([looks(h), lastState(h.view).account], [IN, 'Signing in…'], 'the view shows that it is starting');
    if (told) { ui.watchers.at(-1).changed.fire({}); await settle(); }
    g.release(); await settle(); assert.deepStrictEqual([looks(h), lastState(h.view).account], [IN, 'Ann Example']);
    assert.strictEqual(h.api.state.userSignIn, true, "so Needs you's folder is this account's");
    assert.deepStrictEqual(toolRuns(), []); assert.deepStrictEqual(errorsShown(), []); closeOwn(h);
  }
});
test("a token file that a tool writes long after he signed in here is no sign-in he made here", async () => {
  const h = startOwn(tokenFile(newHome(), GOOD())); await settle();
  await ui.commands['jay.signIn'](); await settle(); assert.deepStrictEqual([looks(h), h.api.state.userSignIn], [IN, true]);
  h.world.reject = true; await ui.commands['jay.refresh'](); await settle(); assert.deepStrictEqual(looks(h), OUT(WITH_THE_TOOL));
  h.world.reject = false; toolWrites(h.file, GOOD('new')); ui.watchers.at(-1).changed.fire({}); await settle();
  assert.deepStrictEqual([looks(h), h.api.state.userSignIn], [IN, false], "so Needs you's folder stays whose it is"); closeOwn(h);
});
test("a token file that nobody keeps, and no tool for it: Jira: Sign In and the view's Sign In say once what he has to do", async (tt) => {
  const both = async (runs) => {
    for (const [is, file, o, text] of overFiles()) {
      const h = startOwn(file, o), said = [`error: jay couldn't sign in: ${text}`]; await until(() => lastState(h.view).error);
      await ui.commands['jay.signIn'](); await settle(); assert.deepStrictEqual(toolRuns(), [], is); assert.deepStrictEqual(errorsShown(), said, is);
      ui.out.length = 0; await pressView(h); await settle();
      assert.strictEqual(toolRuns().length, runs, is); assert.deepStrictEqual(errorsShown(), said, is); assert.deepStrictEqual(looks(h), OUT(text), is);
      closeOwn(h);
    }
  };
  await both(0);   // no such command: the part is there without Agentic Works
  // what the root does where it knows no tool for the file; three times at most, as the two would else call each other for
  // ever where this is broken
  withTool(tt, () => (toolRuns().length < 4 ? ui.commands['jay.signIn']() : undefined)); await both(1);
});

test('API token rejected: the sidebar says to sign in again', async () => {
  const h = start({ world: { reject: true } });
  await settle();
  assert.strictEqual(lastState(h.view).error, 'API token rejected: Jira: Sign In again');
  assert.strictEqual(h.timers.pending.size, 0);
});

test('default quarter recomputed on refresh', async () => {
  const label = (id) => [raw('DEMO-1', { epic: true, labels: [id] })];
  const h = start({
    t: new Date(2027, 0, 31, 12).getTime(), stored: { 'jay.quarter': undefined },
    config: { 'jira.quarter.fiscalYearStart': 5 }, world: { epics: { DEMO: label('FY2027Q3') } },
  });
  await settle();
  assert.strictEqual(lastState(h.view).quarter, 'FY2027Q3');
  assert.deepStrictEqual(keysOf(lastState(h.view)), ['DEMO-1']);
  h.clock.t = new Date(2027, 1, 1, 12).getTime();
  h.world.epics.DEMO = label('FY2027Q4');
  await ui.commands['jay.refresh']();
  await settle();
  const st = lastState(h.view);
  assert.strictEqual(st.quarter, 'FY2027Q4');
  assert.strictEqual(st.quarters[1].id, 'FY2027Q4');
  assert.ok(h.fetch.calls.some((c) => c.jql && c.jql.includes('"FY2027Q4"')));
  assert.deepStrictEqual(keysOf(st), ['DEMO-1']);
});

test('changing project shows cache first then loads', async () => {
  const h = start({ world: { epics: { DEMO: [raw('DEMO-1', { epic: true })], OTH: [raw('OTH-1', { epic: true })] } } });
  await settle();
  h.view.webview._receive({ type: 'setProject', key: 'NOPE' });
  assert.strictEqual(h.gs.get('jay.project'), 'DEMO', 'a project not in the list is ignored');
  h.view.webview._receive({ type: 'setProject', key: 'OTH' });
  await settle();
  assert.deepStrictEqual(keysOf(lastState(h.view)), ['OTH-1']);

  // back to DEMO: Jira now has a second epic, but answers only once released
  h.world.epics.DEMO = [raw('DEMO-1', { epic: true }), raw('DEMO-9', { epic: true })];
  let release; h.world.gate = new Promise((r) => { release = r; });
  h.view.webview._receive({ type: 'setProject', key: 'DEMO' });
  const shown = lastState(h.view);
  assert.strictEqual(shown.project, 'DEMO');
  assert.deepStrictEqual(keysOf(shown), ['DEMO-1'], 'the cached DEMO view, at once');
  h.world.gate = null; release();
  await settle();
  assert.deepStrictEqual(keysOf(lastState(h.view)), ['DEMO-9', 'DEMO-1']);
  assert.strictEqual(h.gs.get('jay.project'), 'DEMO');
});

test('page messages are validated', async () => {
  const h = start();
  await settle();
  const r = (m) => h.view.webview._receive(m);
  r({ type: 'setMode', mode: 'weird' }); r({ type: 'setQuarter', id: 'FY1999Q1' }); r({ type: 'open', key: 'not a key' }); r({ type: 'open', key: { x: 1 } });
  assert.strictEqual(h.gs.get('jay.mode'), undefined);
  assert.strictEqual(h.gs.get('jay.quarter'), 'any');
  assert.strictEqual(ui.panels.length, 0);
  r({ type: 'setMode', mode: 'all' });
  assert.strictEqual(lastState(h.view).mode, 'all');
  assert.deepStrictEqual(lastState(h.view).groups.map((g) => g.id), ['claimed']);
  r({ type: 'open', key: 'demo-2' });
  assert.strictEqual(keyOf(ui.panels.at(-1)), 'DEMO-2');
});

test('jay.itemChatOfFile: a ticket\'s copy (its file or current.jira) gives its Ask\'s spec; a file outside the copies and the current files, none', async () => {
  const h = start();
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  ui.panels.at(-1).webview._receive({ type: 'ready' });
  await settle();
  const file = path.join(h.copiesDir, 'issues', 'DEMO-1.jira');
  const spec = await ui.commands['jay.itemChatOfFile'](file);
  assert.deepStrictEqual([spec.key, spec.name], ['jira:DEMO-1', 'DEMO-1']);
  assert.match(spec.about, /^This chat is about DEMO-1 /);
  assert.strictEqual((await ui.commands['jay.itemChatOfFile'](path.join(h.cacheDir, 'current.jira'))).key, 'jira:DEMO-1');
  const sibling = path.join(h.cacheDir, 'current.teams'); fs.copyFileSync(file, sibling);   // another part's current file, with a ticket's head
  assert.strictEqual(await ui.commands['jay.itemChatOfFile'](sibling), null);
  const outside = path.join(h.home, 'forged.jira'); fs.copyFileSync(file, outside);
  assert.strictEqual(await ui.commands['jay.itemChatOfFile'](outside), null);
  assert.strictEqual(await ui.commands['jay.itemChatOfFile'](path.join(h.dataDir, 'seen.json')), null);
  // only a .jira or .confluence file: one under copies/jira with a ticket's head but another name is no ticket's copy
  const renamed = path.join(h.copiesDir, 'issues', 'DEMO-1.txt'); fs.copyFileSync(file, renamed);
  assert.strictEqual(await ui.commands['jay.itemChatOfFile'](renamed), null);
  assert.strictEqual(await ui.commands['jay.itemChatOfFile'](path.join(h.copiesDir, 'issues', 'GONE-1.jira')), null);
  assert.strictEqual(await ui.commands['jay.itemChatOfFile'](null), null);
});

test('activeIssueFile returns the front tab\'s file; null with agentFiles false', async () => {
  const h = start();
  await settle();
  assert.strictEqual(await ui.commands['jay.activeIssueFile'](), null);
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  const panel = ui.panels.at(-1);
  panel.webview._receive({ type: 'ready' });
  await settle();
  const file = path.join(h.copiesDir, 'issues', 'DEMO-1.jira');
  assert.strictEqual(await ui.commands['jay.activeIssueFile'](), file);
  assert.ok(fs.readFileSync(path.join(h.cacheDir, 'current.jira'), 'utf8').includes('DEMO-1'));
  ui.setConfig('jira.agentFiles', false);
  assert.strictEqual(await ui.commands['jay.activeIssueFile'](), null);
  assert.strictEqual(ui.out.filter((l) => /jay\.activeIssueFile: .*agent files off/.test(l)).length, 1, 'why there is no file, in jay\'s output');
  assert.ok(!fs.existsSync(file), 'agent files removed');
  assert.ok(!fs.existsSync(path.join(h.cacheDir, 'current.jira')));
  assert.ok(fs.existsSync(path.join(h.dataDir, 'seen.json')), 'seen state is not an agent file');
});

test('Sign Out in one window signs out the others: secrets removed, or the flag seen at the next poll', async () => {
  const a = start({});
  await settle();
  const signOutA = ui.commands['jay.signOut'];
  const b = start({ secrets: a.secrets, gs: a.gs, home: a.home });
  await settle();
  b.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  const panel = ui.panels.at(-1);
  panel.webview._receive({ type: 'ready' }); await settle();
  assert.ok(fs.existsSync(path.join(b.copiesDir, 'issues', 'DEMO-1.jira')));
  await signOutA(); await settle();
  assert.strictEqual(b.api.state.running, false, 'the other window stopped');
  assert.strictEqual(lastState(b.view).signedIn, false);
  assert.strictEqual(lastState(b.view).error, null, 'signed out, not an error');
  assert.ok(panel.disposed, "the other window's tabs closed");
  assert.strictEqual(b.timers.pending.size, 0, 'its pollers stopped');
  const n = b.fetch.calls.length;
  b.timers.fire(); await settle();
  assert.strictEqual(b.fetch.calls.length, n);
  assert.ok(!fs.existsSync(path.join(b.copiesDir, 'issues', 'DEMO-1.jira')), 'nothing re-created under copies/jira');
  a.api.dispose();

  // a token-file sign-in has no secrets to remove: the signed-out flag is checked at the start of each poll
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-tf-'));
  const c = start({ config: { 'jira.signIn.tokenFile': tokenFile(home) } });
  await settle();
  const m = c.fetch.calls.length;
  await c.gs.update('jay.signedOut', true);
  c.timers.fire(); await settle();
  assert.strictEqual(c.fetch.calls.length, m, 'no request once signed out elsewhere');
  assert.strictEqual(c.api.state.running, false);
  assert.strictEqual(c.timers.pending.size, 0);
  assert.strictEqual(lastState(c.view).signedIn, false);
});

test('signOut deletes secrets and Jira\'s files in ~/.cache/agentic-works and seen.json, not the token file', async () => {
  const h = start();
  const file = tokenFile(h.home);
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  ui.panels.at(-1).webview._receive({ type: 'ready' });
  await settle();
  assert.ok(fs.existsSync(path.join(h.dataDir, 'seen.json')));
  assert.ok(fs.existsSync(path.join(h.copiesDir, 'cache')));
  assert.ok(fs.existsSync(path.join(h.copiesDir, 'issues', 'DEMO-1.jira')));
  await ui.commands['jay.signOut']();
  assert.strictEqual(h.secrets.m.size, 0);
  assert.ok(ui.panels.every((p) => p.disposed), 'ticket tabs closed');
  for (const f of ['cache', 'issues']) assert.ok(!fs.existsSync(path.join(h.copiesDir, f)), f);
  for (const f of [path.join(h.dataDir, 'seen.json'), path.join(h.cacheDir, 'current.jira')]) assert.ok(!fs.existsSync(f), f);
  assert.ok(fs.existsSync(file), 'the token file is never touched');
  assert.strictEqual(lastState(h.view).signedIn, false);
  h.timers.fire(); await ui.commands['jay.refresh'](); await settle();
  assert.ok(!fs.existsSync(path.join(h.dataDir, 'seen.json')), 'nothing re-creates the seen file after sign out');
  assert.ok(!fs.existsSync(path.join(h.copiesDir, 'cache')));
});

test('a token file\'s refresh holds the lock under ~/.local/share/agentic-works/jira and the old version\'s lock in the old folder, and releases both', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-host-'));
  const oldDir = path.join(home, '.jay'); fs.mkdirSync(oldDir);   // the older version's folder is there
  const file = tokenFile(home, JWT({ sub: 'x', exp: 1 }));
  const seen = [];
  let h;
  h = start({ home, config: { 'jira.signIn.tokenFile': file, 'jira.signIn.refreshCommand': 'my-login --refresh' },
    run: async () => { seen.push([fs.existsSync(path.join(h.dataDir, 'refresh.lock')), fs.existsSync(path.join(oldDir, 'refresh.lock'))]); return { code: 1, timedOut: false, stderr: '' }; } });
  await settle();
  assert.ok(seen.length >= 1, 'the refresh command ran');
  for (const s of seen) assert.deepStrictEqual(s, [true, true], 'both locks held while the command runs');
  assert.ok(!fs.existsSync(path.join(h.dataDir, 'refresh.lock')) && !fs.existsSync(path.join(oldDir, 'refresh.lock')), 'both released');
});

test('the copies, the current files and seen.json are at the new places', async () => {
  const h = start({ confluence: true });
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  ui.panels.at(-1).webview._receive({ type: 'ready' });
  await settle();
  assert.strictEqual(h.copiesDir, path.join(h.home, '.cache', 'agentic-works', 'copies', 'jira'));
  assert.ok(fs.existsSync(path.join(h.copiesDir, 'issues', 'DEMO-1.jira')));
  assert.ok(fs.existsSync(path.join(h.copiesDir, '.hidden-1')), 'the once-only clear leaves its marker in the copies folder');
  assert.ok(fs.existsSync(path.join(h.cacheDir, 'current.jira')));
  assert.ok(fs.existsSync(path.join(h.dataDir, 'seen.json')));
  assert.deepStrictEqual(fs.readdirSync(h.cacheDir).sort(), ['copies', 'current.jira']);
  assert.ok(!fs.existsSync(path.join(h.home, '.jay')), 'nothing in the old folder');
});

test('signOut deletes the copies, seen.json and cache at the new places, and nothing in ~/.jay', async () => {
  const realHome = process.env.HOME, home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-host-'));
  process.env.HOME = home;
  try {
    assert.strictEqual(os.homedir(), home);
    const oldFile = path.join(os.homedir(), '.jay', 'current.jira');
    fs.mkdirSync(path.dirname(oldFile), { recursive: true }); fs.writeFileSync(oldFile, 'an older version\'s ticket\n');
    const oldBytes = fs.readFileSync(oldFile);
    // Jira's own files, and what the other parts keep in the shared folder: the made-up siblings must stay
    const cacheDir = path.join(home, '.cache', 'agentic-works');
    const teams = path.join(cacheDir, 'current.teams'), chat = path.join(cacheDir, 'copies', 'teams', 'chats', 'a.teams');
    fs.mkdirSync(path.dirname(chat), { recursive: true }); fs.writeFileSync(teams, 'a chat'); fs.writeFileSync(chat, 'a chat');
    const h = start({ home, defaultHome: true, confluence: true });   // the part takes os.homedir() as its home
    await settle();
    h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
    ui.panels.at(-1).webview._receive({ type: 'ready' });
    await settle();
    fs.mkdirSync(path.join(h.copiesDir, 'pages'), { recursive: true });
    fs.writeFileSync(path.join(h.copiesDir, 'pages', 'DEMO-1101.confluence'), 'x');
    fs.writeFileSync(path.join(h.cacheDir, 'current.confluence'), 'x'); fs.writeFileSync(path.join(h.cacheDir, 'current.jira'), 'x');
    assert.ok(fs.existsSync(path.join(h.dataDir, 'seen.json')) && fs.existsSync(path.join(h.copiesDir, 'cache')));
    await ui.commands['jay.signOut']();
    for (const f of ['issues', 'pages', 'cache']) assert.ok(!fs.existsSync(path.join(h.copiesDir, f)), f);
    for (const f of [path.join(h.dataDir, 'seen.json'), path.join(h.cacheDir, 'current.jira'), path.join(h.cacheDir, 'current.confluence')]) assert.ok(!fs.existsSync(f), f);
    assert.strictEqual(fs.readFileSync(teams, 'utf8'), 'a chat', 'current.teams is left');
    assert.strictEqual(fs.readFileSync(chat, 'utf8'), 'a chat', 'a copies/teams file is left');
    assert.ok(fs.existsSync(cacheDir), 'the shared folder stays');
    assert.ok(fs.readFileSync(oldFile).equals(oldBytes), 'the old file is left byte for byte');
    assert.deepStrictEqual(fs.readdirSync(path.dirname(oldFile)), ['current.jira'], 'nothing else made in the old folder');
  } finally { process.env.HOME = realHome; }
});

const signedInKey = () => ui.executed.filter((c) => c[0] === 'setContext' && c[1] === 'jay.signedIn').map((c) => c[2]);

test('jay.signedIn is true once signed in, false after Sign Out, a lost sign-in or deactivate', async () => {
  let h = start();
  await settle();
  assert.deepStrictEqual(signedInKey(), [false, true], 'false while restarting, then true once running');
  await ui.commands['jay.signOut']();
  assert.deepStrictEqual(signedInKey(), [false, true, false]);

  h = start({ world: { reject: true } });
  await settle();
  assert.strictEqual(signedInKey().at(-1), false, 'the API token rejected: signed out');

  h = start({ signedOut: true, config: { 'jira.site': SITE } });
  await settle();
  assert.deepStrictEqual(signedInKey(), [false], 'never signed in: false, sent once');
  await submitForm(h, SITE, 'ann@example.com', 'tok-good');
  await settle();
  assert.strictEqual(signedInKey().at(-1), true, 'Sign In');
  ext.deactivate();
  assert.strictEqual(signedInKey().at(-1), false, 'deactivate');
  running.splice(0);
});

test('unfocused window polls four times slower', async () => {
  let h = start();
  await settle();
  assert.deepStrictEqual(h.timers.delays(), [30000, 60000, 120000, 300000, 900000]);
  ext.deactivate(); running.length = 0;
  h = start({ focused: false });
  await settle();
  assert.deepStrictEqual(h.timers.delays(), [120000, 240000, 480000, 1200000, 3600000]);
});

// `focused` as Agentic Works says it (note 150) stays on for a minute after he clicked in a terminal, he there or not
test('only a click elsewhere in the window says that he is there: news is looked for as if he were, but nothing counts as seen, or as the last one looked at, till something surer does', async (t) => {
  t.after(() => { delete ui.sure; });
  const OTHER_WINDOWS = 'what he looked at last, in another window\n';
  for (const [view, kind, copy] of [['jay', 'jira', 'issues/DEMO-1.jira'], ['atlassian', 'jira', 'issues/DEMO-1.jira'], ['jay', 'confluence', 'pages/DEMO-1001.confluence']]) {
    const h = start({ confluence: kind === 'confluence', config: { 'jira.ticketView': view }, world: structuredClone(WIKI_PAGE) });
    if (view === 'atlassian') atlassian();
    await settle();
    if (kind === 'jira') h.view.webview._receive({ type: 'open', key: 'DEMO-1' }); else await ui.commands['jay.openPage'](PAGE_URL);
    for (const p of ui.panels) p.webview._receive({ type: 'ready' });
    await settle();
    const current = path.join(h.cacheDir, `current.${kind}`), seen = seenAt(h, 'DEMO-1'), read = (f) => fs.readFileSync(f, 'utf8');
    const mentions = () => (lastState(h.view).conf ? lastState(h.view).conf.mentions.map((m) => m.id) : []);
    let n = 0;
    /** What he has open changes, a comment on the page names him, and the window's word comes. */
    const changes = async (sure) => {
      h.clock.t += 61000; n++;
      h.world.epics.DEMO = [raw('DEMO-1', { epic: true, summary: `Changed ${n}`, updated: `2027-01-15T12:0${n}:00.000+0000` })];
      const page = h.world.wikiPages['/api/v2/pages/1001'];
      Object.assign(page, { title: `Changed ${n}`, version: { ...page.version, number: page.version.number + 1 } });
      h.world.mentionHits = [chit('5001', { type: 'comment', title: 'Re: Demo Home', container: '1001', at: '2027-01-15T12:00:30.000Z' })];
      ui.setFocus(true, sure); await settle(80);
      assert.ok(read(path.join(h.copiesDir, copy)).includes(`Changed ${n}`), 'read again');
    };
    fs.writeFileSync(current, OTHER_WINDOWS);
    await changes(false);
    assert.deepStrictEqual([read(current), seenAt(h, 'DEMO-1'), mentions()], [OTHER_WINDOWS, seen, kind === 'jira' ? [] : ['5001']], `${view} ${kind}`);
    const pace = h.timers.delays();
    assert.strictEqual(pace[0], 30000);
    await changes(true);
    assert.deepStrictEqual(h.timers.delays(), pace, `${view} ${kind}: Confluence's own looks too`);
    assert.ok(read(current).includes(`Changed ${n}`), `${view} ${kind}`);
    assert.deepStrictEqual([seenAt(h, 'DEMO-1') > seen, mentions()], [kind === 'jira', []], `${view} ${kind}`);
    h.api.dispose();
  }
});

test('he comes back to the window: a ticket or a page that hasn\'t loaded yet, or isn\'t the active tab, isn\'t seen, nor the last one looked at; the one in front of him is', async () => {
  const OTHER_WINDOWS = 'what he looked at last, in another window\n';
  for (const kind of ['jira', 'confluence']) {
    const g = gate(), held = kind === 'jira' ? { hold: { '/rest/api/3/issue/DEMO-1': g.p } } : { wikiHold: { '/api/v2/pages/1001': g.p } };
    const h = start({ confluence: kind === 'confluence', world: { ...structuredClone(WIKI_PAGE), ...held } });
    await settle();
    const current = path.join(h.cacheDir, `current.${kind}`), mentions = () => (kind === 'jira' ? [] : lastState(h.view).conf.mentions.map((m) => m.id));
    const looked = () => [fs.readFileSync(current, 'utf8') !== OTHER_WINDOWS, seenAt(h, 'DEMO-1'), mentions()];
    /** Another window has the last one he looked at, and somebody names him on the page; he comes back, twice. */
    const back = async (id) => {
      fs.writeFileSync(current, OTHER_WINDOWS); h.clock.t += 61000;
      h.world.mentionHits = [chit(id, { type: 'comment', title: 'Re: Demo Home', container: '1001', at: new Date(h.clock.t - 1000).toISOString() })];
      for (let i = 0; i < 2; i++) { ui.setFocus(true); await settle(80); }
    };
    const named = (id) => (kind === 'jira' ? [] : [id]);
    if (kind === 'jira') h.view.webview._receive({ type: 'open', key: 'DEMO-1' }); else ui.commands['jay.openPage'](PAGE_URL);
    await settle(); const [panel] = ui.panels; panel.webview._receive({ type: 'ready' });
    await back('5001');
    assert.deepStrictEqual(looked(), [false, null, named('5001')], `${kind}, not loaded yet`);
    g.release(); await settle(80);
    const [copied, seen, left] = looked();
    assert.deepStrictEqual([copied, !!seen, left], [true, kind === 'jira', []], `${kind}, loaded in front of him`);
    panel._setView(true, false);
    await back('5002');
    assert.deepStrictEqual(looked(), [false, seen, named('5002')], `${kind}, on screen beside the tab he is in`);
    panel._setView(true, true);
    assert.deepStrictEqual([looked()[0], mentions()], [true, []], `${kind}, the active tab again`);
    await back('5003');
    assert.deepStrictEqual([looked()[0], mentions()], [true, []], `${kind}, the active tab, with nothing new in it`);
    h.api.dispose();
  }
});

test('a mention lights the epic; seen clears it', async () => {
  const doc = (content) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content }] });
  const h = start();
  await settle();
  assert.strictEqual(h.view.shownBadge, 0);
  h.clock.t += 120000;
  const at = new Date(h.clock.t - 30000).toISOString();
  h.world.updated = [raw('DEMO-2', { parent: 'DEMO-1', assignee: OTHER, updated: at })];
  h.world.comments = { 'DEMO-2': [{ id: '1', author: OTHER, created: at, updated: at, body: doc([{ type: 'mention', attrs: { id: ME.accountId, text: '@Ann' } }]) }] };
  await ui.commands['jay.refresh']();
  await settle();
  const st = lastState(h.view);
  assert.deepStrictEqual(st.events['DEMO-1'], { mention: true, bold: true, newEpic: false }, 'rolled up to the epic');
  assert.strictEqual(st.events['DEMO-2'].mention, true);
  assert.strictEqual(h.view.shownBadge, 0, 'the badge is Needs you\'s now (note 621), on the hidden view');
  assert.ok(h.fetch.calls.some((c) => c.url.includes('/issue/DEMO-2/comment')));
  assert.ok(!h.fetch.calls.some((c) => c.url.includes('/issue/DEMO-1/comment')), 'comments only for changed issues');
  h.view.webview._receive({ type: 'open', key: 'DEMO-2' });
  ui.panels.at(-1).webview._receive({ type: 'ready' });
  await settle();
  assert.strictEqual(lastState(h.view).events['DEMO-1'], undefined);
  assert.strictEqual(h.view.shownBadge, 0);
});

const docOf = (content) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content }] });

test('a description that newly mentions me lights the ticket', async () => {
  const h = start();
  await settle();
  h.clock.t += 120000;
  const at = new Date(h.clock.t - 30000).toISOString();
  h.world.updated = [raw('DEMO-2', { parent: 'DEMO-1', assignee: OTHER, updated: at, description: docOf([{ type: 'mention', attrs: { id: ME.accountId, text: '@Ann' } }]) })];
  await ui.commands['jay.refresh']();
  await settle();
  assert.strictEqual(lastState(h.view).events['DEMO-2'].mention, true);
  const updated = h.fetch.calls.filter((c) => c.jql && !needsSearch(c) && /AND updated >= /.test(c.jql));
  assert.ok(updated.length && updated.every((c) => c.fields.includes('description')), 'the updated-since and mine searches ask for the description');
});

test('an old description mention does not light on a later status-only change', async () => {
  const mentioning = docOf([{ type: 'mention', attrs: { id: ME.accountId, text: '@Ann' } }]);
  const h = start({ world: { children: [raw('DEMO-2', { parent: 'DEMO-1', assignee: OTHER, description: mentioning })] } });
  await settle();
  assert.ok(h.fetch.calls.filter((c) => c.jql && !needsSearch(c)).every((c) => c.fields.includes('description')), 'full loads read the description too');
  h.clock.t += 120000;
  const moved = raw('DEMO-2', { parent: 'DEMO-1', assignee: OTHER, description: mentioning, updated: new Date(h.clock.t - 30000).toISOString() });
  moved.fields.status = { name: 'In Progress', statusCategory: { key: 'indeterminate' } };
  h.world.updated = [moved];
  await ui.commands['jay.refresh']();
  await settle();
  const st = lastState(h.view);
  assert.strictEqual(st.groups[0].nodes[0].children[0].status, 'In Progress', 'the change was seen');
  assert.strictEqual(st.events['DEMO-2'], undefined);
});

test('restart shows nothing of the last sign-in until it knows who this is', async () => {
  const h = start();
  await settle();
  assert.deepStrictEqual(keysOf(lastState(h.view)), ['DEMO-1']);
  ui.setConfig('jira.site', SITE);   // a restart; the state below is what shows before myself() answers
  const st = lastState(h.view);
  assert.deepStrictEqual(st.groups, []);
  assert.deepStrictEqual([st.account, st.accountTip], ['Signing in…', null]);
  assert.strictEqual(h.view.shownBadge, 0);
  await settle();
  assert.deepStrictEqual(keysOf(lastState(h.view)), ['DEMO-1']);
  assert.strictEqual(lastState(h.view).accountTip, 'Signed in as ann@example.com (API token)');
});

test('the offline note stays until the poller that went offline succeeds', async () => {
  const h = start();
  await settle();
  const [tree, tab, mine] = h.api.pollers;
  h.world.offline = true;
  tree.kick(); mine.kick(); await settle();
  assert.strictEqual(lastState(h.view).note, 'Offline, retrying');
  tab.kick(); await settle();
  assert.strictEqual(lastState(h.view).note, 'Offline, retrying', 'a tab poll succeeding does not clear it');
  h.world.offline = false;
  tree.kick(); await settle();
  assert.strictEqual(lastState(h.view).note, 'Offline, retrying', 'the mine poll is still offline');
  mine.kick(); await settle();
  assert.strictEqual(lastState(h.view).note, null);
});

test('a 429 on the visible tab makes the tab poller back off', async () => {
  const h = start();
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  ui.panels.at(-1).webview._receive({ type: 'ready' });
  await settle();
  h.world.fail = (p, init) => (p === '/rest/api/3/issue/DEMO-1' && init.method === 'GET' ? new Response('{}', { status: 429 }) : undefined);
  h.api.pollers[1].kick(); await settle();
  assert.deepStrictEqual(h.timers.delays(), [5000, 60000, 120000, 300000, 900000]);
});

test('the mine poll window covers the time since its last success', async () => {
  const h = start({ focused: false });
  await settle();
  const mineJql = () => h.fetch.calls.filter((c) => c.jql && !needsSearch(c) && c.jql.startsWith('assignee = currentUser()')).map((c) => c.jql);
  assert.deepStrictEqual(mineJql(), ['assignee = currentUser() AND updated >= "-6m"']);
  h.clock.t += 20 * 60000;
  h.timers.fire(); await settle();
  const m = Number(/-(\d+)m"$/.exec(mineJql().at(-1))[1]);
  assert.ok(m >= 21, `window ${m}m`);
  h.clock.t += 30 * 86400000;
  h.timers.fire(); await settle();
  assert.strictEqual(mineJql().at(-1), 'assignee = currentUser() AND updated >= "-10080m"', 'capped at 7 days');
});

test('signing in as someone else resets the view and events; the same account keeps them', async () => {
  const h = start();
  await settle();
  const events = h.api.state.events;
  const epicLoads = () => h.fetch.calls.filter((c) => c.jql && c.jql.includes('issuetype = Epic')).length;
  let loads = epicLoads();
  ui.setConfig('jira.site', SITE); await settle();
  assert.strictEqual(h.api.state.events, events, 'same account: same events');
  assert.strictEqual(epicLoads(), loads + 1, 'every sign-in reloads the view in full');
  h.world.me = { accountId: 'acc-cy', displayName: 'Cy Other', emailAddress: 'cy@example.com' };
  loads = epicLoads();
  ui.setConfig('jira.site', SITE); await settle();
  assert.notStrictEqual(h.api.state.events, events, 'another account: new events');
  assert.strictEqual(epicLoads(), loads + 1);
  assert.strictEqual(lastState(h.view).accountTip, 'Signed in as cy@example.com (API token)');
});

test('Sign In clears the signed-out flag only on success; setMode reloads in full', async () => {
  const h = start();
  await settle();
  const epicLoads = () => h.fetch.calls.filter((c) => c.jql && c.jql.includes('issuetype = Epic')).length;
  const loads = epicLoads();
  h.view.webview._receive({ type: 'setMode', mode: 'all' }); await settle();
  assert.strictEqual(epicLoads(), loads + 1);
  await ui.commands['jay.signOut']();
  assert.strictEqual(h.gs.get('jay.signedOut'), true);
  h.world.reject = true;
  await submitForm(h, SITE, 'ann@example.com', 'bad');
  assert.strictEqual(h.gs.get('jay.signedOut'), true, 'still signed out after a failed sign-in');
  await submitForm(h, 'not a site', 'ann@example.com', 'good');
  assert.strictEqual(h.gs.get('jay.signedOut'), true, 'still signed out after a bad site');
  h.world.reject = false;
  await submitForm(h, SITE, 'ann@example.com', 'good');
  assert.strictEqual(h.gs.get('jay.signedOut'), undefined);
});

function envFile(home, token = 'tok-env') {
  const f = path.join(home, 'jira-mcp');
  fs.writeFileSync(f, `#!/bin/bash\nexport JIRA_URL="${SITE}/"\nexport JIRA_USERNAME=ann@example.com\nexport JIRA_API_TOKEN=${token}\nexec mcp-atlassian "$@"\n`, { mode: 0o600 });
  return f;
}
test('signing in from an env token file shows the tree with basic auth to JIRA_URL', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-env-'));
  const file = envFile(home);
  const h = start({ config: { 'jira.signIn.tokenFile': file } });
  await settle();
  assert.ok(h.fetch.calls.length > 0);
  for (const c of h.fetch.calls) {
    assert.ok(c.url.startsWith(SITE + '/rest/api/3/'), c.url);
    assert.strictEqual(c.auth, 'Basic ' + Buffer.from('ann@example.com:tok-env').toString('base64'));
  }
  const st = lastState(h.view);
  assert.strictEqual(st.signedIn, true); assert.deepStrictEqual(keysOf(st), ['DEMO-1']);
  assert.strictEqual(ui.watchers.length, 1, 'the env file is watched too');
});
test('a 401 from an env token file says to update the token in the file and stops polling', async () => {
  const h = start({ config: { 'jira.signIn.tokenFile': '~/jira-mcp' }, world: { reject: true } });
  envFile(h.home, 'tok-secret-xyz');
  await settle();
  const st = lastState(h.view);
  assert.strictEqual(st.signedIn, false);
  assert.strictEqual(st.error, 'Update the Jira API token in ~/jira-mcp');
  assert.deepStrictEqual(h.timers.delays(), [30000], 'all pollers stopped; only the token file check is waiting');
  assert.ok(!JSON.stringify(h.view.webview.posted).includes('tok-secret-xyz') && !ui.out.some((l) => l.includes('tok-secret-xyz')));
});

const searchReplies = (view) => view.webview.posted.filter((m) => m.type === 'searchResults');
const textCalls = (h) => h.fetch.calls.filter((c) => c.jql && c.jql.startsWith('text ~'));

test('sidebar search: exact JQL, 20-item cap, mapped items', async () => {
  const hits = Array.from({ length: 30 }, (_, i) => raw(`OTH-${i + 1}`, { summary: `Widget ${i + 1}`, assignee: i === 0 ? ME : i === 1 ? null : OTHER }));
  hits[2].fields.status = { name: 'In Progress', statusCategory: { key: 'indeterminate' } };
  const h = start({ world: { search: (body, ok) => ok({ issues: hits.slice(0, body.maxResults), nextPageToken: 'more' }) } });
  await settle();
  h.view.webview._receive({ type: 'search', id: 7, query: 'wid"get\\x' });
  await settle();
  const [call] = textCalls(h);
  assert.strictEqual(call.jql, String.raw`text ~ "wid\\\"get\\\\x" ORDER BY updated DESC`);
  assert.ok(call.fields.includes('summary') && !call.fields.includes('description'));
  const [r] = searchReplies(h.view);
  assert.strictEqual(textCalls(h).length, 1, 'the cap stops paging');
  assert.strictEqual(r.id, 7); assert.strictEqual(r.query, 'wid"get\\x'); assert.strictEqual(r.items.length, 20);
  const rest = { type: 'Task', priority: null, due: null, labels: [], estimate: null };
  assert.deepStrictEqual(r.items[0], { key: 'OTH-1', summary: 'Widget 1', who: 'Ann', status: null, mine: true, assignee: 'Ann Example', statusName: 'To Do', owner: 'me', ...rest });
  assert.deepStrictEqual(r.items[1], { key: 'OTH-2', summary: 'Widget 2', who: '-', status: null, mine: false, assignee: null, statusName: 'To Do', owner: 'none', ...rest });
  assert.deepStrictEqual(r.items[2], { key: 'OTH-3', summary: 'Widget 3', who: 'Bo', status: 'In Progress', mine: false, assignee: 'Bo Sample', statusName: 'In Progress', owner: 'other', ...rest });
});

test('sidebar search: a key-like query is looked up on its own; a missing one is ignored, a real one comes first', async () => {
  const hits = [raw('OTH-1', { summary: 'About UTF-8' }), raw('DEMO-2')];
  const h = start({ world: { search: (b, ok) => ok({ issues: hits }) } });
  await settle();
  h.view.webview._receive({ type: 'search', id: 1, query: 'UTF-8' });
  await settle();
  assert.strictEqual(textCalls(h)[0].jql, String.raw`text ~ "UTF\\-8" ORDER BY updated DESC`, 'no key clause, which Jira would reject');
  assert.ok(h.fetch.calls.some((c) => c.url.includes('/rest/api/3/issue/UTF-8')), 'the key is looked up');
  assert.deepStrictEqual(searchReplies(h.view)[0].items.map((i) => i.key), ['OTH-1', 'DEMO-2'], "its 404 is ignored: the text results still show");
  h.view.webview._receive({ type: 'search', id: 2, query: 'demo-2' });
  await settle();
  assert.strictEqual(textCalls(h)[1].jql, String.raw`text ~ "demo\\-2" ORDER BY updated DESC`);
  assert.deepStrictEqual(searchReplies(h.view)[1].items.map((i) => i.key), ['DEMO-2', 'OTH-1'], 'the issue itself first, once');
  // a 400 for the key is ignored too; any other failure is a failed search
  h.world.fail = (p) => (p === '/rest/api/3/issue/ABC-1' ? new Response('{}', { status: 400 }) : null);
  h.view.webview._receive({ type: 'search', id: 3, query: 'ABC-1' });
  await settle();
  assert.deepStrictEqual(searchReplies(h.view)[2].items.map((i) => i.key), ['OTH-1', 'DEMO-2']);
});

test('sidebar search: Lucene special characters are escaped inside the JQL string', async () => {
  const h = start({ world: { search: (b, ok) => ok({ issues: [] }) } });
  await settle();
  const cases = [['[Q3FY27]', String.raw`\\[Q3FY27\\]`], ['C++', String.raw`C\\+\\+`], ['a && b || !c', String.raw`a \\&\\& b \\|\\| \\!c`],
    ['(x){y}^"z"~*?:/', String.raw`\\(x\\)\\{y\\}\\^\\\"z\\\"\\~\\*\\?\\:\\/`], [String.raw`back\slash`, String.raw`back\\\\slash`]];
  let id = 0;
  for (const [q] of cases) h.view.webview._receive({ type: 'search', id: ++id, query: q });
  await settle();
  assert.deepStrictEqual(textCalls(h).map((c) => c.jql), cases.map(([, e]) => `text ~ "${e}" ORDER BY updated DESC`));
});

test('sidebar search: invalid messages are ignored', async () => {
  const h = start({ world: { search: (b, ok) => ok({ issues: [] }) } });
  await settle();
  for (const m of [{ query: 'abc' }, { id: 1 }, { id: '1', query: 'abc' }, { id: 1, query: 'ab' }, { id: 1, query: 5 }, { id: 1, query: 'x'.repeat(201) }]) h.view.webview._receive({ type: 'search', ...m });
  await settle();
  assert.strictEqual(textCalls(h).length, 0); assert.strictEqual(searchReplies(h.view).length, 0);
  h.view.webview._receive({ type: 'search', id: 1, query: 'x'.repeat(200) });
  await settle();
  assert.strictEqual(textCalls(h).length, 1);
});

test('sidebar search: not signed in replies with the error', async () => {
  const h = start({ signedOut: true });
  await settle();
  h.view.webview._receive({ type: 'search', id: 3, query: 'widget' });
  await settle();
  assert.deepStrictEqual(searchReplies(h.view), [{ type: 'searchResults', id: 3, query: 'widget', error: 'Jira search failed' }]);
  assert.strictEqual(h.fetch.calls.length, 0);
});

test('sidebar search: a failing search leaves sign-in, pollers and note alone', async () => {
  for (const fail of [() => new Response('{}', { status: 401 }), () => { throw new TypeError('fetch failed'); }, () => new Response('{}', { status: 500 })]) {
    const h = start({});
    await settle();
    const before = { st: lastState(h.view), pending: h.timers.pending.size, running: h.api.state.running };
    h.world.fail = (p) => (/search\/jql/.test(p) ? fail() : null);
    h.world.search = () => { throw new Error('unused'); };
    h.view.webview._receive({ type: 'search', id: 9, query: 'widget' });
    await settle();
    assert.deepStrictEqual(searchReplies(h.view), [{ type: 'searchResults', id: 9, query: 'widget', error: 'Jira search failed' }]);
    const after = lastState(h.view);
    assert.strictEqual(after.signedIn, true); assert.strictEqual(after.error, before.st.error); assert.strictEqual(after.note, before.st.note);
    assert.strictEqual(h.timers.pending.size, before.pending); assert.strictEqual(h.api.state.running, before.running);
    ext.deactivate(); running.length = 0;
  }
});

test('columns setting is validated and sent in the state; a change re-posts state', async () => {
  const h = start();
  await settle();
  const cols = () => lastState(h.view).columns;
  assert.deepStrictEqual(cols(), ['key', 'summary', 'status'], 'default');
  const set = (v) => { const n = h.view.webview.posted.length; ui.setConfig('jira.columns', v); assert.ok(h.view.webview.posted.length > n, 'state re-posted'); return cols(); };
  assert.deepStrictEqual(set(['key', 'bogus', 'estimate', 'due', 'estimate', 'key']), ['key', 'summary', 'estimate', 'due'], 'unknown and duplicates dropped, summary forced after key');
  assert.deepStrictEqual(set(['priority', 'type']), ['summary', 'priority', 'type'], 'summary first when no key');
  assert.deepStrictEqual(set(['labels', 'key']), ['labels', 'key', 'summary']);
  assert.deepStrictEqual(set('key'), ['key', 'summary', 'status'], 'non-array falls back');
  assert.deepStrictEqual(set([]), ['summary'], 'empty array still shows summary');
});

// ---- periods: quarters, sprints or fix versions
const sprint = (id, state, o = {}) => ({ id, name: `Sprint ${id}`, state, startDate: o.start || null, endDate: o.end || null });
function sprintWorld(o = {}) {
  return Object.assign({
    boards: [{ id: 1, name: 'Demo board', type: 'scrum' }],
    sprints: { 1: [sprint(42, 'active'), sprint(43, 'future', { start: '2027-02-01T00:00:00.000Z' })] },
    versions: [{ id: '10001', name: 'v1.0', released: false, archived: false }],
    inPeriod: {
      'sprint = 42': [raw('DEMO-2', { parent: 'DEMO-1', assignee: OTHER }), raw('DEMO-5')],
      'sprint = 43': [raw('DEMO-6')],
      'fixVersion = 10001': [raw('DEMO-8', { assignee: OTHER })],
    },
  }, o);
}
const jqls = (h) => h.fetch.calls.filter((c) => c.jql).map((c) => c.jql);

test('jira.period sprint: the picker lists sprints and the tree comes from the members; changing the setting swaps without a reload', async () => {
  const h = start({ config: { 'jira.period': 'sprint' }, world: sprintWorld() });
  await settle();
  let st = lastState(h.view);
  assert.strictEqual(st.periodKind, 'sprint'); assert.strictEqual(st.periodNote, null);
  assert.deepStrictEqual(st.quarters, [{ id: '42', label: 'Sprint 42' }, { id: '43', label: 'Sprint 43 (future)' }, { id: 'any', label: 'Any sprint' }]);
  assert.strictEqual(st.quarter, '42', 'the active sprint by default');
  assert.ok(jqls(h).includes('project = "DEMO" AND sprint = 42'));
  assert.ok(!jqls(h).some((j) => j.includes('issuetype = Epic')), 'no quarter query in sprint mode');
  assert.deepStrictEqual(st.groups.map((g) => g.id), ['mine', 'noepic']);
  assert.deepStrictEqual(keysOf(st), ['DEMO-1', 'DEMO-5']);
  assert.ok(h.fetch.calls.some((c) => c.url.includes('/rest/agile/1.0/board?projectKeyOrId=DEMO')));

  ui.setConfig('jira.period', 'quarter'); await settle();
  st = lastState(h.view);
  assert.strictEqual(st.periodKind, 'quarter'); assert.strictEqual(st.quarter, 'any');
  assert.deepStrictEqual(keysOf(st), ['DEMO-1']); assert.deepStrictEqual(st.groups.map((g) => g.id), ['mine']);
  assert.ok(jqls(h).some((j) => j.includes('issuetype = Epic')));

  ui.setConfig('jira.period', 'fixVersion'); await settle();
  st = lastState(h.view);
  assert.strictEqual(st.periodKind, 'fixVersion');
  assert.deepStrictEqual(st.quarters.map((c) => c.id), ['10001', 'any']); assert.strictEqual(st.quarter, '10001');
  assert.ok(jqls(h).includes('project = "DEMO" AND fixVersion = 10001'));
  ui.view.webview._receive({ type: 'setMode', mode: 'all' }); await settle();
  assert.deepStrictEqual(lastState(h.view).groups.map((g) => [g.id, g.title]), [['noepic', 'No epic']]);
  assert.deepStrictEqual(keysOf(lastState(h.view)), ['DEMO-8']);
  assert.strictEqual(h.timers.pending.size, 5);
});

test('the Agile API refused: a picker note and the quarter view, the setting untouched, sign-in and pollers kept', async () => {
  for (const status of [401, 403, 404]) {
    const h = start({ config: { 'jira.period': 'sprint' }, world: sprintWorld({ fail: (p) => (p.startsWith('/rest/agile/') ? new Response('{}', { status }) : null) }) });
    await settle();
    const st = lastState(h.view);
    assert.strictEqual(st.signedIn, true, `${status}`); assert.strictEqual(st.error, null);
    assert.strictEqual(st.periodNote, 'Sprints not available with this sign-in');
    assert.strictEqual(st.periodKind, 'quarter'); assert.strictEqual(st.quarter, 'any');
    assert.deepStrictEqual(keysOf(st), ['DEMO-1']);
    assert.strictEqual(ui.config['jira.period'], 'sprint', 'the setting is not changed');
    assert.strictEqual(h.timers.pending.size, 5, 'all five pollers (Needs you\'s two among them) still scheduled');
    assert.strictEqual(h.api.state.running, true);
    assert.strictEqual(h.fetch.calls.filter((c) => c.url.includes('/rest/agile/')).length, 1, 'no refresh-and-retry on the refusal');
    ext.deactivate(); running.length = 0;
  }
});

test('each mode remembers its own choice; setPeriod is validated against the current choices; setQuarter still works', async () => {
  const h = start({ config: { 'jira.period': 'sprint' }, world: sprintWorld() });
  await settle();
  const r = (m) => h.view.webview._receive(m);
  r({ type: 'setPeriod', id: 'FY2027Q1' }); r({ type: 'setPeriod', id: 43 }); r({ type: 'setPeriod' });
  assert.strictEqual(h.gs.get('jay.sprint'), undefined, 'not a sprint choice: ignored');
  r({ type: 'setPeriod', id: '43' }); await settle();
  assert.strictEqual(h.gs.get('jay.sprint'), '43');
  assert.strictEqual(lastState(h.view).quarter, '43');
  assert.ok(jqls(h).includes('project = "DEMO" AND sprint = 43'));
  assert.deepStrictEqual(keysOf(lastState(h.view)), ['DEMO-6']);
  assert.strictEqual(h.gs.get('jay.quarter'), 'any', 'the quarter choice is its own');

  ui.setConfig('jira.period', 'quarter'); await settle();
  assert.strictEqual(lastState(h.view).quarter, 'any');
  r({ type: 'setQuarter', id: 'FY2027Q2' });
  assert.strictEqual(h.gs.get('jay.quarter'), 'FY2027Q2');
  r({ type: 'setPeriod', id: '43' });
  assert.strictEqual(h.gs.get('jay.quarter'), 'FY2027Q2', 'a sprint id is not a quarter choice');

  ui.setConfig('jira.period', 'sprint'); await settle();
  assert.strictEqual(lastState(h.view).quarter, '43', 'back to sprints: the remembered sprint');
  r({ type: 'setPeriod', id: '42' });
  assert.strictEqual(h.gs.get('jay.sprint'), 'current', 'the default follows the active sprint');
});

test('sprint mode: a ticket new to the period is bold and marked new, without the badge; the epic above it rolls up bold', async () => {
  const h = start({ config: { 'jira.period': 'sprint' }, world: sprintWorld() });
  await settle();
  assert.deepStrictEqual(lastState(h.view).events, {}, 'the first load is the baseline');
  h.clock.t += 120000;
  const joined = raw('DEMO-7', { parent: 'DEMO-1', assignee: OTHER, updated: new Date(h.clock.t - 30000).toISOString() });
  h.world.inPeriod['sprint = 42'].push(joined);
  h.world.children.push(joined);   // so its tab can load
  h.world.updated = [joined];
  await ui.commands['jay.refresh']();
  await settle();
  const st = lastState(h.view);
  assert.ok(jqls(h).includes('key in (DEMO-7) AND sprint = 42'));
  assert.deepStrictEqual(st.events['DEMO-7'], { mention: false, bold: true, newEpic: true });
  assert.deepStrictEqual(st.events['DEMO-1'], { mention: false, bold: true, newEpic: false }, 'a parent epic is not a member');
  assert.strictEqual(h.view.shownBadge, 0);
  h.view.webview._receive({ type: 'open', key: 'DEMO-7' });
  ui.panels.at(-1).webview._receive({ type: 'ready' });
  await settle();
  assert.strictEqual(lastState(h.view).events['DEMO-7'], undefined, 'seen clears it');
});

test('sign out forgets the cached sprint list (Jira data kept in globalState)', async () => {
  const h = start({ config: { 'jira.period': 'sprint' }, world: sprintWorld() });
  await settle();
  assert.ok(JSON.stringify(h.gs.get('jay.periodLists')).includes('Sprint 42'));
  await ui.commands['jay.signOut']();
  assert.strictEqual(h.gs.get('jay.periodLists'), undefined);
  assert.deepStrictEqual(lastState(h.view).quarters, [], 'nothing of the list is shown');
});

// ---- quarters, with the project's current sprints after them: read from the Sprint field of its tickets
const OPEN = 'sprint in openSprints()';
const cur = (id, board = 7) => ({ ...sprint(id, 'active', { start: '2027-01-04T10:00:00.000Z', end: '2027-01-18T10:00:00.000Z' }), boardId: board });
/** What the search for tickets in an open sprint finds: a ticket in each of these. */
const ticketsIn = (...sprints) => sprints.map((s, i) => { const t = raw(`DEMO-${90 + i}`); t.fields.customfield_9 = [s]; return t; });
function openWorld(sprints, o = {}) {
  const w = sprintWorld({ fields: [{ id: 'customfield_9', name: 'Sprint', schema: { type: 'array', items: 'json', custom: 'com.pyxis.greenhopper.jira:gh-sprint' } }], ...o });
  w.inPeriod[OPEN] = ticketsIn(...sprints);
  return w;
}
const sprintsListed = (st) => st.quarters.slice(7);   // after the six quarters and Any quarter

test("quarters: the current sprint is listed after them and nothing waits for it; picked, it shows the sprint's tickets", async () => {
  const held = gate();
  const h = start({ world: openWorld([cur(42)], { hold: { [FIELDS_PATH]: held.p } }) });
  await settle();
  let st = lastState(h.view);
  assert.deepStrictEqual(keysOf(st), ['DEMO-1'], "the quarter's tickets are there while the sprints are still asked for");
  assert.deepStrictEqual([st.quarters.length, st.treeLoading], [7, false]);
  held.release(); await settle();
  st = lastState(h.view);
  assert.deepStrictEqual(sprintsListed(st), [{ id: '42', label: 'Sprint 42', sprint: true }]);
  assert.deepStrictEqual([st.quarters[6].id, st.quarter, st.periodKind, st.periodNote], ['any', 'any', 'quarter', null]);

  h.view.webview._receive({ type: 'setPeriod', id: '42' }); await settle();
  st = lastState(h.view);
  assert.strictEqual(st.quarter, '42'); assert.ok(jqls(h).includes('project = "DEMO" AND sprint = 42'));
  assert.deepStrictEqual(keysOf(st), ['DEMO-1', 'DEMO-5']); assert.deepStrictEqual(st.groups.map((g) => g.id), ['mine', 'noepic']);
  assert.strictEqual(sprintsListed(st).length, 1);
  assert.ok(!h.fetch.calls.some((c) => c.url.includes('/rest/agile/')), 'no board is asked for: this sign-in may not read them');
  h.view.webview._receive({ type: 'setPeriod', id: 'any' }); await settle();
  st = lastState(h.view);
  assert.strictEqual(st.quarter, 'any'); assert.deepStrictEqual(keysOf(st), ['DEMO-1']);
  assert.strictEqual(jqls(h).filter((j) => j.includes(OPEN)).length, 1, 'read again after 15 minutes, not at each pick');
});

test("a picked sprint that has ended gives way to its board's next one at a refresh, and no quarter shows in between", async () => {
  const h = start({ world: openWorld([cur(42), cur(50, 8)]), stored: { 'jay.quarter': { sprint: '42', board: 7 } } });
  await settle();
  assert.strictEqual(lastState(h.view).quarter, '42'); assert.deepStrictEqual(keysOf(lastState(h.view)), ['DEMO-1', 'DEMO-5']);
  h.world.inPeriod[OPEN] = ticketsIn(cur(43), cur(50, 8));
  const n = h.view.webview.posted.length;
  await ui.commands['jay.refresh'](); await settle();
  assert.strictEqual(lastState(h.view).quarter, '43'); assert.deepStrictEqual(keysOf(lastState(h.view)), ['DEMO-6']);
  const between = h.view.webview.posted.slice(n).filter((m) => m.type === 'state').map((m) => m.quarter);
  assert.deepStrictEqual([...new Set(between)], ['42', '43']);
  assert.ok(!jqls(h).some((j) => j.includes('issuetype = Epic')), "a quarter's tickets are never asked for");
});

test("another project's sprints are listed for it, though it was picked while the first one's tree was loading", async () => {
  const held = gate(), world = openWorld([cur(42)], { gate: held.p });
  world.inPeriod[`OTH|${OPEN}`] = ticketsIn(cur(60));
  const h = start({ world });
  await settle();
  h.view.webview._receive({ type: 'setProject', key: 'OTH' });
  h.world.gate = null; held.release(); await settle(80);
  const st = lastState(h.view);
  assert.strictEqual(st.project, 'OTH'); assert.deepStrictEqual(sprintsListed(st).map((c) => c.id), ['60']);
});

test('the sprints failing to load changes nothing else: a line in the log, none when offline, and another try at the next poll', async () => {
  const h = start({ world: openWorld([cur(42)], { fail: (p) => (p === FIELDS_PATH ? new Response('{}', { status: 500 }) : null) }) });
  const logged = () => ui.out.filter((l) => l.includes('Jira returned 500')).length;
  await settle();
  const st = lastState(h.view);
  assert.deepStrictEqual([st.signedIn, st.error, st.note, st.periodNote, st.quarters.length], [true, null, null, null, 7]);
  assert.deepStrictEqual(keysOf(st), ['DEMO-1']); assert.strictEqual(logged(), 1);
  const lines = ui.out.length;
  h.world.fail = (p) => { if (p === FIELDS_PATH) throw new TypeError('fetch failed'); return null; };
  h.timers.fire(); await settle();
  assert.strictEqual(ui.out.length, lines, 'offline is said by the polls'); assert.strictEqual(lastState(h.view).quarters.length, 7);
  h.world.fail = null; h.timers.fire(); await settle();
  assert.deepStrictEqual(sprintsListed(lastState(h.view)).map((c) => c.id), ['42']);
});

test("the sprints' 401 for a sign-in that was replaced signs nobody out; the current one's does, as any other", async () => {
  const held = gate(); let bad = false;
  const h = start({ world: openWorld([cur(42)], { hold: { [FIELDS_PATH]: held.p }, fail: (p) => (bad && p === FIELDS_PATH ? new Response('{}', { status: 401 }) : null) }) });
  await settle();
  h.world.hold = null;
  ui.setConfig('jira.site', SITE); await settle();   // signs in again
  assert.deepStrictEqual(sprintsListed(lastState(h.view)).map((c) => c.id), ['42']);
  bad = true; held.release(); await settle();
  assert.deepStrictEqual([lastState(h.view).signedIn, lastState(h.view).error], [true, null]);
  ui.setConfig('jira.site', SITE); await settle();
  assert.deepStrictEqual([lastState(h.view).signedIn, lastState(h.view).error], [false, 'API token rejected: Jira: Sign In again']);
});

test("a poll's 401, or its finding no network, for a sign-in that was replaced says nothing about the new one, whose tickets come at once", async () => {
  for (const late of [() => new Response('{}', { status: 401 }), () => { throw new TypeError('fetch failed'); }]) {
    const held = gate(); let first = true;
    const h = start({ world: { fail: (p, init) => { if (!first || !/issuetype = Epic/.test(init.body || '')) return undefined; first = false; return held.p.then(late); } } });
    await settle();
    ui.setConfig('jira.site', SITE); await settle();   // signs in again, while the tree's first load is on its way
    held.release(); await settle();
    const st = lastState(h.view);
    assert.deepStrictEqual([first, st.signedIn, st.error, st.note], [false, true, null, null]);
    assert.deepStrictEqual([keysOf(st), st.treeLoading], [['DEMO-1'], false], 'not a minute after the old load ended');
    ext.deactivate(); running.length = 0;
  }
});

test("a Confluence poll that ends late for a sign-in that was replaced says nothing about the new one, whose spaces come at once", async () => {
  const MYSELF = '/rest/api/3/myself', PROBE = '/api/v2/spaces';
  for (const [asked, late] of [[MYSELF, () => new Response('{}', { status: 401 })], [PROBE, () => new Response('{}', { status: 429 })], [PROBE, () => { throw new TypeError('fetch failed'); }]]) {
    const held = gate(); let first = true;
    const once = (p) => { if (!first || p !== asked) return undefined; first = false; return held.p.then(late); };
    const h = start({ confluence: true, world: { fail: once, wikiFail: once } });
    await settle(80);
    ui.setConfig('jira.site', SITE); await settle(80);   // signs in again, while it is on its way
    held.release(); await settle(80);
    const st = lastState(h.view);
    assert.deepStrictEqual([first, st.signedIn, st.error, st.conf.note, st.conf.spaces.length], [false, true, null, null, 1]);
    ext.deactivate(); running.length = 0;
  }
});

test('throttled before he signs in again and after it: both sides still say so', async () => {
  const busy = (p) => (p === '/rest/api/3/myself' ? undefined : new Response('{}', { status: 429 }));
  const h = start({ confluence: true, world: { fail: busy, wikiFail: busy } });
  await settle(80);
  const notes = () => [lastState(h.view).note, lastState(h.view).conf.note], both = ['Jira is throttling, retrying', 'Confluence is throttling, retrying'];
  assert.deepStrictEqual(notes(), both);
  ui.setConfig('jira.site', SITE); await settle(80);
  assert.deepStrictEqual(notes(), both);
});

/** Holds the first request `is` picks once `on` is set; come() lets its 401 come, or what `ends` does instead. */
function late401(is, ends = () => new Response('{}', { status: 401 })) {
  const g = gate(), late = { on: false, come: g.release };
  late.fail = (p, init) => { if (!late.on || !is(p, init)) return undefined; late.on = false; return g.p.then(ends); };
  return late;
}
/** He signs in again while it is on its way, then it comes: whether the sidebar has him signed in, and its error. */
async function signedInMeanwhile(h, late) {
  assert.strictEqual(late.on, false, 'asked for');
  ui.setConfig('jira.site', SITE); await settle(80);
  late.come(); await settle(80);
  return [lastState(h.view).signedIn, lastState(h.view).error];
}
const theTicket = (p, init) => p === '/rest/api/3/issue/DEMO-1' && init.method === 'GET';

test('a kept token file: a request refused late, once the keeper has renewed its token for another one, goes again and signs nobody out', async () => {
  const one = GOOD('one'), late = late401((p) => p === '/rest/api/3/search/jql'); let refusing = false, renewed = false;
  // as the keeper does: it renews once for a token that Jira refused, and knows of no better one when asked again
  const h = startKept((_, write) => { if (!renewed) { renewed = true; write(GOOD('two')); } return answer('fresh'); }, { token: one, world: {
    fail: (p, init) => (refusing && init.headers.Authorization === 'Bearer ' + one ? late.fail(p, init) || new Response('{}', { status: 401 }) : undefined) } });
  await settle(); assert.deepStrictEqual(looks(h), IN); assert.deepStrictEqual(sentWith(h), ['Bearer ' + one]);
  refusing = late.on = true; const from = h.fetch.calls.length; h.timers.fire(); await settle();
  assert.strictEqual(late.on, false, 'one search is held'); assert.deepStrictEqual(sentWith(h, from), ['Bearer ' + one, 'Bearer ' + GOOD('two')], 'the rest went again with the new token');
  const n = h.fetch.calls.length; late.come(); await settle();
  assert.deepStrictEqual(looks(h), IN); assert.strictEqual(h.fetch.calls[n].auth, 'Bearer ' + GOOD('two'), 'and so did that one');
  assert.ok(h.asked.length > 1 && h.asked.every(([, how]) => how.refused === one), 'only ever asked about the one that was refused');
  closeKept(h);
});

test("an open ticket tab's check, refused late for a sign-in that was replaced, signs nobody out of the new one", async () => {
  const late = late401(theTicket), h = start({ world: { fail: late.fail } });
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  ui.panels.at(-1).webview._receive({ type: 'ready' }); await settle();
  late.on = true; h.api.pollers[1].kick(); await settle();
  assert.deepStrictEqual(await signedInMeanwhile(h, late), [true, null]);
});

test('a ticket tab still loading for a sign-in that was replaced loads by itself, with the new one', async () => {
  const late = late401(theTicket), h = start({ world: { fail: late.fail } });
  await settle();
  late.on = true; h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  const tab = ui.panels.at(-1).webview; tab._receive({ type: 'ready' }); await settle();
  assert.deepStrictEqual(await signedInMeanwhile(h, late), [true, null]);
  assert.deepStrictEqual(tab.posted.map((m) => m.type), ['render'], 'nothing for him to do');
});

test('a ticket tab still loading for a sign-in that was replaced waits when the new one is refused too, before it or after', async () => {
  for (const newFirst of [true, false]) {
    const late = late401(theTicket), h = start({ world: { fail: late.fail } });
    await settle();
    late.on = true; h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
    const tab = ui.panels.at(-1).webview; tab._receive({ type: 'ready' }); await settle();
    h.world.reject = newFirst; ui.setConfig('jira.site', SITE); await settle(80);
    assert.strictEqual(lastState(h.view).signedIn, !newFirst);
    const asked = h.fetch.calls.length; h.world.reject = true; late.come(); await settle(80);
    assert.deepStrictEqual([lastState(h.view).signedIn, tab.posted.at(-1).type], [false, 'waiting'], `the new one first: ${newFirst}`);
    if (newFirst) assert.strictEqual(h.fetch.calls.length, asked, 'the new one, refused already, is not asked again');
    h.world.reject = false; ui.setConfig('jira.site', SITE); await settle(80);
    assert.strictEqual(tab.posted.at(-1).type, 'render', `the new one first: ${newFirst}`);
    ext.deactivate(); running.length = 0;
  }
});

test('a ticket tab still loading, refused once there is no sign-in at all, waits for the next one and loads by itself', async () => {
  const late = late401(theTicket), h = start({ world: { fail: late.fail } });
  await settle();
  late.on = true; h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  const tab = ui.panels.at(-1).webview; tab._receive({ type: 'ready' }); await settle();
  ui.setConfig('jira.site', ''); await settle();
  late.come(); await settle();
  assert.deepStrictEqual([late.on, lastState(h.view).signedIn, tab.posted.at(-1).type], [false, false, 'waiting']);
  ui.setConfig('jira.site', SITE); await settle(80);
  assert.strictEqual(tab.posted.at(-1).type, 'render');
});

test('the watched count, refused late for a sign-in that was replaced, signs nobody out of the new one', async () => {
  const late = late401((p, init) => /watcher = currentUser/.test(init.body || '')); late.on = true;
  const h = start({ world: { fail: late.fail } });
  await settle(80);
  assert.deepStrictEqual(await signedInMeanwhile(h, late), [true, null]);
});

test("the Connections page's check, refused late for a sign-in that was replaced, signs nobody out of the new one", async () => {
  const late = late401((p) => p === '/rest/api/3/myself'), h = start({ world: { fail: late.fail } });
  await settle();
  late.on = true; const asked = ask({ fresh: true }); await settle();
  assert.deepStrictEqual(await signedInMeanwhile(h, late), [true, null]);
  assert.strictEqual((await asked).state, 'connected');
});

// Confluence's own 401 is never a sign-in problem; a token file that can't be renewed is
/** A page tab that loads while its sign-in's token is being renewed, which fails at fails(). */
async function pageTabRenewing() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-pod-')), T0 = Date.UTC(2027, 0, 15, 12), HOUR = 3600000, renewing = gate(); let asked = 0;
  const file = path.join(home, 'old.json');
  fs.writeFileSync(file, JSON.stringify({ access_token: JWT({ exp: (T0 + HOUR) / 1000 }), cloud_id: 'cloud-1', jira_url: SITE, scope: 'read:jira-work read:page:confluence' }));
  const h = start({ confluence: true, t: T0, world: { ...WIKI_PAGE }, config: { 'jira.signIn.tokenFile': file, 'jira.signIn.refreshCommand': 'renew' },
    run: async () => { asked++; await renewing.p; return { code: 1, timedOut: false, stderr: '' }; } });
  await settle(80);
  h.clock.t = T0 + 2 * HOUR;
  assert.strictEqual(await ui.commands['jay.openPage'](PAGE_URL), true);
  const tab = ui.panels.at(-1).webview; tab._receive({ type: 'ready' }); await settle(80);
  assert.strictEqual(asked, 1, 'being renewed');
  return { h, tab, fails: async () => { renewing.release(); await settle(80); } };
}

test("a page tab whose token can't be renewed, found late for a sign-in that was replaced, loads by itself with the new one", async () => {
  const { h, tab, fails } = await pageTabRenewing();
  ui.setConfig('jira.signIn.tokenFile', ''); await settle(80);   // signs in with the API token
  await fails();
  assert.deepStrictEqual([lastState(h.view).signedIn, lastState(h.view).error], [true, null]);
  assert.deepStrictEqual(tab.posted.map((m) => m.type), ['render']);
});

test("a page tab whose token can't be renewed, found late when there is no sign-in, waits for one: the last had no Confluence", async () => {
  const { h, tab, fails } = await pageTabRenewing();
  h.world.wikiFail = () => new Response('{}', { status: 403 });
  ui.setConfig('jira.signIn.tokenFile', ''); await settle(80);   // signs in with the API token
  assert.deepStrictEqual([lastState(h.view).signedIn, lastState(h.view).conf.note], [true, "Confluence isn't available with this sign-in"]);
  h.world.reject = true; h.api.pollers[0].kick(); await settle();   // which is refused
  assert.strictEqual(lastState(h.view).signedIn, false);
  await fails();
  assert.deepStrictEqual(tab.posted, [{ type: 'waiting', message: 'Waiting for sign-in…' }]);
});

const thePage = (p) => p === '/api/v2/pages/1001';
test("a page tab still loading for an API token that was replaced loads by itself with the new one, and doesn't say there is no Confluence", async () => {
  const late = late401(thePage), h = start({ confluence: true, world: { ...WIKI_PAGE, wikiFail: late.fail } });
  await settle(80);
  late.on = true; assert.strictEqual(await ui.commands['jay.openPage'](PAGE_URL), true);
  const tab = ui.panels.at(-1).webview; tab._receive({ type: 'ready' }); await settle();
  assert.deepStrictEqual(await signedInMeanwhile(h, late), [true, null]);
  assert.deepStrictEqual(tab.posted.map((m) => m.type), ['render']);
});

const noNetwork = () => { throw new TypeError('fetch failed'); };
test("a ticket or page tab still loading for a sign-in that was replaced loads by itself with the new one, whatever the old one's load failed with", async () => {
  const openTicket = (h) => h.view.webview._receive({ type: 'open', key: 'DEMO-1' }), openPage = () => ui.commands['jay.openPage'](PAGE_URL);
  for (const ends of [noNetwork, () => new Response('{}', { status: 404 })]) for (const [is, open] of [[theTicket, openTicket], [thePage, openPage]]) {
    const late = late401(is, ends), h = start({ confluence: true, world: { ...WIKI_PAGE, fail: late.fail, wikiFail: late.fail } });
    await settle(80);
    late.on = true; await open(h);
    const tab = ui.panels.at(-1).webview; tab._receive({ type: 'ready' }); await settle();
    assert.deepStrictEqual(await signedInMeanwhile(h, late), [true, null]);
    assert.deepStrictEqual(tab.posted.map((m) => m.type), ['render']);
    ext.deactivate(); running.length = 0;
  }
});

test("the Connections page's check that finds no network for a sign-in that was replaced doesn't say so of the new one", async () => {
  const late = late401((p) => p === '/rest/api/3/myself', noNetwork), h = start({ world: { fail: late.fail } });
  await settle();
  late.on = true; const asked = ask({ fresh: true }); await settle();
  assert.deepStrictEqual(await signedInMeanwhile(h, late), [true, null]);
  assert.deepStrictEqual([(await asked).state, lastState(h.view).note], ['connected', null]);
});

test('a page tab still loading when he signs in again without Confluence says so, and loads by itself once a sign-in has it', async () => {
  const late = late401(thePage), h = start({ confluence: true, world: { ...WIKI_PAGE, wikiFail: late.fail } });
  await settle(80);
  late.on = true; assert.strictEqual(await ui.commands['jay.openPage'](PAGE_URL), true);
  const tab = ui.panels.at(-1).webview; tab._receive({ type: 'ready' }); await settle();
  ui.setConfig('jira.signIn.tokenFile', scopedTokenFile(h.home, null)); await settle(80);
  late.come(); await settle(80);
  assert.deepStrictEqual(tab.posted, [{ type: 'loadError', message: "This sign-in can't use Confluence yet" }]);
  ui.setConfig('jira.signIn.tokenFile', ''); await settle(80);
  assert.strictEqual(tab.posted.at(-1).type, 'render');
});

test('a page tab asked again while Confluence is switched off waits, and loads by itself once it is on', async () => {
  const h = start({ confluence: true, world: { ...WIKI_PAGE } });
  await settle(80);
  assert.strictEqual(await ui.commands['jay.openPage'](PAGE_URL), true);
  const tab = ui.panels.at(-1).webview; tab._receive({ type: 'ready' }); await settle();
  ui.setConfig('jira.confluence.enabled', false); await settle();
  tab._receive({ type: 'reload' }); await settle();
  assert.deepStrictEqual(tab.posted.map((m) => m.type), ['render', 'waiting']);
  ui.setConfig('jira.confluence.enabled', true); await settle(80);
  assert.strictEqual(tab.posted.at(-1).type, 'render');
});

test('a ticket or page tab he closed as it loaded, refused late for a sign-in that was replaced, asks for nothing more', async () => {
  const kinds = [
    [theTicket, 'fail', async (h) => h.view.webview._receive({ type: 'open', key: 'DEMO-1' })],
    [thePage, 'wikiFail', () => ui.commands['jay.openPage'](PAGE_URL)],
  ];
  for (const [is, fail, open] of kinds) {
    const late = late401(is), h = start({ confluence: true, world: { ...WIKI_PAGE, [fail]: late.fail } });
    await settle(80);
    late.on = true; await open(h);
    const panel = ui.panels.at(-1); panel.webview._receive({ type: 'ready' }); await settle();
    panel.dispose(); ui.setConfig('jira.site', SITE); await settle(80);
    const asked = h.fetch.calls.length; late.come(); await settle(80);
    assert.deepStrictEqual([late.on, h.fetch.calls.slice(asked).map((c) => c.url)], [false, []], fail);
    ext.deactivate(); running.length = 0;
  }
});

// ---- the pictures of a ticket's and a page's texts (notes 410 and 420, "Pictures")
const FILE_ID = '1b2d4f6a-0000-4000-8000-00000000000a', AT = `https://media.example.net/file/${FILE_ID}/binary?token=z`, PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
/** A ticket and a page with a picture each, whose bytes are at another host, as Atlassian's are. */
function picturesWorld() {
  const adf = { type: 'doc', version: 1, content: [{ type: 'mediaSingle', content: [{ type: 'media', attrs: { type: 'file', id: FILE_ID, collection: 'contentId-1001' } }] }] };
  const sentOn = (status) => new Response(null, { status, headers: { location: AT } }), ticket = raw('DEMO-1', { epic: true, description: adf });
  ticket.fields.attachment = [{ id: '71', filename: 'flow.png', mimeType: 'image/png', size: 9 }];
  return {
    epics: { DEMO: [ticket] }, fail: (p) => (p === '/rest/api/3/attachment/content/71' ? sentOn(303) : p === new URL(AT).pathname ? new Response(PNG) : null),
    wikiPages: { ...WIKI_PAGE.wikiPages, '/api/v2/pages/1001': { ...WIKI_PAGE.wikiPages['/api/v2/pages/1001'], body: { atlas_doc_format: { value: JSON.stringify(adf) } } },
      '/api/v2/pages/1001/attachments': { results: [{ id: 'att1', fileId: FILE_ID, title: 'flow.png', mediaType: 'image/png', fileSize: 9 }], _links: {} } },
    wikiFail: (p) => (p === '/rest/api/content/1001/child/attachment/att1/download' ? sentOn(302) : null),
  };
}
const PICTURE = { type: 'picture', key: 'k1', uri: `data:image/png;base64,${PNG.toString('base64')}`, name: 'flow.png' };
const askPicture = async (tab) => { tab._receive({ type: 'picture', key: 'k1', id: FILE_ID, collection: 'contentId-1001' }); await settle(80); return tab.posted.at(-1); };
/** The page's tab, loaded, and the ticket's. */
const pageTab = async () => { assert.strictEqual(await ui.commands['jay.openPage'](PAGE_URL), true); const tab = ui.panels.at(-1).webview; tab._receive({ type: 'ready' }); await settle(80); return tab; };
const ticketTab = async (h) => { h.view.webview._receive({ type: 'open', key: 'DEMO-1' }); const tab = ui.panels.at(-1).webview; tab._receive({ type: 'ready' }); await settle(80); return tab; };

test("a picture's bytes come from where Atlassian says they are, and the sign-in never goes there", async () => {
  const h = start({ confluence: true, world: picturesWorld() }); await settle(80);
  const ticket = await ticketTab(h);
  assert.deepStrictEqual(await askPicture(ticket), PICTURE);
  const page = await pageTab();
  assert.strictEqual(page.posted.find((m) => m.type === 'render').pictures, true, 'an API token reads what its user can');
  assert.deepStrictEqual(await askPicture(page), PICTURE);
  assert.deepStrictEqual(h.fetch.calls.filter((c) => c.url.startsWith('https://media.example.net/')).map((c) => [c.url, c.auth]), [[AT, undefined], [AT, undefined]]);
});
test("a sign-in without the permission for a page's files: none is asked for, and signing in again from the tab brings the pictures", async (tt) => {
  const scope = 'read:jira-work read:page:confluence', home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-pic-')), file = scopedTokenFile(home, scope);
  const signsIn = () => scopedTokenFile(home, `${scope} read:attachment:confluence`);
  for (const root of [true, false]) {
    scopedTokenFile(home, scope);
    if (root) withTool(tt, signsIn); else delete ui.commands[TOOL];
    const h = start({ confluence: true, world: picturesWorld(), config: { 'jira.signIn.tokenFile': file } }); await settle(80);
    const tab = await pageTab();
    assert.strictEqual(tab.posted.at(-1).pictures, false);
    assert.ok(!h.fetch.calls.some((c) => /attachment/.test(c.url)));
    if (!root) signsIn();   // elsewhere, as the part alone knows no tool for it: its own Sign In reads the file again
    tab._receive({ type: 'signIn' }); await settle(80);
    assert.deepStrictEqual([toolRuns(), ui.executed.filter((c) => c[0] === 'jay.signIn').length], root ? [[[TOOL, { force: true }]], 0] : [[], 1]);
    assert.deepStrictEqual(tab.posted.filter((m) => m.type === 'pictures'), [{ type: 'pictures', on: true }]);
    assert.deepStrictEqual(await askPicture(tab), PICTURE);
    ext.deactivate(); running.length = 0;
  }
});
test('signed in again from the tab, its pictures are spoken of once Confluence has answered the new sign-in, as they would be asked for in vain before', async () => {
  const scope = 'read:jira-work read:page:confluence', home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-pic-')), file = scopedTokenFile(home, scope), probe = gate(), hold = {};
  start({ confluence: true, world: { ...picturesWorld(), wikiHold: hold }, config: { 'jira.signIn.tokenFile': file } }); await settle(80);
  const tab = await pageTab(), n = tab.posted.length;
  hold['/api/v2/spaces'] = probe.p; scopedTokenFile(home, `${scope} read:attachment:confluence`);   // the part's own Sign In reads it again, and starts anew
  tab._receive({ type: 'signIn' }); await settle(80);
  assert.deepStrictEqual([ui.executed.filter((c) => c[0] === 'jay.signIn').length, tab.posted.slice(n)], [1, []]);
  probe.release(); await settle(80);
  assert.deepStrictEqual(tab.posted.slice(n), [{ type: 'pictures', on: true }]);
  assert.deepStrictEqual(await askPicture(tab), PICTURE);
});
test("a sign-in that is refused the bytes of a picture isn't asked for more of them, however often the tab loads anew, until he signs in again", async () => {
  const BYTES = /\/attachment\//, no = (p) => (BYTES.test(p) ? new Response('{}', { status: 401 }) : null), { fail, wikiFail, ...world } = picturesWorld();
  const h = start({ confluence: true, world: { ...world, fail: no, wikiFail: no } }); await settle(80);
  const asked = () => h.fetch.calls.filter((c) => BYTES.test(c.url)).length;
  for (const tab of [await ticketTab(h), await pageTab()]) {
    const n = asked(), again = async () => { const { uri, again: a } = await askPicture(tab); return [uri, a, asked() - n]; };
    assert.deepStrictEqual(await again(), [null, true, 1]);
    tab._receive({ type: 'reload' }); await settle(80);
    assert.deepStrictEqual(await again(), [null, true, 1]);
  }
  Object.assign(h.world, { fail, wikiFail });
  ui.setConfig('jira.site', SITE); await settle(80);   // signs in again
  for (const { webview } of ui.panels) assert.deepStrictEqual(await askPicture(webview), PICTURE);
});
test("signing in again with a tool that doesn't ask for the permission: the tab says that the pictures still can't be read", async (tt) => {
  const scope = 'read:jira-work read:page:confluence', home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-pic-')), file = scopedTokenFile(home, scope);
  withTool(tt, () => { scopedTokenFile(home, `${scope} offline_access`); });
  const h = start({ confluence: true, world: picturesWorld(), config: { 'jira.signIn.tokenFile': file } }); await settle(80);
  const tab = await pageTab(); tab._receive({ type: 'signIn' }); await settle(80);
  assert.deepStrictEqual([toolRuns().length, tab.posted.at(-1)], [1, { type: 'pictures', on: 'still not' }]);
  assert.ok(!h.fetch.calls.some((c) => /attachment/.test(c.url)));
});
test("a moment in which the sign-in's file can't be read doesn't take a page's pictures away", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-pic-')), file = scopedTokenFile(home, 'read:jira-work read:page:confluence read:attachment:confluence');
  const h = start({ confluence: true, world: picturesWorld(), config: { 'jira.signIn.tokenFile': file } }); await settle(80);
  const tab = await pageTab(), n = tab.posted.length;
  assert.strictEqual(tab.posted.at(-1).pictures, true);
  fs.writeFileSync(file, '{');   // as a tool writes it anew
  h.timers.fire(); await settle(80);
  assert.deepStrictEqual(tab.posted.slice(n).filter((m) => m.type === 'pictures'), []);
});
test('a sign-in that fails as he asks for it from the tab is logged, and the tab stays as it is', async (tt) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-pic-')), file = scopedTokenFile(home, 'read:jira-work read:page:confluence');
  withTool(tt, async () => { throw new Error('no terminal'); });
  const h = start({ confluence: true, world: picturesWorld(), config: { 'jira.signIn.tokenFile': file } }); await settle(80);
  const tab = await pageTab(), n = tab.posted.length;
  tab._receive({ type: 'signIn' }); await settle(80);
  assert.deepStrictEqual([tab.posted.length, lastState(h.view).signedIn], [n, true]);
  assert.ok(ui.out.some((l) => /no terminal/.test(l)), ui.out.join('\n'));
});

test("the people for a mention in a page's tab are Jira's, by what he has typed of the name", async () => {
  const PEOPLE = '/rest/api/3/user/search';
  const h = start({ confluence: true, world: { ...WIKI_PAGE, fail: (p) => (p === PEOPLE ? new Response(JSON.stringify([OTHER])) : null) } }); await settle(80);
  const tab = await pageTab();
  tab._receive({ type: 'searchUsers', query: 'bo', requestId: 4 }); await settle();
  assert.deepStrictEqual(tab.posted.at(-1), { type: 'users', requestId: 4, users: [OTHER] });
  assert.deepStrictEqual(h.fetch.calls.map((c) => new URL(c.url)).filter((u) => u.pathname === PEOPLE).map((u) => u.searchParams.get('query')), ['bo']);
});

test("the sprints asked for before another sign-in aren't taken for its own, and none are shown once jay is off", async () => {
  const held = gate(), h = start({ world: openWorld([cur(42)], { hold: { [FIELDS_PATH]: held.p } }) });
  await settle();
  h.world.hold = null;
  ui.setConfig('jira.site', SITE); await settle();   // signs in again, and has its own list
  h.world.inPeriod[OPEN] = ticketsIn(cur(43)); held.release(); await settle();   // what the last one asked for comes in now
  h.view.webview._receive({ type: 'setMode', mode: 'all' }); await settle();
  assert.deepStrictEqual(sprintsListed(lastState(h.view)).map((c) => c.id), ['42']);

  const late = gate(), off = start({ world: openWorld([cur(42)], { hold: { [FIELDS_PATH]: late.p } }) });
  await settle();
  ext.deactivate();   // the view goes with it, and a message to it would throw
  const n = off.view.webview.posted.length; late.release(); await settle();
  assert.strictEqual(off.view.webview.posted.length, n);
});

test('Mine with nothing of mine in a period that has tickets: the page is told others have some, once they are loaded', async () => {
  const world = openWorld([cur(42)]); world.inPeriod['sprint = 42'] = [raw('DEMO-8', { assignee: OTHER })];
  const h = start({ world, stored: { 'jay.quarter': { sprint: '42', board: 7 } } });
  await settle();
  const states = h.view.webview.posted.filter((m) => m.type === 'state');
  assert.ok(states.some((m) => m.treeLoading)); assert.ok(states.every((m) => !(m.treeLoading && m.others)));
  assert.deepStrictEqual([lastState(h.view).groups, lastState(h.view).others], [[], true]);
  h.view.webview._receive({ type: 'setMode', mode: 'all' }); await settle();
  assert.deepStrictEqual([keysOf(lastState(h.view)), lastState(h.view).others], [['DEMO-8'], false]);
  h.view.webview._receive({ type: 'setMode', mode: 'mine' }); h.view.webview._receive({ type: 'setPeriod', id: 'any' }); await settle();
  assert.deepStrictEqual([keysOf(lastState(h.view)), lastState(h.view).others], [['DEMO-1'], false]);
});

// ---- review fixes
test('versions: a 401 that survives the refresh is a sign-in problem, not "not available"', async () => {
  const h = start({ config: { 'jira.period': 'fixVersion' }, world: sprintWorld({ fail: (p) => (p.endsWith('/versions') ? new Response('{}', { status: 401 }) : null) }) });
  await settle();
  const st = lastState(h.view);
  assert.strictEqual(st.signedIn, false); assert.strictEqual(st.error, 'API token rejected: Jira: Sign In again');
  assert.strictEqual(h.timers.pending.size, 0);
});

test('a project picked while the sprint list is loading loads that project without waiting for the next poll', async () => {
  const world = sprintWorld(); world.inPeriod['OTH|sprint = 42'] = [raw('OTH-3')];
  let release; world.agileGate = new Promise((r) => { release = r; });
  const h = start({ config: { 'jira.period': 'sprint' }, world });
  await settle();
  h.view.webview._receive({ type: 'setProject', key: 'OTH' });
  h.world.agileGate = null; release();
  await settle(80);
  const st = lastState(h.view);
  assert.strictEqual(st.project, 'OTH');
  assert.deepStrictEqual(keysOf(st), ['OTH-3']);
  assert.ok(jqls(h).includes('project = "OTH" AND sprint = 42'));
});

test('a restart fetches the period lists again: a refusal from the last sign-in does not stick', async () => {
  const h = start({ config: { 'jira.period': 'sprint' }, world: sprintWorld({ fail: (p) => (p.startsWith('/rest/agile/') ? new Response('{}', { status: 403 }) : null) }) });
  await settle();
  assert.strictEqual(lastState(h.view).periodNote, 'Sprints not available with this sign-in');
  h.world.fail = null;
  ui.setConfig('jira.site', SITE); await settle();
  const st = lastState(h.view);
  assert.strictEqual(st.periodNote, null); assert.strictEqual(st.quarter, '42');
  assert.deepStrictEqual(keysOf(st), ['DEMO-1', 'DEMO-5']);
});

test('while the first sprint list loads the sidebar says it is loading', async () => {
  const world = sprintWorld();
  let release; world.agileGate = new Promise((r) => { release = r; });
  const h = start({ config: { 'jira.period': 'sprint' }, world });
  await settle();
  let st = lastState(h.view);
  assert.strictEqual(st.loading, true); assert.deepStrictEqual(st.groups, []);
  h.world.agileGate = null; release();
  await settle();
  st = lastState(h.view);
  assert.strictEqual(st.loading, false); assert.deepStrictEqual(keysOf(st), ['DEMO-1', 'DEMO-5']);
  ui.setConfig('jira.period', 'quarter'); await settle();
  assert.strictEqual(lastState(h.view).loading, false);
});

test('recentProjects: most recent first, deduped, max 5, posted; invalid ignored', async () => {
  const projects = ['A', 'B', 'C', 'D', 'E', 'F'].map((k) => ({ key: k, name: k }));
  const h = start({ world: { projects, epics: {} }, stored: { 'jay.project': 'A' } });
  await settle();
  assert.deepStrictEqual(lastState(h.view).recentProjects, []);
  for (const k of ['A', 'B', 'C', 'D', 'E', 'F', 'C']) h.view.webview._receive({ type: 'setProject', key: k });
  h.view.webview._receive({ type: 'setProject', key: 'NOPE' });
  await settle();
  assert.deepStrictEqual(h.gs.get('jay.recentProjects'), ['C', 'F', 'E', 'D', 'B']);
  assert.deepStrictEqual(lastState(h.view).recentProjects, ['C', 'F', 'E', 'D', 'B']);
});

// ---- startup without waiting (design 410, "Startup without waiting")
const FP = `token:${SITE}|ann@example.com`;
const remembered = (o = {}) => ({
  'jay.lastSession': { fingerprint: FP, accountId: ME.accountId, displayName: ME.displayName, emailAddress: 'ann@example.com',
    projects: [{ key: 'DEMO', name: 'Demo' }, { key: 'OTH', name: 'Other' }], ...o },
});
function gate() { let release; const p = new Promise((r) => { release = r; }); return { p, release }; }
const statesOf = (view) => view.webview.posted.filter((m) => m.type === 'state');
/** A first window that loads DEMO|any into copies/jira/cache, then closes: its home is the next window's. */
async function cachedHome(o) { const first = start(o); await settle(); ext.deactivate(); running.splice(running.indexOf(first), 1); return first.home; }
const OLD = { accountId: 'acc-old', displayName: 'Old Name', emailAddress: 'old@example.com' };

test('startup: a remembered sign-in shows the account line, projects and cached tree before myself and projects answer', async () => {
  const home = await cachedHome();
  const who = gate(), projects = gate();
  const h = start({ home, stored: remembered(), world: { hold: { '/rest/api/3/myself': who.p, '/rest/api/3/project/search': projects.p } } });
  await settle();
  const states = statesOf(h.view);
  const shown = states.find((m) => /^Signed in as /.test(m.accountTip || ''));
  assert.ok(shown, 'the account line shows while myself is pending');
  assert.deepStrictEqual([shown.account, shown.accountTip], ['ann@example.com', 'Signed in as ann@example.com (API token)']);
  assert.deepStrictEqual(shown.projects.map((p) => p.key), ['DEMO', 'OTH']);
  assert.deepStrictEqual(keysOf(shown), ['DEMO-1'], 'the cached tree, at once');
  for (const m of states) if (m.signedIn && m.project && !(m.groups || []).length) assert.strictEqual(m.treeLoading, true, 'never "Nothing here" before a load');
  assert.ok(!h.fetch.calls.some((c) => c.jql), 'nothing loaded yet: myself has not answered');
  who.release(); projects.release(); await settle();
  assert.deepStrictEqual(keysOf(lastState(h.view)), ['DEMO-1']);
  assert.strictEqual(lastState(h.view).treeLoading, false);
});

test('startup: a different fingerprint shows nothing from the last sign-in, before or after myself', async () => {
  // the last window was acc-old and cached DEMO; this one is another sign-in, and myself says ME
  const home = await cachedHome({ world: { me: OLD } });
  const who = gate(), search = gate();
  const h = start({ home, stored: { ...remembered({ ...OLD, fingerprint: 'token:https://other.atlassian.net|old@example.com' }), 'jay.mode': 'all' },
    world: { hold: { '/rest/api/3/myself': who.p, '/rest/api/3/search/jql': search.p } } });
  await settle();
  assert.ok(!statesOf(h.view).some((m) => /^Signed in as /.test(m.accountTip || '')), 'no account line');
  assert.strictEqual(lastState(h.view).treeLoading, true, '"Loading tickets…"');
  assert.ok(!statesOf(h.view).some((m) => (m.projects || []).length), 'no remembered projects');
  who.release(); await settle();
  assert.strictEqual(lastState(h.view).accountTip, 'Signed in as ann@example.com (API token)');
  const before = statesOf(h.view);
  assert.ok(!before.some((m) => (m.groups || []).length), 'acc-old\'s cache never shows');
  assert.strictEqual(lastState(h.view).treeLoading, true);
  search.release(); await settle();
  assert.deepStrictEqual(keysOf(lastState(h.view)), ['DEMO-1'], 'the tree comes from ME\'s own load');
  assert.strictEqual(lastState(h.view).treeLoading, false);
});

test('an account change leaves the old account\'s other cache files unshown at the next startup', async () => {
  const world = { epics: { DEMO: [raw('DEMO-1', { epic: true })], OTH: [raw('OTH-1', { epic: true })] } };
  // window 1: acc-old (A) caches DEMO and OTH
  const first = start({ world: { ...world, me: OLD }, stored: { 'jay.mode': 'all' } });
  await settle();
  first.view.webview._receive({ type: 'setProject', key: 'OTH' }); await settle();
  first.view.webview._receive({ type: 'setProject', key: 'DEMO' }); await settle();
  const stored = { 'jay.mode': 'all', 'jay.lastSession': first.gs.get('jay.lastSession') };
  assert.strictEqual(stored['jay.lastSession'].accountId, OLD.accountId);
  ext.deactivate(); running.splice(running.indexOf(first), 1);
  // window 2: the same fingerprint now confirms ME (B), who loads DEMO
  const h = start({ home: first.home, world, stored });
  await settle();
  assert.strictEqual(h.gs.get('jay.lastSession').accountId, ME.accountId);
  assert.deepStrictEqual(keysOf(lastState(h.view)), ['DEMO-1']);
  // restart, then pick OTH while its load is held: A's OTH cache must not show
  const search = gate(); h.world.hold = { '/rest/api/3/search/jql': search.p };
  ui.setConfig('jira.site', SITE); await settle();
  assert.deepStrictEqual(keysOf(lastState(h.view)), ['DEMO-1'], 'B\'s own DEMO cache shows normally after the change');
  const n = statesOf(h.view).length;
  h.view.webview._receive({ type: 'setProject', key: 'OTH' }); await settle();
  const after = statesOf(h.view).slice(n);
  assert.ok(after.some((m) => m.project === 'OTH'));
  for (const m of after.filter((x) => x.project === 'OTH')) { assert.deepStrictEqual(m.groups, [], 'A\'s OTH cache is not shown'); assert.strictEqual(m.treeLoading, true); }
  search.release(); await settle();
  assert.deepStrictEqual(keysOf(lastState(h.view)), ['OTH-1']);
});

test('a restart to another sign-in shows no projects from before; remembered projects count only for the same fingerprint', async () => {
  const h = start({ stored: remembered({ fingerprint: 'token:https://other.atlassian.net|ann@example.com' }) });
  await settle();
  assert.deepStrictEqual(lastState(h.view).projects.map((p) => p.key), ['DEMO', 'OTH']);
  const projects = gate(); h.world.hold = { '/rest/api/3/project/search': projects.p };
  h.gs.update('jay.lastSession', { ...h.gs.get('jay.lastSession'), projects: [{ key: 'DEMO', name: 'Demo' }, { key: 'ZED', name: 'Zed' }] });
  tokenFile(h.home);
  ui.setConfig('jira.signIn.tokenFile', '~/creds.json'); await settle();
  assert.deepStrictEqual(lastState(h.view).projects, [], 'the last sign-in\'s projects are gone');
  h.view.webview._receive({ type: 'setProject', key: 'ZED' });
  assert.strictEqual(h.gs.get('jay.project'), 'DEMO', 'the remembered list is another sign-in\'s: not accepted');
  projects.release(); await settle();
});

test('the tab poll and the mine poll wait only for myself, not the project list', async () => {
  const projects = gate();
  const h = start({ world: { hold: { '/rest/api/3/project/search': projects.p } } });
  await settle();
  assert.ok(h.fetch.calls.some((c) => c.jql && c.jql.startsWith('assignee = currentUser()')), 'the mine poll ran');
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  ui.panels.at(-1).webview._receive({ type: 'ready' });
  await settle();
  const gets = () => h.fetch.calls.filter((c) => c.method === 'GET' && c.url.includes('/issue/DEMO-1') && !c.url.includes('/comment')).length;
  const n = gets();
  h.api.pollers[1].kick(); await settle();
  assert.ok(gets() > n, 'the tab poll refreshed the open ticket');
  assert.deepStrictEqual(h.gs.get('jay.lastSession').projects, [], 'the project list is still pending');
  projects.release(); await settle();
});

test('startup: myself returning another account clears the remembered tree', async () => {
  const home = await cachedHome({ world: { me: OLD } });
  const who = gate(), search = gate();
  const h = start({ home, stored: { ...remembered({ accountId: 'acc-old', displayName: 'Old Name', emailAddress: 'old@example.com' }), 'jay.mode': 'all' },
    world: { hold: { '/rest/api/3/myself': who.p, '/rest/api/3/search/jql': search.p } } });
  await settle();
  assert.deepStrictEqual(keysOf(lastState(h.view)), ['DEMO-1'], 'the remembered tree first');
  const events = h.api.state.events;
  who.release(); await settle();
  const st = lastState(h.view);
  assert.strictEqual(st.accountTip, 'Signed in as ann@example.com (API token)');
  assert.deepStrictEqual(st.groups, [], 'cleared: it was the other account\'s');
  assert.strictEqual(st.treeLoading, true);
  assert.notStrictEqual(h.api.state.events, events, 'new events');
  assert.strictEqual(h.gs.get('jay.lastSession').accountId, ME.accountId);
  search.release(); await settle();
  assert.deepStrictEqual(keysOf(lastState(h.view)), ['DEMO-1']);
});

test('the tree poll proceeds while the project list is still loading; setProject accepts a remembered key meanwhile', async () => {
  const projects = gate();
  const h = start({ world: { hold: { '/rest/api/3/project/search': projects.p }, epics: { DEMO: [raw('DEMO-1', { epic: true })], OTH: [raw('OTH-1', { epic: true })] } } });
  await settle();
  let st = lastState(h.view);
  assert.strictEqual(st.accountTip, 'Signed in as ann@example.com (API token)');
  assert.deepStrictEqual(keysOf(st), ['DEMO-1'], 'the tree loaded without the project list');
  assert.deepStrictEqual(st.projects, []);
  assert.deepStrictEqual(h.gs.get('jay.lastSession'), { fingerprint: FP, accountId: ME.accountId, displayName: ME.displayName, emailAddress: null, projects: [] });
  h.view.webview._receive({ type: 'setProject', key: 'OTH' });
  assert.strictEqual(h.gs.get('jay.project'), 'DEMO', 'not known yet: not in jay.lastProjects');
  h.view.webview._receive({ type: 'setProject', key: 'DEMO' });
  assert.deepStrictEqual(h.gs.get('jay.recentProjects'), ['DEMO'], 'the current project is accepted');
  projects.release(); await settle();
  st = lastState(h.view);
  assert.deepStrictEqual(st.projects.map((p) => p.key), ['DEMO', 'OTH']);
  assert.deepStrictEqual(h.gs.get('jay.lastSession').projects, [{ key: 'DEMO', name: 'Demo' }, { key: 'OTH', name: 'Other' }], 'kept with the session it belongs to');
  assert.strictEqual(h.gs.get('jay.lastProjects'), undefined, 'no separate key');
});

test('setProject accepts a remembered project before the live list arrives', async () => {
  const projects = gate();
  const h = start({ stored: remembered(), world: { hold: { '/rest/api/3/project/search': projects.p }, projects: [{ key: 'DEMO', name: 'Demo' }] } });
  await settle();
  h.view.webview._receive({ type: 'setProject', key: 'OTH' });
  assert.strictEqual(h.gs.get('jay.project'), 'OTH');
  projects.release(); await settle();
  h.view.webview._receive({ type: 'setProject', key: 'OTH2' });
  assert.strictEqual(h.gs.get('jay.project'), 'OTH');
});

test('Sign Out forgets the remembered sign-in and project list, and the older separate key', async () => {
  const h = start({ stored: { 'jay.lastProjects': [{ key: 'DEMO', name: 'Demo' }] } });
  await settle();
  assert.strictEqual(h.gs.get('jay.lastSession').projects.length, 2);
  await ui.commands['jay.signOut']();
  assert.strictEqual(h.gs.get('jay.lastSession'), undefined);
  assert.strictEqual(h.gs.get('jay.lastProjects'), undefined);
});

test('an older separate jay.lastProjects key is ignored', async () => {
  const projects = gate();
  const { projects: _, ...session } = remembered()['jay.lastSession'];
  const h = start({ stored: { 'jay.lastSession': session, 'jay.lastProjects': [{ key: 'DEMO', name: 'Demo' }, { key: 'ZED', name: 'Zed' }] },
    world: { hold: { '/rest/api/3/project/search': projects.p } } });
  await settle();
  assert.ok(!statesOf(h.view).some((m) => (m.projects || []).length), 'not shown');
  h.view.webview._receive({ type: 'setProject', key: 'ZED' });
  assert.strictEqual(h.gs.get('jay.project'), 'DEMO', 'not accepted');
  projects.release(); await settle();
});

test('myself returning another account drops the remembered projects at once', async () => {
  const projects = gate(), who = gate();
  const h = start({ stored: remembered({ ...OLD, projects: [{ key: 'DEMO', name: 'Demo' }, { key: 'ZED', name: 'Zed' }] }),
    world: { hold: { '/rest/api/3/myself': who.p, '/rest/api/3/project/search': projects.p } } });
  await settle();
  assert.deepStrictEqual(lastState(h.view).projects.map((p) => p.key), ['DEMO', 'ZED'], 'the remembered list first');
  who.release(); await settle();
  assert.deepStrictEqual(lastState(h.view).projects, [], "acc-old's list is gone once myself says ME");
  assert.strictEqual(h.api.state.remembered, false);
  h.view.webview._receive({ type: 'setProject', key: 'ZED' });
  assert.strictEqual(h.gs.get('jay.project'), 'DEMO', 'not accepted');
  assert.deepStrictEqual(h.gs.get('jay.lastSession'), { fingerprint: FP, accountId: ME.accountId, displayName: ME.displayName, emailAddress: null, projects: [] });
  projects.release(); await settle();
  assert.deepStrictEqual(h.gs.get('jay.lastSession').projects, [{ key: 'DEMO', name: 'Demo' }, { key: 'OTH', name: 'Other' }]);
});

test('the remembered sign-in never holds a token (API token and token file)', async () => {
  let h = start();
  await settle();
  const dump = (g) => JSON.stringify(g.keys().map((k) => [k, g.get(k)]));
  assert.strictEqual(h.gs.get('jay.lastSession').fingerprint, FP);
  assert.ok(!dump(h.gs).includes('tok-api'), 'no API token in globalState');
  ext.deactivate();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-host-'));
  const token = JWT({ sub: 'secret-sub' });
  tokenFile(home, token);
  h = start({ home, config: { 'jira.signIn.tokenFile': '~/creds.json' } });
  await settle();
  assert.strictEqual(h.gs.get('jay.lastSession').fingerprint, 'file:~/creds.json', 'the path as written');
  assert.ok(!dump(h.gs).includes(token) && !dump(h.gs).includes('secret-sub'), 'no token in globalState');
});

test('deactivate leaves the ticket tabs and their files for the editor to restore', async () => {
  const h = start();
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  const panel = ui.panels.at(-1);
  panel.webview._receive({ type: 'ready' }); await settle();
  ext.deactivate(); running.length = 0;
  assert.strictEqual(panel.disposed, false, 'VS Code disposes the panels itself and the serializer restores them');
  assert.ok(fs.existsSync(path.join(h.copiesDir, 'issues', 'DEMO-1.jira')));
});

// Agentic Works switches jay off (confirmStop, then deactivate) and on again (activate) in the same window
const openTabs = () => ui.panels.filter((p) => !p.disposed).map((p) => [p.viewType, p.viewType === 'jay.ticket' ? keyOf(p) : 'page']);

test('tabs come back after off/on', async () => {
  const ws = memento();
  const h = start({ confluence: true, ws, restoreGraceMs: 20 }); await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  assert.strictEqual(await ui.commands['jay.openPage'](PAGE_URL), true);
  assert.deepStrictEqual(openTabs(), [['jay.ticket', 'DEMO-1'], ['jay.page', 'page']]);
  assert.strictEqual(await ext.confirmStop(), true, 'jay never says no');
  ext.deactivate(); running.length = 0;
  assert.ok(ui.panels.every((p) => p.disposed), 'its tabs close with it');

  const h2 = start({ confluence: true, ws, restoreGraceMs: 20, home: h.home });
  assert.deepStrictEqual(openTabs(), [['jay.ticket', 'DEMO-1'], ['jay.page', 'page']], 'the same two, at once');
  await settle(80);
  assert.deepStrictEqual(openTabs(), [['jay.ticket', 'DEMO-1'], ['jay.page', 'page']], 'and once');
  const page = ui.panels.find((p) => p.viewType === 'jay.page');
  page.webview._receive({ type: 'ready' }); await settle();
  assert.ok(h2.fetch.calls.some((c) => c.url.includes('/wiki/api/v2/pages/1001')), 'the page tab loads its page');
});

const WIKI_PAGE = { wikiPages: {
  '/api/v2/pages/1001': { id: '1001', spaceId: '2001', title: 'Demo Home', status: 'current', authorId: 'acc-ann', createdAt: '2026-11-01T10:00:00.000Z',
    version: { number: 3, authorId: 'acc-ann', createdAt: '2026-11-01T10:00:00.000Z' }, body: { atlas_doc_format: { value: JSON.stringify({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello' }] }] }) } },
    _links: { webui: '/spaces/DEMO/pages/1001/Demo+Home' } },
  '/api/v2/pages/1001/ancestors': { results: [] }, '/api/v2/pages/1001/properties': { results: [] },
  '/api/v2/pages/1001/footer-comments': { results: [], _links: {} }, '/api/v2/pages/1001/inline-comments': { results: [], _links: {} },
  '/api/v2/spaces/2001': DEMO_SPACE } };

test('switched off, current.jira and current.confluence go and stay gone; a window closing keeps them', async () => {
  const ws = memento();
  const h = start({ confluence: true, ws, restoreGraceMs: 20, world: WIKI_PAGE }); await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  h.view.webview._receive({ type: 'open', key: 'DEMO-2' });
  assert.strictEqual(await ui.commands['jay.openPage'](PAGE_URL), true);
  for (const p of ui.panels) p.webview._receive({ type: 'ready' });
  await settle(150);
  const jira = path.join(h.cacheDir, 'current.jira'), conf = path.join(h.cacheDir, 'current.confluence');
  assert.deepStrictEqual([fs.existsSync(jira), fs.existsSync(conf)], [true, true], 'both copies exist before switching off');
  assert.match(fs.readFileSync(jira, 'utf8'), /^# Brought to the front: \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/m);
  assert.match(fs.readFileSync(conf, 'utf8'), /^# Brought to the front: \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/m);
  assert.strictEqual(await ext.confirmStop(), true);
  ext.deactivate(); running.length = 0;
  await settle(80);
  assert.ok(ui.panels.every((p) => p.disposed));
  assert.strictEqual(fs.existsSync(jira), false, 'no tab brought another ticket to the front afterwards');
  assert.strictEqual(fs.existsSync(conf), false, 'no tab brought another page to the front afterwards');

  const h2 = start({ confluence: true, restoreGraceMs: 20, world: WIKI_PAGE }); await settle();
  h2.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  assert.strictEqual(await ui.commands['jay.openPage'](PAGE_URL), true);
  for (const p of ui.panels.filter((x) => !x.disposed)) p.webview._receive({ type: 'ready' });
  await settle();
  ext.deactivate(); running.length = 0;                       // the window closing
  for (const p of ui.panels) p.dispose();
  await settle(80);
  assert.ok(fs.existsSync(path.join(h2.cacheDir, 'current.jira')), 'a window closing keeps current.jira');
  assert.ok(fs.existsSync(path.join(h2.cacheDir, 'current.confluence')), 'and current.confluence');
});

// Sean, 2026-12-01: "let's fix the icon for jira editor tab. show the 2 arrow icon that we built, leave confluence
// page's icon as it is"
test("a ticket tab shows the Activity Bar's two chevrons, made or restored; a Confluence page tab keeps VS Code's", async () => {
  const ws = memento();
  const h = start({ confluence: true, ws, restoreGraceMs: 20 }); await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  assert.strictEqual(await ui.commands['jay.openPage'](PAGE_URL), true);
  const pair = (p) => !!(p && p.light && p.dark && /media[\\/]ticket-tab-light\.svg$/.test(p.light.fsPath) && /media[\\/]ticket-tab-dark\.svg$/.test(p.dark.fsPath));
  const ticket = () => ui.panels.find((p) => !p.disposed && p.viewType === 'jay.ticket');
  const page = () => ui.panels.find((p) => !p.disposed && p.viewType === 'jay.page');
  assert.ok(pair(ticket().iconPath), 'a ticket tab');
  assert.ok(fs.existsSync(ticket().iconPath.light.fsPath) && fs.existsSync(ticket().iconPath.dark.fsPath), 'the images exist');
  assert.strictEqual(page().iconPath, undefined, 'a page tab: as it was');
  assert.strictEqual(await ext.confirmStop(), true);
  ext.deactivate(); running.length = 0;
  start({ confluence: true, ws, restoreGraceMs: 20, home: h.home });
  assert.ok(pair(ticket().iconPath), 'a ticket tab brought back');
  assert.strictEqual(page().iconPath, undefined, 'a page tab brought back: as it was');
});

test('off at startup: a tab Agentic Works closed comes back when jay starts; one the user closed does not', async () => {
  const ws = memento();
  const h = start({ ws, restoreGraceMs: 20 }); await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  ui.panels.find((p) => keyOf(p) === 'DEMO-1').webview._receive({ type: 'editing', on: true }); // kept: one tab per kind sweeps only clean tabs
  h.view.webview._receive({ type: 'open', key: 'DEMO-2' });
  ui.panels.find((p) => keyOf(p) === 'DEMO-2').dispose();      // closed by the user
  ext.deactivate(); running.length = 0;                       // the window closes, and its tabs with it
  for (const p of ui.panels) p.dispose();
  // the next window: jay is off, and Agentic Works' serializer closes the tab VS Code restores
  start({ ws, restoreGraceMs: 20, home: h.home });
  assert.deepStrictEqual(openTabs(), [], 'not at once: VS Code may still bring it back');
  await settle(80);
  assert.deepStrictEqual(openTabs(), [['jay.ticket', 'DEMO-1']], 'opened after the wait');
});

test('a tab VS Code restores in the wait is not opened twice', async () => {
  const ws = memento();
  const h = start({ ws, restoreGraceMs: 20 }); await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  ext.deactivate(); running.length = 0;
  for (const p of ui.panels) p.dispose();
  start({ ws, restoreGraceMs: 20, home: h.home });
  const back = vscode.window.createWebviewPanel('jay.ticket', 'DEMO-1', 1, {});
  await ui.serializers['jay.ticket'].deserializeWebviewPanel(back, { key: 'DEMO-1' });
  await settle(80);
  assert.deepStrictEqual(openTabs(), [['jay.ticket', 'DEMO-1']]);
  assert.strictEqual(back.disposed, false);
});

// After a reload VS Code brings a tab back only as it is shown: one behind another sits in the tab groups with no page
test('a reload with a tab not yet shown: no second tab; closed unshown, it is gone for good', async () => {
  const ws = memento();
  const h = start({ ws, restoreGraceMs: 20 }); await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  ext.deactivate(); running.length = 0;
  for (const p of ui.panels) p.dispose();              // the window closes

  start({ ws, restoreGraceMs: 20, home: h.home });     // (start clears the tab groups)
  const waiting = ui.openTab({ label: TICKET, viewType: 'mainThreadWebview-jay.ticket' });   // kept with its label
  await settle(80);
  assert.deepStrictEqual(openTabs(), [], 'its tab is there, waiting to be shown');

  ui.closeTab(waiting);                                // the user closes it without ever showing it
  ext.deactivate(); running.length = 0;
  start({ ws, restoreGraceMs: 20, home: h.home });
  await settle(80);
  assert.deepStrictEqual(openTabs(), [], 'not opened again');
});

// Sean, 2026-12-17: "why do we have 2 teams tabs in the main window? didn't we say we want only one per kind?" The same
// for a ticket and a page tab (as Email's, note 320): opening one closes the tab of its kind VS Code brought back after a
// reload but hasn't shown, and forgets it; not while one may have an editor open
test('after a reload, opening a ticket or a page closes the tab of its kind VS Code brought back but has not shown', async () => {
  const ws = memento();
  const h = start({ confluence: true, ws, restoreGraceMs: 20 }); await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  assert.strictEqual(await ui.commands['jay.openPage'](PAGE_URL), true);
  ext.deactivate(); running.length = 0;
  for (const p of ui.panels) p.dispose();              // the window closes, its two tabs kept

  const h2 = start({ confluence: true, ws, restoreGraceMs: 20, home: h.home });   // (start clears the tab groups)
  const jira = ui.openTab({ label: TICKET, viewType: 'mainThreadWebview-jay.ticket' });
  const page = ui.openTab({ label: PAGE, viewType: 'mainThreadWebview-jay.page' });
  const other = ui.openTab({ label: 'Settings', viewType: 'another.view' });
  await settle();
  assert.deepStrictEqual(openTabs(), [], 'both waiting to be shown');
  /** VS Code's tab for the panel made last, in front, and its page loads. */
  const loads = () => {
    const panel = ui.panels.at(-1), tab = ui.openTab({ label: panel.title, viewType: 'mainThreadWebview-' + panel.viewType });
    return { tab, loaded: async () => { panel.webview._receive({ type: 'ready' }); await settle(); } };
  };
  const tabs = () => vscode.window.tabGroups.all[0].tabs;
  h2.view.webview._receive({ type: 'open', key: 'DEMO-2' });
  const ticket = loads();
  assert.deepStrictEqual(tabs(), [jira, page, other, ticket.tab], 'which of them have unsent text only a page can say: none is closed yet');
  await ticket.loaded();
  assert.deepStrictEqual(tabs(), [page, other, ticket.tab],
    "the waiting Jira tab is closed; the page tab, of the other kind, is not, nor the new ticket's own");
  assert.strictEqual(await ui.commands['jay.openPage'](SITE + '/wiki/spaces/DEMO/pages/1002'), true);
  const its = loads(); await its.loaded();
  assert.deepStrictEqual(tabs(), [other, ticket.tab, its.tab], "and a page opening closes the waiting page tab, not its own");
  assert.deepStrictEqual(ws.get('jay.openTickets.v1').map((e) => e.id), ['DEMO-2'], 'the waiting ticket is forgotten');
  assert.deepStrictEqual(ws.get('jay.openPages.v1').map((e) => e.id), ['1002'], 'and the waiting page');
  await settle(80);
  assert.deepStrictEqual(openTabs(), [['jay.ticket', 'DEMO-2'], ['jay.page', 'page']], 'nothing reopens them after the wait');
});

test("a ticket opened within the restore's wait: a saved one VS Code didn't bring back isn't opened again beside it", async () => {
  const ws = memento();
  const h = start({ ws, restoreGraceMs: 200 }); await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  ext.deactivate(); running.length = 0;
  for (const p of ui.panels) p.dispose();              // the window closes, its tab kept

  const h2 = start({ ws, restoreGraceMs: 200, home: h.home }); await settle();   // and VS Code brings no tab back for it
  h2.view.webview._receive({ type: 'open', key: 'DEMO-2' });
  await settle(300);
  assert.deepStrictEqual(openTabs(), [['jay.ticket', 'DEMO-2']], 'one ticket tab after the wait: the saved one is forgotten');
});

// The two kinds of tab: what their pages call their item, a click on one, and what a page keeps of each kind of unsent work.
const words = (text) => docOf([{ type: 'text', text }]), adf = words('half');
const KINDS = [
  { what: 'ticket', label: 'Jira', viewType: 'jay.ticket', list: 'jay.openTickets.v1', named: 'key', told: 'data-key', item: (n) => `DEMO-${n}`,
    open: (h, key) => h.view.webview._receive({ type: 'open', key }),
    unsent: [{ title: { text: 'New title', base: 'Title' } }, { desc: { adf, base: null } }, { edits: { 10: { adf, base: words('whole') } } }, { comment: { adf } }] },
  { what: 'page', label: 'Confluence', viewType: 'jay.page', list: 'jay.openPages.v1', named: 'pageId', told: 'data-page', item: (n) => `100${n}`,
    open: (h, id) => ui.commands['jay.openPage'](`${SITE}/wiki/spaces/DEMO/pages/${id}`),
    unsent: [{ page: { title: 'New title', adf, base: 3 } }, { edits: { 77: { adf, base: 1, loaded: words('whole'), kind: 'footer' } } }, { replies: { 77: { adf, kind: 'footer' } } }, { comment: { adf } }] },
];

for (const k of KINDS) {
  const TITLE = k.label + OWN, webviewTab = (label) => ui.openTab({ label, viewType: 'mainThreadWebview-' + k.viewType });
  const live = () => ui.panels.filter((p) => p.viewType === k.viewType && !p.disposed);
  const inEditor = () => vscode.window.tabGroups.all[0].tabs;
  /** A click on item n: its tab, whose page loads. */
  const opens = async (h, n) => {
    await k.open(h, k.item(n));
    const panel = live().at(-1);
    panel.webview._receive({ type: 'ready' }); await settle();
    return panel;
  };

  test(`a ${k.what} tab's page is told its ${k.what} from the start, and so keeps it before that has been read`, async () => {
    const h = start({ confluence: true }); await settle();
    await k.open(h, k.item(1));
    assert.ok(live()[0].webview.html.includes(` ${k.told}="${k.item(1)}"`));
  });

  test(`a ${k.what} tab tells by its label, which VS Code keeps over a reload, of what he typed in it; of an editor only open it doesn't`, async () => {
    const h = start({ confluence: true }); await settle();
    const panel = await opens(h, 1), after = (type, on) => { panel.webview._receive({ type, on }); return panel.title; };
    assert.deepStrictEqual([panel.title, after('editing', true), after('unsent', true), after('unsent', false), after('editing', false)],
      [TITLE, TITLE, TITLE + DRAFT, TITLE, TITLE]);
  });

  // An editor he only opened has nothing of his in it
  test(`a ${k.what} tab with an editor only open stays as he opens another, and gives way to one of its ${k.what} that comes back with what he typed`, async () => {
    const h = start({ confluence: true }); await settle();
    const comesBack = async (held) => {
      const panel = vscode.window.createWebviewPanel(k.viewType, TITLE, 1, {});
      await ui.serializers[k.viewType].deserializeWebviewPanel(panel, { [k.named]: k.item(1), ...held });
      return panel;
    };
    const open = await opens(h, 1);
    open.webview._receive({ type: 'editing', on: true });
    const other = await opens(h, 2);
    assert.deepStrictEqual(live(), [open, other]);
    await comesBack({});
    assert.deepStrictEqual(live(), [open, other], 'one with nothing typed in it goes');
    const his = await comesBack(k.unsent[0]);
    assert.deepStrictEqual(live(), [other, his]);
    await opens(h, 3);
    assert.deepStrictEqual(live().slice(0, -1), [his], 'and stays, before its page has said a word');
  });

  // Such a version labelled its tabs alike, kept whether one had an editor open in the saved list alone, and its page wrote
  // nothing down. The rest that can come of its tabs is in Email's tests of the same savedTabs.js.
  test(`a ${k.what} tab a version before that left with an editor open is kept as others open, waiting after a reload or with its page still there`, async () => {
    for (const itsPageThere of [false, true]) {
      const ws = memento();
      ws.update(k.list, [{ id: k.item(1), data: k.item(1), title: k.label, paneled: true, dirty: true }]);
      const h = start({ confluence: true, ws, restoreGraceMs: 20, handOverMs: 20 });   // (start clears the tab groups)
      const old = webviewTab(k.label), inFront = itsPageThere ? [] : [ui.openTab({ label: 'Settings', viewType: 'another.view' })];
      await settle(60);
      assert.strictEqual(ui.panels.length, itsPageThere ? 1 : 0, 'left in front with no page of this version, a new one is tried in its place');
      if (itsPageThere) ui.panels[0].webview._receive({ type: 'was', state: null });
      const b = await opens(h, 2);
      assert.deepStrictEqual(ui.panels.filter((p) => !p.disposed), [b]);
      assert.deepStrictEqual(inEditor(), [old, ...inFront], 'it may hold an edit');
      ext.deactivate(); running.length = 0;
    }
  });

  test(`a ${k.what} tab back after a reload has unsent work in it, as its label tells at once, when its page kept any`, async () => {
    start({ confluence: true }); await settle();
    for (const held of [{}, ...k.unsent]) {
      const panel = vscode.window.createWebviewPanel(k.viewType, TITLE, 1, {});
      await ui.serializers[k.viewType].deserializeWebviewPanel(panel, { [k.named]: k.item(1), ...held });
      assert.deepStrictEqual([panel.title, panel.disposed], [TITLE + (Object.keys(held).length ? DRAFT : ''), false], JSON.stringify(held));
      panel.dispose();
    }
  });

  test(`a ${k.what} tab back after a reload with what he typed closes, and is forgotten, when he signed out meanwhile in another window; with the sign-in lost it stays`, async () => {
    for (const [what, o, closes] of [['signed in', {}, false], ['the sign-in lost', { signedOut: true }, false], ['signed out', { signedOut: true, stored: { 'jay.signedOut': true } }, true]]) {
      const ws = memento();
      ws.update(k.list, [{ id: k.item(1), data: k.item(1), title: TITLE, paneled: true }]);
      start({ confluence: true, ws, ...o }); await settle();
      const panel = vscode.window.createWebviewPanel(k.viewType, TITLE + DRAFT, 1, {});
      await ui.serializers[k.viewType].deserializeWebviewPanel(panel, { [k.named]: k.item(1), ...k.unsent[0] });
      assert.deepStrictEqual([panel.disposed, (ws.get(k.list) || []).map((e) => e.id)], closes ? [true, []] : [false, [k.item(1)]], what);
      ext.deactivate(); running.length = 0; panel.dispose();
    }
  });

  test(`a ${k.what} tab left as the extensions restarted is left as it is when he turns to it with the sign-in lost since`, async () => {
    const ws = memento();
    ws.update(k.list, [{ id: k.item(1), data: k.item(1), title: TITLE, paneled: true }]);
    const h = start({ confluence: true, ws, restoreGraceMs: 20, handOverMs: 20 });
    const left = webviewTab(TITLE); ui.openTab({ label: 'Settings', viewType: 'another.view' });
    await settle();
    h.world.fail = () => new Response('{}', { status: 401 });   // Jira's word alone: Confluence's is still that it is there
    await ui.commands['jay.refresh'](); await settle();
    assert.strictEqual(lastState(h.view).signedIn, false);
    ui.activateTab(left); await settle(80);
    assert.strictEqual(ui.panels.length, 0, 'no new one was tried');
  });

  test(`Sign Out closes every ${k.what} tab and forgets it, one VS Code brought back and has not shown too`, async () => {
    const ws = memento();
    let h = start({ confluence: true, ws, restoreGraceMs: 20 }); await settle();
    await opens(h, 1);
    ext.deactivate(); running.length = 0;
    for (const p of ui.panels) p.dispose();              // the window closes, its tab kept

    h = start({ confluence: true, ws, restoreGraceMs: 20, home: h.home });
    webviewTab(TITLE + DRAFT);
    const other = ui.openTab({ label: 'Settings', viewType: 'another.view' });
    await settle();
    (await opens(h, 2)).webview._receive({ type: 'editing', on: true });   // which keeps it as another opens
    await opens(h, 3);
    assert.strictEqual(live().length, 2);
    await ui.commands['jay.signOut'](); await settle(80);
    assert.deepStrictEqual([live(), inEditor(), ws.get(k.list)], [[], [other], undefined]);
  });

  let h, ws, signedOut;
  const begin = (wait, home) => { h = start({ confluence: true, ws, signedOut, restoreGraceMs: wait, handOverMs: wait, home }); };
  const stop = async () => { ext.deactivate(); running.length = 0; for (const p of ui.panels) p.dispose(); };
  const pages = keptPages({
    title: TITLE, live, saved: () => ws.get(k.list), restore: (panel, held) => ui.serializers[k.viewType].deserializeWebviewPanel(panel, held),
    id: k.item, state: (id) => ({ [k.named]: id }),
    typing: (state, text) => ({ [k.named]: state[k.named], ...(text ? { comment: { adf: words(text) } } : {}) }),
    text: ({ comment }) => (comment ? comment.adf.content[0].content[0].text : ''), tells: 'unsent',
  });
  oneTabPerKind(test, {
    what: `a ${k.what}`, label: k.label, viewType: k.viewType, vscode, ui, ...pages, stop,
    stops: () => ext.deactivate(),
    start: async (wait) => { ws = memento(); pages.forgets(); signedOut = false; begin(wait); },
    reload: async (wait) => { await stop(); begin(wait, h.home); },
    open: async (n) => { k.open(h, k.item(n)); },
    addsFolder: () => { ws = memento(); },
    another: () => { ui.commands['jay.signOut'](); },
    signedIn(on) {   // the next start finds no sign-in; then there is one
      signedOut = !on;
      if (!on) return;
      ui.config['jira.site'] = SITE; h.secrets.m.set('jay.email', 'ann@example.com'); h.secrets.m.set('jay.apiToken', 'tok-api');
      ui.commands['jay.refresh']();
    },
  });
}

test('a page tab left as the extensions restarted is left as it is while Confluence has yet to answer, and when it refuses this sign-in', async () => {
  for (const wikiFail of [() => new Promise(() => {}), () => new Response('{}', { status: 403 })]) {
    const ws = memento();
    ws.update('jay.openPages.v1', [{ id: '1001', data: '1001', title: PAGE, paneled: true }]);
    const h = start({ confluence: true, ws, restoreGraceMs: 20, handOverMs: 20, world: { wikiFail } });
    ui.openTab({ label: PAGE, viewType: 'mainThreadWebview-jay.page' });
    await settle(80);
    assert.deepStrictEqual([lastState(h.view).signedIn, ui.panels.length], [true, 0], 'no new one was tried');
    ext.deactivate(); running.length = 0;
  }
});

test('a tab restored before sign-in says it is waiting, then loads once the session is there', async () => {
  const who = gate();
  const h = start({ world: { hold: { '/rest/api/3/myself': who.p } } });
  const panel = vscode.window.createWebviewPanel('jay.ticket', 'DEMO-1', 1, {});
  await ui.serializers['jay.ticket'].deserializeWebviewPanel(panel, { key: 'DEMO-1' });
  panel.webview._receive({ type: 'ready' }); await settle();
  const types = () => panel.webview.posted.map((m) => m.type);
  assert.ok(!types().includes('loadError'), JSON.stringify(panel.webview.posted));
  assert.deepStrictEqual(panel.webview.posted.find((m) => m.type === 'waiting'), { type: 'waiting', message: 'Waiting for sign-in…' });
  who.release(); await settle();
  assert.strictEqual(types().filter((t) => t === 'render').length, 1, 'rendered once signed in');
  assert.ok(fs.existsSync(path.join(h.copiesDir, 'issues', 'DEMO-1.jira')));
});

test('sidebar search: an assignee listed in jira.placeholderAssignees has owner none', async () => {
  const h = start({ world: { search: (body, ok) => ok({ issues: [raw('OTH-1', { summary: 'W', assignee: OTHER })] }) } });
  await settle();
  ui.setConfig('jira.placeholderAssignees', ['Bo Sample']);
  h.view.webview._receive({ type: 'search', id: 1, query: 'widget' });
  await settle();
  const [r] = searchReplies(h.view);
  assert.strictEqual(r.items[0].owner, 'none'); assert.strictEqual(r.items[0].assignee, 'Bo Sample');
});

// ---- jira.ticketView (design 410, "Which view opens a ticket")
test('ticketView "atlassian": a click opens the Atlassian page, writes the file, marks seen and current.jira', async () => {
  const h = start({ config: { 'jira.ticketView': 'atlassian' } });
  const tabs = atlassian();
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  await settle();
  assert.deepStrictEqual(atlCalls(), [[ATL_COMMAND, 'DEMO-1']]);
  assert.strictEqual(ui.panels.length, 0, "jay's own tab isn't opened");
  assert.strictEqual(ui.infos.length, 0);
  const file = path.join(h.copiesDir, 'issues', 'DEMO-1.jira');
  assert.ok(fs.readFileSync(file, 'utf8').includes('DEMO-1 title'));
  assert.ok(fs.readFileSync(file, 'utf8').includes('## Tree'), 'with the chain, as in jay\'s tab');
  assert.ok(seenAt(h, 'DEMO-1') != null, 'marked seen and saved');
  assert.ok(fs.readFileSync(path.join(h.cacheDir, 'current.jira'), 'utf8').includes('DEMO-1'));
  assert.ok(tabs['DEMO-1'], 'the Atlassian tab opened');
  assert.strictEqual(await ui.commands['jay.activeIssueFile'](), file);
  const lastTold = ui.executed.map((c) => c[0]).lastIndexOf('perch.frontChanged');
  assert.ok(lastTold > ui.executed.findIndex((c) => c[0] === ATL_COMMAND), 'Perch is told once the ticket in front is mirrored');
  const gets = h.fetch.calls.filter((c) => /\/issue\/DEMO-1(\?|$)/.test(c.url)).length;
  assert.strictEqual(gets, 1, 'the click fetched once; the tab appearing did not fetch again');
  assert.ok(h.fetch.calls.some((c) => /\/issue\/DEMO-1\/comment/.test(c.url) && /maxResults=50/.test(c.url)), 'the newest 50 comments');
});

test('ticketView "atlassian", unfocused window: the file and seen, but no current.jira', async () => {
  const h = start({ focused: false, config: { 'jira.ticketView': 'atlassian' } });
  atlassian();
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  await settle();
  assert.ok(fs.existsSync(path.join(h.copiesDir, 'issues', 'DEMO-1.jira')));
  assert.ok(!fs.existsSync(path.join(h.cacheDir, 'current.jira')));
});

test('ticketView: no Atlassian extension opens jay\'s tab, with one info message per window session', async () => {
  const h = start({ config: { 'jira.ticketView': 'atlassian' } });
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  assert.strictEqual(keyOf(ui.panels.at(-1)), 'DEMO-1', "jay's tab, at once");
  h.view.webview._receive({ type: 'open', key: 'DEMO-2' });
  await settle();
  assert.strictEqual(ui.panels.length, 2);
  assert.strictEqual(atlCalls().length, 0);
  assert.strictEqual(ui.infos.length, 1);
  assert.match(ui.infos[0], /^Opened in jay's view: /);
  assert.strictEqual(ui.out.filter((l) => l.includes("jay's view")).length, 2, 'logged every time');
});

test('ticketView: the Atlassian command failing opens jay\'s tab, message once', async () => {
  const h = start({ config: { 'jira.ticketView': 'atlassian' } });
  atlassian({ reject: 'no such issue page' });
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-2' });
  await settle();
  assert.strictEqual(atlCalls().length, 2);
  assert.deepStrictEqual(ui.panels.map((p) => p.title), [TICKET, TICKET + OWN]);
  assert.deepStrictEqual(ui.infos, ["Opened in jay's view: no such issue page"]);
  assert.strictEqual(ui.out.filter((l) => l.includes('no such issue page')).length, 2);
});

test('ticketView default is "jay": jay\'s tab, no Atlassian call', async () => {
  const h = start();
  atlassian();
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  await settle();
  assert.strictEqual(keyOf(ui.panels.at(-1)), 'DEMO-1');
  assert.strictEqual(atlCalls().length, 0);
  assert.strictEqual(ui.infos.length, 0);
});

test('ticketView: a failed fetch writes no file and marks nothing seen', async () => {
  const h = start({ config: { 'jira.ticketView': 'atlassian' } });
  atlassian();
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-404' });
  await settle();
  assert.deepStrictEqual(atlCalls(), [[ATL_COMMAND, 'DEMO-404']]);
  assert.ok(!fs.existsSync(path.join(h.copiesDir, 'issues', 'DEMO-404.jira')));
  assert.strictEqual(seenAt(h, 'DEMO-404'), null);
  assert.ok(!fs.existsSync(path.join(h.cacheDir, 'current.jira')));
  assert.strictEqual(ui.panels.length, 0, 'the Atlassian page shows its own "not found"');
});

test('ticketView: the active Atlassian tab of a tracked key is the ticket in front; untracked or non-key tabs are ignored', async () => {
  const h = start({ config: { 'jira.ticketView': 'atlassian' } });
  const tabs = atlassian();
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' }); await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-2' }); await settle();
  const f1 = path.join(h.copiesDir, 'issues', 'DEMO-1.jira'); const f2 = path.join(h.copiesDir, 'issues', 'DEMO-2.jira');
  const current = () => fs.readFileSync(path.join(h.cacheDir, 'current.jira'), 'utf8');
  assert.strictEqual(await ui.commands['jay.activeIssueFile'](), f2);
  ui.activateTab(tabs['DEMO-1']); await settle();
  assert.strictEqual(await ui.commands['jay.activeIssueFile'](), f1);
  assert.ok(/^# Jira \w+ DEMO-1:/.test(current()));
  // a "react" tab jay didn't open, and one whose title isn't a key
  ui.openTab({ label: 'DEMO-9', viewType: ATL_TYPE }); await settle();
  assert.strictEqual(await ui.commands['jay.activeIssueFile'](), null);
  assert.ok(/^# Jira \w+ DEMO-1:/.test(current()), 'current.jira kept');
  ui.openTab({ label: 'Create issue', viewType: ATL_TYPE }); await settle();
  assert.strictEqual(await ui.commands['jay.activeIssueFile'](), null);
  assert.ok(!h.fetch.calls.some((c) => c.url.includes('DEMO-9')));
  ui.activateTab(tabs['DEMO-2']); await settle();
  assert.strictEqual(await ui.commands['jay.activeIssueFile'](), f2);
  assert.ok(/^# Jira \w+ DEMO-2:/.test(current()));
  ui.setConfig('jira.agentFiles', false);
  assert.strictEqual(await ui.commands['jay.activeIssueFile'](), null);
});

test('ticketView: the Atlassian tab in front is re-fetched at most once per 30 s, and by the tab poll', async () => {
  const h = start({ config: { 'jira.ticketView': 'atlassian' } });
  const tabs = atlassian();
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' }); await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-2' }); await settle();
  const gets = () => h.fetch.calls.filter((c) => /\/issue\/DEMO-1(\?|$)/.test(c.url)).length;
  assert.strictEqual(gets(), 1);
  ui.activateTab(tabs['DEMO-1']); await settle();
  assert.strictEqual(gets(), 1, 'within 30 s of the click: no re-fetch');
  h.clock.t += 31000;
  h.world.children.push(raw('DEMO-3', { parent: 'DEMO-1' }));
  ui.activateTab(tabs['DEMO-2']); ui.activateTab(tabs['DEMO-1']); await settle();
  assert.strictEqual(gets(), 2, 'after 30 s: re-fetched once');
  h.clock.t += 31000;
  h.api.pollers[1].kick(); await settle();
  assert.strictEqual(gets(), 3, 'the tab poll refreshed the Atlassian tab in front');
});

test('ticketView: closing the tracked Atlassian tab removes its file', async () => {
  const h = start({ config: { 'jira.ticketView': 'atlassian' } });
  const tabs = atlassian();
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' }); await settle();
  const f1 = path.join(h.copiesDir, 'issues', 'DEMO-1.jira');
  assert.ok(fs.existsSync(f1));
  const other = ui.openTab({ label: 'DEMO-1', viewType: 'mainThreadWebview-somethingElse' });
  ui.closeTab(tabs['DEMO-1']); await settle();
  assert.ok(!fs.existsSync(f1), 'removed, whatever other tab has the same title');
  assert.strictEqual(await ui.commands['jay.activeIssueFile'](), null);
  ui.closeTab(other);
  // no longer tracked: a new "react" tab with that title is ignored until it is clicked again
  ui.openTab({ label: 'DEMO-1', viewType: ATL_TYPE }); await settle();
  assert.strictEqual(await ui.commands['jay.activeIssueFile'](), null);
});

test('ticketView: jay\'s own tab of a ticket closes while its Atlassian tab is still open: the file stays till that one closes too', async () => {
  const h = start();
  const tabs = atlassian();
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' }); await settle();
  ui.setConfig('jira.ticketView', 'atlassian');
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' }); await settle();
  const file = path.join(h.copiesDir, 'issues', 'DEMO-1.jira');
  assert.deepStrictEqual([ui.panels.length, !!tabs['DEMO-1'], fs.existsSync(file)], [1, true, true]);
  ui.panels[0].dispose(); await settle();
  assert.ok(fs.existsSync(file));
  ui.closeTab(tabs['DEMO-1']); await settle();
  assert.ok(!fs.existsSync(file));
});

// current.jira from the Atlassian view (note 250, from the final review): the click's own load, or a load of the
// ticket in the active editor, in a focused window; one on screen in another group is fetched again but keeps its time
test('ticketView: a ticket on screen in another group, a code file the active editor: the tab poll fetches it again and current.jira keeps its time; as the active editor, it is stamped again', async (tt) => {
  const { timeLine, timeLineOf } = require('../src/frontTime');
  const real = Date.now; const at = { t: Date.parse('2027-01-15T12:00:00Z') };   // the time current.jira is stamped with
  Date.now = () => at.t;
  tt.after(() => { Date.now = real; });
  const h = start({ config: { 'jira.ticketView': 'atlassian' } });
  const tabs = atlassian();
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' }); await settle();
  const current = () => fs.readFileSync(path.join(h.cacheDir, 'current.jira'), 'utf8');
  const first = current();
  assert.strictEqual(timeLineOf(first), timeLine(at.t));
  // a second group, made the active one with a code file: DEMO-1's page stays on screen in the first
  const tg = vscode.window.tabGroups; const main = tg.activeTabGroup;
  const side = { viewColumn: 2, isActive: true, tabs: [], activeTab: null };
  tg.all.push(side); main.isActive = false; tg.activeTabGroup = side;
  tt.after(() => { tg.all.splice(tg.all.indexOf(side), 1); tg.activeTabGroup = main; main.isActive = true; });
  ui.setActiveTab({ uri: vscode.Uri.file('/work/a.js') }); await settle();
  assert.strictEqual(await ui.commands['jay.activeIssueFile'](), path.join(h.copiesDir, 'issues', 'DEMO-1.jira'), 'still the ticket on screen');
  const gets = () => h.fetch.calls.filter((c) => /\/issue\/DEMO-1(\?|$)/.test(c.url)).length;
  const before = gets();
  h.clock.t += 31000; at.t += 31000;
  h.api.pollers[1].kick(); await settle();
  assert.strictEqual(gets(), before + 1, 'the tab poll fetched it again');
  assert.strictEqual(current(), first, 'current.jira byte for byte');
  // its group active again, DEMO-1 the active editor: the tab poll's load stamps it again
  side.isActive = false; main.isActive = true; tg.activeTabGroup = main;
  ui.activateTab(tabs['DEMO-1']); await settle();
  h.clock.t += 31000; at.t += 31000;
  h.api.pollers[1].kick(); await settle();
  assert.strictEqual(gets(), before + 2);
  assert.strictEqual(timeLineOf(current()), timeLine(at.t), 'stamped with the later time');
});

test('ticketView: a load still running when jay is switched off writes no current.jira, marks nothing seen and tells Perch nothing', async () => {
  const h = start({ config: { 'jira.ticketView': 'atlassian' } });
  atlassian();
  await settle();
  const held = gate(); h.world.hold = { '/rest/api/3/issue/DEMO-1': held.p };
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' }); await settle();
  assert.ok(h.fetch.calls.some((c) => new URL(c.url).pathname === '/rest/api/3/issue/DEMO-1'), 'the click\'s load waits on Jira');
  assert.strictEqual(await ext.confirmStop(), true);
  ext.deactivate();   // switched off: current.jira deleted, the Atlassian view disposed
  const told = ui.executed.filter((c) => c[0] === 'perch.frontChanged').length;
  held.release(); await settle();
  assert.ok(fs.existsSync(path.join(h.copiesDir, 'issues', 'DEMO-1.jira')), 'the ticket\'s own file may stay (Decided 3)');
  assert.ok(!fs.existsSync(path.join(h.cacheDir, 'current.jira')), 'no current.jira');
  assert.strictEqual(seenAt(h, 'DEMO-1'), null, 'nothing marked seen');
  assert.strictEqual(ui.executed.filter((c) => c[0] === 'perch.frontChanged').length, told, 'Perch not told');
});

// ---- commands for other extensions (perch): jay.openTicket, jay.projectKeys
test('ticketView: an Atlassian tab retitled with the key within the watch: no fallback, no notice', async () => {
  const h = start({ config: { 'jira.ticketView': 'atlassian' } });
  atlassian();
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' }); await settle();
  assert.strictEqual(h.timers.delays().includes(ATL_WATCH_MS), false, 'the page was titled with the key at once: no watch left');
  fireWatch(h); await settle();
  assert.deepStrictEqual([ui.closedTabs.length, ui.panels.length, ui.infos.length], [0, 0, 0]);
});

test('ticketView: a slow Atlassian page titled just before the watch ends: no fallback', async () => {
  const h = start({ config: { 'jira.ticketView': 'atlassian' } });
  const tabs = atlassian({ stuck: true });
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' }); await settle();
  assert.ok(h.timers.delays().includes(ATL_WATCH_MS), 'watching');
  // the page finishes loading: Atlassian retitles its panel with the key
  tabs['DEMO-1'].label = 'DEMO-1'; ui.activateTab(tabs['DEMO-1']); await settle();
  fireWatch(h); await settle();
  assert.deepStrictEqual([ui.closedTabs.length, ui.panels.length, ui.infos.length], [0, 0, 0]);
});

test('ticketView: Atlassian stuck on "Jira Issue" while jay loads the ticket: its tab closes, jay\'s view opens, one notice; Restart extensions runs the restart', async () => {
  const h = start({ config: { 'jira.ticketView': 'atlassian' } });
  const tabs = atlassian({ stuck: true });
  ui.infoAnswer = (m, items) => items[0];   // the user presses "Restart extensions"
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' }); await settle();
  assert.strictEqual(ui.panels.length, 0, 'nothing decided before the watch ends');
  fireWatch(h); await settle();
  assert.deepStrictEqual(ui.closedTabs, [tabs['DEMO-1']], 'the broken Atlassian tab is closed');
  assert.strictEqual(ui.panels.at(-1).title, TICKET, "jay's view opened");
  assert.deepStrictEqual(ui.infos, [LOST('DEMO-1')]);
  assert.deepStrictEqual(ui.infoItems[0], ['Restart extensions', 'Not now']);
  assert.deepStrictEqual(ui.executed.filter((c) => c[0] === RESTART), [[RESTART]], 'only because the user pressed it');
  assert.ok(fs.existsSync(path.join(h.copiesDir, 'issues', 'DEMO-1.jira')), "jay's tab keeps the file");
});

test('ticketView: after a detected failure, later clicks go straight to jay\'s view, with no second notice; jay.useAtlassianView routes to Atlassian again', async () => {
  const h = start({ config: { 'jira.ticketView': 'atlassian' } });
  atlassian({ stuck: true });
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' }); await settle();
  fireWatch(h); await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-2' }); await settle();
  assert.strictEqual(atlCalls().length, 1, 'the second click never asks Atlassian');
  assert.deepStrictEqual(ui.panels.map((p) => p.title), [TICKET, TICKET + OWN]);
  assert.strictEqual(ui.infos.length, 1, 'the notice once per window session');
  assert.deepStrictEqual(ui.executed.filter((c) => c[0] === RESTART), [], 'never restarted by itself');
  // signed in again in Atlassian: the user says so
  atlassian();
  await ui.commands['jay.useAtlassianView']();
  h.view.webview._receive({ type: 'open', key: 'DEMO-3' }); await settle();
  assert.strictEqual(atlCalls().length, 2, 'Atlassian is asked again');
  assert.strictEqual(ui.panels.length, 2);
});

test('ticketView: a second detected failure in the session (after jay.useAtlassianView) shows no second notice', async () => {
  const h = start({ config: { 'jira.ticketView': 'atlassian' } });
  atlassian({ stuck: true });
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' }); await settle(); fireWatch(h); await settle();
  await ui.commands['jay.useAtlassianView']();
  h.view.webview._receive({ type: 'open', key: 'DEMO-2' }); await settle(); fireWatch(h); await settle();
  assert.strictEqual(ui.closedTabs.length, 2);
  assert.deepStrictEqual(ui.panels.map((p) => p.title), [TICKET, TICKET + OWN]);
  assert.strictEqual(ui.infos.length, 1);
});

test('ticketView: Atlassian stuck but jay\'s own load failed too (offline, not found): Atlassian is not blamed', async () => {
  const h = start({ config: { 'jira.ticketView': 'atlassian' } });
  atlassian({ stuck: true });
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-404' }); await settle();
  fireWatch(h); await settle();
  assert.deepStrictEqual([ui.closedTabs.length, ui.panels.length, ui.infos.length], [0, 0, 0], 'not found: as today');
  h.world.fail = (p) => { if (/\/issue\/DEMO-2/.test(p)) throw new TypeError('fetch failed'); };
  h.view.webview._receive({ type: 'open', key: 'DEMO-2' }); await settle();
  fireWatch(h); await settle();
  assert.deepStrictEqual([ui.closedTabs.length, ui.panels.length, ui.infos.length], [0, 0, 0], 'offline: as today');
});

test('jay.openTicket routes like a click: Atlassian by default, jay tab with ticketView "jay"', async () => {
  const h = start({ config: { 'jira.ticketView': 'atlassian' } });
  atlassian();
  await settle();
  assert.strictEqual(await ui.commands['jay.openTicket'](' demo-1 '), true);
  await settle();
  assert.deepStrictEqual(atlCalls(), [[ATL_COMMAND, 'DEMO-1']]);
  assert.strictEqual(ui.panels.length, 0);
  ext.deactivate(); running.length = 0;
  start({ config: { 'jira.ticketView': 'jay' } });
  await settle();
  assert.strictEqual(await ui.commands['jay.openTicket']('DEMO-2'), true);
  await settle();
  assert.strictEqual(keyOf(ui.panels.at(-1)), 'DEMO-2');
});

test('jay.openTicket: invalid or missing key, or signed out, returns false and opens nothing', async () => {
  start();
  atlassian();
  await settle();
  for (const bad of ['nope', '', undefined, null, 42, 'DEMO-1; rm']) assert.strictEqual(await ui.commands['jay.openTicket'](bad), false);
  await settle();
  assert.strictEqual(atlCalls().length, 0);
  assert.strictEqual(ui.panels.length, 0);
  ext.deactivate(); running.length = 0;
  start({ signedOut: true, config: { 'jira.site': SITE } });
  atlassian();
  await settle();
  assert.strictEqual(await ui.commands['jay.openTicket']('DEMO-1'), false);
  await settle();
  assert.strictEqual(atlCalls().length, 0);
  assert.strictEqual(ui.panels.length, 0);
});

test('jay.signInWith: the sidebar form\'s sign-in for another page; the token never in the answer', async () => {
  const h = start({ signedOut: true });
  await settle();
  h.world.reject = true;
  assert.strictEqual(await ui.commands['jay.signInWith']({ site: SITE, email: 'ann@example.com', token: 'tok-bad' }), "Couldn't sign in: the email or API token was rejected");
  assert.strictEqual(h.secrets.m.size, 0);
  assert.strictEqual(await ui.commands['jay.signInWith']({ site: 'example.atlassian.net', email: 'a', token: 't' }), 'The site URL must look like https://yourcompany.atlassian.net');
  h.world.reject = false;
  assert.strictEqual(await ui.commands['jay.signInWith']({ site: SITE, email: ' ann@example.com ', token: ' tok-good ' }), null);
  assert.strictEqual(h.secrets.m.get('jay.apiToken'), 'tok-good');
  assert.ok(!ui.out.some((l) => l.includes('tok-good') || l.includes('tok-bad')));
});
test('jay.signInWith with a token file: says so, signs nothing in', async () => {
  const h = start({ signedOut: true, config: { 'jira.signIn.tokenFile': '~/creds.json' } });
  assert.strictEqual(await ui.commands['jay.signInWith']({ site: SITE, email: 'a@example.com', token: 't' }), 'Jira signs in with its token file (jira.signIn.tokenFile).');
  assert.strictEqual(h.secrets.m.size, 0);
});
test('jay.projectKeys returns the loaded project keys; [] when signed out', async () => {
  start();
  await settle();
  assert.deepStrictEqual(await ui.commands['jay.projectKeys'](), ['DEMO', 'OTH']);
  ext.deactivate(); running.length = 0;
  start({ signedOut: true, config: { 'jira.site': SITE } });
  await settle();
  assert.deepStrictEqual(await ui.commands['jay.projectKeys'](), []);
});

// ---- Confluence (design 420)
const wikiCalls = (h) => h.fetch.calls.filter((c) => c.url.includes('/wiki/'));
const isProbe = (c) => /\/wiki\/api\/v2\/spaces\?limit=1$/.test(c.url);
const cqlOf = (c) => new URL(c.url).searchParams.get('cql');
const PAGE_URL = SITE + '/wiki/spaces/DEMO/pages/1001';
function scopedTokenFile(home, scope) {
  const f = path.join(home, 'creds.json');
  fs.writeFileSync(f, JSON.stringify({ access_token: JWT({ sub: 'x' }), cloud_id: 'cloud-1', jira_url: SITE, ...(scope ? { scope } : {}) }), { mode: 0o600 });
  return f;
}

test('Confluence is on by default and probed once; then its tab and mentions pollers run beside Jira\'s, and the spaces load', async () => {
  const h = start({ confluence: true });
  await settle();
  assert.strictEqual(wikiCalls(h).filter(isProbe).length, 1);
  assert.ok(wikiCalls(h).every((c) => c.url.startsWith(SITE + '/wiki/')), 'an API token: <site>/wiki');
  const st = lastState(h.view);
  assert.strictEqual(st.confluenceEnabled, true);
  assert.strictEqual(st.side, 'jira');
  assert.strictEqual(st.conf.note, null);
  assert.deepStrictEqual(st.conf.spaces, [{ key: 'DEMO', name: 'Demo Space', type: 'global' }]);
  assert.deepStrictEqual(st.conf.open, { mine: false, tree: true });
  assert.deepStrictEqual(h.timers.delays(), [30000, 30000, 60000, 120000, 300000, 300000, 900000], "Jira's three and Needs you's two, then confTab and confMentions; My pages is closed");
  h.timers.fire(); await settle();
  assert.strictEqual(wikiCalls(h).filter(isProbe).length, 1, 'never probed again');
  assert.strictEqual(h.view.title, 'Jira');
});

test('Review Focus 4: Confluence refusing this sign-in (or a site with no Confluence, 404) shows the note and stops only Confluence; Jira stays signed in and polling', async () => {
  for (const status of [401, 403, 404]) {
    const h = start({ confluence: true, world: { wikiFail: (p) => (p === '/api/v2/spaces' ? new Response('{}', { status }) : null) } });
    await settle();
    const st = lastState(h.view);
    assert.strictEqual(st.conf.note, "Confluence isn't available with this sign-in", String(status));
    assert.strictEqual(h.api.state.running, true);
    assert.strictEqual(st.signedIn, true); assert.strictEqual(st.error, null);
    assert.deepStrictEqual(keysOf(st), ['DEMO-1']);
    assert.deepStrictEqual(h.timers.delays(), [30000, 60000, 120000, 300000, 900000], "only Jira's pollers (Needs you's among them)");
    const n = wikiCalls(h).length; const jql = h.fetch.calls.filter((c) => c.jql).length;
    h.timers.fire(); await settle();
    assert.strictEqual(wikiCalls(h).length, n, 'no more Confluence requests');
    assert.ok(h.fetch.calls.filter((c) => c.jql).length > jql, 'the Jira tree keeps polling');
    assert.strictEqual(h.api.state.running, true);
    assert.strictEqual(await ui.commands['jay.openPage'](PAGE_URL), false);
    ext.deactivate(); running.length = 0;
  }
});

test('a page tab restored while Confluence is probed waits; a refused probe turns it into the unavailable loadError', async () => {
  const probe = gate();
  start({ confluence: true, world: { wikiHold: { '/api/v2/spaces': probe.p }, wikiFail: (p) => (p === '/api/v2/spaces' ? new Response('{}', { status: 403 }) : null) } });
  const panel = vscode.window.createWebviewPanel('jay.page', 'Demo Home', 1, {});
  await ui.serializers['jay.page'].deserializeWebviewPanel(panel, { pageId: '1001' });
  panel.webview._receive({ type: 'ready' }); await settle();
  assert.deepStrictEqual(panel.webview.posted.filter((m) => m.type !== 'waiting'), [], JSON.stringify(panel.webview.posted));
  assert.ok(panel.webview.posted.some((m) => m.type === 'waiting'));
  probe.release(); await settle();
  assert.deepStrictEqual(panel.webview.posted.filter((m) => m.type === 'loadError'), [{ type: 'loadError', message: "Confluence isn't available with this sign-in" }]);
});

test('a token file with no Confluence scopes: "can\'t use Confluence yet", no /wiki request, Jira as usual', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-pod-'));
  const h = start({ confluence: true, config: { 'jira.signIn.tokenFile': scopedTokenFile(home, null) } });
  await settle();
  const st = lastState(h.view);
  assert.strictEqual(st.conf.note, "This sign-in can't use Confluence yet");
  assert.strictEqual(wikiCalls(h).length, 0);
  assert.deepStrictEqual(keysOf(st), ['DEMO-1']);
  assert.strictEqual(h.timers.pending.size, 5);
  assert.strictEqual(await ui.commands['jay.openPage'](PAGE_URL), false);
});

test('a token file with read scopes: Confluence through api.atlassian.com/ex/confluence/<cloud_id>/wiki', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-pod-'));
  const h = start({ confluence: true, config: { 'jira.signIn.tokenFile': scopedTokenFile(home, 'read:jira-work read:page:confluence') } });
  await settle();
  const probes = wikiCalls(h).filter(isProbe);
  assert.strictEqual(probes.length, 1);
  assert.ok(probes[0].url.startsWith('https://api.atlassian.com/ex/confluence/cloud-1/wiki/api/v2/spaces'), probes[0].url);
  assert.strictEqual(lastState(h.view).conf.note, null);
});

test('setSide stores the side and sets the view title; turning Confluence off goes back to Jira', async () => {
  const h = start({ confluence: true });
  await settle();
  assert.strictEqual(h.view.title, 'Jira');
  h.view.webview._receive({ type: 'setSide', side: 'confluence' });
  assert.strictEqual(h.gs.get('jay.side'), 'confluence');
  assert.strictEqual(h.view.title, 'Confluence');
  assert.strictEqual(lastState(h.view).side, 'confluence');
  h.view.webview._receive({ type: 'setSide', side: 'wiki' });
  assert.strictEqual(h.gs.get('jay.side'), 'confluence', 'an unknown side is ignored');
  ui.setConfig('jira.confluence.enabled', false); await settle();
  const st = lastState(h.view);
  assert.strictEqual(st.side, 'jira'); assert.strictEqual(st.confluenceEnabled, false);
  assert.strictEqual(h.view.title, 'Jira');
  assert.deepStrictEqual(h.timers.delays(), [30000, 60000, 120000, 300000, 900000], 'the Confluence pollers stopped');
  assert.strictEqual(await ui.commands['jay.openPage'](PAGE_URL), false);
  // the side is remembered across a reload
  const again = start({ confluence: true, gs: h.gs });
  await settle();
  assert.strictEqual(again.view.title, 'Confluence');
});

test('mentions: the first poll is the baseline; a new mention by someone else lights; opening it scrolls to the comment and clears it', async () => {
  const h = start({ confluence: true, world: { mentionHits: [chit('1001')] } });
  await settle();
  const q = wikiCalls(h).find((c) => c.url.includes('/rest/api/search'));
  assert.strictEqual(cqlOf(q), 'mention = currentUser() order by lastmodified desc');
  assert.strictEqual(new URL(q.url).searchParams.get('limit'), '50');
  assert.strictEqual(h.view.shownBadge, 0);
  assert.deepStrictEqual(lastState(h.view).conf.mentions, []);
  h.world.mentionHits = [chit('5001', { type: 'comment', title: 'Re: Demo Home', container: '1001' }), chit('1001'), chit('1002', { by: ME })];
  h.timers.fire(); await settle();
  assert.strictEqual(h.view.shownBadge, 0, 'the badge is Needs you\'s now (note 621), on the hidden view');
  assert.deepStrictEqual(lastState(h.view).conf.mentions, [{ id: '5001', pageId: '1001', title: 'Re: Demo Home', byName: 'Bo Sample', at: '2027-01-15T11:00:00.000Z', lit: true }]);
  h.view.webview._receive({ type: 'openMention', id: '5001' }); await settle();
  const panel = ui.panels.at(-1);
  assert.strictEqual(panel.viewType, 'jay.page');
  assert.strictEqual(h.view.shownBadge, 0);
  assert.deepStrictEqual(lastState(h.view).conf.mentions, []);
  const saved = JSON.parse(fs.readFileSync(path.join(h.dataDir, 'seen.json'), 'utf8')).confluence;
  assert.ok(saved.seen['5001'] >= saved.lit['5001']);
});

test('jay.linkRules: nothing while signed out; the site origin, pages and projects once signed in', async () => {
  start({ signedOut: true, config: { 'jira.site': SITE } });
  await settle();
  assert.deepStrictEqual(await ui.commands['jay.linkRules'](), { site: null, pages: false, projects: [] });
  ext.deactivate(); running.length = 0;
  start({ confluence: true, config: { 'jira.site': SITE + '/' } });
  await settle();
  assert.deepStrictEqual(await ui.commands['jay.linkRules'](), { site: SITE, pages: true, projects: await ui.commands['jay.projectKeys']() });
  assert.deepStrictEqual((await ui.commands['jay.linkRules']()).projects, ['DEMO', 'OTH']);
  await ui.commands['jay.signOut']();
  assert.deepStrictEqual(await ui.commands['jay.linkRules'](), { site: null, pages: false, projects: [] });
});
test('jay.linkRules: pages is false with Confluence switched off or the sign-in without access, the site stays', async () => {
  start({ config: { 'jira.site': SITE } });
  await settle();
  assert.deepStrictEqual(await ui.commands['jay.linkRules'](), { site: SITE, pages: false, projects: ['DEMO', 'OTH'] }, 'switched off');
  ext.deactivate(); running.length = 0;
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-pod-'));
  start({ confluence: true, config: { 'jira.signIn.tokenFile': scopedTokenFile(home, null) } });
  await settle();
  const r = await ui.commands['jay.linkRules']();
  assert.strictEqual(r.site, SITE);
  assert.strictEqual(r.pages, false, 'access none');
});
test('jay.openPage opens a page tab for a page on the site, and false for anything else; jay.siteUrl and jay.activePageFile', async () => {
  const h = start({ confluence: true });
  await settle();
  assert.strictEqual(await ui.commands['jay.openPage'](PAGE_URL), true);
  assert.strictEqual(ui.panels.at(-1).viewType, 'jay.page');
  assert.strictEqual(await ui.commands['jay.openPage'](PAGE_URL), true, 'already open: focused');
  assert.strictEqual(ui.panels.filter((p) => p.viewType === 'jay.page').length, 1);
  for (const u of ['https://other.example.com/x', SITE + '/browse/DEMO-1', 42, undefined]) assert.strictEqual(await ui.commands['jay.openPage'](u), false, String(u));
  assert.strictEqual(ui.commands['jay.siteUrl'](), SITE);
  assert.strictEqual(ui.commands['jay.activePageFile'](), null, 'not loaded yet: no file');
  await ui.commands['jay.signOut']();
  assert.strictEqual(ui.commands['jay.siteUrl'](), null);
  assert.strictEqual(await ui.commands['jay.openPage'](PAGE_URL), false);
});

test('the tree: setSpace loads it and remembers the space; expandPage loads children; openPage from the sidebar; sign-out removes the page files and caches', async () => {
  const h = start({ confluence: true, world: { childPages: { 1001: [{ id: '1101', type: 'page', title: 'Child A' }, { id: '1102', type: 'whiteboard', title: 'Board B' }] } } });
  await settle();
  const r = (m) => h.view.webview._receive(m);
  r({ type: 'setSpace', key: 'NOPE' });
  assert.strictEqual(h.gs.get('jay.space'), undefined, 'an unknown space is ignored');
  r({ type: 'setSpace', key: 'DEMO' }); await settle();
  assert.strictEqual(h.gs.get('jay.space'), 'DEMO');
  assert.deepStrictEqual(h.gs.get('jay.recentSpaces'), ['DEMO']);
  let conf = lastState(h.view).conf;
  assert.deepStrictEqual(conf.space, { key: 'DEMO', name: 'Demo Space' });
  // the space's home page is "Overview", and its children are the top level, as in Confluence's own sidebar
  assert.deepStrictEqual(conf.roots, ['1001', '1101', '1102']);
  assert.deepStrictEqual(conf.items['1001'], { id: '1001', kind: 'page', title: 'Overview', parentId: null, children: [], childrenLoaded: true, hasMore: false });
  assert.strictEqual(conf.items['1101'].title, 'Child A');
  assert.strictEqual(conf.items['1102'].kind, 'whiteboard');
  const cache = path.join(h.copiesDir, 'cache', 'confluence-2001.json');
  assert.strictEqual(JSON.parse(fs.readFileSync(cache, 'utf8')).owner, ME.accountId);
  r({ type: 'openPage', id: '1102' }); await settle();
  assert.deepStrictEqual(ui.opened.slice(-1), [SITE + '/wiki/spaces/DEMO/whiteboard/1102'], 'non-page content opens in the browser');
  r({ type: 'openPage', id: '1101' }); await settle();
  assert.strictEqual(ui.panels.at(-1).viewType, 'jay.page');
  r({ type: 'openPage', url: SITE + '/wiki/spaces/DEMO/pages/1001?focusedCommentId=5001' }); await settle();
  assert.strictEqual(ui.panels.filter((p) => p.viewType === 'jay.page').length, 2);

  // the files page tabs write
  fs.mkdirSync(path.join(h.copiesDir, 'pages'), { recursive: true });
  fs.writeFileSync(path.join(h.copiesDir, 'pages', 'DEMO-1101.confluence'), 'x');
  fs.writeFileSync(path.join(h.cacheDir, 'current.confluence'), 'x');
  await ui.commands['jay.signOut']();
  for (const f of [path.join(h.copiesDir, 'pages'), path.join(h.cacheDir, 'current.confluence'), path.join(h.copiesDir, 'cache')]) assert.ok(!fs.existsSync(f), f);
  assert.ok(ui.panels.filter((p) => p.viewType === 'jay.page').every((p) => p.disposed), 'page tabs closed');
  assert.deepStrictEqual(lastState(h.view).conf.roots, []);

  // signed in again: the stored space's tree loads afresh
  await h.gs.update('jay.signedOut', undefined);
  const again = start({ confluence: true, gs: h.gs, home: h.home });
  await settle();
  assert.deepStrictEqual(lastState(again.view).conf.roots, ['1001'], 'a home page with no children: Overview alone');
});

// a space is picked in its folder's own heading (Sean, 2026-12-25): the pick is for its pages, so they show
test('the tree: picking a space opens its folder when that is shut, the space it already has too; My pages stays as it was', async () => {
  const h = start({ confluence: true });
  await settle();
  const r = async (m) => { h.view.webview._receive(m); await settle(); };
  const open = () => { const o = lastState(h.view).conf.open; assert.deepStrictEqual(h.gs.get('jay.confluence.open'), o, 'remembered'); return o; };
  await r({ type: 'toggleSection', name: 'tree' }); assert.deepStrictEqual(open(), { mine: false, tree: false });
  await r({ type: 'setSpace', key: 'NOPE' }); assert.deepStrictEqual(open(), { mine: false, tree: false }, 'an unknown space opens nothing');
  await r({ type: 'setSpace', key: 'DEMO' }); assert.deepStrictEqual(open(), { mine: false, tree: true });
  await r({ type: 'toggleSection', name: 'tree' }); await r({ type: 'toggleSection', name: 'mine' });
  assert.deepStrictEqual(open(), { mine: true, tree: false });
  await r({ type: 'setSpace', key: 'DEMO' }); assert.deepStrictEqual(open(), { mine: true, tree: true });
  assert.deepStrictEqual(lastState(h.view).conf.space, { key: 'DEMO', name: 'Demo Space' });
});

test('the tree: a space whose top level is more than its home page keeps the other top-level pages after the home page\'s children', async () => {
  const h = start({ confluence: true, world: { rootPages: [{ id: '1001', title: 'Demo Home' }, { id: '1002', title: 'Loose page' }], childPages: { 1001: [{ id: '1101', type: 'page', title: 'Child A' }] } } });
  await settle();
  h.view.webview._receive({ type: 'setSpace', key: 'DEMO' }); await settle();
  const conf = lastState(h.view).conf;
  assert.deepStrictEqual(conf.roots, ['1001', '1101', '1002']);
  assert.strictEqual(conf.items['1002'].title, 'Loose page');
  assert.strictEqual(conf.rootsHasMore, false);
});

test('the tree: a space with no home page among its top level shows the top level as it is', async () => {
  const h = start({ confluence: true, world: { spaces: [{ ...DEMO_SPACE, homepageId: null }] } });
  await settle();
  h.view.webview._receive({ type: 'setSpace', key: 'DEMO' }); await settle();
  const conf = lastState(h.view).conf;
  assert.deepStrictEqual(conf.roots, ['1001']);
  assert.strictEqual(conf.items['1001'].title, 'Demo Home');
});

test('My pages: opening the section polls the pages I created; More pages through; the choice is remembered', async () => {
  const mine = Array.from({ length: 30 }, (_, i) => chit(String(3000 + i), { by: ME }));
  const h = start({ confluence: true, world: { myPages: mine } });
  await settle();
  const mineCalls = () => wikiCalls(h).filter((c) => c.url.includes('/rest/api/search') && /^creator.* order by created desc$/.test(cqlOf(c)));
  assert.strictEqual(mineCalls().length, 0, 'closed by default: not polled');
  h.view.webview._receive({ type: 'toggleSection', name: 'mine' }); await settle();
  assert.deepStrictEqual(h.gs.get('jay.confluence.open'), { mine: true, tree: true });
  assert.strictEqual(cqlOf(mineCalls()[0]), 'creator = currentUser() and type = page order by created desc');
  assert.strictEqual(new URL(mineCalls()[0].url).searchParams.get('limit'), '25');
  let m = lastState(h.view).conf.mine;
  assert.strictEqual(m.items.length, 25); assert.strictEqual(m.hasMore, true);
  assert.deepStrictEqual(m.items[0], { id: '3000', title: 'Page 3000', spaceKey: 'DEMO' });
  assert.strictEqual(h.timers.delays().filter((d) => d === 900000).length, 2, 'every 15 minutes while open, beside Needs you\'s sweep');
  h.view.webview._receive({ type: 'moreMine' }); await settle();
  m = lastState(h.view).conf.mine;
  assert.strictEqual(m.items.length, 30); assert.strictEqual(m.hasMore, false);
  h.view.webview._receive({ type: 'toggleSection', name: 'mine' });
  assert.strictEqual(h.timers.delays().filter((d) => d === 900000).length, 1, 'closed: no longer polled (the sweep stays)');
  h.view.webview._receive({ type: 'toggleSection', name: 'nope' });
  assert.deepStrictEqual(h.gs.get('jay.confluence.open'), { mine: false, tree: true });
});

test('confSearch: CQL siteSearch with the query escaped, 20 at most; invalid messages ignored; a failure is only an error reply', async () => {
  const h = start({ confluence: true, world: { confSearch: Array.from({ length: 25 }, (_, i) => chit(String(4000 + i))) } });
  await settle();
  h.view.webview._receive({ type: 'confSearch', id: 7, query: 'a "b" \\c' }); await settle();
  const call = wikiCalls(h).filter((c) => c.url.includes('/rest/api/search') && /^siteSearch/.test(cqlOf(c))).at(-1);
  assert.strictEqual(cqlOf(call), 'siteSearch ~ "a \\"b\\" \\\\c" and type = page');
  assert.strictEqual(new URL(call.url).searchParams.get('limit'), '20');
  const reply = h.view.webview.posted.filter((m) => m.type === 'confSearchResults').at(-1);
  assert.strictEqual(reply.id, 7); assert.strictEqual(reply.query, 'a "b" \\c');
  assert.strictEqual(reply.items.length, 20);
  assert.deepStrictEqual(reply.items[0], { id: '4000', title: 'Page 4000', spaceKey: 'DEMO' });
  const n = h.view.webview.posted.length;
  h.view.webview._receive({ type: 'confSearch', id: 8, query: 'ab' }); h.view.webview._receive({ type: 'confSearch', id: '9', query: 'abc' });
  await settle();
  assert.strictEqual(h.view.webview.posted.filter((m) => m.type === 'confSearchResults').length, 1, 'too short, or a bad id: no reply');
  h.world.wikiFail = (p) => (p === '/rest/api/search' ? new Response('{}', { status: 500 }) : null);
  h.view.webview._receive({ type: 'confSearch', id: 10, query: 'abc' }); await settle();
  assert.deepStrictEqual(h.view.webview.posted.slice(n).filter((m) => m.type === 'confSearchResults').at(-1), { type: 'confSearchResults', id: 10, query: 'abc', error: 'Confluence search failed' });
  assert.strictEqual(lastState(h.view).conf.note, null);
  assert.strictEqual(h.api.state.running, true);
});

test('a probe in flight when Jira asks for sign-in starts nothing once it answers: no Confluence pollers, no more /wiki requests', async () => {
  const probe = gate();
  const h = start({ confluence: true, world: {
    wikiHold: { '/api/v2/spaces': probe.p },
    fail: (p) => (p === '/rest/api/3/myself' ? new Response('{}', { status: 401 }) : null),
  } });
  await settle();
  assert.strictEqual(h.api.state.running, false, 'Jira rejected the sign-in');
  assert.strictEqual(lastState(h.view).error, 'API token rejected: Jira: Sign In again');
  assert.strictEqual(wikiCalls(h).filter(isProbe).length, 1, 'the probe went out before');
  probe.release(); await settle();
  assert.strictEqual(h.timers.pending.size, 0, 'no Confluence poller started');
  const n = wikiCalls(h).length;
  assert.strictEqual(n, 1, 'no spaces or tree load after the probe');
  h.timers.fire(); await settle();
  assert.strictEqual(wikiCalls(h).length, n);
  assert.ok(!fs.existsSync(path.join(h.copiesDir, 'cache')), 'no tree cache written');
  // and the sidebar's Confluence actions send nothing while signed out
  const r = (m) => h.view.webview._receive(m);
  r({ type: 'setSpace', key: 'DEMO' }); r({ type: 'expandPage', id: '1001' }); r({ type: 'morePages', id: null }); r({ type: 'openMention', id: '1' });
  r({ type: 'moreMine' }); r({ type: 'confSearch', id: 1, query: 'abc' }); r({ type: 'toggleSection', name: 'mine' });
  await settle();
  assert.strictEqual(wikiCalls(h).length, n);
  assert.strictEqual(h.timers.pending.size, 0);
  assert.strictEqual(h.view.webview.posted.filter((m) => m.type === 'confSearchResults').at(-1).error, 'Confluence search failed');
});

test('a ticket tab lists the Confluence pages its remote links point to; clicking one opens a jay.page tab', async () => {
  const h = start({ confluence: true, world: { remoteLinks: { 'DEMO-2': [{ url: PAGE_URL, title: 'Demo Home' }, { url: 'https://other.example.com/x', title: 'Elsewhere' }] } } });
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-2' }); await settle(80);
  const tab = ui.panels.find((p) => p.viewType === 'jay.ticket');
  assert.ok(tab, 'a jay ticket tab');
  tab.webview._receive({ type: 'ready' }); await settle(80);
  assert.deepStrictEqual(tab.webview.posted.filter((m) => m.type === 'render').at(-1).pages, [{ url: PAGE_URL, title: 'Demo Home' }]);
  assert.match(fs.readFileSync(path.join(h.copiesDir, 'issues', 'DEMO-2.jira'), 'utf8'), /## Confluence pages\n- Demo Home — /);
  tab.webview._receive({ type: 'openPage', url: PAGE_URL }); await settle(80);
  assert.strictEqual(ui.panels.at(-1).viewType, 'jay.page');
});

test('a ticket tab and a page tab are sent jay.linkRules\' answer with their render, so the keys and links in them open in the part', async () => {
  const h = start({ confluence: true, world: WIKI_PAGE });
  await settle();
  const rules = await ui.commands['jay.linkRules']();
  assert.ok(rules.site && rules.pages && rules.projects.length, 'signed in, Confluence on: a site, pages and projects');
  h.view.webview._receive({ type: 'open', key: 'DEMO-2' }); await settle(80);
  const ticket = ui.panels.at(-1);
  assert.strictEqual(ticket.viewType, 'jay.ticket');
  ticket.webview._receive({ type: 'ready' }); await settle(80);
  assert.deepStrictEqual(ticket.webview.posted.filter((m) => m.type === 'render').at(-1).linkRules, rules, 'the ticket tab');
  assert.strictEqual(await ui.commands['jay.openPage'](PAGE_URL), true);
  const page = ui.panels.at(-1);
  assert.strictEqual(page.viewType, 'jay.page');
  page.webview._receive({ type: 'ready' }); await settle(150);
  assert.deepStrictEqual(page.webview.posted.filter((m) => m.type === 'render').at(-1).linkRules, rules, 'the page tab');
});

test('every ticket tab and page tab is told the icon a new chat would open with as it comes and changes, and, loaded again, before the button shows (note 224)', async () => {
  const registry = new Services({ log: assert.fail }), second = JSON.parse(JSON.stringify(WIKI_PAGE.wikiPages).replaceAll('1001', '1002'));
  const h = start({ confluence: true, world: { wikiPages: { ...WIKI_PAGE.wikiPages, ...second } }, services: registry.forPart('jira') }); await settle();
  const tabs = [];
  for (const n of [1, 2]) {   // with something unsent in each, so that it stays as the next of its kind opens
    h.view.webview._receive({ type: 'open', key: `DEMO-${n}` }); await settle(80); tabs.push(ui.panels.at(-1));
    await ui.commands['jay.openPage'](`${SITE}/wiki/spaces/DEMO/pages/100${n}`); tabs.push(ui.panels.at(-1));
    for (const p of tabs) p.webview._receive({ type: 'unsent', on: true });
  }
  const ready = async () => { for (const p of tabs) { p.webview.posted.length = 0; p.webview._receive({ type: 'ready' }); } await settle(150); };
  const told = () => tabs.map((p) => [p.viewType, ...p.webview.posted.filter((m) => m.type === 'chatIcon').map((m) => m.icon)]);
  const each = (...icons) => ['jay.ticket', 'jay.page', 'jay.ticket', 'jay.page'].map((type) => [type, ...icons]);
  await ready();
  assert.deepStrictEqual(told(), each(), 'no Agents part: the pages have their words');
  const agents = offering(SPLASH);
  registry.offer('agents', 'newChatIcon', agents.value); agents.change(CUBE);
  assert.deepStrictEqual(told(), each(SPLASH, CUBE));
  await ready();
  assert.deepStrictEqual([told(), tabs.map((p) => p.webview.posted.slice(0, 2).map((m) => m.type).join())], [each(CUBE), tabs.map(() => 'chatIcon,render')]);
  ext.deactivate(); running.length = 0;
  assert.strictEqual(agents.listening.size, 0, 'followed no more once the part has stopped');
});

// ---- a row's button for the Claude chat of its ticket or page (note 224, "From a row of a side bar")
/** The Agents part stood in for: the specs its command is sent. `answer`: what it says of each. */
function chats(t, answer = () => ({ result: 'opened' })) {
  const specs = [];
  t.after(() => { delete ui.commands['perch.openItemChat']; });
  ui.commands['perch.openItemChat'] = (spec) => { specs.push(spec); return answer(spec); };
  return specs;
}
/** A click on a row's button, with what the row shows. */
const askRow = async (h, row, item) => { h.view.webview._receive({ type: 'claudeChat', row, ...item }); await settle(); };

test("a row's button opens the chat of its ticket or page as their tabs do, with no tab: nothing is seen, and it still needs him (note 224)", async (t) => {
  const specs = chats(t), h = start({ confluence: true, stored: { 'jay.space': 'DEMO' }, world: { ...needsWorld(), ...WIKI_PAGE } }); await settle(80);
  await askRow(h, `needs:${NEEDS_KEY}`, { key: NEEDS_KEY, summary: 'Rotate the deploy keys' });
  assert.strictEqual(lastState(h.view).conf.items['1001'].title, 'Overview', "the space's home page, by Confluence's word for it");
  await askRow(h, 'page:1001', { id: '1001', title: 'Overview' });
  assert.deepStrictEqual([ui.panels.length, needsOf(h).rows.map((r) => r.id), seenAt(h, NEEDS_KEY)], [0, [NEEDS_KEY], null]);
  const ticket = await openTicketTab(h, NEEDS_KEY);
  await ui.commands['jay.openPage'](PAGE_URL); const page = ui.panels.at(-1); page.webview._receive({ type: 'ready' }); await settle(150);
  for (const tab of [ticket, page]) { tab.webview._receive({ type: 'openChat' }); await settle(); }
  assert.deepStrictEqual(specs.map((s) => s.key), [`jira:${NEEDS_KEY}`, 'confluence:1001', `jira:${NEEDS_KEY}`, 'confluence:1001']);
  assert.deepStrictEqual(specs.slice(0, 2), specs.slice(2), "the tabs' buttons, in the same words");
});

test("the chat of a page that isn't in the tree goes by its row's title and its space's name, and with Confluence off by its title (note 224)", async (t) => {
  const specs = chats(t), ops = { id: '2002', key: 'OPS', name: 'Operations', type: 'global' };
  const about = { key: 'confluence:77', name: 'Plan', about: 'This chat is about the Confluence page Plan (page id 77).' };
  const h = start({ confluence: true, world: { spaces: [DEMO_SPACE, ops] } }); await settle(80);
  await askRow(h, 'recent:77', { id: '77', title: 'Plan', space: 'OPS' });
  const off = start(); await settle();
  await askRow(off, 'needs:77', { id: '77', title: 'Plan' });
  assert.deepStrictEqual(specs, [{ ...about, tooltip: 'Plan · Operations' }, { ...about, tooltip: 'Plan' }]);
});

test("a secret in a row's words is hidden from its chat (note 224)", async (t) => {
  const key = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join(''), specs = chats(t), h = start(); await settle();
  await askRow(h, 'tree:DEMO-2', { key: 'DEMO-2', summary: `Change ${key}` });
  await askRow(h, 'recent:77', { id: '77', title: `About ${key}` });
  assert.deepStrictEqual(specs.map((s) => s.key), ['jira:DEMO-2', 'confluence:77']);
  assert.ok(!JSON.stringify(specs).includes(key));
});

test('what a click on that button has to say goes under its row (note 224)', async (t) => {
  let answer = { result: 'elsewhere', window: 'acme' };
  chats(t, () => answer);
  const h = start(); await settle();
  const said = () => h.view.webview.posted.filter((m) => m.type === 'claudeChatNote');
  await askRow(h, 'tree:DEMO-2', { key: 'DEMO-2', summary: 'Build it' });
  assert.deepStrictEqual(said(), [{ type: 'claudeChatNote', row: 'tree:DEMO-2', text: 'Its chat is open in the acme window.' }]);
  answer = { result: 'opened' };
  await askRow(h, 'tree:DEMO-2', { key: 'DEMO-2', summary: 'Build it' });
  assert.strictEqual(said().length, 1, 'it opened here: nothing to say');
});

test('a click on that button that names no ticket or page, or no row, opens no chat (note 224)', async (t) => {
  const specs = chats(t, () => ({ result: 'none' })), h = start({ confluence: true }); await settle(80);
  for (const item of [{}, { key: 'DEMO' }, { key: 'demo-2' }, { key: 7 }, { id: 'overview' }, { id: '' }, { id: null }]) await askRow(h, 'tree:DEMO-2', item);
  for (const item of [{ key: 'DEMO-2' }, { id: '1001' }]) await askRow(h, undefined, item);
  assert.deepStrictEqual([specs, h.view.webview.posted.filter((m) => m.type === 'claudeChatNote')], [[], []]);
});

test("the side bar is told the icon of its rows' button as its page is ready, each new one, and that the Agents part has gone (note 224)", async () => {
  const registry = new Services({ log: assert.fail }), h = start({ services: registry.forPart('jira') }); await settle();
  const told = () => h.view.webview.posted.filter((m) => m.type === 'claudeChatIcon').map(({ on, icon }) => [on, icon]);
  const ready = () => h.view.webview._receive({ type: 'ready' });
  ready();
  assert.deepStrictEqual(told(), [], 'no Agents part: no row has a button');
  const agents = offering(SPLASH);
  registry.offer('agents', 'newChatIcon', agents.value);
  agents.change(CUBE);
  ready();   // the page loaded again
  registry.withdraw('agents');
  assert.deepStrictEqual(told(), [[true, SPLASH], [true, CUBE], [true, CUBE], [false, null]]);
  registry.offer('agents', 'newChatIcon', agents.value);
  ext.deactivate(); unregister(h.context); running.length = 0;
  assert.strictEqual(agents.listening.size, 0, 'followed no more once the part has stopped');
});

test('the tree: pages with no children show as leaves once the tree has loaded, and after a branch expands', async () => {
  const h = start({ confluence: true, world: { childPages: {
    1001: [{ id: '1101', type: 'page', title: 'Has kids' }, { id: '1102', type: 'page', title: 'Leaf' }],
    1101: [{ id: '1201', type: 'page', title: 'Grandchild leaf' }, { id: '1202', type: 'folder', title: 'Folder with kids' }],
    1202: [{ id: '1301', type: 'page', title: 'Deep' }],
  } } });
  await settle();
  const r = (m) => h.view.webview._receive(m);
  r({ type: 'setSpace', key: 'DEMO' }); await settle(80);
  let conf = lastState(h.view).conf;
  assert.deepStrictEqual([conf.items['1101'].childrenLoaded, conf.items['1102'].childrenLoaded, conf.items['1102'].children], [false, true, []], 'the leaf has no twisty; the page with children keeps one');
  r({ type: 'expandPage', id: '1101' }); await settle(80);
  conf = lastState(h.view).conf;
  assert.deepStrictEqual([conf.items['1201'].childrenLoaded, conf.items['1202'].childrenLoaded], [true, false], 'the same after expanding a branch');
});

// ---- the connection's answer for Agentic Works' Connections page (note 110)
const LEE = { accountId: 'acc-lee', displayName: 'Lee Acme', emailAddress: 'lee@acme.example' };
const ACME = 'https://acme.atlassian.net';
const connKey = () => ui.executed.filter((c) => c[0] === 'setContext' && c[1] === 'jay.connection').map((c) => c[2]);
const ask = async (opts) => (await ui.commands['jay.connectionState'](opts)).rows[0];
const startLee = (o = {}) => start({ ...o, world: { me: LEE, ...o.world }, config: { 'jira.site': ACME, ...o.config } });

test('connectionState answers connected, with the account and site', async () => {
  startLee(); await settle();
  const answer = await ui.commands['jay.connectionState']();
  assert.strictEqual(answer.rows.length, 1);
  const row = answer.rows[0];
  assert.deepStrictEqual(Object.keys(row).sort(), ['asOf', 'id', 'since', 'state', 'who']);
  assert.deepStrictEqual([row.id, row.state, row.who], ['jira', 'connected', 'lee@acme.example on acme.atlassian.net']);
  assert.strictEqual(typeof row.since, 'number');
  assert.strictEqual(typeof row.asOf, 'number');
});

test('connectionState: signed out says why, and after Sign Out says it was the view', async () => {
  startLee({ signedOut: true }); await settle();
  const row = await ask();
  assert.deepStrictEqual([row.state, row.reason], ['signedOut', 'Sign in to Jira']);
  assert.strictEqual(row.stopped, 'The Jira and Confluence views, and the tickets and pages open in tabs.');
  assert.strictEqual(row.who, undefined);
  ext.deactivate(); running.length = 0;
  startLee(); await settle();
  await ui.commands['jay.signOut'](); await settle();
  const out = await ask();
  assert.deepStrictEqual([out.state, out.reason], ['signedOut', 'Signed out from the Jira view.']);
});

test('connectionState: a rejected token answers signedOut with the view\'s text', async () => {
  startLee({ world: { reject: true } }); await settle();
  const row = await ask();
  assert.strictEqual(row.state, 'signedOut');
  assert.strictEqual(row.reason, lastState(running[0].view).error);
  assert.ok(row.reason);
});

test('connectionState: offline, then back', async () => {
  const h = startLee(); await settle();
  h.world.offline = true;
  h.clock.t += 1000;
  await ui.commands['jay.refresh'](); await settle();
  const off = await ask();
  assert.deepStrictEqual([off.state, off.reason, typeof off.since], ['offline', 'Offline, retrying', 'number']);
  assert.strictEqual(off.stopped, 'The Jira and Confluence views, and the tickets and pages open in tabs.');
  delete h.world.offline;
  h.clock.t += 1000;
  h.timers.fire(); await settle();
  const back = await ask();
  assert.strictEqual(back.state, 'connected');
  assert.ok(back.since > off.since, 'since is when the new state began');
});

test('connectionState: throttling answers throttled', async () => {
  const h = startLee({ world: { fail: (p) => (p === '/rest/api/3/search/jql' ? new Response('{}', { status: 429 }) : undefined) } });
  await settle();
  const row = await ask();
  assert.deepStrictEqual([row.state, row.reason], ['throttled', 'Jira is throttling, retrying']);
  assert.strictEqual(h.api.state.running, true);
});

test("connectionState: Confluence's note rides along as notes", async () => {
  startLee({ confluence: true, world: { wikiFail: (p) => (p === '/api/v2/spaces' ? new Response('{}', { status: 403 }) : null) } });
  await settle();
  const row = await ask();
  assert.strictEqual(row.state, 'connected');
  assert.deepStrictEqual(row.notes, ["Confluence isn't available with this sign-in"]);
});

test('jay.connection rises when the answer changes, and only then', async () => {
  const h = startLee(); await settle();
  h.clock.t += 1000;
  ui.executed.length = 0;
  await ask(); await ask(); await settle();
  assert.deepStrictEqual(connKey(), [], 'asking changes nothing');
  await ui.commands['jay.refresh'](); await settle();
  assert.strictEqual(connKey().length, 1, 'a good poll moved asOf: one rise');
  assert.strictEqual(typeof connKey()[0], 'number');
  await ask(); await settle();
  assert.strictEqual(connKey().length, 1, 'an unchanged answer: no rise');
  h.clock.t += 1000; await ui.commands['jay.refresh'](); await settle();
  const k = connKey();
  assert.strictEqual(k.length, 2);
  assert.ok(k[1] > k[0], 'the number rises');
});

test('connectionState fresh asks Jira once with myself, and waits for it', async () => {
  const g = gate();
  const h = startLee({ world: { hold: {} } }); await settle();
  const me = () => h.fetch.calls.filter((c) => c.url.endsWith('/rest/api/3/myself')).length;
  const before = me();
  h.world.hold['/rest/api/3/myself'] = g.p;
  let answered = false;
  const asked = ask({ fresh: true }).then((r) => { answered = true; return r; });
  await settle();
  assert.strictEqual(me(), before + 1, 'one request to Jira');
  assert.strictEqual(answered, false, 'waited for');
  g.release();
  const row = await asked;
  assert.strictEqual(me(), before + 1);
  assert.strictEqual(row.state, 'connected');
});

test("connectionState fresh: the last sign-in refused once he has signed in again isn't an answer from Jira to this one", async () => {
  const late = late401((p) => p === '/rest/api/3/myself'), h = startLee({ world: { fail: late.fail } }); await settle();
  const { asOf } = await ask();
  late.on = true; const asked = ask({ fresh: true }); await settle();
  assert.strictEqual(late.on, false, 'asked');
  const held = gate(); h.world.hold = { '/rest/api/3/myself': held.p }; h.clock.t += 1000;
  ui.setConfig('jira.site', ACME); await settle();   // signs in again, and Jira hasn't answered that yet
  late.come();
  assert.strictEqual((await asked).asOf, asOf);
  held.release(); await settle();
  assert.strictEqual((await ask()).asOf, asOf + 1000, 'it has now');
});

test('connectionState fresh: refused, he is signed out; not reached, Jira is offline', async () => {
  for (const [end, state] of [[() => new Response('{}', { status: 401 }), 'signedOut'], [() => { throw new TypeError('fetch failed'); }, 'offline']]) {
    const h = startLee(); await settle();
    h.world.fail = (p) => (p === '/rest/api/3/myself' ? end() : undefined);
    assert.strictEqual((await ask({ fresh: true })).state, state);
    ext.deactivate(); running.length = 0;
  }
});

test("connectionState fresh gives up after 8 s, below the root's 10 s", async (tt) => {
  const g = gate();
  const h = startLee(); await settle();
  h.world.hold = { '/rest/api/3/myself': g.p };
  const realSet = global.setTimeout; const waits = [];
  global.setTimeout = (fn, ms, ...a) => { waits.push(ms); return realSet(fn, ms === 8000 ? 0 : ms, ...a); };
  tt.after(() => { global.setTimeout = realSet; g.release(); });
  const row = await ask({ fresh: true });
  global.setTimeout = realSet;
  assert.ok(waits.includes(8000), 'an 8 s limit');
  assert.strictEqual(row.state, 'connected');
});

test("after the view's Sign Out, fresh asks nothing and stays signed out", async () => {
  const h = startLee(); await settle();
  await ui.commands['jay.signOut'](); await settle();
  const n = h.fetch.calls.length;
  const row = await ask({ fresh: true });
  assert.deepStrictEqual([row.state, row.reason], ['signedOut', 'Signed out from the Jira view.']);
  assert.strictEqual(h.fetch.calls.length, n, 'nothing asked');
  assert.strictEqual((await ask({ fresh: true })).state, 'signedOut');
});

test("jay.refresh { signIn: true } (the Connections page's Sign In) clears a Sign Out made in the view, so the token file brings Jira back; a plain refresh keeps it", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-tfo-'));
  const file = tokenFile(home, EXPIRED());
  const h = start({ home, config: { 'jira.signIn.tokenFile': file } });
  await settle();
  assert.strictEqual(lastState(h.view).error, 'Sign in again with the tool that writes the token file');
  await ui.commands['jay.signOut'](); await settle();
  assert.strictEqual((await ask()).reason, 'Signed out from the Jira view.');
  // the view's own Refresh, then the tool writes a good file: the Sign Out stands
  await ui.commands['jay.refresh'](); await settle();
  rewrite(file, JWT({ sub: 'fresh' }));
  ui.watchers.at(-1).changed.fire({}); h.timers.fire(); await settle();
  assert.deepStrictEqual([(await ask()).reason, lastState(h.view).signedIn, h.gs.get('jay.signedOut')], ['Signed out from the Jira view.', false, true], 'a plain refresh keeps the Sign Out');
  // the page's Sign In, before the tool has written a good file: the Sign Out goes, and the file is heeded again
  rewrite(file, EXPIRED(), 10000);
  await ui.commands['jay.refresh']({ signIn: true }); await settle();
  const row = await ask();
  assert.deepStrictEqual([row.state, row.reason, h.gs.get('jay.signedOut')], ['signedOut', 'Sign in again with the tool that writes the token file', undefined], "the file's word, not the view's Sign Out");
  assert.deepStrictEqual(h.timers.delays(), [30000], 'the file is checked again');
  rewrite(file, JWT({ sub: 'fresh' }), 15000);
  ui.watchers.at(-1).changed.fire({}); await settle();
  assert.deepStrictEqual([lastState(h.view).signedIn, (await ask()).state], [true, 'connected'], 'the tool wrote its file: Jira is back');
});

test('a plain ask with an old asOf kicks the pollers without waiting', async () => {
  const h = startLee(); await settle();
  const polls = () => h.fetch.calls.filter((c) => c.url.endsWith('/search/jql')).length;
  const before = polls();
  await ask(); await settle();
  assert.strictEqual(polls(), before, 'a recent asOf: no poll');
  h.clock.t += 61000;
  const g = gate();
  h.world.gate = g.p;
  const row = await ask(); await settle();
  assert.ok(polls() > before, 'a poll was kicked');
  assert.strictEqual(row.state, 'connected', 'and the answer did not wait for it');
  g.release();
});

test('the connection answer holds no token', async () => {
  startLee(); await settle();
  const text = JSON.stringify(await ui.commands['jay.connectionState']({ fresh: true }));
  assert.ok(!text.includes('tok-api'), 'no token');
});

// ---- the Connections page (note 110): the views link to it
const ROOT = ['agenticWorks.connections'];
const rootThere = (cmds = ROOT) => { ui.extraCommands = cmds; ui.fireExtensionsChange(); };
test.afterEach(() => { ui.extraCommands = []; ui.fireExtensionsChange(); });

test('the view knows whether the root has a Connections page', async () => {
  rootThere();
  const h = startLee(); await settle();
  assert.strictEqual(lastState(h.view).connections, true);
  ui.extraCommands = []; ui.fireExtensionsChange(); await settle();
  assert.strictEqual(lastState(h.view).connections, false, 'cleared when extensions change');
});

test("the view's connections message opens the page at the Jira row", async () => {
  rootThere();
  const h = startLee(); await settle();
  ui.executed.length = 0;
  h.view.webview._receive({ type: 'connections' });
  await settle();
  assert.deepStrictEqual(ui.executed, [['agenticWorks.connections', { row: 'jira' }]]);
});

// ---- recent items in the search boxes
const recentReplies = (h, type) => h.view.webview.posted.filter((m) => m.type === type);

test('recent tickets: the issueHistory JQL, 10 at most, with the time from lastViewed', async () => {
  const hits = Array.from({ length: 12 }, (_, i) => raw(`OTH-${i + 1}`, { summary: `Seen ${i + 1}`, lastViewed: i === 0 ? '2027-01-15T11:00:00.000+0000' : undefined }));
  const h = start({ world: { recent: hits } });
  await settle();
  h.view.webview._receive({ type: 'recent', id: 4 });
  await settle();
  const call = h.fetch.calls.filter((c) => c.jql && c.jql.startsWith('issuekey in issueHistory()')).at(-1);
  assert.strictEqual(call.jql, 'issuekey in issueHistory() ORDER BY lastViewed DESC');
  assert.ok(call.fields.includes('lastViewed') && !call.fields.includes('issuetype'));
  assert.strictEqual(call.max, 10);
  const [r] = recentReplies(h, 'recentResults');
  assert.strictEqual(r.id, 4); assert.strictEqual(r.fallback, undefined);
  assert.strictEqual(r.items.length, 10);
  assert.deepStrictEqual(r.items[0], { key: 'OTH-1', summary: 'Seen 1', at: Date.parse('2027-01-15T11:00:00.000+0000') });
  assert.strictEqual(r.items[1].at, null, 'no lastViewed in the answer: no time');
});

test('recent tickets: when Jira cannot be read, the tickets opened in VS Code are listed, newest first', async () => {
  const h = start();
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' });
  ui.panels.at(-1).webview._receive({ type: 'ready' });
  await settle();
  h.world.fail = (p, init) => (p === '/rest/api/3/search/jql' && /issueHistory/.test(JSON.parse(init.body).jql) ? new Response('{}', { status: 400 }) : null);
  h.view.webview._receive({ type: 'recent', id: 5 });
  await settle();
  const r = recentReplies(h, 'recentResults').at(-1);
  assert.strictEqual(r.id, 5); assert.strictEqual(r.fallback, true);
  assert.deepStrictEqual(r.items.map((i) => i.key), ['DEMO-1']);
  assert.ok(Number.isFinite(r.items[0].at));
  h.view.webview._receive({ type: 'recent', id: 'x' }); await settle();
  assert.strictEqual(recentReplies(h, 'recentResults').length, 1, 'a bad id: no reply');
});

test('recent pages: the recentlyViewedContent CQL, in the order returned; a failure falls back to an empty list', async () => {
  const h = start({ confluence: true, world: { recentPages: [chit('7001', { title: 'Newest' }), chit('7002')] } });
  await settle();
  h.view.webview._receive({ type: 'confRecent', id: 3 }); await settle();
  const call = wikiCalls(h).filter((c) => c.url.includes('/rest/api/search') && /^id in/.test(cqlOf(c))).at(-1);
  assert.strictEqual(cqlOf(call), 'id in recentlyViewedContent(10) AND type = page');
  assert.strictEqual(new URL(call.url).searchParams.get('limit'), '10');
  const [r] = recentReplies(h, 'confRecentResults');
  assert.deepStrictEqual(r, { type: 'confRecentResults', id: 3, items: [{ id: '7001', title: 'Newest', spaceKey: 'DEMO', at: null }, { id: '7002', title: 'Page 7002', spaceKey: 'DEMO', at: null }] });
  h.world.wikiFail = (p) => (p === '/rest/api/search' ? new Response('{}', { status: 400 }) : null);
  h.view.webview._receive({ type: 'confRecent', id: 4 }); await settle();
  assert.deepStrictEqual(recentReplies(h, 'confRecentResults').at(-1), { type: 'confRecentResults', id: 4, items: [], fallback: true });
});

// ---- Needs you (note 621): the hidden badge view, its pollers, and what the tabs and the sidebar do to it
const NEEDS_AT = '2027-01-15T11:30:00.000+0000';   // half an hour before the clock's start
const NEEDS_KEY = 'ACME-412';
const mentionsMe = docOf([{ type: 'text', text: 'can you check ' }, { type: 'mention', attrs: { id: ME.accountId, text: '@Ann' } }]);
/** A ticket outside the tree whose comment by Bo mentions Ann: the comment search finds it. */
const needsWorld = (o = {}) => Object.assign({
  issues: [raw(NEEDS_KEY, { assignee: OTHER, summary: 'Rotate the deploy keys' })], needsHits: [NEEDS_KEY],
  comments: { [NEEDS_KEY]: [{ id: '9001', author: OTHER, created: NEEDS_AT, updated: NEEDS_AT, body: mentionsMe }] },
}, o);
const needsBadge = () => ui.treeViews['jay.badge'].badge;
const needsOf = (h) => lastState(h.view).needs;
const needsFiles = (h) => { try { return fs.readdirSync(h.needsDir).filter((n) => n.endsWith('.json')).sort(); } catch (_) { return []; } };
/** Stands in for the Jira writer: every write answers `result()`; the writes are recorded. */
function stubWriter(h, result = () => ({ ok: true, value: null })) {
  const calls = [];
  const w = { pending: () => false };
  for (const k of ['saveText', 'addComment', 'editComment', 'setField', 'transition']) w[k] = async (...a) => { calls.push([k, ...a]); return result(k); };
  h.api.state.writer = w;
  return calls;
}
/** Opens the ticket's tab from the sidebar and waits for it to load. */
async function openTicketTab(h, key) {
  h.view.webview._receive({ type: 'open', key });
  const panel = ui.panels.filter((p) => keyOf(p) === key).at(-1);
  panel.webview._receive({ type: 'ready' }); await settle();
  return panel;
}
// a page whose footer comment by Bo mentions Ann; Confluence's search finds the comment
const pageComment = (id, authorId, body) => ({ id, version: { number: 1, authorId, createdAt: '2027-01-15T11:30:00.000Z' }, body: { atlas_doc_format: { value: JSON.stringify(body) } } });
const confNeedsWorld = () => ({
  mentionHits: [chit('5001', { type: 'comment', title: 'Re: Demo Home', container: '1001' })],
  wikiPages: Object.assign({}, WIKI_PAGE.wikiPages, {
    '/api/v2/pages/1001/footer-comments': { results: [pageComment('5001', OTHER.accountId, mentionsMe)], _links: {} },
    '/api/v2/footer-comments/5001/children': { results: [], _links: {} },
    '/api/v2/users-bulk': { results: [{ accountId: OTHER.accountId, displayName: OTHER.displayName, accountType: 'atlassian' }] },
    '/api/v2/pages': { results: [{ id: '1001', title: 'Demo Home' }] },
  }),
});

test('Needs you: the badge is the hidden view\'s and counts Needs you; the sidebar view carries none', async () => {
  const h = start({ world: needsWorld() });
  await settle(80);
  assert.deepStrictEqual(needsBadge(), { value: 1, tooltip: '1 needs you: ACME-412' });
  assert.strictEqual(h.view.shownBadge, 0, 'the webview view: no badge');
  const n = needsOf(h);
  assert.strictEqual(n.count, 1); assert.strictEqual(n.checked, true); assert.strictEqual(n.signedIn, true);
  assert.deepStrictEqual(n.rows.map((r) => [r.key, r.why, r.by, r.text]), [['jira:ACME-412', 'mention', 'Bo Sample', 'can you check @Ann']]);
  assert.deepStrictEqual(keysOf(lastState(h.view)), ['DEMO-1'], 'the rest of the state stays');
  // both pollers run, at 2 and 15 minutes
  assert.ok(h.timers.delays().includes(120000) && h.timers.delays().includes(900000));
  assert.ok(h.fetch.calls.some((c) => c.url.includes(`/issue/${NEEDS_KEY}/changelog`)), 'the ticket was judged');
  assert.ok(needsFiles(h).length >= 3, 'the folder holds account.json, start.json and the record');
});

test('Needs you: a secret in the comment that mentions him is hidden in the row and in the record', async () => {
  const key = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join(''), short = '[secret ' + 'hidden: AWS access key]';
  const body = docOf([{ type: 'text', text: `the key is ${key} ` }, { type: 'mention', attrs: { id: ME.accountId, text: '@Ann' } }]);
  const h = start({ world: needsWorld({ comments: { [NEEDS_KEY]: [{ id: '9001', author: OTHER, created: NEEDS_AT, updated: NEEDS_AT, body }] } }) });
  await settle(80);
  assert.strictEqual(needsOf(h).rows[0].text, `the key is ${short} @Ann`);
  const kept = needsFiles(h).map((n) => fs.readFileSync(path.join(h.needsDir, n), 'utf8')).join('\n');
  assert.ok(!kept.includes(key) && kept.includes(short), kept);
});

test('Assign to me in the tab of a ticket gives it to whoever is signed in', async () => {
  const h = start({ world: { epics: { DEMO: [raw('DEMO-1', { epic: true, assignee: OTHER })] } } });
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' }); await settle();
  const tab = ui.panels.at(-1).webview;
  tab._receive({ type: 'ready' }); await settle(80);
  tab._receive({ type: 'assignMe' }); await settle(80);
  const sent = h.fetch.calls.filter((c) => c.method === 'PUT').map((c) => [new URL(c.url).pathname, c.fields]);
  assert.deepStrictEqual(sent, [['/rest/api/3/issue/DEMO-1', { assignee: { accountId: ME.accountId } }]]);
});

test('a chat opened from the tab of a ticket or a page: a secret in the title is hidden in its name and in its first words', async (t) => {
  const key = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join(''), short = '[secret ' + 'hidden: AWS access key]', specs = [];
  const h = start({ confluence: true, world: structuredClone(WIKI_PAGE) });
  t.after(() => { delete ui.commands['perch.openItemChat']; });
  ui.commands['perch.openItemChat'] = (spec) => { specs.push(spec); return { result: 'opened' }; };
  h.world.epics.DEMO = [raw('DEMO-1', { epic: true, summary: `Change ${key}` })];
  h.world.wikiPages['/api/v2/pages/1001'].title = `About ${key}`;
  await settle();
  h.view.webview._receive({ type: 'open', key: 'DEMO-1' }); await ui.commands['jay.openPage'](PAGE_URL);
  for (const p of ui.panels) p.webview._receive({ type: 'ready' });
  await settle(80);
  for (const p of ui.panels) p.webview._receive({ type: 'openChat' });
  await settle();
  assert.deepStrictEqual(specs.map((s) => [s.key, s.about]), [['jira:DEMO-1', `This chat is about DEMO-1 Change ${short}.`],
    ['confluence:1001', `This chat is about the Confluence page About ${short} (page id 1001).`]]);
  assert.ok(!JSON.stringify(specs).includes(key));
});

test('Needs you: a description search the site refuses is said in the output, once, and the other searches go on', async () => {
  const refused = (p, init) => (p === '/rest/api/3/search/jql' && /^description ~ /.test(JSON.parse(init.body).jql)
    ? new Response('{}', { status: 400 }) : null);
  const h = start({ world: needsWorld({ fail: refused }) });
  await settle(80);
  h.timers.fire(); await settle(80);
  assert.strictEqual(h.fetch.calls.filter((c) => /^comment ~ /.test(c.jql)).length, 2, 'the check was made again');
  const said = 'Needs you: the site refused the description search (400); it is skipped for this session';
  assert.strictEqual(ui.out.filter((l) => l.includes(said)).length, 1);
  assert.strictEqual(needsOf(h).count, 1);
});

test('Needs you: while the part is still starting with a sign-in it remembers, the page has the section signed in', async () => {
  const sec = secrets();
  sec.get = () => new Promise(() => {});   // the editor's secrets never answer: the start stays where it is
  const h = start({ secrets: sec });
  h.view.webview._receive({ type: 'ready' }); await settle();
  assert.strictEqual(h.fetch.calls.length, 0, 'still starting');
  assert.strictEqual(needsOf(h).signedIn, true);
});

test('Needs you: the badge shows from the folder at start, before the sidebar opens, for the account last signed in', async () => {
  const gs = memento();
  const h = start({ gs, world: needsWorld() });
  await settle(80);
  assert.strictEqual(needsBadge().value, 1);
  ext.deactivate(); running.length = 0;
  ui.treeViews['jay.badge'] = null;
  // myself never answers: only the folder and the remembered sign-in can show it
  const never = new Promise(() => {});
  start({ gs, home: h.home, configDir: h.configDir, noSidebar: true, world: needsWorld({ hold: { '/rest/api/3/myself': never } }) });
  assert.deepStrictEqual(needsBadge(), { value: 1, tooltip: '1 needs you: ACME-412' }, 'at activation');
  await settle();
  assert.deepStrictEqual(needsBadge(), { value: 1, tooltip: '1 needs you: ACME-412' }, 'and once the sign-in is remembered');
  ext.deactivate(); running.length = 0;
  // the folder is another account's than the one last signed in: nothing shows
  gs.update('jay.lastSession', { ...gs.get('jay.lastSession'), accountId: 'acc-someone-else' });
  start({ gs, home: h.home, configDir: h.configDir, noSidebar: true, world: needsWorld({ hold: { '/rest/api/3/myself': never } }) });
  assert.strictEqual(needsBadge().value, 0);
});

test("Needs you: the tree's mention no longer adds to the badge; the pulse still shows", async () => {
  const h = start();
  await settle();
  h.clock.t += 120000;
  const at = new Date(h.clock.t - 30000).toISOString();
  h.world.updated = [raw('DEMO-2', { parent: 'DEMO-1', assignee: OTHER, updated: at })];
  h.world.comments = { 'DEMO-2': [{ id: '1', author: OTHER, created: at, updated: at, body: mentionsMe }] };
  await ui.commands['jay.refresh']();
  await settle(80);
  assert.strictEqual(lastState(h.view).events['DEMO-2'].mention, true, 'the pulse');
  assert.strictEqual(h.view.shownBadge, 0, 'the webview view: no badge');
  // the tree's read of DEMO-2 is judged by Needs you too
  assert.deepStrictEqual(needsOf(h).rows.map((r) => r.key), ['jira:DEMO-2']);
  assert.deepStrictEqual(needsBadge(), { value: 1, tooltip: '1 needs you: DEMO-2' });
});

test('Needs you: a comment from a ticket tab takes its row out at once; a failed one does not', async () => {
  const h = start({ world: needsWorld() });
  await settle(80);
  assert.strictEqual(needsOf(h).count, 1);
  const panel = await openTicketTab(h, NEEDS_KEY);
  let ok = false;
  const calls = stubWriter(h, () => (ok ? { ok: true, value: null } : { ok: false, kind: 'failed', message: 'Offline' }));
  panel.webview._receive({ type: 'comment', adf: docOf([{ type: 'text', text: 'on it' }]) }); await settle();
  assert.deepStrictEqual(calls.map((c) => c.slice(0, 2)), [['addComment', NEEDS_KEY]]);
  assert.strictEqual(needsOf(h).count, 1, 'a failed write answers nothing');
  ok = true;
  panel.webview._receive({ type: 'comment', adf: docOf([{ type: 'text', text: 'on it' }]) }); await settle();
  assert.strictEqual(needsOf(h).count, 0);
  assert.deepStrictEqual(needsBadge(), { value: 0, tooltip: '' });
});

test('Needs you: a transition from a ticket tab answers an assignment', async () => {
  const KEY = 'ACME-413';
  const h = start({ world: {
    mine: [raw(KEY, { assignee: ME })], issues: [raw(KEY, { assignee: ME })],
    changelog: { [KEY]: [{ id: 'h1', author: OTHER, created: NEEDS_AT, items: [{ field: 'assignee', from: null, to: ME.accountId }] }] },
  } });
  await settle(80);
  assert.deepStrictEqual(needsOf(h).rows.map((r) => [r.key, r.why]), [['jira:ACME-413', 'assigned']]);
  const panel = await openTicketTab(h, KEY);
  const calls = stubWriter(h);
  panel.webview._receive({ type: 'transition', id: '31' }); await settle();
  assert.deepStrictEqual(calls.map((c) => c.slice(0, 2)), [['transition', KEY]]);
  assert.strictEqual(needsOf(h).count, 0);
});

test('Needs you: needsOpen opens the ticket; needsClear clears', async () => {
  const h = start({ world: needsWorld() });
  await settle(80);
  h.view.webview._receive({ type: 'needsOpen', key: 'jira:ACME-412' }); await settle();
  assert.ok(ui.panels.some((p) => p.viewType === 'jay.ticket' && keyOf(p) === NEEDS_KEY), 'its ticket tab');
  assert.strictEqual(needsOf(h).count, 1, 'opening answers nothing');
  const kept = () => needsFiles(h).map((n) => fs.readFileSync(path.join(h.needsDir, n), 'utf8'));
  const before = kept();
  for (const at of [undefined, null, 5, '', 'soon']) h.view.webview._receive({ type: 'needsClear', key: 'jira:ACME-412', at });
  h.view.webview._receive({ type: 'needsClear', key: 'ACME-412', at: NEEDS_AT }); await settle();
  assert.strictEqual(needsOf(h).count, 1);
  assert.deepStrictEqual(kept(), before, 'nothing is written without a key and the time its row showed');
  clearRow(h, 'jira:ACME-412'); await settle();
  assert.strictEqual(needsOf(h).count, 0);
  assert.strictEqual(needsBadge().value, 0);
});

test("Needs you: a page row opens the page at its comment; a page tab's comment answers it", async () => {
  const h = start({ confluence: true, world: confNeedsWorld() });
  await settle(120);
  assert.deepStrictEqual(needsOf(h).rows.map((r) => [r.key, r.why, r.commentId]), [['conf:1001', 'mention', '5001']]);
  assert.deepStrictEqual(needsBadge(), { value: 1, tooltip: '1 needs you: Demo Home' });
  h.view.webview._receive({ type: 'needsOpen', key: 'conf:1001' }); await settle();
  const panel = ui.panels.filter((p) => p.viewType === 'jay.page').at(-1);
  assert.ok(panel, 'its page tab');
  panel.webview._receive({ type: 'ready' }); await settle();
  assert.ok(panel.webview.posted.some((m) => m.type === 'scrollTo' && m.commentId === '5001'), 'at its comment');
  assert.strictEqual(needsOf(h).count, 1);
  h.api.state.conf.writer = { pending: () => false, addComment: async () => ({ ok: true, value: {} }) };
  panel.webview._receive({ type: 'comment', adf: docOf([{ type: 'text', text: 'done' }]) }); await settle();
  assert.strictEqual(needsOf(h).count, 0);
  assert.strictEqual(needsBadge().value, 0);
});

test("Needs you: a page tab's reply answers a page's row", async () => {
  const h = start({ confluence: true, world: confNeedsWorld() });
  await settle(120);
  assert.strictEqual(needsOf(h).count, 1);
  assert.strictEqual(await ui.commands['jay.openPage'](PAGE_URL), true);
  const panel = ui.panels.filter((p) => p.viewType === 'jay.page').at(-1);
  panel.webview._receive({ type: 'ready' }); await settle();
  const calls = [];
  h.api.state.conf.writer = { pending: () => false, reply: async (...a) => { calls.push(a); return { ok: true, value: {} }; } };
  panel.webview._receive({ type: 'reply', parentId: '5001', kind: 'footer', adf: docOf([{ type: 'text', text: 'done' }]) }); await settle();
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(needsOf(h).count, 0);
});

test('Needs you: Sign Out empties the folder and clears the badge', async () => {
  const h = start({ world: needsWorld() });
  await settle(80);
  assert.ok(needsFiles(h).length > 0);
  await ui.commands['jay.signOut']();
  await settle();
  assert.deepStrictEqual(needsFiles(h), []);
  assert.strictEqual(needsBadge().value, 0);
  assert.strictEqual(needsOf(h).signedIn, false);
});

test('Needs you: a lost sign-in keeps the folder and clears the badge', async () => {
  const h = start({ world: needsWorld() });
  await settle(80);
  const files = needsFiles(h);
  h.world.reject = true;
  await ui.commands['jay.refresh']();
  await settle(80);
  assert.strictEqual(h.api.state.running, false, 'signed out by the 401');
  assert.strictEqual(needsBadge().value, 0);
  assert.deepStrictEqual(needsOf(h).rows, []);
  assert.deepStrictEqual(needsFiles(h), files, 'the records stay, for when the sign-in is back');
});

test('Needs you: jira.confluence.enabled false hides page rows at once', async () => {
  const h = start({ confluence: true, world: confNeedsWorld() });
  await settle(120);
  assert.strictEqual(needsBadge().value, 1);
  ui.setConfig('jira.confluence.enabled', false);
  assert.strictEqual(needsBadge().value, 0, 'at once');
  assert.deepStrictEqual(needsOf(h).rows, []);
  ui.setConfig('jira.confluence.enabled', true);
  assert.strictEqual(needsBadge().value, 1, 'back with the setting');
});

const needsKeys = (h) => needsFiles(h).map((n) => JSON.parse(fs.readFileSync(path.join(h.needsDir, n), 'utf8'))).filter((r) => r && typeof r.key === 'string').map((r) => r.key).sort();
const needsAccount = (h) => { try { return JSON.parse(fs.readFileSync(path.join(h.needsDir, 'account.json'), 'utf8')).id; } catch (_) { return null; } };
const polledWritten = (h) => fs.existsSync(path.join(h.needsDir, 'read.json'));

const polledOf = (h) => JSON.parse(fs.readFileSync(path.join(h.needsDir, 'read.json'), 'utf8'));
const probeFails = (p) => (p === '/api/v2/spaces' ? new Response('{}', { status: 500 }) : null);

test("Needs you: a Confluence probe that keeps failing (500) still lets Jira land its rows; only Jira's since moves", async () => {
  const h = start({ confluence: true, world: needsWorld({ wikiFail: probeFails }) });
  await settle(120);
  assert.strictEqual(h.api.state.conf.available, null, 'still probing');
  assert.deepStrictEqual(needsOf(h).rows.map((r) => r.key), ['jira:ACME-412']);
  assert.deepStrictEqual(needsBadge(), { value: 1, tooltip: '1 needs you: ACME-412' });
  assert.ok(polledWritten(h));
  assert.strictEqual(typeof polledOf(h).at, 'number', "Jira's since moves");
  assert.strictEqual(polledOf(h).confAt, null, "Confluence's waits for a poll that read it");
  // the probe answers: the poll runs again at once, with Confluence, and moves Confluence's
  delete h.world.wikiFail;
  h.timers.fire(); await settle(120);
  assert.strictEqual(h.api.state.conf.available, true);
  assert.strictEqual(typeof polledOf(h).confAt, 'number');
});

test('Needs you: a failing Confluence probe with nothing to show still ends "Checking…"', async () => {
  const h = start({ confluence: true, world: needsWorld({ needsHits: [], wikiFail: probeFails }) });
  await settle(120);
  assert.strictEqual(h.api.state.conf.available, null, 'still probing');
  assert.deepStrictEqual(needsFiles(h).filter((n) => n !== 'account.json' && n !== 'start.json' && n !== 'read.json'), [], 'no record');
  assert.strictEqual(needsOf(h).checked, true);
});

test('Needs you: editing a comment from a ticket tab is no answer to a mention', async () => {
  const MINE = { id: '9000', author: ME, created: '2027-01-15T11:00:00.000+0000', updated: '2027-01-15T11:00:00.000+0000', body: docOf([{ type: 'text', text: 'earlier' }]) };
  const h = start({ world: needsWorld({ comments: { [NEEDS_KEY]: [MINE, needsWorld().comments[NEEDS_KEY][0]] } }) });
  await settle(80);
  assert.deepStrictEqual(needsOf(h).rows.map((r) => [r.key, r.why]), [['jira:ACME-412', 'mention']]);
  const panel = await openTicketTab(h, NEEDS_KEY);
  const calls = stubWriter(h);
  panel.webview._receive({ type: 'editComment', id: '9000', adf: docOf([{ type: 'text', text: 'earlier, edited' }]), base: null }); await settle();
  assert.deepStrictEqual(calls.map((c) => c.slice(0, 2)), [['editComment', NEEDS_KEY]]);
  assert.strictEqual(needsOf(h).count, 1, 'an edit is no answer to a mention');
});

test('Needs you: editing a comment from a ticket tab is a move: it answers an assignment', async () => {
  // his comment from before the assignment, edited after it
  const MINE = { id: '9000', author: ME, created: '2027-01-15T11:00:00.000+0000', updated: '2027-01-15T11:00:00.000+0000', body: docOf([{ type: 'text', text: 'earlier' }]) };
  const KEY = 'ACME-413';
  const g = start({ world: {
    mine: [raw(KEY, { assignee: ME })], issues: [raw(KEY, { assignee: ME })], comments: { [KEY]: [MINE] },
    changelog: { [KEY]: [{ id: 'h1', author: OTHER, created: NEEDS_AT, items: [{ field: 'assignee', from: null, to: ME.accountId }] }] },
  } });
  await settle(80);
  assert.deepStrictEqual(needsOf(g).rows.map((r) => [r.key, r.why]), [['jira:ACME-413', 'assigned']]);
  const tab = await openTicketTab(g, KEY);
  const calls = stubWriter(g);
  tab.webview._receive({ type: 'editComment', id: '9000', adf: docOf([{ type: 'text', text: 'x' }]), base: null }); await settle();
  assert.deepStrictEqual(calls.map((c) => c.slice(0, 2)), [['editComment', KEY]]);
  assert.strictEqual(needsOf(g).count, 0);
});

test("Needs you: editing a comment from a page tab doesn't answer the page's row", async () => {
  const h = start({ confluence: true, world: confNeedsWorld() });
  await settle(120);
  assert.strictEqual(needsOf(h).count, 1);
  assert.strictEqual(await ui.commands['jay.openPage'](PAGE_URL), true);
  const panel = ui.panels.filter((p) => p.viewType === 'jay.page').at(-1);
  panel.webview._receive({ type: 'ready' }); await settle();
  const calls = [];
  h.api.state.conf.writer = { pending: () => false, editComment: async (...a) => { calls.push(a); return { ok: true, value: {} }; } };
  panel.webview._receive({ type: 'editComment', id: '5001', kind: 'footer', adf: docOf([{ type: 'text', text: 'x' }]), base: 1, loaded: mentionsMe }); await settle();
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(needsOf(h).count, 1);
});

test("Needs you: the open tabs' poll feeds Needs you what it reads of a ticket's comments", async () => {
  const h = start({ world: needsWorld({ needsHits: [], comments: {} }) });
  await settle(80);
  assert.strictEqual(needsOf(h).count, 0);
  await openTicketTab(h, NEEDS_KEY);
  // Bo mentions Ann on the open ticket; no Needs you search finds it, the tab's 30-second poll reads it
  h.world.issues = [raw(NEEDS_KEY, { assignee: OTHER, summary: 'Rotate the deploy keys', updated: NEEDS_AT })];
  h.world.comments = needsWorld().comments;
  h.timers.fire(); await settle(80);
  assert.deepStrictEqual(needsOf(h).rows.map((r) => [r.key, r.why]), [['jira:ACME-412', 'mention']]);
});

test('Needs you: a sign-in made in this window as another account empties the old account\'s records and shows the new one\'s', async () => {
  const NEW = { accountId: 'acc-cy', displayName: 'Cy Other', emailAddress: 'cy@example.com' };
  const h = start({ world: needsWorld() });
  await settle(80);
  assert.deepStrictEqual(needsKeys(h), ['jira:ACME-412']);
  assert.strictEqual(needsAccount(h), ME.accountId);
  const theirs = docOf([{ type: 'mention', attrs: { id: NEW.accountId, text: '@Cy' } }]);
  Object.assign(h.world, { me: NEW, issues: [...h.world.issues, raw('ACME-500', { assignee: OTHER })], needsHits: ['ACME-500'],
    comments: { ...h.world.comments, 'ACME-500': [{ id: '9500', author: OTHER, created: NEEDS_AT, updated: NEEDS_AT, body: theirs }] } });
  const r = await submitForm(h, SITE, 'cy@example.com', 'tok-cy');
  assert.strictEqual(r.ok, true);
  await settle(80);
  assert.strictEqual(needsAccount(h), NEW.accountId, 'the folder is the new account\'s');
  assert.deepStrictEqual(needsKeys(h), ['jira:ACME-500'], "the old account's records went");
  assert.deepStrictEqual(needsOf(h).rows.map((x) => x.key), ['jira:ACME-500']);
  assert.deepStrictEqual(needsBadge(), { value: 1, tooltip: '1 needs you: ACME-500' });
});

test('Needs you: a sign-in settings change (jira.site) owns the folder too', async () => {
  const NEW = { accountId: 'acc-cy', displayName: 'Cy Other', emailAddress: 'cy@example.com' };
  const h = start({ world: needsWorld() });
  await settle(80);
  assert.strictEqual(needsAccount(h), ME.accountId);
  h.world.me = NEW;
  ui.setConfig('jira.site', 'https://other.atlassian.net');
  await settle(80);
  assert.strictEqual(needsAccount(h), NEW.accountId);
  assert.deepStrictEqual(needsKeys(h), [], "the old account's records went; the new one has none");
  assert.strictEqual(needsBadge().value, 0);
});

test('Needs you: a window restored at start as another account than the folder\'s shows nothing and wipes nothing', async () => {
  const a = start({ world: needsWorld() });
  await settle(80);
  const before = needsFiles(a).map((n) => [n, fs.readFileSync(path.join(a.needsDir, n), 'utf8')]);
  assert.ok(before.length >= 3);
  ext.deactivate(); running.length = 0;
  // another editor, signed in as someone else, starts with the same folder
  const b = start({ configDir: a.configDir, world: needsWorld({ me: { accountId: 'acc-cy', displayName: 'Cy Other', emailAddress: 'cy@example.com' } }) });
  await settle(80);
  assert.strictEqual(b.api.state.me.accountId, 'acc-cy');
  assert.strictEqual(needsBadge().value, 0);
  assert.deepStrictEqual(needsOf(b).rows, []);
  assert.deepStrictEqual(needsFiles(b).map((n) => [n, fs.readFileSync(path.join(b.needsDir, n), 'utf8')]), before, 'the folder as it was');
});

test('Needs you: Sign Out in another window empties the folder here too', async () => {
  const h = start({ world: needsWorld() });
  await settle(80);
  assert.ok(needsFiles(h).length > 0);
  // what the other window's Sign Out does: the shared flag, then the shared secrets
  await h.gs.update('jay.signedOut', true);
  await h.secrets.delete('jay.apiToken');
  await settle();
  assert.strictEqual(h.api.state.running, false);
  assert.deepStrictEqual(needsFiles(h), []);
  assert.strictEqual(needsBadge().value, 0);
});

test('Needs you: a sweep reads the watched count once in each 15-minute slot (note 610)', async () => {
  const h = start();
  await settle(80);
  const watched = () => h.fetch.calls.filter((c) => c.jql && c.jql.startsWith('watcher = currentUser()')).length;
  // the sweep's timer, the only 15-minute one with Confluence off
  const sweep = async () => {
    const due = [...h.timers.pending].filter(([, t]) => t.ms === 15 * 60000);
    for (const [id, t] of due) { h.timers.pending.delete(id); t.fn(); }
    await settle(80);
    return due.length;
  };
  assert.strictEqual(watched(), 1, 'the first sweep reads');
  h.clock.t += 14 * 60000;
  assert.strictEqual(await sweep(), 1);
  assert.strictEqual(watched(), 1, 'a second sweep in the same slot does not');
  h.clock.t += 60000;
  assert.strictEqual(await sweep(), 1);
  assert.strictEqual(watched(), 2, 'the next slot\'s first sweep reads again');
});

// ---- the sidebar's folders, Assigned to me and Filed by me (Sean, 2026-12-23)
const FOLDER_JQL = { assigned: ASSIGNED, filed: FILED };
const FOLDER_NAMES = Object.keys(FOLDER_JQL);
const SHUT = { open: false };
const FOLDER_RE = /^(assignee|reporter) = currentUser\(\) AND statusCategory /;   // a folder's search, however it ends
const folderCalls = (h) => h.fetch.calls.filter((c) => FOLDER_RE.test(c.jql || ''));
const folderSearch = (init) => FOLDER_RE.test((init.body && JSON.parse(init.body).jql) || '');
const folderOf = (h, name) => lastState(h.view).folders[name];
const folderKeys = (h, name) => folderOf(h, name).items.map((i) => i.key);
const setFolder = (h, name, open) => h.view.webview._receive({ type: 'setFolder', name, open });
const moreOf = (h, name) => h.view.webview._receive({ type: 'moreFolder', name });
const many = (n) => Array.from({ length: n }, (_, i) => raw(`OTH-${i + 1}`));
const folderPolls = (h) => h.timers.delays().filter((d) => d === 60000).length - 1;   // the tree's poll is the other one a minute

test('the folders are shut at first and ask Jira nothing; one he opens asks for its own tickets, the other still nothing', async () => {
  for (const name of FOLDER_NAMES) {
    const h = start({ world: { assigned: [raw('OTH-12'), raw('DEMO-2')], filed: [raw('DEMO-8', { assignee: OTHER }), raw('OTH-3', { assignee: null })] } });
    await settle();
    assert.deepStrictEqual(lastState(h.view).folders, { assigned: SHUT, filed: SHUT });
    assert.deepStrictEqual([folderCalls(h).length, folderPolls(h)], [0, 0]);
    setFolder(h, name, true);
    assert.deepStrictEqual(folderOf(h, name), { open: true, items: [], more: false, loading: true, failed: false }, 'at once');
    await settle();
    assert.deepStrictEqual(folderCalls(h).map((c) => [c.jql, c.max]), [[FOLDER_JQL[name], 26]], 'one more than it shows: whether there are more');
    assert.deepStrictEqual(folderKeys(h, name), name === 'assigned' ? ['OTH-12', 'DEMO-2'] : ['DEMO-8', 'OTH-3']);
    assert.deepStrictEqual(folderOf(h, FOLDER_NAMES.find((n) => n !== name)), SHUT);
    assert.strictEqual(folderPolls(h), 1, 'asked again every minute, as the tree is');
    ext.deactivate(); running.length = 0;
  }
});

test('a folder\'s tickets are sent as Jira\'s results are, and follow the settings without another request', async () => {
  const his = raw('OTH-12', { labels: ['infra'] }); his.fields.status = { name: 'In Progress', statusCategory: { key: 'indeterminate' } };
  const h = start({ stored: { 'jay.folders': { assigned: true, filed: true } }, world: { assigned: [his], filed: [raw('DEMO-8', { assignee: OTHER }), raw('OTH-3', { assignee: null })] } });
  await settle();
  const rest = { type: 'Task', priority: null, due: null, labels: [], estimate: null };
  assert.deepStrictEqual(folderOf(h, 'assigned').items, [
    { key: 'OTH-12', summary: 'OTH-12 title', who: 'Ann', status: 'In Progress', mine: true, assignee: 'Ann Example', statusName: 'In Progress', owner: 'me', ...rest, labels: ['infra'] }]);
  assert.deepStrictEqual(folderOf(h, 'filed').items, [
    { key: 'DEMO-8', summary: 'DEMO-8 title', who: 'Bo', status: null, mine: false, assignee: 'Bo Sample', statusName: 'To Do', owner: 'other', ...rest },
    { key: 'OTH-3', summary: 'OTH-3 title', who: '-', status: null, mine: false, assignee: null, statusName: 'To Do', owner: 'none', ...rest }]);
  const n = folderCalls(h).length;
  ui.setConfig('jira.placeholderAssignees', ['Bo Sample']);
  assert.deepStrictEqual(folderOf(h, 'filed').items.map((i) => i.owner), ['none', 'none']);
  assert.strictEqual(folderCalls(h).length, n);
});

test('a folder left open is open after a reload, and asks at the start; one he shut is not', async () => {
  const world = { assigned: [raw('OTH-12')], filed: [raw('OTH-3', { assignee: OTHER })] };
  const h = start({ world });
  await settle();
  setFolder(h, 'assigned', true); setFolder(h, 'filed', true); await settle();
  setFolder(h, 'assigned', false);
  assert.deepStrictEqual(h.gs.get('jay.folders'), { assigned: false, filed: true });
  ext.deactivate(); running.length = 0;
  const g = start({ world, gs: h.gs });
  await settle();
  assert.deepStrictEqual([folderOf(g, 'assigned'), folderKeys(g, 'filed'), folderCalls(g).map((c) => c.jql)], [SHUT, ['OTH-3'], [FILED]]);
  for (const odd of ['x', 5, [], { assigned: 'true', filed: 1 }]) {
    ext.deactivate(); running.length = 0;
    const o = start({ world, stored: { 'jay.folders': odd } }); await settle();
    assert.deepStrictEqual([lastState(o.view).folders, folderCalls(o).length], [{ assigned: SHUT, filed: SHUT }, 0], JSON.stringify(odd));
  }
});

test('each window keeps the folders as he left them there until a reload; neither undoes what the other stored', async () => {
  const a = start({ world: { assigned: [raw('OTH-12')] } });
  await settle();
  const b = start({ secrets: a.secrets, gs: a.gs, home: a.home });
  await settle();
  setFolder(a, 'assigned', true); await settle();
  assert.deepStrictEqual(folderKeys(a, 'assigned'), ['OTH-12']);
  // the other window draws its sidebar again: open there too, it would say Loading… with nothing loading it
  b.view.webview._receive({ type: 'setMode', mode: 'all' }); await settle();
  assert.deepStrictEqual(lastState(b.view).folders, { assigned: SHUT, filed: SHUT });
  setFolder(b, 'filed', true); await settle();
  assert.deepStrictEqual(a.gs.get('jay.folders'), { assigned: true, filed: true });
  a.api.dispose();
});

test('a folder opened while he is being signed in loads once he is, and asks once', async () => {
  const h = start({ world: { assigned: [raw('OTH-12')] } });
  setFolder(h, 'assigned', true);   // the sign-in isn't read yet
  assert.strictEqual(folderOf(h, 'assigned').loading, true);
  await settle();
  assert.deepStrictEqual([folderKeys(h, 'assigned'), folderCalls(h).length], [['OTH-12'], 1]);
});

test('a folder asks nothing until Jira has said who he is, nor for a sign-in that ended before it did', async () => {
  const held = gate();
  const h = start({ stored: { 'jay.folders': { assigned: true } }, world: { assigned: [raw('OTH-12')], hold: { '/rest/api/3/myself': held.p } } });
  await settle();
  moreOf(h, 'assigned');   // it has no More yet
  assert.deepStrictEqual([folderCalls(h).length, folderOf(h, 'assigned').loading], [0, true]);
  h.world.hold = null; ui.setConfig('jira.site', SITE); await settle();   // signs in again, and is told
  assert.deepStrictEqual([folderCalls(h).length, folderKeys(h, 'assigned')], [1, ['OTH-12']]);
  held.release(); await settle();
  assert.strictEqual(folderCalls(h).length, 1);
});

test('a folder he shuts stops asking; opened again, it shows what it had while it asks anew', async () => {
  const h = start({ world: { assigned: [raw('OTH-12')] } });
  await settle();
  setFolder(h, 'assigned', true); await settle();
  h.timers.fire(); await settle();
  assert.strictEqual(folderCalls(h).length, 2);
  setFolder(h, 'assigned', false);
  assert.deepStrictEqual([folderOf(h, 'assigned'), folderPolls(h)], [SHUT, 0]);
  h.timers.fire(); await settle();
  await ui.commands['jay.refresh'](); await settle();
  ui.setFocus(true); await settle();
  assert.strictEqual(folderCalls(h).length, 2, 'not at the minute, by Refresh, nor when the window comes back');
  h.world.assigned = [raw('OTH-13')];
  setFolder(h, 'assigned', true);
  assert.deepStrictEqual([folderKeys(h, 'assigned'), folderOf(h, 'assigned').loading], [['OTH-12'], false]);
  await settle();
  assert.deepStrictEqual(folderKeys(h, 'assigned'), ['OTH-13']);
});

test('Refresh, and coming back to the window, ask again for both open folders', async () => {
  const h = start({ stored: { 'jay.folders': { assigned: true, filed: true } } });
  await settle();
  const asked = async (act) => { const n = folderCalls(h).length; await act(); await settle(); return folderCalls(h).slice(n).map((c) => c.jql).sort(); };
  assert.deepStrictEqual(await asked(() => ui.commands['jay.refresh']()), [ASSIGNED, FILED]);
  assert.deepStrictEqual(await asked(() => ui.setFocus(false)), []);
  assert.deepStrictEqual(await asked(() => ui.setFocus(true)), [ASSIGNED, FILED]);
});

test('More brings the next 25, past a hundred too, until there are none', async () => {
  for (const name of FOLDER_NAMES) {
    const h = start({ world: { [name]: many(25) } });
    await settle();
    const at = () => { const f = folderOf(h, name); return [f.items.length, f.more, f.loading]; };
    const noMore = async () => { const n = folderCalls(h).length; moreOf(h, name); await settle(); assert.strictEqual(folderCalls(h).length, n, 'none left: nothing to ask'); };
    setFolder(h, name, true); await settle();
    assert.deepStrictEqual(at(), [25, false, false], 'exactly 25 is all of them'); await noMore();
    h.world[name] = many(130); h.timers.fire(); await settle();
    assert.deepStrictEqual(at(), [25, true, false]);
    moreOf(h, name);
    assert.deepStrictEqual(at(), [25, true, true], 'says so at once');
    await settle();
    assert.deepStrictEqual(at(), [50, true, false]);
    for (const n of [75, 100, 125]) { moreOf(h, name); await settle(); assert.deepStrictEqual(at(), [n, true, false]); }
    moreOf(h, name); await settle();
    assert.deepStrictEqual(at(), [130, false, false]);
    h.timers.fire(); await settle();
    assert.deepStrictEqual([at(), folderKeys(h, name)], [[130, false, false], many(130).map((i) => i.key)], 'the next poll keeps them all, in Jira\'s order');
    await noMore();
    ext.deactivate(); running.length = 0;
  }
});

test('pressing More twice brings 25, not 50; pressed while the folder is being read, it isn\'t lost', async () => {
  const h = start({ world: { assigned: many(120) } });
  await settle();
  setFolder(h, 'assigned', true); await settle();
  moreOf(h, 'assigned'); moreOf(h, 'assigned'); await settle();
  assert.deepStrictEqual([folderKeys(h, 'assigned').length, folderCalls(h).length], [50, 2], 'one request when it opened, one for both presses');
  const at = () => { const f = folderOf(h, 'assigned'); return [f.items.length, f.more, f.loading]; };
  const poll = gate(), after = gate(), SEARCH = '/rest/api/3/search/jql';
  h.world.hold = { [SEARCH]: poll.p }; h.timers.fire(); await settle();   // the minute's poll, on its way
  moreOf(h, 'assigned');
  h.world.hold = { [SEARCH]: after.p }; poll.release(); await settle();
  assert.deepStrictEqual(at(), [50, true, true], 'what the poll asked for has come, the next 25 not yet');
  h.world.hold = null; after.release(); await settle();
  assert.deepStrictEqual(at(), [75, true, false]);
});

test('a folder that can\'t load says so and tries again; one that has its tickets keeps them, and More can be pressed again', async () => {
  for (const fail of [() => new Response('{}', { status: 500 }), () => new Response('{}', { status: 429 }), () => { throw new TypeError('fetch failed'); }]) {
    const h = start({ world: { assigned: many(60) } });
    await settle();
    const broken = (p, init) => (folderSearch(init) ? fail() : undefined);
    h.world.fail = broken;
    setFolder(h, 'assigned', true); await settle();
    assert.deepStrictEqual(folderOf(h, 'assigned'), { open: true, items: [], more: false, loading: false, failed: true });
    const { signedIn, error, note } = lastState(h.view);
    assert.deepStrictEqual([signedIn, error, note, keysOf(lastState(h.view))], [true, null, null, ['DEMO-1']], 'the rest is as it was');
    h.world.fail = null; h.timers.fire(); await settle();
    const has = (n) => { const f = folderOf(h, 'assigned'); assert.deepStrictEqual([f.items.length, f.more, f.loading, f.failed], [n, true, false, false]); };
    has(25);
    h.world.fail = broken; h.timers.fire(); await settle();
    has(25);
    moreOf(h, 'assigned');
    assert.strictEqual(folderOf(h, 'assigned').loading, true);
    await settle();
    has(25);
    h.world.fail = null; moreOf(h, 'assigned');
    assert.strictEqual(folderOf(h, 'assigned').loading, true);
    await settle();
    has(50);
    ext.deactivate(); running.length = 0;
  }
});

test('a folder with nothing in it stays empty through a refresh that fails', async () => {
  const h = start({ stored: { 'jay.folders': { filed: true } } });
  await settle();
  const empty = { open: true, items: [], more: false, loading: false, failed: false };
  assert.deepStrictEqual(folderOf(h, 'filed'), empty);
  h.world.fail = (p, init) => (folderSearch(init) ? new Response('{}', { status: 500 }) : undefined); h.timers.fire(); await settle();
  assert.deepStrictEqual(folderOf(h, 'filed'), empty);
});

test('a folder\'s 401 asks him to sign in again, as any poll\'s does; signed in again, the folder he left open loads', async () => {
  const h = start({ world: { assigned: [raw('OTH-12')] } });
  await settle();
  h.world.fail = (p, init) => (folderSearch(init) ? new Response('{}', { status: 401 }) : undefined);
  setFolder(h, 'assigned', true); await settle();
  assert.deepStrictEqual([lastState(h.view).signedIn, lastState(h.view).error], [false, 'API token rejected: Jira: Sign In again']);
  const n = h.fetch.calls.length;
  h.timers.fire(); await settle();
  assert.strictEqual(h.fetch.calls.length, n, 'nothing is asked while signed out');
  h.world.fail = null; ui.setConfig('jira.site', SITE); await settle();
  assert.deepStrictEqual(folderKeys(h, 'assigned'), ['OTH-12']);
});

// what Jira may still answer to a request made before he signed in again, or before jay was switched off
const LATE = { tickets: () => new Response(JSON.stringify({ issues: [raw('OTH-1')] }), { status: 200, headers: { 'content-type': 'application/json' } }),
  'a 401': () => new Response('{}', { status: 401 }), 'no network': () => { throw new TypeError('fetch failed'); } };

test('what a folder asked before another sign-in changes nothing when it comes, a 401 least of all; the new sign-in\'s folder doesn\'t wait for it', async () => {
  for (const [what, late] of Object.entries(LATE)) {
    const held = gate(); let first = true;
    const h = start({ stored: { 'jay.folders': { assigned: true } }, world: { assigned: [raw('OTH-2')],
      fail: (p, init) => { if (!first || !folderSearch(init)) return undefined; first = false; return held.p.then(late); } } });
    await settle();
    assert.deepStrictEqual([first, folderOf(h, 'assigned').loading], [false, true]);
    ui.setConfig('jira.site', SITE); await settle();   // signs in again
    const same = () => assert.deepStrictEqual([folderKeys(h, 'assigned'), folderOf(h, 'assigned').failed, lastState(h.view).signedIn, lastState(h.view).error], [['OTH-2'], false, true, null], what);
    same(); held.release(); await settle(); same();
    ext.deactivate(); running.length = 0;
  }
});

test('what a folder asked before jay was switched off is dropped when it comes', async () => {
  for (const [what, late] of Object.entries(LATE)) {
    const held = gate();
    const h = start({ stored: { 'jay.folders': { filed: true } }, world: { fail: (p, init) => (folderSearch(init) ? held.p.then(late) : undefined) } });
    await settle();
    ext.deactivate(); running.length = 0;
    const n = h.view.webview.posted.length;
    held.release(); await settle();
    assert.strictEqual(h.view.webview.posted.length, n, what);
  }
});

test('Sign Out empties the folders and stops them; the ones he left open load at the next sign-in', async () => {
  const h = start({ stored: { 'jay.folders': { assigned: true, filed: true } }, world: { assigned: [raw('OTH-12')], filed: [raw('OTH-3')] } });
  await settle();
  assert.deepStrictEqual([folderKeys(h, 'assigned'), folderKeys(h, 'filed')], [['OTH-12'], ['OTH-3']]);
  await ui.commands['jay.signOut'](); await settle();
  assert.ok(!/OTH-(12|3)\b/.test(JSON.stringify(lastState(h.view))));
  assert.strictEqual(h.timers.pending.size, 0, 'neither keeps a timer');
  const n = h.fetch.calls.length;
  setFolder(h, 'filed', false); setFolder(h, 'filed', true); moreOf(h, 'assigned'); await settle();
  assert.deepStrictEqual([h.fetch.calls.length, h.timers.pending.size], [n, 0]);
  assert.strictEqual((await submitForm(h, SITE, 'ann@example.com', 'tok-two')).ok, true); await settle();
  assert.deepStrictEqual([folderKeys(h, 'assigned'), folderKeys(h, 'filed')], [['OTH-12'], ['OTH-3']]);
});

test('a folder message with a name that isn\'t a folder\'s, or an open that isn\'t true or false, does nothing', async () => {
  const h = start({ world: { assigned: many(30) } });
  await settle();
  const n = h.view.webview.posted.length;
  for (const name of ['nope', 'constructor', '__proto__', 'toString', undefined, null, 5, ['assigned']]) { setFolder(h, name, true); moreOf(h, name); }
  for (const open of [undefined, null, 0, 1, 'true', {}]) setFolder(h, 'assigned', open);
  moreOf(h, 'assigned');   // it is shut
  await settle();
  assert.deepStrictEqual([h.view.webview.posted.length, folderCalls(h).length, h.gs.get('jay.folders')], [n, 0, undefined]);
});

test('a folder\'s ticket from outside the tree is marked as the tree\'s are, bold for a comment and pulsing for a mention, until he opens it', async () => {
  const far = [raw('OTH-12'), raw('OTH-13')];
  const h = start({ stored: { 'jay.folders': { assigned: true, filed: true } }, world: { assigned: [far[0], raw('OTH-14'), raw('DEMO-1', { epic: true })], filed: [far[1]], mine: far, issues: far } });
  await settle();
  assert.deepStrictEqual(lastState(h.view).events, {});
  h.clock.t += 120000;
  const at = new Date(h.clock.t - 30000).toISOString();
  const said = (...content) => [{ id: '1', author: OTHER, created: at, updated: at, body: docOf(content) }], mention = { type: 'mention', attrs: { id: ME.accountId, text: '@Ann' } };
  h.world.comments = { 'OTH-12': said({ type: 'text', text: 'Done?' }), 'OTH-13': said(mention), 'DEMO-1': said({ type: 'text', text: 'Nice' }), 'DEMO-2': said(mention) };
  h.world.updated = [raw('DEMO-1', { epic: true, updated: at }), raw('DEMO-2', { parent: 'DEMO-1', assignee: OTHER, updated: at })];
  await ui.commands['jay.refresh'](); await settle();
  const bold = { mention: false, bold: true, newEpic: false }, pulse = { mention: true, bold: true, newEpic: false };
  assert.deepStrictEqual(lastState(h.view).events, { 'DEMO-1': pulse, 'DEMO-2': pulse, 'OTH-12': bold, 'OTH-13': pulse }, 'DEMO-1 as in the tree, for the ticket under it too');
  h.view.webview._receive({ type: 'open', key: 'OTH-13' }); ui.panels.at(-1).webview._receive({ type: 'ready' }); await settle();
  assert.deepStrictEqual(Object.keys(lastState(h.view).events), ['DEMO-1', 'DEMO-2', 'OTH-12']);
  setFolder(h, 'assigned', false);
  assert.deepStrictEqual(Object.keys(lastState(h.view).events), ['DEMO-1', 'DEMO-2'], 'shut: no row of its own to mark');
});

// ---- One alert (note 621): clearing or answering a row in Needs you ends the alert on its ticket's own line too, and in Mentions
const BOT = { accountId: 'acc-bot', displayName: 'Automation', accountType: 'app' };
/** ✓ on the row the page shows now, or showed in `st`. */
function clearRow(h, key, st = lastState(h.view)) {
  const r = st.needs.rows.find((x) => x.key === key);
  h.view.webview._receive({ type: 'needsClear', key, at: r.upTo || r.time });
}
const ago = (h, seconds) => new Date(h.clock.t - seconds * 1000).toISOString();
const said = (id, author, at, body = docOf([{ type: 'text', text: 'done' }])) => ({ id, author, created: at, updated: at, body });
/** DEMO-2, under DEMO-1 in the tree, is read again with these comments, the last of them its update; `more` changed too. */
async function reread(h, comments, o = {}, more = []) {
  h.world.updated = [raw('DEMO-2', { parent: 'DEMO-1', assignee: OTHER, updated: comments.at(-1).created, ...o }), ...more];
  h.world.comments = { ...h.world.comments, 'DEMO-2': comments };
  await ui.commands['jay.refresh']();
  await settle(80);
}
const lines = (st) => Object.keys(st.events).sort();   // the tickets whose lines are lit
const mentionIds = (st) => st.conf.mentions.map((m) => m.id).sort();
const otherWindow = (dir) => createNeedsStore({ dir, watch: () => ({ close() {}, on() {} }) });

test("One alert: Clear ends the alert on the ticket's own line at once, and on the lines above it; a newer mention lights it again", async () => {
  const h = start();
  await settle();
  h.clock.t += 120000;
  const first = said('1', OTHER, ago(h, 30), mentionsMe);
  await reread(h, [first]);
  assert.deepStrictEqual([lines(lastState(h.view)), needsOf(h).count], [['DEMO-1', 'DEMO-2'], 1]);
  clearRow(h, 'jira:DEMO-2');
  assert.deepStrictEqual([lines(lastState(h.view)), needsOf(h).count], [[], 0], 'at once');
  await settle(250);
  assert.deepStrictEqual(lines(lastState(h.view)), []);
  assert.strictEqual(seenAt(h, 'DEMO-2'), null, 'cleared is not opened: seen.json also says which tickets he opened last');
  h.clock.t += 120000;
  await reread(h, [first, said('2', OTHER, ago(h, 30), mentionsMe)]);
  assert.deepStrictEqual([lines(lastState(h.view)), needsOf(h).count], [['DEMO-1', 'DEMO-2'], 1]);
});

test('One alert: Clear covers the row he saw: a mention read since the page was drawn stays, and lights its line', async () => {
  const h = start();
  await settle();
  h.clock.t += 120000;
  const first = said('1', OTHER, ago(h, 30), mentionsMe);
  await reread(h, [first]);
  const drawn = lastState(h.view);   // the page holds a new state while a mouse button is down
  h.clock.t += 120000;
  await reread(h, [first, said('2', OTHER, ago(h, 30), mentionsMe)]);
  clearRow(h, 'jira:DEMO-2', drawn);
  assert.deepStrictEqual([lines(lastState(h.view)), needsOf(h).rows.map((r) => r.time)], [['DEMO-1', 'DEMO-2'], [ago(h, 30)]]);
  clearRow(h, 'jira:DEMO-2');
  assert.deepStrictEqual([lines(lastState(h.view)), needsOf(h).count], [[], 0]);
});

test('One alert: a mention that an edit adds lights the line, though he had cleared or answered the comment by then', async () => {
  const his = { parent: 'DEMO-1', assignee: ME };
  for (const answers of [false, true]) {
    const h = start({ world: { children: [raw('DEMO-2', his)] } });
    await settle();
    h.clock.t += 120000;
    const talk = [said('1', OTHER, ago(h, 50))];
    await reread(h, talk, his);
    assert.deepStrictEqual([lines(lastState(h.view)), needsOf(h).rows.map((r) => r.why)], [['DEMO-1', 'DEMO-2'], ['comment']]);
    if (answers) { talk.push(said('2', ME, ago(h, 30))); await reread(h, talk, his); } else clearRow(h, 'jira:DEMO-2');
    assert.deepStrictEqual([lines(lastState(h.view)), needsOf(h).count], [[], 0]);
    h.clock.t += 120000;
    talk[0] = { ...talk[0], updated: ago(h, 20), body: mentionsMe };
    await reread(h, talk, { ...his, updated: ago(h, 20) });
    assert.deepStrictEqual([lines(lastState(h.view)), needsOf(h).count], [['DEMO-1', 'DEMO-2'], 0], 'an edit brings no row back');
    h.api.dispose();
  }
});

test("One alert: Clear covers all the ticket's line showed: an automation's comment since the row's, and an epic's mark as new", async () => {
  const his = { parent: 'DEMO-1' };   // DEMO-2, his ticket
  const h = start({ world: { children: [raw('DEMO-2', his)] } });
  await settle();
  h.clock.t += 120000;
  const epic = raw('DEMO-9', { epic: true, updated: ago(h, 40) });
  h.world.epics.DEMO.push(epic); h.world.mine = [raw('DEMO-2', his), epic];
  h.world.changelog = { 'DEMO-9': [{ id: 'h1', author: OTHER, created: ago(h, 40), items: [{ field: 'assignee', from: null, to: ME.accountId }] }] };
  // once more: Needs you's own read of the ticket, which tells an automation from a person as the tree's doesn't
  const talk = [said('1', OTHER, ago(h, 30)), said('2', BOT, ago(h, 20))];
  const read = async () => { await reread(h, talk, { assignee: ME }, [epic]); await ui.commands['jay.refresh'](); await settle(80); };
  await read();
  let st = lastState(h.view);
  assert.deepStrictEqual(st.events, { 'DEMO-1': { mention: false, bold: true, newEpic: false }, 'DEMO-2': { mention: false, bold: true, newEpic: false },
    'DEMO-9': { mention: false, bold: true, newEpic: true } });
  assert.deepStrictEqual(needsOf(h).rows.map((r) => [r.key, r.why, r.time]), [['jira:DEMO-2', 'comment', ago(h, 30)], ['jira:DEMO-9', 'assigned', ago(h, 40)]]);
  clearRow(h, 'jira:DEMO-9');
  assert.deepStrictEqual(lines(lastState(h.view)), ['DEMO-1', 'DEMO-2'], 'its own line alone');
  clearRow(h, 'jira:DEMO-2');
  assert.deepStrictEqual(lines(lastState(h.view)), []);
  // the automation's next one lights the line, as before; it is no row
  h.clock.t += 120000;
  talk.push(said('3', BOT, ago(h, 20)));
  await read();
  st = lastState(h.view);
  assert.deepStrictEqual([lines(st), st.needs.count], [['DEMO-1', 'DEMO-2'], 0]);
  // a comment on the epic is a row, and lights its line: the mark as new that he cleared doesn't come back with it
  h.clock.t += 120000;
  Object.assign(epic.fields, { updated: ago(h, 20) });
  h.world.comments = { ...h.world.comments, 'DEMO-9': [said('9', OTHER, ago(h, 20))] };
  await read();
  st = lastState(h.view);
  assert.deepStrictEqual([st.events['DEMO-9'], st.needs.rows.map((r) => [r.key, r.why])], [{ mention: false, bold: true, newEpic: false }, [['jira:DEMO-9', 'comment']]]);
});

test("One alert: his answer made in Jira itself ends the line's alert as that read finds it; a mention he had answered by then never lights it", async () => {
  const h = start();
  await settle();
  h.clock.t += 120000;
  const talk = [said('1', OTHER, ago(h, 30), mentionsMe)];
  await reread(h, talk);
  assert.deepStrictEqual(lines(lastState(h.view)), ['DEMO-1', 'DEMO-2']);
  h.clock.t += 120000;
  talk.push(said('2', ME, ago(h, 30)));
  await reread(h, talk);
  assert.deepStrictEqual([lines(lastState(h.view)), needsOf(h).count], [[], 0]);
  h.clock.t += 120000;
  talk.push(said('3', OTHER, ago(h, 50), mentionsMe), said('4', ME, ago(h, 30)));
  const n = statesOf(h.view).length;
  await reread(h, talk, {}, [raw('DEMO-3', { parent: 'DEMO-1', assignee: OTHER, updated: ago(h, 30) })]);
  await settle(250);
  const drawn = statesOf(h.view).slice(n);
  assert.ok(drawn.length > 0);
  assert.deepStrictEqual(drawn.map(lines).filter((l) => l.length), [], 'not for a moment');
});

test("One alert: what his change in Jira answers leaves the ticket's line quiet; a question from before it is the row again, and keeps the line lit", async () => {
  const BEN = { accountId: 'acc-ben', displayName: 'Ben Doe', accountType: 'atlassian' }, his = { parent: 'DEMO-1', assignee: ME, reporter: ME };
  for (const asked of [true, false]) {
    const h = start({ world: { children: [raw('DEMO-2', his)] } });
    await settle();
    h.clock.t += 600000;
    // Ben gives it to him with a word; before that, someone else had asked something
    const talk = [...(asked ? [said('1', OTHER, ago(h, 500), docOf([{ type: 'text', text: 'which account?' }]))] : []), said('2', BEN, ago(h, 50))];
    const history = [{ id: 'h1', author: BEN, created: ago(h, 60), items: [{ field: 'assignee', from: null, to: ME.accountId }] }];
    Object.assign(h.world, { changelog: { 'DEMO-2': history }, mine: [raw('DEMO-2', his)] });
    // once more: Needs you's own read of the ticket, which has its history
    const read = async (o) => { await reread(h, talk, { ...his, ...o }); await ui.commands['jay.refresh'](); await settle(80); };
    const rows = () => needsOf(h).rows.map((r) => [r.why, r.text]);
    await read();
    assert.deepStrictEqual([lines(lastState(h.view)), rows()], [['DEMO-1', 'DEMO-2'], [['assigned', 'done']]]);
    // he sets its status in Jira
    h.clock.t += 120000;
    history.push({ id: 'h2', author: ME, created: ago(h, 30), items: [{ field: 'status', from: '1', to: '3' }] });
    await read({ updated: ago(h, 30) });
    assert.deepStrictEqual([lines(lastState(h.view)), rows()], asked ? [['DEMO-1', 'DEMO-2'], [['comment', 'which account?']]] : [[], []]);
    // and answers there
    h.clock.t += 120000;
    talk.push(said('3', ME, ago(h, 30)));
    await read();
    assert.deepStrictEqual([lines(lastState(h.view)), rows()], [[], []]);
    h.api.dispose();
  }
});

test("One alert: a Clear in another window ends the line's alert here too", async () => {
  const h = start();
  await settle();
  h.clock.t += 120000;
  await reread(h, [said('1', OTHER, ago(h, 30), mentionsMe)]);
  assert.deepStrictEqual(lines(lastState(h.view)), ['DEMO-1', 'DEMO-2']);
  otherWindow(h.needsDir).put({ key: 'jira:DEMO-2', clearedAt: ago(h, 30), clickedAt: ago(h, 0) });
  await settle(400);
  assert.deepStrictEqual([lines(lastState(h.view)), needsOf(h).count], [[], 0]);
});

test("One alert: a Confluence mention cleared in Needs you leaves Mentions at once, in a comment or in the page's text; one Mentions finds only after the click never shows", async () => {
  // Mentions' own search; Needs you's asks for the last minutes
  const mentionsSearch = (p, u) => (p === '/rest/api/search' && u.searchParams.get('cql') === 'mention = currentUser() order by lastmodified desc' ? new Response('{}', { status: 500 }) : null);
  const at = (h, s) => new Date(h.clock.t + s * 1000).toISOString();
  for (const late of [false, true]) {
    const world = confNeedsWorld(), [inComment] = world.mentionHits;
    Object.assign(world.wikiPages, { '/api/v2/pages/1002/footer-comments': { results: [], _links: {} }, '/api/v2/pages/1002/inline-comments': { results: [], _links: {} } });
    const h = start({ confluence: true, world: { ...world, mentionHits: [] } });
    await settle(120);
    if (late) h.world.wikiFail = mentionsSearch;
    h.clock.t += 60000;
    h.world.mentionHits = [chit('1002', { title: 'Plan', at: at(h, -20) }), inComment];
    h.timers.fire(); await settle(120);
    assert.deepStrictEqual(needsOf(h).rows.map((r) => r.key), ['conf:1002', 'conf:1001']);
    assert.deepStrictEqual(mentionIds(lastState(h.view)), late ? [] : ['1002', '5001']);
    clearRow(h, 'conf:1001');
    assert.deepStrictEqual(mentionIds(lastState(h.view)), late ? [] : ['1002'], 'at once, and its own page alone');
    clearRow(h, 'conf:1002');
    const n = statesOf(h.view).length;
    assert.deepStrictEqual(mentionIds(lastState(h.view)), []);
    // the page is edited again, then Mentions looks
    h.world.mentionHits = [chit('1002', { title: 'Plan', at: at(h, 30) }), inComment];
    delete h.world.wikiFail;
    h.clock.t += 60000;
    h.timers.fire(); await settle(120);
    assert.ok(statesOf(h.view).length > n);
    assert.deepStrictEqual(statesOf(h.view).slice(n).map(mentionIds).filter((l) => l.length), []);
    // a newer mention on a page he cleared shows in both
    h.clock.t += 60000;
    const newer = pageComment('5002', OTHER.accountId, mentionsMe);
    newer.version.createdAt = at(h, -10);
    h.world.wikiPages['/api/v2/pages/1001/footer-comments'].results.push(newer);
    h.world.wikiPages['/api/v2/footer-comments/5002/children'] = { results: [], _links: {} };
    h.world.mentionHits = [chit('5002', { type: 'comment', title: 'Re: Demo Home', container: '1001', at: at(h, -10) }), ...h.world.mentionHits];
    h.timers.fire(); await settle(120);
    assert.deepStrictEqual([needsOf(h).rows.map((r) => r.key), mentionIds(lastState(h.view))], [['conf:1001'], ['5002']]);
    h.api.dispose();
  }
});

test('One alert: a mention that only Mentions finds, after he cleared its page, is listed: nothing else has told him of it', async () => {
  const world = confNeedsWorld(), [first] = world.mentionHits;
  const h = start({ confluence: true, world: { ...world, mentionHits: [] } });
  await settle(120);
  h.clock.t += 60000;
  h.world.mentionHits = [first];
  h.timers.fire(); await settle(120);
  clearRow(h, 'conf:1001');
  assert.deepStrictEqual([needsOf(h).count, mentionIds(lastState(h.view))], [0, []]);
  // in a reply to a reply, which Needs you doesn't read
  h.clock.t += 60000;
  h.world.mentionHits = [chit('5003', { type: 'comment', title: 'Re: Demo Home', container: '1001', at: ago(h, 10) }), first];
  h.timers.fire(); await settle(120);
  assert.deepStrictEqual([needsOf(h).count, mentionIds(lastState(h.view))], [0, ['5003']]);
});

test("One alert: on a page with two threads, his reply in Confluence ends the line of its own thread's mention alone, and his next one the other's", async () => {
  const at = (h, s) => new Date(h.clock.t + s * 1000).toISOString();
  const wrote = (id, who, when, body) => { const c = pageComment(id, who.accountId, body); c.version.createdAt = when; return c; };
  const all = (results) => ({ results, _links: {} });
  // each way round, and whether anything here had found the mentions before his first reply
  for (const [first, second] of [[1, 2], [2, 1]]) for (const late of [false, true]) {
    const h = start({ confluence: true, world: { ...confNeedsWorld(), mentionHits: [] } });
    await settle(120);
    h.clock.t += 60000;
    // two such pages: the threads of 1001 are 10011 and 10012, those of 1002 are 10021 and 10022
    const pages = ['1001', '1002'], ids = (...ns) => pages.flatMap((page) => ns.map((n) => page + n)), asked = [null, at(h, -50), at(h, -40)], replies = {};
    for (const page of pages) {
      h.world.wikiPages[`/api/v2/pages/${page}/footer-comments`] = all([1, 2].map((n) => wrote(page + n, OTHER, asked[n], mentionsMe)));
      h.world.wikiPages[`/api/v2/pages/${page}/inline-comments`] = all([]);
      for (const n of [1, 2]) {
        h.world.wikiPages[`/api/v2/footer-comments/${page + n}/children`] = all(replies[page + n] = []);
        h.world.mentionHits.push(chit(page + n, { type: 'comment', title: 'Re: a page', container: page, at: asked[n] }));
      }
    }
    const reply = (n) => { for (const id of ids(n)) replies[id].push(wrote(id + '0', ME, at(h, -5), docOf([{ type: 'text', text: 'done' }]))); };
    const look = async () => { h.clock.t += 60000; h.timers.fire(); await settle(200); };
    const showing = () => [needsOf(h).count, mentionIds(lastState(h.view))], what = `thread ${first} first, ${late ? 'before' : 'after'} any look`;
    if (late) reply(first);
    await look();
    // from here on Needs you's own search, which asks for the last minutes, has nothing of the pages: the sweep reads them
    h.world.wikiFail = (p, u) => (p === '/rest/api/search' && / AND lastmodified >= /.test(u.searchParams.get('cql')) ? new Response('{"results":[]}') : null);
    if (!late) {
      assert.deepStrictEqual(showing(), [2, ids(1, 2)], what);
      reply(first);
      await look();
    }
    assert.deepStrictEqual(showing(), [0, ids(second)], what);
    reply(second);
    await look();
    assert.deepStrictEqual(showing(), [0, []], what);
    h.api.dispose();
  }
});

test("One alert: his comment on the page's own tab here ends its mention's line, also when Mentions finds that only afterwards", async () => {
  const h = start({ confluence: true, world: { ...confNeedsWorld(), mentionHits: [] } });
  await settle(120);
  h.world.wikiFail = (p, u) => (p === '/rest/api/search' && u.searchParams.get('cql') === 'mention = currentUser() order by lastmodified desc' ? new Response('{}', { status: 500 }) : null);
  h.world.mentionHits = confNeedsWorld().mentionHits;
  h.clock.t += 60000;
  h.timers.fire(); await settle(120);
  assert.deepStrictEqual([needsOf(h).rows.map((r) => r.commentId), mentionIds(lastState(h.view))], [['5001'], []]);
  await ui.commands['jay.openPage'](PAGE_URL);
  const panel = ui.panels.filter((p) => p.viewType === 'jay.page').at(-1);
  panel.webview._receive({ type: 'ready' }); await settle();
  h.api.state.conf.writer = { pending: () => false, addComment: async () => ({ ok: true, value: {} }) };
  panel.webview._receive({ type: 'comment', adf: docOf([{ type: 'text', text: 'done' }]) }); await settle();
  panel.dispose();
  assert.strictEqual(needsOf(h).count, 0);
  const n = statesOf(h.view).length;
  delete h.world.wikiFail;
  h.clock.t += 60000;
  h.timers.fire(); await settle(120);
  assert.ok(statesOf(h.view).length > n);
  assert.deepStrictEqual(statesOf(h.view).slice(n).map(mentionIds).filter((l) => l.length), []);
});

test('One alert: a Sign Out lights nothing he had cleared again, not for a moment', async () => {
  const h = start({ confluence: true, world: { ...confNeedsWorld(), mentionHits: [] } });
  await settle(120);
  h.world.mentionHits = confNeedsWorld().mentionHits;
  h.clock.t += 120000;
  h.timers.fire();
  await reread(h, [said('1', OTHER, ago(h, 30), mentionsMe)]);
  await settle(120);
  assert.deepStrictEqual([lines(lastState(h.view)), mentionIds(lastState(h.view))], [['DEMO-1', 'DEMO-2'], ['5001']]);
  clearRow(h, 'jira:DEMO-2'); clearRow(h, 'conf:1001');
  assert.deepStrictEqual([lines(lastState(h.view)), mentionIds(lastState(h.view))], [[], []]);
  const n = statesOf(h.view).length;
  await ui.commands['jay.signOut']();
  await settle(250);
  const drawn = statesOf(h.view).slice(n);
  assert.ok(drawn.length > 0);
  assert.deepStrictEqual(drawn.filter((st) => lines(st).length || (st.conf && st.conf.mentions && st.conf.mentions.length)), []);
});

test("One alert: with the folder another account's, the lines go by what he opened alone", async () => {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-config-'));
  const theirs = otherWindow(path.join(configDir, 'jira', 'needs'));
  theirs.account('acc-someone-else');
  theirs.put({ key: 'jira:DEMO-2', kind: 'jira', id: 'DEMO-2', clearedAt: '2027-02-01T00:00:00.000Z', clickedAt: '2027-02-01T00:00:00.000Z' });
  const h = start({ configDir });
  await settle();
  h.clock.t += 120000;
  await reread(h, [said('1', OTHER, ago(h, 30), mentionsMe)]);
  assert.deepStrictEqual([lines(lastState(h.view)), needsOf(h).count], [['DEMO-1', 'DEMO-2'], 0]);
});

test('One alert: after a sign-in as another account, the lines follow that account\'s Clears', async () => {
  const CY = { accountId: 'acc-cy', displayName: 'Cy Other', emailAddress: 'cy@example.com' };
  const h = start({ stored: { 'jay.mode': 'all' } });   // none of the tickets is hers
  await settle();
  h.world.me = CY;
  ui.setConfig('jira.site', SITE); await settle(80);
  h.clock.t += 120000;
  await reread(h, [said('1', OTHER, ago(h, 30), docOf([{ type: 'mention', attrs: { id: CY.accountId, text: '@Cy' } }]))]);
  assert.deepStrictEqual([lines(lastState(h.view)), needsOf(h).count], [['DEMO-1', 'DEMO-2'], 1]);
  clearRow(h, 'jira:DEMO-2');
  assert.deepStrictEqual([lines(lastState(h.view)), needsOf(h).count], [[], 0]);
});

test("One alert: after a sign-in as another account, Mentions follows that account's Clears", async () => {
  const CY = { accountId: 'acc-cy', displayName: 'Cy Other', emailAddress: 'cy@example.com' };
  const world = confNeedsWorld(), found = world.mentionHits;
  world.wikiPages['/api/v2/pages/1001/footer-comments'].results = [pageComment('5001', OTHER.accountId, docOf([{ type: 'mention', attrs: { id: CY.accountId, text: '@Cy' } }]))];
  const h = start({ confluence: true, world: { ...world, mentionHits: [] } });
  await settle(120);
  h.world.me = CY;
  ui.setConfig('jira.site', SITE); await settle(120);
  h.clock.t += 60000;
  h.world.mentionHits = found;
  h.timers.fire(); await settle(120);
  assert.deepStrictEqual([needsOf(h).rows.map((r) => r.key), mentionIds(lastState(h.view))], [['conf:1001'], ['5001']]);
  clearRow(h, 'conf:1001');
  assert.deepStrictEqual([needsOf(h).count, mentionIds(lastState(h.view))], [0, []]);
});

// ---- the switches of Needs you's rules (note 613)
test('Needs you: a switch in Settings draws it again at once, and reads and starts nothing', async () => {
  const h = start({ confluence: true, world: needsWorld() });
  await settle(120);
  assert.deepStrictEqual([needsOf(h).count, needsOf(h).off], [1, null]);
  const conf = h.api.state.conf, calls = h.fetch.calls.length, timers = h.timers.delays();
  ui.setConfig('jira.needsYou.mentions', false);
  assert.deepStrictEqual([needsOf(h).count, needsBadge().value, needsOf(h).off.line], [0, 0, '1 rule off']);
  ui.setConfig('jira.needsYou.mentions', true);
  assert.deepStrictEqual([needsOf(h).count, needsOf(h).off], [1, null]);
  ui.setConfig('jira.needsYou.assigned', false);
  assert.deepStrictEqual([needsOf(h).count, needsOf(h).off.empty], [1, 'Nothing needs you. Switched off: tickets assigned to you.']);
  await settle(80);
  assert.deepStrictEqual([h.fetch.calls.length, h.timers.delays()], [calls, timers]);
  assert.strictEqual(h.api.state.conf, conf);
});

test("Needs you: what is off counts Confluence's two only while Confluence is on", async () => {
  const h = start({ confluence: true, world: needsWorld() });
  await settle(120);
  for (const rule of ['mentions', 'assigned', 'comments', 'reported', 'pageMentions', 'pageComments']) ui.setConfig('jira.needsYou.' + rule, false);
  assert.strictEqual(needsOf(h).off.line, '6 rules off');
  ui.setConfig('jira.confluence.enabled', false); await settle();
  assert.strictEqual(needsOf(h).off.line, '4 rules off');
});

// ---- This computer's clock is off (note 621): `off` is how far it is ahead of the site's, whose answers tell what time it is there
const MIN = 60000, OFF = [10 * MIN, -10 * MIN];
/** The time at the site, `seconds` ago. */
const there = (h, seconds = 0) => new Date(siteTime(h.clock) - seconds * 1000).toISOString();
const putRight = (h) => { h.clock.t -= h.clock.off; h.clock.off = 0; };
/** `ms` later, only the timers of that wait end, and what they run. */
async function onlyAfter(h, ms, wait = ms) {
  h.clock.t += ms;
  for (const [id, t] of [...h.timers.pending]) if (t.ms === wait) { h.timers.pending.delete(id); t.fn(); }
  await settle(120);
}
const NEEDS_POLL = 2 * MIN;
const ASKED = 'ACME-7';
/** Bo writes on the ticket Ann reported, a minute before Needs you's next poll. Only that poll's own search finds it: it is
 *  in no tree and isn't hers. */
async function boWrites(h, ms = NEEDS_POLL) {
  const at = new Date(siteTime(h.clock).getTime() + ms - MIN).toISOString(), before = (h.world.comments || {})[ASKED] || [];
  h.world.reported = h.world.issues = [raw(ASKED, { reporter: ME, assignee: OTHER, updated: at })];
  h.world.comments = { ...h.world.comments, [ASKED]: [...before, said(`bo-${before.length + 1}`, OTHER, at)] };
  await onlyAfter(h, ms, NEEDS_POLL);
  return at;
}
const needsRows = (h) => needsOf(h).rows.map((r) => [r.key, r.time]);

test("A clock that is off: a comment made between two polls of Needs you is a row; her answer from its tab ends it at once, and not the next one", async () => {
  for (const off of [0, ...OFF]) {
    const h = start({ off });
    await settle(80);
    assert.deepStrictEqual([await boWrites(h)].map((at) => ['jira:' + ASKED, at]), needsRows(h), `${off / MIN} minutes ahead`);
    const panel = await openTicketTab(h, ASKED);
    panel.webview._receive({ type: 'comment', adf: words('on it') }); await settle();
    assert.deepStrictEqual(needsRows(h), []);
    assert.deepStrictEqual([await boWrites(h)].map((at) => ['jira:' + ASKED, at]), needsRows(h), `${off / MIN} minutes ahead, once she had answered`);
    h.api.dispose();
  }
});

test('A clock put right while the window runs: Needs you asks what time it is first, and its searches go on from the last poll', async () => {
  for (const off of OFF) {
    const h = start({ off });
    await settle(80);
    putRight(h);
    const n = h.fetch.calls.length, at = await boWrites(h);
    const spans = h.fetch.calls.slice(n).map((c) => /"-(-?\d+)m"/.exec(c.jql || '')).filter(Boolean).map((m) => Number(m[1]));
    assert.deepStrictEqual([[...new Set(spans)], needsRows(h)], [[4], [['jira:' + ASKED, at]]], `it was ${off / MIN} minutes ahead`);
    assert.strictEqual(polledOf(h).at, h.clock.t);
    h.api.dispose();
  }
});

test("A clock put right while the window runs: a refusal tells Needs you the time too, and its poll goes on; a throttle ends it there", async () => {
  const h = start({ off: 10 * MIN });
  await settle(80);
  putRight(h);
  const refuse = (status) => { h.world.fail = (p) => (p === '/rest/api/3/myself' ? new Response('{}', { status, headers: { date: siteTime(h.clock).toUTCString() } }) : null); };
  const searched = (n) => [...new Set(h.fetch.calls.slice(n).filter(needsSearch).map((c) => /"-(-?\d+)m"/.exec(c.jql)[1]))];
  refuse(500);
  let n = h.fetch.calls.length;
  const at = await boWrites(h);
  assert.deepStrictEqual([searched(n), needsRows(h)], [['4'], [['jira:' + ASKED, at]]]);
  assert.strictEqual(ui.out.filter((l) => /Jira returned 500/.test(l)).length, 1, 'and is in the log');
  refuse(429);
  n = h.fetch.calls.length;
  await onlyAfter(h, NEEDS_POLL);
  assert.deepStrictEqual([searched(n), h.timers.delays().filter((ms) => ms === 5000 || ms === NEEDS_POLL)], [[], [5000]], 'asked again soon, and nothing else until then');
});

test('Needs you asks what time it is, and the refusal comes once she has signed in again: it is in no log', async () => {
  const late = late401((p) => p === '/rest/api/3/myself', () => new Response('{}', { status: 500 })), h = start({ world: { fail: late.fail } });
  await settle(80);
  late.on = true;
  await onlyAfter(h, NEEDS_POLL);
  assert.deepStrictEqual(await signedInMeanwhile(h, late), [true, null]);
  assert.deepStrictEqual(ui.out.filter((l) => /returned 500|signed in again/.test(l)), []);
});

test("A clock put right while the window runs: her tickets are read back to the last poll, or as at the start when that seems yet to come", async () => {
  const span = (h) => Number(/"-(-?\d+)m"/.exec(h.fetch.calls.filter((c) => /^assignee = currentUser\(\) AND updated /.test(c.jql || '') && !needsSearch(c)).at(-1).jql)[1]);
  const TREE_POLL = MIN, MINE_POLL = 5 * MIN;
  // 3 minutes ahead, and the tree's poll has heard since that it no longer is
  let h = start({ off: 3 * MIN }); await settle(80);
  putRight(h);
  await onlyAfter(h, 7 * MIN, TREE_POLL);
  await onlyAfter(h, MIN, MINE_POLL);
  assert.strictEqual(span(h), 9);
  h.api.dispose();
  // nothing has, so the next poll takes the last one for later than now, or for too short or too long ago. Its answer
  // tells, and the one after goes on from that same last one
  for (const [off, first] of [[10 * MIN, 6], [3 * MIN, 3], [-3 * MIN, 9], [-10 * MIN, 16]]) {
    h = start({ off }); await settle(80);
    putRight(h);
    const spans = [];
    for (let i = 0; i < 3; i++) { await onlyAfter(h, 5 * MIN, MINE_POLL); spans.push(span(h)); }
    assert.deepStrictEqual(spans, [first, 11, 6], `it was ${off / MIN} minutes ahead`);
    h.api.dispose();
  }
  // a clock that is right all along, and two minutes for the comments of what a poll found: the next still goes on from it
  h = start(); await settle(80);
  h.world.mine = [raw('ACME-8')];
  h.world.fail = (p) => { if (p === '/rest/api/3/issue/ACME-8/comment') h.clock.t += 2 * MIN; return null; };
  await onlyAfter(h, 5 * MIN, MINE_POLL);
  await onlyAfter(h, 5 * MIN, MINE_POLL);
  assert.strictEqual(span(h), 8);
});

test("A clock that is off: a ticket's line lights for a mention made after she opened it, and for none from before", async () => {
  for (const off of OFF) {
    const h = start({ off });
    await settle();
    h.clock.t += 2 * MIN;
    const talk = [said('1', OTHER, there(h, 30), mentionsMe)];
    await reread(h, talk);
    assert.deepStrictEqual(lines(lastState(h.view)), ['DEMO-1', 'DEMO-2']);
    (await openTicketTab(h, 'DEMO-2')).dispose();
    assert.deepStrictEqual(lines(lastState(h.view)), []);
    h.clock.t += MIN;
    await reread(h, talk, { updated: there(h, 10) });
    assert.deepStrictEqual(lines(lastState(h.view)), [], `${off / MIN} minutes ahead: the one she saw`);
    h.clock.t += MIN;
    talk.push(said('2', OTHER, there(h, 30), mentionsMe));
    await reread(h, talk);
    assert.deepStrictEqual(lines(lastState(h.view)), ['DEMO-1', 'DEMO-2'], `${off / MIN} minutes ahead: the next one`);
    h.api.dispose();
  }
});

test("A clock that is off: her comment that was taken, its answer unreadable, is known as sent, on a ticket and on a page", async () => {
  for (const off of OFF) {
    const h = start({ off, confluence: true, world: { ...confNeedsWorld(), garbled: true } });
    await settle(120);
    const footer = h.world.wikiPages['/api/v2/pages/1001/footer-comments'].results, mine = pageComment('5009', ME.accountId, words('on it'));
    h.world.wikiFail = (p) => {
      if (p !== '/api/v2/footer-comments') return null;
      mine.version.createdAt = there(h); footer.push(mine);
      return new Response('<html>', { status: 201 });
    };
    h.world.wikiPages['/api/v2/footer-comments/5009/children'] = { results: [], _links: {} };
    await ui.commands['jay.openPage'](PAGE_URL);
    const page = ui.panels.filter((p) => p.viewType === 'jay.page').at(-1);
    page.webview._receive({ type: 'ready' }); await settle();
    for (const panel of [await openTicketTab(h, 'DEMO-2'), page]) {
      panel.webview._receive({ type: 'comment', adf: words('on it') }); await settle();
      const { op, result } = panel.webview.posted.filter((m) => m.type === 'result').at(-1);
      assert.deepStrictEqual([op, result.ok, result.message], ['comment', true, undefined], `${panel.viewType}, ${off / MIN} minutes ahead`);
    }
    assert.strictEqual(footer.filter((c) => c === mine).length, 1, 'sent once');
    h.api.dispose();
  }
});

test("A clock that is off: a Clear covers the mentions Mentions had found by then, and none it finds after", async () => {
  const world = () => ({ ...confNeedsWorld(), mentionHits: [] });
  // in a reply to a reply, which Needs you doesn't read
  const deep = (h, id) => chit(id, { type: 'comment', title: 'Re: Demo Home', container: '1001', at: there(h, 10) });
  for (const off of OFF) {
    const h = start({ confluence: true, off, world: world() });
    await settle(120);
    const look = async (...found) => { h.clock.t += MIN; h.world.mentionHits = found.map((f) => f(h)); h.timers.fire(); await settle(120); };
    const hits = [() => confNeedsWorld().mentionHits[0], (x) => deep(x, '5003'), (x) => deep(x, '5004')];
    await look(...hits.slice(0, 2));
    assert.deepStrictEqual([needsOf(h).count, mentionIds(lastState(h.view))], [1, ['5001', '5003']]);
    clearRow(h, 'conf:1001');
    assert.deepStrictEqual([needsOf(h).count, mentionIds(lastState(h.view))], [0, []], `${off / MIN} minutes ahead: found by then`);
    await look(...hits);
    assert.deepStrictEqual([needsOf(h).count, mentionIds(lastState(h.view))], [0, ['5004']], `${off / MIN} minutes ahead: found after`);
    h.api.dispose();
  }
});

test("A clock that is off: Confluence's own answers tell the time too, for an answer from a page's tab and the mentions after it", async () => {
  for (const off of OFF) {
    const h = start({ confluence: true, off, world: { ...confNeedsWorld(), undated: true } });
    await settle(120);
    const footer = h.world.wikiPages['/api/v2/pages/1001/footer-comments'].results;
    const mentions = async (id) => {
      const c = pageComment(id, OTHER.accountId, mentionsMe);
      c.version.createdAt = new Date(siteTime(h.clock).getTime() + MIN).toISOString(); footer.push(c);
      h.world.wikiPages[`/api/v2/footer-comments/${id}/children`] = { results: [], _links: {} };
      h.world.mentionHits.push(chit(id, { type: 'comment', title: 'Re: Demo Home', container: '1001', at: c.version.createdAt }));
      await onlyAfter(h, NEEDS_POLL);
      return [['conf:1001', c.version.createdAt]];
    };
    assert.deepStrictEqual(await mentions('5002'), needsRows(h), `${off / MIN} minutes ahead`);
    await ui.commands['jay.openPage'](PAGE_URL);
    const panel = ui.panels.filter((p) => p.viewType === 'jay.page').at(-1);
    panel.webview._receive({ type: 'ready' }); await settle();
    h.api.state.conf.writer = { pending: () => false, addComment: async () => ({ ok: true, value: {} }) };
    panel.webview._receive({ type: 'comment', adf: words('done') }); await settle();
    assert.deepStrictEqual(needsRows(h), [], `${off / MIN} minutes ahead: she answered`);
    assert.deepStrictEqual(await mentions('5003'), needsRows(h), `${off / MIN} minutes ahead, once she had answered`);
    h.api.dispose();
  }
});
