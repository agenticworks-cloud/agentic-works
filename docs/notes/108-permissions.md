# 108 — What agent tabs may do without asking, per folder

A design, 2026-11-29, on the branch of note [106](106-repo-panel.md). Sean approved it the same day ("let's start the work"); stage 1 was built the same day, on the branch `feat/permissions-stage-1`, in PR [#4](https://github.com/agenticworks-cloud/agentic-works/pull/4); stages 2 and 3 are not started. Agentic Works' own Claude and Codex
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
| [/tmp's folders](#tmp) | Reading and editing there too |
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
- "/tmp folder should be allowed without asking, right? where can i say that? can it be installed from the
  installers?" *(Sean, 2026-11-29)*. To the suggestion that the switches cover /tmp's folders, reading and editing
  on, with a switch to turn it off, rather than an installer writing Claude Code's settings: "ok do your 2 step
  suggestion" *(Sean)*. See [/tmp's folders](#tmp).
- Of the page's "Covers every folder in /git whose name does not start with a dot, and everything inside them.
  Editing or creating a file in a repository's dot folders, such as .git, .vscode or .claude, always asks; shell
  commands follow Run shell commands.": "can we change the rule? do not exclude dot folders", then, told why the rule
  was there and that Claude Code asks about some of those folders itself: "but we have our own permission
  configuration screen and there we already disabled ask" *(Sean, 2026-12-01)*. See [Which folders a workspace
  covers](#cover).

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
  terminal *(Sean)*. Codex's own `~/.codex/config.toml`. Folders that are not in a workspace and not checkouts, but
  for /tmp's ([/tmp's folders](#tmp)).
- **A failure, even if it works:** one of home's own dot folders (`~/.ssh`, `~/.claude`, `~/.config`) written to
  without a card *(Sean: "not ~/.ssh")*; a file tool, or "Run shell commands", read off while the tab goes ahead
  anyway; Plan mode or a read-only Codex tab made able to write by a switch. (Delete, commit and push are found in a
  command's words, and say so: [The switches](#switches).)

<a id="today"></a>

## What it stands on

- **Claude tabs** run Claude Code through the Agent SDK (`parts/agents/src/claudeAgent.js`). Whenever Claude Code
  would ask, it calls the tab's `canUseTool` callback, `_ask`, which shows the card and waits. The callback is given
  the tool's name and input: a file tool names its file (`file_path`, `path`, `notebook_path`); `Bash` gives only the
  command's text. It is also told why Claude Code asks (`decisionReasonType`; `matchedAskRule`,
  `requiresUserInteraction` or `defaultToNo` when a person must answer) and, for a command that reaches outside the
  working folders, the path it is held up on (`blockedPath`). Claude Code does not call it for what it allows by
  itself (a read inside a working directory) nor for what a deny rule in its settings refuses. A Claude tab is started
  with no `additionalDirectories` today.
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

- **A workspace covers its folders** *(Sean)*: each folder directly in it, dot folders too *(Sean, 2026-12-01: "do
  not exclude dot folders")*, and everything inside such a folder, to any depth. In `/git` that is `/git/widgets` and
  a `/git/.cache`; in `~`, `~/code`, `~/works`, `~/Documents`, but not `~/.ssh`, `~/.claude`, `~/.config` (below).
  Until 1.1.25 a folder directly in a workspace whose name starts with a dot was not covered *(Sean: "perhaps
  folders that do not start with a dot")*, for `~/.ssh`, which the next rule keeps out.
- **Home's own dot folders and `~/Library`** are never covered, whichever workspace holds home: with `/work` listed
  and home at `/work/lee`, `~/.ssh` is not one of `/work`'s folders *(builder's call)*. Nor is a search of home, or of
  a folder holding it, which reaches them *(builder's call)*. They stay out after "do not exclude dot folders", which
  was about a workspace's folders: they hold keys and the settings of every program *(builder's call, said to Sean
  before he chose)*. They are found *(builder's calls, after review)*:
  - by home's path or by where it leads. With `~/.ssh` a link into a dotfiles repository, as GNU stow and dotbot
    make it, a write to `~/.ssh/config` asks and so does one to the repository's `ssh/.ssh/config`. So does
    anything a link among home's own (`~/.gitconfig`, `~/.aws`) leads to, a link to nothing yet included, and a
    search that reaches it. Until 1.1.25 the dot-folder rule kept most of these out, by chance;
  - by the same names through a link deeper in: with `~/.config/nvim` a link into the repository, its
    `nvim/.config/nvim/init.lua` is `~/.config/nvim/init.lua`, and asks;
  - in any case (`ſ` as `s`, `ẞ` as `ß` too), composed or not, as a Mac's disk compares names: `/Users/LEE/.ssh` is
    `~/.ssh`;
  - Claude Code's own folder, as `~/.claude` is, where the tab's `CLAUDE_CONFIG_DIR` puts it: as the tab's
    environment has it, one not absolute (an empty one too) from the tab's folder, as Claude Code reads it.

  Left as it was before 1.1.25, covered by a path that does not show them: a link deeper in to a file or folder of
  plain names (`~/.config/tool` to a repository's `tool`, dotbot's `~/.config/git/config` to its `gitconfig`, stow's
  `--dotfiles` names such as `dot-config`), named by the repository's path, and a search of a folder it leads into;
  home's own is not walked, being large. A hard link, which no path shows. Where home's links lead, when home cannot
  be listed.

  And the other way: a link among home's own to a workspace, or into one (`~/.repos` to a listed `~/code`, `~/.dev`
  to `/git/proj`), makes all it leads to home's own, so no switch answers there, for any tool; a link named without a
  dot, and not `Library`, does not *(builder's call, after review: leaving out a link to a listed workspace, or to a
  folder holding one, also left out `~/.claude` linked into a dotfiles repository whose `plugins/marketplaces` was
  listed, and the rest of it was covered)*.
- **Dot folders inside a covered folder are covered** as any other: a repository's `.git`, `.github`, `.vscode`,
  `.claude`. A file tool writes there, as anywhere in the folder, when "Edit and create files" is on *(Sean:
  "we have our own permission configuration screen")*. What is written there can run later with no card: a hook in
  `.git/hooks` at the next commit, `.git/config` at the next git command (the Repos part's own `git status` in the
  background too), a task in `.vscode` when VS Code runs it, and `.claude/settings.json`'s hooks and allow rules in
  every Claude Code working there: Agentic Works' tabs, a `claude` in a terminal, Claude Code's own panel, and, once
  it is pushed, the copies of whoever pulls it. With "Run shell commands" on, that is no more than a tab can do
  already; with it off, it is a way round it. Sean was told this, and chose the screen. From 1.1.25; until then a
  file tool's write in a repository's dot folders asked *(Sean: "#2 your recommendation")*.
- **Claude Code's own check of a write** *(Sean: "we have our own permission configuration screen", to the question of
  whether the switches should answer it)*: Claude Code asks about a write to what is on lists of its own, as a safety
  check, which no switch answered (call 33). In 2.1.332, the version read: a folder named `.git`, `.vscode`, `.idea`,
  `.claude` (but for its worktrees, and in some runs its skills, agents, commands and `scheduled_tasks.json`),
  `.husky`, `.cargo`, `.devcontainer`, `.yarn` or `.mvn`, and `.config/git`; a file named `.gitconfig`, `.gitmodules`,
  `.envrc`, `.ripgreprc`, `.mcp.json`, `.claude.json`, `.npmrc`, `.yarnrc`, `.yarnrc.yml`, `.pnp.cjs`, `.pnp.js`,
  `.pnp.loader.mjs`, `.pnp.data.json`, `.pnpmfile.cjs`, `bunfig.toml`, `.bunfig.toml`, `.bazelrc`, `.bazelversion`,
  `.bazeliskrc`, `.pre-commit-config.yaml`, `lefthook.yml`, `.lefthook.yml`, `lefthook.yaml`, `.lefthook.yaml`,
  `gradle-wrapper.properties`, `maven-wrapper.properties`, `.devcontainer.json` or `pyrightconfig.json`, or a shell's
  start-up file (`.bashrc`, `.bash_profile`, `.bash_login`, `.bash_aliases`, `.bash_logout`, `.zshrc`, `.zprofile`,
  `.zshenv`, `.zlogin`, `.zlogout`, `.profile`); its settings files; its skills, agents and commands. Each can run a
  program later. Beyond its lists, it calls its mods' and plugins' code sensitive files too, in the same words. For a
  file tool's write (`Write`, `Edit`, `MultiEdit`, `NotebookEdit`) the switches answer it now, as any other question
  about that file: yes when the file is covered and "Edit and create files" is on, else the card. So a repository's
  `lefthook.yml`, `.npmrc` or `.mcp.json` is written with no card too. Claude Code is not asked to skip the check: it
  asks, and the tab answers *(builder's calls)*.
- **Only the two questions that name the file, for a file its lists explain**, are the switches', each read whole
  *(builder's calls, after review)*: "Claude requested permissions to edit … which is a sensitive file." when the
  file the tool names, as named and made plain, is in a folder or has a name of the lists above (a `.claude`
  folder's skills, agents, commands, worktrees and `scheduled_tasks.json` not counting, being on them in some runs
  or none); and "Claude requested permissions to write to …, but you haven't granted it yet." when it is a `.claude`
  folder's `settings.json` or `settings.local.json`, or in its skills, agents or commands. Names are compared as
  Claude Code compares them: in any case, `ı` as `i` and `ſ` as `s`, without marks that do not show, a stream
  (`:x`) or dots and spaces at the end. Anything else goes to a person: its mods' and plugins' code; its folder
  where `CLAUDE_CONFIG_DIR` puts it, and an organization's settings; one that says a link is on the way (a
  `blockedPath`, or a sentence after its own); one about a suspicious Windows path; one that did not finish (it
  carries no text); any other; and a command's or another tool's. A mod's or plugin's own `.git`, `.vscode` or
  `.mcp.json` is on the lists, so the switches answer it as any repository's. Claude Code's own folder, `~/.claude`
  or where the tab's `CLAUDE_CONFIG_DIR` puts it, is never covered ([above](#cover)): a write there keeps its card.
  The texts are those of the Claude Code a tab runs, the one inside the Claude Code extension (2.1.332 here, found
  by `binaries.js`), not the SDK's own (2.1.321), which a packaged Agentic Works does not carry. A Claude Code that
  words them otherwise, or adds to its lists, sends them to a person until this is changed to match.
- **Files directly in the workspace folder** (`~/notes.txt`, `~/.bashrc`) are not covered *(builder's call)*: they
  are in none of its folders.
- **A folder made later** is covered as soon as it exists *(Sean: "git repo in future")*. For Claude that is at the
  next question; for Codex at the tab's next start ([How a tab follows them](#apply)).
- **Workspaces inside workspaces** (`~/code` in `~`): the deepest workspace holding the path decides, as
  `workspaceOf` does *(builder's call)*. `~/code` itself is a folder of `~`; what is inside it follows `~/code`. A
  search of `~/code`, or of a folder holding another listed workspace, asks: it would read past that workspace's
  switches *(builder's call)*. A search that names no folder searches the tab's, and is judged as the same search
  naming it: in a tab working in `/git` or `~` itself, it asks *(builder's call)*.
- **A checkout** is a folder the Repos part knows as a copy of a repository. Its switches, when it has any of its own,
  decide for everything inside it, over its workspace's *(Sean: "overridable per folder")*.
- **A checkout outside every workspace** has no workspace to borrow from. Its rows start as "asks", as today, and its
  own switches can turn them on *(builder's call)*.
- **A path** is compared once made absolute and real (symbolic links followed, `..` resolved), so a link out of a
  covered folder into `~/.ssh` does not inherit the folder's switches. A file that does not exist yet (a `Write` that
  creates it) is placed by its nearest folder that exists. A link that does not resolve (to nothing, or a loop) is
  not covered: a `Write` through it makes its target, wherever that is. The workspaces and checkouts are made real
  the same way. A path is read as Claude Code reads it: trimmed, `~` and `~/` from home *(builder's calls)*.
- **The rows that go by the tab's working folder** (shell, delete, commit, push, web, the two MCP rows, sub-agents) count a tab
  working in a workspace folder itself, `/git` or `~`, as in that workspace: the rule about loose files is about the
  paths a tool names, and a tab in `/git` works across its repositories *(builder's call)*. A tab working in one of
  home's own dot folders, or outside every workspace and checkout, asks for those rows as today.

<a id="tmp"></a>

## /tmp's folders

Scratch work goes to /tmp: a draft, a preview, a throwaway checkout. It is in no workspace, so every file a tab
wrote there asked, one card at a time ([Asked](#asked)).

- **/tmp's folders are covered as a workspace's are** *(Sean agreed)*: each folder directly in /tmp, and everything
  inside it, a folder made later as soon as it exists. Files directly in /tmp, where other programs leave theirs,
  still ask. Its dot folders (`/tmp/.X11-unix`) asked until 1.1.25, and are covered now, as a workspace's are
  *(builder's call)*. Paths are compared made real,
  so a link in /tmp counts where it leads, never as /tmp's, and a Mac's /tmp, a link to /private/tmp, needs nothing
  more.
- **Only reading and editing** *(Sean agreed)*: "Read files and search them" and "Edit and create files". The rows
  that go by the tab's working folder (commands, the web, MCP tools, sub-agents) ask in a tab working in /tmp, as
  outside every workspace. A search of all /tmp asks, as a search of a workspace does.
- **The switch** is a setting, `agents.permissions.tmp`, on by default and read at each question; off, /tmp's
  folders ask as before *(builder's call: /tmp is not a Repos workspace, so it has no shield and no tab)*.
- **The Repos part listing /tmp itself** as a workspace: that workspace's own switches decide, every row of them
  *(builder's call)*.
- **Without the Repos part**, off or not answering yet, /tmp's folders are still covered: their switch is the Agents
  part's own *(builder's call)*.
- **Only /tmp**, not a Mac's per-user temp folder (`$TMPDIR`, under `/var/folders`): /tmp is the one asked about,
  and a temp folder set to home or `/` would cover far more *(builder's call)*.
- **A yes** is the line every switch writes: `Write /tmp/drafts/a.svg — allowed (/tmp)`.
- **Nothing is written to Claude Code's settings**, as for every switch: a `claude` in a terminal goes on as
  before. Codex tabs get nothing from it before stage 2 ([Still open](#open)).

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
| Read files and search them | `Read`, `Grep`, `Glob`, `LS`, `NotebookRead` | the file or folder named; for a `Glob` pattern from `/` or `~/`, its folder too |
| Edit and create files | `Edit`, `MultiEdit`, `Write`, `NotebookEdit` | the file named |
| Delete files, Run shell commands, git commit, git push | `Bash`, `Monitor` (and `BashOutput`, `KillShell`, `TaskStop`) | the tab's working folder |
| Fetch from the web | `WebFetch`, `WebSearch` | the tab's working folder |
| Read from Jira, Confluence, Teams, … | an MCP tool (`mcp__<server>__<tool>`) whose name says it reads, but not the codebase search tool, which is allowed already | the tab's working folder |
| Send, post or change in them | every other MCP tool | the tab's working folder |
| Start sub-agents | `Task` / `Agent` | the tab's working folder |

- **A shell command** is sorted by its words, wherever they stand: a `git` word followed later by `push` is a push,
  by `commit` a commit; `rm`, `rmdir` or `unlink` (`git rm` too) a delete; every command is also a shell command.
  Quotes are dropped, so the words of `sh -c '…'` count, and so do a commit message's: `git commit -m "push docs"`
  asks for push too, the accepted direction. A command that is several of these
  (`git add . && git commit -m x && git push`) needs every one of its switches on; any off, and the tab asks. A
  command the sorting cannot read (an `eval`, a script it runs) counts only as a shell command *(builder's calls)*.
- **Delete, commit and push are a convenience, not a guard** *(builder's call)*. They are found in a command's words,
  and a command can delete, commit or push without them (`git clean`, `find -delete`, `sed -i`, a script, `git -C
  /other push`); a command that reaches the web without being a fetch (`curl`, `npm install`) counts as a shell
  command only. With "Run shell commands" on, such a command goes ahead. The tab's page says so under those rows:
  "Found in the command's words. To be asked before every command, turn Run shell commands off." A real shell parser
  is not built.
- **An MCP tool reads** when the tool's name, after its server's, starts with a word that only reads, `get`, `list`,
  `search`, `read`, `find`, `fetch`, `view` or `show`, and no later word of it changes something (`create`,
  `update`, `delete`, `replace`, `send`, `download`, `run` and the like): `get_or_create_user` and
  `find_and_replace` are changes. `query` and `download` do not read only: a query can change a database, and a
  download writes a file *(builder's call on the words)*. Every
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
 Covers every folder in /git and everything inside them, dot folders included, such as a repository's .git, .vscode
 and .claude.
 [ the switches ]
```

The tab of a workspace that is home, or holds it, adds a sentence *(builder's call)*: "Home's own dot folders, such
as ~/.ssh and ~/.config, and ~/Library are never covered." The Repos part tells the page which, comparing the paths
as listed and where they land, in any case. Until 1.1.25 the page said "Covers every folder in /git whose name does
not start with a dot, and everything inside them. Editing or creating a file in a repository's dot folders, such as
.git, .vscode or .claude, always asks; shell commands follow Run shell commands."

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
  the tab runs, and in Plan it answers nothing by a switch: the card shows. Plan counts as Claude Code reports it
  too, since Claude Code can enter it by itself while the tab says Ask *(builder's calls)*.
- **An ask Claude Code routes to a person** keeps its card, whatever the switches say: one an ask rule of the user's
  forced, a hook's ask, a safety check, the classifier's hand-off, one that needs the user *(builder's call)*. But
  for Claude Code's two questions that name the file a tool writes, when its lists explain that file: the switches
  answer those ([Which folders a workspace covers](#cover)).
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
  workspace's loose files, and home's own dot folders, stay out *(builder's call)*. A covered folder whose switch is
  off is left out, and the sandbox refuses a write there. Read only and Full access are not changed by any switch.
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
- **With the Repos part off** there is no list of workspaces, so nothing is covered but /tmp's folders: elsewhere
  every tab asks as it does today, and Codex gets no extra folders and no network. **With the Agents part off**
  there are no tabs, and the shield button and the section are not drawn.
- When the Repos part does not answer, the Agents part takes its last answer, or none before the first. When its
  command is not there, the part switched off while the window runs or not started yet, the answer is none
  *(builder's calls)*.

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
 [the switch is off; the path is a loose file of the workspace, in home's dot folders or Library or where they
  lead, in Claude Code's folder, through a link that does not resolve, or is covered by nothing; a search reaches
  a listed workspace, home or home's own; the tab is in Plan; the store cannot be read]
     |                     |<-- ask -------------|                  |                  |
     |                     |-- the card, as today ------------------------------------>|
 [the Repos part has never answered, or is off] no workspace is covered: ask
 [the path is in a folder in /tmp that no workspace holds] /tmp decides: reading and editing; every other row asks
 [Bash] sorted by its words; every kind it is needs its switch on, decided by the tab's working folder
 [Claude Code says it is in Plan, or routes the ask to a person] the switches are not asked: the card
 [Claude Code's safety check on the file Write, Edit, MultiEdit or NotebookEdit writes (.git/hooks/pre-commit),
  in one of its two texts, whole, with no link on the way] the switches decide, as for any other file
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
   Sean asked about. **Built** 2026-11-29 in PR [#4](https://github.com/agenticworks-cloud/agentic-works/pull/4), from a plan
   since deleted; it is readable from the PR's branch, with `git fetch origin feat/permissions-stage-1` and then
   `git show 871c6e4:docs/superpowers/plans/2026-11-29-permissions-stage-1.md`. What the plan settled *(builder's
   calls)*:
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
     server-name prefix) is one of get, list, search, read, find, fetch, view, show, and no later word of it changes
     something (below). Any other is a change.
   - An answer from the Repos part that fails keeps the one before, but one that finds no command is an answer of
     none (below). The Agents part starts before the Repos part, so its first ask finds no command; the list fills
     when a Claude tab starts its agent, or at a question once that answer is 10 s old.
   - With the defaults (sending, posting or changing in MCP off), **All** shows as neither. A click on All when it
     is neither turns every row on.
   - A path a tool names is covered when it is a covered folder or lies inside one. A search or listing with no path
     goes by the tab's folder, as a search of it (below); one over a folder that is, or holds, a listed workspace asks
     (below). `Grep ~` reaches `~/.ssh`, so it asks.
   - The note for a yes names a web fetch by its address and a web search by its words.
   - A question for the user (`AskUserQuestion`) is never answered by a switch, well-formed or not. The page never
     sees a "yes" event, only its note.
   - The shield is always shown on a workspace line that is not Missing, not only on hover, after New Folder; a
     Missing workspace's line has none. It comes and goes with the Agents part's switch without a reload.
   - When the Agents part does not answer, the tab says "The Agents part did not answer, so the switches cannot be
     shown." with **Retry**.
   - The tab is named for the workspace (`/git`, `~`) and its heading is `Permissions — /git`. A tab opens only for
     a listed workspace, and after a reload it comes back only for a workspace still listed.

   What a review of the whole branch settled, the same day *(builder's calls)*. Most are places where a tab said yes
   and should have asked; where a call had to choose, it chose asking:
   - A switch never answers an ask Claude Code routes to a person: one an ask rule of the user's forced
     (`matchedAskRule`, or the reason `rule`), a hook's ask, a safety check (also one nested in a compound command,
     whose reason then has text), a sandbox override, the classifier's hand-off, one that needs the user
     (`requiresUserInteraction`) or opens on No (`defaultToNo`). The reasons `mode`, `workingDir`, `asyncAgent` and
     `other`, or none, are left to the switches; any other reason asks.
   - The path Claude Code says a call is held up on (`blockedPath`: `cat ~/.ssh/id_rsa` in a covered folder) must
     be covered too, as a path a tool names, by a workspace with the call's switches on.
   - A link that does not resolve (to nothing, or a loop), or a folder on the way that is one, is not covered. Only a
     path that is not there at all is placed by its nearest folder.
   - Delete, commit and push are found anywhere in a command's words, as the page says: `(cd app && git push)`,
     `bash -c "git push"`, `find . -exec rm {} +`, `timeout 60 git push`. Quotes and backslashes are dropped
     (`\rm` is rm), and the words are split on blanks, the shell's punctuation, `=` and `!` (`git -c alias.p=push
     p`). Asking too often is the accepted direction.
   - With the Repos part switched off while the window runs, its command is gone and nothing is covered: the list is
     empty, as an answer, asked again once it is 10 s old. Another failure keeps the last answer.
   - Plan is also as Claude Code reports it, in its `init` and `status` messages: it can enter plan mode by itself
     while the tab says Ask, and asks about writes there. While it says `plan`, no switch answers. The tab's own mode
     still counts.
   - A search (`Grep`, `Glob`, `LS`) over a folder that is, or holds, another listed workspace asks: with `~` and
     `~/code` listed, `Grep ~/code` would read past `~/code`'s switches. A `Glob` pattern from `/` or `~/` is judged
     by its fixed part, the folders before the first segment with `*`, `?`, `[` or `{`, as Claude Code splits it, and
     by its `path` too when it has one; a pattern with a `..` segment asks. A first segment named `..odd` is a name.
   - Home's own dot folders and `Library` are never covered, whichever workspace decides: `~/.ssh` with `/work`
     listed and home at `/work/lee`, `~/Library/LaunchAgents` with `~` listed. `Library` in any case, since macOS
     folds it. Home is compared made real.
   - An MCP tool's name reads only when no later word of it changes something: create, update, delete, remove,
     replace, set, add, post, send, write, edit, move, rename, upload, download, put, patch, insert, modify, merge,
     close, assign, transition, archive, publish, submit, approve, reply, forward, mark, apply, run, execute, start,
     stop, cancel, restart, trigger, import, export, share, invite, accept, decline, respond. `query` and `download`
     are no longer reading words.
   - The path judged is the tool's own field (`file_path`, `notebook_path`, `path`), read as Claude Code reads it:
     trimmed, `~` and `~/` from home. A file tool that names no file of its own asks.
   - `TaskStop` is a shell command, and `Monitor` runs its command as one, sorted as `Bash`'s is; a `Monitor` that
     opens a socket asks. This SDK's sub-agent tool is `Agent`; the old names stay in the table.

   After PR #4, the same day: two places where a search still said yes are closed, and writing in a repository's dot
   folders asks.
   - A search of home, or of a folder holding it, asks, whichever workspace holds home: with `/work` listed and home
     at `/work/lee`, `Grep ~`, `Grep /work/lee` and `Glob /work/lee/.ssh*/*` were allowed by `/work`, and reached
     `~/.ssh` *(builder's call)*.
   - A search that names no folder searches the tab's, and is judged as the same search naming it: from a tab
     working in `/git` or `~` itself, it asks, as `Grep /git` does. Claude Code does not ask about a search of its own
     working folder today, so no card changes yet *(builder's call)*.
   - A file tool's write (`Write`, `Edit`, `MultiEdit`, `NotebookEdit`) in a dot folder of its repository asks, with
     "Run shell commands" on or off *(Sean: "#2 your recommendation")*. The repository is the nearest folder on the
     file's way, below the workspace, holding `.git`; its own folder's name counts, the folders holding it do not; a
     folder that cannot be looked at holds no `.git`, so more of the way is judged. A file named `.git`, in any case,
     asks, and the path a write is held up on (`blockedPath`) is judged as a write *(builder's calls)*.
2. **Codex.** A Codex tab's thread started with the folders and network, and taken up again on a change.
3. **A checkout's Permissions section.** It needs note 106's links row and Settings page. When 106's stage 2 is not
   in yet, this stage builds the links row and the page, with the Permissions section only; search by meaning's
   section comes with 106's stage 2 *(builder's call)*.

**/tmp's folders**, beside the stages: built 2026-11-29, after stage 1, and released in 1.1.21 ([/tmp's
folders](#tmp)).

**Dot folders**, beside the stages: built 2026-12-01, for 1.1.25 *(Sean: "do not exclude dot folders")*. A
workspace's folders and /tmp's are covered whatever their names, a repository's dot folders included, and a file
tool's write there follows "Edit and create files"; Claude Code's safety check on a file tool's write is answered by
the switches ([Which folders a workspace covers](#cover)). The page says so, with home's own dot folders and
`~/Library` named on the tab of a workspace that is home or holds it. After three reviews the same day, home's own is
found through links and in any case, Claude Code's folder with it, where the tab's environment puts it, and only
Claude Code's two texts that name the file are the switches', for a file its lists explain. What the stage 1 entries
above say of dot folders, and call 46, are as they were until then.

<a id="open"></a>

## Still open

| What | Why it is open |
| --- | --- |
| Codex and /tmp | Whether a Codex tab gets /tmp's folders among the folders it may write is stage 2's to settle. |
| Codex's MCP tools | Whether Codex can be told, per server or per tool, to run MCP tools without approval is not known. If it can, its column gets the same two rows, reading on and changing off. Until then, both cells show `—` and Codex does what its own settings say. |
| A shell command's folder | A command is decided by the tab's working folder, not by what it touches: `rm -rf /git/other` in a tab working in `/git/widgets` follows `/git/widgets`. Reading the paths out of a command is not attempted. |
| `.git` in Codex's extra folders | Codex's sandbox may keep a writable folder's `.git` read-only. If it does, a Codex tab cannot commit in a covered folder other than its own, whatever "write in this folder" says, and the cell says so. The builder checks it first. |
| Many checkouts for Codex | Every covered folder with writing on is one more writable folder at Codex's start. With hundreds of folders, whether Codex's start is slowed is not known. |
| Deciding waits on the file system | Each question makes the path and every listed workspace real with calls that wait (`realpathSync`, `lstatSync`, `statSync`), and reads home's entries and where its links lead, once (`readdirSync`, `readlinkSync`), on the extension host. A listed workspace, or home, on a network mount that hangs would hold the extension host, and every tab with it. Not seen. Calls that do not wait would free the extension host, but the question would still wait on the mount. |
| Links deeper in home's own | A link inside one of home's dot folders to a file or folder of plain names in a workspace (`~/.config/tool` to `/git/dotfiles/tool`, dotbot's file links, stow's `--dotfiles` names) leaves it covered by its own path, as before 1.1.25, and a search of a folder holding it reaches it. Finding such links means walking home's dot folders, which can be large (`~/.cache`, `~/.npm`); not done. One whose names repeat home's (`dotfiles/nvim/.config/nvim`) is found. |
| Home's own by other ways | A hard link to a file of home's own shows in no path, and when home cannot be listed its links are not found: either is covered by its own path. A `CLAUDE_CONFIG_DIR` that is not absolute is taken from the tab's folder; once Claude Code has moved into a worktree it names a folder from there, covered as any other. Not looked for. |

<a id="calls"></a>

## The builder's calls

Every *(builder's call)* above, gathered, for Sean to check:

1. Files directly in a workspace folder are not covered. (Until 1.1.25 dot names inside a covered folder were
   covered but for a file tool's write in a repository's dot folders, Sean's then, and call 46; now every dot folder
   is, Sean's.)
2. The deepest workspace holding a path decides; a checkout's own values beat its workspace's.
3. A checkout outside every workspace starts at "asks".
4. Paths are compared made real, links followed; a file not there yet by its nearest folder; a link that does not
   resolve is not covered (call 35).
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
24. An MCP tool reads when its first word after the server's part is get, list, search, read, find, fetch, view or
    show, and no later word changes something (call 41).
25. A failed answer from the Repos part keeps the one before, but one that finds no command is an answer of none
    (call 37); the first ask of the Agents part finds no command, a later one fills the list.
26. With the defaults **All** shows as neither; a click on it then turns every row on.
27. A named path is covered when it is a covered folder or inside one; a search with no path goes by the tab's
    folder (call 45), so `Grep ~` asks; a search over a folder that is or holds a listed workspace asks (call 39).
28. The note for a yes names a web fetch by its address and a web search by its words.
29. A question for the user is never answered by a switch, and the page sees only its note.
30. The shield is always shown on a workspace line that is not Missing, after New Folder, and follows the Agents
    part's switch without a reload.
31. When the Agents part does not answer, the tab says so, with **Retry**.
32. A workspace's tab is named for it and headed `Permissions — /git`; it comes back after a reload only for a
    workspace still listed.
33. No switch answers an ask Claude Code routes to a person (an ask rule, a hook, a safety check, a sandbox override,
    the classifier, one that needs the user or opens on No), nor one whose reason is not known to be answerable. From
    1.1.25, Claude Code's check of which file a tool writes is the switches' (Sean's, call 51).
34. The path Claude Code says a call is held up on is covered too, as a named path, with the call's switches on.
35. A link that does not resolve, or a folder on the way that is one, is not covered; only a path not there at all is
    placed by its nearest folder.
36. Delete, commit and push are found anywhere in a command's words: quotes and backslashes dropped, split on blanks,
    the shell's punctuation, `=` and `!`; asking too often is the accepted direction.
37. With the Repos part switched off, its command not found, the list is none, as an answer; another failure keeps
    the last one.
38. In Plan as Claude Code reports it, nothing is answered by a switch, whatever the tab's own mode says.
39. A search over a folder that is or holds another listed workspace asks; a `Glob` pattern from `/` or `~/` is judged
    by its fixed part, and by its `path` too; a pattern with a `..` segment asks; `..odd` is a name.
40. Home's own dot folders and `Library`, in any case, are never covered, whichever workspace holds home (and call
    44).
41. An MCP tool's name reads only when no later word of it changes something; `query` and `download` are not reading
    words.
42. The path judged is the tool's own field, trimmed, `~` from home, as Claude Code reads it; a file tool naming no
    file of its own asks.
43. `TaskStop` is a shell command; `Monitor`'s command is sorted as `Bash`'s is, and a `Monitor` opening a socket
    asks.
44. A search of home, or of a folder holding it, asks, whichever workspace holds home.
45. A search naming no folder is judged as a search of the tab's folder: from `/git` or `~` themselves, it asks.
46. Until 1.1.25, when Sean had dot folders covered: for a file tool's write in a repository's dot folders (Sean's), a
    dot folder at any depth counted; the repository was the nearest folder on the file's way holding `.git`, else the
    workspace; its own folder counted and the folders holding it (`.worktrees/x`) did not; a folder that could not be
    looked at held no `.git`; a file named `.git`, in any case, asked; the path a write was held up on was judged as a
    write; shell commands followed their own switch.
47. /tmp's switch is a setting, `agents.permissions.tmp`, on by default, read at each question.
48. The Repos part listing /tmp itself: that workspace's own switches decide, every row of them.
49. /tmp's folders are covered with or without the Repos part.
50. Only /tmp, not a Mac's per-user temp folder.
51. A safety check is the switches' for the four file tools only (`Write`, `Edit`, `MultiEdit`, `NotebookEdit`), in
    Claude Code's two texts that name the file, read whole, for a file its lists explain however it runs (as named and
    made plain, names compared as Claude Code compares them), judged as any question about that file; its mods' and
    plugins' code, one with a link on the way (a `blockedPath`, a sentence after its own) or any other text, one that
    needs the user, opens on No or rides on an ask rule still goes to a person. A command's, or another tool's, still
    goes to a person: a host is told only the check's words, and a command's checks are of many kinds (a removal, a
    `&`, a write to Claude Code's settings).
52. Home's own dot folders and `Library` stay never covered after "do not exclude dot folders" (call 40).
53. /tmp's dot folders are covered as its other folders, as a workspace's are.
54. The tab of a workspace that is home, or holds it, names home's own dot folders and `~/Library` as never covered;
    the Repos part tells the page which, comparing the paths as listed and where they land, in any case.
55. Home's own is found by home's path or where it leads; whatever a link among home's own leads to, a link to nothing
    yet and a listed workspace too (a link without a dot, and not `Library`, is not home's own), and a search reaching
    it; a file reached by the same names through a link deeper in; in any case (`ſ` as `s`, `ẞ` as `ß` too), composed
    or not. A link deeper in to plain names, a hard link, and where links lead when home cannot be listed are not
    looked for (Still open).
56. Claude Code's folder, where the tab's `CLAUDE_CONFIG_DIR` puts it (from the tab's folder when not absolute, an
    empty one too; the extension's own environment when the tab says nothing), is never covered, as `~/.claude`.
57. Home's entries, and where its links lead, are read once per question.
