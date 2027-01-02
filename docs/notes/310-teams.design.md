# 310 — Teams: design

What chirp is for, what it does, and how it is built. Written 2026-11-18,
before any code. It is the reference for the first version and is kept up
to date as the plan and build go. Calls marked *(builder's call)* were
made while writing this note, not by Sean; everything else is his.
Sean approved the design, builder's calls included, on 2026-11-18.

## Purpose

chirp shows Microsoft Teams inside VS Code (and Cursor): a Teams sidebar
of chats and channels, and the open conversation as an editor tab. It does
no AI work itself. The agent beside it (Claude Code, or a perch tab) does
the summarizing and replying, using the ms365 MCP server it already has.

The moment it exists for: a Teams thread is moving while Sean is coding.
Today he switches to the Teams PWA, reads the thread, and pastes or
screenshots it into Claude to ask "what are they talking about?" With
chirp the thread is already open in the editor; Claude knows which one,
reads it, and summarizes or replies.

chirp was written as a standalone extension; since 2026-11-23 it is
Agentic Works' Teams part ([note 101](101-agentic-works.md)). It works
without perch; perch is one of the agent panels that can sit on the
right, and got a small change so it reports chirp's open tab (see "How
the agent knows the open conversation").

### Goals

- Teams chats and channels in a sidebar of their own. Unread chats in
  bold; chats and channels that @mention Sean pulse.
- The open chat or channel as an editor tab, readable like Teams, with
  Sean able to type and send from it.
- The agent on the right knows which conversation is in front with no
  per-session setup.
- No second sign-in: chirp uses the ms365 MCP server's saved login.
  (Since 0.2.0 chirp also signs in by itself, and a saved login like that
  one is one way of three: [note 311](311-teams.sign-in.md).)

### Non-goals (first version)

- Calls, meetings, presence, the calendar, files tabs, and app tabs.
  (The calendar came later: [note 313](313-teams.calendar.md); so did
  presence: [note 331](331-people.status.md).)
- Group chats started from chirp, adding people, or editing messages.
  (A 1:1 can be started; see "Starting a 1:1". Deleting messages came
  later; see "More options on a message".)
- Push delivery. chirp polls; a few seconds' delay is accepted.
- Unread state for channels beyond mentions (see "Channels").
- Any AI inside chirp. Summaries and drafted replies come from the agent.
  (Since then a small model, run by the Agents part, makes a TL;DR of
  each conversation in Needs you, [note 630](630-needs-you.ready-ahead.md),
  and says which ask nothing of Sean, [note 610](610-needs-you.rules.md).)
- Desktop notifications or sounds *(builder's call; easy to add later)*.
  (Since 1.1.48 a meeting has desktop notifications:
  [note 313](313-teams.calendar.md#reminders-designed-2026-12-18).)
- Favorites (see "Later: Favorites").

### Anti-goals

- A chat list that disagrees with Teams about chats: a chat chirp shows
  read must be read in Teams too, and the other way round. (Since
  2026-12-23 a chat whose row he clears in Needs you shows read here at
  once, and is marked read in Teams at the poll that follows:
  [note 620](620-needs-you.teams.md#one-alert-2026-12-23), with when it
  can't be. So is one whose number he clicks, since 2026-12-30.)
- Marking something read in Teams that Sean has not actually seen. (A row
  he clears in Needs you, he has dealt with: its chat is marked read if
  nothing newer has come. So has he with a chat whose number he clicks.)
- Ever breaking the ms365 MCP server's login. chirp shares its token file
  and must never leave it corrupt or half-written.
- Hammering Microsoft Graph. chirp backs off when throttled and slows down
  when the window is not focused.
- Sending anything Sean did not send, including a duplicate from a retry.

## What Sean sees

Mockups: `.superpowers/brainstorm/*/content/layout-v2.html`,
`unread-v3.html`, `channel-v4.html` (not committed).

### The chirp sidebar

Two people in outline in the Activity Bar, drawn for chirp: the one behind
is shorter, as in the Teams logo, but there is no T, like VS Code's own
icons (Sean's change, 2026-11-29). It has a badge. Since
[note 620](620-needs-you.teams.md) the badge counts Needs you: the
chats and channels waiting on Sean, one per chat or channel. Its tooltip names them, newest first, at most
three. Until then it counted only mentions of Sean he hadn't read: chats that mention him and are still
unread, and channels that mention him and haven't been opened (Sean's change, 2026-11-18).
Since 1.1.48 the badge also counts the meetings he is being reminded of
([note 313](313-teams.calendar.md#reminders-designed-2026-12-18)), and
since 1.1.50 it leaves out what a small model is sure asks nothing of him
([note 610](610-needs-you.rules.md)).
Clicking it replaces the whole sidebar with chirp, the way Source Control does;
the Explorer icon brings files back.

Top to bottom:

1. A filter box that narrows the sections by name.
2. **Today**: today's meetings, since 1.1.46
   ([note 313](313-teams.calendar.md)).
3. **Needs you**: the chats and channels waiting on Sean, newest first,
   which the badge counts ([note 620](620-needs-you.teams.md)). Since 1.1.50
   a small model takes out those it is sure ask nothing of him, until
   2026-12-31 to a folded line under it, **Not for you**
   ([note 610](610-needs-you.rules.md)).
4. **Chats**: every chat, most recent first. Each row shows the chat's
   photo ([note 330](330-people.photos.md)) and name (its topic, or the
   other people's names when it has none). Its tooltip holds the whole
   last message, up to 1000 characters, the sender's full name
   first. Until 2026-12-11 a second line previewed it, `Sender: start of
   the last message`; Sean then asked "on teams chat sidebar, can we not
   show the last message? just show the pic and name." Needs you's rows
   keep that line.
5. **Teams and Channels**: each team Sean belongs to, expandable to its
   channels.

Row states:

- **Unread** (chats only): name bold and bright, with an
  unread count when it can be computed from loaded messages (otherwise
  bold alone, and since 2026-12-30 "20+"). Since then too, a click on the
  count marks the chat read and opens nothing
  ([note 620](620-needs-you.teams.md#a-visit-clears-the-number-and-so-does-a-click-on-it-2026-12-30)).
- **Read**: normal weight, the name in the theme's ordinary text color
  (gray until 2026-11-19). Channels are always in this state unless they
  mention Sean.
- **Mentions Sean** (chats and channels): a red `@` before the name, and
  the row pulses slowly (to about a third opacity and back over about 2.4
  seconds) until the conversation is opened, or, since 2026-12-23, its
  row in Needs you is cleared or answered
  ([note 620](620-needs-you.teams.md#one-alert-2026-12-23)); a chat's bold
  ends so too. In a Needs you row's
  preview, Sean's name is highlighted. With reduced motion turned on in
  VS Code, the row does not pulse; the `@` and an accent background mark
  it instead *(builder's call)*. Since 1.1.50 someone else's reply that
  quotes one of his messages is a mention too
  ([note 620](620-needs-you.teams.md#a-reply-that-quotes-him-2026-12-20)).

Since 2027-01-01 a chat's, a channel's and a Needs you row has a button
after its name while the pointer is on the row: the icon that a new chat
would open with. It opens the conversation's Claude chat and leaves the
middle as it is. It marks nothing read and highlights no row
([note 224](224-tab.open-chat.md#from-a-row-of-a-side-bar)).

The highlighted row is the chat or channel itself, not a position: it
stays on its chat when the list reorders. It also follows the editor:
whichever chirp tab comes to the front, its row is highlighted.

On a first run, before anything is cached, each section says **Loading
chats…** or **Loading teams…** until its first list arrives. After that,
an empty section says so ("No chats yet", "No teams", or "No matches" while
filtering) instead of staying blank. Later starts show the cached lists at
once.

Because the built-in VS Code tree cannot bold or animate a row, the
sidebar is a webview view. It follows the VS Code theme (the theme's CSS
variables) and works from the keyboard: arrow keys move between rows,
Enter opens, and the filter box can be focused with a key.

### Starting a 1:1

Added 2026-11-19 at Sean's request. When the filter matches no chat in the
list (at least 2 characters typed), the sidebar searches the directory
for people whose name or mail starts with the text: `GET /users` with
`startswith`, 8 results, once typing pauses for 300 ms. It shows them
under **Start a chat with:**.

Picking someone calls `POST /chats` with a `oneOnOne` chat of the two of
you. Graph hands back the existing 1:1 if there is one, history and all;
otherwise it creates an empty one. The chat opens as a tab. It joins the
sidebar list once somebody writes in it (see "Chats nobody wrote in", under
Polling).

- **Permissions:** `User.ReadBasic.All` and `Chat.Create`, both in chirp's
  chat step (311). A login without them gets "chirp can't search people
  with this login." or "chirp can't start chats with this login."
- **Live check, read-only:** a colleague's first name found one person in about 0.16 s.

### A chat tab

Clicking a chat opens it as an editor tab. Since 2026-12-12 the tab is
labelled **Teams**, whatever chat it shows: one chat is open at a time,
and the page's header names it (Sean chose "Kind only"; built on
`tab-titles-by-kind`, merged locally into main in `df060c3c` and
included in 1.1.40).
**After a reload** *(Sean, 2026-12-17: "why do we have 2 teams tabs in
the main window? didn't we say we want only one per kind?")*: VS Code
brings a Teams tab back with no page until it is shown, so opening a chat
didn't close it, and two Teams tabs stood side by side. Opening a chat
now closes those waiting Teams tabs too, all but the new one in front,
and forgets them, as Email's thread tab does (note 320). Unsent text
must not go: each tab's saved entry kept whether its box had typed,
unsent text, and while an entry with no page might hold some, or an open
tab with unsent text stayed, no waiting tab was closed, since all were
labelled **Teams** and which was which couldn't be told. What was typed in
a box didn't outlast a reload here, as an email's draft did, so a tab
shown again after one had no unsent text, whatever its entry kept. Both
have changed since, below. A tab opened again from the saved list closes
nothing, as before. Built on works7 (2026-12-17), merged locally into main
in `5cdf8e9d` and included in 1.1.47. At times the clean-up closed the new
tab itself, so that a click on a chat opened nothing: fixed on 2026-12-23,
on jira-folders, by listing the tabs to close before the new one opens
(note 410, "The ticket tab").

**What he typed comes back (2026-12-24)** *(Sean's "yes" to fixing here
what was fixed in Email; how, my calls, in the build)*. The page kept only
which chat it showed, so a window reload lost what he had typed there.
After VS Code's **Restart Extensions** the tab looked alive and wasn't,
and as he opened the next chat it closed, his text with it. Now the page
keeps, as it changes, what is typed in each box, with the names picked in
it and its quote, and each message that has no answer yet. A tab that
waits is known by its label if there is unsent text in it, so it stays as
others open. After a restart of the extensions the tab comes back by
itself in about a second. All this is as an email's: how, and what it
can't do, is in [note 320](320-email.design.md), "A draft in a waiting
tab" and "After the extensions restart".

- **A message with no answer yet** shows as pending again, and is looked
  for among the 50 newest (*Sending*). If it isn't there it says "Not
  sent", with **Retry**: it is never sent again by itself. Meanwhile its
  tab stays as others open, as one with unsent text does. So does a tab
  with a message that failed, which used to close with it.
- **A reply to a post that isn't loaded** has a card of its own at the
  top, which says which post it is. As older posts load, that post takes
  the card's place among them, and the box he is typing in stays where it
  was on the screen.
- **A quote of a message that isn't loaded** is read from Teams by the
  message's id as the reply is sent. If that message is gone, his says
  "Not sent: the quoted message is gone."
- **An image he had pasted** doesn't come back: its place says to paste it
  again (*An image he pastes*).
- **Sign Out and another account** also close and forget the Teams tabs
  that wait since a reload. One that comes back later, after a Sign Out
  made in another window or with another account's words in it, closes
  too. One left as the extensions restarted stays as it is until someone
  is signed in.
- **Known limits:** one that did go out, with more than 50 newer ones
  since, says "Not sent", and **Retry** then sends it twice. A post of
  his found again that is older than the 20 loaded shows at the end of
  the list until the channel is opened again.
- **Found on the way:** a reply that came in under a post took the cursor
  out of the box he was typing in there. It stays now.

Every chirp tab, chat or channel, carries the Activity Bar's two people
(Sean, 2026-12-01; before, a Teams-like icon in Teams purple). VS Code
doesn't recolor tab icons for the theme, so there are two files, in VS
Code's own icon grey for light and dark themes
(`media/teams-tab-light.svg`, `media/teams-tab-dark.svg`).
Opening a chat that already has a tab focuses that tab.

- Header: chat name and the people in it.
- Messages oldest at the top, newest at the bottom, scrolled to the bottom
  on open. Each shows sender, time, and text, and since 1.1.38 the
  sender's photo ([note 330](330-people.photos.md)). Sean's own messages
  sit on the right with a tinted background, like Teams, and have none.
- Long messages are cut after a few lines with "Show more".
- @mentions are drawn as names in the accent color.
- Reactions show under a message as emoji with counts. Hovering one shows
  who reacted ("Like: Ben Carter, You and 1 more"). Graph gives a
  reaction's user an id but no name, so names come from the chat's members
  and the senders of loaded messages; anyone else is counted.
- **No fill** (Sean, 2026-12-01: "do we really need the background pills?";
  in 1.1.30). A reaction is its emoji and a count in the description color;
  an emoji keeps its own colors. Sean's own stay outlined (see Reacting),
  and a hover shows a faint background rather than the outline, so it never
  looks like his.
- **Reacting** (Sean, 2026-11-25: "the chirp does not have a way to tag with
  reaction", then "full emoji pickers"). A reaction is a button: Sean's own
  are outlined, and a click adds his or takes it back. Hovering a message
  shows a bar of six quick reactions (👍 ❤️ 😆 😮 😢 😡) and **+**, a picker
  with every emoji (Unicode's list up to 15.1, from
  `scripts/emoji-data.js`), a search by name, his recent ones and a skin
  tone; the recent ones and the tone are kept for every tab (globalState).
  - **A tap** (2026-12-14; note 101, *Buttons a finger can
    reach*): a finger can't hover, so a tap on a message shows its bar, with
    **Ask** and **⋯**, as a hover does, until a tap elsewhere; the message
    drawn again keeps it. A mouse's click doesn't: its hover shows the bar.
  - The page shows the change at once; the host calls Graph's
    `setReaction` / `unsetReaction` on the chat message, post or reply, one
    at a time per message, then sends the message as it now is. A refusal
    sends it back unchanged, with a note on the message. A tab never turns
    read-only over a reaction.
  - A reaction Teams stored under its old name (`like`, `heart`…) is taken
    back by that name. A new one must be a single emoji.
- **More options** (Sean, 2026-12-01): **⋯** on the hover bar offers
  Reply with quote, Copy link and, on Sean's own messages, Delete. See
  "More options on a message".
- Images and files show in the message (see "Images and files"). An
  attachment chirp can't read shows as a named link that opens in the
  browser. Clicking such a link also says so in a notification: SharePoint
  downloads files it can't display (like `.html`) instead of showing them,
  and without the note that download goes unnoticed (found 2026-11-23).
- **Jira links** (2026-12-17; [note 411](411-jira.links.md)).
  A plain click on a link in a message to a ticket of the Jira part's
  site, or to a Confluence page of it while the Jira part shows pages,
  opens it in the Jira part, and goes no further than the document, so
  VS Code doesn't open it too. The host asks the Jira part for its site
  and projects (`jay.linkRules`) at its start, 2, 5, 15 and 45 seconds
  after it, every 5 minutes and as a tab comes into view, tells the tabs
  when the answer changes and a tab when it is ready, and asks again at
  the click; the browser gets the link when the Jira part can't open it.
  A ticket key of a project the Jira part knows, in a message's body, is
  a link that opens the ticket; a quote card's text stays text. Channel
  tabs do the same. Built on links-to-jira, merged locally into main in
  `94d6b754` and included in 1.1.46.
- Scrolling to the top loads older messages.
- A message box at the bottom: Enter sends, Shift+Enter adds a newline.
  Since 2026-12-24 an image can be pasted into it (*An image he pastes*).
- **@mentions** (added 2026-11-18, Sean's request):
  - Typing `@` in a chat's message box lists the chat's other members,
    narrowed as you type. ↑/↓ move, Enter or Tab picks, Escape closes;
    clicking a name picks it too.
  - A picked name goes in as `@Full Name`. On send, every picked name
    still in the text becomes a Teams mention (`<at id>` plus the
    `mentions` array), so that person is notified. A Retry carries the
    mentions too.
  - Not in channels yet, and only people already in the chat.
  - The tab checks the chat's members on every poll. Someone added
    later appears in the @ list and the header without reopening it.

**Read state** *(builder's call)*: a chat is marked read in Teams
(`markChatReadForUser`) when its tab is the one Sean is in and the VS Code
window has focus: on open, and again when new messages arrive while that
holds. A tab open in the background, in an unfocused window or, since
2026-12-24, on screen beside the tab he is in, marks nothing read; the chat
stays bold in the sidebar until he goes to it
([note 620](620-needs-you.teams.md#one-to-ones-and-what-counts-as-read-2026-12-24)). Since
2026-12-23 clearing the chat's row in Needs you marks it read too
([note 620](620-needs-you.teams.md#one-alert-2026-12-23)). VS Code can say
for minutes that its window has no focus though it has, so since
2026-12-30 it is enough that the chat's page has the keyboard, or that he
has just opened the chat; and a click on the number of its line marks it
read as well
([note 620](620-needs-you.teams.md#a-visit-clears-the-number-and-so-does-a-click-on-it-2026-12-30)).
VS Code's word is corrected for every part since the same day
([note 150](150-window.in-front-and-keyboard.md)).

Checked live on 2026-11-18: opening the unread "Ana, Kai" chat in chirp
marked it read in Teams.

### A channel tab

Clicking a channel opens it as an editor tab, labelled **Teams** too
*(builder's call)*; its header names it `Team › Channel`.

- One card per post, newest at the bottom: author, time, subject if any,
  and text.
- Under each post, its last two replies; "N more replies" expands the rest.
- Each card has a reply box that replies inside that post's thread.
- Posts and replies have the same **⋯** as chat messages (see "More
  options on a message").
- A box at the bottom of the tab starts a new post.
- Scrolling to the top loads older posts.

Opening a channel clears its mention pulse. Since 2026-12-23 a mention its
tab shows also counts as read in Needs you, whose row then leaves unless
it asks Sean something
([note 620](620-needs-you.teams.md#one-alert-2026-12-23)).

### Images and files

Added 2026-12-03, merged locally into main in 6a07045 and included in 1.1.34.
Pasted images and attached files show in chat and channel
tabs. The same day, after the merge's review, Open was kept to images
and a list of documents, and Download and Open write a file as it
arrives (the user's decision: "fix the 2 things"). The review of that
fix took the older Office formats and `.rtf` off the list, moved text to
the editor, and keeps a file under a `.part` name until it is whole.
That fix was merged locally into main in 02e8d73 and included in 1.1.34.

- **Images**, pasted (Graph hosted content) or attached (an image
  driveItem, or a file named `.png`, `.jpg`, `.gif` or `.webp`), show in
  the message fitted to the chat (at most 320 px high). A click toggles
  full size. Alt text is the image's title.
- **Documents** (any other attachment) show as a card: a thumbnail of the
  first page when Graph has one, else the file's type (`PDF`, `DOCX`…),
  then its name and size.
- Each image and file has **Download**. Download saves to `~/Downloads`
  (made if missing) as the file's name, or `name (1).ext`,
  `name (2).ext`… when taken, and a note offers **Show in folder**.
- **Open** saves to a new folder of its own under the temp folder
  (`agentic-works-files-…`, readable only by you) and opens it:
  - in VS Code's own image preview and text editor (`vscode.openWith`,
    not an editor the user or an extension has set for the type): the
    images that preview shows (`.png`, `.jpg`, `.jpeg`, `.jpe`, `.gif`,
    `.webp`, `.bmp`, `.ico`, `.avif`, `.svg`) and text (`.txt`, `.md`,
    `.csv`, `.log`, `.json`). Nothing in them runs there, whatever app
    the system would pick: a `.csv` would go to Excel, which evaluates
    formulas. If VS Code can't open one, a note says so.
  - a picture's tab expands over the other editor groups, as a
    double-click on its tab does with the installer's setting
    ([note 810](810-install.installer.md)): Sean, 2026-12-24, "can we
    expand the main window as if double click was done on the tab? and
    have close link" *(built on works9, merged locally into main in
    `9974a536` and included in 1.1.58)*. **Close**, at the right of the
    tab bar, closes the picture, brings the groups back and shows the
    chat again; the tab's own × brings them back too. Groups he had
    expanded himself stay so, and ones he brings back while the picture
    is open are left as they are. VS Code has one command for both ways
    and doesn't say which way it is, so the layout's sizes are compared
    before and after (`src/editorArea.js`): one that went the wrong way
    is undone, which can show as a flicker. It has Full Screen too, as
    every picture does ([note 115](115-full-screen.md)). Close isn't on
    the picture itself, as the preview is VS Code's own.
  - with the system's app: PDF, the Word, Excel and PowerPoint files
    that can't hold macros (`.docx`, `.xlsx`, `.pptx`), and OpenDocument
    (`.odt`, `.ods`, `.odp`). Office runs no macros from these, and
    LibreOffice by default runs no unsigned macros in any of them.

  Any other file gets Download only. Its app could run it (a script, an
  installer, a launcher, a web page, an archive, a macro-enabled Office
  file), and anyone in a chat, guests too, can attach one. That includes
  the older `.doc`, `.xls` and `.ppt`, which hold macros under their
  usual names, and `.rtf`, whose embedded objects have long been a way
  to deliver exploits through Word. Files saved here carry no
  "downloaded from the internet" mark, so Office wouldn't open them in
  Protected View or block their macros, and macOS's Gatekeeper wouldn't
  check them. The host judges a file by the name it gets on disk alone,
  which the system goes by, not by the type Graph reports. It refuses
  Open asked for anything else before fetching its content, saying to
  use Download.
- **Writing:** Download and Open write the content to disk as it
  arrives, so a file of any size takes no more memory than a chunk (the
  extension host is shared with the Claude tabs). Until it is whole it is
  a `.name.<random>.part` file beside where it goes (hidden, except on
  Windows). Only then does it take its name, never over a file nor
  through a link put in its place: with a hard link, or on a disk
  without them (such as FAT) by renaming it onto an empty file just made
  under the name. So a download cut off at any point, even by the window
  closing, leaves no part of the file under its real name: at most the
  `.part` file, and on such a disk, cut off between those two steps, the
  empty file. One that fails while the extension host runs leaves
  nothing.
- **Loading:** the page asks for each image or thumbnail when it scrolls
  into view (an IntersectionObserver). The host fetches it with the Graph
  token and answers with a `data:` URI. It keeps answers for the session,
  up to 96 MB, the oldest dropped first (cleared at sign-out), and
  fetches at most 4 at once. The page keeps them too, so a redrawn
  message doesn't ask again.
- **Where they come from:** a pasted image's
  `https://graph.microsoft.com/…/hostedContents/{id}/$value` (needs
  `Chat.Read` or `ChannelMessage.Read.All`). An attached file through
  Graph's shares API: `GET /shares/u!{base64url link}/driveItem` for its
  name, size and type, `…/thumbnails` and `…/content` (needs
  `Files.Read.All` or `Sites.Read.All`). `…/content` redirects to a
  pre-authenticated download, which is followed without the token, as is
  a thumbnail's link.
- **Fallback:** if a fetch fails (401 or 403, offline, no access to the
  file), an attachment stays a link that opens in the browser, and a
  pasted image stays `[image]`. chirp's own sign-in has no file scope and
  doesn't ask for one (the user's decision, 2026-12-03), so there,
  attached files stay links. A token file whose login has file access
  shows them.
- **Limits:** an image over 8 MB shows as a file card. Only PNG, JPEG,
  GIF and WebP become data URIs; SVG never does, since it can carry
  script. Download and Open have no size limit but the disk's.
- **Safety:** the page names an image or file only by its message id and
  index. The host finds it in the message it holds, and fetches only
  hosted-content links on `https://graph.microsoft.com/`, and only https
  attachment links, which go only to the shares API. The token never
  reaches the page. File names are made safe for the disk: no path
  separators or control characters, no invisible format characters (a
  right-to-left override can make `fdp.exe` read as `exe.pdf`; the
  joiners some scripts and emoji need stay, but not at either end), no
  leading dots, at most 120 characters and 200 bytes (most disks allow
  255), cut between characters with the extension (up to 16 characters)
  kept. Making a name safe takes time in proportion to it, so a sender's
  very long one doesn't hold up the extension host. A notification
  shows an attachment's name made safe the same way, which has no `:`,
  so a sender can't name an attachment `[x](command:…)` to put a link
  that runs a command in one.
- **Not yet:** no progress or Cancel for a long Download or Open; no
  "downloaded from the internet" mark on saved files (Windows'
  `Zone.Identifier`, macOS's quarantine); Open doesn't use VS Code's own
  audio and video players; leftover `.part` files aren't swept, and
  Open's temp folders aren't deleted.
- The agent's text file keeps `[image]` and `[image: alt]` for images.

### An image he pastes

Added 2026-12-24 *(Sean: "it seems i cannot paste an image to a team
chat?", then "yes" to what follows; a call of mine since then says so)*.
The box took text alone, and dropped a pasted image without a word.

- **Paste:** an image pasted into a chat's box, the box for a new post or
  a reply's shows as a thumbnail above that box, with × to take it out.
  There can be several.
- **Enter** sends them after the text, in the order he pasted them, or by
  themselves. The message shows them at once, while it is still on its
  way, and keeps them as the page has them once it is sent. An Enter
  pressed while one is still being read waits for it; if that one can't
  be read, nothing is sent *(my call)*.
- **Kinds** *(my call)*: a PNG, a JPEG or a GIF goes as it is, and a WebP
  as a PNG. Anything else is refused with a word under the thumbnails. A
  PDF, say, would need his OneDrive, where Teams keeps such files: a job
  of its own.
- **Text comes first** *(my call)*: a paste with text in it is the text,
  as cells copied from a spreadsheet come with a picture of them. A file
  copied from its folder comes with its name or its path as text, which
  doesn't count. A browser's Copy Image puts no text beside the picture
  (read in Firefox's and Safari's source).
- **Size:** Teams takes 4,194,304 bytes for a whole message, its images in
  base64 included. (Found live: with a PNG of 3.9 MB it answered 400,
  with one of 3.1 MB it took it.) So a message has room for about 3 MB of
  images. One too big for the room the others leave becomes a JPEG: at
  its full size if that fits, else as much smaller as it takes, down to a
  fifth of its width, below which a screenshot can't be read. What was
  transparent in it turns white. A GIF is refused instead, as it would
  stand still *(my calls)*.
- **In Teams** it shows at most 640 wide and 250 high *(my call)*.
- **Nothing goes out twice.** A message whose send got no answer is looked
  for before Retry posts it again (*Sending*). One with images is known
  by its text, by how many images it has, and by the bytes of each: Graph
  gives an image back as it was sent (found live). Going by the text
  alone, Retry would have sent it again each time, as the copy Teams gives
  back says `[image]` where he typed nothing; going by the number of
  images, a second picture sent on its own would pass for the first. If an
  image can't be read back, Retry posts nothing and says so.
- **After a reload** the text is still there and the images aren't: a
  window has room for about 5 MB of what its pages keep, so of an image
  only its size is kept. Its place says "Image not kept: paste it again",
  and Enter waits until he has, or has taken it out. A message that had no
  answer yet is looked for by those sizes; if it isn't there, it can only
  be removed. Going to another tab and back keeps them. An image in a box
  counts as unsent text does (*A chat tab*).
- **The end of the list stays in view** as thumbnails come and go above
  the box, and as an image he sent gets its height. A reply does the same
  now, with an image or without: under the last post, it pushed the box
  he had typed it in out of view.
- **How it goes:** the page reads the paste, makes the image fit
  (`media/pastedImage.js`) and gives the host its bytes with the message.
  The host adds an `<img src="../hostedContents/1/$value">` for each
  after the text, and its bytes beside it in the same request, as
  `hostedContents` (`src/sentImages.js`). It takes no permission that a
  text doesn't. A request is given a second longer for each 50,000
  characters in it, or a large one on a slow line would time out at 30 s
  *(my call)*.
- **Live, on 2026-12-24, with Sean's yes:** a reply with a quote and a PNG
  of 3,104,876 bytes in chirp-test (1.7 s), and one with a quote and a
  JPEG of 42,350 bytes in his chat with himself (1.0 s). Both came back
  from Graph byte for byte. These were sent by the part's own code, not
  from a tab.
- **In VS Code** 1.148 on Linux, with made-up services, an image another
  program had copied and Ctrl+V, in a chat's box and a reply's: sent with
  a word, by itself, and two in one message; one taken out with ×; one of
  15 MB, made to fit; an image file copied from its folder; text with a
  picture of it; a window reload and a restart of the extensions. One of
  19 MB copied in Chrome was there in 0.4 s. In Chrome itself, with a
  stand-in for VS Code: the other kinds too, and the box for a new post.
- **Known limits:** images only, and only by pasting: no drag and drop,
  and no button. Not tried: on a Mac, and a GIF or a WebP sent for real.
  With a picture of 17 MB held by a small GTK 4 program the page hung for
  as long as was watched (36 s). That is taken to be the program's
  hand-over, as Chrome's 19 MB came at once. If Teams ever gave an image
  back re-encoded, a message with one that had gone out would read "Not
  sent", and Retry would send it twice.

Built on branch `teams-paste-image`, from restart-teams-jira at
`6fe92384`, merged locally into main in `e0009afe` and included
in 1.1.58.

## How the agent knows the open conversation

Sean chose two mechanisms, used together.

**Every open tab has a file.** Each chat or channel chirp has open is
mirrored to a plain-text file:

- `~/.cache/agentic-works/copies/teams/chats/<chat name> <short id>.teams`
- `~/.cache/agentic-works/copies/teams/channels/<team> › <channel> <short id>.teams`

The short id (six hex characters of a hash of the Graph id) keeps two same-named
conversations apart. If a chat is renamed, its file is renamed only once
no tab has it open *(builder's call)*. Sean agreed recent messages may be
stored on disk; the directory is created mode 700 and files mode 600.
Since 1.1.42 a file is deleted when the last tab showing it closes, and
secrets in it are hidden ([note 721](721-secrets.copies.md#stays)).

The tab itself is a webview panel, not a text editor, so the file is
chirp's output only: chirp writes it after each poll that brings anything
new, by writing a temp file and renaming it over the old one. Edits to it
are ignored and overwritten.

**A. perch reports chirp's tab.** perch's IDE context came only
from text editors (`src/extension.js`, `ideContext()`), so a chirp tab in
front was invisible to it. perch changed so that when the active tab
belongs to chirp, it reports that conversation's file instead:
`Active file: ~/.cache/agentic-works/copies/teams/chats/Design Team Chat 264dd1.teams`. chirp exposes
the file of the active chirp tab through a command
(`chirp.activeConversationFile`, returning a path or null) that perch
calls as the tabs change; perch must keep working when chirp is not
installed. Built the same day, in what is now the Agents part
(`WEBVIEW_FILES` and `ideContext()` in `parts/agents/src/extension.js`).

**B. The pointer file.** chirp keeps `~/.cache/agentic-works/current.teams` as a copy of
the file for the chirp tab most recently in front (rewritten whenever
that conversation's file is, and when another chirp tab comes to the
front). The copy carries a time line, `# Brought to the front: 2026-12-02T22:03:05Z`
(UTC), after its header lines, so an agent holding several "current" copies (Jira, Repos, Teams) takes the
latest. It is stamped when a conversation is brought to the front: loaded in the active tab, with the window focused
or the conversation picked by Sean (he opened it, or made its tab active before it had loaded); its tab made active;
or the window getting its focus back with its tab active. A tab restored behind another, or in a window that reports
no focus, isn't brought to the front by its load, and a rewrite for new messages keeps the time *(my call, from the
final review: every load of the tab last opened had stamped the copy, and the focus coming back hadn't)*. A copy
written by an older version has no line; a rewrite keeps none, and the next time its conversation is brought to front
stamps one *(my call)*. Switching Teams off in Agentic Works deletes the copy, once the tabs have closed *(my call)*;
a window closing keeps it. It stays pointing at the last conversation after Sean clicks into a code file, so "what
are they talking about?" still means the chat he just read. Agentic Works' own skill, `agentic-works-items`, tells
Claude and Codex where the copy is ([note 250](250-skills.agent-instructions.md)). For Cursor's
own agent, or Claude Code without Agentic Works, a line in its rules or in `~/.claude/CLAUDE.md` does, as note 312
(step 3) says; chirp never writes it *(my call, from the final review: this said a line in Sean's
`~/.claude/CLAUDE.md` was how Claude found the chat)*.

### The file format

Plain text, so the agent can read it directly:

```
# Teams chat: Design Team Chat
# chat id: 19:7e2a91f04b6d4e8fa1b5d9e0f6a2b4d8@thread.v2
# members: Sean Ahn, Jordan Lee, Priya Shah, Omar Haddad, Mia Torres, Lena Park
# Written by chirp; mirrors the latest messages. Older messages, and replies:
# use a Microsoft Graph tool (for example a Microsoft 365 MCP server) with the chat id above.

[2026-11-17 14:19] Jordan Lee (id 1794953943369):
  @Omar @Mia @Sean are you all ok to have a meeting about the Testing framework at 5 pm PT today?

[2026-11-17 14:32] Sean Ahn (id 1794954742774):
  @Jordan I'm out, so I can't make the 5 pm today. Go ahead without me.
```

A channel file has the team id and channel id in its header, each post
with its id, and its replies indented beneath it. The header says to use
a Microsoft Graph tool with those ids for older posts, and for replies.

The file holds the messages chirp has loaded, up to a cap (the builder's
call: 300). The header can hold more since: the conversation's TL;DR
([note 630](630-needs-you.ready-ahead.md)), and how to use a secret the
copy hides ([note 721](721-secrets.copies.md)).

## Signing in: sharing the ms365 MCP server's login

This was chirp's only way in at first. Since 0.2.0 it is one of three,
used with the token file that `teams.signIn.tokenFile` names
([note 311](311-teams.sign-in.md)).

The ms365 MCP server (`~/.local/bin/ms365-mcp`, a Zig binary; its source
was not found locally) keeps its login in `~/.ms365-zig-mcp-token.json`:
`access_token`, `refresh_token`, `client_id`, `tenant_id`, `expires_at`
(Unix seconds). Its sign-in is a public client: the refresh request it
sends has no client secret. Its access token's scopes (checked
2026-11-18) include `Chat.ReadWrite`, `ChatMessage.Send`,
`ChannelMessage.Read.All`, `ChannelMessage.Send`,
`ChannelMessage.ReadWrite`, `Team.ReadBasic.All` and
`Channel.ReadBasic.All`. It has no `Channel.Create` or `Team.Create`.

chirp:

1. Rereads the file before each Graph request.
2. If the access token expires within a minute, refreshes it at
   `https://login.microsoftonline.com/<tenant_id>/oauth2/v2.0/token`
   (grant `refresh_token`, the same client id and scopes), then rereads
   the file: if another process stored a token that expires later, chirp
   uses that and discards its own; otherwise it writes its new tokens in
   the same format (temp file plus rename, mode 600). A refresh token that
   was just rotated stays usable for a while on Microsoft's side, so an
   occasional overlap with the MCP server is harmless.
3. On a Graph 401 with a token that still looks valid, refreshes once and
   retries once.
4. Never starts a sign-in itself. If there is no file, or the token
   endpoint refuses the refresh (`invalid_grant`, or any 400 or 401),
   chirp shows "Sign in with the tool that keeps `<file>`" in the sidebar
   and stops polling until a read of the file succeeds: it watches the
   file and also tries it every 5 s, and Refresh tries it at once. In
   Agentic Works the sidebar's Sign In can run that tool's own sign-in
   ([note 110](110-connections.md#design-shared)).
5. On a network error during refresh, it keeps the old file, shows
   "Offline, retrying", and retries with backoff.

**Channel access, verified.** An earlier reading of the token missed
`ChannelMessage.Read.All` and `ChannelMessage.Send`; the decoded token has
both. Sean's test channel is **chirp-test**, a private channel with only
Sean in it, in team Product Team (team id
`11111111-2222-4333-8444-555555555555`, channel id
`19:Xq7TfGkL2mPz9RbW4nVhJ8sYd5KwA6uE1oNiBtF2xy0@thread.tacv2`). Checked on
2026-11-18:

- Reading works there and in other channels.
- With Sean's go, chirp's sender posted "chirp test post" and replied
  "chirp test reply" to it. Each went out once.

Live tests that post use chirp-test only. If a channel ever refuses
posting (403), its tab turns read-only, with the reply boxes disabled and
the reason shown.

## Polling and mentions

| What | How often (window focused) | Graph call (v1.0) |
| --- | --- | --- |
| Chat list | 30 s | `/me/chats?$expand=lastMessagePreview,members&$orderby=lastMessagePreview/createdDateTime desc`; each chat's `viewpoint.lastMessageReadDateTime` decides unread |
| Chat mentions | with the chat list | for each chat whose last message changed since the last poll, fetch its new messages and check `mentions` for Sean's user id, or for a quote of one of his messages |
| Channel mentions | 60 s | two searches, `POST /search/query` with entity type `chatMessage`: recent messages with Sean's first name (`"Sean"`), and `IsMentioned:true` (an experiment, see *Channel mentions: the first name, replies and the IsMentioned search*); each channel hit is fetched once (not his own) and kept only if its `mentions` include Sean's user id or it quotes one of his messages; a hit Graph has no post for is a reply, fetched through its thread's root from the hit's link, else found among the replies of the channel's 20 newest posts |
| Needs you ([note 620](620-needs-you.teams.md)) | with the chat list, and with channel mentions | the chat poll also reads the 20 newest messages (`/chats/{id}/messages?$top=20`), within the look-back, of each group chat whose last message changed since it was last judged (and of a one-to-one whose last message isn't a person's), and of each chat whose last message was deleted while its record still held that message; the channel pass reads, for each channel row, the mention's message, its thread's replies and the channel's posts (`/teams/{t}/channels/{c}/messages/{id}`, `…/messages/{post}/replies`, `…/messages?$expand=replies`) |
| Teams and channels list | on start and every 30 min | `/me/joinedTeams`, `/teams/{id}/channels` |
| Open chat tab | 5 s | `/chats/{id}/messages`, the 50 newest messages |
| Open channel tab | 5 s | `/teams/{t}/channels/{c}/messages?$expand=replies`, the 20 newest posts |

The chat list is the **50 most recently active chats**, by Sean's choice (2026-11-18). A full list was tried: every chat, merged and refreshed every 30 minutes, with chats nobody wrote in left out. It brought in hundreds of old and meeting chats he didn't recognize, and he preferred the short list. That version is on the local branch `all-chats`. An older chat comes back to the top as soon as someone writes in it.

**More chats…** *(Sean, 2026-12-14)*: while Graph has more chats after those loaded, a **More chats…** row closes the
Chats section. A click loads the next 50 (through Graph's `@odata.nextLink`), and the row reads **Loading more chats…**
until they come. Every poll then reads every page loaded, one call each, so older chats stay current; a chat Graph
lists on two pages counts once. The filter searches only the chats loaded, so the row stays while filtering. A window
reload or a sign-out goes back to 50 *(my call)*.

**Chats nobody wrote in** *(Sean, 2026-12-14)*: Teams doesn't list a chat until somebody writes in it, and Chats
doesn't either. Picking someone under **Start a chat with:** makes the 1:1 (`POST /chats`), and Graph lists it with a
system event as its last message (seen live: a 1:1 opened by mistake, never written in, showed in Chats and not in
Teams). So each chat whose last message is a system event (`messageType` not `message`, or a body of
`<systemEventMessage/>` from nobody) is read once, its 20 newest messages, with the poll's other reads, and again only
when its last message changes. The chat is hidden when none of those messages was written by anybody (a person or an
app, deleted since or not) and none is a call (`eventDetail` of a call type: Teams lists a chat that only had a call).
A group chat whose last event (people added) came after talk stays. Until its read, it shows; the finding is kept with
the cached list, so a start draws Chats without it. *(my call: 20 messages, as Needs you reads)* More chats… and
this were built on `works6` and merged locally into main in `df59e9a2` (2026-12-14) and included in 1.1.43.

- With the window not focused, every interval is about four times longer.
- Sean's user id comes from `/me`, fetched once at start.
- On HTTP 429 or 503 chirp waits the `Retry-After` time (or backs off
  exponentially) and shows a small "Teams is throttling, retrying" note.
- Search results can trail live messages by a minute or more, so a channel
  mention may take a few minutes to start pulsing; Sean accepted this.
  Mentions of the whole team or channel are likely missed, since they do
  not name him (the `IsMentioned` search may find them; unknown yet).
- What the build found about search (2026-11-18):
  - Results come newest first, so a new mention lands near the top of the
    25.
  - Sorting is refused (400), and KQL filters such as `mentions:` match
    nothing. *(2026-12-22: Microsoft's page on searching Teams messages
    lists `mentions:<user id without hyphens>`, `IsMentioned:true`,
    `from:`, `sent>` and `hasAttachment:`; the November try may have used
    another form. Hence the `IsMentioned:true` search beside the name.)*
  - Channel hits carry `channelIdentity` with a team and channel id; chat
    hits carry an empty one.
  - A hit has no `replyToId`, so a hit that is a reply can't be fetched as
    a post (404). *(Until 2026-12-22 it was then set aside; now it is
    fetched through its thread's root, see below.)*
  - In two days there were no channel hits for Sean's name, so the
    channel-mention path hadn't been seen working on real data.
- What the live data showed on 2026-12-21 (see *Channel mentions: the
  first name, replies and the IsMentioned search*): the phrase `"Sean
  Ahn"` matches the body and the sender's name, not a mention's full name,
  so a mention Teams shortened to `@Sean` was never a hit, while his own
  replies in the same thread were (by sender), fetched as posts, 404, and
  set aside.
- Graph refuses `$expand=replies` on a single channel message. A post's
  replies come from `/messages/{id}/replies`.
- The last chat list, teams list and Sean's profile are kept in the
  extension's global state and shown at once after a reload, because
  `/me/chats` takes about 3.6 s for 40 chats. The first poll replaces
  them. Mention checks run after the list shows, four at a time.
- Channels keep no unread state: there is no per-channel activity call in
  Graph v1.0, and polling every channel is the hammering the anti-goals
  rule out.

## Sending

- Chat: `POST /chats/{id}/messages`, the typed text escaped as HTML.
- New channel post: `POST /teams/{t}/channels/{c}/messages`.
- Channel reply: `POST /teams/{t}/channels/{c}/messages/{id}/replies`.

A sent message shows at once in a pending style. When the POST returns,
the pending message is replaced by the returned message; the next poll
finds it already there.

On failure *(builder's call)*:

- **A clear refusal** (4xx other than 429): the message stays with the
  error and a Retry button.
- **429 or 503**: chirp waits `Retry-After` and resends by itself, once,
  as [Microsoft says to](https://learn.microsoft.com/en-us/graph/errors);
  after a 503 it looks for the message first (below).
  Since 2026-12-23, only when that is a minute or less, as in Email. Asked
  for longer, the message says so at once, with Retry: "Not sent: Microsoft
  is busy. Try again in 5 minutes." Pressed too early, Retry says the
  minutes left; pressed in the last one, it waits and sends. "Not sent" is
  for a message that Microsoft refused at every try (a 4xx). One that may
  have gone out, after a 503 or a try without an answer, says "May not have
  gone out: Microsoft is busy. Try again in 5 minutes." *(My calls: it sat
  pending for as long as Microsoft asked, and a reload lost it. The
  sign-in's own 429 can ask for minutes, and is waited out here too since
  then:
  [note 311](311-teams.sign-in.md#an-answer-that-isnt-about-the-sign-in-keeps-it-2026-12-23).)*
  Since 2026-12-26 a second 429 or 503 that asks for no more than a minute
  says the same, with "in a minute". It gave the answer's own words, such
  as "Service unavailable", which don't say whether the message went *(my
  call)*.
- **A timeout or network error**: whether it posted is unknown, so before
  offering Retry, chirp fetches the latest messages and looks for one from
  Sean with the same text sent after the attempt. If found, it uses that
  and does not resend. Since 2026-12-23 that look waits out a 429 or 503 of
  a minute or less too. Since 2026-12-24 it goes through the 50 newest (20
  before), as a message looked for after a reload or a restart of the
  extensions may be older (*A chat tab*). One with images must have the
  same images too (*An image he pastes*).
- **After a 503 it looks first** *(2026-12-26, my calls)*. A 429 does
  nothing with the message. A 503 can come from a server in front of
  Teams that never heard how it ended, with the message in the chat by
  then. chirp posted it again all the same, so it could go out twice. Now,
  once the wait is over, it looks for the message as after a timeout.
  - Found: that is the one, and nothing is posted.
  - Not there: it is posted once more. After a second 503 it is looked for
    again, before the message says that it may not have gone out.
  - Teams can't be asked: nothing is posted, and it says "Not sent (could
    not check whether the first try went out)", with Retry.
- **It has 5 s to show before it is looked for** *(2026-12-26, my calls)*,
  after a 503, another 5xx, a timeout and a lost connection alike. It was
  looked for at once, so one that Teams had taken, and didn't show yet,
  said "Not sent", and a quick Retry posted it again.
  - A message that fails says so those 5 s later. By then Retry can look
    at once, and does. One whose 503 asks for more than a minute has its
    5 s too, though it isn't looked for.
  - After a reload, or a restart of the extensions, it has what is left of
    the 5 s since he sent it.
  - An answer cut off while it is read counts as a lost connection. The
    message said "terminated", and wasn't looked for.
- **The same words sent twice within seconds** *(2026-12-26, my call)*. The
  look for the second could find the first. If Teams hadn't taken the
  second, it was gone without a word. What the tab holds as a message's
  first try begins isn't that message.
- **The look goes by Teams' own time** *(2026-12-26, my call)*. "Sent after
  the attempt" was by this computer's clock. More than 5 s ahead of
  Teams', it didn't find a message that had gone out, and Retry sent it
  twice; well behind, it took the same words sent a while before for this
  one, and said it was sent. Teams' time is now read from the `Date` of
  its answers (`src/serverClock.js`; the same file is in the Jira part,
  [note 621](621-needs-you.jira.md#checking-my-calls), and the Email part,
  [note 320](320-email.design.md#whose-time-it-is)). Measured that day
  against a clock that was right, this `Date` was some 0.8 s behind, so
  Teams' time can be read a second or so early. That does no harm, as the
  look takes in the 5 s before the attempt too.
- **Known limits:**
  - One that Teams shows only more than 5 s after its answer would still
    go twice *(not seen; how long it can take isn't known)*.
  - Of the same words sent twice within seconds, each with a 503, Teams
    may take only one. Both are then taken for that one.
  - This computer's clock changed within seconds of a send without a
    clear answer, or between a send and a reload: the look then goes by a
    wrong time, so the message can still go twice, or an older one with
    the same words pass for it.

These were built on the branch `sent-once`, from local main at `6a2f62f6`, merged locally into main in `7e823361` and
included in 1.1.60.

## More options on a message

Added 2026-12-01 at Sean's request: "ms teams, on more on the tooltip on
each message has a lot more options including delete. can we add some of
them to teams part?" The last time he had switched to Teams, it was to
delete a message. From Teams' **More options** menu he chose **Delete**,
**Reply with quote** and **Copy link**, in chats and in channels, with
Delete done "the same" as Teams: at once, with Undo. He approved the
mockups (`.superpowers/brainstorm/*/content/actions.html`, not
committed) on 2026-12-01. Where a mockup showed a guess of mine rather
than his choice, this section says so.

Status: Sean approved this section, builder's calls included, on
2026-12-01. It was built the same day on the branch `works3`. **Built,
and released in 1.1.26; its plan is deleted, and was last in 73be946.**
There is no PR: the works session merged works3 into main (4131a77). The
calls made while planning are marked *(planning call)*, and those made
during the build *(build call)*. The live checks of a quote into a chat
and of a delete through chirp's own calls (see "Still to check") weren't
run before the merge. On 2026-12-01 Sean chose to merge without them and
to check them himself once the code is released.

### What Sean sees

- **⋯ (More options)** is the last button on a message's hover bar,
  after **+** and, since 1.1.38, **Ask**
  ([note 224](224-tab.open-chat.md#a-messages-ask)). It's on every chat
  message and on every channel post and reply. It opens a small menu
  under it (above it when there's no room), kept inside the window like
  the emoji picker. The menu has **Reply with
  quote**, **Copy link** and, on Sean's own messages only, **Delete** in
  the error color. ↑/↓ move, Enter picks, and Escape, a click elsewhere or
  scrolling closes it. Pending and deleted messages have no hover bar, so
  no ⋯. (⋯ at the end of the bar, and only these three items: my guesses
  in the mockups.)
  - The menu opens with its first usable item selected. ↑/↓ skip a
    dimmed item and wrap around, and while the menu is open the keys go
    to it. The menu and the emoji picker close each other. It is 200 px
    wide with 28 px rows, placed by the picker's rule *(planning call)*.
  - Reply with quote is in the menu only when the box it would use can
    send *(planning call)*, and Copy link only when the message has a
    link (see "Copy link"). With nothing to offer, ⋯ opens nothing
    *(planning call)*.
  - A message just sent from the tab has ⋯ at once: a new channel post
    shows as a card, and a new reply sits in its post's card *(planning
    call; in v1 the page drew a new post as a plain message and a new
    reply without its post, so a reaction on it went nowhere)*.
- **Delete** happens at once, without asking, as in Teams. The message
  keeps its sender and time. Its text becomes *This message has been
  deleted.* with an **Undo** link, and Undo puts it back as it was. Every
  deleted message of Sean's shows Undo, however old, as in Teams
  *(builder's call: no time limit on Graph's undo was found)*.
- **Other people's deleted messages** show the same line, without Undo.
  In v1 they vanished from the tab (my guess in the mockups). A deleted
  message shows no reactions, attachments, subject or hover bar, and no
  quote or Edited mark either *(planning call)*.
  Deleted messages that kept no sender, such as the many in old
  channels, stay hidden as before (see "Which deleted messages show").
- **A deleted channel post** keeps its card, its replies and its reply
  box, as in Teams (my guess in the mockups).
- **Reply with quote** puts a quote card above the message box. In a
  chat that's the box at the bottom. In a channel it's the reply box of
  the post the message belongs to: the post itself, or the post a reply
  is under.
  - The card shows the quoted message's sender, its time and the start of
    its text (plain, on one line, cut to 120 characters *(planning
    call)*; "on one line" means its line breaks are joined, and it
    wraps), with **×** to drop the quote. Its title is `Remove quote`
    *(planning call)*. The box gets the focus.
  - Quoting another message replaces the card *(builder's call)*.
  - Enter sends the text with the quote. A quote can't go out without
    text, just as an empty message can't *(builder's call)*; Enter with
    no text leaves the card in place *(planning call)*.
  - The pending message shows the card, and so does the sent one. A
    Retry sends the quote again.
- **Quotes other people send** show as the same card above their text.
  In v1 the tab dropped the quote and showed only the text (my guess in
  the mockups).
  - A card in a message shows all its text, wrapped, however narrow the
    tab: it is at most 120 characters, and a cut at two lines ending in
    "…" hid the end (Sean, 2026-12-05). A 📷 in it is Teams' own mark for
    an image in the quoted message, plain text, not a link.
  - A click on a card in a message goes to the quoted message, as in
    Teams: the tab scrolls to it and outlines it a moment. A card offers
    this (pointer, `Go to the quoted message`) only while the tab has
    that message; a quote of one it hasn't loaded does nothing *(my
    call)*. Both were built on works2 and merged locally into main in
    6f59d1a (2026-12-05) and included in 1.1.38.
- **Copy link** copies Teams' own link to the message, which shows the
  message in Teams when opened. "Link copied" shows beside the message for
  about two seconds (my guess in the mockups): in its top line, beside
  the time, for 2 s *(planning call)*.
- **Refusals** come back as a note on the message, as they do for
  reactions, and stay 8 s as those do *(planning call)*. Under a login that can't delete channel messages (see
  "Permissions" below), Delete in a channel says "chirp can't delete
  channel messages with this login." *(builder's call: worded like chirp's
  other refusals; the mockup said "The Teams part can't…")*.

Left out *(builder's call)*:

- editing;
- Teams' other menu items (forward, pin, save, mark unread, translate,
  turn off notifications…);
- deleting other people's messages, which Teams allows a team's owners;
- a question before deleting;
- jumping to the quoted message when its card is clicked (built since,
  on 2026-12-05: above);
- quotes in a channel's new-post box.

### Delete and Undo

The page shows the change at once and tells the host, which calls Graph:

| Message | Delete | Undo |
| --- | --- | --- |
| Chat message | `POST /users/{Sean's id}/chats/{chatId}/messages/{id}/softDelete` | the same path, ending in `undoSoftDelete` |
| Channel post | `POST /teams/{t}/channels/{c}/messages/{id}/softDelete` | the same path, ending in `undoSoftDelete` |
| Channel reply | `POST /teams/{t}/channels/{c}/messages/{postId}/replies/{id}/softDelete` | the same path, ending in `undoSoftDelete` |

- Delete and Undo run one at a time per message, as reactions do. An Undo
  clicked while the delete is still under way waits for it. If that
  delete is then refused, the waiting Undo is dropped, since nothing was
  deleted. If the delete's outcome is unknown, the Undo still goes.
- The host acts only on what it holds. Delete goes ahead only for a
  message of Sean's that isn't deleted, and never from a tab whose Delete
  is off. Undo goes ahead only for a message of Sean's that it holds
  deleted, or whose last change had an unknown outcome. Anything else the
  page asks is not sent to Teams *(planning call)*. Instead the page gets
  the message back as the host holds it, so its quick look doesn't stay.
  A Delete asked while Delete is off also gets the note "chirp can't
  delete channel messages with this login." *(build call)*.
- After a delete, the host marks the message deleted in what it holds,
  with the time Graph's 204 came back until a poll brings Graph's own
  copy *(planning call)*. It rewrites the conversation's file, and sends
  the page the message as it now is.
- After an Undo, the host fetches the message again (a `GET` of the chat
  message, the post or the reply). It keeps that copy, rewrites the file
  and sends the message to the page. Until then the line reads
  "Restoring…" *(builder's call)*.
  - If the fetch fails, or Graph still says the message is deleted, chirp
    uses the copy it held before the delete, if it has one: its copy
    from just before its own delete *(planning call)*.
  - Otherwise "Restoring…" stays until a poll brings the message back,
    for at most the 30 s hold below. After that the message shows as
    Teams has it, with Undo again if it's still deleted *(planning
    call)*.
- For a few seconds after a change, Graph can answer a poll with the
  message as it was before; this was seen with reactions. So the change
  is held over polled answers that don't show it yet, for up to 30 s, the
  way `keepMyReactions` holds reactions.
  - A deleted message stays deleted, and a restored one stays restored.
  - Each change replaces the message's earlier hold, so the hold from a
    delete can't undo an Undo that follows it.
- A poll reads only the newest messages, so it doesn't bring a message
  loaded with older ones, or a reply under an older post. When such a
  message's last change had an unknown outcome, or its restore's 30 s
  hold has run out, the next poll fetches it. Teams' copy replaces the
  one held. A 404 counts as deleted, since Graph answers a deleted reply
  fetched alone with 404. A timeout, a network error, a 429 or a 5xx
  leaves it for the next poll to fetch again. Any other failure leaves
  the held copy. Once settled, the page gets the message, without
  "Restoring…" *(build call)*.

- **Reactions** *(build call, found in the final review)*: a reaction's
  answer builds on the message as the tab holds it when the answer
  comes. So a late answer can't redraw a just-deleted message as not
  deleted, or drop a reply a poll brought meanwhile. A reaction answered
  after its tab closed posts nothing and writes no file. Without that,
  signing out while a reaction was on its way could bring a removed
  conversation file back.

Failures *(builder's call)*:

- **403 in a channel:** the message comes back as it was, with "chirp
  can't delete channel messages with this login." From then on, that
  tab's Delete is dimmed until the tab is closed, with that reason as its
  tooltip. This is how a refused post already turns a channel tab
  read-only.
- **403 in a chat, or any other 4xx:** the message comes back as it was,
  with "Teams refused the delete (<status>)."
- **429 or 503:** chirp waits `Retry-After` (5 s if Graph doesn't say)
  and tries once more. It needs no look after a 503, as a message does:
  deleting or restoring twice is harmless.
  If the second try fails too, a 4xx is a refusal as above (two
  429s read "Teams refused the delete (429).") and anything else is an
  unknown outcome *(planning call)*. Since 2026-12-23 a wait of over a
  minute isn't made: the first answer decides *(my call, as sending)*.
- **A timeout, a network error or another 5xx:** the outcome is unknown.
  The deleted look stays, with the note "Teams didn't answer. The next
  check will show whether it went through." *(planning call: the words)*.
  The 30 s
  hold is dropped. The next poll sends the page the message as Teams has
  it, even if that matches chirp's own copy.
- **Undo** fails the same ways:
  - A refusal leaves the message deleted, with "Teams refused to restore
    it (<status>)."
  - A 429 or 503 is tried once more.
  - An unknown outcome leaves "Restoring…" in place until the next poll,
    with the same note *(planning call)*.

**Which deleted messages show.** In v1, chirp dropped deleted messages
when it loaded a tab, when it loaded older messages, and from a post's
replies, and a poll removed a message once it was deleted. (See the two
v1 rulings, "Files skip some messages" and "Deleted messages", which
this changes.)

Now a deleted message shows, marked, when someone deleted it, which
means Graph still gives its sender. A deleted post shows too if any of
its replies isn't deleted, so the thread keeps its place; its line has
no name if it has no sender. Other deleted messages stay hidden, as
before *(builder's call, from the counts below)*. System events are
still left out. A post's replies come out oldest first after this rule
*(planning call)*.

- Graph lists a deleted message with `deletedDateTime` set, an empty
  body, and no attachments or reactions. A deleted post comes with its
  replies (26 seen).
- Messages people delete keep their sender. All 10 deleted messages in
  Sean's 20 most recent chats did (all ten were his), and so did both
  test messages.
- Old channels are full of deleted messages that kept nothing.
  - In 21 of the 40 channels checked, every one of the 20 newest posts
    was deleted. 226 of those 230 posts had no sender, and neither did
    any of the 64 deleted replies.
  - They were deleted between 250 days and 6 years ago, most with a
    deletion time equal to their posting time.
  - Shown, they would fill those channels with empty lines.
- If a deleted copy from a poll has no sender, chirp keeps the sender
  from the copy it already held. So a message deleted while its tab is
  open always shows *(builder's call)*. More generally, a message the tab
  already holds always stays. The rule above decides only for messages
  the tab doesn't hold yet: when it loads, when it loads older messages,
  and when a poll brings a new one *(planning call)*.

**The sidebar** *(builder's call)*: when Graph marks a chat's last
message deleted (`lastMessagePreview.isDeleted`), the chat's preview reads
"You: This message has been deleted." (or the sender's first name and the
same text) instead of an empty line. Its tooltip says the same, with the
full name *(planning call)*. Since the chat list shows no preview line
(2026-12-11), only the tooltip says it there.

### Reply with quote

**What's sent.** The page sends the host the text, the quoted message's
id and, for a channel reply, the post's id. The host checks the quote
against the message it already holds, never against what the page says.
If chirp no longer holds the quoted message, or holds it deleted, when
Enter is pressed, nothing is sent. The pending message shows "Not sent:
the quoted message is gone." without Retry *(builder's call: chirp never
sends something other than what Sean wrote)*. A `quoteId` that is
present but not a non-empty string counts as gone too: nothing is sent,
and the page gets the same note *(build call)*. In a channel, chirp looks
for the quoted message only in the post the reply goes to: the post
itself or one of its replies *(planning call)*.

The quote takes Teams' own form, the one its apps use. All 22 quotes
found in Sean's 15 most recent chats were in it.

- **In a chat**, chirp calls Graph's documented quote action:
  `POST /chats/{chatId}/messages/replyWithQuote` with `{ messageIds:
  [quoted id], replyMessage: { body, mentions } }`. The body and mentions
  are as for any chat message.
  - The action is in Graph v1.0, documented for chats only
    (learn.microsoft.com/graph/api/chatmessage-replywithquote).
  - It needs only `ChatMessage.Send`.
  - Graph builds the quote itself. In Microsoft's example, the reply
    comes back with an `<attachment id>` in its body and a
    `messageReference` attachment.
- **In a channel**, there is no such action, so chirp builds Teams' form
  itself, as in the live check in chirp-test:
  - The body: `<attachment id="{quoted id}"></attachment><p>{the text
    as HTML}</p>`.
  - `attachments`: a single item, `{ id: quoted id, contentType:
    'messageReference', content: JSON.stringify({ messageId,
    messagePreview, messageSender }) }`.
    - `messagePreview`: the quoted message's plain text, cut to about
      120 characters, as in the live check. Exactly: its text without its
      own quote, runs of whitespace made one space, trimmed and cut to
      120 characters *(planning call)*.
    - `messageSender`: `{ application: null, device: null, user: {
      userIdentityType: 'aadUser', tenantId, id, displayName } }`, from
      the quoted message's `from.user`. `tenantId` is the sender's when
      Graph gives it, and Sean's otherwise. For a message from an app,
      `application` carries the app and `user` is null *(builder's call;
      not seen live)*.
- **Everything else** is the existing send path: the same rules against
  double posts, the same Retry. After a timeout, the check for whether
  the message went out compares the text with the quote left out.

**Drawing quotes:**

- **Teams' form.** An `<attachment id>` in the body whose id matches a
  `messageReference` attachment becomes the card, drawn above the
  message's text *(planning call: Teams puts the tag first, so in
  practice that was always its place)*. The card's sender and text come
  from the
  attachment's content.
  - Its time comes from the quoted id: Teams' message ids are their
    creation times in milliseconds. An id that doesn't read as a
    plausible time gives a card without a time *(builder's call)*.
    Plausible means 13 digits, between 2017-01-01 and a day from now
    *(planning call)*.
- **The card's text,** in a box and on the pending message, reads as the
  host's `messagePreview` *(build call)*.
  - Lines are joined by spaces.
  - The older Reply quote (`<blockquote
    itemtype="http://schema.skype.com/Reply">`) is left out.
  - Runs of whitespace become one space, and the text is cut to 120.
  - Two differences remain: a mention reads "Name" where the preview
    has "@Name", and list items have no "- ".
- **The older form**, `<blockquote itemtype="http://schema.skype.com/Reply">`,
  was seen only in the self chat (below). Bodies already keep
  `<blockquote>`, which is styled like the card *(builder's call)*.
- **Other attachments** are as before: files show as named links, and
  anything else is left out.

### The file

*(builder's call)*

```
[2026-11-17 14:32] Sean Ahn (id 1794954742774):
  > Jordan Lee (id 1794953943369): are you all ok to have a meeting about the Testing framework at 5 pm PT today?
  @Jordan I'm out, so I can't make the 5 pm today. Go ahead without me.

[2026-11-17 14:40] Jordan Lee (id 1794955201234):
  [deleted]
```

- A quote is one `> Sender (id …): text` line above the message's text,
  so the agent can find the quoted message.
- A deleted message the tab shows is its header line and `[deleted]`,
  so a deleted post keeps its replies beneath it. Deleted messages the
  tab hides stay out of the file too.

### Copy link

- Graph gives every message a `webUrl`:
  - chat messages:
    `https://teams.microsoft.com/l/message/{chat id}/{message id}?context=…chat…&tenantId=…`;
  - channel posts and replies:
    `…?groupId=…&tenantId=…&createdTime=…&parentMessageId=…`.
- The page asks the host, which puts the message's `webUrl` on the
  clipboard with `vscode.env.clipboard` and answers. The page then shows
  "Link copied".
- A message without a `webUrl` has no Copy link *(builder's call)*, nor
  does one whose `webUrl` isn't https *(planning call)*.

### Permissions

No new permission.

- **Chats:** delete and Undo need `Chat.ReadWrite`. chirp's chat step
  already asks for it (311), so chirp's own app can delete chat messages
  however it signs in. A company's own app or a token file without it
  gets "Teams refused the delete (403)."
- **Channels:** delete and Undo need `ChannelMessage.ReadWrite`. Sean's
  token file carries it.
  - chirp's own app doesn't ask for it, so with chirp's own app a channel
    delete is refused, as above. Asking for it would send every company
    that approved the channel step back to its admins *(builder's
    call)*.
  - A company's own app gets whatever its admins granted.
- **Quotes** go out under `ChatMessage.Send` (including
  `replyWithQuote`) and `ChannelMessage.Send`, like other messages.
- **Copy link** needs no permission.

### Live checks

On 2026-12-01, each with Sean's go:

- **A quote in chirp-test:** a reply quoting another reply, in Teams'
  form above. Teams showed a proper quote card, with sender, time and
  text.
- **A quote in Sean's self chat,** built by hand in the same form: Graph
  turned the quote into a `<blockquote>` with nothing in it, and Teams
  showed an empty quote box. The self chat isn't a regular chat (chirp
  can't list it), and `replyWithQuote` was found only afterwards. That is
  why chats use `replyWithQuote` rather than the hand-built form.
- **Delete, Undo and delete again** on that chirp-test reply: each call
  answered 204, and Undo brought the text back.
  - Fetched alone, a deleted reply answers 404, but the post's replies
    still list it, marked.
- **Delete in the self chat** answered 204, and the message read back
  deleted.
- **Read-only checks:** every message has a `webUrl`, and lists keep
  deleted messages as described in "Which deleted messages show", along
  with the counts there.

Both test messages are deleted.

Still to check, by Sean in the released extension. These were planned
as live steps during the build; on 2026-12-01 he chose to check them
himself after release *(Sean's call)*:

- **A quote sent with `replyWithQuote` into a regular chat,** one Sean
  picks, shows as a card in Teams. Check also that the reply keeps its
  @mentions. If it doesn't show as a card, Sean decides what chats get.
- **A delete through chirp's own calls.** Delete and Undo go out with
  no body, as in the live check, through a new no-body POST in chirp's
  Graph client; its usual POST sends `{}` *(planning call)*. The check
  confirms Teams takes a delete from chirp's own code.

### Diagrams

Deleting a channel reply, then Undo. A chat message or a post follows
the same path with its own Graph paths.

```
 Sean            chirp tab                 chirp host                                  Graph
  |                  |                          |                                         |
  |-- ⋯ › Delete --->|                          |                                         |
  |<-- "This message has been deleted.  Undo" (at once)                                   |
  |                  |-- delete(id, post id) -->|                                         |
  |                  |                          |-- POST …/replies/{id}/softDelete ------>|
  |                  |                          |<-- 204 ---------------------------------|
  |                  |                          | [mark it deleted; rewrite the file; hold "deleted" ≤ 30 s]
  |                  |<-- the message, deleted -|                                         |
  |                  |                          | [403]                                   |
  |                  |<-- the message as it was + "chirp can't delete channel messages with this login."
  |                  |    (Delete dimmed in this tab from now on; a waiting Undo is dropped)
  |                  |                          | [other 4xx: as it was + "Teams refused the delete (…)."]
  |                  |                          | [429/503: wait Retry-After, try once more]
  |                  |                          | [timeout / network / other 5xx: a note; drop the hold;
  |                  |                          |  the next poll sends the message as Teams has it]
  |-- Undo --------->|                          |                                         |
  |<-- "Restoring…" -|-- undoDelete(id, post id) ->|  (after the delete, if still under way)
  |                  |                          |-- POST …/replies/{id}/undoSoftDelete -->|
  |                  |                          |<-- 204 ---------------------------------|
  |                  |                          | [hold "restored" ≤ 30 s, replacing the delete's hold]
  |                  |                          |-- GET …/replies/{id} ------------------>|
  |                  |                          |<-- the reply, restored -----------------|
  |                  |                          | [keep it; rewrite the file]             |
  |                  |<-- the message, restored |                                         |
  |                  |                          | [the GET fails or still says deleted: the copy held
  |                  |                          |  before the delete, if any; else "Restoring…" until a poll]
  |                  |                          | [Undo refused: stays deleted + "Teams refused to restore it (…)."]
  |                  |                          | [Undo 429/503 or unknown outcome: as for a delete]
```

Replying with a quote in a channel. In a chat, the quote goes in the box
at the bottom, and the host calls `POST /chats/{chatId}/messages/replyWithQuote`
with the quoted id instead; Graph builds the quote.

```
 Sean            chirp tab                       chirp host                            Graph
  |                  |                               |                                    |
  |-- ⋯ › Reply with quote ->|                       |                                    |
  |<-- quote card above that post's reply box        |                                    |
  |-- type, Enter -->|                               |                                    |
  |<-- pending, with the card                        |                                    |
  |                  |-- send(text, quote id, post id) ->|                                |
  |                  |                               | [quoted message gone, or deleted, in chirp's copy]
  |                  |<-- "Not sent: the quoted message is gone." (no Retry)              |
  |                  |                               | [else: the quote built from chirp's copy]
  |                  |                               |-- POST …/messages/{post}/replies -->|
  |                  |                               |   <attachment id> + text,          |
  |                  |                               |   a messageReference attachment    |
  |                  |                               |<-- the reply ----------------------|
  |                  |<-- replace pending -----------|                                    |
  |                  |                               | [429: wait Retry-After, resend once]
  |                  |                               | [503: the same, if it isn't among the latest replies]
  |                  |                               | [timeout / network / other 5xx]    |
  |                  |                               |-- GET the latest replies --------->|
  |                  |                               | [Sean's text, quote aside, found: use it]
  |                  |<-- else: error + Retry, the quote kept                             |
  |                  |                               | [403: as in "Sending a reply from a channel card"]
```

### Known gaps

- A queued Undo whose tab closes before it runs is dropped, though the
  Delete ahead of it completes in Teams. The window is one round trip,
  longer while a 429 or 503 waits. Sean can reopen the tab and Undo
  again.
- Clicking ⋯ while its menu is open closes the menu and opens it again,
  as the emoji picker's + does.
- An open menu doesn't follow a redraw. Its items are fixed when it
  opens, though the host still checks every request.
- A Retry of a quoted send whose quoted message was deleted meanwhile
  reports "not sent" without first checking whether the first attempt
  went through.
- When a poll re-fetches an older message, an Undo of it with an unknown
  outcome that finishes during that fetch can be settled by the copy
  fetched before it. This is narrow.
- While one older message's re-fetch keeps timing out, every poll of
  that tab waits for it, up to 30 s, so that tab's new messages arrive
  late until the fetch answers or the tab is reopened. A cap of a few
  tries per message would end it.
- The card's text runs a heading or a code block into the
  text after it ("Titlebody"), where the host's preview ends the line.
  That joins the two differences named in "Reply with quote".

### Where the pieces go

| File | What changes |
| --- | --- |
| `media/conversation.js`, `media/conversation.css` | ⋯ and its menu; deleted messages and Undo; the quote card in a box and in a message; "Link copied" |
| `src/conversation.js` | deleted messages kept; delete, Undo and copy link from the page; the quote on send; the 30 s hold; what the page gets per message (deleted, its quote, its link); the poll's settling of held messages it doesn't bring |
| `src/api.js` | `softDelete` and `undoSoftDelete`; one chat message by id; `replyWithQuote`; channel sends with `attachments` |
| `src/graph.js` | `action`, a POST with no body |
| `src/sender.js` | a chat quote through `replyWithQuote`; a channel quote's body and attachment; `softDelete` with the same retry as sends; the double-post check with the quote left out |
| `src/quotes.js` (new) | the quote's parts: a time from a message id, a received quote, and a channel quote's body and `messageReference` attachment |
| `src/deletions.js` (new) | which deleted messages a tab keeps |
| `src/html.js` | a quote's plain text; a body's text without its quote |
| `src/mirror.js` | quote lines and `[deleted]` |
| `src/model.js` | the preview of a deleted last message |

Tests are as for the rest of chirp: Graph faked, and jsdom for the page.

## Diagrams

Opening a chat and asking Claude about it:

```
 Sean          chirp sidebar   chirp host            token file    Graph          copies files      perch / Claude     ms365 MCP
  |                  |               |                      |            |                  |                 |                |
  |-- click chat --->|               |                      |            |                  |                 |                |
  |                  |-- open(id) -->|                      |            |                  |                 |                |
  |                  |               | [tab exists: focus it; stop]      |                  |                 |                |
  |                  |               |-- read ------------->|            |                  |                 |                |
  |                  |               |<-- access token -----|            |                  |                 |                |
  |                  |               |-- GET messages ------------------>|                  |                 |                |
  |                  |               |<-- messages ----------------------|                  |                 |                |
  |                  |               |-- write X.teams and current.teams (temp+rename) ---->|                 |                |
  |<-- tab "X" with messages --------|                      |            |                  |                 |                |
  |                  |               | [he is in the tab: Read state]    |                  |                 |                |
  |                  |               |-- POST markChatReadForUser ------>|                  |                 |                |
  |-- "what are they talking about?" ------------------------------------------------------------------------>|                |
  |                  |               |<-- chirp.activeConversationFile (perch only) ---------------------------|                |
  |                  |               |-- path of X.teams ---------------------------------------------------->|                |
  |                  |               |                      |            |                  |<-- read X.teams |                |
  |                  |               |                      |            |                  | (Claude panel/CLI: reads current.teams)
  |                  |               |                      |            |                  |  [needs older]  |-- list msgs -->|
  |<-- summary ------------------------------------------------------------------------------------------------|                |
```

(Sean's user id from `/me` and the chat's members come from the chat-list
poll that ran at start; the open uses them.)

A request when the token has expired, and when the login is gone:

```
 chirp host                         token file             login.microsoftonline.com      Graph
   |-- read -------------------------->|                            |                       |
   |<-- expires within a minute -------|                            |                       |
   |-- refresh_token grant ------------------------------------------>|                       |
   |   [granted]                       |                            |                       |
   |<-- new access + refresh tokens ----------------------------------|                       |
   |-- reread ------------------------>|                            |                       |
   |   [file has a later expiry: use it, discard own]               |                       |
   |   [otherwise: write own, temp+rename]                          |                       |
   |-- GET with access token -------------------------------------------------------------->|
   |   [401: refresh once, retry once]                              |                       |
   |   [refused at the token endpoint: invalid_grant]               |                       |
   |-- sidebar: "Sign in with the tool that keeps <file>"; stop polling; watch file         |
   |   [network error during refresh: keep file; "Offline, retrying"; back off]             |
```

Sending a reply from a channel card:

```
 Sean           channel tab            chirp host                     Graph
  |-- type, Enter ->|                       |                            |
  |                 |-- send(post id) ----->|                            |
  |                 |<-- show pending ------|                            |
  |                 |                       |-- POST …/messages/{id}/replies ->|
  |                 |                       |   [201]                    |
  |                 |                       |<-- message ----------------|
  |                 |<-- replace pending ---|                            |
  |                 |                       |   [429: wait Retry-After, resend once]
  |                 |                       |   [503: the same, if it isn't among the latest replies]
  |                 |                       |   [403: no permission]     |
  |                 |<-- error + Retry; reply boxes disabled, reason shown
  |                 |                       |   [timeout]                |
  |                 |                       |-- GET latest replies ----->|
  |                 |                       |   [found own text: use it, no resend]
  |                 |<-- else: error + Retry|                            |
```

Chat messages and new channel posts follow the same path with their own
POST.

## How it is built

Following perch (Sean's choice: "like perch"):

- Plain JavaScript, CommonJS, no bundler, `src/*.js`, VS Code engine
  `^1.90.0` (Agentic Works asks for `^1.94.0`); works in Cursor through
  the same API.
- Tests under `test/` with Node's built-in test runner; Graph, the token
  endpoint, and the token file are faked.
- A `Makefile` to install into the local extension directories, package,
  and publish; publisher `seanahn`; MIT; repo `github.com/seanahn/chirp`.
  That was chirp on its own: the code is now `parts/teams` in Agentic
  Works' repo, and is installed and published with Agentic Works
  ([note 101](101-agentic-works.md)).
- Notes, in the repo's `docs/notes/`: this one,
  [311](311-teams.sign-in.md) on signing in,
  [312](312-teams.setup.md) on setting up and
  [313](313-teams.calendar.md) on the calendar.
- No runtime dependencies: Node's `fetch` suffices. jsdom (dev only) runs
  the page tests.
- The perch change (mechanism A) is commit `ae39eb7` in `/git/perch`
  (`57aa37c2` in this repo), described in note 211 under "IDE context".

How to install and run it is in the [README](../../parts/teams/README.md); setup is
in [note 312](312-teams.setup.md).

**Build:** v1 was built on 2026-11-18 and published as
[PR #1](https://github.com/seanahn/chirp/pull/1). The step-by-step
history, with the build plan and per-task commits, was squashed before
publishing because it held real names and Teams ids. It survives only on
the local branch `backup/v1-before-scrub`, where the last commit
containing the plan is `9fe4665`.

### The modules

| File | What it does |
| --- | --- |
| `src/tokenStore.js` | Reads and refreshes a token file another tool keeps, such as the ms365 MCP server's |
| `src/graph.js` | Graph transport: the token, a refresh and retry on 401, timeouts, error types |
| `src/api.js` | The Teams endpoints chirp calls |
| `src/poller.js` | Polling: no overlap, 4× slower when unfocused, backoff on 429/503 |
| `src/model.js` | Chat names, unread state, previews, mentions |
| `src/mentions.js` | Mention flags kept across restarts; the channel mention search |
| `src/mirror.js` | The copies in `~/.cache/agentic-works/copies/teams`, `current.teams` and `needs-you.teams` |
| `src/sender.js` | Sending without double posts |
| `src/sidebar.js`, `media/sidebar.*` | The sidebar view and its page |
| `src/conversation.js`, `media/conversation.*` | Chat and channel tabs and their page |
| `src/files.js` | Images and files: what a message has, previews, Download and Open's content, safe names |
| `src/pictureTab.js` | A picture's tab: expanded over the other editor groups, and its Close |
| `src/editorArea.js` | An editor group expanded over the others, and the others brought back; Full Screen uses it too ([note 115](115-full-screen.md)) |
| `src/extension.js` | Wires it all together |

Added since, in `src/` too, with the note on each: `auth.js`,
`editorAuth.js` and `deviceCode.js` ([311](311-teams.sign-in.md));
`signInService.js` ([320](320-email.design.md)); `needsYou.js`,
`needsCheck.js` and `needsStore.js` ([620](620-needs-you.teams.md));
`ahead.js` ([630](630-needs-you.ready-ahead.md)); `counts.js`
([610](610-needs-you.rules.md)); `calendar.js`, `calendarTab.js`, `invitation.js`,
`newMeeting.js` and `reminder*.js` ([313](313-teams.calendar.md)); `faces.js`
([330](330-people.photos.md)); `status.js` ([331](331-people.status.md)); `openChat.js` and `chatIcon.js`
([224](224-tab.open-chat.md)); `frontTime.js`
([250](250-skills.agent-instructions.md)); `jiraLinks.js`
([411](411-jira.links.md)); `secretCheck.js`, `secretHide.js` and
`copiesOpen.js` ([721](721-secrets.copies.md)); `quotes.js` and
`deletions.js` ("More options on a message", above); `sentImages.js`,
with `media/pastedImage.js` ("An image he pastes", above); `savedTabs.js` and
`itemTabs.js`, with `media/keptPage.js` ([320](320-email.design.md));
`sideBarTell.js` and `settingsCarryOver.js` ([101](101-agentic-works.md));
`serverClock.js`, what time it is at Teams ("Sending", above).
`html.js`, which turns Teams' HTML into text and back, was there from the
first version.

Left to the builder, and settled in the build: the module split, webview
markup and styling within the mockups, the history cap, HTML-to-text
conversion for the files, the search query's exact form and time window,
and inline images.

## Builder's decisions from the plan

These were made while writing the v1 plan (2026-11-18). They all count as
*(builder's call)*, and Sean can overturn any of them.

- **Chat names:** the topic. Otherwise, for a 1:1, the other person's full
  name. For a group with no topic, the others' first names: the first
  three, then `+N` ("Ana, Dana, Ben, +2"), sorted by name. (Teams
  lists members in no fixed order, so an unsorted name changed between
  polls and gave one chat two files.)
- **Unread:** a chat is unread when its last message isn't Sean's and is
  newer than his `lastMessageReadDateTime` (since 2026-12-23, or than what
  he cleared of it in Needs you, whichever is later:
  [note 620](620-needs-you.teams.md#one-alert-2026-12-23)). The unread count is exact
  when the loaded messages reach back to the read time, so it is known to
  be complete. Where they don't, there was none until 2026-12-30, and it is
  "20+" since, or less where some of the 20 newest are his own ("17+").
- **Chat mention check:** only unread chats are checked, and only when
  their last message changed (at start, every unread chat), by fetching
  their 20 newest messages. A chat's mention clears when it is opened in
  chirp, or when it stops being unread (read in Teams elsewhere). Since
  2026-12-23 a chat's or a channel's also clears once its record in Needs
  you is answered, cleared or read as far as the mention.
- **Channel mention check:** the search query is Sean's display name in
  quotes, 25 results, every 60 s. (Since 2026-12-22 it is his first name,
  with an `IsMentioned` search beside it:
  [below](#channel-mentions-the-first-name-replies-and-the-ismentioned-search-2026-12-22).)
  A hit counts only if it was created after chirp first ran (a stored
  baseline) and hasn't been seen before. The last 500 seen ids are kept. A hit that fails to fetch is retried on
  the next poll. A channel's mention clears when it is opened in chirp.
  Mention state persists across restarts.
- **Backoff:** `Retry-After` when Graph sends it. Otherwise 5 s, doubling
  up to 5 min, and back to normal after a success.
- **Sending:**
  - Requests time out after 30 s; since 2026-12-24 a second later for each
    50,000 characters sent, which only a message with images has.
  - After a timeout or network error, chirp checks the 50 latest messages
    (20 until 2026-12-24) for one from Sean with the same text
    (whitespace-insensitive) sent no earlier than 5 s before the attempt;
    since 2026-12-26, once it has had 5 s to show, and by Teams' own time.
  - A 429 is resent once, after `Retry-After` (5 s if Graph doesn't say;
    since 2026-12-23 not after one of over a minute: *Sending*). So is a
    503, since 2026-12-26 only when the message isn't in Teams by then.
  - A 403 when posting in a channel makes that tab read-only until it's
    closed, with the reason "Teams refused posting here (403)."
- **Token file:**
  - The refresh asks for scope `https://graph.microsoft.com/.default
    offline_access`.
  - Fields chirp doesn't know are kept when it writes the file.
  - A file that doesn't parse is reread once after 200 ms, then treated
    as "sign in needed".
  - While sign-in is needed, the file is watched by polling it every 5 s,
    because the MCP server replaces the file by renaming a new one into
    place, and a plain file watcher would miss that.
- **Files:**
  - At most 300 messages (or channel posts) per file.
  - The short id is the first 6 hex characters of a SHA-1 of the whole
    Graph id. (Meeting ids all start `meeting_`, and many 1:1 ids start
    with Sean's own user id, so the id's first characters collided.)
  - Message text is indented two spaces under its header line, so a
    message can't pass for a header or for another sender's message.
    Newlines in names are flattened.
  - In names, `/`, `\`, control characters, and a leading `.` become `_`,
    and names are cut to 80 characters.
  - Times are local, `YYYY-MM-DD HH:mm`.
- **Read marking** is checked on open, after a poll brings new messages,
  when the tab becomes visible, when the window regains focus, and when
  the chat's page gets the keyboard. It is sent only if the chat is
  unread, by the list or by what the tab has got since.
- **Message bodies:**
  - Bodies are sanitized in the tab to a small allowlist of tags. Links
    are kept only if they're `https:`. `<at>` mentions render as accent
    names.
  - **A table is drawn as a table (2026-12-31).** *("so rendering table in
    our teams tab is broken")* Its tags weren't in the list, so its cells
    ran together as one paragraph. It has thin borders, and a shade on its
    header cells, as a Jira ticket's has (note 410, "Tables are drawn").
    Cells go through the same list, and of their attributes only `colspan`
    and `rowspan` are kept, 1000 at most. Words stay whole, so a wide table
    scrolls sideways in its own box. A row counts as a line for **Show
    more**; line clamping counts no line inside a table, so a long body
    with one is cut at the height of six lines.
    In the file, the rows' previews and a quote card, a row is one line,
    `| Height | 12 m |`: a cell's lines are joined by a space, a `|` of its
    own is written `\|`, an empty cell keeps its place, and a row of empty
    cells goes. My calls: the bars, the look, and no Markdown header line.
    Column widths and cell colours aren't drawn. Checked in the page and
    html tests and in a hidden browser, not yet in VS Code. Built on
    `teams-tables`, merged locally into main in `3c0ede3d` and included
    in 1.1.63.
  - **A link in a body opens once (2026-12-05).** *("when i click a link,
    the page shows up in my external browser. but, meanwhile, it shows the
    dialog to confirm to open it")* VS Code opens a link clicked in a
    webview itself, whether or not the page prevents the default (1.148's
    `handleInnerClick` doesn't look), and in a trusted workspace without
    asking. The tab also had chirp open it, with `openExternal`, which VS
    Code checks against its trusted domains: so the page opened, and the
    "open the external website?" dialog asked to open it again. A body's
    links are now VS Code's alone, but for the Jira part's (2026-12-17,
    "Jira links" under "A chat tab"). Checked in the page tests, with a
    stand-in for VS Code's handler. Not yet seen in VS Code.
  - **An attachment's link opens the same way (2026-12-05).** *("make
    attachment links open without the dialog too")* Its link was `#`, which
    VS Code passes over, and chirp opened it with `openExternal`, so it
    asked first for a SharePoint domain VS Code doesn't trust. It now has
    its address as its href, `https:` only as in a body (anything else is
    its name, not a link), and VS Code opens it. The click only tells
    chirp (`opening`, with the file's name), which shows the note on what
    SharePoint does with a file it can't show; chirp opens no link a tab
    names. Checked in the page and host tests. Not yet seen in VS Code.
    Both fixes were built on works4 and merged locally into main in
    591114f (2026-12-05) and included in 1.1.38.
  - Inline images (Graph hosted content, which needs auth) and
    attachments show as named links that open in the browser. Since
    2026-12-03 they show in the message (see "Images and files").
  - Bodies longer than 6 lines, or 600 characters, are cut, with "Show
    more".
- **Sidebar:**
  - `/` focuses the filter, and Escape clears it.
  - Reduced motion follows the OS setting and VS Code's
    `workbench.reduceMotion`.
  - Channel rows are never bold.
  - Teams start collapsed, and their expansion is remembered.
- **Tabs** are restored after a window reload, as VS Code restores other
  webview tabs.
- **perch (mechanism A):** a chirp tab counts as "in front" when it became
  active more recently than any file editor. perch's own tabs don't
  change this. perch caches chirp's path when the tabs change, so its
  context stays synchronous. perch reports it as `Active file: <path>
  (Teams conversation)`.
- **The `~/.claude/CLAUDE.md` line** (written in note 312, added by Sean):
  "Teams: when I ask about "the chat", "this conversation" or "the thread"
  without naming one, read ~/.cache/agentic-works/current.teams (written by chirp);
  reply only when I say so, with the ms365 MCP server and the ids in its
  header."
- **Live tests:** chat sends go only to Sean's self-chat (to be confirmed
  with Sean at that step). Channel posts and replies go only to
  chirp-test. Each live send needs Sean's go at the time.

### Rulings during the build

Each of these was made while building and checking with Sean on
2026-11-18. They describe what shipped.

- **Badge:** see "The chirp sidebar": since [note 620](620-needs-you.teams.md) it counts
  Needs you (it counted unread mentions only). A zero count
  is set as 0, which VS Code hides; clearing it with `undefined` left a
  stale "1" on screen.
- **Teams in the sidebar:** a collapsed team shows the `@` and pulse of a
  channel inside it that mentions Sean.
- **Files skip some messages:** system events (such as "X was added")
  aren't written to the files or drawn in tabs. A post's subject is
  written as a `Subject:` line. Deleted messages were skipped too in v1;
  this changed on 2026-12-01 with "More options on a message". Now a
  deleted message stays, marked, when Graph still gives its sender or
  the tab holds it. A deleted post with a reply that isn't deleted stays
  too, so its thread keeps its place. Other deleted messages stay hidden
  (see "Which deleted messages show").
- **Invisible characters in names:** characters such as the soft hyphen
  at the end of one "General" channel's name are left out of file names.
- **Deleted messages:** in v1, a message deleted in Teams left the open
  tab and its file at the next poll. Graph still lists it, with
  `deletedDateTime` set and an empty body. This changed on 2026-12-01
  with "More options on a message". Now a message someone deleted stays,
  as "This message has been deleted.", when Graph still gives its sender
  or the tab holds it, and so does a deleted post that has a reply that
  isn't deleted. Others stay hidden.
- **Edits:** polls also redraw edited messages among the latest 50, and
  posts that got a new reply.
- **Inline images:** they show as `[image]` text, not links, because
  hosted-content URLs need the token and wouldn't open in a browser.
  Since 2026-12-03 the host fetches them (see "Images and files");
  `[image]` stays when it can't.
- **A 403 when posting in a channel:** no Retry is offered, and the tab
  stays read-only until it's closed.
- **Unknown outcomes when sending:** a 503 is resent once, like a 429.
  Any other 5xx counts as "outcome unknown", like a timeout, so the
  latest messages are checked before Retry is offered. *(Since 2026-12-26
  a 503 counts as unknown too, and they are checked before the message is
  sent again: "Sending", above.)*
- **Restored tabs:** a tab remembers its names, so after a reload it has
  a title before the lists arrive.
- **perch:** while a chirp tab is in front, perch asks chirp for the file
  again on every tab change, so a closed chirp tab stops counting.

### Changes from the final review

A fresh reviewer checked the whole branch on 2026-11-18. These fixes
followed, each with a test that failed first:

- **Retry never posts twice:** a Retry carries the first attempt's time.
  The latest messages are checked for that attempt before anything is
  posted, and nothing is posted if the check itself fails.
- **Short ids and indented text:** see "Files" above.
- **`current.teams` per window:** a window refreshes it only while it
  still names that window's conversation, so a background window with a
  busy chat can't take it over, and a rewrite keeps the time line already in the file, so only a conversation
  brought to the front is stamped *(my call)*.
- **Emoji:** Teams sends them as `<emoji alt="🙂">` (seen in real
  messages), or as an `<img>` of item type Emoji. Both show as the
  character, in tabs and in files.
- **Mentions clear on reopen:** opening a conversation whose tab is
  already open clears its mention.
- **Failed loads:** a tab whose first load fails says "Couldn't load this
  conversation. Retrying." and its poller keeps trying.
- **Reply drafts survive:** channel cards are redrawn in place, so a
  reply being typed, its focus, and pending replies all survive a new
  reply from someone else (the focus only since 2026-12-24: *A chat tab*).
- **Sign-in recovery:** see "Signing in", step 4.
- **Offline backoff:** being offline backs the pollers off like
  throttling: 5 s doubling to 5 min, without the throttling note.

**Known gap: mentions in channel replies.** A search hit doesn't say
whether it's a reply or which post it belongs to: there's no
`replyToId`, and the hits checked had no `parentMessageId` in their
link. A reply fetched as a post can fail, and such a hit is set aside.
So an @mention of Sean inside a thread may never pulse; mentions in top-
level posts do. Fixing this needs a way to find a reply's post from the
hit. *Fixed on 2026-12-22, in 1.1.54: the post is read from the hit's
link, or the reply is looked for under the channel's newest posts
([below](#channel-mentions-the-first-name-replies-and-the-ismentioned-search-2026-12-22)).*

Smaller findings were left for later. They're in the v1 PR description.

## Later: Favorites

Sean asked for a Favorites section on 2026-11-18, with his self-chat in it
by default, and wanted it to be the same list as Teams' own Favorites. He
put it off once the limits below were known. Kept here for a future
version.

What Graph allows (checked 2026-11-18):

- **Teams' Favorites (pinned chats) can't be read or changed by an app.**
  A chat from `/me/chats` has only `isHidden` and
  `lastMessageReadDateTime` in its `viewpoint`, with no favorite or pin
  field. Graph has `/chats/{id}/pinnedMessages`, which covers messages
  pinned inside a chat, not chats pinned in the sidebar. So chirp can't
  share Teams' list.
- **The self-chat ("Sean Ahn (You)") isn't reachable.** It's the
  `48:notes` thread. `GET /chats/48:notes` answers 400 "Call made for a
  thread which is not a ChatThread", and it isn't among the 402 chats
  `/me/chats` returns. So neither chirp nor the ms365 MCP server can show
  it or post to it.

What could be built: a Favorites list chirp keeps itself. It would be a
section at the top of the sidebar, with a star on any chat or channel to
add or remove it, saved in the extension's global state. It wouldn't be
synced with Teams and couldn't hold the self-chat. Revisit if Graph adds
pinned chats or access to the notes thread.

## The side bar's view at a start (2026-12-15)

`chirp.sidebar` is registered through `toldSideBar` (`src/sideBarTell.js`,
Agentic Works' own copied byte for byte), so it tells Agentic Works when
it shows or hides, and a start that opens the Explorer opens it again
(note 101, *The side bar's view at a start*). On its own,
without that service, the provider is registered as it is.

## The calendar (2026-12-17)

A **Today** section at the top of the sidebar lists today's meetings,
with Join, and **Calendar ↗** opens a **Calendar** tab with the week or
the month. It reads with `Calendars.Read`, asked for behind **Allow
calendar** as Email's mail permission is, and only while the setting
`teams.calendar.show` is on. The design, and the calls made planning and
building it, are in
[note 313](313-teams.calendar.md);
the code is `src/calendar.js` (the reads and the meetings' shape),
`src/calendarTab.js` and `media/calendar.js` (the tab), the Today code in
`media/sidebar.js`, and the wiring in `src/extension.js`. The tab's
**New meeting** (2026-12-25; new-meeting, merged locally into main in
`65b47023` and included in 1.1.58) is `src/newMeeting.js` and
`media/newMeeting.js`.

## Channel mentions: the first name, replies and the IsMentioned search (2026-12-22)

Sean, 2026-12-22: "the mention here in this ms teams chat never arrived
into needs you folder or no blinking/alert in the teams side bar" — a
colleague's reply in a channel thread the day before, naming him as
`@Sean`. Of the first-name search alone or with the `IsMentioned`
experiment beside it, he asked for a suggestion; I recommended the
experiment; "yes".

**What happened.** The channel check searched for his display name as a
phrase. Teams shortens a mention to the first name when the writer
backspaces, and the message then carries only that text
(`<at>Sean</at>`); search indexes the body and the sender's name, not a
mention's full name, so the phrase never matched. chirp's own record of
hits (the mention state) showed it: that reply was never a hit, while his
two replies in the same thread were (by sender), fetched as posts, 404,
and set aside — the gap the November build had noted.

**What changed** (`src/mentions.js`, `src/api.js`):

- The name search is the first name in quotes: `givenName` from `/me`,
  else the first word of the display name (a comma after it dropped).
  `api.me` also returns `givenName` and `mail` (the principal name when
  there is no mail).
- A second search each pass, `IsMentioned:true`, Microsoft's KQL term for
  messages that mention the signed-in user: name-independent and free of
  noise if it works, which only real data can tell (the November try of
  `mentions:` matched nothing). The hits of both are merged by id and
  fetched once; the log (the chirp output channel) says per hit which
  search found it (`found by name`, `mentioned` or `both`), whether it was
  a post or a reply, and whether it really mentions him. An `IsMentioned`
  search refused (400) isn't asked again that session, said once; another
  failure skips it for the pass, said once a session; the name search's
  failure still ends the pass as before. After a week of log lines, one
  follow-up keeps the winner: if `IsMentioned` found every real mention,
  the name search goes, and its noise with it.
- Hits he wrote himself (the hit's sender id, or its address against his)
  are marked looked at and not fetched. A sender's name alone doesn't
  count.
- A hit Graph has no post for (404) is a reply: its thread's root is read
  from the hit's Teams link
  (`…/l/message/<channel>/<id>?…&parentMessageId=<root>`, when the link
  is one and the root is another message) and the reply fetched as
  `…/messages/<root>/replies/<id>`; without a usable link, or with that
  root gone, the channel's 20 newest posts are read with their replies
  (one call) and the reply taken from there. Found, it flags the channel
  and reaches Needs you with its root as `replyToId`, so the channel pass
  can watch the thread for his answer. Nowhere: set aside as before. A
  read that fails leaves the hit for the next pass.

**Not changed:** the cadence (60 s focused), the 25 newest hits per
search, the mention test (`mentions` with his user id, or a quote of one
of his messages: note 620), chats.

**Costs:** one more small search a minute while focused; one fetch per new
hit as before, plus one read of 20 posts for a reply without a link. Hits
are rare (six in a month on Sean's account).

**Known limits:** a reply in a thread older than the channel's 20 newest
posts, with no usable link, is still set aside. Whether live hits carry a
Teams link (`webUrl`) or a mail link (`webLink`, as Microsoft's example
shows) is unknown; the posts fallback covers both. A common first name, or
a tenant whose display names are "Last, First" without `givenName`, makes
more noise, each hit one fetch. What `IsMentioned` finds is unknown until
the log says.

**Tests:** `test/mentions.test.js` (the query; the two searches and their
merge; the second search refused or failed; his own hits; the root from
the link, with `webUrl` and `webLink`; the posts fallback, and the link's
root gone; a reply found that doesn't name him; nowhere, and unreadable;
a placed reply that is gone), `test/api.test.js` (me). Built on works6d
from main `c202f680` and merged locally into main in `87e98ffe`
(2026-12-22) and included in 1.1.54.
