'use strict';
// The secret check on what tools return (note 112). This module decides everything; two thin users act on it: a tab's
// own hooks (claudeAgent.js) and the program Claude Code runs outside the tabs (secretHook.js). Before a tool runs,
// `askFor` says whether it asks first (it reads a secret store or a credential file, or matches one of the user's own
// expressions) or is refused (it would write back a placeholder). After it runs, `checkOutput` runs the composer's check
// (note 110) over every string in its output: a named find withholds all of it, in the tool's own shape, and
// random-looking strings alone are hidden where they are. The texts each side is told are here too, and name rules,
// never values. Pure functions, no I/O. It requires only ./secretCheck: the program is copied with the two alone.

const { RULES, findSecrets, sha256Hex } = require('./secretCheck');

/** @typedef {{ enabled: boolean, ignore: string[], commands: string[], allowed: string[] }} CheckConfig */
/** @typedef {{ rule: string, name: string, value: string }} Found  a value the check found, and the rule that found it */

const MIN_HIDE_VERSION = '2.1.321';   // the oldest Claude Code tried with updatedToolOutput; an older one is taken not to replace
const MAX_CHECK_CHARS = 2000000;      // an output longer than this, in all, is not checked, and the user is told
const MAX_WHERE = 5;                  // lines saying where values were
const MAX_ALLOW = 20;                 // Not a secret is offered for at most this many distinct values
const MAX_ELSEWHERE = 100;            // distinct values also hidden wherever else they appear, not only where found

/** Tools whose output repeats what the agent wrote: not checked. */
const SKIP_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'TodoWrite']);
/** Fields that name an output rather than hold it: a withheld output keeps them when they held no value. */
const KEEP_KEYS = new Set(['type', 'mode', 'kind', 'status', 'filePath', 'file_path', 'path', 'url', 'uri', 'query', 'tool_use_id',
  'agentId', 'agentType', 'mimeType', 'mediaType', 'media_type', 'codeText', 'resolvedModel', 'staleReadFileStateHint']);
/** A hidden value's placeholder, which names a rule; the `[secret hidden: …]` a document uses is not one. */
const PLACEHOLDER_RE = new RegExp('\\[secret hidden: (?:' + RULES.map((r) => r.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\]');

// ---- before a tool runs

// Secret stores, each tried on each part of a command: what the question names, and the expression.
const STORES = [
  ['gcloud secrets versions access', /^gcloud\b.*\bsecrets\s+versions\s+access\b/],
  ['aws secretsmanager get-secret-value', /^aws\b.*\bsecretsmanager\s+get-secret-value\b/],
  ['aws ssm get-parameter --with-decryption', /^aws\b.*\bssm\s+get-parameters?(?:-by-path)?\b.*--with-decryption\b/],
  ['vault kv get', /^vault\s+kv\s+get\b/],
  ['vault read', /^vault\s+read\b/],
  ['kubectl get secret', /^kubectl\b.*\bget\s+secrets?\b.*(?:-o|--output)[\s=]*['"]?(?:yaml|json|jsonpath|go-template)/],
  ['az keyvault secret show', /^az\s+keyvault\s+secret\s+show\b/],
  ['op read', /^op\s+read\b/],
];
// Commands that print a file they are given (openssl only with these); a program that uses a key (ssh -i) does not ask.
const READERS = new Set(['cat', 'less', 'more', 'head', 'tail', 'bat', 'strings', 'xxd', 'od', 'hexdump', 'base64', 'grep', 'egrep', 'fgrep', 'rg', 'awk', 'sed', 'jq', 'yq']);
const OPENSSL_READS = new Set(['rsa', 'pkey', 'ec', 'pkcs8', 'pkcs12']);
const WORD = /(?:[^\s'"]|'[^']*'|"[^"]*")+/g;   // a command's word; a quoted stretch, spaces and all, is part of its word
const ENV_WORD = /^[A-Za-z_][A-Za-z0-9_]*=/;     // NAME=value before a command

const reasons = {
  store: (label) => `This reads a secret store (${label}). If you allow it, the agent will see the secret.`,
  file: (file) => `This reads a credential file (${file}). If you allow it, the agent will see what it holds.`,
  command: (expr) => `This matches agents.secretCheck.commands (${expr}). If you allow it, the agent will see what it prints.`,
};

/**
 * Whether a path names a credential file: one ending in .netrc, .aws/credentials or .docker/config.json; a .pem named
 * for a key (most .pem files are certificates); or a private key id_rsa, id_dsa, id_ecdsa or id_ed25519, alone or with
 * _ or - and more after it, never .pub. A Windows path's \ counts as /.
 */
function credentialFile(path) {
  const p = path.replace(/\\/g, '/'), base = p.slice(p.lastIndexOf('/') + 1);
  if (/(?:\.netrc|\.aws\/credentials|\.docker\/config\.json)$/.test(p)) return true;
  if (/\.pem$/.test(base)) return /key/i.test(base);
  return /^id_(?:rsa|dsa|ecdsa|ed25519)(?:[_-].+)?$/.test(base) && !/\.pub$/.test(base);
}

/**
 * Why a Bash command asks, or null. Its parts (between |, ;, &&, || and line breaks), each after any leading NAME=value
 * words and sudo, are tried for a secret store, then for a credential file a reader is given; then each of the user's
 * expressions that compiles is tried on the whole command. The first match wins, in that order.
 */
function commandReason(command, commands) {
  const parts = [];
  for (const part of command.split(/&&|\|\||[|;\n]/)) {
    const words = [...part.matchAll(WORD)];
    let i = 0;
    while (i < words.length && (ENV_WORD.test(words[i][0]) || words[i][0] === 'sudo')) i++;
    if (i < words.length) parts.push({ text: part.slice(words[i].index), words: words.slice(i).map((m) => m[0].replace(/['"]/g, '')) });
  }
  for (const [label, re] of STORES) if (parts.some((p) => re.test(p.text))) return reasons.store(label);
  for (const { words: [cmd, ...args] } of parts) {
    if (!READERS.has(cmd) && !(cmd === 'openssl' && OPENSSL_READS.has(args[0]))) continue;
    const file = args.find((a) => credentialFile(a));
    if (file !== undefined) return reasons.file(file);
  }
  for (const x of Array.isArray(commands) ? commands : []) {
    if (typeof x !== 'string' || !x) continue;   // an empty one would ask about every command
    let re;
    try { re = new RegExp(x); } catch (_) { continue; }   // invalid: skipped
    if (re.test(command)) return reasons.command(x);
  }
  return null;
}

/** The text a tool would write: Write's content, Edit's and MultiEdit's new strings, NotebookEdit's source, a Bash command. */
function written(tool, input) {
  switch (tool) {
    case 'Write': return [input.content];
    case 'Edit': return [input.new_string];
    case 'MultiEdit': return Array.isArray(input.edits) ? input.edits.map((e) => e && e.new_string) : [];
    case 'NotebookEdit': return [input.new_source];
    case 'Bash': return [input.command];
    default: return [];
  }
}

/**
 * Whether a tool about to run asks the user first, or is refused: a write that holds a placeholder is refused (the agent
 * would overwrite the value it stands for), before anything asks.
 * @param {string} tool
 * @param {object} input  the tool's input
 * @param {CheckConfig} cfg
 * @returns {null | { decision: 'ask'|'deny', reason: string }}
 */
function askFor(tool, input, cfg) {
  if (!cfg || !cfg.enabled || !input || typeof input !== 'object') return null;
  if (written(tool, input).some((s) => typeof s === 'string' && PLACEHOLDER_RE.test(s))) return { decision: 'deny', reason: text.placeholderDeny({}) };
  let reason = null;
  if (tool === 'Bash' && typeof input.command === 'string') reason = commandReason(input.command, cfg.commands);
  else if (tool === 'Read' && typeof input.file_path === 'string' && credentialFile(input.file_path)) reason = reasons.file(input.file_path);
  return reason ? { decision: 'ask', reason } : null;
}

// ---- after a tool runs

// A binary payload is neither checked nor changed (the random-looking rule would hide it and break the image): a string
// under base64, data or blob beside a type, or under a key that is a binary media type (image/png; text/plain is checked).
const PAYLOAD_KEYS = new Set(['base64', 'data', 'blob']), MEDIA_TYPE_KEYS = ['type', 'mimeType', 'mediaType', 'media_type'];
const MEDIA_KEY = /^(?:application|audio|font|image|model|video)\/[a-z0-9][a-z0-9.+-]*$/i;
const binary = (key, parent) => typeof key === 'string'
  && (PAYLOAD_KEYS.has(key) ? MEDIA_TYPE_KEYS.some((k) => Object.prototype.hasOwnProperty.call(parent, k)) : MEDIA_KEY.test(key));

/**
 * A copy of `value` with each string in it but binary payloads replaced by `visit(string, key)`: depth first, array items
 * by index and object values by key order. Keys are never touched; numbers, booleans and null stay.
 */
function walk(value, visit, key, parent) {
  if (typeof value === 'string') return binary(key, parent) ? value : visit(value, key);
  if (Array.isArray(value)) return value.map((v, i) => walk(v, visit, i, value));
  if (!value || typeof value !== 'object') return value;
  const out = {};
  for (const k of Object.keys(value)) {
    const v = walk(value[k], visit, k, value);
    if (k === '__proto__') Object.defineProperty(out, k, { value: v, enumerable: true, writable: true, configurable: true });   // a key, not the prototype
    else out[k] = v;
  }
  return out;
}

/** findSecrets with the `ignore` expressions, less the values whose SHA-256 is `allowed` (each value hashed once). */
function checker(cfg) {
  const ignore = cfg && cfg.ignore, allowed = cfg && Array.isArray(cfg.allowed) && cfg.allowed.length ? new Set(cfg.allowed) : null;
  const hashes = new Map();
  const hash = (v) => { let h = hashes.get(v); if (h === undefined) hashes.set(v, (h = sha256Hex(v))); return h; };
  return (s) => { const found = findSecrets(s, { ignore }); return allowed ? found.filter((f) => !allowed.has(hash(f.value))) : found; };
}

/**
 * The values in `text` the check finds: findSecrets with `ignore`, less those the user said are not secrets.
 * @param {string} text
 * @param {CheckConfig} cfg
 * @returns {Array<Found & { start: number, end: number }>}  in order of where they start
 */
function checkText(text, cfg) {
  return checker(cfg)(text);
}

/** Each value once, in the order found, with the rule that found it first. */
function distinct(found) {
  const byValue = new Map();
  for (const f of found) if (!byValue.has(f.value)) byValue.set(f.value, { rule: f.rule, name: f.name, value: f.value });
  return [...byValue.values()];
}

/**
 * The stretches of `text` to replace, in order: the spans the check found, and each place one of `values` appears (each
 * looked for once, through the text), merged where they overlap so no part of a value is left; each is named for its
 * first span.
 */
function regions(text, spans, values) {
  const all = spans.slice();
  for (const v of values) {
    if (!v.value || v.value.length > text.length) continue;
    for (let i = text.indexOf(v.value); i !== -1; i = text.indexOf(v.value, i + v.value.length)) all.push({ start: i, end: i + v.value.length, name: v.name });
  }
  all.sort((a, b) => a.start - b.start || b.end - a.end);
  const out = [];
  for (const s of all) {
    const last = out[out.length - 1];
    if (last && s.start < last.end) last.end = Math.max(last.end, s.end);
    else out.push({ start: s.start, end: s.end, name: s.name });
  }
  return out;
}

function replaceRegions(text, regs, mark) {
  if (!regs.length) return text;
  const out = [];
  let pos = 0;
  for (const g of regs) { out.push(text.slice(pos, g.start), mark(g)); pos = g.end; }
  out.push(text.slice(pos));
  return out.join('');
}

/**
 * At most `limit` lines saying where values were, one per span: up to 40 characters before it on its line, each value in
 * them shown whole as its rule and length (never a part of it), then its own rule and length. `spans` in order of start;
 * `regs` from `regions`. Each line looks at its 40 characters only, so the cost follows the text's length.
 */
function whereLines(text, spans, regs, limit) {
  const mark = (name, n) => `[${name}, ${n} characters]`;
  const lines = [];
  let r = 0;   // the first stretch that may reach into the current line; lines start later and later
  for (const f of spans) {
    if (lines.length >= limit) break;
    let from = Math.max(0, f.start - 40);
    for (let k = f.start - 1; k >= from; k--) if (text[k] === '\n' || text[k] === '\r') { from = k + 1; break; }
    while (r < regs.length && regs[r].end <= from) r++;
    let line = '', pos = from;
    for (let k = r; k < regs.length && regs[k].start < f.start; k++) {
      line += text.slice(pos, Math.max(pos, regs[k].start)) + mark(regs[k].name, regs[k].end - regs[k].start);
      pos = Math.max(pos, regs[k].end);
    }
    lines.push(line + text.slice(pos, Math.max(pos, f.start)) + mark(f.name, f.end - f.start));
  }
  return lines;
}

/**
 * Where the values `found` in `text` were, for the user's note: a line per value, at most MAX_WHERE, then
 * "…and <n> more".
 * @param {string} text
 * @param {Array<Found & { start: number, end: number }>} found  from checkText
 * @returns {string[]}
 */
function whereOf(text, found) {
  text = typeof text === 'string' ? text : '';
  const spans = (Array.isArray(found) ? found : []).filter((f) => f && Number.isInteger(f.start) && f.end > f.start).sort((a, b) => a.start - b.start);
  const lines = whereLines(text, spans, regions(text, spans, distinct(spans).slice(0, MAX_ELSEWHERE)), MAX_WHERE);
  if (spans.length > MAX_WHERE) lines.push(`…and ${spans.length - MAX_WHERE} more`);
  return lines;
}

/**
 * What the agent may have of a tool's output. `none`: all of it. `withhold` (a named rule matched): none of it; the first
 * string that held a value says so, every other string is emptied but for the fields that name the output and held no
 * value. `hide` (random-looking strings only): each found value is replaced by its placeholder where found, and the
 * first MAX_ELSEWHERE wherever else they appear. Either way the replacement keeps the tool's shape, or Claude Code would
 * pass the original on. `unchecked`: too long to check. The response given is never changed.
 * @param {string} tool
 * @param {any} response  the tool's output, as Claude Code gives it to a hook
 * @param {CheckConfig} cfg
 * @returns {{ kind: 'none' } | { kind: 'unchecked', why: 'size' } | { kind: 'withhold'|'hide', found: Found[], where: string[], output: any }}
 *   `found`: each value once, in the order found; `where`: the lines for the user's note; `output`: the replacement
 */
function checkOutput(tool, response, cfg) {
  if (!cfg || !cfg.enabled || SKIP_TOOLS.has(tool)) return { kind: 'none' };
  const strings = [];   // each string checked, in walk order: { s, key, spans, regs }
  let size = 0;
  walk(response, (s, key) => { strings.push({ s, key }); size += s.length; return s; });
  if (size > MAX_CHECK_CHARS) return { kind: 'unchecked', why: 'size' };
  const check = checker(cfg);
  let count = 0;
  for (const x of strings) { x.spans = check(x.s); count += x.spans.length; }
  if (!count) return { kind: 'none' };
  const found = distinct(strings.flatMap((x) => x.spans)), values = found.slice(0, MAX_ELSEWHERE);
  const regsOf = (x) => x.regs || (x.regs = regions(x.s, x.spans, values));
  const where = [];
  for (const x of strings) if (x.spans.length && where.length < MAX_WHERE) where.push(...whereLines(x.s, x.spans, regsOf(x), MAX_WHERE - where.length));
  if (count > MAX_WHERE) where.push(`…and ${count - MAX_WHERE} more`);
  let i = 0;
  if (named(found)) {
    const first = strings.findIndex((x) => x.spans.length), line = text.withheldLine({ found });
    const keep = (x) => typeof x.key === 'string' && KEEP_KEYS.has(x.key) && !x.spans.length && !values.some((v) => x.s.includes(v.value));
    const output = walk(response, () => { const n = i++; return n === first ? line : keep(strings[n]) ? strings[n].s : ''; });
    return { kind: 'withhold', found, where, output };
  }
  const output = walk(response, () => { const x = strings[i++]; return replaceRegions(x.s, regsOf(x), (g) => '[secret hidden: ' + g.name + ']'); });
  return { kind: 'hide', found, where, output };
}

/**
 * `text` with each value the check finds shown as `[secret: <rule name>]`, where found and wherever else it appears;
 * unchanged when the check is off.
 * @param {string} text
 * @param {CheckConfig} cfg
 * @returns {string}
 */
function maskText(text, cfg) {
  if (typeof text !== 'string' || !cfg || !cfg.enabled) return text;
  const spans = checkText(text, cfg);
  return spans.length ? replaceRegions(text, regions(text, spans, distinct(spans).slice(0, MAX_ELSEWHERE)), (g) => '[secret: ' + g.name + ']') : text;
}

/** Whether any of `found` is a named rule's (all but "Random-looking string"): the output is withheld, not hidden. */
function named(found) {
  return (Array.isArray(found) ? found : []).some((f) => f.rule !== 'random');
}

/** The SHA-256 of each distinct value, to offer Not a secret; none past MAX_ALLOW (a hidden base64 blob isn't worth remembering). */
function allowHashes(found) {
  const values = [...new Set((Array.isArray(found) ? found : []).map((f) => f.value))];
  return values.length > MAX_ALLOW ? [] : values.map((v) => sha256Hex(v));
}

/** Whether a Claude Code of this version takes a hook's replacement output; one not known counts as too old. */
function canHide(version) {
  const v = /^(\d+)\.(\d+)\.(\d+)/.exec(typeof version === 'string' ? version : '');
  if (!v) return false;
  const min = MIN_HIDE_VERSION.split('.').map(Number);
  for (let k = 0; k < 3; k++) if (Number(v[k + 1]) !== min[k]) return Number(v[k + 1]) > min[k];
  return true;
}

// ---- what each side is told

const PHRASES = new Map([
  ['vendor-key', 'an Anthropic or OpenAI key'], ['github-token', 'a GitHub token'], ['aws-key', 'an AWS access key'],
  ['slack-token', 'a Slack token'], ['google-key', 'a Google API key'], ['jwt', 'a JSON Web Token'], ['private-key', 'a private key'],
  ['url-password', 'a password in an address'], ['assignment', 'a secret assignment'], ['random', 'a random-looking string'],
]);
const WHY = new Map([
  ['size', `it is over ${String(MAX_CHECK_CHARS).replace(/\B(?=(\d{3})+$)/g, ',')} characters`],
  ['error', 'the check failed'],
  ['time', 'Claude Code stopped waiting for it'],
]);

/** The rules that found `found`, each once, in the order found: "an AWS access key, a JSON Web Token and a random-looking string". */
function phrases(found) {
  const all = [...new Set((Array.isArray(found) ? found : []).map((f) => PHRASES.get(f && f.rule) || 'a secret'))];
  return all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}` : all.join('');
}

const failed = (tool) => (tool === 'Bash' ? 'a Bash command that failed' : `${tool}, which failed`);

/** Every text the user and the agent are told, each from `{ found, tool, why }`; `found` needs only each value's rule. */
const text = {
  kept: ({ found, tool } = {}) => `Kept from the agent: ${phrases(found)}, in the output of ${tool}.`,
  hidden: ({ found, tool } = {}) => `Hidden from the agent: ${phrases(found)}, in the output of ${tool}.`,
  seen: ({ found, tool } = {}) => `The agent has seen ${phrases(found)}, in the output of ${failed(tool)}. Treat it as exposed: rotate it.`,
  mayHaveSeen: ({ found, tool } = {}) => `The agent may have seen ${phrases(found)}, in the output of ${tool}: this Claude Code is older than ${MIN_HIDE_VERSION}. Treat it as exposed: rotate it.`,
  notReplaced: ({ found, tool } = {}) => `The agent has seen ${phrases(found)}, in the output of ${tool}: Claude Code did not take the secret check's replacement. Treat it as exposed: rotate it.`,
  unhidden: ({ found, tool } = {}) => `The output of ${tool} held ${phrases(found)} that the secret check could not hide; if it is a key, treat it as exposed.`,
  unchecked: ({ tool, why } = {}) => `The secret check could not check the output of ${tool}: ${WHY.get(why) || WHY.get('error')}.`,
  agentKept: ({ found } = {}) => `Agentic Works' secret check kept back ${phrases(found)} from this output. Do not try to read it another way; if you need it, ask the user.`,
  agentSeen: ({ found } = {}) => `This output held ${phrases(found)}, which the user will rotate. Do not repeat it, use it, or write it anywhere.`,
  withheldLine: ({ found } = {}) => `[Output withheld by Agentic Works' secret check: it held ${phrases(found)}.]`,
  record: ({ found, tool } = {}) => `For the record: the secret check stopped your last ${tool} call because its output held ${phrases(found)}; you were not given that output. Do not print secrets; if you need one, ask the user.`,
  placeholderDeny: () => 'This would write a [secret hidden: …] placeholder, which stands for a value the secret check kept from you. Write around it: change only the lines you need, or ask the user.',
};

module.exports = {
  askFor, checkOutput, checkText, named, allowHashes, maskText, whereOf, phrases, canHide, text,
  MIN_HIDE_VERSION, MAX_CHECK_CHARS, MAX_WHERE, MAX_ALLOW, SKIP_TOOLS, KEEP_KEYS, PLACEHOLDER_RE,
};
