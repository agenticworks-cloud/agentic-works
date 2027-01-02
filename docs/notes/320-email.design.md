# 320 — Email: the emails that need you, on the Activity Bar

Back to [300](300-teams-and-email.md).

A design, 2026-12-06, from a conversation with Sean on works5; he approved it the same day. Built on works5 from main at
`ffcab478`, 2026-12-06 and 2026-12-07; merged locally into main in `872a1bf` (2026-12-07), included in 1.1.38, and the
live checks against his mailbox still wait on him (*Checked against his Inbox*). It is described below as built. No PR;
the last commit with its plan is `5337594f` (`git show 5337594f:docs/superpowers/plans/2026-12-06-email.md`). What Sean
said or agreed is marked *(Sean)*; what I decided is marked *(my call)*, for him to check, and what the build decided
*(my call, in the build)*. The part's own page is [parts/email/README.md](../../parts/email/README.md).

Its second version, Sean's folders and a search, is described below, in [Folders and search (the second
version)](#folders-and-search-the-second-version) (designed 2026-12-08, approved the same day, and built that day;
merged locally into main in `19d97a6` (2026-12-09), included in 1.1.38). Its Inbox split into Focused and Other, as
Outlook splits it, followed on 2026-12-09, merged locally into main in `349af22` and included in 1.1.38 (*Focused and
Other (2026-12-09)*, there). **The sidebar today is the third version's**: a page with a search box, Needs you as a
section, and a flat list under a folder picker ([A flat list under a folder picker (the third
version)](#a-flat-list-under-a-folder-picker-the-third-version), 2026-12-10, included in 1.1.38, with its later rounds).
It replaced the first version's list and the second version's tree of folders; what else changed since is marked where
it is said. Each email shown as it's written, with its pictures, followed on 2026-12-14, merged locally into main in
`e791e154` and included in 1.1.45 ([As it's written (2026-12-14)](#as-its-written-2026-12-14), at the end). A TL;DR of
each thread in Needs you, made ahead by a small model, followed on 2026-12-17, built on works3, merged locally into main
in `c43e7a24` and included in 1.1.47 ([note 630](630-needs-you.ready-ahead.md); [A TL;DR ahead
(2026-12-17)](#a-tldr-ahead-2026-12-17), below).

A Gmail beside Outlook, in the same part, is designed in [note 321](321-email.gmail.md) (2026-12-13, not yet approved).

## Why

Sean, 2026-12-06: "it's that i do not check my emails often as ppl normally use chat. however, once in a while i miss
emails that i need to act on".

The last one he missed: a colleague forwarded an alerting system's message to Sean and three others, all in To, asking
them to look at it on Monday. It sat in his Inbox for about 8 hours before he saw it *(Sean: "it took like 8 hours
when i realize i got the mail, i want to have an indicator on the activity bar")*.

So the point is not another place to read mail. It is catching the few emails that need him, within minutes, without
opening Outlook to make sure.

## What Sean decided

- **An Email part** with its own Activity Bar icon, and a badge counting the emails that need him *(Sean)*, as the PRs
  icon counts the PRs that need him.
- **It checks every few minutes while VS Code is open** *(Sean)*.
- **An email stops counting** when he replies on its thread, or clears it as done or not for him. Opening it doesn't
  clear it *(Sean)*.
- **Clicking the icon shows a short list**, newest first *(Sean)*.
- **Simple checks now, agent-based rules later** *(Sean: "let's do simple checks for now, but document that we want to
  add agent-based rules")*. The checks, and the 7 days the first start looks back, are in *Which emails count*.
- **One Microsoft login, shared with Teams** *(Sean: "so the login will borrow from the one we use for teams,
  right?")*.
- **A tab for each thread**, with:
  - the whole thread;
  - the pinned **Ask** footer of the Teams tab *(Sean: "the same way, have the "Ask" footer")*, and a message's own
    **Ask**;
  - **Open in Outlook** and **Clear**;
  - a reply box *(Sean: "why no reply box??")*: Reply all by default, with a switch to Reply (the sender only). It
    replies to the thread's newest email from a person, with the thread quoted below. Plain text, like the Teams box,
    with no attachments and no forwarding. A reply clears the email.
- **The first version answers threads only; new emails stay in Outlook** *(Sean: "yes")*.
- **My recommendations from the builder check** *(Sean: "continue")*, in *Asked of Sean*:
  - the list is a VS Code tree, one line per email, so the badge shows in every window (since the third version a page
    with three-line rows, and a hidden tree view for the badge);
  - a reply answers the newest email from a person, his own included, not an alerting system's;
  - the build may read his mailbox, read-only, and sends test replies only on a thread with just him;
  - Agentic Works' exports are closed first, on their own (*What there is today*).

## Goals

- Know within minutes that an email needs him, from the Activity Bar, without opening Outlook.
- Deal with it where he works: read the thread, ask Claude about it, reply, or clear it.
- The look, the **Ask** and the reply box of the Teams tab, so nothing new has to be learnt.
- One Microsoft sign-in for Teams and Email.

## Non-goals

- **A mail client.** No new emails, forwarding, attachments, formatting, drafts, folders or search in the first
  version *(Sean: new emails stay in Outlook)*. Folders and search come in the second version (*Folders and search*).
- **Changing his mailbox.** Email never marks mail read, moves, flags or deletes it *(my call)*. A clear is Agentic
  Works' own record. Only a reply changes the mailbox, by sending.
- **Checking while VS Code is closed.** An email that came then shows at the next start.
- **Toasts or sounds** *(my call: the badge is the indicator Sean asked for)*.
- **Judging what an email asks** in the first version (*Later: agent-based rules*).
- **Codex for Ask**, as in [note 224](224-tab.open-chat.md).
- **Other mailboxes**: only the signed-in account's own, not shared or delegated ones. A personal Gmail beside it
  is designed in [note 321](321-email.gmail.md).

## Anti-goals

- **The email in *Why* not counting.** Every check must let it through: it was in the Inbox, his address was in To,
  and a person sent it, as a forward of an alerting system's message.
- **A reply going where he didn't mean**: to the wrong people, before he finished writing, or twice after a Retry.
- **Mail he can't trust Agentic Works with**: email text on disk that others can read, scripts from an email running
  in VS Code, or an email's pictures loading from the web without his asking. *(2026-12-14: until then no picture of
  an email showed at all. The pictures sent with an email now show, and those on the web only after his **Show
  pictures**: [As it's written](#as-its-written-2026-12-14).)*
- **A sign-in that leaks.** Nothing another extension can reach hands out his tokens: no command, which any
  extension can run, and nothing Agentic Works gives other extensions.
- **Breaking Teams' sign-in** to share it.

## What there is today

- **The ms365 MCP server** reads and sends Outlook mail for Claude. It is how an Ask chat can read a thread.
- **The Teams part's Microsoft sign-in** ([note 311](311-teams.sign-in.md)) has three
  ways in: VS Code's own Microsoft sign-in, a sign-in code, or a token file another tool keeps.
  - **Agentic Works' own Microsoft app** (the Teams part's) asks for its permissions by name, in steps: chats at
    sign-in, and channels later, behind **Enable channels**. The build adds mail (*Signing in*).
  - **A company's own app** asks for whatever its admins approved (Microsoft's `.default`).
  - **A token file** carries whatever the other tool's token has. Sean's has mail, to read and to send.
- **Open chat** ([note 224](224-tab.open-chat.md)): `perch.openItemChat` finds or makes one Claude chat per item, and a
  `fill` puts a line in its box. The Teams tab's footer **Ask** and a message's **Ask** use it.
- **A part's `needs`** in `part.json` lists the parts it cannot work without ([note 101](101-agentic-works.md),
  *The repo*). No part had one before Email's, and Agentic Works only checks the names.
- **Parts call each other only through commands** ([note 101](101-agentic-works.md), *Links between parts, for
  now*). It plans "shared services" in Agentic Works' `src/`, "which a part provides and others use through Agentic
  Works rather than by another part's command names". None existed before the build; Teams' sign-in is the first
  (*Signing in*).
- **Every other part's sidebar is a webview view**, and VS Code gives a webview view a badge only once that view has
  been opened in the window (`resolveWebviewView` makes the view the badge belongs to). So the Teams, Jira and PRs
  badges are missing in a window until their view has been opened there. A tree view's badge shows from the start.
  (Teams' since 1.1.39 and Jira's since 1.1.41 are a hidden tree view's, as Email's is since the third version: notes
  [620](620-needs-you.teams.md) and [621](621-needs-you.jira.md). The PRs' is still its webview view's.)
- **Agentic Works' exports hold nothing**, since 2026-12-06, ahead of Email (works5, merged locally into main in
  `6380b31` and included in 1.1.38; [note 101](101-agentic-works.md)).
  Until then `activate` returned Agentic Works' whole object, and VS
  Code hands what it returns to any extension that asks (`vscode.extensions.getExtension(…).exports`). The object
  held the extension's context, and so the secret storage where a sign-in code's tokens are kept.

## Which emails count

*The rules as the code has them on 2026-12-18, beside the other parts', and where the code differs from this section:
[note 610](610-needs-you.rules.md).*

*A rule he makes from an email also lets the ones like it in, skipping 2 and 3:
[note 611](611-needs-you.your-own-rule.md).*

*The rule below can be switched off in the Rules tab, and then only the emails that his own rules let in count:
[note 613](613-needs-you.rule-switches.md).*

An email counts when all five hold *(Sean)*:

1. **It's in the Inbox.** Mail his rules file into folders doesn't count, and nor does mail he archives, moves or
   deletes.
2. **His address is in To**, alone or with others. Only on CC, or reaching him through a group list, doesn't count.
3. **A person sent it**: not him, and not automated. Automated means *(my calls on the lists)*:
   - **The sender's address:** its local part has `noreply`, `no-reply`, `donotreply` or `do-not-reply` anywhere in
     it (a cloud provider's alerts come from one with a word before `noreply`), or is `notification`,
     `notifications`, `mailer-daemon`, `postmaster` or `bounce`.
   - **The standard markers** are on it: `Auto-Submitted` with any value but `no`; `List-Id` or `List-Unsubscribe`;
     `Precedence` of `bulk`, `list` or `junk`. Out-of-office replies are automated; which marker the mail server
     puts on them is among the live checks still to do (*Checked against his Inbox*).
   - **It's a meeting invite, update, cancellation or reply** (an `eventMessage` in Microsoft Graph).

   The subject is never read for this *(my call)*: a person's forward of an alert keeps the alert's subject, as in
   *Why*.
4. **He hasn't answered on its thread since it arrived.** No message from him in Sent Items, in the same conversation,
   sent after it came *(my call: Sent Items is where his replies are)*. A reply, a reply all and a forward all count,
   wherever he sent them from: Outlook, his phone or the reply box *(my call: a forward counts too, since it hands
   the email on)*.
5. **He hasn't cleared it.**

*(Sean)*:

- **The first start looks back 7 days.** Otherwise years of unread mail would start the badge in the hundreds.
- **Rows show the sender, the subject and the email's first lines.** Without an agent there is no summary of what it
  asks. (Since 1.1.47 there is, on the row's hover: [A TL;DR ahead (2026-12-17)](#a-tldr-ahead-2026-12-17).)

*(my calls)*:

- **His address** is the signed-in account's address and its other addresses, where Microsoft Graph gives them.
- **One row per thread.** Two emails on one thread that both count make one row and count once, since one reply
  answers both. The row shows the newer one. (Since 2026-12-26, the newest one that a rule that is on lets in:
  [note 613](613-needs-you.rule-switches.md).)
- **After the first start, each check carries on from the last**, however long VS Code was closed, so an email that
  came while it was closed still counts.
- **An email that stops counting never counts again**, with one exception: an email moved back into the Inbox is new
  to it, and counts if it passes the checks. A cleared email stays cleared.
- **A new email on a thread counts on its own.** A clear or a reply covers the emails that were there; a later one on
  the same thread is judged afresh.

### Checked against his Inbox

On 2026-12-06, after Sean's "continue" (*Asked of Sean*, 3), I read the newest 50 emails in his Inbox, about two
days, read-only with the ms365 tools, to see what the checks would let through:

- **The email in *Why* passes checks 1 to 3**: in the Inbox, To him and three others, from a colleague. The tools
  don't show headers, so whether a marker of check 3 is on it is still to be read (below).
- **The alerts don't reach the badge.** A monitoring tool's come with nobody in To, and a cloud provider's go To a
  team list, so check 2 drops both. The cloud provider's sender has a word before `noreply`, hence "anywhere in it"
  in check 3.
- **Teams' own emails, and two companies' account notices**, come from no-reply or notification addresses (check 3).
  One was a meeting invite, which check 3 drops too.
- **Two of the 50 would have counted**: the email in *Why*, and a vendor's security notice, sent To him alone from an
  ordinary address, asking its customers to change their keys, which may well need him too.
- **Subjects began** `FW:`, `Fw:` and `Re:`, and **bodies carried** long addresses from a mail filter (*The thread
  tab*).

**Still to do: the live checks.** The build's own reads of his mailbox have not been made yet. They read his mail,
so they are mine, read-only, and wait on his yes before any token of his is used or anything is sent (*Settled while
planning*). They are the plan's Tasks 5 and 16; their steps are in the plan at its last commit, `5337594f`. What
they find goes into this note without names, subjects or addresses.

- **The first reads:** which of check 3's markers the email in *Why* carries, and which an out-of-office reply
  carries. If one would make check 3 drop the email in *Why*, the checks change before anything else. Then Microsoft
  Graph's shapes: a meeting invite in a page of the Inbox's changes says it is one (`@odata.type`); a body's text
  form writes a link as `text<url>`; a reply's `uniqueBody` holds only its new part.
- **The built part, against his mailbox:** one check from scratch, against what his Inbox's last 7 days hold. Then,
  on a thread with only him on it, a Reply all and a Reply: the line's people against those Microsoft sent it to,
  the line breaks kept, and the look for an unclear reply finding each one. (The checks have run on his mailbox since:
  [note 610](610-needs-you.rules.md) counts 19 emails that landed in Needs you on Dec 1–18. No comparison with his Inbox
  is recorded.)
- **In VS Code:** the badge, the view's lines, and the thread tab with its box. And VS Code's own Microsoft sign-in
  granting `Mail.Read` and `Mail.Send` by name for Agentic Works' own app, which the tests only fake.

## Signing in

One Microsoft sign-in, for Teams and Email *(Sean)*. *(my call)*: the Teams part keeps the sign-in it has and gives
it to the Email part inside Agentic Works, never through a command.

*(The view's words and buttons here are the first version's. The third version's page has its own: "Email needs Teams
turned on." with **Switch Teams on**; "Sign in to Microsoft to see your email." with **Sign in**; "Email is not allowed
yet. Allow it to read your mail." with **Allow email**; and, each with **Try again**, "Microsoft refused access to your
mail." after a refusal and "Couldn't read your mail." after a 403.)*

- **Why not a command.** Any extension can run a command, so a command that hands out tokens would hand Sean's mail
  to all of them.
- **How.** This is the first of note 101's shared services. Agentic Works gives each part's `activate` a way to offer
  a service by name and a way to use one, inside the extension host. The Teams part offers its Microsoft sign-in; the
  Email part uses it. The Email part's `part.json` says `"needs": ["teams"]`.
- **What the sign-in gives Email:**
  - whether he is signed in, and as whom;
  - a Microsoft Graph token with mail permission, kept fresh by the Teams part's own rules (reread before use,
    refreshed a minute before it expires, a 401 refreshes once);
  - a way to start the sign-in from the Email view;
  - word of a change: signed in, signed out, another account, or mail allowed or lost.
- **Teams switched off:** the Email view says "Email uses Teams' Microsoft sign-in. Switch Teams on to use it.", with
  a button that switches Teams on. There is no badge.
- **Not chosen:** moving the sign-in out of the Teams part into Agentic Works itself. That would let Email work with
  Teams off, but it moves all of Teams' sign-in code and its links to the Get Started and Connections pages, and
  risks the anti-goal of breaking it.
- **Nothing other extensions can reach** *(my call)*. The services are kept where only the parts see them, never on
  anything Agentic Works gives other extensions, which is nothing since its exports were closed (*What there is
  today*).

**Mail permission** *(my call, as I told Sean)*. Email needs `Mail.Read` (the Inbox, Sent Items, a thread, and a
message's headers) and `Mail.Send` (the reply). It never asks for `Mail.ReadWrite`, since it never changes the
mailbox. How it gets them depends on the way he signed in:

- **Agentic Works' own app:** mail is one more step, after chats and channels. The Email view shows **Allow mail**
  until it's granted. Mail is asked for by name, and the app's registration doesn't list it *(my call)*, so Teams'
  admin approval link, which asks for everything the registration lists, never asks a company to approve mail. The
  step is asked only for Email: while Email is off, Teams never asks for mail. With a sign-in code it is a new code
  to enter, as **Enable channels** is ([note 311](311-teams.sign-in.md), *Permissions*).
  - **A refusal** shows "Mail wasn't allowed." with **Try again**, and no admin link (*Settled while planning*).
    Teams shows nothing of its own for it, and keeps its channels as they were. **Allow mail** asks nothing while
    Teams is signed out, or while another of its steps runs *(my call, in the build)*.
  - **One token for every step** *(my call, in the build)*. Teams keeps one token for each way of signing in, so a
    step that asked without mail would leave a token without it. Every step asks for all that is wanted together:
    chats; channels when they're on; and mail once it was granted, while Email wants it. So **Enable channels**
    carries mail too. Once granted, mail is asked again at each sign-in: in the channels request when channels are
    on, and as a step of its own only if it is still missing after that. A sign-in code user is so given at most
    two codes at a sign-in; a third only when the channels request is cancelled or fails, and the mail step follows.
    (Since 1.1.46 the calendar goes with mail in all of these, asked in the same step at a sign-in:
    [note 313](313-teams.calendar.md).)
  - **Every window** *(my call, in the build)*. Mail allowed in one window reaches the others. A window's Teams
    learns of it when it next reads its token, for its own poll or for a part, and tells its parts then; its **Allow
    mail** reads the token first, so it is answered at once, with no step of its own. Email takes every answer of
    **Allow mail**, *allowed* too, and takes its state again when its window comes forward, once the token is read.
    With a sign-in code, a window's Teams says signed out for a moment, until it reads a token another window wrote:
    a check stopped in that moment is made again when the same account is back. While Email is off, the editor's
    sign-in asks for no mail even when it asks for its token quietly, so a grant taken back can't sign Teams out.
- **A company's own app:** it has mail if the company's admins approved mail for it. Nothing to ask.
- **A token file:** whatever the other tool's token carries. Sean's carries both.
- **A 403 when reading** shows in the Email view: "This Microsoft login can't read mail." **A 403 when sending** shows
  in the reply box: "This Microsoft login can't send mail." The text he wrote is kept.

**Sign Out** in Teams also deletes what Email keeps about the account *(my call, as Teams does for shared
machines)*: the emails that count, the clears, where the checks got to, the replies' records, and the copies agents
read (*What agents read*). So does signing in as another account. (His own rules, kept by account,
[note 611](611-needs-you.your-own-rule.md), and the counts, which hold no text, [note 610](610-needs-you.rules.md),
stay.) Every thread tab closes then too, those VS Code
brought back after a reload but hasn't shown yet included, and is forgotten, so none comes back after a reload or a
switch-on, since they hold that mailbox's mail; a thread's read begun under the earlier sign-in is dropped when it
ends *(my call, in the build)*. A check in flight then writes
nothing more: it is stopped before the wipe, and a check writes only while its sign-in is the current one and the
shared folder's `account.json` still names its account. Another window's Sign Out, or its sign-in as another
account, reaches this window through the folder (`account.json` gone, or naming another account), which then does
what its own Sign Out does: its check stops, its thread tabs close and its copies go *(my call, in the build)*. When
the folder names this window's sign-in again, because a window signed in again as that account, this window's
sign-in begins again, though its own Teams, still signed in, said nothing: it checks, and reads its thread tabs.
While the folder names no account, or another, it checks nothing, and never writes its own account back into the
folder or wipes the other's records *(my call, in the build)*. A
sign-in that is lost is not a Sign Out, and keeps it all, the tabs too: an expired login, or the token file's tool
signed out. The Email view shows **Sign in to Microsoft**, the clears are there when he is back, and the same account
signing in again reads the open tabs at once *(my call, in the build)*. The Connections page's Teams row stands for
Email's sign-in too; Email has no row of its own in the first version *(my call)*.

## What it looks like

### The icon and the badge

- **An envelope outline** in the Activity Bar, titled Email, after Teams *(my call)*.
- **The badge** counts the threads that need him *(Sean; one per thread, my call)*. There's no badge when none do.
  Since 1.1.50 those a small model is sure ask nothing of him don't count ([note 610](610-needs-you.rules.md)).
- **Its tooltip** names them, newest first *(Sean)*, at most three *(my call)*: "2 emails need you: Ben Carter: RE:
  Nightly job failed; Ana Silva: Budget numbers by Friday?" Past three it ends "and 2 more".

### The list

*(Replaced in the third version: the view is a page, not a tree, with three-line rows, Needs you as a section, the
folders under a picker and a search box; see [A flat list under a folder picker (the third
version)](#a-flat-list-under-a-folder-picker-the-third-version). What still holds of this section: newest first, a click
on a row, **Clear**, the words of Needs you's line, and what a failed check leaves.)*

Clicking the icon opens the Email view: **Needs you**, the emails that need him, newest first *(Sean)*, with his
folders below it and a search, while there is one, above it (*Folders and search*, below). It is a VS Code tree, as
the Explorer is, not a page *(Sean, to my recommendation: "continue")*, so its badge shows in every window from the
start (*What there is today*).

- **Each row is one line** *(Sean: the sender, the subject and the first lines; how they fit one line, my calls)*:
  the sender, then the subject and the start of the email, dimmer, cut where the view ends. Hovering shows the
  email's first lines and when it came.
- **Clicking a row** opens its thread in a tab.
- **Clear** is a button on each row, on hover *(Sean)*. Its tooltip: "Clear: done, or not for me" *(my call: one
  action for both)*. The row goes at once, and within seconds in Sean's other windows and editors (*Checking*).
- **Needs you's line** *(Sean, in the second version)*: Needs you is the first folder, open at first, and its own row
  carries the count and the last check, muted and smaller: "2 · Last checked 14:02", so a check that has stalled
  shows. Until a check has first worked it says "Checking…" ("2 · Checking…" when the folder already holds rows,
  another window's check), even while that first check is being tried again: no time can be named yet, and it is still
  checking *(my call, in the build)*. When nothing counts there is no count, and one row under it, "Nothing needs
  you.", once a check has worked. The line above the rows of the first version is gone.
- **The folders and the search** are in *Folders and search*, below: Outlook's six, his own, **More…**, and the
  search at the top.
- **In place of the rows** *(my calls)*, a line and a button: **Sign in to Microsoft** while signed out; **Allow
  mail** before mail is granted; **Switch Teams on**, with the line in *Signing in*, while Teams is off; the 403 line
  when the login can't read mail.
- **A check that fails** (offline, or Microsoft busy) leaves the badge and the rows as they were, with "Last checked
  14:02; retrying" on Needs you's line *(my call)*.

### The thread tab

One tab per thread *(Sean)*. One such tab is open at a time (a dirty draft keeps a second alive): so the tab's label
is the kind, **Email**, not this thread *(Sean, 2026-12-12: "the tab title as, for example, teams instead of [the chat's
name]" — the same call for Teams' conversation tab, labelled **Teams**)*. The subject, without the `RE:`, `FW:` or
`Fwd:` in front, in any case and however many there are *(my call)*, shows in the thread's own header, where the tab's
label used to carry it. Built on `tab-titles-by-kind`, merged locally into main in `df060c3c` and included in 1.1.40.
Jira's ticket tab and Confluence's page tab followed on 2026-12-13, labelled **Jira** and **Confluence** (the Jira
part's notes 410 and 420), built on works7 and merged locally into main in `b4e58fa0` and included in 1.1.42.

**After a reload** *(Sean, 2026-12-14: "how did i end up with 2 email tabs in the main window?")*: VS Code brings an
Email tab back with no page until it is shown, so opening a thread didn't close it, and clicking it later made two.
Opening a thread now closes those waiting Email tabs too, all but the new one in front, and forgets them, so none comes
back after the restore's wait. A tab opened again from the saved list closes nothing, as before. Built on works6 and
merged locally into main in `ae202e86` and included in 1.1.44. Teams' chat tab, and Jira's ticket and Confluence's page
tabs, had kept the bug: the same fix followed there on 2026-12-17 *(Sean: "why do we have 2 teams tabs in the main
window? didn't we say we want only one per kind?")*, built on works7 (note 310, "A chat tab"; note 410, "The ticket
tab"). At times the clean-up closed the new tab itself, so that a click on an email opened nothing: fixed in all four on
2026-12-23, on jira-folders, by listing the tabs to close before the new one opens (note 410, "The ticket tab").

**A draft in a waiting tab** *(2026-12-23; my calls, in the build)*. A draft must not go, but all a waiting tab tells is
its label, and all read **Email**. So while a page has a typed, unsent draft, its tab's label ends in a
character that shows as nothing (U+2060). VS Code keeps the label over a reload, as it does the draft: a waiting tab
with a draft stays, however many emails he opens, and the others close. Built on jira-folders, merged locally into main
in `2c53ae77` and included in 1.1.56.

- **While an open tab has a draft, no waiting tab closes:** the label follows the draft a moment later, so its own tab
  may look like one without.
- **A thread opened again from the list while its tab with a draft waits** has two tabs until he shows the waiting one.
  That one then takes the other's place. With a draft in both, the one already open stays and the other closes, its text
  with it: a known limit. So is a reply that failed in the one that gives way: the box with the draft doesn't show it,
  and it comes back, with its **Retry**, once the email is opened with an empty box.
- **From a version before the mark,** whose saved list alone tells which email had a draft: that draft's tab can't be
  told from the others left then, so none of those closes until it has been shown, or none of them is left. Meanwhile
  the label of a tab without a draft ends in another character that shows as nothing (U+2063), so what he opens since is
  told from those and closes as ever: with no tab at all closing until then, each reload left one more. Without any of
  this the update itself would have lost the draft.
- **Before,** each tab's saved entry kept whether its page had a draft, and while one with no page did, no waiting tab
  was closed. The third email he opened after a reload still closed the tab with the draft: opening the second had
  closed the first one's tab, which was taken for the one with the draft, as they read alike, and its entry went. A
  draft also went when he opened its own thread again from the list, or another before its page had loaded. Found in the
  review of the fix above, and fixed with it.
- **Checked** in a throwaway VS Code 1.148, with Email's own tabs and made-up mail. A draft typed before a reload was
  still there after three other emails, after its own thread was opened again, and after another was clicked before its
  page had loaded; on the code before, it was lost each time. One typed in 1.1.55, and left behind a file with a second
  Email tab, outlasted the update, five other emails and two more reloads, which left no more tabs; once it had been
  shown, the second tab closed as another email opened. With no Email tab open, 40 clicks of 40 opened their email; on
  the code before, 21 of 40. The label is drawn as wide with either character as without.

**After the extensions restart** *(2026-12-23, on Sean's "yes" to fixing it; how, my calls, in the build)*. VS Code's
**Restart Extensions**, which an update asks for, stops the extensions and starts them again, while the window and its
tabs stay. An Email tab went on showing its email, but nobody heard its page any more: VS Code gives Email a tab that
waits since a reload as it is shown, and never one left like this. Email took it for one that waits, and closed it as he
opened the next email, with the reply he had typed in it. Now the email comes back by itself about a second after the
restart: a new tab takes the old one's place, with what he has typed up to then. Built on restart-extensions, merged
locally into main in `3716f68b` and included in 1.1.57. The tabs of Teams, Jira and Confluence do the same since
2026-12-24, below, and a repo's tab and a workspace's since 2027-01-01, in a simpler way, as they hold no typed text
(note 520, [After the extensions restart](520-repo-tab.panel.md#restarted)).

- **How such a tab is known:** it has been in front of its column for a second, and Email has no page for it. One that
  waits is given its page about 0.1 s after Email's start in a window with all of Agentic Works, and within 0.25 s with
  VS Code held to one processor or two. A page that comes later still is taken all the same, and the new tab goes. With
  no sign-in yet, which the email is read with, the old tab stays until there is one.
- **What he typed** is in the old page alone. So each page also writes down what it holds (its thread, the unsent text,
  the switch, a Send that is out) in the window's `sessionStorage`, which Email's pages in one window share, the old one
  too. The new tab's first page reads it there. With nothing there, the new tab shows the thread the saved list has for
  the old one, unless the old one's label tells of a draft: that one is left as it is.
- **Each tab has a title of its own,** by which those words and its saved entry are found: **Email** and one or more of
  a third character that shows as nothing (U+2064), before the mark of a draft. **Email** alone is a tab of an earlier
  version, which gave all its tabs that title and wrote nothing down.
- **An email opened within that second** closes the old tab, unless there is unsent text in it. The label can't tell
  what he typed since the restart, so the tabs with no page now close once a page has said which of them hold any. It
  knows that of its own window's tabs by what their pages wrote down. But a window of its own has a `sessionStorage` of
  its own, and a quit empties each. So a page with unsent text also marks its tab's title, without the text, in
  `localStorage`: every window of VS Code reads that, and it outlasts a quit. The marks are kept under a word of the
  workspace's own, so another workspace's tabs aren't taken for these. They wouldn't do alone: a folder added to the
  workspace restarts the extensions too, and VS Code gives the workspace a new storage then, and so another word.
  Clicked twice at once, an email closes the old tab as one click does; in 1.1.57 that one stayed until the next email
  opened (found and fixed on 2026-12-24).
- **An email opened in another column** while the new tab is on its way calls that one off. The old tab is tried again
  after another second.
- **A tab behind another** comes back once he turns to it. Nothing opens over what he looks at, and the cursor stays
  where it is.
- **A Send pressed in the old page** went nowhere. The new one looks for it on the thread, as for any Send a page kept
  (*The reply box*), and says "Not sent" with the text kept. Until then its tab counts as one with a draft.
- **Known limits:**
  - At the change the reply box goes until the email has been read again, and the cursor isn't in it then: what he goes
    on typing is lost until he clicks in the box. With no connection the box comes once the email can be read, as after
    a window reload.
  - Where he had scrolled to is lost, and so are the web pictures he had let show. A pinned tab comes back unpinned.
  - With the extensions restarted again in the tenth of a second the change takes, an empty Email tab can stay in front
    of the old one, which comes back once he closes the empty one.
  - After a folder is added to the workspace, what he types in a tab that hasn't come back yet goes as another email
    opens, if that tab is in a window of its own, or VS Code has quit since.
  - With another folder opened in the same window, an Email tab that waits there can stay as others open, until he shows
    it: a tab of the folder before had the same title, and a reply in it.
  - Sign Out closes the tabs, but what their pages wrote down stays in the window's storage until the window closes.
  - On the update that brings this in, the old pages are an earlier version's and write nothing down. What he types
    between the restart and the change is lost, a Send pressed then looks sent and isn't, and a tab with a draft from
    before stays as it is until the window reloads. Two such tabs have the same title, so neither comes back: they stay
    until the next email opens, and one with a draft after that too. **Developer: Reload Window**, in place of
    **Restart Extensions**, has none of this.
  - The window has room for some five million characters of what these pages write down. What doesn't fit isn't written,
    and what was there for that tab goes, so that no older text comes back in its place. A tab whose text already didn't
    fit before the restart stays as it is after it, to copy the text from. One whose text doesn't fit only since then
    comes back without it.
- **Teams, Jira and Confluence** *(2026-12-24, on Sean's "yes" to fixing the same fault there; how, my calls, in the
  build)*. Their pages kept which chat, ticket or page they showed and nothing he typed, so a window reload lost that as
  well. They keep it now, and their tabs come back as an email's does, with the known limits above; so does Teams'
  Calendar, with the range it showed. What each kind's page keeps is in note 310, "A chat tab"; note 313, "The Calendar
  tab"; note 410, "The ticket tab"; and note 420, "The page tab". Built on restart-teams-jira, merged locally into main
  in `7d97cb24` and included in 1.1.58.
  - **What a tab needs for this** is in three files, of which each part has a copy, all alike (`test/itemTabs.test.js`):
    `src/savedTabs.js`, which tabs there are, and which was left; `src/itemTabs.js`, how one opens, comes back, and
    takes another's place; `media/keptPage.js`, what a page holds, written down. The tests run the same stories in each
    kind's own tabs (`test/oneTabPerKind.js`).
  - **On the update that brings this in** the old pages are an earlier version's, as Email's were. After **Restart
    Extensions** a tab with unsent text stays as it is, and a window reload loses that text, as it always did: he should
    send it or copy it first.
  - **Checked** in a throwaway VS Code 1.148, with all of Agentic Works and made-up services. A chat, a channel, a
    ticket, a page and the Calendar were each back within 1.3 s of the start, with what was typed before the restart,
    during it, or over two of them, and for the Calendar the range it showed: in front, beside a file with the cursor in
    it, in a window of its own, after a quit, after a folder was added, and behind a file once he turned to it. The text
    stayed as others were opened, and over a window reload. What was sent while nobody heard said "Not sent", and Retry
    sent it once; one that had arrived, its answer lost, wasn't sent again. A ticket's description and a page's text
    being edited, and changed there by somebody else meanwhile, came back with both. With the ticket or page refused,
    his text was there to copy. On the update from 1.1.57 an email came back with its reply, and a chat, ticket or page
    with a text typed was left as it is.
  - **Checked in a browser** too, in 1.151.1, with the extensions' process killed. It all went the same, but for a
    window of its own, a quit, a folder added and the update, which weren't tried there.
- **Not chosen:** only keeping the old tab from closing, with a line that asks him to reload the window. It would still
  look alive, and send nothing.
- **Checked** in a throwaway VS Code 1.148, with Email's own tabs and made-up mail, the extensions restarted by its own
  command. The email was back within 1.1 s of Email's start, with a reply typed before the restart, during it, or over
  two of them: in front, beside a file with the cursor in it, which kept the cursor, pinned, in a window of its own, and
  behind a file once he turned to it. The reply stayed as two more emails were opened, and over a window reload. It
  stayed too as another email opened in the main window while its own tab was in a window of its own, had come back
  after a quit and not been shown yet, or had been behind a file since a folder was added to the workspace. One sent
  while nobody heard said "Not sent", with its text. With the sign-in 20 s late, the old tab stayed until then, and the
  email came back with its reply. With another email clicked in the column beside during the change, it came back a
  second later. On an update from 1.1.56 the email came back, and a tab with a draft was left until a reload, which gave
  it back with its text. With the window reloaded in place of the restart, a tab with a draft had its text, and kept it
  as another email opened. With 1.1.56 put back for a while, the email he then had open came back after it, not the one
  from before. On the code before, a reply typed as the extensions restarted was lost as the next email opened. The
  label is drawn as wide with the characters of its title as without.
- **Checked in a browser** too, in 1.151.1. There VS Code asks for a window reload after an update instead, but when the
  extensions crash it starts them again by itself, and leaves an Email tab the same way. With their process killed, it
  all went the same. Not tried there: a window of its own, a quit, a folder added, a late sign-in, a change called off,
  and 1.1.56 put back for a while.

- **The messages** *(Sean)*, each with its sender, time, To and CC, and body. Oldest at the top and newest at the
  bottom, scrolled to the bottom, as the Teams tab is *(my call)*. They come from every folder but Drafts, so his own
  replies show *(my call)*; one in Deleted Items is marked "Deleted", and one in Junk Email "Junk", with its links as
  text, as Outlook turns them off (*In the thread tab*, below). The newest 300 show; past them, "Older emails of this
  thread are in Outlook." at the top, with **Open in Outlook** *(my calls, in the second version)*.
- **Bodies as they're written** *(Sean, 2026-12-14: "yes"; [As it's written](#as-its-written-2026-12-14), at the
  end)*. Each message shows only its own new part (Graph's `uniqueBody`), so the quoted thread is not repeated under
  every message. It shows in a light box of its own, with its tables, colours and the pictures sent with it, rebuilt
  with nothing that runs; its pictures on the web load only after his **Show pictures**. Until then bodies were
  Graph's text form *(my call)*, with no pictures: tables and colours were lost, and **Open in Outlook** showed the
  original. An email in Junk Email, and one with no HTML to show, still shows as text. The page's security policy lets
  in no picture but the part's own and the `data:` addresses the part makes, and runs only its own scripts *(my call,
  in the build)*.
- **Links stay links, shown by their text** *(my call)*: mail filters rewrite each address into a long one of their
  own, which would fill the message. In an email shown as it's written, a link is its own words or picture, with its
  address on hover *(my call, in the build, 2026-12-14)*. Clicking a link opens the address the email has, so a
  company's link checking still applies. Only an https address is a link, and only an https address opens; any other
  shows as text *(my call, in the build)*. The address goes to VS Code as a string, which it opens as it is. Given
  one as a Uri, as first built, it decoded the address's query and encoded it again: each link Outlook's Safe Links
  had wrapped came out with the `?` of the address inside it as `%253F`, and Microsoft answered "Bad Request" *(Sean,
  2026-12-09: "clicking the link shows bad reqeuest"; fixed the same day, merged locally into main in `e69c5ac` and
  included in 1.1.38)*. **Open in Outlook** and a draft's row open their links the same way, a `%2B` in an email's id
  having come out a `+`. Since 2026-12-17 a plain click on a link to a ticket or a Confluence page of the Jira part's
  site, inside Safe Links or not, opens it in the Jira part instead, by the address inside the wrapper, and a ticket key
  of a project the Jira part knows is a link in a body, as it's written or as text, but not in a junk email's. A
  Ctrl/Cmd-click, any other link, and one the Jira part can't open go to the browser as above, wrapper and all
  *(Sean, 2026-12-17: "every place"; [note 411](411-jira.links.md); built on links-to-jira)*.
- **A picture's address is left out** of an email shown as text *(Sean, 2026-12-10, of a tracking picture's
  `[https://…]` in an email: "what is this?", then "yes" to its being hidden, a picture that is a link keeping its
  link)*. Graph's text form writes a picture as its address in square brackets: `[https://…]`, `[http://…]`, or
  `[cid:…]` for one sent with the email. A picture alone on its line goes with its line, one that is a link shows as a
  link named **Picture**, and one inside a line goes with the spaces after it *(my calls)*. Other words in brackets,
  such as an alert's `[FIRING:1]`, stay. The copies for agents keep the text as Graph gives it *(built 2026-12-10 on
  works3, merged locally into main in `5c5f0fb` and included in 1.1.38)*. An email shown as it's written has its
  pictures in their place (*As it's written*).
- **Attachments** are listed by name and size, and open only in Outlook *(my call)*. Inline ones, the pictures in a
  message's body such as a logo, are not listed *(my call, in the build)*; since 2026-12-14 they show in the body
  itself (*As it's written*).
- **At the top** *(Sean)*: **Open in Outlook**, which opens the newest message in Outlook on the web, and **Clear**,
  while the thread counts. (Since 2026-12-26, while the thread has a row in Needs you:
  [note 613](613-needs-you.rule-switches.md).)
- **The reply box** under the messages (below).
- **The footer**, pinned at the bottom with **Ask**, an icon since 2026-12-28, and a message's own **Ask** (*Asking
  Claude*) *(Sean)*.
- **New messages on the thread** show at the next check while the tab is open *(my call)*: each check that works
  reads the open threads again.
- **A thread that can't be read** when its tab opens says "Couldn't read this thread.", and is read again after the
  next check; a later read that fails keeps what the tab shows *(my call, in the build)*. A tab with no sign-in to
  read with yet (one brought back after a reload, before the sign-in is) says nothing, and reads once there is one
  *(my call, in the build)*.
- **Tabs come back** after a reload, and after Email is switched off and on, by note 101's rules for parts; not after
  Sign Out or a sign-in as another account (*Signing in*). A tab VS Code brings back after a reload opens only on the
  mailbox the folder keeps then: each page keeps whose mailbox it showed, and one of another account's, or of none
  since a Sign Out, closes and is forgotten; a page kept before pages kept this counts as another account's *(my
  call, in the build)*.

### The reply box

*(Sean)*: Reply all by default, with a switch to Reply (the sender only). It replies to the thread's newest email
from a person, with the thread quoted below, as Outlook does. Plain text, like the Teams box, with no attachments and
no forwarding. A reply clears the thread.

**From a person** *(my recommendation; Sean: "continue")*: the newest message that check 3 doesn't call automated,
his own included. On an alert's thread the newest message can be the alerting system's own, and Reply all to it would
go to its sender and its lists. A thread from the list has one, the email that made it count; if none is left (it
was deleted, say), the box gives way to "There is no email from a person on this thread to reply to." and **Open in
Outlook** *(my call)*.

*(my calls)*:

- **Above the box: the message it answers, and who the reply goes to.** For example, "Replying to Ben Carter's email
  of 14:01 · To: Ben Carter, Ana Silva, +2 · CC: Kim Lee", with the addresses on hover. The line changes with the
  switch. The people are worked out as Microsoft will: Reply goes to the sender, or to the message's Reply-To when it
  has one; Reply all adds everyone in To and CC, without him. Whether they match Microsoft's own result is among the
  live checks still to do (*Checked against his Inbox*).
- **The reply answers the message that line named when he pressed Send**, and a Retry answers the same one. If a
  newer email from a person comes on the thread while he writes, the line changes to it, and says so, before he
  sends. His own newer email, sent from elsewhere, changes the line without calling it newer, since he knows of it;
  and once a reply from the box has gone, nothing is newer than what it answered *(my call, in the build)*.
- **When the message it answers is his own**, only Reply all is offered: it goes to the people he wrote to, as in
  Outlook. Reply would send it to himself. The line reads "Replying to your email of 14:01 · To: …" *(my call, in
  the build)*.
- **Ctrl+Enter or Send sends; Enter starts a new line.** An email often has several lines, and a half-written one
  going to five people is worse than a chat line. Ctrl+Enter is Outlook's own shortcut; on a Mac, Cmd+Enter sends
  too.
- **The text goes as simple HTML**, made the way the Teams box makes it (`textToHtml`): the text escaped, with its
  line breaks.
- **While it sends**, the box is locked. Once sent, the box empties, the thread stops counting at once, and the reply
  shows in the thread at the next read. What stops counting is what came before the reply began: an email that came
  after it counts on its own *(my call, in the build)*.
- **A clear refusal** (a 400, a 403, or any other 4xx but a 429) keeps the text and says why. So does a sign-in found
  lost as it sends, which posted nothing: "Not sent: sign in to Microsoft again." *(my call, in the build)*. So does
  a sign-in that gives no token within the POST's 30 seconds, which posted nothing either, and never will, even if
  the token comes later: "Not sent: couldn't reach Microsoft. Try again in a minute." *(my call, in the build)*.
- **A Send to an email that has left the thread** since the page showed it (deleted in Outlook, say) posts nothing,
  and says "Not sent: that email is no longer in this thread.", with the text kept; the box then answers what the
  thread holds now *(my call, in the build)*. One deleted since (in Deleted Items, as the last read says) says "Not
  sent: that email was deleted." instead; the box never answers a deleted email *(my call, in the second version)*.
- **When the outcome is unknown** (a timeout, the network, or a server error, since 2026-12-27 a 503 too), it works
  as the Teams box does (`parts/teams/src/sender.js`). Before Retry is offered, it looks for this reply on the
  thread: a message from him, sent since the reply began (by the time at Microsoft, *Whose time it is*, less 5
  seconds), whose text is the reply's, or begins with it, since Outlook or a rule may add a signature after it. The
  two are compared without their links' addresses (the `<url>` of Graph's text form), and with their spaces and line
  endings made one *(my call, in the build)*. A reply that is nothing but addresses he typed in `<>` is compared with
  them in *(2026-12-27)*: it was never found.
  - Microsoft takes a reply before it is in Sent Items, so the look tries every 15 seconds until 2 minutes after the
    outcome turned unknown, its last try at the end of them, with "Checking whether it went…" under the box.
  - Found: it went. The box empties and the thread stops counting, as for any reply sent.
  - Not found: "Not sent", with **Retry**.
  - A Retry looks again first, and sends nothing if it can't look: "Not sent (could not check whether the first try
    went out)", with **Retry**. It posts only when that look, begun 2 minutes or more after the attempt's POST left,
    found nothing (*Replying*). So a Retry doesn't double a reply that is on the thread. One that Microsoft shows
    only more than 2 minutes after its POST left could still go twice (*Known limits*).
  - **A 429 is tried once more after its Retry-After**, as in Teams, when that is a minute or less: Microsoft did
    nothing with the reply. A longer one says "Not sent: Microsoft is busy. Try again in a minute.", with the text
    kept *(my call, in the build)*.
  - **After a 503 it looks first** *(2026-12-27; Sean agreed to the wait, the rest is my call)*. A 503 can come from a
    server in front of the mailbox that never heard how the reply ended, with the reply on its way by then. It was
    posted again after its Retry-After all the same, so a reply could go twice. Now it is looked for as above.
    - Found: it went, and nothing more is posted.
    - Not there at the end of the 2 minutes: it is posted once more by itself, as the next attempt. When that one's
      outcome is unknown too, it is looked for again, and then Retry is offered.
    - The last look couldn't read the thread, or Microsoft asked for more than the 2 minutes: nothing more is posted
      by itself, and Retry is offered.

    So a reply that met a 503 and didn't go is sent 2 minutes later; before, it took its Retry-After, or 5 seconds.
  - **It goes on though its tab closes** *(2026-12-27, my call)*. Opening another email closes this one's tab, and the
    look ended with it: after a 503 the reply would have stayed unsent, with nobody told. Now the window goes on to
    the end, the second post too. One that Microsoft refuses after its tab closed isn't marked refused, as no tab
    would be offered its words then: it stays out, and its thread, opened again, offers Retry with them at once.
    Since 2026-12-29 that goes for one refused while its tab is out of view too.
  - **One that fails out of his sight is told in a notice** *(2026-12-29; Sean agreed to a notice with an Open
    button, the rest is my call; built on the branch `quiet-failures`, from local main at `2a811ba6a`, merged locally
    into main in `1f6f2112` and included in 1.1.63)*. Until then nothing said so. "Your reply to the email "Nightly
    job failed" wasn't sent: Microsoft is busy. Try again in a minute. Its text is kept.", or "Couldn't check whether
    your reply to the email "Nightly job failed" went out. Its text is kept." **Open** shows the email, whose box
    offers Retry with the words.
    - Its tab is closed, or out of view behind another, where the next email he opens closes it. A tab in view says it
      itself, and no notice shows.
    - It is an error's notice, which stays until he answers it: VS Code takes the others away after 10 to 15 seconds.
    - It shows in the window he sent the reply in, once nothing more is done for it there: Microsoft refused it, its 2
      minutes are over, or a sign-in lost or made anew called the look off. A tab out of view looks on with the new
      sign-in, so the notice waits for how that goes.
    - None shows when another window has taken the reply on since.
    - Open does nothing once he has signed out, or in as somebody else: the email is another mailbox's then.
    - VS Code makes a link of `[words](address)` in a notice, one that runs a command too, and a subject is other
      people's words: a sign that doesn't show parts the brackets.
- **A Send of other words while a reply on the thread is still out** (another window's, say) looks for that reply
  first: found, it went, and these are sent; not found within its 2 minutes, "Not sent: an earlier reply on this
  thread is still unclear.", with his text kept; not found after them, that reply counts as not sent, and these go
  in its place *(my call, in the build)*. **The same words** as a reply still out are that reply, and the box follows
  it; the same words within 10 minutes of a reply that went are taken for it, and the box empties with nothing
  posted *(my call, in the build)*, unless the box now answers a message from someone else that came after that
  reply began: then they are a new reply to it, and they go *(my call, in the build)*.
- **Unsent text is kept** with the tab, so a reload doesn't lose it. So is a Send that is out, with when it was
  pressed: after a reload, or in a tab opened again, it is answered from the reply's record, or looked for on the
  thread when the record is gone, before Send is offered again, so a reload can't double it either *(my call, in
  the build)*. A kept Send that isn't the reply the tab is busy with then (another window's, taken up meanwhile) is
  looked for on the thread on its own, and that reply is left alone: found, it went; not found, "Not sent" with its
  text kept; a look that can't be made offers Retry, which looks again *(my call, in the build)*.
- **In another window**, a tab on the same thread shows a reply that is out, and how it ends. Its box takes the
  reply up only when it is empty or holds those very words; what he is writing there is left alone *(my call, in the
  build)*.

### Asking Claude

As in the Teams tab ([note 224](224-tab.open-chat.md)) *(Sean)*.

- **The footer's Ask**, since 2026-12-28 the icon a new chat would open with (note 224, *The button is an icon*),
  opens the thread's one Claude chat, found by the thread's id. If there's none, it makes one,
  its box empty and nothing sent (until 2026-12-22 it held TL;DR, unsent). The tab hands the click to the Email part,
  which calls `perch.openItemChat`, as the Teams part does for its tabs, with *(my calls on the values)*:
  - **key** `email:<conversation id>`, as Microsoft gives it: the id is case-sensitive, so it is not lower-cased;
  - **name** the subject as the tab's title has it, shortened by note 224's rule (24 characters, cut at a word, `…`);
  - **tooltip** the subject and the people on the thread;
  - **about**, as the Teams part's: "This chat is about the email thread Nightly job failed (conversation id AAQkAD…,
    newest message id AAMkAD…)." The ids let Claude read the thread with the ms365 tools. The sentence is not shown
    in the message's bubble, so long ids cost nothing there;
  - **tldr**, since 1.1.47: the thread's TL;DR made ahead, when it has one, which the chat shows at its end
    ([note 630](630-needs-you.ready-ahead.md)).
- **A row's Ask**, since 2027-01-01, opens the same chat from the side bar, without the thread's tab
  ([note 224](224-tab.open-chat.md#from-a-row-of-a-side-bar)). A row knows its own email alone. So the **about** of a
  chat made from it names that email, "message id AAMkAD…", and not the newest; and its **tooltip** has the name on the
  row, not all the people on the thread *(my calls)*.
- **A message's Ask** sits on the message's hover, at its top right *(Sean; the place, my call)*, and since 2026-12-14
  also shows once a finger has tapped the message, until a tap elsewhere (note 101, *Buttons a finger can reach*). It
  opens the same chat and puts a line naming the message in its box *(my call on the wording)*:
  - "About Ben Carter's email at 14:01: ", today's without its date, else "of Dec 5, 14:01";
  - "About my email at 14:01: " for his own.

  The line leaves the message's id out *(my call)*: Microsoft's ids are about 150 characters, and the line is seen
  in the box. Claude finds the message by its sender and time in the thread's copy, or with the ms365 tools.
- **The tooltips** *(my calls, by note 224's pattern)*: "Open this email thread's Claude chat" on the footer, and
  "Ask about this email in this thread's Claude chat" on a message.
- **Everything else is note 224's**, through `perch.openItemChat` with `fill`. That covers a chat open in another
  window (shown here; where that window can't share it, the line goes on the clipboard, and the message says so), a
  chat being made, the footer's note, and the Ask showing only while the Agents part's command is there: looked for as
  a tab opens, then every 5 seconds up to 12 times. Here the Ask shows only once the thread has been read, since it
  names what was read *(my call, in the build)*.

### What agents read

*(my calls)*, made as the Teams part's copies are, in a folder of their own as the Repos part's pages are (Teams'
are in `~/.cache/agentic-works/copies/teams`, Repos' in `copies/repos`):

- **A copy of each thread** opened in a tab, in `~/.cache/agentic-works/copies/email/threads/<subject> <shortId>.email`.
  `shortId` is 6 hex characters of a hash of the conversation id. The subject is cut at 80 characters, counted as
  they show, so an emoji at the cut is never halved *(my call, in the build)*. The copy is rewritten when the thread
  changes and keeps the newest 300 messages, as Teams' copies do. Since 1.1.42 what the secret rules find in it is
  hidden, and it goes when the last tab showing the thread closes, in any window ([note 721](721-secrets.copies.md)).
  Its header:

  ```
  # Email thread: Nightly job failed
  # conversation id: AAQkAD…
  # people: Ben Carter <ben@example.com>, Ana Silva <ana@example.com>, …
  ```

  Then each message, oldest first: `## Ben Carter, Dec 5 14:01`, with ` (deleted)` or ` (junk)` after the time for an
  email in Deleted Items or Junk Email (or a folder inside either) *(my call, in the second version)*, then `id:`, `To:`
  and `CC:` lines, then its text, each line indented two spaces, as Teams' copies do, so no line of a message can pass
  for a header *(my call, in the build)*.
- **`current.email`**, at the top of `~/.cache/agentic-works/`: the copy of the thread last brought to the front, with a
  `# Brought to the front:` line, as `current.teams` has.
- **`needs-you.email`**, in the same folder *(2026-12-17, [note 630](630-needs-you.ready-ahead.md))*: the threads in
  Needs you now, each with its TL;DR made ahead, which a copy's header carries too (*A TL;DR ahead (2026-12-17)*, in
  the third version). From 1.1.50 until 2026-12-31 those in *Not for you* followed them
  ([note 610](610-needs-you.rules.md)).
- **The files** are mode 600, in folders of mode 700.
- **The setting `email.agentFiles`** (on by default) turns them off, which deletes them, as `teams.agentFiles` does.
  Turned on again, the open threads are copied at once *(my call, in the build)*.
- **Deleted** at Sign Out, at a sign-in as another account, and when Email is switched off
  ([note 250](250-skills.agent-instructions.md), *A part switched off*). Uninstalling deletes `current.email` and
  `needs-you.email`, as it does the other parts' (`src/uninstall.js`).
- **A thread tab in front** is named to Claude by its copy, as a Teams conversation is: the Agents part's list of
  item tabs (`WEBVIEW_FILES` in `parts/agents/src/extension.js`) gains the thread tab, labelled "Email thread", with
  a command of the Email part's, `pigeon.activeThreadFile`, that names the tab's copy. The tab tells the Agents part
  when its copy changes (`perch.frontChanged`), as Jira's and Repos' tabs do.
- **Read without asking:** the Agents part's list of the copies a Claude tab may read without asking
  (`parts/agents/src/permissions.js`) gains `~/.cache/agentic-works/copies/email`, and `current.email` at the top
  of `~/.cache/agentic-works` (an older version's place is `~/.cache/agentic-works/email`); since 1.1.47
  `needs-you.email` there too.
- **The items skill** (`skills/agentic-works-items`) gets a row for an email thread, `current.email`, and Email in
  its list of parts to open. Its words are "this email", "the email" and "this mail". Not "the thread": Sean's own
  instructions give that to Teams.

## How it works

### The parts

| What | Where | Role |
|---|---|---|
| Services between parts | Agentic Works, `src/` | new: each part's `activate` can offer a service and use one |
| Microsoft sign-in | the Teams part | offers it; gains the mail step |
| Email | the Email part, new, `parts/email` | checks, the badge, the list, the tabs, the reply, the copies |
| Open chat | the Agents part | `perch.openItemChat`, unchanged; the thread tab in its list of item tabs |
| Uninstall | Agentic Works, `src/uninstall.js` | deletes `current.email` too, and `needs-you.email` |
| The icon's place | the installer | `email` after Teams ([note 810](810-install.installer.md)) |
| The item in front | the items skill, `skills/agentic-works-items` | an email thread's copy, and its words |

Names *(my calls)*:

- **The part** is `email`: switch `agenticWorks.email.enabled`, title "Email", folder `parts/email`, settings
  `email.*`.
- **Its ids** are `pigeon` (view container, views, commands, webview types, context keys, state keys), a bird
  like the other parts' ids. VS Code shares those ids among all extensions, and a word as plain as `email` could
  clash with another's. As built: the container `pigeon`, the view `pigeon.list` (and, since the third version, the
  hidden `pigeon.badge`, which carries the badge), the tab's webview type `pigeon.thread`, the context key
  `pigeon.state`, and the open tabs kept under `pigeon.openTabs.v1`.

As built, file by file (the part's own page is [parts/email/README.md](../../parts/email/README.md)):

- **Agentic Works:** `src/services.js`, the services; `src/parts.js` and `src/extension.js` give each part's context
  its `services`, and take back a stopped or failed part's offers. `scripts/build-manifest.js` takes a part's
  `viewsWelcome`, gated by its switch as views are; no part has one since the third version.
- **The Teams part:** `src/signInService.js`, the `microsoftSignIn` service; the mail step in `src/auth.js`,
  `editorAuth.js`, `deviceCode.js` and `extension.js`.
- **The Email part,** in `parts/email/src`: `extension.js` (the view's state, the commands, a checker for each
  sign-in, when checks run, the list, the tabs and the copies); `viewState.js`; `rules.js` (checks 2 and 3, and
  subjects without their prefixes); `graph.js` and `mail.js` (Microsoft Graph); `store.js` (the shared folder);
  `checker.js` (one check) and `poller.js` (when checks run); `list.js` and `time.js` (the view); `folders.js` (the
  folders and the search, as a model the view shows), `pager.js` (threads from pages of emails) and `serial.js` (one
  read at a time, shared by the folders and the thread tabs); `thread.js`, `text.js` and `pictures.js`, with the page
  in `media/thread.js`, `media/thread.css`, `media/emailHtml.js` and `media/emailHtml.css` (the tabs; an email as it's
  written, since 2026-12-14: *As it's written*); `reply.js` and `html.js` (the reply); `ask.js`; `copies.js`,
  `frontTime.js` and `front.js` (what agents read). `graph.js`, `poller.js`, `html.js` and `frontTime.js` are copies of
  the Teams part's, `graph.js` cut to what Email calls: no part loads another's files. The tests are in
  `parts/email/test`. Since then: `sidebar.js`, with its page in `media/list.js` and `media/list.css` (the view, *A flat
  list under a folder picker*); `htmlTree.js` and `htmlTreeWorker.js` (an email's HTML, *As it's written*); `addRule.js`
  ([note 611](611-needs-you.your-own-rule.md)); and, the same file in each part that has it, `savedTabs.js`,
  `itemTabs.js` and `media/keptPage.js` (the open tabs, *The thread tab*: *After the extensions restart*),
  `serverClock.js` (the time at Microsoft, *Whose time it is*), `faces.js` ([note 330](330-people.photos.md)),
  `jiraLinks.js` ([note 411](411-jira.links.md)), `chatIcon.js` ([note 224](224-tab.open-chat.md)), `ahead.js`
  ([note 630](630-needs-you.ready-ahead.md)), `counts.js`
  ([note 610](610-needs-you.rules.md)), `secretCheck.js`, `secretHide.js` and `copiesOpen.js`
  ([note 721](721-secrets.copies.md)), and `sideBarTell.js` ([note 101](101-agentic-works.md)).
- **The Agents part:** the thread tab in `WEBVIEW_FILES` (`src/extension.js`), and the copies read without asking
  (`src/permissions.js`).

### Checking

*(my calls)*:

- **How often:** every 2 minutes while a window is focused, every 8 when not (Teams' factor of 4), within Sean's
  "every few minutes".
- **One check at a time**, with the Teams poller's backoff for a 429, any 5xx, a timeout and offline: Microsoft's
  Retry-After when it gives one, else 5 seconds, doubling to 5 minutes.
- **Each window checks**, as each window's Teams part does, but skips a check when another window checked less
  than a minute before; the folder's watch brings it that result (*Settled while planning*). **Email: Check Now**,
  and **Try again** under the can't-read line, check all the same: the minute's skip is only for the checks that
  come round by themselves *(my call, in the build)*.
- **What Email keeps is shared by every window and every editor on the machine**: the emails that count, the clears,
  where the checks got to, and the replies out (*Replying*). It is in files in one folder,
  `~/.config/agentic-works/email/` (mode 700, files 600), not in VS Code's global state, which each editor keeps
  apart. So a clear holds wherever Sean has Agentic Works: his own VS Code, Agentic Works' own VS Code, code-server.
  Since then it also keeps his rules there ([note 611](611-needs-you.your-own-rule.md)), the counts
  ([note 610](610-needs-you.rules.md)), and which window is making a TL;DR ([note 630](630-needs-you.ready-ahead.md)).
  - **One record per email**, so two windows writing at once never write over each other's, as note 224 found with
    one shared key.
  - **The windows watch the folder**, so a clear shows in the others within seconds.
- **What a check reads:**
  - what is new in the Inbox, and what has left it, since the last check (Microsoft Graph's delta query on the
    Inbox reports both);
  - for what is new: checks 2 and 3, with the headers read only for the emails that pass the cheaper parts. An
    email whose headers Microsoft won't give (a 403, or a 404 for one gone since) is judged as having none, so it
    can't hold up every check after it *(my call, in the build)*;
  - his Sent Items since the last check, and since its arrival for an email that starts counting, for check 4.

  A check with little new reads a few dozen messages at most.
- **The first start** asks the delta query for the last 7 days.
- **From when on it reads** goes by the time at Microsoft (*Whose time it is*).

### Replying

The reply is Microsoft Graph's reply all, or reply, on the newest message, with his text as its comment *(my call)*.
Microsoft works out who it goes to, adds `RE:`, quotes the thread below and keeps it in the conversation. `Mail.Send`
is enough for it.

**Never twice, in one window or in several.** A reply can be sent from a tab in any window on the machine, and every
window's tab on the thread shows it, so the windows agree on it through the shared folder:

- **One record for each thread's reply**, beside the emails' records *(my call, in the build)*. It names the reply
  (the id its page gave the Send, kept across Retries), its text, the message it answers, Reply all or Reply, when it
  began, its attempt (1 for the Send, one more for each later post of it), and the attempt's time: when its POST
  left, moved on when its outcome turned unknown; once it has ended, how (sent, or refused) and when. An ended record
  stays 10 minutes, so every window's tab learns how it ended.
- **The record changes only under its lock** *(my call, in the build)*. A window takes the lock by making its file,
  which only one window can do; it reads the record, writes what it decides, and lets go, waiting for nothing in
  between, so it holds the lock for a moment. A lock older than 10 seconds was left by a window that died holding
  it, and is taken away. A step that finds the lock held tries again, up to 5 more times 20 ms apart, before it
  counts as not taken *(my call, in the build)*; a Send not taken says "Not sent", with its text kept.
- **Every post follows a step won under the lock**, one that made the record, or moved it on from the very attempt
  the try knew to the next *(my call, in the build)*. Two windows can never both win the same step, so no attempt is
  posted twice.
- **An unclear attempt is replaced only after its 2 minutes** *(my call, in the build)*. A Retry, or a Send of other
  words taking over, posts only when a look begun 2 minutes or more after the attempt's time found nothing, as the
  record says under the lock. The window that posts sets the attempt's time while the attempt is still its own: just
  before each POST leaves, with the token in hand (a 401's second POST too), when its outcome turns unknown, and
  before its second post after a 429 or a 503. So **a POST's 2 minutes count from when it leaves**, not from when it
  began to wait for its token; the wait for the token is inside the POST's 30 seconds, and a token that comes later
  posts nothing *(my call, in the build)*. A look goes on while the record's 2 minutes run, their end read again at
  each round, and its last try is at their end. A window that no longer owns its attempt never posts again, and
  follows the record: a POST whose attempt was settled or moved on, or whose step under the lock wasn't taken, never
  leaves, and its tab answers from the record with no error of its own *(my call, in the build)*. Any window that
  finds the reply on the thread marks it sent; only the window that posted it marks a refusal.
- **The second post after a 503 keeps to the same rule** *(2026-12-27)*: the window that posted takes the next attempt
  only while the attempt is still its own, and only once a look begun at the end of the attempt's 2 minutes found
  nothing. A look cut off before then (the record moved on, the sign-in changed) says nothing of whether the reply
  went, so nothing is posted after it.
- **A tab never guesses** *(my call, in the build)*. After every look, and at every change in the folder, it answers
  from the record. Without a sign-in it never says "Not sent" for an unclear reply: it keeps what it shows, and looks
  once signed in again. A Retry whose record is gone, or is another reply's, looks for its text on the thread since
  the reply began: found, it went; not found, it is a Send of that text; can't look, "Not sent (could not check
  whether the first try went out)", with **Retry**. The page keeps the Send it has out (its id, its text and when it
  was pressed) in the tab's state, and reports it when it loads again; it is answered from the record or, when the
  record is gone or is another reply's, with that same look, where not found is "Not sent", with the text kept.
- **A Send never posts what is out or lately sent** *(my call, in the build)*. A Send with the record's own id (a
  double press, a page reloaded as it sent) follows the record. One in the same words as a reply still out follows
  that reply. One in the same words as a reply that went in the last 10 minutes is answered as sent, and nothing is
  posted, unless it answers a message from someone else (none of his addresses) received after that reply began:
  then it is posted. The message that reply answered never counts so *(my call, in the build)*, though the record can
  say the reply began before it: this computer's clock was set back just before the Send (*Whose time it is*). One in
  other words while a reply is out looks for it once, as *The reply box* says; if the record has moved on meanwhile, it
  is "Not sent: an earlier reply on this thread is still unclear.", and nothing is posted.

### Whose time it is

*(2026-12-27, my calls)*

A computer's clock can be minutes off, and an email carries Microsoft's time. So **what is set against an email's time,
or says from when on to read, goes by the time at Microsoft**. It is read from the `Date` of each of its answers
(`src/serverClock.js`, the same file as in the Teams part, [note 310](310-teams.design.md#sending), and the Jira part,
[note 621](621-needs-you.jira.md#checking-my-calls)). A clock that is right is left as it is. For one that isn't, or is
changed, the time is right from the next answer on: never late, and early by a second or so.

- **By the time at Microsoft:**
  - a reply's record, and so the look for the reply, its 2 minutes and the 10 minutes its outcome stays (*Replying*);
  - which emails a reply he sent clears, and whether an email came after that reply began;
  - from when on a check reads: the first start's 7 days, the read after a delta link has expired, and Sent Items;
  - the day's CC count ([note 610](610-needs-you.rules.md)), and a rule's start
    ([note 611](611-needs-you.your-own-rule.md#at-a-check));
  - when he pressed the Send that a page keeps. The page can be on another computer, such as a tablet, so each post of
    its thread tells it the time at Microsoft.
- **By this computer's:**
  - when the last check was made, for the line he reads and the minute's skip;
  - the days and times he reads, the counts' days, and the times in the copies;
  - what is set against a file's own time, as the disk dates it: a lock, a claim, a photo kept.
- **`check.json` has one of each:** `lastChecked`, by this computer's clock, and `sentUntil`, by the time at Microsoft,
  taken once the Inbox is read and before Sent Items is. The two were one time until now. The file has no new field, so
  a window still on an older version reads it as before.
- **A look began no later than its answer came.** A clock set forward since Microsoft's last answer is found out only by
  the next one, which can be the look's own. Else the 2 minutes could seem over too soon, and a Retry, or other words,
  would go while the reply was still on its way.
- **A check's time that is still to come says nothing:** a clock that was ahead wrote it. Sent Items is then read from
  the arrival of each email that counts, an expired delta link's read goes 7 days back, and no check is skipped for one
  made more than a minute later than now.

## Flows

A check; signing in for it; and what the Email view shows when it can't run (in the first version's words; the page's,
with no line on a company's own app, are in *Signing in*):

```
 Sean                         Email part (pigeon)             Teams part (chirp)          Microsoft (sign-in, Graph)
   |                                   |                               |                             |
   |                                   | [every 2 min; 8 unfocused]    |                             |
   |                                   |-- a mail token, through ----->|                             |
   |                                   |   Agentic Works' services     |                             |
   |                                   |                               | [signed in, mail allowed]   |
   |                                   |<-- token ---------------------|                             |
   |                                   |-- his addresses (once per sign-in) ------------------------>|
   |                                   |-- Inbox: new and gone since the last check (delta;          |
   |                                   |   the first start: the last 7 days) ----------------------->|
   |                                   |<-- new messages; ids that left the Inbox -------------------|
   |                                   |-- headers of new ones that pass checks 2 and 3 so far ----->|
   |                                   |<-- headers -------------------------------------------------|
   |                                   |-- Sent Items since the last check (check 4) --------------->|
   |                                   |<-- his messages: conversations and times -------------------|
   |                                   |-- drops what left, was answered or was cleared;             |
   |                                   |   one record per email, in the shared folder                |
   |                                   |-- open threads: anything new? ----------------------------->|
   |                                   |-- their tabs and copies brought up to date                  |
   |<-- badge 2, tooltip, list --------|                               |                             |
   |                                   |                               |                             |
   |                                   |                               | [own app; mail not allowed] |
   |                                   |<-- no mail permission --------|                             |
   |<-- no badge; Allow mail ----------|                               |                             |
   |-- Allow mail -------------------->|-- ask for mail -------------->|-- asks, as at sign-in ----->|
   |                                   |                               | [allowed]                   |
   |                                   |<-- token; the check runs -----|                             |
   |                                   |                               | [refused, or an admin       |
   |                                   |                               |  must approve]              |
   |                                   |<-- refused -------------------|                             |
   |<-- "Mail wasn't allowed." --------|                               |                             |
   |    Try again; a line on a         |                               |                             |
   |    company's own app              |                               |                             |
   |                                   |                               |                             |
   |                                   |                               | [the sign-in lost]          |
   |                                   |<-- signed out ----------------|                             |
   |<-- no badge; Sign in -------------|   (all it keeps, kept)        |                             |
   |                                   |                               | [Sign Out, or another       |
   |                                   |                               |  account]                   |
   |                                   |<-- signed out, to forget -----|                             |
   |                                   |-- deletes all it keeps        |                             |
   |<-- no badge; Sign in -------------|                               |                             |
   |                                   |                               |                             |
   |                                   | [Teams switched off]          |                             |
   |<-- no badge; Switch Teams on -----|                               |                             |
   |                                   | [403 reading the Inbox]       |                             |
   |<-- no badge; can't read mail -----|                               |                             |
   |                                   | [offline, 429, 5xx]           |                             |
   |                                   |-- backs off: 5 s, doubling to 5 min                         |
   |<-- badge, list kept; "retrying" --|                               |                             |
```

Opening a thread and replying, with the outcome unknown, and a reload while a reply is out (since 2026-12-14 the emails'
HTML is read too, after their text: *As it's written*):

```
 Sean          Thread tab (webview)             Email part (pigeon)                  Microsoft Graph
   |                     |                               |                                   |
   |-- clicks a row in the Email view ------------------>|                                   |
   |                     |                               |-- the thread, every folder but    |
   |                     |                               |   Drafts, the newest 300 -------->|
   |                     |                               |<-- messages, as text -------------|
   |                     |<-- the thread; its copy and --|                                   |
   |                     |    current.email written      |                                   |
   |-- types; Reply all; |                               |                                   |
   |   Ctrl+Enter ------>|-- send {text, all, the        |                                   |
   |                     |   message named, its id} ---->|-- the reply's record, under its   |
   |                     | [box locked; the Send kept    |   lock: made, attempt 1           |
   |                     |  in the tab's state]          |-- reply all on that message, the  |
   |                     |                               |   text as its comment (a mail     |
   |                     |                               |   token, as in a check; with it,  |
   |                     |                               |   the attempt's time set under    |
   |                     |                               |   the lock while it is its own,   |
   |                     |                               |   all within 30 s) -------------->|
   |                     |                               | [accepted]                        |
   |                     |<-- sent: box emptied ---------|-- marked sent; the thread stops   |
   |                     |                               |   counting                        |
   |                     |                               | [429: once more after its         |
   |                     |                               |  Retry-After, if a minute or      |
   |                     |                               |  less, as attempt 2]              |
   |                     |                               | [400, 403, no token: refused]     |
   |                     |<-- why; the text kept --------|                                   |
   |                     |                               | [timeout, offline, 5xx]           |
   |                     |<-- "Checking whether ---------|-- on the thread: from him, since  |
   |                     |    it went…"                  |   the reply began, the same text? |
   |                     |                               |   (every 15 s, for 2 min) ------->|
   |                     |                               | [found]                           |
   |                     |<-- sent: box emptied ---------|-- marked sent; the thread stops   |
   |                     |                               |   counting                        |
   |                     |                               | [not found, after a 503: posted   |
   |                     |                               |  once more, as the next attempt]  |
   |                     |                               | [not found]                       |
   |                     |<-- "Not sent", Retry ---------|                                   |
   |-- Retry ----------->|-- retry {its id, attempt} --->|-- looks again first; posts only   |
   |                     |                               |   if it isn't there and the       |
   |                     |                               |   record is still at that         |
   |                     |                               |   attempt, as the next; nothing   |
   |                     |                               |   if it can't look -------------->|
   |                     |                               |                                   |
   |                     | [reloaded while a reply       |                                   |
   |                     |  was out]                     |                                   |
   |                     |-- the kept Send: its id, ---->|-- the record, if it has it; else  |
   |                     |   text, and when it was       |   on the thread first, as above ->|
   |                     |   pressed                     |                                   |
```

Asking Claude, from the footer and from a message. The note under the message, when the chat is open in another window
that can't share it ([note 225](225-tab.other-windows.md)): "Its chat is open in the acme window. The line about this
email is on the clipboard."

```
 Sean                 Email part (pigeon)             Agents part (perch)              Claude chat tab
   |                           |                               |                               |
   |-- Ask (the footer) ------>|                               |                               |
   |                           |-- perch.openItemChat -------->|                               |
   |                           |   {email:<id>, name,          |-- found: shown, not sent ---->|
   |                           |    tooltip, about, tldr}      |-- none: a new tab, its box    |
   |                           |                               |   empty; sentence kept ------>|
   |                           |<-- opened, or created --------|                               |
   |                           | [elsewhere, pending, none]    |                               |
   |<-- the footer's note -----|   (as in note 224)            |                               |
   |                           |                               |                               |
   |-- Ask (a message) ------->|                               |                               |
   |                           |-- perch.openItemChat {...,    |                               |
   |                           |   fill: "About Ben Carter's   |                               |
   |                           |   email at 14:01: "} -------->|-- the line in its box ------->|
   |                           |<-- filled --------------------|                               |
   |-- types the question after the line, and sends it --------------------------------------->|
   |                           |                               | [in a window that can't share]|
   |                           |<-- elsewhere, its window -----|                               |
   |                           |-- the line on the clipboard   |                               |
   |<-- a note under it -------|                               |                               |
```

## Later: agent-based rules

*(Sean: "let's do simple checks for now, but document that we want to add agent-based rules")*. Next, an agent reads
the emails that pass the checks, keeps the ones that really ask him for something, and says in a line what each one
asks; the rows show that line in place of the first lines. Questions for then, not designed here: which model and
whose budget, the cost per email, sending email text to a model, and whether his clears ("not for me") teach it.

*(Built since, with a small model, for Teams too: what each email asks is a TL;DR on its row's hover, not in place of
the first lines ([note 630](630-needs-you.ready-ahead.md), 1.1.47), and the ones it is sure ask nothing of him leave
Needs you ([note 610](610-needs-you.rules.md), 1.1.50). Those notes answer the questions; his clears don't teach it
yet.)*

## Constraints

- **The public repo:** no company names, hosts, app ids or real people in code, tests or docs. Tests use Acme and
  `example.com`.
- **Permissions:** `Mail.Read` and `Mail.Send` only.
- **Links between parts:** in the extension host only. Nothing another extension can reach hands out a token: no
  command, and not Agentic Works' exports.
- **The mailbox:** never changed, but by a reply.
- **Tests** never call Microsoft Graph or touch the real home folder.

## Asked of Sean (2026-12-06)

From the builder check. I recommended an answer to each; Sean said "continue", and I told him I took that as yes to
all four.

1. **The list's kind: a tree view** (*The list*). A webview view's badge shows only once the view has been opened in
   that window (*What there is today*); a tree view's shows from the start. The cost: a row is one line, with the
   email's first lines on hover. *(Since the third version a page, with the badge on a hidden tree view.)*
2. **The message a reply answers: the newest email from a person**, his own included (*The reply box*).
3. **Real mail during the build: yes, read-only**, to check these rules against real emails. First the headers of the
   email in *Why*, since a list marker on it would make check 3 drop it. Test replies go only on a thread with just
   him on it. The first read, without headers, is in *Checked against his Inbox*, and so are the reads that still
   wait on him.
4. **Agentic Works' exports: closed**, on their own, ahead of Email; merged locally into main in `6380b31` and
   included in 1.1.38 (*What there is today*).

## My calls, for Sean to check

The ones that change what he sees or what gets built:

1. **Email needs Teams switched on**, since it borrows Teams' sign-in inside Agentic Works (*Signing in*).
2. **One row per thread**: two emails on one thread count once.
3. **A row's time and first lines show on hover**; the row itself has the sender, the subject and the start of the
   email. *(Since the third version the row shows the time and its first line itself, in three lines.)*
4. **Checks every 2 minutes** while focused, 8 when not.
5. **Bodies show as text**, with no pictures, and links by their text; Outlook shows the original. *(Since
   2026-12-14, as they're written, with Sean's "yes": [As it's written](#as-its-written-2026-12-14).)*
6. **Ctrl+Enter sends; Enter is a new line.**
7. **A forward from him** answers an email, as a reply does.
8. **One Clear** for "done" and "not for me".
9. **Email never marks mail read**, so Outlook still shows as unread what he read here.
10. **The icon goes after Teams**; **no toasts**.
11. **What Email keeps is in files every editor shares**, so a clear holds in all of them (*Checking*).
12. **Mail stays off the app's registration**, so Teams' admin approval link never asks a company to approve mail.
13. **The box names the message it answers**, and the reply and its Retry go to that one; an unclear send is looked
    for for up to 2 minutes, and again after a reload.
14. **`noreply` anywhere in the sender's address** makes an email automated, not only at the start (*Checked against
    his Inbox*).

Made in the build, where they change what he sees *(my calls, in the build)*:

15. **"Checking…" above the rows** until a check has first worked, even while it is tried again (*The list*; since the
    second version on Needs you's line).
16. **Check Now always checks**, even within a minute of another window's check (*Checking*).
17. **Sign Out, or another account, closes the thread tabs**, and they don't come back; nor does a tab of another
    account's mailbox after a reload (*Signing in*, *The thread tab*).
18. **A thread that can't be read** says so in its tab, and is read again after the next check (*The thread tab*).
19. **His own email in the reply's line** is "your email", and is never called newer (*The reply box*).
20. **A reply clears what came before it**; an email that came after it counts on its own.
21. **Microsoft busy for over a minute** (a 429) is "Not sent", for him to send again (*The reply box*). After a 503
    the reply is looked for, for 2 minutes, and then sent once more by itself *(2026-12-27)*.
22. **A Send of other words while a reply is out** waits out that reply's 2 minutes; **the same words** within 10
    minutes of a reply that went are taken for it, and nothing is sent, unless they answer a newer message from
    someone else (*The reply box*).
23. **A refused mail step shows only in the Email view**; Teams says nothing of its own (*Signing in*).

## Settled while planning (2026-12-06)

The plan, `docs/superpowers/plans/2026-12-06-email.md` (deleted when the build closed; its last commit is `5337594f`),
found what the code did then and settled these *(my calls)*:

- **Services.** A part's context gains `services`, with `offer(name, value)` and `use(name)`. A use sees the value
  come and go. Agentic Works withdraws a part's offers, and ends its uses, when the part stops or fails. Parts start
  in folder order, so Email starts before Teams and waits for the offer. The Teams part offers `microsoftSignIn`:
  whether he is signed in and as whom, the token and its refresh, Sign In, Allow mail, an interest in mail, and word
  of a change (signed in, signed out, mail allowed or lost, or forget: Sign Out or another account).
- **The mail step joins Teams' one token** (*Signing in*). Teams asks for mail again at a sign-in only while Email
  holds an interest in it.
- **A refused mail step** shows "Mail wasn't allowed." with **Try again**, and a line saying Teams can sign in with a
  company's own app, from Teams' sign-in. Teams changes its app only while signed out, so the Email view has no
  button for it. (Since the third version it says "Microsoft refused access to your mail.", with no such line.)
- **The reply's HTML** is Teams' `textToHtml`: the text escaped, with its line breaks.
- **The copies** are in `~/.cache/agentic-works/copies/email/`, and the Agents part reads them without asking (*What
  agents read*). The thread tab calls `perch.frontChanged` when its copy changes.
- **Email is on by default**, as every part's switch is.
- **Its icon** goes after Teams where the installer writes the layout. Elsewhere VS Code places it: in the
  manifest's order, after Agents, on a machine with no layout yet, or at the end of one that has a layout.
- **The Email view's lines** need `viewsWelcome`, which the manifest builder learns, gated by the part's switch as
  views are. (Since the third version the page draws them, and Email has no `viewsWelcome`.)
- **Records:** one file per email that counts or has counted, saying whether it counts, was answered, was cleared or
  left the Inbox. An email that never counted keeps no record, and is judged again when Microsoft reports it
  changed. Records of emails answered or gone are dropped after 30 days; cleared ones are kept, since a clear can't
  be worked out again. An email received before the first start's 7 days never counts.
- **A window skips its check** when another window checked less than a minute before (*Checking*).
- **While Teams starts**, the Email view is empty (since the third version it has the page's places, "Checking…" on
  Needs you's line and no emails); "Switch Teams on" shows only while Teams' switch is off. If Teams
  fails to start, Agentic Works' own message says so. **Switch Teams on** turns Teams' switch back on where it was
  turned off, the workspace's or the user's, as Agentic Works does when a part says no to being switched off.
- **The view's other lines:** signed out, "Email uses Teams' Microsoft sign-in." with **Sign in to Microsoft**;
  before mail is granted, "Email needs to read your mail, and to send your replies." with **Allow mail**; refused,
  "Mail wasn't allowed. Teams can sign in with your company's own app: sign out of Teams, then pick it there." with
  **Try again**. Cancelling the request leaves **Allow mail**. (The first version's words: the page's are in *Signing
  in*.)
- **Above the rows**, "Checking…" until a check first works (*The list*), and "Nothing needs you. Last checked
  14:02; retrying." when a check fails with nothing counting. (Since the second version, "Last checked 14:02;
  retrying" on Needs you's line, and "Nothing needs you." under it.)
- **Email: Check Now**, in the Command Palette and, since the second version, ⟳ in the view's title bar, checks at once,
  even within a minute of another window's check (*Checking*); **Try again** under "can't read mail" runs it.
- **The badge's tooltip** says "1 email needs you: …" for one, and past three ends "; and 2 more".
- **A check that fails** says "retrying" for offline, a timeout, a 429 and any 5xx, backing off as Teams does. A lost
  sign-in shows **Sign in to Microsoft**; a 403 shows the can't-read line.
- **An expired delta link** (VS Code closed for days, say): the check starts again from the older of the oldest email
  that counts and an hour before the last check. An email that counts and isn't in what comes back has left the
  Inbox. Answered and cleared emails stay as they were.
- **Sent Items is read from 5 minutes before the last check**, and from an email's arrival only for one that starts
  counting in this check, so an email that has counted for weeks doesn't make each check read weeks of mail.
- **A message with no text** (pictures only, say) shows "No text to show. Open in Outlook shows it." **An email with
  no subject** shows "(no subject)", as Outlook does.
- **The reply's line** names at most two people in To and two in CC, then "+2". When a newer email from a person
  comes while he writes, it says "Now replying to Ana Silva's newer email of 14:20 · …".
- **A refused reply** says "Not sent: " and Microsoft's reason, or the can't-send line for a 403, and Send works again
  with the text kept. **An unclear one** is looked for every 15 seconds. A Retry that can't look says "Not sent (could
  not check whether the first try went out)", as Teams does.
- **Unsent text** is kept in the tab's own state, so a reload keeps it; switching Email off loses it. **A reply out or
  being looked for** is kept in the shared folder, so a tab opened again, in any window, looks for it first
  (*Replying*).
- **Small ones:** Clear's button is a check mark; a sender with no name shows as the address; the setting reads
  "Write copies of the email threads you open, for agents to read."
- **The live reads of his mailbox** are mine, not a builder subagent's: read-only, and I ask Sean before using any
  token of his, and before sending a test reply. What they find goes in this note without names, subjects or
  addresses. The first was to be the headers of the email in *Why*, before the checks were built. The checks were
  built first, since they are small and stand alone; if a marker would make check 3 drop that email, they change
  then *(my call, in the build)*. The reads still wait on him (*Checked against his Inbox*).

## Left to the builder

- **Microsoft Graph's details:** the delta query's paging and its expiry (a resync from where the checks got to), the
  fields to ask for, immutable ids (so an id survives a move), reading a conversation across folders, and the headers
  per message. *(Built: every request asks for immutable ids; the first delta asks for what came from 7 days before the
  first start, and each delta follows every page to its delta link; a 410 or `syncStateNotFound` starts again, as above;
  a thread was every message with its conversation id but those in Deleted Items and Drafts, in Graph's text form, in
  the order they came (the second version changed this: *In the thread tab*); a message's headers are asked on their
  own, only for what passes the cheaper checks.)*
- **The shared folder's records**: how they are written so none is lost, and how windows watch them. *(Built: one
  file per email, named by a hash of its id, and one per thread's reply, each written to a temp file and renamed
  over the old one, so a reader sees one or the other; a write reads the file first, so a clear or an answer stays;
  a reply's record changes only under its lock ([Replying](#replying)). Each window watches the folder and its
  subfolders, two then and three since his rules ([note 611](611-needs-you.your-own-rule.md)), opens them again when
  they are removed and made again, and hears a burst of changes once, 100 ms after it began.)*
- **The thread tab's page**, reusing the Teams tab's look, footer, hover bar and box. *(Built: [The thread
  tab](#the-thread-tab); every part of the page is made as text, so nothing in an email becomes markup. Since
  2026-12-14 an email's own layout is built too, from a tree of its HTML the host makes: [As it's
  written](#as-its-written-2026-12-14).)*
- **The Email view's lines**: how VS Code shows a tree view's message above the rows and its welcome text with
  buttons in place of them, together. *(Built: the line above the rows is the tree view's message, set only while
  the checks run; in the other states the view has no rows and no message, so VS Code shows the state's welcome
  line, picked by the context key `pigeon.state`. Since the third version the page draws all of it.)*
- **Links in a body**: whether their text comes from Graph's text form or from the HTML. *(Built: from the text
  form, where a link is `text<url>`; what that costs is in [Known limits](#known-limits), and whether Graph writes
  it so is among the live checks. Since 2026-12-14, from the HTML, for an email shown as it's written: [As it's
  written](#as-its-written-2026-12-14).)*
- **The installer:** `email` in the helper's `ACTIVITY_BAR` and `SHOWN_VIEWLETS`, after Teams. Existing machines keep
  their layout, where VS Code adds a new icon at the end. A company file whose `activityBar` list has no `email`
  hides it on new machines, as it hides any icon it doesn't name; that company adds it. *(Built so: [note
  810](810-install.installer.md).)*
- **Docs:** the README, [note 101](101-agentic-works.md) (the parts and this follow-up), note 311
  (*Permissions*: the mail step), the items skill, and the Email part's own README and notes. *(Built: the README,
  note 101, note 311, the items skill, the Teams part's README, and the part's own
  [README](../../parts/email/README.md). The part has no notes of its own: this note is its record.)*
- **Tests**, at least: Sean's email in *Why* counts; each of the five checks drops what it should; one row per
  thread; a reply answers the newest email from a person, not an alerting system's; a Retry, or a reload, after an
  unknown outcome doesn't send a reply that is in Sent Items; Reply all leaves him out; two windows clearing at once
  lose neither clear; a lost sign-in keeps the clears and Sign Out deletes them; switching Email off deletes its
  copies; the services are on nothing Agentic Works gives other extensions. *(Built: each is a test, in
  `parts/email/test`, `test/loader.test.js` and the Teams part's tests; [How it was checked](#how-it-was-checked).)*

## Known limits

Expected from the design:

- A reply from the box doesn't get his Outlook signature: Microsoft Graph can't read it.
- Nothing is checked while VS Code is closed.
- Email works only while Teams is switched on.
- Two editors on one machine signed in to different Microsoft accounts delete each other's records and copies, since
  each sees the other's as another account. The one that signed in earlier then stops checking, with nothing to say
  so: its thread tabs close, and its list shows the other account's emails. It checks again only when its own
  sign-in begins again: Teams signing in there again, Email or Teams switched off and on, or a window of it opened
  or reloaded. The other one then stops in turn *(my call, in the build)*.
- Simple checks light up FYIs and thanks, and miss asks that reach him only on CC or through a group list.
- An automated sender with an ordinary address, mailing him in To without any of the markers, counts until the
  agent-based rules come. *(For both: since 1.1.50 a small model takes out the threads it is sure ask nothing of him
  ([note 610](610-needs-you.rules.md)), and since 1.1.54 a rule he makes lets in the emails like one he picks ([note
  611](611-needs-you.your-own-rule.md)).)*
- An email's own formatting shows only in Outlook. *(Since 2026-12-14, in the tab too, but for an email in Junk, one
  over a megabyte, or one past a thread's newest 100: [As it's written](#as-its-written-2026-12-14).)*
- A reply that Microsoft shows on the thread more than 2 minutes after its POST left, or after its outcome turned
  unknown, can go twice: a Retry, or a Send of other words, posts once a look after those 2 minutes found nothing, and
  so does the second post after a 503.
- Extensions share one process. Keeping the tokens off commands and off Agentic Works' exports shuts the easy ways
  to them, not an extension that goes looking.

Found in the build:

- **A short reply can be taken for a longer one.** The look for an unclear reply takes a message of his for it when
  the message's text begins with the reply's, so that a signature after it still matches. So a short reply ("OK")
  that didn't go reads as sent if, since it began, he sent a longer one that begins with it ("OK, restarting it")
  from elsewhere; its box empties as if it went.
- **The look is not yet checked against Microsoft.** It compares the text form of his message's own part
  (`uniqueBody`) with what he wrote, links and line endings evened out. If Microsoft's text differs more than that,
  a reply that went reads as not found, and a Retry, or the second post after a 503, sends it again. It is among the
  live checks (*Checked against his Inbox*).
- **A link whose text has several words** shows only its last word as the link, the words before it as text: Graph's
  text form writes `text<url>`, with no mark where the text begins. Whether Graph writes links so is among the live
  checks too. *(Since 2026-12-14, only in an email shown as text: [As it's written](#as-its-written-2026-12-14).)*
- **The very same words can't be sent twice on one thread within 10 minutes** while no newer message from someone
  else is being answered: they are taken for the reply that went, and the box empties as if sent. To someone else's
  message received after that reply began, they go.
- **A reply's lock left by a window that died holding it** holds up that thread's reply steps for up to 10 seconds,
  until it is taken away. Taking it away leaves a gap of microseconds in which two windows could both hold it, or
  can put back a lock that nobody holds, which holds up the steps for another 10 seconds.
- **An email's record has no lock.** A check writes it by reading the file and then renaming over it; a clear made
  in another window in the microseconds between is lost once: the email counts again, and clearing it again holds.
- **An open thread is read again only after a check that works**: while checks fail, its tab shows what it last read.
- **Once mail is granted and Email is on, Teams' channels request carries mail.** If mail can no longer be granted
  (its grant taken back, say), that request fails too, and Teams offers its admin link, which can't approve mail;
  with Email off, channels are asked for alone again. This is near the anti-goal of breaking Teams' sign-in. With
  the editor's sign-in, its quiet requests for the token carry mail too while Email is on: a grant taken back then
  signs Teams out once, and its next sign-in asks for mail as a step, which fails, and stays signed in without it.

Found on 2026-12-26, as Teams' own were fixed on the branch `sent-once`
([note 310](310-teams.design.md#sending)):

- **A reply that Microsoft took with a 503 goes twice.** A 503 can come from a server that never heard how it ended,
  and the second POST follows it with no look on the thread. **Fixed on 2026-12-27**: it is looked for first, for the
  2 minutes a look here has to last (*The reply box*). What that leaves:
  - A reply that met a 503 and didn't go is sent 2 minutes later than it was before.
  - Those 2 minutes are the window's: closed or reloaded meanwhile, it sends nothing more by itself. The record keeps
    the reply, so its thread, opened again, looks for it and then offers Retry.
  - One that failed after its tab closed said so only in its thread, opened again. **Since 2026-12-29 a notice tells
    him** (*The reply box*). Still told there alone: a reply whose window was closed or reloaded within its 2 minutes,
    or whose window had Email switched off. Told nowhere, its words gone with its tab: a Send held up while another
    reply on the thread is looked for, and a Retry of a reply no longer on record, when the tab closes in the second or
    so that look takes and nothing comes of it. Out of view, that tab says so, and no notice does.
  - The notice stays when he has sent the reply another way since. Its Open shows the email all the same.
  - Another window's tab on the thread can say "Not sent", with Retry, for a moment at the end of the 2 minutes, just
    before the second post. A Retry pressed then posts nothing twice: only one of the two can take the next attempt.
- **A computer clock that is off is taken for Microsoft's.** More than 5 seconds ahead, the look for an unclear reply
  doesn't find one that went, and a Retry sends it again. More than 5 minutes ahead, an email he answered elsewhere
  can stay in Needs you, as the check that would have read the answer looks for later ones. Put right after it ran
  hours ahead, it stops the checks until it has caught up; Check Now still makes one. **Fixed on 2026-12-27**: what is
  set against an email's time goes by the time at Microsoft (*Whose time it is*). What that leaves:
  - What a clock that was off wrote before this version, or writes in a window still on an older one, is taken as it
    stands. An email he answered in the minutes around that version's last check can stay until he clears it. A reply
    sent by that version can be looked for longer than its 2 minutes, or taken for the same words longer than its 10.
  - A window still on an older version reads this one's records by its computer's clock. With that clock minutes ahead,
    it takes a reply's 2 minutes, or its 10, for over too soon: it can offer Retry at once, or send the same words
    again. Reloaded, it goes by the time at Microsoft too.
  - A clock changed between Microsoft's last answer and a Send is found out only by the Send's own answer, or by the
    look after it: the reply's record began by the wrong time. When the reply's outcome is unknown too, and the clock
    was set forward, the look misses the reply: the second post after a 503, or a Retry, sends it again, and after no
    answer at all the look goes on for as long as the clock was set forward by. When it was set back, the look can take
    an older reply with the same words for this one, and after no answer at all its 2 minutes are over at once: a quick
    Retry can then send it again.
  - The date of any answer counts, so that of a proxy on the way, whose own clock is off, does too, until Microsoft's
    next answer.

Both were fixed on the branch `email-once`, from local main at `dd392312`, merged locally into main in `0b016c7e` and
included in 1.1.60.

## How it was checked

- **Tests**, with `make test`, which reach no network and no real home folder: every path, `fetch`, clock and timer
  is given to the code. The Email part's own, in `parts/email/test`: the rules; the Graph calls against a fake; the
  shared folder, two processes writing it at once included; the check; the list; the tab, and its page in jsdom; the
  reply and its record, two windows on one folder included; Ask; the copies. Then the services
  (`test/services.test.js`, `test/loader.test.js`), the Teams part's service and mail step, the manifest, the Agents
  part's item tabs and the copies it reads without asking, the uninstall, and the installer's own (`python3 -m
  unittest installer/test/test_helper.py installer/test/test_install.py`).
- `test/getStarted.test.js`'s "teams.codeCommand: Copy code & open…" fails now and then, reading a file while it is
  written, and passes when run again. It isn't Email's.
- **Not done yet:** the live checks (*Checked against his Inbox*), and a look at the part in a real VS Code window.
  (Sean's screenshots have since shown the view with its badge, 2026-12-08, and the thread tab, 2026-12-14.)

## Folders and search (the second version)

A design, 2026-12-08, from a conversation with Sean on works3; he approved it the same day ("approve"). Built on works3
from main at `cb5c9773`, 2026-12-08, in the commits `cb5c9773..493ab28e`, then fixed after its final review on
2026-12-09; merged locally into main in `19d97a6` (2026-12-09), included in 1.1.38, and the live checks against his
mailbox still wait on him. Its Inbox split into Focused and Other was designed and built on works3 on 2026-12-09
(*Focused and Other (2026-12-09)*), with no plan of its own; merged locally into main in `349af22` (2026-12-09) and
included in 1.1.38. It is described below as built.
No PR: Sean merges it locally. The last commit with its plan is `493ab28e` (`git show
493ab28e:docs/superpowers/plans/2026-12-08-email-folders.md`). It adds to the first version above and changes it only
where it says so; the sections it changes (*The list*, *The thread tab*, *What agents read*, *How it works*) are
brought up to date. What Sean said or agreed is marked *(Sean)*, what I decided *(my call)*, and what the build
decided *(my call, in the build)*.

*(The tree of folders and the search's folder below were replaced in the third version by a page, with a folder picker
and one flat list: [A flat list under a folder picker (the third
version)](#a-flat-list-under-a-folder-picker-the-third-version). What is read, when and in what order still holds; what
changed is marked where it is said.)*

### Why

Sean, 2026-12-08, with a screenshot of the Email view, its badge at 6, beside Outlook's Inbox: "6 mails are not read?
and can we have inbox, sent, etc? and "Last checked 05:40", muted smaller font to the right. also, have a search
entry".

The six were not unread mail but the threads that need him (*Which emails count*). Told so, he said: "yes, maybe we
dont' need to kill what needs me. so keep that as one of the folders". And to the picture below: "it looks good".

So the first version's point stands: the badge catches the emails that need him. What is new is the rest of his mail
in the same place, his folders and a search, so that he can find an email without opening Outlook *(my reading of his
words)*.

### What Sean decided

- **Needs you stays**, as the first of the folders *(Sean)*. The badge still counts it, and only it.
- **Outlook's folders**: the Inbox, Sent Items and the rest *(Sean: "inbox, sent, etc")*. Which ones, their order, and
  25 threads at a time were my calls in the picture he approved.
- **"Last checked" muted, smaller and to the right** *(Sean)*, on Needs you's line: "Needs you  2 · Last checked
  05:40" *(Sean: "ok")*. The picture had it beside the view's title, where VS Code can't put it (*Asked of Sean
  (2026-12-08)*).
- **A search** *(Sean: "have a search entry")*: a button beside ⟳ that opens VS Code's own input box, with the results
  as a folder until he closes it *(the picture he approved)*.
- **A row from any folder opens the thread's tab** he knows, with **Ask** and the reply box *(the picture he
  approved)*. **Clear** stays on Needs you's rows only.
- **The Inbox split as Outlook splits it** *(Sean, 2026-12-09: "yes")*: its Focused emails, with Other a folder inside
  it (*Focused and Other (2026-12-09)*, below).

The picture he approved, with other names in it:

```
EMAIL  Last checked 05:40                         🔍 ⟳
▾ Needs you                                        2
    Ben Carter  FW: Nightly job failed — Can you all look at this on Monday? …
    Ana Silva  Budget numbers by Friday? — Hi, could you send me …
▸ Inbox
▸ Sent Items
▸ Drafts
▸ Archive
▸ Deleted Items
▸ Junk Email
▸ Alerts, Projects, …        (his own folders)
```

### Goals

- Get at any email of his from the Email view: his folders, newest first, and a search of the whole mailbox.
- What needs him stays first, and the badge keeps its meaning.
- One way to read and answer: every row opens the first version's thread tab.

### Non-goals

- **Still not a mail client.** No new emails, forwarding, attachments, formatting, or writing drafts *(Sean, in the
  first version)*. A draft opens in Outlook.
- **Still never changing his mailbox** *(the first version's call)*: nothing is marked read, moved, flagged or
  deleted, and no row is dragged between folders.
- **No unread marks and no unread counts** *(my call)*. Email never uses read state (*Which emails count*), and a
  second number beside the badge's would blur what the badge counts: the very question this began with.
- **One search at a time**, with no filters of its own, and none kept *(my call)*. Outlook's own search words work in
  it (*Search*).
- **Other mailboxes**, as before: not shared or delegated ones, nor his online archive, which is a mailbox of its own
  *(my call)*.
- **Folders and search results for agents** *(my call)*: agents read the threads he opens, as today.

### Anti-goals

- **The badge counting anything but Needs you**: unread mail, or a folder's emails.
- **A row from a folder looking as if it needs him**: the count and **Clear** stay on Needs you.
- **Email slowing VS Code, or using up what Microsoft allows**, which the checks share: a folder is read only while it
  is open and the view is on screen.
- **A junk email's link clicked by mistake**: in Junk Email, links are text, as in Outlook.

### What it looks like

*(Replaced in the third version: a page, where one folder is picked at a time and nothing opens or closes ([A flat list
under a folder picker](#a-flat-list-under-a-folder-picker-the-third-version)). What still holds here: the title bar's
buttons, the folders and their order, 25 threads and **More…**, whom a row names, a draft's click, *Kept fresh*, *One
read at a time*, and the words of each failure, now with **Retry**. A row has no hover but a Needs you row's TL;DR, and
a later read that fails keeps the rows and says nothing.)*

With "Last checked" on Needs you's line *(Sean)*, and my calls below:

```
EMAIL                                                        🔍 ⟳
▾ Needs you  2 · Last checked 05:40
    Ben Carter  FW: Nightly job failed — Can you all look at this on Monday? …
    Ana Silva  Budget numbers by Friday? — Hi, could you send me …
▸ Inbox
▸ Sent Items
▸ Drafts
▸ Archive
▸ Deleted Items
▸ Junk Email
▸ Alerts
▾ Projects
  ▸ Budget
    Kim Lee  Kickoff notes — Here are the notes from …
    To: Ana Silva  RE: Timeline — Friday works for me …
    More…
```

With a search:

```
EMAIL                                                        🔍 ⟳
▾ Search: budget                                               ✕
    Ana Silva  Budget numbers by Friday? — Hi, could you send me …
    To: Kim Lee  RE: Budget review — Thanks, I'll look at it …
    More…
▾ Needs you  2 · Last checked 05:40
    …
▸ Inbox
```

- **The title bar** *(my calls)*: **Search** (🔍) and **Check Now** (⟳), VS Code's own buttons, while the checks
  run. Check Now is today only in the Command Palette. **Email: Search** is in the Command Palette too, and shows the
  view first. While the checks are stopped (*When the checks stop*, below), none of the three is offered.
- **Needs you** *(Sean)*, open at first, below a search and above the folders. Its rows are the first version's: one
  per thread, newest first, with **Clear** on hover (*The list*).
  - **Its row** carries the count and the last check, muted and smaller, as VS Code shows a row's description: "2 ·
    Last checked 05:40" *(Sean: "ok")*. "Checking…" until a check has first worked, and "Last checked 05:40;
    retrying" while checks fail, as the first version's line said *(my calls)*.
  - **When nothing counts**, there's no count, and one row under it: "Nothing needs you." *(my call)*.
  - The first version's line above the rows goes.
- **The folders** *(my calls)*: Outlook's own, in this order: Inbox, Sent Items, Drafts, Archive, Deleted Items, Junk
  Email. Then his own, by name, with any other that Microsoft lists (Conversation History, say). A folder's own
  folders are inside it, above its emails, as in Outlook. Outlook's six are found by Microsoft's names for them
  (`inbox`, `sentitems`, …), so in any language, and each shows by its own name. One he doesn't have (no Archive yet)
  isn't shown, nor are hidden ones. No counts and no icons, as in the picture.
- **A folder's rows** *(my calls)*: it starts closed. Opened, it shows its newest 25 threads, newest first, one row per
  thread, each from the folder's newest email of the thread; then **More…**, which adds 25 more, while there are
  more. An empty folder shows "Nothing here." The Inbox shows its Focused emails, with **Other** inside it (*Focused
  and Other (2026-12-09)*, below).
- **A row** is like Needs you's: who sent it, then the subject and the start of the email, dimmer; on hover, its first
  lines and when it came. A row of his own email names who it went to, "To: Ana Silva, +1", as Outlook's Sent Items
  does *(my call)*. No **Clear**, and no unread mark.
- **Clicking a row** opens the thread's tab, as from Needs you (*The thread tab*). A draft's row opens the draft in
  Outlook on the web, where it is finished, since the tab can't edit a draft *(my call)*.
- **Kept fresh** *(my calls)*: the folders are read again after each check that works, as an open thread tab is
  today, while the view is on screen; at once when the view comes back on screen; and at ⟳. Each time, the top level
  of his folders is read again, then each open folder: its own folders, and as many threads as it shows. So a folder
  made, renamed, moved or deleted in Outlook shows at the next round, and an open folder found gone (a 404) goes at
  once.
- **One read at a time** *(my calls)*. Outlook lets an app make only a few requests at once on one mailbox, and the
  checks come first: a round's reads go one after another after its check, the open tabs' too (today they read all at
  once), and never hold up a check. A 429 or a 5xx ends that round's other reads, which the next round makes, or a
  later one if Microsoft's Retry-After asks for longer. A read shows nothing if, by the time it ends, what it was for
  has changed: a newer read of the same folder, a new search or ✕, or the sign-in it began under, as a thread tab's
  read does today. A More… pressed while its folder is read waits for that read, then goes on from where it stopped.
- **While a folder is read**, VS Code shows its own progress line at the top of the view.
- **A folder that can't be read** (offline, Microsoft busy, a 403) *(my calls)*:
  - **on its first read**, one row, "Couldn't read this folder.", which tries again when clicked;
  - **on a later read**, its rows stay as they were, as the first version's do when a check fails, and its own row
    says "retrying", muted, until a read works;
  - **a More… that fails** keeps the rows, and becomes "Couldn't read more.", which tries again when clicked.

  A list of folders that can't be read shows "Couldn't read your folders." under Needs you, the same way.
- **When the checks stop** (signed out, mail not allowed, Teams off, can't read mail), the view shows its line and
  button, as today, and no folders. When they run again, the folders he had open are read again, and so is the
  search if it is open; after a Sign Out, or a sign-in as another account, the search is forgotten (*Signing in*)
  *(my call)*.

#### Search

*(Sean: "have a search entry"; the button and the folder, my calls in the picture he approved; the rest, my calls)*

*(Since the third version the results are the page's list, not a folder at the top, and no row names its folder. The
search closes with the box's ✕ or Escape, or at a pick of a folder, and refused words leave the box open to change them:
[The search box in the sidebar](#the-search-box-in-the-sidebar-2026-12-15).)*

- **🔍** opens VS Code's input box at the top of the window, "Search email", with the last search's words in it. Enter
  searches. Escape, or nothing typed, changes nothing. *(2026-12-15: a box in the sidebar instead, *The search box in
  the sidebar*, at the end.)*
- **What it searches:** his whole mailbox, every folder, in the sender, the subject and the body, as Outlook's search
  does by default; Microsoft Graph's search of his messages, read-only. Outlook's search words work too, since
  Microsoft reads them: `from:ana`, `to:kim`, `subject:budget`.
- **The results** are a folder at the top, "Search: budget", open, with **✕** on its row to close it. Its rows are
  like any folder's, one per thread, 25 at a time with **More…**, newest first by when they were sent; a row's hover
  also names the folder its email is in, a folder not yet known (inside one he hasn't opened) being read once for its
  name. "No emails found." when there are none. Microsoft gives at most 1,000 emails for one search.
- **One search at a time**: a new one replaces it. It is read again as an open folder is, and forgotten at a reload,
  at Sign Out and at a sign-in as another account.
- **A search that fails** does as a folder that can't be read: "Couldn't search." on its first read, which tries
  again when clicked; on a later one, its rows kept, with "retrying". **Words Microsoft refuses** (a 400) say
  "Microsoft couldn't search for those words.", which opens the box with them when clicked, to change them, since
  trying the same words again would fail the same way.

#### In the thread tab

*(my calls)*

- **Its emails in Deleted Items show**, marked "Deleted" beside their time. The first version left them out, so a row
  of Deleted Items would have opened onto nothing. Drafts stay out, as today.
- **Its emails in Junk Email** are marked "Junk", and their links are text, as Outlook turns them off.
- **Deleted** means in Deleted Items or a folder inside it, where a deleted folder's emails are; **Junk**, in Junk
  Email or a folder inside it.
- **Its newest 300 emails show**, as its copy for agents keeps; past them, "Older emails of this thread are in
  Outlook." at the top, with **Open in Outlook**. A row of any folder can now open an alert's or a list's thread of
  hundreds of emails, which a tab reads when it opens, after each check, and every 15 seconds while it looks for a
  reply. The first version read every email of a thread.
- **The reply box never answers an email in Deleted Items**: for the box, a deleted email has left the thread, as in
  the first version. A Send to an email deleted since the page showed it says "Not sent: that email was deleted.", in
  place of "Not sent: that email is no longer in this thread.". It may answer one in Junk Email, since a person's
  email can land there.
- **The copies agents read** mark them too: `## Ben Carter, Dec 5 14:01 (deleted)`.

### How it works

| What | Where | Change |
|---|---|---|
| The tree: Needs you, the folders, Other, the search | `parts/email/src/list.js` | grows from the list of rows (since the third version, only the rows: the page, `media/list.js`, draws them) |
| The folders, Other, the search, as a model | `parts/email/src/folders.js` | new: what is read and when, what failed |
| One read at a time | `parts/email/src/serial.js` | new: shared by the folders and the thread tabs |
| Threads from pages of emails | `parts/email/src/pager.js` | new |
| Reading folders, and searching | `parts/email/src/mail.js` | new calls, read-only |
| When folders are read; Search, More…, ✕ | `parts/email/src/extension.js` | new commands |
| The title bar's buttons, the ✕ on the search's row | `parts/email/package.json` | `view/title`, `view/item/context` (until the third version, whose page has its own ✕) |
| A thread: Deleted, Junk, its newest 300 | `mail.js`, `thread.js`, `media/thread.js`, `copies.js` | marks; a cap |

*(my calls)*:

- **Microsoft Graph**, asking for immutable ids, as every call does today:
  - the folders: the top level of his mailbox, a folder's own folders when it is opened, and Outlook's six by their
    well-known names, one after another;
  - a folder's emails, newest first, as many as it takes to find 25 threads, and More… on from where that stopped;
    the Inbox's filtered by Outlook's sorting, its Focused for the Inbox and the rest for Other
    (`inferenceClassification`, after an always-true date, which Microsoft asks for first when it sorts by date);
  - a search: `$search` on his messages, the same way;
  - a folder's name, for a search's row in a folder not yet known;
  - a thread: its newest 300 emails, every folder's but Drafts', with the folders they are in.
- **No new permission.** `Mail.Read` covers every folder and the search.
- **Nothing is written to the shared folder**: which folders are open, and what was searched, are this window's own.
- **The checks are unchanged**, and so are the badge and Needs you's records.

### Flows

*(The first two are the tree's. On the third version's page a folder is picked, not opened, one at a time; a first read
shows "Loading emails…" or "Searching…"; a first read or a More… that fails has **Retry**, and a later read that fails
says nothing; a search's box and results are in the sidebar. The reads are the same, of the place picked.)*

Opening a folder, More…, keeping it fresh, a folder that can't be read, and a click:

```
 Sean                     Email view (VS Code)            Email part (pigeon)                Microsoft Graph
   |                                |                              |                                |
   |                                |                              | [a sign-in; or Check Now]      |
   |                                |                              |-- his folders: the top level,  |
   |                                |                              |   and Outlook's six by name -->|
   |                                |                              |<-- names, ids -----------------|
   |                                |<-- Needs you, then the ------|                                |
   |                                |    folders                   |                                |
   |                                |                              | [can't read them]              |
   |                                |<-- "Couldn't read your ------|                                |
   |                                |    folders." Click: try      |                                |
   |                                |    again                     |                                |
   |                                |                              |                                |
   |-- opens Inbox ---------------->|                              |                                |
   |                                |-- its rows? ---------------->|                                |
   |                                | [its progress line]          |                                |
   |                                |                              |-- its own folders; its emails, |
   |                                |                              |   newest first, till 25        |
   |                                |                              |   threads -------------------->|
   |                                |                              |<-- folders, emails ------------|
   |                                |<-- its own folders, then 25 -|                                |
   |                                |    rows, then More…          |                                |
   |                                |                              |                                |
   |-- More… ---------------------->|                              |                                |
   |                                |-- 25 more ------------------>|                                |
   |                                |                              |-- on from where it stopped --->|
   |                                |                              |<-- emails ---------------------|
   |                                |<-- 25 more rows, and More… --|                                |
   |                                |    while there are more      |                                |
   |                                |                              |                                |
   |                                |                              | [a check that worked, the view |
   |                                |                              |  on screen; the view back on   |
   |                                |                              |  screen; Check Now]            |
   |                                |                              |-- the top level, then each     |
   |                                |                              |   open folder in turn, as many |
   |                                |                              |   threads as it shows -------->|
   |                                |                              |<-- folders, emails ------------|
   |                                |<-- rows brought up to date --|                                |
   |                                |                              | [a first read fails: offline,  |
   |                                |                              |  429, 5xx, 403]                |
   |                                |<-- "Couldn't read this ------|                                |
   |                                |    folder." Click: try again |                                |
   |                                |                              | [a later read fails]           |
   |                                |<-- rows kept; "retrying" on -|                                |
   |                                |    its own row               |                                |
   |                                |                              | [404: the folder is gone]      |
   |                                |<-- it goes ------------------|                                |
   |                                |                              |                                |
   |-- clicks a row ---------------------------------------------->|                                |
   |                                |                              |-- its thread's tab (the        |
   |                                |                              |   third flow, below)           |
   |                                |                              | [a draft]                      |
   |<-- the draft, in Outlook on the web --------------------------|                                |
```

A search:

```
 Sean                   VS Code (input box, view)         Email part (pigeon)                Microsoft Graph
   |                                |                              |                                |
   |-- Search: the title bar, or    |                              |                                |
   |   the Command Palette -------->|                              |                                |
   |                                |-- Email: Search ------------>|                                |
   |                                |<-- the view, the box, -------|                                |
   |                                |    the last search's words   |                                |
   |                                |    in it                     |                                |
   |-- "budget", Enter ------------>|                              |                                |
   |                                |-- "budget" ----------------->|                                |
   |                                |                              |-- every folder: the sender,    |
   |                                |                              |   the subject, the body; till  |
   |                                |                              |   25 threads ----------------->|
   |                                | [its progress line]          |                                |
   |                                |                              |<-- emails, newest sent first --|
   |                                |<-- "Search: budget" at the --|                                |
   |                                |    top, open: 25 rows, More… |                                |
   |                                |                              | [none]                         |
   |                                |<-- "No emails found." -------|                                |
   |                                |                              | [a 400: the words refused]     |
   |                                |<-- "Microsoft couldn't ------|                                |
   |                                |    search for those words."  |                                |
   |                                |    Click: the box again      |                                |
   |                                |                              | [offline, 429, 5xx]            |
   |                                |<-- "Couldn't search." -------|                                |
   |                                |    Click: try again          |                                |
   |                                |                              | [More…, the rounds, a later    |
   |                                |                              |  read that fails: as a         |
   |                                |                              |  folder's, above]              |
   |                                |                              |                                |
   |-- Escape, or nothing typed --->|                              |                                |
   |                                |-- nothing changes            |                                |
   |                                |                              |                                |
   |-- Close, on its row ---------->|                              |                                |
   |                                |-- close the search --------->|                                |
   |                                |<-- the search's folder goes -|                                |
   |                                |                              | [a new search]                 |
   |                                |                              |-- replaces the old one         |
   |                                |                              | [a reload, Sign Out, another   |
   |                                |                              |  account]                      |
   |                                |                              |-- forgets it                   |
```

A thread from a folder, and a Send to an email deleted since the tab showed it:

```
 Sean                     Thread tab (webview)            Email part (pigeon)                Microsoft Graph
   |                                |                              |                                |
   |-- clicks a row (not a draft's) ------------------------------>|                                |
   |                                |                              |-- the thread: its newest 300,  |
   |                                |                              |   every folder but Drafts ---->|
   |                                |                              |<-- emails and their folders ---|
   |                                |<-- the thread, Deleted and --|                                |
   |                                |    Junk marked, Junk's links |                                |
   |                                |    as text; the box answers  |                                |
   |                                |    the newest email from a   |                                |
   |                                |    person, but not a deleted |                                |
   |                                |    one                       |                                |
   |                                |                              | [none left]                    |
   |                                |<-- "There is no email from --|                                |
   |                                |    a person on this thread   |                                |
   |                                |    to reply to." Open in     |                                |
   |                                |    Outlook                   |                                |
   |                                |                              | [more than 300]                |
   |                                |<-- "Older emails of this ----|                                |
   |                                |    thread are in Outlook."   |                                |
   |                                |    at the top                |                                |
   |                                |                              |                                |
   |-- types; Send ---------------->|                              |                                |
   |                                |-- send: the email it         |                                |
   |                                |   answers ------------------>|                                |
   |                                |                              | [deleted, as the last read     |
   |                                |                              |  says]                         |
   |                                |<-- "Not sent: that email ----|                                |
   |                                |    was deleted." Text kept   |                                |
   |                                |                              | [gone from the mailbox]        |
   |                                |<-- "Not sent: that email ----|                                |
   |                                |    is no longer in this      |                                |
   |                                |    thread."                  |                                |
   |                                |                              | [there]                        |
   |                                |                              |-- sent as today (Flows,        |
   |                                |                              |   above)                       |
```

### My calls, for Sean to check

1. **The folders**: Outlook's six in the picture's order, then his own by name; folders inside folders.
2. **25 threads at a time**, with **More…**; one row per thread, everywhere.
3. **A row of his own email names who it went to**: "To: Ana Silva, +1".
4. **No unread marks or counts, and no icons.**
5. **A draft opens in Outlook**, not in a tab.
6. **A thread's emails in Deleted Items show in its tab**, marked; the box never answers one.
7. **Junk Email's emails are marked**, and their links are text.
8. **Open folders, and the list of folders, are read again** after each check that works while the view is on
   screen, and at ⟳; a read that fails later keeps the rows, with "retrying" (since the third version, saying
   nothing).
9. **The search**: the whole mailbox, one at a time, at the top (since the third version, in the list), forgotten at a
   reload.
10. **⟳ joins 🔍 in the title bar.**
11. **"Nothing needs you." is a row** under Needs you, in place of the line above the rows.
12. **Agents get no folders or search results**, only the threads he opens.
13. **A thread tab shows its newest 300 emails**, as its copy keeps; older ones are in Outlook.
14. **Reads go one at a time**, after the check, the open tabs' too.

### Asked of Sean (2026-12-08)

From the builder check, which found nothing else for him.

1. **Where "Last checked" goes: on Needs you's line** *(Sean: "ok")*. The picture had it beside the view's title, but
   VS Code shows no description there while Email is the only view in its sidebar: it hides the view's own header and
   shows the sidebar's title, "EMAIL", which has room for a title alone (`viewPaneContainer.ts`'s `getTitle`,
   `compositePart.ts`'s `updateTitle`). On Needs you's line, VS Code draws a row's description at 70% and at 0.9 of
   the size: "Needs you  2 · Last checked 05:40". Not chosen: a second view in the sidebar, which brings back a title
   of its own but makes Needs you a section rather than a folder; or the line above the rows, as today, which is
   neither muted nor smaller.

### Left to the builder

- **Paging**: reading emails until 25 threads are found, and where More… goes on from. *(Built: `src/pager.js` takes
  threads from pages of emails, newest first; it keeps what a page held over, and the conversations it has given, so a
  thread isn't given twice, one that spans two pages included; a take that fails changes nothing, so a retry goes on
  from where the last one ended.)*
- **The rows' ids**: one thread can be a row in several places at once (Needs you, the Inbox, a search), and VS Code
  wants every row's id to be its own. *(Built: a row's id is its place's key and its conversation id; a folder's key
  is `folder:` and its id, the search's is `search`, Needs you's is `needs`. On the third version's page a row's id is
  its conversation's alone.)*
- **A folder VS Code opens by itself**, since it keeps which were open: its rows wait for the sign-in. *(Built: a
  folder VS Code asks the rows of before there is a sign-in is marked open and shows none; the first round after the
  sign-in reads it, as does the tree being asked again once the view is ready. Gone with the tree: the third version's
  page starts on the Inbox.)*
- **The search's words**, inside the quotes Microsoft wants, with a quote of his own escaped. *(Built: [Settled while
  planning](#settled-while-planning-2026-12-08).)*
- **How a message's folder is known**: its `parentFolderId` against the ids of Deleted Items, Junk Email and the
  folders inside them. *(Built so, in `mail.js`: the ids of those folders, and of Drafts, are read one after another
  and kept 2 minutes.)*
- **A thread's newest 300**, and in pages bigger than the 10 Microsoft gives by default, which the first version reads.
  *(Built: `mail.js` reads a thread 100 emails a page, newest first, until more than 300 outside Drafts are in; the
  extra one only says there are older ones.)*
- **Tests**, at least: the folders' order; 25 threads a page with More…, one row per thread; a row of his own names
  who it went to; a draft opens in Outlook; a deleted email shows marked, one in a folder inside Deleted Items too,
  and the box never answers it; Junk's links are text; a folder that can't be read, its retry, and a later read that
  fails keeping the rows; a 400 on the search's words; a new search replaces the old, and ✕ closes it; a read that
  ends after a new search, a ✕ or a Sign Out shows nothing; reads one at a time; a thread of more than 300 emails;
  folders leave the badge and Needs you as they were; Sign Out forgets the search. *(Built: each is a test, in
  `parts/email/test`: `serial.test.js`, `pager.test.js`, `mail.test.js`, `thread.test.js`, `folders.test.js`,
  `list.test.js` (since the third version `rows.test.js`, `listPage.test.js` and `sidebar.test.js`), `host.test.js` and
  `manifest.test.js`.)*
- **Docs**: the part's README, and the sections above this one that it changes (*The list*, *The thread tab*, *What
  agents read*), once built. *(Built: those sections, the part's [README](../../parts/email/README.md), and [note
  101](101-agentic-works.md)'s entry.)*

### Settled while planning (2026-12-08)

The builder's items above, and a few more that the plan needed *(my calls)*:

- **Pages**: a folder's emails, and a search's, are read 50 at a time, newest first, until 25 threads are found; More…
  goes on from there, and a thread already shown isn't shown again. A thread's tab reads its emails 100 at a time,
  newest first, until its newest 300 outside Drafts are in; "Older emails of this thread are in Outlook." shows when
  one more is left.
- **Which emails are deleted or junk**: an email's folder (`parentFolderId`) against Deleted Items, Junk Email and
  every folder inside them, at any depth. Those folders are read again at most every 2 minutes.
- **What ends a round**: Microsoft busy (a 429 or a 5xx), offline, no answer in time, or a sign-in that needs him. The
  round's other reads wait for the next round, and Microsoft's Retry-After holds back the rounds, though not what he
  does himself (opening a folder, More…, trying again, a search). A 403 marks that folder only, and the round goes
  on. A round asked for while one runs adds nothing.
- **The list of folders, read again and failing**, stays as it was; "Couldn't read your folders." is for a list never
  read.
- **His own folders** are in order by name, whatever their case.
- **A draft's row** names who it goes to, as one of his own does, and says "To: (no recipients)" when there is no
  one yet.
- **VS Code's progress line** shows while a folder he opens is first read, and for More…, Try again and a search. A
  round's reads, in the background, don't show it, so the view doesn't flicker every two minutes. *(2026-12-14: the
  third version's page shows it for More…, Try again and a search only, and a place's first read shows a line in the
  list instead: A line while a place loads, below.)*
- **Needs you's line** shows the count before the first check too, "2 · Checking…", when the folder already holds
  rows (another window's check). "Nothing needs you." shows once a check has worked.
- **A folder he had open comes back open** when the checks run again; after a reload, VS Code opens again the ones it
  remembers, and they are read once the sign-in is there. A lost sign-in forgets nothing; his Sign Out, another
  window's, and a sign-in as another account forget the folders and the search. (On the third version's page it is the
  place picked that comes back, and a reload starts on the Inbox.)
- **What it says**: the search box's hint is "Words, or from:ana, subject:budget"; a search row's hover ends with its
  folder, "In: Inbox" (until the third version, whose rows don't); the ✕ is VS Code's button **Close Search** (since
  2026-12-15 the box's own); the Command Palette has **Email: Search**.
- **The search's words** go inside double quotes, a quote or a backslash of his own escaped with a backslash, and the
  whole encoded for the address, so `&` and `#` are words like any other.
- **A copy marks junk too**: `## Ben Carter, Dec 5 14:01 (junk)`.
- **Each row's id** is its place's and its thread's, so one thread can be a row in Needs you, a folder and the search
  at once.

### Decided in the build (2026-12-08)

*(What the view is told, a search open or closed, "retrying" and the rows' hovers were the tree's, and went with it in
the third version. A search row's folder is still looked up, though no row shows its name now.)*

*(my calls, in the build)*:

- **A search row's folder name** is looked up once, one read at a time, after the page's rows show. If that read fails
  with an error that ends a round (a 429 or a 5xx, offline, no answer in time, a sign-in that needs him), the lookups
  stop, and that folder and the rest stay unnamed for now; a later page or round looks them up. Any other failure (a
  404, a 403) leaves that folder unnamed until the next sign-in, and it isn't asked again. "Read once" is about not
  asking for names again and again.
- **The view is told the whole tree changed** only when its state changes (ready, signed out, …). Each check tells it
  only that Needs you changed, so that VS Code doesn't drop and ask again for the rows of every open folder.
- **Each check that worked, Check Now's too, makes a round of reads** (the list, the open folders, and the search
  while it is open) only while the view is on screen; a Check Now whose check fails makes none. The view coming back
  on screen makes one. A sign-in's own first read of the open tabs makes none: the check after it does.
- **The search starts open, and the rounds read it only while it is open**, as a folder: closed, it is left alone;
  opened again, it is read at once. When the checks stop and run again, it shows open or closed as he left it.
- **A draft whose link isn't https opens nothing**: a tab can't edit a draft, and only an https address opens, as in a
  thread's links.
- **A folder Microsoft lists twice shows once**, where it is first listed, at the top or inside a folder: VS Code
  refuses a tree in which two rows have one id.
- **A folder's read that fails in Email itself**, after Microsoft has answered, shows as a read that failed
  ("Couldn't read this folder.", or "retrying"), and holds up neither that folder's next read nor the next round.
- **A row's hover is plain text**: its first lines, when it came, and for a search's row its folder, each after a
  blank line. In VS Code's markdown, a web address in an email's words would be a link.

### Focused and Other (2026-12-09)

*(Since the third version Other is no folder inside the Inbox but a toggle over the list, **Focused** and **Other**,
while the Inbox is the pick; its Try again is **Retry**, and no row says "In: Inbox". What each reads, and when, still
holds.)*

Sean, with his Outlook beside the sidebar, the day it was merged: "inbox does not show grafana ones in my outlook
client, show up in works sidebar, why?" His Outlook shows the Inbox's Focused emails, and its Grafana alerts are in
Other ("Other Emails (99+): Grafana; …" at the top of his list); the sidebar showed the whole Inbox, as designed. Asked
whether the sidebar should split them as Outlook does, the Inbox showing Focused and Other a folder of its own inside
it: "yes" *(Sean)*.

```
▾ Inbox
  ▸ Other
    Kim Lee  Kickoff notes — Here are the notes from …
    More…
```

*(my calls)*:

- **The Inbox's rows are its Focused emails**, and **Other** is the first thing inside it, above the Inbox's own
  folders: closed at first, named as in Outlook, with Other's emails as its rows. Both are read as a folder is: 25
  threads at a time with More…, newest first, read again in the rounds while open, and the same rows when empty or
  failing. A thread with emails in both shows in both, each with its newest email there.
- **Microsoft says which**: each email in the Inbox carries Outlook's own sorting, Focused or Other, and the Inbox and
  Other are each read with it as a filter, so each reads only its own emails. Outlook sorts only the Inbox; no other
  folder is split.
- **Needs you doesn't change**: it counts an email that needs him wherever Outlook sorted it, since a person's email
  can land in Other. The badge is as before.
- **The search doesn't change**: it is of his whole mailbox, and a row from either says "In: Inbox".

*(my calls, in the build)*:

- **A round reads Other while it is open**, after the Inbox's own emails and before the folders inside the Inbox, in
  the tree's order. Closed, it is left alone, as a folder is.
- **Other is never found gone**: a folder Microsoft says is gone (a 404) leaves the list, but Other is the Inbox's, so
  a 404 on it says "Couldn't read this folder.", with Try again.
- **The Inbox with no Focused emails says "Nothing here."**, below Other, as an empty folder does.

**Still to check, against his mailbox:**

- **That Microsoft takes this filter.** No page of Microsoft's shows it with a sort by date, and the tests only fake
  Microsoft. Its rule is that what a request sorts by comes first in its filter ([List
  messages](https://learn.microsoft.com/en-us/graph/api/user-list-messages?view=graph-rest-1.0)), and someone else
  has tried this very filter live, on a personal Outlook.com mailbox, not a work one: refused without the date first,
  taken with it ([outlook-mcp, issue 31](https://github.com/mpalermiti/outlook-mcp/issues/31)). If Microsoft refuses
  it, the Inbox and Other each say "Couldn't read this folder.", with no line in the Email output channel saying why
  (as for any folder); nothing falls back by itself, and the fix is in the filter, or else the Inbox read whole as
  before. *(It does take it: his Inbox, read with it, filled in on 2026-12-14, *A line while a place loads*, below.)*
- **That every email in the Inbox shows in one of the two.** One Microsoft keeps no sorting for would match neither
  filter, and show in neither. Outlook's Focused and Other tabs, beside the sidebar's Inbox and Other, show it: the
  newest threads should be the same in each.

### Known limits

*(A moved folder coming back closed, a new search showing closed, and "retrying" were the tree's, and went with it in
the third version.)*

- A search returns at most 1,000 emails, Microsoft's limit, newest sent first.
- A row shows the folder's newest email of its thread; the thread's newer emails in other folders show in its tab.
- Rows move when a folder is read again and new mail has come.
- His online archive isn't listed.
- The Inbox is split into Focused and Other even if he has turned Focused Inbox off in Outlook: Microsoft doesn't say
  whether it is on. An email he moves between them in Outlook moves at the next round.
- A thread of more than 300 emails shows its newest 300; the rest are in Outlook.
- A folder made, renamed, moved or deleted in Outlook shows at the next round, up to 8 minutes later when VS Code
  isn't focused, or at ⟳.
- A folder moved in Outlook into a folder that is read after the one it left (a round reads the top level first)
  comes back closed, as a new folder.
- Outlook's own folders are learned once for each sign-in: an Archive that Outlook makes later sorts among his own
  folders, by name, until he signs in again.
- A More… cut short by a lost sign-in shows nothing, yet its place has moved on: the next More… may skip threads
  until a round reads the folder again.
- A search typed in one window just after another window's Sign Out stays, with its words, and is read once he signs
  in again.
- A Retry of a reply whose outcome was unclear goes to the email he chose at Send, even if that email was deleted
  since.
- A new search made while the last one is closed shows closed, as VS Code keeps a row's open or closed by its id and
  every search's is `search`; the rounds read it all the same, as the model hears of no closing *(my call, in the
  build: a fresh id for each search would open it, and is left for Sean to choose)*.
- A fault in Email's own code while a read's result is put in place shows as that read failing ("Couldn't read this
  folder." or "retrying") and leaves no line in the Email output channel *(my call, in the build)*.

## A flat list under a folder picker (the third version)

A design, 2026-12-09, from a conversation with Sean on works (the people-photos session); he approved it the same day
("approve"). Built on works (branch `email-flat-list`) by subagent-driven development, 2026-12-10, in the commits
`7a63c933..b76e5838`; merged locally into main in `a03d1b21` (2026-12-10), included in 1.1.38, and the live
checks against his mailbox still wait on him. No PR: Sean merges it locally. The last commit with its plan is
`fc1a83bb` (`git show fc1a83bb:docs/superpowers/plans/2026-12-10-email-flat-list.md`). It changes the second version's
look only — the same folders, the same Focused/Other, the same thread tab, the same checks — and changes how the list
is drawn and moved through. What Sean said or agreed is marked *(Sean)*, what I decided *(my call)*, and what the build
decided *(my call, in the build)*. Later rounds, those below it and notes [610](610-needs-you.rules.md) and
[611](611-needs-you.your-own-rule.md), changed some of it; each change is marked where it is said.

### Why

Sean, 2026-12-09, with his Outlook client open beside the sidebar: "each mail thread is not aligned properly. then,
can we show the first line of the message as second line just like how outlook client does? can we also not have it in
a tree structure, but, show selector on top of the sidebar, then, just plain list of email threads?"

The rows sat slightly out of true, and each thread was one line — sender, then subject and the start of the email run
together. Outlook's own list gives a thread three lines: who sent it and when, the subject, then a greyed first line of
the message. Sean wants that, and he wants the tree of folders gone: a folder picker at the top, and under it a plain
list of the picked folder's threads, nothing to expand.

### What Sean decided

- **A folder picker at the top** *(Sean: "at the top it will be the folder, needs you, inbox, etc")*: Needs you,
  Inbox, and the rest, chosen from one control, not a tree of folders to open and close.
- **The most-used folders as quick links** *(Sean, 2026-12-09: "can we have mostly uses folders as a quick links? liks
  inbox?")*: the few he reaches for sit at the top, each one tap, with the rest under the picker. He said "looks good"
  to the picture with Needs you, Inbox and Sent Items as the quick links and **All folders ▾** below them.
- **A Focused / Other toggle** *(Sean: "focused/other toggle")*, under the quick links, while Inbox is the pick. No
  other folder has it (*Focused and Other (2026-12-09)*).
- **Three-line rows, as Outlook draws them** *(Sean, choosing layout A of two shown)*: an avatar, then the sender and
  the time, the subject, and a greyed first line of the message. He said "looks good" to the whole picture played
  back.
- **A flat list** *(Sean)*: the picked folder's threads, newest first, nothing to expand.

### What it looks like

The Email view stops being a tree and becomes a page, as the Teams sidebar already is *(my call; the reason, below)*.
*(Since 2026-12-15 Needs you is a section above the quick links, no pick, and the list starts on the Inbox: the picture
of it is in [Needs you as a section, as in Teams](#needs-you-as-a-section-as-in-teams-2026-12-15).)* With my calls below
the picture:

```
EMAIL                                                        🔍 ⟳
  ⚑ Needs you                              2 · Last checked 05:40
  📥 Inbox                                           ← the pick
  📤 Sent Items
  All folders                                                 ▾
──────────────────────────────────────────────────────────────
  Focused   Other
──────────────────────────────────────────────────────────────
 (PS)  Priya Shah                                         13:04
       Q3 roadmap review — slides for Thursday
       Here's the deck; comments welcome before then…
 (G)   GitHub                                              9:40
       [GitHub] A fine-grained personal access token…
       Hi there, a token on your account expires in 7…
 (OH)  Omar Haddad                                         6:45
       Re: Build cache on the CI runners
       Cleared it this morning, so the next run should…
```

Needs you the pick, its count and last check on its own quick link, and **Clear** on a row's hover:

```
EMAIL                                                        🔍 ⟳
  ⚑ Needs you                 2 · Last checked 05:40  ← the pick
  📥 Inbox
  📤 Sent Items
  All folders                                                 ▾
──────────────────────────────────────────────────────────────
 (BC)  Ben Carter                                           Mon
       FW: Nightly job failed                              ✓
       Can you all look at this on Monday? …
```

- **The quick links** *(Sean; which few, my call)*: Needs you, Inbox and Sent Items (since 2026-12-15 the last two,
  under Needs you's section) sit at the top, each a one-tap row, the pick highlighted. A fixed set, not ones he pins
  *(my call: pinning is more machinery than he asked for, and easy to add later)*. Needs you carries its count and last
  check on its own line (below); the others are just the name.
- **All folders** *(my call: a dropdown, not tabs)*. Under the quick links, **All folders ▾** opens the full list —
  Inbox, Sent Items, Drafts, Archive, Deleted Items, Junk Email, then his own by name — the same set and order the
  second version's tree had (the quick links are the first of these, lifted out), but for Needs you, which the build
  left out of it. A folder's own folders sit under it, indented, in the list it opens, once it has been picked, as they
  are read with its emails (the Inbox's, from the start). A row of twenty-odd folders won't fit as tabs, so it is a
  dropdown. One pick at a time, from a quick link or the dropdown; the list below is just that folder.
- **The Focused / Other toggle** *(Sean)* shows only while Inbox is the pick, under the quick links and All folders: two
  words, the pick underlined. Focused is the Inbox's rows, Other its Other emails, each read with Outlook's own filter exactly as the
  second version reads them (*Focused and Other (2026-12-09)*) — only drawn as a toggle now, not a folder inside a
  folder.
- **A row, three lines** *(Sean; how they fit, my calls)*: the avatar of the sender (the photo or initials disc of
  *note 330 — People photos*); the sender's name, with the time to the right ("13:04" for today's, "Dec 5, 14:01" for an
  older one); the subject; then the greyed first line, Graph's own `bodyPreview`, the same snippet the second version
  already shows at the end of the one line, now on its own. Each line is cut where the view ends. A row of his own email
  names who it went to in place of the sender, "To: Ana Silva, +1", as the second version does *(my call)*.
- **No unread mark** *(my call, kept from the second version — see* Non-goals *there)*: Email uses no read state, so a
  row is never bold or dotted for unread, even though Outlook's does. This is the one place the look departs from the
  Outlook list on purpose; called out here for Sean to keep or drop.
- **Clear** stays on **Needs you's rows only** *(the second version's call)*, a button on a row's hover: "Clear: done,
  or not for me". No other folder's rows have it. *(2026-12-13: and always on a screen that can't hover, a tablet's,
  where the tap on a row opens its thread and the list no longer has the focus that showed it: note 101, Buttons a
  finger can reach)* Since 1.1.54 an Inbox row can have **Needs me**, to make a rule from it (since 2026-12-24 a
  search's row too, when its email is in the Inbox), and a row a rule let in says "your rule" after the name
  ([note 611](611-needs-you.your-own-rule.md)).
  - *Its mark is a ✓*, as on the thread tab and in Teams' and Jira's Needs you. The list page had drawn a ✕ with "Clear"
    alone for its tooltip *(Sean, 2026-12-21: "at the moment, needs you folders across email, chat and jira, dismissing
    one line sometimes is x mark, other times check mark. can we unify?", then "yes" to ✓, which had been a builder's
    call; the ✕ that closes a search stays)*. Built in `43b72811`, included in 1.1.54.
- **A row's Ask** *(Sean, 2027-01-01)* is on a row's hover too, after the subject: the icon that opens the thread's
  Claude chat without its tab ([Asking Claude](#asking-claude)). It is in every folder and in a search's results, but
  not on a draft, which opens in Outlook *(my call)*. The thread stays in Needs you.
- **Clicking a row** opens the thread's tab, as before (*The thread tab*). A draft's row opens the draft in Outlook
  *(my call, kept)*.
- **Needs you's count and last check** *(Sean)* ride on its quick link (since 2026-12-15 on its section's line), muted
  and smaller — "2 · Last checked 05:40" — always shown, not only while Needs you is the pick, and "Checking…" or
  "…; retrying" as the second version's line says, so a stalled check shows whatever folder is open. Since 1.1.54 it
  also says when a rule of his can't be read. The badge counts Needs you and only it, wherever a folder is picked.
- **Search** (🔍) and **Check Now** (⟳) stay in the title bar *(my call, kept)*. A search's results are the list, with
  the picker reading **Search: budget** and a ✕ on its line to close it and go back to the last folder *(my call)*.
  *(2026-12-15: 🔍 opens a box in the sidebar, whose ✕ closes the search, and the line is gone: *The search box in
  the sidebar*, below.)*
- **The sign-in states** — Sign in to Microsoft, Allow mail, Switch Teams on, and the 403 "can't read mail" line —
  are drawn in the page in place of the rows *(my call)*, where the second version used VS Code's own empty-view
  welcome (which only a tree has). The lines and buttons are the page's own words, not the first version's: [Signing
  in](#signing-in) gives both.
- **Load more** stays: a folder shows 25 threads, then **More…** at the foot adds 25, while there are more *(my call,
  kept)*. The picker's own full folder list needs no More… — a dropdown scrolls.

### How it works

- **A page, not a tree** *(my call)*. A VS Code tree draws one line a row — a label and a dimmer description beside it —
  and can't give a row three lines, an avatar, or a picker above the list. So the `pigeon.list` view becomes a webview
  view, the kind the Teams sidebar (`parts/teams/src/sidebar.js`) already is: the extension reads the folders as it
  does now and posts the rows to the page, the page draws them and sends back which folder is picked and which row is
  clicked. The reading, the checks, the one-read-at-a-time, the Focused/Other filter, Needs you and the badge don't
  change; only what draws the list does.
- **The avatars are the faces helper** *(my call)*, the same `faces` the Teams sidebar and the open email use (*note
  330*): a round photo from Graph, cached on disk, an initials disc until then, refreshed in place.
- **The page's security policy** is the thread tab's *(my call)*: it loads no picture but the part's own cached files
  and the disc, and runs only its own script, so an email's sender name or preview can carry no code into it. Rows are
  built from text put in as text, never as markup, as the thread page already does.
- **The pick at the start is Needs you** *(my call: it is the feature's point)*, in every window. The page keeps the
  pick while it lives, and across the view being hidden and shown, as the Teams sidebar keeps its state
  (`retainContextWhenHidden`); a reload or a new window starts at Needs you again *(my call)*. *(Since 2026-12-15 it
  starts at the Inbox, Focused, as Needs you is a section and no pick; see* Needs you as a section, as in Teams
  *below.)*
- **The page's controls, not VS Code's row menus** *(my call)*. The tree's per-row and per-folder commands — Clear,
  Open in Outlook, a message's Ask — were VS Code context-menu contributions keyed to a row's kind (`pigeon.row`,
  `pigeon.email`, `pigeon.folder`); the page draws them as its own controls and posts what was clicked, so those
  `view/item/context` contributions go. *(As built, there were two to replace, Clear and the search's ✕: Open in Outlook
  and Ask are the thread tab's.)* 🔍 and ⟳ stay, as a webview view keeps its title-bar buttons. The page sends:
  which folder, or the Focused/Other toggle, is picked; a row opened; Clear on a Needs you row; More…; a search and
  its ✕. The extension sends back the folder's rows, More…'s next rows, the error line, and the sign-in states. Since
  then the page also sends **Add rule** and **Remove rule** (1.1.54, note 611).
- **A folder found gone** (a 404) drops from the picker's list, as it left the second version's tree *(my call)*; if it
  was the pick, the list shows "Couldn't read this folder." until another is picked. Other is the Inbox's own, so a 404
  on it says the same without dropping anything (*Focused and Other (2026-12-09)*).
- **The badge** is the one hard part of leaving the tree. Today it shows from the first moment in every window because
  the list is a tree, which VS Code builds at start-up; a webview view VS Code builds only once it is first opened in a
  window, so until then its badge — like the Teams, Jira and PRs badges — would be missing in that window (*What there
  is today*). Email keeps the badge from the start *(Sean, 2026-12-09, choosing it over letting the badge appear on
  first open)*: it keeps a second, never-shown tree view that carries only the badge, built at start-up as the list is
  today, while the list itself is the page. (Teams' and Jira's badges have one too, since 1.1.39 and 1.1.41.) The build
  checks that VS Code shows a hidden view's badge on the icon, and if it won't, the badge appears once Email has been
  opened in that window *(the fallback Sean accepted)*. The count still comes from the extension's checks, not the page,
  either way.

A flow, the new seam between the page and the extension:

```
pick a folder, or the Focused/Other toggle
  page ──{show:"Inbox", tab:"Focused"}──▶ extension
                       extension reads that folder's 25 newest (Graph), as now
  page ◀──{rows:[…], more:true}────────── extension
  page draws the three-line rows; avatars fill in as photos arrive (faces)

More…
  page ──{more:"Inbox", tab:"Focused"}──▶ extension   (reads the next 25)
  page ◀──{rows:[…], more:false}───────── extension   (appended to the list)

search, and its ✕
  page ──{search:"budget"}──────────────▶ extension
  page ◀──{rows:[…], more:…}───────────── extension   (picker reads "Search: budget")
  page ──{closeSearch:true}─────────────▶ extension   (back to the last folder)

a row, and Clear on a Needs you row
  page ──{open:<threadId>}──────────────▶ extension   (opens the thread tab)
  page ──{clear:<threadId>}─────────────▶ extension   (Needs you only; the row goes)

a read that fails (offline, 429, 5xx, a 404 on the folder)
  page ◀──{error:"Couldn't read this folder.", retry:true}── extension
  page shows the line in place of the rows; ⟳ or the next round tries again
  a 404 also drops the folder from the picker (Other excepted)
```

*(As built, each message has a `type`: `show` with the folder's `key`, `tab`, `more`, `search` with its `words`,
`closeSearch`, and `open` and `clear` with the thread's `id`. The extension answers with its whole state, More…'s rows
and all, and the page draws it again. The line takes the rows' place when a place's first read fails; a More… that fails
shows its line above them, a later read that fails keeps them and says nothing, and a folder found gone has no
**Retry**. Since 2026-12-15 a search's words are in its box, not in the picker. Since 2026-12-26 a row's `clear` also
has the `emailId` its row showed, and goes as far as that email: [note 613](613-needs-you.rule-switches.md).)*

### My calls, for Sean to check

- **The quick links are a fixed set** — Needs you, Inbox, Sent Items (since 2026-12-15 the last two) — not folders he
  pins. Pinning is deferrable; say if you want to choose your own.
- **All folders is a dropdown**, not a tab strip — too many folders for tabs.
- **No unread mark**, kept from the second version, so the list won't bold unread the way Outlook does. The clearest
  departure from the Outlook look; say if you want unread shown.
- **Clear on Needs you's rows only**, unchanged.
- **The avatar sits on every row**, in every folder, including Sent Items (where it is the recipient's, matching the
  "To:" name) *(my call)* — say if Sent should show no face.
- **The whole Email view becomes a page.** Type-to-search within the list and VS Code's own row keyboard moves, which
  a tree gives for nothing, are rebuilt in the page or lost; the design keeps click, scroll, More…, Search and Check
  Now, and leaves fuller keyboard moves to the builder. (What the build kept is in *Left to the builder*, below.)

### Left to the builder

- The page's own look within VS Code's theme — the picker control, the toggle, row height and hover — kept close to
  the picture, in the Teams sidebar's idiom. *(Built: `media/list.css`; the quick links are names only, without the
  picture's icons.)*
- How the picker's folder list is drawn (a native select, or a small menu the page draws) — either is fine; the
  second version's folder order and indenting stand. *(Built: a native select.)*
- Keyboard moves through the list beyond click and scroll, if any. *(Built: Tab goes to each quick link and each row,
  and Enter or Space picks or opens it. The arrow keys and type-to-search went with the tree.)*
- The tests move with the view: the list's rows, the picker and toggle, and the states are proven against a faked
  Graph and a faked webview, as the second version and the Teams sidebar are. *(Built: `rows.test.js`,
  `listPage.test.js`, `sidebar.test.js` and `host.test.js`.)*

### Decided in the build (2026-12-10)

*(my calls, in the build)*:

- **The All folders control is a native dropdown** (`<select>`), the simplest of the two the design left open.
- **A folder list that can't be read says so.** The design named the per-folder "Couldn't read this folder."; the build
  adds the folder-**list** failure (the dropdown's own read, and Sent Items' id when it can't be had): the list shows
  "Couldn't read your folders." with **Retry**, rather than a dropdown of only the quick links with dead clicks. A pick
  made before the list has been read is remembered and applied once it arrives. Retry re-reads whatever failed — the
  folder list, a folder's first page, a More…, or a search.
- **Sent Items' id is fetched once per sign-in.** The quick link needs the real folder id; the build asks Microsoft for
  it at most once per sign-in (again only on a fresh pick of Sent or Retry), so a failing lookup can't loop.
- **The page's state screens carry a Try again** where they have no button of their own: after a 403, where it runs
  Check Now, and after a refused request for mail, where it runs Allow mail instead, as the old welcome line did. The
  page may ask the extension to run only a short, fixed list of commands (sign in, allow mail, switch Teams on, check
  now) — never an arbitrary one.
- **The badge is shown only while a check has a count** (the view is ready); on sign-out, account-leave, Teams-off or a
  403 it clears, as before.

**Still to check, against his mailbox (live):**

- **That VS Code shows a hidden view's badge on the activity-bar icon.** The badge rides a never-shown `pigeon.badge`
  tree view so it appears from start-up in every window, as the tree's did; no page of Microsoft's or VS Code's
  guarantees a `when:false` view's badge surfaces, and the tests only fake VS Code. If it does not, the fallback is to
  set the badge in the page's provider (`EmailSidebar.post()`), where it appears once Email has been opened in that
  window *(the fallback Sean accepted)*.
- **That coworkers' photos and the three-line rows read well at real sizes**, across the quick links, the folders, and
  Focused/Other.

### An emptied Needs you (2026-12-11)

*(Gone on 2026-12-15: Needs you became a section above the list, never its pick; see* Needs you as a section, as in
Teams *below.)*

Sean, 2026-12-11: "when needs you is empty, or became empty by checking all the mails, can we disable clicking it and
move to inbox automatically? it it became empty by checking the last mail, so a short transition effect so that a user
can notice that". Built on the branch `email-needs-empty` (`c393c62b`), merged locally into main in `7db48f3d` and
included in 1.1.39.

- **Needs you's quick link is off while nothing needs him** *(Sean)*: dimmed, and clicking it does nothing, whichever
  folder is the pick.
- **Emptied under him, the list moves to the Inbox** *(Sean)*: when Needs you is the pick and goes from some emails to
  none (he clears the last, or a check finds none left), the pick becomes the Inbox, Focused, and the list fades in
  once, in about a third of a second, so he sees the move *(the effect, my call, in the build)*. Under reduced motion
  it moves without the fade.
- **Empty from the start, to the Inbox too** *(Sean: "needs you is empty. then, i thought we wanted to move to inbox
  and show what's in inbox.")*: a window whose first check finds nothing lands on the Inbox, Focused, once the Inbox
  can be read, quietly: the fade is only for a move under him. Until a check has worked it stays on Needs you, which
  says "Checking…". It used to keep Needs you, with "Nothing needs you." *(my call in the build, his to change)*.
  Built on works4 (`26be923d`, 2026-12-12), merged locally into main in `5133a28c` and included in 1.1.40.
- **No Inbox yet, the move waits**: if the folder list can't be read when Needs you empties, he stays on the empty
  Needs you until it is read, then moves to the Inbox, quietly. Until works4 the move was dropped *(found at the merge
  of `7db48f3d`)*; at works4's merge the same probe moved him once the list was read.

**Still to check, live:** the fade on a real clear, the greyed link, and the Inbox at a first open with nothing
needing him. *(Nothing of it is left to check since 2026-12-15.)*

### A line while a place loads (2026-12-14)

Sean, 2026-12-14, with a picture of the Email sidebar: "can we have an indicator on the list of emails before they
show up in the sidebar?" The moment was right after VS Code started, before the Inbox filled in ("yes"); of a line in
the list and grey placeholder rows, he took the line ("looks good"). Built on works3, from local main at `b5714e84`;
merged locally into main in `2b373824` and included in 1.1.43.

Until then the list stayed blank till a place's first read came back. The second version's tree showed VS Code's
progress line meanwhile (*Settled while planning (2026-12-08)*); the page of the third version showed nothing, since a
pick's first read shows no progress line.

- **"Loading emails…" where the emails will be** *(Sean)*: grey, in the spot of "Nothing here.", pulsing gently; still
  under reduced motion. It shows whenever a place has nothing yet because its first read hasn't come back: the Inbox
  right after VS Code starts, and Other, Sent Items or a folder the first time it is picked, or a pick made before the
  folder list is read.
- **A search says "Searching…"** *(Sean)*, with VS Code's progress line as before.
- **Needs you before its first check after a sign-in says "Checking…"** *(Sean)*, as its line does; it was blank. After
  a reload Needs you knows its last check from the folder, so it shows its rows or "Nothing needs you." at once.
- **What takes its place**: the emails, or "Nothing here.", "No emails found." or "Nothing needs you."; if the read
  fails, the note it fails with today, with Retry ("Couldn't read this folder.").
- **Nothing flickers** *(Sean)*: the reads after, at each check while the emails show or when a place is picked again,
  keep its emails, with no line. More… keeps VS Code's progress line.
- *(my calls)* The words; the look, as Teams' "Loading chats…" and Jira's pulsing "Loading…" (Jira's pulse: 1.2 s, down
  to a third and back); a line rather than placeholder rows; and the list marked busy (`aria-busy`) for a screen reader
  while the line shows.
- **A first check that keeps failing** (offline) leaves Needs you saying "Checking…" until one works, as its line does.

How: `placeOf` (`src/extension.js`) marks the note `loading`; the page (`media/list.js`) gives it the class `loading`,
which `media/list.css` pulses, and stills under `prefers-reduced-motion`.

**Still to check, live:** the line at a real start (Reload Window with Email showing), the pulse in his theme, and the
line still with the system's reduced motion on.

### Needs you as a section, as in Teams (2026-12-15)

Sean, 2026-12-15, with a picture of the Email sidebar beside the Teams one: "teams chat, i think we show the needs you
chats right unde rthe Needs you line. can we do the same with email?" To the playback below: "yeah make it foldable,
but, by default expanded". Built on works7, from local main at `9b43970c`, merged locally into main in `37f743fc` and
included in 1.1.44.

Until then Needs you was the first of the quick links, a pick like the Inbox: its emails showed only while it was
picked, in the list under the links. Teams' Needs you (note 620) is a section whose chats are always under its line.

```
EMAIL                                                        🔍 ⟳
 ▾ Needs you  2 · Last checked 09:57
   (BC) Ben Carter                                        08:49   ✓   <- Clear, on hover
        Re: Budget numbers by Friday?
        Here are the numbers you asked for…
   (AS) Ana Silva                                         07:53
        Out sick today
        I'll be back tomorrow; Kim covers…
   Inbox                                              <- the pick
   Sent Items
   All folders                                              ▾
 ─────────────────────────────────────────────────────────────
   Focused   Other
 ─────────────────────────────────────────────────────────────
   (the Inbox's emails)
```

- **Needs you is a section, first, and no longer a pick** *(Sean)*: its emails are always right under its line, in
  the three-line rows and with **Clear**, whatever the list below shows. A row opens its thread, as before.
- **It folds; open at first** *(Sean: "make it foldable, but, by default expanded")*. A click on its line, or Enter or
  Space, folds or opens it. Folded, it stays so while the page lives, as the list's pick does; a reload opens it again
  *(my call, as Teams' does in a window)*. Its line keeps the count and "Last checked" either way. Since 2026-12-27 it
  folds only while an email needs him: empty, its line is plain, with no arrow *(Sean; [note
  620](620-needs-you.teams.md#what-it-looks-like))*.
- **The quick links are the Inbox and Sent Items**, and the list starts on the Inbox, Focused *(my call)*. All folders
  never listed Needs you.
- **With none, one muted line under its line**: "Checking…", pulsing, until a check has worked, then "Nothing needs
  you." *(my call, as in Teams)*. So *An emptied Needs you (2026-12-11)* goes: no greyed link, no move to the Inbox and
  no fade, since the list is never on Needs you.
- **An email that needs him still shows in its folder too** *(my call, as a chat stays in Chats)*.
- **Unchanged:** the badge counts Needs you and only it; Clear is on its rows only. (Since 1.1.50 the threads a small
  model is sure ask nothing of him aren't in it; until 2026-12-31 the section ended with a folded line that had them,
  *Not for you* ([note 610](610-needs-you.rules.md)). Since 1.1.54 his own rules let emails in too, each made with
  **Needs me** on an Inbox row ([note 611](611-needs-you.your-own-rule.md)).)

How: the extension's state gives `needs` its `rows` (`recordRow`) and `note`, and the pick starts at the Inbox
(`src/extension.js`); `EmailSidebar.post()` gives those rows their faces too; the page (`media/list.js`) draws the
section above the quick links and folds it, which it asks the extension nothing about. A page of before, asking for
Needs you as a pick, is answered with nothing.

**Still to check, live:** the section in his sidebar, its fold, and a long Needs you pushing the folders down.

### The search box in the sidebar (2026-12-15)

Sean, 2026-12-15, with a picture of the Email sidebar: "the email sidebar, atm when you click the search icon it opens
up in the vscode's command entrix box, can we show the search entry just below it in the sidebar?", then "looks good"
to the change as described. Built on works2, from local main at `f716af31`; merged locally into main in `55829c01` and
included in 1.1.44. It met *Needs you as a section, as in Teams* (above) when works2 was brought up to main at
`001c4bf2`; how the two sit together is the last bullet below.

- **🔍 opens a box in the sidebar** *(Sean)*, just under the title bar, above Needs you, in place of VS Code's input
  box at the top of the window. **Email: Search** in the Command Palette shows the view and opens it too.
- *(my calls, as described to him)*:
  - The box opens with the cursor in it and the last search's words selected, as the input box had them.
  - **Enter** searches; typing alone doesn't, since each search asks Microsoft to look through his whole mailbox.
    With nothing typed, Enter does nothing.
  - The box stays open while the results show. Its **✕**, or **Escape**, closes the search and the box, back to
    where he was; so does a pick of a quick link or a folder. 🔍 with the box open puts the cursor back in it.
  - The line "Search: budget ✕" above the results is gone: the box says the same.
- **Unchanged**: what it searches, one search at a time, "Searching…" with VS Code's progress line, More…, and the
  search forgotten at a reload, at Sign Out and at a sign-in as another account, its words with it.
- *(my calls, in the build)*: what he types stays his while the list is drawn again, until the box closes; the Enter
  that ends a word being composed (Korean, say) isn't a search; the Focused/Other toggle leaves the box open, as it
  isn't a pick of a place; a lost sign-in keeps the box and its search, as it keeps the search; the box is drawn as the
  Teams sidebar's filter box is.
- *(my calls, with Needs you as a section)*: the box is the first thing under the title bar, above the section, as
  Sean asked for it "just below" 🔍. The section stays under the box while a search shows, open or folded as he left
  it, as it does "whatever the list below shows"; the results are that list, under the quick links. With the box open,
  a Needs you row opens its thread and its ✓ (Clear) clears it, as before, and the box and the search stay, as they do
  when a result's row opens. A long Needs you pushes the results down, as it does any folder's emails.

How: the extension owns whether the box is open (`box` in `src/extension.js`) and sends it with every state as
`searchBox: { open, words, focus }`; 🔍 (`pigeon.search`) opens it and adds one to `focus`. The page (`media/list.js`)
draws it first, above the Needs you section; it fills the box with `words` only as it opens, and puts the cursor in it
as it opens or when `focus` changes; Enter posts `{ type: 'search', words }`, and Escape and the ✕ post
`{ type: 'closeSearch' }`.

**Still to check, live:** the box in his theme, the cursor landing in it from the title bar and from the Command
Palette, Escape and the ✕ taking him back, and the results under a long Needs you.

### The side bar's view at a start (2026-12-15)

`pigeon.list` is registered through `toldSideBar` (`parts/email/src/sideBarTell.js`, Agentic Works' own copied byte
for byte), so it tells Agentic Works when it shows or hides, and a start that opens the Explorer opens Email again
(note 101, *The side bar's view at a start*); included in 1.1.45. Since 1.1.51 it also tells when the page is as narrow
as the side bar goes, so that a side bar dragged closed can come back ([note
101](101-agentic-works.md#the-side-bar-dragged-closed-2026-12-20)). On its own, without that service, the provider is
registered as it is.

### A TL;DR ahead (2026-12-17)

Built on works3 with [note 630](630-needs-you.ready-ahead.md), which says how and why; merged locally into main in
`c43e7a24` and included in 1.1.47. While the Agents part is on, and its switch `agents.needsYouTldr.enabled` too (on at
first):

- **A Needs you row's hover shows its thread's TL;DR** once it is made: one or two lines, what waits on him first, a
  blank line, then the sender and the date and time of the thread's newest email in Needs you. Until then a row has no
  tooltip, as before.
- **It is kept on that email's record** (`tldr`), and a check's write of the record keeps it. A newer email in Needs
  you is a record of its own, so the thread has none until that email's run.
- **One window makes each,** after a check: it claims the thread in `claims/`, beside the records, which Sign Out
  empties with them, then reads the thread as its tab does and hands on the emails after his last reply, less junk
  and deleted ones.
- **`needs-you.email`**, at the top of `~/.cache/agentic-works/` beside `current.email`, lists the threads in Needs you
  now, newest first: each one's subject and conversation id, its newest email's sender, time and first words, and its
  TL;DR or "(no TL;DR yet)"; "Nothing needs you." when none do. From 1.1.50 until 2026-12-31 those in *Not for you*
  followed, each with its kind ([note 610](610-needs-you.rules.md)). It is written once a check has worked, while the
  copies (`email.agentFiles`) and the switch are on. It goes with the copies (at Sign Out, at a sign-in as another
  account, with the copies off, and with Email switched off) and when the switch goes off. A thread's copy has its TL;DR
  in its header too.

## As it's written (2026-12-14)

A change, 2026-12-14, from a conversation with Sean on works (the get-started session). He approved it the same day
("yes"). Built that day on the branch `email-as-written`, from main at `30e8e214`; merged locally into main in
`e791e154` and included in 1.1.45. No PR. It changes how a thread tab shows an email's body, and nothing else: the
header, the reply box, **Ask**, the checks and the copies agents read are as they were. What Sean said or agreed is
marked *(Sean)*, what I decided *(my call)*, and what the build decided *(my call, in the build)*.

### Why

Sean, 2026-12-14, with two screenshots of one Teams notification email, in Outlook and in the thread tab: "in
outlook, it looks like the first one. however, in works email, it looks like the second one. can we make it look
better?"

Outlook showed the email as it was written: Teams' band across the top, a greeting, the sender's photo and message,
and a link to reply in Teams. The tab showed Graph's text form of it (*The thread tab*): the words without their
layout, and no pictures. Each link, which has no words of its own in the text form, showed as its whole Safe Links
address, several lines long.

### What Sean decided

- **An email shows as it's written** *(Sean: "yes", to it played back)*: its tables, colours and pictures, rebuilt
  from its HTML with only what can't run or load, as the Teams tab rebuilds a chat message, keeping more of the
  layout.
- **The pictures sent with an email show.** The Teams email's photos and logo are seven small pictures sent inside
  it, so it looks as it does in Outlook.
- **Nothing in an email runs, and its pictures on the web stay unloaded until he asks** *(Sean: "suggest", asked
  whether they should stay unloaded; then "yes" to the suggestion)*:
  - **Show pictures**, a button on each email that has pictures on the web, loads that email's web pictures, that
    time only. Nothing is remembered *(my call: "always for this sender" can come later)*.
  - Agentic Works fetches them, not the tab, and only from https addresses, so the tab still loads nothing from the
    web itself.
  - Its tooltip warns: "Load this email's pictures from the web. The sender may learn you opened it."
  - An email in Junk Email has none, as in Outlook.
- **Links show by their words**, or their pictures, and open as before (*The thread tab*). Junk keeps its links off,
  as Outlook does.
- **Each email sits in its own box with a light background**, as Outlook shows it, so its styles can't reach the rest
  of the tab *(my call)*.
- **The copies agents read stay text** *(my call)*.

### What it looks like

```
 (MT)  Microsoft Teams  09:12                                                  Ask
       To: Ben Carter
      ┌──────────────────────────────────────────────────────────────┐
      │ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓ Microsoft Teams ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓ │   its own band, in its colours
      │                                                              │
      │  Hi, Ben Carter                                              │
      │  (AS)  Ana Silva sent a message                              │   a photo sent with it
      │        Can you look at the failed build before noon?         │
      │  Reply in Teams                                              │   a link, by its words
      └──────────────────────────────────────────────────────────────┘
 (AN)  Acme News  Mon 08:00  [Show pictures]
       To: Ben Carter
      ┌──────────────────────────────────────────────────────────────┐
      │  ░░░░░░░░░░░░░░░░                                            │   a web picture, not loaded
      │  This week at Acme                                           │
      └──────────────────────────────────────────────────────────────┘
```

*(my calls, in the build)*:

- **The box** is white, with black words and a thin border in the theme's panel colour, whatever the theme, as most
  emails are written for a white page. The email's own fonts and sizes are kept; where it names none, Segoe UI, as
  Outlook's, then the system's, at 14 px. A wide email (a newsletter of 600 px, say) scrolls sideways in its box, and
  nothing of it spills out.
- **Each message shows its own part**, as before (Graph's `uniqueBody`): the thread quoted below a reply is not
  repeated.
- **A link** is underlined in Outlook's blue, with its address on hover; a click opens it as before. Only an https
  address is a link; any other's words show as text. (Since 1.1.46 a ticket key is a link too, and a plain click on a
  link the Jira part can show opens it there: *The thread tab*.)
- **A long word or address** breaks at the box's edge, as Outlook's does, rather than widening the box.
- **A picture not yet in**, sent with the email or on the web, is a light grey box of the size the email gives it. One
  that can't be had stays so.
- **Show pictures** sits on the sender's line, after the time, until it is clicked. The pictures then fill in as they
  come.
- **A reader at the bottom of the thread stays there** as an email's pictures come in and its box grows; one who has
  scrolled up stays where he is.
- **These show as text, as before**: an email in Junk Email; one whose HTML is over a megabyte; one past the thread's
  newest 100; one whose HTML has neither words nor a picture; one Microsoft gives no HTML for; one the page can't
  rebuild (the thread's other emails show as they are); and the emails of a thread whose HTML couldn't be read. So do
  three new kinds, each said in the log: one whose HTML is too big or too slow to go through, one that would keep the
  tab busy building it or laying it out, and one past what a post to the tab may carry (*How it works*).
- **A text too long to lay out in time is cut**, and a line under it, in the tab's grey italics, says "The rest of
  this email is too long to show here. Open in Outlook shows it." A thread whose newer emails take all a read's time
  leaves its older ones out, and the line above it, "Older emails of this thread are in Outlook.", shows, as it does
  past the newest 300.

### How it works

| What | Where | Change |
|---|---|---|
| An email's HTML, and the pictures sent with it | `parts/email/src/mail.js` | new reads, read-only: `htmlOf`, `inlinePictures` |
| An email's HTML made a tree, in a worker | `parts/email/src/htmlTree.js`, `htmlTreeWorker.js` | new; parse5, a new dependency (7.3.0, and 8.1.1 since 1.1.54) |
| Which web pictures may be fetched, and the fetch; an email's pictures, from its tree | `parts/email/src/pictures.js` | new |
| The tab: the trees to the page, the pictures as data | `parts/email/src/thread.js` | the reads, the answers, the policy |
| Building an email from its tree, and what its layout would cost | `parts/email/media/emailHtml.js` | new, in the page |
| The box's own styles | `parts/email/media/emailHtml.css` | new |
| The box, its pictures, Show pictures; an email's text, in blocks | `parts/email/media/thread.js`, `thread.css` | grow |

*(my calls, in the build)*:

- **The HTML is read beside the text, not in its place.** The text read is unchanged: the copies agents read, the look
  for an unclear reply, and every email shown as text use it. A second read asks Microsoft for the HTML of the thread's
  newest 100 emails (`uniqueBody`, 25 to a page, as a page of HTML is bigger than one of text). It is read again only
  when the thread has an email the last read didn't have, and then, newest first, only until each of those has been
  read (a page, as a rule), or all of it when the sign-in changed; so a check with nothing new reads nothing more.
  Only the newest 100 emails' HTML is kept, whichever read it came from: one that falls out of them, or leaves the
  thread, shows as text, and the pictures read for it are let go, when the tab next reads the thread, whether or not
  there's anything new to read; one that comes back into them, as a newer one is deleted, is read again. A read that
  a newer one overtook keeps none of its HTML, so what the tab keeps is always its newest read's. A read that fails
  is logged ("Reading a thread's HTML failed: …") and tried again at the next read; meanwhile what was read before
  stays, and the rest shows as text.
- **The page parses no email: the host makes its HTML a tree** (`src/htmlTree.js`), and the page builds the email
  from that. Chromium's HTML parser, which the page's `DOMParser` was, takes far longer than an email's size on some
  HTML, and nothing stops it once begun: 4.6 KB of formatting elements it rebuilds in each paragraph took it 2.9 s, a
  `<bdi>` around 50,000 line breaks 10.6 s, 566 KB of misnested `<b>` and `<div>` 34 s, and 59,000 `<video>` tags
  29.5 s. Counting what it would go through, as this design did for a day, missed slow paths that the sixth review
  found (*How it was checked*). So the host reads each email's HTML with parse5, a parser that builds the tree the
  HTML standard says, as Chromium's does, with scripts off, as in a document the page would have parsed (what a
  `<noscript>` holds is read as tags). The tree is plain data, posted to the page:
  - an element is its tag, its attributes as written, and what it holds; the words are text, those side by side made
    one; comments, Outlook's `[if mso]` among them, go;
  - a tag the page keeps goes as it is. Any other stands in for itself, with its name and its attributes, so that the
    email's style rules match it as they would: left out with its words kept (Outlook's `o:p`, a form, a label), or
    gone with all it holds (scripts, styles, frames and what shows without them, objects, form fields, SVG and MathML,
    sound and video, a template, the head);
  - with it go the text of the email's style blocks, in order, wherever they are but in a template, and but those
    Chromium doesn't apply on a screen whatever its width (one in MathML, which is no style block, though one in an
    `<mi>` is HTML's; one whose `type` isn't CSS, as written in an SVG; or one whose `media` lists no query that is
    `all` or `screen`, with `only` or not, or `not` another device: one for `print`, or for a width, as the page
    applies no `@media` rule either); the attributes of its `<html>` and `<body>`; and whether the parser read it in
    quirks mode (no doctype, or an old one, as Outlook writes);
  - an element more than 512 deep, deeper than Chromium's parser nests, is left out, its words kept where it is.

  An email whose tree would be past a limit has none and shows as text, the log saying which ("An email's HTML is
  too big to show as written (elements): it shows as text"): 200,000 elements made by the parser, those it rebuilds
  in each paragraph among them (made; a megabyte of paragraphs makes 48,000), 60,000 in the tree (elements), 500,000
  attributes, and 4 million characters (chars). The tree is made in a worker thread (`src/htmlTreeWorker.js`), off
  the host's thread and outside the mailbox's queue, one email after another: parse5 7 had slow steps of its own that
  no limit sees, as one tag of 30,000 attributes, which held it 1.3 s; 8.1.1 has none that we know of (*parse5 8.1.1*,
  below), and the worker stays for any it has. One still being made 2 s after it was asked
  for is stopped, and its email shows as text ("An email's HTML took too long to go through (over 2 s): it shows as
  text"), as does one whose worker fails; the worker's heap is 256 MB at most, and Email stopping stops it. A read
  goes through its new emails' HTML, newest first, for 2 s at most, as Sean's rule for an email is 2 s: the first tree
  has the worker's whole 2 s, and each after it what's left of the read's; those it hasn't reached by then, or that
  are stopped short, show as text till the next read, which goes through them ("Going through a thread's HTML took
  over 2 s: …"), so a thread of emails that each run to the deadline shows in seconds, not minutes. The tabs' reads
  share the worker:
  - a tree asked for while the worker has others to make waits for them, and its 2 s count from when it was asked:
    one whose time ends while it waits, or while it's made, is late, and shows as text till the next read, as one
    stopped short does;
  - a read that a newer one overtakes, or whose tab closes, stops the tree it's making, or that it waits to have
    made, and asks for no more;
  - a read that overtakes one still going through the tab's HTML has what's left of that one's 2 s, its first tree
    too, so a check's refresh doesn't put the tab's view off by another 2 s.

  Each email's tree is made once, when its HTML is read, but one over a megabyte; a junk email's too, as it shows as
  HTML once moved out of Junk. It takes the worker about 15 ms for an email of 300 KB, and 70 ms for the first, as it
  starts. A tree comes with a key, a hash of its HTML, so the page builds an email again only when its HTML changed,
  with what it comes to as JSON, and with how many arrays and strings it holds. The page may have its newest emails'
  trees while they come to 64 MiB of JSON at most, as VS Code makes a post's JSON on the host's thread, in time that
  grows with it, and fails past half a gigabyte; and while they cost the tab about 0.2 s to copy at most: VS Code's
  webview frame takes a post and gives the page a copy, on the tab's thread, before the page's read begins, in time
  that grows with the arrays and strings in it more than with its characters, so a character counts one, an array
  120 and a string 17, and they may come to 128 million (six nightly reports of 12,000 rows). The older emails show
  as text ("A thread's HTML is too much to send its tab at once: …", said once for the tab while as many are). Each
  tree goes to the page once, which keeps it till its box is built: a later post names the email by its key alone,
  while each post names it; one that doesn't (the email shows as text, as a junk one does) lets it go, and it's sent
  again. A page loaded again says it's ready, and is sent them all again. A post the tab can't be sent is logged
  ("Sending a thread's tab a message failed (…)"), unless the tab has closed, and the next post sends the trees
  again.
- **The page builds it** (`media/emailHtml.js`), element by element, from the tree, with `createElement`; what the
  tree marks gone isn't built, and what it marks left out gives its words:
  - kept: the words, and formatting and table tags, with the attributes that lay them out (a cell's width, a table's
    border, a font's colour) when their values are plain sizes, colours and words. Each is looked for by its name
    among the tree's, so an element's other attributes cost nothing, however many: going through them all, Chromium
    makes each an object, looking for it among those made so far, and one element of 60,000 attributes took the page
    9 s;
  - left out, though the element stays: its class names and its id. The email's own rules for them are on its
    elements already (*Styles*, below), and one named as the box's own (`email-root`) would take the box's rules;
  - its display, only when it's one emails lay out with (`none`, `block`, `inline`, `inline-block`, `flex`, `grid`,
    the table's, `list-item`, `flow-root`, `contents`, and their inline forms); any other is left out. Nested,
    `ruby-text`, WebKit's `-webkit-inline-box` and `inline flow-root` crashed Chromium's renderer, and no email lays
    out with a ruby, a math, or its parent's. A display of two words is kept or not as Chromium reads it back:
    Chromium 124, VS Code 1.94's, reads `block flex` as `flex`, but `inline flow-root` as itself, which is left out;
    Chromium 140 and Chrome 150 read that as `inline-block`, which is kept and counted with the inline-blocks. Either
    is safe;
  - put in its box while it holds nothing: putting one element in another, Chromium goes through each element it
    holds, so a box built from the bottom up would have each element gone through once for each box it's in;
  - given its attributes once what it holds is in: Chromium looks through the words of an element whose words decide
    its direction (`dir="auto"`, or a `<bdi>` with no `ltr` or `rtl` of its own, which is `ltr` till then) again
    with each child put in it, so the page's copy, built a child at a time, would have them looked through once for
    each;
  - an email the page can't build, whatever the reason, shows as text, and the thread's other emails as they are.
- **Styles** come from each element's style attribute and from the email's `<style>` blocks, which the page applies
  to what they match in the cascade's order: by specificity, then by place, with `!important` first. Only the styles
  that lay out and colour are kept: colours, fonts, text, padding, margins, borders, sizes, display, overflow, float,
  lists and tables. None can take a picture or a place outside the box: no `position`, no `transform`, no
  `background-image`; nor any value that could load or read something (`url(`, `image-set(`, `var(`, `attr(`,
  `expression`, `@import`…), nor one of over 300 characters. A declaration whose name isn't a property's, as a custom
  property's (`--a`) isn't, is passed over as it's read: each one set grows the list Chromium looks the next one up
  in, and 80,000 of them took the page 15 s. `@media` rules, and whatever else is inside an @-rule, are left out.
  Each character of a style block is read once, and the blocks are applied up to a budget: their first 500 rules and
  1,000 selectors (each of a list in brackets, as in `:is(.a, .b)`, counting as one), until 200,000 declarations have
  been matched to elements, the rest left out.
- **A selector reaches Chromium's selector engine only when the page can tell what matching it costs.** Such a
  selector is made of names (or `*`), ids, classes, and attributes whole or by their start (`^=`), end (`$=`) or
  first part (`|=`). Its pseudo-classes are `:first-child`, `:last-child`, `:only-child`, `:link`, `:any-link`,
  `:visited`, `:root`, `:nth-child()` and `:nth-last-child()` of a count, and `:not()`, `:is()` and `:where()` holding
  a list of the rest, with no combinator. Its parts are joined by a space, a `>` or a `+`, but not a `+` right after
  another (`a + b + c`), which would look at the element before the one before. The page reads it as an
  engine does: comments are nothing, capitals are small, and an escape is the character it stands for. Any other
  selector is passed over, however it's written:
  - one that can cost Chromium an element's siblings, its words, a whole value or more: `~`, `:empty`, the
    `*-of-type` ones, `*=` and `~=`, `:has(`, `:lang(`, `:dir(`, brackets inside brackets or left open at the end;
  - one about what a reader does (`:hover`, `:focus-within`, `:checked`), which matches nothing here anyway;
  - one an engine can't read, and one of over 500 characters.

  The selectors are matched in a document of the email's elements alone, made from the tree for matching only: no
  words and no comments, so a check of an element's place among its siblings (`+`, `:first-child`) looks at the
  element next to it. A tag the page keeps is that HTML element there; any other, and a `<bdi>`, is an element of no
  kind HTML has, by its name, which does nothing an HTML element would (a `<video>`, a `<base>`, an `<input>`, a
  `<bdi>` deciding its direction) and still matches its rules by its name. Each is given its class and id, then its
  other attributes, up to 64, but none that sets a style or a direction, loads a picture or runs. For an email the
  parser read in quirks mode, that document is in quirks mode too, where Chromium matches a rule's classes and ids in
  any case. What matches there is styled in the box. The selectors are matched while what they cost comes to 500
  million at most:
  - what one costs is its length times what matching looks through for each element: the element itself, or it and
    its parents for a selector with a combinator, and, for one with a `+`, the element before each of those too;
  - a selector that looks for a class also counts the class names of each element it looks through, and one that
    looks for an attribute counts their attributes;
  - one with an `:nth-child()` or `:nth-last-child()` also counts the siblings Chromium walks to find the place of
    each element it looks through, 32 a side at most: once a walk passes 32, Chromium keeps a parent's places;
  - a selector past that budget is passed over, and a cheaper one after it may still be matched;
  - the page's clock is read before each selector: once matching has taken 300 ms, the rest are passed over. A
    selector, once begun, runs to its end, so the budget is what keeps each one short;
  - and a selector is begun only when what it costs, at 2.5 ms a million, would end within the time its build was
    given (*Building a box counts to the read too*, below): else the build stops there, as at the end of its time.
    One that costs more than 480 million is foretold past 1.2 s, so it is never begun, and its email shows as text.

  In Chromium 159, the costliest selector found that the page begins took 0.95 to 0.97 s: a short list,
  `:is(a, …8 times) b`, looked for above each of 52,000 elements 380 divs deep, which costs 440 million, foretold at
  1.1 s; that email's build then stops at its 1.2 s, and it shows as text. Per unit, short lists are the slowest
  found, that one 2.16 to 2.36 ms a million. A list of 245 one-letter names (`:where(a, a, …) b`) took 1.65 above
  1,500 elements 500 divs deep (440 million, 0.72 s, on a 13.5 KB email made for it; a list of 100 names above 2,000
  elements as deep, the earlier rounds' costliest, 0.41 s) and 1.85 to 1.87 above 10,000 elements 50 deep; most
  shapes take 0.6 to 0.95 ms a million, and the `:nth-child()` ones the budget lets through 0 to 0.86. The fifth
  review's emails with a `+` (*How it was checked*) keep the page busy 68 to 306 ms in all.
- **The tab's security policy** lets in no style attribute and no style block (`style-src` is the part's own files).
  So the page reads each style's text itself, declaration by declaration, and sets each one it keeps through the
  element's style (`setProperty`), which the policy allows. A real Chromium, under the tab's policy, shows the email's
  layout so, with no breach of the policy.
- **An email that would keep the tab busy laying it out shows as text.** Building from a tree takes the page time in
  step with the tree, but Chromium's style, layout and paint of what is built have slow paths of their own, each
  growing with the square of something an email can repeat, and some nestings crash its renderer. The page counts
  each as it builds the box. Two are hard limits, past which an email shows as text whatever else it holds:
  - inline-blocks nested more than 32 deep (`inline-blocks`): 320 deep crashed its renderer;
  - more than 64 inline elements nested in one block (`inline`): each line is laid out once more for each.

  Each other slow path has a most, which Chromium took up to about 1.2 s at, and an email may come near several at
  once, whose times add. So what an email holds on each path is a share of that path's most, the shares are summed
  (its load), and an email whose load passes 1 shows as text, for the path with the largest share: the page tells the
  host why, the host logs it ("An email would take too long to lay out as written (its right-to-left lines): it shows
  as text"), and the page doesn't build it again for the same HTML. The paths, their mosts, and what each took
  Chromium 159 past it:
  - a million words and elements in all on the lines of inline boxes (`boxes`): an inline element with padding, a
    margin, a border or a background, raised or lowered, see-through, set apart for its direction, or drawing a line
    under or through its words, has each line in it laid out once more for it. Ten nested `<span dir="rtl">` around
    50,000 line breaks took over 60 s;
  - 20,000 on the lines of rounded or see-through inline boxes (`painted`): each is drawn as one band through all its
    lines. 500 nested see-through spans around 50,000 line breaks took over 45 s;
  - in an email with a right-to-left word or direction anywhere, its blocks' runs (`rtl`): what each block's runs cost
    is their number squared, summed over its blocks, at most what one block of 10,000 costs. A block's runs are its
    line breaks, each once more for each inline element set apart for its direction around it; those elements; each
    stretch of right-to-left words between left-to-right words or numbers; and each mark that sets a direction apart.
    50,000 lines in a `<div dir="rtl">` took 2.2 s, and 50,000 "a א " on one line 2.8 s;
  - elements set apart for their direction side by side in one word, with no line break between them (`isolates`):
    their number squared, summed over the words, at most what one word of 2,500 costs, as a table's cell is sized in
    time that grows with it. 14,000 `<bdi>` in a cell took 2.6 s;
  - elements that draw a line under or through their words side by side in one word (`underlines`), summed the same
    way, at most one word of 10,000: each one's line is drawn once more for each on its line;
  - small capitals: each block's stretches of lowercase letters squared, summed over its blocks, at most 5,000²
    (`small-caps`). 100,000 words in small capitals in a cell took 52.6 s;
  - more than 1,000 quotations, `<q>` (`quotes`), whose time grows with the square of their number in the whole email.
    14,000 in a cell took 9.8 s;
  - list items set to a number (`<li value>`), each times its list's items, past 4 million (`numbers`): the items
    after each such one are numbered again. 14,000 took 5.8 s;
  - what its words and elements would take to lay out a letter a line, as a box 1 px wide has them, at most 1.2 s
    (`words`). An email can make its box that narrow and name its font, and Chromium's time for a letter grows with
    how far into a word with no space it is, up to a point, as much as its script and font say. So each character
    costs what this machine took for it, in the slowest font it has for its script: a Latin, Greek or Cyrillic
    letter 2 µs in short words, and 10 to 12 in words of 1,000 whose letters kern (AV, 11: each line shapes the pair
    again); a Chinese, Japanese or Korean one 4; a Thai, Lao or Khmer letter with its marks 25 in words of 1,000; a
    Myanmar letter, or one of an Indian script with a vowel sign before it or of a script whose letters join, 34 in
    words of 50 and 105 in words of 1,000; and an Arabic letter, in the Nastaliq font an email may name, 70 and 280.
    A space, a line break, a block and a `<wbr>` the page puts (below) start a word. A word the page can put no
    `<wbr>` in, as one with a format character (a word joiner) between each two letters, costs more for each
    character in it past 2,200, as Chromium's time for it grows with its square: 40,000 such characters of "1" took
    1.5 s, at a twelfth of the most then. Each element costs 13 µs, what a numbered list item took. 100,000 Myanmar
    letters with no space, in a box 1 px wide, took 7.7 s, and 475,000 "AV" 4.5 s.

  Each most is mine, set from Chromium's times (*How it was checked*). At them, the slowest emails found keep the page
  busy 1.24 s: Arabic in the Nastaliq font, in words of 200, or in 64 nested boxes with a border.
- **A long text is laid out in pieces, its shaping in stretches, and a long word with places a line may break**:
  - Chromium goes through a text's runs of one script or font again for each of its lines, so one text's time grows
    with the two together: 10,000 "a中 " in a box 1 px wide took 1.2 s as one text, and 0.05 s as 100. It lays out
    text nodes side by side as one text, in the same box, so the page puts each text in as pieces of at most 200
    characters, each a text node of its own: a piece ends after a space in its second half, else where a character
    as the reader sees it (a grapheme) ends, never inside one; a grapheme longer than a piece is a piece of its own.
  - Chromium shapes a block's words in stretches, each from a forced line break, the block's edge, a box with an edge
    or a word in another font to the next, across elements and text nodes, and its time for a stretch grows with the
    square of the places in it where its font lacks a character and another's is taken: 150,000 Korean words, with
    the spaces between them in the first font, took it 1.8 s in one stretch; so did Chinese or Arabic words with
    spaces, or "1中" with none. An empty `<span>` set to its line's top (`vertical-align: top`) ends a stretch. The
    page puts one where a piece starts once the stretch has 1,000 characters, at a seam (below), or, once it has
    2,000 with no seam, at a joint. With them, the page lays those 150,000 Korean words out in 0.2 s, and 150,000
    "م😀", which have no seam, in 0.6 s (45 s with no end).
  - Chromium looks for where a line may break from each line's start to the next such place, so its time for a long
    word grows with its square: 300,000 Myanmar letters with no space took it 40 s in a paragraph and as an email's
    text, and 300,000 Thai letters 13 s. The page puts a `<wbr>`, a place a line may break, where a piece starts once
    a word has gone 1,000 characters with no space, at a seam, or, once it has gone 2,000 with none, at a joint. With
    them, those took 0.6 s and 0.1 s. A line breaks there only inside a word too long for its line, which the box
    breaks anyway (`overflow-wrap: break-word`), so one of its lines may end sooner; and a box as wide as its longest
    word (a table's cell) is as wide as the longest part of it between two.
  - A seam is after a space, or between two letters or digits, but for a letter of a script whose letters join
    (Arabic, Syriac, N'Ko, Mongolian, Mandaic, Manichaean, Psalter Pahlavi, Phags-pa, Adlam, Hanifi Rohingya,
    Sogdian), and after a mark only if it joins nothing to the letter after it: an accent of no script's own, or a
    Thai or Lao mark. There an end or a `<wbr>` moves nothing but a kerning pair, by a fraction of a pixel. A joint
    is anywhere else between two graphemes (an emoji, a flag or a Korean syllable in its parts, each whole), but next
    to a joiner or another format character; there one can show: a Chinese stop's space, which Chromium trims by
    what's beside it; two Arabic letters drawn as one (a lam and an alef); a Tamil letter after its virama.

  The email's selectors never see the pieces, the spans or the `<wbr>`s: they're matched in the document of its own
  elements.
- **An email shown as text is laid out in blocks** (`media/thread.js`): a hundred lines to a block, and 500 runs of
  right-to-left words at most, a line cut where one ends, as Chromium's time for one block of many lines with words
  of both directions grows with the square of its lines, and so does one with many stretches of right-to-left words
  between others: 50,000 lines of Hebrew took 2.7 s in one block, and 0.08 s in 500. A mark that ends a paragraph
  is shown as the line break it is. Its words, a link's among them, are cut into pieces, their stretches ended and
  their long words given places to break as an email's are, each block a stretch of its own and a line break the end
  of a word: the page's copies of those steps are held to `emailHtml.js`'s by a test. Its words are counted as an
  email's are (`words`, above), at what Chromium took for them in a tab as narrow as VS Code makes one (220 px), in
  the tab's font: a Latin letter up to 1.5 µs, a Chinese one 2, a Thai one up to 3.5, a Myanmar one, or one of a
  script whose letters join, up to 15, with the same more for a word the page can't break; and each link 10 µs more,
  as links of a word each took 9 to 12 µs. A text that would take more than 1.2 s is cut at the piece that would pass
  it, and a line under it, in the tab's own colours, says "The rest of this email is too long to show here. Open in
  Outlook shows it."
- **A read lays out what one and a quarter emails may cost**: the loads of its emails (a box's, or a text's share of
  1.2 s) may come to 1.25 in all, spent newest first, as a thread of several emails each near its most would keep
  the tab busy for all of them at each read. A box past what's left shows as text, and so do the boxes of the emails
  before it, which aren't built; a text past it is cut where it would pass it, or left out if none of its words
  would show (a space doesn't count). The emails before it are left out, and the line above the thread says the
  older emails are in Outlook. A box is watched as it grows, and asks for its pictures, only once a read shows it.
- **Building a box counts to the read too, by the page's clock**, whatever the build then gives: a box with nothing
  to show, or past its limits, has taken its build all the same. Each build's time is taken from what's left of the
  read, as a share of 1.2 s. A build is given what's left, and one email's 1.2 s at most, and stops where it is once
  that has passed: its clock is read every 256 steps (an element or a text put in the box, or in the document its
  rules are matched in, or a piece of a text) and before each selector matched, and it stops before a selector whose
  cost, at 2.5 ms a million (*Styles*), would take it past that. A build stopped at 1.2 s, or one that ran that
  long whatever it was given (a step begun runs to its end), shows its email's text from then on, and the host logs
  it ("An email would take the page too long to build as written: it shows as text"); one stopped sooner, as the
  read's time ran out, is left out with the emails before it. A later
  read, whose boxes built already cost no building, builds it again if it can give it a quarter more time than it
  had, or the whole 1.2 s; else it shows its text, counted, as a box past what's left does, and the boxes of the
  emails before it aren't built. An email with nothing to show, or one the page can't build, is built once for its
  HTML, not at each read. The text view's own work isn't timed: what it costs is counted before it's laid out, as
  above.
- **The box is a shadow root** on a `div.body.email`. It holds the email, and takes the box's stylesheet
  (`media/emailHtml.css`) as one the page makes once, from its text, which the host puts on the page; so Chromium
  lays a box out once, styled. One linked in the box, as before, came after Chromium had laid the box out, which then
  laid all of it out again, in the email's fonts: twice the time, 2.5 s for an email near its most. The tab's policy,
  which allows stylesheets from the part's own files only, allows one the page makes, as Chromium showed, with no
  breach; where the page can't make one, the box links the file. The tab's styles don't reach in but for what is
  inherited, which the box sets again, and the email's can't reach out.
- **A link** is `<a href="#">`, whose click asks the host to open the email's address (`openLink`, as before). VS
  Code opens a link in a webview by itself when its href is an address, which would open it twice. A link inside
  another (HTML allows one, through a table) opens its own address only.
- **The pictures sent with an email** (`cid:` in its HTML) are asked for when its box first comes within 200 px of
  being on screen, once. The host reads only those the email's tree shows: the Content-IDs of its `img` elements
  (an `image` tag is one, as the parser makes it one), from the very tree the page is given (`pictures.js`), so it
  reads each picture the page asks for, and no other. Through the mailbox's queue (`serial.js`), it lists the
  email's attachments, then reads its inline
  ones, then its other pictures (some mail apps don't mark a picture their HTML shows as inline), smallest first,
  until those come to 5 MB, so no more than 5 MB of the photos sent with a reply are read to look for a picture the
  reply doesn't carry; one by one, until each is found: each of 3 MB at most, 30 reads at most, as the list doesn't
  say an attachment's Content-ID. An email whose tree shows none, or that has no tree and shows as text, is answered
  with none, unread, and a read whose turn in the queue comes after the tab has closed isn't made. The host answers with
  each as a `data:` address, by its Content-ID, when its first bytes say it is a PNG, JPEG, GIF or WebP. What it read is
  kept for the tab: a box drawn again is answered from it. A read that fails is logged ("Reading an email's pictures
  failed: …"); it, and one that can't be made without a sign-in, is answered as failed. The page then asks again at the
  tab's next read, after the next check, and not before, so a read that keeps failing isn't tried in a loop.
- **A web picture** is fetched only after Show pictures, and only at an address the email's tree gives an `img`: the
  host reads the addresses from that tree, the same way, once for it. The address must be
  https, with no name and password in it, of a public host: not a name with no dot (an intranet's), nor one kept for
  this machine or a local network (`localhost`, `.local`, `.localdomain`, `.internal`, `.home.arpa`), with or without
  the one dot DNS allows at a name's end; nor a name with an empty label (two dots together, or more than one at its
  end), which is no host's: the URL parser reads `127.0.0.1.` as an address but `127.0.0.1..` as a name, which a
  resolver may still read as the address. And not an IP address of this machine, its network, a link's own (the
  cloud's metadata address among them), or one kept for other uses (multicast, benchmarking, a carrier's shared
  network). An IPv6 address with an IPv4 address inside it (mapped, NAT64, 6to4) is judged by that IPv4, and one
  that may hide an IPv4 where it can't be read (a network's own NAT64 prefix, `64:ff9b:1::/48`, or Teredo) is
  refused. Its redirects, 3 at most, are checked the same way, and a redirect's or a refusal's own answer is let go
  unread. It is fetched with no cookies and no referrer, within 15 seconds and 5 MB, and is shown only when its
  first bytes say it is a PNG, JPEG, GIF or WebP.
- **Show pictures has limits.** The page asks for an email's first 100 web pictures, each address once in its life;
  the rest stay grey. The host fetches 4 at a time, for all the tabs, the tabs taking turns, so one with many on
  their way keeps no other waiting for them all; none whose tab has closed by its turn, and each address once for the
  tab; every email of the tab that shows it is filled, once its own Show pictures is clicked. A tab takes 300
  addresses: one past them is answered as failed, unfetched, and those it took are still fetched. Once a tab's
  pictures come to 50 MB, the one that passed it is answered as failed, and so is every one still on its way: one
  already being fetched when it comes, one waiting its turn unfetched. Reaching either is logged once ("A thread's
  web pictures reached their limit …"). What the tab fetched stays with it until it closes, an email's that has left
  the thread among them, so no address is fetched twice.
- **A box that grows** as its pictures come, or its stylesheet where it's linked, keeps the thread at its bottom when
  the reader was there (a `ResizeObserver` on each box); his own scroll says whether he was. A browser tells a scroll
  a frame after it, when a box may have grown again: the page's own scroll to the bottom, still where the page put it,
  isn't taken for his.
- **The page's security policy** lets in pictures from the part's own files and `data:` addresses (`img-src`), and
  still no address on the web. Every picture in a box is a `data:` address the host made from bytes it checked, or
  one written into the email itself as a PNG, JPEG, GIF or WebP.
- **Junk:** the host gives the page no HTML for an email in Junk Email, which shows as text, its links off, as
  before. It reads no pictures for one, sent with it or on the web, even if the page asks.
- **Nothing of it goes to disk.** The HTML and the pictures are kept in memory, for the tab, and go when it closes.

Opening a thread, an email's pictures, Show pictures, and a link:

```
 Sean            Thread tab (webview)               Email part (pigeon)                Microsoft Graph, the web
   |                     |                                   |                                   |
   |-- opens a thread -------------------------------------->|-- the thread, as text ----------->|
   |                     |                                   |-- its newest 100, as HTML ------->|
   |                     |                                   |-- each new one made a tree, in a  |
   |                     |                                   |   worker: 2 s in all              |
   |                     |<-- the thread; each email's tree, |                                   |
   |                     |    once (later posts, its key),   |                                   |
   |                     |    but junk's, over 1 MB, past a  |                                   |
   |                     |    limit, past 64 MiB or 0.2 s of |                                   |
   |                     |    the tab's copy, or not reached |                                   |
   |                     |-- builds the emails and lays them |                                   |
   |                     |   out, newest first, counting     |                                   |
   |                     |   what each costs, its build too: |                                   |
   |                     |   1.25 emails' worth              |                                   |
   |                     | [past its limits: its text shows, |                                   |
   |                     |  cut at 1.2 s; past the read's:   |                                   |
   |                     |  older ones left out]             |                                   |
   |                     |-- asText {why} ------------------>|-- logged                          |
   |                     | [a box with pictures sent with it |                                   |
   |                     |  comes within 200 px of view]     |                                   |
   |                     |-- pictures {id} ----------------->|-- those its tree shows, in the    |
   |                     |                                   |   queue: inline ones first, 3 MB  |
   |                     |                                   |   each, 30 reads at most -------->|
   |                     |<-- pictures {Content-ID: data} ---|   [kept for the tab]              |
   |                     | [the read failed, or no sign-in]  |                                   |
   |                     |<-- pictures {failed} -------------|-- a failed read logged            |
   |                     | [asked again at the next read]    |                                   |
   |-- Show pictures --->|-- webPicture {id, url}: its first |                                   |
   |                     |   100, each address once -------->|-- in the email's own tree? https, |
   |                     |                                   |   public; 4 at a time; 3          |
   |                     |                                   |   redirects at most ------------->|
   |                     |<-- webPicture {url, data} --------|   [15 s, 5 MB, a picture]         |
   |                     |<-- webPicture {url, failed} ------|   [refused, not a picture, or     |
   |                     |                                   |    past the tab's 300 or 50 MB]   |
   |-- clicks a link --->|-- openLink {url} ---------------->|-- opens it, https only            |
```

### My calls, for Sean to check

- **The light box**, whatever the theme. An email written for a white page reads as its sender meant it; in a dark
  theme the box stands out.
- **Show pictures is for that time only.** A reload, or the thread opened again, asks again; nothing remembers a
  sender.
- **The copies agents read stay text**, so an agent reads what Graph's text form gives: no layout, no pictures.
- **The HTML of a thread's newest 100 emails** is read and kept; older ones of a long thread show as text, and so
  does one that newer emails push out of the 100 while the tab is open. One that comes back into them, as a newer
  one is deleted, shows as HTML again.
- **An email whose HTML is over a megabyte shows as text**; a picture sent with an email over 3 MB, and a web picture
  over 5 MB, stay grey.
- **An email's pictures not marked inline are read up to 5 MB, smallest first**, when its HTML shows a picture its
  inline ones don't hold. So up to 5 MB of the photos sent with a reply may be read to look for a signature picture
  the reply doesn't carry, and a picture the HTML shows that is a big unmarked attachment past those 5 MB stays grey.
- **Show pictures loads an email's first 100 web pictures**, and a tab fetches 300 addresses and 50 MB of them at
  most, 4 at a time: enough for any newsletter, and no email can make the tab fetch without end.
- **A tab keeps the web pictures it fetched until it closes**, 50 MB at most, an email's that has left the thread
  among them, so no address is fetched twice.
- **`@media` rules are left out**, so an email made to change for a narrow screen shows its wide form, scrolling in
  its box. So is a style block whose `media` holds on some screens only, as one that asks for a width, or on none
  (`print`), and one whose `type` isn't CSS *(my call, in the build, after the seventh review, which found a block for
  print hiding an email's header, and one for a narrow screen its words)*. A query that asks for any feature counts
  as holding on some screens only, as the page doesn't know the width, or the rest, Chromium will give the box.
- **A style rule whose selector the page can't tell the cost of is left out** (`~`, `:empty`, the `*-of-type` ones,
  `*=` and `~=`, `:has(`, `:lang(`, brackets inside brackets…), and so is what is past the budget or 300 ms of
  matching; an element such a rule styles shows without it. Every `~` is left out, though Chromium matches some
  cheaply (`.a ~ b`), as the cheap ones are hard to tell from the costly (`:last-child ~ b`, `:is(.a, .x) ~ b`). Of
  43 rules common in email templates and in hacks for one mail app or another, 8 are left out: two for Gmail only
  (`u ~ div .email-container`), one for Android 4.4's mail app (`div[style*="margin: 16px 0"]`), `img[src*="spacer"]`,
  `.email-body:lang(ar)`, `li ~ li`, `p:empty` and `p:first-of-type`. The review that found the costly ones
  suggested allowing `~=` and a clock of about 200 ms. `~=` looks through a whole value as `*=` does, which Chromium's
  search does slowly when written with `i`, so it is left out. The clock is 300 ms: one selector within the budget
  can take about 1.1 s anyway (480 million at the slowest rate found, 2.36 ms a million; 0.97 s found), so a shorter
  clock would cut a big email's rules on a slow machine without making the costliest email quicker. What keeps a
  selector within its build's time is its cost, foretold at 2.5 ms a million, a little more than the most a unit
  took here (2.36, a short `:is()` list) *(my call, after the second re-review; it was 2 until the third)*: one that
  wouldn't end in time isn't begun, and the build stops there. So a selector of 480 to 500 million is within the
  budget but never fits a build, and its email shows as text, where one past 500 million is passed over and its
  email built without it *(my call: only an email made for it comes near)*. An `:nth-child()`'s cost counts
  the siblings Chromium walks to find each element's place, 32 a side at most *(my call, after the third
  re-review)*: uncounted, such checks on elements each after 32 others took 3.4 to 5.1 ms a million, and an email of
  them held the tab 2.55 s. Once a walk passes 32, Chromium keeps the parent's places and walks no more, but the
  count still charges each child of a long list up to 64: a 10,000-row table's seven striping rules count 441
  million, where Chromium takes about 2 ms for all seven, so an eighth would be left out. Uncapped, the count would
  charge such a list far more.
- **The page parses no email; the host makes its tree with parse5, in a worker** *(not asked)*, rather than the tab
  freezing on one. The fifth review found that Chromium took 10.6 s to parse a `<bdi>` around 50,000 line breaks,
  which this note had left as a known limit, and held it against the build's aim that no email can freeze the tab.
  Counting what Chromium's parser would go through answered that for a day, until the sixth review got past the count
  four ways (*How it was checked*); its slow paths can't all be known, so the page doesn't use it. The host and the
  page now read one tree, so the pictures the host reads are those the page shows, character references and SVG
  parts among them. The tree's limits (200,000 elements made, 60,000 kept, 500,000 attributes, 4 million
  characters), the 2 s deadline, the 256 MB heap and a read's 2 s (5 s until Sean's rule of 2 s) are mine.
- **parse5 is a new runtime dependency** of the email part *(not asked)*: the tree needs a parser that builds the
  standard's tree outside a browser. It's pinned to one version (7.3.0, then 8.1.1 from 2026-12-22: *parse5 8.1.1*,
  below), as the email the page shows is the tree it
  builds, so a new version changes how emails look and needs the tree's and the page's tests run again. It ships in
  the extension's `node_modules` (`build-manifest` adds it to the root `package.json`), with `entities`, its one
  dependency.
- **The layout limits are mine** (*How it works*), each set from Chromium's times for its slow path, in what the page
  can count as it builds: elements nested, words and elements on the lines of boxes, runs and stretches, quotations,
  numbered items, and what its words cost. An email past them shows as text rather than as written: the price is
  that some emails Chromium would lay out in time show as text (*Known limits*). Some counts are cautious where that
  is cheap: a stretch of shaped words isn't counted afresh after a block inside its block, nor in an email's text
  after a line break, so an end comes sooner than it must, unseen.
- **The time an email may take is 1.2 s, and a read's 1.25 times that** *(my call, in the build, for Sean's rule of
  2 s for an email, in the seventh review)*. Each path's most is where Chromium took about 1.2 s, and the paths'
  shares are summed, as an email near several at once took them all; a read spends 1.25 of them, newest first. With
  the host's 2 s at most for a read's trees, a thread's open and each read stay within Sean's 2 s for the page, at
  the price of a thread of several long emails showing its older ones as text, or in Outlook only (*Known limits*).
- **A box's build is timed, not counted, and one email's is 1.2 s at most** *(my call, in the build, after the
  seventh review)*. The page's own work building a box is in step with its tree, so it was left out of the read's
  budget, until the seventh review found reads of boxes built and then shown as text over 2 s. Its time can't be
  told before the build as Chromium's can, so the page's clock times it, read every 256 steps, which costs a build 3
  to 8%. A build stopped at 1.2 s shows its email's text from then on, as one past its limits does, rather than being
  tried at each read. One stopped sooner, as the read's time ran out, is built again only by a read that can give it a
  quarter more time than it had, or the whole 1.2 s; else its text shows, counted *(my call, after the re-review of
  the seventh review)*. The re-review found such an email given the same time at each read, as the boxes built before
  it cost no building but their loads, so it was stopped each time and left out with the emails before it. A quarter
  more lets a build that nearly finished finish. An email the page has built once with nothing to show isn't built
  again at each read either.
- **The tabs share one worker for their trees, and a tree's 2 s count its wait in it** *(my call, in the build,
  after the seventh review)*, rather than a worker for each tab, each with its heap of up to 256 MB. A tab he opens
  closes the others but those holding a draft, yet tabs brought back after a reload stay, a check reads every open
  tab, and it reads a tab again when it comes while the tab is being read. So an email whose tree waited out its time
  for another's slow one shows as text till the next read, rather than its view coming after both. A read overtaken
  stops its tree, and the one that overtook it keeps its time, so the tab's view comes within 2 s of the first.
- **A post gives the page each tree once, and its trees while they come to 64 MiB and about 0.2 s of the tab's
  copy**, newest first *(my call, in the build, after the seventh review; the copy's count and the sending once after
  its re-review, which suggested both)*. VS Code makes each post's JSON on the host's thread, and again for its RPC: a
  thread of 100 emails whose trees came to 382 MB held it 1.75 s, and one of 20 whose trees were of control
  characters, which JSON writes six to a character, passed V8's longest string, so the post failed and the tab never
  had the thread. 64 MiB is 16 trees at the tree's limit of 4 million characters. The re-review then found the tab's
  copy of a post, which VS Code's webview frame makes before the page's read begins, the longer part: it grows with
  the arrays and strings in a post more than with its characters, and nightly reports are dense in both, so 46 of
  them, 42 MiB, held the tab 2.6 s at the first read and 2.4 s at each later one, and 60 held it 3.0 and 2.9 s. A
  post's trees are counted now as that copy takes them, a character one, an array 120 and a string 17 (about 1.5,
  180 and 26 ns in a tab, as the review's harness timed them with the frame's second copy added), to 128 million,
  about 0.2 s, or six such reports; and each tree goes once, as the page keeps it till its box is built, so a later
  post names its email by its key alone and costs the tab little to copy. A page loaded again says it's ready, and is
  sent them all again; so is the next post after one that failed. The emails past the caps show as text, and the log
  says so once while as many are, not at each read.
- **What a letter costs is counted as if the box were a letter wide**, as an email can make it, and in the slowest
  font this machine has for the letter's script, as an email can name it. An ordinary email, in a box as wide as the
  tab, would be quicker, so the count is worst-case for most; but the page can't know an email's widths until
  Chromium has laid it out, which is the time it is counting.
- **An email's text is cut, not left whole**, where laying it out would take more than 1.2 s, with a line under it
  that says the rest is in Outlook: a long text shows its start, where a reader reads, rather than nothing.
- **A long text is cut into text nodes of 200 characters, an empty span ends a stretch of shaped words every
  1,000, and a word of 1,000 with no space gets a `<wbr>`** (*How it works*). The email's selectors don't see them.
  Checked in Chromium against the same text uncut, in a box, a cell, an inline-block, a float and a flex item, with
  each kind of wrapping, alignment, spacing, direction and line height: the same size, and its last letter in the
  same place, but for a line that doesn't wrap (`nowrap`, `pre`), which can grow a tenth of a pixel at an end where
  its font kerns a letter with the space before it. An empty inline-block of no width, tried first, changed a line's
  height where the email set it below the font's (it adds a line's height of its own), so it isn't used. The `<wbr>`
  *(not asked)* lets a line break inside a word that long, which only a word too long for its line breaks at anyway.
- **Where an end or a `<wbr>` goes, seams and joints, is mine**: the joining scripts are a list (Arabic, Syriac,
  N'Ko, Mongolian, Mandaic, Manichaean, Psalter Pahlavi, Phags-pa, Adlam, Hanifi Rohingya, Sogdian), and so are the
  marks that join nothing to the letter after them (those of no script's own, Thai's and Lao's). Each was checked in
  Chromium with an end and a `<wbr>` at every seam, and apart at every joint, of sentences in 18 scripts and five
  fonts: at a seam, nothing moved but kerning pairs, by a fraction of a pixel each; at a joint, a Chinese or Japanese
  stop's space (16 and 22 px), a Tamil letter after its virama (6 px) and an Arabic lam-alef (2 px). A joint is taken
  only once 2,000 characters have gone with no seam, which a text of words never does, so that a text with none (Arabic
  letters and emoji in turn, 45 s with no end) is laid out in time; and never next to a joiner or another format
  character.
- **The text view's steps are `emailHtml.js`'s, written twice**: `media/thread.js` shows an email's text when
  `emailHtml.js` isn't there (it's a script of its own), so it has its own copies of the cutting, the ends, the
  `<wbr>`s and the count of what its words cost, and a test holds the two to each other.
- **The box's stylesheet is made by the page, from its text on the page**, not linked, so that Chromium lays a box out
  once (*How it works*). The host reads `media/emailHtml.css` when it writes the tab's page; a failed read is logged,
  and the boxes link the file then, as they do where the page can't make one.

### Known limits

- **Where a web picture's address points is not looked up** before it is fetched: a public name whose address is
  this machine's or its network's is fetched, as only an address written as an IP is refused. Its redirects are
  checked the same way.
- **The look is the page's rebuilding, not Outlook's**: positioned layouts, background pictures, web fonts and
  `@media` rules are left out, and a rule whose selector Chromium can't read gives nothing, nor does one past the
  style blocks' budget or their 300 ms, one whose cost the page can't tell (`~`, `:empty`, `*=`, `:has(`…), or one
  of over 500 characters.
- **A picture sent with an email over 3 MB, or not found in 30 reads, stays a grey box**, as does one among its
  unmarked pictures past their first 5 MB; **Open in Outlook** shows it. An unmarked attachment that isn't a picture
  (`image/…`) isn't looked in.
- **The pictures sent with a thread's emails have no limit across the tab**: each email's are read as its box comes
  into view, 30 reads of 3 MB at most for each, its unmarked pictures 5 MB of them.
- **Measured in one Chromium**: the slow paths were found, the limits set and the letters' costs taken in Chromium
  159, Playwright's headless shell, on Linux with its fonts, on this machine. VS Code's Chromium is another version,
  on another machine, and other fonts change where a text's characters fall back to another font, and what they
  cost. The limits leave room under Sean's 2 s, but a slow path may be slower, or found only, elsewhere.
- **The layout limits know only the slow paths found** (*How it works*): one not among them isn't counted, and laying
  out such an email can still hold the tab. At the limits, the slowest emails found take the page 1.24 s, and the
  slowest read 1.56 s, in a tab 220 px wide: a Tamil text cut at its 1.2 s, then another cut at what was left.
- **The limits count what an email holds, not the time it takes, so some emails Chromium would lay out in time show
  as text**: more than 64 inline elements nested in one block, or 1,000 quotations, however short; on the host, over
  60,000 elements in its tree, however quickly laid out (70,000 `<br>`); and what its words cost, counted as if its
  box were a letter wide: a report of 12,000 rows (36,000 cells, 680 KB), which Chromium lays out in 0.3 s, shows as
  text, its elements counted at what a numbered list item took; and so does an email of 10,000 Myanmar letters in
  long words (30 KB), however wide its box. A big email may hold parse5 past the 2 s deadline on a very slow machine:
  it shows as text. (One tag with tens of thousands of attributes held parse5 7 past it; 8.1.1 goes through 30,000 in
  about 20 ms.)
- **A long thread may show its older emails as text, or leave them out**: a read lays out what one and a quarter
  emails may cost, and a big newsletter or a long text near its own most leaves little for the emails before it, so
  their boxes show as text and their texts are cut, or left out with the line that says the older emails are in
  Outlook, though Chromium would lay them out in time. A thread of 300 newsletters (the 29 public templates in turn),
  the newest 100 with HTML, shows its newest 151, 90 of them as written. An email whose build needs more than what
  the newer emails' boxes leave of each read, and less than 1.2 s, is stopped at the first and left out with the
  emails before it; from the next read it shows as text, with theirs, unless a read can give it a quarter more time
  or the whole 1.2 s, so one that needs a little more than each read leaves stays text, though it would be built.
- **A long text is cut where a wider tab would lay it out whole**: what its words cost is counted for a tab 220 px
  wide, the narrowest VS Code makes. 85,000 Myanmar letters in words of 1,000 show; a megabyte of Latin words shows
  whole.
- **An end or a `<wbr>` can show a little**: at a seam between two letters, a kerning pair is drawn apart by a
  fraction of a pixel; at a joint (*My calls*), more, but a joint is taken only where 2,000 characters have gone with
  no seam.
- **`test/emailLayout.test.js` takes about 18 s**: its emails are each at a limit's edge, of up to 270,000 characters,
  built in jsdom, which since jsdom 29 builds them about 30% slower (jsdom 25: 14 to 15 s; both measured alone,
  2026-12-22). Under `make test`'s load the file went past the 20 s the Email part's tests allowed one, and past the
  60 s they allowed next when other sessions' test runs had the machine at twice its capacity. They allow 120 s now
  (`--test-timeout`; Sean, 2026-12-22 and 2026-12-24), as Teams' and Jira's do since 2026-12-23: on a busy machine
  Jira's `test/host.test.js` went past the 60 *(my call)*. On 2026-12-24 it went past the 120 too: what each window it
  started had registered stayed, so a thousand of them heard each change of a setting or of the focus. It and Teams'
  now let go of what a stopped window registered, as VS Code does, and take 53 and 75 s alone.
- **The page shows parse5's tree**, the HTML standard's as parse5 8.1.1 has it (7.3.0 before 2026-12-22). Where
  Chromium's parser has changed since, an email shows as parse5 reads it: the one change found, what a `<select>`
  holds, which both versions leave out, is inside a form field, which is left out with all it holds anyway.
- **An email shown as text for its size or cost has no way to show as HTML** in the tab; **Open in Outlook** shows it.
- **A web picture that couldn't be fetched stays a grey box** until the tab is opened again: the host keeps the
  failure for the tab, and the page asks for each address once. So does one past an email's first 100, or past the
  tab's 300 addresses or 50 MB.
- **An email shown as text** (Junk, over a megabyte, past the newest 100, its HTML not read, too big or too slow to
  go through, too costly to build or lay out, or past what a post may carry) has the text form's limits: a link of
  several words shows only its last word as the link (*Known limits*, above).
- **A thread's first open waits for both reads**, the text and the HTML, and for each new email's tree (about
  15 ms for 300 KB, the first 70 ms, 2 s at most in all), before it shows: a thread whose newest email holds parse5
  to the deadline shows at 2.0 s.
- **A read can hold the tab up to about 1.7 s** (the seventh review's and its re-reviews', under Sean's 2 s): the
  page builds and lays out 1.25 emails' worth, 1.5 s, and its copy of the post, which the host keeps to about 0.2 s,
  comes before it. A thread of nightly reports of 12,000 rows, each built and then shown as text, takes it 1.3 to
  1.5 s at the post that first carries their trees, at 220 and 1,280 px, whether it holds 15 of them or 60, and 0.8
  to 1.4 s at later reads, whose posts carry none; 38 emails of 47,000 empty paragraphs 1.64 s, 1.68 s with the
  frame's second copy, and 0.29 s at later reads; a read that ends at a costly selector, after builds that took its
  time, with the post's copy near its cap, 1.38 to 1.63 s, 1.41 to 1.67 s with the frame's copy.
- **A selector's time is foretold from its cost, at a little over the most a unit of it took here** (2.5 ms a
  million; 2.36 found): one slower than that, on another machine or of a shape not found, can take a build past its
  time by what it takes over its cost (*Styles*), and a build that so runs 1.2 s shows its email as text from then on.
  And as most shapes take a third of that or less, a build near the end of its time may stop before a selector that
  would have ended in it: a crafted email with a selector near the budget's most shows as text, or waits for a read
  that can give it more. One with a short `:is()` list above 58,500 elements, 495 million, held the tab 1.2 to 1.5 s
  at 2 ms a million; at 2.5 its selector is never begun, and it shows as text in 0.06 s. One of 440 million is begun
  and takes 0.95 to 0.97 s, and its build then stops at its 1.2 s: alone, the email shows as text in 1.22 to 1.23 s.
  After newer emails, a read takes up to 1.56 s (1.58 s with the frame's copy), and the email shows as text then,
  or, in 7 of 10 runs, is left out till the next read, which shows its text in 4 to 78 ms, or, when its build had
  stopped short of 1.2 s, builds it again for 1.20 to 1.28 s.
- **An email whose tree waits out its time in the worker shows as text till the next read**: when a check reads two
  tabs and the first's newest email runs to the 2 s deadline, the second's emails show as text at 2.0 s, and as
  written at a later read, the slow one as text. A tab opened while the one it closes is having a slow tree made
  shows in 30 ms when its emails are ordinary, as that tree is stopped; one that stays open, as it holds a draft,
  keeps the worker till its tree's 2 s are up, and the new tab's trees wait for it within their own 2 s. And an
  email slow on its own, asked for while another tree was in the worker, however briefly, is counted late rather
  than too long, so its tree is made again at the next read, 2 s of the worker each time, till a read asks for it
  alone; it shows as text meanwhile.
- **A post carries 64 MiB of trees at most, and what the tab copies in about 0.2 s**: a thread of emails whose trees
  come to more shows its older ones as text (84 of 100 emails of 3.8 MB trees, and all but six nightly reports of
  12,000 rows). The post that first carries them holds the host's thread up to about 0.28 s, for VS Code's JSON, the
  window's 0.1 to 0.2 s, and the tab up to about 0.23 s for its copy; a later one carries only new or changed emails'
  trees, and holds the host's thread about 0.11 s for sixty reports' text.
- **The page keeps the trees it was sent till their boxes are built**, while each post names their emails by them:
  as much as one post may carry, two while a post is handled. With a newest text that takes each read's time, so
  the trees before it are never built, the page's heap was 67 MB with 16 trees of 4 million characters, 54 MB with
  four of attributes and 34 MB with six nightly reports, against 3 MB with none (the second re-review's, after a
  collection). Before, a post's trees were let go once it was handled.
- **A text is gone through whole before it's cut**: a line of 8 MB of Myanmar letters takes the page 1.0 s in a tab
  220 px wide (1 MB 0.91 s), cut at its 1.2 s.

### How it was checked

(Some of the limits named here were lifted since, and are no longer in *Known limits*: those of the page's parser, of
the count, of character references and of the pictures the host finds, with the tree, after the sixth review; and the
23 s for 300,000 letters in a box 1 px wide, with the count of what words cost.)

- **Tests**, in the part's suite and `make test`, reaching no network: the tree and its worker
  (`test/htmlTree.test.js`, `test/htmlTreeWorker.test.js`); the building, in jsdom (`test/emailHtml.test.js`: what is
  kept and left out; nothing runs, loads or submits; the styles, the cascade and the style blocks; links; pictures;
  the pieces and the stretches' ends); the layout limits, the load and what words cost (`test/emailLayout.test.js`);
  the page's boxes, their stylesheet, their pictures, Show pictures, the text's blocks and its cut, and a read's
  budget (`test/threadPage.test.js`); the reads (`test/mail.test.js`); which web pictures may be fetched, the
  fetch, and an email's pictures from its tree (`test/pictures.test.js`); the host's trees, pictures, web pictures
  and policy (`test/thread.test.js`).
- **Each check broken in turn**: 28 in the rebuilding, 18 in the page and 38 in the host, each caught by a test.
- **A fresh review** of the branch, by an agent that hadn't built it, found nothing critical and 17 things to fix: 15
  in the code (among them an attribute named `constructor` that blanked the thread, style blocks with no budget, Show
  pictures with no limits, `localhost.`, and reads of attachments the email doesn't show), each fixed with a test
  that failed before the fix, and 2 in this note's wording.
- **A second review**, of those fixes only, by another agent that hadn't built them, found 12 of the 17 fixed and 5
  in part, and 6 new things, one important and none critical. Each is fixed here with a test that failed before the
  fix, and each fix was then taken out in turn and caught by a test:
  - the style blocks: a block read once for each semicolon in it (300 KB of `a;` took 8.1 s), `:has(` written with
    a CSS escape, and, found while fixing them, a selector of 60,000 escaped brackets whose specificity took 4 s;
  - an address with two dots at its end (`https://127.0.0.1../`), and the IPv6 forms that hide an IPv4 out of reach;
  - Show pictures' limits stopped what was kept, not what was fetched, and the 300 refused pictures already taken;
  - one tab's many pictures on their way kept every other tab's waiting;
  - a second picture coming within a frame of the first left a reader above the bottom;
  - a read overtaken by a newer one kept its own HTML, so an email only the newer one saw got no pictures; and
    `<image>`, which the page shows as a picture, wasn't one to the host;
  - a picture missing from an email had every photo sent with it read to look for it;
  - the HTML of more than the newest 100 emails was kept, and the pictures of an email that left were never let go.
  One more, a named character reference in an address, is a known limit (above).
- **A third review**, of the second review's fixes only, by another agent that hadn't built them, found 6 of the 9
  things it checked fixed and 3 in part, and 5 new small ones. Each is fixed here with a test that failed before the
  fix, and each fix was then taken out in turn: 13 ways in the style rules, 13 in reading an address and 12 in the
  host's keeping, each caught by a test but one, the full tab's shortcut for a new picture, which the queue then
  answers the same way, later. The fourth review took out three more ways that no test caught; each has a test now
  (below):
  - the style blocks' budget counted rules, selectors and declarations, not what matching them costs: a selector
    with combinators in nested brackets, `:is(:is(x ~ b) ~ b) ~ b`, took 4.7 s over 400 elements, from 2.8 KB of
    style. Measured in Chromium, what can cost the email's size squared is a combinator or an `of` inside brackets,
    a `~`, and `:lang(`. Those are passed over now, as `:has(` is, each of a list in brackets counts as a selector,
    and the rest are matched within a budget of what they cost (*Styles*, above);
  - an email that came back into the newest 100 stayed text, and what left them was let go only when a new email
    came;
  - a picture already on its way when 50 MB was passed was still shown, and that check, and the one that keeps
    HTML to the newest 100, had no test;
  - `<image-x>` was taken for an `<image>` tag, and so was a tag whose name runs on past a no-break space; and
    other spellings of a reference in an address were read otherwise than the page reads them: a number without
    its `;`, or of 0 or a surrogate, a name in capitals the standard doesn't have (`&Amp;`), and `&amp` without its
    `;`;
  - the tests used real DNS services' addresses; they use ones kept for documentation now (`203.0.113.7`,
    `2001:db8::`);
  - and this note claimed more than the code did: that the styles cost the page in step with their size, that a
    reply's photos aren't read, that numeric references were read alike, and that reading every name took the
    whole table. Found while fixing them: its picture of the Teams email named a real person; it names Ben Carter.
- **Merged with main**, at `3fafd3a1`, in a scratch clone: main's tap on a message changes the same page (its
  `thread.js`, `thread.css` and their tests), and git merges the two on its own. `make test` on that merge passed.
  Found while checking it: an email's class names were kept. They are left out now, with a test that failed first.
  This note said the tab's rules for its own classes (`table.body`, `td.header`, `img.avatar`) reached an email's;
  they don't, as the box is a shadow root. The check that seemed to show them reaching drew the email outside the
  box, as the fourth review found (below). Leaving class names out stays: the email's rules for them are on its
  elements already, and one named as the box's own would take the box's rules.
- **A fourth review**, of the third review's fixes, by another agent that hadn't built them, found 8 of the 12 things
  it checked fixed, 3 in part and 1 not, and 6 new ones, two of them important. Each is fixed here, and each fix was
  then taken out in turn and caught by a test: 38 ways in the host's reading of tags, 12 in its references, 4 in the
  tab's keeping, and 28 in the page's style rules and its building:
  - **The extension host could be frozen.** Its pattern for an `img` tag took 162 s on a megabyte of `<img "`, from
    the page asking for an email's pictures. It now reads tags by the HTML tokenizer's own steps, each character
    once: that megabyte takes under 50 ms, and a megabyte of real `img` tags 31 ms. Run in Chromium against the
    parser over 6,000 pieces of HTML and tag soup, it finds the pictures the parser makes, no more and no fewer, but
    in SVG and MathML (*Known limits*). HTML over a megabyte, which shows as text, isn't gone through for pictures.
  - **The style budget could be got past.** Chromium's checks walk comments, words, siblings and whole values, which
    the budget didn't count: `div:first-of-type br` took 12.4 s on 543 KB, and the page froze for 2.0 to 7.0 s. Only
    selectors whose cost the page can tell reach the engine now, the email's comments taken out and its words made
    one text first, its class names and attributes counted, with a clock (*Styles*, above). Each email the review
    built to break it now takes the page 150 ms at most, the parse with it, but one of nested `dir="auto"`: 1.8 s,
    nearly all Chromium's parse (below).
  - The reason given for leaving class names out wasn't true (above).
  - Three fixes had no test that caught them taken out: a bracket left open at a selector's end, the newest 100 that
    a read's keeping covers, and a failed read letting go of what left them.
  - The host takes Content-IDs from parts the page leaves out (*Known limits*).
  - Nested `dir="auto"` took Chromium 11.6 s to parse at 357 KB, and the page as long again to build. The page now
    gives such an element its attributes once its children are in, so its own work is in step with its size; the
    parse is a known limit, and is slow in more cases than nesting (*Known limits*).
  - This note claimed more than the code did: that no email's style block could hold up the tab, 561 ms for the
    costliest email the budget lets through, numbers from 128 to 159 read as written, that a quote in a value out of
    quotes only left a picture grey (it was what froze the host), that the host took pictures from the HTML as the
    page takes them, and that only one way of taking out the third review's fixes was missed.
- **A fifth review**, of the fourth review's fixes, by another agent that hadn't built them, found the host's side
  correct and linear, and four important things, two minor, and six claims of this note beyond the code. Each is
  fixed here, and each fix was then taken out in turn: 22 of 23 ways caught by a test, the one left (a property's name
  with a digit or a capital let through) changing nothing, as names are made small first and none has a digit:
  - **A `+` froze the page.** It makes Chromium look at the element before each one on the way to the top, which the
    budget didn't count, and the clock can't stop a selector already running: `:is([z0],…) + div > b` kept the page
    busy 26 s at 234 KB and 75 s at 351 KB. The element before each one is counted now, with its class names or
    attributes, and a `+` right after a `+` is passed over: those emails take the page 68 and 90 ms, and
    `[y] + div > b` over 930 KB 306 ms (5.5 s before).
  - **One element of many attributes froze the page**, with no style block: 60,000 took 9.2 s (305 KB), and
    190,000 135 s (1 MB), as the page went through them all. Only the names it may keep are read now: 19 and 66 ms.
  - **Custom properties froze the page**: 40,000 in a style attribute (350 KB) took 3.7 s, and 80,000 in a rule
    19.4 s. They're passed over as they're read now: 17 and 36 ms.
  - **Chromium's parse of `dir="auto"` was left as a known limit**, against the build's aim that no email can freeze
    the tab: a `<bdi>` around 50,000 line breaks took 10.6 s. It was counted then, with the parser's other slow
    paths, and an email past a limit showed as text; since the sixth review, the page parses no email (below).
  - The host missed every picture after an SVG part's `style` (or `script`, `title`…) left open (gone with the
    tree, below), and
    six edge cases had no test: end tags followed by a form feed or a `/`, an attribute's name ending at a `/`, one of
    the Windows-1252 numbers, a megabyte to the character, and a `+` counted as looking at the element only.
  - This note claimed more than the code did: that the style budget counted all a selector costs, that matching
    stops at 300 ms (the clock is read between selectors), that the costliest selector the budget lets through took
    410 ms, where the host misses pictures in SVG and MathML and which parts' pictures it takes that the page leaves
    out, and that 50,000 line breaks in a `dir="auto"` took 11 to 13 s, which is so when it's left open, or in a
    `<bdi>`, or closed inside a cell, a `<span>` or a `<blockquote>`; closed in the body, it takes 4 ms.
- **The count of what an email costs the page's parser**, built for the fifth review's `dir="auto"`, and replaced by
  the tree after the sixth review (below), was checked against Chromium 159's own parse of 72 emails (`DOMParser`, in
  Playwright's headless shell):
  - Each email the count passes over took Chromium 0 to 30 ms: 29 public templates (Cerberus, Foundation,
    Mailchimp's, Postmark's, Mailgun's, SendGrid's, Colorlib's, Antwort, and one of Lee Munroe's) among them, each
    10 ms at most, and a 307 KB email of the things emails are made of (cells with fonts left open, a reply quoted in
    a `dir="auto"`, links, tables 30 deep).
  - Each it calls too costly took Chromium 103 ms to 34 s, but four (*Known limits*): two past 60,000 elements (5
    and 19 ms), 20,000 words while a `<b>` waits 3,000 deep (11 ms), and a long reply in a `<body dir="auto">` with
    no `dir="ltr"` divs (15 ms). Among them: 300 formatting elements rebuilt in 300 paragraphs (2.9 s), 20,000
    nested divs and 20,000 `<p></p>` (1.8 s), 20,000 `<a><div>x</a>y` (7.5 s), 20,000 nodes in each kind of element
    whose words decide its direction (0.7 to 1.7 s), 30,000 `<body>` tags each with an attribute of its own (1.8 s),
    and a second `<body dir="auto">` before 20,000 line breaks (1.7 s).
  - Found while building it, and by a check from the session that merges: parse5's own slow steps, which no count
    sees, held the host's thread: one tag of 80,000 attributes 9.4 s, and 30,000 `<body>` tags 28.5 s. So the count
    runs in a worker, with a deadline; the host's timers ran on while it counted for 1.3 s. The worker's own test
    found that it kept the host running: a listener for its answers holds it again after it's let go, so it's let
    go after them.
  - Each check of the count, its worker and the tab's use of it was taken out in turn: 45 of 51 ways caught by a
    test. The 6 left: the start tag's share, which the node it puts in counts anyway; two of a `dir` a second tag
    gives, which count the same nodes either way; and three in the worker that only a crash or a race reaches: an
    error and an exit, each of which ends the count when the other doesn't, and an answer from a stopped worker.
- **A real Chromium** (Playwright's headless shell) ran the page and the rebuilding under a policy like the tab's,
  with a Teams-like email. The box, the band's colours, a picture sent with it, Show pictures and a link all worked,
  with no breach of the policy. Run again after the review's fixes, in real time over its DevTools pipe (in headless
  Chromium's virtual time, frames stop, and no `ResizeObserver` fires): a long address broke within the box, a box
  that grew 400 px as its picture came kept the thread at its bottom, and a reader who had scrolled up stayed there.
  After the second review's fixes: 300 KB of semicolons in a style block took 14 ms (8.1 s before), 20,000 elements
  with an escaped `:has(` 33 ms (about 1.5 s before), and a selector of 60,000 escaped brackets 6 ms. With two
  pictures 0, 1 or 4 ms apart, the reader stayed at the bottom; before, he was left 300 px above it. After the
  third review's fixes, through the page's rebuilding: `:is(:is(x ~ b) ~ b) ~ b` over 400 elements took 2 ms (4.7 s
  before), `:is(x ~ b) ~ b` over 2,000 5 ms (5.7 s), `:is(.a, .x) ~ b` over 40,000 52 ms (12.6 s), `:lang(xx) b`
  over 20,000 elements 500 deep 140 ms (4.1 s), and 200 rules of `:empty b` over the same 253 ms (11.1 s). After the
  fourth review's fixes, the review's own emails through the page: `:empty br` (781 KB) 66 ms (9.6 s before),
  `div:first-of-type br` (543 KB) 81 ms (12.4 s), `div:only-child br` 85 ms (12.8 s), `:nth-of-type(2)` over 40,000
  tags of different names 55 ms (6.1 s), 1,000 `[title*="…" i]` 15 ms (11.6 s), and 5 rules of `:not(:only-of-type)`
  23 ms (3.3 s); on the real page, its three 63, 93 and 30 ms (2.0, 7.0 and 3.1 s). Its nested `dir="auto"` took
  1.8 s (3.8 s), nearly all Chromium's parse. Elements with directions of every kind, `dir="auto"` and `<bdi>` among
  them, nested or not, each get in the page's copy the direction the parse gives them.
- **A sixth review**, of the fifth review's fixes and the count, by another agent that hadn't built them, ran the
  count against Chromium and got past it four ways, each an email the host passed whose parse held Chromium:
  - tags the count didn't know were slow: 59,000 `<video>` (864 KB) took Chromium's parse 29.5 s, 59,000 `<audio>`
    4.7 s, and 50,000 `<base>` 9.7 s;
  - what a `<noscript>` holds, which the count read as text and Chromium, with scripts off, reads as tags: emails the
    count stopped took Chromium as long inside one (3.0, 10.5, 1.8 and 31.3 s);
  - what a `<select>` holds, which Chromium 159 reads as tags and parse5 7.3.0 leaves out: 10.6 and 30.3 s;
  - `dir="auto"` around more than 510 nested elements, deeper than Chromium's parser nests: 2.7 s at 97 KB.

  It found the count's worker holding threads back too: three emails that each ran to the 2 s deadline held a
  thread's first open 6 s, five held it 10 s and the next thread's behind them, and a stop left the counts asked for
  before it running. 7 of 20 ways of breaking the count went uncaught. And the pictures the host read by the
  tokenizer's steps still differed from the page's: it took those in parts the page leaves out (a `select`, an
  `object`, a `video`, a `canvas`…), and missed those after an SVG part's `style`, `title`, `textarea`, `template`
  or `plaintext` left open. So the page now parses no email (*How it works*): the host makes its tree with parse5,
  and the page builds from it and the host reads its pictures from it; a read goes through its emails for 5 s at
  most (2 s since Sean's rule for the seventh review), outside the mailbox's queue, a stale read makes no more trees,
  and Email stopping ends those asked for before it. Each is tested.
- **The tree, against the page's own parse**: 45 ordinary emails were built in Chromium from the host's tree, and by
  the page as it was before from Chromium's own parse, each written out element by element: the fifth review's 29
  public templates, 8 forwards of four of them in a `dir="auto"`, a report of 12,000 rows, two newsletters 10 and 20
  times over, and five like Outlook's, Gmail's and Apple Mail's. Each had the same elements, attributes, styles and
  words, its texts' pieces put together again, and the same pictures; none had an end or a `<wbr>`. A report of
  20,000 rows (60,000 cells) has no tree and shows as text. The first run found one difference: an old email in
  quirks mode, whose class rules Chromium matches in any case, lost a colour; its matching document is now in quirks
  mode too.
- **Chromium's layout, hunted**: with the tree, the page's own time is in step with an email's size, and the hunt
  moved to Chromium's style, layout and paint of what it builds, where each slow path of *How it works* was found,
  with the times there. At each limit's edge, the slowest email found took the page 0.26 s; past it, the page showed
  the email's text within 0.16 s; and the text view's slowest, 250,000 "aא" on one line, 0.75 s.
- **The pieces and the stretches' ends, in Chromium**: 88 emails and texts of words in one or more scripts, in boxes
  from 1 px wide to the tab's width, took the page 0.9 s at most, in step with their size: 900,000 letters 1 px wide,
  broken anywhere, 0.91 s; 200,000 "a中" 1 px wide 0.87 s; and 150,000 Korean words 1 px wide 0.73 s (2.3 s before
  the ends). That is with the seams, the joints and the `<wbr>`s, as are these:
  - long words with no space, of ten scripts and marks, 100 KB and 900 KB of each, in a paragraph, as an email's
    text and in a box 1 px wide: 300,000 Myanmar letters took the page 0.57 s in a paragraph and as text (40 s before
    the `<wbr>`s), 300,000 Thai letters 0.09 s (13.4 s), and 150,000 Thai letters with a vowel sign each 0.09 s
    (4.6 s). In a box 1 px wide, 34,000 Myanmar letters took 2.5 s (36.7 s), as many Thai letters 0.33 s (10.4 s),
    and 300,000 Myanmar letters 23 s (over 60 s; *Known limits*); the rest, 0.35 s at most;
  - letters of the scripts that join beside a stop, a comma, a digit, a Latin letter, an emoji or a mark, 150,000
    and 300,000 of each pair, in a paragraph, 1 px wide and as text: 1.5 s at most, for 300,000 "م😀", which took
    45 s for 150,000 while nothing ended a stretch next to an emoji. Arabic letters with digits or Latin letters show
    as text, past the right-to-left limit;
  - where an end or a `<wbr>` changes what's drawn: a line of each of 18 scripts and kinds of text, in five font
    settings (two fonts on that machine), with one at each seam and then at each joint, against none. At seams, Han
    drew the same in each, and Thai, Myanmar, Khmer, Lao, Hindi and Korean the same or within 0.03 px; Latin, Greek
    and Cyrillic letters moved by their kerning, 6 to 22 px in all over 39 to 69 seams, Hebrew 2 px over 37 and
    Japanese 1 px over 19. At joints, a Chinese stop's space moved 16 px, a Japanese one's 22 px, a Tamil letter
    after its virama 6 to 7 px, an Arabic lam and alef 2 px, and digits 1 px over 20;
  - the earlier rounds' 131 attacks took the page 0.75 s at most, the text view's 250,000 "aא" on one line.
- **Sean's rule for the seventh review**, 2026-12-15: "Stopping rule for the seventh review: a time limit of 2 s, the
  same as the per-email limit. An email that holds the tab or the extension for under 2 s goes in Known limits, not a
  finding. Only something over 2 s counts as a finding." Before the review, the page was held to it in Chromium 159
  (Playwright's headless shell), with the box's stylesheet as it ships, and each email made to be at its limits by
  the page's own count (a load of 0.99), the page's time being its build, Chromium's layout and the next frame:
  - each slow script, in words of 50 to 2,000 and in one run, in a box 1 px wide (46 emails): 1.24 s at most, for
    Arabic in the Nastaliq font in words of 200; Myanmar 0.85 to 0.87 s, Syriac 0.57 s, Thai 0.5 s, Chinese 0.35 s;
  - several paths at once, each email at a load of 0.99 (24 emails): 1.24 s at most, Arabic in the Nastaliq font in
    64 nested spans with a border; 59,999 list items, as many as the host's tree may hold, 0.71 s;
  - Latin letters that kern ("AV" in two fonts, "11", "Yo" in Noto Serif), at the Latin limit: 0.84 to 1.11 s;
  - words with a format character between each two letters, at their limit (12 kinds): 0.92 s at most;
  - texts in a tab 220 px wide, each cut at its 1.2 s (23): 1.25 s at most, for Tamil letters with a vowel sign in
    one run; and texts of many links (8), 240,000 links of a word each among them: 1.02 s at most;
  - reads, at 220 and 1,280 px (13 threads): 1.56 s at most, a Tamil text cut and another cut at what was left; six
    Nastaliq emails of a load of 0.2 each 1.3 s; the 29 public templates 0.15 s; 300 newsletters, the newest 100 with
    HTML, 0.31 s.

  Each of these was over 2 s, found by those checks, and is fixed with a test that failed first:
  - the box's stylesheet, linked in it, came after Chromium's first layout of the box, which it then laid all out
    again: Arabic in the Nastaliq font near its limits took 2.5 s. The page makes the stylesheet now (*How it works*);
  - Latin letters that kern were counted at 2 µs each: 475,000 "AV", "11" or "Yo", at the Latin limit then, took 4.5
    to 6 s. They're counted up to 14 µs now;
  - a word with a format character between each two letters, in which the page can put no `<wbr>`, wasn't counted
    as growing with its square: 40,000 characters in a box 1 px wide took 1.5 s at a twelfth of the limit, and
    400,000 characters of Chinese 13.5 s as text;
  - links in an email's text weren't counted: 240,000 took 2.2 s;
  - and, earlier in the round: an email near several limits at once added their times (now its load); a long word of
    Myanmar letters in a box 1 px wide took 7.7 s, and 23 s for 300,000 (the `words` path); a long text took as long
    as text (its cut); and a thread of several emails, each near its limits, added theirs (a read's budget).

  Found by my own checks, under 2 s, and fixed with a test that failed first: a box built for a read but past its
  budget was watched and asked for its pictures; a read with a sliver left showed an email as its "rest" line alone,
  with none of its words, a space or a link's own cost included; and that line had no style of its own.
- **Each check broken in turn, this round**, the part's tests run against each:
  - the tree, its worker and the page's building from it: 93 of 103 ways caught by a test, and 3 more once tests
    were written for them. The 7 left: two that change nothing (only a style's first text taken, as parse5 makes a
    style's words one text; an element of another namespace kept, when its `svg` or `math` goes with all it holds);
    four in the worker that only a crash or a race reaches (no heap limit, a stopped worker's answer taken, and an
    error or an exit not an end, each of which ends it when the other doesn't); and one in code since replaced;
  - the seams and joints: 28 of 38, and the 10 left once tests were written for them;
  - the 2 s rule's checks (the load and its reason, what words, elements, kerned letters and a word the page can't
    break cost, a read's budget and order, the text's cut, its links, an email with none of its words to show, a box
    shown, the stylesheet the page makes, the host's text of it and a read's 2 s): 28 of 31 once a test was written
    for the boxes before one past a read. The 3 left change nothing: an email left out and the loop going on to
    older ones, which a read with nothing left leaves out too; and the stylesheet's text with its `&` or `<` not
    escaped, which the stylesheet as it ships has none of.
- **A seventh review**, of the branch against Sean's 2 s rule, by an agent that hadn't built it, ran the host, its
  worker and the page in Chromium 159 (Playwright's headless shell), with VS Code's work for a post replayed on Node.
  It found two important things and three minor ones. Each is fixed here with a test that failed first, and timed
  again after the fix with the review's own scripts:
  - **The page's build of an email wasn't counted to the read.** A box with nothing to show, or past its limits, was
    built in full and then shown as text, its build free: twelve nightly reports of 12,000 rows took the tab 2.2 to
    2.3 s at the thread's open, fifteen 2.7 to 3.0 s, eight emails of 47,000 empty paragraphs 2.5 s, again at each
    read, as an email with nothing to show was built each time, and seven emails of 448,000 attributes, shown, 2.9 s.
    Each build is timed now (*How it works*): those take 1.6 to 1.8 s, 1.7 s and 1.3 to 1.4 s, and the next read 1.0
    to 1.5 s.
  - **Reads waited for each other's trees in the one worker**, each with 2 s from when the worker began it, and a
    read gone stale went on making its tree. Two tabs read by one check, each with an email that holds parse5 to the
    deadline, showed at 2.0 and 4.0 s, and three at 2, 4 and 6 s; a tab whose open a check's refresh overtook, at
    4.0 s; and a thread opened while the tab it closed had a slow tree made, 3.7 s after its open, or 1.7 s when its
    own emails were ordinary. Now each shows at 2.0 s, and the ordinary thread in 30 ms.
  - Every post carried every tree: a thread of 100 emails whose trees came to 382 MB held the host's thread 1.75 s
    for VS Code's JSON, the window 1.28 s and the tab 1.01 s; and one of twenty whose trees were of control
    characters passed V8's longest string, so the tab never had the thread, and nothing was logged. A post carries
    64 MiB of trees at most now: that thread's post holds the host's thread 0.27 s and the tab 0.27 s, and the
    twenty's goes, 53 MB in 0.21 s. A post that fails is logged.
  - Style blocks for print, for a width or of another type were applied: one for print hid an email's header, and
    one for screens under 100 px its words. They're left out now, and the four cases show as Chromium shows them.
  - A comment in `media/thread.js` gave a letter's costs from before they were raised.
  - And, recommended: the tree's walk spread an element's children into a call, whose arguments 140,000 comments in
    a paragraph passed the stack with on the host's thread. It goes through them one by one now.

  Under 2 s, and in *Known limits*: a read of long emails up to about 1.8 s in the threads it tried (the re-review,
  below, found longer ones), a thread with a slow email at its 2.0 s deadline, a long line of Myanmar letters 1.0 s,
  and a post of 64 MiB of trees. Its strengths, timed again: nothing loads before Show pictures and no style leaves
  its box; an ordinary email shows in 17 ms; the host's thread is held 23 ms at most while trees arrive; and the
  build's clock costs it 3 to 8% (47,000 styled paragraphs 326 and 328 ms, were 307 to 329; 59,990 plain ones 102
  and 108, were 92 to 100). Each fix was then taken out in turn, the
  part's tests run against each: 48 of 52 ways caught by a test. The 4 left change nothing seen: a build stopped
  sooner, and one that took what was left of the read, each not left out by its own check, as the other check
  catches it (a build stopped sooner has taken what was left); an old box not let go when its email's new HTML isn't
  built, which holds memory till the next build; and a tree whose wait took all its time made anyway, as its timer,
  of no time, ends it at once as late.
- **A re-review of the seventh review's fixes**, by an agent that hadn't built them, with the same harness and Sean's
  2 s rule, found each of its findings fixed, and three things more. Each is fixed here with a test that failed
  first, and timed again with the re-review's scripts:
  - **The tab's copy of a post wasn't counted**, and it grows with the arrays and strings in a post more than with
    its characters, so the 64 MiB cap let about 70 nightly reports' trees through, and each read posted them again.
    Fifteen reports held the tab 1.6 s at the first read, 30 2.1 s, 46 2.6 s and 60 3.0 s, and 38 emails of 47,000
    empty paragraphs 2.7 s; those posts held the host's thread up to 0.98 s and the window's 1.6 s. Each tree goes
    once now, and a post's trees are counted as the tab's copy takes them (*My calls*): at the post that first
    carries them, those threads take the tab 1.30 to 1.44 s at 1,280 px and 1.46 to 1.49 s at 220 (60 reports 1.48
    and 1.53 s with the frame's second copy), and the empty paragraphs 1.64 s (1.68 s); at later posts 0.8 to 1.4 s,
    and 0.29 s. Their first post holds the host's thread 0.1 to 0.24 s, and the window's 0.15 to 0.2 s.
  - **An email whose build was stopped as the read's time ran out was given the same time at each read**, as the
    boxes built before it cost no building, so it was stopped each time and left out with the emails before it: a
    thread of three showed one at every read. One that can't have a quarter more time, or the whole 1.2 s, shows as
    text now, and that thread shows all three from its second read on.
  - **A style block in MathML was applied**, which Chromium doesn't do. Only HTML's and SVG's are now, and the six
    cases tried in Chromium match it.

  The seventh review's scripts, run again, found nothing slower: its threads of nine to fifteen nightly reports show
  9 or 10 emails in 1.39 to 1.47 s (were 8, in 1.53 to 1.71 s), eight of empty paragraphs take 1.64 s (were 1.71),
  seven of 448,000 attributes 1.22 s (were 1.38), and the rest as before. Each new fix was then taken out in turn,
  the part's tests run against each: 34 of 36 ways caught by a test. The 2 left only keep a tree in memory longer:
  one whose email's text shows for good, and one whose box is built. Not findings: a media attribute with a comment
  in it drops its block, where Chromium applies it (the safe way, and rare); and an email slow on its own, asked for
  while another tree was in the worker, is made again at each read (*Known limits*).
- **A second re-review**, of those fixes, by another agent that hadn't built them, found the three fixed, and the
  sending once right in each case it could build with the real host and page wired as VS Code wires them: the page
  loaded again, with a post made before its 'ready'; junk and back; the copy's cap moving; a read overtaken. It found
  one thread over 2 s, which those fixes hadn't caused, fixed here with a test that failed first:
  - **A read that took its whole time, then a costly selector at its end, with the post's copy near its cap.** The
    clock was read before each selector, but a selector, once begun, ran to its end: a build given the read's last
    50 ms began the 0.41 s one, and the two known limits, the read's and the selector's, added up, to 2.01 to 2.07 s
    with the frame's copy (1.97 to 2.01 s before those fixes). Looking for a costlier selector found the list of
    one-letter names (*Styles*), 0.72 s, which at a read's end took the tab 2.22 to 2.29 s (2.25 to 2.33 s). A
    selector is begun now only when its cost, at 2 ms a million (2.5 since the third re-review), would end within
    its build's time: the review's
    thread takes 1.55 to 1.60 s (1.59 to 1.64 s), at 1,280 and 220 px, and the one with the 0.72 s selector 1.53 to
    1.56 s (1.57 to 1.60 s). The seventh review's emails with style rules show as before, in 13 to 184 ms.

  Its other points, now in this note: figures that the logs didn't bear out (later reads, 60 reports at 220 px, the
  host's thread for a later post, the reads after the first of 46 reports); the trees the page keeps (*Known
  limits*); and an email whose HTML changes under its id, which is sent again, as the host did, but which no test
  held: one does now. Of its 11 ways of breaking the fixes, 9 were caught, that one wasn't, and one broke the read.
  Not a finding: a post that failed while the host had made another would leave that one's emails as text till the
  next post, but nothing makes two posts for one tab in one turn.
- **A third re-review**, of those fixes, by another agent that hadn't built them, timed them in Chromium 159 with the
  real host and page: the second re-review's threads took 1.53 to 1.57 s (1.57 to 1.61 s with the frame's copy). It
  found one email over 2 s, there on 7c8ad9c3 too, and one minor point, both fixed here with tests that failed first:
  - **A selector of `:nth-child()` checks on elements that each came after 32 others.** Chromium finds an element's
    place by walking its siblings, and keeps a parent's places only once a walk passes 32, so each check walked 32,
    which the count left out: such selectors took 3.4 to 5.1 ms a million. An email of 18,600 empty elements 50 divs
    deep, 142 KB, counted 497 million and held the tab 2.55 s (a list of such checks 2.18 s), and threads with it 2.86
    to 2.96 s, and 2.5 s again at the next read, as its build, stopped once it had run past its time, was tried
    again. The count takes in those walks now (*Styles*), and a build that ran 1.2 s, whatever it was given, isn't
    tried again. Those threads take 0.10 to 0.60 s, at 1,280 and 220 px: the email's build passes over the costly
    rule and runs to its end, and as the email has nothing to show, its text shows.
  - **The look-ahead came before the 300 ms clock**, so a selector after 300 ms of matching, which the clock would
    have passed over, stopped the build instead: an email of an `:nth-child()` rule and a list of 229 names showed
    as text, where 7c8ad9c3 built it as HTML. The clock comes first again, and a test holds the order.

  Its other points, now in this note: the 245 names' figures (a 13.5 KB email, 1.65 ms a million; the 1.86 was
  another shape's), the most a unit took (a short `:is()` list, so the page reckons 2.5), the heap the trees held,
  and the second re-review's 1.93 to 1.97 s, which left out the frame's copy. Its four ways of breaking the code
  found the order untested; I broke these fixes ten ways, and the tests caught all ten. Timed again after them: the
  second re-review's threads 1.53 to 1.62 s (1.57 to 1.66 s), the email of 229 names 0.92 s as HTML (its
  `:nth-child()` rule now past the budget, so it no longer turns on the order), the short `:is()` list's 0.06 s as
  text, and the seventh review's emails with style rules as before.
- **A fourth re-review**, of those fixes, by another agent that hadn't built them, found the three addressed and
  nothing over 2 s: the second re-review's threads 1.38 to 1.63 s (1.41 to 1.67 s), at 1,280 and 220 px; the third's
  0.10 to 0.61 s; the most a unit took 2.36 ms a million, 6% under the page's rate. It showed the order in Chromium
  with an email of ten short lists, which take matching past 300 ms, then the 245 names: as HTML in 8 of 8 runs, and
  as text in 4 of 8 with the two lines swapped. Its two minor points are fixed here. A test now holds an
  `:nth-child()` in a list (`:where()` of 35 of them), whose walks, left out, a change every test let through, held
  the tab 2.05 to 2.38 s. And figures of mine it corrected: the costliest selector begun (a short `:is()` list,
  0.97 s, *Styles*), the most a unit took (2.36, not 2.23), the third re-review's email of empty elements, which
  shows its text, and where Chromium keeps a parent's places (once a walk passes 32, not past 32 children).
- **A fifth re-review**, of those fixes, by another agent, found both addressed (the new case fails when a check in a
  list isn't counted, and each figure matches its log), and two more passages of mine wrong, fixed here: the email
  of the costliest selector begun doesn't always show as text at a read with newer emails, as this note said, but is
  often left to the next (*Known limits*); and the list of 100 names' 0.41 s had moved beside a figure of another
  shape (*Styles*).
- **Node's own fetch** gives a redirect back to `fetchWebPicture` with its address, as its checks need.

**Still to check, live:** the Teams email of *Why*, an ordinary email with a signature, a newsletter with Show
pictures, and a junk email as text, in VS Code against his mailbox.

### parse5 8.1.1 (2026-12-22)

GitHub's dependency alerts flagged parse5 7.3.0, high: a denial of service through how it pairs low surrogates
(GHSA-wp8c-jm64-5g84, CVE-2026-133245). Only 8.1.1 fixes it, with 18 more found with it (crashes, time or memory out
of proportion to the input, and what its serializer writes); 7 has no fix. Sean: "Can we check what they are and fix
them first." Built on the branch `parse5-8`, from main at `c202f680`; merged locally into main in `41569ab6` and
included in 1.1.54.

- **The versions.** parse5 8.1.1, pinned as before, in the email part and so in the root `package.json`
  (`build-manifest`). jsdom, which five parts test their pages in (agents, email, jira, pull-requests and teams),
  goes from ^25, on parse5 7, to ^29.1.1, on parse5 8: the newest whose Node range has 20.19, 22.13 and 24 (30 and
  later want 22.22 or 24.15). No parse5 7 is left in any lockfile, and `npm audit` finds nothing in all six.
- **An ES module, imported.** parse5 8 is an ES module only. Node requires one from 20.19 and 22.12, and VS Code
  1.94, the oldest Agentic Works runs in (`engines.vscode` ^1.94.0), has Node 20.16; so `htmlTree.js` imports it
  (`import()`, `loadParser`) rather than requiring it. The worker imports it once, before its first tree, and the
  import's time counts to that tree's 2 s; if it can't, each tree fails, and its email shows as text. `pictures.js`,
  on the host's thread, reads htmlTree's names and never loads it. A test runs both on a Node that can't require an
  ES module (`--no-experimental-require-module`): with parse5 8 required, it failed at the start (`ERR_REQUIRE_ESM`).
- **Its slow steps are gone.** In the worker, once started, parse5 8.1.1 goes through one tag of 30,000 attributes in
  about 19 ms (7.3.0: 1.3 s), one of 80,000 in 38 ms (9.4 s), and 30,000 `<body>` tags each with an attribute in
  24 ms (28.5 s); the heaviest email found under the tree's limits, 59,000 spans of eight attributes (4.9 MB), in
  280 ms; and 22 other shapes made to find a slow step in 5 to 250 ms (two runs of each, within 8 ms of each other).
  The worker, its 2 s deadline and its 256 MB heap stay, for a slow step it has that we haven't found.
- **The worker's tests** had held the worker with that tag of 30,000 attributes. Now a test worker holds its thread as
  long as an email's first comment says (`<!--hold 5000-->`), in one step, then makes the tree as Email's does
  (`test/heldTreeWorker.js`). For that, `htmlTreeWorker.js` makes its trees in a worker started from a given file
  (`treeWorker(file)`; Email's own from itself), and Threads takes one, for tests (`treeWorker`). Two tests hold
  Email's own worker to Email stopping, as the held one is held: a tree asked of it before the stop isn't made.
- **jsdom 29 reads two styles otherwise than jsdom 25.** The page sets each style an email declares on an element of
  its own and reads back those it keeps, so what it keeps is what the browser reads, and Chromium's versions differ.
  A display of two words: Chromium 124, VS Code 1.94's, reads `block flex` as `flex`, but `inline flow-root`,
  `inline flex`, `inline grid` and `inline table` as themselves, which are left out; Chrome 150 reads those as their
  one word (`inline flow-root` as `inline-block`), as jsdom 29 does and jsdom 25 didn't. Either is safe: left out, or
  kept and counted, an `inline flow-root` nested 33 deep with the inline-blocks. The page's test, which held jsdom
  25's reading, now holds jsdom 29's, with an `inline list-item`, which all three read as itself, left out (*How it
  works*, corrected). And Chromium reads small capitals from `font` (`font: small-caps 12px serif`), 124 as 150, as
  jsdom 25 did; jsdom 29, 28 and 27 drop such a `font` whole, its size and family too: that test is marked a known
  gap.

**Known limits:** jsdom 29 wants Node 20.19, 22.13, or 24 and later, and the tests ran here on Node 23.6.1, outside
it: npm warns, and they pass (30 and later don't run on it). A test of small capitals set by `font` is a known gap
under jsdom 29, which drops that `font` whole, though Chromium reads it; the page has no step of its own for `font`.
entities 9, which parse5 8.1.1 uses, says it wants Node 20.19 or later, which VS Code 1.94 (Node 20.16) hasn't; Node
doesn't check that when it loads a package, and the review imported parse5 and made trees on Electron 30.5.1, 1.94's,
in the worker as Email does. If parse5 can't be imported, each email shows as text and the log says only that its
HTML couldn't be gone through, not why.
Whether parse5 8.1.1 builds any email's tree differently from 7.3.0 was checked by the tree's and the page's tests,
as *My calls* says a new version needs, and by the review, which found the same trees for 30,429 HTML inputs; none of
Sean's emails was compared.

**Still to check, live:** a few emails as written in Email (an ordinary one with a signature, a newsletter with Show
pictures), on the installed Agentic Works; and, if one can be had, the same in VS Code 1.94, the oldest it runs in.
