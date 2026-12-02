# What's in front, as a skill of Agentic Works' own — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use trivialpowers:subagent-driven-development (recommended) or
> trivialpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agentic Works ships a skill, `agentic-works-items`, that tells Claude and Codex which Teams chat, Jira ticket,
Confluence page, PR or commit the user means when they don't name it; its parts keep the copies the skill reads,
each stamped with when its item was brought to the front, and delete them when the part is switched off or Agentic
Works is uninstalled.

**Architecture:** The skills pass (`src/skills.js`) also copies Agentic Works' own skills, from its `skills/` folder,
at every start, recorded apart from the company's. The Teams, Jira and Repos parts write a time line into their
"current" copies through one small helper (`src/frontTime.js` in each part), and delete the copies when switched off.
A new uninstall script removes the own skill and the copies, after the secret check's own uninstall.

**Tech Stack:** Node.js (CommonJS), the VS Code extension API, tests in `node:test` and `node:assert`, run by
`make test`.

**Spec:** `docs/notes/113-agent-instructions.md`, its [Design](../../notes/113-agent-instructions.md#design) section,
with [Decided in planning](../../notes/113-agent-instructions.md#design-planning).

The design holds every design decision; this plan holds build steps and code-level names only, and is deleted when the
work merges. If a decision changes during the build, change the design in the same commit.

## Global Constraints

- Branch `works2`, worktree `/git/agentic-works/.worktrees/works2`. New commits only: never amend, rebase, reset,
  stash or check out old ids, and never commit with hooks off. Each commit message ends with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nothing is pushed.
- The repo is public: no company names, no "c3" in any case, no "roost", no real people's names; examples use
  "Acme Works" and `acme-…`. Stage first, then run `node test/noCompanyNames.test.js` and `node test/noOldName.test.js`
  before each commit.
- No test reads or writes the real home. A test that touches skills or copies uses a folder from
  `fs.mkdtempSync(path.join(os.tmpdir(), …))` as `home` (as `HOME` and `USERPROFILE` for a child process), removed at
  exit. `make test` sets `AGENTIC_WORKS_TEST_HARNESS_STRICT_GH=1`, under which a start runs no real pass.
- The suite is `make test` at the root; one file is `node test/<x>.test.js` in its folder. Never `npm test` in
  `parts/agents` (it runs the live harness).
- `src/company.js` and `parts/agents/src/company.js` stay byte-identical (`test/company.test.js` checks). The three
  `src/frontTime.js` files in `parts/teams`, `parts/jira` and `parts/repos` stay byte-identical (Task 3's test checks).
- Files written for agents: folders 0700, files 0600, written to a temporary file beside the target and renamed over
  it, as each part already does; a write that fails leaves the old file.
- Exact values: the skill id `agentic-works-items`, in `skills/agentic-works-items/SKILL.md`; the own record
  `~/.config/agentic-works/own-skills.json`; the five copies `~/.chirp/current.teams`, `~/.jay/current.jira`,
  `~/.jay/current.confluence`, `~/.cache/agentic-works/repo-pages/current-pr.md` and
  `~/.cache/agentic-works/repo-pages/current-commit.md`; the time line `# Brought to the front: 2026-12-02T22:03:05Z`
  (UTC, to the second), the last of a copy's leading `#` lines.
- Notes: lines of at most 120 characters; a decision made in the build is marked *(my call)* where it is described.

## Review Focus

1. A folder `agentic-works-items` already in `~/.claude/skills` or `~/.agents/skills` that Agentic Works never wrote:
   left as it is, with a line in the output; never overwritten or removed (Task 1).
2. A chat getting new messages behind another tab, or a PR page read again each minute: its copy keeps the time its
   item was brought to the front, not the time of the rewrite (Tasks 3 to 5).
3. Another window has made the copy for another item: this window's rewrite leaves it as it is, time and all (Tasks 3
   to 5).
4. Uninstalling on a home with nothing there, half of it there, or a record that isn't JSON: it exits 0, removes what
   it can, and leaves an edited skill (Task 6).
5. A company file listing a skill with the own id: that entry is dropped with a note; the file stays valid and its
   other skills are copied (Task 2).

---

### Task 1: The own skill, and the pass that copies it

**Files:**
- Create: `skills/agentic-works-items/SKILL.md`
- Modify: `src/skills.js` (the pass takes its record; `ownSkills`)
- Modify: `src/extension.js:742-750` (the own pass at every start)
- Test: `test/skills.test.js`, `test/getStarted.test.js:617-621`
- Docs: `docs/notes/101-agentic-works.md` (*Skills from the company file*), `README.md` (where it describes the
  company's skills)

**Interfaces:**
- Produces:
  - `syncSkills(skills, { home = os.homedir(), log = () => {}, record = RECORD, gone = 'no longer in the company file' } = {})`
    returns `{ installed, updated, removed, kept }`, or the same with `busy: true`, as today. `record` is a path
    relative to `home`, and its lock is `<record>.lock`. `gone` is put in the two log lines for a skill no longer
    listed, so it reads after "is": `Skills: <id> in ~/<folder> removed (<gone>)` and `Skills: <id> in ~/<folder> is
    <gone> but was edited; left as it is`. With the defaults, every line is today's.
  - `OWN_RECORD = '.config/agentic-works/own-skills.json'`
  - `ownSkills(root: string) → Array<{ id: string, source: string }>`: each folder under `<root>/skills/` holding a
    `SKILL.md`, sorted by id; `[]` when there is no `skills/` folder.
  - `module.exports = { syncSkills, ownSkills, TARGETS, RECORD, OWN_RECORD }`

- [ ] **Step 1: Write the failing tests** in `test/skills.test.js`, each on a temp home as `setup()` makes:
  - `ownSkills(repoRoot)` deep-equals `[{ id: 'agentic-works-items', source: path.join(repoRoot, 'skills', 'agentic-works-items') }]`;
    `ownSkills(anEmptyTempFolder)` is `[]`.
  - With no company file at all, `syncSkills(own, { home, record: OWN_RECORD })` installs `agentic-works-items` in
    both targets; `own-skills.json` records it, and `skills.json` does not exist.
  - Updated while unedited; left once edited, with the log line
    `Skills: agentic-works-items in ~/.claude/skills was edited; left as it is`; removed once no longer shipped:
    `syncSkills([], { home, record: OWN_RECORD, gone: 'no longer shipped with Agentic Works' })` removes both copies
    and logs `Skills: agentic-works-items in ~/.claude/skills removed (no longer shipped with Agentic Works)`.
  - An older pass, which knows only `skills.json`: after the own pass, `syncSkills([], { home })` leaves both own
    copies and `own-skills.json` byte for byte.
  - Locks apart: with a fresh `own-skills.json.lock` in place, the own pass returns `busy: true` and the company's pass
    does not.
  - Review Focus 1: a folder `~/.claude/skills/agentic-works-items/` with a `SKILL.md` that Agentic Works never wrote
    is left byte for byte, `kept` lists `agentic-works-items in ~/.claude/skills`, and `~/.agents/skills` gets the
    copy.
- [ ] **Step 2: Run** `node test/skills.test.js`. Expected: FAIL (`ownSkills is not a function`).
- [ ] **Step 3: Implement** the `record` and `gone` options, `OWN_RECORD` and `ownSkills(root)` in `src/skills.js`
  (its header comment says the pass serves both kinds). Write `skills/agentic-works-items/SKILL.md`:
  - its frontmatter, exactly:
    ```
    ---
    name: agentic-works-items
    description: Find which Teams chat, Jira ticket, Confluence page, pull request or commit the user means when they don't name it ("what is his ask?", "what does she want?", "the chat", "this ticket", "this page", "this PR", "this commit"): the one in front in Agentic Works, else the last one they looked at. Use it before answering about one, replying in one or changing one.
    ---
    ```
  - its body, in plain words, from the design's *How the agent behaves* and *What it covers*: what the conversation
    is already about wins (an item named earlier in it, or the item an Ask chat was opened for); in a terminal in a
    git checkout, "this PR" or "this commit" asks which when the branch's own isn't the last one looked at; then the
    item in front when the IDE context names one, else the copies (a table of the five kinds and their files); when
    the words could mean more than one kind, the copy with the latest `# Brought to the front:` line, one with none
    counting as the oldest; say in a few words which item was read, and for one no longer in front when it was
    looked at ("Your chat with Mia and Ben, looked at 3 h ago: …"); change nothing unless told; with no copy to read,
    say so in one line and name the part to open (Teams, Jira & Confluence, or Repos); to read more, use the ids, key
    or address in the copy's header with the tools that are connected (a Microsoft 365 or Jira MCP server, `gh`),
    and without one say which is missing.
  - In `src/extension.js`, just before the company's pass, the own pass at every start, with a company file or
    without one: `r.ownSkills = r.syncSkills(skills.ownSkills(context.extensionPath), { log, record: skills.OWN_RECORD,
    gone: 'no longer shipped with Agentic Works' })`, in its own try, logging
    `Skills: the pass for Agentic Works' own failed: <error>`. The company's pass passes `record: skills.RECORD`.
  - `.vscodeignore` must not drop `skills/` (it doesn't today): check, change nothing.
- [ ] **Step 4: Update** `test/getStarted.test.js:617-621`: the fake records `[skills.map((k) => k.id), opts.record]`;
  expect `[[['agentic-works-items'], '.config/agentic-works/own-skills.json'], [['acme-skill'], '.config/agentic-works/skills.json']]`,
  and a start with no company file makes one call, the own one.
- [ ] **Step 5: Run** `node test/skills.test.js && node test/getStarted.test.js`. Expected: both pass.
- [ ] **Step 6: Docs.** Root note 101's *Skills from the company file* gains Agentic Works' own skills (the folder,
  the record, every start, with or without a company file, and how a company skill with the same id is dropped); the
  README's lines on skills likewise.
- [ ] **Step 7: Commit** after `make test` and the two guards:
  `Skills: Agentic Works' own skill, agentic-works-items, copied at every start (note 113)`.

### Task 2: A company skill with one of the own ids is dropped, with a note

**Files:**
- Modify: `src/company.js:371-415`, then copy it over `parts/agents/src/company.js`
- Test: `test/company.test.js`

**Interfaces:**
- Produces: `OWN_SKILL_IDS = ['agentic-works-items']`, exported by `company.js`. `readCompany` drops a `skills` entry
  whose `id` is in it, with the note `skills[<i>].id: <id> is one of Agentic Works' own skills; it is ignored`, and
  the file stays valid.

- [ ] **Step 1: Write the failing tests** in `test/company.test.js`:
  - Review Focus 5: `skills: [{ id: 'agentic-works-items', source: 'x' }, { id: 'acme-skill', source: 'skills/acme' }]`
    reads as `ok: true`, with `company.skills` holding only `acme-skill`, and `notes` holding
    `skills[0].id: agentic-works-items is one of Agentic Works' own skills; it is ignored`.
  - The own id twice: two notes, and no "appears twice" error.
  - Another bad entry (an id with capitals) still makes the file invalid, as today.
  - `OWN_SKILL_IDS` deep-equals the sorted names of the folders under `skills/` that hold a `SKILL.md`.
- [ ] **Step 2: Run** `node test/company.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** `skills(v, home, dir, notes)`, with the own-id check before the duplicate check;
  `validate` passes `notes`; export `OWN_SKILL_IDS`. Copy the file over `parts/agents/src/company.js`.
- [ ] **Step 4: Run** `node test/company.test.js`. Expected: PASS, the two files' identity check included.
- [ ] **Step 5: Commit** after `make test` and the two guards:
  `Company file: a skill with one of Agentic Works' own ids is dropped, with a note (note 113)`.

### Task 3: The time line, and the Teams part's copy

**Files:**
- Create: `parts/teams/src/frontTime.js`, and the same bytes as `parts/jira/src/frontTime.js` and
  `parts/repos/src/frontTime.js`
- Create: `test/frontTime.test.js`
- Modify: `parts/teams/src/mirror.js` (the copy stamped, a rewrite keeping its line, `dropCurrent`)
- Modify: `parts/teams/src/extension.js:628` (switched off, the copy goes)
- Test: `parts/teams/test/mirror.test.js`, `parts/teams/test/host.test.js`
- Docs: the Teams part's notes 101 (how the agent knows the open conversation: the time line, and switching off) and
  901 (step 3: "Agentic Works installs a skill; for Cursor's own agent, add this line"), and its README if it gives
  the line.

**Interfaces:**
- Produces, in `frontTime.js`:
  - `timeLine(at: number|Date) → string`: `'# Brought to the front: '` and the time in ISO 8601, UTC, to the second.
  - `timeLineOf(text: string) → string|null`: the time line among `text`'s leading `#` lines, whole; null when none.
  - `withTime(text: string, line: string|null) → string`: `text` with any time line taken out of its leading `#`
    lines, then `line`, when given, put after the last of them (first, when `text` has none).
- Produces, in the Teams part: `createMirror({ dir, enabled, now = Date.now })`; `setCurrent(file)` writes
  `current.teams` as `withTime(<the file>, timeLine(now()))`; the rewrite inside `write()` (the conversation is
  `current` and `stillOurs`) writes `withTime(<the new text>, timeLineOf(<current.teams as it was>))`; `dropCurrent()`
  deletes `current.teams` (never throwing) and forgets `current`.

- [ ] **Step 1: Write the failing tests.**
  - `test/frontTime.test.js`: `timeLine(Date.UTC(2026, 11, 2, 22, 3, 5, 123))` is
    `'# Brought to the front: 2026-12-02T22:03:05Z'`; with `L` that line, `withTime('# A\n# B\n\nbody\n', L)` is
    `` `# A\n# B\n${L}\n\nbody\n` ``; given a text that has a line, `withTime` replaces it, and with `null` takes it
    out; `timeLineOf` finds the line, gives null without one, and doesn't read a `# Brought to the front:` line below
    the header; the three `frontTime.js` files are byte-identical.
  - `parts/teams/test/mirror.test.js`: `setCurrent` writes the conversation's text with the time line after its five
    header lines (`now` given); Review Focus 2: a `write` of that conversation after `now` has moved on keeps the
    first line; Review Focus 3: with another conversation in `current.teams`, a `write` leaves the file byte for byte;
    `stillOurs` still finds a chat and a channel with the line present; `dropCurrent()` deletes the copy, and a later
    `setCurrent` writes it again.
  - `parts/teams/test/host.test.js`: switched off (`confirmStop`, then `deactivate`), `current.teams` is gone; a
    window closing (`deactivate` alone) keeps it.
- [ ] **Step 2: Run** `node test/frontTime.test.js` at the root, and `node test/mirror.test.js && node test/host.test.js`
  in `parts/teams`. Expected: FAIL.
- [ ] **Step 3: Implement** `frontTime.js` (one file, copied to the other two parts), the mirror's changes, and in the
  Teams part's `dispose`: `if (switchingOff) { saved.switchOff(…); mirror.dropCurrent(); }`.
- [ ] **Step 4: Run** the same. Expected: PASS.
- [ ] **Step 5: Docs** as listed above.
- [ ] **Step 6: Commit** after `make test` and the two guards:
  `Teams: current.teams says when its chat was brought to the front, and goes when Teams is switched off (note 113)`.

### Task 4: The Jira part's two copies

**Files:**
- Modify: `parts/jira/src/mirror.js`, `parts/jira/src/pageMirror.js`, `parts/jira/src/extension.js:727`,
  `parts/jira/src/confluenceSide.js:424`
- Test: `parts/jira/test/mirror.test.js`, `parts/jira/test/pageMirror.test.js`, `parts/jira/test/host.test.js`
- Docs: the Jira part's notes 101 and 102 and its README: "add this line" becomes "Agentic Works installs a skill;
  for Cursor's own agent, add this line"; the copies' time line; switching off.

**Interfaces:**
- Consumes: `timeLine`, `timeLineOf`, `withTime` from `parts/jira/src/frontTime.js` (Task 3).
- Produces: `createMirror({ dir, enabled, browseUrl, now = Date.now })` and `createPageMirror({ dir, enabled,
  now = Date.now })`, each with `setCurrent(file)` stamping `now()`, the rewrite in `write` keeping the copy's line,
  and `dropCurrent()`, which deletes `current.jira` or `current.confluence`.

- [ ] **Step 1: Write the failing tests**, for each mirror: the time line after the copy's three header lines; Review
  Focus 2, a rewrite keeps the line; Review Focus 3, another ticket's (page's) copy is left byte for byte; `stillOurs`
  still finds its ticket (page) with the line present; `dropCurrent()` deletes. In `host.test.js`: switched off,
  `current.jira` and `current.confluence` are gone; a window closing keeps them; `jira.agentFiles` turned off still
  deletes as today.
- [ ] **Step 2: Run** `node test/mirror.test.js && node test/pageMirror.test.js && node test/host.test.js` in
  `parts/jira`. Expected: FAIL.
- [ ] **Step 3: Implement.** In `dispose`: `if (switchingOff) { tickets.switchOff(); conf.switchOff(); mirror.dropCurrent(); }`;
  in `confluenceSide.js`: `switchOff: () => { pages.switchOff(); pageMirror.dropCurrent(); }`.
- [ ] **Step 4: Run** the same. Expected: PASS.
- [ ] **Step 5: Docs** as listed above.
- [ ] **Step 6: Commit** after `make test` and the two guards:
  `Jira: current.jira and current.confluence say when their item was brought to the front, and go when the part is switched off (note 113)`.

### Task 5: The Repos part's two copies

**Files:**
- Modify: `parts/repos/src/pageFiles.js` (`read`, `remove`, `CURRENT`), `parts/repos/src/repoPanel.js` (the copy
  made, rewritten and dropped)
- Test: `parts/repos/test/pageFiles.test.js`, `parts/repos/test/repoPanel.test.js` (both in `test:offline` already)
- Docs: `docs/notes/109-repo-branch-and-commits.md`, *What the chat is told*: the two copies, their rules, their time
  line, switching off.

**Interfaces:**
- Consumes: `parts/repos/src/frontTime.js` (Task 3).
- Produces:
  - `createPageFiles({ dir, fs })` gains `read(name) → string|null` and `remove(name) → void`, neither throwing, with
    `write`'s check that the name stays inside the folder; `CURRENT = { PR: 'current-pr.md', commit: 'current-commit.md' }`
    is exported, keyed by a page file's `label`.
  - `createRepoPanels({ …, pages, now = Date.now, isFocused = () => vscode.window.state.focused })`.

Rules (the design's *How it's made*, and *Decided in planning* 2 and 4):
- When `tell()` finds the front tab's page file changed (a path other than the last one told, not null), and
  `isFocused() || tab.picked`: `CURRENT[label]` is written as `withTime(<the page file>, timeLine(now()))`, and
  `tab.picked` is cleared. Neither focused nor picked: no copy.
- In `writePage`, once the page file is written: when `CURRENT[label]` exists and its first line is the new text's
  first line, it is written again as `withTime(<new text>, timeLineOf(<the copy>))`. A read that fails writes nothing,
  so the old copy stays.
- `tab.picked = true` on the tab's own `pull` and `commit` messages (before the read), and where a command opens a
  repo tab on a PR or a commit.
- `switchOff()` removes both copies; a tab closing keeps them.

- [ ] **Step 1: Write the failing tests.** `pageFiles.test.js`: `read` and `remove` inside the folder, and null or
  nothing for a name outside it. `repoPanel.test.js`, with its fake `vscode`: a PR page drawn in the active tab of a
  focused window writes `current-pr.md` as the page's text with the time line as its second line; Review Focus 2, the
  page read again with `now` a minute on keeps the line; Review Focus 3, with another PR's copy there, reading this
  page again leaves it byte for byte; not focused and not picked, no copy; not focused but opened by a `pull`
  message, a copy; a commit page writes `current-commit.md`; the tab closed, both copies stay; `switchOff()`, both
  gone; a read that fails leaves the copy.
- [ ] **Step 2: Run** `node test/pageFiles.test.js && node test/repoPanel.test.js` in `parts/repos`. Expected: FAIL.
- [ ] **Step 3: Implement** the rules above.
- [ ] **Step 4: Run** the same. Expected: PASS.
- [ ] **Step 5: Docs** as listed above.
- [ ] **Step 6: Commit** after `make test` and the two guards:
  `Repos: the PR or commit in front kept as current-pr.md and current-commit.md, with when it was brought there (note 113)`.

### Task 6: Uninstalling removes the own skill and the copies

**Files:**
- Create: `src/uninstall.js`, `test/uninstall.test.js`
- Modify: `agentic-works.json:13` (`"scripts": { "vscode:uninstall": "node ./src/uninstall.js" }`), then
  `make -s manifest` to write `package.json`; `test/import.test.js:79`
- Docs: note 112's lines on the uninstall hook (the hook now runs `src/uninstall.js`, which runs the secret check's
  uninstall first); note 113's *How it's made* already says what uninstalling removes.

**Interfaces:**
- Consumes: `syncSkills` and `OWN_RECORD` (Task 1); `uninstall` and `paths` from
  `parts/agents/src/secretHookInstall.js`.
- Produces: `src/uninstall.js` exporting `COPIES` (the five copies' paths relative to the home, as in Global
  Constraints) and `uninstallAll({ home, env, log = () => {} }) → void`, which runs, each step in its own try: the
  secret check's `uninstall(paths(env))`; `syncSkills([], { home, record: OWN_RECORD, gone: 'gone with Agentic
  Works', log })`; then each of `COPIES` deleted. Run as a program, it calls
  `uninstallAll({ home: os.homedir(), env: process.env })` and exits 0, whatever happens.

- [ ] **Step 1: Write the failing test** `test/uninstall.test.js`. On a temp home: the own skill copied by
  `syncSkills(ownSkills(root), { home, record: OWN_RECORD })`, then its `~/.agents/skills` copy edited; a company skill
  recorded in `skills.json`; the five copies; and beside them `~/.jay/issues/ACME-1.jira` and a file under
  `~/.chirp/chats/`. Run `spawnSync(process.execPath, [path.join(root, 'src', 'uninstall.js')], { env: { PATH:
  process.env.PATH, HOME: home, USERPROFILE: home } })`: status 0; `~/.claude/skills/agentic-works-items` gone; the
  edited `~/.agents/skills/agentic-works-items` kept; the company skill kept; the five copies gone; the two files
  beside them kept. Review Focus 4: run again on what is left, status 0; on a home whose `own-skills.json` isn't
  JSON, status 0 and the copies gone. And `test/import.test.js:79` expects
  `scripts: { 'vscode:uninstall': 'node ./src/uninstall.js' }`.
- [ ] **Step 2: Run** `node test/uninstall.test.js && node test/import.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** `src/uninstall.js`; change `agentic-works.json`; run `make -s manifest`.
- [ ] **Step 4: Run** the same, and `node scripts/build-manifest.js --check`. Expected: PASS.
- [ ] **Step 5: Docs** as listed above.
- [ ] **Step 6: Commit** after `make test` and the two guards:
  `Uninstalling Agentic Works removes its own skill and the parts' copies, after the secret check's (note 113)`.

### Task 7: The design as built, and this plan deleted

**Files:**
- Modify: `docs/notes/113-agent-instructions.md` (a *Built* section after the design: what was built and where, each
  ruling from the build marked *(my call)*, the SHA of the last commit that still has this plan, and a link to the
  README; recommendation 1 and *What a new user gets* as built), `README.md` (its Design-list line for note 113),
  `docs/notes/101-agentic-works.md` (its entry: built, not yet released)
- Delete: `docs/superpowers/plans/2026-12-02-agentic-works-items.md`

- [ ] **Step 1: Update** the three notes as listed. Where the build and the design differ, the design is changed to
  the build, marked *(my call)*.
- [ ] **Step 2: Delete** this plan.
- [ ] **Step 3: Commit** after `make test` and the two guards: `Note 113: what was built; the plan is deleted`.

Not in this plan: the design's *Acceptance* round. It needs a release installed in the test home (`aw-test-reset`)
and runs on Sean's go; until it passes, his own lines stay in `~/.claude/CLAUDE.md`. Once works2 is merged, note 113
records how it landed ("merged locally" or the PR), as a docs-only commit.
