'use strict';
// The other VS Code windows of this machine, and the chats that run in them (note 225). Each window serves its own
// chats and joins the others, over the connection of windowLink.js: an office is a window this one has joined, and a
// guest is one that has joined this one. A guest is sent the list of this window's chats, whole, as it joins and then
// as it changes; what the offices send of theirs is kept here. What they send of a chat that is open here in a tab is
// for that tab (sharedTabs.js).
// What another window sends is checked as it comes, each field by its type. What doesn't fit is left, and logged once,
// by its field or its kind alone, never with what it says.
const { isWords, isFlag, misfit } = require('./fits');
const { createSharedTabs } = require('./sharedTabs');
const { groupOf } = require('./windowGroups');
const { createWindowLink, windowSaid } = require('./windowLink');

const EVERY = 250;   // ms from one list that was sent to the next, however much changes
const HOLD = 1000;   // ms that a window's group stays in the lists without it: a break of the connection doesn't show
const ROWS = 1000;   // of another window's list; there it is cut
const MEET = 2000;   // ms from its start that this window waits, at most, for what those that are there say of their chats
const NONE = Object.freeze([]);   // the rows of a window that hasn't sent its list yet, or can't be joined

/** What fits each field of a row (Session.toRow). */
const ROW = {
  sid: isWords,
  kind: (x) => x === 'claude' || x === 'codex',
  title: isWords,
  state: (x) => ['waits', 'working', 'done', ''].includes(x),
  doneAt: Number.isFinite,
  waits: isWords,
  conversations: (x) => Array.isArray(x) && x.every((id) => isWords(id) && /^(claude|codex):./.test(id)),
  item: isWords,
  blank: isFlag,
};
/** A row as it is kept, and given to all who ask: its own fields and no other, for nobody to change. */
const keep = ({ sid, kind, title, state, doneAt, waits, conversations, item, blank }) => Object.freeze({
  sid, kind, title, state, doneAt, waits, conversations: Object.freeze([...conversations]), item, blank });

/** The rows of `list` that fit; null when it is no list. `left` is told of what isn't taken. */
function rowsOf(list, left) {
  if (!Array.isArray(list)) { left('"chats": no list in it'); return null; }
  if (list.length > ROWS) left(`the rows of its list after the first ${ROWS}`);
  const fitting = list.slice(0, ROWS).filter((x) => {
    const field = misfit(ROW, x);
    if (field) left(`a row of its list: its ${field}`);
    return !field;
  });
  return Object.freeze(fitting.map(keep));
}

/**
 * The other windows, for `view`, this window's PerchView. `dir` is the folder of the sockets, `version` this window's
 * Agentic Works, `now` the clock, and `log` takes a line for the log; `pid` and `alive` are for the connection
 * (createWindowLink), and `vscode`, `state`, `inFront` and `remotes` for the tabs (createSharedTabs); `times` has those
 * of both.
 * - open(pid, sid, { fill, how, column }): the tab on chat `sid` of the window `pid`, in front, with `fill` in its box
 *   (createSharedTabs); a new one opens in `column`, or beside the chats. Null, and a line in the log, where that
 *   window's chats can't be shown.
 * - front(), run(name, args, tab): the one of these tabs that is in front, and a command run for it where its chat
 *   runs; false with none, as the command is this window's own then (createSharedTabs).
 * - tabs: all of these tabs (createSharedTabs).
 * - start(): serves this window's chats and joins the others, until close(). A promise of '' once it has joined those
 *   that are there, or of why it can't; that is logged, and the next start() tries again. Started, it starts no second.
 * - changed(): something that the list of this window's chats shows may have changed.
 * - list(): the windows that are joined, in the order they were met, each { pid, window, how, said, version, same,
 *   rows }: `said` is its name as the user is told of it, `same` whether the two can show each other's chats, and
 *   `rows` its chats, in its own order, as Session.toRow gives them; none until they have come, or if not `same`.
 * - groups(listed): what a list of this window's sessions says of the others, in the same order: a group for each that
 *   has chats, or can't show them (groupOf). `listed` has that list's sessions, by their `<kind>:<id>`. A chat that is
 *   this window's own too isn't in it, unless it is in a conversation there that this one's never had. Nor is one that
 *   the user has before him without it (isKnown), where both windows are on the desktop. A window whose connection
 *   breaks keeps its group for a second, and one that is back the rows it had till its new ones have come; one whose
 *   process has gone has none.
 * - unlisted(listed): of the chats in those groups, the ones at rest in a window on the same desktop: the conversation
 *   that each is in, by its `<kind>:<id>`. One goes from its group as soon as the list has it.
 * - onGroups(fn): from now on fn is called, with nothing, each time something has changed that groups() or openThere()
 *   goes by, but for how long ago a turn ended, and for what is `listed`. Returns what ends that.
 * - openThere(written): what the row of a session that is open in another window has of that, by its `<kind>:<id>`:
 *   { elsewhere, title }, the window's name and, where a chat runs it now, the name its tab has there. Also of a chat
 *   that the groups leave out as known; of windows that aren't joined, by what they have `written` of themselves
 *   (ItemChats.openWindows).
 * - where({ kind, id }): the other window with that conversation, for a click that leads to it. A joined one's chat is
 *   { pid, sid, said, can: true }: first one that runs it now, then, with `before: true`, one that ran it before or
 *   goes on in a copy of it; of several, that of the window that claims it. Else { said, window, can: false }, a window
 *   that says of itself that it has it open (PerchView.openElsewhere), whose chats aren't known here; or null.
 * - whereItem(key, not): the joined windows' chat for the item `key`, as where gives it, or null; `not(row)` says that
 *   a chat isn't that item's after all.
 * - rename({ pid, sid }, title): that window gives its chat this name, and here list() and groups() have it at once, as
 *   its next list will. False, and nothing, where it can't be told.
 * - office(pid): the end of the connection to that window (createWindowLink), or null when none stands.
 * - joined(pid): whether a connection with that window stands, whichever of the two made it.
 * - askJoined(name, args): asks what there() has by this `name` (asks.js) in each window that a shared tab joins to
 *   this one: its tab on a chat here, or one here on a chat of its. Each is asked once, and gives { said, answer }: its
 *   name as the user is told of it, and the promise of its answer, undefined for none: it has gone, say. That one may
 *   never settle, as a window may never answer.
 * - waiting(s): the window opened later that waits for an account with this window's chat `s` (Waiting), and is to go
 *   on with it: its end of the connection, with the chat's id there as `sid`; or null.
 */
function createOtherWindows(view, { vscode, dir, pid = process.pid, version, state, alive, times, now, inFront, remotes, log }) {
  // what is known of each office, by its pid, in the order they were met: { end, rows, last, noted, by, had }. One
  // whose connection was lost keeps its place, with no `end`, until its process has gone. `last`: the rows of its last
  // list, whichever end that came by. `noted`: what was logged of it. Its group goes by `by`, its last end, and has the
  // rows `had`; with no `by` it has none. Each end begins this anew, so what is still to come of the one before
  // (officeGone) changes nothing
  const offices = new Map();
  const sent = new WeakMap();   // the list that each guest was sent last, as text
  let link = null, started = null, timer = null;
  let since = 0, met = false;   // when this window started to join the others, and whether it has met all that were there

  const note = (text) => log(`other windows: ${text}`);
  const office = (p) => offices.get(p)?.end || null;
  const lists = () => [...offices.values()].filter(({ end, rows }) => end && rows !== NONE);
  const meeting = () => !!link && now() - since < MEET && !(met && [...offices.values()].every(({ end, rows }) => !end?.same || rows !== NONE));
  const tabs = createSharedTabs(view, { vscode, version, state, office, lists, meeting, now, times, inFront, remotes, log: note });
  const list = () => [...offices.values()].filter(({ end }) => end).map(({ end, rows }) => ({
    pid: end.pid, window: end.window, how: end.how, said: windowSaid(end), version: end.version, same: end.same, rows }));
  /** Whether that row's chat is this window's own too, with all that it has there (twins, the other way round). */
  const isOwn = (r) => view.sessions.some((s) => s.id === r.sid && r.conversations.every((id) => s.conversations().includes(id)));
  /** Whether a tab of this window has that conversation. */
  const isHere = (id) => view.sessions.some((s) => s.conversations().includes(id));
  const hasGroup = ({ same, rows }) => !same || rows.length > 0;
  /**
   * What the groups are made of. `beside`: both windows are on the desktop, in front of the same user. Each row says of
   * the conversation that its chat is in whether it is `here`, in a tab.
   */
  const shown = () => [...offices.values()].filter(({ by }) => by).map(({ by, had }) => ({
    pid: by.pid, said: windowSaid(by), same: by.same, number: by.number, version: by.version, beside: by.how === 'desktop' && view.me.how === 'desktop',
    rows: had.filter((r) => !isOwn(r)).map((r) => ({ ...r, here: isHere(r.conversations[0]) })) })).filter(hasGroup);
  /**
   * Whether nothing goes on in that row's chat, or is to: no turn or task runs, and it waits neither for the user nor
   * for an account.
   */
  const isAtRest = (r) => (r.state === 'done' || r.state === '') && !r.waits;
  /**
   * Whether the user has that row's chat before him without it: it is at rest, and its conversation is in the list that
   * the groups stand above, or in a tab here. So is one that never had a message: there is nothing in it.
   */
  const isKnown = (r, listed) => isAtRest(r) && (r.blank || r.here || listed.has(r.conversations[0]));
  /** What is left of shown() above a list that has the sessions `listed`. */
  const left = (listed) => shown().map((x) => (x.beside ? { ...x, rows: x.rows.filter((r) => !isKnown(r, listed)) } : x)).filter(hasGroup);
  const groups = (listed = new Set()) => left(listed).map((x) => groupOf(x, now()));
  const unlisted = (listed) => left(listed).filter((x) => x.beside).flatMap((x) => x.rows).filter((r) => isAtRest(r) && r.conversations.length).map((r) => r.conversations[0]);
  function openThere(written) {
    const all = new Map(), add = (key, elsewhere, more) => { if (!all.has(key)) all.set(key, { elsewhere, ...more }); }, windows = shown();
    if (!link) return all;
    for (const { said, rows } of windows) for (const { title, conversations: [key] } of rows) if (key) add(key, said, { title });
    for (const { said, rows } of windows) for (const { conversations } of rows) for (const key of conversations) add(key, said);
    for (const w of written.filter((x) => !offices.get(x.pid)?.by?.same)) {
      for (const id of w.sessions) add(`claude:${id}`, windowSaid(w));
      for (const id of w.codex) add(`codex:${id}`, windowSaid(w));
    }
    return all;
  }

  const listeners = new Set(); let told = '[]';   // onGroups' own, and what the groups are made of as those were told last
  // an error of one listener, or of what it began, holds up no other
  const call = async (fn) => { try { await fn(); } catch (e) { note((e && e.stack) || e); } };
  const onGroups = (fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
  /** What the groups are made of may have changed: if so, the listeners are told. */
  function tell() {
    const text = JSON.stringify(shown());
    if (text === told) return;
    told = text;
    for (const fn of listeners) call(fn);
  }

  const wayTo = ({ end, row }) => ({ pid: end.pid, sid: row.sid, said: windowSaid(end), can: true });
  const chatsWith = (has) => lists().flatMap(({ end, rows }) => rows.filter(has).map((row) => ({ end, row })));
  function where({ kind, id }) {
    const key = `${kind}:${id}`, had = chatsWith((r) => r.conversations.includes(key)), run = had.filter(({ row }) => row.conversations[0] === key);
    const some = run.length ? run : had, holder = some.length > 1 ? view.chatClaims.holder(kind, id) : null;
    const there = some.find(({ end }) => end.pid === holder?.pid) || some[0];
    if (there) return { ...wayTo(there), ...(run.length ? {} : { before: true }) };
    const by = view.openElsewhere(id);
    return by && { said: windowSaid(by), window: by.window, can: false };
  }
  function whereItem(key, not = () => false) {
    const [there] = chatsWith((r) => r.item === key && !not(r));
    return there ? wayTo(there) : null;
  }
  function rename({ pid: p, sid }, title) {
    const known = offices.get(p);
    if (!known?.end?.send({ t: 'do', chat: sid, run: 'setTitle', args: { title } })) return false;
    known.rows = known.had = Object.freeze(known.rows.map((r) => (r.sid === sid ? Object.freeze({ ...r, title }) : r)));
    tell();
    return true;
  }

  const isLater = ({ began, pid: p }) => began > view.began || (began === view.began && p > pid);
  /**
   * This window's chat `s` in those that began later: for each, its end of the connection and its row of the chat. One
   * that is in another conversation by now, here or there, as after a /clear, is another chat.
   */
  function twins(s) {
    const isTwin = (r) => r.sid === s.id && s.conversations().every((id) => r.conversations.includes(id));
    return lists().filter(({ end }) => isLater(end)).flatMap(({ end, rows }) => rows.filter(isTwin).map((row) => ({ end, row })));
  }
  /**
   * The window that goes on with this window's chat `s`, if one does: its end of the connection. Two windows of the
   * same saved state, such as one whose browser went without a word and the one opened in its place, have the same
   * chats, by their ids: once a chat rests in the one that began first (Session.rests), that one lets go of it
   * (Session.yields), and its list has it no more, until something is done with it there.
   */
  const heir = (s) => twins(s).find(({ end, row }) => s.rests(end.began, !!row.waits))?.end;
  function waiting(s) {
    const there = twins(s).find(({ row }) => row.waits);
    return there ? { ...there.end, sid: s.id } : null;
  }

  /**
   * Lets go of the chats that another window goes on with, and sends the list of the rest to each guest whose last was
   * another; then nobody is sent one for a while, and it looks again. One that it let go of stays in the list till its
   * process has gone, which may write to the conversation: the others read that as the chat isn't there (hasNow).
   */
  function send() {
    timer = null;
    const rows = [];
    for (const s of view.sessions) {
      const to = s.yielded ? null : heir(s);
      if (to) s.yields(windowSaid(to));
      if (!s.yielded || s.lastGone) rows.push(s.toRow());
    }
    const text = JSON.stringify(rows);
    const behind = link.guests().filter((guest) => sent.get(guest) !== text);
    for (const guest of behind) {
      guest.send({ t: 'chats', list: rows });
      sent.set(guest, text);
    }
    clearTimeout(timer);   // a chat that was let go has told of a change itself, which this list has
    timer = behind.length ? setTimeout(send, EVERY) : null;
  }
  /**
   * Not in the step it is called in: a prompt is told of just before its chat waits for the answer. Another window's
   * chat may be this one's own by now, or no more (shown).
   */
  function changed() {
    tell();
    if (!timer && (link?.guests().length || lists().length)) timer = setTimeout(send, 0);
  }

  /**
   * An office's chats are `rows` from now on, none where it has gone. One that it had, and has no more, is to show here
   * what was said there, where this window has it too (LastRead.catchUp), and to have what was picked for it there.
   * That comes second: an agent here on the old copy has been ended by then.
   */
  function hasNow(known, rows) {
    const had = known.last, isIn = (list, s) => list.some((r) => r.sid === s.id);
    known.last = rows;
    for (const s of view.sessions) if (isIn(had, s) && !isIn(rows, s)) { s.lastRead.catchUp(); s.takePicks(); }
  }

  const events = {
    office(end) {
      offices.set(end.pid, { noted: new Set(), had: NONE, last: NONE, ...offices.get(end.pid), end, rows: NONE, by: end });
      tell();
    },
    /** A line can come from an end that was told of as gone; the window may have another by then. It is left. */
    officeSaid(end, msg) {
      const known = offices.get(end.pid);
      if (known?.end !== end) return;
      const left = (what) => {
        if (known.noted.has(what)) return;
        known.noted.add(what);
        note(`window ${end.pid}: left ${what}`);
      };
      if (msg.t !== 'chats') {
        const why = tabs.officeSaid(end, msg);
        if (why) left(`${JSON.stringify(msg.t).slice(0, 20)}: ${why}`);
        return;
      }
      const rows = rowsOf(msg.list, left);
      if (!rows) return;
      known.rows = known.had = rows;
      hasNow(known, rows);
      tabs.officeList(end, rows);
      changed();
    },
    officeQuiet: tabs.officeQuiet,
    /** It can come twice for one end: the second time, its process has been found gone. */
    officeGone(end, { dead }) {
      const known = offices.get(end.pid);
      if (dead) { offices.delete(end.pid); if (known) hasNow(known, NONE); }
      else if (known) {
        known.end = null;
        setTimeout(() => { known.by = null; known.had = NONE; tell(); }, HOLD);
      }
      tabs.officeGone(end, { dead });
      changed();
    },
    guest: changed,
    guestSaid: (end, msg) => view.guests.said(end, msg),
    guestGone: (end) => view.guests.gone(end),
  };

  function start() {
    if (!link) {
      link = createWindowLink({ dir, pid, hello: { version, ...view.me, began: view.began }, on: events, alive, times, log });
      since = now(); met = false;
      started = link.start().then((why) => { if (why) { link = null; note(why); } met = true; tabs.look(); return why; });
    }
    return started;
  }

  /** The link tells of each end as gone on its way out: the listeners hear of it, and the guests' pages here go. */
  function close() {
    if (!link) return;
    const ending = link;
    link = null;
    clearTimeout(timer);
    timer = null;
    offices.clear();
    ending.close();
    tell();   // none may stand, with a group held
  }

  function open(p, sid, o) {
    const tab = tabs.open(office(p), sid, { ...o, row: offices.get(p)?.rows.find((r) => r.sid === sid) });
    if (!tab) note(`window ${p}: its chats can't be opened here`);
    return tab;
  }

  const joined = (p) => !!office(p) || !!link?.guests().some((guest) => guest.pid === p);
  function askJoined(name, args) {
    const asked = new Map();   // by the pid of the window
    const ask = (end, ui) => { if (!asked.has(end.pid)) asked.set(end.pid, { said: windowSaid(end), answer: ui[name](args) }); };
    for (const { guest, ui } of view.guests.all()) ask(guest, ui);
    for (const tab of tabs.all()) if (tab.end) ask(tab.end, tabs.uiOf(tab));
    return [...asked.values()];
  }
  return { open, front: tabs.front, run: tabs.run, tabs, start, close, changed, list, groups, unlisted, onGroups, openThere, where, whereItem, rename, office, joined, askJoined, waiting };
}

module.exports = { createOtherWindows };
