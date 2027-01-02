# jay

Jira Cloud in VS Code and Cursor. jay gets a sidebar of its own with a
tree of epic → task → sub-task for one project and one period, and
each ticket opens as an editor tab you can read and edit.

jay has no AI in it. It keeps a plain-text copy of the ticket in front,
so an agent beside it (Claude Code, the Claude CLI, or any agent that
reads files) knows which ticket "this ticket" means, and can summarize
it or change it with a Jira MCP server.

jay is not made by or affiliated with Atlassian.

- **Sidebar:** jay's icon in the Activity Bar. Needs you on top, then a
  search box, two folders (the open tickets assigned to you, and the
  ones you filed), a project picker and a period picker, then the tree.
  The badge counts what needs you (see "Needs you").
- **Ticket tabs:** the path, title, fields, description and comments,
  all editable in place, and the ticket's sub-tasks (an epic's child
  issues) to open. Nothing is sent to Jira until you act.

## Install

- **VS Code:** install **jay** (`seanahn.jay`) from the Marketplace.
- **Cursor:** jay isn't on Open VSX yet. Get the .vsix (the Marketplace
  page's **Download Extension** link, or `make package` in a checkout),
  then install it by hand with **Extensions: Install from VSIX…**.

## Signing in

jay works with Jira Cloud only. There are three ways to sign in:

| Way | How | When to use it |
| --- | --- | --- |
| **An API token** | Fill in the sign-in form in the Jira view (signed out, it shows where the tickets go; **Jira: Sign In** opens the view and focuses it): your site URL (for example `https://example.atlassian.net`, prefilled from `jira.site`), your Atlassian account email and an [Atlassian API token](https://id.atlassian.com/manage-profile/security/api-tokens) (**Create one** opens that page). **Sign in** checks them with Jira first; a bad site or a rejected token is said under the form. | The usual way. The email and token go in the editor's secret storage; the site goes in `jira.site`. |
| **An OAuth token file** | Set `jira.signIn.tokenFile` to a credentials JSON file another login tool writes, with `access_token`, `cloud_id` and `jira_url`. Optionally set `jira.signIn.refreshCommand` (for example `your-login --refresh`). | If another tool already signs you in to Jira with OAuth. jay runs the command when the token is about to expire, then re-reads the file. |
| **A jira-mcp wrapper or env file** | Set `jira.signIn.tokenFile` to a file with `JIRA_URL`, `JIRA_USERNAME` and `JIRA_API_TOKEN` lines, such as the wrapper script you start a Jira MCP server with. | If you already have that file. jay reads the three lines; `export` and quotes are fine. |

- When `jira.signIn.tokenFile` is set, it wins over an API token: the
  view shows a **Sign In** button instead of the form, and it (or **Jira:
  Sign In**) tries the token file again. When you have to sign in again,
  the button goes on to the sign-in of the tool that writes the file, if
  Agentic Works knows that tool from your company's file.
- Signed in, **Jira: Sign In** opens the form above the tree, to sign in
  again with another site or account; **Cancel** closes it.
- jay reads a token file, re-reading it when it changes. It never runs
  it and never writes it.
- **A token file that Agentic Works keeps.** With its switch **Keep
  sign-ins in VS Code** on, Agentic Works can take the file's long-lived
  token into VS Code's storage. The file then has only the next hour's
  token, and `kept_by`, which says who has the rest
  ([note 140](../../docs/notes/140-sign-ins.kept-in-vs-code.md)). jay
  never runs `jira.signIn.refreshCommand` for such a file: it asks
  Agentic Works to renew the sign-in, then re-reads the file. When you
  have to sign in again, the view's **Sign In** runs the sign-in of the
  tool that writes the file, and the new sign-in counts as soon as the
  file has it. Until then the view says why, at once if you clicked
  **Sign In** or **Refresh**:
  - "Your sign-in is in the computer's keyring, which is closed. Restart
    VS Code and enter the keyring's password, or sign in again."
  - "Your sign-in is in VS Code's storage, which can't be read. Restart
    VS Code, or sign in again."
  - "This sign-in is kept by another VS Code on this computer (Acme
    Works). Open that one, or sign in here."
- **Jira: Sign Out** deletes the API token from secret storage and the
  files it keeps (the copies, the current files and `seen.json`), in every
  window. It never touches a token file.
- The sidebar shows the address you're signed in with, beside
  `Jira | Confluence`. Hover over it to see which sign-in is in use, for
  example "Signed in as alex@example.com (API token)".

## The sidebar

- **The tree** shows one level at a time, without indentation. The
  epics come first; a ticket with children shows its key in a blue
  chip, `› DEMO-14`, that goes down into it, and a row above them shows
  the way back, a chip for each step:
  `All › DEMO-12 › DEMO-14 Build the widget` (or `Mine › …`), on two
  lines where one is too short. Click All or Mine for the epics again,
  or a blue key for that level; the grey key, the one you're in, does
  nothing, and its title opens that ticket. Clicking anywhere else on a
  row opens its ticket. The sidebar stays where you left it across
  refreshes and reloads, or goes to the nearest level still there.
- **Search:** typing lists every ticket in the tree whose key or title
  matches, wherever it is, each after its path (`DEMO-12 › DEMO-14 ›`,
  or `DEMO-12 › DEMO-14` before a match's chip), or under it where one
  line is too short for both; click the path to go there. After 3
  characters, jay also searches all of Jira and lists other matches
  under "Jira results". A full key, such as `DEMO-123`, offers "Open
  DEMO-123".
- **Recent:** clicking the empty search box drops down the 10 tickets
  you viewed most recently, in VS Code or in Jira in the browser (Jira's
  own history), with how long ago. On the Confluence side the same box
  lists pages. Up and Down move, Enter or a click opens the item as a
  click in the tree does. Typing, Esc, the × beside "Recent", a click
  or tap anywhere outside the box and the list, or leaving the sidebar
  closes it; clicking the box opens it again. If
  Jira can't be read, it lists the tickets opened in VS Code, and says
  so (for pages, nothing: jay records no page views). The Confluence
  list has no times, because its search doesn't give when a page was
  viewed.
- **Assigned to me** and **Filed by me:** two folders of open tickets,
  from every project, whatever the pickers below them say. Filed by me
  has the ones you filed that someone else has, or nobody yet. Click a
  folder to open or shut it. Both start shut, and one you open stays
  open, after a reload too; a shut one asks Jira nothing. The newest
  change comes first, 25 tickets at a time, with **More**. They are away
  while you search. A project Jira doesn't let you see is missing, even
  if you filed there.
- **Project picker:** type to filter by key or name. Your 5 most
  recent projects come first.
- **Period picker:** a quarter or a current sprint; with `jira.period`,
  any sprint or a fix version instead (see "Periods").
- **Mine | All**, beside the period picker. Mine shows every epic that
  holds something of yours, with its whole tree. Where only other people
  have tickets, it says "Nothing of yours here", with a "Show all" link.
  All shows every epic, Unclaimed first, then Claimed.
- **Whose a ticket is** shows in its key's colour: green for yours,
  purple for someone else's, none for one nobody has.
- **Columns:** each row shows the columns in `jira.columns`. The
  default is key, summary and status; you can add assignee, type,
  priority, due, labels and estimate.

The tree is cached, so it shows at once when the window opens, then
refreshes in the background.

In Agentic Works, a ticket's or a page's row has an icon after its title
when you hover it, always on a touch screen: it opens the item's Claude
chat, as the icon at the foot of its tab does, without the tab. Nothing
is sent, and the row stays in Needs you. A blog post, a folder and a
whiteboard have none ([note 224](../../docs/notes/224-tab.open-chat.md)).

## Confluence

jay also shows Confluence, with the same sign-in. A `Jira | Confluence`
switch at the top of the sidebar, under Needs you, picks the side. The
Confluence side has a search box, your mentions, your pages and a folder
with the pages of one space. The folder has the space's name: click the
name, with its `▾`, to pick another space, and the arrow before it to
open or close the folder. Clicking a page opens it as a tab, where you
can read it, edit it and comment, for example on
`https://example.atlassian.net/wiki/spaces/ENG/pages/12345`.

The page in front is written to `~/.cache/agentic-works/current.confluence`, with a
`# Brought to the front:` line saying when; switching jay off in Agentic
Works deletes it. Agentic Works installs a skill that tells its agents to
read it; for Cursor's own agent, add a line like this to its rules (or,
for Claude Code without Agentic Works, to your CLAUDE.md):

```
- Confluence: when I say "this page" without a link, read ~/.cache/agentic-works/current.confluence (written by jay); change Confluence only when I say so.
```

Set `jira.confluence.enabled` to `false` to hide the switch and stop
polling for mentions. With an OAuth token file, the login that wrote it
must have granted Confluence's granular scopes (such as
`read:page:confluence`), and saved them as `scope` in the file; without
them the Confluence side says "This sign-in can't use Confluence yet".
Jira is unaffected. The pictures in a page need one scope more,
`read:attachment:confluence`. Without it they show as labels, and a page
with pictures says so, with a **Sign in again** button. That helps once
your login asks for the scope; until then the page says that it has to.

Design and rulings: [docs/notes/420-confluence.design.md](../../docs/notes/420-confluence.design.md).

## Periods

`jira.period` chooses what the period picker lists.

**Quarters** (the default) are matched on epics. Tasks and sub-tasks
belong to their epic's quarter.

- `jira.quarter.fiscalYearStart` is the month your fiscal year starts
  (1 is the calendar year). The fiscal year is named by the year it
  ends in.
- `jira.quarter.patterns` lists how epics mark their quarter: `label:`
  templates match a label exactly, and `summary:` templates match part
  of the title. They use `{YYYY}`, `{YY}` and `{Q}`.

For example, if your fiscal year starts in May and epics carry a label
like `FY2027Q3` or a title like `Backups [Q3FY27]`, set:

```json
"jira.quarter.fiscalYearStart": 5,
"jira.quarter.patterns": ["label:FY{YYYY}Q{Q}", "summary:[Q{Q}FY{YY}]"]
```

Q3 FY27 is then November 2026 to January 2027.

After the quarters, the picker lists the project's current sprints, if
its tickets are in any. Pick one to see that sprint's tickets; when it
ends, its board's next sprint takes its place. They are read from the
tickets, so your sign-in needs no access to boards. A sprint left open
more than 30 days past its end date isn't listed.

**Sprints** lists the active sprints of the project's boards, then a
few future and recently closed ones. If the sign-in can't read boards,
it lists the open sprints the project's tickets are in; if it can't
read those either, jay falls back to quarters.

**Fix versions** lists the project's unreleased versions, then a few
recently released ones.

For sprints and versions, the tickets carry the period, and jay shows
each one under its epic, with "No epic" last, its open tickets first.

## Which view opens a ticket

`jira.ticketView` decides what a click opens, in the tree, in the two
folders, in "Jira results" and on "Open KEY".

- **`jay` (the default):** jay's own ticket tab, described below.
- **`atlassian`:** the issue page of Atlassian's own extension,
  "Atlassian: Jira, Rovo Dev, Bitbucket" (`atlassian.atlascode`). jay
  keeps its sidebar.
- **A soft dependency:** jay doesn't require that extension. If it
  isn't installed, or its command fails, jay opens its own tab instead
  and says "Opened in jay's view: <reason>" once per window.
- **When the Atlassian page loses its sign-in:** if its page stays
  "Jira Issue" for 15 s while jay can read the ticket, jay closes it and
  opens the ticket in its own tab. It offers **Restart extensions** once
  (it never restarts by itself, since that restarts every extension in
  the window). Clicks then go to jay's tab until you restart, or run
  **Jira: Use the Atlassian View Again** after signing in again there.
- **The agent still knows the ticket.** On each click jay fetches the
  ticket and writes `~/.cache/agentic-works/copies/jira/issues/<KEY>.jira` and `current.jira`, as
  for its own tab. While the Atlassian page of a ticket jay opened is the
  active tab, it is the ticket in front; closing that page removes its
  file.

## Editing in the tab

- **Fields:** status (Jira's transitions for the ticket), assignee
  (with **Assign to me**), priority, due date and labels. Picking a
  value sends it.
- **Title, description and comments:** edited in place, as formatted
  text. Nothing is sent until you press Save or Comment. You can edit
  your own comments. What you haven't sent is still there after a reload
  of the window, or a restart of the extensions, here and on a Confluence
  page.
- **Content jay can't edit,** such as tables, panels and pictures, is
  kept exactly as it is. You can move or delete it, but not edit
  inside it. A table is shown as a table, and the plain-text copy has
  it as a Markdown table. A picture is shown too (below); the rest shows
  as a label.
- **Pictures** (png, jpeg, gif and webp, up to 8 MB each) load as you
  scroll to them, here and on a Confluence page. A click shows one full
  size, and another click has it fit again. Other files, and pictures
  that can't be shown, are labels with their name, such as
  `[file: Report.pdf]`. The plain-text copy has the names, not the
  pictures.
- **Links:** a click on a link to a ticket of jay's site, or on a
  ticket key of a project jay knows, opens that ticket here, as a click
  on a sub-task does; one to a Confluence page of the site opens it in
  a page tab, or in the browser if jay doesn't show it. Jira's smart
  links (cards) are links too, by the ticket's key or the address,
  except in an editor, where they stay labels, so saving keeps them.
  Ctrl/Cmd-click on a link, and any other link, open in the browser. A
  Confluence page tab does the same, but opens a ticket as a click in
  the tree does
  ([note 411](../../docs/notes/411-jira.links.md)).
- **Conflicts:** before saving, jay re-reads the field. If it changed
  in Jira since you opened it, jay doesn't save; it keeps your draft and
  offers Reload.
- **Failures:** jay never resends a write by itself. Your draft is
  kept, with Retry. A comment you send again is looked for first, so it
  isn't posted twice when only the answer was lost.

## Needs you

The first section of the sidebar, above the `Jira | Confluence` switch,
lists what is waiting on you anywhere on the site, Jira and Confluence
together, newest first, one row per ticket or page. The search box and
the pickers don't narrow it. A row is:

- **A mention of you** by someone else, in a ticket's description or
  comments, or on a Confluence page or in its comments. It leaves when
  you comment on that ticket or page after it. One that an edit adds to
  a ticket's comment counts too, and is as old as that comment.
- **A ticket newly assigned to you** by someone else, with their comment
  if they left one with it. It leaves at any move of yours on the
  ticket after it (a comment, a status change, a reassignment, any other
  change), or when someone else assigns it away.
- **A new comment** by someone else on a ticket assigned to you, or on
  a page you created. It leaves when you comment there after it, or the
  ticket is no longer yours.
- **A ticket you reported**, in any project, that someone else comments
  on, or that someone else closes or resolves (shown as "Ana Lima
  closed it as Closed (Done)", with the comment they left with it). A
  close by automation counts too: a request closed unactioned is yours
  to see. A comment row leaves when you comment after it; a close row
  leaves at any move of yours (a reopen, a comment) or when anyone
  reopens it.

Other comments and changes by apps and automation don't count. Opening the
ticket or page doesn't take a row out. Editing a comment doesn't answer
a mention or a comment (on a ticket it is a move, which answers an
assignment). **Clear** (the ✓ on a row, on hover; always, on a touch
screen) takes it out until something newer comes. A ticket or page you
can no longer see goes too.

Clearing or answering a row also ends what its ticket's line in the
tree, or its page's line in Mentions, lit up for. A page has several
threads: a reply in one takes the page's row out, but leaves a mention
in another lit in Mentions.

The first start looks back 7 days. Confluence rows follow
`jira.confluence.enabled`.

Each kind of row can be switched off, in the Rules tab of the AI Agents
side bar or in Settings (search for `needsYou`): mentions of you,
tickets assigned to you, comments on your tickets, tickets you reported,
and on the Confluence side mentions of you and comments on your pages. A
switch only filters what Needs you shows. The checks and the records go on, so
what still waits is back at once when it is on again, and the tickets'
and pages' own lines stay as they are. A row that another rule lets in
too stays. While a rule is off, the heading says "1 rule off", or how
many, with their names on hover, and the empty line names them
([note 613](../../docs/notes/613-needs-you.rule-switches.md)).

The Activity Bar badge counts these rows, from the window's start, and
its tooltip names the newest three. A Needs you poll runs every 2
minutes, and every 15 minutes a sweep re-reads each row's ticket or
page, so an answer made in the browser takes the row out within 15
minutes.

The rows are kept in `~/.config/agentic-works/jira/needs/` (mode 700,
files 600), shared by every window and editor, so a Clear holds
everywhere. Sign Out, or signing in here as another account, empties it.

Needs you's counts are in `~/.config/agentic-works/jira/counts/`, by
day, for 90 days. They hold no text, name or address, as each count is
a file named by a hash, so Sign Out leaves them. Each row drawn counts
as `<rule>.in`, then `<rule>.cleared` or `<rule>.answered` if it leaves
that way, once a day for its fact, across windows. A row a switch takes
out counts as neither. The rules are
`jira.mention`, `jira.assigned`, `jira.comment` and `jira.closed`, and
`confluence.mentionComment`, `confluence.mentionPage` and
`confluence.comment`. After a sweep, at most once each 15 minutes
across windows, one search reads the tickets you watch and aren't
assigned that changed in the last 20 minutes, and counts their comments
of those 20 minutes by people, not you, that don't mention you:
`jira.watched.comment` and `jira.watched.ticket`, what a rule for
watched tickets would let in. No model judges these rows, and nothing
shows the counts: they are read by hand, or by an agent
([note 610](../../docs/notes/610-needs-you.rules.md)).

The design, and what it can miss:
[note 621](../../docs/notes/621-needs-you.jira.md).

## Notifications

A ticket lights up until you open it, or clear or answer its row in
Needs you
([note 621](../../docs/notes/621-needs-you.jira.md#one-alert-2026-12-23)):

- **A mention of you** in a comment or the description: the ticket
  pulses.
- **A new comment** by someone else on a ticket assigned to you: the
  ticket turns bold.
- **A new epic** in the project and quarter: bold, marked "new".

jay sees these only on the tickets it polls: the tree, your open tabs,
and tickets assigned to you anywhere on the site. A mention on a ticket
outside those, such as one in Filed by me from another project, isn't
seen. These don't add to the badge; Needs you's rows do, and they see
the whole site.

## The agent hook

Each open ticket is written as text to
`~/.cache/agentic-works/copies/jira/issues/<KEY>.jira`, and
`~/.cache/agentic-works/current.jira` is the one most recently in front, with a
`# Brought to the front:` line saying when; switching jay off in Agentic
Works deletes it. What the secret check's rules find in a ticket or a
Confluence page (a key, a token, a password) is hidden in its file and in
Needs you's records, while the tab shows the real text; an agent can use
a hidden value only through `aw-secret`, once you allow its command
([note 721](../../docs/notes/721-secrets.copies.md)). Agentic Works
installs a skill that tells its agents to read `current.jira`; for
Cursor's own agent, add this line to its rules (or, for Claude Code
without Agentic Works, to `~/.claude/CLAUDE.md`). jay never writes those
files:

```
- Jira: when I say "this ticket", "this issue" or "the epic" without a key, read ~/.cache/agentic-works/current.jira (written by jay); change Jira only when I say so, with the Jira MCP server and the keys in it.
```

- **Claude Code** (panel or CLI, in VS Code or Cursor) reads it from
  `~/.claude/CLAUDE.md`.
- **Cursor's own agent:** add the same line in Cursor Settings → Rules
  → User Rules.
- **perch** picks up the ticket in front automatically, through the
  `jay.activeIssueFile` command.
- Other extensions can call the hidden `jay.openTicket` (key),
  `jay.openPage` (address), `jay.linkRules` and `jay.projectKeys`
  commands. `jay.linkRules` says which links are jay's: its site,
  whether a Confluence page opens in jay now, and the projects it knows.
  Agentic Works' Agents, Teams, Email and Repos parts ask it, and open
  through `jay.openTicket` and `jay.openPage` a link to a ticket or a
  page of the site, and a ticket key of those projects, in the words
  their tabs show
  ([note 411](../../docs/notes/411-jira.links.md)).

## What jay writes to disk

The copies are under `~/.cache/agentic-works/copies/jira`, the current
files at the top of `~/.cache/agentic-works` (a folder Agentic Works'
other parts share; jay deletes only its own files there), and the state
under `~/.local/share/agentic-works/jira`, with directories mode 700 and
files mode 600 ([note 131](../../docs/notes/131-folders-under-one-name.md) says where and why):

- `copies/jira/cache/`: the cached trees. Each file belongs to the account that
  wrote it and is never shown to another.
- `copies/jira/issues/*.jira`: one file per open ticket tab (jay's, or an
  Atlassian page jay opened), removed when the last tab showing it
  closes, in any window.
- `copies/jira/pages/*.confluence`: the same for Confluence pages.
- `current.jira` and `current.confluence`, in `~/.cache/agentic-works`: the
  ticket or page most recently in front, with the time it was brought to the front.
- `~/.local/share/agentic-works/jira/seen.json`: when you last looked at each ticket.
- `~/.local/share/agentic-works/jira/refresh.lock`: held while a token file's refresh command runs.

Set `jira.agentFiles` to `false` to stop writing the copies and the
current files; they are deleted when you do. **Jira: Sign Out** deletes
the copies, the cache, the current files and `seen.json`, and empties Needs you's folder,
`~/.config/agentic-works/jira/needs/`. jay never writes a token file.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `jira.site` | (empty) | Your Jira Cloud site URL, for API-token sign-in |
| `jira.signIn.tokenFile` | (empty) | A token file another tool keeps: OAuth JSON, or a jira-mcp wrapper or env file. Wins when set |
| `jira.signIn.refreshCommand` | (empty) | A command that refreshes an OAuth token file |
| `jira.period` | `quarter` | What the period picker lists: `quarter` (quarters, then the current sprints), `sprint` or `fixVersion` |
| `jira.quarter.fiscalYearStart` | `1` | The month the fiscal year starts, 1 to 12 |
| `jira.quarter.patterns` | `["label:FY{YYYY}Q{Q}", "label:FY{YY}-Q{Q}", "summary:[Q{Q}FY{YY}]"]` | How epics mark their quarter |
| `jira.placeholderAssignees` | `[]` | Display names or account ids that count as unclaimed, for example `["Team Queue"]` |
| `jira.columns` | `["key", "summary", "status"]` | Row columns, in order; also `assignee`, `type`, `priority`, `due`, `labels`, `estimate` |
| `jira.ticketView` | `jay` | What a click opens: `jay`, jay's own tab, or `atlassian`, the Atlassian extension's issue page (jay's tab if it isn't installed or fails) |
| `jira.agentFiles` | `true` | Write each open ticket to `~/.cache/agentic-works/copies/jira` for an agent |
| `jira.confluence.enabled` | `true` | Show the Jira \| Confluence switch and poll Confluence mentions |
| `jira.needsYou.mentions` | `true` | Needs you: an @mention of you in a ticket |
| `jira.needsYou.assigned` | `true` | Needs you: a ticket assigned to you |
| `jira.needsYou.comments` | `true` | Needs you: a comment on a ticket assigned to you |
| `jira.needsYou.reported` | `true` | Needs you: a comment on, or the close of, a ticket you reported |
| `jira.needsYou.pageMentions` | `true` | Needs you: an @mention of you in Confluence |
| `jira.needsYou.pageComments` | `true` | Needs you: a comment on a page you created |

`jira.site`, `jira.signIn.tokenFile` and `jira.signIn.refreshCommand` are read only from your user settings (or the remote's settings in a remote window); a workspace's `.vscode/settings.json` can't change them.

## Development

```
make install     # links this checkout into VS Code / code-server; reload the window
make test        # offline tests: no network, no real token
make package     # a .vsix
make vendor      # rebuilds the committed ProseMirror bundle, media/prosemirror.js
```

## Design

What jay is for and the decisions behind it:
[docs/notes/410-jira.design.md](../../docs/notes/410-jira.design.md). Needs you and the
badge: [note 621](../../docs/notes/621-needs-you.jira.md).

## License

MIT. The ticket editor bundles ProseMirror (MIT); its license texts are
in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
