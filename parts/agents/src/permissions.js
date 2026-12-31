'use strict';
// What a workspace's switches allow a Claude tab to do without asking (note 710).
// Pure rules: no VS Code API, no storage; a host keeps the switches and calls decide().
const fs = require('fs');
const os = require('os');
const path = require('path');
const { tildePath } = require('./gateway');
const { mcpKind, COPY_DIRS } = require('./toolSecrets');

const ROWS = [
  { id: 'read', label: 'Read files and search them' },
  { id: 'edit', label: 'Edit and create files' },
  { id: 'delete', label: 'Delete files' },
  { id: 'shell', label: 'Run shell commands' },
  { id: 'commit', label: 'git commit' },
  { id: 'push', label: 'git push' },
  { id: 'web', label: 'Fetch from the web' },
  { id: 'mcpRead', label: 'Read from Jira, Confluence, Teams, …' },
  { id: 'mcpChange', label: 'Send, post or change in Jira, Confluence, Teams, …' },
  { id: 'agents', label: 'Start sub-agents' },
];
// a fresh install: every switch on (Sean, 2026-12-03: "on fresh installation, enable the switch")
const DEFAULTS = Object.fromEntries(ROWS.map(r => [r.id, true]));
// five switches are a workspace's own (and later a copy's); five are central, one value for every Claude tab (note 710,
// "Per copy, central, and this tab")
const FOLDER_ROWS = ['read', 'edit', 'delete', 'commit', 'push'];
const CENTRAL_ROWS = ['shell', 'web', 'mcpRead', 'mcpChange', 'agents'];
const COMMAND_ROWS = ['delete', 'commit', 'push'];   // the folder rows a command's words need (classifyCommand)
const THIS_COPY = 'this copy';   // the note's "allowed (this copy)": a row decided by a copy's own value
const EVERYWHERE = 'everywhere';   // the note's "allowed (…)" when every switch that decided is central
// /tmp's folders, beyond the Repos list, when the host is told to cover them: reading and editing there, nothing else
const TMP = '/tmp';
const TMP_VALUES = Object.fromEntries(FOLDER_ROWS.map(id => [id, id === 'read' || id === 'edit']));
// Agentic Works' copies, which its parts write under home for a Claude tab to read (note 710, "Agentic Works' copies"):
// a folder under home, as plain names (`*`: any one), and the names of the copies in it. Teams' chats and channels
// (~/.cache/agentic-works/copies/teams), Jira's tickets and Confluence's pages (copies/jira), the Repos part's PR and
// commit pages (copies/repos; note 521), and the Email part's threads (copies/email; note 320), with each part's
// current item, Teams' and Email's lists of what needs him (note 630) and Teams' chat names (note 242), at the top of
// ~/.cache/agentic-works (note 131). Then an older version's, which it keeps writing until its windows are reloaded: ~/.chirp, ~/.jay,
// ~/.cache/agentic-works/repo-pages and ~/.cache/agentic-works/email
const COPIES = [
  ['.cache/agentic-works', /^current\.(teams|jira|confluence|email)$|^current-(pr|commit)\.md$|^needs-you\.(teams|email)$|^chat-names\.teams$/],
  ['.cache/agentic-works/copies/teams/chats', /\.teams$/], ['.cache/agentic-works/copies/teams/channels', /\.teams$/],
  ['.cache/agentic-works/copies/jira/issues', /\.jira$/], ['.cache/agentic-works/copies/jira/pages', /\.confluence$/],
  ['.cache/agentic-works/copies/email/threads', /\.email$/],
  ['.cache/agentic-works/copies/repos/*/*', /^(pr-\d+|commit-[0-9a-f]+)\.md$/],
  ['.chirp', /^current\.teams$/], ['.chirp/chats', /\.teams$/], ['.chirp/channels', /\.teams$/],
  ['.jay', /^current\.(jira|confluence)$/], ['.jay/issues', /\.jira$/], ['.jay/pages', /\.confluence$/],
  ['.cache/agentic-works/repo-pages', /^current-(pr|commit)\.md$/], ['.cache/agentic-works/repo-pages/*/*', /^(pr-\d+|commit-[0-9a-f]+)\.md$/],
  ['.cache/agentic-works/email', /^current\.email$/], ['.cache/agentic-works/email/threads', /\.email$/],
].map(([dir, name]) => ({ dir: dir.split('/'), name }));
// the folders they are listed in (~/.cache/agentic-works/copies, and an older version's), and everything inside them: a
// listing shows names only. The secret check names the same folders when a Read of them brings someone else's text into a session (note 720, Sends)
const COPY_FOLDERS = COPY_DIRS.map(d => d.split('/'));

/**
 * Real path of p; a path not there yet is its nearest existing ancestor's real path plus the rest. Null when p, or a
 * folder on its way, is there and does not resolve (a link to nothing, a loop): where it leads is not known.
 */
function place(p, realpath) {
  const rest = [];
  let cur = path.resolve(p);
  for (;;) {
    try { return path.join(realpath(cur), ...rest); } catch (_) { /* below */ }
    try { fs.lstatSync(cur); return null; } catch (e) { if (!e || e.code !== 'ENOENT') return null; }   // only "not there" climbs
    const up = path.dirname(cur);
    if (up === cur) return path.join(cur, ...rest);
    rest.unshift(path.basename(cur));
    cur = up;
  }
}
const isDir = p => { try { return fs.statSync(p).isDirectory(); } catch (_) { return false; } };
/** child's path from parent ('' for parent itself), or null when child is not parent or inside it. */
function inside(parent, child) {
  const rel = path.relative(parent, child);
  return rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel) ? null : rel;
}
/** The name of something directly in home that makes it home's own: a dot name, or Library in any case. */
const ownName = n => n.startsWith('.') || n.toLowerCase() === 'library';
/**
 * A path as a Mac's disk compares it: in any case (ſ as s, ẞ as ß too), composed or not; lowercased first, so nothing
 * lowercasing joins is split. Elsewhere this only asks more often.
 */
const fold = p => p.toLowerCase().normalize('NFC').toUpperCase().toLowerCase().normalize('NFC');
const within = (parent, child) => inside(fold(parent), fold(child));

/**
 * Where the link at p leads (place); for a link to nothing yet, where writing through it puts the file. Null when that
 * is not known: a loop, a link that cannot be read.
 */
function landing(p, realpath) {
  let cur = p;
  for (let hop = 0; hop < 8; hop++) {
    const real = place(cur, realpath);
    if (real !== null) return real;
    let to;
    try { to = fs.readlinkSync(cur); } catch (_) { return null; }
    cur = path.resolve(path.dirname(cur), to);
  }
  return null;
}

/**
 * What is never covered, for coverOf: home as named and as it lands (`homes`), whose dot folders and Library are its
 * own; where home's own entries lead when they are links (`roots`), as a dotfiles repository's ~/.ssh or ~/.gitconfig
 * does, a listed workspace too (~/.repos a link to ~/code); and Claude Code's folder, as an absolute claudeDir puts it
 * (`roots` too). Home is read once for this: the caller keeps what it gives for the rest of a question.
 */
function ownOf(home, claudeDir, realpath) {
  const realHome = place(home, realpath);
  const homes = [path.resolve(home), ...(realHome === null ? [] : [realHome])];
  const roots = [];
  let entries = [];
  try { entries = fs.readdirSync(home, { withFileTypes: true }); } catch (_) { /* no home to read: no links in it */ }
  for (const e of entries) {
    if (!ownName(e.name) || !e.isSymbolicLink()) continue;
    const to = landing(path.join(home, e.name), realpath);
    if (to !== null) roots.push(to);
  }
  if (typeof claudeDir === 'string' && path.isAbsolute(claudeDir)) {
    roots.push(path.resolve(claudeDir));
    const real = place(claudeDir, realpath);
    if (real !== null) roots.push(real);
  }
  return { homes, realHome: realHome === null ? path.resolve(home) : realHome, roots };
}

/**
 * Whether a path, as named and as it lands (real), is never covered (ownOf): in home's own named either way, in where
 * home's own leads, or a file home's own reaches by the same names through a link deeper in (~/.config/nvim a link into
 * a dotfiles repository, as stow makes it: the repository's nvim/.config/nvim/init.lua is ~/.config/nvim/init.lua).
 */
function isOwn(named, real, own, realpath) {
  for (const h of own.homes) for (const q of [named, real]) {
    const rel = within(h, q);
    if (rel && ownName(rel.split(path.sep)[0])) return true;
  }
  if (own.roots.some(r => within(r, real) !== null)) return true;
  const segs = real.split(path.sep);
  for (let i = 1; i < segs.length; i++) {
    if (!ownName(segs[i])) continue;
    const via = place(path.join(own.realHome, ...segs.slice(i)), realpath);
    if (via !== null && fold(via) === fold(real)) return true;
  }
  return false;
}

/** Whether a search of real reaches home's own or Claude Code's folder (ownOf): it asks, whoever holds the folder. */
const reachesOwn = (real, own) => [...own.homes, ...own.roots].some(r => within(real, r) !== null);

/**
 * The workspace whose switches decide for p, as written in `workspaces`, or null. Its folders are covered, dot folders
 * as any other (a repository's .git, .vscode, .claude), and everything inside them; files directly in it are not.
 * asDir: p is a tab's working folder (a workspace itself counts); else p is a path a tool names.
 * search: p is a folder a search reaches into; one that is or holds a listed workspace would reach past its switches.
 * home: its own dot folders and Library (~/.ssh, ~/.claude, ~/Library/LaunchAgents) are never covered, whichever
 * workspace holds them, named by home's path or by where they lead (isOwn); nor is a search that reaches them.
 * claudeDir: Claude Code's folder, an absolute path ($CLAUDE_CONFIG_DIR by default), is never covered either.
 * own: what ownOf gave for these, when the caller has it already.
 */
function coverOf(p, workspaces, { asDir = false, search = false, realpath = fs.realpathSync, home = os.homedir(), claudeDir = process.env.CLAUDE_CONFIG_DIR, own = null } = {}) {
  const real = place(p, realpath);
  if (real === null) return null;
  own = own || ownOf(home, claudeDir, realpath);
  if (search && reachesOwn(real, own)) return null;
  if (isOwn(path.resolve(p), real, own, realpath)) return null;
  let best = null;
  for (const w of workspaces) {
    const rw = place(w, realpath);
    if (rw === null) continue;
    if (search && inside(real, rw) !== null) return null;
    const rel = inside(rw, real);   // `..odd` is a name, not a way up
    if (rel === null || (rel === '' && !asDir)) continue;
    if (!best || rw.length > best.rw.length) best = { w, rw, rel };
  }
  if (!best) return null;
  if (best.rel === '') return best.w;
  if (!asDir && !best.rel.includes(path.sep) && !isDir(real)) return null;
  return best.w;
}

/**
 * Who holds p for the folder switches: the checked-out copies (keys of `copies`, as real paths) that hold p, deepest
 * first, and the workspace coverOf gives, or null. A copy holds its folder and everything in it, files directly in it
 * too; home's own (isOwn) is held by none. opts are coverOf's.
 */
function holdersOf(p, workspaces, copies, opts = {}) {
  const { realpath = fs.realpathSync, home = os.homedir(), claudeDir = process.env.CLAUDE_CONFIG_DIR } = opts;
  const own = opts.own || ownOf(home, claudeDir, realpath);
  const workspace = coverOf(p, workspaces, { ...opts, realpath, home, own });
  const real = place(p, realpath);
  const held = [];
  if (real !== null && !isOwn(path.resolve(p), real, own, realpath)) {
    for (const c of Object.keys(copies || {})) {
      const rc = place(c, realpath);
      if (rc !== null && within(rc, real) !== null) held.push(rc);
    }
  }
  held.sort((a, b) => b.length - a.length);
  return { copies: held, workspace };
}

/**
 * A command's words: quotes and backslashes dropped, so a quoted `sh -c` string's words count and `\rm` is rm; split on
 * blanks and the shell's punctuation, `=` and `!` too, so `alias.p=push` and `'!rm …'` give their words up.
 */
const words = command => String(command || '').replace(/["'\\]/g, '').split(/[\s;&|(){}<>`=!]+/).filter(Boolean);

/**
 * The kinds of thing a shell command does; always includes 'shell'. Found in its words wherever they stand, as the page
 * says: rm, rmdir or unlink (by basename) deletes; a git word followed later by commit or push commits or pushes. Asking
 * too often (`git log --grep push`) is the accepted direction.
 */
function classifyCommand(command) {
  const kinds = new Set(['shell']);
  let git = false;
  for (const w of words(command)) {
    const name = path.basename(w);
    if (['rm', 'rmdir', 'unlink'].includes(name)) kinds.add('delete');
    if (name === 'git') git = true;
    else if (git && w === 'commit') kinds.add('commit');
    else if (git && w === 'push') kinds.add('push');
  }
  return kinds;
}

/**
 * A command's words as the shell reads them, and its separators: [{ word, dyn, glob, tilde } | { op }], and whether
 * it holds what this does not follow (risky): `$(…)`, a backtick, a subshell or group, a here-document, `;;`, an open
 * quote. dyn: a `$` in it; glob: an unquoted *, ?, [ or {; tilde: an unquoted ~ first. A comment is dropped; the word
 * after a redirect is marked (target).
 */
function shellTokens(command) {
  const s = String(command || ''), out = [];
  let risky = false, cur = null, target = false;
  const start = () => { if (!cur) cur = { word: '', dyn: false, glob: false, tilde: false }; };
  const end = () => { if (cur) { if (cur.word === '{' || cur.word === '}') risky = true; if (target) cur.target = true; target = false; out.push(cur); cur = null; } };
  const op = o => { end(); out.push({ op: o }); };
  for (let i = 0; i < s.length; i++) {
    const c = s[i], n = s[i + 1];
    if (c === ' ' || c === '\t') end();
    else if (c === '\n') {
      // after ||, && or | (|& too) a line break continues the list, as the shell reads it: no separator
      end();
      const last = out[out.length - 1];
      if (!(last && ['||', '&&', '|'].includes(last.op))) op(';');
    }
    else if (c === '#' && !cur) { while (i + 1 < s.length && s[i + 1] !== '\n') i++; }
    else if (c === '\\') { if (n === '\n') { i++; continue; } start(); if (n !== undefined) cur.word += n; i++; }
    else if (c === "'") { start(); const j = s.indexOf("'", i + 1); if (j === -1) { risky = true; cur.word += s.slice(i + 1); i = s.length; } else { cur.word += s.slice(i + 1, j); i = j; } }
    else if (c === '"') {
      start();
      let j = i + 1;
      for (; j < s.length && s[j] !== '"'; j++) {
        if (s[j] === '\\' && '$`"\\\n'.includes(s[j + 1])) { j++; if (s[j] !== '\n') cur.word += s[j]; continue; }
        if (s[j] === '$') { cur.dyn = true; if (s[j + 1] === '(') risky = true; }
        if (s[j] === '`') risky = true;
        cur.word += s[j];
      }
      if (j >= s.length) risky = true;
      i = j;
    }
    else if (c === '$') { start(); cur.dyn = true; if (n === '(') risky = true; cur.word += c; }
    else if (c === '`') { risky = true; start(); cur.word += c; }
    else if (c === '(' || c === ')') { risky = true; op(';'); }
    else if (c === '&' && n === '&') { op('&&'); i++; }
    else if (c === '|' && n === '|') { op('||'); i++; }
    else if (c === '|') { op('|'); if (n === '&') i++; }
    else if (c === ';') { if (n === ';' || n === '&') risky = true; op(';'); }
    else if (c === '<' || c === '>' || (c === '&' && n === '>')) {
      if (cur && /^\d+$/.test(cur.word) && !cur.dyn) cur = null;   // 2>…: the 2 is the redirect's
      else end();
      if (c === '<' && (n === '<' || n === '(')) risky = true;
      if (c === '>' && n === '(') risky = true;
      while (i + 1 < s.length && '<>&|'.includes(s[i + 1])) i++;
      target = true;
    }
    else if (c === '&') op('&');
    else {
      if (c === '~' && !cur) { start(); cur.tilde = true; }
      start();
      if ('*?[{'.includes(c)) cur.glob = true;
      cur.word += c;
    }
  }
  end();
  return { tokens: out, risky };
}

const NO_ARG_GIT = new Set(['-p', '--paginate', '-P', '--no-pager', '--no-replace-objects', '--literal-pathspecs', '--glob-pathspecs',
  '--noglob-pathspecs', '--icase-pathspecs', '--no-optional-locks', '--no-advice']);

/**
 * Where a command's delete, commit and push happen: { delete|commit|push: { dirs, unknown } } for the kinds
 * classifyCommand finds. A literal `cd` moves the folder (from the tab's folder, workdir; `~` from home) and `git -C`
 * moves that git's; every folder a kind may happen in is in dirs. unknown: the folder may be one this cannot read, so
 * workdir stands for it: a command naming no folder (the shell keeps its folder from one command to the next), `cd`
 * with `$`, a backtick, `-` or a pattern, pushd, popd, `--git-dir`, `--work-tree`, a kind word not the command itself
 * (`xargs rm`, `env -C x git push`, `bash -c "…"`), and anything the shell does that this does not follow.
 * realpath: as decide's, for `git -C` and `cd -P`, which go by where the folder lands.
 */
function commandFolders(command, workdir, home, realpath = fs.realpathSync) {
  const kinds = [...classifyCommand(command)].filter(k => FOLDER_ROWS.includes(k));
  if (!kinds.length) return {};
  // a folder the command may be in: { dir, how }, how 'start' (the tab's folder, unknown, but a cd from it is read
  // from it), 'known', or 'lost' (unknown, and a relative cd from it too)
  const START = { dir: path.resolve(workdir), how: 'start' }, LOST = { dir: path.resolve(workdir), how: 'lost' };
  const union = (...ls) => { const m = new Map(); for (const l of ls) for (const e of l) m.set(e.how === 'known' ? e.dir : '\0' + e.how, e); return [...m.values()]; };
  // where a literal folder named from e leads; physical: from e as it lands (git -C, cd -P)
  const move = (e, w, physical) => {
    if (!w || w.dyn || w.glob || w.word === '' || w.word === '-') return LOST;
    let to = w.word;
    if (w.tilde) {
      if (!home || !(to === '~' || to.startsWith('~/'))) return LOST;
      to = path.join(home, to.slice(1));
    }
    if (path.isAbsolute(to)) return { dir: path.resolve(to), how: 'known' };
    if (e.how === 'lost') return LOST;
    const base = physical ? place(e.dir, realpath) : e.dir;
    return base === null ? LOST : { dir: path.resolve(base, to), how: 'known' };
  };
  const { tokens, risky } = shellTokens(command);
  // the simple commands, with the separator after each
  const cmds = [];
  let words = [];
  for (const t of tokens) {
    if (t.op) { cmds.push({ words, after: t.op }); words = []; } else words.push(t);
  }
  cmds.push({ words, after: ';' });
  const at = Object.fromEntries(kinds.map(k => [k, []]));
  const found = (k, ls) => { if (at[k]) at[k] = union(at[k], ls, risky ? [LOST] : []); };
  // or: a || since the last ;, & or line, so a cd joined by && may be skipped (`a || cd x && b` is `(a || cd x) && b`)
  let cur = [START], fallback = [], before = ';', or = false, git = false;
  for (const { words: ws, after } of cmds) {
    const args = ws.filter(w => !w.target);
    let ci = 0;
    while (ci < args.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(args[ci].word)) ci++;
    const assigns = args.slice(0, ci).map(w => w.word.split('=')[0]);
    const head = args[ci], name = head && !head.dyn ? path.basename(head.word) : null;
    // that git's folders: -C moves them; options it cannot follow lose them
    let gitAt = null;
    if (name === 'git') {
      gitAt = assigns.some(a => a === 'GIT_DIR' || a === 'GIT_WORK_TREE') ? [LOST] : cur;
      for (let i = ci + 1; i < args.length; i++) {
        const o = args[i].word;
        if (!o.startsWith('-') || args[i].dyn) break;
        if (o === '-C') { const w = args[++i]; gitAt = gitAt.map(e => move(e, w, true)); }
        else if (o === '-c') i++;
        else if (!NO_ARG_GIT.has(o) && !/^--(exec-path|namespace|config-env|list-cmds)=/.test(o)) { gitAt = [LOST]; break; }
      }
    }
    // each delete, commit or push in it, found as classifyCommand finds them, in its words
    for (let i = 0; i < args.length; i++) {
      for (const w of String(args[i].word).replace(/["'\\]/g, '').split(/[\s;&|(){}<>`=!]+/).filter(Boolean)) {
        const whole = w === args[i].word && !args[i].dyn;
        if (['rm', 'rmdir', 'unlink'].includes(path.basename(w))) found('delete', i === ci && whole ? cur : [LOST]);
        if (path.basename(w) === 'git') git = true;
        else if (git && (w === 'commit' || w === 'push')) found(w, gitAt && i > ci && whole ? gitAt : [LOST]);
      }
    }
    // where the next commands run
    const changes = ['cd', 'pushd', 'popd'];
    if (name === 'cd' || name === 'pushd' || name === 'popd') {
      let to;
      if (name !== 'cd') to = [LOST];
      else {
        let i = ci + 1, physical = false;
        for (; i < args.length && /^-[LPe@]+$/.test(args[i].word); i++) if (args[i].word.includes('P')) physical = true;
        if (args[i] && args[i].word === '--') i++;
        const rest = args.slice(i);
        to = rest.length > 1 ? [LOST] : rest.length === 0 ? (home ? [{ dir: path.resolve(home), how: 'known' }] : [LOST])
          : cur.map(e => move(e, rest[0], physical));
      }
      // after `cd x &&` the next commands run in x; elsewhere the cd may have failed, been skipped after a ||, or run in
      // a pipeline's own shell
      if (after === '&&' && before !== '|' && !or) { fallback = union(fallback, cur); cur = union(to); }
      else cur = union(cur, to, or ? [LOST] : []);
    } else if (['eval', 'source', '.', 'exec', 'builtin', 'command'].includes(name) || args.some((w, i) => i !== ci && changes.includes(w.word))) {
      cur = union(cur, [LOST]);
    }
    // after ;, ||, & or a line, a cd joined by && may not have run
    if (after !== '&&' && after !== '|') { cur = union(cur, fallback); fallback = []; }
    if (after === '||') or = true;
    else if (after === ';' || after === '&') or = false;
    before = after;
  }
  const out = {};
  for (const k of kinds) {
    const ls = at[k].length ? at[k] : [LOST];   // found by classifyCommand but not here: where, unknown
    out[k] = { dirs: [...new Set(ls.map(e => e.dir))], unknown: ls.some(e => e.how !== 'known') };
  }
  return out;
}

const READ_TOOLS = new Set(['Read', 'Grep', 'Glob', 'LS', 'NotebookRead']);
const EDIT_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);
const SEARCH_TOOLS = new Set(['Grep', 'Glob', 'LS']);
// the field each names its path in: the one it acts on, whatever else its input holds
const PATH_FIELD = { Read: 'file_path', Write: 'file_path', Edit: 'file_path', MultiEdit: 'file_path', NotebookEdit: 'notebook_path', NotebookRead: 'notebook_path', Grep: 'path', Glob: 'path', LS: 'path' };
// An MCP tool reads or changes by the words of its name (toolSecrets' mcpKind, which the secret check asks by too); the
// codebase search is allowed already, and no switch answers it
function mcpRow(tool) {
  const kind = mcpKind(tool);
  return kind === 'read' ? 'mcpRead' : kind === 'change' ? 'mcpChange' : null;
}

/**
 * The folder an absolute or `~/` Glob pattern searches, as Claude Code splits it: the part before the first segment
 * holding *, ?, [ or {, or, for a pattern with none, the folder holding what it names, trailing slashes dropped, as
 * dirname drops them (`~/.jay/` searches home for `.jay`). Null for a pattern of the search's own folder; false for one
 * with a `..` segment, whose reach is not known.
 */
function globBase(pattern) {
  if (typeof pattern !== 'string') return null;
  const segs = pattern.split('/');
  if (segs.includes('..')) return false;
  if (!path.isAbsolute(pattern) && !pattern.startsWith('~/')) return null;
  const i = segs.findIndex(s => /[*?[{]/.test(s));
  if (i !== -1) return segs.slice(0, i).join('/') || '/';
  while (segs.length > 1 && segs[segs.length - 1] === '') segs.pop();
  return segs.slice(0, -1).join('/') || '/';
}

/**
 * The rows a tool call needs and the path it names, or null when switches never answer it. A search (`search`) naming no
 * path goes by the tab's folder; Glob's own folder (`base`) is judged too. A file tool naming no file of its own asks.
 */
function rowsFor(tool, input) {
  input = input || {};
  const field = PATH_FIELD[tool], v = field && input[field], named = typeof v === 'string' && v.trim() ? v : null;
  if (field && !named && !SEARCH_TOOLS.has(tool)) return null;
  if (SEARCH_TOOLS.has(tool)) {
    const base = tool === 'Glob' ? globBase(input.pattern) : null;
    return base === false ? null : { rows: ['read'], path: named, search: true, ...(base ? { base } : {}) };
  }
  if (READ_TOOLS.has(tool)) return { rows: ['read'], path: named };
  if (EDIT_TOOLS.has(tool)) return { rows: ['edit'], path: named };
  // Monitor runs its command as a shell command; one that opens a socket instead asks
  if (tool === 'Bash' || (tool === 'Monitor' && typeof input.command === 'string' && input.ws === undefined)) return { rows: [...classifyCommand(input.command)], path: null };
  if (tool === 'BashOutput' || tool === 'KillShell' || tool === 'TaskStop') return { rows: ['shell'], path: null };
  if (tool === 'WebFetch' || tool === 'WebSearch') return { rows: ['web'], path: null };
  if (tool === 'Task' || tool === 'Agent') return { rows: ['agents'], path: null };
  if (tool.startsWith('mcp__')) { const r = mcpRow(tool); return r && { rows: [r], path: null }; }
  return null;
}

/** Where p lands under home (real), as names, when it is there: null elsewhere, or not there. */
function underHome(p, realHome, realpath) {
  let real;
  try { real = realpath(p); } catch (_) { return null; }
  const rel = inside(realHome, real);
  return rel ? { real, segs: rel.split(path.sep) } : null;
}
/**
 * Whether p is one of Agentic Works' copies (COPIES) where it lands: a file in a copy's folder under home, by a copy's
 * name, and no other name of a file (a hard link). Judged where it lands, so a link planted there, or their folder a
 * link, reads nothing else.
 */
function isCopy(p, realHome, realpath) {
  const u = underHome(p, realHome, realpath);
  if (!u) return false;
  let st;
  try { st = fs.statSync(u.real); } catch (_) { return false; }
  if (!st.isFile() || st.nlink !== 1) return false;
  const dir = u.segs.slice(0, -1), name = u.segs[u.segs.length - 1];
  return COPIES.some(c => c.dir.length === dir.length && c.dir.every((d, i) => d === '*' || d === dir[i]) && c.name.test(name));
}
/** Whether p is a folder the copies are listed in (COPY_FOLDERS), or inside one, where it lands. */
function inCopyFolder(p, realHome, realpath) {
  const u = underHome(p, realHome, realpath);
  if (!u || !isDir(u.real)) return false;
  return COPY_FOLDERS.some(f => f.length <= u.segs.length && f.every((d, i) => d === u.segs[i]));
}
/**
 * Whether a call only reads Agentic Works' copies: Read, or Grep of one file, naming a copy; Glob or LS naming only
 * folders they are listed in (a Glob's own folder too). What Claude Code says it is held up on must be one of those.
 */
function readsCopies(tool, r, blockedPath, at, realHome, realpath) {
  const file = p => isCopy(at(p), realHome, realpath), folder = p => inCopyFolder(at(p), realHome, realpath);
  const named = [r.path, r.base].filter(Boolean);
  const ok = tool === 'Read' || tool === 'Grep' ? !!r.path && file(r.path)
    : tool === 'Glob' || tool === 'LS' ? named.length > 0 && named.every(folder) : false;
  if (!ok || blockedPath === undefined || blockedPath === null) return ok;
  return typeof blockedPath === 'string' && !!blockedPath.trim() && (file(blockedPath) || folder(blockedPath));
}

/**
 * { from, rows } when every needed switch is on (answer yes), else null. A central row (shell, web, Jira…, sub-agents)
 * is judged by its one central value, whatever the tab's folder; a folder row (read, edit, delete, commit, push) by the
 * workspace covering the folder, as before; `from` is that workspace, or 'everywhere' when every needed row is central.
 * A command's delete, commit and push are judged in each folder it works in (commandFolders), not the tab's.
 * A path Claude Code says the call is held up on (blockedPath) must be covered too, as a named path, by a workspace with
 * the call's folder switches on there; a plain command needs only that coverage.
 * claudeDir: CLAUDE_CONFIG_DIR as the tab's environment has it (the extension's own when not said): Claude Code's
 * folder, set (an empty one too) from the tab's folder as Claude Code reads it, composed.
 * centralValues: { row: bool } of the central rows; one not true there asks.
 * copyValues: { realPath: { row: bool } }, a checked-out copy's own values; for a folder row the deepest folder holding the
 * path with a value decides: a copy's own (from 'this copy') over its workspace's, a workspace deeper than the copy its own.
 */
function decide({ tool, input, mode, workdir, blockedPath, claudeDir = process.env.CLAUDE_CONFIG_DIR }, { workspaces, valuesOf, centralValues = () => ({}), copyValues = () => ({}), realpath = fs.realpathSync, home = os.homedir() }) {
  if (mode === 'plan') return null;
  const r = rowsFor(tool, input);
  if (!r) return null;
  const central = centralValues() || {};
  if (!r.rows.filter(id => CENTRAL_ROWS.includes(id)).every(id => central[id] === true)) return null;
  const folderRows = r.rows.filter(id => FOLDER_ROWS.includes(id));
  const cc = typeof claudeDir === 'string' ? path.resolve(workdir, claudeDir.normalize('NFC')) : null;
  const opts = { realpath, home, own: ownOf(home, cc, realpath) };
  // a path as Claude Code reads it, so that the one judged is the one acted on: trimmed, `~` and `~/…` from home
  const at = p => { const s = p.trim(); return s === '~' ? home : s.startsWith('~/') ? path.join(home, s.slice(2)) : path.resolve(workdir, s); };
  // reading Agentic Works' copies is reading from Jira, Confluence, Teams, …: the central switch decides, in every tab
  if (readsCopies(tool, r, blockedPath, at, opts.own.realHome, realpath)) return central.mcpRead === true ? { from: EVERYWHERE, rows: ['mcpRead'] } : null;
  // every folder the call names is covered, else the tab's is (when a folder switch is needed); the first decides the
  // note. A search naming no folder searches the tab's, so it is judged as one naming it
  const copies = (typeof copyValues === 'function' && copyValues()) || {};
  const copyKeys = Object.keys(copies).map(c => ({ rc: place(c, realpath), v: copies[c] })).filter(c => c.rc !== null && isObj(c.v));
  const ownVal = (rc, id) => { const v = copyKeys.find(c => fold(c.rc) === fold(rc)); return v && typeof v.v[id] === 'boolean' ? v.v[id] : undefined; };
  // the one switch value that decides a folder row for a path, and whether a copy's own value gave it
  const judge = (p, extra, rows = folderRows) => {
    // a search that reaches what coverOf refuses (a workspace inside it, home's own, Claude Code's folder) asks, whatever a copy says
    if (extra && extra.search) {
      const real = place(p, realpath);
      if (real === null || reachesOwn(real, opts.own) || workspaces.some(w => { const rw = place(w, realpath); return rw !== null && inside(real, rw) !== null; })) return null;
    }
    const h = holdersOf(p, workspaces, copies, { ...opts, ...extra });
    const rw = h.workspace === null ? null : place(h.workspace, realpath);
    // a workspace deeper than a copy holding the path is the deeper folder: it decides, as a deeper workspace does
    const held = h.copies.filter(rc => rw === null || rc.length >= rw.length);
    const covered = h.workspace !== null || held.some(rc => FOLDER_ROWS.some(id => ownVal(rc, id) !== undefined));
    if (!covered) return null;
    let byCopy = false;
    for (const id of rows) {
      let v;
      for (const rc of held) { v = ownVal(rc, id); if (v !== undefined) { byCopy = true; break; } }
      if (v === undefined && h.workspace !== null) v = valuesOf(h.workspace)[id];
      if (v !== true) return null;
    }
    if (extra && extra.search) {   // a search of a folder holding a copy reaches it: its own switch off asks
      const real = place(p, realpath);
      for (const { rc, v } of copyKeys) if (real !== null && fold(rc) !== fold(real) && within(real, rc) !== null && rows.some(id => v[id] === false)) return null;
    }
    return byCopy ? THIS_COPY : (h.workspace !== null ? h.workspace : THIS_COPY);
  };
  // every folder the call names is covered, else the tab's is (when a folder switch is needed); the first decides the
  // note. A search naming no folder searches the tab's, so it is judged as one naming it
  const named = [r.path, r.base].filter(Boolean);
  const from = [];
  let mixed = false;   // a command's rows judged by a copy's own value and by a workspace: the yes line says this copy
  if (named.length) from.push(...named.map(p => judge(at(p), { search: !!r.search })));
  else if (folderRows.length && (tool === 'Bash' || tool === 'Monitor')) {
    // a command's delete, commit and push, each in every folder it may happen in (commandFolders); one whose folder
    // may be another goes by the tab's, unless a copy inside the tab's folder has its own value for it that differs:
    // the tab's decision is yes here, so a copy's own off asks (a `cd` made earlier may have gone there)
    const cf = commandFolders((input || {}).command, workdir, home, realpath);
    const realWork = place(workdir, realpath);
    for (const id of folderRows) {
      const { dirs, unknown } = cf[id] || { dirs: [workdir], unknown: true };
      for (const dir of dirs) from.push(judge(dir, { asDir: true }, [id]));
      if (unknown && (realWork === null || copyKeys.some(c => within(realWork, c.rc) !== null && c.v[id] === false))) from.push(null);
    }
    mixed = from.includes(THIS_COPY);
  } else if (folderRows.length) from.push(judge(workdir, r.search ? { search: true } : { asDir: true }));
  if (blockedPath !== undefined && blockedPath !== null) from.push(typeof blockedPath === 'string' && blockedPath.trim() ? judge(at(blockedPath), {}) : null);
  if (!from.every(f => f !== null)) return null;
  return { from: folderRows.length ? (mixed ? THIS_COPY : from[0]) : EVERYWHERE, rows: r.rows };
}

/** One line for the transcript: what was let through and by which workspace. */
function describeAllowed(tool, input, from, home) {
  input = input || {};
  const tilde = (s) => tildePath(s, home || '');   // no home given: as it is
  // in a command, home only where it is a whole path prefix: not /home/leeann, nor /mnt/home/lee, for home /home/lee
  const prefix = home && new RegExp(`(^|[^\\w.~+@%/-])${home.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^\\w.~+@%-])`, 'g');
  let target = input.file_path || input.notebook_path || input.path;
  if (target) target = tilde(target);
  else if (input.command) {
    const c = prefix ? String(input.command).replace(prefix, '$1~') : String(input.command);
    target = c.length > 60 ? c.slice(0, 60) + '…' : c;
  } else target = input.url || input.query || '';
  const where = from === THIS_COPY || from === EVERYWHERE ? from : tilde(from);   // a name, not a folder: as it is
  return `${tool}${target ? ' ' + target : ''} — allowed (${where})`;
}

const STALE_MS = 10000;
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * The switches kept per workspace (the five folder rows) and centrally (the five central rows), and the workspaces Repos
 * lists; nothing here waits on Repos (note 710). tmp says, at each question, whether /tmp's folders are covered too.
 */
function createPermissionsHost({ memento, run, title, now = Date.now, tmp = () => false, onList = () => {}, onSet = () => {} }) {
  // the keys: per workspace; the defaults an older build settled (no longer read or written, left in the memento); central
  const KEY = 'perch.permissions', CENTRAL = 'perch.permissions.central', COPIES_KEY = 'perch.permissions.copies';
  let list = [], answeredAt = null, inflight = null;
  const folderDefaults = Object.fromEntries(FOLDER_ROWS.map(id => [id, DEFAULTS[id]]));
  // what is kept, or null when it cannot be read (not an object of objects of booleans)
  const kept = () => {
    const v = memento.get(KEY);
    if (v === undefined) return {};
    return isObj(v) && Object.values(v).every(o => isObj(o) && Object.values(o).every(b => typeof b === 'boolean')) ? v : null;
  };
  // the central rows kept (only those differing from on), or null when it cannot be read (not an object of booleans)
  const keptCentral = () => {
    const v = memento.get(CENTRAL);
    if (v === undefined) return {};
    return isObj(v) && Object.values(v).every(b => typeof b === 'boolean') ? v : null;
  };
  // a copy's own values, by its folder made real, or null when they cannot be read (not an object of objects of booleans)
  const keptCopies = () => {
    const v = memento.get(COPIES_KEY);
    if (v === undefined) return {};
    return isObj(v) && Object.values(v).every(o => isObj(o) && Object.values(o).every(b => typeof b === 'boolean')) ? v : null;
  };
  const copyKey = p => place(p, fs.realpathSync) || path.resolve(p);
  const copyValuesOf = p => {
    const k = keptCopies() || {}, key = copyKey(p), mine = Object.prototype.hasOwnProperty.call(k, key) ? k[key] : {};
    return Object.fromEntries(FOLDER_ROWS.filter(id => Object.prototype.hasOwnProperty.call(mine, id)).map(id => [id, mine[id]]));
  };
  const valuesOf = ws => {
    const k = kept(), mine = (k && Object.prototype.hasOwnProperty.call(k, ws) && k[ws]) || {};
    return Object.fromEntries(FOLDER_ROWS.map(id => [id, Object.prototype.hasOwnProperty.call(mine, id) ? mine[id] : folderDefaults[id]]));
  };
  // a row it does not know is left out; unreadable reads as the defaults here, and decide() asks for everything
  const centralValues = () => {
    const k = keptCentral() || {};
    return Object.fromEntries(CENTRAL_ROWS.map(id => [id, Object.prototype.hasOwnProperty.call(k, id) ? k[id] : DEFAULTS[id]]));
  };
  async function set(ws, row, value) {
    if (row !== 'all' && !FOLDER_ROWS.includes(row)) return;   // a central row is not a workspace's
    const next = { ...(kept() || {}) };   // an unreadable value is replaced by just this change
    const rows = row === 'all' ? FOLDER_ROWS : [row];
    const mine = { ...(Object.prototype.hasOwnProperty.call(next, ws) ? next[ws] : {}) };
    for (const id of rows) { if (value === folderDefaults[id]) delete mine[id]; else mine[id] = value; }
    if (Object.keys(mine).length) next[ws] = mine; else delete next[ws];
    await memento.update(KEY, next);
    onSet();
  }
  // value null: Back to the workspace's, which drops the copy's own value; else the copy's own value, kept even when it
  // equals the workspace's (the workspace may change)
  async function setCopy(p, row, value) {
    if (row !== 'all' && !FOLDER_ROWS.includes(row)) return;
    if (value !== null && typeof value !== 'boolean') return;
    const next = { ...(keptCopies() || {}) }, key = copyKey(p);
    const mine = { ...(Object.prototype.hasOwnProperty.call(next, key) ? next[key] : {}) };
    for (const id of row === 'all' ? FOLDER_ROWS : [row]) { if (value === null) delete mine[id]; else mine[id] = value; }
    if (Object.keys(mine).length) next[key] = mine; else delete next[key];
    await memento.update(COPIES_KEY, next);
    onSet();
  }
  async function setCentral(row, value) {
    if (row !== 'all' && !CENTRAL_ROWS.includes(row)) return;
    const next = { ...(keptCentral() || {}) };
    for (const id of row === 'all' ? CENTRAL_ROWS : [row]) { if (value === DEFAULTS[id]) delete next[id]; else next[id] = value; }
    await memento.update(CENTRAL, next);
    onSet();
  }
  // any of the three stores unreadable: decide asks for everything, so every view shows every row off and says so
  const anyBroken = () => kept() === null || keptCentral() === null || keptCopies() === null;
  function view(ws) {
    const v = valuesOf(ws), on = FOLDER_ROWS.filter(id => v[id]).length;
    const out = { path: ws, title: title(), all: on === FOLDER_ROWS.length ? true : on === 0 ? false : null, rows: ROWS.filter(r => FOLDER_ROWS.includes(r.id)).map(r => ({ id: r.id, label: r.label, value: v[r.id] })) };
    if (anyBroken()) { out.broken = true; for (const r of out.rows) r.value = false; out.all = false; }
    return out;
  }
  const labelOf = Object.fromEntries(ROWS.map(r => [r.id, r.label]));
  const allOf = vals => { const on = vals.filter(Boolean).length; return on === vals.length ? true : on === 0 ? false : null; };
  // the workspaces a question goes by, /tmp's folders too when covered and not listed (decide's own rule), and their values
  const scope = () => {
    const listed = workspaces();
    if (!tmp() || listed.includes(TMP)) return { list: listed, vals: valuesOf, tmpOn: false };
    return { list: [...listed, TMP], vals: w => w === TMP ? TMP_VALUES : valuesOf(w), tmpOn: true };
  };
  // one folder row for a folder, as decide judges a path in it: the nearest holder with a value (a copy's own over its
  // workspace's, a workspace deeper than the copy its own); `self` is the folder's own real path, whose value is 'copy'
  function judgeRow(p, id, sc, copies) {
    const h = holdersOf(p, sc.list, copies, { asDir: true });
    const rw = h.workspace === null ? null : place(h.workspace, fs.realpathSync);
    const held = h.copies.filter(rc => rw === null || rc.length >= rw.length);
    for (const rc of held) {
      const mine = Object.entries(copies).find(([k]) => { const r = place(k, fs.realpathSync); return r !== null && fold(r) === fold(rc); });
      if (mine && typeof mine[1][id] === 'boolean') return { value: mine[1][id], kind: 'copy', place: rc };
    }
    if (h.workspace !== null) {
      const tmpKind = sc.tmpOn && h.workspace === TMP;
      return { value: sc.vals(h.workspace)[id] === true, kind: tmpKind ? 'tmp' : 'workspace', place: h.workspace };
    }
    return { value: false, kind: 'none', place: null };
  }
  // a checked-out copy's switches: its own where it has one, else the covering workspace's, else off
  function copyView(p) {
    const sc = scope(), copies = keptCopies() || {}, self = place(p, fs.realpathSync);
    const h = holdersOf(p, sc.list, copies, { asDir: true });
    const rows = FOLDER_ROWS.map(id => {
      const j = judgeRow(p, id, sc, copies);
      const own = self !== null && j.kind === 'copy' && fold(j.place) === fold(self);
      return { id, label: labelOf[id], value: j.value, from: own ? 'copy' : j.kind === 'none' ? 'none' : 'workspace', place: j.place };
    });
    const out = { path: p, title: title(), all: allOf(rows.map(r => r.value)), workspace: h.workspace, rows };
    if (anyBroken()) { out.broken = true; for (const r of rows) r.value = false; out.all = false; }   // decide asks for everything
    return out;
  }
  // the five central switches; any store unreadable, decide asks for everything, so they show off
  function centralView() {
    const broken = anyBroken(), v = centralValues();
    const rows = CENTRAL_ROWS.map(id => ({ id, label: labelOf[id], value: broken ? false : v[id] }));
    const out = { title: title(), all: allOf(rows.map(r => r.value)), rows };
    if (broken) out.broken = true;
    return out;
  }
  // the ten rows for a Claude tab: its folder's rows as decide would judge a path in it, the central ones everywhere
  function tabView({ workdir, mode } = {}) {
    const sc = scope(), copies = keptCopies() || {}, c = centralView(), folderBroken = anyBroken();
    const rows = ROWS.map(r => {
      if (CENTRAL_ROWS.includes(r.id)) return { id: r.id, label: r.label, value: c.rows.find(x => x.id === r.id).value, kind: 'central', place: null };
      if (typeof workdir !== 'string' || !workdir || folderBroken) return { id: r.id, label: r.label, ...(folderBroken && typeof workdir === 'string' && workdir ? { ...judgeRow(workdir, r.id, sc, copies), value: false } : { value: false, kind: 'none', place: null }) };
      const j = judgeRow(workdir, r.id, sc, copies);
      // decide's rule for a command naming no folder it can read: a copy inside the tab's folder with this row off asks
      if (j.value === true && COMMAND_ROWS.includes(r.id)) {
        const realWork = place(workdir, fs.realpathSync);
        const off = realWork === null ? null : Object.keys(copies).map(k => ({ rc: place(k, fs.realpathSync), v: copies[k] }))
          .filter(c => c.rc !== null && isObj(c.v) && c.v[r.id] === false && within(realWork, c.rc) !== null).sort((a, b) => a.rc.length - b.rc.length)[0];
        if (realWork === null) return { id: r.id, label: r.label, ...j, value: false };
        if (off) return { id: r.id, label: r.label, ...j, value: false, offIn: off.rc };
      }
      return { id: r.id, label: r.label, ...j };
    });
    const out = { workdir, mode, rows };
    if (c.broken || folderBroken) out.broken = true;
    return out;
  }
  function refresh() {
    if (inflight) return inflight;
    inflight = (async () => {
      try {
        const a = await run('gannet.workspaces');
        if (Array.isArray(a)) { const was = list; list = a.filter(x => typeof x === 'string'); answeredAt = now(); if (was.length !== list.length || was.some((x, i) => x !== list[i])) onList(); }
      } catch (e) {
        // the Repos part off (switched off live, or not started yet): its command is not there, so nothing is covered
        // until it answers; any other failure keeps the last answer
        if (/not found/.test(String(e && e.message))) { const had = list.length > 0; list = []; answeredAt = now(); if (had) onList(); }
      }
      finally { inflight = null; }
    })();
    return inflight;
  }
  function workspaces() {
    if (answeredAt === null || now() - answeredAt > STALE_MS) refresh();
    return list;
  }
  function decide(req) {
    if (kept() === null || keptCentral() === null || keptCopies() === null) return null;
    const copyValues = () => keptCopies() || {};
    const listed = workspaces();
    // /tmp's folders too, unless Repos lists /tmp itself: that workspace's own switches decide then
    if (!tmp() || listed.includes(TMP)) return module.exports.decide(req, { workspaces: listed, valuesOf, centralValues, copyValues });
    return module.exports.decide(req, { workspaces: [...listed, TMP], valuesOf: w => w === TMP ? TMP_VALUES : valuesOf(w), centralValues, copyValues });
  }
  /**
   * What the answers stand on, but for the disk, as one string: what is kept, the list of workspaces, and whether
   * /tmp's folders count. The answers ask the disk with calls that block, so who keeps one asks again once this is
   * another.
   */
  const stamp = () => JSON.stringify({ kept: memento.get(KEY), central: memento.get(CENTRAL), copies: memento.get(COPIES_KEY), list: workspaces(), tmp: !!tmp() });
  return { valuesOf, set, copyValuesOf, setCopy, centralValues, setCentral, view, copyView, centralView, tabView, workspaces, refresh, decide, stamp };
}

/** Whether a and b are one folder where they land, compared case-folded as copies are (note 710). */
function samePlace(a, b, realpath = fs.realpathSync) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const ra = place(a, realpath), rb = place(b, realpath);
  return ra !== null && rb !== null && fold(ra) === fold(rb);
}

module.exports = { samePlace, commandFolders, holdersOf, ROWS, FOLDER_ROWS, CENTRAL_ROWS, DEFAULTS, EDIT_TOOLS, classifyCommand, rowsFor, coverOf, decide, describeAllowed, createPermissionsHost };
