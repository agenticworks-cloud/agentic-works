# 710 — What agent tabs may do without asking, per folder

A design, 2026-11-29, on the branch of note [520](520-repo-tab.panel.md). Sean approved it the same day ("let's start
the work"); stage 1 was built the same day, on the branch `feat/permissions-stage-1`, in PR
[#4](https://github.com/agenticworks-cloud/awp/pull/4), and released in 1.1.21; stage 2 (Codex) is not started; stage
3 is replaced by [Per copy, central, and this tab](#split), built 2026-12-05; a copy's switches move into its repo's
tab with [In the repo's tab](#repotab), built 2026-12-06; a card says why Claude Code's safety check asked with
[A safety check's card](#safety), built 2026-12-10; all three were released in 1.1.38. Agentic Works' own Claude tabs
(its Codex tabs too, with stage 2) stop asking
before they edit, run commands, commit or push in the folders Sean keeps his repositories in. Switches decide it:
five per folder, for each workspace of the Repos sidebar and overridable for each local copy from the GitHub side,
and five central ones, for every tab; all start on, in a fresh install and in an updated one. Agentic Works' own
copies of a Teams chat, an email thread, a Jira ticket, a Confluence page, a PR or a commit, which its parts write
under home for a tab to read, are read as Jira, Confluence and Teams are.

| | |
| --- | --- |
| [Asked](#asked) | Sean's words, and what he has agreed to since |
| [What it is for](#why) | |
| [Goals, and what it is not](#goals) | |
| [What it stands on](#today) | The code as it is today |
| [Which folders a workspace covers](#cover) | |
| [/tmp's folders](#tmp) | Reading and editing there too |
| [Agentic Works' copies](#copies) | Reading the chats, emails, tickets, pages and PRs its parts write for a tab |
| [The switches](#switches) | The rows, for Claude and for Codex |
| [Where they are set](#ui) | A workspace's tab; a checkout's Settings, since replaced |
| [Per copy, central, and this tab](#split) | 2026-12-05, built: per-copy overrides on the GitHub side, the central switches, a tab's own view |
| [In the repo's tab](#repotab) | 2026-12-06, built: a copy's switches in its repo's tab; one button on the repo row |
| [A safety check's card](#safety) | 2026-12-10, built: the card says why Claude Code's safety check asked; no switch |
| [An ask rule on a part of a command](#ask-rules) | 2026-12-30, built: no switch answers for one in Claude Code's settings |
| [How a tab follows them](#apply) | Claude's callback; Codex's sandbox (stage 2, not started) |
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
- The repo's tab of note 520 was to have Settings with search by meaning *(Sean: "i thought we said we want to have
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
- Told why the Jira and Teams tools of Agentic Works' own MCP servers still asked, that "Send, post or change in
  them" was off, and that "them" meant Jira, Confluence, Teams and the like: "ok, on fresh installation, enable the
  switch. and for now, i'll enable it. and change the wording to Jira, Confluence, Teams, …" *(Sean, 2026-12-03)*.
  His own install he turns on himself. See [The switches](#switches).
- "when i click the ask link from for example a teams chat, the opened ai chat needs access to
  ~/.chirp/chats/[a chat].teams. then, it asks for permission, chat, jira, github, etc with the pattern should all
  allow by default" *(Sean, 2026-12-03)*. To reading them only, as "Read from Jira, Confluence, Teams, …" is, without
  asking in a tab outside every workspace, and never through a link: "yes" *(Sean)*. See [Agentic Works'
  copies](#copies).

<a id="why"></a>

## What it is for

A Claude tab works with the window's folders as its working directories. The Repos sidebar's workspaces (`/git`,
`~/code`, `~`) are not among them, so without the switches every edit in a repository there asks, one card at a time,
and approving one covers that one folder only. The user works in those repositories all day; the cards are noise, and
teach clicking Allow without reading.

<a id="goals"></a>

## Goals, and what it is not

- **Goals.** No card for what the user has said a folder may do. One place per workspace, one per checkout. Codex
  follows the same switches as far as its sandbox can. Everything on until the user turns something off, in a fresh
  install and in one updated from an earlier version alike: [Per copy, central, and this tab](#split) ended call 58,
  which kept sending, posting or changing in Jira, Confluence, Teams and the like asking in an updated install.
- **Not:** Claude Code's own permission settings (`~/.claude/settings.json`, a repository's `.claude/settings.json`),
  which Agentic Works neither reads nor writes for this (since 2026-12-30 a tab asks Claude Code which ask rules hold,
  to leave those to the user: [An ask rule on a part of a command](#ask-rules)); Claude Code's own panel; a `claude` or
  `codex` started in a terminal *(Sean)*. Codex's own `~/.codex/config.toml`. Folders that are not in a workspace and
  not checkouts, but for /tmp's ([/tmp's folders](#tmp)), reading Agentic Works' copies ([Agentic Works'
  copies](#copies)) and, since 1.1.38, the five central switches, which go by no folder ([Per copy, central, and this
  tab](#split)).
- **A failure, even if it works:** one of home's own dot folders (`~/.ssh`, `~/.claude`, `~/.config`) written to
  without a card *(Sean: "not ~/.ssh")*, or read without one by way of Agentic Works' copies; a file tool, or "Run
  shell commands", read off while the tab goes ahead anyway; Plan mode or a read-only Codex tab made able to write by
  a switch. (Delete, commit and push are found in a command's words, and say so: [The switches](#switches).)

<a id="today"></a>

## What it stands on

- **Claude tabs** run Claude Code through the Agent SDK (`parts/agents/src/claudeAgent.js`). Whenever Claude Code
  would ask, it calls the tab's `canUseTool` callback, `_ask`, which shows the card and waits (since 1.1.21, only when
  no switch answers: [How a tab follows them](#apply)). The callback is given the tool's name and input: a file tool
  names its file (`file_path`, `path`, `notebook_path`); `Bash` gives only the command's text. It is also told why
  Claude Code asks (`decisionReasonType`; `matchedAskRule`, `requiresUserInteraction` or `defaultToNo` when a person
  must answer; but not for a rule that caught one part of a command, [below](#ask-rules)) and, for a command that
  reaches outside the working folders, the path it is held up on (`blockedPath`).
  Claude Code does not call it for what it allows by itself (a read inside a working directory) nor for what a deny
  rule in its settings refuses. A Claude tab is started with `additionalDirectories` that are folders of Agentic Works'
  own, holding copies of your repositories' skills and commands, never with a repository ([note
  253](253-skills.from-repos.md#permissions)).
- **Codex tabs** run through the Codex SDK (`codexAgent.js`), which cannot ask: what a command may do is set when
  the thread starts, by `sandboxMode`, `approvalPolicy`, `additionalDirectories` (the folders it may write besides
  its own), `networkAccessEnabled` and `webSearchEnabled`. A tab passes the window's other folders as
  `additionalDirectories` today, with the folder its topic rule is in since 1.1.38, and sets no network option, so
  Codex's own default, off, holds. A setter (`setSandboxMode`, `setModel`) marks the options changed, and the thread is
  taken up again with the new ones at the next turn (`_thread()`); a turn that is running finishes as it began. On a
  machine whose kernel forbids Codex's sandbox, tabs run in Full access once the user has chosen that for the machine
  (`codexUnsandboxedHere()`).
- **A tab's mode**, on its card: Claude's Ask, Edits, Plan, Auto, Bypass; Codex's Read only, Workspace, Full access.
- **The workspaces** are the Repos part's per-machine list (`parts/repos/src/workspaces.js`, `gannet.workspaces` in
  `machine.json`), with `workspaceOf(path, list)`, the deepest listed directory holding a path, compared as
  `path.resolve`d strings. Defaults (`defaultDirectories`): the folders directly in home that hold repositories, and
  home itself when none does or it holds one; `/git` on Linux comes with the platform's list.
- **A tab's working folder** (`workdir()`) is the folder it was started in, else the window's first folder, else
  home: in a window on `~/works`, `~/works`.
- **The repo's tab** of note 520 had its PRs only (stage 1) when this was designed; its links row, **PRs** and
  **Settings**, and the Settings page were to come with 520's stage 2. Since 1.1.38 its links are **PRs · Commits ·
  Permissions · Search** ([In the repo's tab](#repotab); note [241](241-search.across-repos.md)), and there is no
  Settings page.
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

  Reading Agentic Works' own copies among them (`~/.cache/agentic-works`, an older version's `~/.chirp`, `~/.jay`,
  `~/.cache/agentic-works/repo-pages` and `~/.cache/agentic-works/email` too) is the one way in: [Agentic Works'
  copies](#copies).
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
  next question; for Codex, with stage 2, at the tab's next start ([How a tab follows them](#apply)).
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
- **The rows that go by the tab's working folder** (delete, commit and push, when the command names no other; until
  1.1.38 shell, web, the two MCP rows and sub-agents too, central since: [Which switches are whose](#split)) count a tab
  working in a workspace folder itself, `/git` or `~`, as in that workspace: the rule about loose files is about the
  paths a tool names, and a tab in `/git` works across its repositories *(builder's call)*. A tab working in one of
  home's own dot folders, or outside every workspace and checkout, asks for those rows as today; Agentic Works' copies
  go by a central switch since 1.1.38 ([Agentic Works' copies](#copies)).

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
- **Only reading and editing** *(Sean agreed)*: "Read files and search them" and "Edit and create files". A delete, a
  commit or a push there asks, as outside every workspace. Until 1.1.38 every command, the web, MCP tools and
  sub-agents asked too in a tab working in /tmp; the central switches decide those since ([Which switches are
  whose](#split)). A search of all /tmp asks, as a search of a workspace does.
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

<a id="copies"></a>

## Agentic Works' copies

Agentic Works' parts write, under home, what a tab is to read: the Teams part each chat and channel opened, and the
one in front (`~/.cache/agentic-works/copies/teams`, and `current.teams` at the top of `~/.cache/agentic-works`); the
Jira part each ticket and Confluence page, and the ones in front (`copies/jira`, `current.jira`, `current.confluence`);
the Repos part each PR's and commit's page, and the one in front (`copies/repos`, `current-pr.md`, `current-commit.md`,
note [521](521-repo-tab.branch-and-commits.md#chat)); the Email part each email thread opened, and the one in front
(`copies/email`, `current.email`, note [320](320-email.design.md#what-agents-read)). An older version keeps them in
`~/.chirp`, `~/.jay`, `~/.cache/agentic-works/repo-pages` and `~/.cache/agentic-works/email`, and those count too while
it may run. A chat opened by an item's **Ask** link (note [224](224-tab.open-chat.md)) reads its copy first. A copy
hides what the secret check's rules find, and is deleted when the last tab showing its item closes, in any window; the
one in front stays until another of its kind comes to the front (note [721](721-secrets.copies.md)). The lists of what
needs him (note [630](630-needs-you.ready-ahead.md)) and of his chats' names (note
[242](242-search.everywhere.md#chat-names)), beside the ones in front, count as copies too. They are in home's own dot
folders, which no workspace covers, so every read asked ([Asked](#asked)).

- **Reading them is reading from Jira, Confluence, Teams, …** *(builder's call; Sean agreed)*: that switch decides,
  since 1.1.38 the central one, in every tab ([Which switches are whose](#split)); until then the one of the workspace
  holding the tab's working folder. Off, the tab asks.
- *(Until 1.1.38; since then the central switch decides in every tab, wherever it works.)* **A tab no workspace holds
  reads them without asking** *(builder's call; Sean agreed)*: one working outside every workspace, in /tmp's
  folders, or in home's own when home is not listed. The workspace holding a tab's folder is the
  deepest listed one holding it as named, else as a Mac's disk compares names. Unlike the other rows', home's own
  counts, and so do where a link among it leads (a dotfiles repository) and Claude Code's folder, so a tab anywhere in
  a workspace whose switch is off asks; a tab folder that does not resolve asks too *(builder's calls, after review:
  counted as in no workspace, they read without asking with the switch off)*. With the Repos part off there is no
  workspace, so every tab reads them without asking; so does a tab in a workspace whose switch is off, until the Repos
  part's first answer is in, which is asked for as the tab starts *(builder's calls)*.
- **Only reading** *(builder's call; Sean agreed)*: `Read` of one; `Grep` of one, since a search of their folder
  would read what else is there; `Glob` and `LS` naming only their folders, or folders inside them, since a listing
  shows names. A `Glob` pattern with no wildcard searches the folder holding what it names, as Claude Code splits it:
  `~/.cache/agentic-works/` is a search of `~/.cache` for `agentic-works`, and asks (call 64). Editing, deleting and
  shell commands go as for the rest of home's own: the card. So does reading their folders' other files
  (`~/.cache/agentic-works/copies/jira/cache`, a token) *(builder's calls)*.
- **Which files**, by name, each in its own folder *(builder's call)*:
  - at the top of `~/.cache/agentic-works`: `current.teams`, `current.jira`, `current.confluence`, `current.email`,
    `current-pr.md` and `current-commit.md`, and the lists of what needs him, `needs-you.teams` and `needs-you.email`
    (note [630](630-needs-you.ready-ahead.md)) *(a ruling in the build of note [131](131-folders-under-one-name.md))*;
  - in `copies/` there: `teams/chats/*.teams` and `teams/channels/*.teams`; `jira/issues/*.jira` and
    `jira/pages/*.confluence`; `email/threads/*.email` (note [320](320-email.design.md#what-agents-read)); and
    `repos/<owner>/<repo>/pr-<number>.md` and `commit-<sha>.md`;
  - an older version's, while it may run: `~/.chirp/current.teams`, `chats/*.teams` and `channels/*.teams` there;
    `~/.jay/current.jira`, `current.confluence`, `issues/*.jira` and `pages/*.confluence`;
    `~/.cache/agentic-works/repo-pages/current-pr.md`, `current-commit.md` and `<owner>/<repo>/pr-<number>.md` and
    `commit-<sha>.md`; `~/.cache/agentic-works/email/current.email` and `threads/*.email`.

  The folders listed are `~/.cache/agentic-works/copies`, and an older version's
  `~/.chirp`, `~/.jay`, `~/.cache/agentic-works/repo-pages` and `~/.cache/agentic-works/email`, and those inside them;
  a listing of `~/.cache/agentic-works` itself asks.
  The names are fixed in the Agents part, as the parts fix where they write; a new kind of copy is added there.
- **Judged where it lands** *(builder's call; Sean agreed: no reading through links)*: the path is made real, as
  every path here, and must land on one of these, a file, under home made real. A link put among them, or one of
  their folders made a link, reads nothing else. A file with another name too (a hard link) asks, wherever the other
  name is, and so does a folder named as a copy *(builder's calls)*.
- **The path Claude Code says the call is held up on** (`blockedPath`) must be one of them too, or one of their
  folders *(builder's call)*.
- **Plan, and an ask Claude Code routes to a person**, keep the card, as for every switch.
- **A yes** is the line every switch writes:
  `Read ~/.cache/agentic-works/copies/teams/chats/[a chat].teams — allowed (everywhere)`. Until 1.1.38 it named the
  workspace, or `Agentic Works' copy` for a tab no workspace held.
- **Codex** reads anywhere already ([The switches](#switches)). **Nothing is written to Claude Code's settings**:
  a `claude` in a terminal asks as before.

<a id="switches"></a>

## The switches

```
 Permissions                                     Acme AI Gateway      Codex
 All                                                  (on)             (on)
 ───────────────────────────────────────────────────────────────────────────────
 Read files and search them                           (on)            always
 Edit and create files                                (on)     ┐
 Delete files                                         (on)     │  (on) write in
 Run shell commands                                   (on)     │       this folder
 git commit                                           (on)     ┘
 git push                                             (on)     ┐  (on) network
 Fetch from the web                                   (on)     ┘
 Read from Jira, Confluence, Teams, …                 (on)              —
 Send, post or change in Jira, Confluence, Teams, …   (on)              —
 Start sub-agents                                     (on)              —
```

Since 1.1.38 the Claude column's rows are in two places, five per folder and five central ([Which switches are
whose](#split)); the Codex column waits for stage 2.

- **Every switch starts on** *(Sean)*, for every workspace. **Send, post or change in Jira, Confluence, Teams, …**
  started off until 2026-12-03, so a tab asked before it sent, posted or changed anything in Jira, Confluence, Teams
  or another MCP server *(Sean, 2026-11-29, agreeing to the suggestion)*; it starts on in a fresh install now *(Sean,
  2026-12-03: "on fresh installation, enable the switch")*. An install where the Agents part ran an earlier version
  kept it off until it was turned on, so an update let nothing send or post that asked before (call 58, ended by
  [Per copy, central, and this tab](#split): the central switch is on in updated installs too). A checkout
  starts by borrowing every row from its workspace.
- **The Claude column** is headed with the company's gateway name when the company file names a gateway, and
  "Claude" otherwise *(Sean, for his company's works: its gateway's name)*. The switches are for every Claude tab, whichever
  backend it runs on *(builder's call)*.
- **All** turns every switch of its column on or off. When the rows differ it shows as neither *(builder's call)*.
- **A switch looks** like every other in Agentic Works (note [101](101-agentic-works.md), *One switch for every tab*,
  2026-12-20): a small box with a square knob, at the left off and at the right on; neither is a dashed box with the
  knob half way.
- **For Claude, off means the tab asks**, with the card it shows today *(builder's call)*. Nothing is refused that
  would not be refused today.
- **For Codex, off means the sandbox does not allow it** *(stage 2, not started)*, since a Codex tab cannot ask. Its
  two switches stand for rows that cannot be told apart in its sandbox: "write in this folder" for edit, delete, shell
  commands that change files, and commit; "network" for push and the web. Reading is always allowed to Codex. Codex's
  MCP tools and its own sub-agents follow Codex's own settings, and their cells show `—` ([Still open](#open)).
- **What each Claude row answers**, by the tool Claude Code asks about *(builder's call)*. Until 1.1.38 the tab's
  working folder decided every row but the first two:

| Row | Claude Code's tools | Which folder decides |
| --- | --- | --- |
| Read files and search them | `Read`, `Grep`, `Glob`, `LS`, `NotebookRead` | the file or folder named; for a `Glob` pattern from `/` or `~/`, its folder too |
| Edit and create files | `Edit`, `MultiEdit`, `Write`, `NotebookEdit` | the file named |
| Delete files, Run shell commands, git commit, git push | `Bash`, `Monitor` (and `BashOutput`, `KillShell`, `TaskStop`) | the folder the command works in, else the tab's working folder ([Which switches are whose](#split)); none for Run shell commands, which is central |
| Fetch from the web | `WebFetch`, `WebSearch` | none: central |
| Read from Jira, Confluence, Teams, … | an MCP tool (`mcp__<server>__<tool>`) whose name says it reads, but not the codebase search tool, which is allowed already; `Read`, `Grep`, `Glob` and `LS` of Agentic Works' copies ([above](#copies)) | none: central, for the copies too |
| Send, post or change in Jira, Confluence, Teams, … | every other MCP tool | none: central |
| Start sub-agents | `Task` / `Agent` | none: central |

- **A shell command** is sorted by its words, wherever they stand: a `git` word followed later by `push` is a push,
  by `commit` a commit; `rm`, `rmdir` or `unlink` (`git rm` too) a delete; every command is also a shell command.
  Quotes are dropped, so the words of `sh -c '…'` count, and so do a commit message's: `git commit -m "push docs"`
  asks for push too, the accepted direction. A command that is several of these
  (`git add . && git commit -m x && git push`) needs every one of its switches on; any off, and the tab asks. A
  command the sorting cannot read (an `eval`, a script it runs) counts only as a shell command *(builder's calls)*.
- **Delete, commit and push are a convenience, not a guard** *(builder's call)*. They are found in a command's words,
  and a command can delete, commit or push without them (`git clean`, `find -delete`, `sed -i`, a script; until 1.1.38
  `git -C /other push`, which goes by `/other`'s switch since); a command that reaches the web without being a fetch
  (`curl`, `npm install`) counts as a shell command only. With "Run shell commands" on, such a command goes ahead. The
  tab's page says so under those rows: "Found in the command's words. To be asked before every command, turn Run shell
  commands off." A real shell parser is not built.
- **An MCP tool reads** when the tool's name, after its server's, starts with a word that only reads, `get`, `list`,
  `search`, `read`, `find`, `fetch`, `view` or `show`, and no later word of it changes something (`create`,
  `update`, `delete`, `replace`, `send`, `download`, `run` and the like): `get_or_create_user` and
  `find_and_replace` are changes. `query` and `download` do not read only: a query can change a database, and a
  download writes a file *(builder's call on the words)*. Every
  other MCP tool, including one whose name says neither, is a change: sending mail or chat messages, posting,
  creating, updating, transitioning, assigning, deleting, uploading, answering an invite. A new server's tools start
  on the safe side: with Send, post or change off, what others see at once, and what cannot be taken back, keeps its
  card *(Sean agreed to the split, 2026-11-29)*. That switch starts on in a fresh install since 2026-12-03, and in
  every one since 1.1.38, so they go ahead until it is turned off *(Sean)*. Since 2026-12-12 the secret check, where it
  is on (`agents.secretCheck.enabled`, off by default since 1.1.52), asks before such a change when its
  input looks like it holds a secret, or the session has read someone else's text, and no switch answers that card
  ([note 720, Sends](720-secrets.tool-output.md#sends)). The split is `mcpKind` (toolSecrets.js), which both
  use. Since 2026-12-12 it splits a camelCase name at its humps too: `getDiagnostics` reads, `get_createUser` changes.
- **A tool not in the table** asks as today. `AskUserQuestion` is a question for the user, never a permission.

<a id="ui"></a>

## Where they are set

**A workspace's tab.** Each workspace line in the Repos sidebar gets a button for it beside its others *(Sean)*: a
shield, **Permissions**, until 2026-12-13, and since then a gear, **Settings** *(Sean: "the shield icons can change
to configuration or something, right?"; the gear and its name are my call)*. It opens a tab in the main window, where
a file would open and never in a group of chats, as the repo's tab does *(note 520)*. One tab per workspace; the tab
is named for the workspace, `/git` or `~`.

```
 /git

 Permissions
 What Agentic Works' Claude tabs may do in /git's folders without asking first.
 Covers every folder in /git and everything inside them, dot folders included, such as a repository's .git, .vscode
 and .claude.
 [ the switches ]

 Codebase search
 [ its switch ]

 Delete
 Moves /git and everything in it to the Trash, and takes it off the Workspaces list.
 [Delete Recursively…]
```

Since 2026-12-13 the tab is headed with the workspace's name alone, where it said `Permissions — /git`, and its
sections are **Permissions** and **Codebase search**, as they were, then **Delete**, last *(Sean: "can we move the
trash icon function into the permissions panel?"; Delete last is my call)*. Delete is the workspace's own Delete…,
which was the bin on its line: **Delete Recursively…** opens the Delete… box under it, and the check starts on the
click (note [510](510-repos.design.md), *A workspace's tree and Delete…*). In a remote
window, which has no trash, its line says "Deletes /git and everything in it for good, …" *(my call)*. Once the
folder is gone, the workspace leaves the list and its tab closes *(my call)*.

- **Home's tab, or a tab of a folder holding home,** has no Delete: neither can be deleted.
- **With the Agents part off,** the tab holds only Delete, and the gear stays on every line whose tab has it, so
  home's line has none *(my call)*. Switched back on, an open tab is drawn again with its switches.
- **A Missing workspace's line** has only **Remove from List**, as before.

The tab of a workspace that is home, or holds it, adds a sentence *(builder's call)*: "Home's own dot folders, such
as ~/.ssh and ~/.config, and ~/Library are never covered." The Repos part tells the page which, comparing the paths
as listed and where they land, in any case. Until 1.1.25 the page said "Covers every folder in /git whose name does
not start with a dot, and everything inside them. Editing or creating a file in a repository's dot folders, such as
.git, .vscode or .claude, always asks; shell commands follow Run shell commands."

**A checkout's Settings** *(replaced, 2026-12-05, by a copy's tab from the GitHub side: [Per copy, central, and
this tab](#split))*. The repo's tab of note 520 gets, on its Settings page, a third section, **Permissions**,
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
- **A checkout with several copies**: the switches are for the copy the header's chooser shows *(note 520)*.
- **A repo that is not checked out** has no Settings, so no permissions *(note 520)*.
- **A workspace removed from the list** keeps its switches, used again if it is added back *(builder's call)*.

<a id="split"></a>

## Per copy, central, and this tab (2026-12-05)

Designed and built 2026-12-05 on `works2` (no PR: commits on `works2`; the last commit with its plan is `6cde6d0`),
merged locally into main in `c869ce9` (2026-12-05) and included in 1.1.38. It changes where some switches live: five
stay per folder, now overridable per copy from the GitHub side; five move to one central place; and a Claude tab can
show what it may do. It replaces stage 3 (a checkout's Permissions section on note 520's Settings page).

### Asked

- "repos has per-workspce-folder permission configuration, however, we do not have per folder(repo) permission
  override configuration on the github side tree" *(Sean, 2026-12-05)*. He has not needed one yet: "the workspace one
  was sufficient, or as it lacks per-repo permission, i did not attempt to change anything there".
- "some permissions like fatch from the web is not relevant to workspace or repo. as a session would not know what
  workspace or repo the session is bounded" *(Sean)*.
- "the current configuration page per workspace folder, we need a way to override per checked-out repo. Yet, we
  still need the web fetch, etc, in anohter centralized configuration, and, enabled by default" *(Sean)*.
- "git commit or push is still per folder, right? as our folders are local repo checked out? and run shell commands
  seems to belong the central one?" *(Sean)*.
- On where a repo's shield goes: "[a repo], as it has 2 copied, each copy gets an icon to go to the settings. a repo
  with single checkout or no checkout gets the icon on the repo level?" To the answer that a repo with no copy has
  nothing on disk to guard, and that a push made without a copy (`gh api`, a GitHub MCP tool) is already the central
  "Run shell commands" or "Send, post or change": "ok" *(Sean)*.
- The central tab: "permissions tab from agents, but can we also have one from repos sidebar, a link on the title
  bar, maybe?" *(Sean)*.
- What a tab may do: "this tab view is ok for session", and where: "each claude tab, but closest thing to
  /permissions will be something like haing anohter row at the end of the ask mode as a link?" To the suggestion
  below: "sure" *(Sean)*.

Prior art looked at: Claude Code's `/permissions` lists every allow, ask and deny rule with the settings file it
comes from, not what a running session may do; Cursor has one run mode and one allowlist for every session. Neither
sets the web or MCP tools per folder.

### Which switches are whose

| Per folder: a workspace, overridable per copy | Central: one place, for every Claude tab |
| --- | --- |
| Read files and search them | Run shell commands |
| Edit and create files | Fetch from the web |
| Delete files | Read from Jira, Confluence, Teams, … |
| git commit | Send, post or change in Jira, Confluence, Teams, … |
| git push | Start sub-agents |

- **Commit and push stay per folder** *(Sean)*: a workspace's folders are repositories checked out.
- **Run shell commands is central** *(Sean)*: a command can reach anything, wherever it starts.
- **The central five go by no folder**: they decide alike for every Claude tab, wherever it works, in /tmp, outside
  every workspace, in a window on `~/works` (which closes [Still open](#open)'s "A window's folder in no
  workspace") *(follows Sean's "centralized")*. A command is still sorted by its words as [The switches](#switches)
  says: every command needs Run shell commands; a delete, commit or push in it needs that folder switch too.
- **Which folder decides a command's delete, commit and push** *(my call)*: the folder the command works in, not
  the tab's working folder as before, so that a copy's own switch means something. That is the folder named by the
  last `cd` before the word, or by `git -C` for a git word, made real from the tab's folder; with neither, the tab's
  working folder. A command whose words reach several folders needs the switch on in each. Still found in the
  command's words only, a convenience and not a guard, as the page says. Copy paths are matched case-folded, as
  home's own folders are, so a copy's "off" is never skipped on a case-insensitive disk *(builder's call)*.
- **Commands reaching outside** keep today's guard *(my call, after the builder check)*: when Claude Code says a
  command is held up on a path (`blockedPath`), that path must be in a covered folder (a workspace's, a copy's, or
  /tmp's) with the command's per-folder kinds on there, else the tab asks. So `cat ~/.ssh/id_rsa` still asks with
  Run shell commands on; "everywhere" is about which switch decides, not about home's own folders. A search that
  reaches a copy keeps the search guards too: it asks when it would reach a workspace inside the copy, home's own
  folders, or Claude Code's folder, whatever the copy's own read value *(builder's call)*.
- **A command's folder the callback can't see** *(my call, after the builder check)*: Claude Code keeps a shell's
  folder from one command to the next, and `cd $DIR`, `cd -`, `pushd` or `--git-dir` can't be read. When a delete,
  commit or push names no folder it can read, it goes by the tab's working folder, unless a copy inside that folder
  has its own value for that row that differs: then the tab asks. So a copy's own "off" is never skipped by a `cd`
  made earlier. Still a convenience, as the page says. The folder is also unknown, and so judged this way, for a
  `cd` after `||` (it may be skipped), a line break after `||` or `|` (a continuation), subshells, `$(…)`,
  backticks, `eval`, `bash -c`, `env -C`, `xargs` and here-docs *(builder's call)*. A line break after `&&` changes
  nothing: the command after it runs where the `cd` went.
- **Agentic Works' copies** (`~/.cache/agentic-works`, and an older version's `~/.chirp`, `~/.jay`, repo pages) are
  read by the central "Read from Jira, Confluence, Teams, …", in every tab; no workspace decides it any more
  *(follows from the split; my call)*.
- **/tmp's folders** are unchanged: reading and editing there, by `agents.permissions.tmp`.

### Where they are set

<a id="copytab"></a>

**A copy's tab** *(replaced, 2026-12-06, by its repo's tab: [In the repo's tab](#repotab); the copy rows keep their
shields, and a repo row's shield is now part of its panel button)*. On the GitHub side, each local copy gets a
shield, **Permissions** *(Sean)*:

```
 ▾ acme/server   2 copies                    (no shield on the repo row)
     ▸ /git/server            main    [🛡]   ← this copy's Permissions
     ▸ /git/server-review     fix-x   [🛡]   ← its own, separately
 ▸ acme/widgets   main               [🛡]   (one copy: the shield on the repo row)
 ▸ acme/docs                                (not checked out: no shield)
```

- A repo with several copies has a shield on each copy's row; one with one copy has it on the repo row; one not
  checked out has none *(Sean)*. Shown on hover with the row's other buttons, as on a workspace line *(my call)*.
- The values are the copy's, by its folder made real: two copies of `acme/server` have their own, and a change to
  one leaves the other *(Sean)*. They count by that path alone, read from the Agents part's own store, so a stale or
  failed list from the Repos part never skips a copy's "off" *(my call, after the builder check)*. A copy whose
  folder is gone keeps its values, used again if a folder is made there, as a removed workspace keeps its.
- **Which row** *(my call, after the builder check)*: since note 510's pins, a repo row stands for the copies it was
  drawn with. A row that stands for one copy (it opens into that folder) has the shield; a row that lists copies
  has none, and each copy row under it has one.
- It opens a tab like a workspace's, one per copy, named `Permissions — ~/git/widgets` (the copy's path, with `~`
  like the rest of the UI), headed with its repo as Repos stores it, in lower case (`acme/widgets`) *(my call)*.
  Every place on it prints with `~` too. Its rows are the five per-folder ones; under them a line: "Commands, the
  web, Jira, Confluence, Teams, … and sub-agents are set for every tab in one place: **Permissions**", a link to the
  central tab.

```
 Permissions — /git/widgets
 acme/widgets. What Agentic Works' Claude tabs may do in this copy without asking first.
                                                  Acme AI Gateway
 All                                                  (on)
 Read files and search them                           (on)  from /git
 Edit and create files                                (on)  from /git
 Delete files                                         (on)  from /git
 git commit                                           (on)  from /git
 git push                                             (off) this copy   [Back to /git]
 Commands, the web, Jira, Confluence, Teams, … and sub-agents: Permissions
```

- A row borrowed says `from /git`; a row changed here says `this copy`, with **Back to /git**, which drops the
  copy's own value. **Back to** names the place the row will borrow from after Back: the deepest other copy holding
  this copy, else the workspace; with neither it says just **Back** *(builder's call)*. A change to the
  workspace reaches every copy in it that has not changed that row. A copy can turn on what its workspace has off, and
  off what it has on. *(As stage 3 had them, for a checkout.)*
- **A copy outside every workspace** borrows nothing: its rows start "asks", say `no workspace`, and its own values
  can turn them on *(as call 3)*.
- **A copy inside another copy**, or a workspace inside a copy, the deepest decides, as for workspaces *(my call)*.
- **Not in the Workspaces trees**: a clone shown there gets no shield in this round; the GitHub side is where Sean
  asked *(my call)*.

**A workspace's tab** keeps its shield (a gear since 2026-12-13: [Where they are set](#ui)) and its look, with only the
five per-folder rows, and the same line linking the central tab. It cannot set any of the five central switches:
`perch.permissions.set` refuses a central row *(builder's call)*.

**The central tab.** One tab, `Permissions`, opened from the Agents sidebar and from a shield button in the Repos
sidebar's title bar, beside its others *(Sean; the shield in the title bar is my call)*. With the Agents part off
(`config.agenticWorks.agents.enabled`), the Repos button is not there, and its command is hidden from the palette
too, as the copies' shields follow it today *(builder's call)*. It opens where a workspace's tab does, where a file
would open and never in a group of chats (note 520's rule, `pickColumn` in `column.js`, the same bytes in the Repos and
Agents parts), so it splits the window only when every group holds chats; open already, it is shown where it is
*(Sean, 2026-12-06: "when i click permissions, it splits the middle window and opens up. can we not split the
window?"; until then it opened beside the group in front)*. A tab on another window's chat counts as a chat's there
([note 225](225-tab.other-windows.md)).

```
 Permissions
 ── This tab: works2, working in /git/agentic-works · mode: Ask ──────────────────────────────
   Read files and search them                       on     /git
   Edit and create files                            on     /git
   Delete files                                     on     /git
   Run shell commands                               on     everywhere
   git commit                                       on     /git/agentic-works (this copy)
   git push                                         asks   /git/agentic-works (this copy)
   Fetch from the web                               on     everywhere
   Read from Jira, Confluence, Teams, …             on     everywhere
   Send, post or change in Jira, Confluence, Teams, …  on  everywhere
   Start sub-agents                                 on     everywhere
 ── For every tab ──────────────────────────────────────────────────────────────────────────
                                                    Acme AI Gateway
 All                                                    (on)
 Run shell commands                                     (on)
 Fetch from the web                                     (on)
 Read from Jira, Confluence, Teams, …                   (on)
 Send, post or change in Jira, Confluence, Teams, …     (on)
 Start sub-agents                                       (on)
```

- **This tab** shows, for one Claude tab, each of the ten rows: on or asks, and what decides it *(Sean: "this tab view
  is ok for session")*. The per-folder rows are for the tab's working folder, and the section says so: "A file or
  command in another folder follows that folder's." Each place is a link to its tab: the copy's, the workspace's,
  or, for `everywhere`, the central tab's own "For every tab" section below *(my call)*. Places print with `~`. When
  a command's rows are decided by both a copy and a workspace, the yes line says `allowed (this copy)`. A Claude
  tab with no folder has its per-folder rows asking (`none`) *(builder's calls)*.
- **A copy's place** is matched to the copies the Repos part lists (`gannet.copies`) where they land, case-folded:
  the link opens the copy's tab by the Repos part's own path for it (since 2026-12-06 its repo's tab on Permissions,
  [In the repo's tab](#repotab)), and the place names its repo, `~/git/widgets
  (this copy, acme/widgets)`. A copy the Repos part does not list is plain text, as nothing would open *(final
  review)*.
- **Delete, commit and push agree with a command naming no folder** *(final review)*: when a copy inside the tab's
  folder has that row off, This tab says asks, with "~/git/widgets has it off; a command that names no folder asks.",
  as deciding does (a `cd` made earlier may have gone there).
- **What Claude Code allows by itself** is said where it applies *(my call, after the builder check)*: on the read
  row, "Claude Code reads in this tab's own folder without asking", whatever the switch.
- **Its mode** is named, and where the mode decides instead it says so on the section, in the words of the mode menu:
  Bypass never asks; Plan changes nothing, so no switch answers; Edits edits without asking. Claude Code's own deny
  and ask rules still win, as [How a tab follows them](#apply) says; the section says that in a line *(my call)*.
  While the tab works, a Bypass that waits for its next message isn't named yet, but the mode that runs (2026-12-30).
- **Which tab**: the one whose menu opened it; else the last Claude tab used or brought to front, remembered past a
  Codex tab and past the focused tab closing; else the newest Claude tab. It says "No Claude tab open." when there
  is none. It redraws when the Repos workspace list arrives or changes *(my calls)*.
- **A store that can't be read**: any of the three (workspaces, copies, central) unreadable makes every question
  ask, so every row of every tab, the workspace's, the copy's, the central tab and This tab, shows as asking (off),
  never on, and says so *(builder's call; all three since the final review)*.
- **For every tab**: the five central switches, every one on by default, in a fresh install and in one updated
  from today's *(Sean: "enabled by default")*. That ends call 58 for Send, post or change: keeping it off on an
  updated install was a builder's caution, and Sean had asked for it on ("i thought i asked to turn on Send, post or
  change in Jira, Confluence, Teams, … by default", 2026-12-05). What a workspace has for these five today, an
  "off" included, is not carried to the central switch and no longer read: kept, not deleted, so going back to an
  earlier version finds it *(Sean)*.
- **Another window's switches** have a tab of their own besides, `Permissions, works (desktop)`, one for each window
  whose chats show in this one ([note 225](225-tab.other-windows.md)). **Permissions…** opens it from the mode menu of
  such a chat, and so does the Agents sidebar's button with such a chat in front. It is that window's central tab: that
  window draws it, and a switch clicked in it is that window's. This tab stays the chat that it was opened from; for a
  Codex chat, and once the chat has closed, it says "No Claude tab open." A place opens nothing: a message says in which
  window a folder's switches are changed. The tab closes as the connection to that window ends *(my calls)*.

**The way in from a Claude tab** *(Sean)*: one last row in the tab's permission mode menu, under a line, in the
menu's own style:

```
 PERMISSION MODE
 ✓ Ask        Ask before edits and commands
   Edits      Edit files without asking; ask before commands
   Plan       Explore and plan; change nothing
   Auto       Decide per action, and ask when unsure
   Bypass     Never ask. Only for a sandbox
 ─────────────────────────────────────────────────────
   Permissions…   What this tab may do without asking, and why
```

It opens the central tab with This tab for that Claude tab, and closes the menu; it sets no mode.

**Codex** is stage 2's, as before. Its "network" stands for push and the web together; with push per folder and the
web central, stage 2 settles which decides a Codex tab's network ([Still open](#open)).

### Which part does what

| What | Part |
| --- | --- |
| The shields on the GitHub side's copy rows (until 2026-12-06 on repo rows too); the copy's tab (since then its repo's tab); the shield in the sidebar's title bar; the list of copies with their folders and repos | Repos |
| Keeping a copy's values beside the workspaces'; deciding by the deepest workspace or copy; a command's folder; the central switches and their tab (`parts/agents/src/permissionsTab.js`, with `media/permissionsTab.js`); This tab; the menu row | Agents |

Between the parts *(my calls, after the builder check)*:

- **The Repos part's list** (`gannet.workspaces`, workspaces only) has a second beside it, `gannet.copies`, which
  names the copies Repos knows, each by its folder and repo, so This tab can name a copy and its repo. Deciding does
  not need it: a copy's values count by path.
- **Opening tabs across parts**: the Agents part opens a copy's or workspace's tab through a Repos command, by path;
  the Repos title bar's shield runs the Agents part's command that opens the central tab. A copy's tab is drawn by
  the Repos part as a workspace's is, asking the Agents part for its switches and where each comes from.
- **The Repos part off**: the workspace and copy tabs are not there, and no workspace covers anything. A copy's own
  stored values still count, as copies count by path alone; This tab's per-folder rows with no own value ask, as with
  no workspace today. Its places are plain text, not links.
- **A store that can't be read**: the central and per-folder switches are kept in one store, as now; unreadable, every
  row of every tab asks, as now ([How a tab follows them](#apply)).
- **The commands** *(builder's calls)*: `perch.permissions.getCopy`, `setCopy`, `getCentral`, `setCentral` and `open`
  (Agents); `gannet.copies` and `gannet.openCentralPermissions` (Repos). `open` with a chat's id opens this window's own
  tab, for that chat. With `{ own: true }`, as the Repos part calls it, it is this window's own too, also with a tab on
  another window's chat in front. With neither, and such a tab in front, it opens that window's
  ([note 225](225-tab.other-windows.md)).
- **The store's keys** *(builder's call)*: `perch.permissions` (workspaces and folder rows), `perch.permissions.copies`
  (by real path) and `perch.permissions.central`. `perch.permissions.defaults` is no longer read.
- **The yes line** names what decided: `Bash cd /git/widgets && git push — allowed (this copy)`,
  `… — allowed (/git)`, and for a central row `WebFetch https://acme.example — allowed (everywhere)`.

### How it flows

```
 Claude tab (Agents)          Agents: switches                 Repos
   |-- may I? Bash "cd /git/widgets && git push" -->|               |
   |                          |-- Run shell commands: central on    |
   |                          |-- push: folder = /git/widgets       |
   |                          |   deepest holder? (last list) ----->| (asked in the background when stale)
   |                          |   copy /git/widgets: own "off"      |
   |<-- asks: the card, as today                    |               |
   |                          |                                     |
   |-- may I? WebFetch acme.example -->|                            |
   |<-- yes: "WebFetch https://acme.example — allowed (everywhere)" |
   |                          |                                     |
   | [failure that matters: a copy in no workspace, no own value]   |
   |-- may I? Bash "git -C /scratch/tool commit -m x" -->|          |
   |                          |-- commit: /scratch/tool, no workspace, no value
   |<-- asks: the card        |                                     |
```

```
 User         Claude tab menu           Agents: central tab            Repos sidebar
  |-- mode menu › Permissions… -->|                                     |
  |                               |-- open, This tab = works2 -->|      |
  |<-- the menu closes; no mode set |                                    |
  |<---------------- This tab: ten rows, each with its place; For every tab
  |-- click "/git/agentic-works (this copy)" ------------------------->| copy's tab opens
  |-- 🛡 in the Repos title bar -------------------------------------->|-- open central tab (This tab = last used)
  |-- Permissions in the Agents sidebar -->| (This tab = last used)    |
  | [another window's chat in front]                                    |
  |-- its menu › Permissions…, or the sidebar's -->| that window's switches, in a tab of their own
```

### How it is checked

- Deciding: the ten rows split as above; a command's folder by `cd` and `git -C`; a copy's own value over its
  workspace's, and **Back to** dropping it; a copy in no workspace asking; the central five deciding in /tmp and
  outside every workspace; Agentic Works' copies by the central switch.
- Defaults: a fresh install and an updated one both start the central five on; a workspace's old values for them
  ignored.
- The pages: the shields' places on the GitHub side (several copies, one, none); the copy's tab and its `from` and
  `this copy`; the central tab's This tab with its places as links and its mode line; the menu row.
- In VS Code: turn push off for one copy of a repo with two, and push from a tab in each.

<a id="repotab"></a>

## In the repo's tab (2026-12-06)

Designed 2026-12-06 on `feat/repos-row-buttons`, approved by Sean the same day ("approve"), planned, and built the
same day. Built: branch `feat/repos-row-buttons`, merged locally into main in `4b9472e` (2026-12-06) and included in
1.1.38; the plan's last commit: 4248e382 (the plan is deleted). The Repos README says what it does
([Repos README](../../parts/repos/README.md)). A copy's switches move from a tab of their own into its repo's tab (note
[520](520-repo-tab.panel.md)), as a third link after PRs and Commits, and a repo row's shield and panel button become
one button. It replaces [A copy's tab](#copytab) of 2026-12-05. Nothing else of that round changes: the switches, where
their values come from, the workspace's tab, the central tab and This tab stay as they are.

### Asked

- "when there's permission and PRs and commits, can we combine them into one icon? the panel will combine as well"
  *(Sean, 2026-12-06)*, after a long branch had hidden a repo row's hover buttons (note
  [510](510-repos.design.md), "A checkout's branch, from its row").
- To this reading of it: on a repo row the shield and the PRs and Commits button become one button; the repo's tab
  gets a third link, Permissions, after PRs and Commits; for a repo with several copies the tab's copy chooser picks
  whose permissions show, and each copy row's shield opens the tab on that copy's; workspace lines keep their own
  shield and tab. "looks good" *(Sean)*.

### The rows

```
 ▾ acme/server   2 copies                 [▣]   the repo's tab: PRs · Commits · Permissions
     ▸ /git/server            main        [🛡]   ← the repo's tab, on Permissions, this copy chosen
     ▸ /git/server-review     fix-x       [🛡]   ← the same tab, that copy chosen
 ▸ acme/widgets   main ▾                  [▣]   one copy: one button, no shield
 ▸ acme/docs                              [▣]   not checked out: PRs and Commits only
```

Only the buttons this section is about are drawn; the pins, Check Out and the bins stay as they are. *(Since 2026-12-22
the one drawn is the only one on a repo row with a copy here; its pin and Check Out Another Copy are in the tab's
header: note [510](510-repos.design.md), "One button on a checked-out repo's row".)*

- **The repo row's button** *(Sean)*: on a repo with a copy here, while the Agents part's switch
  (`agenticWorks.agents.enabled`) is on, the panel's button is titled **PRs, Commits and Permissions**, or **Commits
  and Permissions** with the PRs part off, and the row has no shield. It keeps the panel's icon *(my call)*. The title
  names what the tab holds, as note 520 has it do, so a row that lists copies has it too, though it never had a
  shield *(my call)*. A repo not checked out, and any repo with the Agents part off, keep **PRs and Commits** (or
  **Commits**).
- **What the button opens**: the repo's tab as before, on PRs, or on Commits with the PRs part off; a tab already
  open is shown as it is *(my call)*. Permissions is one click on, the third link. A row that stands for one copy (a
  repo with one copy here, or one of a repo's copies pinned apart from the others: note 510, "Pins per copy")
  puts the header's chooser on that copy, in a tab already open too; a row that lists copies leaves the chooser where
  it is *(my call)*.
- **A copy's row** keeps its shield, **Permissions**, with its pin and bin *(Sean)*. A click opens the repo's tab, or
  shows it, on Permissions, with the header's chooser on that copy; a tab on a PR's or a commit's page leaves it.
- **Both open the repo's tab with the row's repo, account and copy**, not by a path *(my call)*. A tab open with
  another account reads again with the row's, as note 520 has it ("The account").
- **A workspace's line** keeps its shield (a gear since 2026-12-13: [Where they are set](#ui)) and its own tab, and the
  sidebar's title bar keeps the shield that opens the central tab *(Sean)*.

### The tab

```
 acme/server   [/git/server-review ▾] · fix-x                        ⟳   Open on GitHub ↗
 PRs · Commits · Permissions                       (Permissions in bold: the one shown)
 What Agentic Works' Claude tabs may do in this copy without asking first.
                                                  Acme AI Gateway
 All                                                  (on)
 Read files and search them                           (on)  from /git
 Edit and create files                                (on)  from /git
 Delete files                                         (on)  from /git
 git commit                                           (on)  from /git
 git push                                             (off) this copy   [Back to /git]
 Commands, the web, Jira, Confluence, Teams, … and sub-agents: Permissions
```

- **The links**: **PRs · Commits · Permissions** *(Sean)*, the one shown in bold plain text, the others links, as
  note [521](521-repo-tab.branch-and-commits.md)'s "The links" has them. Permissions is there on a repo with a copy here
  while the Agents part's switch is on, as the button's title says *(my call)*. A switch never set counts as on, so
  the link shows also when the Agents part failed to start, and its page then says so. Since 2026-12-09 (1.1.38) a
  fourth link, **Search**, the chosen copy's codebase search, is there whenever Permissions is, and like it needs no
  account and keeps its copy across a reload (note [241](241-search.across-repos.md)).
- **The branch**, on a line of its own under the row since 2026-12-15, is the one PRs go into and commits are read on
  (note 521, "The tab's branch"); on Permissions it is not drawn *(my call)*.
- **The page** is the copy's as its own tab had it ([A copy's tab](#copytab)): the five per-folder
  rows; `from /git`, or `this copy` with **Back to**; `no workspace` for a copy outside every workspace; places with
  `~`; and the line linking the central tab. Its first line drops the repo's name, which the header has *(my call)*.
  It is drawn by the same page code as a workspace's tab, shared, not copied *(my call)*.
- **The header** is the tab's as before: the repo, the chosen copy's path and branch, and the chooser when the repo
  has several copies. On Permissions the refresh button reads the switches again, and **Open on GitHub ↗** opens the
  repo *(my call)*.
- **The chooser** picks the copy the switches are for *(Sean)*: picking another copy on Permissions draws that
  copy's. It starts on the first copy Repos keeps for the repo, as note 520 has it, unless the row or the path that
  opened the tab named a copy.
- **The copy shown is the copy changed** *(my call)*: a pick, and a switch changed, are for the copy shown when they
  were made, even when the copies change meanwhile, and an answer for a copy no longer chosen, or older than the last
  asked, is not drawn.
- **The Agents part not answering**: the page says "The Agents part did not answer, so the switches cannot be
  shown.", with **Retry**, as the copy's tab did. A change it does not answer says the same, and **Retry** reads the
  switches again, so it shows whether the change was kept *(as the copy's tab)*. After a reload the page first waits
  for the Agents part as a PR's reading waits for the PRs part (note 520, "After the window is reloaded"):
  "reading…", then, after the same short wait, that it did not answer *(builder's call)*.
- **The Agents part switched off** while the tab shows Permissions: the link goes, and the tab shows PRs, or Commits
  *(builder's call)*.
- **The copies change**: the chooser stays on its copy while that copy is still the repo's, else starts again on the
  first, so whose switches show never changes under the user's hand (note 520 had it start again on the first); with
  no copy left, the link goes and the tab shows PRs, or Commits *(builder's calls)*.
- **A copy that is also a listed workspace** opens from its rows as any copy does, and its page shows the
  workspace's switches, read and changed as the workspace's tab does (`perch.permissions.get` and `set`): a path that
  is both is a workspace's, and its shield opened the workspace's tab until now. By its path alone it opens the
  workspace's own tab, as now *(builder's call)*.
- **The chat is told nothing** of Permissions: like the lists, it is not a page with a file (note 521, "What the chat
  is told") *(builder's call)*.

### Opened by a path

The Agents part's links (This tab's places) open by path, through `gannet.openPermissions`, as now. Nothing changes
in the Agents part *(my call)*. The sidebar's buttons do not go this way (The rows, above).

- A listed workspace's path opens the workspace's tab, as now, also when it is a copy too.
- A copy's path opens its repo's tab on Permissions, with the chooser on that copy.
- The tab reads PRs and commits with an account (note 520, "The account"). By a path alone it is the account kept for
  the repo's tab, else the one the sidebar lists the repo under, else the one the copy was checked out with, else
  none: PRs and Commits then say to open the tab again from Repos, as after a reload with no account kept, while
  Permissions, which needs no account, works *(builder's call; changed while building, see Settled while building)*.
- Any other path opens nothing, as now.

### After a reload

- The repo's tab comes back on Permissions too, for the copy it showed. The page keeps the copy's path, taken only
  when it is still one of the repo's copies, else the chooser starts on the first; it is checked to be just that, as
  a PR's number and a commit's hash are *(builder's call; extends note 521's "After a reload")*.
- A copy's own Permissions tab left from before this change does not come back: it closes as VS Code brings it back,
  and the copy's shield opens the repo's tab *(builder's call)*. A workspace's tab comes back as now.
- After VS Code's **Restart Extensions** both tabs come back by themselves, since 2027-01-01: note 520, [After the
  extensions restart](520-repo-tab.panel.md#restarted).

### Which part does what

| What | Part |
| --- | --- |
| The repo row's one button; the copy rows' shields, both opening the repo's tab with the row's copy; the repo's tab with its Permissions link and page; `gannet.openPermissions` sending a copy's path to the repo's tab; the Permissions page code shared by a workspace's tab and the repo's tab | Repos |
| The switches and their store; `perch.permissions.getCopy`, `setCopy`, `get`, `set` and `open`; the central tab and This tab | Agents, unchanged |

### How it flows

```
 User                 Repos sidebar                     Repos: the repo's tab                         Agents
  |-- a copy's shield ->|                                 |                                             |
  |                     |-- open {repo, account, copy} -->|                                             |
  |                     |                                 | on Permissions, the chooser on the copy:    |
  |                     |                                 | [no tab] made; [a tab] shown, off a PR's    |
  |                     |                                 |   or a commit's page, and read again with   |
  |                     |                                 |   the row's account when it is another      |
  |                     |                                 |-- perch.permissions.getCopy(path) --------->|
  |                     |                                 | [a workspace too: perch.permissions.get]    |
  |                     |                                 |<-- five rows, each with its place ----------|
  |<-- the copy's switches -------------------------------|                                             |
  |-- picks another copy in the chooser ----------------->|                                             |
  |                     |                                 |-- getCopy(the other copy's path) ---------->|
  |                     |                                 | a late answer for the first: not drawn      |
  |<-- that copy's switches ------------------------------|                                             |
  |-- git push: off ------------------------------------->|                                             |
  |                     |                                 |-- setCopy {path, row, false} -------------->|
  |<-- push (off), this copy, [Back to /git] -------------|                                             |
  | [the Agents part not answering; after a reload, once the wait is over]                              |
  |                     |                                 |-- getCopy(path) --------------------------->|
  |                     |                                 |<-- throws, or no view ----------------------|
  |<-- "The Agents part did not answer." [Retry] ---------|                                             |
```

```
 User                 Agents                              Repos: gannet.openPermissions               the repo's tab
  |-- a copy's place -->|                                   |                                           |
  | (This tab)          |                                   |                                           |
  |                     |-- gannet.openPermissions {path} ->|                                           |
  |                     |                                   | [a listed workspace] its own tab, as now  |
  |                     |                                   | [a copy] its repo's tab, on Permissions;  |
  |                     |                                   |   the account: the one kept for its tab,  |
  |                     |                                   |   else the copy's own, else none          |
  |                     |                                   |-- open {repo, account, copy} ------------>|
  |                     |<-- perch.permissions.getCopy(path) -------------------------------------------|
  |                     |-- five rows, each with its place -------------------------------------------->|
  |<-- the copy's switches -----------------------------------------------------------------------------|
  | [no account] PRs and Commits say to open the tab again from Repos; Permissions works                |
  |                     |                                   | [neither] nothing opens, as now           |
```

### How it is checked

- The rows: a repo with one copy (one button titled PRs, Commits and Permissions; no shield), with several (that
  title; a shield on each copy row), with none (PRs and Commits); the PRs part off (Commits and Permissions); the
  Agents part off (PRs and Commits; no shields); a repo whose copies are pinned apart (each row's button puts the
  chooser on its own copy, in a tab already open too).
- The tab: the link only with a copy here and the Agents part's switch on; the chooser on Permissions; no branch
  there; refresh; the Agents part not running, a change it does not answer, and after a reload before it has
  started; switched off; the copies changing; a copy that is a workspace; a late answer for a copy no longer chosen.
- By path: a workspace's, a copy's (with its row's account, with the one kept, with one found, with none), an
  unknown one.
- After a reload: back on Permissions with its copy, and with a copy no longer the repo's; a copy's old tab closing
  when it comes back; a workspace's tab back.
- In VS Code: on a repo with two copies, turn push off for one in the repo's tab, pick the other in the chooser and
  see push on there; open a copy's place from This tab.

### The calls in this round

For Sean to check, each marked above:

1. The one button keeps the panel's icon, and a row that lists copies has the same title.
2. It opens the tab as before, not on Permissions.
3. Permissions shows only on a repo with a copy here and the Agents part's switch on; no branch is drawn on it.
4. The page is the copy's tab's, its first line without the repo's name, drawn by code shared with a workspace's tab.
5. Opened by a path alone, the tab reads with the account kept for it, else the one the sidebar lists the repo under,
   else the copy's own, else none *(changed while building)*.
6. A copy's old Permissions tab closes when it comes back after the update: at the first reload for a tab in view, else
   when it is clicked, as VS Code brings a webview tab back only when it is shown.
7. A copy that is also a listed workspace opens from its rows as any copy and shows the workspace's switches; by its
   path alone it opens the workspace's tab.
8. The Agents part switched off, or no copy left, sends the tab to PRs or Commits.
9. A row that stands for one copy, as a copy pinned apart, puts the chooser on it, in a tab already open too.
10. The sidebar's buttons open the repo's tab with the row's repo, account and copy; only the Agents part's links go
    by path.
11. After a reload, Permissions waits for the Agents part as a PR's reading waits for the PRs part.
12. A pick and a change are for the copy shown when made; an answer for a copy no longer chosen is not drawn.
13. When the copies change, the chooser stays on its copy while that copy is still the repo's.

### Settled while planning (2026-12-06)

My calls, made writing the plan, for Sean to check with those above:

- **The button's title follows the row's own copies**, as the shield did: a repo row drawn with a copy, one or several
  under it, names Permissions; a row drawn with none says **PRs and Commits**, even when the repo's copies are pinned
  to another row, though its tab offers Permissions all the same.
- **By path**: the chooser's options, a pick and each change name the copy by its path. The tab takes a path only when
  it is one of the repo's copies, and does nothing with any other; a copy named when the tab is opened that is not one
  of them leaves the chooser where it would have been.
- **A pick on Permissions shows "reading…" at once**, under the copy picked, so the switches on screen are always
  those of the copy the header names.
- **Permissions is read again by the minute** while the tab is in view, as a list is (note 520), besides ⟳ and
  **Retry**.
- **A copy that is also a listed workspace** shows the workspace's page in the tab: its lines on what the workspace
  covers, and no **Back**, as in the workspace's own tab.
- **In the repo's tab the page has no title of its own**: the header names the repo and the copy. A copy's page saying
  that the Agents part did not answer starts with the copy's line; the copy's tab had the workspace's there.
- **By a path alone**, the account after the one kept for the repo's tab is the one the copy was checked out with,
  which Repos keeps with each copy. It stands in for "one the sidebar lists the repo under", which a path does not
  give (Opened by a path) *(changed while building: see Settled while building)*.
- **An account changed by a row's click** settles the tab's branch again, with that account, at the next PRs or
  Commits reading.
- **Only Permissions keeps its copy across a reload**; PRs and Commits start on the first copy, as before (note 520).
- **What opens the tab**: a PR named together with a view, or a view other than Permissions, opens nothing; without an
  account, only Permissions opens.
- **When the tab looks again**: at the copies whenever Repos' tree changes (a checkout, a delete, ⟳), and at the
  Agents part's switch as soon as it changes. A tab back after a reload with that switch off opens on PRs, or Commits,
  with the reload's wait.

### Settled while building (2026-12-06)

My calls, made building it, for Sean to check with those above:

- **A change is for the copy whose page was clicked**: a switch or **Back** goes to that copy even after another is
  picked, and its answer is drawn only while that copy's switches are on screen. It never stands in for the reading
  of the copy shown since.
- **A reading of a copy whose folder went** while the Agents part was answering is not drawn: the tab reads the copy
  chosen by then, at once.
- **The central tab's link** does nothing on a page drawn before Permissions went from the tab (the Agents part
  switched off, or no copy left), as a click on Permissions from such a page does nothing.
- **A workspace's tab whose workspace leaves the list** while it is open asks the Agents part nothing more: its
  switches, **Retry** and its central link do nothing until it is closed, and after a reload it does not come back.
  Asking would have gone to a copy's commands, which keep a value for any folder, one no shield would show.
- **The row's buttons**: a repo row's are its pin, the one button and **Check Out**, in that order; a copy row's are
  its pin, its shield and its bin, in one group.
- **The account of a tab opened by a path alone**: after the one kept for the repo's tab it is the one the sidebar
  lists the repo under, as a row's click would give, else the copy's own, else none. The planning call had the copy's
  own, on the belief that a path could not give the sidebar's; it can, as the sidebar answers for a repo's name. The
  tab is then titled as GitHub spells the repo, not as Repos stores it in lower case.

<a id="safety"></a>

## A safety check's card (2026-12-10)

Built on `works3` the same day, merged locally into main in `077f73c` and included in 1.1.38. When Claude Code's own
safety check asks, the card now says why, in Claude Code's words, as it has said why a hook asked since note
[720](720-secrets.tool-output.md). No switch answers a safety check, and none is to, but for the one about the file a
tool writes ([Which folders a workspace covers](#cover)).

### Asked

- "why did it ask for permission?" *(Sean, 2026-12-10)*, of a card in a tab working in `~/works`: a sub-agent's
  command that wrote a test into a file with a here-document (`cat > /tmp/… <<'EOF' … EOF`), put it into
  `parts/agents/test/page.test.js` with `sed` and ran that file. The card showed the command's start, and no reason.
- Told it was Claude Code's safety check, which no allow rule and no switch answers: "yes, but, should that be anohter
  configurable switch or not?" *(Sean)*. Told no, for the reasons below, and offered the reason on the card, and a
  line in `~/works/CLAUDE.md` so that agents write a file's content with Write or Edit: "yes" *(Sean)*.

### What asked, and why

- Claude Code 2.1.332, the program the tabs ran (the Claude Code extension's), asked with `decisionReasonType:
  "safetyCheck"`, no suggestions and `suppressAlwaysAllowRule`, saying: *"Claude Code can't be sure it read this
  command the way the shell will, so it can't rule out a dangerous removal. Read the command, and don't go ahead if
  you can't tell what it does."* Found by replaying the command through that program offline, against a stand-in for
  the API, with a callback that recorded the ask and refused it, so that nothing ran.
- What set it off is `$$(`, the page tests' `pf.$$('.pane')`, inside the here-document, where the shell reads it as
  plain text, its delimiter being quoted: `a $$(b)` alone asks; `$$` alone, `$(b)` alone, and the whole command with
  its `$` signs taken out do not. Its ⑂ and ⧉, and an apostrophe, made no difference.
- Sean's own settings allow every command (`Bash(*)`, the first of his allow rules), so Claude Code otherwise asks
  about no command; a safety check asks all the same. The switches leave it to a person ([How a tab follows
  them](#apply)), so it showed as a card.

### Why no switch

The builder's reasons, which Sean's "yes" took:
- A switch answers what it can judge: the switches answer Claude Code's question about the file a tool writes because
  they look at that file. Here the question is how the shell will read a command, and this part's own reading of one
  (`shellTokens`) is cruder than Claude Code's and gives up at a here-document: its yes would be blind.
- Where every command is allowed, as with `Bash(*)`, a safety check is what stands between an agent and a dangerous
  removal. A switch for it would let one through without asking: Bypass, in effect, which the mode list gives "only
  for a sandbox".
- The tabs read what other people wrote (emails, chats, tickets, pages). A command made to read one way and run
  another is what an instruction slipped into one of them would use.
- It is rare, and quick to answer once the card says why.

### What changed

- The card shows Claude Code's reason above the command when its safety check asks, alone or nested in a compound
  command, whose reason has text only then, as it shows a hook's (`SAYS_WHY` in `claudeAgent.js`). A reason the
  switches may answer (`mode`, `workingDir`, `other`, …) is not shown: it is not the person's to judge *(builder's
  call)*.
- `~/works/CLAUDE.md`, Sean's own file outside the repository, says to write a file's content with Write or Edit, not
  with a shell here-document: Edit's text is never read as a command.

<a id="ask-rules"></a>

## An ask rule on a part of a command (2026-12-30)

Built on `compound-asks`, from local main at `3c69ec25c`, merged locally into main in `ca10165f` and included
in 1.1.63.

The user can say in Claude Code's own settings what it must ask about (`permissions.ask`, with rules such as
`Bash(git push:*)`). What such a rule asks is a person's to answer, and the Permissions tab says so: "Claude Code's own
deny and ask rules still win over every switch." But when the rule caught one part of a longer command, such as
`npm test && git push`, the switches answered yes to it, from 1.1.21 to 1.1.62. Now it shows its card, which names the
rule.

### Asked

- Found while Bypass in a running chat was mended ([note 211](211-agents.architecture.md#bypass-in-a-chat-that-runs)).
  Told that the switches "can say yes on their own to a combined command like `a && git push`, even if you have a rule
  to ask before `git push`", and that the fix could come next: "fix" *(Sean, 2026-12-30)*.

### What happened, and why

- The switches leave an ask to a person by what Claude Code says of it: `matchedAskRule`, or the reason `rule`, when a
  rule is behind it. It says `rule` of `git push` alone, and beside parts that only read (`ls && git push`). Of
  `npm test && git push` it says only that the command has parts (`subcommandResults`), as it does of
  `npm test && npm run build`, and nothing of the rule. So the switches took it for an ask of the kind that they may
  answer.
- Seven versions of Claude Code do so, from 2.1.112 to 2.1.358, the one that the tabs run now. Each was asked thousands
  of commands offline, with a stand-in for the API and a shell that runs nothing, with every command allowed and one
  such rule: some picked by hand, most made at random. What is asked about only with the rule is its doing, so those
  picked by hand were put to it without the rule too, and a thousand of the others. For 12,020 of the 47,807 put to
  2.1.358, a rule was at work and nothing said so. (2.1.112 never says what kind of reason it has for an ask.)
- A value that it can't follow itself hides a rule as well: a variable in braces (`git push origin ${B}`), one set by a
  loop (`for b in dev main; do git push origin $b; done`), one set twice. It asks about such a command because its
  variable "can't be checked before it runs" (`other`), and says nothing of the rule that the value would match. The
  switches answered that too. (With every command allowed in Claude Code's own settings, it doesn't ask about one at
  all, so nothing comes to the tab.)
- Only a rule about the words of a command is hidden so. A rule for every command (`Bash`), for another part of the call
  (`Bash(run_in_background:true)`), or with a variable in it (`Bash(ls $HOME:*)`) is told with a longer command too. A
  rule for files (`Edit(./secret/**)`) isn't applied to what a command reads or writes, whether it has parts or not.
  `Monitor`'s command goes by the rules of `Bash`, and has the same gap.

### What changed

*(All builder's calls.)*

- When the switches would say yes to a command (`Bash`, `Monitor`), the tab first asks Claude Code which ask rules hold
  now, and looks for them in the command (`askRules.js`). When one may have caught a part of it, the card shows, and
  says so: "The ask rule Bash(git push:*) may be about a part of this command, so the Permissions switches leave it to
  you." Nothing else would tell the user why a switch that is on didn't answer.
- **The rules** are Claude Code's own list of them, wherever they were written (`listPermissionRules`), or the settings
  that it runs by, in a version too old for the list (`getSettings`). It answers both while its question is open, mostly
  within 10 ms; the slowest answer, on a busy machine, took 179 ms. They are asked for each time, since a rule put into
  the settings holds in a tab that runs. With no answer within 2 s, the card shows and says that.
- **A rule is found** by its words, as Claude Code itself looks for them in a command that it can't take apart: the
  text between the rule's stars, piece after piece. The first starts and the last ends at a word's edge as a shell has
  them, so that `git` isn't found in `/git/widgets`, nor `sh` in `build.sh`. A blank before another piece is one in the
  command too, so that `Bash(git * main)` isn't about `git diff origin/main`, and one behind a piece is a word's end.
  Between slashes, `**` is any number of folders, none too. In the command, quotes and backslashes don't count, nor a
  program's folder, nor an `.exe` that the program has and the rule hasn't.
- **Variables are filled in** with the values that the command itself gives them: by a setting (`B=main`, `B+=in`,
  `B=(dev main)`), by a loop's words (`for b in dev main`), by a default (`${B:-main}`). With
  `B=main; git add .; git push origin $B` it pushes to `main`. A setting may be for one case, one round of a loop or one
  command alone (`B=main; B=dev ./x; …`), or stand in a function that runs later, and what looks like one may be none
  (`echo "B=dev"`). So a variable may have any value that stands anywhere in the command, beside any of the others'.
  Any stretch of the value will do, from where one word starts to where one ends, as it may be a list: a word ends at a
  blank, at a brace or a comma (`for b in {dev,main}`), at `:` or `=` (`${pair%%:*}`), and at a mark that ends one for a
  shell. It may also be empty (`git push $FLAGS origin main`). `$HOME` may always be the home folder, and `$1` or `$@`
  any stretch of the command itself, which a function or `set --` may be handed. `~` stays as it's written, as it does
  for Claude Code, and a variable that is changed as it's used (`${B%.git}`) counts as it was.
- **All these values are read at once** for a rule: where a variable stands, the look goes on from each of them, over
  again until that leads no further, as a value may have its own variable in it (`B=$B-x`). The look has its limits:
  1,000,000 characters read, as many places noted that it may have come to in the rule, and values that stand in each
  other 100 deep (each `${B}` or `$1` counts as two, `${1}` as three). A command that takes more isn't read: with any
  ask rule for commands, it shows its card.
- **When the turn is stopped**, or the tab's process let go, while the rules are asked for, no switch says yes any
  longer, and no card shows either: nobody waits for the answer.

### What it costs

- Each command that a switch allows waits for Claude Code to say its ask rules, some milliseconds, and is then read for
  them: with ten rules, half of some 136,000 commands that agents had run on one machine within 0.5 ms, all but a
  thousandth within 15 ms, the slowest in 0.1 s.
- A card that the rule doesn't ask for, now and then: 29 times when 60 usual commands were each read under 42 usual
  rules. The rule's words only stand in the command (`git commit -m "say when to git push"`, a here-document, a
  comment); or more follows them than the rule has (`npm run build -- --watch`, for `Bash(npm run build)`); or a star
  reaches into the next command; or a variable has another of its values there, or a part of one
  (`IMAGE=node:20; docker pull $IMAGE`, for `Bash(node:*)`), or two like `"$1" "$2"` may be words that only stand apart
  (`f() { cp "$1" "$2"; }; git status; docker push x`, for `Bash(git push:*)`); or Claude Code doesn't look there
  (`ssh host git push`, `bash -c "git push"`, `find . -exec git push`), which does push, so that this card is no loss.
  Of those 136,000 commands, 0.17% would show a card for `Bash(git push:*)`.
- Not covered, so that a switch still says yes:
  - a rule about a value that the command doesn't say outright: for `Bash(git push origin main:*)`, the branch in
    `git push origin $(git branch --show-current)`. It may come from another command (`$(…)`, `read`, `xargs`) or from
    outside, or be worked out as it's used (`${B%.git}`, `${B:0:4}`, `$((n+1))`, `{dev,main}`). 18% of those 136,000
    commands have such a value somewhere, whatever it's for, 16% one from another command;
  - a rule about a value given or used in a rarer way. Some 80 of those commands have one, whatever it's for:
    - a variable that the shell sets itself (`$0`, `$_`, `$OPTARG`), a loop with no words of its own (`for b; do`),
      `select b in dev main`, `printf -v B main`; one word of a list set by itself (`L[1]=main`); a
      variable by another's name (`${!V}`, `declare -n`), or a map's keys (`${!M[@]}`);
    - a list with a text right before or after it (`for b in v$LIST`), with a `)` in a comment between its words, or
      parted by another sign (`IFS=/`); words behind a `$(…)` with a blank in quotes in it (`O="$(f "a b") --force"`),
      or behind one within another in a list, or in a loop when the outer one has a `;` or a new line in it;
    - an escape (`$'ma\x69n'`), a default with a `}` in it, a value with blanks in quotes that are escaped
      (`bash -c "cd x; L=\"a b\"; …"`);
    - an alias, and what only zsh has (`${=L}`, `$L[2]`);
  - a rule whose words the command parts by something redirected (`touch a; aws s3 >x rm y`): 4 of them have that among
    a command's first three words;
  - a rule about a text that the command takes from a here-document of one line (for `Bash(git commit -m WIP*)`, the
    one line `WIP: x` in `git commit -m "$(cat <<'EOF' …`): none of them does. Claude Code doesn't go by such a rule
    itself when there are several lines;
  - a switch turned off, or Plan picked, in the milliseconds while the rules are asked for;
  - in a Claude Code as old as 2.1.112, a rule for another tool (`Edit`, `WebFetch`, an MCP tool): it says nothing of
    one.

### What else was looked at

- *A card for every command of several parts that Claude Code gives no reason for.* 97% of those 136,000 commands have
  several parts, so the switch for commands would be worth nothing.
- *Going by the answers that Claude Code offers for the card (Always allow …).* 2.1.332 and later seldom offer one when
  a rule is behind the ask, but offer none for a longer command that writes to a file either; 2.1.321 and earlier offer
  them all the same.
- *The rule's words anywhere in the command, in any order.* Three times as many commands hold both `git` and `push` as
  hold `git push`.
- *One value for a variable, its first or its last.* The first misses what a loop goes on to and what is set later on;
  the last misses what was set before an `if`, or before a text that only looks like a setting.
- *One reading of the command for each choice of the values*, with the settings and the uses found in one go, each
  variable with the values set before that place. Built first, and a review found ordinary commands that it missed: it
  passed over what it took for a value or a comment, with the settings in there (`./deploy "--env=$E"; B=main; …`), and
  knew no value that is empty, set further on (a loop's next round, a function), or changed twice. A few variables with
  a few values each came to more readings than it could make.
- *A value whole, and its words one by one, taken apart before the look.* Built next, and a review found that it lost
  the words of a list with a variable in braces in it (`IMAGES="app:${TAG} web:${TAG}"`), and such a default
  (`: "${OUT:=${ROOT}/out}"`).
- *Any stretch of the command for each variable that it gives no value, as for `$1`.* That finds the `main` of
  `echo main | while read b; do git push origin $b; done`. At most some 120 of those 136,000 commands name such a value
  themselves, and they would show 412 more cards under 42 usual rules, with 7 commands that aren't read any more.

### How it was checked

- By `askRules.test.js`, and by holding the tab's own check against what the seven versions answered. Of the 12,020 of
  2.1.358 it finds all but 117: 115 with something redirected or a here-document of one line, as above, and two with a
  quote that never ends, which no shell takes. The other six versions, asked fewer, show the same kinds.
- By what a shell runs. Of 108,000 made-up commands that set, default, add to and loop over variables, in functions and
  between texts in quotes too, a real bash whose programs only print their words ran 65,358 that a rule could name. The
  check misses 2 of those, each with a loop over a list that has a text right before it. Of 20,500 others, made by two
  reviewers with values within values, it ran 80,083 such, and the check misses 426, each in one of the ways above.
- By the tab's own agent with every switch on and nothing allowed in Claude Code's settings, on 2.1.358: 9,000 made-up
  commands with a part that an ask rule names, written in many ways. A shell ran that part of 8,872 of them, and the
  switches said yes to none of those.
- By the same agent on the seven programs in throwaway homes: `touch a && git push` shows its card with the rule in the
  user's settings, and with one put in while the agent runs, and a rule in the repository's settings counts too; without
  a rule, and for a command that none is about, the switches answer. On main as it was, the switches said yes in all
  five places where a rule had caught a part.
- By the same agent on a stand-in for Claude Code that answers late, refuses, ends or never answers as it is asked for
  its rules, and with the turn stopped, the tab's process let go or the window held up meanwhile.
- In a real VS Code window with 2.1.358, a rule for `touch`, and the switches as a fresh install has them:
  `mkdir … && touch …` and `touch … 2>&1 | cat` show the card with the rule's name. On main as it was, both ran unasked.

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
  too, since Claude Code can enter it by itself while the tab says Ask *(builder's calls)*. While a Bypass that was
  picked waits for the tab's next message ([note 211](211-agents.architecture.md#bypass-in-a-chat-that-runs)), the
  mode that runs is the one that counts.
- **An ask Claude Code routes to a person** keeps its card, whatever the switches say: one an ask rule of the user's
  forced, a hook's ask, a safety check, the classifier's hand-off, one that needs the user *(builder's call)*. But
  for Claude Code's two questions that name the file a tool writes, when its lists explain that file: the switches
  answer those ([Which folders a workspace covers](#cover)). A hook's card and a safety check's say why, in their
  own words ([A safety check's card](#safety)). Of a rule that caught one part of a command Claude Code may say
  nothing, so the tab looks for it before a switch says yes, and its card names it ([An ask rule on a part of a
  command](#ask-rules)).
- **Deciding must not hold a question up.** The list of workspaces is the Repos part's last answer, asked again in
  the background when it is older than a few seconds; a question never waits on the Repos part. A store of switches
  that cannot be read counts as nothing covered, so every tab asks, and the tab's page says why *(builder's calls)*.
  A command does wait for Claude Code to say its ask rules, some milliseconds, and 2 s at most.
- **A yes that a switch gave** is one line in the chat, as a card's answer is today, so the user can see what went
  ahead without asking: `Edit /git/widgets/a.js — allowed (/git)` *(builder's call)*.
- The tab is not given the workspaces as extra working directories: the callback is what decides, and an extra
  directory would let Claude Code read there without asking whatever the switch says *(builder's call)*.

**Codex** *(stage 2, not started)*. The switches are read when a tab's thread is started or taken up again, which is
at its first turn and at the next turn after a change.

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
| The gear on a workspace line (a shield until 2026-12-13); the workspace's tab, with its Delete; a copy's Permissions, in its repo's tab; the list of workspaces and of checkouts | Repos |
| Keeping the switches; deciding, for a tool and a path, whether a switch allows it; answering Claude's questions; starting Codex with them (stage 2) | Agents |

The parts' READMEs say how it reads for a user: [the Agents README](../../parts/agents/README.md#permissions) and
[the Repos README](../../parts/repos/README.md#workspaces).

**Commands between the parts** *(the names as the builder settled them; the central ones are [above](#split))*:

| Command | Of | Called by | For |
| --- | --- | --- | --- |
| the switches of a folder, each with where its value comes from: `perch.permissions.get`, a copy's `perch.permissions.getCopy` | Agents | Repos | drawing a workspace's tab and a copy's Permissions |
| set a folder's switch, or drop a checkout's own value: `perch.permissions.set`, a copy's `perch.permissions.setCopy` | Agents | Repos | a click |
| the workspaces: `gannet.workspaces`; the copies: `gannet.copies` | Repos | Agents | deciding which folder covers a path; naming a copy in This tab |

- **Where the switches are kept** *(builder's call)*: by the Agents part, per machine as the workspaces are, keyed by
  the folder's path. Only values that differ from the default are kept, so "everything on" is no entry at all. A
  copy's own values (since 1.1.38) are kept whatever they are, since its workspace's may change.
- **With the Repos part off** there is no list of workspaces, so nothing is covered but /tmp's folders and, by its own
  values, a copy: elsewhere every tab asks as it does today, and Codex, with stage 2, gets no extra folders and no
  network. The central five go on deciding (since 1.1.38). **With the Agents part off** there are no tabs, and the
  copies' shields and their Permissions are not drawn; a workspace's gear stays where its tab has Delete ([Where they
  are set](#ui)).
- When the Repos part does not answer, the Agents part takes its last answer, or none before the first. When its
  command is not there, the part switched off while the window runs or not started yet, the answer is none
  *(builder's calls)*.

<a id="flows"></a>

## The flows

**A Claude tab edits a file in a workspace's folder.**

The list of workspaces is the Repos part's last answer, kept by the Agents part and asked again in the
background; a question never waits for it. A copy's own values are kept by the Agents part itself.

```
 Claude Code        Agents part            Agents part         Repos part         the tab
  (process)         (claudeAgent _ask)     (switches)          (host)             (page)
     |                     |                     |                  |                  |
     |                     |                     |-- workspaces? -->|   (background, when stale)
     |                     |                     |<-- /git ---------|                  |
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
 [the path is in a folder in /tmp that no workspace holds] /tmp decides: reading and editing; delete, commit and push
  ask
 [Read, Grep, Glob or LS of Agentic Works' copies only (~/.cache/agentic-works/copies/teams/chats/….teams), where
  they land] the central Read from Jira, Confluence, Teams, … decides, in every tab
 [Bash] sorted by its words; every kind it is needs its switch on: the central Run shell commands; delete, commit and
  push for the folder the command works in, else the tab's working folder
 [Bash or Monitor, and the switches say yes] Claude Code is asked for the user's ask rules: one whose words are in the
  command, or no answer in 2 s, gives the card, which says so; with its turn stopped meanwhile, there is none
 [Claude Code says it is in Plan, or routes the ask to a person] the switches are not asked: the card
 [Claude Code's safety check on the file Write, Edit, MultiEdit or NotebookEdit writes (.git/hooks/pre-commit),
  in one of its two texts, whole, with no link on the way] the switches decide, as for any other file
 [a tool not in the table, or AskUserQuestion] the card, as today
```

**A Codex tab starts, and a switch changes** *(stage 2, not started)*.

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
   shield button and the workspace's tab (Repos). Needs nothing from note 520's later stages, and ends the cards
   Sean asked about. **Built** 2026-11-29 in PR [#4](https://github.com/agenticworks-cloud/awp/pull/4) and released in
   1.1.21, from a plan since deleted; it is readable from the PR's branch, with
   `git fetch origin feat/permissions-stage-1` and then
   `git show 871c6e4:docs/superpowers/plans/2026-11-29-permissions-stage-1.md`. What the plan settled *(builder's
   calls)*:
   - The workspace's tab has the Claude column only, and its first line says "Claude tabs"; the Codex column comes
     with stage 2, so no switch is drawn before it does anything.
   - The Agents part learns the workspaces from the Repos part's command `gannet.workspaces` (the listed ones that
     exist): at its start, when a Claude tab starts its agent, and in the background when its last answer is older
     than 10 s. Until the first answer nothing is covered.
   - The switches are kept in the Agents part's globalState under `perch.permissions`, by workspace path, only where
     they differ from the default (from 2026-12-03 to 1.1.38, the install's own: call 58). A value there that is not
     switches makes every tab ask, and the tab says "The switches could not be read, so every tab asks."; a change
     there writes a new value.
   - The codebase search tool (`mcp__codebase__*`) is left to Claude Code, which allows it already. `BashOutput` and
     `KillShell` are shell commands. An MCP tool's reading words are matched on the part of its name after the
     server's, split on `_` and `-`, the server's own prefix (`jira_`, `confluence_`) skipped, then at a camelCase hump
     (`getDiagnostics` is `get` and `diagnostics`; an acronym ends before the word after it, `getXMLUpdate`'s `xml`
     before `update`) *(build ruling, 2026-12-12, with note 720's Sends: the rule's words, in a name written in
     camelCase; before it, such a name was one word, and a change)*.
   - A failure in deciding counts as no: the card shows.
   - The shield is drawn only while the Agents part's switch (`agenticWorks.agents.enabled`) is on. (Since 2026-12-13
     a gear, which can stay: call 30.)
   - A yes from a switch is the note `<tool> <file or command> — allowed (<workspace>)`, home as `~`, the command
     cut at 60 characters. It does not mark the tab as wanting attention. (Since 1.1.38 it can also say `this copy` or
     `everywhere`: [Per copy, central, and this tab](#split).)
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
     is neither turns every row on. (Since 2026-12-03 those are the defaults of an install where the Agents part ran
     an earlier version only; a fresh one's are all on, and All shows on. Since 1.1.38 every install's are.)
   - A path a tool names is covered when it is a covered folder or lies inside one. A search or listing with no path
     goes by the tab's folder, as a search of it (below); one over a folder that is, or holds, a listed workspace asks
     (below). `Grep ~` reaches `~/.ssh`, so it asks.
   - The note for a yes names a web fetch by its address and a web search by its words.
   - A question for the user (`AskUserQuestion`) is never answered by a switch, well-formed or not. The page never
     sees a "yes" event, only its note.
   - The shield is always shown on a workspace line that is not Missing, not only on hover, after New Folder; a
     Missing workspace's line has none. It comes and goes with the Agents part's switch without a reload. (Since
     2026-12-13 a gear: call 30.)
   - When the Agents part does not answer, the tab says "The Agents part did not answer, so the switches cannot be
     shown." with **Retry**.
   - The tab is named for the workspace (`/git`, `~`) and its heading is `Permissions — /git` (`/git` since
     2026-12-13: call 32). A tab opens only for
     a listed workspace, and after a reload it comes back only for a workspace still listed.

   What a review of the whole branch settled, the same day *(builder's calls)*. Most are places where a tab said yes
   and should have asked; where a call had to choose, it chose asking:
   - A switch never answers an ask Claude Code routes to a person: one an ask rule of the user's forced
     (`matchedAskRule`, or the reason `rule`), a hook's ask, a safety check (also one nested in a compound command,
     whose reason then has text), a sandbox override, the classifier's hand-off, one that needs the user
     (`requiresUserInteraction`) or opens on No (`defaultToNo`). The reasons `mode`, `workingDir`, `asyncAgent` and
     `other`, or none, are left to the switches; any other reason asks. (A rule that caught one part of a command isn't
     told so: since 2026-12-30 the tab looks for it, [An ask rule on a part of a command](#ask-rules).)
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
2. **Codex.** A Codex tab's thread started with the folders and network, and taken up again on a change. Not started
   as of 1.1.54: a Codex tab is given none of the switches (`_options` in `codexAgent.js`).
3. **A checkout's Permissions section** *(replaced by [Per copy, central, and this tab](#split), 2026-12-05)*. It
   needs note 520's links row and Settings page. When 520's stage 2 is not in yet, this stage builds the links row and
   the page, with the Permissions section only; search by meaning's section comes with 520's stage 2 *(builder's
   call)*.

**Per copy, central, and this tab**, beside the stages: built 2026-12-05 on `works2` and merged locally into main in
`c869ce9` (2026-12-05) and included in 1.1.38, in place of stage 3 ([Per copy, central, and this tab](#split)).
The Agents README's [Permissions](../../parts/agents/README.md#permissions) and the Repos README's
[Workspaces](../../parts/repos/README.md#workspaces) say how it reads.

**In the repo's tab**, beside the stages: designed and approved, then built, 2026-12-06 on
`feat/repos-row-buttons` and merged locally into main in `4b9472e` (2026-12-06) and included in 1.1.38. A copy's
switches move into its repo's tab, and a repo row's shield into its panel button ([In the repo's tab](#repotab)).
Repos only.

**A workspace's gear**, beside the stages: built 2026-12-13 on `works3`, from local main at `df640d08`; merged locally
into main in `6a0090c1` (2026-12-13) and included in 1.1.42. A workspace line's shield becomes a gear, **Settings**,
and its bin's Delete… moves into the workspace's tab, as its last section ([Where they are set](#ui)). Repos only.

**/tmp's folders**, beside the stages: built 2026-11-29, after stage 1, and released in 1.1.21 ([/tmp's
folders](#tmp)).

**Dot folders**, beside the stages: built 2026-12-01 and released in 1.1.25 *(Sean: "do not exclude dot folders")*. A
workspace's folders and /tmp's are covered whatever their names, a repository's dot folders included, and a file
tool's write there follows "Edit and create files"; Claude Code's safety check on a file tool's write is answered by
the switches ([Which folders a workspace covers](#cover)). The page says so, with home's own dot folders and
`~/Library` named on the tab of a workspace that is home or holds it. After three reviews the same day, home's own is
found through links and in any case, Claude Code's folder with it, where the tab's environment puts it, and only
Claude Code's two texts that name the file are the switches', for a file its lists explain. What the stage 1 entries
above say of dot folders, and call 46, are as they were until then.

**Agentic Works' copies**, beside the stages: built 2026-12-03 *(Sean: "with the pattern should all allow by
default")*, and merged locally into main in c98b1f4 with Send, post or change's fresh-install default. Included in
1.1.34. Reading the Teams, Jira, Confluence, PR and commit copies its parts write under home follows "Read from
Jira, Confluence, Teams, …" of the workspace holding the tab's folder, and asks in no tab that no workspace holds;
only reading, only those names, where they land ([Agentic Works' copies](#copies)). A review the same day found a
tab in a workspace whose switch was off reading them without asking when its folder was one a link among home's own
leads to, or Claude Code's, or in home's own with home listed; and `Glob ~/.jay/` searching all of home. Both ask
now. A `Glob` pattern with no wildcard and a trailing `/` had been judged by the folder it names everywhere, so
`Glob /git/widgets/`, a search of `/git`, asks now too (call 64). Since then: the email threads' copies too, and the
central switch in place of the workspace's (1.1.38); the places under `~/.cache/agentic-works`, and the lists of what
needs him (1.1.47).

**An ask rule on a part of a command**, beside the stages: built 2026-12-30 on `compound-asks` *(Sean: "fix")*. When
the user has a rule in Claude Code's settings to be asked before `git push`, no switch says yes to
`npm test && git push` ([above](#ask-rules)). Agents only.

<a id="open"></a>

## Still open

| What | Why it is open |
| --- | --- |
| Codex and /tmp | Whether a Codex tab gets /tmp's folders among the folders it may write is stage 2's to settle. |
| Codex's MCP tools | Whether Codex can be told, per server or per tool, to run MCP tools without approval is not known. If it can, its column gets the same two rows, starting as Claude's do. Until then, both cells show `—` and Codex does what its own settings say. |
| A shell command's folder | A command's delete, commit and push are decided by the folder it works in (a `cd` or `git -C` in it, since 1.1.38), else the tab's working folder, not by what it touches: `rm -rf /git/other` in a tab working in `/git/widgets` follows `/git/widgets`. Reading the paths out of a command is not attempted. |
| `.git` in Codex's extra folders | Codex's sandbox may keep a writable folder's `.git` read-only. If it does, a Codex tab cannot commit in a covered folder other than its own, whatever "write in this folder" says, and the cell says so. The builder checks it first. |
| Many checkouts for Codex | Every covered folder with writing on is one more writable folder at Codex's start. With hundreds of folders, whether Codex's start is slowed is not known. |
| Deciding waits on the file system | Each question makes the path and every listed workspace real with calls that wait (`realpathSync`, `lstatSync`, `statSync`), and reads home's entries and where its links lead, once (`readdirSync`, `readlinkSync`), on the extension host. A listed workspace, or home, on a network mount that hangs would hold the extension host, and every tab with it. Not seen. Calls that do not wait would free the extension host, but the question would still wait on the mount. |
| Links deeper in home's own | A link inside one of home's dot folders to a file or folder of plain names in a workspace (`~/.config/tool` to `/git/dotfiles/tool`, dotbot's file links, stow's `--dotfiles` names) leaves it covered by its own path, as before 1.1.25, and a search of a folder holding it reaches it. Finding such links means walking home's dot folders, which can be large (`~/.cache`, `~/.npm`); not done. One whose names repeat home's (`dotfiles/nvim/.config/nvim`) is found. |
| Home's own by other ways | A hard link to a file of home's own shows in no path, and when home cannot be listed its links are not found: either is covered by its own path. A `CLAUDE_CONFIG_DIR` that is not absolute is taken from the tab's folder; once Claude Code has moved into a worktree it names a folder from there, covered as any other. Not looked for. |
| Settings in the repo's tab | *(Settled in 1.1.38: search by meaning has a link of its own, **Search**, Permissions keeps its own, and there is no Settings page; note [241](241-search.across-repos.md).)* Note 520's stage 2 (search by meaning) puts Settings in the same row of links. Whether Permissions then stays a link of its own or becomes a section of Settings, as stage 3 first had it, is for then. |
| A window's folder in no workspace | *(Closed in 1.1.38 by [Per copy, central, and this tab](#split): commands, the web, MCP tools and sub-agents go by no folder; a delete, a commit or a push there still asks.)* A tab working in a folder no workspace covers, as a window on `~/works` is where home holds folders of repositories and so is not a workspace itself, asks for every row that goes by the tab's folder, an MCP tool that reads included; only Agentic Works' copies are read there without asking. Offered to Sean as a later change, 2026-12-03, not asked for. |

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
8. *(Changed by [Per copy, central, and this tab](#split), 2026-12-05: delete, commit and push follow the folder the
   command works in, else the tab's; the other rows named here are central.)* Which tools each row answers, and that
   shell, delete, commit, push, web, MCP and sub-agents follow the tab's working folder.
9. Which words make an MCP tool a reading one; any other is a change.
10. How a shell command is sorted; a command of several kinds needs all its switches on; delete, commit and push are
   found in its words only, and the page says so.
11. In Plan, nothing is answered by a switch. A card open when a switch turns on stays.
12. A question never waits on the Repos part; an unreadable store means every tab asks.
13. Codex takes a change at its next turn through a setter; read-only Codex tabs follow the network switch; where
    there is no sandbox the column says so.
14. *(Replaced with stage 3 by [Per copy, central, and this tab](#split).)* Stage 3 builds 520's links row and
    Settings page when 520's stage 2 is not in.
15. **All** shows as neither when its rows differ.
16. A checkout's row says where its value comes from, with **Back to /git**.
17. A removed workspace keeps its switches.
18. A yes from a switch is a line in the chat.
19. Claude tabs get no extra working directories; the callback decides. That holds for every repository; the folders
    that a tab is given since 2026-12-30 are Agentic Works' own, with copies ([note
    253](253-skills.from-repos.md#permissions)).
20. Codex gets each covered folder by itself, not the workspace folder; network on by default.
21. The Agents part keeps the switches, per machine, only where they differ from the default.
22. With the Repos part off, nothing is covered (but /tmp's folders, call 49, and, since 1.1.38, a copy by its own
    values).
23. Switches are kept under the workspace's path as listed; a path reached through a link is compared made real.
24. An MCP tool reads when its first word after the server's part is get, list, search, read, find, fetch, view or
    show, and no later word changes something (call 41).
25. A failed answer from the Repos part keeps the one before, but one that finds no command is an answer of none
    (call 37); the first ask of the Agents part finds no command, a later one fills the list.
26. *(Ended with call 58: every install's are all on since 1.1.38.)* With the defaults of an install where the Agents
    part ran an earlier version **All** shows as neither (a fresh one's are all on, Sean's); a click on it then turns
    every row on.
27. A named path is covered when it is a covered folder or inside one; a search with no path goes by the tab's
    folder (call 45), so `Grep ~` asks; a search over a folder that is or holds a listed workspace asks (call 39).
28. The note for a yes names a web fetch by its address and a web search by its words.
29. A question for the user is never answered by a switch, and the page sees only its note.
30. *(Changed by [Where they are set](#ui), 2026-12-13: a gear, **Settings**, in its place, which stays with the
    Agents part off on a line whose tab has Delete.)* The shield is always shown on a workspace line that is not
    Missing, after New Folder, and follows the Agents part's switch without a reload.
31. When the Agents part does not answer, the tab says so, with **Retry**.
32. *(Changed by [Where they are set](#ui), 2026-12-13: headed `/git`, with Permissions a section under it.)* A
    workspace's tab is named for it and headed `Permissions — /git`; it comes back after a reload only for a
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
    by its fixed part (one with no wildcard: call 64), and by its `path` too; a pattern with a `..` segment asks;
    `..odd` is a name.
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
58. *(Ended for Send, post or change by [Per copy, central, and this tab](#split), 2026-12-05: the central switch is
    on in updated installs too.)* An install where the Agents part ran an earlier version keeps Send, post or change
    in Jira, Confluence, Teams, … off until it is turned on (2026-12-03), read from Sean's "on fresh installation":
    an update does not start sending or posting without asking. The part ran before when it kept a key of its own in
    globalState (`perch.*`, `agents.*`): its first start always records its settings' carry-over
    (`agents.settingsCarriedOver`, since 2026-11-23, before the switches came on 2026-11-29). Agentic Works' own first
    start is no sign: where the Agents part first starts later, no tab ever asked, so it starts as a fresh install
    does. A store that cannot list its keys counts as ran before, and so does a host not told. Settled once, at the
    part's first start with this, under `perch.permissions.defaults`: `{}` when fresh, `{ "mcpChange": false }` when
    it ran before; a value there that cannot be read counts as ran before, and so does none, when settling it failed,
    until a later start settles it. The switches keep only what differs from these. Not handled: a fresh install taken
    back to an older version, the switch turned on and off there, then updated again, has it on.
59. *(Changed by [Per copy, central, and this tab](#split), 2026-12-05: the central switch decides, in every tab.)*
    Reading Agentic Works' copies is "Read from Jira, Confluence, Teams, …" of the workspace holding the tab's working
    folder; a tab that no workspace the Repos part lists holds reads them without asking: one outside every workspace,
    in /tmp's folders unless the Repos part lists /tmp (Sean agreed to both). The holder is the deepest listed
    workspace holding the folder as named, else as a Mac's disk compares names; home's own counts, and so do where a
    link among it leads and Claude Code's folder (after review: counted as in no workspace, a tab there read them
    without asking with the switch off); a tab folder that does not resolve asks. With the Repos part off, every tab
    reads them without asking; so does a tab in a workspace whose switch is off, until the Repos part's first answer
    is in, which is asked for as the tab starts.
60. Only reading (Sean agreed): `Read` of one, `Grep` of one, `Glob` and `LS` naming only their folders or folders
    inside them (a `Glob` pattern's fixed part too); a search of a folder there, a write, a delete, a shell command
    and their folders' other files keep the card.
61. Which copies: fixed names in fixed folders under home (`~/.cache/agentic-works`, with an older version's `~/.chirp`,
    `~/.jay`, `~/.cache/agentic-works/repo-pages` and `~/.cache/agentic-works/email`), kept in the Agents part; a new
    kind of copy is added there.
62. Judged where it lands (Sean agreed: no reading through links): made real, it must be one of them, a file, under
    home made real; a file with another name too (a hard link), and a folder named as a copy, ask; the path a call is
    held up on must be one of them, or one of their folders.
63. *(Changed with call 59: it says `everywhere`.)* The note for a yes names the workspace, or "Agentic Works' copy"
    for a tab no workspace holds.
64. A `Glob` pattern from `/` or `~/` with no wildcard is judged by the folder holding what it names, trailing slashes
    dropped, as Claude Code splits it (its dirname and basename, read in 2.1.332): `~/.cache/agentic-works/` searches
    `~/.cache` for `agentic-works`, and asks; `/git/widgets/` searches `/git`, and asks as a search of a
    workspace. Until 2026-12-03 a trailing `/` made it the folder named, everywhere (after review).
65. A card shows the reason of a hook's ask and of a safety check only; a reason the switches may answer (`mode`,
    `workingDir`, `other`, …) is not shown ([A safety check's card](#safety)). Since 2026-12-30 a card that shows
    though a switch says yes gives the reason too (call 66).
66. Before a switch says yes to a command, the tab asks Claude Code for the user's ask rules, each time, and looks for
    their words in it: one that may have caught a part of it gives the card, which names the rule. No answer within 2 s
    gives the card too, which says that. When the turn is stopped meanwhile there is no yes and no card. A card now and
    then for a rule's words that only stand in a text is accepted ([An ask rule on a part of a command](#ask-rules)).
