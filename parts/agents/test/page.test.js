'use strict';
// Runs the real page script in a DOM and drives it the way the host does.
// a run that stops before it prints 'PAGE OK' fails: on a wait that never ends, with nothing left to keep it running,
// node stops, and with 0 unless this says otherwise
process.exitCode = 1;
const assert = require('assert');
const { JSDOM, VirtualConsole } = require('jsdom');
const { getHtml } = require('../src/webview');

// a page script that fails to parse or throws is reported as such, not as a missing 'ready' message; the cases go on, and
// the run has failed even when they all pass
let scriptFailed = false;
const virtualConsole = new VirtualConsole(); virtualConsole.on('jsdomError', (e) => { console.error('PAGE SCRIPT ERROR:', (e.detail && e.detail.message) || e.message); scriptFailed = true; process.exitCode = 1; });
const ICONS = { claude: { glyph: 'vscode-resource://host/claude.svg', image: 'vscode-resource://host/claude.png' }, codex: { glyph: 'vscode-resource://host/blossom.svg', image: 'vscode-resource://host/chatgpt.png' } };
const IMAGES_ONLY = { claude: { image: ICONS.claude.image }, codex: { image: ICONS.codex.image } };
const CUBE_MARK = { glyph: 'vscode-resource://host/ext/fennets.perch/media/cube-light.svg', tint: 'currentColor' };
/** The marks the host gives for `icons`: Claude's and Codex's with their tints, and the cube. */
const marksOf = (icons) => ({ ...(icons.claude ? { claude: { ...icons.claude, tint: '#D97757' } } : {}), ...(icons.codex ? { codex: { ...icons.codex, tint: 'currentColor' } } : {}), cube: CUBE_MARK });
const strip = (h) => h.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '');
// The page script lives inside a template literal, so an escape written one level short becomes a raw line break inside
// a string and the whole script fails to parse. Check that first, and say so plainly.
{
  const h = getHtml({ nonce: 'n', cspSource: 'x', marks: marksOf(ICONS) });
  const js = h.slice(h.indexOf('<script nonce'), h.lastIndexOf('</script>')).replace(/^<script[^>]*>/, '');
  try { new Function(js); } catch (e) { console.error('PAGE SCRIPT DOES NOT PARSE: ' + e.message + '. Look for an escape such as \\n written with one backslash too few in src/webview.js.'); process.exit(1); }
}

// a finger can't hover (Sean, 2026-12-13, on a tablet): on a screen that can't, what only a hover shows is always there: a
// past chat's ✎ and ⑂, a code block's or a command's Copy, a profile's ✎ (note 220)
{
  const css = getHtml({ nonce: 'n', cspSource: 'x', marks: marksOf(ICONS) }).match(/<style[^>]*>([\s\S]*?)<\/style>/)[1].replace(/\/\*[\s\S]*?\*\//g, '');
  // the rules in order, an @media's with its rules in it
  const parse = (text) => {
    const out = [];
    for (let i = 0; ;) {
      const open = text.indexOf('{', i);
      if (open < 0) return out;
      let depth = 1, j = open + 1;
      for (; depth && j < text.length; j++) depth += text[j] === '{' ? 1 : text[j] === '}' ? -1 : 0;
      const head = text.slice(i, open).trim(), body = text.slice(open + 1, j - 1);
      out.push(head.startsWith('@') ? { at: head, rules: head.startsWith('@media') ? parse(body) : [] } : { sels: head.split(',').map((s) => s.trim()), body });
      i = j;
    }
  };
  const decls = (body) => Object.fromEntries(body.split(';').map((x) => [x.slice(0, x.indexOf(':')).trim(), x.slice(x.indexOf(':') + 1).trim()]).filter(([k, v]) => k && v));
  const all = parse(css), top = all.filter((r) => r.sels);
  const touch = all.findIndex((r) => r.at && /^@media\s*\(hover:\s*none\)$/.test(r.at));
  assert.ok(touch >= 0, 'an @media (hover: none)');
  // what a hover shows or brightens; a new one is a choice: shown where nothing hovers, or there to tap already
  const SHOW = ['visibility', 'display', 'opacity'];
  const shows = top.filter((r) => r.sels.some((s) => s.includes(':hover')) && SHOW.some((p) => p in decls(r.body)));
  assert.deepStrictEqual(shows.flatMap((r) => r.sels.filter((s) => s.includes(':hover'))).sort(),
    ['#meter .phase.none:hover', '#past .row:hover .fork', '#past .row:hover .rename', '.allbox .it:hover .ren', '.code:hover .cp', '.pop.profiles .it:hover .ren', '.tab .x:hover', '.tool:hover .cp'], 'what a hover shows');
  // a tab's × and an empty phase only brighten: dimmed, they are there to tap
  const opacityOf = (sel) => top.filter((r) => r.sels.includes(sel)).map((r) => decls(r.body).opacity).filter(Boolean).at(-1);
  const THERE = { '.tab .x:hover': '.tab .x', '#meter .phase.none:hover': '#meter .phase.none' };
  for (const sel of Object.values(THERE)) assert.ok(parseFloat(opacityOf(sel)) >= 0.5, sel + ': there without a hover');
  for (const r of shows) {
    for (const s of r.sels.filter((x) => x.includes(':hover') && !(x in THERE))) {
      assert.ok(all.indexOf(r) < touch, s + ': the touch rules after it');
      const twin = s.replace(/:hover/g, ''), got = all[touch].rules.filter((t) => t.sels.includes(twin)).map((t) => decls(t.body));
      for (const [p, v] of Object.entries(decls(r.body))) if (SHOW.includes(p)) assert.ok(got.some((x) => x[p] === v), `${twin} { ${p}: ${v} } where nothing hovers`);
    }
  }
  // in the "+" list, how a chat of another window stands, and where a session is open (note 225), is cut at its end;
  // where nothing hovers it wraps, as nothing would tell the rest, and where a session is open goes under its name
  const said = (rules, sel) => rules.filter((r) => r.sels && r.sels.includes(sel)).map((r) => decls(r.body));
  for (const sel of ['.pop .win .it .hint', '.pop .it.there .hint']) {
    const wrap = (rules) => said(rules, sel).map((x) => [x['white-space'], x['overflow-wrap']]);
    assert.deepStrictEqual([wrap(all.slice(0, touch)), wrap(all[touch].rules), wrap(all.slice(touch))], [[['nowrap', undefined]], [['normal', 'anywhere']], []], sel);
  }
  assert.deepStrictEqual(said(all[touch].rules, '.pop.profiles .it.there .hint'), [{ 'grid-column': '3 / -1' }]);
  console.log('TOUCH BUTTONS OK');
}

// `width`: the view's width as the page loads (jsdom's 1024 otherwise)
// The host says it took each message it is sent ('sent'), as the real one does, a moment later; { gone: true } is a page
// whose host has gone (the extension host restarted under it), which hears nothing back. In such a page, or with
// { quick: true }, the 5 s a message's 'sent' is waited for take 50 ms. `shared`: as getHtml takes it, for the page of
// a chat in a tab of another window. `focused`: the page has the focus as its script starts. `time`: what the page tells
// a late focus by stands at time.now, and ticks as the test calls time.tick, whatever time the test itself takes; what the
// page has posted to itself for that waits in time.posts
function page(icons, marks = marksOf(icons), width, { gone = false, quick = false, shared = null, focused = false, time = null } = {}) {
  const out = [], states = [];
  const frames = new Map(), sizes = [], views = [];   // see frame, sized and view
  const dom = new JSDOM(strip(getHtml({ nonce: 'n', cspSource: 'x', marks, shared })), { runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole, beforeParse(w) {
    if (focused) w.document.hasFocus = () => true;
    if (gone || quick) { const later = w.setTimeout.bind(w); w.setTimeout = (f, ms, ...a) => later(f, ms === 5000 ? 50 : ms, ...a); }
    if (time) {
      const later = w.setTimeout.bind(w); w.performance.now = () => time.now; w.setTimeout = (f, ms, ...a) => { if (ms !== 100) return later(f, ms, ...a); time.tick = f; return 0; };
      time.posts = []; w.MessageChannel = class { constructor() { this.port1 = {}; this.port2 = { postMessage: () => time.posts.push(() => this.port1.onmessage()) }; } };
    }
    const next = w.requestAnimationFrame.bind(w); w.requestAnimationFrame = (f) => { const id = next((t) => { if (frames.delete(id)) f(t); }); frames.set(id, f); return id; };
    w.ResizeObserver = class { constructor(f) { this.f = f; } observe(n) { sizes.push([n, this.f]); } };
    w.IntersectionObserver = class { constructor(f) { this.f = f; } observe(on) { if (!on) throw new TypeError('nothing to observe'); views.push(this.f); } };
    const taken = (m) => { if (!gone && m && m.type === 'send') w.setTimeout(() => w.dispatchEvent(new w.MessageEvent('message', { data: { type: 'sent', sid: m.sid, n: m.n } })), 0); };
    w.acquireVsCodeApi = () => ({ postMessage: (m) => { out.push(JSON.parse(JSON.stringify(m))); taken(m); }, setState: (x) => states.push(JSON.parse(JSON.stringify(x))), getState: () => states[states.length - 1] }); w.HTMLElement.prototype.scrollIntoView = function () {}; if (width) w.innerWidth = width; } });
  const w = dom.window, d = w.document;
  // the page's next frame, now: a browser draws one a moment later, as jsdom does, and what the page keeps for it can be
  // looked at without waiting. sized: the browser's word that `n` has another size, which jsdom never gives; view: its
  // words on whether the page is in view in its window, one or some at once
  const frame = () => { const due = [...frames.values()]; frames.clear(); for (const f of due) f(w.performance.now()); };
  const sized = (n) => { for (const [x, f] of sizes) if (x === n) f(); }, view = (...on) => { for (const f of views) f(on.map((isIntersecting) => ({ isIntersecting }))); };
  return { w, d, out, states, frame, sized, view, host: (m) => w.dispatchEvent(new w.MessageEvent('message', { data: m })), $: (s) => d.querySelector(s), $$: (s) => [...d.querySelectorAll(s)], shown: (n) => !!n && w.getComputedStyle(n).display !== 'none' && (!n.parentElement || n.parentElement === d.body || w.getComputedStyle(n.parentElement).display !== 'none') };
}
const P = page(ICONS);
const { w: window, d, out, host, $, $$, shown } = P;
const ev = (sid, e) => host({ type: 'event', sid, ev: e });
const visiblePane = () => $$('.pane').filter(shown);
const opt = (v, label, title) => Object.assign({ value: v, label: label || v || 'default' }, title ? { title } : {});
// a model as the host lists it for the pill (Session.modelOptions): the efforts it takes, its default effort where the
// agent says one, and in `more`, fast: true where it has fast mode
const mopt = (v, label, title, efforts, more) => Object.assign(opt(v, label, title), { efforts: efforts || [], defaultEffort: '' }, more);
const tab = (o) => Object.assign({
  busy: false, attention: false, started: false, icon: o.kind, actualModel: '', backend: '', queued: 0, ide: false, approvals: o.kind === 'codex' ? 'on-failure' : '',
  model: '', models: o.kind === 'claude' ? [mopt('', 'default · Opus 5.5', 'The model the agent picks by default', ['low', 'high', 'max']), mopt('fable', 'Fable 5.1', 'For your toughest challenges', ['low', 'high', 'max']), mopt('haiku', 'Haiku 4.5', 'Fastest')]
    : [mopt('', 'default · GPT-5.6-Sol', '', ['high', 'ultra'], { defaultEffort: 'ultra' }), mopt('gpt-5.5', 'GPT-5.5', '', ['high', 'ultra'], { defaultEffort: 'high' })],
  effort: '', efforts: o.kind === 'claude' ? [opt(''), opt('low'), opt('high'), opt('max')] : [opt('', 'default · ultra'), opt('high'), opt('ultra')],
  fast: false, fastState: '',
  mode: o.kind === 'claude' ? 'default' : 'workspace-write', modes: o.kind === 'claude' ? ['default', 'acceptEdits', 'plan', 'auto', 'bypassPermissions'] : ['read-only', 'workspace-write', 'danger-full-access'],
  context: null, cache: o.kind === 'claude' ? { minutes: 60, since: 0 } : null,
}, o);
const with_ = (t, o) => Object.assign({}, t, o);
const key = (el, k, o) => el.dispatchEvent(new window.KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, o)));
const type = (text) => { $('#input').value = text; $('#input').dispatchEvent(new window.Event('input', { bubbles: true })); };
const menuItems = () => $$('#menu .it').map((n) => ({ label: n.querySelector('.l').textContent, on: n.classList.contains('on'), dis: n.classList.contains('dis'), hint: n.querySelector('.hint').textContent, desc: (n.querySelector('.d') || {}).textContent || '', n }));
const submenuItems = () => $$('#submenu .it').map((n) => ({ label: n.querySelector('.l').textContent, n }));
const pickItem = (label) => { const it = menuItems().find((x) => x.label === label); assert(it, 'menu item ' + label); it.n.click(); };

const READY = { type: 'ready', zone: new Intl.DateTimeFormat().resolvedOptions().timeZone };
assert.deepStrictEqual(out.shift(), READY, 'page announces ready');

// ---- nothing open
host({ type: 'tabs', tabs: [], active: null });
assert(shown($('#empty')), 'a fresh page shows the empty state'); assert.strictEqual($$('.tab').length, 0);
assert.deepStrictEqual([$('#input').disabled, $('#send').disabled, $('#t-model').disabled, $('#t-mode').disabled, $('#t-add').disabled, $('#t-mic').disabled], [true, true, true, true, true, true], 'the composer is inert with no tab');
assert.strictEqual($('#composer').className, 'off');
assert(!shown($('#t-slash')) && !shown($('#t-ctx')) && !shown($('#t-cache')));
$('#send').click(); $('#t-model').click(); $('#t-mode').click(); $('#t-mic').click(); key($('#input'), 'Enter'); key($('#input'), 'Escape');
assert.deepStrictEqual([out.length, $('#menu')], [0, null], 'and does nothing');

// ---- tabs and panes
const A = tab({ id: 'a', kind: 'claude', title: 'Claude 1' }), B = tab({ id: 'b', kind: 'codex', title: 'Codex 1' });
host({ type: 'tabs', tabs: [A, B], active: 'a' });
assert.strictEqual($$('.tab').length, 2, 'two tabs rendered');
assert.strictEqual($$('.tab.active .t')[0].textContent, 'Claude 1');
assert.strictEqual($$('.pane').length, 2); assert.strictEqual(visiblePane().length, 1, 'only the active pane is visible');
assert.deepStrictEqual($$('.tab .k').map((k) => [k.tagName, k.className]), [['SPAN', 'k glyph m-claude'], ['SPAN', 'k glyph m-codex']], 'tabs carry the vendor glyphs');
const css = [...d.querySelectorAll('style')].map((x) => x.textContent).join('\n');
assert(/\.k\.glyph\.m-claude \{[^}]*claude\.svg[^}]*background-color: #D97757/.test(css), 'claude glyph is orange on transparent');
assert(css.includes(`.k.glyph.m-codex { -webkit-mask: url("${ICONS.codex.glyph}")`) && /\.k\.glyph\.m-codex \{[^}]*background-color: currentColor/.test(css), 'chatgpt glyph follows the text colour');
assert.strictEqual($$('img:not(.wi)').length, 0, 'no marketplace images when glyphs exist');   // .wi: a working line's own (syncWork)

ev('a', { kind: 'status', text: 'ready' }); ev('b', { kind: 'status', text: 'idle' });
ev('a', { kind: 'user', text: 'hello a' }); ev('a', { kind: 'delta', text: 'par' }); ev('a', { kind: 'delta', text: 'tial' });
assert.strictEqual(visiblePane()[0].querySelector('.live').textContent, 'partial', 'deltas stream into a live bubble');
ev('a', { kind: 'text', text: 'final answer' });
assert.strictEqual(visiblePane()[0].querySelectorAll('.live').length, 0, 'live bubble replaced by the final text');
ev('b', { kind: 'text', text: 'codex says hi' });
const paneA = $$('.pane')[0], paneB = $$('.pane')[1];
assert.deepStrictEqual([...paneA.querySelectorAll('.msg')].map((m) => m.textContent), ['hello a', 'final answer']);
assert.deepStrictEqual([...paneB.querySelectorAll('.msg')].map((m) => m.textContent), ['codex says hi'], 'background tab received its own event only');
assert.deepStrictEqual([paneA.querySelector('.state'), paneA.querySelector('.bar'), paneB.querySelector('.dot')], [null, null, null], 'an idle tab says nothing about itself: the foot of the transcript speaks while it works');
assert.strictEqual(paneA.querySelectorAll('select').length, 0, 'no selector row: the composer carries the choices');
ev('a', { kind: 'user', text: 'later', queued: true });
const q = [...paneA.querySelectorAll('.user')].pop();
assert.deepStrictEqual([q.classList.contains('queued'), q.querySelector('.tag').textContent, q.textContent], [true, 'queued', 'queuedlater'], 'a queued message is marked');
assert.strictEqual(q.querySelector('.unq'), null, 'one the host gave no id to cannot be taken back');
// a queued message with an id: an x takes it back until its turn starts
{
  out.length = 0;
  ev('a', { kind: 'user', text: 'take me back', queued: true, qid: 'q-1' });
  ev('a', { kind: 'user', text: 'run me', queued: true, qid: 'q-2', tag: 'a.js:3' });
  ev('a', { kind: 'user', text: 'too late', queued: true, qid: 'q-3' });
  ev('a', { kind: 'user', text: 'cannot', queued: true, qid: 'q-4' });
  ev('a', { kind: 'user', text: 'dropped', queued: true, qid: 'q-5' });
  const users = () => [...paneA.querySelectorAll('.user')];
  const byText = (t) => users().find((u) => u.textContent.endsWith(t));
  const x1 = byText('take me back').querySelector('.unq');
  assert(x1 && /Remove from the queue/.test(x1.title) && /up arrow/.test(x1.title), 'an x, which says the words can be had back from the box');
  x1.click();
  assert.deepStrictEqual([out.pop(), x1.disabled], [{ type: 'unqueue', sid: 'a', qid: 'q-1' }, true], 'asked once: the x waits for the answer');
  ev('a', { kind: 'unqueued', qid: 'q-1', ok: true });
  assert.strictEqual(byText('take me back'), undefined, 'taken back: the bubble goes');
  // its turn starts: an ordinary bubble, with its other tags kept
  ev('a', { kind: 'dequeued', qid: 'q-2' });
  const r2 = byText('run me');
  assert.deepStrictEqual([r2.classList.contains('queued'), r2.querySelector('.unq'), r2.querySelector('.tag').textContent], [false, null, 'a.js:3']);
  // too late: the page is told why
  const before = paneA.querySelectorAll('.status').length;
  ev('a', { kind: 'unqueued', qid: 'q-3', ok: false, why: 'taken' });
  const r3 = byText('too late');
  assert.deepStrictEqual([r3.classList.contains('queued'), r3.querySelector('.unq'), r3.querySelector('.tag'), [...paneA.querySelectorAll('.status')].pop().textContent], [false, null, null, 'Not removed: its turn had already started.']);
  // a Claude Code that cannot be asked: no x, but still queued, and it will run
  ev('a', { kind: 'unqueued', qid: 'q-4', ok: false, why: 'unsupported' });
  const r4 = byText('cannot');
  assert.deepStrictEqual([r4.classList.contains('queued'), r4.querySelector('.unq'), r4.querySelector('.tag').textContent, [...paneA.querySelectorAll('.status')].pop().textContent], [true, null, 'queued', 'This version of Claude Code cannot take a queued message back; it will run.']);
  // its turn starts later all the same: an ordinary bubble then
  ev('a', { kind: 'dequeued', qid: 'q-4' });
  assert.deepStrictEqual([r4.classList.contains('queued'), r4.querySelector('.tag')], [false, null], 'one that could not be taken back is settled once taken up');
  // dropped with a stopped turn: the bubble goes, and the host's note says how many
  ev('a', { kind: 'unqueued', qid: 'q-5', ok: true, quiet: true });
  assert.deepStrictEqual([byText('dropped'), paneA.querySelectorAll('.status').length], [undefined, before + 2]);
  ev('a', { kind: 'unqueued', qid: 'nope', ok: true }); ev('a', { kind: 'dequeued', qid: 'nope' });   // one the page does not know: nothing
  // a note the host marks done later: its buttons give way to the word, in place; a note replayed after it carries the word
  ev('a', { kind: 'note', nid: 'codexLogin', text: 'Codex is not logged in here.', actions: [{ id: 'codexLogin', label: 'Log In' }, { id: 'codexDevice', label: 'Device Code' }] });
  ev('a', { kind: 'note', text: 'another note', actions: [{ id: 'x', label: 'X' }] });
  ev('a', { kind: 'noteDone', nid: 'codexLogin', text: 'Logged in on host at 09:29: send the message again.' });
  { const notes = [...paneA.querySelectorAll('.status')].slice(-2);
    assert.deepStrictEqual(notes.map((d) => [d.querySelector('.btns') ? d.querySelectorAll('.btns button').length : 0, d.querySelector('.done') ? d.querySelector('.done').textContent : '']), [[0, 'Logged in on host at 09:29: send the message again.'], [1, '']], 'only the notes of that kind'); }
  ev('a', { kind: 'note', nid: 'codexLogin', text: 'Codex is not logged in here.', done: 'Logged in on host at 09:29: send the message again.' });
  { const d = [...paneA.querySelectorAll('.status')].pop(); assert.deepStrictEqual([d.querySelector('.btns'), d.querySelector('.done').textContent], [null, 'Logged in on host at 09:29: send the message again.']); }
  // done again: a word that is there stays the only one
  ev('a', { kind: 'noteDone', nid: 'codexLogin', text: 'Logged in on host at 10:05: send the message again.' });
  assert.deepStrictEqual([...paneA.querySelectorAll('.status[data-nid="codexLogin"]')].map((d) => d.querySelectorAll('.done').length), [1, 1]);
  // done without a word: the buttons go, and nothing comes in their place (a line that a newer one replaced, note 232)
  ev('a', { kind: 'note', nid: 'group-0a1b', text: 'Both accounts are out.', actions: [{ id: 'groupCancel', label: 'Cancel' }] });
  ev('a', { kind: 'noteDone', nid: 'group-0a1b' });
  { const d = [...paneA.querySelectorAll('.status')].pop(); assert.deepStrictEqual([d.querySelector('.btns'), d.querySelector('.done'), d.textContent], [null, null, 'Both accounts are out.']); }
  // a note's button may be a link: an app to connect on chatgpt.com. The host decides whether to open it
  ev('a', { kind: 'note', text: 'microsoft_sharepoint is not connected.', actions: [{ id: 'connectApp', label: 'Connect on ChatGPT', url: 'https://chatgpt.com/plugins/plugin_connector_x' }] });
  const link = [...paneA.querySelectorAll('.status .btns button')].pop();
  out.length = 0; link.click();
  assert.deepStrictEqual([link.textContent, out.pop()], ['Connect on ChatGPT', { type: 'openExternal', url: 'https://chatgpt.com/plugins/plugin_connector_x' }]);
  // the secret check's note on a tool's output (note 720; Sean, 2026-12-03: both buttons seemed to do nothing). Why? opens
  // and closes under its note, the page's own; Show asks the host, and the values stay under the note until Hide or 30
  // seconds, kept nowhere else; the host's word lands under its note, one at a time; Not a secret's line replaces the buttons
  {
    const VAL = 'acme-' + 'pw-shown-7731', nid = 'secret-0a1b2c';
    ev('a', { kind: 'note', nid, level: 'warn', text: 'Kept from the agent: a secret assignment, in the output of Bash.\npassword: [Secret assignment, 18 characters]', rules: ['assignment'],
      actions: [{ id: 'secretNotSecret:' + nid, label: 'Not a secret' }, { id: 'secretShow:' + nid, label: 'Show', reveal: true }, { id: 'secretWhy:' + nid, label: 'Why?', why: 'Secret assignment: a name such as password.\nRandom-looking string: one run of 32.' }] });
    ev('a', { kind: 'text', text: 'the agent went on' });   // the note is no longer the last thing in the transcript
    const note = paneA.querySelector('.status[data-nid="' + nid + '"]'), btn = (label) => [...note.querySelectorAll('.btns button')].find((b) => b.textContent === label);
    const under = () => [...note.children].map((c) => c.className).filter((c) => ['why', 'vals', 'said', 'done'].includes(c));
    assert.deepStrictEqual([...note.querySelectorAll('.btns button')].map((b) => b.textContent), ['Not a secret', 'Show', 'Why?']);
    out.length = 0;
    btn('Why?').click();
    assert.deepStrictEqual([out.length, [...note.querySelectorAll('.why > div')].map((x) => x.textContent)], [0, ['Secret assignment: a name such as password.', 'Random-looking string: one run of 32.']], 'Why? opens under its note, asking the host nothing');
    assert.strictEqual(note.lastElementChild.className, 'btns', 'above the buttons');
    btn('Why?').click();
    assert.deepStrictEqual([note.querySelector('.why'), out.length], [null, 0], 'and closes');
    btn('Show').click();
    assert.deepStrictEqual(out.splice(0), [{ type: 'noteAction', sid: 'a', action: 'secretShow:' + nid }], 'Show asks the host');
    const timers = [], realSet = window.setTimeout, later = (f, ms) => { timers.push({ f, ms }); return 1e9 + timers.length; };   // a handle no real timer has
    const two = [{ name: 'Secret assignment', value: VAL }, { name: 'Random-looking string', value: VAL + '\nsecond line' }];
    const show = (values = two) => { window.setTimeout = later; try { ev('a', { kind: 'noteShow', nid, values }); } finally { window.setTimeout = realSet; } };
    show();
    assert.deepStrictEqual([[...note.querySelectorAll('.vals .v')].map((x) => x.textContent), btn('Hide') !== undefined, timers.map((t) => t.ms)],
      [['Secret assignment: ' + VAL, 'Random-looking string: ' + VAL + '\nsecond line'], true, [30000]], 'under the note, one per line, Hide in place of Show, for 30 seconds');
    assert(!JSON.stringify(P.states).includes(VAL), 'not in the page\'s saved state');
    btn('Hide').click();
    assert.deepStrictEqual([note.querySelector('.vals'), btn('Show') !== undefined, out.length], [null, true, 0], 'Hide: gone, asking nothing');
    btn('Show').click(); out.length = 0; show();
    assert(btn('Hide'));
    timers.pop().f();
    assert.deepStrictEqual([note.querySelector('.vals'), btn('Show') !== undefined], [null, true], 'gone after 30 seconds');
    assert(!paneA.innerHTML.includes(VAL), 'nothing of the value is left in the page');
    // a value longer than the host keeps for Show: how many more characters it had, after it
    btn('Show').click(); out.length = 0;
    show([{ name: 'Random-looking string', value: 'q'.repeat(8), more: 1234 }, { name: 'Random-looking string', value: 'r'.repeat(8), more: 1 }]);
    assert.deepStrictEqual([...note.querySelectorAll('.vals .v')].map((x) => x.textContent),
      ['Random-looking string: qqqqqqqq … 1,234 more characters', 'Random-looking string: rrrrrrrr … 1 more character']);
    btn('Hide').click();
    // the host's word: under its note, one at a time
    ev('a', { kind: 'noteSay', nid, text: 'The secret check keeps the values it finds in memory only, for its newest notes, and no longer has this one.' });
    ev('a', { kind: 'noteSay', nid, text: 'again' });
    assert.deepStrictEqual([[...note.querySelectorAll('.said')].map((x) => x.textContent), note.lastElementChild.className], [['again'], 'btns']);
    // Not a secret, pressed while the values are shown: its line in place of the buttons; the values hidden, with no Hide
    // left to press, and the host's last word gone; Why?'s answer stays (each opens just above the buttons)
    btn('Why?').click(); btn('Show').click(); out.length = 0; show();
    assert.deepStrictEqual(under(), ['said', 'why', 'vals']);
    ev('a', { kind: 'noteDone', nid, text: "Remembered: this value won't be kept from the agent again. The agent will be told with your next message." });
    assert.deepStrictEqual([note.querySelector('.btns'), note.querySelector('.done').textContent, under(), paneA.innerHTML.includes(VAL)],
      [null, "Remembered: this value won't be kept from the agent again. The agent will be told with your next message.", ['why', 'done'], false]);
    // a note drawn again once done: the line, no buttons
    ev('a', { kind: 'note', nid: 'secret-ffee', text: 'Hidden from the agent: a random-looking string, in the output of Bash.', done: "Remembered: this value won't be kept from the agent again." });
    { const d2 = [...paneA.querySelectorAll('.status')].pop(); assert.deepStrictEqual([d2.querySelector('.btns'), d2.querySelector('.done').textContent], [null, "Remembered: this value won't be kept from the agent again."]); }
  }
}

// ---- composer, Claude tab
assert.strictEqual($('#composer').className, 'claude');
assert.strictEqual($('#input').placeholder, 'Message Claude…');
assert(shown($('#t-ide')) && !shown($('#tools .sep')) && !shown($('#t-model .chev')), 'IDE context on both; the rule and the chevron belong to Codex');
assert(/M9 1\.5L3\.5 9/.test($('#t-mode').innerHTML), 'a bolt');
assert.strictEqual(window.getComputedStyle($('#send')).borderRadius, '7px', 'a rounded square');
assert.deepStrictEqual([$('#t-model .m').textContent, $('#t-model .e').textContent], ['Opus 5.5', ''], 'the pill names what the default resolves to; an unknown default effort is left out');
assert.strictEqual($('#t-mode').textContent, 'Ask');
assert(shown($('#t-ctx')) && shown($('#t-cache')), 'context ring and cache timer belong to Claude');
assert(!shown($('#t-slash')), 'no slash button until the commands are known');
assert.strictEqual($('#t-cache').textContent, '60m'); assert(/stays warm for 60 minutes after each answer/.test($('#t-cache').title));
assert(/appears once the session starts/.test($('#t-ctx').title));
assert.strictEqual($('#t-ctx .fill').getAttribute('stroke-dasharray').split(' ')[0], '0.00', 'an empty ring');
assert.deepStrictEqual([$('#send').className, $('#send').title, $('#send').disabled], ['', 'Send', false]);

host({ type: 'tabs', tabs: [with_(A, { model: 'fable', effort: 'high', mode: 'auto', actualModel: 'claude-fable-5-1', backend: 'subscription', started: true, context: { percent: 42, used: 420000, max: 1000000 }, cache: { minutes: 60, since: Date.now() - 10 * 60000 - 5000 } }), B], active: 'a' });
assert.deepStrictEqual([$('#t-model .m').textContent, $('#t-model .e').textContent, $('#t-mode').textContent], ['Fable 5.1', 'High', 'Auto'], 'like the original: model, effort, mode');
assert(/^Running claude-fable-5-1\. Backend: subscription\. Model and effort\. Changes apply from the next message\.$/.test($('#t-model').title));
assert.strictEqual($('#t-ctx').title, 'Context 42% used · 420k of 1M tokens');
assert.strictEqual($('#t-ctx .fill').getAttribute('stroke-dasharray'), (0.42 * 2 * Math.PI * 6).toFixed(2) + ' ' + (2 * Math.PI * 6).toFixed(2));
assert.strictEqual($('#t-cache').textContent, '50m', 'counts down from the last answer'); assert(/50 more minutes/.test($('#t-cache').title));
// the session runs another model than the one chosen (Claude Code moved it after a refusal): the pill names that one, marked, and says why
const OFF = { model: 'claude-opus-4-8', label: 'Opus 4.8', title: 'Running Opus 4.8 (claude-opus-4-8), not Fable 5.1: Claude Code moved this session to it.' };
host({ type: 'tabs', tabs: [with_(A, { model: 'fable', effort: 'high', actualModel: 'claude-opus-4-8', backend: 'subscription', started: true, off: OFF }), B], active: 'a' });
assert.deepStrictEqual([$('#t-model .m').textContent, $('#t-model .e').textContent, $('#t-model').className], ['Opus 4.8', 'High', 'tb off']);
assert.strictEqual($('#t-model').title, OFF.title + ' Backend: subscription. Model and effort. Changes apply from the next message.');
host({ type: 'tabs', tabs: [with_(A, { model: 'fable', actualModel: 'claude-fable-5-1', started: true }), B], active: 'a' });
assert.deepStrictEqual([$('#t-model .m').textContent, $('#t-model').className], ['Fable 5.1', 'tb'], 'once it runs the model chosen, the choice again, unmarked');
for (const [pct, cls] of [[79, 'tb'], [80, 'tb warn'], [95, 'tb error']]) { host({ type: 'tabs', tabs: [with_(A, { context: { percent: pct, used: 1, max: 2 } }), B], active: 'a' }); assert.strictEqual($('#t-ctx').className, cls, pct + '%'); }
host({ type: 'tabs', tabs: [with_(A, { context: { percent: 1, used: 1, max: 2 } }), B], active: 'a' });
assert(parseFloat($('#t-ctx .fill').getAttribute('stroke-dasharray')) > 1, 'a sliver is still visible at 1%');
host({ type: 'tabs', tabs: [with_(A, { cache: { minutes: 5, since: Date.now() - 6 * 60000 } }), B], active: 'a' });
assert.deepStrictEqual([$('#t-cache').textContent, $('#t-cache').classList.contains('cold')], ['cold', true]); assert(/has expired\. The next message re-caches/.test($('#t-cache').title));
host({ type: 'tabs', tabs: [with_(A, { cache: { minutes: 5, since: Date.now() - 4.5 * 60000 } }), B], active: 'a' });
assert.strictEqual($('#t-cache').textContent, '1m', 'never shows zero while still warm');
host({ type: 'tabs', tabs: [A, B], active: 'a' });

// ---- sending, queueing, stopping
type('  '); key($('#input'), 'Enter'); assert.strictEqual(out.length, 0, 'a blank message is not sent');
type('line one'); key($('#input'), 'Enter', { shiftKey: true }); assert.strictEqual(out.length, 0, 'shift+enter is a newline');
{
  // the arrow keys walk the tab's earlier messages
  host({ type: 'event', sid: 'a', ev: { kind: 'user', text: 'first question', queued: false } });
  host({ type: 'event', sid: 'a', ev: { kind: 'user', text: 'second one', queued: false } });
  host({ type: 'event', sid: 'a', ev: { kind: 'user', text: '', queued: false, images: 1 } });   // an image alone is not a message to walk to
  $('#input').value = 'a draft'; $('#input').setSelectionRange(7, 7);
  key($('#input'), 'ArrowUp'); assert.strictEqual($('#input').value, 'second one', 'up: the last message');
  key($('#input'), 'ArrowUp'); assert.strictEqual($('#input').value, 'first question');
  for (let i = 0; i < 30; i++) key($('#input'), 'ArrowUp'); const oldest = $('#input').value;   // this tab had messages before these two
  key($('#input'), 'ArrowUp'); assert.strictEqual($('#input').value, oldest, 'and no further than the oldest');
  let steps = 0; while ($('#input').value !== 'second one' && steps++ < 30) key($('#input'), 'ArrowDown');
  assert.strictEqual($('#input').value, 'second one', 'down comes forward');
  key($('#input'), 'ArrowDown'); assert.strictEqual($('#input').value, 'a draft', 'past the newest, the draft returns');
  key($('#input'), 'ArrowDown'); assert.strictEqual($('#input').value, 'a draft', 'down with nothing newer does nothing');
  $('#input').value = 'two\nlines'; $('#input').setSelectionRange(9, 9);
  key($('#input'), 'ArrowUp'); assert.strictEqual($('#input').value, 'two\nlines', 'up from the second line moves in the text, not in the history');
  $('#input').setSelectionRange(1, 1); key($('#input'), 'ArrowDown'); assert.strictEqual($('#input').value, 'two\nlines', 'down from the first line likewise');
  $('#input').setSelectionRange(0, 0); key($('#input'), 'ArrowUp'); assert.strictEqual($('#input').value, 'second one', 'from the first line, back it goes');
  $('#input').value = 'line one'; $('#input').dispatchEvent(new window.Event('input', { bubbles: true }));   // back to the text the next test sends
  assert.strictEqual(out.length, 0);
}
key($('#input'), 'Enter', { isComposing: true }); assert.strictEqual(out.length, 0, 'enter while composing text belongs to the input method');
key($('#input'), 'Enter');
assert.deepStrictEqual(out.pop(), { type: 'send', sid: 'a', text: 'line one' }); assert.strictEqual($('#input').value, '');
type('via button'); $('#send').click(); assert.deepStrictEqual(out.pop(), { type: 'send', sid: 'a', text: 'via button' });

host({ type: 'tabs', tabs: [with_(A, { busy: true, queued: 0 }), B], active: 'a' });
assert.deepStrictEqual([$('#input').placeholder, $('#send').className, $('#send').title], ['Queue another message…', 'stop', 'Stop'], 'while working: the box queues, the button stops');
assert($('.tab.active').classList.contains('busy'));
assert(/<rect/.test($('#send').innerHTML), 'a stop square');
type('queue me'); key($('#input'), 'Enter');
assert.deepStrictEqual(out.pop(), { type: 'send', sid: 'a', text: 'queue me' }, 'enter queues behind the running turn');
type('not sent by the button'); $('#send').click();
assert.deepStrictEqual(out.pop(), { type: 'stop', sid: 'a' }, 'the button stops, whatever is typed');
assert.strictEqual($('#input').value, 'not sent by the button', 'and keeps the draft');
host({ type: 'tabs', tabs: [A, with_(B, { busy: true, queued: 2 })], active: 'b' });
assert.strictEqual($('#send').title, 'Stop and drop 2 queued');
host({ type: 'tabs', tabs: [with_(A, { busy: true, queued: 2 }), B], active: 'a' });
assert.strictEqual($('#send').title, 'Stop', "a Claude tab's, in a turn shown while it waits for an account, go back in the box");
host({ type: 'tabs', tabs: [A, with_(B, { attention: true })], active: 'a' });
assert.deepStrictEqual([$('#send').className, /<path/.test($('#send').innerHTML)], ['', true]); assert($$('.tab')[1].classList.contains('attn'), 'attention badge on the background tab');
type('');

// ---- drafts are per tab
type('draft for a');
$$('.tab')[1].click();
assert.deepStrictEqual(out.pop(), { type: 'activate', sid: 'b' }, 'clicking a tab asks the host to activate it');
host({ type: 'tabs', tabs: [A, B], active: 'b' });
assert.strictEqual($('#input').value, '', 'other tab starts with its own empty draft');
assert.strictEqual(visiblePane()[0], paneB);

// ---- composer, Codex tab
assert.strictEqual($('#composer').className, 'codex');
assert.strictEqual($('#input').placeholder, 'Do anything', 'Codex greets the way Codex does');
assert.deepStrictEqual([$('#t-model .m').textContent, $('#t-model .e').textContent, $('#t-mode').textContent], ['GPT-5.6-Sol', 'Ultra', 'Workspace'], 'the default effort is named when the agent knows it');
assert(!shown($('#t-slash')) && !shown($('#t-ctx')) && !shown($('#t-cache')), 'codex has no slash commands, context ring, or cache timer');
assert(/^Sandbox: Edit files in the workspace\. Approvals: on-failure$/.test($('#t-mode').title));

// the Codex look: the sandbox beside the +, behind a shield; the model with a chevron; IDE context; a round button
const order = (n) => Number(window.getComputedStyle(n).order) || 0;
assert.deepStrictEqual(['#t-add', '#t-mode', '#t-model', '#tools .sep', '#t-ide', '#tools .sp', '#t-mic', '#send'].map((q) => order($(q))), [1, 2, 3, 4, 5, 6, 7, 8], 'tools are laid out in Codex order');
assert(/M8 1\.8l5 1\.8/.test($('#t-mode').innerHTML), 'a shield, not a bolt');
assert(shown($('#t-model .chev')) && shown($('#t-ide')) && shown($('#tools .sep')));
assert.strictEqual(window.getComputedStyle($('#send')).borderRadius, '50%');
assert(/#composer\.codex #send \{[^}]*background: rgba\(128,128,128,\.4\); background: color-mix\(in srgb, var\(--vscode-foreground\) 26%, transparent\)/.test(css), 'the disc is mixed from the text colour, with a plain fallback, so it shows on any theme');
assert(/#composer\.codex #tools \{ border-top: none;/.test(css), 'no rule between the message and the tools');   // the test DOM does not resolve border shorthands, so the stylesheet is checked
assert.deepStrictEqual([$('#t-ide').textContent, $('#t-ide').getAttribute('aria-pressed'), $('#t-ide').classList.contains('on')], ['IDE context', 'false', false], 'off: grey');
assert(/^IDE context is off\./.test($('#t-ide').title));
$('#t-ide').click(); assert.deepStrictEqual(out.pop(), { type: 'setIde', sid: 'b', value: true });
host({ type: 'tabs', tabs: [A, with_(B, { ide: true, mode: 'danger-full-access' })], active: 'b' });
assert.deepStrictEqual([$('#t-ide').getAttribute('aria-pressed'), $('#t-ide').classList.contains('on'), $('#t-ide').textContent], ['true', true, 'IDE context'], 'on: green'); assert(/^IDE context is on: the active file and selection are attached/.test($('#t-ide').title));
$('#t-ide').click(); assert.deepStrictEqual(out.pop(), { type: 'setIde', sid: 'b', value: false });
assert.deepStrictEqual([$('#t-mode').textContent, $('#t-mode').classList.contains('risk')], ['Full access', true], 'full access is flagged in amber');
host({ type: 'tabs', tabs: [A, with_(B, { busy: true })], active: 'b' });
assert.deepStrictEqual([$('#input').placeholder, $('#send').className], ['Queue another message…', 'stop']);
assert(!shown($('#meter')), 'no footer until the host sends a reading');
host({ type: 'meter', meter: { vendor: 'Claude', backendLabel: 'sub', level: 'ok', action: 'refresh', lines: [], segments: [] } });
assert(!shown($('#meter')), 'Claude\'s reading is not shown under a Codex tab');
const CODEX = { vendor: 'Codex', plan: 'plus', asOf: true, level: 'ok', action: 'refresh', fetchedAt: 1790708709271, lines: ['Codex usage, percent remaining', 'row'], text: '2.3h 96% 6.9d 99%', segments: [{ text: '2.3h 96%', level: 'ok', title: '5h session: 96% remaining' }, { text: '6.9d 99%', level: 'ok', title: 'Weekly: 99% remaining' }] };
host({ type: 'meter', meter: { vendor: 'Claude', backendLabel: 'sub', level: 'ok', action: 'refresh', lines: ['c'], segments: [{ text: '26m 85%', level: 'ok', title: 'claude 5h' }] }, codex: CODEX });
assert(shown($('#meter')) && !$('#m-where'), 'beneath a Codex tab: the ChatGPT plan\'s usage; no "Work locally" label, since there is nowhere else to work');
assert.deepStrictEqual([...$('#m-usage').children].map((n) => n.textContent), ['2.3h 96%', '6.9d 99%'], 'Codex figures, not Claude\'s');
assert.deepStrictEqual([shown($('#m-mark')), $('#m-mark .k').className, $('#m-claude'), $('#m-codex'), $('#m-backend')], [true, 'k glyph m-codex', null, null, null], 'the tab\'s own mark, Codex\'s: no destination marks, and no backend button');
// the plan is inside the usage panel, the same control under both vendors; no Codex-only badge
assert.strictEqual($('#m-plan'), null, 'no plan badge');
const puOf = () => $$('.pane').find((n) => !n.hidden).querySelector('.pu'), puRows = () => [...puOf().querySelectorAll('table:not(.lim) tr')].map((tr) => [tr.children[0].textContent, tr.children[1].textContent]);
const limRows = () => [...puOf().querySelectorAll('.lim tr')].slice(1).map((tr) => [[...tr.children].map((td) => td.textContent), tr.className]);
assert.deepStrictEqual([$('#m-use'), $('#m-usage').getAttribute('role'), $('#m-usage').getAttribute('aria-pressed'), shown(puOf())], [null, 'button', 'false', false], 'no usage pill: the reading is the panel\'s one toggle (Sean, 2026-12-05)');
$('#m-usage').click();
assert.deepStrictEqual([shown(puOf()), $('#m-usage').getAttribute('aria-pressed'), puOf().querySelector('.mxh .what').textContent, puRows()], [true, 'true', 'Codex usage', [['Profile', 'none'], ['Plan', 'Plus']]], 'the profile (none here), and the plan as ChatGPT reports it');
host({ type: 'meter', meter: { vendor: 'Claude', backendLabel: 'sub', level: 'ok', action: 'refresh', lines: ['c'], segments: [{ text: '26m 85%', level: 'ok', title: 'claude 5h' }] }, codex: Object.assign({}, CODEX, { credits: { has: true, unlimited: false, balance: '12.50' }, limits: [{ kind: 'session', name: '5h session', remaining: 96, reset: '14:00', eta: '2h', level: 'ok', resetsAt: 'x' }, { kind: 'weekly_all', name: 'Weekly', remaining: 19, reset: 'Mon 09:00', eta: '6d', level: 'warn', resetsAt: 'y' }] }) });
assert.deepStrictEqual([puRows(), limRows()], [[['Profile', 'none'], ['Plan', 'Plus'], ['Credits', '12.50']], [[['5h session', '96%', '14:00 (2h)'], ''], [['Weekly', '19% \u00b7 low', 'Mon 09:00 (6d)'], 'warn']]], 'a new reading redraws the open panel: each window, its level in words beside its colour, and the credits');
assert(/^As of the last Codex turn on this machine, /.test(puOf().querySelector('.foot span').textContent), 'a Codex reading says how old it is');
[...puOf().querySelectorAll('.foot .lnk')].pop().click(); assert.deepStrictEqual(out.pop(), { type: 'openExternal', url: 'https://chatgpt.com/codex/settings/usage' }, 'the account is managed on the vendor\'s page');
puOf().querySelector('.mxh .again').click(); assert.deepStrictEqual(out.pop(), { type: 'meterRefresh', vendor: 'codex' }, 'refresh lives in the panel');
puOf().querySelector('.mxh .x').click(); assert.deepStrictEqual([shown(puOf()), $('#m-usage').getAttribute('aria-pressed')], [false, 'false']);
host({ type: 'meter', meter: { vendor: 'Claude', backendLabel: 'sub', level: 'ok', action: 'refresh', lines: ['c'], segments: [{ text: '26m 85%', level: 'ok', title: 'claude 5h' }] }, codex: CODEX });
// the reading follows the Codex tab's profile (note 230): a ChatGPT sign-in's is the plan's, as above; an OpenAI key and
// Bedrock have no plan, and say what they bill instead: never the ChatGPT plan's levels, bars or limit note
const KEY_P = { id: 'p-k', name: 'OpenAI key', vendor: 'codex', way: 'openaiKey', company: false, warn: false, why: '' };
host({ type: 'tabs', tabs: [A, with_(B, { profile: KEY_P })], active: 'b' });
assert.deepStrictEqual([[...$('#m-usage').children].map((n) => [n.textContent, n.className]), $('#m-usage').className], [[['—', 'seg none']], 'mu none'], 'on an OpenAI key: no plan, so no limits');
assert.strictEqual($('#m-usage').title, 'This tab is on an OpenAI API key: billed per token, with no plan limits. The line under each answer shows this tab\'s tokens.');
$('#m-usage').click();
assert.deepStrictEqual([puRows(), [...puOf().querySelectorAll('.line')].map((n) => n.textContent), puOf().querySelectorAll('.lim').length, [...puOf().querySelectorAll('.foot .lnk')].length, puOf().querySelector('.mxh .again').hidden],
  [[['Profile', 'OpenAI key, OpenAI API key'], ['Plan', 'none: billed per token']], ['This tab is on an OpenAI API key: billed per token, with no plan limits. The line under each answer shows this tab\'s tokens.'], 0, 0, true], 'the panel says what the key means for the plan, with nothing to refresh and no usage page to manage');
$('#m-usage').click();
host({ type: 'tabs', tabs: [A, with_(B, { profile: Object.assign({}, KEY_P, { id: 'p-b', name: 'Codex on Bedrock', way: 'bedrock' }) })], active: 'b' });
assert.deepStrictEqual([[...$('#m-usage').children].map((n) => n.textContent), $('#m-usage').title], [['—'], 'This tab is on Amazon Bedrock: billed to the AWS account, with no plan limits. The line under each answer shows this tab\'s tokens.'], 'on Bedrock: the same');
$('#m-usage').click(); assert.deepStrictEqual(puRows(), [['Profile', 'Codex on Bedrock, Bedrock'], ['Plan', 'none: billed to the AWS account']]); $('#m-usage').click();
host({ type: 'tabs', tabs: [A, with_(B, { profile: Object.assign({}, KEY_P, { id: 'p-c', name: 'codex', way: 'chatgpt' }) })], active: 'b' });
assert.deepStrictEqual([...$('#m-usage').children].map((n) => n.textContent), ['2.3h 96%', '6.9d 99%'], 'on the ChatGPT sign-in: the plan\'s');
$('#m-usage').click(); assert.deepStrictEqual(puRows(), [['Profile', 'codex, ChatGPT sign-in'], ['Plan', 'Plus']]); $('#m-usage').click();
host({ type: 'tabs', tabs: [A, B], active: 'b' });
assert(/^5h session: 96% remaining\nAs of the last Codex turn on this machine, .*\. Click for detail and to refresh\.$/.test($('#m-usage').children[0].title), 'the reading says how old it is');
$('#m-usage').click(); assert(shown(puOf()) && $('#m-usage').getAttribute('aria-pressed') === 'true', 'the compact reading opens the same panel'); $('#m-usage').click(); assert(!shown(puOf()));
host({ type: 'meter', meter: null, codex: Object.assign({}, CODEX, { plan: '', level: 'none', text: '—', segments: [], fetchedAt: null, lines: ['Codex usage unavailable: no Codex session on this machine has reported usage yet.'] }) });
assert.deepStrictEqual([...$('#m-usage').children].map((n) => n.textContent), ['—']);
assert.strictEqual($('#m-usage').title, 'Codex usage unavailable: no Codex session on this machine has reported usage yet.\nClick for detail and to refresh.');
host({ type: 'meter', meter: { vendor: 'Claude', backendLabel: 'sub', level: 'ok', action: 'refresh', lines: ['c'], segments: [{ text: '26m 85%', level: 'ok', title: 'claude 5h' }] }, codex: CODEX });
host({ type: 'tabs', tabs: [A, B], active: 'a' });
assert.deepStrictEqual([[...$('#m-usage').children].map((n) => n.textContent), shown($('#m-profile')), $('#m-mark .k').className, $('#m-use')], [['26m 85%'], true, 'k glyph m-claude', null], 'switching to a Claude tab switches the footer: its reading, and its mark');
host({ type: 'meter', meter: { vendor: 'Claude', backendLabel: 'sub', level: 'ok', action: 'refresh', lines: ['c'], segments: [{ text: '25m 84%', level: 'ok', title: 'claude 5h' }] } });
host({ type: 'tabs', tabs: [A, B], active: 'b' });
assert.deepStrictEqual([...$('#m-usage').children].map((n) => n.textContent), ['2.3h 96%', '6.9d 99%'], 'a Claude update that does not mention Codex leaves the Codex reading in place');
ev('b', { kind: 'user', text: 'fix this', tag: 'IDE context · src/a.js:3-9' });
ev('b', { kind: 'user', text: 'and this', queued: true, tag: 'IDE context · src/a.js' });
assert.deepStrictEqual([...paneB.querySelectorAll('.user .tag')].map((n) => n.textContent), ['IDE context · src/a.js:3-9', 'queued · IDE context · src/a.js'], 'a message says what was attached to it');
// the file list (note 241, step 4): the tag says how many, its tooltip names them
ev('b', { kind: 'user', text: 'where do retries back off?', tag: 'a.js · 2 files', files: ['src/a.js:10-40', '/elsewhere/b.py:1-9'] });
{ const t = [...paneB.querySelectorAll('.user .tag')].pop();
  assert.deepStrictEqual([t.textContent, t.title], ['a.js · 2 files', 'Files found by searching this message by meaning, sent with it:\nsrc/a.js:10-40\n/elsewhere/b.py:1-9']); }
assert.strictEqual([...paneB.querySelectorAll('.user .tag')][0].title, '', 'a tag with no list has no tooltip');
host({ type: 'tabs', tabs: [A, B], active: 'b' });
type('draft for b');
host({ type: 'tabs', tabs: [A, B], active: 'a' });
assert.strictEqual($('#input').value, 'draft for a', 'draft restored when returning');
type('');

// ---- the model pill's list (note 212): the models alone, each with › to its own efforts, drawn as the list of profiles
// draws a profile's models (Sean, 2026-12-22: "can we have the drill down look like the one from vendor switch pill");
// every pick is one message, setChoice: the model and one of its efforts ('' for its default). Fast mode is no part of
// the list: its toggle is beside the pill (below)
const hoverOn = (n) => n.dispatchEvent(new window.MouseEvent('mouseenter'));
const sub = (q) => $$(q + ' .it').map((n) => ({ label: n.querySelector('.l').textContent, checked: n.getAttribute('aria-checked'), more: n.getAttribute('aria-haspopup'), hint: n.querySelector('.hint').textContent, desc: (n.querySelector('.d') || {}).textContent || '', n }));
const heads = (q) => [$$(q + ' .h').map((n) => n.textContent), $$(q + ' .note').map((n) => n.textContent)];
/**
 * jsdom lays nothing out: for where the lists go, this does as a browser does, in a window 540 high and as wide as the
 * test sets it. A list is as wide as the page makes it, else as `widths` has it by id, and 200 high, or 300 once the page
 * has given it a width; its top is where the page puts it, or 100 down for one that opens upward; its rows are 5 inside
 * it, 264 down; an anchor is where `anchors` has it by id ([left, top]). What it returns puts the window back.
 */
function layOut(widths, anchors) {
  const proto = window.HTMLElement.prototype, inner = [window.innerWidth, window.innerHeight];
  const wide = (n) => parseFloat(n.style.width) || widths[n.id] || 0;
  const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top });
  const own = {
    offsetWidth: { get() { return wide(this); } },
    offsetHeight: { get() { return !widths[this.id] ? 0 : this.style.width ? 300 : 200; } },
    getBoundingClientRect: { value() {
      const list = this.closest('.pop'), left = list ? parseFloat(list.style.left) || 0 : 0;
      return !list ? rect(...(anchors[this.id] || [0, 0]), 73, 24) : list === this ? rect(left, parseFloat(list.style.top) || 100, wide(list), 200) : rect(left + 5, 264, wide(list) - 10, 24);
    } },
  };
  const was = Object.keys(own).map((k) => [k, Object.getOwnPropertyDescriptor(proto, k)]);
  for (const [k, v] of Object.entries(own)) Object.defineProperty(proto, k, { configurable: true, ...v });
  window.innerHeight = 540;
  return () => {
    for (const [k, v] of was) { if (v) Object.defineProperty(proto, k, v); else delete proto[k]; }
    [window.innerWidth, window.innerHeight] = inner;
  };
}
$('#t-model').click();
assert($('#menu'), 'the pill opens a menu');
assert.deepStrictEqual(heads('#menu'), [['Model'], ['Click a model for its default effort, or › for a specific effort.']], 'no Effort section: a model\'s efforts are under it');
assert.deepStrictEqual(menuItems().map((x) => [x.label, x.on, x.n.getAttribute('aria-haspopup')]), [['default · Opus 5.5', true, 'menu'], ['Fable 5.1', false, 'menu'], ['Haiku 4.5', false, null]], 'a model with no effort control has no ›');
assert.deepStrictEqual(menuItems().map((x) => x.desc), ['', 'For your toughest challenges', 'Fastest'], 'models carry their description');
assert.deepStrictEqual($$('#menu .it').map((n) => n.getAttribute('aria-checked')), ['true', 'false', 'false']);
pickItem('Fable 5.1');
assert.deepStrictEqual(out.pop(), { type: 'setChoice', sid: 'a', model: 'fable', effort: '' }, 'a model: its default effort'); assert.strictEqual($('#menu'), null, 'picking closes the menu');
$('#t-model').click(); pickItem('Haiku 4.5'); assert.deepStrictEqual(out.pop(), { type: 'setChoice', sid: 'a', model: 'haiku', effort: '' });
$('#t-model').click(); pickItem('default · Opus 5.5'); assert.deepStrictEqual(out.pop(), { type: 'setChoice', sid: 'a', model: '', effort: '' }, 'the default is a model as any');
// a model's efforts: under its ›, none ticked while the tab is on its default; an effort pins it on that model
$('#t-model').click(); hoverOn(menuItems()[1].n);
assert.deepStrictEqual(heads('#submenu'), [['Fable 5.1 effort'], ['Click the model itself for the model\'s default.']]);
assert.deepStrictEqual(sub('#submenu').map((x) => [x.label, x.checked, x.more]), [['Low', 'false', null], ['High', 'false', null], ['Max', 'false', null]], 'its efforts, by name, with nothing under them');
assert.deepStrictEqual([menuItems()[1].n.getAttribute('aria-expanded'), menuItems()[0].n.getAttribute('aria-expanded')], ['true', 'false']);
hoverOn(menuItems()[2].n); assert.strictEqual($('#submenu'), null, 'over a model with no effort control: closed');
hoverOn(menuItems()[0].n);
assert.deepStrictEqual([heads('#submenu')[0], sub('#submenu').map((x) => [x.label, x.checked])], [['default · Opus 5.5 effort'], [['Low', 'false'], ['High', 'false'], ['Max', 'false']]], 'the default\'s own efforts; on its default effort none is ticked');
hoverOn(menuItems()[1].n); sub('#submenu')[1].n.click();
assert.deepStrictEqual([out.pop(), $('#menu'), $('#submenu')], [{ type: 'setChoice', sid: 'a', model: 'fable', effort: 'high' }, null, null], 'an effort: that model at it, and everything closes');
$('#t-model').click(); assert($('#menu')); $('#t-model').click(); assert.strictEqual($('#menu'), null, 'the pill toggles its menu');
$('#t-model').click(); d.body.click(); assert.strictEqual($('#menu'), null, 'a click elsewhere closes it');
$('#t-model').click(); key(d, 'Escape'); assert.strictEqual($('#menu'), null, 'so does escape');
// the tab's own effort is ticked under its own model, and under no other
host({ type: 'tabs', tabs: [with_(A, { model: 'fable', effort: 'high' }), B], active: 'a' });
$('#t-model').click();
assert.deepStrictEqual(menuItems().filter((x) => x.on).map((x) => x.label), ['Fable 5.1']);
hoverOn(menuItems()[1].n); assert.deepStrictEqual(sub('#submenu').map((x) => [x.label, x.checked]), [['Low', 'false'], ['High', 'true'], ['Max', 'false']], 'the effort the tab is on');
hoverOn(menuItems()[0].n); assert.deepStrictEqual(sub('#submenu').map((x) => x.checked), ['false', 'false', 'false'], 'the same effort of another model is not the tab\'s');
d.body.click();

// a list in which no model has an effort to pick says nothing of ›
host({ type: 'tabs', tabs: [with_(A, { model: 'haiku', effort: '', efforts: [opt('')], models: [mopt('', 'default · Haiku 4.5'), mopt('haiku', 'Haiku 4.5', 'Fastest')] }), B], active: 'a' });
assert.deepStrictEqual([$('#t-model .m').textContent, $('#t-model .e').textContent], ['Haiku 4.5', '']);
$('#t-model').click();
assert.deepStrictEqual([heads('#menu'), menuItems().map((x) => x.n.getAttribute('aria-haspopup'))], [[['Model'], []], [null, null]]);
d.body.click();
// a model the host lists with no efforts at all (a page older than its host could not be, but a list can lack them)
host({ type: 'tabs', tabs: [with_(A, { models: [opt('', 'default · Opus 5.5'), opt('fable', 'Fable 5.1')] }), B], active: 'a' });
$('#t-model').click(); assert.deepStrictEqual(menuItems().map((x) => x.n.getAttribute('aria-haspopup')), [null, null]);
pickItem('Fable 5.1'); assert.deepStrictEqual(out.pop(), { type: 'setChoice', sid: 'a', model: 'fable', effort: '' });
// the hint is the whole list's: said when any model has something to open, the first or not
host({ type: 'tabs', tabs: [with_(A, { models: [mopt('', 'default · Haiku 4.5'), mopt('fable', 'Fable 5.1', '', ['low', 'high'])] }), B], active: 'a' });
$('#t-model').click();
assert.deepStrictEqual([heads('#menu'), menuItems().map((x) => x.n.getAttribute('aria-haspopup'))], [[['Model'], ['Click a model for its default effort, or › for a specific effort.']], [null, 'menu']]);
d.body.click();
// a model's default effort is the model itself: never a row of its own, whatever its list carries
host({ type: 'tabs', tabs: [with_(A, { models: [mopt('', 'default · Opus 5.5', '', ['', 'low', 'high']), mopt('fable', 'Fable 5.1', '', [''])] }), B], active: 'a' });
$('#t-model').click();
assert.deepStrictEqual(menuItems().map((x) => x.n.getAttribute('aria-haspopup')), ['menu', null], 'a model with the default alone has nothing to open');
hoverOn(menuItems()[0].n); assert.deepStrictEqual(sub('#submenu').map((x) => x.label), ['Low', 'High']);
d.body.click();
// a gateway's list comes by family: each family's name once, above its first model
{
  const fam = (v, label, group, efforts) => mopt(v, label, '', efforts, { group });
  host({ type: 'tabs', tabs: [with_(A, { model: 'anthropic/fable', models: [mopt('', 'default · router-auto'), fam('anthropic/opus', 'Opus 5.5', 'Anthropic', ['high', 'max']), fam('anthropic/fable', 'Fable 5.1', 'Anthropic'), fam('openai/gpt-6', 'GPT-6', 'OpenAI')] }), B], active: 'a' });
  $('#t-model').click();
  assert.deepStrictEqual($$('#menu .g, #menu .it').map((n) => (n.classList.contains('g') ? '# ' + n.textContent : n.querySelector('.l').textContent + (n.classList.contains('on') ? ' ✓' : ''))),
    ['default · router-auto', '# Anthropic', 'Opus 5.5', 'Fable 5.1 ✓', '# OpenAI', 'GPT-6']);
  d.body.click();
}
// a tab that names no model and no effort is on the default, at its default effort
host({ type: 'tabs', tabs: [with_(A, { model: undefined, effort: undefined, models: [mopt('', 'default · Opus 5.5', '', ['low', 'high']), mopt('fable', 'Fable 5.1', '', ['low', 'high'])] }), B], active: 'a' });
$('#t-model').click();
assert.deepStrictEqual(menuItems().map((x) => x.on), [true, false]);
hoverOn(menuItems()[0].n); assert.deepStrictEqual(sub('#submenu').map((x) => [x.label, x.checked]), [['Low', 'false'], ['High', 'false']], 'the default\'s efforts, none of them ticked');
d.body.click();
host({ type: 'tabs', tabs: [A, B], active: 'a' });

// ---- fast mode (note 212): a toggle beside the model pill, built as the IDE-context one is (Sean, 2026-12-22: "is it
// better to have the lightening icon togglable just like the IDE context and take out from the model choice menu"). The
// pill's list has no part in it
{
  const COST = 'Up to 2.5× faster output at a higher price, billed to usage credits on a subscription. Turned on mid-conversation, the conversation so far is billed again at that price. Each later switch bills part or all of it again.';
  const HINT = {
    off: 'Fast mode is off. Click to turn on. ' + COST,
    on: 'Fast mode is on. Click to turn off. ' + COST,
    paused: 'Fast mode is paused after a rate limit: standard speed until it is back. Click to turn off. ' + COST,
    checking: 'Fast mode is on, and Claude Code is still checking that it can be used: standard speed until it says. Click to turn off. ' + COST,
  };
  assert.ok(Object.values(HINT).every((h) => h.endsWith(COST)), 'however it stands, the hint gives what it costs');
  // opus and the default have fast mode; sonnet has efforts and none; haiku has neither; swift (made up) has it and no effort control
  const MODELS = [mopt('', 'default · Fable 5.2', 'The model the agent picks by default', ['low', 'high'], { fast: true }), mopt('opus', 'Opus 5.5', 'Most capable', ['low', 'high'], { fast: true }),
    mopt('sonnet', 'Sonnet 5.6', 'For everyday tasks', ['low', 'high']), mopt('haiku', 'Haiku 5.5', 'Fastest'), mopt('swift', 'Swift', 'Made up', [], { fast: true })];
  const F = (o) => with_(A, Object.assign({ models: MODELS, model: 'opus', effort: 'high', efforts: [opt(''), opt('low'), opt('high')] }, o));
  const show = (o) => host({ type: 'tabs', tabs: [F(o), B], active: 'a' });
  const row = (label) => menuItems().find((x) => x.label === label).n, eff = (label) => sub('#submenu').find((x) => x.label === label).n;
  const $f = $('#t-fast');
  /** The toggle as drawn: whether it is there, its classes, whether it reads as pressed, and its hint */
  const toggle = () => [!$f.hidden, $f.className, $f.getAttribute('aria-pressed'), $f.title];

  // the list says nothing of fast mode: a model that has it is a model as any, its efforts rows with nothing under them
  show({});
  $('#t-model').click();
  assert.deepStrictEqual(heads('#menu'), [['Model'], ['Click a model for its default effort, or › for a specific effort.']]);
  assert.deepStrictEqual(menuItems().map((x) => [x.label, x.n.getAttribute('aria-haspopup')]), [['default · Fable 5.2', 'menu'], ['Opus 5.5', 'menu'], ['Sonnet 5.6', 'menu'], ['Haiku 5.5', null], ['Swift', null]], 'a model with fast mode and no effort control has nothing to open');
  hoverOn(row('Opus 5.5'));
  assert.deepStrictEqual(sub('#submenu').map((x) => [x.label, x.checked, x.more, x.hint, x.desc]), [['Low', 'false', null, '', ''], ['High', 'true', null, '', '']], 'an effort of a model with fast mode: a row as any');
  hoverOn(eff('High')); assert.strictEqual($('#submenu2'), null, 'with nothing to open');
  eff('Low').click();
  assert.deepStrictEqual([out.pop(), $('#menu'), $('#submenu')], [{ type: 'setChoice', sid: 'a', model: 'opus', effort: 'low' }, null, null], 'an effort: the model at it, and no word of fast mode');
  // nor does a pick say anything of it in a tab that has it on: the host leaves fast mode as it is
  show({ fast: true, fastState: 'on' });
  $('#t-model').click(); hoverOn(row('Opus 5.5')); eff('High').click();
  assert.deepStrictEqual(out.pop(), { type: 'setChoice', sid: 'a', model: 'opus', effort: 'high' });
  $('#t-model').click(); row('Swift').click();
  assert.deepStrictEqual(out.pop(), { type: 'setChoice', sid: 'a', model: 'swift', effort: '' });
  $('#t-model').click(); hoverOn(row('default · Fable 5.2'));
  assert.deepStrictEqual(sub('#submenu').map((x) => [x.label, x.checked, x.more]), [['Low', 'false', null], ['High', 'false', null]]);
  d.body.click();
  // the keyboard: → into a model's efforts, where → opens nothing more; ← comes back to the model, Enter picks
  show({});
  $('#t-model').click(); row('Opus 5.5').focus(); key(d.activeElement, 'ArrowRight');
  assert.deepStrictEqual([d.activeElement.closest('.pop').id, d.activeElement.querySelector('.l').textContent], ['submenu', 'Low']);
  key(d.activeElement, 'ArrowDown'); key(d.activeElement, 'ArrowRight');
  assert.deepStrictEqual([$('#submenu2'), d.activeElement], [null, eff('High')]);
  key(d.activeElement, 'ArrowLeft'); assert.deepStrictEqual([$('#submenu'), d.activeElement], [null, row('Opus 5.5')], '←: back on the model');
  key(d.activeElement, 'ArrowRight'); key(d.activeElement, 'ArrowDown'); key(d.activeElement, 'Enter');
  assert.deepStrictEqual([out.pop(), $('#menu')], [{ type: 'setChoice', sid: 'a', model: 'opus', effort: 'high' }, null]);
  // the sidebar, too narrow for a list beside its row: a model's efforts in the list's place, the way back first
  {
    const wide = window.innerWidth, narrow = (n) => { n.getBoundingClientRect = () => ({ top: 40, bottom: 64, height: 24, left: 8, right: 250, width: 242, x: 8, y: 40 }); };
    window.innerWidth = 258;
    $('#t-model').click(); $$('#menu > .it').forEach(narrow);
    hoverOn(row('Opus 5.5')); assert.strictEqual($('#submenu'), null, 'over a model: nothing on the list');
    key(row('Opus 5.5'), 'ArrowRight');
    assert.deepStrictEqual([$('#menu').style.visibility, sub('#submenu').map((x) => x.label), d.activeElement.querySelector('.l').textContent], ['hidden', ['Opus 5.5', 'Low', 'High'], 'Low'], 'its efforts in the list\'s place');
    $('#submenu .it.back').click(); assert.deepStrictEqual([$('#submenu'), $('#menu').style.visibility, d.activeElement], [null, '', row('Opus 5.5')]);
    key(d.activeElement, 'Escape'); assert.strictEqual($('#menu'), null);
    window.innerWidth = wide;
  }
  // a tab of middling width, where the list at its pill leaves no room for a list beside it (Sean, 2026-12-22: "when the
  // model chooser does not have enough space to the right, it does not show up the effort level"): the list opens just
  // far enough left of its pill, and a model's efforts open at its right over the mouse as in a wide tab, as wide as the
  // room there. Laid out as a browser did it at 605 wide: the pill 128 from the left, the list 340 wide, the efforts 269
  {
    const anchors = { 't-model': [128, 504], 't-mode': [128, 504] }, putBack = layOut({ menu: 340, submenu: 269 }, anchors);
    window.innerWidth = 605;
    $('#t-model').click();
    assert.strictEqual(window.getComputedStyle($('#menu')).minWidth, '190px', 'a list is never narrower than a list beside a row is made');
    assert.strictEqual($('#menu').style.left, '63px', 'the list: far enough left of its pill for a list of 190 at its right');
    hoverOn(row('Opus 5.5'));
    assert.deepStrictEqual([$('#submenu').style.left, $('#submenu').style.width, window.getComputedStyle($('#submenu')).boxSizing, $('#submenu').style.top, $('#menu').style.visibility],
      ['402px', '195px', 'border-box', '232px', ''], 'a model\'s efforts at its right, over the mouse: as wide as the room there, and placed by their height at that width');
    assert.deepStrictEqual(sub('#submenu').map((x) => x.label), ['Low', 'High'], 'with no way back: the list is still there');
    eff('Low').click(); assert.deepStrictEqual(out.pop(), { type: 'setChoice', sid: 'a', model: 'opus', effort: 'low' });
    // a wide tab: the list at its pill, a model's efforts at their own width
    window.innerWidth = 1000;
    $('#t-model').click();
    assert.strictEqual($('#menu').style.left, '128px');
    hoverOn(row('Opus 5.5'));
    assert.deepStrictEqual([$('#submenu').style.left, $('#submenu').style.width, $('#submenu').className, $('#submenu').style.top], ['467px', '', 'pop sub', '264px']);
    d.body.click();
    anchors['t-model'] = [300, 504]; $('#t-model').click(); hoverOn(row('Opus 5.5'));
    assert.deepStrictEqual([$('#menu').style.left, $('#submenu').style.left], ['300px', '639px'], 'room at both sides: the right');
    d.body.click(); anchors['t-model'] = [128, 504];
    // a list with nothing to open beside it stays at its pill, in the tab of middling width too
    window.innerWidth = 605;
    $('#t-mode').click(); assert.strictEqual($('#menu').style.left, '128px', 'the modes'); d.body.click();
    // too narrow for the two side by side (under 550): the list at its pill, a model's efforts in its place, as in the sidebar
    window.innerWidth = 549;
    $('#t-model').click();
    assert.strictEqual($('#menu').style.left, '128px');
    hoverOn(row('Opus 5.5')); assert.strictEqual($('#submenu'), null, 'over a model: nothing on the list');
    row('Opus 5.5').querySelector('.chev').click();
    assert.deepStrictEqual([$('#menu').style.visibility, sub('#submenu').map((x) => x.label)], ['hidden', ['Opus 5.5', 'Low', 'High']], 'its ›: its efforts in the list\'s place');
    d.body.click(); putBack();
  }

  // the toggle: Claude Code's own mark alone, right after the pill; grey while fast mode is off, on a model that has it
  show({});
  assert.ok($f, 'a fast mode toggle in the footer');
  assert.deepStrictEqual([$('#t-model').nextElementSibling === $f, $f.tagName, $f.textContent], [true, 'BUTTON', '↯']);
  assert.deepStrictEqual(toggle(), [true, 'tb', 'false', HINT.off]);
  $f.click();
  assert.deepStrictEqual([out.pop(), $('#menu')], [{ type: 'setFast', sid: 'a', value: true }, null], 'a click asks for it, and opens nothing');
  // on: lit, as the tab chose, before its process has said and once it has
  show({ fast: true }); assert.deepStrictEqual(toggle(), [true, 'tb on', 'true', HINT.on]);
  $f.click(); assert.deepStrictEqual(out.pop(), { type: 'setFast', sid: 'a', value: false }, 'a click turns it off');
  show({ fast: true, fastState: 'on' }); assert.deepStrictEqual(toggle(), [true, 'tb on', 'true', HINT.on]);
  // on, and at standard speed for now: half-lit. Paused after a rate limit, or Claude Code still checking
  show({ fast: true, fastState: 'cooldown' }); assert.deepStrictEqual(toggle(), [true, 'tb on cool', 'true', HINT.paused]);
  show({ fast: true, fastState: 'off' }); assert.deepStrictEqual(toggle(), [true, 'tb on cool', 'true', HINT.checking]);
  $f.click(); assert.deepStrictEqual(out.pop(), { type: 'setFast', sid: 'a', value: false }, 'and a click turns it off as any');
  // on as its process says, in a tab that did not choose it: shown as it stands, so that a click turns it off
  show({ fast: false, fastState: 'on' }); assert.deepStrictEqual(toggle(), [true, 'tb on', 'true', HINT.on]);
  $f.click(); assert.deepStrictEqual(out.pop(), { type: 'setFast', sid: 'a', value: false });
  show({ fast: false, fastState: 'cooldown' }); assert.deepStrictEqual(toggle(), [true, 'tb on cool', 'true', HINT.paused]);
  show({ fast: false, fastState: 'off' }); assert.deepStrictEqual(toggle(), [true, 'tb', 'false', HINT.off], 'off, as said and as chosen');
  $f.click(); assert.deepStrictEqual(out.pop(), { type: 'setFast', sid: 'a', value: true });
  show({ fast: false, fastState: 'soon' }); assert.deepStrictEqual(toggle(), [true, 'tb', 'false', HINT.off], 'a state this page has no name for is none');
  show({ fast: true, fastState: 'soon' }); assert.deepStrictEqual(toggle(), [true, 'tb on', 'true', HINT.on], 'nor a word against the tab\'s choice');

  // where it is: on a model that has fast mode, and wherever fast mode is on, so that it can be turned off
  show({ model: 'sonnet' }); assert.deepStrictEqual(toggle().slice(0, 3), [false, 'tb', 'false'], 'a model without it: none');
  show({ model: 'haiku', effort: '', efforts: [opt('')] }); assert.strictEqual($f.hidden, true);
  show({ model: 'swift', effort: '', efforts: [opt('')] }); assert.deepStrictEqual(toggle(), [true, 'tb', 'false', HINT.off], 'a model with it and no effort control');
  show({ model: '', effort: '' }); assert.strictEqual($f.hidden, false, 'the default, which has it here');
  show({ model: undefined, effort: undefined }); assert.strictEqual($f.hidden, false, 'a tab that names no model is on the default');
  show({ model: 'gone' }); assert.strictEqual($f.hidden, true, 'a model the list lacks');
  show({ models: [opt('', 'default · Fable 5.2'), opt('opus', 'Opus 5.5')] }); assert.strictEqual($f.hidden, true, 'a list that says nothing of it');
  show({ models: undefined }); assert.strictEqual($f.hidden, true, 'no list at all');
  show({ model: 'sonnet', fast: true }); assert.deepStrictEqual(toggle(), [true, 'tb on', 'true', HINT.on], 'on, on a model the list gives none: there, to be turned off');
  show({ model: 'sonnet', fastState: 'cooldown' }); assert.deepStrictEqual(toggle().slice(0, 3), [true, 'tb on cool', 'true'], 'and where its process says so');
  show({ model: 'sonnet', fastState: 'off' }); assert.strictEqual($f.hidden, true);

  // the pill is the model and its effort alone, whatever fast mode is
  const TITLE = 'Model and effort. Changes apply from the next message.';
  show({ fast: true, fastState: 'on' });
  assert.deepStrictEqual([$('#t-model .f'), $('#t-model .m').textContent, $('#t-model .e').textContent, $('#t-model').title], [null, 'Opus 5.5', 'High', TITLE]);
  show({ fast: true, fastState: 'cooldown' }); assert.strictEqual($('#t-model').title, TITLE);
  // its colours: grey while off, as the IDE-context toggle is; Claude Code's accent while on; half-lit while it waits
  assert(/#t-fast \{[^}]*color: var\(--vscode-descriptionForeground\);[^}]*opacity: \.75;/.test(css), 'grey while off');
  assert(/#t-fast\.on \{[^}]*color: var\(--accent\);[^}]*opacity: 1;/.test(css), 'the accent colour while on');
  assert(/#t-fast\.on \{[^}]*\}\s*#t-fast\.cool \{[^}]*opacity: \.5;/.test(css), 'half-lit while it waits, said after the rule for on');
  // a Codex tab has no fast mode, whatever a tab's state or its list says
  host({ type: 'tabs', tabs: [A, with_(B, { fast: true, fastState: 'on', models: [mopt('', 'default · GPT-5.6-Sol', '', ['high'], { fast: true })] })], active: 'b' });
  assert.deepStrictEqual(toggle().slice(0, 3), [false, 'tb', 'false']);
  // and the toggle is the tab's own: the active tab's, none on one whose model has none (with no tab at all: below,
  // where the last tab goes)
  show({ fast: true }); assert.deepStrictEqual(toggle().slice(0, 3), [true, 'tb on', 'true']);
  // of two tabs, the one in front: drawn as it stands, and a click is for it
  host({ type: 'tabs', tabs: [F({ fast: true, fastState: 'on' }), with_(F({}), { id: 'c' })], active: 'c' });
  assert.deepStrictEqual(toggle(), [true, 'tb', 'false', HINT.off], 'the tab in front has it off, whatever the first has');
  $f.click(); assert.deepStrictEqual(out.pop(), { type: 'setFast', sid: 'c', value: true }, 'and the click is the tab in front\'s');
  host({ type: 'tabs', tabs: [A, B], active: 'a' }); assert.deepStrictEqual(toggle().slice(0, 3), [false, 'tb', 'false']);
  out.length = 0;
}

// a started Codex thread changes model, effort, and sandbox as a Claude session does: from the next message; its list
// is drawn the same way, a model's default effort named where Codex says it
host({ type: 'tabs', tabs: [A, with_(B, { started: true, model: 'gpt-5.5', effort: 'high' })], active: 'b' });
assert.deepStrictEqual([$('#t-model .m').textContent, $('#t-model .e').textContent], ['GPT-5.5', 'High']);
assert(/Changes apply from the next message\.$/.test($('#t-model').title));
$('#t-model').click();
assert(menuItems().every((x) => !x.dis), 'every choice can be made');
assert.deepStrictEqual([heads('#menu'), menuItems().map((x) => [x.label, x.on, x.n.getAttribute('aria-haspopup')])], [[['Model'], ['Click a model for its default effort, or › for a specific effort.']], [['default · GPT-5.6-Sol', false, 'menu'], ['GPT-5.5', true, 'menu']]]);
hoverOn(menuItems()[1].n);
assert.deepStrictEqual([heads('#submenu'), sub('#submenu').map((x) => [x.label, x.checked, x.more])], [[['GPT-5.5 effort'], ['Click the model itself for its default, High.']], [['High', 'true', null], ['Ultra', 'false', null]]]);
hoverOn(menuItems()[0].n);
assert.deepStrictEqual([heads('#submenu')[1], sub('#submenu').map((x) => x.checked)], [['Click the model itself for its default, Ultra.'], ['false', 'false']]);
menuItems()[0].n.click(); assert.deepStrictEqual(out.pop(), { type: 'setChoice', sid: 'b', model: '', effort: '' });
$('#t-model').click(); hoverOn(menuItems()[1].n); sub('#submenu')[1].n.click(); assert.deepStrictEqual(out.pop(), { type: 'setChoice', sid: 'b', model: 'gpt-5.5', effort: 'ultra' });
$('#t-mode').click();
assert(menuItems().every((x) => !x.dis)); pickItem('Read only'); assert.deepStrictEqual(out.pop(), { type: 'setMode', sid: 'b', value: 'read-only' });
d.body.click();

// ---- mode menu
host({ type: 'tabs', tabs: [A, B], active: 'b' });
$('#t-mode').click();
assert.deepStrictEqual($$('#menu .h').map((n) => n.textContent), ['Sandbox']);
assert.deepStrictEqual(menuItems().map((x) => [x.label, x.on, x.desc]), [['Read only', false, 'Read files; change nothing'], ['Workspace', true, 'Edit files in the workspace'], ['Full access', false, 'No sandbox']]);
assert(/^Approvals: on-failure\./.test($$('#menu .note').pop().textContent));
assert(!menuItems().some((x) => x.label === 'Permissions…') && !$('#menu .msep'), 'a Codex tab has no such row');
pickItem('Read only'); assert.deepStrictEqual(out.pop(), { type: 'setMode', sid: 'b', value: 'read-only' });
host({ type: 'tabs', tabs: [A, B], active: 'a' });
$('#t-mode').click();
assert.deepStrictEqual($$('#menu .h').map((n) => n.textContent), ['Permission mode']);
assert.deepStrictEqual(menuItems().map((x) => [x.label, x.on]), [['Ask', true], ['Edits', false], ['Plan', false], ['Auto', false], ['Bypass', false], ['Permissions…', false]]);
assert.strictEqual($$('#menu .note').length, 0);
pickItem('Plan'); assert.deepStrictEqual(out.pop(), { type: 'setMode', sid: 'a', value: 'plan' });
// its last row, under a line: the Permissions tab for this Claude tab (note 710); it sets no mode and closes the menu
$('#t-mode').click();
assert.deepStrictEqual(menuItems().map((x) => x.label).slice(-2), ['Bypass', 'Permissions…']);
assert.deepStrictEqual(menuItems().pop().desc, 'What this tab may do without asking, and why');
assert.strictEqual($('#menu').lastElementChild.previousElementSibling.className, 'msep', 'a line above the row');
assert.deepStrictEqual($$('#menu .it').pop().getAttribute('aria-checked'), null, 'not a mode: no tick');
pickItem('Permissions…'); assert.deepStrictEqual(out.pop(), { type: 'openPermissions', sid: 'a' }); assert.strictEqual($('#menu'), null, 'picking closes the menu');
$('#t-mode').click(); $('#t-model').click(); assert.deepStrictEqual($$('#menu .h').map((n) => n.textContent), ['Model'], 'opening one menu replaces another');
d.body.click();
host({ type: 'tabs', tabs: [with_(A, { mode: 'bypassPermissions' }), B], active: 'a' });
assert.deepStrictEqual([$('#t-mode').textContent, $('#t-mode').classList.contains('risk')], ['Bypass', true], 'so is never asking');
host({ type: 'tabs', tabs: [with_(A, { mode: 'something-new', modes: ['something-new'] }), B], active: 'a' });
assert.strictEqual($('#t-mode').textContent, 'something-new', 'a mode this page has no name for is shown as it is');
// one picked that waits for the next message (note 211): the box has the one that runs till then, and the menu the pick.
// Both say when it starts, and that it ends what runs in the background
for (const [mode, its, title, when] of [
  ['default', { busy: true, background: [] }, 'Permission mode: Ask before edits and commands. Bypass ', 'with your next message after the current work'],
  ['plan', { background: [{ id: 'b1' }] }, 'Permission mode: Explore and plan; change nothing. Bypass ', 'with your next message, and ends the work running in the background'],
  ['something-new', { busy: true, background: [{ id: 'b1' }] }, 'Permission mode: Bypass ', 'with your next message after the current work, and ends the work running in the background'],
]) {
  host({ type: 'tabs', tabs: [with_(A, { mode, modeNext: 'bypassPermissions', ...its }), B], active: 'a' });
  assert.deepStrictEqual([$('#t-mode').textContent, $('#t-mode').className, $('#t-mode').title], [{ default: 'Ask', plan: 'Plan' }[mode] || mode, 'tb', `${title}starts ${when}`]);
  $('#t-mode').click(); const rows = menuItems().slice(0, 5);
  assert.deepStrictEqual([rows.filter((x) => x.on).map((x) => x.label), rows[4].desc, rows[0].desc], [['Bypass'], `Never ask. Only for a sandbox. Starts ${when}`, 'Ask before edits and commands'], mode);
  d.body.click();
}
host({ type: 'tabs', tabs: [with_(A, { mode: 'bypassPermissions' }), B], active: 'a' });
$('#t-mode').click(); assert.deepStrictEqual([$('#t-mode').title, menuItems()[4].desc], ['Permission mode: Never ask. Only for a sandbox', 'Never ask. Only for a sandbox'], 'none waits'); d.body.click();
host({ type: 'tabs', tabs: [with_(A, { mode: 'default', modeNext: 'something-new' }), B], active: 'a' });
assert.strictEqual($('#t-mode').title, 'Permission mode: Ask before edits and commands. something-new starts with your next message', 'one this page has no name for');
host({ type: 'tabs', tabs: [A, B], active: 'a' });

// ---- slash commands
const CMDS = [{ name: 'clear', description: 'Start over', hint: '' }, { name: 'compact', description: 'Summarise the conversation so far', hint: '[instructions]' }, { name: 'code-review', description: 'Review the current diff', hint: '' }, { name: 'model', description: 'Change model', hint: '' }];
host({ type: 'commands', kind: 'claude', list: CMDS });
assert(shown($('#t-slash')), 'the slash button appears once commands are known');
$('#t-slash').click();
assert.deepStrictEqual(menuItems().map((x) => [x.label, x.hint, x.desc]), [['/clear', '', 'Start over'], ['/compact', '[instructions]', 'Summarise the conversation so far'], ['/code-review', '', 'Review the current diff'], ['/model', '', 'Change model']]);
const filter = $('#menu .filter'); assert(shown(filter));
filter.value = 'co'; filter.dispatchEvent(new window.Event('input'));
assert.deepStrictEqual(menuItems().map((x) => x.label), ['/compact', '/code-review'], 'filtered by name');
filter.value = 'diff'; filter.dispatchEvent(new window.Event('input'));
assert.deepStrictEqual(menuItems().map((x) => x.label), ['/code-review'], 'or by description');
filter.value = 'zzz'; filter.dispatchEvent(new window.Event('input'));
assert.deepStrictEqual([menuItems().length, $('#menu .note').textContent], [0, 'No command matches.']);
filter.value = 'mod'; filter.dispatchEvent(new window.Event('input')); key(filter, 'Enter');
assert.deepStrictEqual([$('#input').value, $('#menu')], ['/model ', null], 'enter in the filter picks the first match');

type('/');
assert.deepStrictEqual([!!$('#menu'), shown($('#menu .filter')), menuItems().length], [true, false, 4], 'typing a slash opens the list, filtered by what follows');
type('/com'); assert.deepStrictEqual(menuItems().map((x) => x.label), ['/compact']);
type('/c'); assert.deepStrictEqual(menuItems().map((x) => x.label), ['/clear', '/compact', '/code-review'], 'names that start with the text come first');
key($('#input'), 'Enter');
assert.deepStrictEqual([$('#input').value, $('#menu'), out.length], ['/clear ', null, 0], 'enter completes the command instead of sending');
type('/compact keep the api notes'); assert.strictEqual($('#menu'), null, 'once arguments follow, the list is gone');
key($('#input'), 'Enter'); assert.deepStrictEqual(out.pop(), { type: 'send', sid: 'a', text: '/compact keep the api notes' }, 'and the command is sent like any message');
type('/co'); assert($('#menu')); type('hello'); assert.strictEqual($('#menu'), null, 'typing something else closes the list');
type('/co'); key($('#input'), 'Escape'); assert.strictEqual($('#menu'), null); assert.strictEqual($('#input').value, '/co');
type('');
host({ type: 'tabs', tabs: [A, B], active: 'b' });
type('/'); assert.strictEqual($('#menu'), null, 'a slash in a codex tab is just a character');
type(''); host({ type: 'tabs', tabs: [A, B], active: 'a' });

// ---- dictation
const mic = $('#t-mic');
assert.deepStrictEqual([mic.disabled, mic.className, mic.getAttribute('aria-pressed'), mic.title, mic.querySelector('.tm').textContent], [false, 'tb', 'false', 'Dictate', '']);
assert(/<rect/.test(mic.querySelector('.ic').innerHTML), 'a microphone');
mic.click(); assert.deepStrictEqual(out.pop(), { type: 'voiceStart', sid: 'a' });
ev('a', { kind: 'voice', phase: 'starting' });
assert.deepStrictEqual([mic.className, mic.title], ['tb busy', 'Opening the microphone…']);
mic.click(); assert.strictEqual(out.length, 0, 'while it is opening, another press does nothing');
ev('a', { kind: 'voice', phase: 'recording', level: 0, seconds: 0, device: 'Headset Microphone', maxSeconds: 180 });
assert.deepStrictEqual([mic.className, mic.getAttribute('aria-pressed'), mic.querySelector('.tm').textContent, $('#composer').classList.contains('listening')], ['tb rec', 'true', '0:00', true]);
assert.strictEqual($('#input').placeholder, 'Listening… click the microphone to finish, Escape to discard');
assert.strictEqual(mic.title, 'Listening on Headset Microphone. Click to finish, Escape to discard. Stops at 3:00.');
ev('a', { kind: 'voice', phase: 'recording', level: 0.5, seconds: 67.4, device: 'Headset Microphone', maxSeconds: 180 });
assert.deepStrictEqual([mic.querySelector('.tm').textContent, mic.querySelector('.ring').style.transform], ['1:07', 'scale(1.60)'], 'the time runs, and the ring swells with the voice');
ev('a', { kind: 'voice', phase: 'recording', level: 9, seconds: 68 }); assert.strictEqual(mic.querySelector('.ring').style.transform, 'scale(2.20)', 'within bounds');
ev('a', { kind: 'voice', phase: 'recording', level: 0, seconds: 3, device: 'Headset Microphone', silent: true });
assert.deepStrictEqual([mic.className, /^Nothing is being heard from Headset Microphone\./.test(mic.title)], ['tb rec silent', true], 'a microphone that hears nothing is flagged while there is time to notice');
assert.strictEqual(paneA.querySelectorAll('.msg').length, [...paneA.querySelectorAll('.msg')].length); const before = paneA.querySelectorAll('.msg').length;
host({ type: 'tabs', tabs: [A, B], active: 'b' });
assert.deepStrictEqual([mic.className, $('#composer').classList.contains('listening'), $('#input').placeholder], ['tb', false, 'Do anything'], 'it is the other tab that is dictating');
host({ type: 'tabs', tabs: [A, B], active: 'a' });
assert.deepStrictEqual([mic.className, mic.querySelector('.tm').textContent], ['tb rec silent', '0:03'], 'and it still is, on returning');
key($('#input'), 'Escape'); assert.deepStrictEqual(out.pop(), { type: 'voiceCancel' }, 'escape discards');
$('#t-model').click(); key($('#input'), 'Escape'); assert.deepStrictEqual([$('#menu'), out.length], [null, 0], 'with a menu open, escape closes the menu first');
key(d.body, 'Escape'); assert.deepStrictEqual(out.pop(), { type: 'voiceCancel' }, 'wherever the focus is');
mic.click(); assert.deepStrictEqual(out.pop(), { type: 'voiceStop', sid: 'a' }, 'pressing it again finishes');
ev('a', { kind: 'voice', phase: 'transcribing', device: 'Headset Microphone' });
assert.deepStrictEqual([mic.className, mic.querySelector('.tm').textContent, mic.title, $('#input').placeholder, $('#composer').classList.contains('listening')], ['tb busy', '…', 'Turning speech into text…', 'Turning speech into text…', false]);
mic.click(); key($('#input'), 'Escape'); assert.strictEqual(out.length, 0, 'there is nothing to stop or discard while it is being transcribed');
type('so far '); ev('a', { kind: 'voice', phase: 'idle' }); ev('a', { kind: 'insert', text: 'hello world ' });
assert.deepStrictEqual([mic.className, mic.title, $('#input').value, $('#input').placeholder], ['tb', 'Dictate', 'so far hello world ', 'Message Claude…'], 'the words join what was already written');
assert.strictEqual(paneA.querySelectorAll('.msg').length, before, 'dictation leaves no trace in the transcript');
key($('#input'), 'Escape'); assert.strictEqual(out.length, 0);
type('');
host({ type: 'tabs', tabs: [A, B], active: 'b' });
assert.strictEqual(order($('#t-mic')) < order($('#send')) && order($('#t-mic')) > order($('#t-ide')), true, 'in a Codex tab the microphone sits where Codex puts it, before the send button');
mic.click(); assert.deepStrictEqual(out.pop(), { type: 'voiceStart', sid: 'b' });
host({ type: 'tabs', tabs: [A, B], active: 'a' });

// ---- files added to a message (note 223): chips, which the host makes and the page names by id
assert.strictEqual($('#t-add').title, 'Add files or folders to the message');
assert(/<path[^>]* d="M3\.5 4\.5V10a4\.5/.test($('#t-add').innerHTML) && !/M8 2\.5v11/.test($('#t-add').innerHTML), 'a paperclip, not a plus');
$('#t-add').click(); assert.deepStrictEqual(out.pop(), { type: 'attach', sid: 'a' });
assert.strictEqual($('#t-file'), null, 'the paperclip is the one way in from the composer: no Add file… link beside it (Sean, 2026-12-05)');
assert.strictEqual(shown($('#chips')), false, 'none: nothing shown');
const withChips = (list) => host({ type: 'tabs', tabs: [with_(A, { chips: list }), B], active: 'a' });
withChips([{ id: 'k1', name: 'report.pdf', path: '/home/u/Downloads/report.pdf', dir: false }, { id: 'k2', name: 'my notes', path: '/home/u/my notes', dir: true }]);
assert(shown($('#chips')));
assert.deepStrictEqual($$('#chips .chip').map((n) => [n.querySelector('.nm').textContent, n.title, n.classList.contains('dir')]), [['report.pdf', '/home/u/Downloads/report.pdf', false], ['my notes', '/home/u/my notes', true]], 'the name, the full path as tooltip, a folder marked');
$$('#chips .chip .x')[1].click(); assert.deepStrictEqual(out.pop(), { type: 'chipRemove', sid: 'a', id: 'k2' }, 'the × asks the host, by id');
// they go with the message, by id; a message of chips alone is sent
type('summarise'); key($('#input'), 'Enter');
assert.deepStrictEqual(out.pop(), { type: 'send', sid: 'a', text: 'summarise', chips: ['k1', 'k2'] });
type(''); $('#send').click();
assert.deepStrictEqual(out.pop(), { type: 'send', sid: 'a', text: '', chips: ['k1', 'k2'] });
withChips([]);
assert.strictEqual(shown($('#chips')), false, 'the host cleared them');
host({ type: 'tabs', tabs: [A, with_(B, { chips: [{ id: 'q', name: 'b.txt', path: '/b.txt', dir: false }] })], active: 'a' });
assert.strictEqual(shown($('#chips')), false, 'each tab shows its own');
// the transcript shows them as the message's tag
ev('a', { kind: 'user', text: 'summarise', queued: false, tag: 'report.pdf, my notes · a.js' });
assert.strictEqual([...paneA.querySelectorAll('.user .tag')].pop().textContent, 'report.pdf, my notes · a.js');

// @ at the start or after a space asks the host for the list; the answer is drawn by key, and a pick makes the chip and
// takes the typed @text away
type('look at @ap');
assert.deepStrictEqual(out.pop(), { type: 'atQuery', sid: 'a', q: 'ap', seq: 1 });
type('mail@ap'); assert.strictEqual(out.length, 0, 'not inside a word');
type('look at @ap'); const q2 = out.pop(); assert.strictEqual(q2.seq, 2, 'every query has its own number');
ev('a', { kind: 'atList', seq: 1, items: [{ key: '0', name: 'old', hint: '', dir: false }] });
assert.strictEqual($('#menu'), null, 'an answer to an older query is not drawn');
ev('a', { kind: 'atList', seq: 2, items: [{ key: '0', name: 'apple', hint: 'src', dir: true }, { key: '1', name: 'app.js', hint: 'src', dir: false }] });
assert.deepStrictEqual(menuItems().map((i) => [i.label, i.hint]), [['apple/', 'src'], ['app.js', 'src']]);
assert(menuItems()[0].n.classList.contains('cur'), 'the first is chosen');
key($('#input'), 'ArrowDown'); assert(menuItems()[1].n.classList.contains('cur'), 'the arrows move the choice');
key($('#input'), 'Enter');
assert.deepStrictEqual(out.pop(), { type: 'atPick', sid: 'a', key: '1' });
assert.deepStrictEqual([$('#input').value, $('#menu')], ['look at ', null], 'the typed @text is gone, the list closed');
type('look at @zz now'); $('#input').setSelectionRange(11, 11); $('#input').dispatchEvent(new window.Event('input', { bubbles: true }));
const q3 = out.pop(); assert.deepStrictEqual([q3.q], ['zz'], 'what is typed up to the cursor');
ev('a', { kind: 'atList', seq: q3.seq, items: [] });
assert.strictEqual($('#menu .note').textContent, 'No file or folder matches.');
key($('#input'), 'Escape'); assert.deepStrictEqual([$('#menu'), $('#input').value], [null, 'look at @zz now'], 'Escape closes it and leaves the text');
type('@/home/u/Do'); const q4 = out.pop(); assert.strictEqual(q4.q, '/home/u/Do', 'an absolute path');
ev('a', { kind: 'atList', seq: q4.seq, items: [{ key: '0', name: 'Downloads', hint: '/home/u', dir: true }] });
key($('#input'), 'Tab');
assert.deepStrictEqual([$('#input').value, out.pop().q], ['@/home/u/Downloads/', '/home/u/Downloads/'], 'Tab on a folder goes into it');
ev('a', { kind: 'atList', seq: q4.seq + 1, items: [{ key: '3', name: 'r.pdf', hint: '/home/u/Downloads', dir: false }] });
menuItems()[0].n.click();
assert.deepStrictEqual([out.pop(), $('#input').value], [{ type: 'atPick', sid: 'a', key: '3' }, ''], 'a click picks too');
type('');

// a drop: VS Code's explorer gives file: URIs, which go to the host to check; a drop that gives no path says what to do
const drop = (data, files) => { const e = new window.Event('drop', { bubbles: true, cancelable: true }); e.dataTransfer = { types: Object.keys(data).concat(files ? ['Files'] : []), getData: (k) => data[k] || '', files: files || [] }; $('#input').dispatchEvent(e); return e; };
const over = new window.Event('dragover', { bubbles: true, cancelable: true }); over.dataTransfer = { types: ['text/uri-list'], dropEffect: '' }; $('#composer').dispatchEvent(over);
assert.strictEqual(over.defaultPrevented, true, 'the composer takes a drop');
assert.strictEqual(drop({ 'text/uri-list': 'file:///w/a.js\r\nhttps://x.test/\r\n' }).defaultPrevented, true);
assert.deepStrictEqual(out.pop(), { type: 'drop', sid: 'a', uris: ['file:///w/a.js'] });
drop({ 'application/vnd.code.uri-list': 'file:///w/b.js' }); assert.deepStrictEqual(out.pop(), { type: 'drop', sid: 'a', uris: ['file:///w/b.js'] });
drop({ 'text/uri-list': 'vscode-remote://ssh-remote%2Bbox1/w/c.js' }); assert.deepStrictEqual(out.pop(), { type: 'drop', sid: 'a', uris: ['vscode-remote://ssh-remote%2Bbox1/w/c.js'] }, 'a remote window\'s URIs go to the host, which knows its remote');
drop({}, [new window.File(['x'], 'notes.txt', { type: 'text/plain' })]);
assert.strictEqual(out.length, 0); assert.strictEqual(paneA.querySelector('.log .status:last-child').textContent, 'Use the paperclip to add files from outside VS Code', 'it names the button as it is drawn');

// ---- another extension's prompt (perch.insertText) goes at the end of the box and replaces nothing already typed
type('keep this draft'); $('#input').setSelectionRange(0, 4);
ev('a', { kind: 'append', text: 'check PR acme/widgets#1' });
assert.strictEqual($('#input').value, 'keep this draft check PR acme/widgets#1', 'after the draft, a space between; the selection is kept, not replaced');
assert.strictEqual($('#input').selectionStart, $('#input').value.length, 'the caret ends after it');
type('ends in a space '); $('#input').setSelectionRange(0, 0); ev('a', { kind: 'append', text: 'x' });
assert.strictEqual($('#input').value, 'ends in a space x', 'no doubled space, even with the caret at the start');
type(''); ev('a', { kind: 'append', text: 'y' }); assert.strictEqual($('#input').value, 'y', 'an empty box gets the text alone');
type(''); ev('b', { kind: 'append', text: 'later' }); host({ type: 'tabs', tabs: [A, B], active: 'b' });
assert.strictEqual($('#input').value, 'later', 'a background tab gets it in its draft');
type(''); host({ type: 'tabs', tabs: [A, B], active: 'a' }); type('');

// ---- a message that comes back by itself leaves the keyboard where it is, but in a page that has it: he may be typing
// in the chat of an editor tab
type('draft'); $('#input').blur(); d.hasFocus = () => false; for (const sid of ['a', 'b']) ev(sid, { kind: 'insert', text: 'of ' + sid, back: [] });
assert.deepStrictEqual([$('#input').value, d.activeElement === d.body], ['draft of a', true]); delete d.hasFocus;
host({ type: 'tabs', tabs: [A, B], active: 'b' }); assert.strictEqual($('#input').value, 'of b', 'a background tab gets it in its draft');
type(''); host({ type: 'tabs', tabs: [A, B], active: 'a' }); type('');

// ---- a Teams message's Ask (perch.openItemChat's fill): a line naming the message, on a line of its own after a draft,
// and not added twice
ev('a', { kind: 'line', text: 'About x: ' });
assert.strictEqual($('#input').value, 'About x: ', 'an empty box gets the line alone');
assert.strictEqual($('#input').selectionStart, $('#input').value.length, 'the caret ends after it');
type('TL;DR'); ev('a', { kind: 'line', text: 'About x: ' });
assert.strictEqual($('#input').value, 'TL;DR\nAbout x: ', 'a TL;DR he typed is a draft as any other');
type('my question  \n'); $('#input').setSelectionRange(0, 2); ev('a', { kind: 'line', text: 'About y: ' });
assert.strictEqual($('#input').value, 'my question\nAbout y: ', 'after a draft, on a line of its own; the selection is not replaced');
assert.strictEqual($('#input').selectionStart, $('#input').value.length, 'the caret ends after it');
ev('a', { kind: 'line', text: 'About y: ' });
assert.strictEqual($('#input').value, 'my question\nAbout y: ', 'the same line again: not added twice');
type('see About y:'); ev('a', { kind: 'line', text: 'About y: ' });
assert.strictEqual($('#input').value, 'see About y:\nAbout y: ', 'only a line of its own counts as there');
type(''); ev('b', { kind: 'line', text: 'About z: ' }); ev('b', { kind: 'line', text: 'About w: ' });
host({ type: 'tabs', tabs: [A, B], active: 'b' });
assert.strictEqual($('#input').value, 'About z:\nAbout w: ', 'a background tab gets it in its draft');
type(''); host({ type: 'tabs', tabs: [A, B], active: 'a' }); type('');

// ---- Ask with no line, on a chat made before: the keyboard in its box, his draft and the caret's place in it as he left
// them; for a tab in the background, nothing
type('half a question'); $('#input').setSelectionRange(5, 5); $('#input').blur(); d.hasFocus = () => true;
ev('b', { kind: 'caret' }); assert.notStrictEqual(d.activeElement, $('#input'), 'not for another tab');
ev('a', { kind: 'caret' });
assert.deepStrictEqual([d.activeElement === $('#input'), $('#input').value, $('#input').selectionStart, $('#input').selectionEnd], [true, 'half a question', 5, 5]);
type(''); delete d.hasFocus;
// he is typing in another text box of the page, a question's answer: the keyboard stays there. Not where that box is out of
// sight: another tab's question, or the sessions list's search beneath a first tab. (Chrome takes the keyboard from a box
// that is hidden a moment later than this comes; jsdom never does.) And not on a button
//
// VS Code gives the page of the tab it shows the focus too. In a real window that came some 50 ms after this in 3 Asks of
// 45: the keyboard taken from the box, and the page's focus on nothing. For a second the page puts it back
//
// It can also come when he has long gone on, to a file, say, and types there. So each time that the page has that focus it
// asks its window whether it is his (stay.js, host.test.js), and the box has the keyboard only on a yes to the last one
{
  const kb = page(ICONS, undefined, undefined, { time: { now: 0 } }), input = kb.$('#input'), none = kb.d.body, show = (active, ...ids) => kb.host({ type: 'tabs', tabs: ids.map((id) => tab({ id, kind: 'claude', title: id })), active });
  let now = 1e12, front = true; kb.w.Date.now = () => now; kb.d.hasFocus = () => front;
  const at = () => kb.d.activeElement, caret = (sid) => { kb.host({ type: 'event', sid, ev: { kind: 'caret' } }); return at(); };
  const asks = () => kb.out.splice(0).filter((m) => m.type === 'frame' && m.focused).map((m) => m.focused);
  // the page has the focus, and asks; it takes the keyboard from what has it there; the window says that it is his
  const given = () => { front = true; kb.w.dispatchEvent(new kb.w.Event('focus')); return asks(); }, comes = (ms) => { now += ms; at().blur(); assert.strictEqual(at(), none); return given(); };
  const his = (n) => { kb.host({ type: 'frame', inFront: n }); return at(); }, vsCode = (ms) => his(...comes(ms));
  kb.host({ type: 'openProfiles', sid: 'a' }); assert.strictEqual(kb.$('#menu'), null, 'no tab here');
  show('a', 'a'); assert.deepStrictEqual([comes(0), at() === none, his(1) === input, comes(0), his(2) === input], [[1], true, true, [2], true], 'no Ask showed the tab: it is his all the same');
  show(null); kb.host({ type: 'past', failed: [], sessions: [{ key: 'claude:c1', kind: 'claude', title: 'gate run', when: '2m', open: false }] });
  const search = kb.$('#past input'); search.focus();
  show('a', 'a'); assert.strictEqual(at(), search, 'hidden, and still the one with the keyboard');
  assert.strictEqual(caret('a'), input, 'the search is beneath the tab');
  show('a', 'a', 'b'); kb.host({ type: 'event', sid: 'a', ev: { kind: 'question', id: 'q1', questions: [{ question: 'Which?', options: [{ label: 'A' }], multiSelect: false }] } });
  const answer = kb.$('.ask .other'); answer.value = 'half an answer'; answer.dispatchEvent(new kb.w.Event('input', { bubbles: true }));
  answer.focus(); answer.setSelectionRange(4, 4);
  assert.deepStrictEqual([caret('a') === answer, answer.value, answer.selectionStart, answer.selectionEnd, input.value], [true, 'half an answer', 4, 4, '']);
  assert.deepStrictEqual([vsCode(50) === answer, answer.selectionStart], [true, 4], 'back in the box it was in');
  show('b', 'a', 'b'); assert.strictEqual(at(), answer);
  assert.strictEqual(caret('b'), input, 'the question is in another tab');
  show('a', 'a', 'b'); kb.$('.ask .opt').focus();
  assert.strictEqual(caret('a'), input, 'a button of the question has the keyboard: nothing is typed in it');
  input.value = 'half a question'; input.setSelectionRange(5, 5);
  assert.deepStrictEqual([vsCode(50) === input, input.value, input.selectionStart, input.selectionEnd], [true, 'half a question', 5, 5]);
  assert.deepStrictEqual([900, 100].map((ms) => vsCode(ms) === input), [true, true], 'as often as it comes');
  // he has pressed a button of the page meanwhile: it is left where he put it
  const pressed = kb.$('#t-model'), back = () => his(...given());
  caret('a'); pressed.focus(); assert.strictEqual(back(), pressed);
  // a tab that opens with no profile to start on: right after this its list of them opens, on Add a profile…, which keeps
  // the keyboard as its box would: also in the list as the host has it drawn again meanwhile. The list closed: the box
  const profiles = () => { kb.host({ type: 'openProfiles', sid: 'a' }); return at(); }, esc = () => kb.d.dispatchEvent(new kb.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  now += 5000; caret('a'); profiles(); const add = () => kb.$('#menu .it.add'), first = add();
  assert.deepStrictEqual([at() === first, vsCode(50) === first], [true, true]);
  at().blur(); kb.host({ type: 'tabs', tabs: ['a', 'b'].map((id) => tab({ id, kind: 'claude', title: id })), active: 'a', profiles: [{ id: 'p-1', name: 'Work', vendor: 'claude' }] });
  assert.deepStrictEqual([!!add(), add() !== first, vsCode(50) === add()], [true, true, true], 'drawn again');
  esc(); assert.deepStrictEqual([add(), vsCode(50)], [null, input]);
  // Without VS Code's focus the page takes nothing: that is still to come, or he has gone elsewhere since, to a file or a
  // terminal, and types there. The box gets the keyboard once the focus is his, however much later
  const away = () => { now += 5000; at().blur(); front = false; };
  away(); assert.deepStrictEqual([caret('a') === none, asks()], [true, []], 'he may be typing elsewhere');
  assert.strictEqual(vsCode(600000), input, 'back in the tab, ten minutes later');
  // It isn't his: he hears nothing of it, and what he types goes nowhere, rather than in the box. The answer to an older
  // question, which had to wait while the page was busy, says nothing of this focus; nor does one count that comes once
  // the page has lost it again
  away(); caret('a'); const [older] = comes(0), [newer] = comes(0);
  assert.deepStrictEqual([at() === none, newer - older, his(older) === none, his(newer) === input], [true, 1, true, true]);
  assert.deepStrictEqual([comes(50).length, at() === none], [1, true], 'nor is it put back in that second');
  away(); caret('a'); const lost = comes(0); front = false; assert.strictEqual(his(...lost), none);
  // a page that has had the focus, and wasn't told that it is his, asks again: his tab is shown to him only now
  away(); const [had] = comes(0); assert.deepStrictEqual([caret('a') === none, asks(), his(had) === input], [true, [had], true]);
  // whatever of the page he had pressed before he left it; a text box he was typing in there has it back
  away(); pressed.focus(); assert.deepStrictEqual([caret('a') === pressed, back() === input], [true, true]);
  away(); answer.focus(); assert.deepStrictEqual([caret('a') === answer, back() === answer], [true, true]);
  // he comes to it by a click on the page, which says by itself that he is there: the press gives the page the focus, and
  // takes the keyboard from the box, where nothing in the page holds it. The box has it as the click ends; a button he
  // clicked keeps it, and a word he has chosen stays chosen, also as VS Code's focus comes again
  const chosen = kb.w.getSelection(), click = (on = none, words) => {
    now += 90; at().blur(); on.focus(); if (words) chosen.selectAllChildren(words);
    on.dispatchEvent(new kb.w.MouseEvent('click', { bubbles: true })); return at();
  }, mic = kb.$('#t-mic'), words = kb.$('.ask .t');
  for (const told of [true, false]) {
    const comesBy = (...on) => { away(); caret('a'); if (told) assert.strictEqual(back(), input); else assert.strictEqual(given().length, 1); return click(...on); };
    assert.deepStrictEqual([comesBy() === input, vsCode(50) === input, comesBy(mic) === mic, back() === mic], [true, true, true, true], `the window has ${told ? '' : 'not '}said so`);
    assert.deepStrictEqual([comesBy(none, words) === none, vsCode(50) === none, String(chosen)], [true, true, 'Which?']); chosen.removeAllRanges();
  }
  now += 1000; assert.strictEqual(click(), none, 'a click later on is any click');
  // the same for the list of profiles, open meanwhile; and for one that opens for a message of his, sent in a tab that he
  // has come back to by a click in its box
  away(); caret('a'); assert.deepStrictEqual([profiles() === none, !!add()], [true, true]); now += 600000; assert.strictEqual(back(), add(), 'however much later');
  esc(); assert.deepStrictEqual([add(), click() === input], [null, true], 'the list closed: the box');
  away(); given(); click(input); assert.deepStrictEqual([profiles() === add(), asks()], [true, []]);
  kb.w.close();
}
// a page that has the focus as its script starts, which no event tells, asks too, before it says that it is ready
{
  const kb = page(ICONS, undefined, undefined, { focused: true }), input = kb.$('#input'); assert.deepStrictEqual(kb.out, [{ type: 'frame', focused: 1 }, READY]);
  kb.host({ type: 'tabs', tabs: [A], active: 'a' }); kb.host({ type: 'event', sid: 'a', ev: { kind: 'caret' } }); assert.notStrictEqual(kb.d.activeElement, input);
  kb.host({ type: 'frame', inFront: 1 }); assert.strictEqual(kb.d.activeElement, input); kb.w.close();
}

// ---- a TL;DR made ahead (note 630): drawn at the end of the chat as his message "TL;DR", with what was read as its
// tag, as attached files are named, and the lines as its answer, each on a line of its own, as plain text. Newer lines
// before he writes take the place of those drawn; once he has written after them, they stay. None of it is a message of
// his: not in the box's history, and no work begun
{
  const pt = page(ICONS); pt.out.length = 0;
  pt.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A' })], active: 'a' });
  const et = (e) => pt.host({ type: 'event', sid: 'a', ev: e }), log = pt.$('.pane .log'), input = pt.$('#input');
  const up = () => input.dispatchEvent(new pt.w.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
  // each TL;DR drawn, a message of his with a tag: the tag, what the message says, and its answer's class and lines
  const tldrs = () => [...log.querySelectorAll('.msg.user')].filter((u) => u.querySelector('.tag')).map((u) => {
    const tag = u.querySelector('.tag').textContent, a = u.nextElementSibling;
    return [tag, u.textContent.slice(tag.length), a.className, [...a.childNodes].map((n) => n.nodeName + ': ' + n.textContent)];
  });
  et({ kind: 'user', text: 'what is new?' }); et({ kind: 'text', text: 'Nothing yet.' });
  et({ kind: 'tldr', lines: ['L1', 'L2'], label: '12 messages read, to 14:01' });
  assert.deepStrictEqual(tldrs(), [['12 messages read, to 14:01', 'TL;DR', 'msg assistant', ['DIV: L1', 'DIV: L2']]], 'his message, labelled, then the lines');
  assert.strictEqual(log.lastElementChild.className, 'msg assistant', 'at the end of the chat');
  // a new chat given one has nothing in its box: the host's fill of nothing gives that box the keyboard all the same
  input.blur(); assert.notStrictEqual(pt.d.activeElement, input);
  et({ kind: 'fill', text: '' });
  assert.deepStrictEqual([pt.d.activeElement === input, input.value], [true, ''], 'the keyboard in its empty box');
  et({ kind: 'tldr', lines: ['N1 *as written*'], label: '13 messages read, to 14:03' });
  assert.deepStrictEqual(tldrs(), [['13 messages read, to 14:03', 'TL;DR', 'msg assistant', ['DIV: N1 *as written*']]], 'newer lines in place of those drawn');
  assert.strictEqual(log.lastElementChild.className, 'msg assistant');
  et({ kind: 'user', text: 'what now?' }); et({ kind: 'text', text: 'Check the keys.' });
  et({ kind: 'tldr', lines: ['M1'], label: '1 message read, to 14:09' });
  assert.deepStrictEqual(tldrs().map((x) => x[3]), [['DIV: N1 *as written*'], ['DIV: M1']], 'one he has written after stays');
  input.value = ''; up(); const newest = input.value; up();
  assert.deepStrictEqual([newest, input.value], ['what now?', 'what is new?'], 'up in the box: his own messages only');
  // a turn under way: the foot says what it said
  pt.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A', busy: true, busySince: Date.now() })], active: 'a' });
  et({ kind: 'thinking', text: 'hm' }); et({ kind: 'tldr', lines: ['K1'], label: '2 messages read, to 14:11' });
  assert.strictEqual(pt.$('.pane .work .what').textContent, 'Thinking…');
  pt.w.close();
}

// ---- permission prompt
ev('a', { kind: 'permission', id: 'p1', tool: 'Write', input: { file_path: '/x' }, hasSuggestions: false });
assert.deepStrictEqual([...paneA.querySelectorAll('.perm button')].map((b) => b.textContent), ['Allow', 'Deny'], 'no Always without suggestions');
assert.strictEqual(paneA.querySelectorAll('.perm .reason').length, 0, 'no reason, no line');
paneA.querySelector('.perm button').click();
assert.deepStrictEqual(out.pop(), { type: 'permission', sid: 'a', id: 'p1', decision: 'allow' });
assert.strictEqual(paneA.querySelectorAll('.perm').length, 0, 'answered prompt collapses');
ev('a', { kind: 'permission', id: 'p2', tool: 'Bash', input: { command: 'rm x' }, hasSuggestions: true });
assert.deepStrictEqual([...paneA.querySelectorAll('.perm button')].map((b) => b.textContent), ['Allow', 'Always', 'Deny']);
// taken back by Claude Code (its turn was stopped while the card was open): the card collapses and says so, nothing sent
const p2card = paneA.querySelector('.perm'), sentBefore = out.length;
ev('a', { kind: 'taken_back', id: 'p2' });
assert.deepStrictEqual([paneA.querySelectorAll('.perm').length, p2card.className, p2card.textContent, out.length], [0, 'msg status', 'Bash: taken back', sentBefore]);
ev('a', { kind: 'taken_back', id: 'p1' });   // answered already: nothing to settle
ev('a', { kind: 'taken_back', id: 'nope' });   // never shown here
assert.deepStrictEqual([...paneA.querySelectorAll('.msg.status')].slice(-2).map((d) => d.textContent), ['Write: allow', 'Bash: taken back']);
ev('a', { kind: 'permission', id: 'pr', tool: 'Bash', input: { command: 'cat x' }, reason: '<b>This reads a store</b>', hasSuggestions: false });
{ const card = [...paneA.querySelectorAll('.perm')].pop(), r = card.querySelectorAll('.reason');
  assert.strictEqual(r.length, 1, 'a reason shows once'); assert.strictEqual(r[0].textContent, '<b>This reads a store</b>', 'as text'); assert.strictEqual(r[0].querySelectorAll('b').length, 0, 'never as markup');
  card.querySelector('button').click(); out.pop(); }
assert.strictEqual(paneA.querySelectorAll('.perm .reason').length, 0, 'gone with the card');

// ---- a question from the agent: choices as buttons, a line of your own, one answer for all
{
  const Q = [
    { question: 'Which store?', header: 'Store', options: [{ label: 'Redis', description: 'Fast' }, { label: 'S3', description: 'Cheap' }], multiSelect: false },
    { question: 'Which features?', header: 'Features', options: [{ label: 'Rename' }, { label: 'Resume' }, { label: 'Images' }], multiSelect: true },
  ];
  ev('a', { kind: 'question', id: 'q1', questions: Q });
  const card = paneA.querySelector('.ask'); const secs = [...card.querySelectorAll('.q')];
  assert.deepStrictEqual(secs.map((s) => [s.querySelector('.chip').textContent, s.querySelector('.t').textContent, [...s.querySelectorAll('.opt .l')].map((n) => n.textContent)]), [['Store', 'Which store?', ['Redis', 'S3']], ['Features', 'Which features?', ['Rename', 'Resume', 'Images']]]);
  assert.strictEqual(secs[0].querySelector('.opt .d').textContent, 'Fast');
  const send = card.querySelector('.btns .primary'), opts = (i) => [...secs[i].querySelectorAll('.opt')];
  assert.deepStrictEqual([send.textContent, send.disabled, card.querySelector('.btns button:not(.primary)').textContent], ['Answer all', true, 'Skip'], 'nothing can be sent until every question has an answer');
  opts(0)[0].click(); opts(0)[1].click();
  assert.deepStrictEqual(opts(0).map((b) => b.classList.contains('on')), [false, true], 'one choice at a time');
  assert.strictEqual(send.disabled, true, 'the second question is still open');
  opts(1)[0].click(); opts(1)[2].click(); opts(1)[0].click(); opts(1)[1].click();
  assert.deepStrictEqual(opts(1).map((b) => b.classList.contains('on')), [false, true, true], 'several at once');
  assert.strictEqual(send.disabled, false);
  const own = secs[0].querySelector('.other'); own.value = 'Postgres'; own.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.deepStrictEqual(opts(0).map((b) => b.classList.contains('on')), [false, false], 'an answer of your own replaces the choice');
  assert.strictEqual(key(own, 'Enter'), false, 'Enter in the line sends the answers, not the message');
  assert.deepStrictEqual(out.pop(), { type: 'permission', sid: 'a', id: 'q1', decision: 'answer', answers: { 'Which store?': 'Postgres', 'Which features?': 'Resume, Images' } });
  assert.strictEqual(paneA.querySelectorAll('.ask button').length, 0, 'answered, the card is settled');
  assert.deepStrictEqual([...paneA.querySelectorAll('.ask.done .q')].map((q) => q.querySelector('.t').textContent + ' ' + q.querySelector('.a').textContent), ['Which store? Postgres', 'Which features? Resume, Images']);

  // skipped
  ev('a', { kind: 'question', id: 'q2', questions: Q.slice(0, 1) });
  const c2 = [...paneA.querySelectorAll('.ask')].pop(); assert.strictEqual(c2.querySelector('.btns .primary').textContent, 'Answer');
  c2.querySelector('.btns button:not(.primary)').click();
  assert.deepStrictEqual(out.pop(), { type: 'permission', sid: 'a', id: 'q2', decision: 'deny' });
  assert.strictEqual(c2.className, 'msg status');

  // taken back by Claude Code (its turn was stopped while the card was open): settled where it stands, nothing sent
  ev('a', { kind: 'question', id: 'q4', questions: Q.slice(0, 1) });
  const c4 = [...paneA.querySelectorAll('.ask')].pop(), sent = out.length;
  ev('a', { kind: 'taken_back', id: 'q4' });
  assert.deepStrictEqual([c4.className, c4.textContent, c4.querySelectorAll('button').length, out.length], ['msg status', 'question taken back', 0, sent]);
  assert.strictEqual(paneA.querySelector('.dock').hidden, true, 'nothing waits in the dock');
  ev('a', { kind: 'taken_back', id: 'q2' });   // skipped already: stays as it was
  assert.strictEqual(c2.textContent, 'question skipped');

  // an answered question comes back from the host settled, and a past one shows what was asked
  ev('a', { kind: 'answered', questions: Q.slice(0, 1), answers: { 'Which store?': 'S3' } });
  ev('a', { kind: 'answered', questions: Q.slice(0, 1), answers: {} });
  ev('a', { kind: 'tool_use', id: 't9', name: 'AskUserQuestion', input: { questions: Q.slice(0, 1) } });
  const done = [...paneA.querySelectorAll('.ask.done')].slice(-3);
  assert.deepStrictEqual(done.map((d) => d.querySelector('.a').textContent), ['S3', 'not answered', '']);
  assert.strictEqual(paneA.querySelectorAll('.tool').length, 0, 'a question is not shown as a tool call as well');
}

// ---- a permission request reads as what it is: a diff for an edit, the file for a write, the command for a shell
{
  const perm = (tool, input) => { ev('a', { kind: 'permission', id: 'p' + Math.random(), tool, input, hasSuggestions: false }); return [...paneA.querySelectorAll('.perm')].pop(); };
  const e = perm('Edit', { file_path: '/home/user/project/docs/notes/604-deployment-notes.md', old_string: 'Open deployment decisions: review-storage bucket\nand owner', new_string: 'Open deployment decisions (settled):\nbucket and owner\nnamespace' });
  assert.strictEqual(e.querySelector('div').textContent, 'Allow Edit · 604-deployment-notes.md?');
  assert.strictEqual(e.querySelector('.path').textContent, '/home/user/project/docs/notes/604-deployment-notes.md');
  assert.deepStrictEqual([...e.querySelectorAll('.diff .del')].map((n) => n.textContent), ['- Open deployment decisions: review-storage bucket', '- and owner']);
  assert.deepStrictEqual([...e.querySelectorAll('.diff .add')].map((n) => n.textContent), ['+ Open deployment decisions (settled):', '+ bucket and owner', '+ namespace']);
  assert.strictEqual(e.querySelectorAll('button').length, 2, 'allow and deny; always only when the agent offers it');
  const big = perm('Edit', { file_path: '/x/a.py', old_string: Array.from({ length: 50 }, (_, k) => 'old ' + k).join('\n'), new_string: 'new' });
  assert.deepStrictEqual([big.querySelectorAll('.diff .del').length, big.querySelector('.diff .cut').textContent], [40, '… 10 more lines'], 'a long change is cut, and says by how much');
  const w = perm('Write', { file_path: '/x/new.txt', content: 'line 1\nline 2' });
  assert.deepStrictEqual([w.querySelector('div').textContent, w.querySelector('.path').textContent, w.querySelector('pre').textContent], ['Allow Write · new.txt?', '/x/new.txt', 'line 1\nline 2']);
  const b = perm('Bash', { command: 'make test', description: 'Run the tests' });
  assert.deepStrictEqual([b.querySelector('div').textContent, b.querySelector('.what').textContent, b.querySelector('pre').textContent], ['Allow Bash?', 'Run the tests', 'make test']);
  const r = perm('Read', { file_path: '/x/y.md' });
  assert.deepStrictEqual([r.querySelector('div').textContent, r.querySelector('.in').textContent], ['Allow Read?', '/x/y.md']);
  const m = perm('MultiEdit', { file_path: '/x/z.js', edits: [{ old_string: 'a', new_string: 'b' }, { old_string: 'c', new_string: 'd' }] });
  assert.deepStrictEqual([m.querySelectorAll('.diff').length, [...m.querySelectorAll('.diff .add')].map((n) => n.textContent)], [2, ['+ b', '+ d']]);
  for (const x of [e, big, w, b, r, m]) x.querySelector('button').click();   // answered, so what follows is not waiting on them
  out.splice(0);
}

// ---- tool call and result pair up; result line shows cache usage
ev('a', { kind: 'tool_use', id: 't1', name: 'Read', input: { file_path: '/y' } });
ev('a', { kind: 'text', text: 'between' });
ev('a', { kind: 'tool_result', id: 't1', text: 'file body' });
const kids = [...paneA.querySelectorAll('.msg')]; const ti = kids.findIndex((k) => k.classList.contains('tool'));
assert(kids[ti + 1].classList.contains('toolres'), 'result sits directly under its tool call');
{
  // a short result is a plain block; a long one is clipped, takes no wheel, and opens to scroll on its own when clicked
  const short = kids[ti + 1]; short.click();
  assert.deepStrictEqual([short.classList.contains('more'), short.classList.contains('open')], [false, false], 'nothing to open');
  ev('a', { kind: 'tool_use', id: 't2', name: 'Bash', input: { command: 'ls' } });
  ev('a', { kind: 'tool_result', id: 't2', text: Array.from({ length: 12 }, (_, i) => 'line ' + i).join('\n') });
  const long = [...paneA.querySelectorAll('.toolres')].pop();
  assert(long.classList.contains('more') && !long.classList.contains('open'), 'clipped, not scrollable');
  long.click(); assert(long.classList.contains('open'), 'a click opens it'); long.click(); assert(!long.classList.contains('open'), 'and closes it');
}
{
  // a code block in an answer, and a tool call's command, each carry a copy button; the host does the copying
  ev('a', { kind: 'text', text: 'Run this in your terminal:\n\n```bash\ngit -C /home/user status --short --branch\n```\n\nand `git log` after.' });
  const msg = [...paneA.querySelectorAll('.assistant.md')].pop();
  const boxes = msg.querySelectorAll('.code');
  assert.deepStrictEqual([boxes.length, boxes[0].querySelector('pre code').textContent, msg.querySelectorAll('.cp').length], [1, 'git -C /home/user status --short --branch', 1], 'the fenced block, not the inline code');
  const n0 = out.length; boxes[0].querySelector('.cp').click();
  assert.deepStrictEqual(out.slice(n0), [{ type: 'copy', text: 'git -C /home/user status --short --branch' }]);
  assert.strictEqual(boxes[0].querySelector('.cp').textContent, 'copied');
  ev('a', { kind: 'tool_use', id: 't3', name: 'shell', input: { command: '/bin/bash -lc \'git status --short --branch\'' } });
  const tool = [...paneA.querySelectorAll('.tool')].pop(); tool.querySelector('.cp').click();
  assert.deepStrictEqual([tool.querySelector('.name').textContent, tool.querySelector('.in').textContent, tool.querySelector('.in').classList.contains('mono')], ['shell', '/bin/bash -lc \'git status --short --branch\'', true], 'a command is shown as itself');
  assert.deepStrictEqual(out[out.length - 1], { type: 'copy', text: '/bin/bash -lc \'git status --short --branch\'' }, 'the command itself, not the JSON around it');
  ev('a', { kind: 'tool_use', id: 't4', name: 'Read', input: { file_path: '/x' } });
  [...paneA.querySelectorAll('.tool')].pop().querySelector('.cp').click();
  assert.deepStrictEqual([[...paneA.querySelectorAll('.tool')].pop().querySelector('.name').textContent, [...paneA.querySelectorAll('.tool')].pop().querySelector('.in').textContent], ['Read', '/x'], 'a file tool shows the path');
  // how tool calls read: a Bash with a description, a Read with lines, a search, an agent, and something unknown
  const view = (name, input) => { ev('a', { kind: 'tool_use', id: 'v' + Math.random(), name, input }); const t = [...paneA.querySelectorAll('.tool')].pop(); return [t.querySelector('.name').textContent, t.querySelector('.in').textContent]; };
  assert.deepStrictEqual(view('Bash', { command: 'make test', description: 'Run the tests' }), ['Bash · Run the tests', 'make test']);
  assert.deepStrictEqual(view('Read', { file_path: '/git/perch/src/voice.js', offset: 40, limit: 20 }), ['Read', '/git/perch/src/voice.js:40-60']);
  assert.deepStrictEqual(view('Grep', { pattern: 'busySince', path: '/git/perch/src', glob: '*.js' }), ['Grep · busySince', '/git/perch/src']);
  assert.deepStrictEqual(view('Agent', { description: 'Find the callers', prompt: 'Search the tree for callers of restart()', subagent_type: 'Explore' }), ['Agent · Find the callers', 'Search the tree for callers of restart()']);
  assert.deepStrictEqual(view('WebFetch', { url: 'https://example.com/a', prompt: 'x' }), ['WebFetch', 'https://example.com/a']);
  assert.deepStrictEqual(view('Odd', { a: 1 }), ['Odd', '{\n "a": 1\n}'], 'anything else: the input as before');
  assert.deepStrictEqual(out[out.length - 1], { type: 'copy', text: '{\n "file_path": "/x"\n}' }, 'no command: the input as shown');
  // while an answer streams, the block already has its button, and only one
  ev('a', { kind: 'delta', text: 'Try\n\n```\nls' }); ev('a', { kind: 'delta', text: ' -la\n```\n' });
  const live = paneA.querySelector('.live'); assert.deepStrictEqual([live.querySelectorAll('.cp').length, live.querySelector('pre').textContent], [1, 'ls -la']);
  out.splice(n0);   // the copies this block asked for
}
ev('a', { kind: 'result', ok: true, duration_ms: 2900, usage: { input: 13822, cache_read: 7680, output: 11 } });
{
  // the cost figure is Claude Code's running estimate for the whole session at API rates, and says so; on a subscription it is not a bill
  host({ type: 'tabs', tabs: [with_(A, { backend: 'subscription' }), B], active: 'a' });
  ev('a', { kind: 'result', ok: true, duration_ms: 1000, usage: { input: 1, cache_read: 2, output: 3 }, cost: 43.567 });
  const r = [...paneA.querySelectorAll('.result')].pop();
  assert(/ · out 3$/.test(r.textContent), 'a first turn shows no figure: ' + r.textContent);
  assert(/so far ≈\$43\.57 .*from the next turn on/.test(r.title) && /nothing is billed per token/.test(r.title), 'the total is in the tooltip');
  // once the agent can tell, each turn's own cost is shown, which is what matters in a session that runs for months
  ev('a', { kind: 'result', ok: true, duration_ms: 1000, usage: { input: 1, cache_read: 2, output: 3 }, cost: 43.591, costTurn: 0.0241 });
  const rt = [...paneA.querySelectorAll('.result')].pop();
  assert(/ · ≈\$0\.024 this turn at API rates$/.test(rt.textContent), rt.textContent);
  assert(/This turn's cost .* the session so far ≈\$43\.59\./.test(rt.title) && /nothing is billed/.test(rt.title));
  host({ type: 'tabs', tabs: [with_(A, { backend: 'api' }), B], active: 'a' });
  ev('a', { kind: 'result', ok: true, duration_ms: 1000, usage: { input: 1, cache_read: 2, output: 3 }, cost: 0.5 });
  const r2 = [...paneA.querySelectorAll('.result')].pop();
  assert(/ · out 3$/.test(r2.textContent), r2.textContent); assert(/so far ≈\$0\.500/.test(r2.title) && !/billed/.test(r2.title));
  host({ type: 'tabs', tabs: [A, B], active: 'a' });
  // by the account of the line's own tab, which may be behind another: a page that gets ready is told of them all
  const pw = page(ICONS), ways = { a: 'subscription', b: 'api', c: 'subscription' };
  for (const active of ['a', 'b']) {
    pw.host({ type: 'tabs', tabs: Object.entries(ways).map(([id, backend]) => tab({ id, kind: 'claude', title: id, backend })), active });
    for (const sid of Object.keys(ways)) for (const e of [{ kind: 'clear' }, { kind: 'result', ok: true, cost: 0.5, costTurn: 0.02 }]) pw.host({ type: 'event', sid, ev: e });
    assert.deepStrictEqual(pw.$$('.result').map((d) => [d.textContent, /nothing is billed/.test(d.title)]), [true, false, true].map((sub) => ['done · ≈$0.020 this turn' + (sub ? ' at API rates' : ''), sub]), active);
  }
  pw.w.close();
}
assert(/done · 2\.9s · in 13822 · cached 7680 · out 11/.test(paneA.querySelector('.result').textContent));
// through a gateway, the result line says which models answered the turn's requests
ev('a', { kind: 'result', ok: true, duration_ms: 1200, usage: { input: 10, cache_read: 0, output: 3 }, via: [{ model: 'global.openai.gpt-6-luna', short: 'gpt-6-luna', n: 2 }, { model: 'xai/grok-4.6', short: 'grok-4.6', n: 1 }] });
{ const r = $$('#panes .pane .result').filter((n) => /via/.test(n.textContent)).pop();
  assert(/done · 1\.2s · in 10 · cached 0 · out 3 · via gpt-6-luna ×2, grok-4\.6$/.test(r.textContent), 'short names, with a count past one');
  assert.strictEqual(r.title, 'Answered through the gateway by global.openai.gpt-6-luna (2 requests), xai/grok-4.6, as the gateway reported. A gateway\'s own billing is not Anthropic\'s list price.'); }
// off the gateway, a turn answered by another model than the one meant says which: Claude Code moved the session after a refusal
ev('a', { kind: 'result', ok: true, duration_ms: 1000, usage: { input: 1, cache_read: 2, output: 3 }, answered: [{ model: 'claude-opus-4-8', label: 'Opus 4.8' }], wanted: 'claude-opus-5-5' });
{ const r = $$('#panes .pane .result').pop();
  assert(/done · 1\.0s · in 1 · cached 2 · out 3 · answered by Opus 4\.8$/.test(r.textContent), r.textContent);
  assert.strictEqual(r.title, 'Answered by claude-opus-4-8, as each response named its model, not claude-opus-5-5.'); }
// and Claude Code's notice of the move is marked, its link a link
ev('a', { kind: 'note', level: 'warn', text: 'Opus 5.5\'s safeguards flagged this session. Learn more: https://support.claude.com/en/articles/8106465' });
{ const n = $$('#panes .pane .status').pop();
  assert.deepStrictEqual([n.className, n.querySelector('a') && n.querySelector('a').href], ['msg status warn', 'https://support.claude.com/en/articles/8106465']); }
ev('a', { kind: 'note', text: 'an ordinary note' });
assert.strictEqual($$('#panes .pane .status').pop().className, 'msg status', 'an ordinary note is not marked');
// what the chat says of itself while an answer is being written (aside: when a Bypass picked starts, note 211) goes
// above that, which stays in view; at any other line, what is written so far goes until the answer is whole
{ const log = $$('#panes .pane')[0], last = (n) => [...log.querySelectorAll('.msg')].slice(-n).map((e) => [e.className, e.textContent]);
  const LINE = ['msg status', 'of the chat itself'], line = (more) => ev('a', { kind: 'note', text: LINE[1], ...more }), writes = (text) => ev('a', { kind: 'delta', text });
  writes('so '); line({ aside: true }); writes('far'); assert.deepStrictEqual(last(2), [LINE, ['msg assistant md live', 'so far']]);
  ev('a', { kind: 'text', text: 'so far so good' }); assert.deepStrictEqual(last(2), [LINE, ['msg assistant md', 'so far so good']]);
  line({ aside: true }); assert.deepStrictEqual(last(2), [['msg assistant md', 'so far so good'], LINE], 'with nothing being written');
  writes('so '); line(); assert.deepStrictEqual(last(2), [LINE, LINE]); writes('far'); assert.deepStrictEqual(last(2), [LINE, ['msg assistant md live', 'far']]);
  ev('a', { kind: 'text', text: 'so far' }); assert.strictEqual(log.querySelectorAll('.live').length, 0); }
// a tab that has been on both vendors: the way it went in its tooltip, the other's colour beside its mark (note 222)
host({ type: 'tabs', tabs: [with_(A, { path: ['claude', 'codex', 'claude'] }), B], active: 'a' });
{ const d = $$('#tabs .tab')[0];
  assert(/^Claude 1 · Claude → Codex → Claude · double-click to rename$/.test(d.title), d.title);
  assert(d.querySelector('.kw .k.m-claude') && d.querySelector('.kw .vdot.codex'), 'its mark, and Codex\'s dot');
  assert(!$$('#tabs .tab')[1].querySelector('.vdot'), 'a tab on one vendor has none'); }
host({ type: 'tabs', tabs: [A, B], active: 'a' });
// the tab went on with the other vendor here: a divider, with that vendor's mark (note 222)
ev('a', { kind: 'note', vendor: 'codex', text: 'Continued on Codex with GPT-6-Luna · read 2 messages of the conversation above (about 1K tokens)' });
{ const n = $$('#panes .pane .status').pop();
  assert.strictEqual(n.className, 'msg status switch');
  assert(n.firstChild.classList.contains('k') && n.firstChild.classList.contains('m-codex'), 'the vendor\'s mark first');
  assert(/^Continued on Codex with GPT-6-Luna/.test(n.textContent)); }
// with the gateway's own figure, that is the cost shown, and Claude Code's estimate moves to the tooltip
ev('a', { kind: 'result', ok: true, duration_ms: 800, usage: { input: 10, cache_read: 0, output: 3 }, cost: 0.3, costTurn: 0.045, gatewayCost: 0.002096, gatewayCostSoFar: 0.0123, gatewayEstimate: 0.0021, gatewayEstimateSoFar: 0.013, via: [{ model: 'global.openai.gpt-6-luna', short: 'gpt-6-luna', n: 1 }] });
{ const r = $$('#panes .pane .result').pop();
  assert(/done · 0\.8s · in 10 · cached 0 · out 3 · \$0\.0021 this turn · via gpt-6-luna$/.test(r.textContent), 'the gateway\'s figure, to a fraction of a cent; no ≈, no list-price guess');
  assert.strictEqual(r.title, 'The gateway\'s own figure for this turn, summed over its requests as the gateway reported each; the session so far $0.012 by the same reckoning. Claude Code\'s estimate at Anthropic\'s list prices, ≈$0.045, does not apply to a gateway\'s names. Answered through the gateway by global.openai.gpt-6-luna, as the gateway reported.'); }
// a streamed response carries no price from the gateway: the turn at list rates for what answered, marked as an estimate, with the token's running total in the tooltip
ev('a', { kind: 'result', ok: true, duration_ms: 800, usage: { input: 10, cache_read: 0, output: 3 }, cost: 0.9, costTurn: 0.594, gatewayEstimate: 0.0119, gatewayEstimateSoFar: 0.0119, keySpend: 0.6749, via: [{ model: 'global.openai.gpt-6-luna', short: 'gpt-6-luna', n: 1 }] });
{ const r = $$('#panes .pane .result').pop();
  assert(/done · 0\.8s · in 10 · cached 0 · out 3 · ≈\$0\.012 this turn · via gpt-6-luna$/.test(r.textContent), 'the estimate at the answering model\'s rates, with ≈');
  assert(/^This turn at list prices for what answered: .*since the gateway puts no price on a streamed response; the session so far ≈\$0\.012 by the same reckoning\. Claude Code\'s own figure, ≈\$0\.594, prices a gateway\'s names as Opus\. Answered through the gateway by global\.openai\.gpt-6-luna, as the gateway reported\. The gateway counts \$0\.675 spent on this token in all/.test(r.title), r.title);
}
// on a gateway whose file names no model, the pill reads "default": there is no name to show, and it is not Claude's
const GW_P = { id: 'p-g', name: 'Our gateway', vendor: 'claude', way: 'gateway', company: false, warn: false, why: '' };
host({ type: 'tabs', tabs: [with_(A, { profile: GW_P, model: '', models: [{ value: '', label: 'default', title: 'The gateway file sets no ANTHROPIC_MODEL' }] }), B], active: 'a' });
assert.strictEqual($('#t-model .lbl') ? $('#t-model .lbl').textContent : $('#t-model').textContent.trim(), 'default');
host({ type: 'tabs', tabs: [with_(A, { profile: GW_P, backend: 'gateway', started: true, via: 'xai/grok-4.6' }), B], active: 'a' });
assert(/Last answered by xai\/grok-4\.6\. /.test($('#t-model').title), 'the model button names what answered last');
host({ type: 'tabs', tabs: [A, B], active: 'a' });

// ---- footer: the tab's profile pill, the list of profiles, and the reading its profile gives (note 230)
const $m = $('#meter'), $mp = $('#m-profile'), $mk = $('#m-mark'), $mu = $('#m-usage');
host({ type: 'meter', meter: null, codex: null });
assert(!shown($m), 'hidden while the host has no reading');
const seg = (text, level, title) => ({ text, level, title });
const METER = { mode: 'subscription', backend: 'subscription', backendLabel: 'sub', backendName: 'subscription (login)', backendWarn: false, level: 'warn', action: 'refresh', fetchedAt: 1790708709271, lines: ['Claude usage, percent remaining', 'row'], text: '1.0h 91% 6.5d 20%', segments: [seg('1.0h 91%', 'ok', '5h session: 91% remaining'), seg('6.5d 20%', 'warn', 'Weekly: 20% remaining')] };
host({ type: 'meter', meter: METER });
assert(shown($m));
// a tab with no profile, and no word from the host why: the pill says it has none, and runs on nothing (R14, R22, R53);
// the reading, as before, is the machine's (the host says why for every tab with none: below)
assert.deepStrictEqual([$mp.textContent, $mp.classList.contains('warn'), $mp.title], ['no profile', false, 'This tab has no profile. Click to pick one.']);
assert.deepStrictEqual([...$mu.children].map((n) => [n.textContent, n.className]), [['1.0h 91%', 'seg ok'], ['6.5d 20%', 'seg warn']], 'each limit keeps its own colour');
assert(/^5h session: 91% remaining\nUpdated .*\. Click for detail and to refresh\.$/.test($mu.children[0].title));
assert(shown($mk) && shown($mp) && shown($('#m-usage')));
const ACME = { id: 'company', name: 'Acme', vendor: 'claude', way: 'gateway', company: true, icon: 'claude' };
const PERSONAL = { id: 'p-1', name: 'claude (personal)', vendor: 'claude', way: 'signIn', company: false, icon: 'claude' };
const ENTERPRISE = { id: 'p-2', name: 'Claude Enterprise', vendor: 'claude', way: 'signIn', company: false, icon: 'claude' };
const CODEX_P = { id: 'p-c', name: 'codex', vendor: 'codex', way: 'chatgpt', company: false, icon: 'codex' };
const PROFILES = [ACME, PERSONAL, ENTERPRISE, CODEX_P];
/** A tab's fields on profile `p`, as toTab gives them: the profile, with its warning, and the company's mark on the company's. */
const onProfile = (p, o) => Object.assign({ profile: Object.assign({ warn: false, why: '' }, p), icon: p.icon || p.vendor }, o);
// the other vendor's models, for each of its profiles (R41): here, the one Codex profile's
const SWP = { kind: 'codex', byProfile: { 'p-c': [{ value: '', label: 'default · GPT-5.6-Sol', efforts: ['high', 'ultra'], defaultEffort: 'ultra' }, { value: 'gpt-6.1-sol', label: 'GPT-6.1-Sol', efforts: ['high', 'ultra'], defaultEffort: 'ultra' }, { value: 'gpt-6.1-terra', label: 'GPT-6.1 Terra', efforts: [], defaultEffort: '' }] } };
const onAcme = (o) => with_(A, onProfile(ACME, Object.assign({ switchTo: SWP }, o)));
const showTabs = (a, b) => host({ type: 'tabs', tabs: [a, b || B], active: a.id, profiles: PROFILES });

// the pill reads the profile's name, ⚠ on a problem; a name is text, cut short by its width, whole in the tooltip (Review Focus 5)
{ const LONG = '<b>x</b>' + 'y'.repeat(200);
  showTabs(with_(A, onProfile(Object.assign({}, PERSONAL, { name: LONG }))));
  assert($mp.textContent.startsWith('<b>x</b>'), 'the name as the text it is');
  assert.deepStrictEqual([$mp.querySelector('b'), $mp.querySelector('.n').textContent], [null, LONG], 'never markup, and all of it there for the width to cut');
  assert($mp.title.startsWith(LONG + ', Claude sign-in.'), 'the whole name, and its way, in the tooltip: ' + $mp.title);
  const css = [...d.querySelectorAll('style')].map((x) => x.textContent).join('\n');
  assert(/#m-profile \.n \{[^}]*max-width: 16ch;[^}]*text-overflow: ellipsis;/.test(css), 'cut at 16 characters\' width (the build ruling)');
  showTabs(with_(A, onProfile(PERSONAL)));
  assert.deepStrictEqual([$mp.textContent, $mp.classList.contains('warn'), $mp.title], ['claude (personal)', false, 'claude (personal), Claude sign-in. Click for the profiles.']);
  showTabs(with_(A, onProfile(Object.assign({}, PERSONAL, { warn: true, why: 'Signed out.' }))));
  assert.deepStrictEqual([$mp.textContent, $mp.classList.contains('warn'), $mp.title], ['claude (personal) ⚠', true, 'claude (personal), Claude sign-in. Signed out. Click for the profiles.'], 'a problem: ⚠, and what it is'); }
// the list has every profile, ticks the tab's, Add last
showTabs(onAcme());
$mp.click();
assert.deepStrictEqual([$mp.getAttribute('aria-expanded'), menuItems().map((i) => i.label)], ['true', ['Acme', 'claude (personal)', 'Claude Enterprise', 'codex', '＋ Add a profile…']]);
assert.deepStrictEqual(menuItems().filter((i) => i.on).map((i) => i.label), ['Acme'], 'the tab\'s, ticked');
assert.deepStrictEqual(menuItems().map((i) => i.hint), ['AI gateway', 'Claude sign-in', 'Claude sign-in', 'ChatGPT sign-in', ''], 'each with its way, in grey');
assert.deepStrictEqual($$('#menu .it').map((n) => (n.querySelector('.mk .k') || {}).className || ''), ['k glyph m-claude', 'k glyph m-claude', 'k glyph m-claude', 'k glyph m-codex', ''], 'each with its mark');
// a same-vendor pick posts setProfile; it has no submenu, and applies after a turn that runs
assert.deepStrictEqual(menuItems().map((i) => i.n.getAttribute('aria-haspopup')), [null, null, null, 'menu', null], 'only the other vendor\'s profile opens a submenu');
pickItem('claude (personal)');
assert.deepStrictEqual([out.pop(), $('#menu'), $mp.getAttribute('aria-expanded')], [{ type: 'setProfile', sid: 'a', id: 'p-1' }, null, 'false'], 'the pick, and the list closes');
// the other vendor's profile opens its models; its name posts switchVendor with the profile
$mp.click();
{ const cx = menuItems().find((i) => i.label === 'codex').n;
  cx.dispatchEvent(new window.MouseEvent('mouseenter'));
  assert.deepStrictEqual(submenuItems().map((i) => i.label), ['default · GPT-5.6-Sol', 'GPT-6.1-Sol', 'GPT-6.1 Terra'], 'hover opens the models that profile runs');
  assert.deepStrictEqual(submenuItems().map((i) => i.n.querySelector('.hint').textContent), ['', 'gpt-6.1-sol', 'gpt-6.1-terra'], 'each with its model id');
  menuItems()[1].n.dispatchEvent(new window.MouseEvent('mouseenter')); assert.strictEqual($('#submenu'), null, 'another profile closes them');
  pickItem('codex'); }
assert.deepStrictEqual(out.pop(), { type: 'switchVendor', sid: 'a', kind: 'codex', model: null, effort: null, profile: 'p-c' }, 'the name itself: the model last used on it (R37)');
const openCodex = () => { $mp.click(); const cx = menuItems().find((i) => i.label === 'codex').n; cx.dispatchEvent(new window.MouseEvent('mouseenter')); return cx; };
openCodex(); submenuItems().find((i) => i.label === 'GPT-6.1-Sol').n.click();
assert.deepStrictEqual([out.pop(), $('#menu'), $('#submenu')], [{ type: 'switchVendor', sid: 'a', kind: 'codex', model: 'gpt-6.1-sol', effort: '', profile: 'p-c' }, null, null], 'a model: its default effort, and everything closes');
openCodex(); submenuItems()[0].n.click();
assert.deepStrictEqual(out.pop(), { type: 'switchVendor', sid: 'a', kind: 'codex', model: '', effort: '', profile: 'p-c' }, '"default": the vendor\'s default (R37)');
openCodex(); submenuItems().find((i) => i.label === 'GPT-6.1-Sol').n.dispatchEvent(new window.MouseEvent('mouseenter'));
{ const efforts = $$('#submenu2 .it').map((n) => n.querySelector('.l').textContent);
  assert.deepStrictEqual(efforts, ['High', 'Ultra'], 'hover on a model opens its efforts');
  assert.deepStrictEqual($$('#submenu2 .it').map((n) => [n.getAttribute('role'), n.getAttribute('aria-checked'), n.getAttribute('aria-haspopup')]), [['menuitem', null, null], ['menuitem', null, null]], 'plain rows: no tab\'s effort to tick here, and nothing under them');
  assert(/its default, Ultra/.test($('#submenu2 .note').textContent));
  submenuItems().find((i) => i.label === 'GPT-6.1 Terra').n.dispatchEvent(new window.MouseEvent('mouseenter')); assert.strictEqual($('#submenu2'), null, 'a model with no effort control closes them');
  submenuItems().find((i) => i.label === 'GPT-6.1-Sol').n.dispatchEvent(new window.MouseEvent('mouseenter'));
  $$('#submenu2 .it').find((n) => n.querySelector('.l').textContent === 'Ultra').click(); }
assert.deepStrictEqual([out.pop(), $('#menu'), $('#submenu'), $('#submenu2')], [{ type: 'switchVendor', sid: 'a', kind: 'codex', model: 'gpt-6.1-sol', effort: 'ultra', profile: 'p-c' }, null, null, null], 'an effort pins that level');
// keyboard: Right opens the models, Right again a model's efforts, Left goes back a level at a time, Escape too
$mp.click();
{ const cx = menuItems().find((i) => i.label === 'codex').n; cx.focus(); key(cx, 'ArrowRight');
  assert.strictEqual(d.activeElement.querySelector('.l').textContent, 'default · GPT-5.6-Sol'); key(d.activeElement, 'ArrowDown');
  assert.strictEqual(d.activeElement.querySelector('.l').textContent, 'GPT-6.1-Sol'); const sol = d.activeElement; key(sol, 'ArrowRight');
  assert.deepStrictEqual([d.activeElement.closest('.pop').id, d.activeElement.querySelector('.l').textContent], ['submenu2', 'High']);
  key(d.activeElement, 'ArrowLeft'); assert.deepStrictEqual([$('#submenu2'), d.activeElement], [null, sol], 'Left: back to the model');
  key(sol, 'ArrowLeft'); assert.deepStrictEqual([$('#submenu'), d.activeElement], [null, cx], 'and to the profile');
  key(cx, 'ArrowRight'); key(d.activeElement, 'ArrowDown'); key(d.activeElement, 'ArrowRight'); key(d, 'Escape');
  assert.deepStrictEqual([!!$('#menu'), !!$('#submenu'), $('#submenu2'), d.activeElement.querySelector('.l').textContent], [true, true, null, 'GPT-6.1-Sol'], 'Escape closes the innermost first');
  key(d, 'Escape'); key(d, 'Escape'); assert.deepStrictEqual([$('#menu'), d.activeElement], [null, $mp], 'then the rest, back to the pill'); }
// while a turn runs the other vendor's profiles are disabled; the tab's own vendor's still apply, after the turn
showTabs(onAcme({ busy: true }));
$mp.click();
assert.deepStrictEqual(menuItems().map((i) => [i.label, i.dis]), [['Acme', false], ['claude (personal)', false], ['Claude Enterprise', false], ['codex', true], ['＋ Add a profile…', false]]);
{ const cx = menuItems()[3];
  assert.deepStrictEqual([cx.n.getAttribute('aria-disabled'), /^Once this turn has ended\.$/.test(cx.desc)], ['true', true], 'disabled for assistive technology too, and says until when');
  cx.n.dispatchEvent(new window.MouseEvent('mouseenter')); assert.strictEqual($('#submenu'), null, 'no models while it is');
  const n = out.length; cx.n.click(); assert.strictEqual(out.length, n, 'and no pick'); }
if (!$('#menu')) $mp.click();
pickItem('Claude Enterprise'); assert.deepStrictEqual(out.pop(), { type: 'setProfile', sid: 'a', id: 'p-2' });
showTabs(onAcme());
// the mark is a picture, not a control (Sean, 2026-12-05: "make the icon not clickable"): no role, not in the tab order,
// no tooltip, no pointer; a click or a key opens nothing. The pill has the list.
assert.deepStrictEqual(['role', 'tabindex', 'aria-haspopup', 'aria-expanded', 'aria-label', 'title'].map((a) => $mk.getAttribute(a)), [null, null, null, null, null, null]);
{ const css = [...d.querySelectorAll('style')].map((x) => x.textContent).join('\n');
  assert(!/#m-mark[^{]*\{[^}]*cursor/.test(css) && !/#m-mark:hover/.test(css), 'no pointer, and nothing on hover'); }
$mk.click(); assert.strictEqual($('#menu'), null, 'a click opens nothing');
key($mk, 'Enter'); key($mk, ' '); assert.strictEqual($('#menu'), null, 'nor a key');
// Add a profile… posts addProfile
$mp.click(); pickItem('＋ Add a profile…'); assert.deepStrictEqual([out.pop(), $('#menu')], [{ type: 'addProfile', sid: 'a' }, null]);
// openProfiles opens the list: the host's word when a message waits for a profile to be picked (R15)
d.hasFocus = () => true; host({ type: 'openProfiles', sid: 'b' }); assert.strictEqual($('#menu'), null, 'not for a tab this page isn\'t showing');
host({ type: 'openProfiles', sid: 'a' });
assert.deepStrictEqual([menuItems().map((i) => i.label).length, $mp.getAttribute('aria-expanded')], [5, 'true'], 'the list, on the pill');
assert.strictEqual(d.activeElement.querySelector('.l').textContent, '＋ Add a profile…', 'open on Add (design 230, R53)');
key(d.activeElement, 'ArrowUp'); assert.strictEqual(d.activeElement.querySelector('.l').textContent, 'codex', 'the profiles above it, a key away');
host({ type: 'openProfiles', sid: 'a' }); assert(!!$('#menu'), 'asked again, it stays open');
$mp.click(); assert.strictEqual($('#menu'), null);
$('#t-model').click(); assert.deepStrictEqual([!!$('#menu'), !!$('#menu .it.add')], [true, false]);
host({ type: 'openProfiles', sid: 'a' }); assert.strictEqual(d.activeElement, $('#menu .it.add'), 'in the place of another list'); delete d.hasFocus;
$mp.click(); assert.strictEqual($('#menu'), null);
// the list is a vendor list, its rows roomier; the other vendor's profile opens its models under "Continue on Codex", by
// hover or by its ›, which takes the focus there; a scroll closes what opened beside the part that scrolled
showTabs(onAcme());
$mp.click();
assert.deepStrictEqual(['profiles', 'vendor'].map((c) => $('#menu').classList.contains(c)), [true, true], 'a vendor list');
{ const cx = menuItems().find((i) => i.label === 'codex').n;
  cx.querySelector('.chev').click();
  assert.deepStrictEqual([$('#submenu .h').textContent, d.activeElement.closest('.pop').id, d.activeElement.querySelector('.l').textContent, !!$('#menu')], ['Continue on Codex', 'submenu', 'default · GPT-5.6-Sol', true], '› opens the models, at the first, the list still open');
  submenuItems().find((i) => i.label === 'GPT-6.1-Sol').n.dispatchEvent(new window.MouseEvent('mouseenter')); assert(!!$('#submenu2'));
  $('#submenu').dispatchEvent(new window.Event('scroll'));
  assert.deepStrictEqual([!!$('#submenu'), $('#submenu2')], [true, null], 'the models scrolled: a model\'s efforts close');
  $('#menu').dispatchEvent(new window.Event('scroll'));
  assert.deepStrictEqual([!!$('#menu'), $('#submenu')], [true, null], 'the list scrolled: its models close'); }
$mp.click(); assert.strictEqual($('#menu'), null);
// a profile's models are asked for as its submenu opens (R45): until the host has them, "default" alone; drawn as they
// come, with no second ask for that; asked for again at the next open, what is there shown meanwhile
showTabs(onAcme({ switchTo: { kind: 'codex', byProfile: {} } }));
{ const n0 = out.length; openCodex();
  assert.deepStrictEqual([out.slice(n0), submenuItems().map((i) => i.label)], [[{ type: 'profileModels', sid: 'a', id: 'p-c' }], ['default']], 'asked for; "default" alone meanwhile');
  showTabs(onAcme());   // the host's tabs, with the list now
  assert.deepStrictEqual([submenuItems().map((i) => i.label), out.length], [['default · GPT-5.6-Sol', 'GPT-6.1-Sol', 'GPT-6.1 Terra'], n0 + 1], 'drawn as they come, and not asked for again');
  $mp.click();
  const n1 = out.length; openCodex();
  assert.deepStrictEqual([out.slice(n1), submenuItems().length], [[{ type: 'profileModels', sid: 'a', id: 'p-c' }], 3], 'asked for at each open');
  $mp.click(); }
// an open list follows the profiles: one gone or added in another window is drawn at once, the focus kept in it; the
// tick follows the tab's profile; a tabs message that changes neither leaves it as it is
showTabs(onAcme());
$mp.focus(); key($mp, 'Enter');
{ const NOW = [ACME, PERSONAL, CODEX_P, { id: 'p-9', name: 'Night shift', vendor: 'claude', way: 'apiKey', company: false }];
  host({ type: 'tabs', tabs: [onAcme(), B], active: 'a', profiles: NOW });
  assert.deepStrictEqual([menuItems().map((i) => i.label), !!d.activeElement.closest('#menu')], [['Acme', 'claude (personal)', 'codex', 'Night shift', '＋ Add a profile…'], true], 'drawn again: Claude Enterprise gone, Night shift there; the focus still in it');
  host({ type: 'tabs', tabs: [with_(A, onProfile(PERSONAL, { switchTo: SWP })), B], active: 'a', profiles: NOW });
  assert.deepStrictEqual(menuItems().filter((i) => i.on).map((i) => i.label), ['claude (personal)'], 'the tick follows the tab\'s profile');
  menuItems().find((i) => i.label === 'codex').n.dispatchEvent(new window.MouseEvent('mouseenter'));
  host({ type: 'tabs', tabs: [with_(A, onProfile(PERSONAL, { switchTo: SWP, title: 'renamed' })), B], active: 'a', profiles: NOW });
  assert(!!$('#submenu'), 'a tabs message that changes neither: left as it is, its models open'); }
$mp.click(); assert.strictEqual($('#menu'), null);
// a tab with no profile it can run on says which (R15, R20, R21): none picked yet, "no profile", not flagged (R53); the
// rest, ⚠. Its messages wait, the host's words why are the tooltip, and the reading is not the machine's
{ const NONE = { why: 'none', text: 'This tab has no profile: its messages wait for one. Click to pick one, or add one.' };
  showTabs(with_(A, { profile: null, missing: NONE }));
  assert.deepStrictEqual([$mp.textContent, $mp.classList.contains('warn'), $mp.title, $mk.hasAttribute('title')], ['no profile', false, NONE.text, false]);
  assert.deepStrictEqual([[...$mu.children].map((n) => n.textContent), $mu.title], [['—'], NONE.text], 'no reading of the machine\'s');
  $('#m-usage').click(); assert.deepStrictEqual(puRows()[0], ['Profile', 'none']); $('#m-usage').click(); }
{ const GONE = { why: 'gone', text: 'This tab\'s profile is gone: its messages wait for another. Click to pick one.' };
  const UNREAD = { why: 'unreadable', text: 'This tab\'s profile can\'t be found: profiles.json could not be read: /home/me/.config/agentic-works/profiles.json. Its messages wait until the file is fixed.' };
  const WAIT = { why: 'waiting', way: 'gateway', text: 'This tab is on AI gateway, whose profile can\'t be set up: profiles.json could not be read: /home/me/.config/agentic-works/profiles.json. Its messages wait until the profiles file is fixed.' };
  const lost = (x) => showTabs(with_(A, { profile: null, missing: x }));
  lost(GONE);
  assert.deepStrictEqual([$mp.textContent, $mp.classList.contains('warn'), $mp.title, $mk.hasAttribute('title')], ['profile gone ⚠', true, GONE.text, false]);
  assert.deepStrictEqual([[...$mu.children].map((n) => n.textContent), $mu.title], [['—'], GONE.text], 'no reading of the machine\'s');
  $('#m-usage').click(); assert.deepStrictEqual(puRows()[0], ['Profile', 'gone']); $('#m-usage').click();
  lost(UNREAD); assert.deepStrictEqual([$mp.textContent, $mp.title], ['profiles unreadable ⚠', UNREAD.text]);
  $('#m-usage').click(); assert.deepStrictEqual(puRows()[0], ['Profile', 'not found: the profiles file can\'t be read']); $('#m-usage').click();
  lost(WAIT); assert.deepStrictEqual([$mp.textContent, $mp.title], ['AI gateway ⚠', WAIT.text], 'the way it waits on');
  $('#m-usage').click(); assert.deepStrictEqual(puRows()[0], ['Profile', 'AI gateway, waiting to be set up']); $('#m-usage').click();
  lost({ why: '<i>x</i>', way: '<b>y</b>', text: '<img src=x onerror=alert(1)>' });
  assert.deepStrictEqual([$mp.querySelector('i,b,img'), $mp.textContent, $mp.title], [null, 'profile missing ⚠', '<img src=x onerror=alert(1)>'], 'what the host says is text'); }
// a long unbroken name is cut in the list's rows, whole in each row's tooltip, and wraps in the usage panel's Profile cell
{ const css = [...d.querySelectorAll('style')].map((x) => x.textContent).join('\n'), LONG = 'z'.repeat(200);
  assert(/\.pop\.profiles \.it \.l \{[^}]*overflow: hidden;[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap;/.test(css), 'cut in the list');
  assert(/\.pu table:not\(\.lim\) td \{[^}]*white-space: normal;[^}]*overflow-wrap: anywhere;/.test(css), 'wrapped in the usage panel\'s Profile cell, not in its tables of figures');
  host({ type: 'tabs', tabs: [onAcme(), B], active: 'a', profiles: [ACME, Object.assign({}, PERSONAL, { name: LONG }), CODEX_P] });
  $mp.click(); assert.deepStrictEqual([menuItems()[1].label, menuItems()[1].n.title], [LONG, LONG], 'all of it there for the width to cut, and in the tooltip'); $mp.click(); }
// a profile renamed in its row (Sean, 2026-12-05: "isn't it better to have the edit button after the names? and will it
// show the editor in place?"): a ✎ right after each name but the company's, shown on hover or with the row focused; it, or
// F2 on the row, makes the name a field in the row, the list open. Enter saves, Escape puts the name back, a click outside
// closes the list and keeps it; as it is typed, a name that can't be used says why under it, as the host would say it
{ const css = [...d.querySelectorAll('style')].map((x) => x.textContent).join('\n'), PR = require('../src/profiles');
  const row = (label) => { const it = menuItems().find((i) => i.label === label); assert(it, 'a row ' + label); return it.n; };
  const field = () => $('#menu .it.editing input'), editing = () => field().closest('.it');
  const line = (n) => (n.querySelector(':scope > .d') || {}).textContent || '';
  const typeIn = (v) => { field().value = v; field().dispatchEvent(new window.Event('input', { bubbles: true })); };
  const HINT = 'Enter saves · Escape cancels';
  showTabs(onAcme()); $mp.click();
  assert.deepStrictEqual($$('#menu > .it').map((n) => !!n.querySelector('.ren')), [false, true, true, true, false], 'every profile\'s but the company\'s; not Add\'s');
  { const r = row('claude (personal)'), b = r.querySelector('.ren');
    assert.deepStrictEqual([[...r.querySelector('.nm').children].map((c) => c.className), b.tagName, b.textContent, b.title, b.tabIndex, b.getAttribute('aria-hidden'), r.getAttribute('aria-keyshortcuts')],
      [['l', 'ren'], 'BUTTON', '✎', 'Rename this profile (F2)', -1, 'true', 'F2 Alt+ArrowUp Alt+ArrowDown'], 'right after the name, in its box; F2 for the keyboard (and the keys that move it: below)'); }
  assert(/\.pop\.profiles \.it \.ren \{[^}]*visibility: hidden;/.test(css) && /\.pop\.profiles \.it:hover \.ren, \.pop\.profiles \.it:focus \.ren \{[^}]*visibility: visible;/.test(css), 'shown on hover, or with its row focused');
  assert(/\.pop\.profiles \.it \.nm \{[^}]*min-width: 0;/.test(css) && /\.pop\.profiles \.it \.ren \{[^}]*flex: none;/.test(css), 'a long name cut, its ✎ kept');
  row('codex').dispatchEvent(new window.MouseEvent('mouseenter')); assert.deepStrictEqual([!!$('#submenu'), $$('#submenu .ren').length], [true, 0], 'none on a model');
  // ✎: a field in the row, the whole name selected, what the keys do under it; the list open, nothing posted
  const n0 = out.length;
  row('claude (personal)').querySelector('.ren').click();
  assert.deepStrictEqual([!!$('#menu'), $('#submenu'), out.length, field().value, [field().selectionStart, field().selectionEnd], d.activeElement === field(), field().getAttribute('aria-label'), line(editing())],
    [true, null, n0, 'claude (personal)', [0, 17], true, 'New name for claude (personal)', HINT], 'the models it had open beside another row closed');
  // its keys are the field's: space and the arrows neither pick the row nor move; a click in it or its row picks nothing
  for (const k of [' ', 'ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft']) key(field(), k);
  assert.deepStrictEqual([!!$('#menu'), out.length, d.activeElement === field()], [true, n0, true], 'space and the arrows stay in it');
  field().click(); row('claude (personal)').click(); row('claude (personal)').querySelector('.mk').click();
  assert.deepStrictEqual([!!$('#menu'), out.length, !!field()], [true, n0, true], 'a click in it, or in its row: not picked, still a field');
  key(field(), 'Escape');
  { const r = row('claude (personal)');
    assert.deepStrictEqual([!!$('#menu'), field(), r.querySelector('.l').textContent, line(r), d.activeElement, out.length], [true, null, 'claude (personal)', '', r, n0], 'Escape: the name back, the list open, the focus on its row'); }
  // F2 on a row does as its ✎
  { const r = row('Claude Enterprise'); r.focus(); key(r, 'F2');
    assert.deepStrictEqual([field() && field().value, d.activeElement === field(), editing()], ['Claude Enterprise', true, r]); }
  // as it is typed: why a name can't be used, or how to save; the page's rules are the host's (P.nameError)
  { const LIST = { profiles: PROFILES }, seen = new Set();
    for (const v of ['Claude Enterprise', 'claude enterprise ', 'CLAUDE (personal)', ' acme', 'codex', '', '   ', 'Night shift', 'x'.repeat(200), 'x'.repeat(201), '😀'.repeat(200), '😀'.repeat(201), '<b>x</b>']) {
      typeIn(v);
      const why = PR.nameError(LIST, v, 'p-2'); if (why) seen.add(why.replace(/^".*"/, '"…"'));
      assert.deepStrictEqual([line(editing()), editing().querySelector(':scope > .d').classList.contains('err'), field().getAttribute('aria-invalid')], [why || HINT, !!why, String(!!why)], 'as the host says it: ' + JSON.stringify(v));
    }
    assert.deepStrictEqual([...seen].sort(), ['"…" is taken.', 'A profile needs a name.', 'A profile\'s name can be at most 200 characters.'], 'every reason the host gives'); }
  // Enter: nothing until the name can be used; then the name, trimmed, to the host, and in the row at once; the list open,
  // the focus on its row, the tab where it was
  typeIn('codex'); key(field(), 'Enter');
  assert.deepStrictEqual([out.length, !!field(), line(editing())], [n0, true, '"codex" is taken.'], 'Enter does nothing until it is fixed');
  typeIn('  Work '); key(field(), 'Enter');
  { const r = row('Work');
    assert.deepStrictEqual([out.slice(n0), !!$('#menu'), field(), r.title, line(r), d.activeElement], [[{ type: 'renameProfile', id: 'p-2', name: 'Work' }], true, null, 'Work', '', r]); }
  // the host's tabs, with the name: the list drawn again, the focus kept on its row
  const RENAMED = [ACME, PERSONAL, Object.assign({}, ENTERPRISE, { name: 'Work' }), CODEX_P];
  host({ type: 'tabs', tabs: [onAcme(), B], active: 'a', profiles: RENAMED }); host({ type: 'profileRenamed', id: 'p-2', error: '' });
  assert.deepStrictEqual([menuItems().map((i) => i.label), d.activeElement.querySelector('.l').textContent, line(row('Work'))], [['Acme', 'claude (personal)', 'Work', 'codex', '＋ Add a profile…'], 'Work', '']);
  // its name as it was: nothing to save
  { const n1 = out.length; key(row('Work'), 'F2'); typeIn('Work '); key(field(), 'Enter');
    assert.deepStrictEqual([out.length, field(), row('Work').querySelector('.l').textContent], [n1, null, 'Work']); }
  // not saved (the host says why): the old name back, and why in its row, as text
  { key(row('Work'), 'F2'); typeIn('Lab'); key(field(), 'Enter');
    assert.deepStrictEqual([out.pop(), row('Lab').title], [{ type: 'renameProfile', id: 'p-2', name: 'Lab' }, 'Lab']);
    const WHY = 'The name could not be saved: profiles.json could not be read: /home/me/.config/agentic-works/profiles.json.';
    host({ type: 'profileRenamed', id: 'p-2', error: WHY });
    const r = row('Work');
    assert.deepStrictEqual([r.title, line(r), r.querySelector(':scope > .d').classList.contains('err'), d.activeElement], ['Work', WHY, true, r]);
    host({ type: 'profileRenamed', id: 'p-2', error: '<img src=x onerror=alert(1)>' });
    assert.deepStrictEqual([r.querySelector('img'), line(r)], [null, '<img src=x onerror=alert(1)>']); }
  // a tabs message as a name is typed (a turn starts, say): the list is not drawn over it, but once it is done
  { key(row('Work'), 'F2'); typeIn('Half typed');
    host({ type: 'tabs', tabs: [onAcme({ busy: true }), B], active: 'a', profiles: RENAMED });
    assert.deepStrictEqual([field() && field().value, d.activeElement === field(), menuItems().find((i) => i.label === 'codex').dis], ['Half typed', true, false], 'not drawn over it');
    key(field(), 'Escape');
    assert.deepStrictEqual([menuItems().map((i) => [i.label, i.dis]), d.activeElement.querySelector('.l').textContent], [[['Acme', false], ['claude (personal)', false], ['Work', false], ['codex', true], ['＋ Add a profile…', false]], 'Work'], 'drawn once it is done, the focus kept on its row'); }
  // a row a turn disables is renamed all the same (it switches nothing): the arrows reach it and its ✎ takes the pointer,
  // though it is still not picked, nor its models opened
  { const cx = row('codex'), n2 = out.length;
    assert.deepStrictEqual([cx.tabIndex, !!cx.querySelector('.ren'), line(cx)], [0, true, 'Once this turn has ended.']);
    assert(/\.pop\.profiles \.it\.dis \{[^}]*pointer-events: auto;/.test(css), 'the pointer reaches it');
    key(row('Work'), 'ArrowDown'); assert.strictEqual(d.activeElement, cx, 'the arrows reach it');
    key(cx, 'Enter'); key(cx, 'ArrowRight'); cx.click();
    assert.deepStrictEqual([!!$('#menu'), $('#submenu'), out.length], [true, null, n2], 'not picked, nor its models opened');
    key(cx, 'F2'); assert.deepStrictEqual([field().value, line(cx)], ['codex', HINT]);
    key(field(), 'Escape'); assert.strictEqual(line(row('codex')), 'Once this turn has ended.', 'its own line back'); }
  // one at a time: another's ✎ puts the first back
  key(row('claude (personal)'), 'F2'); typeIn('A');
  row('Work').querySelector('.ren').click();
  assert.deepStrictEqual([$$('#menu .it.editing').length, field().value, row('claude (personal)').querySelector('.l').textContent, line(row('claude (personal)'))], [1, 'Work', 'claude (personal)', '']);
  // a click outside: the list closes, nothing saved
  { typeIn('Gone'); const n3 = out.length; d.body.click();
    assert.deepStrictEqual([$('#menu'), out.length], [null, n3]);
    $mp.click(); assert.deepStrictEqual([row('Work').querySelector('.l').textContent, field()], ['Work', null], 'the name as it was'); }
  // F2 on the company's row (its file names it) or on Add: nothing
  { const co = row('Acme'), add = row('＋ Add a profile…'); key(co, 'F2'); key(add, 'F2');
    assert.deepStrictEqual([field(), co.getAttribute('aria-keyshortcuts'), add.hasAttribute('aria-keyshortcuts')], [null, 'Alt+ArrowUp Alt+ArrowDown', false], 'no F2 on them (the company\'s moves, though)'); }
  // another row picked as a name is typed: picked, as ever, and the name not saved
  $mp.click(); assert.strictEqual($('#menu'), null);
  showTabs(onAcme()); $mp.click(); key(row('Claude Enterprise'), 'F2'); typeIn('Typed'); const n4 = out.length; row('claude (personal)').click();
  assert.deepStrictEqual([out.slice(n4), $('#menu')], [[{ type: 'setProfile', sid: 'a', id: 'p-1' }], null]); }
// the order is the user's (Sean, 2026-12-05: "how can we change orders of the profile from the composer", "company profile
// movable too"): a row dragged up or down, the company's too, lands where a line shows it will, the list open; a press that
// doesn't move is a click, which picks, as ever. Alt+↑/↓ move the focused row one place. Add stays last. The list shows
// the new order at once and sends the move; the host's tabs bring it everywhere, and a move it could not save comes back,
// why in the row
{ const css = [...d.querySelectorAll('style')].map((x) => x.textContent).join('\n');
  const row = (label) => { const it = menuItems().find((i) => i.label === label); assert(it, 'a row ' + label); return it.n; };
  const labels = () => menuItems().map((i) => i.label), line = (n) => (n.querySelector(':scope > .d') || {}).textContent || '';
  // jsdom lays nothing out: each row 24px high, from 100px down, in the order they are now
  const lay = () => $$('#menu > .it').forEach((n, i) => { n.getBoundingClientRect = () => ({ top: 100 + 24 * i, bottom: 124 + 24 * i, height: 24, left: 0, right: 240, width: 240, x: 0, y: 100 + 24 * i }); });
  const mid = (label) => { lay(); return row(label).getBoundingClientRect().top + 12; };
  const ptr = (n, type, y) => n.dispatchEvent(new window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: 60, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
  const marks = () => $$('#menu > .it').map((n) => (n.classList.contains('dragging') ? 'dragged' : n.classList.contains('drop-before') ? 'line above' : n.classList.contains('drop-after') ? 'line below' : ''));
  // a drag: pressed in the middle of a row, moved to y (look: what to check there), let go there; then the click the browser
  // sends after it, on the row pressed
  const drag = (label, y, look) => { const n = row(label); ptr(n, 'pointerdown', mid(label)); ptr(n, 'pointermove', y); if (look) look(); ptr(n, 'pointerup', y); n.click(); return n; };
  let now = PROFILES;   // the host's list
  const tabsNow = (o, list) => { if (list) now = list; host({ type: 'tabs', tabs: [onAcme(o), B], active: 'a', profiles: now }); };
  tabsNow({}, PROFILES); $mp.click();
  assert.deepStrictEqual(labels(), ['Acme', 'claude (personal)', 'Claude Enterprise', 'codex', '＋ Add a profile…']);
  assert(/\.pop\.profiles \.it\.drop-before \{[^}]*box-shadow:[^}]*--vscode-list-dropBetweenBackground/.test(css) && /\.pop\.profiles \.it\.drop-after \{[^}]*box-shadow:/.test(css), 'the line, in the colour VS Code\'s lists draw it');
  // dragged above the company's: the line above it as the row goes; let go, the row there at once, the move sent; the
  // list open, the click after the drag no pick, the focus on the row
  { const n0 = out.length;
    const n = drag('Claude Enterprise', 104, () => assert.deepStrictEqual([marks(), out.length, !!$('#menu')], [['line above', '', 'dragged', '', ''], n0, true], 'the line where it will go, the row dragged marked; nothing sent yet'));
    assert.deepStrictEqual([labels(), out.slice(n0), !!$('#menu'), marks(), d.activeElement === n], [['Claude Enterprise', 'Acme', 'claude (personal)', 'codex', '＋ Add a profile…'], [{ type: 'moveProfile', id: 'p-2', before: 'company' }], true, ['', '', '', '', ''], true]); }
  // the host's tabs from before it had the move (a turn's, say): the list is not drawn back; its own, with the order, and
  // its answer: drawn so, the focus kept on the row moved
  tabsNow({ busy: true });
  assert.deepStrictEqual([labels(), row('codex').classList.contains('dis')], [['Claude Enterprise', 'Acme', 'claude (personal)', 'codex', '＋ Add a profile…'], false], 'not drawn back, nor for its turn yet');
  tabsNow({}, [ENTERPRISE, ACME, PERSONAL, CODEX_P]); host({ type: 'profileMoved', id: 'p-2', error: '' });
  assert.deepStrictEqual([labels(), d.activeElement.querySelector('.l').textContent], [['Claude Enterprise', 'Acme', 'claude (personal)', 'codex', '＋ Add a profile…'], 'Claude Enterprise']);
  // a press that moves less than 4px is a click: the row picked, the list closed
  { const n0 = out.length, n = row('claude (personal)'), y = mid('claude (personal)');
    ptr(n, 'pointerdown', y); ptr(n, 'pointermove', y + 3); ptr(n, 'pointerup', y + 3); n.click();
    assert.deepStrictEqual([out.slice(n0), $('#menu')], [[{ type: 'setProfile', sid: 'a', id: 'p-1' }], null]); }
  $mp.click();
  // let go where it was (above or below its own middle): no line, nothing sent, nothing picked
  { const n0 = out.length;
    for (const y of [mid('codex') - 6, mid('codex') + 6]) drag('codex', y, () => assert.deepStrictEqual(marks(), ['', '', '', 'dragged', ''], 'no line where it is'));
    assert.deepStrictEqual([out.length, !!$('#menu'), labels()], [n0, true, ['Claude Enterprise', 'Acme', 'claude (personal)', 'codex', '＋ Add a profile…']]);
    // what the host sent as it was dragged: drawn once it is let go
    const cx = row('codex'); ptr(cx, 'pointerdown', mid('codex')); ptr(cx, 'pointermove', mid('codex') - 6);
    tabsNow({ busy: true }); assert.strictEqual(row('codex'), cx, 'not drawn over the drag');
    ptr(cx, 'pointerup', mid('codex') - 6); row('codex').click();   // the click the browser sends, on the row there now
    assert.deepStrictEqual([row('codex').classList.contains('dis'), out.length, !!$('#menu')], [true, n0, true], 'drawn once let go');
    tabsNow({}); }
  // the company's, dragged below Add: last of the profiles, Add after it; the line under the last profile
  { const n0 = out.length;
    drag('Acme', 290, () => assert.deepStrictEqual(marks(), ['', 'dragged', '', 'line below', '']));
    assert.deepStrictEqual([labels(), out.slice(n0)], [['Claude Enterprise', 'claude (personal)', 'codex', 'Acme', '＋ Add a profile…'], [{ type: 'moveProfile', id: 'company', before: null }]]); }
  tabsNow({}, [ENTERPRISE, PERSONAL, CODEX_P, ACME]); host({ type: 'profileMoved', id: 'company', error: '' });
  // a profile's models: closed as its row is dragged, and not opened by the pointer going over it meanwhile; Escape stops
  // the drag, the row where it was and the list open, and the click after it picks nothing
  { const cx = row('codex');
    cx.dispatchEvent(new window.MouseEvent('mouseenter')); assert(!!$('#submenu'));
    const n0 = out.length;   // (after its models were asked for)
    ptr(cx, 'pointerdown', mid('codex')); ptr(cx, 'pointermove', 104);
    assert.strictEqual($('#submenu'), null, 'closed as the drag starts');
    cx.dispatchEvent(new window.MouseEvent('mouseenter')); assert.strictEqual($('#submenu'), null, 'not opened meanwhile');
    key(cx, 'Escape');
    assert.deepStrictEqual([!!$('#menu'), marks()], [true, ['', '', '', '', '']], 'Escape: the drag stops, the list open');
    ptr(cx, 'pointerup', 104); cx.click();
    assert.deepStrictEqual([out.length, !!$('#menu'), labels()], [n0, true, ['Claude Enterprise', 'claude (personal)', 'codex', 'Acme', '＋ Add a profile…']]); }
  // Alt+↑/↓: the focused row one place up or down, the focus on it; not past the first, nor below the last profile; the
  // arrows alone still move the focus; nothing on Add
  { const n = row('claude (personal)'), n0 = out.length; n.focus();
    key(n, 'ArrowUp', { altKey: true });
    assert.deepStrictEqual([labels(), out.slice(n0), d.activeElement === n], [['claude (personal)', 'Claude Enterprise', 'codex', 'Acme', '＋ Add a profile…'], [{ type: 'moveProfile', id: 'p-1', before: 'p-2' }], true]);
    key(n, 'ArrowUp', { altKey: true }); assert.strictEqual(out.length, n0 + 1, 'first already: nothing');
    key(n, 'ArrowDown', { altKey: true }); key(n, 'ArrowDown', { altKey: true });
    assert.deepStrictEqual([labels(), out.slice(n0 + 1), d.activeElement === n], [['Claude Enterprise', 'codex', 'claude (personal)', 'Acme', '＋ Add a profile…'], [{ type: 'moveProfile', id: 'p-1', before: 'p-c' }, { type: 'moveProfile', id: 'p-1', before: 'company' }], true]);
    key(n, 'ArrowDown', { altKey: true });
    assert.deepStrictEqual([labels(), out[out.length - 1]], [['Claude Enterprise', 'codex', 'Acme', 'claude (personal)', '＋ Add a profile…'], { type: 'moveProfile', id: 'p-1', before: null }]);
    key(n, 'ArrowDown', { altKey: true }); assert.deepStrictEqual([out.length, labels()[4]], [n0 + 4, '＋ Add a profile…'], 'last already: Add stays last');
    key(n, 'ArrowDown'); assert.deepStrictEqual([d.activeElement.querySelector('.l').textContent, out.length], ['＋ Add a profile…', n0 + 4], 'the arrow alone: the focus');
    key(d.activeElement, 'ArrowUp', { altKey: true }); assert.deepStrictEqual([labels()[4], out.length, d.activeElement.querySelector('.l').textContent], ['＋ Add a profile…', n0 + 4, '＋ Add a profile…'], 'Add doesn\'t move, nor the focus'); }
  // four moves out: the host's tabs as each is saved don't draw the list over the next; drawn once the last answer has come
  { const MID = [ENTERPRISE, PERSONAL, CODEX_P, ACME];
    tabsNow({}, MID); host({ type: 'profileMoved', id: 'p-1', error: '' });
    assert.deepStrictEqual(labels(), ['Claude Enterprise', 'codex', 'Acme', 'claude (personal)', '＋ Add a profile…'], 'more to come: as it is');
    const DONE = [ENTERPRISE, CODEX_P, ACME, PERSONAL];
    for (let i = 0; i < 3; i++) { tabsNow({}, DONE); host({ type: 'profileMoved', id: 'p-1', error: '' }); }
    assert.deepStrictEqual([labels(), d.activeElement.querySelector('.l').textContent], [['Claude Enterprise', 'codex', 'Acme', 'claude (personal)', '＋ Add a profile…'], '＋ Add a profile…']); }
  // not saved (the host says why): the host's order back, and why in the row moved, as text
  { const n = row('Acme'); n.focus(); key(n, 'ArrowUp', { altKey: true });
    assert.deepStrictEqual(labels(), ['Claude Enterprise', 'Acme', 'codex', 'claude (personal)', '＋ Add a profile…']);
    const WHY = 'The order could not be saved: profiles.json could not be read: /home/me/.config/agentic-works/profiles.json.';
    host({ type: 'profileMoved', id: 'company', error: WHY });
    const back = row('Acme');
    assert.deepStrictEqual([labels(), line(back), back.querySelector(':scope > .d').classList.contains('err'), d.activeElement === back], [['Claude Enterprise', 'codex', 'Acme', 'claude (personal)', '＋ Add a profile…'], WHY, true, true]);
    key(back, 'ArrowUp', { altKey: true }); host({ type: 'profileMoved', id: 'company', error: '<img src=x onerror=alert(1)>' });
    assert.deepStrictEqual([row('Acme').querySelector('img'), line(row('Acme'))], [null, '<img src=x onerror=alert(1)>']); }
  // the list closed with moves out: opened again, it follows the host at once, and their answers, when they come, change
  // nothing in it, nor say anything (one failed included)
  { const n = row('claude (personal)'); n.focus(); key(n, 'ArrowUp', { altKey: true }); key(n, 'ArrowUp', { altKey: true });
    host({ type: 'profileMoved', id: 'p-1', error: 'the first could not be saved' });
    $mp.click(); assert.strictEqual($('#menu'), null); $mp.click();
    const NOW = [ENTERPRISE, CODEX_P, ACME, PERSONAL, { id: 'p-9', name: 'Night shift', vendor: 'claude', way: 'apiKey', company: false }];
    tabsNow({}, NOW);
    assert.deepStrictEqual(labels(), ['Claude Enterprise', 'codex', 'Acme', 'claude (personal)', 'Night shift', '＋ Add a profile…'], 'followed at once');
    host({ type: 'profileMoved', id: 'p-1', error: '' });
    assert.deepStrictEqual([labels().length, $$('#menu .d.err').length], [6, 0], 'the last answer: nothing said');
    tabsNow({}, [ENTERPRISE, CODEX_P, ACME, PERSONAL]);
    assert.deepStrictEqual(labels(), ['Claude Enterprise', 'codex', 'Acme', 'claude (personal)', '＋ Add a profile…'], 'and it still follows'); }
  $mp.click(); assert.strictEqual($('#menu'), null);
  // a row a turn disables moves all the same (a move switches nothing): the company's too, on a Codex tab's list, where it
  // can't be renamed
  { host({ type: 'tabs', tabs: [onAcme(), with_(B, onProfile(CODEX_P, { busy: true }))], active: 'b', profiles: now }); $mp.click();
    const co = row('Acme'), n0 = out.length;
    assert.deepStrictEqual([co.classList.contains('dis'), co.tabIndex, !!co.querySelector('.ren')], [true, 0, false]);
    co.focus(); key(co, 'ArrowUp', { altKey: true });
    assert.deepStrictEqual([out.slice(n0), labels()[1]], [[{ type: 'moveProfile', id: 'company', before: 'p-c' }], 'Acme']);
    host({ type: 'profileMoved', id: 'company', error: 'x' }); $mp.click(); }
  // the pointer's edge cases: another button, or a second pointer while one drags, starts nothing; a pointer the browser
  // takes back (a touch that scrolls, say) ends the drag where it was; the list the host redraws while a row is pressed
  // drags nothing, and while one is dragged it waits until the drag is over; the row dragged holds the pointer
  { tabsNow({}, [ENTERPRISE, PERSONAL, CODEX_P, ACME]); $mp.click(); const n0 = out.length;
    const at = (label, type, y, o) => { const ev = new window.MouseEvent(type, Object.assign({ bubbles: true, cancelable: true, clientX: 60, clientY: y, buttons: 1 }, o)); if (o && o.pointerId !== undefined) Object.defineProperty(ev, 'pointerId', { value: o.pointerId }); row(label).dispatchEvent(ev); };
    at('codex', 'pointerdown', mid('codex'), { button: 2 }); at('codex', 'pointermove', 104);
    assert.deepStrictEqual(marks(), ['', '', '', '', ''], 'the right button: no drag');
    at('codex', 'pointerup', 104, { button: 2 });
    const held = []; row('codex').setPointerCapture = (id) => held.push(id);
    at('codex', 'pointerdown', mid('codex'), { pointerId: 7 }); at('codex', 'pointermove', 104, { pointerId: 7 });
    assert.deepStrictEqual([marks(), held], [['line above', '', 'dragged', '', ''], [7]], 'a drag, the pointer held by its row');
    at('Acme', 'pointerdown', mid('Acme'), { pointerId: 8 }); at('Acme', 'pointermove', 290, { pointerId: 8 }); at('Acme', 'pointerup', 290, { pointerId: 8 });
    assert.deepStrictEqual([marks(), out.length], [['line above', '', 'dragged', '', ''], n0], 'a second pointer: still the first one\'s drag, its line where it was');
    tabsNow({ busy: true });
    assert.deepStrictEqual([marks(), row('codex').classList.contains('dis')], [['line above', '', 'dragged', '', ''], false], 'the host\'s tabs: not drawn over the drag');
    at('codex', 'pointercancel', 104, { pointerId: 7 });
    assert.deepStrictEqual([marks(), out.length, !!$('#menu'), row('codex').classList.contains('dis'), labels()], [['', '', '', '', ''], n0, true, true, ['Claude Enterprise', 'claude (personal)', 'codex', 'Acme', '＋ Add a profile…']], 'taken back: the drag ends where it was, and the list catches up');
    tabsNow({});
    const pressed = row('Acme'); ptr(pressed, 'pointerdown', mid('Acme'));
    tabsNow({ busy: true }); assert.notStrictEqual(row('Acme'), pressed, 'drawn again as it is pressed');
    ptr(pressed, 'pointermove', 104);
    assert.deepStrictEqual([marks(), out.length], [['', '', '', '', ''], n0], 'a row no longer in the list drags nothing');
    ptr(pressed, 'pointerup', 104); tabsNow({}); $mp.click(); }
  // a name being typed: its field's keys and its pointer are its own, no move
  { tabsNow({}); $mp.click(); const n0 = out.length;
    key(row('Claude Enterprise'), 'F2'); const f = $('#menu .it.editing input');
    key(f, 'ArrowUp', { altKey: true }); ptr(f, 'pointerdown', mid('Claude Enterprise')); ptr(f, 'pointermove', 280); ptr(f, 'pointerup', 280);
    assert.deepStrictEqual([out.length, marks(), labels()[0], d.activeElement === f], [n0, ['', '', '', '', ''], 'Claude Enterprise', true]);
    // another row dragged as it is typed: the name put back, unsaved, and that row moved
    f.value = 'Half typed'; f.dispatchEvent(new window.Event('input', { bubbles: true }));
    drag('codex', 104);
    assert.deepStrictEqual([$$('#menu .it.editing').length, labels(), out.slice(n0)], [0, ['codex', 'Claude Enterprise', 'claude (personal)', 'Acme', '＋ Add a profile…'], [{ type: 'moveProfile', id: 'p-c', before: 'p-2' }]]);
    tabsNow({}, [CODEX_P, ENTERPRISE, PERSONAL, ACME]); host({ type: 'profileMoved', id: 'p-c', error: '' }); $mp.click(); }
  // the plug at the end of Add's row, while Agentic Works' Connections page is there (the host says): the page, at this
  // tab's profile row; ArrowRight on Add reaches it, ArrowLeft goes back
  { const plug = () => $('#menu .it.add .plug');
    $mp.click(); assert.strictEqual(plug(), null, 'none before the host says the page is there');
    host({ type: 'connectionsPage', has: true });
    const add = row('＋ Add a profile…'), p = plug();
    assert.deepStrictEqual([p.tagName, p.title, p.getAttribute('aria-label'), p.tabIndex, !!p.querySelector('svg'), add.lastElementChild === p], ['BUTTON', 'Connections, at this tab\'s profile', 'Connections', -1, true, true], 'drawn as the host says so, at the end of the row');
    const n0 = out.length; p.click();
    assert.deepStrictEqual([out.slice(n0), $('#menu')], [[{ type: 'openConnections', sid: 'a' }], null], 'the page, not Add\'s panel; the list closes');
    $mp.click(); const a2 = row('＋ Add a profile…'); a2.focus(); key(a2, 'ArrowRight');
    assert.strictEqual(d.activeElement, plug(), 'ArrowRight on Add: the plug');
    key(plug(), 'ArrowLeft'); assert.strictEqual(d.activeElement, a2, 'ArrowLeft: back to Add');
    key(a2, 'ArrowRight'); const n1 = out.length; key(plug(), 'Enter');
    assert.deepStrictEqual([out.slice(n1), $('#menu')], [[{ type: 'openConnections', sid: 'a' }], null], 'Enter on it: the page');
    $mp.click(); host({ type: 'connectionsPage', has: false });
    assert.deepStrictEqual([plug(), !!$('#menu')], [null, true], 'Agentic Works gone: no plug, the list drawn again');
    $mp.click(); }
  tabsNow({}, PROFILES); }
showTabs(onAcme());
// the reading follows the profile: a sign-in's own limits, or its tab's tokens when it has none; the company's budget; an
// API key's or Bedrock's cost
{ const BYP = {
    'p-1': { mode: 'subscription', backend: 'subscription', level: 'ok', action: 'refresh', fetchedAt: 1790708709271, lines: ['Claude usage, percent remaining', 'r'], text: '3.0h 70% 5.0d 60%', segments: [seg('3.0h 70%', 'ok', '5h session: 70% remaining'), seg('5.0d 60%', 'ok', 'Weekly: 60% remaining')] },
    'p-2': { mode: 'subscription', backend: 'subscription', level: 'none', action: 'login', fetchedAt: null, lines: ['Claude usage unavailable: not logged in to a Claude subscription on this machine.'], text: '—', segments: [] } };
  const COST = { mode: 'cost', backend: 'api', level: 'ok', action: 'refresh', fetchedAt: 1790708709271, lines: ['Claude cost', 'Today 5.2M'], text: 'opus-5 5.2M $18.9', segments: [seg('opus-5', 'ok'), seg('5.2M', 'ok'), seg('$18.9', 'ok')], cost: { session: { tokens: 1200000, cost: 4.5 }, today: { tokens: 5200000, cost: 18.9 }, latestModel: 'opus-5', models: [{ model: 'claude-opus-5', tokens: 5200000, cost: 18.9 }] } };
  host({ type: 'meter', meter: METER, byProfile: BYP, cost: COST });
  const reading = () => [...$mu.children].map((n) => n.textContent);
  showTabs(with_(A, onProfile(PERSONAL)));
  assert.deepStrictEqual(reading(), ['3.0h 70%', '5.0d 60%'], 'a sign-in: its own limits, not the window\'s');
  showTabs(with_(A, onProfile(ENTERPRISE)));
  assert.deepStrictEqual([reading(), $mu.title], [['log in'], 'Claude usage unavailable: not logged in to a Claude subscription on this machine.\nThe line under each answer shows this tab\'s tokens.\nClick for detail, and to log in.'], 'a sign-in with no answer: its tab\'s tokens, under each answer');
  showTabs(with_(A, onProfile(Object.assign({}, ENTERPRISE, { id: 'p-new' }))));
  assert.deepStrictEqual([reading(), $mu.title], [['—'], 'No reading yet for Claude Enterprise.\nThe line under each answer shows this tab\'s tokens.'], 'one not read yet');
  // an Enterprise seat billed per use: its spend this period, as the host's meter sums it up (note 230): the share left in
  // the footer, the money in its hover, and a row of the usage panel; switched off, red and said; no limits, said
  { const M = require('../src/meter'), AT = 1790708709271;
    const seat = (id, limits) => { BYP[id] = M.summarize({ mode: 'subscription', backend: 'subscription', limits, fetchedAt: AT }, {}); showTabs(with_(A, onProfile(Object.assign({}, ENTERPRISE, { id })))); };
    const SPEND = (o) => [Object.assign({ kind: 'spend', percent: 9, resetsAt: null, model: null, used: 4550, limit: 50000, decimals: 2, currency: 'USD', enabled: true }, o)];
    const heads = () => [...puOf().querySelectorAll('.lim th')].map((n) => n.textContent);
    seat('p-s', SPEND());
    assert.deepStrictEqual([reading(), $mu.children[0].className, $mu.children[0].title.split('\n')[0]], [['91%'], 'seg ok', 'Monthly spend: 91% left, $454.50 of $500.00 ($45.50 used)'], 'the share of the spend left');
    $('#m-usage').click(); assert.deepStrictEqual([heads(), limRows()], [['limit', 'remaining', 'resets'], [[['Monthly spend', '91% · $454.50 of $500.00', 'not reported'], '']]], 'its row: no reset date is given'); $('#m-usage').click();
    seat('p-o', SPEND({ enabled: false }));
    assert.deepStrictEqual([reading(), $mu.children[0].className, $mu.children[0].title.split('\n')[1]], [['91%'], 'seg error', 'Spending is off, so it can\'t cover requests.'], 'switched off');
    $('#m-usage').click(); assert.deepStrictEqual(limRows(), [[['Monthly spend', '91% · $454.50 of $500.00 · off', 'not reported'], 'error']]); $('#m-usage').click();
    seat('p-n', []);
    assert.deepStrictEqual([reading(), $mu.title.split('\n').slice(0, 2)], [['—'], ['Claude usage: the plan reports no limits.', 'The line under each answer shows this tab\'s tokens.']], 'no limits: none to show, and why');
    $('#m-usage').click(); assert.deepStrictEqual([puOf().querySelectorAll('.lim').length, [...puOf().querySelectorAll('.line')].map((n) => n.textContent)], [0, ['Claude usage: the plan reports no limits.']]); $('#m-usage').click();
    // windows keep their header
    seat('p-w', [{ kind: 'session', percent: 9, resetsAt: new Date(AT + 3600000).toISOString(), model: null }]);
    $('#m-usage').click(); assert.deepStrictEqual(heads(), ['window', 'remaining', 'resets']); $('#m-usage').click();
    // a sign-in not used for a while, whose login its next message renews (Sean, 2026-12-05): no reading, and why; no
    // "log in", and no Log In in its panel; one expired or refused still offers it
    const lone = (id, error) => { BYP[id] = M.summarize({ mode: 'subscription', backend: 'subscription', limits: null, error, fetchedAt: null }, {}); showTabs(with_(A, onProfile(Object.assign({}, PERSONAL, { id })))); };
    const IDLE = 'Claude usage unavailable: this login hasn\'t been used for a while; Claude Code renews it with the next message sent on it.';
    lone('p-i', 'idle');
    assert.deepStrictEqual([reading(), $mu.title.split('\n')[0]], [['—'], IDLE], 'idle: no reading, and why');
    $('#m-usage').click(); assert.deepStrictEqual([[...puOf().querySelectorAll('button')].map((b) => b.textContent).filter((t) => /log ?in/i.test(t)), [...puOf().querySelectorAll('.line')].map((n) => n.textContent)[0]], [[], IDLE]); $('#m-usage').click();
    lone('p-x', 'token-expired');
    assert.deepStrictEqual(reading(), ['log in'], 'expired or refused: log in');
    // signed out, or refused, after a reading (Sean, 2026-12-28): the footer is as where there never was one, not dimmed,
    // and says why. The last reading is in the panel, beside its Log In
    const kept = (id, error, limits) => { BYP[id] = M.summarize({ mode: 'subscription', backend: 'subscription', limits, error, fetchedAt: AT }, { now: AT + 14 * 3600000 }); showTabs(with_(A, onProfile(Object.assign({}, PERSONAL, { id })))); };
    const NIGHT = [{ kind: 'session', percent: 91, resetsAt: new Date(AT + 3600000).toISOString(), model: null }, { kind: 'weekly_all', percent: 38, resetsAt: new Date(AT + 74 * 3600000).toISOString(), model: null }];
    const panel = () => { $('#m-usage').click(); const b = puOf().querySelector('.mxh .again'), r = [b.textContent, limRows().map(([tds]) => tds.slice(0, 2)), [...puOf().querySelectorAll('.line')].map((n) => [n.className, n.textContent])]; b.click(); $('#m-usage').click(); return r.concat(out.pop()); };
    for (const [error, why] of [['no-credentials', 'not logged in to a Claude subscription on this machine'], ['token-expired', 'the Claude login has expired or was refused; sign in again']]) {
      kept('p-' + error, error, NIGHT);
      assert.deepStrictEqual([reading(), $mu.children[0].tagName, $mu.children[0].className], [['log in'], 'SPAN', 'seg none']);
      assert.deepStrictEqual([$mu.className, $mu.title], ['mu none', 'Claude usage unavailable: ' + why + '.\nThe line under each answer shows this tab\'s tokens.\nClick for detail, and to log in.'], error + ': nothing said of the last reading');
      assert.deepStrictEqual(panel(), ['log in', [['5h session', '100%'], ['Weekly', '62%']], [['line stale', 'Showing the last reading, from 14 h ago: ' + why + '.']], { type: 'meterLogin' }], error + ': its panel');
    }
    // not reached, say: the last reading stays drawn, dimmed. A plan with no limits has only words, each said once
    kept('p-u', 'network', NIGHT);
    assert.deepStrictEqual([reading(), $mu.className, panel()[0]], [['5h 100%', '2.5d 62%'], 'mu ok stale', 'refresh'], 'any other failure');
    assert.strictEqual($mu.children[0].title.split('\n').pop(), 'Updated ' + new Date(AT).toLocaleTimeString() + '. Click for detail and to refresh.', 'and when it was read');
    kept('p-z', 'network', []);
    assert.deepStrictEqual(panel()[2], [['line', 'Claude usage: the plan reports no limits.'], ['line stale', 'Showing the last reading, from 14 h ago: could not reach api.anthropic.com.']], 'no limits, and why that is old'); }
  const KEY ={ id: 'p-k', name: 'Anthropic API key', vendor: 'claude', way: 'apiKey', company: false };
  showTabs(with_(A, onProfile(KEY)));
  assert.deepStrictEqual([reading(), $mu.title.split('\n').slice(0, 2)], [['opus-5', '5.2M', '$18.9'], ['Claude cost', 'Today 5.2M']], 'an API key: the cost of the machine\'s conversations');
  showTabs(with_(A, onProfile(Object.assign({}, KEY, { id: 'p-b', name: 'Bedrock', way: 'bedrock' }))));
  assert.deepStrictEqual(reading(), ['opus-5', '5.2M', '$18.9'], 'Bedrock: the same');
  $('#m-usage').click(); assert.deepStrictEqual([puRows(), limRows().map((r) => r[0][0])], [[['Profile', 'Bedrock, Bedrock'], ['Plan', 'none: billed to the AWS account']], ['Session (5h)', 'Today', 'claude-opus-5']], 'and its panel'); $('#m-usage').click();
  host({ type: 'meter', meter: METER, byProfile: BYP, cost: require('../src/meter').summarize({ mode: 'cost', backend: 'api', apiCredentials: true, cost: null, error: 'cost-scan' }) });
  $('#m-usage').click(); assert.deepStrictEqual([...puOf().querySelectorAll('.line')].map((n) => n.textContent), ['Cost mode: no data yet.', 'could not read the Claude Code transcripts'], 'no cost: every line on why'); $('#m-usage').click();
  showTabs(with_(A, onProfile(GW_P)));
  assert.deepStrictEqual([reading(), $mu.title], [['—'], 'Usage through this gateway is not reported here. The line under each answer shows its tokens.'], 'another gateway: none');
  const BUDGET = { text: '27.1d 86%', level: 'ok', italic: false, title: 'Gateway budget: 86% left.', action: 'panel', panel: { budget: '$600 per 30 days', page: true, rows: [], used: '', note: '', reason: '', signIn: false } };
  host({ type: 'budget', budget: BUDGET });
  assert.deepStrictEqual(reading(), ['—'], 'the company\'s budget is not another gateway\'s');
  showTabs(onAcme());
  assert.deepStrictEqual([reading(), $mu.title], [['27.1d 86%'], 'Gateway budget: 86% left.'], 'the company\'s: its budget');
  host({ type: 'budget', budget: null });
  assert.deepStrictEqual([reading(), $mu.title], [['—'], 'Usage through the gateway is not reported here. The line under each answer shows its tokens.'], 'no budget: none');
  // the usage panel says Profile: Acme, AI gateway
  $('#m-usage').click(); assert.deepStrictEqual(puRows()[0], ['Profile', 'Acme, AI gateway']); $('#m-usage').click();
  host({ type: 'meter', meter: METER, byProfile: {}, cost: null }); }
host({ type: 'tabs', tabs: [A, B], active: 'a' });
// the skill pack (note 251): a pill on the right, just before the session stats, and its card: the phases (or pstack's last
// skill), the four packs and None with the chat's own marked, Install on a missing one, and the line on what a change does
{ const $ph = () => $('#meter .phase'), card = () => $('.phasecard');
  const rows = () => $$('.phasecard .ph').map((r) => [r.querySelector('.mk').textContent, r.querySelector('.n').textContent, r.querySelector('.sk').textContent, r.classList.contains('now')]);
  const packs = () => $$('.phasecard .pk').map((r) => [r.querySelector('.rb').textContent, r.querySelector('.n').textContent, r.querySelector('.nt').textContent, !!r.querySelector('button'), r.classList.contains('dim')]);
  const row = (label) => $$('.phasecard .pk').find((r) => r.querySelector('.n').textContent === label);
  const PLAN = { phase: 'Plan', skill: 'trivialpowers:writing-plans' };
  const PK = (o) => Object.assign({ pack: 'trivialpowers', packLoaded: ['trivialpowers'], packConfirmed: true, packInstalled: { trivialpowers: true, superpowers: false, pstack: true, tstack: true }, packInstall: {}, packWhenIdle: null, packHanded: null, packNoPlugin: [], packSkill: null, phase: null }, o);
  const showA = (o) => host({ type: 'tabs', tabs: [with_(A, PK(o)), B], active: 'a' });
  const pill = () => [$ph().textContent, $ph().classList.contains('none')];
  const enter = (n) => n.dispatchEvent(new window.MouseEvent('mouseenter')), leave = (n) => n.dispatchEvent(new window.MouseEvent('mouseleave'));
  const FOOT = 'A change is for this chat, from its next message, and new chats start with it.';
  // the close delay, run by hand: the page's timers are held here until the test lets them go
  const realSet = window.setTimeout, realClear = window.clearTimeout; let timers = [];
  const holdTimers = () => { window.setTimeout = (f, ms) => { timers.push({ f, ms }); return timers.length; }; window.clearTimeout = (h) => { if (h && timers[h - 1]) timers[h - 1].f = null; }; };
  const runTimers = () => { const t = timers; timers = []; for (const x of t) if (x.f) x.f(); };
  const freeTimers = () => { window.setTimeout = realSet; window.clearTimeout = realClear; timers = []; };
  showA({ phase: PLAN });
  assert.deepStrictEqual([shown($ph()), ...pill(), $ph().nextElementSibling === $mu], [true, 'Plan', false, true], 'in a phase: the phase, directly before the session stats');
  { const after = (a, b) => !!(a.compareDocumentPosition(b) & window.Node.DOCUMENT_POSITION_PRECEDING);
    assert(['#m-mark', '#m-profile', '#m-index', '#m-subs'].every((q) => after($ph(), $(q))), 'after the left group');
    assert.deepStrictEqual([window.getComputedStyle($ph()).marginLeft, window.getComputedStyle($mu).marginLeft], ['auto', '0px'], 'the pill, not the stats, takes the space between: the two sit together on the right'); }
  assert.deepStrictEqual([$ph().getAttribute('tabindex'), $ph().getAttribute('aria-controls') === card().id, !!card().id, shown(card())], ['0', true, true, false], 'focusable, with its card, which starts closed');
  out.length = 0;
  enter($ph());
  assert(shown(card()), 'hovering opens the card');
  assert.deepStrictEqual(out, [{ type: 'packCard', sid: 'a' }], 'opening it has the list of what is installed read again');
  assert.strictEqual(card().querySelector('.h').textContent, 'Agentic Development Skill Pack', 'the title');
  assert.deepStrictEqual(rows(), [['', 'Design', '', false], ['▸', 'Plan', 'writing-plans', true], ['', 'Build', '', false], ['', 'Finish', '', false]], 'the phases, the current one marked with the skill that set it');
  assert.deepStrictEqual(rows().map((r) => r[1]), require('../src/phase').PHASES, 'the page\'s phases are src/phase.js\'s');
  assert.deepStrictEqual(packs(), [['( )', 'tstack', '', false, false], ['( )', 'pstack', '', false, false], ['( )', 'Superpowers', 'not installed', true, true], ['(•)', 'Trivialpowers', '', false, false], ['( )', 'None', '', false, false]], 'the five after the phases, the chat\'s own marked; a missing one dimmed, with Install');
  { const SP = require('../src/skillPacks'); assert.deepStrictEqual(packs().map((r) => r[1]), [...SP.PACKS.map((p) => p.label), 'None'], 'the page\'s packs are src/skillPacks.js\'s'); }
  showA({ pack: 'tstack', packLoaded: ['tstack'], packInstalled: { tstack: true, pstack: true, superpowers: false, trivialpowers: true } });
  assert.deepStrictEqual([...pill(), rows().length, card().querySelector('.last').textContent], ['tstack', true, 0, 'No pstack skill called in this chat yet.'], 'a tstack chat: the card as for pstack');
  showA({ pack: 'tstack', packLoaded: ['tstack'], packSkill: { skill: 'pstack:poteto-mode', now: true } });
  assert.deepStrictEqual(pill()[0], 'poteto-mode', 'the pstack skill a turn is using');
  showA({ pack: 'trivialpowers', packLoaded: ['trivialpowers'], packConfirmed: true, packInstalled: { tstack: false, pstack: false, superpowers: false, trivialpowers: true } });
  assert.deepStrictEqual(packs().slice(0, 2).map((r) => r[2]), ['not installed', 'not installed'], 'one answer for both rows');
  showA({ phase: PLAN });
  { const kids = [...card().children], at = (q) => kids.indexOf(card().querySelector(q));
    assert(at('.ph') < at('.msep') && at('.msep') < at('[role=listbox]') && row('Trivialpowers').parentElement === card().querySelector('[role=listbox]'), 'the phases, a line, then the packs');
    assert.strictEqual(card().lastElementChild.textContent, FOOT, 'the line on what a change does, last'); }
  // what a pack is, against the others, under the rows (Sean, 2026-12-26): of the row the pointer is on, else the one the
  // arrow keys are on, else the chat's own
  { const { ABOUT } = require('../src/skillPacks');
    const about = () => $$('.phasecard .about > div').filter((n) => window.getComputedStyle(n).visibility === 'visible').map((n) => n.textContent);
    const move = (n) => n.dispatchEvent(new window.MouseEvent('mousemove', { bubbles: true }));
    const IDS = { tstack: 'tstack', pstack: 'pstack', Superpowers: 'superpowers', Trivialpowers: 'trivialpowers', None: 'none' };
    const box = card().querySelector('.about');
    assert.deepStrictEqual([box.previousElementSibling.className, box.previousElementSibling.previousElementSibling.getAttribute('role'), box.nextElementSibling.className, box.nextElementSibling.nextElementSibling.className], ['msep', 'listbox', 'msep', 'foot'], 'between the rows and the line on what a change does');
    assert.deepStrictEqual(about(), [ABOUT.trivialpowers], 'no row under the pointer: the chat\'s own pack');
    for (const [label, id] of Object.entries(IDS)) { move(row(label)); assert.deepStrictEqual(about(), [ABOUT[id]], label); }
    move(row('Superpowers').querySelector('button')); assert.deepStrictEqual(about(), [ABOUT.superpowers], 'on Install: its row\'s');
    move(card().querySelector('.foot')); assert.deepStrictEqual(about(), [ABOUT.trivialpowers], 'off the rows: the chat\'s own again');
    const pressed = row('pstack'); move(pressed);
    assert(pressed.isConnected, 'the row is not drawn again under the pointer: a press and its release land on the same one');
    showA({ phase: PLAN, packInstall: { superpowers: 'installing' } });
    assert.deepStrictEqual([about(), pressed.isConnected], [[ABOUT.pstack], false], 'the card drawn again: still of the row the pointer is on');
    leave(card()); assert.deepStrictEqual(about(), [ABOUT.trivialpowers], 'the pointer gone from the card, to the pill: the chat\'s own');
    // all five are there in one place, so the space is as high as the longest whichever shows, and no row moves
    assert.deepStrictEqual($$('.phasecard .about > div').map((n) => [n.textContent, window.getComputedStyle(n).display]), Object.values(IDS).map((id) => [ABOUT[id], 'block']));
    { const css = [...window.document.querySelectorAll('style')].map((s) => s.textContent).join('\n');
      assert(/\.phasecard \.about \{[^}]*display: grid/.test(css) && /\.phasecard \.about > div \{[^}]*grid-area: 1 \/ 1/.test(css), 'one on another'); }
    // a screen reader has it with the row
    for (const [label, id] of Object.entries(IDS)) assert.strictEqual(d.getElementById(row(label).getAttribute('aria-describedby')).textContent, ABOUT[id], label);
    // the arrow keys, and whichever of the two was used last
    key($ph(), 'ArrowDown'); assert.deepStrictEqual(about(), [ABOUT.tstack], 'the arrow keys\' row');
    move(row('None')); assert.deepStrictEqual(about(), [ABOUT.none], 'the pointer moved: its row');
    key($ph(), 'ArrowDown'); assert.deepStrictEqual(about(), [ABOUT.pstack], 'an arrow key again, the pointer resting: the arrow keys\' row');
    move(row('None')); move(card().querySelector('.foot')); assert.deepStrictEqual(about(), [ABOUT.pstack], 'the pointer off the rows: the arrow keys\'');
    // opened again: of the chat's own, whatever row it was closed on
    move(row('None')); key(d.body, 'Escape'); enter($ph()); assert.deepStrictEqual(about(), [ABOUT.trivialpowers]);
    // the chat's own is the marked row: a pick that waits for the current work, and none
    showA({ busy: true, packWhenIdle: 'none' }); assert.deepStrictEqual(about(), [ABOUT.none], 'a pick that waits');
    showA({ pack: 'none', packLoaded: [] }); assert.deepStrictEqual(about(), [ABOUT.none], 'no pack');
    showA({ pack: 'pstack', packLoaded: ['pstack'] }); assert.deepStrictEqual(about(), [ABOUT.pstack]);
    showA({ phase: PLAN }); }
  out.length = 0;
  row('Superpowers').querySelector('button').click();
  assert.deepStrictEqual([out, shown(card())], [[{ type: 'installPack', sid: 'a', pack: 'superpowers' }], true], 'Install installs, and picks nothing');
  out.length = 0; row('Superpowers').click(); assert.deepStrictEqual(out, [], 'a missing pack cannot be picked');
  row('pstack').click(); assert.deepStrictEqual(out, [{ type: 'setPack', sid: 'a', pack: 'pstack' }], 'a click on a row picks it'); out.length = 0;
  // Install under way, and failed
  showA({ phase: PLAN, packInstall: { superpowers: 'installing' } });
  assert.deepStrictEqual(packs()[2], ['( )', 'Superpowers', 'installing…', false, true], 'installing: no button');
  showA({ phase: PLAN, packInstall: { superpowers: 'failed: fatal: Could not read from remote repository.' } });
  assert.deepStrictEqual(packs()[2], ['( )', 'Superpowers', 'failed: fatal: Could not read from remote repository.', true, true], 'failed: its last line, and Install again');
  // Build's task count (Sean, 2026-11-24): on the pill, and in the card's Build row; only in Build
  showA({ phase: { phase: 'Build', skill: 'trivialpowers:subagent-driven-development', progress: { done: 5, total: 9 } } });
  assert.deepStrictEqual(pill(), ['Build 5/9', false], 'the pill counts the plan\'s tasks done');
  assert.deepStrictEqual(rows().map((r) => r[1]), ['Design', 'Plan', 'Build — 5 of 9 tasks done', 'Finish'], 'the Build row says it in words');
  assert.deepStrictEqual(rows().filter((r) => r[3]).map((r) => r[2]), ['subagent-driven-development'], 'beside the skill');
  showA({ phase: { phase: 'Plan', skill: 'writing-plans', progress: { done: 5, total: 9 } } });
  assert.deepStrictEqual(pill(), ['Plan', false], 'no count in another phase');
  // what the pill reads (note 251's table)
  showA({});
  assert.deepStrictEqual([...pill(), rows().filter((r) => r[3]).length], ['trivialpowers', true, 0], 'a pack with phases, in none: its name, dimmed; the phases, none marked');
  showA({ pack: 'superpowers', packLoaded: ['superpowers'] });
  assert.deepStrictEqual(pill(), ['superpowers', true]);
  showA({ pack: 'pstack', packLoaded: ['pstack'], phase: PLAN });
  assert.deepStrictEqual([...pill(), rows().length, card().querySelector('.last').textContent], ['pstack', true, 0, 'No pstack skill called in this chat yet.'], 'pstack: dimmed, no phases (a phase left from before is not pstack\'s), and its last skill instead');
  showA({ pack: 'pstack', packLoaded: ['pstack'], packSkill: { skill: 'pstack:poteto-mode', now: false } });
  assert.deepStrictEqual([...pill(), card().querySelector('.last').textContent], ['pstack', true, 'Last skill: poteto-mode'], 'its last skill on the card');
  showA({ pack: 'pstack', packLoaded: ['pstack'], packSkill: { skill: 'pstack:poteto-mode', now: true } });
  assert.deepStrictEqual(pill(), ['poteto-mode', false], 'while a turn uses it: the skill');
  showA({ pack: 'none', packLoaded: [] });
  assert.deepStrictEqual([...pill(), rows().length, card().querySelector('.last'), card().querySelector('.h').nextElementSibling === card().querySelector('[role=listbox]')], ['no skill pack', true, 0, null, true], 'None: nothing between the title and the packs, no line either');
  assert.deepStrictEqual(packs().map((r) => r[0]), ['( )', '( )', '( )', '( )', '(•)']);
  showA({ packLoaded: ['trivialpowers', 'pstack'] });
  assert.deepStrictEqual(pill(), ['trivialpowers + pstack', true], 'two loaded (a setting the organization manages won): their names');
  assert.deepStrictEqual(packs().map((r) => r[2]), ['', 'loaded', 'not installed', 'loaded', ''], 'the card marks what is loaded where it is not what was chosen');
  showA({ packLoaded: ['trivialpowers', 'pstack'], phase: PLAN });
  assert.deepStrictEqual(pill(), ['Plan', false], 'or the phase, as today');
  // the chosen pack before the process has said what it loaded: marked as not yet confirmed
  showA({ pack: 'pstack', packLoaded: [], packConfirmed: false });
  assert.deepStrictEqual([...pill(), $ph().classList.contains('unconfirmed'), packs()[1]], ['pstack', true, true, ['(•)', 'pstack', 'not confirmed yet', false, false]], 'the chosen pack, marked as not yet confirmed');
  showA({});
  assert(!$ph().classList.contains('unconfirmed'), 'confirmed');
  // a pick waiting for the current work to end: the marked row, said
  showA({ busy: true, packWhenIdle: 'none' });
  assert.deepStrictEqual(packs().map((r) => [r[0], r[2]]), [['( )', ''], ['( )', ''], ['( )', 'not installed'], ['( )', ''], ['(•)', 'after the current work']], 'the pick marked, after the current work');
  leave($ph());   // closed below by the close delay's own test
  // a Codex tab: the pill and card, for what it was handed; a pack with no Codex plugin cannot be had there
  const CX = (o) => host({ type: 'tabs', tabs: [A, with_(B, PK(Object.assign({ packLoaded: [], packConfirmed: false, packHanded: 'trivialpowers', packNoPlugin: ['superpowers'], packInstalled: { trivialpowers: true, superpowers: false, pstack: false, tstack: false } }, o)))], active: 'b' });
  host({ type: 'meter', meter: METER, codex: CODEX, byProfile: {}, cost: null });   // a Codex reading: its footer is shown
  CX({});
  assert.deepStrictEqual([shown($ph()), ...pill(), $ph().classList.contains('unconfirmed')], [true, 'trivialpowers', true, false], 'a Codex tab has the pill: the pack it was handed');
  out.length = 0; enter($ph());
  assert.deepStrictEqual(out, [{ type: 'packCard', sid: 'b' }]);
  assert.deepStrictEqual(packs(), [['( )', 'tstack', 'not installed', true, true], ['( )', 'pstack', 'not installed', true, true], ['( )', 'Superpowers', 'not for Codex', false, true], ['(•)', 'Trivialpowers', 'as handed to Codex', false, false], ['( )', 'None', '', false, false]], 'not for Codex, with no Install; what it was handed, said');
  out.length = 0; row('Superpowers').click(); assert.deepStrictEqual(out, [], 'not for Codex: not picked');
  CX({ pack: 'pstack', packHanded: 'none' });
  assert.deepStrictEqual([...pill(), packs().map((r) => [r[0], r[2]])], ['no skill pack', true, [['( )', 'not installed'], ['(•)', 'not installed'], ['( )', 'not for Codex'], ['( )', ''], ['( )', 'as handed to Codex']]], 'its pack missing: handed none');
  CX({ phase: PLAN });
  assert.deepStrictEqual(pill(), ['Plan', false], 'a Codex tab\'s phase');
  CX({ packLoaded: ['superpowers'], packConfirmed: true, phase: null });
  assert.deepStrictEqual(pill(), ['trivialpowers', true], 'never what its skills read as: Trivialpowers\' Codex plugin is named superpowers');
  leave($ph());
  host({ type: 'tabs', tabs: [with_(A, PK({})), B], active: 'a' });
  // Review Focus 5: the card stays open while the pointer goes from the pill onto it and onto Install; it closes a moment
  // after the pointer has left both
  holdTimers();
  try {
    runTimers(); assert(!shown(card()), 'the pointer gone from the pill: closed, after a moment');
    enter($ph()); assert(shown(card()));
    leave($ph()); assert(shown(card()), 'not at once on leaving the pill');
    enter(card()); runTimers(); assert(shown(card()), 'the pointer on the card: it stays open');
    const btn = row('Superpowers').querySelector('button');
    btn.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true })); runTimers();
    out.length = 0; btn.click();
    assert.deepStrictEqual([shown(card()), out], [true, [{ type: 'installPack', sid: 'a', pack: 'superpowers' }]], 'onto Install, and Install clicked: open');
    leave(card()); enter($ph()); runTimers(); assert(shown(card()), 'back on the pill: open');
    leave($ph()); runTimers(); assert(!shown(card()), 'gone from both: closed');
    enter($ph()); leave($ph()); enter(card()); runTimers(); leave(card()); assert(shown(card()), 'not at once on leaving the card');
    runTimers(); assert(!shown(card()), 'gone from the card: closed');
  } finally { freeTimers(); }
  // Escape, and a click outside, close it; a press inside does not
  enter($ph()); key(d.body, 'Escape'); assert(!shown(card()), 'Escape closes it');
  enter($ph());
  card().dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true, cancelable: true })); assert(shown(card()), 'a press on the card keeps it');
  $('#input').dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true, cancelable: true })); assert(!shown(card()), 'a click outside closes it');
  leave($ph());
  // the keyboard: the pill takes focus and opens it; arrow keys move between the packs; Enter picks, or installs a missing one
  $ph().dispatchEvent(new window.FocusEvent('focus')); assert(shown(card()), 'keyboard focus opens it');
  const at = () => $$('.phasecard .pk').findIndex((r) => r.classList.contains('at'));
  assert.strictEqual(at(), -1, 'no row yet');
  key($ph(), 'ArrowDown'); assert.strictEqual(at(), 0);
  key($ph(), 'ArrowDown'); key($ph(), 'ArrowDown'); assert.strictEqual(at(), 2, 'down, row by row');
  assert.strictEqual($ph().getAttribute('aria-activedescendant'), $$('.phasecard .pk')[2].id, 'the row is the pill\'s active one');
  out.length = 0; key($ph(), 'Enter'); assert.deepStrictEqual(out, [{ type: 'installPack', sid: 'a', pack: 'superpowers' }], 'on a missing one, Enter installs it');
  key($ph(), 'ArrowUp'); assert.strictEqual(at(), 1, 'up');
  out.length = 0; key($ph(), 'Enter'); assert.deepStrictEqual(out, [{ type: 'setPack', sid: 'a', pack: 'pstack' }], 'Enter picks');
  key($ph(), 'ArrowDown'); key($ph(), 'ArrowDown'); key($ph(), 'ArrowDown'); assert.strictEqual(at(), 4, 'stops at the last');
  key($ph(), 'Escape'); assert(!shown(card()), 'Escape closes it');
  key($ph(), 'ArrowDown'); assert.deepStrictEqual([shown(card()), at()], [true, 0], 'an arrow key opens it again');
  $ph().dispatchEvent(new window.FocusEvent('blur')); assert(!shown(card()), 'blur closes it');
  out.length = 0; $ph().click(); assert(shown(card()), 'a click opens it'); key(d.body, 'Escape');
  // where it opens: as wide as the view allows, also in one made narrower since (a box placed by its left gets only what is
  // right of that), and in a view too short for it no higher than the room above the pill, on its last rows
  { const wide = window.innerWidth, at0 = $ph().getBoundingClientRect, c = card();
    const at = (width, left, top) => { window.innerWidth = width; $ph().getBoundingClientRect = () => ({ left, top }); enter($ph()); const got = [c.style.left, c.style.maxHeight, c.scrollTop]; key(d.body, 'Escape'); return got; };
    Object.defineProperty(c, 'offsetWidth', { configurable: true, get: () => Math.max(200, Math.min(326, window.innerWidth - 16, window.innerWidth - (parseFloat(c.style.left) || 0))) });
    Object.defineProperty(c, 'scrollHeight', { configurable: true, get: () => 337 });
    try {
      assert.deepStrictEqual(at(760, 660, 620), ['426px', '602px', 337], 'its right edge 8 from the view\'s');
      assert.deepStrictEqual(at(300, 113, 620), ['8px', '602px', 337], 'narrower since: the view\'s width, less 8 at each side');
      assert.deepStrictEqual(at(760, 660, 280), ['426px', '262px', 337], 'too short: it scrolls, opened at its end, where the packs and their words are');
      // a box scrolls only as far as it is too short, so it has its height before it is scrolled
      let top = 0; Object.defineProperty(c, 'scrollTop', { configurable: true, get: () => top, set: (v) => { top = Math.min(v, Math.max(0, c.scrollHeight - parseFloat(c.style.maxHeight))); } });
      assert.deepStrictEqual([at(760, 660, 620)[2], at(760, 660, 280)[2]], [0, 75], 'high enough: nothing to scroll; too short since: at its end');
    } finally { window.innerWidth = wide; $ph().getBoundingClientRect = at0; delete c.offsetWidth; delete c.scrollHeight; delete c.scrollTop; } }
  host({ type: 'tabs', tabs: [with_(A, onProfile(ACME, PK({ phase: PLAN, backend: 'gateway' }))), B], active: 'a' });
  assert.deepStrictEqual([shown($ph()), $ph().textContent], [true, 'Plan'], 'on the company\'s gateway too');
  host({ type: 'tabs', tabs: [A, B], active: 'a' });
  // in a workflow the pill reads green (a rule for the pill without .none); a dimmed one keeps the default colour. The card
  // takes the pointer
  { const css = [...window.document.querySelectorAll('style')].map((s) => s.textContent).join('\n');
    assert(/#meter \.phase:not\(\.none\)[^{]*\{[^}]*color: var\(--vscode-charts-green/.test(css), 'a phase reads green');
    assert(!/#meter \.phase\.none[^{]*\{[^}]*charts-green/.test(css), "a dimmed pill is not green");
    assert(!/\.phasecard[^{]*\{[^}]*pointer-events: none/.test(css), 'the card is used, not only read'); } }
// the usage panel under a Claude tab: no plan is named, since Anthropic's usage endpoint names none; each window; refresh
$mu.click(); assert(shown(puOf()) && $('#m-usage').getAttribute('aria-pressed') === 'true', 'the compact reading opens the usage panel');
assert.deepStrictEqual([puOf().querySelector('.mxh .what').textContent, puRows()], ['Claude usage', [['Profile', 'none'], ['Plan', 'not reported']]]);
puOf().querySelector('.mxh .again').click(); assert.deepStrictEqual(out.pop(), { type: 'meterRefresh', vendor: 'claude' });
host({ type: 'meter', meter: Object.assign({}, METER, { limits: [{ kind: 'session', name: '5h session', remaining: 91, reset: '11:00', eta: '1h', level: 'ok', resetsAt: 'x' }, { kind: 'weekly_all', name: 'Weekly', remaining: 20, reset: 'Mon', eta: '6d', level: 'warn', resetsAt: 'y' }, { kind: 'weekly_scoped', name: 'Fable weekly', remaining: 5, reset: 'Mon', eta: '6d', level: 'error', resetsAt: 'y' }] }) });
assert.deepStrictEqual(limRows(), [[['5h session', '91%', '11:00 (1h)'], ''], [['Weekly', '20% \u00b7 low', 'Mon (6d)'], 'warn'], [['Fable weekly', '5% \u00b7 nearly out', 'Mon (6d)'], 'error']], 'each window, with words for its level');
assert(/^Updated /.test(puOf().querySelector('.foot span').textContent));
[...puOf().querySelectorAll('.foot .lnk')].pop().click(); assert.deepStrictEqual(out.pop(), { type: 'openExternal', url: 'https://claude.ai/settings/usage' });
$('#input').focus(); key($('#input'), 'Escape'); assert.deepStrictEqual([shown(puOf()), $('#m-usage').getAttribute('aria-pressed')], [false, 'false'], 'Escape closes the panel before it reaches the composer');
host({ type: 'meter', meter: Object.assign({}, METER, { stale: true, lines: METER.lines.concat('Showing the last reading: the usage endpoint is rate limiting requests.') }) });
assert($mu.classList.contains('stale')); assert(/^5h session: 91% remaining\nShowing the last reading: .*rate limiting requests\.\nUpdated /.test($mu.children[0].title), 'a kept reading says it is old, and why');
$('#m-usage').click(); assert(/^Showing the last reading: .*rate limiting requests\.$/.test(puOf().querySelector('.line.stale').textContent), 'the panel marks a kept reading stale, and says why'); $('#m-usage').click();
host({ type: 'meter', meter: Object.assign({}, METER, { backend: 'api', backendLabel: 'API', backendWarn: true, backendName: 'API / Bedrock', cost: { session: { tokens: 1200000, cost: 4.5 }, today: { tokens: 5200000, cost: 18.9 }, latestModel: 'opus-5', models: [{ model: 'claude-opus-5', tokens: 5200000, cost: 18.9 }] }, mode: 'cost', level: 'ok', text: 'opus-5 5.2M $18.9', segments: [seg('opus-5', 'ok'), seg('5.2M', 'ok'), seg('$18.9', 'ok')], lines: ['Claude cost', 'Today 5.2M'] }) });
assert.deepStrictEqual([$mp.textContent, $mp.classList.contains('warn'), $mp.title], ['no profile', false, 'This tab has no profile. Click to pick one.'], 'the machine\'s settings are no tab\'s: nothing flagged for them');
assert.deepStrictEqual([...$mu.children].map((n) => n.textContent), ['opus-5', '5.2M', '$18.9']);
assert(/^Claude cost\nToday 5\.2M\nUpdated /.test($mu.title), 'segments without their own tooltip share the detail');
$('#m-usage').click(); assert.deepStrictEqual([puRows(), limRows().map((r) => r[0]), /list prices; the provider's bill can differ/.test(puOf().querySelector('.line').textContent), [...puOf().querySelectorAll('.foot .lnk')].length], [[['Profile', 'none'], ['Plan', 'none: billed per token']], [['Session (5h)', '1.2M tokens \u00b7 \u2248$4.50'], ['Today', '5.2M tokens \u00b7 \u2248$18.90'], ['claude-opus-5', '5.2M tokens \u00b7 \u2248$18.90']], true, 0], 'on the API: the estimate, marked as one, and no plan page'); $('#m-usage').click();
host({ type: 'meter', meter: Object.assign({}, METER, { level: 'none', action: 'login', text: '—', segments: [], fetchedAt: null, lines: ['Claude usage unavailable: not logged in.'] }) });
assert.deepStrictEqual([...$mu.children].map((n) => n.textContent), ['log in']);
assert.strictEqual($mu.title, 'Claude usage unavailable: not logged in.\nClick for detail, and to log in.');
$mu.click(); { const lg = puOf().querySelector('.mxh .again'); assert.deepStrictEqual([lg.textContent, puOf().querySelector('.line').textContent], ['log in', 'Claude usage unavailable: not logged in.']); lg.click(); assert.deepStrictEqual(out.pop(), { type: 'meterLogin' }, 'with no login, the panel offers to log in'); }
// the panel follows the tab's vendor, and one panel is open at a time
host({ type: 'meter', meter: METER, codex: CODEX });
host({ type: 'tabs', tabs: [with_(A, { kind: 'codex', index: true }), B], active: 'a' });
assert.deepStrictEqual([shown(puOf()), puOf().querySelector('.mxh .what').textContent, puRows()[0]], [true, 'Codex usage', ['Profile', 'none']], 'a vendor switch under an open panel shows the new vendor, never the old reading');
$('#m-index').click(); assert.deepStrictEqual([shown(puOf()), $('#m-usage').getAttribute('aria-pressed'), $('#m-index').getAttribute('aria-pressed')], [false, 'false', 'true'], 'opening index closes usage');
$('#m-usage').click(); assert.deepStrictEqual([$('#m-index').getAttribute('aria-pressed'), $('#m-usage').getAttribute('aria-pressed')], ['false', 'true'], 'and the other way');
$('#m-usage').click(); host({ type: 'tabs', tabs: [A, B], active: 'a' }); out.length = 0;   // the index ask above is not this section's
host({ type: 'meter', meter: null }); assert(!shown($m));
host({ type: 'meter', meter: METER });

// ---- a tab on the company's gateway: its pill, flagged while the gateway file is missing or incomplete, and no reading of the window's
const GW = { file: '/home/me/.config/gateway-claude/env', exists: false, ok: false };
const ACME_OFF = Object.assign({}, ACME, { warn: true, why: 'The gateway file /home/me/.config/gateway-claude/env does not exist.' });
host({ type: 'tabs', tabs: [with_(A, onProfile(ACME_OFF)), B], active: 'a', gateway: GW, profiles: PROFILES });
assert.deepStrictEqual([$mp.textContent, $mp.classList.contains('warn')], ['Acme ⚠', true], 'flagged while its file is missing or incomplete');
assert.strictEqual($mp.title, 'Acme, AI gateway. The gateway file /home/me/.config/gateway-claude/env does not exist. Click for the profiles.');
assert.deepStrictEqual([...$mu.children].map((n) => n.textContent), ['—'], 'the window\'s limits are not this tab\'s');
assert.strictEqual($mu.title, 'Usage through the gateway is not reported here. The line under each answer shows its tokens.');
{ const n = out.length; $mu.click(); assert.strictEqual(out.length, n, 'nothing to refresh or log in to'); }
host({ type: 'tabs', tabs: [with_(A, onProfile(ACME, { backend: 'gateway', started: true })), B], active: 'a', gateway: Object.assign({}, GW, { exists: true, ok: true }), profiles: PROFILES });
assert.deepStrictEqual([$mp.textContent, $mp.classList.contains('warn'), $mp.title], ['Acme', false, 'Acme, AI gateway. Click for the profiles.'], 'in order once the file is');
assert(/Backend: LLM gateway\. /.test($('#t-model').title), 'the model button names it too');
// the + opens the list of profiles (note 221): a new tab's profile, model and effort are picked as it opens. The
// profiles alone: one is added from the list below the message box or on the Connections page
const NEW_ROWS = ['Acme', 'claude (personal)', 'Claude Enterprise', 'codex'];
$('#add').click(); assert.deepStrictEqual(menuItems().map((i) => i.label), NEW_ROWS);
pickItem('codex'); assert.deepStrictEqual(out.pop(), { type: 'new', kind: 'codex', profile: 'p-c' });
host({ type: 'tabs', tabs: [A, B], active: 'a', gateway: GW, profiles: PROFILES });
$('#add').click(); assert.deepStrictEqual(menuItems().map((i) => i.label), NEW_ROWS);
pickItem('claude (personal)'); assert.deepStrictEqual(out.pop(), { type: 'new', kind: 'claude', profile: 'p-1' }, 'the profile says how it connects: no gateway flag');
assert.deepStrictEqual([$mp.textContent, [...$mu.children].map((n) => n.textContent)], ['no profile', ['1.0h 91%', '6.5d 20%']], 'off the gateway, with no profile, the reading is the machine\'s again');
// under a Codex tab the pill opens the same list: Claude's profiles are the other vendor's there
host({ type: 'tabs', tabs: [A, B], active: 'b', gateway: GW, profiles: PROFILES }); host({ type: 'meter', meter: METER, codex: { vendor: 'Codex', level: 'ok', action: 'refresh', lines: [], segments: [], plan: 'plus' } });
{ const n = out.length; $mp.click();
  assert.deepStrictEqual([out.length - n, menuItems().map((i) => [i.label, i.on, i.n.getAttribute('aria-haspopup')])], [0, [['Acme', false, 'menu'], ['claude (personal)', false, 'menu'], ['Claude Enterprise', false, 'menu'], ['codex', false, null], ['＋ Add a profile…', false, null]]]); }
d.body.click(); assert.strictEqual($('#menu'), null);
host({ type: 'tabs', tabs: [A, B], active: 'a', gateway: GW, profiles: PROFILES }); host({ type: 'meter', meter: METER });

// ---- the gateway budget: the footer, its click, and the panel
if ($('#m-usage').getAttribute('aria-pressed') === 'true') $('#m-usage').click();   // an earlier block left the panel open: start closed
const BV = { text: '27.1d 86%', level: 'ok', italic: false, title: 'Gateway budget: 86% left, $516.09 of $600.\nRefills Dec 27, 10:57 PM (27.1d).\nRead 1 minute ago.\nClick for detail.', action: 'panel',
  panel: { budget: '$600 per 30 days', page: true, rows: [{ name: 'Budget', left: '86% · $516.09 of $600', refills: 'Dec 27, 10:57 PM (27.1d)', level: 'ok' }, { name: 'Temporary budget', left: '$42.00 left', refills: 'until Dec 3, 5:00 PM', level: 'ok' }],
    used: '$83.91 used since Nov 27, 10:57 PM. Read 1 minute ago.', note: '', reason: '', signIn: false } };
host({ type: 'tabs', tabs: [with_(A, onProfile(ACME, { backend: 'gateway', started: true })), B], active: 'a', gateway: Object.assign({}, GW, { exists: true, ok: true }) });
host({ type: 'budget', budget: BV });
assert.deepStrictEqual([[...$mu.children].map((n) => [n.textContent, n.className]), $mu.className, $mu.title], [[['27.1d 86%', 'seg ok']], 'mu ok', BV.title]);
{ const n = out.length; $mu.click(); assert.deepStrictEqual([out.slice(n), shown(puOf()), $mu.getAttribute('aria-pressed')], [[], true, 'true'], 'the company\'s reading opens the panel, as on any profile; its usage page is the Budget row\'s link (Sean, 2026-12-05)'); }
key($mu, 'Enter'); assert.deepStrictEqual([shown(puOf()), $mu.getAttribute('aria-pressed')], [false, 'false'], 'and closes it, by key too');
host({ type: 'budget', budget: { ...BV, italic: true } }); assert.strictEqual($mu.className, 'mu ok stale');
host({ type: 'budget', budget: { ...BV, text: 'sign in', level: 'warn', action: 'signIn' } }); $mu.click(); assert.deepStrictEqual(out.pop(), { type: 'budgetSignIn' });
host({ type: 'budget', budget: { ...BV, text: 'signing in…', level: 'none', action: 'none' } }); { const n = out.length; $mu.click(); assert.strictEqual(out.length, n); }
host({ type: 'budget', budget: BV }); $mu.click();
assert.deepStrictEqual(puRows(), [['Profile', 'Acme, AI gateway'], ['Budget', '$600 per 30 days']]);
puOf().querySelector('table:not(.lim) .lnk').click(); assert.deepStrictEqual(out.pop(), { type: 'usagePage' });
assert.deepStrictEqual([...puOf().querySelectorAll('table.lim tr')].map((r) => [...r.children].map((c) => c.textContent)),
  [['budget', 'left', 'refills'], ['Budget', '86% · $516.09 of $600', 'Dec 27, 10:57 PM (27.1d)'], ['Temporary budget', '$42.00 left', 'until Dec 3, 5:00 PM']]);
assert.deepStrictEqual([...puOf().querySelectorAll('.line')].map((n) => n.textContent),
  ['$83.91 used since Nov 27, 10:57 PM. Read 1 minute ago.', 'The line under each answer shows its tokens and which models answered.']);
puOf().querySelector('.again').click(); assert.deepStrictEqual(out.pop(), { type: 'budgetRefresh' });
host({ type: 'budget', budget: { ...BV, action: 'signIn', panel: { ...BV.panel, signIn: true, reason: "The sign-in wasn't completed." } } });
assert.strictEqual(puOf().querySelector('.line.stale').textContent, "The sign-in wasn't completed.");
[...puOf().querySelectorAll('button')].find((b) => b.textContent === 'Sign in').click(); assert.deepStrictEqual(out.pop(), { type: 'budgetSignIn' });
puOf().querySelector('.mxh .x').click();   // closed with its ×: in a sign-in state the reading signs in
// a note is the second line; a row's level is its class
host({ type: 'budget', budget: { ...BV, panel: { ...BV.panel, note: 'Temporary budgets are spent first.', rows: [{ ...BV.panel.rows[0], level: 'warn' }] } } }); $('#m-usage').click();
assert.strictEqual(puOf().querySelectorAll('.line')[1].textContent, 'Temporary budgets are spent first.');
assert.deepStrictEqual([...puOf().querySelectorAll('table.lim tr')].slice(1).map((r) => r.className), ['warn']);
$('#m-usage').click();
// the budget is posted to every page: a Claude tab off the company's profile ignores it (gwBudget is its only guard)
host({ type: 'tabs', tabs: [A, B], active: 'a', gateway: GW }); host({ type: 'budget', budget: BV });
{ const n = out.length; $mu.click(); assert.deepStrictEqual(out.slice(n), [], 'no usagePage off the gateway'); }
assert.ok(shown(puOf()), 'the click opens the panel'); assert.deepStrictEqual(puRows()[1], ['Plan', 'not reported']);
assert.ok(!puOf().textContent.includes('$600'), 'none of the budget'); $mu.click();
host({ type: 'tabs', tabs: [with_(A, onProfile(ACME, { backend: 'gateway', started: true })), B], active: 'a', gateway: Object.assign({}, GW, { exists: true, ok: true }) });
host({ type: 'budget', budget: null });
assert.deepStrictEqual([[...$mu.children].map((n) => n.textContent), $mu.title], [['—'], 'Usage through the gateway is not reported here. The line under each answer shows its tokens.']);
// the company's sign-in profile (note 821) is the company's too, but no gateway: its tab ignores the budget
{
  const SIGN_IN = { id: 'company-sign-in', name: 'Claude Enterprise', vendor: 'claude', way: 'signIn', company: true, icon: 'claude' };
  host({ type: 'tabs', tabs: [with_(A, onProfile(SIGN_IN, { backend: 'subscription', started: true })), B], active: 'a', gateway: GW }); host({ type: 'budget', budget: BV });
  assert.deepStrictEqual([[...$mu.children].map((n) => n.textContent), $mu.title], [['—'], 'No reading yet for Claude Enterprise.\nThe line under each answer shows this tab\'s tokens.'], 'its own reading, none yet: not the budget');
  { const n = out.length; $mu.click(); assert.deepStrictEqual(out.slice(n), [], 'its click opens the panel, as on any sign-in'); }
  assert.ok(shown(puOf()) && !puOf().textContent.includes('$600'), 'none of the budget in the panel'); $mu.click();
  host({ type: 'budget', budget: null });
}
host({ type: 'tabs', tabs: [A, B], active: 'a', gateway: GW }); out.length = 0;   // what the clicks above sent is not the next section's

// ---- note 221: "+" opens the list of profiles, each with its models and their efforts, to open a tab on
{
  const NT = { 'p-1': [{ value: '', label: 'default · Opus 5.5', efforts: ['low', 'high'], defaultEffort: '' }, { value: 'fable', label: 'Fable 5.1', efforts: ['low', 'high'], defaultEffort: 'high' }, { value: 'haiku', label: 'Haiku 4.5', efforts: [], defaultEffort: '' }] };
  const hover = (n) => n.dispatchEvent(new window.MouseEvent('mouseenter')), row = (label) => menuItems().find((i) => i.label === label).n;
  host({ type: 'tabs', tabs: [A, B], active: 'a', profiles: PROFILES, newTab: NT }); out.length = 0;
  $('#add').click();
  assert.deepStrictEqual([$('#menu .h').textContent, menuItems().map((i) => i.label)], ['New tab on', NEW_ROWS]);
  assert.deepStrictEqual(menuItems().map((i) => i.hint), ['AI gateway', 'Claude sign-in', 'Claude sign-in', 'ChatGPT sign-in']);
  assert.deepStrictEqual(menuItems().map((i) => i.n.getAttribute('aria-haspopup')), ['menu', 'menu', 'menu', 'menu'], 'every profile has its models, of either vendor');
  key(row('claude (personal)'), 'F2');
  assert.deepStrictEqual([menuItems().filter((i) => i.on || i.dis).length, $$('#menu .editing').length], [0, 0], 'none ticked or greyed; no renaming here');
  hover(row('claude (personal)'));
  assert.deepStrictEqual([out.splice(0), submenuItems().map((i) => i.label)], [[{ type: 'profileModels', id: 'p-1' }], ['default · Opus 5.5', 'Fable 5.1', 'Haiku 4.5']]);
  assert.deepStrictEqual([$('#submenu .note').textContent, submenuItems().map((i) => i.n.getAttribute('aria-haspopup'))],
    ['Click the profile for the model and effort last used on it, a model for its default effort, or › for a specific effort.', ['menu', 'menu', null]]);
  submenuItems()[1].n.click(); assert.deepStrictEqual(out.pop(), { type: 'new', kind: 'claude', profile: 'p-1', model: 'fable', effort: '' }, 'a model: its default effort');
  $('#add').click(); hover(row('claude (personal)')); hover(submenuItems()[1].n);
  assert.deepStrictEqual([$('#submenu2 .h').textContent, $('#submenu2 .note').textContent], ['Fable 5.1 effort', 'Click the model itself for its default, High.']);
  $$('#submenu2 .it').find((x) => x.querySelector('.l').textContent === 'High').click();
  assert.deepStrictEqual(out.pop(), { type: 'new', kind: 'claude', profile: 'p-1', model: 'fable', effort: 'high' });
  $('#add').click(); out.length = 0; hover(row('codex'));
  assert.strictEqual($('#submenu .note').textContent, 'Click the profile for the default model, a model for its default effort, or › for a specific effort.');
  hover(row('Acme'));
  assert.deepStrictEqual(submenuItems().map((i) => i.label), ['default'], 'none yet: "default" alone');
  host({ type: 'tabs', tabs: [A, B], active: 'a', profiles: PROFILES, newTab: Object.assign({ company: NT['p-1'] }, NT) });
  assert.deepStrictEqual([submenuItems().length, out.filter((x) => x.type === 'profileModels').map((x) => x.id)], [3, ['p-c', 'company']], 'drawn as they come, not asked for again');
  host({ type: 'tabs', tabs: [A, B], active: 'a', profiles: [ACME, PERSONAL, ENTERPRISE] });
  assert.deepStrictEqual([menuItems().map((i) => i.label), menuItems()[3].hint], [['Acme', 'claude (personal)', 'Claude Enterprise', 'Codex tab'], 'no profile'], 'an open list follows the profiles; a vendor with none keeps a row');
  pickItem('Codex tab'); assert.deepStrictEqual(out.pop(), { type: 'new', kind: 'codex' });
  // no profile at all: a row for each vendor, whose tab opens with its own list on Add
  host({ type: 'tabs', tabs: [A, B], active: 'a', profiles: [] }); $('#add').click();
  assert.deepStrictEqual(menuItems().map((i) => [i.label, i.hint]), [['Claude tab', 'no profile'], ['Codex tab', 'no profile']]);
  pickItem('Claude tab'); assert.deepStrictEqual(out.pop(), { type: 'new', kind: 'claude' });
  // the editor title bar's "+": the host's openNewTab, at the page's top right, the keyboard in it
  host({ type: 'tabs', tabs: [A, B], active: 'a', profiles: PROFILES }); host({ type: 'openNewTab' });
  assert.strictEqual(d.activeElement, $('#menu .newname'), 'the name box focused');
  key(d.activeElement, 'ArrowDown'); assert.strictEqual(d.activeElement, row('Acme'), '↓: the first profile');
  key(d.activeElement, 'ArrowDown'); key(d.activeElement, 'ArrowRight');
  assert(d.activeElement.closest('#submenu'), '↓ then →: the models of the second');
  key(d.activeElement, 'Enter'); assert.deepStrictEqual(out.pop(), { type: 'new', kind: 'claude', profile: 'p-1', model: '', effort: '' });
  host({ type: 'openNewTab' }); key(d, 'Escape'); assert.strictEqual($('#menu'), null);
  // its anchor at the top right can't take the focus: Escape gives it back to what had it before the list opened, while
  // that is still in the page, else to the message box
  $('#input').focus(); host({ type: 'openNewTab' }); assert.strictEqual(d.activeElement, $('#menu .newname'));
  key(d.activeElement, 'Escape'); assert.deepStrictEqual([$('#menu'), d.activeElement], [null, $('#input')], 'the message box, which had it');
  $('#t-model').focus(); host({ type: 'openNewTab' }); key(d.activeElement, 'Escape');
  assert.strictEqual(d.activeElement, $('#t-model'), 'what had it before');
  { const gone = d.createElement('button'); d.body.append(gone); gone.focus(); host({ type: 'openNewTab' }); gone.remove(); key(d.activeElement, 'Escape');
    assert.strictEqual(d.activeElement, $('#input'), 'what had it, gone from the page since: the message box'); }
  d.activeElement.blur(); host({ type: 'openNewTab' }); key(d.activeElement, 'Escape');
  assert.strictEqual(d.activeElement, $('#input'), 'nothing had it: the message box');
  // the sidebar strip's "+" is a button to the keyboard too: Enter and Space open the list, its name box focused, and
  // Escape gives the focus back to it
  assert.deepStrictEqual(['role', 'tabindex', 'aria-haspopup', 'aria-expanded'].map((a) => $('#add').getAttribute(a)), ['button', '0', 'menu', 'false']);
  $('#add').focus(); key($('#add'), 'Enter');
  assert.deepStrictEqual([d.activeElement, $('#add').getAttribute('aria-expanded')], [$('#menu .newname'), 'true'], 'Enter: the list, its name box focused');
  key(d.activeElement, 'Escape'); assert.deepStrictEqual([$('#menu'), d.activeElement], [null, $('#add')], 'Escape: back on the "+"');
  key($('#add'), ' '); assert.strictEqual(d.activeElement, $('#menu .newname'), 'Space too');
  key(d.activeElement, 'Escape');
  // the new tab's name, typed at the top of the list before the pick (Sean, 2026-12-22: "can we allow editing the tab name?")
  {
    const nm = () => $('#menu .newname'), open = (text) => { $('#add').click(); nm().value = text; }, sent = () => out.pop();
    host({ type: 'tabs', tabs: [A, B], active: 'a', profiles: PROFILES, newTab: NT });
    $('#add').click();
    assert.deepStrictEqual([$('#menu').firstElementChild, nm().value, nm().placeholder, nm().getAttribute('aria-label'), nm().maxLength, d.activeElement], [nm(), '', 'Name (optional)', 'Name of the new tab', 80, nm()], 'first in the list, empty, the focus in it');
    nm().click(); assert($('#menu'), 'a click in it keeps the list open');
    // ↓ and ↑ go between it and the rows, round the ends
    key(nm(), 'ArrowUp'); assert.strictEqual(d.activeElement, row('codex'));
    key(d.activeElement, 'ArrowDown'); assert.strictEqual(d.activeElement, nm());
    key(nm(), 'ArrowDown'); key(d.activeElement, 'ArrowUp'); assert.strictEqual(d.activeElement, nm(), '↑ from the first profile: the box');
    // Enter: a tab on the first profile; not the Enter that ends a composed character; the other keys are the box's own
    nm().value = '  Release 12  '; out.length = 0;
    key(nm(), 'Enter', { isComposing: true }); key(nm(), ' '); key(nm(), 'ArrowRight');
    assert.deepStrictEqual([out.length, !!$('#menu'), $('#submenu')], [0, true, null]);
    key(nm(), 'Enter'); assert.deepStrictEqual([sent(), $('#menu')], [{ type: 'new', kind: PROFILES[0].vendor, profile: PROFILES[0].id, name: 'Release 12' }, null], 'trimmed, and the list closed');
    $('#add').click(); key(nm(), 'Enter'); assert.deepStrictEqual(sent(), { type: 'new', kind: PROFILES[0].vendor, profile: PROFILES[0].id }, 'none typed: none sent');
    open('   '); pickItem('codex'); assert.deepStrictEqual(sent(), { type: 'new', kind: 'codex', profile: 'p-c' }, 'spaces alone: none');
    // every way to pick takes it: a profile, a model, an effort, a vendor with no profile
    open('Plan'); pickItem('codex'); assert.deepStrictEqual(sent(), { type: 'new', kind: 'codex', profile: 'p-c', name: 'Plan' });
    open('Plan'); hover(row('claude (personal)')); submenuItems()[1].n.click();
    assert.deepStrictEqual(sent(), { type: 'new', kind: 'claude', profile: 'p-1', model: 'fable', effort: '', name: 'Plan' });
    open('Plan'); hover(row('claude (personal)')); hover(submenuItems()[1].n); $$('#submenu2 .it').find((x) => x.querySelector('.l').textContent === 'High').click();
    assert.deepStrictEqual(sent(), { type: 'new', kind: 'claude', profile: 'p-1', model: 'fable', effort: 'high', name: 'Plan' });
    $('#add').click(); assert.strictEqual(nm().value, '', 'the next list starts empty');
    // the mouse over it closes a profile's models, as over a row that has none
    hover(row('claude (personal)')); assert($('#submenu')); hover(nm()); assert.strictEqual($('#submenu'), null);
    // the list drawn again keeps what is typed, and the caret; the focus is left alone where it is not in the list
    nm().value = 'Half typed'; nm().focus(); nm().setSelectionRange(2, 4);
    host({ type: 'tabs', tabs: [A, B], active: 'a', profiles: [ACME, PERSONAL] });
    assert.deepStrictEqual([menuItems().length, nm().value, d.activeElement, nm().selectionStart, nm().selectionEnd], [3, 'Half typed', nm(), 2, 4]);
    pickItem('Codex tab'); assert.deepStrictEqual(sent(), { type: 'new', kind: 'codex', name: 'Half typed' });
    open('Kept'); row('claude (personal)').focus(); host({ type: 'tabs', tabs: [A, B], active: 'a', profiles: PROFILES });
    assert.deepStrictEqual([nm().value, d.activeElement], ['Kept', row('claude (personal)')], 'on a row: that row still');
    $('#input').focus(); host({ type: 'tabs', tabs: [A, B], active: 'a', profiles: [ACME, PERSONAL] });
    assert.deepStrictEqual([nm().value, d.activeElement], ['Kept', $('#input')], 'outside the list: not taken');
    nm().focus(); key(nm(), 'Escape'); assert.deepStrictEqual([$('#menu'), d.activeElement], [null, $('#add')], 'Escape: closed, nothing opened');
    host({ type: 'tabs', tabs: [A, B], active: 'a', profiles: PROFILES });
  }
  // the editor tab's + has the sessions to go back to under the profiles (Sean, 2026-12-23, of the + and the clock: "can
  // we merge into one icon?"): the host's openNewTab says so, and its recent has them once they are read
  {
    const nm = () => $('#menu .newname'), labels = () => menuItems().map((i) => i.label), heads = () => $$('#menu .h').map((n) => n.textContent), notes = () => $$('#menu > .note').map((n) => n.textContent), ALL = 'All sessions…';
    const R = [{ key: 'claude:c1', kind: 'claude', title: 'works5', when: '2h' }, { key: 'codex:x1', kind: 'codex', title: 'dependabot', when: '5h' }];
    const plus = () => { if ($('#menu')) key(d, 'Escape'); host({ type: 'openNewTab', recent: true }); }, send = (rows, failed = []) => host({ type: 'recent', rows, failed });
    host({ type: 'tabs', tabs: [A, B], active: 'a', profiles: PROFILES }); out.length = 0;
    plus();
    assert.deepStrictEqual([heads(), labels(), notes()], [['New tab on', 'Go back to'], [...NEW_ROWS, ALL], ['Reading…']], 'drawn at once');
    assert.strictEqual($('#menu .h:nth-of-type(n+2)').previousElementSibling.className, 'msep', 'a line between the two');
    // they come: the name half typed, its caret and the focus are left alone
    nm().value = 'Half'; nm().setSelectionRange(1, 3); $('#menu').getBoundingClientRect = () => ({ width: 249.2 }); send(R);
    assert.deepStrictEqual([$('#menu').style.width, $('#menu').style.boxSizing], ['250px', 'border-box'], 'as wide as it opened: a long name doesn\'t push it past the window\'s edge');
    assert.deepStrictEqual([labels(), notes(), nm().value, d.activeElement, nm().selectionStart, nm().selectionEnd], [[...NEW_ROWS, 'works5', 'dependabot', ALL], [], 'Half', nm(), 1, 3]);
    const past = () => menuItems().slice(NEW_ROWS.length, -1);
    assert.deepStrictEqual(past().map((i) => [i.hint, i.n.title, i.n.querySelector('.mk .k').className, i.n.getAttribute('aria-haspopup')]), [['2h', 'works5', 'k glyph m-claude', null], ['5h', 'dependabot', 'k glyph m-codex', null]], 'its vendor\'s mark, its age, no models');
    // the arrow keys go through them; Enter opens the one; its tab keeps its own name, whatever is typed
    key(nm(), 'ArrowUp'); assert.strictEqual(d.activeElement, menuItems().pop().n, '↑ from the box: the last row');
    key(d.activeElement, 'ArrowUp'); assert.strictEqual(d.activeElement, past()[1].n);
    key(d.activeElement, 'Enter'); assert.deepStrictEqual([out.splice(0), $('#menu')], [[{ type: 'openRecent', key: 'codex:x1' }], null]);
    plus(); assert.deepStrictEqual(notes(), ['Reading…'], 'read again each time'); send(R);
    pickItem('works5'); assert.deepStrictEqual(out.splice(0), [{ type: 'openRecent', key: 'claude:c1' }]);
    // Enter in the box is a new tab still
    plus(); send(R); key(nm(), 'Enter'); assert.deepStrictEqual(out.splice(0), [{ type: 'new', kind: PROFILES[0].vendor, profile: PROFILES[0].id }]);
    // a list drawn again, as the profiles change, keeps them, and the focus on the same one; so does one not read yet
    plus(); send(R); past()[1].n.focus(); host({ type: 'tabs', tabs: [A, B], active: 'a', profiles: [ACME, PERSONAL] });
    assert.deepStrictEqual([labels().slice(-3), d.activeElement], [['works5', 'dependabot', ALL], menuItems().slice(-2)[0].n]);
    menuItems().pop().n.focus(); host({ type: 'tabs', tabs: [A, B], active: 'a', profiles: PROFILES });
    assert.strictEqual(d.activeElement, menuItems().pop().n);
    plus(); send([R[0], Object.assign({}, R[0], { key: 'claude:c2' })]); past()[1].n.focus(); host({ type: 'tabs', tabs: [A, B], active: 'a', profiles: [ACME, PERSONAL] });
    assert.strictEqual(d.activeElement, menuItems().slice(-2)[0].n, 'of two with one name, the same one');
    menuItems().pop().n.focus(); host({ type: 'tabs', tabs: [A, B], active: 'a', profiles: PROFILES });
    assert.strictEqual(d.activeElement, menuItems().pop().n);
    plus(); host({ type: 'tabs', tabs: [A, B], active: 'a', profiles: [ACME, PERSONAL] }); assert.deepStrictEqual(notes(), ['Reading…']);
    host({ type: 'tabs', tabs: [A, B], active: 'a', profiles: PROFILES });
    // none, or not read: said, and All sessions… stays
    send([]); assert.deepStrictEqual([labels(), notes()], [[...NEW_ROWS, ALL], ['No closed sessions in this folder.']]);
    plus(); send([], ['claude', 'codex']); assert.deepStrictEqual([labels(), notes()], [[...NEW_ROWS, ALL], ['The sessions of Claude Code and Codex could not be read.']]);
    plus(); send(R.slice(0, 1), ['codex']); assert.deepStrictEqual([labels().slice(-2), notes()], [['works5', ALL], ['The sessions of Codex could not be read.']]);
    plus(); send([{ key: 'claude:c9', kind: 'claude', title: '', when: '' }]); assert.strictEqual(labels().slice(-2)[0], '(untitled)');
    // closed before they come, or another list open: nothing drawn
    key(d, 'Escape'); send(R); assert.strictEqual($('#menu'), null);
    $('#t-model').click(); const other = labels(); send(R); assert.deepStrictEqual(labels(), other); key(d, 'Escape');
    // the strip's + and the sidebar's have none, after an editor tab's too
    plus(); key(d, 'Escape'); $('#add').click(); assert.deepStrictEqual([labels(), heads()], [NEW_ROWS, ['New tab on']]);
    send(R); assert.deepStrictEqual(labels(), NEW_ROWS); key(d, 'Escape');
    plus(); key(d, 'Escape'); host({ type: 'openNewTab' }); assert.deepStrictEqual(labels(), NEW_ROWS); key(d, 'Escape');
    out.length = 0;
  }
  // All sessions… (Sean, 2026-12-24, of VS Code's box at the top of the window: "ugly. can we do in place?"): in the "+"
  // list's place, with a search, each session renamed and deleted in its row, and the list as it was behind it
  {
    const box = () => $('#menu .allbox'), find = () => $('#menu .find'), vis = (sel) => $$(sel).filter((n) => window.getComputedStyle(n).display !== 'none'), rows = () => vis('#menu .allbox .it');
    const said = () => rows().map((r) => [r.querySelector('.l').textContent, r.querySelector('.hint').textContent]), names = () => said().map((x) => x[0]), notes = () => vis('#menu .allbox .note').map((n) => n.textContent);
    const row = (t) => rows().find((r) => r.querySelector('.l').textContent === t), btn = (r, i) => r.querySelectorAll('.ren')[i], line = (r) => { const n = r.querySelector('.d'); return n && n.firstChild.textContent; };
    const type = (q) => { find().value = q; find().dispatchEvent(new window.Event('input')); };
    const S = () => [{ key: 'claude:a', kind: 'claude', title: 'works6', how: 'Claude', when: 'now', open: true, tab: true }, { key: 'codex:b', kind: 'codex', title: 'dependabot fix', how: 'Codex', when: '2h', open: false, tab: false },
      { key: 'claude:c', kind: 'claude', title: 'fix login', how: 'Claude → Codex', when: '3h', open: true, tab: false }, { key: 'claude:e', kind: 'claude', title: '', how: 'Claude', when: '1mo', open: false, tab: false }];
    const give = (list = S(), failed = []) => host({ type: 'allSessions', rows: list, failed }), R = [{ key: 'codex:b', kind: 'codex', title: 'dependabot fix', when: '2h' }];
    const plus = () => { while ($('#menu')) key(d, 'Escape'); host({ type: 'openNewTab', recent: true }); host({ type: 'recent', rows: R.map((r) => Object.assign({}, r)), failed: [] }); };
    const all = () => { plus(); pickItem('All sessions…'); }, full = [['works6', 'open · now'], ['dependabot fix', '2h'], ['fix login', 'open · 3h'], ['(untitled)', '1mo']];
    host({ type: 'tabs', tabs: [A, B], active: 'a', profiles: PROFILES });
    plus(); $('#menu .newname').value = 'Half'; $('#menu').getBoundingClientRect = () => ({ width: 249.2 }); $('#menu').style.width = ''; out.length = 0;
    const menuWas = $('#menu'); pickItem('All sessions…');
    assert.deepStrictEqual([$('#menu') === menuWas, out.splice(0), notes(), d.activeElement, $('#menu').style.width], [true, [{ type: 'allSessions' }], ['Reading…'], find(), '250px'], 'the same list, as wide; the search has the focus');
    assert.deepStrictEqual(vis('#menu > *'), [box()], 'in the place of what was in it');
    type('fix'); give();
    assert.deepStrictEqual([names(), find().value, d.activeElement], [['dependabot fix', 'fix login'], 'fix', find()], 'what was typed while they were read holds');
    type(''); assert.deepStrictEqual([said(), notes()], [full, []]);
    assert.deepStrictEqual([row('fix login').title, row('fix login').querySelector('.mk .k').className], ['fix login\nClaude → Codex', 'k glyph m-claude']);
    type(' FIX  codex'); assert.deepStrictEqual(names(), ['dependabot fix', 'fix login'], 'every word, in the name or the agent\'s');
    type('open'); assert.deepStrictEqual(names(), ['works6', 'fix login']);
    type('zzz'); assert.deepStrictEqual([names(), notes()], [[], ['No session matches.']]); key(find(), 'Enter'); assert.ok(box(), 'Enter with none: nothing');
    // ‹ or Escape: the list as it was, its row focused, the name still typed
    key(find(), 'Escape'); assert.deepStrictEqual([box(), $('#menu .newname').value, d.activeElement.querySelector('.l').textContent, vis('#menu > .it').length > 3], [null, 'Half', 'All sessions…', true]);
    pickItem('All sessions…'); give(); box().click(); assert.ok(box(), 'a click in it, on no row, closes nothing');
    $('#menu .allhead button').click(); assert.deepStrictEqual([box(), !!$('#menu')], [null, true]);
    // the keys: down from the search, past the rows it hides, and round; Enter in the search opens the first; a click opens one
    all(); give(); type('fix'); key(find(), 'ArrowDown'); assert.strictEqual(d.activeElement, rows()[0]);
    assert.deepStrictEqual(rows().map((x) => [0, 1].map((i) => window.getComputedStyle(btn(x, i)).display)), [['inline-block', 'inline-block'], ['none', 'none']], 'the row in focus shows its ✎ and bin');
    key(d.activeElement, 'ArrowDown'); assert.strictEqual(d.activeElement, rows()[1]); key(d.activeElement, 'ArrowDown'); assert.strictEqual(d.activeElement, find());
    key(find(), 'ArrowUp'); assert.strictEqual(d.activeElement, rows()[1]); key(d.activeElement, 'Escape'); assert.deepStrictEqual([box(), !!$('#menu')], [null, true], 'Escape on a row: back too');
    // Enter that ends a word an input method is composing is that word's: it opens nothing, and saves no name
    const composed = (n) => n.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true }));
    all(); give(); out.length = 0; composed(find()); assert.deepStrictEqual([!!box(), out.length], [true, 0]);
    key(rows()[1], 'F2'); rows()[1].querySelector('input').value = 'x'; composed(rows()[1].querySelector('input')); assert.deepStrictEqual([!!rows()[1].querySelector('input'), out.length], [true, 0]);
    all(); give(); type('fix'); out.length = 0; key(find(), 'Enter'); assert.deepStrictEqual([out.splice(0), $('#menu')], [[{ type: 'openRecent', key: 'codex:b' }], null]);
    all(); give(); out.length = 0; row('works6').click(); assert.deepStrictEqual([out.splice(0), $('#menu')], [[{ type: 'openRecent', key: 'claude:a' }], null]);
    // renamed in its row: ✎ or F2; Enter saves, Escape doesn't and leaves the list open; an empty name is refused
    all(); give(); out.length = 0; btn(row('dependabot fix'), 0).click();
    let r = rows()[1], f = r.querySelector('input'); assert.deepStrictEqual([f.value, d.activeElement, f.selectionStart, f.selectionEnd, line(r)], ['dependabot fix', f, 0, 14, 'Enter saves · Escape cancels']);
    r.click(); f.click(); assert.deepStrictEqual([!!box(), out.length], [true, 0], 'a click in a row being renamed opens nothing');
    f.value = 'x'; key(f, 'Escape'); assert.deepStrictEqual([!!box(), said(), out.length, d.activeElement, line(r)], [true, full, 0, r, null]);
    key(r, 'F2'); f = r.querySelector('input'); f.value = '  '; key(f, 'Enter'); assert.deepStrictEqual([line(r), r.querySelector('.d').classList.contains('err'), out.length], ['A name cannot be empty.', true, 0]);
    f.value = ' deps '; key(f, 'Enter'); assert.deepStrictEqual([out.splice(0), names()[1], r.querySelector('input')], [[{ type: 'renameListed', key: 'codex:b', title: 'deps' }], 'deps', null]);
    host({ type: 'listed', key: 'codex:b', title: 'deps' }); type('deps'); assert.deepStrictEqual([names(), r.title], [['deps'], 'deps\nCodex'], 'found by the new name'); type('');
    key(r, 'F2'); key(r.querySelector('input'), 'Enter'); assert.strictEqual(out.length, 0, 'its own name again: nothing to save');
    host({ type: 'listed', key: 'codex:b', title: 'dependabot fix', error: 'the session could not be renamed. EACCES' });
    assert.deepStrictEqual([names()[1], line(r), r.querySelector('.d').classList.contains('err')], ['dependabot fix', 'The session could not be renamed. EACCES', true], 'not saved: its name back, and why');
    // the same, and its bin pressed before the answer: the question gives way to why, and can be asked again
    btn(r, 1).click(); host({ type: 'listed', key: 'codex:b', title: 'dependabot fix', error: 'the session could not be renamed. EIO' });
    assert.deepStrictEqual([line(r), r.classList.contains('asking'), r.querySelectorAll('.sure').length], ['The session could not be renamed. EIO', false, 0]);
    btn(r, 1).click(); assert.strictEqual(line(r), 'Delete for good?'); host({ type: 'listed', key: 'codex:b', title: 'dependabot fix' }); assert.strictEqual(line(r), 'Delete for good?', 'saved: the question stays');
    key(d.activeElement, 'Escape'); assert.strictEqual(line(r), null);
    // one row at a time
    btn(rows()[0], 0).click(); btn(rows()[2], 0).click(); assert.deepStrictEqual(rows().map((x) => !!x.querySelector('input')), [false, false, true, false]);
    btn(rows()[1], 1).click(); assert.deepStrictEqual(rows().map((x) => [!!x.querySelector('input'), x.classList.contains('asking')]), [[false, false], [false, true], [false, false], [false, false]]);
    // deleted: asked in the row, Cancel focused; Escape and Cancel leave it
    const ask = (x) => [...x.querySelectorAll('.sure button')]; r = rows()[1];
    assert.deepStrictEqual([line(r), ask(r).map((b) => b.textContent), d.activeElement, ask(r)[0].title], ['Delete for good?', ['Delete', 'Cancel'], ask(r)[1], 'Codex\'s record of this session is removed from this machine and cannot be brought back.']);
    r.click(); assert.deepStrictEqual([!!box(), out.length], [true, 0], 'a click in it opens nothing');
    key(d.activeElement, 'Enter'); assert.deepStrictEqual([r.classList.contains('asking'), line(r), out.length, d.activeElement], [false, null, 0, r], 'Enter: Cancel');
    key(r, 'Delete'); key(d.activeElement, 'Escape'); assert.deepStrictEqual([!!box(), line(r), out.length], [true, null, 0]);
    key(r, 'Delete'); key(d.activeElement, 'ArrowLeft'); assert.strictEqual(d.activeElement, ask(r)[0]); key(d.activeElement, 'ArrowRight'); assert.strictEqual(d.activeElement, ask(r)[1]); key(d.activeElement, 'ArrowLeft'); key(d.activeElement, 'Enter');
    assert.deepStrictEqual([out.splice(0), line(r), ask(r)], [[{ type: 'deleteListed', key: 'codex:b', tab: false }], 'Deleting…', []]);
    r.click(); key(r, 'F2'); key(r, 'Delete'); btn(r, 0).click(); btn(r, 1).click(); assert.strictEqual(r.querySelector('input'), null); assert.deepStrictEqual([!!box(), out.length, line(r)], [true, 0, 'Deleting…'], 'nothing more with it meanwhile');
    host({ type: 'listed', key: 'codex:b', error: 'the session could not be deleted. EACCES' });
    assert.deepStrictEqual([line(r), r.classList.contains('asking'), names().length], ['The session could not be deleted. EACCES', false, 4]);
    // a tab opened on it since: asked again, saying so
    btn(r, 1).click(); ask(r)[0].click(); out.length = 0; host({ type: 'listed', key: 'codex:b', ask: true });
    assert.strictEqual(line(r), 'Delete for good? Its tab closes too.'); ask(r)[0].click(); assert.deepStrictEqual(out.splice(0), [{ type: 'deleteListed', key: 'codex:b', tab: true }]);
    host({ type: 'listed', key: 'codex:b', gone: true });
    assert.deepStrictEqual([names(), d.activeElement], [['works6', 'fix login', '(untitled)'], find()], 'gone, the focus in the search');
    btn(rows()[0], 1).click(); assert.deepStrictEqual([line(rows()[0]), ask(rows()[0])[0].title.split(' of ')[0]], ['Delete for good? Its tab closes too.', 'Claude Code\'s record']); key(d.activeElement, 'Escape');
    btn(rows()[1], 1).click(); assert.strictEqual(line(rows()[1]), 'Delete for good?', 'open in a tab that has switched away from it: that one stays'); key(d.activeElement, 'Escape');
    key(d, 'Escape'); assert.ok(!menuItems().some((i) => i.label === 'dependabot fix'), 'nor among those to go back to');
    // renamed, those to go back to have the new name; the last one deleted says there is none
    all(); give(S().slice(1, 2)); host({ type: 'listed', key: 'codex:b', title: 'deps' }); key(d, 'Escape'); assert.ok(menuItems().some((i) => i.label === 'deps'));
    all(); give(S().slice(1, 2)); host({ type: 'listed', key: 'codex:b', gone: true }); assert.deepStrictEqual(notes(), ['No past sessions in this folder.']);
    // none, or not read: said
    all(); give([]); assert.deepStrictEqual(notes(), ['No past sessions in this folder.']);
    all(); give([], ['claude', 'codex']); assert.deepStrictEqual(notes(), ['The sessions of Claude Code and Codex could not be read.']);
    all(); give(S().slice(0, 1), ['codex']); assert.deepStrictEqual([names(), notes()], [['works6'], ['The sessions of Codex could not be read.']]);
    // the profiles change meanwhile: it stays, and the list behind it follows once back
    all(); give(); $('#menu .newname').value = 'Kept'; host({ type: 'tabs', tabs: [A, B], active: 'a', profiles: [ACME, PERSONAL] }); assert.strictEqual(names().length, 4);
    key(d, 'Escape'); assert.deepStrictEqual([$('#menu').querySelectorAll('.has-sub').length, $('#menu .newname').value, d.activeElement.querySelector('.l').textContent], [2, 'Kept', 'All sessions…']);
    host({ type: 'tabs', tabs: [A, B], active: 'a', profiles: PROFILES });
    // Agents: Sessions…: it opens at once, over an open "+" list too, and again when it is there; Escape twice, and the focus is back
    key(d, 'Escape'); $('#input').focus(); out.length = 0; const cmd = () => host({ type: 'openNewTab', recent: true, all: true });
    cmd(); assert.deepStrictEqual([!!box(), d.activeElement, out.splice(0)], [true, find(), [{ type: 'allSessions' }]]);
    cmd(); assert.ok(box()); key(d.activeElement, 'Escape'); key(d.activeElement, 'Escape'); assert.strictEqual($('#menu'), null);
    host({ type: 'openNewTab', recent: true }); cmd(); assert.ok(box());
    // answers after it has closed draw nothing
    d.body.click(); assert.strictEqual($('#menu'), null); give(); host({ type: 'listed', key: 'codex:b', gone: true }); assert.strictEqual($('#menu'), null);
    out.length = 0;
  }
  // the sidebar, too narrow for a list beside its row: the mouse passing over a row opens none; its › or → opens it in the
  // list's place, the list hidden, its first row the way back; ← or that row go back, a level at a time (Sean,
  // 2026-12-10: "the drill down menu overlaps and it becomes really not usable")
  {
    const wide = window.innerWidth, narrow = (n) => { n.getBoundingClientRect = () => ({ top: 40, bottom: 64, height: 24, left: 8, right: 250, width: 242, x: 8, y: 40 }); };
    window.innerWidth = 258; out.length = 0;
    $('#add').click(); $$('#menu > .it').forEach(narrow);
    hover(row('claude (personal)'));
    assert.deepStrictEqual([$('#submenu'), row('claude (personal)').getAttribute('aria-expanded')], [null, 'false'], 'over a profile: nothing on the list');
    row('claude (personal)').querySelector('.chev').click();
    assert.deepStrictEqual([$('#menu').style.visibility, submenuItems().map((i) => i.label), d.activeElement], ['hidden', ['claude (personal)', 'default · Opus 5.5', 'Fable 5.1', 'Haiku 4.5'], submenuItems()[1].n],
      'its ›: the models in its place, the way back first, the first model focused');
    $$('#submenu > .it').forEach(narrow);
    hover(submenuItems()[2].n); assert.strictEqual($('#submenu2'), null, 'over a model: nothing on the models');
    key(submenuItems()[2].n, 'ArrowRight');
    assert.deepStrictEqual([$('#submenu').style.visibility, $$('#submenu2 .it .l').map((n) => n.textContent), d.activeElement.textContent], ['hidden', ['Fable 5.1', 'Low', 'High'], 'Low'], '→: its efforts in their place');
    $$('#submenu2 .it')[2].click(); assert.deepStrictEqual(out.pop(), { type: 'new', kind: 'claude', profile: 'p-1', model: 'fable', effort: 'high' }, 'picked there as anywhere');
    $('#add').click(); $$('#menu > .it').forEach(narrow); key(row('claude (personal)'), 'ArrowRight'); $$('#submenu > .it').forEach(narrow); key(submenuItems()[2].n, 'ArrowRight');
    key(d.activeElement, 'ArrowLeft');
    assert.deepStrictEqual([$('#submenu2'), $('#submenu').style.visibility, d.activeElement], [null, '', submenuItems()[2].n], '←: the models again, on the model');
    $('#submenu .it.back').click();
    assert.deepStrictEqual([$('#submenu'), $('#menu').style.visibility, d.activeElement], [null, '', row('claude (personal)')], 'the way back: the list again, on the profile');
    key(d.activeElement, 'Escape'); window.innerWidth = wide;
  }
  // a tab of middling width, as the model pill's list there (Sean, 2026-12-22): the mouse over a profile opens its models
  // beside it, as wide as the room; over a model, its efforts at the side of the models away from the profiles, which stay
  // in sight. With under 190 at that side the mouse opens none, as in the sidebar, and › or → draws them in the models'
  // place. From the "+" of the tab strip, at the left, and from the editor title bar's, at the right
  {
    const putBack = layOut({ menu: 243, submenu: 350, submenu2: 269 }, { add: [96, 8], 'nt-anchor': [860, 0] });
    const at = (n) => n && [n.style.left, n.style.width], style = (q, k) => window.getComputedStyle($(q)).getPropertyValue(k);
    /** Where the three lists are ([left, width made]; null: not open), in a window `width` wide, the mouse over a profile, then a model */
    const lists = (width, open) => {
      window.innerWidth = width; open(); hover(row('claude (personal)')); hover(submenuItems()[1].n);
      assert.deepStrictEqual(['#menu', '#submenu'].map((q) => $(q).style.visibility), ['', ''], 'none in another\'s place: ' + width);
      return ['#menu', '#submenu', '#submenu2'].map((q) => at($(q)));
    };
    const strip = () => $('#add').click(), bar = () => host({ type: 'openNewTab' });
    assert.deepStrictEqual(lists(1000, strip), [['96px', ''], ['338px', ''], ['687px', '']], 'a wide tab: side by side');
    assert.deepStrictEqual([$('#submenu').className, style('#submenu .hint', 'grid-area')], ['pop sub', ''], 'at its own width: a model\'s id beside its name'); d.body.click();
    assert.deepStrictEqual(lists(900, strip), [['96px', ''], ['338px', ''], ['687px', '205px']], 'the efforts as wide as the room past the models');
    assert.strictEqual($('#submenu2').className, 'pop sub tight'); d.body.click();
    assert.deepStrictEqual(lists(840, bar), [['589px', ''], ['240px', ''], ['8px', '233px']], 'the profiles at the right: past the models is their left, though their right has more room'); d.body.click();
    // under 190 past the models: none for the mouse, though there is room for them over the profiles
    assert.deepStrictEqual(lists(700, bar), [['449px', ''], ['100px', ''], null]); d.body.click();
    assert.deepStrictEqual(lists(860, strip), [['96px', ''], ['338px', ''], null]);
    // a model's ›: its efforts in the models' place, just as wide, so that the profiles stay in sight, and up from the
    // models' top (264) where they would go past the window's end; the way back first, to the model
    const inPlace = () => [at($('#submenu2')), $('#submenu2').style.top, $('#submenu2').className, $$('#submenu2 .it .l').map((n) => n.textContent), $('#submenu').style.visibility, $('#menu').style.visibility];
    submenuItems()[1].n.querySelector('.chev').click();
    assert.deepStrictEqual(inPlace(), [['338px', '350px'], '232px', 'pop sub drill tight', ['Fable 5.1', 'Low', 'High'], 'hidden', '']);
    for (const k of ['ArrowLeft', 'Escape']) {
      key(d.activeElement, k); assert.deepStrictEqual([$('#submenu2'), $('#submenu').style.visibility, d.activeElement], [null, '', submenuItems()[1].n], k + ': the models again, on the model');
      key(d.activeElement, 'ArrowRight'); assert.deepStrictEqual([at($('#submenu2')), d.activeElement.textContent], [['338px', '350px'], 'Low'], '→: as its ›');
    }
    hover(row('codex')); assert.deepStrictEqual([$('#submenu2'), $('#submenu').style.visibility], [null, ''], 'another profile, in reach: its models'); d.body.click();
    assert.deepStrictEqual(lists(605, strip), [['96px', ''], ['338px', '259px'], null], 'the models as wide as the room');
    // a list made narrower is as wide as it is made: a long word in it breaks, and a model's id goes under its name, where
    // it can't run into it
    assert.deepStrictEqual(['box-sizing', 'max-width', 'overflow-wrap'].map((k) => style('#submenu', k)), ['border-box', 'none', 'anywhere']);
    assert.strictEqual(style('#submenu .hint', 'grid-area'), '2 / 2 / auto / -1', 'the id: under the name');
    // its rows are higher so, and a profile can have more models than the window is high: it scrolls
    assert.deepStrictEqual(['max-height', 'overflow-y'].map((k) => style('#submenu', k)), ['calc(100vh - 26px)', 'auto'], 'every model within reach');
    submenuItems()[1].n.querySelector('.chev').click();
    assert.deepStrictEqual(inPlace(), [['338px', '259px'], '232px', 'pop sub drill tight', ['Fable 5.1', 'Low', 'High'], 'hidden', ''], 'the efforts no wider than the models, though they ask for 269'); d.body.click();
    assert.deepStrictEqual(lists(500, strip), [['55px', ''], ['297px', '195px'], null], 'the profiles moved left for the models'); d.body.click();
    // the sidebar: the models in the profiles' place and a model's efforts in theirs, at least as wide, nothing beside to keep in sight
    window.innerWidth = 300; strip(); hover(row('claude (personal)')); assert.strictEqual($('#submenu'), null);
    row('claude (personal)').querySelector('.chev').click(); submenuItems()[2].n.querySelector('.chev').click();
    assert.deepStrictEqual(['#submenu', '#submenu2'].map((q) => [$(q).className, at($(q)), $(q).style.minWidth, $(q).style.top]), [['pop sub drill', ['8px', ''], '243px', '36px'], ['pop sub drill', ['8px', ''], '350px', '36px']]);
    d.body.click(); putBack();
  }
  out.length = 0;
}

// ---- new-tab menu and close
$('#add').click();
assert.deepStrictEqual(menuItems().map((i) => i.label), NEW_ROWS);
assert.deepStrictEqual($$('#menu .mk .k').map((i) => i.className), ['k glyph m-claude', 'k glyph m-claude', 'k glyph m-claude', 'k glyph m-codex'], "each row carries its profile's mark");
pickItem('codex'); assert.deepStrictEqual(out.pop(), { type: 'new', kind: 'codex', profile: 'p-c' });
assert.strictEqual($('#menu'), null, 'menu closes after choosing');
$$('.tab .x')[1].click(); assert.deepStrictEqual(out.pop(), { type: 'close', sid: 'b' });
$('#t-model').click();
host({ type: 'tabs', tabs: [A], active: 'a' });
assert.strictEqual($$('.pane').length, 1, 'closed tab removes its pane');
assert($('#menu'), 'a tabs update for the same active tab leaves an open menu alone');
d.body.click();

// ---- fill (handoff), clear, and back to nothing
ev('a', { kind: 'fill', text: 'handed off' }); assert.strictEqual($('#input').value, 'handed off');
ev('a', { kind: 'clear' }); assert.strictEqual(paneA.querySelectorAll('.msg').length, 0);
// the last tab, in fast mode, paused: its toggle goes with it
host({ type: 'tabs', tabs: [with_(A, { fast: true, fastState: 'cooldown' })], active: 'a' });
assert.deepStrictEqual([$('#t-fast').hidden, $('#t-fast').className, $('#t-fast').getAttribute('aria-pressed'), /^Fast mode is paused /.test($('#t-fast').title)], [false, 'tb on cool', 'true', true]);
$('#t-mode').click();
host({ type: 'tabs', tabs: [], active: null });
assert.strictEqual($('#menu'), null, 'a menu does not outlive its tab');
assert(shown($('#empty')), 'empty state is visible with no tabs'); assert.strictEqual($('#input').disabled, true);
assert(!shown($('#meter')), 'with no tab there is no agent to report on');
assert.deepStrictEqual([$('#composer').className, $('#t-model .m').textContent, $('#t-mode').textContent], ['off', '', '']);
assert.deepStrictEqual([$('#t-fast').hidden, $('#t-fast').className, $('#t-fast').getAttribute('aria-pressed'), /^Fast mode is off\. /.test($('#t-fast').title)], [true, 'tb', 'false', true], 'no tab: no fast mode to toggle, and nothing left of the tab that went');
{ const sent = out.length; $('#t-fast').click(); assert.strictEqual(out.length, sent, 'a click on it with no tab asks for nothing'); }
// no New tab link: the + in the view's title bar opens the list (Sean, 2026-12-12: "why can't we just have a + icon next
// to the connection icon on the title?"), the host asking the page as the editor tab's + does
assert.deepStrictEqual([$$('#empty button').length, $('#e-new'), /#e-new|\.empty \.btns/.test(css)], [0, null, false], 'nothing above the sessions');
assert(!/No tab open here/.test($('#empty').textContent));
// little space above the sessions (Sean, 2026-12-12: "there's huge space before the New tab link and after, vertically, can we compact?")
{ const rule = (sel) => (css.match(new RegExp('\\n\\s*' + sel.replace(/[#.]/g, '\\$&') + ' \\{([^}]*)\\}')) || [])[1] || '';
  assert.deepStrictEqual([/padding: 6px 16px/.test(rule('.empty')), /margin-top: 0/.test(rule('#past'))], [true, true], 'the empty sidebar compact'); }
host({ type: 'openNewTab' }); assert.deepStrictEqual(menuItems().map((i) => i.label), NEW_ROWS, 'the title bar\'s +: the list, at the top right');
pickItem('claude (personal)'); assert.deepStrictEqual(out.pop(), { type: 'new', kind: 'claude', profile: 'p-1' });
// the sidebar with no tab: the past sessions of this folder under the two buttons, to search and open
assert.strictEqual($$('#past .row').length, 0, 'none until the host sends them');
host({ type: 'keep', keep: { on: false, line: '', hover: '' } }); assert.strictEqual($('#past .keep'), null, 'nor is the switch that keeps sign-ins drawn before its list');
host({ type: 'past', failed: [], sessions: [
  { key: 'claude:c1', kind: 'claude', title: 'gate run', when: '2m', open: false, file: '/home/me/.claude/projects/-w/c1.jsonl' },
  { key: 'codex:x1', kind: 'codex', title: 'hello', when: '26m', open: true },
  { key: 'claude:c2', kind: 'claude', title: 'supertrend', when: '1mo', open: false }] });
const rows = () => $$('#past .row').filter(shown).map((r) => [r.querySelector('.t').textContent, r.querySelector('.w').textContent, r.querySelector('.k').className]);
assert.deepStrictEqual(rows(), [['gate run', '2m', 'k glyph m-claude'], ['hello', 'open · 26m', 'k glyph m-codex'], ['supertrend', '1mo', 'k glyph m-claude']], 'each by name, agent and age; an open one says so');
assert.deepStrictEqual($$('#past .etab').map((b) => [b.textContent, b.title, b.classList.contains('on')]),
  [['Sessions', '3 sessions', true], ['Skills', '0 skills', false], ['Rules', '0 rules', false], ['MCP', '0 MCP servers', false], ['Agents', '0 agents', false], ['Commands', '0 commands', false]], 'the tabs by name, how many each has on hover; Sessions first');
assert.deepStrictEqual($$('#past .row').map((r) => r.title), ['gate run\n/home/me/.claude/projects/-w/c1.jsonl', 'hello', 'supertrend'], 'the name and, on hover, the file the transcript is in');
assert.deepStrictEqual($$('#past .row').map((r) => !!r.querySelector('.fork')), [true, false, true], 'a fork button on each Claude row; Codex cannot fork from here');
assert.strictEqual($$('#past .row')[0].querySelector('.fork').title, 'Fork: open a copy of this session in a new tab; this one is left as it is');
// ⑂ asks for the copy's name in place, as on an answer's line: Enter forks with it, Escape or a click elsewhere doesn't,
// and nothing in the box opens the row
{
  const row0 = () => $$('#past .row')[0], box = () => row0().querySelector('input.forkname');
  const kd = (k) => box().dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  row0().querySelector('.fork').click();
  assert.deepStrictEqual([out.splice(0), box() && box().value], [[], 'gate run (fork)'], 'a box with the name it would get; nothing sent, the row not opened');
  box().click(); assert.deepStrictEqual(out.splice(0), [], 'a click in the box opens nothing');
  kd('Escape'); assert.deepStrictEqual([!!box(), out.splice(0)], [false, []], 'Escape: no fork');
  row0().querySelector('.fork').click(); box().dispatchEvent(new window.FocusEvent('blur'));
  assert.deepStrictEqual([!!box(), out.splice(0)], [false, []], 'a click elsewhere: no fork');
  row0().querySelector('.fork').click(); box().value = 'gate run, second try'; kd('Enter');
  assert.deepStrictEqual([out.splice(0), !!box()], [[{ type: 'forkPast', key: 'claude:c1', title: 'gate run, second try' }], false], 'Enter: forked, with the name typed, and not the row\'s own open');
}
assert.deepStrictEqual($$('#past .row').map((r) => !!r.querySelector('.rename')), [true, true, true], 'every row can be renamed, Codex\'s too');
assert.strictEqual($$('#past .row')[1].querySelector('.rename').title, 'Rename this session');
$$('#past .row')[1].querySelector('.rename').click();
assert.deepStrictEqual(out.splice(0), [{ type: 'renamePast', key: 'codex:x1' }], 'the rename, and not the row\'s own open');
$('#past input').value = 'SUPER'; $('#past input').dispatchEvent(new window.Event('input'));
assert.deepStrictEqual(rows().map((r) => r[0]), ['supertrend'], 'typing filters by name');
$$('#past .row').filter(shown)[0].click(); assert.deepStrictEqual(out.pop(), { type: 'openPast', key: 'claude:c2' }, 'a click opens it');
$('#past input').value = ''; $('#past input').dispatchEvent(new window.Event('input'));
$('#past .refresh').click(); assert.deepStrictEqual(out.pop(), { type: 'pastRefresh' });
// no Settings row under them: the gear in the view's title bar opens those (Sean, 2026-12-26; note 101)
const endsWith = () => $('#past').lastChild.className;
assert.deepStrictEqual([endsWith(), $$('#past .settings').length], ['rows', 0], 'the rows, last');
// under the rows on the Sessions tab, the switch that trims big old transcripts (note 280): two words (Sean, 2026-12-26), which
// say on hover the size and the days it goes by; a session's row says on hover how big its file is and what was trimmed off it
{
  const line = () => $('#past .trim'), words = () => line().querySelector('.t'), sw = () => line().querySelector('[role="switch"]'), says = () => [words().textContent, sw().getAttribute('aria-checked')];
  assert.strictEqual(line(), null, 'a host that says nothing of it: no switch');
  const past = (trim) => host({ type: 'past', failed: [], sessions: [{ key: 'claude:c1', kind: 'claude', title: 'gate run', when: '2m', open: false, file: '/w/c1.jsonl', size: '21 MB, and 2 dated files up to 2026-12-08' }], trim });
  past({ enabled: false, days: 7, megabytes: 20 });
  assert.strictEqual($('#past .row').title, 'gate run\n/w/c1.jsonl\n21 MB, and 2 dated files up to 2026-12-08');
  assert.deepStrictEqual([says(), sw().getAttribute('aria-label'), endsWith(), sw().title], [['Trim transcripts', 'false'], 'Trim transcripts', 'trim', 'Off: click to turn on']);
  assert.strictEqual(words().title, 'A Claude session\'s transcript over 20 MB is trimmed to its last 7 days with the first message you send after a window reload, or after opening the session again. What is older moves to dated files, at most one for every 7 days: nothing is lost. Click to change the days or the size.');
  sw().click(); assert.deepStrictEqual(out.splice(0), [{ type: 'trimChoice', on: true }]);
  assert.deepStrictEqual(says()[1], 'false', 'as it is until the host says it changed');
  // the host's word changes the line alone: the list, its search and the keyboard stay where they are
  const row = $('#past .row'); sw().focus(); host({ type: 'trim', trim: { enabled: true, days: 14, megabytes: 50 } });
  assert.deepStrictEqual([says(), $('#past .row') === row, d.activeElement === sw()], [['Trim transcripts', 'true'], true, true]);
  assert.match(words().title, /over 50 MB is trimmed to its last 14 days .* at most one for every 14 days:/, 'its hover too');
  $('#past input').focus(); host({ type: 'trim', trim: { enabled: true, days: 14, megabytes: 60 } });
  assert.deepStrictEqual([/ over 60 MB is trimmed to its last 14 days /.test(words().title), d.activeElement === $('#past input')], [true, true], 'nor does it take the keyboard');
  sw().click(); assert.deepStrictEqual(out.splice(0), [{ type: 'trimChoice', on: false }]);
  words().click(); assert.deepStrictEqual(out.splice(0), [{ type: 'trimSettings' }], 'its words open the settings');
  // on no other tab; a change meanwhile shows once the sessions do
  const tab = (name) => $$('#past .etab').find((b) => b.textContent.startsWith(name)).click();
  tab('Skills'); assert.deepStrictEqual([line(), endsWith()], [null, 'rows']); host({ type: 'trim', trim: { enabled: false, days: 30, megabytes: 5 } }); assert.strictEqual(line(), null);
  tab('Sessions'); assert.deepStrictEqual([says()[1], / over 5 MB is trimmed to its last 30 days /.test(words().title)], ['false', true]); out.length = 0;
}
// under that one, the switch that keeps sign-ins in VS Code (note 140): all it says is the host's, and it moves only as the
// host says so
{
  const ABOUT = "The long-lived part of these sign-ins is kept in VS Code's storage, and their files hold only the next hour's token. With no VS Code window open for an hour, claude in a terminal can't use these tools until one is opened.";
  const line = () => $('#past .keep'), words = () => line().querySelector('.t'), sw = () => line().querySelector('[role="switch"]'), small = () => line().querySelector('.d');
  const trim = { enabled: false, days: 7, megabytes: 20 }, session = { key: 'claude:c1', kind: 'claude', title: 'gate run', when: '2m', open: false };
  const past = (keep, t = trim) => host({ type: 'past', failed: [], sessions: [session], trim: t || undefined, keep });
  past(undefined); assert.strictEqual(line(), null, 'a host that says nothing of it: no switch');
  past(null); assert.strictEqual(line(), null);
  past({ on: false, line: '', hover: '' });
  assert.deepStrictEqual([words().textContent, words().title, sw().getAttribute('aria-checked'), small()], ['Keep sign-ins in VS Code', ABOUT, 'false', null]);
  assert.deepStrictEqual([sw().getAttribute('aria-label'), sw().getAttribute('aria-describedby'), endsWith(), line().previousElementSibling.className], ['Keep sign-ins in VS Code', null, 'keep', 'trim']);
  out.length = 0; sw().click(); assert.deepStrictEqual(out.splice(0), [{ type: 'keepChoice', on: true }]);
  assert.strictEqual(sw().getAttribute('aria-checked'), 'false', 'as it is until the host says it changed');
  words().click(); assert.deepStrictEqual(out.splice(0), [{ type: 'keepSettings' }], 'its words open the setting');
  line().click(); assert.deepStrictEqual(out.splice(0), [], 'nothing between the words and the switch');
  // the host's word changes this row alone
  const row = $('#past .row'), other = $('#past .trim'), find = $('#past input'); find.value = 'gate'; sw().focus();
  host({ type: 'keep', keep: { on: true, line: 'Kept: Jira', hover: '' } });
  assert.deepStrictEqual([sw().getAttribute('aria-checked'), small().textContent, small().hasAttribute('title')], ['true', 'Kept: Jira', false]);
  assert.deepStrictEqual([$('#past .row') === row, $('#past .trim') === other, $('#past input') === find, find.value, d.activeElement === sw()], [true, true, true, 'gate', true]);
  assert.strictEqual(d.getElementById(sw().getAttribute('aria-describedby')), small(), 'the switch is described by the small line');
  find.value = ''; find.focus();
  host({ type: 'keep', keep: { on: true, line: 'Kept: <b>Jira</b>', hover: 'Acme: its tool is older than 0.3.0.' } });
  assert.deepStrictEqual([small().textContent, small().children.length, small().title, d.activeElement === find], ['Kept: <b>Jira</b>', 0, 'Acme: its tool is older than 0.3.0.', true], 'text, never HTML; nor does it take the keyboard');
  small().click(); assert.deepStrictEqual(out.splice(0), [], 'the small line does nothing');
  sw().click(); assert.deepStrictEqual(out.splice(0), [{ type: 'keepChoice', on: false }]);
  // gone, with the keyboard on it: the search box has it; and it comes again
  sw().focus(); host({ type: 'keep', keep: null }); assert.deepStrictEqual([line(), d.activeElement === find, endsWith()], [null, true, 'trim']);
  host({ type: 'keep', keep: null }); assert.strictEqual(line(), null);
  host({ type: 'keep', keep: { on: false, line: '', hover: '' } });
  assert.deepStrictEqual([endsWith(), line().previousElementSibling === other, $$('#past .keep').length], ['keep', true, 1]);
  host({ type: 'trim', trim }); assert.strictEqual(endsWith(), 'keep', 'still under the trim switch');
  // each change is drawn, whichever of the three comes alone: on, in another window, what is kept, then what isn't
  const changes = [{ on: true, line: '', hover: '' }, { on: true, line: 'Kept: Jira', hover: '' }, { on: true, line: 'Kept: Jira', hover: 'Acme' }];
  const drawn = changes.map((keep) => { host({ type: 'keep', keep }); return [sw().getAttribute('aria-checked'), small() && [small().textContent, small().title]]; });
  assert.deepStrictEqual(drawn, [['true', null], ['true', ['Kept: Jira', '']], ['true', ['Kept: Jira', 'Acme']]]);
  // on no other tab; a change meanwhile shows once the sessions do
  const tab = (name) => $$('#past .etab').find((b) => b.textContent.startsWith(name)).click();
  tab('Skills'); assert.strictEqual(line(), null);
  host({ type: 'keep', keep: { on: true, line: 'Waiting: the keyring is closed', hover: '' } }); assert.deepStrictEqual([line(), endsWith()], [null, 'rows']);
  tab('Sessions'); assert.deepStrictEqual([sw().getAttribute('aria-checked'), small().textContent], ['true', 'Waiting: the keyring is closed']);
  past({ on: false, line: '', hover: '' }, null); assert.deepStrictEqual([$('#past .trim'), endsWith()], [null, 'keep'], 'with no trim switch it still comes');
  // it looks as that one does, its small line under the words over the whole width, and wrapped rather than cut
  const sheet = [...d.querySelectorAll('style')].map((x) => x.textContent).join('\n');
  for (const sel of ['#past .trim, #past .keep {', '#past .trim:hover, #past .keep:hover {', '#past .trim .t, #past .keep .t {']) assert.ok(sheet.includes(sel), sel);
  assert.match(sheet, /#past \.keep \{ flex-wrap: wrap;/);
  assert.match(sheet, /#past \.keep \.d \{ flex-basis: 100%; font-size: 11px; color: var\(--vscode-descriptionForeground\); overflow-wrap: anywhere; \}/);
  out.length = 0;
}
// the Rules tab's rows as the host makes them (src/ruleLines.js) and VS Code hands them over: `set` has the settings
// that were made, `o` the rules in words that are others than these
const rulesOf = (set = {}, o = {}) => JSON.parse(JSON.stringify(require('../src/ruleLines').rows({ get: (key) => set[key], tab: null,
  own: { rule: 'File shares from Kim matter to me.\nLunch invites never do.' }, company: { name: 'Acme', topic: null, needsYou: { rule: 'All-hands mail is an announcement.' } }, ...o })));
// every list, as the host sends them, together each time (extension.js, sendPast); `o` has a test's own
const pastOf = (o) => ({ type: 'past', tab: 'sessions', failed: [], trim: { enabled: false, days: 7, megabytes: 20 }, sessions: [{ key: 'claude:c1', kind: 'claude', title: 'gate run', when: '2m', open: false }], skills: [
  { name: 'example-skill', source: 'this folder', description: 'An example skill.', file: '/w/.claude/skills/example-skill/SKILL.md', files: ['SKILL.md', 'references/reference.md', 'scripts/check.py'] },
  { name: 'trivialpowers:brainstorming', source: 'trivialpowers', description: 'Before creative work.', file: '/p/skills/brainstorming/SKILL.md', files: ['SKILL.md'] }],
  mcp: [{ name: 'jira', source: 'this folder', description: '/bin/jira-mcp', file: '/w/.mcp.json', line: 8, status: 'connected' }, { name: 'docs', source: 'codex', description: 'https://docs/mcp', file: '/c/config.toml', line: 3 }],
  agents: [], commands: [{ name: '/ship', source: 'this folder', description: 'Ship it.', file: '/w/.claude/commands/ship.md' }],
  rules: rulesOf(), ...o });
// the explorer's other tabs: what Claude Code (and Codex, for MCP) load here. A tab shows its list across the view; the
// choice is told to the host, which keeps it; the search searches the tab showing; a click opens the file, at its entry
// where known
host(pastOf());
const items = () => $$('#past .row').filter(shown).map((r) => [r.querySelector('.t').textContent, r.querySelector('.w').textContent]);
const etab = (name) => $$('#past .etab').find((b) => b.textContent.startsWith(name));
assert.deepStrictEqual($$('#past .etab').map((b) => b.title), ['1 session', '2 skills', '21 rules', '2 MCP servers', '0 agents', '1 command'], 'the rules: the lines, not their headings');
etab('Skills').click();
assert.deepStrictEqual($$('#past .row').map((r) => r.textContent), ['▸example-skillthis folder', 'trivialpowers:brainstormingtrivialpowers'], 'a row is its name and where it comes from, no more: what a skill is for is on hover alone');
assert.deepStrictEqual(out.splice(0), [{ type: 'explorerTab', tab: 'skills' }], 'the choice, to keep');
assert.deepStrictEqual([items(), $('#past input').placeholder, etab('Skills').classList.contains('on')], [[['example-skill', 'this folder'], ['trivialpowers:brainstorming', 'trivialpowers']], 'Search skills…', true], 'the skills, by name and where each comes from');
assert.strictEqual($$('#past .row')[0].title, 'example-skill\nAn example skill.\n/w/.claude/skills/example-skill/SKILL.md');
$$('#past .row')[1].click(); assert.deepStrictEqual(out.pop(), { type: 'open', target: '/p/skills/brainstorming/SKILL.md', listed: true }, 'a click opens its SKILL.md');
// a skill of more than its SKILL.md is a node: its files, under it, when opened
assert.deepStrictEqual($$('#past .row').map((r) => (r.querySelector('.tw') || {}).textContent || ''), ['▸', ''], 'a twisty on a skill with more files; none on one with SKILL.md alone');
$$('#past .row')[0].querySelector('.tw').click();
assert.strictEqual(out.length, 0, 'opening the node opens no file');
const files = () => $$('#past .file').filter(shown).map((r) => r.textContent);
assert.deepStrictEqual([files(), $$('#past .row')[0].querySelector('.tw').textContent], [['SKILL.md', 'references/reference.md', 'scripts/check.py'], '▾']);
$$('#past .file').filter(shown)[1].click(); assert.deepStrictEqual(out.pop(), { type: 'open', target: '/w/.claude/skills/example-skill/references/reference.md', listed: true }, 'a file opens');
$$('#past .row')[0].querySelector('.tw').click(); assert.deepStrictEqual(files(), [], 'and folds again');
$('#past input').value = 'brain'; $('#past input').dispatchEvent(new window.Event('input'));
assert.deepStrictEqual(items().map((r) => r[0]), ['trivialpowers:brainstorming'], 'the search searches the tab showing');
$('#past input').value = ''; $('#past input').dispatchEvent(new window.Event('input'));
etab('MCP').click(); out.length = 0;
assert.deepStrictEqual(items(), [['jira', 'this folder · connected'], ['docs', 'codex']], 'MCP servers, with how each is where a running tab can say');
assert.strictEqual($$('#past .row')[0].title, 'jira\n/bin/jira-mcp\n/w/.mcp.json:8');
$$('#past .row')[0].click(); assert.deepStrictEqual(out.pop(), { type: 'open', target: '/w/.mcp.json#L8', listed: true }, 'at the line its entry starts on');
$$('#past .row')[1].click(); assert.deepStrictEqual(out.pop(), { type: 'open', target: '/c/config.toml#L3', listed: true });
etab('Agents').click(); out.length = 0;
assert.deepStrictEqual([items(), $('#past .none').textContent], [[], 'No agents here.'], 'an empty tab says so');
etab('Commands').click(); out.length = 0;
assert.deepStrictEqual(items(), [['/ship', 'this folder']]);
// the Rules tab (note 613): a line for each rule that code puts something in Needs you by, and for each that the small
// models go by, under headings that say which of the two decides; each with its switch
etab('Rules').click(); out.length = 0;
{
  const problems = [], hear = (e) => problems.push(e.message); window.addEventListener('error', hear);
  const line = (id) => $$('#past .row.rule').find((r) => r.dataset.id === id), sw = (id) => line(id).querySelector('.sw');
  const isOn = (r) => (r.querySelector('.sw') ? r.querySelector('.sw').getAttribute('aria-checked') : 'no switch');
  const drawn = () => $$('#past .rows > *').filter(shown).map((r) => (r.classList.contains('rhead') ? '# ' : '') + [r.querySelector('.t').textContent, r.querySelector('.w').textContent, isOn(r)].join('|'));
  // each line once, under its heading, with its switch: its name, whose it is, on or off
  assert.deepStrictEqual(drawn(), [
    '# Topic|AI|no switch', "Names each tab's work||true",
    '# To-dos|AI|no switch', 'Alerts for to-dos that say when||true', 'Offers a to-do under an answer||true',
    '# Needs you in Teams|code|no switch', 'One-to-one chats||true', '@mentions of you in group chats||true', 'Every new message in group chats||false', '@mentions of you in channels||true',
    '# Needs you in Email|code|no switch', 'Email to you from a person||true', 'Emails like ones you picked|yours|no switch',
    '# Needs you in Jira|code|no switch', 'Mentions of you||true', 'Tickets assigned to you||true', 'Comments on your tickets||true', 'Tickets you reported||true',
    '# Needs you in Confluence|code|no switch', 'Mentions of you||true', 'Comments on your pages||true',
    '# Needs you in Repos|code|no switch', 'Reviews asked of you||true', 'Your own PRs that need you||true',
    '# Then, in Teams and Email|AI|no switch', 'A TL;DR on each row||true', 'What asks nothing leaves Needs you||true',
    'File shares from Kim matter to me. Lunch invites never do.|yours|true', 'All-hands mail is an announcement.|Acme|true']);
  assert.deepStrictEqual($$('#past .row').map((r) => r.textContent), rulesOf().map((r) => (r.heading ? r.heading + r.by : r.name + r.whose)), 'and no more: what a rule lets in is on hover alone');
  assert.deepStrictEqual($$('#past .row.rule').map((r) => [r.dataset.id, r.title]), rulesOf().filter((r) => r.id).map((r) => [r.id, r.hover]), 'each by its id, and on hover all it says');
  assert.deepStrictEqual($$('#past .rule.off').map((r) => r.dataset.id), ['teams.everyMessage'], 'dim: the one that is off');
  // a rule's row with its switch is left as it is: no room kept for its name, and whose it is doesn't give way
  const ruled = window.getComputedStyle(line('teams.everyMessage').querySelector('.t')), by = window.getComputedStyle(line('teams.everyMessage').querySelector('.w'));
  assert.deepStrictEqual([ruled.minWidth, by.flexShrink], ['auto', '0']);
  assert.strictEqual($('#past input').placeholder, 'Search rules…');
  // as it was drawn for Sean: a heading small and heavier, with room above it, that doesn't light up, as it opens
  // nothing; a line set in under it, its name with the room there is, whose it is with 40% of the row at most, each cut
  // at its end
  {
    const look = (n, ...of) => of.map((k) => window.getComputedStyle(n)[k]), CUT = ['overflow', 'textOverflow', 'whiteSpace'], cut = ['hidden', 'ellipsis', 'nowrap'];
    const head = $('#past .rhead'), kim = line('words.own');
    assert.deepStrictEqual([look(head, 'paddingTop', 'cursor'), look(head.querySelector('.t'), 'fontSize', 'fontWeight'), look(kim, 'paddingLeft', 'cursor')], [['9px', 'default'], ['11px', '600'], ['12px', 'pointer']]);
    assert.ok(/#past \.row\.rhead:hover \{ background: none; \}/.test(css));
    assert.deepStrictEqual([look(kim.querySelector('.t'), 'flexGrow', 'flexBasis', ...CUT), look(kim.querySelector('.w'), 'flexGrow', 'flexShrink', 'maxWidth', ...CUT)], [['1', '0%', ...cut], ['0', '0', '40%', ...cut]]);
    assert.deepStrictEqual([shown(line('tldr').querySelector('.w')), shown(kim.querySelector('.w'))], [false, true], 'nobody\'s: its name has that room too');
  }
  // a switch says which line, and on or off, and nothing more: no setting, nor the row's own click; it shows what is in
  // force until the host's rows say otherwise. Read out, it says its heading too, as two lines are "Mentions of you"
  const tell = (rows) => host({ type: 'rules', rules: rows }), JIRA_OFF = { 'jira.needsYou.mentions': false };
  assert.deepStrictEqual(['jira.mentions', 'confluence.mentions', 'words.company'].map((id) => sw(id).getAttribute('aria-label')),
    ['Needs you in Jira: Mentions of you', 'Needs you in Confluence: Mentions of you', 'Then, in Teams and Email: All-hands mail is an announcement.']);
  // and all its own line says on hover, that of one held by another too
  for (const set of [{ 'agents.needsYouTldr.enabled': false }, {}]) {
    tell(rulesOf(set)); assert.deepStrictEqual($$('#past .sw').map((b) => b.getAttribute('aria-description')), rulesOf(set).filter((r) => r.on !== undefined).map((r) => r.hover));
  }
  sw('jira.mentions').click(); assert.deepStrictEqual(out.splice(0), [{ type: 'ruleSwitch', id: 'jira.mentions', on: false }]);
  sw('jira.mentions').querySelector('.knob').click(); assert.deepStrictEqual(out.splice(0), [{ type: 'ruleSwitch', id: 'jira.mentions', on: false }], 'its knob the same');
  sw('teams.everyMessage').click(); assert.deepStrictEqual(out.splice(0), [{ type: 'ruleSwitch', id: 'teams.everyMessage', on: true }]);
  assert.deepStrictEqual(['jira.mentions', 'teams.everyMessage'].map((id) => [isOn(line(id)), line(id).classList.contains('off')]), [['true', false], ['false', true]], 'as they were');
  tell(rulesOf(JIRA_OFF));
  assert.deepStrictEqual([$$('#past .rule.off').map((r) => r.dataset.id), isOn(line('jira.mentions')), isOn(line('confluence.mentions'))], [['teams.everyMessage', 'jira.mentions'], 'false', 'true'], 'the host\'s word: that line alone');
  sw('jira.mentions').click(); assert.deepStrictEqual(out.splice(0), [{ type: 'ruleSwitch', id: 'jira.mentions', on: true }], 'and back');
  // a click on a line's name, whose it is or beside them opens its rule, of a line with no switch too: by its id, as
  // the host knows how each opens. A heading opens nothing
  for (const [id, on] of [['teams.oneToOne', '.t'], ['words.company', '.w'], ['email.picked', '.t']]) { line(id).querySelector(on).click(); assert.deepStrictEqual(out.splice(0), [{ type: 'ruleOpen', id }]); }
  line('tldr').click(); assert.deepStrictEqual(out.splice(0), [{ type: 'ruleOpen', id: 'tldr' }]);
  for (const h of $$('#past .rhead')) { h.click(); h.querySelector('.t').click(); h.querySelector('.w').click(); }
  assert.deepStrictEqual([$$('#past .rhead').length, out.splice(0)], [8, []]);
  // a line that is held, as the one it hangs on is off: dim, its switch showing its own on or off, to no click, and
  // saying which to switch on first; the one it hangs on can be clicked
  const TLDR_OFF = { 'agents.needsYouTldr.enabled': false }, FIRST = 'Switch on "A TL;DR on each row" first';
  const looks = (id) => { const b = sw(id); return [line(id).classList.contains('off'), isOn(line(id)), b.classList.contains('on'), b.disabled, b.title]; };
  tell(rulesOf({ ...TLDR_OFF, 'agents.needsYouFilter.enabled': false }));
  assert.deepStrictEqual(['tldr', 'notForYou', 'words.own', 'words.company', 'topic'].map(looks), [[true, 'false', false, false, 'Off: click to turn on'],
    [true, 'false', false, true, FIRST], [true, 'true', true, true, FIRST], [true, 'true', true, true, FIRST], [false, 'true', true, false, 'On: click to turn off']]);
  for (const id of ['notForYou', 'words.own']) {
    sw(id).click(); sw(id).querySelector('.knob').click();
    assert.deepStrictEqual(out.splice(0), [], id + ': no click on it, or on its knob, does anything');
    // browsers don't run what a disabled button listens to, but some take a click in it on to the row
    const b = sw(id), deaf = b.cloneNode(true); b.replaceWith(deaf);
    for (const n of [deaf, deaf.querySelector('.knob')]) n.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    assert.deepStrictEqual(out.splice(0), [], id + ': nor does the row, for one that comes up to it');
    line(id).querySelector('.t').click(); assert.deepStrictEqual(out.splice(0), [{ type: 'ruleOpen', id }], 'its name opens it as ever');
  }
  // his own while there is none, which has no switch: dim all the same
  tell(rulesOf(TLDR_OFF, { own: null }));
  assert.deepStrictEqual([line('words.own').classList.contains('off'), isOn(line('words.own'))], [true, 'no switch']);
  tell(rulesOf({}, { own: null }));
  assert.deepStrictEqual([line('words.own').classList.contains('off'), $$('#past .sw').filter((b) => b.disabled).length], [false, 0], 'nothing is held any more');
  // the search finds a line by its name, which is the whole text of a rule in words, by what it says on hover, by its
  // heading and by whose it is; a heading is there while a line under it is
  const find = (q) => { $('#past input').value = q; $('#past input').dispatchEvent(new window.Event('input')); return drawn().map((x) => x.split('|')[0]); };
  const MORE = { tab: { id: 't1', title: 'works4', rule: { rule: 'Use the session name.', words: 0 } },
    company: { name: 'Acme', topic: { rule: 'Name it after the ticket.', words: 8 }, needsYou: { rule: 'All-hands mail is an announcement.' } } };
  const KIM = ['# Then, in Teams and Email', 'File shares from Kim matter to me. Lunch invites never do.'];
  tell(rulesOf({}, MORE));
  assert.deepStrictEqual([find('kim'), find('ME. LUNCH')], [KIM, KIM], 'by its text, over the end of a line too');
  assert.deepStrictEqual(find('jira'), ['# Needs you in Jira', 'Mentions of you', 'Tickets assigned to you', 'Comments on your tickets', 'Tickets you reported']);
  assert.deepStrictEqual(find('jira mentions'), ['# Needs you in Jira', 'Mentions of you'], 'by its heading and its name together: not the one under Confluence');
  assert.deepStrictEqual(find('acme'), ['# Topic', 'Name it after the ticket. · up to 8 words', '# Then, in Teams and Email', 'All-hands mail is an announcement.']);
  assert.deepStrictEqual([find('closed'), find('inbox')], [['# Needs you in Jira', 'Tickets you reported', '# Needs you in Repos', 'Reviews asked of you'], ['# Needs you in Email', 'Email to you from a person', 'Emails like ones you picked',
    '# Then, in Teams and Email', 'What asks nothing leaves Needs you']], 'by what it lets in, and until when; or by what it says');
  assert.deepStrictEqual([find('this tab'), find('zzz')], [['# Topic', 'Use the session name.'], []]);
  assert.strictEqual(find('').length, 31, 'cleared: the 23 lines and the eight headings');
  // their switches keep no place free on a line with none, nor on a heading: that is the Skills tab's, below
  { const none = $$('#past .rows > .row').filter((r) => !r.querySelector('.sw')).map((r) => window.getComputedStyle(r.querySelector('.w')).marginRight);
    assert.ok(none.length > 7 && $('#past .rows .sw')); assert.deepStrictEqual([...new Set(none)].map((m) => parseFloat(m) || 0), [0]); }
  // told again while they show, alone or with every list (the view comes back, ↻, the skill catalog's list arrives),
  // the rows alone are drawn again, and each tab's number: the list stays where it was scrolled, the search as it is,
  // and the keyboard on the switch it was on, by its line and not its place in the list, which isn't scrolled to it
  const list = $('#past .rows'), numbers = () => $$('#past .etab').map((b) => b.title), nth = (n) => ({ name: 'x' + n, source: 'yours', description: '', file: '/x' + n });
  const OTHERS = { sessions: [], skills: [nth(1)], mcp: [nth(1)], agents: [nth(1), nth(2), nth(3)], commands: [nth(1), nth(2)] };
  const NO_JIRA = { 'agenticWorks.jira.enabled': false };
  // whether the list that shows is the same one after what is told, with the very rows it had
  const keeps = (told) => { const of = $('#past .rows'), rows = [...of.children]; told(); return $('#past .rows') === of && of.children.length === rows.length && rows.every((r, i) => of.children[i] === r); };
  for (const [send, shows] of [[tell, (rules) => ['1 session', '2 skills', rules, '2 MCP servers', '0 agents', '1 command']],
    [(rules) => host(pastOf({ tab: 'rules', ...OTHERS, rules })), (rules) => ['0 sessions', '1 skill', rules, '1 MCP server', '3 agents', '2 commands']]]) {
    tell(rulesOf()); find('jira');
    const was = sw('jira.comments'), proto = window.HTMLElement.prototype, focus = proto.focus, asked = [];
    list.scrollTop = 140; was.focus(); assert.strictEqual(d.activeElement === was, true);
    proto.focus = function (o) { asked.push([this.getAttribute('aria-label'), !!o && o.preventScroll]); return focus.call(this, o); };
    try {
      for (const [rows, label] of [[rulesOf({}, { tab: MORE.tab }), '22 rules'], [rulesOf({ 'agenticWorks.teams.enabled': false }), '11 rules']]) {
        send(rows);
        assert.deepStrictEqual([$('#past .rows') === list, $('#past .rows').scrollTop, numbers(), $('#past input').value, drawn().length], [true, 140, shows(label), 'jira', 5]);
        assert.deepStrictEqual([d.activeElement === sw('jira.comments'), was.isConnected, asked.splice(0)], [true, false, [['Needs you in Jira: Comments on your tickets', true]]], label);
      }
    } finally { proto.focus = focus; }
    // the keyboard in the search: it stays there, with its cursor, and the search looks in the new rows
    const box = $('#past input'); box.focus(); box.setSelectionRange(2, 3);
    send(rulesOf({ 'jira.needsYou.comments': false }));
    assert.deepStrictEqual([$('#past input') === box, box.value, d.activeElement === box, box.selectionStart, box.selectionEnd], [true, 'jira', true, 2, 3]);
    assert.deepStrictEqual(drawn(), ['# Needs you in Jira|code|no switch', 'Mentions of you||true', 'Tickets assigned to you||true', 'Comments on your tickets||false', 'Tickets you reported||true']);
    find('');
    // the line gone (Jira is off), its switch gone (his own rule is dropped) or held: the keyboard has nothing to stay
    // on, and no error comes of it
    for (const [id, set, o] of [['jira.comments', NO_JIRA], ['words.own', {}, { own: null }], ['notForYou', TLDR_OFF]]) {
      send(rulesOf()); sw(id).focus(); assert.strictEqual(d.activeElement === sw(id), true);
      send(rulesOf(set, o)); assert.deepStrictEqual([d.activeElement === d.body, problems], [true, []], id);
    }
    // none, as when they couldn't be made: it says so, as the other lists do, and they are back with the next
    for (const none of [[], undefined]) {
      send(none); assert.deepStrictEqual([[...list.children].map((n) => [n.className, n.textContent]), etab('Rules').title], [[['none', 'No rules here.']], '0 rules']);
      send(rulesOf()); assert.deepStrictEqual([drawn().length, $('#past .none')], [29, null]);
    }
    // the same ones, as they come twice and more with each click: nothing but the numbers is drawn. So a press that
    // they come in the middle of is a click; a browser makes none of one whose switch is gone by the time it is let go
    host(pastOf({ tab: 'rules', rules: rulesOf(JIRA_OFF) }));
    const down = sw('jira.comments'), kept = keeps(() => send(rulesOf(JIRA_OFF))); if (sw('jira.comments') === down) down.click();
    assert.deepStrictEqual(out.splice(0), [{ type: 'ruleSwitch', id: 'jira.comments', on: false }], 'the press posts');
    assert.deepStrictEqual([kept, isOn(line('jira.mentions')), numbers()], [true, 'false', shows('21 rules')], 'the very same rows');
    // one word is as much a change as a switch is: another tab in front whose rule says the same, then its name alone,
    // then the company's. What shows is what was told last, and a click is of the tab whose line shows
    const tab2 = { ...MORE.tab, id: 't2' }, tab3 = { ...tab2, title: 'works5' };
    for (const o of [MORE, { ...MORE, tab: tab2 }, { ...MORE, tab: tab3 }, { tab: tab3, company: { ...MORE.company, name: 'Acme Works' } }]) {
      const told = rulesOf({}, o); send(told);
      assert.deepStrictEqual($$('#past .rule').map((r) => [r.dataset.id, r.textContent, r.title]), told.filter((r) => r.id).map((r) => [r.id, r.name + r.whose, r.hover]));
    }
    sw('topic.tab:t2').click(); assert.deepStrictEqual(out.splice(0), [{ type: 'ruleSwitch', id: 'topic.tab:t2', on: false }]);
  }
  // every list with another tab named, the one that the host has kept: that tab is gone to, and drawn whole. So is this
  // one from another, its rules the ones it last had or not; and on a page with no list yet, told its rules before
  const at = () => [$('#past .etab.on').title, $('#past input').placeholder, $('#past input').value, items().map((r) => r[0])];
  find('work'); sw('topic').focus();
  host(pastOf({ tab: 'skills' })); assert.deepStrictEqual([at(), numbers()], [['2 skills', 'Search skills…', 'work', ['trivialpowers:brainstorming']], ['1 session', '2 skills', '21 rules', '2 MCP servers', '0 agents', '1 command']]);
  host(pastOf({ tab: 'rules' })); assert.deepStrictEqual(at(), ['21 rules', 'Search rules…', 'work', ['Topic', "Names each tab's work"]]);
  host(pastOf({ tab: 'skills' })); host(pastOf({ tab: 'rules', rules: rulesOf({}, { tab: MORE.tab }) }));
  assert.deepStrictEqual(at(), ['22 rules', 'Search rules…', 'work', ['Topic', "Names each tab's work", 'Use the session name.']], "the tab's own by the tab's name, works4"); find('');
  assert.strictEqual(keeps(() => tell(rulesOf({}, { tab: MORE.tab }))), true, 'and those told next, if they are the same, aren\'t drawn');
  {
    const q = page(ICONS); q.w.addEventListener('error', hear); q.host({ type: 'rules', rules: rulesOf() });
    assert.deepStrictEqual([q.$('#past').hidden, q.$('#past').children.length], [true, 0], 'no list has come: nothing yet');
    q.host(pastOf({ tab: 'rules' }));
    assert.deepStrictEqual([q.$('#past').hidden, q.$('#past .etab.on').title, q.$$('#past .etab').length, q.$$('#past .rule').length, q.$('#past input').placeholder], [false, '21 rules', 6, 21, 'Search rules…']);
    q.w.close();
  }
  // told while another tab shows (each chat that comes in front tells them): the number alone is written. That tab's
  // list is the one it was, where it was scrolled, and the keyboard where it was; the rules are there once their tab is
  // picked
  for (const name of ['Sessions', 'Skills', 'MCP', 'Agents', 'Commands']) {
    host(pastOf()); etab(name).click();
    const of = $('#past .rows'), on = $('#past .rename') || etab(name); of.scrollTop = 140; on.focus();
    const kept = keeps(() => tell(rulesOf(NO_JIRA)));
    assert.deepStrictEqual([of.children.length > 0, kept, of.scrollTop, d.activeElement === on, $('#past .etab.on').textContent], [true, true, 140, true, name], name);
    assert.deepStrictEqual(numbers(), ['1 session', '2 skills', '15 rules', '2 MCP servers', '0 agents', '1 command'], name);
    // picked, their tab goes on from there: the same ones told aren't drawn, and those from before the change are
    etab('Rules').click(); assert.strictEqual($$('#past .rule').length, 15, name);
    assert.strictEqual(keeps(() => tell(rulesOf(NO_JIRA))), true, name);
    tell(rulesOf()); assert.strictEqual($$('#past .rule').length, 21, name);
  }
  window.removeEventListener('error', hear); assert.deepStrictEqual(problems, [], 'no error in the page');
}
etab('Commands').click(); out.length = 0;
host({ type: 'past', tab: 'skills', failed: [], sessions: [], skills: [{ name: 'x', source: 'yours', description: '', file: '/x' }], mcp: [{ name: 'probe', source: 'yours', description: '/bin/probe' }], agents: [], commands: [] });
assert.deepStrictEqual([items(), etab('Skills').classList.contains('on')], [[['x', 'yours']], true], 'the host\'s kept tab, when the list comes again');
// on hover, a line for each thing known of it and none for what isn't: one with no description, one with no file
assert.strictEqual($('#past .row').title, 'x\n/x');
etab('MCP').click(); out.length = 0; assert.strictEqual($('#past .row').title, 'probe\n/bin/probe');
// the company's copied skills: ordinary rows, each with a switch at the row's right edge; an off one dimmed;
// core ones say so, and a note says what the home holds that the switch doesn't; no header line, no All on or All off
host({ type: 'past', tab: 'skills', failed: [], sessions: [], mcp: [], agents: [], commands: [], skills: [
  { name: 'acme-core', source: 'Acme', description: 'Core.', file: '/s/acme-core/SKILL.md', files: ['SKILL.md'], company: { on: true, core: true, note: '' } },
  { name: 'acme-extra', source: 'Acme', description: 'Extra.', file: '/s/acme-extra/SKILL.md', files: ['SKILL.md'], company: { on: false, core: false, note: '' } },
  { name: 'acme-kept', source: 'Acme', description: '', file: '/h/.claude/skills/acme-kept/SKILL.md', files: ['SKILL.md'], company: { on: false, core: true, note: 'edited; left in place' } },
  { name: 'x', source: 'yours', description: '', file: '/x' }] });
assert.strictEqual($('#past .cohd'), null, 'no header line');
assert.deepStrictEqual(items(), [['acme-core', 'core'], ['acme-extra', ''], ['acme-kept', 'core · edited; left in place'], ['x', 'yours']]);
// each switch is Agentic Works' one switch (note 101; Sean, 2026-12-20: "moreve On pill styles"): a knob and no word, on
// with its class, and a screen reader told on or off with the skill's name
const swOf = (r) => { const b = r.querySelector('button.sw'); return b && [b.textContent, b.querySelectorAll('.knob').length, b.classList.contains('on'), b.getAttribute('role'), b.getAttribute('aria-checked'), b.getAttribute('aria-label')]; };
assert.deepStrictEqual($$('#past .row').map((r) => [r.classList.contains('off'), swOf(r)]),
  [[false, ['', 1, true, 'switch', 'true', 'acme-core']], [true, ['', 1, false, 'switch', 'false', 'acme-extra']], [true, ['', 1, false, 'switch', 'false', 'acme-kept']], [false, null]],
  'each switch: a knob, no word; a row with no switch (yours) has none');
assert(css.trimEnd().endsWith("/* the switch's end */"), "the switch's rules come last, so a button rule of the page (the index panel's head) cannot restyle a switch");
out.length = 0;
$$('#past .row')[1].querySelector('button.sw').click();
assert.deepStrictEqual(out.splice(0), [{ type: 'skillChoice', ids: ['acme-extra'], on: true }], 'a switch: its skill, and no file opened');
$$('#past .row')[0].click(); assert.deepStrictEqual(out.pop(), { type: 'open', target: '/s/acme-core/SKILL.md', listed: true }, 'the row still opens its SKILL.md');
// the company's skill catalog is a server: its row is in the MCP list, with its switch
{
  const DOCS = { name: 'Acme docs', source: 'Acme', description: 'The docs.\nhttp https://mcp.example.com/mcp', file: '/h/.claude.json', line: 0 };
  const send = (catalog, o) => host({ type: 'past', tab: 'mcp', failed: [], sessions: [], skills: [], agents: [], commands: [], mcp: [{ ...DOCS, ...o, catalog: { id: 'acme-mcp', on: true, note: '', ...catalog } },
    { name: 'jira', source: 'yours', description: '/bin/jira', file: '/w/.mcp.json', line: 8, status: 'failed' }] });
  const it = () => $$('#past .row')[0], sw = () => it().querySelector('button.sw');
  const is = () => [items()[0], it().classList.contains('off'), sw().getAttribute('aria-checked'), sw().getAttribute('aria-label')];
  send({}, { status: 'connected' });
  assert.deepStrictEqual(is(), [['Acme docs', 'Acme · connected'], false, 'true', 'Acme docs']);
  assert.deepStrictEqual([items()[1], it().querySelector('.w').className, it().title], [['jira', 'yours · failed'], 'w st-connected', 'Acme docs\nThe docs.\nhttp https://mcp.example.com/mcp\n/h/.claude.json']);
  send({ note: 'not connected yet' });
  assert.deepStrictEqual(is(), [['Acme docs', 'not connected yet · Acme'], false, 'true', 'Acme docs']);
  send({ on: false });
  assert.deepStrictEqual(is(), [['Acme docs', 'Acme'], true, 'false', 'Acme docs']);
  send({ on: false, note: 'still in Claude Code' }, { status: 'needs-auth' });
  assert.deepStrictEqual(is(), [['Acme docs', 'still in Claude Code · Acme · needs-auth'], true, 'false', 'Acme docs']);
  // where a narrow side bar has no room for all that, its words give way and are cut: the name keeps some of its room,
  // and the switch stays whole
  const styled = (sel) => window.getComputedStyle(it().querySelector(sel)), w = styled('.w');
  assert.deepStrictEqual([styled('.t').minWidth, w.flexShrink, w.overflow, w.textOverflow, w.whiteSpace, styled('.sw').flexShrink],
    ['16px', '1', 'hidden', 'ellipsis', 'nowrap', '0']);
  out.length = 0; sw().click();
  assert.deepStrictEqual(out.splice(0), [{ type: 'catalogChoice', id: 'acme-mcp', on: true }], 'its switch: the server\'s, and nothing opened');
  send({});
  sw().click();
  assert.deepStrictEqual(out.splice(0), [{ type: 'catalogChoice', id: 'acme-mcp', on: false }]);
  it().click();
  assert.deepStrictEqual(out.splice(0), [{ type: 'open', target: '/h/.claude.json', listed: true }]);
  send({}, { file: '' }); it().click();
  assert.deepStrictEqual(out.splice(0), [], 'no file to open');
}
// claude.ai's skills and each plugin's (Sean, 2026-12-24: "there will be 'anthropic-skills' parent node, then, the skill
// under the node"): after the rest, under a node of their group's name, closed the first time, each by its own name
{
  const send = () => host({ type: 'past', tab: 'skills', failed: [], sessions: [], mcp: [], agents: [], commands: [], skills: [
    { name: 'anthropic-skills:docs', label: 'docs', source: 'claude.ai', description: 'Living docs.', file: '/s/docs/SKILL.md', files: ['SKILL.md'], group: 'anthropic-skills' },
    { name: 'anthropic-skills:pdf', label: 'pdf', source: 'claude.ai', description: 'Pages.', file: '/s/pdf/SKILL.md', files: ['SKILL.md', 'forms.md'], group: 'anthropic-skills' },
    { name: 'mine', source: 'yours', description: '', file: '/m', files: ['SKILL.md'] },
    { name: 'packs:plan', label: 'plan', source: 'packs', description: 'Plans.', file: '/p/plan/SKILL.md', files: ['SKILL.md'], group: 'packs' }] });
  const find = (q) => { $('#past input').value = q; $('#past input').dispatchEvent(new window.Event('input')); };
  const at = (t) => $$('#past .row').find((r) => r.querySelector('.t').textContent === t), tw = (t) => at(t).querySelector('.tw');
  const open = [['mine', 'yours'], ['anthropic-skills', 'claude.ai · 2'], ['docs', ''], ['pdf', ''], ['packs', '1']];
  send(); out.length = 0;
  assert.deepStrictEqual([items(), tw('anthropic-skills').textContent], [[['mine', 'yours'], ['anthropic-skills', 'claude.ai · 2'], ['packs', '1']], '▸'], 'closed, with their count');
  at('anthropic-skills').click();
  assert.deepStrictEqual([items(), tw('anthropic-skills').textContent, tw('packs').textContent, out.splice(0)], [open, '▾', '▸', []], 'opened by its row: that one alone');
  assert.strictEqual(at('docs').title, 'anthropic-skills:docs\nLiving docs.\n/s/docs/SKILL.md', 'its whole name on hover');
  at('docs').click(); assert.deepStrictEqual(out.splice(0), [{ type: 'open', target: '/s/docs/SKILL.md', listed: true }]);
  tw('pdf').click(); assert.deepStrictEqual(files(), ['SKILL.md', 'forms.md'], 'its files under it');
  const inset = (n) => window.getComputedStyle(n).paddingLeft;
  assert.deepStrictEqual([at('mine'), at('anthropic-skills'), at('docs'), $$('#past .file').find(shown)].map(inset), ['4px', '4px', '16px', '38px'], 'set in under the node, its files under it');
  send(); assert.deepStrictEqual([items(), files()], [open, ['SKILL.md', 'forms.md']], 'kept as the list comes again');
  at('anthropic-skills').click(); assert.deepStrictEqual([items().length, files()], [3, []], 'closed, its skills\' files go too');
  find('pages'); assert.deepStrictEqual(items(), [['anthropic-skills', 'claude.ai · 2'], ['pdf', '']], 'found by description in a closed node, under it');
  find('packs:'); assert.deepStrictEqual(items(), [['packs', '1'], ['plan', '']], 'by the whole name, as a chat types it');
  find('mine'); assert.deepStrictEqual(items(), [['mine', 'yours']], 'no node with nothing found under it');
  find('');
  assert.deepStrictEqual(items().length, 3, 'cleared: closed as before');
}
// Agentic Works' own: under a node as those are, with no source beside their count, each by the rest of its name
{
  const own = (n, d) => ({ name: 'agentic-works-' + n, label: n, source: 'agentic-works', description: d, file: '/o/' + n, files: ['SKILL.md'], group: 'agentic-works' });
  host({ type: 'past', tab: 'skills', failed: [], sessions: [], mcp: [], agents: [], commands: [], skills: [own('items', 'This ticket.'), { name: 'mine', source: 'yours', description: '', file: '/m', files: ['SKILL.md'] }, own('search', 'Names.'), own('topic', 'Rules.')] });
  const find = (q) => { $('#past input').value = q; $('#past input').dispatchEvent(new window.Event('input')); }, node = () => $$('#past .row').find((r) => r.dataset.node === 'skills:agentic-works');
  assert.deepStrictEqual(items(), [['mine', 'yours'], ['agentic-works', '3']], 'closed the first time');
  node().click(); assert.deepStrictEqual(items(), [['mine', 'yours'], ['agentic-works', '3'], ['items', ''], ['search', ''], ['topic', '']]); node().click();
  find('agentic-works-topic'); assert.deepStrictEqual(items(), [['agentic-works', '3'], ['topic', '']], 'found by its whole name'); find('');
  assert.deepStrictEqual([$$('#past .by').length, node().title], [0, ''], 'no Codex on this computer: no word of who has what');
}
// the Agents tab too (Sean, 2026-12-27: "it shows a lot of pstack lines, can we group them, into pstack node?"): a plugin's
// under a node of its name, after the folder's and yours; open or closed on its own, whatever the Skills tab's node is
{
  const one = (group, label, more = {}) => ({ name: group + ':' + label, label, group, source: group, description: 'Runs ' + label + '.', file: '/a/' + group + '/' + label + '.md', ...more }), PACK = { pack: 'pstack, tstack' };
  const send = (tab) => host({ type: 'past', tab, failed: [], sessions: [], mcp: [], commands: [], skills: [{ ...one('pstack', 'arena', PACK), files: ['SKILL.md'] }],
    agents: [one('other', 'solo'), { name: 'reviewer', source: 'this folder', description: 'Reviews.', file: '/w/reviewer.md' }, one('pstack', 'opus-high', PACK), one('pstack', 'opus-low', PACK), { name: 'helper', source: 'yours', description: '', file: '/h.md' }] });
  const find = (q) => { $('#past input').value = q; $('#past input').dispatchEvent(new window.Event('input')); }, at = (t) => $$('#past .row').find((r) => r.querySelector('.t').textContent === t);
  const closed = [['reviewer', 'this folder'], ['helper', 'yours'], ['other', '1'], ['pstack, tstack', '2']], open = [...closed, ['opus-high', ''], ['opus-low', '']];
  send('agents');
  assert.deepStrictEqual([items(), at('pstack, tstack').querySelector('.tw').textContent, etab('Agents').title], [closed, '▸', '5 agents'], 'closed at first; the tab counts the agents, not the nodes');
  assert.deepStrictEqual([at('pstack, tstack').title, at('other').title], ['Loaded in a chat whose skill pack is pstack or tstack', '']);
  at('pstack, tstack').click(); assert.deepStrictEqual([items(), at('pstack, tstack').querySelector('.tw').textContent], [open, '▾']);
  assert.strictEqual(at('opus-low').title, 'pstack:opus-low\nRuns opus-low.\n/a/pstack/opus-low.md', 'its whole name on hover');
  out.length = 0; at('opus-low').click(); assert.deepStrictEqual(out.splice(0), [{ type: 'open', target: '/a/pstack/opus-low.md', listed: true }]);
  send('agents'); assert.deepStrictEqual([items(), at('pstack, tstack').querySelector('.tw').textContent, at('other').querySelector('.tw').textContent], [open, '▾', '▸'], 'kept as the list comes again');
  etab('Skills').click(); assert.deepStrictEqual(items(), [['pstack, tstack', '1']], "the Skills tab's stays closed");
  at('pstack, tstack').click(); etab('Agents').click(); at('pstack, tstack').click(); assert.deepStrictEqual(items(), closed);
  etab('Skills').click(); assert.deepStrictEqual(items(), [['pstack, tstack', '1'], ['arena', '']], 'and stays open as the other closes'); at('pstack, tstack').click();
  etab('Agents').click(); find('opus-high'); assert.deepStrictEqual(items(), [['pstack, tstack', '2'], ['opus-high', '']], 'found in a closed node');
  find('tstack'); assert.deepStrictEqual(items(), [['pstack, tstack', '2'], ['opus-high', ''], ['opus-low', '']], "by the node's words"); find('');
  etab('Skills').click(); out.length = 0;
}
// who has each skill, where Codex is on this computer (Sean, 2026-12-26: "why don't i see skills for codex here?"): Claude's
// mark and Codex's at the end of every row, before its switch, each in its own place, and on a node those of all under it
{
  const row = (name, source, by, more = {}) => ({ name, source, description: 'About ' + name + '.', file: '/c/' + name, files: ['SKILL.md'], by, ...more }), BOTH = ['claude', 'codex'];
  const under = (group, label, by, more = {}) => row(group + ':' + label, group, by, { group, label, ...more }), co = (name, on, by) => row(name, 'Acme', by, { company: { on, core: true, note: '' } });
  const send = (skills) => host({ type: 'past', tab: 'skills', failed: [], sessions: [], mcp: [row('jira', 'yours')], agents: [], commands: [], skills });
  const find = (q) => { $('#past input').value = q; $('#past input').dispatchEvent(new window.Event('input')); }, at = (t) => $$('#past .row').find((r) => r.querySelector('.t').textContent === t);
  const marks = () => $$('#past .row').filter(shown).map((r) => [r.querySelector('.t').textContent, r.querySelector('.w').textContent, [...r.querySelectorAll('.by > span')].map((s) => (s.firstChild ? s.firstChild.className.replace('k glyph m-', '') : '-')).join(' ')]);
  const LIST = [{ name: "Acme's skills", source: 'Acme', description: '', file: '', files: [], by: ['claude'], catalog: { id: 'acme-mcp', on: true, server: 'Acme docs', note: '', listable: true, open: [], list: { skills: [{ name: 'type-a', version: '1.2.0', group: 'who', description: '' }] } } },
    co('acme-core', true, BOTH), co('acme-off', false, []), row('mine', 'yours', BOTH, { description: '', codex: { name: 'mine', file: '/x/mine' } }), row('only-here', 'yours', ['claude']), row('only-there', 'this computer', ['codex']),
    under('trivialpowers', 'ask', ['claude'], { pack: 'trivialpowers' }), under('trivialpowers', 'plan', BOTH, { pack: 'trivialpowers', codex: { name: 'superpowers:plan', file: '/x/plan' } }),
    under('pstack', 'arena', ['claude'], { pack: 'pstack, tstack' }), under('pstack', 'why', ['codex'], { pack: 'pstack, tstack' }), under('plain', 'one', ['claude']),
    row('draw', 'Codex', ['codex'], { group: 'Codex', label: 'draw' }), row('pages:deploy', 'ChatGPT', ['codex'], { group: 'openai-plugins', label: 'deploy' })];
  send(LIST);
  for (const t of ["Acme's skills", 'who', 'trivialpowers', 'openai-plugins']) if (at(t).querySelector('.tw').textContent === '▸') at(t).click();
  assert.deepStrictEqual(marks(), [
    ["Acme's skills", 'via Acme docs', 'claude -'], ['who', '1', 'claude -'], ['type-a', '1.2.0', 'claude -'], ['acme-core', 'core', 'claude codex'], ['acme-off', 'core', '- -'],
    ['mine', 'yours', 'claude codex'], ['only-here', 'yours', 'claude -'], ['only-there', 'this computer', '- codex'],
    ['trivialpowers', '2', 'claude codex'], ['ask', '', 'claude -'], ['plan', '', 'claude codex'], ['pstack, tstack', '2', 'claude codex'], ['plain', '1', 'claude -'],
    ['Codex', '1', '- codex'], ['openai-plugins', 'ChatGPT · 1', '- codex'], ['deploy', '', '- codex']]);
  assert.deepStrictEqual(["Acme's skills", 'who', 'type-a', 'acme-core', 'mine', 'trivialpowers', 'plan'].map((t) => [...at(t).children].map((c) => c.className.split(' ')[0]).join(' ')),
    ['tw t w by sw', 'tw t w by', 'tw t w by', 'tw t w by sw', 'tw t w by', 'tw t w by', 'tw t w by']);
  // said to a screen reader; the marks keep their size and place in a narrow side bar
  assert.deepStrictEqual(['mine', 'only-here', 'only-there', 'acme-off'].map((t) => ['role', 'aria-label'].map((a) => at(t).querySelector('.by').getAttribute(a))), [['img', 'Claude and Codex'], ['img', 'Claude'], ['img', 'Codex'], [null, null]]);
  { const by = window.getComputedStyle(at('mine').querySelector('.by')), slot = window.getComputedStyle(at('acme-off').querySelector('.by > span')); assert.deepStrictEqual([by.display, by.flexShrink, by.gap, slot.display, slot.width, slot.flexShrink], ['flex', '0', '2px', 'flex', '15px', '0']); }
  // the marks and what is before them stand in one column down the list, also where only some rows have a switch: the
  // others leave its place, and the gap before it, free (Sean, 2026-12-27: "can we align the lines better? the icons
  // are not aligned"). With no switch in the list no room is kept, and the other tabs keep none
  { const px = (n, k) => parseFloat(window.getComputedStyle(n)[k]) || 0, ROWS = ["Acme's skills", 'who', 'type-a', 'acme-core', 'acme-off', 'mine', 'only-there', 'trivialpowers', 'plan', 'Codex'];
    // from the row's right edge to the end of n, what follows it with its gap counted
    const after = (n) => { let sum = px(n, 'marginRight'); for (let x = n.nextElementSibling; x; x = x.nextElementSibling) sum += px(n.parentNode, 'gap') + px(x, 'width') + px(x, 'marginRight'); return sum; };
    const ends = (sel) => [...new Set(ROWS.filter(at).map((t) => after(at(t).querySelector(sel))))];
    assert.deepStrictEqual(ends('.by'), [34], 'the switch, 28, and the gap, 6');
    // in a narrow side bar such a row's words are cut, so its marks stay in line, and its name keeps some room, on a
    // row with a switch too
    const fits = (t) => { const w = window.getComputedStyle(at(t).querySelector('.w')); return [px(at(t).querySelector('.t'), 'minWidth'), w.flexShrink, w.overflow, w.textOverflow, w.whiteSpace]; };
    const CUT = [16, '1', 'hidden', 'ellipsis', 'nowrap'];
    assert.deepStrictEqual(['ask', 'mine', 'trivialpowers'].map(fits), [CUT, CUT, CUT]);
    assert.deepStrictEqual(fits('acme-core'), CUT);
    send(LIST.map(({ by, ...x }) => x)); assert.deepStrictEqual(ends('.w'), [34], 'no Codex here, so no marks: the words before the switches');
    send([row('mine', 'yours', BOTH), row('only-there', 'yours', ['codex'])]); assert.deepStrictEqual(ends('.by'), [0], 'no switch, no room for one'); assert.deepStrictEqual(fits('mine').slice(0, 2), [0, '0'], 'nor are its words cut');
    host({ type: 'past', tab: 'mcp', failed: [], sessions: [], mcp: [row('jira', 'yours')], agents: [], commands: [], skills: LIST }); etab('MCP').click(); assert.strictEqual(after(at('jira').querySelector('.w')), 0, 'the skills alone');
    etab('Skills').click(); send(LIST); }
  // on hover: one both have, each's file, with Codex's name for it where that is another; one of one, its file as ever
  assert.deepStrictEqual(['mine', 'plan', 'only-here', 'only-there', 'acme-core'].map((t) => at(t).title), ['mine\nClaude: /c/mine\nCodex: /x/mine',
    'trivialpowers:plan\nAbout trivialpowers:plan.\nClaude: /c/trivialpowers:plan\nCodex, as superpowers:plan: /x/plan', 'only-here\nAbout only-here.\n/c/only-here', 'only-there\nAbout only-there.\n/c/only-there', 'acme-core\nAbout acme-core.\n/c/acme-core']);
  out.length = 0; at('mine').click(); assert.deepStrictEqual(out.splice(0), [{ type: 'open', target: '/c/mine', listed: true }], 'a click opens Claude\'s');
  // a node says on hover what its name doesn't: whose a pack is, tstack with pstack, whose plugin it is; and Codex's
  // two
  assert.deepStrictEqual(['trivialpowers', 'pstack, tstack', 'plain', 'Codex', 'openai-plugins'].map((t) => at(t).title), ['Loaded in a chat whose skill pack is trivialpowers', 'Loaded in a chat whose skill pack is pstack or tstack', '',
    'Built into Codex', "From the plugins of the ChatGPT account Codex last signed in with; its files don't say which of them are on"]);
  // found by its node's words, and by Codex's name for it
  const found = (q) => { find(q); return items().map((r) => r[0]); };
  assert.deepStrictEqual([found('tstack'), found('superpowers:plan'), found('openai-plugins'), found('codex')], [['pstack, tstack', 'arena', 'why'], ['trivialpowers', 'plan'], ['openai-plugins', 'deploy'], ['Codex', 'draw']]); find('');
  etab('MCP').click(); assert.strictEqual($$('#past .by').length, 0, 'the skills alone'); etab('Skills').click(); out.length = 0;
}
// the repos' tree (note 253, "The lists in the sidebar"), on a page of its own: a node for each repo before the rest of
// the Skills, Agents and Commands lists, with one switch, and what is grey there and below
{
  const q = page(ICONS), find = (text) => { q.$('#past input').value = text; q.$('#past input').dispatchEvent(new q.w.Event('input')); };
  const item = (name, o) => ({ name, description: '', file: '/git/tools/' + name, end: '', grey: false, hover: '', ...o });
  const none = { skills: [], commands: [], agents: [] };
  const REVIEW = { name: 'review', source: 'yours', description: 'Review it.', file: '/h/review/SKILL.md' };
  const TOOLS = { id: '/git/tools', name: 'tools', what: 'words', on: true, grey: false, hover: '/git/tools\nOff leaves out 2 skills, 1 command and 1 sub-agent.',
    says: { skills: '2 · 60 tokens', commands: '1', agents: '1' },
    rows: { skills: [item('canvas-report', { description: 'Draws.', file: '/git/tools/.claude/skills/canvas-report/SKILL.md', grey: true, end: 'not for Claude', hover: 'Not for Claude.\nDraws.' }),
      item('triage', { description: 'Sorts bugs.', file: '/git/tools/.cursor/skills/triage/SKILL.md', end: 'from Cursor', hover: 'Sorts bugs.' })],
    commands: [item('/ship', { file: '/git/tools/.claude/commands/ship.md' })], agents: [item('checker', { file: '/git/tools/.claude/agents/checker.md' })] } };
  const OLD = { id: '/git/server-old', name: 'server-old', what: 'words', on: false, grey: true, hover: '/git/server-old\nOff, as chats have another copy of this repo: /git/server.',
    says: { skills: 'another copy of server · 1', commands: '', agents: '' }, rows: { ...none, skills: [item('deploy', { grey: true, hover: 'Off.' })] } };
  const VIEW = { nodes: [TOOLS, OLD], grey: { [REVIEW.file]: '/git/tools has its own, which Claude uses for that repo\'s files.' } };
  const past = (o) => q.host({ type: 'past', tab: 'skills', failed: [], sessions: [], skills: [REVIEW], mcp: [], agents: [], commands: [], repos: VIEW, ...o });
  const repos = (view) => q.host({ type: 'repos', repos: view });
  const rows = () => q.$$('#past .rows > .row'), line = (r) => ['.tw', '.t', '.w'].map((s) => r.querySelector(s).textContent).filter(Boolean).join(' ');
  const shown = () => rows().filter(q.shown).map(line);
  const at = (name) => rows().find((r) => r.querySelector('.t').textContent === name);
  const swOf = (name) => at(name).querySelector('.sw');
  const etab = (name) => q.$$('#past .etab').find((b) => b.textContent.startsWith(name));
  const tabs = () => q.$$('#past .etab').map((b) => b.title);
  const dim = () => rows().filter((r) => r.classList.contains('off')).map((r) => r.querySelector('.t').textContent);
  const sent = () => q.out.splice(0).filter((m) => m.type !== 'explorerTab');
  const CLOSED = ['▸ tools 2 · 60 tokens', '▸ server-old another copy of server · 1', 'review yours'];
  past(); sent();
  assert.deepStrictEqual(shown(), CLOSED, 'the nodes first, closed');
  assert.strictEqual(etab('Skills').title, '2 skills', 'a repo\'s grey rows aren\'t counted; the user\'s are');
  at('tools').click();
  assert.deepStrictEqual(shown().slice(0, 3), ['▾ tools 2 · 60 tokens', 'canvas-report not for Claude', 'triage from Cursor']);
  assert.strictEqual(at('triage').classList.contains('in'), true, 'set in under its node');
  assert.deepStrictEqual(dim(), ['canvas-report', 'server-old', 'deploy', 'review'], 'grey: a node, a row of a node, a row of the rest');
  assert.deepStrictEqual(['tools', 'server-old', 'canvas-report', 'triage', 'review'].map((n) => at(n).title), [TOOLS.hover, OLD.hover,
    'canvas-report\nNot for Claude.\nDraws.\n/git/tools/.claude/skills/canvas-report/SKILL.md', 'triage\nSorts bugs.\n/git/tools/.cursor/skills/triage/SKILL.md',
    'review\n/git/tools has its own, which Claude uses for that repo\'s files.\nReview it.\n/h/review/SKILL.md']);
  swOf('tools').click();
  assert.deepStrictEqual([sent(), shown().length], [[{ type: 'repoSwitch', id: '/git/tools', what: 'words', on: false }], 5], 'the switch posts, and neither opens nor closes');
  swOf('server-old').click();
  assert.deepStrictEqual(sent(), [{ type: 'repoSwitch', id: '/git/server-old', what: 'words', on: true }]);
  assert.deepStrictEqual([swOf('tools'), swOf('server-old')].map((b) => [b.getAttribute('aria-checked'), b.getAttribute('aria-label')]), [['true', 'tools'], ['false', 'server-old']]);
  at('triage').click();
  assert.deepStrictEqual(sent(), [{ type: 'open', target: '/git/tools/.cursor/skills/triage/SKILL.md', listed: true }]);
  // a node with a switch keeps marks and words in line: a row with none keeps the place of one; and in a narrow side
  // bar a repo's words give way before its names
  const px = (v) => parseFloat(v) || 0, styled = (n, sel) => q.w.getComputedStyle(at(n).querySelector(sel));
  assert.deepStrictEqual(['canvas-report', 'review', 'tools'].map((n) => px(styled(n, '.w').marginRight)), [34, 34, 0]);
  for (const n of ['tools', 'canvas-report']) {
    const t = styled(n, '.t'), w = styled(n, '.w');
    assert.deepStrictEqual([t.flexBasis, w.flexShrink, w.overflow, w.textOverflow, w.whiteSpace], ['auto', '99999', 'hidden', 'ellipsis', 'nowrap'], n);
  }
  assert.strictEqual(styled('review', '.w').flexShrink, '1', 'another row\'s words give way a little, as the list has switches');
  assert.deepStrictEqual(['review', 'canvas-report'].map((n) => styled(n, '.t').minWidth), ['16px', '16px'], 'a row with no switch keeps some of its name');
  assert.strictEqual(styled('tools', '.t').minWidth, '16px', 'and so does a repo\'s with one');
  // a node stays open as the lists come again and the tab is left; in another list it opens by itself
  past(); etab('Agents').click(); etab('Skills').click(); sent();
  assert.strictEqual(shown()[1], 'canvas-report not for Claude');
  etab('Agents').click();
  assert.deepStrictEqual([shown(), etab('Agents').title], [['▸ tools 1'], '1 agent'], 'closed there; no node where it has nothing of that kind');
  swOf('tools').click();
  assert.deepStrictEqual(sent(), [{ type: 'repoSwitch', id: '/git/tools', what: 'words', on: false }], 'the same switch in Agents');
  etab('Commands').click();
  assert.deepStrictEqual([shown(), etab('Commands').title], [['▸ tools 1'], '1 command']);
  swOf('tools').click();
  assert.deepStrictEqual(sent(), [{ type: 'repoSwitch', id: '/git/tools', what: 'words', on: false }], 'and in Commands');
  for (const name of ['MCP', 'Rules', 'Sessions']) { etab(name).click(); assert.strictEqual(q.$$('#past .snode').length, 0, name); }
  // the search finds a row in a closed node and shows its node; by its description too, and all by its repo's name
  past({ repos: { nodes: [{ ...TOOLS, id: '/git/found', name: 'widgets' }, OLD], grey: {} } });
  find('cursor'); assert.deepStrictEqual(shown(), [], 'not by what a row ends with');
  find('SORTS'); assert.deepStrictEqual(shown(), ['▸ widgets 2 · 60 tokens', 'triage from Cursor']);
  find('canvas'); assert.deepStrictEqual(shown(), ['▸ widgets 2 · 60 tokens', 'canvas-report not for Claude']);
  find('widgets'); assert.deepStrictEqual(shown(), ['▸ widgets 2 · 60 tokens', 'canvas-report not for Claude', 'triage from Cursor']);
  find(''); assert.deepStrictEqual(shown(), ['▸ widgets 2 · 60 tokens', '▸ server-old another copy of server · 1', 'review yours']);
  assert.deepStrictEqual(dim(), ['canvas-report', 'server-old', 'deploy'], 'no reason, not grey');
  // this folder's rows are not drawn again below, nor counted twice; it has no switch, and another node's files stay
  const own = { name: 'release', source: 'this folder', description: '', file: '/git/widgets/release/SKILL.md' };
  const HERE = { id: 'this folder', name: 'this folder', what: '', on: true, grey: false, hover: '/git/widgets', says: { skills: '1', commands: '', agents: '' },
    rows: { ...none, skills: [item('release', { file: own.file })] } };
  past({ skills: [own, REVIEW], repos: { nodes: [HERE, TOOLS], grey: {} } });
  assert.deepStrictEqual([shown(), etab('Skills').title, swOf('this folder')], [['▸ this folder 1', '▾ tools 2 · 60 tokens', 'canvas-report not for Claude', 'triage from Cursor', 'review yours'], '3 skills', null]);
  past({ skills: [own], repos: { nodes: [HERE], grey: {} } });
  assert.deepStrictEqual([shown(), q.$('#past .none')], [['▸ this folder 1'], null], 'nothing below, but a node: nothing to say');
  past({ skills: [], repos: { nodes: [OLD], grey: {} } });
  assert.deepStrictEqual([q.$('#past .none'), etab('Skills').title], [null, '0 skills']);
  past({ skills: [], repos: { nodes: [], grey: {} } });
  assert.strictEqual(q.$('#past .none').textContent, 'No skills here.');
  // the company's skills are below the repos' nodes, and a plugin's group below the rest
  const EXTRA = { name: 'acme-extra', source: 'Acme', description: '', file: '/s/acme-extra/SKILL.md', files: ['SKILL.md'], company: { on: true, core: false, note: '' } };
  const PLUG = { name: 'plug:plan', label: 'plan', group: 'plug', source: 'plug', description: '', file: '/p/plan/SKILL.md' };
  const WIDE = { skills: [EXTRA, REVIEW, PLUG] };
  past(WIDE);
  assert.deepStrictEqual(rows().filter(q.shown).map((r) => r.querySelector('.t').textContent), ['tools', 'canvas-report', 'triage', 'server-old', 'acme-extra', 'review', 'plug']);
  // repos alone: the tree is drawn anew; the scroll, the search with its cursor and the keyboard's switch stay
  const list = () => q.$('#past .rows'), box = () => q.$('#past input');
  const keeps = (told) => { const was = [...list().children]; told(); return list().children.length === was.length && was.every((r, i) => list().children[i] === r); };
  assert.strictEqual(keeps(() => repos(JSON.parse(JSON.stringify(VIEW)))), true, 'the same ones aren\'t drawn again');
  const OFF = { nodes: [OLD, { ...TOOLS, on: false }], grey: {} };
  for (const [name, view] of [['tools', OFF], ['server-old', VIEW], ['acme-extra', OFF]]) {
    find('o'); box().setSelectionRange(0, 1); swOf(name).focus(); list().scrollTop = 120;
    const was = list(), input = box(), hidden = () => rows().filter(q.shown).length, count = hidden();
    repos(view);
    assert.deepStrictEqual([list() === was, was.scrollTop, box() === input, input.value, input.selectionStart, input.selectionEnd, q.d.activeElement === swOf(name), hidden()],
      [true, 120, true, 'o', 0, 1, true, count], name);
    assert.strictEqual(swOf('tools').getAttribute('aria-checked'), String(view === VIEW), name);
  }
  find('tri'); box().focus(); repos(OFF);
  assert.deepStrictEqual([q.d.activeElement === box(), shown()], [true, ['▾ tools 2 · 60 tokens', 'triage from Cursor']], 'searched again');
  find('');
  // what is grey and what each tab counts follow it
  repos({ nodes: [{ ...TOOLS, rows: { ...TOOLS.rows, skills: [item('triage')] } }], grey: { [PLUG.file]: 'Yours is used.' } });
  assert.deepStrictEqual([dim(), etab('Skills').title, at('plan').title], [['plan'], '4 skills', 'plug:plan\nYours is used.\n/p/plan/SKILL.md']);
  // with another tab showing, the numbers alone change, and the tree is there when its tab is picked
  etab('MCP').click(); sent();
  assert.strictEqual(keeps(() => repos({ nodes: [], grey: {} })), true);
  assert.deepStrictEqual(tabs().filter((t) => /(skill|agent|command)s?$/.test(t)), ['3 skills', '0 agents', '0 commands']);
  repos(VIEW);
  assert.deepStrictEqual(tabs().filter((t) => /(skill|agent|command)s?$/.test(t)), ['4 skills', '1 agent', '1 command']);
  etab('Skills').click(); assert.strictEqual(q.$$('#past .snode.repo').length, 2);
  etab('Agents').click(); repos({ nodes: [], grey: {} }); assert.strictEqual(q.$('#past .none').textContent, 'No agents here.', 'Agents is drawn anew too');
  repos(VIEW); etab('Commands').click(); repos({ nodes: [], grey: {} }); assert.strictEqual(q.$('#past .none').textContent, 'No commands here.', 'and Commands');
  etab('Skills').click(); sent();
  // none was given: all is as it was
  past({ repos: undefined });
  assert.deepStrictEqual([shown(), etab('Skills').title, dim()], [['review yours'], '1 skill', []]);
  // a repo's words are text, in the row and on hover
  const BAD = '<img src=x onerror=window.hacked=1>';
  past({ repos: { nodes: [{ ...TOOLS, id: '/git/bad', name: BAD, hover: BAD, says: { skills: BAD, commands: '', agents: '' }, rows: { ...none, skills: [item(BAD, { end: BAD, hover: BAD, file: BAD })] } }], grey: { [REVIEW.file]: BAD } } });
  at(BAD).click();
  assert.deepStrictEqual([q.$$('#past .rows img').length, rows().map(line).slice(0, 2), at(BAD).title, rows()[1].title, at('review').title],
    [0, [`▾ ${BAD} ${BAD}`, `${BAD} ${BAD}`], BAD, [BAD, BAD, BAD].join('\n'), ['review', BAD, 'Review it.', REVIEW.file].join('\n')]);
  assert.strictEqual(swOf(BAD).getAttribute('aria-label'), BAD);
  // who has it, where the rows of the rest say it: a repo's have Claude's mark alone; this folder's keep their own
  const marks = (name) => { const s = at(name).querySelector('.by'); return s && s.getAttribute('aria-label'); };
  const SHARED = { ...own, by: ['claude', 'codex'], codex: { name: 'release', file: '/x/release/SKILL.md' } };
  past({ skills: [SHARED, { ...REVIEW, by: ['codex'] }], repos: { nodes: [{ ...HERE, rows: { ...none, skills: [item('release', { file: own.file, by: ['claude', 'codex'] })] } }, { ...TOOLS, id: '/git/marks' }], grey: {} } });
  at('tools').click();
  assert.deepStrictEqual(['this folder', 'release', 'tools', 'triage', 'review'].map(marks), ['Claude and Codex', 'Claude and Codex', 'Claude', 'Claude', 'Codex']);
  assert.deepStrictEqual(rows().map((r) => r.querySelectorAll('.by').length), [1, 1, 1, 1, 1, 1], 'one set of marks a row');
  past(); assert.deepStrictEqual(q.$$('#past .by'), [], 'none where the rows say none');
  // a row of the rest that both have says on hover why it is grey, too
  past({ skills: [{ ...REVIEW, by: ['claude', 'codex'], codex: { name: 'review', file: '/x/review/SKILL.md' } }], repos: { nodes: [], grey: { [REVIEW.file]: 'Yours is used.' } } });
  assert.strictEqual(at('review').title, 'review\nYours is used.\nReview it.\nClaude: /h/review/SKILL.md\nCodex: /x/review/SKILL.md');
  // a file's name comes from the disk: one that every object has is no reason
  past({ skills: [{ ...REVIEW, file: 'constructor' }], repos: { nodes: [], grey: {} } });
  assert.deepStrictEqual(dim(), []);
  // only this folder's rows are left out below: another node's say nothing about the rest
  past({ repos: { nodes: [{ ...TOOLS, id: '/git/same', rows: { ...none, skills: [item('review', { file: REVIEW.file })] } }], grey: {} } });
  assert.deepStrictEqual(shown(), ['▸ tools 2 · 60 tokens', 'review yours']);
  // a node has the marks of all its rows together, and one row that says who has it is enough for the others' nodes
  const two = { ...own, name: 'second', file: '/git/widgets/second/SKILL.md', by: ['claude', 'codex'] };
  past({ skills: [REVIEW, { ...own, by: ['claude'] }, two], repos: { nodes: [{ ...HERE, rows: { ...none, skills: [item('release', { file: own.file, by: ['claude'] }), item('second', { file: two.file, by: two.by })] } },
    { ...TOOLS, id: '/git/said' }], grey: {} } });
  assert.deepStrictEqual(['this folder', 'tools'].map(marks), ['Claude and Codex', 'Claude']);
  // a skill of this folder keeps what its row has in the list: its other files under it, each to open, and Codex's name
  // and file where Codex has it too. A row of another repo has neither, though the list has that file
  const FILES = { ...own, files: ['SKILL.md', 'ref.md', 'run.py'], by: ['claude', 'codex'], codex: { name: 'ship-it', file: '/x/release/SKILL.md' } };
  const THERE = { ...own, name: 'far', file: '/git/tools/far/SKILL.md', files: ['SKILL.md', 'b.md'], codex: { name: 'faraway', file: '/x/far/SKILL.md' } };
  const node = (o) => ({ ...HERE, rows: { ...none, skills: [item('release', { file: own.file, grey: true, end: 'out', hover: 'Switched off.' })] }, ...o });
  past({ skills: [FILES, THERE], repos: { nodes: [node(), { ...TOOLS, id: '/git/far', name: 'far-repo', rows: { ...none, skills: [item('far', { file: THERE.file })] } }], grey: {} } });
  const files = () => q.$$('#past .rows > .file').filter(q.shown).map((f) => f.textContent);
  find(''); at('this folder').click(); at('far-repo').click();
  if (!q.shown(at('release'))) at('this folder').click();
  if (!q.shown(at('far'))) at('far-repo').click();
  assert.deepStrictEqual([line(at('release')), line(at('far')), files(), dim()], ['▸ release out', 'far', [], ['release']]);
  assert.deepStrictEqual([at('release').title, at('far').title], ['release\nSwitched off.\nClaude: /git/widgets/release/SKILL.md\nCodex, as ship-it: /x/release/SKILL.md', 'far\n/git/tools/far/SKILL.md']);
  sent(); at('release').querySelector('.tw').click();
  assert.deepStrictEqual([line(at('release')), files(), sent()], ['▾ release out', ['SKILL.md', 'ref.md', 'run.py'], []], 'its twisty opens it, and nothing else');
  assert.strictEqual(q.$$('#past .rows > .file').filter(q.shown).every((f) => f.classList.contains('in')), true, 'set in under their row');
  q.$$('#past .rows > .file')[1].click();
  assert.deepStrictEqual(sent(), [{ type: 'open', target: '/git/widgets/release/ref.md', listed: true }]);
  at('this folder').click(); assert.deepStrictEqual(files(), [], 'closed with its node');
  at('this folder').click(); assert.strictEqual(files().length, 3);
  at('release').querySelector('.tw').click(); assert.deepStrictEqual(files(), []);
  find('ship-it'); assert.deepStrictEqual(shown().map((l) => l.replace(/^[▸▾] /, '')), ['this folder 1', 'release out'], 'found by Codex\'s name for it');
  find('faraway'); assert.strictEqual(shown().some((l) => l.includes('far-repo')), false, 'another repo\'s row has no such name');
  find('');
  // a switch's row that no file tells apart (a company's skill whose source has no SKILL.md) is found again by its name
  const bare = (name) => ({ name, source: 'Acme', description: '', file: '', files: [], company: { on: true, core: false, note: '' } });
  past({ skills: [bare('acme-a'), bare('acme-b')], repos: { nodes: [TOOLS], grey: {} } });
  swOf('acme-b').focus(); repos({ nodes: [OLD], grey: {} });
  assert.strictEqual(q.d.activeElement, swOf('acme-b'));
  // a node's switch says what it is for, this folder's too where it has one (its skills for Cursor): it goes by the
  // folder's real path, as the node's id isn't one
  past({ repos: { nodes: [{ ...HERE, what: 'cursor', real: '/git/widgets' }, TOOLS], grey: {} } }); sent();
  swOf('this folder').click(); swOf(TOOLS.name).click();
  assert.deepStrictEqual(sent(), [{ type: 'repoSwitch', id: '/git/widgets', what: 'cursor', on: false }, { type: 'repoSwitch', id: TOOLS.id, what: 'words', on: false }]);

  // the MCP list has the tree too: a node for each repo that names servers, with no switch of its own, and each server
  // with one. What this folder's .mcp.json names has none: Claude Code starts it by itself
  const server = (name, o) => ({ name, description: 'npx ' + name, file: '/git/tools/.mcp.json', line: 3, end: '', grey: true, hover: 'npx ' + name, server: name, real: '/disk/tools', on: false, can: true, ...o });
  const naming = (n, servers, o) => ({ ...n, at: n.id === 'this folder' ? '/git/widgets' : n.id, says: { ...n.says, servers: String(servers.length || '') }, rows: { ...n.rows, servers }, ...o });
  const claudes = (name, end) => server(name, { file: '/git/widgets/.mcp.json', line: 4, end, grey: false, real: '', on: null, can: false });
  const mcpRow = (name, source, file, o) => ({ name, source, description: 'npx ' + name, file, line: 9, ...o });
  const MCP = [mcpRow('zeta', 'this folder', '/git/widgets/.mcp.json', { status: 'needs-auth' }), mcpRow('beta', 'this folder', '/git/widgets/.mcp.json'), mcpRow('zeta', 'yours', '/h/.claude.json', { status: 'connected' }),
    mcpRow('acme-mcp', 'Acme', '', { catalog: { id: 'acme-mcp', on: true, note: '' } })];
  const JIRA = server('jira', { end: '5 tools', grey: false, on: true }), WEB = server('we\uFFFDb', { server: 'we\u202Eb', line: 0 }), SSE = server('sse', { end: "can't be switched on", hover: "It speaks SSE.\nhttp https://mcp.acme.example", can: false }), SLOW = server('slow', { end: 'starting…', on: true });
  const NAMED = { nodes: [naming(HERE, [claudes('zeta', 'needs-auth'), server('draft', { file: '/git/widgets/.cursor/mcp.json', real: '/disk/widgets', end: 'from Cursor' })]), naming(TOOLS, [JIRA, SLOW, SSE, WEB], { id: '/git/named', grey: true, on: false }), naming(OLD, [])], grey: {} };
  past({ tab: 'mcp', mcp: MCP, repos: NAMED }); sent();
  // in this list the node of this folder is open at first: how those of its .mcp.json are is seen at once. A click
  // closes it, and it stays so as the lists come again
  const REST = ['▸ tools 4', 'beta this folder', 'zeta yours · connected', 'acme-mcp Acme'];
  assert.deepStrictEqual(shown(), ['▾ this folder 2', 'zeta needs-auth', 'draft from Cursor', ...REST], 'a node only where it names one; the rest by file and name');
  at('this folder').click(); past({ tab: 'mcp', mcp: MCP, repos: NAMED }); assert.deepStrictEqual(shown(), ['▸ this folder 2', ...REST]);
  assert.strictEqual(etab('MCP').title, '5 MCP servers', 'those that are on, and this folder\'s own');
  assert.deepStrictEqual(['this folder', 'tools'].map((n) => [swOf(n), at(n).title, at(n).classList.contains('off')]), [[null, '/git/widgets', false], [null, '/git/tools', false]], 'where it is; the switch and the grey are for a repo\'s words');
  at('this folder').click(); at('tools').click(); assert.deepStrictEqual(sent(), []);
  assert.deepStrictEqual(shown().slice(0, 8), ['▾ this folder 2', 'zeta needs-auth', 'draft from Cursor', '▾ tools 4', 'jira 5 tools', 'slow starting…', "sse can't be switched on", 'we\uFFFDb']);
  assert.deepStrictEqual(dim(), ['draft', 'slow', 'sse', 'we\uFFFDb']);
  assert.deepStrictEqual([at('jira').title, at('sse').title, at('we\uFFFDb').title], ['jira\nnpx jira\n/git/tools/.mcp.json:3', 'sse\nIt speaks SSE.\nhttp https://mcp.acme.example\n/git/tools/.mcp.json:3', 'we\uFFFDb\nnpx we\uFFFDb\n/git/tools/.mcp.json']);
  assert.deepStrictEqual([swOf('zeta'), at('zeta').querySelector('.w').className, at('jira').querySelector('.w').className], [null, 'w st-needs-auth', 'w'], 'how it is there, as before');
  // a switch says which server of which repo it is for, and goes by the name as the file has it
  const swSays = (n) => { const b = swOf(n); return [b.getAttribute('aria-checked'), b.getAttribute('aria-label'), b.disabled]; };
  assert.deepStrictEqual(['jira', 'slow', 'sse', 'draft'].map(swSays), [['true', 'tools: jira', false], ['true', 'tools: slow', false], ['false', 'tools: sse', true], ['false', 'this folder: draft', false]]);
  for (const n of ['jira', 'slow', 'we\uFFFDb', 'draft']) swOf(n).click();
  assert.deepStrictEqual(sent(), [['/disk/tools', 'jira', false], ['/disk/tools', 'slow', false], ['/disk/tools', 'we\u202Eb', true], ['/disk/widgets', 'draft', true]].map(([id, name, on]) => ({ type: 'repoServer', id, name, on })), 'and nothing is opened');
  // one that can't be used does nothing, nor does a click on it open the file; its row says why
  // (for a click on the knob of a disabled button Chrome leaves out only the button's own listener. jsdom doesn't, so
  // this is a copy, which has none)
  swOf('sse').click(); const deaf = swOf('sse').cloneNode(true); swOf('sse').replaceWith(deaf); deaf.firstChild.dispatchEvent(new q.w.MouseEvent('click', { bubbles: true }));
  assert.deepStrictEqual([sent(), swOf('sse').getAttribute('title'), swOf('sse').getAttribute('aria-description'), swOf('jira').title], [[], null, SSE.hover, 'On: click to turn off']);
  for (const n of ['jira', 'we\uFFFDb', 'zeta']) at(n).click();
  assert.deepStrictEqual(sent(), ['/git/tools/.mcp.json#L3', '/git/tools/.mcp.json', '/git/widgets/.mcp.json#L4'].map((target) => ({ type: 'open', target, listed: true })));
  // the search: by its name, what it runs, and its repo; not by what its row ends with
  find('npx sse'); assert.deepStrictEqual(shown(), ['▾ tools 4', "sse can't be switched on"]); find('tools'); assert.strictEqual(shown().length, 5); find('starting'); assert.deepStrictEqual(shown(), []); find('');
  // told again: the keyboard stays on its server's switch, and nothing is drawn that is as it was; what changes in
  // another list isn't drawn here
  const told = (servers, more) => ({ ...NAMED, nodes: [NAMED.nodes[0], { ...NAMED.nodes[1], ...more, rows: { ...NAMED.nodes[1].rows, servers } }] });
  swOf('slow').focus(); list().scrollTop = 90; repos(told([JIRA, server('slow', { end: "didn't start" }), SSE, WEB]));
  assert.deepStrictEqual([q.d.activeElement === swOf('slow'), list().scrollTop, line(at('slow')), swOf('slow').getAttribute('aria-checked')], [true, 90, "slow didn't start", 'false']);
  repos(told([JIRA, SLOW, SSE, WEB])); assert.strictEqual(keeps(() => repos(told([JIRA, SLOW, SSE, WEB], { on: true, hover: 'Other.', says: { ...NAMED.nodes[1].says, skills: '9' } }))), true);
  assert.strictEqual(keeps(() => repos(told([server('jira'), SLOW, SSE, WEB]))), false); assert.strictEqual(etab('MCP').title, '4 MCP servers');
  // in a worktree one of its .mcp.json and one that its main checkout has for Cursor may have one name: the keyboard
  // stays on the switch of the second
  const both = (end) => ({ ...NAMED, nodes: [naming(HERE, [claudes('zeta', 'connected'), server('zeta', { file: '/git/main/.cursor/mcp.json', real: '/disk/main', end })])] }), itsSwitch = () => rows().filter((r) => r.querySelector('.t').textContent === 'zeta')[1].querySelector('.sw');
  repos(both('from Cursor')); itsSwitch().focus(); repos(both('from Cursor · starting…')); assert.strictEqual(q.d.activeElement, itsSwitch());
  // two servers of one name in two repos have their own switches
  repos({ nodes: [NAMED.nodes[1], naming(OLD, [server('jira', { real: '/disk/old' })])], grey: {} }); at('server-old').click(); const twin = () => rows().filter((r) => r.querySelector('.t').textContent === 'jira')[1].querySelector('.sw');
  twin().focus(); repos({ nodes: [NAMED.nodes[1], naming(OLD, [server('jira', { real: '/disk/old', end: 'starting…', on: true })])], grey: {} }); assert.strictEqual(q.d.activeElement, twin()); sent(); twin().click(); assert.deepStrictEqual(sent(), [{ type: 'repoServer', id: '/disk/old', name: 'jira', on: false }]);
  // its words are text, and a node is open in this list alone
  repos({ nodes: [naming(TOOLS, [server(BAD, { end: BAD, hover: BAD, description: BAD, file: BAD, real: BAD })], { id: '/git/named', at: BAD })], grey: {} }); assert.deepStrictEqual([q.$$('#past .rows img').length, at('tools').title, at(BAD).title], [0, BAD, [BAD, BAD, BAD + ':3'].join('\n')]);
  past({ repos: NAMED }); assert.strictEqual(shown().includes('▸ tools 2 · 60 tokens'), true); etab('MCP').click(); assert.strictEqual(shown().includes('▾ tools 4'), true);
  // whatever a list shows of a node is drawn again where that alone is another; what only the other lists show isn't
  const isKept = (tab, more, grey = {}) => { past({ tab, mcp: MCP, repos: NAMED }); return keeps(() => repos({ nodes: NAMED.nodes.map((n, i) => (i === 1 ? { ...n, ...more } : n)), grey })); };
  const inBoth = (list) => ['skills', 'mcp'].map((tab) => list.map((more) => isKept(tab, more))), saying = (k) => ({ says: { ...NAMED.nodes[1].says, [k]: '9' } });
  assert.deepStrictEqual(inBoth([{ on: true }, { grey: false }, { hover: 'Other.' }, { what: 'cursor' }, { real: '/disk/other' }, saying('skills')]), [Array(6).fill(false), Array(6).fill(true)]);
  assert.deepStrictEqual(inBoth([{ at: '/git/other' }, saying('servers')]), [[true, true], [false, false]]);
  assert.deepStrictEqual(inBoth([{}, { id: '/git/other' }, { name: 'other' }]), [[true, false, false], [true, false, false]]);
  assert.deepStrictEqual(['skills', 'mcp'].map((tab) => isKept(tab, {}, { [REVIEW.file]: 'A repo has its own.' })), [false, true]);
  past({ tab: 'mcp', mcp: [], repos: { nodes: [naming(TOOLS, [])], grey: {} } }); assert.strictEqual(q.$('#past .none').textContent, 'No MCP servers here.');
  past({ tab: 'mcp', mcp: MCP, repos: undefined }); assert.deepStrictEqual([shown().length, etab('MCP').title], [4, '4 MCP servers'], 'with no tree all is as it was');
  q.w.close();
}
// the company's skill catalog in the Skills list (note 253), on a page of its own: a node after the repos', with a
// switch for the whole set and its skills under it by group. One that the chat has itself is grey, and says whose is
// used
{
  const q = page(ICONS), find = (text) => { q.$('#past input').value = text; q.$('#past input').dispatchEvent(new q.w.Event('input')); };
  const rows = () => q.$$('#past .rows > .row'), at = (name) => rows().find((r) => r.querySelector('.t').textContent === name), swOf = (name) => at(name).querySelector('.sw');
  const shown = () => rows().filter(q.shown).map((r) => ['.tw', '.t', '.w'].map((s) => r.querySelector(s).textContent).filter(Boolean).join(' '));
  const etab = (name) => q.$$('#past .etab').find((b) => b.textContent.startsWith(name)), sent = () => q.out.splice(0).filter((m) => m.type !== 'explorerTab');
  const dim = () => rows().filter((r) => r.classList.contains('off')).map((r) => r.querySelector('.t').textContent);
  const skill = (name, version, group, description) => ({ name, version, group, description });
  const LISTED = [skill('tooling-b', '1.0.0', 'tooling', 'B tool.'), skill('type-z', '2.1.0', 'platform', 'Zed types.'), skill('dev-a', '0.3.0', 'dev', 'A for devs.'), skill('type-a', '1.2.0', 'platform', 'Ay types.')];
  const acme = (list, catalog, more) => ({ name: "Acme's skills", source: 'Acme', description: 'Found through Acme docs.', file: '', files: [], ...more, catalog: { id: 'acme-mcp', on: true, server: 'Acme docs', note: '', listable: true, open: ['platform'], list, ...catalog } });
  const EXTRA = { name: 'acme-extra', source: 'Acme', description: '', file: '/s/acme-extra/SKILL.md', files: ['SKILL.md'], company: { on: true, core: false, note: '' } };
  const MINE = { name: 'review', source: 'yours', description: 'Review it.', file: '/h/review/SKILL.md' }, PLUG = { name: 'platform:plan', label: 'plan', group: 'platform', source: 'platform', description: '', file: '/p/plan/SKILL.md' };
  const TOOLS = { id: '/git/tools', name: 'tools', what: 'words', on: true, grey: false, hover: '/git/tools', says: { skills: '1', commands: '', agents: '' },
    rows: { skills: [{ name: 'triage', description: '', file: '/git/tools/triage/SKILL.md', end: '', grey: false, hover: '' }], commands: [], agents: [] } };
  const view = (replaced = {}) => ({ nodes: [TOOLS], grey: {}, replaced });
  const past = (first, o) => q.host({ type: 'past', tab: 'skills', failed: [], sessions: [], skills: [first, EXTRA, MINE, PLUG], mcp: [], agents: [], commands: [], repos: view(), ...o });
  const REST = ['acme-extra', 'review yours', '▸ platform 1'], NODE = "Acme's skills via Acme docs";
  // after the repos' nodes and before the rest, closed; neither it nor its skills count, as they cost no tokens
  past(acme({ skills: LISTED })); sent();
  assert.deepStrictEqual([shown(), etab('Skills').title], [['▸ tools 1', '▸ ' + NODE, ...REST], '4 skills']);
  assert.strictEqual(at("Acme's skills").title, "Acme's skills\nFound through Acme docs.");
  // its groups, each closed at first too (Sean, 2026-12-19: "show everything collapsed for the first time"), the
  // company's own first and then by name, with how many each has
  at("Acme's skills").click();
  const GROUPS = ['▸ platform 2', '▸ dev 1', '▸ tooling 1'], under = () => shown().slice(2, -REST.length);
  assert.deepStrictEqual([shown()[1], under()], ['▾ ' + NODE, GROUPS]);
  // a group's skills by name, each with its version, and what it is for on hover; there is nothing to open
  at('platform').click();
  assert.deepStrictEqual([under(), shown().at(-1)], [['▾ platform 2', 'type-a 1.2.0', 'type-z 2.1.0', '▸ dev 1', '▸ tooling 1'], '▸ platform 1'], "a plugin's node of that name is another");
  at('type-a').click();
  assert.deepStrictEqual([at('type-a').title, sent(), under().length], ['type-a 1.2.0\nAy types.', [], 5]);
  const styled = (name, sel) => q.w.getComputedStyle(sel ? at(name).querySelector(sel) : at(name)), PAD = (name) => styled(name).paddingLeft;
  assert.deepStrictEqual([PAD("Acme's skills"), PAD('platform'), PAD('type-a'), styled('platform').cursor, styled('type-a').cursor], ['4px', '16px', '28px', 'pointer', 'default'], 'set in');
  // where the side bar is narrow the end of a row's words is cut, and its name last of all; the switch never
  for (const name of ["Acme's skills", 'platform', 'type-a']) assert.deepStrictEqual([styled(name, '.t').flexBasis, styled(name, '.w').flexShrink, styled(name, '.w').textOverflow], ['auto', '99999', 'ellipsis'], name);
  assert.strictEqual(styled("Acme's skills", '.sw').flexShrink, '0');
  // what is open stays so as the lists come again; closed, all under it goes, and its groups come back as they were
  past(acme({ skills: LISTED })); assert.strictEqual(under().length, 5);
  at("Acme's skills").click(); assert.deepStrictEqual(under(), []);
  past(acme({ skills: LISTED })); assert.deepStrictEqual(under(), []);
  at("Acme's skills").click(); assert.strictEqual(under().length, 5);

  // one that the chat has itself: grey, whose is used at its end, and why on hover. That comes with the repos alone,
  // when a switch of theirs is set; what is drawn of them is drawn anew, and the keyboard stays where it is
  const OWN = { 'type-a': { end: 'in tools', why: '/git/tools has its own, which Claude uses.' } };
  swOf("Acme's skills").focus(); q.host({ type: 'repos', repos: view(OWN) });
  assert.deepStrictEqual([under().slice(0, 3), dim(), q.d.activeElement === swOf("Acme's skills")], [['▾ platform 2', 'type-a in tools', 'type-z 2.1.0'], ['type-a'], true]);
  assert.strictEqual(at('type-a').title, 'type-a 1.2.0\n/git/tools has its own, which Claude uses.\nAy types.');
  const first = at('type-z'); q.host({ type: 'repos', repos: view({ ...OWN }) }); assert.strictEqual(at('type-z') === first, true, "the same ones aren't drawn again");
  // an older one that the chat has takes no place: the row stays as it is, and says so on hover alone
  const OLD = { 'type-z': { end: '', why: '/git/tools has an older one, version 2.0.0.' } };
  q.host({ type: 'repos', repos: view({ ...OWN, ...OLD }) });
  assert.deepStrictEqual([under()[2], dim(), at('type-z').title], ['type-z 2.1.0', ['type-a'], 'type-z 2.1.0\n/git/tools has an older one, version 2.0.0.\nZed types.']);
  past(acme({ skills: [...LISTED, skill('constructor', '', 'platform', '')] }), { repos: view(OWN) });
  assert.deepStrictEqual([dim(), at('constructor').title], [['type-a'], 'constructor'], 'a name that every object has is none of these');
  past(acme({ skills: LISTED }), { repos: undefined }); assert.deepStrictEqual(dim(), [], 'and none is grey where nothing is known of the repos');
  // who has it: the whole of it one or both agents, but Claude not what the chat has itself
  const marks = (name) => { const by = at(name).querySelector('.by'); return by && by.getAttribute('aria-label'); }, NAMES = ["Acme's skills", 'platform', 'type-a', 'type-z'];
  past(acme({ skills: LISTED }, {}, { by: ['claude', 'codex'] }), { repos: view({ ...OWN, ...OLD }) }); assert.deepStrictEqual(NAMES.map(marks), ['Claude and Codex', 'Claude and Codex', 'Codex', 'Claude and Codex']);
  past(acme({ skills: LISTED }), { repos: view(OWN) }); assert.deepStrictEqual(NAMES.map(marks), [null, null, null, null], 'none where the rows say none');

  // the search finds a skill by its name, by what it is for and by its group, whatever is closed, and shows its group
  // and the node with it; the node by its own words too, and without the rest
  at('platform').click(); at("Acme's skills").click();
  const found = (text) => { find(text); return shown().map((line) => line.replace(/^[▸▾] /, '')); };
  assert.deepStrictEqual(found('ZED'), [NODE, 'platform 2', 'type-z 2.1.0']);
  assert.deepStrictEqual([found('type-a'), found('tooling')], [[NODE, 'platform 2', 'type-a in tools'], [NODE, 'tooling 1', 'tooling-b 1.0.0']]);
  assert.deepStrictEqual(found('platform'), [NODE, 'platform 2', 'type-a in tools', 'type-z 2.1.0', 'platform 1', 'plan'], "none of its two has the group's name in its own, and a plugin has that name too");
  assert.deepStrictEqual([found("acme's"), found('through acme docs'), found('review'), found('nothing has this')], [[NODE], [NODE], ['review yours'], []]);
  find(''); assert.deepStrictEqual(shown(), ['▸ tools 1', '▸ ' + NODE, ...REST], 'and closed again');

  // while it is fetched, where it couldn't be, and with nothing in it: one line under the node, which no search shows
  at("Acme's skills").click();
  for (const [list, says] of [[{ loading: true }, 'Loading…'], [{ error: 'HTTP 401' }, "Couldn't get the list: HTTP 401"], [{ skills: [] }, 'No skills listed.']]) {
    past(acme(list)); assert.deepStrictEqual([under(), dim(), styled(says).cursor, at(says).title], [[says], [says], 'default', says]);
    sent(); at(says).click(); assert.deepStrictEqual([sent(), found(says), found("acme's")], [[], [], [NODE]], says); find('');
  }
  // with no address for its list, or off, there is nothing under it to open; off it is dim. A note goes before "via"
  for (const [catalog, line, dims] of [[{ listable: false, note: 'not connected yet' }, "Acme's skills not connected yet · via Acme docs", []], [{ on: false, list: { skills: LISTED } }, NODE, ["Acme's skills"]]]) {
    past(acme(null, catalog)); at("Acme's skills").click();
    assert.deepStrictEqual([shown(), dim(), sent(), styled("Acme's skills").cursor], [['▸ tools 1', line, ...REST], dims, [], 'default'], line);
  }
  assert.strictEqual(at("Acme's skills").title, "Acme's skills\nFound through Acme docs.");
  past(acme(null, { note: 'not connected yet' })); assert.strictEqual(at("Acme's skills").title, "Acme's skills\nnot connected yet\nFound through Acme docs.");
  // its switch: turned on it opens, so what came with it is seen; turned off it is left as it was
  past(acme({ skills: LISTED })); at("Acme's skills").click(); assert.deepStrictEqual(under(), [], 'closed');
  const flip = (is) => { assert.strictEqual(swOf("Acme's skills").getAttribute('aria-checked'), String(is)); swOf("Acme's skills").click(); past(is ? acme(null, { on: false }) : acme({ skills: LISTED })); return [sent(), under()]; };
  assert.deepStrictEqual(flip(true), [[{ type: 'catalogChoice', id: 'acme-mcp', on: false }], []]);
  past(acme({ skills: LISTED })); assert.deepStrictEqual(under(), [], 'turning it off opens nothing'); past(acme(null, { on: false }));
  assert.deepStrictEqual(flip(false), [[{ type: 'catalogChoice', id: 'acme-mcp', on: true }], GROUPS]);
  // two groups that the company names go in its order; one with no skill has no row; a skill of no group is in "other"
  past(acme({ skills: [skill('c', '', 'data', ''), skill('b', '', 'ops', ''), skill('a', '', '', '')] }, { open: ['ops', 'none', 'data'] })); assert.deepStrictEqual(under(), ['▸ ops 1', '▸ data 1', '▸ other 1']);
  // alone it is something to show; and the other lists have nothing of it
  past(acme({ loading: true }), { skills: [acme({ loading: true })], repos: { nodes: [], grey: {}, replaced: {} } });
  assert.deepStrictEqual([shown(), etab('Skills').title, q.$('#past .none')], [['▾ ' + NODE, 'Loading…'], '0 skills', null]);
  for (const name of ['Agents', 'Commands', 'MCP']) { etab(name).click(); assert.deepStrictEqual(shown(), [], name); }
  etab('Skills').click();
  // the words of the list are somebody else's: text, wherever they are
  const BAD = '<img src=x onerror=window.hacked=1>';
  past(acme({ skills: [skill(BAD, BAD, BAD, BAD)] }), { repos: view({ [BAD]: { end: BAD, why: BAD } }) }); at(BAD).click();
  assert.deepStrictEqual([under(), rows().at(4).title], [[`▾ ${BAD} 1`, `${BAD} ${BAD}`], [`${BAD} ${BAD}`, BAD, BAD].join('\n')]);
  past(acme({ error: BAD })); assert.deepStrictEqual([under(), q.$$('#past .rows img').length], [["Couldn't get the list: " + BAD], 0]);
  q.w.close();
}
etab('Sessions').click(); out.length = 0;
host({ type: 'past', failed: ['codex'], sessions: [] });
assert.deepStrictEqual([rows().length, $('#past .none').textContent], [0, 'The sessions of Codex could not be read.'], 'nothing to list says why');
host({ type: 'past', failed: [], sessions: [] });
assert.strictEqual($('#past .none').textContent, 'No past sessions in this folder.');
// with no tab of its own, the sidebar is the list: no tab bar (its + is the buttons'), no message box (nothing to send to)
const shownAs = (sel) => window.getComputedStyle($(sel)).display;
assert.deepStrictEqual([d.body.classList.contains('bare'), shownAs('#tabs'), shownAs('#composer')], [true, 'none', 'none'], 'the bare sidebar: the list, from the top to the bottom');
// its two buttons at the top, a hair under the view's title (Sean, 2026-12-05: "there's big vertical space on top of the
// two new tab buttons, can we remo[v]e it")
{
  const px = (sel, prop) => { const v = window.getComputedStyle($(sel))[prop]; assert.ok(/^\d+(\.\d+)?px$|^0$/.test(v), `${sel} ${prop}: ${v}`); return parseFloat(v); };
  const above = [px('#empty', 'paddingTop'), px('#past', 'marginTop')];
  assert.ok(above[0] + above[1] <= 4, `the space above the sessions: ${above.join(' + ')} px`);
}
// its search box has the focus as the explorer is switched to (Sean, 2026-12-05: "for sessions and teams explorers, the
// search entry, can we give it focus when the tab is select and switched to?")
{
  const find = () => $('#past input'), lists = () => host({ type: 'past', tab: 'skills', failed: [], sessions: [], skills: [{ name: 'x', source: 'yours', description: '', file: '/x' }], mcp: [], agents: [], commands: [] });
  const gains = () => window.dispatchEvent(new window.FocusEvent('focus'));   // VS Code gives the page the focus as its view is switched to
  const hasFocus = d.hasFocus, focused = (v) => { d.hasFocus = () => v; };    // jsdom's page has the focus only while an element of it does
  // nothing focused: jsdom keeps the focus on the composer's box it disabled and hid (Chrome gives it back to the page), so
  // through a button
  const none = () => { const r = $('#past .refresh'); r.focus(); r.blur(); assert.strictEqual(d.activeElement, d.body); };
  none(); etab('Skills').click(); out.length = 0;
  assert.strictEqual(d.activeElement, find(), 'a tab picked: the search, for it');
  find().blur(); gains();
  assert.strictEqual(d.activeElement, find(), 'the page given the focus, with nothing in it holding it: the search');
  find().value = 'xy'; find().dispatchEvent(new window.Event('input')); find().setSelectionRange(1, 1);
  lists();
  assert.deepStrictEqual([d.activeElement === find(), find().value, find().selectionStart], [true, 'xy', 1], 'typed into, it keeps the focus, its text and its cursor as the lists come again');
  find().blur(); focused(false); lists();
  assert.strictEqual(d.activeElement, d.body, 'on a page that hasn\'t the focus (the user is in an editor), the lists coming take none');
  focused(true); lists();
  assert.strictEqual(d.activeElement, find(), 'the lists drawn on a page with the focus and nothing in it holding it (a view just opened): the search');
  find().value = ''; find().dispatchEvent(new window.Event('input'));
  $('#past .refresh').focus(); gains();
  assert.strictEqual(d.activeElement, $('#past .refresh'), 'a button holding the focus keeps it');
  d.hasFocus = hasFocus; none();
  etab('Sessions').click(); out.length = 0; none();
}
host({ type: 'tabs', tabs: [A], active: 'a' });
window.dispatchEvent(new window.FocusEvent('focus'));
assert.notStrictEqual(d.activeElement, $('#past input'), 'a sidebar with a tab of its own: the page given the focus leaves the hidden search alone');
{
  const hasFocus = d.hasFocus; d.hasFocus = () => true;
  host({ type: 'past', failed: [], sessions: [] });
  assert.notStrictEqual(d.activeElement, $('#past input'), 'nor do the lists drawn behind it');
  d.hasFocus = hasFocus;
}
assert.deepStrictEqual([d.body.classList.contains('bare'), shownAs('#tabs'), shownAs('#composer')], [false, 'flex', 'flex'], 'a tab brings the tab bar and the message box back');
assert(!shown($('#empty')), 'empty state hides once a tab exists');
assert.deepStrictEqual(out.splice(0).filter((m) => !m.focused), [], 'nothing was sent that the tests did not ask for');
assert.deepStrictEqual([d.body.classList.contains('single'), P.states], [false, []], 'the sidebar page keeps its tab bar and stores nothing');
window.close();

// ---- an editor tab: one session, no tab bar of its own, and the page remembers which session it shows
{
  const e = page(ICONS);
  e.host({ type: 'tabs', tabs: [tab({ id: 'solo', kind: 'claude', title: 'Claude 1' })], active: 'solo', single: true });
  assert(e.d.body.classList.contains('single'));
  assert(!e.shown(e.$('#tabs')), 'VS Code\'s own tab is the tab');
  assert(!e.shown(e.$('#empty')) && e.shown(e.$('.pane')) && e.shown(e.$('#composer')));
  assert.deepStrictEqual(e.states, [{ sid: 'solo' }], 'so VS Code can hand the right session back after a reload');
  assert.strictEqual(e.$('#input').placeholder, 'Message Claude…'); assert.strictEqual(e.$('#input').disabled, false);
  e.$('#input').value = 'hi'; e.$('#send').click();
  assert.deepStrictEqual(e.out.pop(), { type: 'send', sid: 'solo', text: 'hi' });
  e.host({ type: 'tabs', tabs: [tab({ id: 'solo', kind: 'claude', title: 'Claude 1', busy: true })], active: 'solo', single: true });
  assert.strictEqual(e.states.length, 2);
  e.host({ type: 'tabs', tabs: [], active: null, single: true });
  assert(!e.shown(e.$('#empty')), 'an editor tab never offers to open tabs inside itself');
  assert.strictEqual(e.states.length, 2, 'and does not forget its session when it is momentarily without one');
  e.w.close();
}
// ---- no glyph available: the marketplace image is used, and a failed image falls back to its letter
{
  const p3 = page(IMAGES_ONLY);
  p3.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'Claude 1' }), tab({ id: 'b', kind: 'codex', title: 'Codex 1' })], active: 'a' });
  assert.deepStrictEqual(p3.$$('.tab .k').map((k) => [k.tagName, k.getAttribute('src')]), [['IMG', IMAGES_ONLY.claude.image], ['IMG', IMAGES_ONLY.codex.image]], 'images when there are no glyphs');
  p3.$$('.tab img.k')[0].dispatchEvent(new p3.w.Event('error'));
  assert.deepStrictEqual(p3.$$('.tab .k').map((k) => [k.tagName, k.textContent]), [['SPAN', 'C'], ['IMG', '']], 'failed image falls back to the letter');
  p3.$$('.tab img.k')[0].dispatchEvent(new p3.w.Event('error'));
  assert.deepStrictEqual(p3.$$('.tab .k').map((k) => k.textContent), ['C', 'X'], 'each to its own');
  p3.w.close();
}

// ---- a tab's icon is its profile's (note 230, A profile's icon): the tab strip, the footer's mark and the list's rows
// draw it by id; the vendors' own places keep the vendor's
{
  const MARK = 'vscode-resource://host/mark.svg', FG = 'var(--vscode-foreground)', CUBE = 'vscode-resource://host/ext/fennets.perch/media/cube-light.svg';
  const MARKS = { claude: { glyph: ICONS.claude.glyph, tint: '#D97757' }, codex: { glyph: ICONS.codex.glyph, tint: 'currentColor' }, cube: { glyph: CUBE, tint: 'currentColor' }, company: { glyph: MARK, tint: FG } };
  const pm = page({ claude: { glyph: MARK, tint: FG }, codex: ICONS.codex }, MARKS);
  const css = [...pm.d.querySelectorAll('style')].map((x) => x.textContent).join('\n');
  assert(/\.k\.glyph\.m-company \{[^}]*mark\.svg[^}]*background-color: var\(--vscode-foreground\)/.test(css));
  assert(/\.k\.glyph\.m-claude \{[^}]*claude\.svg[^}]*background-color: #D97757/.test(css));
  assert(/\.k\.glyph\.m-cube \{[^}]*cube-light\.svg[^}]*background-color: currentColor/.test(css));
  assert(!/\.k\.glyph[^{]*\.vendor/.test(css), 'no vendor\'s own beside a mark any more');
  const strip = (tabs) => { pm.host({ type: 'tabs', tabs: tabs.map(([id, kind, icon, busy]) => tab({ id, kind, title: id, icon, busy: !!busy })), active: tabs[0][0] }); return pm.$$('.tab .k').map((k) => k.className); };
  assert.deepStrictEqual(strip([['g', 'claude', 'company'], ['s', 'claude', 'claude'], ['b', 'claude', 'cube', true], ['x', 'codex', 'codex'], ['y', 'codex', 'claude']]),
    ['k glyph m-company', 'k glyph m-claude', 'k glyph m-cube', 'k glyph m-codex', 'k glyph m-claude'], 'each its own, still while it works; any icon on any vendor');
  assert.deepStrictEqual(strip([['n', 'claude', null]]), ['k claude'], 'none: the letter');
  const MOVING = { light: 'vscode-resource://host/moving-light.svg', dark: 'vscode-resource://host/moving-dark.svg' };
  const P_ = (id, vendor, way, icon, company) => ({ id, name: id, vendor, way, company: !!company, warn: false, why: '', icon });
  const ACME_P = P_('company', 'claude', 'gateway', 'company', true), SIGN_P = P_('p-1', 'claude', 'signIn', 'claude'), BED_P = P_('p-2', 'claude', 'bedrock', 'cube'), CODEX_P = P_('p-c', 'codex', 'chatgpt', 'codex');
  pm.host({ type: 'meter', meter: { vendor: 'Claude', level: 'ok', action: 'refresh', lines: [], segments: [] }, codex: { vendor: 'Codex', level: 'ok', action: 'refresh', lines: [], segments: [] } });
  const mark = (t) => { pm.host({ type: 'tabs', tabs: [tab(Object.assign({ id: 'm', title: 'm' }, t))], active: 'm', profiles: [ACME_P, SIGN_P, BED_P, CODEX_P] }); const k = pm.$('#m-mark').firstElementChild; return [pm.$('#m-mark').children.length, k.tagName, k.className, k.getAttribute('src')]; };
  assert.deepStrictEqual(mark({ kind: 'claude', profile: BED_P, icon: 'cube' }), [1, 'SPAN', 'k glyph m-cube', null]);
  // the footer's mark stays still even while the tab works: the working icon animates on the tab and the working line,
  // not here (Sean, 2026-12-09: do not animate the footer's mark)
  assert.deepStrictEqual(mark({ kind: 'claude', profile: BED_P, icon: 'cube', busy: true, workIcon: MOVING }), [1, 'SPAN', 'k glyph m-cube', null], 'still while it works, not the moving icon');
  const MOVING2 = { light: 'vscode-resource://host/moving2-light.svg', dark: 'vscode-resource://host/moving2-dark.svg' };
  assert.deepStrictEqual(mark({ kind: 'claude', profile: SIGN_P, icon: 'claude', busy: true, workIcon: MOVING2 }), [1, 'SPAN', 'k glyph m-claude', null], 'for every icon, Claude\'s too: still');
  assert.deepStrictEqual(mark({ kind: 'claude', profile: ACME_P, icon: 'company', busy: true, workIcon: null }), [1, 'SPAN', 'k glyph m-company', null], 'nothing moving to show: still');
  pm.$('#m-profile').click();
  assert.deepStrictEqual(pm.$$('#menu .it .mk .k').map((k) => k.className), ['k glyph m-company', 'k glyph m-claude', 'k glyph m-cube', 'k glyph m-codex'], 'the list: each profile\'s own, still');
  pm.d.body.click();
  pm.w.close();
  const pi = page({ claude: { image: ICONS.claude.image } }, { claude: { image: ICONS.claude.image, tint: '#D97757' } });
  pi.host({ type: 'tabs', tabs: [tab({ id: 's', kind: 'claude', title: 's', icon: 'claude' })], active: 's' });
  assert.deepStrictEqual(pi.$$('.tab .k').map((k) => [k.tagName, k.getAttribute('src')]), [['IMG', ICONS.claude.image]], 'an image where there is no glyph');
  pi.w.close();
}

// ---- groups of profiles (note 232): drawn, picked and changed in the footer's list, the pill and the "+" list
{
  const g1 = page(ICONS); g1.out.length = 0;
  const account = (id, name, more) => ({ id, name, vendor: 'claude', way: 'signIn', company: false, icon: 'claude', ...more });
  const FIRST = account('a', 'first@example.com'), SECOND = account('b', 'second@example.com'), THIRD = account('c', 'third@example.com', { icon: 'cube' });
  const LISTED = [FIRST, SECOND, ACME, CODEX_P], NONE = { text: '', tone: '' }, IN_ORDER = 'in order';
  const GROUP = { key: 'personal', name: 'personal', due: [], ids: ['a', 'b'], resets: {}, to: 'a', rows: { a: NONE, b: NONE } }, CAN = [{ id: 'a', label: 'personal' }, { id: 'b', label: 'personal' }];
  const on = (p, o) => tab(Object.assign({ id: 't', kind: p.vendor, title: 'One' }, onProfile(p, o)));
  const TAB = on(FIRST, { group: { key: 'personal', alone: false, short: 'first@…', rows: { a: { text: 'in use', tone: 'green' }, b: { text: 'next', tone: '' } } } });
  const MODELS = { a: [{ value: '', label: 'default · Opus 5.5', efforts: [], defaultEffort: '' }, { value: 'fable', label: 'Fable 5.1', efforts: ['low', 'high'], defaultEffort: 'high' }] };
  const CODEX_TAB = on(CODEX_P, { group: null, switchTo: { kind: 'claude', byProfile: MODELS } });
  const NOTHING = {};   // what an older host sends of them
  const tabs = (t, { profiles = LISTED, of = { groups: [GROUP], canGroup: CAN }, newTab = MODELS } = {}) => g1.host({ type: 'tabs', tabs: [t], active: 't', profiles, newTab, ...of });
  const groups = (more) => tabs(TAB, { of: { groups: [{ ...GROUP, ...more }], canGroup: CAN } });
  const PILL = g1.$('#m-profile'), pill = () => PILL, plain = () => g1.$('#menu'), items = () => g1.$$('#menu > .it');
  /** The footer's list ('profiles') or the "+" list ('new'), opened anew. */
  const open = (which) => { if (plain()) g1.d.body.click(); (which === 'new' ? g1.$('#add') : PILL).click(); return plain(); };
  const label = (n) => n.querySelector('.l').textContent;
  const rows = (menu) => [...menu.querySelectorAll(':scope > .it')].map((n) => [label(n), n.querySelector('.hint').textContent, n.querySelector('.ck').textContent === '✓']);
  /** A row by its name, of the list that is open, else of the footer's. */
  const row = (name) => { if (!plain()) open('profiles'); const n = items().find((x) => label(x) === name); assert(n, 'row ' + name); return n; };
  const hint = (name) => row(name).querySelector('.hint'), click = (n) => n.click(), sent = (type) => g1.out.filter((m) => m.type === type);
  const ticked = () => rows(plain() || open('profiles')).filter((r) => r[2]).map((r) => r[0]);
  const hover = (n) => n.dispatchEvent(new g1.w.MouseEvent('mouseenter')), press = (n, k) => n.dispatchEvent(new g1.w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const under = (box) => g1.$$(box + ' .it'), focused = () => g1.d.activeElement, close = () => { g1.d.body.click(); g1.out.length = 0; };

  g1.host({ type: 'meter', meter: METER, codex: METER }); tabs(TAB);
  assert.deepStrictEqual(rows(open('profiles')), [['personal', 'in order', true], ['first@example.com', 'in use', false], ['second@example.com', 'next', false], ['Acme', 'AI gateway', false], ['codex', 'ChatGPT sign-in', false], ['＋ Add a profile…', '', false], ['＋ New group…', '', false]]);
  assert.deepStrictEqual([row('first@example.com').classList.contains('member'), hint('first@example.com').className.includes('green'), pill().textContent], [true, true, 'personal · first@…']);
  click(row('personal')); click(row('second@example.com')); assert.deepStrictEqual(sent('setProfile'), [{ type: 'setProfile', sid: 't', group: 'personal' }, { type: 'setProfile', sid: 't', id: 'b' }]);
  tabs({ ...TAB, group: { ...TAB.group, alone: true } }); assert.deepStrictEqual([ticked(), pill().textContent], [['first@example.com'], 'first@example.com']);
  // Due date (Sean, 2026-12-27): a switch on each account's row in a group, in the footer's list, beside when its week
  // resets; on no other row, and not in the "+" list
  { const DUE = { due: ['b'], resets: { b: 'Mon 9 PM' } }, sw = (name) => row(name).querySelector('button.sw[role="switch"]'), says = (name) => (row(name).querySelector('.due') || {}).textContent;
    const states = () => ['first@example.com', 'second@example.com'].map((n) => [sw(n).getAttribute('aria-checked'), sw(n).classList.contains('on'), sw(n).getAttribute('aria-label'), says(n)]);
    const OFF_ON = [['false', false, 'Due date, first@example.com', 'Due date'], ['true', true, 'Due date, second@example.com', 'resets Mon 9 PMDue date']];
    groups(DUE); open('profiles');
    assert.deepStrictEqual([states(), g1.$$('#menu .sw').length, hint('personal').textContent], [OFF_ON, 2, IN_ORDER]);
    assert.strictEqual(row('personal').title, 'personal: the first account that has room. At a limit the tab goes on with the next.', 'one on alone changes nothing, so the title says nothing of it');
    assert.deepStrictEqual([/^Off: click to turn on\. /.test(sw('first@example.com').title), /^On: click to turn off\. /.test(sw('second@example.com').title)], [true, true]);
    // a click switches it, and picks nothing; so does one on its words; the list stays, and shows what the host kept
    g1.out.length = 0; click(sw('first@example.com')); click(sw('second@example.com')); click(row('first@example.com').querySelector('.due .what'));
    assert.deepStrictEqual([g1.out, states()], [[{ type: 'profileDue', id: 'a', on: true }, { type: 'profileDue', id: 'b', on: false }, { type: 'profileDue', id: 'a', on: true }], OFF_ON]);
    // its keys: Enter and space are its own, not a pick of the row; the arrows go on through the rows
    g1.out.length = 0; sw('first@example.com').focus(); press(focused(), 'Enter'); press(focused(), ' '); assert.deepStrictEqual([g1.out, focused() === sw('first@example.com')], [[], true]);
    press(focused(), 'ArrowDown'); assert.strictEqual(focused(), row('second@example.com')); assert.strictEqual(sw('first@example.com').tabIndex, 0);
    // the press of it drags nothing
    { const n = sw('second@example.com'), at = (kind, y) => n.dispatchEvent(new g1.w.MouseEvent(kind, { bubbles: true, cancelable: true, clientX: 60, clientY: y, button: 0 }));
      at('pointerdown', 10); at('pointermove', 90); assert.strictEqual(g1.$$('#menu .dragging').length, 0); at('pointerup', 90); }
    // kept: the list is drawn anew, the focus on the switch still
    sw('first@example.com').focus(); groups({ ...DUE, due: ['a', 'b'] }); g1.host({ type: 'profileDue', id: 'a', error: '' });
    assert.deepStrictEqual([states()[0].slice(0, 2), focused() === sw('first@example.com'), row('first@example.com').querySelector('.d')], [['true', true], true, null]);
    assert.strictEqual(row('personal').title, 'personal: the first account that has room; of neighbours with Due date on, the one whose week resets first. At a limit the tab goes on with the next.');
    // on the picked row, which can be the switch's own colour, a line round it
    assert.match([...g1.d.querySelectorAll('style')].map((x) => x.textContent).join('\n'), /\.it:is\(\.cur, :focus, :hover\) \.due \.box \{ outline-color: currentColor; \}/);
    assert.strictEqual(sw('first@example.com').parentNode.className, 'box');
    // not kept: why, in the row, which is as it was
    const why = 'Due date could not be saved: no space left on device.'; g1.host({ type: 'profileDue', id: 'b', error: why });
    assert.deepStrictEqual([row('second@example.com').querySelector('.d.err').textContent, states()[1].slice(0, 2)], [why, ['true', true]]);
    press(row('second@example.com'), 'F2'); g1.host({ type: 'profileDue', id: 'b', error: why }); assert.match(g1.$('#menu .editing .d').textContent, /^Enter saves/, 'not over a name being typed'); press(g1.$('#menu .editing input'), 'Escape');
    // in a tab of the other vendor's, also while a turn holds the rows back
    tabs({ ...CODEX_TAB, busy: true }, { of: { groups: [{ ...GROUP, ...DUE }], canGroup: CAN } }); open('profiles'); g1.out.length = 0; click(sw('first@example.com')); assert.deepStrictEqual(g1.out, [{ type: 'profileDue', id: 'a', on: true }]);
    { const held = row('first@example.com'), dim = (sel) => g1.w.getComputedStyle(held.querySelector(sel)).opacity; assert.deepStrictEqual([held.classList.contains('dis'), dim('.ck'), dim('.due') || '1'], [true, '0.45', '1'], 'the row is dimmed, its switch, which still works, is not'); }
    groups(DUE); open('new'); assert.strictEqual(g1.$$('#menu .sw, #menu .due').length, 0);
    // text, as every word of the host's
    groups({ ...DUE, resets: { a: '<b>x</b>' } }); open('profiles'); assert.deepStrictEqual([says('first@example.com'), g1.$$('#menu .due b').length], ['resets <b>x</b>Due date', 0]);
    // not known is not known, also for an id every object has a word for
    tabs(TAB, { profiles: [...LISTED, account('constructor', 'third@example.com')], of: { groups: [{ ...GROUP, ids: ['a', 'b', 'constructor'] }], canGroup: CAN } }); open('profiles'); assert.strictEqual(says('third@example.com'), 'Due date'); }
  tabs(TAB); close();
  // the "+" list: nothing ticked; the group's row opens a tab that follows it, with the model last used
  assert.deepStrictEqual(rows(open('new')).slice(0, 3), [['personal', 'in order', false], ['first@example.com', '', false], ['second@example.com', '', false]]); click(row('personal')); assert.deepStrictEqual(sent('new').pop(), { type: 'new', kind: 'claude', group: 'personal' });

  // the tooltips, and the pill's: the account's problem too
  assert.deepStrictEqual(['personal', 'first@example.com', 'Acme'].map((n) => row(n).title), ['personal: the first account that has room. At a limit the tab goes on with the next.', 'first@example.com: this account only, also at its limit.', 'Acme']);
  assert.deepStrictEqual([pill().title, pill().classList.contains('warn')], ['Follows personal, now on first@example.com, Claude sign-in. Click for the profiles.', false]);
  tabs({ ...TAB, profile: { ...TAB.profile, warn: true, why: 'Signed out.' } });
  assert.deepStrictEqual([pill().textContent, pill().title, pill().classList.contains('warn')], ['personal · first@… ⚠', 'Follows personal, now on first@example.com, Claude sign-in. Signed out. Click for the profiles.', true]);
  tabs({ ...TAB, group: { ...TAB.group, alone: true } }); assert.strictEqual(pill().title, 'first@example.com, Claude sign-in. Click for the profiles.');
  { const css = [...g1.d.querySelectorAll('style')].map((x) => x.textContent).join('\n');
    assert(/#m-profile \.on \{ flex: 0 1000 auto;[^}]*text-overflow: ellipsis;[^}]*color: var\(--vscode-descriptionForeground\)/.test(css), "the account's name gives way first, in grey");
    assert(/\.hint\.green \{ color: var\(--vscode-charts-green\)/.test(css) && /\.hint\.yellow \{ color: var\(--vscode-charts-yellow\)/.test(css)); }
  close();

  // a Claude tab outside the group: its rows say what the group's do, and nothing of it is ticked
  tabs(on(ACME, { group: null }), { of: { groups: [{ ...GROUP, rows: { a: { text: 'out until 4:00 PM', tone: 'yellow' }, b: NONE } }], canGroup: CAN } });
  assert.deepStrictEqual([rows(open('profiles')).slice(0, 4), hint('first@example.com').className, hint('second@example.com').className, pill().textContent],
    [[['personal', IN_ORDER, false], ['first@example.com', 'out until 4:00 PM', false], ['second@example.com', '', false], ['Acme', 'AI gateway', true]], 'hint yellow', 'hint', 'Acme']);
  assert.deepStrictEqual([hint('first@example.com').textContent, (open('new'), hint('first@example.com').textContent)], ['out until 4:00 PM', 'out until 4:00 PM'], 'and in the "+" list');
  close();

  // in a Codex tab the group's row opens the models of the account it would use, and every pick there is of the group
  tabs(CODEX_TAB, { of: { groups: [{ ...GROUP, to: 'b' }], canGroup: CAN } }); open('profiles'); hover(row('personal'));
  assert.deepStrictEqual([sent('profileModels'), under('#submenu').length], [[{ type: 'profileModels', sid: 't', id: 'b' }], 1], "b's, none here yet");
  tabs(CODEX_TAB); open('profiles'); assert.deepStrictEqual(ticked(), ['codex']); hover(row('personal'));
  assert.deepStrictEqual([under('#submenu').map(label), g1.$('#submenu .h').textContent, g1.$('#submenu .note').textContent.split(',')[0]], [['default · Opus 5.5', 'Fable 5.1'], 'Continue on Claude', 'Click the group for the model last used on it']);
  const to = { type: 'switchVendor', sid: 't', kind: 'claude', profile: 'a' };
  under('#submenu')[1].click(); assert.deepStrictEqual(sent('switchVendor').pop(), { ...to, model: 'fable', effort: '', group: 'personal' });
  open('profiles'); hover(row('personal')); hover(under('#submenu')[1]); under('#submenu2')[1].click(); assert.deepStrictEqual(sent('switchVendor').pop(), { ...to, model: 'fable', effort: 'high', group: 'personal' });
  click(row('personal')); assert.deepStrictEqual([sent('switchVendor').pop(), plain()], [{ ...to, model: null, effort: null, group: 'personal' }, null]);
  // an account's own row: that account alone; a profile in no group says nothing of it
  click(row('first@example.com')); assert.deepStrictEqual(sent('switchVendor').pop(), { ...to, model: null, effort: null, alone: true });
  open('profiles'); hover(row('first@example.com')); under('#submenu')[1].click(); assert.deepStrictEqual(sent('switchVendor').pop(), { ...to, model: 'fable', effort: '', alone: true });
  click(row('Acme')); assert.deepStrictEqual(sent('switchVendor').pop(), { ...to, model: null, effort: null, profile: 'company' });
  // … none of them while a turn runs; its row keeps the focus as one begins
  open('profiles'); row('personal').focus(); tabs({ ...CODEX_TAB, busy: true }); g1.out.length = 0;
  assert.deepStrictEqual([row('personal').getAttribute('aria-disabled'), row('personal').querySelector('.d').textContent, focused() === row('personal')], ['true', 'Once this turn has ended.', true]);
  hover(row('personal')); assert.strictEqual(g1.$('#submenu'), null); click(row('personal')); press(row('personal'), 'Enter'); click(row('first@example.com')); assert.deepStrictEqual(g1.out, []);
  // in a Claude tab a turn holds back neither
  tabs({ ...TAB, busy: true }); click(row('personal')); assert.deepStrictEqual(g1.out, [{ type: 'setProfile', sid: 't', group: 'personal' }]); close();

  // what the rows say changes while a list is open: drawn again, the focus on the same row
  const SAYS = { a: { text: 'out until 4:00 PM', tone: 'yellow' }, b: { text: 'in use', tone: 'green' } };
  for (const name of ['personal', 'second@example.com']) {
    tabs(TAB); open('profiles'); row(name).focus(); const was = row(name);
    tabs({ ...TAB, title: 'Two' }); assert.strictEqual(row(name), was, 'nothing of the list changed: left as it is');
    tabs({ ...TAB, group: { ...TAB.group, rows: SAYS } });
    assert.deepStrictEqual([hint('first@example.com').textContent, focused() === row(name), row(name) !== was], ['out until 4:00 PM', true, true], name);
    tabs(TAB); open('new'); row(name).focus(); const had = row(name); tabs({ ...TAB, title: 'Two' }); assert.strictEqual(row(name), had);
    groups({ rows: SAYS });
    assert.deepStrictEqual([hint('first@example.com').textContent, focused() === row(name)], ['out until 4:00 PM', true], name + ', in the "+" list');
  }
  // … in a tab outside the group too, whose rows are the group's
  { const outside = on(ACME, { group: null }); tabs(outside); open('profiles');
    tabs(outside, { of: { groups: [{ ...GROUP, rows: SAYS }], canGroup: CAN } }); assert.strictEqual(hint('first@example.com').textContent, 'out until 4:00 PM'); }
  // the group's key is no profile's id, also where one has its name for an id
  { const odd = [account('personal', 'work'), FIRST, SECOND];
    for (const which of ['profiles', 'new']) {
      tabs(TAB, { profiles: odd }); open(which); row('personal').focus(); tabs(TAB, { profiles: odd, of: { groups: [{ ...GROUP, due: ['a'] }], canGroup: CAN } });
      assert.strictEqual(label(focused()), 'personal', which);
    } }
  // canGroup alone changes: the list is drawn from it too
  { tabs(TAB); open('profiles'); const was = plain(); tabs(TAB, { of: { groups: [GROUP], canGroup: [...CAN, { id: 'c', label: '' }] } }); assert.notStrictEqual(plain(), was); }
  close();

  // accounts not next to each other in the list: together, where the topmost stands, whose icon the group's row has.
  // Two groups, each its own; an id the list doesn't have is passed over
  { const WORK = { ...GROUP, key: 'work', name: 'Work', ids: ['e', 'gone', 'd'], to: 'd', rows: { d: { text: 'refused', tone: 'yellow' } } };
    const apart = [ACME, THIRD, account('d', 'fourth@example.com'), CODEX_P, FIRST, account('e', 'fifth@example.com')];
    tabs(TAB, { profiles: apart, of: { groups: [WORK, { ...GROUP, ids: ['a', 'c'] }], canGroup: CAN } });
    const names = ['Acme', 'personal', 'first@example.com', 'third@example.com', 'Work', 'fifth@example.com', 'fourth@example.com', 'codex'];
    assert.deepStrictEqual([rows(open('profiles')).map((r) => r[0]), row('personal').querySelector('.mk .k').className], [[...names, '＋ Add a profile…', '＋ New group…'], row('third@example.com').querySelector('.mk .k').className]);
    assert.deepStrictEqual([ticked(), row('codex').classList.contains('member'), hint('fifth@example.com').textContent, hint('fourth@example.com').textContent], [['personal'], false, '', 'refused']);
    assert.deepStrictEqual(rows(open('new')).map((r) => r[0]), names); }
  // one account left with a label: a plain row, with its way
  tabs({ ...TAB, group: null }, { of: { groups: [], canGroup: CAN } });
  assert.deepStrictEqual([rows(open('profiles'))[0], row('first@example.com').classList.contains('member'), row('first@example.com').title, pill().textContent], [['first@example.com', 'Claude sign-in', true], false, 'first@example.com', 'first@example.com']);
  // renamed in its row, an account of a group still says there what a pick of it does
  tabs(TAB); open('profiles'); press(row('second@example.com'), 'F2');
  { const field = g1.$('#menu .editing input'); field.value = 'mine'; press(field, 'Enter');
    assert.deepStrictEqual([sent('renameProfile'), row('mine').title], [[{ type: 'renameProfile', id: 'b', name: 'mine' }], 'mine: this account only, also at its limit.']);
    g1.host({ type: 'profileRenamed', id: 'b', error: 'The name could not be saved.' }); assert.strictEqual(row('second@example.com').title, 'second@example.com: this account only, also at its limit.'); }

  // a group's name, and what is said of an account, are text; a tone that is no colour of the list's is none
  { const evil = '<b>x</b>', bad = { text: evil, tone: evil };
    tabs({ ...TAB, group: { ...TAB.group, short: evil, rows: { a: bad, b: bad } } }, { of: { groups: [{ ...GROUP, name: evil, rows: { a: bad, b: bad } }], canGroup: CAN } });
    assert.deepStrictEqual([rows(open('profiles'))[0][0], hint('first@example.com').textContent, hint('first@example.com').className, pill().textContent, g1.$$('#menu b, #meter b').length], [evil, evil, 'hint', evil + ' · ' + evil, 0]);
    assert.deepStrictEqual([rows(open('new'))[0][0], g1.$$('#menu b').length], [evil, 0]); }

  // an older host's tabs: as before there were any, also after one that sent them
  tabs(on(FIRST), { of: NOTHING });
  assert.deepStrictEqual([rows(open('profiles')), pill().textContent, pill().title], [[['first@example.com', 'Claude sign-in', true], ['second@example.com', 'Claude sign-in', false], ['Acme', 'AI gateway', false], ['codex', 'ChatGPT sign-in', false], ['＋ Add a profile…', '', false]], 'first@example.com', 'first@example.com, Claude sign-in. Click for the profiles.']);
  assert.deepStrictEqual(rows(open('new')).map((r) => r.slice(0, 2)), [['first@example.com', 'Claude sign-in'], ['second@example.com', 'Claude sign-in'], ['Acme', 'AI gateway'], ['codex', 'ChatGPT sign-in']]);

  // the "+" list: a model under the group's row, a name typed, and Enter in its box on the first row, the group's
  tabs(TAB); close(); open('new'); const box = g1.$('#menu .newname'); assert.match(box.title, /Enter opens the tab on the first row below\.$/);
  hover(row('personal')); assert.deepStrictEqual([sent('profileModels'), g1.$('#submenu .note').textContent.split(',')[0]], [[{ type: 'profileModels', id: 'a' }], 'Click the group for the model and effort last used on it']);
  hover(under('#submenu')[1]); under('#submenu2')[0].click(); assert.deepStrictEqual(sent('new').pop(), { type: 'new', kind: 'claude', group: 'personal', model: 'fable', effort: 'low' });
  open('new'); g1.$('#menu .newname').value = 'Plan'; press(g1.$('#menu .newname'), 'Enter'); assert.deepStrictEqual(sent('new').pop(), { type: 'new', kind: 'claude', group: 'personal', name: 'Plan' });
  open('new'); click(row('second@example.com')); assert.deepStrictEqual(sent('new').pop(), { type: 'new', kind: 'claude', profile: 'b' });
  // … the models are those of the account its first message would go to; a group made while the list is open shows in it
  tabs(TAB, { of: { groups: [{ ...GROUP, to: 'b' }], canGroup: CAN } }); close(); open('new'); hover(row('personal')); assert.deepStrictEqual(sent('profileModels'), [{ type: 'profileModels', id: 'b' }]);
  tabs(TAB, { of: { groups: [], canGroup: CAN } }); open('new'); assert.strictEqual(rows(plain())[0][0], 'first@example.com'); tabs(TAB); assert.strictEqual(rows(plain())[0][0], 'personal');
  // the keyboard goes through the group's row as through any
  open('profiles'); press(row('personal'), 'ArrowDown'); assert.strictEqual(label(focused()), 'first@example.com'); press(focused(), 'ArrowUp'); press(focused(), 'Enter');
  assert.deepStrictEqual(sent('setProfile').pop(), { type: 'setProfile', sid: 't', group: 'personal' });
  // a profile moved is put before a profile: the group's row is none
  open('profiles'); row('first@example.com').focus(); g1.out.length = 0; focused().dispatchEvent(new g1.w.KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true })); assert.deepStrictEqual(sent('moveProfile'), []);

  // ---- … and changed there: an account moved within its group, a group moved, renamed and made
  const BUSY_CODEX = { ...CODEX_TAB, busy: true }, WORK_P = account('c', 'work'), CHATGPT = { ...CODEX_P, id: 'p-chatgpt' };
  const FOUR = { profiles: [FIRST, SECOND, WORK_P, CHATGPT], of: { groups: [GROUP], canGroup: [...CAN, { id: 'c', label: '' }] } };
  /** A key on a row of the list as the host has it, and the list closed: the next row is asked of it drawn anew. */
  const key = (n, combo) => { const [k, alt] = combo.split('+').reverse(); n.focus(); n.dispatchEvent(new g1.w.KeyboardEvent('keydown', { key: k, altKey: alt === 'Alt', bubbles: true, cancelable: true })); g1.d.body.click(); };
  const names = () => rows(plain()).map((r) => r[0]), four = (t = TAB, more = {}) => { close(); tabs(t, { ...FOUR, ...more }); };
  const NEW = '＋ New group…', ADD = '＋ Add a profile…';
  four();
  assert.deepStrictEqual(rows(open('profiles')).pop(), ['＋ New group…', '', false]);
  // moved: an account within its group only, the group as a whole; so too with Due date on
  key(row('second@example.com'), 'Alt+ArrowUp'); key(row('second@example.com'), 'Alt+ArrowDown'); key(row('personal'), 'Alt+ArrowDown');
  assert.deepStrictEqual([sent('moveProfile'), sent('moveGroup')], [[{ type: 'moveProfile', id: 'b', before: 'a' }], [{ type: 'moveGroup', key: 'personal', before: 'p-chatgpt' }]]);
  { const keys = (name) => row(name).getAttribute('aria-keyshortcuts'), both = 'F2 Alt+ArrowUp Alt+ArrowDown';
    open('profiles'); assert.deepStrictEqual(['personal', 'first@example.com', 'work'].map(keys), [both, both, both]);
    four(TAB, { of: { groups: [{ ...GROUP, due: ['a', 'b'] }], canGroup: CAN } }); open('profiles');
    assert.deepStrictEqual(['personal', 'first@example.com', 'second@example.com', 'work'].map(keys), [both, both, both, both]);
    key(row('second@example.com'), 'Alt+ArrowUp'); key(row('work'), 'Alt+ArrowUp'); assert.deepStrictEqual(sent('moveProfile'), [{ type: 'moveProfile', id: 'b', before: 'a' }, { type: 'moveProfile', id: 'c', before: 'a' }]); }
  // several in a row, unanswered: each goes by the rows as they stand
  { const alt = (name, k) => row(name).dispatchEvent(new g1.w.KeyboardEvent('keydown', { key: k, altKey: true, bubbles: true, cancelable: true }));
    four(); open('profiles'); alt('second@example.com', 'ArrowUp');
    assert.deepStrictEqual([names(), focused() === row('second@example.com')], [['personal', 'second@example.com', 'first@example.com', 'work', 'codex', ADD, NEW], true]);
    alt('second@example.com', 'ArrowUp'); alt('work', 'ArrowUp'); alt('work', 'ArrowUp'); alt('personal', 'ArrowDown'); alt('personal', 'ArrowDown'); alt('second@example.com', 'ArrowDown'); alt('second@example.com', 'ArrowDown');
    assert.deepStrictEqual([names(), g1.out], [['work', 'codex', 'personal', 'first@example.com', 'second@example.com', ADD, NEW], [
      { type: 'moveProfile', id: 'b', before: 'a' }, { type: 'moveProfile', id: 'c', before: 'b' }, { type: 'moveGroup', key: 'personal', before: null }, { type: 'moveProfile', id: 'b', before: null }]]);
    // the answers: the list is the host's once the last has come, and why one wasn't saved is under the row it is of
    const why = 'The order could not be saved: no space left on device.', line = (name) => (row(name).querySelector(':scope > .d') || {}).textContent || '';
    for (const m of [{ id: 'b', error: '' }, { id: 'c', error: '' }, { key: 'personal', error: why }]) { g1.host({ type: 'profileMoved', ...m }); assert.strictEqual(names()[0], 'work', 'not drawn back yet'); }
    g1.host({ type: 'profileMoved', id: 'b', error: '' });
    assert.deepStrictEqual([names(), line('personal'), row('personal').querySelector('.d').classList.contains('err'), line('second@example.com')], [['personal', 'first@example.com', 'second@example.com', 'work', 'codex', ADD, NEW], why, true, '']);
  }

  // dragged. jsdom lays nothing out: each row 24px high, from 100px down
  const mid = (name) => { items().forEach((n, i) => { n.getBoundingClientRect = () => ({ top: 100 + 24 * i, bottom: 124 + 24 * i, height: 24, left: 0, right: 240, width: 240, x: 0, y: 100 + 24 * i }); }); return row(name).getBoundingClientRect().top + 12; };
  const ptr = (n, kind, y) => n.dispatchEvent(new g1.w.MouseEvent(kind, { bubbles: true, cancelable: true, clientX: 60, clientY: y, button: 0 }));
  const marks = () => items().map((n) => ['dragging', 'drop-before', 'drop-after'].filter((c) => n.classList.contains(c)).join(' '));
  /** A row of the list as the host has it dragged to y: the rows' marks on the way, and the rows' names after it. */
  const drag = (name, y, t = TAB, more) => {
    four(t, more); open('profiles'); const n = row(name); ptr(n, 'pointerdown', mid(name)); ptr(n, 'pointermove', y); const on = marks(); ptr(n, 'pointerup', y); n.click();
    assert.deepStrictEqual([!!plain(), marks().join('')], [true, ''], 'open, and no mark left'); return [on, names(), g1.out.slice()];
  };
  { const third = account('d', 'third@example.com'), THREE = { profiles: [ACME, FIRST, SECOND, third, WORK_P, CHATGPT], of: { groups: [{ ...GROUP, ids: ['a', 'b', 'd'] }], canGroup: CAN } }, REST = ['work', 'codex', ADD, NEW];
    // the middle one of three: to the group's end, and its front, however far the pointer goes; its line there only
    assert.deepStrictEqual(drag('second@example.com', 900, TAB, THREE), [['', '', '', 'dragging', 'drop-after', '', '', '', ''], ['Acme', 'personal', 'first@example.com', 'third@example.com', 'second@example.com', ...REST], [{ type: 'moveProfile', id: 'b', before: null }]]);
    assert.deepStrictEqual(drag('second@example.com', 5, TAB, THREE), [['', '', 'drop-before', 'dragging', '', '', '', '', ''], ['Acme', 'personal', 'second@example.com', 'first@example.com', 'third@example.com', ...REST], [{ type: 'moveProfile', id: 'b', before: 'a' }]]);
    assert.deepStrictEqual(drag('third@example.com', 900, TAB, THREE).slice(1), [['Acme', 'personal', 'first@example.com', 'second@example.com', 'third@example.com', ...REST], []], 'last already');
  }
  // the group: past a profile and past another group, all of it marked; last. A profile over a group, at its middle
  { const TWO = { profiles: [FIRST, SECOND, WORK_P, account('d', 'third@example.com'), account('e', 'fifth@example.com'), CHATGPT], of: { groups: [GROUP, { ...GROUP, key: 'other', name: 'Other', ids: ['d', 'e'] }], canGroup: CAN } };
    const P1 = ['personal', 'first@example.com', 'second@example.com'], P2 = ['Other', 'third@example.com', 'fifth@example.com'], G3 = ['dragging', 'dragging', 'dragging'], no = ['', '', ''];
    assert.deepStrictEqual(drag('personal', 190, TAB, TWO), [[...G3, '', 'drop-before', '', '', '', '', ''], ['work', ...P1, ...P2, 'codex', ADD, NEW], [{ type: 'moveGroup', key: 'personal', before: 'd' }]]);
    assert.deepStrictEqual(drag('personal', 240, TAB, TWO), [[...G3, '', ...no, 'drop-before', '', ''], ['work', ...P2, ...P1, 'codex', ADD, NEW], [{ type: 'moveGroup', key: 'personal', before: 'p-chatgpt' }]]);
    assert.deepStrictEqual(drag('personal', 900, TAB, TWO), [[...G3, '', ...no, 'drop-after', '', ''], ['work', ...P2, 'codex', ...P1, ADD, NEW], [{ type: 'moveGroup', key: 'personal', before: null }]]);
    assert.deepStrictEqual(drag('Other', 110, TAB, TWO).slice(1), [[...P2, ...P1, 'work', 'codex', ADD, NEW], [{ type: 'moveGroup', key: 'other', before: 'a' }]]);
    assert.deepStrictEqual(drag('work', 130, TAB, TWO), [['drop-before', '', '', 'dragging', ...no, '', '', ''], ['work', ...P1, ...P2, 'codex', ADD, NEW], [{ type: 'moveProfile', id: 'c', before: 'a' }]]);
    assert.deepStrictEqual(drag('codex', 210, TAB, TWO).slice(1), [[...P1, 'work', 'codex', ...P2, ADD, NEW], [{ type: 'moveProfile', id: 'p-chatgpt', before: 'd' }]]);
    assert.deepStrictEqual(drag('personal', 150, TAB, TWO).slice(1), [[...P1, 'work', ...P2, 'codex', ADD, NEW], []], 'over its own accounts: where it is');
    // the last block a group: a line under its last account
    assert.deepStrictEqual(drag('work', 900, TAB, { ...TWO, profiles: TWO.profiles.slice(0, 5) }).slice(0, 2), [[...no, 'dragging', '', '', 'drop-after', '', ''], [...P1, ...P2, 'work', ADD, NEW]]);
    // with Due date on too
    const DUE = { ...TWO, of: { ...TWO.of, groups: [{ ...GROUP, due: ['a', 'b'] }] } };
    assert.deepStrictEqual([drag('second@example.com', 5, TAB, DUE)[2], drag('personal', 900, TAB, DUE)[2].length], [[{ type: 'moveProfile', id: 'b', before: 'a' }], 1]);
    // dragged on, the line is only where it would go now
    four(TAB, TWO); open('profiles'); { const n = row('personal'); ptr(n, 'pointerdown', mid('personal')); ptr(n, 'pointermove', 190); ptr(n, 'pointermove', 900); assert.deepStrictEqual(marks(), [...G3, '', ...no, 'drop-after', '', '']); ptr(n, 'pointerup', 900); n.click(); }
  }

  const box2 = (f, name) => [...f.querySelectorAll('.it')].find((n) => label(n) === name), create = (f) => f.querySelector('button.create'), nameOf = (f) => f.querySelector('input'), err = (f) => f.querySelector('.err');
  const toForm = () => { row(NEW).click(); return plain(); };
  // renamed in its row by its ✎ or F2: as it is typed, why a name can't be used, by the labels, that of an account in no
  // group too; Enter saves
  const field = () => g1.$('#menu .editing input'), said = () => g1.$('#menu .editing .d').textContent, typed = (n, text) => { n.value = text; n.dispatchEvent(new g1.w.Event('input', { bubbles: true })); };
  const LABELS = [...CAN, { id: 'c', label: 'Big  Work' }], WITH = { ...FOUR, of: { groups: [GROUP], canGroup: LABELS } };
  for (const t of [TAB, BUSY_CODEX]) {
    four(t, WITH); open('profiles'); assert.strictEqual(row('personal').querySelector('.ren').title, 'Rename this group (F2)');
    click(row('personal').querySelector('.ren')); assert.deepStrictEqual([field().value, field().maxLength, said()], ['personal', 40, 'Enter saves · Escape cancels']);
    for (const [text, why] of [['  ', 'Give the group a name.'], [' big   WORK ', 'Another group is named big WORK.'], ['Personal', 'Enter saves · Escape cancels'], ['mine', 'Enter saves · Escape cancels']]) { typed(field(), text); assert.strictEqual(said(), why, text); }
    typed(field(), 'BIG work'); press(field(), 'Enter'); assert.deepStrictEqual([sent('renameGroup'), !!field()], [[], true], 'not sent');
    typed(field(), ' my   own '); press(field(), 'Enter');
    assert.deepStrictEqual([sent('renameGroup'), label(focused()), focused() === row('my own'), /^my own: /.test(row('my own').title)], [[{ type: 'renameGroup', key: 'personal', name: 'my own' }], 'my own', true, true]);
    // refused: the name back, and why under it
    g1.host({ type: 'groupRenamed', key: 'personal', error: 'Another group is named my own.' });
    assert.deepStrictEqual([row('personal').querySelector('.d.err').textContent, /^personal: /.test(row('personal').title)], ['Another group is named my own.', true]);
    // saved: the tabs come first, the group under another key; the focus stays on its row
    press(row('personal'), 'F2'); typed(field(), 'Mine'); press(field(), 'Enter');
    tabs(t, { ...WITH, of: { groups: [{ ...GROUP, key: 'mine', name: 'Mine' }], canGroup: LABELS } }); g1.host({ type: 'groupRenamed', key: 'personal', error: '' });
    assert.deepStrictEqual([focused() === row('Mine'), row('Mine').dataset.group], [true, '+group:mine']);
  }
  // on the row picked out, whose background is a strong colour in some themes, its words are in the colour made for it:
  // a hint, the ✎, the tick and why a name wasn't saved, which a sign tells too. In the others each has its own. jsdom
  // looks at the focus anew only once the page changes (color)
  { const color = (n) => { g1.d.body.toggleAttribute('data-anew'); return g1.w.getComputedStyle(n).color.toLowerCase(); }, of = (n) => ['.ck', '.hint', '.ren', '.d'].map((sel) => color(n.querySelector(sel)));
    const GREY = 'var(--vscode-descriptionforeground)', RED = 'var(--vscode-errorforeground)';
    four({ ...TAB, group: { ...TAB.group, rows: { a: { text: 'in use', tone: 'green' }, b: { text: 'out until 4:00 PM', tone: 'yellow' } } } }); open('profiles');
    for (const [key, id] of [['key', 'personal'], ['id', 'a']]) g1.host({ type: key === 'key' ? 'groupRenamed' : 'profileRenamed', [key]: id, error: 'It could not be saved.' });
    g1.d.body.focus(); row('work').focus();
    assert.deepStrictEqual([of(row('personal')).slice(1), of(row('first@example.com')).slice(1), color(row('second@example.com').querySelector('.hint'))], [[GREY, GREY, RED], ['var(--vscode-charts-green)', GREY, RED], 'var(--vscode-charts-yellow)']);
    for (const name of ['personal', 'first@example.com']) { row(name).focus(); assert.deepStrictEqual(of(row(name)), Array(4).fill(color(row(name))), name); }
    row('second@example.com').focus(); assert.strictEqual(color(row('second@example.com').querySelector('.hint')), color(row('second@example.com')));
    const rules = [...g1.d.styleSheets].flatMap((x) => [...x.cssRules]), tick = row('second@example.com').querySelector('.ck');
    assert.ok(rules.some((r) => /\.d\.err::before$/.test(r.selectorText) && r.style.content.includes('⚠')));
    // jsdom takes the tick's own colour for the row's: by the rule that counts
    const by = () => { color(tick); return rules.filter((r) => r.selectorText && r.style.color && tick.matches(r.selectorText)).pop().style.color; }; assert.strictEqual(by(), 'inherit'); row('work').focus(); assert.notStrictEqual(by(), 'inherit');
    // a tick of New group… has a box of its own colour
    const f = toForm(); box2(f, 'work').click(); box2(f, 'work').focus(); assert.strictEqual(color(box2(f, 'work').querySelector('.ck')), 'var(--vscode-checkbox-foreground, var(--vscode-input-foreground))'); }
  // Escape leaves the name; the same name sends nothing; in a busy Codex tab the group is moved too, but not picked
  four(BUSY_CODEX); open('profiles'); press(row('personal'), 'F2'); typed(field(), 'x'); press(field(), 'Escape'); press(row('personal'), 'F2'); press(field(), 'Enter'); assert.deepStrictEqual(g1.out, []);
  key(row('personal'), 'Alt+ArrowDown'); click(row('personal')); assert.deepStrictEqual(g1.out, [{ type: 'moveGroup', key: 'personal', before: 'p-chatgpt' }]);
  assert.deepStrictEqual(drag('personal', 900, BUSY_CODEX)[2], [{ type: 'moveGroup', key: 'personal', before: null }]);
  // in the "+" list neither
  four(); open('new'); assert.deepStrictEqual([g1.$$('#menu .ren').length, row('personal').getAttribute('aria-keyshortcuts'), names().includes(NEW)], [0, null, false]);

  // New group…: the numbers are the order of the clicks
  const boxes = (f) => [...f.querySelectorAll('.it')].map((n) => [label(n), n.querySelector('.ck').textContent, n.querySelector('.hint').textContent]);
  four();
  { const click = (n) => { n.click(); return plain(); }, box = box2, name = nameOf, type = typed;
    const form = click(row('＋ New group…')); assert.deepStrictEqual([boxes(form), create(form).disabled], [[['first@example.com', '', 'personal'], ['second@example.com', '', 'personal'], ['work', '', '']], true]);
    assert.deepStrictEqual([focused() === name(form), name(form).value, name(form).maxLength], [true, '', 40]);
    click(box(form, 'work')); click(box(form, 'first@example.com')); type(name(form), 'mine'); assert.deepStrictEqual([boxes(form).map((b) => b[1]), create(form).disabled], [['2', '', '1'], false]);
    // to a screen reader each a checkbox, its place in its name
    assert.deepStrictEqual([...form.querySelectorAll('.it')].map((n) => [n.getAttribute('role'), n.getAttribute('aria-checked'), n.getAttribute('aria-label')]), [['checkbox', 'true', 'first@example.com, 2'], ['checkbox', 'false', 'second@example.com'], ['checkbox', 'true', 'work, 1']]);
    // … and the label it has, which it would leave, in its description
    assert.deepStrictEqual([...form.querySelectorAll('.it')].map((n) => n.getAttribute('aria-description')), ['Label: personal', 'Label: personal', null]);
    click(box(form, 'work')); assert.deepStrictEqual([boxes(form).map((b) => b[1]), create(form).disabled], [['1', '', ''], true]); click(box(form, 'second@example.com')); click(create(form));
    assert.deepStrictEqual(sent('newGroup'), [{ type: 'newGroup', sid: 't', name: 'mine', ids: ['a', 'b'], due: [] }]);
    // … and once only till the host has answered
    click(create(form)); press(name(form), 'Enter'); assert.deepStrictEqual([sent('newGroup').length, create(form).disabled], [1, true]);
    g1.host({ type: 'groupMade', error: 'Another group is named mine.' }); assert.strictEqual(form.querySelector('.err').textContent, 'Another group is named mine.');
    assert.deepStrictEqual([plain() === form, err(form).hidden, name(form).value, boxes(form).map((b) => b[1]), create(form).disabled], [true, false, 'mine', ['1', '2', ''], false]);
    // … gone at the next change, a tick too; and it can be sent again
    type(name(form), 'mine too'); assert.deepStrictEqual([err(form).textContent, err(form).hidden], ['', true]);
    press(name(form), 'Enter'); assert.strictEqual(sent('newGroup').length, 2); g1.host({ type: 'groupMade', error: 'x' }); click(box(form, 'work')); assert.strictEqual(err(form).hidden, true);
    // made: the tabs came first; the list in its place, the focus on the group's row
    type(name(form), ' My  Group '); click(create(form)); assert.deepStrictEqual(sent('newGroup').pop(), { type: 'newGroup', sid: 't', name: 'My Group', ids: ['a', 'b', 'c'], due: [] });
    tabs({ ...TAB, group: { ...TAB.group, key: 'my group' } }, { ...FOUR, of: { groups: [{ ...GROUP, key: 'my group', name: 'My Group', ids: ['a', 'b', 'c'] }], canGroup: CAN } }); assert.strictEqual(plain(), form, 'the form till it is answered');
    g1.host({ type: 'groupMade', error: '' }); assert.deepStrictEqual([label(focused()), focused().dataset.group, rows(plain())[0]], ['My Group', '+group:my group', ['My Group', 'in order', true]]); }
  // Create wants a name, and spaces are none
  { four(); const f = toForm(); box2(f, 'work').click(); box2(f, 'first@example.com').click(); assert.strictEqual(create(f).disabled, true); typed(nameOf(f), '  '); assert.strictEqual(create(f).disabled, true); press(nameOf(f), 'Enter'); assert.deepStrictEqual(sent('newGroup'), []); }
  // the accounts go in the order they are ticked, not the list's; Enter that ends a word being composed makes nothing
  { four(); const f = toForm(); box2(f, 'work').click(); box2(f, 'first@example.com').click(); typed(nameOf(f), 'mine');
    nameOf(f).dispatchEvent(new g1.w.KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })); assert.deepStrictEqual(sent('newGroup'), []);
    press(nameOf(f), 'Enter'); assert.deepStrictEqual(sent('newGroup'), [{ type: 'newGroup', sid: 't', name: 'mine', ids: ['c', 'a'], due: [] }]);
    // refused with the focus on an account: it stays there
    box2(f, 'work').focus(); g1.host({ type: 'groupMade', error: 'x' }); assert.deepStrictEqual([err(f).hidden, focused() === box2(f, 'work')], [false, true]); }
  // Due date is there too (Sean, 2026-12-28: "why don't i see the due date toggle in creating a profile group?"): under
  // every account, ticked or not, beside when its week resets, as the group it is in now has it, off in none
  { const WEEKS = { a: 'Fri 8 AM', b: '', c: 'Mon 9 PM' }, OF = { groups: [{ ...GROUP, due: ['b'] }], canGroup: FOUR.of.canGroup.map((x) => ({ ...x, resets: WEEKS[x.id] })) };
    const all = (f, sel) => [...f.querySelectorAll('.it ' + sel)], sw = (f, name) => box2(f, name).querySelector('.due .sw'), on = (f) => all(f, '.sw').map((n) => n.getAttribute('aria-checked')).join(' '), places = (f) => boxes(f).map((b) => b[1]).join();
    const fresh = () => { four(TAB, { of: OF }); return toForm(); }, f = fresh();
    assert.deepStrictEqual([all(f, '.due').map((n) => n.textContent), on(f), all(f, '.sw').map((n) => n.getAttribute('aria-label'))],
      [['resets Fri 8 AMDue date', 'Due date', 'resets Mon 9 PMDue date'], 'false true false', ['first@example.com', 'second@example.com', 'work'].map((n) => 'Due date, ' + n)]);
    assert.strictEqual(sw(f, 'work').title, 'Off: click to turn on. Neighbours in the group with Due date on: the one whose week resets first is used first.');
    // a click switches it, one on its words too, each time; it ticks nothing, takes the focus from nowhere, and the host is
    // told by Create alone
    sw(f, 'work').click(); sw(f, 'second@example.com').click(); box2(f, 'first@example.com').querySelector('.due .what').click();
    assert.deepStrictEqual([on(f), places(f), g1.out, /^On: click to turn off\. /.test(sw(f, 'work').title)], ['true false true', ',,', [], true]);
    sw(f, 'first@example.com').click(); assert.deepStrictEqual([on(f), focused() === nameOf(f)], ['false false true', true]);
    // Enter and space are its own, not a tick; the focus stays on it as it is switched; the arrows go on through the rows
    sw(f, 'work').focus(); press(focused(), 'Enter'); press(focused(), ' '); assert.strictEqual(places(f), ',,');
    focused().click(); assert.deepStrictEqual([on(f), focused() === sw(f, 'work')], ['false false false', true]);
    focused().click(); press(focused(), 'ArrowUp'); assert.deepStrictEqual([on(f), focused() === box2(f, 'second@example.com')], ['false false true', true]);
    // switched before it is ticked or after, an account goes with its own; one that isn't ticked goes with none
    box2(f, 'work').click(); box2(f, 'second@example.com').click(); sw(f, 'second@example.com').click(); sw(f, 'first@example.com').click(); typed(nameOf(f), 'mine');
    assert.deepStrictEqual([on(f), places(f)], ['true true true', ',2,1']); create(f).click(); assert.deepStrictEqual(g1.out, [{ type: 'newGroup', sid: 't', name: 'mine', ids: ['c', 'b'], due: ['c', 'b'] }]);
    // refused, each is as it was; why goes as one is switched, and the next Create has them as they are then
    g1.host({ type: 'groupMade', error: 'x' }); assert.deepStrictEqual([on(f), err(f).hidden], ['true true true', false]);
    sw(f, 'work').click(); assert.strictEqual(err(f).hidden, true); create(f).click(); assert.deepStrictEqual(sent('newGroup').pop().due, ['b']);
    // while Create waits for its answer, one that is switched doesn't let it be pressed again
    sw(f, 'work').click(); assert.strictEqual(create(f).disabled, true);
    // unticked and ticked again, an account still goes with its own
    g1.host({ type: 'groupMade', error: 'x' }); box2(f, 'work').click(); box2(f, 'work').click(); create(f).click();
    assert.deepStrictEqual([on(f), sent('newGroup').pop()], ['true true true', { type: 'newGroup', sid: 't', name: 'mine', ids: ['b', 'c'], due: ['b', 'c'] }]);
    assert.strictEqual(on(fresh()), 'false true false', 'opened again, nothing is kept of it');
    const MORE = [account('d', 'third@example.com'), account('e', 'fifth@example.com')], OTHER = { ...GROUP, key: 'other', name: 'Other', ids: ['d', 'e'], due: ['e'] };
    four(TAB, { profiles: [...FOUR.profiles, ...MORE], of: { groups: [...OF.groups, OTHER], canGroup: [...OF.canGroup, ...MORE.map(({ id }) => ({ id, label: 'Other', resets: '' }))] } });
    assert.strictEqual(on(toForm()), 'false true false false true', 'whichever group it is in'); }
  // made below a profile: the focus is on its row there, not on the first
  { const ALL = FOUR.of.canGroup; four(TAB, { of: { groups: [], canGroup: ALL } }); const f = toForm(); for (const name of ['second@example.com', 'work']) box2(f, name).click(); typed(nameOf(f), 'late'); press(nameOf(f), 'Enter');
    tabs(TAB, { ...FOUR, of: { groups: [{ ...GROUP, key: 'late', name: 'late', ids: ['b', 'c'] }], canGroup: ALL } }); g1.host({ type: 'groupMade', error: '' });
    assert.deepStrictEqual([names().slice(0, 2), label(focused())], [['first@example.com', 'late'], 'late']); }
  // from the keyboard: Space and Enter tick, the arrows go through the accounts
  { four(); const f = toForm(); box2(f, 'work').focus(); press(focused(), ' '); press(focused(), 'ArrowDown'); assert.strictEqual(label(focused()), 'first@example.com'); press(focused(), 'Enter'); press(focused(), 'ArrowUp');
    assert.deepStrictEqual([label(focused()), boxes(f).map((b) => b[1]), plain() === f], ['work', ['2', '', '1'], true]); }
  // what the host sends as it is open leaves it, and what is typed and ticked; a submenu closing and a resize too
  { four(); const f = toForm(); typed(nameOf(f), 'mi'); nameOf(f).setSelectionRange(1, 1); box2(f, 'second@example.com').click();
    tabs({ ...TAB, group: { ...TAB.group, rows: SAYS } }, { ...FOUR, of: { groups: [{ ...GROUP, rows: SAYS }], canGroup: CAN } }); g1.w.dispatchEvent(new g1.w.Event('resize'));
    g1.host({ type: 'connectionsPage', has: true }); g1.host({ type: 'connectionsPage', has: false });
    assert.deepStrictEqual([plain() === f, nameOf(f).value, nameOf(f).selectionStart, boxes(f).map((b) => b[1])], [true, 'mi', 1, ['', '1', '']]);
    // a click in it that is on nothing leaves it as well; one outside closes it
    f.querySelector('.note').click(); assert.strictEqual(plain(), f); g1.d.body.click(); assert.strictEqual(plain(), null);
    press(g1.d.body, 'Escape'); assert.strictEqual(plain(), null, 'closed, Escape brings nothing back');
    // an answer that comes for a form closed since, or for another, does nothing
    g1.host({ type: 'groupMade', error: 'late' }); assert.strictEqual(plain(), null); const next = toForm(); g1.host({ type: 'groupMade', error: 'late' }); assert.strictEqual(err(next).hidden, true); g1.host({ type: 'groupMade', error: '' }); assert.strictEqual(plain(), next); }
  // Escape, from wherever the focus is in it, and ‹: back to the list, on New group…
  for (const leave of [(f) => press(nameOf(f), 'Escape'), (f) => { box2(f, 'work').focus(); press(focused(), 'Escape'); }, (f) => f.querySelector('button[aria-label="Back"]').click()]) {
    four(); leave(toForm()); assert.deepStrictEqual([label(focused()), names()[0], g1.out], [NEW, 'personal', []], String(leave)); }
  // the list drawn again keeps the focus on New group…; a Codex tab has it, busy too; one account alone has none; names
  // are text
  tabs(TAB, { ...FOUR, of: { groups: [], canGroup: CAN } }); assert.strictEqual(label(focused()), NEW);
  four(BUSY_CODEX); assert.strictEqual(boxes(toForm()).length, 3);
  four(TAB, { of: { groups: [], canGroup: CAN.slice(0, 1) } }); assert.strictEqual(rows(open('profiles')).pop()[0], ADD);
  { const evil = '<b>x</b>'; four(TAB, { profiles: [account('a', evil), SECOND], of: { groups: [], canGroup: [{ id: 'a', label: evil, resets: evil }, { id: 'gone', label: '' }, CAN[1]] } }); const f = toForm();
    assert.deepStrictEqual([boxes(f).map((b) => [b[0], b[2]]), f.querySelectorAll('b').length], [[[evil, evil], ['second@example.com', 'personal']], 0]); f.querySelector('.it').click(); f.querySelectorAll('.it')[1].click(); typed(nameOf(f), 'n'); create(f).click(); g1.host({ type: 'groupMade', error: evil }); assert.deepStrictEqual([err(f).textContent, f.querySelectorAll('b').length], [evil, 0]); }
  close();

  // ---- a tab that waits: its message box, its tab's tooltip, and its row in the Sessions list; nothing spins
  const WAITS = 'waits until 4:00 PM', waiting = (offered) => ({ ...TAB, queued: 1, waiting: { text: WAITS, offered } }), says = () => [g1.$('#input').placeholder, g1.$('#send').title];
  tabs(waiting(false)); assert.deepStrictEqual([says(), g1.$('.tab').title, g1.$$('.tab.busy, .tab.bg').length], [['Queue another message…', 'Send'], 'One · claude · first@example.com · waits until 4:00 PM · double-click to rename', 0]);
  tabs(waiting(true)); assert.deepStrictEqual(says(), ['Message Claude…', 'Send']);
  for (const none of [{ waiting: null }, {}]) { tabs({ ...TAB, ...none }); assert.deepStrictEqual([says(), g1.$('.tab').title], [['Message Claude…', 'Send'], 'One · claude · first@example.com · double-click to rename']); }
  { const host = g1.host, KEY = 'claude:s1', pastRow = (k) => g1.$$('#past .row').find((r) => r.dataset.k === k), when = (k) => pastRow(k).querySelector('.w').textContent;
    const session = (key, open) => ({ key, kind: 'claude', title: 'chat ' + key.slice(-2), when: '5m ago', open }), past = (more) => host({ type: 'past', failed: [], sessions: [session(KEY, true), session('claude:s2', true), session('claude:s3', false)], ...more });
    host({ type: 'tabs', tabs: [], active: null }); past(); assert.strictEqual(when(KEY), 'open · 5m ago', 'an older host');
    host({ type: 'waits', waits: { [KEY]: 'waits until 4:00 PM' } }); assert.ok(pastRow(KEY).textContent.includes('waits until 4:00 PM'));
    assert.deepStrictEqual([KEY, 'claude:s2', 'claude:s3'].map(when), ['open · waits until 4:00 PM', 'open · 5m ago', '5m ago']);
    // it changes and goes, with a search typed: the search, its focus and its cursor stay
    const find = () => g1.$('#past input'); find().focus(); typed(find(), 's1'); find().setSelectionRange(1, 1);
    for (const [waits, is] of [[{ [KEY]: 'waits for you' }, 'open · waits for you'], [{}, 'open · 5m ago']]) {
      host({ type: 'waits', waits }); assert.deepStrictEqual([when(KEY), focused() === find(), find().value, find().selectionStart, pastRow('claude:s2').hidden, pastRow(KEY).hidden], [is, true, 's1', 1, true, false]);
    }
    // nor is anything else in the list touched, for this chat or another: a copy's name being typed stays, with its
    // focus and its cursor
    typed(find(), ''); pastRow(KEY).querySelector('.fork').click(); const named = pastRow(KEY).querySelector('input.forkname'); typed(named, 'half a na'); named.setSelectionRange(2, 5); g1.out.length = 0;
    for (const [waits, first, second] of [[{ 'claude:s2': 'waits for you' }, 'open · 5m ago', 'open · waits for you'], [{ [KEY]: WAITS }, 'open · ' + WAITS, 'open · 5m ago'], [{}, 'open · 5m ago', 'open · 5m ago']]) {
      host({ type: 'waits', waits });
      assert.deepStrictEqual([[KEY, 'claude:s2', 'claude:s3'].map(when), focused() === named, pastRow(KEY).contains(named), named.value, named.selectionStart, named.selectionEnd], [[first, second, '5m ago'], true, true, 'half a na', 2, 5]);
    }
    press(named, 'Enter'); assert.deepStrictEqual(g1.out, [{ type: 'forkPast', key: KEY, title: 'half a na' }]);
    // on another tab nothing shows; back on Sessions it does
    const etab = (name) => g1.$$('#past .etab').find((b) => b.textContent.startsWith(name)).click();
    etab('Rules'); host({ type: 'waits', waits: { [KEY]: WAITS } }); etab('Sessions'); assert.strictEqual(when(KEY), 'open · ' + WAITS);
    // it comes with the list as well, which says all there are
    past({ waits: { [KEY]: WAITS } }); assert.strictEqual(when(KEY), 'open · ' + WAITS); past(); assert.strictEqual(when(KEY), 'open · 5m ago'); }
  g1.w.close();
}

// ---- a double-click on a tab's name asks the host to rename it; it does not switch tabs or close anything
{
  const p3 = page(ICONS); p3.out.length = 0;
  p3.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'First' }), tab({ id: 'b', kind: 'codex', title: 'Second' })], active: 'a' });
  const names = p3.$$('.tab .t');
  assert.deepStrictEqual(p3.$$('.tab').map((n) => n.title), ['First · claude · double-click to rename', 'Second · codex · double-click to rename']);
  names[1].dispatchEvent(new p3.w.MouseEvent('dblclick', { bubbles: true, cancelable: true }));
  assert.deepStrictEqual(p3.out, [{ type: 'rename', sid: 'b' }]);
  p3.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'First' }), tab({ id: 'b', kind: 'codex', title: 'Renamed' })], active: 'a' });
  assert.deepStrictEqual(p3.$$('.tab .t').map((n) => n.textContent), ['First', 'Renamed'], 'the new name arrives from the host like any other change');
  p3.w.close();
}

// ---- a company file's mark in Claude's place (icons.claude): where a line only says Claude's or Codex's, the agent's own
// icon, not the mark, which reads as the company's gateway (Sean, 2026-12-27: "it should be claude icon instead of [the company's],
// right?", and of the session list, "is it the same case"). Without Claude Code there is no icon of Claude's: the letter,
// never the mark
{
  const CO = { glyph: 'vscode-resource://host/co/mark.svg', tint: 'var(--vscode-foreground)' }, OWN = { glyph: 'vscode-resource://host/cc/claude-logo.svg', tint: '#D97757' };
  const session = { key: 'claude:a', kind: 'claude', title: 'gate run', when: '2m', how: 'Claude', open: false, file: '', size: '' };
  const theirs = { ...session, key: 'codex:b', kind: 'codex', how: 'Codex' }, X = ['k codex', 'X'];   // no icon of Codex's in either: its own letter
  for (const [marks, want, text] of [[{ claude: OWN, company: CO }, 'k glyph m-claude', ''], [{ company: CO }, 'k claude', 'C']]) {
    const c = page({ claude: CO }, marks), of = (n) => [n.className, n.textContent];
    c.host({ type: 'tabs', tabs: [], active: null });
    c.host({ type: 'past', tab: 'sessions', failed: [], sessions: [session, theirs], rules: [], mcp: [], agents: [], commands: [], skills: [{ name: 'mine', source: 'yours', description: '', file: '/m', files: ['SKILL.md'], by: ['claude', 'codex'] }] });
    assert.deepStrictEqual(c.$$('#past .row .k').filter(c.shown).map(of), [[want, text], X], 'the past sessions');
    [...c.$$('#past .etab')].find((b) => b.textContent.startsWith('Skills')).click();
    assert.deepStrictEqual(c.$$('#past .row .by .k').filter(c.shown).map(of), [[want, text], X], 'who has a skill');
    c.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'a' })], active: 'a', profiles: [] });
    c.host({ type: 'event', sid: 'a', ev: { kind: 'note', vendor: 'claude', text: 'Continued on Claude' } });
    assert.deepStrictEqual(of(c.$('#panes .switch .k')), [want, text], 'where a chat went on with Claude');
    c.$('#add').click(); const none = [...c.$$('#menu .it')].find((i) => i.querySelector('.l').textContent === 'Claude tab');
    assert.deepStrictEqual(of(none.querySelector('.k')), [want, text], 'a new tab with no profile, whose own icon is Claude\'s');
    c.w.close();
  }
}

// ---- no vendor icons: letters everywhere. Nothing the host supplies can break out of the script, the stylesheet, or the markup.
{
  const p2 = page({ codex: { image: 'x</script><script>window.pwned=1</script>', glyph: 'y"); } </style><script>window.pwned=2</script>' } });
  assert.strictEqual(p2.w.pwned, undefined, 'icon URIs are escaped inside the script and the stylesheet');
  assert.deepStrictEqual(p2.out, [READY], 'page script still ran');
  const evil = '<img src=x onerror="window.pwned=3"><script>window.pwned=4</script>';
  p2.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: evil, model: 'm', models: [opt('m', evil, evil)], efforts: [opt(''), opt('e', evil)], effort: 'e', mode: evil, modes: [evil], actualModel: evil })], active: 'a' });
  // the model pill's list: a model's name, its efforts and its default effort are text in each of its two lists; and
  // the fast mode toggle is drawn from what the tab says of it, a state that is none included
  p2.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: evil, model: evil, effort: evil, models: [mopt(evil, evil, evil, [evil], { defaultEffort: evil, fast: true })], efforts: [opt(''), opt(evil, evil)], fast: true, fastState: evil, mode: evil, modes: [evil], actualModel: evil })], active: 'a' });
  p2.$('#t-model').click(); p2.$$('#menu .it')[0].dispatchEvent(new p2.w.MouseEvent('mouseenter'));
  assert.deepStrictEqual([p2.$('#menu .it .l').textContent, p2.$('#submenu .h').textContent, p2.$('#submenu .note').textContent, p2.$('#submenu .it .l').textContent],
    [evil, evil + ' effort', 'Click the model itself for its default, ' + evil + '.', evil]);
  assert.deepStrictEqual([p2.$('#t-fast').className, p2.$('#t-fast').children.length, p2.$('#t-fast').textContent], ['tb on', 0, '↯']);
  p2.d.body.click();
  p2.host({ type: 'commands', kind: 'claude', list: [{ name: evil, description: evil, hint: evil }] });
  p2.host({ type: 'event', sid: 'a', ev: { kind: 'user', text: evil, queued: true } });
  p2.host({ type: 'event', sid: 'a', ev: { kind: 'tool_use', id: 't', name: evil, input: evil } });
  p2.host({ type: 'event', sid: 'a', ev: { kind: 'permission', id: 'p', tool: evil, input: { x: evil } } });
  p2.host({ type: 'meter', meter: { backendLabel: evil, level: 'ok', action: 'refresh', lines: [evil], segments: [{ text: evil, level: 'ok', title: evil }] } });
  // a profile's name, its way and its warning are text in the pill, the list and the usage panel (Review Focus 5)
  const EVIL_P = { id: evil, name: evil, vendor: 'claude', way: evil, company: false, warn: true, why: evil };
  p2.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: evil, profile: EVIL_P, switchTo: { kind: 'codex', byProfile: { [evil]: [{ value: evil, label: evil, efforts: [evil], defaultEffort: evil }] } } })], active: 'a', profiles: [EVIL_P, Object.assign({}, EVIL_P, { vendor: 'codex' })] });
  assert(p2.$('#m-profile').textContent.startsWith(evil), 'the name, as the text it is');
  p2.$('#m-profile').click(); p2.$$('#menu .it')[1].dispatchEvent(new p2.w.MouseEvent('mouseenter')); p2.$$('#submenu .it')[0].dispatchEvent(new p2.w.MouseEvent('mouseenter'));
  assert.deepStrictEqual([p2.$$('#menu .it .l')[0].textContent, p2.$$('#submenu .it .l')[0].textContent], [evil, evil]);
  p2.d.body.click(); p2.$('#m-usage').click(); p2.$('#m-usage').click();
  p2.$('#t-model').click(); p2.d.body.click(); p2.$('#t-mode').click(); p2.d.body.click(); p2.$('#t-slash').click();
  assert.strictEqual(p2.w.pwned, undefined, 'text from the host is never parsed as markup');
  assert.deepStrictEqual(p2.$$('img').map((i) => i.className), ['wi'], 'no image but the working line\'s own'); assert.strictEqual(p2.$$('script').length, 1, 'only the page script itself');
  assert.strictEqual(p2.$('.tab .t').textContent, evil, 'it is shown as the text it is');
  const k = p2.d.querySelector('.tab .k');
  assert.deepStrictEqual([k.tagName, k.textContent], ['SPAN', 'C'], 'letters when the vendor icon is absent');
  p2.d.body.click(); p2.$('#add').click();
  assert.deepStrictEqual([p2.$$('#menu .it .l')[0].textContent, p2.$$('#menu .mk .k').map((k) => k.textContent)], [evil, ['C', 'X']], 'the "+" list: a name as the text it is; letters for marks');
  p2.w.close();
}

// ---- an answer is Markdown, drawn; and the transcript keeps to its end
{
  const p5 = page(ICONS); p5.out.length = 0;
  p5.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A' }), tab({ id: 'b', kind: 'codex', title: 'B' })], active: 'a' });
  const e5 = (e, sid) => p5.host({ type: 'event', sid: sid || 'a', ev: e });
  const log = p5.$$('.pane')[0].querySelector('.log');
  let height = 1000; Object.defineProperty(log, 'scrollHeight', { get: () => height }); Object.defineProperty(log, 'clientHeight', { get: () => 200 });
  const at = () => { p5.frame(); return log.scrollTop; };   // where it is, once drawn
  const userScrolls = (to) => { p5.frame(); log.scrollTop = to; log.dispatchEvent(new p5.w.Event('scroll')); };

  e5({ kind: 'user', text: '**not** drawn: what the user wrote is shown as written' });
  assert.strictEqual(log.querySelector('.user').innerHTML, '**not** drawn: what the user wrote is shown as written');
  e5({ kind: 'delta', text: '## Wh' }); e5({ kind: 'delta', text: 'at\n\n- **one**\n- tw' });
  assert.strictEqual(log.querySelector('.live').innerHTML, '<h2>What</h2><ul><li><strong>one</strong></li><li>tw</li></ul>', 'drawn as it arrives');
  e5({ kind: 'text', text: '## What\n\n- **one**\n- two, in [a.js:3](src/a.js#L3)\n\n`code`' });
  assert.strictEqual(log.querySelectorAll('.live').length, 0);
  const ans = log.querySelector('.assistant');
  assert.strictEqual(ans.className, 'msg assistant md');
  assert.strictEqual(ans.innerHTML, '<h2>What</h2><ul><li><strong>one</strong></li><li>two, in <a title="src/a.js#L3" href="#" data-open="src/a.js#L3">a.js:3</a></li></ul><p><code>code</code></p>');
  ans.querySelector('a').click();
  assert.deepStrictEqual(p5.out.pop(), { type: 'open', target: 'src/a.js#L3', sid: 'a' }, 'a link to a file asks the host to open it, with the chat that says it');
  e5({ kind: 'delta', text: 'next ' }); e5({ kind: 'text', text: 'next answer' });
  assert.strictEqual(log.querySelectorAll('.assistant')[1].textContent, 'next answer', 'one answer\'s arriving text does not run into the next');

  // at the end, it stays at the end as more arrives
  assert.strictEqual(at(), 1000);
  height = 1500; e5({ kind: 'tool_use', id: 't', name: 'Bash', input: { command: 'ls' } });
  assert.strictEqual(at(), 1500);
  // scrolled away to read, it is left where it is
  userScrolls(300); height = 2000; e5({ kind: 'text', text: 'more' }); e5({ kind: 'delta', text: 'and more' });
  assert.strictEqual(at(), 300);
  // scrolled back to the end, it keeps to it again
  userScrolls(1790); height = 2500; e5({ kind: 'text', text: 'again' });
  assert.strictEqual(at(), 2500);
  // a transcript given again is shown from its end, wherever the last one was left
  userScrolls(100); e5({ kind: 'clear' }); height = 4000;
  for (let i = 0; i < 30; i++) e5({ kind: 'text', text: 'past ' + i });
  e5({ kind: 'busy', busy: false }); e5({ kind: 'status', text: 'idle' });
  assert.strictEqual(at(), 4000, 'a resumed session opens on the last thing said');
  // a prompt that needs an answer shows in the dock, wherever the transcript is: the reader is left where they are
  // (Sean, 2026-12-20; it was brought into view at the transcript's end before the dock)
  userScrolls(100); height = 4200; e5({ kind: 'permission', id: 'p', tool: 'Bash', input: {} });
  assert.strictEqual(at(), 100);
  // coming back to a tab shows its end
  userScrolls(50);
  p5.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A' }), tab({ id: 'b', kind: 'codex', title: 'B' })], active: 'b' });
  p5.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A' }), tab({ id: 'b', kind: 'codex', title: 'B' })], active: 'a' });
  assert.strictEqual(at(), 4200);
  p5.w.close();
}

// ---- what comes in is measured, and the transcript taken to its end, in the page's frame: once for all that came since
// the last, never as it comes in. A scroll written between two frames waits for the last one to be done with, which takes a
// second in a page that another tab has just covered, and the pages of all chats share one thread: an agent writing in that
// page held up a new chat's page for as long as there were events (Sean, 2026-12-30: "i clicked the ask button, it came back
// empty with no composer", "actually it came back but took forever")
{
  const pm = page(ICONS), did = [], jump = () => pm.$('.pane:not([hidden]) .jump'), waits = [];
  const listen = pm.w.EventTarget.prototype.addEventListener; pm.w.EventTarget.prototype.addEventListener = function (name, f, o) { if (['wheel', 'touchstart', 'touchmove'].includes(name) && !(o && o.passive)) waits.push(name); return listen.call(this, name, f, o); };
  const tabsM = (a, active = 'a') => pm.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A', ...a }), tab({ id: 'b', kind: 'codex', title: 'B' })], active });
  const e = (x, sid = 'a') => pm.host({ type: 'event', sid, ev: x }), text = { kind: 'text', text: 'more' };
  tabsM(); pm.frame();
  // a page that is laid out: 200 of the transcript's `height` in sight, a tool's output a pixel high for each letter of it
  // up to its box's 100, and nothing of a tab behind another. What the page asks of it, and each scroll of its own, in
  // `did`. `high`: of the pane. `room`: what the message box leaves to it while it is measured, at its smallest
  const log = pm.$('.log'), input = pm.$('#input'); let top = 0, height = 1000, high = 200, room = 0, behind = false;
  const cut = (n) => (behind || n.closest('[hidden]') ? 0 : n.classList.contains('toolres') ? n.textContent.length : n.classList.contains('log') ? height : n.id === 'input' ? n.value.length : 20);
  const tall = () => high + (input.style.height === 'auto' ? room : 0), at = () => Math.max(0, Math.min(top, height - tall()));
  // whoever asks for a size has the page laid out, and a transcript that is too far down for that is moved up, for good
  const laid = { scrollTop: at, scrollHeight: cut, clientHeight: (n) => Math.min(cut(n), n === log ? tall() : 100), offsetHeight: cut, offsetWidth: cut };
  for (const [name, is] of Object.entries(laid)) Object.defineProperty(pm.w.HTMLElement.prototype, name, { get() { did.push(name); top = at(); return is(this); }, set(x) { did.push('scrolls'); if (this === log) top = x; top = at(); } });
  const place = pm.w.HTMLElement.prototype.getBoundingClientRect; pm.w.HTMLElement.prototype.getBoundingClientRect = function () { did.push('place'); return place.call(this); };
  pm.w.HTMLElement.prototype.scrollIntoView = () => { did.push('into view'); top = at(); };

  const ASKED = [{ question: 'Which?', options: [{ label: 'A' }, { label: 'B' }], multiSelect: false }], DO = { kind: 'note', text: 'to act on', actions: [{ id: 'x', label: 'Do It' }] };
  for (const x of [{ kind: 'user', text: 'q' }, { kind: 'user', text: 'later', queued: true, qid: 'q1' }, { kind: 'delta', text: 'an ' }, { kind: 'delta', text: 'answer' }, { kind: 'text', text: 'an answer' }, { kind: 'thinking', text: 'hm' },
    { kind: 'tool_use', id: 't', name: 'Bash', input: { command: 'ls' } }, { kind: 'tool_result', id: 't', text: 'a file' }, { kind: 'permission', id: 'p', tool: 'Bash', input: { command: 'ls' } }, { kind: 'taken_back', id: 'p' },
    { kind: 'question', id: 'k', questions: ASKED }, { kind: 'answered', questions: ASKED, answers: { 'Which?': 'A' } }, { kind: 'subagent', name: 'one', state: 'started' }, { kind: 'dequeued', qid: 'q1' }, { kind: 'note', text: 'said' }, DO,
    { kind: 'result', ok: true, duration_ms: 1000, at: 'a1', session: 's1' }, { kind: 'error', text: 'no' }, { kind: 'status', text: 'ready' }, { kind: 'busy', busy: false }, { kind: 'clear' }, text]) {
    e(x); assert.deepStrictEqual(did, [], x.kind + ': as it comes in, nothing is measured and nothing scrolled');
  }
  tabsM({ busy: true, busySince: Date.now(), topic: 'keys' }); assert.deepStrictEqual(did, [], 'nor as the tab\'s state does');
  pm.frame(); assert.deepStrictEqual([top, did.filter((x) => x === 'scrolls').length], [800, 1], 'the next frame takes it to its end, once');

  // a browser tells of a scroll at the start of the next frame, before what the page does in that frame
  let told = 0; const next = () => { if (at() !== told) { told = at(); log.dispatchEvent(new pm.w.Event('scroll')); } pm.frame(); return [at(), jump().hidden ? 'hidden' : jump().classList.contains('news') ? 'dot' : 'shown']; };
  // the user's hand is told of before the scroll that it makes
  const hears = (name, on = log.firstElementChild, o = {}) => { on.dispatchEvent(Object.assign(new pm.w.Event(name, { bubbles: true }), o)); }, wheel = (deltaY = -100) => hears('wheel', undefined, { deltaY }), finger = (on) => { hears('touchstart', on); hears('touchmove', on); };
  height = 1500; e(text); assert.deepStrictEqual(next(), [1300, 'hidden']);
  height = 2000; e(text); assert.deepStrictEqual(next(), [1800, 'hidden'], 'told of its own scroll with more below since, it goes on following');
  wheel(); top = 1000; height = 2500; e(text); assert.deepStrictEqual(next(), [1000, 'dot'], 'the reader has scrolled up, as more came: he is left there, and told of it');
  top = 1100; e(text); assert.deepStrictEqual(next(), [1100, 'dot'], 'down some, too');
  top = 1800; e(text); assert.deepStrictEqual(next(), [1800, 'dot'], 'and as far as where the end was');
  behind = true; log.dispatchEvent(new pm.w.Event('scroll')); behind = false; pm.sized(log);
  assert.deepStrictEqual(next(), [1800, 'dot'], 'a scroll told of once another tab of VS Code\'s is in front, where the page has no size, says nothing');
  behind = true; e(text); pm.frame(); behind = false; pm.sized(log); assert.deepStrictEqual(next(), [1800, 'dot'], 'nor does what comes there take him away');
  top = 2270; assert.deepStrictEqual(next(), [2270, 'hidden'], 'all but at the end counts as there, and he is not moved while nothing comes');
  height = 2600; e(text); assert.deepStrictEqual(next(), [2400, 'hidden'], 'what comes is followed again');
  // an output he opens, say, makes it longer with no event: he reads on in it, and what comes then doesn't take him away
  height = 3400; top = 2700; next(); height = 3500; e(text); assert.deepStrictEqual(next(), [2700, 'dot'], 'scrolled down, but not to the end');
  // back at the end by hand, in steps, and more comes before the last of them is told of. The pane is higher by then, so
  // that its end is further up than where he left it
  high = 1000; pm.sized(log); assert.deepStrictEqual(next(), [2500, 'hidden'], 'a higher pane has its end in sight: followed again');
  top = 2000; next(); high = 1200; pm.sized(log); top = 2270; assert.deepStrictEqual(next(), [2270, 'hidden']);
  finger(); top = 2290; height = 3700; e(text); assert.deepStrictEqual(next(), [2500, 'hidden'], 'a step down is no way to leave it');
  height = 3500; high = 200; pm.sized(log); next();
  // up by less than what still counts as the end: he stays there while nothing comes, and is away as more does
  top = 3290; assert.deepStrictEqual(next(), [3290, 'hidden']); wheel(); top = 3289; height = 3550; e(text); assert.deepStrictEqual(next(), [3289, 'dot'], 'the smallest step up, as more came');
  height = 3500; jump().click(); assert.deepStrictEqual(next(), [3300, 'hidden']);
  // the box is measured as he types, and for that moment the transcript has its room and is moved up by as much. That is
  // no way to leave the end either: it goes back there, also where more has come since
  const types = (words) => { input.value = words; input.dispatchEvent(new pm.w.Event('input', { bubbles: true })); };
  room = 120; types('a line'); assert.strictEqual(at(), 3180); assert.deepStrictEqual(next(), [3300, 'hidden'], 'typed, with nothing new');
  types('a line, and'); height = 3600; e(text); assert.deepStrictEqual(next(), [3400, 'hidden'], 'typed, and more came');
  top = 1000; next(); types('a line, and on'); assert.deepStrictEqual(next(), [1000, 'shown'], 'typed, from up in it: left there');
  room = 0; types(''); height = 3500; jump().click(); next(); next();
  // shorter for a moment, as a message that waited is taken up, with a word on the tab's state right then: the same
  height = 3300; tabsM({ busy: true, busySince: Date.now() }); height = 3600; e(text); assert.deepStrictEqual(next(), [3400, 'hidden'], 'shorter, then longer');
  height = 3500; tabsM(); next(); next();
  types('a word'); did.length = 0; pm.frame(); assert.deepStrictEqual(did, [], 'typed, and nothing moved by it: the next frame has nothing to do'); types('');
  // Chrome lays the page out between two frames by itself, too: when what the pointer rests on goes, to see what is there now.
  // A transcript that is shorter just then is moved up. So where it is as more comes doesn't say who moved it: the user has
  // if his hand was a moment ago on what takes it up. A click in it isn't that, nor any other key
  let now = Date.now(); pm.w.Date.now = () => now;
  const press = (on = log) => hears('pointerdown', on), lift = (name = 'pointerup') => hears(name, pm.d.body), key = (on, k = 'PageUp', o = {}) => hears('keydown', on, { key: k, ...o });
  const moved = (hand) => { height = 3500; jump().click(); next(); next(); now += 1e4; hand(); top = 3000; height = 3600; e(text); const [to, arrow] = next(); return to === 3000 && arrow === 'dot' ? 'away' : to === 3400 && arrow === 'hidden' ? 'at its end' : [to, arrow]; };
  for (const [hand, where] of [[() => {}, 'at its end'],
    [() => wheel(), 'away'], [() => wheel(100), 'at its end'], [() => wheel(0), 'at its end'], [() => { wheel(); now += 999; }, 'away'], [() => { wheel(); now += 1000; }, 'at its end'],
    [() => { wheel(); wheel(100); }, 'at its end'], [() => { wheel(); wheel(0); }, 'away'], [() => { wheel(100); wheel(); }, 'away'],
    // a finger's moves are told to what it was put on, which may be gone by then: an answer being written is drawn anew
    [() => finger(), 'away'], [() => finger(input), 'at its end'], [() => hears('touchstart'), 'at its end'], [() => { const on = log.appendChild(pm.d.createElement('p')); hears('touchstart', on); on.remove(); hears('touchmove', on); }, 'away'],
    [() => { press(); now += 5000; }, 'away'], [() => { press(); now += 5000; lift(); now += 999; }, 'away'], [() => { press(); lift(); now += 1000; }, 'at its end'], [() => { press(); lift('pointercancel'); now += 1000; }, 'at its end'],
    [() => { press(); lift('contextmenu'); now += 999; }, 'away'], [() => { press(); lift('contextmenu'); now += 1000; }, 'at its end'],
    [() => press(log.firstElementChild), 'at its end'], [() => { press(log.firstElementChild); lift(); }, 'at its end'], [() => hears('click'), 'at its end'], [() => { press(input); lift(); }, 'at its end'], [() => { wheel(); now += 999; lift(); now += 1; }, 'at its end'],
    ...['PageUp', 'ArrowUp', 'Home', 'Tab'].map((k) => [() => key(pm.d.body, k), 'away']), ...['PageDown', 'ArrowDown', 'End', 'Escape', 'Shift', 'c', 'Enter', ' '].map((k) => [() => key(pm.d.body, k), 'at its end']),
    [() => key(pm.d.body, ' ', { shiftKey: true }), 'away'], [() => key(pm.d.body, 'c', { shiftKey: true }), 'at its end'],
    // a key takes the transcript up from in it, or with the keyboard nowhere
    [() => key(log.firstElementChild), 'away'], [() => key(jump()), 'at its end'], [() => key(input), 'at its end'], [() => key(pm.$('#m-profile')), 'at its end'],
    // typed in a field in it, such as a fork's name, which the browser brings back into sight then
    [() => { const f = log.insertBefore(pm.d.createElement('input'), log.firstElementChild); hears('input', f); f.remove(); }, 'away'], [() => hears('input', input), 'at its end']]) assert.deepStrictEqual(moved(hand), where, String(hand));
  assert.deepStrictEqual(waits, [], 'the browser scrolls on without waiting for this page to have heard of it');
  // another zoom has the text wrapped anew, and the place rounded anew: told of that before its pane's new size, it is at its end still
  for (const [by, to] of [[-2, [3400, 'hidden']], [2, [3400, 'hidden']], [-3, [3297, 'shown']], [3, [3303, 'shown']]]) {
    height = 3500; jump().click(); next(); next(); height = 3600; top = 3300 + by; next(); pm.sized(log); assert.deepStrictEqual(next(), to, by + ' px from where it was');
  }
  height = 3500; jump().click(); next(); next();
  // Chrome moves it, too, as things above what is in sight go: not at its end, where that would look like the reader's
  // doing, but for whoever is up in it, to keep what he reads in its place
  const held = () => [...pm.d.styleSheets].flatMap((x) => [...x.cssRules]).some((r) => r.style && r.style.getPropertyValue('overflow-anchor') === 'none' && log.matches(r.selectorText));
  assert.deepStrictEqual([jump().hidden, held()], [true, true]); top = 1000; next(); assert.deepStrictEqual([jump().hidden, held()], [false, false]);

  // told to go to its end, it goes, though the reader's last scroll is still to be told of
  const send = () => { pm.$('#input').value = 'hello'; pm.$('#input').dispatchEvent(new pm.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); };
  for (const [what, go] of Object.entries({ 'the arrow': () => jump().click(), 'a message sent': send, 'a note with buttons': () => e(DO), 'the transcript given again': () => { e({ kind: 'clear' }); e(text); }, 'its tab shown': () => { tabsM({}, 'b'); tabsM(); } })) {
    top = 300; assert.deepStrictEqual(next().slice(0, 1), [300]); assert.strictEqual(jump().hidden, false, what);
    wheel(); top = 290; go(); assert.deepStrictEqual(next(), [3300, 'hidden'], what);
    height = 3600; e(text); assert.deepStrictEqual(next(), [3400, 'hidden'], what + ': and what follows is followed'); height = 3500;
  }
  // the pane has another size: at its end at once, in the frame that draws it so, and not a frame later
  next(); height = 3700; pm.sized(log); assert.strictEqual(at(), 3500);
  // the prompt pinned over the transcript is the one for where it is by then: in the same frame, not one later
  {
    e({ kind: 'user', text: 'the prompt' }); const user = pm.$('.msg.user'), rect = (y) => ({ top: y, bottom: y + 20, left: 0, right: 0, width: 0, height: 20 });
    user.getBoundingClientRect = () => rect(3550 - at()); log.getBoundingClientRect = () => rect(0);
    pm.frame(); assert.strictEqual(pm.$('.pane .pinned').hidden, true, 'its bubble in sight');
    height = 4000; e(text); pm.frame(); assert.deepStrictEqual([pm.$('.pane .pinned').hidden, pm.$('.pane .pinned').textContent], [false, 'the prompt']);
    user.scrollIntoView = () => { top = 3500; }; now += 1e4; pm.$('.pane .pinned').click(); height = 4100; e(text); assert.deepStrictEqual(next(), [3500, 'dot'], 'a click on it goes there, as more comes, too');
    height = 4000; jump().click(); next(); next();
    user.getBoundingClientRect = () => rect(10); pm.sized(log); pm.frame(); assert.strictEqual(pm.$('.pane .pinned').hidden, true, 'and where another size of the pane brings its bubble back in sight');
  }
  // whatever makes it longer with no event of its own counts as well: each turn's line gets its ⑂ once the tab's session is known
  const forks = () => [...pm.$$('.pane')[0].querySelectorAll('.fork')].map((b) => !b.hidden);
  for (const at of ['a2', 'a3']) e({ kind: 'turnEnd', at, session: 's1' });
  assert.deepStrictEqual([forks(), next()], [[false, false], [3800, 'hidden']]); height = 4050; tabsM({ session: 's1' }); assert.deepStrictEqual([forks(), next()], [[true, true], [3850, 'hidden']], 'its lines have their ⑂');
  did.length = 0; tabsM({ session: 's1' }); pm.frame(); assert.deepStrictEqual(did, ['into view'], 'said again, it changes no line: only the row of tabs is measured');
  // a tool's output that its box cuts is marked so, for a click to open it: once drawn, and in a tab behind another once
  // that is shown
  const outputs = (i) => [...pm.$$('.pane')[i].querySelectorAll('.toolres')].map((x) => x.classList.contains('more')), output = (n) => ({ kind: 'tool_result', id: 't' + n, text: 'x'.repeat(n) });
  for (const n of [300, 101, 102, 30]) { e(output(n)); e(output(n), 'b'); }
  assert.deepStrictEqual([outputs(0), outputs(1)], [[false, false, false, false], [false, false, false, false]]);
  pm.frame(); assert.deepStrictEqual([outputs(0), outputs(1)], [[true, false, true, false], [false, false, false, false]]);
  tabsM({}, 'b'); pm.frame(); assert.deepStrictEqual(outputs(1), [true, false, true, false]);
  // more than eight lines are more than its box holds: marked as it comes
  for (const n of [8, 9]) e({ kind: 'tool_result', id: 'l' + n, text: 'x\n'.repeat(n - 1) + 'x' }, 'b');
  assert.deepStrictEqual(outputs(1).slice(4), [false, true]); pm.frame(); assert.deepStrictEqual(outputs(1).slice(4), [false, true]);
  e({ kind: 'tool_result', id: 'none' }, 'b'); assert.strictEqual([...pm.$$('.toolres')].pop().textContent, '(no output)');
  // the box has the words of the tab in front, as high as they need
  const box = () => [pm.$('#input').value.length, pm.$('#input').style.height];
  pm.$('#input').value = 'x'.repeat(90); pm.$('#input').dispatchEvent(new pm.w.Event('input', { bubbles: true })); assert.deepStrictEqual(box(), [90, '90px']);
  tabsM(); assert.deepStrictEqual(box(), [0, '22px']); tabsM({}, 'b'); assert.deepStrictEqual(box(), [90, '90px']);
  types('x'.repeat(500)); assert.deepStrictEqual(box(), [500, '180px'], 'and no higher than this: it scrolls then');
  pm.host({ type: 'tabs', tabs: [], active: '' }); assert.deepStrictEqual(box(), [0, '22px']);
  pm.w.close();
}

// ---- the tab in front is kept in sight in the sidebar's row of tabs. That has the page laid out, so it is done in the page's
// frame, once for all that the host said of its tabs since the last one. An editor tab's page has no such row
for (const single of [false, true]) {
  const pr = page(ICONS), into = []; pr.w.HTMLElement.prototype.scrollIntoView = function (o) { into.push([this.querySelector('.t').textContent, { ...o }]); };
  const say = (active, busy) => pr.host({ type: 'tabs', tabs: active ? [tab({ id: 'a', kind: 'claude', title: 'A' }), tab({ id: 'b', kind: 'codex', title: 'B', busy })] : [], active, single });
  const drawn = () => { assert.deepStrictEqual(into, [], 'not as it is said'); pr.frame(); return into.splice(0); }, seen = (title) => (single ? [] : [[title, { block: 'nearest', inline: 'nearest' }]]);
  say('b', false); say('b', true); assert.deepStrictEqual(drawn(), seen('B'));
  say('a', true); assert.deepStrictEqual(drawn(), seen('A')); assert.deepStrictEqual(drawn(), []);
  say('', false); assert.deepStrictEqual(drawn(), [], 'no tab, nothing to show'); pr.w.close();
}

// ---- a transcript given again starts over: nothing of the one before is left in it, in the dock, behind the arrow keys or
// in what ⧉ copies
{
  const pc = page(ICONS), e = (x) => pc.host({ type: 'event', sid: 'a', ev: x }), input = pc.$('#input');
  pc.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A' })], active: 'a' });
  const up = () => { input.dispatchEvent(new pc.w.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true })); return input.value; };
  const log = pc.$('.pane .log'), dock = pc.$('.pane .dock');
  for (const x of [{ kind: 'user', text: 'one' }, { kind: 'text', text: 'its answer' }, { kind: 'permission', id: 'p', tool: 'Bash', input: { command: 'ls' } }, { kind: 'delta', text: 'half an ' }]) e(x);
  assert.deepStrictEqual([up(), dock.hidden], ['one', false]);
  e({ kind: 'clear' }); assert.deepStrictEqual([log.textContent, dock.textContent, dock.hidden], ['', '', true]);
  e({ kind: 'delta', text: 'answer' }); assert.strictEqual(log.textContent.trim(), 'answer');
  e({ kind: 'result', ok: true, duration_ms: 1000, at: 'a1', session: 's1' }); assert.deepStrictEqual([!!log.querySelector('.ln.fork'), !!log.querySelector('.ln.copy')], [true, false], 'no answer in it yet');
  e({ kind: 'user', text: 'two' }); assert.deepStrictEqual([up(), up()], ['two', 'two']);
  pc.w.close();
}

// ---- note 221: the line under an answer ends with ⑂ (fork up to it) and ⧉ (copy it); an answer read back gets one too
{
  const pf = page(ICONS); pf.out.length = 0;
  const tabsF = (a, b) => pf.host({ type: 'tabs', tabs: [with_(A, a), with_(B, b || {})], active: 'a' });
  const e = (sid, x) => pf.host({ type: 'event', sid, ev: x });
  const line = (i) => [...pf.$$('.pane')[i].querySelectorAll('.msg.result')].pop();
  const icons = (n) => [...n.querySelectorAll('.acts button')].map((b) => (b.classList.contains('fork') ? 'fork' : 'copy'));
  tabsF({ session: 's-1' }, { session: '' });
  e('a', { kind: 'user', text: 'q', queued: false }); e('a', { kind: 'text', text: 'Checking.' }); e('a', { kind: 'text', text: '**done**' });
  e('a', { kind: 'user', text: 'later', queued: true }); e('a', { kind: 'text', text: 'a sub-agent', sub: true });
  e('a', { kind: 'result', ok: true, duration_ms: 1000, at: 'a2', session: 's-1' });
  const l = line(0), fork = l.querySelector('.fork'), copy = l.querySelector('.copy');
  assert.deepStrictEqual([icons(l), fork.getAttribute('aria-label'), copy.getAttribute('aria-label'), fork.title, copy.title, l.textContent],
    [['fork', 'copy'], 'Fork from here', 'Copy', 'Fork from here', 'Copy', 'done · 1.0s'], 'drawn, not written: the line says what it said');
  { const realSet = pf.w.setTimeout, held = []; pf.w.setTimeout = (f, ms) => { held.push({ f, ms }); return 1e9 + held.length; };   // a handle no real timer has
    try { copy.click(); } finally { pf.w.setTimeout = realSet; }
    assert.deepStrictEqual(pf.out.pop(), { type: 'copy', text: '**done**' }, "the answer as written: not a sub-agent's, not lost to a queued message");
    assert.deepStrictEqual([copy.textContent, copy.classList.contains('done'), copy.getAttribute('aria-label'), held.map((t) => t.ms)], ['copied', true, 'copied', [1200]], 'it says so, to a screen reader too');
    held[0].f();
    assert.deepStrictEqual([copy.textContent, !!copy.querySelector('svg'), copy.classList.contains('done'), copy.getAttribute('aria-label')], ['', true, false, 'Copy'], 'then as it was'); }
  // ⑂ asks for the copy's name in place (Sean, 2026-12-21): a box beside it, holding "<title> (fork)", chosen. Enter forks
  // with what is typed; Escape, or a click elsewhere, forks nothing
  const kd = (box, k) => box.dispatchEvent(new pf.w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const nameBox = () => l.querySelector('input.forkname');
  const before = pf.out.length;
  fork.click();
  assert.deepStrictEqual([pf.out.length, !!nameBox(), nameBox() && nameBox().value], [before, true, 'Claude 1 (fork)'], 'a box with the name it would get; nothing forked yet');
  assert.deepStrictEqual([nameBox().selectionStart, nameBox().selectionEnd, pf.d.activeElement === nameBox()], [0, 'Claude 1 (fork)'.length, true], 'chosen, to type over');
  kd(nameBox(), 'Escape');
  assert.deepStrictEqual([!!nameBox(), pf.out.length, fork.disabled], [false, before, false], 'Escape: no box, no fork');
  fork.click(); nameBox().dispatchEvent(new pf.w.FocusEvent('blur'));
  assert.deepStrictEqual([!!nameBox(), pf.out.length], [false, before], 'a click elsewhere: no box, no fork');
  fork.click(); nameBox().value = '  try the other way  '; kd(nameBox(), 'Enter');
  assert.deepStrictEqual([pf.out.pop(), !!nameBox()], [{ type: 'forkAt', sid: 'a', session: 's-1', at: 'a2', title: 'try the other way' }, false], 'Enter: forked, with the name typed');
  assert.strictEqual(fork.disabled, true, 'it waits while its copy is made');
  pf.host({ type: 'forkDone', sid: 'a', at: 'a2' });
  fork.click(); nameBox().value = '   '; kd(nameBox(), 'Enter');
  assert.deepStrictEqual(pf.out.pop(), { type: 'forkAt', sid: 'a', session: 's-1', at: 'a2', title: '' }, 'nothing typed: the host gives its own name');
  const n = pf.out.length; fork.click(); assert.deepStrictEqual([fork.disabled, pf.out.length, !!nameBox()], [true, n, false], 'it waits while its copy is made, no box');
  pf.host({ type: 'forkDone', sid: 'a', at: 'a2' }); assert.strictEqual(fork.disabled, false);
  tabsF({ session: 's-2' }); assert(!pf.shown(fork), 'a line of an earlier session: copy alone');
  tabsF({ session: 's-1' }); assert(pf.shown(fork));
  e('a', { kind: 'user', text: 'run it', queued: false }); e('a', { kind: 'result', ok: false, error: 'overloaded', at: 'a3', session: 's-1' });
  assert.deepStrictEqual(icons(line(0)), ['fork'], 'a failed turn: ⑂; no answer: no ⧉');
  e('a', { kind: 'text', text: 'old answer' }); e('a', { kind: 'turnEnd', at: 'a0', session: 's-1' });
  assert.deepStrictEqual([line(0).className, icons(line(0)), line(0).textContent], ['msg result past', ['fork', 'copy'], ''], 'an answer read back: the icons alone');
  const lines = pf.$$('.msg.result').length; e('a', { kind: 'turnEnd' }); assert.strictEqual(pf.$$('.msg.result').length, lines, 'nothing to offer: no line');
  e('b', { kind: 'text', text: 'codex said' }); e('b', { kind: 'result', ok: true });
  assert.deepStrictEqual(icons(line(1)), ['copy'], 'Codex: copy only');
  e('b', { kind: 'text', text: 'codex again' }); e('b', { kind: 'result', ok: true, subagents: { working: 0, finished: 1, interrupted: 0, list: [{ name: 'desk_audio', state: 'finished', reports: 1 }] } });
  assert.deepStrictEqual([...line(1).children].map((c) => c.className), ['sa', 'acts', 'subs'], 'with sub-agents: the icons end the line, before the table that opens under it');
  // a replay: a message queued during a turn and taken up since comes, an ordinary bubble marked `dequeued`, between the
  // turn's last text and its result; it is drawn after the result's line, as the live page had it. The line keeps ⧉,
  // with that text
  e('a', { kind: 'clear' }); e('a', { kind: 'user', text: 'q', queued: false }); e('a', { kind: 'text', text: 'the answer' });
  e('a', { kind: 'user', text: 'later', queued: false, dequeued: true }); e('a', { kind: 'result', ok: true, duration_ms: 1000, at: 'a5', session: 's-1' });
  assert.deepStrictEqual([[...pf.$$('.pane')[0].querySelectorAll('.log > .msg')].slice(-2).map((m) => m.className), icons(line(0))], [['msg result', 'msg user'], ['fork', 'copy']], 'drawn as an ordinary message, under the line, which keeps ⧉');
  line(0).querySelector('.copy').click(); assert.deepStrictEqual(pf.out.pop(), { type: 'copy', text: 'the answer' });
  pf.w.close();
}

// ---- away from its end, a round ↓ at the transcript's foot goes back to it, with a dot once anything new comes in
// below; sending a message goes back too (Sean, 2026-12-07: "if i scroll up to check the chat history in the chat tab,
// there's no way to come down to the bottm without scrolling all the way down")
{
  const pj = page(ICONS); pj.out.length = 0;
  pj.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A' }), tab({ id: 'b', kind: 'codex', title: 'B' })], active: 'a' });
  const ej = (e) => pj.host({ type: 'event', sid: 'a', ev: e });
  const log = pj.$$('.pane')[0].querySelector('.log'), jump = pj.$$('.pane')[0].querySelector('.jump');
  let height = 1000; Object.defineProperty(log, 'scrollHeight', { get: () => height }); Object.defineProperty(log, 'clientHeight', { get: () => 200 });
  const at = () => { pj.frame(); return log.scrollTop; };   // where it is, once drawn
  const userScrolls = (to) => { pj.frame(); log.scrollTop = to; log.dispatchEvent(new pj.w.Event('scroll')); };
  const seen = () => (jump.hidden ? 'hidden' : jump.classList.contains('news') ? 'dot' : 'shown');
  assert.ok(jump, 'each pane has a way back to the end of its transcript');
  assert.deepStrictEqual([jump.tagName, jump.type, jump.tabIndex, jump.previousElementSibling === log, !!jump.querySelector('svg')], ['BUTTON', 'button', -1, true, true], 'an arrow at the foot of the transcript, out of the Tab order');
  for (let i = 0; i < 5; i++) ej({ kind: 'text', text: 'past ' + i });
  assert.strictEqual(seen(), 'hidden', 'not while the end is in view');
  userScrolls(300);
  assert.deepStrictEqual([seen(), jump.title], ['shown', 'Jump to the bottom'], 'scrolled away from the end, the way back shows');
  ej({ kind: 'session', id: 's1' });
  assert.strictEqual(seen(), 'shown', 'no dot for what adds nothing to the transcript');
  height = 1400; ej({ kind: 'text', text: 'new' });
  assert.deepStrictEqual([at(), seen(), jump.title], [300, 'dot', 'Jump to the bottom: new output'], 'something new below: a dot, and the reader is left where they are');
  // the dot goes with the button: back at the end by hand, and away again, it shows without one
  userScrolls(1190); assert.strictEqual(seen(), 'hidden');
  userScrolls(200); assert.deepStrictEqual([seen(), jump.title], ['shown', 'Jump to the bottom'], 'the dot was for what is now seen');
  // more text streaming into an answer already there is new too
  userScrolls(1190); ej({ kind: 'delta', text: 'and ' }); userScrolls(200);
  assert.strictEqual(seen(), 'shown');
  ej({ kind: 'delta', text: 'more' }); assert.strictEqual(seen(), 'dot');
  // and a message that waits its turn, sent from another window, say
  userScrolls(1190); userScrolls(200); assert.strictEqual(seen(), 'shown');
  ej({ kind: 'user', text: 'later', queued: true, qid: 'q1' }); assert.strictEqual(seen(), 'dot');
  // a click goes to the end, and the transcript keeps to it again; pressing it leaves the keyboard in the message box
  const press = new pj.w.MouseEvent('mousedown', { bubbles: true, cancelable: true }); jump.dispatchEvent(press);
  assert.ok(press.defaultPrevented, 'pressing it does not take the focus');
  jump.click();
  assert.deepStrictEqual([at(), seen()], [1400, 'hidden']);
  height = 1600; ej({ kind: 'text', text: 'after' });
  assert.deepStrictEqual([at(), seen()], [1600, 'hidden'], 'and what follows is followed');
  // sending a message goes to the end, where it shows
  userScrolls(100); assert.strictEqual(seen(), 'shown');
  pj.$('#input').value = 'hello'; pj.$('#input').dispatchEvent(new pj.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  assert.deepStrictEqual(pj.out.pop(), { type: 'send', sid: 'a', text: 'hello' });
  assert.deepStrictEqual([at(), seen()], [1600, 'hidden'], 'sent from up the transcript, it goes to the end');
  height = 1700; ej({ kind: 'user', text: 'hello' }); assert.strictEqual(at(), 1700, 'where the message shows');
  // the end come into view with no scroll (the pane grown, what was below gone), it goes too
  userScrolls(0); assert.strictEqual(seen(), 'shown');
  height = 210; ej({ kind: 'session', id: 's2' }); pj.frame();
  assert.strictEqual(seen(), 'hidden', 'nothing below to go to');
  // it lies over the transcript's foot, centred, and takes no room from it: its margins give back its height
  const css = pj.d.querySelector('style').textContent;
  const rule = (sel) => { const m = css.match(new RegExp('(?:^|\\s)' + sel.replace(/[.]/g, '\\.') + '\\s*\\{([^}]*)\\}')); return m ? m[1] : ''; };
  const prop = (r, name) => (r.match(new RegExp('(?:^|;)\\s*' + name + ':\\s*([^;]+)')) || [])[1] || '';
  const box = rule('.jump'), [mt, , mb] = prop(box, 'margin').split(/\s+/).map(parseFloat);
  assert.strictEqual(mt + parseFloat(prop(box, 'height')) + mb, 0, 'no room taken: margin ' + prop(box, 'margin') + ' around a height of ' + prop(box, 'height'));
  assert.deepStrictEqual([prop(box, 'position'), prop(box, 'align-self'), +prop(box, 'z-index') > 0], ['relative', 'center', true], 'over the transcript, centred');
  assert.match(rule('.jump.news::after'), /border-radius:\s*50%/, 'the dot');
  pj.w.close();
}

// ---- while a session works, the foot of its transcript says so
{
  const p6 = page(ICONS); p6.out.length = 0;
  const tabs6 = (a, b) => p6.host({ type: 'tabs', tabs: [tab(Object.assign({ id: 'a', kind: 'claude', title: 'A' }, a)), tab(Object.assign({ id: 'b', kind: 'codex', title: 'B' }, b))], active: 'a' });
  const e6 = (e, sid) => p6.host({ type: 'event', sid: sid || 'a', ev: e });
  const foot = (i) => { const n = p6.$$('.pane')[i || 0].querySelector('.work'); return n.hidden ? null : [n.className, n.querySelector('.what').textContent, n.querySelector('.for').textContent]; };
  tabs6();
  assert.deepStrictEqual([foot(0), foot(1)], [null, null], 'nothing is said while nothing is done');
  const kids = [...p6.$$('.pane')[0].children].map((n) => [n.className, n.hidden]);
  assert.deepStrictEqual(kids, [['pinned', true], ['log', false], ['jump', true], ['dock', true], ['work', true], ['subs', true], ['subs bgs', true], ['subs mx', true], ['subs mx ix', true], ['subs mx pu', true]], 'under the transcript, above the message, after the dock of prompts waiting on the user; over it only the pinned prompt, hidden until a prompt scrolls off, and the way back to its end, hidden while the end shows; the sub-agents\' table hidden until a turn has some, the tasks in the background until the line opens them, and the session\'s usage, the index and the vendor\'s usage until the footer opens them');

  tabs6({ busy: true, busySince: Date.now() - 75000 });
  assert.deepStrictEqual([foot(0), foot(1)], [['work', 'Working…', '1m 15s'], null], 'each tab for itself');
  e6({ kind: 'thinking', text: 'hm' }); assert.strictEqual(foot()[1], 'Thinking…');
  e6({ kind: 'tool_start', name: 'Bash' }); assert.strictEqual(foot()[1], 'Running Bash…');
  e6({ kind: 'tool_use', id: 't', name: 'Bash', input: {} }); e6({ kind: 'tool_result', id: 't', text: 'ok' }); assert.strictEqual(foot()[1], 'Working…');
  e6({ kind: 'delta', text: 'The ' }); assert.strictEqual(foot()[1], 'Writing…');
  tabs6({ busy: true, busySince: Date.now() - 4000, queued: 2 }); assert.deepStrictEqual(foot(), ['work', 'Writing…', '4s · 2 queued']);

  // a prompt that waits on the user is not work
  e6({ kind: 'permission', id: 'p1', tool: 'Bash', input: {} });
  assert.deepStrictEqual(foot().slice(0, 2), ['work ask', 'Waiting for your answer']);
  p6.$$('.pane')[0].querySelector('.perm button').click();
  assert.deepStrictEqual(foot().slice(0, 2), ['work', 'Working…'].map((x, i) => (i ? foot()[1] : x)));
  assert.notStrictEqual(foot()[1], 'Waiting for your answer');

  // done, it is gone, and the next turn starts from nothing
  tabs6({ busy: false }); assert.strictEqual(foot(), null);
  tabs6({ busy: true, busySince: Date.now() }); assert.deepStrictEqual(foot(), ['work', 'Working…', '0s']);
  tabs6({}, { busy: true, busySince: 0 }); assert.deepStrictEqual([foot(0), foot(1)], [null, ['work', 'Working…', '']]);

  // between turns, what runs on in the background: said at the foot, quieter than a turn, and marked on the tab
  const run = { id: 't1', type: 'local_bash', description: 'Run the gate live and upload', since: Date.now() - 252000 };
  tabs6({ background: [run] });
  assert.deepStrictEqual(foot(), ['work bg', 'In the background: Run the gate live and upload', '4m 12s'], 'one task, by what it does, and for how long');
  const tabEl = () => p6.$$('.tab').find((n) => n.textContent.includes('A'));
  assert.deepStrictEqual([tabEl().classList.contains('bg'), tabEl().classList.contains('busy')], [true, false], 'the tab marked as running something, not as working');
  tabs6({ background: [run, { id: 'a1', type: 'local_agent', description: 'Final review', since: Date.now() - 30000 }] });
  assert.deepStrictEqual(foot(), ['work bg', 'In the background: 2 tasks', '4m 12s'], 'two: counted, timed by the oldest');
  assert.strictEqual(p6.$$('.pane')[0].querySelector('.work').title, 'Run the gate live and upload · 4m 12s\nFinal review · 30s', 'each by name in the tooltip');
  tabs6({ busy: true, busySince: Date.now() - 2000, background: [run] });
  assert.deepStrictEqual(foot(), ['work', 'Working…', '2s · 1 in the background'], 'a turn says it is working, and counts what runs beside it');
  tabs6({ background: [] }); assert.strictEqual(foot(), null, 'all done: nothing');
  assert.strictEqual(tabEl().classList.contains('bg'), false);

  // each task in the background can be stopped on its own (Sean, 2026-12-18: "do we have no way to stop background
  // work?"): where the line names them, a click opens their list under it, each with how long it has run and a Stop of
  // its own, which asks the host to stop that one; the turn and the other tasks go on. Stop in the message box is as it was
  {
    const pane = () => p6.$$('.pane')[0], list = () => pane().querySelector('.bgs'), opener = () => pane().querySelector('.work .tasks');
    const rows = () => (list().hidden ? null : [...list().querySelectorAll('tr')].map((tr) => [...tr.children].map((td) => td.textContent)));
    const stops = () => [...list().querySelectorAll('button')].map((b) => [b.textContent, b.disabled]);
    const review = { id: 'a1', type: 'local_agent', description: 'Final review', since: Date.now() - 30000 };
    tabs6({ background: [run] });
    assert.deepStrictEqual([opener().textContent, rows()], ['Run the gate live and upload', null], 'what runs, where the line names it, opens the list; closed till then');
    assert.strictEqual(foot()[1], 'In the background: Run the gate live and upload', 'the line says what it said');
    opener().click();
    assert.deepStrictEqual(rows(), [['Run the gate live and upload', '4m 12s', 'Stop']], 'each with how long it has run and its own Stop');
    p6.out.length = 0;
    list().querySelector('button').click(); list().querySelector('button').click();
    assert.deepStrictEqual([p6.out, stops()], [[{ type: 'stopTask', sid: 'a', task: 't1' }], [['Stopping…', true]]], 'that one asked to stop, once');
    tabs6({ background: [Object.assign({}, run, { stopping: true }), review] });
    assert.deepStrictEqual([opener().textContent, rows(), stops()], ['2 tasks', [['Run the gate live and upload', '4m 12s', 'Stopping…'], ['Final review', '30s', 'Stop']], [['Stopping…', true], ['Stop', false]]], 'the host\'s mark, till Claude Code lists it no more');
    assert.strictEqual(opener().title, 'Run the gate live and upload · 4m 12s\nFinal review · 30s\nClick for each, with a Stop of its own', 'its tooltip the line\'s, each by name, and what a click does');
    const kept = list().querySelectorAll('button')[1], words = opener();
    tabs6({ busy: true, busySince: Date.now() - 2000, background: [review] });
    assert.deepStrictEqual([foot(), opener().textContent, rows()], [['work', 'Working…', '2s · 1 in the background'], '1 in the background', [['Final review', '30s', 'Stop']]], 'in a turn: the count opens it');
    assert.strictEqual(list().querySelector('button'), kept, 'its row kept as the line is drawn again, so a press on its Stop is not lost');
    assert.strictEqual(opener(), words, 'and the words that open the list, moved, not made again');
    opener().click(); assert.strictEqual(rows(), null, 'closed from where it was opened');
    opener().click(); tabs6({ background: [] });
    assert.deepStrictEqual([foot(), rows()], [null, null], 'none left: no line, no list');
    tabs6({ background: [review] }); assert.strictEqual(rows(), null, 'the next tasks start with it closed');
    // from the keyboard too, and the pane does not scroll for it; a screen reader told whether it is open; the rows in
    // the order Claude Code lists the tasks
    const press = (k) => opener().dispatchEvent(new p6.w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    const names = () => rows() && rows().map((r) => r[0]);
    assert.deepStrictEqual([press('Enter'), names()], [false, ['Final review']], 'Enter opens it, as a click does');
    assert.strictEqual(opener().getAttribute('aria-expanded'), 'true', 'said to be open');
    assert.deepStrictEqual([press(' '), names(), opener().getAttribute('aria-expanded')], [false, null, 'false'], 'Space closes it, and it is said to be closed');
    press(' '); tabs6({ background: [run, review] });
    assert.deepStrictEqual(names(), ['Run the gate live and upload', 'Final review'], 'Space opens it; a task started since, in its place');
    tabs6({ background: [review, run] });
    assert.deepStrictEqual(names(), ['Final review', 'Run the gate live and upload'], 'and in the new order when Claude Code changes it');
    tabs6({});
  }

  // compacting (Sean, 2026-12-11: "when context is compacted on claude, atm, above the composer, it shows working... is it
  // possible to say compacting...?"): in a turn, said in place of what it is doing, timed by the turn; between turns, where
  // Claude Code compacts a tab left idle, as quietly as what runs in the background, timed from its start
  tabs6({ busy: true, busySince: Date.now() - 64000, compacting: Date.now() - 3000 });
  assert.deepStrictEqual(foot(), ['work', 'Compacting…', '1m 04s'], 'in a turn: compacting, timed by the turn');
  e6({ kind: 'tool_start', name: 'Bash' }); assert.strictEqual(foot()[1], 'Compacting…', 'nothing else is said over it while it lasts');
  tabs6({ busy: true, busySince: Date.now() - 65000 }); assert.strictEqual(foot()[1], 'Running Bash…', 'done: what it does, as before');
  e6({ kind: 'permission', id: 'pc', tool: 'Bash', input: {} }); tabs6({ busy: true, busySince: Date.now(), compacting: Date.now() });
  assert.deepStrictEqual(foot().slice(0, 2), ['work ask', 'Waiting for your answer'], 'a prompt waiting on the user is said first');
  p6.$$('.pane')[0].querySelector('.perm button').click();
  tabs6({ compacting: Date.now() - 12000 });
  assert.deepStrictEqual(foot(), ['work bg', 'Compacting…', '12s'], 'between turns: quietly, timed from its start');
  tabs6({ compacting: Date.now() - 12000, background: [run] });
  assert.deepStrictEqual(foot(), ['work bg', 'Compacting…', '12s · 1 in the background'], 'before what runs in the background, which is counted');
  {
    const count = p6.$$('.pane')[0].querySelector('.work .tasks'), list = p6.$$('.pane')[0].querySelector('.bgs');
    assert.strictEqual(count && count.textContent, '1 in the background', 'the count opens their list, as in a turn');
    count.click();
    assert.deepStrictEqual([list.hidden, [...list.querySelectorAll('tr')].map((tr) => [tr.firstChild.textContent, tr.lastChild.textContent])], [false, [['Run the gate live and upload', 'Stop']]], 'each with a Stop of its own');
  }
  tabs6({}); assert.strictEqual(foot(), null, 'done: nothing');

  // the tab's topic: after what it is doing, in muted yellow, cut short first when the pane is narrow; the whole of it
  // in the tooltip
  {
    const topicEl = () => p6.$$('.pane')[0].querySelector('.work .topic');
    const order = () => [...p6.$$('.pane')[0].querySelector('.work').children].map((n) => n.className);
    tabs6({ busy: true, busySince: Date.now() - 239000, topic: 'secret check in tool output' });
    e6({ kind: 'tool_start', name: 'Agent' });
    assert.deepStrictEqual(foot(), ['work', 'Running Agent…', '3m 59s'], 'what it does and how long are as they were');
    assert.deepStrictEqual(order(), ['sp', 'wi', 'what', 'topic', 'for'], 'between the two');
    assert.deepStrictEqual([topicEl().hidden, topicEl().textContent, topicEl().title], [false, 'secret check in tool output', 'secret check in tool output — click to change the topic'], 'the whole of it in the tooltip, and that a click changes it');
    const css = p6.d.querySelector('style').textContent;
    const rule = (css.match(/\.work \.topic \{[^}]*\}/) || [''])[0];
    for (const want of ['overflow: hidden', 'text-overflow: ellipsis', 'white-space: nowrap', 'min-width: 0']) assert(rule.includes(want), want + ' in ' + rule);
    // muted yellow, as wherever the topic shows (Sean, 2026-12-06: "can we do muted yellow everywhere?"): the theme's
    // yellow taken toward the grey of the line, set once for every topic; the working line puts no grey or dimming of
    // its own over it
    assert(!/color|opacity/.test(rule), 'no grey of the working line\'s own over the topic: ' + rule);
    assert(/(^|\n)\s*\.topic \{[^}]*color: color-mix\(in srgb, var\(--vscode-charts-yellow\) 70%, var\(--vscode-descriptionForeground\)\)/.test(css), 'the topic in muted yellow');
    // the dot before it is the line's, in its grey
    assert(/\.work \.topic::before[^{]*\{[^}]*color: var\(--vscode-descriptionForeground\)/.test(css), 'the dot before it in the line\'s grey');
    // a prompt waiting on the user: still said
    e6({ kind: 'permission', id: 'p9', tool: 'Bash', input: {} });
    assert.deepStrictEqual([foot()[1], topicEl().hidden, topicEl().textContent], ['Waiting for your answer', false, 'secret check in tool output']);
    p6.$$('.pane')[0].querySelector('.perm button').click();
    // a new topic as the tab is redrawn
    tabs6({ busy: true, busySince: Date.now(), topic: 'acme login flow' });
    assert.deepStrictEqual([topicEl().hidden, topicEl().textContent], [false, 'acme login flow']);
    // none: nothing
    tabs6({ busy: true, busySince: Date.now(), topic: '' }); assert.strictEqual(topicEl().hidden, true);
    // between turns, the background line is as it was
    tabs6({ background: [run], topic: 'acme login flow' });
    assert.deepStrictEqual([foot()[1], topicEl().hidden], ['In the background: Run the gate live and upload', true]);
    tabs6({ topic: 'acme login flow' }); assert.strictEqual(foot(), null, 'idle: no line at all');
  }

  // in place of the spinner while a turn runs, the moving icon the host names for the tab, as its editor tab shows it
  // (Sean, 2026-12-02: "do not show ... the spinner, replace with the animated claude or [company's] icons"): the light
  // or dark file, as the theme is; the spinner where none is named, where it won't load, and for a turn waiting on the user
  {
    const work = () => p6.$$('.pane')[0].querySelector('.work'), ring = () => work().querySelector('.sp'), icon = () => work().querySelector('img.wi');
    const shows = () => [ring().hidden, icon().hidden, icon().getAttribute('src') || ''];
    const MOVING = { light: 'vscode-resource://host/w/light.svg', dark: 'vscode-resource://host/w/dark.svg' };
    tabs6({ busy: true, busySince: Date.now(), workIcon: MOVING });
    assert.deepStrictEqual(shows(), [true, false, MOVING.dark], 'a dark theme: the dark file, and no spinner');
    assert.strictEqual(icon().alt, '', 'nothing to read in it');
    p6.d.body.classList.add('vscode-light');
    tabs6({ busy: true, busySince: Date.now(), workIcon: MOVING });
    assert.deepStrictEqual(shows(), [true, false, MOVING.light], 'a light theme: the light one');
    p6.d.body.classList.remove('vscode-light');
    tabs6({ busy: true, busySince: Date.now(), workIcon: MOVING });
    // waiting on the user: the red ring, as before
    e6({ kind: 'permission', id: 'p10', tool: 'Bash', input: {} });
    assert.deepStrictEqual(shows().slice(0, 2), [false, true], 'waiting on the user: the ring');
    p6.$$('.pane')[0].querySelector('.perm button').click();
    tabs6({ busy: true, busySince: Date.now(), workIcon: MOVING });
    assert.deepStrictEqual(shows().slice(0, 2), [true, false], 'answered: the icon again');
    // none named (a Codex tab, no Claude Code): the spinner
    tabs6({ busy: true, busySince: Date.now(), workIcon: null });
    assert.deepStrictEqual(shows().slice(0, 2), [false, true], 'none: the spinner');
    // a file that won't load: the spinner, and it isn't tried again; a new one is
    tabs6({ busy: true, busySince: Date.now(), workIcon: MOVING });
    icon().dispatchEvent(new p6.w.Event('error'));
    assert.deepStrictEqual(shows().slice(0, 2), [false, true], 'broken: the spinner');
    tabs6({ busy: true, busySince: Date.now(), workIcon: MOVING });
    assert.deepStrictEqual(shows().slice(0, 2), [false, true], 'still, the next time the line is drawn');
    const NEXT = { light: 'vscode-resource://host/w2/light.svg', dark: 'vscode-resource://host/w2/dark.svg' };
    tabs6({ busy: true, busySince: Date.now(), workIcon: NEXT });
    assert.deepStrictEqual(shows(), [true, false, NEXT.dark], 'a new file is tried');
    const css = p6.d.querySelector('style').textContent;
    assert((css.match(/\.work \.wi \{[^}]*\}/) || [''])[0].includes('width: 14px'), 'the size of the spinner it stands in for');
    // between turns, tasks in the background: the quiet spinner, as before
    tabs6({ background: [run], workIcon: NEXT });
    assert.deepStrictEqual(shows().slice(0, 2), [false, true], 'background tasks: the quiet spinner');
    tabs6({});
  }

  // a Codex turn's sub-agents: lines in the transcript for each start and end, and a count at the foot, each by name in its tooltip
  tabs6({}, { busy: true, busySince: Date.now() - 5000, subagents: { working: 2, finished: 1, interrupted: 0, list: [{ name: 'desk_audio', state: 'working', reports: 1 }, { name: 'desk_local', state: 'working', reports: 0 }, { name: 'desk_speech', state: 'finished', reports: 2 }] } });
  assert.deepStrictEqual(foot(1), ['work', 'Working…', '5s · sub-agents: 2 working, 1 done']);
  assert.strictEqual(p6.$$('.pane')[1].querySelector('.for').title, 'desk_audio: working, 1 report\ndesk_local: working\ndesk_speech: done, 2 reports');
  // the count opens a table of them: each with its model and what its turns cost, once its own thread file has said so
  const pane1 = p6.$$('.pane')[1];
  assert.strictEqual(pane1.querySelector('.subs').hidden, true, 'closed until asked');
  pane1.querySelector('.for .sa').click();
  tabs6({}, { busy: true, busySince: Date.now() - 5000, subagents: { working: 2, finished: 1, interrupted: 0, list: [
    { name: 'desk_audio', state: 'working', reports: 1, model: 'gpt-6.1-sol', effort: 'ultra', turns: 3, tokens: { input: 2400000, cached: 2300000, output: 23000 }, nickname: 'Popper' },
    { name: 'desk_local', state: 'working', reports: 0 },
    { name: 'desk_speech', state: 'finished', reports: 2, model: 'gpt-5.6-sol', effort: 'low', turns: 2, tokens: { input: 1500, cached: 900, output: 75 }, models: [{ model: 'gpt-6.1-sol', turns: 1 }, { model: 'gpt-5.6-sol', turns: 1 }] },
  ] } });
  assert.strictEqual(pane1.querySelector('.subs').hidden, false, 'open, and kept open as the foot is redrawn');
  assert.deepStrictEqual([...pane1.querySelectorAll('.subs tr')].map((r) => [...r.children].map((c) => c.textContent)), [
    ['agent', 'state', 'model', 'turns', 'tokens', 'reports'],
    ['desk_audio', 'working', 'gpt-6.1-sol · ultra', '3', 'in 2.4M (cached 2.3M) · out 23k', '1'],
    ['desk_local', 'working', '…', '', '', ''],
    ['desk_speech', 'done', 'gpt-6.1-sol ×1 → gpt-5.6-sol ×1', '2', 'in 2k (cached 900) · out 75', '2'],
  ], 'one whose file has said nothing yet waits; one moved between models shows each with its turns');
  assert.strictEqual(pane1.querySelector('.subs .who').title, 'Popper', 'the nickname Codex gave it, on its name');
  assert.strictEqual(pane1.querySelector('.for').title, 'desk_audio: working, 1 report · gpt-6.1-sol · ultra · in 2.4M (cached 2.3M) · out 23k\ndesk_local: working\ndesk_speech: done, 2 reports · gpt-6.1-sol ×1 → gpt-5.6-sol ×1 · in 2k (cached 900) · out 75');
  pane1.querySelector('.for .sa').click();
  assert.strictEqual(pane1.querySelector('.subs').hidden, true, 'and closes');
  e6({ kind: 'subagent', name: 'desk_audio', state: 'started' }, 'b'); e6({ kind: 'subagent', name: 'desk_audio', state: 'reported' }, 'b'); e6({ kind: 'subagent', name: 'desk_speech', state: 'finished' }, 'b'); e6({ kind: 'subagent', name: 'x', state: 'active' }, 'b');
  const subs = [...p6.$$('.pane')[1].querySelectorAll('.status.sub')];
  assert.deepStrictEqual(subs.map((n) => [n.querySelector('.who').textContent, n.textContent]), [['desk_audio', 'desk_audio started'], ['desk_audio', 'desk_audio reported'], ['desk_speech', 'desk_speech finished its task']], 'a state with nothing to say is no line');
  e6({ kind: 'subagent', name: '', state: 'waiting' }, 'b');
  assert.deepStrictEqual([foot(1)[1], p6.$$('.pane')[1].querySelectorAll('.status.sub').length], ['Waiting for sub-agents…', 3], 'the wait is said at the foot, and is not a line');
  // its end line says what its own file did: the model that answered it, and what its turns cost; the turn's result opens to the table of them
  e6({ kind: 'subagent', name: 'desk_audio', state: 'finished', info: { model: 'gpt-6.1-sol', effort: 'ultra', turns: 3, tokens: { input: 2400000, cached: 2300000, output: 23000 }, nickname: 'Popper' } }, 'b');
  const endLine = [...pane1.querySelectorAll('.status.sub')].pop();
  assert.deepStrictEqual([endLine.textContent, endLine.title], ['desk_audio finished its task · gpt-6.1-sol · ultra · in 2.4M (cached 2.3M) · out 23k', 'Popper']);
  e6({ kind: 'result', ok: true, duration_ms: 1000, usage: { input: 1, cache_read: 2, output: 3 }, subagents: { working: 0, finished: 2, interrupted: 0, list: [{ name: 'desk_audio', state: 'finished', reports: 1, model: 'gpt-6.1-sol', effort: 'ultra', turns: 3, tokens: { input: 2400000, cached: 2300000, output: 23000 } }, { name: 'desk_speech', state: 'finished', reports: 2 }] } }, 'b');
  const resLine = [...pane1.querySelectorAll('.result')].pop();
  assert.deepStrictEqual([resLine.querySelector('.sa').textContent, resLine.querySelector('.subs').hidden], ['2 sub-agents', true]);
  resLine.querySelector('.sa').click();
  assert.deepStrictEqual([resLine.querySelector('.subs').hidden, [...resLine.querySelectorAll('.subs tr')].map((r) => r.children[2].textContent)], [false, ['model', 'gpt-6.1-sol · ultra', '…']], 'opens to the table, as the foot\'s');
  e6({ kind: 'result', ok: true, duration_ms: 1000, usage: { input: 1, cache_read: 2, output: 3 } }, 'b');
  assert.strictEqual([...pane1.querySelectorAll('.result')].pop().querySelector('.sa'), null, 'a turn without sub-agents says nothing of them');
  // a question Codex asked without waiting: a card, and the foot does not say the tab waits on it
  e6({ kind: 'question', id: 'cq', async: true, questions: [{ question: 'Where should replies play?', options: [{ label: 'Default output' }, { label: 'I will say' }], multiSelect: false }, { question: 'Anything else?', options: [], multiSelect: false }] }, 'b');
  assert.deepStrictEqual(foot(1).slice(0, 2), ['work', 'Waiting for sub-agents…'], 'not "Waiting for your answer": Codex carries on');
  const cq = p6.$$('.pane')[1].querySelector('.ask');
  assert(/carried on without waiting\. Your answer goes to it as your next message/.test(cq.querySelector('.aside').textContent));
  assert.deepStrictEqual([cq.querySelector('.btns .primary').textContent, cq.querySelector('.btns button:not(.primary)').textContent, [...cq.querySelectorAll('.other')].map((i) => i.placeholder)], ['Send answers', 'Dismiss', ['Something else…', 'Your answer…']], 'a question with no choices asks for an answer, not for something else');
  cq.querySelector('.opt').click();
  const own = [...cq.querySelectorAll('.other')][1]; own.value = 'No'; own.dispatchEvent(new p6.w.Event('input', { bubbles: true }));
  cq.querySelector('.btns .primary').click();
  assert.deepStrictEqual(p6.out.pop(), { type: 'permission', sid: 'b', id: 'cq', decision: 'answer', answers: { 'Where should replies play?': 'Default output', 'Anything else?': 'No' } });
  assert.deepStrictEqual([cq.className, foot(1)[1]], ['msg ask done', 'Waiting for sub-agents…']);
  e6({ kind: 'question', id: 'cq2', async: true, questions: [{ question: 'Q?', options: [] }] }, 'b');
  const cq2 = [...p6.$$('.pane')[1].querySelectorAll('.ask')].pop(); cq2.querySelector('.btns button:not(.primary)').click();
  assert.deepStrictEqual([p6.out.pop(), cq2.textContent, foot(1)[0]], [{ type: 'permission', sid: 'b', id: 'cq2', decision: 'deny' }, 'question dismissed', 'work']);
  // one asked in an earlier session, read back from the thread's file, shows what was asked and no answer either way
  e6({ kind: 'answered', questions: [{ question: 'Asked before?', options: [] }], answers: null }, 'b');
  assert.strictEqual([...p6.$$('.pane')[1].querySelectorAll('.ask.done')].pop().querySelector('.a').textContent, '');
  tabs6({}, { busy: true, busySince: Date.now(), subagents: null }); assert.strictEqual(p6.$$('.pane')[1].querySelector('.for').title, '', 'no sub-agents: no tooltip');
  p6.w.close();
}

// ---- between turns, the tab's topic at the end of the transcript (2026-12-05: "it would be good if we can show the topic
// when the last message is turn message, maybe before the done ... if the last message is not the turn summary, show the
// topic right aligned"): first in the turn's summary line when that is last, else on a line of its own under the last thing
{
  const pt = page(ICONS); pt.out.length = 0;
  const tabsT = (a) => pt.host({ type: 'tabs', tabs: [tab(Object.assign({ id: 'a', kind: 'claude', title: 'A' }, a))], active: 'a' });
  const eT = (e) => pt.host({ type: 'event', sid: 'a', ev: e });
  tabsT({});
  const log = pt.$$('.pane')[0].querySelector('.log'), work = pt.$$('.pane')[0].querySelector('.work');
  const ends = () => [...log.querySelectorAll('.topic')].map((n) => [n.parentNode.className, n.textContent]);
  // in the summary line, the dot after the topic is the line's, in its grey, not the topic's yellow: a span of its own
  // in it
  const seps = () => [...log.querySelectorAll('.topic .sep')].map((n) => [n.parentNode.parentNode.className, n.textContent]);
  const last = () => log.lastElementChild;
  const done = (ms) => ({ kind: 'result', ok: true, duration_ms: ms, usage: { input: 6, cache_read: 275993, output: 501 } });

  tabsT({ busy: true, busySince: Date.now(), topic: 'acme login flow' });
  eT({ kind: 'user', text: 'fix the login flow, it loops' }); eT({ kind: 'text', text: 'Fixed.' });
  assert.deepStrictEqual([ends(), work.querySelector('.topic').textContent], [[], 'acme login flow'], 'while a turn runs: in the working line only');
  eT(done(72100));
  assert.deepStrictEqual(ends(), [], 'its summary line in, the turn not over yet');
  tabsT({ topic: 'acme login flow' }); eT({ kind: 'busy', busy: false }); eT({ kind: 'status', text: 'ready' });
  assert.deepStrictEqual([last().className, last().textContent], ['msg result', 'acme login flow · done · 72.1s · in 6 · cached 275993 · out 501'], 'over: first in the summary line, the last thing');
  assert.deepStrictEqual([ends(), work.hidden], [[['msg result', 'acme login flow · ']], true], 'there only');
  assert.deepStrictEqual([log.querySelector('.result .topic').firstChild.textContent, seps()], ['acme login flow', [['msg result', ' · ']]], 'its words, then the line\'s dot');
  tabsT({ topic: 'acme login redirect' });
  assert.deepStrictEqual(ends(), [['msg result', 'acme login redirect · ']], 'a new topic, where it is');
  const words = log.querySelector('.topic').firstChild;
  tabsT({ topic: 'acme login redirect' });
  assert.deepStrictEqual([log.querySelectorAll('.result').length, log.querySelector('.topic').firstChild === words], [1, true], 'drawn again, as each second: left as it is');

  // anything after the summary: the topic moves under it, on a line of its own, right-aligned in the summary's type
  eT({ kind: 'note', text: 'PR #12 was merged' });
  assert.deepStrictEqual([ends(), last().className], [[['msg topicline', 'acme login redirect']], 'msg topicline']);
  assert.deepStrictEqual(seps(), [], 'on a line of its own: no dot');
  assert.strictEqual(log.querySelector('.result').textContent, 'done · 72.1s · in 6 · cached 275993 · out 501', 'the summary line as it was');
  const css = pt.d.querySelector('style').textContent, rule = (css.match(/\.result, \.topicline \{[^}]*\}/) || [''])[0];
  for (const want of ['font-size: 11px', 'descriptionForeground', 'text-align: right']) assert(rule.includes(want), want + ' in ' + rule);
  assert(/\.topic \.sep[^{]*\{[^}]*color: var\(--vscode-descriptionForeground\)/.test(css), 'the dot in the summary line\'s grey');
  eT({ kind: 'note', text: 'and another' });
  assert.deepStrictEqual([ends(), last().className, log.querySelectorAll('.topicline').length], [[['msg topicline', 'acme login redirect']], 'msg topicline', 1], 'kept last, the one line');

  // the next turn: off the end as the message is shown, never under it; into the working line; then into the new summary only
  eT({ kind: 'user', text: 'now the redirect after it' });
  assert.deepStrictEqual([ends(), last().className], [[], 'msg user'], 'not under the message just sent');
  tabsT({ busy: true, busySince: Date.now(), topic: 'acme login redirect' }); eT({ kind: 'busy', busy: true });
  assert.deepStrictEqual([ends(), work.querySelector('.topic').textContent], [[], 'acme login redirect']);
  eT({ kind: 'text', text: 'Done too.' }); eT(done(1000));
  tabsT({ topic: 'acme login redirect' }); eT({ kind: 'busy', busy: false });
  assert.deepStrictEqual([...log.querySelectorAll('.result')].map((n) => n.textContent.split(' · ')[0]), ['done', 'acme login redirect'], 'the earlier summary keeps none');
  assert.deepStrictEqual(ends(), [['msg result', 'acme login redirect · ']]);
  assert.deepStrictEqual(seps(), [['msg result', ' · ']], 'back in a summary line: the dot with it');
  // a turn that failed: the same
  tabsT({ busy: true, busySince: Date.now(), topic: 'acme login redirect' }); eT({ kind: 'result', ok: false, error: 'overloaded' }); tabsT({ topic: 'acme login redirect' });
  assert.deepStrictEqual([last().textContent, ends().length], ['acme login redirect · failed: overloaded', 1]);

  // between turns, tasks in the background: the working line says what runs, the topic is at the end
  tabsT({ topic: 'acme login redirect', background: [{ id: 't1', type: 'local_bash', description: 'Run the gate', since: Date.now() }] });
  assert.deepStrictEqual([work.hidden, work.querySelector('.topic').hidden, ends()], [false, true, [['msg result', 'acme login redirect · ']]]);
  // no topic: nothing, and no empty line
  tabsT({}); assert.deepStrictEqual([ends(), log.querySelector('.topicline')], [[], null]);
  assert.strictEqual(last().textContent, 'failed: overloaded');

  // a transcript given again, as after a window reload: read from the session file, it has no summary lines
  tabsT({ topic: 'vault login link' });
  eT({ kind: 'clear' }); assert.deepStrictEqual(ends(), [], 'nothing in the transcript: nothing');
  eT({ kind: 'user', text: 'just the link' }); eT({ kind: 'text', text: 'I posted the bare link.' }); eT({ kind: 'busy', busy: false }); eT({ kind: 'status', text: 'ready' });
  assert.deepStrictEqual([ends(), last().className], [[['msg topicline', 'vault login link']], 'msg topicline'], 'under the last thing said');
  // one whose last turn was cut short: under the message it was for
  eT({ kind: 'clear' }); eT({ kind: 'user', text: 'go on with it' }); eT({ kind: 'busy', busy: false }); eT({ kind: 'status', text: 'ready' });
  assert.deepStrictEqual([ends(), log.children.length], [[['msg topicline', 'vault login link']], 2]);
  // given again from the host's own record (a tab moved to the sidebar, say), which has the summary lines: in the last one,
  // and no line of its own left behind
  eT({ kind: 'clear' }); eT({ kind: 'user', text: 'just the link' }); eT({ kind: 'text', text: 'I posted the bare link.' }); eT(done(4000));
  eT({ kind: 'busy', busy: false }); eT({ kind: 'status', text: 'ready' });
  assert.deepStrictEqual([ends(), [...log.children].map((n) => n.className)], [[['msg result', 'vault login link · ']], ['msg user', 'msg assistant md', 'msg result']]);

  // the transcript keeps to its end when the line comes, as for anything else in it
  let height = 1000; Object.defineProperty(log, 'scrollHeight', { get: () => height }); Object.defineProperty(log, 'clientHeight', { get: () => 200 });
  tabsT({}); pt.frame(); log.scrollTop = 800; log.dispatchEvent(new pt.w.Event('scroll'));
  height = 1030; tabsT({ topic: 'vault login link' }); pt.frame();
  assert.deepStrictEqual([log.scrollTop, ends().length], [1030, 1]);

  // the topic is the user's to change (Sean, 2026-12-05: "we need a way for user to override it"): it says so on hover,
  // at the transcript's end and on the working line, with a pointer over it; what a click does is below, in the async
  // cases ("the topic changed where it is")
  assert.strictEqual(log.querySelector('.topic').title, 'vault login link — click to change the topic');
  tabsT({ busy: true, busySince: Date.now(), topic: 'vault login link' });
  assert.strictEqual(work.querySelector('.topic').title, 'vault login link — click to change the topic');
  assert(/\.topic \{[^}]*cursor: pointer/.test(pt.d.querySelector('style').textContent), 'a pointer over it');
  pt.w.close();
}

// ---- pasted images
(async () => {
  // ---- a chat he comes back to (note 221): each time that VS Code gives its page the focus, and its window says that this
  // is his, a text box of it has the keyboard, so that he can type at once (Sean, 2026-12-31: "yes to all")
  {
    const time = { now: 0 }, kb = page(ICONS, undefined, undefined, { time }), input = kb.$('#input'), none = kb.d.body, at = () => kb.d.activeElement;
    const show = (active, ...ids) => kb.host({ type: 'tabs', tabs: ids.map((id) => tab({ id, kind: 'claude', title: id })), active }), ev = (e) => kb.host({ type: 'event', sid: 'a', ev: e });
    let front = false, how = null; kb.d.hasFocus = () => front; kb.w.Date.now = () => time.now;
    const { focus } = kb.w.HTMLElement.prototype; kb.w.HTMLElement.prototype.focus = function (o) { how = { ...o }; focus.call(this, o); };
    // what the page has said since in one of the words of its window's own: `focused` asks whether the focus is his
    const said = (word) => kb.out.splice(0).filter((m) => m.type === 'frame' && word in m).map((m) => m[word]);
    const fires = (type, on = kb.w) => on.dispatchEvent(new kb.w.Event(type)), ticks = (ms = 100) => { time.now += ms; time.tick(); };
    // he goes elsewhere in VS Code, which takes the keyboard from the page's box before the page hears that it lost the
    // focus; the page is at rest meanwhile. He comes back: the page asks, and is told
    const goes = () => { at().blur(); front = false; fires('blur'); ticks(); ticks(); }, comes = () => { front = true; said(); fires('focus'); return said('focused').at(-1); };
    const yes = (n) => { kb.host({ type: 'frame', inFront: n }); return at(); }, back = () => { goes(); return yes(comes()); };
    show('a', 'a', 'b'); for (const e of [{ kind: 'user', text: 'go' }, { kind: 'text', text: 'Two places.' }, { kind: 'result', ok: true, duration_ms: 1000 }]) ev(e); ev({ kind: 'question', id: 'q1', questions: [{ question: 'Which?', options: [{ label: 'A' }], multiSelect: false }] });
    const words = kb.$('.log .assistant'), card = kb.$('.ask .t'), option = kb.$('.ask .opt'), answer = kb.$('.ask .other'), copy = kb.$('.log button');
    assert.deepStrictEqual([words, card, option, answer, copy].map((n) => !!n), [true, true, true, true, true]);
    assert.deepStrictEqual([back() === input, back() === input, how], [true, true, { preventScroll: true }], 'what he was reading stays in view');

    // the text box he had last, while it is there: not the one of another tab's question. Else the message box, after a
    // button too, which Enter would press
    for (const [had, has] of [[answer, answer], [option, input]]) { had.focus(); assert.deepStrictEqual([back() === has, back() === has], [true, true]); }
    answer.focus(); show('b', 'a', 'b'); assert.strictEqual(back(), input); show('a', 'a', 'b');
    // so has the box for a new to-do (note 290), while he was in that last; the one that a to-do is edited in is gone by then
    kb.host({ type: 'todo', items: [{ id: 't1', text: 'fix the bell', copied: false }], error: '' }); const todo = kb.$('#todo-new'), line = kb.$('#todo .item .t');
    todo.focus(); assert.deepStrictEqual([back() === todo, back() === todo], [true, true]);
    line.dispatchEvent(new kb.w.MouseEvent('dblclick', { bubbles: true })); assert.deepStrictEqual([at().matches('#todo .item input'), back() === input], [true, true]);
    // a list that is open, with a box of its own; and once that is closed
    kb.$('#add').click(); const name = kb.$('#menu .newname'); assert.deepStrictEqual([at() === name, back() === name, back() === name], [true, true, true]);
    kb.d.dispatchEvent(new kb.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); assert.deepStrictEqual([kb.$('#menu'), back() === input], [null, true]);

    // he had clicked in the chat's text, or in that of a card over the message box: Page Up and the arrows go on scrolling
    // it, until a box or a button of the page has had the keyboard since, or he has pressed beside the text. A press puts
    // the keyboard on what he presses, or on nothing; on a scroll bar it leaves it where it is
    const turn = () => new Promise((r) => { kb.w.setTimeout(r); }), down = (on) => on.dispatchEvent(new kb.w.MouseEvent('mousedown', { bubbles: true }));
    const presses = async (on, bar) => { down(on); if (!bar) { at().blur(); on.focus(); } await turn(); }, log = kb.$('.log');
    for (const text of [words, card]) {
      await presses(text); assert.deepStrictEqual([back() === none, back() === none], [true, true]);
      for (const on of [input, option, copy, kb.$('#composer')]) { await presses(text); await presses(on); assert.strictEqual(back(), input, on.id || on.className); }
      await presses(text); await presses(log, true); assert.strictEqual(back(), none, 'on the scroll bar, from the text');
      input.focus(); await presses(log, true); assert.deepStrictEqual([at() === input, back() === input], [true, true], 'and from the box');
      // it is how he comes back, too, and his window can say so before the press is done with
      goes(); const n = comes(); down(text); assert.deepStrictEqual([yes(n) === none, await turn(), back() === none], [true, undefined, true]);
      input.focus(); assert.strictEqual(back(), input, 'in the box since, by a key');
    }
    // in this chat's text, that is: another one that has its place by itself has the keyboard in the box
    await presses(words); show('b', 'a', 'b'); assert.strictEqual(back(), input); show('a', 'a', 'b');
    await presses(words); show('b', 'a', 'b'); show('a', 'a', 'b'); assert.strictEqual(back(), none); input.focus();
    // VS Code's menu from a right-click in a box (Cut, Copy, Paste) takes the keyboard out of the page, at times before
    // the page has looked where the press left it. The menu closed, the box has it again
    answer.focus(); down(answer); goes(); await turn(); assert.strictEqual(yes(comes()), answer);
    // the box of the tab's topic too, which closes, saved, where the keyboard has gone elsewhere: not before that yes, for
    // which it waits a second at most, also with the menu open once more by then. On Paste, VS Code gives the page the
    // focus, takes it and gives it back within a moment; he who goes to a file within that second doesn't come back
    kb.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'a', topic: 'acme' })], active: 'a' });
    let topic = null; const opens = (value) => { kb.$('.log .topic').click(); topic = kb.$('.topic input'); topic.value = value; };
    const seconds = [], { setTimeout: later } = kb.w; kb.w.setTimeout = (f, ms, ...a) => ms === 1000 ? seconds.push(f) : later(f, ms, ...a);
    const menu = async () => { down(topic); topic.dispatchEvent(new kb.w.MouseEvent('contextmenu', { bubbles: true })); goes(); await turn(); };
    const second = () => { for (const f of seconds.splice(0)) f(); return [topic.isConnected, kb.out.filter((m) => m.type === 'setTopic').map((m) => m.topic)]; };
    opens('acme login'); await menu(); const asks = comes(); await turn(); assert.deepStrictEqual([topic.isConnected, yes(asks) === topic, second()], [true, true, [true, []]]);
    await menu(); yes(comes()); await menu(); assert.deepStrictEqual([second(), yes(comes()) === topic, second()], [[true, []], true, [true, []]]);
    await menu(); yes(comes()); await menu(); const again = comes(); seconds.shift()(); assert.deepStrictEqual([topic.isConnected, yes(again) === topic, second()], [true, true, [true, []]]);
    await menu(); comes(); topic.focus(); goes(); await turn(); assert.deepStrictEqual([topic.isConnected, yes(comes()) === topic, second()], [true, true, [true, []]]);
    await menu(); comes(); await turn(); assert.deepStrictEqual([topic.isConnected, second()], [true, [false, ['acme login']]], 'no yes');
    opens('acme logs'); await menu(); yes(comes()); goes(); await turn(); assert.deepStrictEqual([topic.isConnected, second()], [true, [false, ['acme logs']]], 'to a file');
    back(); opens('acme vault'); down(topic); topic.dispatchEvent(new kb.w.MouseEvent('contextmenu', { bubbles: true })); topic.blur(); await turn(); assert.deepStrictEqual([topic.isConnected, second()], [false, [false, ['acme vault']]], 'a click elsewhere in the page, after the menu');
    kb.w.setTimeout = later; show('a', 'a', 'b'); assert.strictEqual(back(), input);
    // words he has chosen stay chosen, whatever he pressed last
    const chosen = kb.w.getSelection(); await presses(kb.$('#composer')); chosen.selectAllChildren(words); assert.deepStrictEqual([back() === none, String(chosen)], [true, 'Two places.']);
    chosen.removeAllRanges(); assert.strictEqual(back(), input);

    // the page was busy as the focus came: he may have gone on to a terminal since, which his window isn't told, and be
    // typing there. It sees that by a clock of its own, which ticks each 100 ms: the last tick was due more than a quarter
    // of a second before
    const after = (ms, tick) => { goes(); time.now += ms; if (tick) time.tick(); return yes(comes()) === input; };
    assert.deepStrictEqual([after(250), after(251), after(0)], [true, false, true]);
    assert.deepStrictEqual([after(350, true), after(351, true)], [true, false], 'a tick that waited too, before the focus');
    // but for a tab that is shown to him: its page may have been busy starting. For a second its box is given it back
    goes(); ev({ kind: 'caret' }); time.now += 5000; assert.strictEqual(yes(comes()), input); time.now += 1000;
    // until he leaves it for another tab. From then on he comes back to it as to any other: a box that still waited for the
    // keyboard has it only where the page is in time, and the second in which it is given back is over
    const leaves = () => kb.host({ type: 'frame', left: 9 }), late = () => { time.now += 5000; return comes(); };
    goes(); ev({ kind: 'caret' }); leaves(); assert.strictEqual(yes(late()), none); assert.strictEqual(back(), input);
    goes(); ev({ kind: 'caret' }); yes(comes()); goes(); leaves(); time.now += 300; assert.strictEqual(yes(comes()), none, 'within that second');
    // his own first click in it gives that box the keyboard all the same, wherever in the page it is: that is no late focus.
    // Once, and not where the box has had the keyboard since; nor before the click, where the page has the focus already. So
    // it is where he had left before the page was there, which its window says (byClick)
    const clicksIn = async (on) => { await presses(on); on.dispatchEvent(new kb.w.MouseEvent('click', { bubbles: true, cancelable: true })); return at(); };
    for (const gives of [() => { ev({ kind: 'caret' }); leaves(); }, () => ev({ kind: 'caret', byClick: true })]) {
      goes(); gives(); assert.strictEqual(yes(late()), none); assert.strictEqual(await clicksIn(words), input); time.now += 1000; assert.strictEqual(await clicksIn(words), none);
      input.focus(); goes(); gives(); assert.strictEqual(back(), input); time.now += 1000; assert.strictEqual(await clicksIn(words), none, 'it has had it');
    }
    input.focus(); back(); at().blur(); ev({ kind: 'caret', byClick: true }); assert.deepStrictEqual([at() === none, await clicksIn(words) === input], [true, true]);
    goes(); ev({ kind: 'caret', byClick: true }); ev({ kind: 'caret' }); assert.strictEqual(yes(late()), input, 'shown to him since'); time.now += 1000;
    // nor is it in a box that was given it before the page had VS Code's focus: that focus alone would do then
    for (const gives of [() => kb.host({ type: 'frame', caret: true }), () => ev({ kind: 'insert', text: '' })]) {
      goes(); gives(); assert.strictEqual(at(), input); leaves(); assert.deepStrictEqual([at() === none, yes(late()) === none, back() === input], [true, true, true]);
    }
    back(); leaves(); assert.strictEqual(at(), input, 'the page has the focus yet: VS Code takes it');
    // out of sight, in a window that was minimized, say, the browser all but stops that clock: the focus isn't late for
    // that, whether it comes before the page hears that it is in sight again or after, nor for a tick due long before. It
    // is late as ever from then on, and where it has waited with that word in a busy page: one comes right after the other
    let hidden = false; Object.defineProperty(kb.d, 'hidden', { configurable: true, get: () => hidden }); const sight = (on) => { hidden = !on; fires('visibilitychange', kb.d); };
    goes(); sight(false); time.now += 900; const first = comes(); sight(true); assert.strictEqual(yes(first), input);
    for (const [ms, has] of [[0, input], [250, input], [251, none]]) { goes(); sight(false); time.now += 900; sight(true); time.now += ms; await turn(); time.tick(); assert.strictEqual(yes(comes()), has, ms); }
    goes(); sight(false); time.now += 900; sight(true); assert.strictEqual(yes(comes()), none, 'that word right before it');
    goes(); time.now += 900; sight(false); await turn(); sight(true); assert.strictEqual(yes(comes()), none, 'the word that it is out of sight says nothing');
    // so does it below the window's edge, where VS Code keeps a view of its side bar while another is there: the page isn't
    // hidden, but the browser says so as it is in view again. In a busy page that word and the focus have waited together,
    // one right after the other: the focus is late then, as it is a quarter of a second after the word. Every page is told
    // that it is in view as it starts, too, which says nothing
    const seen = async (...on) => { goes(); time.now += 900; kb.view(...on); await turn(); return yes(comes()) === input; }, all = [];
    for (const on of [[true], [false], [false], [true], [true], [false, true]]) all.push(await seen(...on));
    assert.deepStrictEqual(all, [false, false, false, true, false, true]);
    goes(); kb.view(false); time.now += 900; const before = comes(); kb.view(true); await turn(); assert.strictEqual(yes(before), none);
    goes(); kb.view(false); time.now += 900; kb.view(true); assert.strictEqual(yes(comes()), none, 'the word right before it');
    for (const [ms, has] of [[250, input], [251, none]]) { goes(); kb.view(false); time.now += 900; kb.view(true); time.now += ms; await turn(); assert.strictEqual(yes(comes()), has); }
    // the browser can hold a tab's timers back to one a second for good, though it is in sight again: each tick is late
    // then. So once one is, the page's frames are its clock, till a tick is in time or the page has the focus. A frame
    // counts as a message sent in it comes, behind a focus that has waited with it, and for the time that it was drawn
    const drawn = () => { kb.frame(); const n = time.posts.length; for (const f of time.posts.splice(0)) f(); return n; }, held = () => { goes(); drawn(); ticks(1000); };
    held(); time.now += 800; assert.strictEqual(yes(comes()), none, 'no frame since');
    for (const [ms, has] of [[250, input], [251, none]]) { held(); time.now += 800; assert.strictEqual(drawn(), 1); time.now += 800; assert.strictEqual(drawn(), 1); time.now += ms; assert.strictEqual(yes(comes()), has, ms); }
    held(); time.now += 800; kb.frame(); assert.strictEqual(yes(comes()), none, 'the frame right before it'); drawn();
    held(); kb.frame(); time.now += 251; drawn(); assert.strictEqual(yes(comes()), none, 'busy since that frame');
    held(); kb.frame(); ticks(); drawn(); time.now += 200; assert.strictEqual(yes(comes()), input, 'a frame from before a tick');
    held(); ticks(1000); ticks(1000); assert.deepStrictEqual([drawn(), drawn()], [1, 1], 'one a frame, however many ticks');
    ticks(); drawn(); assert.strictEqual(drawn(), 0, 'a tick in time'); time.now += 251; assert.strictEqual(yes(comes()), none);
    held(); comes(); drawn(); ticks(1000); assert.strictEqual(drawn(), 0, 'with the focus'); front = false; fires('blur'); assert.strictEqual(drawn(), 1, 'without it again');
    goes(); drawn();

    // his window tells it that he has left its tab, by a number: the page says that number once it is without the focus,
    // so that each focus from before has come by then (stay.js); the newest one, once
    const left = (n) => { kb.host({ type: 'frame', left: n }); return said('away'); }, loses = () => { front = false; fires('blur'); return said('away'); };
    goes(); assert.deepStrictEqual([said('away'), left(1), loses()], [[], [1], []], 'it had none');
    back(); assert.deepStrictEqual([left(2), left(3), loses(), loses()], [[], [], [3], []]);
    back(); assert.deepStrictEqual(loses(), [], 'gone elsewhere, his tab still in front');

    // a click in it tells its window that he is there, unless that has said so of this focus; one on a button, too, that
    // the page goes no further with
    const clicks = (on) => { said(); on.dispatchEvent(new kb.w.MouseEvent('click', { bubbles: true, cancelable: true })); return said('clicked'); };
    back(); assert.deepStrictEqual(clicks(words), []);
    for (const on of [option, words]) { goes(); comes(); assert.deepStrictEqual([clicks(on), clicks(on)], [[true], []]); }
    // the question is answered: its box is gone
    answer.focus(); assert.strictEqual(back(), answer); [...kb.$$('.ask .btns button')].pop().click(); assert.deepStrictEqual([answer.isConnected, back() === input], [false, true]);
    // no tab: the list's search has it, as ever; not once a tab is over it
    goes(); show(null); kb.host({ type: 'past', failed: [], sessions: [{ key: 'claude:c1', kind: 'claude', title: 'gate run', when: '2m', open: false }] });
    const find = kb.$('#past input'); assert.deepStrictEqual([yes(comes()) === find, back() === find], [true, true]);
    show('a', 'a', 'b'); assert.strictEqual(back(), input);
    kb.w.close();
  }
  // ---- a file named in a message is a link once the host has said it is there (Sean, 2026-12-25: "a referece to a file
  // like /tmp/aw-space-folder.png, can we make it clickable")
  {
    const pf = page(ICONS), wait = () => new Promise((r) => setTimeout(r, 60));
    pf.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A' }), tab({ id: 'b', kind: 'codex', title: 'B' })], active: 'a' });
    const e = (x, sid) => pf.host({ type: 'event', sid: sid || 'a', ev: x }), log = pf.$$('.pane')[0].querySelector('.log');
    const asks = () => pf.out.splice(0).filter((x) => x.type === 'findFiles'), links = (n) => [...n.querySelectorAll('a.file')].map((a) => [a.textContent, a.title]);
    const last = (sel) => [...log.querySelectorAll(sel)].pop();
    asks();
    e({ kind: 'text', text: 'Drawn in `/tmp/a b.png`, see /tmp/plain.txt:12. Also (~/notes/x.md), `src/a.js:3-9`, docs/n/b.md#L4, `and/or`, `README.md`, `npm run x`, https://example.com/tmp/u.png, [/tmp/link.md](/tmp/link.md), `https://example.com/tmp/v.png` and `//host/share/f.txt`.\n\n```\n/tmp/fenced.txt\n```' });
    e({ kind: 'text', text: 'Again `/tmp/a b.png`' }); e({ kind: 'text', text: 'Other tab /tmp/plain.txt' }, 'b');
    await wait();
    const asked = asks();
    assert.deepStrictEqual(asked, [{ type: 'findFiles', sid: 'a', paths: ['/tmp/a b.png', '/tmp/plain.txt', '~/notes/x.md', 'src/a.js', 'docs/n/b.md', 'and/or'] }, { type: 'findFiles', sid: 'b', paths: ['/tmp/plain.txt'] }],
      'asked together, once each, by tab; not a bare name, a command, an address, a link, a share or a code block');
    const [first, second] = log.querySelectorAll('.assistant'), before = first.textContent;
    assert.strictEqual(first.querySelectorAll('a.file').length, 0, 'no link before the answer');
    pf.host({ type: 'foundFiles', sid: 'a', asked: asked[0].paths, files: { '/tmp/a b.png': '/tmp/a b.png', '/tmp/plain.txt': '/tmp/plain.txt', '~/notes/x.md': '/h/notes/x.md', 'src/a.js': '/w/src/a.js', 'docs/n/b.md': '/w/docs/n/b.md' } });
    assert.deepStrictEqual(links(first), [['/tmp/a b.png', '/tmp/a b.png'], ['/tmp/plain.txt:12', '/tmp/plain.txt'], ['~/notes/x.md', '/h/notes/x.md'], ['src/a.js:3-9', '/w/src/a.js'], ['docs/n/b.md#L4', '/w/docs/n/b.md']], 'those there, with the whole path to read; and/or is not');
    assert.deepStrictEqual([first.textContent, links(second).length, first.querySelector('code > a.file').textContent], [before, 1, '/tmp/a b.png'], 'the words as they were, every mention, and code still code');
    assert.strictEqual(pf.$$('.pane')[1].querySelectorAll('a.file').length, 0, "another tab's own answer is its own");
    const targets = [...first.querySelectorAll('a.file')].map((a) => { a.click(); return pf.out.pop(); });
    assert.deepStrictEqual(targets.map((t) => [t.type, t.target]), [['open', '/tmp/a%20b.png'], ['open', '/tmp/plain.txt#L12'], ['open', '/h/notes/x.md'], ['open', '/w/src/a.js#L3-L9'], ['open', '/w/docs/n/b.md#L4']]);
    assert.strictEqual(log.querySelectorAll('.fp').length, 0, 'every mark asked about is settled, there or not');
    // an answer settles only what was asked with it: a file named since waits for its own
    e({ kind: 'text', text: 'Then /tmp/one.md' }); await wait(); e({ kind: 'text', text: 'and /tmp/two.md' }); await wait(); asks();
    pf.host({ type: 'foundFiles', sid: 'a', asked: ['/tmp/one.md'], files: { '/tmp/one.md': '/tmp/one.md' } }); assert.strictEqual(links(last('.assistant')).length, 0);
    pf.host({ type: 'foundFiles', sid: 'a', asked: ['/tmp/two.md'], files: { '/tmp/two.md': '/tmp/two.md' } }); assert.deepStrictEqual(links(last('.assistant')), [['/tmp/two.md', '/tmp/two.md']]);
    // a line and a column go with the file; the full stop after a path stays, and a path on another computer is none here
    const says = 'Fails at src/a.js:12:5, then /tmp/end.md. Not box:/tmp/far.md', at = ['src/a.js:12:5', '/w/src/a.js'];
    e({ kind: 'text', text: says }); e({ kind: 'text', text: 'Or `src/a.js:12:5`' }); await wait(); assert.deepStrictEqual(asks()[0].paths, ['src/a.js', '/tmp/end.md']);
    pf.host({ type: 'foundFiles', sid: 'a', asked: ['src/a.js', '/tmp/end.md'], files: { 'src/a.js': '/w/src/a.js', '/tmp/end.md': '/tmp/end.md' } });
    const [prose, code] = [...log.querySelectorAll('.assistant')].slice(-2);
    assert.deepStrictEqual([prose.textContent, links(prose), links(code)], [says, [at, ['/tmp/end.md', '/tmp/end.md']], [at]], 'every word still there');
    code.querySelector('a.file').click(); assert.strictEqual(pf.out.pop().target, '/w/src/a.js#L12');
    // very many are asked about in parts
    e({ kind: 'text', text: Array.from({ length: 501 }, (_, i) => '/tmp/m' + i + '.md').join(' ') }); await wait(); assert.deepStrictEqual(asks().map((x) => x.paths.length), [500, 1]);
    // a message of his, but not its tag; and a ticket's key inside a file's name is the file's
    pf.host({ type: 'linkRules', rules: { site: null, pages: false, projects: ['DEMO'] } });
    e({ kind: 'user', text: 'look at /tmp/DEMO-12.png, and DEMO-13', tag: 'src/tagged.js' }); await wait();
    assert.deepStrictEqual(asks()[0].paths, ['/tmp/DEMO-12.png']);
    pf.host({ type: 'foundFiles', sid: 'a', asked: ['/tmp/DEMO-12.png'], files: { '/tmp/DEMO-12.png': '/tmp/DEMO-12.png' } });
    assert.deepStrictEqual([links(last('.user')).map((x) => x[0]), [...last('.user').querySelectorAll('a.jira-key')].map((a) => a.textContent)], [['/tmp/DEMO-12.png'], ['DEMO-13']]);
    // a file tool's row, once it is done: a file it writes is not there before; one that failed is not asked about
    e({ kind: 'tool_use', id: 't1', name: 'Write', input: { file_path: '/tmp/new.md', content: 'x' } }); await wait(); assert.deepStrictEqual(asks(), []);
    e({ kind: 'tool_result', id: 't1', text: 'ok' }); await wait(); assert.deepStrictEqual(asks()[0].paths, ['/tmp/new.md']);
    pf.host({ type: 'foundFiles', sid: 'a', asked: ['/tmp/new.md'], files: { '/tmp/new.md': '/tmp/new.md' } });
    assert.deepStrictEqual(links(last('.tool')), [['/tmp/new.md', '/tmp/new.md']]);
    e({ kind: 'tool_use', id: 't2', name: 'Read', input: { file_path: '/tmp/r.md', offset: 5, limit: 3 } }); e({ kind: 'tool_result', id: 't2', text: 'ok' }); await wait(); assert.deepStrictEqual(asks()[0].paths, ['/tmp/r.md']);
    pf.host({ type: 'foundFiles', sid: 'a', asked: ['/tmp/r.md'], files: { '/tmp/r.md': '/tmp/r.md' } }); last('.tool').querySelector('a.file').click(); assert.strictEqual(pf.out.pop().target, '/tmp/r.md#L5-L8');
    e({ kind: 'tool_use', id: 't5', name: 'NotebookEdit', input: { notebook_path: '/tmp/n.ipynb' } }); e({ kind: 'tool_result', id: 't5', text: 'ok' }); await wait(); assert.deepStrictEqual(asks()[0].paths, ['/tmp/n.ipynb'], "a notebook's row too");
    e({ kind: 'tool_use', id: 't3', name: 'Read', input: { file_path: '/tmp/no.md' } }); e({ kind: 'tool_result', id: 't3', text: 'no', isError: true });
    e({ kind: 'tool_use', id: 't4', name: 'Bash', input: { command: 'cat /tmp/c.md' } }); e({ kind: 'tool_result', id: 't4', text: '/tmp/c.md' }); await wait(); assert.deepStrictEqual(asks(), [], 'nor a command');
    pf.w.close();
  }

  const p4 = page(ICONS); p4.out.length = 0;
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 5)); };
  const file = (name, type, bytes) => new p4.w.File([new Uint8Array(bytes)], name, { type });
  const paste = (items, text) => { const e = new p4.w.Event('paste', { bubbles: true, cancelable: true }); e.clipboardData = { items, getData: () => text || '' }; p4.$('#input').dispatchEvent(e); return e; };
  const img = (f) => ({ kind: 'file', type: f.type, getAsFile: () => f });
  const thumbs = () => p4.$$('#shots .shot img').map((n) => n.getAttribute('src'));

  // with no tab there is nowhere to put one
  p4.host({ type: 'tabs', tabs: [], active: null });
  assert.strictEqual(paste([img(file('a.png', 'image/png', [1, 2, 3]))]).defaultPrevented, false);
  p4.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A' }), tab({ id: 'b', kind: 'codex', title: 'B' })], active: 'a' });
  assert.strictEqual(p4.shown(p4.$('#shots')), false, 'nothing attached, nothing shown');

  // text pastes as it always did
  assert.strictEqual(paste([{ kind: 'string', type: 'text/plain', getAsFile: () => null }], 'words').defaultPrevented, false);
  assert.strictEqual(paste([img(file('a.svg', 'image/svg+xml', [60]))]).defaultPrevented, false, 'a kind of image the agents do not take is left to the browser');
  await settle(); assert.deepStrictEqual(thumbs(), []);

  // an image is attached, shown, and sent with the message
  assert.strictEqual(paste([{ kind: 'string', type: 'text/html', getAsFile: () => null }, img(file('shot.png', 'image/png', [137, 80, 78, 71]))]).defaultPrevented, true);
  await settle();
  assert.deepStrictEqual(thumbs(), ['data:image/png;base64,iVBORw==']);
  assert(p4.shown(p4.$('#shots')));
  paste([img(file('two.jpg', 'image/jpeg', [255, 216, 255])), img(file('three.webp', 'image/webp', [82, 73]))]); await settle();
  assert.deepStrictEqual(thumbs().length, 3);
  p4.$$('#shots .shot .x')[1].click();
  assert.deepStrictEqual(thumbs(), ['data:image/png;base64,iVBORw==', 'data:image/webp;base64,Ukk='], 'one can be taken off again');

  // they belong to the tab they were pasted in
  p4.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A' }), tab({ id: 'b', kind: 'codex', title: 'B' })], active: 'b' });
  assert.deepStrictEqual([thumbs(), p4.shown(p4.$('#shots'))], [[], false]);
  p4.$('#input').value = 'only words'; key(p4.$('#input'), 'Enter');
  assert.deepStrictEqual(p4.out.pop(), { type: 'send', sid: 'b', text: 'only words' }, 'a message without images is sent as before');
  p4.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A' }), tab({ id: 'b', kind: 'codex', title: 'B' })], active: 'a' });
  assert.strictEqual(thumbs().length, 2);

  p4.$('#input').value = 'what is this'; key(p4.$('#input'), 'Enter');
  assert.deepStrictEqual(p4.out.pop(), { type: 'send', sid: 'a', text: 'what is this', images: [{ mime: 'image/png', data: 'iVBORw==' }, { mime: 'image/webp', data: 'Ukk=' }] });
  assert.deepStrictEqual([thumbs(), p4.$('#input').value, p4.shown(p4.$('#shots'))], [[], '', false], 'sent, they are gone from the box');

  // an image alone can be sent
  paste([img(file('alone.png', 'image/png', [1]))]); await settle();
  p4.$('#send').click();
  assert.deepStrictEqual(p4.out.pop(), { type: 'send', sid: 'a', text: '', images: [{ mime: 'image/png', data: 'AQ==' }] });
  p4.$('#send').click(); assert.strictEqual(p4.out.length, 0, 'nothing at all is still not sent');

  // no more than a message takes
  paste(Array.from({ length: 10 }, (_, i) => img(file(i + '.png', 'image/png', [i])))); await settle();
  assert.strictEqual(thumbs().length, 8);
  assert.strictEqual(p4.$$('.pane')[0].querySelector('.log .status:last-child').textContent, 'A message takes 8 images; 2 left out');

  // the transcript says a message carried images
  p4.host({ type: 'event', sid: 'a', ev: { kind: 'user', text: 'what is this', queued: false, images: 2 } });
  p4.host({ type: 'event', sid: 'a', ev: { kind: 'user', text: '', queued: true, images: 1 } });
  assert.deepStrictEqual(p4.$$('.pane')[0].querySelectorAll('.user .tag').length && [...p4.$$('.pane')[0].querySelectorAll('.user .tag')].map((n) => n.textContent), ['2 images', 'queued · 1 image']);
  // with thumbnails, the message shows the images themselves; only those without one are counted
  const T = 'data:image/jpeg;base64,/9j/4AAQ';
  p4.host({ type: 'event', sid: 'a', ev: { kind: 'user', text: 'see these', queued: false, images: 3, thumbs: [T, '', 'javascript:alert(1)'] } });
  const last = [...p4.$$('.pane')[0].querySelectorAll('.user')].pop();
  assert.deepStrictEqual([[...last.querySelectorAll('.pics img')].map((i) => i.getAttribute('src')), last.querySelector('.tag').textContent, last.textContent.endsWith('see these')], [[T], '2 images', true]);
  // a web address in an error or a note is a link
  p4.host({ type: 'event', sid: 'a', ev: { kind: 'error', text: 'You\'ve hit your usage limit. Upgrade to Pro (https://chatgpt.com/explore/pro), visit https://chatgpt.com/codex/settings/usage to purchase more credits or try again at 7:16 PM.' } });
  const err = [...p4.$$('.pane')[0].querySelectorAll('.error')].pop();
  assert.deepStrictEqual([...err.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]), [['https://chatgpt.com/explore/pro', 'https://chatgpt.com/explore/pro'], ['https://chatgpt.com/codex/settings/usage', 'https://chatgpt.com/codex/settings/usage']], 'the addresses, without the punctuation around them');
  assert(err.textContent.startsWith('You\'ve hit your usage limit. Upgrade to Pro (https://chatgpt.com/explore/pro), visit'), 'the text is whole');
  p4.host({ type: 'event', sid: 'a', ev: { kind: 'note', text: 'see https://claude.ai/settings/usage.' } });
  assert.deepStrictEqual([...[...p4.$$('.pane')[0].querySelectorAll('.status')].pop().querySelectorAll('a')].map((a) => a.textContent), ['https://claude.ai/settings/usage']);
  // a note with things to do about it: buttons that stay under the note
  p4.host({ type: 'event', sid: 'a', ev: { kind: 'note', text: 'the file does not exist.', actions: [{ id: 'gatewayFile', label: 'Open the File' }, { id: 'gatewayLeave', label: 'Leave the Gateway' }] } });
  { const btns = p4.$$('#panes .pane .status .btns button');
    assert.deepStrictEqual(btns.map((b) => [b.textContent, b.className]), [['Open the File', 'primary'], ['Leave the Gateway', '']]);
    btns[1].click(); assert.deepStrictEqual(p4.out.pop(), { type: 'noteAction', sid: 'a', action: 'gatewayLeave' });
    btns[0].click(); assert.deepStrictEqual(p4.out.pop(), { type: 'noteAction', sid: 'a', action: 'gatewayFile' }); }
  // a thumbnail is small; a click shows it at the size it was kept, another puts it back
  const pic = last.querySelector('.pics img');
  assert.deepStrictEqual([pic.classList.contains('big'), pic.title], [false, 'Click to see it larger']);
  pic.click(); assert.deepStrictEqual([pic.classList.contains('big'), pic.title], [true, 'Click to shrink it']);
  pic.click(); assert.strictEqual(pic.classList.contains('big'), false);
  p4.w.close();

  // ---- a Codex web search: its card filled in when it completes, and "Searching the web" at the foot only while it runs
  // (seen on 2026-10-12: cards said {"query": ""}, and the foot "Running web_search" for minutes after the searches ended)
  {
    const p7 = page(ICONS);
    p7.host({ type: 'tabs', tabs: [tab({ id: 'c', kind: 'codex', title: 'C', busy: true, busySince: Date.now(), started: true })], active: 'c' });
    const e7 = (e) => p7.host({ type: 'event', sid: 'c', ev: e });
    const what = () => p7.$('.pane .work .what').textContent, cards = () => p7.$$('.pane .msg.tool'), card = (i) => [cards()[i].querySelector('.name').textContent, cards()[i].querySelector('.in').textContent];
    e7({ kind: 'tool_use', id: 'w1', name: 'web_search', input: { action: '' } });
    assert.deepStrictEqual([cards().length, card(0), what()], [1, ['web search', '…'], 'Searching the web…'], 'nothing known yet, and no empty query shown');
    e7({ kind: 'tool_use', id: 'w1', name: 'web_search', input: { action: 'search', query: 'perch vscode' }, update: true });
    e7({ kind: 'tool_result', id: 'w1', text: 'Perch — https://x/perch', isError: false });
    assert.deepStrictEqual([cards().length, card(0), cards()[0].nextSibling.textContent, what()], [1, ['web search', 'perch vscode'], 'Perch — https://x/perch', 'Working…'], 'the same card, filled in, its result under it; done searching');
    e7({ kind: 'tool_use', id: 'w2', name: 'web_search', input: { action: 'find', pattern: 'web_search_call', url: 'https://x/doc' } });
    e7({ kind: 'tool_use', id: 'w3', name: 'web_search', input: { action: 'open', url: 'https://x/doc', title: 'Doc' } });
    e7({ kind: 'tool_use', id: 'w4', name: 'web_search', input: { action: 'search', queries: ['a', 'b'] } });
    e7({ kind: 'tool_use', id: 'w5', name: 'web_search', input: { query: '' } });   // a card kept in a transcript from before
    assert.deepStrictEqual([card(1), card(2), card(3), card(4)], [['web search · find in page', '"web_search_call" in https://x/doc'], ['web search · open page', 'https://x/doc'], ['web search', 'a\nb'], ['web search', '…']]);
    e7({ kind: 'tool_use', id: 'w6', name: 'web_search', input: { action: 'search', query: 'late' }, update: true });   // its start never came
    assert.deepStrictEqual([cards().length, card(5)], [6, ['web search', 'late']], 'a card said again with none to redraw is drawn');
    p7.w.close();
  }

  // ---- a Codex session's usage, thread by thread, opened from the footer: the main thread first, its sub-agents (by cost
  // until another column is chosen), then the totals; asked for again at the end of each turn while it is open
  {
    const p8 = page(ICONS), out8 = p8.out;
    const C = tab({ id: 'c', kind: 'codex', title: 'C', started: true }), K = tab({ id: 'k', kind: 'claude', title: 'K' });
    const tabs8 = (c, active) => p8.host({ type: 'tabs', tabs: [with_(C, c), K], active: active || 'c' });
    tabs8({});
    p8.host({ type: 'meter', meter: { vendor: 'Claude', backendLabel: 'sub', level: 'ok', action: 'refresh', lines: [], segments: [] }, codex: { vendor: 'Codex', plan: 'pro', backend: 'chatgpt', backendLabel: 'ChatGPT', level: 'ok', action: 'refresh', lines: [], segments: [] } });
    const btn = p8.$('#m-subs'), box = () => p8.$$('.pane')[0].querySelector('.mx');
    assert(!p8.shown(btn), 'no thread on record yet: nothing to read');
    tabs8({ thread: true });
    assert.deepStrictEqual([p8.shown(btn), btn.textContent, btn.getAttribute('aria-pressed')], [true, 'sub-agents', 'false']);
    out8.length = 0; btn.click();
    assert.deepStrictEqual([out8.pop(), p8.shown(box()), box().textContent, btn.getAttribute('aria-pressed')], [{ type: 'subagentUsage', sid: 'c' }, true, 'Reading this session\'s files…', 'true'], 'asked of the host, which reads the files');
    const row = (name, model, turns, input, cached, output, cost, extra) => Object.assign({ name, model, effort: 'ultra', turns, tokens: { input, cached, output }, cost }, extra);
    const U = { type: 'subagentUsage', sid: 'c', at: Date.parse('2026-10-12T22:40:00Z'), prices: true, backend: 'chatgpt',
      main: row('', 'gpt-6.1-sol', 207, 260e6, 254e6, 1.1e6, 82.46, { thread: 'root-1', models: [{ model: 'gpt-5.6-sol', turns: 95 }, { model: 'gpt-6.1-sol', turns: 112 }] }),
      subagents: [row('inference_adapters', 'gpt-6.1-sol', 10, 18e6, 17e6, 94e3, 4.17, { thread: 'k1', nickname: 'Zeno', state: 'finished', first: Date.parse('2026-10-08T19:49:00Z'), last: Date.parse('2026-10-09T17:02:00Z') }),
        row('speaker_helper', 'gpt-5.6-sol', 2, 12e6, 12e6, 33e3, 6.8, { thread: 'k2', state: 'finished' }), row('mic_research', 'gpt-5.6-sol', 1, 1e5, 0, 1e3, 0.5, { thread: 'k3', state: 'interrupted' })] };
    p8.host(U);
    const cells = () => [...box().querySelectorAll('tr')].map((tr) => [...tr.children].map((td) => td.textContent));
    assert.deepStrictEqual(cells().map((r) => r[0]), ['agent', 'main thread', 'speaker_helper', 'inference_adapters', 'mic_research', 'sub-agents (3)', 'session'], 'the main thread first, the sub-agents by cost, the totals last');
    assert.deepStrictEqual(cells()[0], ['agent', 'model', 'turns', 'input', 'cached', 'output', '≈ cost ▾', 'share']);
    assert.deepStrictEqual(cells()[1], ['main thread', 'gpt-5.6-sol ×95 → gpt-6.1-sol ×112', '207', '260M', '254M', '1.1M', '$82.46', '88%'], 'every model it used');
    assert.deepStrictEqual(cells()[2], ['speaker_helper', 'gpt-5.6-sol · ultra', '2', '12M', '12M', '33k', '$6.80', '7%']);
    assert.deepStrictEqual(cells()[5], ['sub-agents (3)', '', '13', '30.1M', '29M', '128k', '$11.47', '12%']);
    assert.deepStrictEqual(cells()[6], ['session', '', '220', '290.1M', '283M', '1.2M', '$93.93', '100%']);
    const what8 = box().querySelector('.mxh .what');
    assert(what8.textContent.startsWith('Main thread and 3 sub-agents · ≈$93.93 at list prices, sub-agents ≈$11.47 (12%) · as of '), what8.textContent);
    assert(/LiteLLM's public price table.*On a ChatGPT plan nothing is billed per token/.test(what8.title), 'what the figures are, on this backend');
    const who = box().querySelectorAll('tr')[3].querySelector('.who').title;
    assert(/^inference_adapters \(Zeno\)\nfinished\nfirst heard of .*, last .*\nthread k1$/.test(who), who);
    // another column: the sub-agents by it, then the other way; the main thread stays first
    box().querySelectorAll('th')[2].click();
    assert.deepStrictEqual([cells().map((r) => r[0]).slice(1, 5), cells()[0][2]], [['main thread', 'inference_adapters', 'speaker_helper', 'mic_research'], 'turns ▾']);
    box().querySelectorAll('th')[2].click();
    assert.deepStrictEqual([cells().map((r) => r[0]).slice(2, 5), cells()[0][2]], [['mic_research', 'speaker_helper', 'inference_adapters'], 'turns ▴']);
    box().querySelectorAll('th')[0].click();
    assert.deepStrictEqual(cells().map((r) => r[0]).slice(2, 5), ['inference_adapters', 'mic_research', 'speaker_helper'], 'by name');
    // read again on asking, and at the end of a turn while open
    out8.length = 0; box().querySelector('.mxh .again').click();
    assert.deepStrictEqual(out8.pop(), { type: 'subagentUsage', sid: 'c' });
    p8.host({ type: 'event', sid: 'c', ev: { kind: 'result', ok: true, duration_ms: 5 } });
    assert.deepStrictEqual(out8.pop(), { type: 'subagentUsage', sid: 'c' }, 'a turn ended: what it added');
    // a replay has the end of every turn so far, and the host reads the files for each asking: it is asked once, when
    // all is told, and not at all where no turn has ended. The next live turn's end asks at once again
    const asked8 = (...evs) => { out8.length = 0; for (const ev of evs) p8.host({ type: 'event', sid: 'c', ev }); return out8.splice(0); }, ASK = [{ type: 'subagentUsage', sid: 'c' }];
    const CLEAR = { kind: 'clear' }, ONE = { kind: 'user', text: 'one' }, END = { kind: 'result', ok: true, duration_ms: 5 }, STANDS = { kind: 'busy', busy: false };
    assert.deepStrictEqual([asked8(CLEAR, ONE, END, ONE, END), asked8(STANDS), asked8(END), asked8(STANDS)], [[], ASK, ASK, []]);
    assert.deepStrictEqual([asked8(CLEAR, ONE), asked8(STANDS), asked8(END)], [[], [], ASK]);
    // a Claude tab has the table too, once its session is on record, and its note speaks of a Claude subscription
    p8.host({ type: 'tabs', tabs: [with_(C, { thread: true }), with_(K, { thread: true, started: true, backend: 'subscription' })], active: 'k' });
    assert(p8.shown(btn), 'a Claude tab whose session is on record offers it');
    out8.length = 0; btn.click();
    assert.deepStrictEqual(out8.pop(), { type: 'subagentUsage', sid: 'k' });
    p8.host({ type: 'subagentUsage', sid: 'k', at: 1, kind: 'claude', prices: true, backend: 'subscription', main: row('', 'claude-opus-5-5', 3, 1000000, 900000, 10000, 1.23, { thread: 'c-1', effort: 'max' }),
      subagents: [row('Find the gateway code', 'claude-opus-5-5', 1, 100000, 0, 1000, 0.52, { thread: 'aaa1', state: 'finished', nickname: 'general-purpose', effort: 'low' })] });
    const kbox = p8.$$('.pane')[1].querySelector('.mx');
    assert(/^Main thread and 1 sub-agent · ≈\$1\.75 at list prices, sub-agents ≈\$0\.520 \(30%\)/.test(kbox.querySelector('.mxh .what').textContent), kbox.querySelector('.mxh .what').textContent);
    assert(/On a Claude subscription nothing is billed per token/.test(kbox.querySelector('.mxh .what').title) && /a sub-agent's kept beside the session's\.$/.test(kbox.querySelector('.mxh .what').title));
    p8.host({ type: 'tabs', tabs: [with_(C, { thread: true }), K], active: 'c' });
    // a thread on a model with no list price: no cost for it, and shares of tokens
    p8.host(Object.assign({}, U, { subagents: [row('odd', 'gpt-unknown', 1, 10e6, 0, 1e6, null, { unpriced: ['gpt-unknown'] })] }));
    assert.deepStrictEqual(cells()[2], ['odd', 'gpt-unknown · ultra', '1', '10M', '0', '1M', '—', '4%'], 'shares of input and output tokens');
    assert.strictEqual(box().querySelectorAll('tr')[2].children[6].title, 'No list price for gpt-unknown');
    assert(box().querySelector('.mxh .what').textContent.startsWith('Main thread and 1 sub-agent · 270M in, 2.1M out'), 'no cost to sum: the tokens');
    assert.strictEqual(cells().length, 4, 'one sub-agent: no line of their total');
    p8.host({ type: 'subagentUsage', sid: 'c', at: 1, error: 'This session\'s file was not found under /h/sessions.' });
    assert.strictEqual(box().querySelector('.mxh .what').textContent, 'This session\'s file was not found under /h/sessions.');
    // each tab its own; a Claude tab has none; closed, a turn's end asks nothing
    tabs8({ thread: true }, 'k');
    assert(!p8.shown(btn), 'not under a Claude tab');
    tabs8({ thread: true }, 'c');
    assert.deepStrictEqual([p8.shown(btn), btn.getAttribute('aria-pressed')], [true, 'true']);
    box().querySelector('.mxh .x').click();
    assert.deepStrictEqual([p8.shown(box()), btn.getAttribute('aria-pressed')], [false, 'false']);
    out8.length = 0; p8.host({ type: 'event', sid: 'c', ev: { kind: 'result', ok: true, duration_ms: 5 } });
    assert.deepStrictEqual(out8.filter((o) => o.type === 'subagentUsage'), []);
    assert.deepStrictEqual(asked8(CLEAR, END, STANDS), [], 'nor does a replay');
    btn.click();
    assert.deepStrictEqual([out8.pop(), box().querySelector('.mxh .what').textContent], [{ type: 'subagentUsage', sid: 'c' }, 'This session\'s file was not found under /h/sessions.'], 'opened again: the last answer while the new one is read');
    p8.w.close();
  }
  // ---- the codebase search index and its switches, opened from the footer's "index": there while a folder is open; every
  // folder with its setting and its index, the workspace's switch in the header; read from the host when opened, at each
  // turn's end, and every few seconds while open
  {
    const p9 = page(ICONS), out9 = p9.out;
    const C = tab({ id: 'c', kind: 'claude', title: 'C', started: true });
    const tabs9 = (c) => p9.host({ type: 'tabs', tabs: [with_(C, c)], active: 'c' });
    tabs9({});
    p9.host({ type: 'meter', meter: { vendor: 'Claude', backendLabel: 'sub', level: 'ok', action: 'refresh', lines: [], segments: [] }, codex: { vendor: 'Codex', plan: 'pro', backend: 'chatgpt', backendLabel: 'ChatGPT', level: 'ok', action: 'refresh', lines: [], segments: [] } });
    const btn = p9.$('#m-index'), box = () => p9.$$('.pane')[0].querySelector('.ix'), what = () => box().querySelector('.mxh .what').textContent, hsw = () => box().querySelector('.mxh .sw');
    assert(!p9.shown(btn), 'a window with no folder: nothing to index');
    tabs9({ index: true });
    assert.deepStrictEqual([p9.shown(btn), btn.textContent, btn.getAttribute('aria-pressed'), p9.shown(box())], [true, 'index', 'false', false]);
    const polls = [];
    { const realEvery = p9.w.setInterval; p9.w.setInterval = (f) => { polls.push(f); return 1e9 + polls.length; };   // a handle no real timer has
      out9.length = 0; try { btn.click(); } finally { p9.w.setInterval = realEvery; } }
    assert.deepStrictEqual([out9.pop(), p9.shown(box()), what(), btn.getAttribute('aria-pressed'), hsw()], [{ type: 'indexStatus', sid: 'c', totals: true }, true, 'Reading the indexes…', 'true', null], 'asked of the host, which reads the indexes, and counts the repositories as the panel opens');
    // every few seconds while open, what the indexer has done; never the repositories counted again, as a count reads
    // every copy's index
    assert.strictEqual(polls.length, 1, 'polled while open');
    polls[0]();
    assert.deepStrictEqual(out9.pop(), { type: 'indexStatus', sid: 'c' }, 'a poll: the indexes read again, the repositories not counted');
    const f = (name, files, sections, vectors, extra) => Object.assign({ name, root: '/w/' + name, kind: 'folder', on: true, off: false, built: true, files, sections, vectors, updated: 1, updating: false, embedding: false, ignore: [] }, extra);
    const AT = Date.parse('2026-10-27T10:00:00Z'), asOf = ' · as of ' + new Date(AT).toLocaleTimeString();
    p9.host({ type: 'indexStatus', sid: 'c', at: AT, on: true, usable: true, meaning: true, folders: [f('fennets', 1908, 12000, 12000), f('tools', 300, 900, 450, { embedding: true }), f('lattice', 0, 0, 0, { built: false }), f('old', 5, 5, 0, { off: true, ignore: ['*'] }), f('half', 10, 100, 50), f('near', 20, 1000, 999), f('mine', 40, 200, 200, { on: false })] });
    // a switch has no word (note 101, One switch for every tab): it is read as on or off by what it tells a screen reader
    const cells = (tr) => [...tr.children].map((td) => [...td.childNodes].map((n) => (n.nodeType === 1 && n.matches('button.sw[role="switch"]') ? (n.getAttribute('aria-checked') === 'true' ? 'on' : 'off') + n.textContent : n.textContent)).join(''));
    const rows = () => [...box().querySelectorAll('table.ixf tr')].slice(1).map(cells);
    const sums = () => [...box().querySelectorAll('table.ixsum tr')].map(cells), line = () => box().querySelector('.ixline');
    assert.deepStrictEqual(rows(), [
      ['fennets', 'on', '1,908', '12,000', '12,000', 'meaning', 'up to date'],
      ['tools', 'on', '300', '900', '450', 'keywords', 'making vectors'],
      ['lattice', 'on', '0', '0', '0', 'keywords', 'not built yet'],
      ['old', 'on', '5', '5', '0', '—', 'off: .codebaseignore is *'],
      ['half', 'on', '10', '100', '50', 'keywords', 'vectors 50 of 100'],
      ['near', 'on', '20', '1,000', '999', 'meaning', 'up to date'],
      ['mine', 'off', '40', '200', '200', '—', 'off'],
    ], 'each folder: its switch, its counts, how it is searched, and what is happening to it; one section short is not a build in progress');
    assert.strictEqual(what(), 'Codebase search is on on this machine' + asOf, 'the head: the machine\'s switch, and when the panel was read');
    // the totals (note 241): this window's folders that are searched (on, and not left out whole by .codebaseignore),
    // summed; indexed, those up to date; by meaning as a whole once every one with sections is. The repositories' row
    // waits for the service's count
    assert.deepStrictEqual(sums(), [['', 'indexed', 'files', 'sections', 'with vectors', 'search'], ['this window', '2 of 5', '2,238', '14,000', '96%', 'by meaning in 2 of 4']]);
    assert.deepStrictEqual([line(), box().querySelector('.ixnote')], [null, null], 'nothing indexing: no line; no count of the repositories: no note');
    assert.deepStrictEqual([hsw().textContent, hsw().querySelectorAll('.knob').length, hsw().classList.contains('on'), hsw().getAttribute('role'), hsw().getAttribute('aria-checked'), hsw().getAttribute('aria-label'), box().querySelector('.hint'), box().querySelector('table.ixf tr td').title],
      ['', 1, true, 'switch', 'true', 'Codebase search on this machine', null, '/w/fennets'], 'the workspace\'s switch, a knob and no word; search by meaning installed: no hint; a row names its path');
    out9.length = 0; hsw().click();
    assert.deepStrictEqual([out9.pop(), hsw().disabled], [{ type: 'searchToggle', sid: 'c' }, true], 'the workspace\'s switch asks the host, and waits for the answer');
    const rsw = (i) => [...box().querySelectorAll('table.ixf tr')][i].querySelector('.sw');
    out9.length = 0; rsw(7).click();
    assert.deepStrictEqual([out9.pop(), rsw(7).disabled, rsw(1).getAttribute('aria-checked'), rsw(1).getAttribute('aria-label'), rsw(7).classList.contains('on'), rsw(7).querySelectorAll('.knob').length],
      [{ type: 'searchFolder', sid: 'c', root: '/w/mine', kind: 'folder', on: true }, true, 'true', 'Codebase search for fennets', false, 1], 'a folder\'s switch: that folder, the other way');
    p9.host({ type: 'indexStatus', sid: 'c', at: AT, on: false, usable: true, meaning: false, folders: [f('fennets', 1908, 12000, 0, { on: false }), f('tools', 300, 900, 0, { updating: true })] });
    assert.deepStrictEqual([what(), rows(), sums()[1], hsw().classList.contains('on'), hsw().getAttribute('aria-checked'), hsw().disabled, /not installed/.test(box().querySelector('.hint').textContent)],
      ['Codebase search is off on this machine' + asOf, [['fennets', 'off', '1,908', '12,000', '—', '—', 'off'], ['tools', 'on', '300', '900', '—', 'keywords', 'indexing files']], ['this window', '0 of 1', '300', '900', '—', 'by keywords'], false, 'false', false, true],
      'off for the workspace, one folder on by its own setting; keywords only: no vector counts, and how to add search by meaning');
    // the repositories' row: the service's count over every repository it keeps up to date, as the panel opened or at
    // its refresh, kept through the polls; set aside and switched off beside it, with the time of the count
    const COUNTED = Date.parse('2026-10-27T09:20:12Z');
    const REPOS = { copies: 161, indexed: 158, failed: 1, files: 48210, sections: 402113, vectors: 390050, by_meaning: 150, with_sections: 159, off: 3 };
    p9.host({ type: 'indexStatus', sid: 'c', at: AT, on: true, usable: true, meaning: true, folders: [f('works', 14, 94, 94)], totals: { meaning: true, at: COUNTED, repositories: REPOS } });
    assert.deepStrictEqual([sums().slice(1), box().querySelector('.ixnote').textContent],
      [[['repositories', '158 of 161', '48,210', '402,113', '97%', 'by meaning in 150 of 159'], ['this window', '1 of 1', '14', '94', '100%', 'by meaning']],
        'repositories counted at ' + new Date(COUNTED).toLocaleTimeString() + ' · 1 set aside: it stopped the indexer twice · 3 switched off']);
    p9.host({ type: 'indexStatus', sid: 'c', at: AT, on: true, usable: true, meaning: true, folders: [f('works', 14, 94, 94)] });
    assert.deepStrictEqual(sums()[1][1], '158 of 161', 'a poll: the count kept');
    out9.length = 0; box().querySelector('.mxh .again').click();
    assert.deepStrictEqual(out9.pop(), { type: 'indexStatus', sid: 'c', totals: true }, 'refresh: the repositories counted again');
    p9.host({ type: 'indexStatus', sid: 'c', at: AT, on: true, usable: true, meaning: true, folders: [f('works', 14, 94, 94)], totals: { meaning: true, at: COUNTED, repositories: Object.assign({}, REPOS, { indexed: 161, failed: 0, off: 0, by_meaning: 159 }) } });
    assert.deepStrictEqual([sums()[1], box().querySelector('.ixnote').textContent], [['repositories', '161 of 161', '48,210', '402,113', '97%', 'by meaning'], 'repositories counted at ' + new Date(COUNTED).toLocaleTimeString()]);
    p9.host({ type: 'indexStatus', sid: 'c', at: AT, on: true, usable: true, meaning: true, folders: [f('works', 14, 94, 94)], totals: { meaning: false, at: COUNTED, repositories: Object.assign({}, REPOS, { failed: 2 }) } });
    assert.deepStrictEqual([sums()[1].slice(4), / 2 set aside: each stopped the indexer twice /.test(box().querySelector('.ixnote').textContent)], [['—', 'by keywords'], true], 'the service with no search by meaning: keywords');
    p9.host({ type: 'indexStatus', sid: 'c', at: AT, on: true, usable: true, meaning: true, folders: [f('new', 5, 50, 0), f('empty', 0, 0, 0)] });
    assert.deepStrictEqual(sums()[2].slice(4), ['0%', 'by keywords'], 'search by meaning installed, no folder by meaning yet: keywords');
    p9.host({ type: 'indexStatus', sid: 'c', at: AT, on: true, usable: true, meaning: true, folders: [f('empty', 0, 0, 0)] });
    assert.deepStrictEqual(sums()[2].slice(4), ['—', '—'], 'nothing in it: neither');
    p9.host({ type: 'indexStatus', sid: 'c', at: AT, on: true, usable: true, meaning: true, folders: [f('works', 14, 94, 94)], totals: null, totalsWhy: 'The search service is not running, so the other repositories are not counted.' });
    assert.deepStrictEqual([sums()[1], box().querySelector('table.ixsum tr:nth-child(2) td:nth-child(2)').colSpan, box().querySelector('.ixnote')], [['repositories', 'The search service is not running, so the other repositories are not counted.'], 5, null], 'none counted: why, in the row');
    // what the indexer is doing (note 241), as the status bar says it: the host tells every page as it changes; a line
    // under the head with its pause, and the footer's pill
    p9.host({ type: 'indexing', indexing: { state: 'indexing', ready: 7, copies: 10, why: null, job: { name: 'awp', phase: 'vectors', done: 50, total: 1300 } } });
    assert.deepStrictEqual([line().querySelector('.what').textContent, line().querySelector('button').textContent, btn.textContent, btn.classList.contains('spin'), btn.title],
      ['Indexing: 7 of 10 indexed · now awp: vectors 50 of 1,300', 'pause', 'index 7/10', true, 'Codebase search: indexing, 7 of 10 repositories indexed'], 'indexing: where it is, and the pill counts with a spinner');
    assert.strictEqual(box().children[1], line(), 'the line right under the head');
    out9.length = 0; line().querySelector('button').click();
    assert.deepStrictEqual([out9.pop(), line().querySelector('button').disabled], [{ type: 'searchPause', sid: 'c' }, true], 'its button asks the host to pause, and waits for the answer');
    p9.host({ type: 'indexing', indexing: { state: 'paused', ready: 7, copies: 10, why: null, job: null } });
    assert.deepStrictEqual([line().querySelector('.what').textContent, line().querySelector('button').textContent, btn.textContent, btn.classList.contains('spin'), btn.title],
      ['Indexing paused: 7 of 10 indexed', 'resume', 'index 7/10', false, 'Codebase search: indexing paused, 7 of 10 repositories indexed']);
    p9.host({ type: 'indexing', indexing: { state: 'waits', ready: 7, copies: 10, why: 'on battery', job: null } });
    assert.deepStrictEqual([line().querySelector('.what').textContent, line().querySelector('button').textContent, btn.classList.contains('spin'), btn.title],
      ['Indexing waits, on battery: 7 of 10 indexed', 'pause', false, 'Codebase search: indexing waits, on battery; 7 of 10 repositories indexed']);
    p9.host({ type: 'indexing', indexing: { state: 'indexing', ready: 9, copies: 10, why: null, job: null } });
    assert.strictEqual(line().querySelector('.what').textContent, 'Indexing: 9 of 10 indexed', 'no job named: no "now"');
    p9.host({ type: 'indexStatus', sid: 'c', at: AT, on: true, usable: true, meaning: true, folders: [f('works', 14, 94, 94)], indexing: null });
    assert.deepStrictEqual([line(), btn.textContent, btn.classList.contains('spin'), btn.hasAttribute('title')], [null, 'index', false, false], 'an answer says nothing waits: no line, and the plain pill');
    p9.host({ type: 'indexStatus', sid: 'c', at: AT, on: true, usable: true, meaning: true, folders: [f('works', 14, 94, 94)], indexing: { state: 'indexing', ready: 3, copies: 12, why: null, job: null } });
    assert.deepStrictEqual([line().querySelector('.what').textContent, btn.textContent], ['Indexing: 3 of 12 indexed', 'index 3/12'], 'as a push does');
    p9.host({ type: 'indexing', indexing: null });
    assert.deepStrictEqual([line(), btn.textContent], [null, 'index']);
    // the tab's copies and their switches (note 241): the head says the machine's switch; a copy borrowing its value says
    // from where, one with its own says so and offers the way back
    p9.host({ type: 'indexStatus', sid: 'c', at: AT, on: true, usable: true, meaning: true,
      folders: [f('a', 10, 100, 100, { kind: 'checkout', from: 'workspace', place: '/git' }), f('b', 10, 100, 100, { kind: 'checkout', from: 'copy', place: '/git/b', back: '/git' }), f('c', 10, 100, 100, { kind: 'checkout', from: 'copy', place: '/git/c', back: null })] });
    const rowText = (i) => cells([...box().querySelectorAll('table.ixf tr')][i])[1], backButton = (i) => [...box().querySelectorAll('table.ixf tr')][i].querySelector('button.back');
    assert.strictEqual(what(), 'Codebase search is on on this machine' + asOf);
    assert.strictEqual(hsw().title, 'Codebase search is on on this machine: click to turn it off, in your user settings. Each tab takes a change up from its next message.');
    assert.deepStrictEqual([rowText(1).includes('from workspace /git'), backButton(1), rowText(2).includes('this copy'), backButton(2).textContent, backButton(3).textContent], [true, null, true, 'Back to /git', 'Back']);
    out9.length = 0; backButton(2).click();
    assert.deepStrictEqual(out9.pop(), { type: 'searchBack', sid: 'c', root: '/w/b', kind: 'checkout' });
    // where a value comes from says what that place is, the home folder as ~ (Sean, 2026-12-11: the tab's folder
    // "from /home/sahn" read as if the home folder were indexed)
    p9.host({ type: 'indexStatus', sid: 'c', at: AT, on: true, usable: true, meaning: true, home: '/home/u',
      folders: [f('works', 14, 94, 94, { kind: 'folder', from: 'workspace', place: '/home/u' }), f('d', 10, 100, 100, { kind: 'worktree', from: 'main', place: '/home/u/git/d' })] });
    assert.deepStrictEqual([rowText(1).trim(), rowText(2).trim()], ['on from workspace ~', 'on from main checkout ~/git/d']);
    // what is happening to each folder, the first that holds (note 241): a copy set aside, the indexer at it, the queue
    // paused and why for a folder with work outstanding (not built, queued, or short of vectors; one up to date waits
    // on nothing), its place in the service's queue
    p9.host({ type: 'indexStatus', sid: 'c', at: AT, on: true, usable: true, meaning: true, folders: [
      f('mine', 5, 50, 0, { on: false, failed: true, updating: true }),
      f('unread', 0, 0, 0, { built: undefined, failed: true }),
      f('old', 5, 5, 0, { off: true, ignore: ['*'], failed: true, updating: true }),
      f('aside', 5, 50, 0, { failed: true, updating: true, paused: 'battery', queued: 1 }),
      f('busy', 5, 50, 0, { updating: true, embedding: true, paused: 'battery' }),
      f('vec', 5, 50, 0, { embedding: true, paused: 'disk' }),
      f('batt', 0, 0, 0, { paused: 'battery', built: false, queued: 1 }),
      f('full', 5, 50, 50, { paused: 'disk', queued: 2 }),
      f('waits', 5, 50, 20, { paused: 'disk' }),
      f('third', 0, 0, 0, { built: false, queued: 3 }),
      f('fresh', 0, 0, 0, { built: false, queued: null }),
      f('next', 5, 50, 0, { queued: 2 }),
      f('half', 5, 50, 20),
      f('idle', 5, 50, 50, { paused: 'battery' }),
      f('done', 5, 50, 50, { queued: null, failed: false, paused: null }),
    ] });
    assert.deepStrictEqual(rows().map((r) => [r[0], r[6]]), [
      ['mine', 'off'],
      ['unread', ''],
      ['old', 'off: .codebaseignore is *'],
      ['aside', 'failed: set aside'],
      ['busy', 'indexing files'],
      ['vec', 'making vectors'],
      ['batt', 'paused: on battery'],
      ['full', 'paused: under 2 GiB free'],
      ['waits', 'paused: under 2 GiB free'],
      ['third', 'not built yet, 3rd in the queue'],
      ['fresh', 'not built yet'],
      ['next', '2nd in the queue'],
      ['half', 'vectors 20 of 50'],
      ['idle', 'up to date'],
      ['done', 'up to date'],
    ], 'each state, the first that holds');
    // keywords only (search by meaning not installed): no vectors are outstanding, so a built folder waits on nothing
    p9.host({ type: 'indexStatus', sid: 'c', at: AT, on: true, usable: true, meaning: false, folders: [f('kw', 5, 50, 0, { paused: 'battery' }), f('kwnew', 0, 0, 0, { built: false, paused: 'battery' })] });
    assert.deepStrictEqual(rows().map((r) => [r[0], r[6]]), [['kw', 'up to date'], ['kwnew', 'paused: on battery']], 'keywords only: short of vectors as the vectors row counts it');
    p9.host({ type: 'indexStatus', sid: 'c', at: AT, on: true, usable: true, meaning: true, folders: [1, 4, 11, 12, 13, 21, 22, 23, 101, 111].map((n) => f('q' + n, 5, 50, 50, { queued: n })) });
    assert.deepStrictEqual(rows().map((r) => r[6]), ['1st', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st', '111th'].map((o) => o + ' in the queue'), 'a place in the queue, in words');
    p9.host({ type: 'indexStatus', sid: 'c', at: AT, on: true, usable: false, why: 'No Python here can run codebase search (3.8 or newer, with SQLite FTS5): set agents.codebaseIndex.python.', folders: [{ name: 'fennets', root: '/w/fennets', on: true }] });
    assert.deepStrictEqual([what(), rows(), box().querySelector('.hint'), box().querySelector('table.ixsum')], ['Codebase search is on on this machine · No Python here can run codebase search (3.8 or newer, with SQLite FTS5): set agents.codebaseIndex.python.' + asOf, [['fennets', 'on', '—', '—', '—', '—', '']], null, null], 'no Python: said in the header, the switches still there, nothing to total');
    out9.length = 0; p9.host({ type: 'event', sid: 'c', ev: { kind: 'result', ok: true, duration_ms: 5 } });
    assert.deepStrictEqual(out9.pop(), { type: 'indexStatus', sid: 'c' }, 'a turn ended while open: what its searches brought up to date');
    for (const kind of ['clear', 'result', 'result', 'busy']) p9.host({ type: 'event', sid: 'c', ev: { kind, ok: true, busy: false } });
    assert.deepStrictEqual(out9.splice(0), [{ type: 'indexStatus', sid: 'c' }], 'a replay, with the ends of two turns: once');
    p9.host({ type: 'indexStatus', sid: 'c', at: AT, on: false, folders: [], why: 'No folder is open in this window: nothing to search.' });
    assert.deepStrictEqual([what(), box().querySelector('table'), hsw()], ['No folder is open in this window: nothing to search.', null, null]);
    box().querySelector('.mxh .x').click();
    assert.deepStrictEqual([p9.shown(box()), btn.getAttribute('aria-pressed')], [false, 'false']);
    out9.length = 0; p9.host({ type: 'event', sid: 'c', ev: { kind: 'result', ok: true, duration_ms: 5 } });
    assert.deepStrictEqual(out9.filter((o) => o.type === 'indexStatus'), [], 'closed: not asked');
    btn.click();
    assert.deepStrictEqual([out9.pop(), what()], [{ type: 'indexStatus', sid: 'c', totals: true }, 'No folder is open in this window: nothing to search.'], 'opened again: the last answer while the new one is read');
    tabs9({ index: false });
    assert.deepStrictEqual([p9.shown(btn), p9.shown(box()), btn.getAttribute('aria-pressed')], [false, false, 'false'], 'no folder any more: the panel closes with the button');
    p9.w.close();
  }
  // ---- Jira ticket keys in what is said, for the projects jay knows, open the ticket through jay (note 211)
  {
    const pj = page(ICONS); pj.out.length = 0;
    pj.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A' }), tab({ id: 'b', kind: 'codex', title: 'B' })], active: 'a' });
    const ej = (e, sid) => pj.host({ type: 'event', sid: sid || 'a', ev: e });
    const keys = (n) => [...n.querySelectorAll('a.jira-key')].map((a) => a.textContent);
    const all = () => keys(pj.d.body);
    ej({ kind: 'text', text: 'See DEMO-16542, and UTF-8, SEC-044, XDEMO-1, xDEMO-1, _DEMO-1, 1DEMO-1, DEMO-12a, `DEMO-1`, [the fix for DEMO-2](https://x.example/DEMO-2), https://x.example/browse/DEMO-4 and **PLAT-7**.\n\n```\nDEMO-3\n```' });
    ej({ kind: 'text', text: 'codex on PLAT-8' }, 'b');
    const ans = pj.$$('.msg.assistant')[0], before = ans.innerHTML;
    assert.deepStrictEqual(all(), [], 'no projects from jay: no links');
    {
      // with no projects and no links made before, the drawn text is not touched at all: not even merged by normalize()
      const Node = pj.w.Node, was = Node.prototype.normalize; let merged = 0;
      Node.prototype.normalize = function () { merged++; return was.call(this); };
      const kids = [...ans.childNodes];   // the other tab is drawn to meanwhile, so the counts below stay this tab's
      pj.host({ type: 'linkRules', rules: { site: null, pages: false, projects: [] } });
      ej({ kind: 'delta', text: 'still PLAT-1' }, 'b'); ej({ kind: 'text', text: 'still PLAT-1' }, 'b'); ej({ kind: 'user', text: 'PLAT-2' }, 'b');
      Node.prototype.normalize = was;
      assert.deepStrictEqual([merged, ans.innerHTML, kids.every((k, i) => ans.childNodes[i] === k)], [0, before, true], 'an empty list costs nothing and leaves the DOM as it was');
    }
    pj.host({ type: 'linkRules', rules: { site: null, pages: false, projects: ['DEMO', 'PLAT'] } });
    assert.deepStrictEqual(keys(ans), ['DEMO-16542', 'PLAT-7'], 'answers already drawn are linked when the list comes: whole keys of known projects, not in code or links');
    assert.deepStrictEqual(keys(pj.$$('.msg.assistant')[1]), ['PLAT-8'], 'in every tab of the page');
    assert.deepStrictEqual([ans.querySelector('p code').textContent, ans.querySelector('pre code').textContent], ['DEMO-1', 'DEMO-3'], 'code is left as it was');
    assert.deepStrictEqual([...ans.querySelectorAll('a:not(.jira-key)')].map((a) => a.textContent), ['the fix for DEMO-2', 'https://x.example/browse/DEMO-4'], 'links are left as they were');
    const a = ans.querySelector('a.jira-key');
    assert.deepStrictEqual([a.title, a.getAttribute('href'), a.parentNode.nodeName], ['Open DEMO-16542 in Jira', '#', 'P']);
    assert.strictEqual(ans.querySelector('strong a.jira-key').textContent, 'PLAT-7', 'inside emphasis too');
    const click = new pj.w.MouseEvent('click', { bubbles: true, cancelable: true }); a.dispatchEvent(click);
    assert.deepStrictEqual([click.defaultPrevented, pj.out.pop()], [true, { type: 'openTicket', key: 'DEMO-16542' }], 'a click asks the host to open it through jay');
    // what arrives later, as it arrives, and what the user wrote
    ej({ kind: 'delta', text: 'working on PLAT-9' });
    assert.deepStrictEqual(keys(pj.$('.live')), ['PLAT-9'], 'an answer as it arrives');
    ej({ kind: 'text', text: 'done with PLAT-9' });
    assert.deepStrictEqual(keys([...pj.$$('.pane')[0].querySelectorAll('.msg.assistant')].pop()), ['PLAT-9'], 'and once it is done');
    ej({ kind: 'user', text: 'and DEMO-5? <b>no</b>' });
    const u = [...pj.$$('.pane')[0].querySelectorAll('.msg.user')].pop();
    assert.deepStrictEqual([keys(u), u.textContent], [['DEMO-5'], 'and DEMO-5? <b>no</b>'], 'what the user wrote, still as written');
    // the list changes: every message follows it
    pj.host({ type: 'linkRules', rules: { site: null, pages: false, projects: ['DEMO'] } });
    assert.deepStrictEqual(all(), ['DEMO-16542', 'DEMO-5'], 'a project the Jira part no longer knows is plain text again');
    pj.host({ type: 'linkRules', rules: { site: null, pages: false, projects: [] } });
    assert.deepStrictEqual([all(), ans.innerHTML], [[], before], 'an empty list: the page as it was without jay');
    pj.w.close();
  }
  // ---- a plain click on a link to the Jira part's site (a ticket, or a /wiki/ page while it shows pages) opens it there (note 411)
  {
    const RULES = (pages, projects) => ({ type: 'linkRules', rules: { site: 'https://example.atlassian.net', pages, projects: projects || [] } });
    const pc = page(ICONS); pc.out.length = 0;
    pc.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A' })], active: 'a' });
    const W = 'https://example.atlassian.net/wiki/spaces/DEMO/pages/1001/Demo+plan';
    pc.host({ type: 'event', sid: 'a', ev: { kind: 'text', text: `Read [the plan](${W}), ${W}/edit, [a ticket](https://example.atlassian.net/browse/demo-3), [elsewhere](https://other.example.com/wiki/spaces/DEMO), [lookalike](https://example.atlassian.net.evil.example/wiki/x) and [a file](src/a.js).` } });
    const link = (t) => [...pc.d.querySelectorAll('a')].find((a) => a.textContent === t);
    const click = (a, init) => { const e = new pc.w.MouseEvent('click', Object.assign({ bubbles: true, cancelable: true, button: 0 }, init)); a.dispatchEvent(e); return e; };
    const sent = () => pc.out.splice(0).filter((m) => m.type === 'openPage' || m.type === 'openTicket');
    const T = 'https://example.atlassian.net/browse/demo-3';
    // VS Code's own handling of a click in a webview, as 1.148 has it (webview/browser/pre/index.html, handleInnerClick):
    // on the page's window, after the page's own handlers, it opens any link clicked whose href isn't "#", whether or not
    // the page prevented the default. Its own preventDefault is left out here, so defaultPrevented below is the page's.
    // 2026-12-05, after the same in a Teams tab: a page of the site opened through jay, and in the browser as well.
    const opened = [];
    pc.w.addEventListener('click', (ev) => { for (const n of ev.composedPath()) if (n.tagName && n.tagName.toLowerCase() === 'a' && n.href) { if (n.getAttribute('href') !== '#') opened.push(n.href); return; } });
    click(link('the plan')); assert.deepStrictEqual([sent(), opened.splice(0)], [[], [W]], 'no site known: a link keeps its behaviour, VS Code opens it');
    pc.host(RULES(false));
    let e = click(link('the plan'));
    assert.deepStrictEqual([sent(), e.defaultPrevented, opened.splice(0)], [[], false, [W]], 'the Jira part shows no pages: a page of the site keeps its behaviour');
    e = click(link('a ticket'));
    assert.deepStrictEqual([sent(), e.defaultPrevented, opened.splice(0)], [[{ type: 'openTicket', key: 'DEMO-3', url: T }], true, []], 'a plain click on a ticket of the site asks the host to open it in the Jira part, and VS Code doesn\'t open it as well');
    pc.host(RULES(true));
    e = click(link('the plan'));
    assert.deepStrictEqual([sent(), e.defaultPrevented, opened.splice(0)], [[{ type: 'openPage', url: W }], true, []], 'a plain click on a page of the site asks the host to open it in the Jira part, and VS Code doesn\'t open it as well');
    e = click(link(W + '/edit'));
    assert.deepStrictEqual([sent(), e.defaultPrevented, opened.splice(0)], [[{ type: 'openPage', url: W + '/edit' }], true, []], 'a bare URL too');
    pc.d.querySelector('#t-model').click(); assert(pc.d.querySelector('#menu'), 'a menu open');
    click(link('the plan'));
    assert.deepStrictEqual([sent(), opened.splice(0), pc.d.querySelector('#menu')], [[{ type: 'openPage', url: W }], [], null], 'the click still closes the menu, as any click does: it stops only short of the window');
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { button: 1 }, { shiftKey: true }, { altKey: true }]) {
      for (const [t, url] of [['the plan', W], ['a ticket', T]]) { e = click(link(t), init); assert.deepStrictEqual([sent(), e.defaultPrevented, opened.splice(0)], [[], false, [url]], 'a modified click keeps its behaviour, the browser: ' + t + JSON.stringify(init)); }
    }
    for (const t of ['elsewhere', 'lookalike', 'a file']) { e = click(link(t)); assert.deepStrictEqual([sent(), e.defaultPrevented && t !== 'a file', opened.splice(0).length], [[], false, t === 'a file' ? 0 : 1], t + ' is not of the site: VS Code opens it, but a file'); }
    pc.host({ type: 'linkRules', rules: { site: 'https://example.atlassian.net/', pages: true, projects: [] } });
    click(link('the plan')); assert.deepStrictEqual([sent().length, opened.splice(0)], [1, []], 'a trailing slash on the site is no matter');
    pc.host({ type: 'linkRules', rules: { site: null, pages: false, projects: [] } });
    click(link('the plan')); click(link('a ticket')); assert.deepStrictEqual([sent(), opened.splice(0)], [[], [W, T]], 'no Jira part: a link keeps its behaviour');
    // the user's own message: its web addresses are links too, opened the same way; ticket keys still link; text stays as typed
    pc.host(RULES(true, ['DEMO']));
    pc.host({ type: 'event', sid: 'a', ev: { kind: 'user', text: `see ${W}, https://other.example.com/x. and DEMO-7 <b>no</b>` } });
    const u = [...pc.d.querySelectorAll('.msg.user')].pop();
    assert.deepStrictEqual([...u.querySelectorAll('a')].map((a) => [a.className, a.textContent]),
      [['', W], ['', 'https://other.example.com/x'], ['jira-key', 'DEMO-7']], 'the addresses and the ticket key are links; the period after a URL is not part of it');
    assert.strictEqual(u.textContent, `see ${W}, https://other.example.com/x. and DEMO-7 <b>no</b>`, 'what the user wrote, still as written');
    assert.strictEqual(u.querySelector('b'), null, 'no markup is parsed');
    e = click([...u.querySelectorAll('a')][0]);
    assert.deepStrictEqual([sent(), e.defaultPrevented, opened.splice(0)], [[{ type: 'openPage', url: W }], true, []], 'a Confluence page in the user\'s message opens through jay');
    e = click([...u.querySelectorAll('a')][0], { ctrlKey: true });
    assert.deepStrictEqual([sent(), e.defaultPrevented, opened.splice(0)], [[], false, [W]], 'Ctrl-click keeps the browser');
    pc.w.close();
  }
  // ---- the secret check on Send (note 212): the message waits, a strip says why, and the user decides
  {
    const ps = page(ICONS); ps.out.length = 0;
    const settle = () => new Promise((r) => setTimeout(r, 20));
    ps.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A' }), tab({ id: 'b', kind: 'codex', title: 'B' })], active: 'a' });
    const typeIn = (text) => { ps.$('#input').value = text; ps.$('#input').dispatchEvent(new ps.w.Event('input', { bubbles: true })); };
    const enter = () => ps.$('#input').dispatchEvent(new ps.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const sends = () => ps.out.filter((m) => m.type === 'send');
    const strip = () => ps.$('#secret');
    const btn = (label) => [...strip().querySelectorAll('.acts button')].find((b) => b.textContent === label);
    const rows = () => [...strip().querySelectorAll('.found .hit')];
    const parts = (r) => ['.ln', '.rule', '.before', 'mark', '.after', '.n'].map((s) => { const n = r.querySelector(s); return n ? n.textContent : null; });
    const TOKEN = ['ghp_', 'a1B2c3D4e5F6g7H8i9J0', 'k1L2m3N4o5P6q7R8'].join('');
    const msg = 'deploy with ' + TOKEN + ' please';
    const sha = (s) => require('crypto').createHash('sha256').update(s).digest('hex');
    const hideOf = (n) => !n || n.hidden || !ps.shown(n);
    assert(hideOf(strip()), 'no strip until something is found');
    assert(!ps.w.crypto || !ps.w.crypto.subtle, 'no crypto.subtle here, as in a page served over plain http: the check does without it');

    // Send with a GitHub token: nothing goes out, the text stays, the strip names the rule, the token is selected
    typeIn(msg); enter(); await settle();
    assert.deepStrictEqual(sends(), [], 'the message is not sent');
    assert.strictEqual(ps.$('#input').value, msg, 'it stays in the box');
    assert(!hideOf(strip()), 'the strip shows');
    assert.strictEqual(strip().querySelector('.say').textContent, 'This looks like a password or key: 1 value in this message. It would go to the model and into the session record.');
    assert.deepStrictEqual([...strip().querySelectorAll('.acts button')].map((b) => b.textContent), ['Send anyway', 'Not a secret', 'Off for this repo', 'Edit', 'Why?']);
    // the list: the value in its line, with its rule; a message of one line has no line number
    assert.deepStrictEqual(rows().map(parts), [['', 'GitHub token', 'deploy with ', TOKEN, ' please', '']], 'one row: the value, what is around it, its rule');
    const i = ps.$('#input');
    assert.deepStrictEqual([i.selectionStart, i.selectionEnd], [msg.indexOf(TOKEN), msg.indexOf(TOKEN) + TOKEN.length], 'the match is selected in the box');

    // Why? names the rule and what it matches
    btn('Why?').click();
    const why = strip().querySelector('.why');
    assert(why && !why.hidden && /^GitHub token: /.test(why.textContent) && why.textContent.length > 'GitHub token: '.length, 'Why? gives the rule\'s name and description');
    assert.deepStrictEqual(sends(), [], 'and sends nothing');

    // Edit closes the strip and leaves the text for the user
    btn('Edit').click();
    assert(hideOf(strip()), 'Edit hides the strip');
    assert.strictEqual(ps.$('#input').value, msg); assert.deepStrictEqual(sends(), []);

    // Send anyway: sent unchanged; the same text again in this tab is not flagged
    enter(); await settle(); assert(!hideOf(strip()), 'flagged again before the user decides');
    btn('Send anyway').click(); await settle();
    assert.deepStrictEqual(sends(), [{ type: 'send', sid: 'a', text: msg }], 'Send anyway sends the text as it was');
    assert(hideOf(strip()), 'and the strip goes');
    assert.strictEqual(ps.out.filter((m) => m.type === 'secretAllow').length, 0, 'nothing is remembered for good');
    ps.out.length = 0;
    typeIn(msg); enter(); await settle();
    assert.deepStrictEqual(sends(), [{ type: 'send', sid: 'a', text: msg }], 'the same text is not flagged twice in a tab');
    assert(hideOf(strip()));
    ps.out.length = 0;

    // the other tab, a Codex tab, has not been told: it checks too
    ps.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A' }), tab({ id: 'b', kind: 'codex', title: 'B' })], active: 'b' });
    typeIn(msg); enter(); await settle();
    assert.deepStrictEqual(sends(), [], 'a Codex tab checks too, and its own Send anyway is its own');
    assert(!hideOf(strip()));

    // Not a secret: the SHA-256 of the value goes to the host, never the value, and the message is sent
    btn('Not a secret').click(); await settle();
    assert.deepStrictEqual(ps.out.filter((m) => m.type === 'secretAllow'), [{ type: 'secretAllow', hash: sha(TOKEN), rule: 'github-token', length: TOKEN.length }], 'the hash, in hex, with the rule and the length for the list to remove it from');
    assert(!JSON.stringify(ps.out.filter((m) => m.type === 'secretAllow')).includes(TOKEN), 'the value itself never leaves the page that way');
    assert.deepStrictEqual(sends(), [{ type: 'send', sid: 'b', text: msg }], 'and it is sent');
    const order = ps.out.map((m) => m.type).filter((t) => t === 'secretAllow' || t === 'send');
    assert.deepStrictEqual(order, ['secretAllow', 'send'], 'remembered first, then sent');
    ps.out.length = 0;

    // the host's list of allowed hashes: a value in it is not flagged, here or in a new text
    ps.host({ type: 'secretCheck', enabled: true, ignore: [], allowed: [sha(TOKEN)] });
    typeIn('again: ' + TOKEN); enter(); await settle();
    assert.deepStrictEqual(sends(), [{ type: 'send', sid: 'b', text: 'again: ' + TOKEN }], 'an allowed value goes straight through');
    ps.out.length = 0;
    const AWS = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('');
    typeIn(TOKEN + ' and ' + AWS); enter(); await settle();
    assert.deepStrictEqual(sends(), [], 'another value in the same text is still flagged');
    assert.deepStrictEqual(rows().map((r) => r.querySelector('.rule').textContent), ['AWS access key'], 'and listed with its rule; the allowed one is not');
    assert.deepStrictEqual([i.selectionStart, i.selectionEnd], [TOKEN.length + 5, TOKEN.length + 5 + AWS.length], 'the value that is not allowed is selected');
    btn('Edit').click();

    // the user's ignore list, from the host
    ps.host({ type: 'secretCheck', enabled: true, ignore: ['AKIA[A-Z0-9]{16}'], allowed: [sha(TOKEN)] });
    ps.out.length = 0; enter(); await settle();
    assert.deepStrictEqual(sends().length, 1, 'a value the ignore list matches in full is not flagged');
    ps.out.length = 0;

    // editing the text closes the strip: what it said was about other text
    typeIn('one more ' + AWS.replace('AKIA', 'ASIA')); enter(); await settle(); assert(!hideOf(strip()));
    typeIn('one more, edited'); assert(hideOf(strip()), 'typing closes the strip');
    ps.out.length = 0;

    // with agents.secretCheck.enabled off, the message goes at once
    ps.host({ type: 'secretCheck', enabled: false, ignore: [], allowed: [] });
    typeIn('fresh ' + ['ghu_', 'Z9y8X7w6V5u4T3s2R1q0', 'P9o8N7m6L5k4J3i2'].join('')); enter();
    assert.strictEqual(sends().length, 1, 'off: sent at once, with no wait');
    assert(hideOf(strip()));
    ps.out.length = 0;

    // each tab its own (its folder's setting, in perTab): off for tab a's folder, on for b; a tab not in perTab has the top
    const GHU = ['ghu_', 'A1b2C3d4E5f6G7h8I9j0', 'K1l2M3n4O5p6Q7r8'].join('');
    ps.host({ type: 'secretCheck', enabled: true, ignore: [], allowed: [], perTab: { a: { enabled: false, ignore: [] }, b: { enabled: true, ignore: [] } } });
    typeIn('in b: ' + GHU); enter(); await settle();
    assert.deepStrictEqual(sends(), [], 'tab b, its folder on: held'); assert(!hideOf(strip()));
    ps.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A' }), tab({ id: 'b', kind: 'codex', title: 'B' })], active: 'a' });
    assert(hideOf(strip()), 'the strip was about what is in b\'s box: it goes as a comes to the front');
    typeIn('in a: ' + GHU); enter(); await settle();
    assert.deepStrictEqual(sends(), [{ type: 'send', sid: 'a', text: 'in a: ' + GHU }], 'tab a, its folder off: sent at once');
    assert(hideOf(strip()));
    ps.out.length = 0;

    // Off for this repo: the host is asked to turn it off for the tab's folder, then the message is sent; the tab's next
    // message is not held while the host's word is on its way
    ps.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A' }), tab({ id: 'b', kind: 'codex', title: 'B' })], active: 'b' });
    typeIn('b again: ' + GHU); enter(); await settle();
    assert(!hideOf(strip()), 'held in b');
    btn('Off for this repo').click(); await settle();
    assert.deepStrictEqual(ps.out.filter((m) => m.type === 'secretFolderOff' || m.type === 'send'), [{ type: 'secretFolderOff', sid: 'b' }, { type: 'send', sid: 'b', text: 'b again: ' + GHU }], 'the switch for tab b\'s folder, then the message');
    assert(hideOf(strip()), 'and the strip goes');
    ps.out.length = 0;
    typeIn('b once more: ' + GHU); enter(); await settle();
    assert.deepStrictEqual(sends(), [{ type: 'send', sid: 'b', text: 'b once more: ' + GHU }], 'off for b at once');
    ps.w.close();
  }
  // ---- the strip lists what it found (note 212): in a long message, such as a handoff from another session, each value
  // is a row with its line, its rule and the text around it; a click selects it in the box, the next click its next place
  {
    const ps = page(ICONS); ps.out.length = 0;
    const settle = () => new Promise((r) => setTimeout(r, 20));
    ps.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A' })], active: 'a' });
    const input = ps.$('#input'), strip = () => ps.$('#secret');
    const typeIn = (text) => { input.value = text; input.dispatchEvent(new ps.w.Event('input', { bubbles: true })); };
    const enter = () => input.dispatchEvent(new ps.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const sends = () => ps.out.filter((m) => m.type === 'send');
    const btn = (label) => [...strip().querySelectorAll('.acts button')].find((b) => b.textContent === label);
    const rows = () => [...strip().querySelectorAll('.found .hit')];
    const more = () => strip().querySelector('.found .more');
    const parts = (r) => ['.ln', '.rule', '.before', 'mark', '.after', '.n'].map((s) => { const n = r.querySelector(s); return n ? n.textContent : null; });
    const sel = () => [input.selectionStart, input.selectionEnd];
    const sha = (s) => require('crypto').createHash('sha256').update(s).digest('hex');
    const hidden = () => strip().hidden;
    // eight values, one of them three times; built from pieces, as no key belongs in a source file whole
    const R = ['q7Xk2mP9', 'vR4tL8wN', '3sY6dH1j', 'B5cZ0fGa'].join('');
    const GH = ['ghp_', 'a1B2c3D4e5F6g7H8i9J0', 'k1L2m3N4o5P6q7R8'].join('');
    const LONG = ['AAMkADk4', 'ZjE1YzQ5', 'LTU0NGEt', 'NDdmNy1i', 'ZWE2LTQ0', 'NjQzOWYx', 'MGQ2OABG', 'q9'].join('');
    const AWS = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('');
    const SLACK = ['xoxb-', '123456789012', '-', '1234567890123', '-', 'AbCdEfGhIjKlMnOpQrStUvWx'].join('');
    const GOOGLE = ['AIza', 'SyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q'].join('');
    const KEY = ['-----BEGIN RSA ', 'PRIVATE KEY-----\n', 'MIIEowIBAAKCAQEAx4f9Zq1Lw8Rt3Vb7Nc2Hs6Kd0Pj5Ya\n', '-----END RSA ', 'PRIVATE KEY-----'].join('');
    const msg = ['# Handoff from the other session', 'chat: 19:' + R + '@thread.v2', 'export GITHUB_TOKEN=' + GH, 'message id: ' + LONG,
      'again the chat 19:' + R + '@thread.v2 and the key ' + AWS, 'slack: ' + SLACK, 'google: ' + GOOGLE + ' (browser key)',
      'db_password = "hunter2hunter2"', 'one more ' + R, KEY, 'end'].join('\n');
    typeIn(msg); enter(); await settle();
    assert.deepStrictEqual(sends(), [], 'held');
    assert.strictEqual(strip().querySelector('.say').textContent, 'This looks like a password or key: 8 values in this message. It would go to the model and into the session record.', 'how many: each value once');
    // five rows, in the order the values first appear; a long value is cut in the middle, and so is a long run before it
    assert.deepStrictEqual(rows().map(parts), [
      ['line 2', 'Random-looking string', 'chat: 19:', R, '@thread.v2', '×3'],
      ['line 3', 'GitHub token', 'export GITHUB_TOKEN=', GH, '', ''],
      ['line 4', 'Random-looking string', 'message id: ', ['AAMkADk4ZjE1YzQ5LTU0NGEt', '…', 'QzOWYxMGQ2OABGq9'].join(''), '', ''],
      ['line 5', 'AWS access key', '…a@thread.v2 and the key ', AWS, '', ''],
      ['line 6', 'Slack token', 'slack: ', ['xoxb-123456789012-123456', '…', 'IjKlMnOpQrStUvWx'].join(''), '', ''],
    ]);
    assert.strictEqual(more() && more().textContent, '3 more', 'the rest behind a button');
    // the first is chosen and selected; a click on its row goes to its next place, and round again
    const at1 = msg.indexOf(R), at2 = msg.indexOf(R, at1 + 1), at3 = msg.indexOf(R, at2 + 1);
    assert.deepStrictEqual([sel(), rows().map((r) => r.classList.contains('on'))], [[at1, at1 + R.length], [true, false, false, false, false]], 'the first value selected, its row marked');
    rows()[0].click(); assert.deepStrictEqual(sel(), [at2, at2 + R.length], 'its second place');
    rows()[0].click(); assert.deepStrictEqual(sel(), [at3, at3 + R.length], 'its third');
    rows()[0].click(); assert.deepStrictEqual(sel(), [at1, at1 + R.length], 'and back to the first');
    rows()[3].click();
    assert.deepStrictEqual([sel(), rows().map((r) => r.classList.contains('on'))], [[msg.indexOf(AWS), msg.indexOf(AWS) + AWS.length], [false, false, false, true, false]], 'another row: its value, and it is the one marked');
    // the rest: a value over several lines is shown on one
    more().click();
    assert.strictEqual(more(), null, 'the button goes');
    assert.deepStrictEqual(rows().slice(5).map(parts), [
      ['line 7', 'Google API key', 'google: ', GOOGLE, ' (browser key)', ''],
      ['line 8', 'Secret assignment', 'db_password = "', 'hunter2hunter2', '"', ''],
      ['line 10', 'Private key', '', ['-----BEGIN RSA ', 'PRIVATE K', '…', 'PRIVATE KEY-----'].join(''), '', ''],
    ]);
    rows()[7].click(); assert.deepStrictEqual(sel(), [msg.indexOf(KEY), msg.indexOf(KEY) + KEY.length], 'the private key, all of it');
    assert.deepStrictEqual([sends(), hidden()], [[], false], 'choosing rows sends nothing and keeps the strip');
    // Edit: the strip goes, and the value chosen last stays selected, for the user to change
    btn('Edit').click();
    assert.deepStrictEqual([hidden(), sel()], [true, [msg.indexOf(KEY), msg.indexOf(KEY) + KEY.length]]);
    // held again: the list starts over, folded
    enter(); await settle();
    assert.deepStrictEqual([hidden(), rows().length, more() && more().textContent, rows()[0].classList.contains('on'), sel()], [false, 5, '3 more', true, [at1, at1 + R.length]]);
    // Not a secret: each value once, as its hash with its rule and length, in the list's order; then the message, once
    btn('Not a secret').click(); await settle();
    assert.deepStrictEqual(ps.out.filter((m) => m.type === 'secretAllow'), [
      { type: 'secretAllow', hash: sha(R), rule: 'random', length: 32 },
      { type: 'secretAllow', hash: sha(GH), rule: 'github-token', length: 40 },
      { type: 'secretAllow', hash: sha(LONG), rule: 'random', length: 58 },
      { type: 'secretAllow', hash: sha(AWS), rule: 'aws-key', length: 20 },
      { type: 'secretAllow', hash: sha(SLACK), rule: 'slack-token', length: 56 },
      { type: 'secretAllow', hash: sha(GOOGLE), rule: 'google-key', length: 39 },
      { type: 'secretAllow', hash: sha('hunter2hunter2'), rule: 'assignment', length: 14 },
      { type: 'secretAllow', hash: sha(KEY), rule: 'private-key', length: 108 },
    ]);
    assert.deepStrictEqual(sends(), [{ type: 'send', sid: 'a', text: msg }]);
    ps.w.close();
  }

  // ---- the pinned prompt: the prompt whose answer is at the top of the transcript, while its own bubble is off screen
  {
    const pp = page(ICONS);
    pp.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A' })], active: 'a' });
    const pev = (e) => pp.host({ type: 'event', sid: 'a', ev: e });
    pev({ kind: 'user', text: 'first prompt' }); pev({ kind: 'text', text: 'answer one' });
    pev({ kind: 'user', text: 'line1\nline2\nline3\nline4\n' }); pev({ kind: 'text', text: 'answer two' });
    const log = pp.$('.pane:not([hidden]) .log'), strip = pp.$('.pane:not([hidden]) .pinned');
    assert(strip, 'each pane has a pinned-prompt strip');
    const css = pp.d.querySelector('style').textContent;
    // Over the transcript, not beside it: if showing it moved the transcript's top, a prompt just below the top would
    // cross it, hide the strip, cross back and show it again, every frame (two prompts flickering, Sean 2026-11-25)
    assert.match(css, /\.pinned\s*\{[^}]*position:\s*absolute;[^}]*top:\s*0;/, 'the pinned prompt lies over the transcript, so showing it moves nothing');
    // It reads as the user's own prompt because it looks like the bubble they sent, as Claude Code's pinned prompt does
    // (Sean, 2026-11-27: "still not quite obvious"): the bubble's tint, border and shape, on the right, at full size, and
    // the start of the prompt in whole lines, over a band that fades into the answer below
    const rule = (sel) => { const m = css.match(new RegExp('(?:^|\\s)' + sel.replace(/[.]/g, '\\.') + '\\s*\\{([^}]*)\\}')); return m ? m[1] : ''; };
    const bubble = rule('.user'), copy = rule('.pinned .text');
    for (const prop of ['background', 'border', 'border-radius', 'max-width', 'padding']) {
      const v = (r) => (r.match(new RegExp('(?:^|;)\\s*' + prop + ':\\s*([^;]+)')) || [])[1];
      assert(v(bubble) && v(copy) === v(bubble), `the pinned prompt has the bubble's ${prop}: ${v(copy)} vs ${v(bubble)}`);
    }
    assert.match(copy, /margin-left:\s*auto/, 'on the right, where the bubble is');
    assert.doesNotMatch(rule('.pinned'), /font-size/, 'at the size the prompt was sent at');
    assert.doesNotMatch(rule('.pinned'), /max-height/, 'no height cap that cuts a line in half');
    assert.match(copy, /-webkit-line-clamp:\s*3;/, 'at most three whole lines');
    assert.match(rule('.pinned'), /linear-gradient\(to bottom, var\(--page-bg\)[^,]*, transparent/, 'a band that fades into the answer below');
    assert.match(css, /body \{[^}]*--page-bg:\s*var\(--vscode-sideBar-background\)/, "in the sidebar the band is the sidebar's colour");
    assert.match(css, /body\.single \{[^}]*--page-bg:\s*var\(--vscode-editor-background\)/, "in an editor tab, the editor's");
    const said = () => strip.querySelector('.text').textContent;
    const [u1, u2] = pp.$$('.pane:not([hidden]) .msg.user');
    const at = (n, top, bottom) => { n.getBoundingClientRect = () => ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top }); };
    const frame = () => new Promise((r) => pp.w.requestAnimationFrame(() => r()));
    const scrolled = async () => { log.dispatchEvent(new pp.w.Event('scroll')); await frame(); await frame(); };
    at(log, 100, 600);
    at(u1, 150, 190); at(u2, 400, 440); await scrolled();
    assert.strictEqual(strip.hidden, true, 'no prompt above the top: no strip');
    at(u1, 20, 60); await scrolled();
    assert.deepStrictEqual([strip.hidden, said()], [false, 'first prompt'], "answer one at the top, its prompt scrolled off: pinned");
    const pinnedText = strip.querySelector('.text').firstChild;
    await scrolled(); await scrolled();
    assert.strictEqual(strip.querySelector('.text').firstChild, pinnedText, 'repeated updates do not replace an unchanged pinned prompt');
    at(u1, 60, 120); await scrolled();
    assert.strictEqual(strip.hidden, true, 'its bubble still partly on screen: not pinned twice');
    at(u1, -600, -560); at(u2, 40, 90); await scrolled();
    assert.deepStrictEqual([strip.hidden, said()], [false, 'line1\nline2\nline3\nline4'], 'a long prompt: from its start, the clamp shows what fits');
    let into = null; u2.scrollIntoView = (o) => { into = JSON.parse(JSON.stringify(o)); };
    strip.click();
    assert.deepStrictEqual(into, { block: 'start' }, 'a click goes to the prompt itself');
    pev({ kind: 'user', text: 'third' }); pev({ kind: 'text', text: 'answer three' });
    const u3 = pp.$$('.pane:not([hidden]) .msg.user')[2]; at(u3, -50, -10); at(u2, -300, -250); await frame(); await frame();
    assert.strictEqual(said(), 'third', 'kept up to date as the transcript grows, not only on scroll');
    pp.w.close();
  }
  // ---- tooltips are the page's own (Sean, 2026-11-28: in VS Code 1.148 on a Mac, Rename this session and Fork showed
  // none, where Linux showed the system's). The title moves aside while the pointer is on it, so the system's doesn't
  // show as well, and comes back once the pointer has gone
  {
    const tp = page(ICONS), tip = tp.$('#tip'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const FORK = 'Fork: open a copy of this session in a new tab; this one is left as it is';
    tp.host({ type: 'past', failed: [], sessions: [{ key: 'claude:c1', kind: 'claude', title: 'gate run', when: '2m', open: false, file: '/w/c1.jsonl' }] });
    const row = tp.$('#past .row'), rn = row.querySelector('.rename'), fk = row.querySelector('.fork');
    const mouse = (type, n, other) => n.dispatchEvent(new tp.w.MouseEvent(type, { bubbles: true, relatedTarget: other || null }));
    const move = (from, to) => { if (from) mouse('mouseout', from, to); mouse('mouseover', to, from); };
    assert(tip && tip.hidden && tip.getAttribute('role') === 'tooltip', 'one tooltip of its own, hidden');
    move(null, rn);
    assert.deepStrictEqual([rn.hasAttribute('title'), tip.hidden], [false, true], 'the pointer on Rename: its title moves aside, and the tooltip waits');
    await wait(650);
    assert.deepStrictEqual([tip.hidden, tip.textContent], [false, 'Rename this session'], 'then shows it');
    move(rn, fk);
    assert.deepStrictEqual([tip.hidden, tip.textContent, rn.title, fk.hasAttribute('title')], [false, FORK, 'Rename this session', false], 'straight on to Fork: its tooltip at once, and Rename has its title back');
    move(fk, row);
    assert.deepStrictEqual([tip.hidden, tip.textContent, fk.title, row.hasAttribute('title')], [false, 'gate run\n/w/c1.jsonl', FORK, false], 'off the button onto its row: the row\'s, on two lines');
    mouse('mousedown', row);
    assert.deepStrictEqual([tip.hidden, row.hasAttribute('title')], [true, false], 'a click hides it, and the title stays aside, so the system\'s doesn\'t show up instead');
    move(row, tp.d.body);
    assert.deepStrictEqual([tip.hidden, row.title], [true, 'gate run\n/w/c1.jsonl'], 'the pointer gone: hidden, and the title back');
    await wait(400); move(null, rn); rn.title = 'Rename this session now'; await wait(650);
    assert.deepStrictEqual([tip.hidden, tip.textContent, rn.hasAttribute('title')], [false, 'Rename this session now', false], 'a title the page changes while the pointer is on it: the new one shows, and it stays aside');
    move(rn, tp.d.body);
    assert.strictEqual(rn.title, 'Rename this session now');
    tp.w.close();
  }

  // ---- a prompt waiting on the user is docked above the message box, where output that follows cannot carry it off
  // (Sean, 2026-11-28: "if there are other agents running, the question just flows up away")
  {
    const pd = page(ICONS);
    const T = (o) => pd.host({ type: 'tabs', tabs: [tab(Object.assign({ id: 'a', kind: 'claude', title: 'A' }, o))], active: 'a' });
    const e = (x) => pd.host({ type: 'event', sid: 'a', ev: x });
    T({ busy: true, busySince: Date.now() });
    const pane = pd.$$('.pane')[0], log = pane.querySelector('.log'), dock = pane.querySelector('.dock');
    const inDock = () => [...dock.children].map((n) => n.className);
    pd.$('#input').focus();
    e({ kind: 'text', text: 'before' });
    e({ kind: 'permission', id: 'p1', tool: 'Bash', input: { command: 'ls' }, hasSuggestions: false });
    assert.deepStrictEqual([dock.hidden, inDock()], [false, ['msg perm']], 'the prompt is in the dock');
    assert.strictEqual(log.querySelectorAll('.perm').length, 0, 'not in the transcript');
    const held = log.querySelector('.msg.waiting');
    assert.ok(held && held.textContent.includes('Waiting for your answer'), 'its place in the transcript says it waits');
    assert.strictEqual(pd.d.activeElement, pd.$('#input'), 'it does not take the keyboard from the message box');
    // its buttons stay in view however long it is (Sean, 2026-12-22: "when the message in question is long, we do not see
    // the buttons"): the row is held at the dock's bottom edge as the card scrolls behind it. jsdom lays nothing out, so
    // what holds it is read from the styles: the row, straight in the card, sticky and opaque, and no box between that scrolls
    {
      const sheet = [...pd.d.querySelectorAll('style')].map((x) => x.textContent).join('\n'), rule = (sel) => (sheet.split('\n').find((l) => l.trim().startsWith(sel + ' {')) || '');
      const row = dock.querySelector('.perm > .btns');
      assert.ok(row && row === row.parentNode.lastElementChild, 'the last thing in the card');
      assert.match(rule('.dock > .msg > .btns'), /position: sticky; bottom: 0;.*background: var\(--page-bg\)/);
      assert.match(rule('.dock > .perm > .btns'), /background: linear-gradient\(.*warningBackground.*\), var\(--page-bg\)/, "the card's own colour, over the page's");
      assert.match(rule('.dock'), /overflow-y: auto;.*scroll-padding-bottom: \d+px/, 'a choice reached by Tab is not left behind the row');
      assert.ok(!/overflow/.test(rule('.perm') + rule('.ask') + rule('.msg')), 'the card itself does not scroll');
    }
    // a sub-agent's output keeps coming: it goes into the transcript, and the prompt stays where it is
    for (let i = 0; i < 5; i++) e({ kind: 'text', text: 'sub-agent says ' + i });
    e({ kind: 'question', id: 'q1', questions: [{ question: 'Which?', options: [{ label: 'A' }, { label: 'B' }], multiSelect: false }] });
    assert.deepStrictEqual(inDock(), ['msg perm', 'msg ask'], 'several wait together, oldest first');
    assert.ok(dock.querySelector('.ask > .btns:last-child'), "a question's buttons are held the same way");
    assert.strictEqual(log.lastElementChild.className, 'msg status waiting');
    // answered, it goes back to its own place in the transcript, settled
    dock.querySelector('.perm button').click();
    assert.deepStrictEqual(inDock(), ['msg ask']);
    const back = log.querySelector('.msg.status:not(.waiting)');
    assert.strictEqual(back.previousElementSibling.textContent, 'before', 'where it was asked, not at the end');
    assert.strictEqual(log.querySelectorAll('.waiting').length, 1, 'its placeholder is gone');
    dock.querySelector('.ask .opt').click(); dock.querySelector('.ask .btns .primary').click();
    assert.deepStrictEqual([dock.hidden, inDock()], [true, []], 'nothing waits: the dock is gone');
    assert.strictEqual(log.querySelectorAll('.waiting').length, 0);
    assert.strictEqual(log.querySelectorAll('.ask.done').length, 1);
    // a prompt left unanswered when its turn ends stays docked: it still waits on the user, as a sub-agent's card does
    // once the turn that started the sub-agent is over (Sean, 2026-12-22: "maybe it went too far long ago, i cannot
    // find the question anymore"). It leaves the dock once it is answered, or once Claude Code no longer waits for it
    e({ kind: 'permission', id: 'p2', tool: 'Bash', input: { command: 'rm x' }, hasSuggestions: false });
    T({ busy: false });
    assert.deepStrictEqual([dock.hidden, inDock(), log.querySelectorAll('.waiting').length], [false, ['msg perm'], 1], 'the turn over, it waits in the dock');
    T({ busy: true, busySince: Date.now() }); e({ kind: 'text', text: 'the next turn' }); T({ busy: false });
    assert.deepStrictEqual(inDock(), ['msg perm'], 'however many turns end meanwhile');
    [...dock.querySelectorAll('.perm button')].pop().click();   // Deny
    assert.deepStrictEqual([dock.hidden, log.querySelectorAll('.waiting').length], [true, 0], 'answered, it leaves the dock');
    const denied = [...log.children].find((n) => n.textContent === 'Bash: deny');
    assert.strictEqual(denied && denied.nextElementSibling.textContent, 'the next turn', 'back in its place, before what came after it');
    // one nothing waits for any more (taken back: a Stop, its process gone, the tab restarted) leaves it too, said so
    T({ busy: true, busySince: Date.now() });
    e({ kind: 'permission', id: 'p3', tool: 'Bash', input: { command: 'pwd' }, hasSuggestions: false });
    T({ busy: false });
    e({ kind: 'taken_back', id: 'p3' });
    assert.deepStrictEqual([dock.hidden, log.lastElementChild.textContent], [true, 'Bash: taken back']);
    // the line at the transcript's foot says a turn waits on the user while a card in the dock does: the turn's own, or
    // one an earlier turn left there
    const what = pane.querySelector('.work .what');
    T({ busy: true, busySince: Date.now() });
    e({ kind: 'permission', id: 'p4', tool: 'Bash', input: { command: 'ls' }, hasSuggestions: false });
    T({ busy: false }); T({ busy: true, busySince: Date.now() }); e({ kind: 'text', text: 'and on' });
    assert.strictEqual(what.textContent, 'Waiting for your answer', "an earlier turn's card waits: said in this one");
    e({ kind: 'question', id: 'q5', questions: [{ question: 'Which?', options: [{ label: 'A' }], multiSelect: false }] });
    dock.querySelector('.perm button').click();
    assert.strictEqual(what.textContent, 'Waiting for your answer', "that one answered, this turn's question still waits");
    dock.querySelector('.ask .opt').click(); dock.querySelector('.ask .btns .primary').click();
    assert.strictEqual(what.textContent, 'Working…', 'nothing waits');
    T({ busy: false });
    // as does a question Codex asked without waiting, which nothing takes back: it waits for an answer, or Dismiss
    T({ busy: true, busySince: Date.now() });
    e({ kind: 'question', id: 'cq', async: true, questions: [{ question: 'Q?', options: [] }] });
    T({ busy: false });
    assert.deepStrictEqual(inDock(), ['msg ask']);
    // a card behind it in the dock that does hold its agent up: the line waits on that one
    T({ busy: true, busySince: Date.now() });
    e({ kind: 'permission', id: 'p6', tool: 'Bash', input: { command: 'ls' }, hasSuggestions: false });
    assert.deepStrictEqual([inDock(), what.textContent], [['msg ask', 'msg perm'], 'Waiting for your answer']);
    T({ busy: false });
    // a cleared transcript leaves nothing docked
    e({ kind: 'clear' });
    assert.deepStrictEqual([dock.hidden, inDock()], [true, []]);
    pd.w.close();
  }

  // ---- a docked prompt leaves the transcript where the reader is: the card shows in the dock wherever it is scrolled
  // (Sean, 2026-12-20: "atm, when shown the question answer dialog, the chat window still flows to the end. we fixed
  // this in the past")
  {
    const ps = page(ICONS);
    ps.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A', busy: true, busySince: Date.now() })], active: 'a' });
    const e = (x) => ps.host({ type: 'event', sid: 'a', ev: x });
    const pane = ps.$$('.pane')[0], log = pane.querySelector('.log'), dock = pane.querySelector('.dock');
    const jump = pane.querySelector('.jump');
    let height = 1000;
    Object.defineProperty(log, 'scrollHeight', { get: () => height }); Object.defineProperty(log, 'clientHeight', { get: () => 200 });
    const at = () => { ps.frame(); return log.scrollTop; };   // where it is, once drawn
    const userScrolls = (to) => { ps.frame(); log.scrollTop = to; log.dispatchEvent(new ps.w.Event('scroll')); };
    const seen = () => (jump.hidden ? 'hidden' : jump.classList.contains('news') ? 'dot' : 'shown');
    const ask = (id, q) => ({ kind: 'question', id, questions: [{ question: q, options: [{ label: 'A' }, { label: 'B' }], multiSelect: false }] });
    const perm = (id, command) => ({ kind: 'permission', id, tool: 'Bash', input: { command }, hasSuggestions: false });
    for (let i = 0; i < 5; i++) e({ kind: 'text', text: 'past ' + i });
    userScrolls(300);   // reading up the transcript
    height = 1100; e(ask('q1', 'Which?'));
    assert.deepStrictEqual([at(), dock.hidden, dock.children.length], [300, false, 1],
      'a question: the reader stays where they are, and the card shows in the dock');
    assert.strictEqual(seen(), 'dot', 'its line in the transcript is new below');
    height = 1200; e({ kind: 'text', text: 'a sub-agent writes on' });
    assert.strictEqual(at(), 300, 'what follows does not carry the reader off');
    height = 1300; e(perm('p1', 'ls'));
    assert.deepStrictEqual([at(), dock.children.length], [300, 2], 'nor does a permission card');
    // at its end, the transcript keeps to its end as a card comes, as with any output
    jump.click(); assert.strictEqual(at(), 1300);
    height = 1400; e(ask('q2', 'And?'));
    assert.deepStrictEqual([at(), seen()], [1400, 'hidden'], 'a question at the end: followed');
    height = 1500; e(perm('p2', 'pwd'));
    assert.deepStrictEqual([at(), seen()], [1500, 'hidden'], 'a permission card at the end: followed');
    ps.w.close();
  }

  // ---- VS Code's fonts give all of a transcript another height as they change, with no event to say so. One that keeps to
  // its end is taken there again, in a tab behind another too, and a reader up in it is left where he is
  {
    const pf = page(ICONS); pf.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A' }), tab({ id: 'b', kind: 'codex', title: 'B' })], active: 'a' });
    let height = 1000; const logs = pf.$$('.log'), at = () => logs.map((x) => x.scrollTop);
    for (const x of logs) { Object.defineProperty(x, 'scrollHeight', { get: () => height }); Object.defineProperty(x, 'clientHeight', { get: () => 200 }); }
    const font = async (name) => { pf.d.documentElement.style.setProperty('--vscode-editor-font-family', name); await new Promise((r) => setTimeout(r)); pf.frame(); };
    for (const sid of ['a', 'b']) pf.host({ type: 'event', sid, ev: { kind: 'text', text: 'said' } });
    pf.frame(); assert.deepStrictEqual(at(), [1000, 1000]);
    height = 1200; await font('Serif'); assert.deepStrictEqual(at(), [1200, 1200]);
    logs[0].scrollTop = 300; logs[0].dispatchEvent(new pf.w.Event('scroll')); height = 1400; await font('Sans'); assert.deepStrictEqual(at(), [300, 1400]);
    pf.w.close();
  }

  // ---- at its end, the transcript goes on following what comes after a docked card, as with any output; a note with
  // buttons isn't docked, and still takes a reader scrolled up to the end, where it shows (the rules beside the one above)
  {
    const ps = page(ICONS);
    ps.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A', busy: true, busySince: Date.now() })], active: 'a' });
    const e = (x) => ps.host({ type: 'event', sid: 'a', ev: x });
    const log = ps.$$('.pane')[0].querySelector('.log');
    let height = 1000;
    Object.defineProperty(log, 'scrollHeight', { get: () => height }); Object.defineProperty(log, 'clientHeight', { get: () => 200 });
    const at = () => { ps.frame(); return log.scrollTop; };   // where it is, once drawn
    const userScrolls = (to) => { ps.frame(); log.scrollTop = to; log.dispatchEvent(new ps.w.Event('scroll')); };
    for (let i = 0; i < 5; i++) e({ kind: 'text', text: 'past ' + i });
    assert.strictEqual(at(), 1000, 'at the end');
    // each step grows the transcript by more than the end's slack (40 px): only a transcript that keeps to its end is
    // at it afterwards. A card's handler can't stop that by itself: the pin after every event finds the end still in
    // view and keeps to it again, so these steps check the rule, not a card's code
    height = 1100; e({ kind: 'question', id: 'q1', questions: [{ question: 'Which?', options: [{ label: 'A' }, { label: 'B' }], multiSelect: false }] });
    height = 1400; e({ kind: 'text', text: 'a sub-agent writes on' });
    assert.strictEqual(at(), 1400, 'after a question at the end, what follows is followed');
    height = 1500; e({ kind: 'permission', id: 'p1', tool: 'Bash', input: { command: 'ls' }, hasSuggestions: false });
    height = 1800; e({ kind: 'text', text: 'and on' });
    assert.strictEqual(at(), 1800, 'after a permission card at the end, what follows is followed');
    userScrolls(300);   // reading up the transcript
    height = 1900; e({ kind: 'note', text: 'something to act on.', actions: [{ id: 'x', label: 'Do It' }] });
    assert.strictEqual(at(), 1900, 'a note with buttons takes the transcript to its end');
    ps.w.close();
  }

  // ---- the topic changed where it is (Sean, 2026-12-07: "atm, when clicking the current topic, it uses the vscodes' top
  // entry box, to edit, can we do in-place or above the topic?"): a click on it, at the transcript's end or on the working
  // line, turns its words into a box with them in it, chosen. Enter saves, Escape leaves it as it was, a click elsewhere
  // saves, as a rename in the Explorer does; the host hears only what is saved. While the box is open the page goes on
  // around it without drawing it again ("but won't it flicker as the line itself constantly changes?")
  {
    const pz = page(ICONS); pz.out.length = 0;
    const T = (a) => pz.host({ type: 'tabs', tabs: [tab(Object.assign({ id: 'a', kind: 'claude', title: 'A' }, a))], active: 'a' });
    const e = (x) => pz.host({ type: 'event', sid: 'a', ev: x });
    const press = (n, k) => n.dispatchEvent(new pz.w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    const tick = () => new Promise((r) => setTimeout(r, 5));
    const done = (ms) => ({ kind: 'result', ok: true, duration_ms: ms, usage: { input: 6, cache_read: 2000, output: 50 } });
    T({});
    const log = pz.$$('.pane')[0].querySelector('.log'), work = pz.$$('.pane')[0].querySelector('.work');
    const line = work.querySelector('.topic'), what = work.querySelector('.what'), took = work.querySelector('.for');
    const box = () => pz.d.querySelector('.topic input'), focused = () => !!box() && pz.d.activeElement === box();
    const ends = () => [...log.querySelectorAll('.topic')].map((n) => [n.parentNode.className, n.textContent]);

    // at the end, on a line of its own: in its place, the topic in it, chosen; nothing asked of the host
    e({ kind: 'user', text: 'just the link' }); e({ kind: 'text', text: 'I posted the bare link.' }); T({ topic: 'vault login link' }); e({ kind: 'busy', busy: false });
    log.querySelector('.topic').click();
    assert.deepStrictEqual(pz.out, [], 'nothing asked of the host');
    assert.deepStrictEqual([box().parentNode.parentNode.className, box().value, box().selectionStart, box().selectionEnd, focused(), box().maxLength], ['msg topicline', 'vault login link', 0, 16, true, 80]);
    assert(/Enter saves/.test(box().title) && /Escape/.test(box().title) && /empty clears it/.test(box().title), box().title);
    box().value = 'vault'; box().click();
    assert.deepStrictEqual([pz.d.querySelectorAll('.topic input').length, box().value, focused()], [1, 'vault', true], 'a click in it is its own');
    box().value = 'vault login link';
    // Enter saves it, its spaces made single: the words in their place again at once, the new ones, and the keyboard back
    // in the message box
    box().value = '  vault login   links '; press(box(), 'Enter');
    assert.deepStrictEqual(pz.out, [{ type: 'setTopic', sid: 'a', topic: 'vault login links' }]);
    assert.deepStrictEqual([box(), ends(), pz.d.activeElement === pz.$('#input')], [null, [['msg topicline', 'vault login links']], true]);
    T({ topic: 'vault login links' });
    // Escape: as it was, nothing said; Enter with nothing changed: the same
    log.querySelector('.topic').click(); box().value = 'something else'; press(box(), 'Escape');
    assert.deepStrictEqual([pz.out.length, box(), ends(), pz.d.activeElement === pz.$('#input')], [1, null, [['msg topicline', 'vault login links']], true]);
    log.querySelector('.topic').click(); press(box(), 'Enter');
    assert.deepStrictEqual([pz.out.length, box()], [1, null]);
    // nothing in it clears the topic, for the next message to name
    log.querySelector('.topic').click(); box().value = '   '; press(box(), 'Enter');
    assert.deepStrictEqual([pz.out.pop(), ends(), log.querySelector('.topicline')], [{ type: 'setTopic', sid: 'a', topic: '' }, [], null]);
    // a click elsewhere saves it, the focus left where it went
    T({ topic: 'vault login link' });
    log.querySelector('.topic').click(); box().value = 'vault login'; pz.$('#t-model').focus(); await tick();
    assert.deepStrictEqual([pz.out.pop(), box(), ends(), pz.d.activeElement === pz.$('#t-model')], [{ type: 'setTopic', sid: 'a', topic: 'vault login' }, null, [['msg topicline', 'vault login']], true]);
    // so does the page losing the focus (a click in the editor, another window), the box still the page's own focus
    T({ topic: 'vault login link' });
    log.querySelector('.topic').click(); box().value = 'vault'; pz.d.hasFocus = () => false; box().dispatchEvent(new pz.w.FocusEvent('blur')); await tick();
    delete pz.d.hasFocus;
    assert.deepStrictEqual([pz.out.pop(), box()], [{ type: 'setTopic', sid: 'a', topic: 'vault' }, null]);
    T({ topic: 'vault login link' });

    // in a turn's summary line: first in it, the line's dot after it
    e({ kind: 'user', text: 'and the redirect' }); T({ busy: true, busySince: Date.now(), topic: 'vault login link' }); e({ kind: 'text', text: 'Done.' }); e(done(4000));
    T({ topic: 'vault login link' }); e({ kind: 'busy', busy: false });
    log.querySelector('.result .topic').click();
    assert.deepStrictEqual([box().parentNode.parentNode.className, box().nextSibling.textContent, focused()], ['msg result', ' · ', true]);
    press(box(), 'Escape');
    assert.deepStrictEqual(ends(), [['msg result', 'vault login link · ']]);

    // on the working line: in its place, between what the tab is doing and the time
    T({ busy: true, busySince: Date.now() - 5000, topic: 'vault login link' }); e({ kind: 'user', text: 'now the logout' }); e({ kind: 'tool_start', name: 'Bash' });
    line.click();
    const b = box();
    assert.deepStrictEqual([b.parentNode === line, b.value, focused(), what.textContent, took.textContent], [true, 'vault login link', true, 'Running Bash…', '5s']);
    assert.deepStrictEqual([...work.children].map((n) => n.className), ['sp', 'wi', 'what', 'topic editing', 'for']);
    b.value = 'vault logout'; b.setSelectionRange(6, 6);
    // the line goes on, drawn again every second: the box is not drawn again, nothing in it touched, with what is typed
    // and where; a topic Haiku names meanwhile doesn't replace it; the words before it wait, the time after it goes on
    const seen = new pz.w.MutationObserver(() => {});
    seen.observe(line, { childList: true, subtree: true, characterData: true, attributes: true }); seen.observe(what, { childList: true, subtree: true, characterData: true });
    e({ kind: 'tool_start', name: 'Read' }); e({ kind: 'delta', text: 'Look' }); e({ kind: 'permission', id: 'p1', tool: 'Bash', input: {} });
    T({ busy: true, busySince: Date.now() - 65000, topic: 'acme logout flow' });
    assert.deepStrictEqual(seen.takeRecords().map((r) => r.type + ' ' + r.target.nodeName), [], 'nothing of the box, or of the words before it, drawn');
    assert.deepStrictEqual([box() === b, b.value, b.selectionStart, focused(), what.textContent, took.textContent, work.className], [true, 'vault logout', 6, true, 'Running Bash…', '1m 05s', 'work ask']);
    pz.$$('.pane')[0].querySelector('.perm button').click(); pz.out.length = 0;
    // the turn over while it is open: the box goes with the topic to the end, in the summary line, as it was, the
    // keyboard still in it
    e({ kind: 'text', text: 'Logged out.' }); e(done(66000)); T({ topic: 'acme logout flow' }); e({ kind: 'busy', busy: false });
    assert.deepStrictEqual([box() === b, b.parentNode.parentNode.className, b.nextSibling.textContent, b.value, b.selectionStart, focused(), work.hidden], [true, 'msg result', ' · ', 'vault logout', 6, true, true]);
    // a turn starting: not under the message just shown, where it is till the turn takes it, then up to the working line,
    // which says what the new turn does
    e({ kind: 'user', text: 'and the login page' });
    assert.deepStrictEqual([b.parentNode.parentNode.className, focused()], ['msg result', true], 'where it was');
    T({ busy: true, busySince: Date.now(), topic: 'acme logout flow' }); e({ kind: 'busy', busy: true });
    assert.deepStrictEqual([box() === b, b.parentNode === line, line.hidden, b.value, b.selectionStart, focused(), ends(), what.textContent], [true, true, false, 'vault logout', 6, true, [], 'Working…']);
    // closed: the words before it catch up, and the topic is the host's, Haiku's here
    e({ kind: 'tool_start', name: 'Grep' }); assert.strictEqual(what.textContent, 'Working…');
    press(b, 'Escape');
    assert.deepStrictEqual([box(), what.textContent, line.textContent, line.className, pz.out], [null, 'Running Grep…', 'acme logout flow', 'topic', []]);

    // the transcript given again while it is open (a replay): the box back at the end with it, as it was. A blur the page
    // causes, which Chrome may send for a box taken out or moved, saves nothing
    T({ topic: 'acme logout flow' }); e({ kind: 'busy', busy: false });
    log.querySelector('.topic').click(); const c = box(); c.value = 'acme'; c.setSelectionRange(2, 2);
    e({ kind: 'clear' });
    c.dispatchEvent(new pz.w.FocusEvent('blur')); await tick();
    e({ kind: 'user', text: 'and the login page' }); e({ kind: 'text', text: 'Done.' }); e(done(1000)); e({ kind: 'busy', busy: false }); e({ kind: 'status', text: 'ready' });
    assert.deepStrictEqual([pz.out, box() === c, c.parentNode.parentNode.className, c.value, c.selectionStart, focused()], [[], true, 'msg result', 'acme', 2, true]);
    c.dispatchEvent(new pz.w.FocusEvent('blur')); await tick();
    assert.deepStrictEqual([pz.out, box() === c], [[], true], 'moved, and focused again: still open');
    press(c, 'Enter');
    assert.deepStrictEqual([pz.out, ends()], [[{ type: 'setTopic', sid: 'a', topic: 'acme' }], [['msg result', 'acme · ']]]);
    pz.out.length = 0; T({ topic: 'acme' });

    // a press on the dot beside it, or the space between, keeps the keyboard in the box: no blur, so nothing saved and
    // no new box over what is typed; a press in the box is the box's own
    const down = (n) => { const ev = new pz.w.MouseEvent('mousedown', { bubbles: true, cancelable: true }); n.dispatchEvent(ev); return ev.defaultPrevented; };
    log.querySelector('.topic').click();
    assert.deepStrictEqual([down(box().nextSibling), down(box().parentNode), down(box())], [true, true, false], 'in the summary line: its dot, the space, the box');
    T({ busy: true, busySince: Date.now(), topic: 'acme' });
    assert.deepStrictEqual([box().parentNode === line, down(line), down(box()), down(what)], [true, true, false, false], 'on the working line: the dot before it; not the words before it');
    press(box(), 'Escape');
    assert.strictEqual(down(line), false, 'closed: a press on the topic is a press');

    // a topic longer than the box takes (Haiku's, under a rule of many words): what is changed is saved, cut after its
    // last whole word within 80 characters; as it was, nothing
    const long = 'release notes for the panel changes and the login redirect fix and the budget reader rework';
    T({ busy: true, busySince: Date.now(), topic: long });
    line.click(); press(box(), 'Enter');
    assert.deepStrictEqual([pz.out, box()], [[], null], 'as it was: nothing');
    line.click(); box().value = long.replace(/ rework$/, ''); press(box(), 'Enter');
    assert.deepStrictEqual(pz.out, [{ type: 'setTopic', sid: 'a', topic: 'release notes for the panel changes and the login redirect fix and the budget' }], 'its last word taken off: saved, cut');
    pz.out.length = 0; T({ topic: 'acme' });

    // a right-click in it: VS Code's menu over the page (Cut, Copy, Paste) takes the focus out of it; the box waits for the
    // focus to come back, for the paste, and closes only when it hasn't come back to it a second later
    const seconds = [], { setTimeout: later } = pz.w, second = () => { for (const f of seconds.splice(0)) f(); }; pz.w.setTimeout = (f, ms, ...a) => ms === 1000 ? seconds.push(f) : later(f, ms, ...a);
    log.querySelector('.topic').click(); const m = box();
    m.dispatchEvent(new pz.w.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    pz.d.hasFocus = () => false; m.dispatchEvent(new pz.w.FocusEvent('blur')); await tick();
    assert.deepStrictEqual([pz.out, box() === m], [[], true], 'the menu open: still open');
    delete pz.d.hasFocus; pz.w.dispatchEvent(new pz.w.FocusEvent('focus')); await tick(); second();
    assert.deepStrictEqual([pz.out, box() === m, focused()], [[{ type: 'frame', focused: 1 }], true, true], 'the menu closed, the focus back in it: still open');
    m.value = 'acme pasted'; press(m, 'Enter');
    assert.deepStrictEqual(pz.out.pop(), { type: 'setTopic', sid: 'a', topic: 'acme pasted' });
    T({ topic: 'acme pasted' });
    log.querySelector('.topic').click(); const m2 = box(); m2.value = 'acme menu';
    m2.dispatchEvent(new pz.w.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    pz.d.hasFocus = () => false; m2.dispatchEvent(new pz.w.FocusEvent('blur')); await tick();
    delete pz.d.hasFocus; pz.w.dispatchEvent(new pz.w.FocusEvent('focus')); pz.$('#t-model').focus(); await tick();
    assert.deepStrictEqual([pz.out.pop(), box()], [{ type: 'setTopic', sid: 'a', topic: 'acme menu' }, null], 'the focus back elsewhere: saved');
    T({ topic: 'acme menu' });
    // the focus back in the page but not in the box, with no blur from it (Chrome gives none to a box that never had the
    // focus back): saved, as the page has it again
    log.querySelector('.topic').click(); const m4 = box(); m4.value = 'acme back';
    m4.dispatchEvent(new pz.w.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    pz.d.hasFocus = () => false; m4.dispatchEvent(new pz.w.FocusEvent('blur')); await tick(); delete pz.d.hasFocus;
    Object.defineProperty(pz.d, 'activeElement', { configurable: true, get: () => pz.d.body });
    pz.w.dispatchEvent(new pz.w.FocusEvent('focus')); await tick(); second(); delete pz.d.activeElement;
    assert.deepStrictEqual([pz.out.pop(), box()], [{ type: 'setTopic', sid: 'a', topic: 'acme back' }, null]);
    T({ topic: 'acme back' });
    // a window left without a menu still saves it, after a right-click typed past, or keys pressed past
    log.querySelector('.topic').click(); const m3 = box();
    m3.dispatchEvent(new pz.w.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    m3.value = 'acme menus'; m3.dispatchEvent(new pz.w.Event('input', { bubbles: true }));
    pz.d.hasFocus = () => false; m3.dispatchEvent(new pz.w.FocusEvent('blur')); await tick(); delete pz.d.hasFocus;
    assert.deepStrictEqual([pz.out.pop(), box()], [{ type: 'setTopic', sid: 'a', topic: 'acme menus' }, null]);
    T({ topic: 'acme menus' });
    log.querySelector('.topic').click(); const m5 = box(); m5.value = 'acme keys';
    m5.dispatchEvent(new pz.w.MouseEvent('contextmenu', { bubbles: true, cancelable: true })); press(m5, 'ArrowLeft');
    pz.d.hasFocus = () => false; m5.dispatchEvent(new pz.w.FocusEvent('blur')); await tick(); delete pz.d.hasFocus;
    assert.deepStrictEqual([pz.out.pop(), box()], [{ type: 'setTopic', sid: 'a', topic: 'acme keys' }, null]);
    T({ topic: 'acme keys' });

    // text for the message box while the box is open (dictation, another extension's prompt, a Teams Ask, a fill): it
    // goes in the message box, and the keyboard stays where the user is typing, at an Ask with no text too
    pz.$('#input').value = '';
    log.querySelector('.topic').click(); const k = box(); k.value = 'acme half';
    for (const ev of [{ kind: 'insert', text: 'dictated' }, { kind: 'append', text: 'from elsewhere' }, { kind: 'line', text: 'Ask: a line' }, { kind: 'caret' }]) e(ev);
    assert.deepStrictEqual([box() === k, focused(), pz.out.splice(0).filter((x) => x.type !== 'frame'), pz.$('#input').value], [true, true, [], 'dictated from elsewhere\nAsk: a line']);
    e({ kind: 'fill', text: 'filled' });
    assert.deepStrictEqual([box() === k, focused(), pz.$('#input').value], [true, true, 'filled']);
    press(k, 'Escape');
    assert.deepStrictEqual([pz.d.activeElement === pz.$('#input'), pz.out], [true, []], 'closed: the keyboard in the message box, with what came');

    // in the input's colours, its line's height kept, and no wider than its place; on the working line, in a narrow pane,
    // the words before it give way first, then the box, to a few words
    const css = pz.d.querySelector('style').textContent;
    assert(/\.topic input \{[^}]*var\(--vscode-input-background\)[^}]*\}/.test(css) && /\.topic input \{[^}]*cursor: text/.test(css), 'the box in the input\'s colours');
    assert(/\.topic input \{[^}]*margin: -1px 0[^}]*max-width: 100%/.test(css), 'its line\'s height, and its place\'s width');
    assert(/\.work \.topic\.editing \{[^}]*min-width: 5em[^}]*overflow: visible/.test(css) && /\.work:has\(> \.topic\.editing\) > \.what \{[^}]*flex-shrink: 1000/.test(css));
    assert(/\.work \.topic\.editing \{[^}]*display: flex[^}]*gap: /.test(css) && /\.work \.topic\.editing input \{[^}]*min-width: 0/.test(css), 'the dot before it counted in its place');
    pz.w.close();
  }
  // ---- queued messages keep to the transcript's end, as Claude Code's own panel keeps them (Sean, 2026-12-20: "when there
  // are many queued messages, we do not have a better way instead of scrolling up?"): what the turn goes on to say is
  // drawn above them, so they stay in view just over the box; a ✎ takes one back into the box, words and all
  {
    const pq = page(ICONS); pq.out.length = 0;
    const two = (active) => pq.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'A', topic: 'the topic' }), tab({ id: 'b', kind: 'codex', title: 'B' })], active });
    two('a');
    const e = (sid, ev) => pq.host({ type: 'event', sid, ev });
    const pane = pq.$$('.pane')[0], paneB = pq.$$('.pane')[1];
    // the transcript in order: a sent message by its words (Q: still queued), a turn's line as 'line', the rest by their text
    const order = (pn = pane) => [...pn.querySelectorAll('.log > .msg')].map((m) => m.classList.contains('user') ? (m.classList.contains('queued') ? 'Q:' : 'U:') + m.promptText : m.classList.contains('result') ? 'line' : m.textContent);
    e('a', { kind: 'user', text: 'first' }); e('a', { kind: 'text', text: 'working on it' });
    e('a', { kind: 'user', text: 'then this', queued: true, qid: 'q-1' });
    e('a', { kind: 'user', text: 'and this', queued: true, qid: 'q-2' });
    e('a', { kind: 'delta', text: 'more ' }); e('a', { kind: 'delta', text: 'output' });
    assert.deepStrictEqual(order(), ['U:first', 'working on it', 'more output', 'the topic', 'Q:then this', 'Q:and this'], 'the turn goes on above the queue, its topic line too');
    e('a', { kind: 'text', text: 'more output' }); e('a', { kind: 'note', text: 'a note' }); e('a', { kind: 'result', ok: true, duration_ms: 1000 });
    assert.deepStrictEqual(order().slice(2), ['more output', 'a note', 'line', 'Q:then this', 'Q:and this'], 'and its line');
    // between turns too: the line lets none through live (the host says when a turn takes one up), so a note and the
    // topic under it go above both
    e('a', { kind: 'note', text: 'between turns' });
    assert.deepStrictEqual(order().slice(4), ['line', 'between turns', 'the topic', 'Q:then this', 'Q:and this'], 'still last after the line');
    // its turn starts: an ordinary bubble where it is, after the line and before the one still waiting; its answer under it
    e('a', { kind: 'dequeued', qid: 'q-1' }); e('a', { kind: 'text', text: 'second answer' }); e('a', { kind: 'result', ok: true });
    assert.deepStrictEqual(order().slice(4), ['line', 'between turns', 'U:then this', 'second answer', 'line', 'Q:and this'], 'taken up: its answer under it, the queue still last');
    // ✎ on a queued message: out of the queue and back into the box, after what is there
    const q2 = [...pane.querySelectorAll('.user.queued')].pop();
    const ed = q2.querySelector('.unq.edit'), x = q2.querySelector('.unq:not(.edit)');
    assert(ed && /^Edit:/.test(ed.title) && /message box/.test(ed.title) && x, 'a ✎ beside the ×, which says where the words go');
    pq.$('#input').value = 'half typed';
    ed.click();
    assert.deepStrictEqual([pq.out.pop(), ed.disabled, x.disabled], [{ type: 'unqueue', sid: 'a', qid: 'q-2' }, true, true], 'asked once: both wait for the answer');
    e('a', { kind: 'unqueued', qid: 'q-2', ok: true });
    assert.deepStrictEqual([pq.$('#input').value, pane.querySelectorAll('.user.queued').length], ['half typed and this', 0], 'its words after the draft; the bubble gone');
    // on a tab not in front: into that tab's draft, in the box when it comes to the front
    e('b', { kind: 'user', text: 'go' }); e('b', { kind: 'user', text: 'codex later', queued: true, qid: 'c-1' });
    paneB.querySelector('.unq.edit').click(); pq.out.pop();
    e('b', { kind: 'unqueued', qid: 'c-1', ok: true });
    assert.strictEqual(pq.$('#input').value, 'half typed and this', 'the box of the tab in front is not touched');
    two('b'); assert.strictEqual(pq.$('#input').value, 'codex later', 'the words wait as its draft');
    two('a'); pq.$('#input').value = 'x';
    // its draft has words now: another ✎ there puts its words after them, not in their place
    e('b', { kind: 'user', text: 'and then', queued: true, qid: 'c-2' });
    paneB.querySelector('.unq.edit').click(); pq.out.pop();
    e('b', { kind: 'unqueued', qid: 'c-2', ok: true });
    two('b'); assert.strictEqual(pq.$('#input').value, 'codex later and then', 'after the words its draft had');
    two('a'); assert.strictEqual(pq.$('#input').value, 'x');
    // too late, its turn had started: the bubble is an ordinary one, the page says so, and nothing goes in the box
    e('a', { kind: 'user', text: 'late', queued: true, qid: 'q-3' });
    const q3 = [...pane.querySelectorAll('.user.queued')].pop(); q3.querySelector('.unq.edit').click(); pq.out.pop();
    e('a', { kind: 'unqueued', qid: 'q-3', ok: false, why: 'taken' });
    assert.deepStrictEqual([pq.$('#input').value, q3.classList.contains('queued'), q3.querySelector('.unq'), [...pane.querySelectorAll('.status')].pop().textContent], ['x', false, null, 'Not removed: its turn had already started.']);
    // one Claude Code cannot take back waits at the end all the same, and is an ordinary bubble once its turn starts
    e('a', { kind: 'user', text: 'stuck', queued: true, qid: 'q-4' }); e('a', { kind: 'unqueued', qid: 'q-4', ok: false, why: 'unsupported' });
    e('a', { kind: 'text', text: 'still this turn' });
    assert.deepStrictEqual(order().slice(-3), ['still this turn', 'the topic', 'Q:stuck'], 'what the turn says, and the topic under it, above the one waiting');
    e('a', { kind: 'result', ok: true }); e('a', { kind: 'dequeued', qid: 'q-4' });
    assert.deepStrictEqual(order().slice(-2), ['line', 'U:stuck'], 'taken up: an ordinary bubble, and no topic under it (its turn is starting)');
    // one the host gave no id to cannot be told when it runs: it stays where it was sent, as before
    e('a', { kind: 'user', text: 'nameless', queued: true }); e('a', { kind: 'text', text: 'after it' });
    assert.deepStrictEqual(order().slice(-3), ['Q:nameless', 'after it', 'the topic']);
    // cleared while one waits: the transcript starts again, and nothing of the old queue keeps its end
    e('a', { kind: 'user', text: 'waiting', queued: true, qid: 'q-5' }); e('a', { kind: 'clear' });
    e('a', { kind: 'user', text: 'q' }); e('a', { kind: 'user', text: 'later', dequeued: true });
    e('a', { kind: 'text', text: 'rest of the answer' }); e('a', { kind: 'turnEnd', at: 'a1', session: 's' });
    assert.deepStrictEqual(order(), ['U:q', 'rest of the answer', 'line', 'U:later', 'the topic'], 'cleared: the turn read back above the one that waited on it');
    // a replay: a message taken up since (dequeued) comes where it was queued, before the rest of the turn it waited on
    // and that turn's line; it is drawn after them, as the live page had it, and each turn's end lets the next one through
    e('a', { kind: 'clear' });
    e('a', { kind: 'user', text: 'q' }); e('a', { kind: 'text', text: 'the answer' });
    e('a', { kind: 'user', text: 'later', dequeued: true }); e('a', { kind: 'user', text: 'later still', dequeued: true });
    e('a', { kind: 'text', text: 'rest of the answer' }); e('a', { kind: 'turnEnd', at: 'a1', session: 's' });
    e('a', { kind: 'text', text: 'answer to later' }); e('a', { kind: 'turnEnd', at: 'a2', session: 's' });
    e('a', { kind: 'text', text: 'answer to later still' }); e('a', { kind: 'turnEnd', at: 'a3', session: 's' });
    assert.deepStrictEqual(order(), ['U:q', 'the answer', 'rest of the answer', 'line', 'U:later', 'answer to later', 'line', 'U:later still', 'answer to later still', 'line'], 'each under the line of the turn it waited on');
    e('a', { kind: 'clear' }); e('a', { kind: 'user', text: 'q' }); e('a', { kind: 'user', text: 'later', dequeued: true }); e('a', { kind: 'turnEnd' }); e('a', { kind: 'text', text: 'its answer' });
    assert.deepStrictEqual(order(), ['U:q', 'U:later', 'its answer', 'the topic'], 'a turn that ended with no line to draw still ends');
    // the same from a live tab's own record, whose turns end with a result: that line lets the next one through too
    e('a', { kind: 'clear' }); e('a', { kind: 'user', text: 'q' }); e('a', { kind: 'text', text: 'the answer' }); e('a', { kind: 'user', text: 'later', dequeued: true });
    e('a', { kind: 'result', ok: true }); e('a', { kind: 'text', text: 'answer to later' });
    assert.deepStrictEqual(order(), ['U:q', 'the answer', 'line', 'U:later', 'answer to later', 'the topic'], 'a result ends the turn it waited on');
    // the host says how many turns ended while each waited: two that one turn took up stand before its answer; one is
    // below a turn that began by itself meanwhile; and one that the turn that ran took up stays where it was sent
    const he = (text, ends) => ({ kind: 'user', text, ...(ends === undefined ? {} : { dequeued: true, ends }) }), said = (text) => ({ kind: 'text', text }), END = { kind: 'result', ok: true };
    const drawn = (...evs) => { for (const ev of [{ kind: 'clear' }, ...evs]) e('a', ev); return order(); };
    assert.deepStrictEqual(drawn(he('q'), he('one', 1), he('two', 1), said('the answer'), END, said('to both'), END), ['U:q', 'the answer', 'line', 'U:one', 'U:two', 'to both', 'line']);
    assert.deepStrictEqual(drawn(he('q'), he('later', 2), said('the answer'), END, said('by itself'), END, said('to later'), END), ['U:q', 'the answer', 'line', 'by itself', 'line', 'U:later', 'to later', 'line']);
    assert.deepStrictEqual(drawn(he('q'), said('first'), he('and this', 0), he('later', 1), said('the answer'), END, said('to later'), END), ['U:q', 'first', 'U:and this', 'the answer', 'line', 'U:later', 'to later', 'line']);
    // one that waits still keeps the end, whatever line comes
    assert.deepStrictEqual(drawn(he('q'), { kind: 'user', text: 'next', queued: true, qid: 'q-6' }, said('the answer'), END, said('by itself'), END), ['U:q', 'the answer', 'line', 'by itself', 'line', 'Q:next']);
    pq.w.close();
  }
  // the side bar dragged closed (note 101, 2026-12-20): the page says when it is at the side bar's
  // minimum width, so the host can tell a drag that shut the side bar from Ctrl+B; an editor group is never that narrow
  {
    const pn = page(ICONS); pn.out.length = 0;
    const narrow = () => pn.out.filter((m) => m.type === 'sideBarNarrow').map((m) => m.narrow);
    const width = (w) => { pn.w.innerWidth = w; pn.w.dispatchEvent(new pn.w.Event('resize')); };
    assert.deepStrictEqual(narrow(), [], 'wide at load: nothing to say');
    width(170); width(172);
    assert.deepStrictEqual(narrow(), [true], 'at the minimum, said once');
    width(0);
    assert.deepStrictEqual(narrow(), [true], 'hidden is no width');
    width(300);
    assert.deepStrictEqual(narrow(), [true, false], 'wide again');
    width(0);
    assert.deepStrictEqual(narrow(), [true, false], 'hidden from wide, as Ctrl+B does: nothing said');
    pn.w.close();
    const pl = page(ICONS, undefined, 176);
    assert.deepStrictEqual(pl.out.filter((m) => m.type === 'sideBarNarrow').map((m) => m.narrow), [true], 'at the minimum when loaded: said at once');
    pl.w.close();
  }

  // ---- a message nobody takes (Sean, 2026-12-22: VS Code updated an extension in place and restarted the extension
  // host under the window; every tab's Enter emptied the box and nothing was sent, until a reload). The host says
  // 'sent' for each message it takes; a message without one in 5 s comes back to its box, and the page says why
  {
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    const two = [tab({ id: 'a', kind: 'claude', title: 'Claude 1' }), tab({ id: 'b', kind: 'codex', title: 'Codex 1' })];
    const sendIn = (p, text) => { p.$('#input').value = text; p.$('#input').dispatchEvent(new p.w.Event('input', { bubbles: true })); p.$('#send').click(); };
    const lost = (p) => p.$('#lost');

    // taken: the text goes, and stays gone
    const ok = page(ICONS, undefined, undefined, { quick: true });
    ok.host({ type: 'tabs', tabs: two, active: 'a' });
    sendIn(ok, 'taken');
    assert.strictEqual(ok.$('#input').value, '', 'the box empties at once, as before');
    await pause(120);
    assert.strictEqual(ok.$('#input').value, '', 'a message the host took stays sent');
    assert(!ok.shown(lost(ok)), 'and nothing is said');
    ok.w.close();

    // not taken: back in the box, sent once only, and the page says the tab lost its connection
    const g = page(ICONS, undefined, undefined, { gone: true });
    g.host({ type: 'tabs', tabs: two, active: 'a' });
    assert(!g.shown(lost(g)), 'nothing said before a message is lost');
    sendIn(g, 'first'); sendIn(g, 'second');
    assert.strictEqual(g.$('#input').value, '', 'the box empties at once: the host is not waited for');
    g.$('#input').value = 'a draft';
    await pause(120);
    assert.strictEqual(g.$('#input').value, 'first\n\nsecond\n\na draft', 'each message back, in order, before what was typed since');
    assert.deepStrictEqual(g.out.filter((m) => m.type === 'send').map((m) => m.text), ['first', 'second'], 'nothing sent again by itself');
    assert(g.shown(lost(g)), 'the page says so');
    assert(/lost its connection/.test(lost(g).textContent) && /Reload Window/.test(lost(g).textContent), 'why, and what to do: ' + lost(g).textContent);

    // a 'sent' late after all (a busy host): the messages went, so they leave the box again, and the note goes
    g.host({ type: 'sent', sid: 'a' });
    assert.strictEqual(g.$('#input').value, 'first\n\nsecond\n\na draft', 'one of two taken: the box waits for the other');
    g.host({ type: 'sent', sid: 'a' });
    assert.strictEqual(g.$('#input').value, 'a draft', 'both taken: only what was typed since stays');
    assert(!g.shown(lost(g)), 'and the note goes');

    // late, after the box was changed: what the person wrote is theirs, and stays
    sendIn(g, 'edited later');
    await pause(120);
    assert.strictEqual(g.$('#input').value, 'edited later');
    g.$('#input').value = 'edited later, and more';
    g.host({ type: 'sent', sid: 'a' });
    assert.strictEqual(g.$('#input').value, 'edited later, and more', 'a changed box is left alone');
    assert(!g.shown(lost(g)), 'the note goes all the same: the message went');

    // the tab not in front: the text goes back to its own box, not the one shown
    g.$('#input').value = '';
    sendIn(g, 'for a');
    g.host({ type: 'tabs', tabs: two, active: 'b' });
    g.$('#input').value = 'typing in b';
    await pause(120);
    assert.strictEqual(g.$('#input').value, 'typing in b', 'the tab in front keeps its own box');
    g.host({ type: 'tabs', tabs: two, active: 'a' });
    assert.strictEqual(g.$('#input').value, 'for a', 'and a\'s message waits in a\'s box');
    g.w.close();

    // the host takes messages in order, so each 'sent' is for the oldest message out: of two, the second comes back
    const o = page(ICONS, undefined, undefined, { gone: true });
    o.host({ type: 'tabs', tabs: two, active: 'a' });
    sendIn(o, 'one'); sendIn(o, 'two');
    o.host({ type: 'sent', sid: 'a' });
    await pause(120);
    assert.strictEqual(o.$('#input').value, 'two', 'the first was taken; the second comes back');
    // and a message put back is older than one sent since: a late 'sent' is its, not the new one's
    o.$('#input').value = '';
    sendIn(o, 'newer');
    o.host({ type: 'sent', sid: 'a' });   // 'two', late
    assert(!o.shown(lost(o)), 'two went after all: the note goes');
    await pause(120);
    assert.strictEqual(o.$('#input').value, 'newer', 'the newer one, not taken, comes back');
    assert(o.shown(lost(o)), 'and the note with it');
    o.w.close();

    // two tabs put back: the note stays until both are taken
    const t2 = page(ICONS, undefined, undefined, { gone: true });
    t2.host({ type: 'tabs', tabs: two, active: 'a' });
    sendIn(t2, 'in a');
    t2.host({ type: 'tabs', tabs: two, active: 'b' });
    sendIn(t2, 'in b');
    await pause(120);
    t2.host({ type: 'sent', sid: 'b' });
    assert.strictEqual(t2.$('#input').value, '', 'b\'s went after all');
    assert(t2.shown(lost(t2)), 'a\'s is still out: the note stays');
    t2.host({ type: 'sent', sid: 'a' });
    assert(!t2.shown(lost(t2)), 'both taken: the note goes');
    t2.w.close();

    // put back twice in one tab: the box sent again holds what was typed, so when both come in late, nothing stays
    const r = page(ICONS, undefined, undefined, { gone: true });
    r.host({ type: 'tabs', tabs: two, active: 'a' });
    sendIn(r, 'A');
    r.$('#input').value = 'draft';
    await pause(120);
    assert.strictEqual(r.$('#input').value, 'A\n\ndraft');
    r.$('#send').click();
    assert.strictEqual(r.$('#input').value, '');
    await pause(120);
    assert.strictEqual(r.$('#input').value, 'A\n\ndraft', 'the box that was sent, back');
    r.host({ type: 'sent', sid: 'a' }); r.host({ type: 'sent', sid: 'a' });
    assert.strictEqual(r.$('#input').value, '', 'both went, the draft with the second: nothing stays');
    assert(!r.shown(lost(r)));
    r.w.close();

    // a tab closed while its message waits: nothing is put anywhere, and the page carries on
    const c = page(ICONS, undefined, undefined, { gone: true });
    c.host({ type: 'tabs', tabs: two, active: 'b' });
    sendIn(c, 'to a closed tab');
    c.host({ type: 'tabs', tabs: [two[0]], active: 'a' });
    c.$('#input').value = 'in a';
    await pause(120);
    assert.strictEqual(scriptFailed, false, 'no error in the page');
    assert.strictEqual(c.$('#input').value, 'in a', 'another tab\'s box is left alone');
    assert(!c.shown(lost(c)), 'and nothing is said: the tab is gone');
    // a tab put back, then closed: the note goes with it
    c.host({ type: 'tabs', tabs: two, active: 'b' });
    sendIn(c, 'then closed');
    await pause(120);
    assert(c.shown(lost(c)));
    c.host({ type: 'tabs', tabs: [two[0]], active: 'a' });
    assert(!c.shown(lost(c)), 'the closed tab\'s note goes');
    c.w.close();

    // images: back with their message, and out again with it on a late 'sent'
    const im = page(ICONS, undefined, undefined, { gone: true });
    im.host({ type: 'tabs', tabs: two, active: 'a' });
    const shot = new im.w.File([new Uint8Array([137, 80, 78, 71])], 'shot.png', { type: 'image/png' });
    const e = new im.w.Event('paste', { bubbles: true, cancelable: true });
    e.clipboardData = { items: [{ kind: 'file', type: 'image/png', getAsFile: () => shot }], getData: () => '' };
    im.$('#input').dispatchEvent(e);
    const thumbs = () => im.$$('#shots .shot img').map((n) => n.getAttribute('src'));
    for (let i = 0; i < 20 && !thumbs().length; i++) await pause(5);
    assert.deepStrictEqual(thumbs(), ['data:image/png;base64,iVBORw==']);
    sendIn(im, 'with a picture');
    assert.deepStrictEqual(im.out.filter((m) => m.type === 'send').map((m) => (m.images || []).length), [1], 'sent with its image');
    assert.deepStrictEqual(thumbs(), [], 'and the image left the box with it');
    await pause(120);
    assert.strictEqual(im.$('#input').value, 'with a picture');
    assert.deepStrictEqual(thumbs(), ['data:image/png;base64,iVBORw=='], 'the image is back with its message');
    im.host({ type: 'sent', sid: 'a' });
    assert.strictEqual(im.$('#input').value, '', 'a late sent: the text goes');
    assert.deepStrictEqual(thumbs(), [], 'and the image too, so it is not sent twice');
    assert(!im.shown(im.$('#shots')));
    im.w.close();

    // a tab update while text is put back (a busy host can send its tabs before its late 'sent'): the tabs are all still
    // open, so the text put back is kept, and the late 'sent' still takes it out
    const u = page(ICONS, undefined, undefined, { gone: true });
    u.host({ type: 'tabs', tabs: two, active: 'a' });
    sendIn(u, 'before the update');
    await pause(120);
    assert.strictEqual(u.$('#input').value, 'before the update');
    u.host({ type: 'tabs', tabs: two, active: 'a' });
    assert(u.shown(lost(u)), 'a tab update with the same tabs: the note stays');
    u.host({ type: 'sent', sid: 'a' });
    assert.strictEqual(u.$('#input').value, '', 'the late sent still takes the text out, so it is not sent twice');
    assert(!u.shown(lost(u)), 'and the note goes');
    u.w.close();
  }

  // ---- the page of a chat in a tab of another window (note 225) is this one, with a line and a strip more. What else
  // is its own is in test/sharedPage.test.js
  {
    const drawn = (shared) => {
      const q = page(ICONS, undefined, undefined, { shared }), more = [q.$('#runs'), q.$('#strip')], ev = (e) => q.host({ type: 'event', sid: 'a', ev: e });
      const has = (...names) => q.host({ type: 'tabs', tabs: [tab({ id: 'a', kind: 'claude', title: 'Claude 1', chips: names.map((name) => ({ id: name, name, path: '/acme/' + name, dir: false })) })], active: 'a', single: true });
      has('a.md', 'b.md');
      for (const e of [{ kind: 'user', text: 'Look at a.md' }, { kind: 'text', text: 'It says *this*.' }, { kind: 'user', text: 'and then', queued: true, qid: 'q1' }, { kind: 'permission', id: 'p1', tool: 'Bash', input: { command: 'ls' }, hasSuggestions: true }]) ev(e);
      q.$('#input').value = 'go'; q.$('#send').click(); has('c.md');
      for (const n of [...more, q.$('script')]) if (n) n.remove();
      const all = [more.map((n) => !!n), q.d.body.innerHTML.replace(/\s+/g, ' '), q.out]; q.w.close(); return all;
    };
    const [has, body, said] = drawn(null), [hasThere, bodyThere, saidThere] = drawn({ window: 'works (desktop)', key: 'k1' });
    assert.deepStrictEqual([has, hasThere, bodyThere], [[false, false], [true, true], body]);
    const go = { type: 'send', sid: 'a', text: 'go' };
    assert.deepStrictEqual([said.at(-1), saidThere.at(-1)], [{ ...go, chips: ['a.md', 'b.md'] }, { ...go, n: 1, wantsFront: true, paths: ['/acme/a.md', '/acme/b.md'] }]);
    assert.deepStrictEqual(saidThere.slice(0, -1), [{ ...said[0], key: 'k1' }, ...said.slice(1, -1)]);
  }
  if (!scriptFailed) process.exitCode = 0;   // it got here: the 1 set at the top is cleared, unless a page script failed
  console.log('PAGE OK');
})().catch((e) => { console.error('PAGE FAILED:', e.stack || e.message); process.exit(1); });
