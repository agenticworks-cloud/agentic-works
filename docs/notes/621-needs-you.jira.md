# 621 — Jira and Confluence: what needs you

Back to [600](600-needs-you.md).

A design, 2026-12-12, from a conversation with Sean on works7. He approved it the same day ("approve"). Built on
works7 the same day, from `0cd57b97` to `d2ef48ca`, plus the docs commits after it, run subagent-driven: a fresh
implementer and a reviewer for each task, then a review of the whole branch and one wave of its fixes. Merged locally
into main in `e03b9547` and included in 1.1.41. What Sean said or agreed is marked *(Sean)*; what I decided is
marked *(my call)*, for him to check. The Jira part's own designs are
[note 410](410-jira.design.md) (Jira) and
[note 420](420-confluence.design.md) (Confluence), and its README is
[here](../../parts/jira/README.md), whose *Needs you* section says what was built. This follows Teams' Needs you,
[note 620](620-needs-you.teams.md), where it can, and Email's, [note 320](320-email.design.md). The calls made while
planning the build are in [Settled while planning](#settled-while-planning-2026-12-12), and those made while building it
in [Settled while building](#settled-while-building-2026-12-12). Since 2026-12-23 clearing or answering a row also ends
the alert on the ticket's or page's own line: [One alert](#one-alert-2026-12-23), below.

**Built.** The plan was `docs/superpowers/plans/2026-12-12-jira-needs-you.md`; the last commit that has it is
`6b17f6ad`. There is no PR of its own: works7 was merged locally into main in `e03b9547` and included in 1.1.41.

## Why

Sean, 2026-12-12: "both email and teams chat have "Need you" folder in the sidebar, do we want the same for jira or
confluence?"

What the Jira part does today falls short in two ways:

- **It forgets what he has opened.** A mention pulses and a new comment turns a ticket bold until he opens the
  ticket. Opening it to glance and closing it again ends the signal, though he hasn't answered.
- **It doesn't see the whole site.** It sees the tree of the selected project and period, his open tabs, and the
  tickets assigned to him. A mention on any other ticket is never seen (410, *What catches Sean's eye*, **Scope**).

## What Sean decided

- **Yes, for both Jira and Confluence** *(Sean: "both", to "the mention you read and didn't answer, or the ticket that
  landed on you without a word")*.
- **What counts, what takes a row out, and what answers**, as in *What counts* *(Sean: "looks good", to my
  playback)*.
- **One Needs you, above the Jira | Confluence switch**, showing Jira and Confluence rows together whichever side is
  picked *(Sean: "sit above")*.

## Goals

- A mention of him anywhere on the site, a ticket newly put on him by someone else, and a comment from someone else
  on his ticket or his page each land in Needs you at the next poll, and the Jira icon's badge counts it.
- A row stays until he answers it or clears it. Opening the ticket or page doesn't take it out.
- A Clear holds in every window and every editor.
- The badge shows in every window from the start, before the sidebar has been opened *(my call, as in 620)*.

## Non-goals

- **Judging what a comment asks.** An agent that keeps only real asks is later, as in notes 320 and 620. (Since 1.1.50
  Email and Teams have one, [note 610](610-needs-you.rules.md)'s *Not for you*; Jira and Confluence are in its *Round
  two*.)
- **Watched tickets.** A comment on a ticket he only watches or created doesn't count *(my call)*: the rows are what
  is put on him, not what he follows. A ticket he reported does count, since 2026-12-22 (rule 4).
- **Changes other than comments, mentions and assignment** on his tickets: a status, priority or due date changed by
  someone else doesn't count *(my call)*. The one exception is a close of a ticket he reported (rule 4).
- **Toasts or sounds** *(my call, as in 320 and 620: the badge is the indicator)*.
- **Jira Service Management's customer portal**, approvals and other request types beyond ordinary issues.

## Anti-goals

- **A folder that fills with noise.** That is why only mentions, assignments and comments from people count, and why
  bots and automation are skipped (*What counts*). The one exception, since 1.1.54, is the close of a ticket he
  reported, an automation's too (Jira's rule 4).
- **A Clear that holds in one window and not another**, or a badge that differs between windows of one editor.
- **Changing the tree, the tabs or the Confluence side.** The pulse, the bold and "new" stay as they are, and still
  end when he opens the ticket or page. (Since 2026-12-23 they end with the row too: [One
  alert](#one-alert-2026-12-23), below.)

## What there is today

As of main `92b524d1`, before this was built:

- **The sidebar** is one webview (`jay.sidebar`, `parts/jira/src/sidebar.js`, `media/sidebar.js`): search, the
  project and period pickers, the Mine | All tree, and a `Jira | Confluence` switch. The Confluence side has its own
  search, a space box, "Mentions", "My pages" and the page tree (`src/confluenceSide.js`).
- **Jira events** (`src/events.js`), kept per ticket in `~/.local/share/agentic-works/jira/seen.json` and merged
  across windows:
  - a mention of him in a comment by someone else, or in the description, pulses the ticket;
  - a comment by someone else on a ticket assigned to him makes it bold;
  - a new epic in the selected project and period is bold and "new";
  - each shows while it is later than the ticket's seen time, which opening the ticket's tab sets.
- **What is polled** (`src/extension.js`, with `src/poller.js`: no overlap, 4× slower unfocused, backoff on 429 and
  503):
  - the view's project, every 60 seconds, for tickets updated since the last poll, then comments of those that moved;
  - the visible tab, every 30 seconds;
  - `assignee = currentUser() AND updated >= "-Nm"` every 5 minutes (`pollMine`), for comments on his tickets.
- **Confluence mentions** (`src/mentions.js`): the CQL `mention = currentUser()`, every 5 minutes. A page or comment
  id that wasn't in the results before is new; content he wrote or last edited is skipped; the first search is the
  baseline. A mention shows in "Mentions" and pulses until opened. It is kept in `seen.json`'s `confluence` section.
- **The badge** is on the sidebar's webview view, set to Jira mentions plus new comments plus Confluence mentions
  (`extension.js`, `sidebar.setBadge`). It shows only once the sidebar has been opened in that window.
- **Assignment isn't noticed.** A ticket assigned to him shows in Mine, unmarked.
- **Bots aren't told apart.** A comment by an automation rule's account counts as someone else's.
- **Signing in** is Atlassian OAuth (`src/auth.js`), with the read and write scopes jay already asks for.

## What counts

*The rules as the code has them on 2026-12-18, beside the other parts', and where the code differs from this section:
[note 610](610-needs-you.rules.md).*

Needs you has one row per ticket or page *(my call, as one row per chat in 620)*. A ticket or page is in it while one
of these holds. In each, "someone else" is a person who is not him: a comment or change by an app, an automation
rule or a bot (an account whose `accountType` is `app`) never counts, but for the close of a ticket he reported
(Jira's rule 4), while a customer or an external collaborator (`customer`) does *(my call)*. An app still changes
whose ticket it is: an automation that assigns a ticket to him or away from him makes it his or not his, for rule 3
and for an assignment's row; only the "assigned" row itself needs a person to have assigned it *(my call, Settled
while building 2)*.

**Each rule below can be switched off** *(note 613)*: Jira's four (`jira.needsYou.mentions`, `.assigned`, `.comments`,
`.reported`) and Confluence's two (`.pageMentions`, `.pageComments`), each on unless its setting is `false`
([note 613](613-needs-you.rule-switches.md)). A rule off takes its rows out of Needs you, and that is all *(note 613)*:

- **The checks and the records go on as before,** so what still waits is back at once when it is on again. The
  tickets' lines in the tree and the pages' lines in Mentions stay as they are.
- **A row with another reason stays,** and shows the newest of those left: a comment on his ticket that also @mentions
  him, or a comment on a ticket that is his and that he reported.
- **What was said with an assignment or a close** is part of that row. With its rule off, it is a comment like any
  other, and has a row while a rule for it is on. A change of his to the ticket still answers it, but a comment that
  @mentions him and came after the assignment or the close waits for a comment of his (rule 1), also while mentions are
  off.

### Jira

1. **A mention of him** in a ticket's description or comments, by someone else, on any ticket on the site *(Sean)*.
   - It leaves when he comments on that ticket after the mention *(Sean)*, or clears it. Editing a comment, his own
     or another's, isn't a comment *(my call, Settled while building 11)*.
   - A status change or reassignment by him doesn't answer a mention *(Sean: "looks good" to the playback, where only
     an assignment is answered by a move)*.
   - A mention in the description is judged by whoever last changed the description *(my call)*: the newest
     description change in the ticket's history, or the ticket's creator at its creation when there is none. One he
     made himself doesn't count.
2. **A ticket newly assigned to him by someone else** *(Sean)*.
   - The row says who assigned it, and shows their comment if they left one at the same time *(Sean)*: a comment by
     the assigner within 5 minutes of the assignment *(my call)*, the newest since his own last comment *(2026-12-23,
     my call: it was the first, and what they said last could show nowhere)*. That comment is the assignment's text,
     not a comment row of its own: a move of his answers the two together (rule 3 says what it leaves) *(my call,
     Settled while building 1)*. When no row shows it (another reason's row is in front, he answered or cleared the
     assignment before the comment came, or someone else assigned the ticket away), the comment counts as any other
     does, by rules 3 and 4 *(2026-12-23, my call: it used to show nowhere; built on the branch `four-fixes`, from
     local main at `0d8532a0`, merged locally into main in `99206757` and included in 1.1.56)*.
   - It leaves at any move of his on that ticket after the assignment *(Sean)*: a comment, a status change, or a
     reassignment, or when he clears it. Any other change of his in the ticket's history (a field, a link, a
     worklog) counts as a move too *(my call)*, and so does editing a comment from the ticket's tab *(my call,
     Settled while building 11)*.
   - It leaves when someone else assigns the ticket away from him *(my call, as rule 3)*, and comes back if it is
     assigned to him again. A read that finds the ticket no longer his takes it that it went away within the read's
     span or before it, so the row goes even when the history read doesn't reach the change; the 15-minute sweep
     reads every assigned row's ticket *(my call, Settled while building 3)*.
   - A ticket created by someone else already assigned to him counts as assigned at its creation *(my call)*.
   - Assigning a ticket to himself never counts.
3. **A new comment by someone else on a ticket assigned to him** *(Sean)*.
   - It stays until he answers it with a comment *(Sean)*, not until he opens the ticket as today's bold does.
   - It counts only while the ticket is still assigned to him *(my call)*: reassigned away, the row goes.
   - It counts only when made after the ticket last became his *(my call, Settled while building 4)*: Ben's comment
     from when the ticket was Carl's doesn't become a row once Ana assigns it to him. Until the ticket's history has
     been read (a ticket today's polls read, with its comments only), a comment within the look-back counts while the
     ticket is his now *(my call, Settled while building 5)*.
   - Each one waits until he answers it, though the row shows only the newest. When a move of his answers a comment
     along with the assignment or the close it was made with (rules 2 and 4), that comment is taken out for good, and
     the newest before it that still waits on him is the row *(2026-12-23, my call: until then it stayed the newest the
     record kept, and what others had asked before it was lost; built on the branch `needs-question`, from local main
     at `0d5de817`, merged locally into main in `30c6d16c` and included in 1.1.57)*.
   - **What a move of his answers when it is no comment** *(2026-12-23, my call)*: any assignment or close before it,
     and with the newest of them still open, what the person who made it had said with it by then. Open means that he
     hasn't moved, commented, cleared it or lost the ticket since, and that nobody has assigned the ticket away or, for
     a close, reopened it; a close counts only while the ticket is his report. When a mention of him came after it, or
     the newest comment by then did and wasn't said with it, that was the row in front, and the move answers no comment.
     Every other comment waits for a comment of his: one made after his move, though within the 5 minutes, and one made
     with an assignment or a close that was over, or had anything newer in front of it. So when he reopens what Ben had
     closed, and Ben asks a minute later "ok, so which account?", that stays a row whatever else he changes.
   - Only the ticket's history says which came first, so it is a read of the history that takes the answered comments
     out. A move he makes from a tab counts at once, by the same rule and what the record knows: a comment that goes
     with the row in front is no row any more, and the newest stays when it waits on its own. An older one, which the
     record doesn't hold, is a row again at the next poll.
   - Each move is judged once, by the first read of the history that has it, and any assignment or close made before
     that move is over from then on. A later read may not show why: a comment he corrected in the ticket's tab may be
     nowhere in Jira's history. So the record keeps his moves from a tab until a read has judged them *(2026-12-23, my
     call: judged again at each read, his next label would pass for the answer to a close he had answered in the tab,
     and take out what Ben asked in between)*.
4. **A ticket he reported, in any project** *(Sean, 2026-12-22: "yes" to counting a comment or a close by someone
   else on a ticket he reported; built on needs-reported, merged locally into main in `a837c908` and included
   in 1.1.54)*. Why: a request he filed in another team's project was answered and closed by its assignee, and he
   learned of it four days later. The ticket was in another project, so the tree never showed it, and Needs you
   counted neither a comment on a ticket he only reported nor a status change.
   - **A comment by someone else** is a row, as rule 3, whoever the ticket is assigned to. It leaves when he comments
     after it.
   - **A close by anyone else** is a row: a change in its history that sets a resolution *(my call: a status change
     alone may not mean done; Jira sets a resolution when a ticket is closed or resolved)*. A close by automation
     counts too *(my call: a request closed unactioned, say for not using the team's form, is his to see, and a
     close is rare, so it isn't noise)*. The row says who closed it, to what status and resolution, and shows the
     comment the closer left within 5 minutes of it, the newest since his own last comment *(2026-12-23, as rule 2)*.
     Of an automation's since then, it shows the one nearest to the close *(2026-12-23, my call: it may say the same
     thing after every close, and its comments are never rows of their own)*. A person's comment is no comment row of
     its own while the close's row is in front, nor once a move of his has answered the two together *(my call, as
     rule 2)*. When no row shows it (another reason's row is in front, he answered or cleared the close before the
     comment came, or someone else reopened the ticket), it is one *(2026-12-23, as rule 2)*.
   - A close leaves at any move of his after it (a reopen, a comment, any change), when anyone takes the resolution
     away (a reopen), or when he clears it. Closed again later, it is a row again.
   - Both count from when he became its reporter, when the ticket was another's report before *(2026-12-23, my call, as
     rule 3 does from when a ticket became his)*: what was said to that person, or closed for them, isn't his to answer.
     Until the ticket's history has been read, a comment within the look-back counts all the same, as in rule 3. On a
     ticket that is also assigned to him, a comment counts by either rule.
   - While someone else is its reporter, neither is a row of this rule. Once it is his again, what waited on him does so
     again, also what no read here had seen before it was another's, and what was said meanwhile may count as well
     *(2026-12-23, my call: that it came back is no row, as an assignment is, so nothing else would tell him, and one
     row too many is better than a question lost)*.
   - A close counts by whose report the ticket was when it was closed, not whose it is when it is read *(2026-12-23, my
     call)*. So a change he made before the ticket was another's, or the one that handed it on, has answered the close
     with what its closer had said (rule 3), though the next read finds it another's. And one closed while it was
     another's is no row once it is his again.
   - Found by its own search, `reporter = currentUser() AND (assignee != currentUser() OR assignee is EMPTY)`,
     updated in the span; a ticket that is also his is read by rule 2's and 3's searches. Whether he is the reporter
     comes from each read of the ticket, the tree's too (a comment on a reported ticket the tree shows is a row before
     the next poll; a close needs the poll's history read); a ticket whose reporter changed away from him shows no row
     of this rule.
   - Its count is `jira.closed` (note 610); a reported ticket's comment counts as `jira.comment`.

### Confluence

4. **A mention of him** on a page or in a comment, by someone else *(Sean)*, as `mention = currentUser()` finds today.
   - It leaves when he comments on that page after it *(Sean: "until he replies on that page")*, or clears it. Any
     new comment of his on the page answers it: a footer or inline comment, or a reply *(my call)*. Editing a
     comment answers nothing *(my call, Settled while building 11)*.
   - Its time and its person are as `mentions.js` judges them today *(my call)*: CQL lists what mentions him now, not
     when the mention was made. A mention in a comment is that comment's, by its author at its creation. A mention
     in a page's body is the first poll that finds the page in the results, by the page's last editor then; later
     edits of a page already in the results, by anyone, change nothing. That first sighting is kept in the record as
     it was, so a newer comment mention on the same page doesn't make a later page edit look like a new one *(my
     call, Settled while building 6)*. A page he last edited himself when it first shows is skipped, as today. At the
     first start, a page counts when it was last changed within the 7 days.
5. **A comment by someone else on a page he owns** *(Sean)*. "Owns" is the page's creator, as "My pages" uses
   *(my call)*: up to 200 of his pages, the most recently changed first, read at the window's first poll, again at
   each sweep, and again in any poll that finds a new comment on a page not in the list, so a page he created since
   counts at once (Settled while planning 1, Settled while building 18).
   - It leaves when he comments on that page after it *(Sean)*, or clears it.

Both kinds of Confluence row follow `jira.confluence.enabled`: off, they aren't checked or shown *(my call)*.

### For every kind *(my calls unless marked)*

- **When one ticket or page has several reasons**, the row shows the newest, and stays until every reason is answered
  or cleared.
- **A newer mention, comment or assignment brings a row back** after an answer or a clear *(Sean)*.
- **A Clear covers what its row shows, and what came before that.** What has come since, or was found and in no row,
  stays, and is a row next *(One alert, below; until 2026-12-23 it covered everything known of that ticket or page up to
  its newest event)*.
- **An edit doesn't bring a row back.** A comment edited to add a mention of him counts only from the next read that
  sees it, and only if it is newer than the last answer or clear. The next poll is such a read, for a comment up to 7
  days old *(since 2026-12-24; until then, on some tickets, none was: Checking)*.
- **A ticket or page he can no longer see** (404 or 403) takes its row out.
- **A deleted comment, or a mention edited out**, takes its fact out when the ticket or page is next read (at a poll
  that returns it, or at the 15-minute sweep), and the row takes the next reason that counts, or goes. That can be an
  older mention or comment on the ticket: its record keeps only the newest of each, so the ticket is read again,
  further back, to find it *(2026-12-23, my call: until then it was lost; Checking)*. What is taken out is named with
  its kind: a mention edited out of a comment that is still there takes out the mention only, and a deleted comment
  takes out both its mention and its comment (Settled while building 7). A comment once seen deleted never counts
  again, as in 620.
- **The first start looks back 7 days**, as 320 and 620 do: mentions, assignments and comments within the last 7 days
  that he hasn't answered. This replaces today's baseline for Needs you only; the pulse and bold keep theirs.

## What it looks like

### Needs you in the sidebar

```
 JIRA                                                ↻  …
 ▾ NEEDS YOU  3
   (BC) ACME-412  Rotate the deploy keys                ✓      <- Clear, on hover
        Ben Carter mentioned you: can you check the staging…
   (AL) ACME-388  Pager rules for the new cluster
        Assigned to you by Ana Lima: take this one, please
   (BC) Release checklist v8                            📄
        Ben Carter commented: the sign-off line is missing
   [ Jira | Confluence ]
   🔍 Search…
   ...
```

- **Needs you is the first section, above the switch** *(Sean)*, with its count on its line. Jira and Confluence rows
  are mixed, newest first, whichever side is picked *(Sean)*.
- **It folds** with a click on its line, or Enter and Space, and stays folded in that window *(my call, as in 620)*.
  Since 2026-12-27 only while it has a row: empty, its line is plain, with no arrow
  *(Sean; [note 620](620-needs-you.teams.md#what-it-looks-like))*.
  When nothing counts there is no count, and one line under it: "Nothing needs you." "Checking…" shows instead until
  the window's first Needs you poll ends, and only while the folder holds no record *(my calls, as in 620)*. A poll
  that ends with some reads failed ends "Checking…" too; one stopped by a throttle, being offline or a lost sign-in
  doesn't *(my call, Settled while building 15)*.
- **A row** has the person's photo, the ticket's key and title or the page's title, and a second line saying why
  *(my call)*:
  - "Ben Carter mentioned you: …", with the start of the comment, or "Ben Carter mentioned you in the description";
  - "Assigned to you by Ana Lima", followed by ": " and the start of their comment when there is one;
  - "Ben Carter commented: …";
  - "Ana Lima closed it as Closed (Done)", followed by ": " and the start of their comment when there is one (since
    1.1.54, Jira's rule 4).
  - A page row carries a small page icon at the right, so Jira and Confluence rows tell apart at a glance.
  - Hovering shows the person, the words' first lines, and the date and time.
- **While a rule is switched off, the heading says how many** *(note 613)*: a dim "1 rule off" or "2 rules off" after
  the count, folded or not, and its hover names them and says where the switches are. In a narrow side bar the count
  is cut first. Empty, the line says "Nothing needs you. Switched off: tickets assigned to you." Neither counts
  Confluence's two while Confluence is off. A row a switch takes out is counted neither as answered nor as cleared.
- **The search box and the project, period and space pickers don't narrow Needs you** *(my call)*: it is the whole
  site's.
- **Clicking a row** opens the ticket's or page's tab *(my call)*. A page row whose reason is a comment, or a mention
  in one, opens the page scrolled to that comment, as a Confluence mention does today; a ticket row opens the ticket
  without scrolling, since the ticket tab has no scroll-to-comment (Settled while planning 3). The row stays until
  answered or cleared *(Sean)*.
- **Clear** is a button on the row, on hover, as in 320 and 620. Its tooltip is theirs: "Clear: done, or not for me"
  *(my call)*. The row goes at once, and within seconds in his other windows and editors; since 2026-12-23 the ticket's
  or page's own line goes quiet with it (*One alert*, below). *(2026-12-13: and always on
  a screen that can't hover, a tablet's, where the tap on a row opens its ticket or page and the list no longer has
  the focus that showed it: note 101, Buttons a finger can reach)*
- **The rows are drawn again at every change**, and the keyboard focus stays on the row, its Clear or the heading it
  was on *(my call, Settled while building 17)*.

### The badge

- **It counts Needs you's rows** *(Sean: "jay's badge counts Needs you instead of today's mentions plus new
  comments")*. There's no badge when none count.
- **Its tooltip names them**, newest first, at most three, as in 620: "3 need you: ACME-412; ACME-388; Release
  checklist v8". Past three, it ends "; and 2 more" *(my call)*. One row reads "1 needs you: …" (Settled while
  planning 6), and a page with no title is named "Confluence page" *(my call, Settled while building 16)*.
- **It shows from the window's start**, on a hidden, empty tree view in the Jira container (`jay.badge`,
  `"when": "false"`), as Email's and Teams' do *(my call)*. At the start it shows the rows of the account jay was last
  signed in as, from the folder, before any request. The sidebar's webview view carries no badge any more.
- **The pulse, the bold and "new" in the tree and the Confluence side stay** *(Sean)*, and no longer add to the badge.
  Since 2026-12-23 they end when the row is cleared or answered, not only on opening (*One alert*, below).

## How it works

### The parts

| What | Where |
|---|---|
| The rules, as pure functions | `parts/jira/src/needsYou.js`, new: whether a ticket or page is in, and why |
| The records, shared by windows and editors | `parts/jira/src/needsStore.js`, new: `~/.config/agentic-works/jira/needs/` |
| The checks | `parts/jira/src/needsCheck.js`, new: its own polls, and what the records and the view say to each other |
| The section, its rows and Clear | `parts/jira/src/sidebar.js`, `media/sidebar.js`, `media/sidebar.css` |
| The badge | a hidden tree view in the Jira container (`jay.badge`), set on every change |
| The reads it needs | `parts/jira/src/api.js`, `src/confluence.js`: a ticket's history, a page's comments |
| What time it is at Jira | `parts/jira/src/serverClock.js` *(2026-12-26)*, told by `src/http.js` at each answer |

### Checking *(my calls)*

- **One Needs you poll every 2 minutes** while the window is focused, 4× slower when it isn't, with `poller.js`'s
  backoff; focusing the window runs it at once. It reads Jira, then Confluence. Each side's searches cover what
  changed since that side's last whole read, less a minute's overlap, and never more than 7 days back nor before the
  look-back's start (Settled while building 8 and 9); the span goes into each search as minutes back (`"-Nm"`).
  - **Jira mentions:** `comment ~ currentUser() AND updated >= "-Nm"`, and on its own
    `description ~ currentUser() AND updated >= "-Nm"`, which a site that refuses it (400) drops for the session
    (Settled while planning 2). Atlassian points to this for finding one's own mentions (JRACLOUD-27594's 2024
    update), but it is a text search and can miss some. So every ticket it returns is checked by reading its
    comments and description and finding his account id in their mentions (`adf.js`'s `mentionsOf`), as today's
    events do. Whether the search finds a mention reliably is a live check (*Known limits*). The tickets today's
    polls already read (the tree, the open tabs, his assigned tickets) are judged for mentions too, so if the search
    finds little, Needs you still sees at least what the pulse sees today, but for a mention in a description: it
    judges only those reads' comments ([note 610](610-needs-you.rules.md), *Found while writing this*).
  - **Jira assignments:** `assignee = currentUser() AND assignee CHANGED AFTER "-Nm"`, and
    `assignee = currentUser() AND created >= "-Nm"`. Each hit's changelog says who assigned it, and when.
  - **Comments on his tickets:** today's `pollMine` search, `assignee = currentUser() AND updated >= "-Nm"`.
  - **Tickets he reported** (since 1.1.54, Jira's rule 4): `reporter = currentUser() AND (assignee != currentUser() OR
    assignee is EMPTY) AND updated >= "-Nm"`.
  - Each ticket these return is read once per poll: the ticket, its history and its comments *(since 2026-12-23 the
    last two once more when that read takes out its newest mention or comment, or finds that the ticket has just become
    his report; since 2026-12-24 those the first search returns are read from further back: both below)*.
  - **Confluence:** `mention = currentUser() AND lastmodified >= now("-Nm")`, and others' new comments anywhere,
    `type = comment AND creator != currentUser() AND created >= now("-Nm") order by created desc`, kept when the page
    is one of his (Settled while planning 1). Each search reads up to 200 hits. Each page they bring in is read: its
    footer and inline comments with their replies, and the people in them.
- **Answers are read from the same reads.** A ticket's comments and changelog say when he last commented and when he
  last moved it; a page's comments say when he last commented there. A row whose ticket or page didn't come up in
  this poll's searches is checked again only when it does, or at a slower sweep every 15 minutes (4× slower
  unfocused; focus doesn't run it, the start and Refresh do), which re-reads each row's ticket or page, assigned rows
  included, so an answer made elsewhere takes the row out within 15 minutes at most. A page row whose mention is in
  the page's body also gets one search of its own at each sweep, `id = <pageId> AND mention = currentUser()`, since a
  poll's search finds only pages changed since: without it, a mention taken out of a body would never leave (Settled
  while building 13). The sweep also reads his pages again, as does a poll that finds a new comment on a page not in
  his list (Settled while building 18). Since 2026-12-23 it also re-reads a page that has no row any more while a
  mention there is still lit in Mentions (*One alert*, below).
- **"Since" is shared, one for each side, and each moves only on a whole read of its side** (Settled while
  building 8). `read.json` in the folder keeps `at`, when the last whole Jira read began, and `confAt`, the same for
  Confluence, so a window opened later starts from them rather than from the 7-day start. A read stopped part way
  (a 429, offline, a lost sign-in) or with a failed search or read leaves its side's since, so the next poll reads
  that span again; the records it already wrote stay, since writing them twice changes nothing. Only a ticket's own
  403 or 404, and the description search refused for the session, don't count as failures. When others' new
  comments number more than the 200 read, the newest are read and `confAt` stays, so the next poll reads the span
  again (Settled while building 9). A window with Confluence off, or still waiting to hear whether Confluence is
  there for this sign-in, reads Jira alone and moves only `at`; Confluence's span waits for a window that reads it,
  and the answer that it is there runs a poll at once (Settled while building 10). Each window still polls on its
  own, as in 620.
- **It goes by the time at Jira, not by this computer's clock** *(2026-12-26, my calls)*. A computer's clock can be
  minutes off, and three of its times were set against Jira's: when a poll began, which is where the next one goes on
  from; when he answered or cleared; and when he lost a ticket. With it more than a minute ahead, a comment made between
  two polls was taken for one already read, and what came after his answer for something answered: both were lost for
  good. With it behind, a row he had answered stayed. Now the time is read from the `Date` of every answer from Jira and
  Confluence. A clock that is right is left as it is. For one that isn't, or is changed, the time is right from the next
  answer on, to within the second or so an answer takes, and never late. The Teams and Email parts have the same file,
  each for its own reasons ([note 310](310-teams.design.md#sending),
  [note 320](320-email.design.md#whose-time-it-is)).
  Built on the branch `sent-once`, from local main at `6a2f62f6`, merged locally into main in `7e823361` and included
  in 1.1.60.
  - **A poll asks Jira one small thing first** (`/myself`), as the clock may have been put right, or wrong, since the
    last answer. That is one request more at each poll. A refusal tells the time too, so the poll goes on after one, and
    the log has it; what stops a poll (*Each ticket or page stands alone*, below) stops it there.
  - **A poll began no later than its first answer came.** Should the clock be set forward while that small thing is on
    its way, only the answer after it tells. The next poll would have gone on from a time still to come.
  - **All that is compared goes by it:** the records and the two sinces; when he opened a ticket or a page, and when
    Mentions found a mention (`seen.json`), so that a line goes on ending with its row (*One alert*, below); and the
    five minutes within which a comment of his whose answer was lost is known again ([note
    410](410-jira.design.md#builders-decisions-from-the-plan)).
  - **The sinces have a new file.** They were in `polled.json`, by this computer's clock. A window still on an older
    version goes on with that one, and the two don't touch each other's. So the first poll of this version reads once
    from the look-back's start, 7 days at most, and finds what a clock ahead had hidden since then.
  - **A since of more than a minute from now is none,** and gives way to the next. A clock put back had left one: until
    it caught up, each search asked for less than no time and found nothing, and then went on from there, so all that
    had come meanwhile was passed over. So does a look-back's start of less than 7 days ago, which a clock ahead had
    left as well: nothing that others wrote before it was judged.
  - **A search counts its minutes as it is sent.** Jira counts them back from then too. They were counted once, at the
    poll's start, so in a poll that took more than two minutes the last searches began too late.
- **Long histories are read far enough.** A ticket's changelog and comments are read newest first, page by page,
  until they are older than the read's start: the span's, or, when it is older, the time of the record's stored
  mention, comment or assignment, so the read covers every fact it may take out (Settled while building 14), or of
  its stored close, so the close's row gains what the closer wrote after the poll that found it *(2026-12-23: until
  then such a comment could be hidden as the close's text and not be in it)*. The comments and the history are read
  from 5 minutes before that start, only to tell what was said with an assignment or a close when the start falls
  between the two: nothing from those minutes is a row of its own *(2026-12-23: until then, what was said just before
  a ticket was assigned to him could show nowhere)*. The history is asked for first, so that a change of his that it has
  is judged with all that was said by then: what comes between the two requests is in the comments, not in the history.
- **A ticket that the mention search returns is read from further back** *(2026-12-24, my call; built on the branch
  `late-mention`, from local main at `728fca6e`, merged locally into main in `31ae23b6` and included in 1.1.57)*. An
  edit can add a mention of him to a comment made before the last poll. That brings the ticket up in the search, but
  the comment is as old as it was, and a read from the last poll on passes it by. So the history and the comments of
  each ticket that `comment ~ currentUser()` returns are read back at least to the latest of five times: his last
  comment, his last clear, the last time he lost the ticket, the look-back's start, and 7 days ago, which is as far as
  any poll goes. That makes no more requests, but for one with each further 100 comments or 100 changes since then. The
  other searches' tickets are read as before.
- **What is taken out may have hidden something older** *(2026-12-23, my call)*. A record keeps only the newest mention
  and the newest comment. When a ticket's read takes one of them out (its comment is deleted, its mention edited out, or
  a move of his answered it: rule 3) and has none of its kind to put in its place, the ticket's comments and history
  are read once more, from the latest of his last comment, his last clear, the last time he lost the ticket and the
  look-back's start: nothing before those can be a row. The history is read from there too, so what was said before the
  ticket became his stays out (rule 3). This happens once for each one taken out. A ticket that became his report within
  the poll's own span is read further back too, each time that happens: it may have been his before that as well, with
  something still waiting on him that no read has found (rule 4). When the second read fails, nothing is written, and
  the next poll or sweep reads the ticket again. Whether one is gone is for the read to say, whatever this computer's
  clock says: the record is taken before the read begins, so what it holds was in Jira by then.
- **A sign-in lost during a poll** stops its reads, and the window signs out once the poll ends, as in 620. The same
  holds when the folder names another account: that window shows nothing in Needs you until it signs in again.
- **Whose the folder is** (Settled while building 12). A sign-in made in this window (Sign In, the sign-in form, a
  sign-in through the token file, a change to the sign-in settings) owns the folder: another account's records go.
  A sign-in restored at the window's start only claims a folder that names no account, so two editors signed in as
  two accounts don't empty each other's; one whose folder names another account shows nothing.
- **Today's polls stay as they are.** The tree, tabs and `pollMine` keep feeding the pulse and the bold. Where a read
  already made for them carries a ticket's comments (the tree's, `pollMine`'s, and a tab's, at its opening and its
  30-second poll), Needs you judges them too, rather than reading again (Settled while building 5). They say which
  authors are apps, as Needs you's own reads do *(since 2026-12-23: Known limits)*.
- **Each ticket or page stands alone.** A 403 or 404 takes its row out; any other failure leaves its record as it was.
  A 429, a 503 or being offline stops the poll's remaining reads until the poller's backoff lets the next one in.
- **The records hold facts, and only move forward**, as in 620: for each ticket or page, the newest mention,
  assignment and comment from others, his newest comment and move, when it last became his and when it last went
  away (Settled while building 4 and 3), the first sighting of a body mention (Settled while building 6), the facts
  taken out, named with their kind (the last 50), and how far a Clear reaches; since 1.1.54 also whether he reported
  a ticket, its newest close by anyone else, and when its resolution was last taken away (Jira's rule 4); and since
  2026-12-23 when he last clicked Clear, and for a page which mentions of him he has answered (the last 50; *One
  alert*, below). Two records of one ticket merge fact by fact, keeping the newer, and unknown keys are kept, so
  editors on different versions share the folder. Rows are worked out from the facts each time, so a window that read
  Jira before another saw his answer can only write an older mention fact, which changes nothing. Being assigned away
  is a fact too (the newest time it was assigned to someone else), so the assignee needn't be kept as a value that
  could go back.
- **The records are shared** as 620's are: one file per ticket or page in `~/.config/agentic-works/jira/needs/`
  (folders 700, files 600), written to a temp file and renamed; each window watches the folder; `account.json` says
  whose the records are, `start.json` keeps the look-back's start, and `read.json` the two sinces. Another account,
  or Sign Out, empties the folder; a lost sign-in keeps it and clears the badge until the sign-in is back.
- **Since 2026-12-23 a ticket's record also says** up to when his moves are judged, as the last read of its history
  left it. It keeps the last 50 moves he has made from a tab since then (rule 3), and since when it is his report, if it
  was ever another's (rule 4).
- **What he does in the part writes at once:** from a ticket tab, a comment, or any other change (a field, a status,
  editing a comment) as a move; from a page tab, a new comment or reply; and Clear. The next poll confirms it.
- **Tests never touch the real folder.** Its path can be set by the tests.

## Flows

A mention on a ticket outside his tree, opened, then answered in the browser, in two windows:

```
 Jira / Confluence        Jira part (window A)          needs/ folder                 Jira part (window B)
   |                             |                            |                             |
   |<-- JQL: comment ~ ... ------|                            |                             |
   |-- ACME-412 ----------------->|                           |                             |
   |<-- GET ACME-412 comments ---|                            |                             |
   |-- Ben's comment, mentions him->|                         |                             |
   |                             |-- write: mention, Ben's -->|-- watch: changed ---------->| row, badge 1
   |                             | row, badge 1               |                             |
   |   (Sean opens ACME-412 in window A: the row stays)       |                             |
   |   (Sean comments on ACME-412 in the browser)             |                             |
   |<-- JQL: comment ~ ... ------|  (ACME-412 updated since)  |                             |
   |-- ACME-412 ----------------->|                           |                             |
   |<-- GET ACME-412 comments ---|                            |                             |
   |-- his comment, after Ben's ->|                           |                             |
   |                             |-- write: his comment ----->|-- watch: changed ---------->| badge 0
   |                             | badge 0                    |                             |
   |<-- JQL: comment ~ ... (B's own poll, sent before he answered) --------------------------|
   |-- ACME-412, Ben's comment only ------------------------------------------------------->|
   |                             |                            |<-- write: mention, Ben's ---|
   |                             |                            | [merge: nothing newer;      |
   |                             |                            |  his comment is still after |
   |                             |                            |  Ben's, so no row]          |
```

An assignment with a comment, answered by a move, then a throttled poll:

```
 Jira                     Jira part (window A)          needs/ folder
   |                             |                            |
   |<-- JQL: assignee = currentUser() AND assignee CHANGED AFTER since
   |-- ACME-388 ----------------->|                           |
   |<-- GET ACME-388 changelog, comments                      |
   |-- assigned by Ana 10:02; Ana's comment 10:03 ->|         |
   |                             |-- write: assigned, Ana --->| row: "Assigned to you by Ana Lima: take this one…"
   |   (Sean moves ACME-388 to In Progress from its tab)      |
   |                             |-- write: his move 10:20 -->| badge 0 at once (Ana's comment is the
   |                             |                            | assignment's text, not a row of its own)
   |<-- next poll: JQL ----------|                            |
   | [429 Too Many Requests]     |                            |
   |-- 429, Retry-After -------->| backs off; no record changes; rows and badge stay; "since" stays
```

A comment on his page, while the window's sign-in is lost part way through a poll, then a sweep:

```
 Confluence               Jira part (window A)          needs/ folder
   |                             |                            |
   |<-- CQL: mention = currentUser(), changed in the span     |
   |-- nothing new -------------->|                           |
   |<-- CQL: others' comments, created in the span, newest first
   |-- Ben's comment on "Release checklist v8", one of his pages ->|
   |<-- GET the page's comments --|                           |
   |-- 401: the sign-in is gone ->|                           |
   |                             | stops the reads; neither "since" moves; signs out when the poll ends;
   |                             | the records stay, the badge clears until he signs in again
   |   (Sean signs in again)     |                            |
   |<-- next poll, from the same "since": both searches again |
   |-- Ben's comment, again ----->|                           |
   |<-- GET the page's comments --|                           |
   |-- Ben's comment ------------>|-- write: comment, Ben's -->| row, badge 1
   |   (Sean replies on the page in the browser)              |
   |<-- sweep: GET the page's comments (every row's page)     |
   |-- his reply, after Ben's --->|-- write: his comment ----->| badge 0
```

## Constraints

- **No new Atlassian permission.** Searches, comments, changelogs and Confluence comments are read with the scopes jay
  already asks for *(Sean, from the playback)*.
- **Tests never touch the real `~/.config/agentic-works`, `~/.cache/agentic-works` or `~/.local/share/agentic-works`.**
- **The tree, the tabs, the pulse, the bold and the Confluence side are unchanged**, apart from no longer adding to
  the badge (until 2026-12-23: *One alert*, below).
- **Public repository.** No company names. Examples use Acme Works, Example, and made-up people.

## Left to the builder

All settled while planning and building; each is in its section now.

- The records' shape and file names, and the store, which started as a copy of Teams' `needsStore.js` (parts don't
  load each other's files).
- The CQL that narrows comments to his pages: none was needed (Settled while planning 1).
- How the section is drawn and folds, and how Clear looks, within *What it looks like*.
- How the hidden badge view is registered, as Teams' is.
- Where today's reads are shared with Needs you, within *Checking*.

## Known limits

Expected from the design:

- **The Jira mention search is a text search.** Atlassian has no exact "mentions me" search, and `comment ~
  currentUser()` can miss some mentions. Every hit is checked, so there are no false rows, but a miss is never seen.
  How well it finds them on the site is a live check.
- **Each poll looks back to the last good one**, so nothing is missed between polls, but a mention made while VS Code
  was closed for more than 7 days is not seen.
- **An answer made elsewhere on a ticket that doesn't move again** is seen at the 15-minute sweep, not at once.
- **Any comment after a mention answers it**, even one about something else, as in 620.
- **Of several comments made with a close or an assignment**, within its 5 minutes, the row shows one: a person's
  newest, as a comment's row does, or an automation's nearest to the close. The others are seen on opening the ticket.
- **Words he cleared, or answered with a move, can come back as such a row's text**: when the same person closes the
  ticket, or assigns it to him, within 5 minutes of saying them. The text leaves out only what came before his own last
  comment.
- **Comments on pages he edits but didn't create** don't count.
- **Whether VS Code shows a hidden view's badge** before the sidebar opens is still Email's live check.
- **The folder has no lock**, as in 620.
- **The records stay until Sign Out:** one small file for each ticket or page that needed him since the first start.
- **A mention in a Confluence page's body is dated by when a poll first finds it**, and named after the page's last
  editor then, who may not be who wrote it. CQL doesn't say when a mention was made.
- **Each window polls on its own**, so two open windows make twice the searches, as in 620.

Found while building:

- **Confluence events made while no window could read Confluence** (Confluence off, refused, or not answering) are
  read once a window can again, but only those within the last 7 days; older ones are missed.
- **Replies nested deeper than one level in a Confluence thread aren't read.** A mention there is found by the
  search, but its comment isn't read, so it makes no row; and his own reply that deep doesn't answer. How deep the
  site nests replies is a live check.
- **A comment by an app, seen through today's polls** (the tree, a tab, `pollMine`), can show as a row until Needs
  you's next read of that ticket, at its poll or the sweep: those reads don't say whether an author is an app.
  **Fixed on 2026-12-23** (needs-question): they say it. It hid more than it showed: the app's comment took the place of
  a person's before it in the record, and dropping it left neither.
- **More than 200 new Confluence mentions of him within one poll's span** (after a long absence, on a busy site):
  only 200 are read, in no set order, and the span isn't read again, so the rest are missed.
- **While more than 200 others' comments keep landing on the site within each span**, Confluence's since never moves
  and each poll reads up to 7 days back, the newest 200 only.
- **Comments only on his 200 most recently changed pages count.**
- **On a busy site his pages' list is read again on most polls:** any other person's new comment on a page not in
  the list makes the poll read the list again (Settled while building 18), so that is one more Confluence search per
  2-minute poll. Accepted as cheap.
- **The first time a new build polls a folder that an older build of this work wrote**, it reads Confluence's last 7
  days again, once: harmless extra requests.
- **"Checking…" can last** while every poll is stopped (offline, throttled, the sign-in lost) and the folder holds no
  record.
- **A change to the user's sign-in settings makes every open window own the folder**, so a window whose workspace
  points at another site, signed in as another account, empties this account's records.
- **The folder has no lock** (above): two windows writing `read.json` in the same instant can move a since back, so
  a span is read twice; nothing is lost.
- **A record remembers the last 50 facts taken out of it.** A ticket with more deleted comments or edited-out
  mentions than that (since 2026-12-23 also comments answered with their assignment or close) could show an old one
  again.
- **Each ticket read costs one more request** to learn how long its history is, and a page's comments are read one
  thread at a time.

Found on 2026-12-23, on the branch `needs-question`:

- **What was lost before then is back only here and there.** A record that has let go of an older question doesn't know
  of it. The question is a row again only when a read goes back past it, as it may at the first read of a ticket whose
  closer's words he had answered with a move; otherwise the ticket's next comment is a row, as any is. A window still
  running an older version can lose one as before. And what he had answered with a move before then can be a row once
  more, should a newer comment on the ticket be deleted.
- **A computer clock that is off can hide what others do,** as it could before. The times compared are Jira's, but for
  those this computer gives: when a poll began (the next one starts there, less a minute), when he acted in a tab, and
  when he lost a ticket. With its clock more than a minute ahead of Jira's, some of what others write is never judged;
  a comment that mentions him is, since 2026-12-24 (*Checking*). Off by any time, either way, it can put a move he made
  from a tab on the wrong side of what someone did around then, so that rarely a row stays, or a comment goes, that
  shouldn't. **Fixed on 2026-12-26** (sent-once): it goes by the time at Jira (*Checking*). Left as they are: the times
  a clock that was off had already put in the records and in `seen.json`, and those a window on an older version still
  puts there; and the ages the sidebar shows, by this computer's clock. Of two such times the later one counts. So one
  that is too early lasts until he next answers or opens that ticket, and one that is too late until it is that time at
  Jira: until then, what others write there is taken for answered or seen. A clock set forward in the very second in
  which a comment or a change of his from a tab is on its way still leaves such a time, as only the next answer tells.
- **A Clear can bring up what a move of his had answered.** Ben closes a ticket, and says something more a minute after
  the poll that found the close; he reopens it in Jira, and clears the row before the next poll. The Clear covers the
  close, all that the row showed, so the next read finds no row in front at his move, and Ben's words are one of their
  own. He hasn't seen them in Needs you, and one row too many is better than a question lost.
- **What was in front when he made a change can be gone by the next poll:** a mention edited out, a comment deleted. The
  record still has it, unless the tree's read has put a newer one in its place by then. If so, his change is taken to
  have answered the assignment or the close behind it, and what was said with that is no row any more. The other way
  round, an edit made after his change can make an older comment mention him. That one then counts as in front, and what
  his change had answered is a row once more, until he clears it.
- **Until the next poll, his change from a tab is judged by the record alone.** An older comment that it doesn't hold is
  missing till then, and one that his change answered can be a row for a moment, if the ticket's reporter changes just
  after it.
- **A mention that an edit adds to an older comment can go unseen,** as before: on a ticket that isn't his, and is
  neither in the tree nor in a tab. A poll counts only the comments made since the last one, less a minute, so an edit
  made three minutes after the comment can be too late. **Fixed on 2026-12-24** (late-mention): what the mention search
  returns is read from further back (*Checking*). An edit to a comment more than 7 days old is still seen only by the
  tree's read and a tab's. One to a comment from before he last commented on that ticket, or cleared its row, makes no
  row, by the rule for edits (*For every kind*).

## Asked of Sean (2026-12-12)

1. **Jira or Confluence too?** Sean: "both", to the mention read and not answered, and the ticket that landed on him
   without a word.
2. **What counts, what takes a row out, and what answers.** Sean: "looks good".
3. **Where it goes.** Sean: "sit above", above the Jira | Confluence switch.

## Settled after the builder check (2026-12-12)

A builder read this note against the code before Sean did. No question needed Sean; these are my calls, each in its
section:

1. **If the Jira mention search finds little**, Needs you still judges what today's polls read, so it sees at least
   what the pulse sees today (*Checking*).
2. **A Confluence mention's time and person** are judged as `mentions.js` judges them today; any comment of his on
   the page answers it (*What counts*, rule 4).
3. **An assignment row leaves when someone else assigns the ticket away**, and any change of his in the ticket's
   history counts as a move (rule 2).
4. **Customers count as people; apps don't** (*What counts*).
5. **A deleted comment or a mention edited out** takes its fact out at the next read (*For every kind*).
6. **"Since" is kept in the folder and moves only on a whole poll**; long histories are read back to it; a lost
   sign-in or another account's folder is handled as in 620 (*Checking*).
7. **The first flow** now shows window B's own poll, and that a late write merges with no change, rather than being
   refused; a third flow shows a comment on his page and a sign-in lost part way through a poll.

## Settled while planning (2026-12-12)

My calls, made while planning the build. The plan was `docs/superpowers/plans/2026-12-12-jira-needs-you.md`.

1. **Comments on his pages:** one site-wide CQL for others' new comments since the last poll, kept when the comment's
   page is one of his (up to 200 of his pages, refreshed at each sweep). No site-specific CQL; this settles what
   *Left to the builder* left open.
2. **The description mention search runs as its own JQL** (`description ~ currentUser()`); if the site refuses it
   (400), it is dropped for the session and the comment search goes on.
3. **Opening a Jira row opens the ticket**, without scrolling to the comment: the ticket tab has no scroll-to-comment
   today. A page row opens the page at its comment, as a Confluence mention does.
4. **Photos** are the person's Atlassian avatar when the API gives one (the sidebar's content policy gains
   `img-src https:`), else initials.
5. **Worklogs answer an assignment** through the time-tracking entries they leave in the ticket's history; worklogs
   aren't read on their own.
6. **The badge's tooltip** says "1 needs you: …" for one row, and "N need you: …" for more.
7. **The intervals:** the Needs you poll every 2 minutes while focused, the sweep every 15 minutes, both 4× slower
   unfocused.

## Settled while building (2026-12-12)

My calls, made while building, including those made in the review of the whole branch. Each is in its section too.

1. **The assigner's comment made with an assignment is the assignment's text**, never a comment row of its own,
   whether or not the assignment is still open: answered by a move, the ticket shows no row (rule 2, the second
   flow). *(Since 2026-12-23, only while the assignment's row is in front, or once a move of his answered the two
   together: rules 2 and 3.)*
2. **Apps change whose ticket it is.** Becoming his and going away follow any author's assignment change, an
   automation's included; only the "assigned" row itself needs a person to have assigned it (*What counts*).
3. **A read that finds the ticket no longer his takes it as gone away** within or before the read's span, and the
   sweep reads every assigned row's ticket, so an assignment row leaves when someone else assigns the ticket away
   (rule 2, *Checking*).
4. **A comment counts only when made after the ticket last became his.** The record keeps when that was, from a real
   read of the history (the newest assignment to him, or a creation already assigned to him); it moves only with a
   newer such read (rule 3, *Checking*).
5. **What today's polls read counts too:** a ticket's comments read by the tree, `pollMine` or a tab (at its opening
   and its 30-second poll) are judged without its history; a comment there counts while the ticket is his now, and
   never one older than when it last became his, once that is known (rule 3, *Checking*).
6. **A page-body mention's first sighting is kept** in its own place in the record, kept once set and gone only when
   the mention is taken out, and the mention is dated from it: later page edits change nothing (rule 4, *Checking*).
7. **What is taken out is named with its kind** (mention, comment, assignment): a mention edited out of a comment
   that is still there takes out the mention only, and a deleted comment takes out both (*For every kind*). *(Since
   2026-12-23 a move of his takes out the comment it answered with its assignment or close: rule 3.)*
8. **Two sinces in one file,** Jira's and Confluence's, each moved only by a whole read of its side: any failed
   search or read leaves it, apart from a ticket's own 403 or 404 and the refused description search. So a window
   with Confluence off doesn't skip the span for others (*Checking*).
9. **Each span reaches at most 7 days back.** Others' new comments are searched newest first, and when there are more
   than the 200 read, Confluence's since stays, so the next poll reads the span again (*Checking*).
10. **A Confluence still being probed doesn't hold Jira back:** until the probe says Confluence is there for this
    sign-in, the poll reads Jira alone and moves only Jira's since; the probe's answer runs a poll at once
    (*Checking*).
11. **Editing a comment is not a comment.** On Jira it is a move, so it answers an assignment only (since 1.1.54 a
    close too, Jira's rule 4); on Confluence it answers nothing. Only a new comment (and on Confluence a new reply)
    answers a mention or a comment (rules 1 to 5, *Checking*).
12. **A sign-in made in this window owns the folder**, and another account's records go; a sign-in restored at the
    window's start only claims a folder that names no account, so two editors on two accounts don't empty each
    other's (*Checking*).
13. **The sweep searches once more for each page row whose mention is in the body**
    (`id = <pageId> AND mention = currentUser()`), since otherwise a mention taken out of a body never leaves: one
    search per such row every 15 minutes (*Checking*).
14. **A ticket's read goes back to its oldest stored mention, comment or assignment** when that is older than the
    span, so it covers what it may take out, though reads lengthen as records age (*Checking*). *(Since 2026-12-23
    to its stored close too, and 5 minutes further; and when it takes out the newest mention or comment with none to
    put in its place, the ticket is read once more, back to what he last answered or cleared.)*
15. **"Checking…" ends with a poll that ended**, though some of its reads failed; only a poll stopped by a throttle,
    being offline or a lost sign-in leaves it (*What it looks like*).
16. **A page with no title** is named "Confluence page" in the badge's tooltip (*The badge*).
17. **Drawing the rows again keeps the keyboard focus** where it was, so a poll doesn't take it off the section
    (*What it looks like*).
18. **His pages' list is read again in a poll that finds a new comment on a page not in it**, once in that poll,
    before the comments are kept or left: a page he created since the list was read counts at once. When that read
    fails, Confluence's since stays, as at any other failed read (rule 5, *Checking*).

## One alert (2026-12-23)

*(Sean, of Teams, and of "many cases": "when i clear it up in needs you folder, it does not clear up the alert on the
teams chat line, vice versa. suggest", then "yes" to the two rules of
[note 620](620-needs-you.teams.md#one-alert-2026-12-23).)* Built on works6g, from local main at `0d5de817`, merged
locally into main in `93be2202` and included in 1.1.57.

A ticket or a page showed two alerts here too: its row in Needs you, and its own line. The line pulses, turns bold or
says "new" in the tree, with its epic's, or pulses in Confluence's Mentions. It ended only when he opened the ticket or
page, so what he had cleared or answered stayed lit.

- **Clearing the row, or answering anywhere, ends the alert on the line too** *(Sean)*.
- **Opening the ticket or page still leaves its row** *(Sean)*: no model judges these rows
  ([note 610](610-needs-you.rules.md#round-two)), so nothing says which of them ask him something. It ends the line's
  alert, as before.

How *(my calls)*:

- **The line asks the row's record at each look** (`doneTo` in `needsYou.js`): what it lit up for is over once he has
  cleared, or commented, as far as it. Nothing is written in `seen.json`, so a Clear never counts as opening the ticket.
- **Clear covers the row he saw.** The page sends the time of what the row showed with the click. For a ticket closed or
  given to him with a comment, that is the comment's time, when the row had its words: the words can come some minutes
  after the change they go with. What came since and wasn't drawn yet stays, in a row of its own, and keeps the line
  lit. So do words that came only after the row was drawn, whichever read found them *(on the branch `needs-question`;
  before, those that the tree's read had found went with the row, which hadn't shown them)*.
- **With no row left on the ticket, a Clear covers all that its line showed at the click,** also what has no row of its
  own: an automation's comment, an epic that was new. The record keeps when he clicked (`clickedAt`), beside how far
  that covers the row (`clearedAt`). A later event lights the line again. A move of his covers what came before it the
  same way.
- **While a row is left, the line stays lit for it:** a mention after which he only moved the ticket, say, or what
  someone had asked before the close that his move answered (Jira's rule 3).
- **What he cleared doesn't come back with a later row.** The later one lights the line for itself alone.
- **A mention that an edit adds to an older comment** lights the line by the time of the edit. Since 2026-12-24 it is a
  row too (*Checking*), and a Clear of that row ends both. When he has commented or cleared since that comment was made,
  only the line shows it.
- **An answer made in Jira itself counts** as soon as a read here has it, the tree's own too, so a mention he has
  answered doesn't light its line for a moment first.
- **Mentions leaves out what is over in its page's record** (`mentionOver`): a mention he has answered, or one from
  before he cleared the page's row. A mention in a comment is as old as the comment, one in a page's text as Needs
  you's first sighting of it, and one Needs you never had as when Mentions found it. So one that only Mentions finds,
  after his Clear, stays: he can't have seen it.
- **What he has answered on a page goes by the thread.** A reply of his answers the mentions in its own thread, a new
  comment at the page's foot those at the foot, and any new comment the one in the page's text. A comment in another
  thread takes the page's row out all the same (Confluence's rule 4) and leaves the mention lit in Mentions: he may not
  have seen it. One from the page's own tab here answers every mention the record has of the page, since they are in
  front of him there.
- **The sweep also reads a page that has no row any more while a mention there is still lit,** so an answer made in the
  browser ends that one too, within 15 minutes.
- **The whole view is drawn again when the records change,** so the lines follow in every window within a second.

**Known limits:**

- **After a sign-in as another account with no Sign Out between,** the records go and `seen.json` stays, so a line he
  had cleared but never opened can light again.
- **After a Sign Out in another window,** the lines he had cleared can light here until this window's next look: up to
  30 seconds in front, 2 minutes behind.
- **An epic the tree first shows after the click** is "new" there all the same.
- **A cleared mention in a ticket's description** can pulse once more when someone changes the ticket before the tree
  has read it, as it could before.
- **A reply to a reply on a page isn't read,** so a mention he answers in one stays lit in Mentions until he opens the
  page here or clears its row.

## Later

- **Agent-based rules**, as in notes 320 and 620. *(Since 1.1.50 Email and Teams have *Not for you*; runs for Jira's and
  Confluence's rows are in [note 610](610-needs-you.rules.md)'s *Round two*.)*
- **Watched tickets**, behind a setting, if the assigned ones aren't enough. *(Since 1.1.50 the comments on them are
  counted, to tell what they would let in: `jira.watched.comment`, [note 610](610-needs-you.rules.md).)*
