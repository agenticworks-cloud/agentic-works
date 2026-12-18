'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');

const MAX_MATCHES = 2000;
const PREVIEW_LENGTH = 500;
const PREVIEW_CONTEXT = 100;

function ripgrepPath(appRoot) {
  const exe = process.platform === 'win32' ? 'rg.exe' : 'rg';
  if (appRoot) {
    for (const modules of ['node_modules.asar.unpacked', 'node_modules']) {
      for (const location of [
        ['@vscode', 'ripgrep-universal', 'bin', `${process.platform}-${process.arch}`],
        ['@vscode', 'ripgrep', 'bin'],
        ['vscode-ripgrep', 'bin'],
      ]) {
        const candidate = path.join(appRoot, modules, ...location, exe);
        try {
          fs.accessSync(candidate, fs.constants.X_OK);
          return candidate;
        } catch { /* Try the next VS Code layout, then PATH. */ }
      }
    }
  }
  return exe;
}

function isInside(root, file) {
  const relative = path.relative(root, file);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function outerRoots(scopes) {
  const result = [];
  for (const root of scopes) if (!result.some((parent) => isInside(parent, root))) result.push(root);
  return result;
}

// Hidden files and folders are searched in git checkouts only: there they are the repo's own (.github, .vscode,
// .env.example). Elsewhere they hold keys, tokens, caches and agent transcripts: a search of ~ showed lines of
// ~/.jira/credentials.json, and of the home folders inside it (a sandbox's .jira, a copied .ssh, a browser profile);
// walking what is hidden at the top of ~ made a search of ~ and /git for a word in no repo take 20 to 28 s.

/** The hidden entry at the top of `home` that `file` is in (~/.ssh for ~/.ssh/id_ed25519), or null. */
function hiddenTop(home, file) {
  if (!home || !isInside(home, file)) return null;
  const top = path.relative(home, file).split(path.sep)[0];
  return top.startsWith('.') ? path.join(home, top) : null;
}

const CHECKOUT_DEPTH = 4;   // how far below a searched folder in no checkout to look for checkouts
const CHECKOUT_BATCH = 64;  // folders read at once

/** Whether `dir` holds .git: a folder, or a worktree's file. */
async function hasGit(dir) {
  try { await fs.promises.lstat(path.join(dir, '.git')); return true; } catch { return false; }
}

/** Whether `dir` is in a git checkout: it, or a folder above it, holds .git. The home folder and the folders above it
 *  never count: a home kept in git, for dotfiles, would make everything in it a checkout. */
async function inCheckout(dir, home) {
  for (let at = dir; !(home && isInside(at, home)); at = path.dirname(at)) {
    if (await hasGit(at)) return true;
    if (path.dirname(at) === at) break;
  }
  return false;
}

/** The checkouts up to CHECKOUT_DEPTH folders below `root`, a folder in none; not inside a hidden folder or
 *  node_modules, nor through a symlink, nor inside another; nor the home folder or a folder above it. */
async function checkoutsBelow(root, home, signal) {
  const found = [];
  let level = [root];
  for (let depth = 0; depth <= CHECKOUT_DEPTH && level.length; depth++) {
    const next = [];
    for (let i = 0; i < level.length; i += CHECKOUT_BATCH) {
      if (signal?.aborted) throw abortError();
      await Promise.all(level.slice(i, i + CHECKOUT_BATCH).map(async (dir) => {
        let entries;
        try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return; }
        if (depth && !(home && isInside(dir, home)) && entries.some((entry) => entry.name === '.git')) { found.push(dir); return; }
        if (depth === CHECKOUT_DEPTH) return;
        for (const entry of entries) {
          if (entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules') next.push(path.join(dir, entry.name));
        }
      }));
    }
    level = next;
  }
  return found;
}

// The lines of the ignore file rg is given, run from the drive's root `base` (rg matches an ignore file's lines from the
// folder it runs in): each checkout's hidden entries allowed, `!/<path>/**/.*`, then the home folder's own left out
// again. A checkout on another drive, or with a control character in its path, is allowed nothing.
function ignoreRules(checkouts, home, base) {
  const literal = (dir) => {
    const relative = path.relative(base, dir);
    if (path.parse(dir).root !== base || !relative || /[\0-\x1f\x7f]/.test(dir)) return null;
    return `/${relative.split(path.sep).join('/').replace(/[\\*?[\]{}!#]/g, '\\$&')}`;
  };
  const allowed = [...new Set(checkouts.map(literal).filter(Boolean).map((dir) => `!${dir}/**/.*`))].sort();
  const ownHome = home && literal(home);
  return allowed.length && ownHome ? [...allowed, `${ownHome}/.*`] : allowed;
}

let ignoreFileCount = 0;

// Commas separate patterns unless they are inside brace alternatives or a character class.
function splitGlobs(value) {
  const globs = [];
  let start = 0, braces = 0, inClass = false;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '[') inClass = true;
    else if (ch === ']') inClass = false;
    else if (!inClass && ch === '{') braces++;
    else if (!inClass && ch === '}') braces--;
    else if (!inClass && !braces && ch === ',') {
      globs.push(value.slice(start, i).trim());
      start = i + 1;
    }
  }
  globs.push(value.slice(start).trim());
  return globs.filter(Boolean);
}

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function wordPattern(query, regex) {
  const pattern = regex ? query : escapeRegex(query);
  const before = /\w/.test(pattern[0]) ? '\\b' : '';
  const after = /\w/.test(pattern[pattern.length - 1]) ? '\\b' : '';
  return before + pattern + after;
}

function globSource(glob) {
  let source = '';
  let braces = 0;
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];
    if (ch === '*') {
      if (glob[i + 1] === '*') {
        while (glob[i + 1] === '*') i++;
        if (glob[i + 1] === '/') { source += '(?:[^/]+/)*'; i++; }
        else source += '.*';
      } else source += '[^/]*';
    } else if (ch === '?') source += '[^/]';
    else if (ch === '[' && glob.indexOf(']', i + 2) > 0) {
      const end = glob.indexOf(']', i + 2);
      const chars = glob.slice(i + 1, end).replace(/^!/, '^');
      source += `(?=[^/])[${chars.replace(/[\\[]/g, '\\$&')}]`;
      i = end;
    } else if (ch === '{') { source += '(?:'; braces++; }
    else if (ch === '}' && braces) { source += ')'; braces--; }
    else if (ch === ',' && braces) source += '|';
    else source += escapeRegex(ch);
  }
  return source;
}

function filtersFor(include, exclude, settings = []) {
  const allow = [], deny = splitGlobs(exclude).map((glob) => glob.replace(/^!/, ''));
  for (const glob of splitGlobs(include)) {
    if (glob.startsWith('!')) deny.push(glob.slice(1));
    else allow.push(glob);
  }
  // VS Code's files.exclude and search.exclude: it anchors a glob at the folder unless it starts with ** or /
  for (const glob of settings) if (typeof glob === 'string' && glob) deny.push(/^(?:\*\*|\/)/.test(glob) ? glob : `./${glob}`);
  const compile = (glob) => {
    const anchored = glob.startsWith('./') || glob.startsWith('/');
    const prefix = anchored || glob.startsWith('**/') ? '' : '(?:[^/]+/)*';
    const pattern = glob.replace(/^\.?\//, '').replace(/\/+$/, '');
    return new RegExp(`^${prefix}${globSource(pattern)}(?:/.*)?$`, process.platform === 'linux' ? 's' : 'is');
  };
  const excludes = deny.filter(Boolean);
  return {
    includes: allow.map(compile),
    excludes: excludes.map(compile),
    // Basename exclusions retain the same meaning across absolute roots, and let rg skip whole directories early;
    // `**/name` is one too (node_modules, from VS Code's settings).
    prune: excludes.map((glob) => glob.replace(/^\*\*\//, '')).filter((glob) => glob && !/[/{}[\]\\]/.test(glob)),
  };
}

function abortError() {
  const error = new Error('Search cancelled.');
  error.name = 'AbortError';
  return error;
}

function preview(hit, remaining) {
  const bytes = typeof hit.lines.text === 'string' ? Buffer.from(hit.lines.text) : Buffer.from(hit.lines.bytes, 'base64');
  const text = (hit.lines.text ?? bytes.toString()).replace(/\r?\n$/, '');
  const count = Math.min(remaining, hit.submatches.length);
  const column = Math.min(text.length, bytes.subarray(0, hit.submatches[0].start).toString().length);
  // Preserve the editor position even when the preview starts partway through a long line.
  let left = text.length <= PREVIEW_LENGTH ? 0 : Math.max(0, column - PREVIEW_CONTEXT);
  if (/[\uDC00-\uDFFF]/.test(text[left] || '')) left--;
  let right = Math.min(text.length, left + PREVIEW_LENGTH);
  if (/[\uDC00-\uDFFF]/.test(text[right] || '')) right--;
  const leading = left ? '…' : '';
  const trailing = right < text.length ? '…' : '';
  const ranges = [];
  let byteOffset = hit.submatches[0].start, charOffset = column;
  for (let i = 0; i < count; i++) {
    const { start, end } = hit.submatches[i];
    const from = charOffset + bytes.subarray(byteOffset, start).toString().length;
    if (from > right) break;
    charOffset = from + bytes.subarray(start, end).toString().length;
    byteOffset = end;
    ranges.push({ start: from - left + leading.length, end: Math.min(right, charOffset) - left + leading.length });
  }
  return { line: hit.line_number - 1, text: leading + text.slice(left, right) + trailing, column, count, ranges };
}

/**
 * `home`: the home folder, whose hidden entries at the top are left out (hiddenTop). `settingsExclude`: the globs of
 * VS Code's files.exclude and search.exclude that are on.
 */
async function searchFiles({ roots: folders, query, matchCase = false, wholeWord = false, regex = false, include = '', exclude = '',
  home = '', settingsExclude = [] }, { appRoot, signal, spawnProcess = spawn } = {}) {
  if (signal?.aborted) throw abortError();
  const scopes = [...new Set(folders.filter((root) => path.isAbsolute(root)).map((root) => path.normalize(root)))]
    .filter((root) => !root.split(path.sep).includes('.git')).sort((a, b) => a.length - b.length);
  const roots = outerRoots(scopes);
  if (!query || !roots.length) return { files: [], count: 0, limited: false };
  const homeDir = typeof home === 'string' && path.isAbsolute(home) ? path.resolve(home) : '';
  // rg skips hidden folders: a scope past one, from the nearest folder walked above it, is walked on its own
  const walked = [];
  for (const scope of scopes) {
    const above = walked.filter((folder) => isInside(folder, scope)).sort((a, b) => b.length - a.length)[0];
    if (!above || path.relative(above, scope).split(path.sep).some((name) => name.startsWith('.'))) walked.push(scope);
  }
  let filters;
  try { filters = filtersFor(include, exclude, Array.isArray(settingsExclude) ? settingsExclude : []); } catch { throw new Error('Invalid file glob.'); }
  // hidden files are searched in checkouts only: a walked folder in one, and the checkouts below a walked folder in none
  const checkouts = (await Promise.all(walked.map(async (folder) =>
    ((await inCheckout(folder, homeDir)) ? [folder] : checkoutsBelow(folder, homeDir, signal))))).flat();
  if (signal?.aborted) throw abortError();
  const base = path.parse(walked[0]).root;
  const rules = ignoreRules(checkouts, homeDir, base);
  let ignoreFile = null;
  if (rules.length) {
    ignoreFile = path.join(os.tmpdir(), `agentic-works-search-${process.pid}-${++ignoreFileCount}.ignore`);
    // without it, no hidden file is searched
    try { await fs.promises.writeFile(ignoreFile, `${rules.join('\n')}\n`, { mode: 0o600 }); } catch { ignoreFile = null; }
  }
  const removeIgnoreFile = () => { if (ignoreFile) fs.rm(ignoreFile, { force: true }, () => {}); };
  if (signal?.aborted) { removeIgnoreFile(); throw abortError(); }
  // Positive ripgrep globs override .gitignore, so apply includes to the matches that ripgrep already considers searchable.
  const args = ['--json', '--no-config', '--no-require-git', '--crlf',
    matchCase ? '--case-sensitive' : '--ignore-case', regex || wholeWord ? '--engine=auto' : '--fixed-strings'];
  for (const glob of filters.prune) args.push('--glob', `!${glob}`);
  if (ignoreFile) args.push('--ignore-file', ignoreFile);
  args.push('--glob', '!.git', '--regexp', wholeWord ? wordPattern(query, regex) : query, '--', ...walked);

  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawnProcess(ripgrepPath(appRoot), args, { cwd: base, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    } catch (error) {
      removeIgnoreFile();
      reject(error);
      return;
    }
    const lines = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
    const files = new Map();
    const shown = new Set();   // a file's line two walks reach is shown once
    let count = 0, limited = false, stderr = '', readError;
    const cancel = () => child.kill();
    signal?.addEventListener('abort', cancel, { once: true });
    child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr = (stderr + chunk).slice(0, 2000); });
    lines.on('line', (line) => {
      if (limited || readError || signal?.aborted) return;
      try {
        const record = JSON.parse(line);
        if (record.type !== 'match') return;
        const hit = record.data;
        // VS Code cannot represent a file name which is not valid UTF-8 as a local URI.
        if (typeof hit.path.text !== 'string' || !hit.submatches.length) return;
        const file = path.resolve(hit.path.text);
        const root = roots.find((candidate) => isInside(candidate, file));
        if (!root) return;
        // found under a hidden entry of the home folder through a folder above it: shown only for a scope inside it
        const hidden = hiddenTop(homeDir, file);
        if (hidden && !scopes.some((scope) => isInside(hidden, scope) && isInside(scope, file))) return;
        const relative = path.relative(root, file).split(path.sep).join('/');
        if (relative.split('/').includes('.git')) return;
        if (filters.excludes.length || filters.includes.length) {
          // Scan an overlapping folder once, but evaluate anchored filters relative to every configured scope.
          const relatives = scopes.filter((candidate) => isInside(candidate, file))
            .map((candidate) => path.relative(candidate, file).split(path.sep).join('/'));
          if (relatives.some((name) => filters.excludes.some((glob) => glob.test(name)))) return;
          if (filters.includes.length && !relatives.some((name) => filters.includes.some((glob) => glob.test(name)))) return;
        }
        const where = `${file}\0${hit.line_number}`;
        if (shown.has(where)) return;
        shown.add(where);
        if (!files.has(file)) files.set(file, { path: file, root, matches: [] });
        const match = preview(hit, MAX_MATCHES - count);
        files.get(file).matches.push(match);
        count += match.count;
        if (count === MAX_MATCHES) { limited = true; child.kill(); }
      } catch (error) {
        readError = error;
        child.kill();
      }
    });
    child.once('error', (error) => {
      signal?.removeEventListener('abort', cancel);
      removeIgnoreFile();
      reject(error.code === 'ENOENT' ? new Error('File search needs ripgrep (rg), which was not found.') : error);
    });
    child.once('close', (code) => {
      signal?.removeEventListener('abort', cancel);
      removeIgnoreFile();
      if (signal?.aborted) reject(abortError());
      else if (readError) reject(readError);
      else if (limited || code === 0 || code === 1) resolve({ files: [...files.values()], count, limited });
      else if (count && code === 2) resolve({ files: [...files.values()], count, limited, warning: 'Some files could not be searched.' });
      else reject(new Error(stderr.trim() || 'File search failed.'));
    });
  });
}

module.exports = { searchFiles, ripgrepPath, MAX_MATCHES };
