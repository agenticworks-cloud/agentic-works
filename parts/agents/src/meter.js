'use strict';
// Claude usage. Merged from AI Meter (github.com/seanahn/ai-meter, MIT, same author).
// No VS Code dependency: everything here takes its home directory and environment as parameters.
//
// Two modes:
//  - subscription: the Claude Code OAuth token of a Claude Code folder (~/.claude, or a sign-in profile's
//    own: its .credentials.json, or its macOS Keychain item) is used to call GET
//    api.anthropic.com/api/oauth/usage. Nothing else is read and no data leaves the machine except that
//    one request.
//  - cost: tokens and estimated spend, computed locally from the Claude Code transcripts under
//    ~/.claude/projects/. Nothing leaves the machine. Used when Claude Code is configured for Bedrock,
//    where there are no subscription limits to show.

const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const childProcess = require('child_process');
const { parseSettings } = require('./terminalClaude');

const SESSION_MS = 5 * 3600000; // "session" = the last 5 hours, matching Claude's session window
// A login read from the macOS Keychain, or its absence (`security`'s exit status 44: no such item), stands this long from
// when `security` answered: each read runs it, a process, and the tabs are drawn at every event. Any other failure (a
// locked Keychain, whose unlock prompt `security` waits on until its time is up) stands a minute, so the window is held
// those 2 s once a minute at most, not at every redraw
const KEYCHAIN_MS = 5000;
const KEYCHAIN_FAILED_MS = 60000;
const SECURITY_TIMEOUT_MS = 2000;   // as Claude Code gives its own Keychain probe
const NO_SUCH_ITEM = 44;
/**
 * A login as the meter keeps it: what it asks the usage endpoint with, and when that runs out; whether Claude Code can
 * renew it (a refresh token is there), and until when (refreshTokenExpiresAt, in ms, when the file gives one). Never the
 * refresh token itself: the meter renews nothing (note 230).
 */
const loginOf = (c) => (c && c.accessToken ? {
  accessToken: c.accessToken, expiresAt: c.expiresAt,
  renews: typeof c.refreshToken === 'string' && c.refreshToken !== '',
  renewsUntil: Number.isFinite(c.refreshTokenExpiresAt) ? c.refreshTokenExpiresAt : null,
} : null);

/**
 * The macOS Keychain item Claude Code keeps a folder's login in, named as it names it (the bundled Claude Code 2.1.321):
 * 'Claude Code-credentials' for its default folder, which runs with no CLAUDE_CONFIG_DIR; for another, that, '-' and the
 * first 8 hex digits of the sha256 of CLAUDE_CONFIG_DIR as the process is given it, NFC-normalized, neither resolved
 * nor trimmed. So `claudeDir` is to be the very string a sign-in's process gets. (Claude Code reads
 * CLAUDE_SECURESTORAGE_CONFIG_DIR before it; a sign-in's process runs without it: profileLaunch.SIGN_IN_REMOVES.)
 */
function keychainService(claudeDir, home = os.homedir()) {
  const { isDefaultFolder } = require('./profileFolder');   // here, not above: profileFolder needs gateway, which needs this file
  if (!claudeDir || isDefaultFolder(claudeDir, home)) return 'Claude Code-credentials';
  return 'Claude Code-credentials-' + crypto.createHash('sha256').update(String(claudeDir).normalize('NFC')).digest('hex').slice(0, 8);
}

/** Provider-prefixed model ids (Bedrock/Vertex style) that subscription sessions cannot use. */
const PROVIDER_MODEL = /(^|[.:])anthropic\.claude|^arn:aws:bedrock/;

// Anthropic list prices, $/MTok [input, output]. Cache write bills at input ×1.25 (5m TTL) or ×2 (1h TTL);
// cache read at input ×0.1. Bedrock ids carry prefixes, so match by substring. First match wins.
const PRICES = [
  [/fable|mythos/, [10, 50]],
  [/haiku-4/, [1, 5]],
  [/haiku-3-5/, [0.8, 4]],
  [/haiku/, [0.25, 1.25]],
  [/opus-4-[01]-|opus-3/, [15, 75]],
  [/opus/, [5, 25]],
  [/sonnet/, [3, 15]],
];

function priceFor(model) {
  for (const [re, p] of PRICES) if (re.test(model)) return p;
  return null;
}

/** Estimated $ cost of one usage record ({input, output, cacheRead, cacheW5, cacheW1}). */
function recordCost(model, r) {
  const p = priceFor(model);
  if (!p) return 0;
  const [inP, outP] = p;
  return (r.input * inP + r.output * outP + r.cacheRead * inP * 0.1 + r.cacheW5 * inP * 1.25 + r.cacheW1 * inP * 2) / 1e6;
}

/** Parse one transcript JSONL line into a usage record, or null. */
function parseUsageLine(line) {
  if (line.indexOf('"usage"') === -1) return null;
  let e;
  try { e = JSON.parse(line); } catch (_) { return null; }
  if (!e || e.type !== 'assistant' || !e.message) return null;
  const m = e.message, u = m.usage;
  if (!u || !m.id) return null;
  const cc = u.cache_creation || {};
  const w1 = cc.ephemeral_1h_input_tokens || 0;
  const r = {
    id: m.id,
    ts: new Date(e.timestamp).getTime(),
    model: m.model || 'unknown',
    input: u.input_tokens || 0,
    output: u.output_tokens || 0,
    cacheRead: u.cache_read_input_tokens || 0,
    cacheW5: Math.max(0, (u.cache_creation_input_tokens || 0) - w1),   // without a TTL breakdown, assume the cheaper 5m rate
    cacheW1: w1,
  };
  if (!(r.ts > 0)) return null;
  if (r.input + r.output + r.cacheRead + r.cacheW5 + r.cacheW1 === 0) return null;   // synthetic entries
  return r;
}

/**
 * The spend an answer reports for the billing period (`extra_usage`, as Claude Code reads it: amounts in minor units of
 * its currency, is_enabled false while it can't cover sends), as a limit: the share used rounded to a whole percent, the
 * amounts as given; null with no limit set. An Enterprise seat billed per use has only this (note 230).
 */
function spendOf(x) {
  if (!x || typeof x !== 'object' || typeof x.monthly_limit !== 'number' || !(x.monthly_limit > 0)) return null;
  const used = typeof x.used_credits === 'number' && x.used_credits > 0 ? x.used_credits : 0;
  const share = Number.isFinite(x.utilization) ? x.utilization : used / x.monthly_limit * 100;
  const decimals = Number.isInteger(x.decimal_places) && x.decimal_places >= 0 && x.decimal_places <= 4 ? x.decimal_places : 2;
  return { kind: 'spend', percent: Math.round(share), resetsAt: null, model: null, used, limit: x.monthly_limit, decimals, currency: typeof x.currency === 'string' ? x.currency : '', enabled: x.is_enabled !== false };
}

/**
 * The usage endpoint's body → its limits: the plan's windows, [{kind: 'session'|'weekly_all'|'weekly_scoped', percent,
 * resetsAt, model}]; with none, the spend for the billing period when it has a limit (spendOf); [] for an answer with
 * neither; null for a body that is no answer.
 */
function parseUsageResponse(j) {
  if (!j || typeof j !== 'object') return null;
  const limits = [];
  if (Array.isArray(j.limits) && j.limits.length) {
    // Legacy shape: {limits: [{kind, percent, resets_at, scope}]}
    for (const l of j.limits) if (l) limits.push({ kind: l.kind, percent: l.percent, resetsAt: l.resets_at, model: l.scope && l.scope.model ? l.scope.model.display_name : null });
  } else {
    // Current shape: {five_hour: {utilization, resets_at}, seven_day: {...}, seven_day_<model>: model-scoped or null}
    if (j.five_hour) limits.push({ kind: 'session', percent: j.five_hour.utilization, resetsAt: j.five_hour.resets_at, model: null });
    if (j.seven_day) limits.push({ kind: 'weekly_all', percent: j.seven_day.utilization, resetsAt: j.seven_day.resets_at, model: null });
    for (const k of Object.keys(j)) {
      const m = /^seven_day_([a-z0-9]+)$/.exec(k);
      if (m && j[k] && typeof j[k].utilization === 'number') limits.push({ kind: 'weekly_scoped', percent: j[k].utilization, resetsAt: j[k].resets_at, model: m[1][0].toUpperCase() + m[1].slice(1) });
    }
  }
  if (!limits.length) { const s = spendOf(j.extra_usage); if (s) limits.push(s); }
  const answer = Array.isArray(j.limits) || ['five_hour', 'seven_day', 'extra_usage'].some((k) => k in j);
  return limits.length || answer ? limits : null;
}

/** "us.anthropic.claude-opus-5" → "opus-5", "claude-haiku-4-5-20251001" → "haiku-4-5". */
function shortModel(model) { return String(model).replace(/^.*claude-/, '').replace(/-v\d+:\d+$/, '').replace(/-\d{8}$/, ''); }

function fmtTok(n) {
  if (n >= 1e9) return (n / 1e9).toFixed(1) + 'B';
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return Math.round(n / 1e3) + 'k';
  return String(n);
}
function fmtUsd(n) { return '$' + (n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2)); }
/** An amount in minor units of a currency: 4550, 2, 'USD' → '$45.50'; with no currency Intl knows, the figure alone. */
function fmtMoney(minor, decimals, currency) {
  const v = minor / 10 ** decimals;
  try { return new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(v); } catch (_) { return v.toFixed(decimals); }
}

function labelFor(limit) {
  if (limit.label) return limit.label;
  if (limit.kind === 'session') return '5h';
  if (limit.kind === 'weekly_all') return 'wk';
  return limit.model ? limit.model.toLowerCase() : limit.kind;
}
function nameFor(limit) { if (limit.name) return limit.name; return limit.kind === 'session' ? '5h session' : limit.kind === 'weekly_all' ? 'Weekly' : limit.kind === 'spend' ? 'Monthly spend' : 'Weekly ' + (limit.model || 'model'); }
const SPEND_OFF = 'Spending is off, so it can\'t cover requests.';

/**
 * A reading's limit as it stands at `now`: a window whose reset has passed since has started over, with none of it used,
 * as Codex's has (codexMeter.windowOf). A new one: the reading is left as it was read, for who goes by its reset time.
 */
const limitAt = (l, now) => (l.resetsAt && new Date(l.resetsAt).getTime() <= now ? Object.assign({}, l, { percent: 0, resetsAt: null }) : l);

/** '43m' / '4.2h' / '1.6d', or '' when the reset is in the past or unparsable. */
function fmtEta(resetsAt, now = Date.now()) {
  const ms = new Date(resetsAt).getTime() - now;
  if (!(ms > 0)) return '';
  if (ms < 3600000) return Math.max(1, Math.round(ms / 60000)) + 'm';
  if (ms < 86400000) return (ms / 3600000).toFixed(1) + 'h';
  return (ms / 86400000).toFixed(1) + 'd';
}
function fmtResetTime(limit) {
  try {
    const d = new Date(limit.resetsAt);
    if (isNaN(d.getTime())) return String(limit.resetsAt);
    return limit.kind === 'session' ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
      : d.toLocaleDateString([], { weekday: 'short' }) + ' ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch (_) { return String(limit.resetsAt); }
}
function tankBar(remaining) {
  const cells = 10;
  const filled = Math.round(Math.max(0, Math.min(100, remaining)) / 100 * cells);
  return '▮'.repeat(filled) + '▯'.repeat(cells - filled);
}

const ERRORS = {
  'no-credentials': 'not logged in to a Claude subscription on this machine',
  idle: 'this login hasn\'t been used for a while; Claude Code renews it with the next message sent on it',
  'token-expired': 'the Claude login has expired or was refused; sign in again',
  keychain: 'the login in the macOS Keychain could not be read',
  network: 'could not reach api.anthropic.com',
  'rate-limited': 'the usage endpoint is rate limiting requests; it will be tried again after a pause',
  'bad-response': 'the usage endpoint returned something unexpected',
  'cost-scan': 'could not read the Claude Code transcripts',
  'no-codex-data': 'no Codex session on this machine has reported usage yet; it appears after the first Codex message',
  'codex-scan': 'could not read the Codex session files',
};

/** A time as a clock reads it, 24-hour: 13:42. */
function fmtClock(t) { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
/** How long ago `t` was: "less than a minute ago", "12 min ago", "3 h ago". */
function fmtAgo(t, now) {
  const m = Math.round((now - t) / 60000);
  return m < 1 ? 'less than a minute ago' : m < 90 ? m + ' min ago' : Math.round(m / 60) + ' h ago';
}
/** Why there is no new reading, in words: a refusal still waited out says when the next try is (usageShare). */
function whyNone(s, now) {
  if (s.error === 'rate-limited' && s.retryAt && s.retryAt > now) return 'the usage server asked to slow down; next try at ' + fmtClock(s.retryAt);
  return ERRORS[s.error] || s.error;
}

/**
 * One description of the meter for every surface (panel footer, status bar).
 * @param {object} s  { mode, backend, apiCredentials, limits, cost, error, fetchedAt, retryAt }  retryAt: when a refusal's wait ends
 * @param {object} o  { display, showModelWeekly, warnBelow, errorBelow, now, vendor }  vendor names whose usage this is; 'Claude' unless given
 */
function summarize(s, o = {}) {
  const now = o.now || Date.now();
  const warnBelow = o.warnBelow === undefined ? 25 : o.warnBelow, errorBelow = o.errorBelow === undefined ? 10 : o.errorBelow;
  const api = s.backend === 'api', vendor = o.vendor || 'Claude';
  const out = {
    vendor,
    mode: s.mode, backend: s.backend,
    backendLabel: api ? 'API' : 'sub',
    backendName: api ? 'API / Bedrock' : 'subscription (login)',
    backendWarn: api && !s.apiCredentials,
    segments: [], text: '—', level: 'ok', lines: [], action: 'refresh', error: s.error || null, fetchedAt: s.fetchedAt || null,
  };

  if (s.mode === 'cost') {
    const c = s.cost;
    if (!c) { out.lines.push('Cost mode: no data yet.'); if (s.error) out.lines.push(ERRORS[s.error] || s.error); return out; }
    if (c.latestModel) out.segments.push({ text: shortModel(c.latestModel), level: 'ok' });
    out.segments.push({ text: fmtTok(c.today.tokens), level: 'ok' }, { text: fmtUsd(c.today.cost), level: 'ok' });
    out.text = out.segments.map((x) => x.text).join(' ');
    out.lines.push('Claude cost, estimated from local transcripts at Anthropic list prices');
    out.lines.push('Session (5h)  ' + fmtTok(c.session.tokens) + ' tokens  ≈' + fmtUsd(c.session.cost));
    out.lines.push('Today  ' + fmtTok(c.today.tokens) + ' tokens  ≈' + fmtUsd(c.today.cost) + (c.latestModel ? '  current model ' + shortModel(c.latestModel) : ''));
    out.cost = { session: c.session, today: c.today, latestModel: c.latestModel, days: c.days, models: [...c.models.entries()].sort((a, b) => b[1].cost - a[1].cost).map(([model, m]) => Object.assign({ model }, m)) };
    return out;
  }

  // signed out, or refused: only a sign-in brings a reading. A Keychain that can't be read says neither, so the last reading
  // stays drawn; with none to draw, it is as signed out
  const signedOut = s.error === 'no-credentials' || s.error === 'token-expired' || (s.error === 'keychain' && !s.limits);
  const unavailable = vendor + ' usage unavailable: ' + (s.error ? whyNone(s, now) : 'no reading yet') + '.';
  if (signedOut) out.action = 'login';
  if (!s.limits || (signedOut && !s.limits.length)) return Object.assign(out, { level: 'none', lines: [unavailable], fetchedAt: null });
  const showRemaining = o.display !== 'used';
  const shown = s.limits.map((l) => limitAt(l, now)).filter((l) => o.showModelWeekly !== false || l.kind !== 'weekly_scoped');
  const weeklyAll = shown.find((l) => l.kind === 'weekly_all');
  const sameReset = (a, b) => Math.abs(new Date(a.resetsAt).getTime() - new Date(b.resetsAt).getTime()) < 60000;
  const levelOf = (rem) => (rem < errorBelow ? 'error' : rem < warnBelow ? 'warn' : 'ok');
  const rank = { ok: 0, warn: 1, error: 2 };
  if (!s.limits.length) {   // an answer with no limits: neither a window nor a spend limit (note 230)
    out.level = 'none';
    out.lines.push(vendor + ' usage: the plan reports no limits.');
  } else {
    out.lines.push(vendor + ' usage, percent ' + (showRemaining ? 'remaining' : 'used'));
    out.limits = [];
    for (const l of shown) {
      const remaining = Math.max(0, 100 - (l.percent || 0));
      const pct = showRemaining ? remaining : Math.round(l.percent || 0);
      if (l.kind === 'spend') {
        // the spend this period (spendOf): the share alone, as no date is given; the money in the hover; red while it
        // can't cover requests, whatever is left
        const money = (minor) => fmtMoney(minor, l.decimals, l.currency), used = money(l.used), limit = money(l.limit), left = money(Math.max(0, l.limit - l.used));
        const off = l.enabled === false, level = off ? 'error' : levelOf(remaining);
        if (rank[level] > rank[out.level]) out.level = level;
        const said = showRemaining ? remaining + '% left, ' + left + ' of ' + limit + ' (' + used + ' used)' : pct + '% used, ' + used + ' of ' + limit;
        out.segments.push({ text: pct + '%', level, title: nameFor(l) + ': ' + said + (off ? '\n' + SPEND_OFF : '') });
        out.lines.push(tankBar(remaining) + '  ' + nameFor(l) + '  ' + remaining + '%  ' + used + ' of ' + limit + ' used' + (off ? '. ' + SPEND_OFF : ''));
        out.limits.push({ kind: l.kind, model: null, name: nameFor(l), remaining, percent: l.percent || 0, resetsAt: null, reset: '', eta: '', level, spend: { used, limit, left }, off });
        continue;
      }
      const eta = fmtEta(l.resetsAt, now), level = levelOf(remaining);
      if (rank[level] > rank[out.level]) out.level = level;
      // a model-scoped weekly that resets with the overall weekly shows the model name instead of a duplicate countdown
      const head = (l.kind === 'weekly_scoped' && weeklyAll && sameReset(l, weeklyAll)) ? (l.model || l.kind).toLowerCase() : (eta || labelFor(l));
      const reset = l.resetsAt ? 'resets ' + fmtResetTime(l) + (eta ? ' (' + eta + ')' : '') : 'window has started over';
      out.segments.push({ text: head + ' ' + pct + '%', level, title: nameFor(l) + ': ' + remaining + '% remaining, ' + reset });
      out.lines.push(tankBar(remaining) + '  ' + nameFor(l) + '  ' + remaining + '%  ' + reset);
      out.limits.push({ kind: l.kind, model: l.model, name: nameFor(l), remaining, percent: l.percent || 0, resetsAt: l.resetsAt, reset: l.resetsAt ? fmtResetTime(l) : '', eta, level });
    }
    out.text = out.segments.map((x) => x.text).join(' ');
  }
  if (s.error) { out.stale = true; out.lines.push('Showing the last reading' + (s.fetchedAt ? ', from ' + fmtAgo(s.fetchedAt, now) : '') + ': ' + whyNone(s, now) + '.'); }
  // the footer then has nothing to draw but Log In, as where there never was a reading; the last one is the usage panel's
  if (signedOut) Object.assign(out, { segments: [], text: '—', level: 'none', lines: [unavailable, out.lines.pop()] });
  return out;
}

function defaultRequest(options) {
  return new Promise((resolve, reject) => {
    const req = https.get(options, (res) => { let body = ''; res.on('data', (d) => { body += d; }); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers || {}, body })); });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(new Error('timeout')); });
  });
}

/** Retry-After is seconds or an HTTP date. Returns milliseconds, or 0 when absent or unusable. */
function retryAfterMs(value, now = Date.now()) {
  if (value === undefined || value === null || value === '') return 0;
  const n = Number(value);
  if (Number.isFinite(n)) return Math.max(0, n * 1000);
  const t = new Date(String(value)).getTime();
  return Number.isFinite(t) ? Math.max(0, t - now) : 0;
}

/**
 * @param {object} [o]
 * @param {string} [o.home]      home directory holding .claude and .aws
 * @param {string} [o.claudeDir] the Claude Code folder whose login and files are read: a sign-in profile's own (the string
 *   its process gets as CLAUDE_CONFIG_DIR); none given, home/.claude
 * @param {object} [o.env]       process environment
 * @param {string} [o.platform]
 * @param {(options: object) => Promise<string|{status:number,headers:object,body:string}>} [o.request]  HTTPS GET; replaced in tests
 * @param {typeof childProcess.execFileSync} [o.execFileSync]  runs `security` on macOS; replaced in tests, which never run it
 * @param {() => number} [o.now]  the clock a Keychain reading is kept by
 */
function createMeter({ home = os.homedir(), claudeDir = path.join(home, '.claude'), env = process.env, platform = process.platform, request = defaultRequest, execFileSync = childProcess.execFileSync, now: clock = () => Date.now() } = {}) {
  const SETTINGS = path.join(claudeDir, 'settings.json');
  const fileCache = new Map();   // transcript path -> {offset, tail, records}
  const envs = new Map();        // a settings file's name -> its env block when last read as JSON (settingsEnv)
  let keychain = null;           // the last Keychain reading: { at, failed, login }, at when `security` answered, login null for none

  /** Read the Claude Code OAuth credentials. Returns {accessToken, expiresAt, renews, renewsUntil} or null. */
  function readCredentials() {
    try {
      const login = loginOf(JSON.parse(fs.readFileSync(path.join(claudeDir, '.credentials.json'), 'utf8')).claudeAiOauth);
      if (login) return login;
    } catch (_) { /* fall through */ }
    if (platform !== 'darwin') return null;
    // Claude Code on macOS keeps the login in the Keychain, in the folder's own item; read again once its reading is old
    const t = clock();
    if (keychain && t >= keychain.at && t - keychain.at < (keychain.failed ? KEYCHAIN_FAILED_MS : KEYCHAIN_MS)) return keychain.login;
    let raw = null, failed = false;
    try {
      raw = execFileSync('security', ['find-generic-password', '-s', keychainService(claudeDir, home), '-w'], { encoding: 'utf8', timeout: SECURITY_TIMEOUT_MS, stdio: ['ignore', 'pipe', 'ignore'] });
    } catch (e) { failed = !e || e.status !== NO_SUCH_ITEM; }
    let login = null;
    try { login = raw ? loginOf(JSON.parse(raw).claudeAiOauth) : null; } catch (_) { /* not a login */ }
    keychain = { at: clock(), failed, login };
    return login;
  }

  /**
   * One request to the usage endpoint. The HTTP status decides the kind of failure, so a rate limit is never
   * mistaken for a malformed body.
   * 'idle': the access token is past its time, and Claude Code renews it with the next message sent on that login, as
   * a refresh token is there and not past its own time; 'token-expired': past its time and not renewable, or refused.
   * 'no-credentials': no login there; 'keychain': whether one is there isn't known, as the macOS Keychain can't be read.
   * @returns {Promise<{limits: object[]|null, error: null|'no-credentials'|'keychain'|'idle'|'token-expired'|'rate-limited'|'network'|'bad-response', retryAfterMs?: number}>}
   */
  async function fetchUsage(now = Date.now()) {
    const creds = readCredentials();
    if (!creds) return { limits: null, error: keychain && keychain.failed ? 'keychain' : 'no-credentials' };
    // no request with a token past its time, renewable or not: renewing it would rotate the refresh token under Claude Code
    if (creds.expiresAt && creds.expiresAt < now) return { limits: null, error: creds.renews && !(creds.renewsUntil !== null && creds.renewsUntil <= now) ? 'idle' : 'token-expired' };
    let res;
    try {
      res = await request({ hostname: 'api.anthropic.com', path: '/api/oauth/usage', headers: { Authorization: 'Bearer ' + creds.accessToken, 'anthropic-beta': 'oauth-2025-04-20' }, timeout: 10000 });
    } catch (_) { return { limits: null, error: 'network' }; }
    const status = typeof res === 'object' && res ? res.status : 200;
    const body = typeof res === 'object' && res ? res.body : res;
    if (status === 429) return { limits: null, error: 'rate-limited', retryAfterMs: retryAfterMs(res.headers && res.headers['retry-after'], now) };
    if (status === 401 || status === 403) return { limits: null, error: 'token-expired' };
    if (status >= 500) return { limits: null, error: 'network' };
    let limits = null;
    try { limits = parseUsageResponse(JSON.parse(body)); } catch (_) { /* bad body */ }
    return limits ? { limits, error: null } : { limits: null, error: 'bad-response' };
  }

  /**
   * The env block of Claude Code's settings files, settings.local.json over settings.json: a machine set up for Claude on
   * Bedrock has its AWS_REGION and AWS_PROFILE there. A file that can't be read as JSON now, being saved as it is read,
   * is no change: it gives the block it had when last read. One that is gone gives none.
   */
  function settingsEnv() {
    const out = {};
    for (const f of ['settings.json', 'settings.local.json']) {
      try {
        const j = parseSettings(path.join(claudeDir, f));
        envs.set(f, j && j.env && typeof j.env === 'object' ? j.env : {});
      } catch (e) { if (e.code === 'ENOENT') envs.delete(f); }
      Object.assign(out, envs.get(f));
    }
    return out;
  }

  /** CLAUDE_CODE_USE_BEDROCK from Claude Code's settings files (settings.local.json overrides settings.json), or undefined. */
  function settingsBedrockValue() {
    for (const f of ['settings.local.json', 'settings.json']) {
      try {
        const j = parseSettings(path.join(claudeDir, f));
        if (j && j.env && j.env.CLAUDE_CODE_USE_BEDROCK !== undefined) return String(j.env.CLAUDE_CODE_USE_BEDROCK);
      } catch (_) { /* missing or unparsable settings file */ }
    }
    return undefined;
  }

  /** True when the NEXT Claude session will use Bedrock/API. Claude Code applies the settings env block over the
   * inherited process environment, so the settings value decides whenever present and an exported variable only fills the gap. */
  function bedrockConfigured() {
    const sv = settingsBedrockValue();
    const v = sv !== undefined ? sv : env.CLAUDE_CODE_USE_BEDROCK;
    return !!v && v !== '0' && v !== 'false';
  }

  /**
   * How long Claude Code keeps the prompt cache warm for the main conversation, in minutes: Claude Code's own rule
   * (read from the 2.1.119 binary). FORCE_PROMPT_CACHING_5M forces five minutes; ENABLE_PROMPT_CACHING_1H forces the
   * hour (on Bedrock, ENABLE_PROMPT_CACHING_1H_BEDROCK); otherwise the hour is given only to a claude.ai login, which
   * an API key or an ANTHROPIC_AUTH_TOKEN (a gateway) is not, and the rest get five minutes. The variables are read
   * the way Claude Code sees them: `extra` (a gateway file's variables, which a tab's process is given as settings of
   * its own) over settings.local.json's env block over settings.json's over this process's environment. Overage, which also drops a
   * subscription to five minutes, is not known here.
   */
  function promptCacheMinutes(backend, extra) {
    const on = (v) => v !== undefined && v !== null && ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase().trim());
    const seen = Object.assign({}, env);
    for (const f of ['settings.json', 'settings.local.json']) {
      try { const j = parseSettings(path.join(claudeDir, f)); if (j && j.env && typeof j.env === 'object') Object.assign(seen, j.env); } catch (_) { /* missing or unparsable */ }
    }
    Object.assign(seen, extra || {});   // a gateway tab's process is given these as settings of its own, over the user's
    if (on(seen.FORCE_PROMPT_CACHING_5M)) return 5;
    if (on(seen.ENABLE_PROMPT_CACHING_1H)) return 60;
    if (on(seen.CLAUDE_CODE_USE_BEDROCK) && on(seen.ENABLE_PROMPT_CACHING_1H_BEDROCK)) return 60;
    return (backend || (bedrockConfigured() ? 'api' : 'subscription')) === 'subscription' ? 60 : 5;
  }

  /**
   * Rough check for AWS credentials, which Bedrock's readiness counts, for Claude and Codex alike: a Bedrock bearer token,
   * an access key or a profile in the environment, or ~/.aws's credentials or config. An Anthropic API key is none: a
   * process on Bedrock doesn't use it.
   */
  function awsCredentialsPresent() {
    if (env.AWS_BEARER_TOKEN_BEDROCK || env.AWS_ACCESS_KEY_ID || env.AWS_PROFILE) return true;
    for (const f of ['credentials', 'config']) { try { fs.accessSync(path.join(home, '.aws', f)); return true; } catch (_) { /* keep looking */ } }
    return false;
  }

  // Transcript files are append-only JSONL; remember how far each was parsed so each poll reads only the appended bytes.
  // One message produces one line per content block, all sharing message.id with identical usage: dedupe on id.
  function readAppended(fp, c, size) {
    const fd = fs.openSync(fp, 'r');
    try {
      const buf = Buffer.alloc(size - c.offset);
      fs.readSync(fd, buf, 0, buf.length, c.offset);
      c.offset = size;
      const lines = (c.tail + buf.toString('utf8')).split('\n');
      c.tail = lines.pop();
      const ids = new Set(c.records.map((r) => r.id));
      for (const line of lines) { const r = parseUsageLine(line); if (r && !ids.has(r.id)) { ids.add(r.id); c.records.push(r); } }
    } finally { fs.closeSync(fd); }
  }

  /** All usage records at or after cutoffMs, across every project transcript. */
  function collectRecords(cutoffMs) {
    const root = path.join(claudeDir, 'projects');
    const files = new Set();
    let projects;
    try { projects = fs.readdirSync(root); } catch (_) { return []; }
    for (const proj of projects) {
      let names;
      try { names = fs.readdirSync(path.join(root, proj)); } catch (_) { continue; }
      for (const n of names) {
        if (!n.endsWith('.jsonl')) continue;
        const fp = path.join(root, proj, n);
        let st;
        try { st = fs.statSync(fp); } catch (_) { continue; }
        if (st.mtimeMs < cutoffMs) continue;
        files.add(fp);
        let c = fileCache.get(fp);
        if (!c || st.size < c.offset) c = { offset: 0, tail: '', records: [] };
        try { if (st.size > c.offset) readAppended(fp, c, st.size); } catch (_) { /* transient read error: retry next poll */ }
        c.records = c.records.filter((r) => r.ts >= cutoffMs);
        fileCache.set(fp, c);
      }
    }
    for (const fp of fileCache.keys()) if (!files.has(fp)) fileCache.delete(fp);
    const seen = new Set(), out = [];
    for (const fp of files) for (const r of fileCache.get(fp).records) if (!seen.has(r.id)) { seen.add(r.id); out.push(r); }
    return out;
  }

  /** Token totals and estimated cost for the 5h session, today, and the last 7 days. */
  function computeCostStats(now = Date.now()) {
    const midnight = new Date(now); midnight.setHours(0, 0, 0, 0);
    const dayStart = midnight.getTime(), sessionStart = now - SESSION_MS;
    const days = [];   // oldest first, 7 entries ending today
    for (let i = 6; i >= 0; i--) { const d = new Date(midnight); d.setDate(d.getDate() - i); days.push({ start: d.getTime(), label: d.toLocaleDateString([], { weekday: 'short' }), tokens: 0, cost: 0 }); }
    const stats = { session: { tokens: 0, cost: 0 }, today: { tokens: 0, cost: 0 }, days, latestModel: null, models: new Map() };
    let latestTs = 0;
    for (const r of collectRecords(Math.min(days[0].start, sessionStart))) {
      const cost = recordCost(r.model, r);
      const tokens = r.input + r.output + r.cacheRead + r.cacheW5 + r.cacheW1;
      if (r.ts > latestTs) { latestTs = r.ts; stats.latestModel = r.model; }
      if (r.ts >= sessionStart) { stats.session.tokens += tokens; stats.session.cost += cost; }
      for (let i = days.length - 1; i >= 0; i--) if (r.ts >= days[i].start) { days[i].tokens += tokens; days[i].cost += cost; break; }
      if (r.ts >= dayStart) {
        stats.today.tokens += tokens; stats.today.cost += cost;
        let m = stats.models.get(r.model);
        if (!m) stats.models.set(r.model, m = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0, unpriced: !priceFor(r.model) });
        m.input += r.input; m.output += r.output; m.cacheRead += r.cacheRead; m.cacheWrite += r.cacheW5 + r.cacheW1; m.cost += cost;
      }
    }
    return stats;
  }

  return { claudeDir, settingsPath: SETTINGS, readCredentials, fetchUsage, settingsEnv, settingsBedrockValue, bedrockConfigured, awsCredentialsPresent, promptCacheMinutes, collectRecords, computeCostStats };
}

module.exports = { createMeter, keychainService, summarize, retryAfterMs, parseUsageResponse, parseUsageLine, priceFor, recordCost, shortModel, fmtTok, fmtUsd, fmtEta, fmtResetTime, labelFor, tankBar, PROVIDER_MODEL, ERRORS };
