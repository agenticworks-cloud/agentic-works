'use strict';
// The accounts a sign-in profile names, the account a login landed on, and the judge of the two. Every test builds
// its own temp home; none touches the real one.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const A = require('../src/profileAccounts');

function withHome(fn) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-accounts-'));
  try { fn(home); } finally { fs.rmSync(home, { recursive: true, force: true }); }
}
const acct = (email, accountUuid, organizationUuid) => ({ email, accountUuid, organizationUuid });

// isEmail
for (const s of ['me@example.com', '  Me@Example.com ']) assert.strictEqual(A.isEmail(s), true, s);
for (const s of ['', 'me', 'me@example', 'me @example.com', 'a@b@example.com']) assert.strictEqual(A.isEmail(s), false, s);

// setAccount, readAccounts, removeAccount
withHome((home) => {
  const file = path.join(home, 'cfg', 'profile-accounts.json');
  assert.deepStrictEqual(A.readAccounts(file), {});
  A.setAccount(file, 'p1', { email: 'me@example.com', accountUuid: 'a1', organizationUuid: 'o1' });
  A.setAccount(file, 'p2', { email: 'ops@acme.example' });
  assert.deepStrictEqual(A.readAccounts(file), {
    p1: { email: 'me@example.com', accountUuid: 'a1', organizationUuid: 'o1' },
    p2: { email: 'ops@acme.example' },
  });
  if (process.platform !== 'win32') {
    assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600);
    assert.strictEqual(fs.statSync(path.dirname(file)).mode & 0o777, 0o700);
  }
  A.removeAccount(file, 'p1');
  assert.deepStrictEqual(A.readAccounts(file), { p2: { email: 'ops@acme.example' } });
  fs.writeFileSync(file, 'not json');
  assert.deepStrictEqual(A.readAccounts(file), {});
  fs.writeFileSync(file, JSON.stringify({ a: { email: 'x@example.com' }, b: { email: 5 }, c: 'x' }));
  assert.deepStrictEqual(A.readAccounts(file), { a: { email: 'x@example.com' } });
  // the ids of an account a refused sign-in left in the folder (note 205): kept, with an email or without one
  A.setAccount(file, 'r1', { refused: { accountUuid: 'a-ops', organizationUuid: 'o-acme' } });
  A.setAccount(file, 'r2', { email: 'me@example.com', refused: { accountUuid: 'a-ops', organizationUuid: 'o-acme' } });
  fs.writeFileSync(file, JSON.stringify(Object.assign(JSON.parse(fs.readFileSync(file, 'utf8')), { r3: { refused: { accountUuid: 'a' } }, r4: { refused: 'x' } })));
  assert.deepStrictEqual(A.readAccounts(file), {
    a: { email: 'x@example.com' },
    r1: { refused: { accountUuid: 'a-ops', organizationUuid: 'o-acme' } },
    r2: { email: 'me@example.com', refused: { accountUuid: 'a-ops', organizationUuid: 'o-acme' } },
  });
});

// a file there but unreadable or unparseable is never rewritten from {} (final review T1): setAccount and removeAccount
// throw, and leave it as it is; a missing file is still fine
withHome((home) => {
  const file = path.join(home, 'cfg', 'profile-accounts.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '{"p1": {"email": "me@example.com"');   // cut short, by another window's write say
  assert.throws(() => A.setAccount(file, 'p2', { email: 'ops@acme.example' }), /profile-accounts\.json/);
  assert.throws(() => A.removeAccount(file, 'p1'), /profile-accounts\.json/);
  assert.strictEqual(fs.readFileSync(file, 'utf8'), '{"p1": {"email": "me@example.com"', 'left as it was');
  fs.writeFileSync(file, '[]');
  assert.throws(() => A.setAccount(file, 'p2', { email: 'ops@acme.example' }));
  fs.rmSync(file);
  fs.mkdirSync(file);   // not a file
  assert.throws(() => A.setAccount(file, 'p2', { email: 'ops@acme.example' }));
  fs.rmdirSync(file);
  A.removeAccount(file, 'p1');   // missing: nothing to drop
  A.setAccount(file, 'p2', { email: 'ops@acme.example' });
  assert.deepStrictEqual(A.readAccounts(file), { p2: { email: 'ops@acme.example' } });
});

// landedAccount
withHome((home) => {
  const json = { oauthAccount: { emailAddress: 'me@example.com', accountUuid: 'a1', organizationUuid: 'o1' } };
  const folder = path.join(home, 'prof');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, '.claude.json'), JSON.stringify(json));
  const got = A.landedAccount(folder, home);
  assert.deepStrictEqual({ ...got, writtenMs: typeof got.writtenMs }, { email: 'me@example.com', accountUuid: 'a1', organizationUuid: 'o1', writtenMs: 'number' });
  assert.strictEqual(got.writtenMs, fs.statSync(path.join(folder, '.claude.json')).mtimeMs);
  fs.mkdirSync(path.join(home, '.claude'));
  assert.strictEqual(A.landedAccount(path.join(home, '.claude'), home), null);
  fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify(json));
  assert.strictEqual(A.landedAccount(path.join(home, '.claude'), home).email, 'me@example.com');
  assert.strictEqual(A.landedAccount('~/.claude', home).accountUuid, 'a1');
  fs.writeFileSync(path.join(folder, '.claude.json'), '{"theme":"dark"}');
  assert.strictEqual(A.landedAccount(folder, home), null);
  assert.strictEqual(A.landedAccount(path.join(home, 'none'), home), null);
});

// sameAccount
assert.strictEqual(A.sameAccount(acct('a@example.com', 'a1', 'o1'), acct('b@example.com', 'a1', 'o1')), true);
assert.strictEqual(A.sameAccount(acct('a@example.com', 'a1', 'o1'), acct('a@example.com', 'a1', 'o2')), false);
assert.strictEqual(A.sameAccount(acct('a@example.com'), acct('a@example.com')), false);
assert.strictEqual(A.sameAccount(null, acct('a@example.com', 'a1', 'o1')), false);

// judge
const acme = { name: 'Acme Enterprise', account: acct('ops@acme.example', 'a1', 'o1') };
assert.deepStrictEqual(A.judge({ want: { email: 'Me@Example.com' }, landed: acct('me@example.com', 'a1', 'o1'), others: [] }), { ok: true });
assert.deepStrictEqual(A.judge({ want: { email: 'me@example.com' }, landed: acct('ops@acme.example', 'a2', 'o2'), others: [] }), { ok: false, rule: 1 });
assert.deepStrictEqual(A.judge({ want: acct('me@example.com', 'a1', 'o1'), landed: acct('me@example.com', 'a1', 'o2'), others: [] }), { ok: false, rule: 1 });
assert.deepStrictEqual(A.judge({ want: null, landed: acct('ops@acme.example', 'a1', 'o1'), others: [acme] }), { ok: false, rule: 2, other: 'Acme Enterprise' });
assert.deepStrictEqual(A.judge({ want: { email: 'me@example.com' }, landed: acct('ops@acme.example', 'a1', 'o1'), others: [acme] }), { ok: false, rule: 2, other: 'Acme Enterprise' });
assert.deepStrictEqual(A.judge({ want: null, landed: acct('ops@acme.example', 'a1', 'o2'), others: [acme] }), { ok: true });
assert.deepStrictEqual(A.judge({ want: null, landed: acct('me@example.com', 'a9', 'o9'), others: [acme, { name: 'X', account: null }] }), { ok: true });

// the pair (note 133): the company's sign-in profile and one of the user's own may share an account, once rule 1 passes
const mine = { name: 'Mine', account: acct('ben.carter@acme.example', 'a1', 'o1'), pair: true };
const ben = acct('ben.carter@acme.example', 'a1', 'o1'), ana = acct('ana.silva@acme.example', 'a2', 'o1');
assert.deepStrictEqual(A.judge({ want: { email: 'Ben.Carter@acme.example' }, landed: ben, others: [mine] }), { ok: true });
assert.deepStrictEqual(A.judge({ want: { email: 'ben.carter@acme.example' }, landed: ana, others: [{ ...mine, account: ana }] }), { ok: false, rule: 2, other: 'Mine' });
assert.deepStrictEqual(A.judge({ want: null, landed: ben, others: [mine] }), { ok: false, rule: 2, other: 'Mine' }, 'no email kept: no pair');
assert.deepStrictEqual(A.judge({ want: { email: 'ben.carter@acme.example' }, landed: ben, others: [{ ...mine, pair: false }] }), { ok: false, rule: 2, other: 'Mine' });
assert.deepStrictEqual(A.judge({ want: { email: 'ben.carter@acme.example' }, landed: ben, others: [mine, { name: 'Kim', account: ben }] }), { ok: false, rule: 2, other: 'Kim' });

// wrongAccount
assert.strictEqual(A.wrongAccount({ email: 'me@example.com' }, { email: 'ME@example.com' }), false);
assert.strictEqual(A.wrongAccount({ email: 'me@example.com' }, { email: 'ops@acme.example' }), true);
assert.strictEqual(A.wrongAccount(null, { email: 'ops@acme.example' }), false);

// refusalText
assert.strictEqual(
  A.refusalText({ name: 'Personal', landedEmail: 'ops@acme.example', otherName: 'Acme Enterprise', want: 'me@example.com' }),
  'The sign-in landed on ops@acme.example, which Acme Enterprise already uses, so Personal stays signed out. claude.ai in your browser is signed in as that account: log out there, or sign in as me@example.com, then press Sign In again.');
assert.strictEqual(
  A.refusalText({ name: 'Personal', landedEmail: 'ops@acme.example', want: 'me@example.com' }),
  'The sign-in landed on ops@acme.example, not me@example.com, so Personal stays signed out. claude.ai in your browser is signed in as that account: log out there, or sign in as me@example.com, then press Sign In again. If me@example.com isn\'t this profile\'s account, remove the profile and add it again.');
// the company's profile (note 133) can't be removed, and its account is the email Get started saved: a rule-1 refusal
// has no sentence on removing it, but one on changing that email, a way out of a mistyped one; the rest as for any.
// One of the user's own keeps its sentence
assert.strictEqual(
  A.refusalText({ name: 'Claude Enterprise', landedEmail: 'kim.lee@acme.example', want: 'ben.carter@acme.example', company: true }),
  'The sign-in landed on kim.lee@acme.example, not ben.carter@acme.example, so Claude Enterprise stays signed out. claude.ai in your browser is signed in as that account: log out there, or sign in as ben.carter@acme.example, then press Sign In again. If ben.carter@acme.example isn\'t your company email, change it in Get started\'s email step.');
assert.strictEqual(
  A.refusalText({ name: 'Claude Enterprise', landedEmail: 'ops@acme.example', otherName: 'Personal', want: 'ben.carter@acme.example', company: true }),
  'The sign-in landed on ops@acme.example, which Personal already uses, so Claude Enterprise stays signed out. claude.ai in your browser is signed in as that account: log out there, or sign in as ben.carter@acme.example, then press Sign In again.');
assert.strictEqual(
  A.refusalText({ name: 'Personal', landedEmail: 'ops@acme.example', want: 'me@example.com', company: false }),
  A.refusalText({ name: 'Personal', landedEmail: 'ops@acme.example', want: 'me@example.com' }));

console.log('profileAccounts tests passed');
