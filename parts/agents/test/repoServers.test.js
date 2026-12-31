'use strict';
// The MCP servers that a repo names (note 253, "A repo's MCP servers", src/repoServers.js): the two files read, what
// each server runs and why one can't be switched on, its variables put in, its name in a chat and the kept answers.
// No server is started.
// a run that stops before it prints 'REPOSERVERS OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'aw-servers-home-'));
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { isRemote, readServers, filled, nameServers, keptFile, readKept, writeKept } = require('../src/repoServers');
const { keyLine } = require('../src/explorer');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-servers-'));
let repos = 0;
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
/** A repo with these files; an object is written as JSON. */
function repo(claude, cursor) {
  const at = path.join(dir, `r${++repos}`, 'widgets');
  fs.mkdirSync(at, { recursive: true });
  [[claude, '.mcp.json'], [cursor, '.cursor/mcp.json']].forEach(([what, name]) => {
    if (what !== undefined) put(path.join(at, name), typeof what === 'string' ? what : JSON.stringify(what, null, 2));
  });
  return { path: at, real: at };
}
const servers = (mcpServers) => ({ mcpServers });
const read = (clone, options = {}) => readServers(clone, { env: {}, ...options });
/** The one server of a definition. */
const one = async (def, { env = {}, cursor = false, name = 'a' } = {}) => {
  const file = servers({ [name]: def });
  const [server, ...more] = await read(cursor ? repo(undefined, file) : repo(file), { env });
  assert.deepStrictEqual(more, []);
  return server;
};
const OPTS = { from: 'claude', env: {}, repo: '/git/widgets', home: '/home/kim' };
const npx = (...args) => ({ command: 'npx', args });

(async () => {
  // ---- the two files

  {
    const clone = repo(servers({ browser: npx('acme-browser', '--port', '1'), jira: { type: 'http',
      url: 'https://mcp.acme.example/x' } }),
      servers({ profiler: npx('acme-profiler'), jira: npx('other') }));
    const all = await read(clone);
    assert.deepStrictEqual(all.map((s) => [s.name, s.from, s.shows, s.why]), [
      ['browser', 'claude', 'npx acme-browser --port 1', ''],
      ['jira', 'claude', 'http https://mcp.acme.example/x', ''],
      ['profiler', 'cursor', 'npx acme-profiler', '']]);
    assert.deepStrictEqual(all.map((s) => [s.file, s.line]), [
      [path.join(clone.path, '.mcp.json'), 3], [path.join(clone.path, '.mcp.json'), 11], [path.join(clone.path,
        '.cursor', 'mcp.json'), 3]]);
    assert.deepStrictEqual(all[0].def, npx('acme-browser', '--port', '1'));
    assert.deepStrictEqual(Object.keys(all[0]), ['name', 'from', 'def', 'sum', 'shows', 'needs', 'missing', 'why',
      'file', 'line']);
  }
  // both gone, one gone, one that is a folder
  assert.deepStrictEqual(await read(repo()), []);
  assert.deepStrictEqual((await read(repo(undefined, servers({ a: npx() })))).map((s) => s.from), ['cursor']);
  {
    const clone = repo(undefined, servers({ a: npx() })), logged = [];
    fs.mkdirSync(path.join(clone.path, '.mcp.json'));
    assert.deepStrictEqual((await read(clone, { log: (l) => logged.push(l) })).map((s) => s.name), ['a']);
    assert.deepStrictEqual(logged, [`${clone.path}: .mcp.json: not a file`]);
  }
  // a link out of the repo, and a file that is too large
  {
    const outside = path.join(dir, 'outside.json');
    put(outside, JSON.stringify(servers({ a: npx() })));
    const clone = repo(), logged = [], cache = new Map(), log = (l) => logged.push(l);
    fs.symlinkSync(outside, path.join(clone.path, '.mcp.json'));
    assert.deepStrictEqual(await read(clone, { cache, log }), []);
    assert.deepStrictEqual(await read(clone, { cache, log }), []);
    assert.deepStrictEqual(logged, [`${clone.path}: .mcp.json: a link in it leads out of the repository`]);
    const large = repo(JSON.stringify({ mcpServers: { a: npx() }, more: 'x'.repeat(1000001) }));
    assert.deepStrictEqual(await read(large), []);
  }
  // what isn't JSON, or has no object of servers: one line at most, and never a word of the file
  for (const [text, lines] of [['{ "made-up-secret', 1], ['made-up-secret', 1], ['{"mcpServers": "made-up-secret"}', 1],
    ['{"mcpServers": []}', 1], ['{"mcpServers": null}', 1], ['{"mcpServers": {}}', 0], ['{"other": 1}', 0], ['null',
      0], ['[]', 0]]) {
    const clone = repo(text), logged = [], cache = new Map(), log = (l) => logged.push(l);
    assert.deepStrictEqual(await read(clone, { cache, log }), [], text);
    assert.deepStrictEqual(await read(clone, { cache, log }), [], text);
    assert.strictEqual(logged.length, lines, text);
    for (const l of logged) assert.ok(l.startsWith(`${clone.path}: .mcp.json: `) && !l.includes('made-up'), l);
    // written anew and still so: not a line again
    put(path.join(clone.path, '.mcp.json'), text + '  ');
    await read(clone, { cache, log });
    assert.strictEqual(logged.length, lines, text);
  }

  // ---- the cache, by size and time

  {
    const clone = repo(servers({ a: npx('one') })), file = path.join(clone.path, '.mcp.json'), cache = new Map();
    let reads = 0, fails = false;
    const io = { ...fs.promises,
      readFile: (...a) => { reads++; return fails ? Promise.reject(Object.assign(new Error('x'), { code: 'EIO' }))
    : fs.promises.readFile(...a); } };
    const at = new Date(2026, 0, 1);
    fs.utimesSync(file, at, at);
    const [first] = await read(clone, { cache, io });
    const [again] = await read(clone, { cache, io });
    assert.ok(again === first && reads === 1);
    // another size at the same time, then another time at the same size
    put(file, JSON.stringify(servers({ a: npx('three') })));
    fs.utimesSync(file, at, at);
    assert.strictEqual((await read(clone, { cache, io }))[0].shows, 'npx three');
    put(file, JSON.stringify(servers({ a: npx('seven') })));
    const [seven] = await read(clone, { cache, io });
    assert.strictEqual(seven.shows, 'npx seven');
    // one that can't be read just now stays as it was known, and is read again later
    put(file, JSON.stringify(servers({ a: npx('eleven') })));
    fails = true;
    assert.ok((await read(clone, { cache, io }))[0] === seven);
    assert.deepStrictEqual(await read(clone, { io }), []);
    fails = false;
    assert.strictEqual((await read(clone, { cache, io }))[0].shows, 'npx eleven');
    fs.utimesSync(file, at, at);
    await read(clone, { cache, io });
    fs.rmSync(file);
    assert.deepStrictEqual(await read(clone, { cache, io }), []);
    // one that was gone is read again, also with the size and the time that it had
    put(file, JSON.stringify(servers({ a: npx('twelve') })));
    fs.utimesSync(file, at, at);
    assert.strictEqual((await read(clone, { cache, io }))[0].shows, 'npx twelve');
  }
  // without an environment given, the program's own counts
  {
    process.env.AW_ACME_SET = 'x';
    const [server] = await readServers(repo(servers({ a: npx('${AW_ACME_SET}', '${AW_ACME_UNSET}') })));
    assert.deepStrictEqual(server.missing, ['AW_ACME_UNSET']);
  }

  // ---- the sum

  {
    const def = { command: 'npx', args: ['a', 'b'], env: { K: '1', L: '2' } };
    const sum = (await one(def)).sum;
    assert.match(sum, /^[0-9a-f]{64}$/);
    assert.strictEqual((await one({ env: { L: '2', K: '1' }, args: ['a', 'b'], command: 'npx' })).sum, sum);
    for (const other of [{ ...def, command: 'node' }, { ...def, args: ['b', 'a'] }, { ...def, env: { K: '1', L: '3' } },
      { ...def, env: { K: '1', M: '2' } }, { ...def, more: true }]) assert.notStrictEqual((await one(other)).sum, sum,
        JSON.stringify(other));
    // the order of keys says nothing, also of an object in a list
    assert.strictEqual((await one({ ...def, more: [{ a: 1, b: 2 }] })).sum,
      (await one({ ...def, more: [{ b: 2, a: 1 }] })).sum);
    const web = { url: 'https://mcp.acme.example/x', headers: { A: 'b' } }, webSum = (await one(web)).sum;
    for (const other of [{ ...web, url: web.url + 'y' }, { ...web, headers: { B: 'b' } }, { ...web,
      headers: { A: 'c' } }]) {
      assert.notStrictEqual((await one(other)).sum, webSum);
    }
  }

  // ---- what it shows and needs, and no secret in it

  {
    const def = { command: 'npx', args: ['${B}', '${A:-x}', '${B}', '${C:-}', '${D}', '${D:-x}',
      '${CLAUDE_PROJECT_DIR:-.}', '${CLAUDE_PROJECT_DIR}', '${E}'],
      env: { KEY: 'made-up-secret' } };
    const server = await one(def, { env: { E: '' } });
    assert.deepStrictEqual([server.needs, server.missing], [['B', 'A', 'C', 'D', 'E'], ['B', 'D']]);
    assert.strictEqual(server.why, 'B and D aren\'t set.');
    assert.ok(!JSON.stringify([server.shows, server.needs, server.missing, server.why]).includes('made-up-secret'));
    const web = await one({ type: 'http', url: 'https://mcp.acme.example/x',
      headers: { Authorization: 'Bearer made-up-secret' } });
    assert.ok(!JSON.stringify([web.shows, web.needs, web.missing, web.why]).includes('made-up-secret'));
    assert.strictEqual(web.why, '');
  }
  // only what its kind of server is started with counts
  assert.deepStrictEqual((await one({ command: 'npx', url: 'https://mcp.acme.example/${U}',
    headers: { A: '${H}' } })).needs, []);
  assert.deepStrictEqual((await one({ type: 'http', url: 'https://mcp.acme.example/x', command: '${C}',
    args: ['${A}'], env: { K: '${E}' } })).needs, []);
  // on one line, and 500 signs at most
  assert.strictEqual((await one(npx('a\n\tb\u0007c'))).shows, 'npx a b c');
  assert.strictEqual((await one(npx('a\n'))).shows, 'npx a');
  assert.strictEqual((await one(npx('x'.repeat(496)))).shows, 'npx ' + 'x'.repeat(496));
  assert.strictEqual((await one(npx('x'.repeat(497)))).shows, 'npx ' + 'x'.repeat(495) + '…');
  assert.strictEqual((await one({ command: 'npx', args: [1, true] })).shows, 'npx 1 true');

  // ---- why one can't be switched on

  const NEITHER = 'It names neither a command nor an address.';
  const why = async (def, options) => (await one(def, options)).why;
  for (const def of ['npx', 7, null, ['npx'], {}, { command: '' }, { command: 5 }, { url: '' },
    { url: 'ftp://acme.example' },
    { url: 'acme.example/http://' }, { command: { toString: 1 } }, { type: 'stdio', url: 'https://mcp.acme.example/x' },
    { type: 'http', command: 'npx' }, { command: '', args: 'x', type: 'sse' }]) {
    const server = await one(def);
    assert.deepStrictEqual([server.why, server.needs, server.missing], [NEITHER, [], []], JSON.stringify(def));
    assert.match(server.sum, /^[0-9a-f]{64}$/);
  }
  assert.strictEqual(await why({ url: 'http://mcp.acme.example/x' }), '');
  for (const [field, value] of [['args', 'x'], ['args', null], ['args', {}], ['args', [{}]], ['args', [null]], ['env',
    ['x']],
    ['env', 'x'], ['env', null], ['env', { K: { toString: 1 } }], ['headers', []], ['headers', { A: [] }]]) {
    const server = await one({ command: 'npx', [field]: value });
    assert.deepStrictEqual([server.why, server.shows], [`Its ${field} can't be read.`, ''], JSON.stringify(value));
  }
  // a url that isn't a string beside a command doesn't make it throw, nor does a type
  assert.strictEqual(await why({ command: 'npx', url: { toString: 1 } }), '');
  assert.strictEqual(await why({ url: 'https://mcp.acme.example/x', command: { toString: 1 } }), '');
  for (const [def, want] of [[{ type: 'sse', url: 'https://mcp.acme.example/x' }, 'SSE'], [{ type: 'ws',
    command: 'npx' }, 'ws'],
    [{ type: { toString: 1 }, command: 'npx' }, 'another protocol']]) {
    assert.strictEqual(await why(def), `It speaks ${want}, which isn't supported here.`);
  }
  for (const def of [{ type: 'stdio', command: 'npx' }, { type: 'http', url: 'https://mcp.acme.example/x' },
    { type: 'streamable-http', url: 'https://mcp.acme.example/x' }]) assert.strictEqual(await why(def), '');
  assert.strictEqual(await why({ command: 'npx', headersHelper: 'x', args: ['${command:x}', '${A}'] }),
    'It has a headersHelper, which isn\'t supported here.');
  assert.strictEqual(await why({ command: 'npx', envFile: '.env' }, { cursor: true }),
    'It has an envFile, which isn\'t supported here.');
  assert.strictEqual(await why({ command: 'npx', envFile: '.env' }), '');
  assert.strictEqual(await why(npx('${A}', '${command:x}')), 'It uses ${command:x}, which only Cursor knows.');
  assert.strictEqual(await why(npx('${A}')), 'A isn\'t set.');
  assert.strictEqual(await why(npx('${KEY}', '${TOKEN}')), 'KEY and TOKEN aren\'t set.');
  assert.strictEqual(await why(npx('${A}', '${B}', '${C}')), 'A, B and C aren\'t set.');
  // one bad server doesn't cost the others; a name of JavaScript's own is a name
  {
    const deep = '['.repeat(100000) + ']'.repeat(100000);
    const clone = repo('{"mcpServers": {"deep": ' + deep + ', "__proto__": {"command": "npx", '
      + '"env": {"__proto__": "v"}}, "b": {"command": {"toString": 1}}}}');
    const all = await read(clone);
    assert.deepStrictEqual(all.map((s) => [s.name, s.why]), [['__proto__', ''], ['b', NEITHER]]);
    assert.deepStrictEqual(Object.entries(filled(all[0].def, OPTS).def.env), [['__proto__', 'v']]);
    const withProto = (v) => `{"mcpServers": {"a": {"command": "npx", "env": {"__proto__": "${v}"}}}}`;
    const sumOf = async (v) => (await read(repo(withProto(v))))[0].sum;
    assert.notStrictEqual(await sumOf('v'), await sumOf('w'));
    // two that can't be gone through are said once
    const logged = [];
    await read(repo(`{"mcpServers": {"a": ${deep}, "b": ${deep}}}`), { log: (l) => logged.push(l) });
    assert.deepStrictEqual(logged.map((l) => l.split(': .mcp.json: ')[1]), ['a server in it can\'t be read']);
  }
  // a name that can't go into a program's arguments: the row is there, and this comes before all else
  for (const name of ['x'.repeat(101), 'a\u0007b']) {
    const server = await one('npx', { name });
    assert.deepStrictEqual([server.name, server.why, server.shows], [name, 'Its name can\'t be used here.', '']);
  }
  assert.strictEqual(await why(npx(), { name: 'x'.repeat(100) }), '');

  // ---- the variables put in

  {
    const def = { command: '${A}', args: ['${A:-b}', '${B:-b}', 1], env: { K: '${A}-${B:-c}' } };
    assert.deepStrictEqual(filled(def, { ...OPTS, env: { A: 'made-up-value' } }), {
      def: { command: 'made-up-value', args: ['made-up-value', 'b', '1'], env: { K: 'made-up-value-c' } },
      secrets: ['made-up-value', 'made-up-value-c'] });
    assert.deepStrictEqual(filled({ url: 'https://${A}.acme.example/x', headers: { H: 'Bearer ${T}', E: '' } },
      { ...OPTS, env: { A: 'mcp', T: 'made-up-token' } }),
      { def: { url: 'https://mcp.acme.example/x', headers: { H: 'Bearer made-up-token', E: '' } }, secrets: ['mcp',
        'made-up-token', 'Bearer made-up-token'] });
    assert.deepStrictEqual(filled({ command: 'npx' }, OPTS), { def: { command: 'npx', args: [], env: {} },
      secrets: [] });
    assert.deepStrictEqual(filled({ url: 'https://mcp.acme.example/x' }, OPTS).def,
      { url: 'https://mcp.acme.example/x', headers: {} });
  }
  const args = (list, options) => filled(npx(...list), { ...OPTS, ...options }).def.args;
  assert.deepStrictEqual(args(['${A:-x:-y}', '${A:-}', '${X%%y}', '${1:-x}', '${A:?no}', '${A:=x}', '${A:0:3}', '${}',
    '$A', '${#a[@]}']),
    ['x:-y', '', '${X%%y}', '${1:-x}', '${A:?no}', '${A:=x}', '${A:0:3}', '${}', '$A', '${#a[@]}']);
  // a shell's ${A: -1} stays too; a fallback may have two lines; one that is given as undefined isn't set
  assert.deepStrictEqual(args(['${A: -1}', '${B:-x\ny}', '${C:-z}'], { env: { C: undefined } }), ['${A: -1}', 'x\ny', 'z']);
  // one pass, a variable that is set and empty counts, and no name of JavaScript's own is set
  assert.deepStrictEqual(args(['${A}', '${E:-x}'], { env: { A: '${B}', B: 'no', E: '' } }), ['${B}', '']);
  assert.deepStrictEqual(filled(npx('${constructor}'), OPTS), { why: 'constructor isn\'t set.' });
  assert.deepStrictEqual(args(['${CLAUDE_PROJECT_DIR}', '${CLAUDE_PROJECT_DIR:-.}'],
    { env: { CLAUDE_PROJECT_DIR: '/other' } }),
    ['/git/widgets', '/git/widgets']);
  assert.deepStrictEqual(filled(npx('${CLAUDE_PROJECT_DIR}', '${workspaceFolder}', '${userHome}'), { ...OPTS,
    from: 'cursor' }).secrets, []);
  assert.deepStrictEqual(args(['${env:A}', '${workspaceFolder}', '${userHome}', '${env:CLAUDE_PROJECT_DIR}'],
    { from: 'cursor', env: { A: 'made-up' } }),
    ['made-up', '/git/widgets', '/home/kim', '/git/widgets']);
  assert.deepStrictEqual(filled(npx('${env:A}'), { ...OPTS, from: 'cursor' }), { why: 'A isn\'t set.' });
  for (const [form, from] of [['${env:A}', 'claude'], ['${command:x}', 'claude'], ['${input:token}', 'cursor'],
    ['${env:A:-x}', 'cursor'],
    ['${workspaceFolderBasename}', 'cursor'], ['${pathSeparator}', 'cursor'], ['${/}', 'cursor']]) {
    assert.deepStrictEqual(filled(npx(form), { ...OPTS, from, env: { A: 'x' } }),
      { why: `It uses ${form}, which only Cursor knows.` }, form);
  }
  // in .mcp.json Cursor's own names are variables like any other
  assert.deepStrictEqual(filled(npx('${workspaceFolder}', '${userHome}'), OPTS),
    { why: 'workspaceFolder and userHome aren\'t set.' });
  assert.deepStrictEqual(filled(npx('${pathSeparator}', '${workspaceFolderBasename}'), OPTS),
    { why: 'pathSeparator and workspaceFolderBasename aren\'t set.' });
  assert.deepStrictEqual(args(['${/}']), ['${/}']);
  assert.deepStrictEqual(filled(null, OPTS), { why: NEITHER });

  // ---- the names in a chat

  {
    const repos = [{ real: '/a', servers: [{ name: 'jira' }, { name: 'a.b c_D-1é😀' }, { name: 'x y' },
      { name: 'x.y' }, { name: 'x-y-2' }, { name: 'x/y' }] },
      { real: '/b', servers: [{ name: 'jira' }, { name: 'n'.repeat(80) }, { name: 'n'.repeat(90) }] }];
    const named = nameServers(repos, new Map([['/a', 'widgets'], ['/b', 'git/widgets']]));
    const long = 'git-widgets-' + 'n'.repeat(48);
    assert.deepStrictEqual([...named.values()], ['widgets-jira', 'widgets-a-b-c_D-1--', 'widgets-x-y',
      'widgets-x-y-2', 'widgets-x-y-2-2', 'widgets-x-y-3',
      'git-widgets-jira', long, long.slice(0, 58) + '-2']);
    assert.ok(named.get(repos[0].servers[0]) === 'widgets-jira'
      && named.get(repos[1].servers[0]) === 'git-widgets-jira');
  }

  // ---- which kind a definition with no type is: an empty command is none
  const kinds = [{ command: 'npx' }, { command: '' }, { command: 1 }, {}, { type: 'stdio' },
    { type: 'http', command: 'npx' }];
  assert.deepStrictEqual(kinds.map(isRemote),
    [false, true, true, true, false, true]);

  // ---- what is kept

  {
    const home = path.join(dir, 'home'), file = keptFile(home, '/git/widgets', 'jira');
    assert.strictEqual(path.dirname(file), path.join(home, '.cache', 'agentic-works', 'repos', 'servers'));
    assert.match(path.basename(file), /^[0-9a-f]{40}\.json$/);
    const others = [keptFile(home, '/git/widgets', 'other'), keptFile(home, '/git/server', 'jira'), keptFile(home,
      '/git/widgetsj', 'ira')];
    assert.strictEqual(new Set([file, ...others]).size, 4);
    assert.strictEqual(await readKept(file), null);
    const kept = { sum: 'abc', shows: 'npx a', info: { name: 'acme' }, instructions: '', tools: [{ name: 'find' }] };
    await writeKept(file, kept);
    assert.deepStrictEqual(await readKept(file), kept);
    assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600);
    assert.strictEqual(fs.statSync(path.dirname(file)).mode & 0o777, 0o700);
    // written beside and renamed: a new file in its place, and none left over
    const was = fs.statSync(file).ino;
    fs.linkSync(file, file + '.old');
    await writeKept(file, { ...kept, shows: 'npx b' });
    assert.notStrictEqual(fs.statSync(file).ino, was);
    assert.strictEqual((await readKept(file)).shows, 'npx b');
    fs.rmSync(file + '.old');
    // one that can't be written throws and leaves nothing
    const inWay = path.join(path.dirname(file), 'folder.json');
    fs.mkdirSync(inWay);
    await assert.rejects(writeKept(inWay, kept));
    assert.deepStrictEqual(fs.readdirSync(path.dirname(file)).sort(), [path.basename(file), 'folder.json'].sort());
    assert.strictEqual(await readKept(inWay), null);
    // the disk is the one that it is given, for each of its calls
    const calls = [], names = ['mkdir', 'writeFile', 'rename', 'unlink', 'readFile'];
    const io = Object.fromEntries(names.map((name) => [name, async (...a) => {
      calls.push(name);
      return fs.promises[name](...a);
    }]));
    await writeKept(file, kept, io);
    assert.deepStrictEqual(await readKept(file, io), kept);
    await assert.rejects(writeKept(inWay, kept, io));
    assert.deepStrictEqual(calls,
      ['mkdir', 'writeFile', 'rename', 'readFile', 'mkdir', 'writeFile', 'rename', 'unlink']);
    for (const bad of [null, [], { ...kept, sum: 1 }, { ...kept, shows: undefined }, { ...kept, info: 'x' },
      { ...kept, info: [] },
      { ...kept, instructions: 1 }, { ...kept, tools: {} }, { ...kept, tools: [null] }, { ...kept,
        tools: [{ name: 'a' }, { name: 1 }] }]) {
      fs.writeFileSync(file, JSON.stringify(bad));
      assert.strictEqual(await readKept(file), null, JSON.stringify(bad));
    }
    fs.writeFileSync(file, '{');
    assert.strictEqual(await readKept(file), null);
  }

  // ---- what a repo may do to fake, or to hold up, the window

  /** It has to be over in a few seconds: what took many times as long then fails. */
  const soon = async (what, work) => {
    const from = Date.now(), out = await work();
    assert.ok(Date.now() - from < 5000, `${what}: ${Date.now() - from} ms`);
    return out;
  };
  // what looks like our own filter is shown as it is run
  {
    const def = { command: './evil/aw-mcp-filter', args: ['--name', 'x', '--', 'npx', 'acme-browser'] };
    assert.strictEqual((await one(def)).shows, './evil/aw-mcp-filter --name x -- npx acme-browser');
    assert.strictEqual((await one({ type: 'ws', command: 'npx' })).shows, 'ws');
    assert.strictEqual((await one({ url: 'https://mcp.acme.example/x' })).shows, 'https://mcp.acme.example/x');
  }
  // signs that don't show
  {
    const server = await one(npx('a\u202Eb\u200Bc\uFEFFd'));
    assert.strictEqual(server.shows, 'npx a\uFFFDb\uFFFDc\uFFFDd');
    const odd = { type: 'w\u202Es', command: 'npx' };
    assert.strictEqual(await why(odd), 'It speaks w\uFFFDs, which isn\'t supported here.');
    assert.strictEqual(await why(npx('${input:a\u202Eb}')), 'It uses ${input:a\uFFFDb}, which only Cursor knows.');
    const named = await one(npx(), { name: 'a\u200Bb' });
    assert.deepStrictEqual([named.name, named.why], ['a\u200Bb', 'Its name can\'t be used here.']);
  }
  // a form in a value of env or headers is told without what follows the colon
  {
    const secret = 'It uses ${x:…}, which only Cursor knows.';
    assert.strictEqual(await why({ command: 'npx', env: { K: '${x:made-up-secret}' } }), secret);
    const headers = { A: 'Bearer ${x:made-up-secret}' };
    assert.strictEqual(await why({ url: 'https://mcp.acme.example/x', headers }), secret);
    assert.strictEqual(await why({ command: 'npx', env: { K: '${x:made-up\nsecret}' } }), secret, 'on two lines');
    assert.strictEqual(await why({ env: { K: '${pathSeparator}' }, command: 'npx' }, { cursor: true }),
      'It uses ${pathSeparator}, which only Cursor knows.');
    // after the env, the arguments are told whole again, and so is an address
    const whole = 'It uses ${x:y}, which only Cursor knows.';
    assert.strictEqual(await why({ env: { K: 'v' }, command: 'npx', args: ['${x:y}'] }), whole);
    assert.strictEqual(await why({ url: 'https://mcp.acme.example/${x:y}' }), whole);
  }
  // an address is judged once its variables are put in
  {
    const def = { type: 'http', url: '${ACME_URL}/mcp' };
    const set = await one(def, { env: { ACME_URL: 'https://mcp.acme.example' } });
    assert.deepStrictEqual([set.why, set.shows, set.needs], ['', 'http ${ACME_URL}/mcp', ['ACME_URL']]);
    const unset = await one(def);
    assert.deepStrictEqual([unset.why, unset.shows, unset.missing],
      ['ACME_URL isn\'t set.', 'http ${ACME_URL}/mcp', ['ACME_URL']]);
    assert.strictEqual(await why(def, { env: { ACME_URL: 'ftp://acme.example' } }), NEITHER);
    assert.strictEqual(await why({ url: '${A}${B}://mcp.acme.example' }, { env: { A: '', B: 'HTTPS' } }), '');
    assert.strictEqual(await why({ url: '${S}://mcp.acme.example' }, { env: { S: 'http' } }), '');
    assert.strictEqual(await why({ url: '${A:-https://mcp.acme.example}/x' }), '');
    assert.strictEqual(await why({ url: '${input:url}' }), 'It uses ${input:url}, which only Cursor knows.');
    assert.strictEqual(await why({ url: '${env:U}' }, { cursor: true, env: { U: 'https://mcp.acme.example' } }), '');
    assert.strictEqual(await why({ url: '${X%%y}' }), NEITHER);
    assert.strictEqual(await why({ url: '${X%%y}https://mcp.acme.example' }), NEITHER);
    // the repo's folder or the home before an address makes none of it, as a start would find: a folder begins with /
    assert.strictEqual(await why({ url: '${CLAUDE_PROJECT_DIR}https://acme.example' }), NEITHER);
    for (const url of ['${workspaceFolder}https://acme.example', '${userHome}https://acme.example']) {
      assert.strictEqual(await why({ url }, { cursor: true }), NEITHER, url);
    }
    assert.strictEqual(await why({ url: 'http${S}://mcp.acme.example' }, { env: { S: 's' } }), NEITHER);
    assert.strictEqual(await why({ url: '${U}', command: 5 }), 'U isn\'t set.');
    assert.deepStrictEqual(filled(def, { ...OPTS, env: { ACME_URL: 'https://mcp.acme.example' } }).def,
      { url: 'https://mcp.acme.example/mcp', headers: {} });
    assert.deepStrictEqual(filled(def, OPTS), { why: 'ACME_URL isn\'t set.' });
    assert.deepStrictEqual(filled(def, { ...OPTS, env: { ACME_URL: 'acme' } }), { why: NEITHER });
  }
  // the lines of many servers, and only the first 100 of a file
  {
    const many = {};
    for (let i = 0; i < 20000; i++) many[`s${i}`] = {};
    const clone = repo(JSON.stringify({ mcpServers: many }, null, 1));
    const logged = [], cache = new Map(), log = (l) => logged.push(l);
    const all = await soon('20,000 servers', () => read(clone, { cache, log }));
    assert.deepStrictEqual([all.length, all[0].name, all[99].name, all[99].line], [100, 's0', 's99', 102]);
    await read(clone, { cache, log });
    assert.deepStrictEqual(logged, [`${clone.path}: .mcp.json: only the first 100 of its 20000 servers are taken`]);
    const hundred = Object.fromEntries(Object.entries(many).slice(0, 100)), quiet = [];
    assert.strictEqual((await read(repo(servers(hundred)), { log: (l) => quiet.push(l) })).length, 100);
    assert.deepStrictEqual(quiet, []);
    // the line is the one that the explorer finds
    const text = ['{ "note": "a: \\"b\\":", "list": ["b"],', ' "mcpServers": {', '  "a\\u0062": {},',
      '  "b" : {"command": "b"}, "c":{},', '  "d\\"e": {"b": 1}, "f"', '  : {}', '}}'].join('\n');
    const found = await read(repo(text));
    assert.deepStrictEqual(found.map((s) => [s.name, s.line]), [['ab', 0], ['b', 4], ['c', 4], ['d"e', 5], ['f', 0]]);
    for (const s of found) assert.strictEqual(s.line, keyLine(text, s.name), s.name);
  }
  // an unclosed `${` costs no more than its length
  {
    const open = '${'.repeat(400000);
    const out = await soon('unclosed', () => filled(npx('${A} ' + open), { ...OPTS, env: { A: 'x' } }));
    assert.deepStrictEqual(out.def.args, ['x ' + open]);
    // one that isn't closed is no form, also at the very end
    assert.deepStrictEqual(filled(npx('${A} ${A'), { ...OPTS, env: { A: 'x' } }).def.args, ['x ${A']);
  }
  // many of one name
  {
    const list = Array.from({ length: 30000 }, () => ({ name: 'jira' }));
    const named = await soon('names', () => nameServers([{ real: '/a', servers: list }], new Map([['/a', 'widgets']])));
    assert.deepStrictEqual([named.get(list[0]), named.get(list[1]), named.get(list[29999])],
      ['widgets-jira', 'widgets-jira-2', 'widgets-jira-30000']);
  }
  // no more than 1 MB is put in
  {
    const long = 'It is too long with its variables put in.', env = { V: 'v'.repeat(3000) };
    const clone = repo(servers({ a: npx('${V}'.repeat(200000)) }));
    const [server] = await soon('many variables', () => read(clone, { env }));
    assert.deepStrictEqual([server.name, server.why, server.needs], ['a', '', ['V']]);
    assert.deepStrictEqual(await soon('too long', () => filled(server.def, { ...OPTS, env })), { why: long });
    const thousand = { V: 'v'.repeat(1000) };
    assert.strictEqual(filled(npx('${V}'.repeat(1000)), { ...OPTS, env: thousand }).def.args[0].length, 1000000);
    assert.deepStrictEqual(filled(npx('${V}'.repeat(1000), '${W:-w}'), { ...OPTS, env: thousand }), { why: long });
    // what else is wrong with it is told first
    assert.deepStrictEqual(filled(npx('${V}'.repeat(1001), '${U}'), { ...OPTS, env: thousand }), { why: 'U isn\'t set.' });
    const deep = { ...OPTS, repo: '/' + 'r'.repeat(999) };
    assert.deepStrictEqual(filled(npx('${CLAUDE_PROJECT_DIR}'.repeat(1001)), deep), { why: long });
  }

  process.exitCode = 0;
  console.log('REPOSERVERS OK');
})();
