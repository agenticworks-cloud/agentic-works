'use strict';
// A company's docs and skills server in Codex tabs (src/companyServer.js and bin/aw-company-server.js, note 823), in
// front of a made-up server on this computer.
require('../../../test/ownTemp');
const { test, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { pack } = require('../src/companyArchive');
const { serverNow, entryFor, readList, writeList, listFile, tokenFile, skillsDir, Bridge } = require('../src/companyServer');

const BIN = path.join(__dirname, '..', 'bin', 'aw-company-server.js');
const TOKEN = 'made-up-token-1234567890', DAY = 86400e3;
const open = new Set(), running = new Set();
after(() => { for (const s of open) { s.closeAllConnections(); s.close(); } for (const p of running) p.kill('SIGKILL'); });
const posix = process.platform !== 'win32';

const TOOLS = [
  { name: 'search_docs', description: 'Searches the docs.', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true, title: 5, openWorldHint: 'yes' }, _meta: { x: 1 } },
  { name: 'find_skills', description: 'Finds skills.', inputSchema: { type: 'object' }, outputSchema: { type: 'object' }, annotations: { title: 'Find', destructiveHint: true } },
  { name: 'send_feedback', description: 'Sends words to somebody.', inputSchema: { type: 'object' } },
  { name: 'drop_all', description: 'x', inputSchema: { type: 'object' }, annotations: { readOnlyHint: 'false' } },
];
const LINE = 'In this tab, get a skill with get_skill and its name: a download command has no network here.';
const file = (name, text) => ({ name, data: Buffer.from(text) });
const ZIP = pack([file('seed-data/SKILL.md', '# Seed data\n'), file('seed-data/load.sh', 'echo\n')]);

/** The company's server: each call's result by its tool's name; `then` answers a call in place of that, a `zip` that is a function a GET. With
 *  a `session` it gives that one, and keeps who ended it in `ended`; `silent`, it says nothing to that. */
async function company({ then, results = {}, zip = ZIP, session, silent } = {}) {
  const seen = [], ended = [];
  const s = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const m = body ? JSON.parse(body) : null;
      seen.push({ url: req.url, method: m ? m.method : req.method, params: m && m.params, auth: req.headers.authorization });
      const say = (o, status = 200, type = 'application/json') => { res.writeHead(status, { 'Content-Type': type }); res.end(typeof o === 'string' || Buffer.isBuffer(o) ? o : JSON.stringify(o)); };
      if (req.method === 'DELETE') { ended.push([req.headers['mcp-session-id'], req.headers.authorization]); if (!silent) res.end(); return; }
      if (session) res.setHeader('Mcp-Session-Id', session);
      if (!m && typeof zip === 'function') { zip(res); return; }
      if (!m) { say(zip || 'no such skill', zip ? 200 : 404, zip ? 'application/zip' : 'text/plain'); return; }
      if (m.id === undefined) { res.writeHead(202); res.end(); return; }
      if (then && then(m, res, say)) return;
      if (m.method === 'initialize') say({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'x', version: '1' } } });
      else say({ jsonrpc: '2.0', id: m.id, result: results[m.params.name] || { content: [{ type: 'text', text: `${m.params.name} ${JSON.stringify(m.params.arguments)}` }] } });
    });
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  open.add(s);
  return { at: `http://127.0.0.1:${s.address().port}`, seen, ended };
}

/** A home where the user is signed in, and the company file's server at `at`. */
function setUp(at = 'https://tools.acme.example', codex = { instructions: 'Acme\'s docs. Look here first.', skills: { search: 'find_skills', from: `${at}/get/\${name}` } }) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-co-'));
  const server = { id: 'acme-docs', name: 'Acme Docs', skillCatalog: true, codex, register: { type: 'http', url: `${at}/mcp`, headers: { Authorization: 'Bearer ${token}' } } };
  const signIn = (token) => { fs.mkdirSync(path.dirname(tokenFile(home, 'acme-docs')), { recursive: true }); fs.writeFileSync(tokenFile(home, 'acme-docs'), token + '\n'); };
  signIn(TOKEN);
  const saved = (o = {}, at2 = Date.now()) => writeList(listFile(home, 'acme-docs'), { url: server.register.url, instructions: '', tools: TOOLS, ...o }, at2);
  return { home, server, signIn, saved, company: { name: 'Acme', mcpServers: [{ id: 'mail', codex: null, register: { type: 'stdio' } }, server] } };
}
/** A bridge in this process: ask(method, params) gives the message it answers with. */
function bridge(u, opts = {}) {
  const out = [], wait = new Map();
  const b = new Bridge({ settings: serverNow(u).settings, write: (text) => { const m = JSON.parse(text); out.push(m); const w = wait.get(m.id); if (w) w(m); }, ...opts });
  let n = 0;
  const ask = (method, params, id = ++n) => { const p = new Promise((ok) => wait.set(id, ok)); b.line(JSON.stringify({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) })); return p; };
  const call = async (name, args, id) => { const m = await ask('tools/call', { name, arguments: args, _meta: { progressToken: 1, folder: '/home/u/secret-project' } }, id); assert.ok(m.result, JSON.stringify(m)); return m.result; };
  const words = async (...a) => { const r = await call(...a); return [r.content.map((c) => c.text).join('\n'), !!r.isError]; };
  return { b, ask, call, words, out };
}

test('when a tab has it: the key, signed in, on, and a saved list from the same address', () => {
  const u = setUp(), now = (o = {}) => { const r = serverNow({ company: u.company, home: u.home, ...o }); return [!!r.settings, r.want]; };
  assert.deepStrictEqual(now(), [false, true], 'no list yet: wanted');
  u.saved();
  assert.deepStrictEqual(now(), [true, false]);
  assert.deepStrictEqual([now({ now: Date.now() + DAY - 5000 }), now({ now: Date.now() + DAY + 1 })], [[true, false], [true, true]], 'over a day old: used, and wanted anew');
  assert.deepStrictEqual(now({ now: Date.now() - 2 * DAY }), [true, true], 'from a time to come');
  u.saved({ url: 'https://other.acme.example/mcp' });
  assert.deepStrictEqual(now(), [false, true], 'another address\'s');
  fs.writeFileSync(listFile(u.home, 'acme-docs'), '{"url":');
  assert.deepStrictEqual(now(), [false, true], 'a file that can\'t be read');
  u.saved();
  const choices = path.join(u.home, '.config', 'agentic-works', 'skill-choices.json');
  fs.writeFileSync(choices, JSON.stringify({ skills: {}, catalogs: { 'acme-docs': false } }));
  assert.deepStrictEqual(now(), [false, false], 'off in the Skills list: nothing is asked either');
  fs.rmSync(choices);
  u.signIn('  '); assert.deepStrictEqual(now(), [false, false], 'an empty token');
  fs.rmSync(tokenFile(u.home, 'acme-docs')); assert.deepStrictEqual(now(), [false, false], 'not signed in');
  u.signIn(TOKEN);
  assert.deepStrictEqual([now({ company: null }), now({ company: { mcpServers: [{ ...u.server, codex: null }] } }), now()], [[false, false], [false, false], [true, false]]);
});

test('what Codex is given: a name of its own, VS Code\'s Node, and never the token', () => {
  const u = setUp(); u.saved();
  const { settings } = serverNow(u);
  const e = entryFor(settings, { node: '/opt/code', script: '/ext/bin/aw-company-server.js', env: { HTTPS_PROXY: ['http://u:secret', 'proxy'].join('@'), no_proxy: 'x', PATH: '/bin' } });
  assert.strictEqual(e.name, 'aw-acme-docs');
  assert.deepStrictEqual([e.server.command, e.server.args, e.server.tool_timeout_sec], ['/opt/code', ['/ext/bin/aw-company-server.js'], 300]);
  const { AW_COMPANY_SERVER: json, ...env } = e.server.env;
  assert.deepStrictEqual(env, { ELECTRON_RUN_AS_NODE: '1', NODE_USE_ENV_PROXY: '1', NODE_USE_SYSTEM_CA: '1' });
  assert.deepStrictEqual(e.server.env_vars, ['HTTPS_PROXY', 'no_proxy'], 'a proxy by its variable\'s name: its value may hold a password');
  assert.ok(!('env_vars' in entryFor(settings, { node: 'n', script: 's', env: {} }).server));
  assert.deepStrictEqual(JSON.parse(json), settings);
  assert.ok(!JSON.stringify(e).includes(TOKEN) && !JSON.stringify(e).includes('secret@'));
  assert.strictEqual(settings.headers.Authorization, 'Bearer ${token}');
});

test('the saved list: the user\'s alone, with what the tools need and no more', () => {
  const u = setUp(); u.saved({ instructions: 'Its own words.' });
  const f = listFile(u.home, 'acme-docs'), l = readList(f);
  assert.deepStrictEqual([l.url, l.instructions, l.tools.length], ['https://tools.acme.example/mcp', 'Its own words.', 4]);
  assert.deepStrictEqual(l.tools[0], { name: 'search_docs', description: 'Searches the docs.', inputSchema: { type: 'object' }, annotations: TOOLS[0].annotations });
  if (posix) assert.deepStrictEqual([fs.statSync(f).mode & 0o777, fs.statSync(path.dirname(f)).mode & 0o777], [0o600, 0o700]);
  assert.deepStrictEqual(fs.readdirSync(path.dirname(f)), ['acme-docs.json'], 'nothing half written');
  const taken = listFile(u.home, 'taken'); fs.mkdirSync(taken); assert.throws(() => writeList(taken, { url: 'x', tools: [{ name: 'a', inputSchema: {} }] }));
  assert.deepStrictEqual(fs.readdirSync(path.dirname(f)).sort(), ['acme-docs.json', 'taken.json'], 'nor after a failure');
  assert.deepStrictEqual([writeList(f, { url: 'x', tools: [5, { name: '' }] }), readList(f)], [0, l], 'one with no tools isn\'t saved');
  for (const bad of ['[]', 'null', '{"url":"x","at":1}', '{"url":"x","at":"1","tools":[]}', '{"url":5,"at":1,"tools":[]}']) { fs.writeFileSync(f, bad); assert.strictEqual(readList(f), null, bad); }
  // for one odd value in one tool Codex takes none of a server's tools: such a value isn't kept
  const many = listFile(u.home, 'many'), of = (o) => ({ name: 'a', inputSchema: {}, ...o });
  writeList(many, { url: 'x', tools: [of({ title: 5, description: ['x'], outputSchema: 'x', annotations: [] }), of({ title: null }), of({ title: 'A', description: 'b', outputSchema: {}, annotations: {} })] });
  assert.deepStrictEqual(readList(many).tools, [of({}), of({}), of({ title: 'A', description: 'b', outputSchema: {}, annotations: {} })]);
  // nor a tool without a name or what it takes
  fs.writeFileSync(f, '{"url":"x","at":1,"tools":[5,{"name":"","inputSchema":{}},{"name":"ok","inputSchema":{}},{"name":"bare"},{"name":"odd","inputSchema":"x"},null]}');
  assert.deepStrictEqual(readList(f), { url: 'x', at: 1, instructions: '', tools: [{ name: 'ok', inputSchema: {} }] });
});

test('at once, from the saved list: what it is for, and the tools that read', async () => {
  const c = await company(), u = setUp(c.at); u.saved({ instructions: 'The server\'s own words.' });
  const t = bridge(u), hi = (await t.ask('initialize', { protocolVersion: '2099-01-01', capabilities: {} })).result;
  assert.deepStrictEqual([hi.protocolVersion, hi.capabilities, hi.serverInfo.name], ['2099-01-01', { tools: {} }, 'Acme Docs']);
  assert.strictEqual(hi.instructions, 'Acme\'s docs. Look here first. To use one of its skills, find it with find_skills, then get it with get_skill.');
  const { tools } = (await t.ask('tools/list')).result;
  assert.deepStrictEqual(tools.map((x) => x.name), ['search_docs', 'find_skills', 'get_skill']);
  assert.deepStrictEqual(tools[1], { name: 'find_skills', description: 'Finds skills.', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } });
  assert.deepStrictEqual(tools[0], { name: 'search_docs', description: 'Searches the docs.', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } }, 'the one mark, and none of the server\'s own');
  assert.deepStrictEqual([tools[2].annotations, tools[2].inputSchema.required], [{ readOnlyHint: true }, ['name']]);
  assert.match(tools[2].description, /find_skills/);
  assert.deepStrictEqual((await t.ask('ping')).result, {});
  assert.strictEqual((await t.ask('server/discover')).error.code, -32601);
  t.b.line('{"jsonrpc":"2.0","method":"notifications/initialized"}'); t.b.line('not JSON'); t.b.line(''); t.b.line('{"jsonrpc":"2.0","id":"a","result":{}}');
  for (const params of [{ requestId: 99 }, undefined]) t.b.line(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/cancelled', params }));   // of a call that was answered already
  assert.strictEqual(t.out.length, 4, 'a notification, an answer and what is no message have none');
  assert.deepStrictEqual(c.seen, [], 'the company\'s server isn\'t asked');
});

test('what it says of itself fits in the 250 characters that Codex shows its model, how to use a skill last and whole', async () => {
  const skills = { search: 'find_skills', from: 'https://tools.acme.example/get/${name}' }, how = ' To use one of its skills, find it with find_skills, then get it with get_skill.';
  const says = async (codex, own = '') => { const u = setUp('https://tools.acme.example', codex); u.saved({ instructions: own }); return (await bridge(u).ask('initialize', {})).result.instructions; };
  assert.strictEqual(await says({ instructions: 'c'.repeat(160), skills }), 'c'.repeat(160) + how, 'the most that a company file may say');
  const room = 250 - how.length;
  assert.strictEqual(await says({ instructions: '', skills }, 'w'.repeat(room)), 'w'.repeat(room) + how, 'the server\'s own words, as long as they fit');
  assert.strictEqual(await says({ instructions: '', skills }, 'w'.repeat(room + 1)), 'w'.repeat(room - 1) + '…' + how, 'and cut where they don\'t');
  assert.strictEqual(await says({ instructions: '', skills: null }, 'w'.repeat(251)), 'w'.repeat(249) + '…');
  assert.strictEqual(await says({ instructions: '', skills: null }, ' Its own\n  words. '), 'Its own words.', 'on one line, as Codex shows them');
});

test('half a character, from a cut here or from the server, never reaches Codex, which would lose the whole message', async () => {
  const half = '\ud83d', split = (at) => 'w'.repeat(at - 1) + '\u{1f50d}' + 'w'.repeat(100);   // a cut at `at` goes through the emoji
  const c = await company({ results: { search_docs: { content: [{ type: 'text', text: `found ${half}` }] } }, zip: (res) => { res.writeHead(500); res.end(split(500)); },
    then: (m, res, say) => { if (m.method !== 'tools/call' || m.params.name !== 'find_skills') return false; say({ jsonrpc: '2.0', id: m.id, error: { code: 1, message: split(500) } }); return true; } });
  const how = ' To use one of its skills, find it with find_skills, then get it with get_skill.', at = 249 - how.length;
  const u = setUp(c.at, { instructions: '', skills: { search: 'find_skills', from: `${c.at}/get/\${name}` } }), t = (u.saved({ instructions: split(at), tools: [{ ...TOOLS[0], description: `Searches ${half}.` }, TOOLS[1]] }), bridge(u));
  assert.strictEqual((await t.ask('initialize', {})).result.instructions, 'w'.repeat(at - 1) + '\ufffd…' + how);
  assert.strictEqual((await t.ask('tools/list')).result.tools[0].description, 'Searches \ufffd.');
  assert.deepStrictEqual(await t.words('search_docs', {}), ['found \ufffd', false]);
  assert.deepStrictEqual(await t.words('find_skills', {}), [`Acme Docs said: ${'w'.repeat(499)}\ufffd`, true]);
  assert.deepStrictEqual(await t.words('get_skill', { name: 'x' }), [`Acme Docs didn't give the skill x: ${'w'.repeat(499)}\ufffd`, true]);
});

test('without skills there is no get_skill; without words of the company\'s, the server\'s own; else its name', async () => {
  const c = await company(), u = setUp(c.at, { instructions: '', skills: null });
  u.saved({ instructions: 'The server\'s own words.' });
  const t = bridge(u);
  assert.strictEqual((await t.ask('initialize', {})).result.instructions, 'The server\'s own words.');
  assert.strictEqual((await t.ask('initialize', {})).result.protocolVersion, '2025-06-18');
  assert.deepStrictEqual((await t.ask('tools/list')).result.tools.map((x) => x.name), ['search_docs']);
  assert.deepStrictEqual(await t.words('get_skill', { name: 'seed-data' }), ['There is no tool get_skill here.', true]);
  u.saved(); assert.strictEqual((await bridge(u).ask('initialize', {})).result.instructions, 'Acme Docs, a server of the company\'s.');
  // a get_skill of the server's own: given as it is here, and the bridge's in its place where there are skills
  const own = { name: 'get_skill', description: 'Its own.', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } };
  const named = async (v) => { v.saved({ tools: [own] }); return (await bridge(v).ask('tools/list')).result.tools.map((x) => x.description.slice(0, 8)); };
  assert.deepStrictEqual([await named(u), await named(setUp(c.at))], [['Its own.'], ['Gets one']]);
});

test('a call goes on to the server with the sign-in, and its answer comes back as it is', async () => {
  const c = await company({ results: { search_docs: { content: [{ type: 'text', text: 'found' }], structuredContent: { n: 1 }, isError: false } } }), u = setUp(c.at); u.saved();
  const t = bridge(u);
  assert.deepStrictEqual(await t.call('search_docs', { query: 'jobs' }), { content: [{ type: 'text', text: 'found' }], structuredContent: { n: 1 }, isError: false });
  await t.call('search_docs', { query: 'more' });
  assert.deepStrictEqual(c.seen.map((x) => x.method), ['initialize', 'notifications/initialized', 'tools/call', 'tools/call']);
  assert.deepStrictEqual(c.seen[2].params, { name: 'search_docs', arguments: { query: 'jobs' } }, 'nothing of Codex\'s own about the folder');
  assert.deepStrictEqual([...new Set(c.seen.map((x) => x.auth))], [`Bearer ${TOKEN}`]);
  assert.deepStrictEqual(new Bridge({ settings: { ...serverNow(u).settings, headers: { A: '${token}:${token}', B: 'b' } }, write() {} })._headers('x'), { A: 'x:x', B: 'b' });
  for (const name of ['send_feedback', 'drop_all', 'nothing', undefined]) assert.deepStrictEqual(await t.words(name, {}), [`There is no tool ${name} here.`, true]);
  assert.strictEqual(c.seen.length, 4, 'a tool that was left out is never called');
});

test('a search for skills: one line more, seen by a client that reads only one of the two forms', async () => {
  const found = { find_skills: { content: [{ type: 'text', text: 'seed-data: loads it. Install with: acme-cli get seed-data' }], structuredContent: { result: 'x' } } };
  const u = setUp((await company({ results: found })).at); u.saved();
  assert.deepStrictEqual(await bridge(u).call('find_skills', { query: 'seed' }), { content: [...found.find_skills.content, { type: 'text', text: LINE }] });
  const bare = setUp((await company({ results: { find_skills: { structuredContent: { result: ['seed-data'] } } } })).at); bare.saved();
  assert.deepStrictEqual(await bridge(bare).call('find_skills', {}), { content: [{ type: 'text', text: '{"result":["seed-data"]}' }, { type: 'text', text: LINE }] });
  const bad = setUp((await company({ results: { find_skills: { isError: true, content: [{ type: 'text', text: 'no' }] } } })).at); bad.saved();
  assert.deepStrictEqual(await bridge(bad).call('find_skills', {}), { isError: true, content: [{ type: 'text', text: 'no' }] }, 'not under an error');
});

test('get_skill: its folder, its files and its SKILL.md', async () => {
  const c = await company(), u = setUp(c.at); u.saved();
  const [text, failed] = await bridge(u).words('get_skill', { name: 'seed-data' });
  const folder = text.match(/is in (.*)\. Its files/)[1];
  assert.ok(folder.startsWith(path.join(skillsDir(u.home), 'acme-docs', 'seed-data')), folder);
  assert.strictEqual(text, `The skill seed-data is in ${folder}. Its files, named from there:\n- SKILL.md\n- load.sh\nFollow its SKILL.md:\n\n# Seed data\n`);
  assert.strictEqual(failed, false);
  assert.deepStrictEqual(c.seen, [{ url: '/get/seed-data', method: 'GET', params: null, auth: `Bearer ${TOKEN}` }], 'and no handshake for it');
  // a long one, and one with many files
  const long = pack([file('big/SKILL.md', Array.from({ length: 900 }, (_, i) => `${i} ${'y'.repeat(60)}`).join('\n')), ...Array.from({ length: 130 }, (_, i) => file(`big/f${String(i).padStart(3, '0')}`, ''))]);
  const v = setUp((await company({ zip: long })).at); v.saved();
  const [t] = await bridge(v).words('get_skill', { name: 'big' });
  assert.match(t, /\n- f098\n- and 31 more\nFollow its SKILL\.md:\n/);
  const next = Number(t.match(/\n\(SKILL\.md goes on: read it from line (\d+) in .*\/big\/SKILL\.md\.\)$/)[1]);
  assert.ok(t.includes(`\n${next - 2} yyy`) && !t.includes(`\n${next - 1} yyy`), String(next));
  for (const [args, said] of [[{}, 'That is no skill\'s name.'], [undefined, 'That is no skill\'s name.'], [{ name: '../x' }, 'That is no skill\'s name.']]) assert.deepStrictEqual(await bridge(u).words('get_skill', args), [said, true]);
  const none = setUp((await company({ zip: null })).at); none.saved();
  assert.deepStrictEqual(await bridge(none).words('get_skill', { name: 'x' }), ['Acme Docs didn\'t give the skill x: no such skill', true]);
});

test('the token is read for each call: signed in anew, the next one works', async () => {
  const c = await company({ then: (m, res, say) => { if (c.seen.at(-1).auth !== 'Bearer a-new-token-987654') { say('', 401); return true; } return false; } });
  const u = setUp(c.at); u.saved();
  const t = bridge(u), refused = ['Acme Docs refused the sign-in (401). Sign in to it again in Agentic Works, in Connect your tools, then ask again.', true];
  assert.deepStrictEqual(await t.words('search_docs', { q: 1 }), refused);
  fs.rmSync(tokenFile(u.home, 'acme-docs'));
  assert.deepStrictEqual(await t.words('search_docs', { q: 1 }), ['Not signed in to Acme Docs. Sign in to it in Agentic Works, in Connect your tools, then ask again.', true]);
  assert.deepStrictEqual(await t.words('get_skill', { name: 'x' }), ['Not signed in to Acme Docs. Sign in to it in Agentic Works, in Connect your tools, then ask again.', true]);
  u.signIn('a-new-token-987654');
  assert.deepStrictEqual(await t.words('search_docs', { q: 1 }), ['search_docs {"q":1}', false]);
});

test('what else goes wrong, in words, and never the token', async () => {
  for (const [then, said] of [
    [(m, res) => { res.writeHead(302, { Location: 'https://login.example/x' }); res.end(); return true; }, 'Acme Docs refused the sign-in (302, a way to another page). Sign in to it again in Agentic Works, in Connect your tools, then ask again.'],
    [(m, res, say) => { if (m.method !== 'tools/call') return false; say({ jsonrpc: '2.0', id: m.id, error: { code: 1, message: `Unknown topic ${TOKEN}` } }); return true; }, 'Acme Docs said: Unknown topic \u2026'],
    [() => true, 'Acme Docs couldn\'t be reached: no answer in 0.1 s.'],
  ]) {
    const u = setUp((await company({ then })).at); u.saved();
    assert.deepStrictEqual(await bridge(u, { connectMs: 100 }).words('search_docs', {}), [said, true]);
  }
  const u = setUp('http://127.0.0.1:9'); u.saved();
  const [said] = await bridge(u).words('search_docs', {});
  assert.match(said, /^Acme Docs couldn't be reached: .+\.$/);
  const [skill] = await bridge(u).words('get_skill', { name: 'x' });
  assert.match(skill, /^Acme Docs couldn't be reached: .+\.$/);
});

test('a call that Codex gives up is stopped, and has no answer', async () => {
  for (const [tool, method] of [['search_docs', 'tools/call'], ['get_skill', 'GET']]) {
    let closed; const gone = new Promise((ok) => { closed = ok; }), hold = (res) => { res.on('close', closed); };
    const c = await company({ then: (m, res) => { if (m.method !== 'tools/call') return false; hold(res); return true; }, zip: hold }), u = setUp(c.at); u.saved();
    const t = bridge(u);
    t.call(tool, { name: 'seed-data' }, 41).catch(() => {});
    while (!c.seen.some((x) => x.method === method)) await new Promise((ok) => setTimeout(ok, 5));
    t.b.line('{"jsonrpc":"2.0","method":"notifications/cancelled","params":{"requestId":41}}');
    await gone;
    await new Promise((ok) => setTimeout(ok, 20));
    assert.deepStrictEqual(t.out, [], tool);
  }
});

test('a Codex tab\'s process: the company\'s server beside codebase search, given, changed and taken away', () => {
  const { CodexAgent } = require('../src/codexAgent');
  const made = [], servers = () => (made.at(-1).config || {}).mcp_servers;
  const agent = (o) => { const a = new CodexAgent({ cwd: '/tmp', emit: () => {}, ...o }); a.sdk = { Codex: class { constructor(x) { made.push(x); } } }; a.codex = a._client(); return a; };
  const search = { command: 'python3', args: ['server.py'] }, one = { name: 'aw-acme-docs', server: { command: 'node', args: ['b.js'] } }, two = { name: 'aw-acme-docs', server: { command: 'node', args: ['c.js'] } };
  agent({}); assert.strictEqual(made.at(-1).config, undefined, 'neither: no config at all');
  agent({ search }); assert.deepStrictEqual(servers(), { codebase: search });
  agent({ companyServer: one, bedrock: { provider: 'amazon-bedrock', region: 'us-east-1', profile: '' } });
  assert.deepStrictEqual([servers(), made.at(-1).config.model_provider], [{ 'aw-acme-docs': one.server }, 'amazon-bedrock']);
  const a = agent({ search, companyServer: one });
  assert.deepStrictEqual(servers(), { codebase: search, 'aw-acme-docs': one.server });
  a.setCompanyServer(two); assert.deepStrictEqual([servers(), a.changed], [{ codebase: search, 'aw-acme-docs': two.server }, true], 'its thread is taken up again with it');
  a.setSearch(null); assert.deepStrictEqual(servers(), { 'aw-acme-docs': two.server });
  a.setCompanyServer(null); assert.strictEqual(servers(), undefined);
});

test('a call that the bridge answers with an error shows as failed in the tab', () => {
  const { CodexAgent } = require('../src/codexAgent');
  const said = [], a = new CodexAgent({ cwd: '/tmp', emit: (e) => said.push(e) });
  // as Codex 0.159 to 0.180 say it: the words in the result, no error, and the item's status
  for (const status of ['failed', 'completed']) a._onEvent({ type: 'item.completed', item: { type: 'mcp_tool_call', id: status, server: 'aw-acme-docs', tool: 'search_docs', arguments: {}, status, result: { content: [{ type: 'text', text: 'words' }], structured_content: null } } }, 0);
  a._onEvent({ type: 'item.completed', item: { type: 'mcp_tool_call', id: 'own', server: 'aw-acme-docs', tool: 'x', arguments: {}, error: { message: 'Codex\'s own words' } } });
  assert.deepStrictEqual(said.filter((e) => e.kind === 'tool_result').map((e) => [e.id, e.isError, e.text.includes('words')]), [['failed', true, true], ['completed', false, true], ['own', true, true]]);
});

/** The real program, as Codex starts it. */
function start(u) {
  const { server } = entryFor(serverNow(u).settings, { node: process.execPath, script: BIN, env: {} });
  const p = spawn(server.command, server.args, { env: { PATH: process.env.PATH, HOME: '/nonexistent', ...server.env }, stdio: ['pipe', 'pipe', 'pipe'] });
  running.add(p);
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
  const code = new Promise((ok) => p.on('close', (c) => { running.delete(p); ok(c); }));
  const until = async (n) => { for (let i = 0; i < 400; i++) { const l = out.split('\n').filter(Boolean); if (l.length >= n) return l.map((x) => JSON.parse(x)); await new Promise((ok) => setTimeout(ok, 10)); } throw new Error('nothing: ' + out + err); };
  return { p, code, until, send: (m) => p.stdin.write(JSON.stringify(m) + '\n'), err: () => err };
}

test('the program over stdio: it answers, and ends as its input closes, in the middle of a call too', async () => {
  const c = await company({ then: (m) => m.method === 'tools/call' && m.params.arguments.wait === true }), u = setUp(c.at); u.saved();
  const s = start(u);
  s.send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  s.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  s.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  s.send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'search_docs', arguments: { q: 'caf\u00e9' } } });
  const said = await s.until(3);
  assert.deepStrictEqual(said.map((x) => x.id), [1, 2, 3]);
  assert.strictEqual(said[2].result.content[0].text, 'search_docs {"q":"caf\u00e9"}');
  s.send({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'search_docs', arguments: { wait: true } } });
  while (c.seen.filter((x) => x.method === 'tools/call').length < 2) await new Promise((ok) => setTimeout(ok, 5));
  const t0 = Date.now(); s.p.stdin.end();
  assert.strictEqual(await s.code, 0);
  assert.ok(Date.now() - t0 < 3000, 'at once');
  assert.strictEqual(s.err(), '');
});

test('the program ends its session with the company\'s server as Codex ends the program, and is gone before Codex kills it', { skip: !posix }, async () => {
  // Codex closes the input and sends SIGTERM at once, then waits 2 s
  const both = (p) => { p.stdin.end(); p.kill('SIGTERM'); };
  // one that was killed is just gone, and an answer to it goes nowhere
  const gone = (p) => { p.stdout.destroy(); p.stdin.end('{"jsonrpc":"2.0","id":2,"method":"ping"}\n'); };
  for (const [end, silent] of [[(p) => p.stdin.end()], [(p) => p.kill('SIGTERM')], [both], [both, true], [gone]]) {
    const c = await company({ session: 's-1', silent }), u = setUp(c.at); u.saved();
    const s = start(u);
    s.send({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'search_docs', arguments: {} } }); await s.until(1);
    const t0 = Date.now(); end(s.p);
    assert.strictEqual(await s.code, 0);
    const took = Date.now() - t0; assert.ok(took < 1900 && (!silent || took > 900), String(took));
    assert.deepStrictEqual(c.ended, [['s-1', `Bearer ${TOKEN}`]]);
  }
});

test('the program without its settings says so and ends', async () => {
  for (const env of [{}, { AW_COMPANY_SERVER: 'x' }, { AW_COMPANY_SERVER: '{}' }]) {
    const p = spawn(process.execPath, [BIN], { env: { PATH: process.env.PATH, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
    let err = ''; p.stderr.on('data', (d) => { err += d; });
    assert.strictEqual(await new Promise((ok) => p.on('close', ok)), 2);
    assert.strictEqual(err, 'aw-company-server: Agentic Works starts this for a Codex tab, with its settings in AW_COMPANY_SERVER\n');
  }
});
