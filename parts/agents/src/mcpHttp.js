'use strict';
// An MCP client over HTTP, for a company's docs and skills server (note 823): the calls of the bridge Codex tabs are
// given (companyServer.js), and the look at the server's tools that the window saves for it (the root's src/tools.js).
// It shakes hands once, sends along the session it is given, opens a new one when that is gone or when the headers have
// changed (a new sign-in), and ends it when it is done (close). It follows no redirect: a server whose sign-in has run
// out may send one to a sign-in page. No error holds a header's value.

const { splitLines } = require('./splitLines');

const PROTOCOL_VERSION = '2025-06-18';
const MAX_ANSWER = 20 * 1024 * 1024;
const MAX_WORDS = 500;             // of the server's own words, in an error
const MAX_REPLIES = 100;           // to the server's own requests, in one answer
const CLOSE_MS = 1000;             // for the end of a session
const NO_ANSWER = 'it sent no answer that could be read';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Why a request had no result. `kind`: signIn (the sign-in was refused, or a sign-in page came in place of an answer),
 * unreachable (no connection, or no answer in time), server (the server's own error, in its words), stopped (by the
 * caller's signal).
 */
class McpHttpError extends Error {
  constructor(kind, message) { super(message); this.name = 'McpHttpError'; this.kind = kind; }
}

const typeOf = (res) => String(res.headers.get('content-type') || '').toLowerCase();
const isPage = (res) => /^(text\/html|application\/xhtml)/.test(typeOf(res));
/** Whether a response sends one elsewhere: a 3xx, or a fetch's word for one it hides. */
const isRedirect = (res) => res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400);
/** A response that isn't read to its end: its connection is let go. */
function drop(res) { try { if (res.body) res.body.cancel().catch(() => {}); } catch { /* read already */ } }

/** A text without the headers' values, nor a word of one: what an error may say. */
function noSecrets(text, headers) {
  const values = Object.values(headers || {}).map(String);
  const secret = [...values, ...values.flatMap((v) => v.split(/\s+/))].filter((v) => v.length >= 8).sort((a, b) => b.length - a.length);
  return secret.reduce((t, v) => t.split(v).join('\u2026'), String(text));
}

/** A response's body, up to `max` bytes; past that, null, and the rest is not read. */
async function readBody(res, max) {
  const chunks = [];
  let size = 0;
  if (res.body) for await (const c of res.body) { size += c.length; if (size > max) return null; chunks.push(Buffer.from(c)); }
  return Buffer.concat(chunks);
}

/** The start of a body in words: a JSON error's own message, else its text; '' for a web page or none. */
async function wordsOf(res) {
  if (isPage(res)) { drop(res); return ''; }
  const chunks = [];
  let size = 0;
  if (res.body) for await (const c of res.body) { chunks.push(Buffer.from(c)); size += c.length; if (size > 65536) break; }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  let j; try { j = JSON.parse(text); } catch { return text; }
  const said = isObj(j) ? [isObj(j.error) && j.error.message, j.message, j.error].find((x) => typeof x === 'string' && x.trim()) : '';
  return said || text;
}

/** An event stream's messages: the data of each event, JSON, so a space before it does no harm. */
async function* events(res, max) {
  const lines = splitLines();
  let data = [], size = 0;
  for await (const c of res.body || []) {
    size += c.length;
    if (size > max) return;
    for (const line of lines.push(Buffer.from(c))) {
      if (line === '') { if (data.length) yield data.join('\n'); data = []; } else if (line.startsWith('data:')) data.push(line.slice(5));
    }
  }
}

/** The JSON-RPC message in a text; {} for none. */
function messageIn(text) { try { const j = JSON.parse(text); return isObj(j) ? j : {}; } catch { return {}; } }

class McpHttp {
  /**
   * @param {{ url: string, headers: () => object, fetch?: typeof fetch, connectMs?: number, callMs?: number }} opts
   *   headers: read before each request, the sign-in's among them; connectMs: what the handshake may take; callMs: what
   *   any other request may take, its answer read
   */
  constructor({ url, headers, fetch = globalThis.fetch, connectMs = 10000, callMs = 295000 }) {
    this.url = url;
    this.headers = headers;
    this.fetch = fetch;
    this.connectMs = connectMs;
    this.callMs = callMs;
    this.ids = 0;
    this.current = null;   // { key, ready }: the session in use, or being opened, and the headers it goes with
    this.session = null;   // the last one the server gave, to end it
    this.opened = null;    // what the server last said of itself: the answer to initialize
  }

  /** A request's result. The session is opened first, and once more when it turns out to be gone. */
  async request(method, params, { signal } = {}) {
    for (let last = false; ; last = true) {
      const session = await this._session();
      try {
        return (await this._send({ jsonrpc: '2.0', id: ++this.ids, method, ...(params === undefined ? {} : { params }) }, { session, ms: this.callMs, signal })).result;
      } catch (e) {
        if (!e.gone) throw e;
        this.current = null;
        if (last) throw e;
      }
    }
  }

  /** The session for the headers as they are now: the one in use, one being opened, or a new one. */
  _session() {
    const headers = this.headers(), key = JSON.stringify(headers);
    if (this.current && this.current.key === key) return this.current.ready;
    const ready = this._open(headers);
    this.current = { key, ready };
    ready.catch(() => { this.current = null; });
    return ready;
  }

  async _open(headers) {
    const ms = this.connectMs, timer = AbortSignal.timeout(ms), first = { headers, id: '', version: '' };
    const { result: r, sessionId } = await this._send({ jsonrpc: '2.0', id: ++this.ids, method: 'initialize',
      params: { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: 'agentic-works', version: '1' } } }, { session: first, ms, timer });
    const session = this.session = { headers, id: sessionId || '', version: typeof r.protocolVersion === 'string' ? r.protocolVersion : PROTOCOL_VERSION };
    await this._send({ jsonrpc: '2.0', method: 'notifications/initialized' }, { session, ms, timer });
    this.opened = r;
    return session;
  }

  /**
   * Done with the server: it is told so if it gave a session, which it may keep until then. Takes a second at most, and
   * never rejects.
   */
  async close() {
    const s = this.session;
    this.session = this.current = null;
    if (!s || !s.id) return;
    const headers = { ...s.headers, 'Mcp-Session-Id': s.id, 'MCP-Protocol-Version': s.version };
    await this.fetch(this.url, { method: 'DELETE', redirect: 'manual', headers, signal: AbortSignal.timeout(CLOSE_MS) }).then(drop, () => {});
  }

  /** One message sent, and its answer read: { result, sessionId }, no result for a message that has no id. */
  async _send(message, { session, ms, timer = AbortSignal.timeout(ms), signal }) {
    const both = signal ? AbortSignal.any([timer, signal]) : timer;
    const said = (text) => noSecrets(text, session.headers).slice(0, MAX_WORDS);
    try {
      const res = await this.fetch(this.url, { method: 'POST', redirect: 'manual', signal: both, body: JSON.stringify(message),
        headers: { ...session.headers, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
          ...(session.id ? { 'Mcp-Session-Id': session.id } : {}), ...(session.version ? { 'MCP-Protocol-Version': session.version } : {}) } });
      const ok = res.status >= 200 && res.status < 300;
      if (res.status === 401 || res.status === 403) { drop(res); throw new McpHttpError('signIn', String(res.status)); }
      if (isRedirect(res)) { drop(res); throw new McpHttpError('signIn', `${res.status || 'a redirect'}, a way to another page`); }
      if (ok && isPage(res)) { drop(res); throw new McpHttpError('signIn', 'a web page in place of an answer'); }
      if (message.id === undefined || message.method === undefined) { drop(res); return {}; }
      if (!ok) {
        const e = new McpHttpError('server', (await wordsOf(res)) || `HTTP ${res.status}`);
        e.gone = !!session.id && (res.status === 404 || (res.status === 400 && /session/i.test(e.message)));   // 404 is the standard's
        throw e;
      }
      const answer = await this._answer(res, message.id, session);
      if (!answer) throw new McpHttpError('server', NO_ANSWER);
      if (isObj(answer.error)) throw new McpHttpError('server', String(answer.error.message || 'an error it says nothing about'));
      return { result: answer.result, sessionId: res.headers.get('mcp-session-id') };
    } catch (e) {
      if (e instanceof McpHttpError) { e.message = said(e.message); throw e; }
      if (signal && signal.aborted) throw new McpHttpError('stopped', 'stopped');
      if (timer.aborted) throw new McpHttpError('unreachable', `no answer in ${ms / 1000} s`);
      const cause = e && e.cause && (e.cause.message || e.cause.code);
      throw new McpHttpError('unreachable', said(cause || (e && e.message) || String(e)));
    }
  }

  /** The answer to `id` in a response, JSON or an event stream; null when it isn't there. */
  async _answer(res, id, session) {
    const isIt = (m) => m.id === id && (isObj(m.result) || isObj(m.error));
    if (!typeOf(res).includes('text/event-stream')) {
      const m = messageIn(String(await readBody(res, MAX_ANSWER)));
      return isIt(m) ? m : null;
    }
    let replies = 0;
    for await (const text of events(res, MAX_ANSWER)) {
      const m = messageIn(text);
      if (isIt(m)) return m;
      if (m.method !== undefined && m.id !== undefined && replies++ < MAX_REPLIES) this._reply(m, session);
    }
    return null;
  }

  /** The server's own request, answered: a ping is, and anything else is said not to be there. Its outcome is nobody's. */
  _reply(m, session) {
    const answer = m.method === 'ping' ? { result: {} } : { error: { code: -32601, message: 'no such method' } };
    this._send({ jsonrpc: '2.0', id: m.id, ...answer }, { session, ms: this.connectMs }).catch(() => {});
  }
}

module.exports = { McpHttp, McpHttpError, PROTOCOL_VERSION, readBody, wordsOf, isPage, isRedirect, drop, noSecrets };
