# 111 — Open chat: a Claude chat for each Teams chat, ticket, page, PR and commit

A design, 2026-12-01, from a conversation with Sean on works4, and what was built from it (stage 1, merged from
works4 and released in 1.1.31). Where the build differed from the design, the text below says what was built. What
Sean said or agreed is marked *(Sean)*; what I decided is marked *(my call)*, for him to check. The plan the build
followed was deleted at the end; its last commit is `4de1f39`
(`git show 4de1f39:docs/superpowers/plans/2026-12-01-open-chat.md`).

## Why

Sean, 2026-12-01: "i'm thinkinig of have "open chat" as general function for ms teams chats/channels, jira,
confluence or git PR, commit, etc. so when it's clicked, it will open up a chat, pre-named, for example, PTOP-12345 as
the tab name. if not exist, create a new one, if exists, open the existing one."

The moment behind it: Tomas asked something in a Teams group chat. To work on it, Sean opened a new Claude chat by
hand, named it "Tomas's ask in Teams chat", and had to start by asking it what Tomas's ask was. Next time, the chat
for that Teams conversation should already exist, be found again with one click, and say in one line what the latest
thing in the conversation is.

The PR page's **Open its chat** ([note 106](106-repo-panel.md#pr)) already does half of this for PRs: it finds the
chat that made the PR. It came in as the old click's new home, not as something Sean asked for; this design makes it
one case of a general action.

## Goals

- **One action, everywhere:** **Open chat** on a Teams chat or channel, a Jira ticket, a Confluence page, a PR and a
  commit *(Sean)*.
- **One chat per item, for good.** A click opens the item's chat if there is one and creates it if not *(Sean)*. A
  Teams conversation keeps its chat for good, so Tomas's next ask in the same group lands in the same chat, with the
  history *(Sean: "it should use old session as it may have more history")*.
- **Found by the item's id, never by its name** *(my call, agreed)*: a Teams chat renamed or a ticket retitled does
  not make a second chat.
- **Every click says, in one line, the latest thing on the item** *(Sean: "it should say TL;DR or what is it about in a
  single line … and the result should show up in the chat")*: only the newest, never the whole history, both when
  the chat is new and when it is reopened *(Sean: "if i look at a team chat after a few months, i don't want claude
  to go through the whole history. i need only the newest thing. otherwise, i'll drill down with prompts myself";
  "the same just latest")*.
- **The same look in every view:** a tiny footer at the bottom of the view with **Open chat** right-aligned *(Sean:
  "to keep the same look and feel and experience, do we want to use a tiny footer where it has a link to chat,
  right aligned?")*, always worded **Open chat** *(Sean)*. Changed on 2026-12-01, released in 1.1.32: the link reads
  **Ask**, the footer is pinned to the bottom of the tab and has no rule above it *(Sean: "the open chat footer does
  not show up until you scroll down the the end of page. can we make it pinned(or followed)? and remove the
  horizontal splitter above it. and change the wording to "ask"")*. The feature keeps its name, Open chat.

## Non-goals

- A chat per Teams message or per ask. One chat per conversation *(Sean)*; so no entry in a message's ⋯ menu (*my
  call*: it would be a second way to the same chat).
- Reading an item's whole history, or summing up everything since the chat last looked. The line is about the newest
  thing only *(Sean)*.
- Opening a chat by itself when a view opens. Only a click on Open chat does anything.
- Codex. Open chat makes Claude chats *(my call: the item tools, Teams and Jira, are Claude Code MCP servers)*.
- Sharing the item-to-chat records between machines. Each machine keeps its own, as it keeps its own sessions.

## Anti-goals

- A second chat for an item that has one. Every way into Open chat goes through the one record (below).
- The prompt landing in the wrong chat: it is sent only to the chat the record names, once that chat is shown.
- A slow, expensive click: the prompt asks for the newest messages only (a handful), not months of them.

## What it looks like

Each item view gets a footer: one thin line at the bottom, in the description colour, with **Ask** as a link on the
right *(Sean)*. It is pinned to the bottom of the tab (CSS `position: sticky`, opaque), so it shows without scrolling
to the end, and has no rule above it *(Sean)*; in Teams it was at the bottom already, under the composer. On hover,
**Ask** says what a click does *(Sean, 2026-12-02: "the Ask link in the main editor tabs' footers, does not have
tooltip"; added after 1.1.32, not yet released)*: "Open this ticket's Claude chat and ask for the latest", with page,
conversation (a Teams chat), channel or PR in place of ticket, and "Open this commit's Claude chat and ask what it
changes" for a commit, as its prompt asks *(my call on the wording)*. It is the same in all five views. None of them
had a footer before, so it is new in each:

| View | Part | Footer |
|---|---|---|
| A Teams chat or channel tab | Teams (chirp) | new |
| A Jira ticket tab (jay's own view; not when `jay.ticketView` is `atlassian`, which has no jay UI) | Jira (jay) | new |
| A Confluence page tab | Jira (jay) | new |
| A PR's page in a repo tab | Repos (gannet) | new; replaces **Open its chat** at the top right |
| A commit's page in a repo tab | Repos (gannet) | new |

The footer shows only while the Agents part runs (its command is there); without it there is no link *(my call; the PR page's old Open its chat
was likewise shown only while Perch's command was there)*. A note about where the chat is (below) shows in the same place in every view: in the footer, just left of
**Ask**, so it is pinned with it *(my call; it was first a line under the footer, which a pinned footer would have
left at the end of the page)*.

## Which chat a click opens

### The record

The Agents part keeps one record per item, in its global state (all windows of this machine) *(my call)*: item key →
`{ session, dir, title, at }` (the Claude session id, the folder it runs in, the tab name it was given, when it was
made). It is **one global-state key per item**, `perch.itemChats.v1:<key>`, not one map *(my call: the design had a
single map `perch.itemChats.v1`, but two windows writing different items at once would lose one of them; there is
no migration from it, as nobody used it)*.

Item keys *(my call)*, lower case where the source is case-insensitive. The callers build them and the Agents part
compares them exactly, so `owner/repo` is lower-cased in `pr:` and `commit:` keys (GitHub and the Repos tab can
spell a repo differently):

| Item | Key |
|---|---|
| Teams chat | `teams:chat:<chatId>` |
| Teams channel | `teams:channel:<teamId>/<channelId>` |
| Jira ticket | `jira:<KEY>` (upper case) |
| Confluence page | `confluence:<pageId>` |
| PR | `pr:<owner>/<repo>#<number>` |
| Commit | `commit:<owner>/<repo>@<full sha>` |

### A click

1. **A record whose session still exists** (its transcript is on disk): the chat is shown. If its tab is open, it is
   focused; if not, the session is resumed in a new tab in its own folder, the way Open its chat resumes a PR's
   session today (`perch.openPrSession`).
2. **A PR with no record:** first the chat that made the PR, found as today: the `pr-origin` note in the PR body, then
   the transcript search for the PR's URL ([PRs note 101](../../parts/pull-requests/docs/notes/101-design.md)).
   Found, it is recorded as the PR's chat and shown *(Sean)*.
3. **Otherwise a new chat** is made: a Claude tab in the folder below, named as below, and recorded.
4. **Then, every time, the prompt is sent** to that chat, once it is shown and ready (below).

- **The chat is open in another window** of this machine: the click only says so, in the footer, beside the link
  ("Its chat is open in the works window"), and sends nothing *(Sean)*. Two copies of one session would both write
  its transcript. How a window tells the others is in *How the parts connect*. A result with no window name says
  "another window", never "undefined" *(my call)*.

*(my calls, from the builder check)*:

- **A record whose transcript is gone** is dropped and a new chat made.
- **A record whose folder is gone:** the session opens in the current window's folder, with the note
  `perch.openPrSession` already shows for a moved PR chat, and the record moves to that folder for good, so the
  note shows once.
- **A new chat has no session id until its first turn runs** (Claude gives it then), so the record is written when
  the id comes. The tab is named at once (`setTitle`; Perch writes the name into Claude Code's record when the
  first turn ends, as it does for any tab named early). Until then this machine holds a claim on
  the key, like `claimMerge`: a second click, from any window, shows the pending tab instead of making another. If
  the first turn fails (not signed in, the gateway down) and no id comes, the claim is let go and the tab stays as a
  plain chat; the next click makes a new one. When the id does come, the record is written, and the claim file is
  rewritten to name the session and kept **30 s more** *(my call)*, so a window whose copy of the records has not
  caught up finds that session instead of making another.
- **A tab that has moved to Codex since** *(my call)*: the record's tab is shown (focused), nothing is sent, and the
  result is `busy`, as for a chat mid-turn. The prompt is for a Claude chat only.
- **The chat that made a PR is a Codex chat:** it is skipped, as `perch.openPrSession` skips it today, and a Claude
  chat is made.
- **The chat that made a PR** opens in its own folder (the record), and gets the prompt like any other. Open chat
  puts nothing in the message box. The PRs panel's reason links are a different thing and stay as they are: their
  prompt goes into the PR chat's box, unsent, through `perch.openPrSession`.
- **The command cannot open a chat** (returns `none`: bad input, or an error): the view shows "Couldn't open its
  chat; see the Agents output." under its footer. A first turn that fails (not signed in, the gateway down) is not
  this case: the command has already returned `created`, and the chat tab itself says what went wrong, as it does
  for any message.
- **The PRs panel's line click**, with Repos off, goes through Open chat, and opens GitHub only on `none` (the Agents
  part off or failing) *(my call)*. The panel has no footer, so `elsewhere` and `pending` show as an information
  message with the same wording.
- **The PRs panel's reason links** are not Open chat: their prompt still goes into the PR chat's box, unsent,
  through `perch.openPrSession`. Only Open chat sends.

### Its folder

*(my call, agreed)* The first time, **the folder of the window the click came from** (its first workspace folder; the
home folder in a window with none): an ask usually starts where its work is, so the chat can read and change that
code at once. After that, **always the folder it was made in**, from the record, whichever window the click comes
from. A PR or a commit: the repo's checkout on this machine if there is one (the first, as Repos lists them), else the
window's folder.

## Names

The tab's name, set when the chat is made and written into Claude Code's own record as a rename is today (`setTitle`)
*(Sean, my call on the short forms)*:

| Item | Tab name | Tooltip |
|---|---|---|
| Jira ticket | `PTOP-12345` | the key and summary |
| PR | `PR-517` | `owner/repo#517` and the title |
| Commit | the short sha, 7 characters | `owner/repo@<sha>` and the first line of the message |
| Teams 1:1 | the other person's first name: `Tomas` | the full name |
| Teams group with a topic | the topic, shortened | the topic and the members |
| Teams group without one | the first other person's first name and the count of the rest: `Ana +2` | the members |
| Teams channel | the channel's name: `General` | `Team › Channel` |
| Confluence page | the title, shortened | the full title and space |

Shortened: at most 24 characters, cut at a word and ended with `…` *(my call)*. The Teams part's own tab keeps its
longer name (`Ana, Kenji, Tomas`); the short form is for the chat tab only. The name is not how the chat is found
again (the record is), so a later rename of the tab by hand is kept.

## The prompt

Sent by itself, as if typed, on every click *(Sean)*; the reply shows in the chat. It asks for the newest thing only
*(Sean)* and for one line *(Sean)*. The wording, per item *(my call)*:

- **Teams:** "This chat is about the Teams chat «name» (chat id «id»). Read only its newest few messages and tell me
  in one line the latest thing in it: who said what, or asked for what. If nothing is new since you last looked,
  say so in one line." For a **channel** it names the channel and carries both ids, as the ms365 tools need the
  team id to read one *(my call)*: "This chat is about the Teams channel «Team › Channel» (team id «teamId», channel
  id «id»). Read only its newest few messages …".
- **Jira:** "This chat is about «KEY» «summary». Read only its newest comment and status change and tell me in one
  line where it stands now. If nothing is new since you last looked, say so in one line."
- **Confluence:** "This chat is about the Confluence page «title» (page id «id»). Read only its latest change or
  comment and tell me in one line what it is. If nothing is new since you last looked, say so in one line."
- **PR:** "This chat is about «owner/repo»#«n» «title». Read only its newest review, comment or check and tell me in
  one line where it stands now. If nothing is new since you last looked, say so in one line."
- **Commit:** "This chat is about the commit «sha» in «owner/repo»: «first line». Tell me in one line what it
  changes."

The prompt is answered by the chat's own model, as if Sean had typed it, so the follow-ups stay on the same model
*(Sean)*.

The ids are in the prompt so Claude reads the item through the tools it already has (the ms365 and Jira MCP
servers, gh, git). If a tool is not connected, Claude's reply says so; Open chat does not check first *(my call)*.

Sending needs something new: today every cross-part path only puts text in the message box (`perch.insertText`,
`fill`); only the chat page itself sends. **If the chat is in the middle of a turn, the prompt is not sent**; the
chat is only shown *(my call: a second message would queue behind work Sean started, and the line would come late
and out of place)*.

## How the parts connect

Parts call each other only through commands, and a call to a part that is off fails softly
([note 101](101-agentic-works.md), *Links between parts, for now*). So *(my call)*:

- The Agents part provides **one command**, `perch.openItemChat`, hidden from the palette: `{ key, name, tooltip,
  prompt, dir?, pr? }`. It does everything in *Which chat a click opens*: the record, the PR search (when `pr` is
  given), the folder, the tab, the name and the prompt. It returns `{ result, window? }`, the result one of
  `opened`, `created`, `busy` (shown, not sent), `elsewhere` (open in another window, named), `pending` (being made,
  from this or another window) or `none` (bad input, or an error; the command never throws). `opened` is a chat that already existed (or was found
  for the PR) and was sent the prompt; `created` is a new one. The notes beside the link: "Its chat is open in the
  «window» window.", "Its chat is being opened in the «window» window.", "Couldn't open its chat; see the Agents
  output." A window's name is its workspace's name, else its folder's *(my call)*; with neither, "another window". A record
  whose tab has moved to Codex gives `busy`.
- The other-window check: each window writes the session ids of its open Claude tabs to
  `perch-open-tabs/<pid>.json` beside Claude Code's projects folder; a file whose process is gone is removed when
  read. The files are rewritten every 60 s and ignored (and removed) when older than 3 minutes, so a pid reused
  after a crash cannot block a chat for good *(my call)*. Claims on new chats are files in `perch-item-claims/`
  there, taken over after 10 minutes or when the holder's process is gone.
- The footer looks for the command when its view loads; if it is not there yet, again every 5 s, at most 12 times,
  so it appears when the Agents part starts after the view *(my call)*. The tries are counted per tab across
  loads, so a poll or a reload of the same tab does not start a fresh dozen. (Repos asks on each draw of its page.)
  The Claude tab's tooltip is the item's tooltip, then the tab's own *(my call)*.
- Each view's footer posts a click to its own part, which builds the key, names, tooltip and prompt from what it
  already has, and runs the command. The PR page's footer goes through the PRs part, as Open its chat does today
  (`kestrel.openPullChat`), since that part holds the PR search.
- This is the "open or find a chat" shared service note 101 plans; it starts as a command of the Agents part, like
  `perch.openPrSession`, and can move into Agentic Works' `src/` when the shared services are built.

## Flows

The first click on a Teams conversation, then a later one:

```
 Sean          Teams tab (chirp)       Agents part (perch)              Claude chat tab           ms365 MCP
   |                 |                         |                              |                         |
   |-- Open chat --->|                         |                              |                         |
   |                 |-- perch.openItemChat -->|                              |                         |
   |                 |   {teams:chat:<id>,     |-- record for the key? none   |                         |
   |                 |    "Ana +2", prompt}    |-- claim the key (pending)    |                         |
   |                 |                         |-- new tab in the window's folder, named "Ana +2" ->|   |
   |                 |                         |-- send prompt -------------->|                         |
   |                 |                         |<-- session id (first turn) --|                         |
   |                 |                         |-- record {session, dir}; let the claim go             |
   |                 |                         |                              |-- newest messages ----->|
   |                 |                         |                              |<-- a few messages ------|
   |<-- "Tomas asks whether the release can wait until the next sprint" -----|                         |
   :                 :                         :                              :                         :
   |-- Open chat (weeks later) --------------->|                              |                         |
   |                 |-- perch.openItemChat -->|-- record: session, its folder |                         |
   |                 |                         | [tab open: focus it]         |                         |
   |                 |                         |   [turn running: show only, send nothing]               |
   |                 |                         | [tab closed: resume in its folder]                     |
   |                 |                         |-- send prompt --------------->|-- newest messages ----->|
   |<-- "Nothing new since last time" (or the newest thing, in a line) -------|                         |
```

A PR, with and without the chat that made it:

```
 Sean        PR page (gannet)     PRs part (kestrel)          Agents part (perch)               Claude chat tab
   |                |                     |                            |                                |
   |-- Open chat -->|                     |                            |                                |
   |                |-- openPullChat ---->|                            |                                |
   |                |                     |-- perch.openItemChat ----->|                                |
   |                |                     |   {pr:acme/web#517, pr}     |-- record? none                 |
   |                |                     |                            |-- pr-origin, else transcripts  |
   |                |                     |                            | [found, a Claude chat]         |
   |                |                     |                            |-- record it; focus, or resume  |
   |                |                     |                            |   in its own folder ---------->|
   |                |                     |                            | [not found, or a Codex chat]   |
   |                |                     |                            |-- new tab in the checkout;     |
   |                |                     |                            |   record + "PR-517" on its id ->|
   |                |                     |                            |-- send prompt (both cases) --->|
   |<-- "#517 merged; 5 of 5 checks passed" (a line) -------------------------------------------------|
```

When it cannot (the failure paths that matter most). Separate cases, not one sequence:

```
 Sean          Jira ticket (jay)             Agents part (perch)                 Claude chat tab
   |                  |                               |                                 |
   | (a) [Agents part off: command missing] the footer has no link; nothing to click    |
   |                  |                               |                                 |
   | (b) the chat's folder is gone                    |                                 |
   |-- Open chat ---->|                               |                                 |
   |                  |-- perch.openItemChat -------->|-- record: folder gone            |
   |                  |                               |-- resume in the window's folder, with a note ->|
   |                  |                               |-- record the new folder for good |
   |                  |                               |-- send prompt ------------------>|
   |                  |                               |                                 |
   | (c) the first turn fails (not signed in, the gateway down)                         |
   |-- Open chat ---->|                               |                                 |
   |                  |-- perch.openItemChat -------->|-- claim; new tab; send --------->|
   |                  |<-- created --------------------|                                 |
   |<-- the chat tab says what went wrong, as for any message (nothing in the footer) -----|
   |                  |                               |<-- turn ends, no session id -----|
   |                  |                               |-- let the claim go; no record    |
   |-- Open chat (again) -->|-- perch.openItemChat -->|-- a new chat is made (no record) |
```

## Built

Stage 1, on works4, merged from works4 and released in 1.1.31. The code: the Agents part's `perch.openItemChat`
(`parts/agents/src/extension.js`) and its record, claims and open-tabs files (`parts/agents/src/itemChats.js`); the
specs in `parts/jira/src/openChat.js`, `parts/teams/src/openChat.js` (with `chatTabName` in `model.js`),
`parts/pull-requests/src/handoff.js` (`prChatSpec`) and `parts/repos/src/repoPanel.js`. Where the build and the
design above differ, the build is described above, marked *(my call)*. The Agents part's own page,
[parts/agents/README.md](../../parts/agents/README.md), has a paragraph on the command.

### Known limits

- A session whose id changes inside its tab (for example after `/clear`) keeps the old id in the record, so the next
  click opens or resumes the old session.
- There is no migration from the single-map key `perch.itemChats.v1` that the branch used before the per-item keys;
  nobody used it.
- Teams, signed out: a click logs the failure and shows no note in the footer.

## Left to the builder (as built)

- Where each part builds its key, names and prompt: in the files named under *Built*. The footers copy the Claude
  tab's footer strip for their look.
- "Ready to send" for a resumed session, and a running turn, are the Agents part's own checks (`s.busy`); the
  command's tests are `parts/agents/test/itemChats.test.js` and `host.test.js`, and each part's own.
- The stages ran in the order the design suggested: the Agents part's command and record first, then Jira, Teams,
  the PR page (moving Open its chat), commits, Confluence.
