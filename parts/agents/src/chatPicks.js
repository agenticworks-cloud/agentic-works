'use strict';
// What was picked for a chat, on the machine as well as in its window's state (note 225): VS Code keeps the state of a
// window in a browser there, so once the browser has gone without a word, nothing is saved of what is picked in that
// window's chats from another. The window opened in its place has the same chats as they were saved last, and takes
// what was picked since from here. Five things, each with the time at which it was picked last, which the chat's state
// has too: of two windows with the same chat the newest counts. The first is its permission mode, which is kept for
// each conversation that one was picked for: Bypass for one job says nothing of the one before it (modeIn). A file for
// each chat, <dir>/<tab id>.json, written by waitStore.js. No VS Code dependency:
//   { version, kind: its vendor, resume: the conversation it is on, null for none yet,
//     modes: { '<vendor>:<conversation>': { mode, at: when it was picked } }, by its id. One still to come has none:
//       the chat's first is '', and one that a /clear is to bring '/clear',
//     pickedAt: { name, ide, on, pack }, the times of the other four, 0 for what was never picked,
//     and the fields of a Session that each of those four is (PARTS) }
const fs = require('fs');
const path = require('path');
const { isText, isWords, isFlag, isCount, isObject, orNull, misfit } = require('./fits');
const { isPack } = require('./skillPacks');
const Store = require('./waitStore');

const VERSION = 1, CLEARED = '/clear';
const isNone = (x) => x === null, isChoice = (x) => isWords(x?.model) && isWords(x.effort);

/**
 * The id that a chat's conversation `id` began with: a copy of one (note 230) is that one gone on with, and the stretch
 * of the chat that it was made in, one of its `periods`, has what it is a copy of, the oldest first (copyOf).
 */
function firstOf(id, periods) {
  const made = periods.find((p) => p?.resume === id && isText(p.copyOf?.[0]));
  return made ? firstOf(made.copyOf[0], periods.filter((p) => p !== made)) : id;
}

/**
 * The picks of one window's chats. `leeway` has each vendor's modes, by its kind, each with a number: the higher, the
 * more its agent may do with nobody's yes. `now` is the clock, and `log` takes a line for the log. A chat is a Session,
 * whose five times are its `pickedAt`. Beside them that has `before` where its mode was picked behind a /clear that is on
 * its way: the mode of the conversation that it is still on, { mode, at }, as its own is for the one to come. It can
 * outlast that /clear, until the chat is saved next.
 * - began(s, pickedAt): chat `s` is made, or has just taken what newer() gave: what it has now was picked at these
 *   times, as its state or the file says.
 * - saves(s, file): it is being saved with its window: what is picked anew in it since the last time was picked now.
 *   With `file`, what it has goes in its file, beside what is newer there.
 * - newer(chat): what is to be had for it as its window starts, or once another has it no more: what was picked for it in
 *   another window since, as its fields and its `pickedAt`; {} for nothing. `chat` is { id, kind, resume, periods, mode,
 *   pickedAt }, as its state has it, but with no `before` where that has outlasted its /clear, and `lost`, whether a /clear
 *   that was on its way in it went with its window: then it is in the mode of the conversation that it is on.
 * - comes(s, { kind, resume, mode, at }): chat `s` goes to the vendor `kind`, on the conversation `resume` or on none
 *   yet, or is on that one again as its /clear has gone to another window, and has its mode there from here: `mode`,
 *   picked `at`, if ever, or what was picked in another window since. That is no pick.
 * - drop(id), sweep(ids): waitStore.js's.
 */
function createChatPicks({ dir, leeway, now, log }) {
  /** The four that aren't its mode, each by the fields that it is, and what fits them. */
  const PARTS = {
    name: { title: isText, titled: isFlag, unsaved: isFlag, named: isFlag },
    ide: { ide: isFlag },
    on: { profile: isWords, wayWanted: isWords, alone: isFlag, chosenOn: isWords, perBackend: (x) => isObject(x) && Object.values(x).every(isChoice), model: isWords, effort: isWords, fast: isFlag },
    pack: { pack: isPack, packTold: isPack, packWhenIdle: isNone, packMissing: isNone },
  };
  const NAMES = Object.keys(PARTS), ALL = ['mode', ...NAMES], timeOf = (x) => (isCount(x) ? x : 0), timesOf = (x) => Object.fromEntries(ALL.map((part) => [part, timeOf(x?.[part])]));
  const HEAD = { version: (x) => x === VERSION, kind: (x) => Object.keys(leeway).includes(x), resume: orNull(isText), pickedAt: (x) => NAMES.every((part) => isCount(x?.[part])) };
  /** A conversation, as `modes` names it, by the id that it began with; with none, the vendor's part of all its names. */
  const keyOf = (kind, id, periods) => `${kind}:${id ? firstOf(id, Array.isArray(periods) ? periods : []) : ''}`;
  /** Of two modes, each { mode, at }: the one picked last, and the one in which the agent may do less; else the first. */
  const later = (a, b) => (b && b.at > a.at ? b : a), lesser = (kind, a, b) => (leeway[kind][b.mode] < leeway[kind][a.mode] ? b : a);
  const isMode = (entry) => { const [key, one] = entry || [''], [kind] = key.split(':'); return HEAD.kind(kind) && Object.keys(leeway[kind]).includes(one?.mode) && isCount(one.at); };
  const had = new WeakMap();   // what each chat had as it was looked at last (look)
  const noted = new Set();     // the chats of whose files something was logged, by their ids
  function note(id, why) {
    if (noted.has(id)) return;
    noted.add(id);
    log(`tab ${id.slice(0, 8)}: ${why}`);
  }

  const fieldsOf = (x, part) => Object.fromEntries(Object.keys(PARTS[part]).map((k) => [k, x[k]]));
  /** What chat `s` has of one of the four. A pack picked during a turn, which it takes up after that, is its pack. */
  const has = (s, part) => fieldsOf(part === 'pack' ? { pack: s.packWhenIdle || s.pack, packTold: s.packTold, packWhenIdle: null, packMissing: null } : s, part);
  /**
   * Chat `s` as it is now: `key`, the conversation that a mode is picked for in it, `all` that goes in its file, and by
   * each of the five what tells that he has picked anew. No title that he didn't give it does, nor what changes by
   * itself as its agent goes on: whether its name is still to reach the agent's record, and what the agent was told of
   * the pack. (An effort that goes because the model doesn't take it, and a group's next account, can't be told from his
   * picks here: they count.)
   */
  function look(s) {
    const its = Object.fromEntries(NAMES.map((part) => [part, has(s, part)])), picked = { ...its, mode: s.mode, name: s.named && s.title, pack: its.pack.pack }, key = keyOf(s.kind, s.clearing ? CLEARED : s.agentSessionId, s.periods);
    return { key, all: JSON.stringify([key, s.agentSessionId, s.mode, its]), ...Object.fromEntries(ALL.map((part) => [part, JSON.stringify(picked[part])])) };
  }
  /** The mode that a chat's `pickedAt` has as that of the conversation before the one to come, or undefined. */
  const beforeOf = (kind, pickedAt) => (isMode([keyOf(kind), pickedAt?.before]) ? pickedAt.before : undefined);
  function began(s, pickedAt) {
    const before = beforeOf(s.kind, pickedAt);
    s.pickedAt = { ...timesOf(pickedAt), ...(before ? { before } : {}) };
    had.set(s, look(s));
  }

  /** The file of chat `id`, or null. What doesn't fit is left, as if it had never been picked, and logged once. */
  function load(id) {
    const left = (why) => note(id, `what was picked for it elsewhere is left: ${why}`), odd = (field) => `its ${field} doesn't fit`;
    let kept;
    try { kept = JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), 'utf8')); }
    catch (e) { if (e.code !== 'ENOENT') left(e.code || "the file isn't whole"); return null; }
    const head = misfit(HEAD, kept);
    if (head) { left(odd(head)); return null; }
    for (const part of NAMES) {
      const field = misfit(PARTS[part], kept);
      if (field) { left(odd(field)); kept.pickedAt[part] = 0; }
    }
    const all = isObject(kept.modes) ? Object.entries(kept.modes) : [null], modes = all.filter(isMode);
    if (modes.length < all.length) left(odd('modes'));
    kept.modes = Object.fromEntries(modes);
    return kept;
  }
  /**
   * What the file `kept` has of the four that is newer than a chat's own, picked `at`: the fields, and their times. For
   * the same vendor, whichever conversation the chat is on by now, as after a /clear in one of the two windows. But a
   * name is that of the conversation, and what an agent was told of the pack it was told there.
   */
  function since(kept, { kind, resume }, at) {
    const here = kept?.resume === resume, parts = kept?.kind === kind ? NAMES.filter((part) => kept.pickedAt[part] > at[part] && (here || part !== 'name')) : [];
    const fields = Object.assign({}, ...parts.map((part) => fieldsOf(kept, part)));
    if (!here) delete fields.packTold;
    return { fields, times: Object.fromEntries(parts.map((part) => [part, kept.pickedAt[part]])) };
  }
  /**
   * `its`, a mode of the vendor `kind` as { mode, at }, or the last of all in the file `kept`, whichever conversation that
   * was picked for, where that was picked after it and the agent may do less in it.
   */
  function capped(kept, kind, its) {
    const modes = kept?.modes || {};
    return lesser(kind, its, Object.keys(modes).filter((one) => one.startsWith(keyOf(kind))).map((one) => modes[one]).reduce(later, its));
  }
  /**
   * The mode of a chat on the conversation that `modes` names `key`, and when it was picked, as { mode, at }: `own` is
   * what the chat has, and `kept` its file. The last one picked for that conversation counts, but capped. So the chat is
   * never in a mode with more leeway than the last that he picked for it, nor than the last for this conversation.
   */
  const modeIn = (kept, key, own) => capped(kept, key.split(':')[0], later(own, kept?.modes[key]));
  function newer({ id, kind, resume, periods, mode, pickedAt, lost }) {
    const kept = load(id), at = timesOf(pickedAt), { fields, times } = since(kept, { kind, resume }, at), own = { mode, at: at.mode }, before = beforeOf(kind, pickedAt), behind = !lost && before;
    // one picked behind a /clear that is on its way is for what that is to bring, and there the file's own for one to
    // come doesn't count, as it can be of an earlier /clear, unless the agent may do less in it
    const last = behind ? capped(kept, kind, own) : modeIn(kept, keyOf(kind, resume, periods), before || own);
    if (last.mode !== mode || last.at !== at.mode) { fields.mode = last.mode; times.mode = last.at; }
    return Object.keys(times).length ? { ...fields, pickedAt: { ...at, ...times, ...(behind ? { before } : {}) } } : {};
  }
  function comes(s, { kind, resume, mode, at }) {
    const its = modeIn(load(s.id), keyOf(kind, resume, s.periods), { mode, at: timeOf(at) });
    s.mode = its.mode; s.pickedAt.mode = its.at;
    had.set(s, { ...had.get(s), mode: JSON.stringify(its.mode), modeFor: '' });
  }

  function saves(s, file) {
    const was = had.get(s), is = look(s), changed = ALL.filter((part) => is[part] !== was[part]), { id, kind, agentSessionId: resume, mode, pickedAt } = s, toCome = [keyOf(kind), keyOf(kind, CLEARED)];
    // what changed while it had no file, as with one that this window has let go of, is due once it may have one again
    is.due = was.due || is.all !== was.all;
    // the conversation that its mode was picked for here, if it was: where that was still to come, the one that has begun
    is.modeFor = changed.includes('mode') || toCome.includes(was.modeFor) ? is.key : was.modeFor;
    had.set(s, is);
    const here = resume && keyOf(kind, resume, s.periods), when = pickedAt.mode;
    // one that waits for its profile runs on none yet: nothing for another window to take
    for (const part of changed) pickedAt[part] = part === 'on' && s.wayWanted ? 0 : now();
    // behind a /clear a mode is picked for what that is to bring. The conversation before it keeps its own, the last one
    // picked for it in any window, or has this one too where its agent may do less in it, as its turn can run still
    if (is.key !== toCome[1]) delete pickedAt.before;
    else if (changed.includes('mode')) {
      const its = later(pickedAt.before || { mode: JSON.parse(was.mode), at: when }, load(id)?.modes[here]);
      pickedAt.before = lesser(kind, its, { mode, at: pickedAt.mode });
    }
    if (!file || !is.due) return;
    is.due = false;
    const kept = load(id), { mode: at, before: old, ...others } = pickedAt, { fields, times } = since(kept, { kind, resume }, others), modes = { ...kept?.modes };
    // so it is with what the file has as picked for one still to come, where that is this chat's own mode, by its time,
    // or the one before that: the first conversation's, which has its id only now
    const mine = toCome.find((key) => modes[key]?.at === at), of = mine ? is.key : is.modeFor;
    if (mine) delete modes[mine];
    if (of && !(modes[of]?.at > at)) modes[of] = { mode, at };
    if (here && old?.at) {
      if (modes[toCome[0]]?.at === old.at) delete modes[toCome[0]];
      if (!(modes[here]?.at > old.at)) modes[here] = old;
    }
    try { Store.save(dir, id, { version: VERSION, kind, resume, modes, ...Object.assign({}, ...NAMES.map((part) => has(s, part))), ...fields, pickedAt: { ...others, ...times } }); }
    catch (e) { note(id, `what is picked for it can't be kept for another window: ${(e && e.message) || e}`); }
  }
  function drop(id) { try { Store.drop(dir, id); } catch (e) { note(id, `the file of what was picked for it can't be removed: ${(e && e.message) || e}`); } }
  return { began, saves, newer, comes, drop, sweep: (ids) => Store.sweep(dir, ids, now()) };
}

module.exports = { createChatPicks };
