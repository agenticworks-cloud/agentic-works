# Email

The emails that need you, on VS Code's activity bar. A part of Agentic Works: an envelope icon whose badge counts them,
a list of them with your folders and a search, and a tab for each thread, where you read it, ask Claude about it and
reply. It signs in with the Teams part's Microsoft sign-in, so it works only while Teams is on.

## What it does

- **It checks** every 2 minutes while a window is focused, every 8 when not. **Email: Check Now** checks at once.
- **An email counts** while it is in your Inbox, your address is in To, a person sent it (not you, and not automated:
  from a `noreply` address, through a list, marked as sent automatically, or a meeting invite), and you haven't
  replied or forwarded on its thread since it came, or cleared it. The first start looks back 7 days. Two emails on
  one thread count once.
- **That rule has a switch,** in the Rules tab of Agentic Development and as the setting `email.needsYou.toYou`, on by
  default. Off, an email is in Needs you only when a rule you made with **Needs me** lets it in: a thread's row is its
  newest such email, and Needs you's line says "1 rule off". The other rows leave, out of the badge and Not for you too,
  and no TL;DR is made for them. Nothing is marked read or cleared, the checks go on, and on again, what still waits is
  back at once ([note 613](../../docs/notes/613-needs-you.rule-switches.md)).
- **Needs me** shows when you hover a row in the Inbox, or a search's result that is in the Inbox, whose thread isn't
  in Needs you or Not for you, unless the email is yours, a draft or a meeting message. A click says what a rule would
  match, the sender's address and the subject, with **Add rule** and **Cancel**. **Add rule** puts the email in Needs
  you, and each new one from that address with that subject (RE: and FW: aside) as it comes, though you aren't in To or
  its sender is automated. The email stays out if you answered or cleared it, it has left the Inbox, or it came before
  the first start's 7 days; the rule is made all the same. A row a rule let in reads "your rule", and never goes to Not
  for you. It reads "sender not confirmed" too when the sender is outside your addresses' domains and Microsoft didn't
  confirm it. A click on "your rule" shows the rule with **Remove rule**, and **Email: Needs You Rules** in the Command
  Palette lists them all. When a rule's file can't be read, Needs you's line ends "; a rule can't be read" ("; 2 rules
  can't be read") ([note 611](../../docs/notes/611-needs-you.your-own-rule.md)).
- **The view** starts with **Needs you**, a section with its emails right under its line, as in Teams: each thread's
  sender, subject and first words, newest first, whatever folder the list below shows. Its line shows the count and
  when the last check worked ("2 · Last checked 14:02"); a click on it (or Enter or Space) folds it, open at first
  and only while an email needs you (Not for you's don't count).
  With none, one line says "Checking…" before the first check, then "Nothing needs you.", followed by what is switched
  off, if anything. Below it, the quick links Inbox and Sent Items and **All folders** pick what the list shows, the
  Inbox at first. Until a place's first emails come back, the list says so: "Loading emails…", or "Searching…" for a
  search. Click a row to open its thread; **Clear** (the ✓ when you hover a Needs you row, as in Teams and Jira;
  always there on a touch screen) is for done, or not for you, and the row goes in every window. It clears the
  thread's emails up to the one the row shows, so one that came since stays; a thread's tab offers it only while the
  thread has a row.
- **The folders** are below it: Inbox, Sent Items, Drafts, Archive, Deleted Items and Junk Email, then your own, with
  the folders inside them. A folder starts closed. Opened, it shows its newest 25 threads, one row each, and
  **More…** adds 25 more. The Inbox shows its Focused emails, as Outlook does, with **Other** first inside it. A row
  in your own email names who it went to ("To: Ana Silva, +1"). A draft opens in Outlook on the web. Open folders are
  read again after each check that works, **Check Now**'s too, while the view is on screen. Only Needs you's rows
  count in the badge, wherever Outlook sorted them, and only they and Not for you's (below) can be cleared.
- **The search**: the magnifying glass in the title bar, or **Email: Search**, opens a search box at the top of the
  sidebar, above Needs you, with your last search's words in it. Type words ("budget", or `from:ana`,
  `subject:budget`) and press Enter to search all your mail, as Outlook does. The results are the list under the quick
  links, with **More…**, read again as an open folder is while they show; there is one search at a time. The box's ✕,
  or Escape, closes the search and goes back to where you were, and so does picking a folder. Microsoft gives at most
  1,000 emails for one search.
- **A thread's tab** shows its newest 300 messages, each as it's written, in a light box of its own: its tables,
  colours and the pictures sent with it, with nothing in it that runs. Its pictures on the web load only when you
  press its **Show pictures**, for that time only, since the sender may learn you opened it. Links show by their
  words, and only https ones open. A click on a link to a Jira ticket or a Confluence page of the Jira part's site,
  inside Outlook's Safe Links or not, opens it in the Jira part, or in the browser when the Jira part can't
  (Ctrl/Cmd-click still opens the browser), and a ticket key of a project the Jira part knows is a link to the ticket,
  but not in Junk Email ([note 411](../../docs/notes/411-jira.links.md)). An email in Junk Email
  shows as text, with no pictures and its links as text, as
  Outlook turns them off; so does one over a megabyte, one that would keep the tab too long to build or lay out as
  written, an older one when the thread's HTML is too much to send the tab at once, or one past the thread's newest
  100, where a picture that is a link shows as a link named Picture. A text
  too long to lay out in time is cut, with a line saying the rest is in Outlook, and a thread whose newer emails take
  a read's time leaves its older ones to Outlook. **Open in Outlook** shows the original. Messages in Deleted Items
  are marked "Deleted", and those in Junk Email "Junk"; the reply box never answers a deleted one. The icon in the
  footer, the one a new Claude chat would open with, opens the thread's Claude chat; **Ask** on a message opens it with
  a line naming that message in its box. The reply box answers the newest email
  from a person, Reply all or Reply: Ctrl+Enter (Cmd+Enter on a Mac) sends, and Enter is a new line. A send whose
  outcome is unknown is looked for on the thread, for up to 2 minutes, before it is sent again: by itself, once, when
  Microsoft was busy (a 503), and else by **Retry**. It goes on though you close its tab. When it fails while you don't
  see that tab, a notice says so, whose **Open** shows the email with your words and Retry.
- **Email never changes your mailbox**, but by sending a reply: it marks nothing read, and moves or deletes nothing.
- **In place of the list**, when it can't check, a line says why, with a button: **Sign in to Microsoft**, **Allow
  mail**, **Switch Teams on** or **Try again**; no folders show then.

**Allow mail** asks for `Mail.Read` and `Mail.Send` as one more step of Teams' sign-in with its own app; with a
company's own app or a token file, Email has mail if that login does (the Teams part's
[README](../teams/README.md#permissions-and-what-your-admin-may-need-to-approve)).

What Email keeps is in `~/.config/agentic-works/email/`, shared by every window and editor on the machine: the emails
that count, your clears, your rules, where the checks got to, and the replies being sent. The copies agents read are in
`~/.cache/agentic-works/copies/email/`: one for each open thread, deleted when the last tab showing it closes in any
window, and `~/.cache/agentic-works/current.email`, the thread last in front. All of it is readable only by you, and
Teams' **Sign Out**, or a sign-in as another account, deletes it, but for your rules, which only that account uses, and
Needs you's counts (below). What the secret check's rules find (a key, a token, a password) is hidden in the copies and
in the list's subjects and previews, while the thread's tab shows the real text; an agent can use a hidden value only
through `aw-secret`, once you allow its command ([note 721](../../docs/notes/721-secrets.copies.md)). Where these
folders are, and what happens to an older version's: [note 131](../../docs/notes/131-folders-under-one-name.md).

Each Needs you thread can have a TL;DR made ahead: one or two short lines, what waits on you first, which show when you
hover the row, at the end of the thread's Claude chat, and in the thread's copy. Email reads the thread and hands the
emails after your last reply, their secrets hidden, to the Agents part, which runs a small model; it does so while the
Agents part is on, and its setting `agents.needsYouTldr.enabled` too (on by default). One window makes each TL;DR,
after claiming the thread in `~/.config/agentic-works/email/claims/`, which Sign Out empties with the rest. The
Agents part makes at most 100 runs a day, Email's and Teams' together
([note 610](../../docs/notes/610-needs-you.rules.md)). `~/.cache/agentic-works/needs-you.email` lists the threads in
Needs you now, each with its TL;DR, for an agent asked "what needs me?"; it goes with the copies, and when that setting
is turned off ([note 630](../../docs/notes/630-needs-you.ready-ahead.md)). While the rule is switched off, the list
has a line "# Switched off: email to you from a person".

With the Agents part's `agents.needsYouFilter.enabled` on too (on by default), the run that makes a thread's TL;DR
also says whether the email its row is for asks something of you; it is told your name beside your address, and
whom each email went to ("to you alone", "to you and 12 others", "you on CC"). A thread it is sure asks nothing goes
to **Not for you** (its line reads "Not for you — model's guess"): a line at the foot of Needs you with its own
count, closed at first, and open or closed as you
leave it for the page's life. Needs you's count and the badge leave it out. Open, the line has **Clear all**, and each
row shows the kind the model gave ("a newsletter", "a sales follow-up") in place of the first words, with **Needs
me** beside its **Clear**. An email that a rule of your own words says doesn't matter to you goes there as "by your
rule", unless another email of its thread waits for you
([note 612](../../docs/notes/612-needs-you.in-your-own-words.md)). Needs me brings the thread back up to Needs you, in
every window, until a newer email of it counts, which is judged afresh. Needs me and Clear all act only on a thread
whose row is still the email shown, and Clear all clears it only up to that email, so one that came since stays.
`needs-you.email` then ends with a *Not for you* part: each thread's subject, conversation id and kind. With this
setting, the TL;DR's or the Agents part off, nothing is judged and no thread is in Not for you; the verdicts kept fold
their threads again when it is back on
([note 610](../../docs/notes/610-needs-you.rules.md)). Where the Agents part ran the TL;DR on Codex, because the
machine has no Claude, those counts carry `.codex`: `email.toYou.codex.down.<kind>`, `email.toYou.codex.up`,
`email.toYou.codex.back` ([note 631](../../docs/notes/631-needs-you.on-codex.md)).

Needs you's counts are in `~/.config/agentic-works/email/counts/`, by day, for 90 days. They hold no text, name or
address, as each count is a file named by a hash, so Sign Out leaves them. Each thread drawn counts as
`email.toYou.<event>`, across windows; the events are Teams': `in` (once a day for its email), `up` or `down.<kind>`
(its verdict, once, on the day it was made), `back` (Needs me), `cleared.up|fold`, `answered.up|fold`, and
`unjudged.cap|failed|notRead|noVerdict`. A thread a rule of yours let in counts as `rule.in`, and as `rule.unconfirmed`
when its sender wasn't confirmed, each once a day for its email, and no verdict of it. A reply sent from a thread's tab
is recorded as a clear, so it counts as one. Once a day, after a check that worked, one window reads the Inbox's mail
since the last such read, 24 hours back at most, and counts what came from a person with you on CC and not in To, by
email and by thread: `email.cc.email` and `email.cc.thread`, what a rule that took CC would let in, with no model run.
A sender is judged a person by its address alone, with no header read, so these may count high. `cc-read.json` beside
them keeps where that read began. Nothing shows the counts: they are read by hand, or by an agent
([note 610](../../docs/notes/610-needs-you.rules.md)).

## Settings

| Setting | Default | What it does |
|---|---|---|
| `email.agentFiles` | on | Writes copies of the email threads you open, for agents to read; off deletes them. |
| `email.needsYou.toYou` | on | An email a person sent with you in To needs you. Off: only one that a rule you made with Needs me lets in does. |

Needs you's TL;DRs and Not for you follow the Agents part's `agents.needsYouTldr.enabled` and
`agents.needsYouFilter.enabled`, both on by default (above).

The part's switch, `agenticWorks.email.enabled`, is in the root README's
[table](../../README.md#switching-parts-on-and-off); switching Email off deletes the copies too.

## Design

[docs/notes/320-email.design.md](../../docs/notes/320-email.design.md): what Email is for, what was built and why, how
it was checked, and its known limits.
