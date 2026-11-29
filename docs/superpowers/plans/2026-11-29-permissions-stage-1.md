# Per-folder permissions, stage 1 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use trivialpowers:subagent-driven-development (recommended) or trivialpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agentic Works' Claude tabs stop asking before what a Repos workspace's switches allow, and each workspace line in the Repos sidebar opens a tab where its switches are set.

**Architecture:** A pure rules module in the Agents part decides, for a tool call, its row, the folder that decides it and whether that folder's switch allows it. The Agents part keeps the switches (globalState) and the Repos part's last list of workspaces, and `ClaudeAgent._ask` asks it before it shows a card. The Repos part draws a shield button on each workspace line and a Permissions tab, which reads and sets the switches through two Agents commands.

**Tech Stack:** Node.js (CommonJS), the VS Code extension API, the Claude Agent SDK's `canUseTool`; plain `node test/*.test.js` tests with each part's `test/stubs.js`.

**Spec:** `docs/notes/108-permissions.md` (stage 1 of its [Stages](../../notes/108-permissions.md#stages)). Read [Which folders a workspace covers](../../notes/108-permissions.md#cover), [The switches](../../notes/108-permissions.md#switches) and [How a tab follows them](../../notes/108-permissions.md#apply) before any task.

The design holds every design decision; this plan holds build steps and code-level names only, and is deleted when the work merges. If a decision changes during the build, change the design in the same commit.

## Global Constraints

- Public repo: no company names, no lowercase company name, not the old name; tests use "Acme" (`test/noCompanyNames.test.js`, `test/noOldName.test.js`).
- Only Agentic Works' own Claude tabs change. Nothing reads or writes `~/.claude/settings.json` or a repository's `.claude/settings.json`; Codex tabs are unchanged in this stage.
- Defaults: every row on, but `mcpChange` ("Send, post or change in them") off.
- For Claude, a switch off means the card shows as today; nothing new is ever refused.
- Plan mode (`plan`): no switch answers anything.
- A question never waits on the Repos part.
- Row ids, labels and order (exact):
  `read` "Read files and search them", `edit` "Edit and create files", `delete` "Delete files", `shell` "Run shell commands", `commit` "git commit", `push` "git push", `web` "Fetch from the web", `mcpRead` "Read from Jira, Confluence, Teams, …", `mcpChange` "Send, post or change in them", `agents` "Start sub-agents".
- Each new test file is added to its part's `test:offline` script in that part's `package.json`.

## Review Focus

1. A symbolic link inside a covered folder that points into `~/.ssh`: the edit asks (Task 1 test `link out of a covered folder`).
2. A `Write` creating a file in a folder that does not exist yet: decided by its nearest existing folder (Task 1 test `a file not there yet`).
3. A relative path (`Grep` with `path: "src"`, or none): resolved against the tab's working folder (Task 1 test `relative and missing paths`).
4. `cd /git/other && git commit -m x && git push`: commit and push both found, decided by the tab's folder (Task 1 test `a compound command`).
5. The Repos part not installed, switched off, or throwing from `gannet.workspaces`: no exception reaches the tab, every question asks (Task 2 test `no Repos part`).

---

### Task 1: The rules (Agents)

**Files:**
- Create: `parts/agents/src/permissions.js`
- Test: `parts/agents/test/permissions.test.js` (add to `test:offline`)

**Interfaces:**
- Produces:
  - `ROWS: { id: string, label: string }[]`, in the order and words of Global Constraints.
  - `DEFAULTS: Record<rowId, boolean>` — all `true` but `mcpChange: false`.
  - `classifyCommand(command: string) => Set<'shell'|'delete'|'commit'|'push'>` — always holds `shell`.
  - `rowsFor(tool: string, input: object) => { rows: string[], path: string|null } | null` — `null` for a tool not in the design's table and for `AskUserQuestion`; `path` is the file or folder a file tool names (`file_path`, `notebook_path`, `path`), else `null` (decided by the tab's folder).
  - `coverOf(p: string, workspaces: string[], { asDir?: boolean, realpath?: (p) => string }) => string|null` — the deciding workspace's path.
  - `decide({ tool, input, mode, workdir }, { workspaces: string[], valuesOf: (ws) => Record<rowId, boolean>, realpath? }) => { from: string, rows: string[] } | null` — non-null means answer yes.
  - `describeAllowed(tool: string, input: object, from: string, home: string) => string`.

- [ ] **Step 1: Write the failing tests** in `parts/agents/test/permissions.test.js`, on a temp tree made in the test: `<tmp>/home` with `code/widgets/a.js`, `.ssh/id`, `notes.txt`, `code/widgets/.git/HEAD`, and `code/widgets/key` a symlink to `.ssh/id`; workspaces `[<tmp>/home, <tmp>/home/code]`.

```js
const P = require('../src/permissions.js');
// which folders a workspace covers (note 108)
assert.strictEqual(P.coverOf(`${H}/code/widgets/a.js`, WS), `${H}/code`, 'the deepest workspace');
assert.strictEqual(P.coverOf(`${H}/code/widgets/.git/HEAD`, WS), `${H}/code`, 'dot names inside a covered folder');
assert.strictEqual(P.coverOf(`${H}/.ssh/id`, WS), null, 'a dot folder of the workspace');
assert.strictEqual(P.coverOf(`${H}/notes.txt`, WS), null, 'a loose file of the workspace');
assert.strictEqual(P.coverOf(`${H}/code/widgets/key`, WS), null, 'link out of a covered folder');
assert.strictEqual(P.coverOf(`${H}/code/widgets/new/dir/b.js`, WS), `${H}/code`, 'a file not there yet');
assert.strictEqual(P.coverOf(H, WS, { asDir: true }), H, 'a tab working in the workspace folder itself');
assert.strictEqual(P.coverOf(`${H}/.ssh`, WS, { asDir: true }), null, 'a tab working in a dot folder');
// commands
assert.deepStrictEqual([...P.classifyCommand('cd /git/other && git commit -m x && git push')].sort(), ['commit', 'push', 'shell'], 'a compound command');
assert.deepStrictEqual([...P.classifyCommand('git -C /x push origin main')].sort(), ['push', 'shell']);
assert.deepStrictEqual([...P.classifyCommand('rm -rf build; ls')].sort(), ['delete', 'shell']);
assert.deepStrictEqual([...P.classifyCommand('git rm a.js')].sort(), ['delete', 'shell']);
assert.deepStrictEqual([...P.classifyCommand('echo "git push"')].sort(), ['shell'], 'words in quotes are not commands');
assert.deepStrictEqual([...P.classifyCommand('npm test')], ['shell']);
// tools
assert.deepStrictEqual(P.rowsFor('Edit', { file_path: '/a' }), { rows: ['edit'], path: '/a' });
assert.deepStrictEqual(P.rowsFor('Grep', { pattern: 'x' }), { rows: ['read'], path: null });
assert.deepStrictEqual(P.rowsFor('mcp__jira__jira_get_issue', {}), { rows: ['mcpRead'], path: null });
assert.deepStrictEqual(P.rowsFor('mcp__ms365__send-chat-message', {}), { rows: ['mcpChange'], path: null });
assert.deepStrictEqual(P.rowsFor('mcp__x__frobnicate', {}), { rows: ['mcpChange'], path: null }, 'a name that says neither is a change');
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
assert.strictEqual(P.describeAllowed('Edit', { file_path: `${H}/code/widgets/a.js` }, `${H}/code`, H), 'Edit ~/code/widgets/a.js — allowed (~/code)');
```

- [ ] **Step 2: Run it to see it fail**

Run: `cd parts/agents && node test/permissions.test.js`
Expected: FAIL, `Cannot find module '../src/permissions.js'`.

- [ ] **Step 3: Implement `parts/agents/src/permissions.js`**

- `coverOf`: resolve `p` (relative → caller resolves first), `realpath` it, or for a path that does not exist its nearest existing ancestor's realpath joined with the rest; realpath each workspace too. Take the deepest workspace `w` holding it (`path.relative` not starting with `..`). If `p` is `w` itself: covered only with `asDir`. Else its first segment under `w` must not start with `.`, and for a file (not `asDir`) the path must be more than one segment deep (a loose file is not covered).
- `classifyCommand`: split on `;`, `&&`, `||`, `|`, newlines, outside quotes; in each segment drop leading `VAR=x` words and `sudo`/`env`/`command`; first word `rm`/`rmdir`/`unlink` → delete; first word `git`, skipping `-C <arg>`, `-c <arg>` and other `-` options, subcommand `commit`/`push`/`rm` → commit/push/delete.
- `rowsFor`: the design's tool table. Read tools `Read`, `Grep`, `Glob`, `LS`, `NotebookRead`; edit tools `Edit`, `MultiEdit`, `Write`, `NotebookEdit`; `Bash`, `BashOutput`, `KillShell` → `classifyCommand(input.command)` rows (`shell` only for the last two); `WebFetch`, `WebSearch` → `web`; `Task`, `Agent` → `agents`; `mcp__<server>__<tool>`, except `mcp__codebase__*` (→ `null`), → `mcpRead` when the tool part starts with `get`, `list`, `search`, `read`, `download`, `find`, `query`, `fetch`, `view` or `show` (split on `_`, `-` and the server's prefix such as `jira_`, `confluence_`), else `mcpChange`.
- `decide`: `null` when `mode === 'plan'` or `rowsFor` is `null`. The folder is `rows.path` resolved against `workdir` (file tools; `Grep`/`Glob`/`LS` with no path use `workdir` as a folder), else `workdir` with `asDir: true`. Every row in `rows` must be `true` in `valuesOf(from)`.
- `describeAllowed`: `<tool> <target> — allowed (<from>)`, target the path or the command's first 60 characters, both with home as `~`.

- [ ] **Step 4: Run it to see it pass**

Run: `cd parts/agents && node test/permissions.test.js`
Expected: no output, exit 0.

- [ ] **Step 5: Commit**

```bash
git add parts/agents/src/permissions.js parts/agents/test/permissions.test.js parts/agents/package.json
git commit -m "Agents: the rules for what a workspace's switches allow (note 108)"
```

### Task 2: The switches and the workspaces, kept by the Agents part

**Files:**
- Modify: `parts/agents/src/permissions.js` (add the host)
- Modify: `parts/agents/src/extension.js` (`PerchView` constructor; command registrations near `perch.codebaseIndex.toggle`, line ~3508)
- Test: `parts/agents/test/permissions.test.js`, `parts/agents/test/host.test.js`

**Interfaces:**
- Consumes: Task 1's `ROWS`, `DEFAULTS`, `decide`.
- Produces:
  - `createPermissionsHost({ memento, run: (id, ...args) => Promise<any>, title: () => string, now?: () => number })` with:
    - `valuesOf(ws: string) => Record<rowId, boolean>` — `DEFAULTS` overlaid with what is kept.
    - `set(ws: string, row: rowId|'all', value: boolean) => Promise<void>` — stores only values that differ from `DEFAULTS`, under globalState key `perch.permissions` as `{ [ws]: { [row]: boolean } }`.
    - `view(ws: string) => { path, title, all: true|false|null, rows: { id, label, value }[] }`.
    - `workspaces() => string[]` — the last answer of `gannet.workspaces`, `[]` before the first; calling it starts a refresh in the background when the answer is older than 10 s, never awaited.
    - `refresh() => Promise<void>` — asks `gannet.workspaces`; a throw or a non-array keeps the last answer.
    - `decide(req)` — Task 1's `decide` with `workspaces()` and `valuesOf`; `null` whenever the kept value under
      `perch.permissions` is there but is not an object of objects of booleans (the store cannot be read).
    - `view(ws)` then carries `broken: true`, and `set` replaces the unreadable value with the one change.
  - `PerchView.permissions` — one host, `title` = `companyGateway().name` or `"Claude"`; `refresh()` called at activation and when a Claude tab starts its agent.
  - Commands `perch.permissions.get(path: string) => view|null` and `perch.permissions.set({ path, row, value }) => view|null` (`null` for a path that is not a string or a row not in `ROWS` and not `'all'`).

- [ ] **Step 1: Write the failing tests.** In `permissions.test.js`, with a fake memento and `run`:

```js
const h = P.createPermissionsHost({ memento: mem, run, title: () => 'Acme AI Gateway', now: () => t });
assert.deepStrictEqual(h.workspaces(), [], 'nothing before the first answer');
await h.refresh(); assert.deepStrictEqual(h.workspaces(), ['/git']);
await h.set('/git', 'push', false);
assert.deepStrictEqual(mem.get('perch.permissions'), { '/git': { push: false } }, 'only what differs from the default');
await h.set('/git', 'push', true); assert.deepStrictEqual(mem.get('perch.permissions'), {});
await h.set('/git', 'all', true);
assert.strictEqual(h.valuesOf('/git').mcpChange, true); assert.strictEqual(h.view('/git').all, true);
await h.set('/git', 'read', false); assert.strictEqual(h.view('/git').all, null, 'rows differ: neither');
assert.strictEqual(h.view('/git').title, 'Acme AI Gateway');
// no Repos part: run throws, or answers nothing
const bad = P.createPermissionsHost({ memento: mem2, run: async () => { throw new Error('command not found'); }, title: () => 'Claude' });
await bad.refresh(); assert.deepStrictEqual(bad.workspaces(), []);
assert.strictEqual(bad.decide({ tool: 'Edit', input: { file_path: '/git/a/b.js' }, mode: 'default', workdir: '/git/a' }), null, 'no Repos part');
// a store that cannot be read: every question asks, and the tab says so
const broken = P.createPermissionsHost({ memento: memOf({ 'perch.permissions': 'garbage' }), run, title: () => 'Claude' });
await broken.refresh();
assert.strictEqual(broken.decide({ tool: 'Edit', input: { file_path: '/git/a/b.js' }, mode: 'default', workdir: '/git/a' }), null);
assert.strictEqual(broken.view('/git').broken, true);
// stale: asked again in the background, not awaited
t += 11000; let asked = 0; /* run counts */ h.workspaces(); assert.strictEqual(asked, 1);
```

In `host.test.js`: `m.ui.commandAnswers = { 'gannet.workspaces': ['/tmp/ws'] }`; after install, `await m.commands['perch.permissions.get']('/tmp/ws')` has `rows.length === 10` and `title === 'Claude'`; `perch.permissions.set({ path: '/tmp/ws', row: 'nope', value: false })` is `null`.

- [ ] **Step 2: Run them to see them fail**

Run: `cd parts/agents && node test/permissions.test.js && node test/host.test.js`
Expected: FAIL, `P.createPermissionsHost is not a function`.

- [ ] **Step 3: Implement** `createPermissionsHost` in `permissions.js`; in `PerchView`'s constructor `this.permissions = createPermissionsHost({ memento: context.globalState, run: (id, ...a) => vscode.commands.executeCommand(id, ...a), title: () => (this.companyGateway() || {}).name || 'Claude' })` and `this.permissions.refresh()` once; register the two commands.

- [ ] **Step 4: Run them to see them pass**

Run: `cd parts/agents && node test/permissions.test.js && node test/host.test.js`
Expected: no output from the first; `HOST OK`.

- [ ] **Step 5: Commit**

```bash
git add parts/agents/src/permissions.js parts/agents/src/extension.js parts/agents/test/permissions.test.js parts/agents/test/host.test.js
git commit -m "Agents: keep a workspace's switches and the Repos part's workspaces (note 108)"
```

### Task 3: A Claude tab answers by the switches

**Files:**
- Modify: `parts/agents/src/claudeAgent.js` (`_ask`, line ~133; constructor jsdoc)
- Modify: `parts/agents/src/extension.js` (the `new ClaudeAgent({...})` call, line ~936; the event switch, line ~901)
- Test: `parts/agents/test/claudeAgent.test.js`, `parts/agents/test/host.test.js`

**Interfaces:**
- Consumes: `PerchView.permissions.decide(req)`, `describeAllowed`.
- Produces:
  - `ClaudeAgent` option `autoAllow?: (toolName: string, input: object) => { from: string, rows: string[] } | null`. In `_ask`, before any event, for a tool that is not `AskUserQuestion`: when it returns non-null, emit `{ kind: 'allowed', tool, input, from }` and return `{ behavior: 'allow', updatedInput: input }`; no card, no `askPermission`. A throw counts as `null`.
  - The session passes `autoAllow: (tool, input) => this.view.permissions.decide({ tool, input, mode: this.mode, workdir: this.workdir() })`, reading `this.mode` at each question, and calls `this.view.permissions.refresh()` where it builds the agent.
  - An `allowed` event goes into the history as `{ kind: 'note', text: describeAllowed(tool, input, from, os.homedir()) }` and is posted like any note; it does not set `attention`.

- [ ] **Step 1: Write the failing tests.** In `claudeAgent.test.js`, a `ClaudeAgent` with `emit` collecting events and `askPermission` counting calls:

```js
const a = new ClaudeAgent({ emit, askPermission: async () => { asked++; return { decision: 'allow' }; }, autoAllow: (t) => (t === 'Edit' ? { from: '/git', rows: ['edit'] } : null) });
assert.deepStrictEqual(await a._ask('Edit', { file_path: '/git/w/a.js' }, {}), { behavior: 'allow', updatedInput: { file_path: '/git/w/a.js' } });
assert.strictEqual(asked, 0, 'no card'); assert.ok(events.some((e) => e.kind === 'allowed' && e.from === '/git'));
assert.ok(!events.some((e) => e.kind === 'permission'), 'no permission event');
await a._ask('Bash', { command: 'ls' }, {}); assert.strictEqual(asked, 1, 'not allowed: the card');
const q = { questions: [{ question: 'x', options: [] }] };
const b = new ClaudeAgent({ emit, askPermission: async () => ({ decision: 'deny' }), autoAllow: () => ({ from: '/git', rows: [] }) });
await b._ask('AskUserQuestion', q, {}); assert.ok(events.some((e) => e.kind === 'question'), 'a question is never answered by a switch');
const c = new ClaudeAgent({ emit, askPermission: async () => { asked++; return { decision: 'allow' }; }, autoAllow: () => { throw new Error('x'); } });
await c._ask('Edit', { file_path: '/a' }, {}); assert.strictEqual(asked, 2, 'a throw asks');
```

In `host.test.js`: with `gannet.workspaces` answering a temp workspace and a Claude tab working in a folder inside it, an `allowed` event the stub agent emits shows as a note `Edit … — allowed (…)` in the tab's events, and the tab's `attention` stays false. The agent the host builds is given an `autoAllow` that returns `null` when the tab's mode is set to `plan`.

- [ ] **Step 2: Run them to see them fail**

Run: `cd parts/agents && node test/claudeAgent.test.js && node test/host.test.js`
Expected: FAIL at `no card`.

- [ ] **Step 3: Implement** the option in `_ask`, the session's `autoAllow` and `refresh()`, and the `allowed` case in the event switch.

- [ ] **Step 4: Run the part's tests**

Run: `cd parts/agents && npm run -s test:offline`
Expected: every suite's OK line, exit 0.

- [ ] **Step 5: Commit**

```bash
git add parts/agents/src/claudeAgent.js parts/agents/src/extension.js parts/agents/test/claudeAgent.test.js parts/agents/test/host.test.js
git commit -m "Agents: a Claude tab does without asking what its folder's switches allow (note 108)"
```

### Task 4: The shield button and a workspace's Permissions tab (Repos)

**Files:**
- Create: `parts/repos/src/permissionsPanel.js`, `parts/repos/media/permissions.js`, `parts/repos/media/permissions.css`
- Modify: `parts/repos/src/extension.js` (commands table near `gannet.removeWorkspace`, line ~322; `gannet.openRepoPanel`, line ~351)
- Modify: `parts/repos/media/page.js` (the workspace line, line ~105), `parts/repos/src/sidebar.js` (`case 'ws'`, line ~94; `features()`, line 24)
- Modify: `package.json` via `parts/repos/part.json` if the commands are declared there, then `make manifest`
- Test: `parts/repos/test/permissionsPanel.test.js` (add to `test:offline`), `parts/repos/test/page.test.js`, `parts/repos/test/sidebar.test.js`

**Interfaces:**
- Consumes: `perch.permissions.get(path)`, `perch.permissions.set({ path, row, value })` (Task 2); `pickColumn` from `src/repoPanel.js`.
- Produces:
  - Command `gannet.workspaces() => string[]`: the listed workspaces that exist (`workspaces.list().filter(W.exists)`).
  - Command `gannet.openPermissions({ path })`: opens or shows the workspace's tab (view type `gannet.permissions`, one per path, titled with the path as `~`, placed by `pickColumn`, `retainContextWhenHidden`); a serializer brings it back after a reload from the page's saved `{ path }`, checked to be a listed workspace.
  - `createPermissionsPanels({ vscode, media, run, label: (path) => string })` in `permissionsPanel.js`, with `open(spec)` and `dispose()`.
  - Page messages: page → host `{ type: 'ready' }`, `{ type: 'set', row, value }`, `{ type: 'retry' }`; host → page `{ type: 'view', view, label }` or `{ type: 'notRunning' }`.
  - `features()` gains `agents: <agenticWorks.agents.enabled !== false>`; the shield is drawn only when it is true.

- [ ] **Step 1: Write the failing tests.**
  - `page.test.js`: a workspace line, with `features.agents === true`, has `<button class="act" data-act="permissions" title="Permissions">`; with `agents === false`, none; a missing workspace has none.
  - `sidebar.test.js`: a `{ type: 'ws', act: 'permissions', path: '/git' }` message runs `gannet.openPermissions` with `{ path: '/git' }`.
  - `permissionsPanel.test.js`, with the repos stubs and `run` answering `perch.permissions.get`:

```js
await panels.open({ path: '/git' }); await panels.open({ path: '/git' });
assert.strictEqual(ui.panels.length, 1, 'one tab per workspace');
ui.panels[0].fire({ type: 'ready' }); await flush();
const v = ui.panels[0].got.find((m) => m.type === 'view');
assert.strictEqual(v.view.rows.length, 10); assert.strictEqual(v.label, '/git');
ui.panels[0].fire({ type: 'set', row: 'push', value: false }); await flush();
assert.deepStrictEqual(runs.find(([id]) => id === 'perch.permissions.set').slice(1), [{ path: '/git', row: 'push', value: false }]);
// the Agents part not answering
run = async () => undefined; ui.panels[0].fire({ type: 'retry' }); await flush();
assert.ok(ui.panels[0].got.some((m) => m.type === 'notRunning'));
// the page: the header's words, the column's title, the note under delete/commit/push, escaped
const html = PAGE.viewHtml(v.view, '/git');
assert.ok(html.includes("What Agentic Works' Claude tabs may do in /git's folders without asking first."));
assert.ok(html.includes('Covers every folder in /git whose name does not start with a dot, and everything inside them.'));
assert.ok(html.includes("Found in the command's words. To be asked before every command, turn Run shell commands off."));
assert.ok(PAGE.viewHtml({ ...v.view, broken: true }, '/git').includes('The switches could not be read, so every tab asks.'));
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd parts/repos && node test/page.test.js && node test/sidebar.test.js && node test/permissionsPanel.test.js`
Expected: FAIL at the shield button.

- [ ] **Step 3: Implement.** The page draws a table: the **All** row (on, off, or neither when `all` is `null`), then each row with a switch in one column headed `view.title`; the note under the `delete`, `commit` and `push` rows. A click posts `set` and the host answers with the view `perch.permissions.set` returns. Use the theme's colours as `media/repo.css` does; the shield icon is the codicon `shield` drawn as `page.js`'s other icons are.

- [ ] **Step 4: Run the part's tests**

Run: `cd parts/repos && npm run -s test:offline`
Expected: every suite's OK line, exit 0.

- [ ] **Step 5: Commit**

```bash
git add parts/repos package.json
git commit -m "Repos: a workspace's Permissions tab, from a shield on its line (note 108)"
```

### Task 5: Closing

**Files:**
- Modify: `docs/notes/108-permissions.md`, `parts/agents/README.md`, `parts/repos/README.md`
- Delete: `docs/superpowers/plans/2026-11-29-permissions-stage-1.md`

- [ ] **Step 1: Run everything**

Run: `make test` from the repo root.
Expected: exit 0, the manifest check passing.

- [ ] **Step 2: Bring note 108 up to what was built:** stage 1 marked **Built**, with any ruling made during the build; the commit that still holds this plan, by its SHA, with `git show <sha>:docs/superpowers/plans/2026-11-29-permissions-stage-1.md`; the PR number if the work goes through one.

- [ ] **Step 3: Link both ways:** the Agents and Repos READMEs each get a short paragraph on the switches that links to note 108; note 108 links to both READMEs.

- [ ] **Step 4: Delete the plan and commit**

```bash
git rm docs/superpowers/plans/2026-11-29-permissions-stage-1.md
git add docs/notes/108-permissions.md parts/agents/README.md parts/repos/README.md
git commit -m "Note 108 stage 1: the design records what was built; the plan is deleted"
```
