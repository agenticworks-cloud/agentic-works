# 611 — Needs you by your rule: emails like this one, from the sidebar

Back to [600](600-needs-you.md). The rules it adds to are Email's, in [note 610](610-needs-you.rules.md#email);
the sidebar is [note 320](320-email.design.md)'s.

A design, 2026-12-22, from a conversation with Sean on works4, approved the same day ("yes", to this note and the
calls listed for him). What Sean said is marked *(Sean)*;
what I proposed and he agreed to, *(Sean, to my proposal)*; what I decided, *(my call)*, for him to check; what is left
to whoever builds it, *(builder's call)*. The repository is public: the email in the conversation, its sender and what
it said stay out of this note. Its example, the *Acme Charge*'s notices from `notifications@acmecharge.example`, is
made up. A builder read a first draft the same day, asked four questions and checked the flows against the text: one
answer was Sean's (*Trust*), one is in the email's facts (*What Sean decided*), and the rest are in place as my calls.
Built the same day on needs-you-by-rule; what was built, and where it differs from this design, is in [Built](#built).

## Why

Sean, of an email in front of him in Email's sidebar: "this mail matters to me. first, how can we get this in needs you
folder, second, can we allow setting a rule, like put mails like this one to needs you folder in the future from the
sidebar".

- **What the email is:** a charging network's notice that the hourly rate of the charger his car is on goes up, sent
  about 15 minutes before it does. When one comes: "i need to go pull out my car" *(Sean)*. Five came in 17 days, none
  of them read.
- **Why it isn't in Needs you:** Email's rule 3 (note 610, *What counts*) takes it for a service's mail, since the part
  of the sender's address before the @ is "notifications". An email the rules drop has no record, so it isn't in Not
  for you either, and Needs me is only there. Nothing else stops it: it is To him, in the Inbox, and unanswered.
- **Not because it comes from outside his company.** He asked: "are we going to discuss on how we can get this mails
  even the mail is from outside org?". No rule looks at where a sender is, and the "EXTERNAL EMAIL" line his company's
  mail system puts at the top plays no part. What outside does change is whether a sender is who it says (*Trust*).
- **Note 610 left this for later:** "rules he writes in words, such as "file shares from Kim matter to me"" (*What Sean
  decided*, *Later, not first*). This is the first and simpler kind: a rule made with a click, that code applies.

## What Sean decided

He said "looks good" to two proposals, and answered three questions, on 2026-12-22.

- **The timing stays as it is:** "7 mins left is fine" *(Sean)*. A check runs every 2 minutes while the window is
  focused and every 8 when it isn't, so a notice sent 15 minutes ahead shows with 7 or more left. No faster check and
  no pop-up: the badge and Needs you, as for any row.
- **Just these, for now:** asked which other emails he had wished were in Needs you: "that's it for now" *(Sean)*. So
  there is no Needs me for a single email without a rule.
- **"Like this one"** *(Sean, to my proposal)*: the same sender's address and the same subject, RE: and FW: aside. Not
  every email from that sender: a receipt or an offer from it stays out. The five real notices share one subject, word
  for word, with no time, rate or station in it, so a match of the whole subject takes in each of them.
- **A rule takes in the email it is made from, and each new one** *(Sean, to my proposal)*, not the older ones like it.
- **He never answers these:** Clear takes one out, once the car is moved *(Sean, to my proposal)*.
- **The model never moves a rule's row to Not for you** *(Sean, to my proposal)*, nor, since that list went on
  2026-12-31, takes it out of Needs you. Its TL;DR may call it a service notice; his rule wins.
- **It is made, seen and taken off in the sidebar** *(Sean, to my proposal: "we will also have ui changes for user to
  add to needs you folder, for future mails, right?", then "looks good" to the steps and mockups below)*.
- **What a match skips** *(Sean, to my proposal)*: the To check and the automated-sender check. The rest stay: in the
  Inbox, not answered, not cleared.
- **From outside, an email Microsoft doesn't confirm comes in, marked** "sender not confirmed" *(Sean, to my proposal:
  "Show it, marked", over keeping it out)*. It may be a fake, or a real notice after a change at the sender's end
  (*Trust*).

The three steps, with the made-up example.

**1. Add it, from the email's row in the Inbox.** Hovering a row that isn't in Needs you shows **Needs me**. A click
says what the rule will match before it is made:

```
 (AC)  Acme Charge                                        11:51
       Rate change at your station                       Needs me   <- on hover
       At 12:06 pm, the station's hourly rate goes up …

 (AC)  Acme Charge                                        11:51     <- after the click
       Rate change at your station
       In Needs you from now on: from notifications@acmecharge.example,
       with the subject "Rate change at your station"   Add rule   Cancel
```

**2. In Needs you.** Add rule puts this email there at once, and each new one as it comes. Its row says why it is
there, and ✓ clears it as any row:

```
 ▾ Needs you  1 · Last checked 11:53
   (AC) Acme Charge · your rule                           11:51
        Rate change at your station                           ✓
        At 12:06 pm, the station's hourly rate goes up …
```

**3. Take it off.** Hovering "your rule" shows what it matches, with **Remove rule**. **Email: Needs You Rules**, in
the Command Palette, lists them all, for when no row of one is showing.

## Goals

- An email he marks, and each new one like it, is in Needs you within a check of arriving, and stays until he clears
  it.
- Made and taken off in the sidebar, with what a rule matches in sight before it is made.
- A rule never stops working without his knowing (*Anti-goals*).
- No Graph call for an email no rule matches that today's check doesn't make.

## Non-goals

- Needs me for a single email, without a rule ("that's it for now").
- Rules he writes in words, judged by a model (note 610's *Later*; since:
  [note 612](612-needs-you.in-your-own-words.md)).
- Rules that keep emails out of Needs you.
- Rules in Teams, Jira or Confluence.
- Matching on anything but the sender's address and the subject: the domain, the body, CC.
- A faster check, or a notification.
- Taking in the older emails like it, already judged.
- Any change in Outlook: no Outlook rule is made, and nothing is moved or marked read.

## Anti-goals

What would make it a failure even if it works:

- **A rule that stops working without his knowing:** he would miss moving his car. Hence a rule is kept until he
  removes it, through Sign Out and restarts; a rule's file that can't be read says so in Needs you; and an email
  Microsoft doesn't confirm comes in marked, not kept out (*Trust*).
- **A rule someone else makes.** Only his click makes one. Nothing in an email does, and no model does.
- **A fake email that passes for his notice:** one Microsoft doesn't confirm shows "sender not confirmed" (*Trust*).
- **A flood:** a rule matches one address and one subject, and he sees what before he adds it.

## How it works

### A rule *(my call)*

- **What it holds:** the sender's address and the subject, as Microsoft has them for the email it is made from (the
  subject with RE:, FW: and Fwd: dropped, as `cleanSubject` drops them, and with the secret check's hiding, as the
  records keep a subject); and its start (*At a check*).
- **Where it is kept:** in the Email part's folder, beside the records: a file for each rule, named by the account it
  was made under and by its address and subject, as a record is named by its email (*Settled while planning*). Two
  windows adding rules at once write different files, and the same rule added twice is one file. Sign Out removes
  the records but not the rules: a rule is his choice, which no check can work out again. A sign-in as another
  account doesn't use them.
- **Every window has it:** the folder is watched, as for the records.
- **A rule's file that can't be read:** that rule doesn't apply, its file is left as it is, and Needs you's line says
  a rule can't be read *(builder's call on the words)*. Adding the same rule again writes it afresh.

### Adding one *(my calls, but where marked)*

- **Needs me shows** on a row's hover when the Inbox is the folder shown, the email isn't his or a draft, and its thread
  isn't in Needs you, whose rows have a button of their own. So it shows on an email that the switch of
  [note 613](613-needs-you.rule-switches.md) keeps out, and, since 2026-12-31, on one that the model took out
  ([note 610](610-needs-you.rules.md#no-folded-list-any-more-2026-12-31)): Add rule brings either in. In a search's
  results too, on the emails that are in the Inbox: see [In a search](#in-a-search). On a screen that can't hover, it
  shows as Clear does (note 320).
- **A click** opens the line under the row's subject, as in the mockup. Cancel closes it *(builder's call: Escape and
  a click elsewhere too)*.
- **Add rule sends the email's id, and only that.** The extension reads the email from Microsoft, in one call: its
  sender, subject, folder, arrival and headers. The rule takes its address and subject from there, not from the page,
  whose subject may have values hidden. The extension then checks the sender (*Trust*), writes the rule, and puts the
  email in Needs you, by the rule, as a check would have. Every window shows it.
- **When the email itself stays out,** the rule is made all the same, and the line says the email stays out:
  - it has left the Inbox since the list was drawn;
  - it arrived before the start point (note 610: 7 days back from the first start), where an expired delta link would
    mark it gone;
  - he answered it: Add rule asks Sent Items for a reply on its thread since it arrived, as a check does for an email
    starting to count, since the next check reads Sent Items only from shortly before itself;
  - he cleared it: a clear stays, as `store.put` keeps it.
- **The same rule twice** is one rule, its one file; the email is put in all the same.
- **Microsoft out of reach** (offline, or a 401, a 429 or a 5xx on the read): nothing is made, and the line says so,
  with Try again.

### At a check

- **A rule is asked first.** For each Inbox email the check judges (as today: arrived since the start point, with no
  record), a rule matches when the sender's address is the same, in any case, the subject is the same once RE:, FW:
  and Fwd: are dropped, in any case and with the spaces at its ends trimmed, and the email arrived after the rule's
  start *(my calls)*.
- **A rule's start** is when the last check before it was made had read the Inbox, less the 5 minutes a check reads Sent
  Items back *(my call)*, by the time at Microsoft since 2026-12-27
  ([note 320](320-email.design.md#whose-time-it-is)). A check reports again any Inbox email that changed, such as an
  older notice he opens in Outlook, and an email with no record is judged again. The start keeps those older ones out,
  as Sean agreed, while a notice that came between that check and his click is still taken in.
- **A match counts the email,** skipping rule 2 (To him) and rule 3's sender and header checks, when it isn't from him
  and isn't a meeting message. From outside, its sender is checked, and its row marked if Microsoft doesn't confirm it
  (*Trust*).
- **No match:** today's rules judge it, unchanged.
- **Its record says which rule** let it in *(builder's call on the field)*.
- **Rules 4 and 5, and leaving the Inbox,** take it out as today.

### Trust *(my call, but where marked)*

- **From outside:** the part of the sender's address after the @ isn't that of any of his own addresses (the ones rule
  2 reads). A sender from inside isn't checked, and no header is read for it.
- **Microsoft's word:** Exchange Online writes in an email's `Authentication-Results` header whether its sender is who
  it says (`compauth`, its verdict from SPF, DKIM and DMARC). Its headers are read as rule 3 reads them, one Graph call
  for the email. Only the first `Authentication-Results` line counts: Exchange adds its own above any the sender
  wrote. `compauth=pass` confirms the sender, and a soft pass doesn't. A live read checks the order and the values
  (*How it will be checked*), and the builder follows what it shows.
- **An email Microsoft doesn't confirm comes in all the same, marked** *(Sean, to my proposal, over keeping it out:
  "Show it, marked")*. Not confirmed is a fail, a soft pass, no verdict, or headers Microsoft won't give (403, 404).
  The email may be a fake, or a real notice after a change at the sender's end: kept out, a real one would be missed
  without his knowing, while a fake that shows marked costs a Clear. Today a fake email from a person's address
  already lands in Needs you, unchecked. Its row reads:

  ```
   (AC) Acme Charge · your rule · sender not confirmed      11:51
  ```

- **The same for the email a rule is made from,** at Add rule: confirmed or not, it is put in, marked when it isn't.
- **Headers that can't be read for another reason** (offline, a 401, a 429 or a 5xx) fail the check, which tries again,
  as rule 3's do today; at Add rule, nothing is made (*Adding one*).
- **What it costs:** one Graph call for each email a rule matches from outside, and the one Add rule makes. Rule 3
  drops such an email before its headers today, so these calls are new; a rule's sender sends a few emails a week.

### In Needs you

- **The row:** "· your rule" after the sender's name *(Sean, to my proposal)*, and "· sender not confirmed" after it
  when Microsoft didn't confirm the email's sender (*Trust*). Hovering "your rule" shows the rule, its address and its
  subject; a click on it shows them with **Remove rule** (*Settled while planning*).
- **On a screen that can't hover,** a tap on "your rule" shows the rule and Remove rule, as a tap shows Clear *(my
  call: the root test that every button shown on hover can be reached by a tap)*.
- **Never taken out by the model.** The TL;DR (note 630) still runs, and its verdict is kept but not acted on.
- **Clear** works as on any row: it goes as far as the row, and a newer email on its thread that a rule lets in brings
  it back.
- **It stays with "email to you from a person" switched off** *([note 613](613-needs-you.rule-switches.md))*, which
  takes out only the rows no rule of his let in: a thread's row is then its newest email that one did.

### Taking one off

- **Remove rule** on a rule's row, or **Email: Needs You Rules** in the Command Palette, which lists the rules (address
  and subject) and removes the one picked *(builder's call: after a yes)*.
- **Rows it let in stay** until he clears them, without "your rule" *(my call: Needs you never drops a row he hasn't
  cleared or answered)*.

### What's counted

Note 610's daily counts get two more: a row a rule let in, and a match Microsoft didn't confirm. Like the others, they
hold no address, subject or text *(builder's call on the names)*.

## Flows

Adding a rule, from the email's row in the Inbox:

```
 Sidebar page                Email extension               Email's folder         Microsoft Graph
   |                               |                              |                       |
   |-- hover an Inbox row: Needs me                               |                       |
   |-- click: the line with the address and the subject           |                       |
   |-- Add rule (the email's id) ->|                              |                       |
   |                               |-- the email: sender, subject, folder, arrival, headers ->|
   |                               |<-- the email ----------------------------------------|
   |                               | [out of reach] nothing is made; the line says so     |
   |                               | [from outside] its first Authentication-Results line:|
   |                               |   [not confirmed, or 403/404] its row to be marked   |
   |                               |-- Sent Items since it arrived ---------------------->|
   |                               |<-- no reply on its thread ---------------------------|
   |                               |-- write the rule ----------->|                       |
   |                               | [in the Inbox, since the start point, not answered or cleared]
   |                               |-- its record: counting, by the rule ->|              |
   |<-- rows: in Needs you, "your rule" --|                       |                       |
   |                               |       (each window hears the folder change and draws it)
```

A new email like it, at a check:

```
 Poller        Checker                         Email's folder         Microsoft Graph
   |-- check -->|                                     |                       |
   |            |-- the Inbox's changes since the last check ---------------->|
   |            |<-- a new email: from, To, subject --------------------------|
   |            |-- the account's rules ------------->|                       |
   |            | [a rule matches: the address, the subject, after its start; |
   |            |  not from him, not a meeting message]                       |
   |            |-- its headers (a sender from outside) --------------------->|
   |            |<-- the first Authentication-Results line: confirmed --------|
   |            |-- Sent Items since it arrived ----------------------------->|
   |            |<-- no answer on its thread ---------------------------------|
   |            |-- its record: counting, by the rule ->|                     |
   |            |       (each window draws it: Needs you, "your rule", the badge)
   |            | [no rule matches] today's rules judge it, as before         |
```

The failure that matters most, an email Microsoft doesn't confirm, a fake or a real notice after a change at the
sender's end:

```
 Checker                         Email's folder         Microsoft Graph
   |-- the Inbox's changes since the last check ------------->|
   |<-- an email from "notifications@acmecharge.example" -----|
   | [a rule matches; a sender from outside]                  |
   |-- its headers ------------------------------------------>|
   |<-- not confirmed (a fail, a soft pass, no verdict, or 403/404)
   |-- Sent Items since it arrived -------------------------->|
   |<-- no answer on its thread ------------------------------|
   |-- its record: counting, by the rule, sender not confirmed ->|
   |       (each window draws it, "your rule · sender not confirmed", and counts it once that day)
   | [headers unreadable: offline, 401, 429, 5xx] the check fails, and the next one tries again
```

## Constraints

- **Code decides,** as for all of Needs you (note 610, *Only code decides*): no model has a say in a rule's match.
- **No new Graph call for an email no rule matches;** one header read for each match from outside, and the read Add
  rule makes.
- **Rules stay on the laptop,** in the Email part's folder, 0700 and 0600 as the records are.
- **Tests and notes use made-up senders, subjects and addresses** (`.example`); none of his.

## Left to the builder

- A rule file's shape, the record's field for its rule, and the counts' names.
- What the live read shows of the header's order and values, where it differs from *Trust*.
- The words of the line under the row and of the tooltip, within the mockups' meaning, and how the line closes.
- How the page learns that a row's thread is in Needs you.
- The Command Palette command's id, and its list.

## Settled while planning (2026-12-22)

My calls, made while writing the build's plan, where this note left it to the builder or didn't reach; for Sean to
check with the plan.

- **The files:** a `rules` folder beside `emails`, one file a rule, named by a hash of the account and a hash of the
  rule's address and subject, each in lower case with its ends trimmed. A file holds the address and the subject as
  Microsoft gave them (the subject hidden as above), the rule's start, and when it was made. One folder for every
  account keeps the watching as for the records; the name says the account, so another account's files are neither
  used nor counted. A file that isn't JSON, or lacks a string address and subject and a start that is a time, can't
  be read.
- **The same rule added again** rewrites its file, with the new start.
- **The record:** `rule`, the rule's key, and `unconfirmed`, when Microsoft didn't confirm the sender. A record with
  `rule` is never let go by its verdict, even once its rule is removed, and the verdict isn't counted: the counts' down
  and up are the model's moves.
- **The counts:** `email.toYou.rule.in` and `email.toYou.rule.unconfirmed`, counted as the rows are drawn, once a day
  for each email, as `email.toYou.in` is, not at the check.
- **The match:** an email must arrive after the rule's start, not at it. The rules are read once a check and asked
  oldest first.
- **Inside or outside:** an address with no @ (Exchange's own form, for a sender inside) is inside.
- **The sender check:** the first header named `Authentication-Results`, in any case (not
  `ARC-Authentication-Results`), and `compauth=pass` as a word of its own in it, as Exchange writes `compauth=pass
  reason=100`.
- **Add rule's reads:** one read of the email, with its folder, its draft flag and its headers, then Sent Items from
  its arrival only when nothing else keeps it out; any read failing makes nothing. The Inbox's id and his addresses
  are the folder list's.
- **What can't have a rule:** a meeting message, his own email, a draft, or one with no sender. Needs me isn't on its
  row, and Add rule makes nothing. A 404 on the read: the email is gone, and nothing is made.
- **A rule's start with no check yet:** Add rule's own time, less the same 5 minutes.
- **How the page learns that a row can have a rule:** the extension says so for each Inbox row, Focused and Other,
  from the threads that are in Needs you.
- **"your rule":** its tooltip shows the rule; a click or a tap on it opens a line under the subject with the rule
  and **Remove rule**, as Needs me opens Add rule's line, since a tooltip can't hold a button. This changes step 3's
  "Hovering "your rule" shows what it matches, with **Remove rule**".
- **The lines:** Add rule's says `In Needs you from now on: from <address>, with the subject "<subject>"`, with Add
  rule and Cancel, then "Adding the rule…". After, when the email stays out: "Rule added. This email stays out: it
  has left the Inbox." (or "it came before Needs you started", "you answered it", "you cleared it"), with OK. When
  nothing is made: "Couldn't reach Microsoft: no rule was added.", with Try again and Cancel; "This email is gone: no
  rule was added." or "This email can't have a rule: no rule was added.", with OK. A rule's line says `Your rule:
  from <address>, with the subject "<subject>"`, with Remove rule and Cancel. One line is open at a time; Cancel,
  Escape, a click outside it, another place or Sign Out closes it. Add rule's outcome shows in the window it was
  clicked in; the rule and the row show in every window.
- **The mark's tooltip:** "Microsoft didn't confirm this sender: it may not be who it says."
- **The palette:** **Email: Needs You Rules** (`pigeon.rules`), there while Email is ready, lists the rules by subject
  and address, oldest first, and removes the one picked after a modal **Remove rule**; with none, it says how to add
  one. Run while signed out, as the Rules tab can ([note 613](613-needs-you.rule-switches.md)), it says "Sign in to
  Email first: the rules you made with Needs me are kept for each account."
- **A rule's file that can't be read:** Needs you's line ends "; a rule can't be read" (or "; 2 rules can't be
  read").

## How it will be checked

- **Tests,** offline, with Graph faked:
  - matching: the address in any case; the subject with RE:, FW: and Fwd:, in any case, with spaces at its ends; a
    different address or subject doesn't match;
  - the check: a match counts though its sender is automated and he isn't in To; a match from him, or a meeting
    message, doesn't; from outside, a confirmed email counts unmarked, and an unconfirmed one (a fail, a soft pass, no
    verdict, a 403 or a 404) counts marked; headers unreadable for another reason fail the check; with no match,
    today's rules;
  - the start: an older notice a check reports again doesn't match, and one that came between the last check and the
    click does;
  - Add rule: the address and subject taken from Microsoft's email, not the page; the email in Needs you, marked when
    its sender isn't confirmed, with no header read for a sender from inside; one rule for the same address and
    subject; the rule made but the email kept out when it has left the Inbox, came
    before the start point, was answered (a reply on its thread in Sent Items) or was cleared; nothing made when
    Microsoft is out of reach;
  - the sender check: only the first `Authentication-Results` line counts, so a `compauth=pass` line below a fail
    doesn't confirm; a soft pass doesn't;
  - the page: Needs me only on Inbox rows that aren't his, a draft or in Needs you; the line; Add rule and Cancel;
    "your rule", "sender not confirmed", and Remove rule, by hover and by a tap where nothing hovers;
  - the model's no: a rule's row never leaves by it;
  - the rules kept through Sign Out, not used under another account, two windows adding at once, and a rule's file
    that can't be read;
  - the counts;
  - simple breaks: with the address match, the subject match, the rule's start, the mark, the first line's rule or
    the exception from the model's no dropped, a test fails.
- **A live read,** with Sean's yes, read only: one real notice's headers, for Exchange's verdict. This note says only
  which line and value, with no name or address.
- **Live,** by Sean: Needs me on a notice in the Inbox, then Add rule; it shows in Needs you with "your rule"; the next
  one shows within a check; Remove rule.

## Known limits

- A sender that changes its address or its subject no longer matches, and nothing says so.
- The older emails like it, other than the one a rule is made from, aren't taken in.
- When the window isn't focused, a row may show up to 8 minutes after its email arrives, with no pop-up.
- Only the Inbox: an email his Outlook rules move elsewhere isn't seen.
- A fake email that claims a rule's address comes into Needs you, marked "sender not confirmed"; the mark is only as
  good as Microsoft's check.
- A fake email that claims a rule's inside address comes into Needs you unmarked: a sender from inside isn't checked.
- A notice a rule would take in, judged by a check already under way when the rule is written, stays out until it
  changes in Outlook.
- Every window and editor sharing Email's folder must run this version, or an older one's check misses the notices a
  rule would take in.
- A rule made while the secret check hid part of the subject matches only while it hides that part the same way.

## Built

Built on branch needs-you-by-rule, in the Email part. How to use it:
[parts/email/README.md](../../parts/email/README.md), *What it does*.

The plan was `docs/superpowers/plans/2026-12-22-needs-you-by-your-rule.md`; the last commit that has it is `83651d95`
(`git show 83651d95:docs/superpowers/plans/2026-12-22-needs-you-by-your-rule.md`). There is no PR: the branch was
merged locally into main in `78fb98df` and included in 1.1.54. Each condition the build adds to Email's code was
dropped one at a time, and each of its loops cut to its first item, 274 changes in all: each makes a test fail, and
ten conditions that no input could tell from none were removed.

Where the build differs from the design above, or settles what it left open *(my calls, made while building)*:

- **The live read is not done.** The sender check follows *Trust* as written. Which `Authentication-Results` line comes
  first on a real notice, and its `compauth` value, are still to be checked live.
- **A subject's spaces:** only those at its ends are trimmed. Spaces inside it are kept, so two subjects that differ
  only there make two rules, and neither matches the other's emails.
- **"Adding the rule…"** isn't closed by Escape or a click outside it: it has no Cancel, and its write is already under
  way, so closing it would hide how it went. Another place or Sign Out still closes it. Once the outcome shows, Escape
  and a click outside close it, as its OK or Cancel does.
- **One line at a time:** while a line opened by Needs me or "your rule" is showing, the line saying how Add rule went
  is hidden, and opening one over an outcome closes that outcome.

After the final review:

- **Focus:** a rule's line opens with its Cancel focused, so a held or a second Enter on "your rule" doesn't remove the
  rule. A line drawn again keeps the focus on its button of the same name, and once it closes (Cancel, Escape, OK),
  the focus goes back to the Needs me or "your rule" that opened it, while its row is drawn.
- **A sign-in over while Add rule reads** (a lost one, say): the line says "Couldn't reach Microsoft: no rule was
  added." with Try again, as nothing was written. Only a result for the line's email, from the sign-in that set the
  line, changes it: an older sign-in's result leaves a new one's line alone.
- **A check under way as Add rule writes** no longer drops the rule from the email's record: a check's record with no
  rule keeps the one stored, and its "sender not confirmed" as stored.
- **A rules folder that can't be read** counts as one rule that can't be read; one not there yet is no rule.
- **Email: Needs You Rules, with no rule it can read and some it can't,** says "No Needs you rules can be shown: a
  rule can't be read." (or "2 rules can't be read."), not how to add one.

### In a search

Built on 2026-12-24, on search-needs-me, merged locally into main in `cdde7f24` and included in 1.1.58. The design had
said "Not on a search's results" *(my call)*. Sean searched for the sender to make his rule, and found no button: "even
the need me button does not show up. i guess it's something to do with external email?" It wasn't: the button was on
the Inbox's list only. To the fix he said "yes".

- A search's row has **Needs me** when its email is in the Inbox, by the same conditions as a row of the Inbox's list.
  A result from another folder has none, as a rule can't let that email in *(my call)*.
- The line, **Add rule** and what they do are the same, and the search stays open.
- Before the folder list has been read, no result has it: which folder is the Inbox isn't known yet.
