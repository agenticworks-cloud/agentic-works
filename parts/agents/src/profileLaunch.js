'use strict';
// A profile as the settings a process starts with: Claude Code's (claudeLaunchOf), Codex's (codexLaunchOf), and whether
// the profile can start one now (profileReady). Pure: what it reads (gateway files, keys, logins, the account a login is
// for) comes in as `ctx`.
// No claude.ai login is stored, copied or passed here: CLAUDE_CODE_OAUTH_TOKEN is only ever set to ''.
const Gateway = require('./gateway');
const { isDefaultFolder } = require('./profileFolder');

const { expandHome } = Gateway;
/** What a sign-in clears from its process's environment, so nothing outranks the login. */
const SIGN_IN_CLEARS = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN'];
/**
 * What a sign-in's process, and its Sign In terminal, run without (R34): removed, not blanked. Claude Code reads
 * CLAUDE_SECURESTORAGE_CONFIG_DIR before CLAUDE_CONFIG_DIR for where its login is (its Keychain item, and off macOS the
 * folder holding .credentials.json), and takes '' as ~/.claude. Inherited (a VS Code started from a Claude Code shell
 * has it), it would put every sign-in profile on one login while the meter reads each folder's.
 */
const SIGN_IN_REMOVES = ['CLAUDE_SECURESTORAGE_CONFIG_DIR'];

/** The folder a sign-in runs in, as a path. */
const folderOf = (profile, ctx) => expandHome(profile.folder || '~/.claude', ctx.home);
/** The key a profile's file holds, '' for none. */
const keyOf = (profile, ctx) => (profile.keyFile ? String(ctx.readKey(expandHome(profile.keyFile, ctx.home)) || '') : '');
/** An OpenAI key profile's key: its file's, else OPENAI_API_KEY from the environment (as the window's Codex key was, R9). */
const openaiKeyOf = (profile, ctx) => keyOf(profile, ctx) || String((ctx.env || process.env).OPENAI_API_KEY || '');
/**
 * The models ~/.claude/settings.json names for a Bedrock profile's process, as the file reads now (Gateway.bedrockNames);
 * null while it can't be read, when ctx.settingsEnv() is null.
 */
const bedrockNamesOf = (ctx) => { const file = ctx.settingsEnv(); return file && Gateway.bedrockNames(file, ctx.env); };

/**
 * How a Claude profile's process reaches its backend, as ClaudeAgent takes it (env, unset, gateway, offGateway, backend,
 * signIn), with what that was decided from: the way, the gateway when on it, whether the machine pins a gateway.
 * @returns {{ backend: string, gw: object|null, pinned: boolean, opts: object }}
 */
function claudeLaunchOf(profile, ctx) {
  const way = profile.way;
  // each way's process runs on its own way's credentials only, and where its way is (Gateway.cloudSwitches): what it
  // clears is blanked in its environment, and in its settings (claudeAgent.launchSettings), which settings.json's env
  // block can't outrank
  if (way === 'signIn') {
    // no backend or offGateway: signInSettings covers a pinned machine too
    const env = {};
    for (const k of SIGN_IN_CLEARS) env[k] = '';
    Object.assign(env, Gateway.cloudSwitches(false));
    if (!isDefaultFolder(profile.folder || '~/.claude', ctx.home)) env.CLAUDE_CONFIG_DIR = folderOf(profile, ctx);
    return { backend: way, gw: null, pinned: ctx.machinePinned(), opts: { env, unset: SIGN_IN_REMOVES.slice(), signIn: true } };
  }
  const gw = way === 'gateway' ? ctx.gateway(profile.gatewayFile) : null;
  // the company's addresses are re-checked only when the file names one of them: the file's token is sent to each, and
  // a gateway of another's must not have it sent to the company's hosts
  const companyGw = gw ? ctx.companyGateway() : null;
  const candidates = companyGw && Gateway.isOneOf(gw.vars.ANTHROPIC_BASE_URL, companyGw.baseUrls) ? companyGw.baseUrls.slice() : [];
  const pinned = !gw && ctx.machinePinned();   // the machine pins a gateway for all Claude Code; a non-gateway tab must escape it
  const bedrock = way === 'bedrock';
  const apiKey = way === 'apiKey';
  const ownAws = !gw && bedrock && profile.aws ? profile.aws : undefined;   // Bedrock's profile and region
  const names = (bedrock && bedrockNamesOf(ctx)) || {};   // and the models named for it
  const opts = {
    // a gateway: the file's variables, the token variable it doesn't set and claude.ai's token blanked (gatewayEnv). A
    // process on the Anthropic API key: the key in its environment, never in its arguments, and nothing that would send it
    // elsewhere or another credential in its place (Gateway.API_KEY_CLEARS). Bedrock: on it, and off the others
    env: gw ? Gateway.gatewayEnv(gw.vars)
      : apiKey ? Object.assign({ ANTHROPIC_API_KEY: keyOf(profile, ctx) }, Object.fromEntries(Gateway.API_KEY_CLEARS.map((k) => [k, ''])), Gateway.cloudSwitches(false))
      : Gateway.cloudSwitches(bedrock),
    // its settings clear the same, and an apiKeyHelper (Gateway.apiKeySettings)
    apiKey: apiKey || undefined,
    // through the relay, which sees which model answers; to the first of the company's addresses that answers as the
    // process starts (claudeAgent.resolveGatewayTarget), when the file names one of them, else to the file's
    gateway: gw ? { target: gw.vars.ANTHROPIC_BASE_URL, candidates, key: Gateway.TOKEN_VARS.map((k) => gw.vars[k]).find(Boolean) || '' } : undefined,
    // take an API / Bedrock process off the pinned gateway; a Bedrock one keeps its profile and region
    offGateway: pinned ? Object.assign({ bedrock }, ownAws ? { aws: ownAws } : {}) : undefined,
    // a backend of its own, as its process's settings; on Bedrock, the models named for it, the profile and region
    backend: !gw && !pinned ? (bedrock ? Object.assign({ bedrock: true }, Object.keys(names).length ? { names } : {}, ownAws ? { aws: ownAws } : {}) : { bedrock: false }) : undefined,
  };
  return { backend: way, gw, pinned, opts };
}

/** A Codex profile's way, as the backend its process runs on: the provider a thread it makes is OpenAI's or Bedrock's. */
const CODEX_BACKEND_OF_WAY = { chatgpt: 'chatgpt', openaiKey: 'api', bedrock: 'bedrock' };

/** How a Codex profile's process reaches its backend. @returns {{ backend: 'chatgpt'|'api'|'bedrock', apiKey?: string, bedrock?: object }} */
function codexLaunchOf(profile, ctx) {
  const backend = CODEX_BACKEND_OF_WAY[profile.way] || 'chatgpt';
  if (backend === 'api') return { backend, apiKey: openaiKeyOf(profile, ctx) };
  if (backend === 'bedrock') return { backend, bedrock: ctx.codexBedrock() };
  return { backend };
}

/** Whether a profile can start a process now, and if not, why, in a sentence. @returns {{ ok: boolean, reason: string }} */
function profileReady(profile, ctx) {
  const no = (reason) => ({ ok: false, reason });
  const ok = { ok: true, reason: '' };
  switch (profile.vendor + ':' + profile.way) {
    case 'claude:signIn': {
      // signed out: what its last sign-in found, refused or not confirmed (ctx.signInVerdict), when that is kept
      if (!ctx.readCredentials(folderOf(profile, ctx))) return no((ctx.signInVerdict && ctx.signInVerdict(profile.id)) || 'Signed out.');
      // a login on another account than the profile's doesn't run (note 230): ctx.wrongAccount says whose it is, or ''
      const wrong = ctx.wrongAccount ? ctx.wrongAccount(profile) : '';
      if (wrong) return no(wrong);
      // nor one whose account its last sign-in couldn't confirm, until a sign-in passes (ctx.signInUnconfirmed)
      const unconfirmed = ctx.signInUnconfirmed ? ctx.signInUnconfirmed(profile.id) : '';
      return unconfirmed ? no(unconfirmed) : ok;
    }
    case 'claude:apiKey': return keyOf(profile, ctx) ? ok : no('No API key saved.');
    case 'claude:gateway': {
      const gw = ctx.gateway(profile.gatewayFile);
      return gw && gw.ok ? ok : no((gw && Gateway.describe(gw)) || 'The gateway file cannot be used.');
    }
    // AWS credentials only: an exported Anthropic API key is none (R80)
    case 'claude:bedrock': case 'codex:bedrock': return ctx.awsCredentialsPresent() ? ok : no('No AWS credentials found.');
    case 'codex:chatgpt': return ctx.codexLoggedIn() ? ok : no('Signed out.');
    case 'codex:openaiKey': return openaiKeyOf(profile, ctx) ? ok : no('No API key saved.');
    default: return no('Unknown way.');
  }
}

module.exports = { SIGN_IN_CLEARS, SIGN_IN_REMOVES, CODEX_BACKEND_OF_WAY, bedrockNamesOf, claudeLaunchOf, codexLaunchOf, profileReady };
