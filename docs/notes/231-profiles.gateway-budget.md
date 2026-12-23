# 231 — The gateway budget in a gateway tab's footer

Approved 2026-12-01. Built 2026-12-01 on branch works2, and released in 1.1.27 (see [Built](#built)).

A Claude tab on a subscription shows its usage window in the footer as `13.6h 40%`: the time until the window
resets, then the share left. A Claude tab that runs through a company's LLM gateway shows `—` in that spot, because
the gateway's API key can't read the budget. Most gateways give each person a budget (dollars per period). Today
people find out it's spent when the gateway turns a request away. This note puts the budget in that spot, in the
same form:

```text
[gw] [usage] [index] [sub-agents]  …  [Plan] [27.1d 86%] [fable 91%]
```

`27.1d 86%` means the budget refills in 27.1 days, and 86% of it is left. (The footer as it was then: since 1.1.34
the tab's mark and its profile's name stand where `[gw]` is ([note 230](230-profiles.how-a-tab-connects.md#the-footer)),
and `[usage]` went in 1.1.38.)

Agentic Works can't read a gateway's budget itself. Each gateway reports it differently, usually only on its own
website after the company's single sign-on. So, as with the key (note 101, *A key helper for the company
gateway*), the company file names a program that does that part: `gateway.budgetCommand`. Agentic Works runs it,
reads one small JSON object from it, and shows it. The program keeps the sign-in; Agentic Works never sees it.

## Intent

*(Sean, 2026-11-30: show the gateway budget (used, cap, left, reset date) in "the footer of the composer". He
chose the reading `27.1d 86%`: time to reset, then the share left, like the subscription windows.)*

*(Sean, 2026-12-01: the reading is a link to the gateway's usage page.)*

*(Sean, 2026-12-05: the footer's `[usage]` pill, which opened the same panel as the reading elsewhere, is taken
out, so here too the reading opens the usage panel; the usage page is the panel's Budget row's link. This replaces
the 2026-12-01 link: kept, it would have left the panel no way in on the company's profile. See [Built](#built).)*

**Goals**

- A person on the gateway sees how much budget is left and when it refills, without leaving the tab, before it
  runs out.
- It reads like the subscription's usage, so there's no second gauge to learn.
- It's honest: an old reading looks old, and a sign-in that can't be renewed unseen says so.

**Non-goals (this iteration)**

- Cost per answer: the line under each answer already shows it.
- Changing a budget, asking for more, or anything else that writes.
- A history or a chart of spending.
- Codex tabs, and Claude tabs on a subscription or an API key: unchanged.
- A gateway set up by hand, without a company file: it keeps the `—`.

**Anti-goals** (failures even if it works)

- A reading that is old or wrong but looks current.
- A sign-in window that opens by itself. A window opens only when the person clicks **sign in**.
- The helper's sign-in (a cookie or a token) reaching Agentic Works: on stdout, in a log, on a page or in a setting.
- Load on the gateway: every window of every engineer asking every few seconds.

## What the person sees

**Where.** In the spot where a subscription tab shows `13.6h 40%`, right of the phase pill. Only on a Claude tab
that runs through the company's gateway (its address is one of the company file's `baseUrls` and, since 1.1.34, its
profile is the company's), and only when the company file has a `budgetCommand`. Otherwise the spot keeps its `—` and
today's hover text.

**The reading.** The time until the budget refills, in the subscription's form (`45m`, `13.6h`, `27.1d`), a
space, then the share of the budget left as a whole percent. The percent is rounded so it never overstates what's
left: down for the share left, up for the share used. It follows `agents.meter.display`: with `used`, it shows the
share used, as the subscription's does. The color follows the subscription meter's settings
(`agents.meter.warnBelow`, 25, and `agents.meter.errorBelow`, 10, in percent left): yellow below the first, red
below the second. While an extra budget (below) has money left, the color is yellow at most: requests still go
through.

| State | Reads | Hover |
|---|---|---|
| Before the first reading | `—` | "Reading the gateway budget…" |
| Plenty left | `27.1d 86%` | "Gateway budget: 86% left, $516.09 of $600. Refills Dec 27, 2:57 PM (27.1d). Read 1 minute ago." |
| Low | `27.1d 22%`, yellow | the same, ending "Low." |
| Nearly out | `27.1d 6%`, red | the same, ending "Nearly out." |
| Spent | `27.1d 0%`, red | "Budget spent: the gateway turns requests away until Dec 27, 2:57 PM." |
| Spent, an extra budget covers it | `27.1d 0%`, yellow | "Budget spent; the temporary budget ($42.00 left, until Dec 3, 9:00 AM) is covering requests." |
| No refill date yet | `86%` | "… The period starts with your first request." |
| No budget set | `$83.91` | "The gateway sets you no budget. $83.91 spent this period." |
| Being updated | the reading, in italics | "… The gateway is still applying a change to your budget, so these figures may be out of date." |
| Old | the last reading, in italics | "… Couldn't read the gateway budget at 3:12 PM: <reason>. This reading is from 2:58 PM." |
| Couldn't read, no reading yet | `—`, in italics | "Couldn't read the gateway budget: <reason>." |
| Sign-in needed | `sign in`, yellow | "The gateway sign-in has run out and can't be renewed without you. Click to sign in; a window opens." |
| Signing in | `signing in…` | "Signing in to the gateway: <the helper's latest progress line>. Closing its window cancels." |

**Extra budgets.** A gateway may have other budgets that pay for requests, such as an admin's temporary grant or a
team's budget. The helper lists them (`extras`, below). Each one is in every hover ("Temporary budget: $42.00
left, until Dec 3, 9:00 AM.") and has a row of its own in the panel.

**Old readings.** A reading is in italics when it is more than 15 minutes old, or when the last try to renew it
failed.

**Signing in.**

- Clicking `sign in` starts the sign-in at once; the hover has said a window opens. Closing that window cancels.
  In the two sign-in states the click signs in rather than opening the usage page: signing in in the person's own
  browser wouldn't renew the helper's sign-in.
- A sign-in that ends without a reading goes back to `sign in`. The hover says why: "The sign-in wasn't
  completed." (exit 2), "That took too long." (12 minutes), or the helper's reason (any other failure).
- While a sign-in is needed, an unattended run that fails leaves `sign in` up; only the hover's reason changes.

**Clicking the reading** opens the usage panel, as on any profile, and the panel's Budget row links to the
gateway's usage page: the company file's `usagePage`. Every hover but the two sign-in ones ends "Click for
detail." Until 2026-12-05 the click opened the usage page itself, and the panel was the `[usage]` pill's.

**The usage panel** (opened by clicking the reading, as on any tab) shows the gateway's rows:

- **Profile:** its name and its way ("AI gateway"), as on any tab. Until 1.1.34, **Backend:** LLM gateway, this tab's
  own.
- **Budget:** "$600 per 30 days" (the period only when the helper gives one), a link to the usage page.
- A table in the subscription's form (budget / left / refills). The budget's row: "86% · $516.09 of $600 · Dec 27,
  2:57 PM (27.1d)". Then one row per extra budget: "Temporary budget · $42.00 left · until Dec 3, 9:00 AM". A
  shared one says "shared"; one whose balance isn't known yet says "balance not known yet".
- "$83.91 used since Nov 27, 2:57 PM. Read 1 minute ago."
- The helper's note, when it gives one.
- The line it has today: "The line under each answer shows its tokens and which models answered."
- The refresh button (hidden on gateway tabs today), which reads at once.
- When a sign-in is needed: the reason, and a **Sign in** button that does what clicking `sign in` does.

Amounts are shown in the helper's currency with two decimals (`Intl.NumberFormat`), times as the subscription's
refill times are.

## The company's budget command

```json
"gateway": {
  "name": "Example Co Gateway",
  "keyCommand": ["~/.local/bin/example-gateway-key"],
  "budgetCommand": ["~/.local/bin/example-gateway-budget"],
  "usagePage": "https://gateway.example.com/usage"
}
```

- **Optional.** Without it, nothing in this note happens. It's validated as `keyCommand` is: a non-empty list of
  strings, the first absolute or starting with `~/`. An older Agentic Works ignores the field.
- **`usagePage`** (optional, an http or https URL, validated as `keyPage` is): the gateway's own page for a
  person's usage, which the usage panel's Budget row links to (the reading, until 2026-12-05). The extension host
  opens it from the company file. The tab's page only asks for "the usage page" and never sends a URL; its
  `openExternal` takes the vendors' pages only.
- **How it runs:** as the key command does (`parts/agents/src/keyCommand.js`): argv with no shell, stdin ignored, a
  process group of its own, stdout capped at 64 KiB, progress and errors on stderr, the last stderr line as the
  reason (masked, one line, at most 200 characters). Its environment is the window's, plus the person's address, when
  they gave one, in the variable the company file's `email.env` names.
- **Two ways it's run:**
  - *A reading:* unattended. It must not open a window. After 2 minutes it's stopped (SIGTERM, then SIGKILL).
  - *Sign in:* when the person clicks `sign in`, with `WORKS_SIGN_IN=1` in its environment. It may open a window.
    It gets 12 minutes, as the key command does. Its progress lines (stderr) are shown in the `signing in…` hover
    as they come.
- **Exit codes:**
  - 0: one JSON object on stdout (below).
  - 2: a person has to sign in (on a reading), or the sign-in wasn't completed (on a sign-in).
  - Anything else: a failure, with its reason.
- **The object:**

  ```json
  {
    "limit": 600,
    "used": 83.91,
    "currency": "USD",
    "resetsAt": "2026-12-27T22:57:12Z",
    "since": "2026-11-27T22:57:12Z",
    "period": "30 days",
    "extras": [
      { "name": "Temporary budget", "left": 42, "until": "2026-12-03T17:00:00Z" },
      { "name": "Team budget", "left": 300, "until": "2026-12-31T08:00:00Z", "shared": true }
    ],
    "pending": false,
    "note": "Temporary and team budgets are spent before the regular one."
  }
  ```

  | Field | Needed | Meaning |
  |---|---|---|
  | `limit` | yes | The budget for this period: a number above 0, or `null` when none is set. |
  | `used` | yes | Spent this period, as the gateway counts it: a number, 0 or more. |
  | `currency` | no | An ISO 4217 code. Default `USD`. |
  | `resetsAt` | no | When the period ends and the budget refills (ISO 8601). Missing or `null`: no date yet. |
  | `since` | no | When this period began (ISO 8601). |
  | `period` | no | The period in words, for the panel (`30 days`, `calendar month`), at most 40 characters. |
  | `extras` | no | Other budgets that pay for requests, at most 4 (more are ignored). Each has a `name` (at most 40 characters), `left` (0 or more, or `null` when the gateway doesn't know yet), and optionally `until` (ISO 8601) and `shared` (`true` when others spend it too). Missing or empty: none. |
  | `pending` | no | `true` when the gateway says its figures are still being updated. |
  | `note` | no | One line of plain text for the panel, at most 200 characters. |

  Left = max(0, limit − used); the percent left = 100 × left / limit. Other fields are ignored. An object that
  breaks these rules is a failure: "The budget helper printed something that isn't a budget."
- **Failures read** as the key helper's do: a program that isn't there reads "The budget helper isn't installed.",
  a time-out "That took too long.", exit 0 with nothing printed "The budget helper printed nothing.", and a failure
  with no stderr names the exit code.

## When it reads

- Only while the window has a tab on the company's gateway open. With none, nothing runs.
- When such a tab opens, comes into view, or its window regains focus, if the last reading is more than a minute old.
- About 20 seconds after a tab's Claude ends a turn through the gateway; turns that end close together get one
  reading.
- Every 5 minutes while such a tab is in view and its window has focus.
- At once from the panel's refresh button.
- Right after **Get a key** succeeds, since the company's two helpers may share one sign-in.
- One run at a time per window, none while the key helper runs, and at most one unattended run per 30 seconds
  (the refresh button excepted).
- **Get a key** pressed while a reading runs stops that reading; a reading follows when the key run ends. While a
  sign-in from the footer runs, Get a key is refused: "A gateway sign-in is open in a window; finish it or close
  it, then try again."
- After a failure, the next unattended run waits 1, 2, 5, then 10 minutes. The last good reading stays, in italics.
- While a sign-in is needed: an unattended run only when a gateway tab comes into view or its window regains focus,
  at most once every 5 minutes, and after **Get a key** succeeds. Never a window.
- While signing in: no unattended runs.
- The last reading is kept in the extension's global state, so a new window or a restart shows it at once (in
  italics until it's fresh again).

## Flows

A reading, and the failure it shows most often:

```text
 Gateway tabs      claude (a tab's)    Agents (extension host)        budget helper (company's)     gateway website
 (footers)               |                      |                               |                           |
     |                   |-- turn ends -------->|                               |                           |
     |                   |                      | (20 s; one for several turns) |                           |
     |                   |                      |-- run budgetCommand --------->|                           |
     |                   |                      |   (unattended: no window)     |-- budget request -------->|
     |                   |                      |                               |   (its saved sign-in)     |
     |                   |                      |                               |<-- figures ---------------|
     |                   |                      |<-- exit 0, {limit, used, ...}-|                           |
     |<-- "27.1d 86%", to every gateway tab ----|                               |                           |
     |                   |                      |   [its sign-in expired, renewable unseen]                 |
     |                   |                      |                               |-- renew (company's note)->|
     |                   |                      |                               |-- budget request -------->|
     |                   |                      |   [the gateway can't be reached: exit 1, a reason]        |
     |<-- the last reading, in italics; hover "Couldn't read the gateway budget at 3:12 PM: ..."          |
```

The sign-in that can't be renewed unseen:

```text
 Person / footer        Agents (extension host)         budget helper (company's)       sign-in window
   |                         |                                  |                            |
   |                         |-- run (unattended) ------------->|                            |
   |                         |<-- exit 2 -----------------------|                            |
   |<-- "sign in" -----------|  (unattended runs: on view or focus, 5 min apart, and after   |
   |                         |   Get a key succeeds; one that fails leaves "sign in" up)     |
   |-- click --------------->|                                  |                            |
   |<-- "signing in..." -----|-- run, WORKS_SIGN_IN=1 --------->|                            |
   |   (hover: the latest    |<-- progress lines (stderr) ------|                            |
   |    progress line)       |                                  |-- opens a window --------->|
   |                         |                                  |<-- signed in --------------|
   |                         |<-- exit 0, {limit, used, ...} ---|  (closes the window)       |
   |<-- "27.1d 86%" ---------|                                  |                            |
   |                         |   [window closed: exit 2]   [12 minutes: stopped]   [exit 1]  |
   |<-- "sign in"; hover "The sign-in wasn't completed." / "That took too long." / its reason |
```

## What changes, for the plan

- **The company file** (`src/company.js`): `gateway.budgetCommand`, validated as `keyCommand` is, and
  `gateway.usagePage`, validated as `keyPage` is. Note 101's company file section gets a line for each,
  pointing here.
- **The Agents part:** a budget reader in the extension host, one per window. It runs the command with the key
  helper's runner (made general: a time limit, an environment and a progress callback per run), follows *When it
  reads*, keeps the last reading, and sends it to the gateway tabs with the meter. `getCompanyKey` stops a running
  reading, and refuses while a footer sign-in runs.
- **The footer:** the meter's gateway branch draws the reading instead of `—`, and a click on it asks the host for
  the usage page. The panel's gateway rows show the budget and its extras, and its refresh button is shown when
  there's a budget command.
- **Tests** (company "Example Co", example.com addresses, a fake helper in `test/fixtures/fakeBudgetCommand.js`):
  the validation; the object's rules; the text, color and italics of each state in the table, with and without
  extras; the schedule (nothing without a gateway tab; one run at a time; the waits after failures; none while the
  key helper runs; Get a key stopping a reading); the exit codes of both ways, and a sign-in's failures going back
  to `sign in`; what a click on the reading does (the usage page; the panel without one; a sign-in in the sign-in
  states); that the helper's stdout is never logged.

## Decided

- *(Sean)* The footer of a gateway tab, where a subscription tab shows its usage window.
- *(Sean)* The reading `27.1d 86%`: time to refill, then the share left.
- *(Sean)* The reading is a link to the gateway's usage page. Changed 2026-12-05 *(Sean)*: it opens the usage
  panel, whose Budget row is that link, as the footer's `[usage]` pill was taken out.
- *(Sean)* For his company's gateway, a sign-in that lasts a day and is renewed unseen is good enough to build on.
  How a helper keeps its sign-in is the company's business (its own note).

## My calls

- The command's contract: one JSON object; exit 2 for a sign-in; `WORKS_SIGN_IN=1` for the run that may open a
  window; 2 minutes for a reading, 12 for a sign-in.
- The schedule's numbers: a minute's freshness on view, 20 seconds after a turn, every 5 minutes in view, a
  30-second floor, waits of 1, 2, 5 and 10 minutes after failures, 5 minutes apart while a sign-in is needed,
  italics after 15 minutes.
- The subscription meter's colors and `display` setting apply. The percent never overstates what's left.
- Extra budgets as a list from the helper. While one has money left, the color is yellow at most, and a spent
  budget reads as covered, not as turned away.
- No budget set shows the spending (`$83.91`) instead of a percent.
- Clicking `sign in` starts the sign-in at once; the hover says a window opens, and closing it cancels. A sign-in
  that ends without a reading goes back to `sign in`, with the reason. Unattended runs that fail don't take
  `sign in` down. The `signing in…` hover shows the helper's latest progress line.
- No reading while the key helper runs. Get a key stops a running reading, and is refused while a footer sign-in
  runs.
- A reading only for tabs on the company's own gateway, by address.
- The usage page is a company file field of its own (`usagePage`), not `keyPage`, since a gateway's key page
  needn't show usage. Without it, the reading opens the panel. The panel stays on the `[usage]` button, and the
  sign-in states keep their own click. Since 2026-12-05 the reading opens the panel either way, there being no
  `[usage]` button; the sign-in states still keep their own click.

## Decided in planning

These were left to the builder, or followed from the rules above; the plan settled them.

- **The hover's lines, in order:** the figures (or what replaces them: spent, covered, no budget), the refill,
  "Low." or "Nearly out.", one line per extra, the pending line, when it was read (or the failure), and the click.
  The `—` states end with the click line too, and clicking them opens the usage page (the panel since 2026-12-05).
- **The old reading's line** is "Couldn't read the gateway budget at 3:12 PM: <reason>. This reading is from
  2:58 PM.", not "The gateway didn't answer": the reason isn't always the gateway's (the helper may be missing). When
  the reading isn't from today, its date comes with the time ("This reading is from Nov 27, 4:58 PM.").
- **Money:** a whole-dollar limit shows no cents ("$600"); every other amount shows two decimals.
- **Dates** show the month and day ("Dec 27, 2:57 PM"), not the subscription's weekday, which is ambiguous a month
  out. Ages read "Read just now." and "Read N minutes (hours, days) ago."
- **`display: used`** changes the reading and the hover's first line ("14% used, $83.91 of $600"). The panel's
  `left` column always shows what's left, as the subscription panel's `remaining` column does.
- **A spent budget is covered** by the first extra in the helper's list with money left. An extra whose balance
  isn't known covers nothing: the reading stays red.
- **A refill date gone by** (the helper read just before the refill): the percent only, in italics, and "Refilled
  Nov 29, 2:57 PM; the next reading shows the new period."
- **Every turn's end counts,** refusals included: a turn turned away for its budget is when the reading matters
  most.
- **Runs:** a run serves every request made before it started; requests made while a run goes get one run after it.
  The 30-second floor counts from the last run's start.
- **Get a key:** a reading it stopped is followed by one when the key run ends, whether or not it succeeded; so is
  a refresh pressed meanwhile. Clicking `sign in` while Get a key runs starts nothing, and the hover says "Get a key
  is running; sign in when it's done." Clicking `signing in…` does nothing.
- **While a sign-in is needed,** the hover gives the latest reason: how the last sign-in ended, or an unattended
  reading that failed after it.
- **No budget set** (`$83.91`) has no color.
- **Other words:**
  - a spent budget with no date: "… until it refills.";
  - signing in before the helper's first progress line: "Signing in to the gateway. Closing its window cancels."
    A progress line's own period is dropped;
  - in the panel, "none set", "starts with your first request" and "$83.91 used this period."
- **Reasons Agentic Works writes:** a reading's time-out is "the budget helper took too long"; the others are the
  key helper's, naming the budget helper.
- **The log** (the Output panel) gets each failed run's mode, kind and reason, never the helper's output.
- **The object:** each extra must give `left` (a number or `null`). The JSON may end with a newline.
- **The reading** travels in a page message of its own. Windows share a reading only when they start (through
  global state), not live.
- **The panel:** the Budget row replaces today's "Plan: not reported through the gateway" row, and the reasons
  (pending, a failed read, a failed sign-in) are one line in italics.

## Left to the builder

- Names in code beyond those the plan gives.

## Considered

- **Agentic Works reading the gateway's website itself:** every gateway differs, and the sign-in belongs to the
  company.
- **Budget figures on the gateway's model responses** (headers): the best source, if a gateway sent them. None does
  today; a key's own spend, which some send, isn't the person's balance. If one does later, the reader could take
  them from the relay, with no helper.
- **Showing money instead of a percent** (`$514 left`): Sean chose the percent and the refill time, like the
  subscription's.

## Built

Branch `works2`, released in 1.1.27. There is no pull request: the works session merged it into main (`d3be3c3`). The
plan was deleted after commit `4c6e012`. The README links here: [README](../../parts/agents/README.md).

**Where the code is** (the Agents part is `parts/agents/src/`):

- `gateway.budgetCommand` and `gateway.usagePage` in `src/company.js` (copied to `parts/agents/src/company.js`): the
  two company file fields, validated as `keyCommand` and `keyPage` are.
- `keyCommand.js`: `runHelper`, the key helper's runner, made general (time limit, environment, progress callback,
  abort signal); `unprefix`, which drops a helper's own name from the front of a reason.
- `budgetCommand.js`: `runBudgetCommand` runs the helper in its two modes; `parseBudget` checks the object;
  `READ_TIMEOUT_MS` (2 minutes) and `SIGN_IN_TIMEOUT_MS` (12 minutes).
- `budget.js`: `budgetView` turns a reading into what the footer and panel show (text, color, italics, hover);
  `OLD_MS` (15 minutes) is when a reading turns italic.
- `budgetReader.js`: `BudgetReader`, the schedule and the one run at a time, with its timing constants (`FRESH_MS`,
  `AFTER_TURN_MS`, `POLL_MS`, `FLOOR_MS`, `BACKOFF_MS`, `SIGN_IN_GAP_MS`, `TICK_MS`); it keeps the last reading in
  global state under `agents.gatewayBudget`.
- `extension.js`: `syncBudget` starts and stops the reader as the gateway tabs change; `budgetApplies` says whether
  a window has a budget to show; `budgetView` adds the settings to the reader's state; `runBudget` runs the command.
- `webview.js`: `gwBudget` picks the budget a tab shows (a Claude tab on the company's gateway profile only);
  `muActivate` handles the click on the reading; `drawPlan` draws the usage panel.
- Tests: the company file's is the root `test/company.test.js`, run by `make test`. The rest are the Agents part's
  `test:offline`: budgetCommand (with `test/fixtures/fakeBudgetCommand.js`), budget, budgetReader, host and page.
  Note 101 and the README point here.

**Decisions taken while building**, each with its reason:

- `BudgetReader`'s `setTimeout` and `clearTimeout` default to the global timers when not passed. Only the tests
  inject a clock; no other caller needs the hook.
- While a sign-in is needed, a request to read made on a tab coming into view, before 5 minutes have passed since
  the last run started, is dropped, not held until the gap ends. This follows "at most once every 5 minutes, only
  when a tab comes into view". It goes further: such a request is dropped whatever blocks it (the gap, a run, or the
  key helper running).
- A spawn error with no code reads "the budget helper could not be started", with no parenthesis. The spec gives
  the form with a code only.
- `parseBudget` checks only the four extras it keeps. A fifth and later are ignored, as unknown keys are, so a
  malformed fifth does not make a budget read as "isn't a budget".
- The panel's reason is the pending line, then the failure line. In a sign-in state, the latest sign-in reason
  (needed) or the "Signing in to the gateway…" line (running) takes the failure line's place, and "The gateway
  sign-in has run out…" is left out, since the panel has its own Sign in button.
- The panel's Budget row takes the footer's color (yellow at most while an extra has money left), so the two never
  disagree.
- A spent budget with no refill date, or one whose date has gone by, still gets the refill line ("The period starts
  with your first request." or "Refilled …"): the rule is that the refill line appears whenever the head of the
  hover doesn't give the date.
- When Get a key ends, it clears the line "Get a key is running; sign in when it's done." That line is for while Get
  a key runs; left alone, it would outlive the run until the next reading.
- Before any run, the 5-minute poll counts from the stored reading's age, since the poll counts from the last run's
  start and there is none yet.
- Requests to read made while the reader is inactive (no gateway tab, or no budget command yet) are dropped, not
  owed. Becoming active makes its own request on view.
- A sign-in that ends cancelled puts the sign-in state back where it was, so `signingIn` can't stick.
- A sign-in still waiting for a reading to stop doesn't start if the reader turns inactive, so a click on `sign in`
  just before the last gateway tab closes opens no window.
- A reading that ends while a sign-in waits for it leaves the state at running, and the sign-in still runs: the
  click asked for it, and with a fresh reading the helper just reads.
- A request to read made while a sign-in runs is served after it when the sign-in ends well, or when it ends badly
  and 5 minutes have passed since the last run started (the sign-in's own start included). After a failed sign-in
  shorter than that it is dropped. This keeps unattended reads after a failure rare, and opens no window.
- Fix round 1 also carried three minors in the sign-in hand-off: `signIn` could stick at running and then let an
  unattended reading start a sign-in window (the note says never a window); two runs could start at once; and
  `sign in` could show over a fresh good reading. They sit in the code that round touched.
- `syncBudget` posts the view when the budget starts to apply, as well as `budget: null` when it stops. A fresh
  stored reading starts no run, so without the post a tab coming back to the company's address would show nothing.
- The host test expects the whole usage page URL where the plan wrote a path, because the test's stand-in records
  the whole URL and the key page's tests depend on that.
- The page test's block gained two lines: closing the usage panel an earlier block leaves open on tab a (else the
  first panel click toggles it shut), and clearing the recorded messages after the block (its clicks leave a
  `usagePage` message that a later assertion counts).
- The final fix wave carried five items from the whole-branch review: a helper's environment can't turn a reading
  into a sign-in window (an exported `WORKS_SIGN_IN` is overwritten, so the anti-goal of no unattended window
  holds); a reading that is days old doesn't look newer than a failure (the failure line's date wording changed in
  the same commit); and the review's two "before merge" items: the italic `sign in` and `signing in…` states, and
  page tests of the gateway-tab guard, the note line and a row's level.
- The key command's reasons keep the helper's name in front. This is outside this note's scope, and the name the
  company uses (18 characters) survives masking.
- The review's items set aside, each a small follow-up of its own if it matters: polling while the window has focus
  but the person is away (the note's numbers stand); a second gateway tab opened while one is in view starts no
  read (the in-view poll keeps the reading at most 5 minutes old); a budget of 0 reads as "isn't a budget"; the
  note, period and extras' names are shown unmasked (display text, and the helper keeps secrets off stdout); a
  stored reading is not re-checked on load (only this version writes it); remote extension hosts behave as the key
  helper does; two windows at once are serialized by the profile lock; the open panel is rebuilt per message, as
  `applyTabs` does.

**How the build was run:**

- The offline suite (`npm run test:offline` in `parts/agents`) and `make test` at the root were the checks for the
  build's last tasks, not `npm test`, which also makes live model calls with real logins.
- The final whole-branch review ran over tasks 1 to 7 before this section was written, so its decisions could be
  recorded here.

The reading opening the usage panel on the company's profile too (Intent, 2026-12-05) was built on `works5` from
local `main` at `97ae060`, with the footer's `[usage]` pill taken out (note 220), merged locally into main in
`9e355eb` (2026-12-05) and included in 1.1.38.
`budgetView` no longer gives the `page` action, and its hover's last line is "Click
for detail." with or without a `usagePage`, which now only makes the panel's Budget row a link.

## Known limits

Found in the final review and left, because a person is unlikely to be hurt by them:

- A change to `agents.meter.display`, `warnBelow` or `errorBelow` reaches the footer within a minute (the reader's
  60-second tick), not at once. A setting changes rarely, and the tick already runs for the ages and italics.
- Hiding the sidebar from its context menu leaves a gateway tab counted in view until the next tab or focus change.
  The cost is at most one unattended read per 5 minutes, and no window ever opens.
- Between the gateway file moving and the next tab update, a poll may still run the helper. Its result is hidden.
- A budget that arrives while another tab's panel is open is drawn when that tab is shown. The panel follows the
  tab, so it never shows another tab's reading meanwhile.
- The key command's own reasons keep the helper's name in front of them; it survives masking at 18 characters.
