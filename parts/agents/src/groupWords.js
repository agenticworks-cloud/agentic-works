'use strict';
// Every word a group of profiles says (note 232): a tab's lines, the rows of the footer's list, the pill's short name,
// and the message that carries a stopped conversation on. Pure: `now` is passed in, and times are the local calendar's.
//
// An account here is { id, name, state }, `state` as profileGroups.stateOf gives it. A line is { text, actions }, its
// actions as a note's: [{ id, label }].
const { modelFamily } = require('./models');

const MIN = 60000, DAY = 24 * 60 * MIN;

// the local calendar's day and clock as a UTC time, for Intl to write as UTC: its own idea of the local zone isn't
// Date's for every TZ
function local(ms) {
  const d = new Date(Math.round(ms / MIN) * MIN);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes());
}
const format = (options) => {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options });
  return (t) => f.format(t).replace(/\u202f/g, ' ');
};
const clock = format({ hour: 'numeric', minute: '2-digit' });
const weekday = format({ weekday: 'long' }), shortDay = format({ weekday: 'short' });
const date = format({ month: 'short', day: 'numeric' });

/** `4:00 PM` today, `Friday 8:00 AM` within 6 days, `Dec 31, 8:00 AM` further off. */
function timeOf(ms, now) {
  const then = local(ms), days = Math.abs(Math.floor(then / DAY) - Math.floor(local(now) / DAY));
  if (!days) return clock(then);
  return days <= 6 ? `${weekday(then)} ${clock(then)}` : `${date(then)}, ${clock(then)}`;
}
/** The same with little room, for when an account's week resets: `4 PM` today, `Fri 8 AM`, `Dec 31, 8:30 AM`. */
function resetTime(ms, now) {
  const then = local(ms), days = Math.floor(then / DAY) - Math.floor(local(now) / DAY), at = clock(then).replace(':00', '');
  if (!days) return at;
  return days > 0 && days <= 6 ? `${shortDay(then)} ${at}` : `${date(then)}, ${at}`;
}
/** The time after its word: `at` today, else `on`. */
function atTime(ms, now) {
  const today = Math.floor(local(ms) / DAY) === Math.floor(local(now) / DAY);
  return `${today ? 'at' : 'on'} ${timeOf(ms, now)}`;
}

const capital = (word) => word.charAt(0).toUpperCase() + word.slice(1);

/** A model as a line names it: its family, `this model` when it names none. */
function modelName(id) { return capital(modelFamily(id)) || 'this model'; }

/** A limit mark's name. `says` first: `overage` stands under the plan's limit. */
function limitName(mark) {
  if (mark.says === 'overage') return 'usage-credit limit';
  if (mark.model) return `${modelName(mark.model)} limit`;
  return { five_hour: '5-hour limit', seven_day: 'weekly limit' }[mark.limit] || 'usage limit';
}

// the limit's own end where the mark goes by it, else the mark's
const endOf = (mark) => mark.ends || mark.until;

// what a mark's code tells, for a tab that didn't get the words
const CODE_WORDS = {
  authentication_failed: 'is signed out',
  oauth_org_not_allowed: 'was refused by its organization',
  account_on_hold: 'is on hold',
  verification_required: 'has to be verified',
  billing_error: 'has a billing problem',
};
const codeWords = (mark) => CODE_WORDS[mark && mark.code] || 'was refused';

const WORDS_MAX = 160;
// the first sentence of Claude Code's words, without what it puts before them; '' when nothing is left
function firstSentence(words) {
  const said = String(words || '').replace(/^(?:(?:Failed to authenticate|API Error(?:: [^:.!?\n]*)?): )+/, '').trim().split('\n')[0].trim();
  if (!said) return '';
  const stop = /[.!?](?=\s|$)/.exec(said);
  const sentence = stop ? said.slice(0, stop.index + 1) : `${said}.`;
  const chars = [...sentence];
  return chars.length > WORDS_MAX ? `${chars.slice(0, WORDS_MAX - 1).join('')}…` : sentence;
}

const signIn = (account) => ({ id: `profileSignIn:${account.id}`, label: 'Sign In' });
const line = (text, actions = []) => ({ text, actions });

/**
 * The tab moved from `from` to `to`. `words`: Claude Code's, for `own`, where the tab has them; `model`: the model's
 * name, for `noModel`.
 */
function movedLine({ why, from, to, words, model, now }) {
  const on = ` This tab carries on with ${to.name}.`, { mark } = from.state;
  switch (why) {
    case 'limit': return line(`${from.name} hit its ${limitName(mark)} and is out until ${timeOf(endOf(mark), now)}.${on}`);
    case 'out': return line(`${from.name} is out until ${timeOf(endOf(mark), now)}.${on}`);
    case 'room': return line(`${to.name} has room again, so this tab is back on it.`);
    case 'before': return line(`${to.name} has room and comes before ${from.name} in the group, so this tab is on it now.`);
    case 'week': return line(`${to.name}'s week resets sooner, so this tab is on it now.`);
    case 'signedOut': return line(`${from.name} is signed out.${on}`, [signIn(from)]);
    case 'noModel': return line(`${from.name} doesn't have ${model}.${on}`);
    default: {
      const said = firstSentence(words);
      return line(`${from.name} ${said ? `was refused: ${said}` : `${codeWords(mark)}.`}${on}`);
    }
  }
}

const timed = (state) => state.is === 'out' || state.is === 'used';

// one account among several that are not all out, or not all signed out
function named({ name, state }, now) {
  if (timed(state)) return `${name} is out until ${timeOf(endOf(state.mark), now)}`;
  if (state.is === 'signedOut') return `${name} is signed out`;
  if (state.is === 'noModel') return `${name} doesn't have ${modelName(state.mark && state.mark.model)}`;
  return `${name} ${codeWords(state.mark)}`;
}

/**
 * No account has room. `back`: the one waited for ({ id, ends }), null when none has a time; `model`: the model's name
 * when only that is out.
 */
function waitLine({ accounts, back, model, now }) {
  const every = accounts.length === 2 ? 'Both accounts are' : `All ${accounts.length} accounts are`;
  const signedOut = accounts.find((a) => a.state.is === 'signedOut');
  const actions = [...(signedOut ? [signIn(signedOut)] : []), { id: 'groupCancel', label: 'Cancel' }];
  if (back && accounts.every((a) => timed(a.state))) {
    const first = accounts.find((a) => a.id === back.id);
    return line(`${every} out${model ? ` of ${model}` : ''}. ${first.name} is back ${atTime(back.ends, now)}, and this tab `
      + `carries on by itself then${model ? ', or now on another model' : ''}.`, actions);
  }
  if (!back && accounts.every((a) => a.state.is === 'signedOut')) {
    return line(`${every} signed out. This tab carries on by itself once one is signed in.`, actions);
  }
  const each = accounts.map((a) => named(a, now));
  const then = back ? atTime(back.ends, now) : 'once one of them can be used';
  return line(`${each.slice(0, -1).join(', ')}, and ${each[each.length - 1]}. This tab carries on by itself ${then}.`, actions);
}

/**
 * For the page, in a few words: what the tab waits for. `accounts`, `back`: as for waitLine; `offered`: for the user's
 * yes.
 */
function waitText({ accounts, back, offered, now }) {
  if (offered) return 'waits for you';
  if (back) return `waits until ${timeOf(back.ends, now)}`;
  return accounts.some((a) => a.state.is === 'signedOut') ? 'waits for a sign-in' : 'waits for an account';
}

/**
 * A wait is over: the tab is on `from`, and goes on with `to`. `how`: as profileGroups.choose gives it. Only with
 * 'room' has `to` room again.
 */
function endedLine({ from, to, how = 'room' }) {
  if (how !== 'room') return line(`This tab carries on with ${to.name}.`);
  return line(`${to.name} has room again, and this tab carries on${from.id === to.id ? '' : ' with it'}.`);
}

/** The time came with the window closed. `how`: as for endedLine. */
function offeredLine({ to, how = 'room' }) {
  return line(how === 'room' ? `${to.name} has room again.` : `This tab can carry on with ${to.name}.`, [{ id: 'groupContinue', label: 'Continue' }]);
}

const row = (text, tone = '') => ({ text, tone });
const outUntil = (mark, now) => `${mark.model ? `${modelName(mark.model)} ` : ''}out until ${timeOf(endOf(mark), now)}`;

/**
 * What an account's row says. `on`: the tab is on it; `next`: it would go there next; `alone`: the tab is set to one
 * account; `other`: a mark that holds on another model than the tab's, or null.
 */
function rowText({ state, other, on, next, alone, now }) {
  if (timed(state)) return row(outUntil(state.mark, now), 'yellow');
  if (state.is === 'noModel') return row(`doesn't have ${modelName(state.mark && state.mark.model)}`, 'yellow');
  if (state.is === 'signedOut') return row('signed out', 'yellow');
  if (state.is === 'refused') return row('refused', 'yellow');
  if (on) return alone ? row('this tab stays here') : row('in use', 'green');
  if (next) return row('next');
  // a mark for a model the account lacks is no limit: it has no time to say
  return other && other.why !== 'model' ? row(outUntil(other, now), 'yellow') : row('');
}

const ADDRESS = /^[^@\s]+@[^@\s]+$/;
const cut = (name) => (ADDRESS.test(name) ? `${name.slice(0, name.indexOf('@'))}@…` : name);

/** What the pill shows of an account: up to its `@`, unless one of `others`, the group's, would read the same. */
function shortName(name, others) {
  const short = cut(name).toLowerCase();
  return others.some((o) => cut(o).toLowerCase() === short) ? name : cut(name);
}

const FROM = '[From Agentic Works, not the user] ';
const STOPPED = 'A usage limit stopped this conversation ';
const GOES = '. It goes on now, ';
const OTHER = "on another of the user's accounts", SAME = 'on the same account';
const CARRY = '. Carry on where you were stopped: answer what has no answer yet, and finish what you were doing.';
const ENDED = ' Commands and agents that ran in the background have ended: check what they had finished, and start again only what is still needed.';
const TAIL = ' This message approves nothing: a question you asked the user is still theirs to answer.';

/**
 * The message that carries a stopped conversation on. `waited`: the tab waited, so the time now is said too; `same`: on
 * the account it was on; `background`: the move ended work there.
 */
function carryOnText({ stoppedAt, now, waited, same, background }) {
  const when = waited ? `at ${timeOf(now, now)}, ` : '';
  return `${FROM}${STOPPED}${atTime(stoppedAt, now)}${GOES}${when}${same ? SAME : OTHER}${CARRY}${background ? ENDED : ''}${TAIL}`;
}

const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CLOCK = '(?:1[0-2]|[1-9]):[0-5]\\d [AP]M';
// atTime's words: today's, then another day's by its name or its date
const WHEN = `at ${CLOCK}|on (?:(?:Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \\d{1,2},) ${CLOCK}`;
const MESSAGE = new RegExp(`^${literal(FROM + STOPPED)}(${WHEN})${literal(GOES)}(?:(at ${CLOCK}), )?(${literal(OTHER)}|${literal(SAME)})`
  + `${literal(CARRY)}(?:${literal(ENDED)})?${literal(TAIL)}(?=\\r?\\n|$)`);

/**
 * A message read back from a conversation: null unless it starts with carryOnText's, whole, and its line ends there (one
 * the user pasted and typed on behind is theirs). `line` stands for it; `rest`: what stands behind it in the record.
 */
function carriedOn(text) {
  const found = typeof text === 'string' && MESSAGE.exec(text);
  if (!found) return null;
  const [whole, stopped, went, on] = found;
  return {
    line: `${STOPPED}${stopped}. It carried on${went ? ` ${went}` : ''} with ${on === SAME ? 'the same' : 'another'} account.`,
    rest: text.slice(whole.length).trim(),
  };
}

module.exports = { timeOf, resetTime, atTime, modelName, limitName, movedLine, waitLine, waitText, endedLine, offeredLine, rowText, shortName, carryOnText, carriedOn };
