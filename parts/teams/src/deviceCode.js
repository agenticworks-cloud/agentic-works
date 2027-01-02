'use strict';
// Device-code sign-in (design 311, "2. Device-code sign-in"): chirp shows a code, the user enters it at microsoft.com, and
// chirp keeps the tokens in the editor's secret storage and refreshes them itself.
const { GRANTED_SCOPE, DEFAULT_TENANT, authorityFor, CHAT_SCOPES, CHANNEL_SCOPES, MAIL_SCOPES, CALENDAR_SCOPES, PRESENCE_SCOPES, graphScope, claims, accountOf, SignInNeeded, Offline, SignInCancelled, SignInFailed } = require('./auth');
const { GraphError } = require('./graph');
const { BACKOFF_START_MS, BACKOFF_MAX_MS } = require('./poller');

const KEY = 'chirp.deviceCode.tokens';
const REFRESH_MARGIN_S = 60;
const TIMER_EARLY_MS = 50;   // a timer can end a moment before its time by the clock (Node's, by a millisecond): that wait is over
const MESSAGES = {
  expired: 'Sign-in code expired.',
  declined: 'Sign-in was declined.',
  consent: 'Microsoft says your company has to approve the app first.',
  personal: 'chirp needs a work or school Microsoft 365 account.',
  misconfigured: "The app's registration doesn't allow sign-in codes (AADSTS7000218): it needs \"Allow public client flows\".",
  storage: "chirp couldn't save your sign-in: the editor's secret storage isn't available. On Linux, install a keyring such as gnome-keyring.",
};
const failed = (kind, detail) => new SignInFailed(kind, MESSAGES[kind] || detail || kind);

/** Which failure a token-endpoint error is. The personal-account codes are a guess, checked at the first live sign-in. */
function errorKind(data) {
  const e = (data && data.error) || '', d = (data && data.error_description) || '';
  if (e === 'expired_token') return 'expired';
  if (/AADSTS65001|AADSTS90094/.test(d)) return 'consent';   // the app needs approval (if Microsoft ever says so here)
  if (e === 'authorization_declined' || e === 'access_denied') return 'declined';
  if (e === 'invalid_client' || /AADSTS7000218/.test(d)) return 'misconfigured';
  if (/AADSTS50020|AADSTS9002331|Microsoft account/i.test(d)) return 'personal';
  return 'other';
}

/**
 * Whether a refresh's answer refuses the sign-in itself: an error code of Microsoft's own, but for its being busy. A page
 * from something between (a proxy, a captive portal) has none, and says nothing about the sign-in.
 */
const refused = ({ status, data }) => data.error === 'invalid_grant'
  || (status >= 400 && status < 500 && status !== 408 && typeof data.error === 'string' && data.error !== 'temporarily_unavailable');
/** Asked to wait before the next request, as Graph's own 429: the pollers, Send and Email wait this long, then try again. */
const tooMany = (ms) => new GraphError(429, null, "Microsoft's sign-in is getting too many requests", ms);

/** The app a stored sign-in belongs to: recorded since 0.3, else read from its access token. */
const ownerOf = (t) => String(t.client_id || ((claims(t.access_token) || {}).appid) || '').toLowerCase() || null;

function createDeviceCodeAuth({ secrets, fetch, clientId, tenant = DEFAULT_TENANT, granted = false, onCode = () => {}, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  let cached;            // undefined: not read yet; null: none stored
  let inflight = null;
  let heldUntil = 0, heldMs = 0;   // no refresh is asked for before this time, after a 429; and how long that wait was
  secrets.onDidChange((e) => { if (!e || e.key === KEY) cached = undefined; });   // another window signed in, refreshed or out

  const form = (o) => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() });
  async function post(path, o) {
    const res = await fetch(`${authorityFor(tenant)}/${path}`, form(o));
    let data = null; try { data = await res.json(); } catch (_) { /* not json */ }
    const after = Number(res.headers.get('retry-after'));
    return { ok: res.ok, status: res.status, data: data || {}, retryAfterMs: after > 0 ? after * 1000 : null };
  }
  async function read() {
    if (cached === undefined) { const raw = await secrets.get(KEY); try { cached = raw ? JSON.parse(raw) : null; } catch (_) { cached = null; } }
    // a sign-in made with another app (teams.signIn.clientId changed) is never used with this one; left for that app
    if (cached && ownerOf(cached) && ownerOf(cached) !== String(clientId).toLowerCase()) cached = null;
    return cached;
  }
  async function save(t) {
    try { await secrets.store(KEY, JSON.stringify(t)); } catch (_) { throw failed('storage'); }
    cached = t;
  }
  const record = (data, channels, mail, calendar, presence, old) => ({
    access_token: data.access_token, refresh_token: data.refresh_token || (old && old.refresh_token),
    expires_at: Math.floor(now() / 1000) + Number(data.expires_in || 3600),
    tenant_id: (accountOf(data.access_token) || {}).tenantId || (old && old.tenant_id) || null,
    scope: data.scope || (old && old.scope) || '', channels: !!channels, mail: !!mail, calendar: !!calendar, presence: !!presence, client_id: clientId,
  });

  async function signIn({ channels = false, mail = false, calendar = false, presence = false, cancel } = {}) {
    // granted: a company's own app, asked for what it was approved for (channels too, if it has them)
    const scope = granted ? `${GRANTED_SCOPE} offline_access` : CHAT_SCOPES.concat(channels ? CHANNEL_SCOPES : [], mail ? MAIL_SCOPES : [], calendar ? CALENDAR_SCOPES : [], presence ? PRESENCE_SCOPES : []).map(graphScope).join(' ');
    let start;
    try { start = await post('devicecode', { client_id: clientId, scope }); } catch (_) { throw new Offline(); }
    if (!start.ok) { const k = errorKind(start.data); throw failed(k, start.data.error_description); }
    const c = start.data, expiresAt = now() + Number(c.expires_in || 900) * 1000;
    onCode({ userCode: c.user_code, verificationUri: c.verification_uri, expiresAt });
    let interval = Number(c.interval || 5), asked = 0;   // asked: the wait Microsoft asked for, for the next try only
    // Cancel ends the wait at once, not at the next poll
    const cancelled = cancel ? new Promise((resolve) => { if (cancel.isCancellationRequested) resolve(); else cancel.onCancellationRequested(() => resolve()); }) : null;
    const wait = (ms) => (cancelled ? Promise.race([sleep(ms), cancelled]) : sleep(ms));
    const stop = () => cancel && cancel.isCancellationRequested;
    for (;;) {
      if (stop()) throw new SignInCancelled();
      await wait(Math.max(interval * 1000, asked)); asked = 0;
      if (stop()) throw new SignInCancelled();
      let r;
      try { r = await post('token', { grant_type: 'urn:ietf:params:oauth:grant-type:device_code', client_id: clientId, device_code: c.device_code }); }
      catch (_) { if (now() >= expiresAt) throw failed('expired'); continue; }   // a network blip: keep polling until the code runs out
      if (r.ok && r.data.access_token) { if (stop()) throw new SignInCancelled(); await save(record(r.data, channels, mail, calendar, presence)); return; }
      const err = r.data.error;
      // a server error, garbage or too many requests: keep polling, unless the code runs out before the next try
      if (!err || r.status >= 500 || r.status === 429) { asked = r.retryAfterMs || 0; if (now() + asked >= expiresAt) throw failed('expired'); continue; }
      if (err === 'authorization_pending') { if (now() >= expiresAt) throw failed('expired'); continue; }
      if (err === 'slow_down') { interval += 5; continue; }
      throw failed(errorKind(r.data), r.data.error_description);
    }
  }

  async function doRefresh() {
    const t = await read();
    if (!t || !t.refresh_token) throw new SignInNeeded();
    const left = heldUntil - now();
    if (left > TIMER_EARLY_MS) throw tooMany(left);
    let r;
    try { r = await post('token', { grant_type: 'refresh_token', client_id: clientId, refresh_token: t.refresh_token, scope: t.scope }); }
    catch (_) { throw new Offline(); }
    if (!r.ok || !r.data.access_token) {
      // too many requests, whatever the body says: the sign-in is good. Microsoft wants none until the time it gives has
      // passed (none given: 5 s, doubling to 5 min), so nobody here asks before it, however many pollers there are
      if (r.status === 429) {
        heldMs = r.retryAfterMs || Math.min(Math.max(heldMs * 2, BACKOFF_START_MS), BACKOFF_MAX_MS);
        heldUntil = now() + heldMs;
        throw tooMany(heldMs);
      }
      // the tokens can't be refreshed, so they go, and no window keeps retrying them
      if (refused(r)) { await secrets.delete(KEY); cached = null; throw new SignInNeeded(); }
      throw new Offline();
    }
    heldMs = 0;
    cached = undefined;
    const latest = await read();   // another window may have refreshed meanwhile: a later expiry wins
    const mine = record(r.data, t.channels, t.mail, t.calendar, t.presence, t);
    if (latest && latest.expires_at > mine.expires_at) return latest.access_token;
    await save(mine);
    return mine.access_token;
  }
  function refresh() {
    if (!inflight) inflight = doRefresh().finally(() => { inflight = null; });
    return inflight;
  }
  async function accessToken() {
    if (inflight) return inflight;
    const t = await read();
    if (!t || !t.access_token) throw new SignInNeeded();
    if (t.expires_at - now() / 1000 > REFRESH_MARGIN_S) return t.access_token;
    return refresh();
  }

  return {
    method: 'deviceCode', signIn, accessToken, refresh,
    tenantId: () => (cached && cached.tenant_id) || null,
    account: () => (cached && cached.access_token ? accountOf(cached.access_token, cached.tenant_id) : null),
    hasChannels: () => granted || !!(cached && cached.channels),
    hasMail: () => granted || !!(cached && cached.mail),
    hasCalendar: () => granted || !!(cached && cached.calendar),
    hasPresence: () => granted || !!(cached && cached.presence),
    async signOut() { await secrets.delete(KEY); cached = null; },
  };
}

module.exports = { createDeviceCodeAuth, KEY, MESSAGES, errorKind };
