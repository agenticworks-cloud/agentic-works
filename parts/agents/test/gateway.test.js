'use strict';
// The gateway file: how it is read, what makes it usable, and the environment a tab gets from it. Throwaway files only.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const G = require('../src/gateway');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-gateway-'));
const file = path.join(tmp, 'env');
try {
  // ---- the path: the setting, or the default, with ~ expanded
  assert.strictEqual(G.gatewayFile('', '/home/u'), '/home/u/.config/gateway-claude/env', 'the default lives under the home directory');
  assert.strictEqual(G.gatewayFile('~/x/env', '/home/u'), '/home/u/x/env');
  assert.strictEqual(G.gatewayFile('/etc/gw', '/home/u'), '/etc/gw', 'an absolute path is taken as it is');
  assert.strictEqual(G.expandHome('~', '/home/u'), '/home/u');
  assert.strictEqual(G.expandHome('~user/x', '/home/u'), '~user/x', 'another user\'s home is not guessed at');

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

  // ---- the environment a tab gets: the file's variables, with Bedrock off unless the file says otherwise
  assert.deepStrictEqual(G.gatewayEnv({ ANTHROPIC_BASE_URL: 'u', ANTHROPIC_AUTH_TOKEN: 't' }), { CLAUDE_CODE_USE_BEDROCK: '0', ANTHROPIC_BASE_URL: 'u', ANTHROPIC_AUTH_TOKEN: 't' });
  assert.deepStrictEqual(G.gatewayEnv({ CLAUDE_CODE_USE_BEDROCK: '1' }), { CLAUDE_CODE_USE_BEDROCK: '1' }, 'the file has the last word');
  assert.deepStrictEqual(G.gatewayEnv(undefined), { CLAUDE_CODE_USE_BEDROCK: '0' });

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

  // the name a gateway model is sent by, at an effort
  assert.strictEqual(G.gatewayModelName('anthropic/opus[1m]', 'high'), 'anthropic/opus-high[1m]');
  assert.strictEqual(G.gatewayModelName('anthropic/opus[1m]', ''), 'anthropic/opus[1m]');
  assert.strictEqual(G.gatewayModelName('anthropic/fable', 'max'), 'anthropic/fable-max');

  // asking the gateway: the token goes in the headers, a failure is null, never a throw
  (async () => {
    let seen = null;
    const ok = async (url, init) => { seen = { url, init }; return { ok: true, json: async () => ({ data: [{ id: 'opus' }, { id: 'opus-high' }] }) }; };
    assert.deepStrictEqual(await G.fetchGatewayModels({ ANTHROPIC_BASE_URL: 'https://gw/llm-api/', ANTHROPIC_AUTH_TOKEN: 'sk-t' }, { fetch: ok }), ['opus', 'opus-high']);
    assert.strictEqual(seen.url, 'https://gw/llm-api/v1/models');
    assert.strictEqual(seen.init.headers.Authorization, 'Bearer sk-t');
    assert.strictEqual(await G.fetchGatewayModels({ ANTHROPIC_BASE_URL: 'u', ANTHROPIC_AUTH_TOKEN: 't' }, { fetch: async () => ({ ok: false }) }), null, 'a refusal');
    assert.strictEqual(await G.fetchGatewayModels({ ANTHROPIC_BASE_URL: 'u', ANTHROPIC_AUTH_TOKEN: 't' }, { fetch: async () => { throw new Error('down'); } }), null, 'no network');
    assert.strictEqual(await G.fetchGatewayModels({ ANTHROPIC_BASE_URL: 'u' }, { fetch: ok }), null, 'no token: not asked');
  })().catch((e) => { console.error(e); process.exitCode = 1; });

  // ---- the saved key, checked with the gateway: accepted, refused (401/403, with the gateway's reason), or not reachable
  (async () => {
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
  })().catch((e) => { console.error(e); process.exitCode = 1; });

  // ---- the same variables as the process's own settings, which Claude Code applies over ~/.claude/settings.json: without the token, to the relay
  assert.deepStrictEqual(G.gatewaySettings(G.gatewayEnv({ ANTHROPIC_BASE_URL: 'https://gw.example.com/llm-api', ANTHROPIC_AUTH_TOKEN: 'tok', ANTHROPIC_API_KEY: 'key', ANTHROPIC_MODEL: 'router-auto[1m]' }), 'http://127.0.0.1:5000'),
    { env: { CLAUDE_CODE_USE_BEDROCK: '0', ANTHROPIC_BASE_URL: 'http://127.0.0.1:5000', ANTHROPIC_MODEL: 'router-auto[1m]' } }, 'Bedrock off and the file\'s names over the user\'s settings; the token stays in the environment; requests go to the relay');
  assert.deepStrictEqual(G.gatewaySettings(undefined), { env: {} });

  // ---- settings that take a non-gateway tab OFF a pod-pinned gateway: clear the base URL + apiKeyHelper + model, set the
  // Bedrock flag, and put the model slots back to what the tab inherits when that suits the backend (a Bedrock id only on Bedrock)
  const noSlots = { ANTHROPIC_MODEL: '', ANTHROPIC_SMALL_FAST_MODEL: '', ANTHROPIC_DEFAULT_OPUS_MODEL: '', ANTHROPIC_DEFAULT_SONNET_MODEL: '',
    ANTHROPIC_DEFAULT_HAIKU_MODEL: '', CLAUDE_CODE_SUBAGENT_MODEL: '', CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS: '' };
  // a gateway's setup also switches Claude Code's side traffic off; left on, the subscription's model list is the short built-in one
  const TRAFFIC = 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC';
  assert.deepStrictEqual(G.offGatewaySettings(false, {}), { env: { CLAUDE_CODE_USE_BEDROCK: '0', ANTHROPIC_BASE_URL: '', ...noSlots, [TRAFFIC]: '' }, apiKeyHelper: '', model: '' }, 'subscription: Bedrock off, the pinned gateway, its model slots and its traffic switch cleared');
  assert.deepStrictEqual(G.offGatewaySettings(true, {}), { env: { CLAUDE_CODE_USE_BEDROCK: '1', ANTHROPIC_BASE_URL: '', ...noSlots }, apiKeyHelper: '', model: '' }, 'API/Bedrock: Bedrock on, the pinned gateway and its model slots cleared; the traffic switch stays as the file has it');
  const pod = { CLAUDE_CODE_USE_BEDROCK: '1', ANTHROPIC_MODEL: 'us.anthropic.claude-sonnet-4-6', ANTHROPIC_DEFAULT_HAIKU_MODEL: 'claude-haiku-4-5' };   // a pod's own export, and a first-party pin
  assert.strictEqual(G.offGatewaySettings(true, pod).env.ANTHROPIC_MODEL, 'us.anthropic.claude-sonnet-4-6', 'API/Bedrock: the pod\'s Bedrock model comes back');
  assert.strictEqual(G.offGatewaySettings(false, pod).env.ANTHROPIC_MODEL, '', 'subscription: a Bedrock id is not carried over');
  assert.strictEqual(G.offGatewaySettings(false, pod).env.ANTHROPIC_DEFAULT_HAIKU_MODEL, 'claude-haiku-4-5', 'subscription: a first-party pin comes back');
  assert.strictEqual(G.offGatewaySettings(false, { [TRAFFIC]: '1' }).env[TRAFFIC], '1', 'subscription: a traffic switch the machine itself exports is not the gateway\'s, and is kept');
  assert.strictEqual(G.offGatewaySettings(false).env.CLAUDE_CODE_USE_BEDROCK, '0', 'the inherited environment defaults to this process\'s');
  // a backend of one tab's own, whatever the window's file says: only the switch and the model slots, nothing of a gateway touched
  assert.deepStrictEqual(G.ownBackendSettings(true, {}), { env: { CLAUDE_CODE_USE_BEDROCK: '1', ...noSlots } }, 'API/Bedrock for this tab: no base URL, helper or model cleared, since no gateway is pinned');
  assert.deepStrictEqual([G.ownBackendSettings(false, pod).env.CLAUDE_CODE_USE_BEDROCK, G.ownBackendSettings(false, pod).env.ANTHROPIC_MODEL, G.ownBackendSettings(true, pod).env.ANTHROPIC_MODEL], ['0', '', 'us.anthropic.claude-sonnet-4-6'], 'subscription for this tab: a Bedrock id the machine pins is not carried over; on Bedrock it is');
  assert.deepStrictEqual(G.ownBackendSettings(true, {}, { region: 'eu-west-1', profile: 'dev' }).env, { CLAUDE_CODE_USE_BEDROCK: '1', ...noSlots, AWS_REGION: 'eu-west-1', AWS_PROFILE: 'dev' }, 'Bedrock with Connect Claude\'s region and profile');
  assert.deepStrictEqual(G.ownBackendSettings(true, {}, { region: 'eu-west-1', profile: '' }).env, { CLAUDE_CODE_USE_BEDROCK: '1', ...noSlots, AWS_REGION: 'eu-west-1' }, 'default credentials: no profile');
  assert.deepStrictEqual([G.offGatewaySettings(true, {}, { region: 'eu-west-1', profile: 'dev' }).env.AWS_REGION, G.offGatewaySettings(true, {}, { region: 'eu-west-1', profile: 'dev' }).env.AWS_PROFILE, G.offGatewaySettings(true, {}, { region: 'eu-west-1', profile: 'dev' }).apiKeyHelper], ['eu-west-1', 'dev', ''], 'off a pinned machine, onto Bedrock with Connect Claude\'s region and profile');
  assert.deepStrictEqual(['AWS_REGION' in G.offGatewaySettings(true, {}).env, 'AWS_PROFILE' in G.offGatewaySettings(true, {}, { region: 'eu-west-1' }).env], [false, false], 'none given: none set');

  // ---- writing the file, from the set-up form: values quoted as a shell reads them back
  for (const v of ['https://gw.example.com/llm-api', 'sk-abc=def', 'router-auto[1m]', 'a b', 'it\'s', 'x#y', '#lead', '$HOME', 'a"b', '']) {
    assert.strictEqual(G.parseEnvFile('export K=' + G.shellQuote(v)).K, v, `${JSON.stringify(v)} round-trips`);
  }
  assert.strictEqual(G.shellQuote('plain-token_1.2'), 'plain-token_1.2', 'a plain value is bare');
  assert.strictEqual(G.shellQuote('router-auto[1m]'), "'router-auto[1m]'", 'brackets a shell would glob are quoted');
  assert.strictEqual(G.shellQuote('$HOME'), "'$HOME'", 'nothing is expanded');
  assert.strictEqual(G.shellQuote("it's"), '"it\'s"');
  assert.throws(() => G.shellQuote("it's $HOME"), /single quote/, 'no quoting here keeps both');
  assert.throws(() => G.shellQuote('a\nb'), /line break/);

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

  console.log('gateway tests passed');
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
