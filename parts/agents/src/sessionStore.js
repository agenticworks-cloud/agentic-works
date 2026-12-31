'use strict';
// Past sessions and their names, read from each agent's own records. No VS Code dependency.
//
// Perch keeps no list of its own. Claude Code records each session as a JSONL file under ~/.claude/projects/, and a
// name given to one is a line appended to that file; the Agent SDK reads and writes both. Codex records each thread as
// a rollout file under ~/.codex/sessions/YYYY/MM/DD/, and keeps names apart, in ~/.codex/session_index.jsonl: one line
// per naming, never rewritten, so the last line for a thread is its name. A name written here is therefore the name
// the vendor's own clients read, and a name given there is the one shown here.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { newestRollouts } = require('./codexMeter');
const { fallbackNote } = require('./models');
const { phaseState, phaseOf, planOfArgs } = require('./phase');
const { readEnd, piecesOf, traceAt } = require('./claudeEnd');
const { splitAttached, filesTag } = require('./chips');
const { splitAhead, labelOf } = require('./itemLines');
const { carriedOn } = require('./groupWords');
const { readSession, keptBySession, removeKept, copyKept, leadTrimmed } = require('./trimTranscripts');

const MAX_TITLE = 80;
const HEAD_BYTES = 256 * 1024;   // a rollout opens with its instructions; the first message follows within this
const MAX_ROLLOUTS = 300;
const MAX_PAST = 1000;           // entries of an earlier transcript that are shown: the most recent ones
const MAX_RESULT = 4000, MAX_INPUT = 2000;   // what a tool returned and what it was given, as the live transcript cuts them

/** A name as it is stored: one line, no runs of spaces, no longer than a tab can show. '' if nothing is left. */
function cleanTitle(v) { return String(v === undefined || v === null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE).trim(); }

/** How long ago, the way a session list says it: now, 5m, 3h, 12d, 2mo, 1y. */
function ago(then, now = Date.now()) {
  const min = Math.floor(Math.max(0, now - then) / 60000);
  if (min < 1) return 'now';
  if (min < 60) return min + 'm';
  if (min < 24 * 60) return Math.floor(min / 60) + 'h';
  const days = Math.floor(min / (24 * 60));
  if (days < 30) return days + 'd';
  if (days < 365) return Math.floor(days / 30) + 'mo';
  return Math.floor(days / 365) + 'y';
}

// ---- Claude
/** Where Claude Code keeps its sessions: CLAUDE_CONFIG_DIR, else ~/.claude. */
function claudeConfigDir() { return process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'); }
/** The folder of every project's folder of sessions, where the Agent SDK lists them from. */
function claudeProjectsDir(home = claudeConfigDir()) { return path.join(home, 'projects'); }
/** The folder of a directory's sessions: its path with every character but letters and digits made a dash. */
function claudeProjectDir(dir, home = claudeConfigDir()) { return path.join(home, 'projects', String(dir || '').replace(/[^a-zA-Z0-9]/g, '-')); }
/**
 * A finder for the file a Claude session is kept in: in the folder named for the directory it ran in, else in whichever
 * project folder has it (Claude Code shortens a long path's folder name). '' when none has it.
 */
function claudeFiles(home = claudeConfigDir()) {
  let folders = null;
  return (id, dir) => {
    const direct = path.join(claudeProjectDir(dir, home), id + '.jsonl');
    if (fs.existsSync(direct)) return direct;
    if (folders === null) { try { folders = fs.readdirSync(path.join(home, 'projects')); } catch (_) { folders = []; } }
    for (const f of folders) { const p = path.join(home, 'projects', f, id + '.jsonl'); if (fs.existsSync(p)) return p; }
    return '';
  };
}
let sdkLoad = null;
function claudeSdk() { return sdkLoad || (sdkLoad = import('@anthropic-ai/claude-agent-sdk')); }

/**
 * Where to ask the Agent SDK about a Claude session from, given a tab's folder. The SDK finds a session from a folder
 * only among that folder's records and its repository's worktrees', and from no folder among all of them. Claude Code
 * moves a session's record into a worktree's own project folder when the session enters a worktree (EnterWorktree; the
 * record says `relocated`), so asked from the folder the session began in, the SDK found nothing (2026-12-01). The
 * folder is kept when the session is found from it, as Claude Code itself looks there first. `{}`: from no folder.
 */
async function claudeWhere(api, id, dir) {
  if (!dir) return {};
  if (typeof api.getSessionInfo !== 'function') return { dir };
  let hit = null; try { hit = await api.getSessionInfo(id, { dir }); } catch (_) { /* asked from no folder, then */ }
  return hit ? { dir } : {};
}

/** What a tab sent, without the blocks it adds after the message: the files added to it (note 223), the IDE context, the skill pack told (note 251). */
const withoutIde = (v) => String(v === undefined || v === null ? '' : v).split(/<ide_context>|<attached_files>|<codebase_files>|<skill_pack>/)[0].trim();
/** A message without the skill pack telling a tab adds after everything else it sends (note 251): never the user's words. */
const withoutPack = (v) => String(v).replace(/\s*<skill_pack>[\s\S]*?<\/skill_pack>\s*$/, '');
// the file list a tab adds after a message (note 241, step 4): a past message is shown without it
const withoutList = (v) => String(v).replace(/\n\n<codebase_files>\n[\s\S]*?\n<\/codebase_files>/g, '');
/**
 * A Claude session's title from what the Agent SDK says of it (`summary`: the name, else the title Claude Code gives a
 * session itself, else the first prompt), and whether it is a name the user gave. A name holding the context block a tab
 * adds to what it sends is not one: /rename takes what follows it as the name, and a tab once added its block after a bare
 * /rename, so the name was the block (2026-12-01). The record is then taken as having no name, which a named tab gives it
 * again (syncTitle); every title is shown without the block, as a past message is (splitIde).
 * @returns {{title: string, named: boolean}}
 */
function claudeTitle(s) {
  const own = s.customTitle && !String(s.customTitle).includes('<ide_context>') ? s.customTitle : '';
  return { title: cleanTitle(own || withoutIde(s.summary) || withoutIde(s.firstPrompt)), named: !!own };
}

/**
 * A record with a title and no conversation: no first message and no start, in a file small enough that the SDK, which reads
 * 64 KB at each end, has seen all of it. `claude -p --no-session-persistence` has left one a run
 * (Sean, 2026-12-22: 1,655 in a morning filled the sessions list, and the ones he had closed were not in it, nor found
 * by its search).
 */
const titleOnly = (s) => !!s && !s.firstPrompt && !s.createdAt && s.fileSize < 65536;

/** @returns {Promise<object[]>} sessions of this directory, newest first, without the records of a title alone (titleOnly) */
async function listClaude({ dir, limit = 100, sdk, claudeHome } = {}) {
  const api = sdk || await claudeSdk();
  let got = (await api.listSessions({ dir, limit })) || [];
  // some of the newest are none, and there may be sessions after them: all are asked for, once
  if (got.length >= limit && got.some(titleOnly)) got = (await api.listSessions({ dir })) || [];
  got = got.filter((s) => !titleOnly(s)).slice(0, limit);
  const out = [];
  const find = claudeFiles(claudeHome);
  for (const s of got) {
    const { title, named } = claudeTitle(s);
    if (!s.sessionId || !title) continue;
    out.push({ kind: 'claude', id: s.sessionId, title, named, updatedAt: Number(s.lastModified) || 0, file: find(s.sessionId, s.cwd || dir), size: s.fileSize });
  }
  return out;
}

/**
 * One Claude session's title as Claude Code's record has it now: the user's name for it, else the title Claude Code gives a
 * session itself as the conversation goes on, else the first prompt (claudeTitle). Null when there is no record yet.
 * @returns {Promise<{title: string, named: boolean}|null>}
 */
async function titleOfClaude(id, { dir, sdk } = {}) {
  const api = sdk || await claudeSdk();
  if (typeof api.getSessionInfo !== 'function') return null;
  // from the tab's folder, else from no folder (claudeWhere)
  const s = (dir ? await api.getSessionInfo(id, { dir }) : null) || await api.getSessionInfo(id, undefined);
  const t = s ? claudeTitle(s) : null;
  return t && t.title ? t : null;
}

/** Whether Claude Code has a session still, wherever it keeps it: asked before what was trimmed off one is deleted (trimTranscripts.tidy). Throws when the SDK can't say. */
async function claudeKnows(id, { sdk } = {}) { const api = sdk || await claudeSdk(); return !!(await api.getSessionInfo(id)); }

async function renameClaude(id, title, { dir, sdk } = {}) {
  const api = sdk || await claudeSdk();
  const where = await claudeWhere(api, id, dir);
  await api.renameSession(id, title, where.dir ? where : undefined);
}

// ---- Codex
/** The first `bytes` of a file as whole lines. */
function head(file, bytes) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size, n = Math.min(size, bytes);
    const buf = Buffer.alloc(n);
    fs.readSync(fd, buf, 0, n, 0);
    const text = buf.toString('utf8');
    return n < size ? text.slice(0, text.lastIndexOf('\n') + 1) : text;
  } finally { fs.closeSync(fd); }
}

/** Thread names by id. Later lines win. */
function codexNames(home) {
  const names = new Map();
  let text; try { text = fs.readFileSync(path.join(home, 'session_index.jsonl'), 'utf8'); } catch (_) { return names; }
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try { const o = JSON.parse(line); const name = cleanTitle(o && o.thread_name); if (o && typeof o.id === 'string' && name) names.set(o.id, name); } catch (_) { /* a torn line */ }
  }
  return names;
}

/**
 * What the start of a rollout says about its thread: whose it is, where it ran, and the first thing the user wrote.
 * Codex opens a thread with messages of its own in the user's role (the environment, as a tagged block); those are
 * not the user's words.
 * @returns {{ id: string, cwd: string, first: string } | null}  null for a thread that is not the user's own
 */
function parseRolloutHead(text) {
  let meta = null, first = '';
  for (const line of text.split('\n')) {
    if (!line) continue;
    let o; try { o = JSON.parse(line); } catch (_) { continue; }
    const p = o && o.payload;
    if (!p) continue;
    if (o.type === 'session_meta') {
      if (meta) continue;
      if (typeof p.source !== 'string') return null;                          // a sub-agent's thread
      if (p.thread_source && p.thread_source !== 'user') return null;
      meta = { id: String(p.id || p.session_id || ''), cwd: String(p.cwd || '') };
    } else if (o.type === 'response_item' && p.type === 'message' && p.role === 'user' && Array.isArray(p.content)) {
      const said = p.content.filter((c) => c && c.type === 'input_text' && typeof c.text === 'string').map((c) => c.text).join(' ').trim();
      if (!said || said.startsWith('<')) continue;
      first = said.split(/\n<ide_context>|\n<attached_files>|\n<codebase_files>|\n<skill_pack>/)[0].trim();     // what Perch attaches is not part of the message
      break;
    }
  }
  return meta && meta.id ? Object.assign(meta, { first }) : null;
}

/** @returns {object[]} threads of this directory, newest first */
function listCodex({ dir, home = path.join(os.homedir(), '.codex'), limit = 100 } = {}) {
  const names = codexNames(home), out = [];
  let files; try { files = newestRollouts(path.join(home, 'sessions'), MAX_ROLLOUTS); } catch (_) { return out; }
  for (const f of files) {
    if (out.length >= limit) break;
    let got; try { got = parseRolloutHead(head(f.file, HEAD_BYTES)); } catch (_) { continue; }
    if (!got || (dir && got.cwd !== dir)) continue;
    const name = names.get(got.id), title = name || cleanTitle(got.first);
    if (!title) continue;                                                      // nothing was ever said in it
    out.push({ kind: 'codex', id: got.id, title, named: !!name, updatedAt: Math.round(f.mtime), file: f.file, size: f.size });
  }
  return out;
}

function renameCodex(id, title, { home = path.join(os.homedir(), '.codex'), now = Date.now() } = {}) {
  const file = path.join(home, 'session_index.jsonl');
  let lead = '';
  try { const size = fs.statSync(file).size; if (size) { const fd = fs.openSync(file, 'r'); try { const b = Buffer.alloc(1); fs.readSync(fd, b, 0, 1, size - 1); if (b[0] !== 0x0a) lead = '\n'; } finally { fs.closeSync(fd); } } }
  catch (e) { if (e.code !== 'ENOENT') throw e; fs.mkdirSync(home, { recursive: true }); }
  fs.appendFileSync(file, lead + JSON.stringify({ id, thread_name: title, updated_at: new Date(now).toISOString() }) + '\n');
}

// ---- the transcript of a past session, as the events a live one would have produced
const cut = (s, n) => (s.length > n ? { text: s.slice(0, n), truncated: true } : { text: s, truncated: false });
function trimInput(v) {
  let s; try { s = typeof v === 'string' ? v : JSON.stringify(v, null, 1); } catch (_) { return String(v); }
  return s === undefined ? '' : s.length > MAX_INPUT ? s.slice(0, MAX_INPUT) + '…' : v;
}
const isImage = (b) => !!b && (b.type === 'image' || b.type === 'input_image' || b.type === 'local_image');

/** What the user wrote, out of a block of text that Claude Code may have written in the user's name. '' if none of it is the user's. */
function claudeSaid(text) {
  const t = String(text || '').trim();
  const cmd = /<command-name>([^<]*)<\/command-name>/.exec(t);
  if (cmd) { const args = /<command-args>([^<]*)<\/command-args>/.exec(t); return (cmd[1].trim() + ' ' + (args ? args[1].trim() : '')).trim(); }
  if (/^<(system-reminder|local-command-[a-z]+|command-message|command-stdout|task-notification)>/.test(t) || t.startsWith('Caveat: The messages below were generated by the user while running local commands')) return '';
  return t;
}

/**
 * The IDE context perch attaches to a message is not part of what the user wrote: a past message is shown without it,
 * tagged as a live one is, with the file's name and the lines if any. The skill pack told after it is left out too.
 * @returns {{text: string, tag?: string}}
 */
function splitIde(raw) {
  // the files added to the message (note 223) come first, in a block of their own: their names lead the tag
  const { text: said, names } = splitAttached(withoutList(withoutPack(raw || ''))), files = filesTag(names, 0);
  const at = said.indexOf('\n<ide_context>');
  if (at < 0) return Object.assign({ text: said.trim() }, files ? { tag: files } : {});
  const block = said.slice(at);
  const file = /Active file: (.+?)(?: \([^)\n]*\))?\n/.exec(block), sel = /Selection: lines (\d+)-(\d+)/.exec(block);
  const name = file ? path.basename(file[1]) : '';
  const tag = name ? name + (sel ? `:${sel[1]}` + (sel[2] !== sel[1] ? `-${sel[2]}` : '') : '') : 'IDE context';
  return { text: said.slice(0, at).trim(), tag: files ? files + ' · ' + tag : tag };
}

/**
 * The words of Claude Code's notices among a session's records, by their record's uuid: a response its model's safeguards
 * refused, retried on another model. The Agent SDK's reader gives a notice as its place in the conversation only.
 */
function noticesOf(records) {
  const out = new Map();
  for (const o of records) if (o && o.type === 'system' && o.subtype === 'model_refusal_fallback' && typeof o.uuid === 'string') out.set(o.uuid, fallbackNote({ content: o.content, from: o.originalModel, to: o.fallbackModel, scope: o.scope }));
  return out;
}
/**
 * The same from the session's own file, `<id>.jsonl` in one of Claude Code's projects. Empty when there are none, or no file.
 * It is read without blocking, and only the lines that name a notice are made text and parsed.
 */
async function claudeNotices(id, { claudeDir = claudeConfigDir() } = {}) {
  const file = SESSION_ID.test(String(id || '')) ? claudeFiles(claudeDir)(id) : '', records = [];
  try { if (file) for await (const { buf } of piecesOf(file)) for (const l of linesNaming(buf, ['"model_refusal_fallback"'])) records.push(l.record); } catch (_) { /* what was read, then */ }   // as a value; in text it would be escaped
  return noticesOf(records);
}

// a session's id names a file: nothing else does
const SESSION_ID = /^[A-Za-z0-9_-]+$/;
/** The lines of `buf` that hold one of `marks`, in order, each parsed, with where it starts. One that can't be is left out. */
function linesNaming(buf, marks) {
  const lines = new Map();   // where each line to parse starts -> where it ends
  for (const text of marks) {
    const mark = Buffer.from(text);
    for (let at = buf.indexOf(mark); at >= 0;) {
      const nl = buf.indexOf(10, at), end = nl < 0 ? buf.length : nl;
      lines.set(buf.lastIndexOf(10, at) + 1, end);
      at = buf.indexOf(mark, end);
    }
  }
  const out = [];
  for (const [start, end] of [...lines].sort((a, b) => a[0] - b[0])) { try { out.push({ start, record: JSON.parse(buf.toString('utf8', start, end)) }); } catch (_) { /* no record */ } }
  return out;
}

// what a line that can say the phase holds: a Skill call (as a value; in text it would be escaped), a slash command, and an
// SDD ledger a tool call names, for Build's task count
const PHASE_MARKS = ['"Skill"', '<command-name>', '.superpowers/sdd/'];
const CALL_WAITS = 4 * 1024 * 1024;   // a Skill call this near the end of what was read may have its result still to come
const blocksIn = (o) => (o.message && Array.isArray(o.message.content) ? o.message.content.filter(Boolean) : []);
/**
 * The workflow phase of a past Claude session (src/phase.js), from the session's own file: the Agent SDK's reader returns
 * only what follows the last compaction (`compact_boundary`), and the skill that set the phase is often before it. Only the
 * lines that can name a workflow skill are parsed: a Skill call, its result, a slash command; a sub-agent's records
 * (`isSidechain`) are not the main conversation's; and a line naming an SDD ledger, for Build's task count.
 * Undefined when there is no file, null when it has no workflow skill.
 *
 * The file can be hundreds of megabytes. `kept` ({ get(id), set(id, value) }) keeps what was found, and how far the file
 * was read for it: the next time only what was added since is read (note 281). One session is read at a time.
 */
function claudePhase(id, { dir, claudeDir = claudeConfigDir(), kept } = {}) {
  const read = async () => {
    const file = SESSION_ID.test(String(id || '')) ? claudeFiles(claudeDir)(id, dir) : '';
    if (!file) return undefined;
    let was = kept && kept.get(id);
    if (!was || !(was.at > 0) || was.trace !== await traceAt(file, was.at)) was = null;   // none, or another file by now: trimmed, say
    const records = [], waiting = new Map();   // the Skill calls with no result yet: id -> where in the file
    const own = (l) => l.record && !l.record.isSidechain && (l.record.type === 'user' || l.record.type === 'assistant');
    let at = was ? was.at : 0;
    for await (const { buf, at: from } of piecesOf(file, at)) {
      for (const { record, start } of linesNaming(buf, PHASE_MARKS).filter(own)) if (record.type === 'assistant') for (const b of blocksIn(record)) if (b.type === 'tool_use' && b.name === 'Skill' && typeof b.id === 'string') waiting.set(b.id, from + start);
      // then the results of those calls, by their call's id
      for (const { record } of linesNaming(buf, [...PHASE_MARKS, ...[...waiting.keys()].map((x) => JSON.stringify(x))]).filter(own)) {
        records.push(record);
        if (record.type === 'user') for (const b of blocksIn(record)) if (b.type === 'tool_result') waiting.delete(b.tool_use_id);
      }
      at = from + buf.length;
    }
    const state = phaseState(claudeEvents(records), was);
    if (kept) {
      // the next reading begins at a call whose result wasn't there yet, if one is: read twice, the lines after it say the same
      const next = Math.min(at, ...[...waiting.values()].filter((x) => x >= at - CALL_WAITS)), { found } = state, plan = found && planOfArgs(found.args);
      if (!was || next !== was.at) kept.set(id, { at: next, trace: await traceAt(file, next), found: found && Object.assign({ phase: found.phase, skill: found.skill }, plan ? { args: plan } : {}), ledgers: state.ledgers });   // of what the skill was given, the plan's name alone
    }
    return phaseOf(state);
  };
  const phase = phaseReads.then(read).catch(() => undefined);
  phaseReads = phase;
  return phase;
}
let phaseReads = Promise.resolve();

/**
 * Which of `ids`, the messages a tab sent (as `agent.send` gave them), the conversation's file names as taken up: a
 * message's own record, one it was taken up with, or one taken up between two steps of a turn. The queue's own records
 * prove nothing. Only the lines that hold one of the ids are parsed. Empty when there is no file; one that can't be read
 * rejects, for the caller to say so and decide, as "none" would send every message again.
 * @returns {Promise<Set<string>>}
 */
async function claudeHolds(id, ids, { dir, claudeDir = claudeConfigDir() } = {}) {
  const held = new Set(), wanted = new Set((ids || []).filter((x) => typeof x === 'string'));
  if (!wanted.size || !/^[A-Za-z0-9_-]+$/.test(String(id || ''))) return held;
  const file = claudeFiles(claudeDir)(id, dir);
  if (!file) return held;
  let buf; try { buf = await fs.promises.readFile(file); } catch (e) { if (e.code === 'ENOENT') return held; throw e; }
  const lines = new Map();   // where each line to parse starts -> where it ends
  for (const x of wanted) {
    const mark = Buffer.from(JSON.stringify(x));
    for (let at = buf.indexOf(mark); at >= 0;) {
      const nl = buf.indexOf(10, at), end = nl < 0 ? buf.length : nl;
      lines.set(buf.lastIndexOf(10, at) + 1, end);
      at = buf.indexOf(mark, end);
    }
  }
  for (const [s, e] of lines) {
    let o; try { o = JSON.parse(buf.toString('utf8', s, e)); } catch (_) { continue; }
    if (!o) continue;
    const named = o.type === 'user' ? [o.uuid].concat(o.mergedSendUuids || []) : o.type === 'attachment' && o.attachment ? [o.attachment.source_uuid] : [];
    for (const x of named) if (wanted.has(x)) held.add(x);
  }
  return held;
}

// a message's content as blocks, and what the user wrote of its text
const blocksOf = (m) => { const c = m.message.content; return typeof c === 'string' ? [{ type: 'text', text: c }] : Array.isArray(c) ? c : []; };
const saidIn = (blocks) => blocks.filter((b) => b && b.type === 'text').map((b) => claudeSaid(b.text)).filter(Boolean).join('\n');

/**
 * What a usage limit's stop left in a conversation that was carried on (note 232). `left`: Claude Code's own words
 * ('<synthetic>') since the last real answer, when the message that carries on comes after them. `within`: what stands
 * from the first of those to that message, where no turn ends: the stopped turn and its going on are one.
 */
function stoppedSpans(messages) {
  const left = new Set(), within = new Set();
  let own = [], since = [];   // Claude Code's words since the last real answer, and everything from the first of them
  for (const m of messages || []) {
    if (!m || m.parent_tool_use_id || !m.message) continue;
    if (m.type === 'assistant') {
      if (m.message.model !== '<synthetic>') { own = []; since = []; continue; }
      own.push(m);
    } else if (m.type === 'user' && own.length && carriedOn(saidIn(blocksOf(m)))) {
      for (const x of own) left.add(x);
      for (const x of since) within.add(x);
    }
    if (own.length) since.push(m);
  }
  return { left, within };
}

/**
 * @param {object[]} messages  as the Agent SDK returns them
 * @param {Map<string, string>} [notes]  the words of Claude Code's notices, by their record's uuid (claudeNotices): the SDK
 *   returns a notice as its place in the conversation only
 * @param {{turns?: boolean}} [opts]  `turns`: end each turn with `{kind: 'turnEnd', at, session}` (note 221), before the next
 *   prompt and at the end, when the turn has any event. `at` is the uuid of the last message of the main conversation before
 *   it, and `session` its session: where a fork of the answer is cut. A record that starts mid-turn ends that turn too.
 *
 *   The message that carries a stopped conversation on (note 232) is a note, followed by what was taken up with it as the
 *   user's; the refusal before it is left out, and the turn goes on.
 */
function claudeEvents(messages, notes, { turns = false } = {}) {
  const out = [];
  let last = null, from = 0;                            // the last message of the main conversation; where the turn's events begin
  const endTurn = () => { if (turns && out.length > from) out.push(Object.assign({ kind: 'turnEnd' }, last && last.uuid ? { at: last.uuid } : {}, last && last.session_id ? { session: last.session_id } : {})); from = out.length; };
  const { left, within } = stoppedSpans(messages);
  let goingOn = false;   // the message that carries on has no answer yet: the queued ones behind it are in its turn
  for (const m of messages || []) {
    if (m && m.type === 'system') { const text = !m.parent_tool_use_id && notes && m.uuid ? notes.get(m.uuid) : ''; if (text) out.push({ kind: 'note', level: 'warn', text }); continue; }
    // passed over: a sub-agent's own exchange, and what a stop left that was carried on after (stoppedSpans)
    if (!m || m.parent_tool_use_id || !m.message || left.has(m)) continue;
    const blocks = blocksOf(m);
    if (m.type === 'user') {
      let raw = saidIn(blocks);
      const images = blocks.filter(isImage).length, went = carriedOn(raw);
      if (went) {
        goingOn = true;
        out.push({ kind: 'note', text: went.line });
        raw = went.rest.replace(/^<skill_pack>[\s\S]*?<\/skill_pack>/, '').trim();   // told to the new process with this message
      }
      const { text: sent, tag } = splitIde(raw);
      const ahead = splitAhead(sent);   // the TL;DR block sent ahead of his words (note 630): drawn as it was live
      const said = ahead ? [ahead.before, ahead.after].map((x) => x.trim()).filter(Boolean).join('\n\n') : sent;
      if (said || images || tag) { if (!goingOn && !within.has(m)) endTurn(); if (ahead) out.push({ kind: 'tldr', lines: ahead.tldr.lines, label: labelOf(ahead.tldr) }); out.push(Object.assign({ kind: 'user', text: said, queued: false }, images ? { images } : {}, tag ? { tag } : {})); }   // tag: a message of files alone
      for (const b of blocks) if (b && b.type === 'tool_result') {
        const text = Array.isArray(b.content) ? b.content.map((x) => (x && x.text) || '').join('\n') : String(b.content || '');
        out.push(Object.assign({ kind: 'tool_result', id: b.tool_use_id, isError: !!b.is_error }, cut(text, MAX_RESULT)));
      }
    } else if (m.type === 'assistant') {
      goingOn = false;
      const texts = [];
      for (const b of blocks) {
        if (!b) continue;
        if (b.type === 'text' && b.text) texts.push(b.text);
        else if (b.type === 'tool_use') out.push({ kind: 'tool_use', id: b.id, name: b.name, input: trimInput(b.input) });
        else if (b.type === 'thinking' && b.thinking) out.push({ kind: 'thinking', text: b.thinking });
      }
      if (texts.length) out.push({ kind: 'text', text: texts.join('\n') });
    }
    if (m.type === 'user' || m.type === 'assistant') last = m;
  }
  endTurn();
  return out;
}

// ---- what a Codex thread does beyond its own turn: sub-agents, and questions it asks without waiting
// The Codex SDK streams a turn's messages, commands, and edits, but not the sub-agents a turn starts (`spawn_agent` and the
// rest of the `collaboration` tools) nor `request_user_input_async`, a question the agent asks and does not wait for. Both
// are in the thread's rollout file: a sub-agent's life as `SubAgentActivity` items (started, interacted, completed,
// interrupted), its reports as `agent_message` items addressed to `/root` (MESSAGE as it goes, FINAL_ANSWER at the end of
// a task; their text is encrypted, so only the fact of a report can be shown), and the root's calls to it.
const COLLAB_TOOLS = new Set(['spawn_agent', 'send_message', 'followup_task', 'wait_agent', 'list_agents', 'interrupt_agent', 'request_user_input_async']);

/** A sub-agent's name as the transcript shows it: its path under the root (`/root/desk_audio` is `desk_audio`). The root itself is ''. */
function agentName(v) {
  const s = String(v || '').trim();
  if (!s || s === '/root' || s === 'root') return '';
  return s.replace(/^\/?root\//, '');
}

/** Codex's questions ({title, options: [string]}) in the form the question card takes ({question, options: [{label}]}). */
function codexQuestions(list) {
  return (Array.isArray(list) ? list : []).map((q) => {
    const question = q && typeof q === 'object' ? String(q.title || q.question || '').trim() : '';
    if (!question) return null;
    const options = (Array.isArray(q.options) ? q.options : []).map((o) => (typeof o === 'string' ? { label: o } : o && typeof o.label === 'string' ? Object.assign({ label: o.label }, typeof o.description === 'string' && o.description ? { description: o.description } : {}) : null)).filter((o) => o && o.label.trim());
    return { question, options, multiSelect: false };
  }).filter(Boolean);
}

/**
 * One rollout record as an event of the sub-agents or of a question, or null for anything else.
 * {kind: 'subagent', name, state}: state is started, active (the root spoke to it), tasked (a follow-up task), reported (a
 * progress message), answered (its final answer), finished, interrupted, or waiting (the root waits on its sub-agents; name '').
 * {kind: 'question', id, async: true, questions}: asked without waiting; the answer can only be the user's next message.
 */
function collabEvent(o) {
  const p = o && o.payload;
  if (!p || typeof p !== 'object') return null;
  if (o.type === 'event_msg' && p.type === 'item_completed' && p.item && p.item.type === 'SubAgentActivity') {
    const name = agentName(p.item.agent_path), state = { started: 'started', interacted: 'active', completed: 'finished', interrupted: 'interrupted' }[p.item.kind];
    if (!name || !state) return null;
    // each names its own thread, whose file says which model answers it and what it costs (UsageTally). Every kind carries
    // it: a sub-agent started in an earlier turn is first heard of in this one by a follow-up's `interacted`
    const thread = typeof p.item.agent_thread_id === 'string' ? p.item.agent_thread_id.trim() : '';
    return thread ? { kind: 'subagent', name, state, thread } : { kind: 'subagent', name, state };
  }
  if (o.type === 'response_item' && p.type === 'agent_message' && agentName(p.recipient) === '') {
    const name = agentName(p.author);
    if (!name) return null;
    const head = (Array.isArray(p.content) ? p.content : []).map((c) => (c && c.type === 'input_text' && typeof c.text === 'string' ? c.text : '')).join('');
    return { kind: 'subagent', name, state: /Message Type: FINAL_ANSWER/.test(head) ? 'answered' : 'reported' };
  }
  if (o.type === 'response_item' && p.type === 'function_call' && COLLAB_TOOLS.has(p.name)) {
    let a = {}; try { a = JSON.parse(p.arguments || '{}') || {}; } catch (_) { /* not JSON: nothing to read */ }
    if (p.name === 'request_user_input_async') { const questions = codexQuestions(a.questions); return questions.length ? { kind: 'question', id: String(p.call_id || p.id || ''), async: true, questions } : null; }
    if (p.name === 'followup_task') { const name = agentName(a.target); return name ? { kind: 'subagent', name, state: 'tasked' } : null; }
    if (p.name === 'wait_agent') return { kind: 'subagent', name: '', state: 'waiting' };
    return null;                     // spawn_agent is said by its SubAgentActivity; send_message and interrupt_agent by theirs; list_agents says nothing
  }
  return null;
}

// ---- what a sub-agent's own thread file says of it: which model answered its turns, at what effort, and what they cost
/**
 * A tally of one thread's turns and tokens, fed its rollout lines one at a time (src/codexWatch.js feeds a file as it
 * grows; `rolloutUsage` a whole one). Three records are read: `turn_context` (the model and effort of each turn, so a
 * thread moved to another model mid-way shows both), `token_usage_record` (what each turn cost) and `session_meta` (the
 * nickname Codex gives the agent). A line is parsed only if it names one of them; most lines name none.
 *
 * A turn is counted once, by its id: a turn records its context again after a compaction (21 of 205 turns did in one
 * thread). A sub-agent forked from its parent's conversation has the parent's history copied into the top of its file,
 * contexts included (390 copied, 161 of their own, in that thread's 74 sub-agents): its own `session_meta`, the first,
 * names the ordinal its own records begin at (`subagent_history_start_ordinal`), and the copied records before it are
 * the parent's, not counted. Token records are never copied.
 */
class UsageTally {
  /**
   * @param {{since?: number, until?: number}} [window]  epoch ms. Turns and tokens count only for records stamped inside
   *   it (an unstamped record counts). A turn before it still says which model the thread was on, so a sub-agent resumed
   *   from an earlier turn shows its model before it works in this one; a record after it says nothing, so a thread read
   *   back later shows itself as it was then.
   */
  constructor({ since = -Infinity, until = Infinity } = {}) {
    this.since = since; this.until = until;
    this.nickname = ''; this.model = ''; this.effort = ''; this.turns = 0; this.byModel = new Map(); this.input = 0; this.cached = 0; this.output = 0;
    this.counted = new Set();          // the turns counted, by id, and by id under each model
    this.metas = 0; this.ownFrom = null;   // a forked sub-agent's own records begin at this ordinal; before it, its parent's, copied
    this.spentBy = new Map();          // by model: what its turns' requests took, so each model can be priced at its own rates
  }
  /** Whether a record is the parent's history, copied into a forked sub-agent's file. */
  copied(o) { return this.ownFrom !== null && typeof o.ordinal === 'number' && o.ordinal < this.ownFrom; }
  /** @returns {boolean} whether the line changed the tally */
  feed(line) {
    if (!isUsageLine(line)) return false;
    let o; try { o = JSON.parse(line); } catch (_) { return false; }
    return this.feedRecord(o);
  }
  /** One parsed rollout record. @returns {boolean} whether it changed the tally */
  feedRecord(o) {
    const p = o && o.payload;
    if (!p || typeof p !== 'object') return false;
    if (o.type === 'session_meta' && this.metas++ === 0 && typeof p.subagent_history_start_ordinal === 'number') this.ownFrom = p.subagent_history_start_ordinal;
    else if (this.copied(o)) return false;
    const at = Date.parse(o.timestamp);              // NaN when unstamped, which neither comparison holds for
    if (at > this.until) return false;
    const inside = !(at < this.since);
    if (o.type === 'session_meta') {
      const nickname = typeof p.agent_nickname === 'string' ? p.agent_nickname.trim() : '';
      if (!nickname || nickname === this.nickname) return false;
      this.nickname = nickname; return true;
    }
    if (o.type === 'turn_context') {
      const model = typeof p.model === 'string' ? p.model.trim() : '';
      if (!model) return false;
      const effort = typeof p.effort === 'string' ? p.effort.trim() : '';
      const changed = inside || model !== this.model || effort !== this.effort;
      this.model = model; this.effort = effort;
      if (inside) {
        const id = typeof p.turn_id === 'string' && p.turn_id ? p.turn_id : null, under = id && model + '\u0001' + id;   // no id: each counts
        if (!id || !this.counted.has(id)) { this.turns++; if (id) this.counted.add(id); }
        if (!under || !this.counted.has(under)) { this.byModel.set(model, (this.byModel.get(model) || 0) + 1); if (under) this.counted.add(under); }
      }
      return changed;
    }
    if (o.type === 'token_usage_record') {
      const u = p.usage;
      if (!inside || !u || typeof u !== 'object') return false;
      const n = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
      const input = n(u.input_tokens), cached = n(u.cached_input_tokens), write = n(u.cache_write_input_tokens), output = n(u.output_tokens);
      this.input += input; this.cached += cached; this.output += output;
      // a request belongs to the turn whose context came before it, so to that turn's model
      const s = this.spentBy.get(this.model) || { input: 0, cached: 0, write: 0, output: 0 };
      s.input += input; s.cached += cached; s.write += write; s.output += output;
      this.spentBy.set(this.model, s);
      return true;
    }
    return false;
  }
  /**
   * What the requests took, by model, in the order the models were first used: `input` counts every input token, the
   * cached ones (`cached`, read from the prompt cache) and the ones written to it (`write`) among them, as OpenAI counts.
   * The model is '' for requests before any turn named one.
   * @returns {{model: string, input: number, cached: number, write: number, output: number}[]}
   */
  spent() { return [...this.spentBy.entries()].map(([model, s]) => Object.assign({ model }, s)); }
  /**
   * What the tally says: the model of the latest turn and its effort, the turns, the tokens; `nickname` when the file
   * gave one; `models`, each with its turns in the order first used, only when there was more than one.
   */
  summary() {
    const out = { model: this.model, effort: this.effort, turns: this.turns, tokens: { input: this.input, cached: this.cached, output: this.output } };
    if (this.nickname) out.nickname = this.nickname;
    if (this.byModel.size > 1) out.models = [...this.byModel.entries()].map(([model, turns]) => ({ model, turns }));
    return out;
  }
}

const isUsageLine = (line) => !!line && (line.indexOf('turn_context') >= 0 || line.indexOf('token_usage_record') >= 0 || line.indexOf('session_meta') >= 0);

/** The records of a rollout a tally reads, parsed once. @param {string} text */
function usageRecords(text) {
  const out = [];
  for (const line of String(text || '').split('\n')) { if (!isUsageLine(line)) continue; try { out.push(JSON.parse(line)); } catch (_) { /* half a line */ } }
  return out;
}

/** The tally of a whole rollout file, or of a window of it. @param {string} text */
function rolloutUsage(text, window) { const t = new UsageTally(window); for (const o of usageRecords(text)) t.feedRecord(o); return t.summary(); }

/**
 * Where each sub-agent's end in a root thread's file falls, in the order `codexEvents` gives the end lines: its name, its
 * thread, and the turn it ended in, from that turn's start (`task_started`) to the end itself.
 * @param {string} text  the root's whole rollout file
 */
function subagentEnds(text) {
  const out = [];
  let turnAt = -Infinity;
  for (const line of String(text || '').split('\n')) {
    if (!line || (line.indexOf('task_started') < 0 && line.indexOf('SubAgentActivity') < 0)) continue;
    let o; try { o = JSON.parse(line); } catch (_) { continue; }
    if (o && o.type === 'event_msg' && o.payload && o.payload.type === 'task_started') { const t = Date.parse(o.timestamp); if (!Number.isNaN(t)) turnAt = t; continue; }
    const c = collabEvent(o);
    if (!c || c.kind !== 'subagent' || (c.state !== 'finished' && c.state !== 'interrupted')) continue;
    const at = Date.parse(o.timestamp);
    out.push({ name: c.name, thread: c.thread || '', since: turnAt, until: Number.isNaN(at) ? Infinity : at });
  }
  return out;
}

/**
 * Give each sub-agent's end line in a transcript read back from a file what its own thread's file says of it (`info`: a
 * tally summary), so a past turn's lines show which model answered each sub-agent and what it cost, as a live turn's do.
 * With the root's file (`text`), each end counts the turn it ended in, up to the end, as the live line did; without it,
 * the thread's whole file. The thread is the one the end names, or else the one of the start before it.
 * @param {object[]} events  from `codexEvents`, changed in place
 * @param {string} home  Codex's home, whose sessions hold the sub-agents' files
 */
function addSubagentUsage(events, home, { text = null, read = (f) => fs.readFileSync(f, 'utf8'), find = null } = {}) {
  let index = null;                  // the sessions tree, walked once for all of them
  const locate = find || ((thread) => {
    if (!index) { try { index = newestRollouts(path.join(home, 'sessions'), Infinity); } catch (_) { index = []; } }
    const end = '-' + thread + '.jsonl', hit = index.find((f) => f.file.endsWith(end));
    return hit ? hit.file : null;
  });
  const ends = text === null ? null : subagentEnds(text);
  const threads = new Map(), records = new Map();   // a thread's file, read and parsed once for all its ends
  const recordsOf = (thread) => {
    if (!records.has(thread)) { let rs = null; try { const f = locate(thread); if (f) rs = usageRecords(read(f)); } catch (_) { rs = null; } records.set(thread, rs); }
    return records.get(thread);
  };
  let k = 0;
  for (const e of events) {
    if (!e || e.kind !== 'subagent' || !e.name) continue;
    if (e.state === 'started') { if (e.thread) threads.set(e.name, e.thread); continue; }
    if (e.state !== 'finished' && e.state !== 'interrupted') continue;
    let thread = e.thread || threads.get(e.name), window;
    if (ends) {
      const w = ends[k++];
      if (!w || w.name !== e.name) continue;           // not the same end: nothing, rather than another's figures
      thread = w.thread || thread; window = { since: w.since, until: w.until };
    }
    const rs = thread ? recordsOf(thread) : null;
    if (!rs) continue;
    const t = new UsageTally(window);
    for (const o of rs) t.feedRecord(o);
    const u = t.summary();
    if (u.model) e.info = u;
  }
  return events;
}

/**
 * A Codex session's usage, thread by thread, for the table of it the footer opens: the main thread's, and each sub-agent's
 * it started (and any those started), each from the whole of its own rollout file. Each is a `UsageTally` summary with
 * `spent` (its tokens by model, to be priced at each model's rates); a sub-agent has its name, its thread, when it was
 * first and last heard of and how it last was (started, active, finished, interrupted), and `missing` when its file is
 * not found. Sub-agents come in the order they were first heard of.
 * @param {string} id  the session's thread
 * @returns {Promise<{ main: object, subagents: object[] }|null>}  null when the session's own file is not found
 */
async function sessionUsage(id, { home = path.join(os.homedir(), '.codex'), read = (f) => fs.promises.readFile(f, 'utf8'), find = null } = {}) {
  let index = null;                  // the sessions tree, walked once for all the threads
  const locate = find || ((thread) => {
    if (!index) { try { index = newestRollouts(path.join(home, 'sessions'), Infinity); } catch (_) { index = []; } }
    const end = '-' + thread + '.jsonl', hit = index.find((f) => f.file.endsWith(end));
    return hit ? hit.file : null;
  });
  const subs = new Map();            // by thread
  // one thread's file: its tally, and the sub-agents it speaks of (a fork's copy of its parent's history aside)
  const readThread = async (thread) => {
    const file = locate(thread);
    if (!file) return null;
    let text; try { text = await read(file); } catch (_) { return null; }
    const t = new UsageTally();
    for (const line of String(text).split('\n')) {
      const usage = isUsageLine(line), collab = !usage && line.indexOf('SubAgentActivity') >= 0;
      if (!usage && !collab) continue;
      let o; try { o = JSON.parse(line); } catch (_) { continue; }
      if (usage) { t.feedRecord(o); continue; }
      if (t.copied(o)) continue;
      const c = collabEvent(o);
      if (!c || c.kind !== 'subagent' || !c.thread || c.thread === id) continue;
      const at = Date.parse(o.timestamp), s = subs.get(c.thread) || { name: c.name, thread: c.thread, first: at, last: at, state: c.state, read: false };
      if (at >= s.last || Number.isNaN(s.last)) { s.last = at; s.state = c.state; }
      subs.set(c.thread, s);
    }
    return Object.assign(t.summary(), { spent: t.spent() });
  };
  const main = await readThread(id);
  if (!main) return null;
  const out = [];
  for (let more = true; more;) {      // a sub-agent's own file may name sub-agents of its own: read until none is new
    more = false;
    for (const s of [...subs.values()]) {
      if (s.read) continue;
      s.read = true; more = true;
      const u = await readThread(s.thread);
      const when = (v) => (Number.isNaN(v) ? null : v);
      out.push(Object.assign({ name: s.name, thread: s.thread, first: when(s.first), last: when(s.last), state: s.state }, u || { model: '', effort: '', turns: 0, tokens: { input: 0, cached: 0, output: 0 }, spent: [], missing: true }));
    }
  }
  return { main: Object.assign({ thread: id }, main), subagents: out };
}

/** @param {string} text  a whole rollout file */
/** The shell commands a Codex code-mode script runs (`tools.exec_command({cmd: "…"})`), in order. */
function codeModeCommands(input) {
  const out = [], re = /\btools\.exec_command\(\s*\{[^]*?"?cmd"?\s*:\s*"((?:[^"\\]|\\.)*)"/g; let m;
  while ((m = re.exec(String(input || '')))) { try { out.push(JSON.parse('"' + m[1] + '"')); } catch (_) { out.push(m[1]); } }
  return out;
}
/**
 * What a code-mode script printed of its commands' results: each a JSON object with the command's `output` and
 * `exit_code`, alone or, from `Promise.allSettled`, as `{i, status, value}`. In the commands' order; [] if none can be read.
 */
function codeModeResults(output) {
  const parts = (Array.isArray(output) ? output.map((x) => (x && typeof x.text === 'string' ? x.text : '')) : [String(output || '')]).join('\n').split('\n');
  const got = [];
  for (const line of parts) {
    const t = line.trim(); if (!t.startsWith('{')) continue;
    let o; try { o = JSON.parse(t); } catch (_) { continue; }
    const v = o && o.value && typeof o.value === 'object' ? o.value : o;
    if (!v || (typeof v.output !== 'string' && v.exit_code === undefined && !o.reason)) continue;
    const r = o.status === 'rejected' ? { text: String((o.reason && (o.reason.message || o.reason)) || 'failed'), isError: true } : { text: String(v.output || ''), isError: typeof v.exit_code === 'number' && v.exit_code !== 0 };
    if (Number.isInteger(o.i)) got[o.i] = r; else got.push(r);
  }
  return got;
}

/** @param {{turns?: boolean}} [opts]  `turns`: end each turn with `{kind: 'turnEnd'}`, as `claudeEvents` does (without `at` or `session`) */
function codexEvents(text, { turns = false } = {}) {
  const out = [];
  let from = 0;                      // where the turn's events begin
  const endTurn = () => { if (turns && out.length > from) out.push({ kind: 'turnEnd' }); from = out.length; };
  const flat = (v) => (typeof v === 'string' ? v : Array.isArray(v) ? v.map((x) => (x && typeof x.text === 'string' ? x.text : '')).join('') : v && typeof v === 'object' ? String(v.content || v.output || JSON.stringify(v)) : '');
  const collabCalls = new Set();     // the ids of the collaboration calls: their outputs are not shown either
  const codeCalls = new Map();       // code mode: a script's call id -> the ids its commands are shown under
  for (const line of String(text || '').split('\n')) {
    if (!line) continue;
    let o; try { o = JSON.parse(line); } catch (_) { continue; }
    // sub-agents and questions, in the place in the conversation where they happened. A question of the past is shown as
    // asked, not as a card to answer: it was answered, or not, by what the user wrote next.
    const c = collabEvent(o);
    if (c && c.kind === 'question') { out.push({ kind: 'answered', questions: c.questions, answers: null }); }
    else if (c && c.kind === 'subagent' && !['active', 'waiting', 'answered', 'usage'].includes(c.state)) out.push(c);
    const p = o && o.type === 'response_item' && o.payload;
    if (!p) continue;
    if ((p.type === 'function_call' || p.type === 'custom_tool_call') && COLLAB_TOOLS.has(p.name)) { collabCalls.add(p.call_id || p.id); continue; }
    if ((p.type === 'function_call_output' || p.type === 'custom_tool_call_output') && collabCalls.has(p.call_id || p.id)) continue;
    if (p.type === 'message' && Array.isArray(p.content)) {
      if (p.role === 'user') {
        // Codex's own blocks in the user's role start with a tag; a message of files alone starts with Perch's (note 223)
        const said = p.content.filter((c) => c && c.type === 'input_text' && typeof c.text === 'string' && (!c.text.trim().startsWith('<') || c.text.trim().startsWith('<attached_files>'))).map((c) => c.text).join('\n');
        const { text: words, tag } = splitIde(said), images = p.content.filter(isImage).length;
        if (words || images || tag) { endTurn(); out.push(Object.assign({ kind: 'user', text: words, queued: false }, images ? { images } : {}, tag ? { tag } : {})); }
      } else if (p.role === 'assistant') {
        const said = p.content.filter((c) => c && c.type === 'output_text' && typeof c.text === 'string').map((c) => c.text).join('\n');
        if (said) out.push({ kind: 'text', text: said });
      }
    } else if (p.type === 'reasoning') {
      const said = (Array.isArray(p.summary) ? p.summary : []).map((x) => (x && x.text) || '').filter(Boolean).join('\n');
      if (said) out.push({ kind: 'thinking', text: said });                    // the reasoning itself is kept sealed; only a summary can be read
    } else if (p.type === 'custom_tool_call' && p.name === 'exec' && codeModeCommands(p.input).length) {
      // Codex's code mode: a script whose shell commands are its tool calls. Each is shown as the live transcript shows a
      // command, and its output, read from what the script printed, under it
      const id = p.call_id || p.id, cmds = codeModeCommands(p.input);
      codeCalls.set(id, cmds.map((_, i) => id + '#' + i));
      cmds.forEach((command, i) => out.push({ kind: 'tool_use', id: id + '#' + i, name: 'shell', input: { command } }));
    } else if (p.type === 'custom_tool_call_output' && codeCalls.has(p.call_id || p.id)) {
      const ids = codeCalls.get(p.call_id || p.id), got = codeModeResults(p.output);
      ids.forEach((id, i) => { const r = got[i] || (i === 0 && !got.length ? { text: flat(p.output), isError: false } : null); if (r) out.push(Object.assign({ kind: 'tool_result', id, isError: r.isError }, cut(r.text, MAX_RESULT))); });
    } else if (p.type === 'function_call' || p.type === 'custom_tool_call' || p.type === 'local_shell_call') {
      let input = p.type === 'function_call' ? p.arguments : p.type === 'custom_tool_call' ? p.input : p.action;
      if (typeof input === 'string') { try { const j = JSON.parse(input); if (j && typeof j === 'object') input = j; } catch (_) { /* it is text */ } }
      out.push({ kind: 'tool_use', id: p.call_id || p.id, name: p.name || 'shell', input: trimInput(input === undefined ? '' : input) });
    } else if (p.type === 'function_call_output' || p.type === 'custom_tool_call_output' || p.type === 'local_shell_call_output') {
      out.push(Object.assign({ kind: 'tool_result', id: p.call_id || p.id, isError: false }, cut(flat(p.output), MAX_RESULT)));
    }
  }
  endTurn();
  return out;
}

/**
 * The rollout file of a thread: Codex ends the file's name with the thread's id. Null when none is found, or, unless
 * `strict`, when the sessions folder can't be listed: `strict` throws then (newestRollouts).
 */
function codexRollout(id, home, { strict = false } = {}) {
  const end = '-' + id + '.jsonl';
  let files; try { files = newestRollouts(path.join(home, 'sessions'), Infinity, { strict }); } catch (e) { if (strict) throw e; return null; }
  const hit = files.find((f) => f.file.endsWith(end));
  return hit ? hit.file : null;
}

/**
 * All of a Codex thread's record, as events, read at once: a thread is one file, so a turn about to start can read it
 * without waiting (a thread handed over whole, note 230). None for a thread with no file. `strict`: a sessions folder
 * that can't be listed throws, as a file that can't be read does, and is not taken for no record.
 */
function codexTranscript(id, { home = path.join(os.homedir(), '.codex'), strict = false, turns = false } = {}) {
  const file = id ? codexRollout(id, home, { strict }) : null;
  if (!file) return [];
  const text = fs.readFileSync(file, 'utf8');
  return addSubagentUsage(codexEvents(text, { turns }), home, { text });
}

/**
 * What was said in a past session, newest `limit` entries of it.
 * @returns {Promise<{ events: object[], earlier: number }>}  `earlier` counts the entries before those returned
 */
async function loadTranscript(kind, id, { dir, home = path.join(os.homedir(), '.codex'), claudeDir, sdk, limit = MAX_PAST, turns = false } = {}) {
  let events = [];
  if (!id) return { events, earlier: 0 };
  if (kind === 'claude') {
    const api = sdk || await claudeSdk();
    // from the end of the session's file (note 281); else the SDK reads the file itself, all of it
    const file = SESSION_ID.test(String(id)) ? claudeFiles(claudeDir)(id, dir) : '';
    let end = null; try { end = file ? await readEnd(api, id, file) : null; } catch (_) { /* the SDK says what is wrong */ }
    if (end && end.messages.length) events = claudeEvents(end.messages, noticesOf(end.records), { turns });
    else {
      const messages = await api.getSessionMessages(id, Object.assign(await claudeWhere(api, id, dir), { includeSystemMessages: true }));
      // a notice comes back as its place in the conversation, without its words: those are read from the session's own file
      const notes = (messages || []).some((m) => m && m.type === 'system') ? await claudeNotices(id, claudeDir ? { claudeDir } : undefined) : null;
      events = claudeEvents(messages, notes, { turns });
    }
  }
  else if (kind === 'codex') events = codexTranscript(id, { home, turns });
  return lastEntries(events, limit);
}

/**
 * The file that a conversation is in, as it is now: { file, size, time }, or null with none. All that is written there
 * changes it, and so does a cut, or a move. `was`: what this gave the last time: a Codex thread's file stays where it
 * is, so it is looked at there, and not looked for among all of them again.
 */
function recordNow(kind, id, { dir, was, home = path.join(os.homedir(), '.codex'), claudeDir } = {}) {
  const now = (file) => { try { const { size, mtimeMs: time } = fs.statSync(file); return { file, size, time }; } catch (_) { return null; } };
  if (!SESSION_ID.test(String(id || ''))) return null;
  return kind === 'claude' ? now(claudeFiles(claudeDir)(id, dir)) : (was && now(was.file)) || now(codexRollout(id, home));
}

/**
 * The newest `limit` entries of a transcript's events, and how many came before them (`earlier`). A turn's end (`turnEnd`,
 * note 221) is no entry: it is not counted, and it stays only after an entry kept, so the turn the cut starts in still ends.
 */
function lastEntries(events, limit) {
  const entry = (e) => !e || e.kind !== 'turnEnd';
  const earlier = Math.max(0, events.filter(entry).length - limit);
  if (!earlier) return { events, earlier };
  let i = 0;
  for (let seen = 0; i < events.length; i++) if (entry(events[i]) && seen++ === earlier) break;   // the first entry kept
  return { events: events.slice(i), earlier };
}

/**
 * One Claude Code thread's usage from its records: the main thread's from the session's file, a sub-agent's from its
 * own. An assistant response comes as several records with one `message.id`, each carrying the response's usage so
 * far, so a response counts once, at its largest figures. `input` counts every token sent, cached and written among
 * them, as Codex's does. A turn is a prompt of the user's (claudeSaid), and goes to the model of the response after it.
 * What comes twice, as in a trimmed session it can (readSession), counts once: a prompt by its time and words, as a copy's
 * has another uuid there.
 * @param {Iterable<string>|AsyncIterable<string>} lines
 */
async function claudeThreadUsage(lines) {
  const seen = new Map(), results = new Set(), byModel = new Map(), prompts = new Set();
  let model = '', effort = '', turns = 0, pending = false, first = NaN, last = NaN;
  for await (const line of lines) {
    if (!line) continue;
    let o; try { o = JSON.parse(line); } catch (_) { continue; }
    if (!o || typeof o !== 'object') continue;
    const at = Date.parse(o.timestamp);
    if (!Number.isNaN(at)) { if (Number.isNaN(first) || at < first) first = at; if (Number.isNaN(last) || at > last) last = at; }
    const m = o.message;
    if (!m || typeof m !== 'object') continue;
    const c = m.content, blocks = Array.isArray(c) ? c : typeof c === 'string' ? [{ type: 'text', text: c }] : [];
    if (o.type === 'user') {
      for (const b of blocks) if (b && b.type === 'tool_result' && b.tool_use_id) results.add(b.tool_use_id);
      const said = !o.isMeta && !blocks.some((b) => b && b.type === 'tool_result') && blocks.find((b) => b && b.type === 'text' && claudeSaid(b.text)), which = said && `${o.timestamp || o.uuid} ${said.text}`;
      if (said && !prompts.has(which)) { prompts.add(which); turns++; pending = true; }
    } else if (o.type === 'assistant') {
      const id = m.id || o.uuid; if (!id) continue;
      const own = typeof m.model === 'string' && m.model && !m.model.startsWith('<') ? m.model : '';   // '<synthetic>': Claude Code's own words, no model's
      if (own) { model = own; if (typeof o.effort === 'string' && o.effort) effort = o.effort; }
      const u = m.usage || {}, n = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
      const s = seen.get(id) || { model: own, input: 0, read: 0, write: 0, output: 0 };
      s.input = Math.max(s.input, n(u.input_tokens)); s.read = Math.max(s.read, n(u.cache_read_input_tokens));
      s.write = Math.max(s.write, n(u.cache_creation_input_tokens)); s.output = Math.max(s.output, n(u.output_tokens));
      if (own) s.model = own;
      seen.set(id, s);
      if (pending && own) { byModel.set(own, (byModel.get(own) || 0) + 1); pending = false; }
    }
  }
  let input = 0, cached = 0, output = 0; const spentBy = new Map();
  for (const s of seen.values()) {
    const sent = s.input + s.read + s.write;
    input += sent; cached += s.read; output += s.output;
    const x = spentBy.get(s.model) || { model: s.model, input: 0, cached: 0, write: 0, output: 0 };
    x.input += sent; x.cached += s.read; x.write += s.write; x.output += s.output;
    spentBy.set(s.model, x);
  }
  const summary = { model, effort, turns, tokens: { input, cached, output } };
  if (byModel.size > 1) summary.models = [...byModel.entries()].map(([mm, t]) => ({ model: mm, turns: t }));
  return { summary, spent: [...spentBy.values()].filter((x) => x.input || x.output), results, first: Number.isNaN(first) ? null : first, last: Number.isNaN(last) ? null : last };
}

/**
 * A Claude session's usage, thread by thread, as sessionUsage gives a Codex one's: the main thread from the session's own
 * file (`<id>.jsonl` in one of Claude Code's projects) and what was trimmed off it (note 280), and each sub-agent from its
 * own, kept beside it since Claude Code 2.1 under `<id>/subagents/`: `agent-<agentId>.jsonl`, with
 * `agent-<agentId>.meta.json` naming it (the Agent call's description and type) and the call that started it, whose result
 * in the parent's file says it has finished. Null when the session's file is not found.
 * @returns {Promise<{ main: object, subagents: object[] }|null>}
 */
async function claudeSessionUsage(id, { claudeDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), read = (f) => fs.promises.readFile(f, 'utf8') } = {}) {
  if (!/^[A-Za-z0-9_-]+$/.test(String(id || ''))) return null;
  const root = path.join(claudeDir, 'projects');
  let projects; try { projects = await fs.promises.readdir(root); } catch (_) { return null; }
  let file = null;
  for (const p of projects) { const f = path.join(root, p, id + '.jsonl'); try { await fs.promises.access(f); file = f; break; } catch (_) { /* in another project */ } }
  if (!file) return null;
  const main = await claudeThreadUsage(readSession(file));
  const subDir = path.join(path.dirname(file), id, 'subagents');
  let names = []; try { names = (await fs.promises.readdir(subDir)).filter((n) => /^agent-.+\.jsonl$/.test(n)).sort(); } catch (_) { /* no sub-agent yet */ }
  const threads = [], answered = new Set(main.results);
  for (const n of names) {
    let text; try { text = await read(path.join(subDir, n)); } catch (_) { continue; }
    let meta = {}; try { meta = JSON.parse(await read(path.join(subDir, n.replace(/\.jsonl$/, '.meta.json')))) || {}; } catch (_) { /* unnamed */ }
    const u = await claudeThreadUsage(text.split('\n')), agent = n.slice('agent-'.length, -'.jsonl'.length);
    for (const r of u.results) answered.add(r);
    threads.push({ agent, meta, u });
  }
  const subagents = threads.map(({ agent, meta, u }) => Object.assign(
    { name: (typeof meta.description === 'string' && meta.description.trim()) || (typeof meta.agentType === 'string' && meta.agentType) || agent.slice(0, 8), thread: agent,
      first: u.first, last: u.last, state: meta.toolUseId && answered.has(meta.toolUseId) ? 'finished' : 'active' },
    typeof meta.description === 'string' && meta.description.trim() && typeof meta.agentType === 'string' && meta.agentType ? { nickname: meta.agentType } : {},
    u.summary, { spent: u.spent }));
  return { main: Object.assign({ thread: id }, main.summary, { spent: main.spent }), subagents };
}

// ---- both
/**
 * Every past session of a directory, from both agents, newest first. An agent whose records cannot be read is left
 * out, and named in `failed`, so one broken store does not hide the other.
 * @returns {Promise<{ sessions: object[], failed: string[] }>}
 */
async function listSessions(opts = {}) {
  const failed = [];
  const [claude, codex] = await Promise.all([
    listClaude(opts).catch(() => { failed.push('claude'); return []; }),
    Promise.resolve().then(() => listCodex(opts)).catch(() => { failed.push('codex'); return []; }),
  ]);
  return { sessions: [...claude, ...codex].sort((a, b) => b.updatedAt - a.updatedAt), failed };
}

/** Name a session in its agent's own records. Throws if the name is empty or the record cannot be written. */
async function renameSession(kind, id, title, opts = {}) {
  const name = cleanTitle(title);
  if (!name) throw new Error('A session name cannot be empty.');
  if (!id) throw new Error('This session has not started yet.');
  if (kind === 'claude') await renameClaude(id, name, opts);
  else if (kind === 'codex') renameCodex(id, name, opts);
  else throw new Error('Unknown agent: ' + kind);
  return name;
}

/**
 * Delete a session from its agent's own records, by the agent's own means: the Agent SDK's deleteSession for Claude, and
 * `codex delete --force <id>` for Codex, which removes the rollout and its name. `codex` is the Codex program to run.
 * Throws if the record cannot be removed.
 */
/**
 * A copy of a session, as a new one the original never sees: Claude Code's whole conversation, or all of it up to the message
 * `upTo`, through the Agent SDK. What was trimmed off the session is the copy's too (note 280), and one up to a message whose
 * lead was trimmed off is refused: it would begin there. Codex's SDK has no way to fork a thread (`codex fork` is its
 * interactive terminal's), so a Codex session cannot be forked here.
 * @returns {Promise<{ id: string, title: string }>} the new session
 */
async function forkSession(kind, id, { dir, sdk, title, upTo, claudeDir = claudeConfigDir() } = {}) {
  if (kind === 'codex') throw new Error('Codex sessions cannot be forked here: Codex forks only in its own terminal (codex fork).');
  if (kind !== 'claude') throw new Error('Unknown agent: ' + kind);
  if (!id) throw new Error('This session has not started yet.');
  const api = sdk || await claudeSdk();
  if (typeof api.forkSession !== 'function') throw new Error('This version of the Claude Agent SDK cannot fork a session.');
  const name = cleanTitle(title) || undefined;
  const at = typeof upTo === 'string' ? upTo : '', live = at && claudeFiles(claudeDir)(id, dir), lead = live && await leadTrimmed(live, at);
  if (lead) throw new Error(`What led to that answer was trimmed off this session's own file, and is in ${lead}. Fork from a later answer, or fork the whole session in the Sessions list.`);
  // what was trimmed off it, looked for before the copy is made and again after: another window may trim the session meanwhile,
  // or put a dated file beside it, and one that is gone by then went with the session, so the copy can't have it
  const its = async () => (await keptBySession(claudeProjectsDir(claudeDir))).get(id) || [], before = await its();
  const where = await claudeWhere(api, id, dir), got = await api.forkSession(id, Object.assign({}, where, name ? { title: name } : {}, at ? { upToMessageId: at } : {})), copy = got && got.sessionId;
  try { if (copy) { const kept = await its(); await copyKept([...kept, ...before.filter((p) => !kept.some((k) => k.day === p.day && k.n === p.n))], copy); } } catch (err) {
    try { await api.deleteSession(copy, where.dir ? where : undefined); } catch (_) { /* it stays, without them */ }
    throw new Error(`The copy could not be given what was trimmed off the session, so there is none: ${err.message}`);
  }
  return { id: copy, title: name || '' };
}

async function deleteSession(kind, id, { dir, sdk, codex, run, claudeDir = claudeConfigDir() } = {}) {
  if (!id) throw new Error('This session has not started yet.');
  if (kind === 'claude') {
    const api = sdk || await claudeSdk();
    if (typeof api.deleteSession !== 'function') throw new Error('This version of the Claude Agent SDK cannot delete a session.');
    const where = await claudeWhere(api, id, dir);
    await api.deleteSession(id, where.dir ? where : undefined);
    await removeKept(claudeProjectsDir(claudeDir), id);   // and what was trimmed off it
  } else if (kind === 'codex') {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new Error('Not a Codex session id: ' + id);   // --force takes a UUID only, and nothing else is passed to the program
    const exec = run || ((cmd, args) => new Promise((resolve, reject) => require('child_process').execFile(cmd, args, { timeout: 30000 }, (err, out, errOut) => (err ? reject(new Error(String(errOut || err.message).trim().split('\n').pop())) : resolve(out)))));
    await exec(codex || 'codex', ['delete', '--force', id]);
  } else throw new Error('Unknown agent: ' + kind);
}

/** A session's title in its agent's record. Codex gives a session no title of its own, so only Claude's is looked up. */
async function titleOf(kind, id, o) { return kind === 'claude' ? titleOfClaude(id, o) : null; }

module.exports = { claudeProjectsDir, claudeProjectDir, claudeFiles, claudeKnows, claudeHolds, forkSession, codeModeCommands, codeModeResults, collabEvent, codexQuestions, agentName, codexRollout, codexTranscript, UsageTally, rolloutUsage, subagentEnds, addSubagentUsage, sessionUsage, claudeSessionUsage, claudeThreadUsage, deleteSession, titleOf, titleOfClaude, splitIde, listSessions, renameSession, loadTranscript, recordNow, lastEntries, claudeEvents, claudeNotices, claudePhase, codexEvents, listClaude, listCodex, renameCodex, codexNames, parseRolloutHead, cleanTitle, ago, MAX_TITLE };
