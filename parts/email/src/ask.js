'use strict';
// Ask (design note 320, after note 224): what a thread tab sends to the Agents part's perch.openItemChat, and the line
// to show when the chat did not open in this window. The Agents part finds the thread's one chat and shows it, or makes
// it with its box empty and the sentence naming the thread kept for its first message; this file only words the
// thread. A message's Ask sends the same, with a line naming the message for the chat's box (messageLine). A row of the
// side bar sends it too, with no tab open (rowSpec).
const { dayClock } = require('./time');
const { fromHim, cleanSubject } = require('./rules');
const COMMAND = 'perch.openItemChat';

/** A tab name of at most `max` characters: cut at a word and ended with an ellipsis; a short text is unchanged. */
function shortName(text, max = 24) {
  const s = String(text == null ? '' : text).trim();
  if (s.length <= max) return s;
  let cut = s.slice(0, max - 1);
  // mid-word: back to the last space, unless the text is one long word
  if (s[max - 1] !== ' ' && cut.includes(' ')) cut = cut.slice(0, cut.lastIndexOf(' '));
  return cut.trimEnd() + '…';
}

const addressOf = (r) => String((r && r.emailAddress && r.emailAddress.address) || '').toLowerCase();
const nameOf = (r) => String((r && r.emailAddress && (r.emailAddress.name || r.emailAddress.address)) || '').replace(/\s+/g, ' ').trim();

/** The people on a thread, newest message first, each once, his own addresses (`mine`, lowercase) left out. */
function people(messages, mine) {
  const seen = new Set(), out = [];
  for (const m of [...messages].reverse()) {
    for (const r of [m.from, ...(m.toRecipients || []), ...(m.ccRecipients || [])]) {
      const name = nameOf(r), key = addressOf(r) || name.toLowerCase();
      if (!name || seen.has(key) || mine.has(addressOf(r))) continue;
      seen.add(key); out.push(name);
    }
  }
  return out;
}

/** What opens a thread's chat. `id`: the conversation's; `who` is on it; `message`: an email of it, in words, or ''. */
const specOf = ({ id, subject, who, message, tldr }) => Object.assign({
  key: `email:${id}`,   // as Microsoft gives the id: case-sensitive, so not lower-cased
  name: shortName(subject),
  tooltip: [subject, who].filter(Boolean).join('\n'),
  about: `This chat is about the email thread ${subject} (conversation id ${id}${message}).`,
}, tldr ? { tldr } : null);

/**
 * The spec for a thread's chat.
 * @param thread  { conversationId, subject, messages }, as the tab has read it (messages oldest first)
 * @param o       { mine: a Set of his own addresses, lowercase; hide: the subject's hiding, the short form (default
 *                none); tldr: the thread's TL;DR made ahead (note 630), which Ask draws at the end of the chat; none,
 *                no key }
 */
function threadSpec(thread, { mine = new Set(), hide = (t) => t, tldr = null } = {}) {
  const subject = hide(String(thread.subject == null ? '' : thread.subject));
  const messages = thread.messages || [];
  const newest = messages[messages.length - 1];
  return specOf({ id: thread.conversationId, subject, who: people(messages, mine).join(', '), message: newest ? `, newest message id ${newest.id}` : '', tldr });
}

/**
 * The same chat from a row of the side bar, whose thread hasn't been read (note 224, "From a row of a side bar").
 * @param row  what the row shows, its words hidden already: { id: the conversation's, emailId: the row's email's, subject,
 *             name: who the email is from, or to }
 * @param o    { tldr: as threadSpec's }
 */
const rowSpec = ({ id, emailId, subject, name }, { tldr = null } = {}) =>
  specOf({ id, subject: cleanSubject(subject), who: name, message: `, message id ${emailId}`, tldr });

/**
 * A message's Ask: the line naming the message, for the chat's box, ending in a space for the question. Its sender
 * ("my" for his own, "the" for none known), and its time as the tab shows it: today's at its time, another day's
 * "of" its date. The id is left out: Microsoft's are long, and the line is seen in the box.
 * @param message  the Graph message
 * @param o        { mine: whether it is his own, now: a Date or ms for "today" }
 */
function messageLine(message, { mine = false, now = Date.now() } = {}) {
  const name = nameOf(message.from);
  const whose = mine ? 'my' : name ? `${name}'s` : 'the';
  const iso = message.receivedDateTime || message.sentDateTime;
  const time = Number.isFinite(Date.parse(iso)) ? dayClock(iso, now) : '';
  const when = !time ? '' : time.includes(',') ? ` of ${time}` : ` at ${time}`;
  return `About ${whose} email${when}: `;
}

/** Whether the Agents part can open a chat: its command is there. */
async function canOpen(vscode) {
  try { return (await vscode.commands.getCommands(true)).includes(COMMAND); } catch (_) { return false; }
}

/** perch.openItemChat's answer, a failure as 'none'. */
async function run(vscode, spec) {
  let r;
  try { r = await vscode.commands.executeCommand(COMMAND, spec); } catch (_) { r = null; }
  return r && typeof r === 'object' ? r : { result: 'none' };
}

/** The line to show when the chat did not open in this window, else null. */
function noteOf(r) {
  const where = typeof r.window === 'string' && r.window ? `the ${r.window} window` : 'another window';
  if (r.result === 'elsewhere') return `Its chat is open in ${where}.`;
  if (r.result === 'pending') return `Its chat is being opened in ${where}.`;
  if (r.result === 'none') return "Couldn't open its chat; see the Agents output.";
  return null;
}

/** Opens the chat; returns the line to show under the footer when it did not open here, else null. */
async function open(vscode, spec) { return noteOf(await run(vscode, spec)); }

/**
 * A message's Ask: opens the chat with `spec.fill` for its box. { filled: true } when the line went in; else { filled:
 * false, note }, `note` as open's (null when the chat opened here but took no line: an Agents part from before `fill`).
 */
async function ask(vscode, spec) {
  const r = await run(vscode, spec);
  return r.filled === true ? { filled: true, note: null } : { filled: false, note: noteOf(r) };
}

/**
 * What a TL;DR's run reads of a thread: the emails after his newest, not his own, nor in junk or deleted.
 * Each adds `to`, the audience (audienceOf); the one with `reasonId` has `reason: true`: the one that put the row there,
 * which a verdict judges.
 * @param messages  oldest first, as threadOf gives them; mine: a Set of his addresses, lowercase; hide: the text's hiding
 */
function tldrMessages(messages, mine, hide, reasonId = null) {
  const list = messages || [];
  let last = -1;
  list.forEach((m, i) => { if (fromHim(m, mine)) last = i; });
  return list.slice(last + 1).filter((m) => m.folder !== 'junk' && m.folder !== 'deleted').map((m) => Object.assign({
    from: nameOf(m.from), time: m.receivedDateTime,
    text: hide(String((m.uniqueBody && m.uniqueBody.content) || '')).trim() || '(no text)',
    to: audienceOf(m, mine),
  }, reasonId !== null && m.id === reasonId ? { reason: true } : {}));
}

const lowerAddress = (r) => String((r && r.emailAddress && r.emailAddress.address) || '').trim().toLowerCase();

/**
 * How an email reached him: 'to you alone' (his address the only one in To, none in CC), 'to you and N others' (in To;
 * N the other distinct addresses in To and CC, his own left out), 'you on CC' (in CC, not To), else '' (BCC, a list).
 * @param m the email; mine: a Set of his addresses, lowercase
 */
function audienceOf(m, mine) {
  const to = ((m && m.toRecipients) || []).map(lowerAddress);
  const cc = ((m && m.ccRecipients) || []).map(lowerAddress);
  if (to.some((a) => mine.has(a))) {
    const others = new Set(to.concat(cc).filter((a) => a && !mine.has(a)));
    return others.size === 0 ? 'to you alone' : `to you and ${others.size} other${others.size === 1 ? '' : 's'}`;
  }
  return cc.some((a) => mine.has(a)) ? 'you on CC' : '';
}

module.exports = { tldrMessages, audienceOf, shortName, threadSpec, rowSpec, messageLine, canOpen, open, ask, COMMAND };
