# 411 — A link to Jira opens in the Jira part, wherever it's clicked

*(Sean, 2026-12-17, of a link in a Teams chat: "atm, when i click a jira link on teams chat, it opens up in an external
brower, it should show up in the jira tab instead, right?"; asked whether in the Teams tab only or every place such a
link can be clicked, "every place"; to the description played back, "looks good"; to this note and its calls, "looks
good".)*
Designed on the branch `links-to-jira`, from main at `cb8c14a7`, and approved the same day; what it left to the builder
is settled in [Settled for the build](#settled). Built on links-to-jira the same day: the code and its tests from
`a5b41d95` to `3e531e75`, the notes and READMEs in `d4e4bd8f`, and the final review's fixes from `103a83c6` to
`0f706d69`. What the build decided is marked *(ruling in the build)*, and [Readers and notes, changed with
it](#readers-and-notes-changed-with-it) links to what each part's README and notes now say of its tab.

**Built.** The plan was `docs/superpowers/plans/2026-12-17-links-to-jira.md`; the plan's last commit: `3e531e75`
(`git show 3e531e75:docs/superpowers/plans/2026-12-17-links-to-jira.md`). There is no PR: works5's branch was merged
locally into main in `94d6b754` and included in 1.1.46, and its example ticket key and page id, taken from a real chat,
were swapped for made-up ones in `d76b78ec`. A mutation check at the merge found 25 of its rules untested (the rules
file written into the ticket, page, chat and email tabs; the ticket and page tabs given the rules; keys linked in
comments, in a page's body and in what Jira or Confluence now has beside a kept draft; a page's cards as links, an http
card as a chip; Email asking at its start, Email and Agents every 5 minutes, and Repos telling no tab an answer that
comes after its stop; and in the rules file, the exact browse and portal addresses, a project key's first letter, an
http Safe Links wrapper, a key in a button, a key's click and a click already prevented); their tests were added on main
the same day.

## Why

Agentic Works shows other people's words in five parts: Claude's and Codex's answers, Teams chats, emails, Jira tickets
and Confluence pages, pull requests and commits. Links to Jira tickets and Confluence pages are common in all of them,
and most open in the browser. Only the Claude and Codex tabs open a Confluence page, or a ticket key written as plain
text, in the Jira part (the Agents part's note 211, "Ticket keys open through jay" and "Confluence links open through
jay"), and even there a link to a ticket goes to the browser. In the Jira part's own tabs, Jira's smart links show as
`[inlineCard]`, with nothing to click. In the browser the ticket is away from the chat that named it. In the Jira part
it is beside it, an agent can read it as "this ticket", and Ask is one click away.

## Goals, non-goals, anti-goals

Goals:

- One rule in every tab that shows someone's words: a plain click on a link to a ticket or a Confluence page of the
  Jira part's site opens it in the Jira part, as a click on it in the Jira part's side bar would.
- A ticket key written as plain text there, for a project the Jira part knows, is a link too.
- In the Jira part's ticket and page tabs, Jira's smart links (cards) are links.
- Everything else as today: other links, a Ctrl/Cmd-click, and every link while the Jira part is signed out or off.

Non-goals:

- The side bars' lists (chats, mail, tickets, pull requests, sessions): a click on a row already opens it.
- Pages that show no one's words: Get started, Connections, Permissions, the gateway and Connect panels.
- Other Atlassian sites than the one the Jira part is signed in to; Jira's boards, filters, dashboards and searches.
- Scrolling to the comment a ticket's link names (`?focusedCommentId=…`).

Anti-goals:

- A link opening twice, in the Jira part and in the browser, as links did in the Claude and Teams tabs until 2026-12-05.
- An address that only looks like the site's (`https://example.atlassian.net.evil.example/…`) opening in the Jira part.
- A link that goes on to the browser losing the Safe Links check Outlook put on it.
- A word that isn't a ticket (`UTF-8`, `SHA-256`, `ISO-8601`) made a link.
- A link asking first where it didn't before: VS Code's `openExternal` asks first for a domain VS Code doesn't trust,
  and a link VS Code opens from a page doesn't, in a trusted workspace.

## Which links are Jira's

- **The site.** The Jira part says which site is its own: the origin of the site it is signed in to, such as
  `https://example.atlassian.net` (`https:` only, with no user name or password, as the shared file's `siteOrigin`
  makes it), or none while it is signed out or off. It says too whether it can show pages now: Confluence on, and
  available to its sign-in (a token file without Confluence's scopes can't, nor a sign-in whose check is still
  running). One new command answers both, with the projects it knows *(my call: one answer, so every host asks the same
  way; today's `jay.siteUrl` gives the sign-in's address as written, which can be more than an origin, and says nothing
  of pages; the command's name is the builder's)*. With no site nothing changes: every link is as today, and no key is
  linked.
- **A ticket** is an `https:` address whose origin is exactly the site's (parsed, not compared as a prefix), with no
  user name or password, and whose path is:
  - `/browse/<KEY>`, as Jira's "Copy link" gives it, and as Teams shows a pasted ticket;
  - or under `/jira/` and ending in `/<KEY>`: Jira's longer addresses, such as
    `/jira/software/c/projects/PLAT/issues/PLAT-123456` and a service desk queue's
    `/jira/servicedesk/projects/HELP/queues/custom/1/HELP-12`;
  - or `/servicedesk/customer/portal/<n>/<KEY>`, a service desk portal's address for the ticket *(my call)*;
  - or any other path with a `selectedIssue=<KEY>` query: a board or a list with the ticket open beside it *(my call:
    the ticket is what such a link is shared for)*.

  `<KEY>` is a project key and a number (`PLAT-123456`) as the Jira part's `KEY_RE` takes it, in either case; it is
  opened upper-cased. A query or anchor after a ticket's key is ignored. A link may name any project: the Jira part
  fetches the ticket, and says so if it can't.
- **A Confluence page** is an `https:` address whose origin is the site's and whose path starts with `/wiki/`, while
  the Jira part can show pages; otherwise it is left to VS Code, as today. The Jira part decides whether it shows it:
  `jay.openPage` answers false for an address that isn't one of a page's three shapes
  (`/wiki/spaces/<space>/pages/<id>`, `/wiki/pages/viewpage.action?pageId=<id>`, `/wiki/x/<tiny id>`: the Jira part's
  `parsePageUrl`), and the browser gets it then (the Jira part's note 420, "Links into jay"). The address goes to the
  Jira part whole, its query too, so a comment's `focusedCommentId` is still scrolled to.
- **Inside Safe Links.** Outlook's Safe Links writes each link in an email as an address of its own:
  `https://<region>.safelinks.protection.outlook.com/?url=<the address, encoded>&data=…`. Such an address is judged by
  the address inside it. A ticket or page of the site opens in the Jira part by the inner address, which goes no
  further than the site, through its API. Anything else keeps the wrapper, so Safe Links still checks it in the
  browser. Only `safelinks.protection.outlook.com` and its subdomains are unwrapped *(my call)*.
- **Everything else** is not Jira's, and is as today. That includes Confluence's share links (`/l/cp/<id>`, which the
  Share dialog's "Copy link" gives): their id is random, and finding the page means following Atlassian's redirect with
  a sign-in, which the Jira part can't do on every sign-in *(my call; the two links in the message that started this,
  `/browse/PLAT-123456` and `/wiki/spaces/<space>/pages/<id>`, are both taken)*.

## Ticket keys in text

A whole word `<PROJECT>-<digits>` whose project the Jira part knows (a list such as `["DEMO","PLAT"]`) is a link to that
ticket, as the Claude and Codex tabs make it today (`linkTicketKeys`, in `src/jiraLinks.js` now): not in code,
not in a link already, not in a button. A new list re-links what is shown; an empty one leaves the text as it was.
`UTF-8` and a key of a project the Jira part doesn't know stay text. A click opens the ticket through `jay.openTicket`;
a key has no address of its own, so when the Jira part can't open it nothing opens, as in the Claude tabs today.

## A click, and never twice

- **A plain click** is the main button with no Ctrl, Cmd, Shift or Alt, or Enter on a focused link. On a ticket or page
  of the site, it opens it in the Jira part. A Ctrl/Cmd-click, a Shift-click or an Alt-click on a link goes to the
  browser as today, and a middle click is left as it is. A key opens in the Jira part whatever keys are held, as in
  the Claude tabs today: it has no address of its own.
- **Checked again at the click.** A page judges a link by what it was last told, which may be minutes old. When a click
  comes, the host asks the Jira part for its site again and checks the address against it before opening. A link no
  longer of the site opens in the browser. `jay.openTicket` takes only a key, so without this, a link to the site the
  Jira part was signed in to before would open the same key on its new one. The Agents, Teams and Repos hosts take an
  `openTicket` or `openPage` message's `url` only when it is a string that starts with `https://`, in any case, and
  ignore the message otherwise, before checking it against the site: their pages send only `https:` links of the site,
  so a real click loses nothing, and a page's message can't open another scheme. Email's host keeps its own rule: it
  opens only `https:` addresses, as before *(ruling in the build)*.
- **When the Jira part can't.** If `jay.openTicket` or `jay.openPage` answers false or fails, the address as the message
  has it, its Safe Links wrapper and all, opens in the browser.
- **Never twice.** VS Code opens any link clicked in a page, from a listener on the page's window, whether or not the
  page prevents the default. A click the Jira part takes stops at the document, after the page's own handlers have had
  it, so VS Code never sees it: the way the Claude tabs stop a Confluence link since 2026-12-05 (the Agents part's note
  211). A tab whose page already hands every link to its host (Email) changes only in the host.
- **Asked the same way everywhere.** Each part's host asks the Jira part at its start, 2, 5, 15 and 45 seconds after
  it *(ruling in the build)*, every 5 minutes, and as one of its tabs comes into view; it tells its open tabs when the
  answer changes, and a tab when it is ready, as the Agents part does today. The parts start together, and the Jira
  part has a site only once it has signed in, and shows pages only once Confluence's check has passed: the first
  minute's asks see that without waiting 5 minutes. Without the Jira part the command isn't found, which is no site
  and no projects. The Jira part's own tabs get the answer each time they're drawn, and keep it until they're drawn
  again (see Known limits).

## Where it applies

| Tab (part) | A link today | A key in its text today | After |
|---|---|---|---|
| Claude and Codex tabs (Agents) | A page of the site opens in the Jira part, stopped at the document; everything else, tickets too, VS Code opens in the browser | A link, for a known project | Tickets too, in the same stop; the page sends the address with the key, for the browser when the Jira part can't |
| A Teams chat (Teams) | VS Code opens it in the browser | Text | The stop at the document; the host asks the Jira part |
| A meeting's invitation in the Calendar tab (Teams), since 2026-12-28 | Not shown | Not shown | As a chat's; the rules come with each invitation ([note 313](313-teams.calendar.md#a-meeting-without-a-chat-2026-12-28)) |
| An email (Email) | The page hands every link to the host, which opens it with `openExternal`, Safe Links and all | Text | The host picks the Jira part's links, inside Safe Links too; the page says whether the click was plain |
| A Jira ticket (Jira) | VS Code opens it in the browser; the "Confluence pages" list opens pages in the Jira part; a card is a chip, `[inlineCard]` | Text | A ticket's link, card or key opens it as a child row does; a page's, as the list does |
| A Confluence page (Jira) | A page it lists (`pageLinks`) opens in the Jira part; the rest VS Code opens in the browser; a card is a chip | Text | A ticket's link, card or key opens it with `jay.openTicket`; every page address of the site goes to the Jira part |
| A pull request or commit (Repos) | VS Code opens it in the browser; a commit's message has no links | Text | The stop at the document; the host asks the Jira part |

- **The Claude and Codex tabs.** The page's stop at the document, which takes a page of the site today, takes a ticket
  of the site too and sends `openTicket` with the key and the address. The host opens a ticket link of any project; a
  key from the text, as today, only of a project the Jira part knows. The host asks the new command in place of
  `jay.siteUrl` and `jay.projectKeys`.
- **Teams.** A message's links are Graph's HTML, kept only when `https:` (`sanitize`). Keys are linked in a message's
  body, not in a quote card, whose click already goes to the quoted message. An attachment's link is SharePoint's, not
  the site's, and keeps its notice.
- **Email.** Its links are already the host's: the page draws them with `href="#"` and sends `openLink` with the
  address. It now says whether the click was plain, and a Ctrl/Cmd-click goes to the browser as today. Keys are linked
  in the body, HTML or plain text, and a click sends `openTicket` with the key. A junk email's links and keys stay
  text, as its links are today.
- **The Jira part's ticket and page tabs.**
  - *Cards.* Jira writes most links in its own text as cards, its smart links (`inlineCard`, `blockCard`,
    `embedCard`), which these tabs draw as a chip naming the card's kind, with no address. In the reading view, a card
    with an `https:` address is drawn as a link to it: a ticket of the site by its key, anything else by its address.
    In an editor a card stays a chip, and saving keeps it a card *(my call: without it most of Jira's own links can't
    be clicked)*.
  - *The ticket tab* opens a ticket's link, card or key as its child rows do (its `open`), and a page's as its
    "Confluence pages" list does (its `openPage`).
  - *The page tab* opens a ticket's link, card or key with `jay.openTicket` (its `open`, which nothing sends today),
    and gives every page address of the site to its `openPage`, which opens it or hands it to the browser; today only
    the pages it lists are taken.
  - A link or key inside an editor still only places the cursor.
  - *Beside a kept draft.* The read-only "Jira now has:" and "Confluence now has:" panels, which show the server's copy
    of a description, a page's body or a comment when it changed under an edit, are reading views too: their keys are
    links, and their cards are drawn as links *(ruling in the build)*.
- **Repos.** A pull request's description and comments are GitHub's HTML, a link kept only when `https:`. GitHub may
  have linked a key already, by a repository's autolink, and such a link goes by the rules. Keys are linked in the
  title, the description, the comments and a commit's message. A commit's message is shown in a `<pre>`, which the key
  pass leaves alone elsewhere as code; here it is text *(my call)*.
- **Not changed:** the side bars, the Pull requests part's list (rows only), and the pages that show no one's words.

## One set of rules

The rules above (the site, the four shapes of a ticket, a page, Safe Links, a key in text) are one file, written to run
both in a part's host and in its pages, and copied into each part that needs them, as `sideBarTell.js` is, with a test
that each copy is the same as Agentic Works' own *(my call: the parts share no code any other way today; note 101,
"Links between parts, for now")*. The Agents part's `linkTicketKeys` moves into it.

## Flows

### Flow 1 — A ticket link in a Teams chat

```
 Sean         Teams tab (page)                Teams part (host)                 Jira part              browser
  |                   |                               |                             |                     |
  |                   |                               |-- site? projects? --------->|                     |
  |                   |<-- site, projects ------------|<-- origin, pages, [PLAT,...]|                     |
  |                   |                               |                             |                     |
  |-- clicks link --->|                               |                             |                     |
  |                   | [a ticket of the site, plain] |                             |                     |
  |                   |-- openTicket {key, url} ----->|                             |                     |
  |                   | (stopped at the document)     |-- site now? --------------->|                     |
  |                   |                               |<-- origin ------------------|                     |
  |                   |                               | [url of that site]          |                     |
  |                   |                               |-- jay.openTicket(key) ----->|                     |
  |                   |                               |<-- true --------------------| opens the ticket    |
  |                   |                               | [false, fails, another site]|                     |
  |                   |                               |-- openExternal(url), as written ----------------->|
  |                   |                               |                             |                     |
  |                   | [anything else, or Ctrl/Cmd]  |                             |                     |
  |                   |-- not stopped: VS Code opens it, as today --------------------------------------->|
```

1. The Teams part's host asks the Jira part at its start, 2, 5, 15 and 45 seconds after it, every 5 minutes, and as a
   chat tab comes into view. The Jira part answers with its site's origin, whether it can show pages now, and the
   projects it knows. The host tells its tabs when the answer changes, and a tab when it is ready.
2. Sean clicks a link to `https://<site>/browse/PLAT-123456` in a message.
3. It is a ticket of the site, and the click is plain: the page sends `openTicket` with the key and the address, and
   stops the click at the document, so VS Code doesn't open it too.
4. The host asks the Jira part for its site again, and the address is of it.
5. The host asks the Jira part to open the ticket, and it opens as a click in the Jira part's side bar would.
6. If the Jira part answers false or fails, or the address is no longer of its site, the host opens the address in the
   browser.
7. Any other link, a Ctrl/Cmd-click, or any link while the Jira part has no site, isn't stopped: VS Code opens it in
   the browser, as today.

The Claude and Codex tabs and the Repos part's pages go the same way, and so does a page link, with `openPage` and
`jay.openPage` while the Jira part can show pages. In the Jira part's own tabs the host is the Jira part, which opens
the ticket or page itself.

### Flow 2 — A page link in an email, inside Safe Links

```
 Sean         Email tab (page)                Email part (host)                 Jira part              browser
  |                   |                               |                             |                     |
  |                   |                               |-- site? projects? --------->|                     |
  |                   |<-- projects ------------------|<-- origin, pages, [PLAT,...]|                     |
  |                   |                               |                             |                     |
  |-- clicks link --->|                               |                             |                     |
  |                   |-- openLink {url, plain} ----->|                             |                     |
  |                   |                               |-- site now? --------------->|                     |
  |                   |                               |<-- origin, pages -----------|                     |
  |                   |                               | [Safe Links around a page]  |                     |
  |                   |                               |-- jay.openPage(inner url) ->|                     |
  |                   |                               |<-- true --------------------| opens the page      |
  |                   |                               | [false, or it fails]        |                     |
  |                   |                               |-- openExternal(url), Safe Links and all --------->|
  |                   |                               |                             |                     |
  |                   |                               | [anything else, Ctrl/Cmd]   |                     |
  |                   |                               |-- openExternal(url), as today ------------------->|
```

1. The Email part's host asks the Jira part, as in flow 1; the page gets only the projects, for the keys in its text.
2. Sean clicks a link. The page sends it to the host, as it sends every link today, now with whether the click was
   plain.
3. The host asks the Jira part for its site again. The address is Safe Links', and the address inside it is a page of
   the site, which the Jira part can show now.
4. The host asks the Jira part to open the inner address, and it opens in a page tab.
5. If the Jira part answers false or fails, the host opens the address as the email has it, Safe Links and all.
6. Anything else, or a Ctrl/Cmd-click, the host opens as today.

A ticket link in an email goes the same way, with `jay.openTicket`; a key in its text sends `openTicket` with the key
alone, and opens nothing when the Jira part can't.

## Readers and notes, changed with it

Each says what its tab does with a link, a key and, in the Jira part's tabs, a card, and points here:

- The Agents part's note 211, [IDE context](211-agents.architecture.md#ide-context): "Ticket
  keys open through jay" and "Confluence links open through jay" take ticket links and `jay.linkRules`, and its page
  protocol has `linkRules` in place of `ticketProjects` and `confluenceSite`.
- The Teams part's note 310, [A chat tab](310-teams.design.md#a-chat-tab); the Email part's
  note 320, [The thread tab](320-email.design.md#the-thread-tab); the Repos part's note 520,
  [The PR page](520-repo-tab.panel.md#pr); and the Jira part's notes 410,
  [The ticket tab](410-jira.design.md#the-ticket-tab), and 420,
  [Links into jay](420-confluence.design.md#links-into-jay), which names `jay.linkRules`.
- The parts' READMEs, where each says what its tab shows: the Agents part's [Tabs](../../parts/agents/README.md#tabs),
  on how answers are drawn; the list at the top of [Teams' README](../../parts/teams/README.md); Email's
  [What it does](../../parts/email/README.md#what-it-does), on a thread's tab; the Jira part's
  [Editing in the tab](../../parts/jira/README.md#editing-in-the-tab), on the ticket and page tabs, and its
  [The agent hook](../../parts/jira/README.md#the-agent-hook), which names `jay.linkRules` beside `jay.openTicket`; and
  Repos' [What you see](../../parts/repos/README.md#what-you-see), on a repo's PRs and commits.
- Note 101's list of changes and the README's list of notes, now [400](400-jira-and-confluence.md), have an entry.
- No agent instruction changes: a ticket opened this way is in front, as one opened from the side bar is, so "this
  ticket" names it.

## Known limits

- A ticket link to a comment opens the ticket at its top. A page link keeps its comment, as the Jira part does today.
- Confluence's share links (`/l/cp/<id>`) open in the browser.
- An older Agentic Works opens these links in the browser until it's updated: the tablet's `code serve-web` runs 1.1.41.
- When the Jira part answers false or fails for a link it was given, the host's `openExternal` asks first for a domain
  VS Code doesn't trust, where VS Code opening it didn't. A page link is given to it only while it can show pages, so
  this is a ticket it couldn't open, a page address it doesn't show (a blog post, a space's overview, a search), or a
  site changed between the page's look and the click.
- A key of a project the Jira part hasn't loaded, a key in a Teams quote card, and a key in a side bar's preview stay
  text.
- A site reached by another name than the one the Jira part signed in with (a custom domain in front of Atlassian)
  isn't recognized, and its links open in the browser.
- A Teams message written as plain text still shows its addresses as text; only its keys are linked.
- A Jira part's ticket or page tab judges its links by the answer it was drawn with, until it's drawn again (opened or
  reloaded, after a write, or when the 30-second look finds the ticket or page changed). Until then, a tab drawn before
  Confluence's check passed sends page links to the browser; keys of projects the Jira part learned later stay text;
  and after signing in to another site without signing out, a ticket link of the old site opens the same key on the
  new one.
- A ticket address of the older shape `/projects/<P>/issues/<KEY>`, outside `/jira/`, isn't one of the four shapes,
  and opens in the browser.

<a id="settled"></a>

## Settled for the build

Left to the builder, and settled while writing the build plan *(my calls, 2026-12-17)*, or in the build *(ruling in the
build)*:

- **The command** is `jay.linkRules`. It answers `{ site, pages, projects }`: `site` is the origin of the sign-in's
  address while the Jira part runs, else none; `pages` is whether it can show pages now (Confluence on, and its check
  of the sign-in done and passed); `projects` are the keys `jay.projectKeys` gives. The asker checks the answer: a site
  that isn't such an origin is none, `pages` counts only with a site, and only a project's key shape is kept.
- **The shared file** is `src/jiraLinks.js`, copied into the Agents, Teams, Email, Jira and Repos parts. A page gets it
  written in as source, in a script with the page's nonce, as the Agents part did with `linkTicketKeys`.
- **The Agents part's own rules are gone** *(ruling in the build)*: its `siteOrigin`, whose place the shared file's
  takes; its ticket-key constants (`TICKET_PROJECT`, `TICKET_KEY`, and `TICKET_PROJECTS_MS`, whose 5 minutes are the
  shared `ASK_EVERY_MS`); and its host's old methods that asked the Jira part for its projects and its site and opened
  a key or a page (`PerchView`'s `refreshTicketProjects`, `refreshConfluenceSite`, `openTicket` and `openPage`), whose
  place `refreshLinkRules` and the shared helpers take. Its `linkTicketKeys` has left `src/markdown.js` for the shared
  file, as [One set of rules](#one-set-of-rules) says.
- **How a host asks and opens:** with helpers in that file that take `vscode`, so every host does it the same way. A
  link is checked again and opened through the Jira part, whatever its project, with the browser after a false or a
  failure; a key opens only for a project the Jira part knows.
- **The browser gets the address as a string** *(ruling in the build)*: every host gives `openExternal` the address
  the page sent, not a `Uri`, whose query VS Code decodes and encodes again, so a Safe Links wrapper's inner `?` would
  come out `%253F` (note 320).
- **The page sends the link's resolved address** *(ruling in the build)*: `a.href`, as VS Code's own click handler
  takes it, so an `href` written with a space before it, or `https:` without its slashes, reaches the host as an
  `https://` address it accepts. An SVG link, whose `href` is no string, is left to VS Code.
- **A key** looks like the tab's other links, and its tooltip is `Open <KEY> in Jira` (it was `… in jay`).
- **A commit message's `<pre>`** is handed to the key pass itself, which skips a `<pre>` only inside what it is given.
- **An Email link whose page doesn't say the click was plain** goes to the browser, as today.
- **A junk email** is marked by `junk: true` in the message view the host sends, beside its display word,
  `mark: 'Junk'`, and the page links no key in it *(ruling in the build)*.
- **The Jira part's page tab no longer gets `pageLinks`** in its render, the list of the site's pages it showed: every
  page address of the site is taken by the shared click rule now, so the field went, with its test *(ruling in the
  build)*.
- **The tests:** the rules' own, in one test at the root that also checks every copy of the file is the same; each
  tab's page and host in its part's tests.
- **Repos' page test** runs the page on a fake DOM, which can't run the real rules, so a stub stands in for them: it
  records which elements get the key pass, with which projects, and captures what the click rule sends. The rules
  themselves are tested in jsdom, in the root test *(ruling in the build)*.
