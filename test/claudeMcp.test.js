'use strict';
// Registering an MCP server with Claude Code at user scope: ~/.claude.json's top-level mcpServers[id], re-read just
// before each write (Claude Code rewrites the file while it runs), written atomically, never over a file that isn't a
// JSON object.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { CLAUDE_JSON, registration, register, unregister, unwrapFilters, filterShimPath } = require('../src/claudeMcp');
const { FILTER_NAME, filterEntry, isFilterEntry, unwrapEntry } = require('../parts/agents/src/mcpFiltered');
const { readCompany } = require('../src/company');
const EXAMPLE = require('./fixtures/exampleCompany');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-claudemcp-'));
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
fs.writeFileSync(path.join(dir, 'company.json'), JSON.stringify(EXAMPLE));
const company = readCompany(path.join(dir, 'company.json'), { home: '/h' }).company;
const [docs, mail] = company.mcpServers;
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

assert.strictEqual(CLAUDE_JSON, '~/.claude.json');

// registration: what Claude Code is given, ${token} replaced
const d = registration(docs, { token: 't' });
assert.deepStrictEqual(d, { type: 'http', url: 'https://mcp.example.com/mcp', headers: { Authorization: 'Bearer t' } });
assert.deepStrictEqual(registration(mail), { type: 'stdio', command: '/h/.local/bin/example-mcp', args: [], env: { EXAMPLE_ID: '00000000-0000-0000-0000-000000000000' } });
assert.deepStrictEqual(registration(docs).headers, { Authorization: 'Bearer ' });
// a token never on a command line, nor in a URL
const withToken = (register) => ({ ...docs, register });
assert.throws(() => registration(withToken({ type: 'stdio', command: '/x', args: ['--token', '${token}'], env: {} }), { token: 't' }), /may appear only in headers or env/);
assert.throws(() => registration(withToken({ type: 'stdio', command: '/x/${token}', args: [], env: {} })), /may appear only in headers or env/);
assert.throws(() => registration(withToken({ type: 'http', url: 'https://mcp.example.com/mcp?key=${token}', headers: {} })), /may appear only in headers or env/);
assert.deepStrictEqual(registration(withToken({ type: 'stdio', command: '/x', args: [], env: { TOKEN: '${token}' } }), { token: 't' }).env, { TOKEN: 't' });

// added, same, conflict, replaced
const f = path.join(dir, 'sub', '.claude.json');
assert.strictEqual(register(f, 'docs', d), 'added');
assert.deepStrictEqual(read(f), { mcpServers: { docs: d } });
if (process.platform !== 'win32') assert.strictEqual(fs.statSync(f).mode & 0o777, 0o600);
assert.strictEqual(register(f, 'docs', d), 'same');
const other = registration(docs, { token: 'u' });
const before = fs.readFileSync(f);
assert.strictEqual(register(f, 'docs', other), 'conflict');
assert.deepStrictEqual(fs.readFileSync(f), before, 'a conflict leaves the file unchanged');
assert.strictEqual(register(f, 'docs', other, { replace: true }), 'replaced');
assert.deepStrictEqual(read(f).mcpServers.docs, other);
assert.deepStrictEqual(fs.readdirSync(path.dirname(f)), ['.claude.json'], 'no temp file left behind');
// the entry Agentic Works registered before (an older token) is replaced without asking
const newer = registration(docs, { token: 'v' });
assert.strictEqual(register(f, 'docs', newer, { previous: d }), 'conflict', 'previous must match what is there');
assert.strictEqual(register(f, 'docs', newer, { previous: other }), 'replaced');
assert.deepStrictEqual(read(f).mcpServers.docs, newer);

// keeps keys written after the first read: Claude Code rewrote the file between two registrations
const g = path.join(dir, 'keep.json');
fs.writeFileSync(g, JSON.stringify({ userID: 'abc', mcpServers: { mine: { type: 'stdio', command: '/x', args: [], env: {} } } }), { mode: 0o644 });
assert.strictEqual(register(g, 'docs', d), 'added');
const now = read(g);
fs.writeFileSync(g, JSON.stringify({ ...now, projects: { '/w': { allowedTools: [] } }, numStartups: 5 }));
assert.strictEqual(register(g, 'mail', registration(mail)), 'added');
const after = read(g);
assert.deepStrictEqual(after.projects, { '/w': { allowedTools: [] } });
assert.strictEqual(after.numStartups, 5);
assert.strictEqual(after.userID, 'abc');
assert.deepStrictEqual(Object.keys(after.mcpServers), ['mine', 'docs', 'mail']);
if (process.platform !== 'win32') assert.strictEqual(fs.statSync(g).mode & 0o777, 0o600, 'a 0644 file ends up 0600: it can hold a token');

// a file that is not a JSON object is left alone
for (const [name, bytes] of [['brace.json', '{'], ['array.json', '[]'], ['comment.json', '// x\n{}']]) {
  const h = path.join(dir, name);
  fs.writeFileSync(h, bytes);
  assert.throws(() => register(h, 'docs', d), (e) => e.message === `${h} is not a JSON object; it was left alone`);
  assert.strictEqual(fs.readFileSync(h, 'utf8'), bytes);
}
// mcpServers that isn't an object: also left alone
const m = path.join(dir, 'mcp.json');
fs.writeFileSync(m, '{"mcpServers":[]}');
assert.throws(() => register(m, 'docs', d), /mcpServers/);
assert.strictEqual(fs.readFileSync(m, 'utf8'), '{"mcpServers":[]}');

// unregister: removes mcpServers[id] only when it is the entry given (what Agentic Works registered); any other entry
// of that name is the user's own, left alone; the rest of the file is kept
const u = path.join(dir, 'unreg.json');
fs.writeFileSync(u, JSON.stringify({ userID: 'abc', mcpServers: { docs: d, mine: { type: 'stdio', command: '/x', args: [], env: {} } } }));
assert.strictEqual(unregister(u, 'docs', other), 'conflict');
assert.deepStrictEqual(read(u).mcpServers.docs, d, 'a different entry is left');
assert.strictEqual(unregister(u, 'docs', d), 'removed');
assert.deepStrictEqual(read(u), { userID: 'abc', mcpServers: { mine: { type: 'stdio', command: '/x', args: [], env: {} } } });
if (process.platform !== 'win32') assert.strictEqual(fs.statSync(u).mode & 0o777, 0o600);
assert.strictEqual(unregister(u, 'docs', d), 'absent');
assert.strictEqual(unregister(path.join(dir, 'none.json'), 'docs', d), 'absent');
assert.ok(!fs.existsSync(path.join(dir, 'none.json')), 'no file is made to remove nothing');
assert.throws(() => unregister(m, 'docs', d), /mcpServers/);

// ---- aw-mcp-filter in front of a server (note 722): its entry, the server's own command and args after `--`
const SHIM = '/g/aw-mcp-filter', OTHER_SHIM = '/other/aw-mcp-filter';
const own = { type: 'stdio', command: '/opt/m/mcp', args: ['--stdio', '-v'], env: { M_ID: 'a1' } };
const wrapped = { type: 'stdio', command: SHIM, args: ['--name', 'mail', '--', '/opt/m/mcp', '--stdio', '-v'], env: { M_ID: 'a1' } };
assert.strictEqual(FILTER_NAME, 'aw-mcp-filter');
assert.deepStrictEqual(filterEntry(own, { name: 'mail', shim: SHIM }), wrapped);
assert.deepStrictEqual(filterEntry({ command: '/opt/m/mcp', args: [] }, { name: 'mail', shim: SHIM }), { type: 'stdio', command: SHIM, args: ['--name', 'mail', '--', '/opt/m/mcp'] }, 'no type and no env: stdio, none added');
assert.deepStrictEqual(own.args, ['--stdio', '-v'], 'the entry given is left as it was');
assert.deepStrictEqual(unwrapEntry(wrapped), own);
assert.deepStrictEqual(Object.keys(unwrapEntry(wrapped)), Object.keys(own), 'its keys in the same order');
// a filter entry: stdio (no type counts, as Claude Code reads it), the command's file named aw-mcp-filter wherever it
// is, then --name <name> -- <command>
assert.strictEqual(isFilterEntry(wrapped), true);
assert.strictEqual(isFilterEntry({ ...wrapped, command: OTHER_SHIM }), true, 'any shim path');
assert.strictEqual(isFilterEntry({ command: SHIM, args: wrapped.args }), true, 'no type');
assert.deepStrictEqual(unwrapEntry({ command: SHIM, args: wrapped.args }), { command: '/opt/m/mcp', args: ['--stdio', '-v'] }, 'no type added');
for (const [why, e] of [
  ['its own entry', own],
  ['http', { ...wrapped, type: 'http' }],
  ['sse', { ...wrapped, type: 'sse' }],
  ['another program', { ...wrapped, command: '/g/aw-secret' }],
  ['a name that only starts the same', { ...wrapped, command: '/g/aw-mcp-filter-old' }],
  ['no --name', { ...wrapped, args: ['--nom', 'mail', '--', '/opt/m/mcp'] }],
  ['no --', { ...wrapped, args: ['--name', 'mail', '/opt/m/mcp'] }],
  ['no command', { ...wrapped, args: ['--name', 'mail', '--'] }],
  ['a command that is not a string', { ...wrapped, args: ['--name', 'mail', '--', 7] }],
  ['args not a list', { ...wrapped, args: '--name mail -- /opt/m/mcp' }],
  ['no args', { type: 'stdio', command: SHIM }],
  ['a program that is not a string', { ...wrapped, command: ['/g/aw-mcp-filter'] }],
  ['null', null], ['a string', 'aw-mcp-filter'], ['a list', [SHIM]],
]) assert.strictEqual(isFilterEntry(e), false, why);

// registration: a flagged server (secretFilter) is given as the filter's entry when there is a shim; its own entry
// with none, and an unflagged server's own always
const flagged = { ...mail, secretFilter: true, register: { ...mail.register, args: ['--stdio'], env: { ...mail.register.env, M_TOKEN: '${token}' } } };
const flaggedOwn = { type: 'stdio', command: '/h/.local/bin/example-mcp', args: ['--stdio'], env: { EXAMPLE_ID: '00000000-0000-0000-0000-000000000000', M_TOKEN: 't' } };
assert.deepStrictEqual(registration(flagged, { token: 't', filterShim: SHIM }),
  { type: 'stdio', command: SHIM, args: ['--name', 'mail', '--', '/h/.local/bin/example-mcp', '--stdio'], env: flaggedOwn.env });
assert.deepStrictEqual(registration(flagged, { token: 't', filterShim: null }), flaggedOwn);
assert.deepStrictEqual(registration(flagged, { token: 't' }), flaggedOwn, 'no shim given');
assert.deepStrictEqual(registration(mail, { filterShim: SHIM }), registration(mail), 'not flagged');

// a filter entry counts as the entry it wraps, whatever its shim's path (each VS Code kind has its own): one with
// another shim is replaced ('same' only when equal), and one around anything else is someone else's
const around = (e, shim = OTHER_SHIM) => filterEntry(e, { name: 'mail', shim });
const ownWas = { ...own, env: { M_ID: 'a0' } };   // the entry with the token before
const kinds = path.join(dir, 'kinds.json');
const put = (e) => fs.writeFileSync(kinds, JSON.stringify({ mcpServers: { mail: e } }));
put(around(own));
assert.strictEqual(register(kinds, 'mail', wrapped), 'replaced', 'around the entry written now, under another shim');
assert.deepStrictEqual(read(kinds).mcpServers.mail, wrapped);
assert.strictEqual(register(kinds, 'mail', wrapped), 'same');
put(around(own));
assert.strictEqual(register(kinds, 'mail', own), 'replaced', 'the filter taken out: its own entry back');
assert.deepStrictEqual(read(kinds).mcpServers.mail, own);
put(own);
assert.strictEqual(register(kinds, 'mail', wrapped), 'replaced', 'its own entry, now the filter\'s');
put(around(ownWas));
assert.strictEqual(register(kinds, 'mail', wrapped, { previous: ownWas }), 'replaced', 'around the entry before');
assert.deepStrictEqual(read(kinds).mcpServers.mail, wrapped);
put(around(ownWas));
assert.strictEqual(register(kinds, 'mail', wrapped, { previous: around(ownWas, SHIM) }), 'replaced', 'a filter entry given as before');
put(around(ownWas));
assert.strictEqual(register(kinds, 'mail', wrapped), 'conflict', 'around an entry not given');
const theirs = around({ type: 'stdio', command: '/usr/local/bin/their-mcp', args: [], env: {} });
put(theirs);
const theirBytes = fs.readFileSync(kinds);
assert.strictEqual(register(kinds, 'mail', wrapped, { previous: ownWas }), 'conflict', 'around a different command');
assert.deepStrictEqual(fs.readFileSync(kinds), theirBytes, 'left as it was');
// unregister: the same
put(around(own));
assert.strictEqual(unregister(kinds, 'mail', own), 'removed', 'its own entry given: the filter entry around it goes');
assert.deepStrictEqual(read(kinds), { mcpServers: {} });
put(own);
assert.strictEqual(unregister(kinds, 'mail', wrapped), 'removed', 'the filter entry given: its own entry goes');
put(around(own));
assert.strictEqual(unregister(kinds, 'mail', wrapped), 'removed', 'another shim');
put(theirs);
assert.strictEqual(unregister(kinds, 'mail', own), 'conflict');
assert.strictEqual(unregister(kinds, 'mail', wrapped), 'conflict');
assert.deepStrictEqual(fs.readFileSync(kinds), theirBytes, 'left as it was');
// add: false (Connect your tools at a window start): an entry of ours moves to the one given; none is added, and
// someone else's is left
put(own);
assert.strictEqual(register(kinds, 'mail', wrapped, { add: false }), 'replaced');
assert.deepStrictEqual(read(kinds).mcpServers.mail, wrapped);
const right = fs.statSync(kinds);
assert.strictEqual(register(kinds, 'mail', wrapped, { add: false }), 'same');
assert.deepStrictEqual([fs.statSync(kinds).ino, fs.statSync(kinds).mtimeMs], [right.ino, right.mtimeMs], 'not written');
put(theirs);
assert.strictEqual(register(kinds, 'mail', wrapped, { add: false }), 'conflict');
assert.deepStrictEqual(fs.readFileSync(kinds), theirBytes, 'left as it was');
fs.writeFileSync(kinds, JSON.stringify({ userID: 'abc', mcpServers: { docs: d } }));
assert.strictEqual(register(kinds, 'mail', wrapped, { add: false }), 'absent');
assert.strictEqual(fs.readFileSync(kinds, 'utf8'), JSON.stringify({ userID: 'abc', mcpServers: { docs: d } }), 'none added');
assert.strictEqual(register(path.join(dir, 'none.json'), 'mail', wrapped, { add: false }), 'absent');
assert.ok(!fs.existsSync(path.join(dir, 'none.json')), 'no file made');

// unwrapFilters (the uninstall): every filter entry put back as the server's own, at user scope and in each project's
// own; the rest of the file as it was; written only when one was put back
const un = path.join(dir, 'unwrap.json');
const ownT = { type: 'stdio', command: '/opt/t/mcp', args: [], env: {} };
const withFilters = {
  userID: 'abc',
  mcpServers: { mail: wrapped, docs: d, near: { type: 'stdio', command: '/g/aw-mcp-filter-old', args: ['--name', 'near', '--', '/x'], env: {} } },
  projects: {
    '/w': { allowedTools: ['Bash'], mcpServers: { tickets: filterEntry(ownT, { name: 'tickets', shim: OTHER_SHIM }), mine: { type: 'stdio', command: '/x', args: [], env: {} } } },
    '/v': { allowedTools: [] },
    '/odd': 'not a project',
    '/odd2': { mcpServers: ['not', 'a', 'map'] },
  },
  numStartups: 5,
};
fs.writeFileSync(un, JSON.stringify(withFilters, null, 2) + '\n');
assert.strictEqual(unwrapFilters(un), 2);
const want = JSON.parse(JSON.stringify(withFilters));
want.mcpServers.mail = own;
want.projects['/w'].mcpServers.tickets = ownT;
assert.strictEqual(fs.readFileSync(un, 'utf8'), JSON.stringify(want, null, 2) + '\n', 'the two put back, the rest byte-equal');
if (process.platform !== 'win32') assert.strictEqual(fs.statSync(un).mode & 0o777, 0o600);
const written = fs.statSync(un);
assert.strictEqual(unwrapFilters(un), 0, 'nothing left to put back');
assert.deepStrictEqual([fs.statSync(un).ino, fs.statSync(un).mtimeMs], [written.ino, written.mtimeMs], 'not written again');
assert.strictEqual(unwrapFilters(path.join(dir, 'none.json')), 0);
assert.ok(!fs.existsSync(path.join(dir, 'none.json')), 'a missing file is left missing');
const brace = path.join(dir, 'brace.json');
assert.throws(() => unwrapFilters(brace), (e) => e.message === `${brace} is not a JSON object; it was left alone`);
assert.strictEqual(fs.readFileSync(brace, 'utf8'), '{');
assert.throws(() => unwrapFilters(m), /mcpServers/);
assert.deepStrictEqual(fs.readdirSync(dir).filter((n) => n.endsWith('.tmp')), [], 'no temp file left behind');

// filterShimPath: where the Agents part writes the shim, in global storage; none on Windows or with no storage
assert.strictEqual(filterShimPath({ globalStorage: '/g', platform: 'linux' }), '/g/aw-mcp-filter');
assert.strictEqual(filterShimPath({ globalStorage: '/g', platform: 'darwin' }), '/g/aw-mcp-filter');
assert.strictEqual(filterShimPath({ globalStorage: '/g', platform: 'win32' }), null);
assert.strictEqual(filterShimPath({ globalStorage: '', platform: 'linux' }), null);
assert.strictEqual(filterShimPath({ globalStorage: undefined, platform: 'linux' }), null);

console.log('claudeMcp.test.js passed');
