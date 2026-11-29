# 108 — What agent tabs may do without asking, per folder

A design, 2026-11-29, on the branch of note [106](106-repo-panel.md). Sean approved it the same day ("let's start the work"); stage 1 was built the same day, on the branch `feat/permissions-stage-1`; stages 2 and 3 are not started. Agentic Works' own Claude and Codex
tabs stop asking before they edit, run commands, commit or push in the folders Sean keeps his repositories in. A
switch per permission, for each workspace of the Repos sidebar and for each checkout, decides it; every switch starts
on but one, sending, posting or changing in Jira, Confluence, Teams and the like, which keeps asking.

| | |
| --- | --- |
| [Asked](#asked) | Sean's words, and what he has agreed to since |
| [What it is for](#why) | |
| [Goals, and what it is not](#goals) | |
| [What it stands on](#today) | The code as it is today |
| [Which folders a workspace covers](#cover) | |
| [The switches](#switches) | The rows, for Claude and for Codex |
| [Where they are set](#ui) | A workspace's tab; a checkout's Settings |
| [How a tab follows them](#apply) | Claude's callback; Codex's sandbox |
| [Which part does what](#parts) | |
| [The flows](#flows) | Two diagrams |
| [Stages](#stages) | |
| [Still open](#open) | |
| [The builder's calls](#calls) | Every decision here that is not Sean's, for him to check |

Names in the examples are made up where they stand for any user: the workspace `/git`, the repo `acme/widgets`
checked out at `/git/widgets`.

<a id="asked"></a>

## Asked

- "on repo workspaces lists, on each repo line, can we add anohter icon, when clicked, the icon will bring up a panel
  in the center window, where you can control the permisson to edit through claude. list all permissions that are
  useful per folder and have a all toggle in the beginning, by default allow all" *(Sean, 2026-11-29)*, after Claude
  tabs asked again and again to edit files in a repository under `/git`.
- "every folder in every workspace with every permission turned on by default" *(Sean)*.
- Codex as well as Claude *(Sean: "only claude tabs? or codex as well?")*, in one panel with a column per agent
  *(Sean, to the mockup: "looks good")*.
- "for [the company's] works, the claude should show as [its] AI Gateway" *(Sean)*: the Claude column is headed with the company's
  gateway name.
- The repo's tab of note 106 was to have Settings with search by meaning *(Sean: "i thought we said we want to have
  file search by meaning configuration as well?")*. Permissions go there too: "the permissions will borrow from the
  workspace level and overridable per folder here" *(Sean)*.
- "all workspaces should mean folders and recursive children under the folder under the path", then: "no, not
  ~/.ssh. workspace meant a collection of folders(git repo or git repo in future). so, perhaps folders that do not
  start with a dot" *(Sean)*.
- "only Agentic Works' own Claude and Codex tabs" *(Sean)*: Claude Code's own settings, and a `claude` started in a
  terminal, are left as they are.

<a id="why"></a>

## What it is for

A Claude tab works with the window's folders as its working directories. The Repos sidebar's workspaces (`/git`,
`~/code`, `~`) are not among them, so every edit in a repository there asks, one card at a time, and approving one
covers that one folder only. The user works in those repositories all day; the cards are noise, and teach clicking
Allow without reading.

<a id="goals"></a>

## Goals, and what it is not

- **Goals.** No card for what the user has said a folder may do. One place per workspace, one per checkout. Codex
  follows the same switches as far as its sandbox can. Everything on until the user turns something off, but
  sending, posting or changing in Jira, Confluence, Teams and the like, which asks.
- **Not:** Claude Code's own permission settings (`~/.claude/settings.json`, a repository's `.claude/settings.json`),
  which Agentic Works neither reads nor writes for this; Claude Code's own panel; a `claude` or `codex` started in a
  terminal *(Sean)*. Codex's own `~/.codex/config.toml`. Folders that are not in a workspace and not checkouts.
- **A failure, even if it works:** a dot folder of a workspace (`~/.ssh`, `~/.claude`, `~/.config`) written to
  without a card *(Sean: "not ~/.ssh")*; a file tool, or "Run shell commands", read off while the tab goes ahead
  anyway; Plan mode or a read-only Codex tab made able to write by a switch. (Delete, commit and push are found in a
  command's words, and say so: [The switches](#switches).)

<a id="today"></a>

## What it stands on

- **Claude tabs** run Claude Code through the Agent SDK (`parts/agents/src/claudeAgent.js`). Whenever Claude Code
  would ask, it calls the tab's `canUseTool` callback, `_ask`, which shows the card and waits. The callback is given
  the tool's name and input: a file tool names its file (`file_path`, `path`, `notebook_path`); `Bash` gives only the
  command's text. Claude Code does not call it for what it allows by itself (a read inside a working directory) nor
  for what a deny rule in its settings refuses. A Claude tab is started with no `additionalDirectories` today.
- **Codex tabs** run through the Codex SDK (`codexAgent.js`), which cannot ask: what a command may do is set when
  the thread starts, by `sandboxMode`, `approvalPolicy`, `additionalDirectories` (the folders it may write besides
  its own), `networkAccessEnabled` and `webSearchEnabled`. A tab passes the window's other folders as
  `additionalDirectories` today, and sets no network option, so Codex's own default, off, holds. A setter
  (`setSandboxMode`, `setModel`) marks the options changed, and the thread is taken up again with the new ones at the
  next turn (`_thread()`); a turn that is running finishes as it began. On a machine whose kernel forbids Codex's
  sandbox, tabs run in Full access (`codexUnsandboxedHere()`).
- **A tab's mode**, on its card: Claude's Ask, Edits, Plan, Auto, Bypass; Codex's Read only, Workspace, Full access.
- **The workspaces** are the Repos part's per-machine list (`parts/repos/src/workspaces.js`, `gannet.workspaces` in
  `machine.json`), with `workspaceOf(path, list)`, the deepest listed directory holding a path, compared as
  `path.resolve`d strings. Defaults (`defaultDirectories`): the folders directly in home that hold repositories, and
  home itself when none does or it holds one; `/git` on Linux comes with the platform's list.
- **A tab's working folder** (`workdir()`) is the folder it was started in, else the window's first folder, else
  home: in a window on `~/works`, `~/works`.
- **The repo's tab** of note 106 has its PRs only (stage 1). Its links row, **PRs** and **Settings**, and the
  Settings page come with 106's stage 2.
- **The company's gateway name** is `gateway.name` in the company file (`src/company.js`, required when there is a
  gateway).

<a id="cover"></a>

## Which folders a workspace covers

- **A workspace covers its folders** *(Sean)*: each folder directly in it whose name does not start with a dot, and
  everything inside such a folder, to any depth. In `~` that is `~/code`, `~/works`, `~/Documents`; not `~/.ssh`,
  `~/.claude`, `~/.config`.
- **Inside a covered folder, dot names are covered** *(builder's call)*: a repository's `.git`, `.github`, `.vscode`
  are part of it, and a commit writes `.git`.
- **Files directly in the workspace folder** (`~/notes.txt`, `~/.bashrc`) are not covered *(builder's call)*: they
  are in none of its folders.
- **A folder made later** is covered as soon as it exists *(Sean: "git repo in future")*. For Claude that is at the
  next question; for Codex at the tab's next start ([How a tab follows them](#apply)).
- **Workspaces inside workspaces** (`~/code` in `~`): the deepest workspace holding the path decides, as
  `workspaceOf` does *(builder's call)*. `~/code` itself is a folder of `~`; what is inside it follows `~/code`.
- **A checkout** is a folder the Repos part knows as a copy of a repository. Its switches, when it has any of its own,
  decide for everything inside it, over its workspace's *(Sean: "overridable per folder")*.
- **A checkout outside every workspace** has no workspace to borrow from. Its rows start as "asks", as today, and its
  own switches can turn them on *(builder's call)*.
- **A path** is compared once made absolute and real (symbolic links followed, `..` resolved), so a link out of a
  covered folder into `~/.ssh` does not inherit the folder's switches. A file that does not exist yet (a `Write` that
  creates it) is placed by its nearest folder that exists. The workspaces and checkouts are made real the same way
  *(builder's calls)*.
- **The rows that go by the tab's working folder** (shell, delete, commit, push, web, the two MCP rows, sub-agents) count a tab
  working in a workspace folder itself, `/git` or `~`, as in that workspace: the rule about dot folders and loose
  files is about the paths a tool names, and a tab in `/git` works across its repositories *(builder's call)*. A tab
  working in a dot folder of a workspace, or outside every workspace and checkout, asks for those rows as today.

<a id="switches"></a>

## The switches

```
 Permissions                               Acme AI Gateway      Codex
 All                                            (on)             (on)
 ─────────────────────────────────────────────────────────────────────────
 Read files and search them                     (on)            always
 Edit and create files                          (on)     ┐
 Delete files                                   (on)     │  (on) write in
 Run shell commands                             (on)     │       this folder
 git commit                                     (on)     ┘
 git push                                       (on)     ┐  (on) network
 Fetch from the web                             (on)     ┘
 Read from Jira, Confluence, Teams, …           (on)              —
 Send, post or change in them                  (off)              —
 Start sub-agents                               (on)              —
```

- **Every switch starts on** *(Sean)*, for every workspace, but one: **Send, post or change in them** starts off, so
  a tab asks before it sends, posts or changes anything in Jira, Confluence, Teams or another MCP server *(Sean,
  2026-11-29, agreeing to the suggestion)*. A checkout starts by borrowing every row from its workspace.
- **The Claude column** is headed with the company's gateway name when the company file names a gateway, and
  "Claude" otherwise *(Sean, for his company's works: its gateway's name)*. The switches are for every Claude tab, whichever
  backend it runs on *(builder's call)*.
- **All** turns every switch of its column on or off. When the rows differ it shows as neither *(builder's call)*.
- **For Claude, off means the tab asks**, with the card it shows today *(builder's call)*. Nothing is refused that
  would not be refused today.
- **For Codex, off means the sandbox does not allow it**, since a Codex tab cannot ask. Its two switches stand for
  rows that cannot be told apart in its sandbox: "write in this folder" for edit, delete, shell commands that change
  files, and commit; "network" for push and the web. Reading is always allowed to Codex. Codex's MCP tools and its
  own sub-agents follow Codex's own settings, and their cells show `—` ([Still open](#open)).
- **What each Claude row answers**, by the tool Claude Code asks about *(builder's call)*:

| Row | Claude Code's tools | Which folder decides |
| --- | --- | --- |
| Read files and search them | `Read`, `Grep`, `Glob`, `LS`, `NotebookRead` | the file or folder named |
| Edit and create files | `Edit`, `MultiEdit`, `Write`, `NotebookEdit` | the file named |
| Delete files, Run shell commands, git commit, git push | `Bash` (and `BashOutput`, `KillShell`) | the tab's working folder |
| Fetch from the web | `WebFetch`, `WebSearch` | the tab's working folder |
| Read from Jira, Confluence, Teams, … | an MCP tool (`mcp__<server>__<tool>`) whose name says it reads, but not the codebase search tool, which is allowed already | the tab's working folder |
| Send, post or change in them | every other MCP tool | the tab's working folder |
| Start sub-agents | `Task` / `Agent` | the tab's working folder |

- **A shell command** is sorted by its text: one that runs `git push` is a push, `git commit` a commit, `rm`,
  `rmdir`, `unlink` or `git rm` a delete; every command is also a shell command. A command that is several of these
  (`git add . && git commit -m x && git push`) needs every one of its switches on; any off, and the tab asks. A
  command the sorting cannot read (an `eval`, a script it runs) counts only as a shell command *(builder's calls)*.
- **Delete, commit and push are a convenience, not a guard** *(builder's call)*. They are found in a command's words,
  and a command can delete, commit or push without them (`git clean`, `find -delete`, `sed -i`, a script, `git -C
  /other push`); a command that reaches the web without being a fetch (`curl`, `npm install`) counts as a shell
  command only. With "Run shell commands" on, such a command goes ahead. The tab's page says so under those rows:
  "Found in the command's words. To be asked before every command, turn Run shell commands off." A real shell parser
  is not built.
- **An MCP tool reads** when the tool's name, after its server's, starts with a word that only reads: `get`, `list`,
  `search`, `read`, `download`, `find`, `query`, `fetch`, `view`, `show` *(builder's call on the words)*. Every
  other MCP tool, including one whose name says neither, is a change: sending mail or chat messages, posting,
  creating, updating, transitioning, assigning, deleting, uploading, answering an invite. A new server's tools start
  on the safe side *(Sean agreed to the split, 2026-11-29: what others see at once, and what cannot be taken back,
  keeps its card)*.
- **A tool not in the table** asks as today. `AskUserQuestion` is a question for the user, never a permission.

<a id="ui"></a>

## Where they are set

**A workspace's tab.** Each workspace line in the Repos sidebar gets a shield button, **Permissions**, beside its
others *(Sean)*. It opens a tab in the main window, where a file would open and never in a group of chats, as the
repo's tab does *(note 106)*. One tab per workspace; the tab is named for the workspace, `/git` or `~`.

```
 Permissions — /git
 What Agentic Works' Claude and Codex tabs may do in /git's folders without asking first.
 Covers every folder in /git whose name does not start with a dot, and everything inside them.
 [ the switches ]
```

**A checkout's Settings.** The repo's tab of note 106 gets, on its Settings page, a third section, **Permissions**,
after search by meaning and the workflow skills *(Sean)*.

```
 Permissions                               Acme AI Gateway      Codex
 All                                            (on)             (on)
 Edit and create files                          (on) from /git
 git push                                       (off) this checkout   [Back to /git]
 …
```

- **A row borrowed from the workspace** says so, `from /git`. A row changed here says `this checkout`, with **Back to
  /git**, which drops the checkout's own value *(builder's call)*. A checkout can turn a row on that its workspace
  has off, and off that it has on *(Sean: "overridable")*.
- **A change to a workspace** reaches every checkout in it that has not changed that row.
- **A checkout with several copies**: the switches are for the copy the header's chooser shows *(note 106)*.
- **A repo that is not checked out** has no Settings, so no permissions *(note 106)*.
- **A workspace removed from the list** keeps its switches, used again if it is added back *(builder's call)*.

<a id="apply"></a>

## How a tab follows them

**Claude.** The tab's callback answers before it shows a card: when the switch that decides is on, it answers yes
at once, and no card is shown; otherwise the card shows as today *(builder's call)*.

- The switches are read at each question, so a change counts from the tab's next question, without a restart. A
  card already open when a switch turns on stays open for the user to answer *(builder's call)*.
- **The tab's mode comes first.** A switch only answers a question Claude Code asks. It never asks in Bypass, refuses
  what Plan refuses, and a deny rule in Claude Code's own settings still wins, because Claude Code does not ask about
  what it refuses. The callback is given the tab's mode as it is at the question, since the mode can change while
  the tab runs, and in Plan it answers nothing by a switch: the card shows *(builder's call; the builder checks Plan
  mode in the trial, [Still open](#open))*.
- **Deciding must not hold a question up.** The list of workspaces is the Repos part's last answer, asked again in
  the background when it is older than a few seconds; a question never waits on the Repos part. A store of switches
  that cannot be read counts as nothing covered, so every tab asks, and the tab's page says why *(builder's calls)*.
- **A yes that a switch gave** is one line in the chat, as a card's answer is today, so the user can see what went
  ahead without asking: `Edit /git/widgets/a.js — allowed (/git)` *(builder's call)*.
- The tab is not given the workspaces as extra working directories: the callback is what decides, and an extra
  directory would let Claude Code read there without asking whatever the switch says *(builder's call)*.

**Codex.** The switches are read when a tab's thread is started or taken up again, which is at its first turn and
at the next turn after a change.

- **Writing**: in Workspace mode, the folders the tab may write are its own folder, the window's folders as today,
  and every covered folder and checkout whose "write in this folder" is on, each listed by itself, so that a
  workspace's dot folders and loose files stay out *(builder's call)*. A covered folder whose switch is off is left
  out, and the sandbox refuses a write there. Read only and Full access are not changed by any switch.
- **Network**: `networkAccessEnabled` and `webSearchEnabled` follow the "network" switch of the tab's working folder.
  On by default, which is a change: Codex tabs have no network today *(follows Sean's "every permission on")*.
- **A change** reaches a Codex tab at its next turn, through a setter like `setSandboxMode`: the thread is taken up
  again with the new folders and network, keeping its chat, and a turn that is running finishes as it began
  *(builder's call)*. A folder made later reaches a Codex tab the same way, when the list is read again at its next
  turn after a change, or at its next start. The folders are listed when the thread is taken up; one gone by then is
  left out.
- **Read only** tabs follow the network switch too; they get no writable folders *(builder's call)*.
- **The tab's own folder** is always writable in Workspace mode: that is Codex's sandbox, which has no way to take it
  out. When its switch is off, the tab's card says so in a line *(builder's call)*.
- **Where the sandbox is not there** (Full access, or a machine whose kernel forbids it), the Codex column reads
  "no sandbox in this tab: everything is allowed" in place of its switches, for tabs on that machine *(builder's
  call)*.

<a id="parts"></a>

## Which part does what

| What | Part |
| --- | --- |
| The shield button on a workspace line; the workspace's tab; the Permissions section of a checkout's Settings; the list of workspaces and of checkouts | Repos |
| Keeping the switches; deciding, for a tool and a path, whether a switch allows it; answering Claude's questions; starting Codex with them | Agents |

The parts' READMEs say how it reads for a user: [the Agents README](../../parts/agents/README.md#permissions) and
[the Repos README](../../parts/repos/README.md#workspaces).

**Commands between the parts** *(working names; the builder settles them)*:

| Command | Of | Called by | For |
| --- | --- | --- | --- |
| the switches of a folder, each with where its value comes from | Agents | Repos | drawing a workspace's tab and a checkout's section |
| set a folder's switch, or drop a checkout's own value | Agents | Repos | a click |
| the workspaces, and the checkouts in them | Repos | Agents | deciding which folder covers a path |

- **Where the switches are kept** *(builder's call)*: by the Agents part, per machine as the workspaces are, keyed by
  the folder's path. Only values that differ from the default are kept, so "everything on" is no entry at all.
- **With the Repos part off** there is no list of workspaces, so nothing is covered: every tab asks as it does today,
  and Codex gets no extra folders and no network. **With the Agents part off** there are no tabs, and the shield
  button and the section are not drawn.
- When the Repos part does not answer, the Agents part takes its last answer, or none before the first *(builder's
  call)*.

<a id="flows"></a>

## The flows

**A Claude tab edits a file in a workspace's folder.**

The list of workspaces and checkouts is the Repos part's last answer, kept by the Agents part and asked again in the
background; a question never waits for it.

```
 Claude Code        Agents part            Agents part         Repos part         the tab
  (process)         (claudeAgent _ask)     (switches)          (host)             (page)
     |                     |                     |                  |                  |
     |                     |                     |-- workspaces, checkouts? (background, when stale) ->|
     |                     |                     |<-- /git; /git/widgets ----|         |
     |-- may Edit /git/widgets/a.js? ->|         |                  |                  |
     |                     |-- decide (Edit, path, tab's folder, tab's mode) -->|      |
     |                     |                     | real path (nearest existing folder);
     |                     |                     | deepest holder: checkout /git/widgets,
     |                     |                     | its own value, else /git's
     |                     |<-- on, from /git ---|                  |                  |
     |<-- yes -------------|                     |                  |                  |
     |                     |-- one line: allowed (/git) --------------------------------->|
 [the switch is off; the path is in a dot folder or a loose file of the workspace, or is covered by nothing;
  the tab is in Plan; the store cannot be read]
     |                     |<-- ask -------------|                  |                  |
     |                     |-- the card, as today ------------------------------------>|
 [the Repos part has never answered] nothing is covered: ask
 [Bash] sorted by its words; every kind it is needs its switch on, decided by the tab's working folder
 [a tool not in the table, or AskUserQuestion] the card, as today
```

**A Codex tab starts, and a switch changes.**

```
 Repos part           Agents part                     Codex SDK
 (host, its page)     (switches, the tab)             (thread)
     |                     |                               |
     |<-- workspaces, checkouts? (its last answer, or asked now) --|
     |-- /git; /git/widgets ->|                            |
     |                     |-- first turn: sandbox Workspace,
     |                     |   writable: own folder, window's folders,
     |                     |   each covered folder with write on (those that exist);
     |                     |   network: the tab's folder's switch -->|
     |-- set /git: network off -->|                        |
     |                     | setter: options changed        |
     |                     | [a turn is running] it finishes as it began
     |                     |-- next turn: taken up again with network off -->|
 [the Repos part has never answered] no extra folders, no network
 [Full access, or no sandbox on this machine] the switches change nothing; the column says so
```

<a id="stages"></a>

## Stages

1. **The switches and a workspace's tab.** Keeping and deciding (Agents); Claude's callback answering by them; the
   shield button and the workspace's tab (Repos). Needs nothing from note 106's later stages, and ends the cards
   Sean asked about. **Built** 2026-11-29, from a plan since deleted; it is readable with
   `git show 3135be5:docs/superpowers/plans/2026-11-29-permissions-stage-1.md`. The work lands on main without a
   PR, so there is no number. What the plan settled *(builder's calls)*:
   - The workspace's tab has the Claude column only, and its first line says "Claude tabs"; the Codex column comes
     with stage 2, so no switch is drawn before it does anything.
   - The Agents part learns the workspaces from the Repos part's command `gannet.workspaces` (the listed ones that
     exist): at its start, when a Claude tab starts its agent, and in the background when its last answer is older
     than 10 s. Until the first answer nothing is covered.
   - The switches are kept in the Agents part's globalState under `perch.permissions`, by workspace path, only where
     they differ from the default. A value there that is not switches makes every tab ask, and the tab says "The
     switches could not be read, so every tab asks."; a change there writes a new value.
   - The codebase search tool (`mcp__codebase__*`) is left to Claude Code, which allows it already. `BashOutput` and
     `KillShell` are shell commands. An MCP tool's reading words are matched on the part of its name after the
     server's, split on `_` and `-`, the server's own prefix (`jira_`, `confluence_`) skipped.
   - A failure in deciding counts as no: the card shows.
   - The shield is drawn only while the Agents part's switch (`agenticWorks.agents.enabled`) is on.
   - A yes from a switch is the note `<tool> <file or command> — allowed (<workspace>)`, home as `~`, the command
     cut at 60 characters. It does not mark the tab as wanting attention.
   - Plan mode and `canUseTool` are settled: in Plan the callback never answers by a switch, whether or not Claude
     Code asks it there.

   What was settled while building *(builder's calls)*:
   - The switches are kept under a workspace's path as the Repos list has it; a path reached through a link is
     compared made real.
   - An MCP tool reads when the first word after the server's part of its name (and after a `jira`, `confluence` or
     server-name prefix) is one of get, list, search, read, download, find, query, fetch, view, show. Any other is a
     change.
   - An answer from the Repos part that fails keeps the one before. The Agents part starts before the Repos part,
     so its first ask fails and a later one fills the list.
   - With the defaults (sending, posting or changing in MCP off), **All** shows as neither. A click on All when it
     is neither turns every row on.
   - A path a tool names is covered when it is a covered folder or lies inside one. A search or listing with no path
     goes by the tab's folder. `Grep ~` reaches `~/.ssh`, so it asks.
   - The note for a yes names a web fetch by its address and a web search by its words.
   - A question for the user (`AskUserQuestion`) is never answered by a switch, well-formed or not. The page never
     sees a "yes" event, only its note.
   - The shield is always shown on a workspace line, not only on hover, after New Folder. It comes and goes with
     the Agents part's switch without a reload.
   - When the Agents part does not answer, the tab says "The Agents part did not answer, so the switches cannot be
     shown." with **Retry**.
   - The tab is named for the workspace (`/git`, `~`) and its heading is `Permissions — /git`. A tab opens only for
     a listed workspace, and after a reload it comes back only for a workspace still listed.
2. **Codex.** A Codex tab's thread started with the folders and network, and taken up again on a change.
3. **A checkout's Permissions section.** It needs note 106's links row and Settings page. When 106's stage 2 is not
   in yet, this stage builds the links row and the page, with the Permissions section only; search by meaning's
   section comes with 106's stage 2 *(builder's call)*.

<a id="open"></a>

## Still open

| What | Why it is open |
| --- | --- |
| Codex's MCP tools | Whether Codex can be told, per server or per tool, to run MCP tools without approval is not known. If it can, its column gets the same two rows, reading on and changing off. Until then, both cells show `—` and Codex does what its own settings say. |
| A shell command's folder | A command is decided by the tab's working folder, not by what it touches: `rm -rf /git/other` in a tab working in `/git/widgets` follows `/git/widgets`. Reading the paths out of a command is not attempted. |
| `.git` in Codex's extra folders | Codex's sandbox may keep a writable folder's `.git` read-only. If it does, a Codex tab cannot commit in a covered folder other than its own, whatever "write in this folder" says, and the cell says so. The builder checks it first. |
| Many checkouts for Codex | Every covered folder with writing on is one more writable folder at Codex's start. With hundreds of folders, whether Codex's start is slowed is not known. |

<a id="calls"></a>

## The builder's calls

Every *(builder's call)* above, gathered, for Sean to check:

1. Inside a covered folder, dot names are covered; files directly in a workspace folder are not.
2. The deepest workspace holding a path decides; a checkout's own values beat its workspace's.
3. A checkout outside every workspace starts at "asks".
4. Paths are compared made real, links followed; a file not there yet by its nearest folder.
5. A tab working in a workspace folder itself (`/git`, `~`) is in that workspace for the rows that go by the tab's
   folder.
6. The switches are for every Claude tab, whatever its backend.
7. For Claude, off means ask, never refuse. For Codex, off means its sandbox refuses.
8. Which tools each row answers, and that shell, delete, commit, push, web, MCP and sub-agents follow the tab's
   working folder.
9. Which words make an MCP tool a reading one; any other is a change.
10. How a shell command is sorted; a command of several kinds needs all its switches on; delete, commit and push are
   found in its words only, and the page says so.
11. In Plan, nothing is answered by a switch. A card open when a switch turns on stays.
12. A question never waits on the Repos part; an unreadable store means every tab asks.
13. Codex takes a change at its next turn through a setter; read-only Codex tabs follow the network switch; where
    there is no sandbox the column says so.
14. Stage 3 builds 106's links row and Settings page when 106's stage 2 is not in.
15. **All** shows as neither when its rows differ.
16. A checkout's row says where its value comes from, with **Back to /git**.
17. A removed workspace keeps its switches.
18. A yes from a switch is a line in the chat.
19. Claude tabs get no extra working directories; the callback decides.
20. Codex gets each covered folder by itself, not the workspace folder; network on by default.
21. The Agents part keeps the switches, per machine, only where they differ from the default.
22. With the Repos part off, nothing is covered.
23. Switches are kept under the workspace's path as listed; a path reached through a link is compared made real.
24. An MCP tool reads when its first word after the server's part is get, list, search, read, download, find,
    query, fetch, view or show.
25. A failed answer from the Repos part keeps the one before; the first ask of the Agents part fails, a later one
    fills the list.
26. With the defaults **All** shows as neither; a click on it then turns every row on.
27. A named path is covered when it is a covered folder or inside one; a search with no path goes by the tab's
    folder, so `Grep ~` asks.
28. The note for a yes names a web fetch by its address and a web search by its words.
29. A question for the user is never answered by a switch, and the page sees only its note.
30. The shield is always shown on a workspace line, after New Folder, and follows the Agents part's switch without a
    reload.
31. When the Agents part does not answer, the tab says so, with **Retry**.
32. A workspace's tab is named for it and headed `Permissions — /git`; it comes back after a reload only for a
    workspace still listed.
