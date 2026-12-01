'use strict';
// The rules for what a workspace's switches allow, against a throwaway tree (note 108).
const assert = require('assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const P = require('../src/permissions.js');

delete process.env.CLAUDE_CONFIG_DIR;   // where Claude Code's own folder is, the tests say themselves
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'perm-')));
process.on('exit', () => { fs.rmSync(tmp, { recursive: true, force: true }); });
const H = path.join(tmp, 'home');
const put = rel => { const p = path.join(H, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 'x'); };
put('code/widgets/a.js'); put('.ssh/id'); put('notes.txt'); put('code/widgets/.git/HEAD');
fs.symlinkSync(path.join(H, '.ssh/id'), path.join(H, 'code/widgets/key'));
fs.symlinkSync(path.join(H, '.ssh/authorized_keys'), path.join(H, 'code/widgets/setup'));   // to a file not there yet
fs.symlinkSync(path.join(H, '.ssh/keys.d'), path.join(H, 'code/widgets/gone'));   // to a folder not there
fs.symlinkSync(path.join(H, 'code/widgets/loop2'), path.join(H, 'code/widgets/loop1'));
fs.symlinkSync(path.join(H, 'code/widgets/loop1'), path.join(H, 'code/widgets/loop2'));
fs.symlinkSync(path.join(tmp, 'nowhere'), path.join(tmp, 'listed-link'));
// a repository's own dot folders, one of Claude Code's worktrees (whose .git is a file), a folder that is no
// repository, a repository whose .claude is a submodule, and a link into the hooks
put('code/widgets/.git/hooks/pre-commit.sample'); put('code/widgets/.claude/worktrees/w1/.git'); put('code/notes/.obsidian/app.json');
put('code/tools/.git/HEAD'); put('code/tools/.claude/.git');
fs.symlinkSync(path.join(H, 'code/widgets/.git/hooks'), path.join(H, 'code/widgets/hooks'));
const WS = [H, `${H}/code`];
// a home inside a listed workspace (/work holding /work/lee), and a link to it
const WORK = path.join(tmp, 'work'), LEE = path.join(WORK, 'lee');
for (const d of ['.ssh', 'code', '.config/app']) fs.mkdirSync(path.join(LEE, d), { recursive: true });
fs.symlinkSync(LEE, path.join(tmp, 'lee-link'));

// rows and defaults
assert.deepStrictEqual(P.ROWS.map(r => r.id), ['read', 'edit', 'delete', 'shell', 'commit', 'push', 'web', 'mcpRead', 'mcpChange', 'agents']);
assert.strictEqual(P.ROWS[7].label, 'Read from Jira, Confluence, Teams, …');
assert.deepStrictEqual(Object.keys(P.DEFAULTS).filter(k => !P.DEFAULTS[k]), ['mcpChange']);

// which folders a workspace covers (note 108): its dot folders too (Sean, 2026-12-01: "do not exclude dot folders"),
// but for home's own
assert.strictEqual(P.coverOf(`${H}/code/widgets/a.js`, WS), `${H}/code`, 'the deepest workspace');
assert.strictEqual(P.coverOf(`${H}/code/widgets/.git/HEAD`, WS), `${H}/code`, 'dot names inside a covered folder');
assert.strictEqual(P.coverOf(`${H}/.ssh/id`, WS), H, 'a dot folder of the workspace, as its other folders');
assert.strictEqual(P.coverOf(`${H}/code/.cache/x`, WS), `${H}/code`, 'one not there yet');
assert.strictEqual(P.coverOf(`${H}/.ssh/id`, WS, { home: H }), null, 'but a dot folder of home itself');
assert.strictEqual(P.coverOf(`${H}/notes.txt`, WS), null, 'a loose file of the workspace');
assert.strictEqual(P.coverOf(`${H}/code/widgets/key`, WS, { home: H }), null, 'link out of a covered folder');
assert.strictEqual(P.coverOf(`${H}/code/widgets/new/dir/b.js`, WS), `${H}/code`, 'a file not there yet');
assert.strictEqual(P.coverOf(H, WS, { asDir: true }), H, 'a tab working in the workspace folder itself');
assert.strictEqual(P.coverOf(`${H}/.ssh`, WS, { asDir: true }), H, 'a tab working in a dot folder');
assert.strictEqual(P.coverOf(`${H}/.ssh`, WS, { asDir: true, home: H }), null, 'one of home\'s own');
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
assert.deepStrictEqual([...P.classifyCommand('echo "git push"')].sort(), ['push', 'shell'], 'words in quotes count: asking too often is the accepted direction');
assert.deepStrictEqual([...P.classifyCommand('npm test')], ['shell']);
assert.deepStrictEqual([...P.classifyCommand('npm run format && git status && echo pushed')], ['shell'], 'whole words only');
assert.deepStrictEqual([...P.classifyCommand('/bin/rm x')].sort(), ['delete', 'shell'], 'by basename');
assert.deepStrictEqual([...P.classifyCommand('FOO=1 sudo git push')].sort(), ['push', 'shell'], 'words before it do not hide it');

// tools
assert.deepStrictEqual(P.rowsFor('Edit', { file_path: '/a' }), { rows: ['edit'], path: '/a' });
assert.deepStrictEqual(P.rowsFor('Grep', { pattern: 'x' }), { rows: ['read'], path: null, search: true });
assert.deepStrictEqual(P.rowsFor('Glob', { pattern: '/git/w/**/*.js' }), { rows: ['read'], path: null, search: true, base: '/git/w' }, 'an absolute pattern names its folder');
assert.strictEqual(P.rowsFor('Glob', { pattern: 'a/../b/*' }), null, 'a `..` segment: its reach is not known');
// the path named is the tool's own field; a file tool that names none asks
assert.strictEqual(P.rowsFor('NotebookEdit', { notebook_path: '/n.ipynb', file_path: '/a' }).path, '/n.ipynb');
assert.strictEqual(P.rowsFor('Edit', { file_path: '/a', path: '/b', notebook_path: '/c' }).path, '/a');
assert.strictEqual(P.rowsFor('Grep', { pattern: 'x', path: '/b', file_path: '/a' }).path, '/b');
assert.strictEqual(P.rowsFor('Read', { path: '/b' }), null, 'a file tool naming no file of its own');
assert.deepStrictEqual(P.rowsFor('mcp__jira__jira_get_issue', {}), { rows: ['mcpRead'], path: null });
assert.deepStrictEqual(P.rowsFor('mcp__ms365__send-chat-message', {}), { rows: ['mcpChange'], path: null });
assert.deepStrictEqual(P.rowsFor('mcp__x__frobnicate', {}), { rows: ['mcpChange'], path: null }, 'a name that says neither is a change');
assert.deepStrictEqual(P.rowsFor('mcp__claude_ai_Gmail__search_threads', {}), { rows: ['mcpRead'], path: null });
assert.strictEqual(P.rowsFor('mcp__codebase__codebase_search', {}), null);
// what cannot be taken back keeps its card: a name reads only when no later word of it changes something
for (const name of ['mcp__postgres__query', 'mcp__crm__get_or_create_user', 'mcp__docs__find_and_replace', 'mcp__docs__search_and_replace',
  'mcp__mail__fetch_and_delete', 'mcp__jira__jira_download_attachments', 'mcp__ms365__download-drive-file']) assert.deepStrictEqual(P.rowsFor(name, {}).rows, ['mcpChange'], name);
for (const name of ['mcp__jira__jira_search', 'mcp__jira__confluence_get_page', 'mcp__ms365__list-chat-messages', 'mcp__ms365__get-calendar-event',
  'mcp__jira__jira_get_transitions']) assert.deepStrictEqual(P.rowsFor(name, {}).rows, ['mcpRead'], name);
assert.deepStrictEqual(P.rowsFor('KillShell', {}), { rows: ['shell'], path: null });
assert.deepStrictEqual(P.rowsFor('Task', {}), { rows: ['agents'], path: null });
// this SDK's names: Agent, TaskStop, and Monitor, which runs its command as a shell command
assert.deepStrictEqual(P.rowsFor('Agent', { prompt: 'x' }), { rows: ['agents'], path: null });
assert.deepStrictEqual(P.rowsFor('TaskStop', { task_id: 't1' }), { rows: ['shell'], path: null });
assert.deepStrictEqual(P.rowsFor('Monitor', { command: 'npm test --watch', description: 'tests', timeout_ms: 60000 }), { rows: ['shell'], path: null });
assert.deepStrictEqual([...P.rowsFor('Monitor', { command: 'git push && tail -f log', description: 'x', timeout_ms: 1 }).rows].sort(), ['push', 'shell'], 'sorted as Bash is');
assert.strictEqual(P.rowsFor('Monitor', { ws: { url: 'wss://a.test/' }, description: 'x', timeout_ms: 1 }), null, 'a socket, not a command: asks');
assert.strictEqual(P.rowsFor('Monitor', { command: 'ls', ws: { url: 'wss://a.test/' }, description: 'x', timeout_ms: 1 }), null, 'a socket as well: asks');
assert.deepStrictEqual(P.rowsFor('WebSearch', {}), { rows: ['web'], path: null });
assert.strictEqual(P.rowsFor('AskUserQuestion', {}), null);
assert.strictEqual(P.rowsFor('ExitPlanMode', {}), null, 'a tool not in the table asks');

// deciding
const on = () => ({ ...P.DEFAULTS });
const ctx = { workspaces: WS, valuesOf: on };
assert.deepStrictEqual(P.decide({ tool: 'Edit', input: { file_path: `${H}/code/widgets/a.js` }, mode: 'default', workdir: `${H}/works` }, ctx), { from: `${H}/code`, rows: ['edit'] });
assert.strictEqual(P.decide({ tool: 'Edit', input: { file_path: `${H}/.ssh/id` }, mode: 'default', workdir: H }, { ...ctx, home: H }), null);
assert.strictEqual(P.decide({ tool: 'Edit', input: { file_path: `${H}/code/widgets/a.js` }, mode: 'plan', workdir: H }, ctx), null, 'Plan: nothing');
assert.strictEqual(P.decide({ tool: 'mcp__ms365__send-email', input: {}, mode: 'default', workdir: `${H}/code/widgets` }, ctx), null, 'changing in MCP starts off');
assert.strictEqual(P.decide({ tool: 'Bash', input: { command: 'git commit -m x && git push' }, mode: 'default', workdir: `${H}/code/widgets` },
  { workspaces: WS, valuesOf: () => ({ ...P.DEFAULTS, push: false }) }), null, 'every kind needs its switch');
assert.deepStrictEqual(P.decide({ tool: 'Grep', input: { pattern: 'x', path: 'src' }, mode: 'default', workdir: `${H}/code/widgets` }, ctx).from, `${H}/code`, 'relative and missing paths');
assert.strictEqual(P.decide({ tool: 'Bash', input: { command: 'ls' }, mode: 'default', workdir: '/elsewhere' }, ctx), null, 'outside every workspace');
assert.strictEqual(P.decide({ tool: 'Bash', input: { command: 'ls' }, mode: 'default', workdir: H }, ctx).from, H, 'the tab works in the workspace folder');
assert.strictEqual(P.decide({ tool: 'Grep', input: { pattern: 'x' }, mode: 'default', workdir: `${H}/code/widgets` }, ctx).from, `${H}/code`, 'no path: the tab\'s folder');
assert.strictEqual(P.decide({ tool: 'Read', input: { file_path: `${H}/notes.txt` }, mode: 'default', workdir: H }, ctx), null, 'a loose file');
// the path Claude Code says a call is held up on (blockedPath) is covered too, as a named path, with the call's switches on
const shellOffIn = (ws) => (w) => ({ ...P.DEFAULTS, shell: w !== ws });
const held = (blockedPath, valuesOf = on) => P.decide({ tool: 'Bash', input: { command: 'cat x' }, mode: 'default', workdir: H, blockedPath }, { workspaces: WS, valuesOf });
assert.strictEqual(held(undefined).from, H, 'none: the tab\'s folder decides');
assert.strictEqual(held(`${H}/.ssh/id_rsa`).from, H, 'held up on a dot folder of the workspace: as on its other folders');
assert.strictEqual(held('/elsewhere/x'), null, 'held up on a path no workspace covers: asks');
assert.strictEqual(held(`${H}/code/widgets/a.js`).from, H, 'held up on a covered path: allowed, the tab\'s folder named');
assert.strictEqual(held(undefined, shellOffIn(`${H}/code`)).from, H);
assert.strictEqual(held(`${H}/code/widgets/a.js`, shellOffIn(`${H}/code`)), null, 'held up on a path whose workspace has the switch off');
assert.strictEqual(held(H), null, 'held up on a workspace folder as a whole: a named path, not a tab\'s folder');
// delete, commit and push are found in a command's words wherever they stand (the page: "Found in the command's words.")
for (const [command, row] of [
  ['(cd frontend && git push)', 'push'], ['{ git push; }', 'push'], ['! git push', 'push'], ['if x; then git push; fi', 'push'],
  ['for f in *; do rm "$f"; done', 'delete'], ['timeout 60 git push origin main', 'push'], ['nohup git push &', 'push'],
  ['time git commit -m x', 'commit'], ['exec git push', 'push'], ['out=$(git push 2>&1)', 'push'], ['`git push`', 'push'],
  ['bash -c "git push"', 'push'], ["sh -c 'rm -rf build'", 'delete'], ['xargs -0 rm', 'delete'], ['find . -exec rm {} +', 'delete'],
  ['sudo -u root rm x', 'delete'], ['git --git-dir .git push', 'push'], ['git --work-tree . commit', 'commit'],
  ['\\rm -rf build', 'delete'], ['\\git push', 'push'], ['git -c alias.p=push p', 'push'], ["git -c alias.x='!rm -rf build' x", 'delete'],
  ['git -c x=y push', 'push'], ['env X=1 git push', 'push'], ['command rm x', 'delete'], ['git rm x', 'delete'],
]) {
  const bash = (valuesOf) => P.decide({ tool: 'Bash', input: { command }, mode: 'default', workdir: `${H}/code/widgets` }, { workspaces: WS, valuesOf });
  assert.ok(bash(on), `${command}: allowed with its rows on`);
  assert.strictEqual(bash(() => ({ ...P.DEFAULTS, [row]: false })), null, `${command}: asks with ${row} off`);
}
// a link that does not resolve is not covered: where it leads is not known, and a Write through it makes its target
const write = (p) => P.decide({ tool: 'Write', input: { file_path: p, content: 'x' }, mode: 'default', workdir: H }, ctx);
assert.strictEqual(write(`${H}/code/widgets/setup`), null, 'a link to a file not there yet');
assert.strictEqual(write(`${H}/code/widgets/gone/x`), null, 'through a link to a folder not there');
assert.strictEqual(write(`${H}/code/widgets/loop1`), null, 'a link loop');
assert.strictEqual(write(`${H}/code/widgets/loop1/x`), null, 'inside a link loop');
assert.strictEqual(write(`${H}/code/widgets/new/b.js`).from, `${H}/code`, 'a file not there yet: placed by its nearest folder');
assert.strictEqual(P.coverOf(`${H}/code/widgets/a.js`, [...WS, `${tmp}/listed-link`]), `${H}/code`, 'a listed workspace that does not resolve covers nothing');
// home's own dot folders and Library are never covered, whichever workspace decides; home is compared made real
const inWork = (tool, input, workdir = `${LEE}/code`, home = LEE) => P.decide({ tool, input, mode: 'default', workdir }, { workspaces: [WORK], valuesOf: on, home });
assert.strictEqual(inWork('Edit', { file_path: `${LEE}/.ssh/authorized_keys` }), null, 'a dot folder of a home that a workspace holds');
assert.strictEqual(inWork('Edit', { file_path: `${LEE}/.ssh/authorized_keys` }, `${LEE}/code`, `${tmp}/lee-link`), null, 'home given through a link');
assert.strictEqual(inWork('Grep', { pattern: 'x', path: LEE }, `${LEE}/code`, `${tmp}/lee-link`), null, 'so given, a search of where it lands');
assert.strictEqual(inWork('Bash', { command: 'ls' }, `${LEE}/.config/app`), null, 'a tab working in one');
assert.strictEqual(inWork('Edit', { file_path: `${LEE}/code/x.js` }).from, WORK, 'home\'s other folders as before');
// the path judged is the one the tool acts on: its own field, read as Claude Code reads it (trimmed, `~` for home)
const named = (tool, input) => P.decide({ tool, input, mode: 'default', workdir: `${H}/code/widgets` }, { ...ctx, home: H });
assert.strictEqual(named('NotebookEdit', { notebook_path: `${H}/.ssh/x.ipynb`, file_path: `${H}/code/widgets/a.js` }), null, 'a notebook in one of home\'s dot folders, whatever file_path says');
assert.strictEqual(named('Grep', { pattern: 'x', path: `${H}/.ssh`, file_path: `${H}/code/widgets/a.js` }), null, 'a search of one, whatever file_path says');
assert.strictEqual(named('Edit', { file_path: '~/.ssh/id' }), null, '~ is home, not a folder in the tab\'s');
assert.strictEqual(named('Edit', { file_path: ` ${H}/.ssh/id` }), null, 'a path is trimmed, as Claude Code trims it');
assert.strictEqual(named('Edit', { file_path: '~/code/widgets/a.js' }).from, `${H}/code`, 'a covered path under ~');
assert.strictEqual(P.decide({ tool: 'Bash', input: { command: 'cat x' }, mode: 'default', workdir: H, blockedPath: '~/.ssh/id' }, { ...ctx, home: H }), null, 'the path Claude Code is held up on, read the same way');
// a search over a folder that is, or holds, another listed workspace asks: it would reach past that workspace's switches
const search = (tool, input, workspaces = WS) => P.decide({ tool, input, mode: 'default', workdir: `${H}/code/widgets` }, { workspaces, valuesOf: on, home: H });
assert.strictEqual(search('Grep', { pattern: 'x', path: `${H}/code` }), null, 'Grep over a listed workspace');
assert.strictEqual(search('Grep', { pattern: 'x', path: '~/code' }), null, 'named from ~');
assert.strictEqual(search('LS', { path: `${H}/code` }), null, 'LS too');
assert.strictEqual(search('Glob', { pattern: '*.js', path: `${H}/code` }), null, 'Glob too');
assert.strictEqual(search('Grep', { pattern: 'x', path: `${H}/code` }, [H, `${H}/code/widgets`]), null, 'over a folder holding one');
assert.strictEqual(search('Grep', { pattern: 'x', path: `${H}/code/widgets` }).from, `${H}/code`, 'a folder holding none');
// a search naming no path searches the tab's folder, so it is judged as the same search naming it: from a workspace
// folder itself it reaches that workspace's loose files, and any workspace listed inside it
const bare = (tool, input, workdir, workspaces = WS) => P.decide({ tool, input, mode: 'default', workdir }, { workspaces, valuesOf: on, home: path.join(tmp, 'nobody') });
assert.strictEqual(bare('Grep', { pattern: 'x' }, H), null, 'from a workspace folder itself');
assert.strictEqual(bare('LS', {}, `${H}/code`), null, 'from a nested workspace folder itself');
assert.strictEqual(bare('Glob', { pattern: '**/*.js' }, WORK, [WORK]), null, 'from one holding no other workspace');
assert.strictEqual(bare('Grep', { pattern: 'x', path: `${H}/code/gone` }, `${H}/code/widgets`), null, 'a folder not there, directly in a workspace, named');
assert.strictEqual(bare('Grep', { pattern: 'x' }, `${H}/code/gone`), null, 'the same folder as the tab\'s, not named: the same answer');
assert.strictEqual(bare('Bash', { command: 'ls' }, H).from, H, 'a command from a workspace folder itself, as before: it is no search');
// a search of home, or of a folder holding it, asks whichever workspace holds home: it would reach ~/.ssh
const homeIn = (tool, input, workdir = `${LEE}/code`) => P.decide({ tool, input, mode: 'default', workdir }, { workspaces: [WORK], valuesOf: on, home: LEE });
assert.strictEqual(homeIn('Grep', { pattern: 'x', path: '~' }), null, 'Grep ~, with /work listed and home at /work/lee');
assert.strictEqual(homeIn('Grep', { pattern: 'x', path: LEE, glob: '.ssh/**' }), null, 'home named whole');
assert.strictEqual(homeIn('Glob', { pattern: `${LEE}/.ssh*/*` }), null, 'a pattern whose fixed part is home');
assert.strictEqual(homeIn('Glob', { pattern: '.ssh/*', path: '~' }), null, 'a relative pattern from home');
assert.strictEqual(homeIn('LS', { path: `${tmp}/lee-link` }), null, 'home through a link');
assert.strictEqual(homeIn('Grep', { pattern: 'x' }, LEE), null, 'no path, from a tab working in home');
assert.strictEqual(homeIn('Grep', { pattern: 'x', path: `${LEE}/code` }).from, WORK, 'a folder of home, as before');
// a name starting with two dots is a name, not a way up: the deepest workspace still decides
assert.strictEqual(P.coverOf(`${H}/code/..odd/x.js`, WS), `${H}/code`, 'a dot name in ~/code, not a folder of ~');
// a Glob pattern that names its folder (absolute, or from ~) is judged by its fixed part, as a search; a `..` segment asks
assert.strictEqual(search('Glob', { pattern: `${H}/.ssh/*` }), null, 'an absolute pattern into one of home\'s dot folders');
assert.strictEqual(search('Glob', { pattern: '~/.ssh/*' }), null, 'one from ~');
assert.strictEqual(search('Glob', { pattern: `${H}/code/**/*.js` }), null, 'one over a listed workspace');
assert.strictEqual(search('Glob', { pattern: '/etc/*', path: `${H}/code/widgets` }), null, 'with a path as well: both must be covered');
assert.strictEqual(search('Glob', { pattern: `${H}/code/widgets/**/*.js` }).from, `${H}/code`, 'its fixed part covered');
assert.strictEqual(search('Glob', { pattern: `${H}/code/widgets/a.js` }).from, `${H}/code`, 'no wildcard: the folder it names');
assert.strictEqual(search('Glob', { pattern: '../../.ssh/*' }), null, 'a `..` segment');
assert.strictEqual(search('Glob', { pattern: `${H}/code/widgets/*/../../../.ssh/*` }), null, 'a `..` after a wildcard');
assert.strictEqual(search('Glob', { pattern: 'src/**/*.ts' }).from, `${H}/code`, 'a relative pattern: the tab\'s folder, as before');
const asHome = (file_path) => P.decide({ tool: 'Write', input: { file_path }, mode: 'default', workdir: H }, { ...ctx, home: H });
assert.strictEqual(asHome(`${H}/Library/LaunchAgents/x.plist`), null, 'Library, with ~ listed');
assert.strictEqual(asHome(`${H}/library/LaunchAgents/x.plist`), null, 'Library in any case: macOS folds it');
assert.strictEqual(asHome(`${H}/Documents/x.txt`).from, H, 'another folder of home');
// writing in a repository's dot folders follows "Edit and create files", as anywhere else in a covered folder (Sean,
// 2026-12-01: "do not exclude dot folders", and "we have our own permission configuration screen"): a git hook, a VS
// Code task, Claude Code's settings of a repository, at any depth, a file named .git too
const writes = (tool, input, blockedPath, valuesOf = on) => P.decide({ tool, input, mode: 'default', workdir: `${H}/code/widgets`, blockedPath }, { workspaces: WS, valuesOf, home: H });
for (const [tool, input, why, blockedPath] of [
  ['Write', { file_path: `${H}/code/widgets/.git/hooks/pre-commit`, content: 'x' }, 'a git hook'],
  ['Edit', { file_path: `${H}/code/widgets/.vscode/tasks.json` }, 'a VS Code task, its folder not there yet'],
  ['MultiEdit', { file_path: `${H}/code/widgets/.claude/settings.json` }, 'Claude Code\'s settings of a repository'],
  ['NotebookEdit', { notebook_path: `${H}/code/widgets/.ipynb_checkpoints/n.ipynb` }, 'a notebook in one'],
  ['Write', { file_path: `${H}/code/widgets/hooks/pre-commit` }, 'through a link into one: judged where it lands'],
  ['Write', { file_path: `${H}/code/notes/.obsidian/plugins/x/main.js` }, 'in a folder that is no repository'],
  ['Write', { file_path: `${H}/code/plain/.git` }, 'a file named .git'],
  ['Write', { file_path: `${H}/code/widgets/.claude/worktrees/w1/.vscode/tasks.json` }, 'a dot folder inside a worktree'],
  ['Write', { file_path: `${H}/code/tools/.claude/settings.json` }, 'a .claude that is a submodule'],
  ['Write', { file_path: `${H}/code/widgets/a.js` }, 'held up on one', `${H}/code/widgets/.git/hooks/pre-commit`],
]) {
  assert.strictEqual((writes(tool, input, blockedPath) || {}).from, `${H}/code`, why);
  assert.strictEqual(writes(tool, input, blockedPath, () => ({ ...P.DEFAULTS, edit: false })), null, `${why}: asks with Edit and create files off`);
}
assert.strictEqual(writes('Read', { file_path: `${H}/code/widgets/.git/HEAD` }).from, `${H}/code`, 'reading in one, as before');
// home's own dot folders, and Library, still ask, whichever workspace holds home: here ~ itself
assert.strictEqual(writes('Write', { file_path: `${H}/.ssh/authorized_keys` }), null, 'one of home\'s');
assert.strictEqual(writes('Write', { file_path: `${H}/.claude/settings.json` }), null, 'Claude Code\'s own settings, in home\'s .claude');
assert.strictEqual(writes('Write', { file_path: `${H}/code/widgets/a.js` }, `${H}/.claude/settings.json`), null, 'held up on one of home\'s');
// home's own through links: a dotfiles repository in home, linked as GNU stow links it (~/.ssh, ~/.claude and ~/.bashrc
// to its packages' own, ~/.config/nvim inside a real ~/.config) and as dotbot does (~/.gitconfig, ~/.aws and ~/.netrc
// to plain names, the last not written yet). Home's own still asks, named by home's path or by the repository's; the
// rest of the repository is covered as before
{
  const SH = path.join(tmp, 'stow/lee'), D = path.join(SH, 'dotfiles');
  const sput = rel => { const p = path.join(SH, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 'x'); };
  for (const rel of ['dotfiles/.git/HEAD', 'dotfiles/README.md', 'dotfiles/ssh/.ssh/config', 'dotfiles/claude/.claude/settings.json',
    'dotfiles/bash/.bashrc', 'dotfiles/nvim/.config/nvim/init.lua', 'dotfiles/plain/gitconfig', 'dotfiles/plain/aws/credentials', '.config/other/x',
    'dotfiles/plain/tool/x.toml', 'dotfiles/plain/shared/x']) sput(rel);
  const link = (to, at) => fs.symlinkSync(path.join(SH, to), path.join(SH, at));
  link('dotfiles/ssh/.ssh', '.ssh'); link('dotfiles/claude/.claude', '.claude'); link('dotfiles/bash/.bashrc', '.bashrc');
  link('dotfiles/nvim/.config/nvim', '.config/nvim'); link('dotfiles/plain/gitconfig', '.gitconfig'); link('dotfiles/plain/aws', '.aws');
  link('dotfiles/plain/netrc', '.netrc'); link('dotfiles/plain/tool', '.config/tool'); link('dotfiles/plain/shared', 'shared');
  const stow = (file_path, workspaces = [SH]) => P.decide({ tool: 'Write', input: { file_path }, mode: 'default', workdir: D }, { workspaces, valuesOf: on, home: SH });
  for (const rel of ['.ssh/config', '.ssh/authorized_keys', '.claude/settings.json', '.claude/hooks/x.sh', '.bashrc', '.config/nvim/init.lua',
    '.gitconfig', '.aws/credentials', '.netrc', '.config/tool/x.toml']) {
    assert.strictEqual(stow(path.join(SH, rel)), null, `~/${rel}, a link into the repository: home's own`);
  }
  for (const rel of ['ssh/.ssh/config', 'ssh/.ssh/authorized_keys', 'claude/.claude/settings.json', 'claude/.claude/hooks/x.sh', 'bash/.bashrc',
    'nvim/.config/nvim/init.lua', 'nvim/.config/nvim/lua/new.lua', 'plain/gitconfig', 'plain/aws/credentials', 'plain/netrc']) {
    assert.strictEqual(stow(path.join(D, rel)), null, `dotfiles/${rel}, named by the repository: where home's own leads`);
  }
  for (const rel of ['README.md', '.git/HEAD', 'ssh/README.md', 'nvim/lua/x.lua', 'plain/other.txt', 'nvim/.config/other/x']) {
    assert.strictEqual((stow(path.join(D, rel)) || {}).from, SH, `dotfiles/${rel}: the rest of the repository, covered`);
  }
  assert.strictEqual((stow(path.join(D, 'plain/shared/x')) || {}).from, SH, 'where a link of home\'s not its own leads: covered');
  // left as before 1.1.25 (note 108, Still open): a link deeper in to plain names, named by the repository's path
  assert.strictEqual((stow(path.join(D, 'plain/tool/x.toml')) || {}).from, SH, 'a link deeper in to plain names: not looked for');
  assert.strictEqual(stow(path.join(D, 'claude/.claude/settings.json'), [path.dirname(SH)]), null, 'with a folder holding home listed');
  assert.strictEqual(P.coverOf(`${D}/plain`, [SH], { search: true, home: SH }), null, 'a search reaching where home\'s own leads');
  assert.strictEqual(P.coverOf(`${D}/nvim/lua`, [SH], { search: true, home: SH }), SH, 'a search of the rest');
}
// on a Mac a path names home in any case, composed or not, as APFS does, and Node's realpath keeps the spelling it is given
const mac = (p, home = '/Users/lee') => P.coverOf(p, ['/Users'], { realpath: q => q, home });
assert.strictEqual(mac('/Users/LEE/.ssh/authorized_keys'), null, 'home in another case');
assert.strictEqual(mac('/Users/LEE/Library/LaunchAgents/x.plist'), null, 'its Library too');
assert.strictEqual(mac('/Users/Jose\u0301/.ssh/x', '/Users/Jos\u00e9'), null, 'decomposed');
assert.strictEqual(mac('/Users/\u017fean/.ssh/x', '/Users/sean'), null, '\u017f as s, as APFS folds it');
assert.strictEqual(mac('/Users/WEI\u1e9e/.ssh/x', '/Users/wei\u00df'), null, '\u1e9e as \u00df, as lowercasing alone has it');
// a search of a folder holding home, named in another case
assert.strictEqual(P.coverOf(`${tmp}/w/a/USERS`, [`${tmp}/w`], { search: true, home: `${tmp}/w/a/Users/lee` }), null, 'a search holding home, in another case');
assert.strictEqual(mac('/Users/LEE/code/x.js'), '/Users', 'the rest of home, as before');
const nvim = q => (q === '/Users/lee/.config/nvim/init.lua' ? '/Users/lee/dotfiles/nvim/.config/nvim/init.lua' : q);   // ~/.config/nvim a link
assert.strictEqual(P.coverOf('/Users/LEE/dotfiles/nvim/.config/nvim/init.lua', ['/Users'], { realpath: nvim, home: '/Users/lee' }), null,
  'where a link deeper in leads, named in another case');
// Claude Code's own folder where the tab's CLAUDE_CONFIG_DIR puts it, a workspace's folder: never covered, as ~/.claude.
// The tab says where (claudeDir), as its environment has it: one not absolute, an empty one too, is from the tab's folder,
// as Claude Code reads it; one not said is the extension's own environment's
const ccAt = (tool, input, claudeDir, workdir = H) => P.decide({ tool, input, mode: 'default', workdir, claudeDir }, { workspaces: WS, valuesOf: on, home: H });
const CCF = `${H}/code/widgets/cc/settings.json`;
assert.strictEqual(ccAt('Write', { file_path: CCF }, `${H}/code/widgets/cc`), null, 'Claude Code\'s folder');
assert.strictEqual(ccAt('Write', { file_path: CCF }, undefined).from, `${H}/code`, 'not set: a folder as any other');
assert.strictEqual(ccAt('Grep', { pattern: 'x', path: `${H}/code/widgets` }, `${H}/code/widgets/cc`), null, 'a search reaching it');
assert.strictEqual(ccAt('Write', { file_path: CCF }, 'cc', `${H}/code/widgets`), null, 'one not absolute: from the tab\'s folder');
assert.strictEqual(ccAt('Write', { file_path: CCF }, 'cc').from, `${H}/code`, 'so not from another\'s');
assert.strictEqual(ccAt('Write', { file_path: `${H}/code/widgets/a.js` }, '', `${H}/code/widgets`), null, 'an empty one: the tab\'s folder itself');
fs.mkdirSync(`${H}/code/widgets/cc2`); fs.symlinkSync(`${H}/code/widgets/cc2`, `${tmp}/cc-link`);
assert.strictEqual(ccAt('Write', { file_path: `${H}/code/widgets/cc2/settings.json` }, `${tmp}/cc-link`), null, 'given through a link: where it leads');
fs.mkdirSync(`${H}/code/widgets/cc3`); fs.symlinkSync(`${H}/code/widgets/cc3`, `${tmp}/cc\u00e9`);
assert.strictEqual(ccAt('Write', { file_path: `${H}/code/widgets/cc3/settings.json` }, `${tmp}/cce\u0301`), null, 'decomposed: composed, as Claude Code reads it');
process.env.CLAUDE_CONFIG_DIR = `${H}/code/widgets/cc`;
assert.strictEqual(ccAt('Write', { file_path: CCF }, undefined), null, 'not said: the extension\'s own environment');
delete process.env.CLAUDE_CONFIG_DIR;
const cwd = process.cwd(); process.chdir(H);
assert.strictEqual(P.coverOf(`${H}/code/widgets/cc/x`, WS, { home: H, claudeDir: 'code/widgets/cc' }), `${H}/code`, 'coverOf alone: one not absolute is not taken');
process.chdir(cwd);
// a link of home's own makes where it leads home's own, a listed workspace too (`~/.repos` to `~/code`): a workspace
// listed inside it must not leave the rest uncovered, as with ~/.claude a link to a dotfiles repository and its
// plugins/marketplaces listed. Named without a dot, a link is not home's own
fs.symlinkSync(`${H}/code`, `${H}/.repos`); fs.symlinkSync(`${H}/code`, `${H}/repos`);
assert.strictEqual(P.coverOf(`${H}/code/widgets/a.js`, WS, { home: H }), null, 'a dot link to a listed workspace: it asks');
assert.strictEqual(P.coverOf(`${H}/.repos/widgets/a.js`, WS, { home: H }), null, 'named through it');
fs.unlinkSync(`${H}/.repos`);
assert.strictEqual(P.coverOf(`${H}/code/widgets/a.js`, WS, { home: H }), `${H}/code`, 'a link without a dot: as before');
fs.unlinkSync(`${H}/repos`);
{
  const H2 = path.join(tmp, 'dot2/home'), G = path.join(tmp, 'dot2/git');
  for (const d of ['dotfiles/claude/plugins/marketplaces/m', 'dotfiles/claude/hooks']) fs.mkdirSync(path.join(G, d), { recursive: true });
  fs.mkdirSync(H2, { recursive: true }); fs.symlinkSync(path.join(G, 'dotfiles/claude'), path.join(H2, '.claude'));
  const dot2 = (file_path) => P.decide({ tool: 'Write', input: { file_path }, mode: 'default', workdir: G }, { workspaces: [G, `${H2}/.claude/plugins/marketplaces`], valuesOf: on, home: H2 });
  assert.strictEqual(dot2(`${G}/dotfiles/claude/hooks/on-stop.sh`), null, 'a workspace listed inside where ~/.claude leads');
  assert.strictEqual(dot2(`${G}/dotfiles/claude/plugins/marketplaces/m/x.js`), null, 'and in it');
}
// home is read once per question, however many paths the question names
{
  const readdir = fs.readdirSync; let reads = 0;
  fs.readdirSync = (p, o) => { if (p === H) reads++; return readdir(p, o); };
  try { P.decide({ tool: 'Glob', input: { pattern: `${H}/code/widgets/*.js`, path: `${H}/code` }, mode: 'default', workdir: H, blockedPath: `${H}/code/widgets/a.js` }, { workspaces: WS, valuesOf: on, home: H }); }
  finally { fs.readdirSync = readdir; }
  assert.strictEqual(reads, 1, 'three paths, one read of home');
}
assert.strictEqual(P.describeAllowed('Edit', { file_path: `${H}/code/widgets/a.js` }, `${H}/code`, H), 'Edit ~/code/widgets/a.js — allowed (~/code)');
assert.strictEqual(P.describeAllowed('Bash', { command: 'x'.repeat(70) }, H, H), `Bash ${'x'.repeat(60)}… — allowed (~)`);
assert.strictEqual(P.describeAllowed('WebFetch', { url: 'https://a.test/' }, H, H), 'WebFetch https://a.test/ — allowed (~)');
assert.strictEqual(P.describeAllowed('Task', {}, H, H), 'Task — allowed (~)');
// home is ~ only where it is a whole path prefix
assert.strictEqual(P.describeAllowed('Bash', { command: 'ls /home/leeann && cat /home/lee/x "/home/lee" /mnt/home/lee/y' }, '/home/lee/code', '/home/lee'),
  'Bash ls /home/leeann && cat ~/x "~" /mnt/home/lee/y — allowed (~/code)');
assert.strictEqual(P.describeAllowed('Read', { file_path: '/home/leeann/a.txt' }, '/home/leeann', '/home/lee'), 'Read /home/leeann/a.txt — allowed (/home/leeann)');
assert.strictEqual(P.describeAllowed('Bash', { command: 'ls /a' }, '/a', ''), 'Bash ls /a — allowed (/a)', 'no home: nothing replaced');

// the host: the switches and the workspaces (note 108)
(async () => {
  const memOf = (init = {}) => { const d = { ...init }; return { get: k => d[k], update: async (k, v) => { d[k] = v; } }; };
  let t = 1000, asked = 0;
  const run = async id => { asked++; assert.strictEqual(id, 'gannet.workspaces'); return ['/git']; };
  const mem = memOf();
  const h = P.createPermissionsHost({ memento: mem, run, title: () => 'Acme AI Gateway', now: () => t });
  assert.deepStrictEqual(h.workspaces(), [], 'nothing before the first answer');
  await h.refresh(); assert.deepStrictEqual(h.workspaces(), ['/git']);
  await h.set('/git', 'push', false);
  assert.deepStrictEqual(mem.get('perch.permissions'), { '/git': { push: false } }, 'only what differs from the default');
  await h.set('/git', 'push', true); assert.deepStrictEqual(mem.get('perch.permissions'), {});
  assert.strictEqual(h.view('/git').all, null, 'defaults: mcpChange is off');
  await h.set('/git', 'all', true);
  assert.strictEqual(h.valuesOf('/git').mcpChange, true); assert.strictEqual(h.view('/git').all, true);
  await h.set('/git', 'read', false); assert.strictEqual(h.view('/git').all, null, 'rows differ: neither');
  await h.set('/git', 'all', false); assert.strictEqual(h.view('/git').all, false);
  assert.strictEqual(h.view('/git').title, 'Acme AI Gateway');
  assert.strictEqual(h.view('/git').rows.length, 10);
  assert(!h.view('/git').broken);
  // no Repos part: run throws, or answers nothing useful
  const bad = P.createPermissionsHost({ memento: memOf(), run: async () => { throw new Error('command not found'); }, title: () => 'Claude' });
  await bad.refresh(); assert.deepStrictEqual(bad.workspaces(), []);
  assert.strictEqual(bad.decide({ tool: 'Edit', input: { file_path: '/git/a/b.js' }, mode: 'default', workdir: '/git/a' }), null, 'no Repos part');
  // a store that cannot be read: every question asks, and the tab says so
  const broken = P.createPermissionsHost({ memento: memOf({ 'perch.permissions': 'garbage' }), run, title: () => 'Claude' });
  await broken.refresh();
  assert.strictEqual(broken.decide({ tool: 'Edit', input: { file_path: '/git/a/b.js' }, mode: 'default', workdir: '/git/a' }), null);
  assert.strictEqual(broken.view('/git').broken, true);
  assert.deepStrictEqual(broken.valuesOf('/git'), P.DEFAULTS, 'unreadable: the defaults');
  await broken.set('/git', 'push', false);
  assert.deepStrictEqual(broken.view('/git').broken, undefined);
  assert.strictEqual(broken.valuesOf('/git').push, false, 'the unreadable value is replaced by the one change');
  // stale: asked again in the background, not awaited; a failure keeps the last answer
  asked = 0; t += 11000;
  assert.deepStrictEqual(h.workspaces(), ['/git'], 'the old answer at once');
  assert.strictEqual(asked, 1, 'one call started');
  h.workspaces(); assert.strictEqual(asked, 1, 'at most one in flight');
  await h.refresh(); asked = 0; h.workspaces(); assert.strictEqual(asked, 0, 'fresh again');
  let fail = false, n = 0; t = 0;
  const flaky = P.createPermissionsHost({ memento: memOf(), run: async () => { n++; if (fail) throw new Error('x'); return ['/a']; }, title: () => 'Claude', now: () => t });
  await flaky.refresh(); fail = true; t = 20000; await flaky.refresh();
  assert.deepStrictEqual(flaky.workspaces(), ['/a'], 'a failed refresh keeps the last answer'); assert.strictEqual(n, 3, 'and is retried at once, being no answer');
  const p1 = flaky.refresh(); assert.strictEqual(flaky.refresh(), p1, 'one in flight: the same promise'); await p1;
  // the Repos part switched off live: its command is gone, so nothing is covered, and that is an answer like any other
  let gone = false, m = 0; t = 0;
  const off = P.createPermissionsHost({ memento: memOf(), run: async () => { m++; if (gone) throw new Error("command 'gannet.workspaces' not found"); return ['/a']; }, title: () => 'Claude', now: () => t });
  await off.refresh(); gone = true; t = 5000; await off.refresh();
  assert.deepStrictEqual(off.workspaces(), [], 'the Repos part switched off: nothing is covered');
  t = 12000; off.workspaces(); assert.strictEqual(m, 2, 'not asked again before that answer is stale');
  t = 16000; off.workspaces(); assert.strictEqual(m, 3, 'asked again once it is'); await off.refresh();

  // /tmp's folders, beyond the Repos list: reading and editing there without asking, nothing else (Sean, 2026-11-29:
  // "/tmp folder should be allowed without asking, right?")
  const inTmp = fs.mkdtempSync('/tmp/perm-scratch-');   // named as a tab names it: on a Mac /tmp is a link to /private/tmp
  process.on('exit', () => { fs.rmSync(inTmp, { recursive: true, force: true }); });
  fs.mkdirSync(path.join(inTmp, 'drafts')); fs.symlinkSync('/usr', path.join(inTmp, 'usr'));
  let tmpOn = true;
  const scratch = P.createPermissionsHost({ memento: memOf(), run: async () => [], title: () => 'Claude', tmp: () => tmpOn });
  await scratch.refresh();
  const inScratch = (tool, input, more = {}) => scratch.decide({ tool, input, mode: 'default', workdir: '/git/a', ...more });
  const draft = path.join(inTmp, 'drafts', 'a.svg');
  assert.deepStrictEqual(inScratch('Write', { file_path: draft }), { from: '/tmp', rows: ['edit'] }, 'a file in a folder in /tmp');
  assert.deepStrictEqual(inScratch('Edit', { file_path: `${inTmp}-new/b.js` }), { from: '/tmp', rows: ['edit'] }, 'in a folder of /tmp not made yet');
  assert.deepStrictEqual(inScratch('Read', { file_path: draft }), { from: '/tmp', rows: ['read'] });
  assert.deepStrictEqual(inScratch('Grep', { pattern: 'x', path: inTmp }), { from: '/tmp', rows: ['read'] }, 'a search of a folder in /tmp');
  assert.deepStrictEqual(inScratch('Write', { file_path: draft }, { blockedPath: draft }), { from: '/tmp', rows: ['edit'] }, 'held up on it, outside the working folders');
  assert.strictEqual(inScratch('Grep', { pattern: 'x', path: '/tmp' }), null, 'a search of all /tmp asks');
  assert.strictEqual(inScratch('Write', { file_path: `${inTmp}.txt` }), null, 'a file directly in /tmp asks');
  assert.deepStrictEqual(inScratch('Write', { file_path: '/tmp/.perm-dot/x' }), { from: '/tmp', rows: ['edit'] }, 'a dot folder of /tmp, as its other folders');
  assert.strictEqual(inScratch('Write', { file_path: path.join(inTmp, 'usr', 'x', 'y') }), null, 'a link out of /tmp asks');
  assert.strictEqual(inScratch('Bash', { command: 'ls' }, { workdir: path.join(inTmp, 'drafts') }), null, 'a tab working in /tmp: its commands ask');
  assert.strictEqual(inScratch('WebFetch', { url: 'https://example.com' }, { workdir: path.join(inTmp, 'drafts') }), null, 'and its web fetches');
  assert.strictEqual(inScratch('Write', { file_path: draft }, { mode: 'plan' }), null, 'Plan');
  tmpOn = false;
  assert.strictEqual(inScratch('Write', { file_path: draft }), null, 'switched off: asks, from the next question');
  const plain = P.createPermissionsHost({ memento: memOf(), run: async () => [], title: () => 'Claude' });
  await plain.refresh();
  assert.strictEqual(plain.decide({ tool: 'Write', input: { file_path: draft }, mode: 'default', workdir: '/git/a' }), null, 'a host not told: not covered');
  // the Repos part listing /tmp itself: that workspace's own switches decide, every row of them
  const listedTmp = P.createPermissionsHost({ memento: memOf({ 'perch.permissions': { '/tmp': { edit: false } } }), run: async () => ['/tmp'], title: () => 'Claude', tmp: () => true });
  await listedTmp.refresh();
  assert.strictEqual(listedTmp.decide({ tool: 'Write', input: { file_path: draft }, mode: 'default', workdir: '/git/a' }), null, 'its edit switch, off');
  assert.deepStrictEqual(listedTmp.decide({ tool: 'Bash', input: { command: 'ls' }, mode: 'default', workdir: path.join(inTmp, 'drafts') }), { from: '/tmp', rows: ['shell'] }, 'its shell switch, on');
})().catch(e => { console.error(e.stack || e.message); process.exit(1); });
