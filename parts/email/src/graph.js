'use strict';
// Microsoft Graph over fetch for Email: a token from the sign-in service on every request, one refresh and retry on a
// 401, a timeout on every request that takes in its wait for the token, and errors that say what happened (GraphError
// with the status and Retry-After, GraphTimeout, Offline; TokenTimeout and NotPosted when nothing was sent). Copied from
// the Teams part's graph.js, which no part may require, and cut to what Email calls.
const { createServerClock } = require('./serverClock');

const BASE = 'https://graph.microsoft.com/v1.0';

/** No answer because the network is gone. Told apart from Teams' own Offline by `name`, never by instanceof. */
class Offline extends Error { constructor() { super('Offline'); this.name = 'Offline'; } }
class GraphError extends Error {
  constructor(status, code, message, retryAfterMs) { super(message || `Graph error ${status}`); this.name = 'GraphError'; this.status = status; this.code = code || null; this.retryAfterMs = retryAfterMs; }
}
class GraphTimeout extends Error { constructor() { super('Microsoft did not answer in time'); this.name = 'GraphTimeout'; } }
/** The sign-in gave no token within the request's timeout: the request never left, and never will. */
class TokenTimeout extends Error { constructor() { super('The sign-in gave no token in time'); this.name = 'TokenTimeout'; } }
/** A POST's `beforePost` said no: it is no longer its try's to make, and it never left. */
class NotPosted extends Error { constructor() { super('Not posted: the attempt is no longer this try\'s'); this.name = 'NotPosted'; } }

const realTimers = { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id) };

/**
 * @param o.now    this computer's clock
 * @param o.clock  Microsoft's (serverClock.js), told the time by each answer's date
 */
function createGraph({ tokens, fetch, timeoutMs = 30000, timers = realTimers, now = Date.now, clock = createServerClock({ now }) }) {
  /** Every request asks for ids that survive a move between folders; `text` also asks for bodies as plain text. */
  const prefer = (text) => ['IdType="ImmutableId"'].concat(text ? ['outlook.body-content-type="text"'] : []).join(', ');

  /**
   * One request, with its wait for the token inside its timeout: a token that comes too late is TokenTimeout, and the
   * request then never leaves, even when the token comes after all. `beforePost()` runs with the token in hand, just
   * before the request leaves: false, and it never does (NotPosted).
   */
  async function once(method, url, body, token, text, beforePost, plain) {
    const ctl = new AbortController();
    let late = null;    // ends the wait for the token when the time is up
    let left = false;   // the request has left: from here a timeout is Microsoft not answering
    const timer = timers.set(() => { ctl.abort(); if (late) late(new TokenTimeout()); }, timeoutMs);
    try {
      const t = await Promise.race([Promise.resolve().then(token), new Promise((_, reject) => { late = reject; })]);
      late = null;
      if (ctl.signal.aborted) throw new TokenTimeout();
      if (beforePost && beforePost() === false) throw new NotPosted();
      const headers = { Authorization: `Bearer ${t}` };
      if (!plain) headers.Prefer = prefer(text);   // not on a binary fetch: IdType means nothing to $value
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      left = true;
      const askedAt = now();
      const res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctl.signal });
      // not a binary fetch's either: the bytes can come from another host, dated as its copy there was made
      if (!plain) clock.heard(res.headers.get('date'), askedAt);
      return res;
    } catch (e) {
      if (!left) throw e;   // the sign-in's own error, TokenTimeout or NotPosted: nothing was sent
      if (ctl.signal.aborted) throw new GraphTimeout();
      throw new Offline();
    } finally { timers.clear(timer); }
  }

  async function request(method, pathOrUrl, body, text, beforePost) {
    const url = /^https:\/\//.test(pathOrUrl) ? pathOrUrl : BASE + pathOrUrl;
    let res = await once(method, url, body, () => tokens.accessToken(), text, beforePost);
    if (res.status === 401) res = await once(method, url, body, () => tokens.refresh(), text, beforePost);
    if (res.status === 204 || res.status === 202) return null;
    let data = null;
    const raw = await res.text();
    if (raw) { try { data = JSON.parse(raw); } catch (_) { data = null; } }
    if (!res.ok) {
      const ra = res.headers.get('retry-after');
      const err = (data && data.error) || {};
      throw new GraphError(res.status, err.code, err.message, ra && !isNaN(Number(ra)) ? Number(ra) * 1000 : null);
    }
    return data;
  }

  /** Every page of a list, by @odata.nextLink. */
  async function getAll(path, { text } = {}) {
    const out = [];
    let next = path;
    while (next) {
      const page = await request('GET', next, undefined, text);
      out.push(...((page && page.value) || []));
      next = page && page['@odata.nextLink'];
    }
    return out;
  }

  /** A GET of binary content (a photo) as { buf, type }; more than `max` bytes is a GraphError. */
  async function bytes(path, { max = Infinity } = {}) {
    const url = /^https:\/\//.test(path) ? path : BASE + path;
    let res = await once('GET', url, undefined, () => tokens.accessToken(), false, undefined, true);
    if (res.status === 401) res = await once('GET', url, undefined, () => tokens.refresh(), false, undefined, true);
    if (!res.ok) throw new GraphError(res.status);
    const said = Number(res.headers.get('content-length'));
    if (said > max) throw new GraphError(413, 'TooBig', `Content is too large (${said} bytes)`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > max) throw new GraphError(413, 'TooBig', `Content is too large (${buf.length} bytes)`);
    return { buf, type: (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase() };
  }

  return {
    bytes,
    get: (p, { text } = {}) => request('GET', p, undefined, text),
    /** `beforePost()`: just before each POST leaves, the first and a 401's second (once above). */
    post: (p, body, { beforePost } = {}) => request('POST', p, body === undefined ? {} : body, undefined, beforePost),
    getAll,
  };
}

module.exports = { createGraph, GraphError, GraphTimeout, Offline, TokenTimeout, NotPosted, BASE };
