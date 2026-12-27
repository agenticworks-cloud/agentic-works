'use strict';
// The profile list: the named ways a tab can connect. Pure: no VS Code, no files (another module stores it).
// Every function returns a new list and leaves its argument alone. Paths are kept as given (`~/…`).
const crypto = require('crypto');

const PROFILES_FILE = '~/.config/agentic-works/profiles.json';
const COMPANY_ID = 'company';
const COMPANY_SIGN_IN_ID = 'company-sign-in';
const WAYS = { claude: ['signIn', 'gateway', 'apiKey', 'bedrock'], codex: ['chatgpt', 'openaiKey', 'bedrock'] };
const WAY_LABELS = {
  signIn: 'Claude sign-in', gateway: 'AI gateway', apiKey: 'Anthropic API key', bedrock: 'Bedrock',
  chatgpt: 'ChatGPT sign-in', openaiKey: 'OpenAI API key',
};
const FIELDS = ['folder', 'gatewayFile', 'keyFile', 'aws', 'made'];

/** A list with no profiles. */
function emptyList() {
  return { version: 1, profiles: [], last: { claude: null, codex: null } };
}

const clone = (x) => JSON.parse(JSON.stringify(x));
const key = (name) => String(name).trim().toLowerCase();
const validWay = (vendor, way) => Object.prototype.hasOwnProperty.call(WAYS, vendor) && WAYS[vendor].includes(way);

/** One profile from its stored form, or null when it can't be one. */
function cleanProfile(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (typeof raw.id !== 'string' || !raw.id || !name || !validWay(raw.vendor, raw.way)) return null;
  const p = { id: raw.id, name, vendor: raw.vendor, way: raw.way };
  if (raw.company === true) p.company = true;
  if (raw.walkthrough === true) p.walkthrough = true;
  for (const f of FIELDS) if (raw[f] !== undefined && raw[f] !== null) p[f] = clone(raw[f]);
  return p;
}

/** A list from whatever was read: bad profiles, repeated ids and repeated names (after the first) are dropped. */
function cleanList(raw) {
  const list = emptyList();
  if (!raw || typeof raw !== 'object') return list;
  const ids = new Set();
  const names = new Set();
  for (const r of Array.isArray(raw.profiles) ? raw.profiles : []) {
    const p = cleanProfile(r);
    if (!p || ids.has(p.id) || names.has(key(p.name))) continue;
    ids.add(p.id);
    names.add(key(p.name));
    list.profiles.push(p);
  }
  const last = raw.last && typeof raw.last === 'object' ? raw.last : {};
  for (const v of Object.keys(list.last)) list.last[v] = typeof last[v] === 'string' ? last[v] : null;
  return list;
}

/**
 * The longest name, in characters, the UI writes: Add, Rename and Change… go through nameError. A longer one put in the
 * file by hand still loads (cleanList), and is kept by a change that doesn't name it.
 */
const NAME_MAX = 200;

/** Why a name can't be used, its length aside, or null: none, or another profile's (exceptId's own isn't taken). */
function freeError(list, n, exceptId) {
  if (!n) return 'A profile needs a name.';
  if (list.profiles.some((p) => p.id !== exceptId && key(p.name) === key(n))) return `"${n}" is taken.`;
  return null;
}

/** Why a name can't be used, or null. A profile's own name (exceptId) isn't taken. */
function nameError(list, name, exceptId) {
  const n = String(name == null ? '' : name).trim();
  if (n && Array.from(n).length > NAME_MAX) return `A profile's name can be at most ${NAME_MAX} characters.`;
  return freeError(list, n, exceptId);
}

/** The base name, or the base with the first number from 2 that makes it free. Its length isn't checked: the names it
 * makes (the upgrade's, a clash with the company's) aren't the UI's. */
function uniqueName(list, base) {
  const b = String(base).trim();
  if (!freeError(list, b)) return b;
  for (let i = 2; ; i++) if (!freeError(list, `${b} ${i}`.trim())) return `${b} ${i}`;
}

/** A new id: 'p-' and 8 hex digits. */
function newProfileId() {
  return 'p-' + crypto.randomBytes(4).toString('hex');
}

/** The list with a new profile, and the profile. Throws on a bad name, a bad way, or a second ChatGPT sign-in. */
function addProfile(list, fields, { id } = {}) {
  const name = String(fields.name == null ? '' : fields.name).trim();
  const err = nameError(list, name);
  if (err) throw new Error(err);
  if (!validWay(fields.vendor, fields.way)) throw new Error(`${fields.vendor} has no "${fields.way}" way.`);
  if (fields.way === 'chatgpt' && list.profiles.some((p) => p.way === 'chatgpt')) {
    throw new Error('Codex has one ChatGPT sign-in profile at most.');
  }
  const profile = { id: id || newProfileId(), name, vendor: fields.vendor, way: fields.way };
  if (fields.walkthrough === true) profile.walkthrough = true;
  for (const f of FIELDS) if (fields[f] !== undefined && fields[f] !== null) profile[f] = clone(fields[f]);
  const next = clone(list);
  next.profiles.push(profile);
  return { list: next, profile: clone(profile) };
}

/** The list with one profile renamed. The company's can't be. */
function renameProfile(list, id, name) {
  const p = byId(list, id);
  if (!p) throw new Error('No such profile.');
  if (p.company) throw new Error("The company's profile can't be renamed.");
  const err = nameError(list, name, id);
  if (err) throw new Error(err);
  const next = clone(list);
  next.profiles.find((q) => q.id === id).name = String(name).trim();
  return next;
}

/**
 * The list with one profile changed (Change…): its name, and the fields given, each set, or with null taken off; its id,
 * vendor and way stay. The company's can't be (it follows the company file), nor can a name another profile has.
 * @param {{ name?: string, folder?: string|null, gatewayFile?: string|null, keyFile?: string|null, aws?: object|null, made?: object|null }} changes
 */
function changeProfile(list, id, changes) {
  const p = byId(list, id);
  if (!p) throw new Error('No such profile.');
  if (p.company) throw new Error("The company's profile can't be changed here.");
  const c = changes || {};
  const name = c.name === undefined ? p.name : String(c.name == null ? '' : c.name).trim();
  // a name given is checked as Add's and Rename's are; none given keeps the one it has, as loaded (a longer one too)
  const err = c.name === undefined ? null : nameError(list, name, id);
  if (err) throw new Error(err);
  const next = clone(list), q = next.profiles.find((x) => x.id === id);
  q.name = name;
  for (const f of FIELDS) {
    if (c[f] === null) delete q[f];
    else if (c[f] !== undefined) q[f] = clone(c[f]);
  }
  return next;
}

/** The list without one profile, and that profile (null if none). The company's can't be removed. */
function removeProfile(list, id) {
  const removed = byId(list, id);
  if (removed && removed.company) throw new Error("The company's profile can't be removed.");
  const next = clone(list);
  if (!removed) return { list: next, removed: null };
  next.profiles = next.profiles.filter((p) => p.id !== id);
  if (next.last[removed.vendor] === id) next.last[removed.vendor] = null;
  return { list: next, removed };
}

/**
 * The list with one profile moved, the company's too (note 230): before profile `before`, or last for none. The order is
 * the user's, the file's own: the footer's list and the Connections page show it (ordered). Throws for a profile not
 * listed, the one moved or the one to go before.
 */
function moveProfile(list, id, before) {
  const to = before === undefined || before === null || before === '' ? null : before;
  if (!byId(list, id) || (to !== null && !byId(list, to))) throw new Error('No such profile.');
  const next = clone(list);
  if (to === id) return next;
  const p = next.profiles.find((q) => q.id === id);
  next.profiles = next.profiles.filter((q) => q.id !== id);
  next.profiles.splice(to === null ? next.profiles.length : next.profiles.findIndex((q) => q.id === to), 0, p);
  return next;
}

/**
 * The list with profiles `ids` moved together, in that order, before profile `before`, or last for none. With `before`
 * one of them, they are gathered where the topmost of them stands (note 232, "New group…"). An id not listed is passed
 * over; a `before` not listed throws.
 */
function moveProfiles(list, ids, before) {
  const to = before === undefined || before === null || before === '' ? null : before;
  if (to !== null && !byId(list, to)) throw new Error('No such profile.');
  const next = clone(list);
  const moved = [...new Set(ids)].map((id) => next.profiles.find((q) => q.id === id)).filter(Boolean);
  const rest = next.profiles.filter((q) => !moved.includes(q));
  let at = rest.length;
  if (moved.some((q) => q.id === to)) at = next.profiles.findIndex((q) => moved.includes(q));
  else if (to !== null) at = rest.findIndex((q) => q.id === to);
  rest.splice(at, 0, ...moved);
  next.profiles = rest;
  return next;
}

/**
 * The profiles in the order to show: the list's own, as the user put them (moveProfile). A company's profile that comes
 * is put first (ensureCompany), a profile added goes last.
 */
function ordered(list) {
  return clone(list.profiles);
}

/** A profile by id, or null. */
function byId(list, id) {
  const p = list.profiles.find((q) => q.id === id);
  return p ? clone(p) : null;
}

/** The list with this profile marked as its vendor's last used. An unlisted id changes nothing. */
function noteUsed(list, id) {
  const next = clone(list);
  const p = next.profiles.find((q) => q.id === id);
  if (p) next.last[p.vendor] = id;
  return next;
}

/** The vendor's last used profile, else its first in order, else null. */
function lastUsed(list, vendor) {
  const mine = ordered(list).filter((p) => p.vendor === vendor);
  return mine.find((p) => p.id === (list.last || {})[vendor]) || mine[0] || null;
}

/** The walkthrough's profile, the one Connect Claude set up: the first marked, in order (two installs may each have
 * marked one); null for none. */
function walkthroughOf(list) {
  return ordered(list).find((p) => p.walkthrough === true) || null;
}

/** The list with the company's profile added or renamed, or, for null, without it. A walkthrough flag stays. */
function ensureCompany(list, company) {
  const next = clone(list);
  const had = next.profiles.find((p) => p.id === COMPANY_ID);
  if (!company) {
    next.profiles = next.profiles.filter((p) => p.id !== COMPANY_ID);
    if (next.last.claude === COMPANY_ID) next.last.claude = null;
    return next;
  }
  const profile = { id: COMPANY_ID, name: String(company.name).trim(), vendor: 'claude', way: 'gateway', company: true };
  if (had && had.walkthrough) profile.walkthrough = true;
  if (had) next.profiles[next.profiles.indexOf(had)] = profile;
  else next.profiles.unshift(profile);
  // A user's profile with the company's name takes a number, so no name is lost on the next load.
  const clash = next.profiles.find((p) => p.id !== COMPANY_ID && key(p.name) === key(profile.name));
  if (clash) clash.name = uniqueName(next, clash.name);
  return next;
}

/**
 * The list with the company's sign-in profile (note 821) added or renamed, or, for null, without it. Added, it goes
 * just before the gateway's profile, else first; its folder, `made` and walkthrough flag stay when it is listed
 * already. With holdLast, a list whose last used Claude profile is none, or an id no listed Claude profile has (as
 * setUpWalkthrough tells a real one), keeps new tabs on the one that was first before the insert.
 */
function ensureCompanySignIn(list, entry, { holdLast = false } = {}) {
  const next = clone(list);
  const had = next.profiles.find((p) => p.id === COMPANY_SIGN_IN_ID);
  if (!entry) {
    next.profiles = next.profiles.filter((p) => p.id !== COMPANY_SIGN_IN_ID);
    if (next.last.claude === COMPANY_SIGN_IN_ID) next.last.claude = null;
    return next;
  }
  const first = lastUsed(next, 'claude');
  const name = String(entry.name).trim();
  const profile = { id: COMPANY_SIGN_IN_ID, name, vendor: 'claude', way: 'signIn', company: true };
  if (had && had.walkthrough) profile.walkthrough = true;
  const source = had || entry;
  profile.folder = source.folder;
  if (source.made) profile.made = clone(source.made);
  if (had) next.profiles[next.profiles.indexOf(had)] = profile;
  else {
    const gateway = next.profiles.findIndex((p) => p.id === COMPANY_ID);
    next.profiles.splice(gateway < 0 ? 0 : gateway, 0, profile);
    const listed = next.profiles.some((p) => p.vendor === 'claude' && p.id === next.last.claude);
    if (holdLast && !listed && first) next.last.claude = first.id;
  }
  // A user's profile with the company's name takes a number, so no name is lost on the next load.
  const clash = next.profiles.find((p) => !p.company && key(p.name) === key(profile.name));
  if (clash) clash.name = uniqueName(next, clash.name);
  return next;
}

module.exports = {
  PROFILES_FILE, COMPANY_ID, COMPANY_SIGN_IN_ID, WAYS, WAY_LABELS,
  emptyList, cleanList, nameError, uniqueName, newProfileId,
  addProfile, renameProfile, changeProfile, removeProfile, moveProfile, moveProfiles, ordered, byId, noteUsed, lastUsed, walkthroughOf, ensureCompany,
  ensureCompanySignIn,
};
