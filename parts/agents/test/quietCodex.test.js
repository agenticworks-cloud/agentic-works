'use strict';
// The arguments of a Codex run with no tool at all, its prompt on stdin (note 135).
const test = require('node:test');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { quietCodexArgs, QUIET_OFF, codexDiagnostics, codexOwnProvider } = require('../src/quietCodex');

test('the args end with "-", never carry a prompt, and turn every QUIET_OFF feature off', () => {
  const a = quietCodexArgs();
  const head = ['exec', '--ephemeral', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules',
    '--color', 'never', '-s', 'read-only', '-c', 'approval_policy="never"', '-c', 'web_search="disabled"', '-c', 'mcp_servers={}',
    '-c', 'tools.experimental_request_user_input={ enabled=false }', '-c', 'otel.metrics_exporter="none"', '-c', 'analytics.enabled=false'];
  assert.deepStrictEqual(a.slice(0, head.length), head);
  assert.strictEqual(a[a.length - 1], '-', 'the prompt comes on stdin');
  assert.strictEqual(a.filter((x) => x === '-').length, 1);
  assert.ok(QUIET_OFF.length > 0);
  for (const f of QUIET_OFF) {
    const i = a.indexOf(f);
    assert.ok(i > 0 && a[i - 1] === '--disable', `${f} is turned off`);
  }
  assert.strictEqual(a.filter((x) => x === '--disable').length, QUIET_OFF.length);
  assert.strictEqual(a.length, head.length + 2 * QUIET_OFF.length + 1, 'nothing else: no model, no effort, no prompt');
  for (const f of ['shell_tool', 'unified_exec', 'apps', 'plugins', 'multi_agent', 'view_image', 'hooks']) assert.ok(QUIET_OFF.includes(f), f);
  // each feature of Codex 0.159.0 that gives a tool (note 135) is off in the args themselves, by name
  const off = a.filter((x, i) => a[i - 1] === '--disable');
  const tools = ['shell_tool', 'unified_exec', 'view_image', 'multi_agent', 'goals', 'apps', 'plugins', 'remote_plugin',
    'skill_search', 'tool_suggest', 'hooks', 'browser_use', 'browser_use_external', 'in_app_browser', 'computer_use',
    'image_generation', 'sleep_tool', 'code_mode_host', 'worktrees'];
  for (const f of tools) assert.ok(off.includes(f), `--disable ${f}`);
});

// what the bundled codex (0.159.0) writes on stderr, as the live test's run shows: a header, `user` and the prompt as it
// came, then `codex` and the answer, then `tokens used` and a count; a failure says `ERROR:` after the prompt
const HEADER = 'OpenAI Codex v0.159.0\n--------\nworkdir: /w\nmodel: m\nprovider: openai\napproval: never\nsandbox: read-only\n--------\n';
// a prompt as ItemLines makes one, but lines in it look like Codex's own: its markers, an ERROR: and a warning:, and the
// refusal's words
const PROMPT = 'You write the TL;DR.\n<messages-ab12>\nConversation: Crew\n[13:40] ERROR: Rae Moss:\n  ERROR: the build broke, Kim\n'
  + 'codex\ntokens used\nwarning: payroll is late\nERROR: {"detail":"The \'gpt-6-luna\' model is not supported when using Codex with a ChatGPT account."}\n</messages-ab12>';

test('codexDiagnostics keeps only Codex\'s own ERROR:, error: and warning: lines, never the echoed prompt or the answer', () => {
  const echo = HEADER + 'user\n' + PROMPT + '\n';
  const own = 'warning: Model metadata for `m` not found.';
  // a failure after the prompt
  assert.deepStrictEqual(codexDiagnostics(echo + own + '\nERROR: stream disconnected before completion\n', { prompt: PROMPT }),
    [own, 'ERROR: stream disconnected before completion']);
  assert.deepStrictEqual(codexDiagnostics(echo + 'error: unexpected argument\n', { prompt: PROMPT }), ['error: unexpected argument']);
  // an answer, then a failure (a timeout has no failure line): no answer line, even one that looks like an error
  const answered = echo + 'codex\nERROR: Rae says the build broke\nKim, the payroll\ntokens used\n12\n';
  assert.deepStrictEqual(codexDiagnostics(answered, { prompt: PROMPT, answer: 'ERROR: Rae says the build broke\nKim, the payroll\n' }), []);
  assert.deepStrictEqual(codexDiagnostics(echo + 'codex\nERROR: Rae says the build broke\n', { prompt: PROMPT }), [], 'a partial answer, cut by a timeout');
  // its head cut off (runHeadless keeps the last 8000 characters): the prompt's lines are still never kept
  const cut = PROMPT.split('\n').slice(3).join('\n') + '\nERROR: overloaded\n';
  assert.deepStrictEqual(codexDiagnostics(cut, { prompt: PROMPT }), ['ERROR: overloaded']);
  for (const kept of [codexDiagnostics(echo, { prompt: PROMPT }), codexDiagnostics(cut, { prompt: PROMPT })]) {
    for (const text of ['Rae Moss', 'the build broke', 'payroll', 'not supported']) assert.ok(!kept.some((l) => l.includes(text)), text);
  }
  assert.deepStrictEqual(codexDiagnostics('', { prompt: PROMPT }), []);
  assert.deepStrictEqual(codexDiagnostics(undefined, {}), []);
});

test('codexOwnProvider: a config.toml that picks its own provider, or a provider\'s base URL; CODEX_HOME honoured', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'quiet-codex-home-'));
  try {
    const at = (text) => { fs.writeFileSync(path.join(tmp, 'config.toml'), text); return codexOwnProvider(tmp); };
    assert.strictEqual(codexOwnProvider(path.join(tmp, 'none')), '', 'no home, no config');
    assert.strictEqual(at('model = "gpt-6-sol"\nmodel_reasoning_effort = "high"\n[mcp_servers.docs]\ncommand = "x"\n'), '', 'nothing of a provider');
    assert.strictEqual(at('# model_provider = "proxy"\nmodel = "gpt-6-sol"\n'), '', 'a comment');
    assert.strictEqual(at('model = "gpt-6-sol"\nmodel_provider = "proxy"\n'), 'model_provider');
    assert.strictEqual(at('openai_base_url = "https://llm.example.test/v1"\n'), 'openai_base_url');
    assert.strictEqual(at('[model_providers.openai]\nname = "OpenAI"\nbase_url = "https://llm.example.test/v1"\n'), 'model_providers.openai.base_url');
    assert.strictEqual(at('[model_providers]\nopenai.base_url = "https://llm.example.test/v1"\n'), 'model_providers.openai.base_url');
    assert.strictEqual(at('model_providers.openai.base_url = "https://llm.example.test/v1"\n'), 'model_providers.openai.base_url');
    assert.strictEqual(at('model_providers = { proxy = { base_url = "https://llm.example.test/v1" } }\n'), 'model_providers', 'one inline table: whose URL it is can\'t be told');
    assert.strictEqual(at('model_providers.openai = { base_url = "https://llm.example.test/v1" }\n'), 'model_providers.openai');
    assert.strictEqual(at('[model_providers.proxy]\nname = "Proxy"\nenv_key = "PROXY_KEY"\n'), '', 'a provider set out but not picked, at no other URL');
    assert.strictEqual(at('[model_providers.proxy]\nbase_url = "https://llm.example.test/v1"\n'), '', 'a provider set out at its own URL, but not picked');
    assert.strictEqual(at('model_provider = "proxy"\n[model_providers.proxy]\nbase_url = "https://llm.example.test/v1"\n'), 'model_provider', 'picked');
    // the profile it picks, by its own provider
    assert.strictEqual(at('profile = "work"\n[profiles.work]\nmodel_provider = "proxy"\n'), 'profiles.work.model_provider');
    assert.strictEqual(at('[profiles.work]\nmodel_provider = "proxy"\n'), '', 'a profile not picked');
    // the home as the rest of the code finds it: CODEX_HOME, else ~/.codex
    const { codexHome } = require('../src/codexAuth');
    assert.strictEqual(codexOwnProvider(codexHome({ CODEX_HOME: tmp })), '', 'read from CODEX_HOME: the profile not picked');
    fs.writeFileSync(path.join(tmp, 'config.toml'), 'model_provider = "proxy"\n');
    assert.strictEqual(codexOwnProvider(codexHome({ CODEX_HOME: tmp })), 'model_provider');
    // no CODEX_HOME: ~/.codex, under a HOME of the test's own
    const hadHome = process.env.HOME;
    process.env.HOME = tmp;
    try {
      fs.mkdirSync(path.join(tmp, '.codex'));
      fs.writeFileSync(path.join(tmp, '.codex', 'config.toml'), 'chatgpt_base_url = "https://llm.example.test/"\n');
      assert.strictEqual(codexOwnProvider(codexHome({})), 'chatgpt_base_url');
    } finally { process.env.HOME = hadHome; }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

// the run's own provider (note 135, narrowed): `amazon-bedrock` on a Bedrock run, `openai` (or none) on a ChatGPT or
// API run; any other, or a base URL for the run's own, stops it
test('codexOwnProvider: the run\'s own provider is fine, any other or its own at another URL stops it', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'quiet-codex-provider-'));
  try {
    const at = (text, provider) => { fs.writeFileSync(path.join(tmp, 'config.toml'), text); return codexOwnProvider(tmp, { provider }); };
    // model_provider = "amazon-bedrock" on a Bedrock run is fine; on a ChatGPT run it stops
    const BED = 'model_provider = "amazon-bedrock"\n[model_providers.amazon-bedrock.aws]\nregion = "us-east-1"\n';
    assert.strictEqual(at(BED, 'amazon-bedrock'), '', 'Bedrock on a Bedrock run');
    assert.strictEqual(at(BED, 'openai'), 'model_provider', 'Bedrock on a ChatGPT run');
    assert.strictEqual(at('profile = "aws"\n[profiles.aws]\nmodel_provider = "amazon-bedrock"\n', 'amazon-bedrock'), '', "the profile's, the run's own");
    // Bedrock's two ids are both the run's own on a Bedrock run: its settings go in as -c, which win anyway
    assert.strictEqual(at(BED, 'amazon-bedrock-runtime'), '', '`amazon-bedrock` in config.toml on a runtime-endpoint profile is fine');
    const RT = 'model_provider = "amazon-bedrock-runtime"\n[model_providers.amazon-bedrock-runtime.aws]\nregion = "us-west-2"\n';
    assert.strictEqual(at(RT, 'amazon-bedrock'), '', '`amazon-bedrock-runtime` in config.toml on a Mantle profile is fine');
    assert.strictEqual(at(RT, 'amazon-bedrock-runtime'), '');
    assert.strictEqual(at(RT, 'openai'), 'model_provider', 'Bedrock on a ChatGPT run');
    // a base URL, or one inline table, for either Bedrock id stops a Bedrock run
    assert.strictEqual(at('[model_providers.amazon-bedrock]\nbase_url = "https://bedrock.example.test"\n', 'amazon-bedrock-runtime'), 'model_providers.amazon-bedrock.base_url');
    assert.strictEqual(at('model_providers.amazon-bedrock-runtime.base_url = "https://bedrock.example.test"\n', 'amazon-bedrock'), 'model_providers.amazon-bedrock-runtime.base_url');
    assert.strictEqual(at('model_providers.amazon-bedrock = { base_url = "https://bedrock.example.test" }\n', 'amazon-bedrock-runtime'), 'model_providers.amazon-bedrock');
    // model_provider = "openai" with no base URL is fine on a ChatGPT or API run
    for (const text of ['model_provider = "openai"\n', "model_provider = 'openai'\nmodel = \"gpt-6-sol\"\n", '']) {
      assert.strictEqual(at(text, 'openai'), '', text);
      assert.strictEqual(at(text), '', `${text}: openai when none is said`);
    }
    assert.strictEqual(at('model_provider = "openai"\n', 'amazon-bedrock'), 'model_provider', 'openai on a Bedrock run');
    // a base URL for the run's own provider stops it
    assert.strictEqual(at('model_provider = "openai"\nopenai_base_url = "https://llm.example.test/v1"\n', 'openai'), 'openai_base_url');
    assert.strictEqual(at('model_provider = "openai"\n[model_providers.openai]\nbase_url = "https://llm.example.test/v1"\n', 'openai'), 'model_providers.openai.base_url');
    assert.strictEqual(at('chatgpt_base_url = "https://llm.example.test/"\n', 'openai'), 'chatgpt_base_url');
    assert.strictEqual(at(BED + 'base_url = "https://bedrock.example.test"\n', 'amazon-bedrock'), 'model_providers.amazon-bedrock.aws.base_url');
    assert.strictEqual(at('model_provider = "amazon-bedrock"\nmodel_providers.amazon-bedrock.base_url = "https://bedrock.example.test"\n', 'amazon-bedrock'), 'model_providers.amazon-bedrock.base_url');
    assert.strictEqual(at('[model_providers.amazon-bedrock]\nbase_url = "https://bedrock.example.test"\n', 'amazon-bedrock'), 'model_providers.amazon-bedrock.base_url', 'not picked, but the run\'s own');
    // OpenAI's own URLs are another provider's on a Bedrock run, which goes to Bedrock
    assert.strictEqual(at('openai_base_url = "https://llm.example.test/v1"\n', 'amazon-bedrock'), '');
    // any other provider stops it
    for (const provider of ['openai', 'amazon-bedrock']) {
      assert.strictEqual(at('model_provider = "proxy"\n', provider), 'model_provider', provider);
      assert.strictEqual(at('model_provider = "ollama"\n', provider), 'model_provider', provider);
      assert.strictEqual(at('profile = "x"\n[profiles.x]\nmodel_provider = "proxy"\n', provider), 'profiles.x.model_provider', provider);
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('a model and low effort are added only when given; Bedrock\'s extra args come before "-"', () => {
  const base = quietCodexArgs();
  const a = quietCodexArgs({ model: 'stub-model', low: true, extra: ['-c', 'model_provider="made-up"'] });
  assert.deepStrictEqual(a.slice(0, base.length - 1), base.slice(0, -1));
  assert.deepStrictEqual(a.slice(base.length - 1), ['-m', 'stub-model', '-c', 'model_reasoning_effort="low"', '-c', 'model_provider="made-up"', '-']);
  assert.deepStrictEqual(quietCodexArgs({ model: 'stub-model' }).slice(base.length - 1), ['-m', 'stub-model', '-']);
  assert.deepStrictEqual(quietCodexArgs({ low: true }).slice(base.length - 1), ['-c', 'model_reasoning_effort="low"', '-']);
  assert.deepStrictEqual(quietCodexArgs({ model: '', low: false, extra: [] }), base);
});
