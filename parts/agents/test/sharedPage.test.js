'use strict';
// The page of a chat in a tab of another window than the one that runs it (note 225): src/webview.js with `shared`,
// over the real page script in jsdom. The test says what comes from the window that runs the chat, and the frame's
// words, which are between the page and the window that shows it. test/page.test.js has the page in a tab of its own.
// a run that stops before it prints 'SHARED PAGE OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'perch-shared-page-'));   // nothing here reads or writes a developer's
const assert = require('assert');
const { JSDOM, VirtualConsole } = require('jsdom');
const { getHtml } = require('../src/webview');

// a page script that throws fails the run, whatever the checks say
let scriptFailed = false;
const virtualConsole = new VirtualConsole(); virtualConsole.on('jsdomError', (e) => { console.error('PAGE SCRIPT ERROR:', (e.detail && e.detail.message) || e.message); scriptFailed = true; });

const SHARED = { window: 'works (desktop)', key: 'k1' }, SID = 's1';
const MODEL = { value: '', label: 'default · Opus 5.5', title: '', efforts: [], defaultEffort: '' };
/** The chat's tab as its window sends it, with `o` over that. */
const tabOf = (o) => ({ id: SID, kind: 'claude', title: 'Rotate the keys', busy: false, attention: false, started: false, icon: 'claude', actualModel: '', backend: '', queued: 0, ide: false, approvals: '',
  model: '', models: [MODEL], effort: '', efforts: [{ value: '', label: 'default' }], fast: false, fastState: '', mode: 'default', modes: ['default', 'plan'], context: null, cache: null, chips: [], waiting: null, ...o });

/**
 * A page and what the test does with it. `shared`: as the window that runs the chat gives it, null for a page of the
 * chat's own; it has got its tab unless `bare`. `out` is all it has said. The clock of a message that waits to be taken
 * stands: late() lets it run out, for each that has one by then (`clocks`). `state` is what it had VS Code keep.
 */
function page({ shared = SHARED, bare = false, tab = {}, state } = {}) {
  const out = [], clocks = new Map(); let id = 0;
  const html = getHtml({ nonce: 'n', cspSource: 'x', shared }).replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '');
  const { window: w } = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole, beforeParse(win) {
    const { setTimeout: later, clearTimeout: stop } = win;
    win.setTimeout = (f, ms, ...a) => { if (ms !== 5000) return later.call(win, f, ms, ...a); clocks.set(--id, f); return id; };
    win.clearTimeout = (x) => { if (!clocks.delete(x)) stop.call(win, x); };
    win.acquireVsCodeApi = () => ({ postMessage: (m) => { out.push(JSON.parse(JSON.stringify(m))); }, setState: (x) => { state = JSON.parse(JSON.stringify(x)); }, getState: () => state });
    win.HTMLElement.prototype.scrollIntoView = () => {};
  } });
  const d = w.document, $ = (s) => d.querySelector(s), $$ = (s) => [...d.querySelectorAll(s)], $input = $('#input');
  const P = {
    w, d, out, clocks, $, $$, $input,
    host: (m) => w.dispatchEvent(new w.MessageEvent('message', { data: m })),
    ev: (ev) => P.host({ type: 'event', sid: SID, ev }),
    frame: (x) => P.host({ type: 'frame', ...x }),
    /** The chat's window says that it has taken the page's messages up to `n`. */
    sent: (n) => P.host({ type: 'sent', sid: SID, n }),
    get state() { return state; },
    tab: { ...tab },
    /** The chat's tab again, with `o` changed from now on. */
    tabs(o) { Object.assign(P.tab, o); P.host({ type: 'tabs', tabs: [tabOf(P.tab)], active: SID, single: true }); },
    late() { for (const [k, f] of clocks) { clocks.delete(k); f(); } },
    /** What it has said of a type, since the last call that asked for that. */
    said(type) { const got = out.filter((m) => m.type === type); for (const m of got) out.splice(out.indexOf(m), 1); return got; },
    type(text) { $input.value = text; $input.dispatchEvent(new w.Event('input', { bubbles: true })); },
    key(k, el = $input) { return el.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); },
    shown: (n) => { for (let x = n; x; x = x.parentElement) if (w.getComputedStyle(x).display === 'none') return false; return !!n; },
    log: () => $$('.log .msg').map((m) => m.textContent),
  };
  if (!bare) P.tabs({});
  return P;
}

const Q = [{ question: 'Which store?', header: 'Store', options: [{ label: 'Redis' }, { label: 'S3' }] }];
const permission = (id, tool = 'Bash') => ({ kind: 'permission', id, tool, input: { command: 'ls' }, hasSuggestions: false });
const question = (id, x = {}) => ({ kind: 'question', id, questions: Q, ...x });
const settled = (id, text, where, x = {}) => ({ kind: 'settled', id, text, where, ...x });
const answers = (a) => ({ questions: Q, answers: a ? { 'Which store?': a } : {} });
/** The cards that `evs` open in P, in their order; and which of them, by their place there, wait in the dock. */
const cards = (P, evs) => { const had = P.$$('.dock .msg'); for (const e of evs) P.ev(e); return P.$$('.dock .msg').filter((x) => !had.includes(x)); };
const docked = (P, list) => P.$$('.dock .msg').map((x) => list.indexOf(x));
/** What a card reads: its class, then its words, or a question's questions with their answers, and the line under. */
const reads = (d) => [d.className, ...(d.classList.contains('ask') ? [[...d.querySelectorAll('.q')].map((q) => [q.querySelector('.t').textContent, q.querySelector('.a').textContent]), [...d.querySelectorAll('.where')].map((x) => x.textContent)] : [d.textContent])];
const line = (text) => ['msg status', text], done = (a, ...where) => ['msg ask done', [['Which store?', a]], where];

// A picture is its name's letters, so that what comes of it can be told; a file, as the chat's window lists it
const image = (name) => ({ mime: 'image/png', data: Buffer.from(name).toString('base64') });
const chip = (name, id = 'c-' + name) => ({ id, name, path: '/acme/' + name, dir: false });
/** Pastes pictures in P's box. */
async function paste(P, ...pics) {
  const all = P.$$('#shots .shot').length + pics.length, e = new P.w.Event('paste', { bubbles: true, cancelable: true });
  e.clipboardData = { items: pics.map((name) => ({ kind: 'file', type: 'image/png', getAsFile: () => new P.w.File([name], name, { type: 'image/png' }) })) };
  P.$input.dispatchEvent(e);
  for (let i = 0; i < 200 && P.$$('#shots .shot').length < all; i++) await new Promise((r) => setTimeout(r));
}
/** Writes in P's box, and presses Enter. Its files stay in the list of the chat's window, as they do till that has put
 *  the message together. */
async function write(P, text, pics = [], files = []) {
  if (files.length) P.tabs({ chips: [...(P.tab.chips || []), ...files.map((f) => chip(f))] });
  if (pics.length) await paste(P, ...pics);
  P.type(text); P.key('Enter');
}
/** Writes messages 1 to `n`, 'm1' with picture 'p1' and file 'f1' and so on; the window that shows P has them all. */
async function writeAll(P, n) { for (let i = 1; i <= n; i++) { await write(P, 'm' + i, ['p' + i], ['f' + i]); P.frame({ got: i }); } P.out.length = 0; }
/** A message as the page says it, `x` with it; and its line, as the chat's window has given it to the agent, or has
 *  queued it. */
const SEND = (n, text, x = {}) => ({ type: 'send', sid: SID, text, n, wantsFront: true, ...x });
const user = (text, n, x = {}) => ({ kind: 'user', text, by: 'k1#' + n, ...x });
const queued = (text, n, x = {}) => user(text, n, { queued: true, qid: 'q' + n, ...x });
const cameBack = (text, ...back) => ({ kind: 'insert', text, back });
const unqueued = (n, x = { quiet: true }) => ({ kind: 'unqueued', qid: 'q' + n, ok: true, ...x });
/** What is in P's box: its words, the pictures and the files, by name. */
const box = (P) => [P.$input.value, P.$$('#shots .shot img').map((x) => x.alt), P.$$('#chips .nm').map((x) => x.textContent)];
const EMPTY = ['', [], []];
const waits = (P) => P.$$('.log .user.queued').map((x) => x.promptText);   // the lines that wait in the chat's queue
/** What the page's styles come to for `sel` is as `looks` has it, but for capitals: jsdom gives some colours in small
 *  letters. */
function looksSo(P, sel, looks) {
  const css = P.w.getComputedStyle(P.$(sel)), small = (o) => JSON.parse(JSON.stringify(o).toLowerCase());
  assert.deepStrictEqual(small(Object.fromEntries(Object.keys(looks).map((k) => [k, css[k]]))), small(looks), sel);
}

(async () => {
  // ---- as its script is there it says which page it is: that can be late, when another has its place already. A page
  // of the chat's own has no such name
  const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  for (const [shared, ready] of [[SHARED, { type: 'ready', zone, key: 'k1' }], [null, { type: 'ready', zone }]]) { const P = page({ shared, bare: true }); assert.deepStrictEqual(P.out, [ready]); P.w.close(); }

  // ---- the band that says it is a remote session, and where the chat runs, in a tab of another window alone. It has
  // the colours of VS Code's own sign of a remote window; a theme of high contrast gives that no ground, and there the
  // line under the band is what parts it from the transcript
  {
    const P = page(), $runs = P.$('#runs'); assert.ok($runs, 'there is a band');
    assert.deepStrictEqual([$runs.textContent, $runs.title, $runs.nextElementSibling.id, P.shown($runs)], ['Remote session · runs in works (desktop)', 'This chat runs in works (desktop). Closing this tab leaves it running.', 'panes', true]);
    looksSo(P, '#runs', { flex: '0 0 auto', padding: '3px 12px', fontSize: '11px', color: 'var(--vscode-statusBarItem-remoteForeground)', background: 'var(--vscode-statusBarItem-remoteBackground)', borderBottom: '1px solid var(--vscode-panel-border)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });
    P.w.close();
    const odd = page({ shared: { window: 'a <b>"works" & co</b> (SSH: x)', key: 'k1' } }), $odd = odd.$('#runs');
    assert.deepStrictEqual([$odd.textContent, $odd.title, $odd.children.length], ['Remote session · runs in a <b>"works" & co</b> (SSH: x)', 'This chat runs in a <b>"works" & co</b> (SSH: x). Closing this tab leaves it running.', 0]);
    odd.w.close();
    const own = page({ shared: null }); assert.deepStrictEqual([own.$('#runs'), own.$('#strip')], [null, null]); own.w.close();
  }

  // ---- a card that was answered in another window closes here, and says what was answered, and where: in a tab of
  // either window
  for (const shared of [SHARED, null]) {
    const P = page({ shared }), { ev } = P, WEB = 'works (browser)';
    const all = cards(P, [permission('p1'), question('q1'), question('q2'), question('q3', { async: true }), permission('p2', 'Write')]); P.out.length = 0;
    ev(settled('p1', 'Bash: allow, in works (browser)', WEB)); assert.deepStrictEqual([reads(all[0]), docked(P, all)], [line('Bash: allow, in works (browser)'), [1, 2, 3, 4]]);
    ev(settled('q1', '', WEB, answers('S3'))); assert.deepStrictEqual([reads(all[1]), docked(P, all)], [done('S3', 'Answered in works (browser)'), [2, 3, 4]]);
    ev(settled('q2', '', WEB, answers())); ev(settled('q3', '', WEB, answers()));
    assert.deepStrictEqual(all.slice(2, 4).map(reads), [line('question skipped, in works (browser)'), line('question dismissed, in works (browser)')]);
    // the others stay, with their buttons, and nothing is said back; an id that isn't here is nobody's
    ev(settled('p9', 'Bash: deny, in works (browser)', WEB));
    assert.deepStrictEqual([docked(P, all), all.map((d) => d.querySelectorAll('button, input').length), P.out], [[4], [0, 0, 0, 0, 2], []]);
    all[4].querySelector('button').click(); assert.deepStrictEqual([P.said('permission'), docked(P, all), P.$('.dock').hidden], [[{ type: 'permission', sid: SID, id: 'p2', decision: 'allow' }], [], true]);
    // with one window alone on the chat none is named: it reads as ever
    const alone = cards(P, [permission('p3'), question('q4'), question('q5'), question('q6', { async: true })]);
    ev(settled('p3', 'Bash: always', '')); ev(settled('q4', '', '', answers('Redis'))); ev(settled('q5', '', '', answers())); ev(settled('q6', '', '', answers()));
    assert.deepStrictEqual([alone.map(reads), docked(P, alone)], [[line('Bash: always'), done('Redis'), line('question skipped'), line('question dismissed')], []]);
    // told everything again, the page reads what the chat keeps
    ev({ kind: 'clear' }); for (const a of ['S3', '']) { ev({ kind: 'answered', ...answers(a), where: WEB }); ev({ kind: 'answered', ...answers(a) }); }
    assert.deepStrictEqual(P.$$('.ask').map(reads), [done('S3', 'Answered in works (browser)'), done('S3'), done('not answered', 'Skipped in works (browser)'), done('not answered')]);
    const { color, fontSize } = P.w.getComputedStyle(P.$('.ask .where')); assert.deepStrictEqual([color, fontSize], ['var(--vscode-descriptionForeground)', '11px']);
    P.w.close();
  }

  // ---- a card answered here, where another answer came first: it says at once what was done here, then what counted
  for (const shared of [SHARED, null]) {
    const P = page({ shared }), { ev } = P, DESK = 'works (desktop)', press = (card, label) => [...card.querySelectorAll('button')].find((b) => b.textContent.startsWith(label)).click();
    const all = cards(P, [permission('p1'), permission('p2'), question('q1'), question('q2'), question('q3')]), [deny, allow, s3, skip, redis] = all;
    press(deny, 'Deny'); assert.deepStrictEqual([reads(deny), docked(P, all)], [line('Bash: deny'), [1, 2, 3, 4]]);
    ev(settled('p1', 'Bash: allow, in works (desktop)', DESK)); assert.deepStrictEqual([reads(deny), docked(P, all)], [line('Bash: allow, in works (desktop)'), [1, 2, 3, 4]]);
    // the first word on it stands, as the first answer does
    ev(settled('p1', 'Bash: always, in works (browser)', 'works (browser)')); assert.deepStrictEqual(reads(deny), line('Bash: allow, in works (desktop)'));
    // a question shows what counted: another answer, one to a question skipped here, or that it was skipped there
    press(s3, 'S3'); press(s3, 'Answer'); assert.deepStrictEqual(reads(s3), done('S3'));
    ev(settled('q1', '', DESK, answers('Redis'))); assert.deepStrictEqual(reads(s3), done('Redis', 'Answered in works (desktop)'));
    press(skip, 'Skip'); assert.deepStrictEqual(reads(skip), line('question skipped'));
    ev(settled('q2', '', DESK, answers('S3'))); assert.deepStrictEqual(reads(skip), done('S3', 'Answered in works (desktop)'));
    press(redis, 'Redis'); press(redis, 'Answer'); ev(settled('q3', '', DESK, answers())); assert.deepStrictEqual([reads(redis), docked(P, all)], [line('question skipped, in works (desktop)'), [1]]);
    // the answer that counted was this page's
    press(allow, 'Allow'); ev(settled('p2', 'Bash: allow, in works (browser)', 'works (browser)')); assert.deepStrictEqual(reads(allow), line('Bash: allow, in works (browser)'));
    // a clear forgets them, open or closed; an id of before is then another card's
    const [open, closed] = cards(P, [permission('p4'), permission('p5')]); press(closed, 'Allow'); ev({ kind: 'clear' });
    for (const id of ['p4', 'p5']) ev(settled(id, 'Bash: deny, in works (desktop)', DESK));
    assert.deepStrictEqual([open.className, reads(closed), P.log(), P.$('.dock').hidden], ['msg perm', line('Bash: allow'), [], true]);
    ev(permission('p5')); ev(settled('p5', 'Bash: deny, in works (desktop)', DESK)); assert.deepStrictEqual(P.log(), ['Bash: deny, in works (desktop)']);
    P.w.close();
  }

  // ---- a message has a number, and no clock of the page's own once the window that shows it has it: the chat's window
  // can take its time
  {
    const P = page();
    P.type('first'); P.key('Enter'); P.type('second'); P.$('#send').click();
    assert.deepStrictEqual([P.said('send'), box(P), P.clocks.size], [[SEND(1, 'first'), SEND(2, 'second')], EMPTY, 2]);
    P.frame({ got: 1 }); P.frame({ got: 2 }); P.type('since'); P.late();
    assert.deepStrictEqual([P.clocks.size, box(P), P.$('#lost').hidden], [0, ['since', [], []], true]);
    // its pictures and files go with it, and out of the box at once: the list of the chat's window has the file till
    // that has put the message together, or for the next one where it is a command of Claude Code's own, which takes
    // none. Each file goes by its path, and not by its id in that list: it may be another list by the time the message
    // is there
    await write(P, '/rename keys', ['p3'], ['f3']); assert.deepStrictEqual([P.said('send'), box(P)], [[SEND(3, '/rename keys', { images: [image('p3')], paths: ['/acme/f3'] })], EMPTY]);
    P.frame({ got: 3 }); P.sent(3); P.tabs({}); assert.deepStrictEqual(box(P), EMPTY);
    P.ev(user('/rename keys', 3)); assert.deepStrictEqual(box(P), ['', [], ['f3']]);
    P.key('Enter'); assert.deepStrictEqual([P.said('send'), box(P)], [[SEND(4, '', { paths: ['/acme/f3'] })], EMPTY]);
    P.key('Enter'); assert.deepStrictEqual(P.said('send'), []);   // nothing is left to send: the file is on its way
    P.w.close();
    const own = page({ shared: null }); own.type('mine'); own.key('Enter'); assert.deepStrictEqual(own.said('send'), [{ type: 'send', sid: SID, text: 'mine' }]); own.w.close();
  }
  // whatever says that the chat's window has it ends that wait as well, for each message that it speaks of
  for (const word of [(P) => P.sent(2), (P) => P.frame({ taken: 2 }), (P) => { P.ev(user('m1', 1)); P.ev(queued('m2', 2)); }, (P) => P.ev(cameBack('', 1, 2))]) {
    const P = page(); await write(P, 'm1'); await write(P, 'm2'); word(P); P.late(); assert.deepStrictEqual([box(P), P.$('#lost').hidden], [EMPTY, true], String(word)); P.w.close();
  }

  // ---- the window that shows the page says nothing of a message: the page has outlived it, as where its extensions
  // were started again. The message is back in the box, as in a tab of its own
  {
    const P = page(); await write(P, 'm1', ['p1'], ['f1']); await write(P, 'm2', ['p2'], ['f2']); await write(P, 'm3', ['p3'], ['f3']); P.out.length = 0;
    P.frame({ got: 1 }); P.type('since'); await paste(P, 'p4');
    P.late(); assert.deepStrictEqual([box(P), P.shown(P.$('#lost')), P.out], [['m2\n\nm3\n\nsince', ['p2', 'p3', 'p4'], ['f2', 'f3']], true, []]);
    P.tabs({ busy: true }); assert.ok(P.shown(P.$('#lost')), 'its tab is told again, of something else: the note stays');
    // that window was slow, no more: what it has after all, or the chat's window has, leaves the box again
    P.frame({ got: 3 }); assert.deepStrictEqual([box(P), P.$('#lost').hidden], [['m2\n\nsince', ['p2', 'p4'], ['f2']], true]);
    P.sent(2); assert.deepStrictEqual(box(P), ['since', ['p4'], []]);
    P.w.close();
    // so does one of a picture alone, which has no words there
    const Q2 = page(); await write(Q2, '', ['p1']); Q2.late(); Q2.type('since'); assert.deepStrictEqual(box(Q2), ['since', ['p1'], []]); Q2.frame({ got: 1 }); assert.deepStrictEqual(box(Q2), ['since', [], []]); Q2.w.close();
    // the list of the chat's window has the file of one that is there, too: as he takes it out, that window is told,
    // and it isn't in the box again once the message goes
    const Q3 = page(); await write(Q3, 'm1', [], ['f1']); Q3.late(); Q3.out.length = 0; Q3.$('#chips .x').click();
    assert.deepStrictEqual([box(Q3), Q3.out.splice(0)], [['m1', [], []], [{ type: 'chipRemove', sid: SID, id: 'c-f1' }]]);
    Q3.key('Enter'); assert.deepStrictEqual([Q3.said('send'), box(Q3)], [[SEND(2, 'm1')], EMPTY]); Q3.w.close();
  }
  // words that he has changed since are his: they stay, with what is beside them. The other messages there are the
  // page's still, wherever they stand: before those or behind them, among more words of his, or where he has moved them
  {
    const P = page(); await write(P, 'm1', ['p1'], ['f1']); await write(P, 'm2', ['p2'], ['f2']); P.late(); P.type('m1\n\nm2, and more');
    P.frame({ got: 2 }); assert.deepStrictEqual(box(P), ['m1\n\nm2, and more', ['p1', 'p2'], ['f1', 'f2']]);
    P.frame({ got: 1 }); assert.deepStrictEqual(box(P), ['m2, and more', ['p2'], ['f2']]);
    P.w.close();
    const LEAVES = [   // what the box has; what it has once m1 is taken after all, and once m2 is
      ['oh, m1\n\nm2', ['oh, m1\n\nm2', 'p1', 'p2'], ['oh, m1', 'p1']], ['m2\n\nsince', ['m2\n\nsince', 'p1', 'p2'], ['since', 'p1']],
      ['m1\n\nbetween\n\nm2', ['between\n\nm2', 'p2'], ['between']], ['before\n\nm1\n\nm2', ['before\n\nm2', 'p2'], ['before']],
      ['before\n\nm1\n\nm2\n\nsince', ['before\n\nm2\n\nsince', 'p2'], ['before\n\nsince']], ['m2\n\nm1', ['m2', 'p2'], ['']], ['m1\n\n\n\nm2\n\n ', ['\n\nm2\n\n ', 'p2'], ['']],
      ...['m1 m2', 'm1\nm2', ''].map((has) => [has, [has, 'p1', 'p2'], [has, 'p1', 'p2']]),
    ];
    for (const [has, ...left] of LEAVES) {
      const Q2 = page(); await write(Q2, 'm1', ['p1']); await write(Q2, 'm2', ['p2']); Q2.late(); Q2.type(has);
      for (const [i, [words, ...pics]] of left.entries()) { Q2.frame({ got: i + 1 }); assert.deepStrictEqual(box(Q2), [words, pics, []], JSON.stringify(has)); }
      Q2.w.close();
    }
    // the chat's window, too, may have taken all of them. What he has chosen among his words stays so
    for (const chosen of ['efor', 'etwee', 'inc']) {
      const Q2 = page(); for (const [i, text] of ['m1', 'm2', 'm3, the longest'].entries()) { await write(Q2, text, ['p' + (i + 1)], ['f' + (i + 1)]); Q2.frame({ got: i + 1 }); }
      Q2.frame({ gone: true }); const has = 'before\n\nm1\n\nm2, please\n\nbetween\n\nm3, the longest\n\nsince'; Q2.type(has); Q2.$input.setSelectionRange(has.indexOf(chosen), has.indexOf(chosen) + chosen.length);
      Q2.frame({ taken: 3 }); assert.deepStrictEqual([box(Q2), Q2.$input.value.slice(Q2.$input.selectionStart, Q2.$input.selectionEnd)], [['before\n\nm2, please\n\nbetween\n\nsince', ['p2'], ['f2']], chosen]);
      Q2.w.close();
    }
    // one is a part of another's words, or has the same: it isn't looked for in those
    for (const [texts, has, ...left] of [[['b', 'a\n\nb'], 'b, please\n\na\n\nb', 'b, please\n\na\n\nb', 'b, please'], [['go', 'go'], 'go\n\ngo, please', 'go, please', 'go, please']]) {
      const Q2 = page(); for (const x of texts) await write(Q2, x); Q2.late(); Q2.type(has);
      for (const [i, x] of left.entries()) { Q2.frame({ got: i + 1 }); assert.strictEqual(Q2.$input.value, x); }
      Q2.w.close();
    }
    const Q3 = page(); for (let i = 0; i < 2; i++) await write(Q3, 'go'); Q3.late(); Q3.type('go\n\ngo, please'); Q3.frame({ got: 2 }); assert.strictEqual(Q3.$input.value, 'go\n\ngo, please'); Q3.w.close();
    // a file that both have stays for the one that is his, till he takes it out
    for (const [has, n] of [['m1, please\n\nm2', 2], ['m1\n\nm2, please', 1]]) {
      const Q2 = page(); for (const i of [1, 2]) { await write(Q2, 'm' + i, [], ['f1']); Q2.frame({ got: i }); Q2.ev(queued('m' + i, i)); Q2.tabs({ chips: [] }); }
      Q2.frame({ gone: true }); Q2.type(has); Q2.sent(n); assert.deepStrictEqual(box(Q2), [`m${3 - n}, please`, [], ['f1']]); Q2.$('#chips .x').click(); Q2.sent(3 - n); Q2.frame({ taken: 2 }); assert.deepStrictEqual(box(Q2), [`m${3 - n}, please`, [], []]);
      Q2.w.close();
    }
  }
  // more of them come back: each to its place among those that stand there, or before all that he has written
  {
    for (const [has, now] of [['before\n\nm2\n\nsince', 'before\n\nm1\n\nm2\n\nm3\n\nsince'], ['m2, please\n\nsince', 'm1\n\nm3\n\nm2, please\n\nsince'], [' ', 'm1\n\nm3']]) {
      const P = page(); for (const n of [1, 2, 3]) await write(P, 'm' + n, ['p' + n], ['f' + n]); P.frame({ got: 1 }); P.frame({ got: 3 }); P.late(); P.type(has); P.$input.setSelectionRange(has.length - 1, has.length);
      P.frame({ gone: true }); assert.deepStrictEqual([box(P)[0], box(P)[1].slice().sort(), box(P)[2].slice().sort(), P.$input.selectionEnd], [now, ['p1', 'p2', 'p3'], ['f1', 'f2', 'f3'], now.length]);
      P.w.close();
    }
  }
  // he has changed one there, and its line says then that it waits in the queue, too: what waits there is another, and
  // is the page's to put back
  {
    const P = page(); await writeAll(P, 1); P.frame({ gone: true }); P.type('m1, please'); P.ev(queued('m1', 1)); assert.deepStrictEqual([box(P), waits(P)], [['m1, please', ['p1'], ['f1']], ['m1']]);
    P.frame({ gone: true }); assert.deepStrictEqual([box(P), waits(P)], [['m1\n\nm1, please', ['p1'], ['f1']], []]); P.w.close();
  }
  // the list of files that he has open by an @ is for the @ that he has typed, wherever that is by now
  for (const [does, now] of [[(P) => P.late(), 'm1\n\nin @/acme/src/'], [(P) => { P.late(); P.type('m1\n\nin @/acme'); P.frame({ got: 1 }); }, 'in @/acme/src/']]) {
    const P = page(); await write(P, 'm1'); P.type('in @/acme');
    const list = () => P.ev({ kind: 'atList', seq: P.said('atQuery').at(-1).seq, items: [{ key: '0', name: 'src', hint: '/acme', dir: true }] }); list(); does(P); if (P.out.some((m) => m.type === 'atQuery')) list();
    P.key('Tab'); assert.strictEqual(P.$input.value, now); P.w.close();
  }
  // and the list of commands for the / : one that he picks takes the place of what he has typed of it, and of nothing
  // else that is in the box by then; also in a tab of the chat's own
  const COMMANDS = { type: 'commands', kind: 'claude', list: ['rename', 'compact'].map((name) => ({ name, description: '', hint: '' })) };
  const caret = (P) => [P.$input.selectionStart, P.$input.selectionEnd, P.d.activeElement.id];
  for (const shared of [SHARED, null]) for (const [comes, now, at = now.length] of [
    [() => {}, '/rename '], [(P) => P.late(), 'see /re now\n\n/rename '], [(P) => { P.late(); P.ev({ kind: 'append', text: 'said' }); }, 'see /re now\n\n/rename said', 21],
    [(P) => { P.late(); P.ev({ kind: 'line', text: 'said' }); }, 'see /re now\n\n/rename \nsaid', 21], [(P) => { P.late(); if (shared) P.frame({ got: 1 }); else P.host({ type: 'sent', sid: SID }); }, '/rename '],
  ]) {
    const P = page({ shared }); P.host(COMMANDS); await write(P, 'see /re now'); P.type('/re'); assert.ok(P.$('#menu'));
    comes(P); P.key('Enter'); assert.deepStrictEqual([P.$input.value, P.$('#menu'), caret(P)], [now, null, [at, at, 'input']]); P.w.close();
  }
  // with none typed, the list opened by its button, it goes ahead of his own words, as it is a command only there. What
  // he has typed of one is no word of his, also with the list closed since; what he types in the list is for that alone
  for (const shared of [SHARED, null]) for (const [typed, now] of [['', '/compact '], ['the api notes', '/compact the api notes'], ['/co', '/compact '], ['/etc/hosts is wrong', '/compact /etc/hosts is wrong'], ['see /com now', '/compact see /com now']]) {
    const P = page({ shared }); P.host(COMMANDS); Object.defineProperty(P.$input, 'scrollHeight', { get: () => 22 + P.$input.value.length });
    const pick = () => { P.$('#t-slash').click(); const f = P.$('#menu .filter'); f.value = 'com'; f.dispatchEvent(new P.w.Event('input')); P.$('#menu .it').click(); return [P.$input.value, caret(P), P.$input.style.height]; };
    const all = (text) => [text, [text.length, text.length, 'input'], 22 + text.length + 'px'];
    P.type(typed); P.key('Escape'); assert.deepStrictEqual(pick(), all(now));
    if (shared) { await write(P, 'm1'); P.type(typed); P.late(); assert.deepStrictEqual(pick(), all('m1\n\n' + now)); }
    P.w.close();
  }
  // what comes for the box meanwhile is no change of his: it goes behind the message, where he types, and a late word
  // still takes that out
  {
    const COMES = [
      [{ kind: 'insert', text: 'said' }, 'one said two'], [cameBack('said', 1), 'one said two'], [{ kind: 'append', text: 'said' }, 'one two said'],
      [{ kind: 'line', text: 'said' }, 'one two\nsaid'], [{ kind: 'fill', text: 'said' }, 'one two\nsaid'], [{ takeBox: { text: 'said', shots: [] } }, 'said\n\none two'],
    ];
    for (const [x, there] of COMES) for (const typed of ['', 'one two']) {
      const P = page(), what = JSON.stringify([x, typed]); await write(P, 'm1'); P.frame({ got: 1 }); await write(P, 'm2');
      P.type(typed); P.$input.setSelectionRange(3, 3); P.late();
      if (x.kind) P.ev(x); else P.frame(x);
      const now = typed ? there : 'said'; assert.strictEqual(P.$input.value, 'm2\n\n' + now, what);
      P.frame({ got: 2 }); assert.strictEqual(P.$input.value, now, what);
      P.w.close();
    }
    // nor does it go into the message, where the caret is in that. At the start of his own words it is in those
    for (const [at, now] of [[1, 'one two said '], [4, 'said one two']]) { const P = page(); await write(P, 'm1'); P.type('one two'); P.late(); P.$input.setSelectionRange(at, at); P.ev({ kind: 'insert', text: 'said ' }); assert.strictEqual(P.$input.value, 'm1\n\n' + now); P.w.close(); }
    // he has words before the messages there, or between them: what goes in where the caret is goes in those, and in
    // the place of nothing but his own. All else goes behind the last message
    const [insert, append, line, fill] = ['insert', 'append', 'line', 'fill'].map((kind) => ({ kind, text: 'said' })), has = 'a\n\nm1\n\nb\n\nm2', END = [has + '\n\nsaid', 'a\n\nb\n\nsaid'];
    for (const [x, from, to, now, left] of [
      [insert, 1, 1, 'a said\n\nm1\n\nb\n\nm2', 'a said\n\nb'], [insert, 8, 8, 'a\n\nm1\n\nb said\n\nm2', 'a\n\nb said'], [insert, 0, 1, 'said\n\nm1\n\nb\n\nm2', 'said\n\nb'], ...[[], [9]].map((back) => [cameBack('said', ...back), 0, 1, 'a said\n\nm1\n\nb\n\nm2', 'a said\n\nb']),
      ...[[2, 2], [4, 4], [6, 6], [9, 9], [12, 12], [0, 2], [1, 7], [6, 8], [0, 12]].map(([from, to]) => [insert, from, to, ...END]), ...[append, line, fill].map((x) => [x, 1, 1, ...END]),
    ]) {
      const P = page(), what = JSON.stringify([x, from, to]); await write(P, 'm1'); await write(P, 'm2'); P.late(); P.type(has); P.$input.setSelectionRange(from, to);
      P.ev(x); assert.deepStrictEqual([P.$input.value, P.$input.selectionStart, P.$input.selectionEnd], [now, ...Array(2).fill(now.indexOf('said') + 4)], what);
      P.frame({ got: 1 }); P.frame({ got: 2 }); assert.strictEqual(P.$input.value, left, what); P.w.close();
    }
    // the box is as high as all that is in it, each time
    const H = page(), lines = () => H.$input.style.height; Object.defineProperty(H.$input, 'scrollHeight', { get: () => 22 * H.$input.value.split('\n').length });
    await write(H, 'm1'); H.type('since'); H.late(); assert.strictEqual(lines(), '66px'); H.ev(line); assert.strictEqual(lines(), '88px'); H.frame({ got: 1 }); assert.strictEqual(lines(), '44px'); H.w.close();
    // the words that ✎ asked for come as any do
    const E = page(); E.ev(queued('said', 9)); E.$('.unq.edit').click(); await write(E, 'm1'); E.late(); E.ev(unqueued(9, {})); assert.strictEqual(E.$input.value, 'm1\n\nsaid'); E.frame({ got: E.said('send')[0].n }); assert.strictEqual(E.$input.value, 'said'); E.w.close();
  }
  // sent again from the box, it is another message: a late word on the first takes nothing from what is typed since
  {
    const P = page(); await write(P, 'm1', ['p1'], ['f1']); P.late(); P.out.length = 0; P.key('Enter');
    assert.deepStrictEqual([P.said('send'), box(P)], [[SEND(2, 'm1', { images: [image('p1')], paths: ['/acme/f1'] })], EMPTY]);
    P.type('m1'); P.frame({ got: 1 }); P.frame({ got: 2 }); P.sent(1); P.sent(2); P.late(); assert.deepStrictEqual(box(P), ['m1', [], []]);
    P.w.close();
  }
  // several can have more pictures than a message takes: the first eight go, and the others stay in the box for the
  // next. So they do from a box that was handed over, in either page. But for that, a page in a tab of the chat's own
  // sends all that it has, as ever: its window says what it leaves out
  {
    const pics = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => 'p' + (from + i)), images = (P) => P.said('send').map((m) => m.images.length), notes = (P) => P.$$('.log .status').map((x) => x.textContent);
    const two = async (P) => { await write(P, 'm1', pics(1, 5)); await write(P, 'm2', pics(6, 10)); P.late(); P.out.length = 0; assert.deepStrictEqual(box(P), ['m1\n\nm2', pics(1, 10), []]); };
    const P = page(); await two(P); P.key('Enter');
    assert.deepStrictEqual([P.said('send'), box(P), notes(P)], [[SEND(3, 'm1\n\nm2', { images: pics(1, 8).map(image) })], ['', ['p9', 'p10'], []], ['A message takes 8 images; 2 left in the box']]);
    P.late(); assert.deepStrictEqual(box(P), ['m1\n\nm2', pics(1, 10), []]);   // it comes back before them
    P.key('Enter'); P.key('Enter'); assert.deepStrictEqual([P.said('send').at(-1), box(P), notes(P).length], [SEND(5, '', { images: pics(9, 10).map(image) }), EMPTY, 2]);
    P.w.close();
    for (const shared of [SHARED, null]) {
      const to = page({ shared }); to.frame({ takeBox: { text: 'theirs', shots: pics(1, 17).map((name) => ({ ...image(name), name })) } });
      for (let i = 0; i < 3; i++) to.key('Enter'); assert.deepStrictEqual([images(to), box(to)], [[8, 8, 1], EMPTY]); to.w.close();
    }
    const own = page({ shared: null }); await two(own); own.key('Enter'); assert.deepStrictEqual([images(own), box(own), notes(own)], [[10], EMPTY, []]); own.w.close();
  }

  // ---- the next number is above all that the page has sent or was told of: its script may have started again
  {
    const P = page({ bare: true }), next = async () => { await write(P, 'x'); return P.said('send')[0].n; };
    P.sent(5); P.tabs({}); assert.strictEqual(await next(), 6);
    P.frame({ taken: 9 }); assert.strictEqual(await next(), 10);
    P.sent(3); P.frame({ taken: 2 }); assert.deepStrictEqual([await next(), await next()], [11, 12]);
    P.w.close();
    const early = page({ bare: true }); early.frame({ taken: 4 }); early.tabs({}); await write(early, 'x'); assert.strictEqual(early.said('send')[0].n, 5); early.w.close();
  }
  // he can send before anything has told such a script a number, and the chat's window takes none twice: so the page
  // has VS Code keep its last one, with the chat's id. A page of the chat's own has no numbers
  {
    const P = page(); await write(P, 'x'); const first = P.state; await write(P, 'y'); P.tabs({}); assert.deepStrictEqual([P.said('send').map((m) => m.n), first, P.state], [[1, 2], { sid: SID, n: 1 }, { sid: SID, n: 2 }]); P.w.close();
    const anew = page({ state: P.state }); await write(anew, 'z'); assert.deepStrictEqual([anew.said('send')[0].n, anew.state], [3, { sid: SID, n: 3 }]); anew.w.close();
    const own = page({ shared: null, state: { sid: SID } }); await write(own, 'x'); assert.deepStrictEqual([own.said('send')[0].n, own.state], [undefined, { sid: SID }]); own.w.close();
  }
  // where the chat's window has started again as well, that tells no number. The lines of this page's messages do, also
  // of those whose turn has begun: the next one is no other's, neither to the window that has it nor as the chat's goes
  for (const lines of [[user('begun', 2), queued('waits', 1)], [user('begun', 1), queued('waits', 2)]]) {
    const P = page({ tab: { waiting: { text: 'waits until 4:00 PM', offered: false } } }); for (const m of [...lines, { kind: 'user', text: "another's", by: 'k2#9' }, { kind: 'user', text: 'Redis', by: 'k1#0' }]) P.ev(m);
    await write(P, 'x', ['p1']); await write(P, 'y'); const [x, y] = P.said('send').map((m) => m.n); assert.deepStrictEqual([x, y], [3, 4]);
    P.frame({ got: x }); P.late(); assert.deepStrictEqual(box(P), ['y', [], []]);
    P.ev(queued('x', x, { qid: 'qx' })); P.frame({ gone: true }); assert.deepStrictEqual([box(P), waits(P)], [['y', [], []], ['waits', 'x']]);
    P.w.close();
  }

  // ---- the strip, with what the window that shows the page has to say, and a button of its own
  const GONE = { text: 'works (desktop) has closed.', button: { id: 'here', label: 'Open It Here' }, held: true }, SLOW = { text: "works (desktop) isn't answering.", button: null, held: false };
  const METER = { type: 'meter', meter: { vendor: 'Claude', backendLabel: 'sub', level: 'ok', action: 'refresh', lines: [], segments: [] } };
  {
    const P = page({ tab: { busy: true, thread: true, index: true } }); P.host(METER);
    const $strip = P.$('#strip'), inert = () => ['.dock', '#tools', '#meter'].map((s) => P.$(s).hasAttribute('inert'));
    P.ev(permission('p1')); P.ev({ kind: 'user', text: 'theirs', queued: true, qid: 'q8' }); P.ev({ kind: 'text', text: '```\nls\n```' }); P.ev({ kind: 'note', text: 'Signed out.', actions: [{ id: 'in', label: 'Sign In' }] });
    P.tabs({ chips: [chip('f1')], topic: 'keys' }); await paste(P, 'p1', 'p2'); P.out.length = 0;
    const says = () => [P.shown($strip), $strip.querySelector('.say').textContent, P.shown($strip.querySelector('button')), $strip.querySelector('button').textContent];
    assert.deepStrictEqual([P.shown($strip), inert(), P.shown(P.$('.work'))], [false, [false, false, false], true]);
    P.type('/model'); P.frame({ strip: GONE });
    assert.deepStrictEqual([says(), inert(), P.shown(P.$('.work')), $strip.getAttribute('role')], [[true, 'works (desktop) has closed.', true, 'Open It Here'], [true, true, true], false, 'alert']);
    // nothing can be sent, and no button works; typing does, and what is in the box is his to take out
    const buttons = [...P.$$('.log button, .dock button, #tools button, #meter button'), ...P.$$('.topic').filter((x) => x.textContent)]; assert(buttons.length > 12);
    for (const b of buttons) b.click();
    assert.deepStrictEqual([P.$('#menu'), P.$('.topic input')], [null, null]);
    P.key('Enter'); P.type('typed since'); P.key('Enter'); assert.deepStrictEqual([P.out, box(P), docked(P, P.$$('.perm'))], [[], ['typed since', ['p1', 'p2'], ['f1']], [0]]);
    // so does scrolling, and the way to the transcript's end. The list of what runs in the background is hidden, too
    Object.defineProperty(P.$('.log'), 'scrollHeight', { value: 900 }); P.$('.jump').click(); await new Promise((r) => P.w.requestAnimationFrame(r)); assert.strictEqual(P.$('.log').scrollTop, 900);
    P.$('.bgs').hidden = false; assert.strictEqual(P.shown(P.$('.bgs')), false); P.$('.bgs').hidden = true;
    P.$('#shots .x').click(); assert.deepStrictEqual(box(P), ['typed since', ['p2'], ['f1']]);
    P.$('#chips .x').click(); assert.deepStrictEqual(P.said('chipRemove').length, 1);
    $strip.querySelector('button').click(); assert.deepStrictEqual(P.out, [{ type: 'frame', did: 'here' }]); P.out.length = 0;
    // one that holds nothing: another's words, no button, and all works
    P.frame({ strip: SLOW }); assert.deepStrictEqual([says().slice(0, 3), inert(), P.shown(P.$('.work'))], [[true, "works (desktop) isn't answering.", false], [false, false, false], true]);
    P.tabs({ busy: false }); P.$('#send').click(); assert.deepStrictEqual([P.said('send').map((m) => m.text), P.$input.value], [['typed since'], '']);
    P.$('#t-model').click(); P.frame({ strip: SLOW }); assert.ok(P.$('#menu'), 'a list stays open'); P.$('#t-model').click();
    P.frame({ strip: GONE }); P.frame({ got: 1 }); assert.strictEqual(P.shown($strip), true, 'another word says nothing of the strip'); P.frame({ strip: null }); assert.deepStrictEqual([P.shown($strip), inert(), P.shown(P.$('.work'))], [false, [false, false, false], false]);
    P.$('.perm button').click(); P.type('and more'); P.key('Enter'); assert.deepStrictEqual(P.out.map((m) => m.type), ['permission', 'send']);
    P.frame({ strip: SLOW }); looksSo(P, '#strip .say', { flex: '1 1 0%' });
    looksSo(P, '#strip', { display: 'flex', flex: '0 0 auto', alignItems: 'center', gap: '10px', margin: '0px 8px 4px', padding: '6px 10px', borderRadius: '8px', background: 'var(--vscode-inputValidation-warningBackground, transparent)', fontSize: '12px' });
    looksSo(P, '#strip button', { fontSize: '11px', background: 'var(--vscode-button-background)', color: 'var(--vscode-button-foreground)' });
    for (const s of ['.dock', '#tools', '#meter']) looksSo(P, s, { opacity: '1' });
    P.frame({ strip: GONE }); for (const s of ['.dock', '#tools', '#meter']) looksSo(P, s, { opacity: '0.5' });
    P.w.close();
    // what stands open closes as a strip comes that holds the page: a list, the phases' card, and the secret check's
    // own strip. So does the topic's box, saving nothing. A page that has no tab yet is held from the start
    const Q2 = page({ bare: true, tab: { topic: 'keys' } }); Q2.frame({ strip: GONE }); Q2.tabs({}); assert.deepStrictEqual([Q2.$('.dock').hasAttribute('inert'), Q2.$('#tools').hasAttribute('inert')], [true, true]);
    Q2.frame({ strip: null }); Q2.host(METER); Q2.ev({ kind: 'text', text: 'Done.' }); Q2.type(['the key is ghp_', 'q7Rt9LmX2vB8nK4wZ6yH', '1sD5fG3jP0aUe4Wm'].join('')); Q2.key('Enter'); Q2.$$('.topic').find((x) => x.textContent).click(); Q2.$('#t-model').click(); Q2.$('#meter .phase').dispatchEvent(new Q2.w.MouseEvent('mouseenter'));
    const open = () => [!Q2.$('#secret').hidden, !!Q2.$('#menu'), !!Q2.$('.topic input'), !Q2.$('.phasecard').hidden]; Q2.$('.topic input').value = 'locks'; Q2.out.length = 0; assert.deepStrictEqual(open(), [true, true, true, true]);
    Q2.frame({ strip: GONE }); assert.deepStrictEqual([open(), Q2.out], [[false, false, false, false], []]);
    Q2.w.close();
  }

  // ---- the chat's window has gone: what the page had sent and no turn had is in the box again, before what was typed
  // since, with its pictures and its files, which are the page's own from now on
  {
    const P = page(); await writeAll(P, 4);
    // the first has begun, the second waits in the queue, the third came back, and of the fourth nothing was heard
    P.sent(3); P.tabs({ chips: [chip('f3'), chip('f4')] }); P.ev(user('m1', 1)); P.ev(queued('m2', 2)); P.ev(cameBack('m3', 3));
    P.ev({ kind: 'user', text: 'by another page', queued: true, qid: 'q8', by: 'k2#4' }); P.ev({ kind: 'user', text: "the window's own", queued: true, qid: 'q9' });
    assert.deepStrictEqual([box(P), waits(P)], [['m3', ['p3'], ['f3']], ['m2', 'by another page', "the window's own"]]);
    P.type('m3 and since'); await paste(P, 'p5');
    P.frame({ gone: true });
    const ALL = ['m2\n\nm4\n\nm3 and since', ['p2', 'p4', 'p3', 'p5'], ['f2', 'f4', 'f3']], LEFT = [ALL[0], ALL[1], ['f2', 'f3']];
    assert.deepStrictEqual([box(P), waits(P), P.log()[0]], [ALL, ['by another page', "the window's own"], 'm1']);
    P.ev({ kind: 'note', text: 'a note' }); assert.strictEqual(P.log()[1], 'a note', 'before the lines that wait');
    // each file can be taken out, with no word of it; and the window's list, empty when that is back, takes none along
    P.$$('#chips .x')[1].click(); P.tabs({ chips: [] }); assert.deepStrictEqual([box(P), P.out], [LEFT, []]);
    // told once more that it has gone, the page has no more to put back
    P.frame({ gone: true }); P.late(); assert.deepStrictEqual([box(P), P.out, P.$('#lost').hidden], [LEFT, [], true]);
    // sent again, they go by their paths
    P.key('Enter'); assert.deepStrictEqual([P.said('send'), box(P)], [[SEND(5, ALL[0], { images: ['p2', 'p4', 'p3', 'p5'].map(image), paths: ['/acme/f2', '/acme/f3'] })], EMPTY]);
    // and once more, where it goes again: its files are in no list of that window's
    P.frame({ gone: true }); assert.deepStrictEqual(box(P), LEFT);
    P.w.close();
  }
  // files that no message has yet are the page's own then, too; and one that he took out just before that stays out
  for (const word of [{ gone: true }, { taken: 0 }]) {
    const P = page(), takeOff = () => { P.$('#chips .x').click(); return [box(P)[2], P.out.splice(0)]; };
    P.tabs({ chips: ['f1', 'f2', 'f3'].map((f) => chip(f)) }); P.out.length = 0; assert.deepStrictEqual(takeOff(), [['f2', 'f3'], [{ type: 'chipRemove', sid: SID, id: 'c-f1' }]]);
    P.frame(word); assert.deepStrictEqual([box(P)[2], takeOff()], [['f2', 'f3'], [['f3'], []]]);
    P.tabs({ chips: [] }); assert.deepStrictEqual(box(P)[2], ['f3']);
    P.w.close();
  }
  // a chat that waits for an account has its queue on disk: what is in it stays there. What isn't yet comes back
  {
    const P = page({ tab: { waiting: { text: 'waits until 4:00 PM', offered: false } } }); await writeAll(P, 2); P.sent(2); P.tabs({ chips: [chip('f2')] }); P.ev(queued('m1', 1));
    P.frame({ gone: true }); assert.deepStrictEqual([box(P), waits(P)], [['m2', ['p2'], ['f2']], ['m1']]);
    // back, that window has taken none from this page, as far as it knows: what waits in its queue waits there still
    P.frame({ taken: 0 }); P.ev({ kind: 'clear' }); P.ev(queued('m1', 1)); assert.deepStrictEqual([box(P)[0], waits(P)], ['m2', ['m1']]);
    // its account has room again, and that is the end of the wait: gone after that, it leaves nothing on disk
    P.tabs({ waiting: null }); P.frame({ gone: true }); assert.deepStrictEqual([box(P)[0], waits(P)], ['m1\n\nm2', []]);
    P.w.close();
  }
  // it was dictating: the box doesn't go on saying so
  {
    const P = page(); P.ev({ kind: 'voice', phase: 'recording', level: 0, seconds: 1 }); assert.strictEqual(P.$('#t-mic').getAttribute('aria-pressed'), 'true');
    P.frame({ gone: true }); assert.deepStrictEqual([P.$('#t-mic').getAttribute('aria-pressed'), P.$('#composer').classList.contains('listening'), P.$input.placeholder], ['false', false, 'Message Claude…']);
    P.w.close();
    const none = page({ bare: true }); none.frame({ gone: true }); none.tabs({}); assert.deepStrictEqual(box(none), EMPTY); none.w.close();
  }

  // ---- a message is given back. Its words come with the event, and its pictures are the page's. So are its files,
  // till the chat's tab has them in its list
  {
    const P = page(); await writeAll(P, 4); P.sent(4); P.tabs({ chips: [] }); for (const n of [1, 2, 3, 4]) P.ev(queued('m' + n, n)); P.type('draft');
    P.ev(cameBack('m2', 2)); assert.deepStrictEqual(box(P), ['draft m2', ['p2'], ['f2']]);
    P.tabs({ chips: [chip('f2', 'new')] }); P.ev(unqueued(2)); assert.deepStrictEqual([box(P), waits(P)], [['draft m2', ['p2'], ['f2']], ['m1', 'm3', 'm4']]);
    // two at once, in the order of their words. The connection goes before that list has their files: they stay
    const THREE = ['draft m2 m4\n\nm3', ['p2', 'p4', 'p3'], ['f4', 'f3', 'f2']];
    P.ev(cameBack('m4\n\nm3', 4, 3)); for (const n of [4, 3]) P.ev(unqueued(n)); assert.deepStrictEqual(box(P), THREE);
    P.frame({ taken: 4 }); P.tabs({ chips: [] }); assert.deepStrictEqual(box(P), THREE);
    // once is enough: that window going after that puts only the first back
    P.frame({ gone: true }); assert.deepStrictEqual(box(P), ['m1\n\ndraft m2 m4\n\nm3', ['p1', 'p2', 'p4', 'p3'], ['f1', 'f4', 'f3', 'f2']]);
    P.w.close();
  }
  // a picture alone: no words come, no blank, and what is chosen in the box stays so. Nor do words that come take the
  // place of what is chosen there
  {
    const P = page(); await writeAll(P, 2); P.sent(2); P.type('abcdef'); P.$input.setSelectionRange(2, 4);
    P.ev(cameBack('', 1)); assert.deepStrictEqual([box(P), P.$input.selectionStart, P.$input.selectionEnd], [['abcdef', ['p1'], ['f1']], 2, 4]);
    P.ev(cameBack('m2', 2)); assert.deepStrictEqual(box(P), ['abcd m2ef', ['p1', 'p2'], ['f1', 'f2']]);
    P.w.close();
  }
  // its turn had begun, and was refused then: the page has let go of its pictures, and the rest comes with the events.
  // So where it has begun, or was let go of elsewhere, nothing is left for a window that goes to put back
  {
    const P = page(); await writeAll(P, 6); P.sent(6); P.tabs({ chips: [] }); P.ev(user('m1', 1)); for (const n of [2, 3, 4, 5, 6]) P.ev(queued('m' + n, n));
    P.ev(cameBack('m1', 1)); P.tabs({ chips: [chip('f1')] }); assert.deepStrictEqual(box(P), ['m1', [], ['f1']]);
    P.ev({ kind: 'dequeued', qid: 'q2' }); P.ev({ kind: 'dequeued', qid: 'q2' }); P.ev({ kind: 'dequeued', qid: 'q99' });   // twice, and one that isn't here
    P.ev(unqueued(3));                                                                       // another page took it back, or Stop dropped it
    P.ev({ kind: 'unqueued', qid: 'q4', ok: false, why: 'taken' });                          // too late: its turn had begun
    P.ev({ kind: 'unqueued', qid: 'q5', ok: false, why: 'unsupported' });                    // it stays queued
    P.$$('.unq').at(-2).click(); P.ev(unqueued(6, {})); assert.deepStrictEqual(box(P), ['m1', [], ['f1']]);   // × here
    P.frame({ gone: true }); assert.deepStrictEqual(box(P), ['m5\n\nm1', ['p5'], ['f5', 'f1']]);
    P.w.close();
  }
  // two that had the same file have it once; and one that is in the box already is there once
  {
    const P = page(); for (const n of [1, 2]) { await write(P, 'm' + n, [], ['f1']); P.frame({ got: n }); P.ev(queued('m' + n, n)); P.tabs({ chips: [] }); }
    P.ev(cameBack('m1\n\nm2', 1, 2)); assert.deepStrictEqual(box(P), ['m1\n\nm2', [], ['f1']]); P.w.close();
    const Q2 = page(); await writeAll(Q2, 1); Q2.frame({ gone: true }); Q2.ev(cameBack('m1', 1)); assert.deepStrictEqual(box(Q2), ['m1', ['p1'], ['f1']]); Q2.w.close();
  }
  // in a tab of the chat's own, words come as ever: in place of what is chosen, and a line break alone too. A message
  // that comes back takes the place of nothing there either
  {
    const own = page({ shared: null }), given = (ev) => { own.type('abcdef'); own.$input.setSelectionRange(2, 4); own.ev(ev); return [box(own), own.$input.selectionStart, own.$input.selectionEnd]; }; await write(own, 'm1', ['p1']);
    assert.deepStrictEqual([given({ kind: 'insert', text: 'm1' }), given(cameBack('m1'))], [[['ab m1ef', [], []], 5, 5], [['abcd m1ef', [], []], 7, 7]]);
    own.type(''); own.ev({ kind: 'insert', text: '\n' }); assert.strictEqual(own.$input.value, '\n'); own.w.close();
  }

  // ---- the connection was gone for a moment. Its last word on it is the number that the chat's window had taken by
  // then: what came after that is in the box again, and goes only if he sends it
  const again = (P) => { P.tabs({ chips: [] }); P.ev({ kind: 'clear' }); P.ev({ kind: 'user', text: 'long ago' }); P.ev(queued('m1', 1)); };
  for (const [what, between] of [['at once', () => {}], ['told everything again first', again], ['told it twice', (P) => { again(P); again(P); }]]) {
    const P = page(); await writeAll(P, 2); P.type('since'); between(P);
    P.frame({ taken: 1 }); P.tabs({ chips: [] }); assert.deepStrictEqual([box(P), P.out], [['m2\n\nsince', ['p2'], ['f2']], []], what);
    P.late(); P.frame({ taken: 1 }); P.sent(1); assert.deepStrictEqual([box(P), P.out], [['m2\n\nsince', ['p2'], ['f2']], []], what + ': no word of it changes that');
    P.key('Enter'); assert.deepStrictEqual(P.said('send'), [SEND(3, 'm2\n\nsince', { images: [image('p2')], paths: ['/acme/f2'] })], what);
    P.w.close();
  }
  // what the chat's window had when it went is none to send again, once it says that it has it: it leaves the box. And
  // what it is known not to have stays, also when a later one was taken
  {
    const P = page(); await writeAll(P, 3); P.sent(1); P.type('since'); P.frame({ gone: true }); assert.deepStrictEqual(box(P), ['m1\n\nm2\n\nm3\n\nsince', ['p1', 'p2', 'p3'], ['f1', 'f2', 'f3']]);
    P.frame({ taken: 1 }); assert.deepStrictEqual(box(P), ['m2\n\nm3\n\nsince', ['p2', 'p3'], ['f2', 'f3']]);
    P.sent(3); assert.deepStrictEqual(box(P), ['m2\n\nsince', ['p2'], ['f2']]);   // it was on its way as the number was said
    P.frame({ taken: 3 }); assert.deepStrictEqual(box(P), ['m2\n\nsince', ['p2'], ['f2']]);
    P.frame({ gone: true }); P.frame({ taken: 3 }); assert.deepStrictEqual(box(P), ['m2\n\nsince', ['p2'], ['f2']]);
    // one that it took and has said no more of is the page's to know of still; it can come back even now
    P.ev(cameBack('m3', 3)); assert.deepStrictEqual(box(P), ['m2\n\nsince m3', ['p2', 'p3'], ['f2', 'f3']]);
    P.w.close();
  }
  // two of them have the same file: as one leaves the box, it stays there for the other
  for (const times of [1, 2]) {
    const P = page(); for (const n of [1, 2]) { await write(P, 'm' + n, [], ['f1']); P.frame({ got: n }); P.ev(queued('m' + n, n)); P.tabs({ chips: [] }); }
    for (let i = 0; i < times; i++) { P.frame({ gone: true }); assert.deepStrictEqual(box(P), ['m1\n\nm2', [], ['f1']]); }
    P.sent(1); assert.deepStrictEqual(box(P), ['m2', [], ['f1']]); P.sent(2); assert.deepStrictEqual(box(P), EMPTY);
    P.w.close();
  }
  // a picture and a file that he takes out of the box stay out, whatever is said of the messages there after that
  {
    const P = page(); await writeAll(P, 3); P.frame({ gone: true }); P.$$('#shots .x')[1].click(); P.$$('#chips .x')[1].click(); assert.deepStrictEqual(box(P), ['m1\n\nm2\n\nm3', ['p1', 'p3'], ['f1', 'f3']]);
    P.frame({ gone: true }); assert.deepStrictEqual(box(P), ['m1\n\nm2\n\nm3', ['p1', 'p3'], ['f1', 'f3']]);
    P.frame({ taken: 1 }); assert.deepStrictEqual(box(P), ['m2\n\nm3', ['p3'], ['f3']]); P.sent(3); assert.deepStrictEqual(box(P), ['m2', [], []]);
    P.w.close();
    // nor do they come again as another message does
    const Q2 = page(); await write(Q2, 'm1', ['p1'], ['f1']); await write(Q2, 'm2', ['p2'], ['f2']); Q2.frame({ got: 2 }); Q2.late(); Q2.$('#shots .x').click(); Q2.$('#chips .x').click(); assert.deepStrictEqual(box(Q2), ['m1', [], []]);
    Q2.frame({ gone: true }); assert.deepStrictEqual(box(Q2), ['m1\n\nm2', ['p2'], ['f2']]); Q2.w.close();
  }
  // one that its own window hasn't got yet is on its way to that, and goes over the new connection: it isn't in the box
  // meanwhile, from where it could go again. Never got, it comes back as any does
  for (const comes of [true, false]) {
    const P = page(); await writeAll(P, 2); await write(P, 'm3', ['p3'], ['f3']); P.type('since');
    P.frame({ taken: 1 }); assert.deepStrictEqual([box(P), P.clocks.size], [['m2\n\nsince', ['p2'], ['f2']], 1]);
    if (comes) { P.frame({ got: 3 }); P.sent(3); }
    P.late(); assert.deepStrictEqual([box(P), P.$('#lost').hidden], comes ? [['m2\n\nsince', ['p2'], ['f2']], true] : [['m2\n\nm3\n\nsince', ['p2', 'p3'], ['f2', 'f3']], false]);
    P.w.close();
  }
  // so it is where it was back in the box by then: it leaves that as its window has it after all, and the one before
  // it, which that window had and couldn't pass on, stays
  for (const back of [(P) => P.late(), (P) => P.frame({ gone: true })]) {
    const P = page(); await writeAll(P, 2); await write(P, 'm3', ['p3'], ['f3']); P.type('since'); back(P); P.frame({ taken: 1 });
    assert.deepStrictEqual(box(P), ['m2\n\nm3\n\nsince', ['p2', 'p3'], ['f2', 'f3']]);
    P.frame({ got: 3 }); P.frame({ taken: 3 }); assert.deepStrictEqual(box(P), ['m2\n\nsince', ['p2'], ['f2']]);
    P.frame({ gone: true }); assert.deepStrictEqual(box(P), ['m1\n\nm2\n\nm3\n\nsince', ['p1', 'p2', 'p3'], ['f1', 'f2', 'f3']]);
    P.w.close();
  }
  // its line, too, says that the chat's window has it, also where it comes ahead of the number
  {
    const P = page(); await writeAll(P, 2); P.frame({ gone: true }); P.ev({ kind: 'clear' }); P.ev(user('m1', 1)); P.ev(queued('m2', 2)); assert.deepStrictEqual([box(P), waits(P)], [EMPTY, ['m2']]);
    P.frame({ taken: 2 }); assert.deepStrictEqual(box(P), EMPTY); P.frame({ gone: true }); assert.deepStrictEqual(box(P), ['m2', ['p2'], ['f2']]);
    P.w.close();
  }
  // told everything again after that, the page knows what became of a message while it was away. One with no line there
  // is that window's no more: its turn has begun, or it was taken back, maybe into another box. But for those that wait
  // to be put together, which that window names. So none is in two boxes once the window goes
  const told = (P, ...lines) => { P.tabs({ chips: [] }); P.ev({ kind: 'clear' }); for (const ev of lines) P.ev(ev); P.ev({ kind: 'busy', busy: false }); }, ACCOUNT = { waiting: { text: 'waits until 4:00 PM', offered: false } };
  for (const [how, tab, left] of [['not waiting', {}, ['m1\n\nm3\n\nx', ['p1', 'p3'], ['f1', 'f3']]], ['waiting for an account', ACCOUNT, ['m3', ['p3'], ['f3']]]]) for (const cut of [false, true]) {
    const P = page({ tab }); await writeAll(P, 3); P.sent(3); for (const n of [1, 2]) P.ev(queued('m' + n, n)); P.tabs({ chips: [chip('f3')] });
    P.frame({ taken: 3, waits: [3] });
    // a turn that ends just then is no end of that; nor is a connection that breaks in the middle of it, of whose part
    // nothing counts, as it comes again
    if (cut) { P.ev({ kind: 'clear' }); P.ev(queued('m2', 2)); P.frame({ taken: 3, waits: [3] }); } else P.ev({ kind: 'busy', busy: false });
    told(P, queued('m1', 1), queued('x', 0, { qid: 'qx' })); assert.deepStrictEqual([box(P), waits(P)], [EMPTY, ['m1', 'x']], how);
    // told so once more on the same connection, it has no news of them: each change of the queue was said as it came
    told(P); P.frame({ gone: true }); assert.deepStrictEqual(box(P), left, how);
    P.w.close();
  }
  // one of those got its line once it was put together; and with none that waits, none is named
  {
    const P = page(); await writeAll(P, 3); P.sent(3); P.frame({ taken: 3, waits: [2, 3] }); told(P); P.ev(queued('m2', 2)); P.ev(user('m3', 3)); P.frame({ gone: true }); assert.deepStrictEqual(box(P), ['m2', ['p2'], ['f2']]); P.w.close();
    const Q2 = page(); await writeAll(Q2, 2); Q2.sent(1); Q2.type('since'); Q2.frame({ taken: 1 }); told(Q2); assert.deepStrictEqual(box(Q2), ['m2\n\nsince', ['p2'], ['f2']]); Q2.frame({ gone: true }); assert.deepStrictEqual(box(Q2), ['m2\n\nsince', ['p2'], ['f2']]); Q2.w.close();
  }
  // what it says nothing of is the page's still: a message that the window showing the page has yet to say that it has,
  // on its way or in the box by then, which leaves that once it does; and one that is taken after that, and waits,
  // whatever is told then. But a file of one that is let go of shows, where it is in the list again
  for (const first of [true, false]) {
    const P = page(); await writeAll(P, 1); await write(P, 'm2', ['p2'], ['f2']); if (first) P.late(); P.frame({ taken: 1 }); told(P); if (!first) { assert.deepStrictEqual(box(P), EMPTY); P.late(); }
    assert.deepStrictEqual(box(P), ['m2', ['p2'], ['f2']]); P.frame({ got: 2 }); assert.deepStrictEqual(box(P), EMPTY); P.sent(2); told(P); P.frame({ gone: true }); assert.deepStrictEqual(box(P), ['m2', ['p2'], ['f2']]); P.w.close();
  }
  {
    const P = page(); await writeAll(P, 1); P.frame({ taken: 1 }); P.tabs({ chips: [chip('f1')] }); P.ev({ kind: 'clear' }); assert.deepStrictEqual(box(P), EMPTY); P.ev({ kind: 'busy', busy: false }); assert.deepStrictEqual(box(P), ['', [], ['f1']]); P.w.close();
  }
  // what that window put in the box as the connection broke comes behind the number, before all is told again: a
  // message given back, with its pictures, and what ✎ asked for. Each is there once, also when the window has gone
  {
    const P = page(); await writeAll(P, 2); P.sent(2); P.tabs({ chips: [] }); P.ev(queued('m1', 1)); P.ev(queued('m2', 2)); P.type('since'); P.$$('.unq.edit')[0].click();
    P.frame({ taken: 2, waits: [] }); P.ev(cameBack('m2', 2)); P.ev(unqueued(1, {})); told(P); const HAS = ['since m2 m1', ['p2'], ['f2']]; assert.deepStrictEqual([box(P), waits(P)], [HAS, []]);
    P.frame({ gone: true }); assert.deepStrictEqual(box(P), HAS); P.w.close();
  }
  // a word that its own window has it is no word of the chat's window: late, it takes nothing out of the box
  {
    const P = page(); await write(P, 'm1'); P.frame({ gone: true }); P.late(); assert.strictEqual(P.$('#lost').hidden, true); P.frame({ got: 1 }); assert.deepStrictEqual(box(P), ['m1', [], []]);
    P.w.close();
    const Q2 = page(); await write(Q2, 'm1'); Q2.late(); Q2.frame({ gone: true }); Q2.frame({ got: 1 }); assert.deepStrictEqual(box(Q2), ['m1', [], []]);
    Q2.w.close();
  }

  // ---- whose a line is. A page's key may be any text; a number alone is none; and #0 is the page's, for the answer to
  // a question, which is no message of its own numbers. A page that has started again has the words of its queued lines
  {
    const P = page({ shared: { ...SHARED, key: 'a#b' } }), by = (text, whose, qid) => P.ev({ kind: 'user', text, ...(qid ? { queued: true, qid } : {}), by: whose });
    await writeAll(P, 2); by('m1', 'a#1'); by('m2', 'b#2'); by('x', 'a#b#b#1'); by('x', 'a#b1'); P.frame({ taken: 0 }); assert.strictEqual(box(P)[0], 'm1\n\nm2');
    P.key('Enter'); P.frame({ got: 3 }); by('m1\n\nm2', 'a#b#3'); by('Redis', 'a#b#0', 'x1'); by('S3', 'a#b#0', 'x2'); by('of before', 'a#b#1', 'x3'); by("another's", 'a#1', 'x4');
    P.sent(3); P.frame({ taken: 3 }); assert.deepStrictEqual(box(P), EMPTY);
    P.ev({ kind: 'dequeued', qid: 'x2' }); P.frame({ gone: true }); assert.deepStrictEqual([box(P), waits(P)], [['Redis\n\nof before', [], []], ["another's"]]);
    P.frame({ taken: 0 }); assert.deepStrictEqual(box(P), ['Redis\n\nof before', [], []]);
    // that window is back: the first waits in its queue still, and the other's turn has begun. Neither is in the box
    by('Redis', 'a#b#0', 'x1'); assert.strictEqual(box(P)[0], 'of before'); by('of before', 'a#b#1'); assert.deepStrictEqual([box(P), waits(P)], [EMPTY, ["another's", 'Redis']]);
    // one that has begun can have an id all the same; and one queued with none is as good as begun: nothing says when
    P.ev({ kind: 'user', text: 'begun', qid: 'x5', by: 'a#b#5' }); P.ev({ kind: 'user', text: 'no id', queued: true, by: 'a#b#6' }); P.frame({ gone: true }); assert.strictEqual(box(P)[0], 'Redis');
    P.w.close();
  }

  // ---- the box handed over, by either page of a chat: whole, to one that has something in it or not
  for (const shared of [SHARED, null]) {
    const P = page({ shared }); P.out.length = 0;
    P.frame({ giveBox: 1 }); assert.deepStrictEqual(P.out, [{ type: 'frame', box: { id: 1, text: '', shots: [], files: [], caret: false } }]); P.out.length = 0;
    P.tabs({ chips: [chip('f1'), chip('f2')] }); await paste(P, 'p1'); P.type('typed');
    P.frame({ giveBox: 2 }); const [{ box: given }] = P.said('frame'); assert.deepStrictEqual(given, { id: 2, text: 'typed', shots: [{ ...image('p1'), name: 'p1' }], files: ['/acme/f1', '/acme/f2'], caret: false });
    assert.deepStrictEqual(box(P), ['typed', ['p1'], ['f1', 'f2']]);   // it is a copy that goes
    // and whether he is in the box: the page has the keyboard, and in the page the box has it
    const caret = (has, el) => { P.d.hasFocus = () => has; el.focus(); P.frame({ giveBox: 4 }); return P.said('frame').at(-1).box.caret; }; assert.deepStrictEqual([caret(true, P.$input), caret(false, P.$input), caret(true, P.$('#t-model'))], [true, false, false]);
    const to = page({ shared }); to.frame({ takeBox: { text: given.text, shots: given.shots } }); assert.deepStrictEqual(box(to), ['typed', ['p1'], []]);
    to.type('there'); await paste(to, 'p3'); to.frame({ takeBox: { text: 'before', shots: [{ ...image('p2'), name: 'p2' }] } }); assert.deepStrictEqual(box(to), ['before\n\nthere', ['p2', 'p1', 'p3'], []]);
    to.frame({ takeBox: { text: '', shots: [] } }); assert.deepStrictEqual(box(to), ['before\n\nthere', ['p2', 'p1', 'p3'], []]); to.key('Enter'); assert.deepStrictEqual(to.said('send')[0].images, ['p2', 'p1', 'p3'].map(image));
    to.w.close();
    // one that has no tab yet keeps it till it has, and can give it on meanwhile
    const early = page({ shared, bare: true }); early.out.length = 0; early.frame({ takeBox: { text: 'typed', shots: given.shots } }); early.frame({ takeBox: { text: 'before', shots: [] } }); early.frame({ giveBox: 3 });
    const has = (caret) => [{ type: 'frame', box: { id: 3, text: 'before\n\ntyped', shots: given.shots, files: [], caret } }]; assert.deepStrictEqual(early.out, has(false));
    const click = page({ shared, bare: true }); click.out.length = 0; click.frame({ caret: true }); click.frame({ takeBox: { text: 'before\n\ntyped', shots: given.shots } }); click.frame({ giveBox: 3 }); assert.deepStrictEqual(click.out, has(true)); click.w.close();
    early.tabs({}); early.tabs({}); assert.deepStrictEqual([box(early), early.d.activeElement.id], [['before\n\ntyped', ['p1'], []], '']);
    P.w.close(); early.w.close();
  }
  // a page that gives its box may be about to go: a message that its window hasn't got yet is in it. Should the page
  // stay and the window get that after all, it is on its way again, and still the page's to put back
  {
    const P = page(); await writeAll(P, 1); await write(P, 'm2', ['p2'], ['f2']); P.type('since'); P.frame({ giveBox: 1 });
    assert.deepStrictEqual([P.said('frame')[0].box, P.$('#lost').hidden], [{ id: 1, text: 'm2\n\nsince', shots: [{ ...image('p2'), name: 'p2' }], files: ['/acme/f2'], caret: false }, true]);
    P.frame({ got: 2 }); assert.deepStrictEqual(box(P), ['since', [], []]); P.frame({ taken: 1 }); assert.deepStrictEqual(box(P), ['m2\n\nsince', ['p2'], ['f2']]);
    P.w.close();
  }
  // what the page has put back is part of it. What the chat's window kept for the box goes after what is there, as a
  // page that takes the place of another has that one's box by then. A tab of the chat's own is filled as ever, but
  // where words were handed over to it, for as long as they aren't sent
  {
    const P = page(); await writeAll(P, 2); P.frame({ gone: true }); P.type(P.$input.value + '\n\nsince'); P.frame({ giveBox: 1 });
    assert.deepStrictEqual(P.said('frame')[0].box, { id: 1, text: 'm1\n\nm2\n\nsince', shots: ['p1', 'p2'].map((x) => ({ ...image(x), name: x })), files: ['/acme/f1', '/acme/f2'], caret: false });
    P.ev({ kind: 'fill', text: 'kept' }); assert.strictEqual(P.$input.value, 'm1\n\nm2\n\nsince\nkept'); P.type(''); P.ev({ kind: 'fill', text: 'kept' }); assert.strictEqual(P.$input.value, 'kept');
    P.w.close();
    const own = page({ shared: null }), fill = () => { own.ev({ kind: 'fill', text: 'kept' }); return own.$input.value; };
    own.type('typed'); assert.strictEqual(fill(), 'kept'); own.frame({ takeBox: { text: 'theirs', shots: [] } }); assert.strictEqual(fill(), 'theirs\n\nkept');
    own.type('theirs, and more'); assert.strictEqual(fill(), 'theirs, and more\nkept'); own.key('Enter'); own.type('typed'); assert.strictEqual(fill(), 'kept');
    own.w.close();
  }

  // ---- a click shows the tab: its box takes the keyboard, once there is a tab
  {
    const P = page(), at = () => P.d.activeElement.id; P.$('#t-model').focus(); assert.strictEqual(at(), 't-model'); P.frame({ caret: true }); assert.strictEqual(at(), 'input'); P.w.close();
    const early = page({ bare: true }); early.frame({ caret: true }); early.frame({ takeBox: { text: 'typed', shots: [] } }); early.host({ type: 'tabs', tabs: [], active: null, single: true }); assert.strictEqual(early.d.activeElement.id, ''); early.tabs({}); assert.deepStrictEqual([early.d.activeElement.id, early.$input.value], ['input', 'typed']); early.w.close();
    // and he has left it by then: what was in the box comes, and the keyboard doesn't (note 221)
    const gone = page({ bare: true }); gone.frame({ caret: true }); gone.frame({ takeBox: { text: 'typed', shots: [] } }); gone.frame({ left: 1 }); gone.tabs({}); assert.deepStrictEqual([gone.d.activeElement.id, gone.$input.value], ['', 'typed']); gone.w.close();
    const none = page({ bare: true }); none.tabs({}); assert.strictEqual(none.d.activeElement.id, ''); none.w.close();
  }
  // words that come by themselves, a message given back or what waited for the page, are in the box all the same, but
  // leave the keyboard where it is: he may be typing in another chat. In a page that has it, the box gets it; so it
  // does in any for what he asked for. For no words at all it does only in a page that has it, once its window has said
  // that this is his (page.test.js)
  for (const shared of [SHARED, null]) for (const has of [false, true]) {
    const P = page({ shared }), after = (ev) => { P.type('draft'); P.$('#t-model').focus(); P.ev(ev); return [P.$input.value, P.d.activeElement.id]; }; P.d.hasFocus = () => has;
    const at = has ? 'input' : 't-model', filled = shared ? 'draft\nsaid' : 'said', what = `${shared ? 'shared' : 'its own'}, ${has}`;
    assert.deepStrictEqual([cameBack('said'), { kind: 'fill', text: 'said', back: [] }].map(after), [['draft said', at], [filled, at]], what);
    assert.deepStrictEqual(['insert', 'append', 'line', 'fill'].map((kind) => after({ kind, text: 'said' })), ['draft said', 'draft said', 'draft\nsaid', filled].map((text) => [text, 'input']), what);
    P.out.length = 0; if (has) P.w.dispatchEvent(new P.w.Event('focus'));
    assert.deepStrictEqual([after({ kind: 'caret' }), P.said('frame')], [['draft', 't-model'], has ? [1, 1].map((focused) => ({ type: 'frame', focused })) : []], what);
    P.frame({ inFront: 1 }); assert.strictEqual(P.d.activeElement.id, at, what);
    P.w.close();
  }

  // ---- ✎ was pressed on one bubble in two windows: the words go to the page that is answered. The other hears of it
  // as of any other message taken back
  for (const shared of [SHARED, null]) {
    const P = page({ shared }), line8 = { kind: 'user', text: 'theirs', queued: true, qid: 'q8' }, edit = () => P.$('.unq.edit').click();
    P.type('draft'); P.ev(line8); edit(); P.ev(unqueued(8)); assert.deepStrictEqual([box(P)[0], waits(P)], ['draft', []]);
    P.ev(line8); edit(); P.ev(unqueued(8, {})); assert.deepStrictEqual([box(P)[0], waits(P)], ['draft theirs', []]);
    // the page is told everything again before the answer comes: the words come all the same, once. × asks for none,
    // also where ✎ was pressed first and never answered
    const again = () => { P.ev({ kind: 'clear' }); P.ev(line8); };
    P.type(''); P.ev(line8); edit(); again(); P.ev(unqueued(8, {})); assert.deepStrictEqual([box(P)[0], waits(P)], ['theirs', []]);
    P.ev(line8); P.ev(unqueued(8, {})); assert.deepStrictEqual([box(P)[0], waits(P)], ['theirs', []]);
    P.ev(line8); edit(); again(); P.$('.unq').click(); P.ev(unqueued(8, {})); assert.deepStrictEqual([box(P)[0], waits(P)], ['theirs', []]);
    // a second press is answered too, "taken", as the message isn't there any more. No turn has it, and the page says
    // of none: neither where the other window's press came first, nor where it drew the bubble anew between two here
    const late8 = { kind: 'unqueued', qid: 'q8', ok: false, why: 'taken' };
    const after = (...does) => { P.ev({ kind: 'clear' }); P.type(''); for (const x of does) if (typeof x === 'function') x(); else P.ev(x); return [box(P)[0], P.$$('.status').filter((d) => /^Not removed: its turn/.test(d.textContent)).length]; };
    assert.deepStrictEqual(after(line8, edit, unqueued(8), late8), ['', 0]);
    assert.deepStrictEqual(after(line8, edit, again, edit, unqueued(8, {}), late8), ['theirs', 0]);
    // its turn had begun: the page says so, once, whatever it has heard of that before its answer
    for (const press of [edit, () => P.$('.unq').click()]) for (const began of [[], [{ kind: 'dequeued', qid: 'q8' }], [{ kind: 'clear' }, { kind: 'user', text: 'theirs', dequeued: true }], [again, press, late8]]) assert.deepStrictEqual(after(line8, press, ...began, late8), ['', 1]);
    P.w.close();
  }

  // ---- the arrow keys show an older message of his while something comes for the box: that goes with his draft, which
  // is there again
  {
    const at = async (does) => { const P = page(); P.ev({ kind: 'user', text: 'older' }); await write(P, 'm2', ['p2']); P.type('draft'); P.key('ArrowUp'); assert.strictEqual(P.$input.value, 'older'); does(P); const got = P.$input.value; P.key('ArrowDown'); assert.strictEqual(P.$input.value, got); P.w.close(); return got; };
    assert.strictEqual(await at((P) => P.frame({ gone: true })), 'm2\n\ndraft');
    assert.strictEqual(await at((P) => P.ev(cameBack('m2', 2))), 'draft m2');
    assert.strictEqual(await at((P) => P.ev({ kind: 'append', text: 'said' })), 'draft said');
    for (const kind of ['line', 'fill']) assert.strictEqual(await at((P) => P.ev({ kind, text: 'said' })), 'draft\nsaid');
    assert.strictEqual(await at((P) => { P.ev(queued('said', 9)); P.$('.unq.edit').click(); P.ev(unqueued(9, {})); }), 'draft said');
    assert.strictEqual(await at((P) => P.ev({ kind: 'clear' })), 'draft');
    assert.strictEqual(await at((P) => P.frame({ takeBox: { text: 'taken', shots: [] } })), 'taken\n\ndraft');
    const P = page(); P.ev({ kind: 'user', text: 'older' }); P.type('draft'); P.key('ArrowUp'); P.frame({ giveBox: 1 }); assert.deepStrictEqual([P.said('frame')[0].box.text, P.$input.value], ['draft', 'older']);
    // nothing comes: it stays where he is in them
    await write(P, 'm1'); P.type('draft'); P.key('ArrowUp'); P.sent(1); P.frame({ got: 1 }); P.frame({ taken: 1 }); P.ev(user('m1', 1)); assert.strictEqual(P.$input.value, 'older');
    P.w.close();
    // in a tab of the chat's own it goes where he is, as ever
    const own = page({ shared: null }); own.ev({ kind: 'user', text: 'older' }); own.type('draft'); own.key('ArrowUp'); own.ev({ kind: 'insert', text: 'said' }); assert.strictEqual(own.$input.value, 'older said'); own.w.close();
  }
  // he is typing in the middle of the box as something is put before that: the caret stays where it was in his words
  {
    const P = page(); await write(P, 'm1'); P.type('typed since'); P.$input.setSelectionRange(5, 6); P.frame({ gone: true });
    const chosen = () => P.$input.value.slice(P.$input.selectionStart, P.$input.selectionEnd); assert.deepStrictEqual([P.$input.value, P.$input.selectionStart, chosen()], ['m1\n\ntyped since', 9, ' ']);
    P.frame({ taken: 1 }); assert.deepStrictEqual([P.$input.value, P.$input.selectionStart, chosen()], ['typed since', 5, ' ']);
    P.frame({ takeBox: { text: 'before', shots: [] } }); assert.deepStrictEqual([P.$input.value, P.$input.selectionStart, chosen()], ['before\n\ntyped since', 13, ' ']);
    P.w.close();
    // it was in a message that leaves the box, or what he has chosen begins there: at the start of his words then
    for (const [from, to, left] of [[1, 1, [0, 0]], [1, 6, [0, 2]]]) {
      const Q2 = page(); await write(Q2, 'm1'); Q2.type('since'); Q2.late(); Q2.$input.setSelectionRange(from, to); Q2.frame({ got: 1 });
      assert.deepStrictEqual([Q2.$input.value, Q2.$input.selectionStart, Q2.$input.selectionEnd], ['since', ...left]); Q2.w.close();
    }
  }

  if (!scriptFailed) process.exitCode = 0;   // it got here: the 1 set at the top is cleared, unless a page script failed
  console.log('SHARED PAGE OK');
})().catch((e) => { console.error('SHARED PAGE FAILED:', e.stack || e.message); process.exit(1); });
