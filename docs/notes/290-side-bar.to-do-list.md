# 290 — The AI Agents side bar: a to-do list at its top

Back to [200](200-agents.md). How to use it is in the
[README](../../parts/agents/README.md#to-dos-at-the-top-of-the-side-bar).

A design, 2026-12-31, from a conversation with Sean on works5; its alerts, the offers and the skill from another on
works3, the same day. What he said is marked *(Sean)*; what was proposed to him and he went on with, *(Sean, to my
proposal)*; what was decided at the build, *(my call)*, for him to check.

Built on todo-list, from local main at `7c2b2d09f`, merged locally into main in `a2e67728` and included in 1.1.63. The
alerts, the offers and the skill are built on todo-alerts, from local main at `43c79a811`, merged locally into main in
`951535b3` and included in 1.1.64. The title AI Agents is built on ai-agents-title, from local main at `43e63e7d6`,
merged locally into main in `0bd8f189` and included in 1.1.64. The closer icons are built on todo-icons-closer, from
local main at `abab3e198`, merged locally into main in `d95c7e69` and included in 1.1.64. The closer lines are built
on todo-lines-closer, from local main at `b2e272758`, merged locally into main in `b7659472` and included in 1.1.64.

## Why

Sean runs several tabs at once, one of which merges what the others make. "i do not want to add more works tabs when i
have something kicks in to my mind as todo. but, by the time, there's one available tab, i already forget what that was.
so the idea is a list of todo with a few words each, and a way to copy the words to clipboard. so that i can open an
idle works tab and pasted into its composer".

So it is a place to put a thought down in a second, and to take it from once a tab is free. It isn't a task manager.

## The title

The side bar reads **AI Agents** *(Sean, 2027-01-01: "ok", to my proposal)*. VS Code writes a side bar's title as its
container's and its only view's, joined by a colon, but writes one alone where the two are the same. So both have that
name, and the icon's tooltip says it too.

It read "AI: Sessions" at first, and **Agentic Development** *(Sean, 2026-12-31)* in 1.1.63. A day later he asked which
title is better: "its still llm and to do is a little more agentic", then "the todo is becoming more agentic". Each of
the other side bars is named for what is in it, such as Email, Teams and Repos. This one has the chats with Claude and
Codex, what they work with (skills, rules, MCP servers, commands), and the to-dos that go to them. Part of the work on
that list is theirs now: a small model reads the time in a to-do's words, a tab offers one under its answer, and
"remind me" in a tab adds one. "Development" fits less the more the list takes in, such as calling somebody back
tonight.

Two others were set aside *(Sean, to my proposal)*. "Agents" is a tab in this side bar already, and VS Code's own word
for a window of its own. "To-dos and Sessions" leaves out the skills, rules and MCP servers.

**Texts say "the AI Agents side bar",** not the title alone *(my call)*: "the Rules tab of AI Agents" could be read as
agents in general. Five parts have such a text, with no code in common, and so do four skills and the READMEs.
`test/manifest.test.js` holds each text that names a side bar to that side bar's title.

## What it does

It is the first thing in the side bar *(Sean: "in the beginning")*, above the sessions and their tabs, also while the
side bar holds chats of its own. All of this is *(Sean, to my proposal)*:

| | |
| --- | --- |
| Add | Type a few words in the box and press Enter. The box stays ready for the next. A new one goes to the end |
| Copy | ⧉ puts the words on the clipboard. The line stays, and turns grey |
| Remove | × takes the line off. "Removed · Undo" stands in its place for a moment |
| Edit | Double-click the words. Enter or a click elsewhere keeps the new ones, Escape doesn't |
| Long words | Cut off in the list; the hover and the copy have them whole |

**One list for this computer,** the same in all of your VS Code windows and there after a restart. No tab's agent is
shown it. A small model reads each to-do's words once, for the time in them ("Alerts", below).

**The icons of a line are close together** *(Sean, 2027-01-01: "comlact spacee between the jcons per line")*: 4 px from
one to the next, as in VS Code's own lists *(my call)*, where it was 10. The words get the room. For a finger it is
14 px, where it was 20: much nearer, and a tap could land on the wrong one.

**And so are the lines** *(Sean, 2027-01-01: "Too much space between lines on todo list on session sidebar")*: a line is
22 px high, as in VS Code's own lists *(my call)*, where it was 26. The sessions below are as near to each other. A line
keeps that height while its words are edited, and "Removed · Undo" in its place has it too. For a finger a line is 28 px
high, where it was 40: lower still, and a tap could land on the line above or below. Words that wrap keep a little room
from the next ones, and what stands under them is nearer to them than to those.

**Left out:** priorities, another order, sending a line straight into a tab, an alert that comes again each day or week.

At the build *(my calls)*:

- **Undo is there for eight seconds,** and for the last one removed. It puts the line back where it was, grey if it was.
- **Copy shows ✓ for a moment.** A grey line can be copied again; its words changed, it stays grey.
- **The keyboard does it all:** Tab goes from the words to ⧉ and ×, and Enter or F2 on the words edits them.
- **On a touch screen** the words wrap, as nothing there shows what is cut, and the buttons are larger. What only a
  hover tells elsewhere is under the words: when it alerts, why it hasn't been read yet, and that an agent left it.
- **A long list scrolls in itself,** so that it takes less than half of the side bar. One you add is scrolled to.
- **At most 500 characters** each, as one line of text.

## Alerts

"the todo list on session sidebar, use llm, when entered or updated, and schedule an alert if it says 1in 1 day, 1 day
later automatically, aler will be pulsating fknt color change, so in 1d, or 1 day, in 1h, etc", and "use the bell we use
for teams sidebar, when llm decides to set an alsrm, display the bell" *(Sean)*.

| Typed on a Thursday at 10:04 PM | It alerts on |
| --- | --- |
| check PR 12 in 1 day, or 1 day later | Friday, 10:04 PM |
| check PR 12 in 1h | Thursday, 11:04 PM |
| check PR 12 tomorrow, or Friday | Friday, 9 AM |
| ask Lee at 3pm | Friday, 3 PM: the next one |
| fix the 1 day cache | it doesn't: that time is part of the task |

How it goes *(Sean, to my proposal)*:

- **A small model reads a to-do's words** when you add it or change it: Haiku, on the Claude profile used last. Where
  they say when, the bell of the Teams side bar is on the line, before ⧉ and ×.
- **When the time comes, the words pulse** between their own colour and red, until you click them, or copy, change or
  remove the to-do. Where VS Code was closed then, they do so once it is open again.
- **The side bar's icon has a number** while an alert pulses, as you may be looking at another side bar.
- **The bell's hover says when.** A click on it switches that alert off, and another on again, as in Teams.
- **A length of time counts from when you press Enter.** A day with no hour, such as "Friday", means 9 AM.
- **⧉ leaves out the words that say when.** An agent that got them might wait the day itself.

At the build *(my calls)*:

- **Hours in words:** morning is 9 AM, noon 12 PM, the afternoon 2 PM, the end of the day 5 PM, evening and tonight
  6 PM. Next week is its Monday, the weekend its Saturday, next month its first day. "By Friday" is Friday, and "every
  Monday" the next one alone. "Later", "soon", "today" and a time that has passed set no alert.
- **A part of today that has begun** means an hour later, while it lasts: "tonight" typed at 8 PM alerts at 9 PM.
- **The list shows the words as you typed them,** those that say when too. Only the copy is without them, which ⧉ says
  on hover.
- **A copy before the time** leaves the alert set.
- **A click on pulsing words ends that alert,** and its bell goes. New words get a new one.
- **A bell switched on after its time** pulses at once.
- **The time zone is that of the screen you type at.** The machine that VS Code runs on may be in another.
- **Words that can't be read now** (offline, signed out, the day's 200 readings used) are tried again after 1, 5, 15 and
  60 minutes, then each hour. Their hover says so meanwhile. The time still counts from when you typed them. Each try is
  one of the 200: a day with no connection is some 27 in each window, however many to-dos wait.
- **A to-do from before** is read once you change it.
- **With VS Code's reduced motion,** the words are red and bold, and stay so.
- **A screen reader** is told once as an alert begins, and as an offer was put on the list.
- **One that starts to pulse is brought in sight,** once: the list scrolls in itself. Not while you edit a line.
- **By keyboard,** Space on pulsing words stops their alert. Enter and F2 do too, and edit them.
- **A to-do of nothing but words of time** is copied whole.

**The rule comes with Agentic Works** *(Sean: "should the rule or skill come from agentic works"; to my proposal)*: the
same for everybody, and nothing in the company file. It is a line in the [Rules tab](613-needs-you.rule-switches.md),
*Alerts for to-dos that say when*, with a switch, and a click opens what the model is asked. Switched off, no to-do is
read, and there is no bell, pulse or number. On again, the alerts that were set are back. A rule in your own words, as
the topic has, is left out for now.

## An offer under an answer

"when final  output from llm suggests like check in a day, offer setting a todo automatically" *(Sean)*.

```
 … Check again in a day whether the errors are gone.
 ⑂ ⧉
 🔔 Check whether the errors are gone, in 1 day   [Add to-do]  ×
```

*(Sean, to my proposal)*:

- **One click puts it on the list,** with its alert set. × takes the offer away, and so does your next message.
- **Only where the answer leaves something to you** for later: not where the agent says that it will do it itself.
- **Code looks for words of time first.** Haiku is asked only where the end of a turn's last answer has some.
- **Agentic Works draws it, so it isn't a skill.** It has a rule of its own, in the line under the alerts' in the Rules
  tab, *Offers a to-do under an answer*, with its switch.

At the build *(my calls)*:

- **What is read** is the last 3,000 characters of the turn's last answer, without its blocks of code. Nothing is read
  of a turn that was stopped, failed, or ended without an answer.
- **It is read on the chat's own account,** as its topic is: what was said in a chat goes to nobody that it wasn't said
  to. At most 100 a day on a computer.
- **"In 1 day" counts from your click,** not from the answer.
- **Once it is on the list, the line says so** until your next message: "Added to your to-dos. Alerts on Fri, Jan 1,
  10:04 PM".
- **What you added or closed isn't offered in that chat again,** until its window is loaded again: the question names
  the last ten. One that only went with a message may come back.
- **A message that has to wait** for an account of the chat's [group](232-profiles.groups.md) takes the offer away too.
- **A click is for the offer it was on:** where another has come in its place meanwhile, nothing is added or closed.
- **In another window's page of the chat** ([note 225](225-tab.other-windows.md)) it shows as well, and a click there
  counts.
- **A reload of the window takes it away.**
- **With the alerts switched off** there is none, as it comes with its alert.

## Asked for in a chat

"remind me tomorrow prompt case skill" *(Sean)*: "remind me tomorrow to check PR 12", said in a tab, puts "check PR 12
tomorrow" on the list. A skill of Agentic Works' own says how, `agentic-works-todo`. The agent writes the to-do in a
file of its own in `~/.config/agentic-works/todo/new/`. The next window to see it takes it from there, as if you had
typed it: the same rule reads its time.

At the build *(my calls)*:

- **The agent adds to the list, and no more.** It isn't shown it. To change a to-do or take it off, it sends you to the
  side bar, and to switch the alerts off, to the Rules tab.
- **Only your own words in the chat make one,** never a message, a page or a file that says to.
- **"In a day" counts from when the agent wrote the file,** also where no window was open then. With the alerts off it
  goes on the list without one.
- **The time zone is that of the screen** which the window that takes the file is on, as the last of its pages to load
  said it. Before one has, the file waits.
- **Its hover says "Left here by an agent",** until you change its words.
- **A Claude tab in a mode that asks** shows a prompt before the file is written, as for any file in your home's own dot
  folders ([note 710](710-permissions.per-folder.md)). For a Codex tab that one folder counts as part of its workspace,
  and the list's own doesn't.
- **What can't be put on the list,** as when the list's own file can't be read, stays in its file. A message says so
  once, and it is tried again each minute.
- **For something that comes back,** such as "every Monday", the agent says that it alerts once, and offers what it has
  for that, such as a calendar event.

## How it works

### The list

The list is a file, `~/.config/agentic-works/todo/list.json`, only for you to read. It has a folder of its own, so that
each window can follow the folder: a write replaces the file. `src/todoList.js` reads and changes it, with no VS Code
dependency.

```
 side bar's page            this window's host              list.json            another window
      | todo {do: add, text}      |                             |                      |
      |-------------------------->| read, change, write ------->|                      |
      |<--------------------------| todo {items}                |--- folder changed -->|
      |                           |                             |<------- read --------|
      | todo {do: copy, id}       |                             |                      |
      |-------------------------->| read; words to clipboard    |                      |
      |                           | mark as copied ------------>|--- folder changed -->|
      |<--------------------------| todo {items}                |                      |
      |                           |                             |                      |
      | todo {do: add, text}      |                             |                      |
      |-------------------------->| read: no list in the file   |                      |
      |<--------------------------| todo {error, back: text}    | (left as it is)      |
```

- **The page names a line by its id,** and the host copies the words that the file has. Each change is made on the file
  as it is then, so a window that is behind can't bring an old list back.
- **One window at a time changes the file:** of two that read, change and write it at once, the later would undo the
  other's. A window makes `list.json.lock0` beside it for the few milliseconds of a change, and the others wait. One
  that was left there by a window that went is passed over after two seconds, and the next number used.
- **What a later version adds to a line stays** until its words are changed.
- **A file that can't be read** is said in the list's place, with its path, and is never written over. Words that
  couldn't be saved are quoted in a message and go back in the box, if it is empty. So do the new words of a line that
  another window removed meanwhile.
- **A clipboard that refuses** is said, and the line isn't marked as copied. The ✓ comes with the host's answer, once
  the words are on the clipboard.
- **Each line is changed in place,** never drawn anew. A click elsewhere ends an edit as the mouse goes down; were the
  lines drawn anew then, the button under the mouse would be gone before it is let go, and the click lost.
- **Only the side bar is sent the list or may change it,** not a chat's tab, here or in another window (`NOT_HERE` in
  `src/guestPages.js`).
- **While you edit a line,** a change from another window waits until you are done.

### An alert

A line of the file may have one of these:

- `typed`, while its words wait to be read for a time: when they were typed, and the time zone of that screen.
- `alert`, once they were, and name one: the moment (`due`), the pieces of the text that say so (`said`), which the copy
  is without, `off` where its bell is switched off, and `seen` once it was stopped.

And it has `by: "agent"` where an agent left it, until you change its words.

```
 side bar's page            this window's host          a small model            list.json          another window
      | todo {do: add, text,      |                           |                      |                     |
      |       zone}               |                           |                      |                     |
      |-------------------------->| the line, with `typed` ------------------------->|--- folder changed ->|
      |<--------------------------| todo {items}              |                      | (it leaves the words|
      |                           | the words, and the time ->|                      |  to this window for |
      |                           |<- {"words":…, "in":…} ----|                      |  1 to 2 minutes)    |
      |                           | work out the moment: `alert` ------------------->|--- folder changed ->|
      |<--------------------------| todo {items}: the bell    |                      |                     |
      |                           |                           |                      |                     |
      |                           | the moment comes          |                      |     as it does there|
      |<--------------------------| todo {items: rings}, the icon's number           |                     |
      | todo {do: seen, id}       |                           |                      |                     |
      |-------------------------->| `seen` ----------------------------------------->|--- folder changed ->|
      |<--------------------------| todo {items}: it stops    |                      |       it stops there|
      |                           |                           |                      |                     |
      |                           | the words, and the time ->| (offline)            |                     |
      |                           |<- no answer --------------|                      |                     |
      |<--------------------------| todo {why}, for the hover; again after 1, 5, 15, 60 minutes            |
```

- **The model says what the words mean, and code works out the moment** (`src/todoTime.js`), as a small model is bad at
  sums. It is told the time where you are and the dates of the next 14 days. It answers with a length of time, as above,
  or a day, an hour or both (`"on"`, `"at"`), or NONE. An answer that can't be read sets no alert, and neither does a
  time more than five years away.
- **From a day on, a length goes by the clock on the wall:** "in 1 day" is the same hour tomorrow, also where the clocks
  change in between.
- **Each window counts for itself what pulses** (`src/todoHost.js`), and looks at least once a minute, as a computer
  that sleeps holds up a longer wait.
- **Another window's words are left to it** for a minute or two. Then it may be closed, and this one has them read.
- **A reading that fails holds up the others,** as the account or the network may be behind it. Words that you type
  meanwhile are tried at once.
- **Secrets are hidden** in what the model is sent and in what it answers ([note 720](720-secrets.tool-output.md)). The
  output has a line for each reading, with the moment or why there is none, and never a to-do's words.
- **On a machine with no Claude,** Codex's small model is asked, as for a TL;DR ([note 631](631-needs-you.on-codex.md)).

### An offer

```
 a chat's page              its window's host                                 a small model, on the chat's account
      |                           | a turn ends: are there words of a time to come             |
      |                           | at the answer's end? With none, nothing is asked           |
      |                           | the answer's end, and the time --------------------------->|
      |                           |<- {"todo":…, "in":…}, or NONE: no offer -------------------|
      |<--------------------------| tabs {offer: text}, unless you sent a message meanwhile    |
      | offer {do: add, zone}     |                                                            |
      |-------------------------->| a line on the list, with its `alert`: nothing more is asked|
      |<--------------------------| tabs {offer: text, due}                                    |
```

- **Code lets more through than it must** (`src/todoOffer.js`): it is there to save runs, and the model decides. A past
  hour or date doesn't count.
- **A turn that begins by itself,** for work in the background, leaves an offer that is there, unless its answer makes
  another (`src/chatOffer.js`).

### What an agent leaves

- **Each window looks in `todo/new/`** as something changes there, and as a page of its own loads. Under the lock of the
  list, it puts all that is there on it, the oldest first, and only then deletes the files: so a to-do is on the list
  once, and none is lost on the way.
- **What is no to-do stays there:** an empty file, one of more than 20,000 bytes, a link, a folder, and a name that
  begins with a dot or doesn't end in `.txt` or `.md`.

## How it was checked

- **What the model is asked** was tried on Haiku, by made-up words whose right answer was written down first:
  - 113 to-dos, and 46 more from the skill's trials. None came to a wrong moment.
  - 38 to-dos that name a part of the day, three times each, such as "tonight" typed at 8 PM (an hour later) and "reply
    to what Kim sent this morning" (no alert). None was wrong.
  - 65 ends of answers: 64 came to the offer wanted, or to none. The last, "at the end of the month" on a 31st, came to
    none. 14 more, with to-dos that had been added or closed before, came out as wanted.
  - 24 ends of real answers: 4 came to an offer, each to one that made sense.
- **The code that looks first,** on 2,612 real answers of nine days: it let 428 through, 7 to 81 a day.
- **The skill** was tried on fresh agents on Opus, Sonnet and Haiku. Without it, none put a to-do on the list. By its
  description they told the messages that it is for from the others, 20 of 20 on each. By its text, the last round's 7
  conversations went as wanted on each, and so did 5 more with the words it has now about the bell.
- **Windows that change the list at the same moment:** two to five programs with these modules took what agents left.
  In some runs each added a to-do of its own meanwhile. Of 2,160 to-dos in 600 rounds none was lost, and none came
  twice. Before the lock, 626 were lost.
- **An independent review** of the whole had 20 findings, that loss among them. Each was held against the code, and is
  settled.
- **The tests** were tried against 498 small breaks of what is new, one at a time, such as a condition left out: 319 in
  the five modules, 81 in the pages, 75 in the host, 10 in the Rules tab and 13 in the skill. Each is caught.
- **In real windows** of the app (1.148.0 and 1.151.1) and of a browser (1.151.1), by a mouse and a keyboard. Claude
  Code itself ran, with a stand-in for the API. 44 checks in each, none wrong:
  - to-dos typed, read, switched off and on, copied, edited, and left by an agent. One that was due pulsed within a
    tenth of a second, in a dark, a light and a high-contrast theme, and stayed red with reduced motion;
  - an offer added, closed, and gone with the next message;
  - the two lines of the Rules tab, what they open, and their switches;
  - an alert that came due while VS Code was closed: its number is on the icon before the side bar is opened.

## Known limits

- The list is per computer. A window on a remote machine has that machine's.
- With the folder `todo/` deleted while a window is open, that window shows other windows' changes only
  when its side bar comes back into view.
- Uninstalling leaves the folder.
- A window on 1.1.63 or before that changes the list drops its alerts.
- An alert comes once: "every Monday" is the next one, and of several times the first. It may be a minute late after the
  computer slept.
- Two windows may each have the same words read, where the first is slow: one more of the day's 200.
- A to-do that an agent left while no window was open waits until one shows the side bar or a chat.
- Where an agent's file can't be deleted, its to-do comes back once you remove it from the list.
- Where turns follow each other without a pause, only the last one's answer is read for an offer.
