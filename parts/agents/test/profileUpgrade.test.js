'use strict';
// Today's ways as profiles: the upgrade of an existing install, once, without duplicates; and the walkthrough's profile
// Connect Claude sets up.
const assert = require('assert');
const P = require('../src/profiles');
const U = require('../src/profileUpgrade');
const C = require('../src/claudeConnections');

assert.strictEqual(C.OPENAI_KEY_FILE, '~/.config/agentic-works/openai-key');
assert.deepStrictEqual(U.UPGRADE_NAMES, {
  gateway: 'AI gateway', subscription: 'claude (personal)', apiKey: 'Anthropic API key', bedrock: 'Bedrock',
  'codex:chatgpt': 'codex', 'codex:api': 'OpenAI API key', 'codex:bedrock': 'Codex on Bedrock',
});

const ids = () => { let n = 0; return () => `p-${++n}`; };
const base = { ranBefore: true, connection: null, newTabsOnGateway: false, windowBackend: 'subscription' };

// A fresh install makes nothing.
assert.deepStrictEqual(
  U.upgradeInstall(P.emptyList(), { ...base, ranBefore: false, connection: 'subscription', ctx: { company: false, newId: ids() } }),
  P.emptyList());

// Connect Claude's way becomes the last used, and the walkthrough profile (R5).
{
  const l = U.upgradeInstall(P.emptyList(), { ...base, connection: 'subscription', ctx: { company: false, newId: ids() } });
  assert.deepStrictEqual(l.profiles, [{ id: 'p-1', name: 'claude (personal)', vendor: 'claude', way: 'signIn', folder: '~/.claude', walkthrough: true }]);
  assert.strictEqual(l.last.claude, 'p-1');
}

// With no Connect Claude record, the last tab's place is the last used.
{
  const co = P.ensureCompany(P.emptyList(), { name: 'Acme' });
  const l = U.upgradeInstall(co, { ...base, newTabsOnGateway: true, ctx: { company: true, newId: ids() } });
  assert.strictEqual(l.last.claude, 'company');
  assert.strictEqual(l.profiles.length, 1);
  assert.notStrictEqual(P.byId(l, 'company').walkthrough, true, 'no Connect Claude record: no walkthrough mark');
  const w = U.upgradeInstall(P.emptyList(), { ...base, windowBackend: 'api', ctx: { company: false, aws: { profile: 'dev', region: 'us-east-1' }, newId: ids() } });
  assert.strictEqual(P.byId(w, w.last.claude).way, 'bedrock');
}

// R5: Connect Claude on the gateway with a company file marks the company's profile.
{
  const co = P.ensureCompany(P.emptyList(), { name: 'Acme' });
  const l = U.upgradeInstall(co, { ...base, connection: 'gateway', ctx: { company: true, newId: ids() } });
  assert.strictEqual(P.byId(l, 'company').walkthrough, true);
  assert.strictEqual(l.last.claude, 'company');
}

// R25: the backend an earlier build put every Codex tab on, when it set one, becomes a profile and Codex's last used;
// one listed already is the one noted. Never set, no Codex profile is made; a fresh install makes none either.
{
  for (const [codexBackend, name, way] of [['bedrock', 'Codex on Bedrock', 'bedrock'], ['api', 'OpenAI API key', 'openaiKey'], ['chatgpt', 'codex', 'chatgpt']]) {
    const l = U.upgradeInstall(P.emptyList(), { ...base, connection: 'subscription', codexBackend, ctx: { company: false, newId: ids() } });
    const x = l.profiles.find((p) => p.vendor === 'codex') || {};
    assert.deepStrictEqual([x.name, x.way, l.last.codex, P.byId(l, l.last.claude).way], [name, way, x.id, 'signIn'], `${codexBackend}: Codex's, and Claude's as before`);
  }
  for (const codexBackend of [undefined, '']) {
    const l = U.upgradeInstall(P.emptyList(), { ...base, codexBackend, ctx: { company: false, newId: ids() } });
    assert.deepStrictEqual([l.profiles.filter((p) => p.vendor === 'codex'), l.last.codex], [[], null], 'never set: none');
  }
  const had = U.profileForWay(P.emptyList(), 'codex:bedrock', { company: false, newId: () => 'x-1' }).list;
  const l = U.upgradeInstall(had, { ...base, codexBackend: 'bedrock', ctx: { company: false, newId: ids() } });
  assert.deepStrictEqual([l.profiles.filter((p) => p.vendor === 'codex').map((p) => p.id), l.last.codex], [['x-1'], 'x-1'], 'listed already: noted, not made again');
  assert.deepStrictEqual(U.upgradeInstall(P.emptyList(), { ...base, ranBefore: false, codexBackend: 'bedrock', ctx: { company: false, newId: ids() } }), P.emptyList());
}

// With a company file the gateway is the company's.
assert.strictEqual(
  U.profileForWay(P.ensureCompany(P.emptyList(), { name: 'Acme' }), 'gateway', { company: true }).id, 'company');

// A company without a company profile falls back to a gateway profile on the setting's file.
{
  const r = U.profileForWay(P.emptyList(), 'gateway', { company: true, gatewayFile: '~/acme/gw.json', newId: ids() });
  assert.deepStrictEqual(P.byId(r.list, r.id), { id: 'p-1', name: 'AI gateway', vendor: 'claude', way: 'gateway', gatewayFile: '~/acme/gw.json' });
}

// A second install reuses, never makes twice.
{
  const ctx = { company: false, newId: ids() };
  const a = U.profileForWay(P.emptyList(), 'subscription', ctx);
  const b = U.profileForWay(a.list, 'subscription', ctx);
  assert.strictEqual(b.id, a.id);
  const c = U.profileForWay(b.list, 'codex:api', ctx);
  assert.strictEqual(c.list.profiles.length, 2);
  assert.deepStrictEqual(P.byId(c.list, c.id), { id: 'p-2', name: 'OpenAI API key', vendor: 'codex', way: 'openaiKey', keyFile: C.OPENAI_KEY_FILE });
  assert.strictEqual(U.profileForWay(c.list, 'codex:api', ctx).id, c.id);
  const k = U.profileForWay(c.list, 'apiKey', ctx);
  assert.strictEqual(P.byId(k.list, k.id).keyFile, C.ANTHROPIC_KEY_FILE);
  assert.strictEqual(P.byId(k.list, k.id).made, undefined, 'no made: Remove leaves today\'s files');
  // The one ChatGPT profile is found again, not made twice.
  const g = U.profileForWay(k.list, 'codex:chatgpt', ctx);
  assert.strictEqual(U.profileForWay(g.list, 'codex:chatgpt', ctx).id, g.id);
  assert.strictEqual(g.list.profiles.filter((p) => p.way === 'chatgpt').length, 1);
}

// A taken name gets a number.
{
  let l = P.emptyList();
  ({ list: l } = P.addProfile(l, { name: 'claude (personal)', vendor: 'claude', way: 'signIn', folder: '~/other' }, { id: 'u-1' }));
  const r = U.profileForWay(l, 'subscription', { company: false, newId: ids() });
  assert.strictEqual(P.byId(r.list, r.id).name, 'claude (personal) 2');
  assert.strictEqual(r.list.profiles.length, 2);
}

// Bedrock keeps Connect Claude's profile and region; a different one is a new profile.
{
  const aws = { profile: 'dev', region: 'us-east-1' };
  const r = U.profileForWay(P.emptyList(), 'bedrock', { company: false, aws, newId: ids() });
  assert.deepStrictEqual(P.byId(r.list, r.id).aws, aws);
  assert.strictEqual(U.profileForWay(r.list, 'bedrock', { company: false, aws: { ...aws }, newId: ids() }).id, r.id);
  const other = U.profileForWay(r.list, 'bedrock', { company: false, aws: { profile: 'prod', region: 'us-east-1' }, newId: () => 'p-9' });
  assert.strictEqual(other.id, 'p-9');
  assert.strictEqual(other.list.profiles[1].name, 'Bedrock 2');
}

// Claude and Codex both have a way named bedrock: after Claude's, Codex's is a profile of its own, found again after.
{
  const ctx = { company: false, aws: { profile: 'dev', region: 'us-east-1' }, newId: ids() };
  const c = U.profileForWay(P.emptyList(), 'bedrock', ctx);
  const x = U.profileForWay(c.list, 'codex:bedrock', ctx);
  assert.notStrictEqual(x.id, c.id, 'not Claude\'s');
  assert.deepStrictEqual(P.byId(x.list, x.id), { id: 'p-2', name: 'Codex on Bedrock', vendor: 'codex', way: 'bedrock' });
  assert.strictEqual(U.profileForWay(x.list, 'codex:bedrock', ctx).id, x.id, 'reused');
  assert.strictEqual(U.profileForWay(x.list, 'bedrock', ctx).id, c.id, 'and Claude\'s is still Claude\'s');
}

// Gateway without a company reuses a profile on the same file.
{
  const ctx = { company: false, gatewayFile: '~/gw.json', newId: ids() };
  const a = U.profileForWay(P.emptyList(), 'gateway', ctx);
  assert.strictEqual(U.profileForWay(a.list, 'gateway', ctx).id, a.id);
  assert.notStrictEqual(U.profileForWay(a.list, 'gateway', { ...ctx, gatewayFile: '~/gw2.json' }).id, a.id);
}

// Connect Claude sets up the walkthrough's profile (R66, R67): the one marked, and Claude's last used.
{
  const marked = (l) => l.profiles.filter((p) => p.walkthrough).map((p) => p.id);
  const ctx = (o) => ({ company: false, gatewayFile: '~/gw.env', aws: { profile: 'dev', region: 'us-east-1' }, newId: ids(), ...o });
  const HOME = { id: 'p-0', name: 'claude (personal)', vendor: 'claude', way: 'signIn', folder: '~/.claude' };
  const KEY = { id: 'p-k', name: 'Anthropic API key', vendor: 'claude', way: 'apiKey', keyFile: C.ANTHROPIC_KEY_FILE };
  const BED = { id: 'p-b', name: 'Bedrock', vendor: 'claude', way: 'bedrock', aws: { profile: 'dev', region: 'us-east-1' } };
  const GW = { id: 'p-g', name: 'AI gateway', vendor: 'claude', way: 'gateway', gatewayFile: '~/gw.env' };
  const CODEX = { id: 'p-c', name: 'codex', vendor: 'codex', way: 'chatgpt' };
  const listOf = (...ps) => ps.reduce((l, p) => P.addProfile(l, p, { id: p.id }).list, P.emptyList());
  const walk = (p) => ({ ...p, walkthrough: true });

  // 1. the gateway with a usable company file: the company's. The mark moves to it; the profile it was on stays, with
  // its login
  {
    const l = P.noteUsed(P.ensureCompany(listOf(walk(HOME), CODEX), { name: 'Acme' }), 'p-c');
    const r = U.setUpWalkthrough(l, 'gateway', ctx({ company: true }));
    assert.deepStrictEqual([r.id, r.edited, r.made, marked(r.list), r.list.last], ['company', false, false, ['company'], { claude: 'company', codex: 'p-c' }], 'the company\'s, marked alone, and Claude\'s last used; Codex\'s left alone');
    assert.deepStrictEqual(P.byId(r.list, 'p-0'), HOME, 'the profile it was on stays, with its login');
    assert.strictEqual(r.list.profiles.length, 3, 'none made');
  }
  // a company file that can't be used: the company's is neither taken nor edited, though it is the one marked; a
  // profile on the window's gateway file is made
  {
    const company = walk(P.ensureCompany(P.emptyList(), { name: 'Acme' }).profiles[0]);
    const r = U.setUpWalkthrough({ ...P.emptyList(), profiles: [company] }, 'gateway', ctx());
    assert.deepStrictEqual([r.edited, r.made, P.byId(r.list, r.id), marked(r.list)], [false, true, { id: 'p-1', name: 'AI gateway', vendor: 'claude', way: 'gateway', gatewayFile: '~/gw.env', walkthrough: true }, ['p-1']]);
    assert.deepStrictEqual(P.byId(r.list, 'company'), { id: 'company', name: 'Acme', vendor: 'claude', way: 'gateway', company: true });
  }

  // 2. a Claude profile listed for the same place, ahead of the walkthrough's own: none made twice, and the walkthrough's
  // left as it was
  for (const [way, listed, why] of [
    ['subscription', HOME, '~/.claude\'s login'],
    ['apiKey', KEY, 'Connect Claude\'s key file'],
    ['gateway', GW, 'the window\'s gateway file'],
    ['bedrock', BED, 'the same AWS profile and region'],
  ]) {
    const other = { ...BED, id: 'p-w', name: 'Bedrock 2', aws: { profile: 'prod', region: 'eu-west-1' } };   // the one marked, of Bedrock's way
    const r = U.setUpWalkthrough(listOf(listed === HOME ? KEY : HOME, listed, walk(other)), way, ctx());
    assert.deepStrictEqual([r.id, r.edited, r.made, marked(r.list), r.list.last.claude, r.list.profiles.length], [listed.id, false, false, [listed.id], listed.id, 3], `${way}: ${why}`);
    assert.deepStrictEqual(P.byId(r.list, 'p-w'), other, `${way}: the one marked before stays as it was`);
  }

  // 3. else the walkthrough's profile, of that way and not the company's, edited to the new place: its id and name kept
  {
    const r = U.setUpWalkthrough(listOf(HOME, walk(BED)), 'bedrock', ctx({ aws: { profile: 'prod', region: 'eu-west-1' } }));
    assert.deepStrictEqual([r.id, r.edited, r.made, P.byId(r.list, 'p-b'), r.list.last.claude, r.list.profiles.length], ['p-b', true, false, { ...walk(BED), aws: { profile: 'prod', region: 'eu-west-1' } }, 'p-b', 2], 'Bedrock run again, in another region');
    const g = U.setUpWalkthrough(listOf(walk(GW)), 'gateway', ctx({ gatewayFile: '~/other/gw.env' }));
    assert.deepStrictEqual([g.id, g.edited, P.byId(g.list, 'p-g')], ['p-g', true, { ...walk(GW), gatewayFile: '~/other/gw.env' }], 'the gateway, on another file');
  }

  // 4. else a new one, named as the upgrade names it; the walkthrough's of another way stays, with its key
  {
    const r = U.setUpWalkthrough(listOf(HOME, walk(KEY)), 'bedrock', ctx());
    assert.deepStrictEqual([r.edited, r.made, P.byId(r.list, r.id), marked(r.list), r.list.last.claude], [false, true, { id: 'p-1', name: 'Bedrock', vendor: 'claude', way: 'bedrock', aws: { profile: 'dev', region: 'us-east-1' }, walkthrough: true }, ['p-1'], 'p-1']);
    assert.deepStrictEqual(P.byId(r.list, 'p-k'), KEY, 'the key\'s profile stays, its key with it');
    const f = U.setUpWalkthrough(P.emptyList(), 'subscription', ctx());
    assert.deepStrictEqual([f.list.profiles, f.list.last.claude], [[{ ...HOME, id: 'p-1', walkthrough: true }], 'p-1'], 'a first run');
  }

  // two marked (two installs' upgrades, say): one is left marked
  {
    const r = U.setUpWalkthrough(listOf(walk(HOME), walk(KEY)), 'apiKey', ctx());
    assert.deepStrictEqual([r.id, marked(r.list)], ['p-k', ['p-k']]);
  }
  assert.throws(() => U.setUpWalkthrough(P.emptyList(), 'codex:api', ctx()), /No such way/, 'Claude\'s ways only');
}

// a gateway key saved, the company naming a sign-in profile: the last used stays when there is one (note 133), so a
// sign-in done first in Get started stays where new tabs start; with none, the gateway becomes it
{
  const marked = (l) => l.profiles.filter((p) => p.walkthrough).map((p) => p.id);
  const gatewayFile = '~/gw.env';
  const listed = P.ensureCompanySignIn(P.ensureCompany(P.emptyList(), { name: 'Acme' }), { name: 'Claude Enterprise', folder: '~/.claude' });
  assert.deepStrictEqual(listed.profiles.map((p) => p.id), ['company-sign-in', 'company']);
  const signedIn = P.noteUsed(listed, 'company-sign-in');
  const r = U.setUpWalkthrough(signedIn, 'gateway', { company: true, companySignIn: true, gatewayFile });
  assert.deepStrictEqual([r.id, r.list.last.claude, marked(r.list)], ['company', 'company-sign-in', ['company']], 'the last used stays; the walkthrough\'s mark on the gateway\'s');
  const none = U.setUpWalkthrough(listed, 'gateway', { company: true, companySignIn: true, gatewayFile });
  assert.deepStrictEqual([none.list.last.claude, marked(none.list)], ['company', ['company']], 'none used yet: the gateway\'s');
  const gone = U.setUpWalkthrough({ ...signedIn, last: { claude: 'p-9', codex: null } }, 'gateway', { company: true, companySignIn: true, gatewayFile });
  assert.strictEqual(gone.list.last.claude, 'company', 'a last used no longer listed is none');
  const plain = U.setUpWalkthrough(signedIn, 'gateway', { company: true, gatewayFile });
  assert.deepStrictEqual([plain.list.last.claude, marked(plain.list)], ['company', ['company']], 'without the company\'s sign-in profile: the gateway\'s, as before');
  const subscription = U.setUpWalkthrough(P.noteUsed(listed, 'company'), 'subscription', { company: true, companySignIn: true, newId: () => 'p-1' });
  assert.strictEqual(subscription.list.last.claude, subscription.id, 'another way: its profile, as before');
}

// legacyWay.
const w = (t, o = {}) => U.legacyWay(t, o);
assert.strictEqual(w({ kind: 'claude', gateway: true }), 'gateway');
assert.strictEqual(w({ kind: 'claude', own: 'api' }), 'bedrock');
assert.strictEqual(w({ kind: 'claude', own: '' }, { windowBackend: 'api' }), 'bedrock');
assert.strictEqual(w({ kind: 'claude', own: 'subscription' }), 'subscription');
assert.strictEqual(w({ kind: 'claude', own: 'apiKey' }), 'apiKey');
assert.strictEqual(w({ kind: 'claude', own: '' }, { windowBackend: 'apiKey' }), 'apiKey');
assert.strictEqual(w({ kind: 'codex' }, { codexBackend: 'api' }), 'codex:api');
assert.strictEqual(w({ kind: 'codex' }, { codexBackend: 'chatgpt' }), 'codex:chatgpt');

// Pure: the argument is left alone.
{
  const l = P.emptyList();
  const before = JSON.stringify(l);
  U.upgradeInstall(l, { ...base, connection: 'apiKey', ctx: { company: false, newId: ids() } });
  assert.strictEqual(JSON.stringify(l), before);
  // the walkthrough's Bedrock, and ~/.claude's login, unmarked
  const newId = ids(), bedrock = U.profileForWay(l, 'bedrock', { company: false, aws: { profile: '', region: 'us-east-1' }, newId }).list;
  const one = U.profileForWay(bedrock, 'subscription', { company: false, newId }).list;
  one.profiles[0].walkthrough = true;
  const was = JSON.stringify(one);
  U.setUpWalkthrough(one, 'bedrock', { company: false, aws: { profile: 'dev', region: 'us-west-2' }, newId: ids() });   // edited
  U.setUpWalkthrough(one, 'apiKey', { company: false, newId: ids() });   // made
  U.setUpWalkthrough(one, 'subscription', { company: false, newId: ids() });   // reused: the mark moved to the login's
  assert.strictEqual(JSON.stringify(one), was, 'setUpWalkthrough too');
}
console.log('profileUpgrade.test.js ok');
