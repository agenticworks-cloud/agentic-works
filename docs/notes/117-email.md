# 117 — Email: the emails that need you, on the Activity Bar

Back to [101](101-agentic-works.md).

A design, 2026-12-06, from a conversation with Sean on works5; he approved it the same day. Built on works5 from main at
`ffcab478`, 2026-12-06 and 2026-12-07; merged locally into main in `872a1bf` (2026-12-07), included in 1.1.38, and the
live checks against his mailbox still wait on him (*Checked against his Inbox*). It is described below as built. No PR;
the last commit with its plan is `5337594f` (`git show 5337594f:docs/superpowers/plans/2026-12-06-email.md`). What Sean
said or agreed is marked *(Sean)*; what I decided is marked *(my call)*, for him to check, and what the build decided
*(my call, in the build)*. The part's own page is [parts/email/README.md](../../parts/email/README.md).

Its second version, Sean's folders and a search, is described at the end, in [Folders and search (the second
version)](#folders-and-search-the-second-version) (designed 2026-12-08, approved the same day, and built that day;
merged locally into main in `19d97a6` (2026-12-09), included in 1.1.38). Its Inbox split into Focused and Other, as
Outlook splits it, followed on 2026-12-09, merged locally into main in `349af22` and included in 1.1.38 (*Focused and
Other (2026-12-09)*, there).

A Gmail beside Outlook, in the same part, is designed in [note 125](125-gmail.md) (2026-12-13, not yet approved).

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
  - the list is a VS Code tree, one line per email, so the badge shows in every window;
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
- **Codex for Ask**, as in [note 111](111-open-chat.md).
- **Other mailboxes**: only the signed-in account's own, not shared or delegated ones. A personal Gmail beside it
  is designed in [note 125](125-gmail.md).

## Anti-goals

- **The email in *Why* not counting.** Every check must let it through: it was in the Inbox, his address was in To,
  and a person sent it, as a forward of an alerting system's message.
- **A reply going where he didn't mean**: to the wrong people, before he finished writing, or twice after a Retry.
- **Mail he can't trust Agentic Works with**: email text on disk that others can read, or pictures and scripts from
  an email run in VS Code.
- **A sign-in that leaks.** Nothing another extension can reach hands out his tokens: no command, which any
  extension can run, and nothing Agentic Works gives other extensions.
- **Breaking Teams' sign-in** to share it.

## What there is today

- **The ms365 MCP server** reads and sends Outlook mail for Claude. It is how an Ask chat can read a thread.
- **The Teams part's Microsoft sign-in** ([Teams note 201](../../parts/teams/docs/notes/201-sign-in.md)) has three
  ways in: VS Code's own Microsoft sign-in, a sign-in code, or a token file another tool keeps.
  - **Agentic Works' own Microsoft app** (the Teams part's) asks for its permissions by name, in steps: chats at
    sign-in, and channels later, behind **Enable channels**. The build adds mail (*Signing in*).
  - **A company's own app** asks for whatever its admins approved (Microsoft's `.default`).
  - **A token file** carries whatever the other tool's token has. Sean's has mail, to read and to send.
- **Open chat** ([note 111](111-open-chat.md)): `perch.openItemChat` finds or makes one Claude chat per item, and a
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
- **Agentic Works' exports hold nothing**, since 2026-12-06, ahead of Email (works5, merged locally into main in
  `6380b31` and included in 1.1.38; [note 101](101-agentic-works.md)).
  Until then `activate` returned Agentic Works' whole object, and VS
  Code hands what it returns to any extension that asks (`vscode.extensions.getExtension(…).exports`). The object
  held the extension's context, and so the secret storage where a sign-in code's tokens are kept.

## Which emails count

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
  asks.

*(my calls)*:

- **His address** is the signed-in account's address and its other addresses, where Microsoft Graph gives them.
- **One row per thread.** Two emails on one thread that both count make one row and count once, since one reply
  answers both. The row shows the newer one.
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
  the line breaks kept, and the look for an unclear reply finding each one.
- **In VS Code:** the badge, the view's lines, and the thread tab with its box. And VS Code's own Microsoft sign-in
  granting `Mail.Read` and `Mail.Send` by name for Agentic Works' own app, which the tests only fake.

## Signing in

One Microsoft sign-in, for Teams and Email *(Sean)*. *(my call)*: the Teams part keeps the sign-in it has and gives
it to the Email part inside Agentic Works, never through a command.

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
  to enter, as **Enable channels** is ([Teams note 201](../../parts/teams/docs/notes/201-sign-in.md), *Permissions*).
  - **A refusal** shows "Mail wasn't allowed." with **Try again**, and no admin link (*Settled while planning*).
    Teams shows nothing of its own for it, and keeps its channels as they were. **Allow mail** asks nothing while
    Teams is signed out, or while another of its steps runs *(my call, in the build)*.
  - **One token for every step** *(my call, in the build)*. Teams keeps one token for each way of signing in, so a
    step that asked without mail would leave a token without it. Every step asks for all that is wanted together:
    chats; channels when they're on; and mail once it was granted, while Email wants it. So **Enable channels**
    carries mail too. Once granted, mail is asked again at each sign-in: in the channels request when channels are
    on, and as a step of its own only if it is still missing after that. A sign-in code user is so given at most
    two codes at a sign-in; a third only when the channels request is cancelled or fails, and the mail step follows.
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
read (*What agents read*). So does signing in as another account. Every thread tab closes then too, those VS Code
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
- **Its tooltip** names them, newest first *(Sean)*, at most three *(my call)*: "2 emails need you: Ben Carter: RE:
  Nightly job failed; Ana Silva: Budget numbers by Friday?" Past three it ends "and 2 more".

### The list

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
part's notes 101 and 102), built on works7 and merged locally into main in `b4e58fa0` and included in 1.1.42.

**After a reload** *(Sean, 2026-12-14: "how did i end up with 2 email tabs in the main window?")*: VS Code brings an
Email tab back with no page until it is shown, so opening a thread didn't close it, and clicking it later made two.
Opening a thread now closes those waiting Email tabs too, all but the new one in front, and forgets them, so none comes
back after the restore's wait. A draft must not go: each tab's saved entry keeps whether its page has a typed, unsent
draft, and while an entry with no page may hold one, or an open tab with a draft stays, no waiting tab is closed, since
all are labelled **Email** and which is which can't be told *(my call)*. A tab opened again from the saved list closes
nothing, as before. Built on works6 and merged locally into main in `ae202e86` and included in 1.1.44.

- **The messages** *(Sean)*, each with its sender, time, To and CC, and body. Oldest at the top and newest at the
  bottom, scrolled to the bottom, as the Teams tab is *(my call)*. They come from every folder but Drafts, so his own
  replies show *(my call)*; one in Deleted Items is marked "Deleted", and one in Junk Email "Junk", with its links as
  text, as Outlook turns them off (*In the thread tab*, below). The newest 300 show; past them, "Older emails of this
  thread are in Outlook." at the top, with **Open in Outlook** *(my calls, in the second version)*.
- **Bodies as text** *(my call)*. Each message shows only its own new part (Graph's `uniqueBody`), in Graph's text
  form, so the quoted thread is not repeated under every message. No pictures and no remote content load, so nothing
  tracks him opening it and nothing in an email runs. Tables and colours are lost; **Open in Outlook** shows the
  original. The page's security policy lets no picture load but the part's own, and runs only its own script *(my
  call, in the build)*.
- **Links stay links, shown by their text** *(my call)*: mail filters rewrite each address into a long one of their
  own, which would fill the message. Clicking a link opens the address the email has, so a company's link checking
  still applies. Only an https address is a link, and only an https address opens; any other shows as text *(my
  call, in the build)*. The address goes to VS Code as a string, which it opens as it is. Given one as a Uri, as
  first built, it decoded the address's query and encoded it again: each link Outlook's Safe Links had wrapped came
  out with the `?` of the address inside it as `%253F`, and Microsoft answered "Bad Request" *(Sean, 2026-12-09:
  "clicking the link shows bad reqeuest"; fixed the same day, merged locally into main in `e69c5ac` and included in
  1.1.38)*. **Open in
  Outlook** and a draft's row open their links the same way, a `%2B` in an email's id having come out a `+`.
- **A picture's address is left out** *(Sean, 2026-12-10, of a tracking picture's `[https://…]` in an email: "what is
  this?", then "yes" to its being hidden, a picture that is a link keeping its link)*. Graph's text form writes a
  picture as its address in square brackets: `[https://…]`, `[http://…]`, or `[cid:…]` for one sent with the email. A
  picture alone on its line goes with its line, one that is a link shows as a link named **Picture**, and one inside a
  line goes with the spaces after it *(my calls)*. Other words in brackets, such as an alert's `[FIRING:1]`, stay. The
  copies for agents keep the text as Graph gives it *(built 2026-12-10 on works3, merged locally into main in
  `5c5f0fb` and included in 1.1.38)*.
- **Attachments** are listed by name and size, and open only in Outlook *(my call)*. Inline ones, the pictures in a
  message's body such as a logo, are not listed *(my call, in the build)*.
- **At the top** *(Sean)*: **Open in Outlook**, which opens the newest message in Outlook on the web, and **Clear**,
  while the thread counts.
- **The reply box** under the messages (below).
- **The footer**, pinned at the bottom with **Ask**, and a message's own **Ask** (*Asking Claude*) *(Sean)*.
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
- **When the outcome is unknown** (a timeout, the network, a server error other than 503, or a 503 again), it works
  as the Teams box does (`parts/teams/src/sender.js`). Before Retry is offered, it looks for this reply on the
  thread: a message from him, sent since the reply began (less 5 seconds, for the clocks), whose text is the
  reply's, or begins with it, since Outlook or a rule may add a signature after it. The two are compared without
  their links' addresses (the `<url>` of Graph's text form), and with their spaces and line endings made one *(my
  call, in the build)*.
  - Microsoft takes a reply before it is in Sent Items, so the look tries every 15 seconds until 2 minutes after the
    outcome turned unknown, its last try at the end of them, with "Checking whether it went…" under the box.
  - Found: it went. The box empties and the thread stops counting, as for any reply sent.
  - Not found: "Not sent", with **Retry**.
  - A Retry looks again first, and sends nothing if it can't look: "Not sent (could not check whether the first try
    went out)", with **Retry**. It posts only when that look, begun 2 minutes or more after the attempt's POST left,
    found nothing (*Replying*). So a Retry doesn't double a reply that is on the thread. One that Microsoft shows
    only more than 2 minutes after its POST left could still go twice (*Known limits*).
  - A 429 or a 503 is tried once more after its Retry-After, as in Teams, when that is a minute or less. A longer
    one says "Not sent: Microsoft is busy. Try again in a minute.", with the text kept *(my call, in the build)*.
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

As in the Teams tab ([note 111](111-open-chat.md)) *(Sean)*.

- **The footer's Ask** opens the thread's one Claude chat, found by the thread's id. If there's none, it makes one,
  with TL;DR in its box, not sent. The tab hands the click to the Email part, which calls `perch.openItemChat`, as
  the Teams part does for its tabs, with *(my calls on the values)*:
  - **key** `email:<conversation id>`, as Microsoft gives it: the id is case-sensitive, so it is not lower-cased;
  - **name** the subject as the tab's title has it, shortened by note 111's rule (24 characters, cut at a word, `…`);
  - **tooltip** the subject and the people on the thread;
  - **about**, as the Teams part's: "This chat is about the email thread Nightly job failed (conversation id AAQkAD…,
    newest message id AAMkAD…)." The ids let Claude read the thread with the ms365 tools. The sentence is not shown
    in the message's bubble, so long ids cost nothing there.
- **A message's Ask** sits on the message's hover, at its top right *(Sean; the place, my call)*, and since 2026-12-14
  also shows once a finger has tapped the message, until a tap elsewhere (note 101, *Buttons a finger can reach*). It
  opens the same chat and puts a line naming the message in its box *(my call on the wording)*:
  - "About Ben Carter's email at 14:01: ", today's without its date, else "of Dec 5, 14:01";
  - "About my email at 14:01: " for his own.

  The line leaves the message's id out *(my call)*: Microsoft's ids are about 150 characters, and the line is seen
  in the box. Claude finds the message by its sender and time in the thread's copy, or with the ms365 tools.
- **The tooltips** *(my calls, by note 111's pattern)*: "Open this email thread's Claude chat" on the footer, and
  "Ask about this email in this thread's Claude chat" on a message.
- **Everything else is note 111's**, through `perch.openItemChat` with `fill`. That covers a chat open in another
  window (the line goes on the clipboard, and the message says so), a chat being made, the footer's note, and the
  Ask showing only while the Agents part's command is there: looked for as a tab opens, then every 5 seconds up to 12
  times. Here the Ask shows only once the thread has been read, since it names what was read *(my call, in the
  build)*.

### What agents read

*(my calls)*, made as the Teams part's copies are, in a folder of their own as the Repos part's pages are (Teams'
are in `~/.chirp`):

- **A copy of each thread** opened in a tab, in `~/.cache/agentic-works/email/threads/<subject> <shortId>.email`.
  `shortId` is 6 hex characters of a hash of the conversation id. The subject is cut at 80 characters, counted as
  they show, so an emoji at the cut is never halved *(my call, in the build)*. The copy is rewritten when the thread
  changes and keeps the newest 300 messages, as Teams' copies do. Its header:

  ```
  # Email thread: Nightly job failed
  # conversation id: AAQkAD…
  # people: Ben Carter <ben@example.com>, Ana Silva <ana@example.com>, …
  ```

  Then each message, oldest first: `## Ben Carter, Dec 5 14:01`, with ` (deleted)` or ` (junk)` after the time for an
  email in Deleted Items or Junk Email (or a folder inside either) *(my call, in the second version)*, then `id:`, `To:`
  and `CC:` lines, then its text, each line indented two spaces, as Teams' copies do, so no line of a message can pass
  for a header *(my call, in the build)*.
- **`current.email`**, in `~/.cache/agentic-works/email/`: the copy of the thread last brought to the front, with a
  `# Brought to the front:` line, as `current.teams` has.
- **The files** are mode 600, in folders of mode 700.
- **The setting `email.agentFiles`** (on by default) turns them off, which deletes them, as `teams.agentFiles` does.
  Turned on again, the open threads are copied at once *(my call, in the build)*.
- **Deleted** at Sign Out, at a sign-in as another account, and when Email is switched off
  ([note 113](113-agent-instructions.md), *A part switched off*). Uninstalling deletes `current.email`, as it does
  the other parts' current copies (`src/uninstall.js`).
- **A thread tab in front** is named to Claude by its copy, as a Teams conversation is: the Agents part's list of
  item tabs (`WEBVIEW_FILES` in `parts/agents/src/extension.js`) gains the thread tab, labelled "Email thread", with
  a command of the Email part's, `pigeon.activeThreadFile`, that names the tab's copy. The tab tells the Agents part
  when its copy changes (`perch.frontChanged`), as Jira's and Repos' tabs do.
- **Read without asking:** the Agents part's list of the copies a Claude tab may read without asking
  (`parts/agents/src/permissions.js`) gains `~/.cache/agentic-works/email`.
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
| Uninstall | Agentic Works, `src/uninstall.js` | deletes `current.email` too |
| The icon's place | the installer | `email` after Teams ([note 102](102-agentic-works-installer.md)) |
| The item in front | the items skill, `skills/agentic-works-items` | an email thread's copy, and its words |

Names *(my calls)*:

- **The part** is `email`: switch `agenticWorks.email.enabled`, title "Email", folder `parts/email`, settings
  `email.*`.
- **Its ids** are `pigeon` (view container, views, commands, webview types, context keys, state keys), a bird
  like the other parts' ids. VS Code shares those ids among all extensions, and a word as plain as `email` could
  clash with another's. As built: the container `pigeon`, the view `pigeon.list`, the tab's webview type
  `pigeon.thread`, the context key `pigeon.state`, and the open tabs kept under `pigeon.openTabs.v1`.

As built, file by file (the part's own page is [parts/email/README.md](../../parts/email/README.md)):

- **Agentic Works:** `src/services.js`, the services; `src/parts.js` and `src/extension.js` give each part's context
  its `services`, and take back a stopped or failed part's offers. `scripts/build-manifest.js` takes a part's
  `viewsWelcome`, gated by its switch as views are.
- **The Teams part:** `src/signInService.js`, the `microsoftSignIn` service; the mail step in `src/auth.js`,
  `editorAuth.js`, `deviceCode.js` and `extension.js`.
- **The Email part,** in `parts/email/src`: `extension.js` (the view's state, the commands, a checker for each
  sign-in, when checks run, the list, the tabs and the copies); `viewState.js`; `rules.js` (checks 2 and 3, and
  subjects without their prefixes); `graph.js` and `mail.js` (Microsoft Graph); `store.js` (the shared folder);
  `checker.js` (one check) and `poller.js` (when checks run); `list.js` and `time.js` (the view); `folders.js` (the
  folders and the search, as a model the view shows), `pager.js` (threads from pages of emails) and `serial.js` (one
  read at a time, shared by the folders and the thread tabs); `thread.js`, `savedTabs.js` and `text.js`, with the page
  in `media/thread.js` and `media/thread.css` (the tabs); `reply.js` and
  `html.js` (the reply); `ask.js`; `copies.js`, `frontTime.js` and `front.js` (what agents read). `graph.js`,
  `poller.js`, `savedTabs.js`, `html.js` and `frontTime.js` are copies of the Teams part's, `graph.js` cut to what
  Email calls: no part loads another's files. The tests are in `parts/email/test`.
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
  - **One record per email**, so two windows writing at once never write over each other's, as note 111 found with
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
  then it is posted. The message that reply answered never counts so, though Microsoft's time for it reads later
  while this machine's clock is behind *(my call, in the build)*. One in other words while a reply is out looks for
  it once, as *The reply box* says; if the record has moved on meanwhile, it is "Not sent: an earlier reply on this
  thread is still unclear.", and nothing is posted.

## Flows

A check; signing in for it; and what the Email view shows when it can't run:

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

Opening a thread and replying, with the outcome unknown, and a reload while a reply is out:

```
 Sean          Thread tab (webview)             Email part (pigeon)                  Microsoft Graph
   |                     |                               |                                   |
   |-- clicks a row in the Email view ------------------>|                                   |
   |                     |                               |-- the thread, every folder but    |
   |                     |                               |   Deleted Items and Drafts ------>|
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
   |                     |                               | [429, 503: once more after its    |
   |                     |                               |  Retry-After, if a minute or      |
   |                     |                               |  less, as attempt 2]              |
   |                     |                               | [400, 403, no token: refused]     |
   |                     |<-- why; the text kept --------|                                   |
   |                     |                               | [timeout, offline, other 5xx]     |
   |                     |<-- "Checking whether ---------|-- on the thread: from him, since  |
   |                     |    it went…"                  |   the reply began, the same text? |
   |                     |                               |   (every 15 s, for 2 min) ------->|
   |                     |                               | [found]                           |
   |                     |<-- sent: box emptied ---------|-- marked sent; the thread stops   |
   |                     |                               |   counting                        |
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

Asking Claude, from the footer and from a message. The note under the message, when the chat is open in another
window: "Its chat is open in the acme window. The line about this email is on the clipboard."

```
 Sean                 Email part (pigeon)             Agents part (perch)              Claude chat tab
   |                           |                               |                               |
   |-- Ask (the footer) ------>|                               |                               |
   |                           |-- perch.openItemChat -------->|                               |
   |                           |   {email:<id>, name,          |-- found: shown, not sent ---->|
   |                           |    tooltip, about}            |-- none: a new tab, TL;DR in   |
   |                           |                               |   its box; sentence kept ---->|
   |                           |<-- opened, or created --------|                               |
   |                           | [elsewhere, pending, none]    |                               |
   |<-- the footer's note -----|   (as in note 111)            |                               |
   |                           |                               |                               |
   |-- Ask (a message) ------->|                               |                               |
   |                           |-- perch.openItemChat {...,    |                               |
   |                           |   fill: "About Ben Carter's   |                               |
   |                           |   email at 14:01: "} -------->|-- the line in its box ------->|
   |                           |<-- filled --------------------|                               |
   |-- types the question after the line, and sends it --------------------------------------->|
   |                           |                               | [open in another window]      |
   |                           |<-- elsewhere, its window -----|                               |
   |                           |-- the line on the clipboard   |                               |
   |<-- a note under it -------|                               |                               |
```

## Later: agent-based rules

*(Sean: "let's do simple checks for now, but document that we want to add agent-based rules")*. Next, an agent reads
the emails that pass the checks, keeps the ones that really ask him for something, and says in a line what each one
asks; the rows show that line in place of the first lines. Questions for then, not designed here: which model and
whose budget, the cost per email, sending email text to a model, and whether his clears ("not for me") teach it.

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
   email's first lines on hover.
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
   email.
4. **Checks every 2 minutes** while focused, 8 when not.
5. **Bodies show as text**, with no pictures, and links by their text; Outlook shows the original.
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

15. **"Checking…" above the rows** until a check has first worked, even while it is tried again (*The list*).
16. **Check Now always checks**, even within a minute of another window's check (*Checking*).
17. **Sign Out, or another account, closes the thread tabs**, and they don't come back; nor does a tab of another
    account's mailbox after a reload (*Signing in*, *The thread tab*).
18. **A thread that can't be read** says so in its tab, and is read again after the next check (*The thread tab*).
19. **His own email in the reply's line** is "your email", and is never called newer (*The reply box*).
20. **A reply clears what came before it**; an email that came after it counts on its own.
21. **Microsoft busy for over a minute** is "Not sent", for him to send again (*The reply box*).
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
  button for it.
- **The reply's HTML** is Teams' `textToHtml`: the text escaped, with its line breaks.
- **The copies** are in `~/.cache/agentic-works/email/`, and the Agents part reads them without asking (*What
  agents read*). The thread tab calls `perch.frontChanged` when its copy changes.
- **Email is on by default**, as every part's switch is.
- **Its icon** goes after Teams where the installer writes the layout. Elsewhere VS Code places it: in the
  manifest's order, after Agents, on a machine with no layout yet, or at the end of one that has a layout.
- **The Email view's lines** need `viewsWelcome`, which the manifest builder learns, gated by the part's switch as
  views are.
- **Records:** one file per email that counts or has counted, saying whether it counts, was answered, was cleared or
  left the Inbox. An email that never counted keeps no record, and is judged again when Microsoft reports it
  changed. Records of emails answered or gone are dropped after 30 days; cleared ones are kept, since a clear can't
  be worked out again. An email received before the first start's 7 days never counts.
- **A window skips its check** when another window checked less than a minute before (*Checking*).
- **While Teams starts**, the Email view is empty; "Switch Teams on" shows only while Teams' switch is off. If Teams
  fails to start, Agentic Works' own message says so. **Switch Teams on** turns Teams' switch back on where it was
  turned off, the workspace's or the user's, as Agentic Works does when a part says no to being switched off.
- **The view's other lines:** signed out, "Email uses Teams' Microsoft sign-in." with **Sign in to Microsoft**;
  before mail is granted, "Email needs to read your mail, and to send your replies." with **Allow mail**; refused,
  "Mail wasn't allowed. Teams can sign in with your company's own app: sign out of Teams, then pick it there." with
  **Try again**. Cancelling the request leaves **Allow mail**.
- **Above the rows**, "Checking…" until a check first works (*The list*), and "Nothing needs you. Last checked
  14:02; retrying." when a check fails with nothing counting.
- **Email: Check Now**, in the Command Palette, checks at once, even within a minute of another window's check
  (*Checking*); **Try again** under "can't read mail" runs it.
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
  a reply's record changes only under its lock ([Replying](#replying)). Each window watches the folder and its two
  subfolders, opens them again when they are removed and made again, and hears a burst of changes once, 100 ms after
  it began.)*
- **The thread tab's page**, reusing the Teams tab's look, footer, hover bar and box. *(Built: [The thread
  tab](#the-thread-tab); every part of the page is made as text, so nothing in an email becomes markup.)*
- **The Email view's lines**: how VS Code shows a tree view's message above the rows and its welcome text with
  buttons in place of them, together. *(Built: the line above the rows is the tree view's message, set only while
  the checks run; in the other states the view has no rows and no message, so VS Code shows the state's welcome
  line, picked by the context key `pigeon.state`.)*
- **Links in a body**: whether their text comes from Graph's text form or from the HTML. *(Built: from the text
  form, where a link is `text<url>`; what that costs is in [Known limits](#known-limits), and whether Graph writes
  it so is among the live checks.)*
- **The installer:** `email` in the helper's `ACTIVITY_BAR` and `SHOWN_VIEWLETS`, after Teams. Existing machines keep
  their layout, where VS Code adds a new icon at the end. A company file whose `activityBar` list has no `email`
  hides it on new machines, as it hides any icon it doesn't name; that company adds it. *(Built so: [note
  102](102-agentic-works-installer.md).)*
- **Docs:** the README, [note 101](101-agentic-works.md) (the parts and this follow-up), Teams note 201
  (*Permissions*: the mail step), the items skill, and the Email part's own README and notes. *(Built: the README,
  note 101, note 201, the items skill, the Teams part's README, and the part's own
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
  agent-based rules come.
- An email's own formatting shows only in Outlook.
- A reply that Microsoft shows on the thread more than 2 minutes after its POST left, or after its outcome turned
  unknown, can go twice: a Retry, or a Send of other words, posts once a look after those 2 minutes found nothing.
- Extensions share one process. Keeping the tokens off commands and off Agentic Works' exports shuts the easy ways
  to them, not an extension that goes looking.

Found in the build:

- **A short reply can be taken for a longer one.** The look for an unclear reply takes a message of his for it when
  the message's text begins with the reply's, so that a signature after it still matches. So a short reply ("OK")
  that didn't go reads as sent if, since it began, he sent a longer one that begins with it ("OK, restarting it")
  from elsewhere; its box empties as if it went.
- **The look is not yet checked against Microsoft.** It compares the text form of his message's own part
  (`uniqueBody`) with what he wrote, links and line endings evened out. If Microsoft's text differs more than that,
  a reply that went reads as not found, and a Retry sends it again. It is among the live checks (*Checked against his
  Inbox*).
- **A link whose text has several words** shows only its last word as the link, the words before it as text: Graph's
  text form writes `text<url>`, with no mark where the text begins. Whether Graph writes links so is among the live
  checks too.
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
| The tree: Needs you, the folders, Other, the search | `parts/email/src/list.js` | grows from the list of rows |
| The folders, Other, the search, as a model | `parts/email/src/folders.js` | new: what is read and when, what failed |
| One read at a time | `parts/email/src/serial.js` | new: shared by the folders and the thread tabs |
| Threads from pages of emails | `parts/email/src/pager.js` | new |
| Reading folders, and searching | `parts/email/src/mail.js` | new calls, read-only |
| When folders are read; Search, More…, ✕ | `parts/email/src/extension.js` | new commands |
| The title bar's buttons, the ✕ on the search's row | `parts/email/package.json` | `view/title`, `view/item/context` |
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
   screen, and at ⟳; a read that fails later keeps the rows, with "retrying".
9. **The search**: the whole mailbox, one at a time, at the top, forgotten at a reload.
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
  is `folder:` and its id, the search's is `search`, Needs you's is `needs`.)*
- **A folder VS Code opens by itself**, since it keeps which were open: its rows wait for the sign-in. *(Built: a
  folder VS Code asks the rows of before there is a sign-in is marked open and shows none; the first round after the
  sign-in reads it, as does the tree being asked again once the view is ready.)*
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
  `list.test.js`, `host.test.js` and `manifest.test.js`.)*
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
  window's, and a sign-in as another account forget the folders and the search.
- **What it says**: the search box's hint is "Words, or from:ana, subject:budget"; a search row's hover ends with its
  folder, "In: Inbox"; the ✕ is VS Code's button **Close Search**; the Command Palette has **Email: Search**.
- **The search's words** go inside double quotes, a quote or a backslash of his own escaped with a backslash, and the
  whole encoded for the address, so `&` and `#` are words like any other.
- **A copy marks junk too**: `## Ben Carter, Dec 5 14:01 (junk)`.
- **Each row's id** is its place's and its thread's, so one thread can be a row in Needs you, a folder and the search
  at once.

### Decided in the build (2026-12-08)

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
  before.
- **That every email in the Inbox shows in one of the two.** One Microsoft keeps no sorting for would match neither
  filter, and show in neither. Outlook's Focused and Other tabs, beside the sidebar's Inbox and Other, show it: the
  newest threads should be the same in each.

### Known limits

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
decided *(my call, in the build)*.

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
With my calls below the picture:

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
       FW: Nightly job failed                              ✕
       Can you all look at this on Monday? …
```

- **The quick links** *(Sean; which few, my call)*: Needs you, Inbox and Sent Items sit at the top, each a one-tap row,
  the pick highlighted. A fixed set, not ones he pins *(my call: pinning is more machinery than he asked for, and easy
  to add later)*. Needs you carries its count and last check on its own line (below); the others are just the name.
- **All folders** *(my call: a dropdown, not tabs)*. Under the quick links, **All folders ▾** opens the full list —
  Needs you first, then Inbox, Sent Items, Drafts, Archive, Deleted Items, Junk Email, then his own by name — the same
  set and order the second version's tree had (the quick links are the first of these, lifted out). A folder's own
  folders sit under it, indented, in the list it opens. A row of twenty-odd folders won't fit as tabs, so it is a
  dropdown. One pick at a time, from a quick link or the dropdown; the list below is just that folder.
- **The Focused / Other toggle** *(Sean)* shows only while Inbox is the pick, under the quick links and All folders: two
  words, the pick underlined. Focused is the Inbox's rows, Other its Other emails, each read with Outlook's own filter exactly as the
  second version reads them (*Focused and Other (2026-12-09)*) — only drawn as a toggle now, not a folder inside a
  folder.
- **A row, three lines** *(Sean; how they fit, my calls)*: the avatar of the sender (the photo or initials disc of
  *note 120 — People photos*); the sender's name, with the time to the right; the subject; then the greyed first line,
  Graph's own `bodyPreview`, the same snippet the second version already shows at the end of the one line, now on its
  own. Each line is cut where the view ends. A row of his own email names who it went to in place of the sender, "To:
  Ana Silva, +1", as the second version does *(my call)*.
- **No unread mark** *(my call, kept from the second version — see* Non-goals *there)*: Email uses no read state, so a
  row is never bold or dotted for unread, even though Outlook's does. This is the one place the look departs from the
  Outlook list on purpose; called out here for Sean to keep or drop.
- **Clear** stays on **Needs you's rows only** *(the second version's call)*, a button on a row's hover: "Clear: done,
  or not for me". No other folder's rows have it. *(2026-12-13: and always on a screen that can't hover, a tablet's,
  where the tap on a row opens its thread and the list no longer has the focus that showed it: note 101, Buttons a
  finger can reach)*
- **Clicking a row** opens the thread's tab, as before (*The thread tab*). A draft's row opens the draft in Outlook
  *(my call, kept)*.
- **Needs you's count and last check** *(Sean)* ride on its quick link, muted and smaller — "2 · Last checked 05:40" —
  always shown, not only while Needs you is the pick, and "Checking…" or "…; retrying" as the second version's line
  says, so a stalled check shows whatever folder is open. The badge counts Needs you and only it, wherever a folder is
  picked.
- **Search** (🔍) and **Check Now** (⟳) stay in the title bar *(my call, kept)*. A search's results are the list, with
  the picker reading **Search: budget** and a ✕ on its line to close it and go back to the last folder *(my call)*.
  *(2026-12-15: 🔍 opens a box in the sidebar, whose ✕ closes the search, and the line is gone: *The search box in
  the sidebar*, at the end.)*
- **The sign-in states** — Sign in to Microsoft, Allow mail, Switch Teams on, and the 403 "can't read mail" line —
  are drawn in the page in place of the rows *(my call)*, where the second version used VS Code's own empty-view
  welcome (which only a tree has). The one line and button read the same.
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
  120*): a round photo from Graph, cached on disk, an initials disc until then, refreshed in place.
- **The page's security policy** is the thread tab's *(my call)*: it loads no picture but the part's own cached files
  and the disc, and runs only its own script, so an email's sender name or preview can carry no code into it. Rows are
  built from text put in as text, never as markup, as the thread page already does.
- **The pick at the start is Needs you** *(my call: it is the feature's point)*, in every window. The page keeps the
  pick while it lives, and across the view being hidden and shown, as the Teams sidebar keeps its state
  (`retainContextWhenHidden`); a reload or a new window starts at Needs you again *(my call)*.
- **The page's controls, not VS Code's row menus** *(my call)*. The tree's per-row and per-folder commands — Clear,
  Open in Outlook, a message's Ask — were VS Code context-menu contributions keyed to a row's kind (`pigeon.row`,
  `pigeon.email`, `pigeon.folder`); the page draws them as its own controls and posts what was clicked, so those
  `view/item/context` contributions go. 🔍 and ⟳ stay, as a webview view keeps its title-bar buttons. The page sends:
  which folder, or the Focused/Other toggle, is picked; a row opened; Clear on a Needs you row; More…; a search and
  its ✕. The extension sends back the folder's rows, More…'s next rows, the error line, and the sign-in states.
- **A folder found gone** (a 404) drops from the picker's list, as it left the second version's tree *(my call)*; if it
  was the pick, the list shows "Couldn't read this folder." until another is picked. Other is the Inbox's own, so a 404
  on it says the same without dropping anything (*Focused and Other (2026-12-09)*).
- **The badge** is the one hard part of leaving the tree. Today it shows from the first moment in every window because
  the list is a tree, which VS Code builds at start-up; a webview view VS Code builds only once it is first opened in a
  window, so until then its badge — like the Teams, Jira and PRs badges — would be missing in that window (*What there
  is today*). Email keeps the badge from the start *(Sean, 2026-12-09, choosing it over letting the badge appear on
  first open)*: it keeps a second, never-shown tree view that carries only the badge, built at start-up as the list is
  today, while the list itself is the page. The build checks that VS Code shows a hidden view's badge on the icon, and
  if it won't, the badge appears once Email has been opened in that window *(the fallback Sean accepted)*. The count
  still comes from the extension's checks, not the page, either way.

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

### My calls, for Sean to check

- **The quick links are a fixed set** — Needs you, Inbox, Sent Items — not folders he pins. Pinning is deferrable; say
  if you want to choose your own.
- **All folders is a dropdown**, not a tab strip — too many folders for tabs.
- **No unread mark**, kept from the second version, so the list won't bold unread the way Outlook does. The clearest
  departure from the Outlook look; say if you want unread shown.
- **Clear on Needs you's rows only**, unchanged.
- **The avatar sits on every row**, in every folder, including Sent Items (where it is the recipient's, matching the
  "To:" name) *(my call)* — say if Sent should show no face.
- **The whole Email view becomes a page.** Type-to-search within the list and VS Code's own row keyboard moves, which
  a tree gives for nothing, are rebuilt in the page or lost; the design keeps click, scroll, More…, Search and Check
  Now, and leaves fuller keyboard moves to the builder.

### Left to the builder

- The page's own look within VS Code's theme — the picker control, the toggle, row height and hover — kept close to
  the picture, in the Teams sidebar's idiom.
- How the picker's folder list is drawn (a native select, or a small menu the page draws) — either is fine; the
  second version's folder order and indenting stand.
- Keyboard moves through the list beyond click and scroll, if any.
- The tests move with the view: the list's rows, the picker and toggle, and the states are proven against a faked
  Graph and a faked webview, as the second version and the Teams sidebar are.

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
- **The page's state screens carry a Try again**, which runs Check Now; in *mail not allowed* it runs Allow mail
  instead, as the old welcome line did. The page may ask the extension to run only a short, fixed list of commands
  (sign in, allow mail, switch Teams on, check now) — never an arbitrary one.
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
needing him.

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
picked, in the list under the links. Teams' Needs you (note 121) is a section whose chats are always under its line.

```
EMAIL                                                        🔍 ⟳
 ▾ Needs you  2 · Last checked 09:57
   (BC) Ben Carter                                        08:49   ✕   <- Clear, on hover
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
  Space, folds or opens it. Folded, it stays so while the page lives, as the list's pick does; a reload opens it
  again *(my call, as Teams' does in a window)*. Its line keeps the count and "Last checked" either way.
- **The quick links are the Inbox and Sent Items**, and the list starts on the Inbox, Focused *(my call)*. All folders
  never listed Needs you.
- **With none, one muted line under its line**: "Checking…", pulsing, until a check has worked, then "Nothing needs
  you." *(my call, as in Teams)*. So *An emptied Needs you (2026-12-11)* goes: no greyed link, no move to the Inbox and
  no fade, since the list is never on Needs you.
- **An email that needs him still shows in its folder too** *(my call, as a chat stays in Chats)*.
- **Unchanged:** the badge counts Needs you and only it; Clear is on its rows only.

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
  a Needs you row opens its thread and its ✕ (Clear) clears it, as before, and the box and the search stay, as they do
  when a result's row opens. A long Needs you pushes the results down, as it does any folder's emails.

How: the extension owns whether the box is open (`box` in `src/extension.js`) and sends it with every state as
`searchBox: { open, words, focus }`; 🔍 (`pigeon.search`) opens it and adds one to `focus`. The page (`media/list.js`)
draws it first, above the Needs you section; it fills the box with `words` only as it opens, and puts the cursor in it
as it opens or when `focus` changes; Enter posts `{ type: 'search', words }`, and Escape and the ✕ post
`{ type: 'closeSearch' }`.

**Still to check, live:** the box in his theme, the cursor landing in it from the title bar and from the Command
Palette, Escape and the ✕ taking him back, and the results under a long Needs you.
