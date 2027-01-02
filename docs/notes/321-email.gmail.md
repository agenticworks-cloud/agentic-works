# 321 — Email: a Gmail beside Outlook

Back to [300](300-teams-and-email.md). It adds to the Email part, [note 320](320-email.design.md), whose look and rules
it keeps wherever Gmail allows.

A design, 2026-12-13, from a conversation with Sean on works2 (2026-12-12 and 2026-12-13); not yet approved, on hold
since 2026-12-15 (*Before the build*), and nothing of it is built. What Sean said or agreed is marked *(Sean)*; what I
decided is marked *(my call)*, for him to check. Google's rules, read on 2026-12-13, decide most of the how; they are
in *Google's rules*, with their sources at the end. What it says of Outlook's side is from 2026-12-13, and what has
changed there since is said at its place. Outlook's side has also got a TL;DR made ahead
([note 630](630-needs-you.ready-ahead.md)), a model that takes out of Needs you what asks nothing of him
([note 610](610-needs-you.rules.md)) and his own rules ([note 611](611-needs-you.your-own-rule.md)) since, which this
design doesn't cover.

## Why

Sean, 2026-12-12: "so email is a part in the source code, i want to support adding a personal gmail to works."
Asked when he last wished his own Gmail were in works, he said, 2026-12-13: "not really, but i just want to provide it
for people who wishes to use it in works".

So it is an offer to the people who use works: those who want their personal Gmail where they work can add it, and
nobody else sees a change.

## What Sean decided

- **For whoever wants it** *(Sean, above)*. Nobody has to add a Gmail; without one, Email is as it is today.
- **Beside Outlook, not instead of it** *(Sean: "looks good", to my playback)*. Outlook still comes through Teams'
  Microsoft sign-in; the Gmail is a second mailbox in the same Email part.
- **Gmail gets what Outlook has** *(Sean: "looks good")*: the badge for the emails that need you, the list with its
  folders and search, a tab per thread with **Ask**, and the reply box.
- **Personal gmail.com accounts first** *(Sean: "looks good")*. Google Workspace accounts run on the same code, but
  their admins may block what the sign-in needs, so the first version doesn't promise them.
- **Each person makes their own Google app, in Google's Personal mode** *(Sean: "ok, proceed", after my answer to "a
  few minutes?? how far can we automate?")*. Email does all it can of it: it opens Google's page already filled in,
  takes the file Google offers for download from Downloads by itself, and opens Google's sign-in. What is left to the
  person is about four clicks on Google's page, then the sign-in (*Adding a Gmail*).
- **The folders are `outlook` and `gmail`** *(my recommendation, which Sean didn't object to)*: named by product, as
  the Agents part names `claudeAgent.js` and `codexAgent.js`; the vendor's name is kept for what spans its products,
  as the `microsoftSignIn` service does.

To the builder check's questions, 2026-12-13 *(Sean, choosing my recommendation each time)*:

- **Every Gmail read and every reply goes through Google's Gmail MCP server**, the list and the tabs too, not only
  Ask *(Sean: "All through Google's server")*: the reading of Google's terms in *What that means for Email*, below.
- **Claude gets the Gmail tools only in the chats Ask opens on a Gmail thread** *(Sean: "Ask chats only")*, not in
  every Claude session on the machine (*Asking Claude*).
- **Gmail chats get no topic line and no Codex switch, and are deleted at Sign out of Gmail** *(Sean: "Delete at
  sign-out")*: what Claude read in them is Gmail data (*Asking Claude*).
- **A live test before the build** *(Sean: "Yes, test first")*: Sean makes a Personal mode app with a Google account
  he chooses, and the build starts only once Google's server has answered Email's own calls (*Before the build*).

## Google's rules

What decides the how, as Google's pages put it on 2026-12-13.

**Reading Gmail is restricted.** `gmail.readonly`, `gmail.compose` and `gmail.modify` are restricted scopes, and
`gmail.send` is sensitive. One Agentic Works app that everyone signs in through would need Google's restricted-scope
review and an outside lab's security assessment every 12 months (Google puts the lab's fee at $500 to $4,500), and
Google told an open-source mail app in 2026-10 that a local app needs it too. Without the review, people see "Google
hasn't verified this app", and the app can ever have only 100 users.

**Personal mode** is Google's way around that for one person's own use:

- A page of Google Cloud's, `https://console.cloud.google.com/auth/overview/personal`, makes a project of its own and
  a sign-in app (an OAuth client) that only the Google account that made it can sign in with. Another account is
  refused (`client_user_mismatch`). A project's mode is chosen once.
- No review, no user cap, no 7-day expiry of sign-ins, and no "unverified app" screen.
- Google's guide for its MCP servers links to it filled in for a desktop app:
  `?apis=ws,wsmcp,tasksmcp&clientType=desktop&isAgent=true`. The parameters aren't documented. `isAgent=true` ticks
  "Use this client for an AI-powered agent", which Google's MCP servers require of a client.
- On the page the person checks it's the right Google account, ticks "I agree", and clicks Continue; a dialog then
  shows the client's ID and secret, with **Download JSON**. The secret isn't shown again once the dialog closes. Someone
  new to Google Cloud gets Cloud's own terms once, first.
- Google has no supported way to make such an app from code. Google's Workspace CLI and the `gog` CLI stop where
  Email does: they open the page and take the downloaded file. The one tool that goes further, `gclientid`, drives the
  person's Chrome through the console and ticks Google's terms for them.
- Google's pages don't say outright that a plain @gmail.com account can use Personal mode; a third-party blog says it
  can (*Still to check*). A Workspace account's admins can block making projects.
- **Google Cloud's console needs 2-Step Verification on the account**: for personal accounts since 2025-05-12, by
  Google's own page. Without it an organization's account can't open the console at all: "Google Cloud access
  blocked", which the test's first try met on 2026-12-13 (its page says Google began enforcing it on 2026-10-20). Its
  admins must allow 2-Step Verification (Admin console, Security → Authentication → 2-step verification, *Allow users
  to turn on 2-Step Verification*) before the person can turn it on, and Google says such a change can take up to 24
  hours to reach the account.

**Sign-ins of a desktop app** go through the browser, back to a port on 127.0.0.1, with PKCE. A refresh token ends
when the person takes the app's access back, after six months unused, at a password change (for Gmail's scopes), or
past 100 of them for one account and one client, the oldest going first.

**Google's AI terms.** The Google Workspace AI Tools addendum (last modified 2026-11-24; no date it takes effect) adds
to the Google APIs Terms of Service for Workspace's APIs, Gmail's among them. It doesn't limit itself to Workspace
accounts. Its words:

- A **GWS Access Tool** is "any AI Agent, AI Harness, software, application, AI model, service employing an AI model,
  or other tool that can be used to obtain or access user data via a GWS Access Point". The Gmail API and Google's
  Gmail MCP server are GWS Access Points.
- An **AI Harness** is "the software layer that can deploy an AI Agent, invoke tools or APIs, or orchestrate tasks
  across one or more AI Agents".
- "The GWS Access Tool must use a Google MCP where the GWS Access Tool is or is driven by an AI Agent, an AI Harness or
  an AI model". No tool may be obfuscated, or kept from being classed as one, to get around that.
- A **Google MCP** is Google's MCP server, "endpoint, or tool interface (such as Google Workspace CLI)".
- Its other terms: user data is processed only "to fulfill active, user-authorized tasks" (2(a)); "Google Technical
  Information" ("vector embeddings, memory indexes, user profiles, organizational graphs, and findings", which "does
  not include any user data") is kept at most 30 days (2(b)); nothing is kept once the tool is disconnected or its
  access taken back (2(d)); no scraping or probing beyond what a task needs (2(e)); no training on it (2(f)); and none
  of it is used to develop a product like Google's own (2(g)).

**What that means for Email** *(my reading; Sean: "All through Google's server")*. Agentic Works deploys AI agents
and runs their tasks: it is an AI harness as the addendum defines one, and the Email part is part of it. So **every
Gmail read and every reply goes through Google's Gmail MCP server**, the list and the thread tab too, not only what
Claude reads. This goes further than what I first told Sean on 2026-12-13, that Email's own list and tabs could use
the Gmail API and only Ask had to go through Google's server: the addendum's full definitions, read since, take in
any software that is an AI harness, and forbid splitting one off to get around them.

**Google's Gmail MCP server** is at `https://gmailmcp.googleapis.com/mcp/v1`; `/mcp/v1self` has the same tools less
sending, replying and forwarding. As its tools' own descriptions give them (read 2026-12-13 through claude.ai's Gmail
connector, which uses it):

- `search_threads`: Gmail's search words, 1 to 50 threads a page, a page token; each thread with its id, its
  subject, a snippet and up to 5 of its messages (sender, recipients, date, labels), and a link to it in Gmail
  (`viewUrl`). Spam and email Google calls "confidential, encrypted, or suspicious" are left out.
- `get_thread`: a thread's messages, as plain text (HTML turned into text), metadata only, or with HTML; with each
  message's attachments by name, and links.
- `get_message`, `list_labels` (Primary is `CATEGORY_PERSONAL`), `list_drafts`, and `reply` (to one message, the
  sender or everyone, plain text, the people given or Gmail's, with or without his signature; nothing said of quoting
  the message it answers). Others change labels, trash, spam and filters, which Email never uses.
- A message's headers (`List-Id`, `Auto-Submitted`, `Reply-To` and the rest) only in `get_message`'s `RAW` form, the
  message as sent, which it gives only for a simple one: not with attachments, inline pictures, an invite, or a
  "complex multi-part" body.
- No history of changes since a point, and no list of his other addresses.
- Its scopes are `gmail.readonly` to read, `gmail.compose` to write, and `gmail.modify` to change labels.

## Goals

- Someone with a personal Gmail can add it to Email, once, with as few steps as Google allows.
- Their Gmail then works as Outlook does in Email: the emails that need them on the badge, the list, a tab per
  thread with **Ask**, and the reply box.
- Outlook works as it does today, with or without a Gmail beside it.
- Inside Google's rules, so no one's Google account or project is put at risk by using it.

## Non-goals

- **One Agentic Works Google app**, reviewed by Google each year.
- **Workspace accounts promised** in the first version.
- **More than one Gmail.**
- **IMAP, app passwords, or other providers** (iCloud, Fastmail).
- **Changing the mailbox**: as with Outlook, Email never marks mail read, labels, archives or deletes it, and never
  asks for `gmail.modify`.
- **New emails, forwards, attachments, drafts**, as with Outlook.
- **People's photos for Gmail**: Google's server gives none, and Google's People API would be another scope.
- **Searching both mailboxes at once.**
- **Codex for Ask**, as with Outlook.
- **The Connections page and Get started**, in the first version: Gmail is added and signed out of from the Email
  view.

## Anti-goals

- **Outlook changing for anyone who doesn't add a Gmail**: its look, its records, its tabs and its chats' keys stay as
  they are.
- **Gmail data where Google's terms don't let it go**: given to an AI any way but through Google's server, written
  where agents read it, kept after a sign-out or after access is taken back, or used for anything the person didn't
  ask for.
- **Agreeing to Google's terms for the person, or driving their browser** to do it.
- **A sign-in that leaks**: as in note 320, nothing another extension can reach hands out the tokens.
- **A reply going where he didn't mean**, or twice: the reply box's guards stand for Gmail as they are.

## Adding a Gmail

*(Sean: Personal mode, with as much done for the person as can be.)* How, *(my calls)*:

- **Where it starts.** The Email view's title bar menu has **Add Gmail…**. With nothing set up yet, the view offers
  both: **Sign in to Microsoft** for Outlook (or **Switch Teams on**, when Teams is off) and **Add Gmail**.
- **A tab walks through it**, the *Add Gmail* tab, in three steps; each says what happens and what the person does.
  It asks for the Gmail address first, and puts it in Google's links (`authuser` for the page, `login_hint` for the
  sign-in), so Google opens them as that account in a browser signed in to several.
  1. **Make your own Google app (once).** First the tab says Google Cloud needs 2-Step Verification on the account,
     with a link to Google's page that turns it on; a work account's admins may have to allow it. A button opens
     Google's Personal mode page, filled in as Google's guide fills it, in the person's browser. The tab says what to
     do there: check it's the Google account whose Gmail you're adding (the picture at the top right), tick **I
     agree**, click **Continue**, then **Download JSON**. And that the app is theirs, in their own Google Cloud
     project, costs nothing, and only their account can use it. What Google's page says (asking for 2-Step
     Verification, or blocking the account) Email can't see; the tab says what each means.
  2. **Email takes the file.** For 10 minutes after the button, Email watches the Downloads folder of the machine it
     runs on for a new `client_secret_*.json`, and takes the first that is a desktop app's (an `installed` client
     whose id ends `.apps.googleusercontent.com`). It moves it into its own folder
     (`~/.config/agentic-works/email/gmail/client.json`, mode 600), so the secret doesn't stay in Downloads and every
     editor on the machine can use it.
     - **Choose file…** is a file picker in the tab's own page, which reads the file where the browser is. So it
       takes one from anywhere, and works in a remote window, where the person's Downloads aren't on Email's machine;
       there the watch is skipped, and the tab asks for the file from the start *(my call)*. A file chosen is copied
       in.
     - A file that isn't a desktop app's says so and is left alone.
     - After 10 minutes with nothing: "Didn't see the file in Downloads.", with **Choose file…** and **Open Google's
       page again**.
     - Someone who already has a Personal mode app (from Google's MCP guide, or a CLI) chooses its file, if they kept
       it, or goes through Google's page again (*Still to check*: what the page does for an account that has one).
  3. **Sign in to Gmail.** Google's sign-in opens in the browser, asking for `gmail.readonly` and `gmail.compose`, and
     `openid email` to know the address. The answer comes back to a port on 127.0.0.1, with PKCE and a state value.
     There is no "unverified app" screen, since the app is the person's own.
- **Claude, too.** The last step has a box, ticked at first: "Let Claude read this Gmail when you press Ask
  (read-only)" (*Asking Claude*). Unticked, Ask doesn't show on Gmail's threads. It can be changed later from the
  Email view's menu; turned off, it deletes the Gmail chats, after saying so.
- **What is kept, and where.** The refresh token goes in VS Code's secret storage, as Teams' sign-in codes do, where
  no other extension can read it; so each editor (VS Code, code-server) signs in once of its own. The app's file is
  in Email's folder, shared by the editors. The address comes from the sign-in (`openid email`), not from the mailbox.
- **When it goes wrong**, the tab says what and offers **Try again**:
  - Google says no (`access_denied`): "Gmail wasn't allowed."
  - The person unticks reading on Google's screen: "Email needs to read your Gmail." Unticks `gmail.compose`: it
    signs in, and the reply box says replies need that permission, with **Sign in again**.
  - Another Google account than the app's: Google refuses it (`client_user_mismatch`), and may not come back to
    Email at all. After 5 minutes with no answer: "Didn't hear back from Google. Use the Google account that made the
    app.", with **Try again**, **Paste the address** (below) and **Use another Google app…**, which starts again at
    step 1.
  - Google refuses the app itself, at the sign-in or at a refresh later (`invalid_client`, `deleted_client`, or
    `unauthorized_client`: the app or its project deleted, or replaced): "Your Google app is gone or has changed.",
    and Gmail is signed out in every editor, back to step 1.
  - A window whose browser isn't on its machine (a remote window, code-server reached from elsewhere): the answer
    can't reach 127.0.0.1. The tab then says the browser will show an error page after the sign-in, and takes the
    page's address pasted in, as command-line tools do on a machine without a browser. When VS Code says the window
    is remote or in a browser, the paste is offered from the start.
  - The admins of a Workspace account block it (`admin_policy_enforced`, or the project can't be made): "Your
    organization doesn't allow this."
  - The Gmail MCP server isn't turned on in the project (a 403 naming the API): the line says so, with a link to turn
    it on.
- **Signing out** is in the menu, **Sign out of Gmail**: it takes the access back at Google (Google's revoke
  endpoint), deletes the token and everything Email keeps for that Gmail, closes its tabs, and deletes the Gmail
  chats *(Sean: "Delete at sign-out")* (*Asking Claude*). Claude's own sign-in to Google's server should end with the
  access taken back, since both use the person's one app (*Still to check*). Before it does, it says what goes: "Signs
  you out of Gmail here and in your other editors, and deletes Email's records of it and your 3 Claude chats about
  its threads."
  - **In every editor**: the folder's `account.json` goes, and the other editors and windows follow, as Outlook's
    Sign Out reaches them through the folder.
  - **Offline**, or with Google not answering, it still deletes all Email keeps, and says the access couldn't be
    taken back at Google, with a link to Google's page of the apps that can reach the account.
  - The app's file stays, so signing in again is one step. **Use another Google app…** signs out first, everywhere,
    then starts at step 1.
- **A sign-in lost** in one editor (`invalid_grant`: access taken back at Google, a password changed, or that
  editor's token unused for six months) ends that editor's sign-in only: its token goes, and its view shows **Sign in
  to Gmail**. The records stay, as Outlook's do *(my call)*: each editor has a token of its own, and one can't tell a
  taking back at Google from its own token gone stale. Wiping the shared records would sign every editor out, and
  lose every clear, for one stale token. The 30 days (*What Email keeps*) bound what stays.

## What it looks like

### The Email view with two mailboxes

(Since 1.1.44 Outlook's Needs you is a section above the quick links, no longer a pick: its emails are always under its
line, and the list stays where it is when it empties
([note 320](320-email.design.md#needs-you-as-a-section-as-in-teams-2026-12-15)). The two drawings here, and *When Needs
you empties* below them, are from before that.)

**Needs you holds both**, above a switch that picks whose folders show *(my call, as Sean chose for the Jira part's
Needs you, above its Jira | Confluence switch: "sit above", note 621)*:

```
EMAIL                                                        🔍 ⟳
  ⚑ Needs you                              3 · Last checked 05:40
  ──────────────────────────────────────────────────────────────
  Outlook   Gmail                 ← whose folders: Gmail picked
  📥 Inbox                                           ← the pick
  📤 Sent
  All folders                                                 ▾
──────────────────────────────────────────────────────────────
  Primary   Other
──────────────────────────────────────────────────────────────
 (PS)  Priya Shah                                         13:04
       Dinner on Saturday?
       We're thinking 7, at the place on Elm…
```

Needs you the pick, with an email of each mailbox:

```
  ⚑ Needs you                 3 · Last checked 05:40  ← the pick
  ──────────────────────────────────────────────────────────────
  Outlook   Gmail                         ← Outlook picked here
  📥 Inbox
  📤 Sent Items
  All folders                                                 ▾
──────────────────────────────────────────────────────────────
 (BC)  Ben Carter                                 Outlook   Mon
       FW: Nightly job failed                              ✓
       Can you all look at this on Monday? …
 (PS)  Priya Shah                                   Gmail  13:04
       Dinner on Saturday?
       We're thinking 7, at the place on Elm…
```

*(my calls)*:

- **With one mailbox, there is no switch** and no mailbox mark: Email looks as it does today, or as it would with
  only a Gmail.
- **Needs you** shows both mailboxes' emails, newest first, each row marked with its mailbox while there are two.
  The badge counts both; its tooltip names the mailbox after each sender then. Its line shows the older of the two
  last checks, and "retrying" when either is; hovering it shows each.
- **The switch** (**Outlook** | **Gmail**) picks whose Inbox, Sent and **All folders** the quick links show, and
  where the search looks. Its pick is kept as the folder's is (*note 320, the third version*): while the view lives;
  a new window starts on Outlook.
- **When Needs you empties**, the list moves to the Inbox of the mailbox the switch shows, as note 320's moved to
  Outlook's until 1.1.44.
- **Gmail's quick links** are Inbox and Sent, as Gmail names them.
- **Gmail's All folders**: Inbox, Starred, Sent, Drafts, All Mail, Trash, then his labels by name, a label's own
  labels under it, indented (Gmail's `Parent/Child`). No Spam: Google's server leaves spam out of what it gives.
- **Primary | Other** is Gmail's Inbox toggle, as Focused | Other is Outlook's: Primary is Gmail's Primary tab
  (`in:inbox category:primary`), Other the rest of the Inbox (Promotions, Social, Updates, Forums).
- **Rows** are three lines, as Outlook's, with Gmail's snippet as the third. The avatar is the initials disc.
- **A draft's row** opens it in Gmail.
- **Search** takes Gmail's own search words.
- **Gmail's states** are drawn where its rows go, as Outlook's are: **Add Gmail**, **Sign in to Gmail**, the line
  for an unread mailbox, and "retrying" when a check fails.

### The thread tab

The same tab as Outlook's *(Sean: what Outlook has)*, read through Google's server, with *(my calls)*:

- **Open in Gmail** in place of Open in Outlook, opening the thread's own link from Google's server. **Clear** while
  it counts.
- **The messages**, oldest first, each with its sender, time, To and CC, and its text. Google's server gives the
  whole text, quoted earlier messages and all, where Outlook gives a reply's new part: so the quoted part, from an
  "On … wrote:" line on, is folded behind a **⋯**, as Gmail folds it.
- **Text only**: no pictures, no remote content, links shown by their text, only https ones open, as note 320's tab
  was. (Since 1.1.45 it shows each email as it's written, with its pictures:
  [note 320](320-email.design.md#as-its-written-2026-12-14).)
- **Attachments** by name, which open only in Gmail. A message in the Trash is marked "In Trash".
- **The header** names the mailbox's address while there are two.

### The reply box

Note 320's box, as it is *(Sean)*: Reply all by default, Reply for the sender only, plain text, Ctrl+Enter to send,
the line above it naming the message it answers and who gets the reply, and its guards against a reply going twice.
For Gmail *(my calls)*:

- **The reply goes through Google's server** (`reply`), to the message the line names, with the people the line
  names given to it, `to` and `cc`. So the line is exactly who gets it: Reply goes to the sender, or to the email's
  `Reply-To` when its headers can be had (`RAW`, for a simple message); Reply all adds everyone in To and CC, without
  him. Without the headers, a `Reply-To` isn't followed (*Known limits*).
- **The message it answers is quoted below**, as Sean decided for the box in note 320. Google's server's `reply`
  says nothing of quoting, so Email puts the quote in the text, as Gmail writes one: a line "On Sat, Dec 13, 2026 at
  13:04, Priya Shah <priya@example.com> wrote:", then that message's text, each line behind "> ". If the live check
  finds the server quotes by itself, Email adds none.
- **No signature** is added, as with Outlook's box.
- **Sent** when Google's server answers with the new message. **Unknown** (a timeout, the network, a server error)
  when it doesn't: then, as with Outlook, the box looks for the reply on the thread for 2 minutes, every 15 seconds,
  before **Retry** is offered: a message of his, with Gmail's SENT label, since the reply began less 5 seconds, whose
  text begins with the reply's.
- **The same record and lock** as Outlook's, in Gmail's own folder, so a reply is never sent twice from any window.

### Asking Claude

*(Sean: Ask, as Outlook has it.)* As the addendum asks, Claude reads Gmail only through Google's server *(my calls)*:

- **No copies of Gmail threads** are written for agents (note 320's `threads/` copies are Outlook's only).
- **The footer's Ask** opens the thread's one Claude chat through `perch.openItemChat`, as Outlook's does:
  - **key** `email:gmail:<thread id>` (Outlook's stay `email:<conversation id>`, so its chats keep their keys);
  - **name** and **tooltip** the subject and the people, as Outlook's, for the Agents tab strip, which doesn't send
    them to Claude (*Left to the builder*);
  - **about**, sent with the first message, carries no mail text: "This chat is about a thread in the Gmail of
    ana@example.com (thread id 18c5f2a9b3d4e5f6, newest message id 18c60aa1c2d3e4f5). Read it with the Gmail tools
    this chat has." (The tools' server named, as the builder names it.)
- **A message's Ask** fills the box with "About Priya Shah's email at 13:04 (message 18c60aa1c2d3e4f5): ", as
  Outlook's does with the message's id added; Gmail's ids are short. The person sees it, and sends it or not.
- **`current.email`**, for a Gmail thread in front, names the mailbox and the ids, with no mail text, so the items
  skill finds "this email" and Claude reads it with the Gmail tools:

  ```
  # Gmail thread in front
  # mailbox: ana@example.com (Gmail)
  # thread id: 18c5f2a9b3d4e5f6
  # Brought to the front: 2026-12-13 14:02
  # Read it with the Gmail tools; there is no copy of it here.
  ```

- **How Claude gets the Gmail tools: in Gmail's Ask chats only** *(Sean: "Ask chats only")*. The Agents part starts
  each Gmail chat with Google's server in that chat's own MCP servers, and no other session has it: nothing is
  written to `~/.claude.json` *(the details, my calls)*.
  - The server is the `/mcp/v1self` address (no sending, replying or forwarding), with the person's client id, a
    fixed port for the sign-in's answer, and only `gmail.readonly`. So Claude can read the Gmail but never send from
    it; replies go from the reply box.
  - It has a name of its own, which no one's own server would have (the builder picks it), and *about* names its
    tools.
  - Claude Code signs in to it with its own MCP sign-in, once for each Claude sign-in (profile), since a profile keeps
    its own MCP sign-ins (`parts/agents/src/profileFolder.js`).
  - Someone who connected Gmail at claude.ai has Gmail tools of their own in every session already, through Google's
    same server; Email neither adds nor removes those.
- **Gmail chats** *(Sean: "Delete at sign-out")*: what Claude reads in one stays in its record, so a Gmail chat is
  Gmail data, as the addendum counts it.
  - **No topic line**: the tab's topic line would send its text to another model (Haiku). The chat's name is the
    one Ask gives it.
  - **No Codex switch**: switching would hand Codex Claude's replies.
  - **Deleted at Sign out of Gmail**, in every editor: the Agents part closes its tab, forgets it (its key and
    session), and deletes Claude Code's record of it (the session's transcript). Email keeps the list of Gmail chats
    in its `gmail/` folder, so uninstalling can delete them too *(my call)*.
  - A sign-in lost in one editor keeps them, as it keeps the records.
- **Under a company's AI gateway or a work Claude sign-in**, the setup's Claude box starts unticked, with a line
  saying where Ask's text goes: "Ask sends what Claude reads of this Gmail through Acme's AI gateway." A personal
  mailbox's mail shouldn't reach a company by default *(my call)*. There is no company-file switch for Gmail in the
  first version.

## How it works

### The parts

| What | Where | Role |
|---|---|---|
| The shared mail layer | `parts/email/src/` | the list, Needs you, the tabs, the reply box and its record, the rules both use |
| Outlook | `parts/email/src/outlook/` | Microsoft Graph, Outlook's folders and Focused/Other, the delta checks, Graph's reply, photos |
| Gmail | `parts/email/src/gmail/` | Personal mode and the sign-in, Google's MCP server, labels as folders, Primary/Other, the checks, the reply |
| Gmail chats | the Agents part, `parts/agents/src` | Google's server in a Gmail chat's own MCP servers; no topic line, no Codex switch; deleted at Sign out of Gmail |
| The items skill | `skills/agentic-works-items` | a Gmail `current.email` |
| Uninstall | `src/uninstall.js` | Gmail's folder, and the Gmail chats it lists, go too |

*(my calls)*:

- **A mailbox is what the shared code calls**: who it is, its checks, a folder's page, a search, a thread, a reply,
  the look for a reply, and its links. Outlook's code moves under `outlook/` behind it first, with its tests still
  passing, before any of Gmail is added; then Gmail fills in the same.
- **Email no longer needs Teams**: `"needs": ["teams"]` leaves `part.json`. It was only checked by name, at build
  time; Outlook still needs Teams' sign-in, and says so on its side of the switch when Teams is off, as today.
- **Google's server is called with a small client of Email's own**, MCP's JSON-RPC over HTTPS, with the person's
  token as a bearer: no new dependency. Email's own calls go to `/mcp/v1`, whose `reply` the reply box uses.
- **Gmail's keys carry the mailbox**: its tabs, records and chats are keyed by `gmail:` and Gmail's thread id, so
  nothing of Outlook's is renamed.

### What Email keeps for a Gmail

*(my calls)*:

- **Its own folder**, `~/.config/agentic-works/email/gmail/` (mode 700, files 600): the app's file, `account.json`
  (the address), `check.json`, and the emails' and replies' records, shaped as Outlook's. A check writes only while
  `account.json` names its address, as Outlook's does. Outlook's files stay where they are, and Outlook's wipes leave
  `gmail/` alone.
- **Nothing about an email past 30 days after it came**: its record goes then, an email unanswered that long leaves
  Needs you, and a check never looks further back, however long VS Code was closed. The addendum keeps "findings" at
  most 30 days, and an email's needing you may be one.
- **Everything goes**, the Gmail chats with it, at **Sign out of Gmail**, in every editor, and at uninstalling
  (which can't take the access back at Google; the *Add Gmail* tab says to remove the app at Google's account page
  then). A sign-in lost in one editor keeps it (*Adding a Gmail*). Switched off, Email keeps the sign-in, the records
  and the chats, as for Outlook, and checks nothing.

### Which Gmail emails count

Note 320's five, as Gmail allows *(my calls)*:

1. **In the Inbox, in Primary** (Gmail's `CATEGORY_PERSONAL`, or no category at all). Gmail's own sorting stands in
   for most of the header markers, which Google's server gives only for a simple message: Gmail sorts automated mail
   into Updates, Promotions, Social and Forums.
2. **His address in To.** His address is the one he signed in with. For a gmail.com address, dots and anything after
   a `+` in its name part are ignored, as Gmail ignores them, and googlemail.com is gmail.com. His other addresses
   aren't known (*Known limits*).
3. **A person sent it**: not him, and not a no-reply or notification address (note 320's list); not a calendar
   invite, which carries an `.ics` file (how one shows through Google's server is a live check); and, where its
   headers can be had (`RAW`), none of note 320's markers: an `Auto-Submitted` but `no`, which an out-of-office reply
   carries, a `List-Id` or `List-Unsubscribe`, or a bulk `Precedence`. Where they can't, it is judged without them, as
   Outlook judges an email whose headers Microsoft won't give *(my call)*.
4. **Not answered since it came**: no message of his (Gmail's SENT label) on the thread, dated after it.
5. **Not cleared.**

The first start looks back 7 days, as Outlook's does.

### Checking

*(my calls)*:

- **As often as Outlook's**: every 2 minutes while a window is focused, every 8 when not, one check at a time for
  each mailbox, with Outlook's backoff for a 429, a 5xx, a timeout and offline. A window skips a check another made
  less than a minute before, as Outlook's does. The two mailboxes check apart: one failing leaves the other.
- **A check reads**, all through Google's server:
  - the Inbox's Primary since the last check: `search_threads` with `in:inbox category:primary` and a date a day
    before the last check (Gmail's search goes by day), newest first, page by page, until it meets what it has seen;
  - each new message that passes checks 1 and 2, and check 3's addresses, on what the search gives: its thread, read
    once, for the invite of check 3 (a message's attachments come with its text) and for check 4, and the message
    itself as `RAW`, once, for its headers, where the server gives them;
  - the threads that count now, metadata only, so one archived, trashed, snoozed or answered since stops counting.
  So a check is a search and a few reads.
- **A thread or message that can't be read** (deleted for good since, or now left out by Google's server) is judged
  gone, so it can't hold up the checks after it, as Outlook's checker does with headers it can't have.
- **A 401** gets a fresh token once. **`invalid_grant`** is a lost sign-in (*Adding a Gmail*). **A 403** shows
  "This Google sign-in can't read Gmail." in the view, or the API's own line when the project lacks it.

## Flows

Adding a Gmail, and its failure paths:

```
 Person            Email                      Browser                 Google                 Downloads
   |                  |                          |                       |                       |
   |-- Add Gmail ---->|                          |                       |                       |
   |<-- Add Gmail tab: 1. Make your own Google app                       |                       |
   |-- Open Google's page -->|                   |                       |                       |
   |                  |-- open the Personal mode page, filled in ------->|                       |
   |                  |-- watch for a new client_secret_*.json (10 min) ------------------------>|
   |-- check the account, I agree, Continue, Download JSON (on Google's page) --->|              |
   |                  |                          |<-- client_secret_….json --|                    |
   |                  |                          |-- saved ------------------------------------->|
   |                  |<-- a desktop app's file --------------------------------------------------|
   |                  | [not a desktop app's: "This file isn't a desktop app's"; left in place]
   |                  | [none in 10 min: "Didn't see the file in Downloads", Choose file…, Open Google's page again]
   |                  | [a remote window: no watch; Choose file… in the tab's page reads it where the browser is]
   |                  |-- moved (or copied, if chosen) to email/gmail/client.json (600)
   |<-- 3. Sign in to Gmail [x] Let Claude read it (read-only)            |                       |
   |-- Sign in ------>|                          |                       |                       |
   |                  |-- listen on 127.0.0.1; open Google's sign-in (PKCE, state) ------------->|
   |                  |                          |-- consent: read, compose, email --->|         |
   |                  |<-- 127.0.0.1:<port>/?code=…&state=… ----------------------------|         |
   |                  | [a remote window: Paste the address offered from the start]
   |                  | [access_denied: "Gmail wasn't allowed", Try again]
   |                  | [no answer in 5 min (another account, or a remote window):
   |                  |   "Didn't hear back from Google", Try again, Paste the address, Use another Google app…]
   |                  |-- code + verifier --------------------------------------------->| token endpoint
   |                  |<-- tokens, id_token (address), scopes granted -------------------|
   |                  | [invalid_client, deleted_client, unauthorized_client: "Your Google app is gone or
   |                  |   has changed"; signed out everywhere, back to step 1]
   |                  | [no gmail.readonly: "Email needs to read your Gmail", Try again]
   |                  | [no gmail.compose: signed in; the reply box asks to sign in again]
   |                  | [admin_policy_enforced: "Your organization doesn't allow this."]
   |                  |-- refresh token -> VS Code's secret storage; account.json <- the address
   |                  |-- [box ticked] Ask on Gmail threads, with Google's server for those chats only
   |<-- Gmail in the switch; the first check, 7 days back
```

A check, and what a lost sign-in does:

```
 poller            Gmail mailbox (gmail/)         Google token endpoint      Gmail MCP server        store (gmail/)
   |                     |                                 |                        |                     |
   |-- check ----------->|                                 |                        |                     |
   |                     |-- refresh, a minute before expiry ->|                    |                     |
   |                     |<-- access token -----------------|                       |                     |
   |                     | [invalid_grant: this editor's token goes, "Sign in to Gmail"; the records stay]
   |                     | [invalid_client, deleted_client: "Your Google app is gone or has changed"; signed out]
   |                     |-- search_threads in:inbox category:primary after:<day> ---------->|            |
   |                     |<-- threads, newest first --------------------------------|                     |
   |                     | [401: a fresh token, once, and the call again; 429/5xx/offline: back off, "retrying"]
   |                     | [403: "This Google sign-in can't read Gmail.", or the API's own line]
   |                     |-- get_thread: each new candidate once; those that count, metadata only ->|    |
   |                     |-- get_message RAW: each new candidate once, for its headers ------->|          |
   |                     |<-- labels, senders, dates, attachments; headers where given ---|               |
   |                     | [a thread or message that can't be read: judged gone]          |               |
   |                     |-- checks 1-5; records written while account.json names this address --------->|
   |<-- count (both mailboxes) -> the badge                                         |                     |
```

Ask on a Gmail thread:

```
 Thread tab       Email                 Agents (perch.openItemChat)      Claude Code (a tab)         Gmail MCP server
   |                |                          |                                |                         |
   |-- Ask -------->|                          |                                |                         |
   |                |-- key email:gmail:<id>, name (tab strip only), about (ids, no mail text) -->|        |
   |                |                          |-- a chat with Google's server in its own MCP servers;       |
   |                |                          |   no topic line, no Codex switch; an empty box, nothing sent|
   |                |-- the chat in gmail/'s list of Gmail chats                                 |         |
 Person -- Send ------------------------------>|-- the first message, with about ->|                    |
   |                |                          |                                |-- get_thread <id> ----->|
   |                |                          |                                | [needs auth: Claude Code's own
   |                |                          |                                |  sign-in, once per profile, read-only]
   |                |                          |                                |<-- the thread ----------|
   |                | [box unticked at setup: no Ask on Gmail threads]           |                         |
   |                |                          |                                |                         |
 Sign out of Gmail:  Email -- the chats of gmail/'s list --> Agents: close, forget, delete their transcripts
```

## Constraints

- Google's rules, above: Personal mode's limits, the restricted scopes, the addendum, and Google's server's tools.
- A Personal mode app signs in only the account that made it; one Gmail per person.
- The public repo: no company names; examples use Acme and made-up people.
- Note 320's rules for the shared parts: what the list, the tab and the reply box do for Outlook stays.

## Before the build

*(Sean: "Yes, test first".)* The design rests on Google's server answering Email's own calls made with a person's own
app, and nothing else could stand in for it. So before any code moves *(the steps, my calls)*:

1. **Sean makes a Personal mode app** with a Google account he chooses, through Google's filled-in page, and says
   where the downloaded file is. Making it agrees to Google's terms, which only he can do. The file stays on his
   machine, and its secret is never printed.
   - *First try, 2026-12-13*: Google Cloud blocked the account the browser opened the page as, an organization's
     account without 2-Step Verification on. Its Admin console showed *Allow users to turn on 2-Step Verification*
     ticked, yet Google's 2-Step Verification page still said the admin doesn't allow it: most likely the change
     wasn't saved yet, or hadn't reached the account. The test goes on with an account that has 2-Step Verification
     on; a personal @gmail.com account also settles whether Personal mode takes one.
   - *Where it stopped, 2026-12-15*: minutes after the first try, a 2-Step Verification page, most likely that
     account's, showed it on, and the organization's mail is in Gmail (its MX records point to Google), so Sean
     leaned to that account. He paused before making the app ("i'll continue with gmail support later"). The
     design isn't approved yet either.
2. **A throwaway script signs in with it and reads**, read-only: not product code, in a folder of its own under
   `/tmp`. It prints Google's sign-in link for Sean to open himself, takes the answer on 127.0.0.1, and calls Google's
   server: its tool list, a search of the Inbox, one thread as metadata and as plain text, and one message as `RAW`.
   The token stays in the script's memory, nothing of the mailbox is written down, and the access is taken back at the
   end. What it finds goes into this note without names, subjects or addresses.
3. **Claude Code's sign-in to Google's server**, given to one session alone: it needs a Claude session and Sean's
   Claude sign-in, so Sean runs it, from a config I prepare.
4. **A reply**, only with Sean's yes, on a thread with only him on it.

If Google's server refuses Email's own calls, nothing is built, and the design comes back to Sean.

## Left to the builder

- The mailbox layer's exact shape, and the order of the move of Outlook's code under it.
- The MCP client: its session, streamed answers, and mapping Google's server's errors onto Outlook's outcomes
  (refused, unknown, busy, lost).
- Gmail's search dates: Gmail's search may also take seconds since 1970 for `after:`, which would read less; days
  otherwise.
- The rule that finds the quoted part of a message's text, with tests of real shapes.
- The look of the switch and of a row's mailbox mark, in the view's idiom.
- How the Agents part gives a Gmail chat Google's server for that chat alone (the server in the session's own
  options), how Claude Code's sign-in to it starts in an Agentic Works tab (Claude Code 2.1.119's `claude mcp` has no
  login command), and whether Google wants the client's secret with PKCE for a desktop app (if it does, it reaches
  Claude Code from the environment, never on a command line).
- How Email tells the Agents part to start, mark and delete Gmail chats: parts reach each other through commands or
  Agentic Works' services (note 320, *Signing in*), never each other's files. A command that deletes chats must take
  only the keys Email made.
- Where Claude Code keeps a session's record (its transcript, under its folder of projects, or a profile's), so
  deleting a Gmail chat deletes all of it.
- That an item chat's name and tooltip never reach Claude, only `about` and what the person sends; if they do, a
  Gmail chat's name is the mailbox and a short id instead.
- Commands' and context keys' names, in the part's `pigeon` ids, and settings', under `email.`.
- The tests: a fake Google server and a fake Google sign-in, as Outlook's have a fake Graph.

## Still to check

Live, with a Google account; mine where it reads, Sean's yes before anything is sent. The first five are the test's
(*Before the build*); the rest wait for the build:

- That Personal mode works for a plain @gmail.com account, with Google's filled-in link; the four clicks; and the
  downloaded file's name and shape.
- That the sign-in shows no "unverified app" screen, and which scopes come back.
- That Google's server answers Email's own calls with the person's client, read and reply, on a thread with only the
  person on it; and that a reply given `to` and `cc` goes to exactly those, an empty `cc` included.
- That Claude Code signs in to `/mcp/v1self` with the person's client and only `gmail.readonly`, given to one
  session alone, and reads a thread.
- That taking the access back at Google ends Email's and Claude's both (they share one client).
- That `category:primary` finds mail with Gmail's tabs turned off; if not, check 1 drops it there.
- What a Google Calendar invite looks like through Google's server, and which messages `get_message` gives as `RAW`
  (an out-of-office reply among them).
- Whether Google's server's `reply` quotes the message it answers by itself.
- What Google's Personal mode page does for an account that already has a Personal mode app.

## Known limits

- **His other addresses**: mail to an alias or a send-as address doesn't count; Google's server doesn't list them.
- **A `Reply-To`** is followed only when the email's headers can be had (a simple message); otherwise the reply goes
  to its sender.
- **An automatic reply** (out of office) that isn't a simple message, and that Gmail puts in Primary, counts: its
  `Auto-Submitted` can't be read.
- **An email moved back into the Inbox**, or back from a snooze, isn't noticed: a check finds mail by date.
- **No photos** for Gmail's people: the initials disc.
- **One sign-in per editor**, and Claude's once per Claude profile.
- **Spam** isn't shown: Google's server leaves it out.
- **Google's server is new** and made for agents: what it gives may change, and Email's reading of it changes with
  it.

## My calls, for Sean to check

Most important first:

1. **No copies of Gmail threads for agents**; Claude reads through Google's server, read-only, from `/mcp/v1self`.
2. **Nothing kept past 30 days.** **Sign out of Gmail** deletes everything, the Gmail chats too, in every editor;
   **a sign-in lost** in one editor ends only that editor's, and keeps the records and the chats, as Outlook's does.
3. **Needs you holds both mailboxes, above the switch**, as in the Jira part.
4. **The Claude box starts unticked under a company's AI gateway or a work Claude sign-in**, so a personal
   mailbox's mail doesn't reach a company by default; and turning it off later deletes the Gmail chats.
5. **The refresh token in each editor's secret storage**, so each editor signs in once.
6. **Email no longer needs Teams**, so a Gmail works with Teams off.
7. **A file picker in the *Add Gmail* tab's page**, so adding a Gmail works in a remote window too.
8. **Headers read where Google's server gives them** (`RAW`, for simple messages), and judged without them
   otherwise, as Outlook's are when Microsoft won't give them.

## Sources

- [Google Workspace AI Tools addendum](https://workspace.google.com/terms/ai-tools/)
- [Gmail API scopes](https://developers.google.com/workspace/gmail/api/auth/scopes)
- [Get started with the Google Auth Platform (Personal mode)](https://support.google.com/cloud/answer/15544987)
- [Manage App Audience](https://support.google.com/cloud/answer/15549945)
- [Configure the Google Workspace MCP servers](https://developers.google.com/workspace/guides/configure-mcp-servers)
- [OAuth 2.0 for iOS & desktop apps](https://developers.google.com/identity/protocols/oauth2/native-app)
- [Restricted scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification)
- [Google Workspace CLI](https://github.com/googleworkspace/cli), [gog: Personal mode, PR #1360](https://github.com/openclaw/gogcli/pull/1360),
  [gclientid](https://github.com/AnswerDotAI/gclientid)
