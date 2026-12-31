# 131 — The parts' folders, under Agentic Works' name

*(Sean, 2026-12-16: "atm, we have the current team chat or current mail, etc in their separate directories such as
~/chirp. can we put them together?", then "it's not that something was not working. i'm planning to take out chirp,
kestral, etc repos from seanahn owner eventually. so, i dont want agentic-works to have  the names popping up even as
directory names"; to doing it in two changes, the folders first, "you're right"; to the plan, "looks good"; asked
whether an older Agentic Works must keep working beside the new one, "they should both work with different
folders"; to this note, "approve" (2026-12-17).)*
Designed on the branch `folders-under-one-name`, from main at `4367cb00`, under the number 128; numbered 131 when it
was approved, on 2026-12-17, as main had given 128 to the Teams calendar, which is note 313 since. The branch took main
at `fd65521b` the same day.
Built on the branch `folders-under-one-name`, merged locally into main in `6de2a253` and included in 1.1.47. There is no
PR: the branch is merged locally. Its plan is deleted; the plan's last commit is `f32964cb`
(`git show f32964cb:docs/superpowers/plans/2026-12-17-folders-under-one-name.md` reads it). What the build settled,
including where it differs from the plan, is in "Settled for the build", below. A mutation check at the merge found ten
of its rules untested, and their tests were added on main the same day: a list of extensions that can't be read keeps
the old places, each extension it came from counts as older, a dot-folder that is a link is looked in, `aw-secret`, the
MCP filter and the secret hook ask an older version's windows, the Repos part moves the checkouts on its own old shim, a
thing on the record as none is done, no carry-over runs under the test harness, and a code index made for another Python
takes the old models. Its record of what waited on Sean was brought up to date on 2026-12-18, on the branch
`note-131-installs`, merged in `03573d5e`.

## Why

Agentic Works grew out of separate extensions, each with its own repo under Sean's GitHub account: chirp (Teams), jay
(Jira and Confluence), kestrel (pull requests), gannet (repos) and perch (agents). Sean is taking those repos out of
that account, and their names shouldn't stay behind in Agentic Works. The most lasting place they stay is on the
machines it runs on, as the folders its parts write: `~/.chirp`, `~/.jay`, `~/.cache/perch`, `~/.cache/kestrel`,
`~/.local/share/perch`, and three folders named `perch-…` in each Claude config folder. The new version writes none of
them, and they go once nothing older uses them. With them goes the scatter: the six files that say what is in front,
one per kind of item, sit together.

## Two changes; this is the first

1. **This note: what Agentic Works writes on disk.** Every folder and file it makes as it runs, in the home folder, in
   a Claude config folder, in the temp folder, beside a clone or in its storage, is named for Agentic Works.
2. **Later: the names in VS Code and in the code.** The Output panel's logs (chirp, jay, kestrel, Perch); command, view,
   setting and saved-state names (`chirp.signIn`, `jay.refresh`, `perch.main`, `perchAudio.saveRecordings`,
   `gannet.repoTabs.v1`, and Email's `pigeon.*`); the Repos part's `gannet:` addresses; environment variables
   (`PERCH_*`, `KESTREL_MACHINE`); the User-Agent of its requests; a file name in the repo (`bin/gannet-credential.js`);
   the tests' sample repos (`seanahn/perch`); the installer's clean-up of the old `seanahn.*` extensions. Not designed
   here. One thing it must keep: an older version's secret check steps aside inside a tab by `PERCH_SECRET_CHECK_HOST`,
   so the tabs go on setting it while an older version may be installed.

## Goals, non-goals, anti-goals

- **Goals.** The new version writes nothing under an old name, but for one lock while an older version may use it. An
  older Agentic Works beside it, in another kind of VS Code or in a window not yet reloaded, keeps working with the old
  folders, and the new one works with its own. Once nothing older is installed or running, the old folders go. The six
  current files sit side by side.
- **Non-goals.** All of change 2. Teaching an older version anything: it runs as it was released. The notes' history,
  which names the old folders where it tells what was built. `~/.config/agentic-works`, VS Code's own storage and
  `~/.cache/codebase-index` (the code index's own data), which carry no old name.
- **Anti-goals.** Losing what can't be fetched again: which of Jira's mentions, comments and new epics have been seen,
  the secret check's settings and Not a secret list, the merges already noted, an installed code index or voice.
  Deleting a folder that something installed or running still uses, or one whose contents haven't been carried over
  yet. Two checks on one tool call, which note 720 rules out ("exactly one set of Agentic Works entries"). A slower
  start. An old folder left once nothing older is installed or running.

## Where things go

Two homes, by what they hold *(the split is my call; Sean approved the plan)*:

- **`~/.cache/agentic-works/`**: copies of what Microsoft, Atlassian and GitHub hold, which a part writes again when it
  needs them. The six current files sit at its top, and beside them the lists of what needs him, `needs-you.teams` and
  `needs-you.email` (note 630) *(Sean, 2026-12-18)*. The parts' other copies go in `copies/`, where no older version
  writes: an older one keeps Email's and the Repos part's copies in `email/` and `repo-pages/` here.
- **`~/.local/share/agentic-works/`**: what Agentic Works keeps and can't fetch again quickly. Agentic Works' own VS
  Code keeps a folder per flavor here already; a flavor can't be given the name of one of the folders below *(my
  call)*.

| An older version writes | The new version writes | What it is | Written by |
| --- | --- | --- | --- |
| `~/.chirp/current.teams` | `~/.cache/agentic-works/current.teams` | the chat or channel in front | Teams |
| `~/.jay/current.jira` | `~/.cache/agentic-works/current.jira` | the ticket in front | Jira |
| `~/.jay/current.confluence` | `~/.cache/agentic-works/current.confluence` | the page in front | Jira |
| `~/.cache/agentic-works/email/current.email` | `~/.cache/agentic-works/current.email` | the thread in front | Email |
| `~/.cache/agentic-works/repo-pages/current-pr.md` | `~/.cache/agentic-works/current-pr.md` | the PR in front | Repos |
| `~/.cache/agentic-works/repo-pages/current-commit.md` | `~/.cache/agentic-works/current-commit.md` | the commit in front | Repos |
| none; only an unreleased build wrote `~/.chirp/needs-you.teams` | `~/.cache/agentic-works/needs-you.teams` | the list of what needs him (note 630) | Teams |
| none; only an unreleased build wrote `~/.cache/agentic-works/email/needs-you.email` | `~/.cache/agentic-works/needs-you.email` | the list of what needs him (note 630) | Email |
| none | `~/.cache/agentic-works/chat-names.teams` | the names of his chats, for the search skill ([note 242](242-search.everywhere.md#chat-names)) | Teams |
| `~/.chirp/chats/`, `channels/` | `~/.cache/agentic-works/copies/teams/chats/`, `channels/` | each open chat or channel | Teams |
| `~/.jay/issues/`, `pages/`, `cache/` | `~/.cache/agentic-works/copies/jira/issues/`, `pages/`, `cache/` | open tickets and pages; page trees | Jira |
| `~/.cache/agentic-works/email/threads/`, `photos/` | `~/.cache/agentic-works/copies/email/threads/`, `photos/` | open threads; people's photos | Email |
| `~/.cache/agentic-works/repo-pages/<owner>/…` | `~/.cache/agentic-works/copies/repos/<owner>/…` | open PRs' and commits' pages | Repos |
| `.hidden-1` in `~/.chirp`, `~/.jay`, `~/.cache/agentic-works/email/` and `repo-pages/` | `.hidden-1` in each part's folder in `copies/` | a folder's copies were cleared once (note 721) | Teams, Jira, Email, Repos |
| `~/.jay/seen.json` | `~/.local/share/agentic-works/jira/seen.json` | which mentions, comments and new epics have been seen | Jira |
| `~/.jay/refresh.lock` | `~/.local/share/agentic-works/jira/refresh.lock` | one window at a time refreshes a token file | Jira |
| `~/.cache/perch/handoff/` | `~/.cache/agentic-works/handoff/` | chats' handoffs | Agents |
| none; it was never elsewhere | `~/.cache/agentic-works/tldr/` | the folder that the TL;DR runs work in (note 630) | Agents |
| none; it was never elsewhere | `~/.cache/agentic-works/launches/` | a running Claude process's settings, where they hold its key (note 213, *Backend-correct tabs*, 9) | Agents |
| `~/.cache/kestrel/pr-origin.log` | `~/.cache/agentic-works/pr-origin.log` | the PR-origin hook's problems | the hook (note 250, row 7) |
| `~/.local/share/perch/codeindex/`, `voice/` | `~/.local/share/agentic-works/codeindex/`, `voice/` | the code index's and voice's own Python and models | Agents, Audio |
| `~/.local/share/perch/secret-check/` | `~/.local/share/agentic-works/secret-check/` | the secret check's program and settings (note 720) | Agents |
| `~/.local/share/perch/secret-windows/` | `~/.local/share/agentic-works/secret-windows/` | the handles' key, and a socket per window (note 721) | Agents |
| `~/.local/share/perch/copies-open/` | `~/.local/share/agentic-works/copies-open/` | which copies each window has open | Teams, Jira, Email, Repos |
| none; it was never elsewhere | `~/.local/share/agentic-works/windows/` | a socket per window, for the windows to show each other's chats ([note 225](225-tab.other-windows.md)) | Agents |
| `perch-item-claims/`, `perch-noted-merges/`, `perch-open-tabs/` in a Claude config folder | `agentic-works/item-claims/`, `noted-merges/`, `open-tabs/` in it, and two that were never elsewhere: `chat-claims/`, which window runs an agent on a conversation ([note 225](225-tab.other-windows.md#one-agent)), and `merges-to-tell/`, the merged pull requests that a chat is told of with its next message ([note 212](212-agents.features.md#commands-for-other-extensions)) | per Claude config folder: `~/.claude`, each profile's | Agents |
| `perch-images-…`, `chirp-files-…`, `gannet-search-….ignore` in the temp folder; the storage fallback `perch…`; Audio's diagnostic recordings `perch-<time>-<device>.wav` | `agentic-works-images-…`, `agentic-works-files-…`, `agentic-works-search-….ignore`, `agentic-works…`, `agentic-works-<time>-<device>.wav` | short-lived, or kept only when asked for | Agents, Teams, Repos, Audio |
| `<file>.chirp-<pid>.tmp` beside Teams' token file, `<file>.perch-<pid>.tmp` beside the agents part's prices file | `<file>.agentic-works-<pid>.tmp` | a file being written whole | Teams, Agents |
| `<clone>.gannet-partial-<pid>` | `<clone>.agentic-works-partial-<pid>` | a clone being made, beside its folder | Repos |
| `gannet-credential` in Agentic Works' storage | `agentic-works-credential` | the shim git runs to push as a VS Code account | Repos |
| `gannet-<uid>` in the temp folder | `agentic-works-credential-<uid>` | the git helper's sockets, where the storage's path is too long for one | Repos |

## The current files, together

The six files that say what is in front sit side by side at the top of `~/.cache/agentic-works/`, under the names they
have now. Each is written as now: when its item comes to the front in a focused window, with its
`# Brought to the front:` line (note 250). The items skill (`skills/agentic-works-items`) lists them there.

While an older version is installed, it writes its own six where they were. The skill lists those too, as an older
version's, and an agent takes, of a kind's two files, the one with the later `# Brought to the front:` line: the item
the user last brought to the front, in whichever version. That is the rule the skill already has between kinds.

Beside them are the lists of what needs him, `needs-you.teams` and `needs-you.email` (note 630), written as note 630
has them *(Sean, 2026-12-18)*. The skill lists them there, and only there. A build from before this change, never
released, wrote them at `~/.chirp/needs-you.teams` and `~/.cache/agentic-works/email/needs-you.email`. Those lists stay
as last written until the clean-up deletes their folders, so the skill sends no agent to them *(ruling in the build)*.

## Side by side with an older Agentic Works

An older Agentic Works may run beside the new one: in another kind of VS Code on the same machine (Sean's tablet
reaches a `code serve-web` on his machine, which neither `make install` nor the installer updates), or in a window not
yet reloaded after the update ("Reload your local VS Code windows", note 810). Each writes only its own folders: the
older one the old places, the new one the new. While an older one may use them, the new version writes, moves and
deletes nothing in the old places, but for Jira's lock (below).

What the two share is not a folder but something there is one of on the machine. An older version can't be taught to
keep out of the new one's way, so for each, the new version keeps out of the older one's, or keeps one for both:

- **The items skill.** It is one folder, `~/.claude/skills/agentic-works-items/` (and `~/.agents/skills/` for Codex).
  Each version writes its own copy there at its start, when the copy there is still as its record says it left it
  (`~/.config/agentic-works/own-skills.json`, `src/skills.js`). Two versions take turns today: each start puts back its
  own. The new version keeps its record under a new name, begun from the old record so it can still tell its copies
  from the user's edits, and leaves the old record as it was. An older version then finds a copy that isn't as its
  record says, takes it for the user's edit, and leaves it, as it leaves any edited copy. So the new version's skill
  stays, the one that lists both versions' files *(my call)*.
- **The secret check's entries in Claude's `settings.json`** (note 720). Note 720 wants exactly one set of Agentic Works
  entries, and that is the new version's: its test for its own entries knows the older program's path as well as its
  own, so its install takes the older version's out and puts its own in, as an update does today. An older version's
  test doesn't know the new path: at its start it puts its own entries back beside the new ones. The new version takes
  them out again when it next installs: at its next start, or when Claude's `settings.json` changes while it runs.
  Inside a tab both step aside, as now, and the tab's own check runs. *(My call: two checks on one call each rewrite its
  output from the same original, and only one rewrite can be kept.)* Since 2026-12-23 the one set is there only while
  the check is on somewhere ([note 720](720-secrets.tool-output.md#where-it-runs), **Off**); with it off, the older
  version's come out all the same, and the new version's with them.
- **The windows' sockets** (note 721). Each version's windows open their sockets in its own folder. The new version's
  `aw-secret`, `aw-mcp-filter` and output check ask the windows in the new folder and, while the old one is there,
  those in it too; they delete nothing there. A window not yet reloaded shares its kind's storage with the new version,
  whose start rewrites the `aw-secret` and `aw-mcp-filter` there: that window's copies name that `aw-secret`, which so
  still finds its values. The handles' key, carried over, gives a value the same handle in both *(my call)*.
- **The records beside Claude's projects folder**: which sessions each window has open, the claim a window makes while
  it makes an item's chat, and the merges already noted. The new version writes its own (`agentic-works/` in the Claude
  config folder). When it checks whether another window has a session open, is making an item's chat or has noted a
  merge, it reads the older version's records as well as its own. The older version reads only its own *(my call)*.
- **What an agent may read.** The read permissions an agent gets for the copies (`permissions.js`, note 710) and the
  secret check's list of copy folders (`toolSecrets.js`, by which reading someone else's text marks a session) cover an
  older version's copies as well as the new ones while those are there: the items skill may send an agent to one.
- **Jira's refresh lock.** With a sign-in by token file, the user's refresh command runs in one window at a time, held
  by a lock file (`parts/jira/src/auth.js`). Two versions refreshing at once can sign the user out where a refresh token
  changes at each use, so both must see one lock. While `~/.jay` is there, the new version takes the older version's
  lock, `~/.jay/refresh.lock`, as well as its own, around each refresh, made and removed as now. It is the one file the
  new version writes in an old place *(my call)*.
- **The git helper's shim** lives in each kind of VS Code's own storage, and a kind runs one version once its windows
  have reloaded. At each start the new version writes the new shim, and makes every checkout the Repos part knows that
  ran this kind's old shim run the new one, as the Repos part once moved the standalone Gannet's checkouts to its own
  (`repointCheckouts`) *(ruling in the build: the plan moved only the checkouts the Repos part had once moved from the
  standalone extension)*. This kind's old shim is deleted when none of them may still run it, and the older version's
  script it names is gone. Another kind's shim is that kind's.

## The first start: what is carried over

One step in the main extension, at every start, before any part starts (`src/extension.js`, before the parts'
`activate`) *(my call: one place knows every old folder; the parts' code knows only the new places)*. It carries over,
once, the small things the new version can't fetch again. Everything else starts afresh, as on a new machine: a part
writes its copies and current files again as items come to the front.

| What | From | To |
| --- | --- | --- |
| which of Jira's mentions, comments and new epics have been seen | `~/.jay/seen.json` | `~/.local/share/agentic-works/jira/seen.json` |
| the secret check's settings and marks: everything in its folder but the program's files (`check.json`, with the user's level and the Not a secret list; `folders/`; the marks of sessions that read someone else's text) | `~/.local/share/perch/secret-check/` | `~/.local/share/agentic-works/secret-check/` |
| the handles' key, so a value has the same handle in either version | `~/.local/share/perch/secret-windows/handles.key` | `~/.local/share/agentic-works/secret-windows/` |
| the merges already noted, so none is noted again | `perch-noted-merges/` in each Claude config folder | `agentic-works/noted-merges/` in it |

1. The step keeps a record, in the new place, of what it has carried over. A thing on the record is done: a later
   start costs reading the record, and logs nothing.
2. A thing not on it is copied whole under a temporary name beside the new place, linked in, and put on the record.
   Where a window that started at the same moment got there first, that window's copy stays and this one's is dropped.
   A thing the old place doesn't have goes on the record as it is.
3. A copy that fails stays off the record, and the next start tries again. A temporary copy that a start cut short
   left behind is deleted then.
4. The old place is left as it was.
5. The log says once what was carried over.

The record also notes whether the old place had the code index's and voice's Python installed. Their Python isn't
copied: a Python environment holds its own path. Where the old place had one, the part installs it at the new place
after the parts start, without waiting to be asked, as it would when it's missing, and takes the model from the old
place (a hard link where the disk allows) rather than downloading it; voice's is 2 GB *(my call)*. Agentic Works Audio,
which runs voice with its own copy of the agents part's `voice.js`, goes to the new place in the same release.

## When nothing older is left: the clean-up

At each start, after the parts have started, the new version asks whether anything may still use the old places:

- **Installed.** It reads the list of installed extensions (`extensions.json`) in each folder that a kind of VS Code
  keeps them in: an `extensions/` folder directly in one of the home folder's dot-folders (`~/.vscode`,
  `~/.vscode-server`, `~/.cursor`, …), in a folder of `~/.local/share` (`code-server`, or a `code serve-web` data
  folder such as `~/.local/share/code-serve-web`), and in each flavor of Agentic Works' own VS Code. It reads as well
  the list each VS Code profile keeps of its own, in the kind's user data folder. Something older is
  installed if a list names an Agentic Works or Agentic Works Audio older than the first version with the new folders,
  or one of the standalone extensions it grew out of, which wrote these folders too (`seanahn.perch`,
  `seanahn.perch-audio`, `seanahn.chirp`, `seanahn.jay`, `seanahn.jay-spike`, `seanahn.kestrel`,
  `seanahn.kestrel-prs`, `seanahn.gannet`) *(my call)*. An extension's folder that no list names isn't installed, and
  neither is a list's entry whose folder is gone: VS Code runs neither *(my call: until 17 December the plain VS Code's
  list still named `seanahn.kestrel` and `seanahn.jay-spike`, whose folders were gone)*.
- **Running.** A window not yet reloaded runs the older version after a newer one is installed beside it. Such a window
  keeps files that name its process: its open-sessions file (`perch-open-tabs/<pid>.json`, in 1.1.41 as now), its
  socket (`window-<pid>.sock`), its record of the copies it has open. One that names a process still alive, however old
  the file, means an older window may run *(my call: after a sleep, a live window's file is old until its next minute;
  a process id another program has taken only puts the clean-up off)*.

While either holds, nothing is deleted, and the log names what keeps the old places. Otherwise:

1. Entries that still run the old secret check come out of each Claude `settings.json` the new version knows
   (`~/.claude`'s and each profile's), a link judged by the file it points to.
2. The old records in each Claude config folder it knows are deleted.
3. The old places in the table are deleted, but for one that holds something not yet carried over: a thing off the
   record, or the code index's or voice's install until the new place's is complete: one the record names, and both
   while the carry-over's record is missing or can't be read, or has no word on the installs yet.
4. The old secret check's folder stays while a settings file that couldn't be written (read-only, or a link to a file
   it can't write) still runs it: an entry whose program is gone lets every call through.
5. The log says once what went.

## Flows

### 1. The first start of the new version

```
 new window     first-start step      old places         new places          the parts
     |                  |                  |                  |                  |
 1   |-- activate ----->|                  |                  |                  |
 2   |                  |-- on the record? ------------------>|                  |
 3   |                  |<-- not yet -------------------------|                  |
     |                  | [on it: nothing done]               |                  |
 4   |                  |-- read it ------>|                  |                  |
 5   |                  |-- copy, link in, record it -------->|                  |
     |                  | [taken meanwhile: theirs stays, ours dropped]          |
     |                  | [failed: off the record, tried next start]             |
 6   |                  | [log once what came]                |                  |
 7   |                  |-- activate each part --------------------------------->|
 8   |                  |                  |                  |<-- write here ---|
 9   |                  |                  |<-- the models, where installed -----|
10   |                  |                  |                  |<-- its Python ---|
     |                  |                  | [kept, for an older version]        |
```

1. A window of the new version starts Agentic Works.
2. Before any part starts, the step asks of each thing it carries over whether it is on its record.
3. The first time, it isn't. Once it is, nothing is done and nothing is logged.
4. The step reads the old place.
5. It writes a copy beside the new place, links it in, and puts it on the record. Where a window that started at the
   same moment got there first, that window's copy stays and this one's is dropped. A copy that fails stays off the
   record, and the next start tries again.
6. The log says what was carried over.
7. The parts start.
8. They write only to the new places.
9. Where the old place had the code index's or voice's Python installed, the part takes the model from it,
10. and installs the Python at the new place. The old places stay as they were, for an older version that may still
    use them.

### 2. "This ticket", with an older version beside the new one

The old file is `~/.jay/current.jira`; the new file is `~/.cache/agentic-works/current.jira`.

```
 older window (tablet)  old file        new window        new file           agent         items skill
           |                |                |                |                |                |
 1         |                |                |-- B to front ->|                |                |
 2         |-- A to front ->|                |                |                |                |
 3         |                |                |                |                |-- which file ->|
 4         |                |                |                |                |<-- read both --|
 5         |                |                |                |<-- read (B) ---|                |
 6         |                |<-- and read (A), while an older version writes it|                |
           |                |                |                |                | [A later: A]   |
           |                |                |                |                | [no old: B]    |
```

1. A window of the new version brings ticket B to its front and writes the new file.
2. Later, on the tablet, a window of the older version brings ticket A to its front and writes the old file, as it
   always has.
3. An agent of either version is asked about "this ticket", and follows the items skill: the new version's copy, which
   the older version leaves alone.
4. The skill says to read both files and take the one brought to the front later.
5. The agent reads the new file: B.
6. It reads the old file, which an older version still writes: A. A's `# Brought to the front:` line is the later, so
   it takes A, the ticket the user last brought to the front, and says so. Without an older version there is no old
   file, and it takes B.

### 3. The clean-up, once nothing older is left

```
 new window         clean-up       extensions' lists   Claude folders       old places
     |                  |                  |                  |                  |
 1   |-- parts up ----->|                  |                  |                  |
 2   |                  |-- older one? --->|                  |                  |
 3   |                  |<-- none ---------|                  |                  |
     |                  | [one: stop; the log names it]       |                  |
 4   |                  |-- a file naming a live old window? ------------------->|
 5   |                  |<-- none -----------------------------------------------|
     |                  | [one: stop; the log says so; a later start asks again] |
 6   |                  |-- old secret check's entries out -->|                  |
 7   |                  |<-- done; one it can't write: left --|                  |
 8   |                  |-- delete the old records ---------->|                  |
 9   |                  |-- delete the old places ------------------------------>|
     |                  | [not all carried over yet: that place stays]           |
     |                  | [one left at 7: the old secret check's folder stays]   |
10   |                  | [log once what went]                |                  |
```

1. The parts of a window of the new version have started.
2. The clean-up asks each VS Code's list of installed extensions for an older Agentic Works, Agentic Works Audio or old
   standalone extension.
3. None is installed. Had one been, nothing would be deleted, and the log would name it.
4. It looks for a file of an older window that names a process still alive: an open-sessions file in a Claude config
   folder, a socket or a record of copies open in an old place.
5. There is none. Had there been, nothing would be deleted, the log would say so, and a later start would ask again.
6. It takes the entries that still run the old secret check out of each Claude `settings.json` it knows, a link judged
   by the file it points to.
7. A file it can't write is left as it is.
8. It deletes the old records in each Claude config folder.
9. It deletes the old places, but for one that holds something not yet carried over, and the old secret check's folder
   while a file left at step 7 still runs it.
10. The log says once what went.

## Readers, changed with it

- The items skill's table (`skills/agentic-works-items/SKILL.md`): the new files, and an older version's beside them.
- The read permissions an agent gets for the copies (`parts/agents/src/permissions.js`, note 710) and the secret
  check's list of copy folders (`parts/agents/src/toolSecrets.js`): the new folders, and the old ones while they are
  there.
- Each part's own paths: Teams' `chirpDir` (`cacheDir` and `copiesDir` now), Jira's `jayDir` (those two and `dataDir`
  now) and its refresh lock (`auth.js`), Email's and the Repos part's copies and current files, the agents part's
  folders, Agentic Works Audio's `voice.js`; the sign-outs delete their copies at the new places.
- `src/uninstall.js`: the new places, and the old ones only when the clean-up would delete them.
- The READMEs that name the old paths: the root one, and the Teams, Jira and agents parts'. The line they suggest for
  an agent's rules names the items skill, or, for an agent without skills, the new file.
- Where each part's README tells of its folders, and links back here: [agents](../../parts/agents/README.md),
  [Audio](../../parts/agents/audio/README.md), [Teams](../../parts/teams/README.md),
  [Jira](../../parts/jira/README.md), [Email](../../parts/email/README.md),
  [pull requests](../../parts/pull-requests/README.md) and [Repos](../../parts/repos/README.md).
- The notes that say where things are now: 710, 521, 110, 224, 720, 250, 260, 320, 621, 721 and 724, the Jira part's
  410 and 420, the pull requests part's 530, and the Teams and agents parts' notes. What they tell of the past stays as
  it was.

## What waited on Sean

- **His `~/.claude/CLAUDE.md`.** Its lines naming `~/.jay/current.jira`, `~/.jay/current.confluence` and
  `~/.chirp/current.teams`, with "written by jay" and "written by chirp", were his, added by hand (note 250, rows 1 to
  3). The new paths in their place would have sent an agent on the tablet to the other version's item; the items
  skill, which reads both, does what they did. On 18 December they became one line naming the skill, at his word.
- **His copy of the PR-origin hook** (`~/.claude/hooks/pr-origin.js`, put there by hand; note 250, row 7). It wrote
  `~/.cache/kestrel`, and would have made that folder again after the clean-up. On 18 December the new file was copied
  over it, at his word: it writes `~/.cache/agentic-works/pr-origin.log`.
- **What is installed on his machine.** The tablet's `code serve-web` keeps its extensions in
  `~/.local/share/code-serve-web`. On 18 December it had Agentic Works 1.1.46 and Audio 1.0.0; it was updated that
  day to 1.1.47 and Audio 1.0.1, at his word. A 1.1.41 in `~/.vscode-server` that its list doesn't name doesn't count.
  The plain VS Code, unused since November, had the standalone `seanahn.perch` 0.7.51, `seanahn.perch-audio` 0.3.5,
  `seanahn.kestrel` 0.1.0 and `seanahn.jay-spike` 0.0.1; they were uninstalled on 17 December, at his word. The
  folder of a profile it no longer has still listed Agentic Works 1.1.17 and `seanahn.perch-audio` 0.3.5 (Known
  limits): on 18 December the two entries were taken out of its list by hand, VS Code having marked their folders
  obsolete already. One more kind of VS Code, in a dot-folder of his home, had `seanahn.perch-audio` 0.3.5, which
  an extension of his own there packs: on 18 December it was uninstalled alone, after a look at the packs (a pack's
  member goes without the pack).
- **A release of Agentic Works Audio.** Audio 1.0.0 counted as older: it has no `agenticWorksFolders`, and runs voice
  from the old folder. Audio 1.0.1, with the new `voice.js` and the marker, was released with Agentic Works 1.1.47 on
  18 December, and installed that day in both kinds of VS Code that have Audio: the code serve-web, and Agentic Works'
  own VS Code. `make test` doesn't hold back a change to `voice.js` made without a release of Audio; the release check
  (`scripts/audio-release.js`) does.
- **Update an older Agentic Works; don't uninstall it.** Agentic Works brings Claude Code and ChatGPT as a pack
  (`extensionPack`), as `seanahn.perch` did, and VS Code uninstalls a pack's extensions with it. Uninstalling
  `seanahn.perch` took Claude Code, ChatGPT and Codex Audio out of the plain VS Code, and they were installed again.

With these done, a look like the clean-up's found nothing older installed on his machine on 18 December. The clean-up
now waits only while a window runs an older version: one not reloaded since its update.

## Known limits

- From an older version's start until the new version next installs its entries, a tool call made outside the tabs
  runs both checks, and only one's rewrite of its output is kept.
- An older version sees none of the new version's records: in its windows, a chat a new window has open can be opened
  again, and a merge a new window has noted can be noted again.
- In an older version's tab, an agent the items skill sends to a new file reads it under that version's rules: it may
  be asked first, and, as that version doesn't know the file for someone else's text, a send after it isn't asked
  first. Where the older version's own file for that kind is there too, the agent reads it as well, and that read marks
  the session.
- What an older version records after the first start (its settings, its Not a secret list, which mentions, comments
  and new epics it has seen) stays its own. The clean-up deletes it; it isn't merged into the new places.
- Voice's and the code index's Python is installed again at the new place: about 2.6 GB of packages downloaded again
  for voice and 220 MB for the code index. Both installs take disk room while something older is installed.
- The items skill names an older version's files for as long as this version is current; a later release drops them.
- An extension installed where the look doesn't reach (an extensions folder elsewhere), or an older window whose parts
  keep none of the files that name its process, counts as gone. The clean-up then deletes the old places from under
  it, and it makes them again as it needs them, empty: its settings, its Not a secret list and its voice install are
  lost to it. The look doesn't read the profiles' own lists on Windows (`%APPDATA%`), or where `XDG_CONFIG_HOME` moves
  VS Code's user data, so an older version installed only in a profile there counts as gone too.
- The look reads every folder in a kind's `profiles/`, whether or not VS Code still has that profile. A folder left by
  a profile VS Code no longer has, whose list names something older, holds the clean-up until its entries are taken
  out by hand: VS Code can't reach that profile to uninstall them. Sean's plain VS Code had one on 18 December.
- A chat from before may name an old path; an agent that follows it after the clean-up finds nothing there.
- Agentic Works Audio takes no old models: on a remote workspace, where it runs voice itself, it downloads the model
  again.
- A computer that runs only Agentic Works Audio (the laptop that reaches a workspace over Remote-SSH) never runs the
  clean-up. The older Audio's voice install there (`~/.local/share/perch/voice`, several GB) stays until it is deleted
  by hand, once no older Audio is installed there.
- A Claude config folder that VS Code itself is given by `CLAUDE_CONFIG_DIR`, other than `~/.claude` and the
  profiles': its noted merges aren't carried over, and its old records aren't deleted. Its `settings.json` is cleaned.
- In a kind of VS Code whose storage's path is too long for a socket, the git helper's sockets are in the temp folder.
  There, a checkout moved to the new shim gets its token only from a window of the new version: pushing it from a
  window not yet reloaded fails while none is open.
- An install's claim (`install.claim`) is judged live by its process id on this machine. On a home shared between
  machines, or across process id namespaces, a live holder elsewhere looks gone, and its claim is taken over. And three
  windows taking over one claim that isn't live, within microseconds of each other, can leave two of them holding it.
- Going back to an older version after the clean-up: it starts without its old places (its seen marks, its secret
  check's settings and marks). The new version's secret check entries stay in Claude's `settings.json` beside the
  older one's until the new version is installed again, or the entries are removed.

## Settled for the build

*(My calls, 2026-12-17, on writing the plan, which named the code's parts; the rulings made in the build are marked.)*

- **Where the steps live.**
  - The step this note calls the first start is the carry-over, `src/carryOver.js`. (`firstStart` in
    `src/extension.js` is the Get started page's.) It runs synchronously, right before the parts start: VS Code
    restores tabs while they start, so nothing is awaited before them.
  - The look is `src/olderVersions.js`, and the clean-up `src/cleanUp.js`, run once the parts have started and from
    `src/uninstall.js`. `src/places.js` names every old place; nothing else in the main extension does.
  - Under the test harness (`AGENTIC_WORKS_TEST_HARNESS_STRICT_GH`), the carry-over and the clean-up do nothing unless
    a test passes its own, as with the skills' sync.
- **The record** is `~/.local/share/agentic-works/carried-over.json`, written whole, mode 0600. It holds, for each of
  `jira-seen`, `secret-check`, `handles-key` and `noted-merges`, `copied` or `none`; and, for the code index and voice,
  the old place's models folder where the old place had an install.
- **How a thing is copied.**
  - File by file, and only where the new place has none: a file already there stays.
  - Each file is written under a temporary name beside it, `.<name>.carry-<pid>-<n>.tmp`, and linked in. Where the link
    finds a file there, the other window's stays. A temporary file whose process is gone is deleted before the thing is
    copied again; a live one's is left.
  - A thing goes on the record once all its files are in place.
  - Only `ENOENT` and `ENOTDIR` mean a file isn't there. A thing whose file can't be checked otherwise fails, and
    stays off the record until a start can tell; so does `noted-merges` while `~/.config/agentic-works/profiles` is
    there but can't be listed. Where an old install can't be checked, the record has no word on the installs that
    start, which keeps both old installs from the clean-up until each new one is complete *(ruling in the build)*.
  - The secret check's folder is copied but for the program's own files (`FILES` in `secretHookInstall.js`): its
    settings, `folders/`, and the marks in `read/` and `asked/`.
  - The merges already noted are carried, in each Claude config folder, from `perch-noted-merges` to
    `agentic-works/noted-merges`: in `~/.claude`, and in each profile's folder that is a folder, each once by the
    folder it really is. The item goes on the record once every folder's files are in place. On a machine where a
    profile's folder links to `~/.claude`'s entries (`profileFolder.js`), a profile's copy is made where its link to
    `~/.claude`'s `agentic-works` would be; when the profile is next prepared, that copy is merged into `~/.claude`'s,
    and the link comes back *(ruling in the build: the plan carried `~/.claude`'s merges alone, as a profile
    links to them)*.
  - What the carry-over makes is mode 0700 for folders and 0600 for files, the record included. The parts write their
    new places with the modes they use today, and a user's file that is rewritten in place, such as Claude's
    `settings.json`, keeps its own mode *(ruling in the build)*.
- **What is older.**
  - An Agentic Works or Agentic Works Audio is older when its `package.json` lacks `"agenticWorksFolders": 2`, which
    this version's manifests carry (`agentic-works.json`, Audio's `package.json`). One whose `package.json` can't be
    read is older.
  - The standalone extensions are those listed above, and `fennets.perch` and `fennets.perch-audio`.
  - The lists are `extensions/extensions.json` in each of `~/.<x>/`, `~/.local/share/<x>/` and
    `~/.local/share/agentic-works/<x>/`. An entry's folder is its `relativeLocation` beside the list, else its
    `location`. A list that can't be read keeps the old places.
  - Each VS Code profile's own list is read too: `User/profiles/*/extensions.json` in a kind's user data folder
    (`~/.config/<x>/`, `~/Library/Application Support/<x>/`, `~/.<x>/data/`, `~/.local/share/<x>/`,
    `~/.local/share/<x>/data/` or `~/.local/share/agentic-works/<x>/data/`). A profile's entry names its folder in the
    kind's `extensions/` folder, by its `relativeLocation`, else by its `location`. *(Ruling in the build: the plan
    read only `extensions/extensions.json`.)*
  - A folder, list or old place the look can't read counts as older, or as running. The exception: a dot-folder in the
    home folder, or a folder in `~/.local/share` or `~/.local/share/agentic-works`, whose `extensions/` folder can't be
    entered is passed over, as a VS Code can't load extensions from it. A folder that can't be listed still counts as
    older *(ruling in the build)*.
- **What is running**: a live process named by a file in `perch-open-tabs/` (`<pid>.json`) in each Claude config
  folder (a folder reached through several links is read once), `~/.local/share/perch/secret-windows/`
  (`window-<pid>.sock`) or `~/.local/share/perch/copies-open/` (`<part>-<pid>.json`) *(ruling in the build: the plan
  read `~/.claude`'s alone)*. Only `ENOENT` and `ENOTDIR` mean a path isn't there; what can't be told otherwise keeps
  the old places. So `~/.config/agentic-works/profiles`, there but not listable, may hold a running window, as an old
  folder that can't be read may: its profiles' `perch-open-tabs/` can't be found *(ruling in the build)*.
- **The Claude settings files the clean-up knows**: `~/.claude/settings.json`, `$CLAUDE_CONFIG_DIR/settings.json` and
  each profile's, `~/.config/agentic-works/profiles/*/claude/settings.json`, each once by the file it really is. A link
  is written at the file it points to, replaced through a temporary file beside it, so that the link stays.
- **Noticing a change to Claude's `settings.json`.** Each window of the new version looks at its settings file every 5
  seconds (`fs.watchFile`). It installs its entries again only when the file has entries of the older program, or none
  of its own: a Node path other than its own in them isn't a change, or two kinds of VS Code would take turns writing
  theirs. Since 2026-12-23, none of its own counts only while the secret check is on somewhere, as they are out
  otherwise ([note 720](720-secrets.tool-output.md#where-it-runs), **Off**).
- **What the clean-up deletes**: `~/.chirp`, `~/.jay`, `~/.cache/perch`, `~/.cache/kestrel`, `~/.local/share/perch`,
  `~/.cache/agentic-works/email`, `~/.cache/agentic-works/repo-pages`, the three old records in each Claude config
  folder (a link is removed, not followed), and the old own skills' record.
  - It keeps the old place of a thing off the record: `~/.jay` for `jira-seen`, the secret check's folder for
    `secret-check`, the sockets' folder for `handles-key`, and the old noted merges for `noted-merges`.
  - It keeps the old own skills' record while the new one, `own-skills-2.json`, is missing, and the "Kept the old
    folders" line names it *(ruling in the build)*.
  - It keeps the code index's or voice's old folder until the new one has its `installed.json`: one the record names,
    and both while the carry-over's record is missing, can't be read, or has no word on the installs yet *(ruling in
    the build)*. It keeps the old secret check's folder while a settings file it can't write still runs it.
  - Where a check can't tell, it keeps: a new `installed.json` or `own-skills-2.json` that can't be checked counts as
    missing, and the settings files of a profiles folder that can't be listed may still run the old secret check. An
    old place that can't be checked counts as there: its deletion is tried, and logged where it fails *(ruling in the
    build)*.
  - It leaves the temp folder to the system, and looks at nothing once no old place is left.
  - It logs `Kept the old folders: <why>.` at each start while it keeps them, and `Deleted the old folders: <list>.`
    once.
  - A profile's links to the old records are removed by the clean-up itself, as links *(ruling in the build: the plan
    left them to the next preparing of the profile, which removes a link to what is gone)*.
- **The models.**
  - `linkModels(from, to)` in `voice.js`, which Audio's engine copies, makes the folders, hard-links each file (copies
    it where the disk doesn't allow a link), makes each link again with its target, and keeps what is there.
  - An install takes the old place's models right after it makes its models folder, before the download, which then
    finds them.
  - After the parts start, the agents part installs at the new place without asking, once for each of the two, where
    the record names an old install and the new place has none. The status bar shows `Agentic Works: setting up code
    search in its new folder`, or `voice input`. A failed install is logged, and left to the asking, as before. The once
    is counted when the install ends, either way, so an install cut short by a reload is tried again at the next start
    *(ruling in the build)*.
  - An install, asked for or not, holds a claim in its folder, `install.claim`, from before it takes the old models to
    its end, so that two windows, or two kinds of VS Code, don't install into one folder at once, but for a race in
    *Known limits*. While another live window holds it, an install changes nothing and says another window is setting
    it up, and the install without asking isn't counted. A claim whose window is gone, or that hasn't been touched for
    five minutes, is taken over; its holder touches it every minute. In one window, a voice set-up asked for while an
    install runs waits for it *(ruling in the build)*.
  - Agentic Works Audio passes no old models.
- **The own skills' record** is `~/.config/agentic-works/own-skills-2.json`, begun as a copy of `own-skills.json` when
  it is missing.
- **A clone left half made** is `<clone>.agentic-works-partial-<pid>`. The Repos part's clean-up of half-made clones
  knows both names.
- **The git helper's shim.** At each start while this kind's old shim is there, the checkouts the Repos part knows that
  run it are moved to the new one. The old shim is deleted once none of them may still run it and the program it runs
  is gone. A checkout may still run it when it has no sign-in to move with, when moving it failed, or when its helper
  can't be read. The program it runs is the older version's script that the shim names; it is gone once the older
  version has left this kind of VS Code *(ruling in the build)*. *(Deleting it sooner would leave a window not yet
  reloaded making checkouts whose helper is gone.)*
- **Jira's refresh lock**: the new lock first, then `~/.jay/refresh.lock` while `~/.jay` is a folder, released in the
  reverse order. An old lock that can't be made or moved (`EACCES`, `EPERM`, `EROFS` or `ENOTDIR`: a `~/.jay` this user
  can't write) is passed over, as when the folder has gone, and the refresh goes on under the new lock alone: an older
  version can't make its lock there either *(ruling in the build)*.
- **The sockets**: the new version's clients ask the windows in the new folder, then those in the old folder while it
  is there. They delete a dead socket only in the new folder.
- **The records**: a session an older window has open is found in the old open-tabs folder, an item's chat an older
  window is making in the old claims folder, and a merge an older window noted counts as noted. They are read only: a
  gone window's file there is left.
- **An older version's places in the readers** stay in the copies an agent may read (`permissions.js`,
  `toolSecrets.js`) and in the items skill until a later release drops them.
- **The names the table didn't list at first**: the temporary files beside Teams' token file and the prices file, the
  git helper's sockets in the temp folder, and the Email and Repos parts' `.hidden-1`. They are in the table now.
- **The installer** refuses a flavor of Agentic Works' own VS Code whose folder would be named `jira`, `codeindex`,
  `voice`, `secret-check`, `secret-windows`, `copies-open` or `windows`.
- **A guard test**, `test/noOldFolders.test.js`, finds an old folder's name built in the code anywhere but in the files
  that read an older version's places: `src/places.js`; the agents part's secret check install, sockets, records and
  readers; Jira's `auth.js`; and the Repos part's `localRepos.js` and `standalone.js`.
- **Uninstall** removes the six current files, the two lists of what needs him and the secret check's entries of
  either program, then runs the clean-up, which deletes the old places only when nothing older is installed or
  running.
- **The lists of what needs him** (note 630), at the top beside the current files *(Sean, 2026-12-18)*. Teams'
  `createMirror` and Email's `createCopies` take a `listFile` beside their `currentFile`; without one, the list goes
  beside `currentFile` *(ruling in the build)*. A Read of one marks the session, as a Read of a current file does
  (`COPY_FILES` in `toolSecrets.js`), and is a copy's read, which the `mcpRead` row ("Read from Jira, Confluence,
  Teams, …") decides, as it decides `current.teams` (`permissions.js`); at the old places a Read of one asks, as it
  did *(ruling in the build)*. The clean-up never touches them; an unreleased build's lists go with their old folders.
