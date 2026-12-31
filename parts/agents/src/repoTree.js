'use strict';
// The repos in the sidebar's Skills, Agents, Commands and MCP lists (note 253, "The lists in the sidebar"): a node for
// each, and first one for the repo that the chat in front works in, with their rows; what is grey, there and in the
// rest of the lists; and the words for all of it. Made of what is known: no disk is asked here. A repo's words are
// somebody else's, so the page draws them as text.
const path = require('path');
const { newerVersion } = require('./codeIndex');
const { MAX_TOLD } = require('./repoCopies');
const { oneLine } = require('./repoServers');
const { OWN } = require('./repoSkills');

const KINDS = [['skill', 'skills', 'skill'], ['command', 'commands', 'command'], ['agent', 'agents', 'sub-agent']];      // each with its list, and in words

const HERE = 'this folder';
const NEXT = "from this chat's next start", STILL = 'still in this chat';
const AGAIN = 'Close the chat and open it again from Sessions to have it so now.';
const OUT = 'Switched off in your settings.json (skillOverrides).', SKILL_GOES_FIRST = 'The skill of that name is used.';
const ONCE_ON = 'It is checked once the repository is on.';

/** Whether chats get an item while its repo is on: it is taken, and a skill for Cursor also has to be `in`. */
const isTaken = ({ state = 'in', why }) => !why && state === 'in';

// ---- words

const tens = (n) => Math.max(10, Math.round(n / 10) * 10);
/** About how many tokens, in few letters: `15k tokens`. '' for none. */
const about = (tokens) => (!tokens ? '' : tokens < 995 ? `${tens(tokens)} tokens` : `${Math.round(tokens / 1000)}k tokens`);
/** The same as a sentence, with one more figure: `About 15,400 tokens in each chat.` */
const inEachChat = (tokens) => tokens && `About ${(tokens < 1000 ? tens(tokens) : Math.round(tokens / 100) * 100).toLocaleString('en-US')} tokens in each chat.`;

const lines = (...all) => all.filter(Boolean).join('\n');
const listed = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words.join(''));
/** A key of a file's top in words: `allowed-tools`, `permissionMode`. */
const inWords = (key) => key.replaceAll('-', ' ').replace(/(?<=[a-z])[A-Z]/g, (sign) => ` ${sign.toLowerCase()}`);
/**
 * A repo's words on one line, as the lists have those of other skills, and cut: its file may be nearly 1 MB. A sign
 * that the cut goes through is replaced, as no message could be sent with half of one in it.
 */
const onOneLine = (words) => words.slice(0, MAX_TOLD).toWellFormed().replace(/\s+/g, ' ').trim();

/**
 * How many of each kind a switch leaves out or brings in: `2 skills and 1 command`. A file that isn't taken never is.
 */
const countOf = (items) => listed(KINDS.flatMap(([kind, , word]) => {
  const n = items.filter((item) => item.kind === kind && isTaken(item)).length;
  return n ? `${n} ${word}${n === 1 ? '' : 's'}` : [];
}));

/**
 * What the row of a skill for Cursor says at its end, and in `why` why the skill isn't in. `out` is why nothing of its
 * repo is: '' where the repo is on. Only a switch that is off keeps one from being checked that would be else.
 */
function cursorWords({ state, why, typed, refusedBy, saying }, out) {
  if (state === 'in') return { end: typed ? 'from Cursor · only when you type it' : 'from Cursor', why };
  if (state === 'out') return { end: { author: 'for Cursor only', claude: 'not for Claude' }[refusedBy] ?? 'from Cursor', why };
  return out ? { end: 'not checked yet', why: ['off', 'copy'].includes(out) ? ONCE_ON : '' } : { end: saying || 'not checked yet', why };
}

// ---- a node and its rows, made of items as readItems has them, each with `grey`: null, or why Claude doesn't use it.
// One for Cursor has the `end` of its row too

/** What some items cost in each chat, in tokens. Of one that only the user starts Claude is told nothing. */
const costOf = (items) => items.filter((item) => item.grey === null && !item.typed)
  .reduce((sum, { name, short, description, when }) => sum + Math.min(name.length + short.length + description.length + when.length, MAX_TOLD) / 4, 0);

function rowOf({ kind, name, short, description, typed, left, grey, end, file, by }) {
  // one by the name of a command of Claude Code's own is taken in its own repo alone: elsewhere it is grey
  const isOwn = kind !== 'agent' && (OWN.skills.has(name) || OWN.commands.has(name)), what = onOneLine(description);
  return {
    name: kind === 'command' ? `/${name}` : onOneLine(short) || name, description: what, file,
    end: end ?? (isOwn && grey === null ? "instead of Claude Code's own" : typed ? 'only when you type it' : ''),
    grey: grey !== null,
    hover: lines(grey, what, short && `In a chat it is /${name}.`, left.length > 0 && `Without its ${onOneLine(listed(left.map(inWords)))} here.`),
    ...(by && { by }),
  };
}

// ---- the rows of the MCP servers that a repo names. A name of one is shown as one line; its switch goes by the name
// as the file has it

const byWords = (a, b) => a.name.localeCompare(b.name);

/** How a server is: on, or being started, or why it isn't on, by the first of these that holds. */
function stateOf({ isOn, isStarting, why, failed, isChanged, tools }) {
  if (isOn) return tools === null ? '' : `${tools} tool${tools === 1 ? '' : 's'}`;
  if (isStarting) return 'starting…';
  if (why) return "can't be switched on";
  if (failed) return "didn't start";
  return isChanged ? 'changed since you switched it on' : '';
}

/** The variables that it needs, and those of them that aren't set. */
const needed = (needs, missing) => needs.length > 0
  && oneLine(`Needs ${listed(needs)}${missing.length ? `; ${listed(missing)} ${missing.length > 1 ? "aren't" : "isn't"} set` : ''}.`);

/** One as serverSwitches' `rowsOf` has it. While it is being started a click on its switch stops that. */
function serverRow(server) {
  const { real, name, from, shows, needs, missing, why, file, line, isOn, wasShows, isStarting, failed } = server;
  return {
    name: oneLine(name), description: shows, file, line, end: [from === 'cursor' && 'from Cursor', stateOf(server)].filter(Boolean).join(' · '), grey: !isOn,
    hover: lines(why || failed, shows, needed(needs, missing), wasShows && `It was: ${wasShows}`), server: name, real, on: isOn || isStarting, can: !why || isStarting,
  };
}

/** One of the MCP list, which Claude Code starts by itself where the chat works: how it is there, and no switch. */
const claudesRow = ({ name, description, file, line, status = '' }) => ({
  name: oneLine(name), description, file, line, end: status, grey: false, hover: description, server: name, real: '', on: null, can: false,
});

/**
 * A node: its rows by name, and what it `says` in each list. `wordOf` gives the word before a kind's count, and
 * `servers` are its rows in the MCP list, where it says no more than how many there are.
 */
function nodeOf(items, { wordOf = () => '', servers = [], ...node }) {
  const its = KINDS.map(([kind, list]) => [kind, list, items.filter((item) => item.kind === kind)]);
  return {
    ...node,
    says: { ...Object.fromEntries(its.map(([kind, list, all]) => [list, all.length ? [wordOf(kind), all.length, kind === 'skill' && about(costOf(all))].filter(Boolean).join(' · ') : ''])), servers: String(servers.length || '') },
    rows: { ...Object.fromEntries(its.map(([, list, all]) => [list, all.map(rowOf).sort(byWords)])), servers },
  };
}

// ---- the rows of the lists

/** Those that `is` picks, as items, by the names that Claude Code goes by: a skill has its folder's. */
function itemsOf(lists, is) {
  const item = (kind, { description, when = '', typed = false, version, file, by }, name, short = '') => ({ kind, name, short, description, when, typed, version, left: [], why: '', file, by });
  return [
    ...lists.skills.filter(is).map((x) => { const name = x.company ? x.name : path.basename(path.dirname(x.file)); return item('skill', x, name, x.name === name ? '' : x.name); }),
    ...lists.commands.filter(is).map((x) => item('command', x, x.name.slice(1).replace(/:skill$/i, ''))),
    ...lists.agents.filter(is).map((x) => item('agent', x, x.name)),
  ];
}
const isClaudes = (x) => !x.by || x.by.includes('claude');
const isProjects = (x) => isClaudes(x) && (x.source === HERE || x.source === 'this repository');
/**
 * The user's own, Agentic Works', and those that the company copies there. All others have a name in front of theirs.
 */
const isYours = (x) => (x.company ? x.company.on : isClaudes(x) && ((x.source === 'yours' && !x.group) || x.group === 'agentic-works'));

/**
 * The skills that a chat has itself and that Claude may start there: the `name` of each, which is its folder's, the one
 * in its file where that is another (`short`), and whose it is: `at` is the path of its repo, HERE, or '' for yours.
 * They are in the order in which they go before the company's: those of the folder that the chat works in, but where
 * you have one of that name, which is used there; those of the `repos`; and yours. What each is `called` in the chat is
 * its name, for a repo's with the repo's folder in front where another skill has that name before it; and `version` is
 * the one that its file says, if it does.
 */
function ownSkills({ repos, own: place, lists, off }) {
  const skillsIn = (at, items) => items.filter((item) => item.kind === 'skill' && isTaken(item) && !off.has(item.name)).map(({ name, short, typed, version }) => ({ at, name, short, typed, version, called: name }));
  const yours = skillsIn('', itemsOf(lists, isYours)), here = skillsIn(HERE, [...itemsOf(lists, isProjects), ...(place?.on ? place.items : [])]);
  const has = new Set([...yours, ...here].map(({ name }) => name)), theirs = [];
  for (const skill of repos.filter((repo) => !repo.why).flatMap((repo) => skillsIn(repo.path, repo.items))) {
    theirs.push(has.has(skill.name) ? { ...skill, called: `${path.basename(skill.at)}:${skill.name}` } : skill);
    has.add(skill.name);
  }
  return [...here.filter(({ name }) => !yours.some((mine) => mine.name === name)), ...theirs, ...yours].filter(({ typed }) => !typed);
}

/**
 * Whether a skill is an old copy of the company's, of which `latest` is the version: its file says an older one. One
 * whose file says none is its author's own.
 */
const isOld = ({ version }, latest = '') => !!version && newerVersion(latest, version);

/**
 * @typedef {{ name: string, description: string, file: string, end: string, grey: boolean, hover: string,
 *   by?: string[] }} Row
 * @typedef {{ name: string, description: string, file: string, line?: number, end: string, grey: boolean,
 *   hover: string, server: string, real: string, on: boolean | null, can: boolean }} ServerRow `server` and `real` are
 *   what its switch goes by; `on` is null where it has none, and it `can` be used or not
 * @typedef {{ id: string, real?: string, at: string, name: string, what: 'words' | 'cursor' | '', on: boolean,
 *   grey: boolean, hover: string, says: { skills: string, commands: string, agents: string, servers: string },
 *   rows: { skills: Row[], commands: Row[], agents: Row[], servers: ServerRow[] } }} Node  in the MCP list a node says
 *   only its path (`at`) on hover, isn't grey and has no switch: all of these are for the repo's words
 */

/**
 * The nodes, and what is `grey` of the rest of the lists: why, by a row's file. Of the skills that the company's
 * catalog lists, `replaced` has those that the chat has itself, by their names there: the end of such a row, and why.
 * One that the chat has only an older version of has the `end` '', and in `why` who has that.
 * @param {object} o `repos` are the clones as the host's `judge` has them, in the scan's order, each with its `items`,
 *   among them its skills for Cursor, and its MCP `servers` as serverSwitches' `rowsOf` has them, with the clones that
 *   have nothing but these; `names` what they are called, and `agentsNow` which set of sub-agents a chat that starts
 *   now would be given, both by real path. Of the chat in front, `here` is the folder of the repo that it works in,
 *   `own` that repo's skills for Cursor as its `items`, with their switch (`on`) and the path that it goes by
 *   (`real`), if there are any, `servers` its MCP servers for Cursor alone, and `given` what its process was started
 *   with: null where none runs, or none of this window. `lists` has the rows as the page gets them, and `off` the names
 *   that the user's settings switch off.
 * @returns {{ nodes: Node[], grey: { [file: string]: string }, replaced: { [name: string]: { end: string,
 *   why: string } } }}
 */
function treeOf({ repos, own: place, servers = [], names, agentsNow, here, given, lists, off }) {
  const own = itemsOf(lists, isProjects), yours = itemsOf(lists, isYours), cursors = place?.items ?? [];
  const isOff = ({ kind, name }) => kind !== 'agent' && off.has(name);
  /**
   * The names that are used in one place, by kind. One that is switched off is out wherever it is, and says so first.
   */
  const namesAt = (at, items) => ({ at, ...Object.fromEntries(KINDS.map(([kind]) => [kind, new Set(items.filter((item) => item.kind === kind && isTaken(item)).map((item) => item.name))])) });
  const byYou = namesAt('', yours), byThis = namesAt(here, [...own, ...(place?.on ? cursors : [])]), byRepos = repos.filter((repo) => !repo.why).map((repo) => namesAt(repo.path, repo.items));
  const isSkill = (name) => [byYou, byThis, ...byRepos].some((its) => its.skill.has(name));

  /** An item with what its row needs: a skill for Cursor's own words, else the `grey` that `greyOf` gives. */
  const shown = (item, out, greyOf) => {
    if (item.from !== 'cursor') return { ...item, grey: greyOf(item) };
    const { end, why } = cursorWords(item, out);
    return { ...item, end, grey: out || !isTaken(item) ? why : isOff(item) ? OUT : null };
  };
  // why Claude doesn't use one: Claude Code takes a skill before a command of its name, whoever's it is; of two
  // commands the user's, then that of the repo that the chat works in, then the first repo's (tried)
  const greyInRepo = (repo, item) => {
    if (repo.why || item.why) return item.why;
    if (isOff(item)) return OUT;
    if (item.kind !== 'command') return null;
    if (isSkill(item.name)) return SKILL_GOES_FIRST;
    if (byYou.command.has(item.name)) return 'Yours is used.';
    if (byThis.command.has(item.name)) return "This folder's is used here.";
    const first = byRepos.find((its) => its.command.has(item.name)).at;
    return first === repo.path ? null : `That of ${first} is used.`;
  };
  const greyHere = (item) => {
    if (isOff(item)) return OUT;
    if (item.kind === 'command' && isSkill(item.name)) return SKILL_GOES_FIRST;
    return item.kind !== 'agent' && byYou[item.kind].has(item.name) ? 'Yours is used here.' : null;
  };
  const greyOfYours = (item) => {
    if (isOff(item)) return OUT;
    if (item.kind === 'command') {
      const first = [byThis, ...byRepos].find((its) => its.skill.has(item.name));
      return first ? `${first.at} has a skill of that name, which is used.` : null;
    }
    if (item.kind === 'agent' && byThis.agent.has(item.name)) return 'This folder has its own, which is used here.';
    const all = byRepos.filter((its) => its[item.kind].has(item.name)).map((its) => its.at);
    if (all.length > 1) return `${listed(all)} have their own, which Claude uses for their files.`;
    return all.length ? `${all[0]} has its own, which Claude uses for that repo's files.` : null;
  };

  // those of its .mcp.json, and under them those for Cursor
  const serversHere = [...(lists.mcp ?? []).filter((x) => x.source === HERE).map(claudesRow).sort(byWords), ...servers.map(serverRow).sort(byWords)];
  // this folder's own are Claude Code's to load, whatever a switch says: that of the node is for its skills for Cursor
  const thisNode = () => {
    const by = KINDS.some(([, list]) => lists[list].some((x) => x.by)) ? ['claude'] : undefined, n = cursors.filter(isTaken).length;
    const items = [...own, ...cursors.map((item) => ({ ...item, by }))].map((item) => shown(item, place?.why, greyHere));
    return nodeOf(items, {
      id: HERE, ...(cursors.length ? { real: place.real, what: 'cursor', on: place.on } : { what: '', on: true }), at: here, name: HERE, grey: false, servers: serversHere,
      hover: lines(here, inEachChat(costOf(items)), n && `${place.on ? 'Off leaves out' : 'On brings in'} ${n} skill${n === 1 ? '' : 's'} for Cursor.`),
    });
  };
  const nameOf = (at) => names.get(repos.find((repo) => repo.path === at)?.real) ?? path.basename(at);
  const repoNode = (repo) => {
    const { path: at, real, on, why, other } = repo, items = repo.items.map((one) => shown(one, why, (item) => greyInRepo(repo, item)));
    const isGiven = !!given?.reals.includes(real), hasOthers = isGiven && given.agentsOf[real] !== agentsNow[real];
    // what the chat can't take before it starts again: a repo that it wasn't given, and sub-agents
    const onChat = (kind) => {
      if (given && !isGiven && !why) return NEXT;
      return kind !== 'agent' || !hasOthers ? '' : why ? STILL : NEXT;
    };
    const [reason, because] = { copy: [`another copy of ${nameOf(other)}`, `Off, as chats have another copy of this repo: ${other}.`],
      read: ['Read is off', 'Not loaded: Read files and search them is off for it in Permissions.'] }[why] ?? [];
    const count = countOf(items), isSaid = KINDS.some(([kind]) => onChat(kind) && items.some((item) => item.kind === kind));
    return nodeOf(items, {
      id: real, at, name: names.get(real), what: 'words', on, grey: ['off', 'copy', 'read'].includes(why), servers: (repo.servers ?? []).map(serverRow).sort(byWords),
      hover: lines(at, because, count && (!why ? `Off leaves out ${count}.` : ['off', 'copy'].includes(why) && `On brings in ${count}.`), inEachChat(costOf(items)), isSaid && AGAIN),
      wordOf: (kind) => onChat(kind) || reason,
    });
  };

  const has = ownSkills({ repos, own: place, lists, off }), inCatalog = lists.skills.find((x) => x.catalog)?.catalog.list?.skills ?? [];
  const replacedBy = ({ name, version: latest }) => {
    const same = has.filter((skill) => skill.name === name || skill.short === name);
    if (!same.length) return null;
    const its = [...new Set(same.filter((skill) => !isOld(skill, latest)).map(({ at }) => at))], all = its.filter(Boolean);
    if (!its.length) {
      const [{ at, version }] = same;
      return { end: '', why: `${at === HERE ? 'This folder has' : at ? `${at} has` : 'You have'} an older one, version ${version}.` };
    }
    if (its[0] === HERE) return { end: `in ${HERE}`, why: 'This folder has its own, which is used here.' };
    if (!its[0]) return { end: 'yours', why: 'Yours is used.' };
    return { end: `in ${listed(all.map(nameOf))}`, why: `${listed(all)} ${all.length > 1 ? 'have their' : 'has its'} own, which Claude uses.` };
  };

  return {
    nodes: [...(own.length || cursors.length || serversHere.length ? [thisNode()] : []), ...repos.filter((repo) => repo.why !== 'here' && (repo.items.length || repo.servers?.length)).map(repoNode)],
    grey: Object.fromEntries(yours.map((item) => [item.file, greyOfYours(item)]).filter(([file, why]) => file && why)),
    replaced: Object.fromEntries(inCatalog.map((skill) => [skill.name, replacedBy(skill)]).filter(([, its]) => its)),
  };
}

module.exports = { HERE, about, isTaken, ownSkills, isOld, treeOf };
