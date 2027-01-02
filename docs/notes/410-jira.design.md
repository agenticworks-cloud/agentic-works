# 410 — Jira: design

What jay is for, what it does, and how it is built. Written 2026-11-19,
before any code, and kept up to date through the build. It
describes jay as built (version 0.1.1), and what changed since is
dated at its place. Since 2026-11-23 jay is Agentic Works' Jira part,
`parts/jira` ([note 101](101-agentic-works.md)).

Calls marked *(builder's call)* were made while writing this note, not
by Sean. Everything else is his. A fresh builder read it on 2026-11-19; its questions are settled
below as builder's calls. Sean approved the design, builder's calls
included, on 2026-11-19.

For installing and using jay, see the [README](../../parts/jira/README.md).

Confluence is designed in [420](420-confluence.design.md).

The plan (docs/superpowers/plans/2026-11-19-jay-v1.md) was deleted when the work was finished.

## Purpose

jay shows Jira inside VS Code and Cursor the way chirp
(`seanahn.chirp`) shows Teams:

- a sidebar of its own in the Activity Bar;
- tickets opened as editor tabs;
- a plain-text copy of the ticket in front, so the agent beside it
  knows which ticket "this ticket" means.

jay does no AI work itself. Claude (in a perch tab or the Claude Code
panel) does the reading and summarizing, using the Jira MCP server it
already has.

**The moment it exists for:** the start of a quarter. Sean's work lives
under epics, one set per quarter. When a quarter starts, its epics have
just been created and most have no assignee. Today Sean asks Claude
which epics he can take on, then has it assign epics, or tasks under
them, to him.

jay gives him a view built around epics and the quarter, for one
project at a time, showing either all the epics or only his. The rest
of the quarter works the same way: he sees his tickets in the tree,
with the ones around them, opens one in the middle, and asks Claude
about it on the right.

### Goals

- **The epic view.** A tree of epic → task → sub-task for one project
  and one quarter, as Mine or All. The default is Mine and the current
  quarter.
- **Unclaimed epics** are easy to spot at the start of a quarter.
- **The ticket tab.** The selected ticket opens in the middle, and Sean
  can edit it: comments, the description (in place, as formatted text,
  like the Jira web page) and fields.
- **The agent knows the ticket in front** with no per-session setup.
- **jay catches Sean's eye** when he's @mentioned, when someone
  comments on one of his tickets, or when a new epic appears in the
  quarter.
- **Anyone can use it.** It's published on the Marketplace for anyone
  on Jira Cloud.

### Non-goals (first version)

- Any AI inside jay.
- Creating, deleting, cloning or moving tickets.
- Boards, backlogs, saved filters, a free JQL box, or a "recent
  tickets" list *(builder's call; Sean asked for none of them)*.
  Sprints came back as a period choice (see "Periods"), the tickets
  viewed last as the Recent list under the search box (since 1.1.32;
  see "Closing the Recent list"), and the open tickets Sean has or filed
  as two folders (2026-12-23; see "Two folders above the pickers").
- Worklogs, attachments upload, watchers, links between tickets.
- Jira Server / Data Center. Jira Cloud only *(builder's call)*.
- More than one Jira site at a time *(builder's call)*.
- Desktop notifications and sounds.

### Anti-goals

- **Writing to Jira when Sean didn't act.** jay never posts, comments,
  transitions, assigns or edits anything unless Sean does it himself.
  That includes no automatic retry that could repeat a write.
- **Losing content.** No edit may silently drop or mangle content,
  including tables, panels, images, mentions, or anything jay doesn't
  understand.
- **Overwriting someone else's change.** If a ticket changed in Jira
  after Sean started editing it, jay says so instead of saving over it.
- **Leaking a token.** jay never prints, logs or copies a token, or
  puts one in a file it writes.
- **Breaking another tool's login.** jay never writes a token file and
  never refreshes it except through the command Sean configures, which
  does its own locking, or through Agentic Works, where that keeps the
  sign-in ([note 140](140-sign-ins.kept-in-vs-code.md)). With OAuth, a
  reused refresh token makes Atlassian revoke the whole chain and log
  out every session.
- **Hammering Jira.** jay never fetches more than the tree needs. It
  backs off on 429 and 503, and slows down when the window isn't
  focused.

## What Sean sees

The mockups used real data and stay out of git.

```
| Activity | jay sidebar          | ticket tab (editor)        | Claude      |
|   bar    | alex@example.com     |                            | chat        |
|   ◆ jay  | [search…]            | ◆ DEMO-12 › DEMO-14 › DEMO-31            |
|          | › ASSIGNED TO ME     | Title                      |             |
|          | › FILED BY ME        | Status ▾ Assignee ▾ …      |             |
|          | [DEMO▾]              | Description (editable)     |             |
|          | [Q3▾]     Mine | All | Comments + [new comment]   |             |
|          | Mine › DEMO-12 ›     |                            |             |
|          | DEMO-14 Title        |                            |             |
|          | DEMO-31 Sub… ◀ open  |                            |             |
|          | DEMO-30 Sub-task     |                            |             |
```

### The sidebar

A webview view in jay's own Activity Bar container, built with
`textContent` only, like chirp's.

**The controls at the top**, in this order below the account line: the
search box, the folders Assigned to me and Filed by me (since
2026-12-23, see "Two folders above the pickers"), the project picker,
then the period picker with Mine | All beside it (Sean put search
first, 2026-11-19; the account line starts with the Jira | Confluence
switch, [420](420-confluence.design.md), and above it, first of all
since 1.1.41, is Needs you, [note 621](621-needs-you.jira.md)):

- **Mine / All**, beside the period picker: "**Mine** | All". From
  2026-11-19 until 2026-12-23 it was at the end of the account line
  (Sean, during the live check; see "Mine | All beside the period
  picker"). The current mode is bold. The other is a link that switches
  to it, and it can also be reached by Tab and switched with Enter or
  Space. The default is Mine. While signed out, nothing is shown.
- **Project picker.** It lists the projects Sean can browse, with the
  last one used preselected *(builder's call)*. It starts empty, with a
  prompt to pick one, until Sean has picked a project.

  It is a type-to-filter box, not a plain dropdown, because a site can
  have hundreds of projects (Sean, 2026-11-19, during the live check):

  - **Filtering:** typing narrows the list to projects whose key starts
    with the text, or whose name contains it, ignoring case. Key
    matches come first.
  - **Recent projects:** the 5 projects used most recently (kept in
    jay's state) are listed first, under "Recent", whenever the box is
    empty or matches them.
  - **Keys:** ↑ and ↓ move through the list, Enter or a click picks a
    project, and Escape or leaving the box restores the current
    project's text without changing anything.
  - **Display:** the box shows the chosen project as `KEY — Name`. The
    list shows at most 50 rows, with a "type to narrow" line when there
    are more.
- **Period picker.** In quarter mode it offers the current quarter (the
  default), the next quarter, the previous four, and "Any quarter"
  *(builder's call)*, then the project's current sprints (since
  2026-12-23). "Current" follows the fiscal-year setting (see
  "Quarters"). For sprints and fix versions, see "Periods".
- **Search box.** It lists the loaded tree's tickets whose key or title
  matches as Sean types, flat, each after its path (see "One path at a
  time"). A full ticket key that isn't in the tree (for example
  `DEMO-123`) offers "Open DEMO-123" *(builder's call)*.

  It also searches all of Jira, as Jira's own search box does (Sean,
  2026-11-19, during the live check):

  - **When it runs:** after at least 3 characters and a 400 ms pause in
    typing.
  - **The query:** JQL `text ~ "<query>" ORDER BY updated DESC`, with
    Lucene's special characters (`+ - & | ! ( ) { } [ ] ^ " ~ * ? : \ /`)
    backslash-escaped and the result escaped as a JQL string. When the
    text looks like a key, that issue is also fetched on its own and
    put first; a 404 or 400 for it (`UTF-8`, a mistyped key) is ignored.
    (`OR key = X` is not used: Jira rejects the whole query when X
    doesn't exist.) It returns at most 20 issues and covers every
    project Sean can see.
  - **Results:** they appear under the tree matches in a "Jira results"
    section, as flat rows with the same columns as the tree. Tickets
    already shown in the tree are left out of it. Clicking a row opens
    the ticket.
  - **Out of date answers:** only the latest query's results are shown.
    An answer to an older query is dropped.
  - **Errors:** a failed search shows one quiet line, "Jira search
    failed". It never touches the sign-in state or the pollers.
  - **Load on Jira:** only typing triggers it, so there's no polling.

  **Closing the Recent list (2026-12-15).** *("there's no way to hide
  the recent list other than pressing esc. what do we do on a
  table?")* The list under the empty box (README, "Recent") closes as a
  drop-down does: a click or tap anywhere outside the box and the list,
  the sidebar losing focus, a × at the right of the "Recent" heading, or
  Esc. Clicking the box opens it again. The same for the Confluence
  box. Before, a tap on the sidebar's empty space left the box focused,
  so only Esc closed it. Built on works6b, merged locally into main in
  `dd4968c3` and included in 1.1.45.

The choices are remembered across reloads *(builder's call)*.

**Two folders above the pickers (2026-12-23).** *("can we have 2 new
folders? like ones that i filed and ones that i'm assigned to? before
the … dropdown? does that make sense considering the ui below is about
sprint or quarter", then, shown what it would be, "by default they will
be collapse, right?")* The sidebar showed one project and one period at
a time, so a ticket of Sean's in another project, or one he had filed
for someone else, had to be searched for. Now, between the search box
and the project picker, with headings like the Confluence side's My
pages:

- **Assigned to me:** Sean's open tickets, in every project.
- **Filed by me:** the open tickets he filed (he is Jira's Reporter)
  that someone else has, or nobody yet. The ones assigned to him are in
  the first folder only *(builder's call)*.
- **Open** means not in a Done status. The newest change comes first, 25
  at a time, with More for 25 more *(builder's calls)*. A reload goes
  back to 25.
- **Both start shut** (Sean). One he opens stays open, after a reload
  too, until he shuts it. A shut folder asks Jira nothing. Opened again,
  it shows the tickets it had at once, while it asks anew. What he opens
  or shuts in one window, another window takes over at its next reload
  *(builder's calls)*.
- **The pickers don't change them,** so they stand above them. They are
  away while Sean searches, so the results stay at the top *(builder's
  call)*.
- **A row** is as in "Jira results": the tree's columns, colours and
  tooltip, and a click opens the ticket. The list is flat, with no ›,
  and starts where the folder's name does. A ticket jay has seen a
  mention or a new comment on (see "What catches Sean's eye") pulses or
  is bold here too; the folders' own searches look for neither.
- **While it loads, or can't:** "Loading…" stands where the tickets, or
  the next 25, will be. A refresh that fails leaves the rows as they
  are. A first load that fails says "Couldn't load, retrying", and a
  More that fails can be clicked again *(builder's calls)*.
- **What Jira hides is missing:** a project Sean's account can't see,
  such as a help desk's, isn't in Filed by me, though he filed there.

**Mine | All beside the period picker (2026-12-23).** It changes only the
list below the pickers, and at the end of the account line a narrow
sidebar cut it off ("Min…"). In the period picker's row the picker gives
way to it, so it is whole in VS Code's narrowest sidebar (170 px) too.
The link itself stays when the two words change places, so a key press
on it leaves the focus there. Like the pickers, it now shows while jay
is signing in *(builder's calls)*.

**Titles in the text's own colour (2026-12-23).** *("no grey out for
subjects")* A ticket that wasn't Sean's had its title in grey, in the
tree and in "Jira results". Every title is now in the theme's text
colour. The key's colour still says whose the ticket is, the other
columns stay grey, and a done ticket stays struck through and faded.

All three checked in headless Chrome with a pointer and a keyboard, at
170, 230 and 330 px, and in a throwaway VS Code 1.148 against a made-up
Jira, its reloads included. The folders' two searches were tried,
read-only, on a real site. Built on jira-folders, from local main at
`c614f72b`, merged locally into main in `2c53ae77` and included
in 1.1.56.

**The switch underlined, the address on its line (2026-12-25).** *("look
at how we use underline for Focused or Others. Then, for jira sidebar,
we use buttons, between jira and confluence. can we use the unerliine
there as well. then on the same line, maybe we can show … . remove the
signed in as and token file part? the same with teams sidebar, just …";
both … are his address)* The sidebar had Jira | Confluence as two wide
buttons, and under them a line "Signed in as … (token file)". Now both
are one line, the same on the Jira and the Confluence side:

- **Jira | Confluence** are two words, drawn as Email's Focused | Other
  ([320](320-email.design.md)): the side shown is in the text's colour
  and underlined, the other is grey, and a thin line goes under the row.
- **The address alone** is at the row's right end, small and grey. In a
  narrow sidebar it is cut short, and the two words never are
  *(builder's call)*.
- **Which sign-in it is** shows when Sean hovers the address: "Signed in
  as … (API token)" or "(token file)" *(builder's call)*.
- **While jay signs in,** "Signing in…" is in the address's place.
  Signed out, the two words are there alone.
- **With Confluence off** (`jira.confluence.enabled`) there is nothing to
  switch, so the address is there alone, at the left, with no line under
  it *(builder's call)*.

Teams' sidebar shows the address alone too, where its account line was
([311](311-teams.sign-in.md)). The Connections page and Get started
still say "Signed in as …". Parts share no files, so
`test/underlinedTabs.test.js` runs Email's page and Jira's and holds
their tabs to one look, and since 2026-12-27 the words in the Calendar
tab's bar too ([314](314-teams.time-off.md)). Checked in headless Chrome at 170, 230 and
300 px, in VS Code's 2026 Dark and Light and in both High Contrast
themes; in the dark one the old buttons were black on black, so they
didn't show which side was on. Built on sidebar-account, from local main
at `235463968`, merged locally into main in `71608151` and included
in 1.1.59.

**The tree** has three levels: epic → task (any standard issue type:
Task, Story, Bug) → sub-task. Jira Cloud's standard hierarchy ends
there, since sub-tasks can't have children. A level above epics, where
a site has one, isn't shown.

**One path at a time (2026-12-15).** *("the jira tree for jira sidebar
looks very ugly. Can we do something like 12 > 14 Build the widget...
15 16 look? so no indentation, and always show one path to the child
leaves", then "why do we need < there? and we dont want to do
All › 12 › 14 Build the widget…?"; the keys and title are made up)*
The tree shows one level at a time:

- **At the top:** the epics, under their group headings, as before.
- **Going down:** the › at the end of a ticket's row, where it has
  children (an epic, or a task with sub-tasks), shows its children
  instead, under a path row, not indented:
  `All › 12 › 14 Build the widget`. It starts with
  the view's name, All or Mine *(builder's call: in Mine it reads
  Mine)*, then each key above, the last one with its title (the shared
  label stripped, as in the rows). The other epics, and the group
  headings, are hidden until Sean goes back up. Since 2026-12-21 the ›
  is before the key, in a chip (see "A chip for each step", below), and
  since 2026-12-24 every key is whole (see "Whole keys", below).
- **Going back:** All or Mine goes to the top, a key to that level.
  The last title opens its ticket, as the row did (it didn't from
  2026-12-21 until 2026-12-22, below). Clicking any row still opens
  its ticket; only the › goes down.
- **The path row** stays at the top of the list as it scrolls, and its
  title is cut short to fit *(builder's call)*. Its path is blue, so it
  reads as the heading of the rows under it, and they start where it
  starts (see "The path row in blue" and "Only the path in blue, not the
  title", below).
- **Kept:** the path is saved in the view's state, so it survives
  refreshes, Mine | All and reloads. When a ticket on it is gone, or
  has no children left, the view goes to the nearest level still there.
- **Search** lists every match in the tree, wherever it is, flat and
  in tree order, each after its path in grey, `12 › 14 ›` (since
  2026-12-24 in whole keys, and above the match where one line is too
  short for both; see "Whole keys", below).
  Clicking the path, or a match's › (its chip since 2026-12-21),
  clears the search and goes there. Clearing the search goes back to
  the path shown before.

Before, every level was indented 8 px, Mine opened every branch that
held one of Sean's tickets, and several branches could be open at once.
Built on works8, from local main at `058ebb66`, merged locally into main
in `e79658d2` and included in 1.1.45.

**The › at the end, the children indented (2026-12-16).** *("the
navigation on jira sidebar is super confusing. the > is before the
ticket number, not intuitive. original design i think was to have > at
the end of the line. then, when you go in, [the ticket] was supposed to
be the parent of all following lines, but indentation is wrong. and,
may be we need to use different background for [its] line"; asked
where at the end, he thought of a floating icon at the far right and
asked what's best to use)* As built on works8 the › came before the
key and nothing was indented. Now:

- **The ›** is at the far right of the row, after its columns, always
  shown, in a slot every row has: a ticket without children leaves it
  empty, so the columns before it line up. The whole 18 px slot is the
  target and lights up on hover *(my call, over a › shown only on
  hover: it says which tickets have children at a glance, and a touch
  screen can't hover)*. The box before the key stayed, empty, until
  2026-12-18 (below). Since 2026-12-21 the › is before the key again,
  in a chip (below).
- **The rows under the path row** were indented 12 px past it, so they
  read as its children; the top level and search results weren't. They
  aren't since 2026-12-18 (below).
- **The path row** got its own background, VS Code's selection tint
  over the sidebar's colour (blue since 2026-12-18, below).

Built on works2, from local main at `4367cb00`, merged locally into main
in `f274fb58` and included in 1.1.46.

**The path row in blue, the rows under it not indented (2026-12-18).**
*("a reason that we want to refactor how tickets are navigated and
listed was to use the space the best. but now i see that children
tickets are still indentated and even the navigate header has space to
the left. "Mine > 12 > 14" maybe we want to use different background
like blue? then have the children on the same indentation level?"; the
keys are made up)* As built on works2 the rows under the path row were
indented 12 px past it, and every Jira row kept an empty box before its
key, so the keys and the path row started 11 px in, and the rows under
it 23 px in. Now:

- **The path row** is blue: VS Code's buttons' blue
  (`button.background`, #0078D4 in Dark Modern) over the sidebar's
  colour, so a see-through blue still hides the rows scrolling under
  it. Its words, its links too, are in the buttons' own colour
  (`button.foreground`, white), since a link's blue, a quiet grey or
  the focus blue can't be read on it. A link is underlined on hover
  (until 2026-12-23, below), and the focus ring is in the words' colour
  *(builder's calls: the buttons' blue is the one blue every default
  theme has, light or dark; a theme with none, High Contrast, keeps the
  sidebar's colour)*.
- **The rows under it** start where it starts, as the top level's and
  search's do.
- **Nothing stands before a key:** the empty box went, so a row starts
  with its key (in search, with its path) at the sidebar's 8 px, where
  the search box starts. The path row starts there too.
- **The list's headings and notes** (the group headings, "Jira
  results", "Open KEY", "No matches") start there as well *(builder's
  call: they were at 12 px, beside keys at 11)*. The Confluence side
  is as it was.
- **A Jira result** lost its empty box too. Clicking that box left the
  search and showed the top of the tree, instead of opening the ticket.

Built on works4, from local main at `9d5d96c3`, merged locally into main
in `0632ab71` and included in 1.1.48.

**Only the path in blue, not the title (2026-12-19).** *("the blue
background, i wanted it only for the Mine > … > …, without the
title of …")* The whole path row was blue, the open ticket's title
too. Now:

- **The path**, `Mine › 12 › 14`, is one blue block (the same
  buttons' blue and words' colour as before), rounded at its ends. It is
  one element, painted once: pieces painted one by one left thin seams
  where they met *(builder's call)*. Its words still start at the
  sidebar's 8 px; its blue reaches 4 px past them. A chip each since
  2026-12-21 (below).
- **The title** follows it, 6 px on, in the theme's text colour on the
  sidebar's own background, and is still cut short to fit.
- **The row** is the sidebar's colour, still opaque, so the rows
  scrolling under it stay hidden. The separators are 70% of the words'
  colour, no longer faded with the blue under them.
- **The open ticket's key** in the block opens its ticket, as its title
  does; both show the ticket's tooltip. All, Mine and the other keys go
  back up, as before. The key hasn't opened it since 2026-12-21; the
  title didn't either until 2026-12-22 (both below).

Built on works6b, from local main at `15247dbd`, merged locally into
main in `db9fe4eb` and included in 1.1.50.

**A chip for each step, and › before a key that goes in (2026-12-21).**
*("the jira ticket navigation is still not quite intuitive. first, can
we have separet background between Mine and 12. then 12 should not be
clickable as it does not change anything. then, 14 and so forth, can
we do background if one can drill down? then, get rid of > at the end
of each line. maybe having > before each ticket number will be more
intuitive?? what do you think"; shown the › in a chip and the key alone
as the chip, he chose the › in it: "B, and, let's not do grey subject
line links, only the ticket number is grey"; the keys are made up)*
The path was one blue block, whose last key and title opened the
ticket, and a › at each row's end went down. Now:

- **The path row:** each step is a chip of its own. All or Mine, and
  each key above the ticket Sean is in, are blue (the buttons' blue and
  words' colour, as before) and go back there; a › stands between the
  chips. The key he is in is grey and does nothing: a fifth of the
  text's colour over the row's, rgb(60, 60, 60) in Dark Modern, its
  words in the text's colour *(builder's call: the buttons' secondary
  grey, the obvious choice, is see-through in Dark Modern)*. A screen
  reader hears it as where he is. The title after it is plain text in
  the theme's text colour, still cut short to fit; neither is a link.
  Both still show the ticket's tooltip. To open that ticket, Sean goes
  up and clicks its row (until 2026-12-22, below: the title opens it
  again).
- **A ticket with children** shows `› 14` in a light-blue chip, a tint
  of the same blue (32%, 62% on hover), its number in the owner's
  colour. The chip goes in and says which tickets it shows; the rest of
  the row opens the ticket. The › at the row's end is gone.
- **A plain key** keeps the chip's ›, unseen, on a list where some row
  has a chip, so the numbers and the titles line up, as VS Code's file
  list leaves a file's arrow space empty *(builder's call)*. A list with
  no chip keeps no room. The top level is one list under its headings:
  a chip in any group keeps the room in all *(builder's call)*. One rule
  in the style sheet draws both ›, so the room is a chip's exactly. A
  key's words still start at the sidebar's 8 px; a chip's colour reaches
  4 px past them, as the path row's chips' do.
- **Search** keeps the grey path before a match. A match with children
  gets its chip, whose › ends the path (`12` before `› 14`) in place of
  the path's own *(builder's call)*. Search rows keep no room: their
  paths differ in length anyway.
- **With the key column off** (`jira.columns`), a cell of its own at
  the row's start takes the chip, a lone ›, or the room *(builder's
  call)*.

Built on jira-chips, from local main at release 1.1.52, merged locally
into main in `55560589` and included in 1.1.54.

**The title opens its ticket again (2026-12-22).** *("[the key]'s
subject line is not clickable on the jira sidebar", of the ticket he
was in)* Since 2026-12-21 the title after the grey key was plain text,
so the one ticket the sidebar couldn't open with a click was the one
Sean was in: he had to go up a level and click its row. Now:

- **The title** is a button again and opens the ticket Sean is in, as a
  row does; Enter or Space on it does too. It reaches the row's end, so
  a click after a short title's last word opens the ticket as well, as
  the rest of a row does *(builder's call)*.
- **How it looks:** as it did. It keeps the theme's text colour on the
  sidebar's own background, with no colour of its own *(builder's
  reading: "let's not do grey subject line links, only the ticket
  number is grey" was about its colour, not about whether it opens)*.
  Like the path row's chips it takes the hand pointer, is underlined
  under the pointer (until 2026-12-23, below) and has a focus ring in
  its words' colour. It is still cut short to fit and still shows the
  ticket's tooltip.
- **The grey key** still does nothing *(builder's call: he asked for
  the subject line, and "should not be clickable as it does not change
  anything" was about the key)*. A screen reader still hears it as
  where he is.
- **Going back up** is as it was: All or Mine, and each blue key.

Checked in headless Chrome with a pointer and a keyboard, on made-up
tickets; not yet seen in VS Code. Built on path-title-opens, from local
main at `c4eccb73`, merged locally into main in `bc8b4d78` and included
in 1.1.55.

**The title's hover is a row's (2026-12-23).** *("why only the top
ticket's subject has underline style of link when other ticket
subjects are background change when hover over?")* On 2026-12-22 the
title took the hover of the chips beside it, an underline, while a row
below, which opens a ticket too, gets a background. Now:

- **The title** gets a row's background under the pointer
  (`list.hoverBackground`) and no underline: from 4 px before its words
  to the sidebar's edge, as high as the line. Its words stay where they
  were, as the button's margins give back what its padding takes. All
  of that background opens the ticket, so the few pixels above, under
  and after the title, which did nothing, now open it too.
- **The grey key** stays out of the background, as it does nothing.
- **All or Mine, and each blue key,** turn another blue, as the chips
  in the rows do, and aren't underlined either. It is the buttons'
  hover blue (`button.hoverBackground`) with 15% of the text's colour in
  it *(builder's call: that blue alone is 3 steps of 255 from the
  buttons' blue in VS Code's 2026 Dark, too few to see, and the same as
  it in High Contrast)*.
- **The title's focus ring** is drawn inside its edge *(builder's call:
  the button now reaches the sidebar's edge, which would cut off a ring
  outside it)*.
- **In search,** the grey path before a match is still underlined under
  the pointer *(not asked: it goes to a level and opens no ticket)*.

Checked in headless Chrome with a pointer and a keyboard, on made-up
tickets, at three widths and in eight of VS Code's themes; not yet seen
in VS Code. Built on path-title-hover, from local main at `97c21bf84`,
merged locally into main in `5617ec28` and included in 1.1.57.

**Whole keys (2026-12-24).** *("do not skip project name in front of
ticket number", of the folder Assigned to me)* A ticket of the selected
project showed its number alone, to save width, beside other projects'
whole keys: in the folders, whose tickets come from every project, the
two kinds stood mixed. Now every key in the sidebar is whole,
`DEMO-14`: in the folders, the tree, the path row, the path before a
match in search, and Jira's results.

A key of a seven-letter project takes some 50 px more. Two places had
no room for that in a sidebar of Sean's width (about 314 px) or a
narrower one, so they can take a second line *(builder's calls)*:

- **The path row:** the grey key and its title go to a second line
  together where they would get less than 170 px on the first, as they
  do two levels down in such a project. The blue chips stay above them.
  On one line, 230 px left the title nothing, and the title is what
  opens the ticket he is in.
- **Search:** a match goes under its path where it would get less than
  240 px beside it. On one line, the two keys of a sub-task's path left
  its title 9 px of the 314. A path is nearer to its own ticket than to
  the row above it, and both lines are one row: they light up together
  under the pointer, and a click on either does what it did. A path
  wider than the sidebar is cut short.
- **Where all of it fits,** each is on one line, as before.

Checked in headless Chrome, on made-up tickets, at 170, 230, 314 and
480 px; not yet seen in VS Code. Built on full-keys, from local main at
`53e9e6ae`, merged locally into main in `45b31ba9` and included
in 1.1.57.

**A ticket's chat from its row (2027-01-01).** *("can we allow skipping
the middle window by having the ask button directly in the sidebar")*
Every row of a ticket, and the path row for the ticket he is in, has the
button of the ticket's Claude chat after its title, while the pointer is
on the row. The ticket doesn't open, and its row in Needs you stays. When
Needs you is drawn again, the button of a row there keeps the keyboard's
focus, as its ✓ does. How it looks and what it says is in
[note 224](224-tab.open-chat.md#from-a-row-of-a-side-bar).

In Mine, an epic that is included always shows its whole tree: any
epic with an item of Sean's in it appears with every task and
sub-task, others' too.

Each row shows the columns in `jira.columns` (Sean, 2026-11-19, during
the live check). The default is `["key", "summary", "status"]`. The
other choices are `assignee`, `type`, `priority`, `due`, `labels`
and `estimate`, the original estimate as Jira formats it, for example
`2d 4h`. The columns appear in the order listed. Unknown names are
ignored, and `summary` is always shown.

- In the sidebar, the assignee shows as a first name, or `-` when
  unassigned (Sean).
  A ticket assigned to Sean shows `me`, in green (the theme's
  `charts.green`), in the tree and in the Jira results (Sean, 2026-11-19).
- Status shows only when it isn't To Do *(builder's call)*.
- **Width matters** (Sean, 2026-11-19, during the live check). The tree
  isn't indented: the rows under the path row start where it starts,
  and nothing stands before a row's key but a chip's › or its unseen
  room (see "The path row in blue" and "A chip for each step"; it was
  8 px a level, then 12 px under the path row). A key is always whole,
  `DEMO-14`; until 2026-12-24 a ticket in the selected project showed
  only its number (see "Whole keys").
- **Shared title labels are stripped** (Sean, 2026-11-20). When a
  parent's title starts with a label ending in a colon (for example
  `Acme Portal:`), a child whose title starts with the same label
  shows only the rest. The comparison ignores case and the spaces after
  the colon. This applies only to tree rows. The tooltip, the ticket tab
  and the agent file keep the full title.
- **The tooltip** on every row (tree, folders and Jira results) shows,
  one per line: the full key and type, the full title, the assignee (or
  "Unassigned"), the status, and then the priority, due date, original
  estimate and labels when they're set (Sean, 2026-11-19).
- **The key's color shows who has the ticket** (Sean, 2026-11-19;
  changed 2026-11-25: "do others in red and unassigned no color", then purple):
  - green (`charts.green`) when it's Sean's;
  - purple (`charts.purple`) when it's someone else's (red read as
    "something is wrong");
  - no color of its own (the row's) when it's unassigned or assigned to
    a placeholder account, which means it's up for grabs.

  The default columns no longer include `assignee`. It's still
  available in `jira.columns`.
- Empty values show as `-`.

Done items stay in the tree, struck through and faded *(builder's
call)*.

**Mine** shows every chain that holds something of Sean's in the
selected project and quarter:

- an epic assigned to him;
- an epic with a task of his;
- an epic and task holding a sub-task of his, even when the task and
  epic belong to someone else.

An epic of his brings its whole tree along. Within every chain shown,
tickets that aren't his (someone else's or unassigned) still appear, so
he can see how his tickets relate to the others (Sean). The key's colour
tells them apart; until 2026-12-23 their titles were grey too.

**All** shows every epic in the project and quarter, in two groups
*(builder's call, from the mockup)*:

- **Unclaimed:** no assignee, or assigned to a placeholder account
  (see "Settings"). This group comes first.
- **Claimed:** everything else.

Going into an epic shows its tasks, and into a task its sub-tasks.

**Caching.** The tree for each project and period is cached as files
under `~/.cache/agentic-works/copies/jira/cache/`. When the sidebar opens, it shows the cached tree
at once, then refreshes in the background (Sean). A failed refresh
leaves the cached tree in place, with a quiet line: "Offline,
retrying" when Jira can't be reached, or "Jira is throttling,
retrying" on a 429 or 503. A timeout, or any other error Jira gives,
is only logged, and the next poll tries again.

**Startup without waiting** (Sean, 2026-11-19, during the live check):

- **The last sign-in is remembered.** jay keeps three things in its
  state: who was signed in (accountId, name, email), a fingerprint of
  the sign-in, and the project list, all in one record, so the list is
  never taken for another sign-in's. The fingerprint is the token file's
  path, or the site plus email for an API token. It never contains the
  token.
- **The cache shows at once.** When the window opens with the same
  fingerprint, jay shows the remembered account line, the project list
  and the cached tree straight away. It then confirms who is signed in
  (`/myself`) and refreshes the project list in the background,
  without blocking the tree.
- **A different account clears the tree.** If `/myself` returns
  another account, jay clears what it showed, as on any account change,
  and drops the remembered project list. A different fingerprint shows
  nothing from the last sign-in.
- **Cache files belong to an account.** Each cache file records the
  account that wrote it, and is never shown to another account.
- **The first time, with no cache,** the tree area shows "Loading
  tickets…" while the first load runs, instead of an empty tree or
  "Nothing here". "Nothing here" appears only after a load that really
  found nothing. Where a load found only other people's tickets, Mine
  says "Nothing of yours here" and links to All (2026-12-23, see
  "Periods").

Clicking a row opens the ticket in the middle. If the ticket's tab is
already open, clicking focuses it.

### Which view opens a ticket

Sean asked for this on 2026-11-20. He likes the ticket page of
Atlassian's own extension ("Atlassian: Jira, Rovo Dev, Bitbucket",
`atlassian.atlascode`) for the middle pane. jay keeps its sidebar.

- **`jira.ticketView`** is either `"jay"` (the default since Agentic Works
  0.5.10: the Atlassian page proved hard to read and use) or
  `"atlassian"`. It decides what a click opens, in the tree, in the two
  folders, in Jira results, and on "Open <KEY>".
- **`"atlassian"`:** jay runs `atlascode.jira.showIssueForKey` with the
  key, which opens the Atlassian extension's issue page. jay's own tab
  isn't opened.
- **The dependency is soft.** jay does not list the Atlassian extension
  in its manifest. If the extension isn't installed, or the command
  fails, jay opens its own tab instead. It shows "Opened in jay's view:
  <reason>" once per window session and logs the reason. Switching the
  setting to `"jay"` is the way out if Atlassian's side changes.
- **jay's own tab stays fully supported,** described below under "The
  ticket tab".
- **Claude still knows the ticket.** On each click, jay fetches the
  ticket and writes `~/.cache/agentic-works/copies/jira/issues/<KEY>.jira`,
  as it does when opening its own tab. It also marks the ticket seen and
  writes `~/.cache/agentic-works/current.jira` when the window is focused.
- **Tracking the tab in front.** jay watches the editor tabs. When the
  active tab is a webview whose title contains a ticket key, and jay has
  opened that key in this window, jay treats it as the ticket in front:
  it refreshes that ticket's file, writes `current.jira`, and answers
  `jay.activeIssueFile` with it. perch also lists the Atlassian
  extension's webview type, so its IDE context names that file. When no
  key can be read from the title, `current.jira` keeps the last clicked
  ticket. This depends on Atlassian's tab titles, which is the fragile
  part. In a focused window, only the click's own load, or a load of
  the ticket in the active editor, writes `current.jira` with a new
  time: a page left on screen in another editor group is still fetched
  again by the tab poll, but `current.jira` keeps its time, and a load
  still running when jay is switched off writes no `current.jira` *(my
  call, from the final review: the tab poll had stamped such a page
  every 30 s, and a late load had made the copy again after the
  switch)*.
- **Issue files and closing tabs.** When an Atlassian issue tab that
  jay was tracking closes, jay removes that ticket's file, as it does for
  its own tabs.
- **When Atlassian's page fails (0.2.6).** Seen on 2026-11-24: the page
  showed "Site previously failed authentication" and Retry did nothing,
  while jay and the Jira MCP worked. Atlassian (atlascode 4.0.33) marks a
  site failed when creating its Jira client throws once. The mark clears
  only when its sign-in changes or the extension restarts. Its
  `showIssueForKey` swallows the error and opens the page anyway, titled
  "Jira Issue", which a loaded page replaces with the key.
  - **Detection:** after the command, the Atlassian tab it left titled
    "Jira Issue" has 15 s to be titled with the key. If it is still
    untitled then, and jay's own load of the ticket succeeded, Atlassian
    failed. If jay's load failed too (offline, throttled, not found),
    Atlassian isn't blamed and nothing changes.
  - **On a failure:** jay closes that tab, opens the ticket in its own
    view, and shows once per window session: "The Atlassian extension
    lost its Jira sign-in, so <KEY> opened in jay's view." The buttons are
    **Restart extensions** (`workbench.action.restartExtensionHost`) and
    **Not now**. VS Code can't restart one extension, and jay never
    restarts by itself: that restarts every extension in the window,
    Claude Code sessions included.
  - **Routing:** after a failure, clicks go straight to jay's view for the
    rest of the window session *(builder's call, as the handoff
    recommended)*. A restart resets this.
  - **Back to Atlassian:** after signing in again in the Atlassian
    extension without a restart, **Jira: Use the Atlassian View Again**
    (`jay.useAtlassianView`) routes clicks to Atlassian again. jay can't
    see that sign-in itself. This was chosen over retrying Atlassian
    after a delay *(builder's call)*.
  - **The broken tab is closed,** not left behind jay's *(builder's
    call)*. The only risk is a page that loads slower than 15 s.

### The ticket tab

A webview panel per ticket. One ticket tab is open at a time: opening
another closes the ones with no editor open, so a half-written edit or
comment is never thrown away (since 2026-12-10, as Teams and Email).
Since 2026-12-13 the tab is labelled **Jira**, whatever ticket it shows,
and the page's header names the key *(Sean: "didn't we say that we want
to have only one tab for jira or confluence as well?", then "yes" to
labels by kind, as Teams and Email have; before, the tab carried the
key)*. A tab VS Code brings back with its old label takes **Jira** as it
attaches. Built on works7, merged locally into main in `b4e58fa0` and
included in 1.1.42. **After a reload** *(Sean, 2026-12-17, of two Teams
tabs: "didn't we say we want only one per kind?")*: VS Code brings a Jira
tab back with no page until it is shown, so opening a ticket didn't
close it. Opening a ticket now closes those waiting Jira tabs too, all
but the new one in front, and forgets them, as Email's thread tab does
(note 320); a page tab does the same for waiting Confluence tabs (note
420), and neither touches the other's. Each tab's saved entry kept
whether its page had an editor open, and while an entry with no page
might have had one, or an open tab had one, no waiting tab was closed,
since all were labelled alike. What was typed in an editor didn't outlast
a reload, so a tab shown again after one had no editor open, whatever its
entry kept. Both have changed since (*What he typed comes back*, below).
Built on works7 (2026-12-17), merged locally into main in `5cdf8e9d` and
included in 1.1.47. A mutation
check at the merge found three of its rules untested, and their tests were
added on main the same day: the new tab in front is not closed; an open
page with an editor keeps the waiting page tabs; and a tab opened within
the restore's wait forgets the saved tabs VS Code didn't bring back, so
none opens again beside it after the wait. The first and last hold in
Teams too.

**A click that opened nothing (2026-12-23).** Found while the sidebar's
folders were checked in a real VS Code: with no Jira tab open, about one
click in seven on a ticket opened nothing. The clean-up above closed the
new tab. It ran just after the tab was made, and VS Code tells an
extension of a new tab in several messages: the tab, then that it is in
front, then its column. Between the first two the new tab looks like one
left waiting. The tabs to close are now listed before the new one is
made, or an open one shown again. An open one keeps its own tab, the one
in front in its column. When it is behind another tab, its own can't be
told from those waiting, so they stay until the next ticket opens
*(builder's call)*. None is closed either while the ticket clicked has an
editor open. The page tab, Teams' chat tab and Email's thread tab had the
same fault and have the same fix; an email's draft outlasts a reload, so
there a waiting tab with one now stays too (note 320, "The thread tab").
The four share the tests (`test/oneTabPerKind.js`), which let VS Code's
messages in one at a time. In a real VS Code, with made-up tickets,
pages, chats and emails, every click opened its tab: 142, 60, 60 and 40
clicks. On the code before, 19 of 40 on a chat opened nothing, and 19 of
40 on an email. One order of the messages is left, a known limit: he
shows a waiting tab and clicks the open one's row before VS Code has
told that the open one is now behind. Its tab is then taken for one that
waits, and closes. The two clicks have to come within a few milliseconds
of each other, or in a remote window within a message's trip over the
network. None of the four has that limit since 2026-12-24: each tab has a
title of its own, which tells the two apart (note 320, "After the
extensions restart"). Built on jira-folders, with the folders.

**What he typed comes back (2026-12-24)** *(Sean's "yes" to fixing here
what was fixed in Email; how, my calls, in the build)*. The page kept only
which ticket it showed, so a window reload lost what he was writing in it.
After VS Code's **Restart Extensions** the tab looked alive and wasn't,
and as he opened the next ticket it closed, his text with it. Now the page
keeps, as he types, what he has typed in it: the title, the description,
each comment he is editing, and the new comment, each with the text it
started from. A tab that waits is known by its label if there is any, so
it stays as others open. After a restart of the extensions the tab comes
back by itself in about a second. All this is as an email's: how, and what
it can't do, is in [note 320](320-email.design.md), "A draft in a waiting
tab" and "After the extensions restart".

- **What he had typed in is open again** as the ticket loads, without the
  cursor in it. What says the same as Jira by then isn't: its Save went
  through. The last of the comments that were open is brought into view.
- **An editor he only opened,** with nothing typed, isn't open again. It
  still keeps its tab while other tickets open, but not when the ticket's
  other tab, one that waited, comes back with text in it.
- **A text changed in Jira since he started his** is shown with it, under
  "Jira now has:", as after the Reload that a refused Save offers. So it
  is too when he had pressed that Reload before the page went. Save then
  puts his in its place.
- **While the ticket can't be read** (not yet, offline, or no sign-in),
  what he typed is at the top of the tab, under "What you typed in the
  description" and the like, for him to copy. A new comment is in its box.
- **A new comment he sent that has no answer yet,** or was told had
  failed, is looked for among the ticket's comments (the 50 newest): one
  of his with the same words, newer than any there was as he sent it. If
  it's there, the box is empty again. If not, the box still has it, with
  "Not sent", or with what was said of it before. It is never sent again
  by itself, and as he sends it again it is looked for once more ("On
  failure", below).
- **A tab that comes back after a Sign Out** closes, and is forgotten,
  whichever window he signed out in. One left as the extensions restarted
  stays as it is until there is a sign-in to read its ticket with.
- **Not kept:** the line of a Save that failed or was refused, and a due
  date or labels not entered yet.
- **The Comment button** and Ctrl+Enter wait until the ticket has loaded:
  a comment brought back was there to send before that.

The tab's icon is the Activity Bar's two chevrons (Sean, 2026-12-01;
before, VS Code's own). VS Code doesn't recolor tab icons for the theme,
so there are two files, in VS Code's own icon grey for light and dark
themes (`media/ticket-tab-light.svg`, `media/ticket-tab-dark.svg`). A
Confluence page's tab keeps VS Code's icon (Sean: "leave confluence page's
icon as it is"). The tab shows:

- **Header:** the path (epic › task › sub-task), each part clickable;
  then the key, type and title; and an "Open in Jira" link.
- **Fields:** status, assignee, priority, due date and labels.
- **Description,** rendered from ADF.
- **Sub-tasks** (2026-12-15) *("i don't think we show subtask list in
  the main window tab")*: after the description, before the comments,
  "Sub-tasks (n)", or "Child issues (n)" for an epic. Each row shows the
  key, summary, status and assignee ("Unassigned"), by key number; a
  done one is struck through; a click opens it in its tab. No section
  when there are none. Read-only *(my call)*: adding or reordering
  sub-tasks stays in Jira. The host reads `parent = KEY` once per load,
  also when the loader's index knows the ticket (it may hold only some
  of its children), and the chain reuses that read. A failed read
  leaves the ticket shown without the section, and is logged. Built on
  works6b, merged locally into main in `dd4968c3` and included
  in 1.1.45. Tests for the one read (no second read, none after a failed
  one, the index's missing children kept), merged locally into main in
  `4b198996` and included in 1.1.45.
- **Comments,** oldest first, with author and time, plus a new-comment
  box at the bottom.

Open tabs survive a window reload: jay leaves them to the editor, which
restores them. Since 2026-11-23 jay also keeps a list of them
(`src/savedTabs.js`), and reopens those the editor didn't bring back
within 4 seconds, and those a switch-off closed once jay is on again
([note 101](101-agentic-works.md), *Parts, and switching them*). A tab
restored before jay has signed in shows "Waiting for sign-in…" and
loads once the sign-in is there.

**A link opens once (2026-12-05).** *("fix those two the same way",
after a Teams tab opened a link twice)* VS Code opens a link clicked in a
webview itself, on the page's window, whether or not the page prevents
the default (1.148's `handleInnerClick` doesn't look), and in a trusted
workspace without asking. The tab also had jay open a link in a ticket's
text, with `openExternal`, which asks first for a domain VS Code doesn't
trust: so the link opened, and the "open the external website?" dialog
asked to open it again. A link in a ticket's text is now VS Code's
alone, and `openExternal` from the tab opens only the ticket in Jira. A
click on a link in an editor only places the cursor: the page stops it
at the document, before VS Code's handler, which used to open it as
well. The sign-in form's **Create one** link was the same, and is now
VS Code's alone too. "Open in Jira" is a button, which jay opens, so it
can still ask first. Checked in the page and host tests, with a
stand-in for VS Code's handler. Not yet seen in VS Code. Built on
works4, merged locally into main in 591114f (2026-12-05) and
included in 1.1.38.

**Links to the Jira site (2026-12-17).** *([note 411](411-jira.links.md))*
A link in a ticket's text is still VS Code's, but for one to jay's own
site: a plain click on a link to a ticket of the site opens it as a
click on a sub-task does (the tab's `open`), and one to a page of the
site, while jay shows pages, as the "Confluence pages" list does (its
`openPage`), the browser getting a page jay doesn't show. Such a click
goes no further than the document, so VS Code doesn't open it too.
Jira's cards (its smart links: `inlineCard`, `blockCard`, `embedCard`)
with an `https:` address are links in the reading view, a ticket of the
site by its key and anything else by its address, and the keys of the
projects jay knows are links in the drawn text, the description's and
the comments', and in the "Jira now has:" beside a kept draft. In an
editor a card stays a chip, so saving keeps it a card, and no key is
linked. The tab gets its rules (the site, whether pages open in jay,
the projects) with each render, from what `jay.linkRules` answers.
Built on links-to-jira, merged locally into main in `94d6b754` and
included in 1.1.46.

**Editing (Sean).** From the tab, Sean can:

- add a comment;
- edit his own comments;
- edit the title and description;
- change status, assignee, priority, due date and labels.

**How each edit is sent:**

- **Status** shows Jira's available transitions for the ticket, not a
  free status list. Picking one is the action that sends it. If a
  transition needs a screen with required fields, jay doesn't try to
  render it: it says so and offers "Open in Jira" *(builder's call)*.
- **Assignee** is a searchable picker over the users who can be
  assigned. It has a one-click **Assign to me** button, since claiming
  tickets is the main job *(builder's call)*.
- **Priority, due date and labels:** priority and the due date use
  pickers, labels a text box with commas between them. Picking a
  priority sends it; the due date and labels are sent on Enter or on
  leaving the box.
- **The title** is edited in a plain text box, since Jira's summary is
  plain text.
- **The description and comments** are edited in place, in the
  formatted view, as on the Jira web page (Sean chose this over
  Markdown). Nothing is sent until Sean presses Save (or Comment).
  Cancel discards the edit.

**The editor is ProseMirror** (Sean's choice). Jira's own editor is
built on it, and ADF closely matches a ProseMirror document, so content
can make the round trip without loss.

- It is the one exception to chirp's "no runtime dependencies" rule.
  One prebuilt, pinned file goes in `media/`, loaded only by the tab
  page. The extension host code stays plain CommonJS with no
  dependencies.

  Pinned build inputs (devDependencies, exact versions): esbuild
  0.28.2, prosemirror-model 1.25.13, prosemirror-state 1.4.4,
  prosemirror-view 1.43.0, prosemirror-transform 1.12.7,
  prosemirror-keymap 1.2.3, prosemirror-commands 1.7.2,
  prosemirror-history 1.5.2, prosemirror-inputrules 1.7.0,
  prosemirror-schema-list 1.6.1, prosemirror-dropcursor 1.8.4,
  prosemirror-gapcursor 1.4.1. The entry is `vendor/entry.js`; the
  bundle is committed and rebuilt only by `make vendor`, which runs
  `npx esbuild vendor/entry.js --bundle --format=iife --global-name=PM
  --minify --banner:js="/*! ... */" --outfile=media/prosemirror.js`, where
  the banner is the MIT notice spelled out in the Makefile. Full license
  texts of every bundled package are in `THIRD_PARTY_LICENSES.md`.
- The ProseMirror schema covers the ADF nodes and marks jay can show
  and edit: paragraphs, headings, lists, task lists, code blocks,
  quotes, rules, links, emphasis marks, mentions, emoji, dates and
  status lozenges.
- Anything else (tables, panels, expands, media, cards, extensions,
  and any node jay doesn't recognize) becomes an **atom node** that
  carries its original ADF unchanged. It shows as a read-only block or
  chip, and Sean can move or delete it, but not change what's inside.
  jay always emits it back byte-for-byte. Since 2026-12-14 a table is
  drawn as a table, still read-only (**Tables are drawn**, below),
  since 2026-12-17 a card with an `https:` address is a link in the
  reading view (**Links to the Jira site**, above), and since 2026-12-29
  a picture is shown (**Pictures**, below); the others show as a label.
- Copy and paste inside the editor keep everything: each node and mark
  writes what it is into `data-*` attributes of its DOM (an atom its
  original ADF as JSON in `data-adf`, a mention its id and text), and
  the schema's parse rules read them back. A pasted `data-adf` that
  isn't ADF JSON makes no atom.

  Editing tables and panels in place is left for later *(builder's
  call; the rule "never lose content" holds either way)*.
- Typing `@` in the editor opens a user picker and inserts a real ADF
  mention *(builder's call)*.
- Until 2026-12-29 pictures and other files showed as a box reading
  `[image]`, with "Open in Jira", as a webview can't fetch them with the
  sign-in *(builder's call)*. Now the host fetches the pictures
  (**Pictures**, below), and the box is for the other files.

**Tables are drawn (2026-12-14).** *(Sean, on a page whose table showed
as a box reading `[table]`: "confluence page, atm, we do not show table?
what's the [table] in the middle?"; then "yes" to drawing tables
read-only and writing them into the copy as Markdown tables, and "looks
good" to the mockup)* Wherever the part shows Jira or Confluence text (a
ticket's description and comments, a page's body and comments), a table
is drawn as a grid:

- header cells are bold on a faint shade, borders are thin and take the
  text's own colour, and cell text wraps;
- merged cells (colspan, rowspan) are drawn merged;
- a cell is drawn by the same renderer as the rest, so code, links,
  mentions, status, lists and (since 2026-12-29) pictures show in it, and
  what the tab can't draw (a macro) stays a label there;
- a wide table scrolls sideways inside itself.

It is still an atom: nothing in it can be typed in, and a save sends it
back exactly as it was. In an editor it sits in a dashed box and is
moved or deleted as a whole; outside one, its text can be selected and
copied. A link in it works as any other link in the tab.

In the copy, a table is a Markdown table where `[table]` was. Its first
row is the header line, as Markdown has to have one. A cell's lines are
joined by `<br>` and a `|` is written `\|`. Markdown has no merged
cells, so a merged cell's text goes in its first cell and the cells it
covers stay empty. A table with no row that has a cell stays `[table]`.

The builder's calls: the look; tickets as well as pages, as they share
the renderer; selectable text; the dashed box while editing; the copy's
rules above; a colspan capped at 1000 columns and a rowspan at the rows
left. Column widths, cell colours and the number column aren't drawn.
Not in this change: panels, expands, macros, layouts and images (until
**Pictures**, below) stay labels, and a table inside one of them stays
hidden (in the copy a panel still shows its first line, which for one
that starts with a table is its header line). Checked in the adf,
ticket-page and page-page tests.
Not yet seen in VS Code. Built on works3, from local main at `c1abbb4c`;
merged locally into main in `c7fb895a` (2026-12-14) and included
in 1.1.42.

**Pictures (2026-12-29).** *(Sean: "confluence pages in the main window
atm does not show pictures"; then "yes" to building the first list below
for pages, tickets and their comments)* Wherever the part shows Jira or
Confluence text (a ticket's description and comments, a page's body and
comments), a picture is shown where it was a box reading `[image]`. What
he said yes to:

- **Its size** is the one the text gives it, but never more than the
  tab's width.
- **It loads as he scrolls to it.**
- **A click shows it full size,** as in Teams.
- **In an editor** it stays one block that he can move or delete, and a
  save sends it back unchanged, as a table.
- **Other files** (a PDF, a video) stay labels, now with their name:
  `[file: Report.pdf]`. So do diagrams made with a Confluence app, such
  as draw.io, which are macros: `[macro: …]`.
- **The agents' copy** has the file's name, not the picture:
  `[image: sign-in.png]`, and the words under a picture on the next line.

The builder's calls, for the look:

- An empty picture of its size keeps the place until it comes, so that
  nothing moves. It is asked for 200 px before it comes into view.
- It is drawn on white, as most pictures are made for a white page.
- It stands left, right or in the middle, as its author has it, and the
  words under it stand with it. In a list it is at the left, under its
  step, as Confluence has it.
- In a row of files each is 160 px high. One in a line of text is as
  high as the line.
- Full size, it may go on to the tab's right edge from where its text
  begins, also in a list, a quote or a reply. A wider one scrolls
  sideways in its own frame; in a table, with the table. Another click
  has it fit again.
- In an editor a click selects its block, and nothing is shown full size.
- A label says the file's own name. Until that is known it says the words
  the author gave the picture. "Open in Jira" (or "in Confluence") stands
  beside a label only.
- What a label calls a file goes by the ending of its name. One with no
  ending, or one that isn't known, is taken for a picture, as the words
  an author gave it have none. A link to a file in a line is `[file]`
  unless its name says picture, and stays a label, as on the site.

And for what is shown:

- **png, jpeg, gif and webp,** 8 MB each at most, as in Teams. The file's
  first bytes have to say so too. An svg, a bigger file and a picture on
  another web site stay labels.
- **One that can't be read for now** is a label, and is asked for again
  when it next comes into view.
- **After a refused sign-in** nothing is asked for in five minutes, or
  until there is another sign-in, as each refusal has the sign-in renewed.
- **Nothing is kept on disk.** The tab holds the pictures while it is
  open.

**How a picture's file is found.** A text has a picture by an id of
Atlassian's media service, mostly with the file's name beside it. The
bytes are in one of the ticket's own attachments, but Jira's list of them
doesn't have that id. So:

- the one attachment with the picture's name is it;
- when several have the name (each pasted picture is `image.png`), or
  none has, the id is looked for in the address Jira gives for a file's
  bytes. That costs a request for each file, so 20 at most are looked at,
  pictures first.

The name goes first, as it mostly is enough and costs no more requests
*(builder's call)*. So a picture whose own file was deleted from the
ticket shows the one other file of the same name, where there is one.

Atlassian doesn't document that the address has the id: others found it.
Without it such a picture is a label. A page's list has the ids
([420](420-confluence.design.md), "Pictures").

On six real tickets (2026-12-29, reading only) all 15 pictures were
found, ten by their name and five by the id. For 14 of them the address
has the id the text has. For the other one, the only file with its name
has another id, so it shows by its name alone. Whether it is the same
picture hasn't been looked at yet.

**How it is read.** Jira answers a request for a file with an address at
another host, good for a short while and for whoever has it. The sign-in
goes to Jira alone, never to that host; only an `https:` address is
followed; and no error or log line names one. The page gets the picture
as a `data:` URI, the only kind its security policy allows from outside
the extension. Four are read at a time. The sign-in needs nothing new for
tickets (`read:jira-work`); for pages it does (420, "Pictures"). The
diagram is the last one under "Diagrams", below.

**Known limits:**

- What is in a panel, an expand or a column layout isn't drawn, so
  neither are the pictures in it.
- A link or a border the author gave a picture isn't there, and text
  doesn't flow round one that stands left or right.

Checked in the part's tests, in headless Chrome, and in a throwaway VS
Code against a made-up site: reading, editing and saving a page and a
ticket, in the dark and the light theme. Built on tab-pictures, from
local main at `3da718467`; merged locally into main in `3c7e22ef` and
included in 1.1.63.

**Before saving a title, description or comment,** jay re-reads that
one field (or that one comment) and compares it with the value the tab
loaded. If it differs, jay doesn't save. It shows "Changed in Jira since
you opened it", keeps Sean's draft in the editor, and offers Reload.
After a reload, the draft is still there for Sean to re-apply, with the
current Jira text shown beside it. jay never merges on its own.

- Other changes to the ticket don't block the save: someone else's
  comment, a label, or Sean's own transition *(builder's call)*.
- The field is compared after normalizing away what Jira adds when it
  stores ADF, such as `localId`s and empty attributes *(builder's
  call)*. Since 2026-12-24 also what Jira knows of an account mentioned
  (its name), that a numbered list starts at 1, and an empty list, which
  the editor writes for an empty line. A comment with any of these wasn't
  known again after a timeout.
- After any successful write, the tab adopts the value Jira returns as
  its new "loaded" value. If that read-back fails, the tab re-reads
  before the next save.
- **Pickers don't run this check.** Status, assignee, priority, due
  date and labels each set one value, as on the Jira web page.
- Jira can't make the check and the write one step, so an edit that
  lands in the gap between them can still be overwritten. The Jira web
  page has the same gap, and it is accepted *(builder's call)*.

**On failure** *(builder's call)*:

- **A timeout on a write** is checked by re-reading, never by
  resending. If the re-read shows what was sent (after normalizing),
  the write counts as done. For a new comment, jay looks for its own
  text among the latest comments. A status change isn't re-read: it
  shows "Timed out; not confirmed", with Retry.
- **A failed pre-save read** (offline or timeout) means jay doesn't
  save, and shows Retry.
- **401 on a write:** jay refreshes the sign-in once, then shows the
  write as failed, with Retry. A write is never resent automatically.
- **429 or 5xx on a write:** shown as failed, with Retry. 429 says
  when to try again, from `Retry-After`.
- **A new comment sent again** *(2026-12-24)*, by Retry, or by its button
  with the text as it was, is looked for before anything is sent: the
  first try may have gone out and only its answer been lost. One of
  Sean's with the same words, newer than any there was at the first try,
  is that one, and the comment is done. While the comments can't be read,
  nothing is sent and the failure is shown, with Retry. Before this, a
  Retry could post it twice. A text he has typed on since is a new
  comment. The same goes for a comment and a reply on a Confluence page
  (420).
- **400, 403, 404 or 409** show Jira's message.
- The draft is never lost on any failure.

**What the tab never does:** retry a write by itself, or send while a
previous write to the same ticket is still pending.

**Mentions in the page** of Sean are highlighted.

### Quarters

The quarter is matched by settings, because every site tags quarters
differently.

- **`jira.quarter.fiscalYearStart`:** the month the fiscal year starts,
  1–12. The default is 1, the calendar year. The fiscal year is named
  by the calendar year it ends in. For example, with 5, FY27 runs May
  2026 to April 2027, so Q3 FY27 is November 2026 to January 2027.
- **`jira.quarter.patterns`:** a list of templates that mark a ticket
  as in quarter Q of fiscal year Y. A ticket matches if any template
  matches. Each template is either a `label:` template, matched exactly
  against labels, or a `summary:` template, matched as a substring of
  the title. The templates use `{YYYY}`, `{YY}` and `{Q}`.

  The default list covers three common forms: labels such as `FY2027Q3`
  and `FY27-Q3`, and a `[Q3FY27]` title tag. A site may use any of them,
  or all three:

  ```json
  ["label:FY{YYYY}Q{Q}", "label:FY{YY}-Q{Q}", "summary:[Q{Q}FY{YY}]"]
  ```

  So Q3 FY27 matches the label `FY2027Q3`, the label `FY27-Q3`, or a
  title containing `[Q3FY27]`.
- **Only epics are matched.** Tasks and sub-tasks belong to the
  quarter of their epic, whatever their own labels say.
- **"Any quarter"** drops the quarter filter: all epics that aren't
  done, in the project.

The JQL jay sends uses the label templates exactly. It uses the
summary templates as a text search, then confirms them on the client,
because JQL's `~` is fuzzy.

### Periods: quarters, sprints or fix versions

Sean asked for this in the first version (2026-11-19, during the live
check), because other companies plan by sprint rather than by a
quarter label. Sean approved this section, builder's calls
included, on 2026-11-19.

**`jira.period`** chooses what the second picker lists. It holds one of
three values:

| Value | The picker lists | A ticket is in the period when |
|---|---|---|
| `quarter` (default) | the quarters described above, then the current sprints (since 2026-12-23, below) | its epic matches the quarter patterns; for a sprint, as the next row says |
| `sprint` | the project's sprints | the ticket itself is in that sprint (Jira's Sprint field) |
| `fixVersion` | the project's versions | the ticket itself has that fix version |

**The sprint picker** *(builder's calls throughout)*:

- **Which sprints:** the active sprints of the boards that include the
  project, then up to 3 future and 3 recently closed ones. Each is
  labelled with its name and, for future and closed sprints, its state.
- **The default:** the first active sprint, or "Any sprint" when none
  is active. It follows the active sprint as sprints change, the way
  "current quarter" follows the date.
- **"Any sprint"** means `sprint in openSprints()`.
- **Where the list comes from:** Jira's Agile API
  (`/rest/agile/1.0/board?projectKeyOrId=…`, then each board's
  `/sprint`).
- **If that API is refused** (for example, an OAuth sign-in without
  Jira Software scopes), the picker lists the open sprints the
  project's tickets are in, then "Any sprint" (since 2026-12-23,
  below). Only when those can't be read either does it say "Sprints not
  available with this sign-in", and the setting falls back to
  `quarter`. The sprint itself is filtered with plain JQL
  (`sprint = <id>`).

**The version picker** *(builder's calls)*:

- **Which versions:** the project's unreleased versions, in release
  order, then up to 3 recently released ones.
- **The default:** the first unreleased version.
- **"Any version"** means `fixVersion in unreleasedVersions()`.
- **Where the list comes from:** `/rest/api/3/project/<key>/versions`.

**The tree for sprints and versions.** Here the tasks, not the epics,
carry the period, so jay builds the tree upward from them:

- **Members:** jay fetches the tickets in the period, then their
  sub-tasks.
- **Epics:** the parent epic of each member is shown above it, even
  though the epic itself isn't in the period. Members without an epic
  go in a "No epic" group at the end, the open ones first (since
  2026-12-23).
- **Epics as members:** an epic that is itself in the period (a version
  can include epics) is shown with its whole tree, as in quarter mode.
- **Mine and All** work as in quarter mode. Mine keeps the chains that
  hold something of Sean's. All groups epics into Unclaimed and Claimed,
  with "No epic" last.
- **New epics:** the "new epic" event applies only in quarter mode. In
  the other modes it becomes "new in this period": a ticket that wasn't
  in the period at the first load and is now. It is shown bold with a
  "new" marker, but doesn't add to the badge.

**Changing `jira.period`** swaps the picker and reloads the view. Each
mode keeps its own remembered choice.

**The current sprint beside the quarters (2026-12-23).** *("so jira
sidebar, i realize, i just showing a quarter based sprint planned
tickets mostly plus recent. so what i'm missing is different pace like
2 weeks sprint, if the team is using that"; shown in a few lines what
this would be, he said "yes")* Sprints were only a mode of their own,
behind the setting, and it needed Jira Software's scopes: an OAuth
sign-in without them got a note and the quarters. Now:

- **In quarter mode** the picker lists the project's current sprints
  after "Any quarter", by name, under a heading: "Current sprint", or
  "Current sprints" when there are several *(builder's call)*. A quarter
  stays the default. A picked sprint shows the tree described above,
  with its "new in this period" marker. A project whose tickets are in
  no current sprint gets no heading.
- **They are read from the project's tickets,** from Jira's Sprint
  field, which `read:jira-work` is enough for, so nobody signs in again.
  jay finds the field by its type
  (`com.pyxis.greenhopper.jira:gh-sprint`), as a site may have others of
  the same name. It searches the project for `sprint in openSprints()`,
  50 tickets at a time. While Jira has more, it searches again without
  the sprints found (`sprint not in (…)`), so that a sprint with
  hundreds of tickets hides no other; 10 searches at most.
- **Current** means open in Jira and no more than 30 days past its end
  date *(builder's call)*. A sprint nobody closes stays open in Jira for
  years.
- **The tree waits for them only when one is picked.** They are read in
  the background, every 15 minutes and on Refresh, usually with one
  search. When a read fails, the last list serves for 15 minutes more;
  with none, the next poll tries again. One still on its way when the
  sign-in changes is dropped. Where they can't be read, the picker has
  the quarters alone and says nothing *(builder's call)*.
- **A picked sprint is remembered with its board.** When it ends, the
  board's next open sprint takes its place *(builder's call)*. With none
  open, and in a project whose tickets aren't in it, the current quarter
  shows, and the sprint is back as soon as there is one. Another board's
  sprint never takes its place.
- **"No epic" lists its open tickets first,** then the done ones, each
  by key *(builder's call)*. Most of a sprint's tickets may have no
  epic; by key alone, a hundred closed ones stood above the open ones.
- **Mine, where only others have tickets,** says "Nothing of yours here"
  with a "Show all" link, which switches to All as the one beside the
  picker does *(builder's call)*. In another team's sprint, "Nothing here" would
  read as an empty sprint. It holds for every period.

Checked in a throwaway VS Code 1.148, against a made-up Jira that
refuses its boards: the open picker with its heading, a sprint picked
with the keyboard, "Show all", and the open tickets above the done ones.
The searches were tried, read-only, on a real site. Built on
sprint-picker, from local main at `0d8532a0`, merged locally into main
in `a65ba1d0` and included in 1.1.55.

### What catches Sean's eye

Sean approved all of this section on 2026-11-19.

There are three events. Each stays shown until Sean opens the ticket
(since 2026-12-23, also until he clears or answers its row in Needs you:
[note 621](621-needs-you.jira.md#one-alert-2026-12-23)):

- **An @mention of Sean** in a comment or the description, by someone
  else. The ticket pulses, as mentions do in chirp.
- **A new comment on one of his tickets** by someone else. The ticket
  turns bold. "His" means assigned to him.
- **A new epic** in the selected project and quarter. It turns bold
  and is marked "new". Epics that were already there the first time
  jay loaded that project and quarter don't count.

Bold and pulse carry up the tree, so a collapsed epic shows that
something inside it is new. The Activity Bar badge counts mentions
plus new comments; new epics don't add to it.

*2026-12-12:* the badge now counts Needs you instead
([note 621](621-needs-you.jira.md)). The pulse and the bold
are unchanged; they no longer add to it.

"Seen" is kept by jay as the time Sean last looked at each ticket,
because Jira has no read state. It is stored in `~/.local/share/agentic-works/jira/seen.json`
*(builder's call)*. Since 2026-12-26 it is the time at Jira, whatever
this computer's clock says ("Polling", below).

A ticket counts as seen when its tab:

- opens and renders;
- is focused again;
- re-renders with new content while it's the visible tab in the
  focused window.

That last case works the way chirp marks a chat read while it's in
front *(builder's call)*. A tab that fails to load doesn't count.
Which window is the focused one goes by VS Code and, since 2026-12-30,
by the keyboard in one of Agentic Works' pages too ([note
150](150-window.in-front-and-keyboard.md)). A click elsewhere in the
window isn't enough.

**Scope** *(builder's call)*: jay notices these events on the tickets
it polls. That means the tree for the selected project and period,
plus any open tabs, plus tickets assigned to Sean anywhere on the site
(for new comments). An @mention on a ticket outside all three is not
seen. That limit is stated in the README. It holds for the pulse, the
bold and "new"; Needs you has polls of its own, which see the whole
site (since 1.1.41: [note 621](621-needs-you.jira.md)).

## How the agent knows the ticket in front

Each open ticket tab has a plain-text file, `~/.cache/agentic-works/copies/jira/issues/<KEY>.jira`.
The agent sees it as the active file, the way it sees chirp's `.teams`
files (Sean).

- `~/.cache/agentic-works/current.jira` holds the ticket most recently in front in any
  window. Only the window where it's in front writes it, as in chirp.
  It carries a time line, `# Brought to the front: 2026-12-02T22:03:05Z`
  (UTC), after its three header lines, so an agent holding several
  "current" copies (Jira, Repos, Teams) takes the latest. It is stamped
  whenever the copy is made for the ticket in front: a tab made active, a
  ticket loaded in front, or the window getting its focus back. A rewrite
  of the same ticket (a reload behind another tab) keeps the line already
  there. A copy from an older version has no line; a rewrite keeps none,
  and the next bringing to the front stamps one *(my call)*.
- A `jay.activeIssueFile` command returns the path of the ticket in
  front in this window, or nothing when no jay tab is in front, so
  perch falls back to its usual context.
- **perch calls that command** from `ideContext()`, as it does for
  chirp. That change was made in perch as part of this build
  *(builder's call; chirp did the same)*.
- Two more commands, also hidden from the palette, are for other
  extensions. `jay.openTicket(key)` uppercases and trims the key,
  checks it against the ticket-key pattern and opens it exactly as a
  sidebar click does (so `jira.ticketView` and the Atlassian/jay-tab
  fallback apply); it returns `true`, or `false` for a bad key or when
  signed out. `jay.projectKeys()` returns the project keys jay has
  loaded for this sign-in (the remembered list while it matches), or
  `[]` when signed out. perch used them to link ticket keys in Claude's
  replies; since 2026-12-17 the other parts that link them ask
  `jay.linkRules()`, which carries the same keys, and open one with
  `jay.openTicket` (420, "Links into jay").
- **Agentic Works installs a skill; for Cursor's own agent, add this line.**
  jay never writes `~/.claude/CLAUDE.md`. The README gives the line:

  ```
  - Jira: when I say "this ticket", "this issue" or "the epic" without a key, read ~/.cache/agentic-works/current.jira (written by jay); change Jira only when I say so, with the Jira MCP server and the keys in it.
  ```

**Agents other than perch** rely on the skill (since 1.1.33: Claude
Code's panel and CLI, and Codex, [note
250](250-skills.agent-instructions.md)) or on that rule line, as with
chirp. Where the line goes depends on the agent:

- The Claude Code panel and CLI, in VS Code or Cursor, read it from
  `~/.claude/CLAUDE.md`, where there is no skill.
- Cursor's own agent needs the same line in Cursor Settings → Rules →
  User Rules.

The ticket tab is a webview, as chirp's conversation tab is, so
without perch no agent sees it as the active file.

**Custom-editor experiment (Sean, 2026-11-19).** This was an early
throwaway spike, before the ticket tab was built. It tested whether
making the ticket tab a `CustomEditorProvider` for
`~/.cache/agentic-works/copies/jira/issues/<KEY>.jira`, so the tab is backed by that file, lets
agents see the ticket as the active file with no rule line.

**Result, 2026-11-19, checked live with Sean in VS Code:**

- **The Claude Code panel: no.** With the custom-editor tab for
  `DEMO-1.jira` in front, it reported no open file and no open-file
  notice.
- **perch: no.** It tracks only text editors.
- **Cursor: not checked.** It runs the same Claude Code extension.

**Decision: the ticket tab stays a webview panel,** as chirp's does.
Agents other than perch rely on the rule line.

One thing learned for perch: a custom-editor tab exposes its file
through `TabInputCustom.uri`, so perch could report any such tab
without a command. jay keeps webview panels, so perch still uses
`jay.activeIssueFile`.

What the file holds *(builder's call, recommended to Sean, who
agreed)*:

- **A header:** `# Jira <type> <KEY>: <title>`, the URL, and a line
  saying the file is written by jay, with a pointer to the Jira MCP
  server for anything more.
- **The ticket in full:** status, assignee, reporter, priority, due
  date, labels, created and updated times, the description as plain
  text, and the comments with author and time. Comments are capped at
  the newest 50, with a line saying how many are left out.
- **Its place in the tree,** one line per ticket (key, status,
  assignee, title):
  - the parent chain up to the epic;
  - its children;
  - its siblings.
- **An epic's file** lists its whole tree (tasks and sub-tasks), one
  line each.
- **The full text of other tickets is not included.** Claude reads
  their own files or fetches them by key. That keeps the file small and
  correct.

Plain text from ADF: headings as `#` lines, lists as `-`, code as
indented blocks, mentions as `@Name`, tables as Markdown tables (since
2026-12-14, **Tables are drawn** above), pictures and other files by
their names, `[image: sign-in.png]` or `[file: Report.pdf]` (since
2026-12-29, **Pictures** above; `[image]` before), and other atom nodes
as a short `[panel: …]`. What the secret check's rules find in the text
(a key, a token, a password) is hidden in the file, not in the tab
(since 1.1.42: [note 721](721-secrets.copies.md)).

The files are written atomically, with directories mode 700 and files
mode 600, using chirp's `mirror.js`.

- When a tab closes, its file is removed, unless another window's tab
  still shows the ticket (since 1.1.42: [note
  721](721-secrets.copies.md)). `current.jira` is kept.
- Switching jay off in Agentic Works deletes `current.jira` (and
  `current.confluence`), once the tabs have closed, so no closing tab
  makes another ticket current afterwards *(my call)*. A window closing
  keeps them.
- `jira.agentFiles: false` turns the files off and deletes them.
- Sign Out deletes the copies (`~/.cache/agentic-works/copies/jira`),
  the current files and `seen.json`; nothing else in the shared
  `~/.cache/agentic-works`. Since 1.1.41 it empties Needs you's records
  too ([note 621](621-needs-you.jira.md)). Other windows sign out
  too: they notice the secrets going, or the shared signed-out flag at
  their next poll, and stop, close their tabs and forget what they hold.

## Signing in

jay supports two ways to sign in (Sean): an API token, or a token file
another tool keeps. The token file can be in either of two formats.
The sidebar shows which one is in use, since 2026-12-25 when Sean hovers
his address at its top: "Signed in as … (API token)" or "(token file)".

**1. API token, for everyone.**

- A form in the Jira view, which the **Jira: Sign In** command goes to,
  asks for the site URL (for example `https://example.atlassian.net`),
  the email, and an Atlassian API token (until 0.3.6, input boxes at the
  top of the window did).
- The token and email go in the editor's secret storage. The site URL
  goes in the `jira.site` setting.
- Calls go to `<site>/rest/api/3/…` with basic auth.
- A 401 here means the token was revoked or has expired. jay stops
  polling and the sidebar says "API token rejected: Jira: Sign In
  again". Nothing is retried *(builder's call)*.

**2. A token file: OAuth credentials.**

- The `jira.signIn.tokenFile` setting points at an OAuth credentials
  file written by a separate login tool, for example
  `~/.jira/credentials.json`. When it is set, it takes precedence over
  an API token.
- jay reads `access_token`, `cloud_id` and `jira_url` from it. Calls go
  to `https://api.atlassian.com/ex/jira/<cloud_id>/rest/api/3/…` with
  the bearer token. Browse links use `jira_url`.
- **jay never writes the file.** When the access token is within a few
  minutes of expiring (read from the JWT `exp`), or a call returns 401,
  jay runs the command in `jira.signIn.refreshCommand`, for example
  `your-login --refresh`, then re-reads the file.
  - At most one refresh runs at a time across jay's windows *(builder's
    call: a lock under `~/.local/share/agentic-works/jira`)*.
  - The command does the locking against other tools itself.
  - jay runs it with no terminal and stdin closed, and kills it after
    60 seconds, so a login tool that wants an interactive login can't
    hang *(builder's call)*.
  - jay goes by the command's exit code. If it exits 0 but the token in
    the file is still near expiry, jay uses that token until a call
    fails, rather than re-running the command on every call.
- jay also re-reads the file whenever it changes on disk, so a login
  from a terminal is picked up within a few seconds.
  Because file watching is unreliable outside the workspace and over
  remote connections, jay also checks the file's modification time
  every 30 seconds while signed out because of it.
- **If the refresh command fails, or isn't set and the token has
  expired,** jay stops polling. The sidebar shows "Sign in again with
  the tool that writes the token file", and jay watches the file.
- **The view's Sign In button** tries the file first: it renews the
  token when that is due, and asks Jira whose sign-in it is. The view
  shows that jay is starting meanwhile. When the user has to sign in,
  the button clears a Sign Out made in the view and runs the sign-in of
  the tool that writes the file, through Agentic Works
  (`agenticWorks.jiraSignIn`). The view says why until the file has the
  new sign-in. With a token to use, or when jay is only offline, the
  tool isn't run. *(Sean, 2026-12-27: until then this was so only for a
  file that Agentic Works keeps, and any other was just read again)*
  - The command Jira: Sign In only tries the file, and never runs the
    tool: Agentic Works falls back to that command where it knows no
    tool for the file, and the two would call each other for ever.
  - A Sign In that fails says what the view says. Until 2026-12-27 it
    said "the email or API token was rejected", though an OAuth file has
    neither.
- **A file that Agentic Works keeps** (2026-12-27, [note
  140](140-sign-ins.kept-in-vs-code.md)). Its long-lived token is in VS
  Code's storage. In its place the file has `kept_by`: the `app` that
  keeps it, and the `id` of that storage. A file with both its tokens
  isn't kept, whatever else is in it.
  - jay never runs the command for such a file. At the same moments it
    asks Agentic Works' keeper to renew it (the service `signIns`),
    naming the token that got a 401, and then re-reads the file. The
    token ends when the file's `expires_at` says, or else the JWT's
    `exp`.
  - Calls that need a token at the same time share one question. jay
    never asks while it holds its own lock, which the keeper takes too.
  - A token that hasn't ended is used, unless Jira refused it. When
    there is none to use and the sign-in can't be renewed just now, as
    with no network, jay is offline and goes on trying; it doesn't sign
    out.
  - When another VS Code keeps the file, jay re-reads it once a second,
    for 20 seconds at most, as that one may be renewing it.
  - Sign In has the keeper try at once, and so do Refresh and the
    Connections page's Check all while signed out. The view shows that
    jay is starting until it has answered. When there is no token to
    use then, jay stays signed out and says why at once: it waits for
    no other VS Code, and no call asks again.
  - After a try that failed, as with no network, the keeper waits a
    while, and jay's own looks wait with it. Refresh and Check all
    while signed in have it try at once, so that a press helps as soon
    as the network is back. They ask it only when the token has ended
    or has 4 minutes left at most: with a good one nothing waits for
    the keeper. When there is none to use, the looks that follow find
    out why, and the view says it then.
  - The view's Sign In button goes on from there as with any other file:
    when the user has to sign in, it runs the tool's own sign-in.
  - A new sign-in that the tool writes counts at once, also while the
    keeper is still asked. A file that still has its `kept_by` is then
    the keeper's own write, and starts nothing anew.
  - A call can be refused late, when its token has been renewed for
    another call. The keeper is asked about the token that call was sent
    with, not the one in use by then, and the call goes again with the
    new one.
  - A fault of the keeper's own counts as offline. jay's log has a line
    for it, with its code or name and what was asked: one for each new
    fault, not one at every poll.
  - When there is no token to be had, the sidebar says why, and so does
    a Sign In that fails:
    - "Your sign-in is in the computer's keyring, which is closed.
      Restart VS Code and enter the keyring's password, or sign in
      again."
    - "Your sign-in is in VS Code's storage, which can't be read.
      Restart VS Code, or sign in again."
    - "This sign-in is kept by another VS Code on this computer (Acme
      Works). Open that one, or sign in here."
- **Why jay has no OAuth app of its own:** Atlassian's token endpoint
  asks for the app's client secret to refresh, even with PKCE. A public
  extension can't keep a secret, so jay leaves refreshing to the
  command.

**3. A token file: a jira-mcp wrapper or env file (Sean, 2026-11-19,
during the live check).** Many people already run a Jira MCP server
from a jira-mcp wrapper script that holds `JIRA_URL`, `JIRA_USERNAME`
and `JIRA_API_TOKEN` in plain text. Setting `jira.signIn.tokenFile` to
that file signs jay in from it, with nothing copied:

- **Detecting the format:** a file whose first non-blank character is
  `{` is the OAuth JSON above. Any other file is read as lines of
  `NAME=value`, with an optional leading `export` and optional single
  or double quotes.
- **Reading it:** jay reads `JIRA_URL`, `JIRA_USERNAME` and
  `JIRA_API_TOKEN` from those lines. It never runs the file. Calls go
  to `JIRA_URL/rest/api/3/…` with basic auth, as with an API token, and
  browse links use `JIRA_URL`.
- **Changes:** jay re-reads the file when it changes on disk, so a
  rotated token is picked up within seconds.
- **The refresh command doesn't apply,** since a basic-auth API token
  doesn't expire like an OAuth one. A 401, or a file missing one of the
  three names, stops polling, and the sidebar says "Update the Jira API
  token in <file>".
- **jay never writes the file,** and never logs or shows the token.

With `jira.signIn.tokenFile` set, **Jira: Sign In** only re-reads the
file; it doesn't ask for an API token. To switch to an API token, clear
the setting first.

## Polling

jay uses chirp's `poller.js`. Polls never overlap, run 4× slower when
the window isn't focused, and back off on 429 and 503, honoring
`Retry-After`: they wait the longer of it and the backoff (5 s,
doubling to 5 minutes), so a `Retry-After` of 0 doesn't poll at once.
They back off the same way while Jira can't be reached.

How a poll ends counts only for the sign-in it began under, on
Confluence's side too (since 2026-12-23). What an older sign-in is
refused late, or fails to read, whoever asked (a poll, an open tab, Needs
you, the Connections page), says nothing about the new one. Before, it
could sign Sean out of that one as well. A ticket or page that was still
loading then loads again by itself, with the new sign-in, while its tab
is open; a page says so when that sign-in has no Confluence, and only
waits while there is none. A change the older one is refused fails with
"You signed in again meanwhile; try again", and Retry sends it with the
new sign-in; one that got no answer says that instead, since it may have
been saved. The new sign-in's own poll starts as soon as the older one
ends (a request gives up after 30 seconds); before, it waited its whole
interval more, so the tree could say "Loading…" for a minute.

Intervals *(builder's call)*:

- **Tree changes:** every 60 seconds while focused. It runs one JQL
  search for tickets in the view's project updated since the last poll,
  then fetches comments only for tickets whose `updated` moved.
- **Open tabs:** the visible tab is checked every 30 seconds. A change
  re-renders it, unless an edit is in progress; then it shows "This
  ticket changed in Jira since it was loaded. Your edits are kept.",
  with Reload, instead.
- **Sean's tickets anywhere,** for new comments: every 5 minutes.
- **Assigned to me and Filed by me** (since 2026-12-23): an open one
  every 60 seconds, as the tree, and at once when he opens it, clicks
  More or Refresh, or comes back to the window. A shut one never.
- **Needs you** (since 1.1.41, [note 621](621-needs-you.jira.md)): every
  2 minutes, and every 15 minutes a sweep of its rows.

Changing the project, period or Mine/All loads that view from the
cache, then refreshes it in full.

**What is set against Jira's times goes by the time at Jira**
(2026-12-26, my call), as its answers tell it (`src/serverClock.js`):
Needs you ([note 621](621-needs-you.jira.md#checking-my-calls)), "seen",
Mentions, the search for Sean's tickets, and whether a comment whose
answer was lost is there. What only counts time between two moments here
stays on this computer's clock: when the tree was last loaded, how old
its lists are, the counts, and the time lines in the agent's files. Set
that clock back, and such a moment is later than now. The tree and Sean's
tickets then asked for what had changed in the last minus so many
minutes, until the clock had caught up. Now a tree loaded later than now
is loaded in full. The search for Sean's tickets counts its minutes
before its own answer tells the time; when that shows that the clock was
changed, the next one goes back to the same moment again. The list of
sprints and versions (15 minutes) and the copy of a ticket open in
Atlassian's view (30 seconds) are still not read again until the clock
has caught up.

## Settings

They were `jay.*` until 2026-11-23 ([note 101](101-agentic-works.md),
*Renamed parts and settings*).

| Setting | Default | Purpose |
|---|---|---|
| `jira.site` | (empty) | Jira Cloud site URL, for API-token sign-in |
| `jira.signIn.tokenFile` | (empty) | Token-file sign-in (OAuth JSON, or a jira-mcp wrapper or env file); takes precedence when set |
| `jira.signIn.refreshCommand` | (empty) | Command that refreshes an OAuth token file |
| `jira.period` | `quarter` | What the second picker lists: `quarter` (quarters, then the current sprints), `sprint` or `fixVersion` |
| `jira.quarter.fiscalYearStart` | 1 | Fiscal year start month |
| `jira.quarter.patterns` | the three templates above | How epics mark their quarter |
| `jira.placeholderAssignees` | `[]` | Display names or account ids that count as unclaimed |
| `jira.columns` | `["key","summary","status"]` | Tree, folder and search-result columns, in order: key, summary, assignee, status, type, priority, due, labels, estimate |
| `jira.ticketView` | `"jay"` | `"atlassian"`: open tickets in the Atlassian extension's page, falling back to jay's own tab; `"jay"`: jay's own tab |
| `jira.agentFiles` | true | Write `~/.cache/agentic-works/copies/jira/issues/*.jira` and `current.jira` |

`jira.site`, `jira.signIn.tokenFile` and `jira.signIn.refreshCommand`
are read only from your user settings (or the remote's settings in a
remote window; no `machine` scope, which remote windows would ignore),
so a repo's workspace settings can't send the token elsewhere or pick a
command to run.

## Diagrams

Opening a ticket and asking Claude about it:

```
 Sean        jay sidebar      jay host               Jira REST          agent files         perch / Claude    Jira MCP
  |               |               |                       |                    |                    |               |
  |-- click ----->|               |                       |                    |                    |               |
  |               |-- open(KEY) ->|                       |                    |                    |               |
  |               |               | [tab open: focus it; stop]                 |                    |               |
  |               |               |-- GET issue + comments ->|                 |                    |               |
  |               |               |<-- issue (ADF) --------|                    |                    |               |
  |               |               | [neighbours not in tree: GET parent chain, children, siblings]   |               |
  |               |               | [GET fails: tab shows error + Reload; no copy, no seen; stop]                    |
  |<-- tab KEY ---|---------------|                       |                    |                    |               |
  |               |               |-- write KEY.jira (temp+rename) ----------->|                    |               |
  |               |               | [tab in front in focused window: write current.jira too]       |               |
  |               |               |-- record seen(KEY) ----------------------->|                    |               |
  |               |<-- clear bold/pulse for KEY                                |                    |               |
  |-- "can I finish this by Dec?" ---------------------------------------------------------------->|               |
  |               |               |<-- jay.activeIssueFile (perch) -----------------------------------|              |
  |               |               |-- path of KEY.jira ------------------------------------------------>|              |
  |               |               |                       |                    |<-- read KEY.jira --|               |
  |               |               |                       |                    |   [needs another ticket] -- get -->|
  |<-- answer --------------------------------------------------------------------------------------|               |
```

Saving a description edit:

```
 Sean          ticket tab           jay host                   Jira REST
  |-- edit, Save -->|                    |                           |
  |                 |-- save(ADF, loadedDescription) ->|             |
  |                 |                    | [a write to KEY pending: refuse; button disabled]
  |                 |<-- pending --------|                           |
  |                 |                    |-- GET issue?fields=description ->|
  |                 |                    |   [fails/timeout: error + Retry; nothing sent]
  |                 |                    |<-- description -----------|
  |                 |                    | [normalized != loadedDescription]
  |                 |<-- "Changed in Jira since you opened it"; draft kept; Reload
  |                 |                    | [unchanged]               |
  |                 |                    |-- PUT issue {description: ADF} ->|
  |                 |                    |   [204]                   |
  |                 |                    |-- GET issue ------------->|
  |                 |                    |   [fails: mark tab "re-read before next save"]
  |                 |                    |-- rewrite KEY.jira (and current.jira if in front)
  |                 |<-- render saved; new loadedDescription         |
  |                 |                    |   [timeout]               |
  |                 |                    |-- GET issue?fields=description ->|
  |                 |                    |   [normalized == sent: treat as saved]
  |                 |<-- else: error + Retry; draft kept (no automatic resend)
  |                 |                    |   [401: refresh sign-in once; show failed + Retry]
  |                 |                    |   [400/403/404/409: Jira's message] [429/5xx: failed + Retry]
  |                 |<-- draft kept in every failure                 |
```

A call with an OAuth token file when the token is expiring, and when
the login is gone:

```
 jay host                 credentials.json        refresh command (your-login --refresh)    Atlassian
   |-- read ----------------->|                            |                                   |
   |<-- exp within 4 min -----|                            |                                   |
   |-- run (one at a time) -------------------------------->|                                   |
   |                          |<-- lock, reread -----------|                                   |
   |                          |   [already fresh: exit 0]  |                                   |
   |                          |                            |-- refresh_token grant (+secret) ->|
   |                          |                            |<-- new access + refresh ----------|
   |                          |<-- write (temp+rename, 600)|                                   |
   |<-- exit 0 ---------------------------------------------|                                   |
   |-- reread --------------->|                            |                                   |
   |-- GET /ex/jira/<cloud_id>/rest/api/3/… with bearer --------------------------------------->|
   |   [401: run refresh once, retry the GET once; a second 401 = login gone]                   |
   |   [exit 0 but file's token still expiring: use it; don't re-run until it fails]           |
   |   [command runs over 60 s: kill it; treat as failed]                                      |
   |   [command exits non-zero, or not set and token expired]                                  |
   |-- sidebar: "Sign in again with the tool that writes the token file"; stop polling; watch   |
   |   [file changes: reread, resume]                       |                                   |
```

The 401 retry applies only to reads. A write that gets a 401 is shown
as failed, with Retry, after the refresh.

A picture in a ticket's or a page's text, as it comes into view
(**Pictures**, above):

```
 tab's page              jay host                       Jira or Confluence         host with the files
  | [an empty picture is in its place]                           |                          |
  |-- picture(id, name) ->|                                      |                          |
  |                       | [a sign-in refused in the last 5 min: "again"; stop]            |
  |                       |-- GET the item's attachments (once) >|                          |
  |                       |<-- name, type, size of each ---------|                          |
  |                       | [a ticket, and the name is no one file's alone:                 |
  |                       |  GET each file's address, match the id]                         |
  |                       | [none is it, no picture, over 8 MB: null, its name; stop]       |
  |                       |-- GET its bytes, with the sign-in -->|                          |
  |                       |   [401: refresh once, retry once;    |                          |
  |                       |    a second 401 is a refusal: "again"]                          |
  |                       |<-- an address at another host -------|                          |
  |                       |-- GET that address, without the sign-in ----------------------->|
  |                       |<-- the bytes, 8 MB at most -------------------------------------|
  |                       | [they don't begin as a png, jpeg, gif or webp: null, its name]  |
  |                       | [offline, a timeout, another error: "again"]                    |
  |<-- the answer --------|                                      |                          |
  | [a data: URI: the picture is shown]                          |                          |
  | [null: its label]     |                                      |                          |
  | ["again": its label, and asked for anew when it is next in view]                        |
```

## How it is built

The model is chirp's design note ([310](310-teams.design.md)),
especially "How it is built", "Builder's decisions", "Rulings during
the build" and "Changes from the final review". jay follows it:

- Plain CommonJS, no bundler, no runtime dependencies (except the
  ProseMirror file above).
- `src/*.js` for the host and `media/*.js` for the page scripts.
- `node:test` plus jsdom for tests, with no network and no real token
  in any test.
- A Makefile like chirp's, with `deps check test install uninstall
  package install-vsix login publish clean`, plus `vendor` for the
  ProseMirror bundle. The Marketplace token is `~/.ssh/azure-dev.pat`.
- Publisher `seanahn`, MIT license, `engines.vscode` like chirp's.

**Copied from chirp and adapted:**

- `src/poller.js`;
- `src/mirror.js` (`~/.cache/agentic-works/copies/jira`, `.jira` files, `current.jira`);
- the sidebar webview pattern;
- not the allowlist HTML sanitizer: jay reads text as ADF, and renders
  nothing as HTML;
- `test/vscodeStub.js`;
- the agent-file command and the token-file watching.

**New:**

- the Jira REST client (both sign-ins, one interface);
- the tree model (queries, Mine/All, chains, grouping, quarters and
  other periods);
- the ADF ⇄ ProseMirror schema and the ADF → plain-text writer;
- the ticket tab and its editing;
- the seen and events state.

**The modules:** `api.js` (Jira calls), `http.js` (requests, the 401
rule), `poller.js` (polling, back-off), `auth.js` (API token, OAuth
token file, env file), `loader.js` (loads and caches a view), `tree.js`
(Mine/All, chains, groups), `quarters.js` and `periods.js`, `adf.js`
(ADF to plain text and normalizing), `writes.js` (each edit, its check
and its failure handling), `events.js` (seen and events), `mirror.js`
(agent files), `ticket.js` and `sidebar.js` (the two webviews' hosts),
and `extension.js` (wiring and polling). Page scripts are
`media/sidebar.js`, `media/ticket.js`, `media/ticketEditor.js` and
`media/adfPm.js`. Added since: `folders.js` (Assigned to me and Filed by
me), `atlassian.js` (the Atlassian extension's view), `savedTabs.js` and
`itemTabs.js`, with `media/keptPage.js` (the open tabs, kept;
[320](320-email.design.md)), `front.js` and
`frontTime.js` (the ticket in front, and since when), `openChat.js`
and `chatIcon.js` ([224](224-tab.open-chat.md)), `jiraLinks.js`
([411](411-jira.links.md)), `needsYou.js`, `needsCheck.js` and
`needsStore.js` ([621](621-needs-you.jira.md)), `serverClock.js` (the
time at Jira: "Polling", above), `counts.js`
([610](610-needs-you.rules.md)), `secretCheck.js`, `secretHide.js` and
`copiesOpen.js` ([721](721-secrets.copies.md)), `settingsCarryOver.js`
and `sideBarTell.js` ([101](101-agentic-works.md)), `pictures.js` and
`mediaLabel.js`, with `media/pictures.js` ("Pictures", above), and
Confluence's ([420](420-confluence.design.md)).

**Facts checked during the build:**

- JQL search on Cloud is `POST /rest/api/3/search/jql` with
  `nextPageToken`. The old `/rest/api/3/search` is being retired.
- `parent` covers both epic → task and task → sub-task.
- The assignee picker uses `/rest/api/3/user/assignable/search`, and
  @mentions use `/rest/api/3/user/search`.
- An OAuth sign-in needs `read:jira-work read:jira-user write:jira-work
  offline_access` for jay to read, comment, edit and transition.

## Builder's decisions from the plan

Made while writing the plan:

- **The tree in Mine:** an epic that's included always shows its whole
  tree. That includes others' tasks under it, not only the chain down to
  Sean's item.
- **Tickets with no epic** in the quarter aren't shown, in Mine or All.
  (In sprint and version modes they go under "No epic".)
- **One load serves both modes.** jay loads the project and period
  once, and Mine is computed from it, so switching modes is instant.
- **Ordering:** epics by due date (none last), then key, newest first.
  Children by key; under "No epic", the open ones first (since
  2026-12-23).
- **Incremental refresh:** `updated >= "-<minutes since last + 2>m"`
  in the project. A full reload runs every 15 minutes to catch
  deletions and moves, and (since 2026-12-26) once this computer's clock
  was put back to before the last one.
- **Comments** are fetched only for tickets whose `updated` moved.
- **Token-file refresh:**
  - jay refreshes 240 seconds before expiry, under the 300 a typical
    jira-mcp refresh uses, so a freshly refreshed token never looks
    "expiring" to jay;
  - the cross-window lock is `~/.local/share/agentic-works/jira/refresh.lock`,
    with locks older than 90 seconds treated as stale; while an older
    version's folder is there, its `refresh.lock` is held too (taken, never
    made), so an older window and this one don't refresh at once;
  - the command is killed after 60 seconds.
- **A timed-out new comment** counts as saved if a comment by Sean,
  created within 5 minutes and with the same body (under `sameAdf`),
  is found. Since 2026-12-26 those are 5 minutes at Jira: by a clock
  further off than that, the comment was there and wasn't found.
- **A description mention** is an event only when the description goes
  from not mentioning Sean to mentioning him.
- **The baseline:** a ticket's first observation is its "seen" time,
  so old comments never light up.
- **Building the ProseMirror bundle:** esbuild is a dev-only
  dependency, used only by `make vendor`. The extension code is never
  bundled.
- **The agent file format** is as described in "How the agent knows
  the ticket in front".

### Rulings during the build

Questions that came up while building, and how they were settled:

- **devDependencies appear when first used.** jsdom came with the
  first tests; esbuild and the pinned ProseMirror packages came with
  the editor bundle.
- **"Any quarter" is a value of its own.** The quarter functions accept
  `'any'`: the JQL gets no quarter clause, and every epic matches.
- **The custom-editor check skipped Cursor.** The Claude Code panel in
  VS Code said no, and Cursor runs the same extension, so the tab stays
  a webview. If Cursor's own agent would have seen the file, that
  rule-line-free use is lost; a later custom-editor port is still
  possible.
- **A failed refresh carries its reason.** When a token-file refresh
  fails, the sign-in throws "sign in needed" rather than quietly saying
  no, so the sidebar can say why. The request layer lets it through.
- **A file change doesn't re-run the refresh command.** After the
  command exits 0 with a still-expiring token, only a 401 runs it
  again, as the design says. A stuck token waits for the next 401.
- **Search is a read.** It is a POST, but it only reads, so it is
  marked as a read and gets the one 401 retry. Writes are never marked
  that way.
- **"Seen" is shared through the file.** A ticket marked seen in one
  window is seen by others once that window saves `seen.json`, which
  it does right away. The cost is a brief re-light in another window
  if a save is delayed.
- **The bundle carries its license.** The esbuild command adds an MIT
  banner, and `THIRD_PARTY_LICENSES.md` ships in the .vsix, because MIT
  requires the notice in shipped copies and esbuild's legal-comments
  option kept nothing.
- **`localId`s are fixed when saving.** When the editor's document is
  turned back into ADF, duplicate `localId`s get fresh ones (the first
  keeps its id), and new task lists and items get ids. This is
  deterministic and testable, unlike a ProseMirror plugin. A pasted
  block's `localId` changes on save, which is harmless.
- **The title is a plain text box,** not ProseMirror. Jira's summary
  is plain text, and marks there couldn't be saved.
- **An unfocused window may still refresh `current.jira`** for the same
  ticket. It is still that window's last ticket in front, and the
  content is only newer. Another window's later ticket is protected.
- **Reload after a conflict** re-bases only the draft whose save hit
  the conflict, and shows the current Jira text beside the kept draft.
  The "Updated in Jira" banner's Reload re-bases no draft. Nothing
  overwrites text Sean hasn't seen.
- **The poll for Sean's tickets looks back to its last success,** plus
  a minute (at most 7 days; 6 minutes on the first run), instead of a
  fixed 6 minutes. A fixed window dropped about 14 minutes on each
  unfocused cycle.
- **With a token file set, Jira: Sign In only re-reads the file.** The
  file wins anyway. Someone who wants an API token clears the setting
  first.
- **Full loads also fetch descriptions,** so each ticket's "mentions
  Sean" state is set at its baseline and only a new mention counts.
  The cache file leaves descriptions out. The cost is larger full loads
  every 15 minutes.
- **Cache files are owned by the account that wrote them.** The loader
  returns nothing for another account's file. This replaced a "no
  cache" flag and keeps another account's tickets from showing. Older
  cache files without an owner are ignored once and reloaded.

## Shipping

Since 2026-11-23 jay ships in Agentic Works, from its repo and in its
releases ([note 101](101-agentic-works.md)). This is how it shipped as
an extension of its own:

- **Repo:** `github.com/seanahn/jay`, with commits as `Sean Ahn`.
  - Push with `GH_TOKEN=$(gh auth token --user seanahn)`.
  - Before anything goes public, scan the files and history for company
    names, colleagues' names and real ids.
  - Tests and README use made-up sites, keys and names.
- **Marketplace:** `seanahn.jay`, published with `make publish`.
- **Cursor:** not on Open VSX yet; install the .vsix by hand.

## Builder's calls (for Sean to check)

- Non-goals: boards, saved filters, JQL box, recent tickets,
  Server/DC, multiple sites.
- All view grouped into Unclaimed and Claimed.
- Quarter picker range, project picker behavior, choices remembered.
- Search box can open a key that isn't in the tree.
- "Assign to me" button; picking a field value sends it; status via
  transitions only; transition screens send you to Jira.
- Rich content jay can't edit (tables, panels, media) is kept intact
  as a block you can move or delete, but not edit inside.
- @ in the editor inserts a real mention; images show as placeholders
  (until 2026-12-29: "Pictures", above).
- Quarter settings and their defaults; only epics carry the quarter.
- Sprint and version pickers: which ones are listed, the defaults, and
  the fall-back to quarters.
- Event scope: tree, open tabs, and Sean's tickets anywhere.
- Seen state in `~/.local/share/agentic-works/jira/seen.json`.
- Agent file contents, the 50-comment cap, the CLAUDE.md line.
- Poll intervals.
- jay never writes a token file; an OAuth file is refreshed by a
  command Sean configures.
- The conflict check compares only the field being saved; pickers send
  without a check; the small race with Jira is accepted.
- Focusing a tab, or new content in the visible tab, counts as seen.
- Failure handling for writes, 401s and the refresh command.
- The perch change is in scope; Sean adds the CLAUDE.md line himself.

## The side bar's view at a start (2026-12-15)

`jay.sidebar` is registered through `toldSideBar` (`src/sideBarTell.js`, Agentic Works' own copied byte for byte), so
it tells Agentic Works when it shows or hides, and a start that opens the Explorer opens it again (note
101, *The side bar's view at a start*). On its own, without that service, the provider is registered as it is.
