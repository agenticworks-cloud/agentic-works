'use strict';
// Model catalogs, read from the agents themselves. No VS Code dependency.
// A catalog is { defaultModel: { label, efforts, defaultEffort }, models: [{ value, label, description, efforts, defaultEffort }] }.
// Claude's defaultModel also has the model id and a description, and its entries the id each resolves to (resolved).
// efforts is the list of effort levels that model accepts; empty means the model has no effort control.
// A Claude entry Claude Code says has fast mode has fast: true (the default too, by the model it starts on); no other has the key.

const fs = require('fs');
const path = require('path');
const os = require('os');
const { privateSettings } = require('./settingsFile');

/** Top-level string keys of a TOML file: everything before the first [table]. Enough for ~/.codex/config.toml. */
function parseTopLevelToml(text) {
  const out = {};
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('[')) break;
    const m = /^([A-Za-z0-9_-]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)')\s*(?:#.*)?$/.exec(line);
    if (m) out[m[1]] = m[2] !== undefined ? m[2] : m[3];
  }
  return out;
}

/** Codex keeps its model list in ~/.codex/models_cache.json and the user's defaults in ~/.codex/config.toml. */
function loadCodexModels(home = path.join(os.homedir(), '.codex')) {
  let cache;
  try { cache = JSON.parse(fs.readFileSync(path.join(home, 'models_cache.json'), 'utf8')); } catch (_) { return null; }
  const all = (Array.isArray(cache && cache.models) ? cache.models : []).filter((m) => m && typeof m.slug === 'string');
  if (!all.length) return null;
  let cfg = {};
  try { cfg = parseTopLevelToml(fs.readFileSync(path.join(home, 'config.toml'), 'utf8')); } catch (_) { /* no config: codex picks */ }
  const levels = (m) => (Array.isArray(m.supported_reasoning_levels) ? m.supported_reasoning_levels : [])
    .map((l) => (l && typeof l === 'object' ? l.effort : l)).filter((l) => typeof l === 'string');
  // the user's configured effort applies to any model that accepts it; otherwise the model's own default
  const effortFor = (m) => { const e = levels(m); return (cfg.model_reasoning_effort && e.includes(cfg.model_reasoning_effort)) ? cfg.model_reasoning_effort : (m.default_reasoning_level || ''); };
  const entry = (m) => ({ value: m.slug, label: m.display_name || m.slug, description: m.description || '', efforts: levels(m), defaultEffort: effortFor(m) });
  const listed = all.filter((m) => m.visibility !== 'hide').sort((a, b) => (a.priority || 0) - (b.priority || 0)).map(entry);
  const def = cfg.model && all.find((m) => m.slug === cfg.model);
  const defaultModel = def ? { label: def.display_name || def.slug, slug: def.slug, efforts: levels(def), defaultEffort: effortFor(def) }
    : { label: cfg.model || '', slug: cfg.model || '', efforts: [...new Set(listed.flatMap((m) => m.efforts))], defaultEffort: cfg.model_reasoning_effort || '' };
  return { defaultModel, models: listed };
}

/**
 * Pure: turn the SDK's ModelInfo[] into a catalog. Each entry keeps the id it resolves to, by which a model the CLI
 * reports is named. `current` is the model the CLI says it is on before anything is chosen: what a new session starts on,
 * which ANTHROPIC_MODEL or the model in Claude Code's settings decide. The SDK's own "default" entry is Claude Code's
 * built-in default whatever those say, so it names defaultModel only when the CLI could not say.
 */
function normalizeClaudeModels(list, current) {
  const infos = (Array.isArray(list) ? list : []).filter((m) => m && typeof m.value === 'string');
  if (!infos.length) return null;
  const efforts = (m) => (m.supportsEffort && Array.isArray(m.supportedEffortLevels) ? m.supportedEffortLevels.slice() : []);
  // fast mode, where Claude Code says the model has it for this backend (none on Bedrock): the key is there only then
  const fast = (m) => (m && m.supportsFastMode === true ? { fast: true } : {});
  const def = infos.find((m) => m.value === 'default');
  const rest = infos.filter((m) => m.value !== 'default');
  const entry = (id) => (id ? rest.find((m) => m.value === id || m.resolvedModel === id) : null);
  const builtIn = (def && def.resolvedModel) || '';
  const model = (typeof current === 'string' && current) || builtIn;
  const m = entry(model), own = entry(builtIn);
  const label = m ? m.displayName || m.value : model;
  const description = model === builtIn ? (def && def.description) || ''
    : 'New sessions start on ' + label + ', which ANTHROPIC_MODEL or Claude Code\'s settings name. In a running session, choosing default gives Claude Code\'s own default' + (builtIn ? ', ' + ((own && own.displayName) || builtIn) : '') + '.';
  return {
    defaultModel: { label, model, description, efforts: m ? efforts(m) : def ? efforts(def) : [], defaultEffort: '', ...fast(m || def) },
    models: rest.map((x) => ({ value: x.value, label: x.displayName || x.value, resolved: x.resolvedModel || '', description: x.description || '', efforts: efforts(x), defaultEffort: '', ...fast(x) })),
  };
}

/**
 * A model id cut down to the model it names, whoever serves it. Claude Code names a model by its provider's id, and a
 * response names it by the model's own: `us.anthropic.claude-opus-5-5-v1:0`, `claude-opus-5-5[1m]` and `claude-opus-5-5`
 * are one model, and a dated id is its model without the date.
 */
function modelKey(id) {
  return String(id || '').trim().toLowerCase()
    .replace(/\[[^\]]*\]$/, '')            // [1m]: the same model, with a longer context window
    .replace(/^.*?(?=claude-)/, '')        // a provider's prefix: us.anthropic., global.anthropic.
    .replace(/-v\d+(?::\d+)?$/, '')        // Bedrock's version
    .replace(/[-@]\d{8}$/, '');            // a date, as the API and Vertex give one
}
/** Whether two ids name the same model (modelKey). An empty id names none. */
function sameModel(a, b) { return !!a && !!b && modelKey(a) === modelKey(b); }
/** The Claude family a model is of, by its id, its name or words that name it: the first of them in it, else ''. */
function modelFamily(id) { const m = /fable|opus|sonnet|haiku|mythos/i.exec(String(id || '')); return m ? m[0].toLowerCase() : ''; }

/** The catalog entry that is a model the CLI reported by its id: by value, or by the id it resolves to, else by the model the id names (modelKey); else null. */
function modelEntry(cat, id) {
  if (!id || !cat || !Array.isArray(cat.models)) return null;
  return cat.models.find((x) => x.value === id || (x.resolved && x.resolved === id))
    || cat.models.find((x) => sameModel(x.resolved || x.value, id)) || null;
}
/** What a catalog calls a model the CLI reported: its entry's name, else the id. */
function modelLabel(cat, id) { const m = modelEntry(cat, id); return m ? m.label : id || ''; }

/**
 * What fast mode costs, in the words the footer's toggle gives as its hint and a tab says as it is turned on (Claude
 * Code's fast mode page, 2026-12: fast mode and standard speed keep separate caches, so a switch either way bills again
 * what the other has not cached).
 */
const FAST_COST = 'Up to 2.5× faster output at a higher price, billed to usage credits on a subscription. Turned on mid-conversation, the conversation so far is billed again at that price. Each later switch bills part or all of it again.';

/**
 * What the transcript says when a model's safeguards refused a response and Claude Code retried it on another model:
 * Claude Code's own words, else perch's. `scope` 'local' is one response of a sub-agent or side question; otherwise the
 * session runs on the other model from then on.
 * @param {{ content?: string, from?: string, to?: string, scope?: string }} f
 */
function fallbackNote({ content, from, to, scope } = {}) {
  const said = String(content || '').trim();
  if (said) return said;
  const was = from || 'The model', now = to || 'another model';
  return `${was}'s safeguards stopped a response, and ${now} answered it instead` + (scope === 'local' ? '.' : `. This session runs on ${now} from now on.`);
}

/**
 * The model a CLI is on before anything is chosen, which a new session starts on; '' if it cannot say. The summary
 * answers from local figures, without the token-count requests of a full breakdown.
 */
async function startModel(q, timeoutMs = 5000) {
  if (!q || typeof q.getContextUsage !== 'function') return '';
  let timer;
  try {
    const u = await Promise.race([q.getContextUsage({ detail: 'summary' }), new Promise((r) => { timer = setTimeout(() => r(null), timeoutMs); })]);
    return u && typeof u.model === 'string' ? u.model : '';
  } catch (_) { return ''; } finally { clearTimeout(timer); }   // older CLI: the SDK's default entry names the default
}

/**
 * Pure: the SDK's SlashCommand[] as [{ name, description, hint, builtin?, aliases? }], sorted, without internal
 * (double-underscore) commands. `builtin` marks one of Claude Code's own; of two rows with one name, that is the one kept,
 * as it is the one /name runs.
 */
function normalizeCommands(list) {
  const byName = new Map();
  for (const c of Array.isArray(list) ? list : []) {
    if (!c || typeof c.name !== 'string' || !c.name || c.name.startsWith('__')) continue;
    const had = byName.get(c.name);
    if (had && (had.builtin || c.builtin !== true)) continue;
    const aliases = (Array.isArray(c.aliases) ? c.aliases : []).filter((a) => typeof a === 'string' && a);
    byName.set(c.name, Object.assign({ name: c.name, description: String(c.description || '').replace(/\s+/g, ' ').trim().slice(0, 160), hint: String(c.argumentHint || c.hint || '') },
      c.builtin === true ? { builtin: true } : {}, aliases.length ? { aliases } : {}));
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Pure: whether /name runs one of Claude Code's own commands, from its command list (normalizeCommands). Those take what
 * follows the name as their argument (/rename makes it the session's name), so a message starting with one goes as typed.
 * A typed alias runs the command it names, unless a command has it as its own name. A list that marks none of Claude
 * Code's own (before it has come, or from a CLI that does not mark them) cannot tell them from a skill: any name counts.
 */
function builtinCommand(name, commands) {
  if (typeof name !== 'string' || !name) return false;
  const list = (Array.isArray(commands) ? commands : []).filter(Boolean);
  if (!list.some((c) => c.builtin === true)) return true;
  const named = list.filter((c) => c.name === name);
  if (named.length) return named.some((c) => c.builtin === true);
  return list.some((c) => c.builtin === true && Array.isArray(c.aliases) && c.aliases.includes(name));
}

/**
 * Ask Claude Code for its model list, the model it starts on, and its slash commands. Starts the CLI with an input
 * stream that never yields, so the CLI initializes but no model request is made and nothing is billed. `env` is laid
 * over this process's environment (a profile's CLAUDE_CONFIG_DIR, say): the SDK's own `env` replaces it whole. `unset`:
 * names taken out of it, as a sign-in's process runs without them (profileLaunch.SIGN_IN_REMOVES). `sdk` stands in for
 * the Agent SDK (the tests', which start no claude).
 */
async function loadClaudeModels({ cwd, executable, settings, env, unset, timeoutMs = 15000, sdk } = {}) {
  if (!sdk) sdk = await import('@anthropic-ai/claude-agent-sdk');
  const abort = new AbortController();
  let release = () => {};
  const idle = { [Symbol.asyncIterator]() { return { next: () => new Promise((r) => { release = () => r({ done: true, value: undefined }); }), return: async () => ({ done: true, value: undefined }) }; } };
  const options = { cwd: cwd || process.cwd(), permissionMode: 'default', abortController: abort, stderr: () => {} };
  if (executable) options.pathToClaudeCodeExecutable = executable;
  if (env || unset) {
    options.env = Object.assign({}, process.env, env);
    for (const k of unset || []) delete options.env[k];
  }
  // load the catalog under a backend's override (e.g. off a pinned gateway); with a key in it, as a file (settingsFile)
  const given = privateSettings(settings);
  if (given.settings) options.settings = given.settings;
  let timer;
  try {
    const q = sdk.query({ prompt: idle, options });
    const list = await Promise.race([
      q.supportedModels(),
      new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('timed out asking Claude Code for its models')), timeoutMs); }),
    ]);
    const catalog = normalizeClaudeModels(list, await startModel(q));
    if (catalog) { try { catalog.commands = normalizeCommands(await q.supportedCommands()); } catch (_) { catalog.commands = []; } }
    return catalog;
  } finally {
    clearTimeout(timer); release(); abort.abort(); given.drop();
  }
}

module.exports = { loadCodexModels, loadClaudeModels, normalizeClaudeModels, normalizeCommands, builtinCommand, modelEntry, modelLabel, modelKey, sameModel, modelFamily, fallbackNote, startModel, parseTopLevelToml, FAST_COST };
