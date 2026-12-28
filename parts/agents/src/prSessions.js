'use strict';
// Which Claude Code session made a GitHub pull request, read from Claude Code's own records (~/.claude/projects/*/*.jsonl),
// for perch.notePrMerged: kestrel says a PR was merged, and the session that made it is told; and for perch.findPrSession and
// perch.openPrSession: kestrel asks which session made a PR, and opens it.
const fs = require('fs');
const path = require('path');
const { claudeProjectDir } = require('./sessionStore');
const { keptBySession, readLines, readSession } = require('./trimTranscripts');

const PR_URL = /^https:\/\/github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)\/pull\/([1-9][0-9]*)$/;
const MAX_AGE_DAYS = 30;
const CREATE = 'gh pr create';
const CREATE_TOOL = 'create_pull_request';   // how a GitHub tool's name ends, whatever its MCP server is called

/**
 * A pull request's URL, taken apart; only `https://github.com/{owner}/{repo}/pull/{n}`, nothing before or after it.
 * @returns {{ url: string, owner: string, repo: string, n: number, ref: string } | null}
 */
function parsePrUrl(url) {
  const m = typeof url === 'string' ? PR_URL.exec(url) : null;
  return m ? { url, owner: m[1], repo: m[2], n: Number(m[3]), ref: `${m[1]}/${m[2]}#${m[3]}` } : null;
}

/** Whether `text` holds `url` itself, not a longer PR number that starts with it (…/pull/12 in …/pull/123). */
function mentions(text, url) {
  for (let i = text.indexOf(url); i >= 0; i = text.indexOf(url, i + 1)) if (!/[0-9]/.test(text.charAt(i + url.length))) return true;
  return false;
}

/** A tool result's words: Claude Code keeps them as a string, or as blocks of text. */
function resultText(c) { return typeof c === 'string' ? c : Array.isArray(c) ? c.map((b) => (b && typeof b.text === 'string' ? b.text : '')).join('\n') : ''; }

/** Whether a block is a call that makes a PR: Bash running `gh pr create`, or a GitHub tool. */
function makesPr(b) {
  const name = b && typeof b.name === 'string' ? b.name : '';   // of the blocks, only a call has one
  return name === 'Bash' ? !!b.input && typeof b.input.command === 'string' && b.input.command.includes(CREATE) : name.endsWith(CREATE_TOOL);
}

/**
 * A session's lines, or those of a part trimmed off it, taken one at a time (a record can run to hundreds of MB): when the
 * URL first came back from a call that makes a PR, and when Claude Code first linked the session to the PR (`pr-link`: a
 * command of the session's made it, or, in the newer versions, pushed to it, commented on it or the like).
 * @returns {Promise<{ created: number|null, linked: number|null, cwd: string }>}  times in ms since the epoch; null
 *   when not seen. `cwd` is where the PR was made, which can be another folder than the session's own (recordedCwd)
 */
async function scan(lines, url) {
  const making = new Set();            // the ids of the calls that make a PR
  let created = null, linked = null, cwd = '', anyCwd = '';
  for await (const line of lines) {
    const hit = mentions(line, url), call = line.includes(CREATE) || line.includes(CREATE_TOOL);
    if (!hit && !call && anyCwd) continue;   // most lines: neither, and a cwd is in hand already
    let e; try { e = JSON.parse(line); } catch (_) { continue; }
    if (!e || typeof e !== 'object') continue;
    if (!anyCwd && typeof e.cwd === 'string') anyCwd = e.cwd;
    const content = e.message && Array.isArray(e.message.content) ? e.message.content : [];
    if (call) for (const b of content) if (makesPr(b)) making.add(b.id);
    if (!hit) continue;
    const at = Date.parse(e.timestamp);
    if (!Number.isFinite(at)) continue;
    if (linked === null && e.type === 'pr-link') linked = at;   // the first of many: it is written again as the session goes on
    if (created === null) {
      const results = content.filter((b) => b && b.type === 'tool_result');
      const made = results.some((b) => making.has(b.tool_use_id) && (mentions(resultText(b.content), url)
        || (results.length === 1 && e.toolUseResult && mentions(JSON.stringify(e.toolUseResult), url))));
      if (made) { created = at; if (typeof e.cwd === 'string') cwd = e.cwd; }
    }
  }
  return { created, linked, cwd: cwd || anyCwd };
}

/** Whether an entry of a session's record gives the session this name. */
function givesName(line, name) {
  if (!line.includes('"customTitle"')) return false;
  try { return JSON.parse(line).customTitle === name; } catch (_) { return false; }
}

/**
 * Whether a session's record, with what was trimmed off it, shows the session to be a chat of the PR at `url`: a call of
 * its own made the PR, Claude Code linked it to the PR, or it has had the PR's name (`name`), whatever it is called now.
 * Rejects when the record can't be read.
 */
async function isPrsChat(file, { url, name }) {
  let named = false;
  const lines = async function* () {
    for await (const line of readSession(file)) { if (givesName(line, name)) { named = true; return; } yield line; }
  };
  const { created, linked } = await scan(lines(), url);
  return named || created !== null || linked !== null;
}

/**
 * The Claude Code session that made the PR at `url`: the one in which the URL came back from a call that makes a PR,
 * else the one Claude Code linked to it first (`created` false). A session that only mentioned the PR did not make it:
 * until 1.1.60 the first to mention it was taken, and Ask on another's PR opened a chat that had once named it (note
 * 224). Records last written more than 30 days ago are passed over. Among equals, the record written most recently.
 * What was trimmed off a record (note 280) is read as the record is.
 * @param {string} url  a PR URL, as parsePrUrl takes it
 * @param {{ root: string, now?: number, maxAgeDays?: number }} o  `root`: Claude Code's projects folder
 * @returns {Promise<{ id: string, cwd: string, file: string, created: boolean } | null>}
 */
async function findPrSession(url, { root, now = Date.now(), maxAgeDays = MAX_AGE_DAYS } = {}) {
  if (!parsePrUrl(url) || !root) return null;
  const files = [], kept = await keptBySession(root);
  let projects = []; try { projects = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()); } catch (_) { return null; }
  for (const d of projects) {
    let names = []; try { names = fs.readdirSync(path.join(root, d.name)); } catch (_) { continue; }
    for (const n of names) {
      if (!n.endsWith('.jsonl')) continue;
      const file = path.join(root, d.name, n);
      let st; try { st = fs.statSync(file); } catch (_) { continue; }
      if (!st.isFile() || now - st.mtimeMs > maxAgeDays * 86400000) continue;
      for (const read of [...(kept.get(n.slice(0, -6)) || []).map((p) => p.file), file]) files.push({ file, read, mtime: st.mtimeMs });
    }
  }
  let best = null;
  for (const f of files) {
    let r; try { r = await scan(readLines(f.read), url); } catch (_) { continue; }   // unreadable: as if it said nothing
    const at = r.created !== null ? r.created : r.linked;
    if (at === null) continue;
    const c = { id: path.basename(f.file, '.jsonl'), cwd: r.cwd, file: f.file, created: r.created !== null, at, mtime: f.mtime };
    if (!best || (c.created && !best.created) || (c.created === best.created && (c.at < best.at || (c.at === best.at && c.mtime > best.mtime)))) best = c;
  }
  return best ? { id: best.id, cwd: best.cwd, file: best.file, created: best.created } : null;
}

const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;   // a session's id, as it names its record: nothing that could reach outside the folder

/**
 * A session's record on this machine, for perch.openPrSession: `given` when that file exists and is named `<id>.jsonl`,
 * else `<id>.jsonl` in any project folder under `root`. Null when there is none, or `id` is no session's id.
 * @returns {string|null}
 */
function sessionFile(id, { root, given } = {}) {
  if (typeof id !== 'string' || !SESSION_ID.test(id)) return null;
  const isFile = (f) => { try { return fs.statSync(f).isFile(); } catch (_) { return false; } };
  if (typeof given === 'string' && path.isAbsolute(given) && path.basename(given) === id + '.jsonl' && isFile(given)) return given;
  if (!root) return null;
  let projects = []; try { projects = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()); } catch (_) { return null; }
  for (const d of projects) { const f = path.join(root, d.name, id + '.jsonl'); if (isFile(f)) return f; }
  return null;
}

/** What `of` finds in the first entry of a session's record it finds something in, of the lines holding `word`; else null. */
async function firstIn(file, word, of) {
  try {
    for await (const line of readSession(file)) {
      if (!line.includes(word)) continue;
      let e; try { e = JSON.parse(line); } catch (_) { continue; }
      const found = of(e);
      if (found !== null) return found;
    }
  } catch (_) { /* unreadable: as if it said nothing */ }
  return null;
}

/**
 * The folder a session runs in, its own: of those its record names, the one the record is filed under, as Claude Code
 * names a project folder for it and moves the record when the session moves into a worktree; else the first. An entry's
 * alone is only where a command left the session then, such as the clone a PR is made in. '' when it names none.
 */
async function recordedCwd(file) {
  const filed = path.basename(path.dirname(file));
  let first = '';
  const own = await firstIn(file, '"cwd"', (e) => {
    if (typeof e.cwd !== 'string' || !e.cwd) return null;
    first = first || e.cwd;
    return path.basename(claudeProjectDir(e.cwd)) === filed ? e.cwd : null;
  });
  return own || first;
}

/** When a session began: the time of its record's first entry that has one, in ms since the epoch. Null when none does. */
async function sessionBegan(file) {
  return firstIn(file, '"timestamp"', (e) => { const at = typeof e.timestamp === 'string' ? Date.parse(e.timestamp) : NaN; return Number.isFinite(at) ? at : null; });
}

module.exports = { parsePrUrl, findPrSession, isPrsChat, mentions, sessionFile, recordedCwd, sessionBegan, MAX_AGE_DAYS };
