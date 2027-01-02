# 512 — Repos: Needs you and Review requests

Back to [500](500-repos-and-prs.md).

Two folders at the top of the Repos sidebar, above Workspaces: the pull requests that wait on you, and all that ask for
your review. Asked and approved 2026-12-26 on works6: "got repos sidebar, can we add a folder? list PRs that requested
the user as reviewer and add needs you folder as well", then "do as you suggest" of the layout below. Built on branch
`review-requests`, from local main at `434ddae4`, merged locally into main in `f6f4275b` and included in 1.1.60.
Marked: *(Sean)* for what he said or agreed, *(my call)* for the rest.

```
REPOS                                  [⟳]
 ▾ NEEDS YOU                             2
     Fix the login redirect            [✓]
     asks your review · acme/atlas #212 · Ben Doe · 2d
     Rotate the signing key            [✓]
     CI failed: build · acme/tools #88 · yours · 3h
 ▾ REVIEW REQUESTS                      58
   ▾ You                                 5
   ▾ Your teams                         53
       (people's, the newest first)
     ▸ Opened by bots                   31
 WORKSPACES
 GITHUB                    ＋ Add Account…
```

## What is in each

- **Needs you** holds only what waits on him *(Sean)*:
  - a PR that asks for his review by name, whoever opened it: awp's `CODEOWNERS` has each of Dependabot's there ask him
    ([note 911](911-repo.security-review.md#dependabot));
  - his own PR that needs a move of his: the ones the PRs tab's badge counts, rules 2, 3, 5, 7 and 9 of
    [530](530-prs.design.md#states), so not one he hid there.
- **Review requests** holds every open PR that asks for his review *(Sean)*: **You**, by name, then **Your teams**,
  people's first and those an app opened under **Opened by bots**. A request to a team stays out of Needs you *(Sean)*:
  most of them are bots' PRs, dozens at a time, that anyone on the team can take.
- A PR two of his accounts see is listed once. Each list has the newest first, by when GitHub last updated the PR.
- At first Needs you and **You** are open and the rest is folded. What he folds is kept with the page's other state.
  Since 2026-12-27 Needs you folds only while it has a PR: empty, its line is plain, with no arrow, and what could not
  be read is said under it *(Sean; [note 620](620-needs-you.teams.md#what-it-looks-like))*. Review requests folds as
  before.

## Out, and back

- **Reviewed:** GitHub ends a request at a review, so the PR leaves both folders at the next reading.
- **His own** leaves once its state needs no move of his.
- **Clear** (the ✓, on hover, always on a touch screen) takes a row out of Needs you until something new happens on the
  PR *(Sean)*: GitHub's updated time moves (a push, a comment, a label), or his own PR's state changes. It stays in
  Review requests, which lists what asks, cleared or not.
- His own PR's clear also ends once it needs no move of his. A failed check that is run again and fails again is news,
  though GitHub's updated time need not move.
- A clear whose PR is in no list is kept for 24 hours, as the PRs tab keeps a hide: GitHub's search leaves an open PR
  out of a round at times.
- **Each of the two kinds can be switched off** *(Sean, 2026-12-27, to my proposal)*, in the Rules tab of the AI Agents
  side bar or in Settings: `pullRequests.needsYou.reviews` for the requests by name, `pullRequests.needsYou.yours`
  for his own. Each is on by default ([note 613](613-needs-you.rule-switches.md)).
  - Off, its PRs leave Needs you and the cat's badge, and nothing else: they stay in Review requests, or in the PRs tab
    and its badge. Nothing is cleared, and the readings go on, so what still waits is back at once when it is on again.
  - The folder's line says "1 rule off" or "2 rules off" before its count, and its hover which, and where the switches
    are. With no row, the folder says "Nothing needs you. Switched off: reviews asked of you."

## The count, and a click

- The cat's badge counts Needs you's rows, from the window's start *(Sean)*. It is a hidden, always empty view's
  (`gannet.badge`), as Email's and Jira's are. His own PRs count on the PRs tab as well.
- A click opens the PR's page in its repo's tab ([520](520-repo-tab.panel.md)), as a click in the PRs tab does *(Sean)*;
  when the tab can't show it, the PR on GitHub.
- **The PR's Claude chat** opens from its row too, since 2027-01-01: on the row's hover, always on a touch screen, an
  icon after the title, left of the ✓ ([note 224](224-tab.open-chat.md#from-a-row-of-a-side-bar)) *(my call: Sean asked
  for it on "each chat, channel, email, jirticket, etc")*. It is the chat the PR's page opens, and a new one starts in
  the repo's first copy here, as from there. For another person's PR no chat is looked for; while one is looked for, the
  line under the row says so. The PR's page doesn't open, and the row stays.
- **On hover** a row says when the PR was opened and when it was last updated, each with its date, its time and how long
  ago *(Sean, 2026-12-28: all but the first "are all old, can we show the date time on hovering over each PR?")*. Its
  age was only at the end of its second line, which a narrow side bar cuts off. Built on branch `pr-dates`, from local
  main at `adbacba62`, merged locally into main in `b8f062ac` and included in 1.1.61.
- ↑ and ↓ move from line to line, Enter and Space do what a click does, and Tab reaches a row's icon and its ✓.
- ⟳ reads these again too.

## How it is made

The PRs part asks GitHub and the Repos part draws, over internal commands *(my call: the PRs part has the accounts, the
rounds and the rate limit already)*.

```
 PRs part                                     Repos part                       page
   | a round ends well, the requests read         |                             |
   |-- gannet.waitingChanged (only on a change) ->|                             |
   |<------------- kestrel.waiting ---------------|                             |
   |-- { needsYou, off, requests, notes } ------->|-- waiting (and the badge) ->|
   |                                              |<------ waitingClear --------|
   |<--- kestrel.clearWaiting { url, mark } ------|                             |
```

- `parts/pull-requests/src/waiting.js` makes the lists; `reviewRequests` in `github.js` asks. Two searches an account,
  `user-review-requested:@me` and `review-requested:@me`, 50 a page and four pages at most; what is left is a line,
  **N more on GitHub**.
- They are read after the panel's own round, at most every 30 seconds, about three points of GitHub's 5,000 an hour each
  time. Refresh reads them at once.
- A throttle, no network and a rate limit are the poller's, as for the panel's own reading. Any other failure keeps that
  account's last list and says so under Needs you.
- `mark` is the PR as its row showed it, so a clear never covers what came in after the row was drawn. The clears are in
  the PRs part's global state (`kestrel.cleared`), read each time, so one window's count in the others.
- `off` is what is said of the kinds switched off, null with none. `switches.js` beside `waiting.js` has their settings
  and those words, and a switch moved counts as a change, so the folder follows at once.
- With the PRs part off, or no account in `gh`, neither folder shows and the cat has no count *(Sean, for the part
  off)*.
- `parts/repos/src/waiting.js` keeps the last answer for a page drawn again, and `media/waiting.js` draws it.
- A row's icon goes the way of the button on the PR's page, through `kestrel.openPullChat`. The PRs part may never have
  read a PR that is only in these lists, so the row's title and whether the PR is his go along.

## Known limits

- Every comment moves GitHub's updated time, so a bot's brings a cleared row back.
- The time on a row is the PR's last update: GitHub's search doesn't say when the review was asked.
- A PR reviewed on GitHub leaves up to a minute later, or later still if GitHub's search is behind.
- The model that takes out what asks nothing of him ([610](610-needs-you.rules.md)) doesn't judge these.
