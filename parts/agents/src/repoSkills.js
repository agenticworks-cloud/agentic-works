'use strict';
// Which repos a chat gets, and what each of them has (note 253, "Which repos a chat gets"). A clone is a repo directly
// in a workspace: `path` is its folder as the workspace has it, which people and Claude are told, and `real` its real
// path, which clones are compared by.
// Every call of the disk goes through `io`, one after another within a workspace: each workspace on a drive that hangs
// holds one of Node's four threads then, not all. Only copyOf's calls block: they are of the chat's own folder, which
// its tab and Claude Code need anyway. Names are compared letter by letter, as Claude Code does, and sorted the same
// way: the order doesn't depend on the computer's language.
const fs = require('fs');
const path = require('path');
const { NOT_READ, isNotThere, readCopy } = require('./keepCopies');
const { MAX_BYTES } = require('./repoCopies');
const { copyOf } = require('./searchViews');

/**
 * Claude Code's own names (2.1.351): its skills, which are a text for Claude, the commands that it carries out itself,
 * with their second names, and its sub-agents. By `fork` Claude starts itself again: a sub-agent that a tab gives by
 * that name takes its place (tried).
 */
const OWN = Object.freeze({
  skills: new Set(['batch', 'claude-api', 'claude-approvals', 'code-review', 'dataviz', 'debug', 'deep-research', 'doctor', 'eval-builder',
    'fewer-permission-prompts', 'init', 'insights', 'keybindings-help', 'loop', 'plugin-authoring', 'run', 'run-skill-generator', 'schedule',
    'security-review', 'simplify', 'team-onboarding', 'update-config', 'verify', 'workflow-authoring']),
  commands: new Set(['agents', 'auto-mode-setup', 'autocompact', 'clear', 'color', 'compact', 'config', 'context', 'effort', 'fast', 'focus',
    'goal', 'heapdump', 'list-agents', 'mcp', 'model', 'output-style', 'recap', 'reload-plugins', 'reload-skills', 'rename', 'usage',
    '__remote-workflow', 'workflow-launch-exec', 'reset', 'new', 'cost', 'stats', 'settings', 'name', 'peers']),
  agents: new Set(['claude', 'Explore', 'fork', 'general-purpose', 'Plan', 'statusline-setup', 'web-fetch']),
});

const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
/** A folder's real path; its own where the disk gives none, as some drives of Windows do. */
const realOf = (at, io) => io.realpath(at).catch(() => at);

/**
 * For an error of the disk that says there is `nothing` for us: it isn't there, or it is of another kind, or we have no
 * right to it. Any other may be over the next time, and is thrown: what is missing from a list has its copy deleted,
 * and a repo whose address is missing passes for another one.
 */
const orElse = (nothing) => (e) => {
  if (isNotThere(e) || ['EACCES', 'EPERM', 'EISDIR'].includes(e.code)) return nothing;
  throw e;
};
const entriesOf = (at, io) => io.readdir(at, { withFileTypes: true }).catch(orElse([]));
const isFolder = (at, io) => io.stat(at).then((s) => s.isDirectory(), orElse(false));
const isFile = (at, io) => io.stat(at).then((s) => s.isFile(), orElse(false));

// ---- a repo's address

/**
 * Where the address of a repo leads, the same for each way to write it: 'github.com/acme/server'. '' for none, for one
 * that leads elsewhere from each clone (../server), and for one that isn't well-formed. What else an address may have,
 * such as a password or a token, isn't in the answer. An `@` after the host isn't well-formed: what stands before it
 * may be a part of a password.
 */
function originKey(address) {
  const said = address.toLowerCase();
  // AWS's codecommit::region://profile@repo; a URL; git@host:path, which is ssh's short form; a folder
  const [, host, place] = /^([a-z\d]+::[a-z\d-]+):\/\/(?:[^/?#@]*@)?([^?#@]+)$/.exec(said)
    ?? /^[a-z][a-z\d+.-]*:\/\/(?:[^/?#]*@)?([^/?#@:]*)(?::\d*)?(\/[^?#@]*)(?:[?#][^@]*)?$/.exec(said)
    ?? /^(?:[^/]*@)?([^/@:]+):(?!\/\/)([^@]*)$/.exec(said) ?? /^()(\/.*)/.exec(said) ?? [];
  const to = (place ?? '').split('/').filter(Boolean).join('/').replace(/\/?\.git$/, '');
  return to && `${host}/${to}`;
}

/**
 * The address in a git config that `origin` is fetched from; '' for none. A remark may follow it, from a `#` or a `;`
 * that isn't in quotes. With an `@` in that nothing of the line is taken: the sign may stand in a password. Capitals
 * count in the remote's own name alone.
 */
function originIn(config) {
  let isOrigin = false;
  for (const line of config.split('\n')) {
    if (/^\s*\[/.test(line)) isOrigin = /^\s*\[(\w+)\s+"origin"\s*\]/.exec(line)?.[1].toLowerCase() === 'remote';
    const [, value = '', behind] = (isOrigin && /^\s*url\s*=((?:"[^"]*"|[^"#;])*)(.*)/i.exec(line)) || [];
    const address = value.replaceAll('"', '').trim();
    if (address) return behind.includes('@') ? '' : address;
  }
  return '';
}

/**
 * Where a checkout's `origin` leads, as originKey has it. Its `.git` has the config, or is a file that names the folder
 * that does, as in a submodule. A worktree's names one that names it (`commondir`).
 */
async function originOf(checkout, io) {
  const read = (...at) => io.readFile(path.resolve(...at), 'utf8').catch(orElse(''));
  let config = await read(checkout, '.git', 'config');
  const named = !config && /^gitdir:(.*)/.exec(await read(checkout, '.git'))?.[1].trim();
  if (named) {
    const folder = path.resolve(checkout, named);
    config = await read(folder, (await read(folder, 'commondir')).trim(), 'config');
  }
  return originKey(originIn(config));
}

// ---- the workspaces looked through

const BEGUN = /\.(?:agentic-works|gannet)-partial(?:-\d+)?$/;      // what Repos, or an older one, is still cloning

/**
 * The clone at a folder; null where there is none, or none that a chat could get anything from. One without words, that
 * is with neither a `.claude` nor a `.cursor/skills`, may still name MCP servers: then both `claude` and `cursor` are
 * false.
 */
async function cloneAt(folder, workspace, io) {
  if (!await isFolder(path.join(folder, '.git'), io)) return null;
  const claude = await isFolder(path.join(folder, '.claude'), io), cursor = await isFolder(path.join(folder, '.cursor', 'skills'), io);
  if (!claude && !cursor && !await isFile(path.join(folder, '.mcp.json'), io) && !await isFile(path.join(folder, '.cursor', 'mcp.json'), io)) return null;
  return { path: folder, real: await realOf(folder, io), name: path.basename(folder), workspace, origin: await originOf(folder, io), claude, cursor };
}

/** Whether a clone is there for its MCP servers alone. Where its words are concerned it is as if there were none. */
const isForServers = ({ claude, cursor }) => claude === false && cursor === false;

/**
 * An error of the disk at one clone leaves out that clone alone, and for as long as it lasts. Only too many open files
 * says nothing of the clone, and is thrown.
 */
const leaveOut = (e) => {
  if (e.code === 'EMFILE' || e.code === 'ENFILE') throw e;
  return null;
};

/**
 * The clones directly in a workspace, and the workspace itself if it is one. Your `home` is none, though it may have a
 * `.git`: its `.claude` is your own.
 */
async function clonesIn(workspace, { io, home }) {
  const names = (await entriesOf(workspace, io))      // a link is no folder there
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !BEGUN.test(e.name)).map((e) => e.name);
  const clones = [], realHome = await realOf(home, io);
  for (const folder of [workspace, ...names.map((name) => path.join(workspace, name))]) {
    const clone = await cloneAt(folder, workspace, io).catch(leaveOut);
    if (clone && clone.real !== realHome) clones.push(clone);
  }
  return clones.sort(byName);
}

/**
 * One scan of a workspace, in `busy` until it has settled, which `done` tells. Its `answer` is null where it failed,
 * and where it `isLate`: not there within `ms`. What it finds is `known` from then on, also if it is late. One that
 * failed isn't late: the next is waited for. The timer keeps no process alive.
 */
function scan(workspace, { io, ms, busy, known, home }) {
  const it = { isLate: false }, clones = clonesIn(workspace, { io, home }).catch(() => null);
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => { it.isLate = true; resolve(null); }, ms).unref(); });
  it.answer = Promise.race([clones, late]);
  it.done = clones.then((found) => {
    clearTimeout(timer);
    const last = known.get(workspace);
    if (found) known.set(workspace, { clones: found, isLate: it.isLate });
    else if (last) known.set(workspace, { ...last, isLate: false });
    if (busy.get(workspace) === it) busy.delete(workspace);      // not what something else has put there meanwhile
  });
  busy.set(workspace, it);
}

/** Each clone once, by its real path: the first that there is of it. */
function eachOnce(clones) {
  const all = new Map();
  for (const clone of clones) if (!all.has(clone.real)) all.set(clone.real, clone);
  return [...all.values()];
}

/**
 * The clones of the workspaces, by workspace and then by name, each once: under the first that has it. A workspace that
 * doesn't answer within `ms`, or can't be read just now, counts with what is `known` of it: what it last answered. It
 * is among the `silent`, whose files are best left alone. Until its scan has settled it is neither asked nor waited for
 * again; whoever comes while its time isn't over, as when two chats start at once, shares the one answer. Anything else
 * in `busy` at a workspace's path makes it silent too.
 * One whose last answer came late is slow, not dead: that answer is given at once, and it is asked again beside that.
 * @param {string[]} workspaces
 * @param {{ io?: object, ms: number, home: string, known: Map<string, { clones: object[], isLate: boolean }>,
 *   busy: Map<string, { answer: Promise<object[] | null>, isLate: boolean, done: Promise<void> }> }} options
 * @returns {Promise<{ clones: { path: string, real: string, name: string, workspace: string, origin: string,
 *   claude: boolean, cursor: boolean }[], silent: string[] }>}
 */
async function scanClones(workspaces, { io = fs.promises, ms, busy, known, home }) {
  const answers = await Promise.all(workspaces.map(async (workspace) => {
    if (!busy.has(workspace)) scan(workspace, { io, ms, busy, known, home });
    const running = busy.get(workspace), last = known.get(workspace);
    const answer = last?.isLate && running?.isLate === false ? last.clones : await running?.answer;
    return { isSilent: !answer, clones: answer ?? last?.clones ?? [] };
  }));
  return { clones: eachOnce(answers.flatMap((answer) => answer.clones)), silent: workspaces.filter((_, i) => answers[i].isSilent) };
}

/**
 * What each clone is called, by its real path: its folder's name, with as many of the folders above it in front as tell
 * it from the others: `git/server` and `work/server`. For each number of folders it goes once over those that aren't
 * told apart yet, as there may be hundreds.
 */
function namesOf(clones) {
  const names = new Map();      // by path
  let left = [...new Set(clones.map((clone) => clone.path))];
  for (let n = 1; left.length; n++) {
    const isTwice = new Map();      // by name
    for (const at of left) {
      const name = at.split(path.sep).slice(-n).join('/');
      names.set(at, name);
      isTwice.set(name, isTwice.has(name));
    }
    left = left.filter((at) => isTwice.get(names.get(at)));
  }
  return new Map(clones.map((clone) => [clone.real, names.get(clone.path)]));
}

// ---- what a repo has

// each with its folder in `.claude`
const KINDS = [['skill', 'skills'], ['command', 'commands'], ['agent', 'agents']];
const MAX_LOOKED_AT = 1000;      // files and folders below one of the three: a link may make it the whole repo

/**
 * The files of one kind, by their place in `.claude`, with `/`: of each skill its SKILL.md, whether it is there or not,
 * and each Markdown file below `commands` or `agents`. There a link to a folder isn't followed, as it may lead back up.
 * Two that Claude Code doesn't load (tried) aren't among them: a skill in a folder named `synced`, and in a folder of
 * the commands that has a SKILL.md, what else is right in it.
 */
async function filesIn(base, top, io) {
  const files = [], folders = [top];
  let seen = 0;
  for (const folder of folders) {
    const entries = (await entriesOf(path.join(base, folder), io)).sort(byName);
    const only = top === 'commands' ? entries.find((e) => !e.isDirectory() && /^[Ss][Kk][Ii][Ll][Ll]\.md$/.test(e.name)) : undefined;
    for (const e of entries) {
      if (++seen > MAX_LOOKED_AT) return files;
      const rel = `${folder}/${e.name}`;
      if (top === 'skills') files.push(...(e.name === 'synced' ? [] : [`${rel}/SKILL.md`]));
      else if (e.isDirectory()) folders.push(rel);
      else if (rel.endsWith('.md') && (!only || e === only)) files.push(rel);
    }
  }
  return files;
}

/**
 * What Claude Code calls a skill or a command: by its folder, or by its file with the folders before it, `git:sync`.
 * For a SKILL.md among the commands that is the folder too: commands/compact/SKILL.md would be /compact.
 */
const nameOf = (rel) => rel.split('/').slice(1).join(':').replace(/(?::skill)?\.md$/i, '');

const MAX_AGENTS = 100;
const TOO_MANY = `only the first ${MAX_AGENTS} sub-agents of a repository are taken`, TOO_MUCH = 'the sub-agents of a repository may have 1 MB together';

/**
 * The limit of a repo's sub-agents, as each chat is given all of them, whole, as it starts: the first MAX_AGENTS files,
 * and of these no more than MAX_BYTES together. It is asked about one file after another, by its size, and gives why
 * that one is left out, '' if it isn't. One that is too large by itself isn't taken anyway, and counts for nothing.
 */
function agentLimit() {
  let files = 0, bytes = 0;
  return (size) => {
    if (++files > MAX_AGENTS) return TOO_MANY;
    if (size > MAX_BYTES) return '';
    if (bytes + size > MAX_BYTES) return TOO_MUCH;
    bytes += size;
    return '';
  };
}

/** One file as an item; null where it isn't there. One that is left out by the `limit` isn't read. */
async function itemOf(kind, rel, { repo, cache, io, limit }) {
  const file = path.join(repo, '.claude', rel), was = cache.get(file);
  const called = kind === 'agent' ? path.posix.basename(rel, '.md') : nameOf(rel);
  const now = await io.stat(file).catch((e) => (isNotThere(e) ? null : {}));
  // one that can't be looked at just now counts with the size that it had: else others would come in for that time
  const out = now ? limit(now.size ?? was?.size ?? 0) : '';
  if (!out && was && now && now.size === was.size && now.mtimeMs === was.mtimeMs) return was.item;
  const isOwn = kind !== 'agent' && OWN.commands.has(called);
  // without its size and its time in the cache one that is left out is read as soon as it isn't
  const read = now && (out ? { why: out } : isOwn ? { why: `/${called} is a command of Claude Code's own.` } : await readCopy(file, { repo, kind, called, io }));
  if (!read) return null;
  if (was && read.why === NOT_READ) return was.item;
  const { name = called, definition, short = '', description = definition?.description ?? '', when = '', typed = false, left = [], why = '', version, size, mtimeMs } = read;
  // one that isn't taken, for the reason that it had, is the item that it was: another one would be news with each scan
  const item = was && read.why === was.item.why ? was.item : { kind, rel, file, name, short, description, when, typed, left, why, ...(version && { version }), ...(definition && { definition }) };
  cache.set(file, { size, mtimeMs, item });
  return item;
}

/**
 * A repo's skills, then its commands, then its sub-agents, each by name. One that isn't taken has a `why`, and its
 * folder's or its file's name. `cache` has each file's item with the size and the time that the file had: it is read
 * again once they differ, and one that can't be read just now stays as it was known. Where a folder can't be listed
 * just now this rejects with that error, and the cache is as it was.
 * @returns {Promise<{ kind: 'skill' | 'command' | 'agent', rel: string, file: string, name: string, short: string,
 *   description: string, when: string, typed: boolean, left: string[], why: string, version?: string,
 *   definition?: object }[]>}
 */
async function readItems({ path: repo }, cache, io = fs.promises) {
  const lists = [], items = [];
  for (const [kind, top] of KINDS) lists.push([kind, await filesIn(path.join(repo, '.claude'), top, io)]);
  for (const [kind, files] of lists) {
    const its = [], limit = kind === 'agent' ? agentLimit() : () => '';
    for (const rel of files) {
      const item = await itemOf(kind, rel, { repo, cache, io, limit });
      if (item) its.push(item);
    }
    items.push(...its.sort(byName));
  }
  return items;
}

// ---- the repos that a chat gets

/**
 * The repo that a chat works in: the folder of its checkout, for a worktree the main checkout, else null, and where its
 * `origin` leads. In no repo it is the chat's folder itself. `here` has the two folders at once, for who can't wait for
 * the rest: once it is `done` it has the origin too, and the paths as the disk writes them, as a clone's `real` is. An
 * origin that can't be read, also at a second try, counts as none: a chat with one repo twice is better off than with
 * no repo.
 */
function hereOf(workdir, { io = fs.promises } = {}) {
  const { path: top, main } = copyOf(workdir), here = { path: top, main, origin: '' }, origin = () => originOf(top, io);
  const rest = async () => {
    here.path = await realOf(top, io);
    here.main = main && await realOf(main, io);
    here.origin = await origin().catch(origin).catch(() => '');
  };
  return { here, done: rest() };
}

/**
 * Which of the clones a chat is `given`, by the note's six rules, and `why` the words of one are kept out: `here`, the
 * chat works in it; `read`, Read is off for it; `off`, its switch is; `copy`, chats have another copy of the repo, the
 * `other`. `on` is what its switch shows. Each clone has its `items`; `chosen` is what a person switched, by `real`.
 * One that is there for its MCP servers alone isn't among them.
 */
function decide(all, { chosen, mayRead, here }) {
  const clones = all.filter((c) => !isForServers(c)), readable = new Set(clones.filter((c) => mayRead(c.path)));
  const isHere = (c) => c.real === here.path || c.real === here.main;
  const isSameRepo = (a, b) => a.origin !== '' && a.origin === b.origin;
  const hasWords = (c) => c.items.some((item) => !item.why);
  // the one of a repo's copies that chats have if nobody chose; where the chat works in one, it is that one
  const firstOf = (c) => {
    if (isSameRepo(c, here)) return clones.find(isHere) ?? here;
    const copies = clones.filter((other) => other === c || (readable.has(other) && isSameRepo(other, c)));
    return copies.find(hasWords) ?? copies.find((other) => other.cursor) ?? copies[0];
  };
  return clones.map((c) => {
    const words = chosen[c.real]?.words, first = firstOf(c);
    const why = isHere(c) ? 'here' : !readable.has(c) ? 'read' : words === false ? 'off' : words === true || first === c ? '' : 'copy';
    const given = !isHere(c) && (words === true || !isSameRepo(c, here));
    return { ...c, given, on: words !== false && why !== 'copy', why, other: why === 'copy' ? first.path : '' };
  });
}

module.exports = { OWN, originKey, eachOnce, scanClones, isForServers, namesOf, readItems, hereOf, decide, MAX_LOOKED_AT, byName, entriesOf };
