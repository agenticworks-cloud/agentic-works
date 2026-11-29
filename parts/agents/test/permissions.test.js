'use strict';
// The rules for what a workspace's switches allow, against a throwaway tree (note 108).
const assert = require('assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const P = require('../src/permissions.js');

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'perm-')));
process.on('exit', () => { fs.rmSync(tmp, { recursive: true, force: true }); });
const H = path.join(tmp, 'home');
const put = rel => { const p = path.join(H, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 'x'); };
put('code/widgets/a.js'); put('.ssh/id'); put('notes.txt'); put('code/widgets/.git/HEAD');
fs.symlinkSync(path.join(H, '.ssh/id'), path.join(H, 'code/widgets/key'));
const WS = [H, `${H}/code`];

// rows and defaults
assert.deepStrictEqual(P.ROWS.map(r => r.id), ['read', 'edit', 'delete', 'shell', 'commit', 'push', 'web', 'mcpRead', 'mcpChange', 'agents']);
assert.strictEqual(P.ROWS[7].label, 'Read from Jira, Confluence, Teams, …');
assert.deepStrictEqual(Object.keys(P.DEFAULTS).filter(k => !P.DEFAULTS[k]), ['mcpChange']);

// which folders a workspace covers (note 108)
assert.strictEqual(P.coverOf(`${H}/code/widgets/a.js`, WS), `${H}/code`, 'the deepest workspace');
assert.strictEqual(P.coverOf(`${H}/code/widgets/.git/HEAD`, WS), `${H}/code`, 'dot names inside a covered folder');
assert.strictEqual(P.coverOf(`${H}/.ssh/id`, WS), null, 'a dot folder of the workspace');
assert.strictEqual(P.coverOf(`${H}/notes.txt`, WS), null, 'a loose file of the workspace');
assert.strictEqual(P.coverOf(`${H}/code/widgets/key`, WS), null, 'link out of a covered folder');
assert.strictEqual(P.coverOf(`${H}/code/widgets/new/dir/b.js`, WS), `${H}/code`, 'a file not there yet');
assert.strictEqual(P.coverOf(H, WS, { asDir: true }), H, 'a tab working in the workspace folder itself');
assert.strictEqual(P.coverOf(`${H}/.ssh`, WS, { asDir: true }), null, 'a tab working in a dot folder');
assert.strictEqual(P.coverOf(`${H}/code/widgets`, WS), `${H}/code`, 'a repo folder named directly');
assert.strictEqual(P.coverOf(`${H}/code`, WS), H, 'a nested workspace named as a path is a folder of its parent');
assert.strictEqual(P.coverOf(H, WS), null, 'a workspace folder named as a whole');
assert.strictEqual(P.coverOf(`${H}/code`, WS, { asDir: true }), `${H}/code`);
assert.strictEqual(P.coverOf('/elsewhere/x/y', WS), null);

// commands
assert.deepStrictEqual([...P.classifyCommand('cd /git/other && git commit -m x && git push')].sort(), ['commit', 'push', 'shell'], 'a compound command');
assert.deepStrictEqual([...P.classifyCommand('git -C /x push origin main')].sort(), ['push', 'shell']);
assert.deepStrictEqual([...P.classifyCommand('rm -rf build; ls')].sort(), ['delete', 'shell']);
assert.deepStrictEqual([...P.classifyCommand('git rm a.js')].sort(), ['delete', 'shell']);
assert.deepStrictEqual([...P.classifyCommand('echo "git push"')].sort(), ['shell'], 'words in quotes are not commands');
assert.deepStrictEqual([...P.classifyCommand('npm test')], ['shell']);
assert.deepStrictEqual([...P.classifyCommand('/bin/rm x')].sort(), ['delete', 'shell'], 'by basename');
assert.deepStrictEqual([...P.classifyCommand('FOO=1 sudo git push')].sort(), ['push', 'shell'], 'leading words dropped');

// tools
assert.deepStrictEqual(P.rowsFor('Edit', { file_path: '/a' }), { rows: ['edit'], path: '/a' });
assert.deepStrictEqual(P.rowsFor('Grep', { pattern: 'x' }), { rows: ['read'], path: null });
assert.deepStrictEqual(P.rowsFor('mcp__jira__jira_get_issue', {}), { rows: ['mcpRead'], path: null });
assert.deepStrictEqual(P.rowsFor('mcp__ms365__send-chat-message', {}), { rows: ['mcpChange'], path: null });
assert.deepStrictEqual(P.rowsFor('mcp__x__frobnicate', {}), { rows: ['mcpChange'], path: null }, 'a name that says neither is a change');
assert.deepStrictEqual(P.rowsFor('mcp__claude_ai_Gmail__search_threads', {}), { rows: ['mcpRead'], path: null });
assert.strictEqual(P.rowsFor('mcp__codebase__codebase_search', {}), null);
assert.deepStrictEqual(P.rowsFor('KillShell', {}), { rows: ['shell'], path: null });
assert.deepStrictEqual(P.rowsFor('Task', {}), { rows: ['agents'], path: null });
assert.deepStrictEqual(P.rowsFor('WebSearch', {}), { rows: ['web'], path: null });
assert.strictEqual(P.rowsFor('AskUserQuestion', {}), null);
assert.strictEqual(P.rowsFor('ExitPlanMode', {}), null, 'a tool not in the table asks');

// deciding
const on = () => ({ ...P.DEFAULTS });
const ctx = { workspaces: WS, valuesOf: on };
assert.deepStrictEqual(P.decide({ tool: 'Edit', input: { file_path: `${H}/code/widgets/a.js` }, mode: 'default', workdir: `${H}/works` }, ctx), { from: `${H}/code`, rows: ['edit'] });
assert.strictEqual(P.decide({ tool: 'Edit', input: { file_path: `${H}/.ssh/id` }, mode: 'default', workdir: H }, ctx), null);
assert.strictEqual(P.decide({ tool: 'Edit', input: { file_path: `${H}/code/widgets/a.js` }, mode: 'plan', workdir: H }, ctx), null, 'Plan: nothing');
assert.strictEqual(P.decide({ tool: 'mcp__ms365__send-email', input: {}, mode: 'default', workdir: `${H}/code/widgets` }, ctx), null, 'changing in MCP starts off');
assert.strictEqual(P.decide({ tool: 'Bash', input: { command: 'git commit -m x && git push' }, mode: 'default', workdir: `${H}/code/widgets` },
  { workspaces: WS, valuesOf: () => ({ ...P.DEFAULTS, push: false }) }), null, 'every kind needs its switch');
assert.deepStrictEqual(P.decide({ tool: 'Grep', input: { pattern: 'x', path: 'src' }, mode: 'default', workdir: `${H}/code/widgets` }, ctx).from, `${H}/code`, 'relative and missing paths');
assert.strictEqual(P.decide({ tool: 'Bash', input: { command: 'ls' }, mode: 'default', workdir: '/elsewhere' }, ctx), null, 'outside every workspace');
assert.strictEqual(P.decide({ tool: 'Bash', input: { command: 'ls' }, mode: 'default', workdir: H }, ctx).from, H, 'the tab works in the workspace folder');
assert.strictEqual(P.decide({ tool: 'Grep', input: { pattern: 'x' }, mode: 'default', workdir: H }, ctx).from, H, 'no path: the tab\'s folder');
assert.strictEqual(P.decide({ tool: 'Read', input: { file_path: `${H}/notes.txt` }, mode: 'default', workdir: H }, ctx), null, 'a loose file');
assert.strictEqual(P.describeAllowed('Edit', { file_path: `${H}/code/widgets/a.js` }, `${H}/code`, H), 'Edit ~/code/widgets/a.js — allowed (~/code)');
assert.strictEqual(P.describeAllowed('Bash', { command: 'x'.repeat(70) }, H, H), `Bash ${'x'.repeat(60)}… — allowed (~)`);
assert.strictEqual(P.describeAllowed('WebFetch', { url: 'https://a.test/' }, H, H), 'WebFetch https://a.test/ — allowed (~)');
assert.strictEqual(P.describeAllowed('Task', {}, H, H), 'Task — allowed (~)');
