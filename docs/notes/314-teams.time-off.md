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
  **Time off**. A click on a day's all-day strip opens the form for that day.
- **Holidays** of that location stand on their own day in the week and the month, a weekend's too. One that holds for
  part of the location ("Rome only") says so.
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

## The program

`teams.timeOff` is `{ "name": "Acme HR", "command": ["~/.local/bin/acme-hr", "time-off"] }`. The name shows in **Connect
Acme HR** and in what goes wrong. The command is checked as `teams.codeCommand` is, and runs the same way: no shell, and
the email step's `env` in its environment.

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
  `timeOff`, `{ name, ask(question) }`, when `src/company.js` read one.
- `parts/teams/src/timeOff.js`: what is known, asking, and the Outlook entry. `parts/teams/media/timeOff.js`: the bar's
  share, the days and the form. `calendarTab.js` and `calendar.js` pass its messages and draw its days.
- Kept in the part's storage on this computer: the location, the last type, the days off last read, and which Outlook
  entry belongs to which request.

## Known limits

- **Nothing was filed or cancelled for real by the build.** Reading was tried against one company's system, and a
  request up to its line.
- An entry made on one computer isn't known on another: cancelled there, it stays in Outlook.
- An entry he deletes in Outlook himself leaves the day off as it is.
- The Outlook box needs a sign-in that can write to the calendar, as New meeting does; without one it isn't shown.
- A request can't be changed, only cancelled and made again.
- Holidays that differ within a location are told by their note alone.
