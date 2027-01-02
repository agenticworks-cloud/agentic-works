# 520 — A repo's panel, New Chat Here, and the workflow choice

A design, 2026-11-28, on the branch of notes [215](215-agents.changes.md), [511](511-repos.changes.md) and
[105](105-markdown.md). Sean approved it the same day. Stage 1 is built on that branch and included in 1.1.18: the
panel's button, the repo's tab with its PRs, the PR page, and the line click in the PRs panel. Stage 2 is replaced by
[note 241](241-search.across-repos.md) (2026-12-08), built on `works4` and included in 1.1.38; stage 3 is not built as
of 1.1.54; and stage 4 is replaced by [note 251](251-skills.packs.md), built and included in 1.1.38
([Stages](#stages)).

The design: a repo's line in the Repos sidebar gets two buttons. One opens the repo's **panel**, a tab in the main
window with the repo's open PRs, a page for reading one PR, and, for a repo that is checked out, its **Settings**:
search by meaning and the workflow skills. The other, **New Chat Here**, starts a chat that works in that checkout. A
line in the PRs panel at the bottom opens the same PR page. Every Claude tab's workflow pill becomes a switch for that
chat.

What there is as of 1.1.54: the panel's button, but no **New Chat Here**; in the panel also a branch's **Commits**
([note 521](521-repo-tab.branch-and-commits.md)), and in place of **Settings**, **Permissions**
([note 710](710-permissions.per-folder.md#repotab)) and **Search** (note 241); and on a chat's pill, its skill pack
(note 251).

| | |
| --- | --- |
| [Asked](#asked) | Sean's words, and what he has agreed to since |
| [What it is for](#why) | |
| [Goals, and what it is not](#goals) | Goals, what is left out, and what would make it a failure |
| [What it stands on](#today) | The code as it was before this build, and the limits that came with it |
| [The buttons and the panel](#panel) | |
| [After the extensions restart](#restarted) | A repo's tab and a workspace's come back by themselves (2027-01-01) |
| [The PR list](#list) | |
| [The PR page](#pr) | |
| [The PRs panel at the bottom](#bottom) | |
| [Settings: search by meaning](#search) | Replaced by note 241 (2026-12-08), built on `works4`, included in 1.1.38 |
| [Settings: workflow skills](#workflow) | Dropped by note 251 (2026-12-06) |
| [New Chat Here](#chat-here) | Stage 3, not built |
| [A chat that works in another folder](#folder) | Stage 3, not built |
| [Past chats](#past) | Stage 3, not built |
| [The switch on the chat](#switch) | Replaced by note 251 (2026-12-06), included in 1.1.38 |
| [What was tried](#tried) | Throwaway runs against Claude Code, and what they showed |
| [Which part does what](#parts) | The commands between the parts, and what a part switched off takes with it |
| [The flows](#flows) | Three diagrams |
| [The builder's calls](#calls) | Every decision here that is not Sean's, for him to check |
| [Left to the builder](#builder) | |
| [Stages](#stages) | Four, each of which can be planned and merged alone |
| [Still open](#open) | |
| [How it will be checked](#verification) | |

Names in the examples are made up: the repo is `acme/widgets`, checked out at `/git/widgets`.

<a id="asked"></a>

## Asked

- "gannet, on repo line, can we add one more icon, when clicked it will show a panel in the main window. the panel
  will have links on top, to show PRs and settings(if checked out). the settings will contain filesearch by meaning
  configuration and superpowers/trivialpowers/off. The PRs tab, when a PR is clicked, it will show the PR. Then, the
  PRS window in ther terminal window area, when a line is clicked , show the PR, The "changes requested" link will
  still do the old behavior of pushing the comment to its session" *(Sean, 2026-11-28)*
- With a picture of GitHub's own page of a PR: "the PR view like this but simplified. and if the repo is not checked
  out, there won't be tabs as it will be only PR tab" *(Sean)*
- To six mockup pictures (the button, the list, the PR page, Settings, a repo that is not checked out, the bottom
  panel): "looks good" *(Sean)*. Each picture carried lines marked as guesses; his answer is read as agreeing to
  them. They are the lines marked *(Sean, mockup)* below.
- To the point that a choice kept per checkout only reaches chats started in that checkout: "right, it's hard to turn
  on/off with superpowers, any suggestions?" *(Sean)*. The suggestion was a switch on the chat itself.
- "can we do both? new chat here icon on the gannet repo line and switch on chat" *(Sean)*
- Asked where a chat started from a repo's line is found again once its tab is closed: "it will be shown in the
  perch's explorer and agents:sessions list on perch tab" *(Sean)*
- "wait the chat will open in the right window where other normal chats are, right?" *(Sean)*. It will: such a chat
  opens where **+** opens one.

A second mockup, three pictures of the two buttons, the chat they open and the Settings page, was shown after "can we
do both". He went on to the next question without objecting. Its guesses are not counted as agreed: they are listed
under [The builder's calls](#calls).

<a id="why"></a>

## What it is for

- **Reading a PR without leaving the window.** The PRs panel lists only his own open PRs, and a click on a line opens
  the chat that made the PR, not the PR. A repo's other PRs are not shown anywhere. He wants to pick a repo, see what
  is open on it, and read one.
- **One place for what belongs to a checkout.** Search by meaning is switched in a table that opens from a chat tab's
  footer. The workflow plugin is a setting of Claude Code's for the whole machine. Both are choices about one
  checkout, and the repo's line is where he looks for a repo.
- **Turning a workflow on and off is hard today.** Superpowers and Trivialpowers are Claude Code plugins: on or off
  for every chat on the machine, changed by editing Claude Code's settings. He wants a chat with the workflow and a
  chat without it side by side, and to change his mind in the middle of one.
- **A chat in another checkout.** A chat works in the window's first folder. Work in another repo means another
  window, or a chat that reaches across folders. **New Chat Here** starts one that works in the repo he points at.

<a id="goals"></a>

## Goals, and what it is not

**Goals**

1. From a repo's line: one click to its open PRs, one more to read a PR, in the main window.
2. A line in the PRs panel opens that PR's page. Its reason links and `↗` do what they do today.
3. A checkout's two settings in one place, each with its state shown.
4. A chat that works in a chosen checkout, started from its line, and found again where chats are found.
5. The workflow chosen per checkout for new chats, and switchable on any Claude chat, with the chat told plainly.

**Left out, on purpose**

- Writing on GitHub from the PR page: no comment box, no review, no buttons of the page's own. The one thing that
  acts is the PRs panel's own reason link, shown for a PR that panel tracks.
- The diff, and GitHub's Commits, Checks and Files changed tabs. **Open on GitHub ↗** is the way to them.
- Merged and closed PRs in the list; filters, sorting and search in the list.
- Installing or updating a workflow plugin. That stays with Claude Code. *(Since 1.1.38 Agentic Works installs the skill
  packs: [note 251](251-skills.packs.md#install).)*
- A workflow choice for Codex tabs. The plugins are Claude Code's. *(Codex tabs have it since 1.1.38:
  [note 251](251-skills.packs.md#codex).)*
- Buttons on the rows of the Workspaces section. Sean asked for the repo's line. *(A workspace's line has since got one
  of another kind, for its settings: [note 710](710-permissions.per-folder.md#ui).)*
- A search switch of its own for a checkout that is not one of the window's folders: see
  [Settings: search by meaning](#search). *(Every copy has one since 1.1.38: note 241, Switches.)*
- Lines of their own, and so buttons, for a repo's git worktrees. See [Still open](#open).

**What would make it a failure, even if it works**

- Text of a PR, which anyone can write, running script in the page, reaching a command of the extension, or reaching
  a token.
- A token in a page, in a command line, or in a log.
- The workflow choice written into the repo or into Claude Code's own settings file, or changing what `claude` does
  in a terminal.
- A chat that loses or gains its workflow with no line in the chat saying so, or with the agent not told. An agent
  that is not told calls a skill that is no longer there ([What was tried](#tried)).
- What the editor tells the agent showing up as the user's words, or stopping a slash command from running.
- The PR page growing into a second GitHub client.
- A reason link that no longer does what it does today.
- The repo's panel opening among the chats and pushing them around.

<a id="today"></a>

## What it stands on

The code as it was on 2026-11-28, before this build. What later work changed under this design is marked.

The parts are one extension. A part reaches another only through a VS Code command; no part imports another's code.
Each part can be switched off and on while the window is open (`agenticWorks.<part>.enabled`). The parts start side
by side, and no part is told when another starts, stops or fails. A caller finds out in one of two ways today. The
PRs part looks the command up first, in a list of commands that it reads once and keeps (`has()` in
`src/handoff.js`). Perch calls, and falls back when the call gives nothing (opening a Jira page). The design keeps to
commands, and to the second way: [Which part does what](#parts). *(Since 1.1.38 a part can also offer the others a
value by name, and they hear when it comes and goes: `src/services.js`, [note 320](320-email.design.md), Services.)*

**The Repos part (gannet)**, `parts/repos`:

- The sidebar is a webview. A row's hover buttons are drawn in `media/page.js` (`rowHtml`: the pin and Check Out, on
  rows whose kind starts with `repo-`), and a click reaches the host as an `act` message (`src/sidebar.js`). *(Since
  2026-12-22 the row of a repo with a copy here has neither: [The buttons and the panel](#panel).)*
- It knows a repo's checkouts: `checkoutsOf('acme/widgets')` in `src/localRepos.js` gives each copy's path, and the
  account that cloned it when gannet did the cloning. A repo with more than one copy has a child row per copy.
- Its accounts are gh logins and VS Code's own GitHub sign-ins, and it reads GitHub over REST (`src/github.js`).
- A copy is found by the `.git/config` in its folder (`originOf`). A git worktree, whose `.git` is a file, is not
  found: it is no copy and has no line.
- A checkout counts as in the window when it is one of the window's folders or lies inside one (`inWindow` in
  `src/extension.js`). In a window opened on a home folder that holds the repos, every checkout is of the second
  kind.
- Its commands are registered after its first scans of the listed folders, so right after a start they are not
  there yet.

**The PRs part (kestrel)**, `parts/pull-requests`:

- Its accounts are gh logins only (`src/accounts.js`), and it reads GitHub over GraphQL (`src/github.js`). It can
  read his own open PRs (`LIST_QUERY`) and one PR by its URL (`URL_QUERY`, `DETAIL_FIELDS`): what the rules need
  (the checks, the last reviews, whether the branch can be updated), and the description's text, in which it looks
  for the mark of the chat that made the PR. It cannot list a repo's PRs, and it does not read the description as
  GitHub renders it, the list of commits, or the comments.
- What a PR's line says comes from one table of rules, `rowState(pr)` in `src/model.js`: `draft`, `conflicts`,
  `CI failed: …`, `changes requested`, `update branch`, `checks 3/5` or `waiting for GitHub`, `needs human review`,
  `blocked`, `merge`. The panel adds what only it knows (`renderRow` in `src/panel.js`): `update branch: ask agent`
  once an update has failed, `updating…` and `merging…` while one runs, and an error in a line under the PR's.
- A click on a line posts `chat` (`media/panel.js`), and the host's `openChat` (`src/panel.js`) opens the chat that
  made the PR, else the PR on GitHub.
- A reason link posts `action`. A prompt goes into the chat's message box and is never sent. `update branch`
  updates. `merge` asks first in a dialog, checks that the PR is still as the line said, and takes the PR out of the
  panel once it has merged (`src/merge.js`). `needs human review` and `blocked` open the PR on GitHub. *(Since
  2026-12-29 `needs human review`, or `waiting for …` once somebody is asked, opens a line under the PR's row to ask
  for a review on: [note 530](530-prs.design.md), Asking for a review.)*
- Finding and opening the chat that made a PR goes through Perch (`perch.findPrSession`, `perch.openPrSession`).
  *(Since 1.1.31 a PR's chat is opened with `perch.openItemChat`, a new one when none is found:
  [note 224](224-tab.open-chat.md).)*

**The Agents part (Perch)**, `parts/agents`:

- A chat tab can already work in a folder of its own: `Session.dir`, used when the chat that made a PR ran in
  another folder (`perch.openPrSession`). `addSession(kind, { dir })` starts one. There are two **+** buttons: the
  one in a chat tab's title bar asks Claude or Codex in a quick pick (`pickNew()`), and the one in the Perch view
  draws a menu of its own. *(Since 1.1.38 both open a list of the profiles: [note 221](221-tab.new-fork-and-copy.md).)*
  A tab says nowhere which folder it works in.
- The two lists of past chats, the Perch view's Sessions tab (`sendPast`) and **Agents: Sessions…** (`listed`),
  read one folder: `listSessions({ dir: cwd() })`, the window's first. `resumeSession` reopens a chat in the window's
  folder. Claude Code keeps chats per folder, so a chat can only be resumed where it ran.
- Chat tabs open in a group of their own (`column()`), and a group that holds only chats is locked so that files open
  elsewhere (`lockGroup()`).
- A Claude tab's process is started by the tab's next message (`ensureAgent()`, from `send()`) through
  `src/claudeAgent.js`, which already passes a `settings` object for tabs on a gateway or a backend of their own.
- `restart()` ends a tab's process and keeps the chat. It is used when search by meaning changes: at once when the
  chat is idle, at the end of the turn when it is busy, with a line in the chat (`searchChanged()`). It starts no
  process, so from a restart to the next message a tab has none. A message sent while a turn runs is handed to the
  running process and answered before the restart. Work the chat left running in the background, a command or a
  sub-agent, belongs to the process that is ended, and the tab's list of it is emptied.
- What Perch sends for a message is more than the user's text (`send()`). The hand-over after a move between Claude
  and Codex and the records of merged PRs go in front of it; the file that is open goes after it, in an
  `<ide_context>` block. Claude Code runs a slash command only when what is sent starts with it, and Perch reads the
  workflow phase from the same start. Only the block after the text is cut off again when a chat is read back from
  its record (`src/sessionStore.js`).
- The workflow pill shows the phase a chat is in, `Design` or `Build 5/9`, and `no workflow` when it is in none. It
  never names a workflow. Its card does, from Claude Code's command list (`workflowOf` in `src/phase.js`), and with
  no phase running it says how to start one. The phase is also read back from the chat's record. The card opens on
  hover and has nothing to click. *(Since 1.1.38 the pill names the chat's skill pack when no phase runs, and its card
  picks one: [note 251](251-skills.packs.md#card).)*
- Perch keeps **one** command list for all Claude tabs of a window (`view.commands.claude`): the list of whichever
  process answered last. The slash menu uses it too.
- Perch already starts Claude Code without sending it a message, to read its models and commands
  (`loadCatalogs()`).
- Search by meaning is VS Code's per-folder setting `agents.codebaseIndex.enabled`. It is read for each folder of the
  window (`searchFolders()`) and written into that folder's own `.vscode/settings.json` (`searchFolder()`), from the
  table the footer's **index** button opens. Every tab's search tool covers the window's folders that have it on.
  What an index holds comes from `CodeIndex.status(roots)`, which builds nothing. An index is built, and kept up to
  date, by a tab's search tool while it runs; `codeindex/server.py --index` builds one on request, and nothing in
  Perch calls it. *(Replaced in 1.1.38 by [note 241](241-search.across-repos.md), step 3. The setting is one switch for
  the machine, read from the user's settings alone (`searchOn()`). Under it each workspace and each copy has a switch
  of its own, kept in `~/.config/agentic-works/codebase-search.json` and not in `.vscode/settings.json`
  (`src/searchSwitches.js`). One background service for the machine builds every index and keeps it up to date
  (`codeindex/service.py`), and a tab's search covers every copy that is on.)*
- A folder of the window that is not itself a repository, a home folder that holds repos, is one index. It takes
  each repository inside by git's view and by that repository's own `.codebaseignore` (`codeindex/indexer.py`). *(Since
  1.1.38 each repository directly in such a folder has an index of its own, and the folder's holds only the files in no
  repository; the home folder itself has none.)*

**Limits that follow**

- PRs are read with gh logins. A repo that only a VS Code sign-in reaches has no PRs to show until that account is
  signed in with gh.
- The search switch exists only for a folder of the window. A checkout that lies inside one is covered by that
  folder's switch and that folder's index. *(Until 1.1.38: note 241, above.)*
- A git worktree is not a copy, so it has no line, no buttons and no Settings.
- Perch can switch a workflow that is installed. It cannot install one. *(It can since 1.1.38:
  [note 251](251-skills.packs.md#install).)*

<a id="panel"></a>

## The buttons and the panel

On hover, a repo's line shows, in this order: the pin, **New Chat Here** (stage 3, not built), the panel's button,
**Check Out** *(Sean: "one more icon"; "new chat here icon on the gannet repo line"; the order is the builder's call)*.
Since 2026-12-22 a repo with a copy here shows the panel's button alone, and the copy's pin and **Check Out Another
Copy** are in the panel's header, as they hid the row's branch *(Sean: "handle that in the main window tab?")*: note
[510](510-repos.design.md), "One button on a checked-out repo's row".

- The panel's button was to be titled **PRs and Settings** on a repo that is checked out and **PRs** on one that is
  not. With a part switched off the title names what the panel still holds, and a panel that would hold nothing has no
  button ([Which part does what](#parts)). As built the button is **PRs and Commits** on every
  repo, or **Commits** with the PRs part off, drawn then too, the tab opening on Commits (note
  [521](521-repo-tab.branch-and-commits.md), "The links") *(builder's call)*. A switch that was never set counts as on,
  so the button shows also when the PRs part failed to start, and its tab then says that the part is not running
  *(builder's call)*. The rows pinned at the top while the list scrolls show no buttons. Since 2026-12-06, on a repo
  with a copy here and the Agents part on, it is **PRs, Commits and Permissions** (**Commits and Permissions** with
  the PRs part off), and the row's shield is gone into it *(Sean: "can we combine them into one icon?")*: note
  [710](710-permissions.per-folder.md), [In the repo's tab](710-permissions.per-folder.md#repotab).
- **New Chat Here** shows only on a repo that is checked out. A copy's own line, under a repo with several copies,
  has **New Chat Here** too, for that copy. Neither is built.

A click on the panel's button opens the repo's panel as a tab in the main window *(Sean)*.

- **One tab per repo** *(Sean, mockup)*. The button on a repo whose tab is open shows that tab. After a reload, a
  repo's tab that VS Code has not shown yet has no page, and once clicked it would close itself as a second tab: the
  button puts the repo's one tab in that tab's group and closes the old one *(builder's call)*.
- **Where it opens:** where a file would open, and never in a group that holds only chats *(builder's call)*. The rule,
  `pickColumn`, is in `column.js` since 2026-12-06, the same bytes in the Agents part, whose central Permissions tab
  opens by it too ([note 710](710-permissions.per-folder.md), *The central tab*). A tab on another window's chat
  counts as a chat's ([note 225](225-tab.other-windows.md)).
- **The tab's name** is the repo's name alone, `widgets`, with the repo's icon *(Sean, 2026-11-29: "show just the
  repo name")*. While another repo of that name has a tab in the window, open or kept for after a reload (a fork and
  its own, say), both carry the owner too, `acme/widgets`, as VS Code names two files of the same name; a tab VS
  Code brought back after a reload is known by that name when only one repo kept has it *(builder's call)*.
- **The header:** `acme/widgets`, then the checkout's path and branch, `/git/widgets · main`, or `only on GitHub` for
  a repo that is not checked out; at the right, a refresh button and **Open on GitHub ↗**, which opens the repo. On
  a PR's page the header has no **Open on GitHub ↗**, since the PR's own row has one *(builder's call)*. Since
  2026-12-22 the chosen copy's pin and **Check Out Another Copy** come before them, on every page, and in a narrow tab
  the buttons go to a line of their own under the name (note 510, as above). Since 2026-12-24 a ↓ stands after the
  copy's branch while GitHub has newer commits for it, with how many, and a click pulls them (note 510, "The arrow that
  pulls"). Since 2026-12-31 **Add to Window** stands after the refresh button, on every page, while the chosen copy is
  in none of the window's folders. What it asks first, it asks in a box under the buttons (note 510, "Add to Window").
- **The links** under the header: **PRs**, **Commits** and **Settings** *(Sean)*. Every repo's tab has the row,
  checked out or not, with a branch on a line of its own under it, at the row's right until 2026-12-15; Settings was to
  join it on a repo that is checked out in stage 2. This replaces "a repo that is not checked out has no row of links"
  (note [521](521-repo-tab.branch-and-commits.md), "The links" and "The tab's branch"). Since 2026-12-06 **Permissions**
  joins them after Commits, on a repo with a copy here while the Agents part is on: the chosen copy's switches (note
  710, [In the repo's tab](710-permissions.per-folder.md#repotab)). Since 2026-12-09 **Search** follows it, on the same
  repos, in place of Settings: [note 241](241-search.across-repos.md), Switches.
- **A repo checked out more than once** gets a small chooser in the header of which copy the path, the branch and
  the settings are for *(Sean, mockup)*, now the permissions, the search and, since 2026-12-22, the pin; since
  2026-12-06 it also stays on its copy while that copy is still the repo's (note 710, [In the repo's
  tab](710-permissions.per-folder.md#repotab)). It stands in the path's place, with the branch after it, and starts on
  the first copy Repos keeps for the repo; when the copies change it stays on its copy while that copy is still the
  repo's, else it starts again on the first *(builder's call)*.
- **After the window is reloaded** the tab comes back showing what it showed, read again *(builder's call)*. VS Code
  hands the host only what the page saved. The host takes two things from that, the repo's name and a PR's number,
  each checked to be just that; it reads again and draws, and from then on it acts on what it drew. *(Since 1.1.22 in
  the number's place also a commit's hash or that it was on Commits, and since 1.1.38 that it was on Permissions or
  Search, with the copy's path: note [521](521-repo-tab.branch-and-commits.md#reload).)* While the PRs
  part has not started yet the tab says "reading…", or on the list shows the list as last read ([The PR
  list](#list)); after a short wait it says that the PRs part is not running, with **Try again**. An answer the tab
  cannot read counts as the part not running too *(builder's call)*.
- **The account** *(builder's call)*. The tab reads with the account whose row it was opened from, and with the
  account a PR is tracked under when it was opened from the PRs panel at the bottom. Opened again with another
  account, the same tab reads what it shows with that one. Opened again with the same account and no PR, it is only
  shown, not read again *(builder's call)*, unless its last reading is over a minute old (since 2026-11-29, below).
- **A repo with no line** in the sidebar, because it is not listed or its owner is hidden, still gets its tab when
  one of its PRs is opened from the bottom panel. The tab needs the repo's name and an account, not a line
  *(builder's call)*.
- **The buttons that need another part** *(builder's call)*. **New Chat Here** needs the Agents part, and the
  panel's button on a repo that is not checked out needs the PRs part. Each is drawn when that part's switch is on.
  The click is the test: when the part does not answer, a message says that it is not running. *(Since 1.1.22 the
  panel's button needs no other part and is on every repo: Commits is the Repos part's own.)*

<a id="restarted"></a>

## After the extensions restart

*Built 2027-01-01 (branch `repo-tabs-back`).*
Merged locally into main in `63fab691` and
included in 1.1.64.

VS Code's **Restart Extensions**, which an update asks for, stops the extensions and starts them again, while the
window and its tabs stay. A crash of their process does the same. A repo's tab then looked as it did, but nobody heard
it any more: no click in it was answered until the window was loaded again. So it was with a workspace's tab (note
[710](710-permissions.per-folder.md)). Teams, Email and Jira had the same fault, and mended theirs in 1.1.57 and 1.1.58
(note [320](320-email.design.md), "After the extensions restart", where VS Code's side of it is told). Offered the same
here: "do as you recommend" *(Sean)*. How is my call:

- **Each of the two comes back by itself,** about a second after the extensions' start: a new tab takes the old one's
  place, in its column, on what that one showed, read again.
- **Which tab is such a one** is told as there: it has been in front of its column for a second, and Repos has no page
  for it. A tab that only waits since the window was loaded again is given its page within a quarter of a second. A tab
  behind another comes back once you turn to it. Nothing opens over what you look at, and the cursor stays where it is.
- **What a repo's tab showed** the host now keeps itself, at each draw, in the window's own state beside the account
  (`gannet.repoPages.v1`): the repo, with a PR's number, a commit's hash, or which list, and the copy for Permissions
  or Search. The page saves the same word for after a reload, where it used to make its own. Both are checked in one
  place, and nothing else is used. It goes as the account does, when the tab is closed or Repos is switched off.
- **A workspace's tab** shows one thing, so its name is enough. It comes back for a workspace still listed by that name.
- **Opened before it is back,** from its row, a PR or a link, the tab takes the old one's place at once, on what was
  asked for. So does a workspace's tab from its gear, which opened a second one before. Closed before, it stays closed.
- **While Add to Window loads the window again** (note [510](510-repos.design.md)), none comes back: the window gives
  the tabs their pages then, and a tab made just before has saved nothing that it could come back with.
- **Not chosen:** the three files that Teams, Email and Jira share for this (note 320). They carry over what was typed,
  and tell tabs of one title apart. These two kinds have a title for each tab and no text of yours to keep, so a small
  file of their own does (`src/leftTabs.js`).

**How it was checked.** With a made-up repo and real clicks and keys, in the app (1.148) and in a browser (1.151's
server), where VS Code has no such command and the extensions' process was killed in its place. Each thing that a repo's
tab shows, and a workspace's tab, was back 0.8 to 1.7 seconds after the extensions' start with the same words, and
answered a click: beside a file that was typed in all the while, which got every letter; behind a file, once turned to;
in a locked column; and in the app in a window of its own. Restarted again while the new tab was on its way, there was
one tab of each. So it was on the update itself, in the app, with tabs that the version before had opened. Loaded again,
the window gave the tabs their pages as before, and nothing else opened, nor did a column or a bottom panel maximized
over the tab change its size. On the code before, no tab came back.

**Known limits:**

- What the old page alone knew is gone, as after a reload: how far it was scrolled, what was unfolded, a box that was
  open with a name typed in it, and on PRs and Commits which copy was chosen. A pinned tab comes back unpinned. A click
  in the old tab before the change is lost.
- On the update that brings this in, the old tabs are an earlier version's, of which only the account was kept: a
  repo's tab comes back on its PRs. One that was opened with no account stays as it is until the window is loaded again.
  If the window is loaded again for the update, and VS Code takes more than a second to give the tab in front its page,
  that one comes back on its PRs too.
- After a step back to an earlier version and forward again, what the host keeps is from before the step back: a repo's
  tab may come back on what it showed then, and a tab may have its repo's owner in its title for another repo of the
  same name, whose tab was closed meanwhile.
- After VS Code's own **Add Folder to Workspace…** in a window of one folder, on the desktop, the window's state is a
  new one and knows of no repo's tab, so that stays as it is until **Developer: Reload Window** (note 510, the limits
  of Add to Window). A workspace's tab comes back.
- A tab that comes back in a column as narrow as it goes, or hidden behind a maximized one, opens that column up again,
  and the one beside it gets narrower. A bottom panel maximized over the editors goes back to its own height. VS Code
  does so with any tab that opens there. The tabs of Teams, Email and Jira do the same.

<a id="list"></a>

## The PR list

```
 acme/widgets                                  [unpin]   [check out]   ⟳   Open on GitHub ↗
 /git/widgets · main
 ──────────────────────────────────────────────────────────────────────────────────────────
 PRs · Commits
 into main ▾
 ◌ Retry the upload when the bucket answers 503
   #48 · mina · updated 2 hours ago · checks 3/5
 ● Cache the token per account
   #45 · you · updated 3 hours ago · changes requested
 ● docs: which images a release run scans
   #41 · you · updated 4 days ago · can merge
 ● Try the new parser
   #39 · lee · updated last week · draft
```

- The repo's **open** PRs, anyone's, the one changed last first *(Sean, mockup)*; since 1.1.22 those into the tab's
  branch *(Sean; note [521](521-repo-tab.branch-and-commits.md#list))*.
- **A PR as GitHub lists it** *(Sean, 2026-12-16, after the titles had no room in a narrow tab: "the github's shape",
  with GitHub's own list of PRs; "looks good" to the mockup; built on works3, merged locally into main in `d873650e`
  and included in 1.1.46)*: the state's dot, then the title, in bold; under it a grey line with the number, who opened
  it, when it last changed and the state, `#45 · you · updated 3 hours ago · changes requested`. It is the same at
  every width (calls 57 to 60). Until then a line was the state, the number, the title, who and when, in columns
  *(Sean, mockup)*; a narrow tab squeezed the title to nothing and pushed who and when off its right edge.
- **The state is in the words the PRs panel uses** *(Sean, mockup)*, from the same table of rules, in the same
  colours. One word differs: the panel's `merge` is a link there and reads `can merge` here, where nothing on a line
  is a link.
- **A click anywhere on a line opens the PR** *(Sean, mockup)*. To the keyboard a line is a button: Enter or Space
  opens it *(builder's call)*.
- **At most 30 lines.** When the repo has more, a last line says how many and opens the repo's list on GitHub
  *(builder's call)*.
- **How it is read:** first which PRs they are, then six PRs to a request, five requests at once. So a busy repo's list
  takes about 3 seconds, not 8, and a very busy one's no longer ends in an error *(Sean, 2026-12-29, "yes" to a faster
  list; note [530](530-prs.design.md), "Six PRs to a request, five requests at once")*.
- **When it is read:** when the tab opens, when **← PRs** comes back to it and the last reading is over a minute
  old, and on the refresh button. What the tab shows, the list or a PR's page (or Commits or a commit's page, note
  [521](521-repo-tab.branch-and-commits.md), "Commits"), is also read again once the last reading is over a minute
  old: when the tab is shown again, when its repo's button is clicked, and every minute
  while it is in view; a hidden tab is not read *(Sean, 2026-11-29: a merged PR stayed in the list, read before the
  merge; this replaces "it does not poll")*. "reading…" shows only when the tab moves to
  something else or has drawn nothing yet; a refresh keeps what is drawn until the answer comes *(builder's call)*.
  On the list, the list as last read stands in the place of "reading…" when there is one (below).
- **After a merge or an update branch made on a PR's page,** what the tab had read of PRs and Commits no longer counts,
  however fresh: the repo's other PRs change with it, not only that one. **← PRs** and **Commits** read again, the PR
  list as last read standing meanwhile (below) *(Sean, 2026-12-28, "yes" to mending it for a merge; for an update, the
  builder's call; built on `old-readings`, merged locally into main in `edc91428` and included in 1.1.61)*. A list or
  another page that the tab has gone on to while `merging…` showed is read again once the action is over *(builder's
  call)*. Until 2026-12-28 only the PR's own page was read again, and for up to two minutes **← PRs** could show the
  merged PR as `can merge`, and the others as they had been.
- **GitHub shows either a moment late:** the updated branch's new head, and whether the other PRs can still be merged.
  So for half a minute after one, no list is drawn from memory, and the one in view is read again every 10 s, however
  often the refresh button is pressed meanwhile. The PR's page is read again too while it says `updating…`, three times
  at most. Without this the list said `update branch`, and the page `updating…`, for a minute or two after the PRs panel
  had the new checks *(builder's call; built on `old-readings-2`, merged locally into main in `fcc1a245` and included
  in 1.1.61)*.
- **A reading that brings nothing new leaves the tab as it stands:** an open chooser, selected text and the keyboard's
  place stay. One that does draws it again, and what was unfolded in a PR's page stays unfolded *(builder's call; built
  on `old-readings-2`, merged locally into main in `fcc1a245` and included in 1.1.61)*.
- **While GitHub works out a PR's merge state,** the tab reads again sooner. GitHub works out whether a PR can merge
  in the background, and says `UNKNOWN` until it has, for a while after the base branch moves, say; the line then
  reads `waiting for GitHub`, with the spinner, and the PRs part marks it `settling`. A list with such a line, or a PR's
  page whose line is one, is read again 10 s later, three times running at most, while the tab is in view; then it is
  read by the minute as above. A reading with no such line counts from nought again, and so does another view; **←
  PRs** reads such a list again rather than draw it from memory, and shows it as last read meanwhile (below). Of a PR
  the PRs panel tracks, the page shows the panel's line, so it is that line that counts *(Sean, 2026-11-29: #451
  showed a spinner with no check running; the tab had read it just after #504 merged into its base)*.
- **The list as last read** *(Sean, 2026-12-15: "reading all PRs take a while on the tab … if the page was cached, it
  will become much faster to show up"; built on works3, merged locally into main in `96d30efe` and included in 1.1.44)*.
  Where "reading…" would stand on the list, the list as last read shows at once whenever there is one, and is read again
  straight away. The new list replaces it in place, and a PR merged meanwhile drops out then. Until it does, a grey line
  over the list says when the list on screen was read: "as of 09:12 · checking…", with the day when that is not today
  ("as of Dec 14, 17:05 · checking…"), in the machine's own time as the Email part says a time. A reading that fails
  puts what went wrong in its place, as ever. Only the list gets this; a PR's page is still read each time it opens
  *(Sean, 2026-12-15, approving the proposal)*, and Commits, Permissions and Search say "reading…" as before *(builder's
  call)*.
  - **Which list** *(builder's calls)*. The tab's own, while it is of the branch the tab is on, its titles as GitHub
    gave them: **← PRs** once the list is over a minute old, or has a "waiting for GitHub" line. Else the one kept on
    disk for the account, the repo and the branch, which outlives a closed tab and a reload; another account's list is
    never drawn. A tab whose branch is not settled yet, one just opened or brought back after a reload, shows the list
    of the branch it will most likely settle on: the branch picked for the repo (note
    [521](521-repo-tab.branch-and-commits.md)), else the one whose list was kept last; with it, that branch in the row
    of links and the chooser's branches as they were. A branch can be picked from that chooser before the settling ends.
    Settled on another branch, the tab reads that branch's list, which replaces the one kept.
  - **What is kept** *(builder's calls)*. In the Repos part's storage folder, `pull-lists/`: one file per account and
    repo, named by a hash of the two, the user's alone (`0600` in a `0700` folder) and written whole (`pullLists.js`).
    It holds the lists of the five branches read last, the latest first; the files of the 200 repos written to last
    stay. A list is its lines (number, title, author, when it last changed, its address, its state line), how many
    open PRs there are, when it was read, and the chooser's branches with their counts. The titles have their secrets
    hidden as note [721](721-secrets.copies.md#records) hides them in what the parts keep on disk; the tab's own list
    in memory has them as the tab drew them. A file that does not check counts as none, and the next list kept
    replaces it.
- **No open PRs:** one line, "No open PRs into main."
- **When it cannot be read** the list's place holds one plain line and **Try again**:
  - the account has no gh login: "PRs are read with gh. Sign in with `gh auth login` as lee.";
  - GitHub wants the account authorized for the owner first: GitHub's own words, and **Open on GitHub ↗**;
  - GitHub's limit is used up: when it resets;
  - the PRs part is switched off or has not started: "The PRs part is not running.";
  - a repo's name, a PR's number or an account that GitHub cannot have: "That repo, PR number or account cannot be
    on GitHub." *(builder's call)*;
  - anything else: what failed, in a sentence.
- **Only the latest request is drawn** *(builder's call)*. A click on a PR, **← PRs** or the refresh button while a
  reading is under way: the earlier answer is dropped when it comes. **← PRs** counts so also when it draws the list
  it kept and reads nothing *(builder's call)*.

<a id="pr"></a>

## The PR page

```
 ← PRs                                                                    Open on GitHub ↗
 Cache the token per account  #45
 [Open]  you want to merge 2 commits into main from token-cache · 3 hours ago · +84 −12 in 5 files
 changes requested by mina   ·   checks: 6 of 6 passed   ·   review-bot approved
 ──────────────────────────────────────────────────────────────────────────────────────────
 you opened this yesterday
   Keeps one token per account in memory, so a poll no longer asks gh for it each time. …
 ○ 2 commits: Cache the token per account · Drop the cache on a 401
 review-bot commented yesterday
   Auto-review: approved. no findings.
 mina requested changes 3 hours ago
   The cache never forgets a token that was revoked while the window stays open.
   src/token.js line 42
   Drop the entry here too, not only on a 401 from the list query.
                                                                                       Ask
```

The PR takes the list's place in the same tab, and **← PRs** goes back *(Sean, mockup)*. It is GitHub's page of a
PR, simplified *(Sean)*.

**Kept** *(Sean, mockup)*: the title and number; open, draft, merged or closed; the two branches and the size of the
change; reviews and checks, in one line; the description, rendered; the commits, in one line; comments and reviews in
the order they were made, a comment on a line of code with its file and line.

**Left out** *(Sean, mockup)*: the right-hand column (assignees, labels, projects, milestone, development,
notifications); the Commits, Checks and Files changed tabs, and the diff; reactions, the edit menus, the box to write
a comment, Revert.

**The page is for reading** *(Sean, mockup)*. Three things can be clicked:

- **The reason link.** For a PR the PRs panel tracks (his own, open), the line of reviews and checks begins with
  what that PR's line in the panel says, and where the panel has a link it is a link here that does exactly what it
  does there: `changes requested` puts the prompt about the blocking comments into its chat's message box *(Sean)*,
  `merge` merges, `update branch` updates. A PR the panel does not track has the same line as plain words.
- **Ask**, in a footer pinned to the bottom ([note 224](224-tab.open-chat.md), since 1.1.31): it opens the PR's one
  Claude chat, the chat that made the PR when one is found on this machine, else a new one. With the Agents part not
  running there is no such link. It replaced **Open its chat**, top right, which was what a click on the line in the
  PRs panel did until now, and showed only when a chat that made the PR was found *(builder's call)*. Since 2026-12-27
  another person's PR gets a new chat at once, with no search, and the footer says so while a chat is being looked for,
  or when the one shown was in front already ([note 224](224-tab.open-chat.md#which-chat-made-a-pr)). Since 2027-01-01
  a PR's row in a side bar opens the same chat without this page
  ([note 224](224-tab.open-chat.md#from-a-row-of-a-side-bar)).
- **Open on GitHub ↗**, for everything left out. On this page it opens the PR.

Links inside the description and the comments open in the browser. Since 2026-12-17 a plain click on a link to a ticket
or a Confluence page of the Jira part's site opens it in the Jira part instead, the browser getting it when the Jira
part can't, and a ticket key of a project the Jira part knows is a link to the ticket, in the title, the description
and the comments, and in a commit's title and message, whose `<pre>` is given to the key pass as its own root
([note 411](411-jira.links.md); built on links-to-jira, merged locally into main in `94d6b754` and included in
1.1.46).

**The rest is the builder's call:**

- The page is read again each time it is opened and on the refresh button. A PR that was merged or closed meanwhile
  shows as that. What was unfolded in the page stays unfolded when it is read again ([The PR list](#list)).
- **The reason link is the panel's own, not a copy of it.** The page shows what the panel's line shows at that
  moment: the reason and its link, the second link where the panel has one, `update branch: ask agent` after an
  update that failed, `updating…` and `merging…` while one runs, and the panel's error under it. The busy words take
  the place of both links, the second one too *(builder's call)*. A click runs the panel's own code, so `merge` asks
  in the same dialog and checks again that the PR is as the line said. When the action is over the page is read
  again: a merged PR shows as merged, though it has left the panel by then. After `merge` and `update branch` the lists
  are read again too, and the page itself while it says `updating…` ([The PR list](#list)). A click carries what the
  tab drew, the link's kind and words, and the PRs part runs it only while its row still shows them: an open page is
  not told when its line changes, so a link that has changed since does nothing, and the page read after the click
  shows it as it is now *(builder's call)*.
- **When the page cannot be read** it holds the list's lines for that, with **Try again**. **← PRs** and **Open on
  GitHub ↗** stay, since neither needs the reading.
- **Only the latest request is drawn**, as in the list.
- A long PR does not make a long wait: the comments are capped, the latest kept, and a first line says how many
  earlier ones there are on GitHub. The commits line names up to three and counts the rest.
- Pictures in a description show when GitHub's own hosts serve them. Others are left out.
- The page always sits in its repo's tab, also when it was opened from the PRs panel at the bottom.

**PR text is not trusted.** Anyone can open a PR on a public repo or comment on one, so what GitHub returns is data
and never markup the page trusts:

- GitHub's rendered description and comments go through a list of allowed tags and attributes before any of it
  becomes part of the page; nothing from GitHub is put into the page as raw HTML. The Repos part does this, since
  the page is its own *(builder's call)*. The PRs part hands the text over as data and promises nothing about it.
- The page's content policy runs only the scripts with the page's nonce: the page's own files and, since 2026-12-17,
  the Jira link rules (`src/jiraLinks.js`), written in as source ([note 411](411-jira.links.md)), as is, since
  2026-12-28, what draws the icon on the chat's button (`src/chatIcon.js`; [note 224](224-tab.open-chat.md)). No
  other inline script runs, and no script from anywhere else. For that icon the policy also takes a picture given as
  data; one in GitHub's text is still left out unless GitHub's own hosts serve it.
- A link keeps its address only when it is an `https:` address, and VS Code opens it, as it does any link clicked in
  a webview, and in a trusted workspace without asking. The page used to send a click on one to the host too,
  which opened it with `openExternal`: so it opened twice, and for a domain VS Code doesn't trust it asked first
  (2026-12-05, after the same in a Teams tab). The host now opens no link the page names, but one to the Jira part's
  site. Built on works4, merged locally into main in 591114f (2026-12-05) and included in 1.1.38. Since 2026-12-17 the
  page takes a plain click on a link to a ticket or a page of that site, stops it at the document, so VS Code doesn't
  open it too, and sends it to the host, which takes only an `https:` address, asks the Jira part for its site again,
  and opens the link there, or in the browser when the Jira part can't ([note 411](411-jira.links.md)).
- The page tells the host what was clicked and never which PR to act on. The host acts on the PR it last drew in
  that tab, and only while it is drawn: the reason link and **Ask** are for that one, and a click while
  "reading…" shows does nothing *(builder's call)*. What a tab that comes back after a reload may take from its page
  is under [The buttons and the panel](#panel).
- No token is ever sent to the page.

<a id="bottom"></a>

## The PRs panel at the bottom

- **A click on a line opens the PR's page in the main window** *(Sean)*: the repo's tab is opened, or shown, on that
  PR. Until now the click opened the chat that made the PR; that is now **Open its chat** on the page, and since 1.1.31
  **Ask**.
- **The reason links do what they do today** *(Sean: "The "changes requested" link will still do the old behavior
  of pushing the comment to its session")*. So do the second link some lines have, and `↗`.
- When the Repos part is not running, or its command fails, or no tab shows, the click does what it does today: it
  opens the PR's chat (since 1.1.31 a new one when none is found, note 224), else the PR on GitHub. The PRs part finds
  that out at the click, by calling *(builder's call)*. The list of commands it keeps today is read once, and is wrong
  as soon as a part starts late or is switched off.

<a id="search"></a>

## Settings: search by meaning

*Replaced by [note 241](241-search.across-repos.md) (2026-12-08), built on `works4`, merged locally into main in
`cdf0183` and included in 1.1.38: its switch per checkout, written to the checkout's `.vscode/settings.json`, became a
switch per workspace and per copy kept on the machine, and the index line, **Build again** and **Left out** moved to a
**Search** link in the repo's tab, beside PRs, Commits and Permissions. The section is kept below as it was designed.*

```
 Search by meaning
 (on)  On in this checkout — Claude and Codex tabs get a tool that finds code by what it does
 Index: 1,243 files · by meaning · updated 2 minutes ago        [Build again]
 Left out by .codebaseignore: 3 patterns                        [Open]
```

"Configuration" of search by meaning is four things *(Sean, mockup)*: on or off for this checkout, what its index
holds, building it again, and what is left out of it. The first three depend on where the checkout lies
*(builder's call)*:

| The checkout | The switch | The index line and **Build again** |
| --- | --- | --- |
| is one of this window's folders | its own: "On in this checkout" | the checkout's index |
| lies inside one of this window's folders | that folder's, and named so: "On for /home/lee, the folder of this window that holds this checkout" | that folder's index, which covers every repository in the folder |
| is outside this window | none: **Add to Window**, and a line saying that search covers the window's folders | what is there, when an index was built before; no **Build again** |

- **The switch** is the one the footer's index table has for a folder: the same VS Code setting,
  `agents.codebaseIndex.enabled`, written to the same place, that folder's own `.vscode/settings.json`. Open tabs
  take a change up as they do today.
- **Inside one of the window's folders** is where every checkout lies in a window opened on a home folder that holds
  the repos. Search has one switch and one index for such a folder. The section shows those and says whose they
  are, because turning the switch off there turns search off for everything in the folder. A switch for one
  repository alone does not exist there ([Still open](#open)).
- **The index line** says what the table says: the number of files; `by meaning` or `by keywords`; that files are
  being indexed or vectors made, while that goes on; that a `.codebaseignore` leaves everything out, when it does;
  and when the index was last brought up to date.
- **Build again** brings that index up to date now, and the line follows it while it runs. This is new: today an
  index is built, and kept up to date, only by a tab's search tool while it runs.
- **Left out** is the checkout's own in all three cases. It names the checkout's `.codebaseignore` and how many
  patterns it has, `nothing` when there is no file. **Open** opens the file in the editor; with no file the button
  reads **Create** and opens a new, empty one in the checkout.
- When search by meaning is not installed, or no Python here can run it, the section says so in the words the
  footer's table uses and names the command that installs it.

<a id="workflow"></a>

## Settings: workflow skills

*Dropped by [note 251](251-skills.packs.md) (2026-12-06): a chat follows the user's last pick, not the checkout.*

```
 Workflow skills
 ( ) Superpowers   (•) Trivialpowers   ( ) Off
 What a new Claude chat that works in this checkout starts with. A chat's own pill changes that chat.
```

- **Three choices** *(Sean: "superpowers/trivialpowers/off")*: Superpowers, Trivialpowers, Off.
- **It is kept for this checkout only, and a Claude tab started in it follows it** *(Sean, mockup)*. That is a chat
  started with **New Chat Here** on this checkout, and a chat started with **+** in a window whose first folder this
  checkout is.
- **It is for new chats.** A chat keeps what it started with until its own pill changes it. Changing the choice here
  does not touch a chat that is open.

The rest of this section is the builder's call:

- **Which chats follow it:** a chat whose folder is the checkout, lies inside it, or is a git worktree made from
  it. A window opened on a worktree has no line in the sidebar to set a choice on, and this is what gives its chats
  one. A chat whose folder belongs to no checkout, as in a window opened on a home folder, starts as Claude Code is
  set up.
- **Where no choice was made, a chat starts as Claude Code is set up.** The section then marks the choice that set-up
  amounts to, with the words "as Claude Code is set up". Once a choice is made, a small **Clear** goes back to that.
  When that set-up has both workflows on, no choice is marked and the words read "as Claude Code is set up: both
  are on".
- **Where it is kept:** by Agentic Works, on this machine, by the checkout's path. Nothing is written into the repo
  or into Claude Code's own settings file, and `claude` in a terminal does not change. It cannot be a VS Code folder
  setting, as the search switch is: that exists only for a folder of the window, and **New Chat Here** is for
  checkouts that are not.
- **How it reaches a chat:** as settings Perch hands to that chat's own Claude Code process when it starts it, which
  turn the two plugins on or off for that process alone ([What was tried](#tried)).
- **What each choice turns on and off:** Superpowers turns Superpowers on and Trivialpowers off; Trivialpowers the
  reverse; Off turns both off. Other plugins are not touched.
- **Which plugin is which:** an installed Claude Code plugin whose name, the part before `@`, is `superpowers` or
  `trivialpowers`.
- **A workflow that is not installed** is listed, dimmed, with "not installed", and cannot be chosen. A choice whose
  plugin was removed afterwards stays as it was made and shows as "not installed", with **Clear**. A chat that
  starts in the checkout then starts as Claude Code is set up, and says so in a line: "Superpowers is chosen for
  widgets and is not installed. This chat starts as Claude Code is set up."
- **A repo with settings of its own for Claude Code:** a repo can turn a plugin on or off in its own
  `.claude/settings.json`. Where no choice was made here, that stands. A choice made here is stronger, for chats in
  the editor only.

<a id="chat-here"></a>

## New Chat Here

*Stage 3, not built as of 1.1.54. The checkout's workflow choice it was to start a chat with is dropped
([note 251](251-skills.packs.md)). What starts a chat in a repo's copy today: **Ask** on the page of a PR or a commit
([note 224](224-tab.open-chat.md), Its folder), and **Add to Chat** on a file in the Repos sidebar while no chat tab is
open ([note 223](223-tab.adding-files.md)).*

- A click starts a chat that works in that checkout *(Sean)*: its agent runs there and reads the repo's own
  instruction files, as `claude` started in that folder would.
- It opens where **+** opens a chat *(Sean)*, and asks Claude or Codex in the quick pick that the **+** of a chat
  tab's title bar shows (a list of the profiles since 1.1.38) *(builder's call)*. Closing that without choosing opens
  nothing.
- A Claude chat starts with the checkout's workflow choice. Before its first message its pill, its card and its
  slash menu already show that workflow, and no other tab's: its command list is read when the tab opens, with no
  message sent ([What was tried](#tried), 8) *(builder's call)*.
- A Codex chat has no workflow. Nothing is looked up for it, and it has no pill, as today.
- On the line of a repo with several copies it asks which copy *(builder's call)*; a copy's own line does not ask.
- A repo that is not checked out has no such button.
- When the checkout's folder has gone since the list was read, no chat opens. A message says so, and the Repos part
  reads its copies again *(builder's call)*.

A chat started this way runs the repo's own Claude Code project files, its hooks among them, as a terminal in that
folder would. The repos in the list are ones he cloned or opened himself.

<a id="folder"></a>

## A chat that works in another folder

*Stage 3, not built as of 1.1.54.*

Today nothing on a tab says where its chat works. For every chat whose folder is not the window's first, however it
was started *(all three are the builder's call)*:

- the tab's label ends with the folder's name: `Claude 4 · widgets`. The chat's own name is not changed;
- the footer has a chip at its left, `widgets`, whose hover gives the full path;
- the chat's first line reads "This chat works in /git/widgets."

<a id="past"></a>

## Past chats

*Stage 3, not built as of 1.1.54: both lists still hold the chats of the window's first folder alone.*

A chat started from a repo's line is listed in both places chats are found again *(Sean)*: the Sessions tab of the
Perch view in the sidebar, and **Agents: Sessions…**. Opening it from either puts it back to work in its checkout.

The builder's calls:

- **Which chats the lists hold:** the chats of the window's first folder, as today, and the chats of every checkout a
  chat was started in from this window with **New Chat Here**. Perch remembers those checkouts per window, and drops
  one whose folder is gone.
- A row for a chat that is not the first folder's names its checkout.
- The lists stay one list, newest first, with today's limit on its length.

<a id="switch"></a>

## The switch on the chat

*Replaced by [note 251](251-skills.packs.md) (2026-12-06), included in 1.1.38: four skill packs and None, a chat's own
kept, new chats with the one used last, Codex tabs too. What follows stays as the source of its rules for a switch.*

```
 WORKFLOW PHASE · TRIVIALPOWERS
 ▸ Design      brainstorming
   Plan
   Build
   Finish
 ─────────────────────────────────
 WORKFLOW FOR THIS CHAT
 ( ) Superpowers   — not installed
 (•) Trivialpowers — widgets' choice
 ( ) Off
 A change here is for this chat only, from its next message.
```

The workflow pill is in every Claude tab's footer. Today it shows the phase a chat is in and never the workflow; its
card names the workflow. The card gets the three choices *(Sean: "switch on chat")*.

The builder's calls:

- **A change is for this chat only**, whichever way the chat was started. What new chats start with is the
  checkout's choice ([Settings](#workflow)).
- **What the pill reads**, now that a workflow can be on or off in a chat with no phase running:

  | The chat's process has | The pill |
  | --- | --- |
  | a workflow, and the chat is in one of its phases | the phase, as today: `Design`, `Build 5/9` |
  | a workflow, and no phase | the workflow's name, dimmed: `trivialpowers` |
  | no workflow | `no workflow` |

  A switch ends the phase the pill shows. A phase from before a switch is not shown again, also not from the chat's
  record after a reload.
- **It takes effect from the chat's next message.** In an idle chat Perch makes the switch at once: it ends the
  chat's process and starts it again on the same chat with the other settings, with no message sent; or it switches
  the running process ([Left to the builder](#builder)). So what the process loaded is known before the user writes
  again, and the pill, the card and the slash menu are right from then on. Idle means that no turn runs and no card
  waits for an answer.
- **A busy chat** makes the switch when it is next idle: after the turn that runs, and after the messages already
  sent behind it, which the running process answers first. Work the chat left running in the background does not
  hold a switch up; when a restart ends such work, the chat's line says so.
- **Lines in the chat.** When the switch is made: "Workflow is off for this chat from the next message." or
  "Trivialpowers is on for this chat from the next message." Before that, in a busy chat: "This chat takes it up
  after the current work." A choice changed again before the switch is made counts once, as the last one; changed
  back to what the chat has, nothing happens and nothing is said.
- **The agent is told.** Without that it goes wrong in both directions ([What was tried](#tried), 5). The words
  that were tried:
  - off: "[From the editor, not from the user: the workflow plugin trivialpowers was switched off for this chat. Its
    skills are no longer available. Do not follow its earlier instructions; work without it.]"
  - on: "[From the editor, not from the user: the workflow plugin trivialpowers was switched on for this chat. Before
    anything else, invoke its skill trivialpowers:using-superpowers and follow it.]"
  - from one workflow to the other: both.

  What has to hold, however the words are given:
  - They reach the agent with the first message the chat's process answers after the switch, whatever that message
    is. **A slash command still runs**, and Perch still reads the phase from it.
  - They are never shown as the user's words: not in the page, and not when the chat is read back from its record.
  - They are true of the process that answers. Perch keeps with the tab which workflow the agent was last told it
    has, and tells it only when the process now has another. Three switches before one message make one telling, or
    none.
  - They are not lost. What is still to be told is kept with the tab until a turn that carried it has ended:
    through a reloaded window, a reopened tab, and a move to Codex and back.
  - A chat in which nothing was said yet is told nothing, and neither is a chat after `/clear`. Both start as a new
    chat does.

  **How the words are given is left to the builder**, between two ways. In the trial they stood in front of an
  ordinary message. That way is out: in front of a slash command they stop the command from running, and they come
  back as the user's words when the chat is read again. One way left is after the user's text, in a block of their
  own that is cut off again as the `<ide_context>` block is. The other is as context added by a hook that Perch
  answers itself: Claude Code's SDK lets the program that starts a chat answer the chat's hooks, among them the one
  for a message the user sends and the one for a chat's start, and such an answer leaves the message untouched.
  Neither way was tried with a model. Stage 4 tries them, with an ordinary message and with a slash command.
- **The pill and the card show what the chat's process really loaded**, read from that process. When that is not
  what was chosen, the chat says so in a line, with the reason when Claude Code gives one, and the card shows what is
  loaded. A setting an organization manages for Claude Code is stronger than the editor's. What the agent is told
  follows what was loaded, not what was chosen.
- **Where Perch cannot tell what a process loaded**, the card offers no choices and says why. An older Claude Code
  names a plugin's commands without the plugin ([What was tried](#tried)).
- **It is kept with the tab**, so a reloaded window or a reopened tab has the chat's own choice. A chat reopened from
  a list starts with what Perch last recorded for it, and where it has no record, as Claude Code is set up.
- **The card must be usable:** today it opens on hover and closes when the pointer leaves the pill. It has to stay
  open while the pointer is on it, and be reachable from the keyboard.
- **Codex tabs** have no pill and no switch, as today.

**What a switch in the middle of a chat cannot do.** A chat that starts with a workflow is given the plugin's
start-up instructions, which are what make an agent reach for the skills at all. A chat switched on later is not
given them: going by the plugin's own hook, not before its conversation is next compacted, which was not tried.
What Perch tells the agent stands in for them: it makes the agent open the workflow's entry skill, and the workflow
runs from there. That was seen to work for one request. It is the weaker way to have a workflow; the strong way is
to start the chat with it.

<a id="tried"></a>

## What was tried

Sean said yes to a throwaway trial against Claude Code. It ran in an empty folder outside any repo, with shell
commands, web access and sub-agents off and every write refused; its chats and its script were removed afterwards.
Nothing of it is in the tree. It ran against Claude Code 2.1.321, the program Perch runs, with Trivialpowers, the
workflow installed on this machine.

1. **Settings handed to one chat's process switch a plugin for that chat.** A new chat started with the plugin set
   to off had no trace of it: not in its plugins, its commands, its skills, and its start-up hook did not run. A
   chat started beside it without the setting had all of them. No settings file was written.
2. **On beats a lower off.** In a folder whose own Claude Code settings turned the plugin off, a process started
   with the plugin set to on had it. Without the editor's setting the folder's own setting stood.
3. **It works on a chat that is under way**, by ending the chat's process and starting it again on the same chat
   with the other setting. Perch does both halves today, the first when it restarts a tab and the second at the
   tab's next message. The command list the new process gives at its start is the right one, so the pill needs no
   other source.
4. **The chat's history keeps what it was given at its start.** Switched off mid-way, the earlier instructions and
   skill list are still in the conversation. Switched on mid-way, the chat gets no start-up instructions: the
   plugin's start-up hook runs for a new, a cleared and a compacted conversation, not for a resumed one, and it did
   not run. The skills themselves could be called. Whether the chat was also handed the list of them was not looked
   at; the switched-on chats carried about 1,000 more input tokens than the switched-off ones, the size such a list
   would have.
5. **The agent has to be told.** The request each time was to build a small command-line tool.
   - Off, not told: the agent called the workflow's brainstorming skill, got "Unknown skill", said the skill was not
     loading, and went on without it.
   - Off, with the editor's line: no skill call; it went to work.
   - On, not told: the skills were there; the agent ignored them and built.
   - On, with the editor's line naming the entry skill: it opened that skill, then brainstorming, and followed the
     workflow.
6. **The switch did not cost the prompt cache.** A chat without the plugin read exactly what a chat with it had
   written, and a restarted chat read its conversation back from the cache. So the chat's line says nothing about
   the cache. A plugin that brings tools or agents of its own may differ.
7. **A running process can also be switched without a restart.** Asked to take new settings and load its plugins
   again, a process dropped the plugin and its commands, and took them back when asked again, and announced the
   change of its commands each time. This was checked on the command list only, with no message sent to a model.
8. **The command list is there before the first message.** A process answers with its commands as soon as it has
   started.

Not tried: Superpowers itself, which is not installed here; a switch between the two workflows; a process started
again on a chat under way and asked for its commands before any message (a restarted chat was always sent one, and
the check in 8 was on new chats); the switch without a restart with a message sent afterwards; more than one request
after a switch; a compaction after a switch; a slash command as the first message after a switch; the editor's words
anywhere but in front of an ordinary message.

One thing differs by version. An older Claude Code (2.1.119) names a plugin's commands without the plugin, and the
pill cannot tell the workflow from those. Perch runs the newer one unless `agents.claude.executable` points at
another.

The trial was 15 short chats where "a few" had been asked for: nine ran against the older Claude Code by mistake and
were repeated. Claude Code's own estimate of their cost came to about $1.36; what the gateway charged is not known
from here. A cheaper model was asked for and not given: the gateway routes every chat on this machine to a model of
its own choosing. The checks in 2, 7 and 8 sent nothing to a model.

<a id="parts"></a>

## Which part does what

| What | Part |
| --- | --- |
| The two buttons; the repo's tab, its header, links and chooser; the layout of the list, the page and Settings | Repos |
| Reading a repo's open PRs and one PR's page; the state words; the reason link's action; finding a PR's chat | PRs |
| A checkout's search state, its switch, building its index | Agents |
| The workflow choice of a checkout: keeping it, the installed workflows, giving it to a chat | Agents |
| Starting a chat in a checkout; saying where a chat works; the lists of past chats; the pill's switch | Agents |

**New commands between the parts.** The names here are working names; the builder settles them and what each takes
and gives back.

| Command | Of | Called by | For |
| --- | --- | --- | --- |
| open a repo's panel, on a PR or on its list | Repos | PRs | a line click in the PRs panel |
| a repo's open PRs, each with its state | PRs | Repos | the list |
| one PR's page, and for a tracked PR its line as the panel shows it | PRs | Repos | the PR page |
| do a tracked PR's reason link | PRs | Repos | the reason link on the page |
| is there a chat for this PR; open it | PRs, which asks Agents as today | Repos | **Open its chat** |
| a checkout's settings, as they are now | Agents | Repos | the Settings page |
| turn search on or off for a checkout; build its index | Agents | Repos | the search section |
| set or clear a checkout's workflow choice | Agents | Repos | the workflow section |
| start a chat in a checkout | Agents | Repos | **New Chat Here** |

**As built,** as of 1.1.54: call 38 names stage 1's five. **Open its chat** is **Ask**, which the PRs part passes on
to `perch.openItemChat` ([note 224](224-tab.open-chat.md)). A copy's search is read, set and built again with
`perch.codebaseIndex.getCopy`, `.setCopy` and `.build` ([note 241](241-search.across-repos.md)), and its permissions are
read and set with `perch.permissions.getCopy` and `.setCopy` ([note 710](710-permissions.per-folder.md)). There is none
for a checkout's workflow choice, which was dropped ([note 251](251-skills.packs.md)), nor for **New Chat Here**.

**The account.** The Repos part names the account a repo's row sits under, and the PRs part gets that account's
token from gh itself. For a click in the PRs panel it is the other way round: the PRs part names the account the PR
is tracked under when it asks for the tab. A token never crosses between parts. The setting `pullRequests.accounts`
limits which accounts the PRs panel watches; a repo's PRs are read with its row's account also when that setting
leaves the account out, because the click on that row asked for them *(builder's call)*.

**Whether a part is there** is found out when it is needed, not once *(builder's call)*:

- A caller calls the command, and falls back when the command is not there, fails, or answers with nothing, as Perch
  does today when it opens a Jira page.
- No list of commands is kept. A part can start after its caller, the Repos part's commands come after its first
  scans, and a part can be switched off or on while the window is open.
- A button that needs another part is drawn by that part's switch (`agenticWorks.<part>.enabled`), and drawn again
  when the switch changes.
- A tab that is open says in a line that a part is not running when a call to it fails, with **Try again**.

**With a part switched off**

| Off | What goes |
| --- | --- |
| PRs | No list and no PR page. The panel opens on Commits, for every repo (since 1.1.22), with Permissions and Search on one that is checked out. |
| Repos | No repo lines, so no buttons and no panel. Switching it off closes its repo tabs and forgets their accounts; a window that closes keeps them for its next start *(builder's call)*. A line click in the PRs panel does what it does today. |
| Agents | No Permissions, no Search, no **Ask** (and no **New Chat Here**, once built). The panel is the PRs and Commits, for every repo. |

<a id="flows"></a>

## The flows

**A line in the PRs panel opens the PR in its repo's tab.** The PRs part stays the only reader of PRs: the Repos part
owns the tab and asks back for what to draw. **open PR** carries the repo's name, the PR's number and the account the
PR is tracked under. **shown** is the answer the PRs part waits for before it falls back to what the click does
today.

```
 PRs panel         PRs part         Repos part            repo's tab          GitHub           Perch
  (page)            (host)            (host)                (page)                            (host)
     |                 |                 |                     |                 |               |
     |-- line click -->|                 |                     |                 |               |
     |                 |-- open PR ----->|                     |                 |               |
     |                 |                 |-- reading… -------->|                 |               |
     |                 |<-- shown -------|                     |                 |               |
     |                 |<-- read PR -----|                     |                 |               |
     |                 |-- the PR, by its address, as its account -------------->|               |
     |                 |<-- the PR, or a refusal --------------------------------|               |
     |                 | is Perch's command to open a PR's chat there? (until 1.1.31 it asked Perch for the chat)
     |                 |-- page data --->|                     |                 |               |
     |                 |                 |-- clean, draw ----->|                 |               |
     |                 |                 |                     |                 |               |
 [the Repos part is not there, fails, or shows no tab]
     |                 | what the click does today: the PR's chat, else the PR on GitHub
 [no gh login for the account, GitHub refuses, its limit is used up, or the network fails]
     |                 |-- failed, why ->|                     |                 |               |
     |                 |                 |-- why, Try again -->|                 |               |
 [the PRs part does not answer the Repos part]
     |                 |                 |-- not running ----->|                 |               |
 [Perch is not there] the page has no Ask
 [another request was made in the tab meanwhile] this answer is dropped, not drawn
```

**New Chat Here, with the checkout's workflow** (stage 3, not built, and the workflow choice per checkout is dropped,
note 251). The chat's process is started when its tab opens, with no message, so that the tab shows its own workflow
before anything is sent. Whether that process is kept for the first message, as drawn, or stopped and started again is
[left to the builder](#builder).

```
 Repos sidebar       Repos part                    Perch                           Claude Code           chat tab
  (page)               (host)                     (host)                      (the chat's process)        (page)
     |                    |                          |                                  |                    |
     |-- New Chat Here -->|                          |                                  |                    |
     |                    | [several copies] ask which
     |                    |-- chat in /git/widgets ->|                                  |                    |
     |                    |                          | ask: Claude or Codex             |                    |
     |                    |                          | look up its workflow choice      |                    |
     |                    |                          |-- open the tab where + opens one -------------------->|
     |                    |<-- opened ---------------|                                  |                    |
     |                    |                          |-- start, as chosen, no message ->|                    |
     |                    |                          |<-- its commands -----------------|                    |
     |                    |                          |-- pill, card, slash menu: the workflow it has ------->|
     |                    |                          |<-- first message -------------------------------------|
     |                    |                          |-- the message ------------------>|                    |
     |                    |                          |                                  |                    |
 [a chooser is closed without choosing] nothing opens
 [Perch is not there] a message from the Repos part: "The Agents part is not running."
 [the checkout's folder is gone] no chat; a message says so, and the Repos part reads its copies again
 [Codex is chosen] no look-up, no plugin settings, no pill
 [the chosen workflow is not installed]
     |                    |                          |-- line: not installed; as Claude Code is set up ----->|
 [what it loaded is not what was chosen: a managed setting is stronger]
     |                    |                          |-- line saying so; pill and card: what is loaded ----->|
 [Perch cannot tell what it loaded] the card offers no choices and says why
```

**The switch on a chat that is under way.** Drawn for a switch to Off in a chat that has a workflow. *(As built:
[note 251](251-skills.packs.md#flows).)*

```
 chat tab                                         Perch                                         Claude Code
  (page)                                         (host)                                    (the chat's process)
     |                                              |                                                |
     |-- chosen: Off ------------------------------>|                                                |
 [a turn runs, or messages wait behind it]
     |<-- line: takes it up after the current work -|                                                |
     |                                              | waits until the chat is idle                   |
 [idle]
     |                                              |-- end the process ---------------------------->x
     |                                              |-- start again: same chat, the other settings ->|
     |                                              | (a new process; no message is sent)            |
     |                                              |<-- its commands -------------------------------|
     |<-- pill, card, slash menu: no workflow ------|                                                |
     |<-- line: off from the next message ----------|                                                |
     |-- next message ----------------------------->|                                                |
     |                                              |-- the message, with the editor's words ------->|
     |                                              |<-- the turn ends ------------------------------|
     |                                              | the agent now counts as told                   |
     |                                              |                                                |
 [nothing was said in the chat yet, or it was cleared] the agent is told nothing
 [the process has what the agent was last told it has] the agent is told nothing
 [what it loaded is not what was chosen]
     |<-- line: could not be switched, and why -----|                                                |
     |                                              | the card shows what is loaded; the agent is told what did change
 [the window is reloaded before the next message] what is still to be told is kept with the tab
 [the running process is switched, not restarted] new settings and plugins loaded again, in place of end and start
```

<a id="calls"></a>

## The builder's calls

Everything below was decided without Sean. Calls 1 to 23 were made while writing this, and each is marked
*(builder's call)* where it stands above. A reviewer who had not seen the conversation then read the note as its
builder would, against the code. Calls 2, 5, 7, 8, 19 and 23, and most of the side cases in the diagrams, come from
that reading. The first eight are the ones most likely to matter to Sean. Since then
[note 251](251-skills.packs.md#calls) has taken over or replaced calls 2, 3, 4, 7, 10 and 12, and
[note 241](241-search.across-repos.md) calls 5, 13 and 14; calls 6, 9 and 11 are stage 3's, not built.

1. **PRs are read with gh logins only.** A repo reached only through a VS Code sign-in shows a line asking to sign
   in with gh, not its PRs. The PRs part has always worked this way; making it use VS Code's sign-in too is a larger
   change ([Still open](#open)).
2. **The agent is told of a switch by the editor, with the user's next message.** The words are never shown as the
   user's, and a slash command still runs. How they are given is settled in stage 4, by a run against Claude Code.
3. **A change on the pill is for that chat only.** The checkout's choice is what new chats start with.
4. **The workflow choice is kept by Agentic Works on this machine**, not in the repo, and is stronger than a
   repo's own Claude Code settings. A chat in a folder inside the checkout, or in a worktree made from it, follows
   it too.
5. **In a window opened on a folder that holds the repos**, a repo's Settings shows that folder's search switch and
   that folder's index. Search has no switch for one repository there.
6. **The lists of past chats** add the chats of the checkouts a chat was started in from this window.
7. **The pill names the workflow** when one is on and no phase runs. `no workflow` then means that none is loaded.
   The second mockup still drew `no workflow` on a new chat that has a workflow.
8. **A git worktree gets no line, no buttons and no Settings.** The Repos part does not find worktrees today.
9. **A chat in another folder says so** in three places: its tab, a chip, its first line.
10. A switch is made at once in an idle chat and after the current work in a busy one, with a line in the chat. The
    pill shows what was really loaded. Several switches before a message count as the last one.
11. **New Chat Here** asks Claude or Codex as the **+** of a chat tab does, asks which copy of a repo with several,
    and is also on a copy's own line. A Codex chat has no workflow.
12. Where no choice was made a chat starts as Claude Code is set up; **Clear** goes back to that. A workflow that is
    not installed is listed dimmed, and a choice whose plugin was removed is said in the chat.
13. A checkout outside the window shows **Add to Window** where the search switch is.
14. **Open** on the left-out line reads **Create** when there is no `.codebaseignore`.
15. The list: at most 30, read again by the minute while in view, and 10 s on while GitHub works out a PR's merge
    state or just after a merge (calls 61 to 65); `can merge` for the panel's `merge`.
16. The PR page: read again on opening; comments capped; pictures from GitHub's own hosts only; **Open its chat**
    only when a chat is found (since 1.1.31 **Ask**, for any PR: call 34). The reason link shows only for a PR the PRs
    panel tracks, as that panel's line shows it, and a merge asks in that panel's dialog.
17. The panel: one tab per repo; it reads with the row's account, or with the account a PR is tracked under; it
    opens for a repo that has no line; never among the chats; back after a reload, from the repo's name and the
    PR's number alone (and, since, what [The buttons and the panel](#panel) adds); a refresh button in its header; only
    its latest request is drawn.
18. A repo's PRs are read with its row's account also when `pullRequests.accounts` leaves that account out.
19. A part finds out whether another is there by calling it when it needs it. The list of commands that the PRs
    part keeps is not used for this.
20. The Repos part cleans GitHub's text, since the page is its own.
21. The order of the buttons on a line, and their titles.
22. With a part switched off: the table under [Which part does what](#parts).
23. The stages go in the order 1, 2, 3, 4.

Calls 24 to 39 were made in the plan for stage 1. They settle what the sections above leave open. Only 24 and 26
change what a section says, and they are marked there.

24. **The panel's button in stage 1** is **PRs** on every repo, drawn while the PRs part is on. Its second title
    comes with Settings in stage 2. *(Its titles since: [The buttons and the panel](#panel).)*
25. **Where the tab opens:** the active group unless it holds only chats; else the first group that does not, an
    empty one included; else a new group beside the active one. The Repos part looks at the open tabs itself.
26. **The tab** is named `widgets` (`acme/widgets` while another repo of that name has a tab), carries the cat a
    repo's line shows, and keeps its page while it is hidden.
    On a PR's page its header has no **Open on GitHub ↗**, since the PR's own row has one.
27. **After a reload** the tab reads with the account it read with before, which the Repos part keeps in the
    window's own state and forgets when the tab is closed, also a tab VS Code brought back and never showed. With
    none kept it says "Open this repo's panel again from Repos or the PRs panel." and keeps the PR it showed, so
    opening it again draws that PR. It waits 10 seconds for the PRs part, trying once a second. A name or a number
    that is not one closes the tab, and so does a second tab for a repo whose tab is open.
28. **The list's last line** reads `2 more open PRs on GitHub ↗` and opens the repo's PRs on GitHub (since 1.1.22 the
    open ones into the tab's branch).
29. **Times are words:** `just now`, `5 minutes ago`, `3 hours ago`, `yesterday` within two days, `4 days ago`
    within a week, `last week` within two, `2 weeks ago` within a month, then the date, `Nov 3`, with the year when
    it is not this one. After a verb the date reads `on Nov 3`: `commented on Nov 3`. The account the tab reads with
    is shown as `you`, matched without case.
30. **When it cannot be read:** a token GitHub refuses counts as no gh login, and GitHub's limit on bursts as its
    limit: "GitHub's limit is used up; it resets at 4:05 PM.", or "…; try again later." when GitHub gives no time.
    With no network: "GitHub could not be reached (…)." For a PR GitHub does not have: "acme/widgets has no PR
    #99."; for a repo it does not have, GitHub's own words. When GitHub wants the account authorized, **Open on GitHub ↗** opens the address GitHub gives for that;
    when it gives none, GitHub's words stand alone, as for anything else.
31. **The line under a PR's title** reads as GitHub's does: `mina wants to merge 2 commits into main from
    token-cache`, or `lee merged 2 commits …` once lee merged it, then when it last changed and the size of the
    change.
32. **The line of reviews and checks:** the state, with `changes requested` followed by who requested them; then
    the checks, left out when the state's words are the checks count (`checks 3/5`) and kept after
    `CI failed: build`; then other requests for changes; then who approved. A reviewer counts with their latest
    approval or request for changes; a comment or a dismissal changes nothing, so a dismissed request leaves an
    earlier approval standing. A merged or closed PR has no state there, since its badge says it.
33. **The timeline** says `commented`, `requested changes`, `approved`, or `reviewed` for a review that only
    commented or was dismissed. It holds the latest 30 comments and reviews together, each review with up to 20
    comments on lines; the line that counts the earlier ones is not a link. A review with no text and no comments
    on lines is left out. A comment or a review whose author is gone reads `ghost`, as on GitHub.
34. **Open its chat** shows when Perch's search finds the chat on this machine, for any PR. For a PR the PRs panel
    tracks, what opens is that panel's own record of the chat, as its click did; else what the search found. The
    record in a PR's text is never used for a PR the panel does not track. Perch is searched with the PR's address
    as GitHub gave it, since Perch matches an address with its case. *(Replaced in 1.1.31 by **Ask**, shown on any PR
    while the Agents part runs: it opens the chat kept for the PR, else one found as here, else a new one,
    [note 224](224-tab.open-chat.md).)*
35. **An open PR page is not told** when its line in the PRs panel changes. It is read again once an action from
    its reason link is over, and on the refresh button, and since 2026-11-29 by the minute ([The PR list](#list)),
    sooner while it says `updating…` (call 65). Of one change it is told since 2026-12-29: who is asked for a review
    (call 67).
36. **What the cleaning keeps:** the tags `p br hr h1 h2 h3 h4 h5 h6 strong b em i del s code pre blockquote`,
    `ul ol li table thead tbody tr th td` and `details summary sup sub kbd span div a img`; a link's `https:`
    address; a picture's `https:` address on `github.com` or a host under `githubusercontent.com`, and its `alt`; a
    list's `start` when it is a number; a cell's `align`. A task list's box becomes ☑ or ☐. Any other tag goes and
    its text stays, except that `script`, `style`, `iframe`, `object`, `embed`, `noscript`, `template`, `textarea`,
    `title`, `svg`, `math` and `select` go with their text. A picture whose address carries a port or a user goes
    too. Addresses are written back as the URL parser reads them, so `HTTPS://` reads `https://`. `align` and a
    box's `type` are read without case, and `start` keeps a sign and up to 9 digits. Where this list is silent the
    text is read as a browser reads it: of two attributes with one name the first counts, and a tag the text ends
    inside goes, while a comment, a raw-text tag or a quoted value left open takes the rest of the text with it.
37. **The addresses on GitHub** that the tab opens, the repo's, its PRs' and a PR's, are built by the host from the
    repo's name and the PR's number, never taken from the page.
38. **The commands stage 1 adds:** `kestrel.repoPulls`, `kestrel.pullPage`, `kestrel.pullAct` and
    `kestrel.openPullChat` in the PRs part, and `gannet.openRepoPanel` in the Repos part. None is in the command
    palette. Since 2027-01-01 `kestrel.openPullChat` takes a PR's `title` and `mine` too, for one that the PRs part
    hasn't read ([note 512](512-repos.review-requests.md)).
39. **The panel's button** is drawn as a small window.

Calls 40 to 52 were made while stage 1 was built, and each is marked where it stands above. The build also added to
calls 27, 29, 30, 32, 33, 34 and 36.

40. **The PRs button** shows unless the PRs part's switch is off, so also when that part failed to start; its tab
    then says that the part is not running. Since 1.1.22 it shows with that switch off too, for Commits (note
    [521](521-repo-tab.branch-and-commits.md), "The links"). The rows pinned at the top while the list scrolls show no
    buttons.
41. **The chooser** stands in the path's place, with the branch after it, and starts on the first copy Repos keeps
    for the repo, as it does again when the copies change (since 2026-12-06 only when its own copy is gone).
42. **An answer the tab cannot read** counts as the PRs part not running.
43. **Opened again** with the same account and no PR, a tab is only shown, not read again (since 2026-11-29 it is, once
    its last reading is over a minute old).
44. **"reading…"** shows only when the tab moves to something else or has drawn nothing yet. A refresh, the reading
    after a reason link's action and a change of account keep what is drawn until the answer comes. Since 2026-12-15
    the list as last read stands in its place on the list when there is one (calls 53 to 56).
45. **A line of the list is a button** to the keyboard: Enter or Space opens it.
46. **A name, a number or an account GitHub cannot have** reads "That repo, PR number or account cannot be on
    GitHub."
47. **← PRs** counts as a request also when it draws the list it kept, so a reading still under way is dropped.
48. **The busy words** take the place of both links while the action runs, the second link too, though the PRs
    panel keeps its second link.
49. **The host acts on a PR only while it is drawn.** A click while "reading…" shows does nothing.
50. **Switching the Repos part off** closes its repo tabs and forgets their accounts, so none is left without a page.
    A window that closes keeps them for its next start.
51. **A repo's tab not shown since a reload** is closed when the repo's tab opens, and the new tab takes its place in
    its group, so the repo keeps one tab and the account it opened with. Since 2027-01-01 so is one that was left as
    the extensions restarted ([After the extensions restart](#restarted)).
52. **A click carries what the tab drew:** the reason link's kind and words, or the second link's words. The PRs part
    runs the link only while its row still shows them; otherwise nothing runs, and the page is read again.

Calls 53 to 56 were made on 2026-12-15 for the list as last read, and each is marked where it stands in [The PR
list](#list).

53. **The list as last read** is the tab's own while it is of the tab's branch, else the one kept on disk for the
    account, the repo and the branch. Another account's is never drawn.
54. **A tab whose branch is not settled yet** shows the list of the branch picked for the repo, else of the one whose
    list was kept last, with the chooser as it was then; a pick from it works before the settling ends.
55. **What is kept:** `pull-lists/` in the Repos part's storage folder, a file per account and repo, the user's alone;
    the five branches read last of each, and the 200 repos written to last. The titles' secrets are hidden.
56. **Only the list** gets it: Commits, Permissions and Search say "reading…" as before, and a PR's page is read each
    time it opens.

Calls 57 to 60 were made on 2026-12-16 for GitHub's shape of a PR, in [The PR list](#list).

57. **The same shape at every width,** as GitHub has it, not only in a narrow tab: one shape, nothing that changes
    with the width. The cost is two lines per PR in a wide tab, where there was one.
58. **"you · updated 3 hours ago", not GitHub's "opened 3 hours ago" nor "you updated 3 hours ago".** The tab has who
    opened a PR and when it last changed, by anyone, not when it was opened, so the time stands apart from the name.
    The mockup Sean approved read "bcarter updated 3 days ago"; the dot between was put in after, while building.
59. **The dot stays at the left,** where GitHub has its PR icon, so the states still run down the left edge. A title
    or a grey line too long for the tab wraps rather than being cut, so nothing runs off the right edge. Titles are in
    bold and thin lines part the PRs, as on GitHub; there are no comment counts, which the tab does not read.
60. **Commits take GitHub's shape too** (note [521](521-repo-tab.branch-and-commits.md), "Commits").

Calls 61 to 66 were made on 2026-12-28 for the lists after a merge, in [The PR list](#list).

61. **Only `merge` and `update branch`** have the lists read again. The other links write in a chat's box or open the
    browser, and change nothing on GitHub: after them the PR's own page alone is read again, as before.
62. **Whatever became of the action.** The tab isn't told whether a merge was made, was refused or was cancelled in its
    dialog, so after a cancelled one too the lists are read again for half a minute.
63. **What is on screen when the action is over** is read again: a list, another PR's page, or a commit's, since a
    commit that came with the merge says from then on which PR it was. A copy's switches and its Search aren't: they
    are this computer's, and a reading would cut short a switch being changed.
64. **Half a minute.** The tab isn't told when GitHub has caught up. Half a minute is what three readings 10 s apart
    take, as for a PR that GitHub is still working out; what comes later shows by the minute. It ends by the clock: the
    refresh button uses none of it up, and a PR GitHub is still working out at its end has its three readings from then
    on. A list read within it is read again on **← PRs** or **Commits**, however fresh.
65. **A PR's page that says `updating…`** is read again as one whose merge state GitHub is working out; it kept those
    words until the minute. They are the PRs panel's, which looks every 10 s itself, so they can stand for some 20 s
    after GitHub has the new head. A merged PR's page has nothing about to change, and is left to the minute.
66. **Read again, the tab is drawn again only when what it shows reads otherwise,** its words of time ("3 hours ago")
    included: drawing closes an open chooser and drops selected text and the keyboard's place, and the tab now reads
    itself more often. What was unfolded in a PR's text, a bot's release notes say, is found again by its words and,
    of those with the same words, by its place among them.

Call 67 was made on 2026-12-29 for asking for a review from the PRs panel ([note 530](530-prs.design.md), Asking for a
review).

67. **Somebody asked for a review in the PRs panel, or a request taken back there:** the PR's page, or the PR list, is
    read again at once where the repo's tab shows one of them, and once the tab is shown when it is hidden. So the page
    says "waiting for …" too, where it kept "needs human review" for up to a minute. GitHub's list may have it a moment
    late, as after a merge, so the half minute of call 64 holds here too. The panel tells the tab of no other change.

<a id="builder"></a>

## Left to the builder

What the plan for stage 1 settled is under [The builder's calls](#calls), from 24 on. Since then
[note 251](251-skills.packs.md#builder) has settled what is asked here of the workflow choice, but for the command
list, still one for every Claude tab, and [note 241](241-search.across-repos.md) how an index is built on request.
**New Chat Here** and the past chats wait with stage 3.

- The names of the commands stages 2 to 4 add, and what each takes and gives back.
- What a reading of the list costs against GitHub's limit, measured once it is built. A list of 30 PRs with
  everything the rules need is a heavier query than the panel's. *(Measured on 2026-12-29: 17 to 19 of the 5,000
  points an hour, and 6 to 14 as it is read since, [note 530](530-prs.design.md).)*
- Where the choices and the per-window memory are kept, and under which keys.
- How a chat's folder is matched to its checkout: by git's own answer for the folder, or by the paths.
- Restarting a chat's process on a switch, as tested with a model, or switching the running process, as tested on
  the command list only. The first is the way Perch already works. The second keeps what the chat left running in
  the background.
- How the editor's words reach the agent: the two ways under [The switch on the chat](#switch).
- How Perch reads what a process loaded: from its command list, or from the plugins a process names when it is
  asked to load them again.
- How Perch learns which workflows are installed: Claude Code's own `plugin list --json`, or its record on disk.
- Keeping the command list per tab, read when the tab opens. Today one list serves every Claude tab of a window, for
  the pill and for the slash menu; chats with different workflows need their own. Also whether the process that gave
  the list is kept for the tab's first message or stopped.
- How an index is built on request, and how the line follows it.
- The entry skill a switch-on names. Trivialpowers calls its own `using-superpowers`, and Superpowers is expected to
  (not checked here); a plugin without one gets words that only say it is on.
- The icon of **New Chat Here**.

<a id="stages"></a>

## Stages

Each stage can be planned, built, checked and merged on its own. They go in this order:

1. **The panel and the PRs.** The panel's button; the repo's tab with its header; the list; the PR page; the line
   click in the PRs panel, which finds out at the click whether the Repos part is there. Parts: Repos, PRs. Until
   stage 2 a repo's tab has no row of links (it got one the next day, note 521). **Built** 2026-11-28 on this note's
   branch, merged locally into main in `6e555dc1` (2026-11-29) and included in 1.1.18, with no PR. The last
   commit that holds its plan is 22342709d1e44ae26fac1ebbff101f175f281244:
   `git show 2234270:docs/superpowers/plans/2026-11-28-repo-panel-stage-1.md`.
2. **Settings: search by meaning.** The links row and the Settings page with its first section; building an index
   on request. Parts: Repos, Agents. It builds in stage 1's tab. **Replaced** by
   [note 241](241-search.across-repos.md) (2026-12-08), built on `works4`, merged locally into main in `cdf0183` and
   included in 1.1.38: the row of links came with notes [521](521-repo-tab.branch-and-commits.md) and
   [710](710-permissions.per-folder.md) (PRs, Commits, Permissions), and search got a **Search** link of its own on it,
   with switches per workspace and per copy.
3. **A chat in a checkout.** **New Chat Here**; what a chat in another folder shows; the lists of past chats. Parts:
   Repos, Agents. It needs neither of the first two, and can go before them. **Not built** as of 1.1.54.
4. **The workflow.** Replaced by [note 251](251-skills.packs.md), **built** on `works2` and merged locally into main in
   `eea680d` (2026-12-06) and included in 1.1.38: the choice is a skill pack kept with each chat, with the last pick
   the default for new chats, not a choice per checkout. The pill's text and the switch on its card, and telling the
   agent, are in it; a command list per tab is not ([its Still open](251-skills.packs.md#open), "One slash menu for
   every Claude tab"). Originally: the checkout's choice in Settings; new chats starting with it.
   Parts: Agents, Repos.

<a id="open"></a>

## Still open

| What | Why it is open |
| --- | --- |
| Superpowers itself | Not installed on this machine, so untried: its name in Claude Code's list, what its start-up hook does for a resumed chat, and whether it brings agents that change the cached prompt. Stage 4 checks it where it is installed. Since [note 251](251-skills.packs.md#tried) its name in the list is known (`superpowers:<skill>`); its start-up hook on a resumed chat is still untried. |
| A switch-on in the middle of a chat | Seen to work for one request. How well a chat follows a workflow it was given late is not known. Its skills could be called; whether the chat was also handed the list of them was not looked at. |
| How the agent is best told | Settled by [note 251](251-skills.packs.md#builder): a block after everything the message sends, cut off when the chat is read back; not run with a model there either. Until then: tried only in front of an ordinary message, which is the way that is out. The two ways left were not tried with a model. |
| Git worktrees | The Repos part finds a copy by its `.git/config`, so a worktree has no line: no **New Chat Here** and no Settings for it, and so no Permissions and no Search page. Its search follows its main checkout's switch, unless it has one of its own (note 241). Lines for a repo's worktrees would be a change to the sidebar's scan and rows. |
| Search for one repository inside a window folder | Done in 1.1.38, [note 241](241-search.across-repos.md): every copy has an index and a switch of its own, wherever it lies, and the search tool takes a repository's name (`repo`). |
| An account with only a VS Code sign-in | No PRs for it. The PRs part could be given VS Code's sign-in as a second source of a token; that changes the bottom panel too. |
| A chat in a checkout outside the window | Done in 1.1.38, note 241: search covers the checkouts of the Repos sidebar's workspaces, whatever folder the window has, and gives the hits of the one the chat works in first. |
| Buttons on the Workspaces rows | Not asked for. A folder there that is a checkout could carry the same two. |
| What Perch puts in front of a message today | The hand-over after a move between Claude and Codex and the records of merged PRs go in front of the user's text. By the code, a slash command in that message then does not start what is sent, and the text in front is not cut off when the chat is read back. Found while this note was checked, and not part of it. The way stage 4 settles on would fit them too. Since 2026-12-03 the records (merged PRs, and the secret check's lines) wait when the message is a slash command, and go with the next one ([note 720](720-secrets.tool-output.md), After use); the hand-over still goes in front. |
| Links back to this note | The READMEs and design notes of the Repos and PRs parts link here, and so does the overview of its range, [note 500](500-repos-and-prs.md), since the notes have an index of their own (2026-12-22). Notes 215 and 511 do not yet. |

<a id="verification"></a>

## How it will be checked

Stage 1 is built and its offline tests pass. Sean has used it in a window since (his remarks of 2026-11-29 and later,
above); the list **In a window** below is not recorded as gone through. What replaced stages 2 and 4 is built, and
notes 241 and 251 say how it was checked; stage 3 is not built. The plan of each stage names its tests; this is what
they have to cover.

- **Stage 1.**
  - The PRs part's tests: a repo's list from a canned answer, each line's state from the rule table; a PR's page
    data; the answer for an account with no gh login, for a refusal and for a used-up limit; that the reason link's
    command does for a tracked PR what the panel's link does, the dialog before a merge included, and nothing for
    one that is not tracked or a link that has changed since the tab drew it.
  - The Repos part's tests: the button and its title, the second coming in stage 2; one tab per repo, also for a
    repo that has no line and for a tab not shown since a reload; what the page draws for a list, a page and each failure; the cap's last line; the reason
    line as the panel has it, with its busy words and its error; the answer to a request that was overtaken is not
    drawn.
  - **PR text:** a description and a comment that carry a script tag, an inline handler, a `javascript:` link and a
    picture from a foreign host are drawn without any of them, and a click on the link reaches the host and is
    refused. A message from the page that names another PR does not make the host act on it.
  - **After a reload:** the tab reads again from the repo's name and the PR's number, with the account it read with
    before. Whatever else a saved state holds is not used, and a name or a number that is not one closes the tab.
    With the PRs part not running the tab says so.
  - The line click: with the Repos part there it opens the tab, read with the account the PR is tracked under. With
    the part off, its command failing, or no tab shown, it does what it does today, also when the part was switched
    off after the window started.
  - **The list as last read** (2026-12-15). The store's own tests (`test/pullLists.test.js`): a list kept and read
    back per account, repo and branch, the five branches and the cap on files, what is refused, a file that does not
    check (one bad list beside good ones too), the modes, a stale temporary file that does not lend its mode, and a
    write that fails part way, which leaves the lists kept before as they were. The page's grey line, today's and
    another day's. The tab's: with nothing kept, "reading…", and the list kept with its titles' secrets hidden; a tab
    opened again, brought back after a reload, on **← PRs** and on a pick draws the list kept, then the new one; a
    failure replaces it; another account's is never drawn; the branch picked for the repo or kept last; a pick before
    the settling ends; a settling that finds no branch; Commits and a PR's page say "reading…", never the list; and
    the part keeping its lists in its storage folder. The four checks that a mutation check of the merged change
    found missing were added on 2026-12-15 on works3, merged locally into main in `a2453637` and included in 1.1.44.
  - **GitHub's shape** (2026-12-16, `test/repoPage.test.js`). A PR: the dot, the title, then the grey line in that
    order, with "you" for the tab's account; no "updated" without a time, no " · " without state words, "on" before
    a date, and the state's words escaped. A commit: its message's first line, then who and when, then the short
    hash; no "committed" without a time, "on" before a date. The grey line is grey. The look was checked in a headless
    browser, narrow and wide, with the page's own code and stylesheet. Nothing lays the page out in the tests, so they
    read the rules in `media/repo.css` that give it: the text column may be narrower than its longest word, the title
    and the grey line wrap and no rule keeps either to one line, the title is bold, the grey line is under the title
    and a commit's title across its line, and a thin line parts two lines. A mutation check of the merged change
    found these untested; they were added on main on 2026-12-16, after the merge.
  - **The lists after a merge** (2026-12-28, `test/repoPanel.test.js`). After `merge` and after `update branch` both
    **← PRs** and **Commits** read again, though read a moment before; after a link that writes in a chat's box, one
    that opens the browser and the second link, neither does. **← PRs** draws the list kept until the new one comes.
    Gone on to the list, to Commits, to another PR or to a commit while it merges, that is read again once it is over;
    a copy's switches and its Search aren't. A list asked for while it merged, and answered last, isn't shown, and one
    read while its dialog stood open for a minute is read again. A link that fails, or whose command has gone with the
    PRs part, is over like any other. While it merges a second click does nothing, and a tab shown again after a minute
    isn't read; a tab closed by then reads nothing more. After a link that changes nothing on GitHub, only the PR's own
    page is read, and only while the tab is still on it.
  - **GitHub a moment late** (2026-12-28, the same test, on a clock that each reading moves on). After either, the list
    in view is read again until the half minute is over, a first answer that fails among them, and then no more; so are
    Commits. The refresh button pressed three times meanwhile uses no reading up, and a `waiting for GitHub` at its end
    is read three times more. The list read last is drawn from memory, and one read within the half minute and gone back
    to after it is read again. A PR's page is read again while it says `updating…`, and a merged one's isn't. A merge,
    and an update whose new head came seconds late, were also tried with real clicks in a VS Code of its own, with a
    made-up GitHub, before the change and after it.
  - **A page read again** (2026-12-28, `test/repoPage.test.js`). With nothing changed it isn't drawn again, and what
    stood beside **Ask** goes all the same. With something changed, what was unfolded stays unfolded, also one of three
    with the same words after a new one has come before them; another PR's page starts with all folded.
- **Stage 2.** The section for a folder of the window, for a checkout inside one, for a checkout outside it, and
  with search not installed; the switch writes the right folder's own setting; **Build again** runs the index for
  that folder alone.
- **Stage 3.** A chat started with a folder runs there; its tab, chip and first line; a chooser closed without
  choosing opens nothing; a folder that is gone opens nothing, and that is said; the lists hold both folders' chats
  and a chosen row resumes in its own folder; a checkout whose folder is gone drops out.
- **Stage 4.**
  - The settings Perch hands a process for each choice, merged with those of a gateway tab.
  - Which choice a chat starts with: in the checkout, in a folder inside it, in a worktree made from it, and in a
    folder that belongs to none; and with the chosen workflow not installed.
  - The pill's three texts, right before a tab's first message, from that tab's own command list. A phase from
    before a switch is not shown. A choice the process did not take up is said and shown.
  - What the agent is told after a switch, in each direction: with an ordinary message, and with a slash command,
    which still runs and still sets the phase. It is not shown as the user's words, live or read back. It is told
    once for several switches, and not at all for a switch there and back, in a chat with no messages, or after
    `/clear`. It is still told when the window was reloaded before the next message.
  - A switch during a turn waits for the turn and for the messages sent behind it. After a switch in an idle chat
    the pill, the card and the slash menu are right before the next message is written.
  - One run against Claude Code itself, of the kind under [What was tried](#tried), for each installed workflow and
    for each way of telling the agent that is still in question.
- **In a window**, at the end of each stage, by the session that drives installs: the pictures of this note, seen.
  For stage 1 also what only a window shows: opening a repo whose tab came back behind another tab; a link in PR
  text, which opens once, not twice; a large PR, for the page's size and the wait; a tab not shown since a reload,
  dragged to another group, which keeps its account.

## Where the rest is

- The Repos sidebar, its rows and its checkouts: [gannet's note](510-repos.design.md) and
  note [511](511-repos.changes.md); using it: [its README](../../parts/repos/README.md).
- The PRs panel, its rules and its links: [its design](530-prs.design.md); using
  it: [its README](../../parts/pull-requests/README.md).
- The workflow pill and its card:
  [note 252](252-skills.workflow-phase.md); the skill pack picked there: [note 251](251-skills.packs.md).
- Search by meaning, its index and its switch:
  [note 240](240-search.codebase-indexing.md), and since 1.1.38 [note 241](241-search.across-repos.md).
- **Ask** on a PR's page: [note 224](224-tab.open-chat.md); **Permissions** in the repo's tab:
  [note 710](710-permissions.per-folder.md#repotab).
- The switch a tab already has, between Claude and Codex:
  [note 222](222-tab.switching-vendors.md).
