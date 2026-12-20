'use strict';
// A Codex run with no tool at all (note 135). Its prompt holds other people's messages, which may ask the model to do
// things; a read-only sandbox still lets it read any file the user can, so every tool is off, not just writes. The
// prompt goes on stdin (`-`), never in the arguments, where any user of the machine could read it. Proven against the
// bundled codex by test/quietCodexLive.test.js: the request it sends carries no tool. Whichever codex the machine has
// is checked the same way, against a stand-in server, before its first run (src/codexCheck.js).

/**
 * The features of `codex features list` (0.159.0) that are on by default and give the model a tool, or bring tools in.
 * A newer Codex may add one: the live test then fails, naming it.
 */
const QUIET_OFF = [
  'shell_tool', 'unified_exec', 'apps', 'browser_use', 'browser_use_external', 'computer_use', 'in_app_browser',
  'image_generation', 'view_image', 'multi_agent', 'plugins', 'remote_plugin', 'skill_search', 'tool_suggest',
  'sleep_tool', 'goals', 'hooks', 'code_mode_host', 'worktrees',
];

/**
 * The arguments of `codex exec` for a run with no tool: no user config (its MCP servers and hooks), no rules, no MCP
 * servers, no web search, no request_user_input, no telemetry, never an approval, read-only, ephemeral, every QUIET_OFF
 * feature off; the prompt on stdin.
 * @param {object} [o]
 * @param {string} [o.model]     `-m`, when given
 * @param {boolean} [o.low]      low reasoning effort, where the model takes it
 * @param {string[]} [o.extra]   more config args (Bedrock's), before the `-`
 * @returns {string[]}
 */
function quietCodexArgs({ model, low, extra } = {}) {
  return [
    'exec', '--ephemeral', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules', '--color', 'never',
    '-s', 'read-only', '-c', 'approval_policy="never"', '-c', 'web_search="disabled"', '-c', 'mcp_servers={}',
    '-c', 'tools.experimental_request_user_input={ enabled=false }',   // not a feature: on in exec too, the only way off
    // no telemetry: by default each run sends its metrics to the vendor (https://ab.chatgpt.com/otlp/v1/metrics) after
    // its turn, whatever the provider; analytics goes to the vendor too on a login, which the stand-in can't show
    '-c', 'otel.metrics_exporter="none"', '-c', 'analytics.enabled=false',
    ...QUIET_OFF.flatMap((f) => ['--disable', f]),
    ...(model ? ['-m', model] : []),
    ...(low ? ['-c', 'model_reasoning_effort="low"'] : []),
    ...(extra || []),
    '-',
  ];
}

const BEDROCK_IDS = ['amazon-bedrock', 'amazon-bedrock-runtime'];   // Codex's Bedrock providers (codexBedrock.js)

const OWN_LINE = /^(?:ERROR|error|warning):/;   // Codex's own diagnostics, at the start of a line

/**
 * Codex's own lines of a quiet run's stderr: those that start with `ERROR:`, `error:` or `warning:`, and nothing of
 * the prompt or the answer. `codex exec` echoes its whole prompt there (`user`, then the prompt as it came), and its
 * answer (`codex`, the answer, `tokens used`), and the prompt holds other people's messages, whose lines may look like
 * Codex's own (a pasted `ERROR:`, a line `codex`). So the lines are kept by what they start with, never cut out by
 * those markers, which a message can fake: the echo is skipped where it matches the prompt line for line; an answer,
 * up to `tokens used`; and a line that is one of the prompt's or the answer's is never kept, wherever it is (the head
 * of stderr may be cut off, its `user` gone). Whatever doesn't fit drops out: a diagnostic can be lost, never a message.
 * @param {string} stderr
 * @param {{ prompt?: string, answer?: string }} [o]
 * @returns {string[]}
 */
function codexDiagnostics(stderr, { prompt = '', answer = '' } = {}) {
  const lines = String(stderr == null ? '' : stderr).split(/\r?\n/);
  const asked = String(prompt == null ? '' : prompt).split(/\r?\n/);
  const theirs = new Set(asked.concat(String(answer == null ? '' : answer).split(/\r?\n/)).map((l) => l.trim()).filter(Boolean));
  const kept = [];
  let inAnswer = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], t = line.trim();
    if (inAnswer) { if (t === 'tokens used') inAnswer = false; continue; }
    if (t === 'user' && asked.every((l, j) => (lines[i + 1 + j] || '').trimEnd() === l.trimEnd())) { i += asked.length; continue; }
    if (t === 'codex') { inAnswer = true; continue; }
    if (OWN_LINE.test(line) && !theirs.has(t)) kept.push(t);
  }
  return kept;
}

/**
 * Whether Codex's config.toml in `home` (codexAuth.codexHome: CODEX_HOME, else ~/.codex) sends Codex elsewhere than the
 * quiet run goes, which, with --ignore-user-config, would not follow it: the messages would go to the run's provider
 * instead of where the machine's Codex is set to go. The run's own provider (`provider`: `openai` on a ChatGPT login
 * or an API key, the default; on a Bedrock profile either of Bedrock's, `amazon-bedrock` or `amazon-bedrock-runtime`,
 * whichever endpoint the profile takes, since its settings go in as -c and win) is fine, picked or not. Read line by line, no TOML library, at the top level and in the profile that `profile` picks:
 * `model_provider` naming any other; a key ending in `base_url` at that level (OpenAI's own, `openai_base_url`,
 * `chatgpt_base_url`) on an `openai` run; the run's own provider's base URL under `model_providers`, as a table or a
 * dotted key, or that provider as one inline table; `model_providers` as one inline table (whose URLs can't be told
 * apart). Another provider set out but not picked is none.
 * @param {string} home
 * @param {{ provider?: string }} [o]
 * @returns {string} the key that stops the run, dotted ('model_provider', 'model_providers.openai.base_url'); '' for none
 */
function codexOwnProvider(home, { provider = 'openai' } = {}) {
  let text;
  try { text = require('fs').readFileSync(require('path').join(home, 'config.toml'), 'utf8'); } catch (_) { return ''; }
  const unquote = (k) => k.split('.').map((p) => p.trim().replace(/^"(.*)"$|^'(.*)'$/, '$1$2')).join('.');
  const str = (v) => { const m = /^"([^"]*)"|^'([^']*)'/.exec(v); return m ? m[1] || m[2] || '' : null; };
  const keys = [];   // every key's dotted path, and its value as written
  let table = '', picked = '';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const head = /^\[\[?\s*([^\]]+?)\s*\]\]?/.exec(line);
    if (head) { table = unquote(head[1]); continue; }
    const kv = /^([A-Za-z0-9_.\-"' ]+?)\s*=\s*(.*)$/.exec(line);
    if (!kv) continue;
    const key = (table ? table + '.' : '') + unquote(kv[1]);
    keys.push({ key, value: kv[2] });
    if (key === 'profile') picked = str(kv[2]) || '';
  }
  // the run's own ids: on Bedrock both of Codex's Bedrock providers, since the run's settings go in as -c and win
  const ids = BEDROCK_IDS.includes(provider) ? BEDROCK_IDS : [provider];
  const mine = ids.map((id) => 'model_providers.' + id);
  // a key under `at` ('' for the top level) that sends the run elsewhere
  const elsewhere = ({ key, value }, at) => {
    if (at && !key.startsWith(at + '.')) return false;
    const rest = at ? key.slice(at.length + 1) : key;
    if (rest === 'model_provider') return !ids.includes(str(value));
    if (rest === 'model_providers' || mine.includes(rest)) return true;   // one inline table: its base URL can't be told apart
    if (!rest.includes('.')) return /base_url$/.test(rest) && provider === 'openai';
    return mine.some((m) => rest.startsWith(m + '.')) && /base_url$/.test(rest.split('.').pop());
  };
  const hit = keys.find((k) => elsewhere(k, '') || (picked && elsewhere(k, 'profiles.' + picked)));
  return hit ? hit.key : '';
}

module.exports = { quietCodexArgs, QUIET_OFF, codexDiagnostics, codexOwnProvider };
