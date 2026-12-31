'use strict';
// The sidebar's page script, run in jsdom with a fake acquireVsCodeApi.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const { JSDOM } = require('jsdom');

const BELL = fs.readFileSync(path.join(__dirname, '..', 'media', 'bell.js'), 'utf8');
const SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'media', 'sidebar.js'), 'utf8');
const CSS = fs.readFileSync(path.join(__dirname, '..', 'media', 'sidebar.css'), 'utf8');

// opts.now: the page's clock (epoch ms), moved with p.at(ms); opts.saved: the state a reload starts from. The page's
// setInterval is recorded, never run: p.tick() runs the minute timers once.
function page(opts = {}) {
  const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' });
  const w = dom.window, posted = []; let saved = opts.saved;
  w.acquireVsCodeApi = () => ({ postMessage: (m) => posted.push(JSON.parse(JSON.stringify(m))), getState: () => saved, setState: (s) => { saved = JSON.parse(JSON.stringify(s)); } });
  const clock = { now: opts.now }, timers = [];
  if (opts.now != null) w.Date.now = () => clock.now;
  w.setInterval = (fn, ms) => timers.push({ fn, ms });
  if (opts.width) w.innerWidth = opts.width;   // the view's width as the page loads (jsdom's 1024 otherwise)
  w.eval(BELL); w.eval(SCRIPT);
  const send = (data) => w.dispatchEvent(new w.MessageEvent('message', { data }));
  const key = (k, target) => (target || w.document).dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true }));
  const at = (ms) => { clock.now = ms; };
  const tick = () => { for (const t of timers) if (t.ms === 60000) t.fn(); };
  return { w, d: w.document, posted, send, key, at, tick, timers, saved: () => saved };
}
const row = (o) => Object.assign({ kind: 'chat', id: 'c', name: 'Chat', preview: 'X: hi', unread: false, unreadCount: null, mention: false, time: null }, o);
const state = (o) => Object.assign({ type: 'state', chats: [], teams: [], status: null, reduceMotion: false, meName: 'Sean Ahn' }, o);

test('asks for state when ready', () => { assert.deepStrictEqual(page().posted[0], { type: 'ready' }); });

test('renders unread bold with count', () => {
  const p = page();
  p.send(state({ chats: [row({ id: 'a', name: 'Design Team Chat', unread: true, unreadCount: 3 }), row({ id: 'b', name: 'Ted Tran', unreadCount: 2 }), row({ id: 'c', name: 'Bold only', unread: true })] }));
  const rows = [...p.d.querySelectorAll('.chats .row')];
  assert.deepStrictEqual(rows.map((r) => r.querySelector('.name').textContent), ['Design Team Chat', 'Ted Tran', 'Bold only']);
  assert.deepStrictEqual(rows.map((r) => r.classList.contains('unread')), [true, false, true]);
  assert.strictEqual(rows[0].querySelector('.count').textContent, '3');
  assert.deepStrictEqual([rows[1], rows[2]].map((r) => r.querySelector('.count')), [null, null], 'read, or not counted');
  assert.strictEqual(rows[0].querySelector('.preview'), null, 'chat rows show no last message, just the pic and name');
  assert.ok(/\.row\.unread[^{]*\{[^}]*font-weight:\s*(bold|[6-9]00)/.test(CSS), 'unread rows are bold');
});

// Sean, 2026-12-30: "when the user clicks on the button, instead of showing the chat in the main window, can we just clear
// up the number?"
const numbered = (p) => {
  p.send(state({ chats: [row({ id: 'a', name: 'Design Team Chat', unread: true, unreadCount: 3, counted: '2026-11-17T11:00:00Z', time: '2026-11-17T11:05:00Z' }), row({ id: 'b', name: 'Ted Tran' })] }));
  p.posted.length = 0;
  return p.d.querySelector('.chats .row button.count');
};
const READ_IT = { type: 'markRead', id: 'a', at: '2026-11-17T11:00:00Z' };

test("the number on a chat's line is a button: a click marks the chat read, up to the newest message the number counts, and opens nothing; the rest of the row opens the chat", () => {
  const p = page(), count = numbered(p);
  assert.deepStrictEqual([count.type, count.textContent, count.title, count.getAttribute('aria-label')], ['button', '3', 'Mark as read', '3 unread: mark as read']);
  mouse(p, count);
  assert.deepStrictEqual([p.posted, p.d.querySelector('.row.selected')], [[READ_IT], null]);
  mouse(p, p.d.querySelector('.chats .row .name'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'open', ref: { kind: 'chat', id: 'a' } });
  assert.ok(/\.row \.count\s*\{\s*position:\s*relative;\s*flex:\s*none;/.test(CSS) && /\.row \.count::after\s*\{\s*content:\s*'';\s*position:\s*absolute;\s*inset:\s*-4px -12px -4px -6px;/.test(CSS), "the place to hit is wider than the pill, out to the row's right edge, and no wider");
});

test('a chat with more unread than one look brings has "20+", said in words to a screen reader, and clicked as any number', () => {
  const p = page();
  p.send(state({ chats: [row({ id: 'a', name: 'Design Team Chat', unread: true, unreadCount: '20+', counted: '2026-11-17T11:00:00Z' })] }));
  p.posted.length = 0;
  const count = p.d.querySelector('.chats .row button.count');
  assert.deepStrictEqual([count.textContent, count.title, count.getAttribute('aria-label')], ['20+', 'Mark as read', '20 or more unread: mark as read']);
  mouse(p, count);
  assert.deepStrictEqual(p.posted, [READ_IT]);
});

test('Enter on the number marks the chat read once, and opens nothing, though the row is selected', () => {
  const p = page(), count = numbered(p);
  p.key('ArrowDown'); assert.ok(p.d.querySelector('.row.selected'));
  enter(p, count);
  assert.deepStrictEqual(p.posted, [READ_IT]);
});

test('a double click on the number counts once: the chat does not open as its number goes from under the mouse', () => {
  const p = page(), count = numbered(p); mouse(p, count);
  p.send(state({ chats: [row({ id: 'a', name: 'Design Team Chat' })] }));
  const line = p.d.querySelector('.chats .row');
  mouse(p, line, 2); assert.deepStrictEqual(p.posted, [READ_IT]);
  mouse(p, line); assert.deepStrictEqual(p.posted.length, 2, 'the next click opens it');
});

test('mention row pulses', () => {
  const p = page();
  p.send(state({ chats: [row({ name: 'Launch Review', unread: true, mention: true, preview: 'Theo: Sam Ortiz Sean Ahn v1 PR here' })] }));
  const r = p.d.querySelector('.chats .row');
  assert.ok(r.classList.contains('mention'));
  assert.strictEqual(r.querySelector('.at').textContent, '@');
  assert.strictEqual(r.querySelector('.preview'), null, 'still no last message on a chat row, even a mention');
  assert.ok(/\.row\.mention[^{]*\{[^}]*animation:\s*pulse 2\.4s ease-in-out infinite/.test(CSS));
  assert.ok(/@keyframes pulse[\s\S]*opacity:\s*0?\.33/.test(CSS));
});

test('reduced motion: no animation, accent background', () => {
  const p = page();
  p.send(state({ reduceMotion: true, chats: [row({ mention: true })] }));
  assert.ok(p.d.body.classList.contains('reduce-motion'));
  assert.ok(/@media \(prefers-reduced-motion: reduce\)[\s\S]*\.row\.mention[^{]*\{[^}]*animation:\s*none[^}]*background:\s*var\(--vscode-list-inactiveSelectionBackground\)/.test(CSS));
  assert.ok(/\.reduce-motion \.row\.mention[^{]*\{[^}]*animation:\s*none[^}]*background:\s*var\(--vscode-list-inactiveSelectionBackground\)/.test(CSS));
  p.send(state({ reduceMotion: false }));
  assert.ok(!p.d.body.classList.contains('reduce-motion'));
});

test('filter narrows chats', () => {
  const p = page();
  p.send(state({ chats: [row({ id: 'a', name: 'Design Team Chat' }), row({ id: 'b', name: 'Ted Tran' })] }));
  const f = p.d.querySelector('input.filter');
  f.value = 'design'; f.dispatchEvent(new p.w.Event('input'));
  assert.deepStrictEqual([...p.d.querySelectorAll('.chats .row')].map((r) => r.querySelector('.name').textContent), ['Design Team Chat']);
  p.send(state({ chats: [row({ id: 'a', name: 'Design Team Chat' }), row({ id: 'b', name: 'Ted Tran' })] }));
  assert.strictEqual(p.d.querySelectorAll('.chats .row').length, 1, 'the filter survives an update');
  p.key('Escape', f);
  assert.strictEqual(f.value, '');
  assert.strictEqual(p.d.querySelectorAll('.chats .row').length, 2);
});

test('More chats… at the foot of Chats while Graph has more: a click asks for them, and says so until they come', () => {
  const p = page();
  p.send(state({ chats: [row({ id: 'a', name: 'Ted Tran' })], moreChats: true }));
  const more = () => p.d.querySelector('.chats .more');
  assert.strictEqual(more().textContent, 'More chats…');
  assert.strictEqual(p.d.querySelectorAll('.chats .row').length, 2, 'a row, so the arrow keys reach it');
  more().click();
  assert.deepStrictEqual(p.posted.at(-1), { type: 'moreChats' });
  assert.strictEqual(more().textContent, 'Loading more chats…');
  more().click();
  assert.strictEqual(p.posted.filter((m) => m.type === 'moreChats').length, 1, 'asked once while loading');
  p.send(state({ chats: [row({ id: 'a', name: 'Ted Tran' }), row({ id: 'b', name: 'Ana Ruiz' })], moreChats: true }));
  assert.strictEqual(more().textContent, 'More chats…', 'the next page in: ready for another');
  p.send(state({ chats: [row({ id: 'a', name: 'Ted Tran' })], moreChats: false }));
  assert.strictEqual(more(), null, 'none left: no row');
  const f = p.d.querySelector('input.filter');
  p.send(state({ chats: [row({ id: 'a', name: 'Ted Tran' })], moreChats: true }));
  f.value = 'ted'; f.dispatchEvent(new p.w.Event('input'));
  assert.ok(more(), 'filtering: still there, as the filter searches only the chats loaded');
});

test('arrow keys and Enter post open', () => {
  const p = page();
  p.send(state({ chats: [row({ id: 'a' }), row({ id: 'b' })] }));
  p.key('ArrowDown'); p.key('ArrowDown'); p.key('Enter');
  assert.deepStrictEqual(p.posted.at(-1), { type: 'open', ref: { kind: 'chat', id: 'b' } });
  p.key('ArrowUp'); p.key('Enter');
  assert.deepStrictEqual(p.posted.at(-1), { type: 'open', ref: { kind: 'chat', id: 'a' } });
  p.d.querySelectorAll('.chats .row')[1].dispatchEvent(new p.w.MouseEvent('click', { bubbles: true }));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'open', ref: { kind: 'chat', id: 'b' } });
});

test('Enter and Space on any button are that button\'s click, and open no selected row; Enter in the filter opens it', () => {
  const p = page({ now: T(8, 0), saved: { foldOpen: true } });
  // whether the page took the key: when it didn't, the browser makes the button's click
  const press = (key, el) => { const e = new p.w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }); p.posted.length = 0; el.dispatchEvent(e); return [e.defaultPrevented, p.posted]; };
  p.send(signedInWith(calendar(), { channels: 'off', needs: needs([need()], { folded: twoFolded() }), chats: [row({ id: 'a', unread: true, unreadCount: 3 })] }));
  p.key('ArrowDown'); assert.ok(p.d.querySelector('.row.selected'));
  for (const b of ['.needs .clear', '.needs-me', '.clear-all', '.count', '.today-calendar', '.join', '.channels-note button']) for (const key of ['Enter', ' ']) assert.deepStrictEqual(press(key, p.d.querySelector(b)), [false, []], `${key || 'Space'} on ${b}`);
  assert.deepStrictEqual(press('Enter', p.d.querySelector('input.filter')), [true, [{ type: 'openMeeting', id: 'off' }]]);
});

test('slash focuses the filter, as does the host', () => {
  const p = page();
  p.key('/');
  assert.strictEqual(p.d.activeElement, p.d.querySelector('input.filter'));
  p.d.activeElement.blur();
  p.send({ type: 'focusFilter' });
  assert.strictEqual(p.d.activeElement, p.d.querySelector('input.filter'));
});

// the view switched to: VS Code gives the page the focus, and the filter takes it (Sean, 2026-12-05: "for sessions and
// teams explorers, the search entry, can we give it focus when the tab is select and switched to?")
test('the view switched to: the filter has the focus, unless something in the page has it or the lists are hidden', () => {
  const p = page(), filter = p.d.querySelector('input.filter'), gains = () => p.w.dispatchEvent(new p.w.FocusEvent('focus'));
  p.send(state({ signIn: null, account: { username: 'sean@example.com', method: 'editor' }, channels: 'off', chats: [row({ id: 'a', name: 'Ted Tran' })] }));
  gains();
  assert.strictEqual(p.d.activeElement, filter, 'signed in, nothing focused: the filter');
  filter.blur();
  const enable = [...p.d.querySelectorAll('.channels-note button')].find((b) => b.textContent === 'Enable channels');
  enable.focus(); gains();
  assert.strictEqual(p.d.activeElement, enable, 'a button with the focus keeps it');
  enable.blur();
  p.send(state({ signIn: { stage: 'signedOut' }, account: null, appSettings: { clientId: '', tenant: '' }, companyApp: null }));
  gains();
  assert.notStrictEqual(p.d.activeElement, filter, 'signed out, the lists hidden: the filter is left alone');
});

// Sean, 2026-12-18: "when i scroll down on the sidebar and click a chat, the sidebar just scrolls back to the top doing
// nothing. If I repeat that again, it works then". A press in a page without the focus gives it the focus between the
// press and the release; the filter taking it scrolled the page to the top, so the release landed on another row and no
// click came. A press is not the view switched to: the filter is left alone, and the click opens the chat.
test('a press on a chat while the page has no focus: the filter does not take it, and the click opens the chat', () => {
  const p = page(), filter = p.d.querySelector('input.filter');
  p.send(state({ signIn: null, account: { username: 'sean@example.com', method: 'editor' }, channels: 'off', chats: [row({ id: 'a', name: 'Ted Tran' }), row({ id: 'b', name: 'Ben Doe' })] }));
  const target = p.d.querySelectorAll('.chats .row')[1].querySelector('.name');
  target.dispatchEvent(new p.w.MouseEvent('mousedown', { bubbles: true }));
  p.w.dispatchEvent(new p.w.FocusEvent('focus'));   // the focus comes with the press, before the release
  assert.notStrictEqual(p.d.activeElement, filter, 'a press: the filter is left alone');
  target.dispatchEvent(new p.w.MouseEvent('mouseup', { bubbles: true }));
  target.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true }));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'open', ref: { kind: 'chat', id: 'b' } });
  // the view switched to later, with no press: the filter takes the focus again
  p.w.dispatchEvent(new p.w.FocusEvent('blur'));
  p.w.dispatchEvent(new p.w.FocusEvent('focus'));
  assert.strictEqual(p.d.activeElement, filter, 'switched to: the filter');
  // a press released outside the page (no mouseup here) leaves nothing behind once the page loses the focus
  filter.blur();
  target.dispatchEvent(new p.w.MouseEvent('mousedown', { bubbles: true }));
  p.w.dispatchEvent(new p.w.FocusEvent('blur'));
  p.w.dispatchEvent(new p.w.FocusEvent('focus'));
  assert.strictEqual(p.d.activeElement, filter, 'the press forgotten as the page lost the focus');
});

test('the filter taking the focus as the view is switched to does not scroll the list', () => {
  const p = page(), filter = p.d.querySelector('input.filter'), asked = [];
  p.send(state({ signIn: null, account: { username: 'sean@example.com', method: 'editor' }, channels: 'off', chats: [row({ id: 'a', name: 'Ted Tran' })] }));
  const focus = filter.focus.bind(filter);
  filter.focus = (o) => { asked.push(o); focus(o); };
  p.w.dispatchEvent(new p.w.FocusEvent('focus'));
  assert.deepStrictEqual(JSON.parse(JSON.stringify(asked)), [{ preventScroll: true }], 'focused where the list is, not scrolled to the top');
});

test('status shows above the lists', () => {
  const p = page();
  p.send(state({ status: { kind: 'signin', text: "Sign in with the ms365 MCP server's login tool" } }));
  assert.strictEqual(p.d.querySelector('.status').textContent, "Sign in with the ms365 MCP server's login tool");
  assert.ok(p.d.querySelector('.status').classList.contains('signin'));
  p.send(state({ status: null }));
  assert.strictEqual(p.d.querySelector('.status').hidden, true);
});

test('data is never parsed as html', () => {
  const p = page();
  p.send(state({ chats: [row({ name: '<img src=x onerror="window.pwned=1">', preview: '<b>x</b>' })] }));
  assert.strictEqual(p.d.querySelector('img'), null);
  assert.strictEqual(p.d.querySelector('.chats .row .name').textContent, '<img src=x onerror="window.pwned=1">');
  assert.strictEqual(p.w.pwned, undefined);
});

test('teams expand to channels; channels never bold', () => {
  const p = page();
  const teams = [{ id: 'T1', name: 'Product Team', channels: [{ id: 'C1', name: 'General', mention: false }, { id: 'C2', name: 'chirp-test', mention: true }] }, { id: 'T2', name: 'Support', channels: [{ id: 'C4', name: 'General', mention: false }] }];
  p.send(state({ teams }));
  const names = () => [...p.d.querySelectorAll('.teams .row')].map((r) => r.querySelector('.name').textContent);
  assert.deepStrictEqual(names(), ['Product Team', 'Support'], 'collapsed at first');
  assert.ok(p.d.querySelector('.teams .row.team').classList.contains('mention'), 'a collapsed team shows its channel mention');
  p.d.querySelector('.teams .row.team').dispatchEvent(new p.w.MouseEvent('click', { bubbles: true }));
  assert.deepStrictEqual(names(), ['Product Team', 'General', 'chirp-test', 'Support']);
  const chirp = [...p.d.querySelectorAll('.teams .row.channel')][1];
  assert.ok(chirp.classList.contains('mention'));
  assert.ok(![...p.d.querySelectorAll('.teams .row')].some((r) => r.classList.contains('unread')), 'no channel is ever bold');
  chirp.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true }));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'open', ref: { kind: 'channel', teamId: 'T1', id: 'C2' } });
  p.send(state({ teams }));
  assert.deepStrictEqual(names(), ['Product Team', 'General', 'chirp-test', 'Support'], 'expansion survives an update');
  const f = p.d.querySelector('input.filter'); f.value = 'chirp'; f.dispatchEvent(new p.w.Event('input'));
  assert.deepStrictEqual(names(), ['Product Team', 'chirp-test']);
});

// ---- sign-in states (sign-in plan, Task 6)
const btn = (p, label) => [...p.d.querySelectorAll('button')].find((b) => b.textContent === label);
const click = (p, el) => el.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true }));

test('signed out: a sign-in button in place of the lists', () => {
  const p = page();
  p.send(state({ signIn: { stage: 'signedOut' }, account: null, chats: [row({ id: 'a' })] }));
  assert.ok(btn(p, 'Sign in to Microsoft'));
  assert.strictEqual(p.d.querySelector('.chats').hidden, true, 'the lists are hidden while signed out');
  assert.strictEqual(p.d.querySelector('.teams').hidden, true);
  click(p, btn(p, 'Sign in to Microsoft'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'signIn' });
});

test('signed out after a sign-in that ended without one: the approval hint, and its buttons', () => {
  const p = page();
  p.send(state({ signIn: { stage: 'signedOut' }, account: null }));
  assert.strictEqual(p.d.querySelector('.signin .hint'), null, 'not before any attempt');
  assert.strictEqual(btn(p, 'Copy admin link'), undefined);
  p.send(state({ signIn: { stage: 'signedOut', hint: true }, account: null }));
  assert.strictEqual(p.d.querySelector('.signin .hint').textContent.startsWith('If Microsoft said Need admin approval, your company has to approve the app first:'), true);
  assert.ok(btn(p, 'Sign in to Microsoft'), 'signing in again stays first');
  click(p, btn(p, 'Copy admin link'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'copyAdminLink' });
  const before = p.posted.length;
  click(p, btn(p, 'Use a company app…'));
  assert.strictEqual(p.posted.length, before, 'opens the form here: nothing posted');
  assert.strictEqual(p.d.querySelector('.app-form').hidden, false);
  assert.strictEqual(p.d.activeElement, p.d.getElementById('chirp-app-client'));
  p.send(state({ signIn: { stage: 'waiting' }, account: null }));
  assert.strictEqual(p.d.querySelector('.signin .hint'), null, 'gone while signing in');
});

test('signed out, with the root there, the page offers All connections…', () => {
  const p = page();
  p.send(signedOut({ connections: true }));
  const link = btn(p, 'All connections…');
  assert.ok(link);
  assert.ok(link.classList.contains('link'));
  const buttons = [...p.d.querySelectorAll('.signin button')];
  assert.ok(buttons.indexOf(link) > buttons.indexOf(btn(p, 'Sign in to Microsoft')), 'after the sign-in button');
  click(p, link);
  assert.deepStrictEqual(p.posted.at(-1), { type: 'connections' });
  p.send(signedOut({ connections: false }));
  assert.strictEqual(btn(p, 'All connections…'), undefined, 'not without the root');
  p.send(state({ signIn: null, account: { username: 'sean@example.com', method: 'editor' }, connections: true }));
  assert.strictEqual(btn(p, 'All connections…'), undefined, 'not while signed in');
});

// ---- a company's own app: a form in the signed-out page (Sean, 2026-11-24: no input box at the top)
const CO = '0a1b2d3d-4e5f-4a6b-8d7d-9e0f1a2b3d4d';
const signedOut = (o) => state(Object.assign({ signIn: { stage: 'signedOut' }, account: null, appSettings: { clientId: '', tenant: '' }, companyApp: null }, o));
const formOf = (p) => ({ form: p.d.querySelector('.app-form'), client: p.d.getElementById('chirp-app-client'), tenant: p.d.getElementById('chirp-app-tenant') });
const type = (p, input, v) => { input.value = v; input.dispatchEvent(new p.w.Event('input', { bubbles: true })); };

test("the company-app section: collapsed at first, opened by its heading, with labelled fields", () => {
  const p = page();
  p.send(signedOut());
  const { form, client, tenant } = formOf(p);
  const toggle = btn(p, "Use your company's app");
  assert.ok(toggle, 'the section heading');
  assert.strictEqual(form.hidden, true, 'collapsed by default');
  assert.strictEqual(toggle.getAttribute('aria-expanded'), 'false');
  click(p, toggle);
  assert.strictEqual(form.hidden, false);
  assert.strictEqual(toggle.getAttribute('aria-expanded'), 'true');
  assert.strictEqual(p.d.querySelector('label[for="chirp-app-client"]').textContent, 'Application (client) ID');
  assert.strictEqual(p.d.querySelector('label[for="chirp-app-tenant"]').textContent, 'Directory (tenant) ID or domain');
  assert.match(tenant.placeholder, /contoso\.onmicrosoft\.com/);
  assert.ok(form.textContent.includes('Your IT team provides both.'));
  assert.ok(btn(p, 'Save and sign in'));
  assert.strictEqual(p.d.activeElement, client);
  p.send(state({ signIn: null, account: { username: 'sean@example.com', method: 'editor' } }));
  assert.strictEqual(p.d.querySelector('.company').hidden, true, 'not while signed in');
});

test('the host opens the form prefilled and focused; typing survives an update', () => {
  const p = page();
  p.send(signedOut({ appSettings: { clientId: CO, tenant: 'contoso.onmicrosoft.com' } }));
  p.send({ type: 'openAppForm' });
  const { form, client, tenant } = formOf(p);
  assert.strictEqual(form.hidden, false);
  assert.strictEqual(client.value, CO);
  assert.strictEqual(tenant.value, 'contoso.onmicrosoft.com');
  assert.strictEqual(p.d.activeElement, client);
  type(p, tenant, 'fabrikam.com'); tenant.focus();
  p.send(signedOut({ appSettings: { clientId: CO, tenant: 'contoso.onmicrosoft.com' }, status: { kind: 'note', text: 'x' } }));
  assert.strictEqual(tenant.value, 'fabrikam.com');
  assert.strictEqual(p.d.activeElement, tenant, 'the focus stays');
});

test('Save and sign in, or Enter in a field, posts the two IDs; Cancel collapses', () => {
  const p = page();
  p.send(signedOut());
  p.send({ type: 'openAppForm' });
  const { form, client, tenant } = formOf(p);
  type(p, client, CO); type(p, tenant, 'contoso.onmicrosoft.com');
  click(p, btn(p, 'Save and sign in'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'useCompanyApp', clientId: CO, tenant: 'contoso.onmicrosoft.com' });
  p.posted.length = 0;
  p.key('Enter', tenant);
  assert.deepStrictEqual(p.posted, [{ type: 'useCompanyApp', clientId: CO, tenant: 'contoso.onmicrosoft.com' }], 'Enter submits, and opens no row');
  p.posted.length = 0;
  p.key('/', client);
  assert.notStrictEqual(p.d.activeElement, p.d.querySelector('input.filter'), "a slash in a field is typed, not the filter's key");
  click(p, btn(p, 'Cancel'));
  assert.strictEqual(form.hidden, true);
  assert.deepStrictEqual(p.posted, []);
});

test("the host's errors show by field, and a saved app closes the form", () => {
  const p = page();
  p.send(signedOut());
  p.send({ type: 'openAppForm' });
  const { form, client, tenant } = formOf(p);
  p.send({ type: 'appFormResult', ok: false, errors: { tenant: 'A Directory (tenant) ID looks like …' } });
  const tErr = p.d.getElementById('chirp-app-tenant-error');
  assert.strictEqual(tErr.hidden, false);
  assert.strictEqual(tErr.textContent, 'A Directory (tenant) ID looks like …');
  assert.strictEqual(tenant.getAttribute('aria-invalid'), 'true');
  assert.ok(tenant.getAttribute('aria-describedby').split(' ').includes(tErr.id), 'read with the field');
  assert.strictEqual(p.d.getElementById('chirp-app-client-error').hidden, true);
  assert.strictEqual(client.getAttribute('aria-invalid'), null);
  assert.strictEqual(p.d.activeElement, tenant, 'the cursor goes to what is wrong');
  p.send({ type: 'appFormResult', ok: false, errors: { save: "Couldn't save the settings: no" } });
  assert.strictEqual(p.d.querySelector('.app-form .form-error').textContent, "Couldn't save the settings: no");
  assert.strictEqual(tErr.hidden, true, 'the last answer replaces the one before');
  p.send({ type: 'appFormResult', ok: true });
  assert.strictEqual(form.hidden, true);
  assert.strictEqual(p.d.querySelector('.app-form .form-error').hidden, true);
});

test('a company app already set: one line naming it, whose Change opens the form prefilled', () => {
  const p = page();
  p.send(signedOut({ companyApp: CO, appSettings: { clientId: CO, tenant: 'contoso.onmicrosoft.com' } }));
  const line = p.d.querySelector('.company-line');
  assert.strictEqual(line.hidden, false);
  assert.strictEqual(line.textContent, "Signing in with your company's app (0a1b2d3d…) · Change");
  assert.strictEqual(btn(p, "Use your company's app").hidden, true, 'the line replaces the heading');
  click(p, btn(p, 'Change'));
  const { form, client, tenant } = formOf(p);
  assert.strictEqual(form.hidden, false);
  assert.deepStrictEqual([client.value, tenant.value], [CO, 'contoso.onmicrosoft.com']);
  p.send(signedOut());
  assert.strictEqual(p.d.querySelector('.company-line').hidden, true, "chirp's own app: no line");
});

test('waiting: the message and Cancel', () => {
  const p = page();
  p.send(state({ signIn: { stage: 'waiting' }, account: null }));
  assert.ok(p.d.querySelector('.signin').textContent.includes('Waiting for sign-in in the browser…'));
  click(p, btn(p, 'Cancel'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'cancelSignIn' });
});

test('a sign-in code: large, copy and open, where to enter it', () => {
  const p = page();
  p.send(state({ signIn: { stage: 'code', userCode: 'ABCD-1234', verificationUri: 'https://microsoft.com/devicelogin' }, account: null }));
  assert.strictEqual(p.d.querySelector('.signin .code').textContent, 'ABCD-1234');
  assert.ok(p.d.querySelector('.signin').textContent.includes('Enter it at https://microsoft.com/devicelogin'));
  click(p, btn(p, 'Copy code & open'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'copyCode' });
  click(p, btn(p, 'Cancel'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'cancelSignIn' });
});

test('the user code is text, never html', () => {
  const p = page();
  p.send(state({ signIn: { stage: 'code', userCode: '<img src=x onerror="window.pwned=1">', verificationUri: '<b>x</b>' }, account: null }));
  assert.strictEqual(p.d.querySelector('img'), null);
  assert.strictEqual(p.w.pwned, undefined);
});

// Sean, 2026-12-25: "remove the signed in as and token file part? the same with teams sidebar, just" his address
test('the account line is the address alone; hovering it names the method', () => {
  const p = page(), line = () => { const a = p.d.querySelector('.account'); return [a.hidden, a.textContent, a.title]; };
  for (const [method, shown] of [['editor', 'editor'], ['deviceCode', 'sign-in code'], ['tokenFile', 'token file'], ['other', 'other']]) {
    p.send(state({ signIn: null, account: { username: 'alex@example.com', method } }));
    assert.deepStrictEqual(line(), [false, 'alex@example.com', `Signed in as alex@example.com (${shown})`]);
  }
  p.send(state({ signIn: null, account: null }));
  assert.deepStrictEqual(line(), [true, '', '']);
  // a sign-in that names nobody has no line, rather than an empty one
  p.send(state({ signIn: null, account: { username: '', method: 'editor' } }));
  assert.deepStrictEqual(line(), [true, '', '']);
  p.send(state({ signIn: null, account: { username: '<b>alex</b>', method: 'editor' } }));
  assert.deepStrictEqual(line(), [false, '<b>alex</b>', 'Signed in as <b>alex</b> (editor)'], 'text, never html');
});

test('the Teams section by channel state', () => {
  const p = page();
  const signedIn = { signIn: null, account: { username: 'a@b.com', method: 'editor' } };
  p.send(state(Object.assign({ channels: 'off' }, signedIn)));
  click(p, btn(p, 'Enable channels'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'enableChannels' });
  p.send(state(Object.assign({ channels: 'failed' }, signedIn)));
  assert.ok(p.d.querySelector('.channels-note').textContent.includes("Channels weren't enabled. If your company requires an admin to approve chirp, send them this link."));
  click(p, btn(p, 'Copy admin link'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'copyAdminLink' });
  click(p, btn(p, 'Try again'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'enableChannels' });
  p.send(state(Object.assign({ channels: 'forbidden' }, signedIn)));
  assert.strictEqual(p.d.querySelector('.channels-note').textContent, "Channels need permissions this login doesn't have.");
  assert.strictEqual(btn(p, 'Enable channels'), undefined);
  p.send(state(Object.assign({ channels: 'enabled', teams: [{ id: 'T', name: 'Team', channels: [] }] }, signedIn)));
  assert.strictEqual(p.d.querySelector('.channels-note').hidden, true);
  assert.strictEqual(p.d.querySelectorAll('.teams .row.team').length, 1);
});

test('no Enable channels button while a sign-in is under way', () => {
  const p = page();
  p.send(state({ signIn: { stage: 'waiting' }, account: { username: 'a@b.com', method: 'editor' }, channels: 'off' }));
  assert.strictEqual(btn(p, 'Enable channels'), undefined);
});

test('a row\'s name and its last message have different colors', () => {
  assert.ok(/\.row \.name\s*\{[^}]*color:\s*var\(--vscode-foreground\)/.test(CSS), 'the name in the normal text color');
  assert.ok(/\.row \.preview\s*\{[^}]*color:\s*var\(--vscode-descriptionForeground\)/.test(CSS), 'the last message dimmer');
});

test('hovering a chat shows its last message', () => {
  const p = page();
  p.send(state({ chats: [row({ id: 'a', preview: 'X: short', tooltip: 'Xavier Ng: the whole\nmessage <b>here</b>' })] }));
  const r = p.d.querySelector('.chats .row');
  assert.strictEqual(r.getAttribute('title'), 'Xavier Ng: the whole\nmessage <b>here</b>');
  assert.strictEqual(r.querySelector('b'), null, 'as text');
});

// ---- first load (no cached lists yet)
test('loading text until the first lists arrive, then plain empty states', () => {
  const p = page();
  const signedIn = { signIn: null, account: { username: 'a@b.com', method: 'tokenFile' }, channels: 'enabled' };
  p.send(state(Object.assign({ chats: [], teams: [], chatsLoaded: false, teamsLoaded: false }, signedIn)));
  assert.strictEqual(p.d.querySelector('.chats .empty').textContent, 'Loading chats…');
  assert.strictEqual(p.d.querySelector('.teams .empty').textContent, 'Loading teams…');
  p.send(state(Object.assign({ chats: [], teams: [], chatsLoaded: true, teamsLoaded: true }, signedIn)));
  assert.strictEqual(p.d.querySelector('.chats .empty').textContent, 'No chats yet');
  assert.strictEqual(p.d.querySelector('.teams .empty').textContent, 'No teams');
  p.send(state(Object.assign({ chats: [row({ id: 'a', name: 'Alpha' })], teams: [], chatsLoaded: true, teamsLoaded: true }, signedIn)));
  assert.strictEqual(p.d.querySelector('.chats .empty'), null, 'rows replace it');
  const f = p.d.querySelector('input.filter'); f.value = 'zzz'; f.dispatchEvent(new p.w.Event('input'));
  assert.strictEqual(p.d.querySelector('.chats .empty').textContent, 'No matches');
});

test('no "Loading teams" before channels are enabled', () => {
  const p = page();
  p.send(state({ chats: [], teams: [], chatsLoaded: false, teamsLoaded: false, signIn: null, account: { username: 'a@b.com', method: 'editor' }, channels: 'off' }));
  assert.strictEqual(p.d.querySelector('.teams .empty'), null);
});

// ---- start a chat with someone not in the list
const typeFilter = (p, text) => { const f = p.d.querySelector('input.filter'); f.value = text; f.dispatchEvent(new p.w.Event('input')); return f; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('no chat matches: after a pause, people are searched', async () => {
  const p = page();
  p.send(state({ chats: [row({ id: 'a', name: 'Alpha' })], chatsLoaded: true }));
  typeFilter(p, 'N'); await wait(350);
  assert.strictEqual(p.posted.filter((x) => x.type === 'findPeople').length, 0, 'one letter is too few');
  typeFilter(p, 'Na'); typeFilter(p, 'Nor'); await wait(350);
  assert.deepStrictEqual(p.posted.filter((x) => x.type === 'findPeople'), [{ type: 'findPeople', query: 'Nor' }], 'once, after typing stops');
  typeFilter(p, 'Al'); await wait(350);
  assert.strictEqual(p.posted.filter((x) => x.type === 'findPeople').length, 1, 'a matching chat: no search');
});

test('people show under the chats, and picking one starts the chat', () => {
  const p = page();
  typeFilter(p, 'Nor');
  p.send(state({ chats: [], chatsLoaded: true, people: { query: 'Nor', results: [{ id: 'u1', name: 'Nora Lane', mail: 'nora@example.com' }] } }));
  const person = p.d.querySelector('.chats .row.person');
  assert.ok(p.d.querySelector('.chats').textContent.includes('Start a chat with'));
  assert.strictEqual(person.querySelector('.name').textContent, 'Nora Lane');
  assert.strictEqual(person.querySelector('.preview').textContent, 'nora@example.com');
  person.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true }));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'startChat', userId: 'u1', name: 'Nora Lane' });
  p.send(state({ chats: [], chatsLoaded: true, people: { query: 'Zed', results: [{ id: 'u2', name: 'Zed Z', mail: '' }] } }));
  assert.strictEqual(p.d.querySelector('.chats .row.person'), null, 'results for another search are not shown');
  p.send(state({ chats: [], chatsLoaded: true, people: { query: 'Nor', results: [], error: "chirp can't search people with this login." } }));
  assert.ok(p.d.querySelector('.chats').textContent.includes("chirp can't search people with this login."));
});

// ---- the highlight follows the chat, not the row number
const selectedId = (p) => { const r = p.d.querySelector('.chats .row.selected'); return r ? JSON.parse(r.dataset.ref).id : null; };

test('the highlighted chat stays highlighted when another chat moves to the top', () => {
  const p = page();
  p.send(state({ chats: [row({ id: 'a' }), row({ id: 'b' }), row({ id: 'c' })] }));
  p.d.querySelectorAll('.chats .row')[1].dispatchEvent(new p.w.MouseEvent('click', { bubbles: true }));
  assert.strictEqual(selectedId(p), 'b');
  p.send(state({ chats: [row({ id: 'c' }), row({ id: 'a' }), row({ id: 'b' })] }));
  assert.strictEqual(selectedId(p), 'b', 'still b, now third');
  p.key('ArrowDown');
  assert.strictEqual(selectedId(p), 'b', 'b is last: nowhere further down');
  p.key('ArrowUp');
  assert.strictEqual(selectedId(p), 'a', 'arrows move from where b is now');
});

test('the chat in front in the editor is highlighted', () => {
  const p = page();
  p.send(state({ chats: [row({ id: 'a' }), row({ id: 'b' }), row({ id: 'c' })] }));
  p.send({ type: 'front', ref: { kind: 'chat', id: 'c' } });
  assert.strictEqual(selectedId(p), 'c');
  p.send(state({ chats: [row({ id: 'c' }), row({ id: 'a' }), row({ id: 'b' })] }));
  assert.strictEqual(selectedId(p), 'c');
  p.send({ type: 'front', ref: null });
  assert.strictEqual(selectedId(p), 'c', 'a file in front leaves the last chat highlighted');
});

test('a chat row with a faceSrc draws a round avatar beside its name, centered on it; one without draws none', () => {
  const p = page();
  p.send(state({ chats: [row({ id: 'a', name: 'Ted <b>Tran</b>', faceSrc: 'vscode-resource://x/a.p.svg?v=1' }), row({ id: 'b', name: 'Group' })] }));
  const rows = [...p.d.querySelectorAll('.chats .row')];
  const img = rows[0].querySelector(':scope > img.avatar');
  assert.ok(img, 'avatar beside the lines, not in the name line');
  assert.strictEqual(img.nextElementSibling.className, 'body');
  assert.ok(img.nextElementSibling.querySelector('.line'), 'the name line beside the avatar');
  assert.strictEqual(img.nextElementSibling.querySelector('.preview'), null, 'and no last-message line');
  assert.ok(/\.row\.face\s*\{[^}]*display:\s*flex/.test(CSS), 'side by side');
  assert.ok(/\.row \.avatar[^{]*\{[^}]*height:\s*28px/.test(CSS), "the mail list's size");
  // one line now: the name centered on the face, not at its top (Needs you's two-line rows keep the top)
  assert.ok(/\.row\.chat\.face\s*\{[^}]*align-items:\s*center/.test(CSS), 'the name centered on the face');
  assert.ok(/\.row\.chat \.avatar\s*\{[^}]*margin-top:\s*0/.test(CSS), "and the face without the two-line rows' nudge");
  assert.strictEqual(img.getAttribute('src'), 'vscode-resource://x/a.p.svg?v=1');
  assert.strictEqual(img.getAttribute('alt'), '');
  assert.strictEqual(rows[1].querySelector('img.avatar'), null);
  assert.ok(/\.row \.avatar[^{]*\{[^}]*border-radius:\s*50%/.test(CSS), 'round');
});

const need = (o) => Object.assign({ key: 'chat:n1', ref: { kind: 'chat', id: 'n1' }, name: 'Ben Doe', mention: false, preview: 'Can you look?', tooltip: 'Ben Doe: Can you look?\n11/17/2026, 11:00:00 AM', at: '2026-11-17T11:00:00Z' }, o);
const needs = (rows, o) => Object.assign({ rows, count: rows.length, mentionsOnly: true, checked: true }, o);

test('Needs you comes first, with its count and the switch on its line', () => {
  const p = page();
  p.send(state({ needs: needs([need(), need({ key: 'chat:g', ref: { kind: 'chat', id: 'g' }, name: 'Ops, Ana, Ben', mention: true, preview: 'Ana: @Sean Ahn the keys' })], { mentionsOnly: false }), chats: [row({ id: 'n1' })] }));
  const heads = [...p.d.querySelectorAll('.section:not([hidden])')];   // Today, above it, shows only with a calendar
  assert.ok(heads[0].textContent.includes('Needs you'));
  assert.strictEqual(heads[0].querySelector('.needs-line').textContent, '2 · every new message');
  const rows = [...p.d.querySelectorAll('.needs .row')];
  assert.deepStrictEqual(rows.map((r) => r.querySelector('.name').textContent), ['Ben Doe', 'Ops, Ana, Ben']);
  assert.deepStrictEqual(rows.map((r) => !!r.querySelector('.at')), [false, true]);
  assert.ok(!rows[1].classList.contains('mention'), 'no pulse');
  assert.strictEqual(rows[1].querySelector('.preview mark').textContent, 'Sean Ahn');
  assert.strictEqual(rows[0].title, 'Ben Doe: Can you look?\n11/17/2026, 11:00:00 AM');
});

test("a Needs you row's photo stands beside both its lines, as a chat row's does; one without has none", () => {
  const p = page();
  p.send(state({ needs: needs([need({ faceSrc: 'vscode-resource://x/n1.p.svg?v=1' }),
    need({ key: 'chat:g', ref: { kind: 'chat', id: 'g' }, name: 'Ops, Ana, Ben' })]) }));
  const rows = [...p.d.querySelectorAll('.needs .row')];
  const img = rows[0].querySelector(':scope > img.avatar');
  assert.ok(img, 'beside the lines, not in the name line');
  assert.ok(rows[0].classList.contains('face'), 'the row lays them side by side');
  const body = img.nextElementSibling;
  assert.strictEqual(body.className, 'body');
  assert.ok(body.querySelector('.line .name') && body.querySelector('.line button.clear') && body.querySelector('.preview'),
    'the name, Clear and the message beside it');
  assert.strictEqual(img.getAttribute('src'), 'vscode-resource://x/n1.p.svg?v=1');
  assert.strictEqual(rows[1].querySelector('img.avatar'), null);
  assert.ok(!rows[1].classList.contains('face'));
});

test('a group chat\'s two photos overlap in the space one photo takes, in Chats and in Needs you', () => {
  const p = page();
  const two = ['vscode-resource://x/a.p.svg?v=1', 'vscode-resource://x/b.p.svg?v=1'];
  p.send(state({ chats: [row({ id: 'g', name: 'Ana, Ben, Dana', faceSrcs: two }), row({ id: 'm', name: 'Standup', faceSrc: 'vscode-resource://ext/media/meeting.svg' })],
    needs: needs([need({ key: 'chat:g', ref: { kind: 'chat', id: 'g' }, name: 'Ana, Ben, Dana', faceSrcs: two })]) }));
  for (const r of [p.d.querySelector('.chats .row'), p.d.querySelector('.needs .row')]) {
    const pair = r.querySelector(':scope > span.avatar.pair');
    assert.ok(pair, 'the pair stands where one photo would');
    assert.ok(r.classList.contains('face'));
    assert.strictEqual(pair.nextElementSibling.className, 'body');
    const imgs = [...pair.querySelectorAll('img')];
    assert.deepStrictEqual(imgs.map((i) => i.getAttribute('src')), two);
    assert.deepStrictEqual(imgs.map((i) => i.getAttribute('alt')), ['', '']);
    assert.strictEqual(r.querySelector(':scope > img.avatar'), null);
  }
  assert.strictEqual(p.d.querySelectorAll('.chats .row')[1].querySelector(':scope > img.avatar').getAttribute('src'), 'vscode-resource://ext/media/meeting.svg');
  assert.ok(/\.row \.avatar\.pair\s*\{[^}]*position:\s*relative/.test(CSS), 'the pair holds its two photos');
  assert.ok(/\.row \.avatar\.pair img\s*\{[^}]*position:\s*absolute/.test(CSS), 'laid over each other');
});

test('Checking… before the first check, then Nothing needs you.', () => {
  const p = page();
  p.send(state({ needs: needs([], { checked: false }) }));
  assert.strictEqual(p.d.querySelector('.needs .empty').textContent, 'Checking…');
  p.send(state({ needs: needs([]) }));
  assert.strictEqual(p.d.querySelector('.needs .empty').textContent, 'Nothing needs you.');
  assert.strictEqual(p.d.querySelector('.needs-line').textContent, 'mentions only');
});

test("a click opens the row; Clear posts clear with the time of the row's message, and opens nothing", () => {
  const p = page();
  p.send(state({ needs: needs([need()]) }));
  p.d.querySelector('.needs .row').dispatchEvent(new p.w.MouseEvent('click', { bubbles: true }));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'open', ref: { kind: 'chat', id: 'n1' } });
  const clear = p.d.querySelector('.needs .row .clear');
  assert.deepStrictEqual([clear.title, clear.getAttribute('aria-label')], ['Clear: done, or not for me', 'Clear']);
  const opens = () => p.posted.filter((m) => m.type === 'open').length; const n = opens();
  clear.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true }));
  assert.deepStrictEqual([p.posted.at(-1), opens()], [{ type: 'clear', key: 'chat:n1', at: '2026-11-17T11:00:00Z' }, n]);
  assert.ok(/\.row \.clear[^{]*\{[^}]*visibility:\s*hidden/.test(CSS) && /\.row:hover \.clear/.test(CSS), 'Clear shows on hover');
});

test('the heading folds the section, and it stays folded', () => {
  const p = page();
  p.send(state({ needs: needs([need()]) }));
  p.d.querySelector('.needs-head').dispatchEvent(new p.w.MouseEvent('click', { bubbles: true }));
  assert.strictEqual(p.d.querySelector('.list.needs').hidden, true);
  p.send(state({ needs: needs([need()]) }));
  assert.strictEqual(p.d.querySelector('.list.needs').hidden, true);
  assert.strictEqual(p.d.querySelector('.needs-head').getAttribute('aria-expanded'), 'false');
});

// Sean, 2026-12-28, of the empty heading: "[it] should be aligned to the CHATS level, right?"
test('css: empty, the heading starts where Chats does; with a row its arrow has its place', () => {
  const p = page(), css = (e, prop) => p.w.getComputedStyle(e)[prop];
  p.d.head.append(Object.assign(p.d.createElement('style'), { textContent: CSS }));
  const head = p.d.querySelector('.needs-head'), arrow = head.querySelector('.twisty');
  const chats = [...p.d.querySelectorAll('.section')].find((e) => e.textContent.startsWith('Chats'));
  p.send(state({ needs: needs([]) }));
  assert.deepStrictEqual([css(arrow, 'display'), css(head, 'paddingLeft')], ['none', css(chats, 'paddingLeft')]);
  p.send(state({ needs: needs([need()]) }));
  assert.deepStrictEqual([arrow.textContent, css(arrow, 'display'), css(arrow, 'width')], ['⌄', 'inline-block', '12px']);
});

// Sean, 2026-12-27: "need you folders on sidebars, they currently are still clickable when empty. can we make it not
// clickable when empty?"
test('empty, the heading is a plain line: no click, key or arrow, its words under it also after he had folded it', () => {
  const p = page(); p.d.head.append(Object.assign(p.d.createElement('style'), { textContent: CSS }));
  const head = p.d.querySelector('.needs-head'), list = p.d.querySelector('.list.needs'), click = () => head.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true }));
  const is = () => [head.getAttribute('role'), head.tabIndex, head.getAttribute('aria-expanded'), head.querySelector('.twisty').textContent, p.w.getComputedStyle(head).cursor, list.hidden];
  const PLAIN = [null, -1, null, '', 'default', false], OPEN = ['button', 0, 'true', '⌄', 'pointer', false], FOLDED = ['button', 0, 'false', '›', 'pointer', true];
  p.send(state({ needs: needs([], { checked: false }) })); assert.deepStrictEqual(is(), PLAIN, 'Checking… too');
  p.send(state({ needs: needs([]) }));
  click(); p.key('Enter', head); p.key(' ', head); click();
  assert.deepStrictEqual([is(), list.textContent], [PLAIN, 'Nothing needs you.'], 'a click or a key does nothing');
  head.focus(); assert.strictEqual(p.d.activeElement, head, 'the focus that was on it as its last row went stays');
  p.key('Enter', head); p.send(state({ needs: needs([need()]) })); assert.deepStrictEqual(is(), OPEN, 'a chat comes: it folds again, and is open');
  click(); assert.deepStrictEqual(is(), FOLDED);
  p.send(state({ needs: needs([]) })); assert.deepStrictEqual([is(), list.textContent], [PLAIN, 'Nothing needs you.'], 'folded by him: its words show all the same');
  p.send(state({ needs: needs([need()]) })); assert.deepStrictEqual(is(), FOLDED, 'and his fold is kept');
  // Not for you's rows alone are nothing to fold (Sean, 2026-12-28: "didn't we say that Needs you folder clicking will be
  // disabled if there's nothing?"): their line shows, though he had folded Needs you, and opens with its own arrow
  const fold = p.d.querySelector('.fold-head'), foldList = p.d.querySelector('.fold-list'), kept = [need({ fold: true })];
  p.send(state({ needs: needs([], { folded: kept }) }));
  assert.deepStrictEqual([is(), list.textContent, fold.hidden], [PLAIN, 'Nothing needs you.', false]);
  click(); p.key('Enter', head); p.key(' ', head);
  assert.deepStrictEqual([is(), fold.hidden], [PLAIN, false], 'a click or a key does nothing');
  fold.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true }));
  assert.deepStrictEqual([is(), foldList.hidden, foldList.querySelectorAll('.row').length], [PLAIN, false, 1]);
  p.send(state({ needs: needs([need()], { folded: kept }) }));
  assert.deepStrictEqual([is(), fold.hidden], [FOLDED, true], 'his fold is back with the next chat');
  // a filter that hides every row empties nothing
  click(); p.send(state({ needs: needs([need()]) }));
  const f = p.d.querySelector('input.filter'); f.value = 'zzz'; f.dispatchEvent(new p.w.Event('input'));
  assert.deepStrictEqual([is(), list.textContent], [OPEN, 'No matches']);
});

test('the arrow keys go through Needs you, then Chats, one row at a time', () => {
  const p = page();
  p.send(state({ needs: needs([need({ key: 'chat:a', ref: { kind: 'chat', id: 'a' } })]), chats: [row({ id: 'a' }), row({ id: 'b' })] }));
  p.key('ArrowDown');
  assert.deepStrictEqual([...p.d.querySelectorAll('.row.selected')].map((r) => r.parentElement.classList.contains('needs')), [true]);
  p.key('ArrowDown');
  assert.deepStrictEqual([...p.d.querySelectorAll('.row.selected')].map((r) => r.parentElement.classList.contains('chats')), [true]);
});

test('the filter narrows Needs you too', () => {
  const p = page();
  p.send(state({ needs: needs([need(), need({ key: 'chat:g', name: 'Ops' })]) }));
  const f = p.d.querySelector('input.filter');
  f.value = 'ops'; f.dispatchEvent(new p.w.Event('input'));
  assert.deepStrictEqual([...p.d.querySelectorAll('.needs .row .name')].map((n) => n.textContent), ['Ops']);
  f.value = 'zzz'; f.dispatchEvent(new p.w.Event('input'));
  assert.strictEqual(p.d.querySelector('.needs .empty').textContent, 'No matches');
});

// ---- the switches of its rules (note 613)
const OFF = { line: '1 rule off', hover: 'Switched off: one-to-one chats.\nIts switch is …', empty: 'Nothing needs you. Switched off: one-to-one chats.' };

test('the heading says what is off after its own words, which leave out "mentions only" while no group chat counts', () => {
  const head = (o) => { const p = page(); p.send(state({ needs: needs([need()], o) })); const e = p.d.querySelector('.needs-off');
    return [p.d.querySelector('.needs-line').textContent, e.hidden, e.textContent, e.title]; };
  assert.deepStrictEqual(head({ off: null }), ['1 · mentions only', true, '', '']);
  assert.deepStrictEqual(head({ off: OFF }), ['1 · mentions only', false, '1 rule off', OFF.hover]);
  assert.deepStrictEqual(head({ noGroups: true, off: OFF }), ['1', false, '1 rule off', OFF.hover]);
  assert.deepStrictEqual(head({ count: 0, noGroups: true, off: OFF }), ['', false, '1 rule off', OFF.hover]);
  assert.deepStrictEqual(head({ count: 0, mentionsOnly: false, noGroups: false, off: OFF })[0], 'every new message');
  const p = page(); p.send(state({ needs: needs([need()], { off: OFF }) }));
  const h = p.d.querySelector('.needs-head'), e = p.d.querySelector('.needs-off');
  assert.strictEqual(e.previousElementSibling, p.d.querySelector('.needs-line'));
  h.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true }));   // folded, it still says so
  p.send(state({ needs: needs([need()], { off: OFF }) }));
  assert.deepStrictEqual([e.hidden, e.textContent], [false, '1 rule off']);
  p.send(state({ needs: needs([need()], { off: null }) }));   // on again
  assert.deepStrictEqual([e.hidden, e.textContent, e.title], [true, '', '']);
  p.send(state({ needs: needs([need()], { off: OFF }) }));
  p.send(state({ needs: needs([need()], { off: OFF }), account: null, signIn: { stage: 'signedOut' } }));   // the section goes
  assert.deepStrictEqual([e.hidden, e.textContent, e.title], [true, '', '']);
});

test('the empty line names what is off, once Needs you has been checked, with the heading\'s hover', () => {
  const p = page();
  const empty = (o) => { p.send(state({ needs: needs([], o) })); const e = p.d.querySelector('.needs .empty'); return [e.textContent, e.title]; };
  assert.deepStrictEqual(empty({ off: null }), ['Nothing needs you.', '']);
  assert.deepStrictEqual(empty({ off: OFF }), [OFF.empty, OFF.hover]);
  assert.deepStrictEqual(empty({ off: OFF, checked: false }), ['Checking…', '']);
  // with a row there, there is no empty line, with no rule off or with one
  for (const off of [null, OFF]) {
    p.send(state({ needs: needs([need()], { off }) }));
    assert.strictEqual(p.d.querySelector('.needs .empty'), null, off ? 'one off' : 'none off');
  }
  const f = p.d.querySelector('input.filter');
  f.value = 'zzz'; f.dispatchEvent(new p.w.Event('input'));
  const e = p.d.querySelector('.needs .empty');
  assert.deepStrictEqual([e.textContent, e.title], ['No matches', '']);
  // a filter of blanks alone is none
  f.value = '  '; f.dispatchEvent(new p.w.Event('input'));
  assert.deepStrictEqual(empty({ off: OFF }), [OFF.empty, OFF.hover]);
});

test('css: with no rule off the heading is as it was: its words wrap, and have no hover', () => {
  const p = page(), sheet = p.d.createElement('style'); sheet.textContent = CSS; p.d.head.append(sheet);
  const css = (e, prop) => p.w.getComputedStyle(e)[prop];
  const none = (why) => {
    const h = p.d.querySelector('.needs-head'), line = h.querySelector('.needs-line');
    assert.deepStrictEqual([h.classList.contains('short'), line.title], [false, ''], why);
    assert.notStrictEqual(css(h, 'whiteSpace'), 'nowrap', why);
    assert.notStrictEqual(css(line, 'textOverflow'), 'ellipsis', why);
    assert.notStrictEqual(css(line, 'overflow'), 'hidden', why);
  };
  p.send(state({ needs: needs([need()]) }));
  none('never one off');
  p.send(state({ needs: needs([need()], { off: OFF }) }));
  p.send(state({ needs: needs([need()], { off: null }) }));
  none('on again');
});

test('css: "1 rule off" is dim as the count is, and in a narrow side bar the words before it are cut first', () => {
  const p = page(), sheet = p.d.createElement('style'); sheet.textContent = CSS; p.d.head.append(sheet);
  const css = (e, prop) => p.w.getComputedStyle(e)[prop];
  p.send(state({ needs: needs([need()], { off: OFF }) }));
  const h = p.d.querySelector('.needs-head'), line = h.querySelector('.needs-line'), off = h.querySelector('.needs-off');
  const dim = (e) => ['fontWeight', 'textTransform', 'letterSpacing', 'color'].map((x) => css(e, x));
  assert.deepStrictEqual(dim(off), dim(line));
  assert.deepStrictEqual(dim(off).slice(0, 3), ['400', 'none', 'normal']);
  // the words before it shrink, with an ellipsis, on one line; it doesn't, nor does the heading's name, a bare text
  // node (jsdom doesn't hand the heading's white-space down to them)
  assert.deepStrictEqual(['minWidth', 'overflow', 'textOverflow'].map((x) => css(line, x)), ['0px', 'hidden', 'ellipsis']);
  assert.notStrictEqual(css(line, 'flexShrink'), '0');
  const hovered = [h.classList.contains('short'), line.title];
  assert.deepStrictEqual(hovered, [true, line.textContent], 'the words whole on hover');
  assert.ok(line.title.length > 0);
  assert.strictEqual(css(h.querySelector('.twisty'), 'flexShrink'), '0', 'nor does the arrow, so the name stays where it is');
  assert.deepStrictEqual([css(off, 'flexShrink'), css(h, 'whiteSpace'), css(h, 'display')], ['0', 'nowrap', 'flex']);
  // with no words before it, it is as far from the name as they are: an empty line takes no room
  assert.deepStrictEqual([css(off, 'marginLeft'), css(line, 'marginLeft')], ['6px', '6px']);
  assert.notStrictEqual(css(line, 'display'), 'none');
  p.send(state({ needs: needs([], { noGroups: true, off: OFF }) }));
  assert.strictEqual(css(line, 'display'), 'none');
});

test('Enter and Space on the heading fold and open the section', () => {
  const p = page();
  p.send(state({ needs: needs([need()]) }));
  const head = p.d.querySelector('.needs-head'), list = p.d.querySelector('.list.needs');
  p.key('Enter', head);
  assert.deepStrictEqual([list.hidden, head.getAttribute('aria-expanded')], [true, 'false']);
  p.key(' ', head);
  assert.deepStrictEqual([list.hidden, head.getAttribute('aria-expanded')], [false, 'true']);
});

test('Enter on Clear posts clear once and opens nothing, though the row is selected', () => {
  const p = page();
  p.send(state({ needs: needs([need()]) }));
  p.key('ArrowDown');
  assert.strictEqual(p.d.querySelectorAll('.needs .row.selected').length, 1);
  const clear = p.d.querySelector('.needs .row .clear');
  p.key('Enter', clear);
  // a real button turns Enter into a click; jsdom doesn't
  clear.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true }));
  assert.deepStrictEqual(p.posted.filter((m) => m.type === 'clear' || m.type === 'open'), [{ type: 'clear', key: 'chat:n1', at: '2026-11-17T11:00:00Z' }]);
});

test('the tab in front selects its Chats row only, not its Needs you row', () => {
  const p = page();
  p.send(state({ needs: needs([need({ key: 'chat:a', ref: { kind: 'chat', id: 'a' } })]), chats: [row({ id: 'a' })] }));
  p.send({ type: 'front', ref: { kind: 'chat', id: 'a' } });
  assert.deepStrictEqual([...p.d.querySelectorAll('.row.selected')].map((r) => r.parentElement.className), ['list chats']);
});

test('a folded Needs you is skipped by the arrow keys', () => {
  const p = page();
  p.send(state({ needs: needs([need({ key: 'chat:a', ref: { kind: 'chat', id: 'a' } })]), chats: [row({ id: 'a' }), row({ id: 'b' })] }));
  p.d.querySelector('.needs-head').dispatchEvent(new p.w.MouseEvent('click', { bubbles: true }));
  p.key('ArrowDown');
  const sel = [...p.d.querySelectorAll('.row.selected')];
  assert.deepStrictEqual(sel.map((r) => r.parentElement.classList.contains('chats')), [true]);
  assert.strictEqual(sel[0], p.d.querySelector('.chats .row'));
});

test('no Needs you while signed out, or from a host that sends none', () => {
  const p = page();
  p.send(state({ needs: needs([need()]), signIn: { stage: 'signedOut' }, account: null }));
  assert.strictEqual(p.d.querySelector('.needs-head').hidden, true);
  const q = page();
  q.send(state({}));
  assert.deepStrictEqual([q.d.querySelector('.needs-head').hidden, q.d.querySelector('.list.needs').hidden], [true, true]);
});

// ---- Today (note 313): today's meetings above Needs you; times are the machine's, as the page shows them
const T = (h, m) => new Date(2026, 11, 17, h, m).getTime();
const meeting = (o) => Object.assign({ id: 'm', title: 'Meeting', start: T(9, 0), end: T(9, 30), allDay: false, day: null, place: '', online: false, joinable: false, organizer: 'Ann Sample', response: 'accepted' }, o);
const MEETINGS = [
  meeting({ id: 'stand', title: 'Standup', start: T(9, 0), end: T(9, 30), online: true, joinable: true }),
  meeting({ id: 'okr', title: 'OKR weekly review', start: T(10, 0), end: T(10, 30), online: true, joinable: true, organizer: 'Bo Example' }),
  meeting({ id: 'acme', title: 'Acme sync', start: T(11, 0), end: T(11, 30), place: 'Room 4B', response: 'tentative' }),
  meeting({ id: 'off', title: 'Acme offsite', start: T(0, 0), end: T(24, 0), allDay: true, day: '2026-12-17' }),
];
const calendar = (o) => Object.assign({ show: true, access: 'allowed', noAccess: null, meetings: MEETINGS, error: null, day: '2026-12-17' }, o);
const signedInWith = (cal, o) => state(Object.assign({ signIn: null, account: { username: 'ann@example.com', method: 'editor' }, calendar: cal }, o));
const todayRows = (p) => [...p.d.querySelectorAll('.list.today .row')];
const fold = (p) => click(p, p.d.querySelector('.today-head'));

test('Today sits above Needs you; hidden when calendar.show is false or signed out', () => {
  const p = page({ now: T(10, 10) });
  p.send(signedInWith(calendar(), { needs: needs([need()]) }));
  const head = p.d.querySelector('.section.today-head'), list = p.d.querySelector('.list.today');
  assert.deepStrictEqual([head.hidden, list.hidden], [false, false]);
  assert.strictEqual([...p.d.querySelectorAll('.section:not([hidden])')][0], head, 'the first section');
  assert.ok(head.compareDocumentPosition(p.d.querySelector('.needs-head')) & p.w.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.strictEqual(list.nextElementSibling, p.d.querySelector('.needs-head'));
  assert.deepStrictEqual([head.getAttribute('role'), head.tabIndex, head.getAttribute('aria-expanded')], ['button', 0, 'true']);
  assert.strictEqual(head.querySelector('.twisty').textContent, '⌄');
  assert.ok(head.textContent.startsWith('⌄Today'));
  assert.strictEqual(head.querySelector('button.today-calendar').textContent, 'Calendar ↗');
  assert.match(CSS, /\.section \.today-calendar \{[^}]*text-transform: none/, 'not in capitals, as the heading is');
  assert.match(CSS, /\.section \.today-next \{[^}]*margin: 0 8px 0 6px/, 'a cut title keeps a gap before the link');
  p.send(signedInWith(calendar({ show: false, meetings: [] })));
  assert.deepStrictEqual([head.hidden, list.hidden], [true, true]);
  p.send(state({ signIn: { stage: 'signedOut' }, account: null, calendar: calendar() }));
  assert.deepStrictEqual([head.hidden, list.hidden], [true, true]);
  p.send(state({}));
  assert.deepStrictEqual([head.hidden, list.hidden], [true, true], 'a host that sends none');
});

test('open: time, title, · place, Join only when joinable, All day first; past faded, the now line, the current one highlighted', () => {
  const p = page({ now: T(10, 10) });
  p.send(signedInWith(calendar()));
  const rows = todayRows(p);
  assert.deepStrictEqual(rows.map((r) => r.querySelector('.time').textContent), ['All day', '9:00', '10:00', '11:00']);
  assert.deepStrictEqual(rows.map((r) => r.querySelector('.name').textContent), ['Acme offsite', 'Standup', 'OKR weekly review', 'Acme sync']);
  assert.deepStrictEqual(rows.map((r) => r.querySelector('.place') && r.querySelector('.place').textContent), [null, null, null, '· Room 4B']);
  assert.deepStrictEqual(rows.map((r) => !!r.querySelector('button.join')), [false, false, true, false], 'an ended meeting has no Join');
  assert.strictEqual(rows[2].querySelector('button.join').textContent, 'Join');
  assert.deepStrictEqual(rows.map((r) => r.classList.contains('past')), [false, true, false, false]);
  assert.deepStrictEqual(rows.map((r) => r.classList.contains('now')), [false, false, true, false]);
  const line = p.d.querySelector('.list.today .now-line');
  assert.ok(line, 'the now line');
  assert.strictEqual(line.previousElementSibling, rows[1], 'after the last past meeting');
  assert.strictEqual(line.nextElementSibling, rows[2], 'before the next');
  assert.ok(/\.row\.meeting\.past[^{]*\{[^}]*opacity/.test(CSS), 'past faded');
  assert.ok(/\.row\.meeting\.now[^{]*\{[^}]*background:\s*var\(--vscode-/.test(CSS), 'the current one highlighted');
  assert.ok(/\.now-line[^{]*\{[^}]*border-top:[^;}]*var\(--vscode-/.test(CSS), 'a thin line');
  p.send(signedInWith(calendar({ meetings: [meeting({ id: 'late', title: 'Late', start: T(14, 30), end: T(15, 0) })] })));
  assert.strictEqual(p.d.querySelector('.list.today .time').textContent, '2:30', '12-hour, no AM/PM');
  assert.strictEqual(p.d.querySelector('.list.today .now-line'), null, 'nothing past: no line');
  p.send(signedInWith(calendar({ meetings: [] })));
  fold(p);   // nothing left folds it by itself; opened, it says so
  assert.strictEqual(p.d.querySelector('.list.today .empty').textContent, 'Nothing left today');
});

test('Join goes from a meeting when it ends; the minute tick takes it off', () => {
  const p = page({ now: T(10, 20) });
  p.send(signedInWith(calendar()));
  const joins = () => todayRows(p).map((r) => !!r.querySelector('button.join'));
  assert.deepStrictEqual(joins(), [false, false, true, false]);
  p.at(T(10, 30)); p.tick();
  assert.deepStrictEqual(joins(), [false, false, false, false], 'at its end, no Join');
});

const OFF_ROWS = [{ id: '8', state: 'approved', text: 'Time off Dec 30', said: 'approved', tip: 'Your time off was approved' }, { id: '9', state: 'waiting', text: 'Time off Jan 4', said: 'waiting for approval', tip: 'Click for its day' }];
test('time off in Today: what he is to be told stands first, what waits last, and a click opens its day', () => {
  const p = page({ now: T(9, 45) }); p.send(signedInWith(calendar({ timeOff: OFF_ROWS })));
  const rows = todayRows(p), off = rows.filter((r) => r.classList.contains('time-off'));
  assert.deepStrictEqual([rows.indexOf(off[0]), rows.indexOf(off[1]), off.map((r) => r.querySelector('.line').textContent)], [0, rows.length - 1, ['Time off Dec 30· approved×', 'Time off Jan 4· waiting for approval']]);
  assert.deepStrictEqual([off.map((r) => r.classList.contains('told')), off.map((r) => r.title)], [[true, false], ['Your time off was approved', 'Click for its day']]);
  click(p, off[0].querySelector('.name')); click(p, off[1].querySelector('.name')); assert.deepStrictEqual(todayRows(p).filter((r) => r.classList.contains('selected')).map((r) => r.dataset.timeOff), ['9']);
  click(p, off[0].querySelector('button.seen'));
  assert.deepStrictEqual(p.posted.filter((m) => /TimeOff$/.test(m.type)), [{ type: 'openTimeOff', id: '8' }, { type: 'openTimeOff', id: '9' }, { type: 'seeTimeOff', id: '8' }]);
});

test('time off in Today: two to tell and two that wait are four lines, and × has a name', () => {
  const p = page({ now: T(9, 45) }); p.send(signedInWith(calendar({ timeOff: [...OFF_ROWS, { ...OFF_ROWS[0], id: '10' }, { ...OFF_ROWS[1], id: '11' }] })));
  assert.deepStrictEqual(todayRows(p).map((r) => r.dataset.timeOff).filter(Boolean), ['8', '10', '9', '11']);
  assert.strictEqual(p.d.querySelector('button.seen').getAttribute('aria-label'), 'Dismiss');
});

test('time off in Today: folded, by him or by itself, it still shows what he is to be told, and only that', () => {
  const shown = (p) => [p.d.querySelector('.list.today').hidden, todayRows(p).map((r) => r.dataset.timeOff || 'meeting')];
  const late = page({ now: T(20, 0) }); late.send(signedInWith(calendar({ timeOff: OFF_ROWS }))); assert.deepStrictEqual(shown(late), [false, ['8']]);
  late.send(signedInWith(calendar({ timeOff: [OFF_ROWS[1]] }))); assert.deepStrictEqual(shown(late), [true, []]);
  const his = page({ now: T(8, 0), saved: { todayClosed: true } }); his.send(signedInWith(calendar({ timeOff: OFF_ROWS }))); assert.deepStrictEqual(shown(his), [false, ['8']]);
  his.send(signedInWith(calendar({ access: 'notAsked', timeOff: OFF_ROWS }))); assert.deepStrictEqual(shown(his), [true, []]);
});

test('nothing left today folds Today by itself; opened then, it stays open that day; the next day, his own fold again', () => {
  const ended = [meeting({ id: 'a', title: 'A', start: T(9, 0), end: T(9, 30), online: true, joinable: true })];
  const p = page({ now: T(9, 10) });
  p.send(signedInWith(calendar({ meetings: ended })));
  const list = p.d.querySelector('.list.today'), head = p.d.querySelector('.today-head');
  assert.strictEqual(list.hidden, false, 'open while a meeting is still to come');
  p.at(T(9, 30)); p.tick();
  assert.deepStrictEqual([list.hidden, head.getAttribute('aria-expanded'), head.querySelector('.today-next').textContent], [true, 'false', '· nothing left']);
  assert.ok(!p.saved() || p.saved().todayClosed === undefined, 'his own fold is untouched');
  fold(p);
  assert.strictEqual(list.hidden, false, 'opened');
  p.at(T(16, 0)); p.tick(); p.send(signedInWith(calendar({ meetings: ended })));
  assert.strictEqual(list.hidden, false, 'stays open the rest of the day');
  const q = page({ now: T(17, 0), saved: p.saved() });
  q.send(signedInWith(calendar({ meetings: ended })));
  assert.strictEqual(q.d.querySelector('.list.today').hidden, false, 'and across a reload that day');
  fold(p);
  assert.strictEqual(list.hidden, true, 'folded again by hand');
  assert.strictEqual(p.saved().todayClosed, undefined, 'still not his own fold');
  const next = new Date(2026, 11, 18, 9, 0).getTime();
  const r = page({ now: next, saved: q.saved() });
  r.send(signedInWith(calendar({ day: '2026-12-18', meetings: [] })));
  assert.strictEqual(r.d.querySelector('.list.today').hidden, true, 'the next day, nothing on: folded by itself again');
  r.send(signedInWith(calendar({ day: '2026-12-18', meetings: [meeting({ id: 'b', start: next + 3600000, end: next + 5400000 })] })));
  assert.strictEqual(r.d.querySelector('.list.today').hidden, false, 'something to come: open, as he left it');
  const s = page({ now: T(8, 0), saved: { todayClosed: true } });
  s.send(signedInWith(calendar()));
  assert.strictEqual(s.d.querySelector('.list.today').hidden, true, 'his own fold holds with meetings to come');
});

test('his own fold opened again while meetings are to come: once they end, Today folds by itself', () => {
  const p = page({ now: T(9, 10) });
  p.send(signedInWith(calendar({ meetings: [meeting({ id: 'a', title: 'A', start: T(9, 0), end: T(9, 30) })] })));
  const list = p.d.querySelector('.list.today');
  fold(p); fold(p);
  assert.strictEqual(list.hidden, false, 'folded by hand, then opened');
  p.at(T(9, 30)); p.tick();
  assert.deepStrictEqual([list.hidden, p.d.querySelector('.today-head .today-next').textContent], [true, '· nothing left'],
    'it ended: folded by itself, as any day');
});

test('before calendar access, Today is not folded by itself', () => {
  const p = page({ now: T(8, 0) });
  p.send(signedInWith(calendar({ access: 'notAsked', meetings: [] })));
  assert.strictEqual(p.d.querySelector('.list.today').hidden, false, 'Allow calendar stays in sight');
});

test('folded: the heading reads Today · next 10:00 OKR weekly review, or · nothing left', () => {
  const p = page({ now: T(9, 45) });
  p.send(signedInWith(calendar()));
  const next = p.d.querySelector('.today-head .today-next');
  assert.strictEqual(next.textContent, '', 'open: no next on the heading');
  fold(p);
  assert.strictEqual(p.d.querySelector('.list.today').hidden, true);
  assert.strictEqual(p.d.querySelector('.today-head').getAttribute('aria-expanded'), 'false');
  assert.strictEqual(p.d.querySelector('.today-head .twisty').textContent, '›');
  assert.strictEqual(next.textContent, '· next 10:00 OKR weekly review');
  p.at(T(11, 45)); p.send(signedInWith(calendar()));
  assert.strictEqual(next.textContent, '· nothing left', 'the all-day event is no next');
});

test("folded: the heading's tooltip lists the meetings still to come, the current one with (now), no heading line, all-day left out; none: Nothing left today", () => {
  const p = page({ now: T(10, 10) });
  p.send(signedInWith(calendar()));
  const head = p.d.querySelector('.today-head');
  assert.strictEqual(head.title, '', 'open: no tooltip');
  fold(p);
  assert.strictEqual(head.title, '10:00–10:30  OKR weekly review  (now)\n11:00–11:30  Acme sync · Room 4B');
  p.send(signedInWith(calendar({ meetings: [meeting({ id: 'd', title: 'Design review', start: T(14, 30), end: T(15, 0) })] })));
  assert.strictEqual(head.title, ' 2:30– 3:00  Design review', 'each time padded to 5');
  p.at(T(15, 30)); p.send(signedInWith(calendar({ meetings: [meeting({ id: 'd', title: 'Design review', start: T(14, 30), end: T(15, 0) })] })));
  assert.strictEqual(head.title, 'Nothing left today');
});

test("a row's tooltip: title, time range, place, organizer, online or not, the answer", () => {
  const p = page({ now: T(8, 0) });
  p.send(signedInWith(calendar()));
  const rows = todayRows(p);
  assert.strictEqual(rows[2].title, 'OKR weekly review\n10:00–10:30\nOrganizer: Bo Example\nOnline meeting\nAccepted');
  assert.strictEqual(rows[3].title, 'Acme sync\n11:00–11:30\nRoom 4B\nOrganizer: Ann Sample\nNot an online meeting\nTentative');
  assert.strictEqual(rows[0].title, 'Acme offsite\nAll day\nOrganizer: Ann Sample\nNot an online meeting\nAccepted');
  p.send(signedInWith(calendar({ meetings: [meeting({ response: 'none' }), meeting({ id: 'n', response: 'organizer' })] })));
  assert.deepStrictEqual(todayRows(p).map((r) => r.title.split('\n').at(-1)), ['Not answered', "You're the organizer"]);
});

test('clicks post openMeeting, Join posts joinMeeting (and not openMeeting), Calendar ↗ posts openCalendar, Enter folds', () => {
  const p = page({ now: T(8, 0) });
  p.send(signedInWith(calendar()));
  const calls = () => p.posted.filter((m) => /Meeting|Calendar/.test(m.type));
  click(p, todayRows(p)[3].querySelector('.name'));
  assert.deepStrictEqual(calls(), [{ type: 'openMeeting', id: 'acme' }]);
  p.posted.length = 0;
  click(p, todayRows(p)[2].querySelector('button.join'));
  assert.deepStrictEqual(calls(), [{ type: 'joinMeeting', id: 'okr' }]);
  p.posted.length = 0;
  click(p, p.d.querySelector('button.today-calendar'));
  assert.deepStrictEqual(calls(), [{ type: 'openCalendar' }]);
  assert.strictEqual(p.d.querySelector('.list.today').hidden, false, 'Calendar ↗ folds nothing');
  const head = p.d.querySelector('.today-head');
  p.key('Enter', head);
  assert.deepStrictEqual([p.d.querySelector('.list.today').hidden, head.getAttribute('aria-expanded')], [true, 'false']);
  p.key(' ', head);
  assert.strictEqual(p.d.querySelector('.list.today').hidden, false);
  p.posted.length = 0;
  p.key('ArrowUp'); p.key('Enter');   // from Acme sync, selected by the click above
  assert.deepStrictEqual(calls(), [{ type: 'openMeeting', id: 'okr' }], 'the arrow keys reach the meetings too');
  p.posted.length = 0;
  p.key('Enter', todayRows(p)[2].querySelector('button.join'));
  assert.deepStrictEqual(calls(), [], 'Enter on Join is its click (a real button makes one), not the selected row');
});

test('tentative meetings in italics', () => {
  const p = page({ now: T(8, 0) });
  p.send(signedInWith(calendar()));
  assert.deepStrictEqual(todayRows(p).map((r) => r.classList.contains('tentative')), [false, false, false, true]);
  assert.ok(/\.row\.meeting\.tentative[^{]*\{[^}]*font-style:\s*italic/.test(CSS));
});

test("access notAsked shows Allow calendar; refused shows Calendar wasn't allowed. with Try again; noAccess shows its text and no button", () => {
  const p = page({ now: T(8, 0) });
  p.send(signedInWith(calendar({ access: 'notAsked', meetings: [] })));
  const list = p.d.querySelector('.list.today');
  assert.strictEqual(p.d.querySelector('.today-head').hidden, false);
  click(p, btn(p, 'Allow calendar'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'allowCalendar' });
  p.send(signedInWith(calendar({ access: 'asking', meetings: [] })));
  assert.strictEqual(list.textContent, 'Asking…');
  assert.strictEqual(list.querySelector('button'), null);
  p.send(signedInWith(calendar({ access: 'refused', meetings: [] })));
  assert.ok(list.textContent.startsWith("Calendar wasn't allowed."));
  click(p, btn(p, 'Try again'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'allowCalendar' });
  p.send(signedInWith(calendar({ access: 'noAccess', noAccess: "Your company's app doesn't include calendar access.", meetings: [] })));
  assert.strictEqual(list.textContent, "Your company's app doesn't include calendar access.");
  assert.strictEqual(list.querySelector('button'), null);
  assert.strictEqual(list.querySelector('.row'), null);
});

test('Calendar ↗ shows only once calendar access is allowed', () => {
  const p = page({ now: T(8, 0) });
  const link = () => p.d.querySelector('button.today-calendar');
  for (const access of ['notAsked', 'asking', 'refused', 'noAccess']) {
    p.send(signedInWith(calendar({ access, meetings: [] })));
    assert.strictEqual(link().hidden, true, access);
  }
  p.send(signedInWith(calendar()));
  assert.strictEqual(link().hidden, false, 'allowed');
});

test("error shows Couldn't refresh the calendar under the heading", () => {
  const p = page({ now: T(8, 0) });
  p.send(signedInWith(calendar({ error: "Couldn't refresh the calendar" })));
  const err = p.d.querySelector('.list.today .today-error');
  assert.strictEqual(err.textContent, "Couldn't refresh the calendar");
  assert.strictEqual(p.d.querySelector('.list.today').firstElementChild, err, 'first under the heading');
  assert.strictEqual(todayRows(p).length, 4, 'what was shown stays');
  p.send(signedInWith(calendar()));
  assert.strictEqual(p.d.querySelector('.today-error'), null, 'a good read clears it');
});

test('the minute tick moves the now line and the next without posting', () => {
  const p = page({ now: T(9, 45) });
  p.send(signedInWith(calendar()));
  assert.ok(p.timers.some((t) => t.ms === 60000), 'a minute timer');
  const line = () => p.d.querySelector('.list.today .now-line').previousElementSibling.querySelector('.name').textContent;
  const nowRow = () => { const r = p.d.querySelector('.list.today .row.now'); return r && r.querySelector('.name').textContent; };
  assert.deepStrictEqual([line(), nowRow()], ['Standup', null]);
  const n = p.posted.length;
  p.at(T(10, 10)); p.tick();
  assert.deepStrictEqual([line(), nowRow()], ['Standup', 'OKR weekly review']);
  p.at(T(10, 40)); p.tick();
  assert.deepStrictEqual([line(), nowRow()], ['OKR weekly review', null]);
  fold(p);
  assert.strictEqual(p.d.querySelector('.today-next').textContent, '· next 11:00 Acme sync');
  p.at(T(11, 40)); p.tick();
  assert.strictEqual(p.d.querySelector('.today-next').textContent, '· nothing left');
  assert.strictEqual(p.posted.length, n, 'nothing posted');
});

test('the fold is kept across reloads', () => {
  const p = page({ now: T(8, 0) });
  p.send(signedInWith(calendar()));
  fold(p);
  assert.strictEqual(p.saved().todayClosed, true);
  const q = page({ now: T(8, 0), saved: p.saved() });
  q.send(signedInWith(calendar()));
  assert.deepStrictEqual([q.d.querySelector('.list.today').hidden, q.d.querySelector('.today-head').getAttribute('aria-expanded')], [true, 'false']);
  fold(q);
  assert.strictEqual(q.saved().todayClosed, false);
});

test('a row draws a bell for on and a crossed bell for off, none when bell is null', () => {
  const p = page({ now: T(8, 0) });
  p.send(signedInWith(calendar({ meetings: [
    meeting({ id: 'a', title: 'A', joinable: true, bell: 'on' }),
    meeting({ id: 'b', title: 'B', joinable: true, bell: 'off' }),
    meeting({ id: 'c', title: 'C', bell: 'seriesOff' }),
    meeting({ id: 'd', title: 'D', joinable: true, bell: null }),
    meeting({ id: 'e', title: 'E', joinable: true }),
  ] })));
  const rows = todayRows(p);
  const bell = (r) => r.querySelector('button.bell');
  assert.deepStrictEqual([bell(rows[0]).classList.contains('codicon-bell'), bell(rows[0]).getAttribute('aria-label')], [true, 'Remind me']);
  assert.deepStrictEqual([bell(rows[1]).classList.contains('codicon-bell-slash'), bell(rows[1]).getAttribute('aria-label')], [true, 'No reminders']);
  assert.deepStrictEqual([bell(rows[2]).classList.contains('codicon-bell-slash'), bell(rows[2]).getAttribute('aria-label')], [true, 'No reminders']);
  assert.deepStrictEqual([bell(rows[3]), bell(rows[4])], [null, null]);
  const SHAPE = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 1.5a4 4 0 0 0-4 4v2.6L2.8 10.5V12h10.4v-1.5L12 8.1V5.5a4 4 0 0 0-4-4zM6.5 13a1.5 1.5 0 0 0 3 0z" fill="currentColor"></path>';
  assert.deepStrictEqual([0, 1].map((i) => [bell(rows[i]).title, bell(rows[i]).innerHTML]),
    [['Remind me', SHAPE + '</svg>'], ['No reminders', SHAPE + '<path d="M2 2l12 12" stroke="currentColor" stroke-width="1.5"></path></svg>']], 'drawn here, as the pages load no icon font');
  assert.deepStrictEqual([...bell(rows[1]).querySelectorAll('*')].map((e) => e.namespaceURI), Array(3).fill('http://www.w3.org/2000/svg'), 'a drawing to the browser too');
  assert.strictEqual(bell(rows[0]).nextElementSibling, rows[0].querySelector('button.join'), 'the bell is right before Join');
  assert.ok(bell(rows[2]) && !rows[2].querySelector('button.join'), 'no Join: the bell still shows');
});

test('clicking the bell posts {type:bell, id, does} and not openMeeting: silence, or unsilence for one silenced by itself, in a series too', () => {
  const p = page({ now: T(8, 0) });
  p.send(signedInWith(calendar({ meetings: [
    meeting({ id: 'a', title: 'A', joinable: true, bell: 'on' }), meeting({ id: 'b', title: 'B', bell: 'off' }), meeting({ id: 'c', title: 'C', seriesId: 'ser1', bell: 'off' }),
  ] })));
  p.posted.length = 0;
  for (const i of [0, 1, 2]) click(p, todayRows(p)[i].querySelector('button.bell'));
  assert.deepStrictEqual(p.posted.filter((m) => /Meeting|bell/.test(m.type)),
    [{ type: 'bell', id: 'a', does: 'silence' }, { type: 'bell', id: 'b', does: 'unsilence' }, { type: 'bell', id: 'c', does: 'unsilence' }]);
  assert.strictEqual(p.d.querySelector('.bell-asks'), null, 'nothing to ask');
});

// The bell of a meeting in a series asks in place (note 313, "Asked in place"), in a line under the meeting's row.
const sync = (o) => meeting(Object.assign({ id: 'sync', title: 'Acme sync', seriesId: 'ser1', joinable: true, bell: 'on' }, o));
const LUNCH = meeting({ id: 'lunch', title: 'Lunch talk', start: T(12, 0), end: T(13, 0), bell: 'on' });
const bellIn = (p, id = 'sync') => todayRows(p).find((r) => r.dataset.meeting === id).querySelector('button.bell');
const asks = (p) => p.d.querySelector('.bell-asks');
const answers = (p) => [...asks(p).querySelectorAll('button')].map((b) => b.textContent);
const answer = (p, text) => [...asks(p).querySelectorAll('button')].find((b) => b.textContent === text);
const done = (p) => p.posted.filter((m) => /Meeting|bell|open/.test(m.type));
/** A click as the mouse makes it, `nth` of a double click's; whether its press and it went on to what the browser does. */
const mouse = (p, el, nth = 1) => ['mousedown', 'click'].map((type) => el.dispatchEvent(new p.w.MouseEvent(type, { bubbles: true, cancelable: true, detail: nth })));
/** Enter on a button, whose click the browser makes. */
const enter = (p, el) => { el.focus(); p.key('Enter', el); click(p, el); };
/** The page at 8:00 with these meetings and a chat, the bell of Acme sync clicked; p.again(o) sends them again, with `o`. */
function asking(o, others = [LUNCH]) {
  const p = page({ now: T(8, 0) });
  p.again = (now) => p.send(signedInWith(calendar({ meetings: [sync({ ...o, ...now }), ...others] }), { chats: [row({ id: 'a' })] }));
  p.again(); mouse(p, bellIn(p));
  return p;
}
const OKR = sync({ id: 'okr', title: 'OKR weekly review', seriesId: 'ser2', start: T(14, 0), end: T(14, 30) });

test('the bell of a meeting in a series asks in a line under its row, This one or The whole series, with the keyboard on the first', () => {
  const p = asking();
  assert.strictEqual(asks(p).outerHTML, '<div class="bell-asks" data-bell="sync" role="group" aria-label="Silence Acme sync"><span>Silence</span>'
    + '<span class="answers"><button type="button" data-does="silence">This one</button><button type="button" data-does="silenceSeries">The whole series</button></span></div>');
  assert.strictEqual(asks(p).previousElementSibling, todayRows(p)[0]);
  assert.match(CSS, /\.bell-asks button \{[^}]*border: 1px solid var\(--vscode-button-secondaryBorder/, "seen as buttons, also where a theme's have no background");
  assert.strictEqual(p.d.activeElement, answer(p, 'This one'));
  assert.deepStrictEqual([bellIn(p).getAttribute('aria-expanded'), bellIn(p, 'lunch').getAttribute('aria-expanded')], ['true', null], 'and only a bell that asks says it opens something');
  assert.deepStrictEqual([bellIn(p).getAttribute('title'), bellIn(p, 'lunch').title], ['', 'Remind me'], "its own tooltip would lie over the answers, and with no title at all the row's would");
  assert.deepStrictEqual(done(p), [], 'nothing is done yet, and no chat opens');
});

test('an answer silences this one or the series, and the line goes', () => {
  for (const [text, does] of [['This one', 'silence'], ['The whole series', 'silenceSeries']]) {
    const p = asking();
    click(p, answer(p, text));
    assert.deepStrictEqual([done(p), asks(p), bellIn(p).getAttribute('aria-expanded'), bellIn(p).title], [[{ type: 'bell', id: 'sync', does }], null, 'false', 'Remind me'], text);
  }
});

test('a double click on an answer counts once: nothing happens to the meeting that comes under the mouse as the line goes', () => {
  const p = asking({}, [{ ...LUNCH, joinable: true }]), join = () => todayRows(p)[1].querySelector('.join');
  const series = { type: 'bell', id: 'sync', does: 'silenceSeries' }, lunch = { type: 'bell', id: 'lunch', does: 'silence' }, joined = { type: 'joinMeeting', id: 'lunch' };
  mouse(p, answer(p, 'The whole series'));
  for (const [i, el] of [bellIn(p, 'lunch'), join(), todayRows(p)[1]].entries()) {
    assert.deepStrictEqual([mouse(p, el, 2 + i), done(p)], [[false, false], [series]], 'nor does its press select a word, or take the keyboard there');
  }
  mouse(p, bellIn(p, 'lunch')); assert.deepStrictEqual(done(p), [series, lunch], 'the next click counts');
  mouse(p, join()); mouse(p, join(), 2); assert.deepStrictEqual(done(p), [series, lunch, joined, joined], "and so does a double click's second elsewhere");
});

test('a double click on a bell counts once too: the question stays, unanswered, and a meeting of its own stays silenced', () => {
  const p = asking(); mouse(p, bellIn(p)); assert.strictEqual(asks(p), null);
  mouse(p, bellIn(p)); mouse(p, bellIn(p), 2); assert.deepStrictEqual([answers(p).length, done(p)], [2, []]);
  mouse(p, bellIn(p, 'lunch'));
  p.send(signedInWith(calendar({ meetings: [sync(), { ...LUNCH, bell: 'off' }] }))); mouse(p, bellIn(p, 'lunch'), 2);
  assert.deepStrictEqual(done(p), [{ type: 'bell', id: 'lunch', does: 'silence' }]);
});

test('with the series silenced the bell asks Turn the series back on, and nothing else', () => {
  const p = asking({ bell: 'seriesOff' });
  assert.strictEqual(asks(p).outerHTML, '<div class="bell-asks" data-bell="sync" role="group" aria-label="Acme sync"><span class="answers"><button type="button" data-does="unsilenceSeries">Turn the series back on</button></span></div>');
  assert.deepStrictEqual(done(p), []);
  click(p, answer(p, 'Turn the series back on'));
  assert.deepStrictEqual([done(p), asks(p)], [[{ type: 'bell', id: 'sync', does: 'unsilenceSeries' }], null]);
});

test('the bell again, Escape, a click elsewhere and the keyboard leaving the sidebar take the line away, with nothing silenced', () => {
  let p = asking();
  click(p, bellIn(p)); assert.deepStrictEqual([asks(p), done(p)], [null, []], 'the bell again');
  click(p, bellIn(p)); assert.ok(asks(p), 'and once more');
  p.key('Escape', p.d.activeElement);
  assert.deepStrictEqual([asks(p), done(p), p.d.activeElement === bellIn(p)], [null, [], true], 'Escape, with the keyboard back on the bell');
  p = asking(); click(p, p.d.querySelector('.chats .row'));
  assert.deepStrictEqual([asks(p), done(p)], [null, [{ type: 'open', ref: { kind: 'chat', id: 'a' } }]], 'a chat, which opens');
  p = asking(); click(p, bellIn(p, 'lunch'));
  assert.deepStrictEqual([asks(p), done(p)], [null, [{ type: 'bell', id: 'lunch', does: 'silence' }]], "a bell with nothing to ask, which does its own meeting's");
  p = asking(); p.key('Shift'); p.d.hasFocus = () => false; p.w.dispatchEvent(new p.w.Event('blur'));
  assert.deepStrictEqual([asks(p), done(p), p.d.activeElement], [null, [], p.d.body], "the page without the keyboard, which it doesn't call back");
  p = asking(); click(p, asks(p)); click(p, asks(p).firstChild);
  assert.deepStrictEqual([answers(p).length, done(p)], [2, []], 'not a click on its own words, which opens no chat either');
});

test("the bell of another meeting in a series takes the question to its row", () => {
  const p = asking({}, [LUNCH, OKR]);
  click(p, bellIn(p, 'okr'));
  assert.deepStrictEqual([p.d.querySelectorAll('.bell-asks').length, asks(p).previousElementSibling.dataset.meeting], [1, 'okr']);
  assert.deepStrictEqual([bellIn(p).getAttribute('aria-expanded'), bellIn(p, 'okr').getAttribute('aria-expanded')], ['false', 'true']);
  click(p, answer(p, 'The whole series'));
  assert.deepStrictEqual(done(p), [{ type: 'bell', id: 'okr', does: 'silenceSeries' }]);
});

test('an answer by the keyboard, or Escape, leaves it on the bell, and so does the list drawn again', () => {
  const p = asking({}, [LUNCH, OKR]), on = () => p.d.activeElement === bellIn(p, 'okr');
  enter(p, bellIn(p, 'okr')); p.key('Escape', p.d.activeElement); assert.deepStrictEqual([asks(p), on()], [null, true]);
  enter(p, bellIn(p, 'okr')); enter(p, answer(p, 'The whole series'));
  assert.deepStrictEqual([done(p), asks(p), on()], [[{ type: 'bell', id: 'okr', does: 'silenceSeries' }], null, true]);
  const how = [], { focus } = p.w.HTMLElement.prototype;
  p.w.HTMLElement.prototype.focus = function (o) { how.push({ ...o }); focus.call(this, o); };
  p.again(); assert.deepStrictEqual([on(), how], [true, [{ preventScroll: true }]], 'and the list scrolled where it was');
});

test("Escape in the filter's box takes the line away and clears the filter, as it always does, and the keyboard stays there", () => {
  const p = asking(), f = p.d.querySelector('input.filter');
  p.key('/', p.d.activeElement); f.value = 'Chat'; p.key('Escape', f);
  assert.deepStrictEqual([asks(p), f.value, p.d.activeElement === f], [null, '', true]);
});

test('the series silenced in another window takes the question away, and no answer changes under the mouse; it never comes back by itself', () => {
  const p = asking();
  p.again({ bell: 'seriesOff' }); assert.deepStrictEqual([asks(p), bellIn(p).getAttribute('aria-expanded'), done(p)], [null, 'false', []]);
  p.again(); assert.strictEqual(asks(p), null, 'turned back on there');
  mouse(p, bellIn(p)); p.send(signedInWith(calendar({ meetings: [LUNCH] }))); p.again();
  assert.strictEqual(asks(p), null, 'nor for a meeting that was gone and is back');
});

test('the list drawn again, by news or by the minute, leaves the question, and the keyboard where it was in it; the meeting over, it goes', () => {
  const p = asking();
  answer(p, 'The whole series').focus();
  p.again(); assert.strictEqual(p.d.activeElement, answer(p, 'The whole series'), 'news');
  p.tick(); assert.strictEqual(p.d.activeElement, answer(p, 'The whole series'), 'the minute');
  const f = p.d.querySelector('input.filter'); f.focus();
  p.again(); assert.deepStrictEqual([p.d.activeElement === f, answers(p).length], [true, 2], "it doesn't take the keyboard from elsewhere");
  p.at(T(9, 30)); p.tick(); assert.strictEqual(asks(p), null);
});

test('Enter on an answer opens no selected row, and the arrows pass the question by', () => {
  const p = asking();
  p.key('ArrowDown'); p.key('ArrowDown');
  assert.strictEqual(p.d.querySelector('.row.selected').dataset.meeting, 'lunch');
  p.posted.length = 0; p.key('Enter', answer(p, 'This one'));
  assert.deepStrictEqual(done(p), []);
});

test('a question under the meeting that is on leaves the now line after the last one past', () => {
  const p = asking({ start: T(8, 0) }, [meeting({ id: 'early', title: 'Early', start: T(7, 0), end: T(7, 30) }), LUNCH]);
  const line = p.d.querySelector('.now-line');
  assert.deepStrictEqual([line.previousElementSibling.dataset.meeting, line.nextElementSibling.dataset.meeting, asks(p).previousElementSibling.dataset.meeting], ['early', 'sync', 'sync']);
});

test('an ended or all-day meeting draws no bell even when told on', () => {
  const p = page({ now: T(8, 0) });
  p.send(signedInWith(calendar({ meetings: [
    meeting({ id: 'gone', title: 'Gone', start: T(6, 0), end: T(7, 0), bell: 'on' }),
    meeting({ id: 'all', title: 'All', start: T(0, 0), end: T(24, 0), allDay: true, day: '2026-12-17', bell: 'on' }),
    meeting({ id: 'next', title: 'Next', start: T(9, 0), end: T(9, 30), bell: 'on' }),
  ] })));
  assert.deepStrictEqual(todayRows(p).map((r) => !!r.querySelector('button.bell')), [false, false, true]);
});

// Not for you (note 610): the folded rows after the Needs you list
const folded = (o) => need(Object.assign({ key: 'chat:f1', ref: { kind: 'chat', id: 'f1' }, name: 'Ana Silva', preview: 'a thanks or an ok', fold: true, at: '2026-12-18T10:00:00Z' }, o));
const twoFolded = () => [folded(), folded({ key: 'chat:k', ref: { kind: 'chat', id: 'k' }, name: 'Kim Lee', at: '2026-12-18T11:00:00Z' })];

test('Not for you is closed at first, opens on a click, and stays open across a reload', () => {
  const p = page();
  p.send(state({ needs: needs([need()], { folded: twoFolded() }) }));
  const head = p.d.querySelector('.fold-head');
  assert.ok(/Not for you — model's guess/.test(head.textContent) && /2/.test(head.textContent));
  assert.ok(head.compareDocumentPosition(p.d.querySelector('.list.needs')) & p.w.Node.DOCUMENT_POSITION_PRECEDING);
  assert.strictEqual(head.getAttribute('aria-expanded'), 'false');
  assert.strictEqual(p.d.querySelectorAll('.fold-list .row').length, 0);
  assert.strictEqual(head.querySelector('button.clear-all'), null);
  click(p, head);
  const rows = [...p.d.querySelectorAll('.fold-list .row')];
  assert.deepStrictEqual(rows.map((r) => r.querySelector('.preview').textContent), ['a thanks or an ok', 'a thanks or an ok']);
  const nm = rows[0].querySelector('button.needs-me');
  assert.deepStrictEqual([nm.textContent, nm.title, rows[0].dataset.at], ['Needs me', 'Needs me: back to Needs you', '2026-12-18T10:00:00Z']);
  assert.ok(nm.compareDocumentPosition(rows[0].querySelector('button.clear')) & p.w.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.strictEqual(p.saved().foldOpen, true);
  const q = page({ saved: p.saved() });
  q.send(state({ needs: needs([need()], { folded: twoFolded() }) }));
  assert.strictEqual(q.d.querySelectorAll('.fold-list .row').length, 2);
});

test('Needs me posts needsMe and opens nothing; Clear on a fold row posts clear', () => {
  const p = page({ saved: { foldOpen: true } });
  p.send(state({ needs: needs([], { folded: twoFolded() }) }));
  const r = p.d.querySelector('.fold-list .row[data-needs="chat:k"]');
  click(p, r.querySelector('button.needs-me'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'needsMe', key: 'chat:k', at: '2026-12-18T11:00:00Z' });
  click(p, r.querySelector('button.clear'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'clear', key: 'chat:k', at: '2026-12-18T11:00:00Z' });
  assert.strictEqual(p.posted.filter((m) => m.type === 'open').length, 0);
});

test('a tap on a folded row selects it, so its Needs me shows where nothing hovers', () => {
  const p = page({ saved: { foldOpen: true } });
  p.send(state({ needs: needs([], { folded: twoFolded() }) }));
  assert.strictEqual(p.d.querySelectorAll('.fold-list .row.selected').length, 0);
  click(p, p.d.querySelector('.fold-list .row[data-needs="chat:k"]'));
  const sel = [...p.d.querySelectorAll('.row.selected')];
  assert.deepStrictEqual(sel.map((x) => x.dataset.needs), ['chat:k']);
  assert.ok(sel[0].parentElement.classList.contains('fold-list'));
  assert.ok(sel[0].querySelector('button.needs-me'));
});

test('Clear all posts the rows shown, and does not fold the part', () => {
  const p = page({ saved: { foldOpen: true } });
  p.send(state({ needs: needs([], { folded: twoFolded() }) }));
  click(p, p.d.querySelector('.fold-head button.clear-all'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'clearAll', rows: [{ key: 'chat:f1', at: '2026-12-18T10:00:00Z' }, { key: 'chat:k', at: '2026-12-18T11:00:00Z' }] });
  assert.strictEqual(p.d.querySelectorAll('.fold-list .row').length, 2, 'still open');
  const f = p.d.querySelector('input.filter'); f.value = 'Kim'; f.dispatchEvent(new p.w.Event('input', { bubbles: true }));
  assert.strictEqual(p.d.querySelectorAll('.fold-list .row').length, 1);
  click(p, p.d.querySelector('.fold-head button.clear-all'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'clearAll', rows: [{ key: 'chat:k', at: '2026-12-18T11:00:00Z' }] });
});

test('no folded rows: no Not for you line', () => {
  const p = page();
  p.send(state({ needs: needs([need()]) }));
  assert.strictEqual(p.d.querySelector('.fold-head').hidden, true);
  p.send(state({ needs: needs([need()], { folded: [] }) }));
  assert.strictEqual(p.d.querySelector('.fold-head').hidden, true);
  assert.strictEqual(p.d.querySelector('.fold-list').hidden, true);
});

test("the host: clear, needsMe, clearAll and markRead reach their handlers; one without a key, an id or a time doesn't", () => {
  require('./vscodeStub').install();
  const { Sidebar } = require('../src/sidebar');
  const sb = new Sidebar({ fsPath: '/x', path: '/x' });
  const got = [];
  sb.onNeedsMe((m) => got.push(['me', m])); sb.onClearAll((r) => got.push(['all', r]));
  const web = { webview: { options: {}, cspSource: '', postMessage() {}, onDidReceiveMessage(fn) { web.fn = fn; }, asWebviewUri: (u) => u } };
  sb.resolveWebviewView(web, {}, {});
  web.fn({ type: 'needsMe', key: 'chat:k', at: 'T' });
  web.fn({ type: 'needsMe', at: 'T' }); web.fn({ type: 'needsMe', key: 'chat:k' });
  web.fn({ type: 'clearAll', rows: [{ key: 'a', at: 'T' }, { key: 'b' }, null, { at: 'T' }] });
  web.fn({ type: 'clearAll' });
  web.fn({ type: 'clearAll', rows: Array.from({ length: 250 }, (_, i) => ({ key: 'k' + i, at: 'T' })) });
  assert.deepStrictEqual(got.slice(0, 2), [['me', { key: 'chat:k', at: 'T' }], ['all', [{ key: 'a', at: 'T' }]]]);
  assert.strictEqual(got.length, 3);
  assert.strictEqual(got[2][1].length, 200);
  got.length = 0;
  sb.onClear((m) => got.push(m));
  for (const m of [{ key: 'chat:k', at: 'T' }, { key: 'chat:k' }, { at: 'T' }, { key: 1, at: 'T' }, { key: 'chat:k', at: 1 }]) web.fn(Object.assign({ type: 'clear' }, m));
  assert.deepStrictEqual(got, [{ key: 'chat:k', at: 'T' }]);
  got.length = 0;
  sb.onMarkRead((m) => got.push(m));
  for (const m of [{ id: 'k', at: 'T' }, { id: 'k' }, { at: 'T' }, { id: 1, at: 'T' }, { id: 'k', at: 1 }]) web.fn(Object.assign({ type: 'markRead' }, m));
  assert.deepStrictEqual(got, [{ id: 'k', at: 'T' }]);
});

// the side bar dragged closed (note 101, 2026-12-20): the host hears when the view is at the side bar's
// minimum width, so it can tell a drag that shut the side bar from Ctrl+B
test("the host hears when the view is at the side bar's minimum width, and when it is wide again", () => {
  const p = page();
  const narrow = () => p.posted.filter((m) => m.type === 'sideBarNarrow').map((m) => m.narrow);
  const width = (w) => { p.w.innerWidth = w; p.w.dispatchEvent(new p.w.Event('resize')); };
  assert.deepStrictEqual(narrow(), [], 'wide at load: nothing to say');
  width(170); width(172);
  assert.deepStrictEqual(narrow(), [true], 'at the minimum, said once');
  width(0);
  assert.deepStrictEqual(narrow(), [true], 'hidden is no width');
  width(300);
  assert.deepStrictEqual(narrow(), [true, false], 'wide again');
  width(0);
  assert.deepStrictEqual(narrow(), [true, false], 'hidden from wide, as Ctrl+B does: nothing said');
  const n = page({ width: 176 });
  assert.deepStrictEqual(n.posted.filter((m) => m.type === 'sideBarNarrow').map((m) => m.narrow), [true], 'at the minimum when loaded: said at once');
});

// A click is a press and a release on the same row. A state arriving in between rebuilt every row, so the browser
// dropped the click. A state arriving while the button is down waits; the latest is painted just after the click.
test('a state arriving between press and release waits, so the click still opens its chat', async () => {
  const p = page(); p.send(state({ chats: [row({ id: 'a', name: 'Ann' }), row({ id: 'b', name: 'Ben' })] }));
  const press = (t, type, button = 0) => t.dispatchEvent(new p.w.MouseEvent(type, { bubbles: true, button }));
  const rows = () => [...p.d.querySelectorAll('.chats .row')];
  const r = rows()[1];
  press(r, 'pointerdown');
  p.send(state({ chats: [row({ id: 'a', name: 'Ann', unread: true }), row({ id: 'b', name: 'Ben' }), row({ id: 'c', name: 'Cy' })] }));
  assert.ok(r.isConnected, 'the pressed row is still there');
  press(r, 'pointerup'); r.click();
  assert.deepStrictEqual(p.posted.at(-1), { type: 'open', ref: { kind: 'chat', id: 'b' } });
  await new Promise((res) => setTimeout(res, 5));
  assert.strictEqual(rows().length, 3, 'then the latest state is painted');
  // a right-button press holds nothing
  press(rows()[0], 'pointerdown', 2);
  p.send(state({ chats: [row({ id: 'd', name: 'Di' })] }));
  assert.strictEqual(rows().length, 1);
});
