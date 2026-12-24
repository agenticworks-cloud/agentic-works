'use strict';
// The secret check on what tools return (note 720). This module decides everything; two thin users act on it: a tab's
// own hooks (claudeAgent.js) and the program Claude Code runs outside the tabs (secretHook.js). Before a tool runs,
// `askFor` says whether it asks first (it reads a secret store or a credential file, or matches one of the user's own
// expressions) or is refused (it would write back a placeholder). After it runs, `checkOutput` runs the composer's check
// (note 212) over every string in its output: a named find withholds all of it, in the tool's own shape, and
// random-looking strings alone are hidden where they are; an MCP server's answer (`mcpAnswer` says which) is hidden as
// aw-mcp-filter hides one instead (note 723, mcpOutput.js). Before an MCP tool that changes something, it asks when the
// input holds a secret or the session has read someone else's text (`outsideSource` says where; Sends, note 720). The
// texts each side is told are here too, and name rules, never values. Pure functions, no I/O. It requires only
// ./secretCheck and node's path, and is one of the files copied beside the program (secretHookInstall.js's FILES).

const path = require('path');
const { RULES, findSecrets, ignoreTest, sha256Hex } = require('./secretCheck');

/** @typedef {{ enabled: boolean, ignore: string[], commands: string[], allowed: string[] }} CheckConfig */
/** @typedef {{ rule: string, name: string, value: string }} Found  a value the check found, and the rule that found it */

const MIN_HIDE_VERSION = '2.1.321';   // the oldest Claude Code tried with updatedToolOutput; an older one is taken not to replace
const MAX_CHECK_CHARS = 2000000;      // an output longer than this, in all, is not checked, and the user is told
const MAX_WHERE = 5;                  // lines saying where values were
const MAX_ALLOW = 20;                 // Not a secret is offered for at most this many distinct values
const MAX_ELSEWHERE = 100;            // distinct values also hidden wherever else they appear in a whole string
const MAX_SHOW = 4000;                // characters of a value a tab keeps for Show: its own cut of a tool's result

/** Tools whose output repeats what the agent wrote: not checked. */
const SKIP_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'TodoWrite']);
/** Fields that name an output rather than hold it: a withheld output keeps them when they held no value. */
const KEEP_KEYS = new Set(['type', 'mode', 'kind', 'status', 'filePath', 'file_path', 'path', 'url', 'uri', 'query', 'tool_use_id',
  'agentId', 'agentType', 'mimeType', 'mediaType', 'media_type', 'codeText', 'resolvedModel', 'staleReadFileStateHint']);
const escapeRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const HIDDEN = '[secret hidden: ';   // a hidden value's placeholder: this, then its rule's name, then a handle (optional), then ]
/**
 * A hidden value's placeholder. It names a rule: the same words with … in place of the name, as a document may show, are
 * not one. Its closing bracket may be escaped, as Jira's wiki markup and Markdown write one (\]).
 */
const PLACEHOLDER_RE = new RegExp(escapeRe(HIDDEN) + '(?:' + RULES.map((r) => escapeRe(r.name)).join('|') + ')(?:, handle [a-z2-7]{6})?\\\\?\\]');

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
// Where a command list splits: |, &, ;, &&, || and line breaks, but not at a redirection's & (2>&1, &>file).
const SEPARATOR = /&&|\|\||[|;\n]|(?<![<>])&(?!>)/;
// A command's word. A quoted stretch, spaces and all, is part of it, and so is a $(…), with one level of ( ) inside it
// ($((1+2)), $(basename $(pwd))): FOO=$(date) is one word before the command. A subshell's own ( and ) end a word.
const WORD = /(?:\$\((?:[^()]|\([^()]*\))*\)|[^\s'"()]|'[^']*'|"[^"]*")+/g;
const ENV_WORD = /^[A-Za-z_][A-Za-z0-9_]*=/;       // NAME=value before a command
const unquote = (w) => w.replace(/['"]/g, '');
const baseName = (w) => w.slice(w.lastIndexOf('/') + 1);   // /usr/local/bin/vault is vault

const reasons = {
  store: (label) => `This reads a secret store (${label}). If you allow it, the agent will see the secret.`,
  file: (file) => `This reads a credential file (${file}). If you allow it, the agent will see what it holds.`,
  command: (expr) => `This matches agents.secretCheck.commands (${expr}). If you allow it, the agent will see what it prints.`,
  // before a send (Sends): what it carries, or where the session got someone else's text; both in one ask
  sends: (found, tool) => `This sends what looks like ${phrases(found)} (${tool}). If you allow it, whoever gets it will have it.`,
  sendUnchecked: (tool) => `This sends more than the secret check reads at once (${tool}), so it was not checked for secrets.`,
  outside: (source) => `Earlier in this session the agent got text from outside (${source}), and text like that can tell it what to do. Allow this only if you asked for it.`,
};

// ---- MCP tools, and where someone else's text came in (Sends)

// note 710's split, which permissions.js takes from here. Not query (SQL changes too) nor download (it writes a file):
// what cannot be taken back keeps its card
const MCP_READ_WORDS = new Set(['get', 'list', 'search', 'read', 'find', 'fetch', 'view', 'show']);
// a reading name holding one of these later is a change: get_or_create_user, find_and_replace, fetch_and_delete
const MCP_CHANGE_WORDS = new Set(['create', 'update', 'delete', 'remove', 'replace', 'set', 'add', 'post', 'send', 'write', 'edit',
  'move', 'rename', 'upload', 'download', 'put', 'patch', 'insert', 'modify', 'merge', 'close', 'assign', 'transition', 'archive',
  'publish', 'submit', 'approve', 'reply', 'forward', 'mark', 'apply', 'run', 'execute', 'start', 'stop', 'cancel', 'restart',
  'trigger', 'import', 'export', 'share', 'invite', 'accept', 'decline', 'respond']);
const MCP_NAME = /^mcp__(.+?)__(.+)$/;

/**
 * 'read' or 'change' for an MCP tool (`mcp__<server>__<tool>`): it reads when its name, after its server's (a first word
 * naming the server, jira or confluence dropped), starts with a word that only reads and holds no word that changes.
 * Words are split at _ and -, then at a camelCase hump: getDiagnostics is get and diagnostics, and an acronym ends
 * before the word after it, getXMLUpdate's xml before update. Null for any other tool, and for the codebase search,
 * which reads the repositories as Read does.
 * @param {string} tool
 * @returns {'read'|'change'|null}
 */
function mcpKind(tool) {
  const m = typeof tool === 'string' ? MCP_NAME.exec(tool) : null;
  if (!m || m[1] === 'codebase') return null;
  const parts = m[2].split(/[_-]+/).filter(Boolean);
  if (parts.length > 1 && [m[1].toLowerCase(), 'jira', 'confluence'].includes(parts[0].toLowerCase())) parts.shift();
  const w = parts.flatMap((p) => p.replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(' '));
  return MCP_READ_WORDS.has(w[0]) && !w.slice(1).some((x) => MCP_CHANGE_WORDS.has(x)) ? 'read' : 'change';
}

/** An MCP tool as an ask names it, its server then its own name: "ms365: send-chat-message". */
const mcpLabel = (tool) => { const m = MCP_NAME.exec(tool); return m ? `${m[1]}: ${m[2]}` : tool; };

/**
 * Agentic Works' copies of chats, tickets, pages, emails and PR pages, under home (permissions.js's COPY_FOLDERS): now
 * ~/.cache/agentic-works/copies, then an older version's places, which it keeps writing until its windows are reloaded
 * (~/.chirp, ~/.jay, ~/.cache/agentic-works/repo-pages and ~/.cache/agentic-works/email).
 */
const COPY_DIRS = ['.cache/agentic-works/copies', '.chirp', '.jay', '.cache/agentic-works/repo-pages', '.cache/agentic-works/email'];
const COPY_SEGS = COPY_DIRS.map((d) => d.split('/'));
/** The current item of each part, the lists of what needs him (note 630) and the chat names (note 242), now at the top
 *  of ~/.cache/agentic-works: a Read of one counts as someone else's text. */
const COPY_FILES = ['current.teams', 'current.jira', 'current.confluence', 'current.email', 'current-pr.md', 'current-commit.md',
  'needs-you.teams', 'needs-you.email', 'chat-names.teams'].map((f) => '.cache/agentic-works/' + f);
const COPY_FILE_SEGS = COPY_FILES.map((f) => f.split('/'));
// MCP servers whose answers come from the user's own machine: the codebase search reads the repositories, as Read does,
// and the editor's (ide) gives its diagnostics and its kernel's output, as a command's
const OWN_SERVERS = new Set(['codebase', 'ide']);
// a relative path that stays inside the folder it is relative to ('' is the folder itself)
const within = (rel) => rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);

/**
 * Where a tool that ran brought someone else's text into the session, in a few words for the ask, or null: any MCP tool's
 * answer but those of OWN_SERVERS (a change's too: it often answers with the whole item), a resource read from one of the
 * others (ReadMcpResourceTool), a WebFetch (by its host) or a WebSearch, and a Read of Agentic Works' copies (COPY_DIRS
 * and COPY_FILES under home) or a Grep of them that answers with lines (output_mode content; by default it gives file names, as Glob
 * does). A Grep searches hidden folders, so one of a folder holding a copy counts too: home, a parent of home, ~/.cache,
 * ~/.cache/agentic-works; one naming no path searches the working folder. A path is compared as written, after `~` and
 * the working folder; with no home, no copy is named.
 * @param {string} tool
 * @param {object} input  the tool's input
 * @param {{ home?: string, cwd?: string }} [at]
 * @returns {string|null}
 */
function outsideSource(tool, input, at) {
  if (typeof tool !== 'string') return null;
  if (tool.startsWith('mcp__')) { const m = MCP_NAME.exec(tool); return m && !OWN_SERVERS.has(m[1]) ? mcpLabel(tool) : null; }
  if (tool === 'ReadMcpResourceTool') {
    const server = input && typeof input.server === 'string' ? input.server : '';
    return OWN_SERVERS.has(server) ? null : server ? `ReadMcpResourceTool ${server}` : 'ReadMcpResourceTool';
  }
  if (tool === 'WebSearch') return 'WebSearch';
  if (tool === 'WebFetch') {
    let host = '';
    try { host = new URL(input && input.url).hostname; } catch (_) { /* not an address */ }
    return host ? `WebFetch ${host}` : 'WebFetch';
  }
  if ((tool !== 'Read' && tool !== 'Grep') || !input || typeof input !== 'object') return null;
  if (tool === 'Grep' && input.output_mode !== 'content') return null;
  const home = at && typeof at.home === 'string' && at.home ? path.resolve(at.home) : null;
  const cwd = at && typeof at.cwd === 'string' && path.isAbsolute(at.cwd) ? at.cwd : null;
  const named = tool === 'Read' ? input.file_path : (input.path || cwd);
  if (!home || typeof named !== 'string' || !named.trim()) return null;
  const s = named.trim();
  const p = s === '~' ? home : s.startsWith('~/') ? path.resolve(path.join(home, s.slice(2))) : path.resolve(cwd || home, s);
  const rel = path.relative(home, p);
  if (!within(rel)) return tool === 'Grep' && path.relative(p, home) && within(path.relative(p, home)) ? `Grep ${p}` : null;
  const segs = rel ? rel.split(path.sep) : [];
  const inside = COPY_SEGS.some((ds) => ds.length <= segs.length && ds.every((x, i) => x === segs[i]))
    || COPY_FILE_SEGS.some((fs) => fs.length === segs.length && fs.every((x, i) => x === segs[i]));
  const holds = tool === 'Grep' && COPY_SEGS.some((ds) => segs.length < ds.length && segs.every((x, i) => x === ds[i]));
  return inside || holds ? `${tool} ${segs.length ? '~/' + segs.join('/') : '~'}` : null;
}

/**
 * Whether a tool's output is an MCP server's answer the secret check hides as aw-mcp-filter does: any MCP tool's but
 * those of OWN_SERVERS, and a resource read or listed from one of the others (ListMcpResourcesTool without a server
 * lists them all).
 * @param {string} tool
 * @param {object} input  the tool's input
 * @returns {boolean}
 */
function mcpAnswer(tool, input) {
  if (typeof tool !== 'string') return false;
  if (tool.startsWith('mcp__')) { const m = MCP_NAME.exec(tool); return !!m && !OWN_SERVERS.has(m[1]); }
  if (tool !== 'ReadMcpResourceTool' && tool !== 'ListMcpResourcesTool') return false;
  return !(input && typeof input.server === 'string' && OWN_SERVERS.has(input.server));
}

/**
 * The ask before an MCP tool that changes something (Sends), or null: when a named rule finds a value in its input
 * (keys and binary payloads excepted, as in an output; `ignore` and Not a secret applied; an input past MAX_CHECK_CHARS
 * is said not checked), and when the session has read someone else's text (`ctx.outside`: where, or a function that
 * says where, called only here). Its output is checked as any other's (`send`).
 */
function sendAsk(tool, input, cfg, ctx) {
  const label = mcpLabel(tool), why = [], strings = [];
  let size = 0;
  walk(input, (s) => { strings.push(s); size += s.length; return s; });
  if (size > MAX_CHECK_CHARS) why.push(reasons.sendUnchecked(label));
  else {
    const check = checker(cfg);
    const found = distinct(strings.flatMap((s) => check(s))).filter((f) => f.rule !== 'random');
    if (found.length) why.push(reasons.sends(found, label));
  }
  const o = ctx && ctx.outside, outside = typeof o === 'function' ? o() : o;
  if (typeof outside === 'string' && outside) why.push(reasons.outside(outside));
  return why.length ? { decision: 'ask', reason: why.join(' '), send: true } : null;
}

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
 * Why a Bash command asks, or null. Its parts (between |, &, ;, &&, || and line breaks, a leading ( or { dropped), each
 * after any leading NAME=value words and sudo and by its command's base name, are tried for a secret store, then for a
 * credential file a reader is given; then each of the user's expressions that compiles is tried on the whole command.
 * The first match wins, in that order.
 */
function commandReason(command, commands) {
  const parts = [];
  for (const raw of command.split(SEPARATOR)) {
    const part = raw.replace(/^[\s({]+/, ''), words = [...part.matchAll(WORD)];
    let i = 0;
    while (i < words.length && (ENV_WORD.test(words[i][0]) || baseName(unquote(words[i][0])) === 'sudo')) i++;
    if (i === words.length) continue;
    const cmd = baseName(unquote(words[i][0]));
    parts.push({ text: cmd + part.slice(words[i].index + words[i][0].length), cmd, args: words.slice(i + 1).map((m) => unquote(m[0])) });
  }
  for (const [label, re] of STORES) if (parts.some((p) => re.test(p.text))) return reasons.store(label);
  for (const { cmd, args } of parts) {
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

/**
 * The text a tool would write: Write's content, Edit's and MultiEdit's new strings, NotebookEdit's source, a Bash command,
 * and each string an MCP change is given, binary payloads aside (confluence_update_page puts its body where the page was).
 */
function written(tool, input) {
  switch (tool) {
    case 'Write': return [input.content];
    case 'Edit': return [input.new_string];
    case 'MultiEdit': return Array.isArray(input.edits) ? input.edits.map((e) => e && e.new_string) : [];
    case 'NotebookEdit': return [input.new_source];
    case 'Bash': return [input.command];
    default: {
      const out = [];
      if (mcpKind(tool) === 'change') walk(input, (s) => { out.push(s); return s; });
      return out;
    }
  }
}

/**
 * The tools askFor may ask about or refuse, as the hook matcher both hooks use (the tab's and the program's entries).
 * Claude Code tests a matcher with more than letters, digits, _ and | in it as an unanchored expression (2.1.321), so it
 * is anchored: Write must not match TodoWrite, nor Bash BashOutput.
 */
const ASK_MATCHER = '^(?:Bash|Read|Write|Edit|MultiEdit|NotebookEdit|mcp__.*)$';

/**
 * Why a tool is refused for writing a placeholder, or null: the stand-in would go where the value it stands for was, in
 * a file or a command (`placeholderDeny`), or through an MCP change (`placeholderSendDeny`). No switch counts here:
 * aw-mcp-filter asks it of each call before sending it on (note 722). An MCP tool's input is read whatever it is.
 * @param {string} tool
 * @param {object} input  the tool's input
 * @returns {string|null}
 */
function placeholderRefusal(tool, input) {
  if (input === null || input === undefined) return null;
  if (!written(tool, input).some((s) => typeof s === 'string' && PLACEHOLDER_RE.test(s))) return null;
  return mcpKind(tool) === 'change' ? text.placeholderSendDeny({}) : text.placeholderDeny({});
}

/**
 * Whether a tool about to run asks the user first, or is refused: a write that holds a placeholder is refused (the agent
 * would overwrite the value it stands for), before anything asks. An MCP tool that changes something asks as `sendAsk`
 * says, with `send` set: its output is checked as any other's, where an allowed read's passes.
 * @param {string} tool
 * @param {object} input  the tool's input
 * @param {CheckConfig} cfg
 * @param {{ outside?: string|null|(() => string|null) }} [ctx]  where the session read someone else's text, if it did
 * @returns {null | { decision: 'ask'|'deny', reason: string, send?: true }}
 */
function askFor(tool, input, cfg, ctx) {
  if (!cfg || !cfg.enabled || !input || typeof input !== 'object') return null;
  const refused = placeholderRefusal(tool, input);
  if (refused) return { decision: 'deny', reason: refused };
  if (mcpKind(tool) === 'change') return sendAsk(tool, input, cfg, ctx);
  let reason = null;
  if (tool === 'Bash' && typeof input.command === 'string') reason = commandReason(input.command, cfg.commands);
  else if (tool === 'Read' && typeof input.file_path === 'string' && credentialFile(input.file_path)) reason = reasons.file(input.file_path);
  return reason ? { decision: 'ask', reason } : null;
}

// ---- after a tool runs

// A binary payload is neither checked, nor changed, nor counted toward MAX_CHECK_CHARS: the random-looking rule would
// hide it and break the image. It is a string under base64, blob or image_data (Read's image and PDF, a notebook
// cell's image); under data beside a binary type (a mimeType, mediaType, media_type or type such as image/png, or a type
// of image or audio: an MCP image); or under a key that is a binary type.
const PAYLOAD_KEYS = new Set(['base64', 'blob', 'image_data']), DATA_TYPE_KEYS = ['mimeType', 'mediaType', 'media_type', 'type'];
// type/subtype, a ;parameter aside. The subtype takes letters, digits, . + and - only, so a file name with _ in it
// (model/my_settings.py) is not taken for a type.
const MEDIA_TYPE = /^([a-z]+)\/([a-z0-9][a-z0-9.+-]*)\s*(?:;.*)?$/i;
const APPLICATION_TEXT = /^(?:json|xml|javascript|ecmascript|x-www-form-urlencoded|yaml|x-yaml|.+\+json|.+\+xml)$/i;

/** Whether `t` is a binary type: image/, audio/, video/, font/, model/, or application/ but for its text types. */
function binaryType(t) {
  const m = typeof t === 'string' ? MEDIA_TYPE.exec(t) : null;
  if (!m) return false;
  const type = m[1].toLowerCase();
  return ['image', 'audio', 'video', 'font', 'model'].includes(type) || (type === 'application' && !APPLICATION_TEXT.test(m[2]));
}

function binary(key, parent) {
  if (typeof key !== 'string') return false;
  if (PAYLOAD_KEYS.has(key)) return true;
  if (key === 'data') return DATA_TYPE_KEYS.some((k) => binaryType(parent[k])) || parent.type === 'image' || parent.type === 'audio';
  return binaryType(key);
}

/**
 * A copy of `value` with each string in it but binary payloads replaced by `visit(string, key)`: depth first, array items
 * by index and object values by key order; numbers, booleans and null stay. Keys are neither checked nor changed, so a
 * value held only in a key passes: Claude Code's own tools use fixed key names, and MCP output arrives as content blocks.
 * `visit(string, key, field)`: `field` is the nearest object key above the string (an array passes its own on), null at the top.
 */
function walk(value, visit, key, parent, field = null) {
  if (typeof value === 'string') return binary(key, parent) ? value : visit(value, key, field);
  if (Array.isArray(value)) return value.map((v, i) => walk(v, visit, i, value, field));
  if (!value || typeof value !== 'object') return value;
  const out = {};
  for (const k of Object.keys(value)) {
    const v = walk(value[k], visit, k, value, k);
    if (k === '__proto__') Object.defineProperty(out, k, { value: v, enumerable: true, writable: true, configurable: true });   // a key, not the prototype
    else out[k] = v;
  }
  return out;
}

/** findSecrets with the `ignore` expressions, less the values whose SHA-256 is `allowed` (each value hashed once). */
function checker(cfg) {
  const ignore = cfg && cfg.ignore, allowed = allowedTest(cfg);
  return (s) => { const found = findSecrets(s, { ignore }); return allowed ? found.filter((f) => !allowed(f.value)) : found; };
}

/**
 * The values in `s` the check finds: findSecrets with `ignore`, less those the user said are not secrets.
 * @param {string} s
 * @param {CheckConfig} cfg
 * @returns {Array<Found & { start: number, end: number }>}  in order of where they start
 */
function checkText(s, cfg) {
  return checker(cfg)(s);
}

/**
 * Each value once, in the order found. A value that both the random-looking rule and a named rule found counts as the
 * named rule's, so the output that holds it is withheld, not hidden.
 */
function distinct(found) {
  const byValue = new Map();
  for (const f of found) {
    const had = byValue.get(f.value);
    if (!had) byValue.set(f.value, { rule: f.rule, name: f.name, value: f.value });
    else if (had.rule === 'random' && f.rule !== 'random') Object.assign(had, { rule: f.rule, name: f.name });
  }
  return [...byValue.values()];
}

/** Stretches of a string, in order, merged where they overlap so no part of a value is left between them; each is named for its first. */
function merged(stretches) {
  stretches.sort((a, b) => a.start - b.start || b.end - a.end);
  const out = [];
  for (const g of stretches) {
    const last = out[out.length - 1];
    if (last && g.start < last.end) last.end = Math.max(last.end, g.end);
    else out.push({ start: g.start, end: g.end, name: g.name });
  }
  return out;
}

/** The stretches of `s` to replace: the spans the check found, and each place one of `values` appears (each looked for once, through `s`). */
function regions(s, spans, values) {
  const all = spans.slice();
  for (const v of values) {
    if (!v.value || v.value.length > s.length) continue;
    for (let i = s.indexOf(v.value); i !== -1; i = s.indexOf(v.value, i + v.value.length)) all.push({ start: i, end: i + v.value.length, name: v.name });
  }
  return merged(all);
}

function replaceRegions(s, regs, mark) {
  if (!regs.length) return s;
  const out = [];
  let pos = 0;
  for (const g of regs) { out.push(s.slice(pos, g.start), mark(g)); pos = g.end; }
  out.push(s.slice(pos));
  return out.join('');
}

/**
 * At most `limit` lines saying where values were, one per span (in order of start): up to 40 characters before it on
 * its line, each of `values` that reaches into them shown whole as its rule and length (never a part of it), then its
 * own rule and length. Every value is compared, but only with the stretch of `s` that could hold one reaching a line's
 * 40 characters.
 */
function whereLines(s, spans, values, limit) {
  const mark = (name, n) => `[${name}, ${n} characters]`;
  return spans.slice(0, limit).map((f) => {
    let from = Math.max(0, f.start - 40);
    for (let k = f.start - 1; k >= from; k--) if (s[k] === '\n' || s[k] === '\r') { from = k + 1; break; }
    const near = [];   // a value that reaches into [from, f.start) lies within [from - its length + 1, f.start + its length - 1)
    if (from < f.start) {
      for (const v of values) {
        const n = v.value.length;
        if (!n) continue;
        const lo = Math.max(0, from - n + 1), piece = s.slice(lo, f.start + n - 1);
        for (let i = piece.indexOf(v.value); i !== -1 && lo + i < f.start; i = piece.indexOf(v.value, i + 1)) near.push({ start: lo + i, end: lo + i + n, name: v.name });
      }
    }
    let line = '', pos = from;
    for (const g of merged(near)) { line += s.slice(pos, Math.max(pos, g.start)) + mark(g.name, g.end - g.start); pos = Math.max(pos, g.end); }
    return line + s.slice(pos, Math.max(pos, f.start)) + mark(f.name, f.end - f.start);
  });
}

/**
 * Where the values `found` in `s` were, for the user's note: a line per value, at most MAX_WHERE, then "…and <n> more".
 * @param {string} s
 * @param {Array<Found & { start: number, end: number }>} found  from checkText
 * @returns {string[]}
 */
function whereOf(s, found) {
  s = typeof s === 'string' ? s : '';
  const spans = (Array.isArray(found) ? found : []).filter((f) => f && Number.isInteger(f.start) && f.end > f.start).sort((a, b) => a.start - b.start);
  const lines = whereLines(s, spans, distinct(spans), MAX_WHERE);
  if (spans.length > MAX_WHERE) lines.push(`…and ${spans.length - MAX_WHERE} more`);
  return lines;
}

/**
 * A test of whether a string holds one of `values` that reads the string once, whatever the number of values and their
 * lengths (Aho-Corasick); building it reads each value once. The values make a tree, a node per character, and each
 * node links to the node of the longest proper suffix of its text that the tree holds: when the next character has no
 * branch, the reading goes on from there rather than from the start.
 */
function holdsAnyOf(values) {
  const size = values.reduce((n, v) => n + v.length, 1);
  // A node's first branch is its character `key` and node `kid` (0: none, as the root is no node's branch); others are in
  // `more`, by node. Most nodes have one branch, so this stays small. `fail`: the suffix's node. `ends`: a value ends
  // there, or at its suffix.
  const key = new Uint16Array(size), kid = new Int32Array(size), fail = new Int32Array(size), ends = new Uint8Array(size), more = new Map();
  const branch = (n, c) => (kid[n] && key[n] === c ? kid[n] : more.has(n) ? more.get(n).get(c) : undefined);
  let count = 1;
  for (const v of values) {
    let n = 0;
    for (let i = 0; i < v.length; i++) {
      const c = v.charCodeAt(i);
      let m = branch(n, c);
      if (m === undefined) {
        m = count++;
        if (!kid[n]) { key[n] = c; kid[n] = m; } else { if (!more.has(n)) more.set(n, new Map()); more.get(n).set(c, m); }
      }
      n = m;
    }
    if (v) ends[n] = 1;
  }
  const step = (n, c) => { for (;;) { const m = branch(n, c); if (m !== undefined) return m; if (!n) return 0; n = fail[n]; } };
  const order = [0];   // breadth first: a node's suffix is nearer the root, so it is linked first
  const link = (n, c, m) => { if (n) { fail[m] = step(fail[n], c); ends[m] |= ends[fail[m]]; } order.push(m); };
  for (let q = 0; q < order.length; q++) {
    const n = order[q];
    if (kid[n]) link(n, key[n], kid[n]);
    if (more.has(n)) for (const [c, m] of more.get(n)) link(n, c, m);
  }
  return (s) => { for (let i = 0, n = 0; i < s.length; i++) if (ends[n = step(n, s.charCodeAt(i))]) return true; return false; };
}

const HELD_NAME = 'Value hidden in a copy';

/** A test of whether the user's Not a secret hashes cover a value (each value hashed once); null with none. */
function allowedTest(cfg) {
  const allowed = cfg && Array.isArray(cfg.allowed) && cfg.allowed.length ? new Set(cfg.allowed) : null;
  if (!allowed) return null;
  const hashes = new Map();
  return (v) => { let h = hashes.get(v); if (h === undefined) hashes.set(v, (h = sha256Hex(v))); return allowed.has(h); };
}

/** A test of whether the user's exceptions cover a value: its SHA-256 is in `allowed`, or an `ignore` expression matches it in full. */
function heldExcused(cfg) {
  const allowed = allowedTest(cfg), ignored = ignoreTest(cfg && cfg.ignore);
  return (v) => (allowed ? allowed(v) : false) || ignored(v);
}

/**
 * The strings `checkOutput` checks, in walk order; null when the check is off, for a tool it skips, or past
 * MAX_CHECK_CHARS.
 * @returns {string[] | null}
 */
function outputStrings(tool, response, cfg) {
  if (!cfg || !cfg.enabled || SKIP_TOOLS.has(tool)) return null;
  const strings = [];
  let size = 0;
  walk(response, (s) => { strings.push(s); size += s.length; return s; });
  return size > MAX_CHECK_CHARS ? null : strings;
}

/**
 * What the agent may have of a tool's output. `none`: all of it (the check off, a tool it skips, or nothing found).
 * `withhold` (a named rule matched): none of it; the first string that held a value says so, every other string is
 * emptied but for the fields that name the output and hold no value. `hide` (random-looking strings only): each found
 * value is replaced by its placeholder where found, and the first MAX_ELSEWHERE wherever else they appear. Either way
 * the replacement keeps the tool's shape, or Claude Code would pass the original on. `unchecked`: too long to check.
 * Keys are neither checked nor changed (see `walk`); the response given is never changed.
 * @param {string} tool
 * @param {any} response  the tool's output, as Claude Code gives it to a hook
 * @param {CheckConfig} cfg
 * @param {Array<{ index: number, start: number, end: number }>} [held]  values a window holds, found as they are, by the string's index in `outputStrings`
 * @returns {{ kind: 'none' } | { kind: 'unchecked', why: 'size' } | { kind: 'withhold'|'hide', found: Found[], where: string[], output: any }}
 *   `found`: each value once, in the order found; `where`: the lines for the user's note; `output`: the replacement
 */
function checkOutput(tool, response, cfg, held = []) {
  if (!cfg || !cfg.enabled || SKIP_TOOLS.has(tool)) return { kind: 'none' };
  const strings = [];   // each string checked, in walk order: { s, key, spans }
  let size = 0;
  walk(response, (s, key) => { strings.push({ s, key }); size += s.length; return s; });
  if (size > MAX_CHECK_CHARS) return { kind: 'unchecked', why: 'size' };
  const check = checker(cfg);
  let count = 0;
  for (const x of strings) x.spans = check(x.s);
  // a value a window holds, found as it is: it replaces any find it overlaps, and the user's exceptions drop it
  const excused = heldExcused(cfg);
  for (const h of Array.isArray(held) ? held : []) {
    const x = h && Number.isInteger(h.index) ? strings[h.index] : undefined;
    if (!x || !Number.isInteger(h.start) || !Number.isInteger(h.end) || h.start < 0 || h.end <= h.start || h.end > x.s.length) continue;
    const value = x.s.slice(h.start, h.end);
    if (excused(value)) continue;
    x.spans = x.spans.filter((f) => f.end <= h.start || f.start >= h.end);
    x.spans.push({ rule: 'held', name: HELD_NAME, start: h.start, end: h.end, value });
    x.spans.sort((a, b) => a.start - b.start || b.end - a.end);
  }
  for (const x of strings) count += x.spans.length;
  if (!count) return { kind: 'none' };
  const found = distinct(strings.flatMap((x) => x.spans));
  const where = [];
  for (const x of strings) if (x.spans.length && where.length < MAX_WHERE) where.push(...whereLines(x.s, x.spans, found, MAX_WHERE - where.length));
  if (count > MAX_WHERE) where.push(`…and ${count - MAX_WHERE} more`);
  let i = 0;
  if (named(found)) {
    // a field that names the output, where the check found nothing, is kept unless it holds a value found elsewhere:
    // compared with every value that could fit in one, not only the first MAX_ELSEWHERE
    const naming = (x) => typeof x.key === 'string' && KEEP_KEYS.has(x.key) && !x.spans.length;
    const longest = strings.reduce((n, x) => (naming(x) ? Math.max(n, x.s.length) : n), 0);
    const holdsAny = holdsAnyOf(found.map((v) => v.value).filter((v) => v.length <= longest));
    const first = strings.findIndex((x) => x.spans.length), line = text.withheldLine({ found });
    const keep = (x) => naming(x) && !holdsAny(x.s);
    const output = walk(response, () => { const n = i++; return n === first ? line : keep(strings[n]) ? strings[n].s : ''; });
    return { kind: 'withhold', found, where, output };
  }
  const values = found.slice(0, MAX_ELSEWHERE);
  const output = walk(response, () => { const x = strings[i++]; return replaceRegions(x.s, regions(x.s, x.spans, values), (g) => HIDDEN + g.name + ']'); });
  return { kind: 'hide', found, where, output };
}

/**
 * `s` with each value the check finds shown as `[secret: <rule name>]`, where found and wherever else it appears;
 * unchanged when the check is off.
 * @param {string} s
 * @param {CheckConfig} cfg
 * @returns {string}
 */
function maskText(s, cfg) {
  if (typeof s !== 'string' || !cfg || !cfg.enabled) return s;
  const spans = checkText(s, cfg);
  return spans.length ? replaceRegions(s, regions(s, spans, distinct(spans).slice(0, MAX_ELSEWHERE)), (g) => '[secret: ' + g.name + ']') : s;
}

/** Whether any of `found` is a named rule's (all but "Random-looking string"): the output is withheld, not hidden. */
function named(found) {
  return (Array.isArray(found) ? found : []).some((f) => f.rule !== 'random');
}

/**
 * Each distinct value's SHA-256, with the rule that found it and its length (which name it in the list of values marked
 * Not a secret: never the value), to offer Not a secret; none past MAX_ALLOW (a hidden base64 blob isn't worth remembering).
 * @returns {Array<{ hash: string, rule: string, length: number }>}
 */
function allowMarks(found) {
  const rules = new Map();
  for (const f of Array.isArray(found) ? found : []) if (!rules.has(f.value)) rules.set(f.value, f.rule);
  return rules.size > MAX_ALLOW ? [] : [...rules].map(([v, rule]) => ({ hash: sha256Hex(v), rule, length: v.length }));
}

/**
 * Each distinct value with its rule, in the order found, for a tab's Show; none past MAX_ALLOW, as for the hashes. A tab
 * keeps these in memory only (note 720): never in a note, the history, a file or a log. Each is at most MAX_SHOW
 * characters, with `more` saying how many were left off, and a copy of its own: a value found is a slice of the output,
 * and a slice kept would keep the whole output alive.
 */
function foundValues(found) {
  const byValue = new Map();
  for (const f of Array.isArray(found) ? found : []) {
    if (!f || typeof f.value !== 'string' || !f.value || byValue.has(f.value)) continue;
    let cut = Math.min(f.value.length, MAX_SHOW);
    if (cut < f.value.length && /[\uD800-\uDBFF]/.test(f.value[cut - 1])) cut--;   // not half of a pair
    const value = Buffer.from(f.value.slice(0, cut), 'utf16le').toString('utf16le');   // copied out, character for character
    byValue.set(f.value, Object.assign({ rule: f.rule, name: f.name, value }, cut < f.value.length ? { more: f.value.length - cut } : {}));
  }
  return byValue.size > MAX_ALLOW ? [] : [...byValue.values()];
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
  ['url-password', 'a password in an address'], ['assignment', 'a secret assignment'], ['random', 'a random-looking string'], ['held', 'a value hidden in a copy'],
]);
const WHY = new Map([
  ['size', `it is over ${String(MAX_CHECK_CHARS).replace(/\B(?=(\d{3})+$)/g, ',')} characters`],
  ['error', 'the check failed'],
  ['time', 'Claude Code stopped waiting for it'],
]);
// why the agent may have seen a value the check would have kept back: its Claude Code is too old to take a replacement
// (the default), its version could not be read (no session file), or Claude Code stopped waiting for a tab's hook
const MAY_HAVE_SEEN = new Map([
  ['version', `this Claude Code is older than ${MIN_HIDE_VERSION}`],
  ['unknown', "the secret check could not read this Claude Code's version, so it did not replace the output"],
  ['time', 'Claude Code stopped waiting for the secret check'],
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
  mayHaveSeen: ({ found, tool, why } = {}) => `The agent may have seen ${phrases(found)}, in the output of ${tool}: ${MAY_HAVE_SEEN.get(why) || MAY_HAVE_SEEN.get('version')}. Treat it as exposed: rotate it.`,
  notReplaced: ({ found, tool } = {}) => `The agent has seen ${phrases(found)}, in the output of ${tool}: Claude Code did not take the secret check's replacement. Treat it as exposed: rotate it.`,
  unhidden: ({ found, tool } = {}) => `The output of ${tool} held ${phrases(found)} that the secret check could not hide; if it is a key, treat it as exposed.`,
  unchecked: ({ tool, why } = {}) => `The secret check could not check the output of ${tool}: ${WHY.get(why) || WHY.get('error')}.`,
  agentKept: ({ found } = {}) => `Agentic Works' secret check kept back ${phrases(found)} from this output. Do not try to read it another way; if you need it, ask the user.`,
  agentSeen: ({ found } = {}) => `This output held ${phrases(found)}, which the user will rotate. Do not repeat it, use it, or write it anywhere.`,
  withheldLine: ({ found } = {}) => `[Output withheld by Agentic Works' secret check: it held ${phrases(found)}.]`,
  record: ({ found, tool } = {}) => `For the record: the secret check stopped your last ${tool} call because its output held ${phrases(found)}; you were not given that output. Do not print secrets; if you need one, ask the user.`,
  placeholderDeny: () => `This would write a ${HIDDEN}…] placeholder, which stands for a value the secret check kept from you. Write around it: change only the lines you need, or ask the user.`,
  placeholderSendDeny: () => `This would send a ${HIDDEN}…] placeholder, which stands for a value the secret check kept from you, and an update would put it where the value was. Leave it out of what you send, or ask the user.`,
  // a tab's note (note 721): its look for the values the copies hid did not load (claudeAgent.js), and why
  lookMissing: ({ why } = {}) => `The secret check could not load its look for the values hidden in copies (${why || 'no reason given'}), so this tab's tool outputs are checked by its rules alone.`,
  // a tab's note (2026-12-03). Why?, opened under the note: each rule's name and description
  why: ({ rules } = {}) => {
    const HELD_WHY = `${HELD_NAME}: a value Agentic Works hid in a copy of an item open in a tab, found in this output as it is.`;
    const lines = (Array.isArray(rules) ? rules : []).map((id) => (id === 'held' ? HELD_WHY : (() => { const r = RULES.find((x) => x.id === id); return r && `${r.name}: ${r.description}`; })())).filter(Boolean);
    return lines.length ? lines.join('\n') : 'No rule is named for this note: the secret check could not look at that output.';
  },
  // Not a secret, on the note; `told`: the agent did not get the value, and the user's next message says so
  remembered: ({ count = 1, told } = {}) => `Remembered: ${count > 1 ? 'these values' : 'this value'} won't be kept from the agent again.` + (told ? ' The agent will be told with your next message.' : ''),
  // what the agent is told with the user's next message: the stopped call's own line, not sent yet, ends this way instead
  recordAllowed: ({ found, tool, count = 1 } = {}) => `For the record: the secret check stopped your last ${tool} call because its output held ${phrases(found)}; you were not given that output. The user has since said ${count > 1 ? 'those values are not secrets' : 'that value is not a secret'}: run the ${tool} call again if you still need its output.`,
  // ... or, that line already sent, a line of its own; and for a value hidden in an output the agent had
  allowedKept: ({ tool, count = 1 } = {}) => `For the record: the user has said the ${count > 1 ? 'values' : 'value'} the secret check kept from your ${tool} call ${count > 1 ? 'are not secrets' : 'is not a secret'}: run it again if you still need its output.`,
  allowedHidden: ({ tool, count = 1 } = {}) => `For the record: the user has said the ${count > 1 ? 'values' : 'value'} the secret check hid in the output of your ${tool} call ${count > 1 ? 'are not secrets' : 'is not a secret'}: run it again if you still need ${count > 1 ? 'them' : 'it'}.`,
  // a note's buttons with nothing left to act on: its values (Show), its hashes (Not a secret)
  gone: () => 'The secret check keeps the values it finds in memory only, and no longer has this one.',
  forgotten: () => 'The secret check no longer has what it needs to remember that value. Choose Not a secret on the next note that names it.',
};

module.exports = {
  askFor, placeholderRefusal, checkOutput, outputStrings, checkText, named, allowMarks, foundValues, maskText, whereOf, phrases, canHide,
  text, holdsAnyOf, mcpKind, outsideSource, mcpAnswer, walk, MCP_NAME, COPY_DIRS, COPY_FILES, ASK_MATCHER,
  MIN_HIDE_VERSION, MAX_CHECK_CHARS, MAX_WHERE, MAX_ALLOW, MAX_SHOW, SKIP_TOOLS, KEEP_KEYS, PLACEHOLDER_RE,
};
