'use strict';
// Installs the tool-output secret check's program and its Claude Code entries, and removes them (note 112).
// The program is three files copied to ~/.local/share/perch/secret-check/; the entries are command hooks in Claude
// Code's settings.json; check.json holds the settings the program reads on every tool call.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readSettings, writeJson, shq } = require('./terminalClaude');

const FILES = ['secretHook.js', 'toolSecrets.js', 'secretCheck.js'];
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

/** The three matcher groups appended to the user's hooks. */
function entries(node, dir) {
  const hook = () => ({ type: 'command', command: entryCommand(node, dir), timeout: 10 });
  return {
    PreToolUse: [{ matcher: 'Bash|Read|Write|Edit|MultiEdit|NotebookEdit', hooks: [hook()] }],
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

/** Copy the program's three files from srcDir into dir. */
function installProgram({ dir, srcDir }) {
  fs.mkdirSync(dir, { recursive: true });
  for (const f of FILES) writeBeside(path.join(dir, f), fs.readFileSync(path.join(srcDir, f)), 0o644);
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

/** Add the entries to the settings file (after the user's own); does nothing when Claude Code has no folder. */
function installEntries({ file, node, dir }) {
  if (!fs.existsSync(path.dirname(file))) return { ok: true, changed: false };
  const r = readSettings(file);
  if (!r.ok) return { ok: false, error: r.error };
  const next = JSON.parse(JSON.stringify(r.json));
  const hooks = next.hooks && typeof next.hooks === 'object' && !Array.isArray(next.hooks) ? next.hooks : (next.hooks = {});
  const add = entries(node, dir);
  for (const ev of EVENTS) hooks[ev] = [...withoutOwn(Array.isArray(hooks[ev]) ? hooks[ev] : []), ...add[ev]];
  if (JSON.stringify(next) === JSON.stringify(r.json)) return { ok: true, changed: false };
  writeJson(file, next);
  return { ok: true, changed: true };
}

/** Remove our entries and the program's folder. A settings file that isn't plain JSON is left as it is. */
function uninstall({ file, dir }) {
  let result = { ok: true };
  try {
    if (fs.existsSync(file)) {
      const r = readSettings(file);
      if (!r.ok) result = { ok: false, error: r.error };
      else if (r.json.hooks && typeof r.json.hooks === 'object' && !Array.isArray(r.json.hooks)) {
        const next = JSON.parse(JSON.stringify(r.json));
        for (const ev of EVENTS) {
          if (!Array.isArray(next.hooks[ev])) continue;
          const left = withoutOwn(next.hooks[ev]);
          if (left.length) next.hooks[ev] = left; else delete next.hooks[ev];
        }
        if (!Object.keys(next.hooks).length) delete next.hooks;
        if (JSON.stringify(next) !== JSON.stringify(r.json)) writeJson(file, next);
      }
    }
  } catch (e) { result = { ok: false, error: e.message }; }
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { if (result.ok) result = { ok: false, error: e.message }; }
  return result;
}

/** Write check.json: `data` with the folders of `mine`, keeping the other windows' folders already there. */
function writeCheck(dir, data, mine) {
  let kept = {};
  try {
    const old = JSON.parse(fs.readFileSync(path.join(dir, 'check.json'), 'utf8')).folders;
    if (old && typeof old === 'object') for (const [k, v] of Object.entries(old)) if (!mine.includes(k)) kept[k] = v;
  } catch (_) { kept = {}; }
  fs.mkdirSync(dir, { recursive: true });
  writeBeside(path.join(dir, 'check.json'), JSON.stringify({ version: 1, ...data, folders: { ...kept, ...data.folders } }, null, 2) + '\n', 0o600);
}

module.exports = { FILES, paths, entryCommand, entries, installProgram, installEntries, uninstall, writeCheck };

// VS Code runs this after the extension is gone: never throw, always exit 0.
if (require.main === module && process.argv.includes('--uninstall')) {
  try { uninstall(paths()); } catch (_) { /* nothing more to do */ }
  process.exit(0);
}
