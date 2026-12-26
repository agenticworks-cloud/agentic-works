'use strict';
// A gateway: an Anthropic-compatible endpoint that Claude Code reaches through its environment (ANTHROPIC_BASE_URL and a
// token), as a company's LLM proxy is. The variables live in a file of the user's, in the form a shell reads
// (`export KEY=VALUE`), so the same file serves a terminal launcher and perch. A tab on the gateway runs its Claude Code
// process with those variables, in its environment and as settings of its own (a file that goes with the process:
// settingsFile.js); nothing is written to ~/.claude/settings.json. No VS Code dependency.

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

/** An assignment in a shell-style env file, `export K=V` or `K=V`: its name, and what its line has after the `=`. */
const ASSIGNMENT = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$/;

/**
 * The assignments in a shell-style env file, each with its lines' numbers, `from` to `to`. A value may be in single or
 * double quotes, and go on in them over the next lines, as request headers do, one a line; an unquoted one ends at a `#`.
 * A quote not closed before the next assignment is a slip: its line is read alone, so that it costs no other variable.
 * Lines that are not assignments are passed over, so a comment or a stray command breaks nothing.
 * @returns {{ name: string, value: string, from: number, to: number }[]}
 */
function assignments(text) {
  const lines = String(text || '').split('\n').map((l) => l.replace(/\r$/, '')), found = [];
  for (let i = 0; i < lines.length; i++) {
    const m = ASSIGNMENT.exec(lines[i]);
    if (!m) continue;
    const from = i, rest = m[2].trim(), quote = /^["']/.test(rest) ? rest[0] : '';
    if (quote) {
      let inside = m[2].trimStart().slice(1), to = i;
      while (!inside.includes(quote) && to + 1 < lines.length && !ASSIGNMENT.test(lines[to + 1])) inside += '\n' + lines[++to];
      if (inside.includes(quote)) {   // what follows a closing quote is a comment, or nothing a shell would keep
        found.push({ name: m[1], value: inside.slice(0, inside.indexOf(quote)), from, to });
        i = to;
        continue;
      }
    }
    const hash = rest.search(/\s#/);
    found.push({ name: m[1], value: hash >= 0 ? rest.slice(0, hash).trim() : rest, from, to: from });
  }
  return found;
}

/** The variables a shell-style env file sets (assignments); of a name set twice, the last. @returns {Record<string,string>} */
function parseEnvFile(text) { return Object.fromEntries(assignments(text).map((a) => [a.name, a.value])); }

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
/** The variables that hold a key or a token Claude Code signs in with. */
const CREDENTIAL_VARS = [...TOKEN_VARS, OAUTH_VAR];

/**
 * The variables a tab's process is given: the file's, and every cloud turned off unless the file says otherwise, since a
 * gateway speaks the Anthropic protocol. No other key or token may ride along, as the relay forwards every header
 * unchanged: claude.ai's token is blanked, and so is the key's or the token's variable, where the file has the other alone.
 * A token isn't given as the key too: each command, hook and MCP server of the tab has these variables, and one that knows
 * the key's and not the address would send Anthropic the token.
 */
function gatewayEnv(vars) {
  const v = vars || {};
  return Object.assign({}, NO_CLOUD, v, { ANTHROPIC_AUTH_TOKEN: v.ANTHROPIC_AUTH_TOKEN || '', ANTHROPIC_API_KEY: v.ANTHROPIC_API_KEY || '', [OAUTH_VAR]: '' });
}

/**
 * The same variables as settings for that one process (the SDK's `settings`, Claude Code's --settings). Claude Code applies
 * the `env` block of ~/.claude/settings.json over a process's environment, so a window set to API / Bedrock there
 * (CLAUDE_CODE_USE_BEDROCK=1) would send a gateway tab to Bedrock whatever its environment said, and a key or a token
 * there would go to the gateway in place of the file's; settings given on the command line are applied over the user's,
 * and put the gateway's variables back on top, its token among them (settingsFile.js keeps it out of the process's
 * arguments). An apiKeyHelper there would send its key beside that token: cleared. Where the file has a token alone, one of
 * the tab's own takes its place, and prints that token: beside a blank key Claude Code would send one its own /login saved,
 * and a helper goes before that. `baseUrl` is where the process is to send its requests (the relay), in place of the file's.
 * @param {Record<string,string>} env  the variables the tab's process is given (gatewayEnv)
 * @returns {{ env: Record<string,string>, apiKeyHelper: string }}
 */
function gatewaySettings(env, baseUrl, platform = process.platform) {
  const { ANTHROPIC_AUTH_TOKEN: token, ANTHROPIC_API_KEY: key } = env || {};
  return { env: Object.assign({}, env, baseUrl ? { [URL_VAR]: baseUrl } : {}), apiKeyHelper: token && !key ? printToken(platform) : '' };
}

/** A command that prints the token in its environment, for the shell Claude Code runs a helper with: sh, or cmd.exe. */
function printToken(platform) { return platform === 'win32' ? 'echo %ANTHROPIC_AUTH_TOKEN%' : 'printf %s "$ANTHROPIC_AUTH_TOKEN"'; }

/**
 * Each variable in which Claude Code takes a model's name: the default's two, small work's, one for each of its aliases,
 * the sub-agents', a workflow's and auto mode's, which checks commands. The last one 2.1.321 has but doesn't read.
 * test/gateway.test.js checks that none the Agent SDK has is missing here. ANTHROPIC_CUSTOM_MODEL_OPTION, one more model
 * for the menu, isn't one of them (note 213, "Backend-correct tabs", 4).
 */
const ALL_MODEL_VARS = ['ANTHROPIC_MODEL', 'ANTHROPIC_DEFAULT_MODEL', 'ANTHROPIC_SMALL_FAST_MODEL', 'ANTHROPIC_DEFAULT_OPUS_MODEL',
  'ANTHROPIC_DEFAULT_SONNET_MODEL', 'ANTHROPIC_DEFAULT_HAIKU_MODEL', 'ANTHROPIC_DEFAULT_FABLE_MODEL', 'CLAUDE_CODE_SUBAGENT_MODEL',
  'CLAUDE_CODE_WORKFLOW_SUBAGENT_MODEL', 'CLAUDE_CODE_AUTO_MODE_MODEL', 'CLAUDE_CODE_BG_CLASSIFIER_MODEL'];

/**
 * What a pinned gateway also sets in settings.json and a tab off it must not keep: the names of models, which are the
 * gateway's own (a gateway's login script may point the Opus, Sonnet, Haiku and Fable slots at its routes) and which the
 * subscription and Bedrock refuse, and the gateway's switch-off of Anthropic's betas.
 */
const OFF_GATEWAY_VARS = [...ALL_MODEL_VARS, 'CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS'];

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

/** Anthropic's own API: an address that says so sets up no gateway. */
const ANTHROPIC_API = 'https://api.anthropic.com';
/** Where a machine's own Claude Code goes when that isn't an address (machineGoesTo): Bedrock, or a cloud no profile runs on. */
const BEDROCK = 'bedrock', OTHER_CLOUD = 'other cloud';
/** The clouds' switches in the order Claude Code looks at them (2.1.321): the first that is on is where it goes. */
const CLOUD_ORDER = ['CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_FOUNDRY', 'CLAUDE_CODE_USE_ANTHROPIC_AWS', 'CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD',
  'CLAUDE_CODE_USE_MANTLE', 'CLAUDE_CODE_USE_VERTEX'];

/**
 * Where `env` has a machine's own Claude Code go, which is what the models and request headers set beside it are for. In
 * Claude Code's own order (2.1.321): a gateway's address, where its switch for one is on and there is a token too; a
 * cloud, Bedrock or one no profile runs on (OTHER_CLOUD), whatever address is beside its switch; the address; Anthropic
 * (ANTHROPIC_API). An address for Bedrock alone counts as Bedrock before that last one: a Bedrock profile turns the
 * switch on itself.
 */
function machineGoesTo(env) {
  const address = env[URL_VAR] && !isOneOf(env[URL_VAR], [ANTHROPIC_API]) ? env[URL_VAR] : ANTHROPIC_API;
  if (isOn(env.CLAUDE_CODE_USE_GATEWAY) && env[URL_VAR] && env.ANTHROPIC_AUTH_TOKEN) return address;
  const cloud = CLOUD_ORDER.find((k) => isOn(env[k]));
  if (cloud) return cloud in OTHER_CLOUDS ? OTHER_CLOUD : BEDROCK;
  return address === ANTHROPIC_API && env.ANTHROPIC_BEDROCK_BASE_URL ? BEDROCK : address;
}

/**
 * Whether `env` sets a machine's Claude Code up for a gateway or for another cloud than Bedrock: the models named beside
 * that are that one's, and neither Anthropic nor Bedrock knows them.
 */
const setUpElsewhere = (env) => ![ANTHROPIC_API, BEDROCK].includes(machineGoesTo(env));

/** The request headers Claude Code sends with its own, one `Name: value` a line. One can be a key: Authorization, x-api-key. */
const HEADERS_VAR = 'ANTHROPIC_CUSTOM_HEADERS';
/** A line of Amazon Bedrock's own among them, a guardrail's say: it is for Bedrock, wherever the rest go. */
const BEDROCK_HEADER = /^\s*x-amzn-bedrock-/i;

/**
 * What a process's requests carry of the request headers of a machine's own Claude Code (`env`, as it has it), so that a
 * key among them gets to nobody it isn't for: all of them, where its own requests go to the same place; else none, but
 * on Bedrock those of Bedrock's own.
 * @param {string[]} to  where the process's requests go: its addresses, or BEDROCK
 * @param {boolean} [known]  false while it can't be told where the machine's own go
 * @returns {{ text: string, told: boolean }}  `told`: the process has to be told so (HEADERS_VAR set to `text`), as
 *   it would have them all; where not, it reads them itself, those there are
 */
function machineHeaders(to, env, known = true) {
  const all = env[HEADERS_VAR] ? String(env[HEADERS_VAR]) : '', own = machineGoesTo(env);
  if (known && (!all || to.includes(own) || isOneOf(own, to))) return { text: all, told: false };
  return { text: to.includes(BEDROCK) ? all.split(/\r?\n/).filter((line) => BEDROCK_HEADER.test(line)).join('\n') : '', told: true };
}

/**
 * What ~/.claude/settings.json gives a tab on Bedrock of OFF_GATEWAY_VARS: the models it names, and its betas switch.
 * None where the machine's Claude Code is set up for another backend (setUpElsewhere). Any other, Claude Code runs there:
 * Bedrock's ids and ARNs, the aliases, and Anthropic's own names, for which it has Bedrock's (tried with 2.1.321).
 * @param {Record<string,unknown>} file  the file's env block, which Claude Code applies over the environment
 * @param {Record<string,string|undefined>} [inherited]  the environment the tab's Claude Code inherits (this process's)
 * @returns {Record<string,string>}
 */
function bedrockNames(file, inherited = process.env) {
  if (setUpElsewhere(Object.assign({}, inherited, file))) return {};
  return Object.fromEntries(OFF_GATEWAY_VARS.filter((k) => k in file).map((k) => [k, String(file[k])]));
}

/**
 * OFF_GATEWAY_VARS for a tab off a gateway: `names`, else what the machine exports, when that suits the backend (a
 * Bedrock id such as us.anthropic.claude-sonnet-4-6 only on Bedrock), else '', Claude Code's default. A machine that
 * exports a gateway or another cloud too (setUpElsewhere) exports that one's names: none of them are taken.
 * @param {boolean} bedrock  true for API / Bedrock, false for the subscription
 * @param {Record<string,string|undefined>} inherited  the environment the tab's Claude Code inherits
 * @param {Record<string,string>} [names]  what goes over the machine's exports (bedrockNames)
 * @returns {Record<string,string>}
 */
function ownNames(bedrock, inherited, names = {}) {
  const machine = Object.assign({}, setUpElsewhere(inherited) ? {} : inherited, names);
  return Object.fromEntries(OFF_GATEWAY_VARS.map((k) => {
    const v = typeof machine[k] === 'string' ? machine[k] : '';
    return [k, bedrock || !PROVIDER_MODEL.test(v) ? v : ''];
  }));
}

/**
 * Settings that put one tab on a backend of its own, whatever ~/.claude/settings.json says for the window: command-line
 * settings rank above the file, so the switches given here decide (cloudSwitches), and so do the model slots (ownNames):
 * a Bedrock id the file pins for the window is no name the subscription knows. On Bedrock, those the file gives for it
 * (`names`) go over the machine's exports.
 * @param {boolean} bedrock  true for API / Bedrock, false for the subscription
 * @param {Record<string,string|undefined>} [inherited]  the environment the tab's Claude Code inherits (this process's)
 * @param {{ region?: string, profile?: string }} [aws]  Bedrock's region and profile, as Connect Claude saved them: set
 *   as AWS_REGION and AWS_PROFILE when given
 * @param {Record<string,string>} [names]  on Bedrock, what the file names for it (bedrockNames)
 * @returns {{ env: Record<string,string> }}
 */
function ownBackendSettings(bedrock, inherited = process.env, aws = {}, names = {}) {
  return { env: Object.assign(cloudSwitches(bedrock), ownNames(bedrock, inherited, names), awsEnv(aws)) };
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
 * and the model slots go back to the machine's own exports (ownNames). On the subscription so does the gateway's traffic
 * switch (TRAFFIC_VAR), else to '': to a gateway's that is exported too, as exporting it is how to stop that traffic
 * (SECURITY.md).
 * @param {boolean} bedrock  true for API / Bedrock, false for the subscription
 * @param {Record<string,string|undefined>} [inherited]  the environment the tab's Claude Code inherits (this process's)
 * @param {{ region?: string, profile?: string }} [aws]  Bedrock's region and profile, as Connect Claude saved them: set
 *   as AWS_REGION and AWS_PROFILE when given, as ownBackendSettings does
 * @returns {{ env: Record<string,string>, apiKeyHelper: string, model: string }}
 */
function offGatewaySettings(bedrock, inherited = process.env, aws = {}) {
  const env = Object.assign(cloudSwitches(bedrock), { ANTHROPIC_BASE_URL: '' }, ownNames(bedrock, inherited));
  if (!bedrock) env[TRAFFIC_VAR] = typeof inherited[TRAFFIC_VAR] === 'string' ? inherited[TRAFFIC_VAR] : '';
  Object.assign(env, awsEnv(aws));
  return { env, apiKeyHelper: '', model: '' };
}

/**
 * What a tab on a Claude sign-in clears, in its environment and in its settings, as Claude Code takes each before a login:
 * a key or a token, a Console account of the machine's picked by its name (ANTHROPIC_PROFILE), and a federated identity,
 * which takes this id and its organization's (tried with 2.1.321). Blank, not a name that is no account's: that would keep
 * an active federated account from going first too, but Anthropic's own tools, run in the tab, would then find none.
 */
const SIGN_IN_CLEARS = [...CREDENTIAL_VARS, 'ANTHROPIC_PROFILE', 'ANTHROPIC_FEDERATION_RULE_ID'];

/**
 * Settings for a tab on a Claude sign-in: off a pinned gateway as offGatewaySettings(false) does, and with what could
 * outrank the login (SIGN_IN_CLEARS) blanked. Command-line settings rank above settings.json, so an apiKeyHelper there
 * cannot outrank it either. No login is read or passed.
 * @param {Record<string,string|undefined>} [inherited]  the environment the tab's Claude Code inherits (this process's)
 * @returns {{ env: Record<string,string>, apiKeyHelper: string, model: string }}
 */
function signInSettings(inherited = process.env) {
  const s = offGatewaySettings(false, inherited);
  for (const k of SIGN_IN_CLEARS) s.env[k] = '';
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
 * the environment can't clear a setting. The key itself is the launch's to add, from the process's environment
 * (claudeAgent.launchSettings).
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

/** Whether a variable names a model: one of ALL_MODEL_VARS, or the slot of an alias this repo doesn't know yet. */
function isModelVar(name) { return ALL_MODEL_VARS.includes(name) || /^ANTHROPIC_DEFAULT_[A-Z0-9_]+_MODEL$/.test(String(name || '')); }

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
 * a single quote) in double quotes when nothing in it means something there. In quotes it may be of more than one line.
 * Throws for what no quoting here keeps.
 */
function shellQuote(value) {
  const s = String(value === undefined || value === null ? '' : value).replace(/\r\n?/g, '\n');
  if (s.includes('\0')) throw new Error('A value cannot hold a null character.');
  if (s.split('\n').slice(1).some((line) => ASSIGNMENT.test(line))) throw new Error('A value cannot hold a line break with NAME= after it.');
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
 * place (`export KEY=value`), each with all its lines; with none, the template's commented-out line (`# export KEY=`)
 * is taken back in, else the line goes at the end. An empty value comments the key's assignments out, so the variable is
 * not set at all. A key given as undefined is left alone.
 * @param {string} text  the file as it is ('' or the template for a new one)
 * @param {Record<string,string|undefined>} values
 */
function updateEnvText(text, values) {
  const lines = String(text || '').split('\n');
  for (const [key, value] of Object.entries(values || {})) {
    if (value === undefined) continue;
    const v = String(value).trim();
    const set = `export ${key}=${shellQuote(v)}`.split('\n');
    const there = assignments(lines.join('\n')).filter((a) => a.name === key).reverse();   // from the last: the others keep their numbers
    for (const { from, to } of there) lines.splice(from, to - from + 1, ...(v ? set : ['# export ' + key + '=']));
    if (there.length || !v) continue;
    const commented = new RegExp('^\\s*#\\s*(?:export\\s+)?' + key + '=\\s*$'), at = lines.findIndex((l) => commented.test(l));
    if (at >= 0) lines.splice(at, 1, ...set);
    else lines.splice(lines[lines.length - 1] === '' ? lines.length - 1 : lines.length, 0, ...set);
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
  if (Object.values(values).some((v) => /[\r\n]/.test(v.trim()))) throw new Error('A value cannot hold a line break.');   // only a company's may, a header's say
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

module.exports = { checkGatewayKey, normalBaseUrl, isOneOf, writeAtomic, writeSecretFile, saveKeyFiles, MODEL_VARS, formModels, shellQuote, tokenVar, updateEnvText, checkForm, saveGateway, formState, DEFAULT_FILE, URL_VAR, TOKEN_VARS, CREDENTIAL_VARS, TEMPLATE, expandHome, tildePath, gatewayFile, parseEnvFile, readGateway, cloudSwitches, TRAFFIC_VAR, SIGN_IN_CLEARS, API_KEY_CLEARS, gatewayEnv, gatewaySettings, offGatewaySettings, signInSettings, apiKeySettings, bedrockNames, ANTHROPIC_API, BEDROCK, HEADERS_VAR, setUpElsewhere, machineHeaders, ownBackendSettings, gatewayModels, gatewayCatalog, gatewayModelName, isModelVar, fitModels, fitNote, fetchGatewayModels, describe, createTemplate };
