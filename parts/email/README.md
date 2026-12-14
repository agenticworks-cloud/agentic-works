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
- **The list** starts with **Needs you**: each thread's sender, subject and first words, newest first. Its line
  shows the count and when the last check worked ("2 · Last checked 14:02"). When none count, the list goes to the
  Inbox. Until a place's first emails come back, the list says so: "Loading emails…", "Searching…" for a search, and
  "Checking…" for Needs you before its first check. Click a row to open its thread; **Clear** (the ✕ when you hover
  a row; always there on a touch screen) is for done, or not for you, and the row goes in every window.
- **The folders** are below it: Inbox, Sent Items, Drafts, Archive, Deleted Items and Junk Email, then your own, with
  the folders inside them. A folder starts closed. Opened, it shows its newest 25 threads, one row each, and
  **More…** adds 25 more. The Inbox shows its Focused emails, as Outlook does, with **Other** first inside it. A row
  in your own email names who it went to ("To: Ana Silva, +1"). A draft opens in Outlook on the web. Open folders are
  read again after each check that works, **Check Now**'s too, while the view is on screen. Only Needs you's rows
  count in the badge, wherever Outlook sorted them, and only they can be cleared.
- **The search**: the magnifying glass in the title bar, or **Email: Search**, asks for words ("budget", or
  `from:ana`, `subject:budget`) and searches all your mail, as Outlook does. The results are a folder at the top,
  "Search: budget", with **More…** and a close button, read again as an open folder is while it is open; there is
  one search at a time. Microsoft gives at most 1,000 emails for one search.
- **A thread's tab** shows its newest 300 messages as text, with no pictures or remote content (a picture that is a
  link shows as a link named Picture); **Open in Outlook** shows the original. Messages in Deleted Items are marked
  "Deleted", and those in Junk Email "Junk", with their links as text; the reply box never answers a deleted one.
  **Ask**, in the footer and on each message, opens the thread's Claude chat. The reply box answers the newest email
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
`~/.cache/agentic-works/email/`: one for each open thread, deleted when the last tab showing it closes in any window,
and `current.email`, the thread last in front. All of it is readable only by you, and Teams' **Sign Out**, or a
sign-in as another account, deletes it. What the secret check's rules find (a key, a token, a password) is hidden in
the copies and in the list's subjects and previews, while the thread's tab shows the real text; an agent can use a
hidden value only through `aw-secret`, once you allow its command
([note 123](../../docs/notes/123-secrets-in-copies.md)).

## Settings

| Setting | Default | What it does |
|---|---|---|
| `email.agentFiles` | on | Writes copies of the email threads you open, for agents to read; off deletes them. |

The part's switch, `agenticWorks.email.enabled`, is in the root README's
[table](../../README.md#switching-parts-on-and-off); switching Email off deletes the copies too.

## Design

[docs/notes/117-email.md](../../docs/notes/117-email.md): what Email is for, what was built and why, how it was
checked, and its known limits.
