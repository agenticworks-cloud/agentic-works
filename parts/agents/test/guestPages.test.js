'use strict';
// Pages of this window's chats that other windows show (note 225): src/guestPages.js, and what the host does for them.
// One host on the stubs, its tabs in editors, and made-up guests: a test hands `guests.said` what a connection of
// src/windowLink.js would, and each guest keeps what it is sent. No model calls: the agents are fakes.
// a run that stops before it prints 'GUEST PAGES OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
// every activation writes under HOME, so the run has a HOME of its own before anything is required, and no folder of a
// developer's
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'perch-guests-'));
for (const k of ['CLAUDE_CONFIG_DIR', 'AGENTIC_WORKS_USAGE_DIR', 'AGENTIC_WORKS_LIMITS_DIR', 'AWS_PROFILE', 'AWS_REGION']) delete process.env[k];
const assert = require('assert');
const { createHash } = require('crypto');
const fs = require('fs'), os = require('os'), path = require('path');
const v8 = require('v8'), vm = require('vm');
const { install, fakeView, flush, knobs } = require('./stubs');
const { filesBlock } = require('../src/chips');
const { labelOf } = require('../src/itemLines');

const CLAUDE_ICON = { file: '/ext/anthropic.claude-code/resources/claude-logo.svg' };   // the stubs' Claude Code's own
/** The icon of OpenAI's extension in the window `m`: the file that its own manifest names. */
const codexIcon = (m) => { const e = m.vscode.extensions.getExtension('openai.chatgpt'); return { file: `${e.extensionPath}/${e.packageJSON.icon}` }; };

/** A window connected to this one, as src/windowLink.js gives it; `sent` has all it was sent, as it comes there. */
const guest = (pid, how = 'browser') => {
  const sent = [];
  return { pid, version: '1.2.0', number: 1, window: 'works', how, same: true, sent,
    send: (m) => { sent.push(JSON.parse(JSON.stringify(m))); return true; },
    posts: (page) => sent.filter((m) => m.t === 'post' && m.page === page).map((m) => m.msg),
    of: (t) => sent.filter((m) => m.t === t) };
};

/**
 * This window, named works, on a new machine and with its tabs in editors. `options` are install's; `state` is what the
 * window had before a reload.
 */
async function office({ state, config, ...options } = {}) {
  const m = install(state, { config: { newTabs: 'editor', ...config }, ...options }); await flush();
  m.vscode.workspace.name = 'works';
  const { guests } = m.perch; let n = 0;
  const o = {
    m, guests,
    /** A new chat in a tab of its own, with its page (`panel`). */
    tab(kind = 'Claude') { const s = m.commands['perch.new' + kind](), panel = m.ui.panels.at(-1); panel.fire({ type: 'ready' }); return { s, sid: s.id, panel }; },
    /** What a window sends to have a page of chat `sid`. */
    open: (g, sid, x = {}) => guests.said(g, { t: 'open', page: null, next: 'k1', chat: sid, have: null, puts: 0, csp: 'https://web', base: 'https://web/r', remotes: [], seen: { visible: true, active: true }, ...x }),
    /** What a page there says; and what its window has for the box of it, by the next number. */
    say: (g, page, msg, front) => guests.said(g, { t: 'say', page, msg, ...(front === undefined ? {} : { front }) }),
    add: (g, page, x) => guests.said(g, { t: 'add', page, n: ++n, ...x }),
    /** Page `key` of chat `sid`, shown by `g` and ready; `g.sent` begins after that. */
    page(g, sid, key = 'k1', x = {}) { o.open(g, sid, { next: key, ...x }); o.say(g, key, { type: 'ready' }); g.sent.length = 0; },
    /** What a window sends to have the permission switches of this one (note 710), with chat `chat` under This tab. */
    switches: (g, chat, x = {}) => guests.said(g, { t: 'open', permissions: true, page: null, next: 'p1', chat, csp: 'https://web', base: 'https://web/r', ...x }),
    /** The lines the log has got since the last call. */
    logged: () => m.ui.traces.splice(0).filter((l) => l.includes('other windows:')),
  };
  return o;
}
/** A folder of files: `file` makes one there, by its name, and gives its path. */
const files = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-guests-files-'));
  return { dir, file: (name) => { const f = path.join(dir, name); fs.writeFileSync(f, name); return f; } };
};
/** What is in front in the other window, as that says it; and the file in front in this one, in its editor. */
const THERE = { block: '\n\n<ide_context>\nActive file: web.js\n</ide_context>', tag: 'web.js', what: 'file web.js', file: '/work/app/web.js' };
const HERE = { document: { uri: { scheme: 'file', fsPath: '/work/app/office.js' }, languageId: 'javascript', getText: () => '' } };
const AWAY = { seen: { visible: false, active: false } };   // of a page that isn't in view in its window
const PIC = { mime: 'image/png', data: 'iVBORw0KGgo=' };
const TLDR = { lines: ['Ana wants the login page mended first.'], count: 3, unit: 'message', to: '2026-12-01T10:00:00.000Z', at: '2026-12-01T10:05:00.000Z' };   // as an item's record keeps one
/** What a page was sent, in short: an event by its kind, anything else by its type. */
const kinds = (msgs) => msgs.map((x) => (x.type === 'event' ? x.ev.kind : x.type));
/** What of it is for its box: the events that put words there. And the files box `b` has, a chat's or an entry's. */
const box = (msgs) => msgs.filter((x) => x.type === 'event' && ['insert', 'append', 'line', 'fill'].includes(x.ev.kind)).map((x) => x.ev);
const paths = (b) => b.chips.map((c) => c.path);
/** What the log has more for something that doesn't fit: its `line`, but where that is among the ones it `had`. */
const first = (had, line) => { const more = had.has(line) ? [] : [line]; had.add(line); return more; };
/** Agent `a`'s turn is refused: by the org, as another account's session; by Codex's provider, as another's thread. */
const refuse = (a) => { a.ended = true; a.emit({ kind: 'error', text: 'This session belongs to another account, so nothing was sent.' }); a.emit({ kind: 'busy', busy: false }); };
const cross = (a) => { a.emit({ kind: 'crossed' }); a.running = false; a.held = null; a.emit({ kind: 'busy', busy: false }); };
/** A chat of Codex's opened from the list, and what its window has for that; `lost`: that its record can't be read. */
const THREAD = { past: { transcripts: { 'thr-o': { events: [{ kind: 'user', text: 'plan' }, { kind: 'text', text: 'Three steps.' }], earlier: 0 } } } };
const thread = ({ m }) => { const s = m.perch.resumeSession({ kind: 'codex', id: 'thr-o', title: 'Release' }), panel = m.ui.panels.at(-1); panel.fire({ type: 'ready' }); panel.fire({ type: 'frame', focused: 1 }); return { s, sid: s.id, panel }; };
const lost = ({ m }) => { m.store.transcripts = { 'thr-o': new Error('EIO: i/o error, read') }; };
const signedOut = ({ m }) => { m.box.codexLoggedIn = false; };
/** The agent asks for leave, or a question, as `ev` says; the promise of its answer. */
const ask = (s, ev) => { const answer = s.agent.o.askPermission({ id: ev.id }); s.agent.emit(ev); return answer; };

(async () => {
  // ---- opening a chat: the page comes whole, for the window that shows it
  {
    const icons = { 'anthropic.claude-code': { __root: '/tmp/a b', icon: 'big.png', contributes: { viewsContainers: { activitybar: [{ id: 'c', icon: 'c#d%e.svg' }] } } } };
    const o = await office({ extensions: icons, workspaceFolders: ['/work/app'] }), { s, sid, panel } = o.tab(), g = guest(4711);
    await o.m.perch.setTitle(s, 'Rotate the keys');
    o.open(g, sid);
    const [{ html, stamp, roots, ...page }] = g.of('page');
    assert.deepStrictEqual([g.sent.filter((x) => x.t !== 'post').length, page], [1, { t: 'page', page: 'k1', same: false, title: 'Rotate the keys', icon: { file: '/tmp/a b/c#d%e.svg' }, folder: '/work/app',
      known: false, taken: 0, waits: [], added: 0, missed: [] }]);
    assert.ok(/^[0-9a-f]{64}$/.test(stamp) && html.includes('img-src https://web data:;') && !html.includes('vscode-resource'));
    assert.ok(html.includes('url("https://web/r/tmp/a%20b/c%23d%25e.svg")') && roots.includes('/tmp/a b') && roots.includes('/ext/fennets.perch'), JSON.stringify(roots));
    // the page says which window runs the chat, and has its key; the office's own page has neither
    assert.ok(html.includes('SHARED = {"window":"works (desktop)","key":"k1"};') && panel.webview.html.includes('SHARED = null;'));
    // the stamp is of all but what each page has of its own, so that it says whether a page is as one made now would be
    const nonce = /'nonce-([0-9a-f]{32})'/.exec(html)[1], bare = html.replaceAll(nonce, '').replace('"key":"k1"', '"key":""');
    assert.strictEqual(createHash('sha256').update(bare).digest('hex'), stamp);
    const others = [{ next: 'k2' }, { next: 'k3', csp: 'https://other' }, { next: 'k4', base: 'https://web/q' }];
    for (const x of others) o.open(g, sid, x);
    const [, two, three, four] = g.of('page');
    assert.deepStrictEqual([two.page, two.stamp, three.stamp === stamp, four.stamp === stamp, two.html.includes(nonce)], ['k2', stamp, false, false, false]);
    assert.deepStrictEqual([o.guests.all().map((e) => e.key), o.guests.of(sid).length, o.guests.get('k2').sid, o.guests.get('k9')], [['k1', 'k2', 'k3', 'k4'], 4, sid, undefined]);
    o.m.perch.dispose();
  }
  // each vendor's tab has its own icon, and the page says how this window is open
  {
    const o = await office({ uiKind: 2 }), claude = o.tab(), codex = o.tab('Codex'), g = guest(4711);
    o.open(g, claude.sid); o.open(g, codex.sid, { next: 'k2' });
    assert.deepStrictEqual(g.of('page').map((x) => x.icon), [CLAUDE_ICON, codexIcon(o.m)]);
    assert.ok(g.of('page')[0].html.includes('"window":"works (browser)"'));
    assert.deepStrictEqual([o.guests.of(claude.sid), o.guests.of(codex.sid)].map((l) => l.map((e) => e.key)), [['k1'], ['k2']]);
    // a chat that isn't there has ended, for the key the tab has: none yet, or that of the page it shows
    o.open(g, 'no-chat', { next: 'k3' }); o.open(g, 'no-chat', { page: 'k0', next: 'k4' });
    assert.deepStrictEqual([g.of('ended'), o.guests.all().length], [[{ t: 'ended', page: 'k3' }, { t: 'ended', page: 'k0' }], 2]);
    // a workspace's name is no markup in the page's script
    o.m.vscode.workspace.name = '</script>'; o.open(g, claude.sid, { next: 'k5' });
    assert.ok(g.of('page').at(-1).html.includes('SHARED = {"window":"\\u003c/script> (browser)"'));
    o.m.perch.dispose();
  }

  // ---- ready: the page gets what an own one gets as it gets ready, and everything the chat has said
  {
    const allowed = 'ab'.repeat(32);
    const o = await office({ config: { 'secretCheck.enabled': true, 'secretCheck.ignore': ['^demo-'] }, globals: { 'perch.secretCheck.allowed': [allowed] } });
    const { s, sid, panel } = o.tab(), other = o.tab(), g = guest(4711); await flush();
    s.send('hello');
    panel.got.length = 0; panel.fire({ type: 'ready' }); const own = panel.got.splice(0);
    o.open(g, sid); o.open(g, sid, { next: 'k2' });
    o.m.perch.sendTabs(); o.m.perch.raw({ type: 'x' }); s.view.sendEvent(sid, { kind: 'x' });
    assert.deepStrictEqual([s.view.sendTo('k1', sid, { kind: 'x' }), g.posts('k1'), o.guests.get('k1').ready], [false, [], false]);   // nothing before that
    panel.got.length = 0; other.panel.got.length = 0;
    o.say(g, 'k1', { type: 'ready' });
    assert.deepStrictEqual([kinds(g.posts('k1')), g.posts('k2')], [['tabs', 'meter', 'budget', 'commands', 'linkRules', 'secretCheck', 'indexing', 'clear', ...s.history.map((ev) => ev.kind), 'busy', 'status'], []]);
    assert.deepStrictEqual(g.posts('k1'), own);
    const [tabs] = g.posts('k1'), secret = g.posts('k1').find((x) => x.type === 'secretCheck');
    assert.deepStrictEqual([tabs.single, tabs.active, tabs.tabs.map((t) => t.id), secret.ignore, secret.allowed], [true, sid, [sid], ['^demo-'], [allowed]]);
    assert.ok(s.history.length > 1 && s.history[0].kind === 'user', JSON.stringify(s.history));
    // the office's own pages get their tabs again, and no more
    assert.deepStrictEqual([kinds(panel.got), kinds(other.panel.got)], [['tabs'], ['tabs']]);
    // and an own page that gets ready is told everything, not the guest's
    g.sent.length = 0; panel.fire({ type: 'ready' });
    assert.deepStrictEqual(kinds(g.posts('k1')), ['tabs']);
    // the tab used last is one used here, whatever is done elsewhere
    other.panel.fire({ type: 'setModel', sid: other.sid, value: '' }); o.say(g, 'k1', { type: 'setModel', sid, value: '' });
    assert.deepStrictEqual([o.m.perch.lastFocus, o.m.perch.lastClaude], [other.sid, other.sid]);
    o.m.perch.dispose();
  }
  // what waits for a chat's own page waits on: words for its box, what was dictated for it, and the list of profiles it
  // is to open
  {
    const o = await office({ profiles: [] }), s = o.m.commands['perch.newClaude'](), panel = o.m.ui.panels.at(-1), g = guest(4711), resent = [];
    o.m.perch.voice.resend = (sid) => resent.push(sid); o.m.perch.deliver(s.id, 'Look at this');
    const has = (msgs) => ['fill', 'openProfiles'].filter((k) => kinds(msgs).includes(k));
    assert.strictEqual(s.askProfile, true);   // it has no profile, and no page yet
    o.open(g, s.id); o.say(g, 'k1', { type: 'ready' });
    assert.deepStrictEqual([s.askProfile, s.prefill, resent, kinds(g.posts('k1')).slice(-3)], [true, 'Look at this', [], ['clear', 'busy', 'status']]);
    // the list opened there, for a message that waits, is another
    o.m.perch.openProfiles(s, 'k1'); assert.deepStrictEqual([has(g.posts('k1')), s.askProfile], [['openProfiles'], true]);
    g.sent.length = 0; panel.fire({ type: 'ready' });
    assert.deepStrictEqual([s.askProfile, s.prefill, resent, has(panel.got), panel.events(s.id)[1], has(g.posts('k1'))], [false, '', [s.id], ['fill', 'openProfiles'], { kind: 'fill', text: 'Look at this' }, []]);
    o.m.perch.dispose();
  }
  // so does the keyboard for the box of a new one (note 221): VS Code isn't asked for its focus, nor the side bar brought
  // in sight, for a page that another window shows
  {
    const o = await office(), s = o.m.commands['perch.newClaude'](), v = fakeView(), g = guest(4711); let shown = 0;
    v.view.show = () => { shown += 1; }; o.m.registered['perch.main'].resolveWebviewView(v.view);
    o.open(g, s.id); o.say(g, 'k1', { type: 'ready' });
    assert.deepStrictEqual([s.focusBox, kinds(g.posts('k1')).slice(-3), shown], [true, ['clear', 'busy', 'status'], 0]);
    o.m.perch.dispose();
  }

  // ---- a chat speaks for itself alone: nothing comes of what a page says of another chat, nor of what names a page
  // that isn't open there, or that another window opened
  {
    const o = await office(), { sid } = o.tab(), other = o.tab(), g = guest(4711), h = guest(4712);
    o.page(g, sid); o.page(h, sid, 'k2'); o.logged(); g.sent.length = 0;
    other.s.send('hold'); const { model } = other.s, before = JSON.stringify([other.s.toState(), other.s.history]);
    g.sent.length = 0; h.sent.length = 0;
    const had = new Set(), left = (page, msg, why) => { o.say(g, page, msg); assert.deepStrictEqual(o.logged().map((l) => l.replace(/^.*?left /, '')), first(had, why)); };
    for (const msg of [{ type: 'setModel', value: 'haiku' }, { type: 'stop' }, { type: 'send', text: 'go', n: 1 }]) left('k1', { ...msg, sid: other.sid }, '"say": it is for another chat');
    for (const k of ['k9', 'k2']) left(k, { type: 'setModel', sid, value: 'haiku' }, '"say": its page isn\'t open there');
    assert.deepStrictEqual([JSON.stringify([other.s.toState(), other.s.history]), other.s.agent.interrupted, model, o.m.perch.get(sid).model, g.sent, h.sent], [before, 0, '', '', [], []]);
    o.m.perch.dispose();
  }

  // ---- a guest that sends nonsense: it is left, and logged without a word of it; the guest's page goes on
  {
    const o = await office(), { sid } = o.tab(), g = guest(4711), other = guest(4712);
    o.open(g, sid);
    const good = { open: { t: 'open', page: null, next: 'k2', chat: sid, have: null, puts: 0, csp: 'https://web', base: 'https://web/r', remotes: [], seen: { visible: true, active: true } },
      close: { t: 'close', page: 'k1' }, say: { t: 'say', page: 'k1', msg: { type: 'stop', sid } }, add: { t: 'add', page: 'k1', n: 1, text: 'SECRET', how: 'insert' }, seen: { t: 'seen', page: 'k1', visible: false, active: false },
      do: { t: 'do', page: 'k1', run: 'stop', args: {} } };
    const forChat = (run, args, x = {}) => ({ t: 'do', chat: sid, run, args, ...x }), noCount = [undefined, null, '1', -1, 1.5, Infinity, {}, true];
    // for each field, what doesn't fit there; undefined is one that is missing
    const wrong = {
      open: { page: [undefined, 7, {}, ''], next: [undefined, null, 7, {}, ''], chat: [undefined, null, 7, {}, ''], have: [undefined, 7, {}, ''], csp: [undefined, null, {}, ''], base: [undefined, null, {}, ''], remotes: [undefined, null, 'a', {}, [7], ['a', {}]],
        seen: [undefined, null, true, [], { visible: true }, { active: true }, { visible: 1, active: true }, { visible: true, active: 'yes' }], puts: noCount },
      close: { page: [undefined, null, 7, {}, ''] },
      say: { page: [undefined, null, 7, {}, ''], msg: [undefined, null, 7, 'ready', [], {}, { type: 7 }, { type: '' }, { type: 'stop', sid: {} }, { type: 'stopTask', sid, task: { toString: 1 } }, { type: 'atQuery', sid, q: ['SECRET'] },
        { type: 'send', sid, text: 'SECRET', images: 'a' }, { type: 'send', sid, text: 'a', chips: 7 }, { type: 'drop', sid, uris: 'file:///a' }, { type: 'findFiles', sid, paths: null }, { type: 'newGroup', ids: 7 }, { type: 'newGroup', ids: [], due: 'a' }, { type: 'permission', sid, id: 'p1', decision: 'answer', answers: 'a' }] },
      add: { page: [undefined, null, 7, {}, ''], n: [...noCount, 0], files: [null, '/a', {}, 7, [{}], ['/a', 7]], text: [undefined, null, 7, {}, ''], how: [undefined, null, 7, 'SECRET', {}, ['insert']] },
      seen: { page: [undefined, null, 7, {}, ''], visible: [undefined, null, 1, 'yes', {}], active: [undefined, null, 0, 'no', []] },
      do: { page: [undefined, null, 7, {}, ''], chat: [null, 7, {}, '', sid], run: [undefined, null, 7, {}, '', 'SECRET', 'setTitle', 'constructor'], args: [undefined, null, 7, 'SECRET'] },
    };
    o.logged(); g.sent.length = 0;
    /** Nothing comes of it but this line in the log, which has none of the words of it that the test marks. */
    const had = new Set(), left = (msg, why, by = g) => {
      o.guests.said(by, msg);
      assert.deepStrictEqual([o.logged().map((l) => l.replace(/^.*?other windows: /, '')), by.sent, o.guests.all().map((e) => e.key)], [first(had, `window ${by.pid}: left ${why}`), [], ['k1']], JSON.stringify(msg));
    };
    const IN_USE = '"open": its next key is in use', NOT_ITS = '"open": its page isn\'t its own', NOT_THERE = "its page isn't open there";
    for (const [t, fields] of Object.entries(wrong)) for (const [k, values] of Object.entries(fields)) for (const v of values) left({ ...good[t], [k]: v }, `"${t}": ${k === 'page' && t !== 'open' ? NOT_THERE : `its ${k} doesn't fit`}`);
    for (const t of [7, 'constructor', 'opens', '', undefined, null, {}]) left({ ...good.open, t }, `${JSON.stringify(t)}: not known here`);
    left({ t: 'a kind that is SECRET, for one so long' }, '"a kind that is SECR: not known here');
    // what is for a chat names one that is here, and has what it takes; a page's title bar does nothing without a page
    for (const chat of [null, 7, {}, '']) left(forChat('setTitle', { title: 'New' }, { chat }), '"do": its chat doesn\'t fit');
    left(forChat('setTitle', { title: 'New' }, { chat: 'no-chat' }), '"do": its chat isn\'t here');
    for (const run of ['stop', 'newClaude', 'SECRET', 'constructor']) left(forChat(run, {}), '"do": its run doesn\'t fit');
    for (const [run, args] of [['setTitle', undefined], ['setTitle', {}], ['setTitle', { title: '' }], ['setTitle', { title: 7 }], ['tldr', {}], ['tldr', { tldr: { ...TLDR, count: 0 } }]]) left(forChat(run, args), '"do": its args doesn\'t fit');
    // a key in use: by a page, whichever window's; or a chat's own id, by which its own tab goes
    left({ ...good.open, next: 'k1' }, IN_USE); left({ ...good.open, next: 'k1' }, IN_USE, other); left({ ...good.open, next: sid }, IN_USE);
    left({ ...good.open, page: 'k1' }, NOT_ITS, other); left({ ...good.open, page: sid }, NOT_ITS);
    // a page that isn't open, and one that another window opened
    left({ t: 'close', page: 'k9' }, `"close": ${NOT_THERE}`); left({ t: 'close', page: 'k1' }, `"close": ${NOT_THERE}`, other);
    // what is whole is taken, whatever more there is in it
    o.guests.said(g, { ...good.say, msg: { type: 'ready', more: 7 }, more: {}, chat: 'no-chat' });
    assert.deepStrictEqual([kinds(g.posts('k1')).at(-1), o.logged()], ['status', []]);
    g.sent.length = 0; o.guests.said(g, good.close);
    assert.deepStrictEqual([o.guests.all(), o.logged(), g.sent], [[], [], []]);
    o.m.perch.dispose();
  }
  // a window of a newer version may send what isn't known here often: each kind and reason is logged once for a window
  {
    const o = await office(), [g, h] = [4711, 4712].map((pid) => guest(pid)), LATER = 'left "later": not known here';
    const says = (by, ...msgs) => { for (const msg of msgs) o.guests.said(by, msg); return o.logged().map((l) => l.replace(/^.*?other windows: /, '')); };
    assert.deepStrictEqual([says(g, { t: 'later', id: 'a1' }, { t: 'later', id: 'a2' }), says(g, { t: 'later' })], [[`window 4711: ${LATER}`], []]);
    const SEEN = { t: 'seen', visible: true, active: true };
    assert.deepStrictEqual(says(g, { t: 'close' }, SEEN, { t: 'close', page: 'k9' }, { ...SEEN, active: 7 }), ['left "close": its page isn\'t open there', 'left "seen": its page isn\'t open there', 'left "seen": its active doesn\'t fit'].map((l) => `window 4711: ${l}`));
    assert.deepStrictEqual([says(h, { t: 'later' }), says(h, { t: 'later' })], [[`window 4712: ${LATER}`], []]);
    o.m.perch.dispose();
  }
  // what fails here on the way, once a message fits, isn't the connection's to hear: it is in the log, with where
  {
    const o = await office(), { s, sid } = o.tab(), g = guest(4711), { interrupt } = s;
    o.page(g, sid); o.logged();
    for (const [e, line] of [[new Error('it broke'), /: window 4711: "say": Error: it broke\n +at /], ['no error at all', /: window 4711: "say": no error at all$/], [undefined, /: window 4711: "say": undefined$/]]) {
      s.interrupt = () => { throw e; };
      o.say(g, 'k1', { type: 'stop', sid }); const lines = o.logged(); assert.strictEqual(lines.length, 1); assert.match(lines[0], line);
    }
    s.interrupt = interrupt; s.send('hold on'); o.say(g, 'k1', { type: 'stop', sid }); assert.deepStrictEqual([s.agent.interrupted, o.logged()], [1, []]);
    o.m.perch.dispose();
  }

  // ---- what another window has done for a chat, whether or not it shows it: a name, and its item's TL;DR. Every page
  // of the chat has it, and nothing is asked, or said, in this window
  {
    const o = await office(), { s, sid, panel } = o.tab(), codex = o.tab('Codex'), g = guest(4711), h = guest(4712);
    const does = async (run, args, chat = sid) => { o.guests.said(h, { t: 'do', chat, run, args }); await flush(); return o.logged().map((l) => l.replace(/^\S+ /, '')); };
    s.send('hello'); codex.s.send('hello'); o.page(g, sid); panel.got.length = 0; o.logged();
    assert.deepStrictEqual([await does('setTitle', { title: '  Rotate\nthe keys ' }), s.title, s.named, o.m.store.renamed.map(([, id, title]) => [id, title])], [[], 'Rotate the keys', true, [[s.agentSessionId, 'Rotate the keys']]]);
    assert.deepStrictEqual([panel.title, g.of('look').map((x) => x.title), codex.s.title], ['Rotate the keys', ['Rotate the keys'], 'hello']);
    // it keeps its name where the agent's record can't be given it, which only the log says
    o.m.store.failRename = 'EACCES: permission denied';
    assert.deepStrictEqual([await does('setTitle', { title: 'Keys' }), s.title], [['other windows: Perch: this tab keeps its name, but Claude Code\'s record of the session could not be given it. EACCES: permission denied'], 'Keys']);
    o.m.store.failRename = null;
    // the TL;DR as `valid` leaves it, at the end of the chat; in none that has no place for one
    g.sent.length = 0; assert.deepStrictEqual([await does('tldr', { tldr: { ...TLDR, more: 7 } }), s.tldr, s.history.at(-1)], [[], TLDR, { kind: 'tldr', lines: TLDR.lines, label: labelOf(TLDR) }]);
    const said = codex.s.history.length, had = kinds(g.posts('k1')).filter((k) => k !== 'meter');   // the window's first reading of the usage comes when it does
    assert.deepStrictEqual([had, await does('tldr', { tldr: TLDR }, codex.sid), codex.s.history.length, codex.s.tldr], [['tldr'], [], said, null]);
    assert.deepStrictEqual(['infos', 'warnings', 'errors', 'asked', 'quickPicks'].flatMap((k) => o.m.ui[k]), []);
    // what fails on its way is in the log, whenever it does
    for (const fails of [() => { throw new Error('it broke'); }, async () => { await flush(); throw new Error('it broke'); }]) { o.m.perch.setTitle = fails; const [line, ...more] = [...await does('setTitle', { title: 'x' }), ...await does('tldr', { tldr: TLDR })]; assert.match(line, /^other windows: window 4712: "do": Error: it broke\n +at /); assert.deepStrictEqual(more, []); }
    o.m.perch.dispose();
  }

  // ---- every page of the chat hears the same, in the same order, whoever began it. A page of another chat hears none
  // of it, and what isn't about one chat goes to every page of the window
  {
    const o = await office(), { s, sid, panel } = o.tab(), two = o.tab('Codex'), g = guest(4711), h = guest(4712, 'SSH'); await flush();
    o.page(g, sid); o.page(h, sid, 'k2'); o.page(h, two.sid, 'k3'); o.open(h, sid, { next: 'k4' });   // k4 never gets ready
    panel.got.length = 0; g.sent.length = 0; h.sent.length = 0;
    knobs.results = true; s.send('hello'); delete knobs.results;   // a turn that ends with its result, as the real ones do
    await o.m.perch.setTitle(s, 'Rotate the keys');
    o.say(g, 'k1', { type: 'setModel', sid, value: 'haiku' });
    o.m.perch.raw({ type: 'x' });
    const own = panel.got, { title, model } = own.filter((x) => x.type === 'tabs').at(-1).tabs[0];
    assert.deepStrictEqual([g.posts('k1'), h.posts('k2')], [own, own]);
    assert.ok(['user', 'busy', 'delta', 'text', 'result', 'x'].every((k) => kinds(own).filter((x) => x === k).length), JSON.stringify(kinds(own)));
    assert.deepStrictEqual([title, model, s.model], ['Rotate the keys', 'haiku', 'haiku']);
    assert.deepStrictEqual([[...new Set(kinds(h.posts('k3')))], h.posts('k3')[0].active, h.posts('k4')], [['tabs', 'x'], two.sid, []]);
    assert.deepStrictEqual(o.m.perch.pagesOf(sid).map((f) => [f.from, f.ready]), [[sid, true], ['k1', true], ['k2', true], ['k4', false]]);
    assert.deepStrictEqual(o.m.perch.pagesOf('no-chat'), []);
    // told everything again (a transcript was read), they all are, but for the one that isn't ready
    panel.got.length = 0; g.sent.length = 0; h.sent.length = 0;
    o.m.perch.replay(s);
    assert.deepStrictEqual([kinds(own), g.posts('k1'), h.posts('k2'), h.sent.filter((x) => x.page !== 'k2')], [['clear', ...s.history.map((ev) => ev.kind), 'busy', 'status'], own, own, []]);
    o.m.perch.dispose();
  }

  // ---- a chat whose own tab has no page: one that VS Code brings back only once it is shown, and one in the sidebar,
  // which isn't drawn yet. Another window shows it, sends to it and answers for it
  {
    const chat = (id, location) => ({ id, kind: 'claude', title: 'Keys ' + id, titled: true, resume: 'sess-' + id, location, paneled: location === 'editor' });
    const o = await office({ state: { 'perch.sessions.v1': { active: 'c2', counters: {}, sessions: [chat('c1', 'editor'), chat('c2', 'sidebar')] } } }), g = guest(4711);
    for (const [sid, key] of [['c1', 'k1'], ['c2', 'k2']]) {
      const s = o.m.perch.get(sid);
      o.page(g, sid, key);
      o.say(g, key, { type: 'send', sid, text: 'go', n: 1 });
      const answer = ask(s, { kind: 'permission', id: 'p1', tool: 'Write', input: {} });
      assert.deepStrictEqual([s.agent.sent.map(String), kinds(g.posts(key)).filter((k) => ['sent', 'user', 'permission'].includes(k)), s.pending.size], [['go'], ['sent', 'user', 'permission'], 1]);
      o.say(g, key, { type: 'permission', sid, id: 'p1', decision: 'allow' });
      assert.deepStrictEqual([(await answer).decision, s.pending.size], ['allow', 0]);
    }
    assert.deepStrictEqual([o.m.ui.panels.length, o.m.perch.pagesOf('c1').map((f) => f.from), o.m.perch.pagesOf('c2').map((f) => f.from)], [0, ['k1'], ['k2']]);
    // drawn later, the chat's own page is told everything, and the guest's nothing of that
    const v = fakeView(); o.m.registered['perch.main'].resolveWebviewView(v.view); g.sent.length = 0; v.fire({ type: 'ready' });
    assert.deepStrictEqual([kinds(v.got).includes('clear'), kinds(g.posts('k2')), o.m.perch.pagesOf('c2').map((f) => f.from)], [true, ['tabs'], [null, 'k2']]);
    o.m.perch.dispose();
  }

  // ---- the box is each page's own: its files, the @ list it asked for last, and what a message takes with it
  {
    const o = await office(), { s, sid, panel } = o.tab(), g = guest(4711), h = guest(4712), { dir, file } = files();
    const a = file('a.md'), b = file('b.md'), notes = file('notes.md'), far = 'vscode-remote://web%3A8000' + file('far.md');
    o.page(g, sid, 'k1', { remotes: ['web:8000'] }); o.page(h, sid, 'k2');
    const here = (msg) => panel.fire({ sid, ...msg }), there = (msg) => o.say(g, 'k1', { sid, ...msg });
    const chips = () => [panel.got, g.posts('k1'), h.posts('k2')].map((l) => l.filter((x) => x.type === 'tabs').at(-1).tabs[0].chips), names = () => chips().map((l) => l.map((c) => c.name));
    there({ type: 'drop', uris: ['file://' + a] });
    assert.deepStrictEqual(names(), [[], ['a.md'], []]);
    here({ type: 'drop', uris: ['file://' + a, 'file://' + b] });   // the same file in two boxes is two
    const [[own, second], [theirs]] = chips();
    assert.deepStrictEqual([names(), own.path, theirs.path, own.id === theirs.id], [[['a.md', 'b.md'], ['a.md'], []], a, a, false]);
    // the @ list goes to the page that asked, which picks from its own
    there({ type: 'atQuery', q: dir + '/no', seq: 3 }); await flush();
    const lists = (l) => l.filter((x) => x.type === 'event' && x.ev.kind === 'atList').map((x) => [x.ev.seq, x.ev.items.map((i) => i.name)]);
    assert.deepStrictEqual([lists(g.posts('k1')), lists(panel.got), lists(h.posts('k2'))], [[[3, ['notes.md']]], [], []]);
    here({ type: 'atPick', key: '0' }); assert.deepStrictEqual(names(), [['a.md', 'b.md'], ['a.md'], []]);
    there({ type: 'atPick', key: '0' }); assert.deepStrictEqual(names(), [['a.md', 'b.md'], ['a.md', 'notes.md'], []]);
    here({ type: 'atQuery', q: dir + '/b', seq: 1 }); await flush();
    assert.deepStrictEqual([lists(g.posts('k1')).length, lists(panel.got)], [1, [[1, ['b.md']]]]);
    there({ type: 'atPick', key: '0' }); assert.deepStrictEqual(names()[1], ['a.md', 'notes.md']);   // still of its own list: that one is there already
    // a file is taken off its own box alone
    there({ type: 'chipRemove', id: own.id }); here({ type: 'chipRemove', id: theirs.id });
    assert.deepStrictEqual(names(), [['a.md', 'b.md'], ['a.md', 'notes.md'], []]);
    here({ type: 'chipRemove', id: own.id }); assert.deepStrictEqual(names(), [['b.md'], ['a.md', 'notes.md'], []]);
    // a file of the other window's own machine, as its Explorer gives it, is that file; of a window it isn't, none
    here({ type: 'drop', uris: [far] }); o.say(h, 'k2', { type: 'drop', sid, uris: [far] }); assert.deepStrictEqual(names(), [['b.md'], ['a.md', 'notes.md'], []]);
    there({ type: 'drop', uris: [far] }); assert.deepStrictEqual(names(), [['b.md'], ['a.md', 'notes.md', 'far.md'], []]);
    // a message takes the files of the box it was written in, of those that page showed with it
    there({ type: 'send', text: 'go', chips: [theirs.id, second.id], n: 1 });
    assert.deepStrictEqual([s.agent.sent.map(String), names()], [['go' + filesBlock('claude', [a])], [['b.md'], ['notes.md', 'far.md'], []]]);
    here({ type: 'send', text: 'and', chips: [second.id, chips()[1][0].id] });
    assert.deepStrictEqual([String(s.agent.sent[1]), names()], ['and' + filesBlock('claude', [b]), [[], ['notes.md', 'far.md'], []]]);
    // as many as a message takes, in each
    here({ type: 'drop', uris: Array.from({ length: 50 }, (_, i) => 'file://' + file(`f${i}.md`)) });
    there({ type: 'drop', uris: ['file://' + b] });
    assert.deepStrictEqual(chips().map((l) => l.length), [50, 3, 0]);
    // the list a page asked for goes nowhere once that page has: not to the chat's own either
    s.dir = dir; const listed = async () => { await o.m.perch.atLists.get(dir).list; await flush(); return [g.posts('k1'), panel.got].map((l) => lists(l).length); };
    there({ type: 'atQuery', q: 'notes', seq: 5 }); assert.deepStrictEqual(await listed(), [2, 1]);
    there({ type: 'atQuery', q: 'notes', seq: 6 }); o.guests.said(g, { t: 'close', page: 'k1' }); assert.deepStrictEqual(await listed(), [2, 1]);
    o.m.perch.dispose();
  }
  // a page names its message's files by their paths, too: those that it kept while the two windows were apart are in no
  // list here, and in one made since they have other ids. They go with it as those of the list do
  {
    const o = await office(), { s, sid, panel } = o.tab(), g = guest(4711), { file } = files(), [a, b, c, d] = ['a.md', 'b.md', 'c.md', 'd.md'].map(file);
    o.page(g, sid); const e = o.guests.get('k1'), there = (n, text, x) => { o.say(g, 'k1', { type: 'send', sid, text, n, ...x }); return [s.agent.sent.length, String(s.agent.sent.at(-1)), paths(e.box)]; };
    o.add(g, 'k1', { files: [c, d] });
    assert.deepStrictEqual(there(1, 'go', { chips: [e.box.chips[0].id], paths: [c, a, b] }), [1, 'go' + filesBlock('claude', [c, a, b]), [d]]);
    assert.deepStrictEqual(there(1, 'go', { paths: [a] })[2], [d]);   // taken already: nothing of it counts
    assert.deepStrictEqual(there(2, 'and', { chips: ['of-before'], paths: [d] }), [2, 'and' + filesBlock('claude', [d]), []]);
    assert.deepStrictEqual([there(3, 'or', { paths: [7, null, 'a.md', a + '\n'] }), s.history.some((ev) => ev.tag && ev.tag.includes('not found'))], [[3, 'or', []], false]);
    assert.deepStrictEqual(there(4, '/rename keys', { paths: [a] }), [4, '/rename keys', [a]]);            // it takes none: the next one's
    // the chat's own page names its files by id alone
    panel.fire({ type: 'send', sid, text: 'here', paths: [b] }); assert.deepStrictEqual([String(s.agent.sent.at(-1)), paths(s), o.logged()], ['here', [], []]);
    o.m.perch.dispose();
  }
  // one that is no more on the disk by then is said, as in the chat's own tab: beside words, which go without it, and
  // of one alone, which goes nowhere and is its page's again
  {
    const o = await office(), { s, sid, panel } = o.tab(), g = guest(4711), { file } = files(), a = file('a.md'); let n = 0; o.page(g, sid);
    const said = (send) => { const at = s.history.length, was = s.agent ? s.agent.sent.length : 0; send(); return [s.history.slice(at).flatMap(({ kind, text, tag }) => (['user', 'note'].includes(kind) ? [[kind, text, tag]] : [])), s.agent.sent.slice(was).map(String)]; };
    for (const [text, with_, lines, sent] of [
      ['go', [], [['user', 'go', '1 file not found']], ['go']], ['go', [a], [['user', 'go', 'a.md · 1 file not found']], ['go' + filesBlock('claude', [a])]],
      ['', [], [['note', '1 file not found, so nothing was sent', undefined]], []],
    ]) {
      const gone = file('gone.md'); panel.fire({ type: 'drop', sid, uris: [...with_, gone].map((f) => 'file://' + f) }); fs.unlinkSync(gone); g.sent.length = 0;
      assert.deepStrictEqual(said(() => panel.fire({ type: 'send', sid, text, chips: s.chips.map((c) => c.id) })), [lines, sent]);
      assert.deepStrictEqual(said(() => o.say(g, 'k1', { type: 'send', sid, text, n: ++n, paths: [...with_, gone] })), [lines, sent]);
      assert.deepStrictEqual([paths(o.guests.get('k1').box), paths(s), box(g.posts('k1'))], [[], [], text ? [] : [{ kind: 'insert', text: '', back: [n] }]]);
      // a command that takes none leaves it for the next one, which says it
      o.say(g, 'k1', { type: 'send', sid, text: '/rename keys', n: ++n, paths: [gone] }); assert.deepStrictEqual(o.guests.get('k1').box.chips.map((c) => [c.path, c.dir]), [[gone, false]]);
      assert.deepStrictEqual(said(() => o.say(g, 'k1', { type: 'send', sid, text: 'on', n: ++n, paths: [gone] })), [[['user', 'on', '1 file not found']], ['on']]);
    }
    // the log here names one of the chat's own page by its path, but none of another window's
    const gone = file('gone.md'), logs = () => o.m.ui.traces.splice(0).filter((l) => l.includes('chips: ')).map((l) => l.replace(/^.*?chips: /, '')); fs.unlinkSync(gone); logs();
    panel.fire({ type: 'drop', sid, uris: ['file://' + gone] }); assert.deepStrictEqual(logs(), [`${gone} is not there`]);
    for (const msg of [{ type: 'drop', uris: ['file://' + gone] }, { type: 'send', text: 'on', n: ++n, paths: [gone] }]) { o.say(g, 'k1', { sid, ...msg }); assert.deepStrictEqual(logs(), ['a file in its window is not there'], msg.type); }
    o.m.perch.dispose();
  }

  // ---- a message is taken once: it is said, by its number, before the agent has it, and no number is taken twice
  {
    const o = await office(), { s, sid, panel } = o.tab(), g = guest(4711), sent = (l) => l.filter((x) => x.type === 'sent');
    o.page(g, sid);
    const { send } = s, before = []; s.send = (...x) => { before.push(kinds(g.posts('k1')).at(-1)); return send.apply(s, x); };
    const go = (n, x = {}) => o.say(g, 'k1', { type: 'send', sid, text: `m${n}`, n, ...x }), all = () => [s.agent.sent.map(String), sent(g.posts('k1')).map((x) => x.n), o.guests.get('k1').taken];
    go(1); assert.deepStrictEqual([before, sent(g.posts('k1')), all()], [['sent'], [{ type: 'sent', sid, n: 1 }], [['m1'], [1], 1]]);
    go(1); assert.deepStrictEqual(all(), [['m1'], [1], 1]);
    go(2); go(1); go(2); assert.deepStrictEqual(all(), [['m1', 'm2'], [1, 2], 2]);
    // the office's own page numbers nothing
    panel.fire({ type: 'send', sid, text: 'here' });
    assert.deepStrictEqual([sent(panel.got), s.agent.sent.length], [[{ type: 'sent', sid }], 3]);
    // one with no number, or for no chat, is nothing that could be said to be taken
    o.logged();
    for (const x of [{ n: undefined }, { n: 0 }, { n: -1 }, { n: 1.5 }, { n: '3' }, { n: null }, { n: 3, sid: undefined }]) go(3, x);
    assert.deepStrictEqual([all(), o.logged().map((l) => l.replace(/^.*?left /, ''))], [[['m1', 'm2', 'here'], [1, 2], 2], ['"say": a message to the agent, with no number or no chat']]);
    // a page whose script starts again, as in a window of its own, would begin at 1, and those are taken: as it says
    // ready it is told the last of them, ahead of all else. One that has sent nothing is told nothing
    const ready = (key) => { g.sent.length = 0; o.say(g, key, { type: 'ready' }); return g.posts(key); };
    const [first, ...rest] = ready('k1'); assert.deepStrictEqual([first, rest[0].type, sent(rest)], [{ type: 'sent', sid, n: 2 }, 'tabs', []]);
    o.open(g, sid, { next: 'k2' }); assert.deepStrictEqual([kinds(ready('k2'))[0], sent(g.sent.map((x) => x.msg))], ['tabs', []]);
    go(3); assert.deepStrictEqual(s.agent.sent.at(-1), 'm3');
    o.m.perch.dispose();
  }

  // ---- who wrote a message is on its line, queued or not, for every page and in the replay: which page of another
  // window, by its key, and its number there. On that of one of the chat's own pages is nothing of it
  for (const kind of ['Claude', 'Codex']) {
    const o = await office(), { s, sid, panel } = o.tab(kind), g = guest(4711), h = guest(4712);
    o.page(g, sid); o.page(h, sid, 'k#2');   // a key is another window's word, and may have a # of its own
    const go = (g_, page, n, text) => o.say(g_, page, { type: 'send', sid, text, n });
    go(g, 'k1', 1, 'hold one'); go(g, 'k1', 2, 'two'); panel.fire({ type: 'send', sid, text: 'three' }); go(h, 'k#2', 1, 'four');
    const lines = (l) => l.filter((x) => x.type === 'event' && x.ev.kind === 'user').map(({ ev }) => [ev.text, ev.queued, 'by' in ev ? ev.by : null]);
    const all = [['hold one', false, 'k1#1'], ['two', true, 'k1#2'], ['three', true, null], ['four', true, 'k#2#1']];
    for (const l of [panel.got, g.posts('k1'), h.posts('k#2'), s.history.map((ev) => ({ type: 'event', ev }))]) assert.deepStrictEqual(lines(l), all, kind);
    s.agent.finish(); for (let i = 0; i < 4; i++) await flush();
    assert.deepStrictEqual([s.agent.sent.map(String), s.busy], [all.map(([text]) => text), false]);
    g.sent.length = 0; o.say(g, 'k1', { type: 'ready' });
    assert.deepStrictEqual(lines(g.posts('k1')), all.map(([text, , by]) => [text, false, by]), kind);
    o.m.perch.dispose();
  }

  // ---- what is in front goes with a message from the window it was written in: the office's own never goes with one
  // from elsewhere, nor when the tab sends that again by itself
  {
    const o = await office({ config: { ideContext: true }, workspaceFolders: ['/work/app'] }), { s, sid, panel } = o.tab(), g = guest(4711);
    o.page(g, sid); o.m.ui.editor = HERE;
    let n = 0; const go = (text, f) => o.say(g, 'k1', { type: 'send', sid, text, n: ++n }, f), user = () => s.history.filter((ev) => ev.kind === 'user').at(-1);
    const context = () => o.m.ui.traces.filter((l) => l.includes('ide context:')).at(-1).replace(/^.*?ide context: /, '');
    // the log here says of that file that there was one, and not which
    go('one', THERE); assert.deepStrictEqual([String(s.agent.sent[0]), user().tag, context()], ['one' + THERE.block, 'web.js', 'a file in its window']);
    go('two', null); assert.deepStrictEqual([String(s.agent.sent[1]), user().tag, context()], ['two', undefined, 'none (nothing in front in its window)']);
    go('three'); assert.deepStrictEqual([String(s.agent.sent[2]), o.logged()], ['three', []]);
    panel.fire({ type: 'send', sid, text: 'four' });
    assert.deepStrictEqual([String(s.agent.sent[3]), o.m.ui.traces.some((l) => l.includes('ide context: file office.js'))], ['four\n\n<ide_context>\nActive file: office.js (javascript)\n</ide_context>', true]);
    // one that doesn't fit is none, and is logged; the message goes all the same
    const odd = [7, 'web.js', false, '', [], {}, ...Object.keys(THERE).flatMap((k) => [{ ...THERE, [k]: undefined }, { ...THERE, [k]: 7 }])];
    for (const f of odd) go('odd', f);
    assert.deepStrictEqual([s.agent.sent.slice(4).map(String), o.logged().map((l) => l.replace(/^.*?left /, ''))], [odd.map(() => 'odd'), ['what is in front, of a "say": it doesn\'t fit']]);
    // switched off for the chat, nothing goes; and with a command of Claude Code's own neither
    panel.fire({ type: 'setIde', sid, value: false }); go('off', THERE); assert.strictEqual(String(s.agent.sent.at(-1)), 'off');
    panel.fire({ type: 'setIde', sid, value: true }); await flush(); go('/compact', THERE); assert.deepStrictEqual([String(s.agent.sent.at(-1)), context()], ['/compact', "none (one of Claude Code's own commands)"]);
    // one kept in the tab, whose turn is on its way to another account, has it too
    s.onward.state = 'moving'; go('later', THERE); s.onward.state = '';
    assert.deepStrictEqual([s.queue.splice(0).map((m) => m.composed.body), user().by], [['later' + THERE.block], `k1#${n}`]);
    // the org refuses the session: the message goes again, to a copy of it, with what was in front there. It is still
    // of the page that wrote it
    go('hold on', THERE); const first = s.agent; refuse(first);
    assert.deepStrictEqual([s.agent !== first, s.agent.sent.map(String), user().tag, user().by], [true, ['hold on' + THERE.block], 'web.js', `k1#${n}`]);
    // so with one that was kept in the tab, and is refused once it goes
    for (const f of [THERE, null]) {
      s.agent.finish(); s.onward.state = 'moving'; go('hold it', f); s.onward.state = '';
      const [{ composed, qid }] = s.queue.splice(0), was = s.ensureAgent();
      s.dispatch(composed, { qid, unseen: true }); refuse(was);
      assert.deepStrictEqual([s.agent !== was, s.agent.sent.map(String), user().by], [true, ['hold it' + (f ? f.block : '')], `k1#${n}`]);
    }
    // the chat's own page's goes again with what is in front here; and any with its pictures
    s.agent.finish(); panel.fire({ type: 'send', sid, text: 'hold here', images: [PIC] }); refuse(s.agent);
    assert.deepStrictEqual([s.agent.sent.map(String), s.agent.images, 'by' in user()], [['hold here\n\n<ide_context>\nActive file: office.js (javascript)\n</ide_context>'], [[PIC]], false]);
    o.m.perch.dispose();
  }
  // so with Codex: the answer to a question it asked without waiting, queued behind the turn, and a message that goes
  // again to a new thread
  {
    const o = await office({ config: { ideContext: true }, past: { transcripts: { 'thr-o': { events: [{ kind: 'user', text: 'plan' }, { kind: 'text', text: 'Three steps.' }], earlier: 0 } } } }), g = guest(4711);
    const s = o.m.perch.resumeSession({ kind: 'codex', id: 'thr-o', title: 'Release' }), sid = s.id; await flush();
    o.page(g, sid); o.m.ui.editor = HERE;
    o.say(g, 'k1', { type: 'send', sid, text: 'hold on', n: 1 }, THERE); const first = s.agent;
    first.emit({ kind: 'question', id: 'q1', async: true, questions: [{ question: 'Which region?', options: [] }] });
    o.say(g, 'k1', { type: 'permission', sid, id: 'q1', decision: 'answer', answers: { 'Which region?': 'west' } }, THERE);
    assert.deepStrictEqual([first.sent.map(String), s.queue.map((q) => q.text)], [['hold on' + THERE.block], ['An answer to the question you asked:\n- Which region?\n  west' + THERE.block]]);
    const by = () => s.history.filter((ev) => ev.kind === 'user').map((ev) => ev.by); assert.deepStrictEqual(by(), [undefined, 'k1#1', 'k1#0']);   // the answer is the page's, but none of its messages
    first.emit({ kind: 'crossed' }); first.running = false; first.held = null; first.emit({ kind: 'busy', busy: false });
    assert.ok(s.agent !== first && String(s.agent.sent[0]).endsWith('\n\nhold on' + THERE.block), String(s.agent.sent[0]));
    assert.strictEqual(by().at(-1), 'k1#1');
    o.m.perch.dispose();
  }

  // ---- a message that can't go goes back to who wrote it, with its files: to the box of its page, with its number
  // there; once that page has gone, to the chat's own box, in the order written. So for each way back there is
  {
    const a = files().file('a.md');
    const BEDROCK = { ...THREAD, profiles: { version: 1, profiles: [{ id: 'p-c', name: 'codex', vendor: 'codex', way: 'chatgpt' }, { id: 'p-b', name: 'Codex on Bedrock', vendor: 'codex', way: 'bedrock' }], last: { claude: null, codex: 'p-b' } } };
    // `held`: what holds each of two messages, from before its turn to go comes; or `then`: what refuses the turn that
    // the first began, with the second behind it (`mid`: before that one is sent). `back`: which of the two come back;
    // `says`: the chat says that what comes back is in the box
    const WAYS = {
      'a way with no profile': { held: ({ m, s }) => { Object.assign(s, { profile: '', wayWanted: 'signIn' }); m.perch.profileIdForWay = () => null; } },
      'its profile gone': { held: ({ s }) => { s.profile = 'no-such'; } },
      'its profile gone as it is used': { held: ({ m, s }) => { m.perch.noteProfileUsed = () => { s.profile = 'no-such'; }; } },
      'its profile being removed': { held: ({ m }) => { m.perch.removingFolder = () => true; } },
      'no profile': { held: ({ s }) => { s.profile = ''; } },
      "a folder that can't be used": { held: ({ m }) => { m.perch.prepareProfile = () => 'Its folder is gone.'; } },
      'a move given up meanwhile': { held: ({ s }) => { s.onward.givenUp += 1; } },
      'Codex signed out': { chat: (o) => o.tab('Codex'), held: signedOut },
      "a thread that can't go on there": { options: BEDROCK, chat: thread, held: (o) => { lost(o); o.s.periods.at(-1).profile = 'p-c'; } },
      "Claude's sign-in refused": { then: ({ s }) => s.agent.emit({ kind: 'loginFailed', text: 'Failed to authenticate.' }), back: [0], says: true },
      "Codex's login refused": { chat: (o) => o.tab('Codex'), then: ({ s }) => s.agent.emit({ kind: 'error', text: 'Codex Exec exited with code 1: Your session has ended. Please log in again.' }), says: true },
      "the gateway's key refused": { then: ({ s }) => s.agent.emit({ kind: 'gatewayRefused', status: 401, message: 'no such key' }), says: true },
      "another account's session": { then: ({ s }) => refuse(s.agent), back: [1], says: true },
      'the copy of it refused too': { mid: ({ s }) => refuse(s.agent), then: ({ s }) => refuse(s.agent) },
      "another account's session, the tab moving": { then: ({ s }) => { s.moveWhenIdle = true; refuse(s.agent); } },
      "another provider's thread": { options: THREAD, chat: thread, then: ({ s }) => cross(s.agent), back: [1], says: true },
      "another provider's thread, the tab moving": { options: THREAD, chat: thread, then: ({ s }) => { s.moveWhenIdle = true; cross(s.agent); } },
      "another provider's thread, its record lost": { options: THREAD, chat: thread, then: (o) => { lost(o); cross(o.s.agent); } },
      'Codex signed out in the turn before': { chat: (o) => o.tab('Codex'), then: (o) => { signedOut(o); o.s.agent.finish(); }, back: [1] },
    };
    /**
     * One of WAYS, taken by `messages`, in the order they are written: 'here' by the chat's own page, 'there' by k1,
     * with a file, or 'shown', by k1 too, a picture alone. `closed`: k1 has gone before they come back; `away`: so has
     * the chat's own page, as the chat is in the sidebar by then, which isn't open. Returns what each page's box got,
     * its files with it; `order`, when that came, and when a bubble went, quietly or not, on each; `says`, the chat's
     * own words that something is back in the box; whether the chat has a `file` of its own; and with `away` what waits
     * in the chat's own box, its files with it, before and `after` this window was opened again.
     */
    const tried = async ({ options, chat = (o) => o.tab(), held, mid, then }, messages, closed, away) => {
      const o = await office(options), { s, sid, panel } = chat(o), g = guest(4711), at = { ...o, s }; await flush();
      o.page(g, sid);
      const send = (x) => o.say(g, 'k1', { type: 'send', sid, n: 1, ...x }), WRITE = {
        here: () => panel.fire({ type: 'send', sid, text: 'hold here' }),
        there: () => { o.add(g, 'k1', { files: [a] }); send({ text: 'hold there', chips: o.guests.get('k1').box.chips.map((c) => c.id) }); },
        shown: () => send({ text: ' ', images: [PIC] }),
      };
      let go; if (held) s.sendWait = new Promise((r) => { go = r; });
      messages.forEach((who, i) => { WRITE[who](); if (mid && !i) mid(at); });
      if (closed) o.guests.said(g, { t: 'close', page: 'k1' }); if (away) o.m.perch.move(sid, 'sidebar');
      g.sent.length = 0; panel.got.length = 0;
      (held || then)(at); if (held) go();
      for (let i = 0; i < 6; i++) await flush();
      const r = { own: box(panel.got), files: paths(s), there: closed ? g.sent : [box(g.posts('k1')), paths(o.guests.get('k1').box)],
        order: [panel.got, g.posts('k1')].map((l) => l.filter((x) => ['insert', 'unqueued'].includes(kinds([x])[0])).map(({ ev }) => (ev.quiet ? 'quiet' : ev.kind))), says: s.history.filter((ev) => ev.kind === 'note' && ev.text.endsWith('back in the box.')).map((ev) => ev.text.split('. ').at(-1)),
        file: fs.existsSync(path.join(o.m.perch.waitsDir, `${sid}.json`)), waits: [s.prefill, paths(s)] };
      o.m.perch.dispose(); if (!away) return r;
      const { m } = await office({ ...options, state: o.m.memento._dump() }), x = m.perch.get(sid); m.perch.dispose();
      return { ...r, after: [x.prefill, paths(x)] };
    };
    for (const [why, way] of Object.entries(WAYS)) for (const written of [['there', 'here'], ['here', 'there']]) for (const closed of [false, true]) {
      const { own, files: mine, there, order, says, file } = await tried(way, written, closed), at = `${why}; the one from ${written[0]} first${closed ? ', and its page closed' : ''}`;
      const back = way.back || [0, 1], came = written.filter((_, i) => back.includes(i)), theirs = came.includes('there');
      assert.deepStrictEqual([own.map((ev) => ev.text).join('\n\n'), mine], [came.filter((w) => closed || w === 'here').map((w) => 'hold ' + w).join('\n\n'), closed && theirs ? [a] : []], at);
      assert.deepStrictEqual(own.map((ev) => [ev.kind, ev.back]), own.map(() => ['insert', []]), at);
      assert.deepStrictEqual(there, closed ? [] : theirs ? [[{ kind: 'insert', text: 'hold there', back: [1] }], [a]] : [[], []], at);
      // the bubble of one that was queued goes last, on either: the page that wrote it keeps what went with a message
      // till then, or till its number comes back
      const goes = way.then && back.includes(1) ? ['quiet'] : [];
      assert.deepStrictEqual(order, [[...own.map(() => 'insert'), ...goes], closed ? [] : [...(theirs ? ['insert'] : []), ...goes]], at);
      if (way.says) assert.strictEqual(says.length, 1, at);
      assert.strictEqual(file, false, at);
    }
    // with no page there to take it, what is in the chat's own box is in a file, and there again once this window was
    // opened again: so whatever brought it back
    for (const [why, way] of Object.entries(WAYS)) {
      const { waits, file, after } = await tried(way, ['there', 'here'], true, true), came = ['there', 'here'].filter((_, i) => !way.back || way.back.includes(i));
      assert.deepStrictEqual([waits[0].split(/\s+(?=hold)/), waits[1], file, after], [came.map((w) => 'hold ' + w), came.includes('there') ? [a] : [], true, waits], why);
    }
    // a picture alone comes back by its number: the page that sent it has kept it, till a turn began with it. Once that
    // page has gone nothing does, as with the chat's own page's pictures. That it is back is said only where it is: the
    // page is there, and it waited behind another's turn. Nothing is in a file, whether that page is there or not
    knobs.hold = true;
    for (const [why, way] of Object.entries(WAYS)) for (const [closed, away] of [[false, false], [true, false], [true, true]]) {
      const behind = !!way.back && !way.back.includes(0), { own, files: mine, there, says, file } = await tried(way, behind ? ['here', 'shown'] : ['shown'], closed, away);
      assert.deepStrictEqual([own, mine, there, file], [[], [], closed ? [] : [[{ kind: 'insert', text: '', back: [1] }], []], false], why);
      if (way.says) assert.strictEqual(says.length, behind && !closed ? 1 : 0, why);
    }
    // with the turn's own words back too, it is one more or it isn't
    for (const why of ["Codex's login refused", "the gateway's key refused"]) for (const closed of [false, true]) {
      assert.deepStrictEqual((await tried(WAYS[why], ['here', 'shown'], closed)).says, [closed ? 'The message is back in the box.' : 'The messages are back in the box.'], why);
    }
    delete knobs.hold;
  }
  // two of one page's that come back together are one, with both their numbers, whether a turn had taken both up or one
  // waited behind it. What others wrote goes to them. Nothing comes back of a turn that has had its result, nor of one
  // that nobody's words began
  {
    const o = await office(), { s, sid, panel } = o.tab(), g = guest(4711), h = guest(4712), { file } = files(), [a, b, c] = ['a.md', 'b.md', 'c.md'].map(file);
    const K = 'k\n#2'; o.page(g, sid); o.page(h, sid, K);   // whatever another window has in a key
    const go = (g_, page, n, text, f) => { if (f) o.add(g_, page, { files: [f] }); o.say(g_, page, { type: 'send', sid, text, n, chips: o.guests.get(page).box.chips.map((x) => x.id) }); };
    /** Claude's sign-in is refused: what the boxes of k1, K and the chat's own page get, and if the chat says so. */
    const failed = () => {
      for (const l of [g.sent, h.sent, panel.got]) l.length = 0;
      s.agent.emit({ kind: 'loginFailed', text: 'Failed to authenticate.' });
      return [box(g.posts('k1')), box(h.posts(K)), box(panel.got), s.history.at(-1).text.endsWith(' The message is back in the box.')];
    };
    s.ensureAgent(); assert.deepStrictEqual(failed(), [[], [], [], false]);
    go(g, 'k1', 1, 'one'); go(g, 'k1', 2, 'two');
    go(g, 'k1', 12, 'hold three', a); go(h, K, 1, 'their first', b); go(g, 'k1', 13, 'four', c);
    panel.fire({ type: 'drop', sid, uris: ['file://' + a] }); panel.fire({ type: 'send', sid, text: 'here', chips: s.chips.map((x) => x.id) }); panel.fire({ type: 'send', sid, text: '', images: [PIC] });
    // what is kept of a queued one with files says who wrote it, as its line does
    const kept = (line) => { const x = s.queuedClaudeSends.get(line); return x && [x.text, x.chips.length, 'by' in x ? x.by : null]; };
    assert.deepStrictEqual(s.history.filter((x) => x.qid).map(kept), [['their first', 1, K + '#1'], ['four', 1, 'k1#13'], ['here', 1, null], undefined]);
    for (const qid of s.agent.waitingIds) s.agent.taken(qid);   // one turn has them all
    assert.deepStrictEqual(failed(), [[{ kind: 'insert', text: 'hold three\n\nfour', back: [12, 13] }], [{ kind: 'insert', text: 'their first', back: [1] }], [{ kind: 'insert', text: 'here', back: [] }], true]);
    // each with its files, but for the chat's own page: there the words alone come back, as ever
    assert.deepStrictEqual([paths(o.guests.get('k1').box), paths(o.guests.get(K).box), paths(s)], [[a, c], [b], []]);
    s.agent.emit({ kind: 'result', ok: false, duration_ms: 1 }); assert.deepStrictEqual(failed(), [[], [], [], false]);
    o.m.perch.dispose();
  }
  {
    const o = await office(), { s, sid, panel } = o.tab('Codex'), g = guest(4711), refused = () => s.agent.emit({ kind: 'error', text: 'Codex Exec exited with code 1: Your session has ended. Please log in again.' });
    o.page(g, sid); const { file } = files(), a = file('a.md'), b = file('b.md');
    o.add(g, 'k1', { files: [a] }); const [{ id }] = o.guests.get('k1').box.chips;
    o.say(g, 'k1', { type: 'send', sid, text: 'hold one', n: 1 }); o.say(g, 'k1', { type: 'send', sid, text: 'two', chips: [id], n: 2 });
    panel.fire({ type: 'drop', sid, uris: ['file://' + b] }); panel.fire({ type: 'send', sid, text: 'here', chips: s.chips.map((x) => x.id) });
    g.sent.length = 0; panel.got.length = 0; refused();
    assert.deepStrictEqual([box(g.posts('k1')), paths(o.guests.get('k1').box), box(panel.got), paths(s)], [[{ kind: 'insert', text: 'hold one\n\ntwo', back: [1, 2] }], [a], [{ kind: 'insert', text: 'here', back: [] }], []]);
    // an answer is no message of the page's: its words come back there, by no number
    g.sent.length = 0; panel.got.length = 0;
    s.agent.finish(); s.agent.emit({ kind: 'question', id: 'q1', async: true, questions: [{ question: 'Which region?', options: [] }] });
    o.say(g, 'k1', { type: 'permission', sid, id: 'q1', decision: 'answer', answers: { 'Which region?': 'west' } });
    assert.deepStrictEqual([box(g.posts('k1')), box(panel.got)], [[{ kind: 'insert', text: 'An answer to the question you asked:\n- Which region?\n  west', back: [] }], []]);
    o.m.perch.dispose();
  }
  // the gateway's key refused: what one turn had taken up counts as one, whoever wrote it, and what is queued behind it
  // each for itself, one with no files and one that was kept in the tab too
  for (const queued of [false, true]) {
    const o = await office(), { s, sid, panel } = o.tab(), g = guest(4711), a = files().file('a.md'); o.page(g, sid);
    const there = (x) => o.say(g, 'k1', { type: 'send', sid, ...x });
    panel.fire({ type: 'send', sid, text: 'hold here' });
    if (!queued) { panel.fire({ type: 'send', sid, text: '', images: [PIC] }); there({ text: 'two', n: 2 }); for (const qid of s.agent.waitingIds) s.agent.taken(qid); }
    else {
      there({ text: 'three', n: 3 });
      o.add(g, 'k1', { files: [a] }); s.onward.state = 'moving'; there({ text: 'four', chips: o.guests.get('k1').box.chips.map((c) => c.id), n: 4 }); s.onward.state = '';
      assert.strictEqual(s.queuedClaudeSends.get(s.history.at(-1)).by, 'k1#4');
      for (const { qid, composed } of s.queue.splice(0)) s.dispatch(composed, { qid, unseen: true });
    }
    g.sent.length = 0; panel.got.length = 0; s.agent.emit({ kind: 'gatewayRefused', status: 401, message: 'no such key' }); for (let i = 0; i < 4; i++) await flush();
    assert.deepStrictEqual([box(g.posts('k1')), paths(o.guests.get('k1').box), box(panel.got)], [[{ kind: 'insert', ...(queued ? { text: 'three\n\nfour', back: [3, 4] } : { text: 'two', back: [2] }) }], queued ? [a] : [], [{ kind: 'insert', text: 'hold here', back: [] }]]);
    assert.ok(s.history.some((ev) => ev.nid === 'gatewayKey' && ev.text.endsWith(queued ? ' The messages are back in the box.' : ' The message is back in the box.')));
    o.m.perch.dispose();
  }
  // which page wrote it goes by its key and by its chat. One that has gone on under its key, as after a break in the
  // connection, has a new box, where the files go; one whose key is another chat's page by now isn't the one that wrote
  // it. The chat's own page, not drawn, finds it all in its box
  {
    const o = await office(), { s, sid, panel } = o.tab(), other = o.tab(), g = guest(4711), a = files().file('a.md');
    let n = 0; const gone = () => o.guests.said(g, { t: 'close', page: 'k1' });
    /** A message of k1's that waits its turn, `meanwhile` done before that comes; then there is no profile for it. */
    const held = async (meanwhile) => {
      let go; s.sendWait = new Promise((r) => { go = r; });
      o.add(g, 'k1', { files: [a] });
      o.say(g, 'k1', { type: 'send', sid, text: 'mine', chips: o.guests.get('k1').box.chips.map((c) => c.id), n: ++n });
      meanwhile(); g.sent.length = 0; panel.got.length = 0; other.panel.got.length = 0; s.chips = [];
      const { profile } = s; s.profile = ''; go(); await flush(); s.profile = profile;
      return [box(g.posts('k1')), box(panel.got), box(other.panel.got), paths(s), o.guests.get('k1') ? paths(o.guests.get('k1').box) : null];
    };
    o.page(g, sid);
    const { stamp } = o.guests.get('k1'), was = o.guests.get('k1');
    assert.deepStrictEqual(await held(() => { gone(); o.open(g, sid, { page: 'k1', have: stamp, next: 'k2' }); }), [[{ kind: 'insert', text: 'mine', back: [1] }], [], [], [], [a]]);
    assert.ok(o.guests.get('k1') !== was && o.guests.get('k1').ready);
    assert.deepStrictEqual(await held(() => { gone(); o.page(g, other.sid); }), [[], [{ kind: 'insert', text: 'mine', back: [] }], [], [a], []]);
    gone(); n = 0; o.page(g, sid); o.guests.get('k1').taken = 0;
    assert.deepStrictEqual(await held(() => { gone(); o.m.perch.move(sid, 'sidebar'); }), [[], [], [], [a], null]); assert.strictEqual(s.prefill, 'mine');
    o.m.perch.dispose();
  }
  // one that goes again by itself, to a copy of the session, has its files in no box by then. Given up with a move
  // before its turn comes, it brings them back, on either page
  for (const there of [true, false]) {
    const o = await office(), { s, sid, panel } = o.tab(), g = guest(4711), a = files().file('a.md'); o.page(g, sid);
    if (there) o.add(g, 'k1', { files: [a] }); else panel.fire({ type: 'drop', sid, uris: ['file://' + a] });
    const chips = (there ? o.guests.get('k1').box : s).chips.map((c) => c.id), msg = { type: 'send', sid, text: 'hold mine', chips };
    if (there) o.say(g, 'k1', { ...msg, n: 1 }); else panel.fire(msg);
    let go; s.sendWait = new Promise((r) => { go = r; });
    refuse(s.agent); s.onward.givenUp += 1; g.sent.length = 0; panel.got.length = 0; go(); for (let i = 0; i < 4; i++) await flush();
    const none = [[], []], back = [[{ kind: 'insert', text: 'hold mine', back: there ? [1] : [] }], [a]];
    assert.deepStrictEqual([[box(g.posts('k1')), paths(o.guests.get('k1').box)], [box(panel.got), paths(s)]], there ? [back, none] : [none, back]);
    o.m.perch.dispose();
  }
  // of what comes to nothing as it goes, its page hears too: pictures that no agent takes, and files that are gone by
  // then; also while messages are kept for another account
  for (const state of ['', 'moving']) {
    const o = await office(), { s, sid, panel } = o.tab(), g = guest(4711), { file } = files(); o.page(g, sid); s.onward.state = state;
    o.say(g, 'k1', { type: 'send', sid, text: ' ', images: [{ mime: 'image/bmp', data: 'Qk0=' }], n: 1 });
    const a = file('a.md'); o.add(g, 'k1', { files: [a] }); fs.unlinkSync(a);
    o.say(g, 'k1', { type: 'send', sid, text: '', chips: o.guests.get('k1').box.chips.map((c) => c.id), n: 2 });
    assert.deepStrictEqual([box(g.posts('k1')), box(panel.got), s.history.map((ev) => ev.text.split(':')[0]), s.busy],
      [[1, 2].map((n) => ({ kind: 'insert', text: '', back: [n] })), [], ['1 image left out', '1 file not found, so nothing was sent'], false]);
    s.onward.state = ''; o.m.perch.dispose();
  }

  // ---- taking one back (×), whoever wrote it: the page it is done on is told how that went. To the others its bubble
  // goes, or its turn has started
  {
    const OK = { kind: 'unqueued', ok: true }, QUIET = { ...OK, quiet: true }, LATE = { kind: 'unqueued', ok: false, why: 'taken' }, STARTED = { kind: 'dequeued' };
    const taken = ({ s }) => { s.agent.unqueue = async () => ({ ok: false, why: 'taken' }); }, closes = ({ guests, g }) => { guests.said(g, { t: 'close', page: 'k1' }); g.sent.length = 0; };
    // the agent; the page it is done on; whose message; and what k1, the chat's own page and k2 hear of its bubble.
    // Then how it is: `kept`, the message waits in the tab itself; what comes `before` it is done, and `during` it,
    // ahead of the answer; `line`, where the transcript has it after that, whether it is queued
    for (const [kind, on, whose, heard, { kept, before = () => {}, during = () => {}, line } = {}] of [
      ['Claude', 'there', 'ours', [[OK], [QUIET], [QUIET]]], ['Claude', 'here', 'theirs', [[QUIET], [OK], [QUIET]]],
      ['Codex', 'there', 'ours', [[OK], [QUIET], [QUIET]]], ['Codex', 'here', 'theirs', [[QUIET], [OK], [QUIET]]],
      ['Claude', 'there', 'ours', [[OK], [QUIET], [QUIET]], { kept: true }],
      ['Claude', 'there', 'ours', [[LATE], [STARTED], [STARTED]], { before: taken, line: false }],
      ['Codex', 'there', 'ours', [[LATE], [STARTED], [STARTED]], { before: ({ s }) => s.agent.finish(), line: false }],
      ['Claude', 'there', 'ours', [[{ ...LATE, why: 'unsupported' }], [], []], { before: () => { knobs.unqueue = 'unsupported'; }, line: true }],
      ['Claude', 'there', 'ours', [[], [QUIET], [QUIET]], { during: closes }],
      ['Claude', 'there', 'ours', [[], [STARTED], [STARTED]], { before: taken, during: closes, line: false }],
    ]) {
      const o = await office(), { s, sid, panel } = o.tab(kind), g = guest(4711), h = guest(4712), at = { ...o, s, g };
      o.page(g, sid); o.page(h, sid, 'k2'); o.open(h, sid, { next: 'k3' });   // k3 isn't ready yet: it is told nothing
      const say = { here: (msg) => panel.fire({ sid, ...msg }), there: (msg) => o.say(g, 'k1', { sid, ...msg }) };
      say.here({ type: 'send', text: 'hold on' }); if (kept) s.onward.state = 'moving';
      say.here({ type: 'send', text: 'hold ours' }); say.there({ type: 'send', text: 'hold theirs', n: 1 });
      const lines = () => s.history.filter((ev) => ev.text === `hold ${whose}`), [{ qid }] = lines(); before(at); await flush();
      for (const l of [g.sent, panel.got, h.sent]) l.length = 0;
      say[on]({ type: 'unqueue', qid }); during(at); for (let i = 0; i < 4; i++) await flush();
      const got = [g.posts('k1'), panel.got, h.posts('k2'), h.posts('k3')].map((l) => l.filter((x) => x.type === 'event' && x.ev.qid === qid).map(({ ev: { qid: _, ...ev } }) => ev));
      assert.deepStrictEqual([got, lines().map((ev) => ev.queued)], [[...heard, []], line === undefined ? [] : [line]], [kind, on, whose, kept, before, during].join(', '));
      delete knobs.unqueue; s.onward.state = ''; o.m.perch.dispose();
    }
    // the chat's own page is asked, and has moved to the sidebar by the answer: that is the page that asked
    const o = await office(), { s, sid, panel } = o.tab(), g = guest(4711), v = fakeView(); o.m.registered['perch.main'].resolveWebviewView(v.view); v.fire({ type: 'ready' });
    o.page(g, sid); for (const text of ['hold on', 'ours']) panel.fire({ type: 'send', sid, text });
    const { qid } = s.history.at(-1), of = (l) => l.filter((x) => x.type === 'event' && x.ev.kind === 'unqueued').map((x) => x.ev);
    panel.fire({ type: 'unqueue', sid, qid }); o.m.perch.move(sid, 'sidebar'); await flush();
    assert.deepStrictEqual([of(v.got), of(g.posts('k1'))], [[{ ...OK, qid }], [{ ...QUIET, qid }]]);
    o.m.perch.dispose();
  }

  // ---- add: files and words that a window has for the box of its page
  {
    const o = await office(), { s, sid, panel } = o.tab(), g = guest(4711), { file } = files(), a = file('a.md');
    const add = (x) => o.add(g, 'k1', x);
    let taken = 0; s.onward.taken = () => { taken++; };   // told as the chat's own page takes what waits in its box
    o.open(g, sid);
    for (const x of [{ files: [a, '/no/such.md'] }, { text: 'one', how: 'insert' }, { text: 'two', how: 'append' }, { text: 'three', how: 'line' }]) add(x);
    assert.deepStrictEqual([box(g.posts('k1')), o.guests.get('k1').box.prefill, o.guests.get('k1').box.chips.map((c) => c.path), s.prefill, s.chips], [[], 'one two\nthree', [a], '', []]);
    o.say(g, 'k1', { type: 'ready' });
    assert.deepStrictEqual([box(g.posts('k1')), g.posts('k1')[0].tabs[0].chips.map((c) => c.path), o.guests.get('k1').box.prefill, taken], [[{ kind: 'fill', text: 'one two\nthree' }], [a], '', 0]);
    // drawn, it gets each as it comes, and what fills a box takes the place of what is there
    g.sent.length = 0;
    for (const how of ['insert', 'append', 'line', 'fill']) add({ text: how, how });
    assert.deepStrictEqual([box(g.posts('k1')), box(panel.got), s.prefill], [['insert', 'append', 'line', 'fill'].map((kind) => ({ kind, text: kind })), [], '']);
    o.open(g, sid, { next: 'k2' });
    for (const x of [{ text: 'one', how: 'insert' }, { text: 'all of it', how: 'fill' }]) o.add(g, 'k2', x);
    assert.strictEqual(o.guests.get('k2').box.prefill, 'all of it');
    // words for the chat's own box go there alone, drawn or not
    o.m.perch.deliver(sid, 'here'); assert.deepStrictEqual([box(panel.got), box(g.posts('k1')).length, o.guests.get('k2').box.prefill], [[{ kind: 'insert', text: 'here' }], 4, 'all of it']);
    o.m.perch.move(sid, 'sidebar'); o.m.perch.deliver(sid, 'later'); assert.deepStrictEqual([s.prefill, box(g.posts('k1')).length], ['later', 4]);
    o.m.perch.dispose();
  }

  // ---- what is for the chat's own box here goes to its own page alone: dictation, an answer handed over by the title
  // bar, and the keyboard for the empty box of an item's new chat
  {
    const o = await office(), { sid, panel } = o.tab(), g = guest(4711), own = [{ kind: 'voice', phase: 'recording' }, { kind: 'insert', text: 'said' }, { kind: 'fill', text: 'answer to hi' }];
    const events = (l) => l.filter((x) => x.type === 'event').map((x) => x.ev);
    o.page(g, sid); panel.got.length = 0;
    o.m.perch.voice.phase(sid, 'recording'); o.m.perch.voice.deliver(sid, 'said');
    const two = o.tab('Codex'); two.s.send('hi'); two.panel.show(true, true);
    o.m.picks.push((i) => i.sid === sid); await o.m.commands['perch.handoff']();
    assert.deepStrictEqual([events(panel.got), events(g.posts('k1'))], [own, []]);
    // a window opens the item's chat while it is still being named
    const { setTitle } = o.m.perch, h = guest(4712);
    o.m.perch.setTitle = function (s, name) { o.m.ui.panels.at(-1).fire({ type: 'ready' }); o.page(h, s.id, 'k2'); o.m.ui.panels.at(-1).got.length = 0; return setTitle.call(this, s, name); };
    assert.deepStrictEqual(await o.m.commands['perch.openItemChat']({ key: 'jira:DEMO-1', name: 'DEMO-1' }), { result: 'created' });
    const made = o.m.ui.panels.at(-1); assert.deepStrictEqual([events(made.got), events(h.posts('k2'))], [[{ kind: 'caret' }], []]);
    made.got.length = 0; made.fire({ type: 'ready' }); assert.deepStrictEqual(events(made.got).map((ev) => ev.kind), ['clear', 'busy', 'status']);   // given once
    o.m.perch.dispose();
  }

  // ---- for one page: what a page asks for is told to it alone, whoever else shows the chat
  {
    const past = { sessions: ['s1', 's2', 's3'].map((id, i) => ({ kind: 'claude', id, title: 'T ' + id, named: true, updatedAt: Date.now() - (i + 1) * 60000 })) };
    const o = await office({ past }), { s, sid, panel } = o.tab(), g = guest(4711), h = guest(4712), { perch } = o.m, a = files().file('a.md');
    o.page(g, sid); o.page(h, sid, 'k2');
    /** What of kind `kind` k1, the chat's own page and k2 are told as `act` is done, once one of them is. */
    const told = async (kind, act) => {
      for (const l of [g.sent, panel.got, h.sent]) l.length = 0;
      const all = () => [g.posts('k1'), panel.got, h.posts('k2')].map((l) => l.filter((x) => kinds([x])[0] === kind));
      act(); for (let i = 0; i < 400 && !all().flat().length; i++) await new Promise((r) => setTimeout(r, 5));
      await flush(); return all();
    };
    const alone = async (kind, msg) => {
      const [[there, ...more], ...others] = await told(kind, () => o.say(g, 'k1', msg)), [k1, [here, ...twice], k2] = await told(kind, () => panel.fire(msg));
      assert.deepStrictEqual([!!there, more, others, !!here, twice, k1, k2], [true, [], [[], []], true, [], [], []], JSON.stringify(msg));
      return there;
    };
    const find = { type: 'findFiles', sid, paths: [a] }; assert.deepStrictEqual((await alone('foundFiles', find)).files, { [a]: a });
    // the page that asked has gone by then: the answer goes nowhere, nor to the sidebar
    const v = fakeView(); o.m.registered['perch.main'].resolveWebviewView(v.view); v.fire({ type: 'ready' });
    o.page(h, sid, 'k3'); o.say(h, 'k3', find); o.guests.said(h, { t: 'close', page: 'k3' });
    await told('foundFiles', () => panel.fire(find)); assert.strictEqual(kinds(v.got).includes('foundFiles'), false);
    assert.match((await alone('subagentUsage', { type: 'subagentUsage', sid })).error, /no Claude session yet/);
    perch.searchBar.toggle = () => {}; perch.searchFolders = () => [];
    for (const msg of [{ type: 'indexStatus' }, { type: 'indexStatus', totals: true }, { type: 'searchPause' }, { type: 'searchFolder', root: '/no', on: true }, { type: 'searchBack', root: '/no' }]) assert.match((await alone('indexStatus', { sid, ...msg })).why, /No folder is open/);
    for (const toggle of [async () => {}, async () => { throw new Error('no'); }]) { perch.toggleSearch = toggle; await alone('indexStatus', { type: 'searchToggle', sid }); }
    assert.ok((await alone('profileRenamed', { type: 'renameProfile', sid, id: 'none', name: 'Acme' })).error);
    // the lists of sessions: the page that shows one has what is done in it, and hears how that went
    assert.deepStrictEqual((await alone('allSessions', { type: 'allSessions' })).rows.map((r) => r.key), ['claude:s1', 'claude:s2', 'claude:s3']);
    assert.deepStrictEqual((await told('allSessions', () => o.say(h, 'k2', { type: 'allSessions' }))).map((l) => l.length), [0, 0, 1]);
    assert.strictEqual((await alone('listed', { type: 'renameListed', key: 'claude:s1', title: 'New name' })).title, 'New name');
    const e = o.guests.get('k1'), rows = (l) => l.map((x) => x.rows.length);
    assert.deepStrictEqual((await told('listed', () => o.say(g, 'k1', { type: 'deleteListed', key: 'claude:s1' }))).map((l) => l.map((x) => x.gone)), [[true], [], []]);
    assert.deepStrictEqual((await told('recent', () => perch.sendRecent(e))).map(rows), [[2], [], []]);
    o.say(g, 'k1', { type: 'openRecent', key: 'claude:s2' }); await flush(); assert.strictEqual(perch.sessions.at(-1).agentSessionId, 's2');
    // the login that a page's footer asks for is its chat's
    const logins = []; perch.meterLogin = (x) => logins.push(x && x.id);
    o.say(g, 'k1', { type: 'meterLogin' }); panel.fire({ type: 'meterLogin' }); assert.deepStrictEqual(logins, [sid, sid]);
    // the buttons under a secret's note: its values, or why nothing was done, are for the page they were pressed in;
    // what is done, for all
    s.send('hello');
    s.agent.emit(Object.defineProperty({ kind: 'secretFound', outcome: 'withheld', tool: 'Bash', rules: ['assignment'], names: ['Secret assignment'], where: [], allow: [{ hash: 'e'.repeat(64), rule: 'assignment', length: 9 }] },
      'values', { value: [{ rule: 'assignment', name: 'Secret assignment', value: 'made-up-1' }] }));
    const { nid } = s.history.at(-1), show = { type: 'noteAction', sid, action: 'secretShow:' + nid }, not = { type: 'noteAction', sid, action: 'secretNotSecret:' + nid }, { secretAllow } = perch;
    assert.deepStrictEqual((await alone('noteShow', show)).ev.values, [{ name: 'Secret assignment', value: 'made-up-1' }]);
    perch.secretAllow = async () => { throw new Error('the disk is full'); };
    assert.strictEqual((await alone('noteSay', not)).ev.text, 'Not remembered: the disk is full');
    perch.secretAllow = secretAllow;
    assert.deepStrictEqual((await told('noteDone', () => o.say(g, 'k1', not))).map((l) => l.length), [1, 1, 1]);
    assert.match((await alone('noteSay', show)).ev.text, /./);   // its values are let go
    perch.dispose();
  }
  // and the list of profiles, where the chat has none that it can run on: it opens under the message that waits for one
  {
    const o = await office(), { s, sid, panel } = o.tab(), g = guest(4711), h = guest(4712), { perch } = o.m, { profile } = s;
    o.page(g, sid); o.page(h, sid, 'k2');
    const opened = () => { const all = [g.posts('k1'), panel.got, h.posts('k2')].map((l) => l.filter((x) => x.type === 'openProfiles').length); for (const l of [g.sent, panel.got, h.sent]) l.length = 0; return all; };
    let n = 0; const send = () => o.say(g, 'k1', { type: 'send', sid, text: 'go', n: ++n });
    const { removingFolder } = perch;
    for (const [why, on, off] of [
      ['none', () => { s.profile = ''; }],
      ['gone', () => { s.profile = 'no-such'; }],
      ['its folder going', () => { perch.removingFolder = () => true; }, () => { perch.removingFolder = removingFolder; }],
      ['gone as it is used', () => { perch.noteProfileUsed = () => { s.profile = 'no-such'; }; }, () => { delete perch.noteProfileUsed; }],
    ]) {
      on(); opened(); send(); assert.deepStrictEqual(opened(), [1, 0, 0], why);
      if (why !== 'gone as it is used') { panel.fire({ type: 'send', sid, text: 'go' }); assert.deepStrictEqual(opened(), [0, 1, 0], why); }
      if (off) off(); s.profile = profile;
    }
    assert.strictEqual(s.agent, null);
    s.profile = ''; o.say(h, 'k2', { type: 'send', sid, text: 'go', n: 1 }); assert.deepStrictEqual(opened(), [0, 0, 1]);
    // so with the buttons of a note that lead there
    o.say(g, 'k1', { type: 'noteAction', sid, action: 'claudeLogin' }); assert.deepStrictEqual(opened(), [1, 0, 0]);
    s.onGateway = () => true; perch.putOnWay = () => {}; o.say(g, 'k1', { type: 'noteAction', sid, action: 'gatewayLeave' }); assert.deepStrictEqual(opened(), [1, 0, 0]);
    // its page gone before its turn came, a message is the chat's own page's to see to
    let go; s.sendWait = new Promise((r) => { go = r; }); send(); o.guests.said(g, { t: 'close', page: 'k1' }); go(); await flush();
    assert.deepStrictEqual([opened(), s.askProfile], [[0, 1, 0], false]);
    perch.dispose();
  }
  // so with a message of Codex's whose turn finds the profile gone, right away or once the turn before it has ended
  for (const queued of [false, true]) for (const closed of [false, true]) {
    const o = await office(), { s, sid, panel } = o.tab('Codex'), g = guest(4711); o.page(g, sid);
    if (queued) panel.fire({ type: 'send', sid, text: 'hold on' });
    let go; s.sendWait = new Promise((r) => { go = r; });
    o.say(g, 'k1', { type: 'send', sid, text: 'two', n: 1 }); panel.fire({ type: 'send', sid, text: 'three' });
    if (queued) { go(); await flush(); }
    if (closed) o.guests.said(g, { t: 'close', page: 'k1' });
    const { profileChecked } = o.m.perch; o.m.perch.profileChecked = function (...x) { s.profile = 'no-such'; return profileChecked.apply(this, x); };
    if (queued) { s.profile = 'no-such'; s.agent.finish(); } else go();
    await flush();
    assert.deepStrictEqual([g.posts('k1'), panel.got].map((l) => l.filter((x) => x.type === 'openProfiles').length), closed ? [0, queued ? 1 : 2] : [1, queued ? 0 : 1], JSON.stringify([queued, closed]));
    o.m.perch.dispose();
  }

  // ---- the title and the icon: the guest is told of what has changed, and of nothing else
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-guests-mark-')), at = (f) => path.join(dir, f);
    for (const f of ['black.svg', 'white.svg', 'drawn-black.svg', 'drawn-white.svg']) fs.writeFileSync(at(f), '<svg/>');
    fs.writeFileSync(at('company.json'), JSON.stringify({ name: 'Acme Works', icons: { claude: { light: 'black.svg', dark: 'white.svg' }, working: { light: 'drawn-black.svg', dark: 'drawn-white.svg' } } }));
    fs.writeFileSync(at('gateway-env'), 'export ANTHROPIC_BASE_URL=https://gw.example/llm-api\nexport ANTHROPIC_AUTH_TOKEN=t\n');
    const o = await office({ config: { 'claude.gatewayEnv': at('gateway-env') }, company: at('company.json'), globals: { 'perch.claude.newTabsOnGateway': true } });
    const a = o.tab(), b = o.tab(), g = guest(4711), still = { light: at('black.svg'), dark: at('white.svg') };
    o.open(g, a.sid); assert.deepStrictEqual(g.of('page')[0].icon, still);
    o.say(g, 'k1', { type: 'ready' });
    const looks = () => g.sent.splice(0).filter((x) => x.t === 'look').map(({ t, page, ...x }) => (assert.deepStrictEqual([t, page], ['look', 'k1']), x));
    const drawn = (p) => ({ light: p.iconPath.light.path, dark: p.iconPath.dark.path }), there = (icon) => [icon.light, icon.dark].map((f) => fs.existsSync(f));
    looks(); await o.m.perch.setTitle(a.s, 'Rotate the keys');
    assert.deepStrictEqual(looks(), [{ title: 'Rotate the keys' }]);
    // at work it shows the drawing that every tab here shows, and its page's line shows the same file
    a.s.send('hold');
    const { workIcon } = g.posts('k1').filter((x) => x.type === 'tabs').at(-1).tabs[0], [first, ...more] = looks();
    assert.deepStrictEqual([first, more, workIcon], [{ icon: drawn(a.panel) }, [], { light: 'https://web/r' + drawn(a.panel).light, dark: 'https://web/r' + drawn(a.panel).dark }]);
    assert.ok(drawn(a.panel).light.includes('/working-icons/'));
    // another chat starts to work: one new copy for all, so that they draw in step
    b.s.send('hold');
    const second = drawn(b.panel);
    assert.deepStrictEqual([g.posts('k1').filter((x) => x.type === 'tabs').at(-1).tabs[0].workIcon.light, looks(), drawn(a.panel), there(first.icon), there(second)], ['https://web/r' + second.light, [{ icon: second }], second, [false, false], [true, true]]);
    // so does a page that is opened now, from the start; and each page's line is told of the copy
    const h = guest(4712); o.open(h, a.sid, { next: 'k2' });
    const [{ icon: third }] = h.of('page'), line = (p) => p.lastTabs().tabs[0].workIcon.light;
    assert.deepStrictEqual([looks(), h.of('look'), drawn(a.panel), drawn(b.panel), line(a.panel), line(b.panel), there(second), there(third)], [[{ icon: third }], [], third, third, 'vscode-resource://host' + third.light, 'vscode-resource://host' + third.light, [false, false], [true, true]]);
    o.guests.gone(h);
    // its own tab done with, and the other chat too: the guest's draws on, and the copy goes as that is closed
    o.m.perch.move(a.sid, 'sidebar'); b.s.agent.finish();
    assert.deepStrictEqual([looks(), there(third)], [[], [true, true]]);
    o.guests.said(g, { t: 'close', page: 'k1' });
    assert.deepStrictEqual([there(third), g.sent], [[false, false], []]);
    o.m.perch.dispose();
  }

  // ---- marks: a page that isn't in view in its window says in its title that something is there for the user: a
  // prompt, a question, a secret kept back, or a turn that has ended. The chat's own tab is marked as it was: not for a
  // turn's end
  {
    const o = await office(), { s, sid, panel } = o.tab(), g = guest(4711), h = guest(4712);
    await o.m.perch.setTitle(s, 'Keys'); s.send('hello');
    o.page(g, sid, 'k1', AWAY); o.page(h, sid, 'k2'); panel.show(false, false);
    const w = guest(4713); o.page(w, o.tab().sid, 'k3', AWAY);   // of another chat
    /** What k1's and k2's titles became since the last call, and the own tab's now. */
    const now = () => [...[g, h].map((w) => w.sent.splice(0).filter((x) => 'title' in x).map((x) => x.title)), panel.title];
    const seen = (visible, by = g, page = 'k1') => o.guests.said(by, { t: 'seen', page, visible, active: visible }), marked = (w, page) => w.posts(page).filter((x) => x.type === 'tabs').at(-1).tabs[0].attention;
    const permission = { kind: 'permission', id: 'p1', tool: 'Bash', input: { command: 'ls' } }, question = { kind: 'question', id: 'q1', questions: [{ question: 'Which region?', options: [] }] };
    for (const [ev, own] of [[permission, '● Keys'], [question, 'Keys']]) {
      panel.show(own === 'Keys', false); now();   // for the question the own tab is in view
      const answer = ask(s, ev);
      assert.deepStrictEqual([marked(g, 'k1'), marked(h, 'k2')], [true, false]);
      assert.deepStrictEqual(now(), [['● Keys'], [], own], ev.kind);
      // looked at, it goes on waiting; answered, by whichever page, it doesn't
      seen(true); assert.deepStrictEqual(now(), [[], [], own]);
      seen(false); o.say(h, 'k2', { type: 'permission', sid, id: ev.id, decision: 'deny' }); await answer;
      assert.deepStrictEqual(now(), [['Keys'], [], 'Keys'], ev.kind);
    }
    // two wait, the second asked for as the first is looked at: the answer to one is not to both
    panel.show(false, false);
    const first = ask(s, permission); seen(true); now();
    const second = ask(s, question); assert.deepStrictEqual(now(), [[], [], '● Keys']);
    panel.fire({ type: 'permission', sid, id: 'p1', decision: 'allow' }); assert.deepStrictEqual(now(), [[], [], '● Keys']);
    panel.fire({ type: 'permission', sid, id: 'q1', decision: 'deny' }); assert.deepStrictEqual(now(), [['Keys'], [], 'Keys']);
    await Promise.all([first, second]); seen(false);
    // a prompt whose process has gone
    ask(s, permission); assert.deepStrictEqual(now(), [['● Keys'], [], '● Keys']);
    s.restart(); assert.deepStrictEqual(now(), [['Keys'], [], 'Keys']);
    // a turn that ends; being looked at is all it asks for
    s.send('hold on'); s.agent.emit({ kind: 'busy', busy: true }); assert.deepStrictEqual(now(), [[], [], 'Keys']);
    s.agent.finish(); assert.deepStrictEqual([marked(g, 'k1'), marked(h, 'k2')], [true, false]); assert.deepStrictEqual(now(), [['● Keys'], [], 'Keys']);
    s.restart(); seen(false); assert.deepStrictEqual(now(), [[], [], 'Keys']);   // the end of its process is no look
    seen(true, h, 'k2'); assert.deepStrictEqual([g.sent, h.sent], [[], []]);
    seen(true); assert.deepStrictEqual(now(), [['Keys'], [], 'Keys']);
    s.send('hold on'); s.agent.finish(); assert.deepStrictEqual(now(), [[], [], 'Keys']);   // in view now, as k2 is
    seen(false); s.agent.emit({ kind: 'busy', busy: false }); assert.deepStrictEqual(now(), [[], [], 'Keys']);   // no turn ended
    const { panel: there } = o.guests.get('k1'); o.guests.said(g, { t: 'seen', page: 'k1', visible: false, active: true }); assert.deepStrictEqual([there.visible, there.active], [false, true]);
    // a secret that the check kept back; one that it hid from a tool's answer asks for nothing
    seen(false);
    const found = (outcome) => s.agent.emit({ kind: 'secretFound', outcome, tool: 'Bash', rules: ['aws-key'], names: ['AWS access key'], where: [], allow: [] });
    found('hidden'); assert.ok(s.history.at(-1).nid); assert.deepStrictEqual(now(), [[], [], 'Keys']);
    found('withheld'); assert.deepStrictEqual(now(), [['● Keys'], [], '● Keys']);
    seen(true); assert.deepStrictEqual(now(), [['Keys'], [], '● Keys']);
    panel.show(true, true); assert.deepStrictEqual(now(), [[], [], 'Keys']);
    // its mark comes back with a page whose connection broke; so does that of a prompt which came meanwhile
    const { stamp } = o.guests.get('k1'), again = (x) => { o.guests.gone(g); o.open(g, sid, { page: 'k1', next: 'k9', have: stamp, ...x }); return g.of('page').at(-1).title; };
    assert.strictEqual(again(AWAY), 'Keys');
    s.send('hold on'); s.agent.finish(); assert.deepStrictEqual([again(AWAY), again(AWAY), again({}), again(AWAY)], ['● Keys', '● Keys', 'Keys', 'Keys']);
    ask(s, permission); o.guests.gone(g);
    assert.deepStrictEqual([again({}), again(AWAY), w.of('look')], ['Keys', '● Keys', []]);
    // so does what comes while it is away, as to a page that isn't in view; and the answer to what it was marked for
    // takes the mark off. Another chat's page has neither
    const away = (does) => { for (const x of [g, w]) o.guests.gone(x); does(); return [again(AWAY), (o.open(w, theirs, { page: 'k3', next: 'k8', have: stamp, ...AWAY }), w.of('page').at(-1).title === theirName)]; }, theirs = o.guests.get('k3').sid, theirName = o.m.perch.get(theirs).title;
    assert.deepStrictEqual(away(() => o.say(h, 'k2', { type: 'permission', sid, id: 'p1', decision: 'deny' })), ['Keys', true]);
    s.agent.finish(); seen(true); seen(false); s.send('hold on'); assert.deepStrictEqual([away(() => {}), away(() => s.agent.finish())], [['Keys', true], ['● Keys', true]]);
    o.m.perch.dispose();
  }

  // ---- an answer to a prompt or a question: every page of the chat is told, as its card closes on each, and the chat
  // keeps the same. It says which window answered, while more than one shows the chat
  {
    const o = await office(), { s, sid, panel } = o.tab(), g = guest(4711), h = guest(4712, 'SSH'), Q = [{ question: 'Which region?', options: [] }];
    s.ensureAgent(); o.page(g, sid); o.page(h, sid, 'k2'); o.open(h, sid, { next: 'k3' });   // k3 isn't ready yet
    const say = { here: (msg) => panel.fire(msg), browser: (msg) => o.say(g, 'k1', msg), SSH: (msg) => o.say(h, 'k2', msg) };
    const of = (l) => l.filter((x) => kinds([x])[0] === 'settled').map((x) => x.ev), told = () => { const all = [panel.got, g.posts('k1'), h.posts('k2'), h.posts('k3')].map(of); for (const l of [panel.got, g.sent, h.sent]) l.length = 0; return all; };
    const west = { 'Which region?': 'west' }, kept = [];
    for (const [i, [on, tool, answer, says, keeps]] of [
      ['browser', 'Bash', { decision: 'allow' }, { text: 'Bash: allow, in works (browser)', where: 'works (browser)' }, { kind: 'note', text: 'Bash: allow, in works (browser)' }],
      ['here', 'Write', { decision: 'always' }, { text: 'Write: always, in works (desktop)', where: 'works (desktop)' }, { kind: 'note', text: 'Write: always, in works (desktop)' }],
      ['SSH', 'Bash', { decision: 'deny' }, { text: 'Bash: deny, in works (SSH)', where: 'works (SSH)' }, { kind: 'note', text: 'Bash: deny, in works (SSH)' }],
      ['browser', '', { decision: 'answer', answers: { 'Which region?': ' west ', other: ' ' } }, { text: '', where: 'works (browser)', questions: Q, answers: west }, { kind: 'answered', questions: Q, answers: west, where: 'works (browser)' }],
      ['here', '', { decision: 'deny' }, { text: '', where: 'works (desktop)', questions: Q, answers: {} }, { kind: 'answered', questions: Q, answers: {}, where: 'works (desktop)' }],
    ].entries()) {
      const id = `p${i}`, waits = ask(s, tool ? { kind: 'permission', id, tool, input: {} } : { kind: 'question', id, questions: Q }), ev = { kind: 'settled', id, ...says };
      told(); say[on]({ type: 'permission', sid, id, ...answer }); await waits;
      assert.deepStrictEqual([told(), s.history.at(-1)], [[[ev], [ev], [ev], []], keeps]); kept.push(keeps);
      // the first answer counts: one that comes after it does nothing, and nobody hears of it
      for (const other of ['here', 'browser', 'SSH']) say[other]({ type: 'permission', sid, id, decision: 'allow' });
      assert.deepStrictEqual([told(), s.history.at(-1)], [[[], [], [], []], keeps]);
    }
    // a page made later reads the same
    o.say(h, 'k3', { type: 'ready' }); assert.deepStrictEqual(h.posts('k3').filter((x) => ['note', 'answered'].includes(kinds([x])[0])).map((x) => x.ev), kept);
    // a card that is taken back wasn't answered: that is told as ever
    ask(s, { kind: 'permission', id: 'p9', tool: 'Bash', input: {} }); told(); s.post({ kind: 'taken_back', id: 'p9' });
    assert.deepStrictEqual([told(), s.history.at(-1)], [[[], [], [], []], { kind: 'note', text: 'Bash: taken back' }]);
    // one window shows the chat, whichever that is, and in however many tabs: none is named, not for the pages of
    // another chat either
    const only = async (window, page, chat, where) => {
      const x = o.m.perch.get(chat), waits = ask(x, { kind: 'permission', id: 'p10', tool: 'Bash', input: {} }); o.say(window, page, { type: 'permission', sid: chat, id: 'p10', decision: 'allow' }); await waits;
      assert.deepStrictEqual([of(window.posts(page)).at(-1), x.history.at(-1).text], [{ kind: 'settled', id: 'p10', text: `Bash: allow${where ? ', in ' + where : ''}`, where }, `Bash: allow${where ? ', in ' + where : ''}`]);
    };
    const two = o.tab(); two.s.ensureAgent(); o.guests.gone(g); o.guests.gone(h); o.page(h, two.sid, 'k4');
    ask(s, { kind: 'permission', id: 'p10', tool: 'Bash', input: {} }); told(); panel.fire({ type: 'permission', sid, id: 'p10', decision: 'allow' });
    assert.deepStrictEqual([told()[0], s.history.at(-1)], [[{ kind: 'settled', id: 'p10', text: 'Bash: allow', where: '' }], { kind: 'note', text: 'Bash: allow' }]);
    // its own tab in the sidebar, which isn't open
    o.m.perch.move(sid, 'sidebar'); o.page(g, sid); o.page(g, sid, 'k5'); o.page(h, two.sid, 'k6'); await only(g, 'k5', sid, '');
    o.open(h, sid, { next: 'k7' }); await only(g, 'k5', sid, 'works (browser)'); await only(h, 'k6', two.sid, 'works (SSH)');
    o.m.perch.dispose();
  }
  // so with a question that Codex asks without waiting: the card has gone as the answer comes, the chat's next message
  {
    const o = await office(), { s, sid, panel } = o.tab('Codex'), g = guest(4711), Q = [{ question: 'Which region?', options: [] }], west = { 'Which region?': 'west' };
    o.page(g, sid); s.send('hold on'); s.agent.emit({ kind: 'question', id: 'q1', async: true, questions: Q });
    g.sent.length = 0; panel.got.length = 0; o.say(g, 'k1', { type: 'permission', sid, id: 'q1', decision: 'answer', answers: west });
    const events = (l) => l.filter((x) => x.type === 'event').map((x) => x.ev), [settled, user] = events(panel.got);
    assert.deepStrictEqual([settled, user.kind, user.by, events(g.posts('k1'))], [{ kind: 'settled', id: 'q1', text: '', where: 'works (browser)', questions: Q, answers: west }, 'user', 'k1#0', events(panel.got)]);
    assert.deepStrictEqual(s.history.filter((ev) => ev.kind === 'answered'), [{ kind: 'answered', questions: Q, answers: west, where: 'works (browser)' }]);
    o.m.perch.dispose();
  }

  // ---- the chat keeps its last 2000 lines, and each call of a sub-agent is one. What is still open stays, however far
  // back: a prompt, a question, a message in the queue, and that of the turn that runs, by which its page knows that
  // the turn has begun. A page made by then has it, and it ends there as on any other
  {
    knobs.results = true;   // a turn ends with its result, as the real ones do
    const LINES = 2000, Q = [{ question: 'Which region?', options: [] }], ENDS = ['settled', 'dequeued'];
    /** The line of the message that the running turn has, if it is still there. */
    const own = (s) => s.history.filter((ev) => ev.kind === 'user' && !ev.queued).slice(-1);
    /** What a sub-agent does meanwhile: `n` lines. */
    const work = (s, n = LINES) => Array.from({ length: n }, (_, i) => { const ev = { kind: 'tool_use', id: `t${i}`, name: 'Read', input: {}, sub: true }; s.agent.emit(ev); return ev; });
    /** The chat has these lines and no others. */
    const has = (s, lines, what) => assert.ok(s.history.length === lines.length && lines.every((ev, i) => s.history[i] === ev), `${what}: ${s.history.length} lines, from ${JSON.stringify(s.history.slice(0, 2))}`);
    /** A chat at work, with a page here and one in the browser: `says` is what the one in `from` says. */
    const working = async (vendor, from) => {
      const o = await office(), t = o.tab(vendor), g = guest(4711); t.s.send('hold on'); o.page(g, t.sid);
      return { o, ...t, g, says: (msg) => (from === 'here' ? t.panel.fire({ sid: t.sid, ...msg }) : o.say(g, 'k1', { sid: t.sid, ...msg })) };
    };
    const prompt = ({ s }) => { ask(s, { kind: 'permission', id: 'p1', tool: 'Bash', input: {} }); }, question = ({ s }) => { ask(s, { kind: 'question', id: 'p1', questions: Q }); };
    const noWait = ({ s }) => s.agent.emit({ kind: 'question', id: 'p1', async: true, questions: Q }), message = ({ says }) => says({ type: 'send', text: 'hold it', n: 1 });
    const answer = (x) => ({ says }) => says({ type: 'permission', id: 'p1', ...x }), west = answer({ decision: 'answer', answers: { 'Which region?': 'west' } }), begins = ({ s }) => s.agent.finish();
    for (const [what, vendor, opens, ends] of [
      ['a prompt', 'Claude', prompt, answer({ decision: 'allow' })], ['a question', 'Claude', question, west], ['a question asked without waiting', 'Codex', noWait, west],
      ['a message in the queue', 'Claude', message, begins], ["a message in Codex's queue", 'Codex', message, begins],
      // written as the turn is on its way to another account, it waits in the tab for the process there
      ['a message kept in the tab', 'Claude', (t) => { t.s.onward.state = 'moving'; message(t); }, ({ s }) => {
        const [{ composed, qid }] = s.queue.splice(0); s.onward.state = ''; s.dispatch(composed, { qid, unseen: true }); s.agent.finish();
      }],
    ]) for (const from of ['here', 'browser']) {
      const t = await working(vendor, from), { o, s, sid, panel, g } = t, h = guest(4712, 'SSH'), name = `${what}, ${from}`, [turn] = own(s);
      opens(t); const line = s.history.at(-1), [first, was] = JSON.parse(JSON.stringify([turn, line])), lines = work(s);
      has(s, [turn, line, ...lines.slice(2)], name);
      o.open(h, sid, { next: 'k2' }); o.say(h, 'k2', { type: 'ready' });
      const given = h.posts('k2'), at = kinds(given).indexOf('clear') + 1; assert.deepStrictEqual(given.slice(at, at + 2).map((x) => x.ev), [first, was], name);
      for (const l of [panel.got, g.sent, h.sent]) l.length = 0;
      ends(t);
      const ended = [panel.got, g.posts('k1'), h.posts('k2')].map((l) => l.filter((x) => ENDS.includes(kinds([x])[0])).map(({ ev }) => [ev.kind, ev.id || ev.qid]));
      assert.deepStrictEqual(ended, Array(3).fill([was.qid ? ['dequeued', was.qid] : ['settled', 'p1']]), name);
      if (opens === noWait) assert.deepStrictEqual(s.queue.map((m) => m.message.text), ['An answer to the question you asked:\n- Which region?\n  west'], name);
      // by then it is a line as any other, and goes as they do; a message's, once the turn that began with it is over
      const runs = was.qid ? line : turn; await flush();
      work(s, 1); assert.deepStrictEqual([s.history.length, s.history[0] === runs, s.history[1].kind], [LINES, true, 'tool_use'], name);
      s.agent.finish(); work(s, 1); assert.deepStrictEqual([s.history.length, s.history[0].kind], [LINES, 'tool_use'], `${name}, its turn over`);
      s.onward.state = ''; o.m.perch.dispose();
    }
    // its words are the turn's, and go back with those of the turn, however long that has run. Of a picture alone there
    // is nothing to go back, as its page let go of it when the turn began: it isn't said to be in the box, either
    for (const [msg, given] of [[{ text: 'hold it' }, [{ kind: 'insert', text: 'hold it', back: [1] }]], [{ text: '', images: [PIC] }, [{ kind: 'insert', text: '', back: [1] }]]]) for (const n of [0, LINES]) {
      const t = await working('Claude', 'browser'), { s, g } = t; knobs.hold = true;
      t.says({ type: 'send', n: 1, ...msg }); work(s); begins(t); const [line] = own(s); work(s, n); assert.ok(s.history.includes(line) && line.by === 'k1#1' && !line.queued);
      g.sent.length = 0; s.agent.emit({ kind: 'loginFailed', text: 'Failed to authenticate.' }); await flush();
      assert.deepStrictEqual([box(g.posts('k1')), / The message is back in the box\.$/.test(s.history.at(-1).text)], [given, !!msg.text]);
      delete knobs.hold; t.o.m.perch.dispose();
    }
    // one that ended with no answer goes as any line does, though it may look open, and another beside it is
    for (const [how, vendor, opens, ends] of [
      ['a prompt taken back', 'Claude', prompt, ({ s }) => s.agent.emit({ kind: 'taken_back', id: 'p1' })], ['a question taken back', 'Claude', question, ({ s }) => s.agent.emit({ kind: 'taken_back', id: 'p1' })],
      ['a question dismissed', 'Codex', noWait, answer({ decision: 'deny' })], ['a prompt cleared away', 'Claude', prompt, ({ s }) => s.post({ kind: 'clear' })],
      ['a prompt whose agent is let go', 'Claude', prompt, ({ s }) => s.restart()], ['a prompt whose agent has ended', 'Claude', prompt, ({ s }) => { s.agent.ended = true; }],
      ['a message taken back', 'Claude', message, ({ s }) => s.unqueue(s.history.at(-1).qid)], ['a message dropped with its turn', 'Codex', message, ({ s }) => s.interrupt()],
      ['a message whose agent is let go', 'Claude', message, ({ s }) => s.restart()], ['a prompt that nothing waits for', 'Claude', ({ s }) => s.agent.emit({ kind: 'permission', id: 'p1', tool: 'Bash', input: {} }), () => {}],
    ]) {
      const t = await working(vendor, 'browser'), { s } = t; opens(t); ends(t); for (let i = 0; i < 4; i++) await flush();
      if (!s.agent || s.agent.ended) s.send('hold again');
      const beside = { id: 'p2', kind: 'question', questions: Q, async: vendor === 'Codex' };
      if (beside.async) s.agent.emit(beside); else ask(s, beside);
      const turn = s.busy ? own(s) : [], lines = work(s); has(s, [...turn, beside, ...lines.slice(turn.length + 1)], how); t.o.m.perch.dispose();
    }
    // with more open than that, all of it stays, and of the rest the newest line alone. So does that of a message to
    // Claude, which is there before the message is in the queue
    for (const vendor of ['Claude', 'Codex']) {
      const t = await working(vendor, 'here'), { o, s } = t; s.queue = Array.from({ length: LINES + 1 }, (_, i) => ({ qid: `q${i}` }));
      const queued = s.queue.map(({ qid }) => ({ kind: 'user', text: 'next', queued: true, qid })), open = [...own(s), ...queued]; s.history.push(...queued);
      const [, newest] = work(s, 2); has(s, [...open, newest], 'more open than the chat keeps');
      message(t); const line = s.history.at(-1); assert.strictEqual(line.text, 'hold it'); has(s, [...open, line], 'a message written then'); has(s, [...open, line, ...work(s, 1)], 'and what comes after it');
      o.m.perch.dispose();
    }
    // what was said before comes ahead of what is here by then: the oldest of it goes, whichever agents said it
    for (const x of [{}, { periods: [{ kind: 'claude', resume: 'sess-o', said: true }, { kind: 'codex', resume: 'thr-o', said: true }] }]) {
      const said = Array.from({ length: 1000 }, (_, i) => ({ kind: 'text', text: `said ${i}` })); let read;
      const past = { transcripts: { 'thr-o': { events: said, earlier: 0 } }, hold: new Promise((r) => { read = r; }) };
      const chat = { id: 'c1', kind: 'codex', title: 'Release', titled: true, resume: 'thr-o', location: 'sidebar', ...x };
      const o = await office({ state: { 'perch.sessions.v1': { active: 'c1', counters: {}, sessions: [chat] } }, past }), s = o.m.perch.get('c1');
      s.send('hold on'); noWait({ s }); work(s, 1500); const [, ...since] = s.history;
      read(); await s.past;
      assert.deepStrictEqual([s.history.length, s.history.slice(0, LINES - since.length)], [LINES, said.slice(since.length - LINES)]);
      assert.ok(since.every((ev, i) => s.history[LINES - since.length + i] === ev)); o.m.perch.dispose();
    }
    delete knobs.results;
  }

  // ---- the company's budget is read as often as with a tab of its gateway in view here, while a page of one is there
  {
    const o = await office(), { s, sid, panel } = o.tab(), other = o.tab(), third = o.tab(), g = guest(4711), { perch } = o.m;
    perch.budgetApplies = () => true; for (const x of [s, third.s]) x.onWindowGateway = () => true; other.s.onWindowGateway = () => false;
    const views = []; perch.budget.update = ({ inView }) => views.push(inView);
    const last = () => views.splice(0).at(-1), seen = (visible, page = 'k1') => { o.guests.said(g, { t: 'seen', page, visible, active: false }); return last(); };
    third.panel.show(false, false);
    panel.show(true, true); assert.strictEqual(last(), true); panel.show(false, false); assert.strictEqual(last(), false);
    o.m.vscode.window.state.focused = false;   // nobody sits at this window
    o.open(g, other.sid, { next: 'k0' }); o.open(g, sid, AWAY); assert.strictEqual(last(), false);
    assert.deepStrictEqual([seen(true), seen(false), seen(true)], [true, false, true]);
    o.guests.said(g, { t: 'close', page: 'k1' }); assert.strictEqual(last(), false);
    o.open(g, sid); assert.strictEqual(last(), true);
    o.guests.gone(g); assert.strictEqual(last(), false);
    // whichever of its chats it is, and whichever page of that
    o.open(g, third.sid, AWAY); o.open(g, third.sid, { next: 'k2', ...AWAY }); assert.strictEqual(last(), false);
    assert.deepStrictEqual([seen(true, 'k2'), seen(false, 'k2')], [true, false]);
    panel.show(true, true); assert.strictEqual(last(), false);   // as it was: in view in a window that isn't looked at
    o.m.perch.dispose();
  }

  // ---- what stands for its tab's panel: what is set on it or posted to it goes to the guest, by the page's key
  {
    const o = await office(), { sid } = o.tab(), g = guest(4711), { Uri, ThemeIcon } = o.m.vscode;
    o.open(g, sid); o.open(g, sid, { next: 'k2' }); g.sent.length = 0;
    const { panel } = o.guests.get('k2');
    panel.title = 'Rotate the keys'; panel.webview.postMessage({ type: 'x', list: [1] });
    for (const icon of [Uri.file('/a/one.svg'), { light: Uri.file('/a/light.svg'), dark: Uri.file('/a/dark.svg') }, new ThemeIcon('loading~spin'), undefined]) panel.iconPath = icon;
    assert.deepStrictEqual(g.sent, [{ t: 'look', page: 'k2', title: 'Rotate the keys' }, { t: 'post', page: 'k2', msg: { type: 'x', list: [1] } },
      ...[{ file: '/a/one.svg' }, { light: '/a/light.svg', dark: '/a/dark.svg' }, { theme: 'loading~spin' }, null].map((icon) => ({ t: 'look', page: 'k2', icon }))]);
    o.m.perch.dispose();
  }

  // ---- opened again, by a tab that shows a page already: that page goes on where its HTML is as one made now would
  // be, whether its window has gone meanwhile or not; else a new one takes its place
  {
    const o = await office(), { sid } = o.tab(), g = guest(4711); await flush();
    o.open(g, sid);
    const { stamp } = g.of('page')[0], keys = () => o.guests.all().map((e) => e.key);
    /** What the `page` for this open says of the page. */
    const again = (x) => { o.open(g, sid, x); const { page, same, html } = g.of('page').at(-1); return [page, same, html !== undefined]; };
    assert.deepStrictEqual([again({ page: 'k1', next: 'k2', have: stamp }), keys()], [['k1', true, false], ['k1']]);
    o.guests.gone(g); g.sent.length = 0;
    assert.deepStrictEqual([again({ page: 'k1', next: 'k2', have: stamp }), keys()], [['k1', true, false], ['k1']]);
    // it says ready no more, so it is told everything at once, after the page; and that no dictation runs for it
    assert.deepStrictEqual([g.sent[0].t, kinds(g.posts('k1'))], ['page', ['tabs', 'meter', 'budget', 'commands', 'linkRules', 'secretCheck', 'indexing', 'clear', 'busy', 'status', 'voice']]);
    g.sent.length = 0;
    assert.deepStrictEqual([again({ page: 'k1', next: 'k2', have: 'f'.repeat(64) }), keys()], [['k2', false, true], ['k2']]);
    assert.deepStrictEqual([g.posts('k2'), o.guests.get('k2').ready], [[], false]);
    // so where the tab names the first page still, as it never had the one that took its place. That one, too, is its
    // window's alone
    assert.deepStrictEqual([again({ page: 'k1', next: 'k3', have: null }), keys()], [['k3', false, true], ['k3']]);
    const h = guest(4712); o.open(h, sid, { page: 'k1', next: 'k9', have: null }); assert.deepStrictEqual([h.sent, keys(), o.logged().map((l) => l.replace(/^.*?left /, ''))], [[], ['k3'], ['"open": its page isn\'t its own']]);
    // a tab with no page gets one, whatever stamp it names
    assert.deepStrictEqual([again({ next: 'k4', have: stamp }), keys()], [['k4', false, true], ['k3', 'k4']]);
    // its chat gone: the page it had goes too
    o.open(g, 'no-chat', { page: 'k3', next: 'k5' });
    assert.deepStrictEqual([g.sent.at(-1), keys()], [{ t: 'ended', page: 'k3' }, ['k4']]);
    o.m.perch.dispose();
  }

  // with it goes the number of the last message taken from the page the tab had: for ten minutes after that has gone
  {
    const o = await office(), { s, sid } = o.tab(), g = guest(4711), h = guest(4712);
    let t = 1e6; o.m.perch.now = () => t;
    o.page(g, sid); const { stamp } = o.guests.get('k1');
    const send = (page, n) => o.say(g, page, { type: 'send', sid, text: `${page}#${n}`, n }), got = () => s.agent.sent.length;
    const again = (x) => { o.open(g, sid, x); const p = g.of('page').at(-1); return [p.page, p.same, p.taken]; };
    send('k1', 1); send('k1', 2);
    assert.deepStrictEqual(again({ page: 'k1', next: 'k2', have: stamp }), ['k1', true, 2]);
    send('k1', 2); send('k1', 3); assert.deepStrictEqual([got(), o.guests.get('k1').taken], [3, 3]);   // it counts on
    o.guests.gone(g); t += 599999;
    assert.deepStrictEqual(again({ page: 'k1', next: 'k2', have: stamp }), ['k1', true, 3]);
    // another page in its place is told the number of the one before, and counts its own from 1
    assert.deepStrictEqual(again({ page: 'k1', next: 'k2', have: 'another' }), ['k2', false, 3]);
    send('k2', 1); assert.deepStrictEqual([got(), o.guests.get('k2').taken], [4, 1]);
    // whichever connection of its window asks
    o.guests.gone(g); o.open(h, sid, { page: 'k2', next: 'k3', have: stamp }); assert.deepStrictEqual([h.of('page')[0].taken, o.guests.get('k2').guest === h], [1, true]);
    // whether anything is known of the page is told as well: not once it was gone for that long, nor of one that never
    // was, or that showed another chat
    const known = (x) => [...again(x), g.of('page').at(-1).known], two = o.tab();
    o.guests.gone(h); t += 599999; assert.deepStrictEqual(known({ page: 'k2', next: 'k3', have: stamp }), ['k2', true, 1, true]);
    o.guests.gone(g); t += 600000; assert.deepStrictEqual(known({ page: 'k2', next: 'k3', have: stamp }), ['k2', true, 0, false]);
    assert.deepStrictEqual(known({ page: 'k9', next: 'k4', have: stamp }), ['k9', true, 0, false]);
    assert.deepStrictEqual(known({ next: 'k5' }), ['k5', false, 0, false]);
    send('k5', 1); o.guests.gone(g); o.open(g, two.sid, { page: 'k5', next: 'k6', have: stamp }); assert.deepStrictEqual([g.of('page').at(-1).known, o.guests.get('k5').taken], [false, 0]);
    o.m.perch.dispose();
  }

  // ---- what stood for its tab's panel isn't kept with that: it has the page's HTML, some 390 KB
  {
    const o = await office(), g = guest(4711); o.page(g, o.tab().sid); const panel = new WeakRef(o.guests.get('k1').panel); o.guests.gone(g);
    v8.setFlagsFromString('--expose-gc'); const gc = vm.runInNewContext('gc');
    for (let i = 0; i < 400 && panel.deref(); i++) { await new Promise((r) => setTimeout(r, 5)); gc(); }
    assert.strictEqual(panel.deref(), undefined);
    o.m.perch.dispose();
  }

  // ---- what its window puts in the box is taken once, by its number, as a message is. That the box has it is said
  // with what shows it, the list of the files or the words: till the page has that, its window keeps it. So it is said
  // of what comes to nothing, too: a file that is there already, or is none, and those that a message doesn't take
  {
    const o = await office(), { s, sid } = o.tab(), g = guest(4711), { file } = files(), [a, b] = ['a.md', 'b.md'].map(file), more = Array.from({ length: 50 }, (_, i) => file(`f${i}.md`));
    const add = (n, x) => o.guests.said(g, { t: 'add', page: 'k1', n, ...x }), names = (l) => l.map((x) => path.basename(x));
    /** What k1 was posted since: the files that its box has by it, or the words; each with what it says of an `add`. */
    const went = () => g.sent.splice(0).map(({ msg, added }) => [msg.type === 'tabs' ? msg.tabs[0].chips.map((x) => x.name) : msg.ev.text, added]), note = (text) => s.post({ kind: 'note', text });
    o.page(g, sid); note('one'); o.m.perch.sendTabs(); assert.deepStrictEqual(went(), [['one', undefined], [[], undefined]]);
    add(1, { files: [a] }); assert.deepStrictEqual(went(), [[['a.md'], 1]]);
    add(2, { text: 'two', how: 'append' }); assert.deepStrictEqual(went(), [['two', 2]]);
    add(2, { text: 'two', how: 'append' }); add(2, { files: [b] }); add(1, { files: [b] }); assert.deepStrictEqual([went(), o.logged()], [[], []]);
    add(3, { files: [a] }); add(4, { files: ['/no/such.md'] }); assert.deepStrictEqual(went(), [[['a.md'], 3], [['a.md'], 4]]);
    add(9, { files: more }); assert.deepStrictEqual(went(), [['A message takes 50 files; the rest were left out', undefined], [['a.md', ...names(more).slice(0, 49)], 9]]);
    note('one'); o.m.perch.sendTabs(); assert.deepStrictEqual(went().map(([, added]) => added), [undefined, 9]);
    // its window is told of the last once more as it opens the page again; another page in its place goes on from
    // there, as these are the tab's
    const again = (x) => { o.guests.gone(g); g.sent.length = 0; o.open(g, sid, { page: 'k1', next: 'k2', have: o.guests.get('k1')?.stamp || stamp, ...x }); const [{ page, added }] = g.of('page'); g.sent.length = 0; return [page, added]; }, { stamp } = o.guests.get('k1');
    assert.deepStrictEqual(again(), ['k1', 9]); add(9, { text: 'nine', how: 'append' }); assert.deepStrictEqual(went(), []); add(10, { text: 'ten', how: 'append' }); assert.deepStrictEqual(went(), [['ten', 10]]);
    assert.deepStrictEqual(again({ have: 'another' }), ['k2', 10]); o.add(g, 'k2', { n: 10, text: 'ten', how: 'append' }); o.add(g, 'k2', { n: 11, text: 'eleven', how: 'append' });
    o.say(g, 'k2', { type: 'ready' }); assert.deepStrictEqual(g.sent.flatMap(({ msg, added }) => (msg.ev && msg.ev.kind === 'fill' ? [[msg.ev.text, added]] : [])), [['eleven', 11]]);
    assert.deepStrictEqual([again({ page: 'k9' }), again({ page: null, next: 'k3' })], [['k9', 0], ['k3', 0]]);
    o.m.perch.dispose();
  }

  // ---- what comes into a page's box from here has a number: words, what ✎ asked for, and files. Its window says which
  // of them the page had last as it opens it again, and is told the later ones: the words with the page, ahead of all
  // that the chat has said, and the files in the first list
  {
    const { file } = files(), [a, b, c] = ['a.md', 'b.md', 'c.md'].map(file), APPEND = { kind: 'append', text: 'two' };
    /** A page that has had a file, words, and the answer to ✎, as things 1 to 3: with a chat, and the answer. */
    const start = async () => {
      const o = await office(), { s, sid, panel } = o.tab(), g = guest(4711); let t = 1e6; o.m.perch.now = () => t;
      o.page(g, sid); const { stamp } = o.guests.get('k1');
      panel.fire({ type: 'send', sid, text: 'hold on' }); o.say(g, 'k1', { type: 'send', sid, text: 'three', n: 1 }); const { qid } = s.history.at(-1); g.sent.length = 0;
      o.add(g, 'k1', { files: [a] }); o.add(g, 'k1', { text: 'two', how: 'append' }); o.say(g, 'k1', { type: 'unqueue', sid, qid }); for (let i = 0; i < 4; i++) await flush();
      const x = { ...o, s, sid, g, stamp, OK: { kind: 'unqueued', qid, ok: true },
        /** What went to the page's box since, each with its number: an event, or the names of the files listed. */
        puts: () => g.sent.splice(0).flatMap(({ put, msg }) => (put ? [[put, msg.type === 'tabs' ? msg.tabs[0].chips.map((c) => c.name) : msg.ev]] : [])),
        /** Opened again, `y` over what its window says: what it is told that it missed, by number, and which files. */
        again(puts, y) { o.guests.gone(g); g.sent.length = 0; o.open(g, sid, { page: 'k1', next: 'k2', have: stamp, puts, ...y }); const [{ page, missed }] = g.of('page'), list = g.posts(page).find((m) => m.type === 'tabs'); return [missed.map((m) => [m.put, m.msg.ev]), list ? list.tabs[0].chips.map((c) => c.name) : []]; },
        later: (ms) => { t += ms; } };
      return x;
    };
    {
      const x = await start(), { OK, g } = x; assert.deepStrictEqual(x.puts(), [[1, ['a.md']], [2, APPEND], [3, OK]]);
      // none of it had come there; then what had, one by one. A file that it is told of anew has a new number, as its
      // window may miss that, too. All of it is an event of the chat, as it was, with the last `add` by then
      assert.deepStrictEqual(x.again(0), [[[2, APPEND], [3, OK]], ['a.md']]); assert.deepStrictEqual(g.of('page')[0].missed[0], { put: 2, added: 2, msg: { type: 'event', sid: x.sid, ev: APPEND } });
      assert.deepStrictEqual(x.puts(), [[4, ['a.md']]]); assert.deepStrictEqual(x.again(1), [[[2, APPEND], [3, OK]], ['a.md']]);
      assert.deepStrictEqual(x.again(2), [[[3, OK]], ['a.md']]); const [[last]] = x.puts(); assert.deepStrictEqual([last, x.again(3), x.puts()], [6, [[], ['a.md']], [[7, ['a.md']]]]);
      // had, it is the page's own from there on, which says so with its next message (`paths`), and in no list here
      assert.deepStrictEqual([x.again(7), x.puts()], [[[], []], []]);
      x.add(g, 'k1', { files: [b] }); assert.deepStrictEqual(x.puts(), [[8, ['b.md']]]); x.m.perch.sendTabs(); assert.deepStrictEqual(x.puts(), [], 'told once');
      // one taken out of the box is no more in it, and may come again
      const { chips } = x.guests.get('k1').box; x.say(g, 'k1', { type: 'chipRemove', sid: x.sid, id: chips[0].id }); assert.deepStrictEqual(x.puts(), []); x.add(g, 'k1', { files: [b] }); assert.deepStrictEqual(x.puts(), [[9, ['b.md']]]);
      assert.deepStrictEqual(x.again(8), [[], ['b.md']]);
      x.m.perch.dispose();
    }
    // the words that it missed say which `add` was the last as they came, and nothing of a later one
    {
      const x = await start(), { g } = x; x.add(g, 'k1', { files: [b] }); x.add(g, 'k1', { text: 'three', how: 'append' }); x.again(0);
      assert.deepStrictEqual(g.of('page')[0].missed.map(({ put, added }) => [put, added]), [[2, 2], [3, 2], [5, 4]]); x.m.perch.dispose();
    }
    // the page that takes its place: so much is known of the one before, for whose box the words are; the files are in
    // the new one's. That for the ten minutes, too. What an office that never knew it says has higher numbers than it
    // had. One that isn't there to take the words (`have` null) can't be told: the new one is, once, behind all that
    // the chat has said, as it has a box then
    for (const [y, away, known] of [[{ have: 'another' }, 0, true], [{ have: null }, 599999, true], [{}, 599999, true], [{}, 600000, false], [{ have: 'another' }, 600000, false], [{ page: 'k9' }, 0, false]]) {
      const x = await start(), { g } = x, at = JSON.stringify([y, away]), gone = y.have === null; x.guests.gone(g); x.later(away); const [missed, listed] = x.again(0, y), [{ page, same }] = g.of('page');
      assert.deepStrictEqual([missed.map(([n]) => n), g.of('page')[0].known], [known && !gone ? [2, 3] : [], known], at); if (!same) x.say(g, page, { type: 'ready' });
      if (gone) { const last = g.sent.slice(-2).map(({ msg }) => msg.ev); assert.deepStrictEqual(last, [APPEND, x.OK]); }
      assert.deepStrictEqual([same ? listed : x.guests.get(page).box.chips.map((c) => c.path), x.puts()], [known ? (same ? ['a.md'] : [a]) : [], known ? [[4, ['a.md']], ...(gone ? [[5, APPEND], [6, x.OK]] : [])] : []], at);
      if (!same) { x.say(g, page, { type: 'ready' }); assert.deepStrictEqual(x.puts(), [], at); }
      x.again(40, { page }); x.puts(); x.add(g, page, { text: 'two', how: 'append' }); assert.deepStrictEqual(x.puts(), [[41, APPEND]], at);
      x.m.perch.dispose();
    }
    // the new one goes before it was ready: the words are for the next, as that says it is. It goes before its window
    // had them: the one after it has them once, too
    {
      const x = await start(), { g } = x; x.again(1, { have: null }); x.again(1, { page: 'k2', next: 'k3', have: null }); x.say(g, 'k3', { type: 'indexStatus' }); assert.deepStrictEqual(x.puts(), []);
      x.say(g, 'k3', { type: 'ready' }); assert.deepStrictEqual(x.puts(), [[4, APPEND], [5, x.OK]]); x.again(1, { page: 'k3', next: 'k4', have: null }); x.say(g, 'k4', { type: 'ready' }); assert.deepStrictEqual(x.puts(), [[6, APPEND], [7, x.OK]]);
      x.m.perch.dispose();
    }
    // a hundred of them are kept, the last ones; and a list of files says no number where it has none that is new
    {
      const x = await start(), { g } = x; for (let i = 0; i < 110; i++) x.add(g, 'k1', { text: 'w' + i, how: 'append' });
      const [missed] = x.again(0); assert.deepStrictEqual([missed.length, missed[0], missed.at(-1)], [100, [14, { kind: 'append', text: 'w10' }], [113, { kind: 'append', text: 'w109' }]]);
      x.m.perch.dispose();
    }
    // the files of a message come from the page: their list here is no news of files, also while the message waits to
    // be put together, and is not told again. Another file beside them is
    {
      const x = await start(), { g, s, sid } = x, d = file('d.md'); x.puts(); let go; s.sendWait = new Promise((r) => { go = r; });
      x.say(g, 'k1', { type: 'send', sid, text: 'with b', paths: [b, d], n: 2 }); assert.deepStrictEqual([x.puts(), paths(x.guests.get('k1').box)], [[], [a, b, d]]);
      x.add(g, 'k1', { files: [c] }); assert.deepStrictEqual([x.puts(), x.again(3), x.again(5)], [[[4, ['a.md', 'b.md', 'd.md', 'c.md']]], [[], ['c.md']], [[], []]]); go(); for (let i = 0; i < 4; i++) await flush();
      assert.strictEqual(String(s.agent.sent.at(-1)), 'with b' + filesBlock('claude', [b, d])); x.m.perch.dispose();
    }
    // what came for a page that wasn't ready yet, by no number, is there for the next one: words, and files in no list
    {
      const x = await start(), { g, s, sid } = x, next = (page, key) => x.again(9, { page, next: key, have: null }); x.say(g, 'k1', { type: 'send', sid, text: 'with b', paths: [b], n: 2 });
      next('k1', 'k2'); s.putBack([{ text: 'with b', chips: [{ path: b }], by: 'k1#2' }]); next('k2', 'k3'); g.sent.length = 0; x.say(g, 'k3', { type: 'ready' });
      assert.deepStrictEqual(x.puts(), [[10, ['b.md']], [11, { kind: 'fill', text: 'with b', back: [] }]]); x.m.perch.dispose();
    }
    // its window may never have had that one, and have the first page still: that one's numbers are its messages', and
    // the box is the later one's, also where the first goes on. So through a second one that never came there
    for (const have of ['another', 'its own']) for (const twice of [false, true]) {
      const x = await start(), { g, s, sid, stamp } = x, next = (key, y) => { x.again(3, { page: 'k1', next: key, have: 'another', ...y }); return g.of('page')[0]; }; x.say(g, 'k1', { type: 'send', sid, text: 'with b', paths: [b], n: 2 });
      next('k2'); s.putBack([{ text: 'with b', chips: [{ path: b }], by: 'k1#2' }]); if (twice) next('k3'); const { page, taken, known } = next('k4', have === 'its own' ? { have: stamp } : {}); assert.deepStrictEqual([page, taken, known], [have === 'its own' ? 'k1' : 'k4', 2, true]);
      if (have === 'another') { g.sent.length = 0; x.say(g, 'k4', { type: 'ready' }); }
      assert.deepStrictEqual(x.puts(), [[4, ['b.md']], [5, { kind: 'fill', text: 'with b', back: [] }]]); x.say(g, page, { type: 'send', sid, text: 'on', n: 3 }); assert.strictEqual(s.history.at(-1).by, page + '#3'); x.m.perch.dispose();
    }
    // what is no page's box isn't numbered: what the chat says, a bubble that went quietly, one that was taken too late
    {
      const x = await start(), { g, s, sid } = x; x.puts(); s.post({ kind: 'note', text: 'one' }); x.m.perch.raw({ type: 'x' });
      for (const ev of [{ kind: 'unqueued', qid: 'q', ok: true, quiet: true }, { kind: 'unqueued', qid: 'q', ok: false, why: 'taken' }, { kind: 'caret' }]) x.m.perch.sendTo('k1', sid, ev);
      assert.deepStrictEqual([g.sent.length, x.puts()], [5, []]);
      x.m.perch.dispose();
    }
  }

  // ---- while the page is away: what ✎ asked for is told as it is back, as its words are in no box; and of what the
  // page asked for otherwise nothing. What is put back goes to the chat's own box, and to the page no more
  {
    const o = await office(), { s, sid, panel } = o.tab(), g = guest(4711); o.page(g, sid); const { stamp } = o.guests.get('k1');
    const again = () => { g.sent.length = 0; o.open(g, sid, { page: 'k1', next: 'k2', have: stamp, puts: 0 }); return g.of('page')[0].missed; };
    panel.fire({ type: 'send', sid, text: 'hold on' }); for (const n of [1, 2, 3]) o.say(g, 'k1', { type: 'send', sid, text: 'm' + n, n }); const [q1, q2, q3] = s.history.slice(-3).map((h) => h.qid), OK = { kind: 'unqueued', qid: q1, ok: true };
    o.say(g, 'k1', { type: 'unqueue', sid, qid: q1 }); o.guests.gone(g); panel.got.length = 0; for (let i = 0; i < 4; i++) await flush();
    assert.deepStrictEqual([panel.events(sid), again()], [[{ ...OK, quiet: true }], [{ put: 1, added: 0, msg: { type: 'event', sid, ev: OK } }]]);
    s.agent.unqueue = async () => ({ ok: false, why: 'taken' }); o.say(g, 'k1', { type: 'unqueue', sid, qid: q2 }); o.guests.gone(g); for (let i = 0; i < 4; i++) await flush();
    assert.deepStrictEqual([again().length, s.history.some((h) => h.qid === q2)], [1, false]);
    o.guests.gone(g); panel.got.length = 0; s.putBack([{ text: 'm3', by: 'k1#3', qid: q3 }]); assert.deepStrictEqual([box(panel.got), again().length], [[{ kind: 'insert', text: 'm3', back: [] }], 1]);
    // so where another page has had its place since, which its window never got
    let say; s.agent.unqueue = () => new Promise((r) => { say = r; }); o.say(g, 'k1', { type: 'send', sid, text: 'm4', n: 4 }); const { qid: q4 } = s.history.at(-1);
    const h = guest(4712); o.page(h, sid, 'h1');   // another window's page has nothing to do with it
    o.say(g, 'k1', { type: 'unqueue', sid, qid: q4 }); for (const next of ['k5', 'k6']) { o.guests.gone(g); o.open(g, sid, { page: 'k1', next, have: 'another', puts: 0 }); } for (const w of [g, h]) o.guests.gone(w); say({ ok: true }); for (let i = 0; i < 4; i++) await flush();
    assert.deepStrictEqual(again().map((x) => [x.put, x.msg.ev]), [[1, OK], [2, { ...OK, qid: q4 }]]);
    // one that has gone for good, or that shows another chat, is told nothing
    o.m.perch.sendApart('k9', sid, OK, null); o.guests.gone(g); o.m.perch.sendApart('k1', o.tab().sid, OK, null); assert.strictEqual(again().length, 2);
    o.m.perch.dispose();
  }

  // ---- a message that the office has, and that is no line yet, as it waits to be put together: its number is told
  // with the page, so that this doesn't take it for one that has gone back to another box while it was away
  {
    const o = await office(), { s, sid } = o.tab(), g = guest(4711); o.page(g, sid); const { stamp } = o.guests.get('k1');
    const waits = (x) => { o.guests.gone(g); g.sent.length = 0; o.open(g, sid, { page: 'k1', next: 'k2', have: stamp, ...x }); const [{ taken, waits: list }] = g.of('page'); return [taken, list]; };
    const send = (n) => o.say(g, 'k1', { type: 'send', sid, text: 'm' + n, n }), settle = async () => { for (let i = 0; i < 6; i++) await flush(); };
    send(1); assert.deepStrictEqual(waits(), [1, []]);
    let go; s.sendWait = new Promise((r) => { go = r; }); send(2); send(3); o.say(g, 'k1', { type: 'stop', sid }); assert.deepStrictEqual([waits(), waits()], [[3, [2, 3]], [3, [2, 3]]]);
    go(); await settle(); assert.deepStrictEqual([waits(), s.agent.sent.map(String)], [[3, []], ['m1', 'm2', 'm3']]);
    // so once it came to nothing, as here where the chat has no profile by then, or to an error; and another page in
    // its place has none
    s.sendWait = new Promise((r) => { go = r; }); send(4); const { profile, sendNow } = s; s.profile = ''; go(); await settle(); assert.deepStrictEqual(waits(), [4, []]); s.profile = profile;
    s.sendWait = new Promise((r) => { go = r; }); send(5); s.sendNow = () => { throw new Error('no room'); }; go(); await settle(); assert.deepStrictEqual(waits(), [5, []]); s.sendNow = sendNow;
    // so with one that the chat has from before its window was opened again (groupsCarryOn.test.js), if this page's
    const { queue } = s; s.queue = ['k1#7', 'k9#8', 'k1#0', undefined].map((by) => ({ qid: 'q-' + by, composed: { by } })); assert.deepStrictEqual(waits(), [5, [7]]); s.queue = queue;
    s.sendWait = new Promise((r) => { go = r; }); send(6); assert.deepStrictEqual(waits({ have: 'another' }), [6, [6]]); assert.deepStrictEqual(waits({ page: 'k2', have: null, next: 'k3' }), [0, []]); go(); await settle();
    o.m.perch.dispose();
  }

  // ---- another page in the place of one: what that one had sent, and still waits, is the new one's, but none of its
  // messages, which have numbers of their own. Its line says so; given back, it comes to the box that is there now,
  // with its files, and by no number. Its pictures went with the page
  {
    const o = await office(), { s, sid, panel } = o.tab(), g = guest(4711), { file } = files(), [a, b] = ['a.md', 'b.md'].map(file); o.page(g, sid); const { stamp } = o.guests.get('k1');
    const send = (key, n, text, x) => o.say(g, key, { type: 'send', sid, text, n, ...x }), by = (l) => l.filter((x) => x.type === 'event' && x.ev.kind === 'user').map(({ ev }) => [ev.text, ev.by]);
    const next = (page, key, x) => { o.guests.gone(g); g.sent.length = 0; o.open(g, sid, { page, next: key, have: 'another', ...x }); };
    panel.fire({ type: 'send', sid, text: 'hold on' }); send('k1', 1, 'one', { paths: [a] }); send('k1', 2, 'two', { images: [PIC] }); next('k1', 'k2'); o.say(g, 'k2', { type: 'ready' });
    assert.deepStrictEqual(by(g.posts('k2')), [['hold on', undefined], ['one', 'k2#0'], ['two', 'k2#0']]); send('k2', 1, 'three', { paths: [b] });
    assert.deepStrictEqual([by(g.posts('k2')).at(-1), s.history.filter((h) => h.by).map((h) => h.by)], [['three', 'k2#1'], ['k1#1', 'k1#2', 'k2#1']]);
    // so through one more, which has yet to get ready; and for the chat's own page they are as they were
    next('k2', 'k3'); o.say(g, 'k3', { type: 'ready' }); assert.deepStrictEqual(by(g.posts('k3')).slice(1).map(([, x]) => x), ['k3#0', 'k3#0', 'k3#0']); send('k3', 1, 'four');
    panel.got.length = 0; panel.fire({ type: 'ready' }); assert.deepStrictEqual(by(panel.got).map(([, x]) => x), [undefined, 'k1#1', 'k1#2', 'k2#1', 'k3#1']);
    g.sent.length = 0; panel.got.length = 0; s.agent.emit({ kind: 'gatewayRefused', status: 401, message: 'no such key' }); for (let i = 0; i < 6; i++) await flush();
    assert.deepStrictEqual([box(g.posts('k3')), paths(o.guests.get('k3').box), box(panel.got)], [[{ kind: 'insert', text: 'one\n\ntwo\n\nthree\n\nfour', back: [1] }], [a, b], [{ kind: 'insert', text: 'hold on', back: [] }]]);
    // a picture alone has nothing left to give back
    panel.fire({ type: 'send', sid, text: 'hold on' }); send('k3', 2, ' ', { images: [PIC] }); const pic = s.history.at(-1); assert.strictEqual(s.pageKeeps(pic.by), true); next('k3', 'k4'); o.say(g, 'k4', { type: 'ready' });
    assert.deepStrictEqual([s.pageKeeps(pic.by), s.pageKeeps(undefined), s.comesBack({ text: ' ', chips: [], by: pic.by })], [false, false, false]);
    assert.strictEqual(o.tab().s.pageKeeps(undefined), false, "what the chat's own page wrote is kept by no other, also before the chat's first line");
    // while none is there it goes to the chat's own box; and whatever another window calls its pages by, it ends
    o.guests.gone(g); panel.got.length = 0; s.putBack([{ text: 'one', by: 'k1#1' }]); assert.deepStrictEqual(box(panel.got), [{ kind: 'insert', text: 'one', back: [] }]);
    next('k4', 'k1'); assert.deepStrictEqual([o.guests.get('k3').key, o.guests.get('k1').key], ['k1', 'k1']); next('k1', 'k1'); assert.strictEqual(o.guests.get('k2').key, 'k1'); next('k1', 'k2', { have: stamp }); assert.strictEqual(o.guests.get('k4').key, 'k1');
    o.m.perch.dispose();
  }

  // ---- a message that he took back himself goes to the page where he `clicked`, whoever wrote it: the chat's own, in
  // its tab or by a command, or one of another window, or the one in the place of that. With none there, or one that
  // shows another chat, it goes to the page that wrote it, as by itself
  {
    const o = await office(), { s, sid, panel } = o.tab(), g = guest(4711), h = guest(4712); o.page(g, sid); o.page(h, sid, 'k2'); o.page(h, o.tab().sid, 'k3');
    const goes = (clicked, key = 'k2') => { for (const got of [panel.got, g.sent, h.sent]) got.length = 0; s.putBack([{ text: 'one', by: 'k1#1', clicked }]); return [panel.got, g.posts('k1'), h.posts(key)].map((got) => box(got).map((ev) => ev.back)); };
    const OWN = [[[]], [], []], WROTE = [[], [[1]], []], OTHER = [[], [], [[]]];   // each `back`: by its number, or by none
    for (const [clicked, to] of [[sid, OWN], [null, OWN], ['k1', WROTE], ['k2', OTHER], [undefined, WROTE], ['k3', WROTE], ['k9', WROTE]]) assert.deepStrictEqual(goes(clicked), to, String(clicked));
    o.guests.gone(h); assert.deepStrictEqual(goes('k2'), WROTE); o.page(h, sid, 'k4', { page: 'k2', have: 'another' }); assert.deepStrictEqual(goes('k2', 'k4'), OTHER);
    // what he does on a page is his for as long as that is done, also where it fails. So in the chat's own editor tab,
    // as in another window
    let at; assert.throws(() => s.at('k4', () => { at = s.clicked; throw new Error('no room'); }), /no room/); assert.deepStrictEqual([at, s.clicked], ['k4', undefined]);
    s.interrupt = () => { at = s.clicked; }; panel.fire({ type: 'stop', sid }); assert.deepStrictEqual([at, s.clicked], [sid, undefined]); o.say(g, 'k1', { type: 'stop', sid }); assert.deepStrictEqual([at, s.clicked], ['k1', undefined]);
    o.m.perch.dispose();
  }

  // ---- a guest goes: its pages with it, and nothing else. The turn it began runs on, and the prompt waits
  {
    const o = await office(), one = o.tab(), two = o.tab('Codex'), g = guest(4711), other = guest(4712), { s, sid } = one;
    o.page(g, sid); o.open(g, two.sid, { next: 'k2' }); o.open(other, sid, { next: 'k3' });
    const [e] = o.guests.of(sid);
    o.say(g, 'k1', { type: 'send', sid, text: 'hold on', n: 1 }); ask(s, { kind: 'permission', id: 'p1', tool: 'Write', input: {} });
    one.panel.got.length = 0; g.sent.length = 0;
    o.guests.gone(g);
    assert.deepStrictEqual([o.guests.all().map((x) => x.key), o.guests.get('k1'), o.m.perch.sessions.length], [['k3'], undefined, 2]);
    assert.deepStrictEqual([s.busy, s.agent.interrupted, s.pending.size, one.panel.got], [true, 0, 1, []]);
    s.agent.finish(); assert.strictEqual(one.panel.events(sid).some((ev) => ev.text === 'answer to hold on'), true);
    e.panel.webview.postMessage({ type: 'x' }); e.panel.title = 'late'; e.panel.iconPath = undefined;   // it is no page any more
    assert.deepStrictEqual(g.sent, []);
    o.guests.gone(guest(4713));   // one that never had a page
    assert.strictEqual(o.guests.all().length, 1);
    // what stands for its tab's panel: in view and in front as the guest says, in no column of this window's. Disposed
    // of, the page has gone; that of a page gone before takes nothing from the one that has its key now
    o.open(g, sid, { seen: { visible: true, active: false } });
    const { panel } = o.guests.get('k1'); g.sent.length = 0;
    panel.reveal(); e.panel.dispose();
    assert.deepStrictEqual([panel.visible, panel.active, 'viewColumn' in panel, o.guests.all().map((x) => x.key)], [true, false, false, ['k3', 'k1']]);
    panel.dispose();
    assert.deepStrictEqual([o.guests.all().map((x) => x.key), g.sent], [['k3'], []]);
    o.m.perch.dispose();
  }

  // ---- the chat moves, to the sidebar and back at the office, and goes on with the other vendor: the page there stays
  // its page, and is told of what changes alone
  {
    const o = await office(), { s, sid, panel } = o.tab(), g = guest(4711), v = fakeView(); await flush();
    o.m.registered['perch.main'].resolveWebviewView(v.view); v.fire({ type: 'ready' });
    o.page(g, sid);
    const events = () => kinds(g.posts('k1')).filter((k) => k !== 'tabs');
    o.m.perch.move(sid, 'sidebar');
    assert.deepStrictEqual([kinds(v.got).includes('clear'), events(), g.of('look'), panel.disposed, o.m.perch.pagesOf(sid).map((f) => f.from)], [true, [], [], true, [null, 'k1']]);
    s.send('hello'); v.got.length = 0; s.post({ kind: 'note', text: 'one' });
    assert.deepStrictEqual([events().filter((k) => k === 'text' || k === 'note'), kinds(v.got)], [['text', 'note'], ['note']]);
    o.m.perch.move(sid, 'editor'); const back = o.m.ui.panels.at(-1); g.sent.length = 0; back.fire({ type: 'ready' });
    assert.deepStrictEqual([back !== panel, events(), o.m.perch.pagesOf(sid).map((f) => f.from)], [true, [], [sid, 'k1']]);
    await o.m.perch.continueIn('codex', { sid, model: null });
    const { kind, title } = g.posts('k1').filter((x) => x.type === 'tabs').at(-1).tabs[0];
    assert.deepStrictEqual([s.kind, kind, title, g.of('look')], ['codex', 'codex', s.title, [{ t: 'look', page: 'k1', icon: codexIcon(o.m) }]]);
    assert.strictEqual(o.guests.get('k1').sid, sid);
    o.m.perch.dispose();
  }

  // ---- the chat is closed: each page of it is told once
  {
    const o = await office(), one = o.tab(), two = o.tab(), g = guest(4711), other = guest(4712);
    o.open(g, one.sid); o.open(g, one.sid, { next: 'k2' }); o.open(other, one.sid, { next: 'k3' }); o.open(g, two.sid, { next: 'k4' });
    one.panel.dispose();   // its tab closed at the office
    assert.deepStrictEqual([g.of('ended'), other.of('ended')], [[{ t: 'ended', page: 'k1' }, { t: 'ended', page: 'k2' }], [{ t: 'ended', page: 'k3' }]]);
    assert.deepStrictEqual([o.guests.all().map((e) => e.key), o.m.perch.get(one.sid), g.sent.at(-1).t], [['k4'], undefined, 'ended']);
    o.m.perch.dispose();
  }

  // ---- the permission switches of this window (note 710), on a page that another window shows: they are this one's,
  // under the chat that the page was opened for, whatever is used here
  const ALL = 'all,shell,web,mcpRead,mcpChange,agents', LESS = 'shell,mcpRead,mcpChange,agents';
  /** What each of these windows' pages, or tabs here, was sent since: the chat under This tab, its mode, what is on. */
  const shows = async (...pages) => {
    await flush();
    return pages.map(({ got, sent }) => (got ? got.splice(0) : sent.splice(0).map(({ t, page, msg }) => ({ ...msg, on: `${t} ${page}` }))).map(({ type, html, on }) => {
      const [, name = '', mode = ''] = /<h2>This tab: (.*?), working in .* · mode: (\w+)<\/h2>/.exec(html) || []; assert.deepStrictEqual([type, !name], ['html', html.includes('No Claude tab open.')]);
      return [...(on ? [on] : []), name, mode, [...html.matchAll(/data-row="(\w+)" data-value="false" aria-checked="true"/g)].map(([, row]) => row).join()];
    }));
  };
  const set = (row, value) => ({ type: 'set', row, value });
  {
    const o = await office({ commandAnswers: { 'gannet.openPermissions': () => {} } }), notes = o.tab(), keys = o.tab(), codex = o.tab('Codex'), g = guest(4711), h = guest(4712), { ui, perch } = o.m, on = () => perch.permissions.centralValues();
    await perch.setTitle(notes.s, 'Release notes'); await perch.setTitle(keys.s, 'Keys'); notes.panel.fire({ type: 'setMode', sid: notes.sid, value: 'plan' });
    keys.panel.show(true, true); keys.panel.fire({ type: 'setMode', sid: keys.sid, value: 'acceptEdits' }); await flush(); const { length } = ui.panels;   // the one used last
    // written for that window, as a chat's page is; its files are in one folder. It is no chat's page, and no tab here
    o.switches(g, notes.sid); const [{ html, ...page }, ...more] = g.sent.splice(0);
    assert.deepStrictEqual([page, more], [{ t: 'page', permissions: true, page: 'p1', title: 'Permissions, works (desktop)', roots: ['/ext/fennets.perch/media'] }, []]);
    assert.ok(['style-src https://web;', 'href="https://web/r/ext/fennets.perch/media/permissionsTab.css"', 'src="https://web/r/ext/fennets.perch/media/permissionsTab.js"'].every((x) => html.includes(x)), html);
    assert.deepStrictEqual([o.guests.all(), ui.panels.length, await shows(g)], [[], length, [[]]]);
    o.say(g, 'p1', { type: 'ready' }); assert.deepStrictEqual(await shows(g), [[['post p1', 'Release notes', 'Plan', ALL]]]);
    // the tab here, and another window's page of them: a switch clicked in one of the three shows in all
    perch.permissionsTab.open(); const own = ui.panels.at(-1); own.fire({ type: 'ready' }); o.switches(h, codex.sid, { next: 'p2' }); assert.strictEqual(h.sent.shift().t, 'page'); o.say(h, 'p2', { type: 'ready' });
    assert.deepStrictEqual(await shows(own, g, h), [[['Keys', 'Edits', ALL]], [], [['post p2', '', '', ALL]]]);
    o.say(g, 'p1', set('web', false)); assert.deepStrictEqual([await shows(own, g, h), on().web], [[[['Keys', 'Edits', LESS]], [['post p1', 'Release notes', 'Plan', LESS]], [['post p2', '', '', LESS]]], false]);
    own.fire(set('web', true)); assert.deepStrictEqual([await shows(own, g, h), on().web], [[[['Keys', 'Edits', ALL]], [['post p1', 'Release notes', 'Plan', ALL]], [['post p2', '', '', ALL]]], true]);
    o.say(h, 'p2', set('all', false)); assert.deepStrictEqual([await shows(own, g, h), Object.values(on())], [[[['Keys', 'Edits', '']], [['post p1', 'Release notes', 'Plan', '']], [['post p2', '', '', '']]], Array(5).fill(false)]);
    // a folder's own are on a page that only this window can open: whoever clicked its place is told so, where he did,
    // and nothing opens at either. That window's answer changes nothing, also where it doesn't know such an ask
    for (const kind of ['workspace', 'copy']) {
      o.say(g, 'p1', { type: 'place', kind, path: '/work/app' }); await flush(); const [{ id, ...ask }, ...rest] = g.sent.splice(0);
      assert.deepStrictEqual([ask, rest, h.sent], [{ t: 'ask', page: 'p1', ask: 'message', args: { level: 'info', text: "A folder's own switches are changed in works (desktop), on its Repos page." } }, [], []]);
      o.guests.said(g, { t: 'answer', id, unknown: true });
    }
    assert.deepStrictEqual([ui.executedWith.filter(([id]) => id.startsWith('gannet.open')), ui.infos, await shows(own, g, h), o.logged()], [[], [], [[], [], []], []]);
    // opened there from another chat, the page goes on, with that one under This tab: it isn't loaded anew
    o.switches(g, keys.sid); assert.deepStrictEqual(await shows(g), [[['post p1', 'Keys', 'Edits', '']]]);
    keys.panel.fire({ type: 'setMode', sid: keys.sid, value: 'plan' }); assert.deepStrictEqual(await shows(g, h), [[['post p1', 'Keys', 'Plan', '']], []]);
    o.switches(g, null); assert.deepStrictEqual(await shows(g), [[['post p1', '', '', '']]]);
    // in another tab, by another key, it is another page, and the one before is gone
    o.switches(g, notes.sid, { next: 'p3' }); const [{ t, page: key }, ...none] = g.sent.splice(0); assert.deepStrictEqual([t, key, none], ['page', 'p3', []]);
    const had = new Set(), left = async (by, key1) => { o.logged(); o.say(by, key1, set('all', true)); assert.deepStrictEqual([await shows(own, g, h), Object.values(on()), o.logged().map((l) => l.replace(/^.*?other windows: /, ''))], [[[], [], []], Array(5).fill(false), first(had, `window ${by.pid}: left "say": its page isn't open there`)]); };
    own.got.length = 0; await left(g, 'p1');
    // a window has the page that it opened, and no other's; closed there, or gone with the window, nothing goes to it
    await left(h, 'p3'); o.guests.said(h, { t: 'close', page: 'p3' }); o.logged(); o.say(g, 'p3', set('web', true)); assert.deepStrictEqual(await shows(g, h), [[['post p3', 'Release notes', 'Plan', 'web']], [['post p2', '', '', 'web']]]);
    o.guests.said(g, { t: 'close', page: 'p3' }); own.fire(set('web', false)); assert.deepStrictEqual([(await shows(own, g, h)).map((l) => l.length), o.logged()], [[2, 0, 1], []]); await left(g, 'p3');
    o.guests.gone(h); own.fire(set('web', true)); assert.deepStrictEqual((await shows(own, g, h)).map((l) => l.length), [1, 0, 0]);
    perch.dispose();
  }
  // what doesn't fit is left, as with a chat's page: no switch changes, and the log has no word of it
  {
    const o = await office(), { sid } = o.tab(), g = guest(4711), h = guest(4712), was = o.m.perch.permissions.centralValues(); o.open(g, sid); o.switches(g, sid); o.switches(h, sid, { next: 'p2' }); await flush(); g.sent.length = h.sent.length = 0; o.logged();
    const had = new Set(), left = async (msg, why) => { o.guests.said(g, msg); await flush(); assert.deepStrictEqual([o.logged().map((l) => l.replace(/^.*?other windows: /, '')), g.sent, h.sent, o.m.perch.permissions.centralValues()], [first(had, `window 4711: left ${why}`), [], [], was], JSON.stringify(msg)); };
    const open = { t: 'open', permissions: true, page: null, next: 'p3', chat: sid, csp: 'https://web', base: 'https://web/r' }, say = (msg, page = 'p1') => ({ t: 'say', page, msg }), NO_TEXT = [undefined, null, 7, {}, ''];
    for (const [k, values] of Object.entries({ next: NO_TEXT, chat: [undefined, 7, {}, ''], csp: NO_TEXT, base: NO_TEXT })) for (const v of values) await left({ ...open, [k]: v }, `"open": its ${k} doesn't fit`);
    for (const permissions of [1, 'true', {}]) await left({ ...open, permissions }, '"open": its have doesn\'t fit');   // then it is a chat's, and lacks what that has
    for (const [good, k, ...values] of [[set('web', false), 'row', undefined, null, 7, '', 'SECRET', 'push', 'constructor'], [set('web', false), 'value', undefined, null, 0, 'false'], [{ type: 'place', kind: 'copy', path: '/SECRET' }, 'kind', undefined, null, 7, 'SECRET', 'central'],
      [{ type: 'place', kind: 'copy', path: '/SECRET' }, 'path', undefined, null, 7, '']]) for (const v of values) await left(say({ ...good, [k]: v }), `"say": its ${k} doesn't fit`);
    for (const type of ['SECRET', 'constructor', 'stop', 'openPermissions', 'send']) await left(say({ type, sid, row: 'web', value: false, kind: 'copy', path: '/SECRET' }), '"say": the page of the switches says nothing of that kind');
    // it has no box and no title bar; and a key that names a page, or a chat, is no other page's
    for (const x of [{ t: 'seen', visible: true, active: true }, { t: 'add', n: 1, text: 'SECRET', how: 'insert' }, { t: 'do', run: 'stop', args: {} }]) await left({ ...x, page: 'p1' }, `"${x.t}": its page isn't open there`);
    for (const next of ['k1', sid, 'p2']) await left({ ...open, next }, '"open": its next key is in use');
    for (const next of ['p1', 'p2']) await left({ t: 'open', page: null, next, chat: sid, have: null, puts: 0, csp: 'https://web', base: 'https://web/r', remotes: [], seen: { visible: true, active: true } }, '"open": its next key is in use');
    // both of its pages go on, and the mark of such an open is no fault in what else it says; with that window, both go
    o.guests.said(g, { ...say({ type: 'ready' }), permissions: true }); o.say(g, 'k1', { type: 'ready' }); await flush(); assert.deepStrictEqual([kinds(g.posts('p1')), kinds(g.posts('k1')).length > 1], [['html'], true]);
    o.guests.gone(g); g.sent.length = 0; await o.m.perch.permissionsTab.refresh(); await o.m.perch.permissions.setCentral('web', false); await o.m.perch.permissionsTab.refresh(); assert.deepStrictEqual([g.sent, o.guests.all()], [[], []]);
    o.m.perch.dispose();
  }

  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('GUEST PAGES OK');
})().catch((e) => { console.error('GUEST PAGES FAILED:', e.stack || e.message); process.exit(1); });
