'use strict';
// The rules for what a workspace's switches allow, against a throwaway tree (note 710).
// a run that stops before it prints 'PERMISSIONS OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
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
assert.strictEqual(P.ROWS[8].label, 'Send, post or change in Jira, Confluence, Teams, …', 'named, not "them" (Sean, 2026-12-03)');
assert.deepStrictEqual(Object.keys(P.DEFAULTS).filter(k => !P.DEFAULTS[k]), [], 'a fresh install: every switch on (Sean, 2026-12-03)');

// which folders a workspace covers (note 710): its dot folders too (Sean, 2026-12-01: "do not exclude dot folders"),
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
// one with no wildcard searches the folder holding what it names, trailing slashes dropped, as Claude Code splits it
// (dirname and basename): `/git/w/` searches /git for `w`
assert.deepStrictEqual(P.rowsFor('Glob', { pattern: '/git/w/' }), { rows: ['read'], path: null, search: true, base: '/git' }, 'a trailing slash');
assert.deepStrictEqual(P.rowsFor('Glob', { pattern: '/git/w//' }), { rows: ['read'], path: null, search: true, base: '/git' }, 'two');
assert.deepStrictEqual(P.rowsFor('Glob', { pattern: '/' }), { rows: ['read'], path: null, search: true, base: '/' }, 'the root');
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
// a camelCase name's words are its humps, as toolSecrets' mcpKind splits them
assert.deepStrictEqual(P.rowsFor('mcp__ide__getDiagnostics', {}).rows, ['mcpRead']);
assert.deepStrictEqual(P.rowsFor('mcp__x__get_createUser', {}).rows, ['mcpChange']);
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
const cn = () => Object.fromEntries(P.CENTRAL_ROWS.map(id => [id, true]));   // the central switches, every one on
const ctx = { workspaces: WS, valuesOf: on, centralValues: cn };
assert.deepStrictEqual(P.decide({ tool: 'Edit', input: { file_path: `${H}/code/widgets/a.js` }, mode: 'default', workdir: `${H}/works` }, ctx), { from: `${H}/code`, rows: ['edit'] });
assert.strictEqual(P.decide({ tool: 'Edit', input: { file_path: `${H}/.ssh/id` }, mode: 'default', workdir: H }, { ...ctx, home: H }), null);
assert.strictEqual(P.decide({ tool: 'Edit', input: { file_path: `${H}/code/widgets/a.js` }, mode: 'plan', workdir: H }, ctx), null, 'Plan: nothing');
assert.deepStrictEqual(P.decide({ tool: 'mcp__ms365__send-email', input: {}, mode: 'default', workdir: `${H}/code/widgets` }, ctx), { from: 'everywhere', rows: ['mcpChange'] }, 'changing in MCP: on with the defaults; a central row, so no folder decides (note 710, split)');
assert.strictEqual(P.decide({ tool: 'mcp__ms365__send-email', input: {}, mode: 'default', workdir: `${H}/code/widgets` },
  { workspaces: WS, valuesOf: on, centralValues: () => ({ ...cn(), mcpChange: false }) }), null, 'off (the central switch): asks');
assert.strictEqual(P.decide({ tool: 'Bash', input: { command: 'git commit -m x && git push' }, mode: 'default', workdir: `${H}/code/widgets` },
  { workspaces: WS, valuesOf: () => ({ ...P.DEFAULTS, push: false }), centralValues: cn }), null, 'every kind needs its switch');
assert.deepStrictEqual(P.decide({ tool: 'Grep', input: { pattern: 'x', path: 'src' }, mode: 'default', workdir: `${H}/code/widgets` }, ctx).from, `${H}/code`, 'relative and missing paths');
assert.deepStrictEqual(P.decide({ tool: 'Bash', input: { command: 'ls' }, mode: 'default', workdir: '/elsewhere' }, ctx), { from: 'everywhere', rows: ['shell'] }, 'outside every workspace: Run shell commands is central, so no workspace is needed');
assert.strictEqual(P.decide({ tool: 'Bash', input: { command: 'ls' }, mode: 'default', workdir: H }, ctx).from, 'everywhere', 'the tab works in the workspace folder: still the central switch that decided');
assert.strictEqual(P.decide({ tool: 'Grep', input: { pattern: 'x' }, mode: 'default', workdir: `${H}/code/widgets` }, ctx).from, `${H}/code`, 'no path: the tab\'s folder');
assert.strictEqual(P.decide({ tool: 'Read', input: { file_path: `${H}/notes.txt` }, mode: 'default', workdir: H }, ctx), null, 'a loose file');
// the path Claude Code says a call is held up on (blockedPath) is covered too, as a named path, with the call's folder
// switches on there; a plain command needs only the coverage, and Run shell commands is the central one
const deleteOffIn = (ws) => (w) => ({ ...P.DEFAULTS, delete: w !== ws });
const heldBy = (command, blockedPath, valuesOf = on, centralValues = cn) => P.decide({ tool: 'Bash', input: { command }, mode: 'default', workdir: H, blockedPath }, { workspaces: WS, valuesOf, centralValues });
const held = (blockedPath, valuesOf) => heldBy('cat x', blockedPath, valuesOf);
assert.strictEqual(held(undefined).from, 'everywhere', 'none: a plain command needs only the central switch');
assert.strictEqual(held(`${H}/.ssh/id_rsa`).from, 'everywhere', 'held up on a dot folder of the workspace: as on its other folders; covered');
assert.strictEqual(held('/elsewhere/x'), null, 'held up on a path no workspace covers: asks');
assert.strictEqual(held(`${H}/code/widgets/a.js`).from, 'everywhere', 'held up on a covered path: allowed');
assert.strictEqual(held(`${H}/code/widgets/a.js`, deleteOffIn(`${H}/code`)).from, 'everywhere', 'a plain command: the folder\'s delete switch is not its');
assert.strictEqual(heldBy('rm x', undefined, deleteOffIn(`${H}/code`)).from, H, 'a delete, no path: the tab\'s folder decides, and it is covered by H');
assert.strictEqual(heldBy('rm x', `${H}/code/widgets/a.js`, deleteOffIn(`${H}/code`)), null, 'held up on a path whose workspace has the delete switch off');
assert.strictEqual(held(H), null, 'held up on a workspace folder as a whole: a named path, not a tab\'s folder');
assert.strictEqual(heldBy('cat x', `${H}/code/widgets/a.js`, on, () => ({ ...cn(), shell: false })), null, 'Run shell commands off: asks');
// a command held up on a path under home's own is never covered, with Run shell commands on
assert.strictEqual(P.decide({ tool: 'Bash', input: { command: 'cat ~/.ssh/id_rsa' }, mode: 'default', workdir: '/scratch', blockedPath: '~/.ssh/id_rsa' }, { workspaces: WS, valuesOf: on, centralValues: cn, home: H }), null, 'cat ~/.ssh/id_rsa still asks');
// the five central rows are decided by the central switches, whatever the tab's folder (note 710, "Per copy, central, and this tab")
{
  const dec = (tool, input, { workdir = '/scratch', valuesOf = on, centralValues = cn, blockedPath } = {}) =>
    P.decide({ tool, input, mode: 'default', workdir, blockedPath }, { workspaces: ['/git'], valuesOf, centralValues, home: H });
  const every = rows => ({ from: 'everywhere', rows });
  assert.deepStrictEqual(P.FOLDER_ROWS, ['read', 'edit', 'delete', 'commit', 'push']);
  assert.deepStrictEqual(P.CENTRAL_ROWS, ['shell', 'web', 'mcpRead', 'mcpChange', 'agents']);
  assert.deepStrictEqual(dec('WebFetch', { url: 'https://acme.test' }), every(['web']), 'the web from a tab in no workspace');
  assert.strictEqual(dec('WebFetch', { url: 'https://acme.test' }, { centralValues: () => ({ ...cn(), web: false }) }), null, 'the web off: asks');
  assert.deepStrictEqual(dec('Task', {}, { workdir: '/git' }), every(['agents']), 'sub-agents');
  assert.strictEqual(dec('Task', {}, { centralValues: () => ({ ...cn(), agents: false }) }), null, 'sub-agents off: asks');
  assert.deepStrictEqual(dec('mcp__ms365__send-email', {}, { workdir: '/git', valuesOf: () => ({ ...P.DEFAULTS, mcpChange: false }) }), every(['mcpChange']), 'the folder\'s own mcpChange is not the one');
  assert.strictEqual(dec('WebFetch', {}, { centralValues: () => ({ ...cn(), web: 'yes' }) }), null, 'only true is on');
  assert.strictEqual(P.decide({ tool: 'WebFetch', input: {}, mode: 'default', workdir: '/git' }, { workspaces: ['/git'], valuesOf: on }), null, 'no central values given: asks');
  // a command
  assert.deepStrictEqual(dec('Bash', { command: 'ls' }), every(['shell']), 'a plain command anywhere');
  assert.strictEqual(dec('Bash', { command: 'ls' }, { blockedPath: '~/.ssh/id_rsa' }), null, 'held up on home\'s own: asks');
  assert.deepStrictEqual(dec('Bash', { command: 'ls' }, { blockedPath: '/git/widgets/a' }), every(['shell']), 'held up on a covered path: allowed');
  assert.strictEqual(dec('Bash', { command: 'ls' }, { blockedPath: '/git/widgets/a', centralValues: () => ({ ...cn(), shell: false }) }), null, 'Run shell commands off: asks');
  const push = (o) => dec('Bash', { command: 'git push' }, { workdir: '/git/widgets', ...o });
  assert.deepStrictEqual(push(), { from: '/git', rows: ['shell', 'push'] }, 'a push needs both, the folder named');
  assert.strictEqual(push({ centralValues: () => ({ ...cn(), shell: false }) }), null, 'the central shell off');
  assert.strictEqual(push({ valuesOf: () => ({ ...P.DEFAULTS, push: false }) }), null, 'the folder\'s push off');
  assert.strictEqual(dec('Bash', { command: 'git push' }, { workdir: '/scratch' }), null, 'a push from where no workspace covers: asks');
  // Agentic Works' copies go by the central mcpRead
  const copyHome = path.join(tmp, 'aw5/home');
  fs.mkdirSync(path.join(copyHome, '.chirp/chats'), { recursive: true }); fs.writeFileSync(path.join(copyHome, '.chirp/chats/x.teams'), 'x');
  const rd = (o) => P.decide({ tool: 'Read', input: { file_path: '~/.chirp/chats/x.teams' }, mode: 'default', workdir: '/git/widgets' }, { workspaces: ['/git'], valuesOf: () => ({ ...P.DEFAULTS, mcpRead: false }), home: copyHome, ...o });
  assert.deepStrictEqual(rd({ centralValues: cn }), every(['mcpRead']), 'central on, the workspace\'s off: allowed');
  assert.strictEqual(rd({ centralValues: () => ({ ...cn(), mcpRead: false }) }), null, 'central off: asks');
}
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
  const bash = (valuesOf) => P.decide({ tool: 'Bash', input: { command }, mode: 'default', workdir: `${H}/code/widgets` }, { workspaces: WS, valuesOf, centralValues: cn });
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
const inWork = (tool, input, workdir = `${LEE}/code`, home = LEE) => P.decide({ tool, input, mode: 'default', workdir }, { workspaces: [WORK], valuesOf: on, centralValues: cn, home });
assert.strictEqual(inWork('Edit', { file_path: `${LEE}/.ssh/authorized_keys` }), null, 'a dot folder of a home that a workspace holds');
assert.strictEqual(inWork('Edit', { file_path: `${LEE}/.ssh/authorized_keys` }, `${LEE}/code`, `${tmp}/lee-link`), null, 'home given through a link');
assert.strictEqual(inWork('Grep', { pattern: 'x', path: LEE }, `${LEE}/code`, `${tmp}/lee-link`), null, 'so given, a search of where it lands');
assert.strictEqual(inWork('Bash', { command: 'rm x' }, `${LEE}/.config/app`), null, 'a tab working in one: a delete there asks (a plain command no longer needs a folder)');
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
const search = (tool, input, workspaces = WS) => P.decide({ tool, input, mode: 'default', workdir: `${H}/code/widgets` }, { workspaces, valuesOf: on, centralValues: cn, home: H });
assert.strictEqual(search('Grep', { pattern: 'x', path: `${H}/code` }), null, 'Grep over a listed workspace');
assert.strictEqual(search('Grep', { pattern: 'x', path: '~/code' }), null, 'named from ~');
assert.strictEqual(search('LS', { path: `${H}/code` }), null, 'LS too');
assert.strictEqual(search('Glob', { pattern: '*.js', path: `${H}/code` }), null, 'Glob too');
assert.strictEqual(search('Grep', { pattern: 'x', path: `${H}/code` }, [H, `${H}/code/widgets`]), null, 'over a folder holding one');
assert.strictEqual(search('Grep', { pattern: 'x', path: `${H}/code/widgets` }).from, `${H}/code`, 'a folder holding none');
// a search naming no path searches the tab's folder, so it is judged as the same search naming it: from a workspace
// folder itself it reaches that workspace's loose files, and any workspace listed inside it
const bare = (tool, input, workdir, workspaces = WS) => P.decide({ tool, input, mode: 'default', workdir }, { workspaces, valuesOf: on, centralValues: cn, home: path.join(tmp, 'nobody') });
assert.strictEqual(bare('Grep', { pattern: 'x' }, H), null, 'from a workspace folder itself');
assert.strictEqual(bare('LS', {}, `${H}/code`), null, 'from a nested workspace folder itself');
assert.strictEqual(bare('Glob', { pattern: '**/*.js' }, WORK, [WORK]), null, 'from one holding no other workspace');
assert.strictEqual(bare('Grep', { pattern: 'x', path: `${H}/code/gone` }, `${H}/code/widgets`), null, 'a folder not there, directly in a workspace, named');
assert.strictEqual(bare('Grep', { pattern: 'x' }, `${H}/code/gone`), null, 'the same folder as the tab\'s, not named: the same answer');
assert.strictEqual(bare('Bash', { command: 'rm x' }, H).from, H, 'a command from a workspace folder itself, as before: it is no search (a delete, which needs the folder)');
// a search of home, or of a folder holding it, asks whichever workspace holds home: it would reach ~/.ssh
const homeIn = (tool, input, workdir = `${LEE}/code`) => P.decide({ tool, input, mode: 'default', workdir }, { workspaces: [WORK], valuesOf: on, centralValues: cn, home: LEE });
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
assert.strictEqual(search('Glob', { pattern: `${H}/code/widgets/` }), null, 'no wildcard and a trailing slash: a search of ~/code for widgets');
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
const writes = (tool, input, blockedPath, valuesOf = on) => P.decide({ tool, input, mode: 'default', workdir: `${H}/code/widgets`, blockedPath }, { workspaces: WS, valuesOf, centralValues: cn, home: H });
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
  const stow = (file_path, workspaces = [SH]) => P.decide({ tool: 'Write', input: { file_path }, mode: 'default', workdir: D }, { workspaces, valuesOf: on, centralValues: cn, home: SH });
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
  // left as before 1.1.25 (note 710, Still open): a link deeper in to plain names, named by the repository's path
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
const ccAt = (tool, input, claudeDir, workdir = H) => P.decide({ tool, input, mode: 'default', workdir, claudeDir }, { workspaces: WS, valuesOf: on, centralValues: cn, home: H });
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
  const dot2 = (file_path) => P.decide({ tool: 'Write', input: { file_path }, mode: 'default', workdir: G }, { workspaces: [G, `${H2}/.claude/plugins/marketplaces`], valuesOf: on, centralValues: cn, home: H2 });
  assert.strictEqual(dot2(`${G}/dotfiles/claude/hooks/on-stop.sh`), null, 'a workspace listed inside where ~/.claude leads');
  assert.strictEqual(dot2(`${G}/dotfiles/claude/plugins/marketplaces/m/x.js`), null, 'and in it');
}
// home is read once per question, however many paths the question names
{
  const readdir = fs.readdirSync; let reads = 0;
  fs.readdirSync = (p, o) => { if (p === H) reads++; return readdir(p, o); };
  try { P.decide({ tool: 'Glob', input: { pattern: `${H}/code/widgets/*.js`, path: `${H}/code` }, mode: 'default', workdir: H, blockedPath: `${H}/code/widgets/a.js` }, { workspaces: WS, valuesOf: on, centralValues: cn, home: H }); }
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

// Agentic Works' copies (note 710; Sean, 2026-12-03: "chat, jira, github, etc with the pattern should all allow by
// default"): what its parts write under home for a Claude tab to read, read without asking by "Read from Jira,
// Confluence, Teams, …" of the tab's workspace, and in a tab no workspace holds. Only reading, only those files
{
  const HA = path.join(tmp, 'aw/home'), CODE = path.join(HA, 'code'), TAB = path.join(CODE, 'widgets');
  const file = (rel) => { const p = path.join(HA, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 'x'); return p; };
  const COPIES = ['.chirp/current.teams', '.chirp/chats/Mia Lee 0a1b2c.teams', '.chirp/channels/Acme Works › General 3c4d5e.teams',
    '.jay/current.jira', '.jay/current.confluence', '.jay/issues/ACME-12.jira', '.jay/pages/Team notes-1234.confluence',
    '.cache/agentic-works/repo-pages/current-pr.md', '.cache/agentic-works/repo-pages/current-commit.md',
    '.cache/agentic-works/repo-pages/acme/widgets/pr-12.md', '.cache/agentic-works/repo-pages/acme/.github/commit-0123456789ab.md',
    '.cache/agentic-works/email/current.email', '.cache/agentic-works/email/threads/Nightly job failed 0a1b2c.email',
    // the new places (note 131), the lists of what needs him (note 630) at the top beside the current files
    ...['teams', 'jira', 'confluence', 'email'].map((k) => `.cache/agentic-works/current.${k}`),
    '.cache/agentic-works/current-pr.md', '.cache/agentic-works/current-commit.md',
    '.cache/agentic-works/needs-you.teams', '.cache/agentic-works/needs-you.email', '.cache/agentic-works/chat-names.teams',
    '.cache/agentic-works/copies/teams/chats/Mia Lee 0a1b2c.teams', '.cache/agentic-works/copies/teams/channels/Acme Works › General 3c4d5e.teams',
    '.cache/agentic-works/copies/jira/issues/ACME-12.jira', '.cache/agentic-works/copies/jira/pages/Team notes-1234.confluence',
    '.cache/agentic-works/copies/email/threads/Nightly job failed 0a1b2c.email',
    '.cache/agentic-works/copies/repos/acme/widgets/pr-12.md', '.cache/agentic-works/copies/repos/acme/.github/commit-0123456789ab.md'];
  for (const c of COPIES) file(c);
  const chat = path.join(HA, COPIES[1]);
  fs.mkdirSync(TAB, { recursive: true });
  const ask = (tool, input, { workdir = TAB, workspaces = [CODE], valuesOf = on, centralValues = cn, mode = 'default', blockedPath } = {}) =>
    P.decide({ tool, input, mode, workdir, blockedPath }, { workspaces, valuesOf, centralValues, home: HA });
  const yes = { from: 'everywhere', rows: ['mcpRead'] };
  for (const c of COPIES) assert.deepStrictEqual(ask('Read', { file_path: path.join(HA, c) }), yes, c);
  assert.deepStrictEqual(ask('Read', { file_path: '~/.chirp/chats/Mia Lee 0a1b2c.teams' }), yes, 'named from ~');
  assert.deepStrictEqual(ask('Grep', { pattern: 'Mia', path: chat }), yes, 'a search of one copy');
  assert.deepStrictEqual(ask('Grep', { pattern: 'amber.?relay', path: '~/.cache/agentic-works/chat-names.teams', '-i': true, output_mode: 'content' }), yes, 'the search skill\x27s look at the chat names (note 242)');
  // listing the folders they are in: names only
  assert.deepStrictEqual(ask('Glob', { pattern: `${HA}/.chirp/chats/*0a1b2c*` }), yes, 'a Glob from their folder');
  assert.deepStrictEqual(ask('Glob', { pattern: '**/pr-*.md', path: `${HA}/.cache/agentic-works/repo-pages` }), yes, 'a Glob in it');
  assert.deepStrictEqual(ask('LS', { path: `${HA}/.jay` }), yes, 'a listing');
  assert.deepStrictEqual(ask('LS', { path: `${HA}/.cache/agentic-works/email/threads` }), yes, 'a listing of the email copies');
  // the switch, and a tab no workspace holds
  assert.strictEqual(ask('Read', { file_path: chat }, { centralValues: () => ({ ...cn(), mcpRead: false }) }), null, 'Read from Jira, Confluence, Teams, … off (the central one): asks');
  for (const k of ['teams', 'email']) {
    const list = path.join(HA, `.cache/agentic-works/needs-you.${k}`);
    assert.strictEqual(ask('Read', { file_path: list }, { centralValues: () => ({ ...cn(), mcpRead: false }) }), null, `needs-you.${k}: the central switch decides it too`);
  }
  assert.deepStrictEqual(ask('Read', { file_path: chat }, { valuesOf: () => ({ ...P.DEFAULTS, mcpRead: false }) }), yes, "the workspace's own value of it decides nothing any more");
  assert.deepStrictEqual(ask('Read', { file_path: chat }, { valuesOf: () => ({ ...P.DEFAULTS, read: false }) }), yes, 'Read files and search them is not the one');
  assert.deepStrictEqual(ask('Read', { file_path: chat }, { workdir: path.join(tmp, 'aw') }), yes, 'a tab no workspace holds');
  assert.strictEqual(ask('Read', { file_path: chat }, { mode: 'plan' }), null, 'Plan: nothing');
  assert.strictEqual(P.describeAllowed('Read', { file_path: chat }, 'everywhere', HA), 'Read ~/.chirp/chats/Mia Lee 0a1b2c.teams — allowed (everywhere)');
  // what is not a copy still asks: another file there, a copy's name elsewhere, one not there, a search of a whole
  // folder (it reads every file in it), writing one, and a listing that reaches out
  for (const rel of ['.jay/seen.json', '.jay/cache/c.json', '.chirp/token.json', '.chirp/chats/notes.txt', '.chirp/old.teams', '.ssh/id.teams',
    '.cache/agentic-works/repo-pages/acme/pr-1.md', '.cache/agentic-works/other/current-pr.md',
    '.cache/agentic-works/other/current.email', '.cache/agentic-works/email/threads/notes.txt', '.cache/agentic-works/email/old.email',
    '.cache/agentic-works/copies/teams/chats/x.txt', '.cache/agentic-works/handoff/s-1.md', '.cache/agentic-works/pr-origin.log',
    '.cache/agentic-works/copies/teams/old.teams', '.cache/agentic-works/copies/jira/issues/x.confluence', '.cache/agentic-works/copies/jira/pages/x.jira',
    '.cache/agentic-works/copies/repos/acme/pr-1.md', '.cache/agentic-works/copies/repos/acme/widgets/notes.md', '.cache/agentic-works/copies/email/threads/x.jira',
    // a list's name no part writes; and the lists where a build from before wrote them, which asked then too
    '.cache/agentic-works/needs-you.jira', '.cache/agentic-works/chat-names.email', '.chirp/needs-you.teams', '.cache/agentic-works/email/needs-you.email']) {
    assert.strictEqual(ask('Read', { file_path: file(rel) }), null, rel);
  }
  assert.strictEqual(ask('Read', { file_path: `${HA}/.chirp/chats/not there.teams` }), null, 'not there');
  assert.strictEqual(ask('Grep', { pattern: 'x', path: `${HA}/.chirp/chats` }), null, 'a search of their folder');
  fs.mkdirSync(`${HA}/.chirp/chats/folder.teams`);
  assert.strictEqual(ask('Grep', { pattern: 'x', path: `${HA}/.chirp/chats/folder.teams` }), null, 'a folder named as a copy');
  assert.strictEqual(ask('Grep', { pattern: 'x' }, { workdir: `${HA}/.chirp/chats` }), null, 'a search from a tab working there');
  for (const tool of ['Edit', 'Write']) assert.strictEqual(ask(tool, { file_path: chat, old_string: 'x', new_string: 'y', content: 'y' }), null, tool);
  assert.strictEqual(ask('Glob', { pattern: `${HA}/.ssh/*`, path: `${HA}/.chirp` }), null, 'a Glob whose pattern leaves their folders');
  assert.strictEqual(ask('LS', { path: `${HA}/.chirp/../.ssh` }), null, 'a listing that climbs out');
  assert.strictEqual(ask('LS', { path: `${HA}/.cache/agentic-works` }), null, 'the folder above');
  // a pattern with no wildcard searches the folder holding what it names, as Claude Code splits it: `~/.jay/` is a
  // search of home for `.jay`
  for (const p of [`${HA}/.jay/`, `${HA}/./.jay/`, `${HA}/.jay//`, '~/.chirp/']) assert.strictEqual(ask('Glob', { pattern: p }), null, p);
  // a link reads nothing else: one planted among them, to a file or a folder, a hard link, and their folder a link
  fs.symlinkSync(file('.ssh/key.teams'), `${HA}/.chirp/chats/key.teams`);
  fs.symlinkSync(`${HA}/.ssh`, `${HA}/.jay/keys`);
  fs.linkSync(`${HA}/.ssh/id.teams`, `${HA}/.chirp/chats/hard.teams`);
  assert.strictEqual(ask('Read', { file_path: `${HA}/.chirp/chats/key.teams` }), null, 'a link to a file');
  assert.strictEqual(ask('LS', { path: `${HA}/.jay/keys` }), null, 'a link to a folder');
  assert.strictEqual(ask('Read', { file_path: `${HA}/.chirp/chats/hard.teams` }), null, 'a hard link');
  // the same in the new places
  const NEW = `${HA}/.cache/agentic-works/copies`;
  fs.symlinkSync(`${HA}/.ssh/key.teams`, `${NEW}/teams/chats/key.teams`);
  fs.symlinkSync(`${HA}/.ssh`, `${NEW}/jira/keys`);
  fs.linkSync(`${HA}/.ssh/id.teams`, `${NEW}/teams/chats/hard.teams`);
  assert.strictEqual(ask('Read', { file_path: `${NEW}/teams/chats/key.teams` }), null, 'a link to a file, new place');
  assert.strictEqual(ask('LS', { path: `${NEW}/jira/keys` }), null, 'a link to a folder, new place');
  assert.strictEqual(ask('Read', { file_path: `${NEW}/teams/chats/hard.teams` }), null, 'a hard link, new place');
  assert.deepStrictEqual(ask('LS', { path: NEW }), yes, 'a listing of the new copies folder');
  assert.deepStrictEqual(ask('LS', { path: `${NEW}/repos/acme/widgets` }), yes, 'a listing inside it');
  {
    const HB = path.join(tmp, 'aw2/home');
    fs.mkdirSync(path.join(HB, '.ssh'), { recursive: true }); fs.writeFileSync(path.join(HB, '.ssh/id.teams'), 'x');
    fs.mkdirSync(path.join(HB, '.chirp')); fs.symlinkSync(path.join(HB, '.ssh'), path.join(HB, '.chirp/chats'));
    assert.strictEqual(P.decide({ tool: 'Read', input: { file_path: `${HB}/.chirp/chats/id.teams` }, mode: 'default', workdir: HB }, { workspaces: [], valuesOf: on, centralValues: cn, home: HB }), null, 'their folder a link');
  }
  // what Claude Code says the call is held up on is one too, else it asks
  assert.deepStrictEqual(ask('Read', { file_path: chat }, { blockedPath: chat }), yes, 'held up on the copy');
  assert.deepStrictEqual(ask('LS', { path: `${HA}/.jay` }, { blockedPath: `${HA}/.jay` }), yes, 'held up on their folder');
  assert.strictEqual(ask('Read', { file_path: chat }, { blockedPath: `${HA}/.ssh/id.teams` }), null, 'held up on something else');
}
// the workspace holding the tab's folder decides, wherever in it the tab works: in a folder a link among home's own
// leads to (a dotfiles repository), in Claude Code's folder, in home's own when home is listed, listed in another case
{
  const HD = path.join(tmp, 'aw4/home'), GIT = path.join(tmp, 'aw4/git'), DOT = path.join(GIT, 'dotfiles'), WID = path.join(GIT, 'widgets');
  fs.mkdirSync(path.join(HD, '.jay'), { recursive: true }); fs.writeFileSync(path.join(HD, '.jay/current.jira'), 'x');
  fs.mkdirSync(path.join(HD, '.config/app'), { recursive: true }); fs.mkdirSync(DOT, { recursive: true }); fs.mkdirSync(WID);
  fs.symlinkSync(DOT, path.join(HD, '.dotfiles'));
  fs.symlinkSync(path.join(tmp, 'aw4/nowhere'), path.join(tmp, 'aw4/dangling'));
  // no workspace holds the copies' reading any more: the central switch decides in a tab anywhere, so where a link among
  // home leads, Claude Code's folder, home's own listed, or a workspace in another case change nothing
  const off = () => ({ ...P.DEFAULTS, mcpRead: false });
  const yes = { from: 'everywhere', rows: ['mcpRead'] };
  const copy = (workdir, workspaces, valuesOf, claudeDir, centralValues = cn) =>
    P.decide({ tool: 'Read', input: { file_path: '~/.jay/current.jira' }, mode: 'default', workdir, claudeDir }, { workspaces, valuesOf, centralValues, home: HD });
  for (const [workdir, workspaces, claudeDir, why] of [
    [DOT, [GIT], undefined, 'a folder ~/.dotfiles leads to'], [WID, [GIT], WID, "Claude Code's folder there"],
    [path.join(HD, '.config/app'), [HD], undefined, "home's own, with home listed"], [WID, [GIT.toUpperCase()], undefined, 'a workspace listed in another case'],
    [path.join(tmp, 'aw4'), [GIT], undefined, 'a tab no workspace holds'],
  ]) {
    assert.deepStrictEqual(copy(workdir, workspaces, off, claudeDir), yes, `${why}: the workspace's own switch off decides nothing`);
    assert.strictEqual(copy(workdir, workspaces, on, claudeDir, () => ({ ...cn(), mcpRead: false })), null, `${why}: the central switch off asks`);
  }
  assert.deepStrictEqual(copy(path.join(tmp, 'aw4/dangling'), [GIT], on), yes, 'a tab folder that does not resolve: the central switch decides, no folder');
}

// a copy's own values over its workspace's (note 710, "Per copy, central, and this tab")
{
  const HC = path.join(tmp, 'pc/home');
  fs.mkdirSync(HC, { recursive: true });
  const g = (workspaces, values, copies, extra = {}) => (req) => P.decide({ mode: 'default', workdir: '/git/widgets', claudeDir: '/no/claude', ...req },
    { workspaces, valuesOf: w => values[w] || on(), centralValues: cn, copyValues: () => copies, home: HC, ...extra });
  const push = { tool: 'Bash', input: { command: 'git push' } };
  const edit = { tool: 'Edit', input: { file_path: '/git/widgets/a.js' } };
  let d = g(['/git'], { '/git': on() }, { '/git/widgets': { push: false } });
  assert.deepStrictEqual(d(edit), { from: '/git', rows: ['edit'] }, 'a row the copy has no value for: its workspace\'s');
  assert.strictEqual(d(push), null, 'the copy\'s push off asks');
  assert.strictEqual(d({ ...push, workdir: '/git/other' }).from, '/git', 'another folder of the workspace: the workspace\'s');
  d = g(['/git'], { '/git': { ...on(), push: false } }, { '/git/widgets': { push: true } });
  assert.strictEqual(d(push).from, 'this copy', 'the copy turns on what its workspace has off');
  assert.strictEqual(d({ ...push, workdir: '/git/other' }), null);
  d = g(['/git'], { '/git': on() }, { '/git/widgets': { push: false }, '/git/widgets/sub': { push: true } });
  assert.strictEqual(d({ ...push, workdir: '/git/widgets/sub' }).from, 'this copy', 'a copy in a copy: the deepest');
  assert.strictEqual(d(push), null);
  d = g(['/git', '/git/widgets/ws'], { '/git': on(), '/git/widgets/ws': { ...on(), push: false } }, { '/git/widgets': { push: true } });
  assert.strictEqual(d({ ...push, workdir: '/git/widgets/ws' }), null, 'a workspace deeper than the copy decides');
  d = g(['/git'], {}, { '/scratch/tool': {} });
  assert.strictEqual(d({ tool: 'Edit', input: { file_path: '/scratch/tool/a' } }), null, 'a copy in no workspace, no value: covers nothing');
  d = g(['/git'], {}, { '/scratch/tool': { edit: true } });
  assert.strictEqual(d({ tool: 'Edit', input: { file_path: '/scratch/tool/a' } }).from, 'this copy');
  assert.strictEqual(d({ tool: 'Edit', input: { file_path: '/scratch/tool/a' }, workdir: '/scratch/tool' }).from, 'this copy');
  assert.strictEqual(d({ tool: 'Read', input: { file_path: '/scratch/tool/a' } }), null, 'a row it has no value for: asks');
  d = g([], {}, { [`${HC}/.ssh/x`]: { edit: true } });
  assert.strictEqual(d({ tool: 'Edit', input: { file_path: `${HC}/.ssh/x/a` } }), null, 'home\'s own is never held by a copy');
  d = g(['/git'], { '/git': on() }, { '/git/widgets': { edit: false } });
  assert.strictEqual(d({ tool: 'Bash', input: { command: 'cat /x' }, blockedPath: '/git/widgets/a' , workdir: '/git/widgets' }).from, 'everywhere', 'blocked path in a copy, no folder row needed');
  assert.strictEqual(d({ tool: 'Bash', input: { command: 'rm /git/widgets/a' }, blockedPath: '/git/widgets/a' }).from, '/git', 'delete: the copy has no value for it, the workspace\'s decides');
  d = g(['/git'], { '/git': on() }, { '/git/widgets': { delete: false } });
  assert.strictEqual(d({ tool: 'Bash', input: { command: 'rm a' }, blockedPath: '/git/widgets/a' }), null, 'a blocked path in a copy with the kind off');
  d = g(['/'], { '/': on() }, { '/git/widgets': { edit: false } });
  assert.strictEqual(d({ tool: 'Grep', input: { pattern: 'x', path: '/git' }, workdir: '/git' }).from, '/', 'a search of a folder holding a copy: read has no own value');
  d = g(['/'], { '/': on() }, { '/git/widgets': { read: false } });
  assert.strictEqual(d({ tool: 'Grep', input: { pattern: 'x', path: '/git' }, workdir: '/git' }), null, 'a search reaching a copy with read off asks');
  // a search of a copy meets the same guards as any search: what coverOf refuses, a copy's value does not let through
  const grep = p => ({ tool: 'Grep', input: { pattern: 'x', path: p }, workdir: p });
  const CP = path.join(tmp, 'pc/copy');
  fs.mkdirSync(path.join(CP, 'ws'), { recursive: true });
  d = g([], {}, { [CP]: { read: true } });
  assert.strictEqual(d(grep(CP)).from, 'this copy', 'a plain search of a copy');
  d = g([`${CP}/ws`], { [`${CP}/ws`]: { ...on(), read: false } }, { [CP]: { read: true } });
  assert.strictEqual(d(grep(CP)), null, 'a workspace inside the copy, read off there');
  d = g([], {}, { [CP]: { read: true } });
  assert.strictEqual(d({ ...grep(CP), claudeDir: `${CP}/.cfg` }), null, "Claude Code's folder inside the copy");
  d = g([], {}, { [path.dirname(HC)]: { read: true } });
  assert.strictEqual(d(grep(path.dirname(HC))), null, 'a copy holding home: the search reaches ~/.ssh');
  // on a disk that ignores case a copy's folder is found in any case
  const same = p => p;
  d = g(['/git'], { '/git': on() }, { '/Git/Widgets': { push: false } }, { realpath: same });
  assert.strictEqual(d(push), null, 'a copy named in another case: its off still holds');
  d = g(['/git'], { '/git': { ...on(), push: false } }, { '/Git/Widgets': { push: true } }, { realpath: same });
  assert.strictEqual(d(push).from, 'this copy', 'and its on');
  const hc = P.holdersOf('/git/widgets/sub/a', ['/git'], { '/git/widgets': {}, '/git/widgets/sub': {}, '/git/x': {} }, { home: HC });
  assert.deepStrictEqual(hc, { copies: ['/git/widgets/sub', '/git/widgets'], workspace: '/git' }, 'deepest first');
}

// a command's delete, commit and push are judged in the folder it works in (note 710, "Per copy, central, and this tab")
{
  const HF = path.join(tmp, 'cf/home');
  fs.mkdirSync(HF, { recursive: true });
  const cf = (command, workdir = '/git') => P.commandFolders(command, workdir, HF);
  const known = dirs => ({ dirs, unknown: false });
  assert.deepStrictEqual(cf('cd /git/widgets && git push'), { push: known(['/git/widgets']) });
  assert.deepStrictEqual(cf('git -C ../widgets commit -m x', '/git/other'), { commit: known(['/git/widgets']) });
  assert.deepStrictEqual(cf('cd sub && rm a'), { delete: known(['/git/sub']) }, 'relative to the tab\'s folder');
  assert.deepStrictEqual(cf('cd ~/code && rm a'), { delete: known([`${HF}/code`]) }, '~ from home');
  assert.deepStrictEqual(cf('cd && rm a'), { delete: known([HF]) }, 'cd alone: home');
  assert.deepStrictEqual(cf('cd "/git/my dir" && git push'), { push: known(['/git/my dir']) }, 'quoted');
  assert.deepStrictEqual(cf('git push'), { push: { dirs: ['/git'], unknown: true } }, 'no folder named: the tab\'s, but the shell may be elsewhere');
  assert.deepStrictEqual(cf('ls'), {}, 'no delete, commit or push');
  assert.deepStrictEqual(cf('cd /git/a && git push && cd /git/b && git push'), { push: known(['/git/a', '/git/b']) });
  assert.deepStrictEqual(cf('cd /git/a && git commit -m x && git -C /git/b push'), { commit: known(['/git/a']), push: known(['/git/b']) });
  for (const c of ['cd $D && git push', 'cd "$D" && git push', 'cd `pwd` && git push', 'cd - && git push', 'pushd x && git push',
    'popd && git push', 'git --git-dir=/x/.git push', 'git --work-tree /x push', 'GIT_DIR=/x/.git git push', 'git -C $D push',
    'cd /git/a && eval "$X" && git push', 'cd /git/a && $(cd /x) && git push', '(cd /x && git push)', 'cd /git/a && bash -c "cd /x && git push"',
    'cd /git/a && env -C /x git push', 'cd /git/a && ls | xargs rm', 'cd ~other && rm a', 'cd /git/a* && rm a', 'cat <<EOF\ncd /x\nEOF\ngit push',
    'cd /git/a && git -c alias.p=push p', 'cd /git/a && sudo rm a', 'if cd /git/a; then git push; fi']) {
    const out = cf(c);
    assert.ok(Object.keys(out).length && Object.values(out).every(k => k.unknown), `not read, so unknown: ${c}`);
  }
  // a cd that may not have run leaves either folder possible
  assert.deepStrictEqual(cf('cd /git/a; git push'), { push: { dirs: ['/git', '/git/a'], unknown: true } }, 'cd /git/a may fail: the tab\'s folder too');
  assert.deepStrictEqual(cf('cd /git/a && ls; git push'), { push: { dirs: ['/git/a', '/git'], unknown: true } }, 'after ;, the cd may have failed');
  // `a || cd x && b` is `(a || cd x) && b`: when a succeeds the cd is skipped
  for (const [c, must] of [['true || cd /git/a && git push', '/git'], ['git status || cd /git/a && git push', '/git'],
    ['cd /git/a && git push || cd /git/b && git push', '/git/a'], ['cd /git/c; true || cd /git/a && git push', '/git']]) {
    const { push } = cf(c);
    assert.ok(push.unknown && push.dirs.includes(must), `a cd after || may be skipped: ${c} → ${JSON.stringify(push)}`);
  }
  assert.deepStrictEqual(cf('true || ls; cd /git/a && git push'), { push: known(['/git/a']) }, '; ends the || list');
  // a line break after ||, &&, | or |& (or a backslash one) continues the list; it ends nothing
  for (const c of ['true ||\ncd /git/a && git push', 'true ||\n\n  cd /git/a && git push', 'true || # why\ncd /git/a && git push',
    'true || \\\ncd /git/a && git push', 'true |\ncd /git/a && git push', 'true |&\ncd /git/a && git push']) {
    const { push } = cf(c);
    assert.ok(push.unknown && push.dirs.includes('/git'), `a line break after an operator continues: ${JSON.stringify(c)} → ${JSON.stringify(push)}`);
  }
  assert.deepStrictEqual(cf('cd /git/a &&\ngit push'), { push: known(['/git/a']) }, 'a line break after && still runs after the cd');
  assert.deepStrictEqual(cf('cd /git/a && \\\ngit push'), { push: known(['/git/a']) });
  assert.deepStrictEqual(cf('true || ls\ncd /git/a && git push'), { push: known(['/git/a']) }, 'a line break after a command ends the || list');
  assert.deepStrictEqual(P.commandFolders('git -C .. push', '/git/link', HF, p => { if (p === '/git/link') return '/data/x'; throw Object.assign(new Error('no'), { code: 'ENOENT' }); }),
    { push: known(['/data']) }, 'git -C goes by the realpath given');
  assert.deepStrictEqual(cf('echo cd /git/a && git push'), { push: { dirs: ['/git'], unknown: true } }, 'cd as a word, not a command');
  assert.deepStrictEqual(cf('git push # cd /x'), { push: { dirs: ['/git'], unknown: true } }, 'a comment does nothing');
  assert.deepStrictEqual(cf('cd /git/a 2>/dev/null && git push'), { push: known(['/git/a']) }, 'a redirect is no argument');

  const g = (copies, extra = {}) => (req) => P.decide({ mode: 'default', workdir: '/git', claudeDir: '/no/claude', ...req },
    { workspaces: ['/git'], valuesOf: on, centralValues: cn, copyValues: () => copies, home: HF, ...extra });
  const bash = command => ({ tool: 'Bash', input: { command } });
  let d = g({ '/git/server-review': { push: false } });
  assert.strictEqual(d(bash('git push')), null, 'a copy inside the tab\'s folder says otherwise: asks');
  assert.strictEqual(d(bash('cd /git/widgets && git push')).from, '/git', 'the folder is known and the copy is elsewhere');
  assert.strictEqual(d(bash('cd /git/server-review && git push')), null, 'the copy\'s own off, where it works');
  assert.strictEqual(d(bash('cd /git/server-review/sub && git commit -m x')).from, '/git', 'a row the copy has no value for');
  assert.strictEqual(d({ ...bash('git push'), workdir: '/git/widgets' }).from, '/git', 'no copy inside that folder');
  assert.strictEqual(d({ tool: 'Monitor', input: { command: 'git push' } }), null, 'Monitor too');
  d = g({});
  assert.deepStrictEqual(d(bash('git push')), { from: '/git', rows: ['shell', 'push'] }, 'no copy inside: allowed, /git');
  d = g({ '/git/server-review': { push: true } });
  assert.strictEqual(d(bash('git push')).from, '/git', 'a copy inside agreeing: allowed');
  d = g({ '/git/b': { push: false } });
  assert.strictEqual(d(bash('cd /git/a && git push && cd /git/b && git push')), null, 'every folder a push reaches');
  assert.strictEqual(d(bash('cd /git/a && git push')).from, '/git');
  d = g({ '/git/b': { push: true } }, { valuesOf: () => ({ ...P.DEFAULTS, push: false }) });
  assert.strictEqual(d(bash('cd /git/b && git push')).from, 'this copy', 'the yes line names the copy');
  assert.strictEqual(d(bash('cd /git/a && git push && cd /git/b && git push')), null, '/git/a is off');
  assert.strictEqual(d(bash('git push')), null, 'unknown: the tab\'s folder decides, off');
  d = g({ '/git/b': { delete: false } });
  assert.strictEqual(d(bash('cd $D && rm x')), null, 'unknown folder, a copy inside with delete off: asks');
  assert.strictEqual(d(bash('cd /git/b && git push && rm x')), null, 'the delete is in /git/b too');
  assert.strictEqual(d(bash('cd /git/a && git push && rm x')).from, '/git');
  assert.strictEqual(d({ ...bash('cd b && rm x') }), null, 'cd relative to the tab\'s folder');
  assert.strictEqual(d(bash('cd ~/.ssh && rm id')), null, 'home\'s own: asks');
  d = g({ '/git/server-review': { push: false } });
  assert.strictEqual(d({ ...bash('true || cd /git/a && git push'), workdir: '/git/server-review' }), null, 'a cd after || may be skipped: the copy\'s off holds');
}

// the yes line names the place: a folder, this copy, or everywhere, as it is
assert.strictEqual(P.describeAllowed('Bash', { command: 'git push' }, 'this copy'), 'Bash git push — allowed (this copy)');
assert.strictEqual(P.describeAllowed('WebFetch', { url: 'https://acme.example' }, 'everywhere'), 'WebFetch https://acme.example — allowed (everywhere)');
assert.strictEqual(P.describeAllowed('Bash', { command: 'git push' }, 'this copy', '/home/lee'), 'Bash git push — allowed (this copy)');

// the host: the switches and the workspaces (note 710)
(async () => {
  const memOf = (init = {}) => { const d = { ...init }; return { get: k => d[k], update: async (k, v) => { d[k] = v; } }; };
  let t = 1000, asked = 0;
  const run = async id => { asked++; assert.strictEqual(id, 'gannet.workspaces'); return ['/git']; };
  const mem = memOf();
  const h = P.createPermissionsHost({ memento: mem, run, title: () => 'Acme AI Gateway', now: () => t, ranBefore: () => false });
  assert.deepStrictEqual(h.workspaces(), [], 'nothing before the first answer');
  await h.refresh(); assert.deepStrictEqual(h.workspaces(), ['/git']);
  await h.set('/git', 'push', false);
  assert.deepStrictEqual(mem.get('perch.permissions'), { '/git': { push: false } }, 'only what differs from the default');
  await h.set('/git', 'push', true); assert.deepStrictEqual(mem.get('perch.permissions'), {});
  assert.strictEqual(h.view('/git').all, true, 'a fresh install: every switch on');
  assert.strictEqual(mem.get('perch.permissions.defaults'), undefined, 'the old defaults key is no longer written');
  await h.set('/git', 'commit', false); assert.deepStrictEqual(mem.get('perch.permissions'), { '/git': { commit: false } });
  assert.strictEqual(h.view('/git').all, null, 'one row off: neither');
  await h.set('/git', 'all', true);
  assert.strictEqual(h.valuesOf('/git').commit, true); assert.strictEqual(h.view('/git').all, true);
  assert.deepStrictEqual(mem.get('perch.permissions'), {}, 'all on: nothing differs');
  await h.set('/git', 'read', false); assert.strictEqual(h.view('/git').all, null, 'rows differ: neither');
  await h.set('/git', 'all', false); assert.strictEqual(h.view('/git').all, false);
  assert.strictEqual(h.view('/git').title, 'Acme AI Gateway');
  assert.deepStrictEqual(h.view('/git').rows.map(r => r.id), P.FOLDER_ROWS, 'a workspace lists only its five');
  assert.deepStrictEqual(Object.keys(h.valuesOf('/git')), P.FOLDER_ROWS);
  const before = JSON.stringify(mem.get('perch.permissions'));
  await h.set('/git', 'web', false); await h.set('/git', 'shell', false);
  assert.strictEqual(JSON.stringify(mem.get('perch.permissions')), before, 'a central row is refused for a workspace');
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
  assert.deepStrictEqual(broken.valuesOf('/git'), { read: true, edit: true, delete: true, commit: true, push: true }, 'unreadable: the defaults');
  await broken.set('/git', 'push', false);
  assert.deepStrictEqual(broken.view('/git').broken, undefined);
  assert.strictEqual(broken.valuesOf('/git').push, false, 'the unreadable value is replaced by the one change');
  // the central switches: one value each for every tab, kept apart from the workspaces' and from the old defaults
  const cm = memOf({ 'perch.permissions.defaults': { mcpChange: false }, 'perch.permissions': { '/git': { mcpChange: false } } });
  const ch = P.createPermissionsHost({ memento: cm, run, title: () => 'Claude' });
  assert.deepStrictEqual(memOf().get('perch.permissions.central'), undefined);
  assert.deepStrictEqual(P.createPermissionsHost({ memento: memOf(), run, title: () => 'Claude' }).centralValues(), { shell: true, web: true, mcpRead: true, mcpChange: true, agents: true }, 'a fresh memento: every central switch on');
  assert.strictEqual(ch.centralValues().mcpChange, true, 'an old install\'s Send, post or change defaults are not read: central is on');
  await ch.setCentral('web', false);
  assert.deepStrictEqual(cm.get('perch.permissions.central'), { web: false }, 'only what differs from on');
  assert.deepStrictEqual(cm.get('perch.permissions'), { '/git': { mcpChange: false } }, 'the stored workspace entry is unchanged');
  assert.deepStrictEqual(cm.get('perch.permissions.defaults'), { mcpChange: false }, 'and the old defaults key stays, unwritten');
  assert.strictEqual(ch.centralValues().web, false);
  await ch.setCentral('web', true); assert.deepStrictEqual(cm.get('perch.permissions.central'), {});
  await ch.setCentral('all', false); assert.deepStrictEqual(cm.get('perch.permissions.central'), { shell: false, web: false, mcpRead: false, mcpChange: false, agents: false });
  await ch.setCentral('all', true); assert.deepStrictEqual(cm.get('perch.permissions.central'), {});
  await ch.setCentral('push', false); assert.deepStrictEqual(cm.get('perch.permissions.central'), {}, 'a folder row is refused as central');
  // decided through the host: central switches, in a tab no workspace holds
  await ch.refresh();
  const web = { tool: 'WebFetch', input: { url: 'https://acme.test' }, mode: 'default', workdir: '/scratch' };
  assert.deepStrictEqual(ch.decide(web), { from: 'everywhere', rows: ['web'] });
  await ch.setCentral('web', false); assert.strictEqual(ch.decide(web), null, 'the web off: asks');
  // what is kept cannot be read: every question asks
  const oddCentral = P.createPermissionsHost({ memento: memOf({ 'perch.permissions.central': 'garbage' }), run, title: () => 'Claude' });
  await oddCentral.refresh();
  for (const [tool, input] of [['WebFetch', { url: 'https://acme.test' }], ['Bash', { command: 'ls' }], ['Task', {}], ['Read', { file_path: '/git/a.js' }]]) {
    assert.strictEqual(oddCentral.decide({ tool, input, mode: 'default', workdir: '/git' }), null, `${tool}: unreadable central asks`);
  }
  await oddCentral.setCentral('web', false);
  assert.deepStrictEqual(oddCentral.decide({ tool: 'Bash', input: { command: 'ls' }, mode: 'default', workdir: '/git' }), { from: 'everywhere', rows: ['shell'] }, 'an unreadable value is replaced by the one change');
  // a copy's own values: by its folder made real, own values only, Back to drops them
  const km = memOf(), kh = P.createPermissionsHost({ memento: km, run, title: () => 'Claude' });
  await kh.setCopy('/git/widgets', 'push', false);
  assert.deepStrictEqual(kh.copyValuesOf('/git/widgets'), { push: false });
  await kh.setCopy('/git/widgets', 'push', true);
  assert.deepStrictEqual(kh.copyValuesOf('/git/widgets'), { push: true }, 'kept even when it equals the workspace\'s');
  await kh.setCopy('/git/widgets', 'push', null);
  assert.deepStrictEqual(kh.copyValuesOf('/git/widgets'), {});
  assert.deepStrictEqual(km.get('perch.permissions.copies'), {}, 'the store entry is gone');
  await kh.setCopy('/git/widgets', 'web', false); assert.deepStrictEqual(km.get('perch.permissions.copies'), {}, 'a central row is refused');
  await kh.setCopy('/git/widgets', 'all', false); assert.deepStrictEqual(kh.copyValuesOf('/git/widgets'), { read: false, edit: false, delete: false, commit: false, push: false });
  await kh.setCopy('/git/widgets', 'all', null); assert.deepStrictEqual(km.get('perch.permissions.copies'), {});
  const link = path.join(tmp, 'copy-link'); fs.mkdirSync(path.join(tmp, 'copy-real'), { recursive: true }); fs.symlinkSync(path.join(tmp, 'copy-real'), link);
  await kh.setCopy(link, 'edit', false); assert.deepStrictEqual(Object.keys(km.get('perch.permissions.copies')), [path.join(tmp, 'copy-real')], 'a copy key is the path made real');
  assert.deepStrictEqual(kh.copyValuesOf(path.join(tmp, 'copy-real')), { edit: false });
  await kh.setCopy(link, 'edit', null);
  // through the host: the copy's own value decides, a stale Repos list does not matter
  await kh.refresh(); await kh.setCopy('/git/widgets', 'push', false);
  assert.strictEqual(kh.decide({ tool: 'Bash', input: { command: 'git push' }, mode: 'default', workdir: '/git/widgets' }), null);
  assert.strictEqual(kh.decide({ tool: 'Bash', input: { command: 'git push' }, mode: 'default', workdir: '/git/other' }).from, '/git');
  const oddCopies = P.createPermissionsHost({ memento: memOf({ 'perch.permissions.copies': 'garbage' }), run, title: () => 'Claude' });
  await oddCopies.refresh();
  assert.strictEqual(oddCopies.decide({ tool: 'Bash', input: { command: 'ls' }, mode: 'default', workdir: '/git' }), null, 'unreadable copies ask');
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
  assert.deepStrictEqual(inScratch('Bash', { command: 'ls' }, { workdir: path.join(inTmp, 'drafts') }), { from: 'everywhere', rows: ['shell'] }, 'a tab working in /tmp: its commands are the central switch\'s');
  assert.strictEqual(inScratch('Bash', { command: 'rm x' }, { workdir: path.join(inTmp, 'drafts') }), null, 'a delete there asks: /tmp covers reading and editing only');
  assert.deepStrictEqual(inScratch('WebFetch', { url: 'https://example.com' }, { workdir: path.join(inTmp, 'drafts') }), { from: 'everywhere', rows: ['web'] }, 'and its web fetches');
  // but it reads Agentic Works' copies as a tab no workspace holds does: /tmp is no workspace the user lists
  {
    const was = process.env.HOME, HC = path.join(tmp, 'aw3/home');
    fs.mkdirSync(path.join(HC, '.jay'), { recursive: true }); fs.writeFileSync(path.join(HC, '.jay/current.jira'), 'x');
    process.env.HOME = HC;   // os.homedir(), which the host's questions go by
    try {
      assert.deepStrictEqual(inScratch('Read', { file_path: '~/.jay/current.jira' }, { workdir: path.join(inTmp, 'drafts') }), { from: 'everywhere', rows: ['mcpRead'] }, 'a tab working in /tmp reads the copies');
    } finally { if (was === undefined) delete process.env.HOME; else process.env.HOME = was; }
  }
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
  assert.deepStrictEqual(listedTmp.decide({ tool: 'Bash', input: { command: 'rm x' }, mode: 'default', workdir: path.join(inTmp, 'drafts') }), { from: '/tmp', rows: ['shell', 'delete'] }, 'its delete switch, on (the listed workspace\'s own, every folder row)');
  // its mcpRead no longer matters: the central one reads the copies, so a tab working there reads them
  const tmpNoRead = P.createPermissionsHost({ memento: memOf({ 'perch.permissions': { '/tmp': { mcpRead: false } } }), run: async () => ['/tmp'], title: () => 'Claude', tmp: () => true });
  await tmpNoRead.refresh();
  {
    const was = process.env.HOME;
    process.env.HOME = path.join(tmp, 'aw3/home');
    try {
      assert.deepStrictEqual(tmpNoRead.decide({ tool: 'Read', input: { file_path: '~/.jay/current.jira' }, mode: 'default', workdir: path.join(inTmp, 'drafts') }), { from: 'everywhere', rows: ['mcpRead'] }, 'a tab in /tmp, listed with its own old mcpRead off: the central switch decides');
    } finally { if (was === undefined) delete process.env.HOME; else process.env.HOME = was; }
  }
  // the views of a copy, the central switches and a tab (note 710, "Per copy, central, and this tab")
  {
    const mem2 = memOf({ 'perch.permissions.copies': { '/git/widgets': { push: false } } });
    const v = P.createPermissionsHost({ memento: mem2, run: async () => ['/git'], title: () => 'Claude' });
    await v.refresh();
    assert.strictEqual(v.view('/git').rows.length, 5);
    const cv = v.copyView('/git/widgets');
    assert.strictEqual(cv.workspace, '/git');
    assert.deepStrictEqual(cv.rows.find(r => r.id === 'push'), { id: 'push', label: 'git push', value: false, from: 'copy', place: '/git/widgets' });
    assert.deepStrictEqual([cv.rows.find(r => r.id === 'edit').value, cv.rows.find(r => r.id === 'edit').from], [true, 'workspace']);
    assert.strictEqual(cv.all, null);
    const none = v.copyView('/scratch/tool');
    assert.strictEqual(none.workspace, null);
    assert.ok(none.rows.every(r => r.from === 'none' && r.value === false) && none.all === false);
    await v.setCopy('/git/widgets', 'push', null);
    assert.strictEqual(v.copyView('/git/widgets').rows.find(r => r.id === 'push').from, 'workspace', 'Back to');
    await v.setCopy('/git/widgets', 'push', false);
    const tv = v.tabView({ workdir: '/git/widgets', mode: 'default' });
    assert.strictEqual(tv.rows.length, 10);
    assert.deepStrictEqual(tv.rows.find(r => r.id === 'push'), { id: 'push', label: 'git push', value: false, kind: 'copy', place: '/git/widgets' });
    assert.deepStrictEqual([tv.rows.find(r => r.id === 'web').kind, tv.rows.find(r => r.id === 'web').place, tv.rows.find(r => r.id === 'web').value], ['central', null, true]);
    assert.deepStrictEqual([tv.rows.find(r => r.id === 'read').kind, tv.rows.find(r => r.id === 'read').place], ['workspace', '/git']);
    assert.strictEqual(tv.mode, 'default');
    assert.strictEqual(v.tabView({ workdir: '/scratch/tool' }).rows.find(r => r.id === 'read').kind, 'none');
    // a copy inside a copy: the nearest holder with a value
    await v.setCopy('/git/widgets', 'edit', false); await v.setCopy('/git/widgets/sub', 'edit', true);
    assert.deepStrictEqual(v.tabView({ workdir: '/git/widgets/sub' }).rows.find(r => r.id === 'edit'), { id: 'edit', label: 'Edit and create files', value: true, kind: 'copy', place: '/git/widgets/sub' });
    assert.strictEqual(v.tabView({ workdir: '/git/widgets/sub' }).rows.find(r => r.id === 'push').place, '/git/widgets', 'borrowed from the outer copy');
    // central
    assert.deepStrictEqual(v.centralView().rows.map(r => r.id), P.CENTRAL_ROWS);
    assert.strictEqual(v.centralView().all, true);
    await v.setCentral('web', false);
    assert.strictEqual(v.centralView().all, null);
    assert.strictEqual(v.tabView({ workdir: '/git' }).rows.find(r => r.id === 'web').value, false);
    // unreadable central: shown as asking, as decide does
    const bc = P.createPermissionsHost({ memento: memOf({ 'perch.permissions.central': 'junk' }), run: async () => [], title: () => 'Claude' });
    const bcv = bc.centralView();
    assert.ok(bcv.broken && bcv.all === false && bcv.rows.every(r => r.value === false));
    assert.ok(bc.tabView({ workdir: '/git' }).rows.filter(r => r.kind === 'central').every(r => r.value === false));
    // /tmp
    const tt = P.createPermissionsHost({ memento: memOf(), run: async () => [], title: () => 'Claude', tmp: () => true });
    await tt.refresh();
    const tr = tt.tabView({ workdir: '/tmp/drafts' }).rows;
    assert.deepStrictEqual([tr.find(r => r.id === 'edit').kind, tr.find(r => r.id === 'edit').value, tr.find(r => r.id === 'push').value], ['tmp', true, false]);
  }
  // fix round 1: unreadable stores show asking; a copy's rows say where they come from; no workdir
  {
    for (const key of ['perch.permissions', 'perch.permissions.copies']) {
      const b = P.createPermissionsHost({ memento: memOf({ [key]: 'junk' }), run: async () => ['/git'], title: () => 'Claude' });
      await b.refresh();
      const t2 = b.tabView({ workdir: '/git/widgets' });
      assert.ok(t2.broken && t2.rows.filter(r => r.kind !== 'central' && r.id !== 'agents' && P.FOLDER_ROWS.includes(r.id)).every(r => r.value === false), key);
      const c2 = b.copyView('/git/widgets');
      assert.ok(c2.broken && c2.all === false && c2.rows.every(r => r.value === false), key);
    }
    const o = P.createPermissionsHost({ memento: memOf({ 'perch.permissions.copies': { '/git/widgets': { push: false } } }), run: async () => ['/git'], title: () => 'Claude' });
    await o.refresh();
    const inner = o.copyView('/git/widgets/sub').rows.find(r => r.id === 'push');
    assert.deepStrictEqual([inner.value, inner.from, inner.place], [false, 'workspace', '/git/widgets']);
    assert.strictEqual(o.copyView('/git/widgets').rows.find(r => r.id === 'push').place, '/git/widgets');
    assert.strictEqual(o.copyView('/git/widgets').rows.find(r => r.id === 'edit').place, '/git');
    assert.strictEqual(o.copyView('/scratch/x').rows[0].place, null);
    for (const w of [undefined, '']) {
      const n = o.tabView({ workdir: w });
      assert.ok(n.rows.length === 10 && P.FOLDER_ROWS.every(id => { const r = n.rows.find(x => x.id === id); return r.kind === 'none' && r.value === false && r.place === null; }));
      assert.strictEqual(n.rows.find(r => r.id === 'web').value, true);
    }
    assert.strictEqual(o.tabView().rows.length, 10);
  }
  // final review 1: any of the three stores unreadable makes decide ask for everything, so every view shows asking
  for (const key of ['perch.permissions', 'perch.permissions.copies', 'perch.permissions.central']) {
    const b = P.createPermissionsHost({ memento: memOf({ [key]: 'junk' }), run: async () => ['/git'], title: () => 'Claude' });
    await b.refresh();
    assert.strictEqual(b.decide({ tool: 'WebFetch', input: { url: 'https://x' }, mode: 'default', workdir: '/git' }), null, key);
    const wv = b.view('/git');
    assert.ok(wv.broken === true && wv.all === false && wv.rows.every(r => r.value === false), 'view, ' + key);
    const cv = b.copyView('/git/widgets');
    assert.ok(cv.broken === true && cv.all === false && cv.rows.every(r => r.value === false), 'copyView, ' + key);
    const ce = b.centralView();
    assert.ok(ce.broken === true && ce.all === false && ce.rows.every(r => r.value === false), 'centralView, ' + key);
    const tv = b.tabView({ workdir: '/git/widgets', mode: 'default' });
    assert.ok(tv.broken === true && tv.rows.length === 10 && tv.rows.every(r => r.value === false), 'tabView, ' + key);
  }
  // final review 2: a command that names no folder asks when a copy inside the tab's folder has the row off; This tab says so
  {
    const m2 = memOf({ 'perch.permissions.copies': { '/git/widgets': { push: false } } });
    const h2 = P.createPermissionsHost({ memento: m2, run: async () => ['/git'], title: () => 'Claude' });
    await h2.refresh();
    assert.strictEqual(h2.decide({ tool: 'Bash', input: { command: 'git push' }, mode: 'default', workdir: '/git' }), null, 'decide asks');
    const push = h2.tabView({ workdir: '/git', mode: 'default' }).rows.find(r => r.id === 'push');
    assert.deepStrictEqual([push.value, push.offIn], [false, '/git/widgets'], 'This tab agrees: asks, naming the copy');
    const commit = h2.tabView({ workdir: '/git', mode: 'default' }).rows.find(r => r.id === 'commit');
    assert.deepStrictEqual([commit.value, commit.offIn], [true, undefined], 'another row is untouched');
    assert.deepStrictEqual(h2.decide({ tool: 'Bash', input: { command: 'git commit -m x' }, mode: 'default', workdir: '/git' }), { from: '/git', rows: ['shell', 'commit'] });
    // read and edit are not commands' rows: a copy's off does not touch them in This tab
    await h2.setCopy('/git/widgets', 'edit', false);
    assert.strictEqual(h2.tabView({ workdir: '/git' }).rows.find(r => r.id === 'edit').value, true);
  }
  // final review 5: mixed holders in one command say this copy
  {
    const h5 = P.createPermissionsHost({ memento: memOf({ 'perch.permissions.copies': { '/git/widgets': { push: true } } }), run: async () => ['/git'], title: () => 'Claude' });
    await h5.refresh();
    assert.deepStrictEqual(h5.decide({ tool: 'Bash', input: { command: 'rm a && git push' }, mode: 'default', workdir: '/git/widgets' }), { from: 'this copy', rows: ['shell', 'delete', 'push'] });
  }
  // final review 9: a workspace's old shell:false is not read; a command goes by the central switch
  {
    const h9 = P.createPermissionsHost({ memento: memOf({ 'perch.permissions': { '/git': { shell: false } } }), run: async () => ['/git'], title: () => 'Claude' });
    await h9.refresh();
    assert.deepStrictEqual(h9.decide({ tool: 'Bash', input: { command: 'ls' }, mode: 'default', workdir: '/git' }), { from: 'everywhere', rows: ['shell'] });
  }
  // what the answers stand on, but for the disk (note 253): who keeps an answer asks again only once this is another
  {
    const store = memOf(); let listed = ['/git'], tmpOn = false, calls = 0, clock = 0;
    const s = P.createPermissionsHost({ memento: store, run: async () => { calls++; return listed; }, title: () => 'Claude', tmp: () => tmpOn, now: () => clock });
    await s.refresh();
    let last = s.stamp();
    const gives = async (isOther, what, change) => { const was = last; await change(); last = s.stamp(); assert.strictEqual(last !== was, isOther, what); };
    await gives(false, 'questions, and the same list again', async () => { s.copyView('/git/widgets'); s.view('/git'); s.decide({ tool: 'Bash', input: { command: 'ls' }, mode: 'default', workdir: '/git' }); await s.refresh(); });
    await gives(true, 'a workspace\'s switch', () => s.set('/git', 'read', false));
    await gives(false, 'set to what it is', () => s.set('/git', 'read', false));
    await gives(true, 'a copy\'s', () => s.setCopy('/git/widgets', 'read', true));
    await gives(true, 'a central one', () => s.setCentral('web', false));
    for (const key of ['perch.permissions', 'perch.permissions.central', 'perch.permissions.copies']) {
      await gives(true, `${key}: another window's change`, () => store.update(key, { '/work': { read: false } }));
      await gives(true, `${key}: nothing kept`, () => store.update(key, undefined));
      await gives(true, `${key}: what can't be read, which switches all off`, () => store.update(key, null));
    }
    await gives(true, 'another list', async () => { listed = ['/git', '/work']; await s.refresh(); });
    await gives(true, 'in another order', async () => { listed = ['/work', '/git']; await s.refresh(); });
    await gives(true, '/tmp\'s folders count', async () => { tmpOn = true; });
    // as any other question it has a list that is old asked for again
    calls = 0; clock = 20000; s.stamp(); s.stamp(); assert.strictEqual(calls, 1); await s.refresh();
  }
  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('PERMISSIONS OK');
})().catch(e => { console.error(e.stack || e.message); process.exit(1); });
// the list arriving or changing tells the tab to draw again
(async () => {
  let answer = [], told = 0;
  const h = P.createPermissionsHost({ memento: { get: () => undefined, update: async () => {}, keys: () => [] }, run: async () => answer, title: () => 'T', onList: () => { told++; } });
  await h.refresh(); assert.strictEqual(told, 0, 'an empty list is no change');
  answer = ['/a']; await h.refresh(); assert.strictEqual(told, 1);
  await h.refresh(); assert.strictEqual(told, 1, 'the same list is no change');
  answer = ['/a', '/b']; await h.refresh(); assert.strictEqual(told, 2);
})().catch((e) => { console.error(e); process.exit(1); });
// each switch that is set tells it too, once it is kept; a row that isn't there is none
(async () => {
  const store = new Map(), seen = [];
  const h = P.createPermissionsHost({ memento: { get: (k) => store.get(k), update: async (k, v) => { await null; store.set(k, v); }, keys: () => [] }, run: async () => [], title: () => 'T',
    onSet: () => seen.push(store.size) });
  await h.set('/git', 'read', false); assert.deepStrictEqual(seen, [1]);
  await h.setCopy('/git/widgets', 'read', false); assert.deepStrictEqual(seen, [1, 2]);
  await h.setCentral('web', false); assert.deepStrictEqual(seen, [1, 2, 3]);
  await h.set('/git', 'web', false); await h.setCopy('/git/widgets', 'web', false); await h.setCopy('/git/widgets', 'read', 'no'); await h.setCentral('push', false);
  assert.strictEqual(seen.length, 3);
})().catch((e) => { console.error(e); process.exit(1); });
