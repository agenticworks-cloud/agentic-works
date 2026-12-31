'use strict';
// gh accounts and tokens (design 530, "Accounts").
const test = require('node:test'); const assert = require('node:assert');
const { parseAuthStatus, createAccounts, NoGhError } = require('../src/accounts');

const STATUS = [
  'github.com',
  '  ✓ Logged in to github.com account octo-work (/home/dev/.config/gh/hosts.yml)',
  '  - Active account: true',
  '  - Git operations protocol: ssh',
  "  - Token: gho_****",
  "  - Token scopes: 'gist', 'read:org', 'repo'",
  '',
  '  ✓ Logged in to github.com account octo-dev (keyring)',
  '  - Active account: false',
  '  - Git operations protocol: ssh',
  '  - Token: gho_****',
  "  - Token scopes: 'gist', 'read:org', 'repo'",
  '',
  '  X Failed to log in to github.com account octo-old (keyring)',
  '  - Active account: false',
  '  - The token in keyring is invalid.',
  '  - To re-authenticate, run: gh auth login -h github.com',
  '',
].join('\n');

const ok = (stdout, code = 0, stderr = '') => ({ code, stdout, stderr });

test('parseAuthStatus lists every known login in order, failed ones too (GraphQL decides auth vs offline)', () => {
  assert.deepStrictEqual(parseAuthStatus(STATUS), ['octo-work', 'octo-dev', 'octo-old']);
});

test('parseAuthStatus knows a login gh had no answer about in time or couldn\'t renew, and one printed in color', () => {
  assert.deepStrictEqual(parseAuthStatus('github.com\n  X Timeout trying to log in to github.com account octo-dev (keyring)\n  - Active account: true\n'), ['octo-dev']);
  // gh 2.108, which renews tokens by itself, the one time it finds that it can't
  assert.deepStrictEqual(parseAuthStatus('github.com\n  X Refresh token for github.com account octo-dev was rejected\n  - Active account: true\n'), ['octo-dev']);
  // CLICOLOR_FORCE=1 in the environment (gh 2.45.0)
  assert.deepStrictEqual(parseAuthStatus('\x1b[0;1;39mgithub.com\x1b[0m\n  \x1b[0;32m✓\x1b[0m Logged in to github.com account \x1b[0;1;39mocto-dev\x1b[0m (keyring)\n'), ['octo-dev']);
});

test('parseAuthStatus is unique and tolerates junk', () => {
  assert.deepStrictEqual(parseAuthStatus('Logged in to github.com account a\nLogged in to github.com account a\n'), ['a']);
  assert.deepStrictEqual(parseAuthStatus(''), []);
  assert.deepStrictEqual(parseAuthStatus(null), []);
});

test('list runs auth status, reads stdout and stderr, and parses at code 1', async () => {
  const calls = [];
  const run = async (args) => { calls.push(args); return ok('', 1, STATUS); };
  const a = createAccounts({ run, allowed: () => [] });
  assert.deepStrictEqual(await a.list(), ['octo-work', 'octo-dev', 'octo-old']);
  assert.deepStrictEqual(calls[0], ['auth', 'status', '--hostname', 'github.com']);
});

test('list filters by allowed when non-empty', async () => {
  const a = createAccounts({ run: async () => ok(STATUS), allowed: () => ['octo-dev'] });
  assert.deepStrictEqual(await a.list(), ['octo-dev']);
});

test('list rejects with NoGhError for code 127 or no logins', async () => {
  const msg = 'Sign in with `gh auth login`';
  for (const r of [ok('', 127, 'spawn gh ENOENT'), ok('You are not logged into any GitHub hosts.', 1)]) {
    const a = createAccounts({ run: async () => r, allowed: () => [] });
    await assert.rejects(a.list(), (e) => e instanceof NoGhError && e.message === msg);
  }
});

test('token runs auth token for the user, trims, and caches', async () => {
  const calls = [];
  const a = createAccounts({ run: async (args) => { calls.push(args); return ok('gho_abc\n'); }, allowed: () => [] });
  assert.strictEqual(await a.token('octo-dev'), 'gho_abc');
  assert.strictEqual(await a.token('octo-dev'), 'gho_abc');
  assert.strictEqual(calls.length, 1);
  assert.deepStrictEqual(calls[0], ['auth', 'token', '--hostname', 'github.com', '--user', 'octo-dev']);
  await a.token('octo-dev', { fresh: true });
  assert.strictEqual(calls.length, 2);
});

test('token rejects when gh fails', async () => {
  const a = createAccounts({ run: async () => ok('', 1, 'no token'), allowed: () => [] });
  await assert.rejects(a.token('octo-dev'), (e) => e instanceof Error && e.message === 'octo-dev: gh login expired, run `gh auth login`');
});

test('offline, gh reports every login failed: they are still listed', async () => {
  const text = 'github.com\n  X Failed to log in to github.com account octo-dev (keyring)\n  - Active account: true\n';
  const a = createAccounts({ run: async () => ok('', 1, text), allowed: () => [] });
  assert.deepStrictEqual(await a.list(), ['octo-dev']);
});

test('the token of a login no longer listed is forgotten: signed out of gh, or left out by the setting', async () => {
  let only = [], status = STATUS;
  const read = [];
  const a = createAccounts({ run: async (args) => { if (args[1] === 'status') return ok(status); read.push(args.at(-1)); return ok(`gho_${read.length}`); }, allowed: () => only });
  const tokens = () => Promise.all(['octo-work', 'octo-dev'].map((l) => a.token(l)));
  await tokens();
  await a.list();
  await tokens();
  assert.deepStrictEqual(read, ['octo-work', 'octo-dev'], 'still listed: kept');
  status = STATUS.replace('Logged in to github.com account octo-dev', '');
  await a.list();
  await tokens();
  assert.deepStrictEqual(read.splice(0), ['octo-work', 'octo-dev', 'octo-dev']);
  only = ['octo-dev']; status = STATUS;
  await a.list();
  await tokens();
  assert.deepStrictEqual(read.splice(0), ['octo-work']);
  status = 'You are not logged into any GitHub hosts.';
  await assert.rejects(a.list(), NoGhError);
  await tokens();
  assert.deepStrictEqual(read, ['octo-work', 'octo-dev'], 'none listed: none kept');
});
