'use strict';
// Which of the repos' skills for the editor Cursor chats get (note 253, "Skills written for Cursor"). cursorSkills.js
// judges one of them; here each is judged beside all the others, as a name is given only once: in the repo itself,
// among yours and Claude Code's own, and among the repos. Made of what is known: no disk is asked here, and no clock.
const { judge } = require('./cursorSkills');
const { OWN } = require('./repoSkills');
const { isTaken } = require('./repoTree');

/** The names that some items go by: a skill has its folder's and its file's, and both have to be free. */
const namesIn = (items) => items.flatMap(({ name, short }) => [name, short]).filter(Boolean);
const CLAUDES = new Set([...OWN.skills, ...OWN.commands]);
/** Of one repo, in small letters: on some disks the copies of `review` and `Review` would be one file. */
const inSmall = (names) => new Set(names.map((name) => name.toLowerCase()));

/** Whether a clone is of another repo than the one that a chat works in. */
const isOtherThan = (here) => ({ real, origin }) => real !== here.path && real !== here.main && !(origin !== '' && origin === here.origin);

/**
 * Judges all of them: those `of` a repo, by its real path, and the `own` ones of a chat that works `here`. Each is an
 * item with what `judge` says of it, the `skill` itself, and what the queue says of one that waits for Claude.
 * @param {object} o `clones` are the repos in their order, each with its `items` and its skills for Cursor (`cursors`),
 *   and `givers` those of them that chats get: a name that one of them has is free in no other, and of two skills for
 *   Cursor with one name the first has it. `own` has the skills for Cursor where the chat works (`cursors`) and what
 *   Claude Code takes there by itself (`items`), or is null. `yours` are the names of your own skills and commands,
 *   `answers` has what Claude said (`get`), and `queue` what of it is still to come (`saying`, `why`).
 */
function judgeCursors({ clones, givers, own, here, yours, answers, queue }) {
  const areGivers = new Set(givers.map(({ real }) => real)), of = new Map();
  const users = new Map();      // by a name, the givers that use it: first those for whose own words it is
  const use = (repo, items) => { for (const name of namesIn(items.filter((item) => item.kind !== 'agent' && isTaken(item)))) users.set(name, [...(users.get(name) ?? []), repo]); };
  /** `items` are those that go before them in their own repo, and of the givers those count that `isOther` picks. */
  const judged = (cursors, items, isOther = () => true) => {
    const ofKind = (kind) => items.filter((item) => item.kind === kind);
    // also one that isn't taken: the same skill would have a second row
    const skills = inSmall(namesIn(ofKind('skill'))), commands = inSmall(namesIn(ofKind('command').filter(isTaken)));
    // Claude Code compares names as they are written, so those of others are here too
    const ofOthers = (name) => (yours.has(name) ? 'you' : CLAUDES.has(name) ? 'claude' : users.get(name)?.find(isOther)?.path);
    const get = (name) => (skills.has(name.toLowerCase()) ? 'repo' : commands.has(name.toLowerCase()) ? 'command' : ofOthers(name));
    return cursors.flatMap((skill) => {
      const { twin, ...said } = judge(skill, { names: { get }, answer: answers.get(skill.sum) });
      return twin ? [] : [{ ...skill, skill, ...said, ...(said.state === 'ask' && { saying: queue.saying(skill.sum), why: queue.why(skill.sum) }) }];
    });
  };
  for (const repo of givers) use(repo, repo.items);
  for (const { cursors, ...clone } of clones) {
    const items = judged(cursors, clone.items);
    of.set(clone.real, items);
    if (areGivers.has(clone.real)) use(clone, items);
  }
  return { of, own: own ? judged(own.cursors, own.items, isOtherThan(here)) : [] };
}

module.exports = { judgeCursors };
