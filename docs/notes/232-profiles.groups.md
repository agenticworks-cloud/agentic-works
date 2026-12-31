# 232 — Groups of profiles: at an account's limit, a tab goes on with the next

Proposal, 2026-12-24 (Sean). Status: built on the branch `profile-groups`, merged locally into main in `6d0e3e95` and
included in 1.1.60, 2026-12-27. Sean approved the design on the day of the proposal; the code is `8dc663664` to
`439882979`, and what followed. The build plan is deleted: the plan, as it was built, is in `ac1be783e`
(`docs/superpowers/plans/2026-12-24-profile-groups.md`). What planning and building added came after his approval: it is
marked *(my call)* where it stands, or is in [The smaller rules](#the-smaller-rules).

Changed 2026-12-27 (Sean), on the branch `due-date`, merged locally into main in `30716938` and included in 1.1.60:
each account has a [**Due date** switch](#due-date). It takes the place of a choice each group had, between the first
in the list and the one whose week resets sooner, which was in no release.

Changed 2026-12-28 (Sean), on the branch `group-form-due`, merged locally into main in `46f5699b`
and included in 1.1.62: [New group…](#new-group) has that switch too.

Changed 2026-12-28 (Sean): a tab follows a group [by a pick in that tab only](#who-follows). Until then a new group took
every open tab on its accounts along. Built on branch `group-by-pick`, from local main at `bb272523`, merged locally
into main in `9d664a59` and included in 1.1.63.

"Today" below is Agentic Works 1.1.56 (`main` at `53e9e6ae`), from before groups, and the line numbers are that code's.
The design builds on [note 230](230-profiles.how-a-tab-connects.md): profiles, the footer's list and switching. The
Agents part's README says in short what groups do, under [Groups of
profiles](../../parts/agents/README.md#groups-of-profiles).

In short: Claude accounts with the same label make a group, in an order. A tab set to the group runs on the first
account that has room. When an account hits its 5-hour or weekly limit, the tab goes on by itself with the next one, and
every tab set to the group, in any window, leaves that account alone until the limit ends. Then they go back to it.

## Why

- *(Sean, 2026-12-24)* "i have 2 personal profiles, [the first] and [the second]. they are both on ultra with no 5h
  session limit. i'm going to downgrade [the first] on to max plan, which has 5h session limit. So, i want to start
  labelling profiles and create a group with profiles with the same labels. within a group, i define a routing rule. …
  it will route to the [first] one first, when it fails due to the 5h limit or weekly limit, it will route to [the
  second]."
- *(The same day)* "i know from experience that the 5h limit is real. most of the time, i hit the 5h limit and end up
  waiting".
- What a limit costs today, from his tabs of December 2026:
  - Every tab stops at once: one evening four did in the same minute. He put each on the other account by hand and
    typed "continue" in it.
  - A tab nobody watches stays stopped. Two stopped six minutes before their limit ended, and stood until the next
    morning.

## What Sean decided (2026-12-24)

- **A list in order, with a memory.** "it is really priority list of routing conceptually. so if [the first] has room,
  use it, if not use, the second one in the list. however, we do not really always try [the first] first. it should
  learn that it's not available and do not try each time again and again". And not for good: "we still do not want to
  make routing fail for the profile forever. so, it should learn that the first profile is not available until it
  becomes available."
- **The sooner weekly reset first,** as a second rule: "later, it can become more complex as their weekly resest do not
  align. … then, you want to consume the only with earlier due date. if adding these rule is hard to implement
  together, just note it in a doc." It isn't hard: it is another way to order the same list, so it is in this design.
  It was one choice for the whole group, until he asked for a switch on each account (2026-12-27): "can we have a toggle
  switch per profile line, due date, if turned on, it will look at adjacient lines with the toggle on, and use one with
  earliest due date. due date is when a profile have weekly due date".
- **How it behaves,** as I played it back to him ("looks good"):
  - at a limit the tab moves and goes on by itself, as if he had typed "continue";
  - it goes back with its next message, never during a turn;
  - a usage reading can end the wait early;
  - with both accounts out the tab says so, waits, and goes on by itself;
  - the model and effort stay, and a limit on one model concerns only the tabs on that model.
- **The footer's list shows the group by its name,** and each account can still be picked by itself ("and you can still
  set the profile chooser to each of them? yes"). Of three mockups he took "A", the accounts under the group. The others
  were a tag on each account, and the accounts behind an arrow.
- **A group is made in that list** ("using ui, how do you create the … group in the first place?"): `＋ New group…`, a
  name, and the accounts ticked in the order to use them. The numbers beside them are the order of the clicks ("is it
  clicking order?"). Due date was to be switched only once the group was there, until he asked (2026-12-28): "why don't
  i see the due date toggle in creating a profile group?"
- **No on/off switch.** I had drawn one: "if you turn it off, what's the behavior?", then "but, then, what's the point
  of creating the group??" So making the group is what turns it on. A tab leaves it by picking one account, and Remove
  Group ends it.
- **A tab follows a group by a pick in that tab only** (2026-12-28). He had put one tab on the group, "however, now all
  other tabs say [the group's name] in the profile pills". It wasn't the pill alone, and it matters: "som[e] tabs may be
  on [an account with an access of its own]", which the group's other accounts can lack.

## Goals, non-goals, anti-goals

Goals:

- At an account's limit work goes on at once, in every tab that follows the group, with nobody there.
- The first account is used whenever it has room, and left alone while it hasn't.
- The user sees which account a tab is on, and why it moved.

Non-goals, for now:

- Groups of Codex's profiles, API keys, gateways or Bedrock, or with the company's own profiles in them. Between the
  company's two, Sean wants no automatic switching ([note 821](821-company.two-claude-profiles.md)).
- Sharing work out: a turn and its sub-agents on two accounts at once, or an even use of both.
- Moving before a limit is hit, or going on with another model at a limit.
- Terminal `claude`, and other machines.

Anti-goals (a failure even if it works):

- An account that is out tried again with each message, or one never tried again.
- A turn stopped, or a running test ended, only to wait, or to go back to the first account.
- A message lost on the way from one account to the next.
- An answer or an approval given in the user's name by what the tab sends to go on.
- A message sent on usage credits while another account has room.
- A tab that goes to another account though nobody picked the group in it *(2026-12-28)*.
- A claude.ai login stored, copied or passed on (note 230).

## What there is today

- **At a limit a tab stops.** It shows Claude Code's words ("You've hit your 5-hour limit · resets 4pm") and the note
  `rate limit: rejected` (`parts/agents/src/claudeAgent.js:435`; `extension.js` makes it now). Messages queued behind
  the turn are refused too.
- **A move is by hand.** `setProfile` (`parts/agents/src/extension.js:2537`) ends the tab's process, after the turn when
  one runs, and the next message resumes the same conversation on the other account: sign-in profiles share their
  conversations (note 230). The prompt cache starts over, so the first answer there reads the whole conversation anew.
- **Nothing remembers that an account is out.** The footer shows the usage of the account its tab is on, read once in 5
  minutes for all the windows ([note 230](230-profiles.how-a-tab-connects.md#one-reading-for-every-window)). Nothing
  acts on it.
- **Two refusals are answered by the tab already:** an org's, of another account's conversation (`copyRefused`,
  extension.js:2355: the message goes again by itself), and a gateway's, of its key (`keyRefused`, 2453: the queued
  messages are taken back first).
- **Claude Code can wait at a limit by itself, but not in a tab.** In a terminal, since 2.1.234, it goes on when the
  limit ends, if that is within a day ([its docs](https://code.claude.com/docs/en/interactive-mode)). The docs say
  nothing of sessions another program runs, as a tab's are. Tried in one: refused at a limit with 11 seconds to go, it
  sent nothing in the 50 seconds after the limit's end, with its setting on or left alone.

### What Claude Code says and does at a limit

Tried on 2026-12-24 with the Claude Code the tabs run (2.1.357), against a stand-in for Anthropic's server, with
made-up logins in a throwaway home. Real refusals of December, in transcripts, hold the same record.

- **A limit's refusal is three messages:** a `rate_limit_event` with status `rejected`; the assistant message with the
  words, with `error: 'rate_limit'`; and a `result` with `is_error`.
- **The event and the message both hold the record:** the limit's name (`rateLimitType`) and its end (`resetsAt`, in
  seconds). In one process only the first refusal has the event. Later ones have the message alone, its record under
  `api_error_params.rate_limit_info`, which the SDK's types don't list.
- **The names:** `five_hour` and `seven_day` are the whole account's. `seven_day_opus`, `seven_day_sonnet` and
  `seven_day_overage_included` (Fable's) are one model's, which the message names. `overage` is usage credits, or a
  company seat's spend limit. A name Claude Code doesn't know is passed on as it is.
- **The event alone is no refusal.** With usage credits on, the answer comes, and the event says `rejected` with
  `isUsingOverage`.
- **Two other refusals look alike,** the event's `rejected` too, but have no limit's name and no end: too many requests
  for a moment, and a model the plan doesn't have. That one is told by `credits_required`, as the event's `errorCode`
  and the message's `api_error_code`. (I made its answer up from what the program's code reads, and haven't seen a real
  one.) With that code a refusal can name `seven_day_overage_included` as well, when the plan's own share of Fable is
  used up: that is Fable's limit, not a missing model. (From the program's text too.) A model Anthropic doesn't know
  (`model_not_found`) gives no event.
- **Messages queued behind the refused turn** are taken up within milliseconds, together, and refused too. Asked back at
  once, one of three came back in one trial, and none in another.
- **A process told to end isn't gone at once.** It waited for its request to be answered (0.6 seconds here), took up
  what was queued meanwhile, and wrote it to the conversation's file. A second account's process started at once had
  read the conversation without those messages; started when the first was gone, it had them all.
- **The conversation's file names each message it holds,** by the id the tab gave it, in one of three places: a `user`
  line's `uuid`; its `mergedSendUuids`, where several were taken up as one; or, for one taken up between two steps of a
  turn, the `source_uuid` of an `attachment` line of type `queued_command`. The file's `queue-operation` lines prove
  nothing: a message taken off the queue and then dropped has them too.
- **An id works once.** Claude Code passes over a message whose id it was given before, without a word, even one it had
  given back.
- **`/compact` refused by a limit** gives the event, and an error that isn't `rate_limit`.
- **Another account resumes the conversation** under the same id, the refused message in it, even when that was the
  first one. The refusal's words don't reach the model.
- **What "Always" on a card allowed** is the process's alone for edits and for folders outside the project, so the next
  process asks again. For commands and web sites it is in the project's settings.

Tried on 2026-12-26 with 2.1.358 and the tabs' own code: what came up again of the above was the same, and

- **An agent in the background speaks in whole messages,** marked as its own, never piece by piece. Claude Code says all
  the while that it works, and that it is idle only once the agent has ended.
- **A turn that Claude Code begins by itself,** as a command or an agent in the background ends, always ended with a
  result and word of idle, also at a limit. After a refusal it can end without asking the model: its result is then a
  success with no words and no turns (`num_turns: 0`, its `origin` a `task-notification`). A process that resumes a
  conversation whose background work was ended begins with one too, ahead of the message it was given. What the
  notification says reaches the model with the next message.
- **A process with a command in the background** takes 2 seconds longer to go, and so does a move
  ([Trying it](#trying-it)).
- **A plan's file** is asked about with a card before Claude Code writes it, after a move as without one.

## The design

### A label makes a group

- A Claude sign-in profile that isn't the company's can have a **label**, a word or two; one at most *(my call)*. Two or
  more with the same label are a **group**, named by it. Labels are compared ignoring case.
- An account's place in its group is its place in the list of profiles, whose order is the user's (note 230).
- When several accounts have room, the first in the list is used. Each account has a switch, [**Due date**](#due-date),
  which lets neighbours in the list go by whose week resets first instead. It is off until it is switched on, in the
  list or as the group is made.
- A tab **follows** the group, or is **set to one account**. Either way it is on one account at a time, and holds that
  profile's id as today. When an account leaves its group, the tabs on it stay on it.
- <a id="who-follows"></a>**A tab follows a group by a pick in that tab, and by nothing else** (Sean, 2026-12-28), as
  the group's other accounts may lack an access that its work needs. These are such picks:
  - the group's row in the tab's footer;
  - [New group…](#new-group), made in a tab that is on one of the accounts;
  - an account with the group's label, added from the tab's footer;
  - a new tab that [starts on the group](#new-tabs-and-work-beside-a-tab), and a fork of one that follows.
- **Every other tab stays on its account** when that comes into a group, or goes from one into another: it is set to it,
  as if the account's own row had been picked. That holds in every window, also for what changed while one was closed;
  for a label typed in Change a Profile; and for the account that a tab on Codex left, and goes back to. A tab that
  waited in the group its account was in waits no more, as with Remove Group.
- **The same group** is one with the same name, whichever accounts join or leave it, or one with another name and the
  same accounts. The tabs that follow it go on following *(my call)*.

### The footer's list

```
 ✓ [icon]  personal                      in order
     [icon]  first@example.com             in use
             resets Fri 8 AM      Due date [on ]
     [icon]  second@example.com              next
             resets Mon 9 PM      Due date [on ]
   [icon]  Acme                        AI gateway
   [icon]  codex                  ChatGPT sign-in   ›
   ＋ Add a profile…                           [plug]
   ＋ New group…
 ─────────────────────────────────────────────────────
 [icon] personal · first@…     usage   index      2.1h 66%   6.8d 91%

 first@ has hit its limit:                        The tab set to one account (the switches left out):
 ✓ [icon]  personal                 in order        [icon]  personal                 in order
     [icon]  first@example.com   out until 4:00 PM      [icon]  first@example.com   out until 4:00 PM
     [icon]  second@example.com       in use        ✓   [icon]  second@example.com  this tab stays here
```

- **The tick** is what the tab is set to. The group's row makes the tab follow the group. An account's row sets the tab
  to that account: it stays there whatever the group does, also when the account runs out (it then stops as today),
  until the group's row is picked.
- **An account's row says** `in use`, in green, when the tab is on it; `next` when the tab would go there next; `out
  until 4:00 PM`, in yellow, with the day when it isn't today, and with the model when only that is out (`Fable out
  until …`); and, in yellow too, `doesn't have Fable` when that is the tab's model and its plan lacks it, and `signed
  out`, or `refused`, when it can't run. For a tab outside the group, and in the "+" list, it says only what keeps the
  account from being used. The row pointed at says it in the colour of its name, as green, yellow or red is hard to read
  on the blue that some themes give it; an error under a name has a ⚠ too.
- **Under each account** is a second line: when its week resets, once a usage reading has said so, and its **Due date**
  switch. The switch sets the account, for every tab, and leaves the tab where it is and the list open. The "+" list
  has no such line.
- **The group's row** says `in order`. Its icon is that of its account that is first in the list.
- **The pill** reads the group's name and, in grey, the account the tab is on, cut short. Set to one account, it reads
  that account's name, as today. The icon and the usage on the right are those of the account the tab is on.
- **Order.** An account's row is dragged, or moved with Alt+↑/↓, within its group; that puts the group's accounts
  together in the list, where the topmost stood. The group's row moves the whole group, which sits where its first
  account is, and any other row moves over a whole group. The rows stand in the list's order, also where Due date
  has a later one used first *(my call)*.
- **The ✎** on the group's row renames the group, which changes the label of all its accounts. A name another group has
  is refused, in words under the box. On an account's row it renames the profile, as today.
- **In a Codex tab** the group's row opens the models of the account it would use. An account's row opens its own
  models, and sets the tab to that account.

### New group…

`＋ New group…` is the last row of the footer's list, once there are two Claude sign-ins that can have a label. The "+"
list of new tabs doesn't have it, as it has no `＋ Add a profile…`.

```
 ‹ New group
   Name       [ personal                    ]
   Accounts: tick them in the order to use them
   [   ]  [icon]  work
                  resets Wed 1 PM      Due date [off]
   [ 2 ]  [icon]  second@example.com
                  resets Mon 9 PM      Due date [on ]
   [ 1 ]  [icon]  first@example.com
                  resets Fri 8 AM      Due date [on ]
                                           [ Create ]
```

- The box beside an account shows its place, by the order of the clicks. Unticked, it leaves, and those after it move
  up.
- **Under each account** is the line it has in a group in the list: when its week resets, and its **Due date** switch.
  It is there before the account is ticked too, so no row moves under the mouse. The switch starts as the account has it
  now: off, unless it is on in the group the account is in. It ticks nothing, and nothing is changed until **Create**:
  the new group then has what the form shows for the accounts ticked *(my calls)*.
- **Create** waits for a name and two accounts. It gives them the label, and puts them together in the list, in that
  order, where the topmost of them stood. An account that has another label shows it in grey, and leaves that group
  *(my call)*. A name another group has is refused, as for the ✎.
- **The tab it is made in** follows the group from then on, if it is on one of the accounts. Every other tab [stays on
  its account](#who-follows), and so does this one when it is on another, or on Codex: the group's row is there to be
  picked *(my call)*. A running turn isn't touched.

### The label, and the Connections page

- **Change a Profile** and **Add a Profile** have a **Label** box for a Claude sign-in (on Change, under Name and Icon;
  on Add, in the Claude sign-in's section, under Account email): "Accounts with the same label make a group. Leave it
  empty for none." This is how an account joins or leaves a group later. One that joins keeps its place in the list,
  and [the tabs on it](#who-follows) stay on it.
  A Save on Change leaves the label alone unless the box was changed, as it may have been changed elsewhere meanwhile.
  A label that can't be kept undoes nothing else, and is said after the verdict.
- **The Connections page** shows a group as a box, where its first account's row would be, around its accounts' rows:

```
 [icon] personal                                                    [Rename] [Remove Group]
   The first that has room is used; of neighbours with Due date on, the one whose week resets first.
   ✓ first@example.com     out until 4:00 PM
     week resets Fri 8 AM     Due date [on ]
   ✓ second@example.com    in use by 5 tabs
     week resets Mon 9 PM     Due date [on ]
```

  A row says what keeps its account from being
  used, else how many of this window's tabs are on it, following the group or set to it. A connected row says that in
  place of its "Signed in as …" line, which stays under Now beside the page; any other row says it before its line.
  A sign-in that no tab in the window is on says what the last reading said, whichever window asked for it. A choice
  made here, or a new name, shows as soon as it is kept, also while a Check all is out.
- **Remove Group** takes the label off its accounts. They stay, on their own again, and each tab stays on the account it
  is on; one that waits stops waiting, as with Cancel. It asks nothing first, as nothing is lost *(my call)*.

### Which account a message goes to

- **When it is chosen:** as an idle tab that follows a group sends a message, at a limit, and as a wait ends. A message
  sent during a turn stays with that turn, as today.
- **The rule:** the first account, in the group's order, that **has room**: it can run, and isn't out for the tab's
  model.
- <a id="due-date"></a>**Due date** changes that order among neighbours. Accounts next to each other in the list that
  have it on are used by their next weekly reset, the first one first, so that what is left of a week is used before
  it is gone. An account with it off keeps its place, and parts those above it from those below. One that is on alone,
  with no neighbour on, changes nothing.

```
   first@     resets Fri 8 AM     Due date [on ]   ┐ whichever resets first is used first,
   second@    resets Mon 9 PM     Due date [on ]   ┘ then the other
   third@     resets Wed 1 PM     Due date [off]     only when both are out
```

  The reset is the one the account's last usage reading gives. One already past is moved on by whole weeks. An account
  whose reset isn't known comes last of its neighbours. Ties keep the list's order.
- **An account that can't run** (signed out, or whatever else a message waits for today) is passed over. If none can,
  the message waits as today, with the first one's Sign In.
- **A move keeps the model and effort,** unlike a pick by hand, which takes those last used on that profile. `default`
  stays `default`, which is each account's own. A model or effort chosen in a tab that follows a group is remembered for
  all its accounts, so a new tab has it on any of them *(my calls)*. One chosen on some of them only, before they were
  a group say, counts for them all too: a tab that follows takes what it had itself on the first of them, in the
  group's order, else what was last chosen in any tab on the first of them that has a choice *(my call)*. The default at
  its default effort, which a tab had on an account nothing was chosen on, counts as no choice there.
- **What the user allowed for the rest of the session** (**Always** on a card) goes along too. The next process would
  ask again, and nobody may be there to answer *(my call)*. It is given to that process once it runs, not as it is
  started: a folder is then opened for its files only, without the skills, commands and plugins it holds, and no rule is
  on the command line, where others on the computer can read it. A copy of the conversation made for an org's refusal
  has it too.
- **The next process goes on in the mode the last one went to by itself:** into Plan, out of it when a plan was
  approved, or to Edits by an Always on an edit. Started in the footer's mode it could ask again for a plan already
  approved, or leave a Plan in which nothing was. One moved in the middle of a plan starts in Plan, and once that plan
  is approved it is put in the mode the plan was entered from. A mode picked in the footer comes before all this, and
  the footer goes on showing that one. What a process starts in by itself, as where an account has no Auto, doesn't
  count. Nor does where a process went that couldn't be put in Bypass when that was picked: the next one starts in it
  ([note 211](211-agents.architecture.md#bypass-in-a-chat-that-runs), 2026-12-30).
- **Everything else is as in a move by hand:** the conversation goes on, the prompt cache starts over, fast mode goes
  off, and an org that refuses another account's conversation gets a copy. In a tab that goes on by itself, the copy
  gets the queued messages too, and none goes back in the box, but for the message of a turn the user had stopped.
- **The tab says so in one line** each time it moves, or waits:

| When | The line |
| --- | --- |
| Its account hits a limit | first@example.com hit its 5-hour limit and is out until 4:00 PM. This tab carries on with second@example.com. |
| Its next message finds its account out | first@example.com is out until 4:00 PM. This tab carries on with second@example.com. |
| An account it had to leave has room again | first@example.com has room again, so this tab is back on it. |
| Another account comes before its own, as once the group is picked | first@example.com has room and comes before second@example.com in the group, so this tab is on it now. |
| Another account's week resets sooner now | second@example.com's week resets sooner, so this tab is on it now. |
| Its account can't run | first@example.com is signed out. This tab carries on with second@example.com. **[Sign In]** |
| Its account's plan doesn't have its model | first@example.com doesn't have Fable. This tab carries on with second@example.com. |
| No account has room | Both accounts are out. first@example.com is back at 4:00 PM, and this tab carries on by itself then. **[Cancel]** |
| The time came with the window closed | first@example.com has room again. **[Continue]** |

  - The limit is named as it is: "its weekly limit", "its Fable limit". A day is named when it isn't today: "until
    Friday 8:00 AM".
  - With three accounts, "All 3 accounts are out." Out for different reasons, each is named: "first@example.com is out
    until 4:00 PM, and second@example.com is signed out. This tab carries on by itself at 4:00 PM. **[Sign In]
    [Cancel]**" With no time to wait for, that ends "This tab carries on by itself once one of them can be used." There
    is one Sign In at most, for the first that is signed out *(my calls)*.
  - An account refused for a reason of its own is named with Claude Code's words for it, their first sentence:
    "first@example.com was refused: Your account is on hold. This tab carries on with second@example.com." The marks
    hold no words, so the other tabs say what the refusal's code tells: "is signed out", "was refused by its
    organization", "is on hold", "has to be verified" or "has a billing problem".
  - When only the tab's model is out, it says that another would go on now: "Both accounts are out of Fable.
    first@example.com is back on Friday 8:00 AM, and this tab carries on by itself then, or now on another model.
    **[Cancel]**"
  - When all are signed out while a tab goes on by itself, it waits for that: "Both accounts are signed out. This tab
    carries on by itself once one is signed in. **[Sign In] [Cancel]**"
  - A wait ends with a line too: "first@example.com has room again, and this tab carries on." When that is another
    account than the one the tab is on, it ends "… carries on with it." One that is used up by a reading only, or tried
    for want of another, has no room that anyone knows of: "This tab carries on with first@example.com."

A move resumes the conversation by the id the tab holds, so **a tab is on the conversation its process is on**, also
after `/clear` (and a plan approved with its context cleared), which starts another one in the same process. Its items'
chats and the name the user gave it go to the new one with it. A reload, or a move, then shows what was said since; the
earlier part is in the sessions list. This is so in every Claude tab, in a group or not.

### When an account is out

- **A limit's refusal marks the account out,** in any tab on it: all of it or for one model, as the refusal says; a name
  not known counts for all of it, and one without a name marks nothing. The mark is the machine's: every window sees it
  at once, so no tab tries the account again.
- **It lasts** to the end the refusal gives and a minute more, and never less than five minutes. With no end given, or
  one more than 8 days off, it lasts an hour. So no account is ever out for good, or tried more than once in five
  minutes *(my calls)*.
- **A reading marks it too:** a limit read at 100% (used up in a terminal, say, or on another machine), or an answer
  that says usage credits paid for it. The mark lasts to that limit's reset, and never takes the place of a refusal's.
  A turn that runs isn't stopped for it. Such an account has refused nothing, so when no other has room, it is used
  before the tab waits: that is when a message goes out on usage credits, for an account that has them on *(my call)*.
  A tab whose own account is marked so stays on it then: a move to another such account would only cost the prompt
  cache *(my call)*.
- **The mark goes sooner** when:
  - a reading asked after it shows that limit at 95% or less, or doesn't list it any more. This happens: an account
    refused one evening "until Friday" read 0% used the next morning;
  - that account answers a message sent after the mark was made, on a model the mark covers, and the process's last
    word on its limits isn't that usage credits pay (in a tab set to it, say);
  - the account is signed in again.
- **A reading ends a refusal's mark once.** An account refused again before that limit's end stays out until then,
  whatever its readings say. A limit whose name isn't known is in no reading, so its mark lasts to its end too.
  Otherwise a tab could try, and be refused, every few minutes all night *(my calls)*. A mark that a reading or usage
  credits made rests on nothing else, so a reading ends it at any time.
- **Usage credits used up** (`overage`), on an account that has a plan's limits too: the mark lasts to the reset of the
  plan's limit that is used up, as the account has room again then, and not to the credits' own. That is the last to
  reset of the limits at 100% in the last reading that cover the tab's model; with none there, it lasts an hour.
- **Readings** are asked for all the accounts of a group that a tab in the window follows, not only the tab's own. The
  rules are note 230's: each account once in 5 minutes, for all the windows together. An account no tab has used for
  some hours can't be read until a message goes out on it (its login has to be renewed), so its mark lasts to its end.
- **A model the account doesn't have** (`credits_required`, or the SDK's `model_not_found`): the tab goes on with the
  next, as at a limit, and the account is passed over for that model for a day *(my call)*. When no account has it, the
  tab shows Claude Code's words, as today, and doesn't wait.
- **An account refused for a reason of its own** (the SDK's `authentication_failed`, `oauth_org_not_allowed`,
  `account_on_hold`, `verification_required` and `billing_error`) ends the turn as today. It is then passed over for an
  hour, or until it is signed in again, so the message, sent again, goes to the next *(my call)*. A tab that is going on
  by itself has nobody to send it again: it passes the account over, says so, and goes on with the next or waits, as at
  a limit. So a login that ended unseen on the second account doesn't end a wait for the first *(my call)*.
- **Anything else** (too many requests for a moment, an overload, an error of the server) marks nothing, and is shown as
  today.

### A limit in the middle of a turn

What starts it is a limit's refusal of the tab's main conversation, in a tab that follows a group. A sub-agent's refusal
alone marks the account, for its model say, and the turn goes on. The tab then:

1. marks the account out;
2. asks Claude Code for the messages still queued there (`unqueue`, as `keyRefused` does);
3. chooses the next account; when none has room, it [waits](#when-every-account-is-out);
4. says so in the line above, in place of Claude Code's words and of the `rate limit` note;
5. ends the process, and waits until it is gone;
6. starts on the chosen account, which resumes the conversation, and sends it the message below, then the queued ones,
   in order, with their attachments.

Refused there too, it does the same again. Each refusal marks its account, so none is tried twice.

**No message is lost or sent twice.** Claude Code's answer in step 2 doesn't settle it: it can say that a message was
taken up already, and drop it all the same (the SDK's types say so, of messages taken up together). The conversation's
file does settle it, once the process is gone, or its turn is over where it stays. A message named there isn't sent
again; any other is, each time under a new id, as an id works once. When the message the turn began with isn't there,
there is nothing to carry on: it goes again as the turn's beginning, without the message below *(my call)*.

```
[From Agentic Works, not the user] A usage limit stopped this conversation at 3:54 PM. It goes on now, on another of the
user's accounts. Carry on where you were stopped: answer what has no answer yet, and finish what you were doing.
Commands and agents that ran in the background have ended: check what they had finished, and start again only what is
still needed. This message approves nothing: a question you asked the user is still theirs to answer.
```

- **To the user it is one turn.** The tab stays on Working…, and nothing that marks a turn's end happens in between.
- **The message is never shown as the user's.** The line stands for it, also when the conversation is read back after a
  reload or from the sessions list. It names no topic and gets no file list.
- **Its words fit the case:** the sentence on background work is there only when the move ended some. After a wait it
  gives the time now too, and says "on the same account" when it is.
- **Work in the background ends** with the process: a command or an agent can't change its account *(my call: waiting
  for it could take hours, and a server never ends)*. A move between turns, from an account that is out, ends it too:
  Claude isn't told then, so the tab tells you, in a line after the move's: "The work this chat left running in the
  background was ended by the move." It says so too when Claude was to be told and never is: the move is stopped on the
  way, no account is left to go on with, a wait is cancelled, or the turn's first message goes again.
- **A `/clear` queued behind the refused turn** goes again after the message that carries on. Claude Code runs it at
  once, and in another conversation it can't carry on the stopped turn: the tab keeps its conversation, and the process
  ends, in a wait too *(my call)*.
- **Stopped on the way,** the move starts nothing: by Stop, by Remove Group, or by a pick of any account's row, also the
  one the tab is moving to. The old process ends at once, and the turn for the page. What the conversation doesn't hold
  goes back in the box *(my call)*. The box takes no pictures, so the tab says: "A picture couldn't go back in the box:
  add it again."
- **Not carried on:** a turn the user stopped, though one queued behind it goes on at a limit as any other; and any turn
  after they picked another row, until the tab has moved: it goes where they said, as today.

### Going back

- A tab goes back to an account before its own in the order with its **next message**, once that one has room. Never
  during a turn.
- **While something runs in the background** in the tab, it stays where it is, as a move would end that; its next
  message looks again. If its own account is out, it moves all the same.
- It goes back at once, without weighing the cost: the first answer after a move reads the whole conversation anew
  (210,000 to 370,000 tokens in December's moves), which I put at 1 to 2% of a 5-hour window, from API prices.

### When every account is out

- **The tab waits.** Its line says which account is back first, and when. It shows as waiting, not as working: in the
  Sessions list it "waits until 4:00 PM", "waits for a sign-in" or "waits for an account", and its message box says
  "Queue another message…". Where it offers Continue (below), it "waits for you" *(my calls)*.
- **Nothing is ended for a wait.** The process stays, so a test run or a server in its background goes on *(my call)*.
  When a command there ends, Claude Code starts a turn of its own, as today. It is refused, and the tab waits on.
- **It carries on by itself** as soon as an account has room for its model, whatever made it so: the time, a reading, an
  account signed in or given the label, another model picked in the footer. If that is the account its process is on,
  the messages of step 6 go to that process; if it is another, the tab moves by steps 5 and 6.
- **However long that takes,** days too *(my call)*. Claude Code's own waiting, in a terminal, is only for a limit that
  ends within a day.
- **A message sent meanwhile** is queued in the tab, with its ×, and goes out then, after the message that carries on.
  In an idle tab, a message that finds every account out starts the same wait, and is all that goes out.
- **Cancel** ends the wait, and so does picking another row. What was queued goes back in the box: nothing goes to
  another profile without the user's Enter. The line says "Cancelled." where its buttons were. From then on the tab
  neither goes on nor waits by itself until the user sends something: a turn that Claude Code begins by itself, and that
  is refused, shows Claude Code's words *(my call)*. One that is answered is shown, as today.
- **The wait is kept with the tab,** so a reload doesn't lose it. When its time came while the window was closed, the
  tab doesn't start by itself as the window opens; it offers **Continue** *(my call)*. A message sent then goes out in
  its place, after those queued: the user has said what comes next.
  - Which messages Claude Code had taken up before the window went is asked of the conversation's file as the window
    opens: those aren't sent again. Work left running in the background ended with the window, and Claude is told.
  - Whether there is room is looked at anew each time the window opens: a tab that offered Continue, and whose accounts
    are all out by then, waits and carries on by itself, as any wait does with its window open. An account that can only
    go on with usage credits isn't said to have room: "This tab can carry on with first@example.com. **[Continue]**"
  - When the queued messages can't be read back, the tab says so: "The messages queued in this tab couldn't be read
    back." A turn that was stopped waits on without them, and is carried on; a wait that a message in an idle tab began
    is over, as nothing is left to send.
  - A wait that ended, by itself, by Cancel, by a pick or as the tab was closed, doesn't come back, also when the window
    went before VS Code had written that to the disk. What no conversation has of its messages by then is put back in
    the box.

### New tabs, and work beside a tab

- **A new tab,** Ask's and a session reopened from the list too, follows the group when the profile last used is one of
  its accounts. Setting a tab to one account is for that tab only *(my call; Sean kept it on 2026-12-28)*.
- **The first tab** a window opens by itself, and Get started's "ready", go by the account a new tab would start on, not
  by the one used last, which may be signed out *(my call)*.
- **The "+" list** shows a group as the footer's list does, with nothing ticked: the group's row opens a tab that
  follows it, on the model and effort last used there, an account's row one set to that account.
- **A fork** is set as the tab it came from.
- **A tab's topic** is asked on the account the tab is on. A TL;DR made ahead runs on the account a message would go
  to. Refused, it is skipped, as today, and so it is when that account's limit is used up: nobody asked for it, so it
  goes out on no usage credits *(my call)*.

### What is kept, and where

- **The labels and the Due date switches** are in a file of their own, `~/.config/agentic-works/profile-labels.json`,
  beside the list, as the icons are: a new field in `profiles.json` would lock older installs out of it
  (`profileStore.js`). A file that can't be read is never written over, and until it can be, no group shows and every
  tab stays where it is, but for one already on its way to another account, which goes on there.
- **The marks** are in `~/.config/agentic-works/limits/`, a file for each sign-in and limit, so two windows that write
  at once lose nothing. Every window watches them; one that can't be written is kept by the window that made it. They
  hold no address, no login and no words of a conversation.
- **With a window's tabs:** the groups, as they were when the tabs were last looked at by them. So a window sees as it
  opens what changed while it was closed, and which tabs [stay on their account](#who-follows). An older install passes
  over them. The tabs it saved (1.1.62 or older) come without: each stays as it showed there, so those on a group's
  account, not set to it, follow the group.
- **With the tab:** whether it is set to one account (forgotten once that account is in no group), and its wait. What
  is queued in a wait, pictures and files too, is in a file of the extension's own storage, gone with the wait: once
  each message is with Claude Code or in the box, or the tab is closed, it goes a minute after VS Code says that it has
  the tabs without that wait. VS Code says so a moment before they are on the disk, and killed in between it gives the
  older ones back: till then the file says that the wait is over. That storage is shared by the machine's windows, and a
  window can't tell another's tab from one that is gone. So it removes only files of no tab of its own that were last
  written more than 90 days ago. Since [note 225](225-tab.other-windows.md) the file also has what came back to the
  tab's own box with no page there to take it, words and files, till a page has it; a tab that never waited gets a file
  for that alone. A version from before that note doesn't read it.
- **Removing a profile** removes its label too.

## Flows

"The group" is what the window knows of its accounts: the marks, which every window shares, the readings and the
sign-ins.

A limit in the middle of a turn:

```
 Tab (extension host)          Claude Code on first@        The group                  Claude Code on second@
   |                                  |                             |                            |
   |-- message ---------------------->|                             |                            |
   |<-- text, tool calls -------------|                             |                            |
   |                                  |--> Anthropic: refused, 5-hour limit, until 4:00 PM       |
   |<-- the refusal, with its record -|                             |                            |
   |-- first@ is out until 4:01 PM -------------------------------->|--> the tabs of every window|
   |-- the messages still queued? --->|                             |                            |
   |<-- those it gives back ----------|                             |                            |
   |-- which account has room for this tab's model? --------------->|                            |
   |<-- second@ ----------------------------------------------------|                            |
   |  [none has: the next drawing]    |                             |                            |
   |  line: "first@ hit its 5-hour limit and is out until 4:00 PM. This tab carries on with second@."
   |-- end the process -------------->|                             |                            |
   |<-- it is gone -------------------X                             |                            |
   |  [a queued message the conversation's file doesn't name is still to be sent]                |
   |-- resume the same conversation ------------------------------------------------------------>|
   |-- the message that carries on, then the queued ones, in order ----------------------------->|
   |<-- text, tool calls ------------------------------------------------------------------------|
   |  [refused there too, by a limit or for a reason of its own: the same again, with the next]  |
```

Every account out, then one is back:

```
 Tab (extension host)          Claude Code on second@       The group                  Claude Code on first@
   |                                  |                             |                            |
   |  [first@ is out until 4:00 PM]   |--> Anthropic: refused, weekly limit, until Monday        |
   |<-- the refusal, with its record -|                             |                            |
   |-- second@ is out until Monday -------------------------------->|--> the tabs of every window|
   |-- the messages still queued? --->|                             |                            |
   |<-- those it gives back ----------|                             |                            |
   |-- which account has room for this tab's model? --------------->|                            |
   |<-- none; first@ is back first ---------------------------------|                            |
   |  line: "Both accounts are out. first@ is back at 4:00 PM, and this tab carries on by itself then. [Cancel]"
   |  a message sent now is queued in the tab                       |                            |
   |                                  |  what runs in the background goes on                     |
   |<-- a turn of its own, refused ---|  as a command there ends: the tab waits on               |
   |                                  |                             |                            |
   |                                  |                             |  4:01 PM: first@'s mark ends
   |                                  |                             |  [sooner: a reading at 95% or less]
   |<-- first@ has room --------------------------------------------|                            |
   |-- end the process -------------->|                             |                            |
   |<-- it is gone -------------------X                             |                            |
   |-- resume the same conversation ------------------------------------------------------------>|
   |-- the message that carries on, then the queued ones, in order ----------------------------->|
   |<-- text, tool calls ------------------------------------------------------------------------|
   |                                  |                             |                            |
   |  [second@ has room first: the same messages go to the process that is there]                |
   |  [Cancel, or another row picked: the wait ends, what was queued goes back in the box]       |
   |  [the window was closed at 4:01 PM: as it opens, line: "first@ has room again. [Continue]"] |
```

Going back:

```
 Tab (extension host)          Claude Code on second@       The group                  Claude Code on first@
   |                                  |                             |                            |
   |  a turn runs on second@          |                             |  first@'s mark ends        |
   |<-- the turn goes on, and ends ---|                             |                            |
   |                                  |                             |                            |
   |  the user sends a message        |                             |                            |
   |-- which account has room for this tab's model? --------------->|                            |
   |<-- first@ -----------------------------------------------------|                            |
   |  [something runs in the background, and second@ has room: the message goes to second@]      |
   |  [otherwise]                     |                             |                            |
   |  line: "first@ has room again, so this tab is back on it."     |                            |
   |-- end the process -------------->|                             |                            |
   |<-- it is gone -------------------X                             |                            |
   |-- resume the same conversation, with the message ------------------------------------------>|
   |<-- text, tool calls ------------------------------------------------------------------------|
```

## Constraints

- **Anthropic's terms.** Each account's own Claude Code signs in, in its own folder, and sends its own requests, as note
  230 has it. That rules out a proxy such as LiteLLM, which Sean named as one to borrow from: it has this very list,
  with a rest for a member that failed, but it would have to hold claude.ai logins, which the terms forbid a third
  party. The idea is borrowed, not the program.
- **A risk the user takes.** I found nothing in the terms, read 2026-12-24, on how many accounts one person may have, or
  on going from one to another at a limit. The usage policy forbids to "Intentionally bypass or interfere with
  capabilities, restrictions, or guardrails established within our products", and doesn't say whether a plan's limits
  are among those. An account can be suspended without notice.
- **The refusal's record isn't in the SDK's types,** so an update of Claude Code can change it. When neither the message
  nor the last event names a limit, nothing is marked, and the tab does as today.
- **Claude Code's own waiting is turned off** (`autoContinueAtUsageLimit`) in the process of a tab that follows a group.
  Should an update bring it to the tabs, it and Agentic Works would both carry on.
- **Older installs** on the machine don't read the labels or the marks. Their tabs do as today.
- **Tests** never touch the real `~/.claude`, `~/.claude.json`, `~/.codex` or `~/.config/agentic-works`.
- **This repo is public:** examples use Acme and `example.com`, and no company or person is named.

## My calls, for Sean to check

Those you would notice; the rest are marked in place.

- Only Claude sign-ins you added can have a label for now, one each.
- New tabs follow a group after one of its accounts was used. Picking one account holds for that tab only. (That the
  tabs open when a group is made follow it was my call too: Sean [decided otherwise](#who-follows) on 2026-12-28.)
- When a tab moves at a limit, what runs in its background ends, and Claude is told. To go back, the tab waits for it;
  and while every account is out, it goes on.
- Claude gets a message from Agentic Works, not from you, to carry on. You see the line, and it approves nothing.
- A tab waits however long it takes, days too, and then carries on by itself. One whose wait ended while its window was
  closed offers Continue instead.
- An account whose login turns out to have ended, while a tab goes on by itself, is passed over as one at its limit is.
- What you allowed for the session with Always goes along to the next account.
- An account with usage credits on is used past its limit only when no other has room.
- Due date is off for an account that joins a group, and goes off for one that leaves its group or goes to another. Only
  New group… keeps it: each switch there starts as the account has it now, and the new group has what the form shows. A
  group's new name leaves it alone.
- The rows don't move as a week resets: the list is yours, and can be dragged, also with Due date on.
- Remove Group doesn't ask first.
- New since you approved it: Stop, or another row, while a tab is on its way to the next account starts nothing, and
  puts what was queued back in the box.
- New too: a tab refused by an account at a limit leaves it alone for 5 minutes, even if a reading says it has room.
- New too: after Cancel, the tab neither moves to another account nor waits again until you send something. A turn that
  Claude Code begins by itself, as a command in the background ends, still runs if its account has room.
- New too: `~/.claude/projects`, empty, is made as a profile's process starts, where `~/.claude` has none (note 230).
  Without it a first conversation couldn't go on with another account.

## The smaller rules

All my calls, made while planning and building it, after Sean had approved the design.

Names and times:

- **A label** is at most 40 characters, with single spaces. A group's name is refused also when an account outside the
  group has it as its label: "Another group is named personal." New group… says too "Give the group a name." and "Tick
  two accounts or more."
- **The limits** are called "5-hour limit", "weekly limit", "Fable limit" (or Opus, or Sonnet) and "usage-credit limit".
  Any other is a "usage limit".
- **A time** is "4:00 PM" today, "Friday 8:00 AM" within 6 days, and "Dec 31, 8:00 AM" after that. It is the limit's
  end, not the mark's a minute later, where the mark goes by that end; else, as when none was given, the mark's own.
  A weekly reset beside a Due date switch is shorter, for a narrow list: "4 PM", "Fri 8 AM" or "Dec 31, 8 AM", with the
  minutes when there are any.
- **The pill** shows an account's name up to its `@`, and all of it when that would read like another account of the
  group, or it is no address. The usage panel stays that of the tab's account.
- **An account's row** says `out …` rather than `in use`, and `this tab stays here` rather than `next`. A limit on
  another model than the tab's is said only on a row that would say nothing else.

Which account:

- **A tab remembers for itself** who refused it, whatever the marks say. After a limit's refusal it leaves that account
  alone for 5 minutes, also when a reading has ended the mark, or none could be written. While it goes on by itself
  (from a refusal, or a wait's end, to the end of that turn), it doesn't come back to an account refused for a reason of
  its own, until that one is signed in again, or answers another tab. A sign-in in another window counts once the tab
  waits; one in this window counts at once.
- **With no account out by a limit** there is nothing to wait for: the message goes to the tab's own account, or, when
  that can't run, to the first that can, and is refused as today.
- **An account whose folder can't be set up** is passed over. A tab whose model isn't known counts as on the one that is
  out.
- **Picking the group's row** leaves the tab where it is until its next message. In a tab on a profile outside the
  group, it is a pick by hand, of the account a message would go to. A tab in which a profile with a group's label is
  added follows the group.
- **New group… made in a tab that waits** ends the wait, as another row picked there does: what was queued goes back in
  the box, also when the new group has an account with room.
- **"Is back on it", or "is on it now":** a tab remembers for itself which accounts it had to leave. After a reload it
  doesn't, and says the second of an account that comes first, which is as true.
- **A new tab** that follows a group opens on the account a message would go to, and changes account without a line as
  long as it has no conversation.

Handing over:

- **The queued messages** go back in the box also when the new process ends before it took them up, and when an org
  refuses the copy as well. One sent again keeps its one bubble.
- **A process that doesn't end** is killed by the Agent SDK some 7 seconds after it was told to. One that is there 6
  seconds after its output closed holds nothing up any longer. Nor does one whose output is still open 15 seconds after
  it was told to end, as a program it started can keep it open, also once the process itself has gone. The output says
  either, once for a process.
- **The turn's one result** has the time and cost of both parts; in a chat's first turn only the conversation's cost, as
  after any first turn. After a wait, the working time starts anew. A turn that isn't shown, such as Claude Code's own
  in a wait, has its cost in the next result that is: it can be that of an agent that worked for hours in the
  background. A cost counts only for its own conversation: that of one a `/clear` began starts at 0.
- **What Always allowed** goes along from account to account, and to the process that a picked Bypass starts
  ([note 211](211-agents.architecture.md#bypass-in-a-chat-that-runs), 2026-12-30). A reload, any other restart or an
  account picked by hand drops it, as today.
- **A restart that waited for the turn's end** is done with by the new process. A skill pack picked meanwhile waits for
  the turn's real end.

Waiting:

- **The clock** is looked at every 15 seconds, as one long timer runs late on a computer that slept.
- **When another account will be back sooner** than the one the line names, a new line says so, and the old one loses
  its button.
- **Stop** in a wait is Cancel, and so is a switch to Codex. Back from there, the tab is set as it was. Esc isn't: it
  stops nothing in a tab today, and a stray one would end a wait of hours.
- **A process that says nothing for a minute** after the refused turn counts as idle, as it may never say so.
- **A turn Claude Code starts by itself** in a wait isn't shown when it is refused. Answered, it is shown and ends the
  mark, and the tab carries on when it is over. One that says nothing for a minute is shown too, so that Stop is there
  to end it; and one that was refused and says no more for a minute counts as over.
- **At the wait's end** the process that stayed goes on, unless the next message would go to a new one anyway: the
  machine's own request headers changed meanwhile, say. Where that is only for a Bypass that waits
  ([note 211](211-agents.architecture.md#bypass-in-a-chat-that-runs)), a process with work in the background goes on
  all the same, unless a message was typed in the wait (2026-12-30).
- **A switch to Codex** as such a turn runs ends the wait and shows the turn, and the tab says that it is working:
  switch once that has ended.

Read back, after a reload or from the sessions list:

- **The message that carries on** is a line: "A usage limit stopped this conversation at 3:54 PM. It carried on with
  another account.", or "It carried on at 4:01 PM with the same account." The user's words taken up with it are shown as
  theirs, the refusal's are left out, and it is one turn. A turn that ended at the limit, with no such message behind
  it, is shown as today, the refusal's words too.

## Trying it

- The real Claude Code runs against a stand-in for Anthropic's server, as it did for the facts above: limits, passing
  refusals, queued messages and two accounts, with nothing leaving the machine. No test needs an account at its limit.
- Done with the finished groups on 2026-12-26, with 2.1.358 and the tabs' own code: moves, waits, going back, `/clear`,
  Stop, pictures, a reload, a login that had ended, Always and Plan. Each message went once and in order, the refusal's
  words never reached the model, and the second process started only once the first was gone.
- From the refusal to the next account's first words took 0.24 to 0.31 seconds, and 2.3 to 2.5 with a command running
  in the background. The stand-in answers at once: the real server's own time comes on top.
- Not tried with the real program: an organization that refuses another account's conversation (the tests have a made-up
  refusal), and a real limit's own words, from the real server. With 2.1.358 also not: `/compact` refused by a limit, a
  message's id used twice, and usage credits on.
- A mark written by hand moves the live tabs, without a limit.
- Once the first account is on its smaller plan: which models it has and which is its default, whether its context
  window is as large (Claude Code would compact a longer conversation as it resumes there), and what its first real
  refusals say.

## Known limits

- A chat reopened from the sessions list doesn't go back to the account it ran on. It starts where a new tab does, on
  the account used last or on that one's group, as before groups. Its account can be picked before the first message.
- A tab that came to follow a group with no pick, before that was changed on 2026-12-28, follows it still: nothing tells
  it from one that was meant to. The account's own row sets it back.
- `/compact` refused by a limit isn't run again by itself. The account is marked, so run again it goes to the next one.
- MCP servers that sign in with OAuth, and claude.ai's connectors, are each account's own (note 230): after a move a
  tool may be missing, or ask for its sign-in.
- A turn that runs for hours stays on its account for all of it, however long the first one has had room again.
- Nothing goes on while the window is closed, or the computer sleeps. A tab whose time came in that sleep carries on as
  the computer wakes.
- An Always on an edit in the project's own `.claude/skills/<name>/` holds for the process that asked only: Claude Code
  takes no such permission from settings, so the next account asks again.
- Stop while a tab is on its way to another account rarely puts queued messages back in the box: Claude Code had taken
  them up by then. So they are in the conversation, and the next message is answered together with them.
- On a computer with no `~/.claude` folder at all, conversations stay in each account's own folder, and a tab can't
  carry on with another account.
- A reload loses a message held for a process that is still leaving, or queued in the process of a tab that doesn't
  wait, as before groups. A window killed or reloaded just as a tab begins to move or to wait doesn't wait afterwards,
  and nobody is told that its background work ended. More rarely, after a crash, the tab says that the move ended work
  that had ended with its process.
- A turn of Claude Code's own that says nothing, beside a background agent that keeps speaking, isn't shown, and holds
  the wait. Cancel works.
- A refused turn's result that comes over a minute late, once the wait has gone on in the same process, is shown in the
  next turn.
- What an agent says in the moment between a refusal and that turn's end isn't shown.
- A command such as `/context`, queued behind the refused turn, may have run before the tab asks for it back: its
  answer isn't shown then.
- When the conversation's file can't be read as a tab moves, all of the turn's messages go again, also those Claude had
  taken up: one can be in the conversation twice then.
- When an organization refuses the conversation in an ordinary turn, words taken back from the queue just before stay in
  the box as well, and the bubbles of queued messages stay, as before groups.

## The modules

In `parts/agents/src`, each with a test of its name but for the last four, which `groupsHost.test.js` and
`groupsCarryOn.test.js` cover. The messages between the page and the host are in
[note 211](211-agents.architecture.md#the-page-protocol).

| File | What it is for |
| --- | --- |
| `limitRefusal.js` | What Claude Code says of a limit, or as it refuses, as a record |
| `accountMarks.js` | Which account is out, and until when, and the files of the marks |
| `profileGroups.js` | The groups the labels make, their order, and the account a message goes to |
| `profileLabels.js` | The file of the labels and of the Due date switches |
| `groupWords.js` | A tab's lines, what the accounts' rows say, and the message that carries on |
| `sessionGrants.js` | What Always allowed for the session, for the next account's process, or the one that Bypass starts |
| `waitStore.js` | What is queued in a waiting tab, or came back to a tab's own box with no page there to take it ([note 225](225-tab.other-windows.md)), as a file |
| `groupHost.js` | What a window knows of its groups, the actions that make and change one, and which tabs stay on their account |
| `carryOn.js` | How a tab goes from one of its accounts to another: before a message, at a limit, over a reload |
| `handOver.js` | One such move in the middle of a turn, from the refusal until the next process has its messages |
| `waiting.js` | One wait of a tab, from its first line to its last |

## Later

- Groups of the other ways to connect: Codex's profiles, API keys, gateways.
- Moving a little before the limit, so that no turn is stopped.
- Claude Code's own offer at a limit, to go on at a lower priority, when every account is out.
- The same wait for a tab whose account is in no group: it would then carry on by itself when its limit ends.
