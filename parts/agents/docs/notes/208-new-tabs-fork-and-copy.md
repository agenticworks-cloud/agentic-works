# 208 — New tabs from the profile list, and fork and copy on an answer

Proposal, 2026-12-09 (Sean). Status: designed, and approved by Sean on 2026-12-09 ("loos good"); built on 2026-12-10,
on `works2`, merged locally into main in `58b249d` and included in 1.1.38 (see [Built](#built)). The plan's decisions
are under [Build rulings](#build-rulings). The
README says what it does now, under [Tabs](../../README.md#tabs). Written against Agentic Works 1.1.37: "today"
below, and the line numbers, are that code's. It builds on [note 205](205-profiles.md): profiles, the footer's list,
and [New tabs](205-profiles.md#new-tabs).

## Why

- *(Sean, 2026-12-08)* "wehn creating a new chat tab(or session), currently we click the plus link, or click the new
  claude or codex tabs. however, now we support multiple llm profiles, we need to be able to select that way. atm, the
  vendor pill allows selecting different vender and the model, model effort together. we need something similar. on
  the sessions sidebar, have a 'new tab' link with model/effort choice. on the + button, do the same"
- How he starts tabs *(2026-12-09)*:
  - He forks the "works" session and renames the fork, works9 say, to set it up as a worker.
  - Other times he starts a chat for a Teams ask and promotes it under a good topic name. He starts it with "the "+"
    link from the chat window", which offers two choices, Claude or Codex: "as we now support profiles, it's
    disconnected there".
- *(2026-12-09, with a screenshot of Cursor's row under a response)* "can we have the fork icon on the final reponse
  where we show the turn usasges? just like cursor? with the copy icon as well?"

## What Sean decided (2026-12-09)

- **"+" opens the profile list**, as the footer's list has it ("A"). Three were mocked: A, that list; B, "+" opening a
  tab at once, with a ▾ beside it for the list; C, a small form of profile, model and effort with an Open tab button.
- **Fork from an answer** gives a new tab holding the conversation up to that answer, on the profile, model and
  effort of the tab it came from, ready to rename ("yes").
- **Fork and copy icons** sit on the line under each answer, as Cursor has them under a response ("looks good").
- **Codex tabs** get copy only for now; Codex's fork is later work ("not that i care atm").
- **The sidebar** gets one New tab button that opens the same list. The ⋯ menu's commands stay as they are ("looks
  good").

## Goals, non-goals, anti-goals

- **Goals:**
  - A new tab's profile, model and effort are picked as it opens: from any "+", and from the sidebar.
  - A worker is forked from any answer in one click, in a tab restored after a reload too.
  - An answer is copied in one click.
- **Non-goals:**
  - Codex's fork.
  - The ⋯ menu's and the Command Palette's New Claude Tab, New Codex Tab and New Claude Tab on the Gateway.
  - The sessions list's Fork, and the installer's first tab (src/firstTab.js).
  - Renaming and moving profiles from this list: they stay in the footer's list and on the Connections page.
  - Cursor's thumbs up and down.
- **Anti-goals:**
  - The everyday path made slower. "+" and then a profile is two clicks, as "+" and then Claude is today.
  - A fork that touches the tab it came from: stops its turn, changes its settings, or moves it.
  - A tab that opens on a profile, model or effort other than the one picked.

## What there is today

- **Two "+" buttons:**
  - **The chat tab's**, in the editor title bar: Agents: New Tab… (`perch.new`, package.json's `editor/title`;
    `pickNew`, src/extension.js:6684). It is a quick pick of Claude and Codex. Tabs are editor tabs by default
    (`agents.newTabs`), and an editor tab's page has no tab strip (src/webview.js:66), so this is the "+" most users
    see. It is the "+" in Sean's words: his window has the default.
  - **The sidebar's**, at the end of its tab strip (webview.js:508; its menu at 1994-2005), when `agents.newTabs` is
    `sidebar`. It offers New Claude tab and New Codex tab.
- **Both open the tab** with `addSession(kind)` (src/extension.js:6527, 6648): where new tabs open (`where`, 2673: an
  editor tab by default), in front, on the vendor's profile last used.
  - Claude takes the `agents.claude.model` and `agents.claude.effort` settings (`defaultModel` and `defaultEffort`,
    538-539). The model and effort last chosen on a profile in any tab (`perch.claude.choiceByProfile`, `noteChoice` at
    5774) go to a tab moved to that profile (`setProfile`, `settleBackend` at 2206), not to a new tab. *(Corrected
    after the build: this said a new tab takes them.)*
  - Codex takes the `agents.codex.model` setting (`defaultModel`, 539). Every Codex profile runs Codex's one model
    list (note 205, [Switching](205-profiles.md#switching)), and a pick in a Codex tab is that tab's own.
- **The sidebar with no tab of its own**, as it always is with editor tabs, has New Claude tab and New Codex tab at
  its top, over the sessions list (the empty pane, webview.js:509, 2009-2010).
- **The footer's list** (`profileMenu`, webview.js:2702):
  - It lists every profile of both vendors, each with its mark, its way in grey and, on the other vendor's, ›.
  - The › submenu shows models, each with › for its efforts. It asks for a profile's models as the submenu opens
    (`profileModels`, the host's `askModels` at 5226), and shows `default` alone until they come.
  - The models come in the tab's own message (`switchTo.byProfile`, read by `modelsOf`, webview.js:2515).
  - `＋ Add your own…` comes last (`addProfile`, 3735). The rows have no ⚠: the pill has it.
- **The line under each answer** is drawn from the turn's `result` event, live:
  - The webview draws it (`onEvent`, case `result`, about 2077) as
    `done · 212.4s · in … · cached … · out … · ≈$… this turn`. The host adds what answered (src/extension.js, about
    1377).
  - A tab's transcript is not saved with it (`toState`, src/extension.js:2554). A tab restored after a reload, a
    session reopened from the sessions list and a fork's tab read their past back from the agent's record (`loadPast`,
    1027; `claudeEvents` and `codexEvents`, src/sessionStore.js:295 and 629), which makes no lines. So after a reload
    no past answer has one.
- **Copy** exists for code blocks only (`copyButton`, webview.js:624, sends `{ type: 'copy', text }` to the
  clipboard).
- **Fork** exists in the sessions list (`forkPast`, src/extension.js:7018).
  - It calls `sessionStore.forkSession` (src/sessionStore.js:843), which calls the Claude Agent SDK's
    `forkSession(id, { dir, title })` with the window's folder. That copies the whole conversation.
  - The SDK writes the copy beside the original. A tab with a folder of its own (`dir`, src/extension.js:701-703, a
    PR's session say) resumes only from that folder.
  - The new tab is named `<title> (fork)`, and takes the profile, way, model, effort and mode of the tab open on the
    original.
  - Codex sessions are refused.
- **The Claude Agent SDK (0.3.321)** `forkSession` takes `upToMessageId`: the copy ends with the message of that
  `uuid`, inclusive.
  - Its doc names the ids it accepts: `SessionMessage.uuid` from `getSessionMessages()`, or a uuid the caller gave a
    streamed user message.
  - It fails with "Session … not found in project directory for …" and "Message … not found in session …".
- **The Codex CLI we bundle (0.159.0)** has `codex exec fork <session id> [prompt]` and an app server with
  `thread/fork`. Nothing uses them. The SDK we drive Codex with (`@openai/codex-sdk` 0.159.0) can only start and resume
  a thread.

## The design

### Where the list opens

- **The chat tab's "+"** (Agents: New Tab…, in the editor title bar) opens the list in the chat tab's page, at its top
  right, under the "+" *(my call: a title-bar button can't drop a list of its own, and VS Code's quick pick has no
  submenus for the models and efforts)*.
- **The sidebar tab strip's "+"** opens it under the "+".
- **The sidebar's New tab link:** one link, **＋ New tab ▾**, in place of New Claude tab and New Codex tab. It opens
  the list under it. It has no button's box *(Sean, 2026-12-10: "we don't need a box, just make it look like a
  link", merged locally into main in `b86370b` and included in 1.1.38)*. Replaced on 2026-12-12 by the next item
  *(Sean, on the space above and below the link: "can we compact?", then "why can't we just have a + icon next to the
  connection icon on the title?")*.
- **The Sessions view's title bar "+"**, just left of Connections, opens the list in the sidebar at its top right, as
  the chat tab's "+" does in its tab (`perch.newInSidebar`, kept out of the Command Palette, where Agents: New Tab… is).
  With no tab in the sidebar, nothing sits above its lists: they start a few pixels under the view's tabs.
  *(Sean, 2026-12-12; built on works6, merged locally into main in `09a283a9` and included in 1.1.41)*
- **Agents: New Tab… from the Command Palette** opens the list in the Perch tab in front, as its "+" does. With none
  in front, it stays today's quick pick of Claude and Codex *(my call)*.

### The list

- **The rows:** the list is headed **New tab on**.
  - It lists every profile of both vendors, in the footer's list's order (the user's: note 205,
    [The footer](205-profiles.md#the-footer)).
  - Each row has the profile's mark, its name, its way in grey, and ›. Every profile has ›, of either vendor, since no
    tab's vendor applies here. No ⚠, as in the footer's list.
  - "New Claude tab" and "New Codex tab" go: the profile says which vendor it is.
- **A profile's name**, clicked, opens a tab on that profile: a Claude profile's on the model and effort last chosen
  on it, as a tab moved to it takes them (above), a Codex profile's on the model a new tab gets there today.
- **› on a profile** shows its models:
  - They are asked for as the submenu opens. Until they come it shows `default` alone, as the footer's does. Models
    that never come (a sign-in signed out, Bedrock without credentials) leave `default` alone, as in the footer.
  - A model, clicked, opens a tab on that model at its default effort.
  - A model's › shows its efforts, and an effort, clicked, opens a tab on that model and effort.
  - A model with no effort levels has no ›.
- **A pick is remembered** as a pick in the new tab's footer would be. On Claude, it becomes the profile's last chosen
  (`noteChoice`). On Codex, it is the new tab's own.
- **`＋ Add your own…`** comes last and opens Add a Profile, as in the footer *(my call, from the footer's Add)*:
  - Once the profile connects, a new tab opens on it, as the footer's Add moves its tab then: a sign-in as its login
    lands, ChatGPT once logged in, any other as its check passes.
  - One saved unchecked (Save anyway) opens no tab; it is picked from the list.
  - Closed without saving, nothing opens.
  - The panel turned to another Add while a sign-in waits: each Add does what it was started for. This one opens its
    tab; a footer's Add moves its own.
- **A vendor with no profile** gets a row of its own, "Claude tab" or "Codex tab", with "no profile" in grey *(my call:
  nothing that opens today stops opening)*. It opens the tab New Claude Tab opens today with no profile: a tab with its
  list open on Add (note 205, [The profiles there are](205-profiles.md#the-profiles-there-are)).
- **The tab's name**, in a box at the top of the list, `Name (optional)` *(Sean, 2026-12-22: "creating a new session
  from top right + icon allows you to choose model, but no new tab name. can we allow editing the tab name?"; built on
  works8, merged locally into main in `19c7fb8d` and included in 1.1.54)*:
  - Every pick takes it: a profile, a model, an effort, a vendor with no profile, and Add your own…, whose tab has it
    once the profile connects. The tab counts as named, as after a rename: neither its first message nor its agent's
    title replaces it, and it takes no number (Claude 3). It is written to the agent's record when the first turn ends.
  - Empty, or only spaces: the tab is named from its first message, as before.
  - The box has the focus when the list opens. Enter in it opens the tab on the first profile; ↓ goes to the profiles.
  - A list drawn again, as the profiles change, keeps what was typed and the caret.
- **The keyboard:** as in the footer's list. ↑ and ↓ move, → opens a submenu, ← closes it, Enter opens the tab, and
  Escape closes the list.
- **Where the list has no room beside it** (the sidebar), a submenu opens in its place, the list hidden, with a row
  back at its top named for the row it came from (‹ Acme). ← and Escape go back too. The pointer passing over a row
  opens no submenu there, as it would cover the list under the pointer; › and → do *(Sean, 2026-12-10: "the drill
  down menu overlaps and it becomes really not usable", merged locally into main in `b86370b` and included in
  1.1.38)*. Until then each
  opened on top of the one before. The footer's list, which covered itself the same way there, does the same.
- **Not in this list** *(my call: it only opens tabs)*: renaming a profile (✎, F2), moving rows, and the Connections
  plug at the end of Add's row.
- **Where the tab opens:** where new tabs open (`agents.newTabs`: an editor tab by default), in front, as today.
- **A profile that isn't signed in** still opens its tab. Its first message waits with that profile's Sign In (note
  205, [Switching](205-profiles.md#switching)).
- **A profile removed** in another window after the list was drawn opens nothing when picked. Perch says "Perch: that
  profile is no longer listed.", as Change… on a removed profile does *(my call)*.

### Fork from here

- **The icon:** on a Claude tab, the line under each answer ends with ⑂, its hover text "Fork from here".
- **The copy's name, asked in place** *(Sean, 2026-12-21: "the fork icon at the end of chat, when clicked can we show
  the option of deciding the session name in place?"; merged into main in `754acb47` and included in 1.1.52)*. A click
  on ⑂ puts a box just before it, holding `<the tab's name> (fork)`, chosen to type over. Enter forks; the click below
  happens then.
  - A name typed is the copy's: its record and its tab take it, and the tab counts as named, so its agent's own title
    never replaces it, as after a rename. Nothing typed, or only spaces: `<the tab's name> (fork)`, not named, as before.
  - Escape, or a click elsewhere, forks nothing *(my call: a stray click starts no copy, unlike the topic's box, which
    saves on one)*.
  - The sessions list's ⑂ asks the same way, in its row, holding `<the session's name> (fork)` *(Sean: "yes", to my
    suggestion of both)*. A click in the box doesn't open the row.
- **On Enter:**
  - The tab's profile, way, model, effort, mode, skill pack and folder are taken as they are at the click. The skill
    pack is the tab's, not the default; a pick that gives way to the company's pack (note 116) waits for the next chat
    made on the default.
  - The conversation is copied up to and including that answer: the turn's last message, by its id
    (`sessionStore.forkSession`, then the SDK's `forkSession` with `upToMessageId`). The copy is made for the tab's
    folder: its own (`dir`) when it has one, else the window's.
  - A tab opens on the copy, in that folder, with the settings taken at the click. It opens right after the tab,
    where the tab is (the sidebar or the editor), in front, under the name from the box.
- **An earlier answer:** what came after it is left out of the copy.
- **While the tab works on a later turn,** the fork still runs *(my call)*. The running turn is not in the copy, and
  the tab goes on untouched.
- **The tab closed or changed while the fork runs:** the fork opens all the same, with what was taken at the click
  *(my call)*.
- **While its fork runs,** ⑂ waits: a second click makes no second copy *(my call)*.
- **A failed turn's line** has ⑂ too. The copy holds what the conversation has of that turn.
- **Lines of the tab's current session only** *(my call)*. Not those of a tab's earlier vendor segments (note 202).
  Not those answered before its session continued as a copy on another account (note 205,
  [Switching](205-profiles.md#switching)), whose ids the copy changed. Those lines have copy alone.
- **A fork that fails** says why, as the sessions list's Fork does: "Perch: <why>". No tab opens, and nothing else
  changes. It fails when the SDK can't fork, when the session isn't in its folder ("Session … not found in project
  directory for …"), or when the answer isn't in the session ("Message … not found in session …"). A copy made whose
  tab then can't be made says why the same way. Whatever happens, ⑂ is told the fork has ended (`forkDone`).
- **Codex tabs** have no ⑂: our Codex SDK can't fork. Codex's `codex exec fork` and `thread/fork` are later work.

### Past answers

- **An answer read back from the agent's record gets a line too** *(my call)*: in a tab restored after a reload, a
  session reopened from the sessions list, and a fork's tab. The "works" tab stays open across reloads, and is forked
  from its answers.
- **That line holds the icons alone** *(my call)*: the record has no time, cost or what answered.
- **Its ⑂ forks at the record's own id** of the turn's last message.

### Copy

- **The icon:** every answer's line, live or read back, on Claude and Codex tabs alike, ends with ⧉, its hover text
  "Copy".
- **A click** puts the turn's answer on the clipboard. That is its last message, as the model wrote it, in Markdown,
  without the tool calls before it. The icon says "copied" for a moment, as a code block's copy does.
- **A turn that wrote no answer** has no ⧉ *(my call)*: one that only ran tools, or failed before a word.

### The icons

- **Where:** at the right end of the line, in the order ⑂ then ⧉.
- **How they look:** grey, brighter under the pointer, and always shown *(my call)*.
- **Reachable:** they are in the tab order, with their names ("Fork from here", "Copy") for screen readers.

### What stays as it is

- The ⋯ menu's and the Command Palette's New Claude Tab, New Codex Tab and New Claude Tab on the Gateway: one step, on
  the profile used last. They are the keyboard path.
- Agents: New Tab… from the Command Palette with no Perch tab in front: its quick pick.
- The sessions list's Fork: the whole conversation, with the settings of the tab open on it.
- The installer's first tab.
- The footer's list.

## Flows

A new tab from the chat tab's "+", on a model and effort picked in the list:

```
 user                 host (extension.js)                    page in front ("+" list)       Claude Code / Codex
  |-- + (title bar) --->| Agents: New Tab…                         |                                |
  |                     |-- open the "+" list -------------------->| every profile, under the "+"   |
  |-- › on Acme -------------------------------------------------->|                                |
  |                     |<-- profileModels {id} -------------------| "default" until they come      |
  |                     |-- Acme's models ------------------------>|                                |
  |-- Opus › High ------------------------------------------------>|                                |
  |                     |<-- new {kind, profile, model, effort} ---|                                |
  |                     |-- addSession(kind, {profile}); setModel, setEffort: noteChoice [Claude]   |
  |<-- the new tab, where new tabs open (an editor tab by default), in front                        |
  |                     | [Acme gone meanwhile: no tab; "Perch: that profile is no longer listed."] |
  |-- first message --->|-- starts on Acme, Opus, High ------------------------------------------->|
  |                     | [Acme not signed in: the message waits, with Sign In]                     |
```

Fork from an answer, and the failure that matters most:

```
 user        page (answer's line)     host (extension.js)        sessionStore + Claude Agent SDK    session files
  |-- ⑂ -------->| ⑂ waits                 |                                 |                            |
  |              |-- forkAt {sid, at} ---->| takes the tab's profile, way, model, effort, mode,           |
  |              |                         |   pack and folder                                            |
  |              |                         |-- forkSession(kind, id, {dir, title, upTo: at}) ->|          |
  |              |                         |                                 |-- copy up to `at` -------->|
  |              |                         |<-- {sessionId} -----------------|                            |
  |              |                         |-- addSession(kind, {resume, title, profile, way, dir, location, pack}),
  |              |                         |   then the model, effort and mode taken at the click         |
  |<-- the fork, right after the tab, in front, ready to rename              |                            |
  |              |                         | [the tab it came from: untouched; its turn runs on]          |
  |              |                         | [fails: no fork in the SDK; the session not in its folder;   |
  |              |                         |  the answer not in the session]                              |
  |              |                         | [an earlier session's answer: refused, and said]             |
  |<-- "Perch: <why>"; no tab; ⑂ again ----|                                 |                            |
```

## Constraints

- The repo is public: no real company's name in it. Tests and examples use Acme Works and Example.
- No new npm dependency.
- The footer's list behaves as it does now, but where it has no room beside itself: there its submenus open in its
  place, as the "+" list's do (2026-12-10).
- The tab a fork came from is never touched.

## Known limits

- A copy made whose tab then can't open stays in the sessions list, as copies from its Fork do.
- Lines answered live before a tab's session continued as a copy on another account have copy alone until the tab is
  read back again (a reload): then its lines carry the copy's ids.
- A past answer's line has no time, tokens or cost.
- In the editor, a fork opens right after the tab in front of its tab's group: the tab it came from, unless another was
  brought to the front while the copy was made.
- A turn that streamed nothing of the main conversation (one that failed at once) has no ⑂ on its line.
- A replay of a tab while its fork runs can let its ⑂ be clicked again, for a second copy.
- A record's notices that read as prompts (an interruption, a compaction's summary) get a line with ⑂ alone.
- A click outside an open "+" list closes it, then puts the focus where Escape would rather than where the click went:
  on the sidebar's "+" or New tab, or, from the title bar's "+", on what had it before. A click outside the footer's
  lists already does that with their pill: the page's handler for a click anywhere hands its event to `closeMenu` as
  the focus to give back. `() => closeMenu()` there would mend them all, the footer's too, so it is left for Sean.
- The title bar's "+" pressed again, to close its list, leaves no part of the page focused.

## My calls, for Sean to check

- The chat tab's "+" opens the list in the chat tab's page, under the "+", rather than as a quick pick.
- Agents: New Tab… from the Command Palette opens the list in the Perch tab in front; with none, today's quick pick.
- `＋ Add your own…` in the "+" list opens a tab on the profile once it connects. Save anyway opens none.
- A vendor with no profile keeps a row in the list, which opens today's tab with no profile.
- No renaming, moving or Connections plug in the "+" list.
- A profile removed while the list is open opens nothing, and Perch says so.
- A fork runs while its tab works on a later turn, leaving that turn out. It opens even if the tab is closed or
  changed meanwhile, with the settings taken at the click. ⑂ waits while its fork runs.
- ⑂ only on lines of the tab's current session.
- Answers read back from the record get a line with the icons alone.
- Copy takes the turn's last message, in Markdown. A turn with no answer has no ⧉.
- The icons are always shown, grey, ⑂ before ⧉.

## Build rulings

*(2026-12-09, from the plan.)* What the design left to the builder is settled here, with the other calls the plan
made.

- **How a line learns its answer's id:**
  - Live: the `uuid` of the last message of the main conversation the turn streamed, an `assistant` or `user` message;
    a sub-agent's never counts.
    - The SDK's own doc says a streamed message's `uuid` is the record's entry (`resumeSessionAt`: "typically
      `SDKAssistantMessage.uuid`"), which is what `forkSession` finds.
    - A live check of that is left for Sean, in the hand-off.
  - Read back: the record's `uuid` of the turn's last such message (`getSessionMessages()`). A turn ends before the
    next prompt, and at the record's end.
  - Each line carries its session too: that message's `session_id`. A fork's record has its own: the SDK gives the
    messages it copies new ids and the new session's.
  - Codex's lines carry no id: copy only.
- **What ⧉ copies:** the turn's last text of the main conversation. A sub-agent's text never counts, and a message
  queued meanwhile doesn't clear it, live or replayed: once a turn takes it up, what is replayed marks it (`dequeued`)
  where it was queued, before the line of the turn it waited on.
- **⑂ on the tab's current session only:**
  - Each tab tells its page its session, and a line of another session hides its ⑂. That is checked again whenever the
    tabs change.
  - One that slips through is refused: "Perch: that answer is from an earlier conversation of this tab."
- **⑂ waits** until the page is told the fork has ended, which it is every time, done or not.
- **Where the fork goes:** right after its tab in the list of tabs, so in the sidebar's strip next to it. In the
  editor, it opens in that tab's group, where VS Code puts it right after the tab in front.
- **A removed profile:** "Perch: that profile is no longer listed.", as Change… on one says. The page sends its id
  alone.
- **The "+" list is its own** (`newTabMenu`), built from the footer's list's parts. The footer's list is unchanged.
- **The "+" list's submenu** has no header: a note, then the models as in the footer's, each with › to its efforts.
  The note:
  - on a Claude profile: "Click the profile for the model and effort last used on it, a model for its default effort,
    or › for a specific effort."
  - on a Codex profile: "Click the profile for the default model, a model for its default effort, or › for a specific
    effort." A new Codex tab takes the Codex model setting, not the model last used.
- **A Claude profile's name, clicked in the "+" list,** applies its last choice: the tab opens on the model and effort
  last chosen on that profile, as a tab moved to it takes them (`settleBackend`). With none noted there, it opens on
  the settings', as any new tab does. The ⋯ menu's and the Command Palette's New Claude Tab are unchanged: the
  settings'.
- **The no-profile rows** ("Claude tab", "Codex tab", "no profile" in grey) come after the profiles, before Add.
- **Every profile's models, with no tab open:**
  - Every tabs message carries the models the host has for each profile (`newTab`).
  - The host answers an ask for a profile's models with no tab.
- **Agents: New Tab… is one command** for the title bar's "+" and the Command Palette. It doesn't tell the two apart.
  - With a Perch tab in front, it tells that tab's page to open the list at its top right.
  - With none in front, it shows the quick pick.
- **Add from the "+" list** opens its tab at the moment the footer's Add moves its tab: when the profile connects.
- **Only a tab's transcript** asks the record for its lines: one record, or each record of a tab that has been on both
  vendors. Hand-offs read it as before.
- **A turn's end is no entry:** a long transcript shows its newest entries and says how many came before, counted
  without the turns' ends. The turn the cut starts in still ends with its line.
- **The icons are drawn (SVG),** so the line's words are what they were. "copied" shows for 1.2 s, as on a code
  block's copy, and is ⧉'s name to a screen reader meanwhile.
- **On a Codex line with sub-agents** the icons end the line, before the sub-agents' table that opens under it.
- **A past answer's line** is a line under an answer like any other: the topic at the transcript's end goes first in it.
- **The "+" pressed again** while its list is open closes it, as the sidebar's "+" does. This holds for the title
  bar's "+" too.
- **The keyboard's way in and out:** the sidebar strip's "+" is a button, as the empty sidebar's New tab is: Enter or
  Space opens the list, its first row focused (its name box, since 2026-12-22). Escape gives the focus back to what
  opened the list. The title bar's "+" is outside the page: there, it goes back to what had it before the list opened,
  while that is still in the page, else to the message box.
- **One piece of the page draws a profile's models and their efforts,** for the "+" list and the footer's list. The
  footer's list is unchanged.
- **A tab opened on a picked model and effort** is drawn at once with them.
- **The empty sidebar's one link** carries no vendor badge. The marks are in the list.

## Built

Built on 2026-12-10.

- **Branch and base:** `works2`, from `main` at 8a288533, the commit before this note's first.
- **Commits** (`git log --oneline 8a288533..HEAD`):
  - e6e5728b: this note.
  - 64d198f4: the plan.
  - f65c439b: Task 1.
  - 91687e17: Task 2.
  - fea7619b: Task 3.
  - 5b5c9ab5: Task 4.
  - b2f91c44 and 60a1c2ad: Task 5.
  - ec2be073: Task 6.
  - 314d57be: the docs (the README, note 104's page protocol, this section), and the plan removed.
  - The final review's fixes: 60400e4f, ccbbca34, fd8e8033, 69593ed4, 0716b879 and 68361df9, then 572401bf, the
    tidying.
  - c3030984: the two focus limits above, and the fork diagram's right edge.
  - The commit after it: note 205's line on this note, which said it proposes. It can't name itself.
- **Suites run:** the whole suite, `env -u AGENTIC_WORKS_TOPIC_RULE make test`, exited 0 after each task and after the
  final review's fixes; the Agents part's sessionStore, claudeAgent, host and page tests.
- **The plan:** `docs/superpowers/plans/2026-12-09-new-tabs-fork-and-copy.md`, removed in 314d57be. The last commit
  that has it is ec2be073: `git show ec2be073:docs/superpowers/plans/2026-12-09-new-tabs-fork-and-copy.md`.
- **No PR:** merged locally into main in `58b249d`, with a merge, not a squash, and included in 1.1.38.
- **The protocol:** [note 104](104-architecture.md#n107)'s page protocol tables.
