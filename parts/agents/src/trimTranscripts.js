'use strict';
// A big old Claude transcript, trimmed to its last days (note 280). Claude Code writes a session to one file,
// <projects>/<folder>/<id>.jsonl, and only adds to it. As a tab's process starts on a session, the file is cut at the
// newest compaction over so many days old: what came before goes to a file beside it named for the last day in it,
// <id>.jsonl.until-2026-12-08, and the session's own file goes on with the rest, byte for byte. It is cut again once there
// are as many more days to move. The agent is sent only what follows the last compaction, so it sees what it did. The dated
// files are the session's parts: whatever reads a session's history reads them too (readSession). They are found by its id
// in every project's folder: Claude Code moves the session's own file when the session moves to another folder, a
// worktree's say, and they are put beside it again once a day (tidy).
//
// No VS Code dependency, and no other part of this extension.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { pipeline } = require('stream');
const { pipeline: pipelined } = require('stream/promises');

const DAY = 86400000, MB = 1024 * 1024;
const LEAST = 5 * MB;                 // less than this isn't worth a file of its own
const LEFT_AFTER = DAY;               // a temporary file this old is one a stopped window left
const GONE_AFTER = 7 * DAY;           // a session missing for this long was deleted
const TIDY_SOON_MS = 90000;           // a window's first tidying: once its start is over
const TIDY_EVERY_MS = DAY;
// a session's own file, <its id>.jsonl, and our names, each with the id in full, as nobody else's has: a part's; a trim's and
// a zip's temporary ones; and <id>.jsonl.no-session, beside its parts, for since when no project has the session. "until" is
// in a part's as a date alone is what a person's own copy of a session may be named for
const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}', ID = `(${UUID})\\.jsonl`, UNTIL = 'until-(\\d{4}-\\d\\d-\\d\\d)(?:-(\\d+))?', GONE = '.jsonl.no-session';
const [OWN, NAME, TEMPORARY, MARK] = ['', `\\.${UNTIL}(\\.gz)?`, `\\.(?:trim|part|next|${UNTIL}\\.gz)\\.tmp`, '\\.no-session'].map((end) => new RegExp(`^${ID}${end}$`));
const ours = (name) => [NAME, TEMPORARY, MARK].some((re) => re.test(name)), WITH_ID = new RegExp(UUID);
/** The session a name is of, by the id in it, when the name is none of ours: its own file's, its folder's, or of what a person made of them, such as a zip or a copy. '' for any other. */
const sessionOf = (name) => (!ours(name) && WITH_ID.exec(name) || [''])[0];
const BESIDES = new RegExp(`^${UUID}(?:\\.(?:[\\w-]+\\.json(?:\\.tmp.*)?|cast))?$`);   // a session's folder, and small files of Claude Code's own beside its file, which it may leave there as one is deleted
const NOT_DONE = new Set(['EACCES', 'EPERM', 'EROFS', 'EXDEV', 'EBUSY']);   // a rename that came back with one of these was not done

/** The settings (agents.trimTranscripts.*), from `get(key)`: on only when set to true; a limit under its least is the default. */
function trimConfig(get) {
  const least = (key, min, other) => { const v = get('trimTranscripts.' + key); return typeof v === 'number' && v >= min ? v : other; };
  // 7 days at least: the cost estimates look back that far, and read no dated file (meter.js)
  return { enabled: get('trimTranscripts.enabled') === true, days: least('days', 7, 7), megabytes: least('megabytes', 5, 20) };
}

// ---- files
/** Of a file itself: null for a link, which is the person's own arrangement and is left as it is. */
const statOf = (file) => { try { const st = fs.lstatSync(file, { bigint: true }); return st.isFile() ? st : null; } catch (_) { return null; } };
/** Whether a file is as it was: the same file, with nothing written to it since. A new file can have a deleted one's number; its ctime, which no program sets, is its own. */
const unchanged = (is, was) => !!is && !!was && ['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs'].every((k) => is[k] === was[k]);
const setWritten = (file, ms) => fs.utimesSync(file, ms / 1000, ms / 1000);
const remove = (file) => { try { fs.unlinkSync(file); } catch (_) { /* gone, or not ours to remove */ } };
/** The day of a time, here: 2026-12-23. */
function dayOf(ms) { const d = new Date(ms), two = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; }

/** The first `size` bytes of a file, a piece at a time: a transcript can be hundreds of MB. */
const bytesOf = (file, size = Infinity) => fs.createReadStream(file, { highWaterMark: MB, end: size - 1 });
/** The lines in a stream of bytes, without their newline. */
async function* linesOf(stream) {
  let rest = [];
  for await (const chunk of stream) {
    let from = 0;
    for (let at = chunk.indexOf(10); at >= 0; at = chunk.indexOf(10, from)) {
      const line = chunk.subarray(from, at);
      yield rest.length ? Buffer.concat([...rest, line]) : line;
      rest = []; from = at + 1;
    }
    if (from < chunk.length) rest.push(chunk.subarray(from));
  }
  if (rest.length) yield Buffer.concat(rest);
}

/** Adds bytes `at` to `end` of one open file to another. */
async function copy(from, to, at, end) {
  const piece = Buffer.allocUnsafe(Math.min(MB, end - at));
  while (at < end) {
    const { bytesRead } = await from.read(piece, 0, Math.min(piece.length, end - at), at);
    if (!bytesRead) throw new Error('it ends sooner than it did');
    await to.writeFile(piece.subarray(0, bytesRead));
    at += bytesRead;
  }
}

// ---- where a transcript is cut
// What a cut does with each kind of line is what Claude Code does at its own (CLAUDE_CODE_TRANSCRIPT_LOCAL_GC, which cuts at
// the last compaction and keeps nothing of what it cuts off; read in the 2.1.321 program). The conversation and SPENT go,
// unless a line after the cut needs them. Of LAST, the last of a kind is what counts. Any other line stays, as it adds to
// the ones before it, or isn't known here.
const TALK = new Set(['user', 'assistant', 'system', 'attachment']);
const SPENT = new Set(['progress', 'file-history-snapshot', 'file-history-delta', 'last-prompt', 'continued-in', 'resume-head-vouch', 'api-request-shape', 'api-request-blob', 'api-request']);
const LAST = new Set(['summary', 'custom-title', 'ended-by-model', 'ai-title', 'tag', 'relocated', 'agent-name', 'agent-color', 'agent-setting', 'pr-link',
  'bridge-session', 'history-suppression', 'attribution-snapshot', 'mode', 'permission-mode', 'isolation-latch', 'session-owner', 'dev-mods', 'atis-latch',
  'tools-used', 'worktree-state', 'cost-state', 'queue-operation', 'observer-ref', 'repl-mode']);
const COMPACTION = Buffer.from('"compact_boundary"');   // as a value; in text it would be escaped

/** What a line, at bytes `at` to `end`, is to a cut: `id`, and `on` for the message before it; `key`, of the ones whose last counts. */
function rowOf(line, at = 0, end = 0) {
  const row = { at, end, stays: false }; let o = null;
  try { o = JSON.parse(line.toString('utf8')); } catch (_) { /* torn: it stays */ }
  const type = o && o.type;
  if (TALK.has(type)) {
    Object.assign(row, { id: o.uuid, on: o.parentUuid, side: o.isSidechain === true, time: Date.parse(o.timestamp) });
    if (type === 'system' && o.subtype === 'compact_boundary') row.compaction = o.compactMetadata || {};
  } else if (LAST.has(type)) row.key = `${type} ${type === 'summary' ? o.leafUuid : o.sessionId}`;
  else if (SPENT.has(type)) row.of = o.messageId;       // a message's file versions, say
  else row.stays = true;
  return row;
}

/** Whether a line is a compaction of the session's own conversation, not a sub-agent's, from before the time `before`. */
const isPlace = (r, before) => !!r.compaction && !r.side && r.time < before;

/** The messages a compaction keeps word for word, by id: each is named, or, by an older Claude Code, the first and the last of a run. */
function keptBy({ preservedMessages: named, preservedSegment: run }, by) {
  const list = (v) => (Array.isArray(v) ? v : []), out = new Set();
  if (named) return [...list(named.uuids), ...list(named.allUuids)];
  for (let id = run && run.tailUuid; id && !out.has(id); id = id === run.headUuid || !by.has(id) ? null : by.get(id).on) out.add(id);
  return [...out];
}

/**
 * The lines before the compaction at line `c` that a cut there must leave in the session's file. Null when it can't be cut
 * there: the conversation itself goes back before it, after a rewind.
 */
function needed(rows, by, c) {
  const before = rows.slice(0, c), rest = rows.slice(c), ids = new Set(), later = new Set(); let last = null;
  for (const r of rest) {
    if (r.compaction) for (const id of keptBy(r.compaction, by)) ids.add(id);
    if (r.key) later.add(r.key);
    if (r.id && !r.side) last = r;
  }
  // the conversation as it is resumed, from its last message back: to a compaction, or to a message one of them keeps
  let id = last && last.id;
  for (let n = rest.length; n && by.has(id) && by.get(id).at >= rows[c].at; n--) id = by.get(id).on;
  if (by.has(id) && !ids.has(id)) return null;
  for (const r of rest) if (r.on) ids.add(r.on);
  const lastOf = new Map(before.filter((r) => r.key && !later.has(r.key)).map((r) => [r.key, r]));
  return before.filter((r) => r.stays || ids.has(r.id) || ids.has(r.of) || (r.key && lastOf.get(r.key) === r));
}

/**
 * Where a transcript is cut, given its lines (rowOf): at its newest compaction from before the time `before`, or, where it
 * can't be cut there, an earlier one. `at`: the byte the session's file goes on from; `kept`: the lines before it that stay
 * too; `time`: the last time in what goes. Null when there is no such place, or too little before it.
 */
function placeToCut(rows, before) {
  const by = new Map(rows.filter((r) => r.id).map((r) => [r.id, r]));
  for (let c = rows.length - 1; c > 0; c--) {
    if (!isPlace(rows[c], before)) continue;
    const { time, at } = rows[c];
    const kept = needed(rows, by, c); if (!kept) continue;
    if (kept.reduce((n, r) => n - (r.end - r.at), at) < LEAST) return null;
    let i = c; while (i > 0 && !(rows[i - 1].time <= time)) i--;   // a compaction can come days after the last words before it
    return { at, kept, time: i ? rows[i - 1].time : time };
  }
  return null;
}

/** Whether a transcript may be cut at all: it has a compaction from before `before`, with enough before it. Few are: only then is every line parsed. */
async function mayCut(file, size, before) {
  let at = 0;
  for await (const line of linesOf(bytesOf(file, size))) {
    if (at >= LEAST && line.includes(COMPACTION) && isPlace(rowOf(line), before)) return true;
    at += line.length + 1;
  }
  return false;
}

/**
 * Trims the transcript `file`, a session's own, when it is over `megabytes` and has a compaction over `days` old. One with
 * a dated file waits until the next one has `days` days in it, so a session leaves one in so many days at most. Called
 * before a process starts on it. Null when there is nothing to do, or not now: another window is at it, or it was just written to.
 * Throws when it can't be done. Whichever way it goes, or stops, nothing is lost: the session's file is as it was, or trimmed
 * with what went from it in a dated file.
 * @returns {Promise<{ part: string, day: string, was: number, is: number }|null>} the dated file, its day, and the
 *   transcript's size before and after
 */
async function trim(file, { enabled, days, megabytes }, { now = Date.now() } = {}) {
  const was = statOf(file), size = was ? Number(was.size) : 0, before = now - days * DAY;
  if (!enabled || !OWN.test(path.basename(file)) || size <= megabytes * MB) return null;
  const last = (await keptOf(file)).at(-1);
  /** Whether a dated file up to a time has `days` days in it, after the last one: by the days in their names. */
  const enough = (ms) => !last || Date.parse(dayOf(ms)) - Date.parse(last.day) >= days * DAY;
  if (!enough(before) || !(await mayCut(file, size, before))) return null;   // no cut is later than `before`
  const rows = []; let end = 0;
  for await (const line of linesOf(bytesOf(file, size))) rows.push(rowOf(line, end, end = Math.min(end + line.length + 1, size)));
  const cut = placeToCut(rows, before); if (!cut || !enough(cut.time)) return null;

  const mode = Number(was.mode) & 0o777, day = dayOf(cut.time), [lock, part, next] = ['trim', 'part', 'next'].map((n) => `${file}.${n}.tmp`);
  try { fs.closeSync(fs.openSync(lock, 'wx', 0o600)); } catch (err) { if (err.code === 'EEXIST') return null; throw err; }
  const open = [];
  try {
    if (!unchanged(statOf(file), was)) return null;   // trimmed by another window while it was read here, say
    for (const [f, how] of [[part, 'w'], [next, 'w'], [file, 'r']]) open.push(await fs.promises.open(f, how, mode));
    const [older, newer, from] = open;
    await copy(from, older, 0, cut.at);
    for (const r of cut.kept) await copy(from, newer, r.at, r.end);
    await copy(from, newer, cut.at, size);
    for (const f of [older, newer]) { await f.chmod(mode); await f.sync(); }   // on the disk before the whole one goes
    const { size: is } = await newer.stat();
    setWritten(part, cut.time); setWritten(next, Number(was.mtimeMs));   // the sessions list, and Claude Code's cleanup, go by when it was written
    // nothing is waited for between this look and the change
    if (!unchanged(statOf(file), was)) return null;
    const dated = nameFor(file, day, 1);
    fs.renameSync(part, dated);
    // after any other error it may have been done all the same (a network disk whose answer was lost): the dated file stays
    try { fs.renameSync(next, file); } catch (err) { if (NOT_DONE.has(err.code)) remove(dated); throw err; }
    // a line another process wrote at that very moment went to the old file, which is still open here
    const { size: late } = await from.stat();
    if (late > size) { const to = await fs.promises.open(file, 'a'); open.push(to); await copy(from, to, size, late); }
    return { part: dated, day, was: size, is };
  } finally {
    for (const f of open) await f.close().catch(() => {});
    for (const f of [part, next, lock]) remove(f);
  }
}

// ---- the dated files
const projectsOf = (live) => path.dirname(path.dirname(live));

/**
 * The name for the `n`th part of a day, `-2` and so on after its first, or the first one after it that isn't taken, zipped
 * or not. The numbers say their order: 1.1.56 could make more than one of a day. Only the holder of the session's lock names one.
 */
function nameFor(live, day, n) {
  for (;; n++) {
    const name = `${live}.until-${day}${n > 1 ? '-' + n : ''}`;
    if (!fs.existsSync(name) && !fs.existsSync(name + '.gz')) return name;
  }
}
/** Puts a part beside its session's own file, `live`, which is in another project's folder now. Returns where the part is then: where it was, when it can't be moved (that folder is on another disk, say) or is a link. */
function beside(p, live) {
  const lock = `${live}.trim.tmp`; if (!statOf(p.file)) return p.file;
  try { fs.closeSync(fs.openSync(lock, 'wx', 0o600)); } catch (_) { return p.file; }   // a trim is at it, say
  try { const to = nameFor(live, p.day, p.n) + (p.zipped ? '.gz' : ''); fs.renameSync(p.file, to); return to; } catch (_) { return p.file; } finally { remove(lock); }
}

/**
 * What is in every project's folder. `folders`: [its path, the names in it], one that is a link to another only once.
 * `whole` is false when some folder can't be read: what isn't in the others may be there, on a disk that is away, say.
 */
async function foldersOf(projects) {
  const folders = new Map(); let names = [], whole = true;
  try { names = await fs.promises.readdir(projects); } catch (_) { whole = false; }
  for (const n of names) {
    const dir = path.join(projects, n);
    try { const real = await fs.promises.realpath(dir); if (!folders.has(real)) folders.set(real, [dir, await fs.promises.readdir(dir)]); } catch (err) {
      if (err.code === 'ENOTDIR') continue;   // a file
      try { fs.lstatSync(dir); whole = false; } catch (e) { if (e.code !== 'ENOENT') whole = false; }   // one deleted meanwhile is no matter
    }
  }
  return { folders: [...folders.values()], whole };
}
/** Every name in these folders and in the ones below them, no link followed. `whole` is false when some folder can't be read. */
async function namesBelow(folders) {
  const names = []; let whole = true;
  const read = async (dir) => {
    let all = []; try { all = await fs.promises.readdir(dir, { withFileTypes: true }); } catch (_) { whole = false; }
    for (const e of all) { names.push(e.name); if (e.isDirectory()) await read(path.join(dir, e.name)); }
  };
  for (const [dir] of folders) await read(dir);
  return { names, whole };
}
/** The parts in these folders, by session, oldest first: id -> [{ file, id, day, n, zipped }]. */
function partsIn(folders) {
  const out = new Map();
  for (const [dir, names] of folders) for (const name of names) {
    const m = NAME.exec(name); if (!m) continue;
    if (!out.has(m[1])) out.set(m[1], []);
    out.get(m[1]).push({ file: path.join(dir, name), id: m[1], day: m[2], n: Number(m[3] || 1), zipped: !!m[4] });
  }
  for (const list of out.values()) list.sort((a, b) => (a.day === b.day ? a.n - b.n : a.day < b.day ? -1 : 1));
  return out;
}
/** Every session's parts, whichever project's folder each is in (partsIn). */
async function keptBySession(projects) { return partsIn((await foldersOf(projects)).folders); }
/** The parts of the session whose file is `live`, oldest first. */
async function keptOf(live) { return (await keptBySession(projectsOf(live))).get(path.basename(live, '.jsonl')) || []; }

/** Runs `fn` with a file, or, for a part that was zipped since it was listed, with its zip. */
async function orZipped(file, fn) {
  try { return await fn(file); } catch (err) { if (err.code !== 'ENOENT' || file.endsWith('.gz') || !NAME.test(path.basename(file))) throw err; return fn(file + '.gz'); }
}
/** The lines of a part, zipped or not, or of a session's own file, as text. Throws, to whoever reads them, when it can't be read. */
async function* readLines(file) {
  const [f, zipped] = await orZipped(file, async (from) => [await fs.promises.open(from), from.endsWith('.gz')]), bytes = f.createReadStream({ highWaterMark: MB });
  const stream = zipped ? pipeline(bytes, zlib.createGunzip({ chunkSize: MB }), () => { /* whoever reads it is told */ }) : bytes;
  for await (const line of linesOf(stream)) yield line.toString('utf8');
}
/** All the lines of the session whose file is `live`, its parts' first; a line a cut left in both comes twice. A part that can't be read is passed over. */
async function* readSession(live) {
  for (const p of await keptOf(live)) { try { yield* readLines(p.file); } catch (_) { /* what the others say, then */ } }
  yield* readLines(live);
}

/**
 * Gives `to`, a copy just made of a session, that session's parts, under its own id: a copy has the older conversation
 * nowhere else, and the first one's parts go with the first one. The same files under another name, where the disk can do
 * that. All of them, or none and an error.
 */
async function copyKept(parts, to) {
  const made = [];
  try {
    for (const p of parts) {
      await orZipped(p.file, async (from) => {
        const as = path.join(path.dirname(from), to + path.basename(from).slice(p.id.length));
        try { await fs.promises.link(from, as); } catch (_) { await fs.promises.copyFile(from, as, fs.constants.COPYFILE_EXCL); }
        made.push(as);
      });
    }
  } catch (err) { for (const f of made) remove(f); throw err; }
}

/**
 * The dated file that has what led to a message of the session whose file is `live`, when that went with a trim: the
 * message is one that the compaction the file was cut at keeps, so it stands before that one. '' for any other message.
 */
async function leadTrimmed(live, uuid) {
  const parts = await keptOf(live); if (!parts.length) return '';
  for await (const line of linesOf(bytesOf(live))) {
    const r = rowOf(line);
    if (r.compaction && !r.side) break;
    if (r.id === uuid) return parts[parts.length - 1].file;
  }
  return '';
}

/** How big a session's file is, and its parts, in words: "21 MB, and 2 dated files up to 2026-12-08". '' when its size isn't known. */
function sizeText(bytes, parts = []) {
  if (!(bytes >= 0)) return '';
  const mb = bytes / MB, size = mb >= 10 ? `${Math.round(mb)} MB` : mb >= 0.1 ? `${mb.toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;
  return size + (parts.length ? `, and ${parts.length} dated file${parts.length > 1 ? 's' : ''} up to ${parts[parts.length - 1].day}` : '');
}
/**
 * Deletes the parts of a session that was deleted, unless a file of that session is in some project's folder, or below it,
 * still, its own or one a person made of it: they are that one's parts too. What can't be read doesn't keep them.
 */
async function removeKept(projects, id) {
  const { folders } = await foldersOf(projects), parts = partsIn(folders).get(id); if (!parts) return;
  const left = (n) => sessionOf(n) === id && !BESIDES.test(n);
  if (!(await namesBelow(folders)).names.some(left)) for (const p of parts) remove(p.file);
}

/**
 * What an agent is told of its session's parts, from a hook's input: the summary a compaction leaves names the session's
 * own file as the full transcript. '' when it has none, or for a sub-agent.
 */
async function told(input) {
  const { session_id: id, transcript_path: file, agent_id: agent } = input || {};
  if (agent || typeof file !== 'string' || path.basename(file) !== id + '.jsonl') return '';
  const parts = (await keptOf(file)).map((p) => p.file); if (!parts.length) return '';
  const list = parts.length > 4 ? [parts[0], `(${parts.length - 2} more)`, parts[parts.length - 1]] : parts;
  return `Agentic Works keeps the older part of this session's transcript apart. ${file} has the last days only. What came before is in these files, oldest first, each named for the last day in it:\n${list.join('\n')}\nLook there for anything older that you need. Each is compressed within a day, with .gz added to its name: read it with gzip -dc then. This lists them all, wherever they are by then: ls ${projectsOf(file)}/*/${id}.jsonl.until-*`;
}

// ---- once a day
/** Zips a part, as old as it was and read by whom it was, once what is in the zip was read back and is the same. One that changes meanwhile is left, and so is one with a zip of its name beside it, which may be another's. */
async function zip(file) {
  const tmp = file + '.gz.tmp', was = statOf(file), sum = crypto.createHash('sha256'), back = crypto.createHash('sha256');
  if (!was || fs.existsSync(file + '.gz')) return;   // a link, or gone since
  const through = async function* (source) { for await (const b of source) { sum.update(b); yield b; } };
  try {
    await pipelined(fs.createReadStream(file), through, zlib.createGzip(), fs.createWriteStream(tmp, { flags: 'wx', mode: 0o600 }));
  } catch (err) { if (err.code !== 'EEXIST') remove(tmp); return; }   // there already: another window's
  try {
    const f = await fs.promises.open(tmp, 'r+'); try { await f.chmod(Number(was.mode) & 0o777); await f.sync(); } finally { await f.close(); }   // on the disk before the original goes
    await pipelined(fs.createReadStream(tmp), zlib.createGunzip(), async (source) => { for await (const b of source) back.update(b); });
    setWritten(tmp, Number(was.mtimeMs));
    if (sum.digest('hex') !== back.digest('hex') || !unchanged(statOf(file), was)) throw new Error('changed');
    fs.renameSync(tmp, file + '.gz'); fs.unlinkSync(file);
  } catch (_) { remove(tmp); }   // tomorrow, then
}

/**
 * The parts kept in order, now and then: each is put beside its session's own file and zipped, and those of a session of
 * which nothing else has been in any project's folder, or below it, for a week are deleted, as Claude Code deletes a session
 * not used for a while. An empty file (GONE) says since when. Before they go, `known(id)` says whether Claude Code has the
 * session all the same. Never throws.
 */
async function tidy(projects, { now = Date.now(), known = async () => false } = {}) {
  const { folders, whole } = await foldersOf(projects); if (!folders.some(([, names]) => names.some(ours))) return;
  const below = await namesBelow(folders), left = new Set(below.names.map(sessionOf));
  const sure = whole && below.whole && folders.some(([, names]) => names.some((n) => OWN.test(n)));   // what isn't there is gone
  const has = async (id) => { try { return await known(id); } catch (_) { return true; } };   // it may, when it can't be asked
  for (const [dir, names] of folders) {
    const there = (name) => path.join(dir, name), parts = partsIn([[dir, names]]);
    const since = (name) => { const st = statOf(there(name)); return st ? now - Number(st.ctimeMs) : 0; };   // whatever date a file was given
    for (const n of names) {
      const [, id] = MARK.exec(n) || [];
      if (id ? left.has(id) || !parts.has(id) : TEMPORARY.test(n) && since(n) > LEFT_AFTER) remove(there(n));
    }
    for (const [id, list] of parts) {
      const gone = id + GONE, own = folders.filter(([, all]) => all.includes(id + '.jsonl')).map(([d]) => d), elsewhere = whole && own.length === 1 && own[0] !== dir;
      if (sure && !left.has(id)) {
        if (!names.includes(gone)) { try { fs.writeFileSync(there(gone), '', { mode: 0o600 }); } catch (_) { /* tomorrow, then */ } }
        else if (since(gone) > GONE_AFTER && !(await has(id))) { for (const p of list) remove(p.file); remove(there(gone)); continue; }
      }
      for (const p of list) { const file = elsewhere ? beside(p, path.join(own[0], id + '.jsonl')) : p.file; if (!p.zipped) await zip(file); }
    }
  }
}

/** The parts kept in order while a window is open: a while after it starts, then daily. `projects()`: the projects folder; `known`: tidy's. Returns what stops it. */
function tidyDaily(projects, known) {
  const run = () => tidy(projects(), { known }), soon = setTimeout(run, TIDY_SOON_MS), daily = setInterval(run, TIDY_EVERY_MS);
  for (const t of [soon, daily]) if (t.unref) t.unref();
  return () => { clearTimeout(soon); clearInterval(daily); };
}

module.exports = { trimConfig, trim, keptBySession, keptOf, readLines, readSession, copyKept, leadTrimmed, sizeText, removeKept, told, tidy, tidyDaily, DAY, MB, TIDY_SOON_MS, TIDY_EVERY_MS };
