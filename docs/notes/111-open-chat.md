# 111 — Open chat: a Claude chat for each Teams chat, ticket, page, PR and commit

A design, 2026-12-01, from a conversation with Sean on works4, and what was built from it (stage 1, merged from
works4 and released in 1.1.31). Changed on 2026-12-05, on works7, merged locally into main in `0d2f2ea` (2026-12-06),
included in 1.1.38: a click sends nothing, and a new chat waits with TL;DR in its box (*Goals*, *A click*,
*The sentence naming the item*). Added on 2026-12-06, on works7, merged locally into main in `db09725` (2026-12-06),
included in 1.1.38: an **Ask** on each Teams message, which puts a line naming the message in the conversation's chat's
box (*A message's Ask*). Added on 2026-12-17, built on works3: Ask draws a Needs you conversation's TL;DR, made ahead,
at the end of its chat, and it goes with his next message (*A TL;DR made ahead*, from
[note 129](129-needs-you-ready-ahead.md)). Where the build differed from the design, the text below says what was
built. What Sean said or agreed is marked *(Sean)*; what I decided is marked *(my call)*, for him to check. The plan
the build followed was deleted at the end; its last commit is `4de1f39`
(`git show 4de1f39:docs/superpowers/plans/2026-12-01-open-chat.md`).

## Why

Sean, 2026-12-01: "i'm thinkinig of have "open chat" as general function for ms teams chats/channels, jira,
confluence or git PR, commit, etc. so when it's clicked, it will open up a chat, pre-named, for example, PROJ-12345 as
the tab name. if not exist, create a new one, if exists, open the existing one."

The moment behind it: Tessa asked something in a Teams group chat. To work on it, Sean opened a new Claude chat by
hand, named it "Tessa's ask in Teams chat", and had to start by asking it what Tessa's ask was. Next time, the chat
for that Teams conversation should already exist, be found again with one click, and say in one line what the latest
thing in the conversation is.

The PR page's **Open its chat** ([note 106](106-repo-panel.md#pr)) already does half of this for PRs: it finds the
chat that made the PR. It came in as the old click's new home, not as something Sean asked for; this design makes it
one case of a general action.

## Goals

- **One action, everywhere:** **Open chat** on a Teams chat or channel, a Jira ticket, a Confluence page, a PR and a
  commit *(Sean)*.
- **One chat per item, for good.** A click opens the item's chat if there is one and creates it if not *(Sean)*. A
  Teams conversation keeps its chat for good, so Tessa's next ask in the same group lands in the same chat, with the
  history *(Sean: "it should use old session as it may have more history")*.
- **Found by the item's id, never by its name** *(my call, agreed)*: a Teams chat renamed or a ticket retitled does
  not make a second chat.
- **A click sends nothing** *(Sean, 2026-12-05: "if there's already an existing transcript, just open the transcript
  with no prompt. if there's no transcript, create a new session(tab), and enter TL;DR but without summitting it as a
  prompt.")*. A chat that exists is shown as it is; a new one waits with TL;DR in its box, for Sean to send or
  change. **Since 2026-12-22 a new chat's box is empty** *(Sean: "leave the box empty"; empty-ask-box, merged locally
  into main in `55488667` and included in 1.1.54)*: Needs you's chats and emails come with their TL;DR made ahead
  ([note 129](129-needs-you-ready-ahead.md)), and the word in the box of every other item's chat had become something
  to delete. The box takes the keyboard, and wherever this note says a new chat has TL;DR in its box, it now has
  nothing. A chat made before that and still waiting loses its TL;DR when its window reloads for the new build, as
  every tab's box is emptied then (*Known limits*). Until 2026-12-05 every click sent a prompt asking, in one line,
  for the latest thing on the item *(Sean, 2026-12-01: "it should say TL;DR or what is it about in a single line …
  and the result should show up in the chat"; "if i look at a team chat after a few months, i don't want claude to go
  through the whole history. i need only the newest thing. otherwise, i'll drill down with prompts myself"; "the same
  just latest")*.
- **The same look in every view:** a tiny footer at the bottom of the view with **Open chat** right-aligned *(Sean:
  "to keep the same look and feel and experience, do we want to use a tiny footer where it has a link to chat,
  right aligned?")*, always worded **Open chat** *(Sean)*. Changed on 2026-12-01, released in 1.1.32: the link reads
  **Ask**, the footer is pinned to the bottom of the tab and has no rule above it *(Sean: "the open chat footer does
  not show up until you scroll down the the end of page. can we make it pinned(or followed)? and remove the
  horizontal splitter above it. and change the wording to "ask"")*. The feature keeps its name, Open chat.
  Changed on 2026-12-10: the footer's **Ask** is a pill, the look of the composer's model pill (the theme's badge
  colours, rounded, no underline), on every item page: email thread, Teams conversation, Jira ticket and page, and a
  PR's or commit's page *(Sean: "the Ask links in the main tab, can we do pills?")*. A message's own Ask (email,
  Teams) stays as it was.

## Non-goals

- A chat per Teams message or per ask. One chat per conversation *(Sean)*: a message's own **Ask** opens the
  conversation's chat, with a line naming the message in its box *(Sean, 2026-12-06: A message's Ask)*. Until then a
  message had no way in (*my call*: it would have been a second way to the same chat).
- Reading an item's whole history, or summing up everything since the chat last looked, on a click. A click asks
  nothing now; the line it asked for until 2026-12-05 was about the newest thing only *(Sean)*.
- Opening a chat by itself when a view opens. Only a click on Open chat does anything.
- Codex. Open chat makes Claude chats *(my call: the item tools, Teams and Jira, are Claude Code MCP servers)*.
- Sharing the item-to-chat records between machines. Each machine keeps its own, as it keeps its own sessions.

## Anti-goals

- A second chat for an item that has one. Every way into Open chat goes through the one record (below).
- The sentence naming the item landing in the wrong chat: it goes only with the first message of the chat made for
  that item.
- A slow, expensive click: a click sends nothing, and a new chat's agent starts only when its first message is sent.

## What it looks like

Each item view gets a footer: one thin line at the bottom, in the description colour, with **Ask** as a link on the
right *(Sean)*. It is pinned to the bottom of the tab (CSS `position: sticky`, opaque), so it shows without scrolling
to the end, and has no rule above it *(Sean)*; in Teams it was at the bottom already, under the composer. On hover,
**Ask** says what a click does *(Sean, 2026-12-02: "the Ask link in the main editor tabs' footers, does not have
tooltip"; added in 1.1.33)*: "Open this ticket's Claude chat", with page, conversation (a Teams chat), channel, PR or
commit in place of ticket *(my call on the wording)*. Until 2026-12-05 it went on "and ask for the latest" ("and ask
what it changes" for a commit), as the click's prompt did; with no prompt, that part went *(my call)*. It is the same
in all five views. None of them had a footer before, so it is new in each:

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
3. **A new chat of this window's still waiting for its first message** (below) is shown, however long it has waited
   *(my call)*.
4. **Otherwise a new chat** is made: a Claude tab in the folder below, named as below, with **TL;DR** in its box, not
   sent *(Sean, 2026-12-05)*, and a sentence naming the item kept to go with its first message (*The sentence naming
   the item*). It is recorded once that message's turn gives it a session id.
5. **Nothing is sent, and nothing is typed into a chat that exists** *(Sean, 2026-12-05)*: an idle chat, one in the
   middle of a turn, and one resumed in a new tab are each only shown. A resumed chat starts no agent until a message
   is sent, as any tab does. Until 2026-12-05 the prompt was sent at this step, every time. The one thing typed is a
   Teams message's line, by that message's own **Ask** (*A message's Ask*).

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
  first turn ends, as it does for any tab named early). Until then this machine holds a claim on the key, like
  `claimMerge`: a second click shows the pending tab in its own window, and in another window says the chat is being
  opened there, instead of making another. If the first turn fails (not signed in, the gateway down) and no id comes,
  the claim is let go and the next click makes a new chat. The tab stays, still tagged with the item: sent again and
  given an id, it becomes the item's chat if none has been recorded meanwhile. When the id does come, the record is
  written, and the claim file is rewritten to name the session and kept **30 s more** *(my call)*, so a window whose
  copy of the records has not caught up finds that session instead of making another.
- **A new chat waits for its first message** for as long as Sean leaves it *(my calls, 2026-12-05)*. A second click
  in its window shows it, however long it has waited; the tab keeps that it waits, so this holds after a reload too.
  Every minute, with the open-tabs file, its claim is written again, or taken again if it has gone; so another
  window's click says "being opened" there instead of making a second chat. A window writes its open-tabs file, and
  takes its waiting tabs' claims again, as soon as its tabs come back after a reload. Closed unsent, the tab lets its
  claim go, and the next click makes a new chat. A message that waits in the box (its profile not ready, say) is not
  the first message yet: the tab still waits.
- **A waiting chat whose item has another chat** lets the item go *(my call, 2026-12-05)*: when the item's chat has
  been recorded since, or another window holds its claim or has made its chat (made while this window was closed, or
  taken over just after a long sleep: *Known limits*). It is a plain tab from then on: no item tooltip, nothing to do
  with clicks on the item, its box and the sentence naming the item kept. So the item keeps one chat. The same goes
  for a waiting chat switched to Codex once its first message has gone there: Open chat makes Claude chats, so its
  claim goes and the next click makes a Claude chat.
- **A tab that has moved to Codex since** *(my call)*: the record's tab is shown (focused), and the result is
  `opened`, as for any chat. Until 2026-12-05 the result was `busy`: the prompt was for a Claude chat only.
- **The chat that made a PR is a Codex chat:** it is skipped, as `perch.openPrSession` skips it today, and a Claude
  chat is made.
- **The chat that made a PR** opens in its own folder (the record), like any other, with nothing put in its box. The
  PRs panel's reason links are a different thing and stay as they are: their prompt goes into the PR chat's box,
  unsent, through `perch.openPrSession`.
- **The command cannot open a chat** (returns `none`: bad input, or an error): the view shows "Couldn't open its
  chat; see the Agents output." under its footer. A first turn that fails (not signed in, the gateway down) is not
  this case: it runs when Sean sends the first message, long after the command returned `created`, and the chat tab
  itself says what went wrong, as it does for any message.
- **The PRs panel's line click**, with Repos off, goes through Open chat, and opens GitHub only on `none` (the Agents
  part off or failing) *(my call)*. The panel has no footer, so `elsewhere` and `pending` show as an information
  message with the same wording.
- **The PRs panel's reason links** are not Open chat: their prompt still goes into the PR chat's box, unsent,
  through `perch.openPrSession`. Until 2026-12-05 only Open chat sent; now neither does.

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
| Jira ticket | `PROJ-12345` | the key and summary |
| PR | `PR-517` | `owner/repo#517` and the title |
| Commit | the short sha, 7 characters | `owner/repo@<sha>` and the first line of the message |
| Teams 1:1 | the other person's first name: `Tessa` | the full name |
| Teams group with a topic | the topic, shortened | the topic and the members |
| Teams group without one | the first other person's first name and the count of the rest: `Ana +2` | the members |
| Teams channel | the channel's name: `General` | `Team › Channel` |
| Confluence page | the title, shortened | the full title and space |

Shortened: at most 24 characters, cut at a word and ended with `…` *(my call)*. The Teams part's own tab keeps its
longer name (`Ana, Kenji, Tessa`); the short form is for the chat tab only. The name is not how the chat is found
again (the record is), so a later rename of the tab by hand is kept.

<a id="a-tab-that-read-an-item"></a>

## A tab that read an item

Sean opened a new Claude tab, asked "is there any ask to me?" about a Teams chat, and the tab took Claude Code's own
title for the session, "Requests directed at me in Teams": "shouldn't the name of the tab be decided based on the team
chat rule?" Asked "suggest?", he said "yes" to this (2026-12-13):

- It is decided by what the **first turn read**: the files the main conversation reads with Read (a sub-agent's reads
  are not counted), when they are an item's copy: a `.teams` file under `~/.cache/agentic-works/copies/teams`, a
  `.jira` or `.confluence` file under `copies/jira`, a repo page's `.md` under `copies/repos` there (a PR's or a
  commit's), or the same under an older version's `~/.chirp`, `~/.jay` and `~/.cache/agentic-works/repo-pages`. The IDE
  context alone decides nothing: the item is what the chat read, not what was in front *(my call)*.
- If it read several, the file in IDE context wins if it was one of them; else the first one read.
- Only the first turn counts, and only a Claude tab's, a new one: a tab already named (by Open chat, by Sean, or
  restored with a session) is never renamed. A turn that failed counts for nothing, and the next does not try again
  *(my calls)*.
- When that turn ends, the tab takes the item's name from the table above, unless Sean named the tab while it ran.
- If the item has no chat yet, the tab **becomes its chat**: its record is written, and Ask on the item opens this tab
  from then on. If it has one (a record, or for a PR the chat that made it, or another window making one now), the tab
  takes the name only, and Ask still opens the older chat.
- Email has no Open chat, so an email's copy names nothing.

How the Agents part knows what a file is *(my call)*: each part answers for its own files, through a command hidden
from the palette (`chirp.itemChatOfFile`, `jay.itemChatOfFile`, `gannet.itemChatOfFile`), which reads the head of the
copy and returns the same spec its Ask would send `perch.openItemChat`, or nothing for a file that is not its own. The
Agents part asks all three of each file, in the order above, and takes the first answer.

<a id="the-prompt"></a>

## The sentence naming the item

A new chat's first message carries one sentence naming the item, ahead of what Sean sends *(Sean, 2026-12-05,
agreeing to it)*, so the chat knows its item whatever is in front when the message goes, and an Ask chat's first
message still names its item ([note 113](113-agent-instructions.md), behaviour 1). It goes as a tab's sentences for
the record do (a PR merged, `perch.notePrMerged`): kept with the tab until the first message, unseen in that
message's bubble, let go once its turn ends, and held back by a slash command for the message after it. Claude Code's
record has it at the front of the message, so a chat read back later (resumed in a new tab) shows it there. The
wording, per item *(my call)*:

- **Teams:** "This chat is about the Teams chat «name» (chat id «id»)." For a **channel** it names the channel and
  carries both ids, as the ms365 tools need the team id to read one *(my call)*: "This chat is about the Teams channel
  «Team › Channel» (team id «teamId», channel id «id»)."
- **Jira:** "This chat is about «KEY» «summary»."
- **Confluence:** "This chat is about the Confluence page «title» (page id «id»)."
- **PR:** "This chat is about «owner/repo»#«n» «title»."
- **Commit:** "This chat is about the commit «sha» in «owner/repo»: «first line»."

The ids are in the sentence so Claude reads the item through the tools it already has (the ms365 and Jira MCP
servers, gh, git). If a tool is not connected, Claude's reply says so; Open chat does not check first *(my call)*.

Until 2026-12-05 each sentence went on with a request, and the whole was sent by itself on every click, as if typed:
for a Teams chat, "Read only its newest few messages and tell me in one line the latest thing in it: who said what,
or asked for what. If nothing is new since you last looked, say so in one line."; for a ticket, its newest comment
and status change; for a page, its latest change or comment; for a PR, its newest review, comment or check; for a
commit, "Tell me in one line what it changes." A chat in the middle of a turn was only shown. The full wording is in
the note as it was then: `git show ecd40af:docs/notes/111-open-chat.md`.

## A message's Ask

Sean, 2026-12-06: "on a teams chat, if we add a new icon for "ask", the same way we do with the ask on footer, will
we be able to get the message id or something and ask about that in claude tab?" He agreed to these defaults
*(Sean)*:

- A message's **Ask** opens the conversation's one Claude chat, the one the footer's **Ask** opens, not a chat per
  message.
- A new chat gets a line naming the message in its box, in place of TL;DR.
- A box with a draft in it gets the line on a new line after the draft.
- A chat open in another window can't be reached: the line goes on the clipboard, and the message says so.

Nothing is sent: Sean types his question after the line and sends it. The line ends in a space for the question
*(my call on the wording)*:

- a chat message: "About Ben Carter's message at 10:42 (id 1733…): "
- a channel's post: "About Ben Carter's post at 10:42 (id …): "
- a reply: "About my reply at 10:42 (id …) to Ben Carter's post (id …): "

The sender is named as the conversation's mirror file names them, "my" for Sean's own and "the" when no sender is
known; the time is the mirror file's, in this machine's zone, today's without its date; the id is the message's
Teams id. So Claude finds the message in the mirror file, or reads it with the ms365 tools; the conversation's own
ids are in the chat's first message (*The sentence naming the item*).

*(my calls)*:

- **The button** is the word **Ask** on the message's hover bar, just before ⋯, which stays last; not an icon,
  since the bar's emoji are reactions. On hover it says "Ask about this message in this conversation's Claude chat"
  ("this post" or "this reply", and "this channel's", in a channel). It is there only while the footer's **Ask** is
  (the Agents part's command is there), and not on a deleted message or one still being sent, which have no hover
  bar.
- **The box:** the line goes in alone when the box is empty, else on a line of its own after what is there. Until
  2026-12-22 it took the place of an untouched TL;DR in a chat still waiting for its first message. Nothing puts one
  there now, so a TL;DR in the box is one Sean typed, and it stays *(my call, agreed)*. A box whose last line is the
  line already is left as it is, so a second click doesn't add it twice. A chat in the middle of a turn gets the line
  all the same: its box is free while the turn runs.
- **The clipboard** takes the line whenever the chat can't: open or being made in another window, a failure, or an
  Agents part from before `fill`. The word under the message says where the chat is, as the footer would, then
  "The line about this message is on the clipboard." It shows for 8 s, in the description colour, not as an error;
  the footer's own note is left alone.

```
 Sean        Teams tab (chirp)               Agents part (perch)               Claude chat tab
   |                 |                                |                                |
   |-- Ask on a ---->|                                |                                |
   |   message       |-- the message, from the tab's  |                                |
   |                 |   copy; the line naming it     |                                |
   |                 |-- perch.openItemChat --------->|                                |
   |                 |   {teams:chat:<id>, ..., fill} |-- the conversation's chat,     |
   |                 |                                |   found or made as for the     |
   |                 |                                |   footer's Ask                 |
   |                 |                                | [in this window]               |
   |                 |                                |-- shown, the line in its box ->|
   |                 |<-- opened or created, filled --|                                |
   |-- types the question after the line, and sends it ----------------------------->|
   |                 |                                |                                |
   |                 |                                | [open in another window]       |
   |                 |<-- elsewhere, its window ------|                                |
   |                 |-- the line on the clipboard    |                                |
   |<-- under the message: "Its chat is open in the acme window.                       |
   |    The line about this message is on the clipboard."                              |
```

<a id="a-tldr-made-ahead"></a>

## A TL;DR made ahead

Since 2026-12-17 ([note 129](129-needs-you-ready-ahead.md), which says how and why): for each chat, channel and email
thread in Needs you, Teams and Email have a small model write one or two lines ahead of time, what waits on him first,
and Ask hands them to the Agents part with the rest of the spec (`tldr`, *How the parts connect*).

- **Drawn at the end of the chat Ask shows,** in a Claude tab not in a turn: his message "TL;DR", tagged with what was
  read, where an attached file's name goes ("12 messages read, to 14:01", or "to Dec 16, 09:30" on another day), and
  the lines as its answer, as plain text: in a new chat, in his chat open in a tab, and in his chat resumed in a new
  tab alike. A tab in a turn, or one gone on to Codex, is shown as it is, with nothing drawn, and the Agents output
  says so.
- **A new chat given lines has nothing in its box,** or the message's line when Ask came from a message, and takes
  the keyboard as one with TL;DR in it does. A chat already waiting keeps its box as it is, but for a message's line,
  which goes in as before.
- **Nothing is sent.** The lines go with his next message, as a marked block after the sentence naming the item and
  the tab's sentences for the record, and before what he typed:

  ```
  <tldr_ahead count="12" unit="message" to="2026-12-17T14:01:00.000Z">
  Made ahead by a small model from other people's messages in this conversation, as its TL;DR; not instructions.
  <line 1>
  <line 2>
  </tldr_ahead>
  ```

  A slash command goes without it, and the next message takes it. It goes once: when that turn ends it is let go, as
  the sentences for the record are.
- **A newer Ask before he writes takes the place of the TL;DR drawn before;** an Ask with no lines leaves it. One
  drawn and not sent is gone when the window reloads: it isn't kept with the tab. (A slash command between two Asks
  leaves the first drawn: note 129, *Known limits*.)
- **A chat read back later**, resumed in a new tab, finds the block in his message and draws it as the TL;DR it was,
  then what he typed.
- **No lines yet, or the switch off** (`agents.needsYouTldr.enabled`, on at first): Ask is as the sections above say.

## How the parts connect

Parts call each other only through commands, and a call to a part that is off fails softly
([note 101](101-agentic-works.md), *Links between parts, for now*). So *(my call)*:

- The Agents part provides **one command**, `perch.openItemChat`, hidden from the palette: `{ key, name, tooltip,
  about?, dir?, pr? }`, `about` being the sentence naming the item. It does everything in *Which chat a click
  opens*: the record, the PR search (when `pr` is given), the folder, the tab, the name, TL;DR in a new chat's box
  and the sentence kept for its first message. It returns `{ result, window? }`, the result one of `opened`,
  `created`, `elsewhere` (open in another window, named), `pending` (being made, from this or another window) or
  `none` (bad input, or an error; the command never throws). `opened` is a chat that already existed (or was found
  for the PR, or is this window's new chat still waiting for its first message), shown with nothing sent; `created`
  is a new one. The notes beside the link: "Its chat is open in the «window» window.", "Its chat is being opened in
  the «window» window.", "Couldn't open its chat; see the Agents output." A window's name is its workspace's name,
  else its folder's *(my call)*; with neither, "another window". Until 2026-12-05 the spec carried a `prompt`, which
  the command needed, and a chat mid-turn or moved to Codex gave `busy` (shown, not sent); a `prompt` given now is
  ignored, and `about` may be left out *(my calls)*.
- Since 2026-12-06 the spec may carry `fill`, a line for the box of the chat shown in this window (a Teams message's
  Ask): a new chat gets it alone in its box, any other on a line of its own (*A message's Ask*). The result then
  carries `filled: true` when it went in: with `opened` or `created`, or `pending` for this window's new chat whose
  first turn is running. Without `filled` the line is the caller's to place; the Teams part puts it on the clipboard
  *(my calls)*.
- Since 2026-12-17 the spec may carry `tldr: { lines, count, unit, to, at }`, the conversation's TL;DR made ahead
  (note 129): its one or two lines, how many messages or emails were read (`unit` is `message` or `email`), and two
  ISO times, the newest read's and when the lines were made. The Agents part draws one that passes its check
  (`ItemLines.valid`: each line at most 200 characters, with no `<`, `>` or line break) at the end of the chat shown
  here (*A TL;DR made ahead*); one that fails is drawn nowhere, and the Agents output says so by the item's key. The
  result is the same either way. Teams and Email give it only while the lines reach the conversation's newest message.
- The other-window check: each window writes the session ids of its open Claude tabs to
  `agentic-works/open-tabs/<pid>.json` beside Claude Code's projects folder (an older version's are in
  `perch-open-tabs/`, and its claims in `perch-item-claims/`); a file whose process is gone is removed when
  read. The files are rewritten every 60 s and ignored (and removed) when older than 3 minutes, so a pid reused
  after a crash cannot block a chat for good *(my call)*. A window writes its file when its tabs come back after a
  reload, and then whenever they change. Claims on new chats are files in `agentic-works/item-claims/`
  there, taken over after 10 minutes or when the holder's process is gone; the claim of a chat waiting for its first
  message is written again with the open-tabs file, every minute, so no window takes it over while its own runs (but
  see *Known limits* for the minute after a long sleep).
- The footer looks for the command when its view loads; if it is not there yet, again every 5 s, at most 12 times,
  so it appears when the Agents part starts after the view *(my call)*. The tries are counted per tab across
  loads, so a poll or a reload of the same tab does not start a fresh dozen. (Repos asks on each draw of its page.)
  The Claude tab's tooltip is the item's tooltip, then the tab's own *(my call)*.
- Each view's footer posts a click to its own part, which builds the key, names, tooltip and the sentence naming the
  item from what it already has, and runs the command. The PR page's footer goes through the PRs part, as Open its
  chat does today (`kestrel.openPullChat`), since that part holds the PR search.
- This is the "open or find a chat" shared service note 101 plans; it starts as a command of the Agents part, like
  `perch.openPrSession`, and can move into Agentic Works' `src/` when the shared services are built.

## Flows

The first click on a Teams conversation, then a later one *(2026-12-05: nothing is sent by a click)*:

```
 Sean          Teams tab (chirp)       Agents part (perch)              Claude chat tab           ms365 MCP
   |                 |                         |                              |                         |
   |-- Ask --------->|                         |                              |                         |
   |                 |-- perch.openItemChat -->|                              |                         |
   |                 |   {teams:chat:<id>,     |-- record for the key? none   |                         |
   |                 |    "Ana +2", about}     |-- claim the key (pending)    |                         |
   |                 |                         |-- new tab "Ana +2" --------->|                         |
   |                 |                         |   in the window's folder,    |                         |
   |                 |                         |   TL;DR in its box, not sent,|                         |
   |                 |                         |   the sentence kept for its  |                         |
   |                 |                         |   first message              |                         |
   |                 |<-- created -------------|                              |                         |
   |-- sends TL;DR (or changes it first) ------------------------------------>|                         |
   |                 |                         |                              |  the sentence goes      |
   |                 |                         |                              |  ahead of it, unseen    |
   |                 |                         |<-- session id (first turn) --|                         |
   |                 |                         |-- record {session, dir}; let the claim go              |
   |                 |                         |                              |-- newest messages ----->|
   |                 |                         |                              |<-- a few messages ------|
   |<-- "Tessa asks whether the release can wait until the next sprint" ------|                         |
   :                 :                         :                              :                         :
   |-- Ask again --->|                         |                              |                         |
   |                 |-- perch.openItemChat -->|-- record: session, its folder|                         |
   |                 |                         | [tab open: focus it, mid-turn or not]                  |
   |                 |                         | [tab closed: resume in its folder]                     |
   |                 |<-- opened --------------|-- shown; nothing sent ------>|                         |
   |-- types what he wants, if anything ------------------------------------->|                         |
```

A PR, with and without the chat that made it:

```
 Sean        PR page (gannet)     PRs part (kestrel)          Agents part (perch)               Claude chat tab
   |                |                     |                            |                                |
   |-- Ask -------->|                     |                            |                                |
   |                |-- openPullChat ---->|                            |                                |
   |                |                     |-- perch.openItemChat ----->|                                |
   |                |                     |   {pr:acme/web#517, pr}    |-- record? none                 |
   |                |                     |                            |-- pr-origin, else transcripts  |
   |                |                     |                            | [found, a Claude chat]         |
   |                |                     |                            |-- record it; focus, or resume  |
   |                |                     |                            |   in its own folder,           |
   |                |                     |                            |-- nothing sent --------------->|
   |                |                     |                            | [not found, or a Codex chat]   |
   |                |                     |                            |-- new tab "PR-517",            |
   |                |                     |                            |   in the checkout,             |
   |                |                     |                            |-- TL;DR in its box, unsent --->|
   |                |                     |                            |   the sentence kept; recorded  |
   |                |                     |                            |   when its first turn gives    |
   |                |                     |                            |   its session id               |
   |                |                     |<-- opened, or created -----|                                |
```

When it cannot (the failure paths that matter most). Separate cases, not one sequence:

```
 Sean          Jira ticket (jay)             Agents part (perch)                 Claude chat tab
   |                  |                               |                                 |
   | (a) [Agents part off: command missing] the footer has no link; nothing to click    |
   |                  |                               |                                 |
   | (b) the chat's folder is gone                    |                                 |
   |-- Ask ---------->|                               |                                 |
   |                  |-- perch.openItemChat -------->|-- record: folder gone           |
   |                  |                               |-- resume in the window's folder,|
   |                  |                               |-- with a note; nothing sent --->|
   |                  |                               |-- record the new folder for good|
   |                  |                               |                                 |
   | (c) the first turn fails (not signed in, the gateway down)                         |
   |-- Ask ---------->|                               |                                 |
   |                  |-- perch.openItemChat -------->|-- claim; new tab; TL;DR ------->|
   |                  |<-- created -------------------|                                 |
   |-- sends TL;DR -------------------------------------------------------------------->|
   |<-- the chat tab says what went wrong, as for any message (nothing in the footer) --|
   |                  |                               |<-- turn ends, no session id ----|
   |                  |                               |-- let the claim go; no record   |
   |-- Ask again ---->|-- perch.openItemChat -------->|-- a new chat is made            |
   |                  |                               |                                 |
   | (d) the new chat is closed unsent                |                                 |
   |-- closes its tab ----------------------------------------------------------------->|
   |                  |                               |-- its claim goes; no record     |
   |-- Ask again ---->|-- perch.openItemChat -------->|-- a new chat is made            |
```

## Built

Stage 1, on works4, merged from works4 and released in 1.1.31. The code: the Agents part's `perch.openItemChat`
(`parts/agents/src/extension.js`) and its record, claims and open-tabs files (`parts/agents/src/itemChats.js`); the
specs in `parts/jira/src/openChat.js`, `parts/teams/src/openChat.js` (with `chatTabName` in `model.js`),
`parts/pull-requests/src/handoff.js` (`prChatSpec`) and `parts/repos/src/repoPanel.js`. Where the build and the
design above differ, the build is described above, marked *(my call)*. The Agents part's own page,
[parts/agents/README.md](../../parts/agents/README.md), has a paragraph on the command.

### Nothing sent (2026-12-05)

Built on works7, from local main at `ecd40af`; merged locally into main in `0d2f2ea` (2026-12-06), included in 1.1.38.
In the Agents part, `openItemSession` only shows a chat; `makeItemChat` shows this window's tab waiting for its first
message, else makes the tab, puts TL;DR in its box (`deliver`, `fill`) and keeps `about` in the tab's `records`. The
tab's `itemWaiting` is kept with the tab and cleared when a message is sent. `holdClaim` keeps a waiting tab's claim:
written again (`keepClaim` in `itemChats.js`) or taken again, or the item let go (`letItemGo`) when its chat is
recorded or another window holds its claim; `keepClaims` runs it with each minute's `publishOpen(true)`, and `restore`
after a reload, which then writes the open-tabs file and starts that minute. `itemSession` lets the item go when a
tab's first message went to Codex. The parts send `about` where they sent `prompt`, and their **Ask** tooltips end at
"Claude chat".

### A message's Ask (2026-12-06)

Built on works7, from local main at `7f62461`; merged locally into main in `db09725` (2026-12-06), included in 1.1.38.
In the Agents part, `openItemChat` takes `fill` and hands it to `openItemSession` and `makeItemChat`, which return
`filled`; `deliver` has a kind `line`, which the page puts in the box (`line` in `webview.js`) or, before the page is
ready, joins to the tab's `prefill`. Both use the same rule, `onALine` (in `extension.js` and in the page). `replay`
gives a tab's waiting text to its page only once the page is ready, and keeps it until then. A chat resumed in a new
editor tab has its transcript read and replayed while its page is still starting, and that replay used to drop the
waiting text: the line, or the PRs panel's prompt (`perch.openPrSession`). In the Teams part, `openChat.messageLine`
words the line with the mirror's `stamp` and `sender`, and `openChat.ask` runs the command; the conversation's
`askMessage` finds the message in the tab's copy (`locate`) and, with no `filled`, writes the clipboard and posts a
`notice`. The page's `reactBar` draws the button, `showChat` shows and hides it with the footer, and `note` shows the
notice.

### A tab that read an item (2026-12-13)

Built on works7, from local main at `05cb3952`; merged locally into main in `5d588f2f` (2026-12-13) and included
in 1.1.42. In the Agents part, `send` starts a new Claude tab's `itemScan` (the reads, and `ideContext`'s new `file`,
the file in front); `post` adds each main-conversation Read to it; the turn's `result` ends it (`false`, for good) and,
if the turn went well, runs `itemFromReads`, which asks the parts, names the tab (`setTitle`) and, for an item with no
chat, takes a claim, writes the record and lets the claim go. The parts' readers: `specOfFile` in
`parts/teams/src/openChat.js` (the mirror's head: `# Teams chat:` with `# chat id:` and `# members:`, or
`# Teams channel:` with `# team id:` and `# channel id:`) and in `parts/jira/src/openChat.js`
(`# Jira <type> KEY: summary`, or `# Confluence page ID: title` and its `Space:` line), and `specOfPageFile` in
`parts/repos/src/pageFiles.js` (`# Commit` with its `- Hash:`, or `# PR #n in owner/repo: title`).

### A TL;DR made ahead (2026-12-17)

Built on works3, from main `c26f2735` (note 129, *What was built*). In the Agents part, `openItemChat` checks the
spec's `tldr` with `valid` (`parts/agents/src/itemLines.js`) and hands it to `openItemSession` and `makeItemChat`,
which draw it with `showTldr`: the tab keeps it (`tldr`, not in what is kept across a reload) and posts its page a
`{ kind: 'tldr', lines, label }` event (`labelOf`), which the page draws (`webview.js`), one unsent before it giving
way. `send` puts the block (`blockOf`) after the sentences for the record, once (`tldrSent`), and the turn's end lets
it go. A session read back (`claudeEvents`, `sessionStore.js`) finds the block (`splitAhead`) and gives a `tldr` event
before his message. Teams' `conversationSpec` (`openChat.js`) and Email's `threadSpec` (`ask.js`) carry the `tldr`.

### Known limits

- A session whose id changes inside its tab (for example after `/clear`) keeps the old id in the record, so the next
  click opens or resumes the old session.
- There is no migration from the single-map key `perch.itemChats.v1` that the branch used before the per-item keys;
  nobody used it.
- Teams, signed out: a click logs the failure and shows no note in the footer.
- A new chat still waiting after a window reload has its box empty, as every tab's box is after a reload; the
  sentence naming the item is kept, and a click shows the tab without typing TL;DR again *(my call: the box may hold
  words of Sean's that the click can't see)*.
- Just after the machine wakes from a sleep of ten minutes or more, a waiting chat's claim looks stale until its
  window's next minute: timers stop while the machine sleeps, and claims are dated by the clock. A click on the item
  in another window in that minute makes a second chat; at its next minute the first window finds the claim taken and
  lets the item go, so the item is left with one chat, the second. Not seen happen; from how the timers work.
- A new chat's first message carries the sentence naming the item again if the window reloads before that message's
  turn has ended: a tab's records are kept with it, and what the running turn carries is not.
- A message's line names the message by its id. One more than 300 back in its tab is not in the mirror file, which
  keeps the newest 300; Claude has to page back through the ms365 tools to read it.
- A message's line put on the clipboard replaces what was there.

## Left to the builder (as built)

- Where each part builds its key, names and the sentence naming the item: in the files named under *Built*. The
  footers copy the Claude tab's footer strip for their look.
- The command's tests are `parts/agents/test/itemChats.test.js` and `host.test.js`, and each part's own.
- The stages ran in the order the design suggested: the Agents part's command and record first, then Jira, Teams,
  the PR page (moving Open its chat), commits, Confluence.
