'use strict';
// HTTP to Jira: auth header, one retry for reads on 401, never any retry for writes, typed errors.
const { SignInNeeded } = require('./auth');
const { createServerClock } = require('./serverClock');

class JiraError extends Error {
  constructor(status, messages = [], retryAfterMs = null, product = 'Jira') {
    super(messages.length ? messages.join('; ') : `${product} returned ${status}`);
    this.name = 'JiraError'; this.status = status; this.retryAfterMs = retryAfterMs; this.messages = messages;
  }
}
// This sign-in cannot use Confluence (a 401 that a refresh did not fix); never a Jira sign-in problem.
class ConfluenceUnavailable extends Error { constructor(status = 401) { super("Confluence isn't available with this sign-in"); this.name = 'ConfluenceUnavailable'; this.status = status; } }
// Another sign-in has taken the place of the one that is refused: signing in again wouldn't help, asking again does.
class Replaced extends Error { constructor() { super('You signed in again meanwhile; try again'); this.name = 'Replaced'; } }
class Offline extends Error { constructor(msg = 'offline') { super(msg); this.name = 'Offline'; } }
class Timeout extends Error { constructor(msg = 'request timed out') { super(msg); this.name = 'Timeout'; } }
// A file has more bytes than were asked for at most.
class TooBig extends Error { constructor() { super('the file is too big'); this.name = 'TooBig'; } }
// How often a file's address may send one on to another.
const FILE_HOPS = 5;

function queryString(query) {
  const parts = Object.entries(query || {}).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  return parts.length ? '?' + parts.join('&') : '';
}
function errorMessages(body) {
  if (!body || typeof body !== 'object') return [];
  const out = Array.isArray(body.errorMessages) ? body.errorMessages.map(String) : [];
  if (body.errors && typeof body.errors === 'object' && !Array.isArray(body.errors)) out.push(...Object.values(body.errors).map(String));
  if (Array.isArray(body.errors)) {
    for (const e of body.errors) {
      if (!e || typeof e !== 'object') continue;
      const m = e.title && e.detail ? `${e.title}: ${e.detail}` : e.title || e.detail;
      if (m) out.push(String(m));
    }
  }
  if (!out.length && typeof body.message === 'string' && body.message) out.push(body.message);
  return out;
}
function retryAfter(res) {
  const s = Number(res.headers.get('retry-after'));
  return res.headers.get('retry-after') !== null && Number.isFinite(s) ? s * 1000 : null;
}
// An answer whose body isn't wanted: the connection goes back, or closes, instead of waiting for it to be read.
const letGo = (res) => { if (res.body) res.body.cancel().catch(() => {}); };
async function bytesOf(res, max) {
  if (Number(res.headers.get('content-length')) > max) { letGo(res); throw new TooBig(); }
  const parts = []; let size = 0;
  for await (const part of res.body || []) {   // leaving the loop lets go of the rest
    size += part.length;
    if (size > max) throw new TooBig();
    parts.push(part);
  }
  return Buffer.concat(parts);
}

/**
 * @param o.replaced () → whether another sign-in has taken this one's place. What this one is refused from then on is Replaced:
 *                   a SignInNeeded would sign him out of the new one (design 410, "Polling"). So is whatever else a read
 *                   fails with; a change tells how it ended, since it may have been saved
 * @param o.now    this computer's clock
 * @param o.clock  the site's (serverClock.js), told the time by each answer's date
 */
function createHttp({ auth, fetch, timeoutMs = 30000, base = () => auth.baseUrl(), product = 'Jira', unavailableOn401 = false, replaced = () => false,
  now = Date.now, clock = createServerClock({ now }) }) {
  // `ask(signal)` within the time there is. What it fails with is Timeout or Offline, unless it is an answer's own error.
  async function timed(ask) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeoutMs);
    try { return await ask(ctl.signal); } catch (e) {
      if (e instanceof JiraError || e instanceof TooBig) throw e;
      throw ctl.signal.aborted || e.name === 'AbortError' ? new Timeout() : new Offline(e && e.message);
    } finally { clearTimeout(timer); }
  }
  async function once(method, path, query, body) {
    const headers = { Authorization: await auth.header(), Accept: 'application/json' };
    const init = { method, headers };
    if (body !== undefined) { headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(body); }
    return timed(async (signal) => {
      const askedAt = now(), res = await fetch(base() + path + queryString(query), { ...init, signal });
      clock.heard(res.headers.get('date'), askedAt);
      const text = await res.text();
      return { res, text, sent: headers.Authorization };   // sent: what a refusal is about (onUnauthorized)
    });
  }
  /**
   * A file. The site mostly doesn't give it itself: it answers with an address at another host, good for a while and for
   * whoever has it. So the sign-in goes to the site alone, and never again once a file has left it; an address is followed
   * only when it is https; and no error names one.
   * @param max the most bytes to read; none: only the address at another host where the file is (null: the site gives it itself)
   */
  async function fileOnce(path, max) {
    const sent = await auth.header();
    return timed(async (signal) => {
      let url = new URL(base() + path), own = true;
      const site = url.origin;
      for (let hops = 0; ; hops++) {
        const askedAt = now();
        const res = await fetch(url.href, { headers: own ? { Authorization: sent } : {}, redirect: 'manual', signal });
        if (own) clock.heard(res.headers.get('date'), askedAt);
        if (res.ok && max !== undefined) return { res, file: await bytesOf(res, max) };
        letGo(res);
        if (res.ok) return { res, at: null };
        if (own && res.status === 401) return { res, sent };
        if (res.status > 399) throw new JiraError(res.status, [], retryAfter(res), product);
        const to = res.headers.get('location'), next = to && URL.canParse(to, url) ? new URL(to, url) : null;
        if (!next || next.protocol !== 'https:' || hops === FILE_HOPS) throw new JiraError(res.status, [`${product} didn't say where the file is`]);
        own = own && next.origin === site; url = next;
        if (!own && max === undefined) return { res, at: url.href };
      }
    });
  }
  const parse = (text) => { if (!text) return null; try { return JSON.parse(text); } catch { return null; } };
  function result({ res, text }) {
    const body = parse(text);
    if (res.status >= 200 && res.status < 300) return body;
    throw new JiraError(res.status, errorMessages(body), retryAfter(res), product);
  }

  // Reads (GET, or a POST that only reads, like search) retry once after a refresh; writes never do.
  async function retried(ask) {
    const rejected = () => (unavailableOn401 ? new ConfluenceUnavailable(401) : new SignInNeeded('rejected'));
    let r = await ask();
    if (r.res.status === 401) {
      if (!(await auth.onUnauthorized(r.sent))) throw rejected();
      r = await ask();
      if (r.res.status === 401) throw rejected();
    }
    return r;
  }
  const read = async (...a) => result(await retried(() => once(...a)));

  const told = (ask, reads = () => true) => async (...a) => {
    try { return await ask(...a); } catch (e) {
      throw (reads(...a) || e instanceof SignInNeeded || e.status === 401) && replaced() ? new Replaced() : e;
    }
  };
  return {
    // refresh: false for calls whose refusal only means "not available" (the Agile API without its scopes): a 401 is then a
    // plain JiraError, with no refresh, no retry and no SignInNeeded
    get: told((path, query, { refresh = true } = {}) => (refresh ? read('GET', path, query) : once('GET', path, query).then(result))),
    send: told(async (method, path, body, { read: isRead = false } = {}) => {
      if (isRead) return read(method, path, undefined, body);
      const r = await once(method, path, undefined, body);
      if (r.res.status === 401) await auth.onUnauthorized(r.sent);
      return result(r);
    }, (method, path, body, o) => !!(o && o.read)),
    // a file's bytes, `max` at most (else TooBig), and only where they are: the address at another host, or null
    file: told(async (path, { max }) => (await retried(() => fileOnce(path, max))).file),
    fileAt: told(async (path) => (await retried(() => fileOnce(path))).at),
  };
}

module.exports = { JiraError, ConfluenceUnavailable, Replaced, Offline, Timeout, TooBig, createHttp };
