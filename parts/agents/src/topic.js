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

/**
 * Haiku's answer: { same: true } to keep the topic, { topic } for a new one, or null for an answer that is not a topic
 * (empty, or a sentence rather than a few words), which keeps the topic too.
 */
function parse(answer) {
  const text = String(answer == null ? '' : answer).replace(/\s+/g, ' ').trim();
  if (/^[^a-z0-9]*same[^a-z0-9]*$/i.test(text)) return { same: true };
  const topic = text.replace(/^["'`*_\s]+|["'`*_\s]+$/g, '').replace(/[.,;:!?…\s"'`*_]+$/, '').trim();
  if (!topic || !/[a-z0-9]/i.test(topic) || words(topic) > MAX_WORDS || topic.length > MAX_LENGTH) return null;
  return { topic };
}

// Codex's small models, by the word in their names that says so (gpt-6-luna, a -mini, a -nano): its catalog gives no prices
const SMALL = /(^|[-_. ])(luna|mini|nano)($|[-_. ])/i;

/** The model a Codex tab names its topic with: the first small one its catalog lists (newest first), else ''. */
function smallModel(catalog) {
  const m = (catalog && Array.isArray(catalog.models) ? catalog.models : []).find((x) => x && SMALL.test(String(x.value || '')));
  return m ? m.value : '';
}

module.exports = { words, worthAsking, prompt, parse, smallModel, MIN_WORDS, MAX_MESSAGE };
