'use strict';
// A tab's topic: a few words, shown on the line at the foot of the transcript while the tab works, so a long run says
// what it is about: the piece of work its agent is on. Haiku names it from the user's messages, each read with the
// agent's last answer before it; this is the pure part: which messages are worth a call, what Haiku is asked, and what
// of its answer is kept. A company file's topic rule and a tab's own (its agent writes it, skills/agentic-works-topic)
// go with the question, and either can let the topic run longer.

const path = require('path');

const MIN_WORDS = 6;          // shorter messages are replies and nudges ("yes", "choose B"): asked about the answer they reply to
const MAX_MESSAGE = 1500;     // the start of a message says what it is about; the rest only costs
const MAX_ANSWER = 1500, ANSWER_HEAD = 1000, ANSWER_TAIL = 500;   // the answer before a message: its start, and its end, where it asks
const MAX_GIST = 120;         // an answer, as the output channel says it
const WORDS = 4;              // asked for 2 to 4 by default; a little more is still a topic, a sentence is not
const OVER = 2;               // the words an answer may run past what was asked for
const MAX_LENGTH = 40;        // characters, at 4 words; 10 more for each word a rule allows past them
const MIN_LIMIT = 2, MAX_LIMIT = 12;   // the word limits a rule may set
const MAX_RULE = 500;         // a tab's rule: its first 500 characters (the company file's is refused past them)
const TYPED = 80;             // a topic the user types: up to 80 characters, on one line

function words(text) { return String(text || '').split(/\s+/).filter(Boolean).length; }

/**
 * A topic as the user typed it, where it shows or in VS Code's box from the tab's menu: its spaces made single, on one
 * line, up to 80 characters, cut after its last whole word within them (a topic Haiku named under a rule of many words
 * may be longer); '' (nothing typed) clears it. The page runs this too (webview.js), as the host does.
 */
function typed(text) {
  const t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  if (t.length <= TYPED) return t;
  const at = t.lastIndexOf(' ', TYPED);   // the space after the last whole word, the 81st character at the latest
  return (at > 0 ? t.slice(0, at) : t.slice(0, TYPED)).trim();
}

/** A short message that isn't a slash command (/compact): a reply, which says what it is about with the answer before it. */
function isReply(text) {
  const t = String(text || '').trim(), n = words(t);
  return n > 0 && n < MIN_WORDS && !t.startsWith('/');
}

/** The agent's answer as a question gives it: whole up to 1,500 characters, else its first 1,000 and last 500. */
function clip(answer) {
  const t = String(answer == null ? '' : answer).trim();
  return t.length <= MAX_ANSWER ? t : t.slice(0, ANSWER_HEAD) + '\n…\n' + t.slice(-ANSWER_TAIL);
}

/** Whether a message is asked about: one of six words or more; a reply once there is an answer before it (`answer`). */
function worthAsking(text, answer) { return words(text) >= MIN_WORDS || (isReply(text) && !!clip(answer)); }

/** A word limit a rule sets: a whole number from 2 to 12; else 0, none. */
function limitOf(n) { return Number.isInteger(n) && n >= MIN_LIMIT && n <= MAX_LIMIT ? n : 0; }

/** The most words a topic is asked for: the tab's rule's limit, else the company's, else 4. */
function limit(rules) {
  const r = rules || {};
  return limitOf(r.tab && r.tab.words) || limitOf(r.company && r.company.words) || WORDS;
}

// After a question with a topic: what is SAME and what is a new topic, made up, so none is any tab's (Sean, 2026-12-22;
// asked with them, Haiku told new work from a follow-up more often on the tabs' own messages, note 101)
const EXAMPLES = 'For example, with the topic "login page bug": "did you run the tests on it?" is SAME; "hello" is SAME; '
  + '"also, the signup form loses its fields on reload" is "signup form fields"; '
  + '"we got 2 security alerts on the repo, can we fix them first" is "security alerts fix"; '
  + '"continue", replying to an answer about upgrading the parser for those alerts, is "parser security upgrade"; '
  + 'a handoff note for another branch is a topic for that branch\'s work.';
// a topic that names no work, as one named for a greeting did ("friendly greeting"), is no reason for SAME
const NO_WORK = 'A current topic that names no particular piece of work (a greeting, say, or next steps in general) counts as none';

/**
 * What Haiku is asked (Sean, 2026-12-22: a topic names the one piece of work the agent is on, and a message about
 * another, even a related one or one to do first, names a new one): the current topic, or that there is none yet; the
 * agent's last answer before the message (`answer`, clipped), when there is one; the message's first 1,500 characters;
 * and the question. With no topic yet, one is asked for. A short reply goes on with the work of the answer before it,
 * so it is asked whether that work is the topic's. Then the company's rule and the tab's (`rules`: { company, tab },
 * each { rule, words } or none), the later winning where they disagree.
 */
function prompt(current, message, rules, answer) {
  const r = rules || {};
  const said = [['The company\'s rule for topics: ', r.company], ['This chat\'s rule for topics: ', r.tab]]
    .filter(([, x]) => x && typeof x.rule === 'string' && x.rule.trim()).map(([head, x]) => head + x.rule.trim());
  const before = clip(answer);
  const read = before ? ', read with the answer before it,' : '';
  const form = `of 2 to ${limit(r)} words, lower case, no trailing punctuation`;
  let ask;
  if (!current) {
    ask = `Reply with a topic ${form}, naming the piece of work the message${read} is about, or exactly SAME if it is only a greeting. Reply with nothing else.`;
  } else if (before && isReply(message)) {
    ask = 'The user\'s new message is a short reply: unless it asks for something else itself, it goes on with the work the answer before it is about. '
      + `If that is the piece of work the current topic names, or the message is only a greeting, reply exactly SAME. Otherwise reply with a new topic ${form}, naming that work. `
      + NO_WORK + '. Reply with nothing else.\n' + EXAMPLES;
  } else {
    ask = `If the message${read} is about the piece of work the current topic names (a follow-up, a correction, a go-ahead, or a question or remark about it) or is only a greeting, reply exactly SAME. `
      + `If it is about another piece of work, even one of the same kind (another pull request, another branch's handoff, another bug), a related one or one to do first, reply with a new topic ${form}, naming it. `
      + NO_WORK + ': reply with a topic naming the work the message is about. Reply with nothing else.\n' + EXAMPLES;
  }
  return 'You keep a short topic for a chat between a user and a coding agent: a few words that name the one piece of work the agent is on (a pull request, a branch, a bug, a feature, a ticket, a mail, a question).\n'
    + (current ? `Current topic: ${current}\n` : 'The chat has no topic yet.\n')
    + (before ? 'The agent\'s last answer, before the user\'s new message:\n' + `<answer>\n${before}\n</answer>\n` : '')
    + 'The user\'s new message:\n'
    + `<message>\n${String(message || '').slice(0, MAX_MESSAGE)}\n</message>\n`
    + ask
    + (said.length ? '\n' + said.join('\n') + '\nWhere a rule disagrees with what comes before it, the later one wins. Either way, reply with SAME or the topic alone.' : '');
}

/** An answer as the output channel says it: on one line, its first 120 characters. */
function gist(answer) {
  const t = String(answer == null ? '' : answer).replace(/\s+/g, ' ').trim();
  return t.length > MAX_GIST ? t.slice(0, MAX_GIST) + '…' : t;
}

/**
 * The front matter a rule file starts with, a byte-order mark before it or not: `head` (the mark and the first `---`
 * line), `lines` (what is between, each with its end), `close` (the last `---` line) and `length`, of all of it. null
 * with none, or one that isn't closed.
 */
function frontMatter(text) {
  const m = /^(\ufeff?---\r?\n)[\s\S]*?(?:\r?\n)?---(?:\r?\n|$)/.exec(text);
  if (!m) return null;
  const at = m[0].lastIndexOf('---');
  return { head: m[1], lines: m[0].slice(m[1].length, at).match(/[^\n]*\n|[^\n]+$/g) || [], close: m[0].slice(at), length: m[0].length };
}
const isOffLine = (line) => line.startsWith('off:');
const saysOff = (line) => isOffLine(line) && /^off:[ \t]*true[ \t]*\r?\n?$/i.test(line);   // the key as written, `true` in any case

/**
 * A tab's rule, from its file: the text, its first 500 characters, and a word limit from front matter (`words: 8`
 * between `---` lines, as a skill's head is written). `off`: its front matter says `off: true` (note 613), and only
 * then there. null when it holds neither text nor limit.
 */
function readRule(text) {
  const t = String(text == null ? '' : text), f = frontMatter(t);
  const w = f && /^words:[ \t]*(\S*)[ \t]*$/m.exec(f.lines.join('').replace(/\r\n/g, '\n'));
  const n = w && /^\d+$/.test(w[1]) ? limitOf(Number(w[1])) : 0;
  const rule = (f ? t.slice(f.length) : t).replace(/\r\n/g, '\n').trim().slice(0, MAX_RULE).trim();
  if (!rule && !n) return null;
  return { rule, words: n, ...(f && f.lines.some(saysOff) ? { off: true } : {}) };
}

/**
 * The file's text with its rule switched off, or on: `off: true` as the front matter's last line, or no `off:` line in
 * it, the front matter made where there is none and gone when nothing is left in it. The rest is as it was; a text that
 * is so already, too.
 */
function setOff(text, off) {
  const t = String(text == null ? '' : text), f = frontMatter(t);
  const lines = f ? f.lines : [], said = lines.filter(isOffLine);
  if (!!off === said.some(saysOff) && (!off || said.length === 1)) return t;   // of two such lines, one is left
  const eol = (/\r?\n/.exec(t) || ['\n'])[0], bom = t.startsWith('\ufeff') ? '\ufeff' : '';
  if (!f) return `${bom}---${eol}off: true${eol}---${eol}` + t.slice(bom.length);
  const left = lines.filter((l) => !isOffLine(l));
  // before a last line the closing `---` runs on from (`words: 8---`), which stays as it is
  const runOn = left.length && !left[left.length - 1].endsWith('\n') ? 1 : 0;
  if (off) left.splice(left.length - runOn, 0, 'off: true' + eol);
  else if (!left.some((l) => l.trim())) return bom + t.slice(f.length);
  return f.head + left.join('') + f.close + t.slice(f.length);
}

/** Agentic Works' own rule, as a document of the extension's own scheme: read-only, opened from the Rules tab. */
const RULE_SCHEME = 'agentic-works';
const DEFAULT_RULE = RULE_SCHEME + ':/topic-rule.md';
/** The setting that switches topics off (Sean, 2026-12-12). */
const SETTING = 'agents.topic.enabled';
/** What that document says: the questions as they are asked with no other rule, and how the others are added to them. */
function defaultRule() {
  const indent = (q) => q.split('\n').map((l) => '    ' + l).join('\n');
  const answer = '<the agent\'s last answer>';
  // the message's stand-in is of six words or more, as a message asked about with this question is
  const question = indent(prompt('<the tab\'s topic>', `<the user's message, of ${MIN_WORDS} words or more>`, null, answer));
  const reply = indent(prompt('<the tab\'s topic>', '<the user\'s reply>', null, answer));
  const none = indent(prompt('', '<the user\'s message>', null, answer));
  return '# Agentic Works\' topic rule\n\n'
    + `A tab's topic, the few words on its working line, names the piece of work its agent is on. A small model is asked for it at each message of ${MIN_WORDS} words or more, `
    + `with the agent's last answer before it (its first ${ANSWER_HEAD.toLocaleString('en-US')} and last ${ANSWER_TAIL} characters when it is longer), with this question:\n\n`
    + question + '\n\n'
    + 'A shorter message, once the agent has answered, is a reply ("ok", "do B"), which goes on with what the answer is about. '
    + 'It is asked about with this question; a slash command is not asked about:\n\n'
    + reply + '\n\n'
    + 'A tab with no topic yet is asked for one, with this question:\n\n'
    + none + '\n\n'
    + 'The company\'s rule (topic in its company file) and the tab\'s own (tell the tab how to pick its topics) are added after any of these questions, the tab\'s last; where they disagree, the later one wins. '
    + `Either may let a topic have up to ${MAX_LIMIT} words.\n\n`
    + `The switches are in the Rules tab of the AI Agents side bar. "Names each tab's work" switches topics off (${SETTING}). `
    + "A rule in words that is switched off isn't added: the company's with a setting (agents.topic.companyRule), the tab's own with `off: true` in its file's front matter.\n";
}

const RULE_ID = /^[A-Za-z0-9_-]+$/;
/** The folder the tabs' rules are kept in, Agentic Works' own. */
function ruleDir(home = require('os').homedir()) { return path.join(home, '.config', 'agentic-works', 'topic-rules'); }
/** Where a tab's rule is kept: one file a tab, by its id, in ruleDir; '' for an id that is not one. */
function ruleFile(id, home = require('os').homedir()) {
  return typeof id === 'string' && RULE_ID.test(id) ? path.join(ruleDir(home), id + '.md') : '';
}
/** The tab a file in ruleDir is the rule of, by its name; '' for any other file (an editor's copy, say). */
function ruleId(name) {
  const m = /^(.+)\.md$/.exec(String(name || ''));
  return m && RULE_ID.test(m[1]) ? m[1] : '';
}

// a label before the topic, as Haiku may answer, echoing its prompt's "reply with a new topic": "New topic: tab icons",
// "**New topic:** tab icons", "Topic: tab icons", "New Topic - tab icons"; or setting NEW against the SAME it is
// asked for: "NEW: tab icons"
const LABEL = /^[*_\s]*(?:new(?:\s+topic)?|topic)\s*[*_]*\s*(?::|[-–—]\s)\s*[*_]*\s*/i;
// the label's words with nothing after them, which are no topic
const LABEL_ALONE = /^(?:new(?:\s+topic)?|topic)$/i;
// the answer that keeps the topic, in any case, with any marks around it
const SAME = /^[^a-z0-9]*same[^a-z0-9]*$/i;

/** A topic without a label before it: one kept before labels were taken off is shown, and asked about, without it. */
function unlabel(topic) { return String(topic == null ? '' : topic).replace(LABEL, '').trim(); }

/** A topic without the marks an answer may put around it: quotes and bold or italic marks, and at its end punctuation. */
function unmarked(text) { return text.replace(/^["'`*_\s]+/, '').replace(/[.,;:!?…\s"'`*_]+$/, '').trim(); }

/**
 * A topic kept with a tab, as it comes back: without a label before it, and '' for one that is no topic, as an earlier
 * version kept from an answer of the label alone ("NEW") or with SAME behind it ("NEW: SAME"), each as an answer's
 * reading takes it. Any other is as it was kept, a typed one's own marks and all.
 */
function kept(topic) {
  const t = unlabel(topic);
  return SAME.test(t) || LABEL_ALONE.test(unmarked(t)) ? '' : t;
}

// the last line of an answer, set apart from the rest by a blank line, or by a line that ends as a sentence or a label does
const LAST_LINE = /(?:\n[ \t]*\n|[.!?:…][ \t"'`*_]*\n)\s*([^\n]*\S[^\n]*)\s*$/;

/** A topic or reply as its bare words: lower case, its punctuation and runs of space made single spaces, trimmed. */
function plain(text) { return String(text == null ? '' : text).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }

/**
 * Haiku's answer: { same: true } to keep the topic, { topic } for a new one, or null for an answer that is not a topic
 * (empty, a label alone, or a sentence rather than a few words), which keeps the topic too. Haiku sometimes explains
 * itself first and gives its answer on a line of its own at the end: that last line, when it reads as an answer; else
 * the whole, as a topic broken over two lines is one topic. `asked`: the most words the question asked for (limit).
 * `reply`: on a reply turn, the user's reply (empty otherwise); a topic that is only the reply parroted back, rather
 * than SAME, is thrown away (null, the topic stays) — a short "yes"/"do B" names nothing, the answer before it does.
 */
function parse(answer, asked = WORDS, reply = '') {
  const text = String(answer == null ? '' : answer), last = LAST_LINE.exec(text);
  const most = { words: asked + OVER, length: MAX_LENGTH + 10 * Math.max(0, asked - WORDS) };
  const got = (last && oneAnswer(last[1], most)) || oneAnswer(text, most);
  if (got && got.topic && reply && plain(got.topic) === plain(reply)) return null;
  return got;
}

function oneAnswer(answer, most) {
  const text = unlabel(answer.replace(/\s+/g, ' ').trim().replace(/^["'`*_\s]+|["'`*_\s]+$/g, ''));   // the label off first: "Topic: SAME" is SAME
  if (SAME.test(text)) return { same: true };
  const topic = unmarked(text);
  if (!topic || !/[a-z0-9]/i.test(topic) || LABEL_ALONE.test(topic) || words(topic) > most.words || topic.length > most.length) return null;
  return { topic };
}

// Codex's small models, by the word in their names that says so (gpt-6-luna, a -mini, a -nano): its catalog gives no prices
const SMALL = /(^|[-_. ])(luna|mini|nano)($|[-_. ])/i;

/** The model a Codex tab names its topic with: the first small one its catalog lists (newest first), else ''. */
function smallModel(catalog) {
  const m = (catalog && Array.isArray(catalog.models) ? catalog.models : []).find((x) => x && SMALL.test(String(x.value || '')));
  return m ? m.value : '';
}

// Claude Code's words in print mode (as of 2.1.119) when the backend won't serve the model it asked for: a 404 from the API
// or a gateway ("There's an issue with the selected model (…). … Run --model to pick a different model", or "The model …
// is not available on your … deployment. Try --model to switch to …"), and Bedrock's errors about the model id, which it
// ends the same way; and a LiteLLM gateway's own: a 400 for a name it doesn't route, a 401 for a model the key may not use
const NO_MODEL = /(?:--|\/)model to (?:pick a different model|switch to)|invalid model name|not allowed to access model/i;
const MODEL_LINE = 300;   // characters of that line kept, for the output channel

/** The line of a failed run's output that says its model isn't served there, cut to 300 characters; '' for none. */
function modelMissing(text) {
  const line = String(text == null ? '' : text).split('\n').find((l) => NO_MODEL.test(l));
  return line ? line.trim().slice(0, MODEL_LINE) : '';
}

// Codex's words when its backend won't serve the model asked for (note 631). Codex 0.159.0 has no wording of its own:
// `codex exec` prints the server's error as it came, after "ERROR:". The ChatGPT backend's: "The '<model>' model is not
// supported when using Codex with a ChatGPT account."; the OpenAI API's: "The model `<model>` does not exist or you do not
// have access to it." (code "model_not_found")
const CODEX_NO_MODEL = /model is not supported when using Codex|model `[^`\n]*` does not exist or you do not have access|"model_not_found"/i;

/** The line of a failed `codex exec`'s output that says its model isn't served there, cut to 300 characters; '' for none. */
function codexModelMissing(text) {
  const line = String(text == null ? '' : text).split('\n').find((l) => CODEX_NO_MODEL.test(l));
  return line ? line.trim().slice(0, MODEL_LINE) : '';
}

module.exports = { words, isReply, worthAsking, prompt, gist, parse, unlabel, kept, typed, smallModel, modelMissing, codexModelMissing, limit, limitOf, readRule, setOff, ruleDir, ruleFile, ruleId, defaultRule, RULE_SCHEME, DEFAULT_RULE, SETTING, MIN_WORDS, MAX_MESSAGE, MAX_RULE, TYPED };
