'use strict';
// The copies of a repo's skills and commands on disk: a folder of ours for each repo, which a chat that works elsewhere
// is given (note 253, "What a chat gets"). What a copy says is repoCopies.js's; here a file has to be the repo's own,
// also by its real path, and the copies are kept right. Some 300 files are looked at before each message, and mostly
// nothing has changed: so sizes and times are compared, and only what differs is read and made anew. Several windows
// may do that in one folder at the same time.
// Every call of the disk goes through `io`, and none blocks. They go one after another: a drive that hangs holds one of
// Node's four threads then, not all.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { MAX_BYTES, LARGE, skillCopy, agentCopy } = require('./repoCopies');

// A folder of ours has the copies, in `.claude`, and what each of them was made from
const COPIES = '.claude', MADE = '.made.json';
const HALF = /^\..+\.\d+\.\d+$/;      // the name of a file that isn't whole yet (put)
const MINUTE = 60000;
/** Whether an error says that nothing is there. A link that leads nowhere is nothing, and so is one in a circle. */
const isNotThere = (e) => ['ENOENT', 'ENOTDIR', 'ELOOP'].includes(e.code);

// ---- a folder for each repo

// In a path the folders with the name that ours has for the copies, with each `~` that is behind it already
const NAMED_AS_OURS = /(?<=^|[\\/])\.claude~*(?=[\\/]|$)/gi;

/**
 * Our folder for a repo: the repo's own path, below `root`. A drive's letter is there without its colon. A folder
 * `.claude` on the way is `.claude~` there: a repo in one, such as a worktree that Claude Code has made, would be among
 * the copies of the repo above it, and be deleted there. It never ends in a slash, also where the repo is a whole disk,
 * `/` or `D:\`.
 */
const folderFor = (root, repo, p = path) => p.resolve(p.join(root, repo.replace(/^([a-z]):/i, '$1').replace(NAMED_AS_OURS, '$&~')));

/** The repo that a folder of ours is for: folderFor the other way round. */
function repoOf(root, folder, p = path) {
  const rel = p.relative(root, folder).replace(NAMED_AS_OURS, (name) => name.replace(/~$/, ''));
  if (p.sep === '/') return '/' + rel;
  // D:\git, D:\ or \\server\share\git
  return /^[a-z](?:\\|$)/i.test(rel) ? `${rel[0]}:${rel.slice(1) || '\\'}` : `\\\\${rel}`;
}

// ---- a file of the repo

// What the disk didn't do, and may do the next time: until then nothing is deleted
const NOT_READ = "it can't be read", NOT_WRITTEN = "its copy can't be written";

/**
 * A file's text, with the size and the time that it had before it was read: if it is written to meanwhile, the next
 * look finds others. Null where it isn't there. A link has to lead to a file of the repo with the same ending: what
 * else lies in the repo's folder, such as `.env` or `.git/config`, may be there on this computer alone. One that isn't
 * taken has a `why`, and beside it the size and the time where the answer stays the same until they change. Not where a
 * link leads elsewhere or the file can't be read: that can change without them, as when what it leads to is moved.
 */
async function takenText(file, repo, io = fs.promises) {
  try {
    const real = await io.realpath(file), rel = path.relative(await io.realpath(repo), real);
    if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) return { why: 'a link in it leads out of the repository' };
    // in small letters: some disks take SKILL.md for a file that is written SKILL.MD there
    if (path.extname(real).toLowerCase() !== path.extname(file).toLowerCase()) return { why: 'a link in it leads to another kind of file' };
    const stat = await io.stat(real), { size, mtimeMs } = stat;
    const why = !stat.isFile() ? 'not a file' : size > MAX_BYTES ? LARGE : '';
    if (why) return { why, size, mtimeMs };
    const text = await io.readFile(real, 'utf8');
    // if a link was put in its place meanwhile, or in a folder's, these may be another file's words
    return await io.realpath(file) === real ? { text, size, mtimeMs } : { why: NOT_READ };
  } catch (e) {
    return isNotThere(e) ? null : { why: NOT_READ };
  }
}

/**
 * What skillCopy or agentCopy makes of a file, a `why` too, with the file's size and time; else as takenText. The copy
 * tells of `repo`, and the file is `within` that or another checkout of it.
 */
async function readCopy(file, { repo, within = repo, kind, called, io }) {
  const taken = await takenText(file, within, io);
  if (!taken || taken.why) return taken;
  const { text, ...at } = taken;
  return { ...(kind === 'agent' ? agentCopy(text, { repo, file, called }) : skillCopy(text, { kind, repo, file })), ...at };
}

// ---- a copy put in its place, and deleted

/**
 * A folder of ours as one call has it. `isOwn` says whether a folder there, and each above it up to ours, is a real one
 * or isn't there yet: what is behind a link is somebody else's, so nothing is written or deleted there. A link in the
 * place of our folder itself is taken away. Each is looked at once. `gone` has the names of the copies that were
 * deleted, and `left` what a chat may find there beside those with a line in `.made.json`: a copy that couldn't be
 * deleted, or that stays without a line, and a folder that couldn't be listed.
 */
function ourFolder(given, { io, now }) {
  const folder = path.resolve(given), known = new Map();      // with a slash at its end `isOwn` would go up past it
  const look = async (dir) => {
    try {
      const stat = await io.lstat(dir), isLink = dir === folder && stat.isSymbolicLink();
      if (isLink) await io.unlink(dir);
      return isLink || stat.isDirectory();
    } catch (e) { return isNotThere(e); }
  };
  const isOwn = async (dir) => {
    if (!known.has(dir)) known.set(dir, (dir === folder || await isOwn(path.dirname(dir))) && await look(dir));
    return known.get(dir);
  };
  return { folder, top: path.join(folder, COPIES), io, now, isOwn, gone: [], left: [] };
}

let halves = 0;      // that this window has begun: each has a number of its own

/**
 * Puts a text in its place in one step: a reader has the old one or the new one, never a part. `time` is the source's,
 * so that the copies of two windows are alike, and what either notes of them is right. Gives the new one's size and
 * time.
 */
async function put(at, text, { io, isOwn }, time) {
  const dir = path.dirname(at), half = path.join(dir, `.${path.basename(at)}.${process.pid}.${++halves}`);
  if (!await isOwn(dir)) throw new Error('not in a folder of ours');
  try {
    await io.mkdir(dir, { recursive: true, mode: 0o700 });
    await io.writeFile(half, text, { mode: 0o600, flag: 'wx' });      // not through a link by its name
    if (time) await io.utimes(half, time, time);
    const { size, mtimeMs } = await io.stat(half);
    await io.rename(half, at);
    return [size, mtimeMs];
  } catch (e) {
    if (e.code !== 'EEXIST') await io.unlink(half).catch(() => {});      // what is there already isn't this one's
    throw e;
  }
}

/** Deletes a folder and those above it, up to `stop`, each only if it is empty; whether none of them is left. */
async function dropEmpty(dir, stop, io) {
  for (; dir.length > stop.length; dir = path.dirname(dir)) {
    try { await io.rmdir(dir); } catch (e) { if (!isNotThere(e)) return false; }
  }
  return true;
}

/**
 * Deletes a file, or a folder with nothing in it, and the folders below `.claude` that are empty then. Whether it did;
 * null where nothing was there.
 */
async function drop(at, { io, top, isOwn }, isFolder = false) {
  if (!await isOwn(path.dirname(at))) return false;
  try { await (isFolder ? io.rmdir(at) : io.unlink(at)); } catch (e) { return isNotThere(e) ? null : false; }
  await dropEmpty(path.dirname(at), top, io);
  return true;
}

/** Deletes a copy, by its name: it is `gone` then, or `left` if it can't be deleted. */
async function dropCopy(name, ours) {
  const did = await drop(path.join(ours.top, name), ours);
  if (did !== null) ours[did ? 'gone' : 'left'].push(name);
}

/**
 * Whether what stands in a folder of ours, by its path from there with `/`, belongs to it: `.claude` with all in it,
 * and a `.made.json` that isn't whole yet. Else it may be anybody's, such as the folder of a repo below this one.
 */
const belongs = (rel) => rel === COPIES || rel.startsWith(COPIES + '/') || (HALF.test(rel) && rel.startsWith('.' + MADE));

/**
 * All that belongs to a folder of ours but `.made.json`, by its path from there: each file or link, and each folder
 * with nothing in it. Not `.claude` itself, which stays. readdir's own `recursive` would fail as a whole where another
 * window deletes a folder meanwhile.
 */
async function leavesOf(ours, under = '', all = []) {
  const entries = await ours.io.readdir(path.join(ours.folder, under), { withFileTypes: true }).catch((e) => {
    if (!isNotThere(e)) ours.left.push(under);
    return [];
  });
  for (const e of entries) {
    const rel = under + e.name, isFolder = e.isDirectory(), before = all.length;
    if (!belongs(rel)) continue;
    if (isFolder) await leavesOf(ours, rel + '/', all);
    if (all.length === before && (under || !isFolder)) all.push({ rel, isFolder });
  }
  return all;
}

/**
 * Whether less than a minute has passed since the last change to it of any kind (ctime). The other time says nothing:
 * it is the source's before the file is in its place.
 */
const isYoung = (at, { io, now }) => io.lstat(at).then((s) => now - s.ctimeMs < MINUTE, () => true);

/**
 * Deletes the copies that `keep` doesn't name. What another window may just have begun, a file that isn't whole or a
 * folder with nothing in it yet, is left alone until it is a minute old.
 */
async function clear(ours, keep) {
  for (const { rel, isFolder } of await leavesOf(ours)) {
    const at = path.join(ours.folder, rel), name = rel.slice(COPIES.length + 1);
    if (isFolder || HALF.test(path.basename(at))) {
      if (!await isYoung(at, ours)) await drop(at, ours, isFolder);
    } else if (!keep.has(name)) await dropCopy(name, ours);
  }
}

// ---- a repo's copies

/** The text of a `.made.json`, and its lines, by copy. Anything may have written it: its names lead nowhere. */
async function madeIn(folder, io) {
  try {
    const text = await io.readFile(path.join(folder, MADE), 'utf8');
    return { text, files: JSON.parse(text).files ?? {} };
  } catch { return { text: '', files: {} }; }
}

/**
 * A copy's line in `.made.json`, the sizes and the times of its file and of itself, if the copy is still the one that
 * the line tells of; else null, as what something else has put there isn't ours. A link is no copy.
 */
async function lineOf(was, at, io) {
  const copy = was && await io.lstat(at).catch(() => null);
  return copy && copy.size === was[2] && copy.mtimeMs === was[3] ? [was[0], was[1], copy.size, copy.mtimeMs] : null;
}

/**
 * Makes a repo's folder right: a copy of each of `wanted`, and nothing else. `rel` is a copy's place in `.claude`, with
 * `/`, and `made` and `gone` name the copies by it. `failed` says of a file why it has no copy, or only an older one if
 * it was the disk; one that is gone meanwhile isn't in it. Nothing is thrown: what couldn't be done, the next call
 * tries again. `stamp` is the same as long as a chat finds the same there. `repo` and each `file` are told to Claude as
 * they are given; `within` is the checkout that the files are in, where that is another one of the repo.
 * One with `judged` is copied only as somebody has judged it, with the size and the time that its file had then, or
 * null where it couldn't be read whole: then the file isn't opened. Of other words no copy is made, and an older one
 * stays.
 * @param {{ rel: string, file: string, kind: 'skill' | 'command',
 *   judged?: { size: number, mtimeMs: number } | null }[]} wanted
 * @returns {Promise<{ stamp: string, made: string[], gone: string[], failed: { [file: string]: string } }>}
 */
async function keepCopies(given, wanted, { repo, within = repo, io = fs.promises, now = Date.now() }) {
  const ours = ourFolder(given, { io, now }), { folder, top, gone, left } = ours, files = {}, made = [], failed = {};
  // links go first, one in the folder's own place and then those in it: nothing can be made behind them
  await ours.isOwn(folder);
  const was = await madeIn(folder, io);
  await clear(ours, new Set(wanted.map(({ rel }) => rel)));
  // a chat is given it also with no copy in it
  if (await ours.isOwn(folder)) await io.mkdir(top, { recursive: true, mode: 0o700 }).catch(() => {});
  for (const { rel, file, kind, judged } of [...wanted].sort((a, b) => (a.rel < b.rel ? -1 : 1))) {
    const isAsJudged = ({ size, mtimeMs }) => !judged || (size === judged.size && mtimeMs === judged.mtimeMs);
    // a copy names its file, so one that was made of another is none of this one, though with the same size and time. A
    // line has the file at its end, where that isn't the one of this name in the repo's `.claude`
    const usual = path.join(repo, COPIES, rel), named = file === usual ? [] : [file], noted = was.files[rel];
    const isIts = !noted || (typeof noted[4] === 'string' ? noted[4] : usual) === file;
    const at = path.join(top, rel), known = isIts ? await lineOf(noted, at, io) : null, line = known && [...known, ...named];
    const source = line && judged !== null && await io.stat(file).catch(() => null);
    let sizes = source && source.size === line[0] && source.mtimeMs === line[1] ? line : null;
    if (!sizes) {
      try {
        const copy = judged === null ? { why: NOT_READ } : await readCopy(file, { repo, within, kind, io });
        if (copy?.why) failed[file] = copy.why;
        else if (copy && !isAsJudged(copy)) failed[file] = NOT_READ;
        else if (copy) {
          sizes = [copy.size, copy.mtimeMs, ...await put(at, copy.text, ours, new Date(copy.mtimeMs)), ...named];
          // one that comes out as it was isn't new to a chat: the disk may only have failed once at `stat`
          if (!line || sizes.some((n, i) => n !== line[i])) made.push(rel);
        }
      } catch { failed[file] = NOT_WRITTEN; }
    }
    // an error of the disk leaves what is there, and its line if that fits, so that the next call tries again: a skill
    // that goes and comes back would cost a chat its prompt cache twice
    const stays = isIts && [NOT_READ, NOT_WRITTEN].includes(failed[file]);
    if (stays) sizes = line;
    if (sizes) files[rel] = sizes;
    else if (!stays) await dropCopy(rel, ours);      // the copy of a file that is gone, or isn't taken any more
    else if (!await io.lstat(at).then(() => false, isNotThere)) left.push(rel);
  }
  const text = JSON.stringify({ files });
  if (text !== was.text) await put(path.join(folder, MADE), text, ours).catch(() => {});
  const stamp = crypto.createHash('sha256').update(JSON.stringify([text, left.sort()])).digest('hex');
  // one without a name was a link in the place of `.claude`
  return { stamp, made, gone: gone.filter(Boolean), failed };
}

/**
 * Deletes the copies of each repo whose folder isn't there any more, and gives those repos. One that can't be looked
 * at, as on a drive that doesn't answer, may be there. With `all`, as for the folder of another version, it is each
 * repo's, and then `root` itself if it is empty. What can't be deleted yet is left for the next time.
 */
async function sweepCopies(root, { all = false, io = fs.promises, now = Date.now() } = {}) {
  const gone = [];
  const look = async (folder) => {
    const entries = await io.readdir(folder, { withFileTypes: true }).catch(() => []), isRepos = entries.some((e) => e.name === MADE);
    // a repo's copies aren't looked through: no other repo has its folder among them (folderFor)
    for (const e of entries) if (e.isDirectory() && !(isRepos && e.name === COPIES)) await look(path.join(folder, e.name));
    if (!isRepos) return;
    const repo = repoOf(root, folder), ours = ourFolder(folder, { io, now });
    if (!all && !await io.stat(repo).then(() => false, isNotThere)) return;
    await clear(ours, new Set());
    // `.made.json` goes last, as our folder is known by it: not while anything else of ours is left there
    if ((await leavesOf(ours)).length || !await dropEmpty(ours.top, folder, io)) return;
    try { await io.unlink(path.join(folder, MADE)); } catch { return; }
    gone.push(repo);
    await dropEmpty(folder, root, io);
  };
  await look(root);
  if (all) await io.rmdir(root).catch(() => {});
  return gone;
}

module.exports = { NOT_READ, isNotThere, folderFor, repoOf, takenText, readCopy, keepCopies, sweepCopies };
