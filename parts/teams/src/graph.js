'use strict';
// Microsoft Graph over fetch: a token from the Auth (auth.js) on every request, one refresh and retry on a 401, a timeout on every
// request, and errors that say what happened (GraphError with the status and Retry-After, GraphTimeout, Offline).
const { Readable } = require('stream');
const { Offline } = require('./tokenStore');

const BASE = 'https://graph.microsoft.com/v1.0';
const SLOW_LINE = 50;   // characters a millisecond: the time a body is given to go out, besides timeoutMs, for the 4 MB a message with images can be

class GraphError extends Error {
  constructor(status, code, message, retryAfterMs) { super(message || `Graph error ${status}`); this.name = 'GraphError'; this.status = status; this.code = code || null; this.retryAfterMs = retryAfterMs; }
}
class GraphTimeout extends Error { constructor() { super('Teams did not answer in time'); this.name = 'GraphTimeout'; } }
/** An image or file larger than the caller would take; `size` in bytes. */
class TooBig extends Error { constructor(size) { super(`${size} bytes is too big`); this.name = 'TooBig'; this.size = size; } }

function createGraph({ tokens, fetch, timeoutMs = 30000 }) {
  /** `token` null: none is sent. `redirect` 'manual': a redirect comes back as it is, for bytes to follow. */
  async function once(method, url, body, token, redirect) {
    const sent = body === undefined ? undefined : JSON.stringify(body);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs + (sent ? sent.length / SLOW_LINE : 0));
    const headers = token == null ? {} : { Authorization: `Bearer ${token}` };
    if (sent !== undefined) headers['Content-Type'] = 'application/json';
    try {
      return await fetch(url, Object.assign({ method, headers, body: sent, signal: ctl.signal }, redirect ? { redirect } : {}));
    } catch (e) {
      if (ctl.signal.aborted) throw new GraphTimeout();
      throw new Offline();
    } finally { clearTimeout(timer); }
  }

  async function request(method, pathOrUrl, body) {
    const url = /^https:\/\//.test(pathOrUrl) ? pathOrUrl : BASE + pathOrUrl;
    let res = await once(method, url, body, await tokens.accessToken());
    if (res.status === 401) res = await once(method, url, body, await tokens.refresh());
    if (res.status === 204 || res.status === 202) return null;
    let data = null;
    const text = await res.text();
    if (text) { try { data = JSON.parse(text); } catch (_) { data = null; } }
    if (!res.ok) {
      const ra = res.headers.get('retry-after');
      const err = (data && data.error) || {};
      throw new GraphError(res.status, err.code, err.message, ra && !isNaN(Number(ra)) ? Number(ra) * 1000 : null);
    }
    return data;
  }

  async function getAll(path, max) {
    const out = [];
    let next = path;
    while (next && out.length < max) {
      const page = await request('GET', next);
      out.push(...((page && page.value) || []));
      next = page && page['@odata.nextLink'];
    }
    return out.slice(0, max);
  }

  /**
   * The answer to a GET of an image or a file's content, its body not read yet. A redirect (a file's content answers with
   * one, to a pre-authenticated download) is followed only to https, and without the token, which must not leave Graph.
   * `auth` false: no token at all (a thumbnail's link is pre-authenticated). An error status is a GraphError.
   */
  async function contentAnswer(pathOrUrl, auth) {
    const url = /^https:\/\//.test(pathOrUrl) ? pathOrUrl : BASE + pathOrUrl;
    let res = await once('GET', url, undefined, auth ? await tokens.accessToken() : null, 'manual');
    if (auth && res.status === 401) res = await once('GET', url, undefined, await tokens.refresh(), 'manual');
    if (res.status >= 300 && res.status < 400) {
      const to = res.headers.get('location') || '';
      if (!/^https:\/\//i.test(to)) throw new GraphError(res.status, null, 'A download redirected to a link that is not https');
      res = await once('GET', to, undefined, null);
    }
    if (!res.ok) throw new GraphError(res.status);
    return res;
  }
  /** An answer's type, without its parameters. */
  const typeOf = (res) => (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();

  /** An image or a file's content as { buf, type }, for a preview. More than `max` bytes is TooBig. */
  async function bytes(pathOrUrl, { auth = true, max = Infinity } = {}) {
    const res = await contentAnswer(pathOrUrl, auth);
    const said = Number(res.headers.get('content-length'));
    if (said > max) throw new TooBig(said);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > max) throw new TooBig(buf.length);
    return { buf, type: typeOf(res) };
  }

  /**
   * An image or a file's content as it arrives, for Download and Open to write to disk: { body (a Node readable), type }.
   * Nothing is held whole, so a file of any size takes no more memory than a chunk.
   */
  async function stream(pathOrUrl, { auth = true } = {}) {
    const res = await contentAnswer(pathOrUrl, auth);
    return { body: res.body ? Readable.fromWeb(res.body) : Readable.from([]), type: typeOf(res) };
  }

  return { bytes, stream, get: (p) => request('GET', p), post: (p, body) => request('POST', p, body === undefined ? {} : body), action: (p) => request('POST', p), del: (p) => request('DELETE', p), getAll };
}

module.exports = { createGraph, GraphError, GraphTimeout, TooBig, BASE };
