'use strict';
// What Claude is told beside an answer of the company's search for skills (note 253, "The company's skill catalog").
// Such a server says of itself to look there first, and how to download what it finds. So Claude would take the
// server's skill also where the chat has one of that name itself, which is the one in use by the list in the sidebar.
const { oneLine } = require('./repoServers');
const { HERE, isOld } = require('./repoTree');

const WORDS = "Agentic Works: this chat already has these skills itself, and here its own go before the server's. Start them with the Skill tool, by the names below, and don't download the server's:";
// Where a name stands by itself, as an entry's own does: at a line's start, after a bullet, a number or the signs of a
// heading too, or right after a sign such as a colon or a quote; and behind it the line ends, or there is such a sign, a
// dash or a version. So a word in a sentence is none.
const BY_ITSELF = /(?:^[ \t]*(?:(?:[-*+•>#]+|\d+[.)])[ \t]+)*|[:=>"'`*|[][ \t]*)\/?(\w[\w.-]*(?::\w[\w.-]*)*)(?![\w.-])(?=[ \t]*(?:$|[:=<"'`*|\])(@\\]|[-–—][ \t]|v?\d+\.\d))/gm;
const PLAIN = /^[\w.:-]{1,128}$/;      // what a skill is called, where our words may say it: a repo's author gave it

const whose = (at) => (at === HERE ? 'from the folder that this chat works in' : at ? `from the repository at ${oneLine(at)}` : "one of the user's own");

/**
 * The words for an answer that has these `texts`, '' for none: of the `skills` that the chat has itself, as ownSkills
 * (repoTree.js) gives them, those that the answer names, each with what it is called in the chat and whose it is.
 * `listed` has the company's skills with their versions, where they are known: an old copy of one isn't named.
 */
function catalogLine(texts, skills, listed = []) {
  const has = new Map(), latest = new Map(listed.map(({ name, version }) => [name, version]));
  for (const skill of skills) for (const name of [skill.name, skill.short]) if (name && !has.has(name) && !isOld(skill, latest.get(name))) has.set(name, skill);
  const found = texts.flatMap((text) => Array.from(text.matchAll(BY_ITSELF), ([, name]) => name)).filter((name) => has.has(name) && PLAIN.test(has.get(name).called));
  return found.length ? [WORDS, ...[...new Set(found)].map((name) => `- ${name}: start ${has.get(name).called}, ${whose(has.get(name).at)}`)].join('\n') : '';
}

module.exports = { catalogLine };
