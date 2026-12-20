'use strict';
// The account each Claude sign-in profile is kept for, the account a login landed on, and the judge of the two
// (note 205, "The account a sign-in lands on"). Pure: it reads and writes only the files it is given.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { expandHome } = require('./gateway');
const { isDefaultFolder, resolveReal, readState, writeAtomic } = require('./profileFolder');

const ACCOUNTS_FILE = '~/.config/agentic-works/profile-accounts.json';

/** True for one `@` with something before it and a dot inside the domain, no spaces (after trimming). */
function isEmail(s) {
  return typeof s === 'string' && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(s.trim());
}

/** A refused account's ids as kept (`refused`), or null when they aren't both strings. */
const refusedOf = (r) => (r && typeof r === 'object' && typeof r.accountUuid === 'string' && typeof r.organizationUuid === 'string'
  ? { accountUuid: r.accountUuid, organizationUuid: r.organizationUuid } : null);

/**
 * The kept accounts by profile id; {} when the file is missing or unreadable. An entry is kept for its string email, or
 * for `refused`, the ids of the account a refused sign-in left in its folder (note 205); others are dropped.
 */
function readAccounts(file) { return keptOf(readState(file)); }

/** The entries readAccounts keeps, from the file's parsed object (null: none). */
function keptOf(raw) {
  const out = {};
  if (!raw) return out;
  for (const [id, e] of Object.entries(raw)) {
    if (!e || typeof e !== 'object') continue;
    const refused = refusedOf(e.refused);
    if (typeof e.email !== 'string' && !refused) continue;
    const kept = {};
    if (typeof e.email === 'string') kept.email = e.email;
    if (typeof e.accountUuid === 'string') kept.accountUuid = e.accountUuid;
    if (typeof e.organizationUuid === 'string') kept.organizationUuid = e.organizationUuid;
    if (refused) kept.refused = refused;
    out[id] = kept;
  }
  return out;
}

function writeAccounts(file, accounts) {
  writeAtomic(file, JSON.stringify(accounts, null, 2) + '\n');
}

/**
 * The kept accounts, to write the file anew from: {} when it is missing; a file there that can't be read or parsed
 * throws, so that it is never rewritten from {} and every other profile's account lost (final review T1).
 */
function accountsToWrite(file) {
  const raw = readState(file);
  if (!raw) throw new Error(`${file} can't be read, or isn't an object of accounts; it is left as it is.`);
  return keptOf(raw);
}

/** Keeps `entry` for the profile `id`, atomically, the file 0600 and its folder 0700. Throws as accountsToWrite does. */
function setAccount(file, id, entry) {
  writeAccounts(file, { ...accountsToWrite(file), [id]: entry });
}

/** Drops the profile's entry; the others stay. Throws as accountsToWrite does. */
function removeAccount(file, id) {
  const all = accountsToWrite(file);
  if (!(id in all)) return;
  delete all[id];
  writeAccounts(file, all);
}

/**
 * The account the folder is signed in as, from its .claude.json (`~/.claude` reads ~/.claude.json), resolved as
 * profileFolder.accountEmail does; null when the file names no account. `writtenMs` is the file's mtime.
 */
function landedAccount(folder, home = os.homedir()) {
  let file = path.join(home, '.claude.json');
  if (!isDefaultFolder(folder, home)) {
    try { file = path.join(resolveReal(expandHome(folder, home)), '.claude.json'); } catch { return null; }
  }
  const o = readState(file)?.oauthAccount;
  if (!o || typeof o.emailAddress !== 'string' || !o.emailAddress) return null;
  let writtenMs = 0;
  try { writtenMs = fs.statSync(file).mtimeMs; } catch { /* read a moment ago */ }
  return { email: o.emailAddress, accountUuid: o.accountUuid, organizationUuid: o.organizationUuid, writtenMs };
}

/** An account as kept for a profile: `email` (the account's own by default), and the account's ids when it has them. */
function accountEntry(a, email = a.email) {
  const entry = { email };
  if (typeof a.accountUuid === 'string') entry.accountUuid = a.accountUuid;
  if (typeof a.organizationUuid === 'string') entry.organizationUuid = a.organizationUuid;
  return entry;
}

const hasIds = (a) => !!(a && a.accountUuid && a.organizationUuid);

/** Both accounts carry their ids and the ids are equal: the same account in the same organization. */
function sameAccount(a, b) {
  return hasIds(a) && hasIds(b) && a.accountUuid === b.accountUuid && a.organizationUuid === b.organizationUuid;
}

const sameEmail = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

/** Rule 1 alone: the kept account is not the one signed in. Ids decide when both have them, else the email. */
function wrongAccount(want, current) {
  if (!want || !current) return false;
  if (hasIds(want) && hasIds(current)) return !sameAccount(want, current);
  return !sameEmail(want.email, current.email);
}

/**
 * Rule 2: the landed account is another profile's. Rule 1: it is not the kept account. Rule 2 is told first. The pair
 * (note 133), the company's sign-in profile and one of the user's own, may share an account: an `other` with `pair` is
 * let through when the profile has an email kept and the landed account is that one (rule 1 passes).
 * @param {{ want: object|null, landed: object, others: { name: string, account: object|null, pair?: boolean }[] }} a
 */
function judge({ want, landed, others }) {
  const lets = (o) => o.pair && want && want.email && !wrongAccount(want, landed);
  const other = (others || []).find((o) => sameAccount(landed, o.account) && !lets(o));
  if (other) return { ok: false, rule: 2, other: other.name };
  if (wrongAccount(want, landed)) return { ok: false, rule: 1 };
  return { ok: true };
}

/**
 * What the user is told when a login is refused. `company`: the profile is the company's (note 133), which can't be
 * removed, and whose account is the email Get started saved.
 */
function refusalText({ name, landedEmail, otherName, want, company = false }) {
  const why = otherName ? `which ${otherName} already uses` : `not ${want}`;
  // rule 1: the account kept may be the mistake. Changing it is Remove, then Add (note 205); for the company's
  // profile, which can't be removed, it is the email saved in Get started's email step (note 133)
  const kept = company ? ` If ${want} isn't your company email, change it in Get started's email step.`
    : ` If ${want} isn't this profile's account, remove the profile and add it again.`;
  return `The sign-in landed on ${landedEmail}, ${why}, so ${name} stays signed out. `
    + `claude.ai in your browser is signed in as that account: log out there, or sign in as ${want}, then press Sign In again.`
    + (otherName ? '' : kept);
}

module.exports = { ACCOUNTS_FILE, isEmail, readAccounts, setAccount, accountEntry, removeAccount, landedAccount, sameAccount, judge, wrongAccount, refusalText };
