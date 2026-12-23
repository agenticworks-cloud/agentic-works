'use strict';
// An MCP server's output as the texts the secret check hides the way aw-mcp-filter does (note 723): one unit, ids kept,
// the notice first. Pure functions; nothing here reads or writes a window. It runs beside the hook program too, so it
// requires only node's own modules and its sibling files.

const { walk, whereOf, PLACEHOLDER_RE, MCP_NAME } = require('./toolSecrets');
const { hideTexts } = require('./secretHide');
const { RULES, ignoreTest, sha256Hex } = require('./secretCheck');
const { answerNotice } = require('./mcpAnswers');

const MAX_ITEM = 200;   // characters of an item's name in the user's note
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&');

/**
 * The strings of an MCP output, binary payloads aside, and a way to put hidden ones back. `put` gives a deep copy with
 * `hidden[i]` in place of `texts[i]` and, for a string notice, the notice and a blank line at the start of the first
 * string whose own key is `text`, else of the first one `hidden` changed, else of the first (never a block's `type`
 * while another string will do). No block is added; `response` is never changed.
 * @param {*} response  the output: a string, a list of blocks, or an object
 * @returns {{ texts: string[], fields: Array<string|null>, put: (hidden: string[], notice: string|null) => * }}
 */
function answerParts(response) {
  const texts = [], fields = [], keys = [];
  walk(response, (s, key, field) => { texts.push(s); fields.push(field); keys.push(key); return s; });
  const put = (hidden, notice) => {
    let at = -1;
    if (typeof notice === 'string') {
      at = keys.indexOf('text');
      if (at < 0) at = texts.findIndex((s, i) => hidden[i] !== s);
      if (at < 0) at = keys.findIndex((k) => k !== 'type');
      if (at < 0 && texts.length) at = 0;
    }
    let i = 0;
    return walk(response, () => { const k = i++; return k === at ? notice + '\n\n' + hidden[k] : hidden[k]; });
  };
  return { texts, fields, put };
}

/**
 * The values the window found, as the texts they cover: each hit that fits (`index` naming a text, `start` and `end`
 * inside it, a rule) once per value, the first that fits winning; never the hit's own handle.
 * @param {string[]} texts
 * @param {Array<{ index: number, start: number, end: number, rule: string }>} hits
 * @param {((value: string) => string)|null} [handleOf]
 * @returns {Array<{ value: string, rule: string, handle: string|null }>}
 */
function knownOf(texts, hits, handleOf) {
  if (!Array.isArray(hits)) return [];
  const known = new Map();
  for (const h of hits) {
    if (!h || typeof h !== 'object' || !Number.isInteger(h.index) || !Number.isInteger(h.start) || !Number.isInteger(h.end)) continue;
    const text = texts[h.index];
    if (typeof text !== 'string' || h.start < 0 || h.start >= h.end || h.end > text.length) continue;
    if (typeof h.rule !== 'string' || !h.rule) continue;
    const value = text.slice(h.start, h.end);
    if (!known.has(value)) known.set(value, { value, rule: h.rule, handle: typeof handleOf === 'function' ? handleOf(value) : null });
  }
  return [...known.values()];
}

/**
 * The texts of one output hidden as one unit, ids kept, with no handles; the notice is the agent's, or null when
 * nothing was hidden.
 * @param {string[]} texts
 * @param {{ fields?: Array<string|null>, exceptions?: { ignore?: string[], allowed?: string[] }, hits?: Array<object> }} [opts]
 * @returns {{ texts: string[], held: Array<{ handle: null, value: string, rule: string }>, notice: string|null }}
 */
function hideHere(texts, { fields, exceptions, hits } = {}) {
  const out = hideTexts(texts, { exceptions, keepIds: true, fields, known: knownOf(texts, hits) });
  const held = out.held.map((x) => ({ handle: null, value: x.value, rule: x.rule }));
  return { texts: out.texts, held, notice: out.texts.some((t, i) => t !== texts[i]) ? answerNotice({ shim: null }) : null };
}

/**
 * Whether `hidden`, a window's reply to a hide of `texts`, still holds a value the look found there (a hit that fits,
 * knownOf's) that the exceptions don't cover, whole, as the hiding matches a value: no letter or digit right before or
 * after it, and not in a placeholder. Inside a longer word it doesn't count, as the hiding leaves it there. A window
 * whose hide ignores the look's finds (one from before they joined it) leaves them whole.
 * @param {string[]} texts
 * @param {string[]} hidden
 * @param {Array<object>} hits
 * @param {{ ignore?: string[], allowed?: string[] }} [exceptions]
 * @returns {boolean}
 */
function stillHolds(texts, hidden, hits, exceptions) {
  const ignored = ignoreTest(exceptions && exceptions.ignore), allowed = new Set((exceptions && exceptions.allowed) || []);
  const values = knownOf(texts, hits).map((x) => x.value).filter((v) => !ignored(v) && !(allowed.size && allowed.has(sha256Hex(v))));
  if (!values.length) return false;
  const whole = values.sort((a, b) => b.length - a.length).map(escapeRe).join('|');
  const re = new RegExp('(' + PLACEHOLDER_RE.source + ')|(?<![\\p{L}\\p{N}])(?:' + whole + ')(?![\\p{L}\\p{N}])', 'gu');
  return hidden.some((t) => { for (const m of String(t).matchAll(re)) if (m[1] === undefined) return true; return false; });
}

/** The values hidden, as the user's note names them: the rule's id in RULES (null for none), its name, the value. */
function foundOf(held) {
  return held.map((x) => {
    const r = RULES.find((y) => y.name === x.rule);
    return { rule: r ? r.id : null, name: x.rule, value: x.value };
  });
}

const PLACEHOLDERS = new RegExp(PLACEHOLDER_RE.source, 'g');
const placeholderCounts = (texts) => {
  const counts = new Map();
  for (const m of texts.join('\n').matchAll(PLACEHOLDERS)) {
    const rest = m[0].slice('[secret hidden: '.length);
    const r = RULES.find((y) => rest.startsWith(y.name) && /^[,\]\\]/.test(rest.slice(y.name.length)));
    if (r) counts.set(r.name, (counts.get(r.name) || 0) + 1);
  }
  return counts;
};

/**
 * The rules whose placeholders there are more of in `after` than in `before` (with a handle or without), in the order
 * first seen in `after`; texts that differ with no such rule are "a secret": one entry of nulls.
 * @param {string[]} before
 * @param {string[]} after
 * @returns {Array<{ rule: string|null, name: string|null }>}
 */
function hiddenRules(before, after) {
  const was = placeholderCounts(before), now = placeholderCounts(after);
  const more = [...now].filter(([name, n]) => n > (was.get(name) || 0)).map(([name]) => ({ rule: RULES.find((r) => r.name === name).id, name }));
  const differ = before.length !== after.length || before.some((t, i) => t !== after[i]);
  return more.length || !differ ? more : [{ rule: null, name: null }];
}

/** Where the held values were in `texts`, for the user's note: toolSecrets' whereOf over the texts joined by newlines. */
function answerWhere(texts, held) {
  const joined = texts.join('\n'), spans = [];
  for (const x of held) {
    if (!x.value) continue;
    for (let i = joined.indexOf(x.value); i !== -1; i = joined.indexOf(x.value, i + 1)) {
      spans.push({ value: x.value, name: x.rule, start: i, end: i + x.value.length });
    }
  }
  return whereOf(joined, spans);
}

/** What the user's note calls an output's tool: "<server>'s <tool>", a resource's uri, or the tool's name; 200 characters at most. */
function itemOf(tool, input) {
  const m = typeof tool === 'string' ? MCP_NAME.exec(tool) : null;
  const server = input && typeof input.server === 'string' && input.server ? input.server : null;
  let item = String(tool);
  if (m) item = `${m[1]}'s ${m[2]}`;
  else if (tool === 'ReadMcpResourceTool' && server && typeof input.uri === 'string') item = `${server}'s ${input.uri}`;
  else if (tool === 'ListMcpResourcesTool') item = server ? `${server}'s resources` : 'MCP resources';
  return item.slice(0, MAX_ITEM);
}

module.exports = { answerParts, knownOf, hideHere, stillHolds, foundOf, hiddenRules, answerWhere, itemOf };
