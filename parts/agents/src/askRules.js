'use strict';
// The user's ask rules (`permissions.ask` in Claude Code's settings, such as `Bash(git push:*)`) that a question about a
// command says nothing of (note 710, "An ask rule on a part of a command"). When such a rule catches one part of
// `npm test && git push`, Claude Code asks, but tells a host only that a part of the command needs a yes, and an ask
// rule's question is a person's to answer, never a switch's. So the rules' own words are looked for in the command, as
// Claude Code looks for them in a command that it can't take apart. A rule found there that wasn't at work costs a card.

const os = require('os');

const ROOM = 1_000_000;   // so many characters are read of a command for a rule, a value's again each time that it is: one that takes more isn't read
const DEEP = 100;   // so deep may choices stand in each other

// what a shell keeps together: `"a b"`, `'a b'`, `a\ b`, `${B:-a b}`; and a `( )` that has none in it
const KEPT = '"(?:[^"\\\\]|\\\\[^])*"|\'[^\']*\'|\\\\[^]|\\$\\{[^{}]*\\}', INNER = '\\([^()]*\\)';
// what gives a variable its values: `B=main` and `B+=in`, `B=(dev main)`, `for b in dev main`. Each only looks ahead at the
// value, so that another one in there is found too
const GIVES = [
  `(?<!\\w)(?<name>\\w+)(?<more>\\+?)=(?=(?<value>(?:${KEPT}|[^\\s;&|()<>\`])*))`,
  `(?<!\\w)(?<name>\\w+)(?<more>\\+?)=(?<list>\\()(?=(?<value>(?:${KEPT}|${INNER}|[^)])*))`,
  `(?<!\\w)for\\s+(?<name>\\w+)\\s+in(?=(?<value>[ \\t](?:${KEPT}|${INNER}|[^;\\n])*))`,
].map((form) => new RegExp(form, 'g'));
// what a text is read by: the start of `${B}` or `${B:-main}`, `$B`, the `$'` of `$'main'`, a line's end that goes on in
// the next, blanks, plain text, or else one character
const READ = /\$\{(\w+|[@*])(:?[-=+])?|\$([\d@*]|\w+)|\$["']|\\\n|\s+|[^\\"'\s$}]+|[^]/g;
const APART = new Set(' ;&|()<>`{},:=');   // what parts the words of a value: a list's are parted by blanks, or as the command says (`IFS=,`, `{dev,main}`, `${pair%%:*}`)
// a backslash as a shell takes it, or as what parts two folders of a Windows path (`"C:\Git\git.exe" push`); a line that
// goes on in the next, or a comment's, which never does
const SLASH = [['/']], LINE = [[' ']];

// steps that are no character: any text, or none; any up to where a word starts, which for a program is after its folder
// too; a word's end; the `.exe` that a program may have where a rule hasn't, which may be left out
const ANY = {}, START = {}, END = {}, EXE = [{}, '.', 'eE', 'xX', 'eE'];
const STARTS_AFTER = ' ;&|()`/', ENDS_BEFORE = ' ;&|)<>`';   // a word does, one of these characters

/**
 * The ask rules that hold in Claude Code now, as they are written, or null when it hasn't said within `wait` ms. An
 * older one has no list of its rules, but says its settings, all of them put together.
 */
async function askRules(query, wait = 2000) {
  const listed = async () => (await query.listPermissionRules()).state.rules.filter((r) => r.behavior === 'ask' && !r.notInEffect).map((r) => r.rule);
  const set = async () => ((await query.getSettings()).effective.permissions || {}).ask || [];
  let timer;
  // an answer that came in time is read first, when this window was held up past the wait's end
  const late = new Promise((r) => { timer = setTimeout(() => setImmediate(r, null), wait); });
  const rules = await Promise.race([listed().catch(set).catch(() => null), late]);
  clearTimeout(timer);
  return rules;
}

/**
 * `text` as a shell reads its words, with all that may stand where it uses a variable: a list of strings and choices, or
 * null when it or the values come to more than ROOM. A choice is an array of such lists. Any stretch of one of them may
 * stand there, from a word's start in it to a word's end, or nothing. Each variable is one choice, of all its values, and
 * they may have the variable itself in them (`B=$B-x`).
 *
 * A variable may have any value that the command gives it, wherever it does: a setting may be for one case, one round of
 * a loop or one command alone (`B=main; B=dev ./x; …`), or stand in a function that runs later. It may be empty, and
 * what looks like one may be none (`awk '{print $1}'`). A stretch of a value will do, as it may be a list (`for b in dev
 * main`, `L="dev main"`). `$HOME` may always be the home folder, and `$1` or `$@` any stretch of the command itself,
 * which a function or `set --` may be handed.
 */
function partsOf(text) {
  if (text.length > ROOM) return null;
  const variables = new Map(), parts = [], any = [parts];   // the one choice of all that `$1`, `$2` … may be, so that it's read once for them all
  const valuesOf = (name) => {
    if (!variables.has(name)) variables.set(name, [[`$${name}`], ...(/^[1-9@*]/.test(name) ? [[any]] : [])]);
    return variables.get(name);
  };
  const listOf = (t) => {
    const open = [{ list: [] }];   // `t` itself, then each `${B:-…` in it that hasn't ended yet
    const close = (end) => {
      const { list, name, start, sign } = open.pop(), values = valuesOf(name);
      if (sign) values.push(list);   // its default is a value of it, too
      open.at(-1).list.push([[start, ...list, end], [values]]);   // as it's written, or its value
    };
    for (const [found, braced, sign, bare] of t.matchAll(READ)) {
      const { list } = open.at(-1);
      if (braced) open.push({ list: [], name: braced, start: found, sign });
      else if (bare) list.push(valuesOf(bare));
      else if (found === '}' && open.length > 1) close(found);
      else if (found === '\\') list.push(SLASH);
      else if (found === '\\\n') list.push(LINE);
      else if (!/^\$?["']$/.test(found)) list.push(found.trim() ? found : ' ');
    }
    while (open.length > 1) close('');
    return open[0].list;
  };
  valuesOf('HOME').push(listOf(os.homedir()));
  let room = ROOM;
  const seen = text.replace(/(?<=\s)(["'])(\w+)(\1?)(\+?)=/g, '$2$4=$1$3');   // `export "B=main"` and `export "B"=main` are `export B="main"`
  for (const form of GIVES) for (const { groups: { name, more, list, value } } of seen.matchAll(form)) {
    if ((room -= value.length) < 0) return null;
    const values = valuesOf(name), its = listOf(value);
    values.push(more ? [values, list ? ' ' : '', ...its] : its);   // `B+=in` puts it right behind, `L+=(main)` as a word of its own
  }
  for (const part of listOf(text)) parts.push(part);
  return parts;
}

/**
 * The steps through a command that a Bash rule with this text catches: the characters of the text's pieces, which its
 * stars part. The first piece starts where a word does, a later one anywhere behind the one before it. A piece ends where
 * a word does if the text has a blank there, or ends too.
 */
function stepsOf(text) {
  // `/**/` is any number of folders, none too: `src/**/dist` is about src/dist as well
  const plain = text.replace(/:\*$/, '').replace(/\/(?:\*\*\/)+/g, '/*').replace(/\\|\$?['"]/g, '').replace(/\s+/g, ' ').trim();
  return plain.split('*').flatMap((piece, i, { length }) => {
    const words = piece.trimEnd(), ends = i === length - 1 || piece.endsWith(' ');
    return words ? [i ? ANY : START, ...[...words].flatMap((c) => (c === ' ' ? [...EXE, c] : c)), ...(ends ? [...EXE, END] : [])] : [];
  });
}

/** Which of `steps` may be the next after the character `c`, when the one at `at` was the next before it. */
function nextSteps(steps, at, c) {
  const step = steps[at];
  if (step === undefined) return [at];
  if (step === ANY) return [at, ...nextSteps(steps, at + 1, c)];
  if (step === START) return STARTS_AFTER.includes(c) ? [at, at + 1] : [at];
  if (step === END) return ENDS_BEFORE.includes(c) ? nextSteps(steps, at + 1, c) : [];
  if (step === EXE[0]) return [...nextSteps(steps, at + 1, c), ...nextSteps(steps, at + EXE.length, c)];
  if (step.includes(c)) return [at + 1];
  return c === ' ' && steps[at - 1] === ' ' ? [at] : [];   // several blanks are one
}

/**
 * Whether one of the texts that `parts` stand for holds `steps`, in their order, or may, as they come to more than is read.
 * They are all read at once: a state is all the steps that may be the next in one of them, and which state a choice leads
 * to from another is found once, for wherever it stands. As a choice may have itself in it, that is done again until none
 * leads any further.
 */
function mayHold(parts, steps) {
  const states = new Map();
  let room = ROOM, work = ROOM, round = 0, grown, end;
  const stateOf = (places) => {
    if ((work -= places.length) < 0) room = -1;   // to make a state takes its time as well, by its places
    const all = [...new Set(places)].sort((a, b) => a - b), key = all.join();
    // with it, the state after each character and choice, when a choice was last read from here, and the state of both this one's steps and another's
    if (!states.has(key)) states.set(key, { places: all, next: new Map(), round: new Map(), both: new Map() });
    return states.get(key);
  };
  const both = (a, b) => {
    if (!a.both.has(b)) a.both.set(b, stateOf([...a.places, ...b.places]));
    return a.both.get(b);
  };
  /** The state after `from` and any stretch of `list`, from a word's start in it to a word's end, or nothing. */
  const read = (from, list, deep) => {
    let at = from, after = from;
    for (const part of list) for (const c of typeof part === 'string' ? part : [part]) {
      if (--room < 0 || deep > DEEP) { room = -1; return from; }
      if (APART.has(c)) after = both(after, at);
      if (typeof c === 'string') {
        if (!at.next.has(c)) at.next.set(c, stateOf(at.places.flatMap((place) => nextSteps(steps, place, c))));
      } else if (at.round.get(c) !== round) {
        at.round.set(c, round);
        if (!at.next.has(c)) at.next.set(c, at);
        for (const one of c) {
          room--;   // an empty value takes its time as well
          const next = both(at.next.get(c), read(at, one, deep + 1));
          if (next !== at.next.get(c)) { at.next.set(c, next); grown = true; }
        }
      }
      at = at.next.get(c);
      if (APART.has(c)) at = both(at, from);
    }
    return both(after, at);
  };
  do { grown = false; round++; end = read(stateOf([0]), [' ', ...parts, ' '], 0); } while (grown);
  return room < 0 || end.places.includes(steps.length);
}

/** The first of the user's ask `rules`, as it is written, that may catch a part of `command`; undefined when none may. */
function ruleThatMayCatch(rules, command) {
  const parts = partsOf(String(command));
  return rules.find((rule) => {
    const bash = /^Bash(?:\((.*)\))?$/s.exec(rule);   // of several lines too
    return !!bash && (!parts || mayHold(parts, stepsOf(bash[1] || '')));
  });
}

module.exports = { askRules, ruleThatMayCatch };
