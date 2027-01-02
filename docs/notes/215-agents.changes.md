# 215 — Agents: changes from 2026-11-28

Built, 2026-11-28, on a branch cut from 1.1.11, and released in 1.1.18. Three changes came on 2026-12-01: a card Claude
Code takes back, built on `fix/dropped-card`, cut from 1.1.27 and released in 1.1.28; a session that moved into a
worktree, built on `fix/relocated-session`, cut from 1.1.28 and released in 1.1.29; and a session named with a tab's
IDE context, built on `fix/rename-ide-context`, cut from 1.1.29 and released in 1.1.30. One came on 2026-12-18: a stop
for each task in the background, built on `stop-background-task`, cut from local main at `122a22d0`, merged in
`2d49212a` and included in 1.1.47. One came on 2026-12-31: a Sessions list that keeps up by itself, built on
`sessions-list`, cut from local main at `faacfc536`, merged in `22d056b6` and included in 1.1.64.

Perch is the Agents part, `parts/agents`. Its design is in notes [210](210-agents.purpose.md) to
[213](213-agents.quality-and-open-work.md), and the changes made to it before this date are in note
[101](101-agentic-works.md), *Follow-ups*. This note holds the changes made since: what was asked, what was built and
why, what was measured, and what is still open. Gannet's are in note [511](511-repos.changes.md).

| Change | Asked *(Sean, 2026-11-28)* | Where, under `parts/agents` |
| --- | --- | --- |
| [A "no" to a card stops the session's work](#no) | "answering questions, it still spins forever when i cancel it" | `_ask`, `_stop` in `src/claudeAgent.js` |
| [A prompt that waits is docked above the message box](#dock) | "the question just flows up away" | `dockIt`, `undock`, `holdsUp` in `src/webview.js`, `restart` in `src/extension.js` |
| [A link to an image or a PDF opens](#links) | "clicking preview link does not work" | `openTarget` in `src/extension.js` |
| [A file shown rendered is the active file](#rendered) | Not for itself: it follows from "i want it to show up as mark up by default" | `watchEditors`, `ideContext` in `src/extension.js` |
| [A card Claude Code takes back is settled](#taken) | 2026-12-01: "why do i have dot in the tab title? the session has no question to answer" | `_ask` in `src/claudeAgent.js`, `takeBack` in `src/extension.js`, `taken_back` in `src/webview.js` |
| [A session that moved into a worktree loads after a restart](#moved) | 2026-12-01: "when the sessin name has slash, it does not load up properly on restart of works" | `claudeWhere` in `src/sessionStore.js` |
| [Claude Code's own commands go as typed, and IDE context is no name](#renamed) | 2026-12-01: not asked; found in a session's record, and built on his "yes" | `builtinCommand` in `src/models.js`, `send` in `src/extension.js`, `claudeTitle` in `src/sessionStore.js` |
| [Each task in the background can be stopped on its own](#one-task) | 2026-12-18: "do we have no way to stop background work?" | `stopTask` in `src/claudeAgent.js` and `src/extension.js`, `taskList` in `src/webview.js` |
| [A file named in a message is a link](220-tab.ui.md#files-named) (in note 220; works10, merged locally into main in `472a15b2` and included in 1.1.58) | 2026-12-25: "a referece to a file like /tmp/aw-space-folder.png, can we make it clickable" | `src/fileLinks.js`, `findFiles` in `src/extension.js` |
| [What comes into a chat is measured, and its end scrolled to, once a frame](211-agents.architecture.md#one-thread) (in note 211, works8) | 2026-12-30: "i clicked the ask button, it came back empty with no composer" | `pin`, `goToEnd` and `toEnd` in `src/webview.js` |
| [The Sessions list keeps up by itself](#sessions-list) | 2026-12-31: not asked; found while a new folder's first steps were tried, and built on his "yes" | `sendSessions`, `readSessions`, `sessionsNow`, `listNew` and `listTheirs` in `src/extension.js`, `sessionsChanged` and `sessionsAgain` in `src/webview.js` |

A **card** is a prompt Claude Code waits on: a permission request (Allow, Always, Deny) or a question (its choices,
or Skip). A "no" is Deny or Skip. The first change is about Claude tabs only: a Codex tab has no card that its turn
waits on.

<a id="no"></a>

## A "no" to a card stops the session's work

**Asked.** "answering questions, it still spins forever when i cancel it" *(Sean)*. He had said the same of Deny on
2026-11-12: "when i say no for example, it shows spinning until i click the stop button". The answer then was to put
`interrupt` in the refusal, which ends the turn that asked.

**What was wrong.** That refusal ends only the turn that asked. Sub-agents working in the background go on, Claude
Code says the session is running for as long as they do, and the tab shows working for as long as Claude Code says
so. In the run kept, a question skipped while one sub-agent worked left the tab working for 19 s: until the
sub-agent had ended and the model had answered its report.

**What was built.** When the user's answer to a card is a "no", Perch asks Claude Code to stop, with the request the
Stop button sends (`interrupt()`), waits for its answer, two seconds at most, and only then gives it the refusal
(`ClaudeAgent._ask`, which is now all of `canUseTool`, and `_stop`). The stop is asked even when no turn is running:
a sub-agent's card can be open after the turn that started it has ended. Nothing else stops anything:

- an answer, Allow and Always;
- a refusal Perch makes itself, when the tab restarted or closed;
- a "no" on a card Claude Code has already taken back. It takes a card back when its turn is stopped while the card
  is open, and says so through the request's `signal`. Whatever runs by then is not what the card asked about. Since
  2026-12-01 the tab settles such a card at once ([below](#taken)), so a "no" can meet it only just before;
- a stop that cannot be asked, fails, or is never answered: the refusal goes back all the same.

**Why this.** A "no" is the user saying stop, and Stop already stops the background work with the turn
([below](#stop)), so the two now mean the same. *(builder's call; Sean was told the cost the same day and has not
said he wants it otherwise)*

| Alternative | Why not |
| --- | --- |
| The refusal alone, as from 2026-11-12 | The tab shows working until the last background agent has finished |
| Leave the background work running, and count a tab with only that left as idle | It changes what idle means for every session that runs agents in the background, card or no card |

**What it costs.** A "no" to one sub-agent's card stops its siblings too, and anything else running in the
background.

**Measured.** Claude Code 2.1.332, driven through `ClaudeAgent` with no window, 2026-11-28. Idle is counted from the
"no" to the moment the tab stopped showing working.

| Case | The refusal alone | With the stop asked first |
| --- | --- | --- |
| A question skipped while a background sub-agent worked | Idle after 19 s | Idle after 25 ms on Agent SDK 0.3.321 and 51 ms on 0.3.330; the sub-agent stopped; nothing more in the 20 s and 12 s watched |
| A background sub-agent's own permission card, denied | Idle after 2.5 s: the turn that answered the sub-agent's report | Idle after 17 ms |
| A message queued behind the question, then Skip | The queued message ran | The queued message ran |
| Stop with the question open; then, during a later turn, Skip on the card still on the page | Not run | The card's `signal` was aborted, and the later turn ran to its end |

**Tests.** `test/claudeAgent.test.js`, the `refusals` block, on `_ask` and `_stop` with a stand-in for Claude Code:

- Skip and Deny ask the stop, and have its answer, before the refusal is given;
- an answer, Allow, Always and a refusal of Perch's own stop nothing;
- a "no" on a card taken back stops nothing;
- a stop that fails, and a tab with no session, do not hold the refusal back;
- a stop that is never answered is waited for only as long as told.

<a id="dock"></a>

## A prompt that waits is docked

**Asked.** "perch tab, atm, when there's question to answer, it shows question, then, if there are other agents
running, the question just flows up away. what do claude code in vscode or cursor do for that case?" *(Sean)*; then
"yes" to building it.

**What the others do.** From users' reports and forum threads read that day; neither vendor documents the layout.

| | Where the prompt is | Its weak spot |
| --- | --- | --- |
| Claude Code's VS Code extension | It takes over the input area, and nothing can be typed until every pending prompt is answered ([report](https://claudeissues.com/issue/81224-vs-code-a-pending-permission-prompt-blocks-the-input-box-forcing-an-immediate-co)) | It takes the keyboard when it appears, so a key meant for the message picks an option ([report](https://claudeissues.com/issue/45374-bug-askuserquestion-dialog-steals-focus-and-captures-keystrokes-while-user-is-ty), [report](https://claudeissues.com/issue/88473-vs-code-extension-askuserquestion-picker-steals-keyboard-focus-on-mount-even-whe)) |
| Cursor | A card in the conversation (Run, Skip, Allowlist), and a "Waiting for Approval…" line above the input that stays put ([thread](https://forum.cursor.com/t/no-approve-dialog-though-agent-wait-for-the-approval/157685)) | When the card scrolls away or is not drawn, only the line is left, with no buttons; a background sub-agent that waits is not always shown ([thread](https://forum.cursor.com/t/background-subagent-can-get-stuck-when-permission-prompt-disappears-and-the-agent-list-does-not-show-that-attention-is-required/161539)) |

**What was built.** A card that waits is drawn in a dock: a strip under the transcript, over the line that says what
the agent is doing and the message box (`dockIt` in `src/webview.js`).

- Its place in the transcript holds a line, *Waiting for your answer, below*.
- Output that follows goes into the transcript above the dock, so the card does not move.
- The transcript stays where it is when a card comes. Scrolled up to read, the reader is left there, and the ↓ at
  the transcript's foot gets its dot for the line below; at its end, it keeps to its end, as with any output.
  *(Sean, 2026-12-20: "atm, when shown the question answer dialog, the chat window still flows to the end. we fixed
  this in the past", then "yes". Until then a card took the transcript to its end, as it had to while the card was
  its last row, and kept it there, past the rule that a transcript scrolled away from its end stays put; works4,
  from local main at `ca7f938f`, replayed onto local main as `cdfaf687` and included in 1.1.51)*
- Several cards wait together, oldest first. The dock takes at most 55% of the pane's height and scrolls beyond
  that.
- A card's buttons stay in view however long the card is: its row of buttons is held at the dock's bottom edge while
  the card's text scrolls behind it, on a permission and a question alike. Of several long cards, it is the row of the
  one being read. *(Sean, 2026-12-22: "when the message in question is long, we do not see the buttons". Until then
  the row came after the text, below the dock's edge, and nothing said to scroll to it; works10, merged locally into
  main in `31c0231b` and included in 1.1.54)*
- It never takes the keyboard: what is being typed in the message box stays there.
- Answered, the card goes back to its place in the transcript, as the line or the answers it became, and not to the
  end (`undock`). So does a card Claude Code no longer waits for, taken back ([below](#taken)).
- Until then it stays docked, however many turns end meanwhile: a background sub-agent's card waits on after the
  turn that started the sub-agent, and so does the tab's `●`. *(Sean, 2026-12-22, of a tab marked `●` whose card he
  could not see: "maybe it went too far long ago, i cannot find the question anymore", then "yes" to a card docked
  until it is answered. Until then a card still unanswered when the tab stopped working went back to its place as it
  was, buttons and all (`settleDock`): its turn was over, but a sub-agent's card still waited, and scrolled away with
  its place; `dock-until-answered`, from local main at `9634f179`, merged locally into main in `c8842a3d` and
  included in 1.1.54)*
- While a turn runs, the line under the transcript says *Waiting for your answer* for as long as a card in the dock
  waits, whichever turn asked it (`holdsUp`). It counted the cards asked since the tab last stopped working before,
  so an earlier turn's card went uncounted, and answering it could leave the line saying *Working…* while this turn's
  card waited. Between turns the line still names what runs in the background, the card docked over it.
  *(builder's call, 2026-12-22)*
- A restart of the tab's process (another profile or skill pack for the tab, say) refuses the cards it asked, which
  nothing waits for any more, and settles each as a card taken back is, on the page too (`restart` in
  `src/extension.js`). Until 2026-12-22 it told the page nothing, so their cards kept their buttons there. A process
  that ends on its own takes its cards back itself: the Agent SDK aborts the `signal` of every request still open as
  its query ends (read in Agent SDK 0.3.321's code, not run). *(builder's call, 2026-12-22: the words of a card taken
  back)*
- A question Codex asked without waiting stays docked until it is answered or dismissed, since its answer is the next
  message; it holds nothing up, and the line says what Codex does.
- Clearing the transcript empties the dock.

**Why.** The card used to be the last thing in the transcript, and the transcript follows its end: with a sub-agent
still writing, the card went up and off the screen while the tab waited on it. The dock takes Claude Code's place for
the prompt, by the message box where nothing scrolls, and Cursor's marker in the conversation, without the weak spot
of either: it does not take the keyboard, and it keeps its buttons. *(Sean: "yes" to docking it; builder's calls:
the 55%, the line's words, no keyboard, and back to the transcript when the turn ends, which gave way to his "yes" of
2026-12-22 above)*

**Tests.** `test/page.test.js`, against jsdom: the block that begins "a prompt waiting on the user is docked", and
the check of the pane's layout, which now expects the dock. Since 2026-12-22 that block has a card left unanswered
as its turn ends, and as the next turn ends, still docked; then answered, back in its place before what came after
it; one taken back after its turn; and the line saying a turn waits while an earlier turn's card does, and while this
turn's own does once the earlier one is answered. `test/host.test.js`: the block that begins "a restart lets the
process go", where a permission and a question are refused, the page is told of each, and each is kept as not
answered. Its waits fail instead of ending the file quietly.

<a id="links"></a>

## A link to an image or a PDF opens

**Asked.** "clicking preview link does not work" *(Sean, with a screenshot)*: a link to a `.png` in an answer.

**What was wrong.** `openTarget` opened every linked file as a text document, which VS Code refuses for a file that
is not text. The click only raised Perch's warning that the file could not be opened.

**What was built.** A link to a `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.bmp`, `.ico` or `.pdf` file
(`BINARY_VIEW` in `src/extension.js`) is handed to VS Code's own `vscode.open`, which opens it as a click in the
Explorer does. It opens where other linked files do: beside the sessions, in the first editor group that is not
theirs. Every other file opens as text, as before, at its line if the link names one. An SVG stays text, which is
how VS Code opens one.

A linked `.md` file is one of those: it opens as text at its line, also now that a `.md` file opened from the
Explorer is shown rendered (note [105](105-markdown.md)). Perch opens a linked file in the text editor itself.

**Tests.** `test/host.test.js`: a `.png` link goes to `vscode.open` in the column beside the sessions, and not to
the text editor.

<a id="rendered"></a>

## A file shown rendered is the active file

**Asked.** Not for itself *(builder's call)*. It follows from "i want it to show up as mark up by default when
clicked on vscode explorer or from gannet explorer" *(Sean)*, and from how he tells an agent what he means: "look at
the notes/102 in the middle window". With IDE context on, a message names the file in front, so the agent knows which
file "this" is.

**What was wrong.** A Markdown file shown rendered is in a custom editor, which is no text editor, and IDE context
read text editors only. With a note rendered in front, a message carried no file, or the text file focused before it
when that one was still on screen. This was already so for VS Code's own **Open as Preview** and for an image; with
the rendered page as the default for a `.md` file (note [105](105-markdown.md)) it would have been so for every
note opened.

**What was built.** A tab says which file a custom editor shows (its input has the file's `uri` and the editor's
`viewType`). `watchEditors` in `src/extension.js` keeps that file as `shownFile`, and `ideContext` attaches it:

- The message carries the path alone, `Active file: docs/notes/810-install.installer.md`: no language, cursor
  or selection, since a rendered page has none. The tag on the message is the file's name.
- It is the active file from the time its tab is in front, for as long as its group shows that tab. Writing in a
  Perch tab beside it changes nothing.
- The most recently active wins between it, a text file, and a page of chirp's or jay's (since then one of Gannet's or
  the Email part's too).
- Only a file on disk counts. A repo file read from GitHub attaches nothing, as an unsaved editor attaches nothing.
- As Perch starts, the tab in front is read once, as the text editor in front is. Switched off, Perch forgets it.

**Seen in a window.** What an extension can read as the tabs change, recorded in VS Code 1.129.1 on a throwaway
profile and a virtual display, 2026-11-28:

| Step | The tab in front | Active text editor |
| --- | --- | --- |
| A Markdown file opened rendered | A custom editor, `vscode.markdown.preview.editor`, with the file's `uri` | None |
| A webview panel opened beside it, and focused | The panel; the note is still the tab its own group shows | None |
| A click back into the note's group | The note again. VS Code reported a change of tab groups only, no change of tabs | None |
| **Reopen as source file** | The same tab, now a text editor | The file |
| **Open as Preview** | A custom editor again | None |
| Another file opened over it in the same group | That file; no group shows the note | That file |
| An image opened | A custom editor, `imagePreview.previewEditor`, with the file's `uri` | Not read |

**Tests.** `test/host.test.js`, against a stand-in that reports tabs as the window above did: the block that begins
"a file shown by a custom editor", and in the switch-off block the one that begins "a file a custom editor shows".
With the listener for tab groups taken out of `watchEditors`, the click back into the note's group fails its
assertion.

<a id="taken"></a>

## A card Claude Code takes back is settled

Asked *(Sean, 2026-12-01)*: "why do i have dot in the tab title? the session has no question to answer". A question
had come while his tab was out of view, which marks the tab (`● ` before its title). Its turn was then stopped with
the question open: the session's record has Claude Code's interrupt, and his next message six seconds after it. The
likeliest way is the send button, which is Stop while the tab works. Claude Code took the question back, but the tab
still counted it as waiting. So the mark stayed, the card kept its buttons in the transcript, and the tab could not
change kind. This was a row under [Still open](#open) until then.

**What was built.** `ClaudeAgent._ask` listens to the request's `signal`. When Claude Code takes a card back, it
reports `taken_back` with the card's id. A request already taken back when it reaches the tab is reported at once.
The tab (`takeBack` in `src/extension.js`) then:

- ends the wait with a refusal of its own, which stops nothing;
- keeps the card as not answered: a question as asked, with nothing answered; a permission as the note
  "*Tool*: taken back";
- drops the mark, unless another card waits;
- tells the page, which settles the card where it stands, without buttons: "question taken back", or
  "*Tool*: taken back". Nothing is sent.

A card answered first stays answered: a later stop takes nothing back. The words "taken back" are this note's own
for it *(builder's call)*. Since 2026-12-22 a restart settles each card it refuses the same way, the page told, so
that no card stays docked with nothing waiting for it ([above](#dock)).

**Measured.** Through `ClaudeAgent` with no window, on Claude Code 2.1.321 (the one Agent SDK 0.3.321 brings), on
Haiku, 2026-12-01, with a question open:

| Then | What came |
| --- | --- |
| Stop | `taken_back` with the question's id, at the stop; the wait ended, and the session was idle at once |
| A message sent | Nothing was taken back in the 45 s watched. Claude Code queued the message behind the question, which kept waiting, so a message on its own does not clear the mark |

**Tests.** `test/claudeAgent.test.js`: the block that begins "a card Claude Code has taken back". `test/host.test.js`:
the block that begins "a card Claude Code takes back", where the editor tab's title loses its `● `. Its waits fail
instead of ending the file quietly, as an await that never settles would. `test/page.test.js`: the permission card
and the question each taken back.

<a id="moved"></a>

## A session that moved into a worktree loads after a restart

Asked *(Sean, 2026-12-01)*: "when the sessin name has slash, it does not load up properly on restart of works". After
a restart, his tab "log/telemetry" showed only the note that its earlier transcript is not shown.

**What was wrong.** Not the slash. That session had entered a worktree (`EnterWorktree`), and when a session enters
one, Claude Code moves its record into the worktree's own project folder: the record then says `relocated`, and
`worktree-state` names the folders. The tab asked for the record from its own folder, which was the window's, and the
Agent SDK finds a session from a folder only among that folder's records and its repository's worktrees'. The
window's folder is not that repository, so the SDK found nothing. The window's five other tabs with a record had
never entered a worktree, and all of them loaded. The slash happened to be on the one tab that had.

The same lookup also served the title read from the record, a rename, a fork and a delete, and the transcript that
goes with a switch to Codex. The conversation itself was not lost: Claude Code finds a session by its id from any
folder when it resumes it, and goes back into the worktree (seen in the sandbox below).

**What was built.** `claudeWhere` in `src/sessionStore.js`. The tab's folder is kept when the SDK finds the session
from it, as Claude Code looks there first too; otherwise the SDK is asked from no folder, and looks in every project
folder. The transcript, the title, rename, fork and delete all go through it. Perch's own readers of the record's
file, for the phase and for Claude Code's notices, already looked in every project folder.

**Measured.** 2026-12-01.

| Where | What came |
| --- | --- |
| The machine where it was seen, through the Agent SDK the installed Perch carries | From the window's folder, none of the session's 1510 messages; from no folder, or from the repository's folder, all 1510 |
| A sandbox on Claude Code 2.1.321 (Agent SDK 0.3.321), Haiku: a session started in a plain folder, went into a repository and entered a worktree | Its record moved to the worktree's project folder, and nothing of it was left in the first. Resumed from the plain folder, the session went on, back in the worktree |
| The same session, from the plain folder, through `src/sessionStore.js` | Before: no events, no title, and a rename failed ("not found in project directory"). After: 10 events, the title, and rename, fork and delete went through |

**Tests.** `test/sessionStore.test.js`, the block that begins "a session that has moved into a worktree". Its
stand-in for the SDK finds a session from a folder only under that folder. A moved session's transcript, title,
rename, fork and delete are found from the tab's folder, and a session found from the tab's folder is still asked from
there. Without `claudeWhere`, the moved session's transcript comes back empty.

<a id="renamed"></a>

## Claude Code's own commands go as typed, and IDE context is no name

Not asked: found *(2026-12-01)* while looking into the session above. One of Sean's tabs on a remote machine was
called "tenant isolation", but the name in Claude Code's record of the session was the tab's IDE context block:
`<ide_context>`, the note he had open, `Cursor: line 10`, `</ide_context>`. The list of past sessions, and Claude
Code's own `/resume`, showed the block. Told what it was, he said "yes" to both changes below.

**What was wrong.** A tab adds its IDE context block after each message it sends, a slash command too. Claude Code's
own commands take what follows the name as their argument, and `/rename` makes it the session's name. On 2026-11-06,
a minute after a message about that work, a bare `/rename` went from the tab, and the block became the name. Nothing
showed in the chat: Claude Code runs `/rename` itself, with no turn of the model. The record has the new name and a
message queued that minute, but not what was typed, which that Claude Code (2.1.317) did not record. The tab never
sends `/rename` on its own, and the name is the block with nothing before it, which only a bare `/rename` gives.

A running Claude Code writes its session's name again after every turn, so the block stayed. The tab leaves alone a
record named elsewhere since (`syncTitle`; *Persistence* in
[note 211](211-agents.architecture.md#the-agents)). The block looked like such a name, so the tab
never gave the record its own again.

**What was built.**

- A message that starts with one of Claude Code's own commands goes as typed: no IDE context, and no file in its tag
  (`send` in `src/extension.js`). Claude Code's command list marks its own (`builtin`) and gives their other names
  (`aliases`). `normalizeCommands` in `src/models.js` keeps both, and of two rows with one name keeps Claude Code's,
  as that is the one `/name` runs. `builtinCommand` reads them: a typed alias counts as the command it names, unless
  a command has it as its own name. A skill started by its slash command still gets the context, as a message does.
  A list that marks none, before it has come or from a Claude Code that does not mark them, cannot tell the two
  apart, and then no slash command gets the context *(builder's call: a skill loses little without it, and one of
  Claude Code's commands can do harm with it)*. Claude tabs only.
- A name that holds the block is not taken for the user's (`claudeTitle` in `src/sessionStore.js`). The record counts
  as having no name, so a named tab gives it its own again when a turn ends or the list is shown (`syncTitle`). Its
  title is the record's without the block, else the first prompt. Every title is read without the block now, as a
  past message is: a first prompt a tab sent ended with it.

**Measured.** 2026-12-01.

| Where | What came |
| --- | --- |
| The record on the remote machine | 1104 name entries: "tenant isolation" until 17:55 UTC on 2026-11-06, the block since. That minute, one message queued and no turn. No other session there or on this machine has such a name |
| A sandbox through `ClaudeAgent` on Claude Code 2.1.321 (Agent SDK 0.3.321), Haiku, before the change | A bare `/rename` with the block after it: the name was the block, made one line. `/rename my tab name` with it: `my tab name <ide_context> …` |
| The same, through the branch's code | Claude Code's list held 60 commands, 43 marked as its own. `rename`, `compact`, `model`, `clear`, and `review` (another name of `code-review`) counted as its own; `brainstorming`, the short name of a plugin's skill, did not. After a bare `/rename` with the block, the title read was the first prompt, and not a name. The name given through the process was still there a turn later, and `/rename auth work`, as typed, named the session "auth work" |

**Tests.** `test/models.test.js`: the block that begins "Claude Code marks its own commands". `test/host.test.js`:
the block that begins "Claude Code's own commands take what follows them". There, `/rename`, `/rename auth work` and
an alias go as typed; a skill's command and a message carry the context; and a list that marks none gives it to no
command. `test/sessionStore.test.js`: the block that begins "a name that holds the context block", with the name as
Claude Code 2.1.317 kept it and as 2.1.321 makes it, one line. That a named tab writes its name back to a record
with no user's name was tested already, in `test/host.test.js` (the "works" tab).

<a id="stop"></a>

## What Stop stops

Checked while making a "no" mean what Stop means. Nothing here was changed but the words that said otherwise.

| | Seen on Claude Code 2.1.332, 2026-11-28 | The Agent SDK's declarations |
| --- | --- | --- |
| Background work | Stop with a question open while a sub-agent worked stopped the sub-agent, and the tab was idle 24 ms later | Without `perTaskStopAffordance`, which Perch does not declare, an interrupt stops the background tasks |
| A message queued in Claude Code | Stop with a message queued behind the question, and the message ran | The messages the stop's answer lists as `still_queued` run unless taken back first |

So "Stop drops what is queued" is true of the host's own queue only, which holds a Codex tab's messages. A Claude
tab's queued message is in Claude Code, and runs next. The comment on `ClaudeAgent.interrupt()`, the `stop` row of
Perch's architecture note and *Queueing* in its README said otherwise, and were corrected.

<a id="one-task"></a>

**One task, on its own (2026-12-18).** Between turns there is no Stop, and the tab had no way to stop a task running
in the background. Sean asked, his working line showing a command in the background, "do we have no way to stop
background work?", and said "yes" to a stop for each task, with Stop left as it is. Where the working line names what
runs in the background (the task, "2 tasks", "1 in the background"), a click now opens their list under it, each with
how long it has run and a Stop of its own: Claude Code's `stop_task` for that one task (`stopTask` in
`src/claudeAgent.js`, by the id `background_tasks_changed` gave it). The turn and the other tasks go on. The task says
Stopping… until Claude Code lists it no more, and one Claude Code doesn't stop is said in a warning, in its words.
Perch still doesn't declare `perTaskStopAffordance`, so Stop does what the table above says.

<a id="sessions-list"></a>

## The Sessions list keeps up by itself

Not asked: found while the first steps in a new folder were tried in a browser window, and built on his "yes" *(Sean,
2026-12-31)* to "the list would refresh when a new chat's first answer ends and when a chat's tab closes". It does so as
that answer begins (below).

**What was wrong.** The side bar's list was read as the side bar came into view, on ↻, and after what was done in the
list itself. Nothing told it of anything else. So a chat just started wasn't in it, and a folder's first one left "No
past sessions in this folder." there with that chat open beside it. The row of a closed tab went on saying "open".

**What was built.** Whatever changes a session's record, or which tab has it, asks for the list (`sendSessions` in
`src/extension.js`):

| What happens | What the list shows then |
| --- | --- |
| A new chat's first answer begins, as the first after a `/clear` does, or its first turn ends with none (`listNew`) | Its row, at the top |
| A chat that began in another window on the same desktop ends its turn (`listTheirs`; [note 225](225-tab.other-windows.md#same-desktop)) | Its row, in place of the one it had in that window's group |
| A tab on a session opens | "open" in its row |
| A tab closes | A plain row at once. It is read again as Claude Code's process has ended, which writes the record once more on its way out |
| A session gets a name, in its tab, in VS Code's box or from Claude Code itself, or is deleted in that box *(builder's call: the same fault)* | That name, or no row |

- **As its first answer begins, not as it ends** *(builder's call)*. An answer can take many minutes, and a new folder's
  list would say "No past sessions in this folder." all that time. The agent has its record by then, or in a moment.
  Claude Code says that it begins to answer (`responded`); Codex's first thought, command or words say it.
- **When it is read.** 50 ms after the last of several asks; 250 ms where a new chat is looked for. Claude Code writes
  what was said only 100 ms later, and a quick answer begins before that: read after 50 ms, a chat whose answer took
  four seconds was in the list only at its end. Where the whole list is read meanwhile (`sendPast`), the asks are
  dropped, but not a new chat's. Of two readings under way the one that began later counts. For a side bar out of sight
  nothing is read, as it gets the whole list when it is shown again.
- **Not as each turn ends** *(builder's call)*. Reading 128 sessions took 160 ms, and Codex's records hold the window up
  meanwhile. So a later turn in a chat that the list has moves nothing: the ages and the order are those of the last
  reading, as before.
- **A chat that never comes into this list** is looked for ever more seldom *(builder's call)*: as its agent says
  something for the 1st, 2nd, 4th, 8th … time in that conversation. That is one of another folder, unless it is Claude
  Code's in a worktree of the same repository. A chat of another window on the desktop is looked for in the same way,
  by how often something has changed in those windows, or a minute has gone by, since its turn ended.
- **What he does there meanwhile is kept.** The page gets the sessions alone (`sessions`, in
  [note 211](211-agents.architecture.md#the-page-protocol)) and draws them in the rows that stand there
  (`sessionsAgain` in `src/webview.js`; what waits and the other windows' chats come that way too): his search, a
  copy's name half typed, the keyboard, a click on its way. Scrolled down, the rows in sight stay where they are; at
  the very top a new one shows *(builder's call)*.

**Measured.** 2026-12-31, Claude Code 2.1.351 itself in the tabs, with a stand-in for Anthropic's API, in VS Code
1.148.0, in 1.151.1, and in 1.151.1 in a browser.

| What | What came |
| --- | --- |
| A folder's first chat, whose answer took four seconds (three times) | Its row 386 to 429 ms after its turn began, 3.8 s before the answer ended |
| A new chat's row after an answer that came in one moment, or a first turn that was stopped (24) | 214 to 284 ms after that |
| A closed tab's row (nine) | Without "open", and with the name its record has by then, 113 to 300 ms after the close |
| The list scrolled down among sixty older sessions as a new one came above | Each of the 22 to 27 rows in sight stayed where it was |
| The mouse button held on a row as the list changed, and let go after | That row's session opened |
| A search, and a copy's name half typed, as the list changed | Both stayed, with the keyboard, and what was typed next went on there |
| The same steps before the change | No row came, neither while a chat was open nor once it was closed |
| The same with the change, but all rows drawn anew each time | The rows in sight moved, that click opened nothing, and the copy's box was gone |

**Tests.** `test/sessionsList.test.js`: the window and the page of its side bar are the real ones, in one process; the
agents and their records are stand-ins.

<a id="open"></a>

## Still open

| | |
| --- | --- |
| **A "no" also stops background sub-agents** | The builder's call above; Sean has not ruled. Keeping them running and only quieting the indicator is a different change, to what counts as idle |
| **Stop, and a "no", leave a message queued in Claude Code to run** | Claude Code's design. To drop it, each queued message would be taken back (`cancelAsyncMessage`) before the stop is asked, as a refused gateway key does since 2026-12-23 (`keyRefused`) |
| **Stop could spare the tasks in the background** | With a stop for each task ([above](#one-task)), declaring `perTaskStopAffordance` would make Stop end the turn alone, as the Agent SDK offers. Stop was kept as it is (2026-12-18); the declaration is Sean's call |
| **Stopping one task has not run against the real Claude Code, or in a VS Code window** | The call is the Agent SDK's own (`stopTask`, its `stop_task` request). The agent, the host and the page are tested against stand-ins (2026-12-18) |
| **The "no", the dock, the link and a card taken back have not run in a VS Code window** | The "no" ran through `ClaudeAgent` with the real Claude Code, and so did a card taken back, as far as the event the tab is sent. The dock, the link, and what the tab and the page do with a card taken back are tested against jsdom and a stand-in for VS Code. Sean was shown the dock as a picture drawn outside VS Code. He has used the dock in his windows since: what he said of it on 2026-12-20 and 2026-12-22 is [above](#dock) |
| **A card docked until it is answered has not run in a VS Code window, nor with a real sub-agent's card** | The page and the host are tested against jsdom and a stand-in for VS Code (2026-12-22). That a process ending on its own takes its cards back is read in the Agent SDK's code (0.3.321), not run |
| **No message was written in a Perch tab with a rendered file in front** | What the tabs report was read in a real window ([above](#rendered)), and the code is tested against a stand-in that reports the same. Perch itself was switched off in that window |
| **Whether this is what Sean saw** | His own cancelled question was not found in the session records looked through (this machine, a remote one, the test home), so the match between the run above and his report is inferred |
| **A file named in a message has not been clicked in a VS Code window, nor on a Mac or Windows** | The page ran in headless Chromium, and the host against a stand-in for VS Code (2026-12-25) |
| **A PDF link** | Only a `.png` is tested. What a PDF opens in depends on what the window has for PDFs |
| **A session that moved into a worktree is not in its folder's list of past sessions** | The list is the folder's records and its repository's worktrees', as the Agent SDK gives it, and as Claude Code's own list has it. The session [above](#moved) is listed from the repository's folder only (2026-12-01). An open tab on it is not affected |
| **A restarted tab on a moved session has not run in a VS Code window** | The lookup ran against the real Agent SDK and Claude Code's real records, from the folder a tab asks from, but not through a reloaded window |
| **The Sessions list of another window on the same folder isn't told of a new record** | The chat is in that window's list at once, in the group of the window that has it open ([note 225](225-tab.other-windows.md)). Between two windows on one desktop a row of its own comes as its turn ends. Where one of the two is in a browser or over SSH, it comes with the next reading there (2026-12-31) |
| **A chat is in the Sessions list only as its first answer begins** | Some seconds after its message: until then, only its tab shows it. Claude Code's record could be listed a little before that, but nothing tells of it (2026-12-31) |
| **The Sessions list has not been seen beside a real Codex in a VS Code window** | Its chats are tested with a stand-in (2026-12-31) |
| **A command going as typed has not run in a VS Code window** | The send is tested against a stand-in for VS Code. The command list, the title read and the name given again ran against the real Claude Code ([above](#renamed)) |
| **The session on the remote machine still has the block for its name** | Until a release with this (1.1.30 or later) runs there. Then its tab gives the record its name at the tab's next turn, or when the list is shown. Renaming the tab, even to the same name, does it now |

## Verification

- `npm run -s check` and `npm run -s test:offline` in `parts/agents` pass (2026-11-28).
- The runs under [Measured](#no) and [What Stop stops](#stop), and the record under [Seen in a window](#rendered).
- 2026-12-01, for a card taken back: the same two in `parts/agents`, and `make test` at the root, pass; the runs are
  under [its own Measured](#taken).
- 2026-12-01, for a session that moved into a worktree: the same, on the branch cut from 1.1.28; the runs are under
  [its Measured](#moved).
- 2026-12-01, for Claude Code's own commands and IDE context as a name: the same, on the branch cut from 1.1.29; the
  runs are under [its Measured](#renamed).
- 2026-12-18, for [one task stopped on its own](#one-task): `npm run -s check` in `parts/agents` and `make test` at the
  root pass (3,066 passed, the four gaps known before as todo, one skipped). The new tests failed first, and three
  mutations were each caught: the mark kept for a task resumed under its id, and the words that open the list, or
  its rows, made again each second. A mutation check at the merge found six of its rules untested, and their tests were
  added on main the same day: a restart drops the marks, Enter and Space open the list, a screen reader is told whether
  it is open, its rows follow Claude Code's order, and while Claude Code compacts the count opens it too.
- 2026-12-22, for [a card docked until it is answered](#dock): `npm run -s check` and `npm run -s test:offline` in
  `parts/agents` pass, and so do the root's test files and the `.github` ones (74), each run with node as `make test`
  lists them. The new tests failed first, and fifteen simple breaks were each caught: the turn's end settling the dock
  again; the dock's count always none, counting Codex's questions, with their mark dropped, or with every question
  marked; the line's words, its colour and the working icon blind to the dock; the line not drawn again as a
  permission, or a question, closes; a card taken back left as it is; and a restart telling the page nothing, settling
  only its first card or none, or telling the page only.
- 2026-12-31, for [the Sessions list](#sessions-list): `npm run -s check` in `parts/agents`, and every test file of the
  repository as `make test` runs them, pass (6,264 passed, the five gaps known before as todo, one skipped). The new
  tests failed first, and 97 simple breaks were each caught. What was seen in VS Code windows is under its *Measured*.

## Where the rest is

- The page's messages, the event kinds and the Claude agent: Perch's architecture note,
  [211](211-agents.architecture.md#the-page-protocol) and
  [211](211-agents.architecture.md#the-agents). Perch's own notes were changed only where they
  would otherwise be wrong: there, the `stop`, `permission` and `question` rows, new `open` and `taken_back` rows,
  a sentence on the dock and the Claude agent's Stop, two bullets under *IDE context*, and a paragraph and a sentence
  under *Persistence*; the tab's sketch in
  [note 220](220-tab.ui.md); and a row of open work in
  [note 213](213-agents.quality-and-open-work.md#limitations-and-open-work).
- How to use it: [parts/agents/README.md](../../parts/agents/README.md), *Permissions*, *Queueing* and
  *IDE context*, the tab's `●` under *Where tabs live*, *Sessions across reloads*, and *Names and past sessions*.
