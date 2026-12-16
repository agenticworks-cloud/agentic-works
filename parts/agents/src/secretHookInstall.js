'use strict';
// Installs the tool-output secret check's program and its Claude Code entries, and removes them (note 112).
// The program is eight files copied to ~/.local/share/perch/secret-check/; the entries are command hooks in Claude
// Code's settings.json; check.json and folders/ hold the settings the program reads on every tool call.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readSettings, writeJson, shq } = require('./terminalClaude');
const { ASK_MATCHER } = require('./toolSecrets');

const FILES = ['secretCheck.js', 'secretHide.js', 'mcpAnswers.js', 'agentCommand.js', 'toolSecrets.js', 'mcpOutput.js', 'secretWindows.js', 'secretHook.js'];   // copied in this order: each after what it needs
const EVENTS = ['PreToolUse', 'PostToolUse', 'PostToolUseFailure'];
const OWN = '/perch/secret-check/secretHook.js';

/** Where the program lives and which settings file Claude Code reads. */
function paths(env = process.env) {
  const home = env.HOME || os.homedir();
  return {
    dir: path.join(home, '.local', 'share', 'perch', 'secret-check'),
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

const isOwn = (h) => !!h && typeof h.command === 'string' && h.command.includes(OWN);

/** The groups without our hooks; a group left with none is dropped, the user's are kept as they were. */
function withoutOwn(groups) {
  const out = [];
  for (const g of groups) {
    if (!g || !Array.isArray(g.hooks) || !g.hooks.some(isOwn)) { out.push(g); continue; }
    const rest = g.hooks.filter((h) => !isOwn(h));
    if (rest.length) out.push({ ...g, hooks: rest });
  }
  return out;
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

/**
 * Remove our entries and the program's folder. A settings file that isn't plain JSON, can't be read, is a link or is
 * read-only is left as it is, with installEntries' reasons; anything else that fails has reason 'error'. The folder goes
 * either way, and with it the program the entries run, so an entry left behind lets everything through.
 */
function uninstall({ file, dir }) {
  let result = { ok: true };
  try {
    if (fs.existsSync(file)) {
      const r = readSettings(file);
      if (!r.ok) result = { ok: false, reason: r.reason, error: r.error };
      else if (r.json.hooks && typeof r.json.hooks === 'object' && !Array.isArray(r.json.hooks)) {
        const next = JSON.parse(JSON.stringify(r.json));
        for (const ev of EVENTS) {
          if (!Array.isArray(next.hooks[ev])) continue;
          const left = withoutOwn(next.hooks[ev]);
          if (left.length) next.hooks[ev] = left; else delete next.hooks[ev];
        }
        if (!Object.keys(next.hooks).length) delete next.hooks;
        if (JSON.stringify(next) !== JSON.stringify(r.json)) result = writeSettingsFile(file, next) || result;
      }
    }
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

module.exports = { FILES, paths, entryCommand, entries, installProgram, installEntries, uninstall, writeCheck, folderFile };

// VS Code runs this after the extension is gone: never throw, always exit 0.
if (require.main === module && process.argv.includes('--uninstall')) {
  try { uninstall(paths()); } catch (_) { /* nothing more to do */ }
  process.exit(0);
}
