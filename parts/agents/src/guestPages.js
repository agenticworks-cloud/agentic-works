'use strict';
// The pages of this window's chats that other windows show (note 225). A guest is a window connected to this one, the
// end that src/windowLink.js gives for it; a guest page is a page of a chat of this window's in a tab of the guest's.
// Each has an entry in the shape of PerchView.panels' own, whose panel is a stand-in: what the host sets on it or posts
// to it goes to the guest, so the host writes, names and answers a guest page as it does one of its own.
// A guest may have the permission switches of this window too, on one page besides those of the chats.
// What a guest sends comes to said(), and is checked there field by field. What doesn't fit is left, and logged once,
// by its kind and the field alone, never with what it says.
const { createHash, randomBytes } = require('crypto');
const { there, createAsker, answerAsk, ANSWER } = require('./asks');
const { ownVersion } = require('./codeIndex');
const { isText, isFlag, isCount, isObject, areTexts, maybe, orNull, misfit } = require('./fits');
const ItemLines = require('./itemLines');
const { CENTRAL_ROWS } = require('./permissions');
const { windowSaid } = require('./windowLink');

const NONE = Object.freeze([]);   // the pages of a chat while no window shows any: asked for with each piece of each answer
const KNOWN_MS = 10 * 60000;      // for how long a page that has gone is known: it may be opened again
const PUTS = 100;                 // of the words that came into a page's box, the last so many are kept for that
const ASKS = 3;                   // a guest's asks for a hidden value that may be open here at a time

const LISTS = ['chips', 'due', 'ids', 'images', 'paths', 'uris'];   // the fields of a page's messages that are lists
/** Whether `x` is a message of a page: a type, and plain values but for the lists and the answers to a question. */
const isSaid = (x) => isObject(x) && isText(x.type) && Object.entries(x).every(([k, v]) => (
  LISTS.includes(k) ? Array.isArray(v) : k === 'answers' ? isObject(v) : !isObject(v)));
/** Whether `x` is what is in front in a window, as ideContext gives it: null for nothing. */
const isFront = orNull((x) => ['block', 'tag', 'what', 'file'].every((k) => isText(x[k])));
/** What is known of a page where nothing is (createGuestPages' entries). */
const fresh = () => ({ attention: false, box: { chips: [], prefill: '' }, taken: 0, going: new Set(), added: 0, put: 0, puts: [], listed: new Map() });
const HOWS = ['insert', 'append', 'line', 'fill'];   // how words go in a box: PerchView.deliver's kinds
/** Whether what a page is posted puts words in its box: words that come, or that ✎ on the page itself asked for. */
const isForBox = ({ type, ev }) => type === 'event' && (HOWS.includes(ev.kind) || (ev.kind === 'unqueued' && ev.ok && !ev.quiet));
// what only this window's own pages say, of its tabs and its side bar: from another window's page nothing comes of it
const NOT_HERE = new Set(['activate', 'close', 'sideBarNarrow', 'explorerTab', 'pastRefresh', 'openPast', 'renamePast', 'forkPast', 'skillChoice', 'catalogChoice',
  'trimChoice', 'trimSettings', 'keepChoice', 'keepSettings', 'ruleSwitch', 'ruleOpen', 'repoSwitch', 'repoServer', 'todo']);

/**
 * What a guest may have done here by a command of its window, by the name in `run`, with what fits each of its `args`
 * (PerchView.doFor): for a page it has in front, what the title bar and the palette do for a tab; for a chat, which
 * needs no page there, what the guest knows of it before this window does.
 */
const RUNS = {
  page: new Map(['handoff', 'continueInCodex', 'continueInClaude', 'rename', 'topic', 'stop', 'voice', 'voiceCancel', 'permissions', 'meterLogin', 'meterRefresh', 'refreshModels',
    'new', 'newClaude', 'newClaudeGateway', 'newCodex', 'sessions', 'secretCheckOff', 'secretCheckOn'].map((run) => [run, {}])),
  chat: new Map(Object.entries({ setTitle: { title: isText }, tldr: { tldr: (x) => !!ItemLines.valid(x) } })),
};
const runsOf = ({ chat }) => (chat === undefined ? RUNS.page : RUNS.chat);

/**
 * What each message of a guest has, by its kind in `t`: its fields, and what fits each. A field not named here is no
 * fault. Nor is `page` named but for open: an answer has none, nor has a `do` that names a `chat`, and in the others it
 * has to be the key of a page open there. What an ask has besides its id is checked by what it asks (answerAsk).
 */
const SHAPES = new Map(Object.entries({
  open: { page: orNull(isText), next: isText, chat: isText, have: orNull(isText), puts: isCount, csp: isText, base: isText, remotes: areTexts,
    seen: (x) => isObject(x) && isFlag(x.visible) && isFlag(x.active) },
  close: {},
  say: { msg: isSaid },
  seen: { visible: isFlag, active: isFlag },
  // files, or words and how they go in
  add: { n: (x) => isCount(x) && x > 0, files: maybe(areTexts), text: (x, m) => !!m.files || isText(x), how: (x, m) => !!m.files || HOWS.includes(x) },
  // for a page of its or for a chat here, never both
  do: { chat: (x, m) => x === undefined || (isText(x) && m.page === undefined), run: (x, m) => runsOf(m).has(x),
    args: (x, m) => isObject(x) && !misfit(runsOf(m).get(m.run), x) },
  answer: ANSWER,
  ask: { id: isText },
}));
/** And for an open with `permissions`, of the page of the switches: `chat` is the one under This tab, null for none. */
const OPEN_SWITCHES = { next: isText, chat: orNull(isText), csp: isText, base: isText };
/** What the page of the switches says (permissionsTab.js), by its type, and what fits each field. */
const CLICKS = new Map(Object.entries({
  ready: {},
  set: { row: (x) => x === 'all' || CENTRAL_ROWS.includes(x), value: isFlag },
  place: { kind: (x) => x === 'workspace' || x === 'copy', path: isText },
}));

/**
 * The guest pages of `view`, the window's PerchView; `now` is the clock, and `log` takes a line for the log. An entry
 * is { key, guest, sid, panel, ready, spinning, icon, box, attention, visible, active, stamp, remotes, ui }, and what
 * is numbered, below: `key` is what the two windows call the page by, `stamp` says which HTML it has, and `remotes` are
 * its window's own (remoteAuthorities). `box` has what a Session has of its own page's box, { chips, atOffer, prefill,
 * focusBox }, and `attention` is the mark in its title. `ui` opens in its window what a click in the page leads to
 * (there, in asks.js); once the page has gone, nothing. It has the page's `key`, by which one that goes on after a
 * break is found again.
 * A connection can break around whatever goes over it, and the page may be opened again then. So that nothing is lost
 * or done twice, what the two say of its box has numbers:
 * - `taken`: of the last message taken from the page, and `going`, those that no line shows yet, as they wait to be put
 *   together.
 * - `added`: of the last thing that its window put in the box (add). That it is there is said with what shows it: words
 *   with words, and files with the list of them.
 * - `put`: of the last thing that came into the box from here. `puts` has the last of the words, each { put, added,
 *   msg }, and `listed` has the files, by path, each with the number of the list that told the page of it first, or 0
 *   for one that the page itself named.
 * What the page of a window that was away hasn't had is told with the page, as `missed`, or listed for it anew. Where
 * that window hasn't the page there any more, the one that comes is told of it (`late`) as it gets ready.
 * The page of the switches (note 710) is no entry: it is one more page of this window's Permissions tab, which draws it
 * and does what is clicked there. Each guest has one, whichever chat it was opened from, and it goes with the guest.
 * - get(key), of(sid), all(): the entry of a page, those of a chat, and all. A page that another took the place of has
 *   that one's, as what it wrote is that one's now.
 * - mark(s, on): chat `s` has something for the user, so each of its pages that isn't in view is marked; with `on`
 *   false, nothing in it waits for them, and none is. Whether that changed one, to be drawn then (sendTabs).
 * - missed(key, msg): the answer `msg` is for a page that has gone. If it is for its box, the page has it once it is
 *   back.
 * - said(guest, msg): what a guest sent. It never throws: an error of the host's on the way is logged.
 * - gone(guest): the guest's connection has ended, and its pages go with it.
 * - ended(sid): the chat is about to go from here. Each page of it is told, and goes.
 */
function createGuestPages(view, { vscode, now, log }) {
  const pages = new Map();   // the entries, by key
  const kept = new Map();    // what is known still of the pages that have gone, by key, each `until` when (drop)
  const nextOf = new Map();  // the key of the page that took the place of another, by that one's
  const switches = new Map();     // the page of the switches that a guest has, { guest, key, page }, by guest
  const askers = new WeakMap();   // what each guest was asked, for its pages (createAsker), by guest
  const noted = new WeakMap();    // what was logged as left of what each guest sent, by guest
  const dialogs = [];             // the windows whose asks are open here, each by its pid once for each of them
  const isOpen = (e) => pages.get(e.key) === e;
  /** Whether `key` names a page that is open in a guest, or a chat, by whose id its own tab goes. */
  const inUse = (key) => pages.has(key) || !!view.get(key) || [...switches.values()].some((x) => x.key === key);
  /** The key of the page that has the place of page `key` now: maybe that is the second since, or the page itself. */
  const nowOf = (key) => { while (nextOf.has(key)) key = nextOf.get(key); return key; };
  const logOf = (guest) => (line) => log(`other windows: window ${guest.pid}: ${line}`);
  /** The same for what doesn't fit, each line once: one of a newer version may send such a thing time and again. */
  const leftOf = (guest) => (line) => {
    const had = noted.get(guest) || new Set();
    if (!had.has(line)) { noted.set(guest, had.add(line)); logOf(guest)(line); }
  };
  const left = (guest, what, why) => leftOf(guest)(`left ${what}: ${why}`);
  const failed = (guest, what) => (e) => logOf(guest)(`${what}: ${(e && e.stack) || e}`);

  /** An icon as another window is told of it, by plain paths: { file }, { light, dark } or a theme's own, { theme }. */
  function iconSaid(icon) {
    if (!icon) return null;
    if (icon instanceof vscode.ThemeIcon) return { theme: icon.id };
    return icon.light ? { light: icon.light.path, dark: icon.dark.path } : { file: icon.path };
  }

  /**
   * What a webview goes by as a page is written for it, of one in another window: that has said how the address of a
   * file begins there (`base`), and what its page may load from (`csp`).
   */
  const writtenFor = ({ csp, base }) => ({
    cspSource: csp, options: {}, html: '', asWebviewUri: (uri) => base + uri.path.split('/').map(encodeURIComponent).join('/') });

  /**
   * What stands for a tab's panel in entry `e`, whose window `asked` for it with an open. Nothing is sent before the
   * page is open, nor once it has gone.
   */
  function standIn(e, asked) {
    let title = '', iconPath;
    const send = (msg) => { if (isOpen(e)) e.guest.send({ ...msg, page: e.key }); };
    return {
      webview: { ...writtenFor(asked), postMessage: (msg) => { if (isOpen(e)) send({ t: 'post', msg: itsLine(e, msg), ...numbered(e, msg) }); } },
      get title() { return title; },
      set title(x) { title = x; send({ t: 'look', title }); },
      get iconPath() { return iconPath; },
      set iconPath(x) { iconPath = x; send({ t: 'look', icon: iconSaid(x) }); },
      get visible() { return e.visible; },
      get active() { return e.active; },
      reveal() { /* its tab is the other window's to show */ },
      dispose() { if (isOpen(e)) drop(e); },
    };
  }

  /**
   * A message's line says who wrote it (byOf). One of a page whose place `e` has taken is `e`'s now, but none of its
   * own messages, which have numbers from 1: by 0, the page keeps the words of a line that waits, and nothing else.
   */
  function itsLine(e, msg) {
    const by = msg.type === 'event' && msg.ev.kind === 'user' && msg.ev.by, key = by && by.slice(0, by.lastIndexOf('#'));
    return key && key !== e.key && nowOf(key) === e.key ? { ...msg, ev: { ...msg.ev, by: `${e.key}#0` } } : msg;
  }

  /** Words that come into the box of page `e` are kept, by the next number, with that of the last `add` by then. */
  function keep(e, msg) {
    e.puts.push({ put: ++e.put, added: e.added, msg });
    if (e.puts.length > PUTS) e.puts.shift();
    return e.put;
  }

  /** What goes with a message for page `e`: the number of what it puts in the box, and that of the last `add` there. */
  function numbered(e, msg) {
    const lists = msg.type === 'tabs', { chips } = e.box;
    let put = isForBox(msg) ? keep(e, msg) : 0;
    if (lists) {
      if (chips.some((c) => !e.listed.has(c.path))) put = ++e.put;
      e.listed = new Map(chips.map(({ path }) => [path, e.listed.get(path) ?? put]));
    }
    return { ...(put ? { put } : {}), ...(e.added && (put || lists) ? { added: e.added } : {}) };
  }

  function missed(key, msg) {
    const e = kept.get(nowOf(key));
    if (e && e.sid === msg.sid && isForBox(msg)) keep(e, msg);
  }

  function askerOf(guest) {
    if (!askers.has(guest)) askers.set(guest, createAsker((msg) => guest.send(msg), { onUnknown: sayOld }));
    return askers.get(guest);
  }

  /**
   * The window of page `key` is of a version that doesn't know an ask: that page says so, for now and there alone. The
   * page of the switches has no place for a line.
   */
  function sayOld(key) {
    const e = pages.get(key);
    if (e) view.sendTo(key, e.sid, { kind: 'note', level: 'warn', text: `This window needs an update for that: it runs Agentic Works ${e.guest.version}, and ${windowSaid(view.me)} ${ownVersion()}.` });
  }

  /** Page `e` has gone. What open, missed and mark go by is kept of it, and not its HTML, some 390 KB. */
  function drop(e) {
    const { key, guest, sid, attention, box, taken, going, added, put, puts, listed } = e;
    pages.delete(key);
    kept.set(key, { sid, attention, box, taken, going, added, put, puts, listed, until: now() + KNOWN_MS });
    view.stopDrawing(e);
    askerOf(guest).gone(key);   // what was asked for it is dismissed
  }

  /** What is known of page `key` of chat `sid`, which has gone; undefined for one long gone, or never here. */
  function known(key, sid) {
    for (const [k, x] of kept) if (x.until <= now()) kept.delete(k);
    const e = kept.get(key);
    return e && e.sid === sid ? e : undefined;
  }

  /**
   * A guest opens a page of chat `chat`, in a tab that has page `page`, or none (null). The page is written for the
   * guest and gets the key `next`; if the HTML that the tab has (`have`, its stamp) is as it would be now, that page
   * goes on, by the key it had. A key in use is refused: it would mean two pages, or a chat's own tab, which goes by
   * the chat's id. The guest is told whether anything is `known` of the page its tab has, and what: the last message
   * taken from it, as it may have sent one and never heard that it was taken; those of its messages that the chat has
   * and no line shows yet (`waits`); the last `add`; and what came into its box after what it had last (`puts`). A page
   * that goes on counts its messages from there, a new one from 1. The rest is the tab's, whichever page it has: its
   * box is handed to a new one, and its mark outlives its page. One that isn't in view as a prompt waits already is
   * marked, too.
   */
  function open(guest, msg) {
    const { page, next } = msg, s = view.get(msg.chat), before = pages.get(nowOf(page));
    if (inUse(next)) return 'its next key is in use';
    if (view.get(page) || (before && before.guest !== guest)) return "its page isn't its own";
    if (before) drop(before);
    if (!s) { guest.send({ t: 'ended', page: page || next }); return ''; }
    s.takePicks();   // a tab that comes from another window with this chat may have waited there, for him to pick in it
    // the messages taken are that page's own. The box is the tab's, so it is that of the page that took its place,
    // which the guest may never have had
    const { visible, active } = msg.seen, was = known(page, s.id), { taken, going } = was || fresh(), { attention, added, put, listed, box, puts: all } = known(nowOf(page), s.id) || fresh();
    const puts = all.filter((x) => x.put > msg.puts), late = msg.have === null;
    const e = { key: '', guest, sid: s.id, panel: null, ready: false, spinning: null, icon: null,
      box: { chips: box.chips.filter((c) => !(listed.get(c.path) <= msg.puts)), atOffer: new Map(), prefill: box.prefill, focusBox: false },
      attention: !visible && (attention || s.pending.size > 0), taken: 0, going: new Set(), added, put: Math.max(put, msg.puts), puts, late, listed: new Map(),
      visible, active, stamp: '', remotes: msg.remotes, ui: null };
    e.panel = standIn(e, msg);
    const { webview } = e.panel, htmlOf = view.pageHtml(webview), window = windowSaid(view.me);
    e.stamp = createHash('sha256').update(htmlOf('', { window, key: '' })).digest('hex');
    const same = page !== null && msg.have === e.stamp, key = same ? page : next;
    if (same) Object.assign(e, { taken, going }); else webview.html = htmlOf(randomBytes(16).toString('hex'), { window, key });
    view.drawTab(s, e);
    e.key = key;
    // not async: that would hand an answer on a few ticks late, and one given after it, at another window, would count
    e.ui = { key, ...there((name, args, o) => (isOpen(e) ? askerOf(guest).ask(name, args, { ...o, page: key }) : undefined), { log: leftOf(guest) }) };
    pages.set(key, e);
    if (page !== null) nextOf.set(page, key);
    nextOf.delete(key);   // it has its own place, also one that had lost it: so each way ends
    guest.send({ t: 'page', page: key, same, stamp: e.stamp, ...(same ? {} : { html: webview.html }), title: e.panel.title, icon: iconSaid(e.panel.iconPath),
      roots: webview.options.localResourceRoots.map((u) => u.path), folder: s.workdir(), known: !!was, taken, waits: [...going, ...s.unshown(page)], added, missed: late ? [] : puts });
    // a page that goes on is ready as it is, and may still show a dictation: none runs, as what was asked for it ended
    // with the connection it had. A new page says itself that it is ready; every page is told now of a drawing that its
    // tab has begun
    if (same) { view.onMessage({ type: 'ready' }, key); view.sendTo(key, s.id, { kind: 'voice', phase: 'idle' }); } else view.sendTabs();
    return '';
  }

  /**
   * A guest opens the page of the switches, by the key `next`, for the chat `chat` or for none. With the key that its
   * page has, that goes on, for this chat from now on; else the new one takes its place.
   */
  function openSwitches(guest, { next: key, chat, csp, base }) {
    const goesOn = switches.get(guest)?.key === key;
    if (!goesOn && inUse(key)) return 'its next key is in use';
    closeSwitches(guest);
    const webview = { ...writtenFor({ csp, base }), postMessage: (msg) => { guest.send({ t: 'post', page: key, msg }); } };
    const page = view.permissionsTab.guest({ webview }, chat);
    switches.set(guest, { guest, key, page });
    if (goesOn) page.message({ type: 'ready' });
    else guest.send({ t: 'page', permissions: true, page: key, html: webview.html, title: `Permissions, ${windowSaid(view.me)}`, roots: webview.options.localResourceRoots.map((u) => u.path) });
    return '';
  }
  function closeSwitches(guest) {
    switches.get(guest)?.page.dispose();
    switches.delete(guest);
  }

  /** What each message does that names a page open in its guest; like open, it returns why it was left, or ''. */
  const DOES = {
    close(e) { drop(e); view.syncBudget(); return ''; },
    /** What the page's own script said, and with it what is in front in the guest, for a message to the agent. */
    say(e, { msg, front = null }) {
      if (NOT_HERE.has(msg.type)) return `${msg.type} is for this window's own pages`;
      if (msg.sid && msg.sid !== e.sid) return 'it is for another chat';
      if (msg.type === 'send') {
        // taken once: a page that never heard that its message was taken sends it again, by the same number
        if (!msg.sid || !Number.isInteger(msg.n) || msg.n < 1) return 'a message to the agent, with no number or no chat';
        if (msg.n <= e.taken) return '';
        e.taken = msg.n;
        // it names its files by their paths (`paths`): those that it kept while the two windows were apart are in no
        // list here, and in one made since the others have new ids. All join the page's list now, and go from there;
        // so does one that is no more on the disk, for the message to say so. None is news to the page
        if (msg.paths) {
          for (const p of msg.paths) e.listed.set(p, 0);
          view.get(e.sid).addChips(msg.paths, e.box, { gone: true });
          msg = { ...msg, chips: e.box.chips.filter((c) => msg.paths.includes(c.path)).map((c) => c.id) };
        }
      }
      // VS Code can start its script anew, as when its tab goes to a window of its own. It counts on from there, as the
      // numbers that it would begin with are taken
      if (msg.type === 'ready' && e.taken) e.panel.webview.postMessage({ type: 'sent', sid: e.sid, n: e.taken });
      if (!isFront(front)) { left(e.guest, 'what is in front, of a "say"', "it doesn't fit"); front = null; }   // the message goes without it
      const missed = msg.type === 'ready' && e.late ? e.puts.splice(0) : [];
      view.heard(msg, e.key, front);
      if (msg.type === 'send') waitsFor(e, msg.n);
      if (msg.type === 'ready') e.late = false;
      for (const x of missed) e.panel.webview.postMessage(x.msg);
      return '';
    },
    /** Whether the page is in view in the guest, and in front there. */
    seen(e, { visible, active }) {
      Object.assign(e, { visible, active });
      if (visible && e.attention && !view.get(e.sid).pending.size) { e.attention = false; view.sendTabs(); }
      view.syncBudget();
      return '';
    },
    /** What the guest itself puts in the page's box, once each. Where nothing shows for it, that is said too. */
    add(e, { n, files, text, how }) {
      if (n <= e.added) return '';
      e.added = n;
      if (!files) view.deliver(e.sid, text, how, { by: `${e.key}#0` });
      else if (!view.get(e.sid).addChips(files, e.box)) view.sendTabs();
      return '';
    },
    do: (e, msg) => runFor(e.guest, e, msg),
  };
  /** The same for a guest's page of the switches. */
  const ON_SWITCHES = {
    close({ guest }) { closeSwitches(guest); return ''; },
    /** A place, a folder or a copy, has its switches on a page that only this window can open: he is told so there. */
    say({ guest, key, page }, { msg }) {
      const shape = CLICKS.get(msg.type), field = shape && misfit(shape, msg);
      if (!shape || field) return shape ? `its ${field} doesn't fit` : 'the page of the switches says nothing of that kind';
      if (msg.type === 'place') askerOf(guest).ask('message', { level: 'info', text: `A folder's own switches are changed in ${windowSaid(view.me)}, on its Repos page.` }, { page: key });
      else page.message(msg);
      return '';
    },
  };

  /** Message `n` of page `e` may wait to be put together: for a list of files, or for the chat's next account. */
  function waitsFor({ sid, going }, n) {
    const { sendWait } = view.get(sid), over = () => { going.delete(n); };   // Session.send
    if (sendWait) { going.add(n); sendWait.then(over, over); }
  }

  /** A command of the guest's window, for its page `key` of chat `sid`, or for the chat alone. What fails is logged. */
  function runFor(guest, { key, sid }, { run, args }) {
    view.doFor(key, sid, run, args).catch(failed(guest, '"do"'));
    return '';
  }

  /**
   * A guest holds a value that an agent's command asks for, and asks him here too (note 721): the one thing that a
   * guest has to ask. It shows only while the guest has a chat of this window's open, on the page it names, and never
   * more than ASKS at a time: no code can close them, and a window that errs isn't to fill his screen. Any other is
   * answered without a value, which is no answer of his.
   */
  function asked(guest, msg) {
    const { pid } = guest, isIts = pages.get(msg.page)?.guest === guest;
    const why = msg.ask !== 'secretUse' ? 'a guest has nothing of that kind to ask' : !isIts ? "its page isn't open there"
      : dialogs.filter((x) => x === pid).length >= ASKS ? `${ASKS} of its asks are open here` : '';
    if (why) { guest.send({ t: 'answer', id: msg.id }); return why; }
    dialogs.push(pid);
    answerAsk(view.here, msg, (x) => guest.send(x), { from: guest, log: leftOf(guest) }).then(() => { dialogs.splice(dialogs.indexOf(pid), 1); });
    return '';
  }

  /** Takes a guest's message; returns why it was left, or ''. */
  function take(guest, msg) {
    const ofSwitches = msg.t === 'open' && msg.permissions === true, shape = ofSwitches ? OPEN_SWITCHES : SHAPES.get(msg.t);
    if (!shape) return 'not known here';
    const field = misfit(shape, msg);
    if (field) return `its ${field} doesn't fit`;
    if (msg.t === 'open') return ofSwitches ? openSwitches(guest, msg) : open(guest, msg);
    if (msg.t === 'answer') { askerOf(guest).answered(msg); return ''; }
    if (msg.t === 'ask') return asked(guest, msg);
    if (msg.t === 'do' && msg.chat) return view.get(msg.chat) ? runFor(guest, { sid: msg.chat }, msg) : "its chat isn't here";
    const its = switches.get(guest), e = pages.get(msg.page);
    if (its && its.key === msg.page && ON_SWITCHES[msg.t]) return ON_SWITCHES[msg.t](its, msg);
    return e && e.guest === guest ? DOES[msg.t](e, msg) : "its page isn't open there";
  }

  function said(guest, msg) {
    const kind = String(JSON.stringify(msg.t)).slice(0, 20);
    let why = '';
    try { why = take(guest, msg); } catch (e) { failed(guest, kind)(e); }
    if (why) left(guest, kind, why);
  }

  function gone(guest) {
    for (const e of pages.values()) if (e.guest === guest) drop(e);
    closeSwitches(guest);
    view.syncBudget();
  }

  function mark(s, on = true) {
    let changed = false;
    for (const e of of(s.id)) {
      const was = e.attention;
      e.attention = on && (was || !e.visible);
      changed = changed || e.attention !== was;
    }
    for (const e of kept.values()) if (e.sid === s.id) e.attention = on;   // one that isn't there isn't in view
    return changed;
  }

  function ended(sid) {
    for (const e of of(sid)) {
      e.guest.send({ t: 'ended', page: e.key });
      drop(e);
    }
  }

  const of = (sid) => (pages.size ? [...pages.values()].filter((e) => e.sid === sid) : NONE);
  return { get: (key) => pages.get(nowOf(key)), of, all: () => [...pages.values()], mark, missed, said, gone, ended };
}

module.exports = { createGuestPages };
