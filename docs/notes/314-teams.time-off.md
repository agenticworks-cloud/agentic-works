# 314 — Teams: days off and holidays in the calendar

Back to [300](300-teams-and-email.md).

A design, 2026-12-26, from a conversation with Sean on works12, who approved it the same day; built on the branch
`time-off` from `976a932f9`. What Sean said or agreed is marked *(Sean)*; what I decided is marked *(my call)*. The
Calendar tab itself, and the form for a new meeting that this one sits beside, are in
[note 313](313-teams.calendar.md).

Merged locally into main in `8bea03a0` and included in 1.1.59.

**Why.** *(Sean: "once meeting creation work on works11 is merged to main, i want to work on adding vacation request to
the teams calendar")*, then *("when filing can we also look at the company holidays schedule with a drop down for
location, remember location chosen last time? actually, let's show holiday schedule on the team calendar as well")*.

## What it does

- **Only where the company names a program for it** *(Sean)*. Each company files days off in a system of its own, and
  Agentic Works knows none of them. `teams.timeOff` in the company file names the program that answers for it
  ([below](#the-program)). With none, the calendar is as it was: no button, no strip, nothing asked.
- **In the bar:** a location, whose holidays the calendar shows *(Sean: the last choice is remembered)*, and
  **Time off**. Hovering over the location lists those still to come
  ([below](#the-bars-words-and-the-locations-card)). A click on a day's all-day strip opens the form for that day.
- **Holidays** of that location stand on their own day in the week and the month, a weekend's too. They are red, as
  weekends are, since 2026-12-27 *(Sean,
  [note 313](313-teams.calendar.md#sunday-first-weekends-and-holidays-in-red-2026-12-27))*. One that holds for part of
  the location ("Rome only") says so.
- **His days off** stand there as well, the ones waiting for approval in dashes. The card says which, and **Cancel
  request** takes one back that isn't over. A run of days isn't drawn on the weekends and holidays in it.
- **The form**, beside the week: the first and last day, or some hours of one day; the type, with what is left of it;
  a message to the approver, if any. It counts the working days, names the holidays in the range, and lists the next
  three.
- **Review, then Submit** *(Sean)*. Review asks the program what would be requested and files nothing. Its own line is
  shown, and Submit sends that line back: a program is to refuse when it no longer holds. Cancelling goes the same way,
  its line in a dialog over everything.
- **Also show me as out of office in Outlook**, ticked at first *(Sean)*: an entry of his own, "Out of office", all day,
  or for the hours asked for from a time he picks. It invites no one and says nothing of the type or the message. No
  automatic replies are set. Cancelling here deletes it.
  - **The time is under this box,** and there only when it is used: with the box ticked, for less than 8 hours of a day.
    It stood beside the hours before, as if it were asked for too *(Sean, 2026-12-27: "time off request part of day, why
    do we have starting time", when the company's own system has none)*. Built on branch `outlook-time`, from local main
    at `486f2951`, merged locally into main in `b5cca7f8` and included in 1.1.61.
- **In VS Code in a browser, or a remote window,** Time off opens the company's own page instead, where the company file
  names one ([below](#in-a-window-whose-person-is-at-another-computer)).

## Calls made while building

All mine:

- **A holiday with a note counts as a working day**, since it may not be his. The form says so beside the count.
- **What is asked for goes from the first working day to the last** of the range he picked.
- **The type** is the one used last, else the first he has any of.
- **His day off is drawn in place of its Outlook entry**, not beside it. An entry for some hours keeps its block in the
  week, which shows when. Neither gets a reminder.
- **In a tab under 650 px, a form takes the calendar's place** while it is open, New meeting's too; closing or sending
  it brings the calendar back where it was *(Sean, who was "worried that the middle window will not have enough
  space")*. Beside the form, the days of a 500 px tab were 30 px wide. The chat is never folded for it: he may be in
  the middle of something there. A meeting's time is then picked in the form, not by a click on a slot.
- **Read every 30 minutes at most** while the tab is in view, and at Refresh: a program that works a web page takes
  some seconds. What was read last shows at once. Holidays are read again when the program says its copy isn't fresh.
- **A request rejected, or cancelled elsewhere,** leaves its Outlook entry behind. The next read notices, and a notice
  offers **Remove from Outlook**, once. A request filed in the last 10 minutes isn't taken for gone.
- **Submit never takes the focus** when the line arrives: a key meant for another tab would file the request.
- **The Outlook entry belongs to the account it was made in.** With another signed in to Teams, cancelling leaves it and
  says so. An entry Microsoft gave no answer for is sent once more, under the same `transactionId`, so there is one.
- **No sign-in window opens by itself.** The bar shows **Connect** and the system's name while it isn't signed in.
- **One form at a time.** New meeting and Time off keep their words while the other is in front. Both outlast a reload;
  a time-off request has to be reviewed again after one.
- **A failure while filing** reads the list again, since the request may be there all the same, and goes back to Review,
  which says what is asked for already.
- **Not a holidays file in the company's archive.** That was the first idea, and Sean turned it down *("that cannot
  work, as every year, we need a new file")*: the program reads the holidays from wherever the company publishes them.

## The bar's words and the location's card

2026-12-27, on works4. *(Sean, of the bar's Connect, Time off and New meeting: "can we change the style to underlines
like other places? and, when location is chosen, can we show holiday list? maybe in tooltip?")* He said yes to a
picture of what follows, Week | Month included, which was my suggestion.

- **The words** are drawn as Email's Focused | Other is: grey, with a blue line under the one that is on. For Time off
  and New meeting that is while their form is in front, for Week and Month the view shown. Connect never has the line,
  as it opens a sign-in, nor has a New meeting that opens Outlook's form. `test/underlinedTabs.test.js` holds all five
  to the one look ([note 410](410-jira.design.md)). In Ubuntu's font the bar now keeps to one line from 700 px with a
  location picked (734 before), and from 815 with Connect there as well (859).
- **The card** is the one a meeting has, under the location: its holidays still to come, today's too, every one that
  is published, each with its day and its note, under their years. It shows on hover, and with the focus.

All mine:

- **A card, not the browser's own tooltip,** which comes late, goes by itself and can't line the days up. The box's
  old tooltip, what it is for, is left for when no location is picked.
- **Picking a location shows its card at once,** and it stays until the mouse has been on it or on the location and
  left, the focus goes elsewhere, or he presses Escape. The mouse is then where the menu's row was, so its being
  outside mustn't hide the card.
- **Nor does a meeting's card take its place at once,** as the menu can close with the mouse over one: in the first
  build that card came within 100 ms, and the list was gone. It comes when the mouse has gone to a meeting and rested
  there for half a second; one crossed on the way out of the tab brings none. Once the mouse has been on the list or
  the location, cards come at once again.
- **A click on a card's words leaves it open,** a meeting's too, so that a name can be selected; it goes once the
  mouse has left it. The click takes the focus from the location or the meeting, and that used to close the card.
- **It keeps below the location and scrolls in a short tab,** where a meeting's goes above. Over the location, it
  would be in the way of picking another.
- **While the location's menu is open the card is out of sight:** the menu lies over it and is narrower. That is
  CSS's `:open`, from Chromium 133; in an older VS Code the card shows beside the menu.
- **A year that can't be read** says "Couldn't be read.", and with nothing left it says "No more are published yet."

Tried in a real VS Code with real clicks and keys, a made-up company's program and 2026 Dark: a pick, one with a meeting
under the menu, hovering, the menu opened over the card, Tab, both forms, the month, and a tab 206 px high. Not tried on
a Mac, whose menu is the system's own. Built on branch `calendar-words`, from local main at `6e3e4fa6`, merged locally
into main in `4a8342c9` and included in 1.1.61.

## Told what came of it

2026-12-27, on works6. *(Sean, once a request is filed: "how do we let the user know its in pending and when it gets
approved, or how does he cancel", then "where are we going to tell the user")* He said yes to what follows.

- **While a request waits,** Today has a quiet line after the meetings, "Time off Dec 30 · waiting for approval". A
  click opens the calendar at that day, whose card has **Cancel request**. No number on the Teams icon.
- **Approved, or not,** is told in three places: a desktop notification, one more on the Teams icon's badge, and a line
  at the top of Today. The badge and the line stay until he clicks the line, closes it with ×, or presses Dismiss on
  the notification. Folded, Today still shows that line, and only that.
- **In the calendar** an approved day turns from dashes to a solid line, as before. One that wasn't approved used to be
  gone at the next read; it stays on its day, struck out, until **Dismiss** on its card or until the day is over.
- **Submit says what comes next:** "Filed, waiting for approval. You'll be told.", with **Open Calendar**, which goes to
  the day, where **Cancel request** is. In the first build the notice had the program's own words first and no button.
  VS Code shows such a notice as one line, so all but the first third was cut off; the works session found it in a real
  VS Code.
- **With the calendar closed** the program is asked about once an hour, while a request waits and only then, by one
  window. Its list alone: no holidays are looked for. With VS Code closed, he is told as it opens.
- **When the program's sign-in has run out,** a notice says so once, with **Connect**. Nothing opens by itself.
- **Not in Needs you,** and nothing is sent in Teams or by email.

How it knows: `parts/teams/src/timeOffNews.js` writes down each request seen waiting, in a folder every window shares
(`teams/timeOff` in Agentic Works' own folder), and holds each list the program gives against it.

All mine:

- **"Not approved" says "it was rejected, or cancelled in" the company's system.** The program leaves both out of its
  list, so which of the two it was isn't known.
- **What isn't taken for a refusal:** a request first seen in the last 10 minutes, one whose answer isn't well formed,
  and one cancelled here, even if a list read at that moment still had it.
- **Days that are over go without a word,** whatever became of them: a program may leave old ones out of its list.
- **The records are kept once for the computer,** not for each Microsoft account, as the program's sign-in is. They
  show only while he is signed in to Teams with the calendar allowed.
- **Days changed in the company's system** while a request waits are followed at the next read. In the first build
  Today kept the old ones.
- **It isn't a meeting reminder:** `teams.calendar.remind` turns those off, not this.
- **The notification has the buttons Agentic Works Audio gives every one,** Snooze 5m and Dismiss; Snooze tells him
  again in 5 minutes. An **Open Calendar** button there would take a new version of Agentic Works Audio. Until then
  the line in Today is the way to the day.

Built on branch `time-off-told`, from local main at `58161fb1`, merged locally into main in `d98b71b1` and included
in 1.1.61. The notice after Submit and the changed days: branch `time-off-notice`, from local main at `d66998427`,
merged locally into main in `141fdda3` and included in 1.1.61.

## In a window whose person is at another computer

2026-12-28, on works3. *(Sean, of VS Code in a browser, with Agentic Works on a server: "if a user uses the web version
of vscode, will he go through the walkthrough without an issue?")* The company's program for days off was one: it opens
windows on the computer it runs on, to sign in and to say yes to a request. There they are out of his sight, and a
server has no screen for them at all. His own browser is at hand, and with it what a sign-in may ask of his own
computer, such as a passkey. *(Sean, to my proposal that Time off opens the page there: "do as you recommend")*

- **`teams.timeOff.page`**, optional, is the company's own page for asking, an https address. In such a window **Time
  off** opens it in his browser, and there is no form.

All mine:

- **Such a window** is VS Code in a browser, or any remote window (SSH, WSL, a container). One on his own computer is as
  it was, and so is every window when the company file names no page.
- **The word** says on hover where it goes, and never has the line under it. VS Code asks first whether to open the
  page, as it does for any site it hasn't been told to trust. A click on a day's strip does nothing: the page can't be
  told the day. New meeting's form stays in front, and a form that a reload brings back goes.
- **A day off's card** has **Open Acme HR** where it has **Cancel request** otherwise.
- **Days off and holidays show as ever** where the program is signed in on that computer: a tablet can show the VS Code
  of the desktop it was signed in on. On a server they don't, with no sign-in to read them by.
- **No Connect, and no notice of a sign-in that ran out:** either leads to a window out of his sight. A program that
  isn't there isn't spoken of. A read that fails is.
- **A tool of the company's may need such a window too.** `connect.screen: true` in the company file says that its
  `command` sign-in shows one. A window whose person is at another computer leaves such a tool out until it is signed in
  there: no step in Get started, which he can then finish, and no row in Connect Your Tools and on the Connections page.
  It looks once, as it starts, and says so in the log. What Claude Code has been given isn't taken back.

Tried in VS Code 1.151's own web server, with a made-up program, signed in and not. Built on branch `time-off-page`,
from local main at `8175266a8`, merged locally into main in `f2900243` and included in 1.1.61.

## The program

`teams.timeOff` is `{ "name": "Acme HR", "command": ["~/.local/bin/acme-hr", "time-off"], "page":
"https://hr.example.com/time-off" }`. The name shows in **Connect Acme HR** and in what goes wrong. The command is
checked as `teams.codeCommand` is, and runs the same way: no shell, and the email step's `env` in its environment. What
`page` is for is [above](#in-a-window-whose-person-is-at-another-computer).

Each question is one run: a JSON object on its input, one JSON object on its output, then exit. Every value in a
question is text. A day is `YYYY-MM-DD`.

| `ask` | With | Answers `ok: true` and |
| --- | --- | --- |
| `kept` | | `holidays`, as below, from this computer alone; `fresh`: whether they were looked for lately; `signedIn`. At once |
| `holidays` | | `holidays`: `[{ year, url?, problem?, locations: [{ name, note?, days: [{ day, name, note? }] }] }]` |
| `list` | | `requests`: `[{ id, type, from, to, status, said, hours? }]`, his own; `status` is `pending`, `approved` or `other` |
| `types` | | `types`: `[{ name, left }]`, `left` in words, such as `12.5 days available` |
| `request` | `from`, `to`, `type`, `hours?`, `message?` | `line`: what would be requested; `already`: requests on those days, in words. Nothing is filed |
| `request` | the same, and `confirm`: that line | `id`, `done`: what was done, in words |
| `cancel` | `id`, `from`, `to` | `line`. Nothing is cancelled |
| `cancel` | the same, and `confirm` | `id`, `done` |
| `signIn` | | nothing more; it may open a window |

- **When it can't:** `{ "ok": false, "error": "…" }`, a sentence for the person. `signIn: true` beside it when
  signing in would help, `closed: true` when he closed the window himself.
- **`problem`** says why a year's holidays couldn't be read; the calendar then links to `url`, an https address.
- **A request he had rejected or cancelled** is left out of `list`: that is how one is known to be gone.
- One question runs at a time, `kept` aside. It has 5 minutes, and 12 for `signIn`. An answer is at most 4 MB.
- Nothing of an answer is logged. The part takes from each only what is well formed.
- As VS Code closes, a question that only reads is stopped. One with `confirm` is left to finish.

## Where it is

- `src/timeOff.js` (Agentic Works): runs the program. `src/extension.js` offers it to the parts as the service
  `timeOff`, `{ name, page, ask(question) }`, when `src/company.js` read one; `page` only in a window whose person is at
  another computer. It also leaves out the tools that sign in on a screen there (`leaveOutUnseen`).
- `parts/teams/src/timeOff.js`: what is known, asking, and the Outlook entry. `parts/teams/media/timeOff.js`: the bar's
  share, the days and the form. `calendarTab.js` and `calendar.js` pass its messages and draw its days.
- `parts/teams/src/timeOffNews.js`: what waits and what came of it. `sharedFolder.js` is the folder it and the meeting
  reminders keep such things in.
- Kept in the part's storage on this computer: the location, the last type, the days off last read, and which Outlook
  entry belongs to which request.

## Known limits

- **Nothing was filed or cancelled for real by the build.** Reading was tried against one company's system, and a
  request up to its line.
- With no Agentic Works Audio, or on a computer with no notifier, there is no desktop notification: the badge and the
  line in Today say it. On a Mac the notification has no buttons.
- A request seen on two computers is told on both.
- A request filed elsewhere is waited for once the calendar has read it.
- An entry made on one computer isn't known on another: cancelled there, it stays in Outlook.
- An entry he deletes in Outlook himself leaves the day off as it is.
- The Outlook box needs a sign-in that can write to the calendar, as New meeting does; without one it isn't shown.
- A request can't be changed here, only cancelled and made again. One changed in the company's system leaves its Outlook
  entry on the old days.
- Holidays that differ within a location are told by their note alone.
- Where Time off opens the company's page:
  - his browser has to pass what the company asks of one, such as being on the office's network;
  - what he asks for there shows at the calendar's next read, or at Refresh, and is waited for from then on. With no
    sign-in on that computer it isn't shown at all. No "Out of office" entry is made either way;
  - once the program's sign-in there has run out, the days off read last stay as they are, and nothing says so. A window
    at that computer does;
  - a tool with `connect.screen` that was signed in there keeps its row, whose button opens its window there.
