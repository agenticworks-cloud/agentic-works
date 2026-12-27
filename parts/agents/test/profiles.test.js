'use strict';
// The profile list, without VS Code or files: names, the company's profile, the last one used per vendor.
const assert = require('assert');
const P = require('../src/profiles');

assert.strictEqual(P.PROFILES_FILE, '~/.config/agentic-works/profiles.json');
assert.strictEqual(P.COMPANY_ID, 'company');
assert.deepStrictEqual(P.WAYS, { claude: ['signIn', 'gateway', 'apiKey', 'bedrock'], codex: ['chatgpt', 'openaiKey', 'bedrock'] });
assert.match(P.newProfileId(), /^p-[0-9a-f]{8}$/);

let l = P.emptyList();
assert.deepStrictEqual(l, { version: 1, profiles: [], last: { claude: null, codex: null } });
({ list: l } = P.addProfile(l, { name: 'Claude Enterprise', vendor: 'claude', way: 'signIn', folder: '~/.config/agentic-works/profiles/p-1/claude' }, { id: 'p-1' }));
assert.strictEqual(P.nameError(l, ''), 'A profile needs a name.');
assert.strictEqual(P.nameError(l, '  claude ENTERPRISE '), '"claude ENTERPRISE" is taken.', 'unique ignoring case and spaces');
assert.strictEqual(P.nameError(l, 'Claude Enterprise', 'p-1'), null, 'its own name is not taken');
assert.strictEqual(P.uniqueName(l, 'Claude Enterprise'), 'Claude Enterprise 2');
l = P.ensureCompany(l, { name: 'Acme' });
assert.deepStrictEqual(P.ordered(l).map((p) => p.id), ['company', 'p-1'], "the company's first");
assert.deepStrictEqual(P.byId(l, 'company'), { id: 'company', name: 'Acme', vendor: 'claude', way: 'gateway', company: true });
assert.throws(() => P.renameProfile(l, 'company', 'X'), /The company's profile can't be renamed\./);
assert.throws(() => P.removeProfile(l, 'company'), /The company's profile can't be removed\./);
assert.strictEqual(P.lastUsed(l, 'claude').id, 'company', 'none used yet: the first of the vendor, in order');
assert.strictEqual(P.lastUsed(P.noteUsed(l, 'p-1'), 'claude').id, 'p-1');
assert.strictEqual(P.lastUsed(l, 'codex'), null);
assert.strictEqual(P.lastUsed(P.removeProfile(P.noteUsed(l, 'p-1'), 'p-1').list, 'claude').id, 'company', 'a removed last-used falls back');
// the walkthrough's profile: the first marked, in the order shown (the list's own, the company's wherever it is); none
// marked, null
assert.strictEqual(P.walkthroughOf(l), null);
assert.deepStrictEqual([P.walkthroughOf({ ...l, profiles: [{ ...P.byId(l, 'p-1'), walkthrough: true }, P.byId(l, 'company')] }).id,
  P.walkthroughOf({ ...l, profiles: [{ ...P.byId(l, 'p-1'), walkthrough: true }, { ...P.byId(l, 'company'), walkthrough: true }] }).id,
  P.walkthroughOf({ ...l, profiles: [{ ...P.byId(l, 'company'), walkthrough: true }, { ...P.byId(l, 'p-1'), walkthrough: true }] }).id], ['p-1', 'p-1', 'company'], 'two marked: the one shown first');
assert.strictEqual(P.byId(P.ensureCompany(l, null), 'company'), null, 'no company file: no company profile');
const withChat = P.addProfile(l, { name: 'codex', vendor: 'codex', way: 'chatgpt' }).list;
assert.throws(() => P.addProfile(withChat, { name: 'codex 2', vendor: 'codex', way: 'chatgpt' }), /one ChatGPT sign-in/);
assert.deepStrictEqual(P.cleanList({ profiles: [{ id: 'x', name: 'n', vendor: 'claude', way: 'teleport' }, { id: 'y', vendor: 'codex', way: 'chatgpt' }] }).profiles, [], 'unknown ways and nameless profiles are dropped');
assert.deepStrictEqual(P.cleanList('garbage'), P.emptyList());

// ---- beyond the brief's sketch
{
  const before = JSON.stringify(l);
  const { list: added } = P.addProfile(l, { name: ' Gateway 1 ', vendor: 'claude', way: 'gateway' }, { id: 'p-2' });
  assert.strictEqual(JSON.stringify(l), before, 'the argument is not changed');
  assert.strictEqual(P.byId(added, 'p-2').name, 'Gateway 1', 'names are trimmed');
  assert.throws(() => P.addProfile(l, { name: '', vendor: 'claude', way: 'signIn' }), /A profile needs a name\./);
  assert.throws(() => P.addProfile(l, { name: 'acme', vendor: 'claude', way: 'signIn' }), /"acme" is taken\./);
  const renamed = P.renameProfile(added, 'p-2', ' Acme Gateway ');
  assert.strictEqual(P.byId(renamed, 'p-2').name, 'Acme Gateway');
  assert.strictEqual(P.byId(added, 'p-2').name, 'Gateway 1');
  assert.throws(() => P.renameProfile(added, 'p-2', 'claude enterprise'), /is taken/);
  // Change…: the name and the fields given, set or (null) taken off; the id, vendor and way stay
  const keyed = P.addProfile(added, { name: 'Key', vendor: 'claude', way: 'apiKey', keyFile: '~/k', made: { keyFile: true } }, { id: 'p-3' }).list;
  const changed = P.changeProfile(keyed, 'p-3', { name: ' Key 2 ', keyFile: '~/k2', made: null, vendor: 'codex', way: 'chatgpt', id: 'x' });
  assert.deepStrictEqual(P.byId(changed, 'p-3'), { id: 'p-3', name: 'Key 2', vendor: 'claude', way: 'apiKey', keyFile: '~/k2' });
  assert.deepStrictEqual(P.byId(keyed, 'p-3').keyFile, '~/k', 'the argument is not changed');
  assert.deepStrictEqual(P.byId(P.changeProfile(keyed, 'p-3', { aws: { profile: 'dev', region: 'eu-west-1' } }), 'p-3'), { id: 'p-3', name: 'Key', vendor: 'claude', way: 'apiKey', keyFile: '~/k', made: { keyFile: true }, aws: { profile: 'dev', region: 'eu-west-1' } }, 'no name given: it keeps its own');
  assert.strictEqual(P.byId(P.changeProfile(keyed, 'p-3', { name: 'key' }), 'p-3').name, 'key', 'its own name, in another case');
  assert.throws(() => P.changeProfile(keyed, 'p-3', { name: 'gateway 1' }), /"gateway 1" is taken\./);
  assert.throws(() => P.changeProfile(keyed, 'p-3', { name: ' ' }), /A profile needs a name\./);
  assert.throws(() => P.changeProfile(keyed, 'nope', { name: 'x' }), /No such profile\./);
  assert.throws(() => P.changeProfile(l, 'company', { name: 'x' }), /The company's profile can't be changed here\./);
  const { list: gone, removed } = P.removeProfile(P.noteUsed(added, 'p-2'), 'p-2');
  assert.strictEqual(removed.id, 'p-2');
  assert.strictEqual(gone.last.claude, null, 'last cleared with the removed profile');
  assert.strictEqual(P.removeProfile(l, 'nope').removed, null);
}
{
  const walk = { ...P.emptyList(), profiles: [{ id: 'company', name: 'Acme', vendor: 'claude', way: 'gateway', company: true, walkthrough: true }] };
  const renamed = P.ensureCompany(walk, { name: 'Acme Corp' });
  assert.deepStrictEqual(P.byId(renamed, 'company'), { id: 'company', name: 'Acme Corp', vendor: 'claude', way: 'gateway', company: true, walkthrough: true });
  assert.strictEqual(P.ordered(P.ensureCompany(renamed, { name: 'Acme Corp' })).length, 1, 'no second company profile');
}
{
  const raw = { version: 1, last: { claude: 'a', codex: 5 }, profiles: [
    { id: 'a', name: 'One', vendor: 'claude', way: 'apiKey', keyFile: '~/k', junk: 1 },
    { id: 'a', name: 'Two', vendor: 'claude', way: 'signIn' },
    { id: 'b', name: ' one ', vendor: 'claude', way: 'signIn' },
    { id: 'c', name: 'Bed', vendor: 'codex', way: 'bedrock', aws: { profile: 'dev', region: 'us-east-1' } },
  ] };
  const c = P.cleanList(raw);
  assert.deepStrictEqual(c.profiles.map((p) => p.id), ['a', 'c'], 'repeated ids and names dropped');
  assert.strictEqual(c.profiles[0].junk, undefined, 'unknown fields dropped');
  assert.deepStrictEqual(c.last, { claude: 'a', codex: null });
  assert.strictEqual(P.lastUsed(c, 'codex').id, 'c');
}

// ---- the order is the user's (Sean, 2026-12-05: "company profile movable too"): the list's own, as the file has it, the
// company's too. A move puts a profile before another, or last; the new tab's default (lastUsed's first) follows it
{
  let m = P.emptyList();
  for (const [id, name] of [['p-1', 'One'], ['p-2', 'Two'], ['p-3', 'Three']]) ({ list: m } = P.addProfile(m, { name, vendor: 'claude', way: 'apiKey', keyFile: '~/k' + id }, { id }));
  m = P.ensureCompany(m, { name: 'Acme' });
  const ids = (x) => P.ordered(x).map((p) => p.id);
  assert.deepStrictEqual(ids(m), ['company', 'p-1', 'p-2', 'p-3'], 'a company profile that comes is put first');
  const before = JSON.stringify(m);
  assert.deepStrictEqual(ids(P.moveProfile(m, 'company', 'p-3')), ['p-1', 'p-2', 'company', 'p-3'], "the company's, moved");
  assert.strictEqual(JSON.stringify(m), before, 'the argument is not changed');
  assert.deepStrictEqual(ids(P.moveProfile(m, 'p-3', 'company')), ['p-3', 'company', 'p-1', 'p-2'], 'to the top');
  assert.deepStrictEqual(ids(P.moveProfile(m, 'p-1', null)), ['company', 'p-2', 'p-3', 'p-1'], 'none to go before: last');
  assert.deepStrictEqual(ids(P.moveProfile(m, 'p-2', 'p-1')), ['company', 'p-2', 'p-1', 'p-3'], 'up one');
  assert.deepStrictEqual(ids(P.moveProfile(m, 'p-1', 'p-3')), ['company', 'p-2', 'p-1', 'p-3'], 'down one');
  for (const [id, to] of [['p-1', 'p-2'], ['p-1', 'p-1'], ['p-3', null]]) assert.deepStrictEqual(ids(P.moveProfile(m, id, to)), ids(m), `where it is already: ${id} before ${to}`);
  assert.throws(() => P.moveProfile(m, 'p-9', 'p-1'), /No such profile\./);
  assert.throws(() => P.moveProfile(m, 'p-1', 'p-9'), /No such profile\./, 'nor one to go before');
  // the order is the file's, the company's wherever it is; what else changes the list keeps it
  const moved = P.cleanList(JSON.parse(JSON.stringify(P.moveProfile(m, 'company', null))));
  assert.deepStrictEqual(ids(moved), ['p-1', 'p-2', 'p-3', 'company'], 'read back as written');
  assert.deepStrictEqual(ids(P.ensureCompany(moved, { name: 'Acme Corp' })), ['p-1', 'p-2', 'p-3', 'company'], 'the company file renaming it: where it was');
  assert.deepStrictEqual(ids(P.renameProfile(moved, 'p-2', 'Deux')), ['p-1', 'p-2', 'p-3', 'company']);
  assert.deepStrictEqual(ids(P.removeProfile(moved, 'p-2').list), ['p-1', 'p-3', 'company']);
  assert.deepStrictEqual(ids(P.addProfile(moved, { name: 'Four', vendor: 'claude', way: 'signIn' }, { id: 'p-4' }).list), ['p-1', 'p-2', 'p-3', 'company', 'p-4'], 'one added goes last');
  // a new tab with no last-used profile takes its vendor's first, as ordered now; the walkthrough's is the first marked
  assert.strictEqual(P.lastUsed(moved, 'claude').id, 'p-1');
  assert.strictEqual(P.lastUsed(P.moveProfile(moved, 'p-3', 'p-1'), 'claude').id, 'p-3');
  const marked = { ...moved, profiles: moved.profiles.map((p) => (p.id === 'company' || p.id === 'p-2' ? { ...p, walkthrough: true } : p)) };
  assert.strictEqual(P.walkthroughOf(marked).id, 'p-2', 'two marked: the first in the order');
}

// ---- several profiles moved together, in the order given (note 232, "New group…")
{
  let m = P.emptyList();
  for (const id of ['a', 'b', 'c', 'd']) ({ list: m } = P.addProfile(m, { name: id, vendor: 'claude', way: 'signIn' }, { id }));
  const ids = (x) => P.ordered(x).map((p) => p.id);
  const before = JSON.stringify(m);
  assert.deepStrictEqual(ids(P.moveProfiles(m, ['d', 'b'], 'a')), ['d', 'b', 'a', 'c']);
  assert.strictEqual(JSON.stringify(m), before, 'the argument is not changed');
  assert.deepStrictEqual(ids(P.moveProfiles(m, ['a', 'c'], null)), ['b', 'd', 'a', 'c'], 'none to go before: last');
  assert.deepStrictEqual(ids(P.moveProfiles(m, ['d', 'nope', 'b'], 'a')), ['d', 'b', 'a', 'c'], 'one not listed is passed over');
  assert.deepStrictEqual(ids(P.moveProfiles(m, ['d', 'b'], 'b')), ['a', 'd', 'b', 'c'], 'before one of them: where the topmost stands');
  assert.deepStrictEqual(ids(P.moveProfiles(m, ['d', 'b'], 'd')), ['a', 'd', 'b', 'c'], 'whichever of them is named');
  assert.deepStrictEqual(ids(P.moveProfiles(m, ['b', 'a'], 'a')), ['b', 'a', 'c', 'd'], 'at the top');
  assert.deepStrictEqual(ids(P.moveProfiles(m, ['c', 'c'], 'a')), ['c', 'a', 'b', 'd'], 'named twice: there once');
  assert.deepStrictEqual(ids(P.moveProfiles(m, ['nope'], null)), ids(m));
  assert.throws(() => P.moveProfiles(m, ['a'], 'nope'), /No such profile\./);
}

// ---- a user profile named like the company gets a number
{
  let m = P.emptyList();
  ({ list: m } = P.addProfile(m, { name: 'acme', vendor: 'claude', way: 'signIn' }, { id: 'p-9' }));
  const r = P.ensureCompany(m, { name: ' Acme ' });
  assert.strictEqual(P.byId(r, 'company').name, 'Acme', 'the company keeps its name');
  assert.strictEqual(P.byId(r, 'p-9').name, 'acme 2', "the user's profile takes a number");
  assert.strictEqual(P.byId(m, 'p-9').name, 'acme', 'the argument is not changed');
  assert.strictEqual(P.cleanList(JSON.parse(JSON.stringify(r))).profiles.length, 2, 'both survive a reload');
}

// ---- a name is at most 200 characters wherever the UI writes one (Add, Rename, Change…), each through nameError (R82);
// a longer one, hand-edited, still loads, and the list's own edits that don't name it leave it be
{
  const TOO_LONG = "A profile's name can be at most 200 characters.";
  const n200 = 'N'.repeat(200), n201 = 'N'.repeat(201);
  let m = P.emptyList();
  assert.strictEqual(P.nameError(m, n200), null, '200: fine');
  assert.strictEqual(P.nameError(m, `  ${n200}  `), null, 'counted after the trim');
  assert.strictEqual(P.nameError(m, n201), TOO_LONG, '201: refused');
  assert.strictEqual(P.nameError(m, '𝒜'.repeat(200)), null, 'characters, not UTF-16 units');
  assert.strictEqual(P.nameError(m, '𝒜'.repeat(201)), TOO_LONG);
  // Add
  assert.throws(() => P.addProfile(m, { name: n201, vendor: 'claude', way: 'signIn' }, { id: 'p-x' }), (e) => e.message === TOO_LONG, 'Add: 201 refused');
  ({ list: m } = P.addProfile(m, { name: n200, vendor: 'claude', way: 'apiKey', keyFile: '~/k' }, { id: 'p-a' }));
  assert.strictEqual(P.byId(m, 'p-a').name, n200, 'Add: 200 kept');
  // Rename
  assert.throws(() => P.renameProfile(m, 'p-a', n201), (e) => e.message === TOO_LONG, 'Rename: 201 refused');
  assert.strictEqual(P.byId(P.renameProfile(m, 'p-a', 'M'.repeat(200)), 'p-a').name, 'M'.repeat(200), 'Rename: 200 kept');
  // Change…
  assert.throws(() => P.changeProfile(m, 'p-a', { name: n201, keyFile: '~/k2' }), (e) => e.message === TOO_LONG, 'Change…: 201 refused');
  assert.strictEqual(P.byId(P.changeProfile(m, 'p-a', { name: 'M'.repeat(200) }), 'p-a').name, 'M'.repeat(200), 'Change…: 200 kept');
  assert.strictEqual(P.byId(m, 'p-a').name, n200, 'the argument is not changed');
  // hand-edited longer: it loads; a change that doesn't name it (Connect Claude setting its fields) keeps it
  const hand = P.cleanList({ version: 1, profiles: [{ id: 'p-h', name: n201, vendor: 'claude', way: 'apiKey', keyFile: '~/k' }] });
  assert.strictEqual(P.byId(hand, 'p-h').name, n201, 'a hand-edited longer name loads');
  assert.deepStrictEqual(P.byId(P.changeProfile(hand, 'p-h', { keyFile: '~/k3' }), 'p-h'), { id: 'p-h', name: n201, vendor: 'claude', way: 'apiKey', keyFile: '~/k3' });
  // the company's name taken by a long one: the user's takes a number, and nothing waits on its length
  const clash = P.ensureCompany(hand, { name: n201 });
  assert.deepStrictEqual([P.byId(clash, 'company').name, P.byId(clash, 'p-h').name], [n201, `${n201} 2`]);
  assert.strictEqual(P.uniqueName(hand, n201), `${n201} 2`);
}
// the company's sign-in profile (note 821): before the gateway's, locked, its folder kept
{
  const ids = (x) => P.ordered(x).map((p) => p.id);
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const SI = { name: 'Claude Enterprise', folder: '~/.claude' };
  const fresh = P.ensureCompanySignIn(P.ensureCompany(P.emptyList(), { name: 'Acme' }), SI);
  assert.deepStrictEqual(ids(fresh), ['company-sign-in', 'company'], 'a new machine: first, before the gateway\'s');
  assert.deepStrictEqual(P.byId(fresh, 'company-sign-in'), { id: 'company-sign-in', name: 'Claude Enterprise', vendor: 'claude', way: 'signIn', company: true, folder: '~/.claude' });
  assert.strictEqual(P.lastUsed(fresh, 'claude').id, 'company-sign-in', 'new tabs start on it');
  assert.deepStrictEqual(P.cleanList(JSON.parse(JSON.stringify(fresh))), fresh, 'a reload keeps it');
  let base = P.emptyList();
  for (const [id, name] of [['p-1', 'One'], ['p-2', 'Two']]) ({ list: base } = P.addProfile(base, { name, vendor: 'claude', way: 'apiKey', keyFile: '~/k' + id }, { id }));
  // the gateway's moved by the user: just before it; none: first
  const moved = P.moveProfile(P.ensureCompany(base, { name: 'Acme' }), 'company', null);
  assert.deepStrictEqual(ids(P.ensureCompanySignIn(moved, SI)), ['p-1', 'p-2', 'company-sign-in', 'company'], 'just before the gateway\'s');
  assert.deepStrictEqual(ids(P.ensureCompanySignIn(base, SI)), ['company-sign-in', 'p-1', 'p-2'], 'no gateway profile: first');
  // own folder: made kept; again with another name: the name follows; place, folder, made and walkthrough kept; one
  // profile only
  const own = P.ensureCompanySignIn(P.ensureCompany(base, { name: 'Acme' }), { name: 'Claude Enterprise', folder: '~/.claude-acme', made: { folder: true } });
  assert.deepStrictEqual(P.byId(own, 'company-sign-in').made, { folder: true }, 'made kept');
  const walk = clone(own);
  walk.profiles.find((p) => p.id === 'company-sign-in').walkthrough = true;
  const again = P.ensureCompanySignIn(walk, { name: ' Claude Max ', folder: '~/.other' });
  assert.deepStrictEqual(ids(again), ids(own), 'again: one only, in its place');
  assert.deepStrictEqual(P.byId(again, 'company-sign-in'), { id: 'company-sign-in', name: 'Claude Max', vendor: 'claude', way: 'signIn', company: true, walkthrough: true, folder: '~/.claude-acme', made: { folder: true } });
  // a user's profile with its name takes a number (key match, as ensureCompany's): 'Claude Enterprise 2', its folder
  // untouched
  let mine = P.emptyList();
  ({ list: mine } = P.addProfile(mine, { name: 'claude enterprise', vendor: 'claude', way: 'signIn', folder: '~/.mine' }, { id: 'p-m' }));
  const taken = P.ensureCompanySignIn(mine, SI);
  assert.deepStrictEqual(P.byId(taken, 'p-m').name, 'claude enterprise 2', 'the user\'s takes a number');
  assert.deepStrictEqual(P.byId(taken, 'p-m').folder, '~/.mine', 'its folder untouched');
  // holdLast: [company, p-1], no last → last.claude 'company'; without holdLast → unset; with last set → unchanged
  const gw = P.ensureCompany(P.addProfile(P.emptyList(), { name: 'One', vendor: 'claude', way: 'apiKey', keyFile: '~/k' }, { id: 'p-1' }).list, { name: 'Acme' });
  assert.deepStrictEqual(ids(gw), ['company', 'p-1']);
  assert.strictEqual(P.ensureCompanySignIn(gw, SI, { holdLast: true }).last.claude, 'company', 'holdLast: where new tabs started');
  assert.strictEqual(P.ensureCompanySignIn(gw, SI).last.claude, null, 'without holdLast: unset');
  const set = clone(gw);
  set.last.claude = 'p-1';
  assert.strictEqual(P.ensureCompanySignIn(set, SI, { holdLast: true }).last.claude, 'p-1', 'last set: unchanged');
  // a last used that names no listed Claude profile is as none: held on the first, as new tabs started there; not on
  // the sign-in profile, signed out, now first
  const stale = clone(gw);
  stale.last.claude = 'p-gone';
  assert.strictEqual(P.lastUsed(stale, 'claude').id, 'company', 'new tabs started on the first');
  const held = P.ensureCompanySignIn(stale, SI, { holdLast: true });
  assert.deepStrictEqual([held.last.claude, P.lastUsed(held, 'claude').id], ['company', 'company'], 'stale: held');
  stale.last.claude = 'p-codex';   // an id of another vendor's is no Claude profile's
  stale.profiles.push({ id: 'p-codex', name: 'Codex', vendor: 'codex', way: 'chatgpt' });
  assert.strictEqual(P.ensureCompanySignIn(stale, SI, { holdLast: true }).last.claude, 'company', 'another vendor\'s: held');
  stale.last.claude = 'company-sign-in';   // its own id, from before it went: listed again, so kept
  assert.strictEqual(P.ensureCompanySignIn(stale, SI, { holdLast: true }).last.claude, 'company-sign-in', 'its own: kept');
  // null: off the list, last.claude cleared when it was it, kept when it was another
  assert.deepStrictEqual(ids(P.ensureCompanySignIn(fresh, null)), ['company'], 'null: off the list');
  const was = clone(fresh);
  was.last.claude = 'company-sign-in';
  assert.strictEqual(P.ensureCompanySignIn(was, null).last.claude, null, 'null: last cleared when it was it');
  was.last.claude = 'company';
  assert.strictEqual(P.ensureCompanySignIn(was, null).last.claude, 'company', 'null: last kept when another');
  for (const f of [(l) => P.renameProfile(l, 'company-sign-in', 'X'), (l) => P.changeProfile(l, 'company-sign-in', { folder: '/x' }), (l) => P.removeProfile(l, 'company-sign-in')]) assert.throws(() => f(fresh), /company's profile/);
}
console.log('PROFILES OK');
