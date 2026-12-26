'use strict';
// Terminal `claude`'s settings (~/.claude/settings.json): what each way wants there, the plan against what is there and
// what Agentic Works wrote before, the write, and the gateway address kept current. Throwaway home directories only.
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('../src/terminalClaude');

const home = () => fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-terminal-'));
const settingsIn = (h) => path.join(h, '.claude', 'settings.json');
const put = (file, v) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof v === 'string' ? v : JSON.stringify(v, null, 2)); };
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const BASE = 'env.ANTHROPIC_BASE_URL';
const A = 'https://a.example.com/llm-api', B = 'https://b.example.com/llm-api';

// ---- desiredSettings
assert.deepStrictEqual(T.desiredSettings('gateway', { env: { ANTHROPIC_MODEL: 'router-auto' }, keyFile: '/h/k', baseUrl: A }),
  { 'env.ANTHROPIC_MODEL': 'router-auto', apiKeyHelper: "cat '/h/k'", [BASE]: A, 'env.CLAUDE_CODE_USE_BEDROCK': '0' }, 'gateway: the env, the key helper, the address, off Bedrock');
assert.deepStrictEqual(T.desiredSettings('gateway', { keyFile: "/h/it's" }).apiKeyHelper, "cat '/h/it'\\''s'", 'a quote in the key file path is quoted for sh');
assert.deepStrictEqual(T.desiredSettings('apiKey', { keyFile: '/h/a' }), { apiKeyHelper: "cat '/h/a'", 'env.CLAUDE_CODE_USE_BEDROCK': '0' });
assert.deepStrictEqual(T.desiredSettings('bedrock', { region: 'us-west-2', profile: '' }), { 'env.CLAUDE_CODE_USE_BEDROCK': '1', 'env.AWS_REGION': 'us-west-2' });
assert.deepStrictEqual(T.desiredSettings('bedrock', { region: 'us-west-2', profile: 'dev' }), { 'env.CLAUDE_CODE_USE_BEDROCK': '1', 'env.AWS_REGION': 'us-west-2', 'env.AWS_PROFILE': 'dev' });
assert.deepStrictEqual(T.desiredSettings('subscription'), {});
assert.throws(() => T.desiredSettings('nope', {}), /nope/);

// ---- readSettings
{
  const h = home(), f = settingsIn(h);
  assert.deepStrictEqual(T.readSettings(f), { ok: true, json: {} }, 'a missing file is an empty object');
  put(f, { a: 1 }); assert.deepStrictEqual(T.readSettings(f), { ok: true, json: { a: 1 } });
  for (const bad of ['// x\n{}', '[1]', '"s"', 'null', '{ "a": ']) {
    put(f, bad); const r = T.readSettings(f);
    assert.deepStrictEqual([r.ok, r.missing, typeof r.error], [false, false, 'string'], bad);
  }  // the parser's message quotes the file around the fault: the error, which reaches the output channel, never does
  put(f, '{ "env": { "ANTHROPIC_AUTH_TOKEN": "sk-secret-1234" }, }');
  const leak = T.readSettings(f);
  assert.deepStrictEqual([leak.ok, leak.error], [false, `${f} is not plain JSON`], 'fixed text, nothing of the file');
  // read as Claude Code reads it: with a byte-order mark, and in UTF-16, as Windows PowerShell saves a file
  for (const bytes of [Buffer.from('\uFEFF{ "a": "é" }'), Buffer.from('\uFEFF{ "a": "é" }', 'utf16le')]) {
    fs.writeFileSync(f, bytes);
    assert.deepStrictEqual(T.readSettings(f), { ok: true, json: { a: 'é' } }, bytes.toString('hex'));
  }
  // and an empty one holds nothing. But one emptied just now is half saved: an editor empties a file before it writes it
  for (const empty of ['', ' \n', '\uFEFF']) {
    put(f, empty);
    assert.deepStrictEqual([T.readSettings(f).ok, T.readSettings(f).reason], [false, 'notPlain'], JSON.stringify(empty));
    const then = Date.now() / 1000 - 10;
    fs.utimesSync(f, then, then);
    assert.deepStrictEqual(T.readSettings(f), { ok: true, json: {} }, JSON.stringify(empty));
  }
  put(f, '{ "env": { "ANTHROPIC_AUTH_TOKEN": "sk-secret-1234" }, }');
  assert.throws(() => T.writeSettings(f, { changes: [], conflicts: [], kept: {} }), (e) => !e.message.includes('sk-secret'), 'nor the write\'s refusal');
}

// ---- planSettings
{
  const want = T.desiredSettings('gateway', { env: {}, keyFile: '/h/k', baseUrl: A });
  let p = T.planSettings({ apiKeyHelper: 'my-helper' }, { apiKeyHelper: "cat '/h/k'" }, {});
  assert.deepStrictEqual([p.changes, p.conflicts], [[], [{ key: 'apiKeyHelper', from: 'my-helper', to: "cat '/h/k'" }]], 'the user\'s own value is a conflict');
  p = T.planSettings({ apiKeyHelper: "cat '/h/k'" }, {}, { apiKeyHelper: "cat '/h/k'" });
  assert.deepStrictEqual([p.changes, p.conflicts], [[{ key: 'apiKeyHelper', from: "cat '/h/k'", to: null }], []], 'Agentic Works\' own value, no longer wanted: removed');
  p = T.planSettings({ apiKeyHelper: 'mine' }, {}, { apiKeyHelper: "cat '/h/k'" });
  assert.deepStrictEqual([p.changes, p.conflicts], [[], []], 'changed by the user since: left alone');
  p = T.planSettings({ env: { [BASE.slice(4)]: A, CLAUDE_CODE_USE_BEDROCK: '1' } }, want, { [BASE]: A, 'env.CLAUDE_CODE_USE_BEDROCK': '1' });
  assert.deepStrictEqual([p.changes, p.conflicts], [[{ key: 'apiKeyHelper', from: undefined, to: "cat '/h/k'" }, { key: 'env.CLAUDE_CODE_USE_BEDROCK', from: '1', to: '0' }], []],
    'absent is a change, Agentic Works\' earlier value is a change, the same value is none');
  assert.deepStrictEqual(p.kept, { [BASE]: A }, 'what Agentic Works wrote and still wants, unchanged, stays in its record');
}

// ---- writeSettings
{
  const h = home(), f = settingsIn(h);
  put(f, { permissions: { allow: ['Bash(ls)'] }, env: { OTHER: 'x', AWS_REGION: 'eu-west-1' }, apiKeyHelper: 'my-helper' });
  const want = T.desiredSettings('gateway', { env: { ANTHROPIC_MODEL: 'router-auto' }, keyFile: '/h/k', baseUrl: A });
  const plan = T.planSettings(T.readSettings(f).json, want, {});
  assert.deepStrictEqual(plan.conflicts.map((c) => c.key), ['apiKeyHelper']);
  let r = T.writeSettings(f, plan, { replace: [] });
  let j = read(f);
  assert.deepStrictEqual([j.permissions, j.env.OTHER, j.env.AWS_REGION, j.apiKeyHelper, j.env.ANTHROPIC_MODEL, j.env.ANTHROPIC_BASE_URL], [{ allow: ['Bash(ls)'] }, 'x', 'eu-west-1', 'my-helper', 'router-auto', A], 'other keys kept; a conflict kept unless named');
  assert.deepStrictEqual(r.written, { 'env.ANTHROPIC_MODEL': 'router-auto', [BASE]: A, 'env.CLAUDE_CODE_USE_BEDROCK': '0' }, 'the record: what was written, not the user\'s value left');
  r = T.writeSettings(f, T.planSettings(read(f), want, r.written), { replace: ['apiKeyHelper'] });
  assert.deepStrictEqual([read(f).apiKeyHelper, r.written.apiKeyHelper, r.written[BASE]], ["cat '/h/k'", "cat '/h/k'", A], 'named in replace: replaced; the unchanged keys stay recorded');
  // a later choice: Agentic Works' own values go, the user's stay
  r = T.writeSettings(f, T.planSettings(read(f), T.desiredSettings('subscription'), r.written), { replace: [] });
  j = read(f);
  assert.deepStrictEqual([j.apiKeyHelper, j.env, j.permissions, r.written], [undefined, { OTHER: 'x', AWS_REGION: 'eu-west-1' }, { allow: ['Bash(ls)'] }, {}]);
  // re-read first: a key written between the plan and the write is kept
  const p2 = T.planSettings(read(f), T.desiredSettings('apiKey', { keyFile: '/h/a' }), {});
  put(f, Object.assign(read(f), { model: 'opus' }));
  T.writeSettings(f, p2, { replace: [] });
  assert.deepStrictEqual([read(f).model, read(f).apiKeyHelper], ['opus', "cat '/h/a'"]);
  assert(!fs.readdirSync(path.dirname(f)).some((n) => n !== 'settings.json'), 'no temp file left');
  // a value changed between the plan and the write: not applied, and returned as a conflict, with the value there now
  put(f, { env: { AWS_REGION: 'eu-west-1' }, apiKeyHelper: 'my-helper' });
  const p3 = T.planSettings(read(f), T.desiredSettings('bedrock', { region: 'us-west-2' }), {});
  assert.deepStrictEqual(p3.conflicts.map((c) => c.key), ['env.AWS_REGION']);
  put(f, { env: { AWS_REGION: 'ap-south-1', CLAUDE_CODE_USE_BEDROCK: 'mine' }, apiKeyHelper: 'my-helper' });
  r = T.writeSettings(f, p3, { replace: ['env.AWS_REGION'] });
  assert.deepStrictEqual(read(f), { env: { AWS_REGION: 'ap-south-1', CLAUDE_CODE_USE_BEDROCK: 'mine' }, apiKeyHelper: 'my-helper' }, 'nothing written over a changed value');
  assert.deepStrictEqual(r.conflicts, [{ key: 'env.CLAUDE_CODE_USE_BEDROCK', from: 'mine', to: '1' }, { key: 'env.AWS_REGION', from: 'ap-south-1', to: 'us-west-2' }], 'each changed key, to be asked again');
  assert.deepStrictEqual(r.written, {}, 'and not recorded');
  // asked again and replaced: written
  r = T.writeSettings(f, { changes: [], conflicts: r.conflicts, kept: r.written }, { replace: ['env.AWS_REGION', 'env.CLAUDE_CODE_USE_BEDROCK'] });
  assert.deepStrictEqual([read(f).env, r.conflicts], [{ AWS_REGION: 'us-west-2', CLAUDE_CODE_USE_BEDROCK: '1' }, []]);
  // a change whose wanted value is there already: left, not a conflict
  const p4 = T.planSettings({}, { 'env.X': 'y' }, {});
  put(f, { env: { X: 'y' } });
  assert.deepStrictEqual(T.writeSettings(f, p4).conflicts, []);
  // a fresh home: the file and its folder are made
  const h2 = home(), f2 = settingsIn(h2);
  T.writeSettings(f2, T.planSettings({}, T.desiredSettings('bedrock', { region: 'us-east-1' }), {}), { replace: [] });
  assert.deepStrictEqual(read(f2), { env: { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-east-1' } });
}

// ---- an unparsable settings file is never rewritten
{
  const h = home(), f = settingsIn(h);
  for (const bad of ['// x\n{}', '[]']) {
    put(f, bad);
    assert.strictEqual(T.readSettings(f).ok, false);
    assert.throws(() => T.writeSettings(f, T.planSettings({}, T.desiredSettings('apiKey', { keyFile: '/h/a' }), {}), { replace: [] }), /settings/);
    assert.strictEqual(fs.readFileSync(f, 'utf8'), bad, 'bytes unchanged');
  }
}

// ---- maskValue
assert.strictEqual(T.maskValue('env.ANTHROPIC_AUTH_TOKEN', 'sk-abcdef'), 'sk-a…');
assert.strictEqual(T.maskValue('env.MY_SECRET', 'hunter22'), 'hunt…');
assert.strictEqual(T.maskValue('env.ANTHROPIC_API_KEY', 'sk-ant-xyz'), 'sk-a…');
assert.strictEqual(T.maskValue('apiKeyHelper', "cat '/h/k'"), "cat '/h/k'");
assert.strictEqual(T.maskValue('env.AWS_REGION', 'us-west-2'), 'us-west-2');

// ---- syncTerminalValues: values Agentic Works wrote follow the gateway file the same way, its model names among them (a
// key saved from Set Up a Gateway, fitted to its models; 2026-12-03)
{
  const h = home(), f = settingsIn(h);
  const M = 'env.ANTHROPIC_MODEL', S = 'env.ANTHROPIC_DEFAULT_SONNET_MODEL', H = 'env.ANTHROPIC_DEFAULT_HAIKU_MODEL';
  put(f, { env: { ANTHROPIC_MODEL: 'router[1m]', ANTHROPIC_DEFAULT_SONNET_MODEL: 'mine', OTHER: 'x' } });
  const r = T.syncTerminalValues(f, { [M]: 'anthropic/gpt-luna[1m]', [S]: 'anthropic/gpt-luna', [H]: 'anthropic/gpt-luna' }, { [M]: 'router[1m]', [S]: 'sonnet', apiKeyHelper: "cat '/h/k'" });
  assert.deepStrictEqual([r.changed, read(f).env, r.written], [true, { ANTHROPIC_MODEL: 'anthropic/gpt-luna[1m]', ANTHROPIC_DEFAULT_SONNET_MODEL: 'mine', OTHER: 'x' }, { [M]: 'anthropic/gpt-luna[1m]', apiKeyHelper: "cat '/h/k'" }],
    "Agentic Works' value follows; the user's own is left, and leaves the record; one never written is never added");
  assert.deepStrictEqual(T.syncTerminalValues(f, { [M]: 'anthropic/gpt-luna[1m]' }, r.written).changed, false, 'already there');
}

// ---- syncTerminalBaseUrl
{
  const h = home(), f = settingsIn(h);
  put(f, { env: { ANTHROPIC_BASE_URL: A, OTHER: 'x' }, permissions: { allow: [] } });
  let r = T.syncTerminalBaseUrl(f, B, { [BASE]: A, apiKeyHelper: "cat '/h/k'" });
  assert.deepStrictEqual([r.changed, r.written, read(f)], [true, { [BASE]: B, apiKeyHelper: "cat '/h/k'" }, { env: { ANTHROPIC_BASE_URL: B, OTHER: 'x' }, permissions: { allow: [] } }], 'Agentic Works\' address: changed, the record with it');
  assert(!fs.readdirSync(path.dirname(f)).some((n) => n !== 'settings.json'), 'no temp file left');
  r = T.syncTerminalBaseUrl(f, B, r.written);
  assert.deepStrictEqual([r.changed, r.written[BASE]], [false, B], 'already there: nothing to do');
  // the user's own value since: left alone
  put(f, { env: { ANTHROPIC_BASE_URL: 'https://mine.example.com' } });
  r = T.syncTerminalBaseUrl(f, A, { [BASE]: B });
  assert.deepStrictEqual([r.changed, read(f).env.ANTHROPIC_BASE_URL], [false, 'https://mine.example.com'], 'a user-changed value is left');
  // never added when Agentic Works hadn't written it
  put(f, { env: { OTHER: 'x' } });
  for (const w of [{}, { apiKeyHelper: "cat '/h/k'" }, undefined]) {
    r = T.syncTerminalBaseUrl(f, A, w);
    assert.deepStrictEqual([r.changed, read(f)], [false, { env: { OTHER: 'x' } }], 'never added');
  }
  put(f, { env: { ANTHROPIC_BASE_URL: 'https://mine.example.com' } });
  r = T.syncTerminalBaseUrl(f, A, {});
  assert.deepStrictEqual([r.changed, read(f).env.ANTHROPIC_BASE_URL], [false, 'https://mine.example.com'], 'the user\'s, with no record: left');
  // an unparsable file is left alone
  for (const bad of ['// x\n{ "env": { "ANTHROPIC_BASE_URL": "' + A + '" } }', '[]']) {
    put(f, bad);
    r = T.syncTerminalBaseUrl(f, B, { [BASE]: A });
    assert.deepStrictEqual([r.changed, r.written, fs.readFileSync(f, 'utf8')], [false, { [BASE]: A }, bad], 'unparsable: bytes unchanged');
  }
  // a missing file: nothing written
  const f3 = settingsIn(home());
  r = T.syncTerminalBaseUrl(f3, B, { [BASE]: A });
  assert.deepStrictEqual([r.changed, fs.existsSync(f3)], [false, false]);
}

console.log('terminalClaude.test.js: ok');
