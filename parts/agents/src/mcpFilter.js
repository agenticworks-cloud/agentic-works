'use strict';
// aw-mcp-filter's relay (note 124), between an MCP client and the server the filter starts. It passes JSON lines both
// ways as they are, but an answer from the server has its texts hidden before the client reads it, or is withheld when
// that fails or a member name in it holds a secret, and a call from the client that would write a placeholder is
// refused here, never sent on. What the server sends that isn't JSON-RPC is dropped, and an answer goes with JSON-RPC's
// members alone. Answers are hidden one at a time, and what goes to the client keeps the order it came in. The hiding
// is windowHider's: a window's, else the filter's own. No I/O: the program, bin/aw-mcp-filter.js, gives it the two
// sides, the windows' sockets and the log.

const path = require('path');
const { StringDecoder } = require('string_decoder');
const { textsOf, namesOf, withheldAnswer, refusedCall, answerNotice, PASS_METHODS } = require('./mcpAnswers');
const { placeholderRefusal } = require('./toolSecrets');
const { hideTexts } = require('./secretHide');
const { findSecrets } = require('./secretCheck');
const { MAX_HIDE_CHARS } = require('./secretServer');

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/** Whether `a` is `n` strings (a hole is none). */
const strings = (a, n) => Array.isArray(a) && a.length === n && Array.from(a).every((t) => typeof t === 'string');
const reasonOf = (e) => (e && e.message) || String(e);
/** Whether a text holds a named find: any rule's but the random-looking one's, which an id's value can be. */
const namedFind = (text) => findSecrets(text).some((f) => f.rule !== 'random');
// what becomes of a message from the server: passed as it came, or dropped; else { out }, the JSON written in its place
const KEEP = { keep: true }, DROP = { drop: true };

/**
 * An answer with only the members JSON-RPC gives one: jsonrpc "2.0", its id (null when it has none), its result and its
 * error. `same`: it came with no other member, and with that jsonrpc and an id.
 */
function answerOnly(msg) {
  const only = { jsonrpc: '2.0', id: msg.id === undefined ? null : msg.id };
  if ('result' in msg) only.result = msg.result;
  if ('error' in msg) only.error = msg.error;
  const same = msg.jsonrpc === '2.0' && msg.id !== undefined
    && Object.keys(msg).every((k) => k === 'jsonrpc' || k === 'id' || k === 'result' || k === 'error');
  return { only, same };
}

/**
 * Lines from a stream's chunks. A chunk is decoded as UTF-8, a character split between two chunks coming out whole, and
 * only its own text is looked through for line ends, so a long line in many chunks costs no more than its length. One
 * \r before a \n is dropped.
 * @returns {{ push: (chunk: Buffer|string) => string[], end: () => string|null }}  push: the lines the chunk ends;
 *   end: the line left when the stream ends, or null for none
 */
function splitLines() {
  const decoder = new StringDecoder('utf8');
  let head = [];   // the pieces of a line begun and not yet ended
  return {
    push(chunk) {
      const text = decoder.write(chunk), lines = [];
      let from = 0;
      for (let nl = text.indexOf('\n'); nl !== -1; nl = text.indexOf('\n', from)) {
        head.push(text.slice(from, nl));
        const line = head.join('');
        head = [];
        lines.push(line.endsWith('\r') ? line.slice(0, -1) : line);
        from = nl + 1;
      }
      if (from < text.length) head.push(text.slice(from));
      return lines;
    },
    end() {
      head.push(decoder.end());
      const line = head.join('');
      head = [];
      return line === '' ? null : line;
    },
  };
}

/**
 * The relay. What the client sends goes on as it is, but a tools/call that would write a placeholder, which is refused:
 * answered here, or dropped and logged when it has no id to answer. What the server sends goes to the client in the
 * order it came. An answer is whatever carries a result or an error, and has its texts hidden (mcpAnswers' textsOf
 * says which: an answer to a method on its pass list has its error's alone), or is withheld when a member name in its
 * result or error holds a named find (Ruling 34). It goes with only jsonrpc "2.0", id, result and error: as it came
 * when it had no other member and nothing in it changed, else written anew, or withheld when it can't be. One to no
 * request the client is waiting on is dropped and logged, but for an error with no id or a null one, which goes on
 * with id null. A request or a notification goes as it is. Anything else, and a line that isn't JSON, is dropped and
 * logged. A batch is taken element by element. Blank lines are skipped.
 * @param {{ name: string, toServer: (text: string) => void, toClient: (text: string) => (Promise<any>|void),
 *   hide: (texts: string[], opts: { fields: Array<string|null>, where: { item: string } }) =>
 *     Promise<{ texts: string[], notice: string|null }>, log: (line: string) => void }} opts
 *   name: the server's name in the client's config; toServer, toClient: a line each, without its newline, and the
 *   next waits for the promise toClient gives, if it gives one; hide: an answer's texts hidden, and the notice, or null
 *   when nothing was, asked one answer at a time, each once the one before has settled (what comes after an answer
 *   waits for it); log: a line for stderr
 * @returns {{ fromClient: (line: string) => void, fromServer: (line: string) => void, drain: () => Promise<void> }}
 *   drain: settles once all that has come in so far is written
 */
function createRelay({ name, toServer, toClient, hide, log }) {
  const pending = new Map();   // the client's requests not answered yet: JSON.stringify(id) -> { method, item }
  let tail = Promise.resolve();     // the last write to the client; it never rejects
  let hiding = Promise.resolve();   // the last hide asked for, settled either way; the next starts after it

  /**
   * Writes `ready`, a line or a promise of one (null: none), once every line before it is written. One that rejects is
   * logged and dropped; it is handled from the start, so it can't end the filter while a line before it is awaited.
   */
  function write(ready) {
    Promise.resolve(ready).catch(() => {});
    tail = tail.then(() => ready).then((line) => (line === null ? undefined : toClient(line)))
      .catch((e) => log(`aw-mcp-filter: ${name}: a message couldn't be written to the client (${reasonOf(e)})`));
  }

  /** Asks hide once the hide asked before has settled, so an answer's values are held before the next is hidden. */
  function hideInTurn(texts, opts) {
    const asked = hiding.then(() => hide(texts, opts));
    hiding = asked.then(() => {}, () => {});
    return asked;
  }

  /** Where an answer to a request came from, as the window's ask names it: ms365's list-chat-messages. */
  function itemOf(method, params) {
    const what = method === 'resources/read' ? params.uri : method === 'tools/call' || method === 'prompts/get' ? params.name : undefined;
    return typeof what === 'string' ? `${name}'s ${what}` : name;
  }

  /**
   * Whether a message from the client is a call refused here: answered, or dropped when it has no id to answer. A
   * request that goes on is pending.
   */
  function refused(msg) {
    if (!isObj(msg) || typeof msg.method !== 'string') return false;
    const params = isObj(msg.params) ? msg.params : {};
    const noId = msg.id === undefined || msg.id === null;
    if (msg.method === 'tools/call') {
      const why = placeholderRefusal(`mcp__${name}__${params.name}`, params.arguments);
      if (why && noId) log(`aw-mcp-filter: ${name}: a call with no id that would write a placeholder was dropped`);
      else if (why) write(JSON.stringify(refusedCall(msg.id, why)));
      if (why) return true;
    }
    if (noId) return false;
    // under an id already pending, one entry stays: the one that hides more, a method off the pass list over one on it
    const key = JSON.stringify(msg.id), had = pending.get(key);
    if (!had || (PASS_METHODS.has(had.method) && !PASS_METHODS.has(msg.method))) {
      pending.set(key, { method: msg.method, item: itemOf(msg.method, params) });
    }
    return false;
  }

  /** The answer written in place of one that can't go; the log says why. */
  function withheld(method, id, why) {
    log(`aw-mcp-filter: ${name}: an answer was withheld: ${why}`);
    return { out: JSON.stringify(withheldAnswer(method, id)) };
  }
  const unchecked = (reason) => `it couldn't be checked for secrets (${reason})`;

  /**
   * An answer with only JSON-RPC's members and its texts hidden: KEEP when it came that way and hiding changed nothing,
   * else { out }, its JSON. Withheld when hiding fails or the JSON can't be made (an answer nested too deep), and when a
   * member name in it holds a named find, as a name can't be hidden in place (a name that is only random-looking
   * passes, as an id does).
   */
  async function hidden(method, item, msg) {
    const { only, same } = answerOnly(msg);
    try {
      if ([...new Set(namesOf(only))].some(namedFind)) return withheld(method, only.id, 'a member name in it holds a secret');
      const { texts, fields, put } = textsOf(method, only);
      const asItIs = () => (same ? KEEP : { out: JSON.stringify(only) });
      if (!texts.length) return asItIs();
      const got = await hideInTurn(texts, { fields, where: { item } });
      if (!got || !strings(got.texts, texts.length)) return withheld(method, only.id, unchecked('a reply of the wrong shape'));
      if (got.notice === null && got.texts.every((t, i) => t === texts[i])) return asItIs();
      return { out: JSON.stringify(put(got.texts, got.notice)) };
    } catch (e) {
      return withheld(method, only.id, unchecked(reasonOf(e)));
    }
  }

  /** Drops a message from the server that is no request, notification or answer. The log has none of its content. */
  function notRpc() {
    log(`aw-mcp-filter: ${name}: a message that isn't JSON-RPC was dropped`);
    return DROP;
  }

  /**
   * What becomes of one message from the server, as a promise that never rejects. Whatever carries a result or an error
   * is an answer, a method beside them or not: its request is looked up, and no longer pending, as it comes. One to no
   * pending request is dropped, but for an error with no id or a null one. Else an object with a string method, a
   * request or a notification, passes; anything else is dropped.
   */
  function fromServerOne(msg) {
    if (!isObj(msg) || !('result' in msg || 'error' in msg)) {
      return Promise.resolve(isObj(msg) && typeof msg.method === 'string' ? KEEP : notRpc());
    }
    const key = JSON.stringify(msg.id), entry = pending.get(key);
    pending.delete(key);
    if (entry) return hidden(entry.method, entry.item, msg);
    // an error with no id, or a null one, answers a request the server couldn't read: it goes on, with id null
    if (!('result' in msg) && (msg.id === undefined || msg.id === null)) return hidden(null, name, msg);
    log(`aw-mcp-filter: ${name}: an answer to no pending request was dropped`);
    return Promise.resolve(DROP);
  }

  /** The log's line for a server line that isn't JSON: the line hidden by the rules alone, or none of it. */
  function notJson(line) {
    const dropped = `aw-mcp-filter: ${name}: a line that isn't JSON was dropped`;
    try { return `${dropped}: ${hideTexts([line]).texts[0]}`; } catch (_) { return dropped; }
  }

  return {
    fromClient(line) {
      if (!line.trim()) return;
      let msg;
      try { msg = JSON.parse(line); } catch (_) { toServer(line); return; }
      if (!Array.isArray(msg)) { if (!refused(msg)) toServer(line); return; }
      const rest = msg.filter((m) => !refused(m));
      if (rest.length === msg.length) toServer(line);
      else if (rest.length) toServer(JSON.stringify(rest));
    },
    fromServer(line) {
      if (!line.trim()) return;
      let msg;
      try { msg = JSON.parse(line); } catch (_) { log(notJson(line)); return; }
      if (!Array.isArray(msg)) {
        write(fromServerOne(msg).then((r) => (r === KEEP ? line : r === DROP ? null : r.out)));
        return;
      }
      if (!msg.length) { notRpc(); return; }
      // an element passed as it came is written anew here: one that can't be (nested too deep) drops the batch's line
      write(Promise.all(msg.map((m) => fromServerOne(m))).then((rs) => {
        if (rs.every((r) => r === KEEP)) return line;
        const out = [];
        rs.forEach((r, i) => { if (r !== DROP) out.push(r === KEEP ? JSON.stringify(msg[i]) : r.out); });
        return out.length ? `[${out.join(',')}]` : null;
      }));
    },
    drain() { return tail.then(() => {}); },
  };
}

/** What `ask` gives, or null when it throws, rejects, or hasn't settled within `ms`. */
function within(ms, ask) {
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(resolve, ms, null); });
  const asked = new Promise((resolve) => resolve(ask())).catch(() => null);
  return Promise.race([asked, late]).finally(() => clearTimeout(timer));
}

/**
 * The relay's hide: an answer's texts sent to a window's `hide` request, with the filter as their holder. The window
 * named by AW_SECRET_WINDOW is asked first, when its socket is listed, then the others listed, one at a time, until one
 * gives a reply that is one: as many strings as were sent, and a notice that is a string or null. Anything else counts
 * as none: {} from a window from before the request, a refusal, nothing, a rejection, a throw. All of them have
 * `timeoutMs` from the start, each request what is left of it. With no reply that is one, no holder, or texts over
 * the window's limit (asking no window then), the filter hides them itself, by the rules alone: no handles, nothing
 * held, and the notice saying the values can't be used. That hiding failing rejects, and the relay withholds. Each
 * request names the server, the Claude Code session that started the filter (CLAUDE_CODE_SESSION_ID, null when there
 * is none), and the Claude Code that started it, as its parent and as the tab's id it gave the filter: the window
 * keeps them with the holder, and the check asks it whether a filter that the asking Claude Code started stands in
 * front of a session's server (note 124, Ruling 41's fix).
 * @param {{ env: object, holder: { pid: number, start: string }|null, parent: { pid: number, start: string,
 *   ppid: number }|null, tab: string|null, name: string, request: Function, listSockets: Function,
 *   socketDir: Function, timeoutMs?: number }} opts  holder: the filter's own process, or null when it couldn't be
 *   read; parent: the filter's parent, the Claude Code that started it (its pid, its start and its own parent's pid),
 *   or null when it couldn't be read; tab: the id a Claude tab gave its Claude Code (AW_SECRET_TAB), or null; both
 *   sent as given; name: the server's (--name); request, listSockets and socketDir as secretWindows' are
 * @returns {(texts: string[], opts: { fields: Array<string|null>, where: { item: string } }) =>
 *   Promise<{ texts: string[], notice: string|null }>}
 */
function windowHider({ env, holder, parent, tab, name, request, listSockets, socketDir, timeoutMs = 5000 }) {
  const session = typeof env.CLAUDE_CODE_SESSION_ID === 'string' && env.CLAUDE_CODE_SESSION_ID ? env.CLAUDE_CODE_SESSION_ID : null;
  /** The windows' sockets, in the order they are asked. */
  function windows() {
    const dir = socketDir({ env });
    const listed = listSockets(dir);
    const named = path.join(dir, `window-${env.AW_SECRET_WINDOW}.sock`);
    return listed.includes(named) ? [named, ...listed.filter((s) => s !== named)] : listed;
  }
  /** The first reply that is one, or null. */
  async function fromWindows(texts, fields, where) {
    const deadline = Date.now() + timeoutMs;
    for (const sock of windows()) {
      const left = deadline - Date.now();
      if (left <= 0) break;
      const r = await within(left, () => request(sock, { op: 'hide', texts, fields, holder, where, name, session, parent, tab }, { timeoutMs: left }));
      if (isObj(r) && strings(r.texts, texts.length) && (r.notice === null || typeof r.notice === 'string')) {
        return { texts: r.texts, notice: r.notice };
      }
    }
    return null;
  }
  return async (texts, { fields, where } = {}) => {
    const size = texts.reduce((n, t) => n + t.length, 0);
    const got = holder && size <= MAX_HIDE_CHARS ? await fromWindows(texts, fields, where).catch(() => null) : null;
    if (got) return got;
    const out = hideTexts(texts, { keepIds: true, fields });
    return { texts: out.texts, notice: out.held.length ? answerNotice({ shim: null }) : null };
  };
}

module.exports = { splitLines, createRelay, windowHider };
