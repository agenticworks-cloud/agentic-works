# 128 — Teams: today's calendar in the sidebar, the week and month in a tab

Back to [101](101-agentic-works.md).

A design, 2026-12-17, from a conversation with Sean on works2; he approved it the same day, my calls included ("looks
good. remove Still today,"). Built on works2 the same day, from `9e50e986` (the approved design) to the commit that
removed the plan, run subagent-driven: a fresh implementer and a reviewer for each task, then a review of the whole
branch and one wave of its fixes. What Sean said or agreed is marked *(Sean)*; what I decided is marked *(my call)*.
The Teams part's own design is [its note 101](../../parts/teams/docs/notes/101-design.md), its sign-in [its note
201](../../parts/teams/docs/notes/201-sign-in.md), and its README, which says what was built, is
[here](../../parts/teams/README.md#the-calendar); Email's mail permission, which the calendar's follows, is in
[note 117](117-email.md), *Signing in*. The calls made while planning the build are in
[Settled while planning](#settled-while-planning-2026-12-17), and those made while building it in
[Settled while building](#settled-while-building-2026-12-17).

**Built.** The plan was `docs/superpowers/plans/2026-12-17-teams-calendar.md`; the last commit that has it is
`30941c71` (`git show 30941c71:docs/superpowers/plans/2026-12-17-teams-calendar.md`). There is no PR: works2 was merged
locally into main in `32d0d1ff` and included in 1.1.46. A mutation check at the merge found six of its rules untested
(Week ↗ before access, the `12 PM` hour label, Allow mail keeping `Calendars.Read`, the editor's quiet token check with
the setting off, a sign-in after a 403, Join only with a join link); their tests were added on main the same day.

## Why

Sean keeps his day in Teams' own Calendar (the Teams PWA's week view), and wants it in Agentic Works next to his
chats: "now i want to add calendar from ms365. should it be under teams sidebar or email sidebar?" Most of his
meetings are Teams meetings, so joining one and its chat are already Teams things.

## What Sean decided

- **In the Teams sidebar** *(Sean: "put in the teams sidebar")*.
- **Today in the sidebar, the week or month in the main window** *(Sean: "as the sidebar is narrow, maybe today's
  calendar, and a way to show week or month calendar in the main window?")*.
- **A Today section at the top of the sidebar**, not a Chats | Calendar switch *(Sean picked "A" of two mockups)*.
- **Folded, its tooltip lists today's meetings still to come** *(Sean: "when collapsed, as a tooltip can you show the
  today's pending list?")*.
- **The main window toggles between week and month** *(Sean: "in the main widow, we will have a toggle between weekly
  and monthly views, right?")*. Day is left out, since the sidebar is the day *(my call, which he didn't object to)*.
- **The rest as I played it back** *(Sean: "no, your design looks good")*: the parts below not marked as my call
  after that.

## Goals, non-goals, anti-goals

- **Goals:** see what's left today without leaving the editor; join a Teams meeting in one click; open the week or
  month in a tab when planning.
- **Non-goals (v1):**
  - Creating, moving, deleting, accepting or declining meetings: it only reads *(my call)*.
  - Other calendars: shared ones, other people's, extra calendars of his own. Only his main calendar.
  - Reminders or notices before a meeting starts.
  - A pointer file for agents (like `~/.cache/agentic-works/current.teams`): agents already read the calendar
    through the ms365 MCP server.
- **Anti-goals:** slowing or breaking the chats, or Teams' sign-in, which Email and the other parts share; changing
  his calendar in any way; real names or meetings in tracked files (tests use Acme and example.com).

## What Sean sees

### The Today section (sidebar)

The first section of the Teams sidebar, above Needs you and Chats, headed **Today**, with **Week ↗** at the heading's
right once calendar access is allowed. It folds like the other sections, and the fold is remembered across reloads.
Once nothing is left today (no meetings, or all of them ended), it folds by itself; opened again that day, it stays
open until the next *(Sean, after the build: "there's nothing for today, right? shouldn't it show up collapsed by
default, then?"; see [Changed after the merge](#changed-after-the-merge-2026-12-17))*.

- **Open:** today's meetings in time order, one line each:
  - start time (`10:00`), title, and, when there is one, the room or place after a `·`;
  - **Join** at the right, on a meeting with an online meeting link, until it ends;
  - all-day events first, with `All day` for the time;
  - past meetings (ended) faded; a thin line between the last past one and the next marks now; a meeting going on
    now highlighted.
- **Folded:** the heading reads `Today · next 10:00 OKR weekly review` *(my call, from the mockup; Sean didn't
  object)*, or `Today · nothing left`. Hovering the heading shows a tooltip *(Sean)*:

  ```
  10:00–10:30  OKR weekly review  (now)
  11:00–11:30  Acme sync · Room 4B
   2:30– 3:00  Design review
  ```

  The meetings only, with no heading line *(Sean, on the note: "remove Still today,")*. Ended meetings are left out;
  the one going on is marked `(now)`; with none left it reads "Nothing left today".
  All-day events are left out of the tooltip and the `next` *(my call)*.
- **Hovering a meeting row** shows its details as a tooltip: title, time range, place, organizer, whether it's an
  online meeting, and his answer (Accepted, Tentative, Not answered) *(my call)*.
- **Clicking a meeting row** (not its Join) opens its meeting chat in Teams' conversation tab, as a chat row does
  *(my call: Sean didn't choose between this and a details card, and approved the design as played back)*. When it
  has no chat that can be opened (not an online meeting, or no chat yet, or not one he's in), the click opens the
  meeting in Outlook on the web instead *(my call)*.
- **Join** opens the meeting's join link outside VS Code, so Teams (the app or the browser) joins it, as Teams'
  own links do.
- **Left out:** cancelled meetings, and meetings he declined *(my call)*. Meetings he hasn't answered show like
  accepted ones; tentative ones show in italics *(my call)*.
- **Before calendar access** (see *Permission*): the section shows **Allow calendar** in place of the list. A refusal
  shows "Calendar wasn't allowed." with **Try again**. A company app that lacks it shows "Your company's app doesn't
  include calendar access." and nothing to click.
- **Signed out of Teams:** no Today section, as no chats show.

### The Calendar tab (main window)

**Week ↗** opens an editor tab, **Calendar**. There is only one: a second Week ↗ brings it forward *(my call)*.

- **The bar:** `‹ Today ›`, the range shown (`Dec 14 – 18, 2026`, or `December 2026`), and at the right a **Week |
  Month** toggle *(Sean)*. ‹ and › step a week or a month; Today goes back to the one holding today. The view last
  used is remembered across reloads; the first time it's Week *(my call)*.
- **Week:** hours down the left, one column per day, like Teams' week view.
  - Monday to Friday; Saturday or Sunday is added only when it has something on it *(my call)*.
  - Today's column is marked, with a line at the current time.
  - All-day events in a strip above the hours.
  - Meetings at the same time sit side by side in their day's column.
  - It opens scrolled to 8 AM, or to now when that's later today *(my call)*.
- **Month:** a grid of weeks, starting on Sunday as Teams shows it to Sean *(my call)*. Each day lists its meetings as
  short lines (`10:00 OKR review`): all of them when there are three or fewer, else two and `+2 more`. Clicking a
  day opens its week.
- **A meeting** shows its title only in the week, where the hours down the left say when, and its time and title in
  the month *(the week's, Sean: "can we not show the time inside the cells?", below)*. Hovering it, or reaching it
  with Tab, shows a card: the same details as the sidebar's tooltip, then **Join** while it hasn't ended, and **Open
  chat** (**Open in Outlook** when it isn't online), which does what a sidebar row's click does *(Sean: "is it
  possible to show join or chat in tooltip instead of in place?")*. A click on the meeting, or Enter, still opens it.
  A week block under 20 minutes gets one small line that fits it.
- **Left out:** as in the sidebar.

## How it works

### Data

- **Graph:** `GET /me/calendarView?startDateTime=…&endDateTime=…` (it expands recurring meetings), with `$select`
  limited to what's shown (`subject, start, end, isAllDay, isCancelled, isOnlineMeeting, onlineMeeting, location,
  organizer, responseStatus, showAs, webLink`), `$orderby start/dateTime`, and `$top` 100 with paging. Only his
  default calendar.
- **Time zones** *(my call, in planning: Teams' Graph helper sends no extra headers, so no `Prefer:
  outlook.timezone`)*: Graph answers in UTC, and a timed meeting's times are turned into the machine's zone here. An
  all-day event's date is taken as written, never shifted by a zone. A meeting from yesterday that runs into today
  shows today with its real start, and isn't faded until it ends.
- **The meeting chat** *(my call, with no new permission)*. A meeting that isn't online has none: its click goes
  straight to its `webLink`, with no Graph call. For an online one, in this order:
  1. the `19:meeting_…@thread.v2` in its join link (`onlineMeeting.joinUrl`), when the link has one;
  2. else (the short `teams.microsoft.com/meet/…` links have none) the meeting chat among his chats whose
     `onlineMeetingInfo.joinWebUrl` is the same link, which `Chat.ReadWrite`, held already, can read: from the chats
     loaded, else one `GET /me/chats?$filter=chatType eq 'meeting'` page at a time, up to 5 pages;
  3. else its `webLink`.

  Teams opens the chat as it opens any chat by id, also one not in the sidebar's list (the builder checks that
  `openChat` can, and makes it able to). If Graph refuses the chat (404 or 403), the click falls back to the
  `webLink`, and Teams remembers that for the meeting until the next reload. `OnlineMeetings.Read`, which would give
  the chat's id directly, isn't asked for: one more permission for a company to approve.
- **When it's read:**
  - Today: when the sidebar shows, on Refresh, every 5 minutes while Teams polls, when the window comes forward, and
    at midnight *(my call: a meeting changes rarely; chats keep their own polling)*.
  - The tab: the range it shows, each time it shows a new one or on its own refresh, and every 5 minutes while it's
    visible.
  - The now line, the faded past and the `next` move each minute without asking Graph.
- **Errors** *(my call)*:
  - A failed read keeps what was shown and adds "Couldn't refresh the calendar" under the heading, or in the tab's bar:
    the two are separate reads, each saying it where it shows. The next good read clears it.
  - A 401: as for chats, refresh the token once and retry once.
  - Throttled (429, 503) or offline: Teams' poller rule, Retry-After when given, else 5 s doubling to 5 min.
  - A 403 means no calendar access for this sign-in, whatever the token claimed: the section shows the "no access"
    line for the way he signed in (see *Permission*), and reading stops until Refresh, a sign-in, or the token's scopes
    change. It isn't retried every 5 minutes.

### Permission

The calendar needs `Calendars.Read` only *(my call: it never changes the calendar)*. It follows Email's mail permission
([note 117](117-email.md), *Mail permission*) rule for rule, with calendar for mail:

- **Agentic Works' own app:** asked by name, behind **Allow calendar**, and not in the app's registration, so the
  admin approval link never asks a company for it. Mail's rules apply as they are *(my call)*:
  - **Wanted only while `teams.calendar.show` is on**, as mail is only while Email wants it (`wantsMail` / `mailOn`):
    with it off, no step and no quiet token check asks for `Calendars.Read`, and a grant taken back never signs Teams
    out.
  - **One token for every step:** once granted, and while wanted, `Calendars.Read` is in every request: chats,
    **Enable channels**, Email's **Allow mail**.
  - **No more codes than today:** at a sign-in, mail and calendar, when both are held and still missing after the
    channels request, are asked together in one step. With a sign-in code that's still at most two codes.
  - Asks nothing while Teams is signed out or another step runs; a grant in one window reaches the others.
  - A company that lets no user grant permissions refuses it: that's the refusal line, with **Try again**.
- **A company's own app:** `.default` gives whatever its admins approved. Whether it has `Calendars.Read` is read
  from the token's scopes; without it, or on a 403, the section says "Your company's app doesn't include calendar
  access."
- **A token file:** whatever the other tool's token has, read from its scopes when the token says, else learnt from a
  403, which shows "The token file's sign-in doesn't include calendar access." *(my call)*. Sean's ms365 MCP token
  has `Calendars.Read` (checked 2026-12-17), so he signs in once more only if he uses Agentic Works' own app.
- **A setting**, `teams.calendar.show` (default on) *(my call)*: off, there's no Today section, the Calendar tab
  closes, nothing is read, and calendar access is never asked for.

### Signing out

On Sign Out, or signing in as someone else, the Calendar tab closes and isn't brought back at the next reload, as
Email's thread tabs are, since it holds that account's meetings *(my call)*. A Calendar tab VS Code brings back while
Teams is signed out shows "Sign in to Teams to see the calendar." and reads nothing.

### Settled while planning (2026-12-17)

*(my calls)*

- **A 403 with Agentic Works' own app** means the grant was taken back: the section goes back to **Allow calendar**.
  With a company app or a token file it shows that method's no-access line.
- **The token's own scopes** say whether a company app or a token file has calendar access: any `Calendars.Read…` or
  `Calendars.ReadWrite…` counts. A token that lists no scopes counts as having it until a 403 says otherwise.
- **One step for mail and calendar together at a sign-in**, replacing the mail-only step there; each of the other
  steps (channels, Allow mail, Allow calendar) carries whichever of the two is wanted.
- **A command, "Teams: Open Calendar"** (`chirp.openCalendar`), opens the tab as Week ↗ does.
- **The week read** covers Monday to Sunday, so the weekend can be shown when it has meetings.

### Settled while building (2026-12-17)

- **The Calendar tab's page gets a meeting as the sidebar's does:** without its join link and Outlook link, and with
  whether it can be joined. Teams keeps the whole meeting for the clicks, which it handles *(my call, in the build)*.
- **Allow calendar's answers:** while its step runs the section says it's asking; a failed step shows "Calendar
  wasn't allowed." with **Try again**; a cancelled one goes back to **Allow calendar** *(my call, in the build)*.
- **Times read as the design's examples:** 12-hour `h:mm` with no AM or PM (`10:00`, `2:30`). The folded tooltip pads
  each start and end to five characters, with two spaces between its columns *(my call, in the build)*.
- **The week's hours read `8 AM`, `12 PM`:** the times without AM or PM are the meetings' only, as an hour axis
  without them is ambiguous *(my call, in the build)*.
- **Week ↗ shows only once calendar access is allowed:** before that the tab has nothing to show, and Allow calendar
  is the one thing to do *(my call, in the build)*.
- **While Allow calendar's step runs**, the section shows a quiet "Asking…"; a meeting he organized says "You're the
  organizer" in its tooltip *(my call, in the build)*.
- **The folded `next` during a meeting is the meeting going on**, the first one not ended, as the tooltip marks it
  `(now)` *(my call, in the build)*.
- **A week block shorter than half an hour had no Join**, for lack of room; the card replaced that (below).
- **The Calendar tab without calendar access** (not asked, refused, or after a 403) shows an empty grid, with no
  error line; the sidebar's Today says why. The tab's own Refresh doesn't clear a 403's stop; the sidebar's does
  *(my call, in the build)*.
- **The editor's sign-in asks for `Calendars.Read` by its bare name**, as it asks for mail's scopes and every other;
  the sign-in code asks for it by its full name *(my call, in the build)*.
- **The Calendar tab closes when Agentic Works switches Teams off**, as at Sign Out: it holds this account's meetings,
  and its clicks would reach a Teams that has stopped *(my call, in the build)*.
- **"Teams: Open Calendar"** is in the Command Palette only while `teams.calendar.show` is on *(my call, in the
  build)*.

### Changed after the merge (2026-12-17)

Sean, using it the same afternoon, with screenshots of a day whose meetings had all ended and of the week (built on
works2 from `9decdeb0`, merged locally into main in `41ee9cf5` and included in 1.1.47):

- **Today folds by itself once nothing is left today** *(Sean: "there's nothing for today, right? shouldn't it show
  up collapsed by default, then?"; my proposal, his "yes")*. Opened again that day, it stays open until the next day;
  folded by hand then, it goes back to folding by itself. The next day it follows his own fold again, opening while
  meetings are still to come. His own fold (`todayClosed`) is kept as before; the day he opened it is kept beside it
  (`todayOpenedOn`). Before calendar access it never folds by itself, so Allow calendar stays in sight.
- **Join only until a meeting ends**, in the sidebar and in the tab's card; the minute's redraw takes it off at the
  end *(my proposal, his "yes")*. Before, Join showed on any meeting with a join link, ended ones too.
- **The tab's Join and chat moved into a card** *(Sean: "is it possible to show join or chat in tooltip instead of
  in place?")*. VS Code's own tooltip holds text only, so it's a card of the page's own, drawn over the grid: on
  hover, or on Tab, placed right after the meeting so Tab reaches its buttons next. It waits 200 ms after the mouse
  leaves, so the mouse can move onto it; Escape closes it, and a button press does. The sidebar's Today rows keep
  their Join *(Sean: "join in today rows is fine")*.
- **A week block under 20 minutes gets one small line** (10 px type on a 12 px line, no top or bottom border), so a
  quarter hour holds it; before, a 15-minute meeting's text was cut in half *(Sean: "why are some strings in the main
  window tab, with bottom half cut")*.

A mutation check at the merge broke these rules one at a time; 14 of 31 breaks passed every test that loads the code.
Tests for 12 of them were added on main the same day: Today folding by itself again once his own fold, opened while
meetings were to come, has nothing left; a 20-minute block drawn as a normal one; the short block's lost top and
bottom borders; the card's 200 ms wait, and its staying while the mouse is on it, while focus is in it, and on Tab
onto it; its place below the meeting, above it with no room below, and inside the window; its going with its meeting;
its move to a two-day meeting's second block; and its dialog role. One more, the card closed when signed out, changes
nothing the host sends: signed out, it sends no meetings. The last showed a bug: Escape from inside the card closed it,
then put focus back on its meeting, and that focus opened it again. Fixed on main the same day, with its test: focus
goes back first, then the card closes.

### Changed after the merge (2026-12-18)

Sean, with a screenshot of the week in a narrow tab, where each block read `10:00 I…` or `10:30 C`:

- **A week block shows its title only** *(Sean: "can we not show the time inside the cells?")*: the hours down the
  left say when it starts, and its card and its label for a screen reader still give the time range. The month keeps
  `10:00 OKR review`: it has no hours to read the time from *(my call)*. Built on works3, from local main at
  `a12953a3`, merged locally into main in `29c37f84` and included in 1.1.47. A mutation check at the merge found one
  of its rules untested, and its test was added on main the same day: a meeting under 20 minutes shows its title
  only too.

### Where it lives

In the Teams part (`parts/teams`): the calendar reads in `src/` beside the chats', the Today section in the sidebar's
webview, and the Calendar tab as a webview panel of its own. The Teams part's README and its note 101 get a short
section pointing here.

## Diagrams

**1. Today in the sidebar, and the click on a meeting**

```
 Sidebar (webview)        Teams host                    Microsoft Graph              Conversation tab
   |                          |                               |                              |
   |-- ready ---------------->|                               |                              |
   |                          | [teams.calendar.show off: no section, no read]               |
   |                          | [no calendar access yet]      |                              |
   |<-- Allow calendar -------|  (diagram 3)                  |                              |
   |                          | [access: on show, Refresh, every 5 min, window forward, midnight]
   |                          |-- GET /me/calendarView ------>|                              |
   |                          |     (today, his time zone)    |                              |
   |                          | [401: refresh token, retry once]                             |
   |                          |<-- meetings ------------------|                              |
   |<-- today: meetings ------|  drop cancelled, declined     |                              |
   |                          | [fails: keep shown]           |                              |
   |<-- "Couldn't refresh the calendar" (429/503/offline: Retry-After, else 5 s → 5 min)      |
   |                          | [403]                         |                              |
   |<-- "no calendar access" line; reads stop until Refresh or a sign-in                      |
   |  [every minute: move the now line, fade, next; no request]                              |
   |-- open meeting (id) ---->|                               |                              |
   |                          | [not online, or remembered as refused]                       |
   |                          |-- open webLink outside VS Code (Outlook on the web)          |
   |                          | [online: id from the join link, else a meeting chat          |
   |                          |  with the same joinWebUrl, loaded or ≤5 pages of /me/chats]  |
   |                          |-- GET /chats/{id} ----------->|                              |
   |                          |<-- 200 -----------------------|                              |
   |                          |-- open chat ------------------------------------------------>|
   |                          | [404 / 403, or no chat found: remember until reload]         |
   |                          |-- open webLink outside VS Code                               |
   |-- join (id) ------------>|-- open joinUrl outside VS Code (Teams joins)                  |
```

**2. The Calendar tab: week and month**

```
 Sidebar           Teams host                  Calendar tab (webview)          Microsoft Graph
   |                   |                               |                               |
   |-- Week ↗ -------->|-- create or reveal ---------->|                               |
   |                   |<-- show {view, start} --------|  (last view, else Week)       |
   |                   |-- GET /me/calendarView (that range) ------------------------->|
   |                   |<-- meetings ---------------------------------------------------|
   |                   |-- meetings ------------------>|                               |
   |                   |<-- show {Month, Dec 2026} ----|  (toggle, ‹ ›, Today, a day → its week)
   |                   |-- GET /me/calendarView (the month's weeks) ------------------>|
   |                   | [the tab's Refresh, or every 5 min while visible: the same read]
   |                   | [fails]                       |                               |
   |                   |-- keep shown + "Couldn't refresh the calendar" in the tab's bar ->|
   |                   |   (the sidebar's Today is a read of its own, and says it there)
   |                   | [Sign Out, another account, or the setting off]               |
   |                   |-- close the tab; not brought back at reload ->|               |
```

**3. Allowing calendar access (Agentic Works' own app; the failure that matters most)**

```
 Sidebar           Teams host (sign-in)            Microsoft sign-in
   |                   |                                 |
   |-- Allow calendar->|                                 |
   |                   | [Teams signed out, or another step running: asks nothing]
   |                   | [token already has Calendars.Read (another window granted it): answered at once]
   |                   |-- ask chats (+ channels, + mail if held) + Calendars.Read ->|
   |                   |   (VS Code's sign-in, or a new sign-in code to enter)
   |                   |<-- token with Calendars.Read ---|
   |<-- today: meetings (diagram 1); other windows learn it at their next token read
   |                   | [refused, cancelled, or the company lets no user grant it]
   |<-- "Calendar wasn't allowed." + Try again; chats, channels and mail kept as they were
```

## Left to the builder

- The look within the mockups: colours from VS Code's theme variables, sizes and spacing, the tab's icon.
- How meetings at the same time split a week column.
- How the Calendar tab's state is saved, and its code layout.
- Tests: Graph faked, made-up meetings (Acme, example.com); the time zone and "now" injected.
