# Connections, stage 1: the page and what the parts tell it — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use trivialpowers:subagent-driven-development (recommended) or
> trivialpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One page, **Agentic Works: Connections**, shows every connection as it is now, each with its own way back,
and the views that have lost a connection link to it.

**Architecture:** Each part answers its rows through a command of its own, `<prefix>.connectionState({ fresh })`,
which never throws. Whenever that answer changes, the part raises a number in the context key `<prefix>.connection`,
which the root watches the way Get started watches the parts' sign-in keys. The root's page (`src/connections.js`,
`src/connectionsPage.js`) asks the parts, cleans what they say (`src/connectionRows.js`), and draws the rows in Get
started's look, using Get started's own sign-in controls. Task 1 moves those controls into shared modules
(`src/signInControls.js`, `src/signInActions.js`). The views open the page with `agenticWorks.connections({ row })`,
after finding that command with `getCommands`.

**Tech Stack:** VS Code extension API (webview panels and views, context keys). Plain Node tests:
- the root: assert scripts with an `ok - <name>` runner;
- Teams, Jira and Pull Requests: `node:test`;
- Repos and Agents: assert scripts that print `<NAME> OK`;
- jsdom for the pages.

**Spec:** `docs/notes/110-connections.md`, design section
[A page for every connection](../../notes/110-connections.md#design). This plan builds stage 1 of
[Stages](../../notes/110-connections.md#design-stages). The calls it made are in
[The builder's calls](../../notes/110-connections.md#design-calls), from 20 on.

The design holds every design decision; this plan holds build steps and code-level names only, and is deleted when
the work merges. If a decision changes during the build, change the design in the same commit.

## Global Constraints

- **Before Task 1:**
  - Merge main into works3. Main is 25 commits ahead (release 1.1.22), and the merge conflicts only in
    `docs/notes/101-agentic-works.md`, where both sides' entries are kept. Sean or the works session decides when.
  - Then run `make deps` once. This worktree has no `node_modules`, and the jsdom tests and the parts' suites need
    them.
  - Line numbers below are from works3 before that merge. Go by the names they point at.
- Every commit names its files: never `git add -A` or `-a`. Messages end with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- No new dependencies. A part never requires the root's `src/`. A part runs an `agenticWorks.*` command only after
  finding it in `vscode.commands.getCommands(true)`, cached and cleared on `vscode.extensions.onDidChange`. That is
  the pattern of `parts/pull-requests/src/handoff.js:9-15`.
- An answer carries only the fields of `Row` (Task 2): no token, key, code or file contents. As on Get started, the
  Teams code reaches the page through `chirp.signInCode`, and the GitHub code through the root's own flow.
- `src/company.js` is not touched: it must stay byte-identical to `parts/agents/src/company.js`.
- `package.json` is generated. After changing `agentic-works.contributes.json`, run `node scripts/build-manifest.js`,
  commit `package.json` with it, and `node scripts/build-manifest.js --check` passes.
- **Words on screen, verbatim:**
  - the command: `Agentic Works: Connections`
  - the tab: `Connections`
  - the heading: `Connections for <title>`, or `Connections for Agentic Works` without a company file
  - the top line: `Checked HH:MM`, `Not checked yet` before any check, the button `Check all`, and `Checking all…`
    while it runs
  - the views' link: `All connections…`
  - the rows' names: `Sign in to GitHub`; `steps.gateway`, or `Connect Claude`; `steps.tools`, or
    `Connect your tools`; `Sign in to Teams`; `Connect Jira and Confluence`; `Codex`
  - the rows' lines, marks and times, the details' words, and the four new reasons: calls 22, 33 and 34, verbatim
  - the details' labels: `Now`, `Why`, `What it stopped`, `What Sign In does`
  - "as of" as `as of HH:MM`, or `as of 28 Nov 09:12` when not today; 24-hour, local time
- **Values:**
  - a plain ask waits 2000 ms; Check all waits 10000 ms for each part;
  - each part's own poll: Teams 30000 ms, Jira 60000 ms, Pull Requests 60000 ms, Agents 300000 ms; Repos none;
  - the page's Sign In for a part with a token file waits 5000 ms before the tool's sign-in;
  - an answer is cut to: a reason of 300 characters (299 and `…`), 20 accounts, 5 notes, and times no later than
    now + 60000 ms.
- Test names, people and companies: `Acme Works`, `Acme AI Gateway`, `lee@acme.example`, `https://acme.atlassian.net`,
  the logins `lee` and `mina`, the tools row `acme365` named `Acme 365`, and the token file
  `/home/lee/.acme-365-token.json`. No company names anywhere: from the root, `node test/noCompanyNames.test.js` and
  `node test/noOldName.test.js` stay green.
- **A task is done when the suites it touches are green:**
  - the root: `node test/<file>.test.js` for each file it touches, which ends `<file> passed (N)`;
  - Teams: `cd parts/teams && npm run -s test`;
  - Jira: `cd parts/jira && npm test`;
  - Pull Requests: `cd parts/pull-requests && npm test`;
  - for those three: `fail 0`;
  - Repos: `cd parts/repos && npm run -s test:offline`;
  - Agents: `make -C parts/agents test-offline`;
  - for those two: every file prints `<NAME> OK`.

## Review Focus

1. **A part that answers badly.** Its command is missing, throws, takes 30 s, or answers junk: no `rows`, an unknown
   `state`, a 1 MB `reason`, a `since` in the future, a `token` field.
   - Expected: `<Name> isn't running.` for missing or throwing, and `<Name> didn't answer in time.` once past the
     limit.
   - Otherwise the answer is cut to `Row`'s fields and sizes; nothing else from it reaches the page, and the page
     never waits past the limit.
   - Owned by Tasks 2 and 11.
2. **A burst of change signals:** a network flapping, 50 signals in a second. Expected: at most one ask in flight
   per part, and one queued; no ask while the page is closed. Owned by Task 11.
3. **Two ways in at once, and a page closed mid-sign-in.** The palette and a view's link fire in the same second, or
   the page is closed while a Teams sign-in waits and opened again. Expected: one panel, at the last row asked for,
   and the Teams row still waiting, with its code. Owned by Task 11.
4. **A page message that tries to steer the host:** `select` for a row it wasn't sent; `openLink` to `command:`,
   `file:` or `http:`; `githubAccount` for a login it wasn't sent. Expected: ignored. Owned by Task 11.
5. **A shared token file that disagrees with Teams.** Its tools row reads connected while Teams is signed out; or no
   tools row names the file.
   - Expected: the view's button and the page's Sign In still run the tool's sign-in (`force`).
   - With no row, the view's button reads the file again, and `chirp.signIn` and `agenticWorks.teamsSignIn` never
     call each other in a loop.
   - Owned by Tasks 3 and 5.

---

### Task 1: Get started's sign-in controls, shared

**Files:**
- Create: `src/signInControls.js`, `src/signInActions.js`
- Modify: `src/getStartedPage.js`. What moves:
  - `BUILD.github` (57-90);
  - `BUILD.claude` with `buildClaude` (116, 258-466);
  - `BUILD.teams` (146-172) and `BUILD.jira` (174-210);
  - their painting in `showState` (525-563);
  - the CSS at 592-639, apart from `TOOLS_ROWS_CSS`.
- Modify: `src/getStarted.js`. What moves:
  - `onMessage`'s cases `agents`, `jiraForm`, `github`, `githubCopyCode`, `githubOpenPage`, `githubCancel`,
    `teamsSignIn`, `teamsCopyCode`, `teamsCancel`, `jiraSignIn`;
  - `teamsSignIn()` (508-528), `readTeamsCode()` (609-619), `openTeamsCodePage()` (627-647), and the key-status poll
    (117-126);
  - the `claude`, `github`, `teams` and `jira` parts of `state()` (286-330).
- Test: `test/signInActions.test.js` (new). `test/getStarted.test.js` and `test/getStartedPage.test.js` are not changed.

**Interfaces:**
- Produces:
  - `STEP_PAGE_CSS: string`: Get started's look (`src/signInControls.js`).
  - `signInControlsScript(): string` returns the source of
    `function SignInControls(vscode, post, ToolsList, JIRA_TOKEN_PAGE)`, which returns `{ build(id, el), show(state) }`
    for the ids `github`, `claude`, `teams` and `jira`. A control sends its messages through `post(m)`.
  - `class SignInActions({ agenticWorks, vscode, post, onChange, log, deps = { startCodeCommand } })`:
    - `handle(m): Promise<boolean>`: true for the ten message types above;
    - `state(): { claude, github, teams, jira }`, exactly as Get started's state carries them today;
    - `waiting(id): boolean`, `contextChanged(key)` and `dispose()`;
    - it calls `onChange()` whenever its state changes.

- [ ] **Step 1: Write the failing tests** in `test/signInActions.test.js`. Use the runner of
  `test/getStarted.test.js:13-16, 1188-1203`.
  - `each page's actions post to that page only`:
    - set-up: two `SignInActions` over one fake `agenticWorks` whose `jay.signInWith` answers
      `'That API token was not accepted.'`;
    - act: `a.handle({ type: 'jiraForm', site: 'https://acme.atlassian.net', email: 'lee@acme.example', token: 't' })`;
    - expect: `a`'s posts hold `{ type: 'jira', error: 'That API token was not accepted.' }`, and `b`'s hold nothing.
  - `a walkthrough message is not taken`: `handle({ type: 'emailSave', email: 'lee@acme.example' })` resolves false.
  - `dispose stops a running Teams code helper`:
    - set-up: a fake `deps.startCodeCommand` that records its `stop()`;
    - act: `teamsCopyCode` while `chirp.signInCodeWaiting` is true and `chirp.signInCode` answers
      `{ userCode: 'K7Q4M2XP', verificationUri: 'https://microsoft.com/devicelogin' }`, then `dispose()`;
    - expect: `stop` was called.
- [ ] **Step 2: Run them.** `node test/signInActions.test.js`
  Expected: FAIL with `Cannot find module '../src/signInActions'`.
- [ ] **Step 3: Move the code.**
  - `GetStarted` makes one `SignInActions` in its constructor, with `post: (m) => this.post(m)` and
    `onChange: () => this.refresh()`.
  - Its `onMessage` asks `handle(m)` first.
  - Its `state()` spreads in `state()`'s four keys.
  - Its context listener passes each key to `contextChanged`, and its `dispose` calls the actions' `dispose`.
  - Its page builds those four steps with `SignInControls`, and its CSS is `STEP_PAGE_CSS`.
  - Nothing either page shows or sends changes.
- [ ] **Step 4: Run them, with Get started's.**
  ```bash
  node test/signInActions.test.js && node test/getStarted.test.js && node test/getStartedPage.test.js \
    && node test/toolsRows.test.js
  ```
  Expected: all pass; `getStarted.test.js passed (47)`.
- [ ] **Step 5: Commit** these files: `src/signInControls.js`, `src/signInActions.js`, `src/getStarted.js`,
  `src/getStartedPage.js` and `test/signInActions.test.js`.
  Message: "Get started: its sign-in controls as pieces another page can use (note 110)".

### Task 2: An answer, cleaned, and the page's rows

**Files:**
- Create: `src/connectionRows.js`
- Test: `test/connectionRows.test.js`

**Interfaces:**
- Produces:
  - `STATES`, in this order: `connected`, `signedOut`, `offline`, `throttled`, `refused`, `unreachable`,
    `unchecked`, `checking`, `waiting`.
  - `cleanAnswer(raw, now): Row[]`, where:
    - `Row = { id, state, who?, reason?, since?, asOf?, stopped?, notes?: string[], accounts?: Account[] }`;
    - `Account = { login, via: 'gh'|'vscode', state, reason? }`.
  - `pageRows({ company, shown, titles, answers, tools, tokenFiles, now }): PageRow[]`.
  - The inputs:
    - `shown = { github, claude, tools, teams, jira, codex }`, as booleans;
    - `titles` maps a part id to its title;
    - `answers` maps a part id (`agents`, `jira`, `teams`, `pullRequests`, `repos`) to `{ rows }`,
      `{ error: 'notRunning' }` or `{ error: 'timeout' }`;
    - `tools` is the Tools rows (with `checkedAt`);
    - `tokenFiles = { teams, jira }` holds the parts' `signIn.tokenFile`.
  - `PageRow = { id, name, state, line, mark, asOf, asOfText, since, open, reason, notes, accounts, tool, details }`:
    - `state` is one of `STATES`, or `notRunning`, which only the page has;
    - `tool` is the tools row whose `doneWhen` file is the part's token file, or null;
    - `details = { now, why, stopped, does }`.
  - `asOfText(ms, now): string`, and `LINES`, which maps each state to its line. A connected `claude` or `codex` row
    reads `Connected with <who>`; any other `Signed in as <who>`, or `Connected` with no who.
- Your tools' row:
  - each Tools row's `state` maps as: `connected`; `notConnected` to `signedOut`, with its `reason`; `connecting`
    to `waiting`; `checking`; `unknown` to `unchecked`;
  - the row's state is the worst of them, in the order of the marks (✗, then !, then …, then ✓), and its `asOf` the
    oldest `checkedAt`;
  - its `stopped` is `Claude's use of these tools.`

- [ ] **Step 1: Write the failing tests** in `test/connectionRows.test.js`, with values from the Global Constraints and
  calls 22, 25 and 33:
  - `an answer keeps only Row's fields, cut to size`:
    - `token` and `extra` are dropped;
    - a 400-character reason becomes 299 characters and `…`;
    - 25 accounts become 20;
    - `since: now + 120000` and `asOf: NaN` are dropped;
    - an unknown state becomes `unchecked`;
    - `null`, `'x'` and `{ rows: 'x' }` all give `[]`.
  - `the rows come in Get started's order`:
    - with a company file: `github, claude, tools, teams, jira, codex`;
    - without one: `claude, teams, jira, github, codex`;
    - a row whose `shown` is false is left out.
  - `names come from the company file`: `steps.gateway: 'Connect Acme AI Gateway'` and
    `steps.tools: 'Connect your Acme tools'`; the defaults otherwise; Codex is `Codex`.
  - `lines and marks`:
    - Teams connected as `lee@acme.example` reads `Signed in as lee@acme.example` with `✓`;
    - Claude connected with `who: 'your Claude subscription'` reads `Connected with your Claude subscription`;
    - `{ error: 'notRunning' }` is state `notRunning`, and reads `Teams isn't running.` with `✗`;
    - `{ error: 'timeout' }` is state `unchecked`, the line `Not checked yet`, the reason
      `Teams didn't answer in time.`, and `!`;
    - checking is `…`.
  - `GitHub joins Pull Requests' and Repos' accounts`:
    - `lee · gh`, connected, and `mina · VS Code`, signed out, make the row `signedOut`, open;
    - all connected reads `Signed in as lee, mina`, closed.
  - `a part and its tool disagree`:
    - set-up: `tokenFiles.teams = '/home/lee/.acme-365-token.json'`, with a tools row `acme365` (`Acme 365`)
      connected whose `doneWhen.file` is that file;
    - Teams answers `signedOut`;
    - expect: the row is `signedOut`, `notes` include `Acme 365: Connected`, `tool.id === 'acme365'`, and
      `details.does` is `Runs Acme 365's sign-in. Teams comes back once it has written its file.`
  - `your tools' row is its worst tool`:
    - set-up: `acme365` connected with `checkedAt` t2, and a second row `notConnected` with reason `HTTP 401` and
      `checkedAt` t1 < t2;
    - expect: the row is `signedOut`, open, with `asOf` t1;
    - with the second row `connecting` instead, the row is `waiting`.
  - `the details`:
    - `now` reads `Signed out, since 14:02`;
    - `why` is the reason;
    - `stopped` is the answer's, and the tools row's is `Claude's use of these tools.`;
    - `does` is call 33's text for each row.
  - `as of`: same day `as of 09:12`; the day before `as of 28 Nov 09:12`; no `asOf` gives `''`.
- [ ] **Step 2: Run them.** `node test/connectionRows.test.js` Expected: FAIL, module not found.
- [ ] **Step 3: Implement `src/connectionRows.js`.** It is pure: no `vscode`, and no clock but `now`.
- [ ] **Step 4: Run them.** Expected: `connectionRows.test.js passed (9)`.
- [ ] **Step 5: Commit** `src/connectionRows.js` and `test/connectionRows.test.js`.
  Message: "Connections: a part's answer, cleaned, and the page's rows (note 110)".

### Task 3: The root's sign-ins, for the page

**Files:**
- Modify: `src/extension.js`:
  - `toolSignIn` (388-401);
  - the `agenticWorks.teamsSignIn` and `agenticWorks.jiraSignIn` registrations (598-599);
  - the end of `startGithubSignIn` (432-433);
  - `onToolsMessage`'s `copyAndOpen` (308-327).
- Modify: `src/tools.js` (the constructor, and `_set` at 239-248).
- Test: `test/tools.test.js`, `test/loader.test.js`

**Interfaces:**
- Produces:
  - `toolSignIn(section, fallback, { panel = true, args = [], force = false, reveal })`:
    - with `force`, a row that reads connected is signed in again;
    - with `reveal`, `connectTool` brings that page forward, in place of Get started.
  - `agenticWorks.teamsSignIn(opts)` and `agenticWorks.jiraSignIn(opts)` pass on `force: opts.force === true`.
  - Each Tools row has `checkedAt`: the ms when its last check or sign-in ended, or null.
  - `new Tools({ …, now = Date.now })`.

- [ ] **Step 1: Write the failing tests.**
  - In `tools.test.js`: `a check sets checkedAt`. With `now: () => 1764000000000`, `checkedAt` is null first, then
    1764000000000.
  - In `loader.test.js`:
    - `teamsSignIn with force signs in a connected row again`: given a company file with an `acme365` mcpTool row
      whose `doneWhen` is `teams.signIn.tokenFile`, and the row connected, the row's login tool is called.
    - `without force, a connected row is left alone`: as today.
    - `with force and no tools row for the file, it falls back to chirp.signIn, once`: the loop guard's root half.
    - `the GitHub sign-in refreshes Repos as well as Pull Requests`: after a sign-in that succeeds, the executed
      commands include `kestrel.refresh` and `gannet.refresh`, and the latter only while Repos runs.
    - `a shared Teams row's Copy code & open runs the company's code helper`:
      - set-up: the company file has `teams.codeCommand: ['/opt/acme/code-page']`, and the row prompts
        `{ code: 'K7Q4M2XP', url: 'https://microsoft.com/devicelogin' }`;
      - act: `copyAndOpen`;
      - expect: the helper starts with `['/opt/acme/code-page', 'https://microsoft.com/devicelogin']` and
        `AGENTIC_WORKS_DEVICE_CODE=K7Q4M2XP`, and stops when the row leaves `connecting`.
- [ ] **Step 2: Run them.** `node test/tools.test.js; node test/loader.test.js` Expected: the six new tests FAIL.
- [ ] **Step 3: Implement them.**
  - The helper is `startCodeCommand` (`src/codeCommand.js:22-57`). With no `teams.codeCommand`, the row's
    `copyAndOpen` stays as it is.
- [ ] **Step 4: Run them.** Expected: both files pass.
- [ ] **Step 5: Commit** `src/extension.js`, `src/tools.js`, `test/tools.test.js` and `test/loader.test.js`.
  Message: "Root: a tool's sign-in run again on request; the GitHub sign-in refreshes Repos (note 110, gap 31)".

### Task 4: Teams answers its row

**Files:**
- Modify: `parts/teams/src/extension.js`
- Test: `parts/teams/test/host.test.js`

**Interfaces:**
- Produces:
  - `chirp.connectionState(opts): Promise<{ rows: [Row] }>`, with one row, id `teams`;
  - the context key `chirp.connection`, a number;
  - neither is in `package.json`.
- The row:
  - `connected`: signed in, with no `s.status` or `s.throttle`. `who` is `accountRow().username`.
  - `offline`: `s.status.kind === 'offline'`, with reason `Offline, retrying`.
  - `throttled`: `s.throttle`, with reason `Teams is throttling, retrying`.
  - `waiting`: `s.signIn.stage` is `waiting` or `code`.
  - `signedOut`: the reason is `s.status.text` when its kind is `signin` or `error`, else `Signed out`.
  - `unchecked`: before the first answer from Microsoft.
  - `stopped`: `The Teams view's chats and channels.`
  - `since` is when that state began; `asOf` is the last answer from Microsoft, from a poll or a retry, good or bad.
- `fresh`:
  - signed in: one `/me` request, waited for, up to 10000 ms;
  - signed out: one retry, waited for, unless the user signed out;
  - plain, with `asOf` older than 30000 ms: the chats poller is kicked and not waited for.

- [ ] **Step 1: Write the failing tests** in `test/host.test.js`, with the file's `start()`:
  - `connectionState answers connected, with the account`: `rows[0]` is `{ id: 'teams', state: 'connected', who:
    'lee@acme.example', … }`, with `since` and `asOf` numbers.
  - `offline, then back`: first `offline` with `since` t1, then `connected` with `since` t2 > t1.
  - `chirp.connection rises when the answer changes, and only then`: count its `setContext` calls across a good
    poll (+1, `asOf` moved) and an unchanged answer (+0).
  - `fresh asks Microsoft once and waits for it`: the fake `fetch` count rises by one before the answer.
  - `after the view's Sign Out, fresh asks nothing and stays signed out`.
  - `plain with an old asOf kicks a poll without waiting`.
  - `a sign-in waiting answers waiting`; `throttling answers throttled`.
  - `the answer holds no token or code`: its JSON doesn't contain the fake access token or `K7Q4M2XP`.
- [ ] **Step 2: Run them.** `cd parts/teams && node --test --test-force-exit test/host.test.js`
  Expected: the new tests FAIL.
- [ ] **Step 3: Implement them** in `extension.js`. Keep `since` and `asOf` beside `s`. Build the answer in one
  function, and raise `chirp.connection` from where the view is updated, whenever the answer's JSON differs from the
  last one raised for.
- [ ] **Step 4: Run them, then the part's suite.** `npm run -s test` Expected: `fail 0`.
- [ ] **Step 5: Commit** `src/extension.js` and `test/host.test.js`.
  Message: "Teams: answers its connection's state, and signals a change (note 110)".

### Task 5: The Teams view links to the page, and signs in with the tool that keeps its file

**Files:**
- Modify: `parts/teams/src/sidebar.js` (`ACTIONS` at 7 and the message handler at 42-45),
  `parts/teams/media/sidebar.js` (`renderSignIn`, 35-55) and `parts/teams/src/extension.js`
- Modify: `parts/teams/test/vscodeStub.js`: add `commands.getCommands(filter)`, answering `ui.extraCommands` plus the
  registered commands, and `extensions.onDidChange`.
- Test: `parts/teams/test/host.test.js`, `parts/teams/test/sidebarPage.test.js`

**Interfaces:**
- Consumes the root's commands: `agenticWorks.connections({ row })` (Task 11) and
  `agenticWorks.teamsSignIn({ force: true })` (Task 3).
- Produces:
  - `chirp.viewSignIn()`, internal;
  - the view's state key `connections: boolean`: whether `agenticWorks.connections` is listed;
  - the page message `{ type: 'connections' }`.
- `ACTIONS.signIn` becomes `chirp.viewSignIn`. It routes to the root when all of these hold:
  - `teams.signIn.tokenFile` is set;
  - the method is `auto` or `tokenFile`;
  - `agenticWorks.teamsSignIn` is listed.

  Then it:
  - clears `USER_SIGNED_OUT`;
  - starts the signed-out watch, as `signedOut()` does;
  - runs `agenticWorks.teamsSignIn` with `{ force: true }`.

  Otherwise it runs `chirp.signIn`, as today. `chirp.signIn` itself never routes.

- [ ] **Step 1: Write the failing tests.**
  - In `sidebarPage.test.js`:
    - `signed out, with the root there, the page offers All connections…`: a `button.link` reading `All
      connections…` after the sign-in button, which posts `{ type: 'connections' }`;
    - it is not there with `connections: false`, nor while signed in.
  - In `host.test.js`:
    - `the view's connections message opens the page at the Teams row`: `ui.executed` holds
      `['agenticWorks.connections', { row: 'teams' }]`.
    - `with a token file and the root there, the view's Sign In runs the root's with force`.
    - `without the root, the view's Sign In reads the file, as before`.
    - `after a Sign Out, the view's Sign In with the root watches the file`: writing the file, then
      `h.watched[0]()`, signs Teams in.
    - `chirp.signIn never runs agenticWorks.teamsSignIn`: the loop guard.
- [ ] **Step 2: Run them.** `node --test --test-force-exit test/host.test.js test/sidebarPage.test.js`
  Expected: the new tests FAIL.
- [ ] **Step 3: Implement them.** The link shows only on the signed-out page (call 27).
- [ ] **Step 4: Run the part's suite.** `npm run -s test` Expected: `fail 0`.
- [ ] **Step 5: Commit** `src/sidebar.js`, `media/sidebar.js`, `src/extension.js`, `test/vscodeStub.js`,
  `test/host.test.js` and `test/sidebarPage.test.js`.
  Message: "Teams: the view links to Connections, and signs in with the tool that keeps its file (note 110)".

### Task 6: Jira answers its row, and its views link to the page

**Files:**
- Modify: `parts/jira/src/extension.js`, `parts/jira/src/confluenceSide.js` and `parts/jira/src/sidebar.js` (the
  message at 570)
- Modify: `parts/jira/media/sidebar.js` (`render` and `renderConfluence`), and `parts/jira/test/vscodeStub.js` (the
  same two additions as Task 5, where they are missing)
- Test: `parts/jira/test/host.test.js`, `parts/jira/test/sidebarPage.test.js`

**Interfaces:**
- Produces:
  - `jay.connectionState(opts): Promise<{ rows: [Row] }>`, with one row, id `jira`;
  - the key `jay.connection`;
  - the page message `{ type: 'connections' }`.
- The row:
  - `connected`: running, with the account known. `who` is `lee@acme.example on acme.atlassian.net`.
  - `signedOut`: the reason is `s.error`. After the user's Sign Out (`jay.signedOut`), it is
    `Signed out from the Jira view.`
  - `offline`: `Offline, retrying`.
  - `throttled`: `Jira is throttling, retrying`.
  - `notes`: Confluence's note, when it has one.
  - `stopped`: `The Jira and Confluence views, and the tickets and pages open in tabs.`
- `fresh` is one `myself()`, up to 10000 ms, unless the user signed out (`jay.signedOut`). A plain ask with `asOf`
  older than 60000 ms kicks the pollers. `jay.connection` is raised from `render()`.

- [ ] **Step 1: Write the failing tests:**
  - in `host.test.js`, the matching cases of Task 4, with `who` and the Sign Out reason above, and Confluence's
    `Confluence isn't available with this sign-in` in `notes`;
  - in `sidebarPage.test.js`, both sides show `All connections…` while signed out, or while Confluence has its note,
    and it posts `{ type: 'connections' }`;
  - the host then runs `agenticWorks.connections` with `{ row: 'jira' }`.
- [ ] **Step 2: Run them.** `cd parts/jira && node --test --test-force-exit test/host.test.js test/sidebarPage.test.js`
  Expected: the new tests FAIL.
- [ ] **Step 3: Implement them.**
- [ ] **Step 4: Run the part's suite.** `npm test` Expected: `fail 0`.
- [ ] **Step 5: Commit** the files above, each by name.
  Message: "Jira: answers its connection's state, and its views link to Connections (note 110)".

### Task 7: Pull Requests answers the GitHub row, and its panel links to the page

**Files:**
- Modify: `parts/pull-requests/src/extension.js`, `parts/pull-requests/src/sync.js`, `parts/pull-requests/src/panel.js`
  (the render message at 133-139) and `parts/pull-requests/media/panel.js` (the notes at 51)
- Test: `parts/pull-requests/test/host.test.js`, `parts/pull-requests/test/panelPage.test.js`

**Interfaces:**
- Produces:
  - `kestrel.connectionState(opts): Promise<{ rows: [Row] }>`, with one row, id `github`, whose `accounts` have
    `via: 'gh'`;
  - the key `kestrel.connection`;
  - the render message's `connections: boolean`, and the page message `{ type: 'connections' }`.
- The row:
  - no gh, or no login: `signedOut`, with reason ``Sign in with `gh auth login` ``;
  - an expired login: that account is `signedOut`, with reason ``<login>: gh login expired, run `gh auth login` ``;
  - the poller's offline: `offline`, `Offline, retrying`;
  - its throttle: `throttled`, `GitHub is throttling, retrying`;
  - a rate limit: `throttled`, with the `GitHub rate limit, resuming at HH:MM` text;
  - otherwise `connected`;
  - `stopped`: `The Pull Requests list.`
  - `asOf` is a round's end, good or bad.
- `fresh` is `sync.relist()` and `poller.kick()`, waiting up to 10000 ms for the round to end. A plain ask with
  `asOf` older than 60000 ms kicks the poller.

- [ ] **Step 1: Write the failing tests:**
  - in `host.test.js`, with a fake `deps.run` for gh:
    - connected with `lee` and `mina`;
    - `mina` expired;
    - no gh;
    - offline;
    - fresh runs `gh auth status` again;
    - `kestrel.connection` rises only on a change;
  - in `panelPage.test.js`, the link shows after the notes, only while there is a note and `connections` is true,
    and posts `{ type: 'connections' }`;
  - the host runs `agenticWorks.connections` with `{ row: 'github' }`, finding the command through `handoff.js`'s
    cached set.
- [ ] **Step 2: Run them.**
  `cd parts/pull-requests && node --test --test-force-exit test/host.test.js test/panelPage.test.js`
  Expected: the new tests FAIL.
- [ ] **Step 3: Implement them.**
- [ ] **Step 4: Run the part's suite.** `npm test` Expected: `ℹ fail 0`.
- [ ] **Step 5: Commit** the files above, each by name.
  Message: "Pull Requests: answers GitHub's state, and the panel links to Connections (note 110)".

### Task 8: Repos answers the GitHub row, and its view links to the page

**Files:**
- Modify: `parts/repos/src/extension.js`, `parts/repos/src/accounts.js`, `parts/repos/src/tree.js` (its account
  errors), `parts/repos/src/sidebar.js` (the `features` message) and `parts/repos/media/page.js` (the GitHub section)
- Modify: `parts/repos/test/stubs.js`: add `getCommands`, and `extensions.onDidChange`.
- Test: `parts/repos/test/host.test.js`, `parts/repos/test/sidebar.test.js`

**Interfaces:**
- Produces:
  - `gannet.connectionState(opts): Promise<{ rows: [Row] }>`, with one row, id `github`, whose `accounts` have `via`
    of `gh` or `vscode`;
  - the key `gannet.connection`;
  - the `features` message's `connections: boolean`, and the page message `{ type: 'connections' }`.
- Each account, from the last read and the tree's errors:
  - fine: `connected`;
  - a 401: `signedOut`, `Signed out`;
  - SSO: `refused`, `<owner> needs SSO authorization`;
  - a rate limit: `throttled`, `Rate limited — try again at HH:MM`;
  - unreachable: `unreachable`, `Could not reach GitHub: …`.
- The row:
  - with no account: `signedOut`, `No GitHub account in gh or VS Code.`
  - `stopped`: `Repos' GitHub rows.`
- `fresh` reads the accounts again (`accounts.list()`), up to 10000 ms. A plain ask answers from the last read, and
  reads once if there was none.

- [ ] **Step 1: Write the failing tests:**
  - in `host.test.js`:
    - `lee` through gh and `mina` through VS Code;
    - `mina` signed out;
    - no account;
    - `gannet.connection` rises on `vs._sessionsChanged`;
  - in `sidebar.test.js`, the GitHub section shows `All connections…` only while an account has an error or there is
    none, and the host runs `agenticWorks.connections` with `{ row: 'github' }`.
- [ ] **Step 2: Run them.** `cd parts/repos && node test/host.test.js && node test/sidebar.test.js` Expected: FAIL.
- [ ] **Step 3: Implement them.**
- [ ] **Step 4: Run the part's suite.** `npm run -s test:offline` Expected: every file prints `<NAME> OK`.
- [ ] **Step 5: Commit** the files above, each by name.
  Message: "Repos: answers GitHub's state, and the view links to Connections (note 110)".

### Task 9: Agents answer the Claude and Codex rows

**Files:**
- Modify: `parts/agents/src/extension.js` (`PerchView`, and the registrations at about 3538-3572)
- Test: `parts/agents/test/host.test.js`

**Interfaces:**
- Produces:
  - `perch.connectionState(opts): Promise<{ rows: [Row, Row] }>`, with the ids `claude` and `codex`;
  - the key `perch.connection`;
  - `perch.codexLogin(opts)`, internal: what the note's `codexLogin` and `codexDevice` actions do (3029-3032), with
    `opts.device === true` for Device Code.
- `claude`, by Connect Claude's choice, `perch.claude.connection`:
  - `gateway`, by `keyCheck.result`:
    - `ok`: `connected`, `who` the gateway's name;
    - `refused`: `refused`, the gateway's reason;
    - `unreachable`: `unreachable`, ``Can't reach <name>: on the VPN?``;
    - `checking`: `checking`;
    - a bad file: `signedOut`, with `describe(gw)`.
  - `subscription`:
    - no `meter.error`: `connected`, `who` `your Claude subscription`;
    - `no-credentials` and `token-expired`: `signedOut`;
    - `network`: `unreachable`;
    - `rate-limited`: `throttled`;
    - each reason is the meter's `ERRORS` text as a sentence: `Not logged in to a Claude subscription on this
      machine.`
  - `apiKey`: the key file set gives `connected`, `who` `your Anthropic API key`; none gives `signedOut`, `No API key
    saved.`
  - `bedrock`: credentials give `connected`, `who` `Bedrock, <region>`. None gives `signedOut`, with the first
    sentence of the tab's note at `extension.js:1040`: ``Claude is set to API / Bedrock on <host>, and no
    credentials for it were found there.``
  - none chosen: `signedOut`, `Claude isn't connected yet.`
  - `stopped`: `New messages in Claude tabs.`
- `codex`, by the meter's `codexBackend()` (`parts/agents/src/meterHost.js:95`):
  - `chatgpt`:
    - logged in and not refused: `connected`, `who` `ChatGPT`;
    - refused: `refused`, ``Codex's login on <host> was refused.``;
    - not logged in: `signedOut`, ``Codex is not logged in on <host>.``
  - `api`: `connected`, `who` `your OpenAI API key`. `codexBackend()` is `api` only while a key is saved.
  - `bedrock`: credentials give `connected`, `who` `Bedrock, <region>`. None gives `signedOut`, with the tab's note
    at `extension.js:1049`, up to its colon: ``Codex is set to Amazon Bedrock on <host> (<region>), and no AWS
    credentials were found there.``
  - `stopped`: `New messages in Codex tabs.`
- `fresh`:
  - for the gateway, its key check, made again;
  - for the subscription, the usage poll, made now;
  - for Codex, the login, read again;
  - each up to 10000 ms.

  A plain ask with `asOf` older than 300000 ms does the same, without waiting.

- [ ] **Step 1: Write the failing tests** in `host.test.js`, with `stubs.js`'s knobs: each case above, with the key
  check's faked `fetch` (as at 1705-1748); `perch.connection` rising only on a change; and `perch.codexLogin` with
  `{ device: true }` running `codexLoginRun('Device Code')`.
- [ ] **Step 2: Run them.** `cd parts/agents && node test/host.test.js` Expected: `HOST FAILED`.
- [ ] **Step 3: Implement them.**
- [ ] **Step 4: Run the offline suite.** `make test-offline` Expected: every file prints its `OK`.
- [ ] **Step 5: Commit** `src/extension.js` and `test/host.test.js`.
  Message: "Agents: answer Claude's and Codex's connection state (note 110)".

### Task 10: The Connections page

**Files:**
- Create: `src/connectionsPage.js`
- Test: `test/connectionsPage.test.js`. It loads jsdom from `parts/agents/node_modules`, as
  `test/getStartedPage.test.js:7` does.

**Interfaces:**
- Consumes:
  - `STEP_PAGE_CSS` and `signInControlsScript()` (Task 1);
  - `TOOLS_ROWS_CSS` and `toolsRowsScript()`;
  - `PageRow` (Task 2).
- Produces `connectionsHtml({ nonce, cspSource }): string`. It is the page function `Connections(vscode, ToolsList,
  SignInControls)`, inlined with a nonce, as `getStartedHtml` is.
- Page → host:
  - `ready`, `checkAll`, `select { row }`, `codexLogin { device }`, `githubAccount { login, via }`, `openLink { url }`;
  - the messages of `SignInControls` and `tool { message }`.
- Host → page: `state { state }`, where `state = { title, checkedAt, checkedText, checking, rows: PageRow[], pick,
  controls: { claude, github, teams, jira }, tools }`.
- Each row is a `section.step`: its mark, its name, and on the right its line with `asOfText`, dimmed.
- Its body, shown while open, holds:
  - the reason and the notes, as text;
  - for `github`, `claude`, `teams` and `jira`, `SignInControls`;
  - for the tools row, `ToolsList`;
  - for `codex`, `Log In` and `Device Code`;
  - for GitHub's accounts, a line each with its `Sign In`.
- The aside's details are for the row last selected; else the one picked; else the first row open; else the first
  row.

- [ ] **Step 1: Write the failing tests:**
  - `rows are drawn in order, with their names, lines and marks`, under `Connections for Acme Works`;
  - `a row not connected is open, and a connected one closed; a click on a name toggles it and selects it`;
  - `the row picked is open, and its details show`: `Now`, `Why`, `What it stopped`, `What Sign In does`;
  - `Check all posts checkAll, and reads Checking all… until a state with checking false`;
  - `a row that isn't running has no buttons`;
  - `a part's words are shown as text`: a reason `<img src=x onerror=alert(1)>` adds no `img`;
  - `the CSP is nonce-only, with no inline handlers`, as `getStartedPage.test.js:12-16`.
- [ ] **Step 2: Run them.** `node test/connectionsPage.test.js` Expected: FAIL, module not found.
- [ ] **Step 3: Implement `src/connectionsPage.js`.**
- [ ] **Step 4: Run them.** Expected: `connectionsPage.test.js passed (7)`.
- [ ] **Step 5: Commit** `src/connectionsPage.js` and `test/connectionsPage.test.js`.
  Message: "Connections: the page (note 110)".

### Task 11: The Connections host, and its command

**Files:**
- Create: `src/connections.js`
- Modify: `src/extension.js`:
  - `WATCHED_CONTEXTS` (48-49) gets the five `<prefix>.connection` keys;
  - `r.connections`, made next to `r.getStarted` (675);
  - the registration of `agenticWorks.connections`;
  - `toolsChanged`, `onPartsChanged` and the GitHub flow's updates tell `r.connections` as well.
- Modify: `src/signInActions.js`: the options `again` (call 29) and `reveal`.
- Modify: `agentic-works.contributes.json` (the command), and `package.json` (regenerated).
- Modify: `test/vscodeStub.js`: panels get `active`, `visible`, `onDidChangeViewState`, and `setActive(bool)` to fire
  it.
- Test: `test/connections.test.js` (new). `test/manifest.test.js` and `test/getStarted.test.js` stay green.

**Interfaces:**
- Consumes:
  - Tasks 1-3 and 10;
  - the parts' `<prefix>.connectionState` and `<prefix>.connection`, for the parts `agents` (perch), `jira` (jay),
    `teams` (chirp), `pullRequests` (kestrel) and `repos` (gannet).
- Produces:
  - `class Connections({ agenticWorks, vscode, log, now = Date.now, timers })`, with `open({ row } = {})`,
    `partChanged(key)`, `changed()` and `dispose()`;
  - the command `agenticWorks.connections(opts)`, in the palette as `Agentic Works: Connections`.
- `new SignInActions({ …, again: true, reveal })`:
  - Teams' and Jira's Sign In, when the part's `signIn.tokenFile` is a tools row's, run the part's refresh
    (`chirp.refresh`, `jay.refresh`);
  - then, if `chirp.signedIn` or `jay.signedIn` isn't true 5000 ms later, `toolSignIn(section, fallback, { panel:
    false, force: true, reveal })`;
  - the Teams code shows whenever `chirp.signInCodeWaiting` is set.
- The host:
  - one panel, `agenticWorks.connections`, titled `Connections`, with `retainContextWhenHidden`;
  - the state's `title` is the company file's `title`, or `Agentic Works` without one;
  - `shown` is Get started's: a row for each part that is on, as `on(id)` in `src/getStarted.js` decides, GitHub
    while Pull Requests or Repos is, your tools while `hasTools()`, and Codex with Claude;
  - `open` brings it forward and picks `opts.row` when it is a row id it draws;
  - its `SignInActions` get `reveal: () => this.open()`.
- Asks:
  - on creation, and each time the panel becomes active: every part that is on, plainly, 2000 ms each;
  - **Check all**: `{ fresh: true }`, 10000 ms each, and the tools' `checkAll()`;
  - a part that is on but not running, or whose command is missing or throws: `notRunning`; past the limit:
    `timeout`;
  - one ask in flight per part, and one queued; none while there is no panel;
  - on creation, the tools rows never checked are checked.
- Messages:
  - `select`: a row id it drew;
  - `codexLogin`: runs `perch.codexLogin`;
  - `githubAccount`: a login it drew; gh runs `r.startGithubSignIn()`, VS Code runs `gannet.signIn`;
  - `openLink`: https only;
  - everything else goes to `SignInActions`, then to `onToolsMessage`.

- [ ] **Step 1: Write the failing tests** in `test/connections.test.js`, with fake part commands in `s.ui.commands`
  and fake timers:
  - `the command opens one page; a second open brings it forward, at the new row`;
  - `opening asks every running part, plainly, and checks the tools never checked`;
  - `coming to the front asks again; Check all asks fresh, and checks the tools`;
  - `a part that throws or has no command isn't running; one past the limit didn't answer in time`;
  - `fifty change signals make one more ask, not fifty`;
  - `a select or githubAccount for something it didn't draw, or a link that isn't https, does nothing`;
  - `Jira's Sign In with a token file refreshes first, then signs in with the tool 5 s later, if still signed out`;
  - `once closed, the page asks nothing`;
  - `a Teams code waiting from the Teams view shows on the page`;
  - `closed while a Teams sign-in waits, and opened again, the row still waits, with its code`.
- [ ] **Step 2: Run them.** `node test/connections.test.js` Expected: FAIL, module not found.
- [ ] **Step 3: Implement them, add the command, and run `node scripts/build-manifest.js`.**
- [ ] **Step 4: Run them, and the root's checks.**
  ```bash
  node test/connections.test.js && node test/getStarted.test.js && node test/manifest.test.js \
    && node scripts/build-manifest.js --check
  ```
  Expected: all pass.
- [ ] **Step 5: Run everything.** `make test` Expected: exit 0.
- [ ] **Step 6: Commit** `src/connections.js`, `src/extension.js`, `src/signInActions.js`,
  `agentic-works.contributes.json`, `package.json`, `test/vscodeStub.js` and `test/connections.test.js`.
  Message: "Connections: the host and Agentic Works: Connections (note 110)".

### Task 12: The design says what was built

**Files:**
- Modify: `docs/notes/110-connections.md`, `docs/notes/101-agentic-works.md` and `README.md`
- Delete: `docs/superpowers/plans/2026-11-29-connections-stage-1.md`

- [ ] **Step 1: Bring the design up to date.**
  - Stage 1's sections say what was built, and any ruling from the build goes into the builder's calls.
  - Stage 2 stays as designed.
  - Under Stages, add: "Stage 1 built; its plan is deleted, and was last in `<sha>`". That is the last commit that
    holds this plan. There is no PR: the works session merges works3.
- [ ] **Step 2: Note 101's Follow-ups entry** says "Stage 1 built (in no release yet)".
- [ ] **Step 3: README.**
  - Under "First start", add a short paragraph on **Agentic Works: Connections**: what the page shows, and where the
    views link to it.
  - Under "Design", add a line for note 110.
  - Note 110 links back to that paragraph.
- [ ] **Step 4: Delete this plan, and run the checks.**
  ```bash
  node test/noCompanyNames.test.js && node test/noOldName.test.js && make test
  ```
  Expected: all pass.
- [ ] **Step 5: Commit** the three docs and the plan's deletion.
  Message: "Note 110: stage 1 built; the design says what was built, and the plan is deleted".
