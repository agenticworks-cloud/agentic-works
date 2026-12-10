'use strict';
// pstack's model sheet (note 116, pstack's model sheet). By default pstack sends some roles to other agents: a bug fix's
// code, performance work and hill-climbing to Codex, exploring and judgment calls to Gemini. A role whose agent is not
// there drops out; pstack does not run it on Claude instead. So a Claude chat handed pstack gets a sheet that keeps every
// role on the chat's own model, where its Claude folder has none: the sheet and one line in CLAUDE.md that imports it,
// as pstack's own setup writes them. A sheet that is there, or an import of one, is the user's and is left alone.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { expandHome } = require('./gateway');
const PF = require('./profileFolder');

const SHEET = 'pstack-models.md';
// pstack's role defaults (open-pstack 1.22.0, model-catalog.md), each with its number of lanes: a panel keeps its
// fan-out, and the judge's pool has one entry, since an inherit-parent entry never judges
const ROLES = [['feature, refactoring', 1], ['bug-fix', 1], ['perf-issue', 1], ['hillclimb', 1], ['judgment and prose', 1],
  ['arena runners', 3], ['arena cross-judge pool', 1], ['swarm workers', 1], ['interrogate reviewers', 3]];
// The title, header and first paragraph are pstack's own, as its role defaults have them: the header tells pstack's
// setup that the sheet is current, so it keeps every value. The paragraph of ours has no colon, which a role row has.
const SHEET_TEXT = [
  '# pstack model configuration',
  '# defaults: 3',
  '',
  'Provider-qualified per-role choices. Read the installed pstack provider-dispatch reference before dispatching a configured role. Every documented role remains present. `inherit-parent` and `auto` use the parent model natively and still count as one panel lane.',
  '',
  "Written for a chat that was handed pstack. Every role runs on the chat's own model, so pstack needs no other agent. Run /setup-pstack to change it.",
  '',
  ...ROLES.map(([role, lanes]) => `${role}: ${Array(lanes).fill('inherit-parent').join(', ')}`),
  '',
].join('\n');
// pstack's import lines: for a sheet in the default folder, and for one beside a CLAUDE.md in another
const HOME_LINE = '@~/.claude/' + SHEET;
const NEAR_LINE = '@./' + SHEET;

/**
 * Whether CLAUDE.md's text imports a sheet already: an `@` path, in any spelling Claude Code takes (`/` or `\`, escaped
 * spaces, a `#` part), whose last part is pstack-models.md.
 */
function importsSheet(text) {
  return /(^|\s)@((?:\\ |\S)*[\\/])?pstack-models\.md(#\S*)?(?=\s|$)/m.test(String(text || ''));
}

// The HTML blocks that only their closing ends, as CommonMark has them (its kinds 1 to 5): a blank line does not end them
const HTML_OPEN = [
  [/^ {0,3}<(pre|script|style|textarea)(\s|>|$)/i, /<\/(pre|script|style|textarea)>/i],
  [/^ {0,3}<!--/, /-->/],
  [/^ {0,3}<\?/, /\?>/],
  [/^ {0,3}<![A-Za-z]/, />/],
  [/^ {0,3}<!\[CDATA\[/, /\]\]>/],
];

/**
 * What markdown text ends inside, where Claude Code reads no import and a blank line does not end it: 'a code block' (a
 * fence of three or more backticks or tildes, indented under four spaces, closed by a line of the same character, at
 * least as many, with nothing after them), 'an HTML block' (one of HTML_OPEN, closed by a line holding its end), or null.
 */
function openAtEnd(text) {
  let fence = null, html = null;
  for (const line of String(text || '').split(/\r?\n/)) {
    if (html) { if (html.test(line)) html = null; continue; }
    const m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length && !m[2].trim()) fence = null;
      continue;
    }
    if (m && !(m[1][0] === '`' && m[2].includes('`'))) { fence = m[1]; continue; }
    const h = HTML_OPEN.find(([start]) => start.test(line));
    if (h && !h[1].test(line)) html = h[1];
  }
  return fence ? 'a code block' : html ? 'an HTML block' : null;
}

/** lstat, or null only when nothing is there; another failure throws. */
function lstatIfThere(p) {
  try { return fs.lstatSync(p); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const real = (p) => { try { return fs.realpathSync(p); } catch { return null; } };
const sameFile = (a, b) => { const r = real(a); return !!r && r === real(b); };
const drop = (p) => { try { fs.unlinkSync(p); } catch { /* gone already */ } };
const said = (e) => (e && (e.code || e.message)) || String(e);
const no = (why) => ({ wrote: false, why });

/** Whether `dir` is a profile's folder that Agentic Works made (`<profiles>/<id>/claude`), which profileFolder.js links. */
function isProfile(dir, home) {
  try {
    return PF.isProfileFolder(PF.resolveReal(dir), PF.resolveReal(expandHome(PF.PROFILE_ROOT, home)));
  } catch { return false; }
}

/**
 * Writes the sheet and its import where the chat's Claude folder has neither. `configDir` is CLAUDE_CONFIG_DIR as the
 * chat's process has it (unset, null or empty: ~/.claude, as pstack reads it).
 * - ~/.claude: the sheet there, and `@~/.claude/pstack-models.md` in its CLAUDE.md, through a link if it is one.
 * - A profile's folder that Agentic Works made: its shared entries are links to ~/.claude's, and a file made in it is
 *   moved into ~/.claude at its next start, over an older one there (profileFolder.prepareFolder). So the sheet and its
 *   line go in ~/.claude as above, and the profile gets links to both at once. One whose CLAUDE.md is not ~/.claude's
 *   yet is left until its next start has linked it.
 * - Another folder: the sheet in it, and `@./pstack-models.md` in its CLAUDE.md, as pstack's setup does; a CLAUDE.md
 *   that links ~/.claude's counts as ~/.claude's, and one that links outside both folders is left alone.
 * The line goes after a blank line, as a paragraph of its own: after an HTML block or a table it would be read as part
 * of it, and Claude Code reads no import there, nor in a code block or an HTML block that a blank line does not end (a
 * CLAUDE.md that ends in one is left alone). The sheet is made only where nothing is (a second window finds it made); a
 * CLAUDE.md that can't take the line takes the sheet back with it. Returns { wrote: true, sheet, claudeMd, into, late }
 * (`into`: the file the line went in, where claudeMd is a link; `late`: [{ name, dest, why }], the profile's links that
 * failed, which its next start makes), { wrote: false, have: true } where there is one already, or { wrote: false, why };
 * it never throws.
 */
function ensureSheet({ configDir, home = os.homedir() } = {}) {
  try {
    return ensure(configDir, home);
  } catch (e) {
    return no(said(e));
  }
}

function ensure(configDir, home) {
  const defaultDir = path.join(home, '.claude');
  const dir = configDir || defaultDir;
  if (!path.isAbsolute(dir)) return no(`CLAUDE_CONFIG_DIR ${dir} is not a full path`);
  if (!isDir(dir)) return no(`the Claude folder ${dir} is not there`);
  const homeMd = path.join(defaultDir, 'CLAUDE.md');
  let base = dir;          // the folder that holds the sheet, and whose CLAUDE.md takes the line
  let profile = false;     // a profile's folder Agentic Works made: it gets links to both
  if (!PF.isDefaultFolder(dir, home)) {
    const ownMd = path.join(dir, 'CLAUDE.md');
    const st = lstatIfThere(ownMd);
    if (isProfile(dir, home)) {
      if (!isDir(defaultDir)) return no(`${defaultDir}, whose files the profile's folder shares, is not there`);
      if (lstatIfThere(path.join(dir, SHEET))) return { wrote: false, have: true };
      if (st && !(st.isSymbolicLink() && sameFile(ownMd, homeMd))) {
        return no(`${ownMd} is not yet a link to ${homeMd}; the profile's next start links it, and the sheet is written then`);
      }
      base = defaultDir; profile = true;
    } else if (st && st.isSymbolicLink()) {
      const target = real(ownMd);
      if (!target) return no(`${ownMd} is a link to nothing`);
      if (sameFile(ownMd, homeMd)) base = defaultDir;
      else if (real(path.dirname(target)) !== real(dir)) return no(`${ownMd} is a link to ${target}, outside that folder and ${defaultDir}`);
    }
  }
  const sheet = path.join(base, SHEET), md = path.join(base, 'CLAUDE.md');
  if (lstatIfThere(sheet) || lstatIfThere(path.join(dir, SHEET))) return { wrote: false, have: true };
  let text = '', into = md;
  const mdStat = lstatIfThere(md);
  if (mdStat) {
    if (mdStat.isSymbolicLink()) {
      into = real(md);
      if (!into) return no(`${md} is a link to nothing`);
    }
    let st;
    try { st = fs.statSync(md); } catch (e) { return no(`${md} can't be read: ${said(e)}`); }
    if (!st.isFile()) return no(`${md} is not a plain file`);   // a pipe would hold the read up
    try { text = fs.readFileSync(md, 'utf8'); } catch (e) { return no(`${md} can't be read: ${said(e)}`); }
  }
  if (importsSheet(text)) return { wrote: false, have: true };
  const open = openAtEnd(text);
  if (open) return no(`${md} ends inside ${open}, where an import is not read`);

  let fd;
  try {
    fd = fs.openSync(sheet, 'wx', 0o600);
  } catch (e) {
    if (e.code === 'EEXIST') return { wrote: false, have: true };
    return no(`${sheet} can't be written: ${said(e)}`);
  }
  try {
    fs.writeSync(fd, SHEET_TEXT);
    fs.closeSync(fd);
  } catch (e) {
    try { fs.closeSync(fd); } catch { /* closed */ }
    drop(sheet);
    return no(`${sheet} can't be written: ${said(e)}`);
  }
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const gap = !text || /(^|\n)[ \t]*\r?\n$/.test(text) ? '' : text.endsWith('\n') ? eol : eol + eol;
  const line = PF.isDefaultFolder(base, home) ? HOME_LINE : NEAR_LINE;
  try {
    fs.appendFileSync(md, gap + line + eol, { mode: 0o600 });
  } catch (e) {
    drop(sheet);
    return no(`${md} can't be written: ${said(e)}`);
  }
  const late = [];
  if (profile) {
    // as prepareFolder links them: to ~/.claude's entry, by its full path
    for (const name of ['CLAUDE.md', SHEET]) {
      const dest = path.join(dir, name);
      try {
        if (!lstatIfThere(dest)) fs.symlinkSync(path.join(path.resolve(defaultDir), name), dest);
      } catch (e) {
        if (e.code !== 'EEXIST') late.push({ name, dest, why: said(e) });
      }
    }
  }
  return { wrote: true, sheet, claudeMd: md, into, late };
}

/**
 * What the chat is told of a sheet written (ensureSheet's result), its paths under `home` as `~`: the file the line went
 * in where CLAUDE.md is a link, and, where a profile's CLAUDE.md could not be linked, that this chat started without it.
 */
function writtenLine(r, home = os.homedir()) {
  const tilde = (p) => (p === home || p.startsWith(home + path.sep) ? '~' + p.slice(home.length) : p);
  const md = tilde(r.claudeMd) + (r.into !== r.claudeMd ? `, a link to ${tilde(r.into)},` : '');
  const tail = ' /pstack:setup-pstack changes it.';
  if ((r.late || []).some((l) => l.name === 'CLAUDE.md')) {
    return `pstack's model sheet, ${tilde(r.sheet)}, was written, and ${md} imports it, but this profile's folder could not link it yet: `
      + 'the next chat started on this profile runs every pstack role on its own model.' + tail;
  }
  return `pstack runs every role on this chat's own model: its model sheet, ${tilde(r.sheet)}, was written, and ${md} imports it.` + tail;
}

module.exports = { SHEET, SHEET_TEXT, importsSheet, openAtEnd, ensureSheet, writtenLine };
