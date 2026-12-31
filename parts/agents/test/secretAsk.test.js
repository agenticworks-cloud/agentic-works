'use strict';
// May an agent's command have a value that a copy kept from the agent (note 721)? The window that holds the value asks,
// and with it each window that a shared tab joins to it (note 225), as the user may be at any of them. Only a click on
// Allow, in a window that was asked, gives the value. First one window, with stand-ins for its connections; then real
// ones, each a process of its own, with the real server of the values. No model calls: the agents are fakes.
// a run that stops before it prints 'SECRET ASK OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { shortTmp } = require('./shortTmp');
// a HOME of its own before anything is required, no folder of a developer's, and never the real windows' sockets
process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-secret-ask-'));
for (const k of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'AGENTIC_WORKS_USAGE_DIR', 'AGENTIC_WORKS_LIMITS_DIR', 'AWS_PROFILE', 'AWS_REGION', 'AW_SECRET_SOCKET_DIR']) delete process.env[k];
const SOCKETS = shortTmp('aw-sa-');
process.env.AW_WINDOWS_DIR = path.join(SOCKETS, 'w');
process.on('exit', () => fs.rmSync(SOCKETS, { recursive: true, force: true }));
const { request } = require('../src/secretWindows');
const { alone, row } = require('./aloneWindow');
const { flush } = require('./stubs');
const { twoWindows } = require('./twoWindows');

const same = assert.deepStrictEqual;
const copy = (x) => JSON.parse(JSON.stringify(x));
const settle = async () => { for (let i = 0; i < 4; i++) await flush(); };

/** A value that is held, what it is named by, a command that wants it, and the ask as the server gives it. */
const VALUE = ['Zq8vL2nW', 'r5Tx9KpB', '3mYc7HdF'].join(''), HELD = { rule: 'AWS access key', where: { item: 'Build chat', from: 'Ann Lee', time: '10:42' } };
const COMMAND = 'v="$(/p/aw-secret k7q2xm)" || exit 1; aws configure set aws_secret_access_key "$v"', ASK = { values: [HELD], command: COMMAND, waits: () => true };
/** That ask as he is shown it, in whichever window. */
const WORDS = { text: "Let an agent's command use a value kept from the agent?", detail: `AWS access key, from Ann Lee, 10:42, in Build chat\n\nThe command:\n${COMMAND}` };
/**
 * Its buttons. VS Code gives the first one the keyboard, unless it has the close affordance, which puts it last: so a
 * Space or an Enter that he types in a chat as the dialog opens is a no. A Tab or an arrow before it leads to Allow, as
 * ⌘D does on a Mac: that is a yes only once the words have stood for READ_MS, as nobody has read them sooner.
 */
const BUTTONS = [{ title: 'Deny' }, { title: 'Allow' }], READ_MS = 1000;
/** What no log may have, nor, for the first, anything that one window sends another. */
const SECRETS = [VALUE, 'aws configure', 'AWS access key', 'Build chat', 'Ann Lee', 'k7q2xm'];
/** What the log of a window has where VS Code couldn't show the ask: that tells it from his no. */
const UNSHOWN = "secret values: the ask couldn't be shown, so nobody was asked in this window";
/**
 * What he is told, with no button, in the window that holds the value, as he answers the dialog that stands there still
 * after another window's answer has counted: `yes`, whether that was Allow, and `said`, that window's name. No more
 * than this: VS Code shows a message with no button on one line, and cuts the rest.
 */
const NOTICE = (yes, said) => [`Already ${yes ? 'allowed' : 'denied'} in ${said}.`];

/** One check, by its name, which a failure is told with; with `options`, over windows of its own (twoWindows). */
async function check(name, options, run) {
  let windows = null;
  try {
    windows = options && await twoWindows(options);
    await run(windows);
    if (windows) await windows.close();
  } catch (e) {
    if (windows) await windows.close().catch(() => { /* e says more */ });
    throw Object.assign(e, { check: name });
  }
}

/**
 * One window (aloneWindow.js) whose dialogs stay open: `shown` has them, each { words, how }, and click(title, ms) is
 * his answer to it, none for Escape, `ms` later by the window's clock, which stands still but for that; fails(e) is
 * that VS Code couldn't show it, and `vs.fails` one that it throws at once.
 * `told()` is each information message since, with all that VS Code was given of it.
 * `chat(name)` is a new chat here, and `guest(pid)` a window that has connected to this one, `sent` what it was sent;
 * `shows(g, sid, key)` that it shows the chat, on a page by that key. `asks(x)` is what a guest or an office was asked
 * since, and says(x, msg) what it sends.
 */
async function window1() {
  const a = await alone(), shown = [], infos = [], vs = { fails: null }, { guests } = a.perch, { window } = a.m.vscode, { showInformationMessage: informs } = window;
  let clock = a.perch.now(); a.perch.now = () => clock;
  window.showWarningMessage = (text, { modal, detail }, ...buttons) => {
    if (vs.fails) throw vs.fails;
    return new Promise((done, fails) => { shown.push({ words: { text, detail }, how: [modal, buttons], click: (title, ms = READ_MS) => { clock += ms; done(title && { title }); }, fails }); });
  };
  window.showInformationMessage = (...x) => { infos.push(x); return informs(...x); };
  const guest = (pid, x) => { const g = { pid, version: '1.2.0', number: 1, window: 'works', how: 'browser', same: true, sent: [], here: true, guest: true, send(m) { if (!g.here) return false; g.sent.push(copy(m)); return true; }, ...x }; return g; };
  const says = (x, msg) => (x.guest ? guests.said(x, copy(msg)) : a.says(x, msg));
  return {
    ...a, shown, vs, guest, says,
    chat: (name) => a.perch.addSession('claude', { name }).id,
    shows: (g, sid, key, x = {}) => { guests.said(g, { t: 'open', page: null, next: key, chat: sid, have: null, puts: 0, csp: 'x', base: 'x', remotes: [], seen: { visible: true, active: true }, ...x }); g.sent.length = 0; },
    asks: (x) => x.sent.splice(0).filter((m) => m.t === 'ask'), told: () => infos.splice(0),
    /** What the log has had since on the other windows and on the values, which is never a word of an ask. */
    logged: () => { const l = a.ui.traces.splice(0); for (const x of SECRETS) assert.ok(!l.some((line) => line.includes(x)), l.join('\n')); return l.map((x) => /(?:other windows: |(?=secret values: ))(.*)/.exec(x)?.[1]).filter(Boolean); },
  };
}
/** What the promise of an ask has come to by now: true or false, or 'waits'. */
const now = async (p) => { await settle(); return Promise.race([p, 'waits']); };

/**
 * A window that holds the value, with an ask that nobody has answered; `who` can: here, a guest and an office. There
 * are two of each, g and h, o and o2, the second in a folder of another name.
 */
async function asked() {
  const a = await window1(), g = a.guest(21), h = a.guest(22, { window: 'api' }), o = a.office(11), o2 = a.office(12, { window: 'api', list: [row({ sid: 's7' })] }), sid = a.chat('Release notes');
  a.shows(g, sid, 'k1'); a.shows(h, sid, 'k2'); const { key } = a.opens(o, 's1'); a.opens(o2, 's7');
  /** The ask anew: its promise, his click here, and what each other window says to it; its command `stops` waiting. */
  const again = () => {
    a.shown.length = 0; for (const x of [g, h, o, o2]) x.sent.length = 0;
    let waits = true;
    const p = a.perch.askSecretUse({ ...ASK, waits: () => waits }), [here] = a.shown, id = new Map([g, h, o, o2].map((x) => [x, a.asks(x)[0]?.id]));
    const says = (x, msg, from = x) => a.says(from, { t: 'answer', id: id.get(x), ...msg });
    return { p, here, id, says, stops: () => { waits = false; }, who: { here: (yes) => here.click(yes ? 'Allow' : 'Deny'), guest: (yes) => says(g, { value: yes }), office: (yes) => says(o, { value: yes }) } };
  };
  return { ...a, g, h, o, o2, sid, key, again };
}

async function oneWindow() {
  await check('who is asked, and in what words', null, async () => {
    const a = await window1(), one = a.chat('Release notes'), two = a.chat('Keys');
    // of the windows that have connected here: one with tabs on two of the chats, one with none, one with a tab on the
    // permission switches alone
    const [g, idle, switches] = [21, 22, 23].map(a.guest); a.shows(g, one, 'k1'); a.shows(g, two, 'k2'); a.perch.guests.said(switches, { t: 'open', permissions: true, page: null, next: 'p1', chat: one, csp: 'x', base: 'x' }); switches.sent.length = 0;
    // of those this one has connected to: one with two of its chats open here, one with none, one whose chat was closed
    // there since, one whose page hasn't come yet, and the first of the others again
    const chat = (sid) => ({ list: [row({ sid })] }), o = a.office(11), idleToo = a.office(12), closed = a.office(13, chat('s3')), late = a.office(14, chat('s4')), again = a.office(21, chat('s5'));
    const { key } = a.opens(o, 's1'); a.opens(o, 's2'); a.says(closed, { t: 'ended', page: a.opens(closed, 's3').key }); a.others.open(14, 's4'); a.opens(again, 's5'); for (const x of [idleToo, closed, late]) x.sent.length = 0;
    const p = a.perch.askSecretUse(ASK), [here, ...more] = a.shown; same([here.words, here.how, more], [WORDS, [true, BUTTONS], []]);
    // each once, all at one time, and never with the value: that the server hands to the command alone
    const [[asksG, ...noMore], [asksO, ...norHere]] = [a.asks(g), a.asks(o)], ids = [asksG.id, asksO.id];
    same([asksG, noMore, asksO, norHere], [{ t: 'ask', id: ids[0], page: 'k1', ask: 'secretUse', args: WORDS }, [], { t: 'ask', id: ids[1], page: key, ask: 'secretUse', args: WORDS }, []]); assert.notStrictEqual(...ids);
    same([idle, switches, idleToo, closed, late, again].map((x) => x.sent), Array(6).fill([]));
    same(await now(p), 'waits'); here.click('Allow'); same([await p, a.logged()], [true, []]);
    // with no other window joined, it is asked here alone
    a.perch.guests.gone(g); a.goes(o); a.goes(again); a.shown.length = 0; const alone1 = a.perch.askSecretUse(ASK); same([a.shown.length, [g, o, again].map((x) => a.asks(x).length)], [1, [0, 0, 0]]); a.shown[0].click('Deny'); same(await alone1, false);
    a.perch.dispose();
  });

  await check('the first answer counts, whoever gives it', null, async () => {
    const { again, logged, perch, told } = await asked(), names = ['here', 'guest', 'office'], SAID = { guest: 'works (browser)', office: 'works (desktop)' };
    for (const first of names) {
      for (const yes of [true, false]) {
        // the others' dialogs are open still: what he says there comes to nothing, also what that window says twice. He
        // is told so here alone, where the value is, if the first was another window's
        const { p, who } = again(), late = (x) => (x === 'here' && first !== 'here' ? [NOTICE(yes, SAID[first])] : []); same(await now(p), 'waits'); who[first](yes); same([first, yes, await now(p), told()], [first, yes, yes, []]);
        for (const x of names) { who[x](!yes); same([first, x, await now(p), told()], [first, x, yes, late(x)]); }
        // in one tick, one Allow and one Deny: the first counts
        for (const second of names.filter((x) => x !== first)) { const { p: p2, who: who2 } = again(); who2[first](yes); who2[second](!yes); same([first, second, await now(p2), told()], [first, second, yes, late(second)]); }
      }
    }
    // Escape, or the × of the dialog, is his no
    const { p, here } = again(); here.click(); same([await now(p), told(), logged()], [false, [], []]);
    perch.dispose();
  });

  await check('the dialog that is left', null, async () => {
    // it stands here still, after another window's answer has counted and the command has gone on with it: however he
    // closes it, he is told of that answer and whose it was, of all that the others say the first; in no log
    const a = await asked(), { g, h, o, o2, again, told } = a, all = [g, h, o, o2], NAMES = ['works (browser)', 'api (browser)', 'works (desktop)', 'api (desktop)']; a.logged();
    for (const [x, said] of all.map((x, i) => [x, NAMES[i]])) {
      for (const [yes, how] of [true, false].flatMap((y) => ['Allow', 'Deny', undefined].map((title) => [y, title]))) {
        const { p, here, says, stops } = again(), [none, ...late] = all.filter((y) => y !== x);
        says(none, {}); says(x, { value: yes }); for (const y of late) says(y, { value: !yes }); same([await now(p), told()], [yes, []]); stops();
        here.click(how); same([said, yes, how, await now(p), told(), a.ui.traces], [said, yes, how, yes, [NOTICE(yes, said)], []]);
      }
    }
    // nothing was allowed or denied by an answer that came once the command had stopped waiting; and where it couldn't
    // be shown here, none stands
    for (const yes of [true, false]) { const { p, here, says, stops } = again(); stops(); says(g, { value: yes }); await now(p); says(o, { value: yes }); here.click('Allow'); await settle(); same([yes, told(), a.logged()], [yes, [], []]); }
    const { p, here, says } = again(); says(g, { value: true }); await now(p); here.fails(new Error('no dialog')); same([await now(p), told(), a.logged()], [true, [], [UNSHOWN]]);
    // a window that gives itself no name isn't left out: it may be a program that has said Allow by itself
    const n = a.guest(23, { window: '', how: '' }); a.shows(n, a.sid, 'k5'); const t = again(); a.says(n, { t: 'answer', id: a.asks(n)[0].id, value: true }); await now(t.p); t.here.click('Deny'); same([await now(t.p), told()], [true, [NOTICE(true, '')]]);
    a.perch.dispose();
  });

  for (const way of ['by this window', 'by another one']) {
    await check(`an Allow before he can have read it, asked ${way}`, null, async () => {
      const a = await window1(), YES = 'Allow', NO = 'Deny', OWN = way === 'by this window'; let p;
      const o = OWN ? null : a.office(), { key, sent } = o ? a.opens(o) : {}, asks = () => { a.shown.length = 0; if (OWN) p = a.perch.askSecretUse(ASK); else a.says(o, { t: 'ask', id: 'a1', page: key, ask: 'secretUse', args: WORDS }); };
      /** What it has come to: 'waits' while he is asked. */
      const came = async () => { if (OWN) return now(p); await settle(); const [m = { value: 'waits' }] = sent(); return m.value; }; a.logged();
      // asked again in the same words, as often as it takes, and nothing is given till then; his no counts at once
      for (const [clicks, value] of [[[[YES, 1000]], true], [[[NO, 0]], false], [[[undefined, 0]], false], [[[YES, 999], [NO, 0]], false], [[[YES, 0], [undefined, 0]], false], [[[YES, 0], [YES, 999], [YES, 999], [YES, 1000]], true]]) {
        asks();
        for (const [i, [title, ms]] of clicks.entries()) { same([clicks, i, await came(), a.shown.map((x) => [x.words, x.how])], [clicks, i, 'waits', Array(i + 1).fill([WORDS, [true, BUTTONS]])]); a.shown[i].click(title, ms); }
        same([clicks, await came(), a.shown.length, a.told(), a.logged()], [clicks, value, clicks.length, [], []]);
      }
      // it can't be shown again: he was asked, but has given no answer that counts
      asks(); a.vs.fails = new Error(WORDS.detail); a.shown[0].click(YES, 999); same([await came(), a.shown.length, a.logged()], [OWN ? false : undefined, 1, [UNSHOWN]]);
      a.perch.dispose();
    });
  }

  await check('what is no answer', null, async () => {
    const a = await asked(), { g, o, h, again } = a, ODD = [{ value: 'Allow' }, { value: 'true' }, { value: 1 }, { value: {} }, { value: [true] }, { value: null }], NONE = [{}, { unknown: true, value: true }];
    // nothing but `true` allows, and nothing but `false` denies: whatever else another window says, he can answer here,
    // or in a third one
    for (const x of [g, o]) {
      for (const msg of [...ODD, ...NONE]) {
        const { p, who, says, id } = again(); a.logged(); says(x, msg); same([msg, await now(p)], [msg, 'waits']);
        same(a.logged(), (x === g ? ODD.slice(0, 1) : ODD).includes(msg) ? [`window ${x.pid}: left an ask's answer, "secretUse": it doesn't fit`] : []);   // a guest's, once
        says(x, { value: true }); same([msg, await now(p)], [msg, 'waits'], 'it has had its say'); if (msg.value === 1) who.here(true); else a.says(h, { t: 'answer', id: id.get(h), value: true }); same([msg, await now(p)], [msg, true]);
      }
      // nor is what tells of something on the way: that window may answer after it
      const { p, says } = again(); says(x, { more: true, value: true }); same(await now(p), 'waits'); says(x, { value: false }); same(await now(p), false);
      for (const id of [undefined, 7, '']) { a.logged(); a.says(x, { t: 'answer', id, value: true }); same(a.logged(), id === undefined ? [`window ${x.pid}: left "answer": its id doesn't fit`] : []); }
    }
    // another window's answer to it, over its own connection, though it knows the number: nothing comes of it
    const { p, says } = again(); for (const [x, from] of [[g, h], [g, o], [o, a.o2], [o, g]]) says(x, { value: true }, from); same(await now(p), 'waits'); says(g, { value: false }); same([await now(p), a.logged()], [false, []]);
    a.perch.dispose();
  });

  // a window that goes, or can't show it, has not answered: only where that is so of all, nobody can, and it is no
  for (const [how, x, goes] of [
    ['a guest breaks', 'g', (a) => { a.g.here = false; a.perch.guests.gone(a.g); }], ['a guest closes its tab', 'g', (a) => a.says(a.g, { t: 'close', page: 'k1' })], ['a guest opens its tab anew', 'g', (a) => a.shows(a.g, a.sid, 'k3', { page: 'k1' })],
    ['an office breaks', 'o', (a) => a.goes(a.o)], ['an office goes for good', 'o', (a) => a.goes(a.o, { dead: true })],
  ]) {
    await check(`gone unanswered: ${how}`, null, async () => {
      for (const last of ['Allow', 'Deny', 'nobody']) {
        const a = await asked(), { p, here, says } = a.again(); goes(a); same(await now(p), 'waits');
        says(a[x], { value: true }); same(await now(p), 'waits', 'what comes late comes to nothing');
        if (last !== 'nobody') { here.click(last); same(await now(p), last === 'Allow'); a.perch.dispose(); continue; }
        for (const y of [a.g, a.h]) a.perch.guests.gone(y); for (const y of [a.o, a.o2]) a.goes(y); same(await now(p), 'waits'); here.fails(new Error(`no dialog: ${WORDS.detail}`)); same([await now(p), a.logged()], [false, [UNSHOWN]]);
        a.perch.dispose();
      }
    });
  }
  await check('one that went just before it is asked', null, async () => {
    const a = await asked(); a.g.here = a.o.here = false; const { p, says } = a.again(); same(await now(p), 'waits'); for (const x of [a.h, a.o2]) says(x, {}); same(await now(p), 'waits'); a.shown[0].click('Allow'); same(await now(p), true); a.perch.dispose();
  });

  await check('no dialog here', null, async () => {
    // VS Code can't show it, at once or later: that is no answer of his, and the log says so, with no word of it
    const a = await asked(), e = new Error(`no dialog: ${WORDS.detail}`); a.logged();
    for (const atOnce of [true, false]) {
      const ask = () => { a.vs.fails = atOnce ? e : null; const t = a.again(); a.vs.fails = null; same(!t.here, atOnce); t.here?.fails(e); return t; };
      for (const yes of [true, false]) { const { p, who } = ask(); same([await now(p), a.logged()], ['waits', [UNSHOWN]]); who.guest(yes); same([await now(p), a.logged()], [yes, []]); }
      const { p, says } = ask(); for (const x of [a.g, a.h, a.o]) says(x, {}); same([await now(p), a.logged()], ['waits', [UNSHOWN]]); says(a.o2, { unknown: true }); same([await now(p), a.logged()], [false, []]);
    }
    a.perch.dispose();
  });

  // ---- the other side: another window holds the value, and asks this one

  await check('asked by the window of a chat that has a tab here', null, async () => {
    const a = await window1(), o = a.office(), { key, sent } = a.opens(o), asks = (page, x = {}) => a.says(o, { t: 'ask', id: 'a1', page, ask: 'secretUse', args: WORDS, ...x }); a.logged();
    for (const [title, value] of [['Allow', true], ['Deny', false], [undefined, false]]) {
      a.shown.length = 0; asks(key); const [{ words, how, click }, ...more] = a.shown; same([words, how, more, sent()], [WORDS, [true, BUTTONS], [], []]);
      click(title); await settle(); same([sent(), a.told()], [[{ t: 'answer', id: 'a1', value }], []]);
    }
    // one that can't be shown says nothing, which is told from his no; so does one for no tab that is here
    a.shown.length = 0; asks(key); a.shown[0].fails(new Error(WORDS.detail)); await settle(); same([copy(sent()), a.logged()], [[{ t: 'answer', id: 'a1' }], [UNSHOWN]]);
    a.shown.length = 0; asks('none'); await settle(); same([copy(sent()), a.shown, a.logged()], [[{ t: 'answer', id: 'a1' }], [], []]);
    a.perch.dispose();
  });

  await check('asked by a window with a tab on a chat of this one', null, async () => {
    const a = await window1(), sid = a.chat('Release notes'), [g, h] = [21, 22].map(a.guest); a.shows(g, sid, 'k1'); a.shows(h, sid, 'k2'); a.logged();
    const asks = (x, by = g) => a.says(by, { t: 'ask', id: 'a1', page: 'k1', ask: 'secretUse', args: WORDS, ...x }), answered = async (by = g) => { await settle(); return by.sent.splice(0); };
    for (const [title, value] of [['Allow', true], ['Deny', false], [undefined, false]]) {
      a.shown.length = 0; asks(); const [{ words, how, click }, ...more] = a.shown; same([words, how, more, await answered()], [WORDS, [true, BUTTONS], [], []]);
      click(title); same([await answered(), h.sent, a.told()], [[{ t: 'answer', id: 'a1', value }], [], []]);
    }
    a.shown.length = 0; asks(); a.shown[0].fails(new Error(WORDS.detail)); same([await answered(), a.logged()], [[{ t: 'answer', id: 'a1' }], [UNSHOWN]]);
    // nothing shows for a page that isn't between the two, nor for any other ask: that is answered at once, as by one
    // that has said nothing. And what doesn't fit is left, a text too long to be read too, which isn't cut
    a.shown.length = 0; asks({ args: { ...WORDS, detail: 'x'.repeat(20000) } }); a.shown[0].click('Deny'); await answered(); a.shown.length = 0; const before = copy([a.ui.infos, a.ui.copied, a.ui.panels.length]), had = new Set();
    // each kind and reason is logged once for a window
    const left = async (x, why, by) => { const line = `window ${(by || g).pid}: left ${why}`, more = had.has(line) ? [] : [line]; had.add(line); asks(x, by); same([x, await answered(by), a.shown, a.logged()], [x, [{ t: 'answer', id: 'a1' }], [], more]); };
    a.perch.guests.said(g, { t: 'open', permissions: true, page: null, next: 'p1', chat: sid, csp: 'x', base: 'x' }); await answered();
    for (const page of ['none', 'k2', sid, 'p1', undefined, 7]) await left({ page }, '"ask": its page isn\'t open there'); await left({ page: 'k1' }, '"ask": its page isn\'t open there', h);
    for (const [ask, args] of [['message', { level: 'info', text: 'aws configure' }], ['copy', { text: 'aws configure' }], ['page', { name: 'permissions' }], ['constructor', {}], [undefined, {}]]) await left({ ask, args }, '"ask": a guest has nothing of that kind to ask');
    for (const [k, ...values] of [['text', undefined, '', 7, 'x'.repeat(20001)], ['detail', undefined, '', 7, `${WORDS.detail}${'x'.repeat(20000)}`]]) for (const x of values) await left({ args: { ...WORDS, [k]: x } }, `an ask, "secretUse": its ${k} doesn't fit`);
    for (const id of [undefined, 7, '']) { asks({ id }); same([await answered(), a.shown], [[], []]); } same(a.logged(), ['window 21: left "ask": its id doesn\'t fit']);
    same(copy([a.ui.infos, a.ui.copied, a.ui.panels.length]), before);
    a.says(g, { t: 'close', page: 'k1' }); await left({}, '"ask": its page isn\'t open there');
    a.perch.dispose();
  });

  await check('never more than three dialogs of one window', null, async () => {
    const a = await window1(), sid = a.chat('Release notes'), [g, h] = [21, 22].map(a.guest); a.shows(g, sid, 'k1'); a.shows(h, sid, 'k2');
    const asks = async (by, page, id) => { a.says(by, { t: 'ask', id, page, ask: 'secretUse', args: WORDS }); await settle(); return [a.shown.length, by.sent.splice(0)]; }, FULL = 'window 21: left "ask": 3 of its asks are open here'; a.logged();
    for (const n of [1, 2, 3]) same(await asks(g, 'k1', `a${n}`), [n, []]); same([await asks(g, 'k1', 'a4'), a.logged()], [[3, [{ t: 'answer', id: 'a4' }]], [FULL]]);
    // another window has three of its own: one of those that he answers makes no place for the first window's. And the
    // dialogs of one that has gone stay on his screen, so they count for it once it is back
    same([await asks(h, 'k2', 'b1'), a.logged()], [[4, []], []]); a.shown[3].click('Allow'); same([await asks(g, 'k1', 'a5'), a.logged()], [[4, [{ t: 'answer', id: 'a5' }]], []]); a.perch.guests.gone(g); const back = a.guest(21); a.shows(back, sid, 'k3'); same([await asks(back, 'k3', 'd1'), a.logged()], [[4, [{ t: 'answer', id: 'd1' }]], [FULL]]);
    // each that he answers makes place for one, also one that couldn't be shown
    a.shown[1].click('Deny'); await settle(); same(await asks(back, 'k3', 'd2'), [5, []]); same((await asks(back, 'k3', 'd3'))[0], 5); a.shown[4].fails(new Error('no dialog')); await settle(); back.sent.length = 0; same(await asks(back, 'k3', 'd4'), [6, []]);
    a.logged(); a.perch.dispose();
  });
}

// ---- over real windows

/**
 * Window `x` keeps its dialogs open, in `w.dialogs`; and what comes to it from the others, as text, in `w.came`. Its
 * clock is `w.read` ms ahead: as long as he has taken to read them (clicks).
 */
const watches = (x) => x.run((w) => {
  const { guests, others: { tabs }, now } = w.perch; w.dialogs = []; w.came = []; w.read = 0; w.perch.now = () => now() + w.read;
  w.vscode.window.showWarningMessage = (text, { detail }) => new Promise((done) => { w.dialogs.push({ words: { text, detail }, done }); });
  for (const [at, k] of [[guests, 'said'], [tabs, 'officeSaid']]) { const does = at[k]; at[k] = (end, msg) => { w.came.push(JSON.stringify(msg)); return does(end, msg); }; }
});
/** The words of the dialogs in window `x`, once it has `n`; his click in the last of them; what `x` told him since. */
const dialogs = async (x, n) => { await x.until((w, k) => w.dialogs.length >= k, n); return x.run((w) => w.dialogs.map((d) => d.words)); };
const clicks = (x, title) => x.run((w, t, ms) => { w.read += ms; w.dialogs.at(-1).done(t && { title: t }); }, title, READ_MS);
const told = (x) => x.run((w) => w.ui.infos.splice(0));
/**
 * Window `x` holds the value, as a copy that one of its chats was given has hidden it, and serves it to commands with
 * its own server of the values. `command(start)` is a command that runs from then on, whose shell began at `start`, and
 * `fetch(start)` what aw-secret is told as that one asks for the value; `stops(start)` the same of one that is stopped
 * as it asks, once the server has seen that.
 */
async function holds(x) {
  const sock = await x.run(async (w, dir, value, held) => {
    const { createHeldValues, startSecretServer } = require('../src/secretServer'), values = createHeldValues(); w.table = [];
    values.hold('teams:build', [{ ...held, handle: 'k7q2xm', value }]);
    const server = await startSecretServer({ dir, held: values, ask: (q) => { w.waits = q.waits; return w.perch.askSecretUse(q); }, readProc: (pid) => w.table.find((p) => p.pid === pid) || null });
    return server.path;
  }, path.join(SOCKETS, 's'), VALUE, HELD);
  const claude = '/x/native-binary/claude', argv = ['/bin/bash', '-c', `source /tmp/snap.sh && eval '${COMMAND.split("'").join(`'"'"'`)}' < /dev/null && pwd -P >| /tmp/claude-4e9f-cwd`];
  const fetch = (start, timeoutMs = 8000) => request(sock, { op: 'value', handle: 'k7q2xm', shell: { pid: 30, start } }, { timeoutMs });
  return {
    command: (start) => x.run((w, table) => { w.table = table; }, [{ pid: 30, ppid: 20, start, exe: '/bin/bash', argv }, { pid: 20, ppid: 1, start: 's20', exe: claude, argv: [claude] }]),
    fetch, stops: async (start) => { await x.run((w) => { w.waits = null; }); const got = await fetch(start, 200); await x.until((w) => w.waits?.() === false); return got; },
  };
}
/** Window `web` shows the office's chat `sid` in a tab. */
async function shows(web, office, sid) {
  await web.until((w, pid) => !!w.perch.others.office(pid), office.pid);
  await web.run((w, pid, id) => { w.perch.others.open(pid, id); }, office.pid, sid);
  await web.until((w, id) => !!w.perch.others.tabs.get(id)?.end, sid);
}

async function overWindows() {
  for (const holder of ['office', 'web']) {
    await check(`held by the ${holder}`, { ssh: { remote: 'ssh-remote' } }, async (all) => {
      const { office, web, ssh } = all, held = all[holder], other = holder === 'office' ? web : office, windows = [office, web, ssh];
      const [sid, two] = await office.run((w) => [w.chat({ title: 'Release notes' }), w.chat({ title: 'Keys' })]); for (const x of windows) await watches(x);
      await web.until((w, n) => w.perch.others.list().length === n, 2); await office.until((w, n) => w.perch.others.list().length === n, 2); await ssh.until((w, n) => w.perch.others.list().length === n, 2);
      const { command, fetch, stops } = await holds(held), shown = (...n) => Promise.all(windows.map(async (x, i) => (await dialogs(x, n[i])).length)), count = (inHeld, inOther) => (holder === 'office' ? [inHeld, inOther, 0] : [inOther, inHeld, 0]);
      // what he is told, in the window that holds the value alone, and of the other one by its name
      const said = holder === 'office' ? 'works (browser)' : 'works (desktop)', toldSince = () => Promise.all([held, other, ssh].map(told)), NOTHING = [[], [], []]; await toldSince();
      // the windows are connected, and none shows a chat of another's: it is asked where the value is
      await command('s1'); let gets = fetch('s1'); same([await dialogs(held, 1), await shown(...count(1, 0))], [[WORDS], count(1, 0)]); await clicks(held, 'Allow'); same(await gets, { value: VALUE });
      // two tabs of the web's on the office's chats: both windows ask, once each, in the same words. The third doesn't
      await shows(web, office, sid); await shows(web, office, two);
      await command('s2'); gets = fetch('s2'); same([(await dialogs(held, 2)).at(-1), await dialogs(other, 1), await shown(...count(2, 1))], [WORDS, [WORDS], count(2, 1)]);
      // Allow in the other one gives it, with the dialog open where it is held; a no there, after that, changes nothing
      await clicks(other, 'Allow'); same([await gets, await toldSince()], [{ value: VALUE }, NOTHING]); await clicks(held, 'Deny'); same([await fetch('s2'), await shown(...count(2, 1)), await toldSince()], [{ value: VALUE }, count(2, 1), [NOTICE(true, said), [], []]]);
      // the first no refuses it, wherever; a yes after that gives nothing
      for (const [i, [first, then]] of [[held, other], [other, held]].entries()) {
        const start = `s${i + 3}`; await command(start); gets = fetch(start); await dialogs(held, i + 3); await dialogs(other, i + 2); await clicks(first, i ? undefined : 'Deny');
        same(await gets, { refused: 'no' }); await clicks(then, 'Allow'); same([await fetch(start), await shown(...count(i + 3, i + 2)), await toldSince()], [{ refused: 'no' }, count(i + 3, i + 2), i ? [NOTICE(false, said), [], []] : NOTHING]);
      }
      // a command that is stopped as it asks: his Allow in the other one, after that, is none, and none is told of
      const answers = (n) => held.until((w, k) => w.came.filter((msg) => msg.startsWith('{"t":"answer"')).length >= k, n);
      await answers(3); await command('s5'); same(await stops('s5'), null); await dialogs(held, 5); await dialogs(other, 4); await clicks(other, 'Allow'); await answers(4); await clicks(held, 'Deny'); same(await toldSince(), NOTHING);
      // the value went to the command alone, and no log has a word of any of it
      for (const x of windows) { const { came, traces } = await x.run((w) => ({ came: w.came.join('\n'), traces: w.ui.traces.join('\n') })); assert.ok(!came.includes(VALUE), came); for (const word of SECRETS) assert.ok(!traces.includes(word), traces); }
      // the other one breaks with its dialog open: his answer where the value is held still counts
      await command('s6'); gets = fetch('s6'); await dialogs(held, 6); await dialogs(other, 5); await other.kill(); await clicks(held, 'Allow'); same([await gets, await told(held)], [{ value: VALUE }, []]);
    });
  }
}

(async () => {
  await oneWindow();
  await overWindows();

  console.log('SECRET ASK OK');
  process.exitCode = 0;
})().catch((e) => { console.error(`FAILED: ${e.check || ''}\n`, e); process.exit(1); });
