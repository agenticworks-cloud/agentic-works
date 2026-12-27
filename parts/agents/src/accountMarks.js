'use strict';
// Which Claude account is out, and until when (note 232, "When an account is out"), and the files that hold it for
// every window. No VS Code dependency. A function that is given marks changes none of them: it returns a new array, or
// the one it was given when nothing changes.
//
// A mark: { limit, says, model, why, at, ends, until, code, over, by, eased }.
//   why    'refused', 'used' (a reading at 100%), 'credits' (usage credits paid), 'model' or 'account'
//   limit  the limit that is out, '' for 'model' and 'account'; says: the one the refusal's words name, as `overage`
//          stands under the plan's limit
//   model  a limit's family, or the id a 'model' mark is for; '': the whole account
//   ends   the limit's end where the mark goes by it (until is a minute after), else 0, so a time shown or waited for
//          is never one the mark doesn't end by
//   until  when the mark ends at the latest
//   over   when it was ended before that (0: not), by 'reading' or 'answer'
//   eased  made after a reading had ended one for the same limit, so no reading ends it if it is a refusal
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { modelFamily, sameModel } = require('./models');
const { SHARE, MODEL_LIMITS, limitModel } = require('./limitRefusal');
const { fileFor } = require('./usageShare');
const { readState, writeAtomic } = require('./profileFolder');

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const PAST_END = MIN;          // this long after the end given, as the account may not have room on the dot
const SHORTEST = 5 * MIN;      // no account is tried more often than this
const FARTHEST = 8 * DAY;      // an end beyond this is not believed: no account is ever out for good
const UNSAID = HOUR;           // with no end to go by
const NO_MODEL = DAY;
const ROOM = 95;               // a limit read at this or less has room again

// the limits a reading can list: it says nothing of any other
const LISTED = new Set(['five_hour', 'seven_day', ...MODEL_LIMITS]);

// whether `ends` is an end a mark made at `at` can go by
const isEnd = (ends, at) => !!ends && ends - at <= FARTHEST;
// how long a mark made at `at` lasts, and the end it goes by
function term(ends, at) {
  const until = isEnd(ends, at) ? Math.max(ends + PAST_END, at + SHORTEST) : at + UNSAID;
  return { ends: until === ends + PAST_END ? ends : 0, until };
}
/** What a mark is for: a sign-in has one mark at most for each limit and model. */
const keyOf = (mark) => JSON.stringify([mark.limit, mark.model]);
const running = (mark, now) => !mark.over && now < mark.until;

/** The marks that hold at `now`. */
function active(marks, now) { return marks.filter((m) => running(m, now)); }

/** Whether a mark concerns a tab on `model`. A tab whose model isn't known counts as on it. */
function covers(mark, model) {
  if (!mark.model || !model) return true;
  return mark.why === 'model' ? sameModel(mark.model, model) : modelFamily(model) === mark.model;
}

// `marks` with this one in place of the one for its limit and model, or added. eased carries on until that one's end.
function put(marks, { limit, says, model, why, at, ends, until: last, code }, now) {
  const mark = { limit, says, model, why, at, ends, until: last, code, over: 0, by: '', eased: false };
  const i = marks.findIndex((m) => keyOf(m) === keyOf(mark)), prior = marks[i];
  if (!prior) return [...marks, mark];
  mark.eased = now < prior.until && (prior.eased || prior.by === 'reading');
  return JSON.stringify(prior) === JSON.stringify(mark) ? marks : marks.map((m, j) => (j === i ? mark : m));
}

// a reading's limits under the names a refusal gives them; null when it says nothing (none yet, or a failed ask)
function linesOf(reading) {
  if (!reading || !reading.fetchedAt || !Array.isArray(reading.limits)) return null;
  const lines = [];
  for (const { kind, percent, resetsAt, model } of reading.limits) {
    let limit = kind === 'session' ? 'five_hour' : kind === 'weekly_all' ? 'seven_day' : '', family = '';
    if (kind === 'weekly_scoped') {
      family = modelFamily(model);
      // Opus and Sonnet have a limit of their own; any other family's is the plan's share
      if (family) limit = MODEL_LIMITS.find((l) => limitModel(l) === family) || SHARE;
    }
    if (limit) lines.push({ limit, model: family, percent, ends: Date.parse(resetsAt) || 0 });
  }
  return lines;
}

// Usage credits used up: the account has room again when the plan's limit that is used up resets, not at the credits'
// own end. The last to reset of those that stop this model; none read at 100%: an hour.
function planLimit(reading, model, now) {
  const full = (linesOf(reading) || []).filter((l) => l.percent >= 100 && l.ends > now && covers(l, model));
  return full.sort((a, b) => b.ends - a.ends)[0];
}

/**
 * The marks after a refusal (limitRefusal.refusalOf). `model`: the tab's; `reading`: the account's last, for `overage`.
 */
function afterRefusal(marks, refusal, { now, model = '', reading } = {}) {
  if (!refusal) return marks;
  const { of, code } = refusal;
  const base = { limit: '', says: '', model: '', at: now, ends: 0, code };
  // which model isn't known: a mark without one would cover the whole account
  if (of === 'model') return model ? put(marks, { ...base, why: 'model', model, until: now + NO_MODEL }, now) : marks;
  if (of === 'account') return put(marks, { ...base, why: 'account', until: now + UNSAID }, now);
  const says = refusal.limit;
  let { limit, model: family, ends } = refusal;
  if (says === 'overage') {
    const plan = planLimit(reading, model, now);
    if (plan) ({ limit, model: family, ends } = plan); else ends = 0;
  }
  let lasts = term(ends, now);
  const prior = marks.find((m) => keyOf(m) === keyOf({ limit, model: family }));
  // a refusal that gives no end doesn't cut short what is known of the same limit
  if (!isEnd(ends, now) && prior && running(prior, now) && prior.until > lasts.until) lasts = { ends: prior.ends, until: prior.until };
  return put(marks, { ...base, why: 'refused', limit, says, model: family, ...lasts }, now);
}

// a limit that is used up though nothing was refused; it never takes a refusal's place
function putUnrefused(marks, why, { limit, model, ends }, at, now) {
  const prior = marks.find((m) => keyOf(m) === keyOf({ limit, model }));
  const lasts = term(ends, at);
  if ((ends && ends <= now) || lasts.until <= now || (prior && prior.why === 'refused' && running(prior, now))) return marks;
  return put(marks, { limit, says: limit, model, why, at, ...lasts, code: '' }, now);
}

/** The marks after an answer that says usage credits paid for it (`said`: limitRefusal.limitSaid). */
function afterCredits(marks, said, now) {
  if (!said || !said.credits || !said.limit) return marks;
  return putUnrefused(marks, 'credits', { limit: said.limit, model: limitModel(said.limit), ends: said.ends }, now, now);
}

// ends those `which` picks of the marks that hold, `by` what
function end(marks, now, by, which) {
  let changed = false;
  const next = marks.map((m) => {
    if (!running(m, now) || !which(m)) return m;
    changed = true;
    return { ...m, over: now, by };
  });
  return changed ? next : marks;
}

/**
 * The marks after a reading ({ limits, fetchedAt, askedAt }, as meterHost.usageOf gives it): a limit at 100% is marked,
 * and a mark is ended by a reading asked after it that shows room. A refusal only once: see `eased`.
 */
function afterReading(marks, reading, now) {
  const lines = linesOf(reading);
  if (!lines) return marks;
  // fetchedAt is when it came in: one under way as a mark was made would end it
  const at = reading.askedAt || reading.fetchedAt;
  let next = end(marks, now, 'reading', (m) => at > m.at && LISTED.has(m.limit) && !(m.why === 'refused' && m.eased)
    && lines.filter((l) => keyOf(l) === keyOf(m)).every((l) => l.percent <= ROOM));
  for (const line of lines) {
    if (!(line.percent >= 100)) continue;
    const prior = next.find((m) => keyOf(m) === keyOf(line));
    // one asked before the mark was made or ended says nothing of it: an answer's end would be undone
    if (prior && at <= Math.max(prior.at, prior.over)) continue;
    next = putUnrefused(next, 'used', line, at, now);
  }
  return next;
}

/** The marks after the account answered, on `model`, a message sent at `sentAt`. */
function afterAnswer(marks, { model, sentAt }, now) {
  return end(marks, now, 'answer', (m) => m.at < sentAt && covers(m, model));
}

/** Where the marks are kept: AGENTIC_WORKS_LIMITS_DIR, else ~/.config/agentic-works/limits. */
function marksDir(env = process.env, home = os.homedir()) {
  return env.AGENTIC_WORKS_LIMITS_DIR || path.join(home, '.config', 'agentic-works', 'limits');
}

// a sign-in's files are its usage reading's name, then a mark's own: the folder's path is in neither
const nameOf = (dir, folder) => path.basename(fileFor(dir, folder), '.json');
function filesOf(dir, folder) {
  const start = nameOf(dir, folder) + '.';
  let names;
  try { names = fs.readdirSync(dir); } catch (_) { return []; }
  return names.filter((n) => n.startsWith(start) && /^[0-9a-f]{12}\.json$/.test(n.slice(start.length))).map((n) => path.join(dir, n));
}

const WHY = new Set(['refused', 'used', 'credits', 'model', 'account']);
const FIELDS = { limit: 'string', says: 'string', model: 'string', why: 'string', at: 'number', ends: 'number', until: 'number', code: 'string', over: 'number', by: 'string', eased: 'boolean' };
// the mark a file holds; null for one that can't be read, isn't a mark, or is a later version's
function markIn(file) {
  const v = readState(file);
  if (!v || v.version !== 1 || !WHY.has(v.why) || !Object.entries(FIELDS).every(([k, type]) => typeof v[k] === type)) return null;
  return Object.fromEntries(Object.keys(FIELDS).map((k) => [k, v[k]]));
}
function remove(file) { try { fs.unlinkSync(file); } catch (_) { /* gone */ } }

/** A sign-in's marks ('' for ~/.claude), those ended early too: the next refusal needs them (`eased`). */
function readMarks(dir, folder, now) {
  return filesOf(dir, folder).map(markIn).filter((m) => m && m.until > now);
}

/**
 * Puts each mark that differs from its file there. Given `now`, the sign-in's files whose mark is past are deleted.
 * Throws when a file can't be written.
 */
function writeMarks(dir, folder, marks, now) {
  for (const mark of marks) {
    const hash = crypto.createHash('sha256').update(keyOf(mark)).digest('hex').slice(0, 12);
    const file = path.join(dir, `${nameOf(dir, folder)}.${hash}.json`), had = markIn(file);
    if (!had || JSON.stringify(had) !== JSON.stringify(mark)) writeAtomic(file, JSON.stringify({ version: 1, ...mark }) + '\n');
  }
  if (now === undefined) return;
  for (const file of filesOf(dir, folder)) { const m = markIn(file); if (m && m.until <= now) remove(file); }
}

/**
 * Removes every mark of a sign-in: it was signed in again. Throws, the others gone, when one can't be removed: with
 * nobody told, the account would stay out for days.
 */
function clearMarks(dir, folder) {
  let stuck = null;
  for (const file of filesOf(dir, folder)) {
    try { fs.unlinkSync(file); } catch (e) { if (e.code !== 'ENOENT') stuck = stuck || e; }
  }
  if (stuck) throw stuck;
}

/** Tells `onChange` when any window writes a mark. */
function watchMarks(dir, onChange) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const watcher = fs.watch(dir, { persistent: false }, (_event, name) => {
    if (name && !name.endsWith('.json')) return;
    onChange();
  });
  watcher.on('error', () => {});
  return { close() { watcher.close(); } };
}

module.exports = { keyOf, active, covers, afterRefusal, afterCredits, afterReading, afterAnswer, marksDir, readMarks, writeMarks, clearMarks, watchMarks };
