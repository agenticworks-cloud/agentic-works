# chirp

Microsoft Teams chats and channels in VS Code and Cursor. Chats and
channels get a sidebar of their own, and each conversation opens as an
editor tab you can read and type in.

chirp has no AI in it. An agent beside it (Claude Code, the Claude CLI,
or any agent that reads files) can read the conversation in front and
summarize it or draft a reply.

chirp is not made by or affiliated with Microsoft.

- **Sidebar:** chirp's icon in the Activity Bar. A filter box, which
  has the focus when you switch to the sidebar, then **Needs you**, then Chats
  (unread ones in bold, with the number of unread messages, "20+" from
  20 on; a red pulsing `@` on those that mention you: an @mention, or
  someone's reply that quotes one of your messages), then Teams and
  Channels. A click on a chat's number marks the chat read and
  opens nothing. Needs you lists the chats and channels waiting
  on you, and the badge counts them: a one-to-one chat the other person
  spoke last in; a group chat's mention; with the switch off, a group
  chat's new messages; and a mention in a channel post or a reply to one
  (found by searching for your first name, and for messages that mention
  you). A row leaves when you
  answer there, clear it with the button on the row, or have read it and
  it asks nothing of you ([below](#what-chirp-writes-to-disk)); with the switch
  off, a group chat's new messages also leave once you read the chat.
  Clearing or answering a row also ends the bold or the `@` on its line in
  Chats or in Teams and Channels. The
  switch is in the Teams view's `…` menu: **Count Every New Message** and
  **Count Mentions Only** (the setting `teams.needsYou.mentionsOnly`, on
  by default). Each of the other rules has a setting too, on by default:
  `teams.needsYou.oneToOne`, `.groupMentions` and `.channelMentions`. One
  that is off takes its rows out of Needs you, and nothing is marked read
  or cleared; the heading says how many are off. With the @mentions off,
  a mention counts as any new message does where every new message
  counts, and **Count Mentions Only** switches them on again. All four
  are switches in the Rules tab of the AI Agents side bar as well.
  The design: [note 620](../../docs/notes/620-needs-you.teams.md) and
  [note 613](../../docs/notes/613-needs-you.rule-switches.md).
- **Chat tabs:** messages as in Teams, with a message box. Enter sends,
  Shift+Enter adds a new line, and typing `@` offers the chat's members.
  Opening a chat marks it read in Teams, and so do new messages in the
  chat you are in, while the window has focus. A chat that is only on
  screen, beside the tab you are in, stays unread until you click in it.
  A click on its number in the sidebar, or clearing its row in Needs you,
  marks it read in Teams too, if nobody has written since: whoever sent
  the message may then see that you have seen it.
- **Channel tabs:** one card per post, with its last two replies and a
  reply box, and a box at the bottom for a new post.
- **Pasting an image:** a PNG, JPEG, GIF or WebP pasted into any of these
  boxes shows above it and goes with your message, after its text; ×
  takes it out. A message has room for about 3 MB of images, and one too
  large for that is made to fit, except a GIF. Other files can't be sent
  from here ([the design](../../docs/notes/310-teams.design.md#an-image-he-pastes)).
- **What you typed and haven't sent** is still there after a reload of the
  window, or a restart of the extensions. An image has to be pasted again.
- **Reactions:** click a reaction under a message to add yours or take it
  back. Hovering a message, or tapping it on a touch screen, shows six
  quick reactions and **+**, which opens every emoji with a search, your
  recent ones and a skin tone.
- **More options:** ⋯ on a message offers Reply with quote, Copy link
  and, on your own messages, Delete, at once with Undo. Deleting in a
  channel needs a login that is allowed to: chirp's own app isn't (see
  [the design](../../docs/notes/310-teams.design.md)).
- **Its Claude chat:** in Agentic Works, the icon at the foot of a tab,
  the one a new Claude chat would open with, opens the conversation's
  chat, or makes it with its box empty; nothing is sent. The same icon
  is on a chat's, a channel's and a Needs you row of the sidebar when
  you hover it, always on a touch screen: it opens the chat without the
  conversation's tab, and marks nothing read. **Ask** on a message's
  hover bar opens the same chat with a line naming that message in its
  box, for your question. When the chat is open in another window that
  can't share it, the line goes on the clipboard instead
  ([note 224](../../docs/notes/224-tab.open-chat.md)).
- **Images and files:** pasted and attached images show in the message
  (click for full size), and documents as a card with a thumbnail of the
  first page, the name and size. Each has **Download** (to `~/Downloads`),
  and images, text and documents such as PDF and Office files also have
  **Open**; a file whose app could run it is Download only. Attached
  files need a login with file access (a token file whose login has
  `Files.Read.All` or `Sites.Read.All`); with chirp's own sign-in they
  stay links that open in the browser.
- **Jira links:** in Agentic Works, a click on a link to a Jira ticket
  or a Confluence page of the Jira part's site, in a chat, a channel or
  a meeting's invitation, opens it in the Jira part, or in the browser
  when the Jira part can't (Ctrl/Cmd-click still opens the browser). A
  ticket key of a project the Jira part knows is a link to the ticket
  there ([note 411](../../docs/notes/411-jira.links.md)).

## The calendar

chirp shows your Microsoft 365 calendar, and makes a new meeting.

- **Today**, the first section of the sidebar, lists today's meetings in
  time order, with **Join** on an online meeting until it ends. Clicking
  a meeting opens its meeting chat. One without a chat, such as a room
  booked without a Teams link, opens the Calendar tab at its card.
  Folded, the heading shows the next meeting, and hovering it lists
  those still to come. Once nothing is left today it folds by itself;
  opened again, it stays open that day.
- **The Calendar tab**, opened with **Calendar ↗** at Today's right or
  **Teams: Open Calendar**, shows the week or the month, with a Week |
  Month toggle. Weeks start on Sunday, and Saturdays and Sundays are
  red. Hovering a meeting shows a card with its details, **Join** while
  it hasn't ended, **Open chat** when it may have one, and **Open in
  Outlook**. A click on a meeting without a chat keeps its card open,
  with who is invited and the invitation's words, until Escape or a
  click beside it.
- **New meeting**, in that tab's bar, or a click on an empty slot of the
  week, opens a form: a title, a day and times, people, a room and a
  Teams link. It shows who is busy then, and lists the rooms that are
  free first, starting with those you use most. **Send** makes the
  meeting and invites the people and the room; the meeting's card says
  "Waiting for" the room until it accepts. To change or cancel a meeting,
  or to make a repeating one, use Outlook.
  - It needs a sign-in that already has `Calendars.ReadWrite` (a token
    file's or a company app's may). With any other, **New meeting** opens
    Outlook on the web's form instead; chirp never asks for it.
  - The rooms come from the setting `teams.calendar.rooms`: how your
    company's room names start, such as `Room-`. Empty (the default),
    the form has no Room field. The company file can fill it in.
- **Time off**, in that tab's bar or a click on a day's all-day strip,
  asks for days off, or some hours of a day. It is there only when the
  company file names a program for it. The tab then also shows your
  days off, and in red, as weekends are, the holidays of the location
  you pick; hovering over the location lists those still to come.
  **Review** shows what would be requested; **Submit** files it. A day
  off's card has **Cancel request**. While a request waits, Today has a
  line for it; once it is approved, or isn't, you get a desktop
  notification, a badge on the Teams icon and a line at the top of Today,
  which opens that day. A day that wasn't approved stays in the calendar,
  struck out, until you dismiss it. In VS Code in a browser, or a remote
  window, **Time off** opens the company's own page in your browser
  instead, where the company file names one. The design:
  [note 314](../../docs/notes/314-teams.time-off.md).
- Reading needs `Calendars.Read`. With chirp's own app, **Allow calendar** in
  Today asks for it by name, as **Allow mail** asks for mail: the admin
  link never asks your admin for it. A company's own app or a token file
  has it if that login does; otherwise Today says so.
- The setting `teams.calendar.show` (on by default) turns it off: no
  Today section, no tab, no reads, and calendar access never asked for.

## People's status

In a chat of two, the photo has a dot for whether the person is available,
busy, away, offline or out of office; hover over it for the words. They
are beside the name at the top of the chat's tab too.

- It is Microsoft's own status where the sign-in has `Presence.Read.All`.
  With chirp's own app, **Allow** over Chats asks for it. A company's own
  app or a token file has it if that login does.
- Without it, but with calendar access, the dot shows only when a
  person's calendar says busy or out of office. With neither, no dots.
- The setting `teams.status.show` (on by default) turns it off.

The design: [note 331](../../docs/notes/331-people.status.md).

## Reminders

A meeting gets a desktop notification 5 minutes before and at its start, a
badge on the Teams icon, and a dialog at the start, each with Join, Snooze
5m and Dismiss; a bell on each meeting silences it ahead of time. The
setting `teams.calendar.remind` (on by default) turns them off. On a remote
window the desktop notification comes through Agentic Works Audio on the
laptop. What it does, and its limits:
[note 313, Reminders](../../docs/notes/313-teams.calendar.md#reminders-designed-2026-12-18).

The design: [note 313](../../docs/notes/313-teams.calendar.md).

## Signing in

chirp signs in to Microsoft 365 with a **work or school account**.
Personal Microsoft accounts aren't supported. There are three ways to
sign in. The setting `teams.signIn.method` picks one; the default,
`auto`, picks for you.

| Way | `teams.signIn.method` | When to use it |
| --- | --- | --- |
| **The editor's Microsoft sign-in** | `editor` | The default. VS Code or Cursor shows its usual account prompt and keeps your sign-in. |
| **A sign-in code** | `deviceCode` | If the editor's sign-in isn't available. chirp shows a code; you enter it at microsoft.com/devicelogin. chirp keeps the tokens in the editor's secret storage. |
| **An existing token file** | `tokenFile` | If another tool already signs you in to Microsoft Graph and keeps its tokens in a file. Set `teams.signIn.tokenFile` to that file, and chirp reuses that login. |

With `auto`, chirp uses the token file if `teams.signIn.tokenFile` is set;
otherwise the editor's sign-in; otherwise a sign-in code.

During either browser sign-in Microsoft may show **Let's keep your account
secure**, asking you to set up another way to verify. That is Microsoft's own
prompt, not something chirp needs: **Not now** carries on with the sign-in.

### A company's own Microsoft app

By default chirp signs in with its own app, which Microsoft shows as
**chirp, unverified**. A company that lets only its admins approve apps
stops that sign-in at Microsoft's **Need admin approval** page. Either IT
approves chirp (**Copy admin link** gives them Microsoft's approval page
for the app in use), or your company uses an app of its own that it has
already approved. Two settings name it; your IT team provides both:

| Setting | What | Empty |
| --- | --- | --- |
| `teams.signIn.clientId` | the app's Application (client) ID, a GUID | chirp's own app |
| `teams.signIn.tenant` | your Directory (tenant) ID, or a domain such as `contoso.onmicrosoft.com` | `organizations`, any work or school account |

While signed out, the Teams view has a **Use your company's app** section
(collapsed until you open it, or until **Teams: Use a Company Microsoft
App…** or the hint's **Use a company app…** opens it): the Application
(client) ID, the Directory (tenant) ID or domain, and **Save and sign in**
(or Enter). chirp checks both, says inline what is wrong, writes them to
your user settings and signs in again; so does changing either in
Settings. With a company app set, the signed-out view says *Signing in
with your company's app (0123abcd…)*, with **Change** to edit it. Signed
in, the command says to sign out first. A value that is neither an ID nor a domain is ignored, with a
note above the lists. The settings are not used with a token file.

With a company app, chirp asks for exactly what your admins approved for it
(Microsoft's `.default` permission set) rather than its own list, so it never
asks for a permission the app lacks. Channels are tried, and switched off if
the app has no channel permissions.

With a company app, `auto` uses a sign-in code first, which only needs the
app to **allow public client flows**; if it doesn't, chirp tries the
editor's sign-in, which needs the app to accept VS Code's redirect. An
explicit `editor` or `deviceCode` is used as set. Sign-in-code tokens are
kept with the app that got them and never used with another.

Microsoft's "Need admin approval" page appears in the browser, and chirp
can't see it: on the editor's sign-in VS Code keeps waiting until you
click **Cancel**; with a sign-in code, the code runs out or is declined.
So after a sign-in that ends that way, the Teams view says *If Microsoft
said Need admin approval, your company has to approve the app first*,
with **Copy admin link** and **Use a company app…**. It isn't shown before
you have tried to sign in.

- **Commands:** **Teams: Sign In** and **Teams: Sign Out**, also in the
  sidebar's title bar.
- **Signing out** deletes the cached lists and the conversation files
  in `~/.cache/agentic-works/copies/teams` (and `current.teams`), and chirp stays signed out until you sign in again.
  - With a sign-in code, it also deletes chirp's tokens.
  - With the editor's sign-in, the account stays in the editor's Accounts
    menu (remove it there if you want), but chirp stops using it.
  - It never changes a token file.
- **The token file** is JSON with `access_token`, `refresh_token`,
  `client_id`, `tenant_id` and `expires_at` (Unix seconds). chirp
  refreshes it in place, using that file's own `client_id`.

### Permissions, and what your admin may need to approve

chirp asks for these delegated Microsoft Graph permissions in steps, so
chats never wait on channels; the mail step is only for Agentic Works'
Email part:

| Step | Permissions | What they're for | Who can approve |
| --- | --- | --- | --- |
| Signing in | `User.Read`, `Chat.ReadWrite`, `ChatMessage.Send`, `Chat.Create`, `User.ReadBasic.All`, `offline_access` | your profile; reading your chats, sending, marking read; starting a 1:1 with someone found by name; staying signed in | usually you, if your company lets users approve apps |
| **Enable channels** (a button in the sidebar) | `Team.ReadBasic.All`, `Channel.ReadBasic.All`, `ChannelMessage.Read.All`, `ChannelMessage.Send` | your teams and channels, reading and posting in them, channel mentions | `ChannelMessage.Read.All` needs an admin |
| **Allow mail** (the Email view) | `Mail.Read`, `Mail.Send` | reading your mail; sending your replies | usually you |
| **Allow calendar** (Today, in the sidebar) | `Calendars.Read` | reading your calendar ([The calendar](#the-calendar)) | usually you |

- If your company requires an admin to approve chirp, send them this link:
  `https://login.microsoftonline.com/organizations/adminconsent?client_id=5d0faf94-77bc-41c5-8c4f-73bacc2040ff`
  (also under **Copy admin link** in the sidebar).
- **Allow mail** is asked only while Agentic Works' Email part is on:
  with Email off, no request carries mail. It asks for `Mail.Read` and
  `Mail.Send` by name, never `Mail.ReadWrite`, and chirp's app
  registration doesn't list them, so the admin link above never asks
  your admin to approve mail. chirp keeps one token for all its steps,
  so once mail is granted, and while Email is on, **Enable channels**
  and each later sign-in ask for mail again with the rest. If mail isn't
  allowed, chirp shows nothing of its own and keeps its chats and
  channels; the Email view says so. With a company's own app or a token
  file there is no mail step: Email has mail if that login does. The
  design: [note 320](../../docs/notes/320-email.design.md).
- chirp's app is from an unverified publisher. Many companies block
  users from approving such apps, and there even the first step needs an
  admin.
- With a token file, chirp has whatever permissions that tool's login
  has. If channels aren't among them, the sidebar says so.
- chirp doesn't ask for file permissions. Attached files show as previews
  only when a token file's login has `Files.Read.All` or
  `Sites.Read.All`; otherwise they stay links. Pasted images need only
  the chat and channel permissions above.

## What chirp writes to disk

Each open conversation is written as text to `~/.cache/agentic-works/copies/teams/chats/` or
`~/.cache/agentic-works/copies/teams/channels/`, and
`~/.cache/agentic-works/current.teams` is the one most
recently in front (with a `# Brought to the front:` line saying when;
switching Teams off in Agentic Works deletes it). The files are readable only by you. This lets an
agent beside chirp know which conversation you mean by "the chat". What
the secret check's rules find in a message (a key, a token, a password)
is hidden in these files, in Needs you's records and in the chat list's
previews, while the tab shows the real text; an agent can use a hidden
value only through `aw-secret`, once you allow its command. A
conversation's file is deleted when the last tab showing it closes, in
any window ([note 721](../../docs/notes/721-secrets.copies.md)). Where these folders are, and what becomes of an
older version's: [note 131](../../docs/notes/131-folders-under-one-name.md). Set
`teams.agentFiles` to `false` to turn it off; the files are deleted
when you do.

`~/.cache/agentic-works/chat-names.teams` lists the names of your chats,
up to 1000, each with the day of its last message and its id, so an
agent finds a chat by its name at once: Microsoft's API has no search
for it. It holds nothing said in them. It is written two minutes after
a start and again every six hours, and goes at Sign Out, and when
`teams.agentFiles` or Teams is switched off
([note 242](../../docs/notes/242-search.everywhere.md#chat-names)).

Needs you keeps its records in `~/.config/agentic-works/teams/needs/`, one
file for each chat or channel, readable only by you. Every window of every
editor that runs Agentic Works shares them, so a clear shows in all of
them. Sign Out empties the folder; a window still signed in (in another
editor, say) starts it again at its next poll.

In Agentic Works, each Needs you row can have a TL;DR made ahead: one or
two short lines, what waits on you first, which show when you hover the
row, at the end of the conversation's Claude chat, and in its
file. chirp itself runs no model: it reads the conversation's newest
messages and hands the others' messages after your last one, and that
one of yours, their secrets hidden, to the Agents part, which runs a
small one. It does so
while the Agents part is on, and its setting
`agents.needsYouTldr.enabled` too (on by default). One window makes each
TL;DR, after claiming the conversation in
`~/.config/agentic-works/teams/needs/claims/`, which Sign Out empties
with the records. A run for a newer message that doesn't put the row
there, such as a group chat's talk after the @mention that keeps it,
goes at most every 15 minutes, so the TL;DR may be that far behind; and
the Agents part makes at most 100 runs a day, Teams' and Email's
together ([note 610](../../docs/notes/610-needs-you.rules.md)).
`~/.cache/agentic-works/needs-you.teams` lists the rows in Needs you
now, each with its TL;DR, for an agent asked "what needs me?"; it goes
at Sign Out, and when `teams.agentFiles` or that setting is turned off
([note 630](../../docs/notes/630-needs-you.ready-ahead.md)).

With the Agents part's `agents.needsYouFilter.enabled` on too (on by
default), the run that makes a row's TL;DR also says whether the
message that put the row there asks something of you. One it is sure
asks nothing is as if it hadn't come: an earlier message that still
waits for you has the row again, with its own words, and with none the
row leaves Needs you, its count, the badge and `needs-you.teams`. An
earlier one that no run had judged gets a run then, and an ask is judged
once more, with the later message read too, which may have settled it.
The message stays where it is, in its chat or channel, and a newer one
that puts the row there again is judged afresh. In a one-to-one only a
plain thanks or ok goes at once: anything else stays in Needs you until
you have read it, as does a thanks sent with a link or a file, or after
a message you haven't read. A question of theirs keeps a row, whatever
the model says: in a one-to-one, a `?` outside a link in their messages
since your last; for an @mention, in that message. A message that a rule
of your own words says doesn't matter to you goes all the same
([note 612](../../docs/notes/612-needs-you.in-your-own-words.md)).

A row whose message you have read, here or anywhere in Teams, then
leaves Needs you, unless the model says the message asks something of
you, or a question or an earlier message keeps it, as above. A row not
judged yet stays until it is. Teams keeps no read time for a channel, so
a mention there is read when the channel's tab, the one you are in,
shows it: a post, or one of its last two replies
([note 620](../../docs/notes/620-needs-you.teams.md#one-alert-2026-12-23)).

With this setting, the TL;DR's or the Agents part off,
nothing is judged, every row is in Needs you, and reading takes out only
a group chat's new messages; the verdicts kept take their rows out again
when it is back on ([note 610](../../docs/notes/610-needs-you.rules.md)).
Where the Agents part ran the TL;DR on Codex, because the machine has no
Claude, the counts of its verdicts carry `.codex` after the rule:
`teams.<rule>.codex.down.<kind>`, `teams.<rule>.codex.up`
([note 631](../../docs/notes/631-needs-you.on-codex.md)).

Needs you's counts are in `~/.config/agentic-works/teams/counts/`, by
day, for 90 days. They hold no text, name or address, as each count is
a file named by a hash, so Sign Out leaves them. Each row counts under
its rule as `teams.<rule>.<event>`, across windows, one that the model
took out too: the rule is `oneOnOne`, `groupMention`, `channelMention`
or `groupNew`; the event `in` (once a day for its message), `up` or
`down.<kind>` (its verdict, once, on the day it was made),
`cleared.up|fold`, `answered.up|fold`, `read.up|fold` (it left because
you had read it; `fold`: the model had taken it out), or
`unjudged.cap|failed|notRead|noVerdict`.
`teams.firstName.message` and `teams.firstName.chat` count today's
messages by others in group and meeting chats, among those a poll reads
already, that come after your last post and have your first name as a
word but no mention of you: what a looser rule would let in, with no
model run. Nothing shows the counts: they are read by hand, or by an
agent ([note 610](../../docs/notes/610-needs-you.rules.md)).

**Download** on an image or file saves it to `~/Downloads`; **Open** saves
it to a new folder of its own under the system's temp folder
(`agentic-works-files-…`, readable only by you) and opens it there: images and
text in VS Code's own image preview and text editor, and PDF, Word,
Excel, PowerPoint and OpenDocument files (not the older `.doc`, `.xls`
and `.ppt`) with the system's app. A picture's tab expands over the other
editor groups, as a double-click on a tab does; **Close**, at the right of
the tab bar, or the tab's own ×, brings them back; **Full Screen** beside it
fills the screen with the picture, and Esc leaves that. Any other file is Download only,
since its app could run it; [the design](../../docs/notes/310-teams.design.md) has
the list. Both write the file as it arrives, so its size doesn't
matter, and keep it under a `.part` name until it is whole.

## Install from source

```
make install     # links this checkout into VS Code / code-server; reload the window
make test        # offline tests: no network
make package     # a .vsix
```

Setup notes: [docs/notes/312-teams.setup.md](../../docs/notes/312-teams.setup.md).

## Design

What chirp is for and the decisions behind it:
[docs/notes/310-teams.design.md](../../docs/notes/310-teams.design.md), and sign-in in
[docs/notes/311-teams.sign-in.md](../../docs/notes/311-teams.sign-in.md). Needs you and the
badge: [note 620](../../docs/notes/620-needs-you.teams.md). The calendar:
[note 313](../../docs/notes/313-teams.calendar.md).

## License

MIT. The emoji list (`media/emoji-data.js`) comes from Unicode's
`emoji-test.txt` under the Unicode License v3; see `LICENSE`.
