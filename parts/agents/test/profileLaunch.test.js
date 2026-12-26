'use strict';
// A profile as a process's settings: nothing here runs claude or codex, or touches a real home.
const assert = require('assert');
const { claudeLaunchOf, codexLaunchOf, profileReady, SIGN_IN_CLEARS, SIGN_IN_REMOVES, CODEX_BACKEND_OF_WAY } = require('../src/profileLaunch.js');
const { cloudSwitches } = require('../src/gateway.js');

const gw = { ok: true, vars: { ANTHROPIC_BASE_URL: 'https://gw.acme.example', ANTHROPIC_AUTH_TOKEN: 't' } };
const ctx = { home: '/h', env: {}, settingsEnv: () => ({}), gateway: () => gw, companyGateway: () => null, machinePinned: () => false, codexBedrock: () => ({ region: 'us-west-2' }),
  readKey: (f) => (f.endsWith('anthropic-key') ? 'sk-ant-x' : f.endsWith('openai-key') ? 'sk-o' : '') };

const own = claudeLaunchOf({ id: 'p-1', vendor: 'claude', way: 'signIn', folder: '~/.config/agentic-works/profiles/p-1/claude' }, ctx);
assert.deepStrictEqual(own.opts.env, { CLAUDE_CONFIG_DIR: '/h/.config/agentic-works/profiles/p-1/claude', ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '', CLAUDE_CODE_OAUTH_TOKEN: '', ...cloudSwitches(false) });
assert.strictEqual(own.opts.signIn, true);
assert.strictEqual(own.backend, 'signIn');
assert.deepStrictEqual(SIGN_IN_CLEARS, ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN']);
assert.strictEqual(own.pinned, false, 'a machine that pins no gateway');
assert.strictEqual(claudeLaunchOf({ id: 'p-1', vendor: 'claude', way: 'signIn', folder: '~/x' }, Object.assign({}, ctx, { machinePinned: () => true })).pinned, true, 'pinned, so a tab is not restarted at every message (pinnedAtStart)');
const home = claudeLaunchOf({ id: 'p-2', vendor: 'claude', way: 'signIn', folder: '~/.claude' }, ctx);
assert.strictEqual('CLAUDE_CONFIG_DIR' in home.opts.env, false, "~/.claude runs as Claude Code's default folder");
// what a sign-in's process runs without (R34): ~/.claude's too, so its folder alone says where its login is
assert.deepStrictEqual([SIGN_IN_REMOVES, own.opts.unset, home.opts.unset], [['CLAUDE_SECURESTORAGE_CONFIG_DIR'], ['CLAUDE_SECURESTORAGE_CONFIG_DIR'], ['CLAUDE_SECURESTORAGE_CONFIG_DIR']]);
assert.strictEqual('unset' in claudeLaunchOf({ id: 'k', vendor: 'claude', way: 'apiKey', keyFile: '~/k' }, ctx).opts, false, 'a profile with no login has nothing to take out');
const pinnedSignIn = claudeLaunchOf({ id: 'p-2', vendor: 'claude', way: 'signIn', folder: '~/.claude' }, Object.assign({}, ctx, { machinePinned: () => true }));
assert.strictEqual(pinnedSignIn.opts.offGateway, undefined, 'signInSettings covers a pinned machine');

const key = { id: 'k', vendor: 'claude', way: 'apiKey', keyFile: '~/.config/agentic-works/anthropic-key' };
// its key, and nothing that would send it elsewhere or another credential in its place (R83); its settings say the same
assert.deepStrictEqual(claudeLaunchOf(key, ctx).opts.env, { ANTHROPIC_API_KEY: 'sk-ant-x', ANTHROPIC_AUTH_TOKEN: '', CLAUDE_CODE_OAUTH_TOKEN: '', ANTHROPIC_BASE_URL: '', ...cloudSwitches(false) });
assert.deepStrictEqual([claudeLaunchOf(key, ctx).opts.backend, claudeLaunchOf(key, ctx).opts.apiKey], [{ bedrock: false }, true]);
assert.deepStrictEqual(claudeLaunchOf(key, Object.assign({}, ctx, { machinePinned: () => true })).opts.offGateway, { bedrock: false });
assert.strictEqual(own.opts.apiKey, undefined, 'a sign-in is no API key');

const company = claudeLaunchOf({ id: 'company', vendor: 'claude', way: 'gateway', company: true }, ctx);
assert.strictEqual(company.opts.gateway.target, 'https://gw.acme.example');
assert.strictEqual(company.opts.gateway.key, 't');
assert.strictEqual(company.pinned, false);
let asked = 'unset';
claudeLaunchOf({ id: 'company', vendor: 'claude', way: 'gateway', company: true }, Object.assign({}, ctx, { gateway: (...a) => { asked = a; return gw; } }));
assert.deepStrictEqual(asked, [undefined], "the company's profile has no file: today's lookup");
claudeLaunchOf({ id: 'g', vendor: 'claude', way: 'gateway', gatewayFile: '~/g.env' }, Object.assign({}, ctx, { gateway: (f) => { asked = f; return gw; } }));
assert.strictEqual(asked, '~/g.env', 'a gateway profile reads its own file');
const withCompany = claudeLaunchOf({ id: 'company', vendor: 'claude', way: 'gateway', company: true }, Object.assign({}, ctx, { companyGateway: () => ({ baseUrls: ['https://gw.acme.example/', 'https://vpn.acme.example'] }) }));
assert.strictEqual(withCompany.opts.gateway.candidates.length, 2, 'the company\'s addresses are candidates when the file names one');

const bed = claudeLaunchOf({ id: 'b', vendor: 'claude', way: 'bedrock', aws: { profile: 'dev', region: 'eu-west-1' } }, ctx);
assert.deepStrictEqual(bed.opts.backend, { bedrock: true, aws: { profile: 'dev', region: 'eu-west-1' } });
assert.deepStrictEqual(bed.opts.env, cloudSwitches(true), 'on Bedrock, and on no other cloud');
assert.deepStrictEqual(claudeLaunchOf({ id: 'b', vendor: 'claude', way: 'bedrock', aws: { region: 'r' } }, Object.assign({}, ctx, { machinePinned: () => true })).opts.offGateway, { bedrock: true, aws: { region: 'r' } });
// on Bedrock, with the models ~/.claude/settings.json names for it (Gateway.bedrockNames), as terminal claude runs them
const NAMES = { ANTHROPIC_MODEL: 'us.anthropic.claude-opus-4-8', ANTHROPIC_DEFAULT_OPUS_MODEL: 'us.anthropic.claude-opus-4-8' };
const named = (profile, c) => claudeLaunchOf(profile, Object.assign({}, ctx, { settingsEnv: () => Object.assign({ AWS_REGION: 'us-west-2' }, NAMES) }, c)).opts;
const BED = { id: 'b', vendor: 'claude', way: 'bedrock', aws: { profile: 'dev', region: 'eu-west-1' } };
assert.deepStrictEqual(named(BED).backend, { bedrock: true, names: NAMES, aws: BED.aws }, 'the models it names, beside the profile and region');
assert.deepStrictEqual(named({ id: 'b', vendor: 'claude', way: 'bedrock' }).backend, { bedrock: true, names: NAMES }, 'with the machine\'s own AWS settings too');
assert.deepStrictEqual(named(BED, { env: { ANTHROPIC_BASE_URL: 'https://gw.acme.example' } }).backend, { bedrock: true, aws: BED.aws }, 'none beside a gateway the machine exports, whose names they are');
const offPin = named(BED, { machinePinned: () => true });
assert.deepStrictEqual([offPin.backend, offPin.offGateway], [undefined, { bedrock: true, aws: BED.aws }], 'nor off a pinned one');
assert.deepStrictEqual(named(BED, { settingsEnv: () => null }).backend, { bedrock: true, aws: BED.aws }, 'nor while the file can\'t be read, half saved say');
// no other way's process has them: the file isn't asked
for (const profile of [{ id: 'p-2', vendor: 'claude', way: 'signIn', folder: '~/.claude' }, key, { id: 'g', vendor: 'claude', way: 'gateway', gatewayFile: '~/g.env' }]) {
  named(profile, { settingsEnv: () => { throw new Error(`${profile.way}: asked what the file names`); } });
}

assert.deepStrictEqual(codexLaunchOf({ id: 'c', vendor: 'codex', way: 'chatgpt' }, ctx), { backend: 'chatgpt' });
assert.deepStrictEqual(codexLaunchOf({ id: 'o', vendor: 'codex', way: 'openaiKey', keyFile: '~/.config/agentic-works/openai-key' }, ctx), { backend: 'api', apiKey: 'sk-o' });
assert.deepStrictEqual(codexLaunchOf({ id: 'b', vendor: 'codex', way: 'bedrock' }, ctx), { backend: 'bedrock', bedrock: { region: 'us-west-2' } });
// each way's backend, as the tab tells where a thread was made by it (a thread can't cross between OpenAI and Bedrock)
assert.deepStrictEqual(CODEX_BACKEND_OF_WAY, { chatgpt: 'chatgpt', openaiKey: 'api', bedrock: 'bedrock' });
for (const way of Object.keys(CODEX_BACKEND_OF_WAY)) assert.strictEqual(codexLaunchOf({ id: 'x', vendor: 'codex', way }, ctx).backend, CODEX_BACKEND_OF_WAY[way], way);
// ruling R9: an empty key file falls back to OPENAI_API_KEY from the environment
const emptyO = { id: 'o', vendor: 'codex', way: 'openaiKey', keyFile: '~/none-key' };
assert.deepStrictEqual(codexLaunchOf(emptyO, Object.assign({}, ctx, { env: { OPENAI_API_KEY: 'sk-env' } })), { backend: 'api', apiKey: 'sk-env' });

// profileReady
const R = (p, c) => profileReady(p, Object.assign({}, ctx, c));
const OK = { ok: true, reason: '' };
assert.deepStrictEqual(R({ vendor: 'claude', way: 'signIn', folder: '~/x' }, { readCredentials: () => null }), { ok: false, reason: 'Signed out.' });
let seen;
assert.deepStrictEqual(R({ vendor: 'claude', way: 'signIn', folder: '~/x' }, { readCredentials: (f) => { seen = f; return {}; } }), OK);
assert.strictEqual(seen, '/h/x');
// a login on another account than the profile's (note 230): it doesn't run, and the reason says whose login it is
const wrongSaid = 'Signed in as ops@acme.example, not dev@acme.example.';
assert.deepStrictEqual(R({ vendor: 'claude', way: 'signIn', folder: '~/x' }, { readCredentials: () => ({}), wrongAccount: () => wrongSaid }), { ok: false, reason: wrongSaid });
assert.deepStrictEqual(R({ vendor: 'claude', way: 'signIn', folder: '~/x' }, { readCredentials: () => ({}), wrongAccount: () => '' }), OK);
assert.deepStrictEqual(R({ vendor: 'claude', way: 'signIn', folder: '~/x' }, { readCredentials: () => null, wrongAccount: () => wrongSaid }), { ok: false, reason: 'Signed out.' }, 'no login: signed out, whatever its folder names');
// what its last sign-in found (final review 2, 4): a signed-out reason; and, not confirmed, it doesn't run though a login is there
const refusedSaid = 'The sign-in landed on ops@acme.example, not me@example.com, so Personal stays signed out.';
const unconfirmedSaid = 'Signed in, but the account couldn\'t be confirmed, so Personal stays signed out. Press Sign In again.';
const SI = { id: 'p-9', vendor: 'claude', way: 'signIn', folder: '~/x' };
assert.deepStrictEqual(R(SI, { readCredentials: () => null, signInVerdict: (id) => (id === 'p-9' ? refusedSaid : '') }), { ok: false, reason: refusedSaid });
assert.deepStrictEqual(R(SI, { readCredentials: () => ({}), wrongAccount: () => '', signInVerdict: () => refusedSaid, signInUnconfirmed: () => '' }), OK, 'a refusal of before, now on its own account: runs');
assert.deepStrictEqual(R(SI, { readCredentials: () => ({}), wrongAccount: () => '', signInVerdict: () => unconfirmedSaid, signInUnconfirmed: (id) => (id === 'p-9' ? unconfirmedSaid : '') }), { ok: false, reason: unconfirmedSaid });
assert.deepStrictEqual(R(SI, { readCredentials: () => ({}), wrongAccount: () => wrongSaid, signInUnconfirmed: () => unconfirmedSaid }), { ok: false, reason: wrongSaid }, 'on the wrong account: that first');
assert.deepStrictEqual(R({ vendor: 'claude', way: 'apiKey', keyFile: '~/none-key' }, {}), { ok: false, reason: 'No API key saved.' });
assert.deepStrictEqual(R(key, {}), OK);
assert.deepStrictEqual(R({ vendor: 'claude', way: 'gateway' }, {}), OK);
const bad = R({ vendor: 'claude', way: 'gateway', gatewayFile: '~/missing.env' }, { gateway: () => ({ ok: false, error: 'missing', file: '/h/missing.env', vars: {} }) });
assert.strictEqual(bad.ok, false);
assert.strictEqual(bad.reason, '/h/missing.env does not exist.');
assert.deepStrictEqual(R({ vendor: 'claude', way: 'gateway' }, { gateway: () => ({ ok: false, error: 'missing', file: '~/x.env', vars: {} }) }), { ok: false, reason: '~/x.env does not exist.' });
assert.deepStrictEqual(R({ vendor: 'claude', way: 'gateway' }, { gateway: () => ({ ok: false, error: 'odd', vars: {} }) }), { ok: false, reason: 'The gateway file cannot be used.' });
assert.deepStrictEqual(R({ vendor: 'claude', way: 'bedrock' }, { awsCredentialsPresent: () => false }), { ok: false, reason: 'No AWS credentials found.' });
assert.deepStrictEqual(R({ vendor: 'codex', way: 'bedrock' }, { awsCredentialsPresent: () => true }), OK);
assert.deepStrictEqual(R({ vendor: 'codex', way: 'chatgpt' }, { codexLoggedIn: () => false }), { ok: false, reason: 'Signed out.' });
assert.deepStrictEqual(R({ vendor: 'codex', way: 'chatgpt' }, { codexLoggedIn: () => true }), OK);
assert.deepStrictEqual(R(emptyO, { env: {} }), { ok: false, reason: 'No API key saved.' });
assert.deepStrictEqual(R(emptyO, { env: { OPENAI_API_KEY: 'sk-env' } }), OK);
console.log('PROFILE LAUNCH OK');
