# 620 — Teams: the chats that need you, and what the badge counts

Back to [600](600-needs-you.md).

A design, 2026-12-11, from a conversation with Sean on works7; he approved it the same day ("yes"). Built on works7,
from `9b5b7359` to `f7253594`, run subagent-driven: a fresh implementer and a reviewer for each task, then a review of
the whole branch and one wave of its fixes. Merged locally into main in `4fc66b24` and
included in 1.1.39. What Sean said or
agreed is marked *(Sean)*; what I decided is marked *(my call)*, for him to check. The Teams part's own design is
[note 310](310-teams.design.md), and its README is [here](../../parts/teams/README.md).
Email's Needs you, which this follows where it can, is [note 320](320-email.design.md). The calls made while planning
the build are in [Settled while planning](#settled-while-planning-2026-12-11), and those made while building it in
[Settled while building](#settled-while-building-2026-12-11). Each row's TL;DR, made ahead by a small model, came on
2026-12-17 with [note 630](630-needs-you.ready-ahead.md): [A TL;DR ahead](#a-tldr-ahead-2026-12-17), below. Since
2026-12-23 a row and its chat's own line are one alert, and a row he has read leaves unless it asks him something:
[One alert](#one-alert-2026-12-23), below. Since 2026-12-30 a click on a chat's number marks it read:
[A visit clears the number](#a-visit-clears-the-number-and-so-does-a-click-on-it-2026-12-30), below.

**Built.** The plan was `docs/superpowers/plans/2026-12-11-teams-needs-you.md`; the last commit that has it is
`adec478f`. There is no PR: works7 was merged locally into main in `4fc66b24` and included in 1.1.39.

## Why

Sean, 2026-12-11. A colleague sent an urgent ask to a group chat of three people, addressed to Sean and the third
person by name in the text ("<name>/Sean, we need …"), not with Teams' @mention. The Teams icon's badge counts only
unread @mentions, so it stayed at zero, and the message sat unread *(Sean: "i did not even read it for a while, even
though i was tagged since only my name was used in the chat")*.

The same chat shows two things a rule for chats has to handle:

- **A name typed in the text is not an @mention.** Nothing in the message marks it as being for him.
- **Posting later in a chat is not answering.** His next message there, an hour later, was about something else.

## What Sean decided

- **The badge can count any new message, not only @mentions** *(Sean: "can we make it configurable? count metions
  only versus any new message?", then "for now, i need to enable the badge on any new message")*.
- **A Needs you folder for chats, built together with that** *(Sean: "i want to implement needs you folder
  together")*.
- **Mentions-only is switched on and off from the Teams sidebar, not only in Settings** *(Sean: "is there a good way
  for user to turn the mention only on/off from the ui, instead of just the generic settings page?")*.
- **How the folder, the badge and the switch fit together** *(Sean: "yes", to my proposal)*:
  - Needs you is the first section of the Teams sidebar, above Chats, as in Email, and the badge counts it.
  - A one-to-one chat lands in it whenever the other person spoke last.
  - A group chat follows the switch. With mentions only on, only a message that @mentions him lands it there. With
    the switch off, any new message does.
  - A channel lands in it when a post @mentions him, whichever way the switch is set.
- **What takes a chat back out** *(Sean: "yes", to my proposal)*:
  - A one-to-one chat or a mention leaves when he posts in that chat after it, or clears it, as in Email. Opening or
    reading it doesn't take it out. *(Changed on 2026-12-23: once he has read it, it leaves unless it asks him
    something. [One alert](#one-alert-2026-12-23), below.)*
  - A group chat's new messages, with the switch off, leave once he has read them.

## Goals

- A message waiting on Sean in a chat raises the badge at the next poll (30 seconds while the window is focused).
  That holds whether the message @mentions him, or is new in a group chat with the switch off, which covers a name
  typed in the text.
- A one-to-one or an @mention that he has read but not answered stays in Needs you until he answers or clears it. (Since
  2026-12-23, one that asks him something.)
- The switch is one click away in the Teams sidebar.
- The badge shows in every window from the start, before the Teams sidebar has been opened *(my call)*.

## Non-goals

- **Judging what a message asks.** An agent that reads messages and keeps only real asks is later, as in note 320's
  *Later: agent-based rules*. It would also tell an unrelated post from an answer. (Since 1.1.50 a small model takes out
  the rows it is sure ask nothing of him, until 2026-12-31 to a folded list, *Not for you*:
  [note 610](610-needs-you.rules.md). It doesn't tell an unrelated post from an answer.)
- **Unread channel posts beyond @mentions.** The Teams part does not track read state for channels.
- **Chats beyond the 50 most recently active.** The chat list's limit stays. (Since 1.1.43 each press of *More chats…*
  reads 50 more, until a reload or a sign-out, and Needs you judges every chat read:
  [note 310](310-teams.design.md#polling-and-mentions).)
- **A name typed in the text, read as a mention** *(my call)*. With the switch off, the group chat's new messages
  count anyway, which covers it in small chats. Matching his name in text would light up on every "Sean" in big
  chats.
- **Toasts or sounds** *(my call, as in Email: the badge is the indicator)*.

## Anti-goals

- **A folder that fills with chatter.** That is why a group chat's new messages leave once read, not once answered.
- **A Clear that holds in one window and not another**, or a badge that differs between windows of one editor.
- **Changing the Chats list.** Its bold, red @ and pulse stay as they are. (Until 2026-12-23: now they end with the row,
  [One alert](#one-alert-2026-12-23), below.)

## What there is today

As of main `6ea0fa44`, before this was built:

- **The badge** counts unread @mentions only: chats that @mention him and are unread, and channels with a mention not
  yet opened (`parts/teams/src/sidebar.js`, `post()`). It is set only once the sidebar has been opened in the window,
  because a webview view has no badge before VS Code resolves it (note 320, *What there is today*).
- **The chat list** is the 50 most recently active chats, read every 30 seconds while the window is focused and every
  2 minutes when it isn't. A chat is unread when its last message isn't his and is newer than Teams' read time for him
  (`viewpoint.lastMessageReadDateTime`; `model.isUnread`).
- **Chat mentions:** an unread chat whose last message changed has its 20 newest messages read. A message after the
  read time whose mentions include his user id flags the chat. The flag clears when the chat stops being unread, or
  when he opens it. Flags are kept per editor, in global state `chirp.mentions`.
- **Channel mentions:** while channels are on, a search for his name runs every 60 seconds. A hit in a channel whose
  message @mentions him flags the channel until he opens it. Mentions inside thread replies can be missed (the Teams
  design's *Known gap: mentions in channel replies*).
- **Bots and apps are not told apart.** Only `from.user.id` is read (`model.fromId`), so a message from an app
  (`from.application`) or a system event counts as someone else's: it makes a chat unread.
- **The sidebar** is a webview with two sections, Chats and Teams and Channels. A row is bold when unread, and has a
  red @ and a pulse while it mentions him unread. Rows have no buttons.
- **The view's … menu** has Sign In and Sign Out. Refresh is on its title bar.
- **Between windows** nothing is shared but the sign-in. Each window polls on its own and keeps its own state.
- **VS Code gives an extension's menu items no checkmark.** In VS Code 1.148, a contributed menu item has only
  `command`, `alt`, `group`, `submenu` and `when`, and a contributed command has no `toggled` (checked in its schema's
  strings). So a switch in a menu is an item whose words say what clicking it does.

## What counts

*The rules as the code has them on 2026-12-18, beside the other parts', and where the code differs from this section:
[note 610](610-needs-you.rules.md).*

Needs you has one row per chat or channel *(my call, as one row per thread in Email)*. A chat or channel is in it
while one of these holds. In each, "a person" means a message from a user who is not him: a message from an app or
bot (`from.application`), a system event (`messageType` other than `message`) or a deleted message never counts, and
is skipped when working out who spoke last *(my call)*.

1. **A one-to-one chat where the other person spoke last** *(Sean)*.
   - It leaves when he posts in the chat *(Sean)*, or clears it.
   - Once he has read it, it leaves unless it asks him something *(Sean, 2026-12-23: One alert, below; until then
     opening or reading it didn't take it out)*.
   - A clear holds until the other person's next message, which brings it back *(my call, as in Email)*.
2. **A group chat with a message that @mentions him**, whichever way the switch is set *(Sean)*.
   - It leaves when he posts in the chat after that message *(Sean)*, or clears it.
   - Once he has read it, it leaves unless it asks him something, as in rule 1.
   - A later message that @mentions him brings it back, even after a clear.
3. **A group chat with a new message, while the switch is off** *(Sean)*: a message from a person that Teams' read
   time for him hasn't reached.
   - It leaves once he has read it, here or anywhere in Teams *(Sean)*, once he posts after it, or once he clears it.
   - When one chat has both a mention and new messages, the mention's rule holds, so reading alone doesn't take it out
     while the mention asks him something *(my call)*.
4. **A channel with a post that @mentions him**, found by the channel search *(Sean)*. A reply that does counts too
   (since 1.1.54 read through its thread, and there are two searches:
   [note 310](310-teams.design.md#channel-mentions-the-first-name-replies-and-the-ismentioned-search-2026-12-22)).
   - It leaves when he replies in that post's thread, or posts in the channel after it *(my call: the channel's
     "posting after it")*, or clears it.
   - Opening the channel stops the pulse in Teams and Channels, as today. It takes the row out too when its tab shows
     the mention, unless that asks him something (since 2026-12-23: One alert, below; until then it never did).

Since 2026-12-20, someone else's reply that quotes one of his messages is a mention of him too, in rules 2 and 4 and
wherever else a mention counts (*A reply that quotes him*, below).

Also *(my calls)*:

- **Meeting chats are group chats.**
- **A chat Teams hides for him** (`viewpoint.isHidden`) never counts.
- **@everyone in a group chat is not a mention of him.** Graph records it as a mention of the chat, not of him, and in
  a big chat it is mostly announcements. With the switch off, it counts as a new message, as any other does.
- **There is no mute.** Graph doesn't say which chats he muted in Teams, so with the switch off a muted chat counts
  while it has new messages.
- **The first start looks back 7 days**, as Email does:
  - one-to-ones whose other person spoke last within the last 7 days;
  - group chats' @mentions within the last 7 days that he hasn't answered, from the 20 newest messages of each group
    chat active in that time, read once;
  - new messages by Teams' read time, within the last 7 days;
  - channel mentions among the channel search's first results within the last 7 days.
- **What changes for everyone**, since mentions only stays the default: unanswered one-to-ones now count, and an
  @mention now counts until he answers or clears it, not only while it's unread (since 2026-12-23 while it asks him
  something).

## The switch

- **A setting, Teams › Needs You: Mentions Only** (`teams.needsYou.mentionsOnly`, a boolean, on by default *(my call:
  as today)*). Its words: "In group chats, a message that doesn't @mention you doesn't need you. Off: every new
  message does." A change applies at once, without a reload *(my call)*.
- **It is a user setting, which a workspace can't change** (`scope: application`) *(my call)*. Each editor keeps its
  own settings, so his windows of one editor agree, and two editors differ only if he sets them differently. The
  shared records hold every fact whatever the switch (*Checking*), so editors with different settings don't undo each
  other's rows.
- **In the view's … menu**, an item says what clicking it will do *(my call, since VS Code has no checkmark for it)*:
  - **Count Every New Message** while mentions only is on (`teams.needsYou.mentionsOnly`).
  - **Count Mentions Only** while mentions only is off, or the @mentions are (`teams.needsYou.groupMentions`).
  - With mentions only on and the @mentions off, both show.
  - Each sets its setting for the user; **Count Mentions Only** switches the @mentions on as well.
- **Needs you's line says which is on**, muted: "Needs you 3 · mentions only", or "· every new message" *(my call: the
  menu's words name the other choice, so the line shows the one in force)*.
- **Each rule may be switched off** ([note 613](613-needs-you.rule-switches.md)): `teams.needsYou.oneToOne`,
  `.groupMentions` and `.channelMentions`, user settings, on by default.
  - A rule that is off takes its rows out of Needs you, and with them the badge's count, the TL;DR runs and the TL;DR
    that Ask and the copies hold.
  - The checks and the records go on as before, and what he reads and is done with is still written so. So what still
    waits is there when the rule is on again.
  - The heading says "1 rule off" or "2 rules off", the empty line and `needs-you.teams` name them, and with no rule
    that lets a group chat in, the heading leaves out "mentions only".
  - With the @mentions off and every new message on, a mention counts as any new message does. The model still judges
    the message it would with no rule off. So while an @mention waits, a later message of that chat stays up until he
    has read it, and what he is done with isn't back once the rule is on again *(my call)*.
  - **Count Mentions Only** switches the @mentions on too, and is offered while they are off.

## What it looks like

### The badge

- **It counts Needs you's rows** *(Sean)*, one per chat or channel. There's no badge when none count. Since 1.1.50 a
  row that the model is sure asks nothing of him isn't one ([note 610](610-needs-you.rules.md)), and since 1.1.48 a due
  meeting's reminder adds to it ([note 313](313-teams.calendar.md#reminders-designed-2026-12-18)).
- **Its tooltip names them**, newest first, at most three *(my call, as in Email)*: "2 chats need you: Ben Carter;
  Ops, Ana, Ben". Past three, it ends "; and 2 more".
- **It shows from the window's start.** A hidden, empty tree view in the Teams container carries it, as Email's
  `pigeon.badge` does *(my call)*. VS Code adds up the badges of a container's views, so the sidebar's own view
  carries none. Whether VS Code shows a hidden view's badge is Email's open live check; if it doesn't, the badge moves
  to the sidebar's view, where it shows once the sidebar is opened, as today.

### Needs you in the sidebar

```
 TEAMS: CHATS AND CHANNELS                        ↻  …
 ▾ NEEDS YOU  3 · every new message
   (BC) Ben Carter                                   ✓      <- Clear, on hover
        Can you look at the deploy before 3?
        Ops, Ana, Ben                              @
        Ana: @Sean the keys are rotated, can you check…
        Platform › Releases                        @
        Ana: @Sean can you sign off on v8?
   CHATS
   ...
   TEAMS AND CHANNELS
```

- **Needs you is the first section** (since 1.1.46 under Today, the calendar's, while that shows:
  [note 313](313-teams.calendar.md#the-today-section-sidebar)), open at first *(Sean)*, with its count and the switch's
  state on its line. A click on its line folds it, and it stays folded in that window; Chats and Teams and Channels
  don't fold *(my call)*.
  When nothing counts there is no count, and one line under it: "Nothing needs you." *(my call, as in Email)*. In its
  place, "Checking…" shows until the window's first chat poll that isn't stopped ends, whether or not the folder is
  this account's, and again after Sign Out or a lost sign-in, until the next sign-in's first such poll. Either way it
  shows only while the folder holds no record: a lost sign-in keeps the records, so when it is back the rows show at
  once. A window whose folder names another account shows no rows and "Nothing needs you." The filter narrows it as
  it narrows Chats *(my call)*.
- **Empty, the heading is a plain line** *(Sean, 2026-12-27: "need you folders on sidebars, they currently are still
  clickable when empty. can we make it not clickable when empty?")*: no arrow, and a click, Enter and Space do nothing.
  "Nothing needs you." or "Checking…" is under it, also when he had folded it, and his fold is back with the next row
  *(my calls)*. Rows that only the filter box hides count. The same goes for Email ([note 320](320-email.design.md)),
  Jira and Confluence ([note 621](621-needs-you.jira.md)) and Repos ([note 512](512-repos.review-requests.md)). Built on
  the branch `needs-empty`, merged locally into main in `e78a3daf` and included in 1.1.60, 2026-12-27. With no arrow the
  heading starts where the headings with none do *(Sean, 2026-12-28: "[it] should be aligned to the CHATS level,
  right?")*: Chats here, the quick links in Email, Workspaces in Repos; until then the arrow's place stayed empty before
  it. Built on the branch `needs-align`, from local main at `452fbe33b`, merged locally into main in `06272bcf` and
  included in 1.1.62. Jira's and Confluence's, which had been left as the headings around it have arrows, starts at the
  side bar's 8 px too *(Sean, 2026-12-28: "jira has the same issue")*: branch `needs-align-jira`, from local main at
  `dc167ea4`, merged locally into main in `d4bbccbd` and included in 1.1.62.
- **The heading folds and opens with Enter and Space** as well as a click. Enter on Clear clears without opening the
  row, and a folded section's rows are skipped by the arrow keys *(my call)*.
- **A row looks like a chat row** *(my call)*: the photo for a one-to-one (since 1.1.42 two photos for a group chat and
  a calendar for a meeting's: [note 330](330-people.photos.md#group-chats)), the chat's name (a channel as "Team ›
  Channel"), and a red @ when a mention keeps it there. Under it is the start of the message that keeps it there,
  with the sender's first name in a group chat or channel. Hovering shows the sender's name, that message's first
  lines, and its date and time; once the row's TL;DR is made, its lines first (*A TL;DR ahead*, below). It doesn't
  pulse: the pulse stays in Chats.
- **Clicking a row** opens the chat or channel in its tab, as from Chats.
- **Clear** is a button on the row, on hover, as in Email *(my call)*. Its tooltip is Email's: "Clear: done, or not
  for me". The row goes at once, and within seconds in his other windows and editors. Since 2026-12-23 the chat's own
  line goes quiet with it, and the chat is marked read in Teams (*One alert*, below).
- **The chat stays in Chats too**, looking as it does today (since 2026-12-23, quiet once its row is cleared).

## How it works

### The parts

| What | Where |
|---|---|
| The rules, as pure functions | `parts/teams/src/needsYou.js`, new: whether a chat is in, and which message keeps it |
| The records, shared by windows and editors | `parts/teams/src/needsStore.js`, new: `~/.config/agentic-works/teams/needs/` |
| The checks | `parts/teams/src/extension.js`: the chat poll and the channel pass gain the reads below |
| What the checks, the records and the view say to each other | `parts/teams/src/needsCheck.js`, new |
| The section, its rows and Clear | `parts/teams/src/sidebar.js`, `media/sidebar.js`, `media/sidebar.css` |
| The badge | a hidden tree view in the Teams container, set on every change |
| The switch | `teams.needsYou.mentionsOnly` and two commands in the view's … menu, in `parts/teams/package.json` |

### Checking *(my calls)*

- **No new timers.** Needs you is worked out on the chat poll (every 30 seconds while focused) and on the channel pass
  (every 60 seconds while focused), both 4× slower unfocused.
- **What a poll reads beyond today's:**
  - **Every group chat whose last message changed since the last poll, read or not**: its 20 newest messages. Today
    only unread chats are read. Reading the rest means a mention he reads on his phone before the next poll still
    lands in Needs you. The messages judged are all 20, within the look-back, not those after his read time.
  - A one-to-one only when its last message is a system event, an app's or deleted, to find the last person who
    spoke. Otherwise the list's preview says who spoke last.
  - At the first start, the 20 newest messages of each group chat active in the last 7 days, four at a time.
  - On each channel pass, for each channel mention in Needs you, its post's replies and the channel's newest posts,
    to see whether he has answered.
- **Each chat stands alone.**
  - A chat whose read fails with a 403 or 404 keeps its record as it was, but for what the chat list says of it (its
    read time, whether it is hidden), and the poll goes on with the others.
  - A 429, or being offline, stops the poll's remaining reads. Their records stay as they were until the poller's
    backoff lets the next poll in, and the "Teams is throttling, retrying" note shows, as today.
  - A sign-in lost during a poll's reads stops the reads too, and the window signs out once that poll ends, as it did
    before Needs you. It isn't logged once per chat.
- **The first start's look-back goes chat by chat.** The folder keeps when it starts (the first start, less 7 days),
  and no older message counts. A chat is done once its read has worked, and its record says how far it was read; the
  rest are read on later polls, and windows that start later read only the chats with newer messages. The list of
  channel search hits Needs you has looked at is kept with the look-back's start, so when the folder is emptied
  elsewhere (another editor's Sign Out, or another account) and this window claims it again with a new start, the hits
  in the new look-back are fetched once more, as at the first start.
- **The records hold facts, not the switch's answer.**
  - Each says why the chat is in: the other person spoke last, a mention, or new messages. It holds the message that
    keeps it there and that message's time, and how far the chat has been answered, read or cleared; since 2026-12-23
    also how far it is done with, having been read (`done`: *One alert*, below).
  - Every window records all three kinds of fact, whatever its own switch. It shows and counts the rows by its own
    switch.
- **A record only moves forward.** A window may have read Graph before another window saw a newer answer, read or
  clear. So for the same message, answered, read or cleared beats "in", and only a newer message brings a row back.
  This is as Email's store never undoes an answered or cleared email (note 320, *Checking*).
- **The records are shared**, as Email's are, so that a clear holds wherever he has Agentic Works:
  - one file per chat or channel, in `~/.config/agentic-works/teams/needs/` (folders mode 700, files 600), written to
    a temp file and renamed;
  - each window watches the folder, so a clear shows in the others within seconds;
  - each window sets its badge from the folder as soon as it starts, when the folder's account is the one its editor
    last signed in with;
  - an account file says whose the records are. Another account, or Sign Out, empties the folder. A poll that began
    under the old sign-in checks before each write and writes nothing more, as Email's checks do;
  - a window that is signed in shows Needs you for the account it is signed in as, as soon as it learns who that is:
    also after a start that was offline with nothing saved from an earlier run, and after a sign-in settings change
    made while offline. A saved profile of another account gives way to the real one, whose folder then shows
    nothing.
- **A lost sign-in** keeps the records and clears the badge until the sign-in is back, as Email does. Sign Out is the
  case that empties the folder.
- **Answering from the Teams part's own message box** takes the chat's row out at once, and the next poll confirms it.
- **A clear** records the message it covers. A newer message that counts brings the row back.
- **What he does in the part writes to the folder only while the folder names the account shown:** marking a chat read
  by opening it (since 2026-12-23, a channel's mention too, when its tab shows it), answering from the part's own box,
  and Clear.
- **A deleted message:** a chat whose last message is deleted, while its record still holds that message (as the
  newest from the others, or as the mention), is read at the next poll, and the row takes the next older message that
  counts, or goes. A read that fails is tried again at each poll, and the deleted words show until one works. A
  channel's deleted mention is seen at the next channel pass, which takes its row out.
- **Channels switched off, or refused:** channel rows don't count and aren't checked. Each channel is checked only
  while channels are on, also when the refusal comes during a channel pass; without this, a 403 for want of permission
  would take a mention out of the shared folder for every window. A post that has gone (404), or a team he has left
  (403), takes its row out.

## Flows

A group chat's new message with the switch off, in two windows. It is read elsewhere, a slower window can't bring it
back, and a 429 changes nothing:

```
 Graph                    Teams part (window A)        needs/ folder                 Teams part (window B)
   |                             |                            |                             |
   |<-- GET /me/chats -----------|                            |                             |
   |-- Ops chat changed, unread ->|                           |                             |
   |<-- GET its 20 newest -------|                            |                             |
   |-- Ana's message, no mention->|                           |                             |
   |                             |-- write: new, Ana's ------>|                             |
   |                             | row, badge 1               |-- watch: changed ---------->|
   |                             |                            |                             | row, badge 1
   |   (Sean reads it in Teams on his phone)                  |                             |
   |<-- GET /me/chats -----------|                            |                             |
   |-- Ops chat: read time past Ana's message ->|             |                             |
   |                             |-- write: read up to it --->|                             |
   |                             | badge 0                    |-- watch: changed ---------->| badge 0
   |                             |                            |<-- write: new, Ana's -------| (B read Graph before
   |                             |                            | [refused: read beats "in"   |  Sean read it)
   |                             |                            |  for the same message]      |
   |<-- GET /me/chats -----------|                            |                             |
   | [429 Too Many Requests]     |                            |                             |
   |-- 429, Retry-After -------->|                            |                             |
   |                             | backs off; no record changes; badge and rows stay; "retrying" note
```

A one-to-one: opened, answered from his phone, then back with a newer message and cleared in another window:

```
 Graph                    Teams part (window A)        needs/ folder                 Teams part (window B)
   |                             |                            |                             |
   |<-- GET /me/chats -----------|                            |                             |
   |-- Ben's chat: last from Ben ->|                          |                             |
   |                             |-- write: spoke last, Ben's>|-- watch: changed ---------->| row, badge 1
   |                             | row, badge 1               |                             |
   |   (Sean opens Ben's chat in window A: it asks him something)                           |
   |<-- mark read for Sean ------| the row stays: he has read it, not answered it             |
   |   (Sean replies from his phone)                          |                             |
   |<-- GET /me/chats -----------|                            |                             |
   |-- Ben's chat: last from Sean ->|                         |                             |
   |                             |-- write: answered -------->|-- watch: changed ---------->| badge 0
   |                             | badge 0                    |                             |
   |   (Ben writes "thanks")     |                            |                             |
   |<-- GET /me/chats -----------|                            |                             |
   |-- Ben's chat: last from Ben ->|                          |                             |
   |                             |-- write: spoke last, newer>|-- watch: changed ---------->| row, badge 1
   |                             |                            |<-- Clear -------------------|
   |                             |<-- watch: changed ---------|                             | badge 0 at once
   |                             | badge 0                    |                             |
```

## Constraints

- **No new Microsoft permission.** Everything above is read with what the Teams part already asks for: chats and their
  messages, and channel posts and their replies.
- **Tests never touch the real `~/.config/agentic-works`.** The records' folder can be set by the tests.
- **The Chats list, the mention pulse and the red @ are unchanged** (until 2026-12-23: *One alert*, below).
- **Public repository.** No company names. Examples use Acme Works, Example, and made-up people.

## Left to the builder

- The records' shape and file names, and the store, which can start as a copy of Email's (`parts/email/src/store.js`;
  parts don't load each other's files).
- How the section is drawn and collapses, and how Clear looks, within *What it looks like*.
- The commands' ids, and where in the chat poll the extra reads go, within *Checking*.
- How the hidden badge view is registered, as Email's is.

## Known limits

Expected from the design:

- **Only the 50 most recently active chats are seen** (since 1.1.43, 50 more at each press of *More chats…*, until a
  reload or a sign-out). A chat that falls out of the list keeps its row, as it was, until he clears it or the chat
  comes back.
- **A name typed in the text counts only with the switch off**, as a new message, never as a mention.
- **Posting anything after a mention takes it out**, even a post about something else, as Sean's own chat shows. The
  agent-based rules, later, could tell them apart.
- **Mentions inside channel thread replies can be missed**, as today, and @team and @channel mentions don't name him.
  (Since 1.1.54 a reply that a search finds is missed only when its hit has no usable link and its thread is older than
  the channel's 20 newest posts:
  [note 310](310-teams.design.md#channel-mentions-the-first-name-replies-and-the-ismentioned-search-2026-12-22).)
- **@everyone in a group chat counts only with the switch off**, as a new message.
- **A chat muted in Teams counts** with the switch off, while it has new messages.
- **The first start reads up to 50 chats.** After the update, every window that starts before the look-back's marker is
  written reads them too, and the poller's backoff absorbs a 429.
- **Reading every changed group chat costs reads.** Each poll reads the 20 newest messages of every group chat whose
  last message changed, read or not, where today only unread ones are read.
- **Channel mentions need channels switched on** in the Teams part.
- **Nothing is checked while VS Code is closed.** The first poll after it opens sees each chat as it is then.
- **Whether VS Code shows a hidden view's badge** before the sidebar opens is still a live check, as for Email.
- **A read sees a chat's 20 newest messages.** A mention further back, in a burst of more than 20 messages between
  two polls, is missed.
- **A reply in another thread of the channel** doesn't answer a mention.
- **A window whose folder names another account** (two accounts signed in at once, in two editors) shows nothing in
  Needs you until it signs in again.
- **The records stay until Sign Out:** one small file for each chat or channel active since the first start.

Found while building:

- **A deleted message that isn't a chat's last** is seen only when the chat is next read, when a newer message comes.
- **An edited message shows its new words when the chat is next read** (Settled 1): an edit alone doesn't make the
  chat read again. The one exception is a one-to-one's last message, which shows them at the next poll if the chat
  list's preview carries the edit. Whether it does is still a live check.
- **A window whose records folder is deleted while it is open** stops hearing other windows' changes until it is
  reloaded, though its own polls still update it.
- **A window whose sign-in is already lost, before it knows it,** can claim at its channel pass a folder that another
  window's Sign Out just emptied. The folder then names the account again, with no records.
- **A refusal of channels that lands after a channel's check began** can still take that channel's mention out (search
  is slow, so the teams list's 403 nearly always lands first). A login that can list teams but not read their messages
  takes channel rows out for every window.
- **The folder has no lock.** Two windows writing the same record in the same instant can lose one write, and a window
  claiming the folder in the instant another editor signs in as another account can empty that account's records. Two
  windows claiming a folder that names no account in the same instant can lose what the first wrote, until its next
  poll.
- **A 429 on a read only Needs you needs backs the chat poll off**, as a 429 on Chats' own reads does, so Chats' next
  update comes later.
- **Signing in as another account with no Sign Out between** (a sign-in settings change, or Sign In while signed in)
  shows "Nothing needs you." rather than "Checking…" until that account's first chat poll ends.

## Asked of Sean (2026-12-11)

1. **What the badge counts.** Sean asked for it to be configurable: mentions only, or any new message.
2. **A Needs you for chats.** Sean: "i want to implement needs you folder together".
3. **A switch in the sidebar.** I proposed an item in the view's … menu. (I first said it would show a checkmark; VS
   Code doesn't allow that for an extension's menu items, so the item's words say what clicking does.)
4. **How they fit, and what takes a chat out.** Sean: "yes" to each, as in *What Sean decided*.

## Settled after the builder check (2026-12-11)

A builder read this note against the code before Sean did. No question needed Sean; these are my calls, each in its
section:

1. **Every changed group chat is read, read or not**, so that a mention he reads on his phone before the next poll
   still lands in Needs you (*Checking*).
2. **The records hold facts, and each window counts by its own switch**, a user setting, so that editors with
   different settings don't undo each other's rows (*The switch*, *Checking*).
3. **A record only moves forward**, so that a window that read Graph before another saw an answer can't bring a row
   back (*Checking*).
4. **A failed read holds back only its own chat**, and the first start's look-back goes chat by chat (*Checking*).
5. **@everyone isn't a mention of him, and there is no mute** (*What counts*).
6. **Sign Out, another account and a lost sign-in** are handled as Email handles them (*Checking*).
7. **An answer from the Teams part's own box, a deleted message, and channels switched off or refused** each have a
   rule (*Checking*).

## Settled while planning (2026-12-11)

My calls, made while planning the build. Those that change a section are in it too.

1. **What a record holds.** For a chat: its name, its photo's person (a one-to-one), whether Teams hides it, and these
   facts, each the newest seen: the other people's last message, the last message that @mentions him, his last
   message, Teams' read time, how far the chat was read from Graph, and how far a Clear reaches; and the ids of the 50
   messages last seen deleted. A channel's record holds its mention, his last answer to it, and its Clear. Two records
   of one chat merge fact by fact, keeping the newer (for the same time, the one just read, so an edited message shows
   its new words once the chat is next read, or, for a one-to-one's last message, at the next poll if the chat list's
   preview carries the edit), and a message seen deleted is never a fact again. So no window can take a record back,
   and the rows are worked out from the facts each time.
2. **What a poll reads.** A group chat whose newest message is newer than the newest it was read at, or, with no
   record yet, whose newest message is within the look-back. A one-to-one the same way, only when its newest message
   isn't a person's. A chat Teams hides for him is never read for Needs you. A chat read for the Chats list's counts
   is judged too, since its messages are there.
3. **The look-back's start** (the first start, less 7 days) is kept in the folder, in `start.json`. A record per chat
   says how far it was read, so there is no other marker.
4. **What stops a poll's reads:** a 429 or 503, being offline, or Graph not answering in time. Any other failure (a
   403 or 404) skips only its own chat, whose record stays as it was; one read serves both lists, so that chat's
   unread count in Chats waits for the next poll too, where today the whole poll failed.
5. **A Clear** covers the newest message the record knows of in that chat or channel. (Since 2026-12-23, what he saw:
   *One alert*, below.)
6. **A channel row is checked** on each channel pass with three reads: the message that keeps it there (deleted,
   gone or refused: the row goes), the 20 newest replies in its thread, and the channel's 20 newest posts.
7. **Channel search hits that Teams and Channels had already looked at** before Needs you existed are fetched once
   more, for Needs you, so the first start's look-back sees them.
8. **The badge is the hidden view's only.** VS Code adds up the number badges of a container's views (seen in 1.148's
   workbench code), so the sidebar's view carries none.
9. **The folder's account.** A window that signs in writes it, and another account's records go. A window whose
   folder names no account (another window signed out) claims it at its next chat poll or channel pass, since it is
   still signed in. One whose folder names another account shows nothing in Needs you until it signs in again.
10. **"Checking…"** shows until the window's first chat poll ends, or until the folder holds a record.
11. **The switch's commands** are `chirp.countEveryMessage` and `chirp.countMentionsOnly`, in the Teams category: the
    … menu reads "Count Every New Message", the Command Palette "Teams: Count Every New Message". The palette offers
    only the one that changes something.
12. **The records stay until Sign Out.** There is no pruning.
13. **A write to the folder that fails** (a full disk, its rights changed) is logged, and the poll, Chats and Teams
    and Channels go on.
14. **Small things in the section.** The arrow keys go through Needs you's rows, then Chats'; the tab in front
    highlights its row in Chats only. With nothing counted, the section's line shows only which way the switch is
    set. A channel's row takes its name from the teams list, else the name it was last seen with, else "Channel".

## Settled while building (2026-12-11)

My calls, made while building. Each is in its section too.

1. **A window that is signed in shows Needs you for the account it is signed in as**, as soon as it learns who that
   is: also after a start that was offline with nothing saved from an earlier run, and after a sign-in settings change
   made while offline. A saved profile of another account gives way to the real one, whose folder then shows nothing
   (as Settled 9 says) (*Checking*).
2. **"Checking…" ends with the window's first chat poll that isn't stopped**, whether or not the folder is this
   account's. A window whose folder names another account shows no rows and "Nothing needs you." (Settled 10's
   wording, made exact) (*What it looks like*).
3. **A sign-in lost during a poll's reads stops the reads**, as a 429 does, and the window signs out once that poll
   ends, as it did before Needs you. It isn't logged once per chat (with Settled 4, *Checking*).
4. **What he does in the part writes to the folder only while the folder names the account shown:** marking a chat
   read by opening it, answering from the part's own box, and Clear (*Checking*).
5. **Channel rows aren't checked once channels are refused, also when the refusal comes during a channel pass:** each
   channel is checked only while channels are on. Without this, a 403 for want of permission would take a mention out
   of the shared folder for every window (*Checking*).
6. **The list of channel search hits Needs you has looked at is kept with the look-back's start.** When the folder is
   emptied elsewhere (another editor's Sign Out, or another account) and this window claims it again with a new start,
   the hits in the new look-back are fetched once more, as at the first start. This widens Settled 7 (*Checking*).
7. **The section's heading folds and opens with Enter and Space** as well as a click; Enter on Clear clears without
   opening the row; a folded section's rows are skipped by the arrow keys. This goes with Settled 14 (*What it looks
   like*).

Made in the review of the whole branch *(my calls)*. Those that change a section are in it too:

8. **A chat whose last message is deleted is read at each poll until a read works**, while its record still holds
   that message, and the read records it gone. The list alone doesn't mark it gone: a read that then failed (a 429,
   offline) would lose an older message that still counts until the chat moved again (*Checking*).
9. **A record keeps the keys this build doesn't know, in their order.** Editors on different versions share the
   folder, so a later build's facts outlive this build's writes, and a put that changes nothing still writes nothing.
10. **A folder that names no account holds only strays, and the window that claims it empties it first:** a put that
    landed just after Sign Out would show the old account's row to the next account. Sign Out removes account.json
    first, and the temp files a window killed mid-write left.
11. **The channel pass stops if a Sign Out came while it asked who is signed in**, as the chat poll does. It still
    claims a folder that names no account, as Settled 9 says (*Known limits*).
12. **Chats' reads go first, and its rows update when they end;** then come the reads only Needs you needs, and a 429
    in the first stops the second. So a poll's counts and red @ never wait on Needs you's reads. A 429 on one of those
    still backs the chat poll off, as a 429 on Chats' own reads does, so the next poll comes later (*Constraints*,
    *Known limits*).
13. **Marking a chat read records Teams' time of the newest message its tab shows**, or the clock's when it shows
    none: records only move forward, so a clock running ahead would hide a group chat's new messages in every window.
14. **Needs you never breaks Chats, the channel mentions, a send or the part's start:** what it throws is logged, and a
    send shows as sent before Needs you hears of it. This widens Settled 13. After Sign Out or a lost sign-in,
    "Checking…" shows again until the next sign-in's first chat poll that isn't stopped ends, and only while the
    folder holds no record (with 2 above, *What it looks like*).

## A TL;DR ahead (2026-12-17)

Built on works3 with [note 630](630-needs-you.ready-ahead.md), which says how and why. While the Agents part is on,
and its switch `agents.needsYouTldr.enabled` too (on at first):

- **A row's hover shows its TL;DR** once it is made: one or two lines, what waits on him first, a blank line, then the
  sender and the date and time of the message that keeps the row there. Until then, and from a newer message that puts
  the row there until its own is made, the hover is as above.
- **The records keep it,** as `tldr` beside the facts: the lines, how many messages were read, the newest read's time
  and when the lines were made. Of two, the one that reads further wins. It shows while it reads up to the message that
  put the row there (before 1.1.50, up to the conversation's newest: [note 610](610-needs-you.rules.md), *The plan's
  calls*). A new one is made when it doesn't reach the conversation's newest message: the later of the others' newest
  and the newest mention of him. A channel follows its mention, so a reply that doesn't mention him makes no new one.
- **One window makes each,** after a poll: it claims the conversation in `needs/claims/`, beside the records, which
  Sign Out empties with them, then reads a chat's newest 50 messages, or a channel's post and its newest 50 replies.
- **`~/.cache/agentic-works/needs-you.teams`** lists the rows in Needs you now, newest first: each one's name and ids,
  the message that keeps it there, and its TL;DR or "(no TL;DR yet)"; "Nothing needs you." when none do. It is written
  while this account's rows show and the copies (`teams.agentFiles`) and the switch are on, and goes at Sign Out, when
  either is turned off, and when Teams is switched off. A conversation's copy has its TL;DR in its header too. (From
  1.1.50 until 2026-12-31 the list ended with the rows in *Not for you*: [note 610](610-needs-you.rules.md), *What a
  list's reader sees*.)

## A reply that quotes him (2026-12-20)

*(Sean: "[a colleague] sent me a message yesterday, even mentioned me. why did n't the need you folder have that and
the chat was not blinking?", then "yes" to counting such a reply as an @mention.)*

- **What happened:** the message was Teams' Reply with quote of one of his messages, with no @mention in it. Teams
  keeps a quote as an `<attachment>` tag in the body and a `messageReference` attachment that names the quoted
  message's sender, and leaves `mentions` empty. The part counted only `mentions`, so with mentions only on, the
  default, the group chat had no row in Needs you, and its row in Chats didn't pulse.
- **A mention of him is now either** an entry in `mentions` with his user id, or a message from someone else that
  quotes one of his messages in that form. `model.js`'s `mentionsUser` decides it, and all that asks it follows:
  - the chat's row in Chats pulses with the red @, until he opens the chat;
  - rule 2: a group chat's mention, whichever way the switch is set, until he answers or clears it;
  - rule 4: a channel's mention, when the channel search finds the reply;
  - note 610's counts: such a reply counts under the group mention rule, and no longer as a first-name call.
- **My calls:**
  - His own reply quoting his own message isn't a mention of him.
  - A quote of someone else's message isn't one, whoever it is for.
  - In a one-to-one, a reply that quotes him now pulses the chat's row, as an @mention does. Needs you's rule there
    doesn't change: any message from the other person counts already.
- **Known limits:**
  - Teams' older form of a quote, a `<blockquote>` the part only hides when it shows the message, isn't read, so it
    doesn't count.
  - A channel reply that quotes him counts only when a channel search finds it (since 1.1.54 there are two, for his
    first name and `IsMentioned:true`).

## One alert (2026-12-23)

*(Sean: "many cases, for example, the ms teams sidebar, when you get an alert, it goes into need you folder and
becomes an alert on the chat. atm, when i clear it up in needs you folder, it does not clear up the alert on the teams
chat line, vice versa. suggest", then "yes" to the two rules below.)*

Built on works6g, from local main at `0d5de817`, merged locally into main in `93be2202` and included in 1.1.57. Jira's
and Confluence's half is in [note 621](621-needs-you.jira.md#one-alert-2026-12-23). In Email nothing changes: a row in
Needs you is its only alert.

**Why.** One message showed as two alerts, and neither knew of the other:

- **the row in Needs you,** from the records every window shares, until he answered or cleared it;
- **the conversation's own line** in Chats, or in Teams and Channels: bold with a number, by Teams' read time, and a
  red @ that pulses, by flags each editor keeps, until he opened it.

So a row he cleared left its chat bold until he opened that too, and a chat he opened left its row until he cleared it.
Clearing was most of what he did with one-to-ones: of 15 in his records and counts (December 7 to 18 and 20 to 23), he
cleared 12 and answered 2. Of 9 @mentions he answered 8.

**The rules** *(Sean)*:

1. **Clearing the row, or answering anywhere, ends the alert on the line too:** a chat's bold, number and pulsing @, and
   a channel's @.
2. **Reading it ends both, unless it asks him something.** Then the row stays until he answers or clears it. What asks
   him something is the verdict the small model already gives with the TL;DR ([note 610](610-needs-you.rules.md)), so
   this adds no run.

The second changes what he decided on 2026-12-11, that opening a chat never takes its row out, and keeps it for the
messages it was for.

**When he clears a row** *(my calls, but where marked)*:

- **The line goes quiet at once,** and within a second in his other windows and editors. A chat's line goes by Teams'
  read time or by how far he cleared, whichever is later. A newer message makes it bold again.
- **Clear covers what he saw:** the message the row was drawn for, and the plain messages after it that the chat's own
  line had by then, up to the last one it showed. The page sends the time of the row's message with the click. A
  message that came since and wasn't drawn yet stays, in a row of its own and on the line.
- **The chat is marked read in Teams too** *(Sean, told that whoever sent it may then see "Seen", as when he opens the
  chat here)*, so his phone goes quiet.
  - **Only over what he cleared.** Teams marks a whole chat, up to that moment. So the window he clicked in asks for a
    poll at once (with one out already, that one does), and at its end reads the chat's newest 50 messages once more,
    right before the mark. It marks the chat when those go back to the row he cleared and nobody else has written since.
    Otherwise it marks nothing, and the row and the line show what that read found.
  - **An @mention found only by that last read,** between the row's message and the last one the Clear covered, was
    never shown to him: a poll reads 20 messages, and it lay under more. It is a row now, with its @ and a bold line,
    and nothing is marked. The record keeps how far he had cleared by then (`missed`), so that doesn't cover it.
  - **An app's message or an event** after the row's message (a meeting that ended, someone added) has no row of its
    own. It counts as cleared when the line already showed it at the click, and in his other windows once the chat is
    marked.
  - **With Teams too busy or out of reach,** the chat goes last and is tried again at the next polls, three times in
    all, and never inside a wait Teams asked for. Any other refusal is logged and not tried again. The chat then stays
    unread in Teams, and quiet here up to what he cleared. So it does when the window closes first, and when the chat
    isn't in the list the poll reads (past the first 50, before *More chats…*).
  - **Rows cleared before this was built** make their lines quiet here too, and mark nothing in Teams.
- **Once Teams has it read, Teams' word stands alone again,** so a chat he marks unread in Teams is bold here.
- **The @ stays while any mention of him waits.** Each keeps a flag of its own, up to 50 in a conversation, with when it
  was sent. It ends once he has cleared, answered or read as far as that message, wherever he did, or when the message
  is deleted. One an older build flagged has no time, and takes the record's when the record's newest mention is that
  message; else it ends when he opens the conversation, as before.
- **In a channel an answer, or a look at its tab, ends only the @ of the mention Needs you has,** since he answers and
  reads threads one by one. Clear ends the @ of every mention found there by then. One that the search finds only after
  he had cleared a later one keeps its @ until he opens the channel or clears later still: he never saw it.
- **A channel mention that the search finds only after he wrote in another thread there** isn't answered by that: it
  is a row and has its @, in every window. The record keeps how far he had written by then (`missed`). Before, it had
  its @ alone and never came into Needs you. One older than the mention the record has still has its @ alone. The
  check that follows the search takes both away when he had answered it in its own thread by then, or had posted in
  the channel after it.

**When he reads it** *(my calls, but where marked)*:

- **Read means as far as the row's message,** by Teams' own read time: in its tab here, on his phone, or anywhere else.
- **The row goes once the verdict on that message is no, or unsure** *(Sean)*. The record keeps it (`done`), so it goes
  in every window and editor.
- **It stays while anything waits for him,** in that message or in an earlier one he has neither answered nor cleared
  since. That is a message the verdict says asks him something, one a question keeps up whatever the verdict
  ([note 610](610-needs-you.rules.md), *Which rows leave Needs you*), and an earlier @mention with a question mark in
  it. A run judges only the newest message, and its verdict takes the place of the one before, so the record keeps the
  time of the latest that asked (`asked`). *(Since [note 612](612-needs-you.in-your-own-words.md) it also keeps the
  messages that newer ones replaced, ten at most. When the newest is let go, by a rule of his own words or, since
  2026-12-31, as the model is sure it asks nothing, the row is again what it was for before, read or not. Until then an
  ask under an FYI could wait in *Not for you*
  ([note 610](610-needs-you.rules.md#no-folded-list-any-more-2026-12-31)).)*
- **An answer he gives on his phone** ends an ask in a one-to-one also when they have written again before the next
  poll: while an ask waits there, a new last message has the chat read once. The list alone has only that last
  message.
- **It stays until it is judged** *(Sean)*. One he read before its verdict came goes when that comes.
- **Only while rows are judged.** With *What asks nothing leaves Needs you*, the TL;DRs or the Agents part off, reading
  takes out only a group chat's new messages, as before. A row that left by being read stays out when one of those is
  switched off later.
- **A newer message that counts brings the row back,** and is judged afresh.
- **Its TL;DR stays in Ask and in the chat's copy,** since he has just opened the chat. A cleared row's goes, as before.
- **A channel has no read time in Teams.** Its mention counts as read when the channel's tab is the one he is in
  (since 2026-12-24; before, on screen) and shows it: a post, or one of the last two replies, which a post's card shows
  unasked. For a reply farther up its thread the row waits for his answer or Clear.
- **The counts** have `teams.<rule>.read.up` and `teams.<rule>.read.fold` for a row that left this way
  ([note 610](610-needs-you.rules.md#built)). Which of the two goes by its verdict, not by whether this window had it
  in Needs you, so two windows that heard the verdict at different times count it alike. A group chat's new messages,
  which always left once read, aren't counted.

**A line with no row** is as it was: with mentions only on, a group chat's new messages are bold in Chats alone, until
he reads them.

A one-to-one cleared, then a newer message in it read:

```
 Graph                    Teams part (window A)        needs/ folder                 Teams part (window B)
   |                             |                            |                             |
   |   (Ben's chat has a row in Needs you, and is bold in Chats, in both windows)           |
   |                             | Sean clears the row        |                             |
   |                             |-- write: cleared --------->|-- watch: changed ---------->| row gone, line quiet
   |                             | row gone, line quiet       |                             |
   |<-- GET /me/chats, now ------|                            |                             |
   |-- Ben's chat: unread ------>|                            |                             |
   |<-- GET its newest 50 -------|                            |                             |
   |-- nothing newer ----------->|                            |                             |
   |<-- mark read for Sean ------|                            |                             |
   | [Ben has written since: nothing is marked; the row is back and the line bold, in both] |
   | [429, or offline: tried again at the next polls, three times in all; the line stays quiet]
   |                             |                            |                             |
   |<-- GET /me/chats -----------|                            |                             |
   |-- Ben's chat: a newer message ->|                        |                             |
   |                             |-- write: spoke last, newer>|-- watch: changed ---------->| row, line bold
   |                             | row, line bold             |                             |
   |   (Sean opens the chat in window A)                      |                             |
   |<-- mark read for Sean ------|-- write: read ------------>|-- watch: changed ---------->| line quiet
   |                             | line quiet                 |                             |
   | [the verdict is no or unsure: done is written, and the row goes in both]               |
   | [yes, or a question: the row stays until he answers or clears it]                      |
   | [not judged yet: the row stays until its verdict comes]  |                             |
```

**Where it is:** the rules are in `needsYou.js`: `clearedAt` (what a Clear covers), `clearedAll` (whether that is all
there is), `answeredTo` and `clearedTo` (what his own message answers and his Clear covers), `missedUnder` (an
@mention a Clear covered unseen), `readTo`, `mentionOver` and `lateBy` (the line), `askAt` and `doneAt` (reading),
`waiting` (what keeps a row, read or not) and `isOut` (note 610).
`needsCheck.js` writes `done` (`settle`) and hands each line its record (`record`). `mentions.js` keeps the flags.
`extension.js` gives each chat's line its read time (`readOf`) and marks the cleared chats read (`markReadSoon`,
`markCleared`), in the poll that `poller.js`'s `soon` asks for. `conversation.js` says what a channel's tab shows
(`showsMessage`).

**The tests:** a Teams test file may now take 120 seconds, not 60, since the limit is on a whole file too and the
host's takes about a minute.

**Known limits:**

- **An ask with no question mark** leaves once he has read it, when the model takes it for one that asks nothing, or
  can't tell. So does one in an earlier message, when the newest came before that one was judged.
- **A message that lands between the last look and its mark,** a fraction of a second, is marked read in Teams with the
  rest. Its line isn't bold, and its row, if it has one, goes as a read one's does.
- **When the newest message is deleted after it was judged,** the older one its row falls back to has no verdict any
  more. That row waits for his answer or Clear, though he has read it. One that had been let go by then stays out.
- **A chat he clears here and marks unread in Teams before the next poll** stays quiet here.
- **In a one-to-one, a plain message after a question he cleared but didn't answer** keeps its row once read: the
  verdict's question mark is looked for in all since his last answer, as before.
- **With two windows,** an older mention in a channel that he cleared in the first can show its @ in the second, when
  that one's search finds it only afterwards. It ends as he opens the channel there.
- **With an older build in another window,** an ask that build judged is lost when it replaces the verdict itself. A
  channel mention that build finds first, after he wrote in another thread there, has no row here either.
- **More than 50 messages above an @mention he hasn't seen:** a Clear that covers the last of them quiets that mention
  here. The chat stays unread in Teams.
- **An older @mention under the row's** goes with the row he clears: the row shows only the newest.
- **An ask that waits keeps its row though nothing waits any more** when a later mention that wasn't let go has the row,
  one the model is unsure of, say, and the ask's sender deletes it, or he answers it in its own thread of a channel:
  until he clears that row. Once the later one is let go, the ask has the row itself, and both end it, in a chat its
  deletion at the next message. The other way round, an ask in a channel found late under a later mention goes as he
  reads that one, when he had written in another thread since.
- **A channel's @ can stay after he has answered every mention there in Teams,** until he opens the channel here, as
  before: only the answer to the mention Needs you has is looked for.
- **Two polls side by side** (Refresh beside the poller's own) can show a line bold without its number and @ for a
  moment.

## One-to-ones, and what counts as read (2026-12-24)

*(Sean: "[someone] sent me 2 links. however, no alert or needs you told me that. if it's 1 to 1 chat, don't we want to
treat alert or needs you differently?", then "yes" to the three changes below.)*

Built on the branch `one-to-one`, from local main at `7c5ac2f60`, merged locally into main in `2f5e46e6` and included
in 1.1.58.

**Why.** Both links raised no alert, for three reasons that came together:

- the small model judged each "an FYI", since neither asked anything, so the row went to *Not for you*, out of the
  badge;
- the chat was open on screen, so it was marked read within the minute, and a read row that asks nothing leaves. That
  its tab was beside the one he worked in is my inference: the records don't say;
- the model is handed only what others wrote after his last message, so it never saw that he had asked for them.

That day 14 one-to-one messages had come in, 7 had gone to *Not for you*, and 6 of those had left it as read.

**The rules** *(Sean)*:

1. **A one-to-one stays in Needs you, with the badge, until he has read it.** Only a plain thanks or ok still goes at
   once ([note 610](610-needs-you.rules.md), *Which rows leave Needs you*). *(Since, also what a rule of his own words
   says doesn't matter: [note 612](612-needs-you.in-your-own-words.md).)*
2. **A chat on screen isn't read until he goes to it,** by a click in it or on its tab; group chats too. Until then it
   is bold, its row stays, and whoever wrote doesn't see "Seen".
3. **The model also sees his own last message.** Something he asked for that has come can then count as waiting on
   him, and its row stays after he has read it, until he answers or clears it.

Reading still ends the alert of a message that asks nothing (*One alert*, above).

**How** *(my calls)*:

- **"Goes to it" is VS Code's active tab:** a click anywhere in the chat makes its tab the active one. The chat he is in
  is read as messages come, as before, also with the focus in the side bar or a terminal. The window must have the
  focus. *(Since 2026-12-30, or the chat's page the keyboard:
  [A visit clears the number](#a-visit-clears-the-number-and-so-does-a-click-on-it-2026-12-30).)*
- **One he opened and left while it loaded** is read as it loads, since he opened it.
- **A chat or channel VS Code brings back on screen beside another tab,** after a reload, keeps its @ and its row too.
- **A channel's tab follows the same rule:** its mention is read when he goes to the tab, not when it is on screen.
- **A thanks isn't plain** while another message of theirs since his last is unread, or with a link, a picture or a file
  in it. It is worked out when the verdict comes and kept with it (`more`). An earlier message already judged a plain
  thanks doesn't count, so "great" then "thanks!" goes.
- **The counts:** a one-to-one's no that doesn't go at once counts as `up`, and as `read.up` once read.
- **His last message** goes to the run apart from theirs (`last`), its secrets hidden, its first 1,000 characters. It
  isn't counted in "2 messages read", nor in the 8,000 characters. In a channel it is his last in that thread. An
  older Agents part ignores it.

```
 Graph                    Teams part                       Agents part (the run)
   |  (Ben's chat is on screen, beside the tab Sean works in)   |
   |-- Ben: a link ------------->|                              |
   |                             | row in Needs you, line bold, badge 1
   |<-- GET its newest 50 -------|                              |
   |-- messages ---------------->|-- Ben's, and Sean's last --->|
   |                             |<-- TL;DR, and a verdict -----|
   |                             | no, an FYI: the row stays up |
   |                             | [no, a thanks, and nothing else unread or waiting: it goes]
   |                             | [no answer: the row stays up, not judged]
   |   (Sean clicks in the chat) |                              |
   |<-- mark read for Sean ------| line quiet                   |
   |                             | no, or unsure: the row goes  |
   |                             | [yes: it stays until he answers or clears it]
```

**Where it is:** `needsYou.js`: `mayFold` and `rowPlace` (what goes), `marksOf` (what a verdict is kept with; before
note 612, `moreThanThanks`), `lastOfHis`. `conversation.js`: `maybeMarkRead` and `tellOpened`. In the Agents part,
`itemLines.js`'s `prompt`.

**Known limits:**

- **More rows in Needs you,** and one click on a chat he only watches from the side *(both told to Sean)*.
- **With an older build in another window,** a verdict that window kept has no `more`, and that window still marks a
  chat read while it is on screen.
- **Rows judged before the update** follow the new rule at once: one-to-ones in *Not for you* that he hasn't read come
  back up, but for a thanks.
- **An accepted offer** ("I can review it", then "ok great, thank you!") went either way when tried: a yes keeps the row
  until he answers or clears it.

## A visit clears the number, and so does a click on it (2026-12-30)

*(Sean: "the 1 alert, i moved int moved out of the chat many times, but it does not get cleared up, check why, then,
when the user clicks on the button, instead of showing the chat in the main window, can we just clear up the number?",
with a picture of a group chat's line that still had its number.)*

Built on the branch `stuck-number`, from local main at `ee7d65e55`, merged locally into main in `00d4e1e3` and
included in 1.1.63. What it does when Teams refuses a mark: on the branch `mark-again`, on 2026-12-31, merged
locally into main in `a9733d5d` and included in 1.1.63.

**Why.** A visit counted only while VS Code said that its window had the focus (`vscode.window.state.focused`), and VS
Code can be wrong about that for a long time. When the window gets the keyboard back, VS Code looks once whether its
page has it. If the page doesn't yet, "no focus" stays until the window loses the keyboard and gets it again, whatever
he types and clicks there meanwhile. That day it stayed for 27 minutes, and none of his visits in them counted.

Tried with VS Code 1.148.0 on Linux, a window of its own that lost the keyboard and got it back 320 times: after 36 of
the returns VS Code said "no focus". Asked again four seconds later, it still did, 15 times of 15. It is wrong the other
way round too: 20 times of 320 the window still had the focus, by its word, after losing it (8 of 8 four seconds later).

Two more ways a number could stay after a visit, found on the way:

- **Something its tab doesn't show came last:** a call that ended, someone added, a message deleted again at once. The
  number counts these, but the open tab heard of nothing new.
- **He opened the chat before the list knew of its newest message.** The tab took the chat for read.

**A visit** *(my calls)*:

- **The chat's own page says when it has the keyboard,** and that counts as much as VS Code's word. A click in the chat,
  on its tab or on its line gives the page the keyboard, and so does coming back to the window with the chat in front.
  As before, its tab must be the active one and on screen.
- **A chat he opens while VS Code says "no focus" is read as it loads:** his click there shows that VS Code is wrong.
  The page couldn't say so itself: a tab that takes the last chat's place didn't get the keyboard. *(Since the same day
  it does: [note 150](150-window.in-front-and-keyboard.md).)* If the first try to load it fails, he may have left by the
  time it loads, so it is read as he goes to it. So is a chat that VS Code brings back after a reload.
- **That a tab becomes the active one isn't enough by itself.** That happens too when the tab over it closes while he is
  away, and whoever wrote would see "Seen".
- **It reads events and deleted messages too,** and also a chat he marked unread in Teams. Something that the list has
  and the tab hasn't got yet starts no mark: the tab's next look brings it, within 5 seconds (20 while VS Code says "no
  focus"), and it is read then if he is still there.
- **A channel's mention goes by the same rule.**
- **When Teams refuses the mark, the visit counts as a click on the number** *(offered to Sean, "yes", 2026-12-31; that
  it counts so is my call)*. The chat is open all the same, and the number and the @ go at once. The mark goes with the
  list's next polls, as that click's does, as far as he had seen, also once he has left the chat.
  - **Inside a wait Teams asked for, nothing more is asked,** neither when he comes back to the chat nor for what comes
    while he is in it. The mark that waits goes as far as he has seen by its end.
  - **The list can be behind the tab,** which looks every 5 seconds, and the list every 30. The mark waits for the list
    then, three polls at most: a later one could undo it when he marks the chat unread in Teams.
  - **If somebody has written since, or Teams refuses each time,** the chat is unread again, and his next visit marks
    it.
  - **Before, the whole opening counted as failed:** "Couldn't load this conversation. Retrying." stood over the
    messages it had loaded, nothing was tried again, and the chat stayed unread until his next visit. So did a chat he
    was in as a message came.

**The number** *(Sean: a click clears it and opens nothing; the rest is mine)*:

- **It is a button, "Mark as read",** with a ring while the mouse is on it. Enter and Space press it too, as they do
  every button in the side bar now: Enter on *Enable channels* opened the selected line instead. A click a little
  beside the number, out to the line's right edge, counts as on it. The rest of the line opens the chat, as before. A
  double click's second click does nothing: the number has gone by then, so it would open the chat.
- **A click means that he has read the chat, not Clear** (rule 2 of [One alert](#one-alert-2026-12-23)). The number and
  the @ go at once, and the chat is marked read in Teams, so whoever wrote may then see "Seen". Its row in Needs you
  goes as that of any chat he has read: unless it asks him something.
- **It covers what the number counted.** Right before the mark, the chat's newest messages are read once more. When
  someone has written since, nothing is marked, and the number counts that message too.
- **With Teams too busy or out of reach,** it is tried again at the next polls, three times in all, as for Clear. Then,
  or refused otherwise, the number comes back. So it does now after a Clear too, if the chat's line is bold again: it
  had stayed without its number.
- **"20+" on a busy chat** *(offered to Sean, "do as you suggest", 2026-12-30; branch `window-in-front`)*. The list's
  look at a chat brings its 20 newest messages. With 20 or more unread, its line was bold with no number, so there was
  nothing to click. It has "20+" now, to click like any other ("17+" where 3 of the 20 are his own). A longer look,
  right before a mark, may count 34: that is "20+" too, so that one look after the other says the same. A chat he has
  never opened had no number either; it has one now.

```
 VS Code (its window)      Chat's page                Teams part                   Graph
   |-- "no focus", wrongly ----|------------------------->|                          |
   |   (Sean clicks in the chat)                          |                          |
   |-- the keyboard ---------->|-- I have it ------------>|                          |
   |                           |                          |-- mark read for Sean --->|
   |                           |                          | number gone              |
   |                           |                          | [refused: gone all the same; the mark waits, as below]
   |   (he goes back to the tab beside it)                |                          |
   |                           |-- I lost it ------------>|                          |
   |                           |                          | what comes now stays unread

 Side bar                                             Teams part                   Graph
   |-- the number clicked: up to 11:02 ------------------>|                          |
   |<-- number and @ gone --------------------------------|-- GET /me/chats, now --->|
   |                                                      |-- GET its newest 50 ---->|
   |                                                      |-- mark read for Sean --->|
   |                                                      | [someone wrote at 11:03: nothing is marked; the number is
   |                                                      |  back, one higher]
   |                                                      | [429, or offline: at the next polls, three times in all;
   |                                                      |  then the number is back]
```

**Where it is:** `conversation.js`: `maybeMarkRead` and `unreadIn`, with the tab's `typing` (its page has the
keyboard), `opening` (he has just opened it while VS Code said "no focus") and `upTo` (how far it has read). The page's
word comes from the last lines of `media/conversation.js`. The number: `countButton` in `media/sidebar.js`; in
`extension.js` `markReadSoon` and `markCleared`, which Clear uses too, `doneIn` (how far either goes) and `chatRead`,
which a visit ends in too. A visit's refused mark comes in by `visitRefused`, and `markWaits` keeps his visits inside
the wait from asking again.

Tried in a VS Code of its own with made-up chats and real clicks, while VS Code said "no focus" wrongly: before the
change none of his three ways to the chat cleared its number, and now each does, in under a second. So does opening a
chat that has no tab yet, by the mouse or by Enter. Marks refused by a stand-in for Teams were tried there too: one
visit looks several times whether there is anything to mark, so before `markWaits` a chat asked again 8 ms after Teams
had said to wait.

**Known limits:**

- **When VS Code still says "focus" after he has gone to another program,** a message that comes into the chat he left
  in front is marked read, as before. The page can't tell that from him typing elsewhere in the window, where the chat
  in front is meant to be read.
- **When VS Code says "no focus" wrongly and he is in a file or a terminal** beside the chat, what comes into the chat
  stays unread until he goes to it ([note 150](150-window.in-front-and-keyboard.md#known-limits)).
- **Teams marks a chat read as a whole, up to that moment,** as before. What came since the tab's last look, up to 5
  seconds ago (20 while VS Code says "no focus"), is read with the rest, and shows in the tab at its next look.
- **A visit's or a click's mark that still waits is gone after a reload of the window.** The chat is unread again then,
  as Teams has it.

## Later

- **Agent-based rules**, as in note 320: an agent reads what the rules let through, keeps what really asks him
  something, and tells an answer from an unrelated post, and a name typed in the text from chatter. *(In part since
  1.1.50: a small model takes out the rows it is sure ask nothing of him
  ([note 610](610-needs-you.rules.md)). Any post of his is still an answer, and with mentions only on, a name typed in
  the text still doesn't count.)*
