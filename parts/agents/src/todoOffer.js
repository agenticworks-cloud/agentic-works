'use strict';
// A to-do that is offered under an answer (note 290): the answer leaves something to the user for later, and a small
// model says what, and when. It is asked only where code finds words of a time to come at the answer's end. Pure.
const { RULE_SCHEME } = require('./topic');
const TodoTime = require('./todoTime');

const END = 3000;      // the characters at an answer's end that are read
const LONGEST = 160;   // and those of a to-do: more are not a few words
const DAY = 24 * 60 * 60000;

/** What is read of an answer: its end, from the start of a line, without its blocks of code. */
function endOf(answer) {
  const said = String(answer || '').replace(/^[ \t]*(```+|~~~+)[^\n]*\n(?:[\s\S]*?\n)?(?:[ \t]*\1[`~]*[ \t]*$|$(?![\s\S]))|^[ \t]*(?:```|~~~)[\s\S]*$(?![\s\S])/gm, '').trim();
  if (said.length <= END) return said;
  const cut = said.slice(-END), line = cut.indexOf('\n');
  return line < 0 || line > END / 2 ? cut : cut.slice(line + 1);
}

// ---- words of a time to come
const NUMBER = '(?:\\d+(?:\\.\\d+)?(?:\\s?[-–]\\s?\\d+)?|two|three|four|five|six|seven|eight|nine|ten|twelve|a few|a couple of|several)';
const HOURS = `(?:(?:${NUMBER}|half an|an?|one|another)[ -]?(?:hours?|hrs?|days?|weeks?|months?)|\\d+[hdw])\\b`;   // or more
const LENGTH = `(?:${HOURS}|${NUMBER}[ -]?min(?:ute)?s?\\b)`, SOME = '(?:up to |about |around |roughly |at least |the next |~)?';
const WEEKDAY = '(?:mon|tues|wednes|thurs|fri|satur|sun)day', PERIOD = '(?:day|week|month|quarter|year)';
const AHEAD = [
  `\\b(?:in|after|within|wait|give (?:it|them|that)|for|another)\\s+${SOME}${LENGTH}`,
  `\\btakes?\\s+${SOME}${HOURS}`,
  `${LENGTH} (?:later|from now)\\b`,
  `\\b(?:tomorrow|tonight|overnight|this (?:evening|weekend)|next (?:${PERIOD}|${WEEKDAY})|end of (?:the |next |this )?${PERIOD}|in the morning)\\b`,
  `(?<!\\b(?:last|since|past|previous|from) )\\b${WEEKDAY}\\b`,
  '\\b(?:after|by|until|before|from)\\s+(?:\\d{1,2}(?::\\d\\d)?\\s?[ap]\\.?m\\b|\\d{1,2}:\\d\\d\\b|noon\\b|midnight\\b)',
].map((words) => new RegExp(words, 'i'));
const HOUR = /\b(?:at|around)\s+(?:about )?(?:(\d{1,2})(?::(\d\d))?\s?([ap])\.?m\b|(\d{1,2}):(\d\d)\b)/gi;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH = `(${MONTHS.join('|')})[a-z]*\\.?`, NTH = '(\\d{1,2})(?:st|nd|rd|th)?\\b';
const DATE = new RegExp(`\\b(\\d{4})-(\\d\\d)-(\\d\\d)\\b|\\b${MONTH} ${NTH}(?:,? (\\d{4})\\b)?|\\b${NTH} ${MONTH}(?: (\\d{4})\\b)?`, 'g');

/** Whether `text` has words of a time after `at`, by the days of `zone`: whether the model is asked about it. */
function mayLeave(text, { at, zone }) {
  const said = String(text || '');
  if (AHEAD.some((words) => words.test(said))) return true;
  // an hour, or a date with no year, is the nearest there is, which may be past
  const { y, m, d, h, min } = TodoTime.wall(at, zone), today = Date.UTC(y, m - 1, d);
  for (const [, h12, min12, half, h24, min24] of said.matchAll(HOUR)) {
    const hour = half ? (h12 % 12) + (/p/i.test(half) ? 12 : 0) : Number(h24);
    const to = (hour * 60 + Number(min12 || min24 || 0) - h * 60 - min + 1440) % 1440;
    if (hour < 24 && to > 0 && to < 720) return true;
  }
  for (const [, year, month, day, name1, day1, year1, day2, name2, year2] of said.matchAll(DATE)) {
    const on = (inYear) => Date.UTC(inYear, year ? month - 1 : MONTHS.indexOf(name1 || name2), Number(day || day1 || day2));
    const named = Number(year || year1 || year2);
    const date = named ? on(named) : [y - 1, y, y + 1].map(on).sort((a, b) => Math.abs(a - today) - Math.abs(b - today))[0];
    if (date > today && !(month > 12 || day > 31)) return true;
  }
  return false;
}

// ---- what is asked
/** What the model is asked about the end of an answer that came `at` a moment in a time `zone`; `settled`: the to-dos that the user added or closed in that chat before. */
function question(text, came, settled = []) {
  const { now, days, tomorrow } = TodoTime.calendar(came);
  return [
    "You read the end of an agent's answer to a person, to tell whether it leaves the person something to do or to check at a later time, so that they can be reminded of it.",
    `It came on ${now}. The days after that:`,
    `${days}.`,
    '<answer>',
    text.replace(/<\/?answer>/gi, ''),
    '</answer>',
    'If it asks or advises the person to do or check something themselves at a later time that it names, reply with one line of JSON and nothing else:',
    '- a length of time ("check again in a day", "after 24 hours"): {"todo":"Check whether the errors are gone","in":"1 day"}',
    '- a day, an hour or both ("on Friday", "after 6 PM"): {"todo":"Merge PR 12","on":"' + tomorrow + '","at":"18:00"}, leaving out "on" or "at" where it names none.',
    '"todo" says what to do once that time comes, in at most 12 words: it starts with a verb, has the names and numbers that the answer has, is clear to somebody who hasn\'t read the answer, and leaves out the time.',
    TodoTime.NAMED + ' Of several things, take the one that comes first.',
    'Reply NONE if the agent does it itself, or says that it is scheduled or that a reminder or to-do for it is there; if it is for somebody else to do; if the time only says when something happened, happens by itself or how long it takes; if it is only a limit on what is to be done now ("tell me within 10 minutes"); or if it names no time, or only "later", "soon" or "today".',
    ...(settled.length ? ['They have these on their list already, or turned them down. Reply NONE where it is one of them again:', ...settled.map((one) => `- ${one}`)] : []),
  ].join('\n') + '\n';
}

// ---- what the answer says
/** What to do, as the model said it: one line, without the marks that an answer may put around it; '' where that is none. */
function wordsOf(todo) {
  const line = (typeof todo === 'string' ? todo : '').replace(/\s+/g, ' ').replace(/^[\s*_]+|[\s*_.…,;:]+$/g, ''), [, quoted] = /^"([^"]*)"$/.exec(line) || [];
  const words = quoted === undefined ? line : quoted;
  return words.length <= LONGEST && /[\p{L}\p{N}]/u.test(words) ? words : '';
}
/** The day of a moment as a to-do says it, "on Fri, Jan 1": with its hour where the answer named one, and with its year where that is far off. */
function onDay(due, hasHour, { at, zone }) {
  const format = (options) => new Intl.DateTimeFormat('en-US', { timeZone: TodoTime.zoneOf(zone), ...options }).format(due).replace(/\s/g, ' ');
  const day = format({ weekday: 'short', month: 'short', day: 'numeric', ...(due - at > 300 * DAY && { year: 'numeric' }) });
  return `on ${day}${hasHour ? ` at ${format({ hour: 'numeric', minute: '2-digit' }).replace(':00', '')}` : ''}`;
}

/**
 * What the model's answer makes of the offer: `{ offer }` or `{ none }`, why there is none, in a few words. An offer is
 * `{ text, said, in }` or `{ text, said, due }`: the to-do as it would be typed, the piece of it that says when, and the
 * length of time that this names, from the click on, or the moment. One of `settled` isn't offered again.
 */
function answered(reply, came, settled = []) {
  const { none, said, due } = TodoTime.timeSaid(reply, came, 'it leaves nothing for later');
  if (none) return { none };
  const words = wordsOf(said.todo), length = said.in && !said.at ? TodoTime.bare(said.in) : '';
  if (!words) return { none: TodoTime.NOT_READ };
  if (settled.some((one) => `${one}, `.toLowerCase().startsWith(`${words}, `.toLowerCase()))) return { none: 'it was added or closed before' };
  const when = length ? `in ${length}` : onDay(due, !!said.at, came), there = TodoTime.find(words, when);   // there, though they should be without it
  return { offer: { text: there ? words : `${words}, ${when}`, said: [there ? words.slice(...there) : when], ...(length ? { in: length } : { due }) } };
}

/** The alert of a to-do that was offered, once it is put on the list `at` a moment in a time `zone`. */
function alertOf({ said, in: length, due }, { at, zone }) {
  return { due: length ? TodoTime.momentSaid({ in: length }, { at, zone }) : due, said };
}

// ---- the rule, as the Rules tab opens it
const RULE = `${RULE_SCHEME}:/todo-offer-rule.md`, SETTING = 'agents.todoOffers.enabled';
/** What that document says: when the model is asked, the question as it is asked, and what Agentic Works makes of the answer. */
function ruleDoc() {
  const indent = (q) => q.trim().split('\n').map((l) => '    ' + l).join('\n');
  return '# To-dos offered under an answer\n\n'
    + 'Where the last answer of a turn tells you to do or check something at a later time, Agentic Works offers a to-do for it under the answer. One click puts it at the top of the AI Agents side bar, with its alert set.\n\n'
    + `Code first looks for words of a time to come, such as "in a day", "tomorrow" or "Friday", in the last ${END.toLocaleString('en-US')} characters of the answer, its blocks of code left out. `
    + "Only where there are some is a small model asked, on the chat's own account, with this question:\n\n"
    + indent(question("<the end of the tab's answer>", { at: Date.UTC(2026, 11, 31, 22, 4), zone: 'UTC' })) + '\n\n'
    + '- The offer goes with your next message, or with its ×.\n'
    + '- One that you added or closed is not offered again in that tab, until the window is loaded again: the question names the last ten of them.\n'
    + '- A length of time, such as "in 1 day", counts from your click.\n\n'
    + `The switch is in the Rules tab of the AI Agents side bar. "Offers a to-do under an answer" switches this off (${SETTING}): no answer is read for it. `
    + 'So does "Alerts for to-dos that say when", as an offer comes with its alert.\n';
}

module.exports = { endOf, mayLeave, question, answered, alertOf, ruleDoc, RULE, SETTING };
