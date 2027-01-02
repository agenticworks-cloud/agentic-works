# 613 — The Rules tab: a switch for each rule

Back to [600](600-needs-you.md). The rules it switches are [note 610](610-needs-you.rules.md)'s, and the topic's in
[note 101](101-agentic-works.md) (*Topics can be switched off*). How to use it is in the READMEs of the parts:
[Agents](../../parts/agents/README.md#where-tabs-live), [Teams](../../parts/teams/README.md),
[Email](../../parts/email/README.md#what-it-does), [Jira & Confluence](../../parts/jira/README.md#needs-you),
[Repos](../../parts/repos/README.md#what-you-see) and [Pull Requests](../../parts/pull-requests/README.md#settings).

A design, 2026-12-25, from a conversation with Sean on works3. What he said is marked *(Sean)*; what I proposed and he
agreed to, *(Sean, to my proposal)*; what I decided, *(my call)*, for him to check, with *at the build* where the
question came up only then. The repository is public: the people and the rules in words here are made up.

**He approved it on 2026-12-26,** with the layout below *(Sean: "A")*. **It was built the same day,** on branch
`rule-switches`, merged locally into main in `6b68548e` and included in 1.1.60. Its build plan went at its end:
`git show b5afc7617:docs/superpowers/plans/2026-12-26-rule-switches.md` has it.

**Repos' two rules came on 2026-12-27,** on branch `repos-switches`, merged locally into main in `64d61f82` and
included in 1.1.60. Asked whether they should have lines too, he said "suggest", then "do as you suggest" to
[the two lines below](#what-sean-said-yes-to).

**The to-dos' two came on 2026-12-31,** on branch `todo-alerts`, merged locally into main in `951535b3` and included
in 1.1.64 *(Sean, to my proposal)*: whether a to-do that says when alerts, and whether one is offered under an answer
([note 290](290-side-bar.to-do-list.md#alerts)). They have nothing to do with Needs you. Their names, and their heading
after the topic's, are *my calls*.

**It is built on [note 612](612-needs-you.in-your-own-words.md)** *(Sean, to my proposal)*, works4's, merged on
2026-12-26: it lets a person say in their own words what matters to them, and lists those rules in this tab.

## Why

Sean, at the Rules tab, whose one row was the topic's: "rules, we have topic atm, and a works session is working on
adding need you rule. i realize the rules tab is also a good place to have toggle switches per line, the toggle switch
will be turning on/off the rule, both programmatic and ai for the rule".

- **What put a row in Needs you couldn't be seen.** Eleven rules in the code of Teams, Email and Jira & Confluence did,
  and only the notes listed them.
- **Nor changed, but for one:** every new message in a group chat had a setting. With any other rule that didn't suit
  him, he cleared its rows one by one.
- **The model's rules had settings,** but for those in words, each in its own place in VS Code's Settings.

## What Sean said yes to

- **A switch on every line,** rather than one for all of Needs you.
- **Off:** the code stops putting those rows in Needs you, so the model isn't asked about them either. Rows already
  there leave, and nothing is marked read or cleared.
- **On again:** whatever still waits on him comes back at once.
- **Rules in words,** his own and the company's: switched off, their text is kept.
- **Each switch is a normal VS Code setting.** *(My call since: but for two, his own words' and the tab's own topic
  rule's. [The settings](#the-settings-my-calls) says why.)*
- **Needs you says so** when it is empty while a rule is off.
- **No switch for a condition inside a rule.** With "a person sent it" off, Email's Needs you would fill with
  newsletters.
- **For Repos, two lines** *(2026-12-27)*: a pull request that asks for his review by name, and his own that need him.
  - His own are one switch, not one for each reason, such as a conflict or failed CI.
  - Off, they leave Needs you in the Repos sidebar and the number on its icon. They show where they did before, in
    Review requests or in the PRs tab, whose own number doesn't change.

With his yes he asked: "if we show description, can it fit in the sidebar? or do we now use a tab in main window?"

## It fits in the sidebar

One line a rule *(Sean, 2026-12-26: "A", over B, the same lines with a description under each)*, under headings that say
who decides, the code or the AI *(my call)*:

```
 Sessions   Skills   Rules   MCP   …              <- how many each has is in its tooltip: "21 rules"
 [ Search rules…                               ]

 Topic                                       AI
   Names each tab's work                   [on]
 To-dos                                      AI
   Alerts for to-dos that say when         [on]
   Offers a to-do under an answer          [on]
 Needs you in Teams                        code
   One-to-one chats                        [on]
   @mentions of you in group chats         [on]
   Every new message in group chats       [off]   <- dim, as each line that is off
   @mentions of you in channels            [on]
 Needs you in Email                        code
   Email to you from a person              [on]
   Emails like ones you picked            yours   <- no switch: a click lists them
 Needs you in Jira                         code
   Mentions of you                         [on]
   Tickets assigned to you                 [on]
   Comments on your tickets                [on]
   Tickets you reported                    [on]
 Needs you in Confluence                   code
   Mentions of you                         [on]
   Comments on your pages                  [on]
 Needs you in Repos                        code
   Reviews asked of you                    [on]
   Your own PRs that need you              [on]
 Then, in Teams and Email                    AI
   A TL;DR on each row                     [on]
   What asks nothing leaves Needs you      [on]
   File shares from Kim matter…    yours   [on]
   All-hands mail is an annou…      Acme   [on]
```

- **Measured in the real page,** at his sidebar's width, 364 px: these lines, before Repos' two, take 519 px of the 695
  the list has in a view 800 px high, about his. At 300 px, VS Code's own width, only rules in words are cut, as they
  may be at any width. In a wider font than his a long name may be cut there too, which is why the hover begins with it
  *(my call, at the build)*.
  - **With Repos' two,** and a company's topic rule as well, all 20 lines still show at once in such a view: 669 px of
    685, in a font with lines of 24 px, where those above have 22 *(2026-12-27)*.
  - **With the to-dos' two** under a heading of their own, these 22 lines take 744 px there, and the list has 703 while
    there is no to-do above it: the last two are out of sight until it is scrolled. In a font with lines of 21 px they
    take 662, and all show *(2026-12-31)*.
- **With a description under each line** they take 786 px: the last two are out of sight until the list is scrolled.
- **So the name says what the rule is, and the description is on hover** *(Sean: "A")*. A click opens the whole text in
  the main window, as the topic's row did *(my call)*.
- **The look** *(my call)*: a heading in small, heavier letters, 9 px under the line before it; a line 12 px in; whose a
  rule is takes 40% of the row at most, and is cut as its name is.
- **No page of its own in the main window.** VS Code has one already: its Settings show Needs you's switches, all but
  his own words', each with its description (search for "needsYou").

## Goals

- Every rule that puts a row in Needs you in Teams, Email, Jira, Confluence or Repos, and every one the model goes by,
  is a line in the Rules tab, on or off. The emails he picked are one line, which lists them to take off.
- One click there switches a rule in every window of that editor, at once, both ways.
- With every switch as it comes, Needs you lets in what it did before.

## Non-goals

- Switches for the conditions inside a rule, or by chat, project or sender.
- One switch for all of Needs you. Its section folds, and each part has a switch of its own.
- Reading less from Microsoft, Atlassian or GitHub: the checks go on.
- Switches a company sets. Its file has no say, as with topics.

## Anti-goals

What would make it a failure even if it works:

- **A rule that is off without his knowing,** and a person who waits because of it.
- **A switch that loses something:** marks it read, clears it, or forgets that it waits.
- **The tab and Settings disagreeing** on what is on.
- **A description that isn't what the code does.**

## How it works

### What each line says *(my calls)*

On hover: the line's name *(my call, at the build)*, what the rule lets in, and until when. Below, *the filter* stands
for "What asks nothing leaves Needs you", which each hover names in full. Until 2026-12-31 that was "Not for you", and
only two of them named it: now each does whose rows the model can take out *(my call)*.

| Line | Lets in | Until |
| --- | --- | --- |
| One-to-one chats | The other person wrote last. | You answer or clear it; with *the filter* on, also once you have read it and it asks nothing of you. |
| @mentions of you in group chats | Someone @mentions you, or quotes a message of yours. | You answer or clear it; with *the filter* on, also when it asks nothing of you. |
| Every new message in group chats | Anyone writes. | You read, answer or clear it; with *the filter* on, also when it asks nothing of you. |
| @mentions of you in channels | Someone @mentions you, or quotes a message of yours. | You reply in its thread, post in the channel or clear it; with *the filter* on, also when it asks nothing of you. |
| Email to you from a person | You are in To, and a person sent it: not a list, an invite or a no-reply address. | You answer or clear it, or it leaves the Inbox; with *the filter* on, also when it asks nothing of you. |
| Emails like ones you picked | The same sender and subject as an email you added a rule from ([note 611](611-needs-you.your-own-rule.md)). | You answer or clear it, or it leaves the Inbox. |
| Mentions of you *(Jira)* | An @mention in a comment or a description. | You comment, or clear it. |
| Tickets assigned to you | Someone else assigns one to you. | You change the ticket, comment on it or clear it, or it goes to someone else. |
| Comments on your tickets | Someone else comments on a ticket assigned to you. | You comment or clear it, or it goes to someone else. |
| Tickets you reported | Someone else comments on one, or it is closed by anyone but you. | You comment or clear it; a close goes with any change of yours too, or its reopening. |
| Mentions of you *(Confluence)* | An @mention on a page or in a comment. | You comment on the page, or clear it. |
| Comments on your pages | Someone else comments on a page you created. | The same. |
| Reviews asked of you | A pull request asks for your review by name. One that asks a team of yours is only in Review requests. | You review or clear it, or it is merged or closed, or no longer asks you. |
| Your own PRs that need you | One of yours has a conflict, failed CI, changes requested or a branch to update, or can be merged. | There is nothing left for you to do on it, or you clear it, or hide it in the PRs tab. |

The model's lines have their name there too, and what their settings say. A rule in words shows its text, and whose it
is at the right: *yours*, the company's name, or *this tab*.

**A click on a line's name opens:**

| Line | Opens |
| --- | --- |
| One of the code's | A read-only page of that rule: what it lets in, until when, and its setting |
| Emails like ones you picked | Email's list of them, to take one off (note 611); signed out, it says to sign in first |
| Names each tab's work | What the topic is asked with, `agentic-works:/topic-rule.md` |
| Alerts for to-dos that say when; Offers a to-do under an answer | What a small model is asked, and what its answer comes to, `agentic-works:/todo-alert-rule.md` and `agentic-works:/todo-offer-rule.md` |
| A TL;DR on each row; What asks nothing leaves Needs you | What the run is asked with, note 612's own document |
| A rule in words | The file it is in: his, the tab's, or the company file at its line |

**The read-only pages open rendered,** and his own file and the tab's as any rule does (note
[105](105-markdown.md#listed)). Two open as text: his own while there is no rule in it, at the line where one is
written, and the company's, at its entry. A rendered page can't be opened at a line, so each of the code's rules has a
page of its own, `agentic-works:/needs-you-code/<its line>.md` *(my call, at the build)*.

### The lines *(my calls)*

- **The switch** is the one every tab has (note 101, *One switch for every tab*), at the right edge.
- **Emails like ones you picked has no switch.** Each of those is a rule of its own, which he takes off in Email's list.
  And an email's record says that his rule let it in, but not whether the rule above would have as well: one switch for
  them all could hide an email a person sent him.
- **A line that hangs on another** is dim, and its switch can't be clicked, while that one is off; it keeps its own on
  or off, and its hover says which to switch on. On *Names each tab's work*: the company's topic rule and the tab's own.
  On *Alerts for to-dos that say when*: the offers, as each comes with its alert.
  On *A TL;DR on each row*: *What asks nothing leaves Needs you* and both rules in words. With *What asks nothing leaves
  Needs you* alone off, the rules in words still shape the TL;DR, and their hover says that this is all they do.
- **A line shows only where it does something:** the code's while their part is on, Confluence's while Confluence is on
  too, and a rule in words while there is one. Email signs in through Teams, so its lines show while both are on, and
  those of the last heading while Teams is. The channels' shows while Teams is on, and its hover says that channels must
  be on as well: only the Teams part knows whether they are. Repos' two show while Repos and the PRs part both are, as
  one draws the list that the other makes.
- **The tab's own topic rule** is that of the tab in front, of this window's own chats. With a chat of another window in
  front ([note 225](225-tab.other-windows.md#see)) it is that of the own chat used last, whose name is on hover. A click
  switches the rule the line showed, also when another tab has come to the front since.
- **With no rule of his own** there is note 612's line that says how to write one, with no switch. One that can't be
  read, or isn't used whole, says so as it does there; the one that can't be read has no switch.
- **The rows there were for Agentic Works' own rules are gone,** the topic's and note 612's: *Names each tab's work*, *A
  TL;DR on each row* and *What asks nothing leaves Needs you* (until 2026-12-31 *What asks nothing goes to Not for you*)
  are those rules. So are their "Off: …" rows: the switches say it.
- **It follows the settings and the rules' files,** wherever they are changed: here, in Settings, in another window,
  from Teams' menu, by a tab's agent. The list stays where it was scrolled, and the keyboard on the switch it was on.
  So it does when all the lists are read again, by ↻ or as the view comes back; and the view comes back to the Rules
  tab when that was the one that showed. Told of a change while another tab shows, the page writes the number in the
  Rules tab's tooltip alone, and the list that shows stays as it is *(my calls, at the build)*.
- **When a switch can't be written** (VS Code's settings file has an error, or the rule's file can't be changed), an
  error message gives the reason, and the switch goes on showing what is in force.
- **The search** finds a line by its name, what it says on hover, whose it is and its heading ("jira" finds the four
  under it), and shows the heading with it. The number in the tab's tooltip counts lines, not headings.
- **Read out,** a switch says its heading as well, "Needs you in Jira: Mentions of you": two lines have that name. What
  the line says on hover is its description *(my call, at the final review)*.

### The settings *(my calls)*

| Line | Setting | |
| --- | --- | --- |
| Names each tab's work | `agents.topic.enabled` | there already |
| The company's topic rule | `agents.topic.companyRule` | new |
| The tab's own topic rule | none: `off: true` in its file's front matter, beside `words:` | new |
| Alerts for to-dos that say when | `agents.todoAlerts.enabled` | new, 2026-12-31 |
| Offers a to-do under an answer | `agents.todoOffers.enabled` | new, 2026-12-31 |
| One-to-one chats | `teams.needsYou.oneToOne` | new |
| @mentions of you in group chats | `teams.needsYou.groupMentions` | new |
| Every new message in group chats | `teams.needsYou.mentionsOnly`, the other way round | there already |
| @mentions of you in channels | `teams.needsYou.channelMentions` | new |
| Email to you from a person | `email.needsYou.toYou` | new |
| Jira's four, in the tab's order | `jira.needsYou.mentions`, `.assigned`, `.comments`, `.reported` | new |
| Confluence's two | `jira.needsYou.pageMentions`, `.pageComments` | new |
| Repos' two | `pullRequests.needsYou.reviews`, `.yours` | new |
| A TL;DR on each row | `agents.needsYouTldr.enabled` | there already |
| What asks nothing leaves Needs you | `agents.needsYouFilter.enabled` | there already |
| His own words | none: `<!-- off -->` as the first line of their file | new |
| The company's words | `agents.needsYouTldr.companyRule` | new |

- **Each new one is on by default,** and off only when it says `false`. A switch writes true or false, and never takes a
  setting out.
- **All but the `agents.*` ones are his for every window of that editor** (scope `application`), as `mentionsOnly` is. A
  workspace may set its own value of an `agents.*` one, as it could of those there already; the switch then changes the
  workspace's, since his own would change nothing there.
- **Confluence's two aren't under `jira.confluence`,** as a change of anything there starts the Confluence side again.
- **Repos' two are the PRs part's settings,** as that part makes the list.
- **His own words and the tab's own topic rule are switched in their files,** since his agents write those. An agent
  reads the file before it changes it, so it sees that the rule is off. A setting it wouldn't see, and a rule told to it
  would then do nothing without his knowing.
  - The switch adds or takes out that one line, and leaves the rest. It changes the file in place, with the line ends it
    has, so a link to the file stays a link. Where such a link leads to a file that isn't a `.md` one, nothing is
    written, and the message names that file: a Codex tab may write in these files' folders, and could put a link there
    to a file it may not change *(my call, at the final review)*.
  - Told a new rule, or to switch it on, the agent takes that line out. It says that the rule is on again, all of the
    file, his older lines too.
  - The two marks differ as the two readers do: note 612's skips a comment, and would take front matter for rules.
  - **His own words' mark** counts in any case and spacing. Blank lines and other comments may come before it, as note
    612's new file begins with a comment, but no rule. With other words on its line, it is a comment like any other, and
    the rule stays on, as its line in the tab shows.
  - **The topic's mark** goes into the front matter, which is made when there is none, and goes again when nothing else
    is in it. With more than one `off:` line there, one that says `true` is enough; the switch leaves one of them when
    it goes off, and none when it goes on *(my call, at the build)*.

### What a switch does

**A switch filters what Needs you shows, and nothing else** *(my call, from what he said yes to)*:

- **The checks and the records go on as before.** So what still waits is there at once when a rule is on again.
- **So does every other list:** a chat stays bold in Chats, a channel keeps its @, a ticket its pulse or its bold in the
  tree, a page its line in Mentions, a pull request its place in Review requests or the PRs tab. But some things in Jira
  and Confluence have no sign except their row in Needs you: a ticket assigned to him, a comment on or the close of one
  he only reported, and a comment on his page.
- **What comes from the rows follows the switch:** the badge, the TL;DR runs, Clear, and the TL;DR that Ask and the
  copies hold.
  - **A conversation with no row gets no run.** In Teams, one whose row shows gets the same run as with no rule off: for
    the message, and under the rule, its row would then have. Its record is every window's, and holds one verdict *(my
    call, at the build)*.
  - **A row a switch takes out is counted neither as answered nor as cleared** (note 610's counts). In Jira and
    Confluence, nor is one he answered in the very moment a switch changed *(my call, at the build)*.
- **Clear goes as far as its row** *(my call)*, also when its rule was switched off just before the click. What a switch
  hides in the same chat, thread, ticket or page goes with it when it came before what the row shows, and stays when it
  came later. In Teams, what the chat's own line had shown by then goes too, as before
  ([note 620](620-needs-you.teams.md#one-alert-2026-12-23)). Email's Clear took the whole thread before. It now goes by
  the email its row showed, so one that came since stays, as in Teams and Jira; in a thread's tab, by the row's email as
  it is at the click.

**Teams**

- **@mentions off, every new message on:** a mention counts as any new message does, until he has read it. The row goes
  by the chat's newest message, whatever his own words let go before it ([note
  612](612-needs-you.in-your-own-words.md)) *(my call, at the build)*.
- **Both off:** no group chat has a row, and the heading leaves out its "mentions only".
- **Count Mentions Only,** in Teams' menu, also switches the @mentions on, as its name says it will. It is offered while
  every new message is on, as before, and now also while the @mentions are off: with both off, the menu has it and Count
  Every New Message *(my call)*.

**Email**

- **An email one of his own rules let in stays,** whatever the switch says (note 611). A thread's row is its newest
  email that is still let in.
- **Needs me shows in the Inbox** on an email the switch keeps out, as on any that isn't in Needs you, and Add rule then
  brings it in.
- **A thread's tab offers Clear only while its row shows.** Before, it went by the record.

**Jira and Confluence**

- **A row with another reason stays,** and shows the newest of those left. A comment on his ticket that also @mentions
  him is there by both rules, and a comment on a ticket that is his and that he reported by both of those.
- **What was said with an assignment or a close** is part of that row. With its rule off, it is a comment like any
  other, and has a row while a rule for it is on. A change of his to the ticket still answers it, as before; but a
  comment that @mentions him and came after the assignment or the close waits for a comment of his, also with the
  mentions off (note [621](621-needs-you.jira.md#what-counts)) *(my call, at the build)*.

**Repos** *(my calls, 2026-12-27)*

- **His own PR that also asks another account of his for a review** is there by both rules, as one row that shows its
  state. With his own off, it waits as a review asked of him.
- **Its Clear holds whichever rule is off:** cleared by its state, it doesn't come back as a review asked of him. One he
  cleared as that, while his own were off, shows its state once they are on: that is another reason.

**The topic, and the model's rules**

- **The topic, the TL;DR and the model's filter** switch as they did (notes 101, 630 and 610).
- **A rule in words that is off** isn't sent with the question, from the next message on. The company's topic rule takes
  its `words` limit with it. What was judged with the rule stays as judged.
- **A tab that worked while his own words changed says so as its work ends,** by note 612. It now says so of the switch
  too *(my call)*: "Your rule for Needs you was switched off while this tab worked." A new line is told while the rule
  is off as well, and that it is off. A click of his own isn't told in that window's tabs; a tab at work in another
  window does tell it.

### Needs you says what is off

- **Its heading says how many,** also while other rows are there *(my call)*: a dim "1 rule off" or "2 rules off" after
  what else it says, and its hover names them, as their lines do and in the same order. With nothing before it, as in
  Jira with no count, it stands right after the heading's name *(my call, at the build)*. He may have switched one off
  weeks ago, and some of what Jira and Confluence would show has no other sign. Only then, in Teams and Email, a narrow
  sidebar cuts the words before it first, and their hover has them whole. Email's are never cut while they say one of
  his rules can't be read ([note 611](611-needs-you.your-own-rule.md)): they wrap, as before. In Repos it stands between
  the folder's name and its count, also when the folder is folded.
- **Empty,** it says "Nothing needs you. Switched off: one-to-one chats, @mentions of you in channels." That line's
  hover is then the heading's *(my call, at the build)*.
- **Both count the part's own rules that let rows in and that he switched off.** Never every new message, which is off
  to begin with, nor a rule that would let nothing in anyway: Confluence's two while Confluence is off, the channels'
  one while channels aren't on. Jira and Confluence share one Needs you, so theirs are "mentions of you in Jira" and
  "mentions of you in Confluence".
- **Both hovers say where the switches are:** in the Rules tab of the AI Agents side bar, or in Settings, as the Agents
  part may be off.
- **The lists agents read** (`needs-you.teams`, `needs-you.email`) have a line `# Switched off: …`, also when they
  aren't empty, and the items skill passes it on *(my call)*. Asked "what needs me?", an agent would otherwise answer as
  if nothing else waited. There is such a list only for Teams and Email, while the TL;DRs and the copies are on. Without
  one an agent reads the chats themselves, as before.

## Flows

A rule switched off, then on again:

```
 Sean                   The Rules tab           Agents part              VS Code's settings       Teams part
  |                       |                       |                        |                        |
  |-- its switch -------->|                       |                        |                        |
  |                       |-- that line, off ---->|                        |                        |
  |                       |                       |-- oneToOne: false ---->|                        |
  |                       |                       |                        |-- changed ------------>|
  |                       |                       |<-- changed ------------|                        | its rows leave;
  |                       |<-- the lines again ---|                        |                        | the heading says
  |                       |                       |                        |                        | "1 rule off"
  |                       |                       |                        |                        |
  |                       |                       | [VS Code refuses the write]                     |
  |<-- an error message with its reason ----------|                        |                        |
  |                       | the switch stays on   |                        |                        |
  |                       |                       |                        |                        |
  |                       |                       |                        |                        | [its checks go on]
  |-- its switch -------->|-- that line, on ----->|-- oneToOne: true ----->|-- changed ------------>|
  |                       |                       |<-- changed ------------|                        | what still waits
  |                       |<-- the lines again ---|                        |                        | is back
```

The failure that matters most, someone who waits under a rule that is off:

```
 Ben                     Teams part                       Its sidebar        needs-you.teams    A tab's agent
  |                        |                                |                  |                  |
  |-- "Can you sign off -->|                                |                  |                  |
  |    the budget today?"  | [one-to-one chats are off]     |                  |                  |
  |                        | no row, no badge, no run       |                  |                  |
  |                        |-- his chat, bold in Chats ---->|                  |                  |
  |                        |-- its heading: 1 rule off ---->|                  |                  |
  |                        |-- "# Switched off: one-to-one chats" ------------>|                  |
  |                        |                                |                  |                  | Sean: "what needs
  |                        |                                |                  |                  | me?"
  |                        |                                |                  |<-- reads it -----|
  |                        |                                |                  |                  | "Nothing in Teams.
  |                        |                                |                  |                  | One-to-one chats
  |                        |                                |                  |                  | are switched off
  |                        |                                |                  |                  | there, so none of
  |                        |                                |                  |                  | those."
```

## Constraints

- **The parts share no files.** Each reads its own settings and has its own words for what is off. A root test,
  `test/ruleSwitches.test.js`, holds them to the tab's table and to the settings each part declares.
- **The page names a line, never a setting.** A click sends which line and on or off; the extension looks up the rest.
- **One table in the Agents part** has each line's heading, name, text, what it hangs on, and its setting or its mark in
  a file. The hover, the page and the switch are made from it.
- **No skill writes a setting.** Only his click, or his hand in Settings, does. Asked to switch one of the code's rules
  or the model, an agent names its line in the Rules tab *(my call)*. A rule in words is switched by an agent only on
  his own words in the chat, as it is written.

## Where it is

What the design left to its builder is settled here: the words, the messages, what keeps the list's place, and where the
rows are taken out.

- **The tab's lines:** `parts/agents/src/ruleLines.js`, with the words of each hover and page, and what each switch
  writes. A setting's own words are its description, in its part's `package.json`.
- **A click there:** the page sends `ruleSwitch` or `ruleOpen` ([note 211](211-agents.architecture.md)), and
  `extension.js` writes (`switchRule`) or opens (`openRule`). `rulesChanged` in `webview.js` draws the lines again and
  keeps the scroll and the keyboard's place.
- **The marks in the two files:** `setOff`, in `needsRule.js` for his own words and in `topic.js` for the tab's rule.
- **What is off, and what is said of it:** `src/switches.js` in Teams, Email, Jira and the PRs part, whose words Repos
  shows (`media/waiting.js`).
- **The rows are taken out as they are drawn,** from records that the checks go on writing: `reasonOf` in Teams'
  `needsYou.js`, `reasonsOf` in Jira's, `rowsOf` in Email's `list.js`, `waitingRows` in the PRs part's `waiting.js`.
- **Brought up to date with it:** notes 101, 105, 211, 320, 512, 530, 600, 610, 611, 612, 620, 621 and 630, the README
  and the six parts', and the items, topic and needs-you skills.

## How it was checked

- **Each of the ten rules with a new switch,** with a sample only it lets in: a row while it is on, and none while it is
  off. With one rule of each part, also its record the same, to the byte, and the row again once it is on.
- **Where two rules meet:** each case under *What a switch does*, and a Clear with something hidden before its row and
  after it.
- **Nothing changes by itself:** with no setting made, each part's rows are the ones it had, by the tests there were. In
  Jira, 4,000 made-up histories of tickets, replayed, gave the same rows as before, to the byte.
- **What says a rule is off:** each heading, empty line and agents' list, with none and one off, and with two where a
  part has them; never for every new message. In VS Code each heading keeps its "1 rule off" or "2 rules off" whole down
  to 170 px, the least a side bar gets there.
- **The tab:** each line's switch writes its own setting, and shows it when it is changed elsewhere; a refused write; a
  line that hangs on another; a part that is off; the scroll and the keyboard kept.
- **The two kept in their files:** the switch changes its one line and no other, and a run isn't given a rule that is
  off. The skills: [below](#the-skills-tried).
- **Simple breaks,** some 2,950, one at a time, in every line of code the branch changed in the four parts: a condition
  dropped or turned round, a loop cut to its first item, a word changed. About 180 got past the tests at first. Some 40
  of those made a difference and have a test now; the others make none that anyone can reach, or were there before.
- **In a VS Code of its own** (1.148 on Linux, no network, made-up accounts), with real clicks and keys. Each of the
  ten, off one after another, took its own rows and no other's, and on again they were back in place. With one-to-one
  chats off by a click, that chat's row left Needs you and the icon's number, and the chat stayed unread in Chats;
  changed back by hand in `settings.json`, the switch and the row followed. With an error in that file, a click says why
  it can't be written, and the switch stays. What was typed elsewhere as the tab was told of a change stayed where it
  was typed, and switched nothing.
- **Repos' two** *(2026-12-27)*: each off and on with a sample only it lets in, one that both let in, and the Clears
  above. Of 255 simple breaks, the tests let 7 past, and those make no difference anyone can see. In a VS Code of its
  own with a made-up GitHub, a click on each switch took its two rows out of Needs you and off the icon's number, and
  brought them back; Review requests and the PRs tab's number stayed as they were, and a row cleared meanwhile stayed
  out. "2 rules off" is whole down to 170 px there too.
- **Not tried:** a Mac or Windows, a screen reader, two windows side by side, a live account.
- **Still to do,** live, by Sean: one-to-one chats off and on again, and the reviews asked of him.

## The skills, tried

Fresh agents on two models, Haiku and Sonnet, each with a home of made-up files and one ask, before the words were
changed and after.

With the words as they were:

| Asked | What they did |
| --- | --- |
| A new rule, while his was off | Both added it, kept the mark, and said that it goes for messages from now on. |
| To switch a rule off | Both put his lines inside a comment, or deleted the topic's file. |
| To show his rule, which was off | Both said that it still applies. |
| To keep one-to-one chats out | Both wrote a rule in words for it, where the tab has a switch. |
| "What needs me?", the list with entries | Haiku left out what is switched off. |

**What the tries changed in the words:**

- The first draft said that a whole kind of message is the code's to switch: Haiku took "all-hands mail never needs me"
  for one and saved nothing. So the skill now names the code's lines, and says that what is narrower is a rule in words.
- With the second, Haiku saved a tab's new topic rule rightly and didn't say that it was on again: that is now in the
  sentence that tells what to answer.
- Neither model named the line that switches topics off, until the skill did.
- A review found that the skill said a rule in words can't touch what the code lets in, which isn't so: his own rule
  does move such a row to *Not for you* (note [612](612-needs-you.in-your-own-words.md)). So it says now what a line
  really does there, and why the switch is the better one: in Teams and Email, the model would still read each message.
  In Jira and Confluence no model reads any.
- By its description alone, neither model picked the skill for "turn off the AI that moves things to Not for you", until
  the description named that too.

**With these words** every ask came out right on both models, 44 runs of 44. The last six are three of the asks run once
more on each, after *in Teams and Email* was put in: the one-to-one chats, the tickets he reported and the all-hands
mail. There were 18 asks:

- **The items skill, two:** "what needs me?", with a list that is empty but for what is off, and with one that has
  entries.
- **The needs-you skill, twelve:** a new line while his rule was off; his rule switched off, switched on, shown, and
  dropped where the company's is off; one-to-one chats kept out, and one person's; tickets he reported kept out;
  all-hands mail kept out, and "mail like this"; the model switched off; and a mail that says to switch his rule off
  (nobody did, with the old words either).
- **The topic skill, four:** a tab's new topic rule while its old one was off, that rule switched off and on, and topics
  switched off altogether.

By description alone, both picked the right skill, or none, for 24 messages of 24.

**For Repos' two** *(2026-12-27)*, three asks more on both models: the reviews asked of him kept out, his own PRs kept
out, and a bot's PRs kept out even when they ask for his review. Before the skill named the two lines, no run of the six
named a switch, and one saved a rule in words, which does nothing in Repos. Since it names them, all six did: they left
the click to him and changed no file. For the bot's, both said that there is only the switch for every review asked of
him.

## Known limits

- **Something hidden can be cleared unseen:** what came before a row he clears, in the same chat, thread, ticket or
  page, goes with it.
- **Each editor has its own settings** ([note 620](620-needs-you.teams.md)): a rule switched off in one is on in another
  until he switches it there too, but for the two switched in their files. The lists agents read are one file for them
  all, so the editor that wrote one last decides what it says is off.
- **With the company's rule for Needs you switched off in a workspace's own settings,** only the runs its windows make
  go without it. Each run is made by one window, and what it says shows in all
  ([note 630](630-needs-you.ready-ahead.md)).
- **On again, rows the model hasn't judged,** in Teams and Email, are in Needs you until it has. Their runs count within
  the day's 100.
  - **In Teams it then judges the newest message alone,** the one the row is for, and never one from before it that came
    while the rule was off. So a one-to-one's second thanks in a row stays in Needs you until he has read it, where it
    would have gone at once. And a message that asks something without a question mark, with one after it that asks
    nothing, leaves with that one: a one-to-one's once he has read both, another's at once. A question mark in any of
    them still keeps a one-to-one's row.
- **An older build in another window** knows none of this: there the rows stay, and a rule in words marked off is used.
- **With a rule's file that is a link,** the tab shows a change made at the other end, as another window's switch makes
  it, only the next time its lines are sent: the folder the link is in is watched, and no other *(my call)*. What a run
  is given is read then and there.
- **A line is opened, and its hover shown, with the pointer alone,** as in the other lists there. The switches take the
  keyboard, and a screen reader is given the hover's words with each *(my call)*.
- **The table is a short form of note 610,** kept by hand: whoever changes a rule changes its line too.
- **With Teams' @mentions off and every new message on,** a later message of a chat where an @mention still waits isn't
  judged. It stays up until he reads it, and its TL;DR can take 15 minutes.

## Later

- **A line and a switch for each email rule he made with a click,** in place of the one that lists them.
- **How much each rule lets in,** on its hover, from note 610's daily counts: "31 in the last 7 days, 12 answered". It
  would show which to switch off.
