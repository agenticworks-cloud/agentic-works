# 610 — Needs you: the rules that decide what's in it, and a model after them

Back to [600](600-needs-you.md).

Written 2026-12-18 on works3, from local main at `9d5d96c3`. It is read from the code as it is there. Sean asked "atm
needs you folders for email chat, they have programmatic rule and llm rules right?", then "what about jira and
confluence? let's document all the code-based rules. then, think about model-based filters". Its last part,
*A model after the rules*, is the design of a model that moves what asks nothing of him out of Needs you's count,
worked out with him the same day, and built on works3 the same day, merged locally into main in `de77fd98` and
included in 1.1.50 ([What was built](#built)). The build relaxes no rule, but a model's verdict now takes rows out of
Needs you, until 2026-12-31 to a folded list under it, *Not for you*
([No folded list any more](#no-folded-list-any-more-2026-12-31)), and each part counts its rows: *Only code decides* and
*How much passes* say how the code was before it.

The designs are [note 320](320-email.design.md) (Email), [note 620](620-needs-you.teams.md) (Teams) and
[note 621](621-needs-you.jira.md) (Jira and Confluence). This note says what their code does today, and where it
differs from them (*Found while writing this*). Three read-only agents read the rules from the code, one per part,
before reading the notes. Their main points were then checked against the code by hand.

## Only code decides

- **Each part's Needs you is decided by fixed rules in that part's code.** No model has a say in what lands in it, stays
  or leaves.
- **The one model is Haiku, in [note 630](630-needs-you.ready-ahead.md).** It writes the TL;DR of a row that is already
  there: when a conversation lands, and again at each newer message, at most once every two minutes for a
  conversation. It never adds or takes out a row.
- **A model that judges what really asks something of him was left for later** by notes 320 (*Later: agent-based
  rules*), 620 and 621 (*Non-goals*), and 630 (*Non-goals*). *A model after the rules*, below, designs one.

## What every part shares

- **One row per conversation:** an email thread, a chat or channel, a ticket or a page. It shows its newest reason.
- **A person** is never an app, a bot, an automation rule or a system message, and never him.
- **A row stays until he answers it or clears it,** or its reason goes (per part, below), or its rule is switched off
  ([note 613](613-needs-you.rule-switches.md)). Opening or reading it doesn't take it out, except in Teams: a group
  chat's new-message row (rule 3 there) and, since 2026-12-23, a row whose message asks nothing of him
  ([note 620](620-needs-you.teams.md#one-alert-2026-12-23)).
- **A row and its own line in the lists are one alert,** since 2026-12-23: clearing or answering the row also ends the
  bold, the @ or the pulse on its chat, channel, ticket or page
  ([note 620](620-needs-you.teams.md#one-alert-2026-12-23), [note 621](621-needs-you.jira.md#one-alert-2026-12-23)).
- **A newer message, mention, comment or assignment brings a row back** after an answer or a clear.
- **The first start looks back 7 days.** That start point is kept, and doesn't move until Sign Out or another account
  empties the records.
- **The badge counts the rows,** and only them: since 1.1.50 not those that the model is sure ask nothing of him
  (below). On the Teams icon, a due meeting's reminder adds to it
  ([note 313](313-teams.calendar.md#reminders-designed-2026-12-18)).
- **No setting changes a window or an interval, or what a rule lets in,** but Teams' mentions only and Confluence's own
  switch (`jira.confluence.enabled`). Each rule has a switch too, which takes its rows out of Needs you
  ([note 613](613-needs-you.rule-switches.md)), but for those he made with Needs me
  ([note 611](611-needs-you.your-own-rule.md)).

## Email

Code: `parts/email/src/rules.js` (who counts), `checker.js` (the check), `store.js` (the records), `list.js` (the
rows and the badge) and `mail.js` (what is fetched).

### What counts

A rule he made ([note 611](611-needs-you.your-own-rule.md)) is asked first: an email it matches, not from him and not a
meeting message, skips rules 2 and 3.

An email counts while all of these hold:

1. **It's in the Inbox itself,** not in a folder inside it, and it arrived on or after the start point.
2. **His address is in To.**
   - Only `toRecipients` is read. A check doesn't even fetch CC, so CC alone, BCC, or a group list in To, doesn't count.
   - His addresses are `/me`'s mail, its user principal name and every smtp proxy address, asked once a sign-in.
3. **A person sent it.** Only `from` is read, never `sender` or Reply-To. The email counts as a person's when:
   - `from` isn't one of his addresses;
   - the part of the address before the @ doesn't contain noreply, no-reply, donotreply or do-not-reply, and isn't
     notification, notifications, mailer-daemon, postmaster or bounce;
   - it isn't a meeting invite, update, cancellation or reply (an `eventMessage`, or one of its kinds);
   - no header marks it automated: `Auto-Submitted` other than `no`, any `List-Id` or `List-Unsubscribe`, or a
     `Precedence` of bulk, list or junk. The headers are read last, one Graph call per email still passing, and a 403
     or 404 reads as none.
4. **He hasn't answered on its thread since it arrived:** no message of his in Sent Items, in the same conversation,
   sent after it.
5. **He hasn't cleared it.**

Focused and Other, read or unread, and the subject play no part.

**The switch** *(note [613](613-needs-you.rule-switches.md))*: with `email.needsYou.toYou` off ("email to you from a
person"), an email that counts has a row only if a rule he made let it in, and a thread's row is its newest such email.
The check and the records go on as before, so what still waits is back at once when it is on again.

### Out, and back

- **A reply, a reply all or a forward,** sent from anywhere: the next check finds it in Sent Items, and the thread's
  older emails are answered. One sent from the thread tab's box answers them at once.
- **Clear,** on the row or in the tab, goes as far as the thread's row: it clears the thread's recorded emails up to
  the one the row shows. A newer one stays, such as one that came since the row was drawn, or one the switch keeps
  out. In the sidebar that is the email the row was drawn with; in a tab, the row's email at the click. The tab offers
  Clear only while the thread has a row.
- **Leaving the Inbox** (moved, archived, deleted, sent to Junk) takes an email out. Moved back in, it is judged again
  from the start.
- **A newer email on the thread** is judged on its own.

### The checks

- **When:** every 2 minutes while the window is focused, every 8 when not, never two at once in a window. A check is
  skipped when any window checked in the last 60 seconds, unless it is Check Now.
- **What it reads,** every page of each, with no cap:
  - the Inbox's changes since the last check (a Graph delta: id, conversation, time, from, To, subject, preview, link);
  - the headers of each email still passing, and of each from outside that a rule of his matches (note 611);
  - Sent Items, only while something counts or starts to: from 5 minutes before the last check had read the Inbox, or
    from the arrival of an email starting to count, if that is older.
- **The records:** counting and cleared emails are kept; answered and gone ones for 30 days.

## Teams

Code: `parts/teams/src/needsYou.js`, whose `reasonOf` decides every row, `needsCheck.js`, `model.js`
(`mentionsUser`), `mentions.js` (the channel search) and `extension.js` (the polls).

### Who counts, and what a mention is

- **A person's message** has a user, no application, is a message (not a system event) and isn't deleted.
- **A mention of him** is an entry in the message's `mentions` with his user id or, since 2026-12-20, a message from
  someone else that quotes one of his messages, which Teams keeps with no mention ([note 620](620-needs-you.teams.md),
  *A reply that quotes him*). An @everyone, a team, channel or tag mention, his name typed in the text, and a quote in
  Teams' older form, aren't.
- **A chat Teams hides for him** isn't judged.

### What counts

"His last" is the later of his newest message and his clear.

*Since 2026-12-23 the rows of rules 1, 2 and 4 also leave once he has read their message and a run has judged that it
asks nothing of him, or can't tell, unless a question or his Needs me keeps them up
([note 620](620-needs-you.teams.md#one-alert-2026-12-23)). Until then reading never took them out.*

1. **A one-to-one chat** (meeting chats are group chats):
   - In: while the other person's newest message is after his last.
   - Out: when he posts (at once from the part's box) or clears it; or once read, as above.
2. **A group chat that @mentions him:**
   - In: while the newest @mention of him is after his last, with mentions only (rule 3) on or off.
   - Out: when a post of his is among the messages read (or sent from the part's box), or he clears it; or once read, as
     above.
3. **A group chat's new message,** only with mentions only off. That is `teams.needsYou.mentionsOnly`, on by default.
   - In: while the others' newest message is after his last and after Teams' read time for him.
   - Out: once read, here or in Teams; when he posts; when he clears it; or when mentions only goes back on.
4. **A channel post or reply that @mentions him,** while channels are on. No setting says whether they are: they follow
   the permissions the sign-in holds. The rule itself has one, `teams.needsYou.channelMentions` (below).
   - In: while the channel's newest mention of him is after his last.
   - Out: when he replies in that thread or posts in the channel, when he clears it, or when the mention is deleted,
     gone or refused; or once read, as above.
   - Teams keeps no read time for a channel: a mention is read when the channel's tab, in front of him, shows it (a
     post, or one of its last two replies).

A deleted message stops counting: the row falls back to an older message among those read, or goes.

**The switches** *(note [613](613-needs-you.rule-switches.md))*: `teams.needsYou.oneToOne` is rule 1's, `.groupMentions`
rule 2's and `.channelMentions` rule 4's, each on by default. Off, its rule puts no row in Needs you, and the checks and
the records go on as before. [Note 620](620-needs-you.teams.md#the-switch) has the details.

### The checks

- **Chats:** every 30 seconds focused, every 2 minutes not.
  - It reads the chat list's first 50, the most recently active. More chats… adds pages until a reload.
  - It reads the 20 newest messages of each chat that changed, four chats at a time.
  - There is no paging, so a mention more than 20 messages back in a burst isn't seen.
- **Channels:** every 60 seconds focused, every 4 minutes not.
  - It makes two searches, 25 hits each: his first name, and `IsMentioned:true` (since 1.1.54; before, one, for his
    display name). Each new hit that isn't his own is fetched and checked, a reply through its thread
    ([note 310](310-teams.design.md#channel-mentions-the-first-name-replies-and-the-ismentioned-search-2026-12-22)).
  - For each channel row, it reads the mention, its thread's 20 newest replies and the channel's 20 newest posts.
- **The teams list:** every 30 minutes (2 hours unfocused), for names and permissions only.
- **The records:** no cap. It keeps 50 deleted message ids per record, and remembers 500 search hits.

## Jira

Code: `parts/jira/src/needsYou.js` (the facts and the rows), `needsCheck.js` (the polls and the sweep) and `api.js`.
`events.js` and `mentions.js` drive the tree's pulse and bold and Confluence's Mentions list, not Needs you. (Since
2026-12-23 they leave out what he has cleared or answered in Needs you:
[note 621](621-needs-you.jira.md#one-alert-2026-12-23).)

**A person** is an account whose type isn't `app`; a missing type counts as a person, so customers count. Every read
that gives Needs you a ticket's comments asks for the type. *(Until 2026-12-23 only Needs you's own did: an app's
comment that the tree, a tab or the 5-minute read of his tickets saw first counted until a read of its own dropped it,
and what a person had asked before it was lost.)*

**A row shows the newest, and each one still waits.** When the newest mention or comment stops counting (its comment is
deleted, its mention edited out, or a move of his answered it with the assignment or the close it was made with), the
newest before it that still waits on him takes its place *(since 2026-12-23; until then it was lost)*.

**What a change of his answers when it is no comment** (a status, a reopen, a label): any assignment or close before it.
With the newest of them still open, it also answers what the person who made it had said with it by then, within 5
minutes of it, unless that wasn't the row in front: a mention had come after it, or the newest comment by then had and
wasn't said with it. Every other comment, and every mention, waits for a comment of his *(since 2026-12-23)*.

1. **A mention of him,** on any ticket on the site.
   - In: an @mention of his account in a comment by someone else, or in the description. A description mention is
     judged by whoever last changed the description, else the ticket's creator.
   - Out: when he comments after it, clears it, or loses access (403 or 404), or when the comment is deleted or the
     mention edited out.
   - A status change or reassignment of his doesn't answer it.
2. **A ticket assigned to him by someone else,** or created already his.
   - In: when the assignment happens. The row shows the newest comment the assigner left within 5 minutes of it and
     after his own last comment, if any.
   - Out: at any later change of his to the ticket (a comment, a status, any field, any entry in its history, or a
     write from its tab); at a clear or a 403/404; or when the ticket goes to someone else.
   - Assigning himself never counts.
3. **A comment by someone else on a ticket assigned to him.**
   - In: when it is made after the ticket became his. The assigner's comment within 5 minutes doesn't count while the
     assignment's row is in front, nor once a change of his has answered the two *(before 2026-12-23, never)*.
   - Out: when he comments, clears it or loses access, or when the ticket goes to someone else.
4. **A ticket he reported, in any project** (since 1.1.54: [note 621](621-needs-you.jira.md), rule 4 under Jira).
   - In: a comment by someone else, whoever the ticket is assigned to; or its close by anyone else, an app or an
     automation rule too. A close is an entry in its history that sets a resolution. Its row shows a comment the closer
     left within 5 minutes of it and after his own last comment, if any: a person's newest, an app's nearest to the
     close. A person's is a row of its own only as the assigner's is in rule 3: with the close's row not in front, and
     no change of his that answered the two. On a ticket that was another's report before, both count only from when he
     became its reporter *(since 2026-12-23)*.
   - Out: a comment, when he comments; a close, at any later change of his, or when anyone takes the resolution away.
     Either goes when he clears it or loses access, and while the ticket is another's report. Once it is his again, what
     waited on him does so again.

**The switches** *(note [613](613-needs-you.rule-switches.md))*: `jira.needsYou.mentions`, `.assigned`, `.comments` and
`.reported`, for rules 1 to 4, each on by default. Off, its rule puts no row in Needs you, and the checks and the
records go on as before. [Note 621](621-needs-you.jira.md#what-counts) has the details.

### The checks

- **The poll:** every 2 minutes focused, every 8 not. It runs six searches, 100 a page, every page:
  - `comment ~ currentUser()` and `description ~ currentUser()`, both updated since the last read;
  - `assignee = currentUser()` with `assignee CHANGED AFTER` the last read, created since it, and updated since it;
  - `reporter = currentUser()` where he isn't the assignee, updated since the last read (since 1.1.54).

  Each ticket found is read once: the issue, its history since and its comments, both from 5 minutes before, to tell
  what was said with an assignment or a close. The history and the comments are read once more, back to what he last
  answered or cleared, when that read takes out the newest mention or comment and has none to put in its place, or when
  the ticket has become his report since the last read *(since 2026-12-23)*. A ticket that `comment ~ currentUser()`
  returns is read that far back at once, up to 7 days: an edit may have added the mention to an older comment *(since
  2026-12-24)*.
- **The sweep:** every 15 minutes (60 unfocused), and at start and on Refresh. It reads every row's ticket again.
- **The tree (60 s), the visible tab (30 s) and his tickets (5 min)** feed comments in too.

## Confluence

The same code as Jira's; `confluence.js` reads pages and comments. All of Confluence is switched by
`jira.confluence.enabled`, on by default. Off, it isn't polled, and page rows are hidden.

**The switches** *(note [613](613-needs-you.rule-switches.md))*: `jira.needsYou.pageMentions` for a mention of him, and
`.pageComments` for a comment on his page, each on by default. They work as Jira's do.

4. **A mention of him.**
   - In: an @mention in a comment, or a one-level reply, by someone else. Or a page the mention search finds whose last
     editor is someone else, dated when first seen. The page body itself is never read.
   - Out: when he comments or replies on the page after it, clears it or loses access, or when the comment is deleted
     or the mention edited out. A body that no longer matches is found at the sweep.
   - Saving the page answers nothing.
5. **A comment by someone else on a page he owns.** "Owns" means created by him: his 200 most recently changed pages.
   - The list is read at the first poll, at each sweep, and when a new comment's page isn't in it. Once his, a page
     stays his.
   - Out: the same way as a mention.

### The checks

- **The poll,** with Jira's: `mention = currentUser()` changed since the last read, and comments by others created
  since it (`type = comment AND creator != currentUser()`), 50 a page and up to 200 each.
  - Comments are kept only when on his pages.
  - Each page brought in gets every comment and one level of replies.
- **The sweep:** his pages again, every row's page, and one search for each row whose mention is in the page's body.

## Repos *(added 2026-12-26)*

Code: `parts/pull-requests/src/waiting.js`; its note is [512](512-repos.review-requests.md). A row is a pull request,
and no model judges it. Its rules are its own: *What every part shares*, above, was written of the other parts.

- In, while either holds:
  - it asks for his review by name (a request to a team of his is in **Review requests** alone);
  - it is his, not hidden in the PRs tab, and has a conflict, failed CI, changes requested, a branch to update, or can
    be merged.
- Out: when he reviews it, when his own needs no move of his, or when he clears it.
- Back after a clear: when GitHub's updated time on it moves, or its state changes.
- Read after the PRs tab's rounds, at most every 30 seconds.

**The switches** *(note [613](613-needs-you.rule-switches.md), 2026-12-27)*: `pullRequests.needsYou.reviews` for a
request by name, and `.yours` for a PR of his own, each on by default. Off, its rule puts no row in Needs you, and the
readings go on as before. [Note 512](512-repos.review-requests.md#out-and-back) has the details.

## What the rules let through, and what they miss *(my reading)*

**What they let through** with nothing asked of him:

- **Email:**
  - A person's email To him that only informs: an FYI, a "thanks", an announcement To a list of names.
  - A service's email sent from a person's address, such as a file shared with him, unless a header marks it.
- **Teams:**
  - A one-to-one whose last message is "thanks" or "ok".
  - With mentions only off, every new message of a busy group chat.
- **Jira:** a comment on his ticket that only reports, and a mention in passing.
- **Confluence:** a page that names him in a list, and a comment on his page that only informs.

**What they miss:**

- **Email:**
  - An email with him on CC, or To a group list he is on.
  - Mail his own rules move out of the Inbox.
  - A thread answered by a forward that didn't answer the ask.
- **Teams:**
  - With mentions only on, his name typed in a group chat: the case that started note 620.
  - @everyone, team, channel and tag mentions.
  - A reply that quotes him in Teams' older form, or in a channel where the searches don't find it.
  - A mention more than 20 messages back in a burst.
- **Jira:** tickets he only watches, and changes other than comments, mentions, assignment and the close of a ticket he
  reported.
- **Confluence:**
  - Pages he edited but didn't create.
  - Replies more than one level deep.

## How much passes *(not measured)*

No part counts how many emails, messages, tickets or pages each rule keeps or drops, so how much would reach a model
after the rules isn't known. Note 320 found that 2 of his newest 50 Inbox emails, about two days' worth, would have
counted. The checks above say what each one reads before its rules.

## Found while writing this

Where the code differed from its design note when this was written. Nothing is changed here. *(On 2026-12-22 note 620
was brought up to date with the points on Teams below, and note 621 with two of its own: what the tree, tab and
his-tickets reads judge, and when the sweep runs.)*

**Email** (note 320):

- **A clear covers only the emails a check has recorded.** One that came since the last check, though the open tab may
  show it, isn't cleared: it counts at the next check and brings the row back.
- **"A cleared email stays cleared" holds only while its record does.**
  - Sign Out, or a sign-in as another account, deletes the clears and starts the 7 days again. A cleared, unanswered
    email of that week counts again.
  - An answered email's record goes after 30 days. If Microsoft then reports a change to that email, it is judged
    again.

**Teams** (note 620):

- **More chats… takes Needs you past 50 chats.** The note says only the 50 most recent are seen.
- **A reply in a channel thread that mentions him counts too,** when the search finds it. His answer must then be in
  that reply's thread.
- **All 20 messages read are judged,** not only those newer than the last judged.
- **The channel pass runs every 4 minutes when the window isn't focused,** not always every 60 seconds.
- **A chat read that fails with 403 or 404** has already written the chat list's facts, such as the read time and
  whether it is hidden.

**Jira and Confluence** (note 621):

- **A Confluence comment's time and author come from its version.** If that is the latest version, his edit answers a
  row and someone else's edit brings one back. The note says edits do neither. This needs a live check.
- **Any description change by someone else, while the description mentions him, is a new mention.** So an unrelated
  edit brings a row back, and a later change by him or an app takes the mention out.
- **A body mention skipped because he last edited the page isn't remembered as skipped.** Seen again with another
  editor, it counts. Before Needs you, the pulse skipped it for good.
- **The tree, tab and his-tickets reads judge comments only.** A description mention reaches Needs you only through the
  poll's `description ~ currentUser()` search: a text search, dropped for the session at a 400. The note says Needs you
  sees at least what the pulse sees.
- **The start point never moves.** So page reads, and the tree, tab and his-tickets reads, reach back further than 7
  days.
- **The sweep also runs at start and on Refresh.**
- **A page once his stays his,** not only while among his 200 most recently changed pages.

## A model after the rules: Not for you

Designed with Sean on 2026-12-18, on works3, and approved by him the same day ("looks good"). **Built** on works3
the same day, from local main at `9d5d96c`, reviewed task by task and then as a whole branch, merged locally into main
in `de77fd98` and included in 1.1.50. The plan was `docs/superpowers/plans/2026-12-18-not-for-you.md`, deleted at the
end; the last commit that has it is `cd2a797a` (`git show cd2a797a:docs/superpowers/plans/2026-12-18-not-for-you.md`).
The calls it made are in *The plan's calls*, below, changed in place where the build changed them. What was built, the
build's own calls, and where the code differs from this design are in [What was built](#built). Each part's README
has a paragraph on it: [Teams](../../parts/teams/README.md#what-chirp-writes-to-disk),
[Email](../../parts/email/README.md#what-it-does), [Jira](../../parts/jira/README.md#needs-you) and
[Agents](../../parts/agents/README.md#the-composer). What he decided is marked as his; the rest says whose call it is.

### No folded list any more (2026-12-31)

Sean, of the Teams sidebar: "notcfor you folder on teams sidebar, remove it". Then: "from email sidebar as well".

So *Not for you*, the folded line at the foot of Needs you, is gone from both, with its Clear all and its rows' Needs
me. What the model is sure asks nothing of him leaves Needs you and the badge as before, and is where it was anyway: in
Teams on its chat's own line, bold with its number until he has read it, or with its @ on the channel's line; in Email
in the Inbox, in the same side bar. The rest is my call, for him to check.

- **A message that is let go is as if it hadn't come.** The list was also where an earlier ask waited, when a later FYI
  took the whole row there: without the list it would be gone from sight. So the row is then again what it was for
  before, with that message's own words and time, and leaves only when nothing is left.
  - *In Teams* a rule of his own words did so already ([note 612](612-needs-you.in-your-own-words.md)). Now the model's
    sure no does too, where it takes a row out before he has read it: on an @mention, and in a one-to-one on a plain
    thanks.
  - *In Email* the thread's row is the newest email that counts and isn't let go.
- **What no run had judged gets a run of its own** once it has the row again, such as an ask that came in one check with
  the FYI after it. In doubt it stays.
- **An ask that has the row again is judged once more,** by a run that reads the later message with it: "Ben did it" may
  have settled it. Then it goes by itself, and an ask from before it, whose place it had taken, has the row. In a
  one-to-one he has read it by then, so any sure no takes it out. Not after one that a rule of his own words let go, nor
  in a channel after one in another thread: those say nothing of it.
- **The way back from a wrong no.** In Email: **Needs me** on the email's row in the Inbox, then **Add rule**
  ([note 611](611-needs-you.your-own-rule.md)), as its thread isn't in Needs you any more. In Teams there is none: the
  message is in its chat, and a rule in words is for the next ones.
- **Who wants every row** switches off *What asks nothing leaves Needs you* in the Rules tab
  ([note 613](613-needs-you.rule-switches.md)). It is the same setting, `agents.needsYouFilter.enabled`, under a new
  name there.
- **The lists an agent reads** have Needs you's rows alone. The items skill answers "what needs me?" from them, and
  reads a conversation that isn't listed before it says that it needs nothing.
- **Nothing else changes:** what a run is asked, its verdict, the pace and the cap; what reading does in Teams; and the
  counts, but that Needs me is no longer there to be counted. A row he brought back in an older build (`held`) still
  stays up until he answers or clears it.

**Not chosen:**

- *A row that stays with the FYI's words* while an earlier ask waits. It keeps the ask in sight without saying what it
  is, and a later verdict could still lose it.
- *Only what was judged to ask something has the row again.* An ask that came in the same check as a later FYI, as
  overnight, was never judged, and would be gone.
- *One verdict on all that waits,* in place of one on each message. It would take one run where a thread of FYIs takes
  several (*Known limits*), but what the run is asked would change, which needs trials with the model.

**Where it is:**

- Teams' `needsYou.js`: `letsGo` (which no lets its message go), `beforeOf` (what a record keeps of before), `rowRecord`
  (the row it then has), `beneath` (what no record has yet of before), `judgedShort` (an ask to judge once more), and
  `isOut`. Its `needsCheck.js`: `tldrWanted`.
- Email's `list.js`: `rowsOf`, `letGo`, `laterOf` and `wantsRun`. Its `thread.js`: `_counting`, for the thread's tab.
- `ahead.js`, the same file in both: `listText`.
- The Agents part's `itemLines.js`: `toJudge`, how much of an email thread a run reads. Its `ruleLines.js` and
  `needsRule.js`: what the Rules tab says.

*How it works*, *Flows* and *Known limits* say how it is now. *What Sean decided*, *The plan's calls*, *How it will be
checked* and *What was built* stay as they were written for the first build: where they speak of the fold, its Clear all
and its Needs me, that is gone.

Built on branch `not-for-you-goes`, from local main at `43c79a81`, merged locally into main in `4f23865a` and included
in 1.1.64.

### Why

Sean's starting point: "i would think we need the code-based rules(relaxed if we want to delegate more to model one,
carefully as we do not want millions of model invocations a day) then, model-based, right?"

Asked for the last times Needs you got it wrong, he remembered none. So, with his yes, his records were read, read
only, for counts and kinds; no text, name or subject from them is here. Each part's records begin where its folder was
last emptied, and Teams and Jira keep only a conversation's latest episode, so the counts are low.

| What landed in Needs you | Days | Landed | He answered | He cleared |
| --- | --- | --- | --- | --- |
| Email | Dec 1–18 | 19 emails | 2 | 17 |
| Teams one-to-ones | Dec 7–18 | 9 | 2 | 7 |
| Teams @mentions | Dec 7–18 | 4 | 3 | 1 |
| Jira mentions | Dec 9–17 | 11 | 2 | 9 |
| Jira comments on his tickets | Dec 9–17 | 8 | 2 | 6 |

There were no Confluence records, and nothing was in Needs you as they were read.

- **What he cleared,** going by subject and sender:
  - Email: 7 notices of services (3 file shares, 2 "added to a team or group", a welcome and a support case's update);
    4 broadcasts (an out-sick note, a benefits alert, a vendor's community announcement and a forwarded newsletter); a
    vendor's sales follow-up; and 5 that look like real work, dealt with elsewhere. The file shares came from
    colleagues' addresses, so rule 3 took them for a person's.
  - Teams: none of the 7 one-to-ones he cleared ended in a "thanks" or an "ok", and none had a question mark.
- **What I take from it** *(my reading)*:
  - He clears about four times as often as he answers: the trouble is what gets through, not how much.
  - About 5 rows a day land across the parts, so a verdict on each costs little.
  - A flood of model calls comes only with relaxing a rule. The big one is a group chat's every new message: in those
    11 days, 17 group chats, 6 of them meetings', had messages after his last.

### What Sean decided

He said "looks good" to each of my two proposals (2026-12-18).

**The fold**

- **The model never hides a row.** It moves it to *Not for you*: a folded line at the bottom of Needs you, closed at
  first, with its own count. The badge counts only Needs you. Its line reads **"Not for you — model's guess"**
  *(Sean, 2026-12-22: "'Not fo you' is confusing can we say Not for you - testing or something like that?"; the
  name is the builder's call: it says the fold is the model's call, there to be checked, not mail the rules left
  out, which is never in Needs you at all; fold-label, merged locally into main in `2dd4bc42` and included
  in 1.1.54)*.
- **A row there shows the model's reason in a few words,** such as "a file-share notice", "an announcement" or "a sales
  follow-up", in place of its first lines. Hovering still shows the TL;DR.
- **Needs me,** on a row there, moves it back up to Needs you and keeps it there. A newer message on it is judged
  afresh.
- **Clear works as now, and the fold has a Clear all;** an answer takes a row out of either group. The proposal said
  "Clear and Clear all work as now", but neither part has a Clear all today: the fold's, in the mockup, is new.
- **When the model is unsure, the row stays up:** it has to be sure to move one down. When the model can't run (no
  Claude sign-in, a failed run, the switch off), the rows stay in Needs you, as today.
- **No delay** *(my call, in the proposal)*: a row shows in Needs you at once, as now. Its verdict comes with its
  TL;DR, seconds or minutes later, and moves it down if it must, so the badge may count it meanwhile.
- **Later, not first:** his Needs me clicks and clears could teach it, through his recent corrections in what the
  model is asked, or through rules he writes in words, such as "file shares from Kim matter to me". *(The rules in
  words, since: [note 612](612-needs-you.in-your-own-words.md).)*
- **Jira and Confluence** have no TL;DR runs, so filtering them needs runs of their own.

The mockup, with example names:

```
▾ Needs you  2
   Ana Silva · Re: Launch plan: can you review it by Friday?
   Ben Carter · Budget numbers for Q1?
▸ Not for you  5
```

and opened:

```
▾ Not for you  5                                              Clear all
   Kim Lee shared "Q1 plan" with you · a file-share notice      Needs me
   HR · Open enrollment closes soon · an announcement           Needs me
```

**Round one**

- **Email and Teams first, with no new model calls.** The TL;DR run each row already gets (note 630) answers one more
  thing: does this ask something of him or wait on him, and if not, why, in a few words.
- **The rules stay as they are; nothing is relaxed yet.** One tightening in code: if a file-share notice's headers show
  Microsoft's service as its sender, rule 3 drops it as it drops any service's mail. Finding out needs one live read of
  a notice's headers, with his yes (*The share notices*, below).
- **Count before relaxing.** On his machine, for each part and rule, a daily count of rows let in, moved down, and
  moved back with Needs me. Also what each relaxation would add, with no model run on it: group-chat messages with his
  first name in them, CC'd emails from people, and comments on Jira tickets he watches.
- **Limits from the start:** at most one run a conversation every 2 minutes, as now, and at most 100 runs a day. Past
  that, rows stay in Needs you, unjudged.
- **Its own switch,** on at first, beside the TL;DR's.
- **Round two, from the counts:** whichever relaxation is worth its runs (my guess: his name typed in a group chat, the
  case that started note 620), and Jira and Confluence, with runs of their own.

### Goals

- A row that asks nothing of him leaves Needs you's count, and stays in sight. (Since 2026-12-31 only where its message
  is anyway: in its chat, its channel or the Inbox.)
- No model call that note 630 doesn't make already.
- Runs bounded however busy his chats get: for a conversation, one every 2 minutes for a message that puts its row
  there and one every 15 for talk; and 100 a day.
- A wrong verdict costs one click, and is counted. (Since 2026-12-31 there is a click for it in Email alone, as the list
  that had it went.)
- Before a rule is relaxed, a count of what it would let in.

### Non-goals

- Relaxing a rule: round one counts what each would let in, and relaxes none.
- A verdict on Jira and Confluence rows.
- Learning from his Needs me clicks and clears, and rules he writes in words (these since:
  [note 612](612-needs-you.in-your-own-words.md)).
- Any change in Outlook, Teams or Jira: the fold is Agentic Works' own, and nothing is marked read, moved or deleted.
  (Since 2026-12-23 a chat he clears is marked read in Teams: [note 620](620-needs-you.teams.md#one-alert-2026-12-23).)
- A notification of any kind. Neither part notifies of a row today.
- A change to what the TL;DR says.

### Anti-goals

What would make it a failure even if it works:

- **He misses something that asks something of him because the model took it out.** Hence: unsure stays up; a verdict
  counts only when its run read the message that put the row there; a question in a Teams one-to-one or @mention keeps
  the row up; an ask from before a message let go has the row again; and what he answers that was out is counted.
- **Runs that grow with how busy his chats are,** not with his rows.
- **A fold he has to read through:** a second inbox.
- **Other people's words steering more than their own row.** A message can at most take its own row out, and no row
  shows the model's words for why.
- **Text, names or addresses in the counts.**

### How it works

#### The verdict, in the TL;DR's run *(my call, from his "no new model calls")*

- **With the switch on, the run is asked one more thing,** after the TL;DR: whether anything here asks something of
  him or waits on him. That is a question to him; something he is asked to do, decide, review or approve; a deadline
  of his; or an answer someone waits for from him *(builder's call on the wording)*.
- **Its answer is yes, no or unsure,** and with no, one of the kinds below. Yes and unsure keep the row up. The model
  is told to say no only when it is sure.
- **The kinds** *(my call, from what he cleared; the builder may merge or split them, keeping "nothing asked of you"
  last)*: a file-share notice; a service notice (added to a team or group, a welcome, a case update); an announcement; a
  newsletter; an out-of-office; a sales follow-up; a thanks or an ok; an FYI; a mention in passing; nothing asked of
  you. Someone with a rule in words of their own that is on has one more, "by your rule" ([note
  612](612-needs-you.in-your-own-words.md)). A row in the fold showed them; since 2026-12-31 they are only in what the
  run is asked, in the Agents output and in the counts.
- **What the run is told, beyond note 630's** *(my call)*:
  - which message put the row there: the other person's newest in a one-to-one, the @mention, the others' newest in
    a group chat with mentions only off, or the thread's newest email that counts;
  - for a chat, whether it is a one-to-one, a group chat or a meeting's chat;
  - for each email, who else it went to ("to you alone", "to you and 12 others", "you on CC"), read with the
    thread's emails, with no other call;
  - in Teams, since 2026-12-24 *(Sean)*, his own last message, which theirs follow, marked `←`, so that something he
    asked for and now has can count as waiting on him;
  - in Email, his name too, not only his address, from the `/me` Email asks already (note 630's *Known limits*).
- **What is kept:** the verdict comes after the TL;DR's lines, on a line of its own in a fixed form, and is taken off
  before they are cut. An answer without a readable verdict keeps its TL;DR and gives none. Nothing of the verdict is
  drawn.
- **A verdict counts only when its run read the message that put the row there.** A busy chat's @mention can fall
  outside the newest 50 messages, or the 8,000 characters (note 630's *Known limits*). A run whose messages, as cut to
  fit, leave it out isn't asked for a verdict *(my call, after the builder check)*: its TL;DR is kept, and the row
  stays up. In Email, since 2026-12-31, a thread whose later emails would leave it out is read only as far as the email
  to judge.

#### Which rows leave Needs you

- **A message is let go** when the newest verdict on it is no, and it is then as if it hadn't come. The row is out of
  Needs you when nothing from before it is left (below). In a one-to-one only a plain thanks or ok goes so (next). An
  email a rule of his own let in never does ([note 611](611-needs-you.your-own-rule.md)).
- **A one-to-one stays in Needs you, with the badge, until he has read it** *(Sean, 2026-12-24)*, whatever kind of no
  its verdict gives, but for a thanks or an ok: whoever writes there writes to him alone. An FYI, a file or "nothing
  asked of you" no longer goes at once. A thanks goes only when it is all there is to read *(my call)*: not while
  another message of theirs since his last is unread, nor with a link, a picture or a file in it. The run judges the
  newest message alone, so a link sent just before "thanks!" would go with it
  ([note 620](620-needs-you.teams.md#one-to-ones-and-what-counts-as-read-2026-12-24)).
- **What the row was for before has it again** *(my call, 2026-12-31)*, with its own words, time and TL;DR: the newest
  message from before it that isn't let go or over. That is one judged a yes or unsure, or not judged, which then gets a
  run of its own. In a one-to-one it can also be one he hasn't read, whatever its verdict, after a no by his own rule.
- **An ask that has it again is judged once more** *(my call, 2026-12-31)*, when its own run hadn't read the newest
  message let go after it; in a channel only when that one is in its thread. A no lets it go in its turn; a yes or an
  unsure leaves it where it is.
- **Where a sure no lets nothing go, in Teams,** the row stays with the newest message's words while an earlier one that
  asks him something, or holds a question, is neither answered nor cleared. So it is in a one-to-one, for any no but a
  plain thanks; in a group chat with mentions only off, whose newest message stands for all before it; and with a
  verdict that a build before 2026-12-31 kept.
- **A newer message that puts the row there is judged afresh,** and the row is in Needs you until its verdict comes:
  a newer message from the other person in a one-to-one, a newer @mention, a newer message of the others in a group
  chat with mentions only off, or a newer email of the thread that counts.
- **A newer message that doesn't,** such as a group chat's talk after the @mention that keeps the row, leaves the row
  where it is. Its run's verdict, when the run read the @mention, takes the place of the one before.
- **A question keeps a Teams row up** *(my call, from his one-to-ones)*, whatever the verdict: in a one-to-one, a
  question mark outside a link in a message of theirs since his last; for an @mention, in that message. Email has no
  such rule: sales follow-ups ask questions too.
- **A no by a rule of his own words goes past those two,** the one-to-one's and the question's, and lets go a group
  chat's newest message as well ([note 612](612-needs-you.in-your-own-words.md), *"By your rule"*). One by the company's
  rule does none of that.
- **The switch, the TL;DR's switch or the Agents part off:** every row in Needs you, as before there was a model. The
  verdicts kept count again once they're on.
- **No Claude sign-in, a failed run, or the day's runs used:** a row the model can't judge stays in Needs you, and the
  verdicts already made stand, so what is out depends only on the switches and the verdicts. This is my reading of the
  proposal he approved, which the builder check asked about: it said that when the model can't run ("no Claude
  sign-in, a failed run, the switch off"), every row stays in Needs you. A failed run can only keep up the row it was
  for, so I read the sign-in the same way; only the switches bring every row back. (On a machine with no Claude at
  all, Codex makes the run: [note 631](631-needs-you.on-codex.md).)
- **Rows already there when this ships** have a TL;DR but no verdict. They are judged at their next newer message
  *(my call: no run for a verdict alone)*.
- **Once he has read it, a Teams row leaves** when its verdict is no or unsure *(Sean, 2026-12-23)*, so unsure keeps a
  row up only until he has read it. A question still keeps the row, as do having no verdict yet, and an earlier message
  that asked him something and that he hasn't answered or cleared
  ([note 620](620-needs-you.teams.md#one-alert-2026-12-23)). Email's rows don't leave so: Email uses no read state.

#### What shows

- **Needs you's rows, its count, the badge and the lists** (`needs-you.teams`, `needs-you.email`) are without the rows
  that are out. Nothing says how many those are. The items skill answers "what needs me?" from the lists.
- **A row may be for an earlier message,** with a newer one let go. In Email its ✓ clears as far as the email it shows,
  and the newer one stays as it was judged; Clear in the thread's own tab, where he has all of it before him, goes as
  far as the newest email that counts. That tab offers Clear only while the thread is in Needs you. In Teams a chat's ✓
  covers what its line in Chats showed, the newer message too; a channel's, the message it shows and those before it.
- **The TL;DR of a row that is out** is made all the same, in the run that judged it, for the conversation's Ask and its
  copy.
- **Until 2026-12-31** such rows were in a fold at the foot of Needs you, "Not for you — model's guess", closed at
  first, with their own count, the kind in place of the preview, **Needs me** on each, which put it back up for good,
  and **Clear all**.

#### The switch

A setting of the Agents part beside `agents.needsYouTldr.enabled`, on at first: `agents.needsYouFilter.enabled`, "Take
what asks nothing of you out of Needs you" *(builder's call on its key and words; until 2026-12-31 "Move what asks
nothing of you to Not for you")*. Off, the run isn't asked for a verdict and every row stays; the TL;DR's runs keep the
day's cap and the pace below. It rides on the TL;DR's run: with the TL;DR's switch off, nothing runs, so nothing is
judged *(my call)*.

#### The day's runs

- **At most 100 runs a day,** all windows, editors and parts of his home together. They are counted where a run
  starts, in the Agents part, in a file every window shares, and start again at local midnight *(my call: a constant,
  not a setting; a run or two over, from windows racing, is fine)*.
- **The cap is on every Needs you run, this switch on or off, so past it there is no TL;DR either** *(my call, after
  the builder check: the calls he wants kept down are the runs)*. Today's TL;DRs have no cap.
- **Talk spends less** *(my call, after the builder check)*. In Teams, a run for a message that puts a row there goes
  at most once every 2 minutes for a conversation, as now. A run for any other newer message, such as a group chat's
  talk after the @mention that keeps its row, goes at most once every 15 minutes, in Needs you or out of it. So one
  busy chat kept up by an @mention spends at most 4 runs an hour on talk, not 30, and its TL;DR may be up to 15
  minutes behind. Note 630's 2 minutes for both was my call there. Email has no talk: its runs are for an email that
  counts.
- **Past the cap,** the ready check says so; nothing is claimed or read; rows stay in Needs you, unjudged; and the
  part's output says so once a day. After midnight, the rows still wanting a run get one, newest first, as after a
  first start.
- **Topics aren't counted** *(my call)*: they aren't Needs you's.

#### The counts

- **Each part keeps numbers by day,** in its folder under `~/.config/agentic-works/`, for 90 days *(my call)*:
  - Email and Teams, for each rule (Teams: one-to-one, group @mention, channel @mention, group new message): rows let
    in; judged and kept up; taken out, by kind; moved back with Needs me, until 2026-12-31; cleared, answered and, in
    Teams since 2026-12-23, left once read, each by whether the row was out by then; and left unjudged, by why (the cap,
    a failed run, the message not read, an answer with no readable verdict). A message let go while the row is an
    earlier one's counts as neither kept up nor taken out: the verdicts counted are those of the rows. So a thread of
    six FYIs, each judged in turn, counts six let in and one taken out. An ask judged once more and then let go counts
    as both; where that run gives no verdict, nothing is counted;
  - Email, for the rules he makes ([note 611](611-needs-you.your-own-rule.md)): rows a rule let in, and matches
    Microsoft didn't confirm (`email.toYou.rule.in`, `email.toYou.rule.unconfirmed`), with no verdict of theirs;
  - Jira and Confluence, for each rule: rows let in, cleared and answered;
  - the Agents part: runs, by part and by what started them (a message that puts a row there, or talk), and the time
    the cap was reached.
- **What each relaxation would let in,** with no model run, and two new reads, Email's daily one and Jira's:
  - Teams: group-chat messages by others after his last post, with his first name as a word and no mention of him (an
    @mention, or a quote of one of his messages), among the 20 a poll reads already; and the chats they are in;
  - Email: Inbox emails from a person by the address rules (no header read, so an upper bound), with one of his
    addresses in CC and none in To; and their threads. They are read once a day, in one window, from the day's Inbox
    (ids, From, To and CC), and the Inbox's delta keeps its fields *(my call, after the builder check: a delta link
    keeps the fields it began with, and a new one would read again from the start point, weeks back)*;
  - Jira: comments by people on tickets he watches that no rule covers, from one more search at each sweep (the
    tickets he watches, updated since the last sweep, with their comments); and the tickets.
- **Each is counted once** across windows, by conversation and message. What stops double counting is each id's
  hash, kept in the day's folder until the day is rolled up into its numbers *(the plan's call: a Sign Out leaves the
  counts alone, since they hold no text and would lose the day's numbers)*. The numbers keep no text, name or
  address, and stay.
- **No view** *(my call)*: the files are read by hand, or by an agent. Round two starts from them.

#### The share notices

One live read, with Sean's yes: a file-share notice's `sender` and headers, from Graph. If they show Microsoft's
service while `from` is the colleague, rule 3 reads `sender` too, and the notice counts as a service's. `sender` is
asked with the headers rule 3 reads already for each email still passing, not added to the delta. If they don't
show it, this item goes, and the model's "a file-share notice" handles them.

### Flows

1. A message from Kim Lee lands a one-to-one in Needs you, and the run takes it out again. Email's is the same, with
   the thread's emails, its records and the Email part in place of Teams, and no question rule. "The day's file" is
   the day's runs, which every window shares (*The day's runs*); "the part's counts" are *The counts*.

```
 Teams (a window)       records folder           Graph              Agents part                        claude -p
         |                     |                   |                     |                                 |
         |-- poll chats -------------------------->|                     |                                 |
         |<.. Kim's message .......................|                     |                                 |
         |-- its facts ------->|                   |                     |                                 |
         | [every window: the row in Needs you at once, and in the badge; the part's counts: let in]       |
         |-- perch.itemLinesReady -------------------------------------->|                                 |
         |                     |                   |                     |---+ switches on, a sign-in,     |
         |                     |                   |                     |   | under 100 in the day's file |
         |                     |                   |                     |<--+                             |
         |<.. ready .....................................................|                                 |
         | [not ready: nothing claimed or read; the row stays in Needs you, unjudged]                      |
         |-- claim it -------->|                   |                     |                                 |
         |-- the newest 50 ----------------------->|                     |                                 |
         |<.. messages ............................|                     |                                 |
         |-- perch.makeItemLines, judge -------------------------------->|                                 |
         |                     |                   |                     |---+ one more in the day's file; |
         |                     |                   |                     |   | Kim's message in? judge it  |
         |                     |                   |                     |<--+                             |
         |                     |                   |                     |-- Haiku, no tools ------------->|
         |                     |                   |                     |<.. TL;DR, then verdict .........|
         |<.. TL;DR; no: a thanks or an ok ..............................|                                 |
         |-- into the record ->|                   |                     |                                 |
         | [every window: the row leaves Needs you and the badge; the part's counts: taken out]            |
         | [yes, unsure, a question of Kim's, Kim's message not read, a failed run: it stays in Needs you] |
         |                     |                   |                     |                                 |
```

2. An FYI after an ask, in one thread of Email: the row goes back to the ask.

```
 Email (a window)                 records folder                 Agents part
         |                              |                              |
         | [the thread's row is Ana's "Can you sign the lease?", judged a yes]
         |                              |                              |
         |-- her "FYI: closed Friday" ->|                              |
         | [every window: the row is the FYI's, until it is judged]    |
         |-- perch.makeItemLines, judge the FYI ---------------------->|
         |<.. TL;DR; no: an FYI .......................................|
         |-- into the FYI's record ---->|                              |
         | [every window: the row is the ask's again, with its own words, time and TL;DR]
         | [two minutes or more after that run]                        |
         |-- perch.makeItemLines, judge the ask, the FYI read too ---->|
         |<.. TL;DR; yes ..............................................|
         |-- into the ask's record ---->|                              |
         | [the row stays until he answers or clears it]               |
         | [no, as after "Ben has signed it": the thread is out]       |
         |                              |                              |
```

   Two @mentions of him in a group chat in Teams, or in one thread of a channel, go the same way.

### Known limits

What this design leaves as it is, each for round two or later:

- **An edited message isn't judged again.** A message whose run went never runs again (`decide` in `ahead.js`), and
  the polls don't see edits: a chat is read again only at a newer message. So an FYI that was taken out and is edited to
  ask something stays out, as an edit changes no row today *(my call, after the builder check)*.
- **A row whose @mention a run can't read stays up, unjudged,** until a newer @mention: in a busy chat, the mention
  can be older than the newest 50 messages or the 8,000 characters. The fix note 630's *Known limits* proposes, the
  mention pinned into what a run reads, would let these be judged too.
- **With mentions only off, each new message of a group chat puts its row there:** a busy chat's row comes back up
  at each one until it is judged, and runs every 2 minutes until the day's cap stops it. Mentions only is on by
  default, and on for Sean.
- **The badge counts a new row until its verdict comes** (*No delay*). After a first start, with many rows to judge
  one at a time, that can be minutes.

Since 2026-12-31, with the folded list gone:

- **A wrong no is in no list.** Its message is in its chat, its channel or the Inbox, and he finds it there or not at
  all.
- **Several that came in one check are judged one by one,** two minutes or more apart, each while it has the row: a
  thread of six short FYIs is in Needs you for ten minutes and takes 6 of the day's 100 runs, where one run took it out
  before.
- **An FYI after an ask that still waits takes two runs,** its own and the ask's second look: an ask and then five FYIs
  took 11 when tried, where it was 6 before. In a one-to-one only a plain thanks does.
- **For some minutes after the update, Email's badge goes up:** a thread that was in the folded list has a row again
  until the emails before its newest are judged, where no run had. Twelve such threads of three emails took 24 runs in
  four minutes when tried. In Teams such a row stays out, unless an ask from before it waits that its record knows, as
  one that was judged or has a question mark: then it is back, with the newest message's words.
- **In Teams, an earlier @mention under more than 8,000 characters,** or under more than 50 messages, can't be judged:
  once the later one is let go, its row stays until he answers or clears it. So does an email that is longer than that
  by itself.
- **What he has read can come back for a moment.** A link that no run had judged yet, and a thanks right after it: as
  the thanks is let go, the link has the row, though he has read it, until its own run two minutes later. In doubt it
  counts as an ask.
- **In a channel, an answer to the later of two asks ends the earlier one's row too,** though that is in another thread;
  so does the later one's deletion, when no message after it was let go. That is as before, and the earlier one keeps
  its @ on the channel's line until he opens the channel.
- **In a channel, a message that settles an ask may go unseen.** The ask is judged once more only while that message is
  the newest one let go. When an FYI in another thread comes before that run, as in the same check, the ask stays up
  until he answers or clears it.
- **An @mention that was let go keeps its @ on the channel's line** until he opens the channel, once another mention has
  come after it, also if he answers it in its thread in Teams.
- **With a group chat's @mentions off and every new message on,** an ask from before a message that was let go has no
  row: that chat's row is its newest message, and there is no older one to go back to.
- **In Email, one that is let go still counts** until he answers the thread, it leaves the Inbox, or Clear in the
  thread's tab takes it. So the switch turned off later brings them all back; `in` counts such a thread each day; and
  when Microsoft's link for reading the Inbox expires, the next read may go back to the oldest of them.
- **A row whose TL;DR was made while the switch was off** isn't judged once it is on again, as its run was made: it
  stays until the conversation's next message, or until he is done with it.
- **A window not reloaded since the update** still draws the folded list, and still writes "# Not for you" into the list
  an agent reads, until it is.

### Round two

From the counts, and Sean's say:

- whichever relaxation is worth its runs;
- Jira and Confluence: runs of their own, for a TL;DR and a verdict;
- learning from his clears.

### Constraints

- **Note 630's run, as it is but for the verdict:** Haiku, one turn, no tools, no MCP servers, hooks off, no session
  kept, the prompt on stdin, secrets hidden first, and other people's words fenced as data.
- **The parts link only through commands,** and `ahead.js` stays one file, copied byte for byte into Teams and Email.
- **Nothing is written to Outlook, Teams or Jira** (since 2026-12-23, but for marking read in Teams a chat he clears:
  note 620, *One alert*).
- **The public repo:** no company's name; the tests' people are Ana Silva, Ben Carter and Kim Lee, at example.com.

### Left to the builder

- The question's wording, and the verdict line's form.
- The record's fields for a verdict and a Needs me, and how two windows' records merge them.
- The fold's markup, and whether it stays open across a reload.
- How the counts are kept once across windows, and their files' shape.
- The day's counter, and its lock.
- The switch's key and words.
- The Jira search's shape, and how much of the comments it returns.
- Which window makes Email's daily read and Jira's search for the counts, so that more windows don't mean more reads:
  every window sweeps Jira today.

*The plan's calls*, next, settle each.

### The plan's calls

Made while planning the build (2026-12-18), each my call, for Sean to check. A call the build changes is changed here.

- **The verdict line:** `VERDICT: yes`, `VERDICT: unsure`, or `VERDICT: no, ` and a kind. Every line of that form is
  taken out of the TL;DR, and only the answer's last counts. A kind is read leniently (no article, a stop after it, the
  service notice's hint), but one not on the list is none. *(As built: lines that don't all say the same give none,
  Ruling 15.)*
- **The question:** whether "the message marked → asks something of <him> or waits on <him>, read with the messages
  around it: a question to them; something they are asked to do, decide, review or approve; a deadline of theirs; or
  an answer someone waits for from them", <him> being how the run names him (his name in Teams; in Email his name and
  address, or his address alone); then the three forms with the kinds, and "Say no only when you are sure; when in
  doubt, say unsure." *(As built: this said "you" for him, where the run's words name him and say "them".)*
- **His last message** *(2026-12-24)*: with one, the question's list ends "an answer someone waits for from them; or
  something they asked for in their message marked ← that has now come, for them to look at", and a line before it says
  the message is there only to understand the others by: "leave it out of the TL;DR, and nothing <him> said, offered or
  promised in it waits on <him> by itself." Without that, a small model tried on made-up chats took "sounds good",
  after his "I will send the numbers on Monday", for a yes. With no last message the prompt is as before.
- **The marks:** the message that put the row there has `→` before its time; an email's audience is inside its time's
  brackets, `[2026-12-17 13:41, to you and 12 others]`. Neither a sender's name nor a message's text can fake them:
  names come after the brackets, and a text's lines are indented.
- **Read means read whole:** a message cut to fit the 8,000 characters isn't read, so a very long one isn't judged.
- **The switch off, today's run exactly:** the finer chat kinds, the marks and the audiences reach the model only when
  it is asked for a verdict, and his name in Email only while the filter is on. *(As built: Email names him before the
  Agents part knows whether the run will be judged.)*
- **The records:** a verdict is `{ asks, kind, for, at }`, `for` the time of the message it judged, and in Teams
  `question` too, and for a one-to-one's thanks that isn't all there is to read, `more` (2026-12-24); Needs me is
  `held`, that message's time. In Teams two windows' writes merge: the verdict on the
  later message, then the later made; the later `held`. *(As built: Email writes each as it writes a TL;DR, reading the
  email's record and writing it back, and a check's write keeps both. Since [note 631](631-needs-you.on-codex.md) a
  verdict also has `by`, `claude` or `codex`: which one judged.)*
- **The question rule reads what the run is handed:** in a one-to-one, the other person's messages since his last,
  among the 50 read, also any the 8,000 characters leave out; for an @mention, that message. It is worked out when the
  verdict comes, and kept with it. *(As built: this said "what the run read".)*
- **The TL;DR shows while it reaches the message that put the row there,** not only while it reaches the newest: it
  may be up to 15 minutes behind a group's talk.
- **Runs for a message that puts a row there go before runs for talk,** each newest first, so the cap is spent on them
  first.
- **Clear all and Needs me** act on a row only while its message is the one shown, and Clear all only while the row is
  still in the fold. A single Clear works as now. *(Until 2026-12-23 in Teams, and until 2026-12-26 in Email:
  notes [620](620-needs-you.teams.md#one-alert-2026-12-23) and
  [613](613-needs-you.rule-switches.md#what-a-switch-does).)*
- **The fold's line** shows Clear all only while open. Teams keeps the fold open across a reload, as its Today; Email
  for the page's life, as its Needs you.
- **The counts:** one file per thing counted, `days/<day>/<name>/<the key's sha1>`, made only if absent, so windows
  never lock and a key counts once a day for each name; each past day becomes `<day>.json`, its numbers only. The
  folders are `teams`, `email`, `jira` and `agents`, each with `counts/`, under `~/.config/agentic-works/`. A row is
  counted in, judged up or moved down when drawn, on each day it is drawn; moved back at Needs me's click; and cleared
  or answered when a drawn row leaves and its record says which. In Email, a reply sent from a thread tab is recorded
  as a clear, so it counts as one. *(As built: judged up or moved down only on the day the verdict was made, so once
  for each verdict, Ruling 14.)*
- **Unjudged** has a fourth why: an answer with no readable verdict. The cap's is counted by the parts, for each row
  waiting on a verdict while the ready check says the day's runs are used.
- **The day's runs** are counted at each start of `claude`, Haiku's fallback included, in the Agents part's own
  `counts/`. The hour the cap was reached is kept, and the output says so once a day in each window.
- **The switch:** `agents.needsYouFilter.enabled`, "Move what asks nothing of you to Not for you" *(since 2026-12-31
  "Take what asks nothing of you out of Needs you")*.
- **Email's CC read:** at the first check that works each day, in whichever window makes it, from where the last
  read began, 24 hours back at most; its emails counted by id, and their threads by conversation id. A failed read
  waits for the next day.
- **Jira's watched search:** after a sweep, in one window each 15 minutes at most, over the last 20, then each
  ticket's comments since. A comment by a person, not his and not mentioning him, is counted. *(As built: it rides on
  the sweep, which comes every hour while no window is focused; this said "each 15 minutes".)*

### How it will be checked

- **Tests,** with no Graph and no model, as note 630's: a stand-in `claude` records what it was asked.
  - The run is asked for a verdict only with the switch on; the message that put the row there is marked; a run whose
    cut leaves it out isn't asked.
  - The answer: each verdict form read; an unreadable one, or a kind not on the list, is none; the TL;DR kept either
    way.
  - The rows: the fold by verdict, Needs me and the message that put the row there; a newer such message back up until
    judged; a newer other message leaving it; the question rule; each switch off; a lost sign-in leaving the fold.
  - Needs me and Clear all in the records, and through two windows' merge; a row whose message changed since it was
    shown left alone; the badge without the fold.
  - The cap: the 100th run goes, the 101st doesn't, and a new day starts again; two windows share it; the switch off
    keeps it.
  - The pace: a run for talk waits 15 minutes, one for a message that puts the row there 2.
  - The counts: once across two windows; no text in them; the first-name, CC and watched counts from fixtures, the CC
    count from the daily read, not the delta.
  - The lists' *Not for you* part, and the items skill's words.
  - `ahead.js` the same in both parts.
- **Live, Sean's:**
  - a file-share notice and a broadcast land in the fold with their kinds, and a real ask stays up;
  - Needs me, Clear all and the badge, in two windows;
  - the switch off and on;
  - the counts' files after a day;
  - the share notice's headers (*The share notices*).

### The builder check (2026-12-18)

A fresh reviewer read this section as a builder would, against the code at `2cca9c10`, and asked four questions. Each
is settled above, as my call, for Sean to check:

1. **Which runs go when more than 100 a day are wanted?** Talk now waits 15 minutes, so one busy chat can't use the
   day; the cap stays a hard stop, as he approved (*The day's runs*).
2. **Is an edited message judged again?** No, as today (*Known limits*).
3. **Do the fold's rows stay there with no Claude sign-in?** Yes: only the switches bring every row back (*Which rows
   go to the fold*).
4. **Does the cap hold with this switch off?** Yes: it is on every Needs you run (*The day's runs*).

It also found where the flows and the text differed, and three ways things could go wrong. The flows now say that
Email has no question rule, where the day's runs and the counts are kept, and that a run which can't read the message
that put its row there isn't asked for a verdict. The Agents part counts its runs, not each refusal. The three:

- An edited message (2, above).
- Email's delta link keeps the fields it began with, so neither CC nor `sender` would arrive. CC now comes from a
  daily read of the day's Inbox, and `sender` from the headers read already (*The counts*, *The share notices*).
- Clear all on a fold drawn just before a newer message brought a row up would clear that message unseen. Clear all
  and Needs me now act only on the message each row was shown for (*The fold*).

<a id="built"></a>

### What was built

On works3, 2026-12-18, from local main at `9d5d96c3`, in the plan's 14 tasks, the last of them this section. It was
built subagent-driven, as Sean chose: a fresh implementer and a reviewer for each task, and a round of fixes where a
review asked for one. The review of the whole branch found it ready to merge with fixes, made in one more round
(Rulings 14 to 17, below); the whole suite, run at the finish, asked for one more, for screens that can't hover
(Ruling 18). Merged locally into main in `de77fd98` and included in 1.1.50. The sections above are the design as he
approved it; *The plan's calls* are changed in place where the build changed them, each marked *(as built)*. *The share
notices* isn't built: it waits on his yes to one live read. The live checks of *How it will be checked* are his, still
to do.

**The commits**, oldest first, a task's fixes with it:

- `2cca9c10`: Needs you's rules, this note's first part
- `f2321fc3` + `6cb5e126`: this design, for Sean; then the plan, and *The plan's calls*
- `c46392f0` + `ec388bee`: `counts.js`, copied byte for byte into the Teams, Email, Jira and Agents parts; its fix
  (`read()` rolls up at every call, not only at a window's first of a day)
- `353a5fd7`: `ahead.js`, shared by Teams and Email: talk's 15 minutes, the kinds, where a row goes, and the list's
  *Not for you* part
- `9a8eb885`: `itemLines.js`: the verdict asked, and read
- `7b5d0d46`: `perch.makeItemLines` and `perch.itemLinesReady`: the verdict, the day's 100 runs, and the switch
- `57d202fb`: Teams' records and rows: the verdict, Needs me and the fold
- `74d7d853`: Teams' check: the fold drawn, Needs me and Clear all kept, and the counts taken
- `400e5e4d`: Teams' sidebar: *Not for you*, with Needs me and Clear all
- `aa6c3a81` + `6d1a5a58`: Teams' run judges the row, and *Not for you* is drawn, kept and listed; its fix (a message
  that came while its run was out is judged too: Ruling 10, below)
- `13529d69`: Teams' first-name count
- `0a5696d0`: Email's records and rows: the verdict, Needs me and the fold
- `3066b981`: Email's run judges the thread, and *Not for you* is drawn, kept and listed
- `1bf31450`: Email's daily CC count
- `cd2a797a`: Jira's and Confluence's counts, and the watched count; the last commit with the plan
- then this section's commit: the READMEs, the items skill and note 101, and the plan deleted
- then the fixes the review of the whole branch asked for (Rulings 14 to 17), and the READMEs and this section with
  them
- `2a37cc7c`: Teams' Needs me on a screen that can't hover (Ruling 18), which the root suite's touch test asked for;
  then this section with it

**The files**

- **Shared.** `parts/teams/src/counts.js`, new, copied byte for byte into `parts/email/src`, `parts/jira/src` and
  `parts/agents/src`: the counts (`createCounts`, with `add`, `total`, `once` and `read`). `parts/teams/src/ahead.js`,
  copied into Email: talk's pace (`TALK_GAP_MS`, `decide`'s `talk`), the kinds (`VERDICT_KINDS`), a verdict's shape
  (`verdictShape`), where a row goes (`placeOf`), and the list's fold (`listText`).
- **The Agents part.** `parts/agents/src/itemLines.js`: the kinds, the same as `ahead.js`'s; a message cut to fit
  (`within`'s `cut`); whether the marked message was read whole (`reasonRead`); the question (`prompt`'s `judge`); the
  answer less its verdict lines (`withoutVerdict`), and the verdict (`verdictOf`). `parts/agents/src/extension.js`:
  the switch (`filterOn`), the cap (`RUNS_CAP`, `runCounts`, `runsUsed`) and the two commands.
  `parts/agents/package.json`: the setting; the root `package.json` is built from it.
- **Teams**, in `parts/teams/src/`. `needsYou.js`: the record's `verdict` and `held` and how two merge; a row's
  `rule`, `at`, `fold` and `kind`; the question rule (`asksQuestion`); the first-name count (`nameCalls`); and a
  view's counts (`countsOf`). `needsCheck.js`: the fold in `render`, `needsMe`, `clearAll`, what `tldrWanted` hands
  over (`talk`, `reasonId`, `at`, `rule` and the finer `kind`), and `keepTldr`'s verdict. `extension.js`: `foldOn`,
  the counts, the run's request and its verdict, the unjudged counts, the list's fold and the first-name count.
  `sidebar.js`, with `parts/teams/media/sidebar.js` and `sidebar.css`: the fold, Needs me and Clear all.
- **Email**, in `parts/email/src/`. `store.js`: `putTldr`'s verdict, `hold`, `clear`'s `through`, and `put` keeping a
  stored verdict and `held`. `list.js`: `foldOf`, a fold row (`recordRow`) and a view's counts (`countsOf`). `ask.js`:
  the audience (`audienceOf`) and the mark. `mail.js`: his name (`whoAmI`) and the CC read (`inboxSince`). `rules.js`:
  `ccOnly`. `extension.js`: `foldOn`, the counts, the run, `needsMe`, `clearAll`, the list's fold and the CC count
  (`ccRead`). `sidebar.js`, with `parts/email/media/list.js` and `list.css`: the fold, Needs me and Clear all.
- **Jira**, in `parts/jira/src/`. `needsYou.js`: `ruleOf` and `countsOf`. `needsCheck.js`: the counts in `render`,
  and `watched`. `extension.js`: the counts, and the watched count's slot after a sweep (`sweepNeeds`).
- **The docs.** Each part's README: [Teams](../../parts/teams/README.md#what-chirp-writes-to-disk) (talk's pace, the
  fold and the counts), [Email](../../parts/email/README.md#what-it-does) (the fold and the counts),
  [Jira](../../parts/jira/README.md#needs-you) (the counts) and [Agents](../../parts/agents/README.md#the-composer)
  (the verdict, the day's 100 and talk's 15 minutes; and, in
  [Permissions](../../parts/agents/README.md#permissions), that a tab asks before it reads the counts). The items skill
  (`skills/agentic-works-items/SKILL.md`) answers "what needs me?" from Needs you, then says how many are in *Not for
  you*, and of what kinds, and last what is switched off (note [613](613-needs-you.rule-switches.md)). Note 101's entry
  says it was built.
- **The tests.** `test/counts.test.js`, new, and `test/ahead.test.js`, which also check the copies and that the
  Agents part's kinds are `ahead.js`'s. The Agents part's `itemLines` and `host` tests. Teams' `needsYou`,
  `needsCheck`, `sidebarPage` and `host`; Email's `store`, `rows`, `ask`, `mail`, `rules`, `sidebar`, `listPage` and
  `host`; Jira's `needsYou` and `needsCheck`. None calls Graph, Jira or a model: a stand-in for `claude` records what
  it was asked.

**What a list's reader sees** *(until 2026-12-31; since then Needs you's entries alone)*. Each list's Needs you entries
are as before. While the filter is on and a row is in
the fold, the list then has a blank line and `# Not for you: <n>, judged by a small model to ask nothing of you; Needs
me in the sidebar brings one back.`, then each such row, newest first, as `## <name>`, `  ids: <ids>` and
`  not for you: <the kind's words>`: in Teams the chat's or channel's name, and `chat id …` or `team id …, channel id
…`; in Email the thread's subject, and `conversation id …`. It has no newest line and no TL;DR. With nothing in Needs
you, "Nothing needs you." comes before it. With a row there by his own rule in words
([note 612](612-needs-you.in-your-own-words.md)), the line says "to ask nothing of you, or to go by your own rule".

**The counts' names**, in `~/.config/agentic-works/<part>/counts/`:

- Teams: `teams.<rule>.<event>`, the rule `oneOnOne`, `groupMention`, `channelMention` or `groupNew`, keyed by the
  record's key and the time of the message that put the row there; and `teams.firstName.message` and
  `teams.firstName.chat`, by the message's and the chat's ids. While a group chat's @mentions are off
  ([note 613](613-needs-you.rule-switches.md)), its row counts as `groupNew`, and what a run left unjudged under the
  rule it judged for.
- Email: `email.toYou.<event>`, by the email's id; since 1.1.54 `email.toYou.rule.in` and
  `email.toYou.rule.unconfirmed`, for the rules he makes; and `email.cc.email` and `email.cc.thread`, by the email's
  id and its conversation's. `cc-read.json`, beside them, is where the last CC read began.
- The events: `in`, once for each day a row is there, one that is out of Needs you too; `up` and `down.<kind>`, once for
  each verdict, on the day it was made (Ruling 14); `back`, until 2026-12-31; `cleared.up` and `cleared.fold`;
  `answered.up` and `answered.fold`, `fold` being one that was out; in Teams since
  2026-12-23 `read.up` and `read.fold`, a row that left because he had read it
  ([note 620](620-needs-you.teams.md#one-alert-2026-12-23); never for `groupNew`, whose rows always left so);
  `unjudged.cap`, `unjudged.failed`, `unjudged.notRead` and `unjudged.noVerdict`. The kinds' ids, in order: `fileShare`,
  `service`, `announcement`, `newsletter`, `outOfOffice`, `sales`, `thanks`, `fyi`, `passing`, `nothing`. When Codex
  judged, `up`, `down.<kind>` and `back` have `codex.` before them ([note 631](631-needs-you.on-codex.md)).
- Jira and Confluence: `<rule>.in`, `<rule>.cleared` and `<rule>.answered`, the rule `jira.mention`, `jira.assigned`,
  `jira.closed`, `jira.comment`, `confluence.mentionComment`, `confluence.mentionPage` or `confluence.comment`, keyed
  by the record's key and its fact's time; and `jira.watched.comment` and `jira.watched.ticket`, by the comment's id
  and the ticket's key.
- The Agents part: `runs.<teams|email|other>.<reason|talk>`, one for each start of `claude`, with no key (for `codex`,
  the same with `.codex` at its end); and `capped.<HH>`, the hour the day's runs were used, once a day.
- A day's counts are files under `days/<day>/<name>/`. At a window's first count of a later day, each past day becomes
  `<day>.json`, `{ day, counts }`, its numbers by name, and days more than 90 back go.

**The build's calls**, made by its controller, each with what it costs if wrong, for Sean to check. These settle or
change the design:

- **The counts' folder may hold other files** (Ruling 1). Reading and pruning touch only `<day>.json` files and
  `days/<day>` folders, so Email keeps its CC read's mark, `cc-read.json`, there. If wrong: the mark misread or
  removed, so the CC read starts 24 hours back.
- **`counts.js` is one file, copied byte for byte into four parts,** as planned: parts can't require each other's
  code, and copies a root test checks are how `ahead.js`, `frontTime.js` and `secretHide.js` are kept. If wrong: four
  copies to keep in step, which `test/counts.test.js` enforces.
- **An answer's `unjudged` is counted** as `unjudged.notRead` for 'not read' and `unjudged.noVerdict` for 'no verdict'
  (Ruling 4). If wrong: count names that differ from the design's list.
- **The cap is checked before each start of `claude`, Haiku's fallback included** (Ruling 7): the fallback is a run,
  and the design says at most 100 a day; a fallback refused gives the same none. If wrong: at a day's 100th run, a
  profile without Haiku loses that one TL;DR.
- **A Teams row's `kind` is its verdict's kind,** null while it is up (Ruling 8); what the conversation is, a
  one-to-one, a group or a channel, is read from its `rule` or `ref.kind`. If wrong: a later reader of a row's old
  `kind` misreads it.
- **A run not made counts `unjudged.failed`** (an answer of no lines, one not kept, or a throw), **but not one stopped
  because he signed out or switched it off meanwhile** (Ruling 9): that is his doing, not a failure. If wrong: the
  failed count is a little low after sign-outs.
- **A message that came while its run was out is judged too** (Ruling 10). With the filter on, Teams wants a run also
  for a row whose record has no verdict on the message that put it there, though its TL;DR reaches the newest: the run
  before read that message but wasn't asked to judge it. Wanted only for that, it isn't talk, and the claims keep it to
  one run for each newest message. The design wants each message that puts a row there judged. If wrong: one more run
  for each such race, within the pace and the cap.
- **Small calls on the counts** (Ruling 11): an answer whose verdict this build can't keep counts
  `unjudged.noVerdict`; a verdict is kept only from a run asked to judge; the cap's bare refusal after two windows
  raced past the ready check counts `unjudged.failed`, then `unjudged.cap` at the next ready check; "nothing from
  others after his last" isn't counted; the counts run on the part's own clock. If wrong: small miscounts on the day
  the cap is reached.
- **Teams' first-name count counts whatever the mentions-only setting and the filter are** (Ruling 12), since it is
  what the relaxation would let in; only while the poll is the window's and the folder this account's; keyed by the
  message's and the chat's ids. If wrong: with mentions only off, it counts chats Needs you already lets in.
- **Email's audience for one other is "to you and 1 other"** (Ruling 13), and N counts the other distinct addresses
  in To and CC, his own left out. The design gives only "to you and 12 others". If wrong: a word in the prompt.
- **`up` and `down.<kind>` are counted once for each verdict, on the day it was made** (Ruling 14), and `in` stays
  once for each day a row is drawn. The design said each is counted once; the plan's call had made it once a day,
  which counted `down` again on each day a row stayed in the fold, and so made a sure no look wrong less often when
  read against `back`. If wrong: a verdict kept just before midnight and first drawn after it goes uncounted.
- **An answer whose verdict lines disagree has no verdict, so the row stays up** (Ruling 15): lines that differ in
  `asks` or `kind`, or one among them that can't be read, give none, as no line does; lines that agree give theirs.
  The plan's call was that the last line wins, which lets a line the model was persuaded to add overrule its own. If
  wrong: a model that corrects itself with a second, different line loses that run's verdict, and the row stays up.
- **A folded group @mention outranks later talk, with mentions only off** (Ruling 16): a known limit for round two
  (*Known limits*, below), not changed now. Which message a row is was settled by note 620, and changing it is a
  design question for Sean. If wrong: in such a group, a later ask without an @ stays folded until the mention is
  cleared or answered.
- **Where nothing hovers, Teams' Needs me shows on the selected row, as its Clear does** (Ruling 18): a tap on a
  folded row opens its chat and selects the row, and a tap on its Needs me then brings it back, where Email's shows on
  every folded row. The design didn't say; the root suite's touch test asks that a button shown on hover can be
  reached on a touch screen, and lists Teams' Needs me with its Clear. If wrong: on a tablet, Teams' Needs me takes
  two taps, as its Clear does.

These are about the tests alone, and cost the product nothing if wrong: the counts' tests set the clock at local
noon, since a change of summer time can move the 90-day line a day near midnight (Ruling 2; else a test that fails
near midnight); the Agents part's cap tests use a day no other test runs on, and fill it to 99 with a second counts
object on the same folder and clock (Ruling 3; else one that depends on the tests' order); its offline suite runs with
a short `TMPDIR`, since a long one takes a socket path past 100 characters and the secret check's test then picks its
fall-back (Ruling 5); its tests run as plain scripts, `node --test --require ./test/blockingOutput.js` being the
Teams, Email, Jira and Pull requests parts' form (Ruling 6); and the Agents part's host test of a secret note's Show
leaves out the `meter` messages a usage write by another live meter in the process can post meanwhile (Ruling 17, a
test-only change outside the plan, for a flake older than this build; else a test that fails now and then).

**Calls the implementers made or were given, which the reviews accepted:**

- **Email's run** (Task 11). A thread whose run finds no address of his counts `unjudged.failed`, a run not made. A
  throw counts `unjudged.failed` only while the run is still live and the filter on, as in Teams: the review of the
  whole branch found a Sign Out's throw, and a run still out when the filter went off, counted against Ruling 9, so
  both parts now check both when they count. Needs me needs only that the row is still that email; Clear all also
  that it is in the fold. No run is made only to get a verdict.
- **Email's CC count** (Task 12). The read runs after a check that worked, not awaited by it, and its failure is
  logged. It runs only while that check's sign-in is current and the folder his account's, looked at again before any
  count or the mark is written: a superseded sign-in writes nothing, and the day's turn is then spent. The mark is the
  read's start, by the time at Microsoft since 2026-12-27 ([note 320](320-email.design.md#whose-time-it-is)); one that
  can't be read, isn't an ISO time, is later than now or is over 24 hours old counts as missing, 24 hours back. A
  sender with no address isn't a person. The keys are the message's id and its conversation's.
- **Jira's counts** (Task 13). A ticket's rule is `jira.<why>`; a page's mention in a comment is
  `confluence.mentionComment`, in the body `confluence.mentionPage`, and a comment `confluence.comment`. A row that
  left counts cleared when its record's clear reaches its time, else answered when his comment does (on a ticket, his
  comment or any move), never both; one that left for another reason, lost or a newer fact, is neither. The watched
  count is the needs check's: it runs only while the sign-in is current and the folder his, and a throw is logged and
  ends it. Its 15-minute slot is taken only after a sweep that didn't throw.

**Where the code differs from the design**, which is left as he approved it:

- **A fold row's kind is on its own line,** where the row's text was, not after " · " as in the mockup. In Teams the
  row is the chat's name (an @ before it for a mention), Needs me and ✓, then the kind; in Email the sender and time,
  the subject with Needs me and ✓ (a ✕ until 2026-12-21, see note 320), then the kind.
- **On a screen that can't hover, Teams' Needs me shows on the selected row,** as its Clear does: a tap opens the
  chat and selects the row, a tap on Needs me then brings it back (Ruling 18). Email's always shows.
- **Email's Clear all clears up to the email shown with a new `through`** in the store's `clear` (that email and older
  ones), not with `before`, which would leave that email itself.
- **The fold line shows only while Needs you is open,** in both parts: closing Needs you hides it too. In Teams the
  filter box filters its rows, and Clear all clears only those shown; the line's count is all of them.
- **`in` counts each day:** a row in Needs you for three days counts `in` on each, so added across days, `in` counts
  rows by day, not rows let in. `up` and `down.<kind>` count once for each verdict, on the day it was made (Ruling 14).
- **His name reaches the model while the filter is on,** also in a run that isn't judged: Email builds the request
  before the Agents part knows whether the email will be read whole, so a run whose email is cut is asked today's text
  with his name beside his address (*The plan's calls*).
- **The question rule reads every message handed to the run,** also any the 8,000 characters leave out: it can only
  keep a row up more often (*The plan's calls*).
- **Email's records don't merge two windows' writes.** A verdict, which comes with its TL;DR, and a Needs me are each
  written by reading the email's record and writing it back, with no lock, as a TL;DR was: two windows writing the
  same email in that moment can lose one. Teams' records merge both (*The plan's calls*).
- **`perch.itemLinesReady` writes at the cap:** the first time a window finds the day's runs used, the hour is kept,
  once across windows (`capped.<HH>`). Note 630 had it write nothing; it still prepares nothing in the profile's
  folder.

**Checked.** Each task's new tests were seen failing first, but for a few that guard what didn't change, and for Task
13's, written after its code: its review ran them against the code before the task, and saw them fail. So were the
new tests of the review's fixes, but for the items skill's words, which they guard as written. On this branch's last
code every Teams (889), Email (776) and Jira (833) test file passes, as do the Agents part's offline suite and the
root's `ahead`, `counts`, `manifest`, `noCompanyNames`, `noOldName`, `privateNames` and `skills` tests.

**Known limits**, found while building, for round two or Sean:

- **The counts are events, not outcomes.** One row's message can be counted `unjudged.failed`, then `unjudged.cap`,
  then `down`, on one day; in Teams, at the cap, a row whose run kept no verdict is counted `unjudged.cap` too.
- **The watched count reads only the last 20 minutes, after a sweep,** and a window sweeps every 15 minutes while it
  is focused, every hour while not: with no window focused, it can count as little as a third of those comments. It is
  a lower bound.
- **His first name is the first word of his Teams display name:** a name written surname first gives the surname.
- **The first name isn't Unicode-normalised,** so a name with a decomposed accent can be missed by the first-name
  count.
- **With mentions only off, a group @mention that was taken out stays the row's message** (Ruling 16), so later talk in
  that chat isn't judged on its own until the mention is read, cleared or answered: a later ask without an @ has no row
  until then.
- **The cap fails open when the counts folder can't be written:** a run then goes uncounted.
