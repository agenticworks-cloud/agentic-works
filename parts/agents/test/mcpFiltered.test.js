'use strict';
// Whether the config files let an MCP server's answers be aw-mcp-filter's to hide (src/mcpFiltered.js's filteredServer,
// note 124): every entry of its name that Claude Code could use for a folder is the filter's, under its own name, and
// there is at least one. Each case runs in a home, folders and a managed settings folder of its own (shortTmp), with
// the env it gives: never the user's home, ~/.claude.json or the system's managed settings.
// a run that stops before it prints 'mcpFiltered tests passed' fails
process.exitCode = 1;
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { shortTmp } = require('./shortTmp');
const { filteredServer, filterEntry, isFilterEntry, managedFolder, toolPrefixName } = require('../src/mcpFiltered');

// its real path: where the temp folder is reached through a symlink (macOS's /tmp), each folder below is its own real
// path too, and only the symlink's cases have two
const root = fs.realpathSync(shortTmp('mcpfiltered-'));
const open0 = fs.openSync;
try {
  const home = path.join(root, 'home'), repo = path.join(root, 'w', 'repo'), work = path.join(repo, 'src');
  for (const d of [home, work]) fs.mkdirSync(d, { recursive: true });
  // each write gets an mtime of its own, a whole second, so that a rewrite is never taken for the file as it was
  let tick = 1700000000;
  const put = (file, v, t = ++tick) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof v === 'string' ? v : JSON.stringify(v));
    fs.utimesSync(file, t, t);
  };
  const config = path.join(home, '.claude.json'), above = path.join(repo, '.mcp.json'), here = path.join(work, '.mcp.json');
  // Claude Code's managed settings folder: a temp one, its files missing but where a case writes them, never the
  // system's
  const managedDir = path.join(root, 'managed'), managed = path.join(managedDir, 'managed-mcp.json');
  // the server's own entry, and the filter's around it, as Connect your tools writes them
  const own = { type: 'stdio', command: 'node', args: ['/s.js', '--x'], env: { TOKEN: 'made-up' } };
  const wrapped = filterEntry(own, { name: 'ms365', shim: '/gs/aw-mcp-filter' });
  const filtered = ({ name = 'ms365', cwd = work, env = {} } = {}) => filteredServer(name, { cwd, env, home, managedDir });

  // user scope: the filter's entry is the server's only one
  put(config, { mcpServers: { ms365: wrapped, jira: own } });
  assert.strictEqual(filtered(), true, 'the filter at user scope');
  assert.strictEqual(filtered({ name: 'jira' }), false, 'a server as itself');
  assert.strictEqual(filtered({ name: 'gone' }), false, 'no entry of that name');
  // a name is an entry's own: one that every object has (constructor) is none at user scope
  put(here, { mcpServers: { constructor: filterEntry(own, { name: 'constructor', shim: '/gs/aw-mcp-filter' }) } });
  assert.strictEqual(filtered({ name: 'constructor' }), true, 'filtered in a .mcp.json, and no entry of that name at user scope');
  fs.rmSync(here);

  // the local scope of every project at or above cwd (the config's projects): an entry in any counts too
  put(config, { mcpServers: { ms365: wrapped }, projects: { [work]: { mcpServers: { ms365: own } } } });
  assert.strictEqual(filtered(), false, 'cwd\'s project runs it as itself');
  put(config, { mcpServers: { ms365: wrapped }, projects: { [repo]: { mcpServers: { ms365: own } } } });
  assert.strictEqual(filtered(), false, 'a project above cwd');
  put(config, { mcpServers: { ms365: wrapped }, projects: { [work]: { allowedTools: [] }, [repo]: { mcpServers: { ms365: own } } } });
  assert.strictEqual(filtered(), false, 'cwd\'s own project, with no entry of that name, under one that runs it as itself');
  put(config, { mcpServers: { ms365: wrapped }, projects: { [path.join(work, 'deeper')]: { mcpServers: { ms365: own } }, [path.relative(process.cwd(), work)]: { mcpServers: { ms365: own } } } });
  assert.strictEqual(filtered(), true, 'a project below cwd, and a key that is no absolute path (cwd\'s, from here): neither is cwd\'s');
  put(config, { mcpServers: { ms365: wrapped }, projects: { [work + '/x/..']: { mcpServers: { ms365: own } } } });
  assert.strictEqual(filtered(), false, 'a key compared as the folder it resolves to');
  put(config, { projects: { [repo]: { mcpServers: { ms365: wrapped } } } });
  assert.strictEqual(filtered(), true, 'the filter in the local scope alone');

  // each .mcp.json from cwd up to the root: an entry in one counts as well
  put(config, { mcpServers: { ms365: wrapped } });
  put(above, { mcpServers: { ms365: own } });
  assert.strictEqual(filtered(), false, 'a .mcp.json in a parent of cwd runs it as itself');
  put(above, { mcpServers: { ms365: wrapped } });
  put(here, { mcpServers: { other: own } });
  assert.strictEqual(filtered(), true, 'the filter in each, another server beside it');
  put(here, { mcpServers: { ms365: own } });
  assert.strictEqual(filtered(), false, 'cwd\'s own .mcp.json');
  fs.rmSync(here);
  put(config, {});
  assert.strictEqual(filtered(), true, 'the filter in a .mcp.json alone');
  assert.strictEqual(filtered({ cwd: path.join(root, 'w') }), false, 'above that .mcp.json: no entry');
  fs.rmSync(above);

  // no entry is not filtered; a file that can't be read, or isn't a JSON object, can't say: not filtered, whatever
  // the other files hold
  fs.rmSync(config);
  assert.strictEqual(filtered(), false, 'no config, no .mcp.json');
  put(above, { mcpServers: { ms365: wrapped } });
  assert.strictEqual(filtered(), true, 'no config, the filter in a .mcp.json');
  for (const v of ['{ "mcpServers": { "ms365": ', '[]', 'null', '"x"']) { put(config, v); assert.strictEqual(filtered(), false, `a config of ${v}`); }
  put(config, { mcpServers: { ms365: wrapped } });
  put(above, '{ not json');
  assert.strictEqual(filtered(), false, 'a .mcp.json with bad JSON');
  fs.rmSync(above);
  fs.mkdirSync(above);
  assert.strictEqual(filtered(), false, 'a .mcp.json that is no file');
  fs.rmdirSync(above);
  if (process.getuid && process.getuid() !== 0) {   // root reads it anyway
    put(above, { mcpServers: { ms365: wrapped } });
    fs.chmodSync(above, 0);
    assert.strictEqual(filtered(), false, 'a .mcp.json that can\'t be read');
    fs.chmodSync(above, 0o644); fs.rmSync(above);
  }
  // nor is a pipe waited on: a check that waited would hold the extension host. In a process of its own, given 10 s
  if (spawnSync('mkfifo', [above]).status === 0) {
    const ask = `process.stdout.write(String(require(${JSON.stringify(require.resolve('../src/mcpFiltered'))}).filteredServer('ms365', ${JSON.stringify({ cwd: work, env: {}, home, managedDir })})))`;
    const p = spawnSync(process.execPath, ['-e', ask], { encoding: 'utf8', timeout: 10000 });
    assert.deepStrictEqual([p.status, p.stdout], [0, 'false'], 'a .mcp.json that is a pipe');
    fs.rmSync(above);
    // nor a .git that is one, looked at for a linked worktree's main tree
    put(config, { mcpServers: { ms365: wrapped } });
    assert.strictEqual(spawnSync('mkfifo', [path.join(work, '.git')]).status, 0);
    const p2 = spawnSync(process.execPath, ['-e', ask], { encoding: 'utf8', timeout: 10000 });
    assert.deepStrictEqual([p2.status, p2.stdout], [0, 'true'], 'a .git that is a pipe: not read, no worktree');
    fs.rmSync(path.join(work, '.git'));
  }
  // an entry that isn't an object is an entry, and not the filter's
  put(config, { mcpServers: { ms365: 'node /s.js' } });
  assert.strictEqual(filtered(), false, 'a string');
  put(config, { mcpServers: { ms365: wrapped }, projects: { [work]: { mcpServers: { ms365: null } } } });
  assert.strictEqual(filtered(), false, 'null');
  // nor is a remote server's entry, whatever its command names: Claude Code starts no process for it, so no filter
  for (const type of ['http', 'sse']) {
    const remote = { type, url: 'http://127.0.0.1:1/mcp', command: '/x/aw-mcp-filter', args: ['--name', 'ms365', '--', 'node'] };
    assert.strictEqual(isFilterEntry(remote), false, `${type}, its command named aw-mcp-filter`);
  }
  // a cwd that isn't an absolute path, or no name: nothing says which entries Claude Code could use
  put(config, { mcpServers: { ms365: wrapped } });
  assert.strictEqual(filtered({ cwd: 'w/repo/src' }), false, 'a relative cwd');
  assert.strictEqual(filteredServer('ms365', { env: {}, home, managedDir }), false, 'no cwd');
  assert.strictEqual(filteredServer('ms365', { cwd: work, env: {}, home, managedDir: 'managed' }), false, 'a relative managed folder');
  assert.strictEqual(filtered({ name: '' }), false, 'no name');

  // CLAUDE_CONFIG_DIR, set and not empty: Claude Code's config is the .claude.json in it, and the home's isn't read
  const cdir = path.join(root, 'cc'), cconfig = path.join(cdir, '.claude.json');
  put(config, { mcpServers: { ms365: own } });
  put(cconfig, { mcpServers: { ms365: wrapped } });
  assert.strictEqual(filtered({ env: { CLAUDE_CONFIG_DIR: cdir } }), true, 'its folder\'s config');
  assert.strictEqual(filtered({ env: { CLAUDE_CONFIG_DIR: '' } }), false, 'empty: the home\'s');
  assert.strictEqual(filtered(), false, 'unset: the home\'s');
  put(config, { mcpServers: { ms365: wrapped } });
  put(cconfig, { mcpServers: { ms365: own } });
  assert.strictEqual(filtered({ env: { CLAUDE_CONFIG_DIR: cdir } }), false, 'the home\'s filter is not its');
  fs.rmSync(cconfig);
  assert.strictEqual(filtered({ env: { CLAUDE_CONFIG_DIR: cdir } }), false, 'none in its folder: no entry, whatever the home has');
  // a relative one: which folder it is taken from can't be told (a hook's cwd moves with the agent's cd), so not
  // filtered, though each file a guess could find has the filter; nor is a relative home
  put(path.join(work, 'cc', '.claude.json'), { mcpServers: { ms365: wrapped } });
  put(path.join(work, 'home', '.claude.json'), { mcpServers: { ms365: wrapped } });
  put(above, { mcpServers: { ms365: wrapped } });
  assert.strictEqual(filtered({ env: { CLAUDE_CONFIG_DIR: 'cc' } }), false, 'a relative CLAUDE_CONFIG_DIR');
  assert.strictEqual(filteredServer('ms365', { cwd: work, env: {}, home: 'home', managedDir }), false, 'a relative home');
  fs.rmSync(above);
  fs.rmSync(path.join(work, 'cc'), { recursive: true });
  fs.rmSync(path.join(work, 'home'), { recursive: true });

  // several folders (a hook's cwd, and the project's folder Claude Code loaded its servers for): the entries along
  // each count. A project P with the server as itself, the filter at user scope, and P asked about with a folder that
  // has a project of its own below P, or with one outside P
  const sub = path.join(repo, 'sub'), outside = path.join(root, 'outside');
  for (const d of [sub, outside]) fs.mkdirSync(d, { recursive: true });
  put(config, { mcpServers: { ms365: wrapped }, projects: { [repo]: { mcpServers: { ms365: own } }, [sub]: { allowedTools: [] } } });
  assert.strictEqual(filtered({ cwd: [sub, repo] }), false, 'P/sub with its own project: checked');
  assert.strictEqual(filtered({ cwd: [outside, repo] }), false, 'a folder outside P: checked');
  assert.strictEqual(filtered({ cwd: outside }), true, 'that folder alone has no word of P');
  put(config, { mcpServers: { ms365: wrapped }, projects: { [repo]: { allowedTools: [] }, [sub]: { allowedTools: [] } } });
  assert.strictEqual(filtered({ cwd: [sub, repo] }), true, 'no own entry in P: left to the filter, from P/sub');
  assert.strictEqual(filtered({ cwd: [outside, repo] }), true, 'and from outside');
  put(above, { mcpServers: { ms365: own } });
  assert.strictEqual(filtered({ cwd: [outside, repo] }), false, 'P\'s .mcp.json runs it as itself');
  fs.rmSync(above);
  // every folder asked about must be one: an empty list, or a relative folder in it, says nothing
  assert.strictEqual(filtered({ cwd: [] }), false, 'no folder');
  assert.strictEqual(filtered({ cwd: [outside, 'w/repo'] }), false, 'a relative folder');
  fs.rmSync(outside, { recursive: true });

  // Claude Code's managed MCP file (managed-mcp.json): its entries count too, and it is read as the others are
  put(config, { mcpServers: { ms365: wrapped } });
  put(managed, { mcpServers: { ms365: own } });
  assert.strictEqual(filtered(), false, 'the managed file runs it as itself');
  put(managed, { mcpServers: { ms365: wrapped, jira: own } });
  assert.strictEqual(filtered(), true, 'the filter there too');
  put(config, {});
  assert.strictEqual(filtered(), true, 'the filter in the managed file alone');
  put(config, { mcpServers: { ms365: wrapped } });
  put(managed, '{ not json');
  assert.strictEqual(filtered(), false, 'a managed file with bad JSON');
  fs.rmSync(managed);
  // managedMcpServers in managed-settings.json, and in each managed-settings.d file Claude Code reads (a name ending
  // .json, not starting with a dot): its entries count too
  const settings = path.join(managedDir, 'managed-settings.json'), dropIn = path.join(managedDir, 'managed-settings.d');
  put(settings, { managedMcpServers: { ms365: own } });
  assert.strictEqual(filtered(), false, 'managed-settings.json runs it as itself');
  put(settings, { managedMcpServers: { ms365: wrapped }, mcpServers: { ms365: own } });
  assert.strictEqual(filtered(), true, 'the filter there; its mcpServers are not Claude Code\'s servers');
  put(config, {});
  assert.strictEqual(filtered(), true, 'the filter in managed-settings.json alone');
  put(config, { mcpServers: { ms365: wrapped } });
  fs.rmSync(settings);
  put(path.join(dropIn, '20-tools.json'), { managedMcpServers: { ms365: own } });
  assert.strictEqual(filtered(), false, 'a managed-settings.d file runs it as itself');
  put(path.join(dropIn, '20-tools.json'), { managedMcpServers: { ms365: wrapped, jira: own } });
  put(path.join(dropIn, '10-base.json'), { permissions: {} });
  assert.strictEqual(filtered(), true, 'the filter there');
  for (const other of ['.20-hidden.json', '30-tools.json.off', 'README']) {
    put(path.join(dropIn, other), { managedMcpServers: { ms365: own } });
    assert.strictEqual(filtered(), true, `not read: ${other}`);
    fs.rmSync(path.join(dropIn, other));
  }
  fs.mkdirSync(path.join(dropIn, '40-folder.json'));
  assert.strictEqual(filtered(), true, 'a folder named .json: not read');
  fs.rmdirSync(path.join(dropIn, '40-folder.json'));
  put(path.join(root, 'linked-settings.json'), { managedMcpServers: { ms365: own } });
  fs.symlinkSync(path.join(root, 'linked-settings.json'), path.join(dropIn, '50-linked.json'));
  assert.strictEqual(filtered(), false, 'a link is read');
  fs.rmSync(path.join(dropIn, '50-linked.json'));
  put(path.join(dropIn, '60-bad.json'), '{ not json');
  assert.strictEqual(filtered(), false, 'a managed-settings.d file with bad JSON');
  fs.rmSync(path.join(dropIn, '60-bad.json'));
  if (process.getuid && process.getuid() !== 0) {
    fs.chmodSync(dropIn, 0);
    assert.strictEqual(filtered(), false, 'a managed-settings.d that can\'t be read');
    fs.chmodSync(dropIn, 0o755);
  }
  fs.rmSync(dropIn, { recursive: true });
  // where the CLI (the SDK's bundled claude) looks for them, by system
  assert.deepStrictEqual(['linux', 'darwin', 'win32', 'freebsd'].map((p) => managedFolder(p)), ['/etc/claude-code',
    '/Library/Application Support/ClaudeCode', 'C:\\Program Files\\ClaudeCode', '/etc/claude-code']);
  assert.strictEqual(managedFolder(), managedFolder(process.platform), 'this system\'s by default');

  // the configs Claude Code may read in place of the .claude.json: the legacy .config.json in its config folder, when
  // it isn't empty, and the .claude-custom-oauth.json beside the .claude.json when CLAUDE_CODE_CUSTOM_OAUTH_URL is set.
  // Their entries count too
  const legacy = path.join(home, '.claude', '.config.json');
  put(config, { mcpServers: { ms365: wrapped } });
  put(legacy, { mcpServers: { ms365: own } });
  assert.strictEqual(filtered(), false, 'the legacy config runs it as itself');
  put(legacy, { projects: { [repo]: { mcpServers: { ms365: own } } } });
  assert.strictEqual(filtered(), false, 'its projects too');
  put(legacy, { mcpServers: { ms365: wrapped } });
  put(config, {});
  assert.strictEqual(filtered(), true, 'the filter in the legacy config alone');
  put(config, { mcpServers: { ms365: wrapped } });
  put(legacy, '');
  assert.strictEqual(filtered(), true, 'an empty one: not read');
  put(legacy, '{ not json');
  assert.strictEqual(filtered(), false, 'one with bad JSON');
  fs.rmSync(legacy);
  const cdirL = path.join(root, 'cl');
  put(path.join(cdirL, '.claude.json'), { mcpServers: { ms365: wrapped } });
  put(path.join(cdirL, '.config.json'), { mcpServers: { ms365: own } });
  assert.strictEqual(filtered({ env: { CLAUDE_CONFIG_DIR: cdirL } }), false, 'CLAUDE_CONFIG_DIR\'s own legacy config');
  fs.rmSync(cdirL, { recursive: true });
  const oauth = path.join(home, '.claude-custom-oauth.json'), OAUTH = { CLAUDE_CODE_CUSTOM_OAUTH_URL: 'https://example.invalid' };
  put(oauth, { mcpServers: { ms365: own } });
  assert.strictEqual(filtered(), true, 'not read without CLAUDE_CODE_CUSTOM_OAUTH_URL');
  assert.strictEqual(filtered({ env: OAUTH }), false, 'read with it: it runs it as itself');
  put(oauth, { mcpServers: { ms365: wrapped } });
  put(config, {});
  assert.strictEqual(filtered({ env: OAUTH }), true, 'the filter there alone');
  put(config, { mcpServers: { ms365: wrapped } });
  fs.rmSync(oauth);

  // names as Claude Code's tool prefix makes them (mcp__<name>__): ms.365 and ms_365 name the same tools, so the
  // entries of both count, whichever is asked about
  assert.strictEqual(toolPrefixName('ms.365 x/é'), 'ms_365_x__');
  assert.strictEqual(toolPrefixName('Ab_c-9'), 'Ab_c-9');
  const dotted = filterEntry(own, { name: 'ms.365', shim: '/gs/aw-mcp-filter' });
  put(config, { mcpServers: { 'ms.365': dotted, ms_365: own } });
  assert.deepStrictEqual([filtered({ name: 'ms_365' }), filtered({ name: 'ms.365' })], [false, false], 'ms.365 filtered, ms_365 as itself');
  put(config, { mcpServers: { 'ms.365': own, ms_365: filterEntry(own, { name: 'ms_365', shim: '/gs/aw-mcp-filter' }) } });
  assert.strictEqual(filtered({ name: 'ms_365' }), false, 'ms_365 filtered, ms.365 as itself');
  put(config, { mcpServers: { 'ms.365': dotted } });
  assert.deepStrictEqual([filtered({ name: 'ms_365' }), filtered({ name: 'ms.365' })], [true, true], 'the filter alone, either way');
  put(config, { mcpServers: { 'ms.365': filterEntry(own, { name: 'ms_365', shim: '/gs/aw-mcp-filter' }) } });
  assert.strictEqual(filtered({ name: 'ms_365' }), true, 'a --name that is its key as the prefix makes them');
  // a filter entry whose --name isn't its own key: false for both names
  put(config, { mcpServers: { ms365: filterEntry(own, { name: 'jira', shim: '/gs/aw-mcp-filter' }) } });
  assert.deepStrictEqual([filtered({ name: 'ms365' }), filtered({ name: 'jira' })], [false, false], 'ms365 filtered as jira');
  put(config, { mcpServers: { ms365: wrapped }, projects: { [repo]: { mcpServers: { jira: wrapped } } } });
  assert.deepStrictEqual([filtered({ name: 'ms365' }), filtered({ name: 'jira' })], [false, false], 'jira filtered as ms365, beside ms365\'s own');
  put(config, { mcpServers: { ms365: Object.assign({}, wrapped, { args: ['--name', 365, '--', 'node'] }) } });
  assert.strictEqual(filtered(), false, 'a --name that isn\'t a string');
  put(config, { mcpServers: { ms365: wrapped } });

  // a linked worktree: Claude Code keys its local scope by the main working tree's root, which its .git file leads to
  // through gitdir and commondir. Here outside the main tree, so that no folder above it is that key
  const mainRepo = path.join(root, 'main'), tree = path.join(root, 'trees', 'wt'), meta = path.join(mainRepo, '.git', 'worktrees', 'wt');
  fs.mkdirSync(tree, { recursive: true });
  put(path.join(meta, 'commondir'), '../..\n');
  put(path.join(meta, 'gitdir'), path.join(tree, '.git') + '\n');
  put(path.join(tree, '.git'), `gitdir: ${meta}\n`);
  put(config, { mcpServers: { ms365: wrapped }, projects: { [mainRepo]: { mcpServers: { ms365: own } } } });
  assert.strictEqual(filtered({ cwd: tree }), false, 'the main tree\'s key runs it as itself');
  assert.strictEqual(filtered({ cwd: path.join(root, 'trees') }), true, 'above the worktree: no .git, no such key');
  const deeper = path.join(tree, 'src');
  fs.mkdirSync(deeper);
  assert.strictEqual(filtered({ cwd: deeper }), false, 'from a folder in the worktree');
  put(path.join(tree, '.git'), 'gitdir: ../../main/.git/worktrees/wt\n');
  assert.strictEqual(filtered({ cwd: tree }), false, 'a gitdir relative to the worktree');
  put(config, { mcpServers: { ms365: wrapped }, projects: { [mainRepo]: { mcpServers: { ms365: wrapped } } } });
  assert.strictEqual(filtered({ cwd: tree }), true, 'the filter under the main tree\'s key');
  // a bare repository's worktree: the key is the repository itself
  const bare = path.join(root, 'bare.git'), bmeta = path.join(bare, 'worktrees', 'wt');
  put(path.join(bmeta, 'commondir'), '../..\n');
  put(path.join(tree, '.git'), `gitdir: ${bmeta}\n`);
  put(config, { mcpServers: { ms365: wrapped }, projects: { [bare]: { mcpServers: { ms365: own } } } });
  assert.strictEqual(filtered({ cwd: tree }), false, 'the bare repository\'s key');
  // no commondir (a submodule's .git file), or no gitdir line: no other key
  fs.rmSync(path.join(bmeta, 'commondir'));
  assert.strictEqual(filtered({ cwd: tree }), true, 'no commondir');
  put(path.join(tree, '.git'), 'not a gitdir line\n');
  assert.strictEqual(filtered({ cwd: tree }), true, 'no gitdir line');
  fs.rmSync(tree, { recursive: true });

  // a folder reached through a symlink: Claude Code may key it by its real path, so the entries along both count, every
  // project at or above each and each .mcp.json up from each
  const realDeep = path.join(root, 'real', 'deep'), realProj = path.join(realDeep, 'proj');
  const link = path.join(root, 'links', 'proj');   // realProj, through a symlink
  fs.mkdirSync(realProj, { recursive: true }); fs.mkdirSync(path.dirname(link));
  fs.symlinkSync(realProj, link);
  const viaLink = () => filtered({ cwd: link });
  put(config, { mcpServers: { ms365: wrapped }, projects: { [realProj]: { mcpServers: { ms365: own } } } });
  assert.strictEqual(viaLink(), false, 'the real path\'s project runs it as itself');
  put(config, { mcpServers: { ms365: wrapped }, projects: { [realProj]: { mcpServers: { ms365: wrapped } } } });
  assert.strictEqual(viaLink(), true, 'the filter under the real path\'s key');
  put(config, { mcpServers: { ms365: wrapped } });
  put(path.join(realDeep, '.mcp.json'), { mcpServers: { ms365: own } });
  assert.strictEqual(viaLink(), false, 'a .mcp.json above the real path only');
  fs.rmSync(path.join(realDeep, '.mcp.json'));
  put(config, { mcpServers: { ms365: wrapped }, projects: { [link]: { mcpServers: { ms365: own } } } });
  assert.strictEqual(viaLink(), false, 'the given path\'s project, as before');
  // a folder that isn't there has no real path: the given one alone
  put(config, { mcpServers: { ms365: wrapped } });
  assert.strictEqual(filtered({ cwd: path.join(root, 'not-there') }), true, 'no real path: the given one');

  // the cache, by path: a file is read again (opened) only when its mtime or its size has changed; a missing one is
  // looked for again each time
  const opened = [];
  fs.openSync = function (file, ...rest) { opened.push(String(file)); return open0.call(this, file, ...rest); };
  put(config, { mcpServers: { ms365: wrapped } });
  assert.strictEqual(filtered(), true);
  opened.length = 0;
  assert.strictEqual(filtered(), true);
  assert.deepStrictEqual(opened, [], 'nothing changed: nothing read again');
  // the same size, another mtime
  const same = JSON.stringify({ mcpServers: { ms365: Object.assign({}, wrapped, { command: '/gs/aw-mcp-filteR' }) } });
  assert.strictEqual(same.length, JSON.stringify({ mcpServers: { ms365: wrapped } }).length);
  put(config, same);
  opened.length = 0;
  assert.strictEqual(filtered(), false, 'rewritten, the same size: read again');
  assert.deepStrictEqual(opened, [config]);
  // another size, the same mtime
  put(config, { mcpServers: { ms365: wrapped, jira: own } }, tick);
  opened.length = 0;
  assert.strictEqual(filtered(), true, 'rewritten, the same mtime: read again');
  assert.deepStrictEqual(opened, [config]);
  // made since it was looked for, then gone
  put(above, { mcpServers: { ms365: own } });
  assert.strictEqual(filtered(), false, 'a .mcp.json made since: seen');
  fs.rmSync(above);
  assert.strictEqual(filtered(), true, 'gone: none');
  // at most 64 files are kept: the oldest goes first
  const empty = path.join(root, 'empty-home'), many = Array.from({ length: 65 }, (_, i) => path.join(root, 'many', 'f' + i));
  fs.mkdirSync(empty);   // no .claude.json: none of the home's is kept
  for (const d of many) put(path.join(d, '.mcp.json'), { mcpServers: { ms365: wrapped } });
  const inMany = (i) => filteredServer('ms365', { cwd: many[i], env: {}, home: empty, managedDir });
  for (let i = 0; i < many.length; i++) assert.strictEqual(inMany(i), true);
  opened.length = 0;
  inMany(64); inMany(1);
  assert.deepStrictEqual(opened, [], 'the newest 64 are kept');
  inMany(0);
  assert.deepStrictEqual(opened, [path.join(many[0], '.mcp.json')], 'the oldest was dropped');
} finally {
  fs.openSync = open0;
  fs.rmSync(root, { recursive: true, force: true });
}

console.log('mcpFiltered tests passed');
process.exitCode = 0;
