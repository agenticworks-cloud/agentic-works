'use strict';
// A person's own rule for Needs you, in words (note 612): what matters to them in Teams and Email and what doesn't,
// which the small model that sorts it goes by, over the company's (needsYou in the company file). One file a person: any
// tab's agent writes it when told to (skills/agentic-works-needs-you), or they edit it, and each run reads it again. A
// line `<!-- off -->` before its rules switches it off (note 613).
// Here: where it is, what is read of it, that mark, the file made for one who has none, what a tab says when it changed
// as the tab worked, and Agentic Works' own rule as a document.

const fs = require('fs');
const os = require('os');
const path = require('path');
const ItemLines = require('./itemLines');
const { RULE_SCHEME } = require('./topic');

const MAX_RULE = 1000;   // characters of the file's rule that count (the company file's is refused past them)
const RULE_NAME = 'rule.md';

/** The folder the file is in, its own, so that a Codex tab can be let write there and nowhere else. */
function ruleDir(home = os.homedir()) { return path.join(home, '.config', 'agentic-works', 'needs-you'); }
function ruleFile(home = os.homedir()) { return path.join(ruleDir(home), RULE_NAME); }

/**
 * Where the file's text has its marks, each `<!-- off -->` that switches the rule off (note 613), as [from, to], its
 * line's end with it. A mark is alone on its line, before the rule: only blank space and other comments come before it.
 */
function marks(text) {
  const found = [];
  let at = 0;
  for (;;) {
    at += /^\s*/.exec(text.slice(at))[0].length;   // a byte-order mark is space too
    const comment = /^<!--([\s\S]*?)-->/.exec(text.slice(at));
    if (!comment) return found;   // the rule's first text, or the end
    const end = at + comment[0].length;
    if (/^[^\S\r\n]*off[^\S\r\n]*$/i.test(comment[1])) {
      // its line, looked at only now: a comment before it may be one very long line
      const from = Math.max(text.lastIndexOf('\n', at - 1), text.lastIndexOf('\r', at - 1)) + 1;
      const before = text.slice(from, at), [, after, eol] = /^([^\r\n]*)(\r\n|\r|\n)?/.exec(text.slice(end));
      if (!before.trim() && !after.trim()) {
        found.push([from + (before.startsWith('\ufeff') ? 1 : 0), end + after.length + (eol || '').length]);
      }
    }
    at = end;
  }
}

/**
 * The rule in the file's text: its lines, each trimmed, without the comments (`<!-- … -->`, over lines too; one that
 * isn't closed is text, so that nothing goes missing unseen), the blank ones and any control character but a tab. The
 * lines that fit in 1,000 characters count, from the first, each whole: half a line could say the opposite of it. So
 * `rule` is '' when the first is longer than that. `over`: there is more than that. `off`: it is marked off, and only
 * then there. Null when nothing is left.
 * @returns {{ rule: string, over: boolean, off?: true } | null}
 */
function readRule(text) {
  const t = String(text == null ? '' : text);
  const lines = t.replace(/<!--[\s\S]*?-->/g, '').replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return null;
  const first = (n) => lines.slice(0, n).join('\n');
  let n = 0;
  while (n < lines.length && first(n + 1).length <= MAX_RULE) n++;
  return { rule: first(n), over: n < lines.length, ...(marks(t).length ? { off: true } : {}) };
}

/**
 * The file's text with its rule switched off, or on: the mark's line put first, or each one taken out, and nothing else
 * changed. A text that is so already comes back as it is.
 */
function setOff(text, off) {
  const t = String(text == null ? '' : text), found = marks(t);
  if (!off) return found.reduceRight((left, [from, to]) => left.slice(0, from) + left.slice(to), t);
  if (found.length) return t;
  const bom = t.startsWith('\ufeff') ? 1 : 0, eol = (/\r\n|\r|\n/.exec(t) || ['\n'])[0];
  return t.slice(0, bom) + '<!-- off -->' + eol + t.slice(bom);
}

/** His rule as its file has it now (readRule); null with no file, or none in it; { error } when it can't be read. */
function ownRule(home) {
  try { return readRule(fs.readFileSync(ruleFile(home), 'utf8')); }
  catch (e) { return e && e.code === 'ENOENT' ? null : { error: String((e && e.message) || e) }; }
}
/** The lines of it that count, whether it is switched on or off; none, and on, when no line does. */
function linesNow(home) {
  const own = ownRule(home);
  return own && own.rule ? { rule: own.rule, off: !!own.off } : { rule: '', off: false };
}
/** What a run goes by: those lines while it is on, else ''. */
function ruleInUse(home) { const now = linesNow(home); return now.off ? '' : now.rule; }

const NEW_FILE = `<!--
What matters to you in Teams and Email, in your own words, one rule a line. For example:

  File shares from Kim matter to me.
  Lunch invites never matter to me.

A small model goes by them when it sorts Needs you: what you say matters stays, what you say doesn't leaves. They go
for messages from now on. Up to 1,000 characters; a comment like this one isn't read.
-->
`;

/** The file, made with that comment alone when there is none, he alone able to read it; its path. Throws when it can't be. */
function makeFile(home) {
  const file = ruleFile(home);
  fs.mkdirSync(ruleDir(home), { recursive: true, mode: 0o700 });
  try { fs.writeFileSync(file, NEW_FILE, { flag: 'wx', mode: 0o600 }); }
  catch (e) { if (e.code !== 'EEXIST') throw e; }
  return file;
}

/** What a click on his row opens: that file, at its last line while it holds no rule, where one is written. Throws as makeFile. */
function toOpen(home) {
  const file = makeFile(home), text = fs.readFileSync(file, 'utf8');
  return readRule(text) ? file : `${file}#L${text.split('\n').length}`;
}

/**
 * What a tab says under its answer when his rule isn't, as its work ends, what it was as that began (`was` and `now`,
 * of linesNow): the lines that came and those that went, whole, so that none hides among the others, and that it was
 * switched off or on. '' when they are the same lines, switched as they were.
 */
function changeNote(was, now) {
  const a = was.rule.split('\n').filter(Boolean), b = now.rule.split('\n').filter(Boolean);
  const say = (head, lines) => (lines.length ? ` ${head}: ${lines.map((l) => `"${l}"`).join(' ')}` : '');
  const what = say('New', b.filter((l) => !a.includes(l))) + say('Gone', a.filter((l) => !b.includes(l)));
  const rule = 'Your rule for Needs you ';
  if (!what) return was.off === now.off ? '' : `${rule}was switched ${now.off ? 'off' : 'on'} while this tab worked.`;
  let switched = '';
  if (now.off) switched = was.rule && !was.off ? ' It was switched off too.' : ' It is switched off.';
  else if (was.off && now.rule) switched = ' It was switched on too.';
  return `${rule}changed while this tab worked.${what}${switched}`;
}

/** The settings that switch the model off, or its verdict alone (notes 630 and 610). */
const TLDR_SETTING = 'agents.needsYouTldr.enabled', FILTER_SETTING = 'agents.needsYouFilter.enabled';
/** What the Rules tab calls the second of them. */
const FILTER_NAME = 'What asks nothing leaves Needs you';

/** Agentic Works' own rule, as a document of the extension's own scheme, as the topic's is: read-only, from the Rules tab. */
const DEFAULT_RULE = RULE_SCHEME + ':/needs-you-rule.md';
/** What it says: what a run is asked, as the code asks it, with both rules in their places, and what becomes of its answer. */
function defaultRule() {
  const time = '2026-01-02T03:04';   // any time: the messages' own are said as <when>
  const asked = ItemLines.prompt({
    name: "<the chat's name>", me: '<your name>', unit: 'message', kind: 'oneOnOne',
    last: { time, text: '<your own last message, if theirs came after one>' },
    messages: [{ from: '<who wrote it>', time, text: '<an earlier message>' },
      { from: '<who wrote it>', time, text: '<the message that put it in Needs you>', reason: true }],
  }, '…', { judge: true, rules: { company: "<the company's rule>", own: '<your own rule>' } }).split(time.replace('T', ' ')).join('<when>');
  return "# Agentic Works' rule for Needs you\n\n"
    + 'Code decides what comes into Needs you: in Teams, a one-to-one message, and one in a group chat or a channel that @mentions or quotes you '
    + '(with mentions only off, any new message of a group chat); in Email, an email from a person with your address in To, and one that a rule you made with Needs me lets in. '
    + "No rule in words adds to that. Jira's and Confluence's Needs you goes by code alone.\n\n"
    + 'A small model then reads the newest messages, writes the TL;DR, and judges the message that put them in Needs you. '
    + "This is all it is asked, here for a one-to-one Teams chat, with the company's rule and yours in their places "
    + '(with neither, the lines from "Go by these rules too" up to "The name and the messages" aren\'t there, nor is that line\'s last sentence):\n\n'
    + asked.split('\n').map((l) => '    ' + l).join('\n') + '\n\n'
    + 'What becomes of its verdict:\n\n'
    + '- Only a sure no takes a row out of Needs you. Its message stays in the chat, the channel or the Inbox. With a yes, an unsure or no verdict the row stays.\n'
    + '- In Teams, a question mark keeps a row whatever the verdict, and so does an earlier message that still waits for you. '
    + 'A one-to-one goes at once only for a plain thanks or ok, and else once you have read it, as any row does on an unsure. '
    + 'A no by your own rule goes past all of that at once: the row is then again what it was for before, if anything. '
    + "One by the company's rule goes past none of it.\n"
    + "- In Email, each email of a thread is judged by itself: one that goes is as if it hadn't come, so an earlier one that may need you keeps the row. "
    + 'An email that a rule you made with Needs me let in never goes.\n\n'
    + "To say what matters to you, tell any tab, or click your own line in the Rules tab of the AI Agents side bar. The company's rule is needsYou in its company file.\n\n"
    + `The switches are in that tab too, those of the code's rules among them. "A TL;DR on each row" switches the model off (${TLDR_SETTING}), `
    + `and "${FILTER_NAME}" its verdict alone (${FILTER_SETTING}). `
    + "A rule in words that is switched off isn't there: yours with `<!-- off -->` as the first line of its file, the company's with a setting (agents.needsYouTldr.companyRule).\n";
}

module.exports = {
  MAX_RULE, RULE_NAME, ruleDir, ruleFile, readRule, setOff, ownRule, linesNow, ruleInUse, makeFile, toOpen, changeNote,
  TLDR_SETTING, FILTER_SETTING, FILTER_NAME, DEFAULT_RULE, defaultRule,
};
