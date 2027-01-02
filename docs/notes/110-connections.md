# 110 — When a connection is lost

A survey, 2026-11-29, of main at a7292cb. What has been fixed since is marked at its [gap](#gaps), and where a line
would mislead, as of 2026-12-22. For each service Agentic Works connects to: what happens today when the network goes
or a sign-in stops working, how to get it back by hand, and the gaps. Each part's own notes hold its design; this
note holds how the code behaves, so that a fix can start here.

Then, the same day, a design: [one page for every connection](#design), like Get started, that the views and the
Claude tabs link to when a connection has dropped. Sean agreed its ways in and its look from two mockups; the rest is
marked as my calls, for him to check; he answered the two questions the builder check raised.

**Stage 1 of the design is built** on works3, 2026-11-29 to 30, and released in 1.1.23: the page, its rows and
checks, each part's state and change signal, and the views' link ([Stages](#design-stages)). Its sections and calls
20 to 51 say what was built; stage 2, the Claude tabs, is as designed, and not built (2026-12-22). The gaps stay as
they are until their own fixes, but for gap 9, which the page closes, and the three the flows need (gap 31 is fixed;
gap 3 is fixed since, but for a tab following a VPN; gap 11 waits for stage 2). Gaps 1, 2, 4 and 5 are fixed since too,
by other work. There was no PR: works3 was merged into main on 2026-12-01 (de4b7b8f). How it reads for a user:
[README](../../README.md#first-start), "First start".

Since 2026-12-29 more GitHub accounts can be added on the page, and removed again: [GitHub accounts](#github-accounts).

| | |
| --- | --- |
| [Asked](#asked) | Sean's words, in order |
| [How it was surveyed](#method) | |
| [In short](#summary) | Every service in one table, and whether there is an easy way to reconnect |
| [Jira and Confluence](#jira) | |
| [Teams](#teams) | |
| [GitHub: Repos](#repos) | |
| [GitHub: Pull Requests](#pull-requests) | And signing in to GitHub |
| [Claude and Codex tabs](#agents) | And the usage meter, voice, the code index |
| [Get started and Connect Your Tools](#root) | And why there is no view of all services |
| [Gaps](#gaps) | Forty, by area, each fixed one marked |
| [Notes that disagree with the code](#notes) | |
| [A page for every connection](#design) | The design: what it is for, the ways in, the page, the parts, a Claude tab |
| [GitHub accounts](#github-accounts) | Another account, added from the page or from Repos; the one gh uses; Remove |
| [One Microsoft sign-in](#design-shared) | The Teams view and the Teams tool Claude calls, signed in once |
| [Stages](#design-stages) | The page and the parts first (built), then the tabs |
| [The flows](#design-flows) | Three diagrams |
| [The builder's calls](#design-calls) | Every decision that is not Sean's, for him to check; 20 to 51 are stage 1's |
| [Found on the way](#example-server) | The example company's server in `~/.claude.json` |

<a id="asked"></a>

## Asked

Sean, 2026-11-29: "now per service that needs connection, when a connection is lost, what's the behavior? do we have
an easy way to reconnect?" Answered in chat; then "create a new doc under docs/notes with all these details". Then, for
the design, in order:

1. "i don't think we can fix these today. but, we have documented all these, right? then, let's discuss on this. do
   we want to have a single centralized page like the walk through page? for reconnecting/troubleshooting?"
2. Asked about the last time a connection dropped: "the teams was disconnected. the teams explorer showed connect
   button"; then "i clicked the button and that made it work again. however, i'm wondering if we should have a link
   that brings the centralized page where you can re-connect to teams. anohter concern is when the user tries to use
   mcp server like "what's it about" with the central windows showing a chat. if the connection is gone like the
   access token expires, that should somehow trigger showing up the central page"
3. Shown a first mockup, the three ways in and a rough page, with the guesses marked: "looks good". Asked whether the
   page should open by itself or the tab offer it: "tab offer it with a link".
4. Asked what the page should tell you: "it will look similar to the [his company's] walk through page. later, we
   will have handling gcloud, az or aws connections as well". Offered a look at how that page is built: "yes, read
   notes/101 or 102".
5. Shown a second mockup, the page in Get started's look with the step names of the company file installed on his
   machine: "it looks good, update the doc with details".
6. After the builder check, asked who lists the cloud rows, and whether the company file should list the Teams tool
   Claude calls as a row: "#2, agentic works, #1, how are we logged in then?"
7. Told that the Teams view and that tool are two sign-ins with one app, which could be shared or be two rows: "one
   shared sign-in".

<a id="method"></a>

## How it was surveyed

Five readers went through the code, the tests and the notes at a7292cb, one area each: Jira and Confluence; Teams;
GitHub (Repos and Pull Requests); the Agents part; the root's Get started and Connect Your Tools. The file and line
references are theirs, at a7292cb. Some fifty of them were then checked by hand; the few that were wrong are
corrected here, and the rest held. Three claims were checked in full by hand: a Claude tab whose process has ended, a
failed Claude turn that says done, and a renewed gateway key ([gaps 1 to 3](#gaps-agents)). *Inferred* marks what was
read but not confirmed in the code or by a test.

Each section says which folder its paths start from. The root's own files are written "root `src/…`".

<a id="summary"></a>

## In short

| Service | The network goes | A sign-in expires or is revoked | Getting it back by hand |
| --- | --- | --- | --- |
| [Jira](#jira) | Tries again from 5 s, doubling to 5 min, under "Offline, retrying"; recovers by itself | Signs out: every Jira and Confluence poll stops, and the view asks for a sign-in. A token file that changes brings it back by itself | ⟳ **Jira: Refresh** signs in again with what is stored, nothing to type; **Sign In** asks for the email and token again |
| [Confluence](#confluence) | As Jira | Shares Jira's sign-in. "Isn't available with this sign-in" stays until a refresh | ⟳ Jira: Refresh (focusing the window doesn't check again) |
| [Teams](#teams) | As Jira, under "Offline, retrying"; recovers by itself | The lists become a "Sign in to Microsoft" button; it tries the stored sign-in every 5 s and comes back by itself once any window signs in | ⟳ **Teams: Refresh**, or **Sign In** |
| [Repos](#repos) | Nothing tries again: rows go stale, and the next read shows "Could not reach GitHub" | Reads the token once more (since 2026-12-29), then a "Signed out" row; for a gh account only the words "run gh auth login" | ⟳ **Refresh** only; a new gh login isn't noticed by itself, but for one made through Agentic Works (since 1.1.23) |
| [Pull Requests](#pull-requests) | As Jira, under "Offline, retrying"; recovers by itself | Reads gh's token once more, then "gh login expired"; a new gh login is picked up within a poll | ⟳ **Pull Requests: Refresh**, ignored during a backoff (up to 5 min) |
| [Claude tabs](#claude) | Claude Code retries silently (Working…); then the error comes as an answer marked done (failed, since 1.1.34); the session survives | Subscription: a note with Sign In, and the message back in the box. Gateway key: Get a Key or Leave the Gateway | Send again (Up-arrow recalls the message); there is no Retry button |
| [Codex tabs](#codex) | "Reconnecting… n/5", then failed; the thread is kept | A note with Log In or Device Code; messages wait until the login lands | Send again |
| [Claude's tools (MCP)](#tools) | Checked only when Connect Your Tools opens, or after a sign-in; since 1.1.23 on the Connections page too | The row turns red: "Not connected: …" | Connect on that page; Claude tabs already open probably keep the old connection *(inferred)* |
| [Usage meter](#meter) | Keeps the last reading, in italics | Reads `log in` (since 2026-12-28 also where there is a reading from before); its panel has the button | Recovers by itself |

**Is there an easy way to reconnect?** One service at a time. Each view's ⟳ is its retry; Jira's and Teams' also
sign in again with what is stored when an error has signed them out. Where a sign-in is needed, Jira and Teams put a
Sign In button in their views; Repos and Pull Requests only say to run `gh auth login`. Until 1.1.23 there was no one
place that shows every service's state or reconnects them all ([No view of all services](#no-overview)); now that is
the [Connections page](#design), which these views link to while their connection is lost. Get started's ticks don't
clear when a service drops ([Get started](#get-started)).

<a id="jira"></a>

## Jira and Confluence

Paths start at `parts/jira/`.

### Signing in

- Jira Cloud's REST API (v3) over `fetch`, each request with a 30 s timeout (src/http.js:39-52).
- Three ways to sign in (src/extension.js:199-204):
  - **API token:** Basic auth to the `jira.site` setting. The email and token are in VS Code's secret storage, under
    `jay.email` and `jay.apiToken` (extension.js:202, 386-387); the storage is Agentic Works' own (root
    `src/parts.js`:30-43).
  - **OAuth token file**, named by `jira.signIn.tokenFile` (read from user settings only, extension.js:84-88): Bearer
    auth to `api.atlassian.com/ex/jira/<cloud_id>`. jay never writes the file. It runs `jira.signIn.refreshCommand`
    when 240 s or less remain, or on a 401, under `~/.local/share/agentic-works/jira/refresh.lock` (and under
    `~/.jay/refresh.lock` too, while an older version's `~/.jay` is a folder), and kills it after 60 s (src/auth.js:7-8,
    98-135).
  - **jira-mcp env file:** Basic auth (auth.js:155-178).
- Confluence uses the same sign-in, at `<site>/wiki` or `api.atlassian.com/ex/confluence/<cloud_id>/wiki`
  (extension.js:289-290; auth.js:26, 117, 171).

### Polling

- Jira: three polls, the tree every 60 s, open tabs every 30 s and "mine" every 5 min, all 4× slower while the window
  is unfocused. Focusing the window runs them all at once (extension.js:620). *Since 1.1.41 Needs you has two more: one
  every 2 min, and a sweep every 15 min, which focusing doesn't run ([note 621](621-needs-you.jira.md)).*
- Confluence: a probe every 5 min until it answers; then the open page tab every 30 s, mentions every 5 min and My
  pages every 15 min (src/confluenceSide.js:17-20, 104-137).

### The network down

- A failed `fetch` becomes Offline; an abort (the 30 s timeout) becomes Timeout (http.js:51).
- On Offline, 429 or 503 the polls back off from 5 s, doubling to 5 min, and never give up (src/poller.js:20-34).
- The tree stays, and the view shows "Offline, retrying" until the poll that went offline succeeds (extension.js:28-29,
  525-535). Confluence's side shows its own "Offline, retrying" (confluenceSide.js:86-102). Test: test/host.test.js
  "the offline note stays until the poller that went offline succeeds".
- A Timeout gets no backoff and no note, only a line in the "jay" output channel (poller.js:32). Test:
  test/poller.test.js "other errors keep the normal interval".
- So waking from sleep, or a VPN coming back, recovers by itself with an API token *(inferred)*.

### A sign-in refused

- A read is tried once more after a 401 when the sign-in can refresh (http.js:62-71); an API token can't (auth.js:29).
- Any "sign-in needed" error, from a poll or a tab's load, signs jay out (extension.js:93, 309-317). Every Jira and
  Confluence poll stops until a sign-in comes back.
- The view hides the tree and says, by the kind of sign-in (extension.js:47-51; media/sidebar.js:71-77, 291-295):
  - "API token rejected: Jira: Sign In again", with the form;
  - "Sign in again with the tool that writes the token file", or "Update the Jira API token in <file>", with a Sign In
    button.
- What was read stays, in memory and in `~/.cache/agentic-works/copies/jira/cache`; only Sign Out clears it
  (extension.js:421-440).
- A token-file sign-in starts again by itself when the file changes, through a file watcher and a check every 30 s
  (extension.js:319-355).
- Tests in test/host.test.js: "SignInNeeded stops polling and a token file change resumes", "expired token file, no
  refresh command…", "API token rejected…", "a 401 from an env token file…".

### Other server errors

- 429 and 503 honour Retry-After, under "Jira is throttling, retrying" (poller.js:26-31), or "Confluence is
  throttling, retrying".
- Other 5xx, and 403, are only logged.

<a id="confluence"></a>

### Confluence refused

- A 401 the sign-in can't fix, or a 403 or 404 on the probe: "Confluence isn't available with this sign-in".
  Confluence's polls stop, and Jira's go on (confluenceSide.js:141-147; http.js:63). Test: test/host.test.js "Review
  Focus 4…".
- Only Jira: Refresh probes again; focusing the window doesn't (confluenceSide.js:373-380).
- A refresh command that fails during a Confluence call signs both out (confluenceSide.js:95).

### Ticket and page tabs, and writes

- A loaded tab keeps what it shows; its refresh hands Offline, 429 and 503 to the polls (src/ticket.js:325-331;
  src/page.js:287-293). A tab shows nothing when offline or signed out.
- A tab restored before the sign-in says "Waiting for sign-in…" and loads afterwards (ticket.js:60-68, 339). Test:
  test/host.test.js "a tab restored before sign-in says it is waiting…".
- A first load that fails shows the error, with a Reload button (media/ticket.js:489-491).
- **A write made while the connection is down is shown as failed: never queued, and never sent again by itself.**
  - Each write is sent once. After a timeout, jay reads the item back to see whether it landed.
  - The failure shows beside the control: "Offline — not sent", "Timed out; not confirmed", "Sign in again, then
    Retry", "Jira refused the sign-in (401); not saved". Retry sends exactly the same edit, and the draft is kept
    (http.js:77-82; src/writes.js:12-64; media/ticket.js:79-90; media/page.js:157-158).
  - Tests: test/writes.test.js "SignInNeeded is failed with Retry, never resent" and "pre-save read offline: failed,
    nothing sent"; test/ticketPage.test.js "failed result shows Retry; Retry resends the same draft".

### Mentions

- Jira's "mine" poll searches back to its last success, up to 7 days, so an outage loses nothing
  (extension.js:511-514). Test: test/host.test.js "the mine poll window covers the time since its last success".
- Confluence counts a mention as new when an id it hasn't seen appears among the newest 50 (src/mentions.js:17-31).
- Both stop when jay signs out for a sign-in error.

### The Atlassian view

- With the setting that opens tickets in the Atlassian extension's view: if its page never loads a ticket that jay
  can load, jay opens its own tab instead and offers "Restart extensions". **Jira: Use the Atlassian View Again**
  switches back (src/atlassian.js:98-124, 189).

### Reconnecting by hand

- **Jira: Refresh** (`jay.refresh`, the refresh icon in the view's title; package.json:46-49, 130-132):
  - signed in: runs every poll now, and probes Confluence again;
  - signed out by an error: signs in again from the stored settings and secrets, with nothing to type
    (extension.js:598-603).
- **Jira: Sign In** (`jay.signIn`, in the view's "…" menu and as its button):
  - token file: checks the sign-in again, running the refresh command; a failure shows as a notification
    (extension.js:366-370);
  - API token: the form, with the site filled in, but the email and token to type again (media/sidebar.js:76).
- `jay.signInWith` is the same form sign-in, for Get started, hidden from the palette (package.json:108).
- No path needs a window reload *(inferred)*.

<a id="teams"></a>

## Teams

Paths start at `parts/teams/`.

### Signing in, and keeping the sign-in

Microsoft's sign-in (`login.microsoftonline.com`), by `teams.signIn.method` (src/auth.js:99-107):

- **editor:** VS Code's own Microsoft account provider keeps and refreshes the tokens; chirp asks it silently
  (`getSession`) on every request (src/editorAuth.js:40-55).
- **deviceCode:** the tokens are in secret storage under `chirp.deviceCode.tokens`, refreshed by chirp and shared by
  every window (src/deviceCode.js:6, 35, 89-119).
- **tokenFile:** the file named by `teams.signIn.tokenFile`, refreshed in place and never deleted (src/tokenStore.js;
  src/auth.js:83). The root's Connect Your Tools row may write it (root `src/extension.js`:388-401).

### Microsoft Graph

- `https://graph.microsoft.com/v1.0` over `fetch`: a Bearer token on each request, and a 30 s timeout
  (src/graph.js:6, 13-30).
- Chats are polled every 30 s, channel mentions every 60 s, the list of teams every 30 min and open tabs every 5 s, all
  4× slower while the window is unfocused (src/extension.js:19, 28-29; src/conversation.js:10; src/poller.js:4).
  *Since 1.1.46 Today's calendar is read too, every 5 min ([note 313](313-teams.calendar.md)).*

### The network down

- Graph requests raise Offline (graph.js:23). The polls back off from 5 s, doubling to 5 min, and never stop
  (poller.js:5-6, 26-29).
- The Teams view's status line says "Offline, retrying" (extension.js:189). The lists, the `chirp.lists` cache, the
  `~/.cache/agentic-works/copies/teams` files and the tabs are kept, stale.
- The next good chat poll clears the note (extension.js:178); focusing the window starts every poll again at once
  (extension.js:414).
- A request that hangs (a half-open socket after sleep, or a VPN dropping) ends as GraphTimeout after 30 s, which goes
  only to the "chirp" output channel (extension.js:187-195).
- deviceCode and tokenFile keep their tokens and raise Offline the same way (deviceCode.js:94, 97; tokenStore.js:49,
  54). The editor method turns any failure of VS Code's provider into "sign-in needed" (editorAuth.js:43-44), so an
  outage once its token has expired probably looks like a refused sign-in, depending on VS Code's provider
  *(inferred)*.
- Tests: test/poller.test.js "offline backs off without the throttle note"; test/host.test.js "offline shows a note
  and keeps going".

### A sign-in refused

- A Graph 401 gets one token refresh and one retry (graph.js:30; test/graph.test.js "401 refreshes once and
  retries"). A 401 that survives it, or a 403 on chats, is only logged. A 403 on teams shows "Channels need
  permissions this login doesn't have." (extension.js:344).
- A refresh refused (the token expired or revoked, a password change, conditional access):
  - deviceCode deletes its tokens on any refusal that isn't a 5xx (deviceCode.js:96-100), *since 2026-12-23 only on an
    error code of Microsoft's own ([gap 23](#gaps-teams))*;
  - tokenFile: a 400 or 401 means sign-in needed, and the file is kept (tokenStore.js:53);
  - editor: no silent session means sign-in needed.
- Then the polls stop, and the lists give way to a "Sign in to Microsoft" button. The status says "Signed out: sign in
  again" or "Sign in with the tool that keeps <file>" (extension.js:211-221; media/sidebar.js:35-45).
- What was read is kept; it is cleared only when a different account signs in (extension.js:229-234).
- `chirp.signedIn` turns false (extension.js:214). Get started reads it to tick its step (root
  `src/getStarted.js`:198), but never unticks the step ([Get started](#get-started)).
- chirp tries the stored sign-in again every 5 s, and when the token file changes (extension.js:224-226). Once any
  window or tool signs in, Teams comes back with no click.
- Tests: test/deviceCode.test.js "invalid_grant on refresh signs out"; test/host.test.js "losing the login while
  signed in says so" and "sign-in comes back even if the token file does not change again".

### Other server errors

- 429 and 503 wait for Retry-After or the backoff, under "Teams is throttling, retrying" (poller.js:26-30;
  test/poller.test.js "429 waits retry-after then resets"). Other 5xx are only logged.

### A message sent while the connection is down

From src/sender.js:38-65:

- It shows as pending.
- 429 or 503: it waits for Retry-After (5 s if none) and sends again, once, by itself. Since 2026-12-23 not when that is
  over a minute: "Not sent: Microsoft is busy. Try again in 5 minutes.", with Retry; after a 503, "May not have gone
  out" in place of "Not sent". Since 2026-12-26 it looks for its own text after a 503 too, and sends again only when it
  isn't there ([note 310](310-teams.design.md#sending)).
- A timeout, a network error or another 5xx: it looks for its own text among the 50 latest messages (20 until
  2026-12-24), since 2026-12-26 once it has had 5 s to show. If it isn't there, it says "Not sent (no answer from
  Teams)", with Retry.
- Signed out: "Sign in needed", with Retry.
- Retry looks for the first attempt first, and posts nothing if it can't check.
- Nothing is queued or sent again by itself. The text lives only in the tab's page (media/conversation.js:153), so
  closing the tab or reloading the window loses it *(inferred)*.
- Tests: test/sender.test.js "a retry whose check fails does not post"; test/host.test.js "Retry after an unknown
  outcome does not post twice".

### Reconnecting by hand

- **Teams: Refresh** (`chirp.refresh`, the refresh icon in the view's title) runs the chat poll again, and since 1.1.46
  reads Today's calendar; signed out, it tries the stored sign-in now (extension.js:509-512; test/host.test.js "Refresh
  while signed out recovers").
- **Teams: Sign In** (`chirp.signIn`, in the view's "…" menu and as the sidebar's button): a full sign-in, by the same
  method. *Since 1.1.23 the button runs the tool's own sign-in when a company tool keeps the token file ([call
  28](#design-calls)).*
- **Teams: Cancel Sign-in** (`chirp.cancelSignIn`) ends a sign-in stuck waiting.
- **Agentic Works: Sign In to Teams** (`agenticWorks.teamsSignIn`, a walkthrough link only) and Get started's button
  run `chirp.signIn` in place; with a token file set, they use its Connect Your Tools row instead. `chirp.signInCode`
  only hands Get started the waiting code (root `src/extension.js`:598; root `src/getStarted.js`:508-527).
- **Teams: Sign Out** clears everything, and stops the retries until Sign In.
- None of these needs a window reload.

<a id="repos"></a>

## GitHub: Repos

Paths start at `parts/repos/`.

- GitHub's REST API over `fetch` (src/github.js:60-71), and `git clone` (src/checkout.js:54-79).
- Accounts: gh's own (`gh auth status`, `gh auth token --user`; src/accounts.js:33-63), and VS Code's GitHub accounts
  (accounts.js:64-68). Tokens are kept in memory only (accounts.js:24); nothing is in secret storage.
  - A repo that pushes as a VS Code account uses the credential helper `<globalStorage>/agentic-works-credential` (an
    older version's is `gannet-credential`), which asks the window's socket `<globalStorage>/sockets/token-<pid>.sock`
    (src/tokenServer.js:14-62).
  - A repo that pushes as a gh account runs `gh auth token` on every git call (checkout.js:31-34).

### The network down

- Nothing polls or tries again, and `fetch` has no timeout (github.js:65). *Since 2026-12-24 one question is asked again
  by itself: whether GitHub has newer commits for the copies the sidebar or a repo's tab shows, every 10 minutes, or a
  minute after GitHub couldn't be reached. A failure there is said nowhere, and changes no account's state (note
  [510](510-repos.design.md), "The arrow that pulls").*
- Rows already drawn stay as they are, with no sign of trouble.
- The next read fails as "Could not reach GitHub: …" (github.js:66-67): a warning row in place of the children
  (src/tree.js:79-81, 241).
- A redraw or ⟳ while offline shrinks each account to its own row and that error, hiding its organizations and All
  repos (tree.js:122-140). *Since 1.1.33 only ⟳ does, or an account nothing is kept of yet: any other drawing shows the
  owners as last read. A start reads GitHub again behind its drawing; if that fails they stay as they are, and the
  Connections page says so.*
- Opening a file gives `FileSystemError.Unavailable` (src/fsProvider.js:33).
- Failures aren't cached (tree.js:85, 219), and `repos-<login>.json` is written again only after a read that worked
  (tree.js:110-111).
- On a stalled network, "Loading repos…" (media/page.js:178) stays until gh and `fetch` give up *(inferred)*. *Since
  1.1.33 that is a first start only: a later one draws what was kept.*

### A token refused (401), or gh has none

- The account's row says "Signed out", and the token is forgotten (tree.js:234-237). *Since 2026-12-29 the token is read
  once more first, and GitHub asked again if there is another by then: gh's can
  [run out](510-repos.design.md#a-token-that-runs-out-2026-12-29).*
- A gh account's row says "run gh auth login", with nothing to click.
- A VS Code account's row runs `gannet.signIn` when clicked (tree.js:353-356).
- Tests: test/tree.test.js, "errors: Review Focus 4" and "a refused token is dropped"; test/accounts.test.js.

### Rate limits

- No points left, or a 429: "Rate limited — try again at HH:MM" (tree.js:240), but nothing tries again then.
- SSO gets an Authorize link (tree.js:239, 357).
- Secondary limits and 5xx show GitHub's message. Test: test/github.test.js "errors are told apart". *Since 2026-12-23 a
  secondary limit reads "Rate limited" too, with the time GitHub gives, if any.*

### git

- A clone that fails has its partial folder removed, and a notification says "Repos: could not check out X: <git's
  last line>" (checkout.js:99-105; src/extension.js:195).
- Its progress notification has Cancel; there is no retry.
- A clone cut off by an extension restart goes on at the next start (extension.js:376-385).
- Repos never runs fetch, pull or push itself. *Since 1.1.33 it runs `git fetch origin` when asked to: **Fetch, then
  search again**, in the list a checkout's branch opens. Since 2026-12-24 also on a click on the ↓ of a copy that is
  behind GitHub, which then moves its branch forward. Both are signed in as the account the repo is listed under, over
  HTTPS. A fetch that fails says why where it was clicked (note 510, as above). Since 2026-12-29 each of them, and a
  check out too, is given a token [read right before](510-repos.design.md#a-token-that-runs-out-2026-12-29).*

### Reconnecting by hand

- ⟳ **Refresh** (`gannet.refresh`) forgets every token and reads everything again (extension.js:256-260).
- **+** **Add GitHub Account** (`gannet.addAccount`) adds a VS Code account only. *Since 2026-12-29 it is **＋ Add
  Account…**, on the GITHUB line, and adds one to gh ([GitHub accounts](#github-accounts)).*
- A change in VS Code's accounts redraws the tree by itself (accounts.js:29-31; extension.js:370).
- No path needs a window reload.

<a id="pull-requests"></a>

## GitHub: Pull Requests

Paths start at `parts/pull-requests/`.

- GitHub's GraphQL API, with gh's tokens only, kept in memory (src/github.js:98-124; src/accounts.js:49-56). The
  poller never stops (src/poller.js:30-62). Neither Repos nor Pull Requests uses the status bar.
- **The network down** (a network error, or a 20 s timeout; github.js:250-254): it backs off from 5 s, doubling to
  5 min, with "Offline, retrying" at the top of the panel. Rows stay as last seen, and it recovers by itself. Tests:
  test/poller.test.js "offline backs off with its own note" and "success resets the backoff".
- **A token refused (401):** it reads the token from gh once more. If that fails too, the account's rows are cleared,
  with "<login>: gh login expired, run gh auth login" (src/sync.js:63-83; src/tracker.js:76-83). Accounts are listed
  again every round, so a new gh login is picked up within one poll. Tests: test/sync.test.js "401 then fresh token
  succeeds" and "401 twice drops account". *Since 2026-12-29 one gh no longer lists goes without that note.*
- **Rate limits:**
  - fewer than 200 points left, or a primary limit: it waits for the reset, under "GitHub rate limit, resuming at
    HH:MM";
  - a 429, or a secondary limit: Retry-After or the backoff, under "GitHub is throttling, retrying"
    (github.js:258-266; sync.js:177-185);
  - 5xx, 403 and partial answers get a note on that account; the rows are kept, and it tries again at the normal
    interval (sync.js:79).
- **No gh, or gh not signed in:** "Sign in with gh auth login", tried again every 30 s (sync.js:90).
- **A merge during an outage:** "Merge not confirmed: …", never tried again (src/merge.js:54-58).
- **A repo's tab** says "GitHub could not be reached (…)" with Try again, and reads again each minute while it is
  visible (src/repoView.js:45; parts/repos/src/repoPanel.js:401).
- **Reconnecting by hand:** ⟳ **Pull Requests: Refresh** (`kestrel.refresh`, src/extension.js:81). It is ignored
  while a backoff or a rate-limit wait is on (poller.js:68; test "kick is a no-op while a backoff…").

### Signing in to GitHub

- **Agentic Works: Sign In to GitHub** (`agenticWorks.githubSignIn`) runs `gh auth login --web`, then `gh auth
  setup-git`, with no terminal (root `src/githubSignIn.js`:14-15, 102-129). gh keeps the token.
- A failure shows gh's last line; without gh, it says how to install it (githubSignIn.js:111-124; root
  `test/githubSignIn.test.js`).
- Afterwards it refreshes Pull Requests (`kestrel.refresh`), but not Repos (root `src/extension.js`:432). *Since 1.1.23
  Repos too ([gap 31](#gaps-github)).*
- `gannet.signIn` ("Sign In", hidden from the palette) is VS Code's own account sign-in, `getSession` with
  `createIfNone` (parts/repos/src/accounts.js:77).
- *Since 2026-12-29 a sign-in leaves gh on the account it used, and more accounts are added on the Connections page
  ([GitHub accounts](#github-accounts)).*

<a id="agents"></a>

## Claude and Codex tabs

Paths start at `parts/agents/`. Four spots were brought up to date for profiles on 2026-12-04 ([note
230](230-profiles.how-a-tab-connects.md) of the agents part): Claude's and Codex's credentials, a sign-in
profile's login refused, and the usage meter. Their line numbers are that build's; the others are a7292cb's.

<a id="claude"></a>

### Claude

One Claude Code process per tab: started by the tab's first message, and kept until the tab closes or restarts it.

- **Credentials**, by the tab's profile:
  - a Claude sign-in: its folder's login, `.credentials.json` in `~/.claude` or in the profile's own folder, or the
    macOS Keychain entry "Claude Code-credentials" (for a folder of its own, with `-` and 8 hex digits after it)
    (src/meter.js:33-44, 265-283). Claude Code refreshes it; Agentic Works never does. A folder of its own is given
    to the process as `CLAUDE_CONFIG_DIR`; the variables that outrank a login are blanked, and
    `CLAUDE_SECURESTORAGE_CONFIG_DIR` is removed (src/profileLaunch.js:9-17, 33-38);
  - an Anthropic API key: the profile's key file (`~/.config/agentic-works/anthropic-key`, Connect Claude's, or one in
    the profile's own folder), put in the process's environment when it starts (src/profileLaunch.js:21-22, 49-50),
    *and since 2026-12-25 in its settings too, as a gateway's token is
    ([note 213](213-agents.quality-and-open-work.md), Backend-correct tabs, 9)*;
  - Bedrock: the AWS credential chain, with the AWS profile and region the profile holds, else Claude Code's own
    settings (src/profileLaunch.js:45-57);
  - a gateway: the token in the profile's gateway file (the company's, `~/.config/gateway-claude/env` by default, the
    setting `agents.claude.gatewayEnv`; or one in the profile's own folder), put in the process's environment when it
    starts. Requests go through a relay on the loopback (src/gateway.js:97-99; src/claudeAgent.js:94-101).
- **The network down mid-turn:**
  - Claude Code retries by itself. Its `api_retry` messages are ignored (claudeAgent.js:252-262; the SDK's
    `sdk.d.ts`:3718), so the tab only says Working….
  - A gateway that can't be reached becomes a 502 from the relay (src/relay.js:90; test/relay.test.js:78).
  - When the retries run out, the error's text arrives as an ordinary answer, and the line under it says done, not
    failed ([gap 2](#gaps)). *Since 1.1.34 it says failed.*
  - The process, the session and the transcript survive, and the next message carries on.
  - There is no Retry button, and the message isn't put back in the box; Up-arrow recalls it (src/webview.js:1231-1245).
    Stop (the send button, or **Agents: Stop Active Tab**, `perch.stop`) ends the retrying.
- **A sign-in profile's login refused** (`authentication_failed`):
  - a note, "<profile>'s login no longer works…", with **Sign In**; the message goes back in the box;
  - Sign In runs `claude auth login` in a terminal, in the profile's folder, and says when the login lands. The next
    message starts a fresh process, which resumes the session (claudeAgent.js:334-335; extension.js:1165-1180, 1558,
    2487-2504; src/meterHost.js:385-457). Test: test/host.test.js:2302-2328;
  - with no login at all, the first message is held, with the same button (extension.js:119-125, 1574-1578).
- **The gateway's key refused (401 or 403):** the relay sees it (relay.js:82-86) and the turn is stopped, which saves
  minutes of retries. A note offers **Get a Key** (it opens `perch.connectClaude`) and **Leave the Gateway**; the
  message goes back in the box, and the window checks the key again (extension.js:812-821). Test:
  test/host.test.js:1672-1703. *Since 1.1.51 Get a Key goes straight to the key (`getKeyFor`): the gateway's form, or
  **Change…** on a profile with a gateway file of its own. Since 2026-12-23 (works8, merged locally into main in
  `06c87483` and included in 1.1.55) the messages queued behind the turn go back in the box too, and the message sent
  again goes on the new key ([gap 3](#gaps-agents)).*
- **Bedrock refused:** only Claude Code's own words, with no button (extension.js:801). Its check before a turn looks
  only for `~/.aws` or `AWS_*` variables, not whether they still work (meter.js:366-370).
- **Rate limits:** a rate limit that isn't "allowed" becomes a note, "rate limit: …" (extension.js, from the agent's
  `limit` event). A tab that follows a group of profiles goes on with another account instead
  ([note 232](232-profiles.groups.md)). 5xx and overload are retried silently, as above.
- **Gateway checks:**
  - when a gateway tab's process starts, for the company's addresses only: the first address that answers
    `GET /v1/models` within 3 s, else the file's own address (claudeAgent.js:459-475; test/claudeAgent.test.js:139);
  - saving a key (the gateway form, Connect Claude): 10 s per address. One that can't be reached says "Can't reach the
    gateway: on the VPN?" and saves nothing (src/gatewayCheck.js:60-83; extension.js:1898-1909);
  - the window checks each key once. An address that can't be reached leaves the gateway "ready" (gateway.js:275-296;
    extension.js:1831-1851; test/host.test.js:1705-1753).

<a id="codex"></a>

### Codex

Each turn is a new `codex exec` process, through the Codex SDK (src/codexAgent.js:2; src/extension.js:1547-1548).

- **Credentials**, by the tab's profile: the ChatGPT login in `~/.codex/auth.json`; an OpenAI API key in the
  profile's key file, mode 600, given as `CODEX_API_KEY` (src/codexAgent.js:14-25); Bedrock through the AWS
  credential chain (src/codexBedrock.js). A key an earlier build kept in secret storage, under `perch.codex.apiKey`,
  is moved into `~/.config/agentic-works/openai-key` (src/meterHost.js:19, 239-263).
- **The network down:** codex reconnects five times by itself. Each "Reconnecting… n/5" shows as an error line, then
  a "failed: …" line (src/codexAgent.js:272-278, 296-299). The thread is kept, and the next message resumes it.
  Messages queued in the tab then run one by one, and fail while the network is still down (extension.js:775).
- **The ChatGPT login refused** (recognised by src/codexAuth.js:28):
  - a note with **Log In** (the browser sign-in: codex listens on port 1455, which VS Code forwards when the window is
    remote; src/codexAuth.js:45) and **Device Code**;
  - the turn's message, and any queued, go back in the box;
  - later messages wait until `auth.json` changes (`perch.codex.refusedLogin`, global state), and the notes are marked
    done when the login lands. No restart is needed (extension.js:1053-1061, 1105-1118, 1979-2055). Tests:
    test/codexAuth.test.js:45; test/host.test.js from line 3061;
  - the refused turn itself isn't stopped.
- **An API key or Bedrock refused:** error lines only. The Bedrock check before a turn looks only for credentials
  being there (extension.js:1046-1052).

<a id="meter"></a>

### The usage meter

- `api.anthropic.com/api/oauth/usage`, with Claude Code's sign-in token: a 10 s timeout, every 5 min
  (src/meter.js:290-306; src/meterHost.js:286). Each sign-in profile's folder is asked with its own login, while a tab
  is on it, each with its own backoff (meterHost.js:124-206). *Since 1.1.38 one window asks for all of them, and they
  share the reading and the wait ([note 230](230-profiles.how-a-tab-connects.md#one-reading-for-every-window)).*
  *Since 2026-12-24 (built on works9, merged locally into main in `ab62ebfd` and included in 1.1.57) a Sign In that
  lands in a profile's folder asks for its reading at once, whether or not a tab is on it. Before, with no tab on it,
  the profile's row on the Connections page stayed "Signed out" until Check all, or until the page was opened again
  more than five minutes after the last reading.* *Since 2026-12-28 one that lands in `~/.claude` does too, on macOS and
  while the window counts cost, where nothing else told of it.*
- The network down, or a 5xx: the last reading stays, in italics, with "could not reach api.anthropic.com". With
  nothing cached it tries again every 15 s (meter.js:228; meterHost.js:20, 332-336; test/host.test.js:694-701).
- A 401 or 403, or a token past its expiry: a **log in** button (meter.js:204, 293, 301). *Since 1.1.37 a token past its
  expiry that Claude Code can still renew shows the last reading instead, dimmed, or `—` where there never was one, with
  the reason in its hover.* *Since 2026-12-28 a login that is refused, past renewing or missing has the footer itself
  read `log in`, also where there is a reading from before, which it went on showing; the usage panel keeps that one.*
- A macOS Keychain that can't be read (locked, or `security` not answering in 2 s): the last reading stays, in italics,
  with "the login in the macOS Keychain could not be read"; where there never was one, `log in`. *Before 2026-12-28 it
  read as no login.*
- A 429: it waits 1 min, doubling up to 30, honouring Retry-After; Refresh is ignored meanwhile
  (meterHost.js:43-46, 314, 328-331; test/host.test.js:670-693).
- It reads again as soon as `~/.claude/.credentials.json` changes (meterHost.js:272-280). On macOS, where the login
  isn't in that file, and while the window counts cost, a sign-in made outside Agentic Works, in a terminal of yours, is
  seen at the next poll, within 5 minutes, or when **log in** is clicked.
- By hand: the meter's refresh or log in; **Agents: Refresh Claude Usage** (`perch.meter.refresh`); **Agents: Log in to
  Claude (subscription)** (`perch.meter.login`).
- Codex's usage, and cost mode, are file reads, with no network.

<a id="agents-other"></a>

### Voice, the code index and the rest

- **Voice:** no network once it is set up. Setting up downloads pip and the Whisper model; a failure shows an error
  notification, and **Agents: Set Up Voice Input** again is safe and picks up where it stopped
  (src/voiceHost.js:82-88; src/voice.js:97). A recording whose recorder stops answering is cancelled, with "the
  recording was lost: …" (voiceHost.js:143-146).
- **The code index:** a local search server, with no network while it runs. If installing it fails, a notification
  says so and keyword search goes on; **Agents: Install Codebase Search by Meaning** tries again
  (extension.js:1603-1616; test/codeIndex.test.js:128).
- **Prices:** LiteLLM's price table is fetched weekly; failures are silent, and the request has no timeout
  (src/prices.js:19, 86-103).
- **The gateway's model list:** fetched every 10 min, and tried again 1 min after a failure, silently
  (extension.js:1758-1772).
- `agenticWorks.connectClaudeNotNow` only ticks the walkthrough's step (root `src/extension.js`:590).

<a id="root"></a>

## Get started and Connect Your Tools

Paths start at the repo's root.

<a id="get-started"></a>

### Get started

- **Agentic Works: Get Started** (`agenticWorks.getStarted`, src/extension.js:578) opens the page at any time. It
  doesn't come back by itself after a reload (src/getStarted.js:2-3).
- Done steps stay in the list, ticked. Clicking a step's name opens it (src/getStartedPage.js:480-484), with all its
  controls: GitHub (getStartedPage.js:73-80), Teams (161-167), Jira's form or tools row (196-199), the tools rows
  (139-144). Doing a step again is a full sign-in; there is no retry or sign-out button. *Since 2026-12-24 each of the
  company's tools is a step of its own, holding its row (note [101](101-agentic-works.md), Each of the company's tools
  is a step of its own in Get started).*
- In the Command Palette: **Agentic Works: Sign In to GitHub**, **Agentic Works: Connect Your Tools** and **Agents:
  Connect Claude…**. **Agentic Works: Sign In to Teams** and **Agentic Works: Connect Jira** are walkthrough buttons
  only, hidden from the palette.
- **No step is unticked when a service drops.** `agenticWorks.getStarted.done` only grows (getStarted.js:208-216),
  though the parts clear their `…signedIn` keys on sign-out (note [101](101-agentic-works.md), lines 249-253).
  - The one exception is `perch.gatewayRefused`: it unticks Connect, and shows "<gateway> refused your saved
    key… Get a key to replace it." (getStarted.js:241-261; getStartedPage.js:379-381). The page then opens again at
    the next start (extension.js:482-489; when exactly is inferred). It unticked Talk too until 2026-12-12; Talk
    stayed ticked after that, being there to help people on board (note 101, *Talk stays done*); since 1.1.47
    (2026-12-18) there is no Talk step. *Since 2026-12-13 the page opens again only until the walkthrough has been
    finished once on the machine; after that a refused key shows here, on the gateway's row, and on Get started only
    when it is opened (note 101, Get started, finished once, finished for good).*
  - A gateway that can't be reached counts as ready (note 101, lines 1517-1518).
  - Tests in test/getStarted.test.js: "a step ticks from its part's context key, and stays ticked"; "a refused key:
    Connect and the tab record cleared…"; "a refused key before Talk was done…".
- **Freshness:** the page's state is read again only when a page is created: the tools are checked again, and gh's
  logins read again (getStarted.js:144-150). Bringing an open page to the front does neither (getStarted.js:129-132).
- **GitHub's step** (src/githubSignIn.js; gh keeps the token): a failure leaves its reason on the step, or in a
  notification (getStarted.js:499-503; extension.js:650-654). With a revoked token, or offline, gh should list no
  login (extension.js:545-552), so Sign In to GitHub shows again *(gh's wording inferred)*.
- **Teams' step:** if `chirp.signIn` ends without signing in, the step says "Teams isn't signed in. Try again…"
  (getStarted.js:68, 523-526; test "teamsSignIn that resolves without signing in…").

<a id="tools"></a>

### Connect Your Tools

- **What the rows are:** the company file's `mcpServers` (`~/.config/agentic-works/company.json`, read once, at
  activation; src/extension.js:658-661). A row whose check passes is written into `~/.claude.json`, under
  `mcpServers[id]` (src/claudeMcp.js:65-74), for Claude Code to use. Servers set up in `~/.claude.json` by other means
  aren't rows. *Since 1.1.44 a server the company file flags is written there behind Agentic Works' filter ([note
  722](722-secrets.mcp-answers.md)).*
- **When rows are checked:** only when the page is created, and after a sign-in; never at start, and never on a timer
  (src/tools.js:11; note 101, lines 627-628; test/tools.test.js "…no check at construction"; test/loader.test.js
  "…checks every row once…"). *Since 1.1.23 the Connections page checks them too ([call 26](#design-calls)).*
- **The network down and an expired credential look the same.** The row turns red, "Not connected: <reason>"
  (src/toolsRows.js:46, 99), the reason being one of:
  - "HTTP 401" (tools.js:428);
  - "fetch failed: getaddrinfo ENOTFOUND…" (tools.js:421-426; test "a fetch that fails gives its message");
  - "no answer in 30 s";
  - the status command's last line on stderr (tools.js:443-453);
  - the check tool's error, or "the server exited" (tools.js:431-441).

  `agenticWorks.toolsConnected` turns false (extension.js:275-277). The credential and the `~/.claude.json` entry are
  left as they are, and the next check that passes shows Connected again (claudeMcp.js:68).
- **How far along, and the next row** *(included in 1.1.52)*. Sean, 2026-12-21: "connect your
  tools, when i paste the token, it says connected but it's not moving on". The step is done only when every
  row is connected, and the next row was below the fold. Now, over the rows (more than one), "N of M connected"; a
  connected row folds to its name and "Connected", and a click on its name opens or folds it; and a row that turns
  connected scrolls the next row not connected into view (after it, else the first before it) and puts the focus on
  its first button. The first show moves nothing (src/toolsRows.js; test/toolsRows.test.js). My calls: the count
  is hidden with one row; a row opened by hand stays open until it stops being connected. *Since 2026-12-24 this is
  Connect Your Tools' and the Connections page's: on Get started each row is a step of its own, without a count or
  folding, and the next step comes into view in the same way.*
- **Reconnecting, by the row's kind.** Its buttons stay enabled, except while it is busy (toolsRows.js:101-102).
  A folded row shows none: a click on its name opens it.
  - **tokenPage** (an http server): the token is kept in `~/.config/agentic-works/tokens/<id>` (mode 0600) and copied
    into the server's header in `~/.claude.json` (claudeMcp.js:22-28). Open the page, paste, **Check and save**. A
    token that fails its check isn't saved, so the old one stays (tools.js:132-133).
  - **command:** Connect (or the row's `connect.button` label) runs the sign-in again in a terminal, in place of the
    last one (extension.js:347-374). It counts as done once its file is written again (tools.js:149-150). A sign-in
    that exits with an error says "…Press the button to try again." (tools.js:165). *Since 2026-12-28 one that shows a
    window (`connect.screen`) has no row, before it is signed in, in a window whose person is at another computer ([note
    314](314-teams.time-off.md#in-a-window-whose-person-is-at-another-computer)).*
  - **mcpTool:** Connect runs the server's own sign-in tool again: a code, Copy code and open, and a wait of up to
    15 min (tools.js:172-197).
  - **none:** Connect checks again.
- **Other errors:**
  - a download while gh is signed out says "Sign in to GitHub first.", with a Sign In to GitHub button; Connect has to
    be pressed again afterwards (tools.js:310);
  - a name already taken offers Replace (tools.js:385-388);
  - a `~/.claude.json` that can't be read: "Signed in, but Claude Code wasn't given this server…" (tools.js:381-383).
- **Inside a Claude tab, the root sees nothing.** A tab's Claude Code process lives as long as the tab
  (parts/agents/src/claudeAgent.js:113), and the Agents part only reads `mcpServerStatus` (claudeAgent.js:405-408).
  So a reconnected server, or a new token, probably reaches only tabs opened afterwards *(inferred)*, while Get
  started says that once a row's check passes, "every Claude tab" can use it (media/getstarted/tools.md:11-12), and
  Connect Your Tools that Claude Code has it "in Claude tabs" (src/toolsPage.js:30).

<a id="no-overview"></a>

### No view of all services

There was none when this was surveyed; since 1.1.23 the [Connections page](#design) is one. As it was then:

- no status bar item: `createStatusBarItem` appears only in parts/agents/test/stubs.js;
- no command that checks or reconnects everything;
- Get started's ticks record what happened, not what is so now;
- Connect Your Tools covers the company's rows only;
- the Agents part's explorer has an MCP tab that shows connected, failed or needs-auth from a live tab, with no
  actions (parts/agents/src/extension.js:3358-3364).

<a id="gaps"></a>

## Gaps

Each was checked again in the code on 2026-12-22 (1.1.54). A gap that is fixed, or has changed, says so; one that says
nothing is still as it was.

<a id="gaps-agents"></a>

### Claude and Codex tabs

Paths start at `parts/agents/`.

1. **A Claude tab whose process has ended stays at Working… for good.** *Checked by hand; no test covers it.*
   **Fixed in 1.1.32** (523767d5): the next message starts a new process, which resumes the session. As it was:
   - `ensureAgent` hands back the tab's agent whenever there is one (src/extension.js:925-926). The agent is cleared
     only when the tab restarts its process (a vendor or backend switch, a refused login, a changed gateway pin, a
     change to codebase search) or closes (`restart` and `dispose`, extension.js:1287-1304; restarted from lines 529,
     786, 1025, 1029, 1191, 1466 and 1563).
   - When the process ends on its own (a crash, a refusal at start), its loop says "session ended" or the error, and
     marks the agent not alive (src/claudeAgent.js:116-124). Nothing in extension.js reads that.
   - The next message is pushed into the input of a process that is gone, and the tab turns busy
     (claudeAgent.js:347-362). Stop calls the gone process, and nothing happens (claudeAgent.js:388).
   - Only closing the tab and opening it again (Agents: Sessions…), or reloading the window, recovers.
2. **A failed Claude turn says done.** *Checked by hand.* The result's `ok` is `subtype === 'success'`
   (claudeAgent.js:328), and the SDK sends subtype success, with `is_error` true, for a turn that ended on an API error
   (the SDK's `sdk.d.ts`:6096). The retries before it are silent too. A failed gateway turn also ticks
   `perch.gatewayAnswered` (extension.js:844). **Fixed in 1.1.34** (6eeafa1c): the line says failed, with the error,
   and nothing is ticked. The retries are still silent.
3. **A renewed gateway key doesn't reach a running tab.** *Checked by hand.* **Fixed in part in 1.1.34** (b55e91dc): a
   gateway profile the user added, changed with **Change…**, restarts its tabs, which go on with the new key from
   their next message (`tabsFollow`, src/profilePanel.js). **Fixed for every gateway since** (2026-12-23, built on
   works8, merged locally into main in `06c87483` and included in 1.1.55): a tab whose gateway file has a new key,
   address or model name restarts as its next message is sent, however the file was changed (`gatewayChanged`,
   src/extension.js; [note 101](101-agentic-works.md), *A new gateway key reaches the tabs already open*). Still so:
   the last line below, on a VPN. As it was, a key saved for the company's gateway, with Get a Key or Connect Claude,
   didn't reach the tabs already on it, nor did an address:
   - A gateway tab's key is put in its process's environment when the process starts (src/extension.js:960); the
     relay forwards the process's headers unchanged (src/relay.js:4-6).
   - Nothing restarts a gateway tab when the key changes. A changed gateway pin and the window's backend switch both
     leave gateway tabs alone (extension.js:1028, 1459-1466), and the refusal's note asks for the message to be sent
     again (extension.js:812-821), to the same process.
   - So the message is refused again until the tab's backend (its profile, since 1.1.34) is switched away and back,
     the tab is opened again, or the window is reloaded.
   - The company's address is chosen once per process too (src/claudeAgent.js:79), so a tab doesn't follow a VPN that
     comes or goes.
4. **A replaced Codex API key doesn't reach open tabs** that already use a key (extension.js:1447 skips tabs whose
   backend didn't change). **Fixed in 1.1.34** (cffb5f4e): each Codex turn runs with its profile's key as it is then.
   An Anthropic API key pasted in Connect Claude didn't reach Claude's open tabs either. It does since 2026-12-25
   ([note 213](213-agents.quality-and-open-work.md), *Backend-correct tabs*, 10).
5. **A refused API key gets the subscription's login note**, because only gateway and Bedrock tabs are left out
   (extension.js:801); its Log In opens the subscription's sign-in. This assumes Claude Code reports a bad key as
   `authentication_failed` *(inferred)*. **Fixed in 1.1.34** (d312fb33): only a tab on a sign-in profile gets that note.
6. **Claude Code's stderr is thrown away** (extension.js:901).
7. **The Claude login note keeps its buttons after the login lands**; only Codex's notes are marked done
   (extension.js:2046-2055).
8. **Bedrock is checked only for credentials being there**, for Claude and for Codex, not for whether they still work.

<a id="gaps-all"></a>

### Everything at once

9. **No one place shows or reconnects every service** ([No view of all services](#no-overview)). **Fixed in 1.1.23:**
   the [Connections page](#design).
10. **Get started's ticks never clear**, so a service that has dropped stays done and never brings the page back.
    Neither Get started nor Connect Your Tools checks again when an open page is brought to the front (root
    `src/getStarted.js`:129-132; root `src/extension.js`:288-291). So Get started's Connect Jira and Sign In to Teams,
    which go through a tools row when a token file is set, can find a stale "connected" row and do nothing (root
    `src/extension.js`:392-394). *That the ticks stay is meant since 1.1.42: a walkthrough finished once never opens
    by itself again, and a lost connection is the Connections page's to show (note 101, Get started, finished once,
    finished for good). The stale row is still so on Get started; the Connections page's Sign In runs all the same.*
11. **Connect Your Tools checks only when its page is created, or after a sign-in**, and a reconnected server
    probably reaches only the Claude tabs opened afterwards *(inferred)*. *Since 1.1.23 the Connections page checks its
    rows too; the tabs wait for stage 2 ([Stages](#design-stages)).*
12. **Connect Your Tools' sign-ins can hang:**
    - an mcpTool sign-in has no Cancel and can keep its row busy for up to about 17 min; closing the panel doesn't
      stop it (root `src/extension.js`:295-298);
    - a command sign-in has no timeout: one that fails in a terminal without shell integration waits until the
      terminal is closed (root `src/tools.js`:157-163).
13. **Connect Your Tools' smaller gaps:**
    - a tokenPage row has no button that checks the saved token again, though the host can (root
      `src/extension.js`:338; root `src/toolsRows.js`:57-72); since 1.1.23 the Connections page's **Check all** checks
      it with the other rows;
    - entries in `~/.claude.json` are never removed (since 1.1.38 one is: the company's skill catalog's, once it is
      turned off in the MCP list), and entries with no row are never checked;
    - a changed company file needs a window reload (root `src/extension.js`:263-266, 658-661).

<a id="gaps-jira"></a>

### Jira and Confluence

Paths start at `parts/jira/`.

14. **Waking with an expired token-file token before the network is back counts as a lost sign-in.** The refresh
    command fails, and everything stops until the token file changes or Sign In or Refresh is pressed. The command's
    error output is thrown away (src/auth.js:104-105).
15. **Timeouts and 5xx other than 503 are silent**: they are only logged, though the part's design
    (docs/notes/410-jira.design.md, lines 248-249) promises "Offline, retrying" for any failed refresh. *Still only
    logged; since 2026-12-22 that note says so ("Caching").*
16. A tab whose first load failed is never tried again by itself; it needs Reload (src/ticket.js:72; src/page.js:77).
17. **Signing out for a sign-in error tells no open tab.** The files an agent reads
    (`~/.cache/agentic-works/copies/jira/issues/*.jira`, `current.jira` and the page files) stay, with no time of
    reading, so an agent can read stale data (src/mirror.js:42-46). *Since 1.1.33 `current.jira` and
    `current.confluence` say when their item was brought to the front, not when it was read.*
18. "Confluence isn't available" stays until Refresh, even when it came from a passing 403 or 404 on the probe.
19. The sign-in message points to Sign In; Refresh, which signs in again with what is stored in one click, isn't
    offered there. *Since 1.1.23 the Connections page's Sign In refreshes first, where a company tool keeps the token
    file ([call 29](#design-calls)).*
20. A write that failed as offline isn't read back, so a Retry after a response that was lost could post a comment
    twice (src/writes.js:9, 57-61) *(inferred)*.

<a id="gaps-teams"></a>

### Teams

Paths start at `parts/teams/`.

21. **Silent failures:** GraphTimeout, 5xx other than 503, a 401 that survives its retry and a 403 on chats are only
    logged, with no backoff, and the lists go stale (src/extension.js:187-195). Nothing ever shows outside the Teams
    view: no notification and no status bar. *Teams' row on the Connections page (since 1.1.23) doesn't tell of them
    either.*
22. The editor method refreshes with the same silent `getSession` (src/editorAuth.js:55), so a token Graph keeps
    refusing loops silently. There is no `onDidChangeSessions` listener and no handling of claims challenges.
23. A device-code refresh answered with a 429, or any 4xx (from a proxy, say *(inferred)*), deletes the tokens
    (src/deviceCode.js:97-100). **Fixed on 2026-12-23:** only an error code of Microsoft's own does, and after a 429
    [the window waits](311-teams.sign-in.md#an-answer-that-isnt-about-the-sign-in-keeps-it-2026-12-23).
24. Token refreshes have no timeout (deviceCode.js:39; src/tokenStore.js:48). A stalled one holds up every poll
    through the shared request in flight *(inferred: up to fetch's own limit of about 300 s)*.
25. After a long outage the polls try only every 5 min, and Refresh runs only the chat poll again
    (extension.js:511), and since 1.1.46 Today's calendar's.
26. Tabs never show offline or signed out, and their message box stays enabled.
27. Loading older messages stops for good after one failure: the host never answers, and `loadingOlder` stays true
    (src/conversation.js:299-309; media/conversation.js:142-145, 171-173). Opening the tab again fixes it.
28. A send can stay pending with no Retry if the profile's fetch fails first (conversation.js:314;
    extension.js:140, 231). A narrow case.
29. A 403 on teams is never tried again. With a token file or a company app it survives a new sign-in
    (extension.js:243-244, 338), so it needs Sign Out then Sign In, or a reload.

<a id="gaps-github"></a>

### GitHub

30. **Repos never tries again.** Error rows stay until ⟳, and opening a row again doesn't ask again
    (parts/repos/media/page.js:214-219). *Since 1.1.33 an account's owners, at least, are drawn as last kept rather
    than as an error, and a start reads them again.*
31. **Repos doesn't notice a gh sign-in**, even one by the root's own command; ⟳ has to be pressed. **Fixed in
    1.1.23** (0082aede) for a sign-in made through Agentic Works, from anywhere: it refreshes Repos too. One made
    with `gh auth login` in a terminal still needs ⟳.
32. The gh "Signed out" row and Pull Requests' notes are plain text, with no way to sign in from them
    (parts/repos/src/tree.js:354; parts/pull-requests/media/panel.js:51). *Since 1.1.23 both views show **All
    connections…** then, and the page has each account's Sign In.*
33. gh 2.45 has the wording "Timeout trying to log in to %s account %s", which none of the three patterns that read
    gh's accounts matches (parts/repos/src/accounts.js:38; parts/pull-requests/src/accounts.js:8; root
    `src/extension.js`:549). The effect on a stalled network is inferred, and untested: the account vanishes from
    Repos with no row; Pull Requests either says "Sign in…" (healed within 30 s), or drops that account as expired
    and doesn't list it again until Refresh (parts/pull-requests/src/sync.js:94-99). **Fixed on 2026-12-29:** all three
    match it, and read past the color escapes `CLICOLOR_FORCE` puts round the name ([GitHub
    accounts](#github-accounts)).
34. `orgsOf` turns any error into an empty list of organizations for the session (parts/repos/src/tree.js:92-93).
    *Since 1.1.33 `fetchAccount` does, and keeps the empty list on disk too, over the one before, so the next start
    draws it.* **Fixed on 2026-12-23:** only GitHub's refusal, to a token without `read:org`, counts as none; after any
    other error [the ones known stand](510-repos.design.md#organizations-github-cant-be-asked-for-stay-2026-12-23).
35. A clone that fails on a revoked token Repos has cached doesn't forget the token (parts/repos/src/extension.js:194),
    so tries keep failing until ⟳. **Fixed on 2026-12-29:** a clone is given a token
    [read right before](510-repos.design.md#a-token-that-runs-out-2026-12-29). A stalled clone holds up the
    one-at-a-time queue until Cancel (parts/repos/src/checkout.js:110-116) *(inferred)*.
36. Pull Requests' backoff can reach 5 min, and Refresh can't shorten it.
37. The gh calls have no timeout (parts/repos/src/accounts.js:11-21; parts/pull-requests/src/accounts.js:25-33).
38. A VS Code account revoked on GitHub: `gannet.signIn` doesn't pass `forceNewSession`, so it likely gets the same
    token back *(inferred)*.
39. With no gh and no VS Code account, the Repos tree is blank, with no hint (parts/repos/media/page.js:211-212).
    *Since 1.1.23 the **All connections…** line stands there, and since 2026-12-29 **＋ Add Account…** on the line
    above.*

### Elsewhere

40. Silent: the price table (with no timeout either) and the gateway's model list
    ([Voice, the code index and the rest](#agents-other)).

<a id="notes"></a>

## Notes that disagree with the code

All corrected on 2026-12-22, but for 311's lines 40-41: there the note is right, and the code still fails silently.
What each said, with its line numbers from before:

- docs/notes/420-confluence.design.md, line 343: a page save is sent again once after a 401. The code never sends
  a write again.
- docs/notes/420-confluence.design.md, lines 282-284: a 401 or 403 from `/wiki` while Jira works shows "Confluence
  isn't available with this sign-in". The code does so for a 403 only on the probe
  (parts/jira/src/confluenceSide.js:106).
- docs/notes/410-jira.design.md, lines 248-249: a failed refresh leaves the cached tree with "Offline,
  retrying". Timeouts and most 5xx are only logged ([gap 15](#gaps-jira)).
- docs/notes/311-teams.sign-in.md:
  - lines 40-41 count a sign-in that fails silently as a failure of the design. A 401 that survives its retry is only
    logged ([gap 21](#gaps-teams));
  - line 225 leaves the editor method out of "network down";
  - line 226: device-code tokens are deleted only on `invalid_grant`. The code deletes them on any refusal that isn't
    a 5xx *(no longer: [gap 23](#gaps-teams))*.
- docs/notes/310-teams.design.md, lines 296-297 and 426, quote an older message for a token file.
- docs/notes/510-repos.design.md, "Errors", leaves out network failures.
- docs/notes/530-prs.design.md, lines 198-199: accounts are listed again after a round in which one
  was dropped. The code does that only after a token or 401 drop (parts/pull-requests/src/sync.js:63, against 94-99).
- The Agents part's notes name commands "Perch: …" where package.json has "Agents: …", and call the gateway file's
  setting `perch.claude.gatewayEnv`; it is `agents.claude.gatewayEnv`.
- docs/notes/212-agents.features.md, line 175: the meter's "5xx → Retry" is a quick retry only while nothing is
  cached.

<a id="design"></a>

## A page for every connection (design)

A design, 2026-11-29, from the conversation in [Asked](#asked). Sean agreed its ways in and its look from two
mockups, and answered the builder check's two questions; what he didn't say is marked *(my call)*, and gathered in
[The builder's calls](#design-calls). Paths start at the repo's root. Stage 1 is built, and its sections say what
was built; stage 2, the Claude tabs, says what is designed ([Stages](#design-stages)).

<a id="design-why"></a>

### What it is for

Before the page, a connection that dropped was found, and brought back, in its own view: the Teams view showed its
connect button, and that button brought Teams back *(Sean)*. Nothing showed every connection at once, Get started's
ticks say only what was once done, and a Claude tab doesn't know when what it was asked about needs a connection that
has gone ([In short](#summary); gaps 9 to 11). The page is one place, like Get started, where each connection says
how it is now and can be brought back, and where the views and the Claude tabs send you when one has dropped.

### Goals, and what it is not

- **Goals:**
  - one page with every connection as it is now, each with its own way back, in Get started's look;
  - a way to it from wherever a dropped connection shows: a view, a Claude tab, the Command Palette;
  - room for the kinds of connection to come: gcloud, az and aws.
- **Not:**
  - the fixes of the [gaps](#gaps), but for the two its own flow needs: a Claude tab picking up a connection that is
    back (gaps 3 and 11; [After a connection is back](#design-back)), and Repos noticing a sign-in made from the page
    (gap 31). The page shows what the parts report; where a part says nothing today (gaps 15 and 21), its row can't
    either until the part does ([What each part tells the page](#design-parts));
  - a replacement for a view's own button: the Teams view's connect button stays *(Sean)*;
  - a new Get started. Get started stays the first start's walkthrough, with its own ticks *(my call)*.
- **What would make it a failure:**
  - a page that opens by itself: a dropped connection offers the page and never takes the editor *(Sean: "tab offer
    it with a link")*;
  - a row that says connected when it isn't known: each row is checked when the page opens or comes to the front,
    and the page says when it last checked *(my call)*;
  - a secret on the page, or in the log: as Get started, a token, key or code goes to the part that needs it and
    never back (note [101](101-agentic-works.md), "Secrets across the bridge").

<a id="design-today"></a>

### What it stands on

- **Get started** (note 101, from "A Get started page of Agentic Works' own"): a webview editor tab, its host
  `src/getStarted.js` and its page `src/getStartedPage.js`. One column of steps that open in place with their
  controls, a details column beside them (`src/stepDetails.js`, `media/getstarted/*.md`), and the tools rows shared
  with Connect Your Tools (`src/toolsRows.js`). Its controls reach the parts through request commands
  (`perch.connectClaude.request`, `jay.signInWith`, `chirp.signIn` with `{ inPlace: true }`, `chirp.signInCode`).
  Stage 1 moved the sign-in controls out of it, so both pages share them: the page's half is `src/signInControls.js`
  (with the small DOM helpers and `JIRA_TOKEN_PAGE`), the host's half `src/signInActions.js`. What Get started shows
  and does is the same.
- **What the parts say today.** Get started learns that a part is signed in by watching the parts' `setContext`
  calls: `kestrel.signedIn`, `perch.gatewayReady`, `perch.claudeConnected`, `chirp.signedIn`, `jay.signedIn`. They
  say yes or no, and nothing else: no reason, no time, no "offline, retrying". Each part's own view knows more (this
  note's sections on each). Since stage 1 each part tells the page more, too ([What each part tells the
  page](#design-parts)).
- **Connect Your Tools** checks a company tool and says "Not connected: <reason>" (`src/tools.js`); servers Claude
  Code has from elsewhere aren't rows.
- **A sign-in kept by another tool.** When `teams.signIn.tokenFile` or `jira.signIn.tokenFile` names a file that a
  tool keeps, the part uses only that file (`createAuth`, parts/teams/src/auth.js), and its own Sign In only reads the
  file again (the views' buttons run the tool's sign-in: Teams' since stage 1, Jira's since 2026-12-27,
  [call 28](#design-calls)). Bringing it back is that tool's sign-in, which Get started runs when the company file lists
  the tool as a row whose `doneWhen` file is that file (note 101's table of steps; `toolSignIn`, `src/extension.js`).
- **What a Claude tab knows.** What is in front is named by the part that shows it: a Teams conversation
  (`chirp.activeConversationFile`), a Jira ticket (`jay.activeIssueFile`) or a Confluence page (`jay.activePageFile`)
  is a file the part keeps for agents (`WEBVIEW_FILES`, parts/agents/src/extension.js). Since then a commit's or a
  pull request's page (1.1.22) and an email thread (1.1.38) are too. Those files stay as they were when the part is
  signed out, with nothing in them to say so (parts/teams/src/mirror.js; gap 17). So in Sean's example, "what's
  it about" with a Teams chat in front is answered from that file, not through a tool: a lost Teams sign-in fails
  nothing, and the file is only out of date.
- **A tab's tool servers.** A tab can ask its process how each of its tool servers is: connected, failed, needs-auth,
  pending or disabled (`mcpStatus`, parts/agents/src/claudeAgent.js; the SDK's `McpServerStatus`). A server that runs on
  this machine and whose own token has expired probably still says connected, and only its tool's answer says it
  couldn't sign in *(inferred)*. The SDK can start one server again in a running process (`reconnectMcpServer`).
- **A tab's notes** can carry actions, shown as buttons, which run a host action or open a URL (the `note` event,
  parts/agents/src/webview.js).

<a id="design-ways"></a>

### The ways in

1. **From a view that has lost its connection.** Its own button stays, and beside it a link, **All connections…**,
   opens the page *(Sean: "a link that brings the centralized page where you can re-connect to teams")*. The same
   link is in every view that can lose its sign-in: Teams, Jira and Confluence, Repos, Pull Requests *(my guess,
   agreed)*. A part runs as an extension of its own too, so its link shows only while Agentic Works' command is there
   *(my call)*. The AI Sessions view has a **Connections** button (a plug, just before Settings) on its title bar, at
   all times while that command is there: `perch.connections`, hidden from the palette, opens the page at the row of
   the active tab's profile, or at none without one (`perch.connectionsPage` shows it). The plug in a tab's list of
   profiles does the same for its tab ([note 230](230-profiles.how-a-tab-connects.md)).
2. **From a Claude tab,** when what was asked needs a connection that has gone. The tab's note says what happened and
   links to the page; the page doesn't open by itself *(Sean)*. When it shows: [A Claude tab](#design-tab).
3. **Any time:** **Agentic Works: Connections** in the Command Palette *(my guess, agreed)*.

Each opens the one page (one at a time, like Get started), brought to the front if it is open, at the row it came for
*(my call)*.

<a id="design-page"></a>

### The page

```
 Connections for <title>    Checked 14:05  [Check all]  [Publish Company File…]
 ✗ Sign in to Teams   Signed out        as of 14:05       | Sign in to Teams
     Signed out: expired                                  | Now: Signed out, since 14:02
     [Sign In to Teams]                                   | Why: Signed out: expired
     the code · Copy code & open · Cancel                 | What it stopped: The Teams view's chats
 ✓ Sign in to GitHub  Signed in as lee  as of 14:05       |     and channels.
 [＋ Add a GitHub account…]                               |
 ✓ Connect <gateway>  Connected with <gateway>            | What Sign In does: Opens Microsoft's
 ✓ Connect Jira and Confluence  Signed in as              |     sign-in in your browser. The row
                                lee@acme.example on       |     ticks once Teams is back.
                                acme.atlassian.net
 ✗ Connect your tools  Signed out       as of 09:12
 ✓ Codex              Connected with ChatGPT
```

- **Its look** is Get started's *(Sean: "it will look similar to the [his company's] walk through page")*: an
  editor tab, one column of rows, the details column beside them. With a company file it takes the file's `title`
  and step names, as Get started does *(my call)*. Since 2026-12-03 both pages are smaller, since this one read
  large. The title is at 1.2em (was 1.4em) and each row's name is at the text's own size, bold (was 1.1em).
  Merged locally into main in b19938d and included in 1.1.34.
- **Its rows** are Get started's sign-in steps, with their names and their controls in place: Connect Claude (or the
  company's `steps.gateway`), Sign in to GitHub, Connect your tools (a row in it for each company tool), Sign in to
  Teams, Connect Jira and Confluence. Codex, which has no step, gets one *(my guess, agreed)*, named `Codex`, with
  Log In and Device Code. In Get started's order ([call 25](#design-calls); GitHub's row was first with a company
  file until 2026-12-19). A part that is off has no row, as on Get started. Get started's other steps (the company
  email, the skill pack, Search your code, Choose your parts; Talk to… until 1.1.47) aren't connections and have none
  *(my call)*. *Get started had the tools in one step too until 2026-12-24. Each is a step there now, and a tool whose
  sign-in Teams or Jira uses stands for that part's step. Here they stay one row, and Teams and Jira keep theirs: a
  tool and a part that share a sign-in can be in different states, and each says its own, so a row for each tool would
  show such a one twice (my call; Sean, asked whether this page should follow: "do as you suggest", which was to leave
  it).*
  - Since profiles ([note 230](230-profiles.how-a-tab-connects.md), *The Connections page*), Claude's place
    holds a row per profile, each with its way's buttons, and **＋ Add a profile…** after them. Codex's profiles are
    among them, so `Codex` has no row of its own. A Claude sign-in's buttons are **Sign In** and then **Change…**, for
    its name and icon; a profile the user added has **Rename** and **Remove** too.
  - Since 2026-12-19 the company's sign-in profile's row has **Sign In** alone: the profile is locked, as the
    gateway's is, and a Change… asked for it anyway does nothing, which the output says. Like the gateway's profile, it
    shows the company's mark (`icons.claude`, where the file has one) in a tab's footer and list; a tab on it shows no
    gateway budget, which shows on the gateway's profile only ([note 821](821-company.two-claude-profiles.md)).
  - Since 1.1.51 the company's file has a row of its own, the first, where its location is set ([note
    822](822-company.publishing-the-file.md)).
  - Email has no row, and its view no link: its sign-in is Teams', whose row stands for both ([note
    320](320-email.design.md)).
- **A part and the tool that keeps its sign-in** (Jira and a company `command` row, say) can disagree: the Jira part
  signed out while the row's check still passes. The row then shows the part's state, with the tool's under it, as a
  note. Its button is the part's own one-click way back first (Teams and Jira: Refresh, which signs in again with what
  is stored, once a Sign Out made in the view is cleared), then, 5 s after the press if the part is still signed out,
  the tool row's sign-in, run even when its check passes *(my call)*. The page shows that Sign In even when a tools
  row keeps the file; the tool's own Connect stays in the tools row ([call 29](#design-calls)). Get started's Connect
  Jira is unchanged.
- **The GitHub row** shows while Pull Requests or Repos is on. It covers gh's logins and the VS Code accounts Repos
  uses, each with its own Sign In; a sign-in from the page refreshes both Pull Requests and Repos *(my call)*. An
  account both parts report shows once ([call 38](#design-calls)). Since 2026-12-29 gh's own list says which accounts of
  gh's there are, and more can be added, made its default and removed: [GitHub accounts](#github-accounts).
- **Each row says how it is now** *(my guess, agreed)*, in one of: connected, with who (an account, a site); signed
  out; offline, retrying; refused (a key or a login); can't reach (the gateway: off the VPN, or answering only an
  error); not checked yet; checking; waiting for a sign-in. With the part's reason when it gives one *(the words: my
  call)*.
- **Open and closed:** a row that isn't connected is open, with its buttons and, while a sign-in waits, its code; a
  connected row is closed, with its tick *(my guess, agreed)*. Any row can be opened, and one opened or closed by hand
  stays so as the states change. A part that isn't running has no buttons.
- **Checks:** when the page opens and each time it comes to the front, it asks every part how its rows are *(my
  guess, agreed)*. A part answers from what it last heard from its service, and when, and asks the service again
  only when that is older than its own poll; so bringing the page forward never runs a refresh command, starts a tool
  server or rebuilds Repos' tree. **Check all** has every part ask its service now, each with a time limit (a part
  waits 8 s for its service, then answers with what it has; the page waits 10 s for each part), and checks the tools
  rows too. Each row says when its part last heard (`as of 09:12`), and the page when it last asked: `Checked 14:05`
  *(my call)*. The button reads `Checking all…` until every part has answered or run out of its time, and that can
  be up to about 12 s: a fresh ask queued behind a plain ask still out waits up to 2 s for it, then has its own 10 s
  ([calls 23 and 47](#design-calls)).
- **The details column,** for the row last opened: `Now` (the state, and since when), `Why` (the part's reason),
  `What it stopped` (the view; a Claude tab, when one needed it), only for a row neither connected nor not checked
  yet ([call 40](#design-calls)), and `What Sign In does` *(my guess, agreed: the troubleshooting half)*. A row opened
  from outside, a view's link, counts as opened ([call 36](#design-calls)).
- **The details in the open row, in a narrow window — Built** *(Sean, 2026-12-31: "yes to both", to my question whether
  to put them inside the open row on this page too, as in Get started; note 101, A step's details in the open step)*.
  - *What:* at 760 px and less, each open row has its own details, last in its box, and there is no column. Until now
    the column went under all the rows. Wider, it is beside them as it was, for the row last opened.
  - *Each open row its own (my call),* as in Get started. The rows not connected are all open here, so with several of
    them the page is longer by each one's details, where the column had one row's: 178 px for a profile signed out.
  - *Without the Why where the row says it (my call):* a row's reason stands in it already, a few lines up. The column
    keeps it.
    `Now` stays, also where no time is known and it says what the row's line says: each row's details begin alike.
  - *Opened from outside,* a row higher than the window comes in by its top, where its name and its buttons are: in a
    wide page too, where a low window can be less high than a row. It came in by whichever end was nearest.
  - *A screen reader* says a row's name as the keyboard comes into it, in a wide page too: each row is a group of that
    name. The column says what changes in it by itself; the rows' own don't, as several would speak at once *(my call)*.
  - *How:* as in Get started: the page has both and its CSS picks by the width, one rule for the two pages, in
    `src/signInControls.js`. So nothing moves as the width changes, and the keyboard stays where it is.
  - *Checked:* the page's own test, seen to fail first; and VS Code itself, the app 1.148.0 and 1.151.1 and a browser,
    the server beside it and 40 ms away: wide and half as wide, a row opened and closed, each row opened from outside
    with the page at its top and at its end, and the keyboard on a row's name from one width to the other and back.
  Built on connections-details, merged locally into main in `db39cab7` and included in 1.1.64.
- **A row a Claude tab needed** is picked out and open *(my guess, agreed)*.
- **Get started is left as it is:** its ticks, and when it opens *(my call)*.

<a id="github-accounts"></a>

### GitHub accounts

Another GitHub account, added after the walkthrough, and removed again. Built on works8, from local main at
`ee2dc4e3`; merged locally into main in `817b6a4e` and included in 1.1.63.

Sean, 2026-12-29: "atm, we set up github connection for coompany during walkthrough. however, we do not provide a way
to add personal github connections later, like what we do with LLM profiles." Shown a place for it on this page: "but
can we have a link from the repos sidebar, maybe on the GITHUB line". Then "yes" to all of it, but for what is marked
as my call:

```
 REPOS                        [⟳] [shield]       ✓ Sign in to GitHub   Signed in as lee-acme, lee
  …                                                  lee-acme · gh · Connected  default  [Sign In]
 GITHUB                    ＋ Add Account…            lee · gh · Connected  [Sign In] [Make Default] [Remove]
  ▾ (org) acme              via lee-acme         [＋ Add a GitHub account…]
  ▾ (person) lee                                 Added lee. gh and git keep using lee-acme.

                                                 and while a sign-in runs, in the button's place:

                                                 First sign in to github.com as the account to add.
                                                 WDJB-MJHT
                                                 Enter it at https://github.com/login/device
                                                 [Copy code & open] [Cancel]
```

- **One way to add** *(Sean)*. **＋ Add a GitHub account…** stands under GitHub's row, as **＋ Add a profile…** does
  under the profiles', in sight with the row closed too. **＋ Add Account…**, at the right end of the GITHUB line in
  the Repos sidebar, opens the page there with the code already showing; it took the place of the **+** at the top of
  that sidebar. So does **Add Another Account** in the notice of **Agentic Works: Sign In to GitHub** *(my call)*.
  Each signs the account in to gh, so Repos and the PRs tab both have it. The **+** had VS Code sign it in, and the
  PRs tab never saw it; accounts added so stay in Repos, each with its **Sign In**, until they are signed out in VS
  Code's Accounts menu.
- **gh's default stays** *(Sean: "yes", to "The company account stays the default")*. gh acts as one of its accounts:
  every `gh` command does that names none, and git does where gh is its helper. A sign-in makes the new account that
  one, and gh has no switch against it. So gh's accounts are read first; once GitHub has the code gh is asked, from its
  own file, which one it uses now, and set back with `gh auth switch`, all in about a tenth of a second. Every sign-in
  here does so: this page's, Get started's and the command's. So does one that is cancelled, or whose code runs out,
  just as gh gets the account: it has gone through, and a window that closes waits for it.
- **git is set up for gh's default alone.** The protocol a sign-in can set is one for all of a host's accounts, so
  another account's leaves it as it is. A repo checked out from Repos as lee pushes as lee ([note
  510](510-repos.design.md)), but a `gh` command there, a chat's too, runs as the default account.
- **When gh can't be set back** that is said, and what to press: "Added lee, but gh and git couldn't be set back to
  lee-acme: press Make Default beside lee-acme on the Connections page."
- **Get started's Add Another Account keeps the default too** *(my call)*. Before, gh went over to the account signed in
  last, without a word. Nothing on the step changes the default, so its words say where that is: "Added lee. gh and git
  keep using lee-acme. To have them use lee, press Make Default beside it on the Connections page." Somebody who had an
  account of their own in gh before the company's presses that once. With several accounts the step says which one is
  used: "Signed in as lee-acme, lee. gh and git use lee-acme."
- **The account is the browser's.** gh can't say which account GitHub is to sign in: it is the one the browser has on
  github.com, or the one picked there when it has several. So "First sign in to github.com as the account to add."
  stands over the code *(my call)*. When an account comes back that gh had, the page says "GitHub signed in lee-acme
  again, which is here already. Switch accounts on github.com first, then try again."; after an account's own **Sign
  In**, "GitHub signed in lee-acme, not lee. …".
- **Remove** *(Sean)* and **Make Default** *(my call)* are on the accounts beside gh's default, which has neither: gh
  would pick its next default by itself. Remove asks first, in VS Code's dialog, as a profile's does, and signs the
  account out of gh on this computer (`gh auth logout`). Nothing is deleted on GitHub, but a gh from 2.106 on has
  GitHub revoke the token too. Where it can't, it would keep the account: with no network, or for a token GitHub has
  dropped already, so just for a sign-in that is dead. The account is then signed out here alone (`--no-revoke`).
  Make Default is `gh auth switch`. gh lists its default first, so the lines then change places. With one account
  nothing is marked and neither button shows.
- **What Remove leaves.** An account that VS Code is signed in to as well stays in Repos, by VS Code's sign-in; the
  question says so, and where that is ended. One that has become gh's default since the page last looked, by a `gh auth
  switch` in a terminal, isn't removed, and the page says why.
- **One at a time.** gh writes back all it read as it started, so a switch beside a sign-in could undo it, or be
  undone. While a sign-in or a change runs, the accounts' other buttons are off, and the host refuses them too; a
  button pressed twice counts once. A sign-in asked for during a change waits for it, and a change lasts until the page
  has the new list. **＋ Add a GitHub account…** stays on while another sign-in waits for its code to be entered: that
  code is for another account, so the new sign-in takes its place *(my call)*.
- **gh's own list says which accounts there are.** The page reads it (`gh auth status`) as it opens, comes to the
  front or checks all, after each sign-in and change, and when a part names an account of gh's that isn't on it, as one
  added in a terminal. While gh lists any, one it doesn't list is gone, even if a part still reports it, and one no part
  has reported yet shows at once. With none listed, or no answer within 10 s, the parts' word stands. An account gh
  failed to log in to reads "Not checked yet" until a part has asked GitHub: gh says the same of a token GitHub refused
  and of a network that is down.
- **What the page says of a sign-in or a change** goes with the next one, once gh uses another account than it was then,
  and when the page is closed.
- **The PRs tab lets an account go without a note** *(my call)*. It said "lee: gh login expired, run gh auth login" of
  any that was gone from gh's list. But gh lists an expired one too, so one that is missing was signed out on purpose.
- **A company tool's download** asks only that the account gh uses is signed in *(my call)*. A newer gh (2.108.0) fails
  its check for any account it has, so one added account that had run out would have stopped the download at "Sign in to
  GitHub first." And gh asks as that account alone, so of a release only another may see it says "release not found".
  With another signed in, the tool's row then adds "gh asked as lee. If another account has it, press Make Default
  beside that one on the Connections page."
- **Without gh** Repos' link has VS Code sign the account in, as the **+** did, and Repos alone has it *(my call)*. So
  it does with a gh before 2.40, and without Agentic Works, whose page this is.
- **A gh before 2.40** holds one account a host, and another sign-in would take its place. So none is begun: "This gh
  holds one account only, and has lee-acme. Update gh to 2.40 or later, then try again." Repos and the PRs tab can't use
  that account, so the row doesn't list it, and says: "gh here is too old for Repos and the PRs tab, which need 2.40 or
  later. Update it." *(my calls)*

The link, a sign-in that goes well, and the two ways it doesn't:

```
 You                  Repos                Connections (root)                        gh                      GitHub
  |                     |                           |                                 |                         |
  |-- Add Account… ---->|                           |                                 |                         |
  |                     |-- is it here? --------------------------------------------->|                         |
  |                     |<-- yes -----------------------------------------------------|                         |
  |                     |-- open, with a code ----->|                                 |                         |
  |                     |                           |-- which accounts? ------------->|                         |
  |                     |                           |<-- lee-acme, its default -------|                         |
  |                     |                           |-- auth login ------------------>|                         |
  |                     |                           |                                 |-- a code? ------------->|
  |                     |                           |                                 |<-- a code --------------|
  |                     |                           |<-- the code --------------------|                         |
  |<-- the code, Copy code & open ------------------|                                 |                         |
  |-- signs in as lee, in the browser, and enters the code ---------------------------------------------------->|
  |                     |                           |                                 |<-- lee's token ---------|
  |                     |                           |<-- done ------------------------|                         |
  |                     |                           |-- which one do you use now? --->|                         |
  |                     |                           |<-- lee -------------------------|                         |
  |                     |                           |-- auth switch to lee-acme ----->|                         |
  |                     |<-- read them again -------|                                 |                         |
  |<-- Added lee. gh and git keep using lee-acme. --|                                 |                         |
  |                     |                           | [GitHub signed in lee-acme again]                         |
  |<-- … here already. Switch accounts first -------|                                 |                         |
  |                     |                           | [cancelled, or the code ran out]|                         |
  |                     |                           |-- stop ------------------------>|                         |
  |<-- the button again, and why, if not cancelled -|                                 |                         |
```

**What gh does,** tried with 2.45.0 (Ubuntu's) and 2.108.0 (the newest, so a Mac's) on a made-up host, with no keyring
(2026-12-29), so that nobody has to try it on an account in use. gh's keyring entries go by the host's name, whatever
`GH_CONFIG_DIR` says: never try it on github.com.

- `gh auth status` lists the default first. Under each account, also one it failed to log in to, stands `- Active
  account: true` or `false`. When a login failed 2.45.0 still exits with 0; 2.108.0 exits with 1, and prints all of it
  to stderr. gh before 2.40 says "Logged in to github.com **as** lee" and has no such line. With `CLICOLOR_FORCE=1` the
  name and the flag sit among color escapes.
- `gh config get user --host github.com` prints the account gh uses, from its own file: no network, 30 to 60 ms. With
  none it exits with 1.
- `gh auth switch` and `gh auth logout` ask nothing with `--hostname` and `--user`. For an account gh doesn't have,
  both exit with 1 and "not logged in to … account …". A switch is as local and as quick, and one to the default is no
  error. Logging the default out makes gh pick another.
- `gh auth login` with `--git-protocol` sets the protocol for all of the host's accounts. Without it, and with no
  terminal, it leaves that alone. With a `GH_TOKEN` in its environment it refuses before it shows a code.
- `gh auth logout` takes the token off this computer, and with 2.45.0 no more: the token stays valid on GitHub. Since
  2.106.0 it has GitHub revoke the token first, in up to 15 s. When that fails it keeps the account, exits with 1 and
  names `--no-revoke`, which an older gh doesn't know. It also has git drop the passwords saved for github.com, which
  does nothing where gh is git's helper.
- Since 2.108.0 the token of a new sign-in expires, and gh renews it as it runs, in `gh auth status` and `gh auth token`
  too ([what that did to Repos](510-repos.design.md#a-token-that-runs-out-2026-12-29)). A gh that is stopped in the
  middle of that would lose the sign-in. 2.108.0 ignores SIGTERM meanwhile, which is how one is stopped here, after
  10 s: never with SIGKILL. When GitHub won't renew a token, `gh auth status` says so once, "Refresh token for
  github.com account lee was rejected"; from then on it failed to log in to it.

Where it is: `src/ghAccounts.js` (gh's list, the one it uses, and the two changes), `src/githubSignIn.js` (a sign-in
that sets gh back, and its words), `src/signInActions.js` and `src/signInControls.js` (the place under the row),
`src/connectionRows.js` (the accounts' lines), `startGithubSignIn` and `changeGithubAccount` in `src/extension.js`, and
`gannet.addAccount` in `parts/repos/src/extension.js`.

Not done:

- With `pullRequests.accounts` set, an added account's pull requests show only once it is named there too.
- A VS Code that is killed in the tenth of a second between GitHub's yes and the switch back leaves gh on the new
  account. The page shows it as the default, and **Make Default** beside the other puts it back.
- Repos keeps a removed account's lists of repo names on disk, as it did for one signed out in a terminal.

<a id="design-shared"></a>

### One Microsoft sign-in

The Teams view and the Teams tool Claude calls share one sign-in *(Sean: "one shared sign-in")*. With the company
file this was designed against, they are two today, with one app *(checked on that machine)*:

- the Teams part signs in with its own device code, with the company's app in its settings, and keeps its tokens in
  VS Code's secret storage (`buildAuth`, parts/teams/src/extension.js); `teams.signIn.tokenFile` isn't set;
- the Teams tool is a server the company installs outside Agentic Works, in `~/.claude.json`, with the same app. It
  signs in with a login tool of its own (a device code, shown in the chat), and keeps its tokens in a file of its
  own, with the fields the Teams part reads from a token file (`access_token`, `refresh_token`, `expires_at`,
  `client_id`, `tenant_id`: parts/teams/src/tokenStore.js).

So either can expire without the other, and nothing in Agentic Works sees the tool's. To share it, the company:

- sets `teams.signIn.tokenFile` to the tool's file, with its other Teams settings. The Teams part then uses only that
  file, refreshes it and writes it back, and a newer token the tool wrote meanwhile wins
  (parts/teams/src/tokenStore.js:1-4);
- lists the tool in the company file as a tools row: kind `mcpTool`, its login tool called for the code and then
  again with `complete` (src/tools.js:7-8), and its `doneWhen` at that file.

Then one sign-in brings both back:

- **the page's Teams row:** its Sign In clears a Sign Out made in the Teams view and refreshes the Teams part first,
  then, if Teams is still signed out 5 s after the press, runs the tool's login, as Get started's Sign in to Teams runs
  it when the token file is a tools row's (`toolSignIn`, src/extension.js; [call 29](#design-calls)). The
  tool's own row, under Connect your tools, ticks with it;
- **a Claude tab's note** for the tool points at the Teams row, the part whose token file it is ([A Claude
  tab](#design-tab));
- **the Teams view** says "Sign in with the tool that keeps <file>", and comes back by itself within 5 s of the file
  being written (`signedOut` and `watchForSignIn`, parts/teams/src/extension.js). Its Sign In button runs the tool's
  sign-in through Agentic Works (`viewSignIn` there, `agenticWorks.teamsSignIn` in src/extension.js) when Agentic
  Works is there, so the button that brought Teams back still does; without Agentic Works, it reads the file again, as
  today *(my call)*;
- **the tool's code** opens with the company's code helper (`teams.codeCommand`), as Teams' own code does on Get
  started and on the page (`openTeamsCodePage`, src/signInActions.js:323) *(my call)*.

The company's changes are its own (its company file and its settings), not Agentic Works'. Whether the tool reads
the file again before it refreshes, as the Teams part does, is the builder's to check: if it keeps its own copy, the
two refresh apart *(unchecked)*.

<a id="design-parts"></a>

### What each part tells the page

For a row to say more than yes or no, the part that owns it answers, when asked: its state, the reason, since when,
what it stopped, and which control brings it back. Through a request command of each part's, hidden from the
palette, the pattern Get started already uses with the parts (note 101, "How the page reaches the parts' logic"),
and a change signal, so an open page follows *(my call; the names and the shape are the builder's)*.

- **Teams:** signed in (the account), signed out (with the Teams part's own words), offline or throttled.
- **Jira and Confluence:** as Teams; and Confluence's "isn't available with this sign-in".
- **GitHub:** gh's logins and the VS Code accounts Repos uses; whether Pull Requests' last round reached GitHub.
- **Claude:** the backend, and its state: the subscription's login, an API key, Bedrock, or the gateway's key
  (works, refused, can't reach).
- **Codex:** its login, or a refused login.
- **Your tools:** each row's state, as Connect Your Tools has it.

Where a part only logs a failure today (Jira's and Teams' timeouts and most server errors, gaps 15 and 21), its row
shows what the part does report until the part reports more *(my call)*.

**Built:** each part has a request command, `<prefix>.connectionState`, hidden from the palette, and a change signal,
the number in the context key `<prefix>.connection`. The prefixes: `perch` (Agents), `jay` (Jira), `chirp` (Teams),
`kestrel` (Pull Requests), `gannet` (Repos). The command answers `{ rows: [...] }`: Agents two rows, `claude` and
`codex` (since 1.1.34 a row per profile, `profile:<id>`, for Claude's and Codex's alike: [note
230](230-profiles.how-a-tab-connects.md)); Teams `teams`; Jira `jira`; Pull Requests and Repos each a `github` row
with its accounts. Agents' answer also holds the groups of profiles, and the page draws a box around each group's
rows ([note 232](232-profiles.groups.md)). A plain ask answers from what the part knows. `{ fresh: true }` asks the
service now, and waits for it up to 8 s, then answers with what the part has ([call 47](#design-calls)). Calls 21 to
24 and 38 to 49 say what a row carries and how each part reaches it.

<a id="design-tab"></a>

### A Claude tab

Stage 2, not built yet. The tab shows a note with the link in two cases *(my call, from Sean's example)*:

- **The context is out of date.** A message is sent while what is in front comes from a part that is signed out: a
  Teams conversation, a Jira ticket or a Confluence page. Since nothing fails in that case ([What it stands
  on](#design-today)), the tab asks that part for its state as the message is sent, waiting a moment at most (about a
  second; a part slower than that gives no note). The note comes before the answer: "Teams is signed out since
  14:02, so this chat may be out of date." The message is still sent, and the agent answers from the file as it was.
  With the file in front not attached (the tab's setting), there is no note. Codex tabs get this note too: a tab
  names the file in front with its message on either backend (`sendNow`, parts/agents/src/extension.js).
- **A tool couldn't sign in.** After a turn, for a server a tool call of that turn went to: its state is needs-auth
  or failed, or its tool answered with an error whose words say a sign-in was refused or expired (a 401 or 403,
  unauthorized, expired, sign in, log in). Which words each company tool uses is the builder's to find. Pending and
  disabled don't count, nor a server the turn didn't call. In a Codex tab only the error's words count: Codex
  reports each tool call's server and error (`mcp_tool_call`, parts/agents/src/codexAgent.js), but no server states.
  Since 2026-12-27 the tab also knows a call that the server itself answered with an error, by the call's status
  ([note 823](823-company.servers-in-codex.md)); before, it knew only those that Codex refused or couldn't make.

One note per connection in a turn, whichever case or both (a Teams chat in front, and Claude calling a Teams tool,
make one). The notes the tabs already show when a connection has gone (Claude's login, the gateway's key, Codex's
login) get the link too *(my call)*.

The note says what has gone and links to the page, at that row *(Sean: "tab offer it with a link")*. It is a link,
not a button *(my call, from "with a link")*. Which row, the first that fits: a server whose token file is a part's
(`teams.signIn.tokenFile`, `jira.signIn.tokenFile`, as its tools row's `doneWhen`), that part's row; a company tool's
row by its id; any other server, a row of its own *(my call)*:

- under Connect your tools (or under Claude's tools, without a company file), with what Claude Code says of it and
  no sign-in of its own, since Agentic Works doesn't know how it signs in;
- sent to the page by the tab when the note shows, so it is there before the link is clicked;
- kept in the window's memory while a tab reports it: it goes when that tab reports it connected or closes, and on a
  reload. With no tab open, it says how a tab last saw it, and when;
- never for Agentic Works' own servers (the code search).

A row is picked out only for the open that came from the tab.

<a id="design-back"></a>

### After a connection is back

Stage 2, not built yet. A tab picks it up from its next message, with no new tab *(my call)*:

- **a tool server** is started again in the running process (the SDK's `reconnectMcpServer`), so the conversation and
  its prompt cache go on;
- **what lives in the process's environment** (the gateway's key) needs the process started again: after the turn,
  keeping the conversation, as a backend switch does (since 1.1.34 a profile changed with **Change…** does so to its
  tabs, and since 2026-12-23, on works8, merged locally into main in `06c87483` and included in 1.1.55, any change to
  a gateway's file does: [gap 3](#gaps-agents));
- **the out-of-date context** needs nothing: the part writes its file again once it is back.

The tab says so in one line: "Teams is back; this tab uses it from the next message."

<a id="design-later"></a>

### gcloud, az and aws, later

*(Sean: "later, we will have handling gcloud, az or aws connections as well")*. Each is one more row: a check (is the
CLI signed in, and as whom) and a sign-in (in the browser or a terminal), as a `command` tools row is today *(my
guess, agreed)*. Agentic Works lists these rows itself, not the company file *(Sean: "agentic works")*.

<a id="design-who"></a>

### Which part does what

- **Agentic Works' root:** the page (its host `src/connections.js` and webview `src/connectionsPage.js`),
  **Agentic Works: Connections**, the rows' order and look (`src/connectionRows.js`), the checks, the company file's
  words; built from Get started's pieces.
- **Each part** (Teams, Jira, Repos, Pull Requests, Agents): its state when asked, and a change signal; its view's
  link; its controls, as Get started already calls them. A part still never requires the root's `src/`; without
  Agentic Works it shows no link.
- **The Agents part:** the tab's note and link; the Claude and Codex rows' state.

<a id="design-stages"></a>

### Stages

Built in two stages, each with a plan of its own, written when the stage before it is built *(my call, as note
520's)*:

1. **The page and what the parts tell it:** the page, its rows and checks, **Agentic Works: Connections**, each
   part's state and change signal, the views' link, the Teams view's button with a shared sign-in, and the GitHub
   row's refresh of Repos (gap 31). It works on its own, from the Command Palette and from the views.
   **Stage 1 built; its plan is deleted, and was last in eaf36b3.** There was no PR: works3 was merged into main on
   2026-12-01 (de4b7b8f), and it was released in 1.1.23.
   **Left for later,** from stage 1's final review, each with why it waits (all six still so on 2026-12-22):
   - Repos' first plain ask waits for its first accounts read (up to 8 s): the GitHub row has Pull Requests' meanwhile.
   - Teams' signed-out retry moves `as of` every 5 s, Microsoft asked or not: telling which needs auth's internals.
   - Teams' fresh ask meeting a 429 or 503 answers connected: the poller's next round, seconds later, shows throttled.
   - `What Sign In does` for a token file with no tools row reads as with no file: a hand-set file is outside call 33.
   - The parts' cached command lists should read a miss again (a part turned on later): a narrow case, after the merge.
   - Get started's tools-row Connect can't undo a Sign Out made in the Teams or Jira view: Get started stays (call 31).
2. **The tabs:** a tab's notes and link, the rows a tab reports, the link in the notes the tabs already show, and a
   tab picking a connection up again at its next message (gaps 3 and 11). **Not built (2026-12-22),** but for gap 3's,
   which came with profiles and, for the company's gateway, on 2026-12-23 (works8, merged locally into main in
   `06c87483` and included in 1.1.55).

The company's own changes for the shared sign-in (its token file setting, and the tool's row) come after stage 1.
The rows for gcloud, az and aws come after both stages, and the page shows no place for them before then *(my
call)*.

<a id="design-flows"></a>

### The flows

From the Teams view, signed out, through the page, to signed in again; and the sign-in cancelled or refused:

```
 You                         Teams view (Teams part)               Connections page (root)                   Microsoft
  |                                     |                                     |                                     |
  | [signed out: button and link]       |                                     |                                     |
  |-- All connections… ---------------->|                                     |                                     |
  |                                     |-- open, at Teams' row ------------->|                                     |
  |                                     |<-- state? --------------------------|                                     |
  |                                     |-- signed out; why; since; stopped ->|                                     |
  |<-- the page: Teams' row open, its details beside it ----------------------|                                     |
  |-- Sign In to Teams ------------------------------------------------------>|                                     |
  |                                     |<-- sign in, in place ---------------|                                     |
  |                                     | [a device code]                     |                                     |
  |                                     |-- the code ------------------------>|                                     |
  |<-- the code, Copy code & open --------------------------------------------|                                     |
  |-- signs in, in the browser ------------------------------------------------------------------------------------>|
  |                                     |<-- tokens ----------------------------------------------------------------|
  |                                     |-- changed: signed in -------------->|                                     |
  |<-- Teams' row ticks and closes -------------------------------------------|                                     |
  |                                     | [cancelled, or refused]             |                                     |
  |                                     |<-- state? --------------------------|                                     |
  |                                     |-- not signed in; why -------------->|                                     |
  |<-- the row stays open, with why ------------------------------------------|                                     |
```

With a shared sign-in ([One Microsoft sign-in](#design-shared)), the page's Sign In runs the tool's login instead
of the Teams part's, and the Teams part comes back when the file is written.

Sean's example: "what's it about" in a Claude tab, with a Teams chat in front and Teams signed out:

```
 You                 Claude tab (Agents)             Teams part                  Claude Code      Connections (root)
  |                           |                           |                           |                           |
  | [a Teams chat in front]   |                           |                           |                           |
  |-- what's it about ------->|                           |                           |                           |
  |                           |-- state? ---------------->|                           |                           |
  |                           |<-- signed out since 14:02 |                           |                           |
  |<-- note: Teams is signed out, so this chat may be out of date · Open Connections  |                           |
  |                           |-- the message; the file as context ------------------>|                           |
  |                           |<-- the answer, from the file as it was ---------------|                           |
  |<-- the answer, under the note                         |                           |                           |
  |-- Open Connections ------>|                           |                           |                           |
  |                           |-- open, at Teams' row, for this tab --------------------------------------------->|
  |                           |                           |<-- state? --------------------------------------------|
  |                           |                           |-- signed out; why; since; stopped ------------------->|
  |<-- the page: Teams' row picked out, open ---------------------------------------------------------------------|
```

A tool that couldn't sign in, mid-turn: the failure that matters most, since nothing shows it today; and the tab
picking the tool up again once its row is back:

```
 You                 Claude tab (Agents)             Claude Code                a tool server     Connections (root)
  |                           |                           |                           |                           |
  |-- a question ------------>|                           |                           |                           |
  |                           |-- the message ----------->|                           |                           |
  |                           |                           |-- a tool call ----------->|                           |
  |                           |                           |<-- error: sign-in expired |                           |
  |                           |<-- the answer, with the error                         |                           |
  |                           |-- each server called? --->|                           |                           |
  |                           |<-- needs-auth, failed … --|                           |                           |
  |                           | [needs-auth or failed, or a sign-in error, for a server the turn called]          |
  |                           |-- a row for the tool: why, since ------------------------------------------------>|
  |<-- note: Claude's <tool> couldn't sign in · Open Connections                      |                           |
  |                           | [the turn called no such server, or its error says nothing of a sign-in]          |
  |<-- no note ---------------|                           |                           |                           |
  |                           | [the next message, once the row is back]              |                           |
  |                           |-- reconnect the server -->|                           |                           |
  |                           |                           |-- starts it again ------->|                           |
```

Not drawn *(my calls)*:

- **A sign-in already waiting,** begun from the Teams view or Get started: the row shows it waiting, with its code,
  and its Sign In starts no second one (the Teams part doesn't: `signIn`, parts/teams/src/extension.js).
- **The code expires** before the sign-in is done: the row stays open with that reason, and Sign In starts a new one.
- **The page closed while a sign-in waits:** the sign-in goes on in the part; the page, opened again, shows it
  waiting, or done.
- **A part that is on but doesn't answer** (it failed to start, or hasn't yet): its row says "<part> isn't running",
  with no button.

<a id="design-needs"></a>

### What it needs from the gaps

Three gaps are fixed by the design itself, since its flows don't work without them: gaps 3 and 11 (a tab picks up a
key or a tool server that is back: [After a connection is back](#design-back)), and gap 31 (a sign-in from the GitHub
row refreshes Repos too). Gap 10's stale row is met on the page, not on Get started: the page checks when it comes to
the front, and a row's sign-in runs even when its check passes ([The page](#design-page)).

The page shows what the parts report, so other gaps make a row wrong until they are fixed: gaps 15 and 21 (silent
timeouts and errors: a row stays connected while the part fails); gaps 1 and 2 (a Claude tab whose process has ended,
or whose turn failed, says nothing a note could follow; both fixed since, in 1.1.32 and 1.1.34); gap 17 (the files
agents read say nothing of a sign-out: the second flow asks the part instead). This is for ordering the work, not
part of the design.

<a id="design-calls"></a>

### The builder's calls

Every decision in the design that is not Sean's, for him to check ([GitHub accounts](#github-accounts), of 2026-12-29,
marks its own there):

1. **A page of its own,** an editor tab titled Connections, one at a time; not a mode of Get started. Why: Get started
   is the first start's walkthrough and keeps its ticks; this page is about now. If wrong: a second page to keep in
   step with Get started's pieces.
2. **Its heading** with a company file: "Connections for <title>", as Get started's "Get started with <title>";
   without one, "Connections for Agentic Works".
3. **The views' link** reads **All connections…** and shows only while Agentic Works' command is there.
4. **The states** and their words, and **the time of the last check** on the page.
5. **Get started's other steps** (Talk to…, Search your code, Choose your parts) have no row; Codex has one.
6. **The mechanism:** a request command per part, hidden from the palette, and a change signal.
7. **A Claude tab's two cases,** the out-of-date context among them, with the message still sent; one note per
   connection in a turn; the existing login and key notes get the link too.
8. **The note's link is a link,** not a button.
9. **A server with no row** gets one under Connect your tools, with what Claude Code says and no sign-in of its own,
   kept in the window's memory while a tab reports it.
10. **Get started is left as it is.**
11. **The checks:** a part answers from what it last heard unless that is older than its poll; only Check all asks
    every service now. Why: bringing the page forward shouldn't run refreshes, start servers or rebuild Repos.
12. **A part and its tool disagreeing:** the part's state shows, and its button is the part's own way back first,
    then the tool's sign-in even when its check passes.
13. **The GitHub row** covers gh and the VS Code accounts, and a sign-in from it refreshes Repos and Pull Requests.
14. **What counts as a tool that couldn't sign in:** a server the turn called, needs-auth or failed, or a sign-in
    error in its answer; pending and disabled don't. If wrong: notes for servers that never mattered to the turn.
15. **Codex tabs** get both notes, the tool's from its error's words only, since Codex reports no server states.
16. **A connection that is back** reaches an open tab at its next message: a tool server started again in the
    process, a gateway key by starting the process again after the turn, keeping the conversation.
17. **The cases not drawn** in [The flows](#design-flows): a sign-in already waiting, an expired code, the page
    closed mid-wait, a part that doesn't answer.
18. **The Teams view's button,** with a shared sign-in, runs the tool's sign-in through Agentic Works when it is
    there. Why: it is the button that brought Teams back. If wrong: the view can only say which tool to sign in with.
19. **The tool's code** opens with the company's code helper, as Teams' own code does.

Stage 1's calls, made while planning it (20 to 37), as it was built (38 to 49) and after its final review (50 and
51):

20. **Two stages** ([Stages](#design-stages)), the page and the parts before the tabs.
21. **A part's answer:** per row, its state (connected, signed out, offline, throttled, refused, can't reach, not
    checked yet, checking, waiting for a sign-in), who, the reason in the part's own words, since, as of, and what it
    stopped. Throttled is kept apart from offline, as the parts' own words are. What reaches the page is cut to those
    fields: a reason to 300 characters, at most 20 accounts and 5 notes in a part's answer, and no time later than a
    minute from now. Your tools' rows keep Connect Your Tools' own states: not connected shows as signed out, with
    its reason; connecting as waiting for a sign-in; a row never checked as not checked yet. The row over them shows
    the worst (✗, then !, then …), as of its oldest check.
22. **A row's words:** `Signed in as <who>` (or `Connected`), and for Claude and Codex, whose who is a way in rather
    than an account, `Connected with <who>` (`Connected with your Claude subscription`); `Signed out`, `Offline,
    retrying`, `Throttled, retrying`, `Refused`, `Can't reach`, `Not checked yet`, `Checking…`, `Waiting for a
    sign-in`. A part that doesn't answer reads `<Name> isn't running.`; one past the limit is not checked yet, with the
    reason `<Name> didn't answer in time.` The reason shows in the open row and under Why. Marks: ✓ connected; ✗
    signed out, refused, can't reach, not running; ! offline, throttled, not checked, waiting; … checking. Times are
    `HH:MM`, with the day (`28 Nov`) before it when not today. The whos: Teams' account; Jira's `<email> on
    <site>`; GitHub's logins; Claude's the gateway's name, `your Claude subscription`, `your Anthropic API key` or
    `Bedrock, <region>`; Codex's `ChatGPT`, `your OpenAI API key` or `Bedrock, <region>`. *Since 1.1.34, on the
    profiles' rows ([note 230](230-profiles.how-a-tab-connects.md)), a Claude sign-in reads `Signed in as <email>`,
    and ChatGPT `Signed in with ChatGPT`.*
23. **The limits:** a plain ask waits 2 s, Check all 10 s for each part, and 10 s for the tools' check. A part asked
    fresh waits up to 8 s for its service, then answers with what it has (call 47). A part asks its service again,
    in the background, when what it last heard is older than its own poll: Teams 30 s, Jira 60 s, Pull Requests 60 s,
    Agents 5 min (the usage poll). Repos has no poll, and answers from its last read. Check all is one request to
    each service, waited for, and never signs back in a part you signed out of in its view. The page has at most one
    ask out to a part, and one more waiting behind it, however often the part signals; and none while the page is
    closed. A fresh ask that joins the one waiting makes it fresh. So Check all can read `Checking all…` for up to
    about 12 s: a fresh ask queued behind a plain ask that is still out waits up to 2 s for it, then has its own
    10 s.
24. **The change signal** is a number each part raises whenever its answer changes, its as-of time included, in a
    context key (`<prefix>.connection`) the root watches as Get started watches the parts' sign-ins. Get started's own
    listener skips these five keys. Why: the design leaves Get started as it is, and a re-render at every part's poll
    could interrupt typing in its Jira form. If wrong: Get started refreshes less often than the keys change, and
    shows none of them.
25. **The rows' order and names** are Get started's: with a company file Claude, GitHub, your tools, Teams, Jira;
    without one Claude, Teams, Jira, GitHub. Then Codex, named `Codex`. GitHub's accounts read `<login> · gh` or
    `<login> · VS Code`, then the account's state and its reason, each with its Sign In; connected, the row reads
    `Signed in as <logins>`. *With a company file GitHub came first until 2026-12-19, when it moved after Claude as
    on Get started ([note 821](821-company.two-claude-profiles.md)). Since 1.1.34 the profiles' rows, Codex's among
    them, stand in Claude's place, and since 1.1.51 the company file's row is before them all. Your tools are one row
    here; on Get started they are a step each since 2026-12-24, in the same place in the order.*
26. **The tools rows** are checked when the page is made, if they never were, as Get started checks them; not when
    it comes to the front. Each keeps when it was last checked.
27. **The views' link** shows only while the view shows a lost connection: the Teams view signed out; Jira's or
    Confluence's side signed out, or with its note; the Pull Requests panel with a note; Repos with an account in
    error, or none.
28. **The Teams view's button** runs the shared sign-in only from the view's own button, never from `chirp.signIn`,
    so the root's fallback to `chirp.signIn` can't loop. It clears a Sign Out made in the view, so Teams comes back
    once the tool writes its file. The Jira view's button does the same since 2026-12-27, once it has tried the file
    again ([note 410](410-jira.design.md)).
29. **Teams' and Jira's Sign In on the page,** when the part signs in from a tool's file: first a Sign Out made in
    the view is cleared and the file watched again, as the view's own Sign In does (call 28); then the part's own
    refresh; then, if it is still signed out 5 s after the press, the tool's sign-in, even when the tool's check
    passes. The 5 s count from the press, not from the end of the refresh. Pressed again while it waits, the same
    wait. Without a token file, the page's Sign In is Get started's. A Teams code waiting shows on the page whoever
    started it.
    - **The clear** is `chirp.refresh` and `jay.refresh` with `{ signIn: true }`, which only the page's Sign In
      passes; without it they refresh as before, and the views' own Refresh doesn't pass it. Why: after a Sign Out
      in its view the part ignores its file, so the tool's sign-in could never bring it back, and the Teams row's
      `Teams comes back once it has written its file.` (call 33) would be untrue; the view's own Sign In already
      clears it. Get started is unchanged: its tools-row Connect keeps that dead end (left for later:
      [Stages](#design-stages)). If wrong: the page's Sign In undoes a Sign Out made in the view, which a user
      pressing Sign In asks for.
    - **The button is the part's own,** on the page, even when a tools row keeps the file: it posts `teamsSignIn` or
      `jiraSignIn`, and the sign-in controls' host half, made for this page, runs the refresh and then the tool's
      sign-in. The tool's own Connect stays in the tools row. Get started is unchanged: it shows the tool's Connect
      there. Why: the shared controls hide Sign In whenever a tools row keeps the file, so this call's button
      couldn't be clicked. If wrong: the page's Teams and Jira rows show a Sign In where Get started shows the
      tool's Connect.
    - **Why from the press:** a refresh that hangs (Jira's waits for its restart) still leads to the tool's sign-in,
      and Teams and Jira come back by themselves when the file changes, so a slow refresh that succeeds while the
      part is signed out is rare. If wrong: one extra tool sign-in in that case.
30. **Gap 31's fix** is in the root's GitHub sign-in itself, so a sign-in from Get started refreshes Repos too.
31. **Get started's sign-in controls** become shared pieces of both pages (`src/signInControls.js` for the page,
    `src/signInActions.js` for the host); what Get started shows and does doesn't change.
32. **The Codex row's buttons** are its tab note's: Log In and Device Code (a ChatGPT profile's row's since 1.1.34).
33. **The details' words.** What it stopped: `The Teams view's chats and channels.`; `The Jira and Confluence views,
    and the tickets and pages open in tabs.`; `The Pull Requests list.` and `Repos' GitHub rows.`; `New messages in
    Claude tabs.`; `New messages in Codex tabs.`; `Claude's use of these tools.` What Sign In does: Teams `Opens
    Microsoft's sign-in in your browser. The row ticks once Teams is back.`, or with a shared file `Refreshes Teams,
    then runs <tool>'s sign-in if Teams is still signed out. Teams comes back once it has written its file.`;
    Jira `Signs in with your site, email and API token.`,
    or with a token file `Refreshes Jira, then runs <tool>'s sign-in if Jira is still signed out.`; GitHub `Signs in
    with gh in your browser, then refreshes Pull Requests and Repos.`, and a VS Code account `Opens VS Code's GitHub
    sign-in.`; Claude `Connect Claude's ways in, as on Get started.`; Codex `Runs Codex's login: Log In in your
    browser, or Device Code with a code.`; your tools `Each tool's own button signs it in.` *A profile's row has words
    of its own since 1.1.34: what it stopped, `<n> Claude tabs on this profile`, and `What Change… does`.*
34. **Five new reasons:** Jira signed out from its own view, `Signed out from the Jira view.`; Repos with no account,
    `No GitHub account in gh or VS Code.`; Claude with no way in chosen, `Claude isn't connected yet.` (gone since
    1.1.34: with no profile there is only **＋ Add a profile…**); Claude on an API key with none saved, `No API key
    saved.`; Claude's gateway answering the key check with an error, a 502 say, `<name> answered 502.`, where no answer
    at all (off the VPN, a timeout) reads `Can't reach <name>: on the VPN?`.
    The rest are the parts' own words: Claude's subscription reasons are the usage meter's, as a sentence, and API or
    Bedrock with no credentials is the first sentence of the tab's own note; Pull Requests' are its panel's, as plain
    words (`Sign in with gh auth login`, `<login>: gh login expired, run gh auth login`).
35. **The page takes a message only for what it drew:** a row or a GitHub account it sent, and a link only to
    `https:`. A sign-in control's message goes with its row (GitHub's with the GitHub row; Teams' and its code's with
    Teams'; Jira's form and Sign In with Jira's; Connect Claude's with Claude's, since 1.1.34 the walkthrough's
    profile's), and is taken only while that row is drawn for a part that runs. One of a flow already running
    (GitHub's Copy code & open, Open GitHub and Cancel; Teams' Copy code & open and Cancel; Get a key's Cancel) is
    taken while the flow runs, so it can always be stopped. Why: the page shows a part's words, and nothing it is
    sent should steer the host. The page draws a part's words (a reason, a note, a name, a login) as text only, never
    as a link. The one link it holds is the Jira form's `Create one`, and VS Code opens it itself (2026-12-05). It
    went to the host as `openLink`, with its default stopped, as on Get started; but VS Code opens any link clicked in
    a webview whether or not the page stops the default, so it opened twice, and asked first for a domain VS Code
    doesn't trust. The host now opens no link the page names, on this page or on Get started. Built on works4, merged
    locally into main in 591114f (2026-12-05) and included in 1.1.38.
36. **The details column** is for the row last opened; before any is, the row the page was opened at, else the first
    open row, else the first row. A new open at a row (a view's `All connections…`, the Command Palette) counts as
    opening it: the host's state carries `pickSeq`, a number that goes up with each open at a row, and when the page
    sees it change, the picked row becomes the selected one and opens, even if the user had closed it. The page keeps
    its own selection otherwise; the page's `select` message is taken by the host, which does nothing with it. Why:
    leaving the details on an older row would hide the row the user came for. If wrong: the details jump to the row a
    view pointed at.
37. **The parts' own states, mapped:** a sign-in waiting (while signed out) is waiting: Teams' (Jira's sign-in is a
    form, and its row has no waiting); a rate limit (Pull Requests, Repos) is throttled; a Repos account refused for
    SSO is refused, and one refused with a 401 signed out; Claude's gateway is its key check (works, refused, can't
    reach, checking); Claude's subscription is the usage meter's error (not logged in or expired: signed out; no
    network: can't reach; rate limited: throttled; any other error: not checked yet; since 1.1.37 a login only unused
    for a while is connected, with a note); a Codex login Codex refused is refused. Teams signed in, with a sign-in
    step running (the channels step), stays connected, with its who. Why: waiting is a sign-in bringing a lost
    connection back, and a row must not say a working connection stopped. If wrong: the channels step's pending
    sign-in doesn't show on the page (the Teams view shows it).

From stage 1's build:

38. **The GitHub row joins its two parts.** Pull Requests and Repos each report accounts. An account both report
    (the same login, the same way in, gh or VS Code) shows once, with the worse state and that state's reason. When
    neither part answered, the row shows the worse of their two errors (`<Name> isn't running.` before `<Name>
    didn't answer in time.`), named for the part that has it; on the same error, Pull Requests' title when it is on,
    else Repos'. Why: call 25 has one line per account, and two lines for one gh login read as two accounts. If
    wrong: an account line shows one part's view only, or a rare row's wording is off.
39. **A GitHub account's Sign In** carries its way in's words as its title (`Signs in with gh in your browser, then
    refreshes Pull Requests and Repos.`, or `Opens VS Code's GitHub sign-in.`). The details' `What Sign In does`
    stays the row's. If wrong: a tooltip.
40. **What a row stopped:** a part's answer carries `stopped` on every row that is neither connected nor not checked
    yet. Offline and throttled rows carry it: the views stop updating, and writes wait. The page puts its own words
    (call 33) on such a row that carries none, a row whose part isn't running among them, and shows none on any
    other, the GitHub and tools rows too: a connected row, or one not checked yet (`<Name> didn't answer in time.` is
    one), says nothing stopped. Why: offline and throttled are lost connections, unlike a working one (signed in, its
    service answering: call 37), and a row not checked yet isn't known to have stopped anything; the page keeps the
    parts' rule, so a page with every row connected says nothing stopped. If wrong: an offline row's details say its
    views stopped when they only stopped updating, and a connected row's details lose a line saying what would stop.
41. **A fresh ask of Pull Requests while its poller holds** (GitHub throttling, offline, or GitHub's rate limit)
    answers at once from the last round, and lists its accounts again. Why: during a hold a kick runs no round, so
    waiting would end at Check all's own limit and read `Pull Requests didn't answer in time.` where the part knows
    `Throttled, retrying`; the hold exists so nothing hits GitHub early. If wrong: Check all during a hold shows the
    held state without a new attempt, which `retrying` already says.
42. **Repos' row, when its accounts differ,** takes the worst account's state and its reason: signed out, refused,
    can't reach (✗), then throttled (!), then connected (✓). Why: the root's GitHub row takes the worst of the rows
    and accounts anyway, so Repos' own row agrees with what the page shows. If wrong: Repos' row alone reads worse
    than Pull Requests' for the same accounts; the page is unchanged.
43. **What marks a Repos account:** a read of a repo or a folder marks its account only for an auth failure (signed
    out), SSO (refused), a rate limit (throttled), or a failure to reach GitHub at all (can't reach); any other error
    stays on its node in the tree. A read of an account's owners (their pushed repos and organizations) marks the
    account for every kind of error. Why: `Can't reach` is about reaching GitHub, not one repo answering 403. If
    wrong: a GitHub outage seen only below the owners shows on the tree's nodes but not on the page until the next
    owners read. *(As built, the organizations' read failing on its own marks nothing: seen 2026-12-23.)*
44. **Agents' two rows,** `claude` and `codex` (since 1.1.34 a row per profile, by the same rules: [note
    230](230-profiles.how-a-tab-connects.md)), as the part knows them:
    - a row whose state comes from a check is not checked yet before any: the gateway with no key check for the
      file's key, the subscription with no reading and no error;
    - the usage meter's other errors (a bad response, the cost scan, any other) give not checked yet, with the
      meter's words as a sentence;
    - the gateway's name is the company file's, else the host of the file's `ANTHROPIC_BASE_URL`;
    - `asOf` is kept by the part and set only by checks: the key check's answer, the meter's poll ending, and, for
      rows read from files and settings (an API key, Bedrock, no way chosen, Codex), the reads a fresh ask, a stale
      plain ask or start-up makes. Building a row sets no time, so no ask changes the answer by itself and no ask
      raises the signal;
    - both rows carry `since`, kept in memory, moving only when the row's state does, as in every part (call 21).

    Why: the as-of rule keeps the signal from looping (ask, new as-of, raise, ask). If wrong: as-of for rows read
    from files lags the read by up to 5 min; and without `since`, the page's `Now` for Claude and Codex reads
    without it.
45. **A key re-check the page starts** (a fresh ask, or a plain ask older than 5 min) keeps the last answer for the
    same key in place until the new one arrives, so the Claude row and the contexts Get started reads
    (`perch.gatewayReady`, `perch.claudeConnected`, `perch.gatewayRefused`) don't flicker each time the page comes to
    the front. Only a key never checked shows
    `Checking…`. A tab's refusal re-check is unchanged: not ready while asked. If wrong: a key revoked moments ago
    reads connected for up to 10 s more.
46. **Codex's Log In from the page,** with Codex already logged in, says `Perch: Codex is logged in.`, without the
    tab note's `Send your message again.` If wrong: a word.
47. **At a part's limit** (2 s plain, 10 s fresh) the ask ends: the row reads `<Name> didn't answer in time.`, the
    part's slot frees, and a late answer is dropped; the part raises its change signal when its round ends, so its
    news comes through the next ask. Check all says `Checking all…` until every part's ask has ended and the tools'
    check is done or out of its 10 s, which can take up to about 12 s (call 23); the host then always sends a state
    with checking off, even when a check failed. Why: keeping late answers would let an old answer land after a newer
    one. If wrong: a row reads `didn't answer in time` until the part's next signal.
    - **A part's own limit,** on a fresh ask, is 8 s (Agents, Teams, Jira, Pull Requests, Repos), below the page's
      10 s: at 8 s the part answers with what it has, its last word and when it heard it. Why: an answer after the
      page's limit is dropped, so a part that waited as long as the page would never be heard with what it has: one
      slow check (a gateway key check off the VPN) would make all its rows read `didn't answer in time`, Codex's too,
      which is known at once. If wrong: a part answers with what it has 2 s sooner than it could have waited.
48. **`Checked HH:MM`** is when the page last asked every part: on opening, on coming to the front, on Check all; not
    a single part's ask on its change signal. Before the first ask it is blank (the page asks as it opens), and its
    clock is the rows' (24-hour, with the day before it when not today). If wrong: the header's time moves less
    often.
49. **A part that is on but failed to start** keeps its row, reading `<Name> isn't running.` with no buttons; only a
    part turned off has no row. Why: the design's "a part that is off has no row" and call 22's "a part that doesn't
    answer reads `<Name> isn't running.`" side with showing it. If wrong: a failed part shows a row with no buttons
    instead of none.

From stage 1's final review:

50. **The page's Claude control has no Not Now.** Get started's Connect Claude has it, to put the step aside; the
    shared controls draw it unless asked not to (`SignInControls`' `notNow`), and the page asks. It was the shared
    controls' only Get started-only button. Why: Not Now skips a Get started step, and the page has no steps to put
    aside; there it was a button nothing answered. If wrong: the page has no way to put Claude's row aside.
51. **A code a tool shows for a sign-in the page started** brings the page forward, and opens it again if it was
    closed meanwhile: a tools row's Connect, and Teams' and Jira's Sign In with a token file (call 29), when the
    tool's login shows its code. On Get started, the same code brings that page forward only while it is open. Why:
    the code is what the user asked for, and the page that asked is where it shows; it opens for a sign-in the user
    started, not for a dropped connection. If wrong: the page reopens by itself when a tool started from it shows a
    code after it was closed.

<a id="example-server"></a>

## Found on the way: the example company's server in ~/.claude.json

On the machine this was surveyed on, `~/.claude.json` held a `docs` MCP server at `https://mcp.example.com/mcp`: the
address of the docs server in the root's test fixture, test/fixtures/exampleCompany.js. Every Claude session there
started with it failing (ENOTFOUND). Sean had it removed the same day (`claude mcp remove docs -s user`). It came
back three times, and was removed again each time (19:03, 19:12, 20:04); a fourth return is below.

**Why it comes back.** Each return came in a write that also carried the plugin-usage stamp of a Claude Code
session's compaction (18:29:32, 19:05:55 and 19:11:27, each a few milliseconds before that session's compaction
record; the third was written after the removal at 19:12). Both sessions had started at about 17:15, before any
removal, and other writes left the server out (19:06:55, 19:12:27). So a session that started with the server can
write it back, and the removal should hold once the sessions started before it have been restarted *(inferred: the
backups in `~/.claude/backups/` show what each write changed, not which process wrote it)*.

**A restart too late.** VS Code was restarted at about 19:54, after the third return, so the sessions it started
(19:54 to 19:58) began with the server again, as had a Claude session still running from the morning. By the same
reasoning, the removal at 20:04 holds only once those are restarted too *(inferred)*.

**A fourth return,** after the removal at 20:04. The backups from 08:45 on 2026-11-30 hold the docs server again,
with the plugin-usage stamp 20:11:01.202 of the trivialpowers plugin. That is a skill used (the session that built
stage 1 invoked one about then), not a compaction: there was none at 20:11. So what brings the server back is any
write that carries a plugin-usage stamp, a compaction being one, not only a compaction *(inferred, as above)*. Two
sessions that started with the server are still running: the one that built stage 1 (started at about 19:55) and one
started at 09:20 on the 29th. The removal holds only once both are restarted.

**How it first got there** isn't known. Not from the survey's own runs: the builder check only read the file, and
the root's tests run Connect Your Tools with a throwaway home or a fake `Tools`. Perhaps a run against the example
company file wrote to the real `~/.claude.json` rather than to a throwaway home. It is worth finding, since a test
must never write there.
