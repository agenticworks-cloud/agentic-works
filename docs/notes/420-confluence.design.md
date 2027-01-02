# 420 — Confluence: design

Confluence pages in jay, beside Jira. Written 2026-11-20, during
brainstorming, before any code. **Approved and built (2026-11-20).**
Calls marked *(builder's call)* were made while writing this note.
Everything else is Sean's. What changed during the build is in
"Rulings during the build" at the end, and in place below. For
installing and using it, see the [README](../../parts/jira/README.md#confluence).

This note extends [410](410-jira.design.md); everything there still holds
unless this note says otherwise.

## Purpose

Confluence pages reach Sean as references, and today each one means a
trip to the browser, with Claude unable to see the page unless he pastes
it in:

- links in a Teams chat, such as a teammate's living requirements page
  or the setup page everyone goes back to when something breaks;
- pages he published himself;
- most often, pages a Jira ticket points to while Claude helps him
  triage, and Confluence links in Claude's own replies.

jay adds Confluence beside Jira. The same sidebar switches between the
two, a page opens in the middle pane, where it can be read, edited and
commented on, and the page in front is written to a plain-text file so
Claude knows which page "this page" means.

Confluence is Atlassian's too: same site (`<site>/wiki`), same account,
and the same API token or OAuth login. Atlassian's own VS Code extension
has no Confluence view, which is why this lives in jay.

### Goals

- A Jira | Confluence switch in jay's sidebar.
- A Confluence side modelled on Confluence's own left panel: a space
  picker, a title search, and the space's page tree.
- Pages open in a tab, readable, editable in place, with comments.
- Links to Confluence pages open in jay instead of the browser: in
  Claude's replies in perch, and in Jira tickets.
- The page in front is a file Claude can read.
- @mentions of Sean on Confluence are flagged.

### Non-goals (first version)

- Creating, moving, copying or deleting pages; page permissions;
  attachments upload; templates.
- Creating new inline comments (comments anchored to a text
  selection). Existing ones are shown *(builder's call)*.
- Blog posts and whiteboards, databases and other non-page content:
  they show in the tree as items that open in the browser *(builder's
  call)*.
- Notifications other than mentions.

### Anti-goals

The anti-goals of 410 hold here too:

- nothing is written to Confluence unless Sean acts;
- a page edit never silently loses content, macros included;
- jay never saves over someone else's newer version;
- tokens are never leaked.

## The sidebar

- **The switch:** `Jira | Confluence` at the top of jay's sidebar, under
  Needs you since 1.1.41 ([note 621](621-needs-you.jira.md)).
  jay remembers the side across reloads *(builder's call)*. Since
  2026-12-25 it is two underlined words, as Email's Focused | Other is,
  with the account's address on the same line ([410](410-jira.design.md),
  "The switch underlined, the address on its line").
- **The header** follows the switch: JIRA or CONFLUENCE (Sean).
- **The container title,** the Activity Bar tooltip, becomes "Jira
  and Confluence" (Sean).

The Jira side is unchanged. The Confluence side has, top to bottom:

- **The account line,** as on the Jira side. Since 2026-12-25 it is the
  switch's own line, one for both sides.
- **A search box:**
  - It filters the loaded page tree by title as Sean types.
  - After 3 characters and a 400 ms pause, it also searches all of
    Confluence by title and text, using CQL
    (`siteSearch ~ "<query>" AND type = page`). Up to 20 results show
    under "Confluence results", as on the Jira side.
  - A pasted Confluence URL, including a short link `/wiki/x/…`,
    offers "Open this page".
- **Mentions,** a small section that shows only when there are
  unseen mentions (see "Mentions").
- **My pages** (Sean): the pages Sean created, in any space, newest
  first.
  - It is a collapsible section (Sean). It is collapsed by default, and
    jay remembers whether it is open *(builder's call)*.
  - It uses CQL `creator = currentUser() AND type = page`, shows 25
    with "More", and refreshes when expanded and every 15 minutes while
    open *(builder's call)*.
  - Each row shows the title and space. Its tooltip shows the full title
    and the space only; the listing has no author or date, and fetching
    them per row would cost a request each *(ruling during the build)*.
- **The space's folder:** the pages of the chosen space, nested as in
  Confluence: folders, pages and their children. It is collapsible like
  My pages and open by default *(builder's call)*. Its heading,
  `⌄ DEMO SPACE ▾`, also picks the space ("The space is picked in its
  folder", below).
  - Top-level items load with the space. Children load when a branch is
    expanded, since a space can hold thousands of pages.
  - The loaded part is cached under `~/.cache/agentic-works/copies/jira/cache/` per space, owned by
    the account that loaded it, as for Jira.
  - Each row shows the title. Its tooltip shows the full path only, and
    the kind of an item that isn't a page, for the same reason. Folder
    names show as "…" in a page tab's path *(ruling during the build)*.

Recent and Starred, as in Confluence's own panel, are useful but wait
for later *(builder's call)*. Recent came in 1.1.32: the 10 pages viewed
last, dropped down under the empty search box as on the Jira side (410,
"Closing the Recent list"). Starred hasn't.

**The space is picked in its folder (2026-12-25).** *(Sean, with a
screenshot: "confluence sidebar, atm, we have space/project dropdown,
then my pages , the space/project folder, like [its name], don't we want
to move the dropdown to the folder, combining them together?"; then
"yes" to what follows.)* Until then a space box, like the Jira side's
project box, stood between the search box and Mentions. It was above My
pages as if it filtered them, though those are his pages in every space,
and it said the folder's name again. Now the folder's heading does both:

- **The name, with its ▾,** opens the list of spaces, as the name of a
  repository's branch opens its branches in Repos. A box takes the
  name's place: Sean types to filter by key or name. The 5 most recently
  used spaces come first, and personal spaces are in the list too
  *(builder's call)*.
- **The arrow,** and the rest of the heading, open and close the folder.
  The name no longer does.
- **After a pick** the folder opens if it was closed, also when he picks
  the space it already has *(builder's call)*.
- **Enter picks and Esc closes the list,** and the focus goes to the
  name. A click elsewhere closes it too, and the focus isn't taken back
  *(builder's call)*.
- **With no space yet** the heading says `PICK A SPACE ▾`. It has no
  arrow, and a click anywhere on it opens the list *(builder's call)*.
- **The space's key** shows in the list, and when he points at the name.
- **A state that comes while the list is open** keeps it open, with what
  he has typed, and "Loading…" waits until it closes *(builder's call)*.
  So the heading stays in the page from one state to the next, while the
  rows around it are made anew.
- **What it costs** (told before he said yes): with My pages open, the
  space is picked under its rows, 25 at first, and not near the top.
- **The Jira side keeps its project box** (told too): it is right above
  the tickets it changes, and nothing there says its name again.
- **Known limits:** a click on a row under the open list closes the list
  and the rows move up, so that click opens nothing, as with the project
  box. My pages' heading still loses the keyboard's focus when a state
  comes.

Needs you's arrow, on both sides, was drawn on the first letter of its
name, as My pages' was until 1.1.22. It is now drawn as the other
headings' are, clear of the name and over the start of its rows.

Checked by the page and host tests, in headless Chrome with a mouse and
keys at 170, 230 and 314 px, and in a throwaway VS Code against a made-up
Confluence. Built on space-folder, from local main at `0e7f9fdc1`,
merged locally into main in `ff8176f6` and included in 1.1.58.

**A page's chat from its row (2027-01-01).** Every row of a page has the
button of the page's Claude chat after its title, while the pointer is on
the row: in Needs you, Mentions, My pages, the space's folder, the
search's results and Recent. The page doesn't open, and a mention stays
unseen. A blog post, a folder and a whiteboard have no such button, as
they have no page here *(builder's call)*. How it looks and what it says
is in [note 224](224-tab.open-chat.md#from-a-row-of-a-side-bar).

## The page tab

A page opens as its own tab in the middle pane: jay's own webview, since
Atlassian's extension has none for Confluence. Clicking a page that's
already open focuses its tab. One page tab is open at a time: opening
another closes the ones with no editor open (since 2026-12-10). Since
2026-12-13 the tab is labelled **Confluence**, whatever page it shows,
and the page's header names it *(Sean, with the ticket tab's **Jira**;
before, the tab carried the page's title)*. Built on works7, merged
locally into main in `b4e58fa0` and included in 1.1.42. **After a
reload** (2026-12-17), opening a page also closes the Confluence tabs VS
Code brought back but hasn't shown, as the ticket tab does with Jira's
(note 410, "The ticket tab", where the rule and its exceptions are, and
the fix of 2026-12-23: at times the clean-up closed the new tab itself,
so that a click on a page opened nothing).

**What he typed comes back (2026-12-24)**, after a window reload and
after VS Code's **Restart Extensions**, as on a ticket (note 410, under
the same words; how, in [note 320](320-email.design.md), "After the
extensions restart"). The page keeps what he typed in the title and the
body, which are one draft with the version it started from, in each
comment he is editing, in each reply, and in the new comment.

- **Changed in Confluence since he started:** a draft of the page comes
  back with "Confluence now has:" when the page has a later version by
  then, and a comment he was editing when it says something else.
- **While the page can't be read,** the new comment is at the top of the
  tab with the rest, as its box shows only once the page has loaded. So it
  is with a sign-in that has no Confluence. A tab left as the extensions
  restarted stays as it is until Confluence has answered.
- **A comment or a reply he sent that has no answer yet,** or was told had
  failed, is looked for among the page's comments, which are all loaded:
  the comment among those on the page, the reply among those in its
  thread. If it isn't there, its box says "Not sent". As he sends it
  again it is looked for once more, so it isn't posted twice (410, "On
  failure").
- **An edit of a comment that is gone since,** or a reply to it, is shown
  after the other comments, for him to copy the text. Such an edit used to
  stay open and not be shown. What he had typed on a page that takes no
  comments any more is shown too.
- **Known limit:** on a very long page each key takes longer, as the whole
  page is written down each time: about 2 ms at 100 KB, 6 at 300 KB and
  20 at 1 MB (headless Chrome, on Sean's machine).

- **Header:** the space › parent path, the title, the author, and when
  it was last updated, by whom. An "Open in Confluence" link.
- **Body:** rendered from the page's Atlassian Document Format (ADF,
  the same format as Jira's descriptions), with the same renderer.
  Macros and other content jay can't edit show as labeled blocks, but
  a table is drawn as a table, read-only, since 2026-12-14 (410,
  **Tables are drawn**), and a picture is shown since 2026-12-29
  (**Pictures**, below).
- **Editing** works like jay's ticket description: in place, as
  formatted text, with ProseMirror and the lossless atoms of 410. Edit,
  then Save or Cancel. The title is edited in a plain box, as for
  tickets.
- **Conflicts:** Confluence numbers every version, and a save must
  name the next number. jay saves with the version the draft started
  from plus one.
  - If Confluence refuses (409, someone saved first), jay shows "Changed
    in Confluence since you opened it", keeps the draft, and offers
    Reload, which shows "Confluence now has:" beside it, as for tickets.
  - The same rules as 410 apply: never resent automatically, one write
    at a time per page, and a timeout checked by re-reading, never by
    resending.
- **Comments (page comments):**
  - shown below the body, oldest first, with their replies nested;
  - Sean can add a comment, reply to one, and edit his own;
  - nothing is sent until he presses the button;
  - `@` inserts a mention, as on the Jira side.
- **Inline comments** already on the page are listed with the
  highlighted text quoted, and can be replied to. Creating new ones is
  out of scope.
- **One Save for title and body** *(builder's call)*: Confluence saves
  a page whole (title, body, version together). If both are being
  edited, one Save sends both; a title-only save sends the body as
  loaded, and the version check refuses it if the body changed since.
- **Staying current** *(builder's call)*: as for tickets in 410, the
  page in front is re-read every 30 seconds (version number only, then
  the page when it changed). While an edit is open, a change shows
  "Updated in Confluence, Reload" and the draft is kept.
- **Pages jay won't edit** *(builder's call)*: pages still on the
  legacy editor (saving their converted body would rewrite legacy
  macros) and live pages (they save continuously, without the version
  model) open read-only with "Edit in Confluence". So do pages whose
  status isn't `current` (archived, for one): no editor and no comment
  box, since saving sends status `current` and could un-archive the page
  *(ruling during the build)*.

**Pictures (2026-12-29).** The pictures in a page's body and comments are
shown, as a ticket's are. Sean's words, the look and the rules are in
[410](410-jira.design.md), "Pictures". What differs for a page:

- **A permission more.** To read a page's files, the sign-in needs
  `read:attachment:confluence` ("Signing in", below). Without it the
  pictures stay labels, nothing is asked for, and the tab says so above
  the body, as Sean was told it would: "This sign-in can't read
  Confluence's pictures yet. Sign in to Jira again to see them." It says
  so only on a page that has a picture. The words, and the button **Sign
  in again** beside them, are the builder's call.
- **Sign in again** runs the sign-in of the company's tool that writes the
  token file, as the sidebar's **Sign In** does (410, "Signing in"). Where
  no such tool is known, it only reads the token file again. Once that has
  ended, and Confluence has answered the new sign-in, the tab shows its
  pictures, with no reload and with what he was typing left alone. After
  any other new sign-in it does so within 30 seconds.
- **Signed in again, and still no pictures.** The tool he signs in with may
  not ask for the permission yet. The line then says so, rather than
  sending him round once more: "This sign-in still can't read Confluence's
  pictures. The tool that signs you in to Jira has to ask for one more
  permission first: read:attachment:confluence." So does the line on each
  page he opens after that in the same window. The button stays, for when
  the tool has changed. He reads the same if he gave up halfway, as it
  holds then too *(builder's call)*.
- **Which file it is.** Confluence's list of a page's files has the id the
  text has a picture by (`fileId`), so its name isn't needed. A picture
  copied from another page may still be that page's file. The text then
  names that page, and its list is asked for. If that page is gone, or he
  may not see it, the picture is a label. Where no file has the id, the
  one file of the picture's name is it *(builder's call)*.
- **The names in the agents' copy.** A text may have a picture without
  its name. The list of the page's files has it, so the list is read with
  the page when there is such a picture. If that fails, the copy says
  `[image]`, and the page opens all the same.
- **The Jira keys the copy lists** are looked for outside these labels, as
  a file's name can look like a key (`SCR-20261218-klmn.png`).

**Known limits,** besides those in 410:

- For the address the bytes come from, Atlassian's own list of
  permissions has this one as Beta. It was enough on 2026-12-29: 34
  pictures were asked for on eleven real pages, and each came whole.
  Should it be refused one day, the older
  `readonly:content.attachment:confluence` is to be asked for as well.
  The address in the list of files is no way out: it is refused to an
  OAuth sign-in.
- After signing in again, a picture without a name in the text gets its
  name in the copy only as the page is next loaded.
- An API token is taken to be allowed to read files. One that isn't has
  labels, and no line that says why; the log does.
- Not yet tried on a picture in a real page's comment: none of those
  eleven pages had one.

## Links into jay

- **In perch (Claude's replies and Sean's messages):** a Confluence URL
  on the jay site shows as a link. perch makes a plain click open it
  through jay (`jay.openPage(url)`). Ctrl/Cmd-click still opens the
  browser. Without jay, links behave as today (Sean). perch 0.7.35 did
  this for Claude's replies; 0.7.36 made the web addresses in Sean's own
  messages links too (Sean).
- **In every tab that shows someone's words (2026-12-17)** *([note 411](411-jira.links.md))*:
  the Claude and Codex tabs, Teams, Email, jay's ticket and page tabs,
  and the Repos part's pull requests and commits. A plain click on a
  link to a page of the jay site, while jay shows pages, opens it
  through jay, and so does one to a ticket of the site, whatever its
  project; a ticket key of a project jay knows is a link to the ticket.
  The browser gets a link jay can't open.
- **In Jira tickets:**
  - The ticket tab lists the Confluence pages the ticket references
    under "Confluence pages": links in its description and comments,
    plus Jira's own remote links to Confluence ("mentioned in").
  - Clicking one opens it in jay.
  - The ticket's `.jira` file lists them too, with their titles and
    URLs, so Claude sees them while triaging.
  - With `jira.ticketView` at `"atlassian"` (410; the default until
    Agentic Works 0.5.10) tickets open in Atlassian's extension, which
    jay can't change. There the list isn't shown and links go to the
    browser; the `.jira` file still lists them, which is what Claude
    reads *(builder's call)*.
- **Short links** (`/wiki/x/<id>`) are decoded locally: the tiny id
  encodes the page id. If decoding fails, the link opens in the browser
  *(builder's call; following the redirect doesn't work on the OAuth
  sign-in)*.
- **perch's contract** *(builder's call)*: jay adds `jay.siteUrl()` so
  perch knows which links are jay's (since 2026-12-17 perch asks
  `jay.linkRules()` instead, below). `jay.openPage(url)` returns true
  when jay opened it (including an error tab for 403/404), and false
  when it couldn't: signed out, Confluence turned off, or not a page.
  On false, perch opens the browser.
- **`jay.linkRules()`** (2026-12-17, note 411) answers every part's
  question of which links are jay's: `{ site, pages, projects }`, the
  origin of the sign-in's site while jay runs (else null), whether a
  page link opens in jay now (Confluence on, and the check of this
  sign-in's access to it done and passed), and the keys
  `jay.projectKeys()` gives. The Agents, Teams, Email and Repos parts
  ask it at their start, 2, 5, 15 and 45 seconds after it, every 5
  minutes and as one of their tabs comes into view or to the front, and
  again at a click. Then a link of the site goes to `jay.openTicket` or
  `jay.openPage`, and to the browser on false or a failure; a key goes
  to `jay.openTicket`, only for a project jay knows. jay's own tabs get
  the same answer with each render.
- **Links to other sites** or non-page content open in the browser.
- **In a page tab, each link opens once (2026-12-05).** VS Code opens a
  link clicked in a webview itself, whether or not the page prevents the
  default, and in a trusted workspace without asking (410, "A link opens
  once"). The tab also sent every link in its text to jay, which opened a
  page in a tab and anything else with `openExternal`: so a page opened
  in jay and in the browser, and any other link opened twice, with the
  "open the external website?" dialog. Each render now names the links
  jay opens (`pageLinks`: the pages on the jay site linked from the body
  and every comment, by `confluenceLinksIn`). A click on one of those
  goes to jay and no further, the rest are VS Code's alone, and a click
  on a link in an editor only places the cursor. "Open in Confluence" is
  a button, which jay opens, so it can still ask first. Checked in the
  page and host tests. Not yet seen in VS Code. Built on works4, merged
  locally into main in 591114f (2026-12-05) and included in 1.1.38.
  `pageLinks` went on 2026-12-17 (below).
- **In a page tab, every link to the site (2026-12-17)** *(note 411)*.
  The render names no links now: `pageLinks` went, with its test, and
  the shared click rule takes a plain click on any page or ticket
  address of the site. A page goes to the tab's `openPage`, which opens
  it in a tab or hands it to the browser; a ticket's link, card or key
  (a key of a project jay knows) goes to `jay.openTicket`, which opens
  it as a click in the tree does. Cards are links in the reading view,
  by the ticket's key or the address, and chips in an editor, so saving
  keeps them; the "Confluence now has:" beside a kept draft is drawn as
  the reading view is. The rest are VS Code's, and a click on a link in
  an editor only places the cursor, as before. Built on links-to-jira,
  merged locally into main in `94d6b754` and included in 1.1.46.

## How the agent knows the page in front

As for tickets:

- Each open page has a plain-text file, `~/.cache/agentic-works/copies/jira/pages/<space>-<id>.confluence`.
- The page in front is copied to `~/.cache/agentic-works/current.confluence`, with a time line,
  `# Brought to the front: 2026-12-02T22:03:05Z` (UTC), after its three header lines. It is stamped whenever the
  copy is made for the page in front; a rewrite of the same page keeps the line already there, and a copy from an
  older version has none *(my call)*. Switching jay off in Agentic Works deletes it, once the tabs have closed; a
  window closing keeps it.
- `jay.activePageFile` returns the open page's file, for perch's IDE
  context.

perch adds an entry for jay's page tab (viewType `jay.page`, label
"Confluence page"). Agentic Works installs a skill that tells its agents to
read the copy; for Cursor's own agent, add one line to its rules *(the
wording is the builder's call)*:

```
- Confluence: when I say "this page" without a link, read ~/.cache/agentic-works/current.confluence (written by jay); change Confluence only when I say so.
```

**What the file holds:**

- a header with the title, URL, space, page id, version, author and
  last-updated time;
- the path from the space home;
- the body as plain text, using the ADF → text writer of 410, with
  macros as `[macro: <name>]`, since 2026-12-14 tables as Markdown
  tables, and since 2026-12-29 pictures and other files by their names;
- the page comments with author and time, capped at the newest 50,
  with inline comments quoted;
- the page's children, one line each with title and id;
- the Jira keys the page mentions.

## Mentions

- **What counts:** an @mention of Sean on any page or comment, in any
  space, made by someone else (Sean).
- **How jay finds them:** a CQL search, `mention = currentUser()`,
  newest first, every 5 minutes. It runs 4× slower when the window is
  unfocused, with the same backoff as 410's pollers *(builder's call)*.
- **The first run sets a baseline,** so old mentions don't light up,
  the same rule as 410.
- **What is new** *(builder's call)*: CQL returns content that mentions
  Sean now, not mention events. A mention is new when a page or comment
  id appears in the results that wasn't there before. Later edits to
  content already in the set don't light it up again. "Someone else"
  is judged by the comment's author, or the page's last editor; content
  Sean wrote or last edited is skipped.
- **How they show:** a "Mentions" list at the top of the Confluence
  side, newest first.
  - Each entry shows the page title, who mentioned Sean, and when. It
    pulses until opened, and counts in the Activity Bar badge.
  - There is no "Confluence: N mentions" line on the Jira side: the
    Activity Bar badge already counts Confluence mentions on both sides
    *(ruling during the build; the earlier design had such a line)*.
- **Opening one** opens the page and scrolls to the comment when the
  mention is in a comment. That marks it seen in `seen.json`, shared
  across windows, as in 410. Opening a page by any route, or bringing
  its tab to the front, also marks that page's mentions seen
  *(ruling during the build)*.
- *2026-12-12:* the badge now counts Needs you instead
  ([note 621](621-needs-you.jira.md)),
  not these mentions. The pulse is unchanged.
- *2026-12-23:* clearing the page's row in Needs you takes its mentions
  off this list too, and answering a mention takes that one off
  ([note 621](621-needs-you.jira.md#one-alert-2026-12-23)).

## Signing in

The same sign-in as Jira, no second login:

- **API token, and the jira-mcp wrapper file:** basic auth against
  `<site>/wiki/api/v2/…` and `<site>/wiki/rest/api/…` (CQL search).
- **OAuth token file:** calls go to
  `https://api.atlassian.com/ex/confluence/<cloud_id>/wiki/…`.
  - The login tool that writes the token file saves the `scope` from
    Atlassian's token response in it. jay reads it:
    - no granular Confluence scopes: the Confluence side shows "This
      sign-in can't use Confluence yet" (Jira is unaffected);
    - granular read scopes but no write scopes: pages are read-only,
      Edit and comment are disabled with "This sign-in can't edit
      Confluence", and no write is attempted;
    - granular write scopes: everything works.
    *(builder's call)*
  - Confluence's v2 API accepts only its *granular* OAuth scopes, not
    the classic ones (`read:confluence-content.all`, …).
  - **Sean's ruling:** the OAuth app and its login tool ask for the
    granular scopes beside the classic ones (which a Confluence MCP
    server may still use). jay therefore uses one API, v2, on every
    sign-in. The scopes jay needs, checked against Atlassian's
    published per-operation scopes:
    - pages: `read:page:confluence`, `write:page:confluence`;
    - the tree: `read:hierarchical-content:confluence`;
    - a page's ancestors: `read:content.metadata:confluence`;
    - spaces: `read:space:confluence`;
    - comments: `read:comment:confluence`, `write:comment:confluence`;
    - users: `read:user:confluence`;
    - CQL search (v1): the classic `search:confluence`.
  - Without them, the Confluence side shows "This sign-in can't use
    Confluence yet" until the user logs in again with them.
  - Since 2026-12-29 one more, for the files of a page and so its
    pictures: `read:attachment:confluence`. Without it everything else
    works as before (**Pictures**, above).
- **A Jira-only API token:** Atlassian's newer tokens can be limited to
  Jira. A 401 from `/wiki`, or a 403 on the first call there (the
  probe), while Jira works shows "Confluence isn't available with this
  sign-in" on the Confluence side. It is not treated as a sign-out, and
  the mentions poller stops *(builder's call)*. A 403 on a later call is
  only logged, or said where it came up (a page's tab, the search). A
  404 on the probe (a site without Confluence) shows "Confluence isn't
  available with this sign-in" too, and a 401 that can't be refreshed
  (an API token, an env file) is the same, never a Jira sign-out
  *(rulings during the build)*.

## Settings

| Setting | Default | Purpose |
|---|---|---|
| `jira.confluence.enabled` | true | Show the Jira \| Confluence switch and poll mentions |

The space, side and recent spaces are remembered in jay's state, like
the Jira project.

## Diagrams

Opening a Confluence link from a Claude reply:

```
 Sean         perch page        perch host         jay host                 Confluence           agent files
  |-- click link ->|                 |                  |                          |                     |
  |                |   [ctrl/cmd-click: open browser; stop]                         |                     |
  |                |-- openPage(url) |                  |                          |                     |
  |                |---------------->|  [not on jay.linkRules' site, or jay missing: open browser; stop] |
  |                |                 |-- jay.openPage ->|                          |                     |
  |                |                 |                  | [signed out / Confluence off / not a page: return false]
  |                |                 |<-- false --------|  → perch opens browser   |                     |
  |                |                 |                  | [short link: decode tiny id; fails → false]    |
  |                |                 |                  | [page already open: focus its tab; return true]|
  |                |                 |                  |-- GET page (ADF), path, children ------------>|  |
  |                |                 |                  |-- GET footer + inline comments -------------->|  |
  |                |                 |                  |<-- page v12, comments -----|                     |
  |                |                 |                  | [403/404: error tab + Open in Confluence; no file; return true]
  |<-- tab "Confluence" (page) --------------------------|                          |                     |
  |                |                 |<-- true ---------|                          |                     |
  |                |                 |                  |-- write <space>-<id>.confluence (temp + rename) ->|
  |                |                 |                  |   [tab in front, window focused: copy to current.confluence]
  |                |                 |-- jay.activePageFile ->|  (perch IDE context) |                     |
  |                |                 |<-- path ---------|                          |                     |
```

Saving an edit when someone saved first:

```
 Sean        page tab            jay host                      Confluence
  |-- Save ----->|                     |                             |
  |              |-- save(ADF, base v12) ->|                         |
  |              |                     | [a write to this page pending: refuse]
  |              |                     |-- PUT page {version: 13} ->|
  |              |                     |   [200]                     |
  |              |<-- saved; base v13 -|                             |
  |              |                     |   [409: version 13 exists]  |
  |              |<-- "Changed in Confluence since you opened it"; draft kept; Reload
  |-- Reload --->|                     |-- GET page (latest) ------->|
  |              |<-- "Confluence now has:" beside the draft; base = latest
  |              |                     |   [400: Confluence rejected the body]
  |              |<-- failed, with Confluence's message; draft kept |
  |              |                     |   [401: refresh token once; never resent: failed + Retry]
  |              |                     |   [429/5xx: failed + Retry after Retry-After; never automatic]
  |              |                     |   [timeout]                 |
  |              |                     |-- GET page version 13 ----->|
  |              |                     |   [v13 exists with our body: saved] [else: failed + Retry, no resend]
  |              |                     |   [OAuth read-only sign-in: never sent; edit disabled up front]
```

Comments follow 410's comment rules: one write at a time, and a
timeout is checked by looking for Sean's own text among the newest
comments (or the edited comment's version), never by resending. A new
one that Sean sends again is looked for first (2026-12-24).

## How it is built (builder's calls, to settle at plan time)

As built, in `src/`: `confluence.js` (the api), `pageLinks.js` (link
parsing and short links), `pageWrites.js` (page and comment writes),
`pageMirror.js` (the page file for the agent), `pageTree.js` (tree and
My pages loader), `mentions.js` (the mentions poller), `page.js` (the
page tab host) and `confluenceSide.js` (the sidebar's Confluence side);
in `media/`: `page.js` and `page.css`. The perch side is perch 0.7.35
(branch `confluence-links`). Setting: `jira.confluence.enabled`.
Commands: `jay.openPage`, `jay.siteUrl`, `jay.activePageFile`, and
`jay.linkRules` since 2026-12-17.

- **API:** Confluence Cloud REST v2, on every sign-in (Sean's ruling on
  scopes, above).
  - Spaces: `/wiki/api/v2/spaces`.
  - Pages: `/pages/{id}?body-format=atlas_doc_format`.
  - Tree: `/pages/{id}/direct-children`, which includes folders.
  - Space root: `/spaces/{id}/pages?depth=root`.
  - Comments: `/pages/{id}/footer-comments` and `/inline-comments`.
  - Update: `PUT /pages/{id}` with `version.number`.
  - A page's files, since 2026-12-29: `/pages/{id}/attachments`.
  - v1 is used for CQL search: `/wiki/rest/api/search?cql=…`, and since
    2026-12-29 for a file's bytes:
    `/wiki/rest/api/content/{page}/child/attachment/{file}/download`.
  - Check each of these against the current docs at plan time.
- **Reuse from 410:**
  - the http client, auth, poller, mirror, events/seen, writes
    (pending guard, timeout read-back);
  - the ADF tools, the ProseMirror schema, the sidebar page with its
    combobox, and the ticket tab's editor code.

  The Confluence pieces are new modules beside them: a Confluence api,
  a page-tree loader, a page tab, and a mentions poller.
- **perch:** a `jay.openPage` route for Confluence URLs on the jay
  site, and a `jay.page` entry for IDE context, both in perch 0.7.x.
- **Tests:** made-up data only, as in 410.

## Decisions made while planning (builder's calls)

These were checked live against Sean's site on 2026-11-20, with reads
only. They are recorded here because the plan is deleted at merge.

- **Bodies:** v2 returns a page's ADF as a JSON string, in
  `body.atlas_doc_format.value`. It has no display names, so names come
  from `POST /wiki/api/v2/users-bulk` and are cached per sign-in.
- **Short links:** `/wiki/x/<tiny>` is the page id as little-endian
  bytes in URL-safe base64 (`-` for `/`, `_` for `+`). Decoding was
  checked on a real page.
- **Mentions:** CQL `mention = currentUser()` returns both pages and
  comments. A comment's page is `content.container.id`, and who last
  changed it is `content.version.by`.
- **Legacy and live pages:** on new-editor pages, the `editor` property
  is absent. jay treats a page as legacy only when that property is
  `v1`, and as live when `subtype` is `live`. Confirm this on a known
  legacy page during the build.
- **Access by sign-in:**
  - an API token or env file: full;
  - a token file: from its `scope` field: `write:page:confluence` gives
    full, `read:page:confluence` gives read, and anything else gives
    none.
- **Refusals:** a second 401 on `/wiki`, after one refresh, or a 403 on
  the first spaces call, means "Confluence isn't available with this
  sign-in". It never signs Jira out.
- **Pollers:**
  - the page in front: every 30 s;
  - Mentions: every 5 min, 50 hits;
  - My pages: every 15 min, and only while the section is open, 25 at a
    time.
- **The tree cache:** `~/.cache/agentic-works/copies/jira/cache/confluence-<spaceId>.json`, owned
  by the account that wrote it.
- **State kept between reloads:** `jay.side`, `jay.space`,
  `jay.recentSpaces` and `jay.confluence.open` (`{ mine: false, tree:
  true }`) in global state.
- **@mentions** in page comments use Jira's user search; the accounts
  are the same.
- **Jira tickets:**
  - page titles come from the remote link's title, else from one
    `titles()` call per ticket (not up to 10 page reads);
  - blog posts and other non-page links aren't listed;
  - a failure to read them never fails the ticket.
- **perch:** it falls back to the browser only for `https:` links on
  the jay site.

## Rulings during the build

Questions that came up while building, and how they were settled:

- **No "Confluence: N mentions" line on the Jira side.** The Activity
  Bar badge already counts Confluence mentions.
- **Tree and My pages tooltips show path and space only.** The listing
  has no author or date, and a request per row is too dear. Mention rows
  do show who mentioned Sean and when.
- **Links in Sean's own messages in perch:** perch showed them as plain
  text, so perch 0.7.35 covered Claude's replies only. Sean confirmed the
  design's line, and perch 0.7.36 links them too.
- **The space's home page is "Overview"** (0.2.1). When the home page is
  on the tree's top level, it shows first as "Overview" and its children
  are the top level, as in Confluence's own sidebar; other top-level pages
  follow them. The tree no longer shows the space name twice.
- **Twisties line up** (0.2.5). The twisty is a fixed box (12px, and 8px
  since 2026-11-25) holding one `›`, rotated 90 degrees by a class when
  open; a leaf gets the same empty box, so chevrons form one column per
  depth. The mentions badge clears at 0 by setting
  `{ value: 0, tooltip: '' }`: VS Code ignores an undefined badge on
  webview views, so the last count used to stay on the icon.
- **Leaves show no twisty** (0.2.4). Confluence's children listing
  doesn't say whether each child has children, so after the tree or a
  branch loads, jay asks for one child of each unloaded page or folder
  (five at a time); one with none becomes a leaf. A failed check leaves
  the twisty.
- **A page tab says "Loading…" until its content arrives** (0.2.3), in the
  banner that the waiting and load-error messages also use.
- **Loading shows on the section header** (0.2.2): while the space's tree
  or My pages loads, its header shows "Loading…", even when cached rows
  are already on screen or the section is collapsed. A page's own branch
  already showed "Loading…" under it.
- **The Confluence side hid Jira's controls only in tests** (fixed in
  0.2.1): `.controls { display: flex }` overrode the browser's `[hidden]`
  rule, so the key search, project and period boxes showed on the
  Confluence side. `sidebar.css` now starts with `[hidden] { display:
  none !important; }`, as `ticket.css` does.
- **Pages whose status isn't `current` are read-only**, with "Edit in
  Confluence" and no comment box. A save sends `current` and could
  un-archive the page. A missing status counts as current.
- **A probe 404 shows "Confluence isn't available with this
  sign-in".** A site without Confluence is not an error to retry.
- **Ticket page titles come from remote links, else one `titles()`
  call.** Up to 10 page reads delayed the ticket render.
- **Folder names in a page's path show as "…".** `titles()` reads pages
  only, and a folder isn't a page.
- **`commentId` comes only from `?focusedCommentId`.** Confluence's
  comment permalinks carry both it and a `#comment-<id>` fragment; a
  fragment alone is not trusted.
- **Opening a page, or bringing its tab to the front, marks its
  mentions seen.** A page Sean is looking at has no unseen mentions
  left.
- **A 401 that can't be refreshed never signs Jira out.** With an API
  token or env file, Confluence shows "not available" instead.

## Shipping

- The work was on branch `confluence` in github.com/seanahn/jay. It went
  into jay's main as 0.2.0 on 2026-11-20, and with jay into Agentic
  Works 0.1.0 ([note 101](101-agentic-works.md)).
- The plan `docs/superpowers/plans/2026-11-20-jay-confluence.md` was
  last present at a3db14cc62f51198d3b0588e93f6cc66f65c3237.
- The version was 0.2.0.

To check live before publishing:

- the legacy-page signal (editor property `v1`) on a real old-editor
  page;
- the URL form for whiteboards and databases in the tree.

Back to the [README](../../parts/jira/README.md#confluence).
