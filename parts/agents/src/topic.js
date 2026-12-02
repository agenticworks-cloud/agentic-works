'use strict';
// A tab's topic: a few words, shown on the line at the foot of the transcript while the tab works, so a long run says
// what it is about. Haiku names it from the user's messages; this is the pure part: which messages are worth a call,
// what Haiku is asked, and what of its answer is kept.

const MIN_WORDS = 6;          // shorter messages are answers and nudges ("yes", "choose B"): the topic stays, nothing is asked
const MAX_MESSAGE = 1500;     // the start of a message says what it is about; the rest only costs
const MAX_WORDS = 6;          // asked for 2 to 4; a little more is still a topic, a sentence is not
const MAX_LENGTH = 40;

function words(text) { return String(text || '').split(/\s+/).filter(Boolean).length; }

function worthAsking(text) { return words(text) >= MIN_WORDS; }

/** What Haiku is asked: the current topic, or none, and the message's first 1,500 characters. */
function prompt(current, message) {
  return 'You keep a short topic for a chat between a user and a coding agent.\n'
    + `Current topic: ${current || 'none'}\n`
    + 'The user\'s new message:\n'
    + `<message>\n${String(message || '').slice(0, MAX_MESSAGE)}\n</message>\n`
    + 'If the message continues the current topic, reply exactly SAME. Otherwise reply with a new topic of 2 to 4 words, '
    + 'lower case, no trailing punctuation. Reply with nothing else.';
}

// a label before the topic, as Haiku may answer, echoing its prompt's "reply with a new topic": "New topic: tab icons",
// "**New topic:** tab icons", "Topic: tab icons", "New Topic - tab icons"
const LABEL = /^[*_\s]*(?:new\s+)?topic\s*[*_]*\s*(?::|[-–—]\s)\s*[*_]*\s*/i;

/** A topic without a label before it: one kept before labels were taken off is shown, and asked about, without it. */
function unlabel(topic) { return String(topic == null ? '' : topic).replace(LABEL, '').trim(); }

// the last line of an answer, set apart from the rest by a blank line, or by a line that ends as a sentence or a label does
const LAST_LINE = /(?:\n[ \t]*\n|[.!?:…][ \t"'`*_]*\n)\s*([^\n]*\S[^\n]*)\s*$/;

/**
 * Haiku's answer: { same: true } to keep the topic, { topic } for a new one, or null for an answer that is not a topic
 * (empty, a label alone, or a sentence rather than a few words), which keeps the topic too. Haiku sometimes explains
 * itself first and gives its answer on a line of its own at the end: that last line, when it reads as an answer; else
 * the whole, as a topic broken over two lines is one topic.
 */
function parse(answer) {
  const text = String(answer == null ? '' : answer), last = LAST_LINE.exec(text);
  return (last && oneAnswer(last[1])) || oneAnswer(text);
}

function oneAnswer(answer) {
  const text = unlabel(answer.replace(/\s+/g, ' ').trim().replace(/^["'`*_\s]+|["'`*_\s]+$/g, ''));   // the label off first: "Topic: SAME" is SAME
  if (/^[^a-z0-9]*same[^a-z0-9]*$/i.test(text)) return { same: true };
  const topic = text.replace(/^["'`*_\s]+/, '').replace(/[.,;:!?…\s"'`*_]+$/, '').trim();
  if (!topic || !/[a-z0-9]/i.test(topic) || /^(?:new\s+)?topic$/i.test(topic) || words(topic) > MAX_WORDS || topic.length > MAX_LENGTH) return null;
  return { topic };
}

// Codex's small models, by the word in their names that says so (gpt-6-luna, a -mini, a -nano): its catalog gives no prices
const SMALL = /(^|[-_. ])(luna|mini|nano)($|[-_. ])/i;

/** The model a Codex tab names its topic with: the first small one its catalog lists (newest first), else ''. */
function smallModel(catalog) {
  const m = (catalog && Array.isArray(catalog.models) ? catalog.models : []).find((x) => x && SMALL.test(String(x.value || '')));
  return m ? m.value : '';
}

module.exports = { words, worthAsking, prompt, parse, unlabel, smallModel, MIN_WORDS, MAX_MESSAGE };
