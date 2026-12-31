'use strict';
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { SignInNeeded, createApiTokenAuth, createTokenFileAuth, createFileAuth, runCommand, oldLockDir, REFRESH_MARGIN_S } = require('../src/auth');

const NOW = 1_800_000_000_000;
const jwt = (expSec, tag = 'x') => `h.${Buffer.from(JSON.stringify({ exp: expSec, tag })).toString('base64url')}.sig`;
const fresh = (tag) => jwt(NOW / 1000 + 3600, tag);
const dying = (tag) => jwt(NOW / 1000 + 60, tag);
const dead = (tag) => jwt(NOW / 1000 - 60, tag);
function setup(access) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-auth-'));
  const file = path.join(dir, 'credentials.json'), lockDir = path.join(dir, 'locks');
  let n = 0;
  const write = (tok) => { fs.writeFileSync(file, JSON.stringify({ access_token: tok, refresh_token: 'r', cloud_id: 'cloud-1', jira_url: 'https://example.atlassian.net', token_type: 'Bearer' })); const t = new Date(Date.now() + 1000 * ++n); fs.utimesSync(file, t, t); };
  write(access);
  return { dir, file, lockDir, write };
}
const mk = (s, o = {}) => createTokenFileAuth({ file: s.file, refreshCommand: 'your-login --refresh', lockDir: s.lockDir, now: () => NOW, ...o });
const calls = () => { const c = []; return { c, run: async (cmd, opts) => { c.push([cmd, opts]); return { code: 0, timedOut: false, stderr: '' }; } }; };

test('api token header is basic of email:token and baseUrl strips trailing slash', async () => {
  const a = createApiTokenAuth({ site: 'https://example.atlassian.net//', email: 'a@example.com', token: 'tok' });
  assert.strictEqual(a.kind, 'apiToken'); assert.strictEqual(a.baseUrl(), 'https://example.atlassian.net'); assert.strictEqual(a.siteUrl(), 'https://example.atlassian.net');
  assert.strictEqual(await a.header(), 'Basic ' + Buffer.from('a@example.com:tok').toString('base64'));
  assert.strictEqual(await a.onUnauthorized(), false); assert.strictEqual(a.describe(), 'API token');
});
test('token file builds the ex/jira base url from cloud_id and siteUrl from jira_url', async () => {
  const s = setup(fresh()); const a = mk(s);
  assert.strictEqual(await a.header(), 'Bearer ' + fresh()); // also loads the file
  assert.strictEqual(a.baseUrl(), 'https://api.atlassian.com/ex/jira/cloud-1'); assert.strictEqual(a.siteUrl(), 'https://example.atlassian.net');
  assert.strictEqual(a.kind, 'tokenFile'); assert.strictEqual(a.describe(), 'token file');
});
test('fresh token: no command run', async () => {
  const s = setup(fresh()); const r = calls(); await mk(s, { run: r.run }).header(); assert.strictEqual(r.c.length, 0);
});
test('expiring token runs the command once, then uses the reread file', async () => {
  const s = setup(dying()); const c = []; const a = mk(s, { run: async (cmd, o) => { c.push([cmd, o]); s.write(fresh('new')); return { code: 0, timedOut: false, stderr: '' }; } });
  assert.strictEqual(await a.header(), 'Bearer ' + fresh('new')); await a.header();
  assert.strictEqual(c.length, 1); assert.strictEqual(c[0][0], 'your-login --refresh'); assert.strictEqual(c[0][1].timeoutMs, 60000);
  assert.ok(!fs.existsSync(path.join(s.lockDir, 'refresh.lock')));
});
test('exit 0 but still expiring: token used, command not re-run on the next header()', async () => {
  const s = setup(dying('old')); const r = calls(); const a = mk(s, { run: r.run });
  assert.strictEqual(await a.header(), 'Bearer ' + dying('old')); await a.header();
  assert.strictEqual(r.c.length, 1);
  s.write(dying('newer')); assert.strictEqual(await a.header(), 'Bearer ' + dying('newer')); // a changed file is re-read but never re-runs the command
  assert.strictEqual(r.c.length, 1);
  s.write(dead('gone')); await a.header(); assert.strictEqual(r.c.length, 2); // really expired: the command runs again
});
test('non-zero exit throws SignInNeeded refreshFailed', async () => {
  const s = setup(dying('SECRETTOK')); const a = mk(s, { run: async () => ({ code: 1, timedOut: false, stderr: 'boom' }) });
  await assert.rejects(a.header(), (e) => { assert.ok(e instanceof SignInNeeded); assert.strictEqual(e.reason, 'refreshFailed'); assert.ok(!String(e).includes('SECRETTOK')); return true; });
  assert.ok(!fs.existsSync(path.join(s.lockDir, 'refresh.lock')));
  const b = mk(s, { run: async () => ({ code: null, timedOut: true, stderr: '' }) });
  await assert.rejects(b.header(), (e) => e.reason === 'refreshFailed');
});
test('no command and expired throws SignInNeeded expired', async () => {
  const s = setup(dead('SECRETTOK')); const a = mk(s, { refreshCommand: '' });
  await assert.rejects(a.header(), (e) => { assert.strictEqual(e.reason, 'expired'); assert.ok(!String(e).includes('SECRETTOK')); return true; });
  s.write(dying()); assert.match(await a.header(), /^Bearer /); // expiring but not expired: still usable
});
test('missing token file throws SignInNeeded none', async () => {
  const s = setup(fresh()); fs.unlinkSync(s.file);
  await assert.rejects(mk(s).header(), (e) => e instanceof SignInNeeded && e.reason === 'none');
});
test('two auths share one refresh through the lock', async () => {
  const s = setup(dying()); let ran = 0;
  const run = async () => { ran++; await new Promise((r) => setTimeout(r, 300)); s.write(fresh('new')); return { code: 0, timedOut: false, stderr: '' }; };
  const [h1, h2] = await Promise.all([mk(s, { run }).header(), mk(s, { run }).header()]);
  assert.strictEqual(ran, 1); assert.strictEqual(h1, 'Bearer ' + fresh('new')); assert.strictEqual(h2, h1);
});
test('stale lock older than 90 s is taken over', async () => {
  const s = setup(dying()); fs.mkdirSync(s.lockDir, { recursive: true }); const lock = path.join(s.lockDir, 'refresh.lock');
  fs.writeFileSync(lock, ''); const old = new Date(Date.now() - 100_000); fs.utimesSync(lock, old, old);
  const r = calls(); await mk(s, { run: r.run }).header(); assert.strictEqual(r.c.length, 1);
});
test('a live lock is waited for, then released', async () => {
  const s = setup(dying()); fs.mkdirSync(s.lockDir, { recursive: true }); const lock = path.join(s.lockDir, 'refresh.lock'); fs.writeFileSync(lock, '');
  setTimeout(() => { s.write(fresh('other')); fs.unlinkSync(lock); }, 250);
  const r = calls(); assert.strictEqual(await mk(s, { run: r.run }).header(), 'Bearer ' + fresh('other')); assert.strictEqual(r.c.length, 0);
});
// The lock an older version of the part takes, in the folder it kept everything in (note 131): taken while that folder
// is there, never made.
test("oldLockDir is the older version's folder under home", () => {
  assert.strictEqual(oldLockDir('/home/acme'), path.join('/home/acme', '.jay'));
});
test("with the old lock's folder there, a refresh holds both locks and releases both", async () => {
  const s = setup(dying()); const old = path.join(s.dir, 'old'); fs.mkdirSync(old);
  const held = [];
  const a = mk(s, { oldLockDir: old, run: async () => {
    held.push(fs.existsSync(path.join(s.lockDir, 'refresh.lock')), fs.existsSync(path.join(old, 'refresh.lock')));
    s.write(fresh('new')); return { code: 0, timedOut: false, stderr: '' };
  } });
  assert.strictEqual(await a.header(), 'Bearer ' + fresh('new'));
  assert.deepStrictEqual(held, [true, true]);
  assert.ok(!fs.existsSync(path.join(s.lockDir, 'refresh.lock')) && !fs.existsSync(path.join(old, 'refresh.lock')));
});
test("without it, the folder isn't made", async () => {
  const s = setup(dying()); const old = path.join(s.dir, 'old');
  const r = calls(); await mk(s, { oldLockDir: old, run: r.run }).header();
  assert.strictEqual(r.c.length, 1); assert.ok(!fs.existsSync(old), 'the old folder is not made');
});
test('an old folder that goes before the lock is opened is gone: the refresh goes on without that lock', async () => {
  const s = setup(dying()); const old = path.join(s.dir, 'old'); fs.mkdirSync(old);
  const a = mk(s, { oldLockDir: old, run: async () => { s.write(fresh('new')); return { code: 0, timedOut: false, stderr: '' }; } });
  const real = fs.openSync; let hit = false;
  fs.openSync = (p, ...rest) => { if (!hit && String(p) === path.join(old, 'refresh.lock')) { hit = true; fs.rmdirSync(old); } return real(p, ...rest); };
  try { assert.strictEqual(await a.header(), 'Bearer ' + fresh('new')); } finally { fs.openSync = real; }
  assert.ok(hit); assert.ok(!fs.existsSync(old));
});
test('a refresh waits while an older window holds the old lock', async () => {
  const s = setup(dying()); const old = path.join(s.dir, 'old'); fs.mkdirSync(old); const lock = path.join(old, 'refresh.lock'); fs.writeFileSync(lock, '');
  setTimeout(() => { s.write(fresh('other')); fs.unlinkSync(lock); }, 250);
  const r = calls(); assert.strictEqual(await mk(s, { oldLockDir: old, run: r.run }).header(), 'Bearer ' + fresh('other'));
  assert.strictEqual(r.c.length, 0); assert.ok(!fs.existsSync(path.join(s.lockDir, 'refresh.lock')) && !fs.existsSync(lock));
});
test('a stale old lock is taken over, and a refresh that fails releases both', async () => {
  const s = setup(dying()); const old = path.join(s.dir, 'old'); fs.mkdirSync(old); const lock = path.join(old, 'refresh.lock');
  fs.writeFileSync(lock, ''); const t = new Date(Date.now() - 100_000); fs.utimesSync(lock, t, t);
  const a = mk(s, { oldLockDir: old, run: async () => ({ code: 1, timedOut: false, stderr: '' }) });
  await assert.rejects(a.header(), (e) => e.reason === 'refreshFailed');
  assert.ok(!fs.existsSync(lock) && !fs.existsSync(path.join(s.lockDir, 'refresh.lock')));
});
// An old folder this user can't write: an older version can't make its lock there either, so the old lock is passed
// over, and the refresh goes on under the new lock alone. A stale lock there can't be moved aside: the refresh never
// spins on it (it would hold the window's extension host).
const unwritable = { skip: process.getuid && process.getuid() === 0 }; // root writes into a 0500 folder all the same
test("an old lock folder that can't be written, holding a stale lock, is passed over: the refresh settles", unwritable, async () => {
  const s = setup(dying()); const old = path.join(s.dir, 'old'); fs.mkdirSync(old); const lock = path.join(old, 'refresh.lock');
  fs.writeFileSync(lock, 'an older window'); const t = new Date(Date.now() - 100_000); fs.utimesSync(lock, t, t);
  fs.chmodSync(old, 0o500);
  const held = [];
  const a = mk(s, { oldLockDir: old, lockPollMs: 10, run: async () => {
    held.push(fs.existsSync(path.join(s.lockDir, 'refresh.lock'))); s.write(fresh('new')); return { code: 0, timedOut: false, stderr: '' };
  } });
  try { assert.strictEqual(await a.header(), 'Bearer ' + fresh('new')); } finally { fs.chmodSync(old, 0o700); }
  assert.deepStrictEqual(held, [true], 'refreshed, under the new lock');
  assert.strictEqual(fs.readFileSync(lock, 'utf8'), 'an older window', "the old lock, which couldn't be moved, is as it was");
  assert.deepStrictEqual(fs.readdirSync(old), ['refresh.lock']);
  assert.ok(!fs.existsSync(path.join(s.lockDir, 'refresh.lock')), 'the new lock is released');
});
test("an old lock folder that can't be written, with no lock in it, is passed over too", unwritable, async () => {
  const s = setup(dying()); const old = path.join(s.dir, 'old'); fs.mkdirSync(old, { mode: 0o500 });
  const r = calls();
  try { await mk(s, { oldLockDir: old, run: r.run }).header(); } finally { fs.chmodSync(old, 0o700); }
  assert.strictEqual(r.c.length, 1); assert.deepStrictEqual(fs.readdirSync(old), []);
  assert.ok(!fs.existsSync(path.join(s.lockDir, 'refresh.lock')));
});
test("an old lock that can't be made or moved, by EACCES, EPERM, EROFS or ENOTDIR, is passed over", async () => {
  for (const code of ['EACCES', 'EPERM', 'EROFS', 'ENOTDIR']) {
    for (const call of ['openSync', 'renameSync']) {
      const s = setup(dying()); const old = path.join(s.dir, 'old'); fs.mkdirSync(old); const lock = path.join(old, 'refresh.lock');
      if (call === 'renameSync') { fs.writeFileSync(lock, ''); const t = new Date(Date.now() - 100_000); fs.utimesSync(lock, t, t); }
      const r = calls(); const real = fs[call];
      fs[call] = (p, ...rest) => { if (String(p) === lock) throw Object.assign(new Error(`${code}: ${call} ${p}`), { code }); return real(p, ...rest); };
      try { await mk(s, { oldLockDir: old, lockPollMs: 10, run: r.run }).header(); } finally { fs[call] = real; }
      assert.strictEqual(r.c.length, 1, `${code} on ${call}: refreshed`);
      assert.ok(!fs.existsSync(path.join(s.lockDir, 'refresh.lock')), `${code} on ${call}: the new lock is released`);
    }
  }
});
// Our own folder's stale lock that can't be moved aside, for a while: waited for, never spun on, then taken over
test("a stale lock in our folder that can't be moved aside is tried again after a wait", async () => {
  const s = setup(dying()); fs.mkdirSync(s.lockDir, { recursive: true }); const lock = path.join(s.lockDir, 'refresh.lock');
  fs.writeFileSync(lock, ''); const t = new Date(Date.now() - 100_000); fs.utimesSync(lock, t, t);
  const real = fs.renameSync, realOpen = fs.openSync; let tries = 0, opens = 0;
  fs.renameSync = (from, ...rest) => {
    if (String(from) === lock && ++tries <= 3) throw Object.assign(new Error('EBUSY: busy'), { code: 'EBUSY' });
    return real(from, ...rest);
  };
  fs.openSync = (p, ...rest) => { if (String(p) === lock) opens++; return realOpen(p, ...rest); };
  const timers = [];
  const realSetTimeout = global.setTimeout;
  global.setTimeout = (fn, ms, ...rest) => { timers.push(ms); return realSetTimeout(fn, ms, ...rest); };
  const r = calls();
  try { await mk(s, { lockPollMs: 7, run: r.run }).header(); } finally { fs.renameSync = real; fs.openSync = realOpen; global.setTimeout = realSetTimeout; }
  assert.strictEqual(r.c.length, 1); assert.strictEqual(tries, 4);
  assert.strictEqual(opens, 5, 'the first try, one after each of the three moves that failed, and one after the move');
  assert.strictEqual(timers.filter((ms) => ms === 7).length, opens - 1, 'a wait before each try again');
});
test('onUnauthorized forces a refresh even when exp looks fresh', async () => {
  const s = setup(fresh('old')); const c = [];
  const a = mk(s, { run: async (cmd) => { c.push(cmd); s.write(fresh('new')); return { code: 0, timedOut: false, stderr: '' }; } });
  assert.strictEqual(await a.header(), 'Bearer ' + fresh('old')); assert.strictEqual(c.length, 0);
  assert.strictEqual(await a.onUnauthorized(), true); assert.strictEqual(c.length, 1);
  assert.strictEqual(await a.header(), 'Bearer ' + fresh('new'));
});
test('onUnauthorized skips the command when another window already replaced the token', async () => {
  const s = setup(fresh('old')); const r = calls(); const a = mk(s, { run: r.run });
  await a.header(); s.write(fresh('other')); assert.strictEqual(await a.onUnauthorized(), true); assert.strictEqual(r.c.length, 0);
});
test('onUnauthorized with no command is false unless the file changed', async () => {
  const s = setup(fresh('old')); const a = mk(s, { refreshCommand: '' }); await a.header();
  assert.strictEqual(await a.onUnauthorized(), false); s.write(fresh('new')); assert.strictEqual(await a.onUnauthorized(), true);
});
test('runCommand kills a command that outlives the timeout', async () => {
  const t0 = Date.now(); const r = await runCommand('sleep 5', { timeoutMs: 200 });
  assert.strictEqual(r.timedOut, true); assert.ok(Date.now() - t0 < 1000);
});
test('runCommand does not wait for a background process holding stderr', async () => {
  const t0 = Date.now(); const r = await runCommand('(sleep 3 &); exit 0', { timeoutMs: 20000 });
  assert.strictEqual(r.code, 0); assert.strictEqual(r.timedOut, false); assert.ok(Date.now() - t0 < 1000);
  const t1 = Date.now(); const k = await runCommand('setsid sleep 3 & sleep 10', { timeoutMs: 200 });
  assert.strictEqual(k.timedOut, true); assert.ok(Date.now() - t1 < 1000);
});
test('a taken-over stale lock is not deleted by its former owner', async () => {
  const s = setup(dying()); const lock = path.join(s.lockDir, 'refresh.lock');
  let gateA, gateB, bStarted; const pa = new Promise((r) => { gateA = r; }), pb = new Promise((r) => { gateB = r; }), started = new Promise((r) => { bStarted = r; });
  const A = mk(s, { run: async () => { await pa; return { code: 0, timedOut: false, stderr: '' }; } });
  const B = mk(s, { lockStaleMs: 50, lockPollMs: 10, run: async () => { bStarted(); await pb; return { code: 0, timedOut: false, stderr: '' }; } });
  const ha = A.header(); await new Promise((r) => setTimeout(r, 20));
  const hb = B.header(); await started; // B has taken A's lock over as stale
  const bId = fs.readFileSync(lock, 'utf8');
  gateA(); await ha; // A releases
  assert.ok(fs.existsSync(lock)); assert.strictEqual(fs.readFileSync(lock, 'utf8'), bId);
  gateB(); await hb; assert.ok(!fs.existsSync(lock));
});
test('runCommand reports exit code and the tail of stderr', async () => {
  const r = await runCommand('echo bad >&2; exit 3', { timeoutMs: 5000 });
  assert.deepStrictEqual({ code: r.code, timedOut: r.timedOut }, { code: 3, timedOut: false }); assert.strictEqual(r.stderr.trim(), 'bad');
  assert.strictEqual((await runCommand('head -c 5000 /dev/zero | tr "\\0" x >&2', { timeoutMs: 5000 })).stderr.length, 2000);
  assert.strictEqual(REFRESH_MARGIN_S, 240);
});
test('the token never appears in error messages', async () => {
  const tok = 'SECRETTOK'; const errs = [];
  const s1 = setup(dying(tok)); const s2 = setup(dead(tok)); const s3 = setup(fresh(tok)); fs.writeFileSync(s3.file, '{not json ' + tok);
  for (const p of [mk(s1, { run: async () => ({ code: 2, timedOut: false, stderr: tok }) }).header(), mk(s2, { refreshCommand: '' }).header(), mk(s3).header()]) {
    try { await p; assert.fail('should throw'); } catch (e) { errs.push(String(e)); }
  }
  assert.strictEqual(errs.length, 3); for (const e of errs) assert.ok(!e.includes(tok) && !e.includes(dying(tok).split('.')[1]));
});

// ---- env / jira-mcp wrapper files
const WRAPPER = (tok, url = 'https://example.atlassian.net/') => `#!/bin/bash
# a comment
export JIRA_URL="${url}"
export JIRA_USERNAME=alex@example.com
JIRA_API_TOKEN='${tok}'
exec /home/u/.local/bin/mcp-atlassian "$@"
`;
function envSetup(text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-env-')); const file = path.join(dir, 'jira-mcp'); let n = 0;
  const write = (t) => { fs.writeFileSync(file, t); const d = new Date(Date.now() + 1000 * ++n); fs.utimesSync(file, d, d); };
  write(text);
  return { dir, file, lockDir: path.join(dir, 'locks'), write };
}
const mkf = (s, o = {}) => createFileAuth({ file: s.file, refreshCommand: 'your-login --refresh', lockDir: s.lockDir, now: () => NOW, ...o });

test('env file: export, quotes and comments parsed; basic header; urls from JIRA_URL', async () => {
  const s = envSetup(WRAPPER('abc123')); const r = calls(); const a = mkf(s, { run: r.run });
  assert.strictEqual(await a.header(), 'Basic ' + Buffer.from('alex@example.com:abc123').toString('base64'));
  assert.strictEqual(a.baseUrl(), 'https://example.atlassian.net'); assert.strictEqual(a.siteUrl(), 'https://example.atlassian.net');
  assert.strictEqual(a.kind, 'envFile'); assert.strictEqual(a.describe(), 'token file');
  assert.strictEqual(r.c.length, 0, 'the refresh command never runs');
});
test('env file: a change on disk is picked up', async () => {
  const s = envSetup(WRAPPER('one')); const a = mkf(s);
  await a.header(); s.write(WRAPPER('two', 'https://other.atlassian.net'));
  assert.strictEqual(await a.header(), 'Basic ' + Buffer.from('alex@example.com:two').toString('base64'));
  assert.strictEqual(a.siteUrl(), 'https://other.atlassian.net');
});
test('env file: a missing name or missing file is SignInNeeded', async () => {
  const s = envSetup('export JIRA_URL=https://example.atlassian.net\nJIRA_USERNAME=a@example.com\n');
  const a = mkf(s);
  await assert.rejects(a.header(), (e) => e instanceof SignInNeeded && e.reason === 'envFile');
  assert.throws(() => a.siteUrl(), (e) => e instanceof SignInNeeded);
  const b = mkf({ ...s, file: path.join(s.dir, 'nope') });
  await assert.rejects(b.header(), (e) => e instanceof SignInNeeded && e.reason === 'none');
});
test('a JSON file still takes the OAuth path, even after leading blank lines', async () => {
  const s = setup(fresh()); const a = mkf(s);
  assert.strictEqual(await a.header(), 'Bearer ' + fresh()); assert.strictEqual(a.kind, 'tokenFile');
  assert.strictEqual(a.baseUrl(), 'https://api.atlassian.com/ex/jira/cloud-1');
  fs.writeFileSync(s.file, '\n  ' + fs.readFileSync(s.file, 'utf8')); const t = new Date(Date.now() + 99000); fs.utimesSync(s.file, t, t);
  assert.strictEqual(await a.header(), 'Bearer ' + fresh());
});
test('env file: onUnauthorized is true only when the token changed since the rejected one', async () => {
  const s = envSetup(WRAPPER('one')); const r = calls(); const a = mkf(s, { run: r.run });
  await a.header();
  assert.strictEqual(await a.onUnauthorized(), false);
  s.write(WRAPPER('two')); assert.strictEqual(await a.onUnauthorized(), true);
  assert.strictEqual(await a.header(), 'Basic ' + Buffer.from('alex@example.com:two').toString('base64'));
  assert.strictEqual(await a.onUnauthorized(), false);
  assert.strictEqual(r.c.length, 0);
});
test('env file: the token never appears in an error', async () => {
  const s = envSetup('JIRA_URL=https://example.atlassian.net\nJIRA_API_TOKEN=SECRETTOK\n'); const a = mkf(s);
  await assert.rejects(a.header(), (e) => { assert.ok(!String(e).includes('SECRETTOK') && !(e.stack || '').includes('SECRETTOK') && !e.reason.includes('SECRETTOK')); return true; });
});

test('wikiBaseUrl per sign-in kind', () => {
  assert.strictEqual(createApiTokenAuth({ site: 'https://example.atlassian.net/', email: 'a@example.com', token: 't' }).wikiBaseUrl(), 'https://example.atlassian.net/wiki');
  assert.strictEqual(mk(setup(fresh())).wikiBaseUrl(), 'https://api.atlassian.com/ex/confluence/cloud-1/wiki');
  assert.strictEqual(mkf(envSetup(WRAPPER('tok'))).wikiBaseUrl(), 'https://example.atlassian.net/wiki');
  assert.strictEqual(mkf(setup(fresh())).wikiBaseUrl(), 'https://api.atlassian.com/ex/confluence/cloud-1/wiki');
});
const putScope = (s, scope) => fs.writeFileSync(s.file, JSON.stringify({ ...JSON.parse(fs.readFileSync(s.file, 'utf8')), scope }));
const withScope = (scope) => { const s = setup(fresh()); putScope(s, scope); return mk(s); };
test('confluenceAccess reads the token file scope', () => {
  assert.strictEqual(withScope(undefined).confluenceAccess(), 'none');
  assert.strictEqual(withScope('read:jira-work').confluenceAccess(), 'none');
  assert.strictEqual(withScope('read:jira-work read:page:confluence').confluenceAccess(), 'read');
  assert.strictEqual(withScope('read:jira-work read:page:confluence write:page:confluence').confluenceAccess(), 'full');
  assert.strictEqual(createApiTokenAuth({ site: 'https://example.atlassian.net', email: 'a@example.com', token: 't' }).confluenceAccess(), 'full');
  assert.strictEqual(mkf(envSetup(WRAPPER('tok'))).confluenceAccess(), 'full');
  assert.strictEqual(mkf(setup(fresh())).confluenceAccess(), 'none');
});
test("confluenceFiles: whether Confluence's files may be read, by the token file's scope as it is now; an API token may", () => {
  assert.strictEqual(withScope(undefined).confluenceFiles(), false);
  assert.strictEqual(withScope('read:page:confluence write:page:confluence read:attachment:confluence.more').confluenceFiles(), false);
  assert.strictEqual(withScope('read:page:confluence read:attachment:confluence offline_access').confluenceFiles(), true);
  const s = setup(fresh()); putScope(s, 'read:page:confluence');
  const a = mkf(s);
  assert.strictEqual(a.confluenceFiles(), false);
  putScope(s, 'read:page:confluence read:attachment:confluence');   // signed in again
  assert.strictEqual(a.confluenceFiles(), true);
  assert.strictEqual(createApiTokenAuth({ site: 'https://example.atlassian.net', email: 'a@example.com', token: 't' }).confluenceFiles(), true);
  assert.strictEqual(mkf(envSetup(WRAPPER('tok'))).confluenceFiles(), true);
});

// ---- a file that Agentic Works keeps (note 140): kept_by stands where the long-lived token was. The part never renews
// such a sign-in itself: it asks the keeper, through the service `signIns`, and then reads the file again.
const left = (secs, tag) => jwt(NOW / 1000 + secs, tag);
const REST = { cloud_id: 'cloud-1', jira_url: 'https://example.atlassian.net', token_type: 'Bearer' };
const kept = (token, more) => ({ access_token: token, kept_by: { app: 'Acme Works', id: 'i1' }, ...REST, ...more });
const whole = (token, more) => ({ access_token: token, refresh_token: 'r', ...REST, ...more });
const turn = () => new Promise((r) => setImmediate(r));

/**
 * An auth for a file with `data`, and a stand-in for the keeper: answer(put) is what it does and says, where put(data)
 * writes the file anew. `asked` has each question, `waits` the length of each wait, and onWait(n, put) is what comes
 * about in the n-th. The refresh command fails whatever ran it, unless the test gives one.
 */
function keeping(data, answer, { make = mk, onWait = () => {}, ...o } = {}) {
  const s = setup(fresh()), asked = [], waits = []; let n = 100;
  const put = (d) => { fs.writeFileSync(s.file, JSON.stringify(d)); const t = new Date(Date.now() + 1000 * ++n); fs.utimesSync(s.file, t, t); };
  put(data);
  const renew = async (file, how) => {
    // the keeper takes the part's lock as well: asked under it, it would wait for the part, and the part for it
    const locked = fs.existsSync(path.join(s.lockDir, 'refresh.lock'));
    asked.push(file !== s.file ? 'about another file' : locked ? 'under the lock' : how);
    return answer(put);
  };
  const a = make(s, { run: async () => { throw new Error('the refresh command ran'); }, signIns: () => ({ renew }),
    wait: async (ms) => { waits.push(ms); onWait(waits.length, put); }, ...o });
  return { ...s, a, asked, waits, put };
}
/** The same, with the file's token handed out, for the service to refuse. */
async function refusing(...a) { const k = keeping(...a); await k.a.header(); return k; }
const says = (how, data) => (put) => { if (data) put(data); return { how, app: 'Acme Works' }; };

/** What it fails with: a SignInNeeded's reason, else the error's name. No token is in it. */
async function failure(p) {
  const e = await p.then(() => { throw new Error('it went through'); }, (err) => err);
  assert.ok(!`${e.stack} ${JSON.stringify(e)}`.includes('.sig'), 'a token in the error');
  return e instanceof SignInNeeded ? e.reason : e.name;
}

test('kept file: 241 s left, its token is used and nobody is asked; 240 s, the keeper is, and the token then in the file is used', async () => {
  const k = keeping(kept(left(241)), says('fresh'));
  assert.strictEqual(await k.a.header(), 'Bearer ' + left(241)); assert.deepStrictEqual(k.asked, []);
  const d = keeping(kept(left(240)), says('fresh', kept(fresh('new'))));
  assert.strictEqual(await d.a.header(), 'Bearer ' + fresh('new')); assert.deepStrictEqual(d.asked, [{}]);
  assert.strictEqual(await d.a.header(), 'Bearer ' + fresh('new')); assert.strictEqual(d.asked.length, 1, 'asked once');
  assert.ok(!fs.existsSync(d.lockDir), "the part's own lock is never taken for it: the keeper may hold it");
});
test('kept file: offline is not signed out', async () => {
  const offline = [says('offline'), () => { throw new Error('boom'); }, says('some new answer'), () => ({}), () => undefined];
  for (const answer of offline) {
    assert.strictEqual(await keeping(kept(dying()), answer).a.header(), 'Bearer ' + dying(), 'good for a minute still');
    for (const token of [left(0), dead(), undefined]) {
      const k = keeping(kept(token), answer);
      assert.strictEqual(await failure(k.a.header()), 'Offline'); assert.deepStrictEqual(k.asked, [{}]); assert.deepStrictEqual(k.waits, []);
    }
  }
  // a ticket's tab shows the error's own words
  await assert.rejects(keeping(kept(dead()), says('offline')).a.header(), { message: "The sign-in can't be renewed just now; try again" });
});
test('kept file: a token the keeper calls fresh is used, though it has ended by this clock', async () => {
  const k = keeping(kept(dead()), says('fresh'));
  assert.strictEqual(await k.a.header(), 'Bearer ' + dead()); assert.deepStrictEqual(k.asked, [{}]);
  assert.strictEqual(await failure(keeping(kept(), says('fresh')).a.header()), 'refreshFailed', 'none in the file at all');
});
test('kept file: refused, a closed keyring and a storage that is not read sign out, once the token has ended', async () => {
  for (const [how, reason] of [['refused', 'refreshFailed'], ['closed', 'keyringClosed'], ['unread', 'storageUnread']]) {
    assert.strictEqual(await keeping(kept(dying()), says(how)).a.header(), 'Bearer ' + dying(), how);
    for (const token of [dead(), undefined]) {
      const k = keeping(kept(token), says(how));
      assert.strictEqual(await failure(k.a.header()), reason, how); assert.deepStrictEqual(k.asked, [{}]); assert.deepStrictEqual(k.waits, []);
    }
  }
});

// Another install keeps it, or this one has no keeper: nobody here can renew it, so the file is watched for a while
const ELSEWHERE = [['another install', {}], ['no service', { signIns: () => undefined }], ['none given', { signIns: undefined }]];
test('kept file, elsewhere: a token with time left is used at once', async () => {
  for (const [who, o] of ELSEWHERE) {
    const k = keeping(kept(dying()), says('elsewhere'), o);
    assert.strictEqual(await k.a.header(), 'Bearer ' + dying(), who); assert.deepStrictEqual(k.waits, [], who);
  }
});
test('kept file, elsewhere: with none, the file is read once a second for 20 s, and then it says who keeps it', async () => {
  for (const [who, o] of ELSEWHERE) for (const token of [dead(), undefined]) {
    const k = keeping(kept(token), says('elsewhere'), o);
    assert.strictEqual(await failure(k.a.header()), 'keptElsewhere', who); assert.deepStrictEqual(k.waits, Array(20).fill(1000), who);
  }
});
test('kept file, elsewhere: a new token is used as soon as it is in the file', async () => {
  for (const at of [1, 7, 20]) {
    const k = keeping(kept(dead('old')), says('elsewhere'), { onWait: (n, put) => { if (n === at) put(kept(dying('new'))); else if (n < at) put(kept(dead(`old-${n}`))); } });
    assert.strictEqual(await k.a.header(), 'Bearer ' + dying('new')); assert.strictEqual(k.waits.length, at);
  }
});
test('kept file, elsewhere: a sign-in made meanwhile is used at once, or goes its own way when its token has ended', async () => {
  const k = keeping(kept(dead('old')), says('elsewhere'), { onWait: (n, put) => { if (n === 2) put(whole(dying('signed in'))); } });
  assert.strictEqual(await k.a.header(), 'Bearer ' + dying('signed in')); assert.strictEqual(k.waits.length, 2);
  let ran = 0;
  const d = keeping(kept(dead('old')), says('elsewhere'), { onWait: (n, put) => { if (n === 2) put(whole(dead('signed in'))); },
    run: async () => { ran++; d.put(whole(fresh('new'))); return { code: 0, timedOut: false, stderr: '' }; } });
  assert.strictEqual(await d.a.header(), 'Bearer ' + fresh('new')); assert.strictEqual(d.waits.length, 2); assert.strictEqual(ran, 1);
});
test('kept file, elsewhere: one that goes, or is half written, while it is waited for is no sign-in, as at any other time', async () => {
  for (const change of [(k) => fs.unlinkSync(k.file), (k) => fs.writeFileSync(k.file, '{"access_token":"h.')]) {
    const k = keeping(kept(dead()), says('elsewhere'), { onWait: (n) => { if (n === 3) change(k); } });
    assert.strictEqual(await failure(k.a.header()), 'none'); assert.strictEqual(k.waits.length, 3, 'the wait ends there');
  }
});

test('kept file: whole again by the time it is asked about, it goes the way it goes today, refresh command and all', async () => {
  const used = keeping(kept(dead('old')), says('none', whole(fresh('put back'))));
  assert.strictEqual(await used.a.header(), 'Bearer ' + fresh('put back'));
  const ran = [];
  const k = keeping(kept(dead('old')), says('none', whole(dying('put back'))), { run: async (cmd) => { ran.push(cmd); return { code: 0, timedOut: false, stderr: '' }; } });
  assert.strictEqual(await k.a.header(), 'Bearer ' + dying('put back')); await k.a.header();
  assert.deepStrictEqual(ran, ['your-login --refresh'], 'not once more while the token has time left'); assert.deepStrictEqual(k.asked, [{}]);
  const failed = keeping(kept(dead('old')), says('none', whole(dead('put back'))), { run: async () => ({ code: 1, timedOut: false, stderr: '' }) });
  assert.strictEqual(await failure(failed.a.header()), 'refreshFailed');
  assert.strictEqual(await failure(keeping(kept(dead('old')), says('none', whole(dead('put back'))), { refreshCommand: '' }).a.header()), 'expired');
  const gone = keeping(kept(dead('old')), () => { fs.unlinkSync(gone.file); return { how: 'none', app: '' }; });
  assert.strictEqual(await failure(gone.a.header()), 'none', 'the file has gone: the tool was signed out');
});
test('kept file: a new sign-in is in it by the time the keeper has answered: its token is used, whatever the file had before', async () => {
  for (const [had, token] of [['none, as after a refusal', undefined], ['one that has ended', dead('old')], ['one good for a minute', dying('old')]]) {
    const k = keeping(kept(token), says('none', whole(fresh('signed in'))), { refreshCommand: '' });
    assert.strictEqual(await k.a.header(), 'Bearer ' + fresh('signed in'), had); assert.deepStrictEqual(k.asked, [{}], had);
  }
});
test('kept file: taken over again right after it was put back, it is as fresh, and nobody is asked twice', async () => {
  const k = keeping(kept(dead('old')), says('none', kept(dead('again'))));
  assert.strictEqual(await k.a.header(), 'Bearer ' + dead('again')); assert.deepStrictEqual(k.asked, [{}]);
  assert.strictEqual(await failure(keeping(kept(dead('old')), says('none', kept())).a.header()), 'refreshFailed');
});

test('kept file: a refused token is asked about by name, and it is worth another try only with another one in the file', async () => {
  for (const refreshCommand of ['your-login --refresh', '']) {
    const k = await refusing(kept(fresh('old')), says('fresh', kept(fresh('new'))), { refreshCommand });
    assert.strictEqual(await k.a.onUnauthorized(), true); assert.deepStrictEqual(k.asked, [{ refused: fresh('old') }]);
    assert.strictEqual(await k.a.header(), 'Bearer ' + fresh('new'));
    for (const how of ['fresh', 'none']) for (const same of [undefined, kept()]) {
      assert.strictEqual(await (await refusing(kept(fresh('old')), says(how, same), { refreshCommand })).a.onUnauthorized(), false, how);
    }
  }
  for (const how of ['offline', 'refused', 'closed', 'unread', 'elsewhere', 'none']) {
    assert.strictEqual(await (await refusing(kept(fresh('old')), says(how, kept(fresh('new'))))).a.onUnauthorized(), true, how);
  }
});
test('kept file: a refused token, and no other to be had: offline is not signed out, and the rest says why it is', async () => {
  for (const [how, reason] of [['offline', 'Offline'], ['refused', 'refreshFailed'], ['closed', 'keyringClosed'], ['unread', 'storageUnread']]) {
    for (const same of [undefined, kept()]) {
      const k = await refusing(kept(fresh('old')), says(how, same));
      assert.strictEqual(await failure(k.a.onUnauthorized()), reason, how); assert.deepStrictEqual(k.asked, [{ refused: fresh('old') }]);
    }
  }
  assert.strictEqual(await failure((await refusing(kept(fresh('old')), () => { throw new Error('boom'); })).a.onUnauthorized()), 'Offline');
});
// Two requests are out with one token, and the second's 401 comes once the first has had that token renewed
test('kept file: a late 401 is about the token its own request was sent with, so it is tried again with the new one', async () => {
  for (const make of [mk, mkf]) {
    let renewed = false;   // the keeper renews once for a refused token: asked again, it knows of no better one
    const k = keeping(kept(fresh('one')), (put) => { if (!renewed) { renewed = true; put(kept(fresh('two'))); } return { how: 'fresh', app: 'Acme Works' }; }, { make });
    const sent = await k.a.header(); assert.strictEqual(await k.a.header(), sent);
    assert.strictEqual(await k.a.onUnauthorized(sent), true); assert.strictEqual(await k.a.header(), 'Bearer ' + fresh('two'));
    assert.strictEqual(await k.a.onUnauthorized(sent), true, 'the late one'); assert.strictEqual(await k.a.onUnauthorized('Bearer ' + fresh('two')), false, "the new one's own");
    assert.deepStrictEqual(k.asked, [{ refused: fresh('one') }, { refused: fresh('one') }, { refused: fresh('two') }]);
  }
});
test('and so in a file taken over while the part waits for its lock, or put back whole while the keeper is asked', async () => {
  const k = keeping(whole(fresh('one')), says('fresh'), { lockPollMs: 2 }), sent = await k.a.header();
  k.put(whole(fresh('two'))); await k.a.header();
  assert.strictEqual(await takenOver(k, kept(fresh('two')), () => k.a.onUnauthorized(sent)), true); assert.deepStrictEqual(k.asked, [{ refused: fresh('one') }]);
  const back = keeping(kept(fresh('one')), says('none', whole(fresh('two'))), { refreshCommand: '' }); await back.a.header();
  back.put(kept(fresh('two'))); await back.a.header();
  assert.strictEqual(await back.a.onUnauthorized(sent), true); assert.deepStrictEqual(back.asked, [{ refused: fresh('one') }]);
});
test("a file nobody keeps goes by the token handed out last, whatever a refused request was sent with, as it does today", async () => {
  for (const make of [mk, mkf]) for (const sent of [undefined, fresh('one'), fresh('two')].map((t) => t && 'Bearer ' + t)) {
    const out = async (o) => { const k = keeping(whole(fresh('one')), says('fresh'), { make, ...o }); await k.a.header(); k.put(whole(fresh('two'))); await k.a.header(); return k; };
    const ran = [], k = await out({ run: async () => { ran.push(1); return { code: 0, timedOut: false, stderr: '' }; } });
    assert.strictEqual(await k.a.onUnauthorized(sent), true); assert.strictEqual(ran.length, 1); assert.deepStrictEqual(k.asked, []);
    const none = await out({ refreshCommand: '' });
    assert.strictEqual(await none.a.onUnauthorized(sent), false); assert.deepStrictEqual(none.asked, []);
  }
});
test("kept file, elsewhere: a refused token that hasn't ended isn't waited for; one that has is", async () => {
  for (const [who, o] of ELSEWHERE) {
    const k = await refusing(kept(fresh('old')), says('elsewhere'), o);
    assert.strictEqual(await k.a.onUnauthorized(), false, who); assert.deepStrictEqual(k.waits, [], who);
    let t = NOW;   // it ends once it has been handed out
    const ended = await refusing(kept(left(300)), says('elsewhere'), { ...o, now: () => t });
    t += 300_000;
    assert.strictEqual(await failure(ended.a.onUnauthorized()), 'keptElsewhere', who); assert.strictEqual(ended.waits.length, 20, who);
  }
  const k = await refusing(kept(fresh('old')), says('elsewhere', kept()), { onWait: (n, put) => { if (n === 3) put(kept(fresh('new'))); } });
  assert.strictEqual(await k.a.onUnauthorized(), true); assert.strictEqual(k.waits.length, 3);
});
test('kept file: a refused token, and the file whole again by then: the way it goes today', async () => {
  const run = (k, ran) => async () => { ran.push(1); k().put(whole(fresh('new'))); return { code: 0, timedOut: false, stderr: '' }; };
  const ran = [], k = await refusing(kept(fresh('old')), says('none', whole(fresh('old'))), { run: run(() => k, ran) });
  assert.strictEqual(await k.a.onUnauthorized(), true); assert.strictEqual(ran.length, 1); assert.strictEqual(await k.a.header(), 'Bearer ' + fresh('new'));
  const same = await refusing(kept(fresh('old')), says('none', whole(fresh('old'))), { refreshCommand: '' });
  assert.strictEqual(await same.a.onUnauthorized(), false);
  const other = await refusing(kept(fresh('old')), says('none', whole(fresh('put back'))), { refreshCommand: '' });
  assert.strictEqual(await other.a.onUnauthorized(), true);
});

/** A keeper that answers when the test says so, with next(answer): there is one question then, never two at once. */
function byHand() {
  const waiting = [];
  return {
    answer: (put) => new Promise((r) => waiting.push((a) => r(a(put)))),
    async next(a) { await turn(); assert.strictEqual(waiting.length, 1, 'one question at a time'); waiting.shift()(a); await turn(); },
  };
}
test('kept file: requests at once share one question and one wait', async () => {
  const k = keeping(kept(dying('old')), says('fresh', kept(fresh('new'))));
  assert.deepStrictEqual(await Promise.all([k.a.header(), k.a.header(), k.a.header()]), Array(3).fill('Bearer ' + fresh('new')));
  assert.deepStrictEqual(k.asked, [{}]);
  let late;
  const w = keeping(kept(dead()), says('elsewhere'), { onWait: (n) => { if (n === 5) late = failure(w.a.header()); } });
  assert.deepStrictEqual(await Promise.all([failure(w.a.header()), failure(w.a.header())]), ['keptElsewhere', 'keptElsewhere']);
  assert.strictEqual(await late, 'keptElsewhere'); assert.strictEqual(w.waits.length, 20, 'one that came while they waited waits with them');
  assert.strictEqual(await failure(w.a.header()), 'keptElsewhere'); assert.strictEqual(w.waits.length, 40, 'and a later one anew');
});
test('kept file: a refused token never takes the answer to a question that was about none', async () => {
  const old = dying('old'), hand = byHand(), k = keeping(kept(old), hand.answer);
  const first = k.a.header(); await hand.next(says('fresh')); assert.strictEqual(await first, 'Bearer ' + old);
  const plain = k.a.header(), refused = [k.a.onUnauthorized(), k.a.onUnauthorized()];
  await hand.next(says('fresh')); assert.strictEqual(await plain, 'Bearer ' + old);
  // the two that were refused share the next question, and one that only needs a token takes its answer too
  const late = k.a.header();
  await hand.next(says('fresh', kept(fresh('new'))));
  assert.deepStrictEqual(await Promise.all([...refused, late]), [true, true, 'Bearer ' + fresh('new')]);
  assert.deepStrictEqual(k.asked, [{}, {}, { refused: old }]);
});
test("kept file: nor the answer to one about another's", async () => {
  const hand = byHand(), k = keeping(kept(fresh('one')), hand.answer);
  await k.a.header(); const one = k.a.onUnauthorized(); await turn();
  k.put(kept(fresh('two'))); assert.strictEqual(await k.a.header(), 'Bearer ' + fresh('two')); const two = k.a.onUnauthorized();
  await hand.next(says('fresh')); assert.strictEqual(await one, true);
  await hand.next(says('fresh', kept(fresh('three')))); assert.strictEqual(await two, true);
  assert.deepStrictEqual(k.asked, [{ refused: fresh('one') }, { refused: fresh('two') }]);
});
test('kept file: two refused tokens that wait for the same question each have their own after it', async () => {
  const old = dying('old'), hand = byHand(), k = keeping(kept(old), hand.answer);
  const first = k.a.header(); await hand.next(says('fresh')); await first;
  const plain = k.a.header(), one = k.a.onUnauthorized(); await turn();
  k.put(kept(fresh('two'))); await k.a.header(); const two = k.a.onUnauthorized();
  await hand.next(says('fresh')); await plain;
  await hand.next(says('fresh')); assert.strictEqual(await one, true);
  await hand.next(says('fresh')); assert.strictEqual(await two, false, "no other than the one refused, whatever the first one's answer was");
  assert.deepStrictEqual(k.asked, [{}, {}, { refused: old }, { refused: fresh('two') }]);
});
test('kept file: the service may come later, and is asked from then on', async () => {
  let service; const k = keeping(kept(dying('old')), says('fresh', kept(fresh('new'))), { signIns: () => service });
  assert.strictEqual(await k.a.header(), 'Bearer ' + dying('old'));
  const asked = []; service = { renew: async (...a) => { asked.push(a); k.put(kept(fresh('new'))); return { how: 'fresh', app: '' }; } };
  assert.strictEqual(await k.a.header(), 'Bearer ' + fresh('new')); assert.deepStrictEqual(asked, [[k.file, {}]]);
});

// He asked himself, by Refresh or Sign In: what is wrong is said at once, and no request has to find it out again
test('renewNow: the keeper is asked as by the user, and says at once why there is no token to use', async () => {
  for (const make of [mk, mkf]) {
    for (const [how, reason] of [['refused', 'refreshFailed'], ['closed', 'keyringClosed'], ['unread', 'storageUnread'], ['elsewhere', 'keptElsewhere'], ['offline', 'Offline']]) {
      for (const token of [left(0), dead(), undefined]) {
        const k = keeping(kept(token), says(how), { make });
        assert.strictEqual(await failure(k.a.renewNow()), reason, how); assert.deepStrictEqual(k.asked, [{ byUser: true }]); assert.deepStrictEqual(k.waits, [], how);
      }
      const k = keeping(kept(dying()), says(how), { make }); await k.a.renewNow();   // good for a minute still
      assert.deepStrictEqual(k.asked, [{ byUser: true }], how); assert.deepStrictEqual(k.waits, [], how);
    }
    for (const [who, o] of ELSEWHERE) {
      const k = keeping(kept(dead()), says('elsewhere'), { make, ...o });
      assert.strictEqual(await failure(k.a.renewNow()), 'keptElsewhere', who); assert.deepStrictEqual(k.waits, [], who);
    }
  }
});
test('renewNow: a new token in the file, one that only this clock has ended, or a whole sign-in by then: nothing to say', async () => {
  for (const make of [mk, mkf]) for (const [answer, token] of [[says('fresh', kept(fresh('new'))), fresh('new')], [says('offline', kept(fresh('new'))), fresh('new')],
    [says('fresh'), dead('old')], [says('none', whole(fresh('put back'))), fresh('put back')]]) {
    const k = keeping(kept(dead('old')), answer, { make });
    await k.a.renewNow(); assert.deepStrictEqual(k.asked, [{ byUser: true }]); assert.strictEqual(await k.a.header(), 'Bearer ' + token);
  }
});
test('renewNow: while the token has more left than any request asks for, or says no end, the keeper is not asked, as it may take 20 s to answer', async () => {
  for (const make of [mk, mkf]) {
    for (const token of [left(241), 'no-end']) {
      const k = keeping(kept(token), says('fresh'), { make });
      await k.a.renewNow(); assert.strictEqual(await k.a.header(), 'Bearer ' + token); assert.deepStrictEqual(k.asked, []);
    }
    const due = keeping(kept(left(240)), says('fresh', kept(fresh('new'))), { make });
    await due.a.renewNow(); assert.strictEqual(await due.a.header(), 'Bearer ' + fresh('new')); assert.deepStrictEqual(due.asked, [{ byUser: true }]);
  }
});
test("renewNow: nobody is asked for a file nobody keeps, an env file or one that isn't there, and no command is run", async () => {
  for (const make of [mk, mkf]) for (const data of [whole(dead()), whole(fresh()), { ...REST, access_token: dead() }]) {
    const k = keeping(data, says('refused'), { make }); await k.a.renewNow(); assert.deepStrictEqual(k.asked, []);
    fs.unlinkSync(k.file); await k.a.renewNow(); assert.deepStrictEqual(k.asked, []);
  }
  const asked = [], env = mkf(envSetup(WRAPPER('tok')), { signIns: () => ({ renew: async () => { asked.push(1); return { how: 'refused' }; } }) });
  await env.renewNow(); await env.header(); await env.renewNow(); assert.deepStrictEqual(asked, []);
});
test("renewNow has a question of its own: the answer to a poll's may be only that the keeper waits out a gap", async () => {
  let release; const held = new Promise((r) => { release = r; });
  const k = keeping(kept(dead('old')), (put) => (k.asked.at(-1).byUser ? says('fresh', kept(fresh('new')))(put) : held.then(() => says('offline')(put))));
  const poll = k.a.header(); await turn(); await k.a.renewNow();
  assert.deepStrictEqual(k.asked, [{}, { byUser: true }]); assert.strictEqual(await k.a.header(), 'Bearer ' + fresh('new'));
  release(); assert.strictEqual(await poll, 'Bearer ' + fresh('new'));
});

// It counts as offline, so nobody would learn of it otherwise. What its message says may be more than a log may have
test("a fault of the keeper's own is told, by its code or name and with what was asked; and that it has answered again", async () => {
  const told = [], secret = fresh('old'), failing = (e, token) => keeping(kept(token), () => { throw e; }, { keeperFault: (...a) => told.push(a) });
  for (const [e, fault] of [[Object.assign(new Error(secret), { code: 'EACCES' }), 'EACCES'], [new TypeError(secret), 'TypeError'], [secret, 'no code'], [undefined, 'no code']]) {
    told.length = 0;
    assert.strictEqual(await failure(failing(e, dead()).a.header()), 'Offline'); assert.strictEqual(await failure(failing(e, dead()).a.renewNow()), 'Offline');
    const k = failing(e, secret); await k.a.header(); assert.strictEqual(await failure(k.a.onUnauthorized()), 'Offline');
    assert.deepStrictEqual(told, [[fault, 'for a token'], [fault, 'by the user'], [fault, 'about a refused token']]);
  }
  told.length = 0;
  for (const answer of ['fresh', 'offline', 'refused']) await keeping(kept(dying()), says(answer), { keeperFault: (...a) => told.push(a) }).a.header();
  await keeping(kept(dying()), says(''), { signIns: () => undefined, keeperFault: (...a) => told.push(a) }).a.header();
  assert.deepStrictEqual(told, Array(4).fill([null]));
});

// The keeper takes a sign-in over under the part's own lock, so the part may find the file kept once it has that lock
/** Holds the part's lock while `ask` begins; then the file has `data`, and the lock is free. */
async function takenOver(k, data, ask) {
  fs.mkdirSync(k.lockDir, { recursive: true }); const lock = path.join(k.lockDir, 'refresh.lock'); fs.writeFileSync(lock, 'the keeper');
  const p = ask(); k.put(data); fs.unlinkSync(lock);   // what it asks waits for the lock from its first step on
  try { return await p; } finally { assert.ok(!fs.existsSync(lock), 'the lock is let go'); }
}
test("a file taken over while the part waits for its lock: the command isn't run, and the keeper is asked without the lock", async () => {
  const k = keeping(whole(dying('old')), says('fresh', kept(fresh('new'))), { lockPollMs: 2 });
  assert.strictEqual(await takenOver(k, kept(dying('old')), () => k.a.header()), 'Bearer ' + fresh('new')); assert.deepStrictEqual(k.asked, [{}]);
  const renewed = keeping(whole(dying('old')), says('fresh'), { lockPollMs: 2 });
  assert.strictEqual(await takenOver(renewed, kept(fresh('new')), () => renewed.a.header()), 'Bearer ' + fresh('new')); assert.deepStrictEqual(renewed.asked, [], 'renewed already');
  const none = keeping(whole(dead('old')), says('closed'), { lockPollMs: 2 });
  assert.strictEqual(await failure(takenOver(none, kept(dead('old')), () => none.a.header())), 'keyringClosed');
});
test('and so with a refused token', async () => {
  for (const [answer, worth] of [[says('fresh', kept(fresh('new'))), true], [says('fresh'), false], [says('none', whole(fresh('put back'))), true]]) {
    const k = await refusing(whole(fresh('old')), answer, { lockPollMs: 2 });
    assert.strictEqual(await takenOver(k, kept(fresh('old')), () => k.a.onUnauthorized()), worth); assert.deepStrictEqual(k.asked, [{ refused: fresh('old') }]);
  }
});

// Everybody's case: another window's refresh command is writing the file, under the lock, just as this one's 401 comes
test("a file nobody keeps, half written by another window's refresh as a 401 comes: the lock is waited for, and nobody is signed out", async () => {
  for (const make of [mk, mkf]) for (const halfWritten of [(k) => fs.writeFileSync(k.file, '{"access_token":"h.'), (k) => fs.unlinkSync(k.file)]) {
    const k = keeping(whole(fresh('one')), says('fresh'), { make, lockPollMs: 2 }), sent = await k.a.header();
    assert.strictEqual(await takenOver(k, whole(fresh('two')), () => { halfWritten(k); return k.a.onUnauthorized(sent); }), true);
    assert.strictEqual(await k.a.header(), 'Bearer ' + fresh('two')); assert.deepStrictEqual(k.asked, []);
  }
});

test("kept file: when the token ends is what the sign-in says itself, in seconds, or else the token", async () => {
  const at = (secs) => NOW / 1000 + secs;
  const asks = async (data) => { const k = keeping(data, says('fresh')); await k.a.header(); return k.asked.length > 0; };
  assert.strictEqual(await asks(kept('access-1', { expires_at: at(240) })), true); assert.strictEqual(await asks(kept('access-1', { expires_at: at(241) })), false);
  assert.strictEqual(await asks(kept(fresh(), { expires_at: at(240) })), true); assert.strictEqual(await asks(kept(dying(), { expires_at: at(241) })), false);
  // milliseconds, as some tool may write, or no number: the token's own end
  for (const expires_at of [NOW, 1e11, String(at(3600)), null]) {
    assert.strictEqual(await asks(kept(dying(), { expires_at })), true); assert.strictEqual(await asks(kept(fresh(), { expires_at })), false);
  }
  const k = keeping(whole(fresh(), { expires_at: at(-60) }), says('fresh'));
  assert.strictEqual(await k.a.header(), 'Bearer ' + fresh(), "in a file that isn't kept only the token counts, as it does today");
});
test("a file that isn't kept never reaches the keeper", async () => {
  for (const kept_by of [undefined, null, true, 'i1', {}, [], { app: 'Acme Works' }, { app: 'Acme Works', id: '' }, { app: 'Acme Works', id: 5 }]) {
    const ran = [], k = keeping({ ...REST, access_token: dying('old'), kept_by }, says('fresh'), { run: async (cmd) => { ran.push(cmd); return { code: 0, timedOut: false, stderr: '' }; } });
    assert.strictEqual(await k.a.header(), 'Bearer ' + dying('old')); assert.strictEqual(await k.a.onUnauthorized(), true); assert.strictEqual(k.a.keptBy(), '');
    assert.strictEqual(ran.length, 2); assert.deepStrictEqual(k.asked, []);
    k.put({ ...REST, kept_by }); assert.strictEqual(await failure(k.a.header()), 'none', 'no token in it: signed out, as today');
  }
  // a tool that signs in again may leave what it doesn't know in the file: with both its tokens it is a whole sign-in
  const ran = [], k = keeping({ ...kept(dying('old')), refresh_token: 'r' }, says('none'), { run: async (cmd) => { ran.push(cmd); k.put(whole(fresh('new'))); return { code: 0, timedOut: false, stderr: '' }; } });
  assert.strictEqual(k.a.keptBy(), ''); assert.strictEqual(await k.a.header(), 'Bearer ' + fresh('new')); assert.strictEqual(ran.length, 1); assert.deepStrictEqual(k.asked, []);
  // with the long-lived one alone it is none, and the keeper has the rest
  const half = keeping({ ...kept(), refresh_token: 'r' }, says('fresh', kept(fresh('new'))));
  assert.strictEqual(await half.a.header(), 'Bearer ' + fresh('new')); assert.deepStrictEqual(half.asked, [{}]);
});
test('kept file: with no token in it, it still says which site it is for', () => {
  const { a } = keeping(kept(), says('fresh'));
  assert.strictEqual(a.baseUrl(), 'https://api.atlassian.com/ex/jira/cloud-1'); assert.strictEqual(a.siteUrl(), 'https://example.atlassian.net');
});

test("keptBy: who keeps the file, by the name in it, on one line of at most 60 characters; '' where nobody does", () => {
  for (const make of [mk, mkf]) {
    const by = (app) => keeping(kept(fresh(), { kept_by: { app, id: 'i1' } }), says('fresh'), { make }).a.keptBy();
    assert.strictEqual(by('Acme Works'), 'Acme Works'); assert.strictEqual(by('  Acme\n\t Works\u2028\u0007 '), 'Acme Works');
    assert.strictEqual(by('A'.repeat(61)), 'A'.repeat(60)); assert.strictEqual(by('A'.repeat(59) + ' B'), 'A'.repeat(59));
    for (const app of [undefined, null, '', ' \n ', 5, ['Acme'], {}]) assert.strictEqual(by(app), 'Agentic Works');
    assert.strictEqual(keeping(whole(fresh()), says('fresh'), { make }).a.keptBy(), '');
    const gone = keeping(kept(fresh()), says('fresh'), { make }); assert.strictEqual(gone.a.keptBy(), 'Acme Works');
    fs.unlinkSync(gone.file); assert.strictEqual(gone.a.keptBy(), '', 'it never throws');
  }
  assert.strictEqual(mkf(envSetup(WRAPPER('tok'))).keptBy(), '');
});
test('a kept file through the token-file setting: asked about, waited for and used the same way', async () => {
  const k = keeping(kept(dying('old')), says('fresh', kept(fresh('new'))), { make: mkf });
  assert.strictEqual(await k.a.header(), 'Bearer ' + fresh('new')); assert.deepStrictEqual(k.asked, [{}]); assert.strictEqual(k.a.kind, 'tokenFile');
  const w = keeping(kept(dead()), says('elsewhere'), { make: mkf });
  assert.strictEqual(await failure(w.a.header()), 'keptElsewhere'); assert.strictEqual(w.waits.length, 20);
  const env = keeping(kept(fresh('old')), says('fresh'), { make: mkf }); await env.a.header();
  fs.writeFileSync(env.file, WRAPPER('tok')); const t = new Date(Date.now() + 900_000); fs.utimesSync(env.file, t, t);
  assert.match(await env.a.header(), /^Basic /); assert.strictEqual(await env.a.onUnauthorized(), false); assert.strictEqual(env.a.keptBy(), ''); assert.deepStrictEqual(env.asked, []);
  // sent with an API token, and refused once the file is a kept one: that token is nobody's to ask about
  const basic = await env.a.header(); env.put(kept(fresh('new')));
  assert.strictEqual(await env.a.onUnauthorized(basic), true); assert.deepStrictEqual(env.asked, [{ refused: fresh('old') }]);
});
