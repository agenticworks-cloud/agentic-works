'use strict';
// Usage and backend logic, against throwaway home directories. No network, no real ~/.claude.
// a run that stops before it prints 'METER OK' fails: on a wait that never ends, with nothing left to keep it running,
// node stops, and with 0 unless this says otherwise
process.exitCode = 1;
const assert = require('assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const M = require('../src/meter');

const mk = () => fs.mkdtempSync(path.join(os.tmpdir(), 'perch-meter-'));
const write = (home, rel, body) => { const p = path.join(home, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof body === 'string' ? body : JSON.stringify(body, null, 2)); return p; };

(async () => {
  // ---- formatters
  assert.deepStrictEqual([0, 999, 1000, 1499, 5.2e6, 3.14e9].map(M.fmtTok), ['0', '999', '1k', '1k', '5.2M', '3.1B']);
  assert.deepStrictEqual([0.004, 9.999, 18.94, 250.4].map(M.fmtUsd), ['$0.00', '$10.00', '$18.9', '$250']);
  const NOW = Date.parse('2026-09-29T12:00:00Z');
  assert.deepStrictEqual(['2026-09-29T12:00:20Z', '2026-09-29T12:43:00Z', '2026-09-29T16:12:00Z', '2026-10-01T02:24:00Z', '2026-09-29T11:00:00Z', 'junk'].map((t) => M.fmtEta(t, NOW)), ['1m', '43m', '4.2h', '1.6d', '', '']);
  assert.deepStrictEqual([100, 74, 5, 0, -5, 140].map(M.tankBar), ['▮▮▮▮▮▮▮▮▮▮', '▮▮▮▮▮▮▮▯▯▯', '▮▯▯▯▯▯▯▯▯▯', '▯▯▯▯▯▯▯▯▯▯', '▯▯▯▯▯▯▯▯▯▯', '▮▮▮▮▮▮▮▮▮▮']);
  assert.deepStrictEqual(['us.anthropic.claude-opus-5', 'claude-haiku-4-5-20251001', 'us.anthropic.claude-sonnet-4-6-v1:0', 'fable'].map(M.shortModel), ['opus-5', 'haiku-4-5', 'sonnet-4-6', 'fable']);
  assert.deepStrictEqual(['claude-fable-5-1', 'claude-haiku-4-5', 'claude-haiku-3-5', 'claude-opus-4-1-x', 'claude-opus-5', 'us.anthropic.claude-sonnet-5', 'gpt-6'].map(M.priceFor), [[10, 50], [1, 5], [0.8, 4], [15, 75], [5, 25], [3, 15], null]);
  assert.strictEqual(M.recordCost('claude-opus-5', { input: 1e6, output: 1e6, cacheRead: 1e6, cacheW5: 1e6, cacheW1: 1e6 }), 5 + 25 + 0.5 + 6.25 + 10);
  assert.strictEqual(M.recordCost('mystery', { input: 1e6, output: 1e6, cacheRead: 0, cacheW5: 0, cacheW1: 0 }), 0, 'unpriced models cost nothing rather than guessing');

  // ---- usage response shapes
  assert.deepStrictEqual(M.parseUsageResponse({ five_hour: { utilization: 11, resets_at: 'a' }, seven_day: { utilization: 3, resets_at: 'b' }, seven_day_opus: null, seven_day_fable: { utilization: 5, resets_at: 'b' }, seven_day_sonnet: { utilization: 1, resets_at: 'c' }, extra: 1 }),
    [{ kind: 'session', percent: 11, resetsAt: 'a', model: null }, { kind: 'weekly_all', percent: 3, resetsAt: 'b', model: null }, { kind: 'weekly_scoped', percent: 5, resetsAt: 'b', model: 'Fable' }, { kind: 'weekly_scoped', percent: 1, resetsAt: 'c', model: 'Sonnet' }], 'any model-scoped weekly is picked up, not only opus and sonnet');
  assert.deepStrictEqual(M.parseUsageResponse({ limits: [{ kind: 'session', percent: 9, resets_at: 'a' }, { kind: 'weekly_scoped', percent: 2, resets_at: 'b', scope: { model: { display_name: 'Fable' } } }] }),
    [{ kind: 'session', percent: 9, resetsAt: 'a', model: null }, { kind: 'weekly_scoped', percent: 2, resetsAt: 'b', model: 'Fable' }], 'legacy shape');
  for (const bad of [null, 'x', {}, { error: { type: 'authentication_error' } }]) assert.strictEqual(M.parseUsageResponse(bad), null);
  // an Enterprise seat billed per use (note 230; seen 2026-12-05): every window null, the list empty, and the spend for
  // the billing period in extra_usage, its amounts in minor units, as Claude Code reads it. With no window, the spend is
  // the reading: the share used rounded to a whole percent
  const SEAT = { five_hour: null, seven_day: null, seven_day_opus: null, seven_day_sonnet: null, limits: [],
    extra_usage: { is_enabled: true, monthly_limit: 50000, used_credits: 4550, utilization: 9.1, currency: 'USD', decimal_places: 2 } };
  const SPENT = { kind: 'spend', percent: 9, resetsAt: null, model: null, used: 4550, limit: 50000, decimals: 2, currency: 'USD', enabled: true };
  assert.deepStrictEqual(M.parseUsageResponse(SEAT), [SPENT], 'no window: the spend this period');
  assert.deepStrictEqual(M.parseUsageResponse(Object.assign({}, SEAT, { limits: [{ kind: 'session', percent: 9, resets_at: 'a' }] })), [{ kind: 'session', percent: 9, resetsAt: 'a', model: null }], 'a window: the windows alone, as before, the spend beyond them left out');
  assert.deepStrictEqual(M.parseUsageResponse({ limits: [], seven_day: { utilization: 3, resets_at: 'b' } }), [{ kind: 'weekly_all', percent: 3, resetsAt: 'b', model: null }], 'an empty list: the windows named on their own');
  assert.deepStrictEqual(M.parseUsageResponse({ five_hour: null, extra_usage: { is_enabled: false, monthly_limit: 50000, used_credits: null, utilization: null, currency: null } }),
    [Object.assign({}, SPENT, { percent: 0, used: 0, currency: '', enabled: false })], 'no figures but the limit: none used; off, as it says');
  assert.strictEqual(M.parseUsageResponse({ five_hour: null, extra_usage: { is_enabled: true, monthly_limit: 50000, used_credits: 4550, currency: 'USD' } })[0].percent, 9, 'no share given: worked out from the amounts');
  for (const none of [{ limits: [] }, { five_hour: null, seven_day: null }, Object.assign({}, SEAT, { extra_usage: null }), Object.assign({}, SEAT, { extra_usage: Object.assign({}, SEAT.extra_usage, { monthly_limit: null }) })])
    assert.deepStrictEqual(M.parseUsageResponse(none), [], 'an answer with no window and no spend limit: no limits, not a bad answer');

  // ---- fetchUsage: credentials, expiry, network, bad body. The token goes only to api.anthropic.com.
  {
    const home = mk(); const calls = [];
    const meter = (body, fail) => M.createMeter({ home, env: {}, platform: 'linux', request: async (o) => { calls.push(o); if (fail) throw new Error('down'); return body; } });
    assert.deepStrictEqual(await meter('{}').fetchUsage(NOW), { limits: null, error: 'no-credentials' });
    write(home, '.claude/.credentials.json', { claudeAiOauth: { accessToken: 'tok-1', expiresAt: NOW - 1 } });
    assert.deepStrictEqual(await meter('{}').fetchUsage(NOW), { limits: null, error: 'token-expired' });
    assert.strictEqual(calls.length, 0, 'no request without a usable token');
    // an access token past its time, but a login Claude Code renews as it runs (Sean, 2026-12-05: a sign-in not used for
    // 8 hours read as signed out): idle, while a refresh token is there and not past its own time, which only some
    // logins give (an Enterprise seat's: refreshTokenExpiresAt); else expired
    for (const [oauth, error, why] of [
      [{ refreshToken: 'r-1' }, 'idle', 'a refresh token'],
      [{ refreshToken: 'r-1', refreshTokenExpiresAt: NOW + 1000 }, 'idle', 'one not past its time'],
      [{ refreshToken: 'r-1', refreshTokenExpiresAt: NOW - 1 }, 'token-expired', 'one past its time'],
      [{ refreshToken: 'r-1', refreshTokenExpiresAt: null }, 'idle', 'one with no time given'],
      [{ refreshToken: '' }, 'token-expired', 'an empty one'],
      [{ refreshToken: 7 }, 'token-expired', 'one that is no string'],
    ]) {
      write(home, '.claude/.credentials.json', { claudeAiOauth: Object.assign({ accessToken: 'tok-1', expiresAt: NOW - 1 }, oauth) });
      assert.deepStrictEqual(await meter('{}').fetchUsage(NOW), { limits: null, error }, why);
    }
    assert.strictEqual(calls.length, 0, 'no request with a token past its time, idle or not');
    write(home, '.claude/.credentials.json', { claudeAiOauth: { accessToken: 'tok-1', refreshToken: 'r-1', expiresAt: NOW + 1000 } });
    assert.deepStrictEqual(await M.createMeter({ home, env: {}, platform: 'linux', request: async () => ({ status: 401, headers: {}, body: '{}' }) }).fetchUsage(NOW), { limits: null, error: 'token-expired' }, 'a token in its time that the endpoint refuses: expired, refresh token or not');
    write(home, '.claude/.credentials.json', { claudeAiOauth: { accessToken: 'tok-2', expiresAt: NOW + 1000 } });
    assert.deepStrictEqual(await meter('', true).fetchUsage(NOW), { limits: null, error: 'network' });
    assert.deepStrictEqual(await meter('<html>').fetchUsage(NOW), { limits: null, error: 'bad-response' });
    assert.deepStrictEqual(await meter('{"five_hour":null}').fetchUsage(NOW), { limits: [], error: null }, 'an answer with no limits: no error');
    assert.deepStrictEqual(await meter(JSON.stringify(SEAT)).fetchUsage(NOW), { limits: [SPENT], error: null }, 'an Enterprise seat\'s answer: its spend');
    const ok = await meter(JSON.stringify({ five_hour: { utilization: 26, resets_at: 'r' } })).fetchUsage(NOW);
    assert.deepStrictEqual(ok, { limits: [{ kind: 'session', percent: 26, resetsAt: 'r', model: null }], error: null });
    const last = calls.pop();
    assert.deepStrictEqual([last.hostname, last.path, last.headers.Authorization, last.headers['anthropic-beta']], ['api.anthropic.com', '/api/oauth/usage', 'Bearer tok-2', 'oauth-2025-04-20']);
    // the HTTP status decides the kind of failure
    const st = (status, body, headers) => M.createMeter({ home, env: {}, platform: 'linux', request: async () => ({ status, headers: headers || {}, body }) }).fetchUsage(NOW);
    const RL = '{"error":{"type":"rate_limit_error","message":"Rate limited. Please try again later."}}';
    assert.deepStrictEqual(await st(429, RL), { limits: null, error: 'rate-limited', retryAfterMs: 0 }, 'a rate limit is not a malformed body');
    assert.deepStrictEqual(await st(429, RL, { 'retry-after': '120' }), { limits: null, error: 'rate-limited', retryAfterMs: 120000 });
    assert.deepStrictEqual(await st(429, '', { 'retry-after': new Date(NOW + 90000).toUTCString() }), { limits: null, error: 'rate-limited', retryAfterMs: 90000 });
    assert.deepStrictEqual([M.retryAfterMs(undefined), M.retryAfterMs(''), M.retryAfterMs('soon'), M.retryAfterMs('-5'), M.retryAfterMs(new Date(NOW - 1000).toUTCString(), NOW)], [0, 0, 0, 0, 0]);
    for (const code of [401, 403]) assert.strictEqual((await st(code, '{"error":{}}')).error, 'token-expired', String(code));
    for (const code of [500, 502, 503]) assert.strictEqual((await st(code, '<html>')).error, 'network', String(code));
    assert.strictEqual((await st(404, '{}')).error, 'bad-response');
    assert.strictEqual((await st(200, JSON.stringify({ limits: [{ kind: 'session', group: 'session', percent: 12, severity: 'normal', resets_at: 'r', scope: null, is_active: true }] }))).limits[0].percent, 12, 'the shape the endpoint returns today');
    write(home, '.claude/.credentials.json', '{ broken');
    assert.strictEqual((await meter('{}').fetchUsage(NOW)).error, 'no-credentials', 'an unreadable credentials file is treated as not logged in');
    fs.rmSync(home, { recursive: true, force: true });
  }

  // ---- a folder's meter reads that folder's login (note 230): a sign-in's folder of its own, its login what the usage
  // endpoint is asked with
  {
    const home = mk(), folder = path.join(home, '.config', 'agentic-works', 'profiles', 'p-1', 'claude'), calls = [];
    write(home, '.claude/.credentials.json', { claudeAiOauth: { accessToken: 'home-login', expiresAt: NOW + 1000 } });
    const meter = M.createMeter({ home, claudeDir: folder, env: {}, platform: 'linux', request: async (o) => { calls.push(o.headers.Authorization); return JSON.stringify({ five_hour: { utilization: 26, resets_at: 'r' } }); } });
    assert.deepStrictEqual([meter.claudeDir, meter.readCredentials(), (await meter.fetchUsage(NOW)).error, calls], [folder, null, 'no-credentials', []], 'no login in the folder: none, though ~/.claude has one');
    write(home, '.config/agentic-works/profiles/p-1/claude/.credentials.json', { claudeAiOauth: { accessToken: 'work-login', expiresAt: NOW + 1000 } });
    assert.strictEqual(meter.readCredentials().accessToken, 'work-login', 'the folder\'s own login');
    assert.strictEqual((await meter.fetchUsage(NOW)).limits[0].percent, 26);
    assert.deepStrictEqual(calls, ['Bearer work-login'], 'the usage endpoint is asked with it');
    assert.strictEqual(M.createMeter({ home, env: {}, platform: 'linux' }).readCredentials().accessToken, 'home-login', 'no folder given: ~/.claude\'s');
    fs.rmSync(home, { recursive: true, force: true });
  }

  // ---- the macOS Keychain, where Claude Code keeps a folder's login: an item named as Claude Code names it (Kxe, in the
  // bundled Claude Code 2.1.321; 2.1.330 too): 'Claude Code-credentials' for its default folder, which runs with no
  // CLAUDE_CONFIG_DIR; for another, that and '-' and the first 8 hex digits of the sha256 of CLAUDE_CONFIG_DIR as the
  // process is given it, NFC-normalized, neither resolved nor trimmed. The hex below was worked out with sha256sum, not
  // with keychainService
  {
    assert.strictEqual(M.keychainService('/h/.claude', '/h'), 'Claude Code-credentials');
    assert.strictEqual(M.keychainService('/h/.config/agentic-works/profiles/p-1/claude', '/h'), 'Claude Code-credentials-d2f7cea2');
    assert.strictEqual(M.keychainService('/h/.config/agentic-works/profiles/p-1/claude/', '/h'), 'Claude Code-credentials-db830d1e', 'as given: with a / at the end it is another item, as it is to Claude Code');
    assert.deepStrictEqual([M.keychainService('/h/Caf\u00e9/claude', '/h'), M.keychainService('/h/Cafe\u0301/claude', '/h')], ['Claude Code-credentials-7c691f5b', 'Claude Code-credentials-7c691f5b'], 'NFC: é spelled either way is one item');

    // a folder's login on macOS: its file first, else its own item. `security` is a process, so what it gives, a login or
    // none, stands a few seconds from when it came, however often it is asked for (the tabs are drawn at every event).
    // Never run here: `answer` is a login, null for no such item (its exit status 44), or what a call does
    let t = NOW; const runs = [];
    const LOGIN = (token) => JSON.stringify({ claudeAiOauth: { accessToken: token, refreshToken: 'never-kept', expiresAt: NOW + 3600000, scopes: ['user:inference'], subscriptionType: 'max' } });
    const mac = (claudeDir, answer) => M.createMeter({ home: '/h', claudeDir, env: {}, platform: 'darwin', now: () => t, request: async () => { throw new Error('no network in tests'); },
      execFileSync: (cmd, args, o) => {
        runs.push([cmd, args, o]);
        if (typeof answer === 'function') return answer(o);
        if (!answer) throw Object.assign(new Error('security: The specified item could not be found in the keychain.'), { status: 44 });
        return LOGIN(answer);
      } });
    const work = mac('/h/.config/agentic-works/profiles/p-1/claude', 'work-kc');
    assert.deepStrictEqual(work.readCredentials(), { accessToken: 'work-kc', expiresAt: NOW + 3600000, renews: true, renewsUntil: null }, 'only what the meter uses is kept: whether there is a refresh token, never it');
    assert(!JSON.stringify(work.readCredentials()).includes('never-kept'), 'the refresh token itself nowhere');
    assert.deepStrictEqual(runs.map(([cmd, args]) => [cmd, args]), [['security', ['find-generic-password', '-s', 'Claude Code-credentials-d2f7cea2', '-w']]], 'from the folder\'s own item');
    assert.deepStrictEqual([runs[0][2].timeout, runs[0][2].stdio], [2000, ['ignore', 'pipe', 'ignore']], '2 s at most, as Claude Code gives its own probe; its complaints kept off the window\'s stderr');
    t += 1000; work.readCredentials(); work.readCredentials();
    assert.strictEqual(runs.length, 1, 'asked again a second later: no second `security`');
    t += 60000;
    assert.deepStrictEqual([work.readCredentials().accessToken, runs.length], ['work-kc', 2], 'a minute on: read again');
    runs.length = 0;
    const out = mac('/h/.config/agentic-works/profiles/p-2/claude', null);
    assert.deepStrictEqual([out.readCredentials(), out.readCredentials(), runs.length], [null, null, 1], 'no such item: signed out, which stands as long');
    t += 5000;
    assert.deepStrictEqual([out.readCredentials(), runs.length], [null, 2], 'and is read again 5 s on');
    // a `security` that does not answer (a locked Keychain, waiting on its unlock prompt) gives up after its 2 s, the clock
    // moving on meanwhile; that failure stands a minute from when it gave up, so a row of redraws runs it once
    runs.length = 0;
    const gaveUp = () => Object.assign(new Error('spawnSync security ETIMEDOUT'), { code: 'ETIMEDOUT', signal: 'SIGTERM', status: null });
    const locked = mac('/h/.config/agentic-works/profiles/p-3/claude', (o) => { t += o.timeout; throw gaveUp(); });
    for (let i = 0; i < 50; i++) { assert.strictEqual(locked.readCredentials(), null); t += 1000; }
    assert.strictEqual(runs.length, 1, 'a read a second for 50 s: `security` once');
    t += 10000; locked.readCredentials();
    assert.strictEqual(runs.length, 2, 'a minute after it gave up: asked again');
    // what the usage reading says of the two: a Keychain that gave no answer isn't one with no login in it
    let why = gaveUp; const said = [], both = mac('/h/.config/agentic-works/profiles/p-5/claude', () => { throw why(); });
    said.push((await both.fetchUsage(NOW)).error); why = () => Object.assign(new Error('no such item'), { status: 44 });
    t += 60000; said.push((await both.fetchUsage(NOW)).error);
    assert.deepStrictEqual(said, ['keychain', 'no-credentials']);
    // a slow answer stands its 5 s from when it came, not from when it was asked
    runs.length = 0;
    const slow = mac('/h/.config/agentic-works/profiles/p-4/claude', () => { t += 1500; return LOGIN('slow-kc'); });
    slow.readCredentials(); t += 4900; slow.readCredentials();
    assert.strictEqual(runs.length, 1, '4.9 s after it came: kept');
    t += 200; slow.readCredentials();
    assert.strictEqual(runs.length, 2, '5.1 s after: read again');
    t -= 3600000; slow.readCredentials();
    assert.strictEqual(runs.length, 3, 'the clock set back an hour: read again, not kept until it has caught up');
    runs.length = 0;
    assert.deepStrictEqual([mac(undefined, 'home-kc').readCredentials().accessToken, runs[0][1][2]], ['home-kc', 'Claude Code-credentials'], '~/.claude\'s, from its item, as before');
    const dir = mk(); write(dir, 'claude/.credentials.json', { claudeAiOauth: { accessToken: 'file-login' } });
    runs.length = 0;
    assert.deepStrictEqual([mac(path.join(dir, 'claude'), 'kc').readCredentials().accessToken, runs.length], ['file-login', 0], 'a login in the folder\'s file: no `security` at all');
    fs.rmSync(dir, { recursive: true, force: true });

    // with a process of its own: what it says on stderr stays off the window's, and its exit status is read as `security`
    // means it, 44 for no such item. A stand-in run where `security` would be (sh, never `security` itself), from a node of
    // its own, whose stderr is read
    const probe = `const M = require(${JSON.stringify(path.join(__dirname, '..', 'src', 'meter.js'))}), cp = require('child_process');
      let t = 0, runs = 0;
      const m = M.createMeter({ home: '/h', claudeDir: '/h/p/claude', env: {}, platform: 'darwin', now: () => t,
        execFileSync: (cmd, args, o) => { runs++; return cp.execFileSync('sh', ['-c', 'echo "security: The specified item could not be found in the keychain." >&2; exit 44'], o); } });
      const seen = [m.readCredentials()]; t = 4000; seen.push(m.readCredentials()); t = 6000; seen.push(m.readCredentials());
      process.stdout.write(JSON.stringify({ seen, runs }));`;
    const r = require('child_process').spawnSync(process.execPath, ['-e', probe], { encoding: 'utf8' });
    assert.deepStrictEqual([r.status, r.stderr, r.stdout && JSON.parse(r.stdout)], [0, '', { seen: [null, null, null], runs: 2 }], 'nothing on stderr; no such item: signed out, read again 5 s on');
  }

  // ---- which backend the next session uses: settings over environment, local settings over user settings
  {
    const home = mk(); const on = (env) => M.createMeter({ home, env, platform: 'linux' }).bedrockConfigured();
    assert.strictEqual(on({}), false, 'nothing set: subscription');
    assert.strictEqual(on({ CLAUDE_CODE_USE_BEDROCK: '1' }), true, 'environment decides when settings are silent');
    for (const off of ['0', 'false', '']) assert.strictEqual(on({ CLAUDE_CODE_USE_BEDROCK: off }), false);
    assert.strictEqual(M.createMeter({ home, env: { CLAUDE_CODE_USE_BEDROCK: '1' } }).envNote, undefined, 'no note of a switch: the footer has none (note 230)');
    write(home, '.claude/settings.json', { env: { CLAUDE_CODE_USE_BEDROCK: '0' } });
    assert.strictEqual(on({ CLAUDE_CODE_USE_BEDROCK: '1' }), false, 'settings win over the environment');
    write(home, '.claude/settings.json', { env: { CLAUDE_CODE_USE_BEDROCK: 1 } });
    assert.strictEqual(on({}), true, 'a numeric value counts');
    write(home, '.claude/settings.local.json', { env: { CLAUDE_CODE_USE_BEDROCK: '0' } });
    assert.strictEqual(on({}), false, 'settings.local.json overrides settings.json');
    write(home, '.claude/settings.local.json', '{ broken');
    assert.strictEqual(on({}), true, 'an unparsable file is skipped');
    write(home, '.claude/settings.local.json', '\uFEFF{ "env": { "CLAUDE_CODE_USE_BEDROCK": "0" } }');
    assert.strictEqual(on({}), false, 'one with a byte-order mark is read');
    fs.rmSync(home, { recursive: true, force: true });
  }

  // ---- the settings files' env block, where Codex on Bedrock has its region and AWS profile from. A file there that can't
  // be read, half saved say, gives what it last gave: for want of it the next turn would go to another region and account
  {
    const home = mk(), of = (name) => path.join('.claude', name), USER = of('settings.json'), LOCAL = of('settings.local.json');
    const meter = M.createMeter({ home, env: {}, platform: 'linux' }), HALF = '{ "env": { "AWS_REGION": "eu-c';
    assert.deepStrictEqual(meter.settingsEnv(), {}, 'no file');
    write(home, USER, HALF);
    assert.deepStrictEqual(meter.settingsEnv(), {}, 'never read whole');
    write(home, USER, { env: { AWS_REGION: 'eu-central-1', AWS_PROFILE: 'acme-dev' } });
    write(home, LOCAL, { env: { AWS_PROFILE: 'acme-local' } });
    const both = { AWS_REGION: 'eu-central-1', AWS_PROFILE: 'acme-local' };
    assert.deepStrictEqual(meter.settingsEnv(), both, 'settings.local.json over settings.json');
    for (const half of [HALF, '']) {
      write(home, USER, half);
      assert.deepStrictEqual(meter.settingsEnv(), both);
    }
    write(home, LOCAL, HALF);
    assert.deepStrictEqual(meter.settingsEnv(), both, 'each its own');
    write(home, USER, { env: { AWS_REGION: 'us-west-2' } });
    assert.deepStrictEqual(meter.settingsEnv(), { AWS_REGION: 'us-west-2', AWS_PROFILE: 'acme-local' }, 'whole again: as it is now');
    fs.rmSync(path.join(home, LOCAL));
    assert.deepStrictEqual(meter.settingsEnv(), { AWS_REGION: 'us-west-2' }, 'gone: it gives nothing');
    write(home, USER, '\uFEFF{ "env": { "AWS_REGION": "eu-west-1" } }');
    assert.deepStrictEqual(meter.settingsEnv(), { AWS_REGION: 'eu-west-1' }, 'one with a byte-order mark is read');
    for (const none of [{ model: 'opus' }, { env: 'none' }, null]) {
      write(home, USER, { env: { AWS_REGION: 'us-west-2' } }); meter.settingsEnv();
      write(home, USER, none);
      assert.deepStrictEqual(meter.settingsEnv(), {}, `nor does one with no env block: ${JSON.stringify(none)}`);
      write(home, USER, HALF);
      assert.deepStrictEqual(meter.settingsEnv(), {}, 'and what it gave before that is not back');
    }
    fs.rmSync(home, { recursive: true, force: true });
  }

  // ---- how long the prompt cache stays warm
  {
    const home = mk(); const mins = (env, backend) => M.createMeter({ home, env }).promptCacheMinutes(backend);
    assert.deepStrictEqual([mins({}), mins({}, 'subscription'), mins({}, 'api'), mins({}, 'gateway')], [60, 60, 5, 5], 'an hour on a subscription, five minutes on API, Bedrock, or a gateway');
    assert.strictEqual(mins({ CLAUDE_CODE_USE_BEDROCK: '1' }), 5, 'with no backend given, the one a new session would get');
    assert.deepStrictEqual([mins({ ENABLE_PROMPT_CACHING_1H: '1' }, 'api'), mins({ ENABLE_PROMPT_CACHING_1H: 'true' }, 'gateway'), mins({ ENABLE_PROMPT_CACHING_1H: '0' }, 'gateway')], [60, 60, 5], 'ENABLE_PROMPT_CACHING_1H forces the hour; Claude Code\'s truthy spellings');
    assert.strictEqual(mins({ FORCE_PROMPT_CACHING_5M: '1', ENABLE_PROMPT_CACHING_1H: '1' }, 'subscription'), 5, 'FORCE_PROMPT_CACHING_5M wins over everything');
    assert.deepStrictEqual([mins({ ENABLE_PROMPT_CACHING_1H_BEDROCK: '1' }, 'api'), mins({ CLAUDE_CODE_USE_BEDROCK: '1', ENABLE_PROMPT_CACHING_1H_BEDROCK: '1' }, 'api')], [5, 60], 'the Bedrock flag counts only on Bedrock');
    assert.strictEqual(M.createMeter({ home, env: {} }).promptCacheMinutes('gateway', { ENABLE_PROMPT_CACHING_1H: '1' }), 60, 'a gateway file\'s variables count for a gateway tab');
    assert.strictEqual(mins({ CLAUDE_CODE_PROMPT_CACHE_TTL: '1h' }, 'api'), 5, 'a variable Claude Code does not read is ignored');
    for (const mark of ['\uFEFF', '']) {
      write(home, '.claude/settings.json', mark + '{ "env": { "ENABLE_PROMPT_CACHING_1H": "1" } }');
      assert.strictEqual(mins({}, 'api'), 60, 'the settings env block counts, with a byte-order mark before it too');
    }
    write(home, '.claude/settings.local.json', { env: { FORCE_PROMPT_CACHING_5M: '1' } });
    assert.strictEqual(mins({ ENABLE_PROMPT_CACHING_1H: '1' }, 'subscription'), 5, 'settings.local.json over settings.json over the environment, as Claude Code applies them');
    fs.rmSync(home, { recursive: true, force: true });
  }

  // ---- AWS credentials, which Bedrock's readiness counts, for Claude and Codex alike (R80): an exported Anthropic API key
  // is no AWS credential. A HOME of this test's own, with no ~/.aws
  {
    const home = mk(); const has = (env) => M.createMeter({ home, env }).awsCredentialsPresent();
    assert.strictEqual(fs.existsSync(path.join(home, '.aws')), false);
    assert.strictEqual(has({}), false);
    assert.strictEqual(has({ ANTHROPIC_API_KEY: 'x' }), false, 'an exported ANTHROPIC_API_KEY alone doesn\'t count');
    for (const k of ['AWS_BEARER_TOKEN_BEDROCK', 'AWS_ACCESS_KEY_ID', 'AWS_PROFILE']) assert.strictEqual(has({ [k]: 'x' }), true, k);
    write(home, '.aws/config', '[default]'); assert.strictEqual(has({}), true, '~/.aws/config counts');
    fs.rmSync(path.join(home, '.aws'), { recursive: true, force: true });
    write(home, '.aws/credentials', '[default]'); assert.strictEqual(has({}), true, '~/.aws/credentials counts');
    fs.rmSync(home, { recursive: true, force: true });
  }

  // ---- cost mode: transcripts. "Today" is a local-time notion, so this section's clock is local noon.
  {
    const NOW = new Date(2026, 8, 29, 12, 0, 0).getTime();
    assert.strictEqual(M.parseUsageLine('{"type":"user","message":{}}'), null);
    assert.strictEqual(M.parseUsageLine('not json "usage"'), null);
    const line = (id, ts, model, u) => JSON.stringify({ type: 'assistant', timestamp: new Date(ts).toISOString(), message: { id, model, usage: u } });
    assert.strictEqual(M.parseUsageLine(line('m0', NOW, 'x', { input_tokens: 0, output_tokens: 0 })), null, 'synthetic zero-usage entries are skipped');
    assert.deepStrictEqual(M.parseUsageLine(line('m1', NOW, 'claude-opus-5', { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 30, cache_creation_input_tokens: 100, cache_creation: { ephemeral_1h_input_tokens: 40 } })),
      { id: 'm1', ts: NOW, model: 'claude-opus-5', input: 10, output: 20, cacheRead: 30, cacheW5: 60, cacheW1: 40 });

    const home = mk(); const meter = M.createMeter({ home, env: {} });
    assert.deepStrictEqual(meter.computeCostStats(NOW).today, { tokens: 0, cost: 0 }, 'no transcripts, no usage');
    const H = 3600000, u = (i, o) => ({ input_tokens: i, output_tokens: o });
    const f1 = write(home, '.claude/projects/-git-a/s1.jsonl', [
      line('a1', NOW - 1 * H, 'claude-opus-5', u(1e6, 0)),
      line('a1', NOW - 1 * H, 'claude-opus-5', u(1e6, 0)),                      // same message, second content block
      line('a2', NOW - 6 * H, 'claude-sonnet-5', u(0, 1e6)),                    // today, outside the 5h session
      line('a3', NOW - 3 * 24 * H, 'claude-haiku-4-5', u(2e6, 0)),              // three days ago
      line('a4', NOW - 9 * 24 * H, 'claude-opus-5', u(5e6, 0)),                 // older than the window
      '{"type":"user","message":{"content":"hi"}}', '',
    ].join('\n') + '\n');
    write(home, '.claude/projects/-git-b/s2.jsonl', line('a1', NOW - 1 * H, 'claude-opus-5', u(1e6, 0)) + '\n' + line('b1', NOW - 2 * H, 'mystery-model', u(500, 500)) + '\n');
    write(home, '.claude/projects/-git-b/notes.txt', 'ignored');
    let s = meter.computeCostStats(NOW);
    assert.deepStrictEqual(s.session, { tokens: 1e6 + 1000, cost: 5 }, 'the same message in two files is counted once');
    assert.deepStrictEqual(s.today, { tokens: 2e6 + 1000, cost: 5 + 15 });
    assert.strictEqual(s.latestModel, 'claude-opus-5');
    assert.strictEqual(s.days.length, 7);
    assert.deepStrictEqual(s.days.map((d) => d.tokens), [0, 0, 0, 2e6, 0, 0, 2e6 + 1000]);
    assert.deepStrictEqual([...s.models.keys()].sort(), ['claude-opus-5', 'claude-sonnet-5', 'mystery-model']);
    assert.strictEqual(s.models.get('mystery-model').unpriced, true);
    fs.appendFileSync(f1, line('a5', NOW - 60000, 'claude-fable-5-1', u(1e6, 1e6)).slice(0, 40));   // a line still being written
    assert.strictEqual(meter.computeCostStats(NOW).today.tokens, 2e6 + 1000, 'a partial trailing line is not counted');
    fs.writeFileSync(f1, fs.readFileSync(f1, 'utf8').slice(0, -40) + line('a5', NOW - 60000, 'claude-fable-5-1', u(1e6, 1e6)) + '\n');
    s = meter.computeCostStats(NOW);
    assert.deepStrictEqual([s.today.tokens, s.latestModel, s.models.get('claude-fable-5-1').cost], [4e6 + 1000, 'claude-fable-5-1', 60], 'appended lines are picked up on the next poll');
    fs.writeFileSync(f1, line('z1', NOW - 1000, 'claude-opus-5', u(7, 0)) + '\n');                  // file replaced by a shorter one
    assert.strictEqual(meter.computeCostStats(NOW).models.get('claude-opus-5').input, 1e6 + 7, 'a truncated file is re-read from the start');
    fs.rmSync(home, { recursive: true, force: true });
  }

  // ---- one summary for every surface
  {
    const at = (h) => new Date(NOW + h * 3600000).toISOString();
    const limits = [{ kind: 'session', percent: 9, resetsAt: at(1), model: null }, { kind: 'weekly_all', percent: 5, resetsAt: at(156), model: null }, { kind: 'weekly_scoped', percent: 5.4, resetsAt: at(156), model: 'Fable' }, { kind: 'weekly_scoped', percent: 80, resetsAt: at(30), model: 'Opus' }];
    let s = M.summarize({ mode: 'subscription', backend: 'subscription', limits }, { now: NOW });
    assert.strictEqual(s.text, '1.0h 91% 6.5d 95% fable 94.6% 1.3d 20%');
    assert.deepStrictEqual(s.segments.map((x) => x.level), ['ok', 'ok', 'ok', 'warn']); assert.strictEqual(s.level, 'warn', 'the worst limit sets the colour');
    assert.deepStrictEqual([s.backendLabel, s.backendWarn, s.action], ['sub', false, 'refresh']);
    assert(/^Weekly Opus: 20% remaining, resets .* \(1\.3d\)$/.test(s.segments[3].title));
    assert.strictEqual(s.lines.length, 5); assert(/^▮▮▮▮▮▮▮▮▮▯  5h session  91%  resets /.test(s.lines[1]));
    s = M.summarize({ mode: 'subscription', backend: 'subscription', limits }, { now: NOW, display: 'used', showModelWeekly: false, warnBelow: 96, errorBelow: 92 });   // thresholds are strict: exactly at the threshold is still fine
    assert.strictEqual(s.text, '1.0h 9% 6.5d 5%'); assert.deepStrictEqual([s.segments.map((x) => x.level), s.level], [['error', 'warn'], 'error']);
    s = M.summarize({ mode: 'subscription', backend: 'subscription', limits: [{ kind: 'session', percent: 140, resetsAt: at(1), model: null }] }, { now: NOW });
    assert.strictEqual(s.text, '1.0h 0%', 'over the limit reads as empty');

    // a window whose reset has passed has started over, as Codex's does: full, by its label. A login unused overnight keeps
    // yesterday's reading (note 230): its 5-hour window has ended since, its week hasn't
    const windows = (...l) => l.map(([kind, percent, resetsAt, model = null]) => ({ kind, percent, resetsAt, model }));
    const drawn = (list, o) => M.summarize(Object.assign({ mode: 'subscription', backend: 'subscription', limits: list }, o), { now: NOW });
    const night = windows(['session', 96, at(-9)], ['weekly_all', 38, at(60)]), asRead = JSON.stringify(night);
    s = drawn(night, { error: 'idle', fetchedAt: NOW - 14 * 3600000 });
    assert.deepStrictEqual([s.text, s.level, s.stale, s.segments[0].title], ['5h 100% 2.5d 62%', 'ok', true, '5h session: 100% remaining, window has started over']);
    assert.deepStrictEqual(s.limits[0], { kind: 'session', model: null, name: '5h session', remaining: 100, percent: 0, resetsAt: null, reset: '', eta: '', level: 'ok' }, 'the panel\'s row');
    assert.deepStrictEqual([s.lines[1], /^Showing the last reading, from 14 h ago: this login hasn't been used/.test(s.lines[3])], ['▮▮▮▮▮▮▮▮▮▮  5h session  100%  window has started over', true], 'and how old the reading is, and why');
    assert.strictEqual(JSON.stringify(night), asRead, 'the reading itself stays as it was: Due date goes by the reset it gives');
    assert.strictEqual(M.summarize({ mode: 'subscription', backend: 'subscription', limits: night }, { now: NOW, display: 'used' }).text, '5h 0% 2.5d 38%');
    assert.deepStrictEqual([0, 1].map((ms) => drawn(windows(['session', 96, new Date(NOW + ms).toISOString()])).text), ['5h 100%', '1m 4%'], 'from the moment it resets');
    assert.strictEqual(drawn(windows(['weekly_all', 90, at(-1)], ['weekly_scoped', 70, at(-1), 'Opus'])).text, 'wk 100% opus 100%', 'a week too, and a model\'s with it');
    assert.deepStrictEqual([null, undefined, 'soon'].map((resetsAt) => drawn(windows(['session', 30, resetsAt])).text), ['5h 70%', '5h 70%', '5h 70%'], 'with no time to go by, as read');

    s = M.summarize({ mode: 'subscription', backend: 'subscription', limits, error: 'rate-limited' }, { now: NOW });
    assert.deepStrictEqual([s.stale, s.segments.length, s.action], [true, 4, 'refresh'], 'a failed refresh keeps the reading and marks it stale');
    assert(/^Showing the last reading: the usage endpoint is rate limiting/.test(s.lines[s.lines.length - 1]));
    // the wait every window keeps (usageShare): when the next try is, and how old the reading shown is
    const clock = (t) => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
    s = M.summarize({ mode: 'subscription', backend: 'subscription', limits, error: 'rate-limited', fetchedAt: NOW - 12 * 60000, retryAt: NOW + 4 * 60000 }, { now: NOW });
    assert.strictEqual(s.lines[s.lines.length - 1], 'Showing the last reading, from 12 min ago: the usage server asked to slow down; next try at ' + clock(NOW + 4 * 60000) + '.');
    assert.strictEqual(M.summarize({ mode: 'subscription', backend: 'subscription', limits, error: 'network', fetchedAt: NOW - 20000 }, { now: NOW }).lines.pop(),
      'Showing the last reading, from less than a minute ago: could not reach api.anthropic.com.');
    assert.strictEqual(M.summarize({ mode: 'subscription', backend: 'subscription', limits, error: 'network', fetchedAt: NOW - 3 * 3600000 }, { now: NOW }).lines.pop(),
      'Showing the last reading, from 3 h ago: could not reach api.anthropic.com.');
    s = M.summarize({ mode: 'subscription', backend: 'subscription', limits: null, error: 'rate-limited', retryAt: NOW + 60000 }, { now: NOW });
    assert.deepStrictEqual([s.text, s.lines], ['—', ['Claude usage unavailable: the usage server asked to slow down; next try at ' + clock(NOW + 60000) + '.']], 'never read: no reading to show, and when the next try is');
    assert(/rate limiting requests; it will be tried again after a pause\.$/.test(M.summarize({ mode: 'subscription', backend: 'subscription', limits: null, error: 'rate-limited', retryAt: NOW - 1 }, { now: NOW }).lines[0]), 'a wait already over: as before');
    // signed out, or refused, after a reading (Sean, 2026-12-28): only a sign-in brings one back, so the footer has none to
    // draw, as where there never was one, and why comes first. The last reading is the panel's: its rows, and how old it is
    const SIGNED_OUT = { 'no-credentials': 'not logged in to a Claude subscription on this machine', 'token-expired': 'the Claude login has expired or was refused; sign in again' };
    for (const [error, why] of Object.entries(SIGNED_OUT)) {
      s = drawn(night, { error, fetchedAt: NOW - 14 * 3600000 });
      assert.deepStrictEqual([s.text, s.level, s.segments, s.action], ['—', 'none', [], 'login'], error);
      assert.deepStrictEqual([s.stale, s.limits, s.lines], [true, drawn(night).limits, ['Claude usage unavailable: ' + why + '.', 'Showing the last reading, from 14 h ago: ' + why + '.']], error);
      assert.deepStrictEqual(drawn([], { error, fetchedAt: NOW - 14 * 3600000 }), drawn(null, { error }), error + ': an answer with no limits before it leaves nothing to show');
    }
    // any other failure says nothing against the login: the last reading stays drawn, and refresh is offered
    for (const error of ['idle', 'network', 'rate-limited', 'bad-response', 'keychain']) {
      s = drawn(night, { error });
      assert.deepStrictEqual([s.text, s.level, s.segments, s.action, s.stale], ['5h 100% 2.5d 62%', 'ok', drawn(night).segments, 'refresh', true], error);
    }
    // but with no reading before it, a Keychain that can't be read is as no login, as it was
    s = drawn(null, { error: 'keychain' });
    assert.deepStrictEqual([s.text, s.level, s.action, s.lines], ['—', 'none', 'login', ['Claude usage unavailable: the login in the macOS Keychain could not be read.']]);
    assert.strictEqual(M.summarize({ mode: 'subscription', backend: 'subscription', limits }, { now: NOW }).stale, undefined);

    s = M.summarize({ mode: 'subscription', backend: 'subscription', limits: null, error: 'no-credentials' });
    assert.deepStrictEqual([s.text, s.level, s.action, s.segments], ['—', 'none', 'login', []]); assert(/not logged in/.test(s.lines[0]));
    assert.strictEqual(M.summarize({ mode: 'subscription', backend: 'subscription', limits: null, error: 'network' }).action, 'refresh');
    s = M.summarize({ mode: 'subscription', backend: 'subscription', limits: null, error: null });
    assert.deepStrictEqual([s.action, s.lines], ['refresh', ['Claude usage unavailable: no reading yet.']]);
    // an idle login: no reading, and no log in offered, as its next message renews it; one expired or refused: sign in
    const IDLE = 'this login hasn\'t been used for a while; Claude Code renews it with the next message sent on it';
    s = M.summarize({ mode: 'subscription', backend: 'subscription', limits: null, error: 'idle' });
    assert.deepStrictEqual([s.text, s.level, s.action, s.segments, s.lines], ['—', 'none', 'refresh', [], ['Claude usage unavailable: ' + IDLE + '.']]);
    s = M.summarize({ mode: 'subscription', backend: 'subscription', limits, error: 'idle' }, { now: NOW });
    assert.deepStrictEqual([s.stale, s.segments.length, s.action, s.lines[s.lines.length - 1]], [true, 4, 'refresh', 'Showing the last reading: ' + IDLE + '.'], 'the last reading kept, as for any failed read');
    s = M.summarize({ mode: 'subscription', backend: 'subscription', limits: null, error: 'token-expired' });
    assert.deepStrictEqual([s.action, s.lines], ['login', ['Claude usage unavailable: the Claude login has expired or was refused; sign in again.']]);

    // a seat's spend this period (note 230; Sean, 2026-12-05: "read 97%"): the share left, as a percent, coloured as a
    // window is; no countdown, the answer giving no date. The money in the hover, the usage panel's row and the lines
    const SPEND = (o) => [Object.assign({ kind: 'spend', percent: 9, resetsAt: null, model: null, used: 4550, limit: 50000, decimals: 2, currency: 'USD', enabled: true }, o)];
    s = M.summarize({ mode: 'subscription', backend: 'subscription', limits: SPEND() }, { now: NOW });
    assert.deepStrictEqual([s.text, s.level, s.segments], ['91%', 'ok', [{ text: '91%', level: 'ok', title: 'Monthly spend: 91% left, $454.50 of $500.00 ($45.50 used)' }]]);
    assert.deepStrictEqual(s.lines, ['Claude usage, percent remaining', '▮▮▮▮▮▮▮▮▮▯  Monthly spend  91%  $45.50 of $500.00 used']);
    assert.deepStrictEqual(s.limits, [{ kind: 'spend', model: null, name: 'Monthly spend', remaining: 91, percent: 9, resetsAt: null, reset: '', eta: '', level: 'ok', spend: { used: '$45.50', limit: '$500.00', left: '$454.50' }, off: false }], 'the panel\'s row');
    s = M.summarize({ mode: 'subscription', backend: 'subscription', limits: SPEND() }, { now: NOW, display: 'used' });
    assert.deepStrictEqual([s.text, s.segments[0].title], ['9%', 'Monthly spend: 9% used, $45.50 of $500.00'], 'shown as used');
    assert.deepStrictEqual([80, 95, 140].map((percent) => { const r = M.summarize({ mode: 'subscription', backend: 'subscription', limits: SPEND({ percent, used: percent * 500 }) }, { now: NOW }); return [r.text, r.level, r.segments[0].title]; }),
      [['20%', 'warn', 'Monthly spend: 20% left, $100.00 of $500.00 ($400.00 used)'], ['5%', 'error', 'Monthly spend: 5% left, $25.00 of $500.00 ($475.00 used)'], ['0%', 'error', 'Monthly spend: 0% left, $0.00 of $500.00 ($700.00 used)']], 'low, nearly out, and past the limit');
    // switched off (Claude Code: is_enabled is false while it can't cover sends): red, and said, whatever is left
    s = M.summarize({ mode: 'subscription', backend: 'subscription', limits: SPEND({ enabled: false }) }, { now: NOW });
    assert.deepStrictEqual([s.text, s.level, s.segments[0].title, s.limits[0].off, s.lines[1]], ['91%', 'error', 'Monthly spend: 91% left, $454.50 of $500.00 ($45.50 used)\nSpending is off, so it can\'t cover requests.', true,
      '▮▮▮▮▮▮▮▮▮▯  Monthly spend  91%  $45.50 of $500.00 used. Spending is off, so it can\'t cover requests.']);
    assert.strictEqual(M.summarize({ mode: 'subscription', backend: 'subscription', limits: SPEND({ currency: '', decimals: 0, used: 455, limit: 5000 }) }, { now: NOW }).segments[0].title, 'Monthly spend: 91% left, 4545 of 5000 (455 used)', 'no currency it knows: the figures alone');
    // an answer with no limits at all: none to show, and said so, not called unexpected; a failure after it keeps it, stale
    s = M.summarize({ mode: 'subscription', backend: 'subscription', limits: [] }, { now: NOW });
    assert.deepStrictEqual([s.text, s.level, s.action, s.segments, s.lines, s.stale], ['—', 'none', 'refresh', [], ['Claude usage: the plan reports no limits.'], undefined]);
    s = M.summarize({ mode: 'subscription', backend: 'subscription', limits: [], error: 'network' }, { now: NOW });
    assert.deepStrictEqual([s.stale, s.lines], [true, ['Claude usage: the plan reports no limits.', 'Showing the last reading: could not reach api.anthropic.com.']]);

    s = M.summarize({ mode: 'cost', backend: 'api', apiCredentials: false, cost: null });
    assert.deepStrictEqual([s.backendLabel, s.backendWarn, s.text, 'backendTitle' in s], ['API', true, '—', false], 'no title of a switch: the footer has none (note 230)');
    const cost = { session: { tokens: 1.2e6, cost: 4.5 }, today: { tokens: 5.2e6, cost: 18.94 }, latestModel: 'us.anthropic.claude-opus-5', days: [], models: new Map([['a', { cost: 1 }], ['b', { cost: 9 }]]) };
    s = M.summarize({ mode: 'cost', backend: 'api', apiCredentials: true, cost });
    assert.deepStrictEqual([s.text, s.backendWarn, s.cost.models.map((m) => m.model)], ['opus-5 5.2M $18.9', false, ['b', 'a']]);
  }

  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('METER OK');
})().catch((e) => { console.error('METER FAILED:', e.stack || e.message); process.exit(1); });
