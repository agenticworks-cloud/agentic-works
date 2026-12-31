'use strict';
// What a chat is given of the repos as its process starts, and the look before each of its messages (note 253, "Which
// repos a chat gets" and "While a chat is open"). A window of VS Code has one object for it. It puts together which
// repos there are and what is in them (repoSkills.js) and our copies (keepCopies.js), and keeps what is known of them.
// A drive may be slow, or hang, and no message waits for it twice. So in a workspace one thing is done after another,
// and who has waited there in vain gives it up: nobody asks anything there until that work is done, and it counts with
// what is known of it. One that was late the last time is slow, not dead: what is known of it is taken at once, and it
// is looked at beside that. What is known to keep a repo's words out holds at once also there: our folder is emptied
// without a turn, as nothing of the repo is needed for that.
// A repo's skills for the editor Cursor are read (cursorSkills.js), judged (cursorChoice.js) and copied where the rest
// of the repo is. In the repo that a chat works in Claude Code takes the rest by itself, so these alone are the chat's
// `own`, and have a folder of ours apart.
// The MCP servers that a repo names are read here too, and have nothing to do with any of that: each has a switch of
// its own (serverSwitches.js), whatever holds for the repo's words, and a chat gets those that are on with its looks.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { judgeCursors } = require('./cursorChoice');
const { readCursorSkills } = require('./cursorSkills');
const { RULES } = require('./repoCopies');
const { NOT_READ, isNotThere, folderFor, keepCopies, sweepCopies } = require('./keepCopies');
const { readServers } = require('./repoServers');
const { OWN, eachOnce, scanClones, isForServers, namesOf, readItems, hereOf, decide } = require('./repoSkills');
const { isTaken, ownSkills, treeOf } = require('./repoTree');
const { createServerSwitches } = require('./serverSwitches');
const { startServer: startIt } = require('./startServer');
const { readSettings } = require('./terminalClaude');

// in the store, only what was chosen: { [real]: { words?: boolean, cursor?: boolean, servers?: { [name]: string } } },
// of a server the sum of the definition that was switched on
const KEY = 'agents.repos';
const SWITCHES = ['words', 'cursor'];
const LIST_SHARE = 0.05;         // of the context window, for the list of skills: Claude Code's own limit is 0.01
const LEFT_OUT = { here: 'the chat works in it', read: 'Read is off', off: 'switched off' };
const NOWHERE = { path: '', main: null, origin: '' };      // where a chat works that is in no repo, as hereOf has it

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * The rule that keeps Claude from changing what is in a folder. Claude Code has a second slash in front of a path from
 * the disk's root, and a drive as a folder: `//c/Users`.
 */
const denyEdit = (folder, p = path) => `Edit(/${folder.split(p.sep).join('/').replace(/^([a-z]):/i, (_, drive) => `/${drive.toLowerCase()}`)}/**)`;

// ---- what a start gives and says, made of the repos as `decide` has them

const isAgent = ({ kind, why }) => kind === 'agent' && !why;

/**
 * The sub-agents of `repos`, as Claude Code is given them. One with a namesake, among the names `taken` or in a repo
 * before its own, gets its repo's name in front, and the words that Claude Code itself adds to the second of two skills
 * of one name: by these Claude uses it for that repo's files. Of two of one name in one repo the first counts.
 */
function agentsIn(repos, { taken, names }) {
  const agents = [], has = new Set(taken);
  for (const { real, path: at, items } of repos) {
    const its = new Map();
    for (const { name, definition } of items.filter(isAgent)) if (!its.has(name)) its.set(name, definition);
    for (const [name, definition] of its) {
      agents.push(!has.has(name) ? [name, definition] : [`${names.get(real)}:${name}`, { ...definition,
        description: `${definition.description} (scoped to ${at} — use this instead of the unscoped "${name}" agent when the files being changed are under ${at})` }]);
    }
    for (const name of its.keys()) has.add(name);
  }
  return Object.fromEntries(agents);      // not by assignment: one may be named __proto__
}

const numberOf = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * The output's line on a start, for who asks why a skill isn't there: names of repos and counts, never a repo's words.
 * `own` are the skills for Cursor of the repo that the chat works in, if it has any, and it `isMute` where they aren't
 * known, as there was no answer.
 */
function startLine(workdir, { repos, own }, silent, isMute) {
  const counts = ({ items }) => [['skill', 'skill'], ['command', 'command'], ['agent', 'sub-agent']].flatMap(([kind, word]) => {
    const n = items.filter((item) => item.kind === kind && isTaken(item)).length;
    return n ? numberOf(n, word) : [];
  }).join(', ');
  const listed = (list, more) => list.map((repo) => { const words = more(repo); return words ? `${repo.path} (${words})` : repo.path; }).join(', ');
  const left = listed(repos.filter((repo) => repo.why), ({ why, other }) => LEFT_OUT[why] ?? `another copy of ${other}`);
  const here = !own ? '' : `; this folder: ${own.why ? 'skills for Cursor (switched off)' : isMute ? 'no answer' : `${numberOf(own.items.filter(isTaken).length, 'skill')} for Cursor`}`;
  return `Repos in the chat at ${workdir}: ${listed(repos.filter((repo) => !repo.why), counts) || 'none'}${here}.`
    + (left && ` Left out: ${left}.`) + (silent.length ? ` No answer: ${silent.join(', ')}.` : '');
}

// ---- time

/** A time of `ms`: `over` comes once it has gone by, unless it is ended before. */
function timeOf(ms) {
  let timer;
  const over = new Promise((resolve) => { timer = setTimeout(resolve, ms); });
  return { over, end: () => clearTimeout(timer) };
}

/** Waits until all of some work is done, but no longer than `ms`, nor than until `time` is over. */
async function waitFor(work, ms, time) {
  const own = timeOf(ms);
  try { await Promise.race([Promise.all(work), own.over, ...(time ? [time.over] : [])]); } finally { own.end(); }
}

/**
 * The repos' side of a window's Claude chats. `start` gives what a chat's process is started with, and `look`, before
 * each message, a `stamp`: another than the last one where the chat's Claude Code should read its skills again; and in
 * `servers` all the MCP servers of the repos that the chat should have from then on, as Claude Code is given them.
 * `hasServers` says whether any is switched on, without a look at the disk. `scan` looks which repos there are and what
 * is in them, `choose` sets a switch, `switchServer` that of a server, and `sweep` deletes copies that nobody needs.
 * `view` has the repos as the sidebar's lists show them, and `skillsOf` the skills that a chat has itself. `dispose`
 * stops the servers that are being started. None of those that look at a disk ever rejects: what fails is said in the
 * log, and the rest goes on.
 * `onChange` is called where a scan finds a repo that is new, gone, or has other folders, another origin or other
 * words, or that Read is on or off for it now; where a switch is set; and where work that nobody waited for, or not to
 * its end, brought something. Other skills or sub-agents that a start or a look finds in time aren't told of: whoever
 * asked for it makes his view anew after it.
 * @param {object} o `storage` is the extension's own folder, which tells this VS Code from another; `permissions` has
 *   refresh, workspaces, copyView and stamp of createPermissionsHost; `store` is a Memento; `now` is a clock.
 *   `yours(workdir)` gives names, each a Set: in `agents` those that a chat in that folder has without us, the user's
 *   own and its own repo's, and in `skills` and `commands` the user's own alone. `answers` is what createAnswers gives,
 *   and `checks({ still, onDone })` makes the queue that asks Claude, as createChecks does. `env` is what a repo's
 *   MCP server is started with, by `startServer`. `ms`: how long a start may take in `all`, how long anybody waits for
 *   one `workspace`, or for the list of them, and how old a scan gets before a `rescan`.
 * @typedef {{ folders: string[], reals: string[], agents: { [name: string]: object },
 *   agentsOf: { [real: string]: string }, settings: object | null, stamp: string }} Given `folders` are ours, that for
 *   the chat's own repo the last, and `reals` the repos that the others are for
 */
function createRepoSkills({ home, claudeHome, storage, permissions, store, yours, answers, checks, log = () => {}, onChange = () => {}, io = fs.promises, now = Date.now,
  env = process.env, startServer = startIt, ms: { all = 2000, workspace: each = 1000, rescan = 10000 } = {} }) {
  const base = path.join(home, '.cache', 'agentic-works', 'repos');
  const mark = crypto.createHash('sha256').update(storage).digest('hex').slice(0, 8), id = `${mark}-${RULES}`;

  const known = new Map();          // by workspace, its last scan: { clones, isLate }, as scanClones has it
  const facts = new Map();          // by a checkout's path, what else is known of it (factsOf)
  const copied = new Map();         // by our folder for a repo, what is known of the copies in it (copiesOf)
  const chats = new WeakMap();      // by what a chat was given, the chat
  let workspaces = [], scannedAt = -Infinity, seen = '[]';
  let hasRead = false;              // a scan has read something new, which nobody was told of yet

  const say = (what, e) => log(`${what}: ${(e && e.message) || e}`);
  const changed = () => { try { onChange(); } catch (e) { say('Telling that the repos have changed', e); } };
  /**
   * Of a checkout: its `items`, its skills for Cursor (`cursor`) and its MCP servers as last read, each with its cache,
   * and null until then, with the `errors` that keep any of them from being read; whether Read is on for it
   * (`mayRead`), with the stamp that Permissions had then (`askedAt`).
   */
  const factsOf = ({ path: at }) => { if (!facts.has(at)) facts.set(at, { cache: new Map(), items: null, cursorCache: new Map(), cursor: null, serverCache: new Map(), servers: null, errors: {} }); return facts.get(at); };
  const itemsOf = (checkout) => factsOf(checkout).items ?? [], cursorsOf = (checkout) => factsOf(checkout).cursor ?? [], serversOf = (checkout) => factsOf(checkout).servers ?? [];
  /** The checkout that a repo's copies tell of: for a chat's `own` the one where it works, whichever has the files. */
  const copiedFor = ({ path: at, isOwn, checkouts }) => (isOwn ? checkouts[0].path : at);
  /**
   * Our folder for a repo; for a chat's `own` one apart, as the chat isn't given the repo's other words. A worktree has
   * two of these: another chat there may have started when the worktree had skills of its own, or before it had them,
   * and each of the two keeps its place.
   */
  const folderOf = (repo) => folderFor(path.join(base, id, !repo.isOwn ? 'skills' : repo.path === copiedFor(repo) ? 'cursor' : 'cursor-main'), copiedFor(repo));
  /**
   * Of the copies in it: their stamp, how often a chat may have found others there (`changes`), and the files that have
   * none, with why.
   */
  const copiesOf = (repo) => { const at = folderOf(repo); if (!copied.has(at)) copied.set(at, { stamp: '', changes: 0, failed: {} }); return copied.get(at); };
  const clonesNow = (list = workspaces) => eachOnce(list.flatMap((workspace) => known.get(workspace)?.clones ?? []));
  const isSlow = (workspace) => !!known.get(workspace)?.isLate;
  /** What a person chose, by a clone's real path. What is kept there and doesn't look like it counts as nothing. */
  const chosen = () => { const kept = store.get(KEY); return Object.fromEntries(Object.entries(isObject(kept) ? kept : {}).filter(([, its]) => isObject(its))); };
  /** Keeps what was chosen for a clone, beside what else is kept of it. */
  const keep = async (real, its) => { const kept = chosen(); await store.update(KEY, { ...kept, [real]: { ...kept[real], ...its } }); };

  // ---- one thing after another in a workspace

  const turns = new Map();      // by workspace, the last job asked for there, as it is done
  const busy = new Map();       // by workspace, the jobs that were given up and aren't done: nobody asks anything there

  /**
   * What is done in a workspace, in its turn. `done` comes at its end, whatever fails, and `isDone` says it. One
   * `isGivenUp` where somebody has waited for it in vain. A scan `hasAnswer` once the workspace has answered, and then
   * its `reading` is that of what is in the clones. A look has `read`, which comes with the last of its files, and
   * `isRead` says that. One that `isBeside` nobody waits for.
   * @typedef {{ workspace: string, done: Promise<void>, isDone: boolean, isGivenUp: boolean, hasAnswer?: boolean,
   *   reading?: Promise<void>, read?: Promise<void>, isRead?: boolean, isBeside?: boolean }} Job
   */

  /** Has `work` done in a workspace, once all that was asked for there before is done. `more` is a job's own fields. */
  function inTurn(workspace, work, more) {
    const job = { workspace, isDone: false, isGivenUp: false, ...more };
    job.done = (turns.get(workspace) ?? Promise.resolve()).then(() => work(job)).catch((e) => say(workspace, e)).then(() => {
      job.isDone = true;
      const jobs = busy.get(workspace);
      if (jobs?.delete(job) && !jobs.size) busy.delete(workspace);
    });
    turns.set(workspace, job.done);
    return job;
  }

  /** Who waited for a job has waited long enough. */
  function giveUp(job) {
    if (job.isDone) return;
    job.isGivenUp = true;
    busy.set(job.workspace, (busy.get(job.workspace) ?? new Set()).add(job));
  }

  /** Waits for some jobs, as waitFor does, and gives up those that aren't done by then. */
  async function doneIn(limit, jobs, time) {
    await waitFor(jobs.map((job) => job.done), limit, time);
    jobs.forEach(giveUp);
  }

  // ---- which repos there are

  const scans = new Map();      // by workspace, the scan that isn't done: who comes meanwhile shares it

  function scanIn(workspace) {
    if (!scans.has(workspace)) {
      const job = inTurn(workspace, async (its) => {
        const was = known.get(workspace)?.clones, running = new Map();
        await scanClones([workspace], { io, ms: each, busy: running, known, home });
        // its answer comes before that where it is late, or was the last time
        await running.get(workspace)?.done;
        its.hasAnswer = known.get(workspace)?.clones !== was;
      }, { hasAnswer: false });
      scans.set(workspace, job);
      job.done.then(() => scans.delete(workspace));
    }
    return scans.get(workspace);
  }

  /** The scans of some workspaces, side by side; none of one where nobody asks anything. */
  const scansOf = (list) => list.filter((workspace) => !busy.has(workspace)).map(scanIn);

  /**
   * Tells it where scans see other clones, or other folders in them, than before, or have read something new in one;
   * again as each of `jobs` is done.
   */
  function tellNews(jobs = []) {
    const was = seen;
    seen = JSON.stringify(clonesNow());
    if (seen !== was || hasRead) { hasRead = false; changed(); }
    for (const job of jobs) if (!job.isDone) job.done.then(() => tellNews());
  }

  const attempt = (what, work) => work().catch((e) => say(what, e));
  const askList = () => attempt('The list of workspaces', async () => permissions.refresh());
  const listed = () => [...new Set(permissions.workspaces())];

  const newest = new Map();      // by workspace, the last scan whose clones are read: an older one's reading ends there
  const lastRead = new Map();    // and the path of the clone that a scan had read last
  /** The clones known in a workspace, also in one that the list has no more, but for those that another one has. */
  const clonesIn = (workspace) => eachOnce([...clonesNow(), ...known.get(workspace)?.clones ?? []]).filter((clone) => clone.workspace === workspace);

  /**
   * Reads what is in a workspace's clones once it has been scanned, also in those that no chat has, and asks whether
   * Read is on for each. One clone is read in a turn, so that a chat's look comes in between; none where nobody asks
   * anything. It goes on after the clone where the last reading ended, and then with the first ones: where scans come
   * faster than all can be read, the last ones would never have their turn.
   */
  async function readAfter(job) {
    const { workspace } = job, clones = clonesIn(workspace), next = clones.findIndex((clone) => clone.path === lastRead.get(workspace)) + 1;
    newest.set(workspace, job);
    for (const clone of [...clones.slice(next), ...clones.slice(0, next)]) {
      if (busy.has(workspace) || newest.get(workspace) !== job) return;
      lastRead.set(workspace, clone.path);
      await inTurn(workspace, async () => {
        const isOther = await read(clone);
        if ((!isForServers(clone) && askRead(clone, permissions.stamp())) || isOther) hasRead = true;
      }).done;
    }
  }

  /** The same for some scans that are done, and tells what is new: no later than `each`, and as the rest is read. */
  async function readAll(jobs) {
    const reads = jobs.filter((job) => job.hasAnswer).map((job) => { job.reading ??= readAfter(job); return job.reading; });
    const done = Promise.all(reads).then(() => attempt("The repos' skills for Cursor", async () => {
      const was = rowsNow();
      keepAnswers();
      askClaude();
      if (rowsNow() !== was) hasRead = true;
    }));
    await waitFor([done], each);
    tellNews();
    for (const work of [...reads, done]) work.then(() => tellNews());
  }

  async function scan() {
    try {
      scannedAt = now();
      await waitFor([askList()], each);      // as a window opens there is none yet
      workspaces = listed();
      // a chat may have a repo of a workspace that the list has no more. Read is off for most of these now, but not for
      // one with a switch of its own: so there it is asked once more, and again after each change in Permissions
      const stamp = permissions.stamp(), left = [...known.keys()].filter((workspace) => !workspaces.includes(workspace) && clonesIn(workspace).some((clone) => !isForServers(clone) && factsOf(clone).askedAt !== stamp));
      const jobs = scansOf([...workspaces, ...left]);
      // none is given up: a chat that starts meanwhile shares it, and has its own time
      await waitFor(jobs.map((job) => job.done), each);
      for (const job of jobs) if (!job.isDone) job.done.then(() => readAll([job]));
      await readAll(jobs);
    } catch (e) { say('The repos', e); }
  }

  // ---- the skills for Cursor: which of them are in, the own ones of a chat, and who asks Claude

  let mine = new Set(), isMineRead = false;      // the names of your own skills and commands
  const hasCursors = () => [...facts.values()].some((its) => its.cursor?.length);

  /** Reads them: as a chat starts, after a scan, and where a look is the first that needs them. */
  function readMine(workdir = home) {
    isMineRead = true;
    try { const { skills, commands } = yours(workdir); mine = new Set([...skills, ...commands]); } catch (e) { say('Your own skills', e); }
  }

  /** The skills and commands that Claude Code takes by itself where a chat works: of each kind a worktree's, if any. */
  const itemsHere = ({ checkouts }) => ['skill', 'command'].flatMap((kind) => checkouts
    .map((checkout) => itemsOf(checkout).filter((item) => item.kind === kind)).find((items) => items.length) ?? []);

  const owns = new Map();  // by the checkout that a chat works in, that chat as judge takes it, with its `own` alone
  const workspaceOf = (at) => workspaces.find((workspace) => at === workspace || at.startsWith(workspace + path.sep));

  const statOf = (...p) => io.stat(path.join(...p)).catch((e) => { if (isNotThere(e)) return null; throw e; });
  /**
   * The checkouts that may have something for Cursor where a chat works: its own, and then the main one for a worktree.
   * None for a folder in no repo, and never your home folder, whose `.cursor` is your own.
   */
  async function topsOf({ path: at, main }) {
    if (!await statOf(at, '.git')) return [];
    const realHome = await io.realpath(home).catch(() => home);
    return [at, main].filter((top) => top && top !== realHome);
  }
  /** The first of them that has it, '' for none: the folder with the skills, or the file that names the servers. */
  const firstWith = async (tops, is) => { for (const top of tops) if (await is(top)) return top; return ''; };
  const hasSkills = async (top) => !!(await statOf(top, '.cursor', 'skills'))?.isDirectory(), hasNames = async (top) => !!(await statOf(top, '.cursor', 'mcp.json'))?.isFile();

  /** A checkout with the workspace in whose turn it is read: the one that it lies in, or else one of its own. */
  const inItsTurn = (at) => ({ path: at, workspace: clonesNow().find((clone) => clone.real === at)?.workspace ?? workspaceOf(at) ?? at });
  /**
   * What a chat has of its own, from there: a repo like the others, but with the `checkouts` that Claude Code takes the
   * rest from, the chat's own first.
   */
  const ownAt = (top, { path: at, main }) => ({ ...inItsTurn(top), isOwn: true, real: top, checkouts: (main ? [at, main] : [at]).map(inItsTurn) });

  /** All repos as they are judged now, for whoever works nowhere, and what `some` chats have of their own. */
  function judgedNow(some = [...owns.values()]) {
    if (!hasCursors()) return [];
    const { repos } = judge({ here: NOWHERE, clones: [...known.values()].flatMap((its) => its.clones) }, []);
    return [...repos, ...some.flatMap((chat) => judge(chat, []).own ?? [])];
  }
  /** What the rows of the skills for Cursor say, to tell where that is something else by now. */
  const rowsNow = () => JSON.stringify(judgedNow().map((repo) => [folderOf(repo), repo.items.filter((item) => item.from === 'cursor')
    .map(({ name, state, why, saying }) => [name, state, why, saying])]));
  /** What chats get of these: those that are on. */
  const inUse = (some) => judgedNow(some).filter((repo) => !repo.why);
  /**
   * The skills in them that wait for Claude's word: none that has an answer by now, nor one of a repo where Permissions
   * has changed since it was asked about Read, as while a workspace gives no answer. A chat's own don't go by Read.
   */
  const waiting = (some) => [...new Set(inUse(some).filter((repo) => repo.isOwn || factsOf(repo).askedAt === permissions.stamp())
    .flatMap((repo) => repo.items).filter((item) => item.state === 'ask').map((item) => item.skill))];

  // an answer is told of, and is there for a chat with its next look
  const queue = checks({ still: (skill) => waiting().includes(skill), onDone: changed });
  /**
   * Asks Claude, beside all else, but never where only the lists are shown: after a scan about the repos, and after a
   * chat's start or look about its own as well. Of another chat nobody knows whether it is still open.
   */
  function askClaude(...some) {
    const skills = waiting(some);
    if (skills.length) queue.want(skills);
  }

  /**
   * After a scan: your own names are read anew once they are needed, and the answers that are in use are kept. For that
   * their file is read, so that what other windows have heard counts too.
   */
  function keepAnswers() {
    isMineRead = false;
    const there = inUse().flatMap(cursorsOf);
    if (there.length) answers.keep(there);
  }

  // ---- what is in them, and their copies

  const lateFiles = new Set();      // the workspaces whose files came too late the last time

  /**
   * Whether Read is on for a clone. Permissions asks the disk with calls that block. So it is asked only where the
   * workspace has just answered, and where its `stamp` is another than with its last answer; else that one counts. One
   * that failed is asked for again. Whether the answer is another one.
   */
  function askRead(clone, stamp) {
    const its = factsOf(clone), was = its.mayRead;
    if (its.askedAt === stamp) return false;
    try {
      its.mayRead = permissions.copyView(clone.path).rows.some((row) => row.id === 'read' && row.value);
      its.askedAt = stamp;
    } catch (e) { say(clone.path, e); }
    return its.mayRead !== was;
  }

  /**
   * What the six rules say of each clone, `heard` being the workspaces that have just answered. All that are known
   * count, not only the chat's own: chats share a repo's folder, so it has to have the same copies for each of them.
   * `why` is `unknown` for one of which nobody has said yet whether Read is on: its sub-agents are kept out of a chat
   * that starts. While its workspace gives no answer, copies of it that are there already stay. Where the workspace has
   * answered and Permissions itself failed, they go.
   * Each of the `repos` has its `items`, its skills for Cursor among them as judgeCursors has them, and so has the
   * chat's `own`; null where it has none.
   */
  function judge(chat, heard) {
    const its = new Map(chat.clones.map((clone) => [clone.real, clone])), stamp = permissions.stamp(), inList = clonesNow().filter((clone) => !isForServers(clone));
    const clones = eachOnce([...inList.map((clone) => {
      const { path: at, workspace } = its.get(clone.real) ?? clone;      // as the chat was given it
      return { ...clone, path: at, workspace };
    }), ...chat.clones]).map((clone) => ({ ...clone, items: itemsOf(clone) }));
    for (const clone of clones) if (heard.includes(clone.workspace)) askRead(clone, stamp);
    const readable = new Set(clones.filter((clone) => factsOf(clone).mayRead).map((clone) => clone.path));
    const rules = (some, here) => decide(some, { chosen: chosen(), mayRead: (at) => readable.has(at), here });
    const repos = rules(clones, chat.here).map((repo) => (repo.why === 'read' && factsOf(repo).mayRead === undefined ? { ...repo, why: repo.on ? 'unknown' : 'off' } : repo));
    const isOn = chosen()[chat.own?.real]?.cursor !== false, own = chat.own && { ...chat.own, on: isOn, why: isOn ? '' : 'off', items: [] };
    if (![...clones, ...(own ? [own] : [])].some((checkout) => cursorsOf(checkout).length)) return { repos, own };
    // which skills for Cursor are in is decided as for a chat in no repo, and on the repos of the list alone: these are
    // the same for all chats
    const givers = rules(clones.filter(({ real }) => inList.some((clone) => clone.real === real)), NOWHERE).filter((repo) => !repo.why);
    if (!isMineRead) readMine();
    const cursors = judgeCursors({ clones: clones.map((clone) => ({ ...clone, cursors: cursorsOf(clone) })), givers, here: chat.here,
      own: own && { items: itemsHere(own), cursors: cursorsOf(own) }, yours: mine, answers, queue });
    return { repos: repos.map((repo) => ({ ...repo, items: [...repo.items, ...cursors.of.get(repo.real)] })), own: own && { ...own, items: cursors.own } };
  }

  /**
   * Reads what a checkout has: its `.claude` and its `.cursor/skills`, where it isn't there for its MCP servers alone,
   * and these servers, with what is kept of those that are on. What can't be read just now stays as it was known, each
   * for itself, and why is said once, not with each message. Whether something is another now.
   */
  async function read(checkout) {
    const { path: at, real = at } = checkout, its = factsOf(checkout);
    const readPart = async (part, work, wordsOf = (e) => String((e && e.message) || e)) => {
      const was = its[part] ?? [];
      try {
        its[part] = await work();
        its.errors[part] = '';
      } catch (e) {
        const what = wordsOf(e);
        if (its.errors[part] !== what) say(at, what);
        its.errors[part] = what;
        return false;
      }
      return its[part].length !== was.length || its[part].some((item, i) => item !== was[i]);
    };
    const all = [];
    if (!isForServers(checkout)) {
      all.push(await readPart('items', () => readItems({ path: at }, its.cache, io)));
      // of a skill that the repo has for Claude Code too no more than the folder's name is looked at
      const skip = new Set(itemsOf(checkout).filter(({ kind }) => kind === 'skill').map(({ name }) => name));
      all.push(await readPart('cursor', () => readCursorSkills(path.join(at, '.cursor', 'skills'), { repo: at, cache: its.cursorCache, io, skip })));
    }
    // a definition may hold secrets: so an error has its code here, and not its own words
    all.push(await readPart('servers', () => readServers({ path: at }, { io, cache: its.serverCache, env, log }), (e) => `its MCP servers can't be read${typeof e?.code === 'string' ? ` (${e.code})` : ''}`));
    all.push(await switches.readAnswers(real));
    return all.some(Boolean);
  }

  /**
   * Whether a repo's `.claude` has been read, if only once. Its `.cursor/skills` may be closed to us for good: until it
   * can be listed it counts as an empty one, and the repo's own words don't wait for it.
   */
  const isKnown = (repo) => !!factsOf(repo).items;

  // ---- the MCP servers that they name

  const named = new Map();      // by the checkout that a chat works in, the one whose servers for Cursor that chat has
  // and each that a chat of this window had: an older chat may have another than a new one
  const everNamed = new Set();

  const forServers = (checkout) => ({ ...checkout, claude: false, cursor: false });
  /** A checkout by its real path: as the list has it, or else by itself. */
  const placeAt = (real) => clonesNow().find((clone) => clone.real === real) ?? { ...inItsTurn(real), real };
  /** The list as it is now: a workspace may have been taken off it since the last scan. */
  const listedNow = () => { try { return listed(); } catch (e) { say('The list of workspaces', e); return workspaces; } };
  const clonesListed = () => clonesNow(listedNow());
  /**
   * Whether a repo is gone: each workspace of the list has said what is in it, and none has it; nor did a chat of this
   * window work there. An empty list says nothing, as it is empty until Repos has answered.
   */
  function isGone(real) {
    const list = listedNow();
    return !everNamed.has(real) && list.length > 0 && list.every((workspace) => known.has(workspace)) && !clonesNow(list).some((clone) => clone.real === real);
  }
  /**
   * What the repos are called where their servers are listed, or given to a chat: each with words as in the other
   * lists, and `more`, where a chat works outside of the list, so that no other's name depends on it.
   */
  const callThem = (list, more = []) => new Map([...namesOf([...list, ...more]), ...namesOf(list), ...namesOf(list.filter((clone) => !isForServers(clone)))]);

  /** A repo whose servers have a switch: a clone of the list, or where a chat works outside of it, for Cursor's. */
  function repoOf(real) {
    const list = clonesListed(), clone = list.find((one) => one.real === real);
    if (!clone && !everNamed.has(real)) return undefined;
    const repo = clone ?? placeAt(real);
    return { real, name: callThem(list, [repo]).get(real), servers: serversOf(repo).filter(({ from }) => clone || from === 'cursor') };
  }

  /** Reads a repo's servers anew, in its workspace's turn, for no longer than anybody waits for one. */
  async function readAgain(real) {
    const place = placeAt(real);
    if (!busy.has(place.workspace)) await doneIn(each, [inTurn(place.workspace, () => read(forServers(place)))]);
  }

  const switches = createServerSwitches({ home, env, chosen, keep, repoOf, isGone, readAgain, startServer, log, onChange: changed, io });

  /**
   * The checkouts whose servers a look reads beside the chat's repos: each clone that has one switched on, as the chat
   * may have started before it was there, and where the chat works.
   */
  const namingFor = (chat) => [...clonesListed().filter(({ real }) => switches.hasOn(real)), ...(chat.named ? [placeAt(chat.named)] : [])].map(forServers);

  /**
   * The servers that a chat gets, by what is known: those of all clones of the list that are on. Where the chat works
   * Claude Code starts those of the .mcp.json by itself, so of these checkouts it gets only what the one that it is
   * `named` has for Cursor.
   */
  function serversFor({ here, named: its }) {
    try {
      if (!switches.hasServers()) return {};
      const list = clonesListed(), more = its ? [placeAt(its)] : [], isHere = (real) => [here.path, here.main, its].includes(real);
      return switches.given(eachOnce([...list, ...more]).map((repo) => ({ real: repo.real, servers: serversOf(repo) })), callThem(list, more),
        (real, { from }) => !isHere(real) || (real === its && from === 'cursor'));
    } catch (e) { say("The repos' MCP servers", e?.code ?? "they can't be given"); return {}; }
  }

  // ---- the copies

  /** Makes our folder for a repo right: empty where its words are kept out. Whether a chat may find something else. */
  async function copy(repo) {
    const its = copiesOf(repo), wanted = repo.why ? [] : repo.items.filter((item) => item.kind !== 'agent' && (isTaken(item) || item.why === NOT_READ));
    const { stamp, made, gone, failed } = await keepCopies(folderOf(repo), wanted, { repo: copiedFor(repo), within: repo.path, io, now: now() });
    // once, not with each message
    for (const [file, what] of Object.entries(failed)) if (its.failed[file] !== what) say(file, what);
    // also where they end as they were known: a chat may have read them before that
    const isOther = stamp !== its.stamp || made.length > 0 || gone.length > 0;
    Object.assign(its, { stamp, failed, changes: its.changes + (isOther ? 1 : 0) });
    return isOther;
  }

  /** The same for some repos, first where the words are kept out. */
  async function copyAll(repos) {
    let isNew = false;
    for (const repo of [...repos.filter(({ why }) => why), ...repos.filter(({ why }) => !why)]) if (await copy(repo)) isNew = true;
    return isNew;
  }

  /** Of what was judged, that which a chat is given: its repos, and its own. */
  const itsOf = (chat, { repos, own }) => [...repos.filter((repo) => chat.clones.some((clone) => clone.real === repo.real)), ...(own ? [own] : [])];
  /** Whether something that is known keeps a repo's words out. */
  const isKeptOut = ({ why }) => why !== '' && why !== 'unknown';
  /** What a chat found in its folders, for its `stamp`: another as soon as it may find something else there. */
  const stampOf = ({ clones, own }) => [...clones, ...(own ? [own] : [])].map((repo) => copiesOf(repo).changes).join(' ');

  /**
   * Reads some checkouts of a workspace in its turn, and makes the copies of those that the chat has. In between it
   * waits for what is `agreed` once each workspace has been read, or given up, as another copy of a repo may be in any
   * of them. One that comes too late for that, or that nobody waits for, judges by itself, and tells of what is new. It
   * is looked at beside where its files were late the last time, or where it is being scanned and is slow at that.
   */
  function lookIn(workspace, checkouts, chat, agreed) {
    let tell, isNew = false;
    const isBeside = lateFiles.has(workspace) || (scans.has(workspace) && isSlow(workspace)), time = isBeside && timeOf(each);
    const job = inTurn(workspace, async (its) => {
      for (const checkout of checkouts) if (await read(checkout)) isNew = true;
      its.isRead = true;
      tell();
      const common = await agreed, decided = its.isBeside || its.isGivenUp ? judge(chat, [workspace]) : common;
      // of one that couldn't be read yet older copies stay, but for words that are kept out
      const repos = itsOf(chat, decided).filter((repo) => repo.workspace === workspace && (isKnown(repo) || isKeptOut(repo)));
      if (await copyAll(repos)) isNew = true;
    }, { isBeside, isRead: false, read: new Promise((resolve) => { tell = resolve; }) });
    if (time) time.over.then(() => giveUp(job));
    job.done.then(() => {
      if (time) time.end();
      if (job.isGivenUp) lateFiles.add(workspace); else lateFiles.delete(workspace);
      if (isNew && (isBeside || job.isGivenUp)) changed();
    });
    return job;
  }

  /**
   * Looks at some clones, and at the repo that the chat works in for its own, each workspace beside the others, and
   * makes the chat's copies right: until `time` is over, or as long for the copies as for the files. `whenRead` is
   * called before anything is judged, and `whenDecided` gets what was, before any copy is made. Of the checkouts in
   * `naming` the MCP servers alone are read. Gives the workspaces that weren't read in time.
   */
  async function bring(chat, clones, { time, naming = [], whenRead = () => {}, whenDecided = () => {} } = {}) {
    let agree;
    const byPath = new Map();      // each once, and with its words where these are wanted too
    for (const checkout of [...clones, ...(chat.own?.checkouts ?? []), ...naming]) if (!byPath.has(checkout.path)) byPath.set(checkout.path, checkout);
    const checkouts = [...byPath.values()], agreed = new Promise((resolve) => { agree = resolve; }), tops = [...new Set(checkouts.map((checkout) => checkout.workspace))];
    // all at once, so that two chats' jobs stand in the same order everywhere: else they may wait for each other
    const jobs = tops.filter((top) => !busy.has(top)).map((top) => lookIn(top, checkouts.filter((checkout) => checkout.workspace === top), chat, agreed));
    const awaited = jobs.filter((job) => !job.isBeside);
    await waitFor(awaited.map((job) => job.read), each, time);
    for (const job of awaited) if (!job.isRead) giveUp(job);
    const inTime = awaited.filter((job) => job.isRead), heard = inTime.map((job) => job.workspace);
    const settle = async () => {
      let decided = { repos: [], own: null };
      try {
        answers.read();      // another window may have asked Claude
        whenRead();
        decided = judge(chat, heard);
        await whenDecided(decided);
        // what is known holds at once in the other workspaces; where one is looked at beside, that goes on after this
        await copyAll(itsOf(chat, decided).filter((repo) => isKeptOut(repo) && !heard.includes(repo.workspace)));
      } finally { agree(decided); }
    };
    // the first is of our own disk alone, and has its time also where none is left
    await Promise.all([waitFor([settle()], each), doneIn(time ? all : each, inTime, time)]);
    return tops.filter((top) => !heard.includes(top) && !jobs.some((job) => job.isBeside && job.workspace === top));
  }

  // ---- a chat

  /** Our folder for each repo, if empty: Claude Code takes only folders that are there as it starts. */
  async function makeFolders(repos) {
    for (const folder of repos.map(folderOf)) {
      try {
        // as keepCopies does: nothing is made behind a link
        if ((await io.lstat(folder).catch(() => null))?.isSymbolicLink()) await io.unlink(folder);
        await io.mkdir(path.join(folder, '.claude'), { recursive: true, mode: 0o700 });
      } catch (e) { say(folder, e); }
    }
  }

  /** The rule and the limit for the chat's own process. A higher limit of the user's own stays. */
  function settingsFor() {
    const share = readSettings(path.join(claudeHome, 'settings.json')).json?.skillListingBudgetFraction;
    return { permissions: { deny: [denyEdit(base)] }, ...(!(typeof share === 'number' && share >= LIST_SHARE) && { skillListingBudgetFraction: LIST_SHARE }) };
  }

  /** What tells one set of a repo's sub-agents from another: '' for none, as where its words are left out. */
  function agentSet(repo) {
    const { cache } = factsOf(repo), its = repo.why ? [] : repo.items.filter(isAgent);
    return its.length ? JSON.stringify(its.map(({ name, file }) => [name, cache.get(file).size, cache.get(file).mtimeMs])) : '';
  }

  /** The names of the sub-agents that a chat has without us. */
  function namesTaken(workdir) {
    try { return [...OWN.agents, ...yours(workdir).agents]; } catch (e) { say('Your own sub-agents', e); return OWN.agents; }
  }

  /** Beside a message: nobody waits for it, and `onChange` tells what is new. */
  const scanIfOld = () => { if (now() - scannedAt >= rescan) scan(); };

  async function start({ workdir }) {
    const time = timeOf(all), given = { folders: [], reals: [], agents: {}, agentsOf: {}, settings: null, stamp: '' };
    const chat = { here: { path: workdir, main: null, origin: '' }, clones: [], own: null, named: null };
    chats.set(given, chat);
    try {
      let place, line, found, foundNames;  // what firstWith says of the skills and of the servers, undefined until then
      // its own folder is asked also in a workspace that was given up: in one that is dead the chat can't start anyway
      await waitFor([askList(), attempt(workdir, async () => {
        place = hereOf(workdir, { io });
        await place.done;
        const tops = await topsOf(place.here);
        found = await firstWith(tops, hasSkills);
        foundNames = await firstWith(tops, hasNames);
      })], each, time);
      if (place) chat.here = { ...place.here };      // what comes later isn't taken: a chat's place stays the same
      const top = found;
      chat.named = foundNames || null;
      workspaces = listed();
      // of a slow one what is known is taken at once: its files go first, and it is scanned again beside a message
      const slow = workspaces.filter((workspace) => isSlow(workspace) && !busy.has(workspace));
      if (!slow.length) scannedAt = now();
      const jobs = scansOf(workspaces.filter((workspace) => !slow.includes(workspace)));
      await doneIn(each, jobs, time);
      tellNews(jobs);
      if (top) {
        chat.own = ownAt(top, chat.here);
        owns.set(chat.here.path, { here: chat.here, clones: [], own: chat.own });
      } else if (top === '') owns.delete(chat.here.path);
      if (foundNames) {
        named.set(chat.here.path, foundNames);
        everNamed.add(foundNames);
      } else if (foundNames === '') named.delete(chat.here.path);
      const heard = [...slow, ...jobs.filter((job) => job.hasAnswer).map((job) => job.workspace)];
      const whenRead = () => { if (hasCursors()) readMine(workdir); };
      const silent = await bring(chat, clonesNow().filter((clone) => heard.includes(clone.workspace)), { time, whenRead, naming: chat.named ? [forServers(placeAt(chat.named))] : [], whenDecided: async ({ repos, own }) => {
        // what it is given is what it keeps, also of a workspace that has answered meanwhile
        const its = chat.clones = repos.filter((repo) => repo.given), withOwn = own ? [...its, own] : its;
        Object.assign(given, {
          folders: withOwn.map(folderOf), reals: its.map((repo) => repo.real),
          agents: agentsIn(its.filter((repo) => !repo.why), { taken: namesTaken(workdir), names: namesOf(repos) }),
          agentsOf: Object.fromEntries(its.map((repo) => [repo.real, agentSet(repo)])), settings: withOwn.length ? settingsFor() : null,
        });
        // of one that is `unknown` there is nothing to say: its workspace is among the silent
        line = (without, isMute) => startLine(workdir, { repos: repos.filter((repo) => repo.why !== 'unknown'), own }, without, isMute);
        // one that isn't there now the chat would miss for good
        await makeFolders(withOwn);
      } });
      given.stamp = stampOf(chat);
      const isMute = !!chat.own && !factsOf(chat.own).cursor;
      log(line(workspaces.filter((workspace) => !heard.includes(workspace) || silent.includes(workspace)), isMute));
      askClaude(chat);
    } catch (e) { say(`The repos of the chat at ${workdir}`, e); }
    time.end();
    scanIfOld();
    return given;
  }

  async function look(given) {
    const chat = chats.get(given);
    try { if (chat) { await bring(chat, chat.clones, { naming: namingFor(chat) }); askClaude(chat); } } catch (e) { say('The repos', e); }
    scanIfOld();
    // also where the look has failed or was late: they need no disk
    return { stamp: chat ? stampOf(chat) : given?.stamp ?? '', servers: chat ? serversFor(chat) : {} };
  }

  // ---- the sidebar's lists

  const places = new Map();      // by a folder, which repo it is in, as hereOf has it, while the disk hasn't answered

  /** Which repo a folder is in where no chat has said it: what is known within `each`, and asked once until then. */
  async function placeOf(workdir) {
    if (!places.has(workdir)) {
      places.set(workdir, hereOf(workdir, { io }));
      places.get(workdir).done.then(() => places.delete(workdir));
    }
    const { here, done } = places.get(workdir);
    await waitFor([done], each);
    return here;
  }

  /** A chat that hasn't started, or runs in another window. Of its own it has what is known: nothing is read for it. */
  function chatAt(here) {
    const clone = clonesNow().find(({ real }) => real === here.path);
    return { here, clones: [], own: owns.get(here.path)?.own ?? (clone && { ...clone, isOwn: true, checkouts: [clone] }), named: named.get(here.path) ?? clone?.real };
  }

  /**
   * What the lists show beside what is judged: the clones that have nothing but MCP servers among the others, in the
   * scan's order, each repo with the rows of its `servers`, and those for Cursor where the chat works. A repo that the
   * chat was given and that isn't in the list any more has none.
   */
  function withServers({ here, named: its }, repos) {
    const list = clonesListed(), judged = new Map(repos.map((repo) => [repo.real, repo])), inList = new Set(list.map(({ real }) => real)), own = its && placeAt(its);
    const isHere = ({ real }) => real === here.path || real === here.main;
    const all = eachOnce([...list.map((clone) => judged.get(clone.real) ?? { ...clone, items: [], on: true, why: isHere(clone) ? 'here' : '', other: '' }), ...repos]);
    return { repos: all.map((repo) => ({ ...repo, servers: inList.has(repo.real) ? switches.rowsOf(repo.real, serversOf(repo)) : [] })),
      servers: own ? switches.rowsOf(its, serversOf(own).filter(({ from }) => from === 'cursor')) : [], names: new Map([...namesOf(all), ...namesOf(repos)]) };
  }

  /**
   * The repos as the lists show them (treeOf), of what is known: for the chat that was `given` that, or else for one
   * that starts in `workdir`. For that one the disk is asked, which repo its folder is in, and for nothing else.
   */
  async function view({ workdir, given, lists, off }) {
    try {
      const chat = chats.get(given) ?? chatAt(await placeOf(workdir)), { repos, own } = judge(chat, []), here = chat.here.path;
      return treeOf({ ...withServers(chat, repos), own, agentsNow: Object.fromEntries(repos.map((repo) => [repo.real, agentSet(repo)])),
        here: repos.find((repo) => repo.real === here)?.path ?? here, given, lists, off });
    } catch (e) { say('The repos in the sidebar', e); return { nodes: [], grey: {}, replaced: {} }; }
  }

  /**
   * The skills that a chat has itself (ownSkills), by what is known now: those of the repos that it was `given`, and of
   * the repo that it works in those for Cursor; the rest as the `lists` have them, less those that are `off`.
   */
  function skillsOf({ given, lists, off }) {
    const chat = chats.get(given), { repos, own } = chat ? judge(chat, []) : { repos: [], own: null };
    return ownSkills({ repos: repos.filter((repo) => chat.clones.some((clone) => clone.real === repo.real)), own, lists, off });
  }

  // ---- a switch, and the sweep

  /**
   * Switches a clone's words on or off, or with `cursor` the own skills for Cursor of the chats that work in a repo,
   * also in one that Repos doesn't list. An open chat has it with its next message.
   */
  async function choose(real, on, what = 'words') {
    const repos = [...clonesNow().filter((clone) => !isForServers(clone)), ...(what === 'cursor' ? [...owns.values()].map((chat) => chat.own) : [])];
    if (typeof on !== 'boolean' || !SWITCHES.includes(what) || !repos.some((repo) => repo.real === real)) return;
    await keep(real, { [what]: on });
    changed();
  }

  /**
   * Deletes the copies of the repos that are gone, and all that another version of this VS Code made: its folder has
   * the same digits and another number. Whether a repo is there is asked in its workspace's turn; one in a workspace
   * that doesn't answer may be there. Those in no workspace of the list share one turn, that of '': on a drive that
   * hangs each question holds one of Node's four threads, so there is never more than one.
   */
  async function sweep() {
    const stat = async (at) => {
      const top = workspaceOf(at) ?? '';
      let answer = async () => { throw new Error('no answer'); };
      const work = async () => { try { const its = await io.stat(at); answer = async () => its; } catch (e) { answer = async () => { throw e; }; } };
      if (!busy.has(top)) await doneIn(each, [inTurn(top, work)]);
      return answer();
    };
    try {
      const folders = await io.readdir(base, { withFileTypes: true }).catch((e) => { if (isNotThere(e)) return []; throw e; });
      for (const { name } of folders.filter((e) => e.isDirectory() && new RegExp(`^${mark}-\\d+$`).test(e.name))) {
        const folder = path.join(base, name), isOther = name !== id;
        for (const kind of ['skills', 'cursor', 'cursor-main']) await sweepCopies(path.join(folder, kind), { all: isOther, io: { ...io, stat }, now: now() });
        if (isOther) await io.rmdir(folder).catch(() => {});      // only if nothing else is in it
      }
    } catch (e) { say('The copies of the repos', e); }
  }

  return { start, look, hasServers: switches.hasServers, scan, view, skillsOf, choose, switchServer: switches.switchServer, sweep, dispose: switches.dispose };
}

module.exports = { KEY, denyEdit, createRepoSkills };
