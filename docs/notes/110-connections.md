# 110 — When a connection is lost

A survey, 2026-11-29, of main at a7292cb; nothing has been changed for it yet. For each service Agentic Works
connects to: what happens today when the network goes or a sign-in stops working, how to get it back by hand, and the
gaps. Each part's own notes hold its design; this note holds how the code behaves, so that a fix can start here.

| | |
| --- | --- |
| [Asked](#asked) | Sean's words |
| [How it was surveyed](#method) | |
| [In short](#summary) | Every service in one table, and whether there is an easy way to reconnect |
| [Jira and Confluence](#jira) | |
| [Teams](#teams) | |
| [GitHub: Repos](#repos) | |
| [GitHub: Pull Requests](#pull-requests) | And signing in to GitHub |
| [Claude and Codex tabs](#agents) | And the usage meter, voice, the code index |
| [Get started and Connect Your Tools](#root) | And why there is no view of all services |
| [Gaps](#gaps) | Forty, by area |
| [Notes that disagree with the code](#notes) | |
| [Found on the way](#example-server) | The example company's server in `~/.claude.json` |

<a id="asked"></a>

## Asked

Sean, 2026-11-29: "now per service that needs connection, when a connection is lost, what's the behavior? do we have
an easy way to reconnect?" Answered in chat; then "create a new doc under docs/notes with all these details".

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
| [Repos](#repos) | Nothing tries again: rows go stale, and the next read shows "Could not reach GitHub" | A "Signed out" row; for a gh account only the words "run gh auth login" | ⟳ **Refresh** only; a new gh login isn't noticed by itself |
| [Pull Requests](#pull-requests) | As Jira, under "Offline, retrying"; recovers by itself | Reads gh's token once more, then "gh login expired"; a new gh login is picked up within a poll | ⟳ **Pull Requests: Refresh**, ignored during a backoff (up to 5 min) |
| [Claude tabs](#claude) | Claude Code retries silently (Working…); then the error comes as an answer marked done; the session survives | Subscription: a note with Log In, and the message back in the box. Gateway key: Get a Key or Leave the Gateway | Send again (Up-arrow recalls the message); there is no Retry button |
| [Codex tabs](#codex) | "Reconnecting… n/5", then failed; the thread is kept | A note with Log In or Device Code; messages wait until the login lands | Send again |
| [Claude's tools (MCP)](#tools) | Checked only when Connect Your Tools opens, or after a sign-in | The row turns red: "Not connected: …" | Connect on that page; Claude tabs already open probably keep the old connection *(inferred)* |
| [Usage meter](#meter) | Keeps the last reading, in italics | A log in button | Recovers by itself |

**Is there an easy way to reconnect?** One service at a time. Each view's ⟳ is its retry; Jira's and Teams' also
sign in again with what is stored when an error has signed them out. Where a sign-in is needed, Jira and Teams put a
Sign In button in their views; Repos and Pull Requests only say to run `gh auth login`. There is no one place that
shows every service's state or reconnects them all ([No view of all services](#no-overview)), and Get started's ticks
don't clear when a service drops ([Get started](#get-started)).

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
    when 240 s or less remain, or on a 401, under `~/.jay/refresh.lock`, and kills it after 60 s (src/auth.js:7-8,
    98-135).
  - **jira-mcp env file:** Basic auth (auth.js:155-178).
- Confluence uses the same sign-in, at `<site>/wiki` or `api.atlassian.com/ex/confluence/<cloud_id>/wiki`
  (extension.js:289-290; auth.js:26, 117, 171).

### Polling

- Jira: three polls, the tree every 60 s, open tabs every 30 s and "mine" every 5 min, all 4× slower while the window
  is unfocused. Focusing the window runs them all at once (extension.js:620).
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
- What was read stays, in memory and in `~/.jay/cache`; only Sign Out clears it (extension.js:421-440).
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

### The network down

- Graph requests raise Offline (graph.js:23). The polls back off from 5 s, doubling to 5 min, and never stop
  (poller.js:5-6, 26-29).
- The Teams view's status line says "Offline, retrying" (extension.js:189). The lists, the `chirp.lists` cache, the
  `~/.chirp` files and the tabs are kept, stale.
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
  - deviceCode deletes its tokens on any refusal that isn't a 5xx (deviceCode.js:96-100);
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
- 429 or 503: it waits for Retry-After (5 s if none) and sends again, once, by itself.
- A timeout, a network error or another 5xx: it looks for its own text among the 20 latest messages. If it isn't
  there, it says "Not sent (no answer from Teams)", with Retry.
- Signed out: "Sign in needed", with Retry.
- Retry looks for the first attempt first, and posts nothing if it can't check.
- Nothing is queued or sent again by itself. The text lives only in the tab's page (media/conversation.js:153), so
  closing the tab or reloading the window loses it *(inferred)*.
- Tests: test/sender.test.js "a retry whose check fails does not post"; test/host.test.js "Retry after an unknown
  outcome does not post twice".

### Reconnecting by hand

- **Teams: Refresh** (`chirp.refresh`, the refresh icon in the view's title) runs the chat poll again; signed out, it
  tries the stored sign-in now (extension.js:509-512; test/host.test.js "Refresh while signed out recovers").
- **Teams: Sign In** (`chirp.signIn`, in the view's "…" menu and as the sidebar's button): a full sign-in, by the same
  method.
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
  - A repo that pushes as a VS Code account uses the credential helper `<globalStorage>/gannet-credential`, which asks
    the window's socket `<globalStorage>/sockets/token-<pid>.sock` (src/tokenServer.js:14-62).
  - A repo that pushes as a gh account runs `gh auth token` on every git call (checkout.js:31-34).

### The network down

- Nothing polls or tries again, and `fetch` has no timeout (github.js:65).
- Rows already drawn stay as they are, with no sign of trouble.
- The next read fails as "Could not reach GitHub: …" (github.js:66-67): a warning row in place of the children
  (src/tree.js:79-81, 241).
- A redraw or ⟳ while offline shrinks each account to its own row and that error, hiding its organizations and All
  repos (tree.js:122-140).
- Opening a file gives `FileSystemError.Unavailable` (src/fsProvider.js:33).
- Failures aren't cached (tree.js:85, 219), and `repos-<login>.json` is written again only after a read that worked
  (tree.js:110-111).
- On a stalled network, "Loading repos…" (media/page.js:178) stays until gh and `fetch` give up *(inferred)*.

### A token refused (401), or gh has none

- The account's row says "Signed out", and the token is forgotten (tree.js:234-237).
- A gh account's row says "run gh auth login", with nothing to click.
- A VS Code account's row runs `gannet.signIn` when clicked (tree.js:353-356).
- Tests: test/tree.test.js, "errors: Review Focus 4" and "a refused token is dropped"; test/accounts.test.js.

### Rate limits

- No points left, or a 429: "Rate limited — try again at HH:MM" (tree.js:240), but nothing tries again then.
- SSO gets an Authorize link (tree.js:239, 357).
- Secondary limits and 5xx show GitHub's message. Test: test/github.test.js "errors are told apart".

### git

- A clone that fails has its partial folder removed, and a notification says "Repos: could not check out X: <git's
  last line>" (checkout.js:99-105; src/extension.js:195).
- Its progress notification has Cancel; there is no retry.
- A clone cut off by an extension restart goes on at the next start (extension.js:376-385).
- Repos never runs fetch, pull or push itself.

### Reconnecting by hand

- ⟳ **Refresh** (`gannet.refresh`) forgets every token and reads everything again (extension.js:256-260).
- **+** **Add GitHub Account** (`gannet.addAccount`) adds a VS Code account only.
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
  succeeds" and "401 twice drops account".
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
- Afterwards it refreshes Pull Requests (`kestrel.refresh`), but not Repos (root `src/extension.js`:432).
- `gannet.signIn` ("Sign In", hidden from the palette) is VS Code's own account sign-in, `getSession` with
  `createIfNone` (parts/repos/src/accounts.js:77).

<a id="agents"></a>

## Claude and Codex tabs

Paths start at `parts/agents/`.

<a id="claude"></a>

### Claude

One Claude Code process per tab: started by the tab's first message, and kept until the tab closes or restarts it.

- **Credentials:**
  - subscription: `~/.claude/.credentials.json`, or the macOS Keychain entry "Claude Code-credentials"
    (src/meter.js:240-254). Claude Code refreshes it; Agentic Works never does;
  - API key: the file `~/.config/agentic-works/anthropic-key`, put in the process's environment when it starts
    (src/claudeConnections.js:10; src/extension.js:960);
  - Bedrock: the AWS credential chain; the profile and region are kept in `perch.claude.bedrock` (global state);
  - gateway: the token in `~/.config/gateway-claude/env` (the setting `agents.claude.gatewayEnv`), put in the
    process's environment when it starts. Requests go through a relay on the loopback (src/gateway.js:84-100;
    src/claudeAgent.js:75-82).
- **The network down mid-turn:**
  - Claude Code retries by itself. Its `api_retry` messages are ignored (claudeAgent.js:252-262; the SDK's
    `sdk.d.ts`:3718), so the tab only says Working….
  - A gateway that can't be reached becomes a 502 from the relay (src/relay.js:90; test/relay.test.js:78).
  - When the retries run out, the error's text arrives as an ordinary answer, and the line under it says done, not
    failed ([gap 2](#gaps)).
  - The process, the session and the transcript survive, and the next message carries on.
  - There is no Retry button, and the message isn't put back in the box; Up-arrow recalls it (src/webview.js:1231-1245).
    Stop (the send button, or **Agents: Stop Active Tab**, `perch.stop`) ends the retrying.
- **The subscription's login refused** (`authentication_failed`):
  - a note, "Claude's login on <host> no longer works…", with **Log In** and **Use API / Bedrock**; the message goes
    back in the box;
  - Log In runs `claude auth login` in a terminal and says when the login lands. The next message starts a fresh
    process, which resumes the session (claudeAgent.js:301-302; extension.js:800-811, 1025, 3027;
    src/meterHost.js:279-307). Test: test/host.test.js:1644-1670;
  - with no login at all, the first message is held, with the same buttons (extension.js:1038-1045).
- **The gateway's key refused (401 or 403):** the relay sees it (relay.js:82-86) and the turn is stopped, which saves
  minutes of retries. A note offers **Get a Key** (it opens `perch.connectClaude`) and **Leave the Gateway**; the
  message goes back in the box, and the window checks the key again (extension.js:812-821). Test:
  test/host.test.js:1672-1703.
- **Bedrock refused:** only Claude Code's own words, with no button (extension.js:801). Its check before a turn looks
  only for `~/.aws` or `AWS_*` variables, not whether they still work (meter.js:366-370).
- **Rate limits:** a rate limit that isn't "allowed" becomes a note, "rate limit: …" (claudeAgent.js:332-334). 5xx and
  overload are retried silently, as above.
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

- **Credentials:** the ChatGPT login in `~/.codex/auth.json`; an API key in secret storage under
  `perch.codex.apiKey` (src/meterHost.js:15); Bedrock through the AWS credential chain (src/codexBedrock.js).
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
  (src/meter.js:261-277; src/meterHost.js:157).
- The network down, or a 5xx: the last reading stays, in italics, with "could not reach api.anthropic.com". With
  nothing cached it tries again every 15 s (meter.js:207; meterHost.js:182-186; test/host.test.js:340).
- A 401 or 403, or a token past its expiry: a **log in** button (meter.js:183, 264).
- A 429: it waits 1 min, doubling up to 30, honouring Retry-After; Refresh is ignored meanwhile
  (meterHost.js:167-181; test/host.test.js:499-518).
- It reads again as soon as `.credentials.json` changes (meterHost.js:144-151).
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
- **The headless run that notes a merged PR in its session** (`claude -p`): a 120 s limit, never tried again; failures
  go only to the Agents output channel (extension.js:2202-2242).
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
  (139-144). Doing a step again is a full sign-in; there is no retry or sign-out button.
- In the Command Palette: **Agentic Works: Sign In to GitHub**, **Agentic Works: Connect Your Tools** and **Agents:
  Connect Claude…**. **Agentic Works: Sign In to Teams** and **Agentic Works: Connect Jira** are walkthrough buttons
  only, hidden from the palette.
- **No step is unticked when a service drops.** `agenticWorks.getStarted.done` only grows (getStarted.js:208-216),
  though the parts clear their `…signedIn` keys on sign-out (note [101](101-agentic-works.md), lines 249-253).
  - The one exception is `perch.gatewayRefused`: it unticks Connect and Talk, and shows "<gateway> refused your saved
    key… Get a key to replace it." (getStarted.js:241-261; getStartedPage.js:379-381). The page then opens again at
    the next start (extension.js:482-489; when exactly is inferred).
  - A gateway that can't be reached counts as ready (note 101, lines 1517-1518).
  - Tests in test/getStarted.test.js: "a step ticks from its part's context key, and stays ticked"; "a refused key:
    both gateway steps…".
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
  aren't rows.
- **When rows are checked:** only when the page is created, and after a sign-in; never at start, and never on a timer
  (src/tools.js:11; note 101, lines 627-628; test/tools.test.js "…no check at construction"; test/loader.test.js
  "…checks every row once…").
- **The network down and an expired credential look the same.** The row turns red, "Not connected: <reason>"
  (src/toolsRows.js:46, 99), the reason being one of:
  - "HTTP 401" (tools.js:428);
  - "fetch failed: getaddrinfo ENOTFOUND…" (tools.js:421-426; test "a fetch that fails gives its message");
  - "no answer in 30 s";
  - the status command's last line on stderr (tools.js:443-453);
  - the check tool's error, or "the server exited" (tools.js:431-441).

  `agenticWorks.toolsConnected` turns false (extension.js:275-277). The credential and the `~/.claude.json` entry are
  left as they are, and the next check that passes shows Connected again (claudeMcp.js:68).
- **Reconnecting, by the row's kind.** Its buttons stay enabled, except while it is busy (toolsRows.js:101-102).
  - **tokenPage** (an http server): the token is kept in `~/.config/agentic-works/tokens/<id>` (mode 0600) and copied
    into the server's header in `~/.claude.json` (claudeMcp.js:22-28). Open the page, paste, **Check and save**. A
    token that fails its check isn't saved, so the old one stays (tools.js:132-133).
  - **command:** Connect (or the row's `connect.button` label) runs the sign-in again in a terminal, in place of the
    last one (extension.js:347-374). It counts as done once its file is written again (tools.js:149-150). A sign-in
    that exits with an error says "…Press the button to try again." (tools.js:165).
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

There is none:

- no status bar item: `createStatusBarItem` appears only in parts/agents/test/stubs.js;
- no command that checks or reconnects everything;
- Get started's ticks record what happened, not what is so now;
- Connect Your Tools covers the company's rows only;
- the Agents part's explorer has an MCP tab that shows connected, failed or needs-auth from a live tab, with no
  actions (parts/agents/src/extension.js:3358-3364).

<a id="gaps"></a>

## Gaps

<a id="gaps-agents"></a>

### Claude and Codex tabs

Paths start at `parts/agents/`.

1. **A Claude tab whose process has ended stays at Working… for good.** *Checked by hand; no test covers it.*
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
   `perch.gatewayAnswered` (extension.js:844).
3. **A renewed gateway key doesn't reach a running tab.** *Checked by hand.*
   - A gateway tab's key is put in its process's environment when the process starts (src/extension.js:960); the
     relay forwards the process's headers unchanged (src/relay.js:4-6).
   - Nothing restarts a gateway tab when the key changes. A changed gateway pin and the window's backend switch both
     leave gateway tabs alone (extension.js:1028, 1459-1466), and the refusal's note asks for the message to be sent
     again (extension.js:812-821), to the same process.
   - So the message is refused again until the tab's backend is switched away and back, the tab is opened again, or
     the window is reloaded.
   - The company's address is chosen once per process too (src/claudeAgent.js:79), so a tab doesn't follow a VPN that
     comes or goes.
4. **A replaced Codex API key doesn't reach open tabs** that already use a key (extension.js:1447 skips tabs whose
   backend didn't change).
5. **A refused API key gets the subscription's login note**, because only gateway and Bedrock tabs are left out
   (extension.js:801); its Log In opens the subscription's sign-in. This assumes Claude Code reports a bad key as
   `authentication_failed` *(inferred)*.
6. **Claude Code's stderr is thrown away** (extension.js:901).
7. **The Claude login note keeps its buttons after the login lands**; only Codex's notes are marked done
   (extension.js:2046-2055).
8. **Bedrock is checked only for credentials being there**, for Claude and for Codex, not for whether they still work.

<a id="gaps-all"></a>

### Everything at once

9. **No one place shows or reconnects every service** ([No view of all services](#no-overview)).
10. **Get started's ticks never clear**, so a service that has dropped stays done and never brings the page back.
    Neither Get started nor Connect Your Tools checks again when an open page is brought to the front (root
    `src/getStarted.js`:129-132; root `src/extension.js`:288-291). So Get started's Connect Jira and Sign In to Teams,
    which go through a tools row when a token file is set, can find a stale "connected" row and do nothing (root
    `src/extension.js`:392-394).
11. **Connect Your Tools checks only when its page is created, or after a sign-in**, and a reconnected server
    probably reaches only the Claude tabs opened afterwards *(inferred)*.
12. **Connect Your Tools' sign-ins can hang:**
    - an mcpTool sign-in has no Cancel and can keep its row busy for up to about 17 min; closing the panel doesn't
      stop it (root `src/extension.js`:295-298);
    - a command sign-in has no timeout: one that fails in a terminal without shell integration waits until the
      terminal is closed (root `src/tools.js`:157-163).
13. **Connect Your Tools' smaller gaps:**
    - a tokenPage row has no button that checks the saved token again, though the host can (root
      `src/extension.js`:338; root `src/toolsRows.js`:57-72);
    - entries in `~/.claude.json` are never removed, and entries with no row are never checked;
    - a changed company file needs a window reload (root `src/extension.js`:263-266, 658-661).

<a id="gaps-jira"></a>

### Jira and Confluence

Paths start at `parts/jira/`.

14. **Waking with an expired token-file token before the network is back counts as a lost sign-in.** The refresh
    command fails, and everything stops until the token file changes or Sign In or Refresh is pressed. The command's
    error output is thrown away (src/auth.js:104-105).
15. **Timeouts and 5xx other than 503 are silent**: they are only logged, though the part's design
    (docs/notes/101-design.md, lines 248-249) promises "Offline, retrying" for any failed refresh.
16. A tab whose first load failed is never tried again by itself; it needs Reload (src/ticket.js:72; src/page.js:77).
17. **Signing out for a sign-in error tells no open tab.** The files an agent reads (`~/.jay/issues/*.jira`,
    `current.jira` and the page files) stay, with no time of reading, so an agent can read stale data
    (src/mirror.js:42-46).
18. "Confluence isn't available" stays until Refresh, even when it came from a passing 403 or 404 on the probe.
19. The sign-in message points to Sign In; Refresh, which signs in again with what is stored in one click, isn't
    offered there.
20. A write that failed as offline isn't read back, so a Retry after a response that was lost could post a comment
    twice (src/writes.js:9, 57-61) *(inferred)*.

<a id="gaps-teams"></a>

### Teams

Paths start at `parts/teams/`.

21. **Silent failures:** GraphTimeout, 5xx other than 503, a 401 that survives its retry and a 403 on chats are only
    logged, with no backoff, and the lists go stale (src/extension.js:187-195). Nothing ever shows outside the Teams
    view: no notification and no status bar.
22. The editor method refreshes with the same silent `getSession` (src/editorAuth.js:55), so a token Graph keeps
    refusing loops silently. There is no `onDidChangeSessions` listener and no handling of claims challenges.
23. A device-code refresh answered with a 429, or any 4xx (from a proxy, say *(inferred)*), deletes the tokens
    (src/deviceCode.js:97-100).
24. Token refreshes have no timeout (deviceCode.js:39; src/tokenStore.js:48). A stalled one holds up every poll
    through the shared request in flight *(inferred: up to fetch's own limit of about 300 s)*.
25. After a long outage the polls try only every 5 min, and Refresh runs only the chat poll again
    (extension.js:511).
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
    (parts/repos/media/page.js:214-219).
31. **Repos doesn't notice a gh sign-in**, even one by the root's own command; ⟳ has to be pressed.
32. The gh "Signed out" row and Pull Requests' notes are plain text, with no way to sign in from them
    (parts/repos/src/tree.js:354; parts/pull-requests/media/panel.js:51).
33. gh 2.45 has the wording "Timeout trying to log in to %s account %s", which none of the three patterns that read
    gh's accounts matches (parts/repos/src/accounts.js:38; parts/pull-requests/src/accounts.js:8; root
    `src/extension.js`:549). The effect on a stalled network is inferred, and untested: the account vanishes from
    Repos with no row; Pull Requests either says "Sign in…" (healed within 30 s), or drops that account as expired
    and doesn't list it again until Refresh (parts/pull-requests/src/sync.js:94-99).
34. `orgsOf` turns any error into an empty list of organizations for the session (parts/repos/src/tree.js:92-93).
35. A clone that fails on a revoked token Repos has cached doesn't forget the token (parts/repos/src/extension.js:194),
    so tries keep failing until ⟳. A stalled clone holds up the one-at-a-time queue until Cancel
    (parts/repos/src/checkout.js:110-116) *(inferred)*.
36. Pull Requests' backoff can reach 5 min, and Refresh can't shorten it.
37. The gh calls have no timeout (parts/repos/src/accounts.js:11-21; parts/pull-requests/src/accounts.js:25-33).
38. A VS Code account revoked on GitHub: `gannet.signIn` doesn't pass `forceNewSession`, so it likely gets the same
    token back *(inferred)*.
39. With no gh and no VS Code account, the Repos tree is blank, with no hint (parts/repos/media/page.js:211-212).

### Elsewhere

40. Silent: the price table (with no timeout either), the gateway's model list and the headless merged-PR note
    ([Voice, the code index and the rest](#agents-other)).

<a id="notes"></a>

## Notes that disagree with the code

- parts/jira/docs/notes/102-confluence.md, line 343: a page save is sent again once after a 401. The code never sends
  a write again.
- 102-confluence.md, lines 282-284: a 401 or 403 from `/wiki` while Jira works shows "Confluence isn't available
  with this sign-in". The code does so for a 403 only on the probe (parts/jira/src/confluenceSide.js:106).
- parts/jira/docs/notes/101-design.md, lines 248-249: a failed refresh leaves the cached tree with "Offline,
  retrying". Timeouts and most 5xx are only logged ([gap 15](#gaps-jira)).
- parts/teams/docs/notes/201-sign-in.md:
  - lines 40-41 count a sign-in that fails silently as a failure of the design. A 401 that survives its retry is only
    logged ([gap 21](#gaps-teams));
  - line 225 leaves the editor method out of "network down";
  - line 226: device-code tokens are deleted only on `invalid_grant`. The code deletes them on any refusal that isn't
    a 5xx.
- parts/teams/docs/notes/101-design.md, lines 296-297 and 426, quote an older message for a token file.
- parts/repos/docs/notes/101-gannet.md, "Errors", leaves out network failures.
- parts/pull-requests/docs/notes/101-design.md, lines 198-199: accounts are listed again after a round in which one
  was dropped. The code does that only after a token or 401 drop (parts/pull-requests/src/sync.js:63, against 94-99).
- The Agents part's notes name commands "Perch: …" where package.json has "Agents: …", and call the gateway file's
  setting `perch.claude.gatewayEnv`; it is `agents.claude.gatewayEnv`.
- parts/agents/docs/notes/110-features.md, line 175: the meter's "5xx → Retry" is a quick retry only while nothing is
  cached.

<a id="example-server"></a>

## Found on the way: the example company's server in ~/.claude.json

On the machine this was surveyed on, `~/.claude.json` held a `docs` MCP server at `https://mcp.example.com/mcp`: the
address of the docs server in the root's test fixture, test/fixtures/exampleCompany.js. Every Claude session there
started with it failing (ENOTFOUND). How it got there isn't known: a test, or a run against the example company file,
may have written to the real `~/.claude.json` rather than to a throwaway home. It is worth finding, since a test must
never write there.
