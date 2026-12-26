'use strict';
// The gateway file: how it is read, what makes it usable, and the environment a tab gets from it. Throwaway files only.
// a run that stops before it prints 'gateway tests passed' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const G = require('../src/gateway');
// the backend a developer's own machine exports for Claude Code decides whose the names and headers beside it are
// (machineGoesTo): kept out, so what is expected here does not depend on the machine
for (const k of Object.keys(process.env)) if (/^(ANTHROPIC|CLAUDE_CODE)_/.test(k)) delete process.env[k];

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-gateway-'));
const file = path.join(tmp, 'env');
try {
  // ---- the path: the setting, or the default, with ~ expanded
  assert.strictEqual(G.gatewayFile('', '/home/u'), '/home/u/.config/gateway-claude/env', 'the default lives under the home directory');
  assert.strictEqual(G.gatewayFile('~/x/env', '/home/u'), '/home/u/x/env');
  assert.strictEqual(G.gatewayFile('/etc/gw', '/home/u'), '/etc/gw', 'an absolute path is taken as it is');
  assert.strictEqual(G.expandHome('~', '/home/u'), '/home/u');
  assert.strictEqual(G.expandHome('~user/x', '/home/u'), '~user/x', 'another user\'s home is not guessed at');
  // and back: a path under the home folder as `~/…`, home itself as `~`, any other as it is
  assert.strictEqual(G.tildePath('/home/u/.claude/settings.json', '/home/u'), '~/.claude/settings.json');
  assert.strictEqual(G.tildePath('/home/u', '/home/u'), '~');
  assert.strictEqual(G.tildePath('/home/user/x', '/home/u'), '/home/user/x', 'a folder whose name starts as home\'s is not under it');
  assert.strictEqual(G.tildePath('/etc/gw', '/home/u'), '/etc/gw');
  assert.strictEqual(G.tildePath('/home/u/x', ''), '/home/u/x', 'no home: as it is');
  assert.strictEqual(G.tildePath(G.expandHome('~/a/b', '/home/u'), '/home/u'), '~/a/b');
  // kept as `~/…` on every platform, and the same path back where it is used: macOS and Linux, and Windows
  for (const [P, home] of [[path.posix, '/home/u'], [path.win32, 'C:\\Users\\u']]) {
    const file = P.join(home, '.config', 'gateway-claude', 'env'), what = P === path.win32 ? 'Windows' : 'macOS and Linux';
    assert.strictEqual(G.tildePath(file, home, P), '~/.config/gateway-claude/env', `${what}: kept with /`);
    assert.strictEqual(G.expandHome(G.tildePath(file, home, P), home, P), file, `${what}: the same path back`);
    assert.strictEqual(G.expandHome(G.tildePath(home, home, P), home, P), home, `${what}: home itself`);
    const other = P.join(P === path.win32 ? 'D:\\' : '/', 'work', 'env');
    assert.strictEqual(G.expandHome(G.tildePath(other, home, P), home, P), other, `${what}: a path elsewhere, as it is`);
  }
  // a value written as Windows writes paths (an earlier build's) still expands there; on macOS and Linux a backslash is
  // part of a name, so `~\x` is not home's
  assert.strictEqual(G.expandHome('~\\.config\\gateway-claude\\env', 'C:\\Users\\u', path.win32), 'C:\\Users\\u\\.config\\gateway-claude\\env');
  assert.strictEqual(G.expandHome('~\\x', '/home/u', path.posix), '~\\x');

  // ---- parsing: what a shell would read
  const vars = G.parseEnvFile([
    '# a comment', '',
    'export ANTHROPIC_BASE_URL=https://gw.example.com/llm-api',
    'export ANTHROPIC_AUTH_TOKEN="sk-abc=def"   # trailing comment after a quoted value',
    "ANTHROPIC_MODEL='router-auto[1m]'",
    'PLAIN=value # a comment after an unquoted value',
    'HASHED=a#b',
    'EMPTY=',
    'export CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1',
    'alias gw=claude', 'echo hello', 'not an assignment',
    '  export   SPACED =x',
    '1BAD=x',
  ].join('\n'));
  assert.deepStrictEqual(vars, {
    ANTHROPIC_BASE_URL: 'https://gw.example.com/llm-api', ANTHROPIC_AUTH_TOKEN: 'sk-abc=def', ANTHROPIC_MODEL: 'router-auto[1m]',
    PLAIN: 'value', HASHED: 'a#b', EMPTY: '', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  }, 'export or not, quotes stripped, a # with a space before it ends an unquoted value, a # inside a word does not; other lines are passed over');
  assert.deepStrictEqual(G.parseEnvFile('A=1\r\nB=2\r\n'), { A: '1', B: '2' }, 'Windows line ends');
  // a value in quotes may go on over more lines, as a gateway's request headers do, one a line
  const HEADERS = 'x-team: acme\nx-project: demo';
  for (const [text, value, what] of [
    [`export H="${HEADERS}"`, HEADERS, 'double quotes'],
    [`  H='${HEADERS}'   # both`, HEADERS, 'single quotes, a comment after them'],
    [`export H="${HEADERS}"`.replace('\n', '\r\n'), HEADERS, 'Windows line ends'],
    ['export H="\nx-team: acme\n\n  x-project: demo\n"', '\nx-team: acme\n\n  x-project: demo\n', 'each line as it is, an empty one too'],
    ['export H="x-note: it\'s acme\'s\nx-project: demo"', 'x-note: it\'s acme\'s\nx-project: demo', 'the other quote in it'],
    ['export H= "x-team: acme"  # not "x-team: demo"', 'x-team: acme', 'to the quote that closes it'],
    ['export H=acme  # or demo', 'acme', 'in no quotes'],
  ]) assert.deepStrictEqual(G.parseEnvFile(`A=1\n${text}\nB=2\n`), { A: '1', H: value, B: '2' }, what);
  // a quote left open is a slip: its line is read alone, as ever, and the other variables are there
  for (const text of ['A=1\nH="x\nB=2', 'A=1\nH="x\n# a comment\nexport B="2"', 'A=1\nB=2\nH="x\n# a comment\n']) {
    assert.deepStrictEqual(G.parseEnvFile(text), { A: '1', H: '"x', B: '2' }, JSON.stringify(text));
  }
  assert.deepStrictEqual(G.parseEnvFile(''), {}); assert.deepStrictEqual(G.parseEnvFile(null), {});

  // ---- reading: missing, incomplete, usable
  let gw = G.readGateway(file);
  assert.deepStrictEqual([gw.exists, gw.ok, gw.error, gw.vars, gw.file], [false, false, 'missing', {}, file], 'no file');
  assert.strictEqual(G.describe(gw), file + ' does not exist.');
  fs.writeFileSync(file, '# nothing set\nexport ANTHROPIC_AUTH_TOKEN=\n');
  gw = G.readGateway(file);
  assert.deepStrictEqual([gw.exists, gw.ok, gw.error], [true, false, 'no-url'], 'a file with no URL');
  assert.strictEqual(G.describe(gw), file + ' sets no ANTHROPIC_BASE_URL.');
  fs.writeFileSync(file, 'export ANTHROPIC_BASE_URL=https://gw.example.com\nexport ANTHROPIC_AUTH_TOKEN=\n');
  gw = G.readGateway(file);
  assert.deepStrictEqual([gw.ok, gw.error], [false, 'no-token'], 'a URL with an empty token is not usable');
  assert.strictEqual(G.describe(gw), file + ' sets no ANTHROPIC_AUTH_TOKEN or ANTHROPIC_API_KEY.');
  fs.writeFileSync(file, 'export ANTHROPIC_BASE_URL=https://gw.example.com\nexport ANTHROPIC_API_KEY=k\n');
  gw = G.readGateway(file);
  assert.deepStrictEqual([gw.ok, gw.error, G.describe(gw)], [true, null, ''], 'an API key serves as the token');
  fs.writeFileSync(file, 'export ANTHROPIC_BASE_URL=https://gw.example.com\nexport ANTHROPIC_AUTH_TOKEN=t\nexport ANTHROPIC_MODEL=m\n');
  gw = G.readGateway(file);
  assert.deepStrictEqual([gw.ok, gw.vars.ANTHROPIC_MODEL], [true, 'm']);
  const dir = path.join(tmp, 'adir'); fs.mkdirSync(dir);
  gw = G.readGateway(dir);
  assert.deepStrictEqual([gw.exists, gw.ok, gw.error], [true, false, 'unreadable'], 'a path that is not a file');
  assert.strictEqual(G.describe(gw), dir + ' cannot be read.');

  // ---- where a profile's process runs: on Bedrock or on no cloud, said for each switch Claude Code has, as the Agent SDK
  // this repo runs lists them. One it has and we don't would take a tab to that cloud, whichever profile the tab is on: as
  // Foundry's did until 2026-12-24
  const NO_CLOUD = { CLAUDE_CODE_USE_BEDROCK: '0', CLAUDE_CODE_USE_MANTLE: '0', CLAUDE_CODE_USE_VERTEX: '0', CLAUDE_CODE_USE_FOUNDRY: '0',
    CLAUDE_CODE_USE_ANTHROPIC_AWS: '0', CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD: '0' };
  const ON_ANTHROPIC = { ...NO_CLOUD, CLAUDE_CODE_USE_GATEWAY: '0' };
  const ON_BEDROCK = { CLAUDE_CODE_USE_BEDROCK: '1', CLAUDE_CODE_USE_VERTEX: '0', CLAUDE_CODE_USE_FOUNDRY: '0', CLAUDE_CODE_USE_ANTHROPIC_AWS: '0',
    CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD: '0', CLAUDE_CODE_USE_GATEWAY: '0' };
  const sdk = fs.readFileSync(path.join(__dirname, '..', 'node_modules', '@anthropic-ai', 'claude-agent-sdk', 'sdk.mjs'), 'utf8');
  const sdkSwitches = [...new Set((sdk.match(/\["CLAUDE_CODE_USE_[^\]]*\]/g) || []).flatMap((list) => list.match(/\bCLAUDE_CODE_USE_[A-Z_]+/g)))].sort();
  assert.deepStrictEqual(Object.keys(G.cloudSwitches(false)).sort(), sdkSwitches, 'each of Claude Code\'s switches for where it runs');
  const sdkModelVars = [...new Set(sdk.match(/"[A-Z_]+_MODEL"/g))].map((k) => JSON.parse(k)).sort();   // each variable that names a model
  assert.deepStrictEqual(G.cloudSwitches(false), ON_ANTHROPIC, 'on no cloud, nor a gateway of Claude Code\'s own kind');
  assert.deepStrictEqual(G.cloudSwitches(true), ON_BEDROCK, 'on Bedrock, and no other; Mantle, Bedrock\'s second endpoint, as the machine has it');
  G.cloudSwitches(false).CLAUDE_CODE_USE_VERTEX = '1';
  assert.deepStrictEqual(G.cloudSwitches(false), ON_ANTHROPIC, 'a new object each time');

  // ---- the environment a tab gets: the file's variables, with every cloud off unless the file says otherwise; and no key
  // or token but the file's, claude.ai's blanked, so that none rides along to the gateway (R83). Claude Code's switch for
  // a gateway of its own kind isn't ours to set: the tab is on a gateway
  const BLANKS = { ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '', CLAUDE_CODE_OAUTH_TOKEN: '' };
  // a token alone leaves the key's variable blank: each command in the tab has these variables, and one that knows the key's
  // and not the address would send Anthropic the token. What keeps a key of the machine's own away is in the settings
  // (below). A blank in the file is as none; a key alone needs no token, and a file with both has them as they are
  for (const file of [{ ANTHROPIC_AUTH_TOKEN: 't' }, { ANTHROPIC_AUTH_TOKEN: 't', ANTHROPIC_API_KEY: '' }]) {
    assert.deepStrictEqual(G.gatewayEnv({ ANTHROPIC_BASE_URL: 'u', ...file }), { ...NO_CLOUD, ANTHROPIC_BASE_URL: 'u', ANTHROPIC_AUTH_TOKEN: 't', ANTHROPIC_API_KEY: '', CLAUDE_CODE_OAUTH_TOKEN: '' });
  }
  assert.deepStrictEqual(G.gatewayEnv({ ANTHROPIC_BASE_URL: 'u', ANTHROPIC_API_KEY: 'k' }), { ...NO_CLOUD, ANTHROPIC_BASE_URL: 'u', ANTHROPIC_API_KEY: 'k', ANTHROPIC_AUTH_TOKEN: '', CLAUDE_CODE_OAUTH_TOKEN: '' });
  assert.deepStrictEqual(G.gatewayEnv({ ANTHROPIC_AUTH_TOKEN: 't', ANTHROPIC_API_KEY: 'k' }), { ...NO_CLOUD, ANTHROPIC_AUTH_TOKEN: 't', ANTHROPIC_API_KEY: 'k', CLAUDE_CODE_OAUTH_TOKEN: '' });
  const ALL_ON = Object.fromEntries(Object.keys(ON_ANTHROPIC).map((k) => [k, '1']));
  assert.deepStrictEqual(G.gatewayEnv(ALL_ON), { ...ALL_ON, ...BLANKS }, 'the file has the last word');
  assert.deepStrictEqual(G.gatewayEnv({ ANTHROPIC_AUTH_TOKEN: 't', CLAUDE_CODE_OAUTH_TOKEN: 'o' }).CLAUDE_CODE_OAUTH_TOKEN, '', 'claude.ai\'s token is only ever set to \'\'');
  assert.deepStrictEqual(G.gatewayEnv(undefined), { ...NO_CLOUD, ...BLANKS });

  // ---- the template: made once, for the owner only, and never over an existing file
  const fresh = path.join(tmp, 'deep', 'er', 'env');
  G.createTemplate(fresh);
  const made = fs.readFileSync(fresh, 'utf8');
  assert.strictEqual(made, G.TEMPLATE);
  if (process.platform !== 'win32') assert.strictEqual(fs.statSync(fresh).mode & 0o777, 0o600, 'readable by its owner only: it will hold a token');
  const parsed = G.readGateway(fresh);
  assert.deepStrictEqual([parsed.exists, parsed.ok, parsed.error], [true, false, 'no-url'], 'the template names the variables and sets none: not usable until filled in');
  assert.deepStrictEqual(Object.keys(parsed.vars), ['ANTHROPIC_BASE_URL', 'ANTHROPIC_AUTH_TOKEN', 'ENABLE_PROMPT_CACHING_1H'], 'the model names are comments, for the user to uncomment; the hour-long cache is on');
  assert.strictEqual(parsed.vars.ENABLE_PROMPT_CACHING_1H, '1', 'a token login gets five minutes from Claude Code; the hour is cheaper by the first pause over five minutes');
  fs.writeFileSync(fresh, 'export ANTHROPIC_BASE_URL=u\nexport ANTHROPIC_AUTH_TOKEN=t\n');
  assert.throws(() => G.createTemplate(fresh), /EEXIST/, 'an existing file is left alone');
  assert.strictEqual(fs.readFileSync(fresh, 'utf8'), 'export ANTHROPIC_BASE_URL=u\nexport ANTHROPIC_AUTH_TOKEN=t\n');

  // the models a tab on the gateway may choose: the file's names, carried by Claude Code's aliases; the default is ANTHROPIC_MODEL
  {
    const vars = { ANTHROPIC_MODEL: 'router-auto-bargain[1m]', ANTHROPIC_DEFAULT_OPUS_MODEL: 'router-auto-quality[1m]', ANTHROPIC_DEFAULT_SONNET_MODEL: 'router-auto-unlimited[1m]', ANTHROPIC_DEFAULT_HAIKU_MODEL: 'router-auto-bargain[1m]' };
    const c = G.gatewayModels(vars);
    assert.deepStrictEqual([c.defaultModel.value, c.defaultModel.label, c.defaultModel.description], ['', 'router-auto-bargain[1m]', 'ANTHROPIC_MODEL in the gateway file']);
    assert.deepStrictEqual(c.models.map((m) => [m.value, m.label]), [['opus', 'router-auto-quality[1m]'], ['sonnet', 'router-auto-unlimited[1m]'], ['haiku', 'router-auto-bargain[1m]']], 'each alias sent as itself, shown as what the gateway receives');
    assert.deepStrictEqual(c.models[0].efforts, ['low', 'medium', 'high']);
    assert(/ANTHROPIC_DEFAULT_OPUS_MODEL in the gateway file; sent as Claude Code's "opus"/.test(c.models[0].description));
    const bare = G.gatewayModels({ ANTHROPIC_BASE_URL: 'u', ANTHROPIC_AUTH_TOKEN: 't' });
    assert.deepStrictEqual([bare.defaultModel.label, bare.models, /Set ANTHROPIC_MODEL in the file/.test(bare.defaultModel.description)], ['', [], true], 'a file that names no models offers only the default, unnamed, and says what to set');
    assert.deepStrictEqual(G.gatewayModels(undefined).models, []);
  }

  // the gateway's own list (GET /v1/models), shaped as one company's gateway gave it on 2026-11-10: 100 names, 13 models
  {
    const E = ['low', 'medium', 'high', 'xhigh', 'max'];
    const bare = [];
    const add = (b, effs) => { bare.push(b); for (const e of effs) bare.push(`${b}-${e}`); };
    for (const b of ['fable', 'gpt-astra', 'gpt-sol', 'gpt-terra', 'haiku', 'opus']) add(b, E);
    add('gpt-luna', ['high', 'xhigh', 'max']); add('sonnet', ['medium', 'high', 'xhigh', 'max']);
    for (const r of ['example-router', 'example-router-bargain', 'example-router-fixed', 'example-router-quality', 'example-router-unlimited']) add(r, []);
    const ids = [...bare, ...bare.map((n) => 'anthropic/' + n)];
    assert.strictEqual(ids.length, 100);
    const c = G.gatewayCatalog(ids, { ANTHROPIC_MODEL: 'example-router-bargain[1m]' }, { routerPrefixes: ['example-router'] });
    assert.deepStrictEqual(c.models.map((m) => m.label), ['opus', 'fable', 'sonnet', 'haiku', 'gpt-astra', 'gpt-luna', 'gpt-sol', 'gpt-terra', 'example-router', 'example-router-bargain', 'example-router-fixed', 'example-router-quality', 'example-router-unlimited'], 'one entry per model, Claude first, routers last');
    assert.deepStrictEqual([...new Set(c.models.map((m) => m.group))], ['Claude', 'OpenAI', 'Routers']);
    // the company file names no router prefixes (the default): no Routers group, the routers are other models
    const plain = G.gatewayCatalog(ids, {});
    assert.deepStrictEqual([...new Set(plain.models.map((m) => m.group))], ['Claude', 'OpenAI', 'Other']);
    assert.deepStrictEqual(plain.models.find((m) => m.label === 'example-router').group, 'Other');
    const by = (l) => c.models.find((m) => m.label === l);
    assert.deepStrictEqual([by('opus').value, by('opus').efforts, by('opus').effortInName], ['anthropic/opus[1m]', E, true], 'sent with the prefix Claude Code passes through, and the 1M window');
    assert.deepStrictEqual(by('sonnet').efforts, ['medium', 'high', 'xhigh', 'max'], 'only the levels the gateway names');
    assert.deepStrictEqual(by('gpt-luna').efforts, ['high', 'xhigh', 'max']);
    assert.deepStrictEqual(by('example-router').efforts, [], 'a router has no effort');
    assert(/Not a Claude model/.test(by('gpt-sol').description));
    assert.deepStrictEqual([c.defaultModel.label, c.defaultModel.efforts], ['example-router-bargain[1m]', []], 'the default is still the file\'s, sent by no name, so no effort');
    assert.deepStrictEqual(G.gatewayCatalog(['example-router-x-high'], {}).models.map((m) => [m.label, m.efforts]), [['example-router-x-high', []]], 'a suffix with no model of that name is part of the name');
    assert.deepStrictEqual(G.gatewayCatalog(undefined, {}).models, []);
  }

  // ---- a company's model names, fitted to the models the key can use (Sean, 2026-12-03: "if [the company's] model is
  // not available, use whatever available")
  {
    const env = { ANTHROPIC_MODEL: 'example-router-bargain[1m]', ANTHROPIC_DEFAULT_OPUS_MODEL: 'example-router[1m]',
      ANTHROPIC_DEFAULT_SONNET_MODEL: 'sonnet', ANTHROPIC_DEFAULT_FABLE_MODEL: 'example-router-quality[1m]',
      CLAUDE_CODE_SUBAGENT_MODEL: 'example-router-bargain[1m]', CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS: '1' };
    const opts = { routerPrefixes: ['example-router'], requiredModel: 'example-router-bargain' };
    // every name listed (bare or with anthropic/): nothing changes
    const all = G.fitModels(env, ['example-router-bargain', 'anthropic/example-router', 'example-router-quality', 'sonnet'], opts);
    assert.deepStrictEqual([all.env, all.swapped, all.missing, all.noModels], [env, [], [], false]);
    assert.strictEqual(G.fitNote(all), '');
    // the key has the required model: the company's names stand, listed or not (a gateway may serve a name it doesn't
    // list, as an alias); and with no required model, nothing tells a key that doesn't fit, so they stand too
    assert.deepStrictEqual(G.fitModels(env, ['example-router-bargain', 'gpt-luna'], opts).swapped, [], 'the required model listed');
    assert.deepStrictEqual(G.fitModels(env, ['gpt-luna'], { routerPrefixes: ['example-router'] }).swapped, [], 'no required model');
    // only OpenAI's models: each name the key can't use becomes the menu's first model (an effort variant never), sent
    // as the menu sends it, its 1M ending kept; the other variables as they were
    const luna = G.fitModels(env, ['gpt-luna', 'gpt-luna-high', 'gpt-luna-xhigh', 'anthropic/gpt-luna'], opts);
    assert.deepStrictEqual(luna.env, { ANTHROPIC_MODEL: 'anthropic/gpt-luna[1m]', ANTHROPIC_DEFAULT_OPUS_MODEL: 'anthropic/gpt-luna[1m]',
      ANTHROPIC_DEFAULT_SONNET_MODEL: 'anthropic/gpt-luna', ANTHROPIC_DEFAULT_FABLE_MODEL: 'anthropic/gpt-luna[1m]',
      CLAUDE_CODE_SUBAGENT_MODEL: 'anthropic/gpt-luna[1m]', CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS: '1' });
    assert.deepStrictEqual([luna.fallback, luna.missing], ['gpt-luna', ['example-router-bargain', 'example-router', 'sonnet', 'example-router-quality']], 'each missing name once');
    assert.deepStrictEqual(luna.swapped[0], { key: 'ANTHROPIC_MODEL', from: 'example-router-bargain[1m]', to: 'anthropic/gpt-luna[1m]' });
    assert.strictEqual(luna.swapped.length, 5);
    assert.strictEqual(env.ANTHROPIC_MODEL, 'example-router-bargain[1m]', "the company's env is not changed");
    assert.strictEqual(G.fitNote(luna), "Your key can't use example-router-bargain, example-router, sonnet or example-router-quality, so Claude tabs use gpt-luna instead.");
    // a name the key can use stays; the others take the menu's first, Claude's before OpenAI's
    const some = G.fitModels(env, ['gpt-luna', 'sonnet', 'anthropic/sonnet'], opts);
    assert.deepStrictEqual([some.env.ANTHROPIC_DEFAULT_SONNET_MODEL, some.env.ANTHROPIC_MODEL, some.fallback], ['sonnet', 'anthropic/sonnet[1m]', 'sonnet']);
    const req = { requiredModel: 'example-router-bargain' }, one = { ANTHROPIC_MODEL: 'example-router-bargain[1m]' };
    assert.strictEqual(G.fitNote(G.fitModels(one, ['opus'], req)), "Your key can't use example-router-bargain, so Claude tabs use opus instead.");
    // never a model Claude can't chat with (embeddings, images, speech); routers before the other models
    const routed = G.fitModels(one, ['text-embedding-3-large', 'bge-m3', 'gpt-image-1', 'whisper-1', 'other-chat', 'example-router-quality'], { ...req, routerPrefixes: ['example-router'] });
    assert.strictEqual(routed.env.ANTHROPIC_MODEL, 'anthropic/example-router-quality[1m]');
    assert.strictEqual(G.fitModels(one, ['text-embedding-3-large', 'other-chat'], req).env.ANTHROPIC_MODEL, 'anthropic/other-chat[1m]');
    // the key lacks the required model, and the env names none it can't use: nothing changes, and the page says so
    const spare = G.fitModels({ ANTHROPIC_MODEL: 'sonnet' }, ['sonnet'], req);
    assert.deepStrictEqual([spare.swapped, spare.missing, G.fitNote(spare)], [[], ['example-router-bargain'], "Your key can't use example-router-bargain."]);
    // the gateway offers the key no model to chat with (none at all, or embeddings only): nothing to change to, and said
    const NO_MODELS = 'The gateway offers your key no chat models right now, so Claude tabs may not answer until it does.';
    const none = G.fitModels(env, [], opts);
    assert.deepStrictEqual([none.env, none.swapped, none.fallback, none.noModels], [env, [], '', true]);
    assert.strictEqual(G.fitNote(none), NO_MODELS);
    const embedOnly = G.fitModels(env, ['text-embedding-3-large'], opts);
    assert.deepStrictEqual([embedOnly.env, embedOnly.noModels, G.fitNote(embedOnly)], [env, true, NO_MODELS]);
    assert.strictEqual(G.fitNote(G.fitModels(env, [], { routerPrefixes: ['example-router'] })), NO_MODELS, 'said with no required model too');
    // the list unknown: as it is, and nothing said
    assert.deepStrictEqual([G.fitModels(env, null).env, G.fitNote(G.fitModels(env, null))], [env, '']);
    assert.deepStrictEqual(G.fitModels(undefined, ['x']).env, {});
    // the model variables, and only they: each Claude Code has, and the slot of an alias it may have later
    assert.deepStrictEqual(sdkModelVars.filter((k) => !G.isModelVar(k)), []);
    assert.deepStrictEqual(['ANTHROPIC_DEFAULT_ACME_MODEL', 'ANTHROPIC_DEFAULT_OPUS_MODEL_NAME', 'ANTHROPIC_BASE_URL', 'CLAUDE_CODE_AUTO_COMPACT_WINDOW', 'CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS', undefined].map((k) => G.isModelVar(k)),
      [true, false, false, false, false, false]);
  }

  // the name a gateway model is sent by, at an effort
  assert.strictEqual(G.gatewayModelName('anthropic/opus[1m]', 'high'), 'anthropic/opus-high[1m]');
  assert.strictEqual(G.gatewayModelName('anthropic/opus[1m]', ''), 'anthropic/opus[1m]');
  assert.strictEqual(G.gatewayModelName('anthropic/fable', 'max'), 'anthropic/fable-max');

  // asking the gateway: the token goes in the headers, a failure is null, never a throw. This check and the next one
  // finish after the rest of the file has run: its end waits for both
  let checkFailed = false;
  const asked = (async () => {
    let seen = null;
    const ok = async (url, init) => { seen = { url, init }; return { ok: true, json: async () => ({ data: [{ id: 'opus' }, { id: 'opus-high' }] }) }; };
    assert.deepStrictEqual(await G.fetchGatewayModels({ ANTHROPIC_BASE_URL: 'https://gw/llm-api/', ANTHROPIC_AUTH_TOKEN: 'sk-t' }, { fetch: ok }), ['opus', 'opus-high']);
    assert.strictEqual(seen.url, 'https://gw/llm-api/v1/models');
    assert.strictEqual(seen.init.headers.Authorization, 'Bearer sk-t');
    assert.strictEqual(await G.fetchGatewayModels({ ANTHROPIC_BASE_URL: 'u', ANTHROPIC_AUTH_TOKEN: 't' }, { fetch: async () => ({ ok: false }) }), null, 'a refusal');
    assert.strictEqual(await G.fetchGatewayModels({ ANTHROPIC_BASE_URL: 'u', ANTHROPIC_AUTH_TOKEN: 't' }, { fetch: async () => { throw new Error('down'); } }), null, 'no network');
    assert.strictEqual(await G.fetchGatewayModels({ ANTHROPIC_BASE_URL: 'u' }, { fetch: ok }), null, 'no token: not asked');
  })().catch((e) => { console.error(e); checkFailed = true; process.exitCode = 1; });

  // ---- the saved key, checked with the gateway: accepted, refused (401/403, with the gateway's reason), or not reachable
  const checked = (async () => {
    const vars = { ANTHROPIC_BASE_URL: 'https://gw/llm-api/', ANTHROPIC_AUTH_TOKEN: 'sk-secret-1' };
    let seen;
    const answer = (status, body) => async (url, init) => { seen = { url, init }; return { ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) }; };
    assert.deepStrictEqual(await G.checkGatewayKey(vars, { fetch: answer(200, { data: [] }) }), { result: 'ok', message: '' });
    assert.strictEqual(seen.url, 'https://gw/llm-api/v1/models');
    assert.strictEqual(seen.init.headers.Authorization, 'Bearer sk-secret-1', 'the key goes in a header');
    const blocked = { error: { message: 'Authentication Error, Key is blocked. Update via `/key/unblock` if you\'re an admin.', code: '401' } };
    assert.deepStrictEqual(await G.checkGatewayKey(vars, { fetch: answer(401, blocked) }), { result: 'refused', message: 'Key is blocked' }, 'the reason, without the admin advice');
    assert.deepStrictEqual(await G.checkGatewayKey(vars, { fetch: answer(403, 'nope') }), { result: 'refused', message: '' }, 'a 403 with no reason');
    const echo = { error: { message: 'Authentication Error, bad key sk-secret-1' } };
    assert.ok(!(await G.checkGatewayKey(vars, { fetch: answer(401, echo) })).message.includes('sk-secret-1'), 'the key never comes back in the reason');
    assert.deepStrictEqual(await G.checkGatewayKey(vars, { fetch: answer(502, {}) }), { result: 'unreachable', message: '', status: 502 }, 'a gateway error is not a refusal, and says what the gateway answered');
    assert.deepStrictEqual(await G.checkGatewayKey(vars, { fetch: answer(404, {}) }), { result: 'unreachable', message: '', status: 404 });
    assert.deepStrictEqual(await G.checkGatewayKey(vars, { fetch: async () => { throw new Error('down'); } }), { result: 'unreachable', message: '' }, 'no network: no status');
    const never = (url, init) => new Promise((resolve, reject) => { init.signal.addEventListener('abort', () => reject(new Error('aborted'))); });
    assert.deepStrictEqual(await G.checkGatewayKey(vars, { fetch: never, timeoutMs: 5 }), { result: 'unreachable', message: '' }, 'no answer in time: no status');
    assert.deepStrictEqual(await G.checkGatewayKey({ ANTHROPIC_BASE_URL: 'u' }, { fetch: answer(200, {}) }), { result: 'unreachable', message: '' }, 'no key: nothing to check');
  })().catch((e) => { console.error(e); checkFailed = true; process.exitCode = 1; });

  // ---- the same variables as the process's own settings, which Claude Code applies over ~/.claude/settings.json: the token
  // among them, or one that file has would go before it; and no helper of the machine's, whose key would go to the gateway
  // beside the tab's token. To the relay
  assert.deepStrictEqual(G.gatewaySettings(G.gatewayEnv({ ANTHROPIC_BASE_URL: 'https://gw.example.com/llm-api', ANTHROPIC_AUTH_TOKEN: 'tok', ANTHROPIC_API_KEY: 'key', ANTHROPIC_MODEL: 'router-auto[1m]' }), 'http://127.0.0.1:5000'),
    { env: { ...NO_CLOUD, ANTHROPIC_BASE_URL: 'http://127.0.0.1:5000', ANTHROPIC_AUTH_TOKEN: 'tok', ANTHROPIC_API_KEY: 'key', ANTHROPIC_MODEL: 'router-auto[1m]', CLAUDE_CODE_OAUTH_TOKEN: '' }, apiKeyHelper: '' }, 'every cloud off, and the file\'s tokens and names over the user\'s settings; claude.ai\'s token blanked; requests go to the relay');
  assert.deepStrictEqual(G.gatewaySettings(G.gatewayEnv({ ANTHROPIC_BASE_URL: 'https://gw.example.com/llm-api', ANTHROPIC_AUTH_TOKEN: 'tok' }), 'http://127.0.0.1:5000').env,
    { ...NO_CLOUD, ANTHROPIC_BASE_URL: 'http://127.0.0.1:5000', ANTHROPIC_AUTH_TOKEN: 'tok', ANTHROPIC_API_KEY: '', CLAUDE_CODE_OAUTH_TOKEN: '' }, 'the key the file doesn\'t set is blank in the settings too (R83)');
  // a token alone: to Claude Code a blank key is none, and it sends one its own /login saved beside the token, unless its
  // settings have a helper, which goes before that one. The tab's own prints its token: run here as Claude Code runs it, by
  // a shell with the tab's variables. The token isn't in its text, an argument that any user of the machine can read
  {
    const helper = (vars, ...more) => G.gatewaySettings(G.gatewayEnv({ ANTHROPIC_BASE_URL: 'https://gw.example.com', ...vars }), 'http://127.0.0.1:5000', ...more).apiKeyHelper;
    const printed = (token) => require('child_process').execSync(helper({ ANTHROPIC_AUTH_TOKEN: token }), { encoding: 'utf8', env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot || '', ANTHROPIC_AUTH_TOKEN: token } }).trim();
    for (const token of process.platform === 'win32' ? ['tok-1'] : ['tok-1', '-n', '%s\\n $HOME `id` "a" \'b\' c;d']) assert.deepStrictEqual([printed(token), helper({ ANTHROPIC_AUTH_TOKEN: token }).includes(token)], [token, false]);
    assert.deepStrictEqual([helper({ ANTHROPIC_AUTH_TOKEN: 't' }, 'linux'), helper({ ANTHROPIC_AUTH_TOKEN: 't' }, 'win32')], ['printf %s "$ANTHROPIC_AUTH_TOKEN"', 'echo %ANTHROPIC_AUTH_TOKEN%'], 'as each platform\'s shell has it');
    assert.deepStrictEqual([helper({ ANTHROPIC_API_KEY: 'k' }), helper({ ANTHROPIC_AUTH_TOKEN: 't', ANTHROPIC_API_KEY: 'k' })], ['', ''], 'a file with a key of its own: that one, and no helper');
  }
  {
    const env = G.gatewayEnv({ ANTHROPIC_BASE_URL: 'https://gw.example.com/llm-api', ANTHROPIC_AUTH_TOKEN: 'tok' }), was = { ...env };
    assert.deepStrictEqual(G.gatewaySettings(env).env, was, 'with no relay, to the gateway itself');
    G.gatewaySettings(env, 'http://127.0.0.1:5000');
    assert.deepStrictEqual(env, was, 'the environment it is given stays as it is');
  }
  assert.deepStrictEqual(G.gatewaySettings(undefined), { env: {}, apiKeyHelper: '' });

  // ---- settings that take a non-gateway tab OFF a pod-pinned gateway: clear the base URL + apiKeyHelper + model, set the
  // Bedrock flag, and put the model slots back to what the tab inherits when that suits the backend (a Bedrock id only on Bedrock)
  const noSlots = { ANTHROPIC_MODEL: '', ANTHROPIC_DEFAULT_MODEL: '', ANTHROPIC_SMALL_FAST_MODEL: '', ANTHROPIC_DEFAULT_OPUS_MODEL: '', ANTHROPIC_DEFAULT_SONNET_MODEL: '',
    ANTHROPIC_DEFAULT_HAIKU_MODEL: '', ANTHROPIC_DEFAULT_FABLE_MODEL: '', CLAUDE_CODE_SUBAGENT_MODEL: '', CLAUDE_CODE_WORKFLOW_SUBAGENT_MODEL: '',
    CLAUDE_CODE_AUTO_MODE_MODEL: '', CLAUDE_CODE_BG_CLASSIFIER_MODEL: '', CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS: '' };
  // the names are Claude Code's own, each the Agent SDK this repo runs has: a new one there, as Fable's slot was until
  // 2026-12-24 and the default's (ANTHROPIC_DEFAULT_MODEL) until 2026-12-25, has to be in the list too
  assert.deepStrictEqual(Object.keys(G.offGatewaySettings(false, {}).env).filter((k) => k.endsWith('_MODEL')).sort(), sdkModelVars, 'every name of a model, none of them left at the gateway\'s');
  // a gateway's setup also switches Claude Code's side traffic off; left on, the subscription's model list is the short built-in one
  const TRAFFIC = 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC';
  assert.deepStrictEqual(G.offGatewaySettings(false, {}), { env: { ...ON_ANTHROPIC, ANTHROPIC_BASE_URL: '', ...noSlots, [TRAFFIC]: '' }, apiKeyHelper: '', model: '' }, 'subscription: every cloud off, the pinned gateway, its model slots and its traffic switch cleared');
  assert.deepStrictEqual(G.offGatewaySettings(true, {}), { env: { ...ON_BEDROCK, ANTHROPIC_BASE_URL: '', ...noSlots }, apiKeyHelper: '', model: '' }, 'API/Bedrock: Bedrock on, the other clouds off, the pinned gateway and its model slots cleared; the traffic switch stays as the file has it');
  const pod = { CLAUDE_CODE_USE_BEDROCK: '1', ANTHROPIC_MODEL: 'us.anthropic.claude-sonnet-4-6', ANTHROPIC_DEFAULT_FABLE_MODEL: 'us.anthropic.claude-fable-5-2', ANTHROPIC_DEFAULT_HAIKU_MODEL: 'claude-haiku-4-5' };   // a pod's own export, and a first-party pin
  assert.strictEqual(G.offGatewaySettings(true, pod).env.ANTHROPIC_MODEL, 'us.anthropic.claude-sonnet-4-6', 'API/Bedrock: the pod\'s Bedrock model comes back');
  assert.strictEqual(G.offGatewaySettings(false, pod).env.ANTHROPIC_MODEL, '', 'subscription: a Bedrock id is not carried over');
  assert.strictEqual(G.offGatewaySettings(false, pod).env.ANTHROPIC_DEFAULT_HAIKU_MODEL, 'claude-haiku-4-5', 'subscription: a first-party pin comes back');
  for (const settings of [G.offGatewaySettings, G.ownBackendSettings]) {
    const slots = (bedrock) => { const { env } = settings(bedrock, pod); return [env.ANTHROPIC_DEFAULT_FABLE_MODEL, env.ANTHROPIC_DEFAULT_HAIKU_MODEL]; };
    assert.deepStrictEqual([slots(true), slots(false)], [['us.anthropic.claude-fable-5-2', 'claude-haiku-4-5'], ['', 'claude-haiku-4-5']],
      `${settings.name}: Fable's slot as the others', the pod's Bedrock id on Bedrock only, a first-party pin on both`);
  }
  assert.strictEqual(G.offGatewaySettings(false, { [TRAFFIC]: '1' }).env[TRAFFIC], '1', 'subscription: a traffic switch the machine itself exports is not the gateway\'s, and is kept');
  assert.strictEqual(G.offGatewaySettings(false).env.CLAUDE_CODE_USE_BEDROCK, '0', 'the inherited environment defaults to this process\'s');
  // a backend of one tab's own, whatever the window's file says: only the switches and the model slots, nothing of a gateway touched
  assert.deepStrictEqual(G.ownBackendSettings(true, {}), { env: { ...ON_BEDROCK, ...noSlots } }, 'API/Bedrock for this tab: the other clouds off; no base URL, helper or model cleared, since no gateway is pinned');
  assert.deepStrictEqual([G.ownBackendSettings(false, pod).env.CLAUDE_CODE_USE_BEDROCK, G.ownBackendSettings(false, pod).env.ANTHROPIC_MODEL, G.ownBackendSettings(true, pod).env.ANTHROPIC_MODEL], ['0', '', 'us.anthropic.claude-sonnet-4-6'], 'subscription for this tab: a Bedrock id the machine pins is not carried over; on Bedrock it is');
  assert.deepStrictEqual(G.ownBackendSettings(true, {}, { region: 'eu-west-1', profile: 'dev' }).env, { ...ON_BEDROCK, ...noSlots, AWS_REGION: 'eu-west-1', AWS_PROFILE: 'dev' }, 'Bedrock with Connect Claude\'s region and profile');
  assert.deepStrictEqual(G.ownBackendSettings(true, {}, { region: 'eu-west-1', profile: '' }).env, { ...ON_BEDROCK, ...noSlots, AWS_REGION: 'eu-west-1' }, 'default credentials: no profile');
  // on Bedrock, with the models and the betas switch ~/.claude/settings.json gives for it (bedrockNames), which its
  // settings, ranking above that file, would otherwise clear: over the machine's exports, as Claude Code has the file
  assert.deepStrictEqual(G.ownBackendSettings(true, pod, { region: 'eu-west-1' }, { ANTHROPIC_MODEL: 'us.anthropic.claude-opus-4-8', ANTHROPIC_DEFAULT_FABLE_MODEL: '' }).env,
    { ...ON_BEDROCK, ...noSlots, ANTHROPIC_MODEL: 'us.anthropic.claude-opus-4-8', ANTHROPIC_DEFAULT_HAIKU_MODEL: 'claude-haiku-4-5', AWS_REGION: 'eu-west-1' }, 'the file\'s names, a blank taking an export back; an export where the file says nothing');
  const EACH = Object.fromEntries(Object.keys(noSlots).map((k, i) => [k, `us.anthropic.claude-acme-${i}`]));
  assert.deepStrictEqual(G.bedrockNames({ CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-west-2', ANTHROPIC_API_KEY: 'k', ...EACH }, {}), EACH, 'each of them, and nothing else of the file');
  assert.deepStrictEqual(G.bedrockNames({ CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS: 1, ANTHROPIC_MODEL: '' }, {}), { CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS: '1', ANTHROPIC_MODEL: '' }, 'a number as text, as Claude Code takes it, and a blank');
  // none where the machine's Claude Code is set up for another backend: the names are that one's then, and Bedrock refuses them
  const A_NAME = { ANTHROPIC_MODEL: 'a-model' }, AT_GATEWAY = { ANTHROPIC_BASE_URL: 'https://gw.acme.example' };
  assert.deepStrictEqual(G.bedrockNames({}, A_NAME), {}, 'an export is no name of the file\'s');
  for (const [file, exported, bedrocks, what] of [
    [{}, {}, true, 'nothing set up'],
    [{ ANTHROPIC_API_KEY: 'k' }, {}, true, 'Anthropic\'s API, whose names Claude Code has Bedrock\'s for'],
    [{ CLAUDE_CODE_USE_BEDROCK: '1', CLAUDE_CODE_USE_MANTLE: '1', ANTHROPIC_BEDROCK_BASE_URL: 'https://bedrock.acme.example' }, {}, true, 'Bedrock, its Mantle and an address for it'],
    [{ CLAUDE_CODE_USE_MANTLE: '1' }, {}, true, 'Mantle alone, which is Bedrock\'s'],
    [AT_GATEWAY, {}, false, 'a gateway'],
    [{ CLAUDE_CODE_USE_BEDROCK: '1', ...AT_GATEWAY }, {}, true, 'Bedrock\'s switch beside a gateway\'s address, which goes after it'],
    [{ ANTHROPIC_BASE_URL: 'https://api.anthropic.com/' }, {}, true, 'Anthropic\'s own address, which is no gateway\'s'],
    [{ CLAUDE_CODE_USE_VERTEX: '1' }, {}, false, 'Vertex'],
    [{ CLAUDE_CODE_USE_FOUNDRY: '1' }, {}, false, 'Foundry'],
    [{ CLAUDE_CODE_USE_ANTHROPIC_AWS: '1' }, {}, false, 'the Claude Platform on AWS'],
    [{ CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD: '1' }, {}, false, 'the Claude Platform on Google Cloud'],
    [{ CLAUDE_CODE_USE_BEDROCK: '1' }, { CLAUDE_CODE_USE_FOUNDRY: '1' }, true, 'Bedrock\'s switch beside another cloud the machine exports, which goes after it'],
    [{ CLAUDE_CODE_USE_MANTLE: '1' }, { CLAUDE_CODE_USE_FOUNDRY: '1' }, false, 'another cloud the machine exports, beside Mantle\'s switch, which goes after it'],
    [{}, AT_GATEWAY, false, 'a gateway the machine exports'],
    [{ ANTHROPIC_BASE_URL: '', CLAUDE_CODE_USE_VERTEX: '0', CLAUDE_CODE_USE_FOUNDRY: '0' }, { CLAUDE_CODE_USE_VERTEX: '1', CLAUDE_CODE_USE_FOUNDRY: '1', ...AT_GATEWAY }, true, 'exports the file takes back'],
  ]) assert.deepStrictEqual(G.bedrockNames({ ...A_NAME, ...file }, exported), bedrocks ? A_NAME : {}, what);
  // a switch as Claude Code reads one; the file may hold a number or a boolean
  for (const v of ['1', 'true', 'TRUE', 'yes', 'on', ' 1 ', 1, true]) assert.deepStrictEqual(G.bedrockNames({ ...A_NAME, CLAUDE_CODE_USE_VERTEX: v }, {}), {}, `${JSON.stringify(v)} is on`);
  for (const v of ['0', 'false', 'no', 'off', '', '10', 0, false]) assert.deepStrictEqual(G.bedrockNames({ ...A_NAME, CLAUDE_CODE_USE_VERTEX: v }, {}), A_NAME, `${JSON.stringify(v)} is off`);
  {
    const was = process.env.ANTHROPIC_BASE_URL; process.env.ANTHROPIC_BASE_URL = AT_GATEWAY.ANTHROPIC_BASE_URL;
    try { assert.deepStrictEqual(G.bedrockNames(A_NAME), {}, 'the exports default to this process\'s'); }
    finally { if (was === undefined) delete process.env.ANTHROPIC_BASE_URL; else process.env.ANTHROPIC_BASE_URL = was; }
  }
  assert.deepStrictEqual([G.offGatewaySettings(true, {}, { region: 'eu-west-1', profile: 'dev' }).env.AWS_REGION, G.offGatewaySettings(true, {}, { region: 'eu-west-1', profile: 'dev' }).env.AWS_PROFILE, G.offGatewaySettings(true, {}, { region: 'eu-west-1', profile: 'dev' }).apiKeyHelper], ['eu-west-1', 'dev', ''], 'off a pinned machine, onto Bedrock with Connect Claude\'s region and profile');
  assert.deepStrictEqual(['AWS_REGION' in G.offGatewaySettings(true, {}).env, 'AWS_PROFILE' in G.offGatewaySettings(true, {}, { region: 'eu-west-1' }).env], [false, false], 'none given: none set');
  // the names the machine exports, for each kind of tab off a gateway: its own, unless it exports a gateway or another
  // cloud too. They're that one's names then, and Anthropic and Bedrock refuse them
  const MINE = Object.fromEntries(Object.keys(noSlots).map((k, i) => [k, k.startsWith('CLAUDE_CODE_DISABLE') ? '1' : `a-model-${i}`]));
  const OFF = { 'a sign-in': (e) => G.signInSettings(e), 'an API key': (e) => G.apiKeySettings(false, e), 'an API key, a gateway pinned': (e) => G.apiKeySettings(true, e),
    Bedrock: (e, names) => G.ownBackendSettings(true, e, {}, names), 'Bedrock, a gateway pinned': (e) => G.offGatewaySettings(true, e) };
  const namesIn = ({ env }) => Object.fromEntries(Object.keys(noSlots).map((k) => [k, env[k]]));
  for (const [exported, own, what] of [
    [{}, true, 'names alone'],
    [AT_GATEWAY, false, 'a gateway'],
    [{ ANTHROPIC_BASE_URL: 'https://api.anthropic.com' }, true, 'Anthropic\'s own address'],
    [{ ANTHROPIC_BASE_URL: '' }, true, 'a blank address'],
    [{ CLAUDE_CODE_USE_BEDROCK: '1' }, true, 'Bedrock'],
    [{ CLAUDE_CODE_USE_BEDROCK: '1', ...AT_GATEWAY }, true, 'Bedrock, beside a gateway\'s address'],
    ...['VERTEX', 'FOUNDRY', 'ANTHROPIC_AWS', 'ANTHROPIC_GOOGLE_CLOUD'].flatMap((c) => [[{ ['CLAUDE_CODE_USE_' + c]: '1' }, false, c], [{ ['CLAUDE_CODE_USE_' + c]: '0' }, true, c + ' off']]),
  ]) for (const [tab, settings] of Object.entries(OFF)) assert.deepStrictEqual(namesIn(settings({ ...MINE, ...exported })), own ? MINE : noSlots, `${tab}, with ${what} exported`);
  // on Bedrock, those ~/.claude/settings.json gives for it still count; and a switch for Claude Code's side traffic is the
  // machine's own wherever it is exported: it's how to stop that (SECURITY.md)
  assert.deepStrictEqual(namesIn(OFF.Bedrock({ ...MINE, ...AT_GATEWAY }, { ANTHROPIC_MODEL: 'us.anthropic.claude-opus-4-8' })), { ...noSlots, ANTHROPIC_MODEL: 'us.anthropic.claude-opus-4-8' });
  assert.strictEqual(G.signInSettings({ ...AT_GATEWAY, [TRAFFIC]: '1' }).env[TRAFFIC], '1');
  // what goes before a login, blanked in a sign-in's settings: a key or a token, and the names by which the machine picks
  // one of its Console accounts, or a federated identity (its organization's id alone picks none)
  const CLEARS = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_PROFILE', 'ANTHROPIC_FEDERATION_RULE_ID'];
  assert.deepStrictEqual([...G.SIGN_IN_CLEARS].sort(), [...CLEARS].sort());
  for (const exported of [{}, Object.fromEntries([...CLEARS, 'ANTHROPIC_ORGANIZATION_ID'].map((k) => [k, 'the machine\'s']))]) {
    const { env } = G.signInSettings(exported);
    assert.deepStrictEqual([CLEARS.map((k) => env[k]), 'ANTHROPIC_ORGANIZATION_ID' in env], [CLEARS.map(() => ''), false]);
  }
  // ---- the request headers a machine's own Claude Code sends with its own (ANTHROPIC_CUSTOM_HEADERS), one of which can be
  // a key: they go along with a process's only where the machine's own go: a gateway's address, Bedrock, or Anthropic.
  // Claude Code (2.1.321) goes to the first of these: a gateway by its own switch, with an address and a token; a cloud
  // that is on, in this order, Mantle being Bedrock's other endpoint; the address; Anthropic
  {
    const TO = { Anthropic: [G.ANTHROPIC_API], Bedrock: [G.BEDROCK], 'the gateway': ['https://gw.acme.example', 'https://vpn.acme.example/'], 'another gateway': ['https://other.example'] };
    const HEADERS = { ANTHROPIC_CUSTOM_HEADERS: 'x-api-key: machine-key-0000' };
    const CLOUDS = [['BEDROCK', 'Bedrock'], ['FOUNDRY', ''], ['ANTHROPIC_AWS', ''], ['ANTHROPIC_GOOGLE_CLOUD', ''], ['MANTLE', 'Bedrock'], ['VERTEX', '']];
    const on = (clouds) => Object.fromEntries(clouds.map(([c]) => ['CLAUDE_CODE_USE_' + c, '1']));
    assert.deepStrictEqual(Object.keys(on(CLOUDS)).sort(), Object.keys(NO_CLOUD).sort(), 'each cloud there is has its place in the order');
    const BY_SWITCH = { ...on(CLOUDS), ...AT_GATEWAY, CLAUDE_CODE_USE_GATEWAY: '1', ANTHROPIC_AUTH_TOKEN: 'a-token' };
    const answers = (env) => Object.fromEntries(Object.entries(TO).map(([k, to]) => [k, G.machineHeaders(to, env)]));
    const ALL = { text: HEADERS.ANTHROPIC_CUSTOM_HEADERS, told: false }, OFF = { text: '', told: true };   // as they are, or blanked
    for (const [env, own, what] of [
      [{}, 'Anthropic', 'nothing'],
      [{ ANTHROPIC_BASE_URL: '' }, 'Anthropic', 'a blank address'],
      [{ ANTHROPIC_BASE_URL: 'https://api.anthropic.com/' }, 'Anthropic', 'Anthropic\'s own address'],
      [NO_CLOUD, 'Anthropic', 'every cloud\'s switch, off'],
      [AT_GATEWAY, 'the gateway', 'the gateway\'s address'],
      [{ ANTHROPIC_BASE_URL: 'https://GW.acme.example/' }, 'the gateway', 'that address, written otherwise'],
      [{ ANTHROPIC_BASE_URL: 'https://vpn.acme.example' }, 'the gateway', 'another address of that gateway\'s'],
      ...CLOUDS.flatMap((c, i) => [[on([c]), c[1], c[0]], [on(CLOUDS.slice(i)), c[1], c[0] + ' and those after it'], [{ ...on([c]), ...AT_GATEWAY }, c[1], c[0] + ' and the gateway\'s address']]),
      [{ ANTHROPIC_BEDROCK_BASE_URL: 'https://bedrock.acme.example' }, 'Bedrock', 'an address for Bedrock, which a profile switches on'],
      [{ ANTHROPIC_BEDROCK_BASE_URL: 'https://bedrock.acme.example', ...AT_GATEWAY }, 'the gateway', 'that and the gateway\'s address'],
      [BY_SWITCH, 'the gateway', 'a gateway by Claude Code\'s own switch, and every cloud'],
      [{ ...BY_SWITCH, ANTHROPIC_BASE_URL: 'https://api.anthropic.com' }, 'Anthropic', 'that switch with Anthropic\'s own address'],
      ...['CLAUDE_CODE_USE_GATEWAY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL'].map((k) => [{ ...BY_SWITCH, [k]: '' }, 'Bedrock', 'that switch and every cloud, without ' + k]),
      [{ ...BY_SWITCH, CLAUDE_CODE_USE_GATEWAY: '0' }, 'Bedrock', 'that switch off, and every cloud'],
      [{ ANTHROPIC_BASE_URL: 'not an address' }, '', 'an address that is none'],
    ]) assert.deepStrictEqual(answers({ ...HEADERS, ...env }), Object.fromEntries(Object.keys(TO).map((k) => [k, k === own ? ALL : OFF])), `beside ${what}`);
    for (const env of [{}, AT_GATEWAY, { ANTHROPIC_CUSTOM_HEADERS: '', CLAUDE_CODE_USE_BEDROCK: '1' }]) for (const [k, got] of Object.entries(answers(env))) assert.deepStrictEqual(got, { text: '', told: false }, `${k}: none on the machine, so nothing to blank`);
    // Amazon Bedrock's own among them, a guardrail's say, are for Bedrock wherever the rest go: a process there has those,
    // and no other process has them for that. Read as Claude Code reads the lines: a name in any case, spaces around it
    const GUARD = 'X-Amzn-Bedrock-GuardrailIdentifier: acme-guard', VERSION = ' x-amzn-bedrock-guardrailversion : 3';
    const MIXED = { ANTHROPIC_CUSTOM_HEADERS: `x-api-key: machine-key-0000\r\n${GUARD}\r\nx-team: x-amzn-bedrock-acme\nX-Amzn-Trace-Id: acme\n${VERSION}` }, MIXED_ALL = { text: MIXED.ANTHROPIC_CUSTOM_HEADERS, told: false };
    const GUARDS = { text: `${GUARD}\n${VERSION}`, told: true };
    assert.deepStrictEqual(answers(MIXED), { Anthropic: MIXED_ALL, Bedrock: GUARDS, 'the gateway': OFF, 'another gateway': OFF });
    assert.deepStrictEqual(answers({ ...MIXED, ...AT_GATEWAY }), { Anthropic: OFF, Bedrock: GUARDS, 'the gateway': MIXED_ALL, 'another gateway': OFF });
    assert.deepStrictEqual(answers({ ...MIXED, CLAUDE_CODE_USE_BEDROCK: '1' }), { Anthropic: OFF, Bedrock: MIXED_ALL, 'the gateway': OFF, 'another gateway': OFF });
    // not known where the machine's own go: none but those, whatever is beside them, and that is said where there are none
    for (const env of [{ ...MIXED, CLAUDE_CODE_USE_BEDROCK: '1' }, MIXED]) assert.deepStrictEqual([G.machineHeaders([G.BEDROCK], env, false), G.machineHeaders([G.ANTHROPIC_API], env, false)], [GUARDS, OFF]);
    assert.deepStrictEqual(G.machineHeaders([G.BEDROCK], {}, false), OFF);
  }
  // an Anthropic API key's: on the API, with no other token, claude.ai token, gateway address or helper (R83); off a
  // pinned gateway as offGatewaySettings takes a tab off it
  const API_CLEARS = { ANTHROPIC_AUTH_TOKEN: '', CLAUDE_CODE_OAUTH_TOKEN: '', ANTHROPIC_BASE_URL: '' };
  assert.deepStrictEqual(G.apiKeySettings(false, {}), { env: { ...ON_ANTHROPIC, ...noSlots, ...API_CLEARS }, apiKeyHelper: '' }, 'an API key on a machine that pins nothing');
  assert.deepStrictEqual(G.apiKeySettings(true, {}), { env: { ...ON_ANTHROPIC, ...noSlots, [TRAFFIC]: '', ...API_CLEARS }, apiKeyHelper: '', model: '' }, 'an API key off a pinned gateway');
  assert.strictEqual('ANTHROPIC_API_KEY' in G.apiKeySettings(false, { ANTHROPIC_API_KEY: 'sk-ant-exported' }).env, false, 'no exported key: the profile\'s own comes with its launch (claudeAgent.launchSettings)');

  // ---- writing the file, from the set-up form: values quoted as a shell reads them back
  for (const v of ['https://gw.example.com/llm-api', 'sk-abc=def', 'router-auto[1m]', 'a b', 'it\'s', 'x#y', '#lead', '$HOME', 'a"b', '']) {
    assert.strictEqual(G.parseEnvFile('export K=' + G.shellQuote(v)).K, v, `${JSON.stringify(v)} round-trips`);
  }
  assert.strictEqual(G.shellQuote('plain-token_1.2'), 'plain-token_1.2', 'a plain value is bare');
  assert.strictEqual(G.shellQuote('router-auto[1m]'), "'router-auto[1m]'", 'brackets a shell would glob are quoted');
  assert.strictEqual(G.shellQuote('$HOME'), "'$HOME'", 'nothing is expanded');
  assert.strictEqual(G.shellQuote("it's"), '"it\'s"');
  for (const c of ['$HOME', '"', '`', '\\', '!']) assert.throws(() => G.shellQuote(`it's ${c}`), /single quote/, `no quoting here keeps both: ${c}`);
  for (const v of ['x-team: acme\nx-project: demo', 'a\n\nb', "it's\nb", 'a\n# b', 'A=1\nb']) assert.strictEqual(G.parseEnvFile('export K=' + G.shellQuote(v)).K, v, `${JSON.stringify(v)} round-trips`);
  assert.strictEqual(G.shellQuote('a\r\nb\rc'), "'a\nb\nc'", 'line breaks as a shell has them');
  assert.throws(() => G.shellQuote('a\nB=1'), /line break/, 'read back, it would be a variable of its own');
  assert.throws(() => G.shellQuote('a\nb\nexport C=1'), /line break/);
  assert.throws(() => G.shellQuote('a\0b'), /null/);

  // the form's checks
  assert.strictEqual(G.checkForm({ baseUrl: '', token: 't' }), 'A base URL is needed.');
  assert.strictEqual(G.checkForm({ baseUrl: 'gw.example.com', token: 't' }), 'The base URL must be an http:// or https:// address.');
  assert.strictEqual(G.checkForm({ baseUrl: 'ftp://gw.example.com', token: 't' }), 'The base URL must be an http:// or https:// address.');
  assert.strictEqual(G.checkForm({ baseUrl: 'https://gw example', token: 't' }), 'The base URL must be an http:// or https:// address.');
  assert.strictEqual(G.checkForm({ baseUrl: 'https://gw.example.com', token: '' }), 'A token is needed.');
  assert.strictEqual(G.checkForm({ baseUrl: 'https://gw.example.com', token: '', keepToken: true }), null, 'the token in the file is kept');
  assert.strictEqual(G.checkForm({ baseUrl: 'http://localhost:4000', token: 't' }), null);

  // updating in place: those lines only, comments and other lines kept
  const before = ['# mine', 'export ANTHROPIC_BASE_URL=https://old.example', 'export ANTHROPIC_AUTH_TOKEN=old  # keep me secret', 'export OTHER=1', '# export ANTHROPIC_MODEL=', 'export ENABLE_PROMPT_CACHING_1H=1', ''].join('\n');
  assert.strictEqual(G.updateEnvText(before, { ANTHROPIC_BASE_URL: 'https://new.example', ANTHROPIC_AUTH_TOKEN: 'new', ANTHROPIC_MODEL: 'router[1m]', ANTHROPIC_DEFAULT_HAIKU_MODEL: 'small', ANTHROPIC_DEFAULT_OPUS_MODEL: '', ANTHROPIC_DEFAULT_SONNET_MODEL: undefined }),
    ['# mine', 'export ANTHROPIC_BASE_URL=https://new.example', 'export ANTHROPIC_AUTH_TOKEN=new', 'export OTHER=1', "export ANTHROPIC_MODEL='router[1m]'", 'export ENABLE_PROMPT_CACHING_1H=1', 'export ANTHROPIC_DEFAULT_HAIKU_MODEL=small', ''].join('\n'),
    'rewritten in place, a commented-out line taken back, a new one at the end; empty and undefined add nothing');
  assert.strictEqual(G.updateEnvText('ANTHROPIC_MODEL=m\nX=1', { ANTHROPIC_MODEL: '' }), '# export ANTHROPIC_MODEL=\nX=1', 'an emptied name is commented out, so it is not set at all');
  // a value over more lines goes with all of them, and one is written so
  const lines = 'A=1\nexport H="x-a: 1\nx-b: 2"  # both\nB=2\n';
  assert.deepStrictEqual(['x-c: 3', 'x-c: 3\nx-d: 4', ''].map((H) => G.updateEnvText(lines, { H, B: '3', C: '4' })),
    ["export H='x-c: 3'", "export H='x-c: 3\nx-d: 4'", '# export H='].map((h) => `A=1\n${h}\nexport B=3\nexport C=4\n`));
  assert.strictEqual(G.updateEnvText('H="a\nb"\nX=1\nexport H="c\nd"\n', { H: 'e' }), 'export H=e\nX=1\nexport H=e\n', 'each of its assignments');
  assert.strictEqual(G.updateEnvText('# export H=\nX=1\n', { H: ' x-c: 3\nx-d: 4 ' }), "export H='x-c: 3\nx-d: 4'\nX=1\n", 'where the template has it');
  assert.strictEqual(G.updateEnvText('H="a\nX=1\nY="b\n', { H: 'e' }), 'export H=e\nX=1\nY="b\n', 'a quote left open costs no line but its own');
  assert.strictEqual(G.tokenVar({ ANTHROPIC_API_KEY: 'k' }), 'ANTHROPIC_API_KEY', 'a file that keeps its token as an API key keeps it there');
  assert.strictEqual(G.tokenVar({ ANTHROPIC_API_KEY: 'k', ANTHROPIC_AUTH_TOKEN: 't' }), 'ANTHROPIC_AUTH_TOKEN');
  assert.strictEqual(G.tokenVar({}), 'ANTHROPIC_AUTH_TOKEN');

  // saving: a new file from the template, the directory and the file for the owner only
  const saved = path.join(tmp, 'new', 'gw', 'env');
  let got = G.saveGateway(saved, { baseUrl: ' https://gw.example.com/llm-api ', token: 'sk-1', models: { ANTHROPIC_MODEL: 'router-auto[1m]', ANTHROPIC_DEFAULT_OPUS_MODEL: '' } });
  assert.deepStrictEqual([got.ok, got.vars.ANTHROPIC_BASE_URL, got.vars.ANTHROPIC_AUTH_TOKEN, got.vars.ANTHROPIC_MODEL, got.vars.ENABLE_PROMPT_CACHING_1H, 'ANTHROPIC_DEFAULT_OPUS_MODEL' in got.vars], [true, 'https://gw.example.com/llm-api', 'sk-1', 'router-auto[1m]', '1', false], 'the template, filled in');
  const savedText = fs.readFileSync(saved, 'utf8');
  assert.strictEqual(savedText.split('\n')[0], G.TEMPLATE.split('\n')[0], 'the template\'s comments are there');
  assert(savedText.includes('# export ANTHROPIC_DEFAULT_OPUS_MODEL='), 'a name left empty stays a comment');
  if (process.platform !== 'win32') {
    assert.strictEqual(fs.statSync(saved).mode & 0o777, 0o600, 'the file: its owner only');
    assert.strictEqual(fs.statSync(path.dirname(saved)).mode & 0o777, 0o700, 'the directory made: its owner only');
  }
  // again, with no token: the one there is kept; a file that was readable by others is made the owner's only
  if (process.platform !== 'win32') fs.chmodSync(saved, 0o644);
  fs.appendFileSync(saved, 'alias gw=claude\n');
  got = G.saveGateway(saved, { baseUrl: 'https://other.example', token: '', models: { ANTHROPIC_MODEL: '' } });
  assert.deepStrictEqual([got.ok, got.vars.ANTHROPIC_BASE_URL, got.vars.ANTHROPIC_AUTH_TOKEN, 'ANTHROPIC_MODEL' in got.vars], [true, 'https://other.example', 'sk-1', false]);
  assert(fs.readFileSync(saved, 'utf8').includes('alias gw=claude\n'), 'a line of the user\'s is kept');
  if (process.platform !== 'win32') assert.strictEqual(fs.statSync(saved).mode & 0o777, 0o600, 'back to its owner only');
  // a file whose token is an API key: replaced there
  const keyed = path.join(tmp, 'keyed'); fs.writeFileSync(keyed, 'export ANTHROPIC_BASE_URL=https://k.example\nexport ANTHROPIC_API_KEY=old\n');
  got = G.saveGateway(keyed, { baseUrl: 'https://k.example', token: 'new' });
  assert.deepStrictEqual([got.vars.ANTHROPIC_API_KEY, 'ANTHROPIC_AUTH_TOKEN' in got.vars], ['new', false]);
  // what is wrong is thrown, and the file is not touched
  const untouched = fs.readFileSync(keyed, 'utf8');
  assert.throws(() => G.saveGateway(keyed, { baseUrl: 'nope', token: 't' }), /http:\/\/ or https:\/\//);
  assert.throws(() => G.saveGateway(path.join(tmp, 'none'), { baseUrl: 'https://x.example', token: '' }), /A token is needed/, 'a new file needs a token');
  assert.throws(() => G.saveGateway(keyed, { baseUrl: 'https://x.example', token: "it's $x" }), /single quote/);
  assert.strictEqual(fs.readFileSync(keyed, 'utf8'), untouched);
  assert.strictEqual(fs.existsSync(path.join(tmp, 'none')), false);
  // the model names a form sends: the four, as strings, an empty one kept (it clears the name)
  assert.deepStrictEqual(G.formModels({ ANTHROPIC_MODEL: 'router-auto', ANTHROPIC_DEFAULT_OPUS_MODEL: '', ANTHROPIC_DEFAULT_SONNET_MODEL: 7, OTHER: 'x' }), { ANTHROPIC_MODEL: 'router-auto', ANTHROPIC_DEFAULT_OPUS_MODEL: '' });
  assert.deepStrictEqual([G.formModels(undefined), G.formModels('x')], [{}, {}]);
  // what the form is shown: never the token
  const st = G.formState(G.readGateway(saved));
  assert.deepStrictEqual(st, { file: saved, exists: true, ok: true, baseUrl: 'https://other.example', tokenSet: true, models: { ANTHROPIC_MODEL: '', ANTHROPIC_DEFAULT_OPUS_MODEL: '', ANTHROPIC_DEFAULT_SONNET_MODEL: '', ANTHROPIC_DEFAULT_HAIKU_MODEL: '' } });
  assert(!JSON.stringify(st).includes('sk-1'), 'the token is not in it');
  assert.deepStrictEqual(G.formState(G.readGateway(path.join(tmp, 'none'))).tokenSet, false);

  // ---- a company's env, written as export lines like the model names
  const withEnv = path.join(tmp, 'company-env');
  got = G.saveGateway(withEnv, { baseUrl: 'https://gw.example.com/llm-api', token: 'k', env: { ANTHROPIC_MODEL: 'router-auto', EXTRA: 'a b' } });
  assert.deepStrictEqual([got.ok, got.vars.ANTHROPIC_MODEL, got.vars.EXTRA, got.vars.ANTHROPIC_AUTH_TOKEN], [true, 'router-auto', 'a b', 'k']);
  assert(/^export EXTRA='a b'$/m.test(fs.readFileSync(withEnv, 'utf8')), 'quoted as a shell reads it');
  // request headers among them, one a line: a shell has them too, and saved again they are there once
  const form = { baseUrl: 'https://gw.example.com/llm-api', token: '', env: { ANTHROPIC_CUSTOM_HEADERS: 'x-team: acme\nx-project: demo' } };
  got = G.saveGateway(withEnv, form);
  const once = fs.readFileSync(withEnv, 'utf8');
  assert.deepStrictEqual([got.ok, got.vars.ANTHROPIC_CUSTOM_HEADERS, got.vars.EXTRA, G.saveGateway(withEnv, form).vars, fs.readFileSync(withEnv, 'utf8')], [true, form.env.ANTHROPIC_CUSTOM_HEADERS, 'a b', got.vars, once]);
  if (process.platform !== 'win32') {
    assert.strictEqual(require('child_process').execFileSync('sh', ['-c', '. "$1"; printf %s "$ANTHROPIC_CUSTOM_HEADERS"', 'sh', withEnv], { encoding: 'utf8' }), form.env.ANTHROPIC_CUSTOM_HEADERS);
  }
  // the form's own values are one line each: a key of two, pasted wrong, is refused, and nothing is written; a line break
  // at a value's end is none of it
  for (const own of [{ token: 'a\nb' }, { token: 'a\rb' }, { token: 'k', models: { ANTHROPIC_MODEL: 'a\nb' } }]) assert.throws(() => G.saveGateway(withEnv, { baseUrl: form.baseUrl, ...own }), /line break/);
  assert.strictEqual(fs.readFileSync(withEnv, 'utf8'), once);
  got = G.saveGateway(withEnv, { baseUrl: form.baseUrl, token: 'k2\n', models: { ANTHROPIC_MODEL: ' router-auto \r\n' } });
  assert.deepStrictEqual([got.vars.ANTHROPIC_AUTH_TOKEN, got.vars.ANTHROPIC_MODEL], ['k2', 'router-auto']);

  // ---- base URLs compared: the host's case and a trailing slash do not count; the path does
  assert.strictEqual(G.isOneOf('https://GW.Example.com/llm-api/', ['https://a.example.com', 'https://gw.example.com/llm-api']), true);
  assert.strictEqual(G.isOneOf('https://gw.example.com/other', ['https://gw.example.com/llm-api']), false);
  assert.strictEqual(G.isOneOf('https://other.example.com', ['https://gw.example.com']), false);
  assert.strictEqual(G.isOneOf('', ['https://gw.example.com']), false);
  assert.strictEqual(G.isOneOf('not a url', ['not a url']), false);

  // ---- keyFiles: the key alone, for its owner only, in a directory for its owner only
  const keyFile = path.join(tmp, 'x', 'token');
  assert.deepStrictEqual(G.saveKeyFiles([keyFile], 'k'), [keyFile], 'the paths written');
  assert.strictEqual(fs.readFileSync(keyFile, 'utf8'), 'k\n');
  if (process.platform !== 'win32') {
    assert.strictEqual(fs.statSync(keyFile).mode & 0o777, 0o600);
    assert.strictEqual(fs.statSync(path.dirname(keyFile)).mode & 0o777, 0o700);
  }
  fs.chmodSync(keyFile, 0o644);
  G.writeSecretFile(keyFile, 'k2');
  assert.strictEqual(fs.readFileSync(keyFile, 'utf8'), 'k2\n');
  if (process.platform !== 'win32') assert.strictEqual(fs.statSync(keyFile).mode & 0o777, 0o600, 'an existing file is put back to 0600');
  assert.deepStrictEqual(G.saveKeyFiles([], 'k'), []);
  G.saveKeyFiles([keyFile], ' k3\n'); assert.strictEqual(fs.readFileSync(keyFile, 'utf8'), 'k3\n', 'the key trimmed');

  // ---- written at once (R48): a new file renamed over the old, its owner's only; nothing else left in the folder
  const leftovers = (dir) => fs.readdirSync(dir).filter((n) => n.endsWith('.tmp'));
  if (process.platform !== 'win32') {
    const ino = fs.statSync(keyFile).ino;
    G.writeSecretFile(keyFile, 'k4');
    assert.notStrictEqual(fs.statSync(keyFile).ino, ino, 'a new file in its place, not the old one written over');
    const gwIno = fs.statSync(saved).ino;
    G.saveGateway(saved, { baseUrl: 'https://other.example', token: 'sk-2' });
    assert.notStrictEqual(fs.statSync(saved).ino, gwIno, 'the gateway file too');
    assert.strictEqual(fs.statSync(saved).mode & 0o777, 0o600);
  }
  assert.deepStrictEqual([leftovers(path.dirname(keyFile)), leftovers(path.dirname(saved))], [[], []], 'no temp file left');
  // a write that fails leaves what was there, and no temp file: here, a folder where the file would go
  const inTheWay = path.join(tmp, 'x', 'folder'); fs.mkdirSync(path.join(inTheWay, 'inside'), { recursive: true });
  assert.throws(() => G.writeSecretFile(inTheWay, 'k'));
  assert.deepStrictEqual([fs.statSync(inTheWay).isDirectory(), leftovers(path.dirname(inTheWay))], [true, []]);
  // a symbolic link stays one: the file it points at is written, a missing one made
  if (process.platform !== 'win32') {
    const real = path.join(tmp, 'real', 'token'), link = path.join(tmp, 'x', 'link');
    fs.mkdirSync(path.dirname(real), { recursive: true }); fs.writeFileSync(real, 'old\n', { mode: 0o644 });
    fs.symlinkSync(real, link);
    G.writeSecretFile(link, 'k5');
    assert.deepStrictEqual([fs.lstatSync(link).isSymbolicLink(), fs.readlinkSync(link), fs.readFileSync(real, 'utf8'), fs.statSync(real).mode & 0o777], [true, real, 'k5\n', 0o600], 'the link kept, its file written');
    assert.deepStrictEqual(leftovers(path.dirname(real)), [], 'the temp file was beside the file written');
    const gwReal = path.join(tmp, 'real', 'gw.env'), gwLink = path.join(tmp, 'x', 'gw-link');
    fs.symlinkSync('../real/gw.env', gwLink);   // relative, and pointing at nothing yet
    got = G.saveGateway(gwLink, { baseUrl: 'https://l.example', token: 'sk-l' });
    assert.deepStrictEqual([got.vars.ANTHROPIC_AUTH_TOKEN, fs.lstatSync(gwLink).isSymbolicLink(), G.readGateway(gwReal).vars.ANTHROPIC_BASE_URL, fs.statSync(gwReal).mode & 0o777], ['sk-l', true, 'https://l.example', 0o600], 'a link to a file not there yet: the file made where it points');
    const chain = path.join(tmp, 'x', 'chain'); fs.symlinkSync(link, chain);
    G.writeSecretFile(chain, 'k6');
    assert.deepStrictEqual([fs.lstatSync(chain).isSymbolicLink(), fs.lstatSync(link).isSymbolicLink(), fs.readFileSync(real, 'utf8')], [true, true, 'k6\n'], 'a link to a link: both kept');
  }

  // the two checks with the gateway, still running here: the 1 set at the top is cleared once both have passed
  Promise.all([asked, checked]).then(() => { if (checkFailed) return; process.exitCode = 0; console.log('gateway tests passed'); });
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
