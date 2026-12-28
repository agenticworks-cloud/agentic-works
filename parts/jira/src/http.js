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

/**
 * @param o.replaced () → whether another sign-in has taken this one's place. What this one is refused from then on is Replaced:
 *                   a SignInNeeded would sign him out of the new one (design 410, "Polling"). So is whatever else a read
 *                   fails with; a change tells how it ended, since it may have been saved
 * @param o.now    this computer's clock
 * @param o.clock  the site's (serverClock.js), told the time by each answer's date
 */
function createHttp({ auth, fetch, timeoutMs = 30000, base = () => auth.baseUrl(), product = 'Jira', unavailableOn401 = false, replaced = () => false,
  now = Date.now, clock = createServerClock({ now }) }) {
  async function once(method, path, query, body) {
    const headers = { Authorization: await auth.header(), Accept: 'application/json' };
    const init = { method, headers };
    if (body !== undefined) { headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(body); }
    const ctl = new AbortController(); init.signal = ctl.signal;
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const askedAt = now(), res = await fetch(base() + path + queryString(query), init);
      clock.heard(res.headers.get('date'), askedAt);
      const text = await res.text();
      return { res, text, sent: headers.Authorization };   // sent: what a refusal is about (onUnauthorized)
    } catch (e) {
      throw ctl.signal.aborted || e.name === 'AbortError' ? new Timeout() : new Offline(e && e.message);
    } finally { clearTimeout(timer); }
  }
  const parse = (text) => { if (!text) return null; try { return JSON.parse(text); } catch { return null; } };
  function result({ res, text }) {
    const body = parse(text);
    if (res.status >= 200 && res.status < 300) return body;
    throw new JiraError(res.status, errorMessages(body), retryAfter(res), product);
  }

  // Reads (GET, or a POST that only reads, like search) retry once after a refresh; writes never do.
  async function read(method, path, query, body) {
    const rejected = () => (unavailableOn401 ? new ConfluenceUnavailable(401) : new SignInNeeded('rejected'));
    let r = await once(method, path, query, body);
    if (r.res.status === 401) {
      if (!(await auth.onUnauthorized(r.sent))) throw rejected();
      r = await once(method, path, query, body);
      if (r.res.status === 401) throw rejected();
    }
    return result(r);
  }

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
  };
}

module.exports = { JiraError, ConfluenceUnavailable, Replaced, Offline, Timeout, createHttp };
