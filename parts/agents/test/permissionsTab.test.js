'use strict';
// The central Permissions tab: its pure page parts and its panel host (note 710, "The central tab").
process.exitCode = 1;
const assert = require('assert');
const T = require('../src/permissionsTab.js');

const ID = ['read', 'edit', 'delete', 'commit', 'push', 'shell', 'web', 'read-ext', 'write-ext', 'agents'];
const LABEL = ['Read files and search them', 'Edit and create files', 'Delete files', 'git commit', 'git push', 'Run shell commands', 'Fetch from the web',
  'Read from Jira, Confluence, Teams, …', 'Send, post or change in Jira, Confluence, Teams, …', 'Start sub-agents'];
const rows = (over = {}) => ID.map((id, i) => {
  const central = i >= 5;
  const base = central ? { kind: 'central', place: null, value: true }
    : id === 'commit' || id === 'push' ? { kind: 'copy', place: '/git/agentic-works', value: id === 'commit' } : { kind: 'workspace', place: '/git', value: true };
  return { id, label: LABEL[i], ...base, ...(over[id] || {}) };
});
const view = (o = {}) => ({ name: 'works2', workdir: '/git/agentic-works', mode: 'default', rows: rows(), ...o });
const text = (h) => h.replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ');

// ---- This tab
{
  const h = T.tabHtml(view(), { reposOn: true }), t = text(h);
  assert(t.includes("This tab: works2, working in /git/agentic-works · mode: Ask"), t);
  assert.strictEqual((h.match(/<tr class="row"/g) || []).length, 10);
  for (const l of LABEL) assert(h.includes(l.replace(/&/g, '&amp;')), l);
  assert(h.includes("Claude Code reads in this tab&#39;s own folder without asking.</div>"), 'the exact words');
  assert(/<a href="#central" data-goto="central">everywhere<\/a>/.test(h) && h.includes('id="central"') === false, 'everywhere links to the section below');
  assert(T.pageHtml(view(), { title: 'x', all: true, rows: [] }, {}).includes('id="central"'));
  assert(t.includes("A file or command in another folder follows that folder's."));
  assert((h.match(/everywhere/g) || []).length === 5, 'the central five say everywhere');
  assert(/data-place[^>]*data-path="\/git"/.test(h) && /data-place[^>]*data-path="\/git\/agentic-works"/.test(h), 'workspace and copy places are links');
  assert(/data-kind="copy"/.test(h) && /data-kind="workspace"/.test(h));
  assert(t.includes('(this copy)'));
  assert(/asks/.test(text(T.tabHtml(view(), {}))) && text(h).includes('asks'), 'a switch off says asks');
  assert(t.includes("deny and ask rules"), 'Claude Code\'s own rules still win');
  // the Repos part off: no links on the per-folder rows
  const off = T.tabHtml(view(), { reposOn: false });
  assert(!off.includes('data-place'), 'no links with the Repos part off');
  assert(text(off).includes('/git/agentic-works'), 'the place is still named');
  // modes
  assert(/no switch answers/i.test(text(T.tabHtml(view({ mode: 'plan' }), {}))), 'plan');
  assert(/never asks/i.test(text(T.tabHtml(view({ mode: 'bypassPermissions' }), {}))), 'bypass');
  assert(/edits[^.]*without asking/i.test(text(T.tabHtml(view({ mode: 'acceptEdits' }), {}))), 'edits');
  assert(text(T.tabHtml(view({ mode: 'acceptEdits' }), {})).includes('mode: Edits'));
  assert(!/no switch answers|never asks, so/i.test(t), 'Ask names no mode line');
  // a tab outside every workspace, tmp, a broken store
  const none = text(T.tabHtml(view({ rows: rows({ read: { kind: 'none', place: null, value: false } }) }), { reposOn: true }));
  assert(none.includes('no workspace'));
  assert(T.tabHtml(view({ broken: true }), {}).includes('could not be read'));
  assert(!T.tabHtml(view({ rows: rows({ read: { kind: 'tmp', place: '/tmp' } }) }), { reposOn: true }).includes('data-path="/tmp"'), 'tmp has no tab to link to');
  // escaping
  const bad = T.tabHtml(view({ name: '<b>x</b>', workdir: '/a"b<i>' }), {});
  assert(!bad.includes('<b>x') && !bad.includes('<i>'), 'escaped');
  assert(text(T.tabHtml(null, { reposOn: true })).includes('No Claude tab open.'));
}

// ---- final review 3 and 2: places with ~, a copy by the Repos part's own path and repo, a copy's off named
{
  const fs = require('fs'), os = require('os'), path = require('path');
  const home = '/home/lee';
  const hv = view({ workdir: '/home/lee/git/agentic-works', rows: rows({ read: { place: '/home/lee/git' }, commit: { place: '/home/lee/git/agentic-works' }, push: { place: '/home/lee/git/agentic-works' } }) });
  const h = T.tabHtml(hv, { reposOn: true, home }), t = text(h);
  assert(t.includes('working in ~/git/agentic-works'), 'the heading with ~: ' + t);
  assert(/data-path="\/home\/lee\/git"[^>]*>~\/git<\/a>/.test(h), 'a workspace place prints with ~, its link keeps the path');
  assert(!/>\/home\/lee/.test(h), 'no place prints home in full');
  // a copy matched to the Repos part's copy by case-folded real path: its path for the link, its repo named
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ptab-'));
  fs.mkdirSync(path.join(tmp, 'real', 'widgets'), { recursive: true });
  fs.symlinkSync(path.join(tmp, 'real'), path.join(tmp, 'link'));
  const realW = fs.realpathSync(path.join(tmp, 'real', 'widgets')), linkW = path.join(tmp, 'link', 'widgets');
  const cvw = view({ rows: rows({ push: { kind: 'copy', place: realW, value: false } }) });
  const m = T.tabHtml(cvw, { reposOn: true, copies: [{ path: linkW, repo: 'acme/widgets' }] });
  assert(m.includes(`data-kind="copy" data-path="${linkW}"`), 'the Repos part\'s own path is the link: ' + m);
  assert(text(m).includes('acme/widgets'), 'the copy\'s repo is named');
  const folded = T.tabHtml(view({ rows: rows({ push: { kind: 'copy', place: '/nowhere-ptab/Widgets', value: false } }) }), { reposOn: true, copies: [{ path: '/nowhere-ptab/widgets', repo: 'acme/widgets' }] });
  assert(folded.includes('data-path="/nowhere-ptab/widgets"'), 'matched case-folded');
  // a copy the Repos part does not list: plain text, as nothing would open
  const unknown = T.tabHtml(view({ rows: rows({ push: { kind: 'copy', place: '/nowhere-ptab/other', value: false } }) }), { reposOn: true, copies: [] });
  assert(!unknown.includes('data-path="/nowhere-ptab/other"') && text(unknown).includes('/nowhere-ptab/other'));
  fs.rmSync(tmp, { recursive: true, force: true });
  // a copy inside the tab's folder with a command's row off: the row asks and says why
  const off = text(T.tabHtml(view({ workdir: '/home/lee/git', rows: rows({ push: { kind: 'workspace', place: '/home/lee/git', value: false, offIn: '/home/lee/git/widgets' } }) }), { reposOn: true, home }));
  assert(off.includes('~/git/widgets has it off; a command that names no folder asks'), off);
}

// ---- For every tab
{
  const cv = (vals, o = {}) => ({ title: 'Acme AI Gateway', all: vals.every(Boolean) ? true : vals.every((v) => !v) ? false : 'mixed',
    rows: ID.slice(5).map((id, i) => ({ id, label: LABEL[i + 5], value: vals[i] })), ...o });
  const h = T.centralHtml(cv([true, true, true, true, true]));
  assert.strictEqual((h.match(/role="switch"/g) || []).length, 6, 'five and All');
  assert.strictEqual((h.match(/<span class="knob"><\/span><\/button>/g) || []).length, 6, 'each with its knob (note 101, One switch for every tab)');
  assert(h.includes('Acme AI Gateway') && h.includes('For every tab'));
  assert(/data-row="all"[^>]*data-value="false"/.test(h), 'All on: a click turns every one off');
  assert(/data-row="web"[^>]*data-value="false"/.test(h));
  const m = T.centralHtml(cv([true, false, true, true, true]));
  assert(/aria-checked="mixed"[^>]*data-row="all"|data-row="all"[^>]*aria-checked="mixed"/.test(m), 'All is mixed when they differ');
  assert(/data-row="all"[^>]*data-value="true"/.test(m) && /data-row="web"[^>]*data-value="true"/.test(m));
  assert(T.centralHtml(cv([false, false, false, false, false], { broken: true })).includes('could not be read'));
}

// ---- the panel host
(async () => {
  const sent = [], handlers = {}, calls = [], sets = [];
  let disposed = false, onDispose, revealed = 0, created = 0;
  const panel = { title: '', reveal() { revealed++; }, onDidDispose(f) { onDispose = f; }, dispose() { disposed = true; },
    webview: { options: null, html: '', cspSource: 'csp:', asWebviewUri: (u) => 'uri:' + u.path, postMessage: async (m) => { sent.push(m); return true; }, onDidReceiveMessage(f) { handlers.msg = f; } } };
  let serializer;
  const vscode = { ViewColumn: { Beside: -2 }, Uri: { joinPath: (b, n) => ({ path: b.path + '/' + n }) },
    window: { createWebviewPanel: (...a) => { created++; calls.push(a); return panel; }, registerWebviewPanelSerializer: (t, s) => { serializer = [t, s]; return { dispose() {} }; } },
    commands: { getCommands: async () => ['gannet.openPermissions', 'gannet.copies'] } };
  let tab = { name: 'works2', workdir: '/git/agentic-works', mode: 'default' }; const asked = [];
  const permissions = { tabView: (a) => ({ ...a, rows: rows({ commit: { place: '/nowhere-ptab/agentic-works' } }) }), centralView: () => ({ title: 'Claude', all: true, rows: ID.slice(5).map((id, i) => ({ id, label: LABEL[i + 5], value: true })) }),
    setCentral: async (r, v) => { sets.push([r, v]); } };
  const run = async (id, a) => { asked.push([id, a]); if (id === 'gannet.copies') return [{ path: '/nowhere-ptab/Agentic-Works', repo: 'acme/agentic-works' }]; };
  const P = T.createPermissionsTab({ vscode, permissions, run, media: { path: '/m' }, tabOf: (sid) => { asked.push(['tabOf', sid]); return tab; } });
  assert.strictEqual(serializer[0], 'perch.permissions');
  await P.open('s1');
  assert.strictEqual(created, 1);
  assert(/Content-Security-Policy/.test(panel.webview.html) && /nonce-/.test(panel.webview.html) && !/unsafe/.test(panel.webview.html));
  assert.strictEqual(calls[0][2], vscode.ViewColumn.Beside);
  await handlers.msg({ type: 'ready' });
  const last = () => sent[sent.length - 1];
  assert.strictEqual(last().type, 'html'); assert(last().html.includes('This tab: works2'));
  assert(asked.some((a) => a[0] === 'tabOf' && a[1] === 's1'), 'the menu named its tab');
  assert(asked.some((a) => a[0] === 'gannet.copies'), 'the Repos part\'s copies are asked for');
  assert(last().html.includes('data-path="/nowhere-ptab/Agentic-Works"') && last().html.includes('acme/agentic-works'), 'a copy by the Repos part\'s path and repo');
  // opening again shows the same panel, for another tab
  await P.open('s2'); assert.strictEqual(created, 1); assert.strictEqual(revealed, 1);
  assert(asked.some((a) => a[0] === 'tabOf' && a[1] === 's2'));
  // a click on a switch
  await handlers.msg({ type: 'set', row: 'web', value: false });
  assert.deepStrictEqual(sets.pop(), ['web', false]);
  await handlers.msg({ type: 'set', row: 'bogus', value: 'x' }); assert.strictEqual(sets.length, 0, 'a value that is no boolean is not set');
  await handlers.msg({ type: 'set', row: 'all', value: true }); assert.deepStrictEqual(sets.pop(), ['all', true]);
  // a place opens that tab
  await handlers.msg({ type: 'place', kind: 'copy', path: '/git/agentic-works' });
  assert.deepStrictEqual(asked.pop(), ['gannet.openPermissions', { path: '/git/agentic-works' }]);
  await handlers.msg({ type: 'place', kind: 'central', path: '/x' }); assert(asked[asked.length - 1][0] !== 'gannet.openPermissions' || asked[asked.length - 1][1].path !== '/x');
  // no Claude tab
  tab = null; await P.refresh(); assert(/No Claude tab open\./.test(last().html));
  // refresh with nothing changed posts nothing more
  const n = sent.length; await P.refresh(); assert.strictEqual(sent.length, n);
  // the Repos part off: no links
  vscode.commands.getCommands = async () => ['x']; tab = { name: 'w', workdir: '/git/a', mode: 'plan' }; await P.refresh();
  assert(!last().html.includes('data-place'));
  // a tab that comes back after a reload
  onDispose(); await P.open(); assert.strictEqual(created, 2, 'closed: opened anew');
  const extra = { ...panel, dispose() { disposed = true; }, webview: panel.webview };
  await serializer[1].deserializeWebviewPanel(extra, {}); assert(disposed, 'a second one is closed');
  P.dispose();

  // where it opens (Sean, 2026-12-06: "when i click permissions, it splits the middle window and opens up. can we not
  // split the window?"): where a file would open, never among the chats, as a workspace's or a copy's tab does
  // (column.js): the group in front when it is not the chats'; else the lowest that is not; beside only when every
  // group is the chats'
  {
    const CHAT = 'mainThreadWebview-perch.session', REPO = 'mainThreadWebview-gannet.repo';
    const opensIn = async (groups) => {
      const made = [];
      const fresh = () => ({ title: '', reveal() {}, onDidDispose() {}, dispose() {}, webview: { options: null, html: '', cspSource: 'csp:',
        asWebviewUri: (u) => 'uri:' + u.path, postMessage: async () => true, onDidReceiveMessage() {} } });
      const all = groups.map(([viewColumn, isActive, ...types]) => ({ viewColumn, isActive, tabs: types.map((viewType) => ({ input: { viewType } })) }));
      const v = { ...vscode, window: { tabGroups: { all }, createWebviewPanel: (...a) => { made.push(a[2]); return fresh(); },
        registerWebviewPanelSerializer: () => ({ dispose() {} }) } };
      const Q = T.createPermissionsTab({ vscode: v, permissions, run, media: { path: '/m' }, tabOf: () => tab });
      await Q.open(); Q.dispose();
      assert.strictEqual(made.length, 1);
      return made[0];
    };
    assert.strictEqual(await opensIn([[1, true, REPO], [2, false, CHAT]]), 1, 'from a repo\'s tab: a tab in its group, no split');
    assert.strictEqual(await opensIn([[1, false, REPO], [2, true, CHAT, CHAT]]), 1, 'from a Claude tab\'s menu: the group that is not the chats\'');
    assert.strictEqual(await opensIn([[1, false, CHAT], [2, false, ''], [3, true, CHAT]]), 2, 'the lowest group that is not the chats\'');
    assert.strictEqual(await opensIn([[1, true, CHAT]]), vscode.ViewColumn.Beside, 'only chats: beside them, never among them');
    // a chat and then a repo's tab in the group in front (agents.lockGroup off): not the chats', as every tab counts
    assert.strictEqual(await opensIn([[1, false, CHAT], [2, true, CHAT, REPO]]), 2, 'a chat and a repo\'s tab in front: there, no split');
  }

  // ---- a page of it in another window (note 225): drawn as the tab is and beside it, each with what is its own: the
  // chat that it was opened for, what it showed last, and its turn to be drawn
  {
    const page = (cspSource) => {
      const got = [], webview = { options: null, html: '', cspSource, asWebviewUri: (u) => cspSource + '/r' + u.path, onDidReceiveMessage(f) { p.fire = f; }, postMessage: async ({ html }) => { got.push(html); return true; } };
      const p = { webview, got, reveal() {}, dispose() { p.closed(); }, onDidDispose(f) { p.closed = f; } };
      return p;
    };
    const made = [], ran = [], chats = { s1: 'Release notes', s2: 'Keys' }, on = { web: true }, settle = () => new Promise((r) => { setTimeout(r, 5); });
    const v = { ...vscode, window: { ...vscode.window, createWebviewPanel: () => { made.push(page('csp:')); return made.at(-1); } }, commands: { getCommands: async () => ['gannet.openPermissions'] } };
    const Q = T.createPermissionsTab({ vscode: v, media: { path: '/m' }, run: async (...x) => { ran.push(x); },
      permissions: { tabView: (x) => ({ ...x, rows: [] }), centralView: () => ({ title: 'Claude', rows: [{ id: 'web', label: 'Fetch from the web', value: on.web }] }), setCentral: async (row, value) => { on[row] = value; } },
      // the tab asked for; or the one used last, unless it is asked for `only` that
      tabOf: (sid, only) => (chats[sid] || !only ? { name: chats[sid] || 'the one used last', workdir: '/w', mode: 'default' } : null) });
    /** What each page was sent since: whose tab it is, and the switch. */
    const shown = (...pages) => pages.map(({ got }) => got.splice(0).map((h) => [/This tab: (.*?), working/.exec(h)?.[1] || /No Claude tab open/.exec(h)[0], /data-row="web"[^>]*aria-checked="(\w+)"/.exec(h)[1]]));
    // with no tab here: its HTML goes by what the other window's webview says of addresses, and it is drawn once it is
    // ready
    const a = page('https://web'), A = Q.guest(a, 's1');
    assert(a.webview.html.includes('src="https://web/r/m/permissionsTab.js"') && a.webview.html.includes('href="https://web/r/m/permissionsTab.css"') && a.webview.html.includes('style-src https://web;'), a.webview.html);
    assert.deepStrictEqual([a.webview.options, made.length, shown(a)], [{ enableScripts: true, localResourceRoots: [{ path: '/m' }] }, 0, [[]]]);
    await A.message({ type: 'ready' }); await Q.follow(); assert.deepStrictEqual(shown(a), [[['Release notes', 'true']]]);
    // the tab here, for another chat; then a second window's page of the first one: sent, though that shows the same
    await Q.open('s2'); const [own] = made; await own.fire({ type: 'ready' }); assert.deepStrictEqual(shown(own, a), [[['Keys', 'true']], []]);
    const b = page('https://ssh'), B = Q.guest(b, 's1'); await B.message({ type: 'ready' }); await Q.refresh(); assert.deepStrictEqual(shown(own, a, b), [[], [], [['Release notes', 'true']]]);
    // VS Code starts a page's script anew, as it does for a tab that goes to a window of its own: it is sent the same
    // again, and no other page is
    await own.fire({ type: 'ready' }); assert.deepStrictEqual(shown(own, a, b), [[['Keys', 'true']], [], []]); await A.message({ type: 'ready' }); assert.deepStrictEqual(shown(own, a, b), [[], [['Release notes', 'true']], []]);
    // two draws at once, of which the second has its answers first: what a page is sent last is how things are now
    const { getCommands } = v.commands, held = [], answered = async () => { while (held.length) { held.pop()(); await settle(); } }; v.commands.getCommands = () => new Promise((done) => { held.push(() => done([])); });
    for (const x of [false, true]) { on.web = x; Q.refresh(); await settle(); } await answered(); assert.deepStrictEqual(shown(own, a, b).map((x) => x.at(-1)), [['Keys', 'true'], ['Release notes', 'true'], ['Release notes', 'true']]);
    // a page that goes while it is drawn is sent nothing more
    { const x = page('https://web'), X = Q.guest(x, 's1'); X.message({ type: 'ready' }); await settle(); X.dispose(); await answered(); assert.deepStrictEqual(shown(x), [[]]); } v.commands.getCommands = getCommands;
    // a switch, clicked in any of them, shows in all
    await A.message({ type: 'set', row: 'web', value: false }); assert.deepStrictEqual([on.web, shown(own, a, b)], [false, [[['Keys', 'false']], [['Release notes', 'false']], [['Release notes', 'false']]]]);
    await own.fire({ type: 'set', row: 'web', value: true }); assert.deepStrictEqual([on.web, shown(own, a, b)], [true, [[['Keys', 'true']], [['Release notes', 'true']], [['Release notes', 'true']]]]);
    // he turns to another chat here: this window's own tab goes along, and no other window's page
    await Q.follow(); assert.deepStrictEqual(shown(own, a, b), [[['the one used last', 'true']], [], []]);
    // a place is a page of this window's: a click on one opens it from the tab here alone
    const place = { type: 'place', kind: 'copy', path: '/w/a' }; await A.message(place); assert.deepStrictEqual(ran, []); await own.fire(place); assert.deepStrictEqual(ran, [['gannet.openPermissions', { path: '/w/a' }]]);
    // one that takes no more holds up none of the others; nor is one drawn that has gone
    b.webview.postMessage = () => new Promise(() => {}); on.web = false; Q.refresh(); await settle(); assert.deepStrictEqual(shown(own, a), [[['the one used last', 'false']], [['Release notes', 'false']]]);
    B.dispose(); let late = 0; b.webview.postMessage = async () => { late++; }; const c = page('https://web'), C = Q.guest(c, 's2'); await C.message({ type: 'ready' }); C.dispose(); shown(c); on.web = true; await Q.refresh();
    assert.deepStrictEqual([shown(own, a, c), late], [[[['the one used last', 'true']], [['Release notes', 'true']], []], 0]);
    // its chat is closed, or it was opened for none: it never shows another's
    delete chats.s1; await Q.refresh(); assert.deepStrictEqual(shown(own, a), [[], [['No Claude tab open', 'true']]]);
    const d = page('https://web'); await Q.guest(d, null).message({ type: 'ready' }); assert.deepStrictEqual(shown(d), [[['No Claude tab open', 'true']]]);
    // the tab here closed: theirs go on, till the part stops
    own.dispose(); await A.message({ type: 'set', row: 'web', value: false }); assert.deepStrictEqual(shown(own, a), [[], [['No Claude tab open', 'false']]]);
    v.commands.getCommands = () => new Promise((done) => { held.push(() => done([])); }); A.message({ type: 'ready' }); await settle(); Q.dispose(); await answered(); assert.deepStrictEqual(shown(a), [[]]);
    await A.message({ type: 'ready' }); await A.message({ type: 'set', row: 'web', value: true }); assert.deepStrictEqual([shown(a), on.web], [[[]], false]);
  }
  console.log('PERMISSIONS TAB OK'); process.exitCode = 0;
})().catch((e) => { console.error(e); process.exit(1); });
