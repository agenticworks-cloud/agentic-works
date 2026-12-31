'use strict';
// What the group of another window says in this one's lists of sessions (note 225): its name and how many chats it has,
// then for each of them how it stands. Said here for every place that has the groups: a page is told the words, and
// reckons nothing. Which windows and which chats there are is otherWindows.js's.
const { ago } = require('./sessionStore');
const { NUMBER } = require('./windowLink');

/**
 * How a chat stands (Session.toRow), at the end of its row. That it waits for the user comes before all else, then
 * what it waits for otherwise, in that window's words. Then how long ago its last turn ended: also while a task of its
 * runs on, as that turn may have ended with a question in plain words. '' for one with no turn since its window opened.
 */
function wordOf({ state, doneAt, waits }, now) {
  if (state === 'waits') return 'waits for you';
  if (waits) return waits;
  const done = doneAt ? `done · ${ago(doneAt, now).replace(/(\d)(\D)/, '$1 $2')}` : '';
  if (state === 'working') return done ? `${done} · task running` : 'working';
  return done;
}

/** 'works (desktop) · 4 chats, 1 waits for you'. */
function headOf(said, rows) {
  const waiting = rows.filter((r) => r.state === 'waits').length;
  const forYou = waiting ? `, ${waiting} ${waiting === 1 ? 'waits' : 'wait'} for you` : '';
  return `${said} · ${rows.length} ${rows.length === 1 ? 'chat' : 'chats'}${forYou}`;
}

/**
 * The group of a window, as the lists are told of it: { pid, said, head, rows: [{ sid, kind, title, state, word, since
 * }], note }. `said` is the window's name, with which `head` begins; `since` is when a chat's last turn ended. One
 * whose number differs (`same` is false) has no rows, and `note` says why.
 */
function groupOf({ pid, said, same, number, version, rows }, now) {
  if (!same) return { pid, said, head: said, rows: [], note: `Runs Agentic Works ${version}: update ${number > NUMBER ? 'this window' : 'that one'} to see its chats.` };
  return { pid, said, head: headOf(said, rows), note: '',
    rows: rows.map((r) => ({ sid: r.sid, kind: r.kind, title: r.title, state: r.state, word: wordOf(r, now), since: r.doneAt })) };
}

/** Why a session of this folder that the window `said` has open isn't deleted here, or is given no name that it can't
 *  be told of. The page has this too, for a row that says so already (webview.js). */
const closeFirst = (said) => `It's open in ${said}. Close it there first.`;

module.exports = { groupOf, closeFirst };
