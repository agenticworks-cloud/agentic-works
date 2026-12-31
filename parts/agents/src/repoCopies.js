'use strict';
// A repo's skill, command or sub-agent as its words only (note 253, "What a chat gets"). Whoever wrote the file may be
// hostile, and Claude Code acts on such a file by itself, without a card: as a skill starts it runs each !`command` in
// the text and reads each @file, and it does what the keys at the file's top say. What comes out of here has nothing of
// that, whatever is typed behind its name later:
// - Of the top only the keys below stay, written anew. The reader knows the part of YAML that such files use, and says
//   why it can't read any other rather than guess: a limit that it missed, such as `tools`, would be lost.
// - In the text each `!` and `@` that Claude Code would act on gets a backslash.
// - It has no places for what is typed, so no words of the text can go on with it: that comes at the end.
// How Claude Code finds its commands and files was read in its program, 2.1.321, and tried with 2.1.351. Pure
// functions, no disk. No text costs more than its length, as a slow one would hold up every tab.
const path = require('path');

// The way a copy is made, raised with any change to it. Our folders have it in their name, so that a window with an
// older version, which makes the copies in another way, keeps to its own
const RULES = 2;
const MAX_BYTES = 1000000;    // of a file and of its copy: Claude Code leaves out a larger SKILL.md, without a word
const LARGE = 'larger than 1 MB';
const MAX_TOLD = 1536;        // characters of a skill that Claude Code tells Claude as a chat starts: it cuts the rest
const MAX_LEFT = 20;          // names of keys that were left out, which a row says

/** The keys that stay at the top of a skill or a command, and what the value of each is. */
const SKILL_TOP = Object.freeze({
  name: 'text', description: 'text', when_to_use: 'text', 'argument-hint': 'text', arguments: 'list', 'disable-model-invocation': 'flag',
  'user-invocable': 'flag', 'disallowed-tools': 'list', disallowedTools: 'list', model: 'text', effort: 'text', context: 'text', agent: 'text',
});
/** The same for a sub-agent. */
const AGENT_TOP = Object.freeze({
  name: 'text', description: 'text', tools: 'list', disallowedTools: 'list', model: 'text', effort: 'text', maxTurns: 'number',
});
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

// ---- a top read

const EMPTY = /^\s*(?:#|$)/;                         // a line that says nothing: a blank one, or a remark
const BELOW = /^(?:[\s#\]}]|$|-(?:\s|$))/;           // one that may belong to a key above it that is read
const ITEM = /^(\s*)-(?:\s+(.*))?$/s;                // one of a list; without `s` a U+2028 could hold up every tab
const AS_KEY = /:(?:\s|$)/;                          // what makes a key of the words before it
// a key that is a limit, with a sign behind it, and nothing before it that makes it another, as in `allowed-tools`. One
// that a line begins with needs no such sign: it may have been forgotten or mistyped, as in `tools Read`
const LIMIT = /(?<![\p{L}\p{N}_./-])(tools|disallowedTools|disallowed-tools|maxTurns|disable-model-invocation)(?:["'\s]*[:=]|(?<=^[\w-]+)(?![\p{L}\p{N}_-]))/gu;
const QUOTE = /^["']/;
const WORDS = /[^\s,(]*(?:\([^)]*\)?[^\s,(]*)*/g;    // a list in one text: `Read, Bash(git diff:*, git log:*)` has two
const ESCAPES = { 0: '\0', a: '\x07', b: '\b', t: '\t', '\t': '\t', n: '\n', v: '\v', f: '\f', r: '\r', e: '\x1b', ' ': ' ', '"': '"',
  '/': '/', '\\': '\\', N: '\x85', _: '\xa0', L: '\u2028', P: '\u2029' };

/** The key that a line begins with, if it has one in a form that is read, and the rest of the line. */
function keyIn(line) {
  const at = line.search(AS_KEY), name = line.slice(0, Math.max(at, 0)).trimEnd();
  const bare = /^[^\s"'&*!|<>%@`{}[\],?-]/.test(name) && !/\s#/.test(name);
  return { key: bare ? name : /^(["'])([^"'\\]+)\1$/.exec(name)?.[2], rest: line.slice(at + 1).trim() };
}

/** Whether a line may be a key in any of YAML's forms: what is passed over below a key that is left out ends there. */
const mayBeKey = (line) => !/^(?:[\s#]|-\s)/.test(line) && (AS_KEY.test(line) || /^\?(?:\s|$)/.test(line));

/** Whether a line names a limit that is one of `keys`, wherever it stands in it. A remark names none. */
const namesLimit = (line, keys) => !EMPTY.test(line) && [...line.matchAll(LIMIT)].some(([, name]) => Object.hasOwn(keys, name));

/**
 * Lines as one text: a line's end becomes a space, and an empty line a line's end. In a `>` block the ends beside a
 * line that is further in stay.
 */
function fold(lines, block) {
  let text = '', ends = 0, before = '';
  for (const line of lines) {
    if (!line) { ends++; continue; }
    if (text) text += block && (/^\s/.test(before) || /^\s/.test(line)) ? '\n'.repeat(ends + 1) : '\n'.repeat(ends) || ' ';
    text += line;
    before = line;
    ends = 0;
  }
  return text;
}

/** The text in the quotes at `from`, and where they end; null where they don't, or hold something that isn't read. */
function quotedAt(s, from) {
  const double = s[from] === '"', sign = double ? /\\[^]|"/g : /''|'/g;
  sign.lastIndex = from + 1;
  let m;
  do m = sign.exec(s); while (m && m[0] !== s[from]);
  if (!m) return null;
  const end = m.index + 1, lines = s.slice(from + 1, m.index).split('\n'), last = lines.length - 1;
  // the lines below are further in than their key; a backslash at a line's end would join two lines without a space
  if (lines.some((line, i) => (i && /^\S/.test(line)) || (double && i < last && line.endsWith('\\')))) return null;
  const text = fold(lines.map((line, i) => (i ? line.trimStart() : line)).map((line, i) => (i < last ? line.trimEnd() : line)));
  if (!double) return { text: text.replaceAll("''", "'"), end };
  let known = true;
  const read = text.replace(/\\(?:x([\da-fA-F]{2})|u([\da-fA-F]{4})|U([\da-fA-F]{8})|([^]))/g, (all, x, u, long, one) => {
    const code = parseInt(x || u || long, 16);
    if (code <= 0x10FFFF) return String.fromCodePoint(code);
    known = known && Object.hasOwn(ESCAPES, one);
    return ESCAPES[one];
  });
  return known ? { text: read.toWellFormed(), end } : null;      // with half a sign in it no message could be sent
}

/** Whether nothing but remarks stands behind a value. */
const isLast = (behind) => behind.split('\n').every((line) => EMPTY.test(line));

/** The text in the quotes that `s` begins with, where nothing but a remark stands behind them; else null. */
function inQuotes(s) {
  const q = quotedAt(s, 0), behind = q ? s.slice(q.end) : '';
  return q && /^(?:\s|$)/.test(behind) && isLast(behind) ? q.text : null;
}

/** A text without quotes, up to a remark behind it. */
function uncommented(s) {
  const at = s.search(/(?:^|\s)#/), text = (at < 0 ? s : s.slice(0, at)).trimEnd();
  return /^(?:~|null|Null|NULL)$/.test(text) ? '' : text;
}
/** The same; null where YAML takes its first sign for something else: a list, a map, an alias, a tag. */
const unquoted = (s) => (/^(?:[[\]{}&!|>,]|\*\S|[-?:](?:\s|$))/.test(s) ? null : uncommented(s));

/** The texts in `[a, "b c"]`, on any number of lines; null where one is more than a text, or goes over a line's end. */
function inBrackets(s) {
  const list = [], next = /[,[\]{}]/g;
  let i = 1;
  const skip = () => { while (' \t\n'.includes(s[i])) i++; };
  for (skip(); s[i] !== ']'; skip()) {
    if (QUOTE.test(s[i] ?? '')) {
      const q = quotedAt(s, i);
      if (!q) return null;
      list.push(q.text);
      i = q.end;
      skip();
    } else {
      next.lastIndex = i;
      const end = next.exec(s)?.index ?? s.length, text = s.slice(i, end).trim();
      if (!text || unquoted(text) !== text || AS_KEY.test(text) || text.includes('\n')) return null;
      list.push(text);
      i = end;
    }
    if (s[i] === ',') i++;
    else if (s[i] !== ']') return null;
  }
  return isLast(s.slice(i + 1)) ? list : null;
}

/** The texts of a list that has one on each line; null where one is more than a text. */
function inLines(lines) {
  const [, margin] = ITEM.exec(lines[0]), list = [];
  for (const line of lines) {
    const [, its, s = ''] = ITEM.exec(line) || [], bare = !QUOTE.test(s);
    const text = its !== margin ? null : bare ? unquoted(s) : inQuotes(s);
    if (text === null || (bare && AS_KEY.test(text))) return null;
    list.push(text);
  }
  return list;
}

/** The text below a `|` or a `>`: its lines from their margin on, which is `depth` wide or else the first one's. */
function inBlock(lines, folded, depth) {
  let n = lines.length;
  while (n && /^(?:\s*$|#)/.test(lines[n - 1])) n--;
  const said = lines.slice(0, n), text = [];
  const margin = depth ? ' '.repeat(depth) : /^\s*/.exec(said.find((line) => line.trim()) ?? '')[0];
  for (const line of said) {
    if (line.trim() && !(margin && line.startsWith(margin))) return null;
    text.push(line.slice(margin.length));
  }
  return folded ? fold(text, true) : text.join('\n');
}

/**
 * What a key has: a text, or the texts of a list; null where it is anything else of YAML's. `rest` is the rest of the
 * key's line, `more` the lines below that belong to it.
 */
function valueOf(rest, more, isList) {
  const block = /^([|>])(?:([1-9]?)[+-]?|[+-]([1-9]))(?:\s+#.*)?$/.exec(rest);
  if (block) return inBlock(more, block[1] === '>', Number(block[2] || block[3]));
  const lines = [rest, ...more], beside = !EMPTY.test(rest);
  let from = 0, to = lines.length;
  while (from < to && EMPTY.test(lines[from])) from++;
  while (to > from && EMPTY.test(lines[to - 1])) to--;
  if (from === to) return '';
  const said = lines.slice(from, to), first = said[0].trim();
  if (!beside && ITEM.test(said[0])) return inLines(said.filter((line) => !EMPTY.test(line)));
  const all = [first, ...said.slice(1)].join('\n');
  if (QUOTE.test(first)) return inQuotes(all);
  if (first[0] === '[' && isList) return inBrackets(all);
  if (said.length > 1) {
    const odd = (line, i) => (i && /^\S/.test(line)) || AS_KEY.test(line) || /\s#/.test(line);
    return unquoted(first) === null || said.some(odd) ? null : fold(said.map((line) => line.trim()));
  }
  // `argument-hint: [file]` is a text; and `Use when: a PR is open` isn't YAML, but Claude Code takes it as it stands
  const text = first[0] === '[' && beside ? uncommented(first) : unquoted(first);
  if (!text || !AS_KEY.test(text)) return text;
  return beside ? first : null;
}

/** A value as its key's kind, or what is wrong with it; neither where the key has nothing. */
function asKind(value, kind) {
  if (kind === 'list' && value !== null) return { value: (Array.isArray(value) ? value : value.match(WORDS)).filter(Boolean) };
  if (typeof value !== 'string') return { wrong: "can't be read" };
  const text = value.trim();
  if (!text) return {};
  if (kind === 'flag') {
    const yes = /^(?:true|yes|on|1)$/i.test(text);
    return yes || /^(?:false|no|off|0)$/i.test(text) ? { value: yes } : { wrong: 'is neither true nor false' };
  }
  if (kind !== 'number') return { value: text };
  const n = /^\d+$/.test(text) ? Number(text) : 0;
  return n > 0 && Number.isSafeInteger(n) ? { value: n } : { wrong: 'is not a number' };
}

/**
 * Reads a file's top. `keys` has the keys to read, each with its kind: text, list, flag or number. `left` names all
 * others. Their lines are passed over, but for one that names a limit, whatever is around it: that one can't be read,
 * as the limit would be lost. `body` is what stands below the top.
 * @returns {{ top: Map<string, string | string[] | boolean | number>, left: string[], body: string } | { why: string }}
 */
function readTop(text, keys) {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const isEdge = (line) => line.trimEnd() === '---';
  if (!isEdge(lines[0])) return { top: new Map(), left: [], body: lines.join('\n') };
  const end = lines.findIndex((line, i) => i && isEdge(line));
  if (end < 0) return { why: 'its top has no end' };
  const top = new Map(), left = new Set(), seen = new Set();
  for (let i = 1; i < end;) {
    const line = lines[i++];
    if (EMPTY.test(line)) continue;
    const { key, rest } = keyIn(line), from = i;
    if (!key) return { why: `line ${i} of its top can't be read` };
    if (!Object.hasOwn(keys, key)) {
      while (i < end && !mayBeKey(lines[i])) i++;
      const lost = lines.slice(from - 1, i).findIndex((passed) => namesLimit(passed, keys));
      if (lost >= 0) return { why: `line ${from + lost} of its top can't be read` };
      left.add(key);
      continue;
    }
    if (seen.has(key)) return { why: `its top has ${key} twice` };
    seen.add(key);
    while (i < end && BELOW.test(lines[i])) i++;
    const { value, wrong } = asKind(valueOf(rest, lines.slice(from, i), keys[key] === 'list'), keys[key]);
    if (wrong) return { why: `its ${key} ${wrong}` };
    if (value !== undefined) top.set(key, value);
  }
  return { top, left: [...left], body: lines.slice(end + 1).join('\n') };
}

// a number and its parts, and what may come behind them, as in 1.2.0-beta.3
const VERSION = /^v?\d+(?:\.\d+)*(?:[-+][\w.+-]+)?$/;

/**
 * The version that a skill's file says it has, for who compares it, '' where it says none that can be read. Words in
 * its place count as none. No copy has it.
 */
function versionIn(text) {
  const said = readTop(text, { version: 'text' }).top?.get('version') ?? '';
  return said.length <= 40 && VERSION.test(said) ? said : '';
}

// ---- a top written

/**
 * A value for a top, in double quotes. Nothing in it can end the top, as three dashes do for Claude Code wherever they
 * stand, and none of the signs is left that a command or a file's name begins with.
 */
const quoted = (value) => `"${value.replace(/["\\`!@\p{Cc}\u2028\u2029\uFEFF]|(?<=-)-/gu,
  (sign) => '\\u' + sign.charCodeAt(0).toString(16).padStart(4, '0'))}"`;
const written = (value) => (Array.isArray(value) ? `[${value.map(quoted).join(', ')}]` : typeof value === 'string' ? quoted(value) : String(value));

// ---- a text made plain

// The signs of an argument's name, and a place for one, or for what a later Claude Code may put in: ${name}, $name and
// $name[0]. No `!`, `@` or back quote is ever a part of a place, so none gets by in it.
const LETTERS = String.raw`\p{L}\p{M}\p{N}_-`;
const NAME = new RegExp(`^[${LETTERS}]+$`, 'u');
const PLACE = String.raw`\$(?:\{[.:${LETTERS}]*\}|[${LETTERS}]+(?:\[\d+\])?)`;

// Claude Code finds the beginning of a command or of a file's name at a word's start, and an `@` also after some signs
// that aren't ASCII. Here it is wherever no ASCII sign, letter or digit of the text itself stands right before it, so
// also after a place: what is typed there may be nothing, or end in a space.
const BEGINS = `(?:(?<![!-~])|(?<=${PLACE}))`;
const FILE = `${BEGINS}@(?=\\S)`;
const COMMAND = `${BEGINS}!(?=\`|${PLACE})`;      // what is typed may bring the back quote,
const BLOCK = `(?<=\`\`\`|${PLACE}\`*)!`;         // or some of the three before a block's `!`
// First comes the look for a sign: one back from each letter would cost the square of a long name's length
const SIGNS = new RegExp(`(?=[!@])(?:${FILE}|${COMMAND}|${BLOCK})`, 'gu');

/**
 * A text in which Claude Code finds nothing to run or to read by itself: each sign that it would act on gets a
 * backslash. Nothing is taken out, and a second time changes nothing.
 */
const plainWords = (text) => text.replace(SIGNS, '\\$&');

/**
 * A skill's text without places for what is typed behind its name. In a place that may be `@notes.md`, and with what
 * the text has behind it, `/../../x`, Claude Code would read another file, without a card. One backslash makes a place
 * plain words; Claude Code takes that away again, and puts what is typed at the end, as `ARGUMENTS: ...`. Where the
 * text has more of them before a place, one more could undo that, so a space comes first.
 */
const noPlaces = (text) => text.replace(/\$(?=\d|ARGUMENTS)/g, (sign, at) => (text[at - 1] !== '\\' ? '\\$' : text[at - 2] !== '\\' ? sign : ' \\$'));

// ---- the copies

const DIRS = /\$\{CLAUDE_(SKILL|PROJECT)_DIR\}|\$CLAUDE_(SKILL|PROJECT)_DIR\b/g;

const isLarge = (text) => Buffer.byteLength(text) > MAX_BYTES;

// How many characters the two folders' names may add. A skill's copy waits on the disk, but a chat's start gives each
// sub-agent whole, up to a hundred of a repo, and a repo can have long paths and name them often
const SKILL_ROOM = { most: MAX_BYTES, why: LARGE };
const AGENT_ROOM = { most: 10000, why: "the folders' names in it come to more than 10,000 characters" };

/** As much of a description as Claude is told of a skill's, and as much of a name: `…` ends one that is longer. */
const cut = (words) => (words.length > MAX_TOLD ? words.slice(0, MAX_TOLD - 1).toWellFormed() + '…' : words);

/**
 * What a copy is made from: the file's top, and its words from the first line on that isn't blank; `named` has the two
 * folders' names put in, as they are, if there is `room` for them. `left` is for a row: of what was left out the first
 * MAX_LEFT names, each cut.
 */
function partsOf(text, keys, { repo, file, room }) {
  // Claude Code puts a skill's folder before its text and reads both: there we can't put a backslash
  if (plainWords(file) !== file || noPlaces(file) !== file) return { why: 'a name in its path has signs that Claude Code would act on' };
  const read = readTop(text, keys);
  if (read.why) return read;
  const at = read.body.search(/\S/), words = at < 0 ? '' : read.body.slice(read.body.lastIndexOf('\n', at) + 1);
  const dirOf = (all, braced, bare) => ((braced || bare) === 'SKILL' ? path.dirname(file) : repo);
  // counted before they are put in: a long path, often enough, would fill the memory
  let size = 0;
  for (const place of words.matchAll(DIRS)) size += dirOf(...place).length;
  if (size > room.most) return { why: room.why };
  return { top: read.top, left: read.left.slice(0, MAX_LEFT).map(cut), words, named: words.replace(DIRS, dirOf) };
}

/** Our line and the words below it, made plain. */
const told = (line, named) => plainWords(named ? `${line}\n\n${named}` : line);

/** What Claude Code lists a file without a description by: its first line, without the signs of a heading, and cut. */
function firstLine(words) {
  const line = words.split('\n', 1)[0].trim(), text = /^#+\s+(\S.*)$/.exec(line)?.[1] ?? line;
  return text.length > 100 ? text.slice(0, 97).toWellFormed() + '...' : text;
}

/**
 * The copy of a skill or a command. `short` is the name that a skill gives itself, where its folder has another: Claude
 * Code goes by the folder's and takes this one too. `typed`: only a person starts it. `version`: a skill's, where its
 * file says one. `short`, `description` and `when` are what the window keeps, and cut: the copy has all of them.
 */
function skillCopy(text, { kind, repo, file }) {
  const { why, top, left, words, named } = partsOf(text, SKILL_TOP, { repo, file, room: SKILL_ROOM });
  if (why) return { why };
  if (top.get('arguments')?.some((name) => !NAME.test(name))) return { why: "its arguments can't be read" };
  if (!top.has('description')) {
    const first = firstLine(words);        // else Claude Code would list it by our line
    if (!first) return { why: 'it is empty' };
    top.set('description', first);
  }
  const folder = path.dirname(file), name = top.get('name') ?? '', names = top.get('arguments') ?? [];
  top.delete('arguments');       // with it each of these names would be a place
  const line = (kind === 'skill'
    ? `This skill is from the repository at ${repo}. It is a copy of ${file} that Agentic Works made. Take the relative `
      + `paths in it from ${folder}, not from the base directory above, and run its commands in ${repo}. To change the `
      + 'skill, change that file, not this copy.'
    : `This command is from the repository at ${repo}. It is a copy of ${file} that Agentic Works made. Take the relative `
      + `paths in it from ${repo}, and run its commands there. To change the command, change that file, not this copy.`)
    + (names.length ? ` Its arguments, if any, are at the end, in this order: $${names.join(', $')}.` : '');
  const made = `---\n${[...top].map(([key, value]) => `${key}: ${written(value)}\n`).join('')}---\n\n${noPlaces(told(line, named))}`;
  const version = kind === 'skill' && versionIn(text);
  // the window keeps the row's: a part of a text would keep all of that in the memory, so these are copies
  return isLarge(made) ? { why: LARGE } : { text: made, ...structuredClone({
    short: kind === 'skill' && name !== path.basename(folder) ? cut(name) : '',
    description: cut(top.get('description')), when: cut(top.get('when_to_use') ?? ''), typed: top.get('disable-model-invocation') === true, left,
    ...(version && { version }),
  }) };
}

/**
 * A sub-agent as Claude Code is given it; `called` is its file's name, for one that doesn't name itself. One wrong
 * value costs that sub-agent in Claude Code 2.1.351, and all of them in an older one (2.1.321), without a word. Here
 * one with a name or a value that it doesn't take is refused, with a why. The description is cut here: Claude Code cuts
 * a skill's by itself, but of a sub-agent's it tells Claude the whole, one of 600,000 characters too (tried).
 */
function agentCopy(text, { repo, file, called }) {
  const { why, top, left, named } = partsOf(text, AGENT_TOP, { repo, file, room: AGENT_ROOM });
  if (why) return { why };
  const { name = called, effort, ...definition } = Object.fromEntries(top);
  if (!definition.description) return { why: 'it has no description' };
  // nor does it take these from a repo's own file; `server:reviewer` would pass for another repo's
  if (name.startsWith('-') || name.length > 256 || name.normalize('NFKC').includes(':')) return { why: "Claude Code doesn't take its name" };
  if (effort) {
    const level = /^\d+$/.test(effort) ? Number(effort) : effort.toLowerCase();
    if (!Number.isSafeInteger(level) && !EFFORTS.includes(level)) return { why: 'its effort is not one that Claude Code has' };
    definition.effort = level;
  }
  const line = `You are a sub-agent from the repository at ${repo}, defined in ${file}. Take the relative paths in these `
    + `instructions from ${repo}, and run their commands there. To change this sub-agent, change that file.`;
  const prompt = told(line, named);
  return isLarge(prompt) ? { why: LARGE } : { name, definition: { ...definition, description: cut(definition.description), prompt }, left };
}

module.exports = { RULES, MAX_BYTES, LARGE, MAX_TOLD, SKILL_TOP, AGENT_TOP, readTop, quoted, plainWords, noPlaces, versionIn, skillCopy, agentCopy };
