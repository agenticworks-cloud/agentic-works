# 311 — Teams: sign-in

How chirp signs in to Microsoft so people at any company can use it, and
what publishing it to the VS Code Marketplace takes. Written 2026-11-18.
It extends [310](310-teams.design.md), which covers what chirp is and does.
Calls marked *(builder's call)* were made while writing this note, not by
Sean; everything else is his.

## Why

chirp 0.1.1 has no sign-in of its own. It reads the token file one
particular MCP server keeps, which only people who run that server have.
Sean wants chirp on the Marketplace for **people at other companies**, so
chirp must sign in by itself, in VS Code and in Cursor.

## Goals

- Anyone with a work or school Microsoft 365 account can install chirp
  and sign in from inside the editor, with no other tool.
- chirp works in VS Code and in Cursor.
- The README lists every way to sign in, so a company with its own setup
  can pick one.
- Where a company hasn't approved the channel permissions, chats still
  work, and chirp says why channels are missing.

## Non-goals

- Personal Microsoft accounts (outlook.com, Teams free). Graph's Teams
  calls used here are for work and school accounts.
- Instructions for any particular company. Sean will document his own
  company's setup in that company's repo, not here.
- Admin-consent tooling inside chirp: chirp explains what an admin must
  approve, and the admin approves it in Entra.

## Anti-goals

- chirp storing tokens anywhere but the editor's secret storage, or the
  token file the user named.
- Breaking the token-file setup that works today.
- A sign-in that fails silently: every failure says what happened and
  what to do next.
- chirp naming any company, internal tool or person in its code, docs or
  defaults.

## The three ways to sign in

### 1. Built-in Microsoft sign-in (the default)

chirp asks the editor's own Microsoft account provider for a session:

```js
vscode.authentication.getSession('microsoft', [
  'VSCODE_CLIENT_ID:<chirp app id>', 'VSCODE_TENANT:organizations',
  'offline_access', ...scopes,
], { createIfNone: true })
```

The editor shows its usual "chirp wants to sign in using Microsoft"
prompt, opens the browser, keeps the tokens and refreshes them.

- **Verified on this machine (2026-11-18):** the `VSCODE_CLIENT_ID:` and
  `VSCODE_TENANT:` scopes are understood by the `microsoft-authentication`
  extension bundled with VS Code 1.129.1 and with Cursor 3.12.17.
- **Risk:** those two scopes are undocumented; they come from the
  provider's source. If a release drops them, option 2 takes over (see
  "Choosing a way").
- `offline_access` is required: without it, the session is lost at the
  next window reload.

### 2. Device-code sign-in (the fallback)

chirp runs the OAuth device-code flow itself, against
`https://login.microsoftonline.com/organizations/oauth2/v2.0/devicecode`
then `…/token`, with chirp's app id and no secret (a public client).

- chirp shows the code in the sidebar, with a button that copies it and
  opens `https://microsoft.com/devicelogin`. The code and link are also in
  a notification *(builder's call)*, unless a page of Agentic Works shows
  them instead (Get started, or Connections).
- chirp polls the token endpoint at the interval Microsoft returns, or
  after the longer wait a 429 asks for, until the code expires.
- Tokens go in the editor's secret storage (`context.secrets`, key
  `chirp.deviceCode.tokens`): access token, refresh token, expiry, tenant
  id, and since then the app's id and what was granted. chirp refreshes
  them itself with the same rules as the token file in 310: a minute
  before expiry, one in-flight refresh, a 401 refreshes once. Told that
  it asks too often, it waits
  ([below](#an-answer-that-isnt-about-the-sign-in-keeps-it-2026-12-23)).
- Secret storage is shared by all windows of the editor. When one window
  refreshes, the others reread it (`context.secrets.onDidChange`).

### 3. An existing token file

What chirp 0.1.1 does, made general. The user points chirp at a token
file another tool keeps, and chirp reuses that login.

- The file holds `access_token`, `refresh_token`, `client_id`,
  `tenant_id` and `expires_at` (Unix seconds). Every rule from 310's
  "Signing in" section still applies:
  - reread before each request;
  - refresh with that file's own client id and tenant;
  - write back by temp file and rename, mode 600;
  - a newer token in the file wins;
  - never sign in through it.
- The path is the setting `teams.signIn.tokenFile`. It's empty by
  default, and nothing in chirp names any particular tool or file.
- **There's no migration from 0.1.x** *(builder's call)*: 0.1.x read one
  fixed file. Someone upgrading sets `teams.signIn.tokenFile` to that
  file, or signs in another way. Sean's note for his company covers this
  for his colleagues. The anti-goal "breaking the token-file setup" means
  the method keeps working once it's configured.

## Choosing a way

Setting `teams.signIn.method`: `auto` (default), `editor`, `deviceCode`,
or `tokenFile`.

`auto` picks:

1. `tokenFile`, if `teams.signIn.tokenFile` is set;
2. `editor`, if the Microsoft provider is present and accepts chirp's app
   id;
3. `deviceCode` otherwise.

With a company's own app (`teams.signIn.clientId`, since 0.3.0;
[note 101](101-agentic-works.md), *Teams: a company's own Microsoft app*),
`auto` tries `deviceCode` before `editor`, and moves on to `editor` when
the app doesn't allow sign-in codes.

`auto` decides once per sign-in, not per request. It moves from `editor`
to `deviceCode`, and says so in the sidebar, in either of these cases
*(builder's call)*:

- `getSession` throws an error that isn't the user cancelling, nor
  Microsoft saying the app must be approved first;
- the token it returns wasn't issued to chirp's app. Its `appid` (or
  `azp`) claim isn't `CHIRP_CLIENT_ID`, which is what a provider that
  ignored `VSCODE_CLIENT_ID:` would do. chirp discards that token.

Finding out this way can cost one browser round-trip that fails. That's
accepted, since it can only happen after a future editor release changes
the provider.

While the editor's prompt or the browser is open, the sidebar shows
"Waiting for sign-in in the browser…" with **Cancel**. `getSession` takes
no cancellation token, so Cancel only stops chirp waiting; the editor's
own prompt is dismissed in the editor. If the user just closes the
browser, Cancel is the way out.

## Commands and what the sidebar shows

- **Teams: Sign In** starts the chosen method. While signed out, the
  sidebar shows a **Sign in to Microsoft** button in place of the lists.
- **Teams: Sign Out** forgets chirp's own tokens. It never edits or
  deletes a token file. The sidebar shows the Sign in button again.
  - **Device code:** the tokens are deleted from secret storage.
  - **Editor:** VS Code gives extensions no way to remove a session. chirp
    records "signed out" in its global state and stops using the session.
    The next Sign In passes `clearSessionPreference: true`, so the editor
    offers an account picker instead of silently reusing the same
    account *(builder's call)*.
  - **In every case, Sign Out also clears what chirp keeps about the
    account** *(builder's call, for shared machines)*:
    - the cached lists and profile;
    - the mention state;
    - every copy chirp wrote under `~/.cache/agentic-works/copies/teams`, and `~/.cache/agentic-works/current.teams`,
      `needs-you.teams` and `chat-names.teams` beside it (nothing else in `~/.cache/agentic-works`: other parts' files
      live there too);
    - what later notes added: Needs you's records ([620](620-needs-you.teams.md)), people's photos
      ([330](330-people.photos.md)) and the Calendar tab with its meetings ([313](313-teams.calendar.md)).
  - **A different account:** signing in as a different user id than last
    time clears the same things first.
  - **Other windows:** they notice the signed-out state at their next poll
    and show the Sign in button.
- The sidebar's status line names the signed-in account and the method,
  for example "Signed in as alex@contoso.com (editor)" *(builder's call:
  shown under the filter box, small)*. Since 2026-12-25 it is the address
  alone, and hovering it says the rest *(Sean, with the Jira sidebar's:
  [410](410-jira.design.md), "The switch underlined, the address on its
  line"; the tooltip is the builder's call)*.
- The existing "sign in needed" state from 310 stays for `tokenFile`,
  with the message "Sign in with the tool that keeps <file>".

## Permissions

chirp's app asks for delegated Graph permissions in steps, so chats
never wait on an admin: chats, then channels, then mail for the Email part,
the calendar, and people's status.

| Step | Permissions | Who can approve |
| --- | --- | --- |
| Chats | `User.Read`, `Chat.ReadWrite`, `ChatMessage.Send`, `Chat.Create`, `User.ReadBasic.All`, `offline_access` | usually the user, if their company allows user consent |
| Channels | `Team.ReadBasic.All`, `Channel.ReadBasic.All`, `ChannelMessage.Read.All`, `ChannelMessage.Send` | `ChannelMessage.Read.All` needs an admin |
| Mail, for the Email part | `Mail.Read`, `Mail.Send` | usually the user, if their company allows user consent |
| Calendar, since 1.1.46 ([note 313](313-teams.calendar.md#permission)) | `Calendars.Read` | usually the user, if their company allows user consent |
| People's status ([note 331](331-people.status.md#the-permission)) | `Presence.Read.All` | usually the user, if their company allows user consent |

- **Sign-in asks only for the chat permissions.** Chats, chat tabs,
  sending, read marking and chat mentions work with these.
- **Channels are a second request.** The Teams and Channels section shows
  **Enable channels**. That requests the channel permissions, using the
  same method as sign-in.
  - If an admin must approve, Microsoft says so in the browser. chirp
    usually can't tell that apart from the user cancelling or the code
    expiring: the editor reports a generic error, and a device code just
    stays pending. So on any failure, chirp shows the same neutral
    message *(builder's call)*: "Channels weren't enabled. If your company
    requires an admin to approve chirp, send them this link." It has a
    button that copies the admin consent link (below), and a **Try again**
    button.
  - Once granted, channels load as in 310 and the channel-mention search
    starts. chirp remembers that channels were enabled, and asks for the
    channel permissions again at the next sign-in, as a separate second
    request after the chat permissions. If that second request fails, for
    example because consent was revoked, chats still come up and the
    Teams section shows **Enable channels** again *(builder's call)*.
- **Mail is a third step, for the Email part.** It asks for `Mail.Read` and
  `Mail.Send` and nothing more (never `Mail.ReadWrite`), as in
  [note 320](320-email.design.md), *Mail permission*. It is
  asked for by name, and the app's registration doesn't list it, so the
  admin consent link never asks a company to approve mail. Teams asks only
  while the Email part wants it: while Email is off, no request carries
  mail. Once granted, it is kept as channels are: Teams remembers it was
  granted, and asks again at the next sign-in: in the channels request
  when channels are on, and as a step of its own only if mail is still
  missing after that (one step for mail and the calendar together, since
  1.1.46). Each way of signing in keeps one token, so every step asks
  for everything wanted together (chats, channels when they are on, mail
  and the calendar), and **Enable channels** keeps mail in the token.
  With a sign-in code, the mail step is a new code to enter. If it
  fails, Teams shows nothing of its own and leaves chats and channels as
  they are: the Email part says so. Mail allowed in one window reaches
  the others: each learns of it at its next token read and tells the
  Email part then, and its own Allow mail reads the token first, so it
  asks for nothing more *(builder's call)*. A company's own app and the
  token file have no mail step.
- **The calendar is a step like mail**, behind **Allow calendar**, and
  follows mail's rules ([note 313](313-teams.calendar.md#permission)).
- **Channel mentions** (search) need `ChannelMessage.Read.All` too, so
  they run only once channels are enabled.
- **The token-file method has no steps.** It gets whatever permissions
  the other tool's token carries. A call that fails for lack of a
  permission (403) turns off that feature, with the reason shown, as in
  310 for posting.

**Admin consent link:**
`https://login.microsoftonline.com/organizations/adminconsent?client_id=<chirp app id>`.
The README tells admins what each permission is for.

**Publisher verification.** Many companies block users from approving apps
by unverified publishers. Verification needs a Microsoft Partner Network
account, which Sean doesn't have yet. Until then, at those companies,
even the chat step needs an admin. The README says so plainly. Getting
verified is outside this note.

## When signing in fails

Each case gets a message in the sidebar, with the next step
*(builder's calls)*.

| Case | Under | Message and next step |
| --- | --- | --- |
| User cancels | editor, device code | back to the **Sign in** button, no error; since 0.3.0 with what to do if Microsoft said "Need admin approval" ([note 101](101-agentic-works.md)) |
| Device code expires (about 15 min) | device code | "Sign-in code expired." **Sign in** again |
| User declines (`authorization_declined`) | device code | "Sign-in was declined." **Sign in** again |
| Personal Microsoft account | device code (the editor's error isn't told apart: `auto` moves on to a sign-in code) | "chirp needs a work or school Microsoft 365 account." |
| App misconfigured (`AADSTS7000218` / `invalid_client`: public client flows off) | device code | "The app's registration doesn't allow sign-in codes (AADSTS7000218): it needs "Allow public client flows"." Logged in full. A setup mistake on the app's side, chirp's or a company's own, fixed in Entra. |
| Network down while polling or refreshing | editor, device code, token file | keep the tokens; "Offline, retrying", with backoff as in 310. With the editor's sign-in, once its session has run out too, chirp may show as signed out until the network is back ([note 110](110-connections.md#teams)) |
| Microsoft answers a refresh with a 429, "too many requests" (since 2026-12-23) | device code | keep the tokens; "Teams is throttling, retrying", and no refresh before the time it gives has passed ([below](#an-answer-that-isnt-about-the-sign-in-keeps-it-2026-12-23)) |
| Another answer that says nothing about the sign-in: a 5xx, a 408, a proxy's or a captive portal's page, one without a token (since 2026-12-23, but for the 5xx) | device code | as with the network down |
| Refresh token refused (`invalid_grant`, or another error code of Microsoft's own in a 4xx) | device code | tokens deleted; "Signed out: sign in again", with the **Sign in** button |
| Graph returns 401 | editor | ask for the session again without prompting (`getSession` with `silent: true`), retry once; if no session comes back: **Sign in** button |
| Graph returns 401 | device code, token file | refresh once, retry once, as in 310 |
| Window reloads mid sign-in | device code | the flow is dropped; the sidebar shows **Sign in** |
| Secret storage unavailable (on Linux, no keyring) | device code | "chirp couldn't save your sign-in: the editor's secret storage isn't available. On Linux, install a keyring such as gnome-keyring." |
| Token file's login lacks channel permissions (403 on teams) | token file | Teams section: "Channels need permissions this login doesn't have." |

### An answer that isn't about the sign-in keeps it (2026-12-23)

Until then every answer to a device-code refresh but a 5xx was read as a refusal, so Microsoft's "too many requests" (a
429) deleted the tokens and signed people out of Teams and Email, in every window. So did a 408 and a proxy's page.

- **Only an error code of Microsoft's own, in a 4xx, is a refusal**, but for a 408, a 429 and `temporarily_unavailable`.
  `invalid_grant` always is one.
- **After a 429, nothing in the window asks for a refresh until its `Retry-After` has passed**: neither the pollers, nor
  Send, nor a 401, nor Email. With none given, it is 5 s, doubling to 5 minutes until a refresh works. Microsoft
  [asks for both](https://learn.microsoft.com/en-us/entra/architecture/resilience-daemon-app): no request before that
  time, and at least 5 s without one. The caller gets what Graph's own 429 gives, with the time left, so each waits by
  the rules it already had, but for Send in Teams, which now waits a minute at most, as Email's does
  ([note 310](310-teams.design.md#sending)). A sign-in or a refresh made in another window ends the wait: its token
  needs no refresh.
- **The last 50 ms of a wait count as passed.** A timer can end a millisecond before the clock's time, and a message
  that had waited it out, and tries only once more, was then refused about one time in six.
- **A window that starts then is signed in**, as one that starts offline is. It says "Teams is throttling, retrying",
  and the first poll that gets through learns who is signed in.
- **While the code waits to be entered**, a 429 keeps it waiting, for as long as Microsoft asks. A wait past the code's
  life ends it at once, with "Sign-in code expired."
- **Each window hears its own 429** *(builder's call)*: the wait isn't shared, so with four windows open Microsoft gets
  four requests, one from each, before they all wait.

The token file was right already: there a 429 is "Offline, retrying". Built on the branch `four-fixes`, from local main
at `0d8532a0`, merged locally into main in `99206757` and included in 1.1.56.

## Registering chirp's app (Sean, once)

In the Microsoft Entra admin center (entra.microsoft.com), signed in as
the account that publishes chirp, in that account's own directory (a
personal Microsoft account gets a "Default Directory"):

1. **App registrations → New registration.**
   - Name: `chirp`.
   - Supported account types: **Accounts in any organizational directory
     (multitenant)**.
   - Redirect URI: none for now.
2. **Authentication → Add a platform → Mobile and desktop applications.**
   Add these redirect URIs:
   - `https://vscode.dev/redirect`, the hand-off page both editors use;
   - `http://localhost`, for the local server both editors start at
     `127.0.0.1` on a random port (Entra accepts any port for
     `http://localhost`);
   - once you have the app id: `ms-appx-web://Microsoft.AAD.BrokerPlugin/<app id>`,
     for VS Code on Windows signing in through the Windows account
     broker.

   The first two were checked in the `microsoft-authentication` extension
   bundled with VS Code 1.129.1 and Cursor 3.12.17 on 2026-11-18. The
   Windows one is from how Windows sign-in works and wasn't checked
   there. Then, under **Advanced settings**, set **Allow public client
   flows** to **Yes**; device-code sign-in needs it.
3. **API permissions:** add the delegated Microsoft Graph permissions in
   the table above, but for mail's and the calendar's, which chirp asks
   for by name and the registration doesn't list. Don't grant admin
   consent in your own directory; it only applies there.
4. **Branding:** set the publisher domain, and the homepage URL
   `https://github.com/seanahn/chirp`.
5. Copy the **Application (client) ID**. It goes in chirp's source as a
   constant, `CHIRP_CLIENT_ID` in `src/auth.js`. It isn't a secret.

## The README's sign-in section

A section "Signing in" listing the three ways:

- what each way is;
- when to use it;
- how to choose it (`teams.signIn.method`, `teams.signIn.tokenFile`);
- the permission table, and what an admin must approve;
- the admin consent link;
- the publisher-verification caveat.

No company is named.

## Publishing to the Marketplace

- **Icon (Sean's decision):**
  - The Marketplace listing gets a distinct chirp mark: a 128×128 PNG,
    set as `icon` in `package.json`. It only hints at chat, for example a
    speech bubble with a small bird *(builder's call on the drawing)*.
  - Inside the editor, the tab icons kept the Teams-like icon until
    2026-12-01, and the Activity Bar has two people in outline (since
    2026-11-29), which the tabs carry now too (310). The
    Teams-like one is too close to Microsoft's logo for a public listing.
- The Marketplace description says chirp is not made by Microsoft.
- The version bumps to 0.2.0, and `make publish` publishes. That needs
  Sean's explicit go. (He gave it on 2026-11-18. Since 2026-11-23 chirp
  is published with Agentic Works: [note 101](101-agentic-works.md).)

## The copies and current.teams for everyone

- **On by default (Sean's decision):** open conversations are still
  written to `~/.cache/agentic-works/copies/teams`, and `current.teams` to `~/.cache/agentic-works` (mode 700/600), as in 310, so an agent beside
  chirp knows the open chat out of the box.
- **A setting turns it off:** `teams.agentFiles` (default `true`). When
  `false`, chirp writes no files and `chirp.activeConversationFile`
  returns null.
- **The README and the listing say plainly** that open conversations are
  written to disk, and where.
- **The file header names no particular tool** *(builder's call)*. It
  reads: "Older messages, and replies: use a Microsoft Graph tool (for
  example a Microsoft 365 MCP server) with the chat id above." The
  channel header is changed the same way.
- **The perch hook stays:** `chirp.activeConversationFile` is harmless
  without perch.

## How it is built

- **`src/auth.js`** defines one interface that all three methods meet,
  `{ method, accessToken(), refresh(), tenantId(), account(), signIn(),
  hasChannels(), hasMail(), hasCalendar(), signOut() }`, plus the errors
  `SignInNeeded` and `Offline` from 310, and `SignInCancelled` and
  `SignInFailed`. `graph.js` uses it in place of the token store,
  unchanged otherwise.
- **The token-file method** is `src/tokenStore.js` as it is, behind that
  interface.
- **The device-code method** is a new `src/deviceCode.js`. It shares the
  refresh logic with `tokenStore.js` where it can.
- **The editor method** is a new `src/editorAuth.js`.
- **Tests** fake the editor's provider, the device-code and token
  endpoints, and secret storage. Nothing contacts Microsoft.
- **Live checks need Sean:** the app id, one sign-in by each method, and
  the admin-consent message.

Left to the builder: the module split within those files, the wording of
messages not quoted here, and how the device code is laid out in the
sidebar.

## Diagrams

Signing in with the editor's provider, then enabling channels where an
admin must approve:

```
 Sean        chirp sidebar   chirp host            editor MS provider        login.microsoftonline.com    Graph
  |               |               |                        |                            |                  |
  |-- Sign in --->|               |                        |                            |                  |
  |               |-- signIn ---->|                        |                            |                  |
  |               |<-- "Waiting for sign-in in the browser…" + Cancel                  |                  |
  |               |               |-- getSession(VSCODE_CLIENT_ID, VSCODE_TENANT:organizations,
  |               |               |     offline_access + chat scopes, createIfNone) ->|                  |
  |<-- editor prompt "chirp wants to sign in using Microsoft" -|                       |                  |
  |-- Allow ------------------------------------------------->|-- browser sign-in ---->|                  |
  |<-- browser: consent for chat permissions -------------------------------------------|                  |
  |-- Accept -------------------------------------------------------------------------->|                  |
  |               |               |<-- session ------------|<-- tokens -----------------|                  |
  |               |               |   [token appid != chirp's app id: discard; fall back to device code]   |
  |               |               |-- GET /me, /me/chats ---------------------------------------------->|
  |<-- chats; the address --------|                        |                            |                  |
  |-- Enable channels ->|         |                        |                            |                  |
  |               |-- enableChannels ->|                   |                            |                  |
  |               |               |-- getSession(… + channel scopes, createIfNone) --->|                  |
  |               |               |                        |-- browser sign-in -------->|                  |
  |               |               |   [admin approval needed, cancelled, or error]     |                  |
  |               |               |<-- error --------------|<-- "Need admin approval" --|                  |
  |<-- "Channels weren't enabled…" + Copy admin consent link + Try again               |                  |
  |               |               |   [granted]            |                            |                  |
  |               |               |<-- session ------------|                            |                  |
  |               |               |-- remember: channels enabled                       |                  |
  |               |               |-- GET /me/joinedTeams; start the channel-mention search ---------->|
```

The device-code fallback, when the editor's provider can't use chirp's
app id:

```
 Sean        chirp sidebar   chirp host         editor MS provider   secret storage   login.microsoftonline.com   Graph
  |               |               |                     |                  |                     |                |
  |-- Sign in --->|               |                     |                  |                     |                |
  |               |-- signIn ---->|                     |                  |                     |                |
  |               |               |-- getSession ------>|                  |                     |                |
  |               |               |<-- error (not cancel) or token for another app               |                |
  |               |<-- "Your editor's Microsoft sign-in can't be used; using a sign-in code"     |                |
  |               |               |-- POST /devicecode (client_id, offline_access + chat scopes) ->|              |
  |               |               |<-- user_code, verification_uri, interval, expires_in ------------|              |
  |<-- code ABCD-1234 + "Copy code & open" + Cancel (also a notification)                         |                |
  |-- enters the code at microsoft.com/devicelogin, signs in ---------------------------------------->|              |
  |               |               |-- POST /token (device_code), every interval --------------------->|              |
  |               |               |<-- authorization_pending … then tokens ---------------------------|              |
  |               |               |   [expired: "Sign-in code expired"; declined: "Sign-in was declined"; Sign in again]
  |               |               |-- store tokens ------------------------->|                     |                |
  |               |               |   (other windows reread on secrets.onDidChange)               |                |
  |               |               |-- GET /me, /me/chats ------------------------------------------------------------->|
  |<-- chats; the address --------|                     |                  |                     |                |
```

## Builder's decisions from the plan

Made while planning on 2026-11-18. All count as *(builder's call)*.

- **Device-code scopes** are sent as full Graph scope names
  (`https://graph.microsoft.com/Chat.ReadWrite`); `offline_access` is
  sent as is. When Microsoft answers `slow_down`, polling waits 5 s
  longer.
- **Personal-account errors** are recognized by `AADSTS50020` or
  `AADSTS9002331`, or by a mention of a Microsoft account. These codes
  are a guess, checked at the first live sign-in.
- **The editor method** remembers "signed out" and "channels enabled" in
  global state, which all windows share.
- **Until channels are enabled,** the teams list and the channel-mention
  search don't run under the `editor` and `deviceCode` methods. Under
  `tokenFile`, and with a company's own app, they run, and a 403 turns
  them off with the reason shown.
- **Changing a `teams.signIn.*` setting** stops polling and signs in again
  with the new method, silently if it already has a session.
- **Sign Out also closes the open conversation tabs,** and since
  2026-12-24 those that wait since a reload, with no page yet
  ([note 310](310-teams.design.md), "A chat tab").
- **The sidebar's states and their exact text:**
  - signed out: **Sign in to Microsoft**;
  - waiting: "Waiting for sign-in in the browser…" with **Cancel**;
  - a sign-in code: the code shown large, **Copy code & open**, and
    "Enter it at <link>";
  - the account line: "Signed in as <user> (editor | sign-in code |
    token file)"; since 2026-12-25 "<user>", with the rest in its
    tooltip.
- **The listing icon** is a speech bubble with a small bird.
- **The version** becomes 0.2.0. The description ends "Not affiliated with
  Microsoft." A test checks that nothing shipped says `ms365` or `zig`
  (Agentic Works' own guard, `test/noCompanyNames.test.js`, keeps company names out).

## Build

Built on 2026-11-18 on branch `sign-in`, and published as 0.2.0 the same
day at Sean's go. The live sign-in checks (Task 9) were deferred. Nothing
in the editor or device-code paths had run against Microsoft then. Sean's
first runs, on 2026-11-24, stopped at Microsoft's "Need admin approval",
with chirp's app and with his company's own; 0.3.0 and 0.3.3 came of them
([note 101](101-agentic-works.md)).

Unchecked assumptions, from the final review:
- the editor's message when a user declines its prompt ("User did not
  consent to login.");
- whether a second `getSession` with more scopes is silent for an account
  that already consented;
- that access tokens are JWTs with `appid`, `oid` and `upn`;
- `secrets.onDidChange` firing across windows;
- secret storage with no keyring on Linux, which may fall back to memory
  instead of throwing;
- the personal-account error codes;
- where the admin consent link lands afterwards.

Changes from the final review: Sign Out persists across windows and
reloads until Sign In, every way of finding a login confirms the account,
turning `teams.agentFiles` off deletes the files, and a refused refresh
signs out. The last commit containing the build plan is `45270bd`.
