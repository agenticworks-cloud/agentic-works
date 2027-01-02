# 330 — People photos: Outlook-style faces for email and Teams

A design, 2026-12-09. From Sean, looking at the Outlook web client showing each sender's photo: "can we have the
ppl photos like how outlook client does?" Scope agreed in the playback — "email and teams first"; Jira and PRs
come later.

<a id="why"></a>

## Why

Before this, Agentic Works showed every person as plain text: email senders, Teams members, assignees and PR authors
all rendered as a name and nothing else (checked against main — there was no avatar, initials or photo anywhere, only
non-person icons). Outlook gives each person their face, and that face is how you scan a mailbox or a chat list at a
glance. This note gives the people you see in **email** and **Teams** their real photo, pulled from your own
Microsoft account, cached so it is instant, with the same colored-initials disc Outlook falls back to when a person
has no photo.

## Goals

- A round photo beside the person in four places:
  - the **email list** — the sender on the row (the screenshot that prompted this);
  - the **open email** — the from, and each to/cc recipient;
  - the **Teams chat list** — each row's person (or group). Changed on 2026-12-11: the photo stands beside both the
    name and the message line, 28px, the size and place of the email list's *(Sean: "mail's user pic is over 2 lines,
    can we do the same to chat's user pics?")*. Built on works6, merged locally into main in `afc916c9` and
    included in 1.1.39. Since works4 (merged locally into main in `5133a28c` and included in 1.1.40) a chat's row has
    no message line, only the photo and the name *(Sean: "on teams chat sidebar, can we not show the last message?
    just show the pic and name.")*; the last message is the row's tooltip. The photo stays 28px, and the name is
    centered on it (`9cf34b3d`, found at the merge: at the photo's top it sat 8px above its middle);
  - a **Teams conversation** — each message's sender.
- Photos come from the user's **own Microsoft Graph sign-in** — the Email part's Graph client and the Teams part's
  Graph client, both of which already exist — via `/users/{id}/photo/$value` (and `/me/photo/$value` for the
  signed-in user).
- Every photo is **cached on disk** after the first fetch: instant on later renders, present offline, and no webview
  is opened to the public internet to show it.
- When a person has no photo, show their **initials on a colored disc**, the color derived from their name, as the
  Outlook client does.
- Names render immediately; faces fill in behind them. A slow or failed photo never delays or blocks a row.

## Non-goals (for this note)

- **Jira assignees and PR authors.** Deferred by Sean ("email and teams first"). The PR list only ever shows the
  viewer's own PRs (`author:@me`), so a face there is always the viewer; Jira can follow in a later note. Since
  1.1.41 a row in Jira's Needs you shows who wrote, with their Atlassian picture or initials
  ([note 621](621-needs-you.jira.md)); assignees are still names.
- **Presence** — the green/away dot Outlook overlays on a photo. Out of scope unless asked.
  Asked for on 2026-12-31, for Teams: [note 331](331-people.status.md).
- **Editing or uploading** a photo. Read-only.

## Anti-goals (this fails, even if it works, if…)

- a person's email address or id is ever sent to anyone but the user's own Microsoft tenant to resolve a face;
- a webview's image policy is widened to allow arbitrary remote hosts;
- the list or a conversation stalls while photos load, or a person with no photo is re-fetched on every render
  (misses must be remembered too);
- Graph is hammered — one fetch per person, then the cache answers.

<a id="constraints"></a>

## What the code gives us

Checked against main before the build; the survey's file references in brackets. Since then:

- the email list is a page, not a tree (1.1.38,
  [note 320](320-email.design.md#a-flat-list-under-a-folder-picker-the-third-version)), so every face is now an
  `<img>` in a webview;
- a chat row carries its people's ids (`faceOf` and `facesOf` in `parts/teams/src/model.js`), and Email's Graph client
  reads bytes (`bytes()`), both built with this note;
- the open email's policy allows `data:` images too (1.1.45).

What the survey found:

- **The email list is a native VS Code TreeView**, not a webview (`parts/email/src/list.js`). A tree row's image can
  only be a `TreeItem.iconPath` pointing at a **file on disk** — not inline markup. So the cache must expose a
  **file path** per person, and the initials fallback for the list must itself be a generated image file.
- **Webviews load images through `asWebviewUri`** of files under their `localResourceRoots`. Showing cached photos
  this way needs **no CSP change and no remote hosts**: add the photo-cache directory to each webview's resource
  roots and point an `<img>` at the `asWebviewUri` of the cached file.
  - The email reading view's policy is resources-only (`img-src {resources}`, `parts/email/src/thread.js`) — a
    cached file via `asWebviewUri` satisfies it as it stands.
  - The Teams webviews already allow more (`img-src https: data:`), but use the same cached-file path for
    consistency and for offline.
- **Identity key per surface:** email → the **email address** (`from.emailAddress.address`); Teams → the **AAD user
  id** (`userId` on a member, `from.user.id` on a message). The same person reached by both keys may hold two cache
  entries; de-duping is optional.
- **A Teams chat-list row does not carry the id yet.** `model.chatRow` emits `{ kind, id, name, preview, … }` and
  drops the members' `userId`s (the full members live in extension state); the conversation webview does carry
  `from.user.id`. So facing the chat-list rows needs a small plumbing task to thread the other member's `userId` (1:1)
  or the members (group) onto the row. *(Builder's call; flagged so the plan budgets for it.)*
- **The Email Graph client reads JSON only.** `parts/email/src/graph.js` runs every response through `res.text()` →
  `JSON.parse`, so it cannot return image bytes; Teams' client already has a `bytes()`/`stream()` path. The Email
  side gains a bytes fetch mirroring Teams' before it can pull a photo. *(Builder's call.)*

<a id="permissions"></a>

### Microsoft permissions — the one real risk

Both parts share one Microsoft sign-in (Email borrows Teams' `microsoftSignIn` service), so the only scopes in play
are Teams' chat scopes, whose directory read is `User.ReadBasic.All`. Reading *another* person's photo binary
(`GET /users/{id}/photo/$value`) has historically needed the broader `User.Read.All`, and photos live in Exchange
Online, so a person without a mailbox 404s and some tenants block it outright. The feature **degrades gracefully** —
anyone whose photo doesn't resolve shows their initials disc, exactly as designed.

**Resolved 2026-12-09 — no broader permission needed.** With a company's own app, the sign-in acquires tokens with
`.default` (`GRANTED_SCOPE` in `parts/teams/src/auth.js`), so the token carries the company app's admin-consented
scopes, not the `CHAT_SCOPES` wish-list. The code itself records that that app **has `User.Read.All`** (the comment
above `GRANTED_SCOPE`), and the photo endpoint accepts `User.Read.All` for reading another user's photo
([Graph docs](https://learn.microsoft.com/graph/api/profilephoto-get)). So the required permission is already in the
token: the build stays on the current sign-in, with **no new scope and no admin-consent prompt**. (Inferred from the
recorded consent state and the docs, not a live token; the definitive check is a live token's `scp` claim. Per-person
404s for people with no mailbox or no photo remain, and fall back to initials.) chirp's own app asks for `CHAT_SCOPES`
by name, so its token has `User.ReadBasic.All` only. Whether other people's photos come with that isn't recorded; one
that doesn't come shows as initials.

## The shape we chose

The parts decided in the playback and here; the rest is the builder's.

- **One small photo helper, copied into each part** — the way `graph.js` was copied rather than shared, because no
  part may require another's code *(my call; the codebase's own precedent for this exact need)*. Given an identity (an
  email address or an AAD id), it returns a local file path: the cached photo, or a generated initials disc when there
  is none. It owns the fetch, the on-disk cache, the miss-marker and the disc generation. Each part keeps **its own
  cache** under its own storage; a person seen in both email and Teams simply caches twice (no de-dup — the design
  already called it optional).
- **Fetch:** `GET /users/{key}/photo/$value` (an email address serves as the user principal for internal people;
  `/me/photo/$value` for the signed-in user). Only a **404 or 403** means "no photo" — that miss is remembered.
  Transient failures (offline, timeout, 429, 5xx — all of which the Graph clients already throw) write **no** marker
  and are retried on a later render *(my call; keeps the anti-goal honest — we remember real misses, not outages)*.
  **One fetch in flight per key** (single-flight): two rows for the same sender rendered together share one request.
- **Cache:** one small image file per key under the part's storage, plus a marker for "no photo", with a TTL so a
  changed photo eventually refreshes *(my call; the TTL value is the builder's)*. A small pixel size (Graph offers
  48/64/96…) keeps it light. The cached photo is **resized and masked into a circle** when stored — the same image
  step the initials discs already need — so the face is round everywhere, including the tiny (~16px) email-list icon
  *(my call; reuses the disc machinery, matches the Outlook look)*. As built, the photo is fetched and kept at Graph's
  default size, up to 256 KB, and the SVG around it clips it to a circle ([Status](#status)).
- **Fallback disc:** one or two initials from the display name on a disc whose color is a deterministic hash of the
  name — the Outlook look. In a webview this can be CSS; for the TreeView it is a generated image, cached like a
  photo.
- **Where faces appear:** list → sender only; open email → from + each to/cc; Teams rows → the row's person (a group
  chat shows its members' faces or the group's icon — the builder's call); conversation → each message sender. This
  matches Outlook.

## Main flows

Render a person, cache hit — the fast path every later render takes:

```
 UI row            photo service            disk cache
   |                    |                       |
   |-- face(key,name)-->|                       |
   |                    |-- look up key ------->|
   |                    |<-- photo.svg path ----|
   |<-- path -----------|                       |
   | draw <img>, round                          |
```

Cache miss — fetch and store, with the failure path that matters most (the person has no photo):

```
 UI row         photo service        disk cache     Graph (user's own tenant)
   |                 |                    |               |
   |-- face(key) --->|                    |               |
   |                 |-- look up key ---->|               |
   |                 |<-- not cached -----|               |
   |<-- initials disc (shown immediately)-|               |   the row never waits
   |                 |-- GET /users/{key}/photo/$value --->|
   |                 | [has photo]        |               |
   |                 |<-- image bytes ---------------------|
   |                 |-- store photo.svg ->|               |
   |                 |-- tell UI to swap the face in       |
   |                 | [no photo: 404/403]|               |
   |                 |<-- 404 -----------------------------|
   |                 |-- store miss-marker >|              |   not retried until the TTL
   |                 | the initials disc stays             |
```

## Left to the builder

All settled in the build: the rulings are in [Status](#status). The numbers, in `faces.js`: a photo, or knowing there is
none, is trusted for 30 days; a photo over 256 KB counts as none; at most 4 are fetched at once. Nothing caps the cache
as a whole.

- Cache location, file format, pixel size, TTL value, and any size cap or LRU.
- The image technique for both the initials disc and the circle-mask on photos (canvas or SVG→PNG), cached per
  initials+color; VS Code's themed icons cannot render arbitrary initials.
- A group-chat row: one face, a small stack, or the group icon.
- Any throttle beyond single-flight-per-key when many new faces fetch at once.
- The "swap the face in once fetched" mechanism per surface — a tree refresh for the list, a webview message for the
  webviews.
- The exact plumbing that threads a chat-list row's member `userId`(s) through `model.chatRow` → the sidebar.

## Status

**Built (1.1.38)** — on branch `people-photos`, from main at `7b1d063e`. Design approved by Sean 2026-12-09
("yes"); the Microsoft photo permission is resolved (the sign-in already carries `User.Read.All`, see
[Microsoft permissions](#permissions)). Built subagent-driven in seven commits, each task reviewed, with a
whole-branch review (verdict: ready to merge; no leak path, no CSP widening, no XSS, `clear()` on every
sign-out/switch). `make test` green across all parts.

The commits:

- `a8dd2614` + `eb0e76e6` — the `faces` helper and its fixes
- `52a27347` — `graph.bytes` for the email part
- `cd15e7ec` — photos on the email list
- `de809059` — photos in the open email
- `46c125f7` — photos on the Teams chat list (the `faces` helper copied into the Teams part)
- `9e82590b` — photos in a Teams conversation
- `363e544b` — final-review fixes (dispose + coalesce the sidebar, skip the own-message avatar, drop dead code)
- the finalize commit (this note, the feature log, and the plan's deletion)

**How the build settled what the design left open** (rulings):

- **The round artifact is an SVG file**, not a raster — no native image library. The initials disc is a colored
  `<circle>` + `<text>`; a photo is a `<clipPath><circle/></clipPath>` wrapping an `<image href="data:…">`. One SVG
  per person serves the TreeView `iconPath` and every webview via `asWebviewUri`, under the strict email CSP, with no
  remote host.
- **Stale-while-revalidate** *(R-swr)*: `uriFor` returns a cached photo of any age while it refetches; it falls back
  to the disc only when a `.none` "no photo" marker is newer than the photo. Avoids a flip-to-initials at the TTL and
  keeps a face if a refresh fails.
- **Transient backoff** *(R-backoff)*: a transient fetch error (offline, timeout, 429, 5xx) writes no marker and is
  retried, but not more than once per ~60s per key, so a render storm can't hammer Graph.
- **Oversize is a remembered miss** *(R-oversize)*: an over-`max` photo — email's `GraphError(413)` or Teams' `TooBig`
  — is classified like a 404/403, not retried. The shared `faces` recognizes both parts' signals.
- **The `faces` helper is copied into each part** (`parts/email/src/faces.js` and `parts/teams/src/faces.js`,
  byte-identical) rather than shared, because no part may require another's code — the `graph.js` precedent. Each part
  keeps its own on-disk cache (email under `~/.cache/agentic-works/copies/email/photos`; Teams under the extension's
  global storage).
- **A group chat row shows no face** (the other-member `userId` keys a 1:1 row; a group is `null`), until 1.1.42
  ([Group chats](#group-chats)); **own messages show no avatar** (the sender name is hidden there too).
- **Repaint on refetch**: a photo replaced at the same path is reloaded by a changing `?v=` token on the icon/`<img>`
  URI; the per-surface refresh on `faces.onChanged` is coalesced (~100ms).

The last commit that still contains the plan (`docs/superpowers/plans/2026-12-09-people-photos.md`, deleted in the
finalize commit that follows) is `cc6a4169` — read it with
`git show cc6a4169:docs/superpowers/plans/2026-12-09-people-photos.md`. Merged locally into main in `8a288533`
(2026-12-09) by the peer `works` session (merge, not squash); no PR. Included in 1.1.38.

**Known limits / waiting on Sean (live checks):** nothing here had been run in a real VS Code window at the merge. Sean
has used it since, and changed how it looks at the real sizes ([Goals](#goals), and below). Worth confirming live: that
coworkers' photos actually resolve against the tenant with the current sign-in (people with no Exchange mailbox or no
photo correctly fall back to initials). The TreeView `iconPath` `?v=` query needs no check now: the email list's tree
is gone.

**A message's photo on its sender line** (2026-12-11). Sean, of a Teams conversation: "the round human pic is not
aligned. it seems to be a little lower than the name row". A message's sender line, in a Teams conversation and in an
open email alike, is a flex row, where the photo's `vertical-align: middle` does nothing, so the name sat at the top
of the photo: a Teams photo's middle (20px) was 4px below the name's in the Ubuntu font and 2.3px in Noto Sans, an
email's (28px) 8px and 6.3px (measured in Chrome under VS Code 1.148's webview styles). Both lines now center their
items (`align-items: center`), within 0.2px. A photo that stands in a line of text as a letter does, in a Teams quote
or an email's To and CC, sits about 1px low, the usual middle; those are unchanged. Built on works3, merged locally
into main in `9f6d5b4c` and included in 1.1.39.

<a id="group-chats"></a>**Group chats** (2026-12-12). Sean, of the Teams sidebar: "there are chats with no pics, can
we show for all of them?" He chose the members' photos *(Sean)*. This replaces the ruling above that a group chat row
shows no face.

- **A group chat's row shows two of the other members**, overlapping in the space one photo takes: two 20px discs in
  the 28px square, the first at the top left, the second over it at the bottom right, ringed in the sidebar's color.
  They are the first two others in the order the chat's name lists them (by display name), so the picture doesn't
  change as people talk *(my call)*. Members without a user id (guests) are skipped; a member without a photo shows
  initials, as everywhere.
- **A group with only one other member shows that one photo**, as a one-to-one does.
- **A meeting chat** (`chatType` `meeting`) **shows a calendar disc** (`parts/teams/media/meeting.svg`), as Teams
  does *(my call)*. It never changes, so it carries no `?v=`.
- **Needs you rows get the same picture** *(my call)*: the record keeps `faces` and `meeting` beside `face`.
- **Teams and Channels rows stay without a picture** *(my call)*.
- **No new requests**: the members already come with the chat list (`$expand=members`), and each photo comes through
  the faces cache, once per person.

In the code: `model.facesOf` and `model.isMeeting` (with `faceOf` now also giving a group's only other member);
`needsYou` carries `faces` and `meeting`; the sidebar host turns them into `faceSrcs` or the calendar's `faceSrc`;
the page's `face()` draws either. Built on works7, merged locally into main in `6a183842` (2026-12-13) and
included in 1.1.42.
