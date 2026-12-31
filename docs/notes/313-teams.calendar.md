# 313 — Teams: today's calendar in the sidebar, the week and month in a tab

Back to [300](300-teams-and-email.md).

A design, 2026-12-17, from a conversation with Sean on works2; he approved it the same day, my calls included ("looks
good. remove Still today,"). Built on works2 the same day, from `9e50e986` (the approved design) to the commit that
removed the plan, run subagent-driven: a fresh implementer and a reviewer for each task, then a review of the whole
branch and one wave of its fixes. What Sean said or agreed is marked *(Sean)*; what I decided is marked *(my call)*.
The Teams part's own design is [note 310](310-teams.design.md), its sign-in [note
311](311-teams.sign-in.md), and its README, which says what was built, is
[here](../../parts/teams/README.md#the-calendar); Email's mail permission, which the calendar's follows, is in
[note 320](320-email.design.md), *Signing in*. The calls made while planning the build are in
[Settled while planning](#settled-while-planning-2026-12-17), and those made while building it in
[Settled while building](#settled-while-building-2026-12-17). Meeting reminders, designed and built on 2026-12-18 (and the
READMEs of [Teams](../../parts/teams/README.md#reminders) and [Agentic Works Audio](../../parts/agents/audio/README.md)), are in [Reminders](#reminders-designed-2026-12-18).
Making a meeting, designed and built on 2026-12-25, is in [A new meeting](#a-new-meeting-2026-12-25).
Days off and the company's holidays in the tab are in [note 314](314-teams.time-off.md).

**Built.** The plan was `docs/superpowers/plans/2026-12-17-teams-calendar.md`; the last commit that has it is
`30941c71` (`git show 30941c71:docs/superpowers/plans/2026-12-17-teams-calendar.md`). There is no PR: works2 was merged
locally into main in `32d0d1ff` and included in 1.1.46. A mutation check at the merge found six of its rules untested
(Calendar ↗ before access, the `12 PM` hour label, Allow mail keeping `Calendars.Read`, the editor's quiet token check
with the setting off, a sign-in after a 403, Join only with a join link); their tests were added on main the same day.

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
  - Creating, moving, deleting, accepting or declining meetings: it only reads *(my call)*. *Creating was taken up on
    2026-12-25:* [A new meeting](#a-new-meeting-2026-12-25). The rest still isn't here.
  - Other calendars: shared ones, other people's, extra calendars of his own. Only his main calendar.
  - Reminders or notices before a meeting starts. *Taken up on 2026-12-18:* [Reminders](#reminders-designed-2026-12-18).
  - The meeting itself, its video and screen sharing, in the main window. *Asked about and parked on 2026-12-18:*
    [Parked: a meeting in the main window](#parked-a-meeting-in-the-main-window-2026-12-18).
  - A pointer file for agents (like `~/.cache/agentic-works/current.teams`): agents already read the calendar
    through the ms365 MCP server.
- **Anti-goals:** slowing or breaking the chats, or Teams' sign-in, which Email and the other parts share; changing
  his calendar in any way (since 2026-12-25: but for a meeting he sends himself); real names or meetings in tracked
  files (tests use Acme and example.com).

## What Sean sees

### The Today section (sidebar)

The first section of the Teams sidebar, above Needs you and Chats, headed **Today**, with **Calendar ↗** at the
heading's right once calendar access is allowed. It folds like the other sections, and the fold is remembered across
reloads. Once nothing is left today (no meetings, or all of them ended), it folds by itself; opened again that day, it
stays open until the next *(Sean, after the build: "there's nothing for today, right? shouldn't it show up collapsed by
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
  has no chat that can be opened (not an online meeting, or no chat yet, or not one he's in), the click shows its
  card in the Calendar tab, since 2026-12-28 *(Sean, [below](#a-meeting-without-a-chat-2026-12-28))*. Before, it
  opened the meeting in Outlook on the web *(my call)*.
- **Join** opens the meeting's join link outside VS Code, so Teams (the app or the browser) joins it, as Teams'
  own links do.
- **Left out:** cancelled meetings, and meetings he declined *(my call)*. Meetings he hasn't answered show like
  accepted ones; tentative ones show in italics *(my call)*.
- **Before calendar access** (see *Permission*): the section shows **Allow calendar** in place of the list. A refusal
  shows "Calendar wasn't allowed." with **Try again**. A company app that lacks it shows "Your company's app doesn't
  include calendar access." and nothing to click.
- **Signed out of Teams:** no Today section, as no chats show.

### The Calendar tab (main window)

**Calendar ↗** opens an editor tab, **Calendar**. There is only one: a second Calendar ↗ brings it forward *(my call)*.
Since 2026-12-24 that holds after a reload too: a Calendar tab VS Code brought back and hasn't shown yet closes as
Calendar ↗ opens one. After VS Code's **Restart Extensions** the tab comes back by itself in about a second, with the
week or month it showed, as a chat's does ([note 320](320-email.design.md), *After the extensions restart*). Before, its
buttons did nothing then, and Calendar ↗ opened a second one. Calendar ↗ clicked within that second opens it at this
week.

Until 2026-12-28 the link read Week ↗, which says nothing of a calendar, and the tab shows a month too *(Sean: "atm it
say week to open calendar. shouldn't that read as Schedule or something?")*. It has the name of the tab and of the
command that opens it, so that there is one name for it *(my call)*. Built on branch `calendar-link`, from local main at
`dc167ea4`, merged locally into main in `1f6d3297` and included in 1.1.62.

- **The bar:** `‹ Today ›`, the range shown (`Dec 13 – 19, 2026`, or `December 2026`), and at the right a **Week |
  Month** toggle *(Sean)*, two words with a line under the one shown since 2026-12-27
  ([note 314](314-teams.time-off.md#the-bars-words-and-the-locations-card)). ‹ and › step a week or a month; Today goes
  back to the one holding today. The view last used is remembered across reloads; the first time it's Week *(my call)*.
- **Week:** hours down the left, one column per day, like Teams' week view.
  - Sunday to Saturday, with weekends and holidays in red, since 2026-12-27 *(Sean,
    [below](#sunday-first-weekends-and-holidays-in-red-2026-12-27))*.
  - Today's column is marked, with a line at the current time.
  - All-day events in a strip above the hours.
  - Meetings at the same time sit side by side in their day's column.
  - It opens scrolled to 8 AM, or to now when that's later today *(my call)*.
- **Month:** a grid of weeks, starting on Sunday as Teams shows it to Sean *(my call)*. Each day lists its meetings as
  short lines (`10:00 OKR review`): all of them when there are three or fewer, else two and `+2 more`. Clicking a
  day opens its week.
- **A meeting** shows its title only in the week, where the hours down the left say when, and its time and title in
  the month *(the week's, Sean: "can we not show the time inside the cells?", below)*. Hovering it, or reaching it
  with Tab, shows a card: the same details as the sidebar's tooltip, then **Join** while it hasn't ended, **Open
  chat** when it may have one *(Sean: "is it possible to show join or chat in tooltip instead of in place?")*, and,
  since 2026-12-28, **Open in Outlook** on every meeting. A click on the meeting, or Enter, does what a sidebar row's
  click does; without a chat, its card then stays, with the invitation
  ([below](#a-meeting-without-a-chat-2026-12-28)). A week block under 20 minutes gets one small line that fits it.
- **Left out:** as in the sidebar.

## How it works

### Data

- **Graph:** `GET /me/calendarView?startDateTime=…&endDateTime=…` (it expands recurring meetings), with `$select`
  limited to what's shown (`subject, start, end, isAllDay, isCancelled, isOnlineMeeting, onlineMeeting, location,
  organizer, responseStatus, showAs, webLink`) and, for the reminders, `type, seriesMasterId`; `$orderby
  start/dateTime`, and `$top` 100 with paging. Only his default calendar.
- **Time zones** *(my call, in planning: Teams' Graph helper sent no extra headers then, so no `Prefer:
  outlook.timezone`)*: Graph answers in UTC, and a timed meeting's times are turned into the machine's zone here. An
  all-day event's date is taken as written, never shifted by a zone. A meeting from yesterday that runs into today
  shows today with its real start, and isn't faded until it ends.
- **The meeting chat** *(my call, with no new permission)*. A meeting that isn't online has none: its click goes
  straight to its card, with no look for a chat. For an online one, in this order:
  1. the `19:meeting_…@thread.v2` in its join link (`onlineMeeting.joinUrl`), when the link has one;
  2. else (the short `teams.microsoft.com/meet/…` links have none) the meeting chat among his chats whose
     `onlineMeetingInfo.joinWebUrl` is the same link, which `Chat.ReadWrite`, held already, can read: from the chats
     loaded, else one `GET /me/chats?$filter=chatType eq 'meeting'` page at a time, up to 5 pages;
  3. else none, and the click shows its card.

  Teams opens the chat as it opens any chat by id, also one not in the sidebar's list (`openMeetingChat()` in
  `src/extension.js`, which asks Graph for the chat first). If Graph refuses the chat (404 or 403), the click shows
  the card, and Teams remembers that for the meeting until the next reload. `OnlineMeetings.Read`, which would give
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

The calendar needs `Calendars.Read` only *(my call: it never changes the calendar)*. New meeting asks for no more: it
uses `Calendars.ReadWrite` where the sign-in has it already ([A new meeting](#a-new-meeting-2026-12-25)). It follows
Email's mail permission ([note 320](320-email.design.md), *Mail permission*) rule for rule, with calendar for mail:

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
Email's thread tabs are, since it holds that account's meetings *(my call)*. Since 2026-12-24 one that waits since a
reload, with no page yet, closes too. A Calendar tab VS Code brings back while Teams is signed out shows "Sign in to
Teams to see the calendar." and reads nothing. One left as the extensions restarted stays as it is until there is a
sign-in.

### Settled while planning (2026-12-17)

*(my calls)*

- **A 403 with Agentic Works' own app** means the grant was taken back: the section goes back to **Allow calendar**.
  With a company app or a token file it shows that method's no-access line.
- **The token's own scopes** say whether a company app or a token file has calendar access: any `Calendars.Read…` or
  `Calendars.ReadWrite…` counts. A token that lists no scopes counts as having it until a 403 says otherwise.
- **One step for mail and calendar together at a sign-in**, replacing the mail-only step there; each of the other
  steps (channels, Allow mail, Allow calendar) carries whichever of the two is wanted.
- **A command, "Teams: Open Calendar"** (`chirp.openCalendar`), opens the tab as Calendar ↗ does.
- **The week read** covers all seven days, so the weekend can be shown when it has meetings: from Monday then, from
  Sunday since 2026-12-27.

### Settled while building (2026-12-17)

- **The Calendar tab's page gets a meeting as the sidebar's does:** without its join link and Outlook link, and with
  whether it can be joined and, since 2026-12-28, may have a chat. Teams keeps the whole meeting for the clicks, which
  it handles *(my call, in the build)*.
- **Allow calendar's answers:** while its step runs the section says it's asking; a failed step shows "Calendar
  wasn't allowed." with **Try again**; a cancelled one goes back to **Allow calendar** *(my call, in the build)*.
- **Times read as the design's examples:** 12-hour `h:mm` with no AM or PM (`10:00`, `2:30`). The folded tooltip pads
  each start and end to five characters, with two spaces between its columns *(my call, in the build)*.
- **The week's hours read `8 AM`, `12 PM`:** the times without AM or PM are the meetings' only, as an hour axis
  without them is ambiguous *(my call, in the build)*.
- **Calendar ↗ shows only once calendar access is allowed:** before that the tab has nothing to show, and Allow
  calendar is the one thing to do *(my call, in the build)*.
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
  leaves, so the mouse can move onto it; Escape closes it, and a button press does. Since 2026-12-27 a click on its
  words leaves it open, and it goes too when the mouse leaves the tab straight from the meeting, for the side bar say;
  before, it was left behind. The sidebar's Today rows keep their Join *(Sean: "join in today rows is fine")*.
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

### Sunday first, weekends and holidays in red (2026-12-27)

Sean: "team calendar atm starts with monday, can we make it start with sunday? can we can show them in red?", and then
"also, the vacantion, once location is set, show the holidays in red, just like sat and sun".

- **The week starts on Sunday** *(Sean)*, as the month's weeks did already, and always shows its seven days. Before, it
  was Monday to Friday, with a Saturday or a Sunday only when something was on it.
- **Saturdays and Sundays are red, and so are the holidays of the location picked** *(Sean)*
  ([note 314](314-teams.time-off.md)): a day's name and date over the week, its date in the month, and in both the
  holiday's own line. His days off keep their green one.

The rest is mine:

- **The red is the now line's,** the theme's for errors, with the grey of the other days' names in it since 2026-12-28:
  three parts red to two parts grey. Until then the days off were as bright as an error *(Sean: "is it this bright red
  for holidays for normal calendars??")*. Now only the now line is, and they are about as loud as the days beside them.
  The theme's red for charts is a salmon in 2026 Dark. Built on branch `softer-red`, from local main at `cfc5408c`,
  merged locally into main in `bb0af3ed` and included in 1.1.62.
- **A holiday that has a note ("Rome only")** is red itself, but its day's date isn't: it may not be his, and the form
  for days off counts it as a working day.
- **In the month,** today's date keeps the colour it has on its box, on a red day too. Another month's red is fainter,
  as its other dates are.
- **New meeting,** for a week or a month to come, starts on its first weekday at 9 AM: in a week the Monday, as before.
- **Month,** from a week, shows the month its Monday is in: its Sunday can be all it has of the month before. **Week,**
  from a month, shows the week its 1st is in, but from a Saturday the 1st the week after, which has more of the month.
- **A week kept from its Monday,** by a tab open at the update, goes on from its Sunday.
- **No setting** says which day a week starts on.

Beside a form, in a tab of 650 px, a day of the week is 42 px wide, and was 60 with five: its name and date take two
lines there. The form still takes the week's place only in a narrower tab, as the week shows which hours are free.

Built on branch `calendar-sunday`, from local main at `6f7ad7ad2`, merged locally into main in `53b23151` and included
in 1.1.61.

### A meeting without a chat (2026-12-28)

On works4. Sean clicked a meeting in Today, a room booked without a Teams link: "when i click on, tries to open
external address instead of showing un in the main window as a team chat, why?" It has no chat to show, and the click
opened it in Outlook on the web, which was my call. I proposed to keep it in the main window, as its card in the
Calendar tab, with Outlook only from there. He asked "but from there, how do i go to the external outlook page, if i
want to?", and said yes to the card's button, on every meeting.

- **A click on a meeting without a chat shows its card,** and opens nothing outside VS Code *(Sean)*. From Today the
  Calendar tab comes forward, on the week of the day Today shows. In the tab, week or month, the card is at the meeting.
- **That card stays,** and has who is invited and the invitation's words after the meeting's details *(Sean)*.
- **Every meeting's card has Open in Outlook** *(Sean)*. One with a chat had only **Open chat**, and no way there. VS
  Code asks before it opens Outlook's address; **Configure Trusted Domains**, in its question, stops that.

The rest is mine:

- **It stays until** Escape, a click beside it, or the mouse resting for half a second on another meeting, whose own
  card then shows. A click beside it on the calendar only closes it, and starts no new meeting; the bar's buttons work
  at once. It goes with its meeting as the hours scroll.
- **It takes the side with room,** below its meeting or above, before the invitation is there, and keeps to it. A long
  invitation scrolls inside the card, so the buttons are always in sight.
- **A hover's card has no invitation:** the mouse crosses many meetings, and each would be a request to Microsoft.
- **The invitation is read at each click;** what was read before shows until it comes. It is kept in the tab's page
  only: nothing of it is written to the copies an agent reads.
- **Invited** leaves out the rooms and the organizer, names twenty people and counts the rest. Their answers show for a
  meeting he organizes: Microsoft gives them to nobody else.
- **A link says where it goes.** Asked for text, Microsoft writes "the plan<https://…>", most often with the address of
  its own check of links, some 500 characters long. The card has "the plan (example.com)", with the whole address behind
  it on a hover, and a click still goes through the check. One to a ticket or a page of the Jira part's site opens there
  ([note 411](411-jira.links.md)).
- **Left out of the words:** pictures, the addresses behind mail and phone links, and the lines drawn across.
- **Open chat** is on a card only when there may be one: an online meeting with a join link, whose chat Microsoft hasn't
  refused. A chat that can't be opened for another reason, no network say, is tried again at the next click.

```
 Sidebar            Teams host                    Calendar tab (webview)          Microsoft Graph
   |                    |                               |                               |
   |-- open meeting --->| [no chat to open: diagram 1]  |                               |
   |                    |-- go to {day, meeting} ------>| that week, its meetings read as in diagram 2
   |                    |                               | [he goes elsewhere meanwhile: no card]
   |                    |<-- open meeting (a click here)|                               |
   |                    |-- hold: it has no chat ------>|                               |
   |                    |                               | the card, "Reading the invitation…"
   |                    |<-- its invitation? -----------|                               |
   |                    |-- GET /me/events/{id}: body as text, attendees, organizer --->|
   |                    |<-- the event -------------------------------------------------|
   |                    |-- invited, words, the Jira part's rules -->|                  |
   |                    | [fails: "Couldn't read the invitation"; read again at the next click]
   |                    |<-- open in Outlook -----------|                               |
   |                    |-- open webLink outside VS Code (Outlook on the web)           |
```

`src/invitation.js` reads an invitation, and `media/calendar.js` draws the card. It asks for no new permission:
`Calendars.Read` has a meeting's words and its people.

Tried in headless Chrome with made-up meetings, a real mouse, wheel and keyboard, both themes, and tabs down to 520 px
wide. Not tried by the build: Agentic Works' own reading of a real invitation, which Email does with the same header.

**Known limit.** An invitation sent through Google Calendar has its Teams link as its place, and Microsoft doesn't call
it an online meeting. So its card says "Not an online meeting", and neither it nor Today has **Join** for it.

Built on branch `meeting-card`, from local main at `452fbe33`, merged locally into main in `be413180` and included
in 1.1.62.

## Reminders (designed 2026-12-18)

A design, 2026-12-18, from a conversation with Sean on works6b; he approved it the same day, my calls included
("approve"). Built the same day. Marked as above: *(Sean)* for what
he said or agreed, *(my call)* for what I decided.

Built on branch works6b; the plan's last commit is `e09ff5ef`
(`git show e09ff5ef:docs/superpowers/plans/2026-12-18-meeting-reminders.md`). Merged locally into main in `2ed81d86`
and included in 1.1.48.

### Why

Sean, with the Today section on screen: "do we have an alert for due meetings? like 5m before and right now? and do
we have a way to dismiss or snooze?" There was none (a v1 non-goal), and a meeting only shows as due in the Today
list, which is out of sight whenever another sidebar is open: "shouldn't be something on the activity bar? as you
may are looking at a different sidebar?". VS Code's own notifications (the toast in the corner, then the bell's list)
were his first answer's and are rejected: "it's hardly noticeable".

### Goals, non-goals

- **Goals:** a meeting doesn't slip by while he works in VS Code, on any sidebar; joining from the reminder is one
  click; any meeting can be silenced, from hours ahead to while it runs.
- **Non-goals:** choosing the lead time (5 minutes, fixed) *(my call)*; a sound of Agentic Works' own (the
  desktop's notification sound is enough) *(my call)*; reminders while VS Code isn't running: Agentic Works reads
  the calendar, so with VS Code closed nobody is watching *(my call, Sean didn't object)*; changing Outlook's or
  Teams' own reminders.
- **Anti-goals:** a reminder per VS Code window (three windows, three dialogs); a reminder for a meeting he declined,
  silenced or already joined from here; a dialog that interrupts him for anything but a meeting starting now.

### What Sean sees

- **5 minutes before** a meeting starts:
  - a **desktop notification** from the operating system, the one Teams and Slack show, seen whichever app is in
    front: "OKR weekly review in 5 min · Room 4B", with **Join · Snooze 5m · Dismiss** where the desktop allows
    buttons *(Sean: "centre dialog sounds good" to the whole of the proposal, this included)*;
  - a **badge on the Teams icon** in the activity bar, counted with Needs you's (VS Code adds up a container's badges;
    a badge is only a number with a tooltip, VS Code's limit), its tooltip naming the meeting and when. It stays up
    until he joins or dismisses, or the meeting ends *(Sean: "shouldn't be something on the activity bar?")*.
- **At the start time:**
  - the desktop notification again: "OKR weekly review starts now · Room 4B";
  - and, when a VS Code window is in front, a **dialog in the middle of that window** (VS Code's modal), which greys
    out the rest until it's answered: **Join · Snooze 5m · Dismiss** *(Sean: "centre dialog sounds good")*. Closing it
    with Escape counts as Snooze 5m *(my call: a dialog pushed away by habit shouldn't lose the meeting)*.
- **Join** opens the meeting's join link outside VS Code, as Today's Join does; it ends the reminders for that
  meeting and takes its badge off. A Join from the Today list or the Calendar tab's card does the same *(my call)*.
  A meeting he joins from Teams itself isn't known here; his Dismiss or the meeting's end clears it.
- **Snooze 5m** brings the reminder back 5 minutes later, as the start-time reminder (notification, and the dialog
  if VS Code is in front); from the 5-minute one it means "remind me when it starts", which is 5 minutes later
  anyway. Snoozes can repeat until the meeting ends *(my call)*.
- **A dialog left open** *(my call, after the builder check)*: VS Code can't close a modal from code, so a dialog
  stays up after its meeting was joined or dismissed elsewhere, or ended; its answer then does nothing but close it.
  While a dialog is open, a snooze coming due doesn't open a second one.
- **Dismiss** ends the reminders for that meeting, badge included *(Sean)*.
- **Silencing ahead of time** *(Sean: "and we can dismiss hours before a meeting?")*: a **bell** on each meeting,
  on its Today row (beside Join) and in the Calendar tab's card. Clicked, it becomes a crossed bell, "No reminders";
  clicked again, reminders are back. On a recurring meeting it asks **This one** or **The whole series** *(Sean: "can
  we support both?")*, at the bell itself since 2026-12-30 ([below](#asked-in-place-2026-12-30)): the series silences
  every occurrence, past this one and future ones, until the bell of any of them turns the series back on. A silenced
  occurrence of a silenced series stays silenced when the series is turned back on *(my call)*. While the series is
  silenced, an occurrence's bell offers only **Turn the series back on**: no single occurrence can be turned back on
  inside a silenced series *(my call, after the builder check)*.
- **Which meetings remind:** the ones Today shows, so not cancelled or declined ones; not all-day events; not ones
  he silenced *(my call)*. Tentative and unanswered ones remind like accepted ones *(my call)*.
- **A late start** *(my call)*: VS Code opened, the machine woken, or calendar access granted inside the 5 minutes
  before a meeting gives the 5-minute reminder at once; after the start and before the meeting ends, the start-time
  reminder once (a meeting already half over still gets it: he may be late for it). Two meetings due together give
  one reminder each.
- **A setting**, `teams.calendar.remind` (default on) *(my call)*: off, no notification, dialog, badge or bell.
  With `teams.calendar.show` off there are no reminders either: nothing is read.

### How it works

- **What it reads:** the same Today read as the sidebar (Graph's `calendarView`, every 5 minutes, on Refresh, window
  forward, midnight), plus `type` and `seriesMasterId` in its `$select`, so an occurrence knows its series; the
  Calendar tab's read gets the same two, for its card's bell. After 11:50 PM the reminders also read the first 10
  minutes of tomorrow, so a meeting at 12:00 AM gets its 5-minute reminder *(my call)*. A meeting moved or cancelled
  is caught at the next read; a reminder due before then follows the last read, and a failed read keeps the last
  one's reminders *(my call)*.
- **Timing** *(my call, after the builder check)*: a check each minute compares the clock with the meetings held,
  so a machine waking from sleep catches up at once (the late-start rule) instead of trusting a timer set before it
  slept. It reads nothing; it only compares.
- **One reminder across windows, by claims, not an owner** *(my calls, after the builder check; changed while
  planning: no owner window or lease)*: every signed-in window's Teams works out the same due reminders each minute
  and hands each to its own window's side. A reminder's desktop notification is sent by whichever window claims it
  first (a file made once, as Needs you's TL;DR claims are); its dialog by the first window found in front while it
  is due and unanswered, which claims it the same way. VS Code shows a modal only in the window that asks for it, so
  no window shows another's dialog. With no window in front at the start, the dialog comes when he next brings a
  VS Code window forward during the meeting *(my call, while planning)*. A Join, Snooze or Dismiss in any window is
  written where every window reads it, so their bells and badges follow. One Teams account per machine: the windows
  share Teams' sign-in.
- **What's kept, on this machine** *(my call)*: the meetings and series silenced, and the joined, dismissed and
  snoozed state of today's reminders, in Agentic Works' own storage shared by its windows. Not synced: silencing on
  his laptop doesn't silence on a pod. Entries for meetings that have ended are dropped; series entries stay until
  turned back on.
- **The desktop notification** is the operating system's own (libnotify on Linux, the macOS notification centre),
  sent by Agentic Works, not by VS Code, which has no API for it. On Linux (GNOME) its buttons work; where the
  desktop gives no buttons (macOS without a helper app), the notification says the meeting and when, and the dialog
  comes when he next brings VS Code forward. A click on the notification itself does nothing of ours: an extension
  can't bring its window forward *(my call, while planning)*. If no notifier is available, the
  badge and the dialog still work, and the companion says so once in VS Code's extension host log (the Teams output
  log tells only of a missing companion); a notifier that dies or never answers loses only its buttons, never the
  reminder's other parts *(my call)*.
- **Remote windows (a pod over SSH, a dev container): full reminders** *(Sean picked "3" of: none there, laptop
  windows only, full there too)*. Agentic Works runs where the window's workspace is, so in a remote window it runs
  on the pod, which has no screen. A **companion that runs on the laptop's side** does what needs the laptop: it
  sends the desktop notification and brings back its button presses, shows the dialog, and keeps the claims and the
  answers in the laptop's own storage. The companion is **Agentic Works Audio**, which already is one (VS Code's `ui`
  extension kind, in Agentic Works' extension pack, installed by the installer, released on its own tag): it gets
  the reminder commands, its description says so, and its version goes to 1.1.0 *(my call, while planning: a new
  companion would need its own Marketplace listing, installer step and release flow for two commands)*. So the
  claims above happen on the laptop, across its local and remote windows alike: a laptop window and a pod window due
  the same meeting remind once *(my call)*. The meetings, the silenced list and the timing stay with Teams, wherever it runs; it hands each
  due reminder to the companion. Without the companion (not installed, or VS Code in a browser through code-server,
  where nothing runs on a laptop), a window gets the badge and the dialog only, and its Teams log says so once
  *(my call)*. Two machines whose Teams each remind (a pod and the laptop, both with windows open) are kept to one
  reminder by the companion, as both show on the same laptop; the silenced lists stay per machine, as above.
- **Signed out of Teams, or another account:** reminders stop and pending ones are dropped; the silenced list stays
  with the account it was made for *(my call)*.

### Diagrams

**4. A meeting's reminders: 5 minutes before, at the start, snooze, dismiss**

```
 Teams host (each window,        Companion (laptop side,          Desktop notifier      Teams' shared state
 laptop or pod)                  Agentic Works Audio)                                   (Teams' machine)
   |                                   |                                |                     |
   | [each minute: today's meetings held, the clock compared; late start or wake: catch up]  |
   | [cancelled, declined, all-day, silenced, joined, dismissed, snoozed: none]               |
   |-- badge +1 (Teams icon, this window) while due and unanswered                            |
   |-- remind {key, "in 5 min" | "starts now", focused?} ->|                |                     |
   |                                   |-- claim notify:key (laptop files) |                     |
   |                                   | [first claim]                    |                     |
   |                                   |-- notification + Join·Snooze·Dismiss ->|               |
   |                                   | [no notifier: none; logged once] |                     |
   |                                   | ["starts now", this window in front, claim dialog:key] |
   |                                   |-- dialog: Join · Snooze 5m · Dismiss (Escape = Snooze) |
   |<-- answer (dialog, or the notification's buttons) ---|               |                     |
   | [no companion (code-server, not installed): the dialog from Teams itself, claimed in Teams' shared state]
   |-- Join: open joinUrl outside VS Code; joined --------------------------------------------->|
   |-- Snooze 5m: "starts now" again in 5 min, a new key, until the meeting ends -------------->|
   |-- Dismiss: no more reminders for this meeting -------------------------------------------->|
   |<-- answers given in other windows or on the other machine (each minute: the companion's record, Teams' shared state)
   | [answered: badge −1; a dialog still open answers nothing]                               |
   | [next read: meeting moved or cancelled: its reminders follow]                           |
   | [the meeting ends, the setting off, or Teams signed out: badge −1, nothing more]        |
```

**5. Silencing ahead**

```
 Today row / tab card     Teams host (this window)         Teams' shared state            Other windows' Teams
   |                            |                                |                              |
   | [bell; recurring: This one / The whole series, asked there; closed unanswered: nothing is sent]
   |-- silence it, or the series ->|                             |                              |
   |                            |-- silence {id} or {seriesMasterId} ->|                        |
   |                            |                                |-- changed (folder watch) --->|
   |<-- crossed bell -----------|                                |   crossed bells; no reminder |
   | [bell again; a silenced series: Turn the series back on, asked there]                      |
   |-- turn it, or the series, back on ->|                       |                              |
   |                            |-- turn back on {id} or {seriesMasterId} ->|-- changed ------->|
   |                            | [joined, dismissed, snoozed: kept here too, so every window agrees]
```

### Settled while building

- Snooze on the 5-minute reminder brings the start reminder at the start, not 5 minutes after the snooze
  *(my call, while building)*.
- Only the window whose own notification or dialog got the Join opens the meeting; other windows only record it. Two
  windows applying one snooze agree *(my call, while building)*.
- A start reminder nobody answered is offered again each minute, so the dialog comes when a window is brought
  forward; with a notification still in the GNOME tray, the companion opens the dialog itself when its window gains
  focus *(my call, while building)*.
- One dialog at a time per laptop window set, the companion's included *(my call, while building)*.
- The bell sits just before Join, in the Today row and in the card *(my call, while building)*.
- The dialog has no separate Cancel: Escape or closing it is Snooze 5m *(my call, while building)*.
- A later Join or Dismiss counts even after a Snooze on the other surface while the meeting is live; a dialog answer
  takes the notification down *(my call, while building)*.
- The badge stays through a snooze, until joined, dismissed or ended *(my call, while building)*.
- The companion is found by calling it (which starts Agentic Works Audio), not by listing commands *(my call, while
  building)*.
- Pruning happens only after a successful calendar read; the companion's own folder
  (`~/.config/agentic-works/notify`) drops entries older than 2 days when it starts *(my call, while building)*.
- No reminders folder is opened for an account until Microsoft confirms it at sign-in *(my call, while building)*.

### Known limits

- A dialog Join can, in a narrow race between two windows, be recorded without opening the meeting; Join in Today
  still works.
- If the window that claimed a notification closes before it's answered, no other window shows that notification
  (the dialog still comes).
- Old libnotify without action buttons shows no notification; macOS notifications have no buttons.
- A midnight meeting can miss its 5-minute reminder when no window is focused (unfocused windows read less often).
- A desktop notification still in the tray isn't taken down when the meeting ends.

### Left to the builder (reminders)

Settled by the build:

- How a window learns it is in front: VS Code's window state, corrected since 2026-12-30
  ([note 150](150-window.in-front-and-keyboard.md)). The companion has VS Code's own word alone, which can be wrong for
  as long as he stays there. So since its 1.1.2 Teams tells it whether he is here, with each reminder and each minute's
  look at the answers; either word is enough for the dialog. The claims are files in Teams' shared state and, on the
  laptop, in `~/.config/agentic-works/notify`.
- The notifier: `notify-send` on Linux with its buttons, the macOS notification centre without; the companion brings
  the button presses back.
- The bell's look: a bell, crossed when silenced, just before Join (`media/bell.js`). The dialog's wording: the
  meeting and when, with **Join · Snooze 5m · Dismiss**.
- Tests: the notifier and the clock faked, made-up meetings (Acme, example.com), two hosts sharing one state.

### Where it lives

In the Teams part (`parts/teams`, its [README](../../parts/teams/README.md#reminders)): `src/reminders.js` (what is
due), `src/reminderStore.js` (silenced, joined, dismissed, snoozed, claims), `src/reminderHost.js` (the minute check,
badge, dialog, hand-off to the companion) and `media/bell.js` (the bell in the Today row and the card, and what it
asks); the calendar reads in `src/` beside the chats', the Today section in the sidebar's webview, and the Calendar tab
as a webview panel of its own. In Agentic Works Audio (`parts/agents/audio`, its
[README](../../parts/agents/audio/README.md)): `src/remind.js` (the reminder commands and the dialog) and
`src/notifier.js` (the desktop notification and its buttons).

### Asked in place (2026-12-30)

On works2. The bell of a meeting in a series asked in VS Code's own list, at the top of the window, far from the bell.
Sean: "atm, meeting in series, i asks to suppress for the series or only for once. can we move the choice from vscode
command input entry to the sidebar in-place". So the bell opens a line under its meeting:

```
 10:00  Weekly sync · Room 4B    🔔  Join
          Silence  [This one] [The whole series]
```

With the series silenced the line has one button, **Turn the series back on**. A meeting in no series, or one silenced
by itself, has nothing to ask, and its bell works at once, as before.

The rest is mine:

- **The Calendar tab's card asks in the same way,** in a line at its foot: it has the same bell, and asked in the same
  list.
- **Until an answer is clicked nothing is done.** The bell again, Escape, a click elsewhere, or the keyboard leaving the
  sidebar or the tab takes the line away. So does the series silenced in another window meanwhile, rather than change
  the answers under the mouse. One bell asks at a time. Escape in the filter's box clears the filter too, as it always
  does.
- **"Silence" stands before the two answers.** The bell over them is still on, and says "Remind me": without the word,
  **This one** could be read as the one to be reminded of. The crossed bell's own words, "No reminders", would put the
  answers on a line of their own in a sidebar as narrow as Sean's, some 270 px. With "Silence" it is one line, from some
  260 px on, by the font.
- **While it asks, the bell has no tooltip:** "Remind me" came up over the answers.
- **A double click on a bell or an answer counts once.** A click on either changes what is under the mouse: the line
  goes, and the next meeting's bell or its Join comes; or a card over its meeting grows, and an answer comes. The second
  click does nothing.
- **The keyboard** goes to the first answer as the line opens, and back to the bell with Escape or an answer by the
  keyboard. The list drawn again, as the calendar is read, leaves it on its answer or its bell. After an answer by the
  mouse it isn't put on the bell: a hover's card with the keyboard in it doesn't go with the mouse.
- **The page says what to do,** silence or turn back on, this one or the series, and the host does just that. Before, it
  said only whose bell was clicked, and the host turned round what it found: a click on a bell not yet crossed here, its
  meeting silenced in another window a moment before, turned it on again.
- **A hover's card keeps its size, and its side of the meeting, until it closes.** Its line gone after an answer, a
  smaller card would leave the mouse beside it, and close before the crossed bell is seen.
- **An answer has an edge.** VS Code's secondary button has no fill in some themes, and the three would read as one
  sentence.

**Known limit.** A hover's card, its question with it, still goes when the mouse goes to another meeting.

Tried in a VS Code of its own with made-up meetings, a real mouse and keyboard, a sidebar from 320 px down to 170, and
light, dark and high contrast themes. Built on branch `bell-in-place`, from local main at `3c69ec25c`. Merged locally
into main in `e695bdc7` and included in 1.1.63.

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
   |                          |-- the Calendar tab, at the meeting's card (its own diagram, above)
   |                          | [online: id from the join link, else a meeting chat          |
   |                          |  with the same joinWebUrl, loaded or ≤5 pages of /me/chats]  |
   |                          |-- GET /chats/{id} ----------->|                              |
   |                          |<-- 200 -----------------------|                              |
   |                          |-- open chat ------------------------------------------------>|
   |                          | [404 / 403, or no chat found: remember until reload]         |
   |                          |-- the Calendar tab, at the meeting's card                    |
   |-- join (id) ------------>|-- open joinUrl outside VS Code (Teams joins)                  |
```

**2. The Calendar tab: week and month**

```
 Sidebar           Teams host                  Calendar tab (webview)          Microsoft Graph
   |                   |                               |                               |
   |-- Calendar ↗ ---->|-- create or reveal ---------->|                               |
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

All settled by the build ([Settled while building](#settled-while-building-2026-12-17)):

- The look within the mockups: colours from VS Code's theme variables, sizes and spacing, the tab's icon.
- How meetings at the same time split a week column.
- How the Calendar tab's state is saved, and its code layout.
- Tests: Graph faked, made-up meetings (Acme, example.com); the time zone and "now" injected.

## A new meeting (2026-12-25)

Built on branch new-meeting from local main at `0e7f9fdc1`; merged locally into main in `65b47023` and included
in 1.1.58. Marked as above: *(Sean)* for what he said or agreed, *(my call)* for what I decided.

### Why

Sean: "on the teams calendar, we cannot create a new meeting currently right?" Right: it only read. Asked what a new
meeting should have, he said "room matters". He approved the design as I put it to him, the parts below not marked as
my call *(Sean: "yes")*.

### What Sean sees

- **New meeting**, in the Calendar tab's bar, opens a form at the right of the week or month (in their place in a tab
  under 650 px: [note 314](314-teams.time-off.md)). It was a blue button until 2026-12-27, when it became a word like
  Week | Month, with a line under it while its form is in front. A click on an empty slot of the week opens it at that
  half hour; with the form open, the click moves the meeting there, as long as it was. The week shows the meeting
  being made as a dashed block.
- **When:** the button starts it at the next half hour when today is in the range shown, at 9 AM of the first weekday
  in a later range, and goes back to this week or month from one that is over *(my call)*. Half an hour long; the end
  moves with the start. It ends the day it starts *(my call)*.
- **People:** a name or part of one finds colleagues, and a whole email address is taken as typed, so someone outside
  the company can be asked. Each one added says **busy**, **out of office** or **maybe busy** when they are at that
  time.
- **Room:** the rooms free for the whole time come first, those he meets in most at the top; then those not checked yet;
  then the taken ones, greyed out, which can't be picked. Typing searches them all. A new time checks them again, and a
  picked room that is taken then says so and stops the sending *(my call)*. The names are shown without the start they
  share.
- **Teams link:** on by default.
- **Send** makes the meeting and invites the people and the room; with neither, the button says **Save**. Then the
  form closes and the calendar is read again. What can't be sent says why in the form.
- **The room's answer:** the meeting's card says "Waiting for Room-2 Elm" until the room accepts, and "Room-2 Elm
  declined" if it doesn't. A room that declines within two minutes of the sending gives a VS Code warning too; the
  meeting stands without it.
- **×** closes the form and drops what it held. A reload keeps it, as does another range or view *(my call)*.
- **Not here:** repeating meetings, all-day ones, a note in the invitation, and changing or cancelling a meeting: those
  stay in Outlook. A room's size isn't shown (below).

### Which sign-in can

No one is asked for a new permission *(my call)*. A sign-in whose token lists `Calendars.ReadWrite` (Sean's token file
does; a company's own app may) gets the form. With any other, Agentic Works' own app included, **New meeting** opens
Outlook on the web's own form at that time, and a click on a slot does nothing. A 403 at the sending does the same from
then on, until the token changes. Without calendar access, or signed out, there is no button.

### The rooms

- **Which ones:** a company names its rooms alike, so the setting `teams.calendar.rooms` says how the names start, such
  as `Room-`; the company file fills it in with `teams.rooms`. Empty, the default, the form has no Room field.
- **Why by name:** Graph's list of rooms (`/places/microsoft.graph.room`), which also has their sizes, needs
  `Place.Read.All`, which only an admin can give. The older `findRooms` stops at 100 and mixes in shared calendars. The
  directory (`/users`, filtered by how the name starts) had every room, with its address (tried 2026-12-25).
- **Those he uses most:** counted from the places of his own meetings of the last 60 days. The list is kept for 12
  hours in memory, for this account and this setting.
- **Who is free:** `POST /me/calendar/getSchedule`, which reads although it is a POST. 20 addresses at a time, four
  requests at once: for some 130 rooms it took 26 s the first time and 1 to 2 s after. So the form asks about his 20
  most used first, and the rest once he looks at the list; the answers are kept while the time stays the same.

### Sending

- `POST /me/events`, with the room as an attendee of type `resource`, which is what books it, and as the location. The
  times are in this computer's zone, or in UTC when Graph doesn't know the zone.
- **Never twice:** the form's `key` goes as `transactionId`, so the same meeting sent again isn't made again. Any change
  makes a new key. When no answer came, the form says the meeting may be made already, and to send it again as it is.
- **The rooms' answers** are read with a small request of their own (`isOrganizer eq true`, `id` and `attendees`), only
  when the range has a meeting he organizes, with a place, that isn't over. Everyone's attendees would have made the
  calendar's own read some 40 times bigger. After a sending the meeting is looked at 5, 15, 40 and 120 s later,
  until the room has answered. A failed read of the answers costs only the answers.

```
 page (form)              host (newMeeting.js)            Graph
   | rooms ------------------>| GET /users, calendarView --->|
   |<------- his most used 1st|<-----------------------------|
   | busy (time, 20 rooms) -->| POST getSchedule ----------->|
   |<------------ free / busy |<-----------------------------|
   | send (key) ------------->| POST /me/events ------------>|--> people and room
   |                          |            no answer: x      |
   |<-- "may be made already" |                              |
   | send (same key) -------->| POST /me/events ------------>|  (not made twice)
   |<------------ sent, closes|<-----------------------------|
   |                          | 5, 15, 40, 120 s: its room?->|
   |<-- meetings read again --|<------- accepted / declined -|
```

### Where the code is

`src/newMeeting.js` (what Graph is asked and told, and the form's host side), `media/newMeeting.js` (the form),
`media/calendar.js` (the button, the slots, the dashed block, the card's room lines), `src/calendarTab.js` (passes the
form's messages on) and `src/extension.js` (which sign-in can, and the rooms' answers in the calendar's read).

### Known limits

- Tried against the real calendar for reading only: the rooms, who is free, and a room's answer. No meeting was sent by
  the build.
- Someone whose calendar can't be read shows no mark, the same as someone free; a room then says "can't tell", and can
  be picked.
- A room declining later than two minutes shows in the meeting's card only.

## Parked: a meeting in the main window (2026-12-18)

Sean asked "can we support ms teams meeting screen sharing and the video in the main window of agentic works?" Told
what it would take, he parked it *(Sean: "let's docuemnt this somewhere for now, we will not do that any soon")*.
Nothing is built: Join still opens the meeting outside VS Code, in the Teams app or the browser. What was found that
day, for whoever takes it up:

- **Teams itself can't go in a tab.** teams.microsoft.com answers `X-Frame-Options: SAMEORIGIN` (checked with
  `curl -I`), so it won't load inside another site's page, and a webview is one.
- **Graph gives no live video.** It gives the meeting's join link and chat, and transcripts and recordings
  afterwards. Live media through Graph takes a meeting bot with application-hosted media: a .NET service on Windows
  servers in Azure, each with a public IP, and Graph permissions for raw media
  ([requirements](https://learn.microsoft.com/microsoftteams/platform/bots/calls-and-meetings/requirements-considerations-application-hosted-media-bots)).
  Not something an extension can be.
- **Watching can be done, through Azure Communication Services (ACS).** Its web calling SDK joins a Teams meeting by
  its join link, which the calendar already reads (`onlineMeeting.joinUrl`), and receives each person's video and the
  shared screen. As a Teams user, it receives sharing in Teams' "content-only" layout; standout, side-by-side and
  reporter aren't received
  ([capabilities](https://learn.microsoft.com/azure/communication-services/concepts/interop/teams-user/meeting-capabilities)).
  The SDK runs in a web page, so it could run in a webview, in the main window (not tried).
- **What ACS needs:**
  - an ACS resource in the company's Azure;
  - to join as Sean, not as a guest: an Entra app with ACS's delegated permissions `Teams.ManageCalls` and
    `Teams.ManageChats`, which a tenant can require an admin to consent to, and his Entra token exchanged for an ACS
    one through ACS's Identity SDK
    ([permissions](https://learn.microsoft.com/azure/communication-services/concepts/interop/teams-user/azure-ad-api-permissions)).
    Where that exchange runs, and with which of the ACS resource's credentials, is open;
  - or, as a guest: he joins as an anonymous outside user, usually through the lobby, as the Teams web app's
    anonymous join does, where the tenant allows that
    ([joining](https://learn.microsoft.com/azure/communication-services/concepts/join-teams-meeting));
  - Azure's charge: ACS's usual per-minute rates, with no fee for the Teams interop itself. Microsoft's pricing page
    listed $0.004 a participant-minute; check it then
    ([pricing](https://learn.microsoft.com/azure/communication-services/concepts/pricing/teams-interop-pricing)).
- **The camera, the microphone and his own screen can't be used from a webview.** VS Code 1.148 gives a webview's
  iframe only `cross-origin-isolated` and `autoplay` in its `allow` list, plus `fullscreen`, `local-network-access`
  and the clipboard in some cases: no `camera`, `microphone` or `display-capture` (read from the installed VS Code's
  workbench). A tab can play the meeting's sound and video. Talking or sharing from it would mean capturing them
  outside VS Code and feeding them in, a far bigger job, not looked into.
