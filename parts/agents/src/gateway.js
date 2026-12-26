'use strict';
// A gateway: an Anthropic-compatible endpoint that Claude Code reaches through its environment (ANTHROPIC_BASE_URL and a
// token), as a company's LLM proxy is. The variables live in a file of the user's, in the form a shell reads
// (`export KEY=VALUE`), so the same file serves a terminal launcher and perch. A tab on the gateway runs its Claude Code
// process with those variables added; nothing is written to Claude Code's settings, and the token is never in a file of
// perch's. No VS Code dependency.

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PROVIDER_MODEL } = require('./meter');

const DEFAULT_FILE = '~/.config/gateway-claude/env';
const URL_VAR = 'ANTHROPIC_BASE_URL';
const TOKEN_VARS = ['ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_API_KEY'];

/** What a new file holds: the names Claude Code reads, with nothing in them. */
const TEMPLATE = [
  '# Claude Code through a gateway: perch adds these to the environment of a tab opened on the gateway.',
  '# Lines are read as a shell would: export KEY=VALUE, quotes allowed, # starts a comment.',
  'export ANTHROPIC_BASE_URL=',
  'export ANTHROPIC_AUTH_TOKEN=',
  '# How Claude Code\'s model names map to the gateway\'s, if they differ:',
  '# export ANTHROPIC_MODEL=',
  '# export ANTHROPIC_DEFAULT_OPUS_MODEL=',
  '# export ANTHROPIC_DEFAULT_SONNET_MODEL=',
  '# export ANTHROPIC_DEFAULT_HAIKU_MODEL=',
  '# Keep the prompt cache for an hour. Claude Code does that by itself only on a claude.ai login; on a token it sends',
  '# nothing and gets five minutes, after which the next turn re-sends the whole conversation at the cache-write rate.',
  '# The hour costs more per write (2x input instead of 1.25x) and is cheaper by the first pause longer than five',
  '# minutes. Remove the line if the gateway rejects the request.',
  'export ENABLE_PROMPT_CACHING_1H=1',
  '',
].join('\n');

/**
 * `~` and `~/x` to the home directory; on Windows `~\x` too, as an earlier build kept such paths there. `paths` is the
 * path module of the platform the path is for (path.win32, path.posix), by default this one's.
 */
function expandHome(p, home = os.homedir(), paths = path) {
  const s = String(p || '').trim();
  if (s === '~') return home;
  if (s.startsWith('~/') || s.startsWith('~' + paths.sep)) return paths.join(home, s.slice(2));
  return s;
}

/**
 * The other way: a path under the home directory as `~/…`, with `/` between its names on every platform, so that
 * expandHome gives the same path back (home itself as `~`), as paths are kept and shown; any other as it is. `paths` as
 * for expandHome.
 */
function tildePath(p, home = os.homedir(), paths = path) {
  if (!home || typeof p !== 'string') return p;
  if (p === home) return '~';
  return p.startsWith(home + paths.sep) ? '~/' + p.slice(home.length + 1).split(paths.sep).join('/') : p;
}

/** Where the file is: the setting, or the default. */
function gatewayFile(setting, home) { return expandHome(setting || DEFAULT_FILE, home); }

/**
 * The assignments in a shell-style env file. `export K=V` and `K=V`; a value may be in single or double quotes, and an
 * unquoted one ends at a `#`. Lines that are not assignments are passed over, so a comment or a stray command breaks nothing.
 * @returns {Record<string,string>}
 */
function parseEnvFile(text) {
  const vars = {};
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
    if (!m) continue;
    let v = m[2].trim();
    const quoted = /^"([^"]*)"|^'([^']*)'/.exec(v);   // what follows a closing quote is a comment, or nothing a shell would keep
    if (quoted) v = quoted[1] !== undefined ? quoted[1] : quoted[2];
    else { const hash = v.search(/\s#/); if (hash >= 0) v = v.slice(0, hash).trim(); }
    vars[m[1]] = v;
  }
  return vars;
}

/**
 * The gateway as the file describes it.
 * @param {string} file
 * @returns {{ file: string, exists: boolean, ok: boolean, error: null|'missing'|'unreadable'|'no-url'|'no-token', vars: Record<string,string> }}
 */
function readGateway(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); }
  catch (e) { return { file, exists: e.code !== 'ENOENT', ok: false, error: e.code === 'ENOENT' ? 'missing' : 'unreadable', vars: {} }; }
  const vars = parseEnvFile(text);
  const error = !vars[URL_VAR] ? 'no-url' : !TOKEN_VARS.some((k) => vars[k]) ? 'no-token' : null;
  return { file, exists: true, ok: !error, error, vars };
}

/** The clouds no Claude profile runs on, each switched off: Claude Code goes to one that is on, whatever else it is given. */
const OTHER_CLOUDS = { CLAUDE_CODE_USE_VERTEX: '0', CLAUDE_CODE_USE_FOUNDRY: '0', CLAUDE_CODE_USE_ANTHROPIC_AWS: '0', CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD: '0' };
/** Every cloud off: those and Bedrock, whose second switch adds its other endpoint. */
const NO_CLOUD = Object.assign({ CLAUDE_CODE_USE_BEDROCK: '0', CLAUDE_CODE_USE_MANTLE: '0' }, OTHER_CLOUDS);

/**
 * The switches that keep a process not on a gateway where its profile is, on Bedrock or with Anthropic, whatever the
 * environment or ~/.claude/settings.json say: they go in its environment and in its settings. Claude Code's own gateway
 * switch is off too: with an address and a token it goes before every cloud. Bedrock's second switch stays as the machine
 * has it. test/gateway.test.js checks that none of Claude Code's is missing here.
 * @param {boolean} bedrock  true for API / Bedrock, false for a sign-in or an API key
 * @returns {Record<string,string>}
 */
function cloudSwitches(bedrock) {
  return Object.assign({ CLAUDE_CODE_USE_GATEWAY: '0' }, OTHER_CLOUDS, bedrock ? { CLAUDE_CODE_USE_BEDROCK: '1' } : NO_CLOUD);
}

/** Claude Code's claude.ai token: Agentic Works only ever sets it to ''. */
const OAUTH_VAR = 'CLAUDE_CODE_OAUTH_TOKEN';

/**
 * The variables a tab's process is given: the file's, and every cloud turned off unless the file says otherwise, since a
 * gateway speaks the Anthropic protocol. The token variable the file does not set is blanked, and claude.ai's token
 * always is: the relay forwards every header unchanged, so an exported key or token would ride along to the gateway.
 */
function gatewayEnv(vars) {
  const v = vars || {};
  const env = Object.assign({}, NO_CLOUD, v);
  for (const k of TOKEN_VARS) if (!v[k]) env[k] = '';
  env[OAUTH_VAR] = '';
  return env;
}

/**
 * The same variables as settings for that one process (the SDK's `settings`, Claude Code's --settings). Claude Code applies
 * the `env` block of ~/.claude/settings.json over a process's environment, so a window set to API / Bedrock there
 * (CLAUDE_CODE_USE_BEDROCK=1) would send a gateway tab to Bedrock whatever its environment said; settings given on the
 * command line are applied over the user's, and put the gateway's variables back on top. The token is left out: these
 * settings are an argument of the process, which other users of the machine can read, and the environment carries it.
 * A blanked token is no secret, and is kept, so settings.json cannot set it either. `baseUrl` is where the process is to
 * send its requests (the relay), in place of the file's.
 * @returns {{ env: Record<string,string> }}
 */
function gatewaySettings(env, baseUrl) {
  const out = {};
  for (const [k, v] of Object.entries(env || {})) if (typeof v === 'string' && (v === '' || !(TOKEN_VARS.includes(k) || k === OAUTH_VAR))) out[k] = v;
  if (baseUrl) out[URL_VAR] = baseUrl;
  return { env: out };
}

/**
 * What a pinned gateway also sets in settings.json and a tab off it must not keep: the model slots, which name the
 * gateway's own models (a gateway's login script may point the Opus, Sonnet, Haiku and Fable slots at its routes) that
 * the subscription and Bedrock refuse, and the gateway's switch-off of Anthropic's betas. Claude Code has a slot for each
 * of its aliases: test/gateway.test.js checks that none is missing here.
 */
const OFF_GATEWAY_VARS = ['ANTHROPIC_MODEL', 'ANTHROPIC_SMALL_FAST_MODEL', 'ANTHROPIC_DEFAULT_OPUS_MODEL',
  'ANTHROPIC_DEFAULT_SONNET_MODEL', 'ANTHROPIC_DEFAULT_HAIKU_MODEL', 'ANTHROPIC_DEFAULT_FABLE_MODEL',
  'CLAUDE_CODE_SUBAGENT_MODEL', 'CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS'];

/**
 * The switch a gateway's setup also throws, since a gateway serves none of it: Claude Code's side traffic (feature flags,
 * telemetry, error reports, update checks). A subscription tab off the gateway must not keep it. With it on, Claude Code
 * lists a short set of models that can be a release behind: seen 2026-11-10 with Claude Code 2.1.322, four of them, the
 * "Fable" among them still 5.1 the day after 5.2, where the same login without the switch listed thirteen, 5.2 included.
 * It is cleared with '': Claude Code read '0' as on too. A tab on API / Bedrock keeps the file's value: its list does not
 * depend on the switch, and its conversations do not go to Anthropic, so nothing is gained by sending Anthropic the rest.
 * The window's own list, loaded in every window, keeps the file's value too, unless a gateway is pinned (extension.js,
 * loadWindowCatalog). (docs/notes/213-agents.quality-and-open-work.md, Backend-correct tabs, 5 and 7.)
 */
const TRAFFIC_VAR = 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC';

/** Whether a switch is on, as Claude Code reads one (2.1.321). */
const isOn = (v) => ['1', 'true', 'yes', 'on'].includes(String(v).trim().toLowerCase());

/**
 * What ~/.claude/settings.json gives a tab on Bedrock of OFF_GATEWAY_VARS: the models it names, and its betas switch.
 * None where the machine's Claude Code is set up for another backend, a gateway or another cloud: the names are that
 * one's then, and Bedrock refuses them. Any other, Claude Code runs there: Bedrock's ids and ARNs, the aliases, and
 * Anthropic's own names, for which it has Bedrock's (tried with 2.1.321).
 * @param {Record<string,unknown>} file  the file's env block, which Claude Code applies over the environment
 * @param {Record<string,string|undefined>} [inherited]  the environment the tab's Claude Code inherits (this process's)
 * @returns {Record<string,string>}
 */
function bedrockNames(file, inherited = process.env) {
  const env = Object.assign({}, inherited, file);
  if (env[URL_VAR] || Object.keys(OTHER_CLOUDS).some((k) => isOn(env[k]))) return {};
  return Object.fromEntries(OFF_GATEWAY_VARS.filter((k) => k in file).map((k) => [k, String(file[k])]));
}

/**
 * Settings that put one tab on a backend of its own, whatever ~/.claude/settings.json says for the window: command-line
 * settings rank above the file, so the switches given here decide (cloudSwitches). The model slots are set as
 * offGatewaySettings sets them, for the same reason: a Bedrock id the file pins for the window is no name the
 * subscription knows. On Bedrock, those the file gives for it (`names`) go over the machine's exports.
 * @param {boolean} bedrock  true for API / Bedrock, false for the subscription
 * @param {Record<string,string|undefined>} [inherited]  the environment the tab's Claude Code inherits (this process's)
 * @param {{ region?: string, profile?: string }} [aws]  Bedrock's region and profile, as Connect Claude saved them: set
 *   as AWS_REGION and AWS_PROFILE when given
 * @param {Record<string,string>} [names]  on Bedrock, what the file names for it (bedrockNames)
 * @returns {{ env: Record<string,string> }}
 */
function ownBackendSettings(bedrock, inherited = process.env, aws = {}, names = {}) {
  const env = cloudSwitches(bedrock);
  const machine = Object.assign({}, inherited, names);
  for (const k of OFF_GATEWAY_VARS) {
    const v = typeof machine[k] === 'string' ? machine[k] : '';
    env[k] = (bedrock || !PROVIDER_MODEL.test(v)) ? v : '';
  }
  return { env: Object.assign(env, awsEnv(aws)) };
}

/** AWS_REGION and AWS_PROFILE from Connect Claude's Bedrock choice, each only when set. */
function awsEnv(aws) {
  const a = aws || {}, out = {};
  if (typeof a.region === 'string' && a.region) out.AWS_REGION = a.region;
  if (typeof a.profile === 'string' && a.profile) out.AWS_PROFILE = a.profile;
  return out;
}

/**
 * Settings that take a Claude tab OFF a gateway the machine pins in ~/.claude/settings.json for every Claude Code
 * (ANTHROPIC_BASE_URL + an apiKeyHelper). Command-line settings rank above the file, so empty values clear the pin
 * (verified 2026-10-22: the CLI then left the gateway), and the switches say where it runs instead (cloudSwitches). The
 * model is cleared too — the gateway's own name for a model is not one a subscription or Bedrock knows, and would 400 —
 * and so are the model slots (OFF_GATEWAY_VARS): each goes back to what this process inherited, the machine's own export,
 * when that suits the backend (a Bedrock id such as us.anthropic.claude-sonnet-4-6 only on Bedrock), else to '', Claude
 * Code's default. On the subscription the gateway's traffic switch (TRAFFIC_VAR) goes back the same way: to the machine's
 * own export, else to ''.
 * @param {boolean} bedrock  true for API / Bedrock, false for the subscription
 * @param {Record<string,string|undefined>} [inherited]  the environment the tab's Claude Code inherits (this process's)
 * @param {{ region?: string, profile?: string }} [aws]  Bedrock's region and profile, as Connect Claude saved them: set
 *   as AWS_REGION and AWS_PROFILE when given, as ownBackendSettings does
 * @returns {{ env: Record<string,string>, apiKeyHelper: string, model: string }}
 */
function offGatewaySettings(bedrock, inherited = process.env, aws = {}) {
  const env = Object.assign(cloudSwitches(bedrock), { ANTHROPIC_BASE_URL: '' });
  for (const k of OFF_GATEWAY_VARS) {
    const v = typeof inherited[k] === 'string' ? inherited[k] : '';
    env[k] = (bedrock || !PROVIDER_MODEL.test(v)) ? v : '';
  }
  if (!bedrock) env[TRAFFIC_VAR] = typeof inherited[TRAFFIC_VAR] === 'string' ? inherited[TRAFFIC_VAR] : '';
  Object.assign(env, awsEnv(aws));
  return { env, apiKeyHelper: '', model: '' };
}

/**
 * Settings for a tab on a Claude sign-in: off a pinned gateway as offGatewaySettings(false) does, and with the three
 * variables that could outrank the login (an exported key or token, an OAuth token) cleared. Command-line settings rank
 * above settings.json, so an apiKeyHelper there cannot outrank it either. No login is read or passed.
 * @param {Record<string,string|undefined>} [inherited]  the environment the tab's Claude Code inherits (this process's)
 * @returns {{ env: Record<string,string>, apiKeyHelper: string, model: string }}
 */
function signInSettings(inherited = process.env) {
  const s = offGatewaySettings(false, inherited);
  for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', OAUTH_VAR]) s.env[k] = '';
  return s;
}

/**
 * What a tab on an Anthropic API key clears beside its key, in its environment and in its settings: the other token,
 * which would be sent in its place, claude.ai's token, and a gateway's address, which its key would be sent to. Its
 * settings clear an apiKeyHelper too. Its key then goes only to Anthropic's API.
 */
const API_KEY_CLEARS = ['ANTHROPIC_AUTH_TOKEN', OAUTH_VAR, URL_VAR];

/**
 * Settings for a tab on an Anthropic API key: on the API as ownBackendSettings(false) puts it, or off a pinned gateway as
 * offGatewaySettings(false) takes it; with API_KEY_CLEARS blanked and an apiKeyHelper settings.json names cleared, as
 * the environment can't clear a setting. The key itself is in the process's environment only: these settings are an
 * argument of the process.
 * @param {boolean} pinned  whether the machine pins a gateway for every Claude Code (~/.claude/settings.json)
 * @param {Record<string,string|undefined>} [inherited]  the environment the tab's Claude Code inherits (this process's)
 * @returns {{ env: Record<string,string>, apiKeyHelper: string, model?: string }}
 */
function apiKeySettings(pinned, inherited = process.env) {
  const s = pinned ? offGatewaySettings(false, inherited) : ownBackendSettings(false, inherited);
  for (const k of API_KEY_CLEARS) s.env[k] = '';
  s.apiKeyHelper = '';
  return s;
}

/**
 * The models a tab on the gateway can choose, from the file: Claude Code's three aliases, each sent as the gateway name the
 * file maps it to (ANTHROPIC_DEFAULT_OPUS_MODEL and the others), and the default, ANTHROPIC_MODEL. Claude Code's own
 * catalog does not apply: its ids would go to the gateway as they are, and the gateway routes by its own names.
 * @returns {{ models: {value: string, label: string, description: string, efforts: string[]}[], defaultModel: {value: string, label: string, description: string, efforts: string[]} }}
 */
function gatewayModels(vars) {
  const v = vars || {};
  const EFFORTS = ['low', 'medium', 'high'];   // a gateway's names say nothing of effort; Claude Code's usual levels are offered
  const defaultModel = { value: '', label: v.ANTHROPIC_MODEL || '', description: v.ANTHROPIC_MODEL ? 'ANTHROPIC_MODEL in the gateway file' : 'The gateway file sets no ANTHROPIC_MODEL: Claude Code sends the name it would use anyway (ANTHROPIC_MODEL from the environment, or its own default), which the gateway may not know. Set ANTHROPIC_MODEL in the file.', efforts: EFFORTS };
  const models = [];
  for (const [alias, key] of [['opus', 'ANTHROPIC_DEFAULT_OPUS_MODEL'], ['sonnet', 'ANTHROPIC_DEFAULT_SONNET_MODEL'], ['haiku', 'ANTHROPIC_DEFAULT_HAIKU_MODEL']]) {
    if (!v[key]) continue;
    models.push({ value: alias, label: v[key], description: `${key} in the gateway file; sent as Claude Code's "${alias}"`, efforts: EFFORTS });
  }
  return { models, defaultModel };
}

/** Effort levels a gateway publishes as name suffixes (`opus-high`), in the menu's order. */
const NAME_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const CLAUDE_ORDER = ['opus', 'fable', 'sonnet', 'haiku'];
const GROUP_ORDER = ['Claude', 'OpenAI', 'Other', 'Routers'];
/** A model's menu group; `routerPrefixes` (the company file's gateway.routerPrefixes) name the gateway's routers. */
function groupOf(base, routerPrefixes = []) {
  if (CLAUDE_ORDER.includes(base)) return 'Claude';
  if (/^gpt-/.test(base)) return 'OpenAI';
  if (routerPrefixes.some((p) => typeof p === 'string' && p && base.startsWith(p))) return 'Routers';
  return 'Other';
}

/**
 * The models a tab on the gateway can choose, from the names the gateway lists (GET /v1/models): one entry per model, its
 * effort variants (`opus-high`) folded into its efforts, the `anthropic/` duplicates dropped, grouped Claude, OpenAI,
 * other, routers. Each is sent as `anthropic/<name>[1m]`, which Claude Code passes through as it is; the effort chosen
 * goes into the name (gatewayModelName), since the variants are how the gateway pins effort. The default stays the
 * file's ANTHROPIC_MODEL, sent by no name at all, so it offers no effort. Routers are the names starting with one of
 * `routerPrefixes` (none by default: everything not Claude or OpenAI is other).
 * @param {string[]} ids  the gateway's model ids
 * @param {Record<string,string>} [vars]  the gateway file's variables
 * @param {{ routerPrefixes?: string[] }} [opts]  the company's gateway.routerPrefixes
 */
function gatewayCatalog(ids, vars, opts = {}) {
  const prefixes = Array.isArray(opts.routerPrefixes) ? opts.routerPrefixes : [];
  const groupOfName = (b) => groupOf(b, prefixes);
  const names = new Set((ids || []).filter((s) => typeof s === 'string' && s).map((s) => s.replace(/^anthropic\//, '')));
  const efforts = new Map();
  for (const n of names) {
    const m = /^(.*)-(low|medium|high|xhigh|max)$/.exec(n);
    if (m && names.has(m[1])) continue;               // a variant: counted under its model below
    efforts.set(n, NAME_EFFORTS.filter((e) => names.has(`${n}-${e}`)));
  }
  const rank = (b) => [GROUP_ORDER.indexOf(groupOfName(b)), groupOfName(b) === 'Claude' ? CLAUDE_ORDER.indexOf(b) : 0, b];
  const bases = [...efforts.keys()].sort((a, b) => { const x = rank(a), y = rank(b); return x[0] - y[0] || x[1] - y[1] || (x[2] < y[2] ? -1 : x[2] > y[2] ? 1 : 0); });
  const models = bases.map((b) => {
    const group = groupOfName(b);
    const description = group === 'Claude' ? `${b} on the gateway`
      : group === 'Routers' ? 'The gateway picks a model for each request'
      : 'Not a Claude model: the gateway translates, and tools or thinking may behave differently in Claude Code';
    return { value: `anthropic/${b}[1m]`, label: b, group, description, efforts: efforts.get(b), effortInName: true };
  });
  const defaultModel = Object.assign({}, gatewayModels(vars).defaultModel, { efforts: [] });
  return { models, defaultModel };
}

/** The name sent for a gateway model at an effort: `anthropic/opus[1m]` at high is `anthropic/opus-high[1m]`. */
function gatewayModelName(value, effort) {
  const m = /^(.*?)(\[1m\])?$/i.exec(String(value || ''));
  return m[1] + (effort ? '-' + effort : '') + (m[2] || '');
}

/** Claude Code's model variables: the default, the small fast model, the aliases' (ANTHROPIC_DEFAULT_<NAME>_MODEL) and the subagents'. */
const MODEL_VAR = /^(ANTHROPIC_MODEL|ANTHROPIC_SMALL_FAST_MODEL|ANTHROPIC_DEFAULT_[A-Z0-9_]+_MODEL|CLAUDE_CODE_SUBAGENT_MODEL)$/;
function isModelVar(name) { return MODEL_VAR.test(String(name || '')); }

/** Names of models Claude can't chat with: embeddings, rerankers, images, speech. Never a stand-in (fitModels). */
const NOT_CHAT = /embed|rerank|bge-|dall-e|image|whisper|tts|speech|transcri|moderation/i;
const FALLBACK_GROUPS = ['Claude', 'OpenAI', 'Routers', 'Other'];

/**
 * A company's env (company.json's gateway.env) fitted to the models a key can use (the ids GET /v1/models lists for it).
 * Only a key without the company's `requiredModel` is fitted: one with it keeps the company's names, listed or not (a
 * gateway may serve a name it doesn't list, as an alias), and so does any key when there is no required model to tell
 * a key that doesn't fit. Fitted, each model variable naming a model the list lacks is set to a stand-in: the first of the
 * gateway's models in the menu's order (gatewayCatalog), but routers before the other models and never one Claude can't
 * chat with (NOT_CHAT) nor an effort variant; sent as the menu sends it, `anthropic/<name>`, with the variable's `[1m]`
 * ending kept. Everything else is left as it is, and so is all of it when the list is unknown (not an array) or offers
 * no model to chat with (`noModels`: nothing to change to). A key without the company's models still works, with the
 * models it has (Sean, 2026-12-03: "if [the company's] model is not available, use whatever available").
 * @param {Record<string,string>} env
 * @param {string[]|null} ids
 * @param {{ routerPrefixes?: string[], requiredModel?: string }} [opts]
 * @returns {{ env: Record<string,string>, swapped: {key: string, from: string, to: string}[], missing: string[], fallback: string, noModels: boolean }}
 *   `missing`: the required model and each name swapped, once each, as the gateway lists names; `fallback`: the stand-in
 */
function fitModels(env, ids, opts = {}) {
  const out = Object.assign({}, env || {});
  const fit = { env: out, swapped: [], missing: [], fallback: '', noModels: false };
  if (!Array.isArray(ids)) return fit;
  const plain = (s) => String(s).replace(/^anthropic\//, '');
  const listed = new Set(ids.filter((s) => typeof s === 'string' && s).map(plain));
  const chat = gatewayCatalog(ids, {}, opts).models.filter((x) => !NOT_CHAT.test(x.label));
  const first = FALLBACK_GROUPS.map((g) => chat.find((x) => x.group === g)).find(Boolean);
  if (!first) { fit.noModels = true; return fit; }
  const required = plain(String(opts.requiredModel || '').trim());
  if (!required || listed.has(required)) return fit;
  fit.missing.push(required);
  fit.fallback = first.label;
  for (const [key, value] of Object.entries(out)) {
    if (!isModelVar(key) || typeof value !== 'string' || !value.trim()) continue;
    const m = /^(.*?)(\[1m\])?$/i.exec(value.trim());
    const name = plain(m[1]);
    if (listed.has(name)) continue;
    const to = `anthropic/${first.label}${m[2] || ''}`;
    out[key] = to;
    fit.swapped.push({ key, from: value, to });
    if (!fit.missing.includes(name)) fit.missing.push(name);
  }
  return fit;
}

/** What a page says of a fit (fitModels) when a key is saved: '' when the key fits. */
function fitNote(fit) {
  if (!fit) return '';
  if (fit.noModels) return 'The gateway offers your key no chat models right now, so Claude tabs may not answer until it does.';
  const n = fit.missing;
  if (!n.length) return '';
  const list = n.length > 1 ? `${n.slice(0, -1).join(', ')} or ${n[n.length - 1]}` : n[0];
  return fit.swapped.length ? `Your key can't use ${list}, so Claude tabs use ${fit.fallback} instead.` : `Your key can't use ${list}.`;
}

/**
 * The model ids the gateway lists for the file's token, or null when it cannot say (no file, no network, an error).
 * @param {Record<string,string>} vars  the gateway file's variables
 * @param {{ timeoutMs?: number, fetch?: Function }} [opts]
 * @returns {Promise<string[]|null>}
 */
async function fetchGatewayModels(vars, opts = {}) {
  const v = vars || {};
  const token = TOKEN_VARS.map((k) => v[k]).find(Boolean);
  if (!v[URL_VAR] || !token) return null;
  const doFetch = opts.fetch || globalThis.fetch;
  if (typeof doFetch !== 'function') return null;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeoutMs || 10000);
  try {
    const res = await doFetch(String(v[URL_VAR]).replace(/\/+$/, '') + '/v1/models', { headers: { Authorization: 'Bearer ' + token, 'x-api-key': token }, signal: ctl.signal });
    if (!res || !res.ok) return null;
    const body = await res.json();
    const ids = Array.isArray(body && body.data) ? body.data.map((m) => m && m.id).filter((x) => typeof x === 'string') : [];
    return ids.length ? ids : null;
  } catch (_) { return null; } finally { clearTimeout(timer); }
}

/**
 * The file's key, checked with the gateway (GET /v1/models): 'ok' when it answers, 'refused' on a 401 or 403 with the
 * gateway's reason (its "Authentication Error, " and any advice after the first sentence left off; never the key), and
 * 'unreachable' for anything else (no network, a gateway error, no key to send), which says nothing about the key. An
 * 'unreachable' the gateway answered (a 5xx, say) carries its HTTP status; no network, no answer in time and no key
 * carry none.
 * @param {Record<string,string>} vars  the file's variables
 * @param {{ timeoutMs?: number, fetch?: Function }} [opts]
 * @returns {Promise<{ result: 'ok'|'refused'|'unreachable', message: string, status?: number }>}
 */
async function checkGatewayKey(vars, opts = {}) {
  const v = vars || {};
  const token = TOKEN_VARS.map((k) => v[k]).find(Boolean);
  const unreachable = { result: 'unreachable', message: '' };
  if (!v[URL_VAR] || !token) return unreachable;
  const doFetch = opts.fetch || globalThis.fetch;
  if (typeof doFetch !== 'function') return unreachable;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeoutMs || 10000);
  try {
    const res = await doFetch(String(v[URL_VAR]).replace(/\/+$/, '') + '/v1/models', { headers: { Authorization: 'Bearer ' + token, 'x-api-key': token }, signal: ctl.signal });
    if (!res) return unreachable;
    if (res.status >= 200 && res.status < 300) return { result: 'ok', message: '' };
    if (res.status !== 401 && res.status !== 403) return Number.isInteger(res.status) ? { ...unreachable, status: res.status } : unreachable;
    let body = null;
    try { body = await res.json(); } catch (_) { /* no JSON: no reason */ }
    const raw = body && body.error && typeof body.error.message === 'string' ? body.error.message : '';
    let message = raw.replace(/^Authentication Error,?\s*/i, '').split(/\.(\s|$)/)[0].trim();
    if (message.includes(token)) message = '';
    return { result: 'refused', message: message.slice(0, 200) };
  } catch (_) { return unreachable; } finally { clearTimeout(timer); }
}

/** What is wrong with the file, in a sentence that names it. */
function describe(gw) {
  const why = { missing: 'does not exist', unreadable: 'cannot be read', 'no-url': 'sets no ' + URL_VAR, 'no-token': 'sets no ' + TOKEN_VARS.join(' or ') }[gw.error];
  return why ? `${gw.file} ${why}.` : '';
}

/** Make the file from the template, readable by its owner only. Leaves an existing file alone. */
function createTemplate(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, TEMPLATE, { flag: 'wx', mode: 0o600 });
}

// ---- writing the file, from Agents: Set Up a Gateway… (Sean, 2026-11-24)
/** The model names the form offers, in its order. */
const MODEL_VARS = ['ANTHROPIC_MODEL', 'ANTHROPIC_DEFAULT_OPUS_MODEL', 'ANTHROPIC_DEFAULT_SONNET_MODEL', 'ANTHROPIC_DEFAULT_HAIKU_MODEL'];
/**
 * The model names a form sent (the gateway form's, a gateway profile's), as saveGateway takes them: each of MODEL_VARS
 * given as a string, '' among them (it clears that name); anything else left out.
 */
function formModels(models) {
  const out = {};
  for (const k of MODEL_VARS) if (models && typeof models[k] === 'string') out[k] = models[k];
  return out;
}

/**
 * A value as a shell reads it back, and as parseEnvFile does: bare when it is plain, else in single quotes, else (it holds
 * a single quote) in double quotes when nothing in it means something there. Throws for what no quoting here keeps.
 */
function shellQuote(value) {
  const s = String(value === undefined || value === null ? '' : value);
  if (/[\r\n\0]/.test(s)) throw new Error('A value cannot hold a line break.');
  if (/^[A-Za-z0-9_@%+=:,./-]*$/.test(s)) return s;
  if (!s.includes("'")) return `'${s}'`;
  if (!/["$`\\!]/.test(s)) return `"${s}"`;
  throw new Error('A value cannot hold both a single quote and one of " $ ` \\ !.');
}

/** The variable that holds the token: ANTHROPIC_API_KEY when the file sets that and no ANTHROPIC_AUTH_TOKEN, else ANTHROPIC_AUTH_TOKEN. */
function tokenVar(vars) {
  const v = vars || {};
  return v.ANTHROPIC_API_KEY && !v.ANTHROPIC_AUTH_TOKEN ? 'ANTHROPIC_API_KEY' : 'ANTHROPIC_AUTH_TOKEN';
}

/**
 * The file's text with the given variables set, and every other line as it was. A key's assignments are rewritten in
 * place (`export KEY=value`); with none, the template's commented-out line (`# export KEY=`) is taken back in, else the
 * line goes at the end. An empty value comments the key's assignments out, so the variable is not set at all. A key
 * given as undefined is left alone.
 * @param {string} text  the file as it is ('' or the template for a new one)
 * @param {Record<string,string|undefined>} values
 */
function updateEnvText(text, values) {
  const lines = String(text || '').split('\n');
  for (const [key, value] of Object.entries(values || {})) {
    if (value === undefined) continue;
    const v = String(value).trim();
    const line = 'export ' + key + '=' + shellQuote(v);
    const active = new RegExp('^\\s*(?:export\\s+)?' + key + '='), commented = new RegExp('^\\s*#\\s*(?:export\\s+)?' + key + '=\\s*$');
    let found = false;
    for (let i = 0; i < lines.length; i++) if (active.test(lines[i])) { lines[i] = v ? line : '# export ' + key + '='; found = true; }
    if (found || !v) continue;
    const at = lines.findIndex((l) => commented.test(l));
    if (at >= 0) { lines[at] = line; continue; }
    if (lines.length && lines[lines.length - 1] === '') lines.splice(lines.length - 1, 0, line);
    else lines.push(line);
  }
  return lines.join('\n');
}

/**
 * What is wrong with the form's values, or null: a base URL (http or https) and a token are needed, the token being
 * the one in the file already when `keepToken`.
 */
function checkForm({ baseUrl, token, keepToken } = {}) {
  const u = String(baseUrl || '').trim();
  if (!u) return 'A base URL is needed.';
  let parsed = null;
  try { parsed = new URL(u); } catch (_) { /* below */ }
  if (!parsed || !/^https?:$/.test(parsed.protocol) || !/^https?:\/\/\S+$/.test(u)) return 'The base URL must be an http:// or https:// address.';
  if (!String(token || '').trim() && !keepToken) return 'A token is needed.';
  return null;
}

/**
 * Write the form's values into the file: made from the template when there is none, else only those lines changed.
 * Written at once (writeAtomic), since it holds the token: the file readable by its owner only, its directory, when
 * made, too. An empty token keeps the one the file has.
 * @param {string} file
 * A company's `env` (company.json's gateway.env) is written the same way as the model names, as `export K=V` lines.
 * @param {{ baseUrl: string, token?: string, models?: Record<string,string>, env?: Record<string,string> }} form
 * @returns {{ file: string, exists: boolean, ok: boolean, error: string|null, vars: Record<string,string> }} the file read back
 */
function saveGateway(file, form) {
  const f = form || {};
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; text = TEMPLATE; }
  const vars = parseEnvFile(text);
  const token = String(f.token || '').trim();
  const err = checkForm({ baseUrl: f.baseUrl, token, keepToken: TOKEN_VARS.some((k) => vars[k]) });
  if (err) throw new Error(err);
  const values = { [URL_VAR]: String(f.baseUrl).trim() };
  if (token) values[tokenVar(vars)] = token;
  for (const k of MODEL_VARS) if (f.models && typeof f.models[k] === 'string') values[k] = f.models[k];
  for (const [k, v] of Object.entries(f.env || {})) if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k) && typeof v === 'string') values[k] = v;
  const out = updateEnvText(text, values);
  writeAtomic(file, out);
  return readGateway(file);
}

/**
 * Where a write to `file` goes: the file itself, or, when it is a symbolic link (a chain of them), the file the link
 * points at, there or not, so that the write keeps the link.
 */
function linkTarget(file) {
  let p = file;
  for (let i = 0; i < 40; i++) {
    let st;
    try { st = fs.lstatSync(p); } catch (e) { if (e.code === 'ENOENT') return p; throw e; }
    if (!st.isSymbolicLink()) return p;
    p = path.resolve(path.dirname(p), fs.readlinkSync(p));
  }
  throw new Error(`${file}: too many symbolic links.`);
}

/**
 * `text` into `file` at once, for a file that holds a key: a file of its own in the same folder, made for its owner only
 * (0600) as it is created, then renamed over `file`. A reader (a tab starting, another window) finds the old file or the
 * new one, never part of either, and a write that fails leaves the old one. A symbolic link stays: the file it points
 * at is the one written (linkTarget). The folder is made for its owner only (0700) when it is not there; one that is
 * there is left as it is.
 */
function writeAtomic(file, text) {
  const target = linkTarget(file), dir = path.dirname(target);
  const made = fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (made && process.platform !== 'win32') fs.chmodSync(dir, 0o700);   // the umask may have taken from it
  const tmp = path.join(dir, `.${path.basename(target)}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`);
  try {
    const fd = fs.openSync(tmp, 'wx', 0o600);   // new, never one that is there; its owner's only from the start
    try {
      if (process.platform !== 'win32') fs.fchmodSync(fd, 0o600);   // the umask may have taken from it
      fs.writeFileSync(fd, text);
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, target);
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }); } catch (_) { /* gone already */ }
    throw e;
  }
}

/**
 * A secret in a file of its own: `value` and a newline, written at once (writeAtomic), the file for its owner only
 * (0600), and its directory made for its owner only (0700) when it is not there. A directory that is there already is
 * left as it is.
 */
function writeSecretFile(file, value) {
  writeAtomic(file, String(value) + '\n');
}

/** The key, trimmed, into each of a company's keyFiles (other tools of the company read it there). @returns {string[]} the paths written */
function saveKeyFiles(files, key) {
  const k = String(key || '').trim();
  if (!k) throw new Error('A key is needed.');
  const written = [];
  for (const f of Array.isArray(files) ? files : []) { writeSecretFile(f, k); written.push(f); }
  return written;
}

/**
 * A base URL as compared with another: the host in lower case (URL does that), and no trailing slash. '' for one that
 * does not parse.
 */
function normalBaseUrl(u) {
  try { return new URL(String(u || '').trim()).href.replace(/\/+$/, ''); } catch (_) { return ''; }
}

/** Whether `url` is one of `baseUrls`, compared as normalBaseUrl has them. */
function isOneOf(url, baseUrls) {
  const n = normalBaseUrl(url);
  return !!n && (Array.isArray(baseUrls) ? baseUrls : []).some((b) => normalBaseUrl(b) === n);
}

/** What the form is shown of the file: everything but the token, of which only whether there is one. */
function formState(gw) {
  const v = (gw && gw.vars) || {};
  const models = {};
  for (const k of MODEL_VARS) models[k] = v[k] || '';
  return { file: gw ? gw.file : '', exists: !!(gw && gw.exists), ok: !!(gw && gw.ok), baseUrl: v[URL_VAR] || '', tokenSet: TOKEN_VARS.some((k) => v[k]), models };
}

module.exports = { checkGatewayKey, normalBaseUrl, isOneOf, writeAtomic, writeSecretFile, saveKeyFiles, MODEL_VARS, formModels, shellQuote, tokenVar, updateEnvText, checkForm, saveGateway, formState, DEFAULT_FILE, URL_VAR, TOKEN_VARS, TEMPLATE, expandHome, tildePath, gatewayFile, parseEnvFile, readGateway, cloudSwitches, TRAFFIC_VAR, API_KEY_CLEARS, gatewayEnv, gatewaySettings, offGatewaySettings, signInSettings, apiKeySettings, bedrockNames, ownBackendSettings, gatewayModels, gatewayCatalog, gatewayModelName, isModelVar, fitModels, fitNote, fetchGatewayModels, describe, createTemplate };
