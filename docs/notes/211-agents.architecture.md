# 211 — Agents: architecture

How Perch is built: the parts and their boundaries, sessions and the
surfaces they show in, state and persistence across reloads, the page
protocol between host and webview, what two windows say to each other,
the two agents, and the model catalogs.

- [Architecture](#211--agents-architecture)
- [Sessions and surfaces](#sessions-and-surfaces)
- [State, replay, and persistence](#state-replay-and-persistence)
- [The page protocol](#the-page-protocol)
- [Between two windows](#between-two-windows)
- [The agents](#the-agents)
- [Model catalogs](#model-catalogs)

## Architecture

```mermaid
flowchart LR
  subgraph UI["Machine the user sits at"]
    direction TB
    P1["Page: editor tab"]
    P2["Page: sidebar view"]
    AUD["Agentic Works Audio<br/>(UI extension)"]
    MIC(("microphone"))
    MIC --> AUD
  end
  subgraph WS["Machine with the workspace"]
    direction TB
    H["perch host<br/>(workspace extension)"]
    CA["Claude Code CLI<br/>one process per tab"]
    CX["codex exec<br/>one process per turn"]
    W["voice/server.py<br/>faster-whisper"]
    F1[("~/.claude")]
    F2[("~/.codex")]
    H --> CA
    H --> CX
    H --> W
    H --- F1
    H --- F2
  end
  P1 <-->|postMessage| H
  P2 <-->|postMessage| H
  H <-->|"commands: _agenticWorks.audio.*"| AUD
  CA --> A1["Anthropic API"]
  CX --> A2["OpenAI API"]
  H -->|"usage endpoint"| A1
```

In a local window both boxes are the same machine. Under Remote-SSH they
are two, and the split between them is what makes dictation possible
([note 212](212-agents.features.md#dictation)).

### Modules

The main modules, in `parts/agents`. `src/` holds more, most of them for
a feature with a note of its own.

| File | Depends on VS Code | Responsibility |
| --- | --- | --- |
| `src/extension.js` | yes | Sessions, surfaces, routing, persistence, commands, the sessions list |
| `src/webview.js` | no | The page: markup, styles, and script, as one template |
| `src/markdown.js` | no | An answer's Markdown, drawn as DOM nodes; written into the page as source |
| `src/fileLinks.js` | no | The files named in a message, as links ([note 220](220-tab.ui.md#files-named)); written into the page as source |
| `src/sessionStore.js` | no | Past sessions, their names, and their transcripts, from the agents' records |
| `src/claudeEnd.js` | no | The end of a Claude session's file, which is all a tab's past needs ([note 281](281-sessions.reading-the-end.md)) |
| `src/trimTranscripts.js` | no | A big old Claude transcript trimmed to its last days, and the dated files that keep the rest ([note 280](280-sessions.trim-transcripts.md)) |
| `src/mergeNotes.js` | no | A pull request that was merged, kept for the chat that made it until its next message; and the model of a chat in which an older version noted one ([note 212](212-agents.features.md#commands-for-other-extensions)) |
| `src/binaries.js` | no | Where the agents' programs are: the SDK's own, or the vendor extension's |
| `src/claudeAgent.js` | no | One Claude Code session through the Agent SDK |
| `src/askRules.js` | no | The user's ask rules in Claude Code's settings, and whether one may have caught a part of a command, which no switch then answers ([note 710](710-permissions.per-folder.md#ask-rules)) |
| `src/gateway.js` | no | The gateway file: reading it, what makes it usable, the environment a tab gets, the template |
| `src/relay.js` | no | The loopback relay between a gateway tab's Claude Code and the gateway: forwards unchanged, reads which model answered |
| `src/codexAgent.js` | no | One Codex thread through the Codex SDK |
| `src/ownGroup.js` | no | A group of its own, in systemd, for each tab's program on Linux ([below](#a-group-for-each-tab-linux)) |
| `src/models.js` | no | Model and slash-command catalogs, read from the agents |
| `src/meter.js` | no | Claude usage, cost, cache lifetime |
| `src/codexMeter.js` | no | ChatGPT plan usage, read from Codex's session files |
| `src/meterHost.js` | yes | Polling, back-off, each sign-in folder's reading, login and sign-out |
| `src/profiles.js` | no | The profile list, the named ways a tab connects ([note 230](230-profiles.how-a-tab-connects.md)) |
| `src/profileStore.js` | no | The list's file, `~/.config/agentic-works/profiles.json`, shared by every window and install |
| `src/profileFolder.js` | no | A Claude sign-in's own folder: its login and account file, links to the rest of `~/.claude` |
| `src/profileLaunch.js` | no | A profile as the settings a Claude or Codex process starts with, and whether it can start now |
| `src/settingsFile.js` | no | A Claude process's settings with a key in them, as a file only the user can read, there while it runs |
| `src/profileUpgrade.js` | no | An earlier version's ways as profiles, and Connect Claude's profile |
| `src/profilePanel.js` | no | Add a Profile and Change…, in Connect Claude's panel |
| `src/profileActions.js` | yes | A profile row's actions on the Connections page: Sign In, Change…, Rename, Remove; and a group's box's |
| `src/profileGroups.js`, `src/profileLabels.js` | no | Groups of profiles ([note 232](232-profiles.groups.md)): which there are and the account a message goes to; and the labels' file |
| `src/limitRefusal.js`, `src/accountMarks.js` | no | What Claude Code says of a usage limit, as a record; and which account is out, until when, for every window |
| `src/groupHost.js` | through `meterHost.js` | What a window knows of its groups, and the actions that make and change one |
| `src/groupWords.js` | no | A group's words: a tab's lines, its accounts' rows, the message that carries a conversation on |
| `src/carryOn.js`, `src/handOver.js`, `src/waiting.js` | no | How a tab goes from one of a group's accounts to another; in the middle of a turn; and its wait while every account is out |
| `src/waitStore.js`, `src/sessionGrants.js` | no | What is queued in a waiting tab, or came back to a tab's own box with no page there to take it, as a file; and what Always allowed for the session, for the next account's process, or the one that Bypass starts |
| `src/chatPicks.js` | no | What was picked for a session, its mode, say, as a file, for the window opened in place of one whose browser went without a word ([Persistence](#persistence)) |
| `src/windowLink.js` | no | The connection between one user's VS Code windows on a machine ([Between two windows](#between-two-windows)): a socket each, one JSON message a line, both hellos, the sign of life |
| `src/otherWindows.js` | handed it | The other windows and the sessions in each: this window's list, sent to them as it changes, and theirs, kept here. Which of them has a conversation, or an item's session, which goes on with a session that two have, and which a shared tab joins to this one |
| `src/windowGroups.js` | no | What another window's group in this one's lists of sessions says: its head, and how each session stands |
| `src/guestPages.js` | handed it | The pages of this window's sessions that other windows show: each is kept like an editor tab's, its panel a stand-in that sends on what the host sets and posts. And, one for each such window, the page of this one's permission switches |
| `src/sharedTabs.js` | handed it | This window's tabs on other windows' sessions: what page and session say to each other passed on, the strip, the way back. And its tabs with their permission switches, and the colour of both kinds (`tabLook`) |
| `src/openHere.js` | no | From such a tab to one of this window's own, and the other way round, with all that is in the box: Open It Here, Show It Here, Open Here Too |
| `src/plainPage.js` | no | The page of such a tab while no window is there to write one: the strip and a box |
| `src/stay.js` | handed it | Which session's tab the user is in, or is back in, and so whether the focus that VS Code gives that tab's page is his ([note 221](221-tab.new-fork-and-copy.md#the-keyboard-in-a-new-tab)) |
| `src/asks.js` | handed it | What a click in a session's page opens in VS Code: here, or in the window that shows the page, which is asked for it. And the ask for a hidden value, in either window |
| `src/fits.js` | no | The checks of what another window sends, field by field |
| `src/chatClaims.js` | no | Which window has a conversation, as a file, so that two never start an agent on one |
| `src/lastRead.js` | no | How a tab's conversation stood when the tab last knew it, and reading it again where another window has written in it |
| `src/itemChats.js` | no | Which session is an item's, a ticket's, say, in VS Code's state; and, as files, the claim on making one and what each window has open ([note 224](224-tab.open-chat.md)) |
| `src/todoList.js` | no | The to-do list at the top of the sidebar, as a file that every window reads ([note 290](290-side-bar.to-do-list.md)) |
| `src/todoHost.js` | no | That list in a window: what the sidebar is told of it, the changes it asks for, the alerts that are due, and the words that wait to be read for a time |
| `src/todoTime.js` | no | When a to-do's words say to alert: what a small model is asked, and the moment that its answer names |
| `src/chatOffer.js` | no | The to-do that a session offers under its last answer, until the next message or its × |
| `src/todoOffer.js` | no | Which answers a small model is asked about for that, what it is asked, and the to-do that its answer makes |
| `src/voice.js` | no | The speech-to-text engine: environment, server process |
| `src/voiceHost.js` | yes | Dictation: recorder to engine to message box |
| `voice/server.py` | n/a | faster-whisper behind JSON lines |
| `audio/src/recorder.js` | no | Microphone capture and device choice |
| `audio/src/extension.js` | yes | Agentic Works Audio's commands |

**A rule the layout enforces:** logic that can be written without the
VS Code API is, and takes its home directory, environment, and
collaborators as parameters. In `src/` only the four files marked "yes"
above load it. Those marked "handed it", and a few small ones, get it as
a parameter too, and in a test a stand-in for it. That is why most of the
behaviour is tested against throwaway directories and stand-in processes
with no editor running.

### Dependencies

| Package | Version | Why |
| --- | --- | --- |
| `@anthropic-ai/claude-agent-sdk` | `^0.3.321`; the extension ships 0.3.330 | Runs Claude Code. Installed from npm it brings its own CLI (2.1.330; Fable 5.2 needs 2.1.290 or newer, which is what moved it off 0.3.284 on 2026-11-09); packaged, perch uses the Claude Code extension's |
| `@openai/codex-sdk` | `^0.159.0`; the extension ships 0.159.3 | Runs Codex. Installed from npm its dependency brings `codex`; packaged, perch uses the ChatGPT extension's |
| `@picovoice/pvrecorder-node` | `^1.2.9` | Microphone capture, in Agentic Works Audio. Prebuilt for macOS, Linux, Windows |
| `faster-whisper` | 1.1.0 or newer, below 2 | Speech-to-text, in a private Python environment |
| `jsdom` | 29 | Development only: runs the page script in tests |

Both SDKs are ES modules. The extension is CommonJS, so they are loaded
with a dynamic `import()`.

### Multi-root workspaces

The first folder in VS Code's `workspaceFolders` remains the agents'
working directory. For Codex, every other folder is passed to the SDK in
`additionalDirectories`, each a `codex exec --add-dir` argument.
Thus **Workspace** mode keeps its sandbox while granting the Codex session
read/write access to every root in a multi-root VS Code workspace; it is
not silently limited to the first folder. Duplicate folder paths are
removed before the thread starts. A running agent keeps the roots it was
started with, so a workspace-folder change takes effect in a new session.

---

## Sessions and surfaces

A **session** is one tab: one agent, one context. A **surface** is a page
that shows sessions. There are three kinds.

| Surface | Shows | Tab bar | VS Code API |
| --- | --- | --- | --- |
| Editor tab | one session | VS Code's own | `WebviewPanel`, `WebviewPanelSerializer` |
| Sidebar view | every session that lives in the sidebar | perch's own, in the page | `WebviewView` |
| Shared tab | one session of another window ([note 225](225-tab.other-windows.md)) | VS Code's own | `WebviewPanel` of a type of its own, `perch.shared`, and a `WebviewPanelSerializer` for that |

`agents.newTabs` chooses where new tabs open, `editor` by default. A
shared tab is always in an editor.

### A session's pages

A session is in one window, with its agent, its transcript and its queue.
Its **own page** is there too, in an editor tab or in the sidebar. Every
other window of the user's on the machine can show it in a shared tab,
and each of those has a page of its own. So a session can have several
pages at once. It can have none: after a reload VS Code gives a tab its
page only once it is shown.

The window that has the session writes all of its pages, and answers what
they say. The one that shows a shared tab passes on what the two say to
each other ([Between two windows](#between-two-windows)). In the
session's window such a page has an entry of the same shape as an editor
tab's (`src/guestPages.js`). The host sets the title and the icon of its
panel and posts to it as to any other, and what stands in for that panel
sends it on.

In the host a page goes by its `from`: that of an editor tab is its
session's id, that of a page in another window a key that both windows
know it by, and that of the sidebar is null.

**The box is each page's own**: its words, its pictures and the files
added to it. The files are the host's to keep, for its own page with the
session, for one in another window in that page's entry (`boxOf`). What
comes for a box goes to the page that asked for it or wrote it, and to no
other. A message that couldn't go is put back where it was written; if
that page has gone, in the one that took its place; and if there is none,
in the session's own (`putBack`, `backAt`). But where the user has ended a
wait for an account, or a move to another one, what waited goes to the
page where that was clicked, while that is there. The session knows which
one it is for as long as it handles what the page said (`Session.at`, by
`PerchView.heard`). A profile added from a session's list is connected only
later, and names the page again then (`moveToAdded` in
`src/profilePanel.js`).

### Where a click opens what it opens

What a click opens in VS Code opens in the window of the click: a
message, a list to pick from, a file, an address, the microphone. For a
page of this window `uiOf(from)` gives the functions that open it here,
and for a page of another one those that ask that window to
(`src/asks.js`, `here` and `there`). They are taken as the click comes,
and handed down with it as `ui`, as what a click starts can go on long
after it. If the page has gone by then, nothing opens, as if the user had
dismissed it.

What no click caused opens where the session is. The exception is the ask
whether an agent's command may have a hidden value
([note 721](721-secrets.copies.md)): it shows in the window that holds the
value and in each one that a shared tab joins to it, and the first answer
counts (`askSecretUse` in `src/extension.js`, `askJoined` in
`src/otherWindows.js`).

### Why editor tabs

A view docked in a sidebar carries two rows of VS Code's own chrome: the
container icon row and the view title. An extension cannot remove them.
The editor area has neither, so there the tab row is the first line.
This is also how Claude Code's own extension presents its sessions.

### Routing

The host does not assume one page. Each session has a `location`, where
its own page is, and may have pages in other windows besides
(`pagesOf`). Where a message goes depends on what it is:

| Message | Goes to |
| --- | --- |
| A session's events | every page of that session, its own and those in other windows (`sendEvent`) |
| `tabs` | the sidebar gets its sessions; each editor tab and each page in another window gets its one, with `single: true`. A page in another window gets its own mark and its own files there, not those of the session's own page |
| Usage, slash commands | every page (`raw`) |
| The answer to what a page asked, everything recorded as a page gets ready, and what is for a box | that page alone (`postTo`, `sendTo`, `replay`) |
| What became of a queued message that a page took back | the page that asked gets the answer, the session's others hear of it quietly (`sendApart`) |
| `past`, `rules`, `waits`, `windows`, `trim`, `keep`, `todo` | the sidebar alone, whose lists they are |

### Native tab titles

An editor tab cannot draw the status dots that the sidebar's tab bar
does, so status goes in the title, or, for a working tab, in its icon:

| State | Title |
| --- | --- |
| Idle | `fix the flush bug` |
| Working | `fix the flush bug`, its icon moving (`iconWorking`; up to 1.1.21 the title ended in `…`) |
| Permission prompt waiting, tab hidden | `● fix the flush bug` |

A shared tab gets the title and the icon that the session's window says.
Its `●` is its own: it comes with a prompt, and as a turn ends, while the
tab isn't in view in its window, whatever is in view where the session is
(`mark` in `src/guestPages.js`). It goes as the tab is shown with nothing
waiting in it, or as the last prompt is answered, wherever that was. While
nothing reaches the session, the icon stands still (`stillIcon`).

### Closing and moving

Closing an editor tab closes the session and stops its agent. The host
tells that apart from a tab that goes away for another reason, a move
or a shutdown, so that neither closes a session by accident. Closing a
shared tab closes that tab alone: the session goes on in its window.

A tab can be moved between surfaces. The session, its agent, and its
transcript are untouched; only its `location` changes and the new
surface is sent a replay. A shared tab stays in its editor: with one in
front, the commands that move tabs do nothing.

### Locking the editor group

VS Code opens a file from the Explorer in the group last used, which
after a message is the session's. So a group that holds only Perch tabs
is locked, as VS Code locks a terminal's, and the file goes to the group
beside it. Two things lock it. The package's `configurationDefaults` put
the session webview and a shared tab's (`mainThreadWebview-perch.session`
and `mainThreadWebview-perch.shared`) in
`workbench.editor.autoLockGroups`, which VS Code applies when one of the
two is the first tab of a group and there is more than one group. And the
host locks the active group when a session's tab becomes active there
and every tab in it is Perch's (`lockGroup`). The only group is locked
too: VS Code honours a lock there as well, and opens the file in a new
group beside it.

`workbench.action.lockEditorGroup` locks the group VS Code has active
when it runs the command, not the one the host looked at. So the host
locks only when the tab API shows the active group's active tab to be
the panel's own, in the panel's column. A panel is active as soon as it
is made, before VS Code has put it in a group and told the tab API,
which until then calls active the group from before. Up to 1.1.19 the
host locked then, and a Claude tab opened from Get started locked Get
started's group. Closed, that group stayed, empty
(`workbench.editor.closeEmptyGroups` off) and locked, and a Teams chat
opened past it into a third column (Sean, 2026-11-29). A new session's
own group is locked by `autoLockGroups`, or by the host when the tab is
next shown.

So several chats opened beside the editor one after another each get a
group of their own: the first locks its group, and the next goes past
it. The chats that come back as a window starts, because VS Code has no
tab for them, are therefore asked for in one column by its number
(`startColumn`): VS Code opens a tab there whether the group is locked
or not, and makes the group if that is the next column.

VS Code never takes a lock off by itself. A group locked for sessions
that later took files, and then lost its sessions, stayed locked with
only files in it, and a file opened from the Explorer went past it into
a new group (2026-10-14). So the host watches tabs close
(`tabGroups.onDidChangeTabs`). A tab moved to another group is told as an
open there and then a close in the group it left, the closed tab's
`group` being that group. A short while after a Perch tab leaves a group
(`UNLOCK_DELAY_MS`, 150 ms, since a tab that takes the place of another
opens just after the old one closes), the host unlocks the group if it
still has tabs, none of them Perch's, and none of an editor that
`autoLockGroups` locks a group for (a terminal's, by default), whose lock
it may be (`tabsChanged`, `unlockGroups`).

The tab API does not tell whether a group is locked, and
`workbench.action.unlockEditorGroup` is not given a group but a file.
VS Code unlocks the first group, most recently used first and so the
active one first, that has an editor of the file, and the active group if
none has. Before 1.92 it looked only at each group's active editor, and
named the group it found by its place in the window where an id was
wanted, which can be another group (1.90 and 1.91: `editorGroup.index`
passed to `getGroup`). So the host passes a file it has just seen in the
group and open in no other group (either side of a diff counts as open),
or any of its files if the group is the active one. It does nothing
before 1.92, or when the group has no such file. Unlocking a group that
is not locked does nothing.

What is left alone: a group whose every file is open in another group as
well keeps its lock, and so does a locked group left empty
(`workbench.editor.closeEmptyGroups` off), which no file can name. A lock
the user put on such a group by hand is taken off with Perch's, since the
API cannot tell the two apart. `agents.lockGroup` off stops both the
locking and the unlocking; the `autoLockGroups` default stays, as VS
Code's to apply.

### A tab's title

A tab is titled from the start of its first message, until its agent's
record has a title of its own: Claude Code titles a session itself as the
conversation goes on (`ai-title` records), and the sessions list reads the
records. A tab the user has not named takes the record's title when a turn
ends (`getSessionInfo`), and again when the list opens, so a tab and its
row say the same name. Before 2026-10-05 the tab kept its first-message
title and an open session could not be found in the list by the name on
its tab ("review https://github.com/…" on the tab,
"… PR #277" in the list). A name the user gave (`named`,
kept with the tab and written to the record as before) is never replaced.

### Deleting a session

Each row of the sessions list has a bin beside the pencil. It asks first,
in a dialog that waits (a modal one, as few of perch's are: the record
cannot be brought back), and then removes the session by its agent's own
means: the Agent SDK's `deleteSession` for Claude, and
`codex delete --force <id>` for Codex, which takes a UUID only and removes
the rollout with its name (`src/sessionStore.js`, `deleteSession`).
Nothing of either agent's store is touched by perch's own hand. A tab open
on the session is closed first, since its agent would write the record
again; the dialog says so. The list opens again afterwards, without the
row. A session that another window has open, or claims, isn't deleted, nor
asked about: a message says to close it there first (`hasOpen`).

---

## State, replay, and persistence

### The host owns everything

VS Code destroys and recreates a webview whenever a view is moved
between sidebars, and again on reload. A page therefore cannot be trusted
to hold state. The host records every transcript event, the status, the
busy flag, pending permission prompts, and drafts that arrive for a page
that is not there. When a page announces `ready`, it is sent a replay.

This was learned from a bug: the first version announced "ready" once,
so a moved view showed "starting…" forever and lost its transcript.

**Rule:** any new state the page shows must be recorded in the host and
included in the replay, or it will be lost the first time a view moves,
and a page that another window opens later will never have it.

Details that follow from it:

- Streaming deltas are not recorded. The final text covers them.
- A pending permission prompt replays as a prompt. An answered one
  replays as a one-line note, so it cannot be answered twice.
- A session keeps its last 2000 events. Past that the oldest go, but for
  those of what is still open: a card that waits, a message in the queue,
  and one that the running turn has (`cutHistory`, `isOpen`). A page that
  gets ready later needs them. So more than 2000 can be there.
- A page in another window keeps what it sent until its turn has begun:
  the words, the pictures and the files. The session's window has them
  too, but it may go before that. Then they are in the page's box again.

<a id="one-thread"></a>

### One thread for the pages of all chats

The editor tabs of a window's chats are webviews of one type, kept while
they are hidden (`retainContextWhenHidden`). VS Code gives them one
origin, so Chrome runs all of their pages in one process, on one thread,
a new chat's page too. While one page works or waits, the others stand
still.

**Rule:** what comes in goes into the page at once, but it is measured,
and the transcript taken to its end, only in the page's next frame, once
for all that came since the last one. `pin` asks for that and `toEnd`
does it (`src/webview.js`).

Built on works8, from local main at `3c69ec25c`; merged locally into main in `10a1754e` and included in 1.1.63.

This was learned from a bug, too. Sean, 2026-12-30, of the tab that Ask
on a pull request opened: "i clicked the ask button, it came back empty
with no composer", then "actually it came back but took forever". Until
then each event took the transcript to its end as it came in. A scroll
written between two frames waits until Chrome is done with the last one.
In a page in sight that is over at once. But a page that another tab has
just covered gets one frame a second. So an agent that was writing when a
new chat opened in front of it held the new page up by as much as a
second for each event.

Ask on a pull request, in front of a chat of a thousand events that was
still drawing them, in a VS Code of its own (1.148.0) on a computer busy
with other work, ten times each, in turn, 2026-12-30:

| | The new chat's page was there after |
| --- | --- |
| Each event scrolls | 0.4 s three times, 1.1, 1.9, 2.9, 3.4 and 4.4 s, and twice not yet after 12 s |
| Once a frame | 0.4 s eight times, 0.7 and 0.8 s |

In a recording of one that wasn't there after 15 s, the chats' thread
waited 11.2 s for frames, 1.0 s at the longest, each time in a scroll
that an event wrote. With the rule it never did, in three recordings.

Details that follow from it:

- A browser tells of a scroll a frame later, the page's own too. By then
  more can be below than there was, so a transcript that isn't at its end
  hasn't always been taken off it by the user. The page remembers where
  it last had it at its end (`p.at`). While nothing new has come, any
  other place is the user's doing, by whatever means, but for the pixel
  or two that another zoom can round it by. Once something new has come,
  a place further down can be where the end was, and one further up is
  the user's doing only if their hand was on what takes the transcript up
  within the last second (`hand`): the wheel, until it is turned down
  again, a finger, the scrollbar, a key that goes up, or what they type
  in a field in the transcript, as Chrome brings that back into sight.
- So nothing but the user and the page may move a transcript that keeps
  to its end. Three things did, and each made a chat stop following
  though nobody had scrolled:
  - Chrome, which moves it as something above what is in sight goes or
    changes, to keep in place what one reads. That is off at the end
    (`overflow-anchor`), and on for a user who is further up. So what
    gives lines that are there another height by itself has to call
    `pin`, also where no event does it: the ⑂ of a turn's line, which
    comes and goes with the tab's session (`syncForks`), and VS Code's
    fonts, which it writes on the page's root. What the user opens, a
    note's Why, say, doesn't: they read on from there.
  - Chrome again, as what the pointer rests on goes. It looks at once
    what is there now, and lays the page out for that, between two
    frames. A transcript with more room just then, as the turn's working
    line has gone, say, is moved up to its new end, and what comes in
    next is below that. This can't be switched off. It is why the user's
    hand is asked for, and why a click in the transcript isn't one: what
    was clicked on may go next.
  - The message box. To be measured it is at its smallest for a moment,
    and the transcript has its room. `grow` takes note of where that
    left it, and asks for its end again.
- What comes in as the user scrolls away is new below, too: the arrow at
  the transcript's foot has its dot then.
- A message sent, the arrow at the transcript's foot, a tab shown, a note
  with buttons and a transcript given again each take the transcript to
  its end from wherever it is. That holds until the frame that does it,
  even if a last scroll of the user's is told of in between (`goToEnd`).
- A pane that changes size is at its end in the same frame, as a
  `ResizeObserver` is told in the frame itself.
- Whether its box cuts a tool's output, which a click then opens, is
  measured in the frame too. An output that comes while its tab is behind
  another one in the sidebar is measured once that tab is shown. It used
  to be measured as it came, and such a one never got its mark.
- The sidebar's row of tabs keeps the tab in front in sight. That has the
  page laid out, too, and was done for every word of the host's on its
  tabs. It waits for the frame now (`showTab`). The page of an editor tab
  shows no row, and has nothing to do for it.
- An answer that is being written is still drawn again with each of its
  pieces: about 1 ms each, and it waits for nothing. What is put into the
  message box, by the user or by Add to Chat, say, is still measured as
  it is put there.

In a real Chrome, with events of all kinds in random order, a pointer
that goes about and rests, and no scroll of the user's, a transcript came
off its end in all of 24 runs when each event scrolled, and in none of 96
now. With every two of 33 things that can happen, in one frame and with
the page laid out between them, it did so in 19 of 1,089 pairs, and in 2
now: those where the page gets another width in the middle of a frame,
which VS Code doesn't do (2026-12-30).

Not taken *(my calls)*:

| Way | Why not |
| --- | --- |
| A webview type for each chat, so a process for each | VS Code brings a tab back by its type, and an extension names those types in its manifest, beforehand. Each process also takes memory of its own |
| A transcript laid out from its end up (`column-reverse`), which a browser keeps there by itself | Selecting text and the order of all that is in it would change with it |
| The replay in one message | It helps a replay alone. An agent that writes sends its events one by one |

### Persistence

Saved in `workspaceState` under `perch.sessions.v1`: for each session its
id, kind, title, mode, effort, model, IDE-context flag, location, profile,
the **agent's own session id**, and what later features keep with a tab,
such as its topic and its skill pack (`toState` in `src/extension.js` has
them all). The transcript is not saved.

VS Code keeps that state of a window in a browser there. Once the browser
has gone without a word the window runs on, and what is changed in its
sessions from another window is saved nowhere that the window opened in
its place could read. So what the user picks for a session is on the
machine too (`src/chatPicks.js`): in the extension's storage folder,
`picks/<tab id>.json`, the user's alone. It has five things, each with the
time at which it was picked last, 0 for never. `perch.sessions.v1` has
these times as well (`pickedAt`).

| | |
| --- | --- |
| `mode` | `mode`, in the file one for each conversation (`modes`) |
| `name` | `title`, `titled`, `unsaved`, `named` |
| `ide` | `ide` |
| `on` | `profile`, `wayWanted`, `alone`, `chosenOn`, `perBackend`, `model`, `effort`, `fast` |
| `pack` | `pack`, also one picked during a turn, and `packTold` |

Beside them are the session's vendor and its conversation (`kind`,
`resume`). A title that the user didn't give, `unsaved` and `packTold` are
no picks: they are written too, under the old time (`look`). Whatever else
the program changes by itself counts as one, as it sets the same fields:
an effort that goes because the model doesn't take it, say, or a group's
next account.

A mode is picked for one conversation. So `modes` has `{ mode, at }` for
each that one was picked for, by the vendor and the agent's session id:
`claude:<id>`. One picked before the first message is under `claude:`, and
one picked while a /clear is on its way (`clearing`) under
`claude:/clear`, till Claude Code has named the conversation that begins
then. It goes to that one; its time, which is the session's own, tells
which it is. A copy (note 230) goes by the id of the conversation that it
is one of (`copyOf` in the session's `periods`).

While a /clear is on its way the session is still on the conversation
before it, whose turn can be running, in whichever mode is picked. So once
one was picked behind the /clear, `pickedAt` has `before` too,
`{ mode, at }`: the mode of that conversation, which is filed under its own
id if one was ever picked for it. It is the last one picked for it in any
window, or the one picked behind the /clear where the agent may do less in
that. A window that starts again has lost the /clear (`lost` in `newer`),
so the session is in `before` there. Where nothing comes of the /clear, the
mode picked behind it is the session's own. `before` goes only as the window
next saves, which it does as a turn ends and as a queued message is taken
back. So `takePicks` asks whether a /clear is on its way, and leaves it out
where none is.

Only a session that waits for an account has its /clear still as its window
starts again, and stays in the mode for what that brings. Another window
that goes on with the wait has the /clear and that mode too, by the
session's state. The one that lets go is in `before` then, and so is the
next process there (`yields` in `src/extension.js`). What the file has under
`claude:/clear` can be of an earlier /clear, so it counts only where the
agent may do less in it. A mode with more leeway, picked behind the /clear
after the state was saved, isn't taken over.

A session gets the last mode that was picked for its own conversation. The
last one of all for its vendor counts instead where that is newer and the
agent may do less in it without asking (`modeIn`, by `LEEWAY` in
`src/extension.js`). So it is as the user goes to the other vendor
(`switchVendor`), which is no pick (`comes`): the session has the mode that
it had there, kept with its time (`modeAt` in `left`), or the vendor's
default, unless the file has one that counts.

- **It is written** as the window saves its sessions (`persist`), where
  anything in it has changed. What is newer there than here stays. A
  window on the desktop writes none, as its state is on the machine. Nor
  does one that has let go of the session
  ([below](#one-agent-on-a-conversation)), unless a page of another window
  is on it there still: the user can pick in that.
- **It is read** as a window starts, for each session that comes back
  (`restore`); once another window has the session no more, or has ended
  (`hasNow` in `src/otherWindows.js`); and as a page of another window
  comes to it (`open` in `src/guestPages.js`). The last two leave it while
  an agent runs on the session here (`takePicks`). Each of the five is
  taken where it is newer there than here: the mode as above, the others
  only for the same vendor, and of these the name, and what the agent was
  told of its pack, only for the same conversation. Nothing is said of it.
- **It is removed** as the session's tab is closed, unless another window
  has the session too. As a window starts, it removes those of no tab of
  its own that were last written more than 90 days ago.
- What can't be read, or doesn't fit, is left, and logged once: of `modes`
  each one by itself.

The sessions that a window has shared tabs on are in its own
`workspaceState`, under `perch.sharedTabs.v1`: for each its id, title,
vendor, conversation and folder, whether it never had a message, and the
window that has it, by its name, how it is open, and its process. The
last hundred are kept. A record follows what the other window says of the
session, and goes when the user closes the tab. What is typed in the box
isn't kept, and neither is a tab with another window's permission
switches.

On reload a tab resumes by handing that id back to the agent
(`resume` for Claude, `resumeThread` for Codex). The agent has the
conversation on disk. The transcript shown in the tab is read back from
the agent's own record, by `src/sessionStore.js`: the Agent SDK's
`getSessionMessages` for Claude, given the end of the session's file
([note 281](281-sessions.reading-the-end.md)), the rollout file for Codex. The last
thousand entries are shown; a note says how many earlier ones are not.
Until the record has been read, or if it cannot be, the tab says the
earlier transcript is not shown. No tokens are spent on any of this.

A Claude session's record is looked up from the tab's folder, and from
every project folder when it is not found there (`claudeWhere` in
`src/sessionStore.js`). Claude Code moves a session's record into a
worktree's own project folder when the session enters a worktree, and
the Agent SDK finds a session from a folder only among that folder's
records and its repository's worktrees'. The transcript, the title, a
rename, a fork and a delete all look the record up this way
(2026-12-01: [note 215](215-agents.changes.md#moved)).

A tab's name is saved with the tab and also written to the agent's own
record of the session (`renameSession` for Claude; a line appended to
`~/.codex/session_index.jsonl` for Codex), so the vendors' own clients
show the same name. A name given before the first turn is written when
the first turn ends, since the record does not exist before then.

A Claude tab whose process is running names its session through that
process (`ClaudeAgent.rename`, the SDK's `rename_session` control
request), not by writing the transcript from outside. A running Claude
Code process keeps its session's name and writes it to the transcript
again after every turn. A name written from outside lasted until the next
turn, and then the process's own name came back (Sean, 2026-11-29: a fork
renamed `works2` was its old name a turn later). The process that never
heard the name did the opposite harm: it never wrote it again, and the
Agent SDK reads a session's name only from the first and last 64 KB of
its transcript (and a sidecar its `renameSession` does not write). So
the one line slid out of view as the chat grew, and every list showed
the last prompt (the `works` tab). With no process running the name is
written to the record, and the next process starts with it. At the end
of each turn a named tab looks at its record, and gives it the name again
if the record has lost it (`syncTitle`), unless it was renamed elsewhere
since. A name that holds a tab's IDE context block counts as lost, not as
renamed (`claudeTitle` in `src/sessionStore.js`; a `/rename` once sent
with the block made it the name), and every title is read without the block.

Tab counters are saved too. Rebuilding them by counting restored tabs
let a new tab reuse the name of an open one; a test caught that.

### Restoring editor tabs

1. The page of an editor tab calls `setState({ sid })`; that of a shared
   tab, `setState({ sid, n })`, `n` being the number of its last message.
2. After a reload VS Code calls `deserializeWebviewPanel(panel, state)`.
3. The host attaches that panel to the session, or disposes it if the
   session is gone, has moved, or already has a tab.
4. VS Code brings a tab back lazily: one behind another has no page
   until it is shown. After a four-second wait, a session with no page
   is checked against the tabs VS Code still holds (`tabGroups`); only a
   session with no tab at all is given one. The first version opened a
   tab for every session without a page, which duplicated the tabs that
   were merely waiting. One that has taken a newer name than the tab has
   ([above](#persistence)) gets a new tab in its place (`savedTitle`).
5. The tabs given then, shared ones too, open in one column
   (`startColumn`; [why](#locking-the-editor-group)): the one that new
   tabs go to where it has a number, an empty group where there is nothing
   else, and else the next after the last. VS Code shows each as it is
   made. So the session's tab that was in front in that column, own or
   shared, comes to the front again after the last, and the keyboard stays
   where it is (`start`).

A shared tab comes back in the same way, by its record
(`src/sharedTabs.js`, `restore`). It looks for its session in the windows
that are there, and while none has it shows a plain page with a strip and
a box (`src/plainPage.js`). VS Code can bring one back without what its
page had it keep, which says whose tab it is. It is taken then for a
session of its title that has a record and no tab with a page here; where
there is none it is closed. After the four seconds a record with no tab
gets one (`bringBack`), as in step 5.

A tab saved before editor tabs existed has no `location`. It takes the
current setting, which migrates old sidebar tabs on the next reload.

---

## The page protocol

The page and the host exchange plain JSON with `postMessage`. A page in
another window says the same and is told the same, but for what is
[under a heading of its own](#a-page-in-another-window). The tables
leave out a few plain messages (`copy`, `rename`, `openExternal`) and
those of features with a note of their own: files added to a message
([note 223](223-tab.adding-files.md)), the gateway's
budget ([note 231](231-profiles.gateway-budget.md)), skill packs
([note 251](251-skills.packs.md)), permissions
([note 710](710-permissions.per-folder.md)) and the secret check
([note 720](720-secrets.tool-output.md)).

### Page to host

| Type | Fields | Meaning |
| --- | --- | --- |
| `ready` | `zone`; `key` in a page of another window | The page has loaded and wants a replay. `zone` is its screen's time zone, for the days that an answer, or a to-do that an agent leaves, names; of this window's own pages alone ([note 290](290-side-bar.to-do-list.md#asked-for-in-a-chat)). By the key the window that shows it knows whether the page is still its tab's: another may have its place by the time this is heard |
| `send` | `sid`, `text`, and `images`, `chips`; in a page of another window `n`, `paths` and `wantsFront`, and no `chips` | A message, with the images pasted and the ids of the files added to it. Queued if the agent is working. The host answers `sent`, by which the page knows it was taken (2026-12-22: [note 220](220-tab.ui.md#composer)). From a page of another window it has a number, is taken once, and names its files by their paths ([below](#a-page-in-another-window)) |
| `stop` | `sid` | Stop the turn and drop what the host has queued, which is a Codex tab's messages. A message queued in Claude Code runs next (2026-11-28: [note 215](215-agents.changes.md#stop)) |
| `stopTask` | `sid`, `task` | Stop one task in the background, from the list the working line opens: Claude Code's `stop_task`, by the task's id (`stopTask` in `src/claudeAgent.js`). The turn and the other tasks go on, and Stop is as it was. The task carries `stopping` in `background` at once, till Claude Code lists it no more; one Claude Code doesn't stop loses the mark and is said in a warning `note`, in its words, unless it has ended meanwhile. One not listed, or asked again while stopping, is ignored (2026-12-18: [note 215](215-agents.changes.md#one-task)) |
| (with `past`) | `tab`, `skills`, `rules`, `mcp`, `agents`, `commands` | The explorer's other tabs, read from the files by `src/explorer.js`: skills (the company's first, each with a switch; `.claude/skills` of this folder and of those above it in its repository, `~/.claude/skills`, claude.ai's synced `anthropic-skills:`, each enabled plugin's and installed skill pack's `<plugin>:`; and those Codex loads, read by `src/codexSkills.js`), each with `files`, its folder's files (SKILL.md first, at most 200), which the page shows under a ▸ when there is more than one, and, for one under a node, the node (`group`, and `pack` for a skill pack) and its name there (`label`); where there is a Codex home, also who has it (`by`: `claude`, `codex` or both), and one of both Codex's name and file for it (`codex`) (2026-12-26: [note 101](101-agentic-works.md)); rules, the Rules tab's lines, from `src/ruleLines.js`: a heading (`heading`, and `by`: `code` or `AI`) or a line under it (`id`, `name`, `hover`, `whose`, `on` where it has a switch, and `held`, the name of the line it hangs on, while that one is off), sent again alone as `rules` when they change ([note 613](613-needs-you.rule-switches.md)); MCP servers (`.mcp.json`, `~/.claude.json` for the folder and everywhere, plugins', Codex's `config.toml`), by command or address and never env or headers, with a running Claude tab's `mcpServerStatus()` added as `status`; agents (`agents/*.md`) and commands (`commands/**/*.md`, a subfolder a namespace). Each but a rule has `source`, `description`, `file`, and `line` where the file can say; a click is the page's `open` of `file#Lline`. `tab` is the tab last chosen (`explorerTab`, kept in global state) (2026-11-23) |
| `ruleSwitch`, `ruleOpen` | `id`, and `on` for the first | A line of the Rules tab switched on or off: the host writes its setting, or the mark in its rule's file, and sends `rules` again, also when it couldn't. Or its name clicked: the page or the file of its rule opens, or Email's list of the emails picked. The page names the line, never a setting or a file, which the host looks up ([note 613](613-needs-you.rule-switches.md), 2026-12-26) |
| `renamePast` | `key` | A row's ✎: the name asked for in an input box, written to the agent's record (or to the open tab's title, which writes it there; a session that another window has open gets it from that window, or, where that can't be told, not at all), and the list sent again (2026-11-23) |
| `forkPast` | `key`, `title` | A Claude row's ⑂: `forkSession` in `src/sessionStore.js` copies the whole conversation into a new session through the Agent SDK, named `title`, as typed in the row's box, the tab counting as named, else "… (fork)"; it opens in a new tab with the model, effort, mode and profile of the tab open on the original, if one is, and that tab's skill pack, else the one the original was last on; the original is not touched. Codex's SDK cannot fork, so Codex rows have no button (2026-11-23) |
| `openPast`, `pastRefresh` | `key` for the first | The sidebar's list of past sessions: open one (a tab on it, or the tab open on it already, in this window or in another: [note 225](225-tab.other-windows.md)), or read the list again. The host sends the list as `past` (`sessions`: `key`, `kind`, `title`, `when`, `open`, `file`, the transcript's path, and `size`, how big it is and its dated files, both shown when a row is hovered; `failed`: agents whose records could not be read; `trim`: the trimming's `enabled`, `days` and `megabytes`; `waits` and `windows`: as the messages of those names have them, the second only where there is a group to show; and, in the row of a session that another window has open, `elsewhere`, that window's name, `title` being the name of its tab there) when the sidebar is ready, comes into view, or asks, and the sessions alone as `sessions` while they change; the page shows it when the sidebar holds no tab of its own, so that sidebar opens on the sessions to go back to (2026-11-20), the first of the explorer's tabs (2026-11-23). The rows are the Sessions command's, from `listSessions` |
| `openOther` | `pid`, `chat` | A click on a session of another window, in that window's group in a list: its shared tab comes to the front in the window of the click, or, from a shared tab's list, the session's own tab there. Where the other window isn't joined any more, or that own tab was closed since, a message says so |
| `trimChoice`, `trimSettings` | `on` for the first | The switch under that list, which trims big old transcripts, turned on or off: written to the person's own settings. Or its words clicked: the trimming's settings open ([note 280](280-sessions.trim-transcripts.md)) |
| `todo` | `do`: `add`, `copy`, `edit`, `remove`, `put`, `seen` or `bell`; `text`, `id`; with `add` and `edit` the page's `zone`, with `bell` `off`, and with `put` all that the line had, and `before` | The sidebar's to-do list: one added, its words put on the clipboard, changed, taken off, put back by Undo before the one of the id `before`, its pulse stopped, or its bell switched off or on. The host changes the file and sends the list as `todo` (`items`: each line as the file has it, with `rings` while its words pulse; `alerts`, `false` while alerts are switched off; `why`, the reason that words which wait to be read for a time couldn't be; `error`, why the list couldn't be read; and in an answer `copied`, the id of the one now on the clipboard, or `failed`, with `back`, words that couldn't be saved), as it also does when the sidebar is ready or comes into view, when another window changes the file and when an alert is due ([note 290](290-side-bar.to-do-list.md#how-it-works), 2026-12-31) |
| `offer` | `sid`, `do`: `add` or `drop`, `text`, `zone` | The to-do offered under the session's last answer: put on the list, with its alert, or closed by its ×. `text` is the one that was clicked: nothing is done where another has come meanwhile. A page in another window may say so too ([note 290](290-side-bar.to-do-list.md#an-offer-under-an-answer), 2026-12-31) |
| `unqueue` | `sid`, `qid` | Take a queued message back (the × on its bubble) |
| `sideBarNarrow` | `narrow` | The page is at the side bar's minimum width (`true`), or wide again (`false`): read by the shared `sideBarTell` wrapper, not by the host, for Agentic Works to tell a side bar dragged closed from one hidden with Ctrl+B ([note 101](101-agentic-works.md), 2026-12-20). An editor tab's page is never that narrow, so it never says so |
| `permission` | `sid`, `id`, `decision`, and `answers` for a question | `allow`, `always`, or `deny`; `answer` for a question's `answers`. Of two answers from two windows the first counts; `settled` tells every page which that was |
| `setModel`, `setEffort`, `setMode` | `sid`, `value` | A choice from a menu. The model pill's list sends `setChoice` since 2026-12-22; the host still takes the first two |
| `setChoice` | `sid`, `model`, `effort` | A pick in the model pill's list: a model (`""` for default), at one of its efforts (`""` for its default). Checked against the list the page was given, and the tab's process told what changed: the model, the effort, then fast mode where the tab has it on, which a pick leaves as it is on a model that has it ([note 212](212-agents.features.md#the-composer), 2026-12-22) |
| `setFast` | `sid`, `value` | The fast-mode toggle beside the model pill, in a Claude tab: `true` for on, which the host takes only on a model that has fast mode, `false` for off; any other value is ignored. The tab keeps it, its process is told, and turning it on is said in the tab with what it costs ([note 212](212-agents.features.md#the-composer), 2026-12-22) |
| `setIde` | `sid`, `value` | IDE context on or off |
| `setTopic` | `sid`, `topic` | The tab's topic, typed where it shows (a click on it) and saved, with Enter or a click elsewhere, when it changed: kept as typed, its spaces made single, up to 80 characters (a longer one cut after its last whole word within them); nothing clears it. An answer on its way about an earlier message is dropped (`putTopic`; 2026-12-07, note 101) |
| `setProfile` | `sid`, and `id` or `group` | A profile of the tab's vendor, picked in the footer's list: the tab's own, carried to its next process (after a turn that runs) as settings of its own ([note 230](230-profiles.how-a-tab-connects.md)). An account of a group sets the tab to that account; `group`, a group's key, is a pick of its row, and the tab follows it ([note 232](232-profiles.groups.md)). One listed nowhere now is said, and nothing moves |
| `switchVendor` | `sid`, `kind`, `model`, `effort`, `profile`, and `group` or `alone` for a group's rows | Continue the tab on the other vendor, on `profile`, one of that vendor's picked in the footer's list. With `group`, a group's key, its row was picked: the tab follows the group, and `profile` only says whose models the row showed. `alone: true` is the pick of an account's own row in a group, which sets the tab to it ([note 232](232-profiles.groups.md)). `model: null` (a click on the profile's own name) takes the model and effort last used on that profile; `""` is the vendor's default (the submenu's `default` row); an id is that model. `effort: ""` means that model's default (a click on its model row); a contextual effort item sends its explicit value |
| `profileModels` | `sid` (optional), `id` | A profile's submenu has opened in the footer's list, or in the "+" list (with no `sid`: no tab is asked for): the models it runs, loaded if need be and sent in the next `tabs` (`switchTo.byProfile`, and `newTab`) |
| `addProfile` | `sid` | **＋ Add a profile…**: the Add a Profile panel, from this tab, which moves to the profile once it is connected |
| `renameProfile` | `id`, `name` | A profile renamed in the footer's list (its ✎, or F2): judged again on the list as it is, written, and answered with `profileRenamed` ([note 230](230-profiles.how-a-tab-connects.md)) |
| `moveProfile` | `id`, `before` | A profile moved in the footer's list (dragged, or Alt+↑/↓), the company's too: before profile `before`, or last for null. Judged on the list as it is, written, and answered with `profileMoved`; saved, every page's `tabs` carry the order, and the Connections page's rows follow ([note 230](230-profiles.how-a-tab-connects.md), 2026-12-05). An account of a group moves within it: `before` is another of its accounts, or null for last in the group |
| `moveGroup`, `renameGroup` | `key`, and `before` or `name` | A group of profiles ([note 232](232-profiles.groups.md)) moved as one in the footer's list, before profile `before`, or last for null: answered with `profileMoved`. Or renamed there, which changes the label of all its accounts: answered with `groupRenamed` |
| `profileDue` | `id`, `on` | The Due date switch of an account of a group, in the footer's list ([note 232](232-profiles.groups.md#due-date)): answered with `profileDue` |
| `newGroup` | `sid`, `name`, `ids`, `due` | **＋ New group…**'s Create, in tab `sid`: a group of these accounts, in the order ticked, with Due date on for those of them in `due` and off for the others. That tab then follows it, if it is on one of them, and [no other does](232-profiles.groups.md#who-follows). Answered with `groupMade` |
| `noteAction` | `sid`, `action` | A button under a note in the transcript, by its id. A waiting tab's are `groupCancel` and `groupContinue` ([note 232](232-profiles.groups.md)); that of a tab whose conversation another window has is `showHere` or `openHereToo` (`src/openHere.js`) |
| `openConnections` | `sid` | The plug at the end of **＋ Add a profile…**'s row: Agentic Works' Connections page, at that tab's profile row (none for a tab with none, or gone), as the Sessions view's button opens it for the active tab (2026-12-05) |
| `attach` | `sid` | Open the file picker for mentions |
| `new`, `close`, `activate` | `kind` (and `gateway` for a Claude tab on the gateway; `profile`, `model`, `effort` for a tab opened from the "+" list, `group`, a group's key, in place of `profile` for one that follows it, and `name` if one was typed there) or `sid` | Sidebar tab bar |
| `forkAt` | `sid`, `session`, `at`, `title` | A line's ⑂: the conversation up to and including the answer `at` of session `session`, copied into a new tab right after the tab `sid`, named `title`, as typed in the line's box, the tab counting as named, else "… (fork)", with the tab's profile, model, effort, mode and skill pack as they were at the click. Answered with `forkDone` ([note 221](221-tab.new-fork-and-copy.md)) |
| `meterRefresh` | `vendor` | Re-read usage (the usage panel's **refresh**) |
| `subagentUsage` | `sid` | Read a session's usage, thread by thread, Codex's or Claude's (the footer's **sub-agents**); asked again at a turn's end while the table is open, and once behind a replay, which has the end of every turn so far (so is `indexStatus`) |
| `indexStatus` | `sid`, and `totals` | Read codebase search's state: the tab's folder and the window's, each with its switch and its index (the footer's **index**, shown while the tab's `index` is true: a folder is open); asked again at a turn's end and every 5 s while the panel is open. `totals`, sent as the panel opens and at its refresh, asks for the counts over every repository too (since 1.1.50) |
| `searchToggle` | `sid` | Turn codebase search on or off for the machine: the setting in the user's settings (until 1.1.38, for the workspace, where it was set), without the command's message; answered with `indexStatus` |
| `searchFolder`, `searchBack` | `sid`, `root`, and `on` for the first | Turn codebase search on or off for one folder of the panel, in the machine's switches (`~/.config/agentic-works/codebase-search.json`; until 1.1.38, in the folder's own settings), or let its own switch go, so that it follows its workspace or its main checkout; answered with `indexStatus` ([note 241](241-search.across-repos.md)) |
| `searchPause` | `sid` | Pause or resume the indexer, as the status bar's item does (since 1.1.50) |
| `meterLogin` | | Log In under the usage reading: the sign-in profile of the tab it is under, else `~/.claude` |
| `voiceStart`, `voiceStop`, `voiceCancel` | `sid` | Dictation, with the microphone of the window that shows the page |
| `openTicket` | `key`, and `url` for a link | A Jira ticket clicked in a message. A key in its text (no `url`): opened through jay if its project is one jay knows. A link to a ticket of jay's site: opened through jay whatever its project, in the browser when jay cannot ([IDE context](#the-agents)) |
| `openPage` | `url` | A link to a Confluence page of jay's site clicked in a message: opened through jay, in the browser when jay cannot |
| `open` | `target`, and `sid` for a link in a message | A link that names a file, in an answer or in the explorer (`path`, `path#L12`, `path#L12-L20`, `path:12`): a relative one is looked for in the chat's folder, then in this window's (`openTarget` in `src/extension.js`; in this window's alone until 2027-01-01), and opened beside the sessions in the window of the click (`showFile` in `src/asks.js`), as text at its line, or, an image or a PDF, as the Explorer opens it (2026-11-28: [note 215](215-agents.changes.md#links)) |
| `findFiles` | `sid`, `paths` | What reads as a file's path in a tab's messages, each once, at most 500 at a time: which are there? Answered with `foundFiles` ([note 220](220-tab.ui.md#files-named); works10, merged locally into main in `472a15b2` and included in 1.1.58) |

### Host to page

| Type | Fields | Meaning |
| --- | --- | --- |
| `tabs` | `tabs`, `active`, `single`, `profiles`, `newTab`, `groups`, `canGroup` | The sessions this page shows; a tab's `session` is the session it is on now (a line of another hides its ⑂); its `mode` is the mode it is in, and `modeNext`, there only while it works and Bypass waits for its next message, is that ([below](#bypass-in-a-chat-that-runs)); its `models` are the model pill's list, each with its `efforts`, its `defaultEffort`, and `fast` when it has fast mode; its `fast` is its own choice of fast mode and `fastState` how its process says it stands (`on`, `cooldown`, `off`, or `""` when it has not said since the tab last asked it for a change), which the toggle beside the pill draws; `newTab` is `{ [profile id]: models }`, the models the host has for each profile, for the "+" list; a tab's `profile` is the one it is on, with its warning, and its `switchTo` names the other vendor, with `byProfile`, the models of each of that vendor's profiles that are loaded, each with its `efforts` and `defaultEffort`; a tab's `offer` is the to-do offered under its last answer (`text`, and once it is on the list `due`, when it alerts); `profiles` is the footer's list, in the pill's order, the user's; `groups` are the groups of profiles ([note 232](232-profiles.groups.md)), each `key`, `name`, `ids` in the list's order, `due`, those of them with Due date on, `resets`, when the week of each resets, as text, where that is known, `to`, the account a tab that begins to follow it is put on, and `rows`, what each account's row says; `canGroup` are the accounts that can have a label, for New group…, each with the one it has (`label`) and when its week resets, as text (`resets`), either empty for none; a tab's `group` is the one its account is in (`key`, `alone` when set to that account, `short`, the account's name cut short, and `rows`, as they read to that tab), and its `waiting`, `text` and `offered`, says what it waits for, and whether that is the user's Continue |
| `openNewTab` | | Open the "+" list, the list of profiles to start a tab on, at the page's top right: the editor title bar's **+** with a Perch tab in front, or the Sessions view's (2026-12-12). Sent again while the list is open, it closes it |
| `forkDone` | `sid`, `at` | A fork asked for with `forkAt` has ended, done or not, whatever happened (a failed one says why): its line's ⑂ can be pressed again |
| `openProfiles` | `sid` | Open the tab's list of profiles, its **＋ Add a profile…** focused as `caret`, below, gives the box the keyboard: a new tab with no profile, or a message that waits for one (no profile, its profile gone or being removed) |
| `profileRenamed` | `id`, `error` | How a rename went, to the page that asked: `error` empty once saved (the name comes in `tabs`), else why, which the row shows |
| `profileDue` | `id`, `error` | How a Due date switch went, to the page that asked: `error` empty once saved (the group comes in `tabs`), else why, said under that account |
| `groupRenamed`, `groupMade` | `key` for the first, `error` | How a group's rename, or New group…, went, to the page that asked: `error` empty once saved (the group comes in `tabs`), else why, which the row or the form shows |
| `sessions` | `sessions`, `failed`, `waits`, `windows` | The list of past sessions read again, as `past` has it: sent to the sidebar by itself, while that is in view, when a session's record has changed or which tab has it, such as a new chat's first answer begun, or a tab closed. The page draws it in the rows that stand there ([note 215](215-agents.changes.md#sessions-list), 2026-12-31) |
| `waits` | `waits` | Which sessions' tabs wait for an account, and what for, by the row's key in the list of past sessions: sent to the sidebar as that changes, so the list isn't read again ([note 232](232-profiles.groups.md)) |
| `windows` | `windows`, `there` | What the list of past sessions says of the user's other windows ([Between two windows](#between-two-windows)): sent to the sidebar as their sessions change, and each minute where something has changed by then, so the list isn't read again. `windows` has a group for each, in words that the page only draws: `pid`; `said`, the window's name; `head`, which begins with it; `rows`, each with `sid`, `kind`, `title`, `state`, `word`, how it stands, and `since`, when its last turn ended; and `note`, why it has none. `there` has, by the row's key, what that row says of a session of this folder that another window has open and no tab here: `elsewhere`, the window's name, and `title`, the name of its tab there, where one runs it now. The "+" list's two, `recent` and `allSessions`, carry `windows` too, and `elsewhere` in a row, as things stood when the list opened |
| `profileMoved` | `id`, or `key` for a group, `error` | How a move went, to the page that asked: `error` empty once saved (the order comes in `tabs`), else why. Once every move it sent is answered, the page draws the list from the host's, which puts back a move not saved, and says why in that row (2026-12-05) |
| `connectionsPage` | `has` | Whether Agentic Works' Connections page is there (as perch.connectionsPage says): sent when the page is ready, while it is, and whenever it changes; the footer's list shows its plug only then (2026-12-05) |
| `trim` | `trim` | The trimming's settings have changed (`enabled`, `days`, `megabytes`): the row under the list of past sessions is drawn again. Its switch moves only then, so one that couldn't be saved stays as it was ([note 280](280-sessions.trim-transcripts.md)) |
| `event` | `sid`, `ev` | One event for one session: to each of its pages, or to the one that it is for ([Routing](#routing)) |
| `sent` | `sid`, and `n` in a page of another window | A message has been taken, before its agent has it. With `n`: all the page's messages up to that number. It is also what such a page is told first where its script has started anew, so that it counts on from there |
| `frame` | see [below](#the-frames-words) | The words between a page and the window that shows it. The session's own page has eight of them with the host |
| `meter` | `meter`, `codex`, `byProfile`, `cost` | Claude usage (`~/.claude`'s login), ChatGPT plan usage, each sign-in profile's own reading, and the cost reading |
| `indexStatus` | `sid`, `at`, `on`, `usable`, `folders`, `indexing`, `home`, and `meaning`, or `why`, `error` | The answer: `on` is the machine's switch, `usable` whether a Python here can run the search; every folder its `name`, `root`, `kind`, `on` (its switch as it resolves) and `from`, `place` and `back`, which say where that comes from, and, read from the indexes' files by `server.py --status` (nothing is built), `files`, `sections`, `vectors`, `built`, `updating`, `embedding`, `off`, `ignore`, `updated`, `queued`, `paused`, `failed`; `indexing` is what the indexer is doing, which every page is also told as it changes (`indexing`); `home`, the home folder, is for the panel to write it as `~`; `meaning` says whether search by meaning is installed on the Python the server runs on; `totals`, when asked for, the counts over every repository, or null with `totalsWhy`; `why` when no folder is open or no Python can run it, `error` when the read failed |
| `subagentUsage` | `sid`, `at`, and `main`, `subagents`, `prices`, `backend`, or `error` | The answer: each thread's model, effort, turns, tokens, and `cost` at list prices (null, with `unpriced` naming the model, when the table has no price for one it ran on); a sub-agent's `name`, `thread`, `state`, `first`, `last`, and `missing` when its file is not found |
| `commands` | `kind`, `list` | Slash commands |
| `foundFiles` | `sid`, `asked`, `files` | The answer to `findFiles`, to the page that asked: `asked` is its `paths`, `files` the whole path of each one that is a file here. The page links those and leaves the rest as text |
| `linkRules` | `rules` | Which links are jay's, as `jay.linkRules` answers and the host checks it: `{ site, pages, projects }`, its site's origin, whether it shows pages now, and the Jira projects it knows (no site, no pages and no projects without jay). The page links those projects' ticket keys, and takes a plain click on a link to a ticket of the site, or a page while it shows pages ([IDE context](#the-agents)) |

### Event kinds

| Kind | Recorded for replay | Shown as |
| --- | --- | --- |
| `user` | yes | A message bubble, tagged if queued or carrying IDE context. One that a page of another window wrote carries `by`, that page's key, `#` and the message's number there, or 0 for one that has none there, as an answer that goes as a message, or one of the page whose place it took: by it the page knows its own, and lets go of what it kept of it once its turn has begun. A queued one carries `qid`, and an × and a ✎ that each send `unqueue`; the ✎ puts its words back in the box, after whatever is there, once the host answers `ok` (on a tab not in front, into its draft). Queued bubbles keep the transcript's end, as Claude Code's own page keeps them: what the turn goes on to say is drawn above them (the page's `tail`; 2026-12-20, when many queued messages meant scrolling up to see them). A queued one without a `qid` stays where it was sent, as before |
| `dequeued` | no, the `user` it names is changed instead | A turn has taken a queued message up: its bubble is an ordinary one from then on (no × or ✎, not marked queued), where it is: after the lines drawn while it waited, before the ones still waiting. In what is replayed the `user` carries `dequeued: true` and comes where it was queued, before the rest of the turn it waited on; the page keeps it at the end till that turn's line (`result` or `turnEnd`), so it is drawn under the line, as the live page had it, and the line's ⧉ keeps that turn's answer ([note 221](221-tab.new-fork-and-copy.md)). `ends` says how many turns ended while it waited, so the page counts as many lines (2026-12-28). Several that one turn took up stand together before its answer; they have the same number if they were sent during one turn, and 2 and 1 if they were sent during two. One that the turn that ran took up has 0, and stays where it was sent. A turn that ended with no `result` (Codex's program died) isn't counted: a page that gets ready later draws the message above the rest of that turn, where the page that was there has it below the error |
| `unqueued` | no, the `user` it names is removed instead | The answer to `unqueue`, to the page that asked: `ok` and the bubble goes; or not, `why` `taken` (its turn had started: an ordinary bubble, and a line saying so; nothing goes in the box; a second press, on the bubble drawn anew or in another window, is answered so too where the first took the message back, and the page says nothing then) or `unsupported` (a Claude Code that cannot be asked: still queued at the end, without × or ✎, till `dequeued` says its turn has started). The session's other pages hear `ok` with `quiet`, or `dequeued` where it was `taken`, and nothing where it was `unsupported`. Every page hears it `quiet` when Stop dropped the message, the note saying how many, and when it went back in a box; a ✎ pressed on it then puts nothing there |
| `text`, `thinking` | yes | The agent's answer, its reasoning. A `text` with `sub: true` is a sub-agent's: it is never what ⧉ copies |
| `delta` | no | Streaming text in a live bubble |
| `tool_use`, `tool_result` | yes | A tool call with its result beneath. A `tool_use` with `update: true` is the same call said again in full (a Codex web search, on completing): its card is drawn again in place |
| `permission` | yes, becomes a `note` once answered or taken back | Allow, Always, Deny. Deny, and Skip on a question, end the turn (`interrupt` in the answer to Claude Code, `permissionResult` in `src/claudeAgent.js`): without it the model went on working after the refusal and the tab spun until Stop (2026-11-12). They also stop the work in the background, as Stop does: Claude Code is asked to stop before it is given the refusal (`_ask`; 2026-11-28: [note 215](215-agents.changes.md#no)) |
| `question` | yes, becomes `answered` (with nothing answered when taken back) | Claude's `AskUserQuestion`: choices as buttons, a line of your own, one answer for all. With `async: true`, a question Codex asked without waiting (`request_user_input_async`): the card says so, the tab does not wait on it, and the answers go as the next message (queued behind the turn); read back from an earlier session, it is an `answered` with `answers: null`, what was asked and no answer either way |
| `taken_back` | no, the card it names is changed instead | Claude Code no longer waits for the card with this `id`: its turn was stopped while the card was open (`signal` in `_ask`). The tab ends the card's wait with a refusal of its own, which stops nothing, and drops the tab's `●` unless another card waits. The page settles the card where it stands, without buttons: "question taken back", "*Tool*: taken back". Sent only for a card still waiting (2026-12-01: [note 215](215-agents.changes.md#taken)). A restart sends one for each card it refuses, the process that asked them let go (`restart`; 2026-12-22) |
| `settled` | no, the card it names is changed instead | The answer that counted to the card with this `id`, wherever it was given. Every page closes its card and says it: `text` for a `permission` ("Bash: allow, in works (browser)"), `questions` and `answers` for a `question`. `where` is the window it was given in, and empty while only one window shows the session. A page whose own answer came second is set right by it |
| `subagent` | yes, but `waiting` and `usage` are not | Codex: a sub-agent's `started`, `tasked` (a follow-up task), `reported`, `finished`, `interrupted`, a line each (`⤷ name started`); each read from an activity record carries the sub-agent's own `thread`; an end line carries `info`, what its own thread file said of it in the turn it ended in (model, effort, turns, tokens, nickname, every model when more than one), and says it after the words. `waiting`, the root waiting on its sub-agents, is said at the foot; `usage`, read from a sub-agent's own file, goes into the tab's `subagents` and is no line. The tab's `subagents` (working, finished, stopped, and each by name with its reports and its `info` fields once known) is at the foot while the turn runs: a count that opens to a table of them. The turn's `result` carries the same `subagents`, a count under the line that opens to the table |
| `result` | yes | Duration, tokens in, cached, out; through a gateway, `via`: the models that answered the turn's requests, each with a count, and `gatewayCost`, `gatewayCostSoFar`: the gateway's own figures, for the turn and the session, or, where it gives none, `gatewayEstimate`, `gatewayEstimateSoFar`, at the models' list prices; off the gateway, `answered` and `wanted`: the models that answered the turn, as each response named its own, when one is not the model meant ([Model catalogs](#model-catalogs)). The result also carries `at`, the id of the turn's last answer in the agent's record, and `session`, the session it is in: the line's ⑂ and ⧉ ([note 221](221-tab.new-fork-and-copy.md)) |
| `turnEnd` | yes | `at?`, `session?`: a turn's end as read back from the agent's record for a tab (restored after a reload, a session reopened, a fork's tab), which has no `result`. The page draws a line with the icons alone |
| `note`, `error` | yes | A line in the transcript; a note with `level: 'warn'` in the warning colour (Claude Code's notice of a refusal fallback). What is written so far of an answer goes from view at one, until that answer is whole; but at a note with `aside`, which the chat says of itself, it stays, below the note (2026-12-30: [Bypass](#bypass-in-a-chat-that-runs)) |
| `status`, `busy` | latest value only | A working line at the foot of the transcript: what the agent is doing, for how long. It starts with the tab's working icon, the files its editor tab shows while it works (the company's drawing, the window's copy of it; Claude's splash breathing), which the host gives each page with the tab (`toTab()` and `workIcon`, `{ light, dark }` as the page may load them, from `workingFiles`); in the sidebar, the company's file itself. A spinner while it asks, between turns, for a tab whose editor tab spins, and when the file can't be shown. A status that is not idle, working, or ready becomes a `note` |
| `background` | on the tab (`toTab().background`), not in the transcript | Claude's tasks that run on between turns: a command or an agent started in the background, from Claude Code's `background_tasks_changed` (the whole set each time; `ambient` housekeeping left out). Between turns the working line says "In the background: …" with how long the oldest has run, in grey with a slow spinner, and the tab's dot pulses grey; during a turn the line counts them. An editor tab's icon goes on working as in a turn until they are done (`iconWorking`; 2026-12-06, when it went still while only subagents worked). Added 2026-11-19, when a release-gate run went on for minutes after its turn and the tab looked idle. A restart clears them, the process that ran them being gone. Where the line names them (the task, "2 tasks", "1 in the background"), a click opens their list under it, each with how long it has run and a Stop of its own (`stopTask`), which reads Stopping… while the task carries `stopping`; the list closes once none runs. The words that open it and each row are kept as the line is drawn again each second, so a press on them is not lost (`setParts`, `taskList`; 2026-12-18) |
| `fill`, `insert`, `append`, `line` | no, held as a draft if no page | Text into the message box: in place of what is there, at the caret, at the end, or on a line of its own. In a page of another window a `fill` goes on a line of its own too, as messages of its own may be back in that box. An `insert` with `back`, numbers of that page's messages, gives those back: the words come with it, and the page has kept their pictures and files. `back` is with all that comes by itself, on a `fill` too, and is `[]` where none is that page's (below) |
| `caret` | no, held (`focusBox`) if no page | The keyboard to the message box, whose draft stays as it is, once the page has VS Code's focus and has been told that this is the user's (`focused` and `inFront` [below](#the-frames-words); [note 221](221-tab.new-fork-and-copy.md#the-keyboard-in-a-new-tab)) |
| `voice` | no, re-sent on `ready` of the session's own page | The microphone's state, for the page that dictates alone |

A `permission` or `question` card that waits is drawn in the pane's dock,
between the transcript and the message box, and not in the transcript
(`dockIt` in `src/webview.js`; 2026-11-28: [note 215](215-agents.changes.md#dock)). It stays there
until it is answered or taken back, however many turns end meanwhile
(2026-12-22).

Words for the box bring the keyboard with them, also where they have to
wait for a page to be ready (`focusBox`). Those that come by themselves
(`back`), as a message given back does, leave it where it is, unless that
page has it: the user may be typing in another chat (2026-12-29).

What has waited goes to the page right after the replay's `clear`, the
box's pictures with it, before the chat's transcript: a long one takes
the page seconds to draw, and what is typed meanwhile is for the box, and
may be sent (2026-12-29).

Agents emit a few more that the host consumes and does not forward:
`model`, `context`, `responded`, `commands`, `compacting`, `relay` (one
response through the gateway: which model it came from, folded into the
next `result` as `via` and onto the tab as its last model), `usage` (a
response's tokens, which price a gateway's turn at list rates),
`gatewayResolved` (which of a company's addresses answered),
`gatewayRefused` and `loginFailed` (the gateway's key or a sign-in's
login refused: a `note` with the way in, and the message back in the
box; on the gateway, those queued behind it too, `keyRefused`),
`crossed` (Codex: the thread was made on the other provider,
[Codex](#codex)), `fallback` (Claude Code retried a refused response on
another model: a `note`, and the tab's running model,
[Model catalogs](#model-catalogs)), and `fast`
(Claude: how fast mode stands, `state` `on`, `cooldown` or `off` with
Claude Code's reason as `why`; or, with no `state`, a change of the
tab's that Claude Code did not take, `why` `error` with its words as
`text`. Kept on the tab as `fastState` beside its own choice `fast`,
forgotten when the tab asks its process for a change, and a refusal,
or a turn-off not taken, said in a `note`,
[note 212](212-agents.features.md#the-composer)).

Four more are Claude's, for groups of profiles ([note 232](232-profiles.groups.md)):
`limit` (what Claude Code says of a usage limit; one that isn't `allowed`
is shown as the note "rate limit: …"), `refusal` (why the account couldn't
answer, just before the `text` with the words), `granted` (what an Always
allowed) and `mode` (the mode its process is in).

### A page in another window

The page of a shared tab is written where its session is, by the same
`getHtml`, which is told that window's name and the page's key
(`shared`). What it says and what it is told goes through the window that
shows it, as it is. It differs from the session's own page in this:

- It numbers its messages to the agent, from 1 (`n`), and keeps each one,
  with its pictures and files, until its turn has begun. So a message can
  come twice and is taken once, and one that never came is back in the
  box. If its script starts again, as when VS Code moves its tab to a
  window of its own, it counts on.
- It names the files in its box by their paths (`paths`). The host's list
  of them, with ids, is a new one after a break of the connection.
- `wantsFront` on a message asks the window that shows the page for what
  is in front there, which goes along with it.
- It waits 5 s for the word of the window that shows it (`got`), and not
  for `sent`: the session's window may be busy, and has the message all
  the same.
- A band says that it is a remote session and where that runs (`#runs`),
  and a strip what is wrong when nothing reaches it.

What only this window's own pages say comes to nothing from such a page:
`activate` and `close`, and the messages of the sidebar's lists
(`NOT_HERE` in `src/guestPages.js`). So does a message with another
session's `sid`.

#### The frame's words

Between a page and the window that shows it are messages of the type
`frame`, which never go on to the session's window. The session's own
page has `giveBox`, its answer `box`, and `takeBox` too, with its host:
what is in the box goes along by them where a tab of the one kind takes
the place of one of the other (`src/openHere.js`). It has `focused` and
its answer `inFront` as well, `left` and its answer `away`, and
`clicked`. One message can have several of these:

| From | Word | Meaning |
| --- | --- | --- |
| the window | `strip`: `text`, `button` (`id` and `label`, or null) and `held`, or null for none | What the strip says. `held`: nothing can be sent, and no button of the page works but the strip's own, the jump to the transcript's end, and those that take a picture or a file out of the box. Typing does, and so do links |
| | `got`: a number | It has this message of the page's |
| | `taken`: a number, and `waits` | The tab has a window with its session again, after a break or as it goes along to another ([below](#one-agent-on-a-conversation)). That window had taken the page's messages up to this number. Those after it that none had taken are in the box again, but for one with no `got` yet, which goes over the new connection. `waits` has the numbers of those taken that no line shows yet |
| | `gone` | Nothing reaches the session any more, as its window has gone, say, or has closed it; or that window has it no more, and the tab goes along to another. What it had of the page's messages is in the box again, but for the queue of a tab that waits for an account, which is on disk there |
| | `giveBox`: a number | Say what is in the box |
| | `takeBox`: `text` and `shots` | Words and pictures for the box, ahead of what is in it |
| | `caret` | The keyboard goes to the box, at once |
| | `inFront`: a number | The answer to `focused`, by its number: VS Code's focus is the user's, and a text box of the page takes the keyboard. A page whose focus isn't, as he has left its tab, hears nothing |
| | `left`: a number | The user has left its tab for another. The number says how many times he has |
| the page | `box`: `id`, `text`, `shots`, `files`, `caret` | The answer to `giveBox`, by its number: the files by their paths, and whether the box has the keyboard |
| | `did`: an id | The strip's button was pressed |
| | `focused`: a number | It has VS Code's focus, and asks whether that is the user's; the number says how many times it has come (`src/stay.js`, [note 221](221-tab.new-fork-and-copy.md#the-keyboard-in-a-new-tab)). Out of sight it may not keep it (`focusInSight`) |
| | `away`: a number | The answer to `left`, by its number: the page is without VS Code's focus. If its tab is in front from then on, the user is back in it ([note 221](221-tab.new-fork-and-copy.md#the-keyboard-in-a-chat-he-comes-back-to)) |
| | `clicked` | The user has clicked in it, and it hadn't been told that its focus is his |
| | `here` | The plain page's script is there |

The plain page (`src/plainPage.js`), which stands in while no window can
write the real one, knows `strip`, `giveBox`, `takeBox` and `caret`, and
says nothing to anybody but the window that shows it. It takes no
pictures: they wait for the real page.

---

## Between two windows

The Agents parts of one user's VS Code windows on a machine talk to each
other, so that one window can show and drive the sessions of another:
remote sessions, as Sean calls them.
[Note 225](225-tab.other-windows.md) has what the user sees, the design
and its reasons. This is what is between them, as built.

A window that this one has connected to is an *office*; one that has
connected to this one is a *guest*. Every window connects to every other,
so two have two connections, one each way, and each is both to the other.
A guest shows pages of the office's sessions.

### The connection

With `agents.otherWindows.enabled` off a window has none of this
(`src/windowLink.js`).

| | |
| --- | --- |
| The socket | `window-<pid>.sock` in `~/.local/share/agentic-works/windows`. Where that path is too long for a socket it is in `aw-windows-<uid>` in the temp folder. `AW_WINDOWS_DIR` names another folder, for the tests |
| Who may connect | Whoever can open the socket, which is the user alone: the folder has mode 0700 and the socket 0600. A window doesn't use a folder that isn't the user's own, or that others can open (`privateFolder` in `src/secretWindows.js`): it takes part in nothing then, and its log says so. Which of the user's programs connects can't be told ([SECURITY.md](../../SECURITY.md)) |
| Finding the others | The folder is watched, and looked at every 10 s besides. A window connects to each socket there whose process lives |
| A message | One line of JSON: an object with its kind in `t`. A line of over 64 Mi characters ends the connection, so a page's message is measured before it goes (`pass` in `src/sharedTabs.js`) |
| The number | `NUMBER`, 1 now. It goes up only for a change that an older window would misread, one in the frame's words too. Each side's first line is its `hello`, the guest's first, with the number in it. Where the two differ nothing else goes over the connection, and each knows the other's name and version. A side that says no `hello` within 10 s is let go |
| The sign of life | While a guest has a tab on one of an office's sessions it sends `life` every 10 s, and the office says `alive`. One that has said nothing at all from one `life` to the next counts as not answering, until its next line, whatever that is. The office asks for none |
| A slow reader | One that has read nothing for 10 s with over 64 Mi characters waiting for it is let go. Nobody waits for it meanwhile |
| A break | The guest tries again at once, after 0.25, 1 and 5 s, and then as its look at the folder finds the socket. At each try it sees whether the office's process still lives. As a guest connects again, the office ends the connection that it had from it before |

### What goes over it

| From | `t` | Fields | Meaning |
| --- | --- | --- | --- |
| both | `hello` | `number`, `version`, `window`, `how`, `began`, `pid` | Who it is: the connection's number, its Agentic Works, its workspace's or folder's name, how it is open (`desktop`, `browser`, `SSH`, or another remote's own name), when it began (one that doesn't say counts as the first), and its process |
| guest | `life` | | A sign of life, please |
| office | `alive` | | Here it is |
| office | `chats` | `list` | All its sessions, as the guest joins and then as they change, every 250 ms at most. Each row has `sid`; `kind`; `title`; `state`: `waits` (for the user), `working`, `done`, or none; `doneAt`, when its last turn ended, 0 while one runs or where none has since the window opened; `waits`, what a session that waits for an account says; `conversations`, those it is found by, as `claude:<id>` or `codex:<id>`, the one it is on first; `item`, what it is for; and `blank`, whether it never had a message. No more than a thousand rows are taken |
| guest | `open` | `chat`, `page`, `next`, `have`, `puts`, `csp`, `base`, `remotes`, `seen` | A page of session `chat`, please. `page` is the key of the one that the tab had last, or null, and `next` is the key for a new one. `have` is the stamp of the HTML that is in the tab, null for none. `puts` is the number of the last thing that came into the box from the office. `csp` and `base` say what a page may load from in that window and how a file's address begins there, so that the office can write them. `remotes` is the remote that the window is on, for files dropped there. `seen` is as in the message of that name |
| office | `page` | `page`, `same`, `stamp`, `html`, `title`, `icon`, `roots`, `folder`, `known`, `taken`, `waits`, `added`, `missed` | The page, with the key it goes by from now on, `next` or the one it had. `same`: the HTML would be what the tab has, so that page goes on by its own key, and there is no `html`. `stamp` is the SHA-256 of the HTML without its nonce and its key. `roots` are the folders it loads files from, `folder` the session's own. The others are about the page that the tab had: whether the office knows it, the number of the last message taken from it, which of those no line shows yet, the number of the last `add` that came, and what came into the box after `puts` |
| guest | `close` | `page` | The tab is closed, or goes along to another window that has the session |
| office | `ended` | `page` | The session was closed, or isn't there |
| guest | `say` | `page`, `msg`, `front` | What the page said, as it said it. With a message to the agent, `front` is what is in front in the guest's window (`block`, `tag`, `what`, `file`), or null for nothing |
| office | `post` | `page`, `msg`, `put`, `added` | What the host posts to the page. `put` is there with what goes into the box, and is its number. `added` is the number of the last `add` that the page has by this |
| office | `look` | `page`, and `title` or `icon` | A new title or icon: `{ file }`, `{ light, dark }`, or a theme's as `{ theme }` |
| guest | `seen` | `page`, `visible`, `active` | Whether the page is in view in its window, and in front |
| guest | `add` | `page`, `n`, and `files`, or `text` and `how` | Files or words for the page's box, from the window that shows it. `how` is `insert`, `append`, `line` or `fill`, as in [Event kinds](#event-kinds) |
| guest | `do` | `page` or `chat`, `run`, `args` | What the title bar's buttons and the palette's commands do, for the page's session (`RUNS` in `src/guestPages.js`, `doFor`). With `chat`, for a session with or without a tab there: `setTitle`, a new name (`title`), and `tldr`, lines made ahead, to be drawn at its end (`tldr`) |
| office | `ask` | `page`, `id`, `ask`, `args` | Open this in VS Code there, for a click in that page: `message`, `pick`, `input`, `files`, `showFile`, `showText`, `openAddress`, `copy`, `page`, `dictate`, `showChat` (`here` in `src/asks.js`). For a page that isn't open there it counts as dismissed. An address has to be one of the web, or a ticket's key |
| guest | `answer` | `id`, and `value`, `more` or `unknown` | What came of it, or, in `more`, how a dictation goes on. `unknown`: that window has no such ask, and the page says that it needs an update. With none of the three it was dismissed; or the files picked and the words dictated for a session's page went by `add` |
| guest | `open` | `permissions` (true), `next`, `chat`, `csp`, `base` | The page of the office's permission switches, please ([note 710](710-permissions.per-folder.md)), with session `chat` under This tab, or none (null). A guest has one such page, whichever session it was opened from: asked again by the key that it has, it goes on, for `chat` from now on |
| office | `page` | `permissions` (true), `page`, `html`, `title`, `roots` | That page, by the key `next`. It says `ready`, `set` (`row`, `value`) and `place` (`kind`, `path`), and is told its `html`, by `say` and `post` as a session's is. `close` and the office's `ask` are for it too; `seen`, `add`, `do`, `look` and `ended` are not |
| both | `ask` | `page`, `id`, `ask` (`secretUse`), `args` | Ask the user there too whether an agent's command may have a hidden value that this window holds ([note 721](721-secrets.copies.md)): `args` has the dialog's words, `text` and `detail`, of up to 20,000 characters each. Nothing else is asked by a guest: for a page of its that is open at the office, and three at a time |
| both | `answer` | `id`, and `value` or `unknown` | The answer to that: `value` is true for Allow, and false for Deny or a dialog dismissed. Without a `value` the user wasn't asked there, and that counts as no answer |

Each side checks what comes, field by field (`src/fits.js`). A field it
doesn't know is no fault. What doesn't fit, or is of a kind it doesn't
know, is left. So a page's message with a new list in it needs the name of
that field in `LISTS` of `src/guestPages.js`, or it comes to nothing from
a page in another window. The log has a line with the kind or the field,
never with what it says: one for each kind and reason, however often that
comes, while the window is joined. An office's asks and answers have one
each time.

### In the lists of sessions

This window's lists of sessions begin with a group for each window that
it is joined to (`groups` in `src/otherWindows.js`; its words are made in
`src/windowGroups.js`). A session that is this window's own as well isn't
in it: one of the same id, with all the conversations here that it has
there (`isOwn`). A window that has no others gets no group. One of another
number has a line in place of its sessions. Where a connection breaks its
group is held for a second (`HOLD`), and once it is back the sessions of
before stay till the new list has come. The group of a window whose
process has gone goes at once.

Where both windows are on the desktop (`beside`), a session at rest that
the user has here without it isn't in the group either (`isKnown`): one
that the list below has, whose sessions are handed to `groups`, one that
a tab here is on, and one with no message yet. For one at rest that the
list hasn't, such as a chat that has just begun there, the list is read
again (`unlisted`, and `listTheirs` in `src/extension.js`). What is told
to the listeners (`onGroups`) doesn't go by the list: a list that is
read again is sent with the groups made for it.

A session of this folder that another window has open says so in its own
row: by the list of a window that is joined, and by what one that isn't
writes of itself (`openThere`, below). Where a joined one runs it now, the
row has the name of its tab there, and ✎ offers that one. Both are read
each time that the sidebar is told: as a group changes, and every minute
(`sendWindows`). Nothing goes to the page that it was told already. It
changes the rows that are there (`keepNodes`), so that a click on its way,
the keyboard and the scroll keep their place.

A click on such a session goes to a tab of this window's own first, then
to a shared tab that is there (`leadsTo`), then to the window that runs
the conversation, and else to one that ran it before a switch or goes on
in a copy (`where`). Of several, the one that has the claim comes first.
Where only a window that isn't joined has it open, the user is asked
before a tab of this window's own opens on it (`agrees` in
`src/openHere.js`).

### Nothing lost, nothing twice

The connection can break around any message, so what the two sides say of
a page's box has numbers:

| What | Its number | Who keeps it, and until when |
| --- | --- | --- |
| A message to the agent | the page's `n` | The page, until its turn has begun. The office takes each number once, and says the last one with `sent`, and with `page` after a break (`taken`) |
| What the guest's window puts in the box | `n` of `add` | That window, until a `post` says in `added` that the page has it. After a break it sends the ones after `page`'s `added` |
| What comes into the box from the office: words, the answer to ✎, a file | `put` of `post` | The office. The guest says in `open` which was the last (`puts`), and `page` has the words after it (`missed`). Files come with the next `tabs` |

An office knows a page that has gone for ten more minutes: its files, its
mark, its numbers, and the last hundred texts that came for its box. A
page away for longer, or one that another process had, it doesn't know,
and says so (`known`): that page takes back all that it had sent. One
that comes along from a window which still has the session takes back only
what that one hadn't taken: the rest runs on there.

### One agent on a conversation

A window claims a conversation before it starts an agent on it
(`src/chatClaims.js`), so that no two do so unasked, whether or not they
are joined. A claim is a file in `agentic-works/chat-claims`, beside
Claude Code's projects folder, named by the first 24 digits of the
SHA-256 of `claude:<id>` or `codex:<id>`. It says whose it is: `pid`;
`start`, when that process began (`startOf` in `src/itemChats.js`: field
22 of `/proc/<pid>/stat`, '' where that can't be read, as on a Mac);
`window`, `how`, the `kind` and `session`, the tab's `sid`, and `at`,
when it was written.

- It is made only where there is none (`wx`). One that is there is
  changed or removed under a lock beside it, `<claim>.lock<n>`, which has
  `pid`, `start` and `at` too.
- It counts while its window's process lives. Where another has that
  number by now, it doesn't: `start` tells, where it is known of both. One
  of a window that isn't joined counts only while it is under ten minutes
  old too. Each window writes its own again every minute. Where it finds
  one lost, that session's agent ends (`claimLost`).
- It is given back once the tab has closed and its agent has gone, as the
  window closes, and once the tab has that conversation no more.

Every start asks for it. A message, the next queued turn of Codex and a
move to another account do by `mayRun`: where another window has the
conversation, what runs here on it ends, and a note says where it runs.
Another skill pack does by `takeIt`: no process starts then, and nothing
is said, as the next message says why. A wait for an account claims it as
the wait begins, and `ensureAgent` asks for whatever didn't. A window of
an older version claims nothing, so a conversation that it says it has
open counts as claimed, but not while something runs here.
`heldElsewhere` says who has it: `{ said, pid, sid, can }`, with `can` for
whether that session can be shown here. `pid` is 0 while nobody can tell
whose the claim is, as it is just being written; the note has no button
then.

Where the claim is new and the conversation's file isn't as the tab knew
it, another window has written there. The tab reads it again before the
message goes (`src/lastRead.js`), and an agent here on the old copy ends
before that. It does so without a message once another window has a session
of the same id no more, below, or has gone, if the session rests here
(`hasNow` in `src/otherWindows.js`, `LastRead.catchUp`). A message sent
meanwhile waits for that.

Two windows can have the same sessions, by their ids: one whose browser
went without a word, and the one opened in its place. An id alone doesn't
make it the same session, as one of the two can have gone on in another
conversation: the later window has to have every conversation that it has
in the first (`twins`). As the window that began first sends its list, it
lets go of each session that rests there and that the other has too
(`heir`, `yields`). It leaves that one out of what it writes of itself,
below, at once, and gives back an item's claim. Once the session's
process has gone (`lastGone`), the claim on its conversation goes too, and
so does its row in the list: what the process wrote last is there then
for the other to read, and so is what was picked there
([Persistence](#persistence)). All that holds until an agent may run on it
there again (`yielded`, `takeIt`).

A shared tab on such a session goes along (`src/sharedTabs.js`): once its
window has the session no more, to another that has it in the tab's
conversation (`rowOf`, `goesAlong`, `another`, `lose`). Its own window has
it by the id alone, whatever conversation that is in by now. And it goes
to the window whose row is clicked, in whichever conversation the session
is there (`open`). Where the session was let go of, the tab waits while
something is open that its window has asked for it, but for a page and a
notification, and for a second after the answer (`asks`). By then that
window has done what the user said, and the other finds what was picked in
the session's file (`takePicks`).

### Windows that aren't joined

Of a window that this one can't join, as its setting is off, its number
another or its version from before all this, only that is known which it
writes of itself: `open-tabs/<pid>.json`, beside Claude Code's projects
folder, every minute and as it changes
([note 224](224-tab.open-chat.md)). It has the window's process, its
name, how it is open, its tabs but those it has let go of, their Claude
and Codex conversations, that it claims those (`claims`), and whether it
shares them (`sharing`). By it a shared tab says why its session can't be
reached, and a row in a list where its session is open.

### Testing two windows

`parts/agents/test/twoWindows.js` runs two windows or more, each a
process of its own with the host on the stubs, joined by real sockets; a
test can end one and start it again, or have it run on with nothing saved
any more, as after a browser that went without a word (`browserGoes`).
`aloneWindow.js`, beside it, is one window in the test's own process, with
a stand-in for its connection, for what it does with whatever another
says, and when.

---

## The agents

Both agent modules take an `emit` callback and know nothing of VS Code.
They translate the vendor's events into the kinds above.

### Claude

| Aspect | How |
| --- | --- |
| Process | One CLI process per tab, in **streaming-input** mode: `query({ prompt: asyncIterable })` |
| Why one process | Every turn shares the same prompt cache and context |
| Permissions | `canUseTool` calls back on each tool use. The tab's permission switches answer first where they cover it (since 1.1.21: [note 710](710-permissions.per-folder.md)); else the page shows the prompt. "Always" returns the SDK's own suggestions as `updatedPermissions` |
| Mode, model, effort | Live, on the running session: `setPermissionMode`, `setModel`, `applyFlagSettings({ effortLevel })`; but Bypass in a process that was started in another mode, which waits for the next message ([below](#bypass-in-a-chat-that-runs)) |
| Fast mode | `fastMode: true` in the launch settings of a process started with it; live with `applyFlagSettings({ fastMode })` (`setFast`), off first and then on when the process has the flag already, each change sent as it is asked with no wait for the answer before it. How it stands comes back as `fast` events, from `fast_mode_state` on `system`/`init` and each `result`, but for what is said while a change is unanswered, and all that the turn it was asked in says, which is of that turn as it began; a change not taken is one more, with Claude Code's words, and so is its notice that usage credits ran out in a turn, passed on as `off` ([note 212](212-agents.features.md#the-composer), 2026-12-22) |
| Queueing | A message sent mid-turn is pushed with `priority: 'next'` and a `uuid` of perch's. Claude Code queues it. Taken back with `cancel_async_message` by that uuid (`query.cancelAsyncMessage`, implemented in the Agent SDK though this version does not declare it; Claude Code answers whether it still had it), or out of perch's own input stream if not yet handed over. Claude Code stamps the uuids a turn takes up (`user_message_uuids`) on the turn's first messages, which is when a bubble stops being queued |
| Context usage | `getContextUsage()` after each turn |
| Slash commands | `supportedCommands()` |
| Stop | `interrupt()`. It stops the tasks running in the background with the turn, and not a message queued in Claude Code (2026-11-28: [note 215](215-agents.changes.md#stop)) |
| One task in the background | `stopTask(id)`: the `stop_task` request, by the id `background_tasks_changed` gave the task. It answers `{ ok }`, or `{ ok: false, why }`: `unsupported` (no process, or an SDK without the call), `ended` (the process has ended), else Claude Code's own words. `perTaskStopAffordance` is not declared, so Stop is as above (2026-12-18: [note 215](215-agents.changes.md#one-task)) |
| Settings | All sources are loaded, the SDK's default, so the user's `~/.claude/settings.json` applies — under settings of the process's own (`--settings`, which rank above the file) when the tab needs them: a gateway tab's variables (`gatewaySettings`), a Bedrock profile's (`ownBackendSettings`: `CLAUDE_CODE_USE_BEDROCK`, the other clouds off (`cloudSwitches`) and the model slots, with the names that file gives Bedrock (`bedrockNames`), else the machine's exports, none where it exports a gateway or another cloud too (`ownNames`, 2026-12-25); `offGatewaySettings` where the machine pins a gateway), a sign-in's (`signInSettings`) or an Anthropic API key's (`apiKeySettings`: no other token, no `ANTHROPIC_BASE_URL`, no `apiKeyHelper`). The tab's skill pack ([note 251](251-skills.packs.md)) and the company's hooks ([note 820](820-company.hooks.md)) are merged into them (`mergeSettings`). With a key or a token among them (an API key's, a gateway's), the argument is the path of a file that only the user can read, there while the process runs (`src/settingsFile.js`, 2026-12-25: [note 213](213-agents.quality-and-open-work.md), *Backend-correct tabs*, 9) |
| Environment | The extension host's, plus, for a tab on the gateway, the variables of the user's gateway file (`src/gateway.js`) with every cloud off (`CLAUDE_CODE_USE_BEDROCK=0`, `CLAUDE_CODE_USE_VERTEX=0` and the others) unless the file says otherwise, and no key or token but the file's (`gatewayEnv`: `CLAUDE_CODE_OAUTH_TOKEN` blanked, and the key or the token the file doesn't set); and the same variables, the base URL the relay's, as the process's own settings (the SDK's `settings`, Claude Code's `--settings`), which Claude Code applies over `~/.claude/settings.json`, with an `apiKeyHelper` that prints a token the file gives alone, since beside a blank key Claude Code sends one its `/login` saved. So no other key reaches the gateway. Without that a window set to API / Bedrock there sends the tab to Bedrock whatever its environment says, and a key or a token there goes to the gateway in place of its own, since the settings' `env` block is applied over the environment. Every profile's way has its own key, and blanks what it clears, in both, and turns off each cloud it isn't on ([note 230](230-profiles.how-a-tab-connects.md)). The request headers of the machine's own Claude Code (`ANTHROPIC_CUSTOM_HEADERS`) are blanked in both too, but for Bedrock's own on Bedrock, unless its own requests go where the tab's do (`headersOf`, 2026-12-25: [note 213](213-agents.quality-and-open-work.md), *Backend-correct tabs*, 11). A process has these for as long as it runs, so a tab whose gateway file has changed since gets a new one as its next message is sent (`gatewayChanged`, 2026-12-23: [note 101](101-agentic-works.md)), and so does a Bedrock tab when the models named for it have (`namesChanged`, 2026-12-24), a tab on an API key when that key has (`keyChanged`, 2026-12-25), and any Claude tab that would send others of those headers now than its process does (`headersChanged`, 2026-12-25); headers added to that file for the place the tab is on are taken up by the process that runs |
| Relay | On the gateway, `ANTHROPIC_BASE_URL` is a loopback port of perch's (`src/relay.js`), one per process, started before the CLI and stopped with it. Every request is forwarded to the gateway as it came, path prefix kept, token included, and the response streamed back byte for byte; the relay only reads the gateway's `x-litellm-*` headers, which name the deployment that answered, and a 401's or 403's reason, for the tab to say (since 1.1.2). Nothing a model sees changes. A gateway that sets no such header is relayed the same and reports nothing |
| System prompt | The SDK's default, not Claude Code's full prompt: about 6,400 tokens smaller ([note 210](210-agents.purpose.md#token-economy-how-the-reuse-is-achieved)) |
| Questions | `AskUserQuestion` arrives through `canUseTool`; the answers go back as `updatedInput.answers` |
| Images | Pasted images go as base64 `image` blocks before the text |

Claude Code auto-approves a set of read-only shell commands such as
`echo` without prompting. That is the agent's behaviour, not a gap in
perch. A `Write` prompts every time in default mode, unless the tab's
permission switches allow it.

#### Bypass in a chat that runs

Built 2026-12-30 (Sean: "do as you recommend"; works5, merged locally into main in `090ffe5c`
and included in 1.1.63). What is marked *(my call)* is mine.

**What was wrong.** Claude Code decides as it starts whether a process
may ever be in Bypass, and refuses it to any other: "the session was not
launched with --dangerously-skip-permissions". perch gives that flag
(`allowDangerouslySkipPermissions`) to a process that starts in Bypass,
and to one that starts in the middle of a plan and is to go on in it
(`mayBypass`). So Bypass picked in a chat that was started in Ask was
refused each time. The footer said Bypass all the same, and the chat went
on asking until its process was started anew for another reason.

**Now the chat's next message goes to a new process**, started in Bypass
on the same conversation (`outdated`, by `bypassWaits`), as after a
change of the gateway's key. The agent says whether its process may be in
Bypass (`noBypass`). It is asked for it all the same, since it may refuse
for a reason that would hold for the next one too. What you see:

- *Nothing runs:* the footer says Bypass at once, and the next message is
  in it. No line says that a new process starts. What you allowed for the
  session goes along, so Ask, picked again later, doesn't ask for it once
  more. So does the prompt cache: the new process's first request begins
  with the same tools, system prompt and messages as the old one's last
  did (compared with 2.1.119 and 2.1.351). A /loop with an interval goes
  on, in Bypass. But a wake-up that Claude had set itself, as in a /loop
  without an interval, is gone (tried with 2.1.351).
- *Claude works:* the footer goes on saying the mode that runs. Its hover
  text says that Bypass starts with your next message after the current
  work, and the menu has its ✓ on Bypass (the tab's `modeNext`). One line
  in the chat says so too, and that Stop with nothing queued, and then a
  message, gives it now: a queued message is part of the current work, and
  still runs next after Stop.
- *Work runs in the background,* with or without a turn: the same, and
  the line says that your next message ends it, as every restart does.
  Where that work begins only after the pick, the line comes once more.
- *A turn begins by itself after the pick,* at a wake-up or by a word from
  another chat: it is in the mode of the process that is there. The footer
  says that one meanwhile, and the line comes then.
- *A turn that goes on in another process by itself,* at once on another
  account or after a wait for one ([note 232](232-profiles.groups.md)),
  goes on in Bypass. A mode that the old process went to by itself after
  the pick, as Edits by an Always, doesn't count. Only in the middle of a
  plan begun since the pick does it go on in Plan, and in Bypass once you
  have approved that. And where a wait ends on the account it began on, a
  process with work in the background goes on itself, in its own mode,
  unless you typed a message meanwhile: that work is only ended for a
  message of yours.
- *Another mode picked before that message:* the process that is there
  takes it, and there is no new one.

**A mode refused for good** puts the footer back to the mode that the
chat had, and an error line says why, in Claude Code's words: Bypass
where the settings turn it off (`disableBypassPermissionsMode`), Auto on
an account without it. Until now the footer kept the mode refused. Where
the chat had a Bypass that waited, the footer goes back to the mode that
runs. As root Claude Code doesn't start in Bypass at all, unless
`IS_SANDBOX` is `1` or `CLAUDE_CODE_BUBBLEWRAP` is on, so there Bypass is
refused for good as well. Of several modes picked before the first is
answered, the last one taken holds. What a process leaves unanswered as
it ends is no refusal: the next one starts in the mode picked.

What else was looked at, and left *(my calls)*:

- *The flag for every process,* so that Bypass is taken at once. As root
  Claude Code then doesn't start, and an older one (2.1.119) asks less in
  Plan than it should.
- *A yes to every question by perch* until the work is done. Claude Code's
  question on a compound command doesn't always say that a rule of yours
  asks for one part of it.
- *A new process as Bypass is picked,* not with the next message. It
  would end work in the background though nobody had sent anything.
- *A chat that is started in Bypass where the settings turn that off.*
  Claude Code starts it in Ask and gives no reason (tried with 2.1.119 and
  2.1.351), and the footer goes on saying Bypass, as before.

### Codex

| Aspect | How |
| --- | --- |
| Process | The SDK wraps `codex exec`: one process per turn, one thread across turns |
| Approvals | **By policy, not by prompt.** `codex exec` is non-interactive. `agents.codex.approvalPolicy` and the sandbox decide |
| Model, effort, sandbox | Changed from the next turn: the thread is taken up again (`resumeThread`) with the new options. Codex compacts once and notes the model change |
| Images | Written to a private temporary directory and passed as `local_image` inputs; removed with the agent |
| Queueing | One turn at a time, so **perch holds the queue** and drains it as each turn ends, without the tab flickering to idle. Each entry has an id; one taken back leaves the queue and its echo is no longer awaited (by place, not by words, since two queued messages may say the same). What goes along once with a message, such as the word of a merge ([note 212](212-agents.features.md#commands-for-other-extensions)), joins it only as its turn starts, so one taken back has taken none of it |
| IDE context | Attached by perch (below) |
| Stop | An `AbortSignal` on the turn |
| Web searches | The SDK's `web_search` item says nothing when it starts (an empty `query`, the action `other`) and everything when it completes: the action (`search` with its query or `queries`; `find_in_page` with the pattern and page; a page opened stays `other`, the page being the result) and the `results`, each with its title and address. The card is drawn at the start (`web search …`) and drawn again in place from the completion (`webInput`), with the pages found under it, eight at most (`webFound`); the foot says *Searching the web* in between. Reading only the start left `{"query": ""}` cards and a foot that said *Running web_search* for minutes after the searches ended (seen on 2026-10-12, in a turn whose last search had finished four minutes before) |
| Apps and plugins | Codex's own: `codex exec` loads the plugins installed in the ChatGPT account of its login (the `openai-curated-remote` marketplace, cached under `~/.codex/plugins/cache/`) and reaches their apps through ChatGPT's hosted `codex_apps` MCP server; installing is `codex plugin add <name>@<marketplace>` (or `/plugins` in the interactive CLI, or the ChatGPT apps), and the model's own plugin tools can search, suggest, and uninstall but not install. An app's connection (its OAuth, Microsoft's for SharePoint) is made on chatgpt.com and kept by ChatGPT. A call to an app that is not connected returns `connector_auth_failure` in the result's `_meta` with an `install_url`; neither the result's text nor the model sees it, so perch says it in a note with a **Connect on ChatGPT** button (`connectLink` in `src/codexAgent.js`, chatgpt.com links only, once a turn). Read-only use is Codex's config: `apps.<connector_id>.destructive_enabled = false` |
| Sub-agents and questions | Not in the SDK's stream, which carries agent messages, commands, file changes, MCP calls, reasoning, todo lists, web searches, and errors. The rest is in the thread's rollout file, so while a turn runs perch reads the lines it gains (`src/codexWatch.js`, from where the file ended when the turn began, or from its start for a new thread, about once a second, and once more before the turn is said to end) and translates them (`collabEvent` in `src/sessionStore.js`): `SubAgentActivity` items (started, interacted, completed, interrupted), a sub-agent's reports to `/root` (`agent_message`, MESSAGE as it goes and FINAL_ANSWER at the end of a task, their words encrypted, so only that a report came is shown), the root's `followup_task` and `wait_agent`, and `request_user_input_async`. The same translation reads them back into an earlier session's transcript, where the collaboration calls and their outputs (encrypted messages, `{"accepted":true}`) are no longer shown as tool calls. A turn's sub-agents end with its `codex exec` process. Each sub-agent is a thread of its own, with a rollout file of its own that every one of its activity records names (`agent_thread_id`), so one started in an earlier turn is found by this turn's follow-up (`interacted`). Seen on 2026-10-12, when only a start was read: a follow-up to a sub-agent started three days before left its row saying `…`. The watch reads that file too, from its start, for three records only (`turn_context`, the model and effort of each of its turns; `token_usage_record`, what each cost; `session_meta`, the nickname Codex gives it), tallied in `UsageTally` (`src/sessionStore.js`) and said as the sub-agent's `usage`: the model and effort of its latest turn whenever that was, and the turns and tokens of this turn only, those stamped from the watch's start on. The sub-agents' files are read before the root's on each poll, so a sub-agent's end finds its usage known. Read back later, `addSubagentUsage` gives each end line the same: the turn it ended in, from that turn's `task_started` to the end, so a sub-agent that ended in several turns shows each turn's model and cost and not its whole life. Each thread's file is read and parsed once, and the sessions tree walked once, for all of them. Seen on 2026-10-09: a thread's turn spawned three sub-agents that worked for 14 minutes while the tab showed only the root's last command, and an async question was never seen |
| Backends | Three ways, each Codex profile on one and each tab on a profile of its own ([note 230](230-profiles.how-a-tab-connects.md)), given per turn so a tab moves on its next turn: the ChatGPT login (nothing given); an OpenAI API key (`CODEX_API_KEY`, from the profile's key file, mode 600; a process never inherits `CODEX_API_KEY` or `OPENAI_API_KEY` from the environment, and an OpenAI key profile whose file is empty is given the environment's `OPENAI_API_KEY` explicitly); Amazon Bedrock (`--config` overrides through the SDK's `config`: `model_provider` and `model_providers.<provider>.aws.{region,profile}`, `src/codexBedrock.js`). Codex 0.159 has the Bedrock provider built in, in two forms: `amazon-bedrock`, the Bedrock Mantle endpoint (`bedrock-mantle.<region>.api.aws/openai/v1`), and `amazon-bedrock-runtime`, the runtime's OpenAI-compatible endpoint; both sign with the AWS credential chain (profile, `AWS_*`, `AWS_BEARER_TOKEN_BEDROCK`). On Bedrock a model goes by its Bedrock id: `openai.<slug>` on Mantle, `us.openai.<slug>` on the runtime endpoint (on-demand throughput there wants a cross-region inference profile; `openai.gpt-6-luna` alone is refused), and a tab with no model of its own sends the catalog's default slug in that form, since Codex's own default (`config.toml`) is not a Bedrock name. The ChatGPT connector apps (`features.apps`: Gmail, Calendar, ChatGPT spaces and the rest) are turned off for a Bedrock process: they are features of a ChatGPT account and cannot work there, and for a model Codex's catalog does not know by its cross-region id Codex sends every one of their schemas in full with each request (captured 2026-10-06 against a stand-in endpoint: 236 KB a request with 25 tools on the runtime endpoint, 44 KB with 11 once the apps are off; Mantle with its recognised id and the apps on, 51 KB with `tool_search` deferring them). Measured with GPT-6 Luna and a one-line prompt, apps off: the runtime endpoint 7.9 K input tokens a request, Mantle 9.2 K (with the apps on they had been 37.5 K and 12.4 K). So the runtime endpoint is the default: every Bedrock region, the `bedrock:*` actions a machine on Claude-on-Bedrock already has, and the leaner request; Mantle is the setting, wants its own IAM action (`bedrock-mantle:CreateInference` on a project resource, which a key for Claude on Bedrock may lack) and is not in every region (us-west-2 answered 404 for every model), so its region defaults to us-east-1 while the runtime endpoint follows the machine's. A thread cannot cross between OpenAI and Bedrock: its reasoning items are `encrypted_content`, encrypted for the provider that made them, and the other refuses them (`invalid_encrypted_content`, seen 2026-10-06 when a ChatGPT thread was resumed on Bedrock). So a move across providers hands the thread over as text, whole, to a new thread with the next message, as a switch between vendors does ([note 222](222-tab.switching-vendors.md), [note 230](230-profiles.how-a-tab-connects.md)), said in a note; a thread resumed from the sessions list on the other provider is refused once, then handed over the same way, and the message sent again; the old thread stays on record. ChatGPT and the API key are the same provider, and a thread goes on between them |

### A group for each tab (Linux)

*Built 2026-12-31 (branch `tab-groups`).*
Merged locally into main in `3bb4156e`
and included in 1.1.63.

*(Sean, 2026-12-31)* His VS Code had closed with every tab when one tab's test used up the memory. The installer's rule
([note 811](811-install.own-vscode.md), *When the memory runs out*) keeps the rest open when the kernel stops a program.
Offered a group of its own for each tab, against the second guard, systemd-oomd: "yes".

systemd-oomd runs beside the kernel's guard on Ubuntu and Fedora. When memory stays short for a while it stops a whole
group of programs, the one the kernel has had to take the most memory back from. All tabs were in VS Code's own group,
so that was VS Code with every tab. Now each tab's Claude Code or Codex, with all it starts, is a group of its own:

```
 the window (extension host)             systemd (the user's)            systemd-oomd
   |-- starts claude or codex               |                                 |
   |-- a new scope with that process ------>|                                 |
   |        (busctl, StartTransientUnit)    |-- moves it out of VS Code's     |
   |                                        |                    [memory stays short]
   |                                        |<-- stops the tab's group -------|
   |<-- the agent's process has ended       |                                 |
   |    [the tab says so; the window and the other tabs go on]
```

- **Moved, not started in one** (`src/ownGroup.js`). The program starts as before and is moved right after, in about
  20 ms, before it has started anything. So a start never waits for systemd, and never fails with it: where the move
  can't be done, the tab goes on in VS Code's group, and the Perch output says so once.
- **Which programs:** as a tab's agent has started, the window looks at the programs it has itself started. It moves
  each Claude Code or Codex that has the window's number in its environment (`AW_SECRET_WINDOW`, which each tab's has)
  and is still in the window's group; so not the Codex of OpenAI's extension. Neither SDK has to say its program's
  number, which the Codex SDK never does.
- **The agent alone,** not what it has started by then: systemd moves none when one of the programs named has ended
  meanwhile, and Codex runs a few short ones as it starts. What the agent starts once it is moved is in its group.
- **Codex** is a process a turn, so each turn has a group. The window looks as Codex starts, and again with its first
  event: where Codex is a Node script, that one starts the program itself a little later.
- **The group** is `app-agenticworks.tab-<pid>_<start>.scope`, with `OOMPolicy=continue`: when the kernel stops one of
  a tab's commands, the tab goes on. It is gone when its last program ends.
- **Only where a desktop started VS Code**, in a scope of the user's own systemd. In a service (code-server's, say)
  the tabs stay, since stopping the service is to stop them too; a login's group over ssh is left as it is *(my call;
  not tried)*. macOS has no such groups.

Checked *(2026-12-31, Ubuntu 24.04, systemd 255)*:

- In a container with its own systemd and systemd-oomd, a stand-in window with two stand-in tabs, the second of which
  kept the memory short. Without the groups systemd-oomd stopped the window with both tabs; with them it stopped the
  second tab alone, and the window and the first went on. Twice each.
- The real Claude Code and Codex 0.159, started by this part with a throwaway home and no model within reach: both
  were in a group of their own each time, with the MCP server they start.

Not covered:

- What the window itself runs, such as the search index or a language server, is still in VS Code's group, and so are
  the windows' pages. When one of them is what fills the memory, VS Code closes.
- systemd-oomd picks the group itself. A tab that only suffers from the shortage could be the one it stops.
- What an agent starts in the first hundredth of a second or two, before it is moved, stays in VS Code's group. Seen
  once in six runs with Codex as a Node script: an MCP server.
- `systemctl --user stop` on VS Code's group no longer stops the tabs' programs at once. They end by themselves when
  the window has gone, as after a crash; a command they left in the background goes on, as it did before.

### IDE context

On both kinds of tab; on by default for new tabs (`agents.ideContext`),
and kept per tab. When on, a message carries the active file and, if
there is one, the selection, else the cursor's line (`Cursor: line 3`):

````
why is b 2?

<ide_context>
Active file: src/a.js (javascript)
Selection: lines 3-4
```javascript
const a = 1;
const b = 2;
```
</ide_context>
````

- The transcript shows the message and a tag, `a.js:3-4`, not the
  attachment.
- It is read **when the message is written**, so a queued message keeps
  the file that was open then.
- From a shared tab goes what is in front in that tab's window, never
  what is in front where the session is.
- A selection over 12000 characters is cut, and says so.
- The code fence is made longer than any run of backticks inside.
- Unsaved and non-file editors attach nothing.
- A Claude tab's message that starts with one of Claude Code's own
  commands (`/rename`, `/compact`, …) goes as typed, with no context and
  no file in its tag. Those take what follows the name as their argument,
  and a `/rename` sent with the context made the block the session's name
  (2026-12-01). Claude Code's command list marks its own (`builtin`, their
  other names in `aliases`), and `builtinCommand` in `src/models.js` reads
  it. A skill started by its slash command gets the context, as a message
  does. Before the list has come, or from a Claude Code that marks none, no
  slash command gets it.
- A file a custom editor shows is no text editor: a Markdown file opened
  rendered (VS Code's Markdown preview as the tab's editor, by **Open as
  Preview** or as the default editor for `*.md`), an image. Its tab names
  the file (a `uri` and a `viewType` on the tab's input), so the message
  carries the path alone, `Active file: docs/notes/a.md`, with no language,
  cursor or selection, and the tag is the file's name. It is the active
  file from the time its tab is in front, for as long as its group shows
  that tab. A text file focused after it takes over, and so does a chirp
  or jay tab in front after it; in front again, it wins again (the focus
  moving between groups is VS Code's `onDidChangeTabGroups`, with no tab
  change). Only a file on disk counts (the `file` scheme), as with text
  editors. As Perch starts, the tab in front is read once, as the text
  editor in front is: no event tells of a tab already there. Added
  2026-11-28; before that a rendered Markdown file attached nothing, or
  the text file focused before it.
- A [chirp](https://github.com/seanahn/chirp) conversation tab and a jay
  Jira ticket tab are webviews, not editors. When one became active more
  recently than any file, the message carries that extension's file for it
  instead:
  `Active file: ~/.cache/agentic-works/copies/teams/chats/<name> <id>.teams (Teams conversation)` or
  `Active file: <path> (Jira ticket)`. Perch asks the extension as tabs
  change (`chirp.activeConversationFile`, `jay.activeIssueFile`; the tab
  is matched by viewType `chirp.conversation` / `jay.ticket`), so the
  context stays synchronous. If several have been in front, the most
  recent wins; a file focused after either clears it. Perch's own tabs don't
  count as a change, and without the extension installed nothing changes.
  With `jira.ticketView` set to `atlassian` (the default before 0.5.10) jay
  opens tickets in the Atlassian extension's issue page, a webview of type
  `react` titled with the key. Perch asks jay about that tab too, and jay
  answers only for a key it opened, so other `react` webviews leave the
  context unchanged. An email thread's tab counts the same way
  (`pigeon.thread`, answered by `pigeon.activeThreadFile`; since 1.1.38).
- A repo's tab from the Repos part is a webview of type `gannet.repo`. While
  it shows a PR's page or a commit's page, the message carries that page's
  file the same way: `Active file: <path> (PR)` or `(commit)`. Perch asks
  `gannet.activeRepoPageFile`, which names a file the Repos part wrote with
  what the page shows, and answers for the tab while it is open and on
  screen. The label comes with the answer when it is 1 to 40 letters and
  spaces; otherwise it is `GitHub page`. A move within the tab, from its
  list to a page or from one page to another, changes no tab, so the Repos
  part runs `perch.frontChanged` and perch asks again. The lists are not
  told: with the list in front, or a page still being read, the message
  names what it would with any other tab. For every kind of tab an answer's
  path counts only when it is a non-empty string with no control character,
  since it goes into the message inside `<ide_context>`. Added 2026-11-29;
  the design is
  [note 521](521-repo-tab.branch-and-commits.md).

**Ticket keys open through jay.** The host asks jay which links are its
own (`jay.linkRules`: its site, such as `https://example.atlassian.net`,
whether it shows pages now, and the Jira projects it knows, a list such
as `["DEMO","PLAT"]`) at activation, 2, 5, 15 and 45 seconds after it,
every 5 minutes, and as a page comes into view, and sends the answer to
every page as `linkRules` when it changes (and to a page when it is
ready). Without jay the command is not found, which is no site and no
projects. The page links each
whole-word `<PROJECT>-<digits>` of a known project in answers and in the
user's messages (`linkTicketKeys` in `src/jiraLinks.js`, a copy of
Agentic Works' own, written into the page; a pass over the drawn text
nodes): not in code, not in a link already there, so `UTF-8` and an
unknown `SEC-044` stay text. New rules re-link every message already
drawn; with no projects the page is as it is without jay. A click sends
`openTicket` with the key; the host asks jay again, passes only a key of
a project it knows to `jay.openTicket`, and ignores a failure.

**Confluence links open through jay.** A plain click on a link to a page
of jay's site, while jay shows pages, sends `openPage`, and since
2026-12-17 a plain click on a link to a ticket of the site sends
`openTicket` with its key and address ([note 411](411-jira.links.md)).
A click with Ctrl/Cmd, Shift or Alt, another site's link, or any link
while jay has no site, is left as it was, and VS Code opens it itself.
VS Code opens any link clicked in a webview, on the window, whether or
not the page prevents the default, so a page opened through jay opened
in the browser as well: such a click now stops at the document, after
the document's own handlers have had it, and VS Code never sees it
(2026-12-05; since 2026-12-17 the shared `takeJiraClicks` does it). The
host takes only an `https:` address, asks jay for its site again, and
passes a page of it, while jay shows pages, to `jay.openPage`, and a
ticket of it, whatever its project, to `jay.openTicket`; it opens the
address as the message has it with `openExternal` when jay answers
false, fails, or is not installed, or the address is no longer of its
site. A Confluence page jay shows is IDE context like a ticket
(`jay.page`, answered by `jay.activePageFile`). The user's own messages
show their web addresses as links too (`linkified`, as for plain text
elsewhere; no markup is parsed), so a link pasted into a prompt opens the
same way as one in an answer. The stop at the document was built on
works4 and merged locally into main in 591114f (2026-12-05) and included
in 1.1.38; ticket links and `jay.linkRules` were built on links-to-jira
and included in 1.1.46.

---

## Model catalogs

Lists are read from the agents, never hardcoded. An earlier hardcoded
Codex effort list was wrong: it offered `minimal`, which no listed model
accepts, and lacked `max` and `ultra`.

| | Claude | Codex |
| --- | --- | --- |
| Models | `supportedModels()` | `~/.codex/models_cache.json`, but for entries with `visibility: hide` |
| Efforts | per model, `supportedEffortLevels` | per model, `supported_reasoning_levels` |
| Default model | the model the idle CLI says it is on, `getContextUsage({ detail: 'summary' }).model`, named by the entry that is it or resolves to it; the SDK's `default` entry if the CLI cannot say | `model` in `~/.codex/config.toml` |
| Default effort | not reported | `model_reasoning_effort` in the config, if the model accepts it, else the model's `default_reasoning_level` |
| Cost to read | about 0.7 s, no request | a file read |

**Reading Claude's list without a request.** The CLI is started with an
input stream that never yields. It initializes, answers
`supportedModels()`, `getContextUsage({ detail: 'summary' })` and
`supportedCommands()`, and is stopped. No message is sent, so nothing is
billed; the summary is worked out from local figures.

**Effort follows the model.** Each model in the pill's list has its own
efforts behind its ›, and a model with no effort control, Haiku for one,
has no › ([note 212](212-agents.features.md#the-composer), 2026-12-22). A pick there is
a model at one of its efforts, or at its default, so a change of model
puts the effort on the one picked or on the model's default. A change of
model by the older `setModel` message keeps the tab's effort where the
new model accepts it, and resets it to default where not. On Claude's
default the model is the one the session reports (below), so there the
check is made when it reports.

**Defaults are labelled.** `default · Sonnet 4.6`, `default · ultra`.

On Claude, default is two models. A new session starts on
`ANTHROPIC_MODEL`, else the settings' `model`, else Claude Code's
built-in default; `setModel(undefined)` in a running session goes to the
built-in default, whatever the session started on. The SDK's `default`
entry names the built-in one in both cases, and the label used to come
from it, so a machine that sets `ANTHROPIC_MODEL` to Sonnet 4.6 showed a
tab running Sonnet as default Opus and offered it Opus's `xhigh`. So:

- Before a tab's process starts, the label is the model the idle CLI
  says it is on, read with the catalog.
- Once it runs, the label is the model the process reports: the `model`
  of its `init` message and of each context reading. After a model
  change Claude is asked at once; until it answers, the label is the
  start model's.
- A reported id is named by the catalog entry that is it or resolves to
  it, and shown as it is when the list lacks it.
- The effort list follows the same model. An effort the reported model
  lacks resets to default when the report arrives, and again when the
  process is restarted, since the next one starts on the start model.
- The option's tooltip says when the running model is not the one new
  sessions start on. A gateway tab's default is the file's ([note 212](212-agents.features.md#usage-meters)).

**Refusal fallback.** Claude Code moves a session itself when a model's
safeguards refuse a response: it retries the response on a fallback
model, takes the refused one back, and keeps the session on the fallback
(`model_refusal_fallback` with scope `session`; scope `local` is one
response of a sub-agent or a side question). Seen on 2026-10-20: Opus 5.5
to Opus 4.8, category `cyber`, while the pill still said Opus 5.5. So:

- The move is known from the first answer the fallback model gives. The
  API can retry a refused response itself, and then that answer opens
  with a `fallback` block (`from`, `to`), while Claude Code's
  `model_refusal_fallback` comes only when the turn ends. Seen on
  2026-11-13: the block at 16:02:26, the notice at 16:04:42, and the
  pill said Opus 5.5 in between. The block moves the pill at once
  (`early`, no note); the notice adds the category and the note.
- The fallback model is the one the session runs from then on, until a
  model is chosen or the process restarts. A context reading that names
  the model asked for does not undo it.
- When the model running is not the one meant (the one chosen, by the id
  it resolves to; on default, the one Claude Code moved the session
  off), the pill names the running one, in the warning colour, and its
  tooltip says why. Ids are compared by the model they name, so a
  provider's id (`us.anthropic.claude-opus-5-5-v1:0`) is that model.
- Claude Code's notice is a `note` with `level: 'warn'`. The Agent SDK's
  reader gives a past session's system records without their words, so
  a past transcript reads those from the session's own file.
- Each main-thread response names its model (`message.model`). The
  turn's `result` lists them, less any a fallback took back
  (`supersedes`, `retracted_message_uuids`), and its line says
  `answered by` when one is not the model meant. The gateway's own
  `via` does this for a gateway tab.

**Fallback.** Until a catalog loads, or if it cannot, tabs use a static
effort list and offer only the default model. A catalog that arrives
after a tab exists corrects that tab.

## The side bar's view at a start (2026-12-15)

`perch.main` is registered through `toldSideBar` (`src/sideBarTell.js`,
Agentic Works' own copied byte for byte), so it tells Agentic Works when
it shows or hides, and a start that opens the Explorer opens it again
(note 101, *The side bar's view at a start*). On its own,
without that service, the provider is registered as it is.
