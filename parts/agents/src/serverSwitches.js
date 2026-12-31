'use strict';
// The switches of the repos' MCP servers (note 253, "A repo's MCP servers"): which of them a person switched on, and
// with what definition; the start that comes before that, as a switch goes on only for a server that answers; and what
// a chat is given of those that are on. The host (repoHost.js) reads the repos' files, and knows the repos and the
// chats.
// A repo's words are somebody else's, and a definition may hold secrets. So no error's own message is said here, and
// what the lists get has no definition: only `filled`, the start and a chat's sum have to do with it.
const fs = require('fs');
const path = require('path');
const { filled, isRemote, keptFile, nameServers, oneLine, readKept, writeKept } = require('./repoServers');

const PROGRAM = path.join(__dirname, '..', 'bin', 'aw-repo-server.js');
const START_MS = 30000;
const HAS_CHANGED = 'What it runs changed while it was being started. Switch it on again to start that.', IS_GONE = "It isn't there any more.";

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** One text for a server of a repo: as JSON no two pairs of a repo and a name are written the same. */
const keyOf = (real, name) => JSON.stringify([real, name]);
/** Why something of ours failed, in our words: an error's own message may have more in it than its code. */
const because = (words, e) => `${words}${typeof e?.code === 'string' ? ` (${e.code})` : ''}.`;

/**
 * @param {object} o `home` is where the answers are kept, and `env` what a server is started with. `chosen()` gives
 *   what a person chose, by a repo's real path, and `keep(real, its)` keeps `its` there beside what else is kept of
 *   the repo. `repoOf(real)` gives a repo as it is known now, `{ real, name, servers }`, with its servers as
 *   readServers has them, and undefined for none; `isGone(real)` says of one that it is known not to be there, and
 *   `readAgain(real)` reads its files anew. `onChange` is called where a row is another one.
 */
function createServerSwitches({ home, env, chosen, keep, repoOf, isGone = () => false, readAgain, startServer, log = () => {}, onChange = () => {}, io = fs.promises }) {
  const starts = new Map();       // by a server's key, the start that is under way: what stops it
  const failures = new Map();     // and why the last one failed, with the sum of the definition that this is about
  const answers = new Map();      // and its kept answer as last read, with the size and the time that its file had
  let isOver = false, turn = Promise.resolve();

  const tell = () => { if (!isOver) onChange(); };
  /** One thing after another with the kept answers: what an earlier switch does with a file is done before the next. */
  const inTurn = (work) => { const done = turn.then(work); turn = done.catch(() => {}); return done; };

  // ---- what the store has: by a server's name the sum of the definition that was switched on

  /** That of a repo. What is kept there and doesn't look like it counts as nothing. */
  const sumsIn = (its) => Object.fromEntries(Object.entries(isObject(its?.servers) ? its.servers : {}).filter(([, sum]) => typeof sum === 'string'));
  const sumOf = (sums, name) => (Object.hasOwn(sums, name) ? sums[name] : '');      // one may be named `constructor`
  /** Whether a definition is still the one that was switched on, and can be started. */
  const isOn = (sums, { name, sum, why }) => !why && sumOf(sums, name) === sum;

  /**
   * Whether a chat could get a server at all. No disk is asked. What is on in a repo that is gone doesn't count: it has
   * no row to switch it off. It stays kept, as a drive may be away for a while.
   */
  const hasServers = () => Object.entries(chosen()).some(([real, its]) => Object.keys(sumsIn(its)).length > 0 && !isGone(real));
  /** Whether something of a repo is switched on. */
  const hasOn = (real) => Object.keys(sumsIn(chosen()[real])).length > 0;

  // ---- the kept answers of those

  /** Reads one whose file has another size or time than it had. Whether it is another now. */
  async function readAnswer(real, name) {
    const key = keyOf(real, name), file = keptFile(home, real, name), was = answers.get(key);
    const now = await io.stat(file).catch(() => null);
    if (!now) return answers.delete(key);
    if (was && now.size === was.size && now.mtimeMs === was.mtimeMs) return false;
    const kept = await readKept(file, io);
    answers.set(key, { size: now.size, mtimeMs: now.mtimeMs, sum: kept?.sum, shows: kept?.shows, tools: kept?.tools.length });
    return true;
  }

  /** The same for all that are switched on of a repo, one after another. */
  async function readAnswers(real) {
    let isOther = false;
    for (const name of Object.keys(sumsIn(chosen()[real]))) if (await readAnswer(real, name)) isOther = true;
    return isOther;
  }

  // ---- for the chats and the lists

  /** What Claude Code starts in place of a server: our program, which starts that once a tool of it is called. */
  const programFor = (real, { name, sum, def }, called) => ({
    type: 'stdio', command: process.execPath,
    args: [PROGRAM, '--repo', real, '--name', name, '--as', called, '--sum', sum, '--kept', keptFile(home, real, name)],
    env: { ELECTRON_RUN_AS_NODE: '1', ...(isRemote(def) && { NODE_USE_ENV_PROXY: '1', NODE_USE_SYSTEM_CA: '1' }) },
  });

  /**
   * The servers that are on of some repos, as Claude Code is given them, by what each is called in a chat. `repos` are
   * all that are known, each with all its servers, as a switch must not rename another; `names` is what they are
   * called, and `isFor(real, server)` says which of them the chat can have. The names come in one order, so that its
   * JSON is another only where something is.
   */
  function given(repos, names, isFor) {
    const called = nameServers(repos, names), kept = chosen(), its = [];
    for (const { real, servers } of repos) {
      const sums = sumsIn(kept[real]);
      for (const server of servers) if (isOn(sums, server) && isFor(real, server)) its.push([called.get(server), programFor(real, server, called.get(server))]);
    }
    return Object.fromEntries(its.sort(([a], [b]) => (a < b ? -1 : 1)));
  }

  /** What the lists show of a repo's servers; never a definition. `tools` is how many it has, null where not known. */
  function rowsOf(real, servers) {
    const sums = sumsIn(chosen()[real]);
    return servers.map((server) => {
      const { name, from, sum, shows, needs, missing, why, file, line } = server, key = keyOf(real, name);
      const on = isOn(sums, server), was = sumOf(sums, name), kept = was ? answers.get(key) : undefined, failure = failures.get(key);
      return { real, name, from, shows, needs, missing, why, file, line,
        isOn: on, isChanged: !!was && was !== sum, wasShows: was !== sum && kept?.sum === was ? kept.shows : '',
        isStarting: starts.has(key), failed: !on && failure?.sum === sum ? failure.why : '', tools: kept && kept.sum === sum ? kept.tools : null };
    });
  }

  // ---- a switch

  /** Starts a server to see that it answers, and keeps that: how many `tools` it has, or `why` it can't be on. */
  async function tryOut(repo, server, { signal }) {
    const { real } = repo, { name, from, sum, shows } = server, file = keptFile(home, real, name);
    const { why, def, secrets } = filled(server.def, { from, env, repo: real, home });
    if (why) return { why };
    const running = await startServer(def, { repo: real, env, ms: START_MS, secrets, signal });
    if (running.why) return { why: running.why };
    const { info, instructions, tools } = running;
    await running.close();
    if (signal.aborted) return {};
    await readAgain(real);
    const now = repoOf(real)?.servers.find((one) => one.name === name);
    // that is said of what the file has now: of the old one, if it comes back, there is nothing to say
    if (now?.sum !== sum) return { why: now ? HAS_CHANGED : IS_GONE, sum: now?.sum ?? '' };
    return inTurn(async () => {
      if (signal.aborted) return {};
      try { await writeKept(file, { sum, shows, info, instructions, tools }, io); } catch (e) { return { why: because("What it answered can't be kept", e) }; }
      if (signal.aborted) {
        await io.unlink(file).catch(() => {});
        return {};
      }
      try { await keep(real, { servers: { ...sumsIn(chosen()[real]), [name]: sum } }); } catch (e) { return { why: because("The switch can't be kept", e) }; }
      await readAnswer(real, name);
      return { tools: tools.length };
    });
  }

  async function switchOn(repo, server) {
    const key = keyOf(repo.real, server.name), start = new AbortController();
    starts.set(key, start);
    failures.delete(key);
    tell();
    let end;
    try { end = await tryOut(repo, server, start); } catch (e) { end = { why: because("It can't be started", e) }; }
    if (start.signal.aborted) return;      // who stopped it has told of that
    starts.delete(key);
    if (end.why) failures.set(key, { sum: end.sum ?? server.sum, why: end.why });
    log(`The MCP server ${oneLine(server.name)} of ${repo.name}: ${end.why || `${end.tools} tool${end.tools === 1 ? '' : 's'}`}`);
    tell();
  }

  async function switchOff(real, name) {
    const key = keyOf(real, name), { [name]: was, ...rest } = sumsIn(chosen()[real]);
    const wasThere = [starts.has(key), typeof was === 'string', failures.delete(key)].some(Boolean);
    starts.get(key)?.abort();
    starts.delete(key);
    try { if (typeof was === 'string') await keep(real, { servers: rest }); } catch (e) { log(because(`The MCP server ${oneLine(name)}: the switch can't be kept`, e)); }
    await inTurn(async () => { if (!sumOf(sumsIn(chosen()[real]), name)) await io.unlink(keptFile(home, real, name)).catch(() => {}); });
    if (wasThere) tell();
  }

  /**
   * Switches a repo's server on or off; it comes once that is done, and never rejects. Off is at once, also while it is
   * being started. On starts it: where it answers it is on, and else its row says why, until the next click.
   */
  async function switchServer(real, name, on) {
    if (isOver) return;
    try {
      if (!on) return await switchOff(real, name);
      const repo = repoOf(real), server = repo?.servers.find((one) => one.name === name);
      if (server && !server.why && !starts.has(keyOf(real, name))) await switchOn(repo, server);
    } catch (e) { log(because("An MCP server's switch", e)); }
  }

  /** The window's end: what is being started is stopped, and nothing of it is kept or told. */
  function dispose() {
    isOver = true;
    for (const start of starts.values()) start.abort();
    starts.clear();
  }

  return { hasServers, hasOn, readAnswers, given, rowsOf, switchServer, dispose };
}

module.exports = { createServerSwitches };
