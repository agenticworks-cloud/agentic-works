'use strict';
// The texts in an MCP answer, the notice, and the answers aw-mcp-filter writes itself (note 722): the texts it hides,
// the answer it withholds when hiding fails, and the one it gives for a call it refuses. Pure functions on JSON-RPC
// messages; the relay sends the texts away to be hidden and puts them back.

const NOTICE_URI = 'agentic-works:notice';
const WITHHELD = "Agentic Works withheld this answer: it couldn't be checked for secrets.";

/**
 * The methods whose answers pass as they are: of an answer to one of these, only its error's strings are read. Not
 * resources/list or resources/templates/list: Claude Code hands the model each resource listed (Ruling 34).
 */
const PASS_METHODS = new Set(['initialize', 'ping', 'tools/list', 'prompts/list', 'completion/complete',
  'logging/setLevel', 'resources/subscribe', 'resources/unsubscribe']);

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/** Whether the string under `key` in `parent` is a binary payload: a blob, or the data of an image or audio block. */
const payload = (parent, key) =>
  key === 'blob' || (key === 'data' && (parent.type === 'image' || parent.type === 'audio'));

/** A block's text slots: a `text` block's `text`, a `resource` block's `resource.text`. */
function blockSlots(block, path, slots) {
  if (!isObj(block)) return;
  if (block.type === 'text' && typeof block.text === 'string') slots.push({ path: [...path, 'text'], field: null });
  else if (block.type === 'resource' && isObj(block.resource) && typeof block.resource.text === 'string') {
    slots.push({ path: [...path, 'resource', 'text'], field: null });
  }
}

/**
 * Each string in a value, in walk order; a string's field is the nearest object key above it. With `skipPayloads`, a
 * string that is a binary payload is left out.
 */
function walkStrings(value, path, field, slots, skipPayloads) {
  if (typeof value === 'string') slots.push({ path, field });
  else if (Array.isArray(value)) value.forEach((v, i) => walkStrings(v, [...path, i], field, slots, skipPayloads));
  else if (isObj(value)) {
    for (const k of Object.keys(value)) {
      if (skipPayloads && typeof value[k] === 'string' && payload(value, k)) continue;
      walkStrings(value[k], [...path, k], k, slots, skipPayloads);
    }
  }
}

/** Where an answer to `method` keeps its list, and the block a notice there is. */
function noticeBlock(method, text) {
  if (method === 'tools/call') return { key: 'content', block: { type: 'text', text } };
  if (method === 'resources/read') return { key: 'contents', block: { uri: NOTICE_URI, mimeType: 'text/plain', text } };
  if (method === 'prompts/get') return { key: 'messages', block: { role: 'user', content: { type: 'text', text } } };
  return null;
}

/**
 * The texts in an answer from the server, which are hidden, and a way to put the hidden texts back. They are every
 * string of its result, its binary payloads aside, and every string of its error; of an answer to a method on the pass
 * list, only its error's. A tools/call, resources/read or prompts/get answer's own texts come first, then the error's
 * message, then the rest in walk order, each under its nearest key. A result that is a string is one text.
 * @param {string|null} method  the method of the request this answers; null for an answer to nothing pending
 * @param {object} msg  the answer
 * @returns {{ texts: string[], fields: Array<string|null>, put: (hidden: string[], notice: string|null) => object }}
 *   `put` gives a deep copy with `hidden` in place of the texts (the same length and order) and the notice, when
 *   there is one, as the first block; `msg` is never changed
 */
function textsOf(method, msg) {
  const slots = [];
  const result = isObj(msg) ? msg.result : undefined;
  if (isObj(result)) {
    if (method === 'tools/call') {
      const content = Array.isArray(result.content) ? result.content : [];
      content.forEach((b, i) => { if (isObj(b) && b.type === 'text') blockSlots(b, ['result', 'content', i], slots); });
      content.forEach((b, i) => { if (isObj(b) && b.type === 'resource') blockSlots(b, ['result', 'content', i], slots); });
      walkStrings(result.structuredContent, ['result', 'structuredContent'], null, slots);
    } else if (method === 'resources/read') {
      const contents = Array.isArray(result.contents) ? result.contents : [];
      contents.forEach((c, i) => {
        if (isObj(c) && typeof c.text === 'string') slots.push({ path: ['result', 'contents', i, 'text'], field: null });
      });
    } else if (method === 'prompts/get') {
      const messages = Array.isArray(result.messages) ? result.messages : [];
      messages.forEach((m, i) => {
        if (!isObj(m)) return;
        const p = ['result', 'messages', i, 'content'];
        if (Array.isArray(m.content)) m.content.forEach((b, j) => blockSlots(b, [...p, j], slots));
        else blockSlots(m.content, p, slots);
      });
    }
  }
  if (isObj(msg) && isObj(msg.error) && typeof msg.error.message === 'string') {
    slots.push({ path: ['error', 'message'], field: null });
  }
  if (isObj(msg)) {
    const read = new Set(slots.map((s) => JSON.stringify(s.path))), rest = [];
    if (!PASS_METHODS.has(method)) walkStrings(msg.result, ['result'], 'result', rest, true);
    walkStrings(msg.error, ['error'], 'error', rest, false);   // an error has no binary payloads: all of it is read
    for (const s of rest) if (!read.has(JSON.stringify(s.path))) slots.push(s);
  }
  const at = (root, path) => path.reduce((o, k) => o[k], root);
  const put = (hidden, notice) => {
    const out = structuredClone(msg);
    slots.forEach((s, i) => { at(out, s.path.slice(0, -1))[s.path[s.path.length - 1]] = hidden[i]; });
    const n = typeof notice === 'string' ? noticeBlock(method, notice) : null;
    if (n && isObj(out.result)) {
      if (Array.isArray(out.result[n.key])) out.result[n.key].unshift(n.block);
      else out.result[n.key] = [n.block];
    }
    return out;
  };
  return { texts: slots.map((s) => at(msg, s.path)), fields: slots.map((s) => s.field), put };
}

/**
 * Every member name in an answer's result and its error, breadth first; the answer's own members are not among them.
 * A name reaches the model as a text does, but can't be hidden in place. Walked with no stack, so an answer nested as
 * deep as JSON.parse reads is walked to the end.
 * @param {object} msg  the answer
 * @returns {string[]}
 */
function namesOf(msg) {
  const names = [], todo = isObj(msg) ? [msg.result, msg.error] : [];
  for (let i = 0; i < todo.length; i++) {
    const v = todo[i];
    if (Array.isArray(v)) for (const x of v) todo.push(x);
    else if (isObj(v)) for (const k of Object.keys(v)) { names.push(k); todo.push(v[k]); }
  }
  return names;
}

/**
 * What an agent is told about the placeholders in an answer.
 * @param {{ shim: string|null }} opts  shim: the path of aw-secret, or null when no window could hold the values
 * @returns {string}
 */
function answerNotice({ shim } = {}) {
  const lines = [];
  if (shim) {
    const q = "'" + String(shim).replace(/'/g, "'\\''") + "'";
    lines.push('Values shown as [secret hidden: <rule>, handle <h>] were kept out of this answer by Agentic Works; the user can see them where they were sent.');
    lines.push('To use one, fetch it in the command itself: v="$(' + q + ' <h>)" || exit 1, then put "$v" where the value goes. A script can be given "$v" but cannot fetch a value itself. The user is asked first.');
  } else {
    lines.push("Values shown as [secret hidden: <rule>] were kept out of this answer by Agentic Works. No VS Code window could hold them, so they can't be used; with VS Code running, read the item again through this tool to get handles.");
  }
  lines.push('Do not read the item again through another tool to see a value.');
  return lines.join('\n');
}

/**
 * The answer written in place of one that could not be hidden: a tool result flagged as an error for `tools/call`,
 * a JSON-RPC error for every other method.
 * @param {string|null} method
 * @param {string|number|null} id  the request's id
 * @returns {object}
 */
function withheldAnswer(method, id) {
  if (method === 'tools/call') return refusedCall(id, WITHHELD);
  return { jsonrpc: '2.0', id, error: { code: -32603, message: WITHHELD } };
}

/**
 * The answer to a call the filter does not send on.
 * @param {string|number|null} id  the request's id
 * @param {string} reason  what the agent is told
 * @returns {object}
 */
function refusedCall(id, reason) {
  return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: reason }], isError: true } };
}

module.exports = { textsOf, namesOf, answerNotice, withheldAnswer, refusedCall, WITHHELD, NOTICE_URI, PASS_METHODS };
