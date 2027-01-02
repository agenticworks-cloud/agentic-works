'use strict';
// This window's tabs on chats that run in the user's other windows (note 225). An office is a window this one has
// connected to, the end that windowLink.js gives for it; a shared tab is an editor tab here on one of its chats. The
// office writes the tab's page and says what it shows. This window shows it and carries what the two say to each other,
// as they say it. What only this window knows it adds: what is in front here, whether the page is in view, and what
// is put in the page's box from here.
// Once nothing reaches the chat, its tab stays, and says why in a strip: its window has gone, the chat was closed
// there, or the two can't be joined. As soon as a window has the chat, the tab goes on with that one, by itself. Till
// then the strip can have a button that opens the conversation in a tab of this window's own. What the user types is
// his, whatever happens to either window. What is known of the chat is kept with the workspace: as this window starts
// again, VS Code brings its tabs back, and those that VS Code has lost come back by that, and each looks for its chat.
// Two windows can have the very same chat: a tab goes on with the other once its own has it no more, with no strip.
// A tab with an office's permission switches (note 710) is the office's page too, and no chat's: it goes with the
// connection, as what it shows may be true no more by then, and nothing brings it back.
// What an office sends is checked field by field as it comes, as is what its page says of its box. What doesn't fit is
// left, and never throws here.
const { randomBytes, randomUUID } = require('crypto');
const { there, createAsker, answerAsk, ANSWER } = require('./asks');
const { dropPaths } = require('./chips');
const { isWords, isText, isFlag, isCount, areTexts, every, maybe, misfit } = require('./fits');
const { HERE, TOO, BOX, createOpenHere } = require('./openHere');
const { plainPage } = require('./plainPage');
const { MAX_LINE, NUMBER, windowSaid } = require('./windowLink');

const SHARED_TYPE = 'perch.shared';   // the webview panel type of a shared tab
const SWITCHES_TYPE = 'perch.sharedPermissions';   // and of one with an office's switches, which VS Code never brings back
const GONE_MS = 180000;               // so long after its window went, a chat that no window has can be opened here
// ms: a connection that isn't back after `lost` counts as its window gone, and after `gone` see above. While a tab
// reaches nothing, how things stand is looked at every `look`. A page has `box` to say what is in its box
const TIMES = { lost: 10000, gone: GONE_MS, look: 1000, box: 1000 };
const KEPT = 'perch.sharedTabs.v1', KEEPS = 100;   // the workspace's own state has the last so many records of tabs
const NO_BOX = Object.freeze({ text: '', shots: Object.freeze([]) });
// what a page says with nothing done in it: as it starts, and of what its transcript, or a table open in it, shows
const BY_ITSELF = new Set(['ready', 'findFiles', 'indexStatus', 'subagentUsage']);

const isIcon = (x) => x === null || isText(x?.theme) || isText(x?.file) || (isText(x?.light) && isText(x?.dark));
const isPost = (x) => isText(x?.type) && x.type !== 'frame';   // the words of a `frame` are this window's
/** What each message of an office has, by its kind in `t`, and what fits each field: `page` is the key of a page. */
const SHAPES = new Map(Object.entries({
  page: { same: isFlag, html: (x, { same }) => same === true || isText(x), stamp: isText, title: isWords, icon: isIcon, roots: areTexts, folder: isText,
    known: isFlag, taken: isCount, waits: every(isCount), added: isCount, missed: every((x) => isCount(x?.put) && isCount(x.added) && isPost(x.msg)) },
  look: { title: maybe(isWords), icon: maybe(isIcon) },
  post: { msg: isPost, added: maybe(isCount), put: maybe(isCount) },
  ended: {},
  ask: { id: isText },   // the rest is checked by what it asks (answerAsk)
}).map(([t, fields]) => [t, { page: isText, ...fields }]));
SHAPES.set('answer', ANSWER);   // to what this window asked the office (uiOf): it names no page
/** The same for what is for the tab with its switches, whose `page` has a mark, `permissions`. */
const OF_SWITCHES = new Map([['page', { html: isText, title: isWords, roots: areTexts }], ['post', { msg: isPost }], ['ask', SHAPES.get('ask')]]);

/**
 * The strip of a shared tab, { text, button: { id, label } or null, held }, by the `state` of its chat's window; null
 * for none. `held`: nothing is sent, and no button of the page works. The states are 'live', and:
 * - 'quiet': it is connected, and doesn't answer.
 * - 'gone': it has closed, or is restarting. `late`: so long ago that the chat can be opened here (GONE_MS).
 * - 'closed': the chat was closed there.
 * - 'number': it can't be joined, as its connection has another `number` than this window's. `version` is its Agentic
 *   Works, '' where it is from before there were numbers, and `mine` this window's.
 * - 'off': it doesn't share its chats now. 'offHere': this window shows no other's.
 * `said` is its name as the user is told of it. `there`: a window that this one can't join has the conversation open,
 * so that an agent may run on it. A `blank` chat never had a message: there is nothing to open, so it has no button.
 */
function stripOf({ state, said, blank, version, mine, number, late, there }) {
  const here = there ? TOO : HERE;
  const [text, button] = {
    quiet: [`${said} isn't answering`],
    gone: [`${said} has closed or is restarting, and its chats with it. What you type stays here.`, late && here],
    closed: [`This chat was closed in ${said}${blank ? ' before it had a message' : ''}.`, here],
    number: [`${said} runs ${version ? `Agentic Works ${version}, which` : 'an Agentic Works that'} can't share its chats with this window's ${mine}. Update ${number > NUMBER ? 'this window' : 'that one'}.`, TOO],
    off: [`${said} has stopped sharing its chats. Switch on agents.otherWindows.enabled there to see this one again.`, TOO],
    offHere: ["This window doesn't show other windows' chats now: agents.otherWindows.enabled is off here.", TOO],
  }[state] || [];
  return text ? { text, button: (!blank && button) || null, held: state !== 'quiet' } : null;
}

/**
 * How VS Code draws another window's tabs here, those of its chats and the one with its switches: the title in the
 * colour of a link, and a word on hover. It asks this for every tab and file that it shows, by its address. That of a
 * page has the type of its panel, and nothing of the window it is of: a chat's page says that itself (#runs in
 * webview.js).
 */
const tabLook = ({ ThemeColor }) => ({
  provideFileDecoration({ scheme, path }) {
    const its = scheme === 'webview-panel' && [SHARED_TYPE, SWITCHES_TYPE].some((type) => path.includes(`webview-${type}-`));
    return its ? { color: new ThemeColor('textLink.foreground'), tooltip: 'Remote session' } : undefined;
  },
});

/**
 * The shared tabs of `view`, this window's PerchView. `version` is this window's Agentic Works, `state` the
 * workspace's own, `office(pid)` the end of the connection to that window, also one of another number, or null, and
 * `lists()` what the offices have said of their chats, each { end, rows } once it has. `meeting()` says whether this
 * window has just come, and hasn't heard yet from all that are there. `inFront(folder)` is what is in front in this
 * window, for a message of a chat in that folder (ideContext), and `remotes(webview)` the remote that the window of
 * that page is on, for what is dropped on it (remoteAuthorities). `now` is the clock, `times` has others than TIMES,
 * and `log` takes a line for the log.
 * A tab is an object with:
 * - sid, record: its chat's id; and what is kept of the chat, { sid, title, kind, conversation, blank, folder, window,
 *   how, pid }: its name; the conversation that opens it again, '' while it has none, and whose that is, 'claude' or
 *   'codex'; whether it never had a message; its folder; and the window that has it, or had it last, as
 *   createOtherWindows says it;
 * - coming, end: { end, next, key } from when an office is asked for the page till that is here, `next` the key of the
 *   new one it may write, and `key` that of the one it has written, while the page before that is asked for its box;
 *   then the office itself, null once nothing reaches the chat;
 * - lost: once nothing reaches the chat, { at, end, dead, closed, held, still }: since when this window looks for one
 *   that has it, the end that it had, whether the process of that has gone, whether the chat was closed there, whether
 *   a strip has held the page since, and whether the tab's icon stands still since (rest). `why` is what the user is
 *   told then. A tab that came back as this window started had an end of which only what its record says is known.
 *   `asking`: he is asked whether it is to be opened here too;
 * - key, stamp, panel, page, turn: what the two windows call the page by that it had from an office last, null for none
 *   yet, and which HTML that is, as the office says it; its panel; which page that shows, 'office' for the one that the
 *   office wrote, 'plain' for the one that stands in for it (plainPage.js), or '' for none yet; and how many there have
 *   been;
 * - behind: whether this window has made the tab behind what is in front, and VS Code hasn't said where it is since: at
 *   first the panel of any tab says that it is in view, and in front;
 * - ready, bare, strip, told: whether the page's script is there; whether that is of the office's page, and the office
 *   hasn't shown the chat in it since: it has no box then, and shows nothing but the strip; that strip, as JSON; and
 *   whether it knows that its office has gone;
 * - caret, box: what waits for the page to have a box: that this is to have the keyboard, and what was in that of the
 *   page before it, { text, shots }. asked: the question for that, while a page may answer it (boxOf);
 * - stay: whether he is in the tab (stay.js);
 * - adds, last, sent: what is put in the box from here, which goes there by the office: each has a number, `n`, of
 *   which `last` is the highest and `sent` the last that went to the office, and is kept till the page has it. puts:
 *   the number of the last thing that came into the box from there;
 * - asks: how many things are open here that he answers, picks, types or says for its office, or were a moment ago.
 * The functions:
 * - open(end, sid, { row, fill, how, column }): the tab on chat `sid`, in front, the one that is there or a new one,
 *   with `fill` in its box, on a line of its own, or as `how` says (PerchView.deliver); null when there is none and
 *   `end`'s chats can't be shown here. `row` is what is known of the chat (Session.toRow), its title until its page
 *   comes. A new one takes the place of one that has no page here: VS Code has brought that back, and it wasn't shown
 *   yet, or its page has outlived this window's extensions. One that is at another window with a chat of that id, or
 *   was there last, goes to `end`, whatever conversation that chat is in: he picked it there.
 * - restore(panel, its, named): VS Code has brought a tab back, and shows it for the first time; `its` is what the page
 *   had it keep, { sid }, and `named(title)` whether its name is that of a chat with this title. The tab looks for its
 *   chat. VS Code writes the two at different moments, so it can come without `its`: then its chat is any of that name
 *   that has a record and no tab with a page here. So it is where that of `its` has no record, or has a tab by now.
 *   Where there is no such chat, the tab is closed.
 * - bringBack(): VS Code has had its time to bring the tabs back. On the web it may have lost some: it saves every few
 *   seconds which are open, only while its page has the focus, and as that closes only if the browser gives it the
 *   time. A record goes with its tab, so each chat that has one had its tab as this window went. Those that have none
 *   now get theirs here, unasked: in one column (PerchView.startColumn), and without the keyboard. Whether there were
 *   any: what was in front there comes to the front again after the last (PerchView.start).
 * - tabClosed(named): VS Code says that a tab has closed; `named(title)` is whether its name is that of a chat with
 *   this title. One that was never shown had no page here to say so, and it isn't to come back either. Whose tab it was
 *   can be told only once none of that name is left.
 * - get(sid), all(): the tab on a chat, and all of them.
 * - front(): the one that is the editor tab in front.
 * - last(): the tab used last of all those here on a chat: the one in front, else the last that came to the front or
 *   had something done in it. Undefined when that has a chat of this window's own. Where it was closed and this window
 *   has no chat, it is the newest.
 * - ownUsed(type): one with a chat of this window's own came to the front, or its page said a message of that `type`.
 * - add(files), insert(text): files, or words at the end, for the box of the tab used last, which comes to the front;
 *   undefined, and nothing, when that is no tab of these. `add` gives the tab: with nothing to reach its chat by, the
 *   files wait here. `insert` gives whether the box takes the words; if not, they are the caller's to keep.
 * - run(name, args, tab): a command for `tab`, the one in front unless given, is run at its office (guestPages.js), or
 *   the user is told that nothing reaches it. False, and nothing, with no such tab: the command is this window's own.
 * - showHere(s, ui), openToo(s, ui), boxSaid(box): for a chat of this window's own whose conversation another window
 *   has (openHere.js).
 * - openSwitches(end, chat): the tab with the switches of office `end`, one for each, in front, with its chat `chat`
 *   under This tab, or none. It opens where a file would, never among the chats.
 * - uiOf(tab): what opens in the window of the tab's chat (there, in asks.js), as what a click in a page here leads to
 *   opens here. That window takes one ask alone, for a hidden value (guestPages.js).
 * - officeSaid(end, msg): what an office sent. Why it was left, or ''.
 * - officeList(end, rows): the chats that an office has, as its list says it. A tab that nothing reaches goes on there,
 *   if its chat is among them; and one whose own window has its chat no more, at another that has it (goesAlong).
 * - officeQuiet(end, quiet), officeGone(end, { dead }): it doesn't answer, or does again; its connection has ended
 *   (createWindowLink). Its tabs stay, and say so.
 * - look(): how things stand may have changed for the tabs that reach nothing.
 */
function createSharedTabs(view, { vscode, version, state, office, lists, meeting, now, times, inFront, remotes, log }) {
  const ms = { ...TIMES, ...times };
  const tabs = new Map();         // by chat: it has one tab in this window
  const switches = new Map();     // the tab with the switches of an office, { key, panel }, by its end
  const silent = new WeakSet();   // the offices that don't answer
  const askers = new WeakMap();   // what each office was asked (createAsker), by its end
  let used = null;                // the one used last, unless a tab of this window's own chats was used later
  let looking = null, asked = 0;  // the timer while a tab reaches nothing; and how many boxes were asked for
  const all = () => [...tabs.values()];
  const front = () => all().find((tab) => tab.panel.active);
  const at = (tab) => tab.end || tab.coming?.end;   // the office that has the tab's page, or was asked for it
  const isAt = (tab, end) => (at(tab) || tab.lost.end).pid === end.pid;   // or was there last, where nothing reaches it
  /**
   * The tab's chat in an office's list. The window that the tab is at, or was at last, has it by its id, whatever
   * conversation it is in there by now. In another that id is the same chat only with the tab's conversation
   * (otherWindows.js, twins), or while the tab knows none.
   */
  function rowOf(tab, { end, rows }) {
    const { kind, conversation } = tab.record, is = (x) => isAt(tab, end) || !conversation || x.conversations.includes(`${kind}:${conversation}`);
    return rows.find((x) => x.sid === tab.sid && is(x));
  }
  /** An office that says it has the tab's chat, other than the one that the tab is at. */
  const another = (tab) => lists().find((its) => its.end !== at(tab) && rowOf(tab, its))?.end;
  const seen = ({ panel, behind }) => ({ visible: panel.visible && !behind, active: panel.active && !behind });
  const sayWhy = (tab) => { vscode.window.showInformationMessage(tab.why); };
  const frame = (tab, x) => { tab.panel.webview.postMessage({ type: 'frame', ...x }); };

  const records = () => state.get(KEPT) || [];
  const recordOf = (sid) => records().find((r) => r.sid === sid);
  /** The records, the last changed at the end, without that of chat `sid`, or with `record` in its place. */
  const keepRecord = (sid, record) => { state.update(KEPT, [...records().filter((r) => r.sid !== sid), ...(record ? [record] : [])].slice(-KEEPS)); };
  /** What `x` says anew of the tab's chat is kept. */
  function note(tab, x) {
    const record = { ...tab.record, ...x };
    if (JSON.stringify(record) === JSON.stringify(tab.record)) return;
    tab.record = record;
    keepRecord(tab.sid, record);
  }
  const itsWindow = ({ window, how, pid }) => ({ window, how, pid });

  function last() {
    if (front() || [...view.panels.values()].some((e) => e.panel.active)) return front();
    return used || (view.sessions.length ? undefined : all().at(-1));
  }
  function ownUsed(type) { if (!BY_ITSELF.has(type)) used = null; }

  /** Another window that has the tab's chat open, by what the windows write of themselves (PerchView.openElsewhere): by
   *  the tab's id, or by the conversation. Null for none. */
  const elsewhere = ({ record: { sid, conversation } }) => view.openElsewhere(sid) || (conversation ? view.openElsewhere(conversation) : null);

  /**
   * How the chat's window is, as stripOf takes it. Of one that can't be reached, what it writes of itself says why it
   * isn't joined. A page that was held stays so till its chat is reached. While this window shows no other's chats, it
   * doesn't look for one that has this: that none does it knows only so long after it looks again.
   */
  function stateOf(tab) {
    const { lost } = tab, said = windowSaid(tab.record);
    if (!lost) return { state: silent.has(at(tab)) ? 'quiet' : 'live', said };
    if (!view.sharing()) { lost.at = now(); return { state: 'offHere', said }; }
    const its = elsewhere(tab), joined = its && office(its.pid), there = !!its && !joined?.same;
    if (lost.closed) return { state: 'closed', said, there };
    if (there && joined) return { state: 'number', said: windowSaid(joined), version: joined.version, number: joined.number };
    if (there && !its.sharing) return its.how ? { state: 'off', said: windowSaid(its) } : { state: 'number', said: its.window, version: '' };
    const since = now() - lost.at;
    return { state: lost.dead || lost.held || since >= ms.lost ? 'gone' : 'live', said, late: since >= ms.gone, there };
  }

  /** The strip that the tab is to show by now. Its button opens the conversation: where none is known, it has none. */
  function stripNow(tab) {
    const { blank, conversation } = tab.record;
    if (tab.lost && tab.coming && tab.strip !== 'null') return { ...JSON.parse(tab.strip), button: null };
    const strip = stripOf({ ...stateOf(tab), blank, mine: version });
    return strip && { ...strip, button: conversation ? strip.button : null };
  }

  /**
   * The tab shows how its chat's window is by now. With a strip that holds the page goes the word that the window has
   * gone, once: the page takes back what that window had of its messages. It hears that again, also with the strip it
   * has, where the window that came back has gone before its page was here. A page that can't show it, as none has come
   * or its script has started anew, gives way to a plain one. Once a window has the chat again, the strip that shows
   * loses its button, and else stays till that one has answered, and so does the page: it may be told that it goes on.
   */
  function sync(tab) {
    const strip = stripNow(tab), text = JSON.stringify(strip);
    tab.why = strip ? strip.text : `${windowSaid(tab.record)} isn't connected just now.`;
    if (tab.lost && strip) { tab.lost.held = true; rest(tab); }
    if (strip && (!tab.page || (tab.lost && !tab.coming && tab.page === 'office' && (!tab.ready || tab.bare)))) loadPlain(tab);
    const gone = !!strip?.held && !tab.told;
    if (!tab.ready || (text === tab.strip && (!gone || tab.coming))) return;
    frame(tab, { strip, ...(gone ? { gone } : {}) });
    tab.strip = text;
    tab.told = tab.told || gone;
  }

  /**
   * The tab's icon stands still: it is that of its chat's vendor, once that is known. What ran in the chat has gone
   * with its window, or nobody here can tell. Once for each time that nothing reaches the chat: the next window that
   * has it says the icon with the page, before that is here.
   */
  function rest({ lost, panel, record: { kind } }) {
    if (lost.still || !kind) return;
    lost.still = true;
    panel.iconPath = view.stillIcon(kind);
  }

  /**
   * Time passes, and other windows come and go: while a tab reaches nothing, this looks again and again. A tab is left
   * as it is while this window, as it starts, hasn't heard yet from all that are there: one of them may have its chat.
   */
  function look() {
    clearTimeout(looking);
    const lost = view.closing ? [] : all().filter((tab) => tab.lost);
    if (!meeting()) for (const tab of lost) sync(tab);
    if (lost.length) looking = setTimeout(look, ms.look).unref();
  }

  /** An office with a tab here is asked for signs of life, and one with none isn't. */
  const watch = (end) => { end.watch(all().some((tab) => at(tab) === end)); };

  /** The panel shows this HTML from now on, whose files are in the folders `roots`. */
  function show({ webview }, html, roots) {
    webview.options = { enableScripts: true, localResourceRoots: roots.map((p) => vscode.Uri.file(p)) };
    webview.html = html;
  }
  /** And the tab this page. */
  function load(tab, page, html, roots = []) {
    Object.assign(tab, { page, turn: tab.turn + 1, ready: false });
    show(tab.panel, html, roots);
  }
  /** What an office writes a page for this panel by: what it may load from, and how a file's address begins. */
  const writtenFor = ({ webview }) => ({ csp: webview.cspSource, base: String(webview.asWebviewUri(vscode.Uri.file('/'))).replace(/\/$/, '') });

  /**
   * A plain page takes the place of the tab's, if that has one. Its script is there, and it has no chat and no box, as
   * far as this window knows. But a line that was on its way as the script started anew can have shown the chat there:
   * so it hears that its window has gone, and what is in its box by then goes along.
   */
  function loadPlain(tab) {
    if (tab.ready) { frame(tab, { gone: true }); boxOf(tab, (box) => { if (box) takeIn(tab, box); }); }
    load(tab, 'plain', plainPage({ nonce: randomBytes(16).toString('hex'), sid: tab.sid }));
  }

  /** The page's script is there; or there anew, as VS Code starts it again when the tab goes to a window of its own. */
  function started(tab) {
    tab.stay.ready();
    Object.assign(tab, { ready: true, bare: tab.page === 'office', strip: 'null', told: false });
    settle(tab);
    sync(tab);
  }

  /**
   * What waited for the tab's page goes there, once that has a box. A plain page takes no pictures: they wait for the
   * next one. The keyboard isn't taken from where he has gone on to by then: what he types in a file, say, would go in
   * the chat. What was put in the box from here goes by the office, as soon as the page's script is there.
   */
  function settle(tab) {
    if (!tab.ready) return;
    const plain = tab.page === 'plain', { text, shots } = tab.box, box = text.trim() || (!plain && shots.length), caret = tab.caret && tab.stay.there !== false;
    if (!tab.bare) {
      if (caret || box) frame(tab, { ...(box ? { takeBox: { text, shots: plain ? [] : shots } } : {}), ...(caret ? { caret } : {}) });
      Object.assign(tab, { caret: false, box: { text: '', shots: plain ? shots : [] } });
    }
    for (const what of tab.adds) if (what.n > tab.sent && tab.end?.send({ t: 'add', page: tab.key, ...what })) tab.sent = what.n;
  }
  const keep = (tab, what) => { tab.adds.push({ n: ++tab.last, ...what }); };

  /**
   * Asks the tab's page for what is in its box. `done` gets it (BOX), or null: at once where no script is there to
   * answer, else when none has in time. A page may answer after that, as one in a browser that slept does when it
   * wakes: then what it had is for the page that has its place. `waits`: `done` waits for the answer however long it
   * takes, till the page is asked again.
   */
  function boxOf(tab, done, { waits = false } = {}) {
    if (!tab.ready) { done(null); return; }
    const { turn } = tab, id = ++asked;
    clearTimeout(tab.asked?.timer);
    const timer = waits ? null : setTimeout(() => {
      tab.asked.take = (box) => { if (tab.turn !== turn) takeIn(tab, box); };
      done(null);
    }, ms.box);
    tab.asked = { id, timer, take(box) { clearTimeout(timer); done(box); } };
    frame(tab, { giveBox: id });
  }

  /** What was in the box of a page that has gone is for the one that is there, or comes, behind what waits for that. */
  function takeIn(tab, { text, shots, files, caret }) {
    if (files.length) keep(tab, { files });
    if (caret && tab.panel.active) tab.stay.shown();   // that box had the keyboard: he is in the tab
    tab.box = { text: [tab.box.text, text].filter((x) => x.trim()).join('\n\n'), shots: [...tab.box.shots, ...shots] };
    tab.caret = tab.caret || !!caret;
    settle(tab);
  }

  /** The tab, in front now, gets the keyboard in its box, and `what`, files or words, if there is any. */
  function use(tab, what) {
    used = tab;
    tab.caret = true;
    if (what) keep(tab, what);
    settle(tab);
  }

  function put(tab, what) {
    tab.stay.shown();
    tab.panel.reveal(undefined, false);
    use(tab, what);
    return tab;
  }

  function add(files) {
    const tab = last();
    return tab && put(tab, { files });
  }

  function insert(text) {
    const tab = last(), takes = tab && !!at(tab);
    if (takes) put(tab, { text, how: 'append' });
    return takes;
  }

  /**
   * The tab's page is asked for at `end`, whose list has the chat. The page that the tab has goes on, if that office
   * would write it the same now. Where nothing reached the tab, and another process has its chat, the one before has
   * gone: the page hears that before all else. It has said all by then that it had to say, and what it had sent is in
   * its box again.
   */
  function ask(tab, end) {
    const there = tab.page === 'office' && tab.ready && !tab.bare, first = there && tab.lost && !tab.told && end.pid !== tab.lost.end.pid;
    if (first) { tab.lost.dead = true; sync(tab); }
    if (!tab.page) tab.lost = null;   // it is as one just opened
    const coming = tab.coming = { end, next: randomUUID() };
    sync(tab);
    const goes = () => {
      if (tab.coming !== coming) return;   // that office has gone meanwhile
      end.send({ t: 'open', page: tab.key, next: coming.next, chat: tab.sid, have: there ? tab.stamp : null, puts: tab.puts, ...writtenFor(tab.panel),
        remotes: remotes(tab.panel.webview), seen: seen(tab) });
    };
    watch(end);
    if (first) boxOf(tab, goes); else goes();
  }

  /** The tab, if nothing reaches it, looks for its chat in what an office says of its own. One that had it, and is
   *  there without it, has closed it meanwhile. The number of its process alone doesn't say that it is the same window:
   *  once the computer has started again, another can have that. */
  function find(tab, { end, rows }) {
    const row = rowOf(tab, { end, rows }), looks = !at(tab);
    know(tab, row);
    if (looks && row) ask(tab, end);
    else if (looks && ['pid', 'window', 'how'].every((k) => tab.lost.end[k] === end[k])) tab.lost.closed = true;   // look() says so
  }

  /**
   * Nothing reaches the tab's chat from now on, unless another office has it by now. Two windows can have the very same
   * chat (otherWindows.js, heir): where the tab's has it no more (`closed`), or he goes to the other's (`to`), the tab
   * goes on there at once, and no strip says anything of it. Of a closed chat the page has its messages back, as of one
   * whose window has gone; a window that has the chat still keeps those that it has taken.
   */
  function lose(tab, { dead = false, closed = false, to = closed && another(tab) }) {
    const end = at(tab);
    Object.assign(tab, { end: null, coming: null, lost: to ? null : { at: now(), end, dead, closed, held: !!tab.lost?.held } });
    view.voice.closed(tab.key);   // what is being said has nowhere to go
    watch(end);
    if (to && closed) frame(tab, { gone: true });
    if (to) ask(tab, to);
    else if (!closed) for (const its of lists()) find(tab, its);
  }

  /** The page that the tab has at its window is closed there. One that hasn't come yet is as it does (officeSaid). */
  function closes(tab) {
    const page = tab.end ? tab.key : tab.coming?.key;
    if (page) at(tab).send({ t: 'close', page });
  }

  function run(name, args = {}, tab = front()) {
    if (tab && !tab.end?.send({ t: 'do', page: tab.key, run: name, args })) sayWhy(tab);
    return !!tab;
  }

  /**
   * What the page said goes to the office as it is, with what is in front here where the page wants that. What is too
   * long for the connection would end it: a message to the agent goes back in the box, and anything else is left.
   */
  function pass({ panel: { webview }, sid, key, end, record }, msg) {
    const say = { t: 'say', page: key, msg, ...(msg.wantsFront ? { front: inFront(record.folder) } : {}) };
    if (JSON.stringify(say).length <= MAX_LINE) { end.send(say); return; }
    if (msg.type !== 'send') { log(`window ${end.pid}: left a "${msg.type}" of its page here: too long for the connection`); return; }
    const event = (ev) => webview.postMessage({ type: 'event', sid, ev });
    event({ kind: 'insert', text: msg.text, back: [msg.n] });
    event({ kind: 'note', level: 'warn', text: `That message is too long to go to ${windowSaid(record)}, so it is back in the box.` });
  }

  /**
   * What the page's script says. It is told at once that this window has a message to the agent, whether or not that
   * goes any further: while nothing reaches the chat the page keeps the message itself and brings it again, so one that
   * was kept here too would go twice. A file that is dropped then does wait here, and an address needs no other window.
   * Files to pick, or one to show, only the chat's window could find.
   */
  function said(tab, msg) {
    if (msg.type === 'frame') { framed(tab, msg); return; }
    if (!BY_ITSELF.has(msg.type)) used = tab;
    if (msg.type === 'send') frame(tab, { got: msg.n });
    // and not a page that has given way to a plain one, or to another of an office's: it says its key (webview.js)
    const starts = msg.type === 'ready' && tab.page === 'office' && (msg.key ?? tab.key) === tab.key;
    if (tab.end && (tab.ready || starts)) pass(tab, msg);
    else if (msg.type === 'drop') keep(tab, { files: dropPaths(msg.uris, { remotes: remotes(tab.panel.webview) }) });
    else if (!view.openLink(msg, view.here) && ['attach', 'open'].includes(msg.type)) sayWhy(tab);
    if (starts) started(tab);
  }

  /** What the page says to this window alone: a plain one that its script is there; that it has VS Code's focus, with the
   *  number of times that it has come, which it is told back if it is his now, that it is without it since he left the tab,
   *  or that he has clicked in it (stay.js); that the strip's button was pressed, by its id; and what is in its box. */
  function framed(tab, msg) {
    const { here, focused, did, box } = msg;
    if (here && tab.page === 'plain') started(tab);
    tab.stay.heard(msg);
    if (focused) { if (tab.stay.focused()) frame(tab, { inFront: focused }); view.focusInSight(tab.panel); }
    if ([HERE.id, TOO.id].includes(did)) openHere(tab, { anyway: did === TOO.id });
    if (!box || box.id !== tab.asked?.id) return;
    const field = misfit(BOX, box), { take } = tab.asked;
    if (field) { log(`left what is in the box of a page here: its ${field} doesn't fit`); return; }
    tab.asked = null;
    take(box);
  }

  /** The tab that `panel` is, on the chat of `record`, `inFront` of him or behind what he is in. It has no page yet. */
  function tabIn(panel, record, inFront) {
    const { sid } = record;
    const tab = { sid, record: null, end: null, coming: null, lost: null, why: '', key: null, stamp: '', puts: 0, panel, page: '', turn: 0, behind: false, ready: false, bare: false, strip: 'null', told: false,
      asking: false, caret: false, box: NO_BOX, asked: null, adds: [], last: 0, sent: 0, asks: 0, stay: view.stays.stayIn(panel, inFront, (m) => frame(tab, m)) };
    tabs.set(sid, tab);
    note(tab, record);
    panel.webview.onDidReceiveMessage((msg) => said(tab, msg));
    panel.onDidChangeViewState(() => {
      tab.behind = false;
      if (panel.active) { used = tab; view.lockGroup(panel); }
      tab.end?.send({ t: 'seen', page: tab.key, ...seen(tab) });
      view.sendRepos();   // the sidebar's lists go by the chat in front (note 253)
    });
    // once VS Code has put it in its group. Of a tab that opens in front, or closes there, it tells no change of state
    setImmediate(() => { if (tabs.get(sid) === tab && panel.active) { view.lockGroup(panel); view.sendRepos(); } });
    panel.onDidDispose(() => {
      const its = at(tab);
      tabs.delete(sid);
      if (!view.closing) keepRecord(sid);   // he closed it: it isn't to come back
      if (used === tab) used = null;
      closes(tab);
      view.voice.closed(tab.key);
      tab.end = tab.coming = null;
      if (its) watch(its);
      view.sendRepos();
    });
    return tab;
  }

  const panelOf = (title, viewColumn, preserveFocus) => vscode.window.createWebviewPanel(SHARED_TYPE, title, { viewColumn, preserveFocus }, { enableScripts: true, retainContextWhenHidden: true });

  function make(end, sid, { row, column }) {
    const title = row?.title || windowSaid(end), had = recordOf(sid), old = had && view.waitingShared(had.title);
    const panel = panelOf(title, old?.group.viewColumn || column || view.column(), false);
    if (old) Promise.resolve(vscode.window.tabGroups.close(old, true)).catch(() => { /* it went by itself */ });
    const tab = tabIn(panel, { sid, title, kind: '', conversation: '', blank: false, folder: '', ...itsWindow(end) }, true);
    know(tab, row);
    ask(tab, end);
    return tab;
  }

  function restore(panel, its, named) {
    const free = records().filter(({ sid }) => !tabs.has(sid)), record = free.find(({ sid }) => sid === its?.sid) || free.find(({ title }) => named(title));
    if (!record) { panel.dispose(); return; }
    const tab = comeBack(panel, record);
    if (panel.active) used = tab;
  }

  /** The tab of a chat that had one here as this window went, one of VS Code's or one made `behind`: it looks for the
   *  chat. */
  function comeBack(panel, record, behind = false) {
    const tab = Object.assign(tabIn(panel, record, panel.active && !behind), { behind, lost: { at: now(), end: itsWindow(record), dead: true, closed: false, held: false } });
    rest(tab);
    for (const x of lists()) find(tab, x);
    look();
    return tab;
  }

  function bringBack() {
    const lost = view.tabless(records().filter(({ sid }) => !tabs.has(sid)), { shared: true }), column = view.startColumn();
    for (const record of lost) comeBack(panelOf(record.title, column, true), record, true);
    return lost.length > 0;
  }

  function tabClosed(named) {
    const its = records().filter(({ title }) => named(title));
    if (view.closing || its.some(({ sid }) => tabs.has(sid)) || view.tabless(its, { shared: true }).length < its.length) return;
    for (const { sid } of its) keepRecord(sid);
  }

  /** What an office's list says of the tab's chat, if anything. */
  function know(tab, row) {
    if (!row) return;
    const [kind, ...id] = (row.conversations[0] || `${row.kind}:`).split(':');
    note(tab, { title: row.title, kind, conversation: id.join(':'), blank: row.blank });
  }

  function open(end, sid, { fill, how = 'fill', ...o } = {}) {
    const what = fill && { text: fill, how }, there = tabs.get(sid);
    if (there && end?.same && !isAt(there, end)) {
      know(there, o.row);   // it is that window's chat from now on, whatever conversation that is in
      if (at(there)) { closes(there); lose(there, { to: end }); } else ask(there, end);
    }
    if (there) return put(there, what);
    if (!end?.same) return null;
    const tab = make(end, sid, o);
    use(tab, what);
    return tab;
  }

  const { openHere, showHere, openToo, boxSaid } = createOpenHere(view, { tabs, lists, elsewhere, sync, boxOf, open, keep, takeIn, look: ms.look, log });

  /** The office writes the page once, for the key that the tab keeps; asked again by that, it shows the chat in it. */
  function openSwitches(end, chat = null) {
    if (switches.has(end)) switches.get(end).panel.reveal(); else makeSwitches(end);
    const { key, panel } = switches.get(end);
    end.send({ t: 'open', permissions: true, page: null, next: key, chat, ...writtenFor(panel) });
  }
  function makeSwitches(end) {
    const key = randomUUID(), panel = vscode.window.createWebviewPanel(SWITCHES_TYPE, `Permissions, ${windowSaid(end)}`, view.fileColumn(), { enableScripts: true, retainContextWhenHidden: true });
    switches.set(end, { key, panel });
    panel.webview.onDidReceiveMessage((msg) => { end.send({ t: 'say', page: key, msg }); });
    panel.onDidDispose(() => { switches.delete(end); end.send({ t: 'close', page: key }); });
  }

  function askerOf(end) {
    if (!askers.has(end)) askers.set(end, createAsker((msg) => end.send(msg), { onUnknown() { /* it has given no answer */ } }));
    return askers.get(end);
  }
  const uiOf = ({ end, key }) => there((name, args, o) => askerOf(end).ask(name, args, { ...o, page: key }), { log: (line) => log(`window ${end.pid}: ${line}`) });

  /** An icon as an office says it (guestPages.js), as VS Code takes it. */
  function iconOf(icon) {
    if (!icon) return undefined;
    if (icon.theme) return new vscode.ThemeIcon(icon.theme);
    const file = (p) => vscode.Uri.file(p);
    return icon.file ? file(icon.file) : { light: file(icon.light), dark: file(icon.dark) };
  }

  /**
   * Opens here what an office asks for, and gives `send` what it hears of that. A chat to show is its own unless it
   * says whose. The answer goes back by the `end` it came over: the tab has none of its own while its page changes.
   */
  function answers(msg, end, send = (x) => end.send(x)) {
    const { ask, args } = msg, own = ask === 'showChat' && args?.pid === undefined;
    return answerAsk(view.here, own ? { ...msg, args: { ...args, pid: end.pid } } : msg, send, { from: end, log: (line) => log(`window ${end.pid}: ${line}`) });
  }

  /** What each message of an office does to the tab it is for. */
  const DOES = {
    /**
     * The office has the page. An office's page that is there hears first, ahead of all that the office says from now
     * on, what became of its messages, and then what it missed. It goes on, or the new one takes its place, with what
     * is in the box there.
     */
    page(tab, { page: key, same, html, stamp, title, icon, roots, folder, known, taken, waits, added, missed }) {
      const { coming } = tab;
      if (!coming) return;   // it wasn't asked for
      const { end } = coming;
      const opened = () => {
        Object.assign(tab, { end, coming: null, lost: null, behind: false, key, stamp, sent: added });
        note(tab, { folder, ...itsWindow(end) });
        end.send({ t: 'seen', page: key, ...seen(tab) });
      };
      DOES.look(tab, { title, icon });
      if (tab.page === 'office') {
        if (tab.lost && !known && !tab.told) frame(tab, { gone: true });
        frame(tab, { taken, waits });
        tab.told = false;   // it counts on that window from now on, and has to hear so if that goes before its page is here
        for (const x of missed) DOES.post(tab, x);
      }
      if (same) {
        opened();
        settle(tab);
        sync(tab);
        return;
      }
      coming.key = key;
      boxOf(tab, (box) => {
        if (tab.coming !== coming) return;   // the office has gone meanwhile, or he has closed the tab
        opened();
        load(tab, 'office', html, roots);
        if (box) takeIn(tab, box);
      });
    },
    look({ panel }, { title, icon }) {
      if (title !== undefined) panel.title = title;
      if (icon !== undefined) panel.iconPath = iconOf(icon);
    },
    /**
     * `put` is the number of what comes into the box with this. With `added`, the page has what was put there from
     * here, up to that number: the files if this lists them, as a `tabs` does, else the words. Of the others it says
     * nothing. The first `tabs` shows the chat in the page, and with that the page has its box.
     */
    post(tab, { msg, added = 0, put = tab.puts }) {
      const lists = msg.type === 'tabs';
      tab.panel.webview.postMessage(msg);
      tab.puts = put;
      tab.adds = tab.adds.filter(({ n, files }) => n > added || (lists ? !files : files));
      if (tab.bare && lists) { tab.bare = false; settle(tab); }
    },
    ended(tab) { lose(tab, { closed: true }); look(); },
    /**
     * While he answers, picks, types or says something for its window, the tab goes along to no other (goesAlong), nor
     * for a moment after that: that window is to have done what he said by then, and the other finds it (chatPicks.js).
     * A notification and a page of ours hold up nothing: he may leave them open for days. What is for the page's box
     * goes there from here (keep), by the window that has the page by then, and not with the answer.
     */
    async ask(tab, msg, end) {
      const { ask, args } = msg, holds = ask !== 'page' && (ask !== 'message' || !!args?.modal);
      if (holds) tab.asks++;
      await answers(msg, end, (x) => {
        const what = x.value && { files: { files: x.value }, dictate: { text: x.value, how: 'insert' } }[ask];
        if (what) { keep(tab, what); settle(tab); }
        end.send(what ? { ...x, value: undefined } : x);
      });
      if (holds) setTimeout(() => { tab.asks--; goesAlong(tab); }, ms.look).unref();
    },
  };
  /** The same for the tab with its switches. */
  const ON_SWITCHES = {
    page({ panel }, { html, title, roots }) { panel.title = title; show(panel, html, roots); },
    post({ panel }, { msg }) { panel.webview.postMessage(msg); },
    ask(_, msg, end) { answers(msg, end); },
  };

  function officeSaid(end, msg) {
    const its = switches.get(end), isIts = !!its && its.key === msg.page;
    if (msg.t === 'page' && msg.permissions === true && !isIts) return '';   // he closed that tab meanwhile, and its window was told
    const shape = (isIts ? OF_SWITCHES : SHAPES).get(msg.t);
    if (!shape) return 'not known here';
    const field = misfit(shape, msg);
    if (field) return `its ${field} doesn't fit`;
    if (msg.t === 'answer') { askerOf(end).answered(msg); return ''; }
    if (isIts) { ON_SWITCHES[msg.t](its, msg, end); return ''; }
    const tab = all().find((x) => at(x) === end && [x.key, x.coming?.next].includes(msg.page));   // it may have been closed just now
    if (tab) DOES[msg.t](tab, msg, end);
    // no value: he has dismissed what a click led to, and hasn't answered an ask for a hidden value
    else if (msg.t === 'ask') end.send({ t: 'answer', id: msg.id });
    else if (msg.t === 'page') end.send({ t: 'close', page: msg.page });
    return '';
  }

  /**
   * The tab goes along by itself to another window that has its chat, once its own has that no more, whichever of the
   * two lists came last, and nothing is open here that its own has asked him (ask). A window that hasn't said yet which
   * chats it has is in none (lists).
   */
  function goesAlong(tab) {
    if (tab.asks || !lists().some((x) => x.end === at(tab) && !rowOf(tab, x)) || !another(tab)) return;
    closes(tab);
    lose(tab, { closed: true });
  }
  function officeList(end, rows) {
    for (const tab of all()) {
      find(tab, { end, rows });
      goesAlong(tab);
    }
    look();
  }

  function officeQuiet(end, quiet) {
    if (quiet) silent.add(end); else silent.delete(end);
    all().forEach(sync);
  }

  function officeGone(end, { dead }) {
    switches.get(end)?.panel.dispose();
    askerOf(end).gone();
    for (const tab of all()) {
      if (at(tab) === end) lose(tab, { dead });
      else if (tab.lost?.end === end) tab.lost.dead = true;   // it comes again for that
    }
    look();
  }

  return { open, restore, bringBack, tabClosed, get: (sid) => tabs.get(sid), all, front, last, ownUsed, add, insert, run, showHere, openToo, boxSaid, openSwitches, uiOf, officeSaid, officeList, officeQuiet, officeGone, look };
}

module.exports = { SHARED_TYPE, GONE_MS, stripOf, tabLook, createSharedTabs };
