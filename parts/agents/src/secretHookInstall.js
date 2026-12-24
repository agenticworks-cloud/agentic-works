'use strict';
// Installs the tool-output secret check's program and its Claude Code entries, and removes them (note 720).
// The program is eight files copied to ~/.local/share/agentic-works/secret-check/ (an older version's was in
// ~/.local/share/perch/secret-check/, and its entries are taken out: note 131); the entries are command hooks in Claude
// Code's settings.json; check.json and folders/ hold the settings the program reads on every tool call.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readSettings, writeJson, shq } = require('./terminalClaude');
const { ASK_MATCHER } = require('./toolSecrets');

const FILES = ['secretCheck.js', 'secretHide.js', 'mcpAnswers.js', 'agentCommand.js', 'toolSecrets.js', 'mcpOutput.js', 'secretWindows.js', 'secretHook.js'];   // copied in this order: each after what it needs
const EVENTS = ['PreToolUse', 'PostToolUse', 'PostToolUseFailure'];
const OWN_PROGRAM = '/agentic-works/secret-check/secretHook.js';
const OLD_PROGRAM = '/perch/secret-check/secretHook.js';   // an older version's: its entries are ours to take out

/** Where the program lives and which settings file Claude Code reads. */
function paths(env = process.env) {
  const home = env.HOME || os.homedir();
  return {
    dir: path.join(home, '.local', 'share', 'agentic-works', 'secret-check'),
    file: path.join(env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), 'settings.json'),
  };
}

/** The hook command: lets everything through when node or the program is gone. */
function entryCommand(node, dir) {
  const prog = path.join(dir, 'secretHook.js');
  return `[ -x ${shq(node)} ] && [ -f ${shq(prog)} ] || exit 0; exec env ELECTRON_RUN_AS_NODE=1 ${shq(node)} ${shq(prog)}`;
}

/** The three matcher groups appended to the user's hooks. PreToolUse's is the tab's own (ASK_MATCHER): the tools that may ask. */
function entries(node, dir) {
  const hook = () => ({ type: 'command', command: entryCommand(node, dir), timeout: 10 });
  return {
    PreToolUse: [{ matcher: ASK_MATCHER, hooks: [hook()] }],
    PostToolUse: [{ matcher: '*', hooks: [hook()] }],
    PostToolUseFailure: [{ matcher: '*', hooks: [hook()] }],
  };
}

/** Write a file whole or not at all: beside its target, then renamed over. */
function writeBeside(target, data, mode) {
  const tmp = `${target}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, data, { mode });
    fs.renameSync(tmp, target);
  } catch (e) { try { fs.unlinkSync(tmp); } catch (_) { /* never made */ } throw e; }
}

/** Copy the program's files (FILES) from srcDir into dir, the program last; a file that is the same already is left. */
function installProgram({ dir, srcDir }) {
  fs.mkdirSync(dir, { recursive: true });
  for (const f of FILES) {
    const data = fs.readFileSync(path.join(srcDir, f)), target = path.join(dir, f);
    let same = false;
    try { same = fs.readFileSync(target).equals(data); } catch (_) { /* not there yet */ }
    if (!same) writeBeside(target, data, 0o644);
  }
}

const names = (program) => (h) => !!h && typeof h.command === 'string' && h.command.includes(program);
const isCurrent = names(OWN_PROGRAM), isOld = names(OLD_PROGRAM);
const isOwn = (h) => isCurrent(h) || isOld(h);   // an older version's entries count: the install takes them out

/** The groups without the hooks `test` picks (ours, by default); a group left with none is dropped, the user's are kept as they were. */
function withoutOwn(groups, test = isOwn) {
  const out = [];
  for (const g of groups) {
    if (!g || !Array.isArray(g.hooks) || !g.hooks.some(test)) { out.push(g); continue; }
    const rest = g.hooks.filter((h) => !test(h));
    if (rest.length) out.push({ ...g, hooks: rest });
  }
  return out;
}

/**
 * A copy of the settings without the hooks `test` picks, and how many were taken out. An event's list, or `hooks`, that
 * this emptied is dropped; one that was empty already stays, as the user left it.
 */
function pruned(json, test) {
  const next = JSON.parse(JSON.stringify(json));
  let removed = 0;
  if (!next.hooks || typeof next.hooks !== 'object' || Array.isArray(next.hooks)) return { next, removed };
  const count = (groups) => groups.reduce((n, g) => n + (g && Array.isArray(g.hooks) ? g.hooks.filter(test).length : 0), 0);
  for (const ev of EVENTS) {
    if (!Array.isArray(next.hooks[ev])) continue;
    const n = count(next.hooks[ev]);
    if (!n) continue;
    removed += n;
    const left = withoutOwn(next.hooks[ev], test);
    if (left.length) next.hooks[ev] = left; else delete next.hooks[ev];
  }
  if (removed && !Object.keys(next.hooks).length) delete next.hooks;
  return { next, removed };
}

/**
 * Why a settings file that needs a change must be left as it is: 'link', a symbolic link (a dotfile manager's), which a
 * write beside it and a rename would cut; 'readOnly', one the user can't write, or that no one may (mode), which is their
 * no. Null when it may be written, or is not there yet (then it is made).
 */
function untouchable(file) {
  let st;
  try { st = fs.lstatSync(file); } catch (_) { return null; }
  if (st.isSymbolicLink()) return 'link';
  if (!(st.mode & 0o222)) return 'readOnly';
  try { fs.accessSync(file, fs.constants.W_OK); } catch (_) { return 'readOnly'; }
  return null;
}
const UNTOUCHABLE = { link: 'is a symbolic link', readOnly: 'is read-only' };

/** `next` written to the settings file, unless the file must be left as it is: then the refusal, else null. */
function writeSettingsFile(file, next) {
  const why = untouchable(file);
  if (why) return { ok: false, reason: why, error: `${file} ${UNTOUCHABLE[why]}` };
  writeJson(file, next);
  return null;
}

/**
 * Add the entries to the settings file (after the user's own); does nothing when Claude Code has no folder. A file that
 * would need a change it can't safely have is left as it is, and the answer says why: { ok: false, reason, error }, where
 * `reason` is 'notPlain' (not plain JSON, or not an object), 'unreadable', 'link' or 'readOnly' (untouchable). A link or
 * a read-only file that holds the entries already needs nothing.
 */
function installEntries({ file, node, dir }) {
  if (!fs.existsSync(path.dirname(file))) return { ok: true, changed: false };
  const r = readSettings(file);
  if (!r.ok) return { ok: false, reason: r.reason, error: r.error };
  const next = JSON.parse(JSON.stringify(r.json));
  const hooks = next.hooks && typeof next.hooks === 'object' && !Array.isArray(next.hooks) ? next.hooks : (next.hooks = {});
  const add = entries(node, dir);
  for (const ev of EVENTS) hooks[ev] = [...withoutOwn(Array.isArray(hooks[ev]) ? hooks[ev] : []), ...add[ev]];
  if (JSON.stringify(next) === JSON.stringify(r.json)) return { ok: true, changed: false };
  return writeSettingsFile(file, next) || { ok: true, changed: true };
}

/** Whether the settings file (read through a link) holds an older version's entries (`old`) and this version's (`current`). */
function entriesIn(file) {
  const r = readSettings(file), out = { old: false, current: false };
  if (!r.ok || !r.json.hooks || typeof r.json.hooks !== 'object' || Array.isArray(r.json.hooks)) return out;
  for (const ev of EVENTS) {
    for (const g of Array.isArray(r.json.hooks[ev]) ? r.json.hooks[ev] : []) {
      for (const h of g && Array.isArray(g.hooks) ? g.hooks : []) { if (isOld(h)) out.old = true; if (isCurrent(h)) out.current = true; }
    }
  }
  return out;
}

/**
 * Take an older version's entries out of the settings file and keep everything else. Unlike installEntries, a link is
 * followed and its target written (a temp beside the target, renamed over it), so the link stays; the read-only check is
 * made on the target. { ok: true, changed } or { ok: false, reason } with 'readOnly', 'unreadable' or 'notPlain'.
 */
function removeOldEntries(file) {
  let target;
  try { target = fs.realpathSync(file); } catch (e) {
    return e && e.code === 'ENOENT' ? { ok: true, changed: false } : { ok: false, reason: 'unreadable' };
  }
  const r = readSettings(target);
  if (!r.ok) return { ok: false, reason: r.reason };
  const { next, removed } = pruned(r.json, isOld);
  if (!removed) return { ok: true, changed: false };
  if (untouchable(target)) return { ok: false, reason: 'readOnly' };   // a real path is never a link
  try { writeJson(target, next); } catch (_) { return { ok: false, reason: 'readOnly' }; }
  return { ok: true, changed: true };
}

/**
 * Take our entries out of the settings file, an older version's too, and keep everything else. A file with none of them
 * is not written; one that can't safely be changed is left as it is, with installEntries' answers and reasons.
 */
function removeEntries(file) {
  const r = readSettings(file);
  if (!r.ok) return { ok: false, reason: r.reason, error: r.error };
  const { next, removed } = pruned(r.json, isOwn);
  if (!removed) return { ok: true, changed: false };
  return writeSettingsFile(file, next) || { ok: true, changed: true };
}

/**
 * Whether the check is on for any call outside the tabs, by the settings writeCheck wrote in `dir`: at the user's level,
 * or in a folder's own file. A closed window's folder counts, as Claude Code may still run there, and so does a folder
 * that isn't there now: its disk may only be unmounted. A file that can't be read says nothing, as for the program.
 */
function onSomewhere(dir) {
  const on = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')).enabled === true; } catch (_) { return false; } };
  if (on(path.join(dir, 'check.json'))) return true;
  let files = [];
  try { files = fs.readdirSync(path.join(dir, 'folders')); } catch (_) { /* none yet */ }
  return files.some((f) => f.endsWith('.json') && on(path.join(dir, 'folders', f)));
}

/**
 * Remove our entries (removeEntries, with its reasons; anything else that fails has reason 'error') and the program's
 * folder. The folder goes either way, and with it the program the entries run, so an entry left behind lets everything
 * through.
 */
function uninstall({ file, dir }) {
  let result = { ok: true };
  try {
    const r = removeEntries(file);
    if (!r.ok) result = r;
  } catch (e) { result = { ok: false, reason: 'error', error: e.message }; }
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { if (result.ok) result = { ok: false, reason: 'error', error: e.message }; }
  return result;
}

/** A folder's own settings file: folders/<SHA-256 of its path, in hex>.json, as the program looks it up. */
function folderFile(dir, folder) {
  return path.join(dir, 'folders', crypto.createHash('sha256').update(folder).digest('hex') + '.json');
}

/**
 * Write the settings the program reads. check.json: the user's level (`enabled`, `ignore`, `commands`), the Not a secret
 * hashes (`allowed`) and the extension's folder, the same from every window. Each of `folders`, the folders this window
 * has open, `{ path, enabled?, ignore?, commands? }` with only the keys the folder or its workspace sets: a file of its
 * own. Nothing is read or merged, so windows writing at once never lose each other's folders; a closed window's folders
 * stay, as Claude Code may still run there. Each file is whole or not there, mode 0600.
 */
function writeCheck(dir, data, folders) {
  const { extension, enabled, ignore, commands, allowed } = data;
  fs.mkdirSync(path.join(dir, 'folders'), { recursive: true });
  writeBeside(path.join(dir, 'check.json'), JSON.stringify({ version: 1, extension, enabled, ignore, commands, allowed }, null, 2) + '\n', 0o600);
  for (const f of folders || []) writeBeside(folderFile(dir, f.path), JSON.stringify(f, null, 2) + '\n', 0o600);
}

module.exports = { FILES, paths, entryCommand, entries, installProgram, installEntries, removeEntries, onSomewhere, entriesIn, removeOldEntries, uninstall, writeCheck, folderFile, OWN_PROGRAM, OLD_PROGRAM };

// VS Code runs this after the extension is gone: never throw, always exit 0.
if (require.main === module && process.argv.includes('--uninstall')) {
  try { uninstall(paths()); } catch (_) { /* nothing more to do */ }
  process.exit(0);
}
