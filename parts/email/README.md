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
- **The view** starts with **Needs you**, a section with its emails right under its line, as in Teams: each thread's
  sender, subject and first words, newest first, whatever folder the list below shows. Its line shows the count and
  when the last check worked ("2 · Last checked 14:02"); a click on it (or Enter or Space) folds it, open at first.
  With none, one line says "Checking…" before the first check, then "Nothing needs you." Below it, the quick links
  Inbox and Sent Items and **All folders** pick what the list shows, the Inbox at first. Until a place's first emails
  come back, the list says so: "Loading emails…", or "Searching…" for a search. Click a row to open its thread;
  **Clear** (the ✕ when you hover a Needs you row; always there on a touch screen) is for done, or not for you, and
  the row goes in every window.
- **The folders** are below it: Inbox, Sent Items, Drafts, Archive, Deleted Items and Junk Email, then your own, with
  the folders inside them. A folder starts closed. Opened, it shows its newest 25 threads, one row each, and
  **More…** adds 25 more. The Inbox shows its Focused emails, as Outlook does, with **Other** first inside it. A row
  in your own email names who it went to ("To: Ana Silva, +1"). A draft opens in Outlook on the web. Open folders are
  read again after each check that works, **Check Now**'s too, while the view is on screen. Only Needs you's rows
  count in the badge, wherever Outlook sorted them, and only they can be cleared.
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
  but not in Junk Email ([note 130](../../docs/notes/130-links-to-jira-open-in-jira.md)). An email in Junk Email
  shows as text, with no pictures and its links as text, as
  Outlook turns them off; so does one over a megabyte, one that would keep the tab too long to build or lay out as
  written, an older one when the thread's HTML is too much to send the tab at once, or one past the thread's newest
  100, where a picture that is a link shows as a link named Picture. A text
  too long to lay out in time is cut, with a line saying the rest is in Outlook, and a thread whose newer emails take
  a read's time leaves its older ones to Outlook. **Open in Outlook** shows the original. Messages in Deleted Items
  are marked "Deleted", and those in Junk Email "Junk"; the reply box never answers a deleted one. **Ask**, in the
  footer and on each message, opens the thread's Claude chat. The reply box answers the newest email
  from a person, Reply all or Reply: Ctrl+Enter (Cmd+Enter on a Mac) sends, and Enter is a new line. A send whose
  outcome is unknown is looked for on the thread before **Retry** sends it again.
- **Email never changes your mailbox**, but by sending a reply: it marks nothing read, and moves or deletes nothing.
- **In place of the list**, when it can't check, a line says why, with a button: **Sign in to Microsoft**, **Allow
  mail**, **Switch Teams on** or **Try again**; no folders show then.

**Allow mail** asks for `Mail.Read` and `Mail.Send` as one more step of Teams' sign-in with its own app; with a
company's own app or a token file, Email has mail if that login does (the Teams part's
[README](../teams/README.md#permissions-and-what-your-admin-may-need-to-approve)).

What Email keeps is in `~/.config/agentic-works/email/`, shared by every window and editor on the machine: the emails
that count, your clears, where the checks got to, and the replies being sent. The copies agents read are in
`~/.cache/agentic-works/copies/email/`: one for each open thread, deleted when the last tab showing it closes in any
window, and `~/.cache/agentic-works/current.email`, the thread last in front. All of it is readable only by you, and Teams' **Sign Out**, or a
sign-in as another account, deletes it. What the secret check's rules find (a key, a token, a password) is hidden in
the copies and in the list's subjects and previews, while the thread's tab shows the real text; an agent can use a
hidden value only through `aw-secret`, once you allow its command
([note 123](../../docs/notes/123-secrets-in-copies.md)). Where these folders are, and what happens to an older
version's: [note 131](../../docs/notes/131-folders-under-one-name.md).

Each Needs you thread can have a TL;DR made ahead: one or two short lines, what waits on you first, which show when you
hover the row, at the end of the chat **Ask** opens, and in the thread's copy. Email reads the thread and hands the
emails after your last reply, their secrets hidden, to the Agents part, which runs a small model; it does so while the
Agents part is on, and its setting `agents.needsYouTldr.enabled` too (on by default). One window makes each TL;DR,
after claiming the thread in `~/.config/agentic-works/email/claims/`, which Sign Out empties with the rest.
`~/.cache/agentic-works/needs-you.email` lists the threads in Needs you now, each with its TL;DR, for an agent asked
"what needs me?"; it goes with the copies, and when that setting is turned off
([note 129](../../docs/notes/129-needs-you-ready-ahead.md)).

## Settings

| Setting | Default | What it does |
|---|---|---|
| `email.agentFiles` | on | Writes copies of the email threads you open, for agents to read; off deletes them. |

The part's switch, `agenticWorks.email.enabled`, is in the root README's
[table](../../README.md#switching-parts-on-and-off); switching Email off deletes the copies too.

## Design

[docs/notes/117-email.md](../../docs/notes/117-email.md): what Email is for, what was built and why, how it was
checked, and its known limits.
