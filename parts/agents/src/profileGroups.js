'use strict';
// Groups of profiles (note 232, "A label makes a group" and "Which account a message goes to"): who can have a label,
// the groups a list's labels make, the order their accounts are used in, and the account a message goes to. Pure.
const { active, covers } = require('./accountMarks');

const LABEL_MAX = 40;
const WEEK = 7 * 24 * 60 * 60 * 1000;

/** A label as it is kept: single spaces, at most LABEL_MAX characters ('' for none, or for what isn't a string). */
function cleanLabel(text) {
  if (typeof text !== 'string') return '';
  // by character, so none is cut in two
  return [...text.replace(/\s+/g, ' ').trim()].slice(0, LABEL_MAX).join('').trim();
}

/** What two labels are compared by. A key's own key is that key: it is cut again, as a letter can be two in lower case (İ). */
const labelKey = (label) => cleanLabel(cleanLabel(label).toLowerCase());

/** A Claude sign-in of the user's own. */
const canLabel = (p) => !!p && p.vendor === 'claude' && p.way === 'signIn' && p.company !== true;

/**
 * The groups, as their topmost accounts stand in the list: `{ key, name, due, ids }`, `ids` in the list's order, and
 * `due` those of them with Due date on.
 */
function groupsOf(profiles, { labels, due }) {
  // a Map: a label is any words, `constructor` and `__proto__` too
  const byKey = new Map();
  for (const p of profiles) {
    const name = canLabel(p) ? cleanLabel(labels[p.id]) : '';
    if (!name) continue;
    const key = labelKey(name);
    if (!byKey.has(key)) byKey.set(key, { key, name, due: [], ids: [] });
    const group = byKey.get(key);
    group.ids.push(p.id);
    if (due[p.id] === true) group.due.push(p.id);
  }
  return [...byKey.values()].filter((g) => g.ids.length > 1);
}

const groupOf = (groups, id) => groups.find((g) => g.ids.includes(id)) || null;

/** Whether group `was`, null for none, is the one that is `now`: by its key or, with another name, by its accounts. */
const sameGroup = (was, now) => !!was && (was.key === now.key || (was.ids.length === now.ids.length && was.ids.every((id) => now.ids.includes(id))));

/** The next weekly reset after `now`, from one that may be past; 0: not known. */
function nextReset(ms, now) {
  if (!ms || ms > now) return ms || 0;
  return ms + (Math.floor((now - ms) / WEEK) + 1) * WEEK;
}

// a group's ids in the list's order, neighbours with Due date on together
function runsOf({ ids, due }) {
  const runs = [];
  ids.forEach((id, at) => {
    if (at && due.includes(id) && due.includes(ids[at - 1])) runs[runs.length - 1].push(id);
    else runs.push([id]);
  });
  return runs;
}
const sooner = (resets, a, b) => (resets[a] || Infinity) < (resets[b] || Infinity);

/**
 * The group's ids in the order they are used: the list's, but of neighbours with Due date on, the one whose week resets
 * first comes first. `resets`: each account's next weekly reset, as nextReset gives it.
 */
function orderOf(group, resets) {
  // compared, not subtracted: Infinity less Infinity is no number
  return runsOf(group).flatMap((run) => [...run].sort((a, b) => (sooner(resets, a, b) ? -1 : sooner(resets, b, a) ? 1 : 0)));
}

/** Whether account `to` comes before `from` as its week resets first. `group`: in the list's order, as groupsOf gives it. */
const usedSooner = (group, resets, to, from) => runsOf(group).some((run) => run.includes(to) && run.includes(from)) && sooner(resets, to, from);

// the marks that hold and concern the account's tab
const covering = ({ marks, model }, now) => active(marks, now).filter((m) => covers(m, model));
const lastToEnd = (marks) => marks.reduce((last, m) => (!last || m.until > last.until ? m : last), null);

// in this order: the first that holds says what the account is
const STATES = [
  { whys: ['account'], is: (m) => (m.code === 'authentication_failed' ? 'signedOut' : 'refused') },
  { whys: ['model'], is: () => 'noModel' },
  { whys: ['refused'], is: () => 'out' },
  { whys: ['used', 'credits'], is: () => 'used' },
];

/**
 * `account`: { id, ready, marks, model } (the tab's model there, '' when not known). `mark` is the one that decided.
 */
function stateOf(account, now) {
  if (!account.ready) return { is: 'signedOut', mark: null };
  const marks = covering(account, now);
  for (const { whys, is } of STATES) {
    const mark = lastToEnd(marks.filter((m) => whys.includes(m.why)));
    if (mark) return { is: is(mark), mark };
  }
  return { is: 'room', mark: null };
}

/**
 * The mark that is said of an account though it keeps nothing of the tab's from it: of a limit of another model's, the
 * last to end; null for none. That a model is missing has no time to say.
 */
function otherMark({ marks, model }, now) {
  return lastToEnd(active(marks, now).filter((m) => !covers(m, model) && m.why !== 'model'));
}

/**
 * What is said of an account for no tab: its `state` by the marks for the whole account, and as `other`, of those for
 * one model, the last to end; that a model is missing is no limit, and has no time to say.
 */
function forNoTab({ ready, marks }, now) {
  const whole = marks.filter((m) => !m.model), one = marks.filter((m) => m.model && m.why !== 'model');
  return { state: stateOf({ ready, marks: whole, model: '' }, now), other: lastToEnd(active(one, now)) };
}

// when an account is back: the last of its marks ends. null when waiting doesn't bring it back
function backOf(account, now) {
  const marks = covering(account, now);
  const last = lastToEnd(marks);
  if (!last || last.until === Infinity || marks.some((m) => m.why === 'model')) return null;
  return { id: account.id, at: last.until, ends: last.ends || last.until };
}

/**
 * The account a message goes to, of a group's in the order they are used. `how`: 'room'; 'credit' (used up, but it has
 * refused nothing); 'wait' (`to` null, `back` the account waited for); 'try' (out, with nothing to wait for); 'hold'
 * (none can run: the first's Sign In).
 */
function choose(accounts, now) {
  const to = (how, account) => ({ how, to: account.id, back: null });
  const first = (is) => accounts.find((a) => stateOf(a, now).is === is);
  const room = first('room');
  if (room) return to('room', room);
  const used = first('used');
  if (used) return to('credit', used);
  const ready = accounts.filter((a) => a.ready);
  if (ready.some((a) => covering(a, now).some((m) => m.why === 'refused'))) {
    const back = ready.map((a) => backOf(a, now)).filter(Boolean).sort((a, b) => a.at - b.at)[0];
    if (back) return { how: 'wait', to: null, back };
  }
  return ready.length ? to('try', ready[0]) : to('hold', accounts[0]);
}

module.exports = { LABEL_MAX, cleanLabel, labelKey, canLabel, groupsOf, groupOf, sameGroup, nextReset, orderOf, sooner: usedSooner, stateOf, otherMark, forNoTab, choose };
