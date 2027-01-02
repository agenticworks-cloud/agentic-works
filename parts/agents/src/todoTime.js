'use strict';
// When a to-do wants to alert (note 290): what a small model is asked about its words, and what its answer makes of them.
// The model says which of the words say when, and what they say: a length of time, or a day and an hour. The moment is
// worked out here, as a small model is bad at sums. So it is for a to-do that is offered (todoOffer.js). Pure.

const { RULE_SCHEME } = require('./topic');

const MIN = 60000, DAY = 24 * 60 * MIN;
const DAY_STARTS = { h: 9, min: 0 };   // what a day with no hour means
const OVER = { 9: 12, 14: 18, 17: 24, 18: 24 };   // the hour by which each part of a day is over, by the one that stands for it (NAMED)
const MOST_YEARS = 5;                  // an alert further off is a misreading
const DAYS_TOLD = 14;                  // the days after today that the question names

// ---- a clock on the wall of a time zone
/** `zone` where this computer knows it, else its own. */
function zoneOf(zone) {
  try { if (zone) return new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions().timeZone; } catch (_) { /* no zone */ }
  return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}
/** What it shows at `ms`: { y, m, d, h, min }. */
function wall(ms, zone) {
  const p = {}, parts = new Intl.DateTimeFormat('en-US', { timeZone: zoneOf(zone), hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
  for (const { type, value } of parts.formatToParts(ms)) p[type] = Number(value);
  return { y: p.year, m: p.month, d: p.day, h: p.hour, min: p.minute };
}
const asUtc = ({ y, m, d, h = 0, min = 0 }) => Date.UTC(y, m - 1, d, h, min);
/**
 * The moment it shows that. A day past the month's last is in the next one. Where the clocks change that day, a time
 * that comes twice is the first, and one that they skip is as far after it.
 */
function momentOf(w, zone) {
  const shown = asUtc(w), ahead = (ms) => asUtc(wall(ms, zone)) - ms;
  const before = shown - ahead(shown - DAY), since = shown - ahead(shown + DAY);   // as the clocks are on the day before, and after
  return before !== since && asUtc(wall(before, zone)) !== shown && asUtc(wall(since, zone)) === shown ? since : before;
}

// ---- what is asked
const inWords = (ms, options) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(ms);
const two = (n) => String(n).padStart(2, '0');

/** The moment `at` in a time `zone`, and the days after it, as a question has them: in words, and `tomorrow` as a date. */
function calendar({ at, zone }) {
  const now = wall(at, zone), today = asUtc({ ...now, h: 0, min: 0 });
  const dates = Array.from({ length: DAYS_TOLD }, (_, i) => new Date(today + (i + 1) * DAY).toISOString().slice(0, 10));
  return {
    now: `${inWords(today, { dateStyle: 'full' })}, at ${two(now.h)}:${two(now.min)} (24-hour clock)`,
    days: dates.map((date) => `${inWords(Date.parse(date), { weekday: 'long' })} ${date}`).join(', '),
    tomorrow: dates[0],
  };
}
// what the words that name no hour or date mean, as the questions say it
const NAMED = 'Morning is 09:00, noon 12:00, afternoon 14:00, the end of the day 17:00, evening and tonight 18:00. Next week is its Monday, the weekend its Saturday, the end of the week its Friday, next month its first day. By or before a day is that day.';

/** What the model is asked about a to-do's words, typed `at` a moment in a time `zone`. */
function question(text, typed) {
  const { now, days, tomorrow } = calendar(typed);
  return [
    "You read one line of a person's to-do list, to tell when they want to be reminded of it.",
    `They typed it on ${now}. The days after that:`,
    `${days}.`,
    '<todo>',
    text.replace(/<\/?todo>/gi, ''),
    '</todo>',
    ...how(tomorrow),
  ].join('\n');
}
const how = (tomorrow) => [
  'If the line says when to do it, or when to be reminded of it, reply with one line of JSON and nothing else:',
  '- a length of time ("in 1d", "1 day later", "in a week"): {"words":["in 1 day"],"in":"1 day"}',
  '- a day, an hour or both ("tomorrow", "Friday 3pm", "at noon"): {"words":["remind me tomorrow to"],"on":"' + tomorrow + '","at":"15:00"}, leaving out "on" or "at" where the line names none.',
  '"words" are the parts of the line that only say when, or only ask to be reminded, each copied exactly.',
  NAMED + ' "Every Monday" is the next one. Of several times, take the first.',
  'If it names no time, or only "later", "soon" or "today", reply NONE. A time that is part of the task itself is not one either: "fix the 1 day cache", "write the 2027 plan", "move the 3pm meeting", "reply to Friday\'s mail".',
];

// ---- what the answer says
const UNITS = { ms: { s: 1000, sec: 1000, second: 1000, m: MIN, min: MIN, minute: MIN, h: 60 * MIN, hr: 60 * MIN, hour: 60 * MIN }, days: { d: 1, day: 1, w: 7, wk: 7, week: 7 }, months: { mo: 1, month: 1, y: 12, yr: 12, year: 12 } };
const LENGTH = /^(?:\s*\d+(?:\.\d+)?\s*[a-z]+)+\s*$/;
/** A length of time as a model has put it, without the words around it: "a day" for "in a day", "1 day" for "1 day later". */
const bare = (length) => length.trim().replace(/\s+/g, ' ').replace(/^(?:in|after) | (?:later|from now)$/gi, '');
/** The same in numbers and units: "1 day 2 hours" for "a day and 2 hours". */
const plain = (length) => bare(length).toLowerCase().replace(/\bhalf an?\b/g, '0.5').replace(/\b(?:an?|one)\b/g, '1').replace(/,|\band\b/g, ' ');

/**
 * The moment a `length` ("1 day", "1h 30m") after one typed; 0 where it isn't one, and Infinity for one so long that no
 * date may be that far off. By the clock on the wall from a day on.
 */
function after(length, { at, zone }) {
  const said = typeof length === 'string' ? plain(length) : '';
  if (!LENGTH.test(said)) return 0;
  let ms = 0, days = 0, months = 0;
  for (const [, n, name] of said.matchAll(/(\d+(?:\.\d+)?)\s*([a-z]+)/g)) {
    const unit = name.replace(/(..)s$/, '$1'), many = Number(n);
    if (UNITS.ms[unit]) ms += many * UNITS.ms[unit];
    else if (UNITS.days[unit]) { const all = many * UNITS.days[unit]; days += Math.floor(all); ms += (all % 1) * DAY; }
    else if (UNITS.months[unit]) { const all = many * UNITS.months[unit]; months += Math.floor(all); days += Math.round((all % 1) * 30); }
    else return 0;
  }
  if (!(ms / DAY + days + 28 * months < 2 * MOST_YEARS * 366)) return Infinity;
  if (!days && !months) return at + ms;
  const now = wall(at, zone), last = new Date(Date.UTC(now.y, now.m - 1 + months + 1, 0)).getUTCDate();   // that month's last day
  const day = { ...now, m: now.m + months, d: Math.min(now.d, months ? last : now.d) + days };
  return momentOf(day, zone) + (at % MIN) + ms;
}
/** "15:00", or "3 PM", as { h, min }; null where it is no time of a day. */
function hourOf(text) {
  const said = typeof text === 'string' ? text.trim() : '';
  const [, h24, min24] = /^(\d\d?):(\d\d)(?::\d\d)?$/.exec(said) || [], [, h12, min12 = 0, half] = /^(0?[1-9]|1[0-2])(?::(\d\d))?\s*([ap])m$/i.exec(said) || [];
  const h = half ? (h12 % 12) + (/p/i.test(half) ? 12 : 0) : Number(h24), min = Number(half ? min12 : min24);
  return h < 24 && min < 60 ? { h, min } : null;
}
/** "2027-01-01" as { y, m, d }; null where there is no such day. */
function dayOf(text) {
  const [, y, m, d] = (/^(\d{4})-(\d\d)-(\d\d)$/.exec(typeof text === 'string' ? text.trim() : '') || []).map(Number);
  return y && new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10) === `${y}-${two(m)}-${two(d)}` ? { y, m, d } : null;
}

/** The moment that what the model said names; 0 where it can't be read. */
function momentSaid({ in: length, on, at }, typed) {
  const hour = hourOf(at), { at: then, zone } = typed;
  if (at && !hour) return 0;
  if (length) {
    const ms = after(length, typed);
    return hour && ms < Infinity && ms - then >= DAY - 60 * MIN ? momentOf({ ...wall(ms, zone), ...hour }, zone) : ms;   // "in 3 days at 3pm"
  }
  if (on) { const day = dayOf(on); return day ? momentOf({ ...day, ...(hour || DAY_STARTS) }, zone) : 0; }
  if (!hour) return 0;
  const today = { ...wall(then, zone), ...hour }, ms = momentOf(today, zone);
  return ms > then ? ms : momentOf({ ...today, d: today.d + 1 }, zone);
}

/** Where `piece` is in `text`, in any case, as whole words: [from, to], or null. */
function find(text, piece) {
  const words = typeof piece === 'string' ? piece.trim() : '', isPart = (c) => /[\p{L}\p{N}]/u.test(c || '');
  if (!words) return null;
  for (let at = -1; (at = text.toLowerCase().indexOf(words.toLowerCase(), at + 1)) >= 0;) {
    const to = at + words.length;
    if (!(isPart(text[at]) && isPart(text[at - 1])) && !(isPart(text[to - 1]) && isPart(text[to]))) return [at, to];
  }
  return null;
}

/** The JSON object in a model's answer, which may have more around it; null without one that can be read. */
function jsonIn(answer) {
  // from its first brace to its last, as its words may have some of their own; else the first with none inside
  for (const json of [answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1), ...(/\{[^{}]*\}/.exec(answer) || [])]) {
    try { return JSON.parse(json); } catch (_) { /* not that */ }
  }
  return null;
}
/**
 * A model's answer with a time in it: `{ said, due }`, its JSON and the moment in ms that this names; or `{ none }`, why
 * there is none, in a few words: `nothing` where it says NONE. With `said` too where the time had passed.
 */
function timeSaid(reply, typed, nothing) {
  const answer = String(reply === undefined || reply === null ? '' : reply), said = jsonIn(answer);
  if (!said && /^\W*none\b/i.test(answer)) return { none: nothing };
  const due = said ? momentSaid(said, typed) : 0;
  if (!due) return { none: NOT_READ };
  if (due <= typed.at) return { none: 'its time has passed', said };
  if (due > typed.at + MOST_YEARS * 366 * DAY) return { none: 'its time is more than five years away' };
  return { said, due };
}
const NOT_READ = 'an answer that could not be read';
/**
 * "Tonight", typed at 8 PM: a part of that day which had begun and wasn't over. It can only mean what is left of it, so
 * the alert comes an hour later. 0 for any other time that had passed, such as an hour in the words, "tonight at 7".
 */
function whatIsLeft({ on, at, words } = {}, typed) {
  const day = dayOf(on), hour = hourOf(at), now = wall(typed.at, typed.zone);
  if (!day || !hour || hour.min || !(now.h < OVER[hour.h]) || /\d/.test(words)) return 0;
  return asUtc(day) === asUtc({ ...now, h: 0, min: 0 }) ? typed.at + 60 * MIN : 0;
}

/**
 * What the model's answer about a to-do's words makes of them: `{ alert: { due, said } }`, the moment and the pieces of
 * the text that say when, which its copy is without; or `{ none }`, why there is no alert.
 */
function answered(reply, text, typed) {
  const { none, said, due = whatIsLeft(said, typed) } = timeSaid(reply, typed, 'it names no time');
  if (!due) return { none };
  const pieces = (Array.isArray(said.words) ? said.words : [said.words]).map((piece) => find(text, piece)).filter(Boolean).map(([from, to]) => text.slice(from, to));
  return { alert: { due, said: withoutTime(text, pieces) === text ? [] : pieces } };
}

/** A to-do's words as its copy has them: without those that say when, where others are left. */
function withoutTime(text, said = []) {
  let left = text;
  for (const piece of said) { const at = find(left, piece); if (at) left = left.slice(0, at[0]) + '\0' + left.slice(at[1]); }   // \0: where it was
  if (left === text) return text;
  left = left.replace(/[([]\s*\0\s*[)\]]/g, '\0').replace(/^[\s\0,;:.!–—-]+/, '').replace(/[\s,;:–—-]*\0\s*$/, '')
    .replace(/\s*\0\s*([,;:.!?)\]])/g, '$1').replace(/\s*\0\s*/g, ' ').trim();
  return /[\p{L}\p{N}]/u.test(left) ? left : text;
}

// ---- the rule, as the Rules tab opens it
const RULE = `${RULE_SCHEME}:/todo-alert-rule.md`, SETTING = 'agents.todoAlerts.enabled';
/** What that document says: the question as it is asked, and what Agentic Works makes of the answer. */
function ruleDoc() {
  const indent = (q) => q.split('\n').map((l) => '    ' + l).join('\n');
  return '# Alerts for to-dos\n\n'
    + 'The to-do list is at the top of the AI Agents side bar. A to-do that says when, such as "check PR 12 in 1 day", gets an alert: a bell on its line, and at that time its words pulse until you click them. '
    + 'A small model reads each to-do once, when it is added or its words are changed. It is sent this question, with the words and the time at which you typed them, and nothing else:\n\n'
    + indent(question("<the to-do's words>", { at: Date.UTC(2026, 11, 31, 22, 4), zone: 'UTC' })) + '\n\n'
    + 'Agentic Works works out the moment from the answer:\n\n'
    + '- A length of time counts from when you typed the words.\n'
    + '- A day with no hour means 9 AM, and an hour with no day the next time it is that late.\n'
    + '- "Tonight" typed in the evening, or another part of that day that had begun, means an hour later.\n'
    + `- A time that has passed, or is more than ${MOST_YEARS} years away, sets no alert.\n`
    + '- Copying the to-do leaves out the words that say when.\n\n'
    + `The switch is in the Rules tab of the AI Agents side bar. "Alerts for to-dos that say when" switches alerts off (${SETTING}): no to-do is read, there is no bell, and none is offered under an answer. `
    + 'On again, the alerts that were set are back.\n';
}

module.exports = { wall, momentOf, zoneOf, calendar, NAMED, question, timeSaid, NOT_READ, bare, momentSaid, find, answered, withoutTime, ruleDoc, RULE, SETTING };
